#include "styles.h"
#include "images.h"
#include "fonts.h"

#include "ui.h"
#include "screens.h"

//
// Style: style_panel
//

void init_style_style_panel_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][2]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 12);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_panel_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_panel_MAIN_DEFAULT(style);
    }
    return style;
};

void add_style_style_panel(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_panel_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

void remove_style_style_panel(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_panel_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

//
// Style: style_card
//

void init_style_style_card_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][3]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 10);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_card_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_card_MAIN_DEFAULT(style);
    }
    return style;
};

void init_style_style_card_MAIN_PRESSED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][38]));
};

lv_style_t *get_style_style_card_MAIN_PRESSED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_card_MAIN_PRESSED(style);
    }
    return style;
};

void add_style_style_card(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_card_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_add_style(obj, get_style_style_card_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
};

void remove_style_style_card(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_card_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_remove_style(obj, get_style_style_card_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
};

//
// Style: style_topbar
//

void init_style_style_topbar_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][1]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 0);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_topbar_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_topbar_MAIN_DEFAULT(style);
    }
    return style;
};

void add_style_style_topbar(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_topbar_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

void remove_style_style_topbar(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_topbar_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

//
// Style: style_divider
//

void init_style_style_divider_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][23]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 0);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_divider_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_divider_MAIN_DEFAULT(style);
    }
    return style;
};

void add_style_style_divider(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_divider_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

void remove_style_style_divider(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_divider_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

//
// Style: style_transparent
//

void init_style_style_transparent_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_opa(style, 0);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 0);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_transparent_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_transparent_MAIN_DEFAULT(style);
    }
    return style;
};

void add_style_style_transparent(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_transparent_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

void remove_style_style_transparent(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_transparent_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
};

//
// Style: style_btn_secondary
//

void init_style_style_btn_secondary_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][10]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 8);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_btn_secondary_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_secondary_MAIN_DEFAULT(style);
    }
    return style;
};

void init_style_style_btn_secondary_MAIN_PRESSED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][34]));
};

lv_style_t *get_style_style_btn_secondary_MAIN_PRESSED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_secondary_MAIN_PRESSED(style);
    }
    return style;
};

void init_style_style_btn_secondary_MAIN_DISABLED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][35]));
    lv_style_set_text_color(style, lv_color_hex(theme_colors[active_theme_index][14]));
};

lv_style_t *get_style_style_btn_secondary_MAIN_DISABLED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_secondary_MAIN_DISABLED(style);
    }
    return style;
};

void add_style_style_btn_secondary(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_btn_secondary_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_add_style(obj, get_style_style_btn_secondary_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_add_style(obj, get_style_style_btn_secondary_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

void remove_style_style_btn_secondary(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_btn_secondary_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_remove_style(obj, get_style_style_btn_secondary_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_remove_style(obj, get_style_style_btn_secondary_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

//
// Style: style_btn_amber
//

void init_style_style_btn_amber_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][6]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 12);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_btn_amber_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_amber_MAIN_DEFAULT(style);
    }
    return style;
};

void init_style_style_btn_amber_MAIN_PRESSED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][30]));
};

lv_style_t *get_style_style_btn_amber_MAIN_PRESSED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_amber_MAIN_PRESSED(style);
    }
    return style;
};

void init_style_style_btn_amber_MAIN_DISABLED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][35]));
    lv_style_set_text_color(style, lv_color_hex(theme_colors[active_theme_index][14]));
};

lv_style_t *get_style_style_btn_amber_MAIN_DISABLED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_amber_MAIN_DISABLED(style);
    }
    return style;
};

void add_style_style_btn_amber(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_btn_amber_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_add_style(obj, get_style_style_btn_amber_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_add_style(obj, get_style_style_btn_amber_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

void remove_style_style_btn_amber(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_btn_amber_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_remove_style(obj, get_style_style_btn_amber_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_remove_style(obj, get_style_style_btn_amber_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

//
// Style: style_btn_danger
//

void init_style_style_btn_danger_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][7]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 10);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_btn_danger_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_danger_MAIN_DEFAULT(style);
    }
    return style;
};

void init_style_style_btn_danger_MAIN_PRESSED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][31]));
};

lv_style_t *get_style_style_btn_danger_MAIN_PRESSED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_danger_MAIN_PRESSED(style);
    }
    return style;
};

void init_style_style_btn_danger_MAIN_DISABLED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][35]));
    lv_style_set_text_color(style, lv_color_hex(theme_colors[active_theme_index][14]));
};

lv_style_t *get_style_style_btn_danger_MAIN_DISABLED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_danger_MAIN_DISABLED(style);
    }
    return style;
};

void add_style_style_btn_danger(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_btn_danger_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_add_style(obj, get_style_style_btn_danger_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_add_style(obj, get_style_style_btn_danger_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

void remove_style_style_btn_danger(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_btn_danger_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_remove_style(obj, get_style_style_btn_danger_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_remove_style(obj, get_style_style_btn_danger_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

//
// Style: style_btn_success
//

void init_style_style_btn_success_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][8]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 10);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_btn_success_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_success_MAIN_DEFAULT(style);
    }
    return style;
};

void init_style_style_btn_success_MAIN_PRESSED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][32]));
};

lv_style_t *get_style_style_btn_success_MAIN_PRESSED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_success_MAIN_PRESSED(style);
    }
    return style;
};

void init_style_style_btn_success_MAIN_DISABLED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][35]));
    lv_style_set_text_color(style, lv_color_hex(theme_colors[active_theme_index][14]));
};

lv_style_t *get_style_style_btn_success_MAIN_DISABLED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_success_MAIN_DISABLED(style);
    }
    return style;
};

void add_style_style_btn_success(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_btn_success_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_add_style(obj, get_style_style_btn_success_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_add_style(obj, get_style_style_btn_success_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

void remove_style_style_btn_success(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_btn_success_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_remove_style(obj, get_style_style_btn_success_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_remove_style(obj, get_style_style_btn_success_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

//
// Style: style_btn_light
//

void init_style_style_btn_light_MAIN_DEFAULT(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][9]));
    lv_style_set_bg_opa(style, 255);
    lv_style_set_border_width(style, 0);
    lv_style_set_outline_width(style, 0);
    lv_style_set_pad_bottom(style, 0);
    lv_style_set_pad_left(style, 0);
    lv_style_set_pad_right(style, 0);
    lv_style_set_pad_top(style, 0);
    lv_style_set_radius(style, 10);
    lv_style_set_shadow_width(style, 0);
};

lv_style_t *get_style_style_btn_light_MAIN_DEFAULT() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_light_MAIN_DEFAULT(style);
    }
    return style;
};

void init_style_style_btn_light_MAIN_PRESSED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][33]));
};

lv_style_t *get_style_style_btn_light_MAIN_PRESSED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_light_MAIN_PRESSED(style);
    }
    return style;
};

void init_style_style_btn_light_MAIN_DISABLED(lv_style_t *style) {
    lv_style_set_bg_color(style, lv_color_hex(theme_colors[active_theme_index][35]));
    lv_style_set_text_color(style, lv_color_hex(theme_colors[active_theme_index][14]));
};

lv_style_t *get_style_style_btn_light_MAIN_DISABLED() {
    static lv_style_t *style;
    if (!style) {
        style = (lv_style_t *)lv_mem_alloc(sizeof(lv_style_t));
        lv_style_init(style);
        init_style_style_btn_light_MAIN_DISABLED(style);
    }
    return style;
};

void add_style_style_btn_light(lv_obj_t *obj) {
    (void)obj;
    lv_obj_add_style(obj, get_style_style_btn_light_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_add_style(obj, get_style_style_btn_light_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_add_style(obj, get_style_style_btn_light_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

void remove_style_style_btn_light(lv_obj_t *obj) {
    (void)obj;
    lv_obj_remove_style(obj, get_style_style_btn_light_MAIN_DEFAULT(), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_remove_style(obj, get_style_style_btn_light_MAIN_PRESSED(), LV_PART_MAIN | LV_STATE_PRESSED);
    lv_obj_remove_style(obj, get_style_style_btn_light_MAIN_DISABLED(), LV_PART_MAIN | LV_STATE_DISABLED);
};

//
//
//

void add_style(lv_obj_t *obj, int32_t styleIndex) {
    typedef void (*AddStyleFunc)(lv_obj_t *obj);
    static const AddStyleFunc add_style_funcs[] = {
        add_style_style_panel,
        add_style_style_card,
        add_style_style_topbar,
        add_style_style_divider,
        add_style_style_transparent,
        add_style_style_btn_secondary,
        add_style_style_btn_amber,
        add_style_style_btn_danger,
        add_style_style_btn_success,
        add_style_style_btn_light,
    };
    add_style_funcs[styleIndex](obj);
}

void remove_style(lv_obj_t *obj, int32_t styleIndex) {
    typedef void (*RemoveStyleFunc)(lv_obj_t *obj);
    static const RemoveStyleFunc remove_style_funcs[] = {
        remove_style_style_panel,
        remove_style_style_card,
        remove_style_style_topbar,
        remove_style_style_divider,
        remove_style_style_transparent,
        remove_style_style_btn_secondary,
        remove_style_style_btn_amber,
        remove_style_style_btn_danger,
        remove_style_style_btn_success,
        remove_style_style_btn_light,
    };
    remove_style_funcs[styleIndex](obj);
}