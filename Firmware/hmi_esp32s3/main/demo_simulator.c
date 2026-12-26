#include "demo_simulator.h"

#include <math.h>
#include <string.h>
#include "app_state.h"
#include "esp_log.h"
#include "esp_timer.h"

static const char *TAG = "demo_simulator";

static bool                 s_enabled = false;
static arawmatic_telemetry_t s_tel;
static float                s_thermal[ARAWMATIC_THERMAL_POINTS];
static int64_t              s_last_tick_us = 0;
static uint32_t             s_mode_ticks = 0;
static bool                 s_rested_once = false;

static void generate_thermal_field(float base_c, float peak_delta_c, float cx, float cy)
{
    float min_v = 999.0f;
    float max_v = -999.0f;
    float sum_v = 0.0f;

    for (uint32_t r = 0; r < ARAWMATIC_THERMAL_ROWS; r++) {
        for (uint32_t c = 0; c < ARAWMATIC_THERMAL_COLS; c++) {
            float dx = (float)c - cx;
            float dy = (float)r - cy;
            float dist2 = dx * dx + dy * dy;
            float heat = peak_delta_c * expf(-dist2 / 48.0f);
            float ripple = 0.25f * sinf((float)c * 0.45f) * cosf((float)r * 0.50f);
            float t = base_c + heat + ripple;
            s_thermal[r * ARAWMATIC_THERMAL_COLS + c] = t;
            if (t < min_v) min_v = t;
            if (t > max_v) max_v = t;
            sum_v += t;
        }
    }

    s_tel.thermal_min_c = min_v;
    s_tel.thermal_avg_c = sum_v / (float)ARAWMATIC_THERMAL_POINTS;
    s_tel.thermal_max_c = max_v;
}

static void apply_mode_defaults(arawmatic_mode_t mode)
{
    s_tel.mode = (uint8_t)mode;
    s_tel.fault_flags = ARAWMATIC_FAULT_NONE;
    s_mode_ticks = 0;

    switch (mode) {
    case ARAWMATIC_MODE_IDLE:
        s_tel.actuator_bits = ARAWMATIC_ACT_NONE;
        s_tel.temp_c = 29.4f;
        s_tel.humidity_rh = 68.0f;
        s_tel.gas_res_ohm = 42500.0f;
        s_tel.moisture_pct = 11.8f;
        s_tel.elapsed_sec = 0;
        s_tel.remaining_sec = 0;
        s_rested_once = false;
        generate_thermal_field(27.8f, 3.0f, 15.0f, 11.0f);
        break;

    case ARAWMATIC_MODE_PREFLIGHT:
        s_tel.actuator_bits = ARAWMATIC_ACT_NONE;
        s_tel.temp_c = 29.6f;
        s_tel.humidity_rh = 67.0f;
        generate_thermal_field(28.0f, 3.0f, 15.0f, 11.0f);
        break;

    case ARAWMATIC_MODE_SUN_BAKING:
        s_tel.actuator_bits = ARAWMATIC_ACT_UV | ARAWMATIC_ACT_HEATER | ARAWMATIC_ACT_FAN;
        s_tel.temp_c = 34.8f;
        s_tel.humidity_rh = 62.0f;
        s_tel.gas_res_ohm = 28500.0f;
        s_tel.moisture_pct = 38.4f;
        s_tel.elapsed_sec = 104400; /* 1d 5h */
        s_tel.remaining_sec = 223200; /* ~2d 14h */
        generate_thermal_field(31.2f, 6.2f, 16.0f, 11.0f);
        break;

    case ARAWMATIC_MODE_CLOUD_REST:
        s_tel.actuator_bits = ARAWMATIC_ACT_FAN;
        s_tel.temp_c = 39.2f;
        s_tel.humidity_rh = 59.0f;
        s_tel.gas_res_ohm = 31000.0f;
        s_tel.resting_cycles++;
        generate_thermal_field(33.0f, 7.6f, 20.0f, 10.0f);
        break;

    case ARAWMATIC_MODE_AERATION:
        s_tel.actuator_bits = ARAWMATIC_ACT_FAN;
        s_tel.temp_c = 34.2f;
        s_tel.humidity_rh = 53.0f;
        s_tel.gas_res_ohm = 39800.0f;
        s_tel.moisture_pct = 7.4f;
        generate_thermal_field(29.8f, 4.4f, 14.0f, 12.0f);
        break;

    case ARAWMATIC_MODE_MANUAL_COOLDOWN:
        s_tel.actuator_bits = ARAWMATIC_ACT_FAN;
        s_tel.temp_c = 33.4f;
        s_tel.humidity_rh = 56.0f;
        generate_thermal_field(29.2f, 4.0f, 15.0f, 11.0f);
        break;

    case ARAWMATIC_MODE_COMPLETE:
        s_tel.actuator_bits = ARAWMATIC_ACT_NONE;
        s_tel.temp_c = 30.2f;
        s_tel.humidity_rh = 48.0f;
        s_tel.gas_res_ohm = 46200.0f;
        s_tel.moisture_pct = 6.8f;
        s_tel.elapsed_sec = 327600; /* 3d 19h */
        s_tel.remaining_sec = 0;
        if (s_tel.resting_cycles < 4) {
            s_tel.resting_cycles = 4;
        }
        generate_thermal_field(28.0f, 2.6f, 15.0f, 11.0f);
        break;

    case ARAWMATIC_MODE_RECOVERY:
        s_tel.actuator_bits = ARAWMATIC_ACT_NONE;
        s_tel.batch_id = 5;
        s_tel.temp_c = 28.9f;
        s_tel.humidity_rh = 64.0f;
        s_tel.moisture_pct = 18.4f;
        s_tel.elapsed_sec = 108000; /* 1d 6h */
        generate_thermal_field(27.5f, 2.2f, 16.0f, 11.0f);
        break;

    case ARAWMATIC_MODE_FAULT:
        s_tel.actuator_bits = ARAWMATIC_ACT_NONE;
        s_tel.fault_flags = ARAWMATIC_FAULT_MLX90640;
        generate_thermal_field(26.5f, 1.0f, 15.0f, 11.0f);
        break;
    }

    app_state_set_telemetry(&s_tel);
}

esp_err_t demo_simulator_init(void)
{
    memset(&s_tel, 0, sizeof(s_tel));
    s_tel.batch_id = 5;
    s_tel.resting_cycles = 2;
    apply_mode_defaults(ARAWMATIC_MODE_IDLE);
    s_last_tick_us = esp_timer_get_time();
    ESP_LOGI(TAG, "Demo/vacation telemetry simulator ready");
    return ESP_OK;
}

void demo_simulator_set_enabled(bool enabled)
{
    s_enabled = enabled;
    ESP_LOGI(TAG, "Demo mode %s", s_enabled ? "ENABLED" : "DISABLED");
}

bool demo_simulator_is_enabled(void)
{
    return s_enabled;
}

void demo_simulator_set_mode(arawmatic_mode_t mode)
{
    apply_mode_defaults(mode);
}

void demo_simulator_trigger_hotspot(void)
{
    s_rested_once = false;
    apply_mode_defaults(ARAWMATIC_MODE_CLOUD_REST);
}

void demo_simulator_get_thermal_frame(float out_frame[ARAWMATIC_THERMAL_POINTS])
{
    if (out_frame == NULL) {
        return;
    }
    memcpy(out_frame, s_thermal, sizeof(s_thermal));
}

void demo_simulator_tick(void)
{
    int64_t now_us = esp_timer_get_time();
    if ((now_us - s_last_tick_us) < 500000) {
        return; /* 2 Hz simulation update */
    }
    s_last_tick_us = now_us;
    s_mode_ticks++;

    float drift_x = 15.5f + 2.5f * sinf((float)s_mode_ticks * 0.15f);
    float drift_y = 11.5f + 1.8f * cosf((float)s_mode_ticks * 0.12f);

    switch ((arawmatic_mode_t)s_tel.mode) {
    case ARAWMATIC_MODE_IDLE:
        s_tel.temp_c = 29.4f + 0.2f * sinf((float)s_mode_ticks * 0.1f);
        s_tel.humidity_rh = 68.0f + 0.5f * cosf((float)s_mode_ticks * 0.08f);
        generate_thermal_field(27.8f, 3.0f, drift_x, drift_y);
        break;

    case ARAWMATIC_MODE_SUN_BAKING: {
        s_tel.elapsed_sec += s_enabled ? 1800U : 1U;
        if (s_tel.remaining_sec > (s_enabled ? 1800U : 1U)) {
            s_tel.remaining_sec -= s_enabled ? 1800U : 1U;
        }
        float rise = s_enabled ? 0.28f : 0.02f;
        s_tel.temp_c = fminf(39.2f, s_tel.temp_c + rise);
        s_tel.humidity_rh = fmaxf(44.0f, s_tel.humidity_rh - (s_enabled ? 0.15f : 0.01f));
        s_tel.moisture_pct = fmaxf(7.5f, s_tel.moisture_pct - (s_enabled ? 0.25f : 0.01f));
        float peak_d = 5.0f + (s_tel.temp_c - 34.0f) * 0.75f;
        generate_thermal_field(31.5f, peak_d, drift_x, drift_y);

        /* In Demo Mode, auto-demonstrate Hotspot Cloud-Rest after ~15s (30 ticks) */
        if (s_enabled && !s_rested_once && s_mode_ticks >= 30) {
            s_rested_once = true;
            apply_mode_defaults(ARAWMATIC_MODE_CLOUD_REST);
            return;
        }
        if (s_enabled && s_rested_once && s_mode_ticks >= 20) {
            apply_mode_defaults(ARAWMATIC_MODE_AERATION);
            return;
        }
        break;
    }

    case ARAWMATIC_MODE_CLOUD_REST:
        s_tel.temp_c = fmaxf(35.8f, s_tel.temp_c - (s_enabled ? 0.22f : 0.05f));
        generate_thermal_field(30.5f, fmaxf(3.8f, 7.6f - (float)s_mode_ticks * 0.18f), drift_x, drift_y);
        if (s_enabled && s_mode_ticks >= 20) {
            apply_mode_defaults(ARAWMATIC_MODE_SUN_BAKING);
            return;
        }
        break;

    case ARAWMATIC_MODE_AERATION:
        s_tel.temp_c = fmaxf(30.2f, s_tel.temp_c - (s_enabled ? 0.20f : 0.05f));
        s_tel.humidity_rh = fmaxf(46.0f, s_tel.humidity_rh - 0.1f);
        s_tel.moisture_pct = fmaxf(6.8f, s_tel.moisture_pct - 0.04f);
        generate_thermal_field(28.5f, fmaxf(2.2f, 4.4f - (float)s_mode_ticks * 0.12f), drift_x, drift_y);
        if (s_enabled && s_mode_ticks >= 20) {
            apply_mode_defaults(ARAWMATIC_MODE_COMPLETE);
            return;
        }
        break;

    case ARAWMATIC_MODE_MANUAL_COOLDOWN:
        s_tel.temp_c = fmaxf(29.8f, s_tel.temp_c - 0.18f);
        generate_thermal_field(28.2f, fmaxf(1.8f, 4.0f - (float)s_mode_ticks * 0.1f), drift_x, drift_y);
        break;

    default:
        break;
    }

    app_state_set_telemetry(&s_tel);
}
