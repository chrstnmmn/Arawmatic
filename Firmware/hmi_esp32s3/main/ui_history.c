#include "ui_history.h"

#include <stdio.h>
#include "esp_log.h"
#include "lvgl.h"
#include "screens.h"

static const char *TAG = "ui_history";

#define HIST_POINTS  8
#define HIST_BATCHES 4

typedef struct {
    const char *avg_t;
    const char *max_t;
    const char *avg_h;
    const char *rests;
    lv_coord_t  temp_c[HIST_POINTS];
    lv_coord_t  hum_rh[HIST_POINTS];
    lv_coord_t  moist_pct[HIST_POINTS];
    lv_coord_t  acidity_idx[HIST_POINTS];
} batch_sample_t;

static const batch_sample_t s_batches[HIST_BATCHES] = {
    /* 0: Batch #04 (Most recent) */
    {
        .avg_t = "35.8\xc2\xb0""C",
        .max_t = "39.4\xc2\xb0""C",
        .avg_h = "58%",
        .rests = "4 cycles",
        .temp_c      = { 30, 34, 36, 38, 39, 37, 35, 32 },
        .hum_rh      = { 76, 69, 64, 59, 55, 52, 49, 46 },
        .moist_pct   = { 54, 46, 38, 30, 22, 15, 10, 7  },
        .acidity_idx = { 82, 76, 69, 61, 52, 44, 38, 34 },
    },
    /* 1: Batch #03 */
    {
        .avg_t = "35.1\xc2\xb0""C",
        .max_t = "39.8\xc2\xb0""C",
        .avg_h = "61%",
        .rests = "5 cycles",
        .temp_c      = { 29, 33, 36, 40, 37, 36, 34, 31 },
        .hum_rh      = { 78, 72, 66, 61, 57, 54, 51, 48 },
        .moist_pct   = { 55, 48, 40, 32, 24, 16, 11, 7  },
        .acidity_idx = { 84, 78, 71, 63, 54, 46, 40, 35 },
    },
    /* 2: Batch #02 */
    {
        .avg_t = "34.6\xc2\xb0""C",
        .max_t = "38.9\xc2\xb0""C",
        .avg_h = "63%",
        .rests = "3 cycles",
        .temp_c      = { 29, 32, 35, 37, 39, 36, 33, 30 },
        .hum_rh      = { 80, 74, 68, 63, 59, 56, 53, 50 },
        .moist_pct   = { 53, 45, 37, 29, 21, 15, 10, 7  },
        .acidity_idx = { 80, 74, 68, 60, 51, 43, 38, 33 },
    },
    /* 3: Batch #01 */
    {
        .avg_t = "36.0\xc2\xb0""C",
        .max_t = "39.6\xc2\xb0""C",
        .avg_h = "56%",
        .rests = "4 cycles",
        .temp_c      = { 31, 35, 37, 39, 38, 37, 34, 31 },
        .hum_rh      = { 74, 68, 62, 57, 53, 50, 47, 44 },
        .moist_pct   = { 52, 43, 35, 27, 19, 13, 9,  7  },
        .acidity_idx = { 79, 73, 66, 58, 49, 41, 36, 32 },
    },
};

static lv_chart_series_t *s_ser_secondary = NULL;
static uint8_t s_selected_batch = 0;
static uint8_t s_selected_tab = 0; /* 0: Temp & RH, 1: Moisture, 2: Acidity */

static void set_obj_text_color_children(lv_obj_t *parent, lv_color_t color)
{
    uint32_t cnt = lv_obj_get_child_cnt(parent);
    for (uint32_t i = 0; i < cnt; i++) {
        lv_obj_t *child = lv_obj_get_child(parent, i);
        if (lv_obj_check_type(child, &lv_label_class)) {
            lv_obj_set_style_text_color(child, color, LV_PART_MAIN | LV_STATE_DEFAULT);
        }
    }
}

static void update_highlights(void)
{
    lv_obj_t *cards[HIST_BATCHES] = {
        objects.card_10_b4,
        objects.card_10_b3,
        objects.card_10_b2,
        objects.card_10_b1,
    };
    for (int i = 0; i < HIST_BATCHES; i++) {
        if (cards[i] == NULL) {
            continue;
        }
        bool sel = (i == (int)s_selected_batch);
        lv_obj_set_style_bg_color(cards[i], lv_color_hex(sel ? 0xECEFF4 : 0x20252E),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_bg_color(cards[i], lv_color_hex(sel ? 0xCFD6E0 : 0x2A313D),
                                  LV_PART_MAIN | LV_STATE_PRESSED);

        uint32_t lbl_idx = 0;
        uint32_t cnt = lv_obj_get_child_cnt(cards[i]);
        for (uint32_t c = 0; c < cnt; c++) {
            lv_obj_t *child = lv_obj_get_child(cards[i], c);
            if (lv_obj_check_type(child, &lv_label_class)) {
                uint32_t col = sel ? (lbl_idx == 0 ? 0x0B0D10 : 0x3B4350)
                                   : (lbl_idx == 0 ? 0xF1F3F6 : 0x8E97A3);
                lv_obj_set_style_text_color(child, lv_color_hex(col),
                                            LV_PART_MAIN | LV_STATE_DEFAULT);
                lbl_idx++;
            }
        }
    }

    lv_obj_t *tabs[3] = {
        objects.btn_10_tab_trh,
        objects.btn_10_tab_moist,
        objects.btn_10_tab_acid,
    };
    for (int i = 0; i < 3; i++) {
        if (tabs[i] == NULL) {
            continue;
        }
        bool sel = (i == (int)s_selected_tab);
        lv_obj_set_style_bg_color(tabs[i], lv_color_hex(sel ? 0xECEFF4 : 0x2E3642),
                                  LV_PART_MAIN | LV_STATE_DEFAULT);
        lv_obj_set_style_bg_color(tabs[i], lv_color_hex(sel ? 0xCFD6E0 : 0x3E4857),
                                  LV_PART_MAIN | LV_STATE_PRESSED);
        set_obj_text_color_children(tabs[i], lv_color_hex(sel ? 0x0B0D10 : 0xB8C0CA));
    }
}

esp_err_t ui_history_init(void)
{
    if (objects.chart_10_history == NULL) {
        ESP_LOGW(TAG, "chart_10_history not created yet; call after ui_init()");
        return ESP_ERR_INVALID_STATE;
    }

    lv_chart_set_type(objects.chart_10_history, LV_CHART_TYPE_LINE);
    lv_chart_set_point_count(objects.chart_10_history, HIST_POINTS);
    lv_chart_set_div_line_count(objects.chart_10_history, 4, HIST_POINTS);

    if (screen_p2_10_history_state.series != NULL) {
        lv_chart_set_series_color(objects.chart_10_history,
                                  screen_p2_10_history_state.series,
                                  lv_color_hex(0xD4842A));
    }
    if (s_ser_secondary == NULL) {
        s_ser_secondary = lv_chart_add_series(objects.chart_10_history,
                                              lv_color_hex(0xC4CCD6),
                                              LV_CHART_AXIS_SECONDARY_Y);
    }

    ui_history_refresh();
    ESP_LOGI(TAG, "History chart ready (4 sample batches loaded)");
    return ESP_OK;
}

void ui_history_select_batch(uint8_t batch_idx)
{
    if (batch_idx >= HIST_BATCHES) {
        return;
    }
    s_selected_batch = batch_idx;
    ui_history_refresh();
}

void ui_history_select_tab(uint8_t tab_idx)
{
    if (tab_idx >= 3) {
        return;
    }
    s_selected_tab = tab_idx;
    ui_history_refresh();
}

void ui_history_refresh(void)
{
    if (objects.chart_10_history == NULL) {
        return;
    }

    const batch_sample_t *b = &s_batches[s_selected_batch];
    lv_chart_series_t *s_pri = screen_p2_10_history_state.series;

    if (s_selected_tab == 0) {
        lv_chart_set_range(objects.chart_10_history, LV_CHART_AXIS_PRIMARY_Y, 20, 50);
        lv_chart_set_range(objects.chart_10_history, LV_CHART_AXIS_SECONDARY_Y, 0, 100);
        if (s_pri) {
            lv_chart_set_series_color(objects.chart_10_history, s_pri, lv_color_hex(0xD4842A));
            lv_chart_hide_series(objects.chart_10_history, s_pri, false);
            for (int i = 0; i < HIST_POINTS; i++) {
                lv_chart_set_value_by_id(objects.chart_10_history, s_pri, i, b->temp_c[i]);
            }
        }
        if (s_ser_secondary) {
            lv_chart_hide_series(objects.chart_10_history, s_ser_secondary, false);
            for (int i = 0; i < HIST_POINTS; i++) {
                lv_chart_set_value_by_id(objects.chart_10_history, s_ser_secondary, i, b->hum_rh[i]);
            }
        }
    } else if (s_selected_tab == 1) {
        lv_chart_set_range(objects.chart_10_history, LV_CHART_AXIS_PRIMARY_Y, 0, 60);
        if (s_pri) {
            lv_chart_set_series_color(objects.chart_10_history, s_pri, lv_color_hex(0x4DA870));
            lv_chart_hide_series(objects.chart_10_history, s_pri, false);
            for (int i = 0; i < HIST_POINTS; i++) {
                lv_chart_set_value_by_id(objects.chart_10_history, s_pri, i, b->moist_pct[i]);
            }
        }
        if (s_ser_secondary) {
            lv_chart_hide_series(objects.chart_10_history, s_ser_secondary, true);
        }
    } else {
        lv_chart_set_range(objects.chart_10_history, LV_CHART_AXIS_PRIMARY_Y, 0, 100);
        if (s_pri) {
            lv_chart_set_series_color(objects.chart_10_history, s_pri, lv_color_hex(0x6D9BC3));
            lv_chart_hide_series(objects.chart_10_history, s_pri, false);
            for (int i = 0; i < HIST_POINTS; i++) {
                lv_chart_set_value_by_id(objects.chart_10_history, s_pri, i, b->acidity_idx[i]);
            }
        }
        if (s_ser_secondary) {
            lv_chart_hide_series(objects.chart_10_history, s_ser_secondary, true);
        }
    }

    if (objects.lbl_10_avg_t) lv_label_set_text(objects.lbl_10_avg_t, b->avg_t);
    if (objects.lbl_10_max_t) lv_label_set_text(objects.lbl_10_max_t, b->max_t);
    if (objects.lbl_10_avg_h) lv_label_set_text(objects.lbl_10_avg_h, b->avg_h);
    if (objects.lbl_10_rests) lv_label_set_text(objects.lbl_10_rests, b->rests);

    update_highlights();
    lv_chart_refresh(objects.chart_10_history);
}
