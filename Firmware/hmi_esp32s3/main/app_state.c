#include "app_state.h"
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

static SemaphoreHandle_t s_mutex = NULL;
static app_state_t s_state;

esp_err_t app_state_init(void)
{
    if (s_mutex == NULL) {
        s_mutex = xSemaphoreCreateMutex();
        if (s_mutex == NULL) {
            return ESP_ERR_NO_MEM;
        }
    }

    xSemaphoreTake(s_mutex, portMAX_DELAY);
    memset(&s_state, 0, sizeof(s_state));
    s_state.telemetry.mode = ARAWMATIC_MODE_IDLE;
    s_state.settings.brightness_pct = 80;
    s_state.settings.auto_dim_enabled = true;
    s_state.settings.language = APP_LANG_EN;
    s_state.settings.demo_mode = false;
    s_state.preflight_step = 5U;
    s_state.preflight_mask = ARAWMATIC_PREFLIGHT_ALL_MASK;
    s_state.wifi_state = APP_WIFI_DISCONNECTED;
    strlcpy(s_state.ip_addr, "--", sizeof(s_state.ip_addr));
    strlcpy(s_state.mac_addr, "--", sizeof(s_state.mac_addr));
    xSemaphoreGive(s_mutex);
    return ESP_OK;
}

void app_state_get(app_state_t *out_state)
{
    if (out_state == NULL || s_mutex == NULL) {
        return;
    }
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    *out_state = s_state;
    xSemaphoreGive(s_mutex);
}

void app_state_set_telemetry(const arawmatic_telemetry_t *telemetry)
{
    if (telemetry == NULL || s_mutex == NULL) {
        return;
    }
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    s_state.telemetry = *telemetry;
    xSemaphoreGive(s_mutex);
}

void app_state_set_preflight(uint8_t step, uint8_t mask)
{
    if (s_mutex == NULL) {
        return;
    }
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    s_state.preflight_step = step;
    s_state.preflight_mask = mask;
    xSemaphoreGive(s_mutex);
}

void app_state_set_settings(const app_settings_t *settings)
{
    if (settings == NULL || s_mutex == NULL) {
        return;
    }
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    s_state.settings = *settings;
    xSemaphoreGive(s_mutex);
}

void app_state_set_wifi(const app_wifi_info_t *wifi)
{
    if (wifi == NULL || s_mutex == NULL) {
        return;
    }
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    s_state.wifi_state = wifi->state;
    s_state.wifi_connected = wifi->connected;
    s_state.wifi_has_saved = wifi->has_saved;
    s_state.wifi_rssi_dbm = wifi->rssi_dbm;
    strlcpy(s_state.wifi_ssid, wifi->ssid, sizeof(s_state.wifi_ssid));
    strlcpy(s_state.ip_addr, wifi->ip_addr, sizeof(s_state.ip_addr));
    strlcpy(s_state.mac_addr, wifi->mac_addr, sizeof(s_state.mac_addr));
    strlcpy(s_state.wifi_error, wifi->error_msg, sizeof(s_state.wifi_error));
    xSemaphoreGive(s_mutex);
}
