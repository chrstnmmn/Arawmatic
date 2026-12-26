#ifndef EEZ_LVGL_UI_STYLES_H
#define EEZ_LVGL_UI_STYLES_H

#include <lvgl.h>

#ifdef __cplusplus
extern "C" {
#endif

// Style: style_panel
lv_style_t *get_style_style_panel_MAIN_DEFAULT();
void add_style_style_panel(lv_obj_t *obj);
void remove_style_style_panel(lv_obj_t *obj);

// Style: style_card
lv_style_t *get_style_style_card_MAIN_DEFAULT();
lv_style_t *get_style_style_card_MAIN_PRESSED();
void add_style_style_card(lv_obj_t *obj);
void remove_style_style_card(lv_obj_t *obj);

// Style: style_topbar
lv_style_t *get_style_style_topbar_MAIN_DEFAULT();
void add_style_style_topbar(lv_obj_t *obj);
void remove_style_style_topbar(lv_obj_t *obj);

// Style: style_divider
lv_style_t *get_style_style_divider_MAIN_DEFAULT();
void add_style_style_divider(lv_obj_t *obj);
void remove_style_style_divider(lv_obj_t *obj);

// Style: style_transparent
lv_style_t *get_style_style_transparent_MAIN_DEFAULT();
void add_style_style_transparent(lv_obj_t *obj);
void remove_style_style_transparent(lv_obj_t *obj);

// Style: style_btn_secondary
lv_style_t *get_style_style_btn_secondary_MAIN_DEFAULT();
lv_style_t *get_style_style_btn_secondary_MAIN_PRESSED();
lv_style_t *get_style_style_btn_secondary_MAIN_DISABLED();
void add_style_style_btn_secondary(lv_obj_t *obj);
void remove_style_style_btn_secondary(lv_obj_t *obj);

// Style: style_btn_amber
lv_style_t *get_style_style_btn_amber_MAIN_DEFAULT();
lv_style_t *get_style_style_btn_amber_MAIN_PRESSED();
lv_style_t *get_style_style_btn_amber_MAIN_DISABLED();
void add_style_style_btn_amber(lv_obj_t *obj);
void remove_style_style_btn_amber(lv_obj_t *obj);

// Style: style_btn_danger
lv_style_t *get_style_style_btn_danger_MAIN_DEFAULT();
lv_style_t *get_style_style_btn_danger_MAIN_PRESSED();
lv_style_t *get_style_style_btn_danger_MAIN_DISABLED();
void add_style_style_btn_danger(lv_obj_t *obj);
void remove_style_style_btn_danger(lv_obj_t *obj);

// Style: style_btn_success
lv_style_t *get_style_style_btn_success_MAIN_DEFAULT();
lv_style_t *get_style_style_btn_success_MAIN_PRESSED();
lv_style_t *get_style_style_btn_success_MAIN_DISABLED();
void add_style_style_btn_success(lv_obj_t *obj);
void remove_style_style_btn_success(lv_obj_t *obj);

// Style: style_btn_light
lv_style_t *get_style_style_btn_light_MAIN_DEFAULT();
lv_style_t *get_style_style_btn_light_MAIN_PRESSED();
lv_style_t *get_style_style_btn_light_MAIN_DISABLED();
void add_style_style_btn_light(lv_obj_t *obj);
void remove_style_style_btn_light(lv_obj_t *obj);

#ifdef __cplusplus
}
#endif

#endif /*EEZ_LVGL_UI_STYLES_H*/