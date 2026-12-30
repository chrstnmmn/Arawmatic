#include "bsp_lcd_7b.h"

#include "driver/gpio.h"
#include "driver/i2c_master.h"
#include "esp_check.h"
#include "esp_lcd_panel_io.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lcd_panel_rgb.h"
#include "esp_lcd_touch.h"
#include "esp_lcd_touch_gt911.h"
#include "esp_log.h"
#include "esp_lvgl_port.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

static const char *TAG = "bsp_lcd_7b";

/* I2C bus shared by CH32V003 IO expander (0x24) and GT911 touch (0x5D / 0x14) */
#define BSP_I2C_PORT          I2C_NUM_0
#define BSP_I2C_SDA_GPIO      GPIO_NUM_8
#define BSP_I2C_SCL_GPIO      GPIO_NUM_9
#define BSP_I2C_EXP_FREQ_HZ   (100 * 1000)
#define BSP_I2C_TOUCH_FREQ_HZ (400 * 1000)

/* CH32V003 IO expander registers (2-byte writes: {reg, value}) */
#define EXP_REG_MODE          0x02
#define EXP_REG_OUT           0x03
#define EXP_REG_IN            0x04
#define EXP_REG_PWM           0x05
#define EXP_REG_ADC           0x06

/* CH32V003 IO pin bit positions */
#define EXP_PIN_TP_RST        1   /* IO1: GT911 touch reset (active-low) */
#define EXP_PIN_LCD_BL        2   /* IO2: LCD backlight enable */
#define EXP_PIN_LCD_RST       3   /* IO3: LCD reset (active-low) */
#define EXP_PIN_SD_CS         4   /* IO4: SD card CS */
#define EXP_PIN_USB_SEL       5   /* IO5: 0 = native USB, 1 = CAN */
#define EXP_PIN_LCD_PWR       6   /* IO6: LCD power enable */

/* GT911 interrupt pin (reset is via CH32V003 IO1) */
#define BSP_TP_INT_GPIO       GPIO_NUM_4

/* ST7262 1024x600 RGB565 panel timings & GPIOs (Waveshare 7B verified) */
#define BSP_LCD_PIXEL_CLK_HZ  (20 * 1000 * 1000)
#define BSP_LCD_HSYNC_PW      162
#define BSP_LCD_HSYNC_BP      152
#define BSP_LCD_HSYNC_FP      48
#define BSP_LCD_VSYNC_PW      45
#define BSP_LCD_VSYNC_BP      13
#define BSP_LCD_VSYNC_FP      3
#define BSP_RGB_BOUNCE_PX     (BSP_LCD_7B_H_RES * 20)

#define BSP_LCD_GPIO_VSYNC    GPIO_NUM_3
#define BSP_LCD_GPIO_HSYNC    GPIO_NUM_46
#define BSP_LCD_GPIO_DE       GPIO_NUM_5
#define BSP_LCD_GPIO_PCLK     GPIO_NUM_7
#define BSP_LCD_GPIO_DISP     GPIO_NUM_NC

static i2c_master_bus_handle_t s_i2c_bus = NULL;
static i2c_master_dev_handle_t s_exp_dev = NULL;
static SemaphoreHandle_t       s_exp_mutex = NULL;
static uint8_t                 s_exp_out = 0xDF; /* IO5=0 (keep USB active), others high */
static bool                    s_expander_ok = false;
static uint8_t                 s_last_bl_pct = 100U;
static bool                    s_bl_on = true;

static esp_lcd_panel_handle_t  s_panel_handle = NULL;
static esp_lcd_touch_handle_t  s_tp_handle = NULL;
static bool                    s_touch_ok = false;

static lv_disp_t              *s_disp = NULL;

static esp_err_t exp_write_reg(uint8_t reg, uint8_t val)
{
    if (s_exp_dev == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    uint8_t buf[2] = { reg, val };
    esp_err_t err = ESP_FAIL;
    for (int attempt = 1; attempt <= 3; attempt++) {
        err = i2c_master_transmit(s_exp_dev, buf, sizeof(buf), 100);
        if (err == ESP_OK) {
            return ESP_OK;
        }
        ESP_LOGW(TAG, "CH32V003 write reg=0x%02X val=0x%02X failed (attempt %d/3): %s",
                 (unsigned)reg, (unsigned)val, attempt, esp_err_to_name(err));
        if (attempt < 3) {
            vTaskDelay(pdMS_TO_TICKS(5));
        }
    }
    return err;
}

static esp_err_t exp_set_pin(uint8_t bit, uint8_t level)
{
    if (s_exp_mutex == NULL || s_exp_dev == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    xSemaphoreTake(s_exp_mutex, portMAX_DELAY);
    if (level) {
        s_exp_out |= (uint8_t)(1U << bit);
    } else {
        s_exp_out &= (uint8_t)(~(1U << bit));
    }
    esp_err_t err = exp_write_reg(EXP_REG_OUT, s_exp_out);
    xSemaphoreGive(s_exp_mutex);
    return err;
}

static esp_err_t init_i2c_and_expander(void)
{
    s_exp_mutex = xSemaphoreCreateMutex();
    ESP_RETURN_ON_FALSE(s_exp_mutex != NULL, ESP_ERR_NO_MEM, TAG, "No mem for exp mutex");

    i2c_master_bus_config_t bus_cfg = {
        .clk_source = I2C_CLK_SRC_DEFAULT,
        .i2c_port = BSP_I2C_PORT,
        .scl_io_num = BSP_I2C_SCL_GPIO,
        .sda_io_num = BSP_I2C_SDA_GPIO,
        .glitch_ignore_cnt = 7,
        .flags = {
            .enable_internal_pullup = true,
        },
    };
    ESP_RETURN_ON_ERROR(i2c_new_master_bus(&bus_cfg, &s_i2c_bus), TAG, "i2c_new_master_bus failed");

    i2c_device_config_t dev_cfg = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = BSP_LCD_7B_EXP_ADDR,
        .scl_speed_hz = BSP_I2C_EXP_FREQ_HZ,
    };
    ESP_RETURN_ON_ERROR(i2c_master_bus_add_device(s_i2c_bus, &dev_cfg, &s_exp_dev), TAG,
                        "add expander 0x24 failed");

    /* Set all 8 CH32V003 pins to output mode */
    esp_err_t err = exp_write_reg(EXP_REG_MODE, 0xFF);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "CH32V003 mode write failed: %s", esp_err_to_name(err));
        s_expander_ok = false;
        return err;
    }

    /* Power LCD ON, keep LCD reset released, keep IO5=0 (USB), backlight ON (no PWM write at boot) */
    s_exp_out = 0xDF;
    err = exp_write_reg(EXP_REG_OUT, s_exp_out);
    if (err == ESP_OK) {
        s_expander_ok = true;
        ESP_LOGI(TAG, "CH32V003 expander (0x24) ready (out=0x%02X)", s_exp_out);
    } else {
        ESP_LOGE(TAG, "CH32V003 output write failed: %s", esp_err_to_name(err));
        s_expander_ok = false;
    }
    return err;
}

static esp_err_t try_init_gt911_addr(uint32_t dev_addr)
{
    esp_lcd_panel_io_handle_t tp_io = NULL;
    esp_lcd_panel_io_i2c_config_t tp_io_cfg = ESP_LCD_TOUCH_IO_I2C_GT911_CONFIG();
    tp_io_cfg.dev_addr = dev_addr;
    tp_io_cfg.scl_speed_hz = BSP_I2C_TOUCH_FREQ_HZ; /* Override default 100 kHz */

    esp_err_t err = esp_lcd_new_panel_io_i2c(s_i2c_bus, &tp_io_cfg, &tp_io);
    if (err != ESP_OK) {
        return err;
    }

    const esp_lcd_touch_config_t tp_cfg = {
        .x_max = BSP_LCD_7B_H_RES,
        .y_max = BSP_LCD_7B_V_RES,
        .rst_gpio_num = GPIO_NUM_NC, /* Handled by CH32V003 IO1 */
        .int_gpio_num = BSP_TP_INT_GPIO,
        .levels = {
            .reset = 0,
            .interrupt = 0,
        },
        .flags = {
            .swap_xy = 0,
            .mirror_x = 0,
            .mirror_y = 0,
        },
    };

    err = esp_lcd_touch_new_i2c_gt911(tp_io, &tp_cfg, &s_tp_handle);
    if (err != ESP_OK) {
        s_tp_handle = NULL;
        (void)esp_lcd_panel_io_del(tp_io);
        return err;
    }

    ESP_LOGI(TAG, "GT911 touch ready at I2C 0x%02lX", (unsigned long)dev_addr);
    return ESP_OK;
}

static void init_gt911_touch(void)
{
    /* Waveshare 7B reset sequence to latch GT911 I2C address 0x5D (INT=0 during rising RST) */
    gpio_config_t int_cfg = {
        .pin_bit_mask = BIT64(BSP_TP_INT_GPIO),
        .mode = GPIO_MODE_INPUT_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    gpio_config(&int_cfg);

    (void)exp_set_pin(EXP_PIN_TP_RST, 0);
    vTaskDelay(pdMS_TO_TICKS(100));
    gpio_set_level(BSP_TP_INT_GPIO, 0);
    vTaskDelay(pdMS_TO_TICKS(100));
    (void)exp_set_pin(EXP_PIN_TP_RST, 1);
    vTaskDelay(pdMS_TO_TICKS(200));

    if (try_init_gt911_addr(ESP_LCD_TOUCH_IO_I2C_GT911_ADDRESS) == ESP_OK ||
        try_init_gt911_addr(ESP_LCD_TOUCH_IO_I2C_GT911_ADDRESS_BACKUP) == ESP_OK) {
        s_touch_ok = true;
    } else {
        s_touch_ok = false;
        ESP_LOGW(TAG, "GT911 touch not detected at 0x5D or 0x14; continuing display-only");
    }
}

static esp_err_t init_rgb_panel(void)
{
    esp_lcd_rgb_panel_config_t panel_cfg = {
        .clk_src = LCD_CLK_SRC_DEFAULT,
        .timings = {
            .pclk_hz = BSP_LCD_PIXEL_CLK_HZ,
            .h_res = BSP_LCD_7B_H_RES,
            .v_res = BSP_LCD_7B_V_RES,
            .hsync_pulse_width = BSP_LCD_HSYNC_PW,
            .hsync_back_porch = BSP_LCD_HSYNC_BP,
            .hsync_front_porch = BSP_LCD_HSYNC_FP,
            .vsync_pulse_width = BSP_LCD_VSYNC_PW,
            .vsync_back_porch = BSP_LCD_VSYNC_BP,
            .vsync_front_porch = BSP_LCD_VSYNC_FP,
            .flags = {
                .pclk_active_neg = 1,
            },
        },
        .data_width = 16,
        .bits_per_pixel = 16,
        .num_fbs = 2,
        .bounce_buffer_size_px = BSP_RGB_BOUNCE_PX,
        .sram_trans_align = 4,
        .psram_trans_align = 64,
        .hsync_gpio_num = BSP_LCD_GPIO_HSYNC,
        .vsync_gpio_num = BSP_LCD_GPIO_VSYNC,
        .de_gpio_num = BSP_LCD_GPIO_DE,
        .pclk_gpio_num = BSP_LCD_GPIO_PCLK,
        .disp_gpio_num = BSP_LCD_GPIO_DISP,
        .data_gpio_nums = {
            /* Blue: B3..B7 */
            GPIO_NUM_14, GPIO_NUM_38, GPIO_NUM_18, GPIO_NUM_17, GPIO_NUM_10,
            /* Green: G2..G7 */
            GPIO_NUM_39, GPIO_NUM_0,  GPIO_NUM_45, GPIO_NUM_48, GPIO_NUM_47, GPIO_NUM_21,
            /* Red: R3..R7 */
            GPIO_NUM_1,  GPIO_NUM_2,  GPIO_NUM_42, GPIO_NUM_41, GPIO_NUM_40,
        },
        .flags = {
            .fb_in_psram = 1,
        },
    };

    ESP_RETURN_ON_ERROR(esp_lcd_new_rgb_panel(&panel_cfg, &s_panel_handle), TAG,
                        "esp_lcd_new_rgb_panel failed");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_init(s_panel_handle), TAG,
                        "esp_lcd_panel_init failed");
    ESP_LOGI(TAG, "ST7262 RGB panel ready (%ux%u @ %u MHz)",
             BSP_LCD_7B_H_RES, BSP_LCD_7B_V_RES, (unsigned)(BSP_LCD_PIXEL_CLK_HZ / 1000000U));
    return ESP_OK;
}

esp_err_t bsp_lcd_7b_init(void)
{
    ESP_RETURN_ON_ERROR(init_i2c_and_expander(), TAG, "Expander init failed");

    init_gt911_touch();
    ESP_RETURN_ON_ERROR(init_rgb_panel(), TAG, "RGB panel init failed");

    /* Ensure backlight enable pin IO2=1 without touching PWM register at boot */
    (void)exp_set_pin(EXP_PIN_LCD_BL, 1);
    ESP_LOGI(TAG, "Backlight enabled (IO2=1, s_exp_out=0x%02X)", s_exp_out);

    lvgl_port_cfg_t lvgl_cfg = ESP_LVGL_PORT_INIT_CONFIG();
    lvgl_cfg.task_stack = 8192;
    lvgl_cfg.task_affinity = 1;
    ESP_RETURN_ON_ERROR(lvgl_port_init(&lvgl_cfg), TAG, "lvgl_port_init failed");

    const lvgl_port_display_cfg_t disp_cfg = {
        .panel_handle = s_panel_handle,
        .buffer_size = BSP_LCD_7B_H_RES * BSP_LCD_7B_V_RES,
        .double_buffer = true,
        .hres = BSP_LCD_7B_H_RES,
        .vres = BSP_LCD_7B_V_RES,
        .monochrome = false,
        .flags = {
            .direct_mode = 1,
        },
    };
    const lvgl_port_display_rgb_cfg_t rgb_cfg = {
        .flags = {
            .bb_mode = 1,
            .avoid_tearing = 1,
        },
    };

    if (lvgl_port_lock(0)) {
        s_disp = lvgl_port_add_disp_rgb(&disp_cfg, &rgb_cfg);
        if (s_disp != NULL && s_touch_ok && s_tp_handle != NULL) {
            const lvgl_port_touch_cfg_t touch_cfg = {
                .disp = s_disp,
                .handle = s_tp_handle,
            };
            lv_indev_t *indev = lvgl_port_add_touch(&touch_cfg);
            if (indev == NULL) {
                ESP_LOGW(TAG, "lvgl_port_add_touch returned NULL");
                s_touch_ok = false;
            }
        }
        lvgl_port_unlock();
    }
    ESP_RETURN_ON_FALSE(s_disp != NULL, ESP_FAIL, TAG, "lvgl_port_add_disp_rgb failed");

    return ESP_OK;
}

esp_err_t bsp_lcd_7b_set_backlight(uint8_t percent)
{
    if (!s_expander_ok || s_exp_mutex == NULL || s_exp_dev == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    if (percent > 100U) {
        percent = 100U;
    }
    /* Floor non-zero brightness at 30% so AP3032 boost driver never enters burst/throbbing mode */
    if (percent > 0U && percent < 30U) {
        percent = 30U;
    }

    esp_err_t err = ESP_OK;
    xSemaphoreTake(s_exp_mutex, portMAX_DELAY);
    if (percent == __atomic_load_n(&s_last_bl_pct, __ATOMIC_ACQUIRE)) {
        xSemaphoreGive(s_exp_mutex);
        return ESP_OK;
    }

    if (percent == 0U) {
        if (s_bl_on) {
            s_exp_out &= (uint8_t)(~(1U << EXP_PIN_LCD_BL));
            err = exp_write_reg(EXP_REG_OUT, s_exp_out);
            if (err == ESP_OK) {
                s_bl_on = false;
                __atomic_store_n(&s_last_bl_pct, 0U, __ATOMIC_RELEASE);
                ESP_LOGI(TAG, "Backlight OFF (IO2=0)");
            } else {
                ESP_LOGE(TAG, "Backlight OFF failed: %s", esp_err_to_name(err));
            }
        }
    } else {
        /* Only touch EXP_REG_OUT when toggling OFF -> ON to avoid CH32V003 latch glitches */
        if (!s_bl_on) {
            s_exp_out |= (uint8_t)(1U << EXP_PIN_LCD_BL);
            err = exp_write_reg(EXP_REG_OUT, s_exp_out);
            if (err == ESP_OK) {
                s_bl_on = true;
            }
        }
        if (err == ESP_OK) {
            /* Active-low inverted PWM clamped to [1, 247] to avoid CH32V003 0x00 ignore/glitch */
            uint8_t inv = (uint8_t)(100U - percent);
            uint8_t reg_val = (uint8_t)(((uint32_t)inv * 255U) / 100U);
            if (reg_val < 1U) {
                reg_val = 1U;
            } else if (reg_val > 247U) {
                reg_val = 247U;
            }
            err = exp_write_reg(EXP_REG_PWM, reg_val);
            if (err == ESP_OK) {
                __atomic_store_n(&s_last_bl_pct, percent, __ATOMIC_RELEASE);
                ESP_LOGI(TAG, "Backlight set %u%% (PWM reg=0x%02X)", (unsigned)percent, (unsigned)reg_val);
            } else {
                ESP_LOGE(TAG, "Backlight set %u%% failed (PWM reg=0x%02X): %s",
                         (unsigned)percent, (unsigned)reg_val, esp_err_to_name(err));
            }
        }
    }
    xSemaphoreGive(s_exp_mutex);
    return err;
}

uint8_t bsp_lcd_7b_get_backlight(void)
{
    return __atomic_load_n(&s_last_bl_pct, __ATOMIC_ACQUIRE);
}

bool bsp_lcd_7b_lock(uint32_t timeout_ms)
{
    return lvgl_port_lock(timeout_ms);
}

void bsp_lcd_7b_unlock(void)
{
    lvgl_port_unlock();
}

bool bsp_lcd_7b_is_expander_ok(void)
{
    return s_expander_ok;
}

bool bsp_lcd_7b_is_touch_ok(void)
{
    return s_touch_ok;
}
