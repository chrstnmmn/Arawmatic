#include "wifi_manager.h"

#include "esp_log.h"

static const char *TAG = "wifi_manager";

esp_err_t wifi_manager_init(void)
{
    /* TODO(Phase 2): Initialize NVS, esp_netif, esp_event, and STA Wi-Fi mode. */
    ESP_LOGI(TAG, "Wi-Fi manager stub ready");
    return ESP_OK;
}

esp_err_t wifi_manager_scan(void)
{
    return ESP_OK;
}

esp_err_t wifi_manager_connect(const char *ssid, const char *password)
{
    (void)ssid;
    (void)password;
    return ESP_OK;
}

esp_err_t wifi_manager_forget(void)
{
    return ESP_OK;
}
