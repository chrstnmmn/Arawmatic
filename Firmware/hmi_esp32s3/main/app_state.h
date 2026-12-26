#ifndef APP_STATE_H
#define APP_STATE_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    APP_LANG_EN = 0,
    APP_LANG_TL_EN
} app_lang_t;

typedef struct {
    uint8_t    brightness_pct;
    bool       auto_dim_enabled;
    app_lang_t language;
    bool       demo_mode;
} app_settings_t;

typedef struct {
    arawmatic_telemetry_t telemetry;
    app_settings_t        settings;
    bool                  wifi_connected;
    int8_t                wifi_rssi_dbm;
    char                  wifi_ssid[33];
    char                  ip_addr[16];
    char                  mac_addr[18];
} app_state_t;

esp_err_t app_state_init(void);
void      app_state_get(app_state_t *out_state);
void      app_state_set_telemetry(const arawmatic_telemetry_t *telemetry);
void      app_state_set_settings(const app_settings_t *settings);

#ifdef __cplusplus
}
#endif

#endif /* APP_STATE_H */
