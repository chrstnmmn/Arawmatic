#ifndef EEZ_LVGL_UI_IMAGES_H
#define EEZ_LVGL_UI_IMAGES_H

#include <lvgl.h>

#ifdef __cplusplus
extern "C" {
#endif

extern const lv_img_dsc_t img_icon_wifi;
extern const lv_img_dsc_t img_icon_history;
extern const lv_img_dsc_t img_icon_settings;
extern const lv_img_dsc_t img_thermal_idle_288x216;
extern const lv_img_dsc_t img_thermal_normal_288x216;
extern const lv_img_dsc_t img_thermal_hotspot_288x216;
extern const lv_img_dsc_t img_thermal_cooling_288x216;
extern const lv_img_dsc_t img_icon_sun;
extern const lv_img_dsc_t img_icon_cloud;
extern const lv_img_dsc_t img_icon_stop;
extern const lv_img_dsc_t img_icon_check_circle;
extern const lv_img_dsc_t img_icon_alert;
extern const lv_img_dsc_t img_icon_back;
extern const lv_img_dsc_t img_icon_lock;
extern const lv_img_dsc_t img_icon_eye;
extern const lv_img_dsc_t img_icon_sig_strong;
extern const lv_img_dsc_t img_icon_sig_med;
extern const lv_img_dsc_t img_icon_sig_weak;

#ifndef EXT_IMG_DESC_T
#define EXT_IMG_DESC_T
typedef struct _ext_img_desc_t {
    const char *name;
    const lv_img_dsc_t *img_dsc;
} ext_img_desc_t;
#endif

extern const ext_img_desc_t images[18];

#ifdef __cplusplus
}
#endif

#endif /*EEZ_LVGL_UI_IMAGES_H*/