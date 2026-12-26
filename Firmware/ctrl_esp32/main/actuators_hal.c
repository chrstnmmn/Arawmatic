#include "actuators_hal.h"

#include "arawmatic_proto.h"
#include "esp_log.h"

static const char *TAG = "actuators_hal";
static uint8_t s_actuator_bits = ARAWMATIC_ACT_NONE;

esp_err_t actuators_hal_init(void)
{
    /* TODO(Phase 4): Configure UV, Heater, and Fan relay GPIOs (active-low/high safe boot). */
    ESP_LOGI(TAG, "Initializing actuator relays (default: ALL OFF)");
    return actuators_hal_all_off();
}

esp_err_t actuators_hal_all_off(void)
{
    s_actuator_bits = ARAWMATIC_ACT_NONE;
    /* TODO(Phase 4): Drive all relay outputs to safe OFF state. */
    return ESP_OK;
}

esp_err_t actuators_hal_apply(uint8_t actuator_bits, float max_thermal_c)
{
    uint8_t safe_bits = actuator_bits;

    /* Hardware safety interlock: force UV & Heater OFF above 40.0 C hotspot limit. */
    if (max_thermal_c >= ARAWMATIC_HOTSPOT_LIMIT_C) {
        if ((safe_bits & (ARAWMATIC_ACT_UV | ARAWMATIC_ACT_HEATER)) != 0U) {
            ESP_LOGW(TAG, "Overtemp interlock (%.1f C >= %.1f C): cutting UV/Heater, keeping Fan ON",
                     max_thermal_c, ARAWMATIC_HOTSPOT_LIMIT_C);
        }
        safe_bits &= (uint8_t)~(ARAWMATIC_ACT_UV | ARAWMATIC_ACT_HEATER);
        safe_bits |= ARAWMATIC_ACT_FAN;
    }

    s_actuator_bits = safe_bits;
    /* TODO(Phase 4): Write safe_bits to physical relay GPIOs. */
    return ESP_OK;
}

uint8_t actuators_hal_get_state(void)
{
    return s_actuator_bits;
}
