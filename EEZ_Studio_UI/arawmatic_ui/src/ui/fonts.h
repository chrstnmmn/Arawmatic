#ifndef EEZ_LVGL_UI_FONTS_H
#define EEZ_LVGL_UI_FONTS_H

#include <lvgl.h>

#ifdef __cplusplus
extern "C" {
#endif

extern const lv_font_t ui_font_inter_r_12;
extern const lv_font_t ui_font_inter_sb_14;
extern const lv_font_t ui_font_inter_b_16;
extern const lv_font_t ui_font_inter_b_18;
extern const lv_font_t ui_font_inter_b_22;
extern const lv_font_t ui_font_inter_b_28;
extern const lv_font_t ui_font_inter_b_36;
extern const lv_font_t ui_font_jbmono_m_10;
extern const lv_font_t ui_font_jbmono_b_12;
extern const lv_font_t ui_font_jbmono_b_20;
extern const lv_font_t ui_font_jbmono_b_56;
extern const lv_font_t ui_font_jbmono_b_76;
extern const lv_font_t ui_font_inter_b_20;

#ifndef EXT_FONT_DESC_T
#define EXT_FONT_DESC_T
typedef struct _ext_font_desc_t {
    const char *name;
    const void *font_ptr;
} ext_font_desc_t;
#endif

extern ext_font_desc_t fonts[];

#ifdef __cplusplus
}
#endif

#endif /*EEZ_LVGL_UI_FONTS_H*/