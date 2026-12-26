#include "ui_thermal.h"

#include <stdint.h>
#include "esp_heap_caps.h"
#include "esp_log.h"

static const char *TAG = "ui_thermal";

#define THERMAL_MIN_C  24.0f
#define THERMAL_MAX_C  44.0f

static lv_color_t  *s_buf = NULL;
static lv_img_dsc_t s_thermal_dsc;
static lv_color_t   s_ironbow_lut[256];
static uint8_t      s_norm_grid[ARAWMATIC_THERMAL_POINTS];

typedef struct {
    float   t;
    uint8_t r;
    uint8_t g;
    uint8_t b;
} ironbow_stop_t;

static const ironbow_stop_t s_lut_stops[] = {
    { 0.00f, 0x14, 0x12, 0x26 },
    { 0.18f, 0x3B, 0x28, 0x70 },
    { 0.36f, 0x8E, 0x34, 0x6E },
    { 0.54f, 0xD4, 0x55, 0x38 },
    { 0.72f, 0xE8, 0x92, 0x2D },
    { 0.88f, 0xF7, 0xD2, 0x5C },
    { 1.00f, 0xFF, 0xF7, 0xD6 },
};

static void build_ironbow_lut(void)
{
    const size_t n_stops = sizeof(s_lut_stops) / sizeof(s_lut_stops[0]);
    for (int idx = 0; idx < 256; idx++) {
        float n = (float)idx / 255.0f;
        lv_color_t col = lv_color_make(s_lut_stops[n_stops - 1].r,
                                       s_lut_stops[n_stops - 1].g,
                                       s_lut_stops[n_stops - 1].b);
        for (size_t i = 0; i + 1 < n_stops; i++) {
            if (n <= s_lut_stops[i + 1].t) {
                float span = s_lut_stops[i + 1].t - s_lut_stops[i].t;
                float f = (n - s_lut_stops[i].t) / span;
                uint8_t r = (uint8_t)(s_lut_stops[i].r + f * (float)(s_lut_stops[i + 1].r - s_lut_stops[i].r));
                uint8_t g = (uint8_t)(s_lut_stops[i].g + f * (float)(s_lut_stops[i + 1].g - s_lut_stops[i].g));
                uint8_t b = (uint8_t)(s_lut_stops[i].b + f * (float)(s_lut_stops[i + 1].b - s_lut_stops[i].b));
                col = lv_color_make(r, g, b);
                break;
            }
        }
        s_ironbow_lut[idx] = col;
    }
}

static inline void draw_pixel_safe(int x, int y, lv_color_t color)
{
    if (x >= 0 && x < (int)UI_THERMAL_WIDTH && y >= 0 && y < (int)UI_THERMAL_HEIGHT) {
        s_buf[(size_t)y * UI_THERMAL_WIDTH + (size_t)x] = color;
    }
}

esp_err_t ui_thermal_init(void)
{
    build_ironbow_lut();

    size_t bytes = (size_t)UI_THERMAL_WIDTH * (size_t)UI_THERMAL_HEIGHT * sizeof(lv_color_t);
    s_buf = heap_caps_calloc(1, bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (s_buf == NULL) {
        s_buf = heap_caps_calloc(1, bytes, MALLOC_CAP_DEFAULT);
    }
    if (s_buf == NULL) {
        ESP_LOGE(TAG, "Failed to allocate %u-byte thermal buffer", (unsigned)bytes);
        return ESP_ERR_NO_MEM;
    }

    s_thermal_dsc.header.always_zero = 0;
    s_thermal_dsc.header.w = UI_THERMAL_WIDTH;
    s_thermal_dsc.header.h = UI_THERMAL_HEIGHT;
    s_thermal_dsc.header.cf = LV_IMG_CF_TRUE_COLOR;
    s_thermal_dsc.data_size = (uint32_t)bytes;
    s_thermal_dsc.data = (const uint8_t *)s_buf;

    ESP_LOGI(TAG, "Thermal buffer ready (%ux%u RGB565, %u bytes in PSRAM, int LUT)",
             UI_THERMAL_WIDTH, UI_THERMAL_HEIGHT, (unsigned)bytes);
    return ESP_OK;
}

void ui_thermal_update_frame(const float frame[ARAWMATIC_THERMAL_POINTS])
{
    if (s_buf == NULL || frame == NULL) {
        return;
    }

    const float scale = 255.0f / (THERMAL_MAX_C - THERMAL_MIN_C);
    float max_c = -100.0f;
    uint32_t max_col = 0;
    uint32_t max_row = 0;

    /* Convert 32x24 float grid to 0..255 fixed-point once per frame */
    for (uint32_t r = 0; r < ARAWMATIC_THERMAL_ROWS; r++) {
        for (uint32_t c = 0; c < ARAWMATIC_THERMAL_COLS; c++) {
            uint32_t idx = r * ARAWMATIC_THERMAL_COLS + c;
            float v = frame[idx];
            if (v > max_c) {
                max_c = v;
                max_col = c;
                max_row = r;
            }
            int q = (int)((v - THERMAL_MIN_C) * scale);
            if (q < 0) q = 0;
            if (q > 255) q = 255;
            s_norm_grid[idx] = (uint8_t)q;
        }
    }

    /* Precompute X fixed-point coordinates (8-bit fraction) once per frame */
    uint8_t  x0_lut[UI_THERMAL_WIDTH];
    uint8_t  x1_lut[UI_THERMAL_WIDTH];
    uint16_t fx_lut[UI_THERMAL_WIDTH];
    const uint32_t max_gx = ((ARAWMATIC_THERMAL_COLS - 1U) << 8);
    const uint32_t max_gy = ((ARAWMATIC_THERMAL_ROWS - 1U) << 8);

    for (uint32_t x = 0; x < UI_THERMAL_WIDTH; x++) {
        uint32_t gx = (x * max_gx) / (UI_THERMAL_WIDTH - 1U);
        uint32_t x0 = gx >> 8;
        x0_lut[x] = (uint8_t)x0;
        x1_lut[x] = (uint8_t)((x0 + 1U < ARAWMATIC_THERMAL_COLS) ? (x0 + 1U) : x0);
        fx_lut[x] = (uint16_t)(gx & 0xFFU);
    }

    /* Pure integer bilinear interpolation + precomputed RGB565 LUT */
    for (uint32_t y = 0; y < UI_THERMAL_HEIGHT; y++) {
        uint32_t gy = (y * max_gy) / (UI_THERMAL_HEIGHT - 1U);
        uint32_t y0 = gy >> 8;
        uint32_t y1 = (y0 + 1U < ARAWMATIC_THERMAL_ROWS) ? (y0 + 1U) : y0;
        uint32_t fy = gy & 0xFFU;
        uint32_t ify = 256U - fy;

        const uint8_t *src0 = &s_norm_grid[y0 * ARAWMATIC_THERMAL_COLS];
        const uint8_t *src1 = &s_norm_grid[y1 * ARAWMATIC_THERMAL_COLS];
        lv_color_t *row_ptr = &s_buf[(size_t)y * UI_THERMAL_WIDTH];

        for (uint32_t x = 0; x < UI_THERMAL_WIDTH; x++) {
            uint32_t x0 = x0_lut[x];
            uint32_t x1 = x1_lut[x];
            uint32_t fx = fx_lut[x];
            uint32_t ifx = 256U - fx;

            uint32_t v0 = (uint32_t)src0[x0] * ifx + (uint32_t)src0[x1] * fx;
            uint32_t v1 = (uint32_t)src1[x0] * ifx + (uint32_t)src1[x1] * fx;
            uint32_t v = (v0 * ify + v1 * fy) >> 16;
            if (v > 255U) v = 255U;

            row_ptr[x] = s_ironbow_lut[v];
        }
    }

    /* Subtle crosshair reticle at hottest pixel */
    int cx = (int)(max_col * 9U + 4U);
    int cy = (int)(max_row * 9U + 4U);
    lv_color_t ret_col = (max_c >= ARAWMATIC_HOTSPOT_LIMIT_C)
                             ? lv_color_hex(0xE05252)
                             : lv_color_hex(0xECEFF4);
    for (int d = -7; d <= 7; d++) {
        if (d > -2 && d < 2) {
            continue;
        }
        draw_pixel_safe(cx + d, cy, ret_col);
        draw_pixel_safe(cx, cy + d, ret_col);
    }
    draw_pixel_safe(cx, cy, ret_col);
}

void ui_thermal_bind_to(lv_obj_t *img_obj)
{
    if (s_buf == NULL || img_obj == NULL) {
        return;
    }
    if (lv_img_get_src(img_obj) != &s_thermal_dsc) {
        lv_img_set_src(img_obj, &s_thermal_dsc);
    }
    lv_obj_invalidate(img_obj);
}
