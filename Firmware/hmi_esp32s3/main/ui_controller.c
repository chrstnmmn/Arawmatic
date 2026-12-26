#include "ui_controller.h"

#include <stdio.h>
#include <string.h>
#include "app_state.h"
#include "bsp_lcd_7b.h"
#include "demo_simulator.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "fonts.h"
#include "images.h"
#include "lvgl.h"
#include "screens.h"
#include "ui.h"
#include "ui_history.h"
#include "ui_thermal.h"

static const char *TAG = "ui_controller";

#define STOP_HOLD_US         (3000000LL)  /* 3-second press-and-hold safety */
#define PREFLIGHT_STEP_US    (800000LL)   /* 0.8s per check (4s total) */
#define RESCAN_DONE_US       (1500000LL)  /* 1.5s simulated scan */
#define TELEMETRY_UI_US      (500000LL)   /* 2 Hz live label check (dirty-only) */
#define THERMAL_HOME_US      (1500000LL)  /* 0.67 Hz thermal update on Home */
#define THERMAL_ACTIVE_US    (1000000LL)  /* 1 Hz thermal update on active screens */
#define AUTO_DIM_TIMEOUT_MS  (120000U)    /* 2 min idle auto-dim */
#define AUTO_DIM_PCT         (20U)

static enum ScreensEnum s_active_screen = SCREEN_ID_P2_01_HOME;
static enum ScreensEnum s_return_screen = SCREEN_ID_P2_01_HOME;
static enum ScreensEnum s_modal_return_screen = SCREEN_ID_P2_03_SUN_BAKING;

/* Pre-flight state */
static bool    s_preflight_running = false;
static uint8_t s_preflight_step = 0;
static int64_t s_preflight_last_us = 0;

/* 3s hold-to-stop clipped dual-layer progress fill UI */
#define STOP_BTN_COUNT  3
#define STOP_BTN_W      374
#define STOP_BTN_H      64

typedef struct {
    lv_obj_t *btn;
    lv_obj_t *base_lbl;   /* objects.lbl_0X_stop_text */
    lv_obj_t *fill_mask;  /* clipped #ECEFF4 overlay (width 0..374) */
    lv_obj_t *dark_lbl;   /* #0B0D10 label inside fill_mask */
} stop_hold_ui_t;

static stop_hold_ui_t s_stop_uis[STOP_BTN_COUNT];
static int            s_stop_held_idx = -1;
static int64_t        s_stop_press_us = 0;
static int            s_stop_last_sec = -1;

/* Wi-Fi setup preview state */
static char    s_selected_ssid[33] = "FarmHouse_2.4G";
static bool    s_rescan_running = false;
static int64_t s_rescan_start_us = 0;
static bool    s_wifi_connected_sim = false;

/* Auto-dim & refresh timers */
static bool     s_is_dimmed = false;
static int64_t  s_last_ui_refresh_us = 0;
static int64_t  s_last_thermal_us = 0;
static int64_t  s_last_heartbeat_us = 0;
static uint32_t s_lock_timeouts = 0;
static float    s_thermal_frame[ARAWMATIC_THERMAL_POINTS];

static lv_obj_t *get_screen_obj(enum ScreensEnum screen_id)
{
    switch (screen_id) {
    case SCREEN_ID_P2_01_HOME:           return objects.p2_01_home;
    case SCREEN_ID_P2_02_PREFLIGHT:      return objects.p2_02_preflight;
    case SCREEN_ID_P2_03_SUN_BAKING:     return objects.p2_03_sun_baking;
    case SCREEN_ID_P2_04_CLOUD_REST:     return objects.p2_04_cloud_rest;
    case SCREEN_ID_P2_05_AERATION:       return objects.p2_05_aeration;
    case SCREEN_ID_P2_06_COMPLETE:       return objects.p2_06_complete;
    case SCREEN_ID_P2_07_RECOVERY:       return objects.p2_07_recovery;
    case SCREEN_ID_P2_08_FAULT:          return objects.p2_08_fault;
    case SCREEN_ID_P2_09_STOP_MODAL:     return objects.p2_09_stop_modal;
    case SCREEN_ID_P2_09B_COOLDOWN:      return objects.p2_09b_cooldown;
    case SCREEN_ID_P2_10_HISTORY:        return objects.p2_10_history;
    case SCREEN_ID_P2_11_SETTINGS:       return objects.p2_11_settings;
    case SCREEN_ID_P2_12_WIFI_SETUP:     return objects.p2_12_wifi_setup;
    case SCREEN_ID_P2_12B_WIFI_PASSWORD: return objects.p2_12b_wifi_password;
    default:                             return objects.p2_01_home;
    }
}

static void set_label_if_changed(lv_obj_t *lbl, const char *text)
{
    if (lbl == NULL || text == NULL) {
        return;
    }
    const char *cur = lv_label_get_text(lbl);
    if (cur == NULL || strcmp(cur, text) != 0) {
        lv_label_set_text(lbl, text);
    }
}

static const char *acidity_status_text(arawmatic_mode_t mode, float gas_res_ohm)
{
    if (mode == ARAWMATIC_MODE_IDLE || mode == ARAWMATIC_MODE_PREFLIGHT) {
        return "Ready";
    }
    if (mode == ARAWMATIC_MODE_CLOUD_REST) {
        return "Resting";
    }
    if (gas_res_ohm >= 40000.0f) {
        return "Optimal";
    }
    if (gas_res_ohm >= 25000.0f) {
        return "Normal";
    }
    return "High";
}

static int16_t acidity_arc_value(arawmatic_mode_t mode, float gas_res_ohm)
{
    if (mode == ARAWMATIC_MODE_CLOUD_REST) {
        return 50;
    }
    float pct = (gas_res_ohm / 50000.0f) * 100.0f;
    if (pct < 10.0f) pct = 10.0f;
    if (pct > 100.0f) pct = 100.0f;
    return (int16_t)pct;
}

static lv_obj_t *find_first_label(lv_obj_t *parent)
{
    if (parent == NULL) {
        return NULL;
    }
    uint32_t cnt = lv_obj_get_child_cnt(parent);
    for (uint32_t i = 0; i < cnt; i++) {
        lv_obj_t *child = lv_obj_get_child(parent, i);
        if (lv_obj_check_type(child, &lv_label_class)) {
            return child;
        }
    }
    return NULL;
}

static void nav_to(enum ScreensEnum screen_id)
{
    s_active_screen = screen_id;
    s_last_thermal_us = 0; /* Refresh thermal immediately on screen entry if applicable */
    lv_obj_t *scr = get_screen_obj(screen_id);
    if (scr != NULL) {
        lv_scr_load(scr);
    } else {
        loadScreen(screen_id);
    }
}

static void set_actuator_dot(lv_obj_t *dot, lv_obj_t *lbl, bool on, uint32_t on_hex, const char *name)
{
    char buf[24];
    snprintf(buf, sizeof(buf), "%s %s", name, on ? "ON" : "OFF");
    if (lbl != NULL) {
        const char *cur = lv_label_get_text(lbl);
        if (cur != NULL && strcmp(cur, buf) == 0) {
            return; /* Unchanged: skip redundant style/redraw invalidation */
        }
        lv_label_set_text(lbl, buf);
        lv_obj_set_style_text_color(lbl, lv_color_hex(on ? 0xECEFF4 : 0x8B94A5),
                                    LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (dot != NULL) {
        lv_obj_set_style_bg_color(dot, lv_color_hex(on ? on_hex : 0x3B4352),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
    }
}

static void format_days_hours(uint32_t sec, char *out, size_t out_len)
{
    uint32_t days = sec / 86400U;
    uint32_t hrs = (sec % 86400U) / 3600U;
    snprintf(out, out_len, "%ud %uh", (unsigned)days, (unsigned)hrs);
}

static void set_toggle_btn_pair(lv_obj_t *on_btn, lv_obj_t *off_btn, bool first_active)
{
    if (on_btn != NULL) {
        lv_obj_set_style_bg_color(on_btn, lv_color_hex(first_active ? 0xECEFF4 : 0x2E3642),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_bg_color(on_btn, lv_color_hex(first_active ? 0xCFD6E0 : 0x3E4857),
                                  LV_PART_MAIN | LV_STATE_PRESSED);
        lv_obj_t *lbl = find_first_label(on_btn);
        if (lbl) {
            lv_obj_set_style_text_color(lbl, lv_color_hex(first_active ? 0x0B0D10 : 0xB8C0CA),
                                        LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }
    if (off_btn != NULL) {
        lv_obj_set_style_bg_color(off_btn, lv_color_hex(first_active ? 0x2E3642 : 0xECEFF4),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_bg_color(off_btn, lv_color_hex(first_active ? 0x3E4857 : 0xCFD6E0),
                                  LV_PART_MAIN | LV_STATE_PRESSED);
        lv_obj_t *lbl = find_first_label(off_btn);
        if (lbl) {
            lv_obj_set_style_text_color(lbl, lv_color_hex(first_active ? 0xB8C0CA : 0x0B0D10),
                                        LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }
}

static void apply_brightness(uint8_t pct, bool update_slider)
{
    if (pct < 10U) pct = 10U;
    if (pct > 100U) pct = 100U;

    app_state_t st;
    app_state_get(&st);
    st.settings.brightness_pct = pct;
    app_state_set_settings(&st.settings);

    s_is_dimmed = false;
    (void)bsp_lcd_7b_set_backlight(pct);

    if (update_slider && objects.slider_11_brightness != NULL) {
        lv_slider_set_value(objects.slider_11_brightness, pct, LV_ANIM_OFF);
    }
    if (objects.lbl_11_bright != NULL) {
        char buf[12];
        snprintf(buf, sizeof(buf), "%u%%", (unsigned)pct);
        lv_label_set_text(objects.lbl_11_bright, buf);
    }
    if (objects.lbl_11_diag_exp != NULL) {
        char buf[32];
        if (bsp_lcd_7b_is_expander_ok()) {
            snprintf(buf, sizeof(buf), "OK  0x24 (%u%%)", (unsigned)pct);
        } else {
            snprintf(buf, sizeof(buf), "ERR  0x24 (%u%%)", (unsigned)pct);
        }
        lv_label_set_text(objects.lbl_11_diag_exp, buf);
    }
}

static void update_diagnostics_labels(const app_state_t *st)
{
    if (objects.lbl_11_diag_exp != NULL) {
        char buf[32];
        snprintf(buf, sizeof(buf), "%s  0x24 (%u%%)",
                 bsp_lcd_7b_is_expander_ok() ? "OK" : "ERR",
                 (unsigned)st->settings.brightness_pct);
        lv_label_set_text(objects.lbl_11_diag_exp, buf);
    }
    if (objects.lbl_11_diag_uart != NULL) {
        lv_label_set_text(objects.lbl_11_diag_uart,
                          st->settings.demo_mode ? "SIM  Demo Mode" : "WAIT  No Slave");
    }
    if (objects.lbl_11_diag_sht != NULL) {
        lv_label_set_text(objects.lbl_11_diag_sht,
                          st->settings.demo_mode ? "SIM  29.4\xc2\xb0""C / 68%" : "WAIT  Mocked");
    }
    if (objects.lbl_11_diag_bme != NULL) {
        set_label_if_changed(objects.lbl_11_diag_bme,
                             st->settings.demo_mode ? "SIM  42.5 kOhm" : "WAIT  Mocked");
    }
    if (objects.lbl_11_diag_mlx != NULL) {
        lv_label_set_text(objects.lbl_11_diag_mlx,
                          st->settings.demo_mode ? "SIM  32x24 IR" : "WAIT  Mocked");
    }
    if (objects.lbl_11_diag_spiffs != NULL) {
        lv_label_set_text(objects.lbl_11_diag_spiffs, "OK  12 MB");
    }
}

static void update_demo_button_visual(bool enabled)
{
    if (objects.btn_11_demo == NULL) {
        return;
    }
    lv_obj_set_style_bg_color(objects.btn_11_demo,
                              lv_color_hex(enabled ? 0xD4842A : 0x2E3642),
                              LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_bg_color(objects.btn_11_demo,
                              lv_color_hex(enabled ? 0xA8651C : 0x3E4857),
                              LV_PART_MAIN | LV_STATE_PRESSED);

    if (objects.lbl_11_demo_title != NULL) {
        lv_label_set_text(objects.lbl_11_demo_title,
                          enabled ? "Demo Mode Active - Tap to Stop"
                                  : "Service / Defense Demo Mode");
        lv_obj_set_style_text_color(objects.lbl_11_demo_title,
                                    lv_color_hex(enabled ? 0x0B0D10 : 0xF1F3F6),
                                    LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_11_demo_sub != NULL) {
        lv_label_set_text(objects.lbl_11_demo_sub,
                          enabled ? "Tap top status label to tour all screens"
                                  : "Simulate hotspot, acidity drop & faults");
        lv_obj_set_style_text_color(objects.lbl_11_demo_sub,
                                    lv_color_hex(enabled ? 0x2A1A06 : 0x8E97A3),
                                    LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_11_demo_status != NULL) {
        lv_label_set_text(objects.lbl_11_demo_status, enabled ? "ACTIVE" : "OFF");
        lv_obj_set_style_text_color(objects.lbl_11_demo_status,
                                    lv_color_hex(enabled ? 0x0B0D10 : 0x9CA5B0),
                                    LV_PART_MAIN | LV_STATE_DEFAULT);
    }
}

static void init_stop_hold_ui(stop_hold_ui_t *ui, lv_obj_t *btn, lv_obj_t *base_lbl)
{
    ui->btn = btn;
    ui->base_lbl = base_lbl;
    ui->fill_mask = NULL;
    ui->dark_lbl = NULL;
    if (btn == NULL) {
        return;
    }

    /* Clip child fill overlay cleanly to button's 10px rounded corners */
    lv_obj_set_style_clip_corner(btn, true, LV_PART_MAIN | LV_STATE_DEFAULT);

    lv_obj_t *mask = lv_obj_create(btn);
    lv_obj_add_flag(mask, LV_OBJ_FLAG_IGNORE_LAYOUT);
    lv_obj_clear_flag(mask, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_pos(mask, 0, 0);
    lv_obj_set_size(mask, 0, STOP_BTN_H);
    lv_obj_set_style_bg_color(mask, lv_color_hex(0xECEFF4), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_bg_opa(mask, LV_OPA_COVER, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_border_width(mask, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_outline_width(mask, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_shadow_width(mask, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_pad_all(mask, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_radius(mask, 0, LV_PART_MAIN | LV_STATE_DEFAULT);

    lv_obj_t *dark_row = lv_obj_create(mask);
    lv_obj_clear_flag(dark_row, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_pos(dark_row, 0, 0);
    lv_obj_set_size(dark_row, STOP_BTN_W, STOP_BTN_H);
    lv_obj_set_style_bg_opa(dark_row, LV_OPA_TRANSP, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_border_width(dark_row, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_outline_width(dark_row, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_shadow_width(dark_row, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_pad_all(dark_row, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_radius(dark_row, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_layout(dark_row, LV_LAYOUT_FLEX, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_flex_flow(dark_row, LV_FLEX_FLOW_ROW, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_flex_main_place(dark_row, LV_FLEX_ALIGN_CENTER, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_flex_cross_place(dark_row, LV_FLEX_ALIGN_CENTER, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_flex_track_place(dark_row, LV_FLEX_ALIGN_CENTER, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_pad_column(dark_row, 10, LV_PART_MAIN | LV_STATE_DEFAULT);

    lv_obj_t *dark_icon = lv_img_create(dark_row);
    lv_img_set_src(dark_icon, &img_icon_stop);
    lv_obj_set_style_img_recolor(dark_icon, lv_color_hex(0x0B0D10), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_img_recolor_opa(dark_icon, LV_OPA_COVER, LV_PART_MAIN | LV_STATE_DEFAULT);

    lv_obj_t *dark_lbl = lv_label_create(dark_row);
    lv_obj_set_style_text_font(dark_lbl, &ui_font_inter_b_18, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_text_color(dark_lbl, lv_color_hex(0x0B0D10), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_label_set_text(dark_lbl, "HOLD 3s TO STOP DRYING");

    lv_obj_add_flag(mask, LV_OBJ_FLAG_HIDDEN);

    ui->fill_mask = mask;
    ui->dark_lbl = dark_lbl;
}

static void set_stop_hold_labels(stop_hold_ui_t *ui, const char *text)
{
    if (ui->base_lbl != NULL) {
        set_label_if_changed(ui->base_lbl, text);
    }
    if (ui->dark_lbl != NULL) {
        set_label_if_changed(ui->dark_lbl, text);
    }
}

static void reset_stop_hold_ui(stop_hold_ui_t *ui)
{
    if (ui->fill_mask != NULL) {
        lv_obj_set_width(ui->fill_mask, 0);
        lv_obj_add_flag(ui->fill_mask, LV_OBJ_FLAG_HIDDEN);
    }
    set_stop_hold_labels(ui, "HOLD 3s TO STOP DRYING");
}

static void update_preflight_step_visuals(uint8_t done_count)
{
    lv_obj_t *dots[5] = {
        objects.dot_02_chk1, objects.dot_02_chk2, objects.dot_02_chk3,
        objects.dot_02_chk4, objects.dot_02_chk5
    };
    lv_obj_t *stats[5] = {
        objects.lbl_02_chk1_status, objects.lbl_02_chk2_status, objects.lbl_02_chk3_status,
        objects.lbl_02_chk4_status, objects.lbl_02_chk5_status
    };

    for (int i = 0; i < 5; i++) {
        bool passed = (i < (int)done_count);
        bool checking = (i == (int)done_count);
        if (dots[i] != NULL) {
            uint32_t col = passed ? 0x4DA870 : (checking ? 0xD4842A : 0x3B4352);
            lv_obj_set_style_bg_color(dots[i], lv_color_hex(col), LV_PART_MAIN | LV_STATE_DEFAULT);
        }
        if (stats[i] != NULL) {
            lv_label_set_text(stats[i], passed ? "OK" : (checking ? "Checking..." : "Pending"));
            uint32_t tcol = passed ? 0x4DA870 : (checking ? 0xD4842A : 0x8B94A5);
            lv_obj_set_style_text_color(stats[i], lv_color_hex(tcol), LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }

    if (objects.bar_02_progress != NULL) {
        lv_bar_set_value(objects.bar_02_progress, (int32_t)(done_count * 20U), LV_ANIM_ON);
    }
    if (objects.lbl_02_progress != NULL) {
        char buf[64];
        snprintf(buf, sizeof(buf), "%u of 5 checked  \xe2\x80\xa2  00:%02u / 00:05",
                 (unsigned)done_count, (unsigned)done_count);
        lv_label_set_text(objects.lbl_02_progress, buf);
    }
}

static void start_preflight(void)
{
    s_preflight_running = true;
    s_preflight_step = 0;
    s_preflight_last_us = esp_timer_get_time();
    demo_simulator_set_mode(ARAWMATIC_MODE_PREFLIGHT);
    update_preflight_step_visuals(0);
    nav_to(SCREEN_ID_P2_02_PREFLIGHT);
}

static void refresh_active_telemetry_ui(void)
{
    app_state_t st;
    app_state_get(&st);
    const arawmatic_telemetry_t *t = &st.telemetry;
    int64_t now_us = esp_timer_get_time();

    char buf[48];
    bool uv_on = (t->actuator_bits & ARAWMATIC_ACT_UV) != 0;
    bool ht_on = (t->actuator_bits & ARAWMATIC_ACT_HEATER) != 0;
    bool fn_on = (t->actuator_bits & ARAWMATIC_ACT_FAN) != 0;

    /* Determine whether active screen contains a thermal heatmap widget */
    lv_obj_t *thermal_img = NULL;
    int64_t thermal_period_us = THERMAL_ACTIVE_US;
    switch (s_active_screen) {
    case SCREEN_ID_P2_01_HOME:       thermal_img = objects.img_01_thermal;  thermal_period_us = THERMAL_HOME_US; break;
    case SCREEN_ID_P2_03_SUN_BAKING: thermal_img = objects.img_03_thermal;  break;
    case SCREEN_ID_P2_04_CLOUD_REST: thermal_img = objects.img_04_thermal;  break;
    case SCREEN_ID_P2_05_AERATION:   thermal_img = objects.img_05_thermal;  break;
    case SCREEN_ID_P2_09B_COOLDOWN:  thermal_img = objects.img_09b_thermal; break;
    default: break;
    }

    if (thermal_img != NULL && (s_last_thermal_us == 0 || (now_us - s_last_thermal_us) >= thermal_period_us)) {
        s_last_thermal_us = now_us;
        demo_simulator_get_thermal_frame(s_thermal_frame);
        ui_thermal_update_frame(s_thermal_frame);
        ui_thermal_bind_to(thermal_img);
    }

    switch (s_active_screen) {
    case SCREEN_ID_P2_01_HOME:
        if (objects.lbl_01_temp) {
            snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c);
            set_label_if_changed(objects.lbl_01_temp, buf);
        }
        if (objects.lbl_01_humidity) {
            snprintf(buf, sizeof(buf), "%.0f%%", t->humidity_rh);
            set_label_if_changed(objects.lbl_01_humidity, buf);
        }
        set_label_if_changed(objects.lbl_01_acidity, "Ready");
        set_label_if_changed(objects.lbl_01_moisture, "-- %");
        set_actuator_dot(objects.dot_01_uv, objects.lbl_01_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_01_heater, objects.lbl_01_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_01_fan, objects.lbl_01_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_01_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_01_t_min, buf); }
        if (objects.lbl_01_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_01_t_avg, buf); }
        if (objects.lbl_01_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_01_t_max, buf); }
        break;

    case SCREEN_ID_P2_03_SUN_BAKING:
        if (objects.lbl_03_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c); set_label_if_changed(objects.lbl_03_temp, buf); }
        if (objects.lbl_03_humidity) { snprintf(buf, sizeof(buf), "%.0f%%", t->humidity_rh); set_label_if_changed(objects.lbl_03_humidity, buf); }
        set_label_if_changed(objects.lbl_03_acidity,
                             acidity_status_text(ARAWMATIC_MODE_SUN_BAKING, t->gas_res_ohm));
        if (objects.lbl_03_moisture) { snprintf(buf, sizeof(buf), "%.1f%%", t->moisture_pct); set_label_if_changed(objects.lbl_03_moisture, buf); }
        if (objects.arc_03_temp) { int16_t v = (int16_t)t->temp_c; if (lv_arc_get_value(objects.arc_03_temp) != v) lv_arc_set_value(objects.arc_03_temp, v); }
        if (objects.arc_03_humidity) { int16_t v = (int16_t)t->humidity_rh; if (lv_arc_get_value(objects.arc_03_humidity) != v) lv_arc_set_value(objects.arc_03_humidity, v); }
        if (objects.arc_03_acidity) { int16_t v = acidity_arc_value(ARAWMATIC_MODE_SUN_BAKING, t->gas_res_ohm); if (lv_arc_get_value(objects.arc_03_acidity) != v) lv_arc_set_value(objects.arc_03_acidity, v); }
        if (objects.arc_03_moisture) { int16_t v = (int16_t)t->moisture_pct; if (lv_arc_get_value(objects.arc_03_moisture) != v) lv_arc_set_value(objects.arc_03_moisture, v); }
        if (objects.lbl_03_days) { format_days_hours(t->elapsed_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_03_days, buf); }
        if (objects.lbl_03_left_days) { format_days_hours(t->remaining_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_03_left_days, buf); }
        set_actuator_dot(objects.dot_03_uv, objects.lbl_03_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_03_heater, objects.lbl_03_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_03_fan, objects.lbl_03_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_03_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_03_t_min, buf); }
        if (objects.lbl_03_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_03_t_avg, buf); }
        if (objects.lbl_03_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_03_t_max, buf); }
        break;

    case SCREEN_ID_P2_04_CLOUD_REST:
        if (objects.lbl_04_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c); set_label_if_changed(objects.lbl_04_temp, buf); }
        if (objects.lbl_04_humidity) { snprintf(buf, sizeof(buf), "%.0f%%", t->humidity_rh); set_label_if_changed(objects.lbl_04_humidity, buf); }
        set_label_if_changed(objects.lbl_04_acidity, "Resting");
        if (objects.lbl_04_moisture) { snprintf(buf, sizeof(buf), "%.1f%%", t->moisture_pct); set_label_if_changed(objects.lbl_04_moisture, buf); }
        if (objects.arc_04_temp) { int16_t v = (int16_t)t->temp_c; if (lv_arc_get_value(objects.arc_04_temp) != v) lv_arc_set_value(objects.arc_04_temp, v); }
        if (objects.arc_04_humidity) { int16_t v = (int16_t)t->humidity_rh; if (lv_arc_get_value(objects.arc_04_humidity) != v) lv_arc_set_value(objects.arc_04_humidity, v); }
        if (objects.arc_04_acidity) { int16_t v = acidity_arc_value(ARAWMATIC_MODE_CLOUD_REST, t->gas_res_ohm); if (lv_arc_get_value(objects.arc_04_acidity) != v) lv_arc_set_value(objects.arc_04_acidity, v); }
        if (objects.arc_04_moisture) { int16_t v = (int16_t)t->moisture_pct; if (lv_arc_get_value(objects.arc_04_moisture) != v) lv_arc_set_value(objects.arc_04_moisture, v); }
        set_actuator_dot(objects.dot_04_uv, objects.lbl_04_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_04_heater, objects.lbl_04_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_04_fan, objects.lbl_04_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_04_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_04_t_min, buf); }
        if (objects.lbl_04_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_04_t_avg, buf); }
        if (objects.lbl_04_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_04_t_max, buf); }
        break;

    case SCREEN_ID_P2_05_AERATION:
        if (objects.lbl_05_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c); set_label_if_changed(objects.lbl_05_temp, buf); }
        if (objects.lbl_05_humidity) { snprintf(buf, sizeof(buf), "%.0f%%", t->humidity_rh); set_label_if_changed(objects.lbl_05_humidity, buf); }
        set_actuator_dot(objects.dot_05_uv, objects.lbl_05_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_05_heater, objects.lbl_05_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_05_fan, objects.lbl_05_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_05_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_05_t_min, buf); }
        if (objects.lbl_05_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_05_t_avg, buf); }
        if (objects.lbl_05_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_05_t_max, buf); }
        break;

    case SCREEN_ID_P2_09B_COOLDOWN:
        if (objects.lbl_09b_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c); set_label_if_changed(objects.lbl_09b_temp, buf); }
        set_actuator_dot(objects.dot_09b_uv, objects.lbl_09b_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_09b_heater, objects.lbl_09b_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_09b_fan, objects.lbl_09b_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_09b_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_09b_t_min, buf); }
        if (objects.lbl_09b_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_09b_t_avg, buf); }
        if (objects.lbl_09b_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_09b_t_max, buf); }
        break;

    case SCREEN_ID_P2_06_COMPLETE:
        if (objects.lbl_06_time) { format_days_hours(t->elapsed_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_06_time, buf); }
        if (objects.lbl_06_moist) { snprintf(buf, sizeof(buf), "%.1f%%", t->moisture_pct); set_label_if_changed(objects.lbl_06_moist, buf); }
        if (objects.lbl_06_cycles) { snprintf(buf, sizeof(buf), "%u cycles", (unsigned)t->resting_cycles); set_label_if_changed(objects.lbl_06_cycles, buf); }
        break;

    case SCREEN_ID_P2_11_SETTINGS:
        update_diagnostics_labels(&st);
        break;

    default:
        break;
    }

    /* Demo Mode auto-screen sync when user is viewing active drying flow */
    if (demo_simulator_is_enabled()) {
        if (s_active_screen == SCREEN_ID_P2_03_SUN_BAKING && t->mode == ARAWMATIC_MODE_CLOUD_REST) {
            nav_to(SCREEN_ID_P2_04_CLOUD_REST);
        } else if (s_active_screen == SCREEN_ID_P2_04_CLOUD_REST && t->mode == ARAWMATIC_MODE_SUN_BAKING) {
            nav_to(SCREEN_ID_P2_03_SUN_BAKING);
        } else if ((s_active_screen == SCREEN_ID_P2_03_SUN_BAKING || s_active_screen == SCREEN_ID_P2_04_CLOUD_REST)
                   && t->mode == ARAWMATIC_MODE_AERATION) {
            nav_to(SCREEN_ID_P2_05_AERATION);
        } else if (s_active_screen == SCREEN_ID_P2_05_AERATION && t->mode == ARAWMATIC_MODE_COMPLETE) {
            nav_to(SCREEN_ID_P2_06_COMPLETE);
        }
    }
}

/* ==================== Event Callbacks (LVGL Mutex Already Held) ==================== */

static void on_open_history(lv_event_t *e)
{
    (void)e;
    s_return_screen = s_active_screen;
    ui_history_refresh();
    nav_to(SCREEN_ID_P2_10_HISTORY);
}

static void on_open_settings(lv_event_t *e)
{
    (void)e;
    s_return_screen = s_active_screen;
    app_state_t st;
    app_state_get(&st);
    update_diagnostics_labels(&st);
    update_demo_button_visual(demo_simulator_is_enabled());
    nav_to(SCREEN_ID_P2_11_SETTINGS);
}

static void on_back_return(lv_event_t *e)
{
    (void)e;
    nav_to(s_return_screen);
}

static void on_start_drying(lv_event_t *e)
{
    (void)e;
    start_preflight();
}

static void on_preflight_cancel(lv_event_t *e)
{
    (void)e;
    s_preflight_running = false;
    demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
    nav_to(SCREEN_ID_P2_01_HOME);
}

static void on_stop_btn_event(lv_event_t *e)
{
    lv_event_code_t code = lv_event_get_code(e);
    int idx = (int)(intptr_t)lv_event_get_user_data(e);
    if (idx < 0 || idx >= STOP_BTN_COUNT) {
        return;
    }
    stop_hold_ui_t *ui = &s_stop_uis[idx];

    if (code == LV_EVENT_PRESSED) {
        s_stop_held_idx = idx;
        s_stop_press_us = esp_timer_get_time();
        s_stop_last_sec = 3;
        if (ui->fill_mask != NULL) {
            lv_obj_set_width(ui->fill_mask, 0);
            lv_obj_clear_flag(ui->fill_mask, LV_OBJ_FLAG_HIDDEN);
        }
        set_stop_hold_labels(ui, "HOLDING... 3s");
    } else if (code == LV_EVENT_RELEASED || code == LV_EVENT_PRESS_LOST) {
        reset_stop_hold_ui(ui);
        if (s_stop_held_idx == idx) {
            s_stop_held_idx = -1;
            s_stop_last_sec = -1;
        }
    }
}

static void on_modal_cancel(lv_event_t *e)
{
    (void)e;
    nav_to(s_modal_return_screen);
}

static void on_modal_confirm(lv_event_t *e)
{
    (void)e;
    demo_simulator_set_mode(ARAWMATIC_MODE_MANUAL_COOLDOWN);
    nav_to(SCREEN_ID_P2_09B_COOLDOWN);
}

static void on_go_home_idle(lv_event_t *e)
{
    (void)e;
    demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
    nav_to(SCREEN_ID_P2_01_HOME);
}

static void on_recovery_resume(lv_event_t *e)
{
    (void)e;
    demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);
    nav_to(SCREEN_ID_P2_03_SUN_BAKING);
}

static void on_history_batch_click(lv_event_t *e)
{
    uint8_t idx = (uint8_t)(uintptr_t)lv_event_get_user_data(e);
    ui_history_select_batch(idx);
}

static void on_history_tab_click(lv_event_t *e)
{
    uint8_t idx = (uint8_t)(uintptr_t)lv_event_get_user_data(e);
    ui_history_select_tab(idx);
}

static void on_bright_slider(lv_event_t *e)
{
    lv_obj_t *slider = lv_event_get_target(e);
    int32_t v = lv_slider_get_value(slider);
    apply_brightness((uint8_t)v, false);
}

static void on_bright_step(lv_event_t *e)
{
    int delta = (int)(intptr_t)lv_event_get_user_data(e);
    app_state_t st;
    app_state_get(&st);
    int next = (int)st.settings.brightness_pct + delta;
    if (next < 10) next = 10;
    if (next > 100) next = 100;
    apply_brightness((uint8_t)next, true);
}

static void on_autodim_toggle(lv_event_t *e)
{
    bool enabled = (uintptr_t)lv_event_get_user_data(e) != 0;
    app_state_t st;
    app_state_get(&st);
    st.settings.auto_dim_enabled = enabled;
    app_state_set_settings(&st.settings);
    set_toggle_btn_pair(objects.btn_11_dim_on, objects.btn_11_dim_off, enabled);
}

static void on_lang_toggle(lv_event_t *e)
{
    bool is_en = (uintptr_t)lv_event_get_user_data(e) != 0;
    app_state_t st;
    app_state_get(&st);
    st.settings.language = is_en ? APP_LANG_EN : APP_LANG_TL_EN;
    app_state_set_settings(&st.settings);
    set_toggle_btn_pair(objects.btn_11_lang_en, objects.btn_11_lang_tl, is_en);
}

static void on_demo_toggle(lv_event_t *e)
{
    (void)e;
    bool next = !demo_simulator_is_enabled();
    demo_simulator_set_enabled(next);

    app_state_t st;
    app_state_get(&st);
    st.settings.demo_mode = next;
    app_state_set_settings(&st.settings);

    update_demo_button_visual(next);
    update_diagnostics_labels(&st);
}

static void on_open_wifi_setup(lv_event_t *e)
{
    (void)e;
    nav_to(SCREEN_ID_P2_12_WIFI_SETUP);
}

static void on_wifi_back_settings(lv_event_t *e)
{
    (void)e;
    nav_to(SCREEN_ID_P2_11_SETTINGS);
}

static void on_wifi_rescan(lv_event_t *e)
{
    (void)e;
    s_rescan_running = true;
    s_rescan_start_us = esp_timer_get_time();
    if (objects.lbl_12_scan) {
        lv_label_set_text(objects.lbl_12_scan, "Scanning...");
    }
    if (objects.dot_12_scan) {
        lv_obj_set_style_bg_color(objects.dot_12_scan, lv_color_hex(0xD4842A),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
    }
}

static void on_wifi_forget(lv_event_t *e)
{
    (void)e;
    s_wifi_connected_sim = false;
    if (objects.lbl_12_conn_state) lv_label_set_text(objects.lbl_12_conn_state, "Not connected");
    if (objects.lbl_12_conn_net) lv_label_set_text(objects.lbl_12_conn_net, "No active network");
    if (objects.dot_12_conn) {
        lv_obj_set_style_bg_color(objects.dot_12_conn, lv_color_hex(0x3B4352),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_11_wifi_info) lv_label_set_text(objects.lbl_11_wifi_info, "Not connected");
}

static void on_wifi_net_click(lv_event_t *e)
{
    lv_obj_t *btn = lv_event_get_target(e);
    const char *fallback = (const char *)lv_event_get_user_data(e);
    lv_obj_t *lbl = find_first_label(btn);
    const char *ssid = (lbl != NULL) ? lv_label_get_text(lbl) : fallback;
    if (ssid == NULL || ssid[0] == '\0') {
        ssid = fallback;
    }

    strncpy(s_selected_ssid, ssid, sizeof(s_selected_ssid) - 1);
    s_selected_ssid[sizeof(s_selected_ssid) - 1] = '\0';

    char buf[64];
    if (objects.lbl_12b_title) {
        snprintf(buf, sizeof(buf), "Connect to %s", s_selected_ssid);
        lv_label_set_text(objects.lbl_12b_title, buf);
    }
    if (objects.lbl_12b_prompt) {
        snprintf(buf, sizeof(buf), "Enter Password for %s", s_selected_ssid);
        lv_label_set_text(objects.lbl_12b_prompt, buf);
    }
    if (objects.ta_12b_password) {
        lv_textarea_set_text(objects.ta_12b_password, "");
        lv_textarea_set_password_mode(objects.ta_12b_password, true);
    }
    if (objects.lbl_12b_show) {
        lv_label_set_text(objects.lbl_12b_show, "Show");
    }
    nav_to(SCREEN_ID_P2_12B_WIFI_PASSWORD);
}

static void on_wifi_pwd_back(lv_event_t *e)
{
    (void)e;
    nav_to(SCREEN_ID_P2_12_WIFI_SETUP);
}

static void on_wifi_pwd_show_toggle(lv_event_t *e)
{
    (void)e;
    if (objects.ta_12b_password == NULL) {
        return;
    }
    bool now_pwd = !lv_textarea_get_password_mode(objects.ta_12b_password);
    lv_textarea_set_password_mode(objects.ta_12b_password, now_pwd);
    if (objects.lbl_12b_show) {
        lv_label_set_text(objects.lbl_12b_show, now_pwd ? "Show" : "Hide");
    }
}

static void on_wifi_pwd_connect(lv_event_t *e)
{
    (void)e;
    s_wifi_connected_sim = true;
    char buf[64];
    if (objects.lbl_12_conn_state) lv_label_set_text(objects.lbl_12_conn_state, "Connected (Preview)");
    if (objects.lbl_12_conn_net) lv_label_set_text(objects.lbl_12_conn_net, s_selected_ssid);
    if (objects.dot_12_conn) {
        lv_obj_set_style_bg_color(objects.dot_12_conn, lv_color_hex(0x4DA870),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_11_wifi_info) {
        snprintf(buf, sizeof(buf), "Connected  \xe2\x80\xa2  %s", s_selected_ssid);
        lv_label_set_text(objects.lbl_11_wifi_info, buf);
    }
    ESP_LOGI(TAG, "Wi-Fi connect requested for SSID '%s' (Phase 2 wires real STA)", s_selected_ssid);
    nav_to(SCREEN_ID_P2_12_WIFI_SETUP);
}

static void on_demo_cycle_screen(lv_event_t *e)
{
    (void)e;
    if (!demo_simulator_is_enabled()) {
        return;
    }
    switch (s_active_screen) {
    case SCREEN_ID_P2_01_HOME:       demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING); nav_to(SCREEN_ID_P2_03_SUN_BAKING); break;
    case SCREEN_ID_P2_03_SUN_BAKING: demo_simulator_set_mode(ARAWMATIC_MODE_CLOUD_REST); nav_to(SCREEN_ID_P2_04_CLOUD_REST); break;
    case SCREEN_ID_P2_04_CLOUD_REST: demo_simulator_set_mode(ARAWMATIC_MODE_AERATION);   nav_to(SCREEN_ID_P2_05_AERATION);   break;
    case SCREEN_ID_P2_05_AERATION:   demo_simulator_set_mode(ARAWMATIC_MODE_COMPLETE);   nav_to(SCREEN_ID_P2_06_COMPLETE);   break;
    case SCREEN_ID_P2_06_COMPLETE:   demo_simulator_set_mode(ARAWMATIC_MODE_RECOVERY);   nav_to(SCREEN_ID_P2_07_RECOVERY);   break;
    case SCREEN_ID_P2_07_RECOVERY:   demo_simulator_set_mode(ARAWMATIC_MODE_FAULT);      nav_to(SCREEN_ID_P2_08_FAULT);      break;
    default:                         demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);       nav_to(SCREEN_ID_P2_01_HOME);       break;
    }
}

static void bind_click(lv_obj_t *obj, lv_event_cb_t cb, void *user_data)
{
    if (obj != NULL) {
        lv_obj_add_event_cb(obj, cb, LV_EVENT_CLICKED, user_data);
    }
}

static void bind_stop_btn(int idx, lv_obj_t *btn, lv_obj_t *base_lbl)
{
    if (btn != NULL && idx >= 0 && idx < STOP_BTN_COUNT) {
        init_stop_hold_ui(&s_stop_uis[idx], btn, base_lbl);
        void *ud = (void *)(intptr_t)idx;
        lv_obj_add_event_cb(btn, on_stop_btn_event, LV_EVENT_PRESSED, ud);
        lv_obj_add_event_cb(btn, on_stop_btn_event, LV_EVENT_RELEASED, ud);
        lv_obj_add_event_cb(btn, on_stop_btn_event, LV_EVENT_PRESS_LOST, ud);
    }
}

esp_err_t ui_controller_init(void)
{
    if (!bsp_lcd_7b_lock(0)) {
        ESP_LOGE(TAG, "Failed to lock LVGL for ui_init()");
        return ESP_FAIL;
    }

    ui_init();
    s_active_screen = SCREEN_ID_P2_01_HOME;
    if (objects.p2_01_home != NULL) {
        lv_scr_load(objects.p2_01_home);
        lv_obj_invalidate(objects.p2_01_home);
    }

    /* 01 Home */
    bind_click(objects.btn_01_start_drying, on_start_drying, NULL);
    bind_click(objects.btn_01_history, on_open_history, NULL);
    bind_click(objects.btn_01_settings, on_open_settings, NULL);

    /* 02 Pre-Flight */
    bind_click(objects.btn_02_cancel, on_preflight_cancel, NULL);

    /* 03 Sun-Baking */
    bind_click(objects.btn_03_history, on_open_history, NULL);
    bind_click(objects.btn_03_settings, on_open_settings, NULL);
    bind_stop_btn(0, objects.btn_03_stop, objects.lbl_03_stop_text);

    /* 04 Cloud-Rest */
    bind_click(objects.btn_04_history, on_open_history, NULL);
    bind_click(objects.btn_04_settings, on_open_settings, NULL);
    bind_stop_btn(1, objects.btn_04_stop, objects.lbl_04_stop_text);

    /* 05 Aeration */
    bind_click(objects.btn_05_history, on_open_history, NULL);
    bind_click(objects.btn_05_settings, on_open_settings, NULL);
    bind_stop_btn(2, objects.btn_05_stop, objects.lbl_05_stop_text);

    /* 09 Stop Modal & 09b Cooldown */
    bind_click(objects.btn_09_cancel, on_modal_cancel, NULL);
    bind_click(objects.btn_09_confirm, on_modal_confirm, NULL);
    bind_click(objects.btn_09b_history, on_open_history, NULL);
    bind_click(objects.btn_09b_settings, on_open_settings, NULL);
    bind_click(objects.btn_09b_home, on_go_home_idle, NULL);

    /* 06 Complete */
    bind_click(objects.btn_06_history, on_open_history, NULL);
    bind_click(objects.btn_06_history_big, on_open_history, NULL);
    bind_click(objects.btn_06_settings, on_open_settings, NULL);
    bind_click(objects.btn_06_done, on_go_home_idle, NULL);

    /* 07 Recovery & 08 Fault */
    bind_click(objects.btn_07_resume, on_recovery_resume, NULL);
    bind_click(objects.btn_07_discard, on_go_home_idle, NULL);
    bind_click(objects.btn_08_retry, on_start_drying, NULL);
    bind_click(objects.btn_08_home, on_go_home_idle, NULL);

    /* 10 History */
    bind_click(objects.btn_10_back, on_back_return, NULL);
    lv_obj_t *hist_cards[4] = {
        objects.card_10_b4, objects.card_10_b3, objects.card_10_b2, objects.card_10_b1
    };
    for (uintptr_t i = 0; i < 4; i++) {
        if (hist_cards[i] != NULL) {
            lv_obj_add_flag(hist_cards[i], LV_OBJ_FLAG_CLICKABLE);
            bind_click(hist_cards[i], on_history_batch_click, (void *)i);
        }
    }
    bind_click(objects.btn_10_tab_trh,   on_history_tab_click, (void *)0);
    bind_click(objects.btn_10_tab_moist, on_history_tab_click, (void *)1);
    bind_click(objects.btn_10_tab_acid,  on_history_tab_click, (void *)2);

    /* 11 Settings */
    bind_click(objects.btn_11_back, on_back_return, NULL);
    if (objects.slider_11_brightness != NULL) {
        lv_slider_set_range(objects.slider_11_brightness, 10, 100);
        lv_slider_set_value(objects.slider_11_brightness, 80, LV_ANIM_OFF);
        lv_obj_add_event_cb(objects.slider_11_brightness, on_bright_slider,
                            LV_EVENT_VALUE_CHANGED, NULL);
    }
    bind_click(objects.btn_11_bright_minus, on_bright_step, (void *)(intptr_t)-10);
    bind_click(objects.btn_11_bright_plus,  on_bright_step, (void *)(intptr_t)10);
    bind_click(objects.btn_11_dim_on,  on_autodim_toggle, (void *)1);
    bind_click(objects.btn_11_dim_off, on_autodim_toggle, (void *)0);
    bind_click(objects.btn_11_lang_en, on_lang_toggle, (void *)1);
    bind_click(objects.btn_11_lang_tl, on_lang_toggle, (void *)0);
    bind_click(objects.btn_11_wifi_setup, on_open_wifi_setup, NULL);
    bind_click(objects.btn_11_demo, on_demo_toggle, NULL);

    /* 12 Wi-Fi Setup */
    bind_click(objects.btn_12_back, on_wifi_back_settings, NULL);
    bind_click(objects.btn_12_rescan, on_wifi_rescan, NULL);
    bind_click(objects.btn_12_forget, on_wifi_forget, NULL);
    bind_click(objects.btn_12_net_1, on_wifi_net_click, "FarmHouse_2.4G");
    bind_click(objects.btn_12_net_2, on_wifi_net_click, "Arawmatic_AP");
    bind_click(objects.btn_12_net_3, on_wifi_net_click, "PLDT_HomeFiber");
    bind_click(objects.btn_12_net_4, on_wifi_net_click, "Lea_Phone_Hotspot");
    bind_click(objects.btn_12_net_5, on_wifi_net_click, "DryingShed_Guest");

    /* 12b Wi-Fi Password */
    bind_click(objects.btn_12b_back, on_wifi_pwd_back, NULL);
    bind_click(objects.btn_12b_show, on_wifi_pwd_show_toggle, NULL);
    bind_click(objects.btn_12b_connect, on_wifi_pwd_connect, NULL);
    if (objects.kb_12b_wifi != NULL && objects.ta_12b_password != NULL) {
        lv_keyboard_set_textarea(objects.kb_12b_wifi, objects.ta_12b_password);
        lv_obj_add_event_cb(objects.kb_12b_wifi, on_wifi_pwd_connect, LV_EVENT_READY, NULL);
    }

    /* Demo Mode quick-tour shortcut: tap the mode pill label in topbar */
    lv_obj_t *tour_lbls[4] = {
        objects.lbl_01_state, objects.lbl_03_state, objects.lbl_04_state, objects.lbl_05_state
    };
    for (int i = 0; i < 4; i++) {
        if (tour_lbls[i] != NULL) {
            lv_obj_add_flag(tour_lbls[i], LV_OBJ_FLAG_CLICKABLE);
            bind_click(tour_lbls[i], on_demo_cycle_screen, NULL);
        }
    }

    /* Sync UI brightness readout to 100% without writing CH32V003 PWM register at boot */
    {
        app_state_t st;
        app_state_get(&st);
        st.settings.brightness_pct = 100;
        app_state_set_settings(&st.settings);
        if (objects.slider_11_brightness != NULL) {
            lv_slider_set_value(objects.slider_11_brightness, 100, LV_ANIM_OFF);
        }
        if (objects.lbl_11_bright != NULL) {
            lv_label_set_text(objects.lbl_11_bright, "100%");
        }
        update_diagnostics_labels(&st);
    }
    refresh_active_telemetry_ui();
    s_last_heartbeat_us = esp_timer_get_time();
    bsp_lcd_7b_unlock();

    ESP_LOGI(TAG, "All 14 EEZ Studio LVGL 8.4 screens initialized and wired");
    return ESP_OK;
}

void ui_controller_tick(void)
{
    int64_t now_us = esp_timer_get_time();

    if (!bsp_lcd_7b_lock(50)) {
        s_lock_timeouts++;
        if ((now_us - s_last_heartbeat_us) >= 5000000LL) {
            s_last_heartbeat_us = now_us;
            ESP_LOGW(TAG, "LVGL lock timeout! (count=%lu)", (unsigned long)s_lock_timeouts);
        }
        return;
    }

    /* Pre-flight automated 5-step sequence */
    if (s_preflight_running && s_active_screen == SCREEN_ID_P2_02_PREFLIGHT) {
        if ((now_us - s_preflight_last_us) >= PREFLIGHT_STEP_US) {
            s_preflight_last_us = now_us;
            s_preflight_step++;
            if (s_preflight_step <= 5) {
                update_preflight_step_visuals(s_preflight_step);
            } else {
                s_preflight_running = false;
                demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);
                nav_to(SCREEN_ID_P2_03_SUN_BAKING);
            }
        }
    }

    /* 3-second hold-to-stop clipped white progress bar fill */
    if (s_stop_held_idx >= 0 && s_stop_held_idx < STOP_BTN_COUNT) {
        stop_hold_ui_t *ui = &s_stop_uis[s_stop_held_idx];
        int64_t held_us = now_us - s_stop_press_us;
        if (held_us < 0) held_us = 0;

        if (held_us >= STOP_HOLD_US) {
            if (ui->fill_mask != NULL) {
                lv_obj_set_width(ui->fill_mask, STOP_BTN_W);
            }
            set_stop_hold_labels(ui, "STOPPING...");
            s_stop_held_idx = -1;
            s_stop_last_sec = -1;
            s_modal_return_screen = s_active_screen;
            nav_to(SCREEN_ID_P2_09_STOP_MODAL);
            reset_stop_hold_ui(ui);
        } else {
            int32_t fill_w = (int32_t)((held_us * (int64_t)STOP_BTN_W) / STOP_HOLD_US);
            if (fill_w > STOP_BTN_W) fill_w = STOP_BTN_W;
            if (ui->fill_mask != NULL) {
                lv_obj_set_width(ui->fill_mask, fill_w);
            }
            int rem_sec = (int)((STOP_HOLD_US - held_us + 999999LL) / 1000000LL);
            if (rem_sec != s_stop_last_sec) {
                s_stop_last_sec = rem_sec;
                char buf[24];
                snprintf(buf, sizeof(buf), "HOLDING... %ds", rem_sec);
                set_stop_hold_labels(ui, buf);
            }
        }
    }

    /* Simulated Wi-Fi rescan completion */
    if (s_rescan_running && (now_us - s_rescan_start_us) >= RESCAN_DONE_US) {
        s_rescan_running = false;
        if (objects.lbl_12_scan) {
            lv_label_set_text(objects.lbl_12_scan,
                              s_wifi_connected_sim ? "Connected  \xe2\x80\xa2  5 networks found"
                                                   : "5 networks found");
        }
        if (objects.dot_12_scan) {
            lv_obj_set_style_bg_color(objects.dot_12_scan, lv_color_hex(0x4DA870),
                                      LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }

    /* Idle auto-dim handling */
    app_state_t st;
    app_state_get(&st);
    uint32_t idle_ms = lv_disp_get_inactive_time(NULL);
    if (st.settings.auto_dim_enabled) {
        if (!s_is_dimmed && idle_ms >= AUTO_DIM_TIMEOUT_MS) {
            s_is_dimmed = true;
            uint8_t dim_pct = (st.settings.brightness_pct > AUTO_DIM_PCT)
                                  ? AUTO_DIM_PCT
                                  : st.settings.brightness_pct;
            (void)bsp_lcd_7b_set_backlight(dim_pct);
        } else if (s_is_dimmed && idle_ms < 1000U) {
            s_is_dimmed = false;
            (void)bsp_lcd_7b_set_backlight(st.settings.brightness_pct);
        }
    } else if (s_is_dimmed) {
        s_is_dimmed = false;
        (void)bsp_lcd_7b_set_backlight(st.settings.brightness_pct);
    }

    /* 2 Hz live telemetry & thermal canvas update */
    if ((now_us - s_last_ui_refresh_us) >= TELEMETRY_UI_US) {
        s_last_ui_refresh_us = now_us;
        refresh_active_telemetry_ui();
    }

    /* 5-second diagnostic heartbeat */
    if ((now_us - s_last_heartbeat_us) >= 5000000LL) {
        s_last_heartbeat_us = now_us;
        ESP_LOGI(TAG, "UI alive: scr=%d, lock_timeouts=%lu, idle_ms=%lu",
                 (int)s_active_screen, (unsigned long)s_lock_timeouts, (unsigned long)idle_ms);
    }

    bsp_lcd_7b_unlock();
}
