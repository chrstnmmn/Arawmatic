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

void app_state_set_settings(const app_settings_t *settings)
{
    if (settings == NULL || s_mutex == NULL) {
        return;
    }
    xSemaphoreTake(s_mutex, portMAX_DELAY);
    s_state.settings = *settings;
    xSemaphoreGive(s_mutex);
}
