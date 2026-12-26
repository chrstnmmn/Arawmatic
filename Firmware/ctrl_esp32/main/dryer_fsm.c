#include "dryer_fsm.h"

#include <string.h>
#include "actuators_hal.h"
#include "esp_log.h"
#include "sensors_hal.h"

static const char *TAG = "dryer_fsm";
static arawmatic_telemetry_t s_telemetry;

esp_err_t dryer_fsm_init(void)
{
    memset(&s_telemetry, 0, sizeof(s_telemetry));
    s_telemetry.mode = ARAWMATIC_MODE_IDLE;
    s_telemetry.batch_id = 4;
    s_telemetry.moisture_pct = 24.5f;
    ESP_LOGI(TAG, "Dryer FSM initialized in IDLE state");
    return actuators_hal_all_off();
}

void dryer_fsm_tick(void)
{
    sensors_snapshot_t snap;
    if (sensors_hal_read(&snap) == ESP_OK) {
        s_telemetry.temp_c        = snap.temp_c;
        s_telemetry.humidity_rh   = snap.humidity_rh;
        s_telemetry.gas_res_ohm   = snap.gas_res_ohm;
        s_telemetry.thermal_min_c = snap.thermal_min_c;
        s_telemetry.thermal_avg_c = snap.thermal_avg_c;
        s_telemetry.thermal_max_c = snap.thermal_max_c;
        s_telemetry.fault_flags   = snap.fault_flags;
    }

    /* TODO(Phase 4): Advance Pre-flight, Sun-Baking, Cloud-Rest, and 30-min Aeration logic. */
    s_telemetry.actuator_bits = actuators_hal_get_state();
}

esp_err_t dryer_fsm_handle_cmd(const arawmatic_cmd_t *cmd)
{
    if (cmd == NULL) {
        return ESP_ERR_INVALID_ARG;
    }

    ESP_LOGI(TAG, "Received command type=%u arg0=%u arg1=%u",
             cmd->cmd_type, cmd->arg0, cmd->arg1);

    /* TODO(Phase 3-4): Map commands to safe FSM state transitions. */
    return ESP_OK;
}

void dryer_fsm_get_telemetry(arawmatic_telemetry_t *out_telemetry)
{
    if (out_telemetry != NULL) {
        *out_telemetry = s_telemetry;
    }
}
