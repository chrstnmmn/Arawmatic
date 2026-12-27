#ifndef WIFI_MANAGER_H
#define WIFI_MANAGER_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

#define WIFI_MANAGER_MAX_APS 5

typedef enum {
    WIFI_SEC_OPEN = 0,
    WIFI_SEC_WEP,
    WIFI_SEC_WPA,
    WIFI_SEC_WPA2,
    WIFI_SEC_WPA3
} wifi_sec_type_t;

typedef struct {
    char            ssid[33];
    int8_t          rssi;
    uint8_t         channel;
    wifi_sec_type_t sec_type;
    bool            is_connected;
} wifi_ap_entry_t;

esp_err_t   wifi_manager_init(void);
esp_err_t   wifi_manager_scan(void);
esp_err_t   wifi_manager_connect(const char *ssid, const char *password);
esp_err_t   wifi_manager_connect_saved(const char *ssid);
bool        wifi_manager_is_saved_ssid(const char *ssid);
esp_err_t   wifi_manager_forget(void);
void        wifi_manager_tick(void);

uint32_t    wifi_manager_get_state_gen(void);
size_t      wifi_manager_get_scan_results(wifi_ap_entry_t *out_aps,
                                          size_t max_aps,
                                          bool *out_scanning,
                                          uint32_t *out_scan_gen);

const char *wifi_manager_sec_label(wifi_sec_type_t sec);
const char *wifi_manager_sec_display(wifi_sec_type_t sec);

#ifdef __cplusplus
}
#endif

#endif /* WIFI_MANAGER_H */
