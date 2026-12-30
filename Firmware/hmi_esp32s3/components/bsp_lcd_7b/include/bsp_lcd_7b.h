#ifndef BSP_LCD_7B_H
#define BSP_LCD_7B_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

#define BSP_LCD_7B_H_RES      1024
#define BSP_LCD_7B_V_RES      600
#define BSP_LCD_7B_EXP_ADDR   0x24
#define BSP_LCD_7B_GT911_ADDR 0x5D

esp_err_t bsp_lcd_7b_init(void);
esp_err_t bsp_lcd_7b_set_backlight(uint8_t percent);
uint8_t   bsp_lcd_7b_get_backlight(void);
bool      bsp_lcd_7b_lock(uint32_t timeout_ms);
void      bsp_lcd_7b_unlock(void);
bool      bsp_lcd_7b_is_expander_ok(void);
bool      bsp_lcd_7b_is_touch_ok(void);

#ifdef __cplusplus
}
#endif

#endif /* BSP_LCD_7B_H */
