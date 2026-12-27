#include "ui_controller.h"

#include <math.h>
#include <stdio.h>
#include <string.h>
#include "app_state.h"
#include "bsp_lcd_7b.h"
#include "cloud_sync.h"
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
#include "wifi_manager.h"

static const char *TAG = "ui_controller";

#define STOP_HOLD_US           (3000000LL)  /* 3-second press-and-hold safety */
#define PREFLIGHT_STEP_US      (1000000LL)  /* 1.0s per check (5s total) */
#define PREFLIGHT_HOLD_DONE_US (600000LL)   /* Show 5/5 OK briefly before baking */
#define TELEMETRY_UI_US        (500000LL)   /* 2 Hz live label check (dirty-only) */
#define THERMAL_ACTIVE_US    (1000000LL)  /* 1 Hz thermal update on active screens */
#define AUTO_DIM_TIMEOUT_MS  (300000U)    /* 5 min idle auto-dim */
#define AUTO_DIM_PCT         (40U)        /* Safe flicker-free AP3032 floor */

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

/* Real Wi-Fi setup UI state */
typedef struct {
    lv_obj_t *btn;
    lv_obj_t *dot;
    lv_obj_t *lbl_ssid;
    lv_obj_t *lbl_sub;
    lv_obj_t *img_sig;
    lv_obj_t *img_lock;
    lv_obj_t *lbl_tag;
} wifi_row_ui_t;

static wifi_row_ui_t   s_wifi_rows[WIFI_MANAGER_MAX_APS];
static wifi_ap_entry_t s_displayed_aps[WIFI_MANAGER_MAX_APS];
static size_t          s_displayed_ap_count = 0;
static char            s_selected_ssid[33] = "";
static wifi_sec_type_t s_selected_sec = WIFI_SEC_WPA2;
static uint32_t        s_last_wifi_state_gen = UINT32_MAX;
static uint32_t        s_last_wifi_scan_gen = UINT32_MAX;

/* Auto-dim & refresh timers */
static bool             s_is_dimmed = false;
static lv_obj_t        *s_dim_wake_overlay = NULL;
static lv_obj_t        *s_qr_widget = NULL;
static arawmatic_mode_t s_prev_alert_mode = ARAWMATIC_MODE_IDLE;
static int64_t          s_last_sync_ui_us = 0;
static int64_t          s_last_ui_refresh_us = 0;
static int64_t          s_last_thermal_us = 0;
static int64_t          s_last_heartbeat_us = 0;
static uint32_t         s_lock_timeouts = 0;
static float            s_thermal_frame[ARAWMATIC_THERMAL_POINTS];

typedef struct {
    lv_obj_t *fill;
    lv_obj_t *marker;
    lv_obj_t *val_lbl;
} thermal_meter_ui_t;

/* Indexed: 0 = Sun-Baking, 1 = Cloud-Rest, 2 = Aeration, 3 = Cooldown */
static thermal_meter_ui_t s_thermal_meters[4];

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
    case SCREEN_ID_P2_12C_PAIR_QR:       return objects.p2_12c_pair_qr;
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

static void format_days_headline(uint32_t sec, char *out, size_t out_len)
{
    uint32_t days = sec / 86400U;
    snprintf(out, out_len, "%u %s", (unsigned)days, (days == 1U) ? "DAY" : "DAYS");
}

static void format_hm_caption(uint32_t sec, const char *suffix, char *out, size_t out_len)
{
    uint32_t hrs = (sec % 86400U) / 3600U;
    uint32_t mins = (sec % 3600U) / 60U;
    snprintf(out, out_len, "%uh %02um %s", (unsigned)hrs, (unsigned)mins, suffix);
}

static void format_mm_ss(uint32_t sec, char *out, size_t out_len)
{
    uint32_t mins = sec / 60U;
    uint32_t secs = sec % 60U;
    snprintf(out, out_len, "%02u:%02u", (unsigned)mins, (unsigned)secs);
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
    if (pct < 30U) pct = 30U;
    if (pct > 100U) pct = 100U;

    app_state_t st;
    app_state_get(&st);
    st.settings.brightness_pct = pct;
    app_state_set_settings(&st.settings);

    s_is_dimmed = false;
    if (s_dim_wake_overlay != NULL) {
        lv_obj_add_flag(s_dim_wake_overlay, LV_OBJ_FLAG_HIDDEN);
    }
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
            lv_label_set_text(stats[i], passed ? "OK" : (checking ? "CHECKING..." : "WAITING"));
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

    uint8_t mask = (done_count >= 5U) ? ARAWMATIC_PREFLIGHT_ALL_MASK
                                      : (uint8_t)((1U << done_count) - 1U);
    app_state_set_preflight(done_count, mask);

    demo_simulator_set_preflight_progress(done_count);
    cloud_sync_notify_state_changed();
}

static void start_preflight(void)
{
    cloud_sync_set_offline_sim(false);
    s_preflight_running = true;
    s_preflight_step = 0;
    s_preflight_last_us = esp_timer_get_time();
    demo_simulator_set_mode(ARAWMATIC_MODE_PREFLIGHT);
    update_preflight_step_visuals(0);
    nav_to(SCREEN_ID_P2_02_PREFLIGHT);
}

static void setup_thermal_scale_widget(lv_obj_t *lbl45,
                                       lv_obj_t *segs[6],
                                       lv_obj_t *red_line,
                                       lv_obj_t *lbl40,
                                       lv_obj_t *lbl20,
                                       bool standby,
                                       thermal_meter_ui_t *out_meter)
{
    lv_obj_t *scale_box = (red_line != NULL) ? lv_obj_get_parent(red_line) : NULL;
    if (scale_box == NULL) {
        return;
    }

    /* Ironbow legend stops matching ui_thermal.c (top to bottom: 42.9..22.1 C) */
    static const uint32_t k_ironbow_seg_hex[6] = {
        0xFBE499, 0xEA9A33, 0xD0533B, 0x7B316E, 0x2D1F55, 0x141226
    };
    lv_opa_t dim_opa = standby ? 110 : LV_OPA_COVER;

    for (int i = 0; i < 6; i++) {
        if (segs[i] != NULL) {
            lv_obj_set_pos(segs[i], 3, 22 + i * 28);
            lv_obj_set_size(segs[i], 8, 28);
            lv_obj_set_style_bg_color(segs[i], lv_color_hex(k_ironbow_seg_hex[i]),
                                      LV_PART_MAIN | LV_STATE_DEFAULT);
            lv_obj_set_style_bg_opa(segs[i], dim_opa, LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }

    if (lbl45 != NULL) {
        lv_obj_set_pos(lbl45, 0, 4);
        lv_obj_set_width(lbl45, 26);
        lv_obj_set_style_text_opa(lbl45, dim_opa, LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (lbl20 != NULL) {
        lv_obj_set_pos(lbl20, 0, 196);
        lv_obj_set_width(lbl20, 26);
        lv_obj_set_style_text_opa(lbl20, dim_opa, LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (lbl40 != NULL) {
        lv_obj_set_pos(lbl40, 26, 50);
        lv_obj_set_style_text_opa(lbl40, dim_opa, LV_PART_MAIN | LV_STATE_DEFAULT);
    }

    /* Second vertical track: actual live peak tray reading */
    lv_obj_t *track = lv_obj_create(scale_box);
    lv_obj_set_pos(track, 14, 22);
    lv_obj_set_size(track, 8, 168);
    lv_obj_clear_flag(track, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_style_bg_color(track, lv_color_hex(0x1C232D), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_bg_opa(track, dim_opa, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_border_width(track, 1, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_border_color(track, lv_color_hex(0x2C3544), LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_radius(track, 2, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_set_style_pad_all(track, 0, LV_PART_MAIN | LV_STATE_DEFAULT);

    if (!standby && out_meter != NULL) {
        lv_obj_t *fill = lv_obj_create(scale_box);
        lv_obj_set_pos(fill, 15, 190);
        lv_obj_set_size(fill, 6, 0);
        lv_obj_clear_flag(fill, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_set_style_bg_opa(fill, LV_OPA_COVER, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_border_width(fill, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_radius(fill, 1, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_pad_all(fill, 0, LV_PART_MAIN | LV_STATE_DEFAULT);

        out_meter->fill = fill;
    }

    /* Stretch red 40 C limit line across both bars */
    lv_obj_set_pos(red_line, 1, 56);
    lv_obj_set_size(red_line, 23, 2);
    lv_obj_set_style_bg_opa(red_line, dim_opa, LV_PART_MAIN | LV_STATE_DEFAULT);
    lv_obj_move_foreground(red_line);

    if (!standby && out_meter != NULL) {
        lv_obj_t *marker = lv_obj_create(scale_box);
        lv_obj_set_pos(marker, 0, 100);
        lv_obj_set_size(marker, 25, 3);
        lv_obj_clear_flag(marker, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_set_style_bg_color(marker, lv_color_hex(0xECEFF4), LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_bg_opa(marker, LV_OPA_COVER, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_border_width(marker, 1, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_border_color(marker, lv_color_hex(0x0B0D10), LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_radius(marker, 1, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_pad_all(marker, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_move_foreground(marker);

        lv_obj_t *val_lbl = lv_label_create(scale_box);
        lv_obj_set_style_text_font(val_lbl, &ui_font_jbmono_m_10, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_text_color(val_lbl, lv_color_hex(0xECEFF4), LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_pos(val_lbl, 26, 94);
        lv_label_set_text(val_lbl, "");

        out_meter->marker = marker;
        out_meter->val_lbl = val_lbl;
    }
}

static void update_thermal_meter_ui(int slot, float max_c)
{
    if (slot < 0 || slot >= 4) {
        return;
    }
    thermal_meter_ui_t *m = &s_thermal_meters[slot];
    if (m->fill == NULL || m->marker == NULL || m->val_lbl == NULL) {
        return;
    }

    float c = max_c;
    if (c < 20.0f) c = 20.0f;
    if (c > 45.0f) c = 45.0f;
    float frac = (c - 20.0f) / 25.0f;

    int fill_h = (int)(frac * 166.0f + 0.5f);
    if (fill_h < 2) fill_h = 2;
    if (fill_h > 166) fill_h = 166;
    int top_y = 189 - fill_h;

    int marker_y = 22 + (int)((1.0f - frac) * 168.0f + 0.5f);
    if (marker_y < 22) marker_y = 22;
    if (marker_y > 190) marker_y = 190;

    uint32_t fill_col = (max_c >= ARAWMATIC_HOTSPOT_LIMIT_C) ? 0xE05252
                      : ((max_c >= 34.0f) ? 0xE8922D : 0x4EA3D8);
    uint32_t mark_col = (max_c >= ARAWMATIC_HOTSPOT_LIMIT_C) ? 0xFF6B6B : 0xECEFF4;

    lv_obj_set_pos(m->fill, 15, top_y);
    lv_obj_set_height(m->fill, fill_h);
    lv_obj_set_style_bg_color(m->fill, lv_color_hex(fill_col), LV_PART_MAIN | LV_STATE_DEFAULT);

    lv_obj_set_pos(m->marker, 0, marker_y - 1);
    lv_obj_set_style_bg_color(m->marker, lv_color_hex(mark_col), LV_PART_MAIN | LV_STATE_DEFAULT);

    int val_y = marker_y - 6;
    if (val_y < 18) val_y = 18;
    if (val_y > 184) val_y = 184;
    int diff = (val_y > 50) ? (val_y - 50) : (50 - val_y);
    if (diff < 12) {
        val_y = (marker_y <= 56) ? 38 : 62;
    }

    char tbuf[16];
    snprintf(tbuf, sizeof(tbuf), "%.0f\xc2\xb0", (double)max_c);
    set_label_if_changed(m->val_lbl, tbuf);
    lv_obj_set_pos(m->val_lbl, 26, val_y);
    lv_obj_set_style_text_color(m->val_lbl, lv_color_hex(mark_col), LV_PART_MAIN | LV_STATE_DEFAULT);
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

    /* Determine whether active screen contains a live thermal heatmap widget */
    lv_obj_t *thermal_img = NULL;
    switch (s_active_screen) {
    case SCREEN_ID_P2_03_SUN_BAKING: thermal_img = objects.img_03_thermal;  break;
    case SCREEN_ID_P2_04_CLOUD_REST: thermal_img = objects.img_04_thermal;  break;
    case SCREEN_ID_P2_05_AERATION:   thermal_img = objects.img_05_thermal;  break;
    case SCREEN_ID_P2_09B_COOLDOWN:  thermal_img = objects.img_09b_thermal; break;
    default: break;
    }

    if (thermal_img != NULL && (s_last_thermal_us == 0 || (now_us - s_last_thermal_us) >= THERMAL_ACTIVE_US)) {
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
        set_label_if_changed(objects.lbl_01_t_min, "-- \xc2\xb0""C");
        set_label_if_changed(objects.lbl_01_t_avg, "-- \xc2\xb0""C");
        set_label_if_changed(objects.lbl_01_t_max, "-- \xc2\xb0""C");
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
        if (objects.lbl_03_days) { format_days_headline(t->elapsed_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_03_days, buf); }
        if (objects.lbl_03_elapsed) { format_hm_caption(t->elapsed_sec, "so far", buf, sizeof(buf)); set_label_if_changed(objects.lbl_03_elapsed, buf); }
        if (objects.lbl_03_left_days) { format_days_headline(t->remaining_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_03_left_days, buf); }
        if (objects.lbl_03_left_sub) { format_hm_caption(t->remaining_sec, "left", buf, sizeof(buf)); set_label_if_changed(objects.lbl_03_left_sub, buf); }
        set_actuator_dot(objects.dot_03_uv, objects.lbl_03_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_03_heater, objects.lbl_03_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_03_fan, objects.lbl_03_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_03_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_03_t_min, buf); }
        if (objects.lbl_03_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_03_t_avg, buf); }
        if (objects.lbl_03_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_03_t_max, buf); }
        update_thermal_meter_ui(0, t->thermal_max_c);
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
        if (objects.lbl_04_days) { format_days_headline(t->elapsed_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_04_days, buf); }
        if (objects.lbl_04_elapsed) { format_hm_caption(t->elapsed_sec, "so far", buf, sizeof(buf)); set_label_if_changed(objects.lbl_04_elapsed, buf); }
        if (objects.lbl_04_left_days) { format_days_headline(t->remaining_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_04_left_days, buf); }
        if (objects.lbl_04_left_sub) { format_hm_caption(t->remaining_sec, "left", buf, sizeof(buf)); set_label_if_changed(objects.lbl_04_left_sub, buf); }
        set_actuator_dot(objects.dot_04_uv, objects.lbl_04_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_04_heater, objects.lbl_04_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_04_fan, objects.lbl_04_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_04_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_04_t_min, buf); }
        if (objects.lbl_04_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_04_t_avg, buf); }
        if (objects.lbl_04_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_04_t_max, buf); }
        update_thermal_meter_ui(1, t->thermal_max_c);
        break;

    case SCREEN_ID_P2_05_AERATION: {
        uint32_t rem = (t->remaining_sec > 1800U) ? 1800U : t->remaining_sec;
        if (objects.lbl_05_timer) { format_mm_ss(rem, buf, sizeof(buf)); set_label_if_changed(objects.lbl_05_timer, buf); }
        if (objects.bar_05_cool) {
            int32_t pct = (int32_t)(((1800U - rem) * 100U) / 1800U);
            if (lv_bar_get_value(objects.bar_05_cool) != pct) lv_bar_set_value(objects.bar_05_cool, pct, LV_ANIM_OFF);
        }
        if (objects.lbl_05_goal_val) { snprintf(buf, sizeof(buf), "Bean Moisture: %.1f%%", t->moisture_pct); set_label_if_changed(objects.lbl_05_goal_val, buf); }
        if (objects.lbl_05_goal_sub) {
            uint32_t d = t->elapsed_sec / 86400U;
            uint32_t h = (t->elapsed_sec % 86400U) / 3600U;
            snprintf(buf, sizeof(buf), "Total Drying Time: %u Days, %u Hours", (unsigned)d, (unsigned)h);
            set_label_if_changed(objects.lbl_05_goal_sub, buf);
        }
        if (objects.lbl_05_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c); set_label_if_changed(objects.lbl_05_temp, buf); }
        if (objects.lbl_05_humidity) { snprintf(buf, sizeof(buf), "%.0f%%", t->humidity_rh); set_label_if_changed(objects.lbl_05_humidity, buf); }
        set_actuator_dot(objects.dot_05_uv, objects.lbl_05_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_05_heater, objects.lbl_05_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_05_fan, objects.lbl_05_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_05_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_05_t_min, buf); }
        if (objects.lbl_05_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_05_t_avg, buf); }
        if (objects.lbl_05_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_05_t_max, buf); }
        update_thermal_meter_ui(2, t->thermal_max_c);
        break;
    }

    case SCREEN_ID_P2_09B_COOLDOWN: {
        uint32_t rem = (t->remaining_sec > 300U) ? 300U : t->remaining_sec;
        if (objects.lbl_09b_timer) { format_mm_ss(rem, buf, sizeof(buf)); set_label_if_changed(objects.lbl_09b_timer, buf); }
        if (objects.bar_09b_cool) {
            int32_t pct = (int32_t)(((300U - rem) * 100U) / 300U);
            if (lv_bar_get_value(objects.bar_09b_cool) != pct) lv_bar_set_value(objects.bar_09b_cool, pct, LV_ANIM_OFF);
        }
        if (objects.lbl_09b_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->temp_c); set_label_if_changed(objects.lbl_09b_temp, buf); }
        set_actuator_dot(objects.dot_09b_uv, objects.lbl_09b_uv, uv_on, 0xD4842A, "UV");
        set_actuator_dot(objects.dot_09b_heater, objects.lbl_09b_heater, ht_on, 0xD4842A, "Heater");
        set_actuator_dot(objects.dot_09b_fan, objects.lbl_09b_fan, fn_on, 0x4DA870, "Fan");
        if (objects.lbl_09b_t_min) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_min_c); set_label_if_changed(objects.lbl_09b_t_min, buf); }
        if (objects.lbl_09b_t_avg) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_avg_c); set_label_if_changed(objects.lbl_09b_t_avg, buf); }
        if (objects.lbl_09b_t_max) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", t->thermal_max_c); set_label_if_changed(objects.lbl_09b_t_max, buf); }
        update_thermal_meter_ui(3, t->thermal_max_c);
        break;
    }

    case SCREEN_ID_P2_06_COMPLETE:
        if (objects.lbl_06_time) { format_days_hours(t->elapsed_sec, buf, sizeof(buf)); set_label_if_changed(objects.lbl_06_time, buf); }
        if (objects.lbl_06_moist) { snprintf(buf, sizeof(buf), "%.1f%%", t->moisture_pct); set_label_if_changed(objects.lbl_06_moist, buf); }
        if (objects.lbl_06_max_temp) { snprintf(buf, sizeof(buf), "%.1f\xc2\xb0""C", fmaxf(39.4f, t->thermal_max_c)); set_label_if_changed(objects.lbl_06_max_temp, buf); }
        if (objects.lbl_06_cycles) { snprintf(buf, sizeof(buf), "%ux", (unsigned)t->resting_cycles); set_label_if_changed(objects.lbl_06_cycles, buf); }
        break;

    case SCREEN_ID_P2_07_RECOVERY: {
        uint32_t d = t->elapsed_sec / 86400U;
        uint32_t h = (t->elapsed_sec % 86400U) / 3600U;
        uint32_t m = (t->elapsed_sec % 3600U) / 60U;
        if (objects.lbl_07_batch) { snprintf(buf, sizeof(buf), "Batch #%02u", (unsigned)(t->batch_id > 0 ? t->batch_id : 5)); set_label_if_changed(objects.lbl_07_batch, buf); }
        if (objects.lbl_07_time) { snprintf(buf, sizeof(buf), "Day %u, %uh %02um", (unsigned)d, (unsigned)h, (unsigned)m); set_label_if_changed(objects.lbl_07_time, buf); }
        if (objects.lbl_07_moist) { snprintf(buf, sizeof(buf), "%.1f%%", t->moisture_pct); set_label_if_changed(objects.lbl_07_moist, buf); }
        break;
    }

    case SCREEN_ID_P2_08_FAULT: {
        bool f_uart = (t->fault_flags & ARAWMATIC_FAULT_UART_LINK) != 0;
        bool f_sht  = (t->fault_flags & ARAWMATIC_FAULT_SHT45) != 0;
        bool f_bme  = (t->fault_flags & ARAWMATIC_FAULT_BME680) != 0;
        bool f_mlx  = (t->fault_flags & ARAWMATIC_FAULT_MLX90640) != 0;
        lv_obj_t *st_lbls[4] = { objects.lbl_08_st1, objects.lbl_08_st2, objects.lbl_08_st3, objects.lbl_08_st4 };
        bool failed[4] = { f_uart, f_sht, f_bme, f_mlx };
        for (int i = 0; i < 4; i++) {
            if (st_lbls[i] != NULL) {
                set_label_if_changed(st_lbls[i], failed[i] ? "FAILED" : "OK");
                lv_obj_set_style_text_color(st_lbls[i], lv_color_hex(failed[i] ? 0xD9433C : 0x4DA870),
                                            LV_PART_MAIN | LV_STATE_DEFAULT);
            }
        }
        if (objects.lbl_08_st5 != NULL) {
            set_label_if_changed(objects.lbl_08_st5, "LOCKED OFF");
        }
        break;
    }

    case SCREEN_ID_P2_11_SETTINGS:
        update_diagnostics_labels(&st);
        break;

    default:
        break;
    }

    /* Auto-navigate when aeration timer finishes, and demo-sync active cycle screens */
    if (s_active_screen == SCREEN_ID_P2_05_AERATION && t->mode == ARAWMATIC_MODE_COMPLETE) {
        nav_to(SCREEN_ID_P2_06_COMPLETE);
    } else if (demo_simulator_is_enabled()) {
        if (s_active_screen == SCREEN_ID_P2_03_SUN_BAKING && t->mode == ARAWMATIC_MODE_CLOUD_REST) {
            nav_to(SCREEN_ID_P2_04_CLOUD_REST);
        } else if (s_active_screen == SCREEN_ID_P2_04_CLOUD_REST && t->mode == ARAWMATIC_MODE_SUN_BAKING) {
            nav_to(SCREEN_ID_P2_03_SUN_BAKING);
        } else if ((s_active_screen == SCREEN_ID_P2_03_SUN_BAKING || s_active_screen == SCREEN_ID_P2_04_CLOUD_REST)
                   && t->mode == ARAWMATIC_MODE_AERATION) {
            nav_to(SCREEN_ID_P2_05_AERATION);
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
    cloud_sync_set_offline_sim(false);
    s_preflight_running = false;
    app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
    demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
    nav_to(SCREEN_ID_P2_01_HOME);
    cloud_sync_notify_state_changed();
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
    cloud_sync_set_offline_sim(false);
    s_preflight_running = false;
    app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
    demo_simulator_set_mode(ARAWMATIC_MODE_MANUAL_COOLDOWN);
    nav_to(SCREEN_ID_P2_09B_COOLDOWN);
    cloud_sync_notify_state_changed();
}

static void on_go_home_idle(lv_event_t *e)
{
    (void)e;
    cloud_sync_set_offline_sim(false);
    s_preflight_running = false;
    app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
    demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
    nav_to(SCREEN_ID_P2_01_HOME);
    cloud_sync_notify_state_changed();
}

static void on_recovery_resume(lv_event_t *e)
{
    (void)e;
    cloud_sync_set_offline_sim(false);
    s_preflight_running = false;
    app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
    demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);
    nav_to(SCREEN_ID_P2_03_SUN_BAKING);
    cloud_sync_notify_state_changed();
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
    if (next < 30) next = 30;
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

static void on_dim_wake(lv_event_t *e)
{
    (void)e;
    if (s_dim_wake_overlay != NULL) {
        lv_obj_add_flag(s_dim_wake_overlay, LV_OBJ_FLAG_HIDDEN);
    }
    s_is_dimmed = false;
    app_state_t st;
    app_state_get(&st);
    (void)bsp_lcd_7b_set_backlight(st.settings.brightness_pct);
    lv_disp_trig_activity(NULL);
}

static void on_open_pair_qr(lv_event_t *e)
{
    (void)e;
    nav_to(SCREEN_ID_P2_12C_PAIR_QR);
}

static void on_pair_qr_back(lv_event_t *e)
{
    (void)e;
    nav_to(SCREEN_ID_P2_11_SETTINGS);
}

static void on_pair_qr_wifi(lv_event_t *e)
{
    (void)e;
    (void)wifi_manager_scan();
    nav_to(SCREEN_ID_P2_12_WIFI_SETUP);
}

static void refresh_cloud_sync_labels(const app_state_t *st)
{
    bool synced = false;
    uint32_t age_sec = 0;
    cloud_sync_get_status(&synced, &age_sec);

    char buf[72];
    uint32_t dot_col = theme_colors[active_theme_index][22];
    const char *txt = "Arawmatic App: Waiting for Wi-Fi";

    if (st->wifi_connected) {
        if (synced) {
            dot_col = theme_colors[active_theme_index][28];
            if (age_sec < 60U) {
                snprintf(buf, sizeof(buf), "Arawmatic App: Synced (%lus ago)", (unsigned long)age_sec);
            } else {
                snprintf(buf, sizeof(buf), "Arawmatic App: Synced (%lum ago)", (unsigned long)(age_sec / 60U));
            }
            txt = buf;
        } else {
            dot_col = theme_colors[active_theme_index][26];
            txt = "Arawmatic App: Connecting...";
        }
    }

    if (objects.dot_12c_sync != NULL) {
        lv_obj_set_style_bg_color(objects.dot_12c_sync, lv_color_hex(dot_col),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    set_label_if_changed(objects.lbl_12c_sync_state, txt);
    if (st->wifi_connected && objects.lbl_12_conn_sync != NULL) {
        set_label_if_changed(objects.lbl_12_conn_sync, txt);
    }
}

static void handle_remote_demo_event(uint8_t arg0)
{
    app_state_t st;
    app_state_get(&st);

    if (arg0 == (uint8_t)ARAWMATIC_DEMO_ARG_EXIT) {
        cloud_sync_set_offline_sim(false);
        demo_simulator_set_enabled(false);
        st.settings.demo_mode = false;
        app_state_set_settings(&st.settings);
        s_preflight_running = false;
        app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
        demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
        s_return_screen = SCREEN_ID_P2_01_HOME;
        update_demo_button_visual(false);
        update_diagnostics_labels(&st);
        nav_to(SCREEN_ID_P2_01_HOME);
        cloud_sync_notify_state_changed();
        return;
    }

    demo_simulator_set_enabled(true);
    st.settings.demo_mode = true;
    app_state_set_settings(&st.settings);
    update_demo_button_visual(true);
    update_diagnostics_labels(&st);

    if (arg0 == (uint8_t)ARAWMATIC_DEMO_ARG_OFFLINE) {
        cloud_sync_set_offline_sim(true);
        return;
    }

    cloud_sync_set_offline_sim(false);
    s_preflight_running = false;
    app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);

    switch ((arawmatic_demo_arg_t)arg0) {
    case ARAWMATIC_DEMO_ARG_IDLE:
        demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
        nav_to(SCREEN_ID_P2_01_HOME);
        break;
    case ARAWMATIC_DEMO_ARG_PREFLIGHT:
        start_preflight();
        return; /* start_preflight already notifies cloud */
    case ARAWMATIC_DEMO_ARG_SUN_BAKING:
        demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);
        nav_to(SCREEN_ID_P2_03_SUN_BAKING);
        break;
    case ARAWMATIC_DEMO_ARG_HOTSPOT:
        demo_simulator_trigger_hotspot();
        nav_to(SCREEN_ID_P2_04_CLOUD_REST);
        break;
    case ARAWMATIC_DEMO_ARG_AERATION:
        demo_simulator_set_mode(ARAWMATIC_MODE_AERATION);
        nav_to(SCREEN_ID_P2_05_AERATION);
        break;
    case ARAWMATIC_DEMO_ARG_COMPLETE:
        demo_simulator_set_mode(ARAWMATIC_MODE_COMPLETE);
        nav_to(SCREEN_ID_P2_06_COMPLETE);
        break;
    case ARAWMATIC_DEMO_ARG_COOLDOWN:
        demo_simulator_set_mode(ARAWMATIC_MODE_MANUAL_COOLDOWN);
        nav_to(SCREEN_ID_P2_09B_COOLDOWN);
        break;
    case ARAWMATIC_DEMO_ARG_FAULT:
        demo_simulator_set_mode(ARAWMATIC_MODE_FAULT);
        nav_to(SCREEN_ID_P2_08_FAULT);
        break;
    case ARAWMATIC_DEMO_ARG_RECOVERY:
        demo_simulator_set_mode(ARAWMATIC_MODE_RECOVERY);
        nav_to(SCREEN_ID_P2_07_RECOVERY);
        break;
    default:
        break;
    }

    refresh_active_telemetry_ui();
    cloud_sync_notify_state_changed();
}

static void handle_remote_cloud_command(void)
{
    arawmatic_cmd_t cmd;
    if (cloud_sync_poll_command(&cmd) != ESP_OK) {
        return;
    }

    ESP_LOGI(TAG, "Executing remote command from app: type=%d arg0=%d",
             (int)cmd.cmd_type, (int)cmd.arg0);
    switch ((arawmatic_cmd_type_t)cmd.cmd_type) {
    case ARAWMATIC_CMD_START_BATCH:
    case ARAWMATIC_CMD_RETRY_CHECK:
        start_preflight();
        break;
    case ARAWMATIC_CMD_STOP_BATCH:
        cloud_sync_set_offline_sim(false);
        s_preflight_running = false;
        app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
        demo_simulator_set_mode(ARAWMATIC_MODE_MANUAL_COOLDOWN);
        nav_to(SCREEN_ID_P2_09B_COOLDOWN);
        refresh_active_telemetry_ui();
        cloud_sync_notify_state_changed();
        break;
    case ARAWMATIC_CMD_RESUME_BATCH:
        cloud_sync_set_offline_sim(false);
        s_preflight_running = false;
        app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
        demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);
        nav_to(SCREEN_ID_P2_03_SUN_BAKING);
        refresh_active_telemetry_ui();
        cloud_sync_notify_state_changed();
        break;
    case ARAWMATIC_CMD_DISCARD_BATCH:
        cloud_sync_set_offline_sim(false);
        s_preflight_running = false;
        app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
        demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
        nav_to(SCREEN_ID_P2_01_HOME);
        refresh_active_telemetry_ui();
        cloud_sync_notify_state_changed();
        break;
    case ARAWMATIC_CMD_DEMO_EVENT:
        handle_remote_demo_event(cmd.arg0);
        break;
    default:
        break;
    }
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
    cloud_sync_set_offline_sim(false);
    demo_simulator_set_enabled(next);

    app_state_t st;
    app_state_get(&st);
    st.settings.demo_mode = next;
    app_state_set_settings(&st.settings);

    update_demo_button_visual(next);
    update_diagnostics_labels(&st);

    if (next) {
        if (st.telemetry.mode == ARAWMATIC_MODE_IDLE) {
            start_preflight();
            return;
        }
    } else {
        s_preflight_running = false;
        app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
        demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);
        s_return_screen = SCREEN_ID_P2_01_HOME;
    }
    cloud_sync_notify_state_changed();
}

static const char *rssi_quality_label(int8_t rssi)
{
    if (rssi >= -60) return "Strong";
    if (rssi >= -70) return "Good";
    if (rssi >= -80) return "Fair";
    return "Weak";
}

static const lv_img_dsc_t *rssi_signal_icon(int8_t rssi)
{
    if (rssi >= -60) return &img_icon_sig_strong;
    if (rssi >= -75) return &img_icon_sig_med;
    return &img_icon_sig_weak;
}

static void init_wifi_rows_ui(void)
{
    memset(s_wifi_rows, 0, sizeof(s_wifi_rows));

    /* Look up row children via their named parent buttons (never fragile anonymous objNNN IDs) */
    if (objects.btn_12_net_1 != NULL) {
        s_wifi_rows[0].btn      = objects.btn_12_net_1;
        s_wifi_rows[0].dot      = lv_obj_get_child(objects.btn_12_net_1, 0);
        s_wifi_rows[0].lbl_ssid = lv_obj_get_child(objects.btn_12_net_1, 1);
        s_wifi_rows[0].lbl_sub  = lv_obj_get_child(objects.btn_12_net_1, 2);
        s_wifi_rows[0].img_sig  = lv_obj_get_child(objects.btn_12_net_1, 3);
        s_wifi_rows[0].img_lock = lv_obj_get_child(objects.btn_12_net_1, 4);
        s_wifi_rows[0].lbl_tag  = lv_obj_get_child(objects.btn_12_net_1, 5);
    }

    lv_obj_t *std_btns[3] = {
        objects.btn_12_net_2, objects.btn_12_net_3, objects.btn_12_net_4
    };
    for (int i = 0; i < 3; i++) {
        lv_obj_t *b = std_btns[i];
        if (b != NULL) {
            s_wifi_rows[i + 1].btn      = b;
            s_wifi_rows[i + 1].lbl_ssid = lv_obj_get_child(b, 0);
            s_wifi_rows[i + 1].lbl_sub  = lv_obj_get_child(b, 1);
            s_wifi_rows[i + 1].img_sig  = lv_obj_get_child(b, 2);
            s_wifi_rows[i + 1].img_lock = lv_obj_get_child(b, 3);
            s_wifi_rows[i + 1].lbl_tag  = lv_obj_get_child(b, 4);
        }
    }

    if (objects.btn_12_net_5 != NULL) {
        s_wifi_rows[4].btn      = objects.btn_12_net_5;
        s_wifi_rows[4].lbl_ssid = lv_obj_get_child(objects.btn_12_net_5, 0);
        s_wifi_rows[4].lbl_sub  = lv_obj_get_child(objects.btn_12_net_5, 1);
        s_wifi_rows[4].img_sig  = lv_obj_get_child(objects.btn_12_net_5, 2);
        s_wifi_rows[4].lbl_tag  = lv_obj_get_child(objects.btn_12_net_5, 3);
        lv_obj_t *lock_img = lv_img_create(objects.btn_12_net_5);
        lv_obj_set_pos(lock_img, 503, 26);
        lv_obj_set_size(lock_img, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
        lv_img_set_src(lock_img, &img_icon_lock);
        lv_obj_clear_flag(lock_img, LV_OBJ_FLAG_CLICKABLE);
        s_wifi_rows[4].img_lock = lock_img;
    }

    for (size_t i = 0; i < WIFI_MANAGER_MAX_APS; i++) {
        wifi_row_ui_t *r = &s_wifi_rows[i];
        if (r->lbl_ssid != NULL) {
            lv_obj_set_width(r->lbl_ssid, 390);
            lv_label_set_long_mode(r->lbl_ssid, LV_LABEL_LONG_DOT);
        }
        if (r->btn != NULL) {
            lv_obj_add_flag(r->btn, LV_OBJ_FLAG_HIDDEN);
        }
    }
}

static void refresh_wifi_status_ui(const app_state_t *st)
{
    const char *top_text = "Offline";
    uint32_t top_color = theme_colors[active_theme_index][14];

    if (st->wifi_state == APP_WIFI_CONNECTED) {
        top_text = "Online";
        top_color = theme_colors[active_theme_index][17];
    } else if (st->wifi_state == APP_WIFI_CONNECTING) {
        top_text = "Wi-Fi...";
        top_color = theme_colors[active_theme_index][26];
    }

    lv_obj_t *top_lbls[9] = {
        objects.lbl_01_wifi, objects.lbl_02_wifi, objects.lbl_03_wifi,
        objects.lbl_04_wifi, objects.lbl_05_wifi, objects.lbl_06_wifi,
        objects.lbl_07_wifi, objects.lbl_08_wifi, objects.lbl_09b_wifi
    };
    for (int i = 0; i < 9; i++) {
        if (top_lbls[i] != NULL) {
            set_label_if_changed(top_lbls[i], top_text);
            lv_obj_set_style_text_color(top_lbls[i], lv_color_hex(top_color),
                                        LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }

    char buf[128];
    if (objects.lbl_11_wifi_info != NULL) {
        if (st->wifi_state == APP_WIFI_CONNECTED) {
            snprintf(buf, sizeof(buf),
                     "%s  \xe2\x80\xa2  %s\nDrying runs automatically even without Wi-Fi.",
                     st->wifi_ssid, st->ip_addr);
        } else if (st->wifi_state == APP_WIFI_CONNECTING) {
            snprintf(buf, sizeof(buf),
                     "Connecting to %s...\nDrying runs automatically even without Wi-Fi.",
                     st->wifi_ssid);
        } else if (st->wifi_state == APP_WIFI_FAILED) {
            snprintf(buf, sizeof(buf),
                     "Connection failed\nDrying runs automatically even without Wi-Fi.");
        } else {
            snprintf(buf, sizeof(buf),
                     "Not connected\nDrying runs automatically even without Wi-Fi.");
        }
        set_label_if_changed(objects.lbl_11_wifi_info, buf);
    }

    if (objects.lbl_12_mac_top != NULL) {
        snprintf(buf, sizeof(buf), "MAC: %s", st->mac_addr);
        set_label_if_changed(objects.lbl_12_mac_top, buf);
    }
    if (objects.lbl_12_mac != NULL) {
        set_label_if_changed(objects.lbl_12_mac, st->mac_addr);
    }
    if (objects.lbl_12_ip != NULL) {
        set_label_if_changed(objects.lbl_12_ip, st->wifi_connected ? st->ip_addr : "--");
    }
    if (objects.lbl_12_rssi != NULL) {
        if (st->wifi_connected) {
            snprintf(buf, sizeof(buf), "%d dBm (%s)",
                     (int)st->wifi_rssi_dbm, rssi_quality_label(st->wifi_rssi_dbm));
            set_label_if_changed(objects.lbl_12_rssi, buf);
        } else {
            set_label_if_changed(objects.lbl_12_rssi, "--");
        }
    }

    uint32_t dot_col = theme_colors[active_theme_index][22];
    const char *state_txt = "Not Connected";
    const char *net_txt = "No active network";
    const char *sync_txt = "Offline mode - drying works normally";

    if (st->wifi_state == APP_WIFI_CONNECTED) {
        dot_col = theme_colors[active_theme_index][28];
        state_txt = "Connected";
        snprintf(buf, sizeof(buf), "Network: %s", st->wifi_ssid);
        net_txt = buf;
        sync_txt = "Arawmatic App: Ready to sync";
    } else if (st->wifi_state == APP_WIFI_CONNECTING) {
        dot_col = theme_colors[active_theme_index][26];
        state_txt = "Connecting...";
        snprintf(buf, sizeof(buf), "Network: %s", st->wifi_ssid);
        net_txt = buf;
        sync_txt = "Authenticating with router...";
    } else if (st->wifi_state == APP_WIFI_FAILED) {
        dot_col = theme_colors[active_theme_index][29];
        state_txt = "Connection Failed";
        snprintf(buf, sizeof(buf), "Network: %s", st->wifi_ssid);
        net_txt = buf;
        sync_txt = (st->wifi_error[0] != '\0') ? st->wifi_error : "Unable to connect to router";
    } else if (st->wifi_state == APP_WIFI_DISCONNECTED && st->wifi_has_saved && st->wifi_ssid[0] != '\0') {
        dot_col = theme_colors[active_theme_index][26];
        state_txt = "Reconnecting...";
        snprintf(buf, sizeof(buf), "Network: %s (Saved)", st->wifi_ssid);
        net_txt = buf;
        sync_txt = "Waiting for router - auto-reconnecting...";
    }

    if (objects.dot_12_conn != NULL) {
        lv_obj_set_style_bg_color(objects.dot_12_conn, lv_color_hex(dot_col),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    set_label_if_changed(objects.lbl_12_conn_state, state_txt);
    set_label_if_changed(objects.lbl_12_conn_net, net_txt);
    set_label_if_changed(objects.lbl_12_conn_sync, sync_txt);

    if (objects.btn_12_forget != NULL) {
        bool can_forget = st->wifi_connected || st->wifi_has_saved ||
                          st->wifi_state == APP_WIFI_CONNECTING;
        if (can_forget) {
            lv_obj_clear_state(objects.btn_12_forget, LV_STATE_DISABLED);
        } else {
            lv_obj_add_state(objects.btn_12_forget, LV_STATE_DISABLED);
        }
    }
}

static void refresh_wifi_scan_ui(const app_state_t *st)
{
    bool is_scanning = false;
    uint32_t scan_gen = 0;
    s_displayed_ap_count = wifi_manager_get_scan_results(
        s_displayed_aps, WIFI_MANAGER_MAX_APS, &is_scanning, &scan_gen);
    s_last_wifi_scan_gen = scan_gen;

    char buf[80];
    if (is_scanning) {
        if (objects.dot_12_scan != NULL) {
            lv_obj_set_style_bg_color(objects.dot_12_scan,
                                      lv_color_hex(theme_colors[active_theme_index][26]),
                                      LV_PART_MAIN | LV_STATE_DEFAULT);
        }
        set_label_if_changed(objects.lbl_12_scan, "Scanning for nearby routers...");
        if (objects.btn_12_rescan != NULL) {
            lv_obj_add_state(objects.btn_12_rescan, LV_STATE_DISABLED);
        }
    } else {
        if (objects.btn_12_rescan != NULL) {
            lv_obj_clear_state(objects.btn_12_rescan, LV_STATE_DISABLED);
        }
        if (s_displayed_ap_count == 0) {
            if (objects.dot_12_scan != NULL) {
                lv_obj_set_style_bg_color(objects.dot_12_scan,
                                          lv_color_hex(theme_colors[active_theme_index][13]),
                                          LV_PART_MAIN | LV_STATE_DEFAULT);
            }
            set_label_if_changed(objects.lbl_12_scan, "No 2.4 GHz networks found");
        } else {
            if (objects.dot_12_scan != NULL) {
                lv_obj_set_style_bg_color(objects.dot_12_scan,
                                          lv_color_hex(theme_colors[active_theme_index][28]),
                                          LV_PART_MAIN | LV_STATE_DEFAULT);
            }
            const char *plural = (s_displayed_ap_count == 1) ? "" : "s";
            if (st->wifi_connected) {
                snprintf(buf, sizeof(buf), "Connected  \xe2\x80\xa2  %u network%s found",
                         (unsigned)s_displayed_ap_count, plural);
            } else {
                snprintf(buf, sizeof(buf), "%u network%s found",
                         (unsigned)s_displayed_ap_count, plural);
            }
            set_label_if_changed(objects.lbl_12_scan, buf);
        }
    }

    for (size_t i = 0; i < WIFI_MANAGER_MAX_APS; i++) {
        wifi_row_ui_t *r = &s_wifi_rows[i];
        if (r->btn == NULL) {
            continue;
        }
        if (i >= s_displayed_ap_count) {
            lv_obj_add_flag(r->btn, LV_OBJ_FLAG_HIDDEN);
            continue;
        }

        const wifi_ap_entry_t *ap = &s_displayed_aps[i];
        bool is_open = (ap->sec_type == WIFI_SEC_OPEN);
        bool is_conn_row = (i == 0 && ap->is_connected);

        lv_obj_clear_flag(r->btn, LV_OBJ_FLAG_HIDDEN);
        if (r->lbl_ssid != NULL) {
            set_label_if_changed(r->lbl_ssid, ap->ssid);
        }
        if (r->img_sig != NULL) {
            lv_img_set_src(r->img_sig, rssi_signal_icon(ap->rssi));
        }

        if (is_conn_row) {
            lv_obj_set_style_bg_color(r->btn,
                                      lv_color_hex(theme_colors[active_theme_index][10]),
                                      LV_PART_MAIN | LV_STATE_DEFAULT);
            lv_obj_set_style_bg_color(r->btn,
                                      lv_color_hex(theme_colors[active_theme_index][34]),
                                      LV_PART_MAIN | LV_STATE_PRESSED);
            if (r->dot != NULL) {
                lv_obj_clear_flag(r->dot, LV_OBJ_FLAG_HIDDEN);
            }
            if (r->lbl_ssid != NULL) {
                lv_obj_set_pos(r->lbl_ssid, 36, 16);
                lv_obj_set_width(r->lbl_ssid, 390);
            }
            if (r->lbl_sub != NULL) {
                lv_obj_set_pos(r->lbl_sub, 36, 36);
                snprintf(buf, sizeof(buf), "2.4 GHz \xe2\x80\xa2 %s \xe2\x80\xa2 Saved",
                         wifi_manager_sec_display(ap->sec_type));
                set_label_if_changed(r->lbl_sub, buf);
            }
            if (r->img_lock != NULL) {
                if (is_open) {
                    lv_obj_add_flag(r->img_lock, LV_OBJ_FLAG_HIDDEN);
                } else {
                    lv_obj_set_pos(r->img_lock, 465, 26);
                    lv_obj_clear_flag(r->img_lock, LV_OBJ_FLAG_HIDDEN);
                }
            }
            if (r->img_sig != NULL) {
                lv_obj_set_pos(r->img_sig, is_open ? 463 : 439, 25);
            }
            if (r->lbl_tag != NULL) {
                lv_obj_set_pos(r->lbl_tag, 478, 25);
                lv_obj_set_width(r->lbl_tag, 80);
                lv_obj_set_style_text_color(r->lbl_tag,
                                            lv_color_hex(theme_colors[active_theme_index][28]),
                                            LV_PART_MAIN | LV_STATE_DEFAULT);
                set_label_if_changed(r->lbl_tag, "CONNECTED");
            }
        } else {
            lv_obj_set_style_bg_color(r->btn,
                                      lv_color_hex(theme_colors[active_theme_index][3]),
                                      LV_PART_MAIN | LV_STATE_DEFAULT);
            lv_obj_set_style_bg_color(r->btn,
                                      lv_color_hex(theme_colors[active_theme_index][38]),
                                      LV_PART_MAIN | LV_STATE_PRESSED);
            if (r->dot != NULL) {
                lv_obj_add_flag(r->dot, LV_OBJ_FLAG_HIDDEN);
            }
            if (r->lbl_ssid != NULL) {
                lv_obj_set_pos(r->lbl_ssid, 16, 16);
                lv_obj_set_width(r->lbl_ssid, 410);
            }
            if (r->lbl_sub != NULL) {
                lv_obj_set_pos(r->lbl_sub, 16, 36);
                if (wifi_manager_is_saved_ssid(ap->ssid)) {
                    snprintf(buf, sizeof(buf), "2.4 GHz \xe2\x80\xa2 %s \xe2\x80\xa2 Saved",
                             wifi_manager_sec_display(ap->sec_type));
                } else {
                    snprintf(buf, sizeof(buf), "2.4 GHz \xe2\x80\xa2 %s",
                             wifi_manager_sec_display(ap->sec_type));
                }
                set_label_if_changed(r->lbl_sub, buf);
            }
            if (r->img_lock != NULL) {
                if (is_open) {
                    lv_obj_add_flag(r->img_lock, LV_OBJ_FLAG_HIDDEN);
                } else {
                    lv_obj_set_pos(r->img_lock, 503, 26);
                    lv_obj_clear_flag(r->img_lock, LV_OBJ_FLAG_HIDDEN);
                }
            }
            if (r->img_sig != NULL) {
                lv_obj_set_pos(r->img_sig, is_open ? 501 : 477, 25);
            }
            if (r->lbl_tag != NULL) {
                lv_obj_set_pos(r->lbl_tag, 514, 25);
                lv_obj_set_width(r->lbl_tag, 44);
                lv_obj_set_style_text_color(r->lbl_tag,
                                            lv_color_hex(theme_colors[active_theme_index][14]),
                                            LV_PART_MAIN | LV_STATE_DEFAULT);
                set_label_if_changed(r->lbl_tag, wifi_manager_sec_label(ap->sec_type));
            }
        }
    }
}

static void on_open_wifi_setup(lv_event_t *e)
{
    (void)e;
    app_state_t st;
    app_state_get(&st);
    refresh_wifi_status_ui(&st);
    nav_to(SCREEN_ID_P2_12_WIFI_SETUP);
    (void)wifi_manager_scan();
    refresh_wifi_scan_ui(&st);
}

static void on_wifi_back_settings(lv_event_t *e)
{
    (void)e;
    nav_to(SCREEN_ID_P2_11_SETTINGS);
}

static void on_wifi_rescan(lv_event_t *e)
{
    (void)e;
    (void)wifi_manager_scan();
    app_state_t st;
    app_state_get(&st);
    refresh_wifi_scan_ui(&st);
}

static void on_wifi_forget(lv_event_t *e)
{
    (void)e;
    (void)wifi_manager_forget();
}

static void on_wifi_net_click(lv_event_t *e)
{
    size_t idx = (size_t)(uintptr_t)lv_event_get_user_data(e);
    if (idx >= s_displayed_ap_count) {
        return;
    }

    const wifi_ap_entry_t *ap = &s_displayed_aps[idx];
    if (ap->is_connected) {
        return;
    }

    if (wifi_manager_is_saved_ssid(ap->ssid)) {
        ESP_LOGI(TAG, "1-tap reconnect to saved network '%s'", ap->ssid);
        (void)wifi_manager_connect_saved(ap->ssid);
        return;
    }

    if (ap->sec_type == WIFI_SEC_OPEN) {
        ESP_LOGI(TAG, "Connecting directly to open network '%s'", ap->ssid);
        (void)wifi_manager_connect(ap->ssid, "");
        return;
    }

    strlcpy(s_selected_ssid, ap->ssid, sizeof(s_selected_ssid));
    s_selected_sec = ap->sec_type;

    char buf[80];
    if (objects.lbl_12b_title) {
        snprintf(buf, sizeof(buf), "Connect to %s", s_selected_ssid);
        lv_label_set_text(objects.lbl_12b_title, buf);
    }
    lv_obj_t *lbl_12b_sec = (objects.panel_12b_topbar != NULL)
                                ? lv_obj_get_child(objects.panel_12b_topbar, 2)
                                : NULL;
    lv_obj_t *lbl_12b_hint = (objects.panel_12b_input != NULL)
                                 ? lv_obj_get_child(objects.panel_12b_input, 1)
                                 : NULL;
    if (lbl_12b_sec) {
        snprintf(buf, sizeof(buf), "2.4 GHz \xe2\x80\xa2 %s",
                 wifi_manager_sec_display(s_selected_sec));
        lv_label_set_text(lbl_12b_sec, buf);
    }
    if (objects.lbl_12b_prompt) {
        snprintf(buf, sizeof(buf), "Enter Password for %s", s_selected_ssid);
        lv_label_set_text(objects.lbl_12b_prompt, buf);
    }
    if (lbl_12b_hint) {
        lv_label_set_text(lbl_12b_hint, (s_selected_sec == WIFI_SEC_WEP)
                                            ? "Min. 5 characters"
                                            : "Min. 8 characters");
        lv_obj_set_style_text_color(lbl_12b_hint,
                                    lv_color_hex(theme_colors[active_theme_index][19]),
                                    LV_PART_MAIN | LV_STATE_DEFAULT);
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
    if (objects.ta_12b_password == NULL) {
        return;
    }
    const char *pwd = lv_textarea_get_text(objects.ta_12b_password);
    size_t pwd_len = (pwd != NULL) ? strlen(pwd) : 0;

    lv_obj_t *lbl_12b_hint = (objects.panel_12b_input != NULL)
                                 ? lv_obj_get_child(objects.panel_12b_input, 1)
                                 : NULL;
    if (s_selected_sec >= WIFI_SEC_WPA && pwd_len < 8) {
        if (lbl_12b_hint) {
            lv_label_set_text(lbl_12b_hint, "Need 8+ characters");
            lv_obj_set_style_text_color(lbl_12b_hint,
                                        lv_color_hex(theme_colors[active_theme_index][29]),
                                        LV_PART_MAIN | LV_STATE_DEFAULT);
        }
        return;
    }
    if (s_selected_sec == WIFI_SEC_WEP && pwd_len < 5) {
        if (lbl_12b_hint) {
            lv_label_set_text(lbl_12b_hint, "Need 5+ characters");
            lv_obj_set_style_text_color(lbl_12b_hint,
                                        lv_color_hex(theme_colors[active_theme_index][29]),
                                        LV_PART_MAIN | LV_STATE_DEFAULT);
        }
        return;
    }

    ESP_LOGI(TAG, "Connecting to Wi-Fi SSID '%s' (%s)",
             s_selected_ssid, wifi_manager_sec_display(s_selected_sec));
    (void)wifi_manager_connect(s_selected_ssid, pwd);
    nav_to(SCREEN_ID_P2_12_WIFI_SETUP);
}

static void on_demo_cycle_screen(lv_event_t *e)
{
    (void)e;
    if (!demo_simulator_is_enabled()) {
        return;
    }
    cloud_sync_set_offline_sim(false);
    s_preflight_running = false;
    app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
    switch (s_active_screen) {
    case SCREEN_ID_P2_01_HOME:       start_preflight(); return;
    case SCREEN_ID_P2_02_PREFLIGHT:  demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);     nav_to(SCREEN_ID_P2_03_SUN_BAKING); break;
    case SCREEN_ID_P2_03_SUN_BAKING: demo_simulator_set_mode(ARAWMATIC_MODE_CLOUD_REST);     nav_to(SCREEN_ID_P2_04_CLOUD_REST); break;
    case SCREEN_ID_P2_04_CLOUD_REST: demo_simulator_set_mode(ARAWMATIC_MODE_AERATION);       nav_to(SCREEN_ID_P2_05_AERATION);   break;
    case SCREEN_ID_P2_05_AERATION:   demo_simulator_set_mode(ARAWMATIC_MODE_COMPLETE);       nav_to(SCREEN_ID_P2_06_COMPLETE);   break;
    case SCREEN_ID_P2_06_COMPLETE:   demo_simulator_set_mode(ARAWMATIC_MODE_MANUAL_COOLDOWN); nav_to(SCREEN_ID_P2_09B_COOLDOWN); break;
    case SCREEN_ID_P2_09B_COOLDOWN:  demo_simulator_set_mode(ARAWMATIC_MODE_RECOVERY);       nav_to(SCREEN_ID_P2_07_RECOVERY);   break;
    case SCREEN_ID_P2_07_RECOVERY:   demo_simulator_set_mode(ARAWMATIC_MODE_FAULT);          nav_to(SCREEN_ID_P2_08_FAULT);      break;
    default:                         demo_simulator_set_mode(ARAWMATIC_MODE_IDLE);           nav_to(SCREEN_ID_P2_01_HOME);       break;
    }
    refresh_active_telemetry_ui();
    cloud_sync_notify_state_changed();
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
    if (objects.img_01_thermal != NULL) {
        lv_obj_add_flag(objects.img_01_thermal, LV_OBJ_FLAG_HIDDEN);
    }
    if (objects.panel_01_ir_clip != NULL) {
        lv_obj_t *lbl_title = lv_label_create(objects.panel_01_ir_clip);
        lv_label_set_text_static(lbl_title, "Standby");
        lv_obj_set_style_text_font(lbl_title, &ui_font_inter_sb_14, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_text_color(lbl_title, lv_color_hex(0x8B94A5), LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_align(lbl_title, LV_ALIGN_CENTER, 0, -10);

        lv_obj_t *lbl_hint = lv_label_create(objects.panel_01_ir_clip);
        lv_label_set_text_static(lbl_hint, "Starts when drying begins");
        lv_obj_set_style_text_font(lbl_hint, &ui_font_inter_r_12, LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_text_color(lbl_hint, lv_color_hex(0x636C7D), LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_align(lbl_hint, LV_ALIGN_CENTER, 0, 12);
    }
    if (objects.lbl_01_thermal_sub != NULL) {
        lv_label_set_text_static(objects.lbl_01_thermal_sub, "Standby");
        lv_obj_set_style_text_color(objects.lbl_01_thermal_sub, lv_color_hex(0x8B94A5), LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_01_t_min != NULL) {
        lv_label_set_text_static(objects.lbl_01_t_min, "-- \xc2\xb0""C");
        lv_obj_set_style_text_color(objects.lbl_01_t_min, lv_color_hex(0x8B94A5), LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_01_t_avg != NULL) {
        lv_label_set_text_static(objects.lbl_01_t_avg, "-- \xc2\xb0""C");
        lv_obj_set_style_text_color(objects.lbl_01_t_avg, lv_color_hex(0x8B94A5), LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    if (objects.lbl_01_t_max != NULL) {
        lv_label_set_text_static(objects.lbl_01_t_max, "-- \xc2\xb0""C");
        lv_obj_set_style_text_color(objects.lbl_01_t_max, lv_color_hex(0x8B94A5), LV_PART_MAIN | LV_STATE_DEFAULT);
    }
    {
        lv_obj_t *segs_01[6] = {
            objects.obj13, objects.obj14, objects.obj15,
            objects.obj16, objects.obj17, objects.obj18
        };
        setup_thermal_scale_widget(objects.obj12, segs_01, objects.obj19,
                                   objects.obj20, objects.obj21, true, NULL);
    }

    /* 02 Pre-Flight */
    bind_click(objects.btn_02_cancel, on_preflight_cancel, NULL);

    /* 03 Sun-Baking */
    bind_click(objects.btn_03_history, on_open_history, NULL);
    bind_click(objects.btn_03_settings, on_open_settings, NULL);
    bind_stop_btn(0, objects.btn_03_stop, objects.lbl_03_stop_text);
    {
        lv_obj_t *segs_03[6] = {
            objects.obj50, objects.obj51, objects.obj52,
            objects.obj53, objects.obj54, objects.obj55
        };
        setup_thermal_scale_widget(objects.obj49, segs_03, objects.obj56,
                                   objects.obj57, objects.obj58, false, &s_thermal_meters[0]);
    }

    /* 04 Cloud-Rest */
    bind_click(objects.btn_04_history, on_open_history, NULL);
    bind_click(objects.btn_04_settings, on_open_settings, NULL);
    bind_stop_btn(1, objects.btn_04_stop, objects.lbl_04_stop_text);
    {
        lv_obj_t *segs_04[6] = {
            objects.obj78, objects.obj79, objects.obj80,
            objects.obj81, objects.obj82, objects.obj83
        };
        setup_thermal_scale_widget(objects.obj77, segs_04, objects.obj84,
                                   objects.obj85, objects.obj86, false, &s_thermal_meters[1]);
    }

    /* 05 Aeration */
    bind_click(objects.btn_05_history, on_open_history, NULL);
    bind_click(objects.btn_05_settings, on_open_settings, NULL);
    bind_stop_btn(2, objects.btn_05_stop, objects.lbl_05_stop_text);
    {
        lv_obj_t *segs_05[6] = {
            objects.obj102, objects.obj103, objects.obj104,
            objects.obj105, objects.obj106, objects.obj107
        };
        setup_thermal_scale_widget(objects.obj101, segs_05, objects.obj108,
                                   objects.obj109, objects.obj110, false, &s_thermal_meters[2]);
    }

    /* 09 Stop Modal & 09b Cooldown */
    bind_click(objects.btn_09_cancel, on_modal_cancel, NULL);
    bind_click(objects.btn_09_confirm, on_modal_confirm, NULL);
    bind_click(objects.btn_09b_history, on_open_history, NULL);
    bind_click(objects.btn_09b_settings, on_open_settings, NULL);
    bind_click(objects.btn_09b_home, on_go_home_idle, NULL);
    {
        lv_obj_t *segs_09b[6] = {
            objects.obj169, objects.obj170, objects.obj171,
            objects.obj172, objects.obj173, objects.obj174
        };
        setup_thermal_scale_widget(objects.obj168, segs_09b, objects.obj175,
                                   objects.obj176, objects.obj177, false, &s_thermal_meters[3]);
    }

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
        lv_slider_set_range(objects.slider_11_brightness, 30, 100);
        lv_slider_set_value(objects.slider_11_brightness, 100, LV_ANIM_OFF);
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
    bind_click(objects.btn_11_pair_qr, on_open_pair_qr, NULL);
    bind_click(objects.btn_11_demo, on_demo_toggle, NULL);

    /* 12c Pair Mobile App (QR) */
    bind_click(objects.btn_12c_back, on_pair_qr_back, NULL);
    bind_click(objects.btn_12c_wifi, on_pair_qr_wifi, NULL);
#if LV_USE_QRCODE
    if (objects.panel_12c_qr_box != NULL) {
        const char *base_url = cloud_sync_get_base_url();
        const char *pair_tok = cloud_sync_get_pairing_token();
        char qr_url[192];
        if (pair_tok != NULL && pair_tok[0] != '\0') {
            snprintf(qr_url, sizeof(qr_url), "%s/?token=%s", base_url, pair_tok);
        } else {
            snprintf(qr_url, sizeof(qr_url), "%s", base_url);
        }
        s_qr_widget = lv_qrcode_create(objects.panel_12c_qr_box, 276,
                                       lv_color_hex(0x0B0D10), lv_color_hex(0xECEFF4));
        if (s_qr_widget != NULL) {
            lv_qrcode_update(s_qr_widget, qr_url, strlen(qr_url));
            lv_obj_center(s_qr_widget);
        }
        if (objects.lbl_12c_url != NULL) {
            const char *host = strstr(base_url, "://");
            lv_label_set_text(objects.lbl_12c_url, host ? (host + 3) : base_url);
        }
        if (objects.lbl_12c_token != NULL) {
            char tok_buf[48];
            snprintf(tok_buf, sizeof(tok_buf), "Pairing Code: %s",
                     (pair_tok && pair_tok[0] != '\0') ? pair_tok : "Not configured");
            lv_label_set_text(objects.lbl_12c_token, tok_buf);
        }
    }
#endif

    /* Invisible full-screen wake shield on top layer so tap-to-wake consumes the tap cleanly */
    s_dim_wake_overlay = lv_obj_create(lv_layer_top());
    if (s_dim_wake_overlay != NULL) {
        lv_obj_set_size(s_dim_wake_overlay, BSP_LCD_7B_H_RES, BSP_LCD_7B_V_RES);
        lv_obj_set_pos(s_dim_wake_overlay, 0, 0);
        lv_obj_set_style_bg_opa(s_dim_wake_overlay, LV_OPA_TRANSP, 0);
        lv_obj_set_style_border_width(s_dim_wake_overlay, 0, 0);
        lv_obj_set_style_pad_all(s_dim_wake_overlay, 0, 0);
        lv_obj_add_flag(s_dim_wake_overlay, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_event_cb(s_dim_wake_overlay, on_dim_wake, LV_EVENT_PRESSED, NULL);
    }

    /* 12 Wi-Fi Setup */
    init_wifi_rows_ui();
    bind_click(objects.btn_12_back, on_wifi_back_settings, NULL);
    bind_click(objects.btn_12_rescan, on_wifi_rescan, NULL);
    bind_click(objects.btn_12_forget, on_wifi_forget, NULL);
    for (uintptr_t i = 0; i < WIFI_MANAGER_MAX_APS; i++) {
        bind_click(s_wifi_rows[i].btn, on_wifi_net_click, (void *)i);
    }

    /* 12b Wi-Fi Password */
    bind_click(objects.btn_12b_back, on_wifi_pwd_back, NULL);
    bind_click(objects.btn_12b_show, on_wifi_pwd_show_toggle, NULL);
    bind_click(objects.btn_12b_connect, on_wifi_pwd_connect, NULL);
    if (objects.kb_12b_wifi != NULL && objects.ta_12b_password != NULL) {
        lv_keyboard_set_textarea(objects.kb_12b_wifi, objects.ta_12b_password);
        lv_obj_add_event_cb(objects.kb_12b_wifi, on_wifi_pwd_connect, LV_EVENT_READY, NULL);
    }

    /* Demo Mode quick-tour shortcut: tap the mode pill label in topbar */
    lv_obj_t *tour_lbls[9] = {
        objects.lbl_01_state, objects.lbl_02_state, objects.lbl_03_state,
        objects.lbl_04_state, objects.lbl_05_state, objects.lbl_06_state,
        objects.lbl_07_state, objects.lbl_08_state, objects.lbl_09b_state
    };
    for (int i = 0; i < 9; i++) {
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

    ESP_LOGI(TAG, "All 15 EEZ Studio LVGL 8.4 screens initialized and wired");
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
        int64_t wait_us = (s_preflight_step >= 5U) ? PREFLIGHT_HOLD_DONE_US : PREFLIGHT_STEP_US;
        if ((now_us - s_preflight_last_us) >= wait_us) {
            s_preflight_last_us = now_us;
            s_preflight_step++;
            if (s_preflight_step <= 5U) {
                update_preflight_step_visuals(s_preflight_step);
            } else {
                s_preflight_running = false;
                app_state_set_preflight(5U, ARAWMATIC_PREFLIGHT_ALL_MASK);
                demo_simulator_set_mode(ARAWMATIC_MODE_SUN_BAKING);
                nav_to(SCREEN_ID_P2_03_SUN_BAKING);
                refresh_active_telemetry_ui();
                cloud_sync_notify_state_changed();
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

    /* Sync real Wi-Fi status & scan list on generation changes */
    app_state_t st;
    app_state_get(&st);

    uint32_t wifi_state_gen = wifi_manager_get_state_gen();
    if (wifi_state_gen != s_last_wifi_state_gen) {
        s_last_wifi_state_gen = wifi_state_gen;
        refresh_wifi_status_ui(&st);
    }

    uint32_t scan_gen = 0;
    (void)wifi_manager_get_scan_results(NULL, 0, NULL, &scan_gen);
    if (scan_gen != s_last_wifi_scan_gen) {
        refresh_wifi_scan_ui(&st);
    }

    /* Execute any remote commands received from the Arawmatic Mobile PWA */
    handle_remote_cloud_command();

    /* Fire cloud alerts on safety/completion mode transitions */
    if (st.telemetry.mode != s_prev_alert_mode) {
        s_prev_alert_mode = st.telemetry.mode;
        if (st.telemetry.mode == ARAWMATIC_MODE_CLOUD_REST && st.telemetry.thermal_max_c >= 40.0f) {
            (void)cloud_sync_send_alert(CLOUD_ALERT_HOTSPOT, "Hotspot exceeded 40C");
        } else if (st.telemetry.mode == ARAWMATIC_MODE_FAULT) {
            (void)cloud_sync_send_alert(CLOUD_ALERT_FAULT, "Sensor fault detected");
        } else if (st.telemetry.mode == ARAWMATIC_MODE_COMPLETE) {
            (void)cloud_sync_send_alert(CLOUD_ALERT_BATCH_COMPLETE, "Drying batch complete");
        }
        cloud_sync_notify_state_changed();
    }

    /* Update live sync status labels every 2s */
    if ((now_us - s_last_sync_ui_us) >= 2000000LL) {
        s_last_sync_ui_us = now_us;
        refresh_cloud_sync_labels(&st);
    }

    /* Idle auto-dim handling with tap-to-wake shield */
    uint32_t idle_ms = lv_disp_get_inactive_time(NULL);
    if (st.settings.auto_dim_enabled) {
        if (!s_is_dimmed && idle_ms >= AUTO_DIM_TIMEOUT_MS) {
            s_is_dimmed = true;
            if (s_dim_wake_overlay != NULL) {
                lv_obj_clear_flag(s_dim_wake_overlay, LV_OBJ_FLAG_HIDDEN);
            }
            uint8_t dim_pct = (st.settings.brightness_pct > AUTO_DIM_PCT)
                                  ? AUTO_DIM_PCT
                                  : st.settings.brightness_pct;
            (void)bsp_lcd_7b_set_backlight(dim_pct);
        } else if (s_is_dimmed && idle_ms < AUTO_DIM_TIMEOUT_MS) {
            s_is_dimmed = false;
            if (s_dim_wake_overlay != NULL) {
                lv_obj_add_flag(s_dim_wake_overlay, LV_OBJ_FLAG_HIDDEN);
            }
            (void)bsp_lcd_7b_set_backlight(st.settings.brightness_pct);
        }
    } else if (s_is_dimmed) {
        s_is_dimmed = false;
        if (s_dim_wake_overlay != NULL) {
            lv_obj_add_flag(s_dim_wake_overlay, LV_OBJ_FLAG_HIDDEN);
        }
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
