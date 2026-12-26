#include "storage_spiffs.h"

#include "esp_log.h"

static const char *TAG = "storage_spiffs";

esp_err_t storage_spiffs_init(void)
{
    /* TODO(Phase 2): Mount "spiffs" partition (12 MB) via esp_vfs_spiffs_register(). */
    ESP_LOGI(TAG, "SPIFFS storage stub ready (12 MB partition reserved)");
    return ESP_OK;
}

esp_err_t storage_spiffs_save_checkpoint(const arawmatic_telemetry_t *state)
{
    (void)state;
    return ESP_OK;
}

esp_err_t storage_spiffs_load_checkpoint(arawmatic_telemetry_t *out_state)
{
    (void)out_state;
    return ESP_ERR_NOT_FOUND;
}

esp_err_t storage_spiffs_get_usage(size_t *total_bytes, size_t *used_bytes)
{
    if (total_bytes != NULL) {
        *total_bytes = 12U * 1024U * 1024U;
    }
    if (used_bytes != NULL) {
        *used_bytes = 0U;
    }
    return ESP_OK;
}
