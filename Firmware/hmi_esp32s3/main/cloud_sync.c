#include "cloud_sync.h"

#include "esp_log.h"

static const char *TAG = "cloud_sync";

esp_err_t cloud_sync_init(void)
{
    /* TODO(Mobile App Decision): Implement backend client for Custom PWA or Blynk. */
    ESP_LOGI(TAG, "Cloud sync stub ready (transport TBD: Custom PWA / Blynk)");
    return ESP_OK;
}

esp_err_t cloud_sync_publish_telemetry(const arawmatic_telemetry_t *telemetry)
{
    (void)telemetry;
    return ESP_OK;
}

esp_err_t cloud_sync_send_alert(cloud_alert_type_t alert, const char *message)
{
    (void)alert;
    (void)message;
    return ESP_OK;
}

esp_err_t cloud_sync_poll_command(arawmatic_cmd_t *out_cmd)
{
    (void)out_cmd;
    return ESP_ERR_NOT_FOUND;
}
