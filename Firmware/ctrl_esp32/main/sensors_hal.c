#include "sensors_hal.h"

#include <string.h>
#include "esp_log.h"
#include "sdkconfig.h"

static const char *TAG = "sensors_hal";

esp_err_t sensors_hal_init(void)
{
#if CONFIG_ARAWMATIC_MOCK_SENSORS
    ESP_LOGW(TAG, "Mock sensor mode ENABLED (no physical I2C sensors required)");
#else
    /* TODO(Phase 4): Initialize I2C buses for SHT45 (0x44), BME680 (0x76), MLX90640 (0x33). */
    ESP_LOGI(TAG, "Initializing physical sensor drivers...");
#endif
    return ESP_OK;
}

esp_err_t sensors_hal_read(sensors_snapshot_t *out_snapshot)
{
    if (out_snapshot == NULL) {
        return ESP_ERR_INVALID_ARG;
    }

    memset(out_snapshot, 0, sizeof(*out_snapshot));

#if CONFIG_ARAWMATIC_MOCK_SENSORS
    out_snapshot->temp_c        = 36.5f;
    out_snapshot->humidity_rh   = 58.0f;
    out_snapshot->gas_res_ohm   = 142400.0f;
    out_snapshot->thermal_min_c = 33.8f;
    out_snapshot->thermal_avg_c = 36.5f;
    out_snapshot->thermal_max_c = 38.9f;
    out_snapshot->fault_flags   = ARAWMATIC_FAULT_NONE;
#else
    /* TODO(Phase 4): Read live SHT45, BME680, and MLX90640 summary values. */
#endif
    return ESP_OK;
}

esp_err_t sensors_hal_read_thermal_frame(float out_frame[ARAWMATIC_THERMAL_POINTS])
{
    if (out_frame == NULL) {
        return ESP_ERR_INVALID_ARG;
    }

#if CONFIG_ARAWMATIC_MOCK_SENSORS
    for (size_t i = 0; i < ARAWMATIC_THERMAL_POINTS; ++i) {
        out_frame[i] = 35.0f;
    }
#else
    /* TODO(Phase 4): Populate live 32x24 MLX90640 frame. */
#endif
    return ESP_OK;
}
