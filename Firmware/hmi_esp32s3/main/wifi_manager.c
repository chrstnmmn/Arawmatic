#include "wifi_manager.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "app_state.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "nvs.h"

static const char *TAG = "wifi_manager";

#define WIFI_RAW_SCAN_MAX          20
#define WIFI_MAX_RETRIES           3
#define WIFI_MAX_SAVED_NETS        4
#define WIFI_RSSI_POLL_US          (5000000LL)
#define WIFI_RECONNECT_INTERVAL_US (10000000LL)
#define WIFI_NVS_NAMESPACE         "arw_wifi"
#define WIFI_NVS_KEY_NETS          "nets"

typedef struct {
    char ssid[33];
    char password[65];
} saved_wifi_net_t;

static SemaphoreHandle_t s_lock = NULL;
static bool              s_initialized = false;

static app_wifi_info_t   s_wifi_info;
static uint32_t          s_state_gen = 0;

static saved_wifi_net_t  s_saved_nets[WIFI_MAX_SAVED_NETS];
static saved_wifi_net_t  s_nvs_buf[WIFI_MAX_SAVED_NETS];
static size_t            s_saved_count = 0;
static char              s_last_attempt_ssid[33] = "";
static char              s_last_attempt_pwd[65] = "";
static char              s_auth_failed_ssid[33] = "";
static bool              s_nvs_save_pending = false;
static char              s_nvs_pending_ssid[33] = "";
static char              s_nvs_pending_pwd[65] = "";
static int64_t           s_last_reconnect_us = 0;

/* File-scope buffers keep sys_evt task stack usage minimal */
static wifi_ap_record_t  s_evt_ap_info;
static wifi_config_t     s_evt_cfg;

static wifi_ap_entry_t   s_scan_aps[WIFI_MANAGER_MAX_APS];
static size_t            s_scan_count = 0;
static bool              s_scanning = false;
static uint32_t          s_scan_gen = 0;

/* Static buffer keeps sys_evt task stack usage minimal */
static wifi_ap_record_t  s_raw_aps[WIFI_RAW_SCAN_MAX];
static wifi_ap_entry_t   s_dedup_aps[WIFI_RAW_SCAN_MAX];

static uint8_t           s_retry_count = 0;
static uint8_t           s_max_retries = WIFI_MAX_RETRIES;
static bool              s_user_connect = false;
static bool              s_expect_disconnect = false;
static bool              s_pending_connect = false;
static bool              s_pending_scan = false;
static wifi_config_t     s_target_cfg;
static int64_t           s_last_rssi_poll_us = 0;

static esp_event_handler_instance_t s_wifi_inst = NULL;
static esp_event_handler_instance_t s_ip_inst = NULL;

static void lock_state(void)
{
    if (s_lock != NULL) {
        xSemaphoreTake(s_lock, portMAX_DELAY);
    }
}

static void unlock_state(void)
{
    if (s_lock != NULL) {
        xSemaphoreGive(s_lock);
    }
}

static wifi_sec_type_t authmode_to_sec(wifi_auth_mode_t m)
{
    switch (m) {
    case WIFI_AUTH_OPEN:
        return WIFI_SEC_OPEN;
    case WIFI_AUTH_WEP:
        return WIFI_SEC_WEP;
    case WIFI_AUTH_WPA_PSK:
        return WIFI_SEC_WPA;
    case WIFI_AUTH_WPA2_PSK:
    case WIFI_AUTH_WPA_WPA2_PSK:
    case WIFI_AUTH_WPA2_ENTERPRISE:
        return WIFI_SEC_WPA2;
    case WIFI_AUTH_WPA3_PSK:
    case WIFI_AUTH_WPA2_WPA3_PSK:
    case WIFI_AUTH_WPA3_ENT_192:
    case WIFI_AUTH_WPA3_EXT_PSK:
    case WIFI_AUTH_WPA3_EXT_PSK_MIXED_MODE:
        return WIFI_SEC_WPA3;
    default:
        return WIFI_SEC_WPA2;
    }
}

const char *wifi_manager_sec_label(wifi_sec_type_t sec)
{
    switch (sec) {
    case WIFI_SEC_OPEN: return "OPEN";
    case WIFI_SEC_WEP:  return "WEP";
    case WIFI_SEC_WPA:  return "WPA";
    case WIFI_SEC_WPA2: return "WPA2";
    case WIFI_SEC_WPA3: return "WPA3";
    default:            return "WPA2";
    }
}

const char *wifi_manager_sec_display(wifi_sec_type_t sec)
{
    switch (sec) {
    case WIFI_SEC_OPEN: return "Open";
    case WIFI_SEC_WEP:  return "WEP";
    case WIFI_SEC_WPA:  return "WPA";
    case WIFI_SEC_WPA2: return "WPA2";
    case WIFI_SEC_WPA3: return "WPA3";
    default:            return "WPA2";
    }
}

static bool is_auth_failure_reason(uint8_t reason)
{
    switch (reason) {
    case WIFI_REASON_AUTH_FAIL:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_MIC_FAILURE:
    case WIFI_REASON_AKMP_INVALID:
        return true;
    default:
        return false;
    }
}

static void nvs_write_saved_nets(const saved_wifi_net_t *nets, size_t count)
{
    nvs_handle_t h;
    if (nvs_open(WIFI_NVS_NAMESPACE, NVS_READWRITE, &h) != ESP_OK) {
        ESP_LOGW(TAG, "nvs_open(%s) failed for write", WIFI_NVS_NAMESPACE);
        return;
    }
    if (count == 0) {
        (void)nvs_erase_key(h, WIFI_NVS_KEY_NETS);
    } else {
        esp_err_t err = nvs_set_blob(h, WIFI_NVS_KEY_NETS, nets, count * sizeof(saved_wifi_net_t));
        if (err != ESP_OK) {
            ESP_LOGW(TAG, "nvs_set_blob failed: %s", esp_err_to_name(err));
        }
    }
    (void)nvs_commit(h);
    nvs_close(h);
}

static void nvs_load_saved_nets(void)
{
    memset(s_nvs_buf, 0, sizeof(s_nvs_buf));
    size_t count = 0;

    nvs_handle_t h;
    if (nvs_open(WIFI_NVS_NAMESPACE, NVS_READONLY, &h) == ESP_OK) {
        size_t bytes = sizeof(s_nvs_buf);
        if (nvs_get_blob(h, WIFI_NVS_KEY_NETS, s_nvs_buf, &bytes) == ESP_OK &&
            bytes >= sizeof(saved_wifi_net_t)) {
            count = bytes / sizeof(saved_wifi_net_t);
            if (count > WIFI_MAX_SAVED_NETS) {
                count = WIFI_MAX_SAVED_NETS;
            }
        }
        nvs_close(h);
    }

    lock_state();
    s_saved_count = count;
    if (count > 0) {
        memcpy(s_saved_nets, s_nvs_buf, count * sizeof(saved_wifi_net_t));
    }
    unlock_state();
}

static void nvs_save_net(const char *ssid, const char *password)
{
    if (ssid == NULL || ssid[0] == '\0') {
        return;
    }
    const char *pwd = (password != NULL) ? password : "";

    memset(s_nvs_buf, 0, sizeof(s_nvs_buf));
    size_t new_count = 0;

    lock_state();
    strlcpy(s_nvs_buf[0].ssid, ssid, sizeof(s_nvs_buf[0].ssid));
    strlcpy(s_nvs_buf[0].password, pwd, sizeof(s_nvs_buf[0].password));
    new_count = 1;

    for (size_t i = 0; i < s_saved_count && new_count < WIFI_MAX_SAVED_NETS; i++) {
        if (strcmp(s_saved_nets[i].ssid, ssid) == 0) {
            continue;
        }
        s_nvs_buf[new_count++] = s_saved_nets[i];
    }

    memcpy(s_saved_nets, s_nvs_buf, sizeof(s_saved_nets));
    s_saved_count = new_count;
    s_wifi_info.has_saved = true;
    unlock_state();

    nvs_write_saved_nets(s_nvs_buf, new_count);
    ESP_LOGI(TAG, "Saved Wi-Fi credentials for '%s' in NVS (%u saved)",
             ssid, (unsigned)new_count);
}

static void nvs_clear_saved_nets(void)
{
    lock_state();
    memset(s_saved_nets, 0, sizeof(s_saved_nets));
    s_saved_count = 0;
    s_last_attempt_ssid[0] = '\0';
    s_last_attempt_pwd[0] = '\0';
    s_auth_failed_ssid[0] = '\0';
    s_nvs_save_pending = false;
    s_nvs_pending_ssid[0] = '\0';
    s_nvs_pending_pwd[0] = '\0';
    unlock_state();

    nvs_write_saved_nets(NULL, 0);
}

static void fill_wifi_config(wifi_config_t *cfg, const char *ssid, const char *password)
{
    memset(cfg, 0, sizeof(*cfg));
    strlcpy((char *)cfg->sta.ssid, ssid, sizeof(cfg->sta.ssid));
    if (password != NULL && password[0] != '\0') {
        strlcpy((char *)cfg->sta.password, password, sizeof(cfg->sta.password));
        cfg->sta.threshold.authmode = (strlen(password) >= 8) ? WIFI_AUTH_WPA_PSK : WIFI_AUTH_WEP;
        cfg->sta.pmf_cfg.capable = true;
        cfg->sta.pmf_cfg.required = false;
        cfg->sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
    } else {
        cfg->sta.threshold.authmode = WIFI_AUTH_OPEN;
        cfg->sta.pmf_cfg.capable = false;
        cfg->sta.pmf_cfg.required = false;
    }
}

static const char *reason_to_msg(uint8_t reason)
{
    switch (reason) {
    case WIFI_REASON_AUTH_FAIL:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_MIC_FAILURE:
    case WIFI_REASON_AKMP_INVALID:
        return "Wrong password or auth rejected";
    case WIFI_REASON_NO_AP_FOUND:
        return "Router not found (2.4 GHz)";
    case WIFI_REASON_ASSOC_FAIL:
    case WIFI_REASON_AUTH_EXPIRE:
    case WIFI_REASON_ASSOC_EXPIRE:
        return "Router rejected connection";
    default:
        return "Unable to connect to router";
    }
}

static void publish_wifi_info_locked(void)
{
    app_wifi_info_t snap = s_wifi_info;
    s_state_gen++;
    app_state_set_wifi(&snap);
}

static void mark_connected_in_scan_locked(const char *ssid, int8_t rssi, bool connected)
{
    int found_idx = -1;
    for (size_t i = 0; i < s_scan_count; i++) {
        bool match = connected && ssid != NULL && ssid[0] != '\0' &&
                     strcmp(s_scan_aps[i].ssid, ssid) == 0;
        s_scan_aps[i].is_connected = match;
        if (match) {
            s_scan_aps[i].rssi = rssi;
            found_idx = (int)i;
        }
    }

    if (connected && found_idx > 0) {
        wifi_ap_entry_t tmp = s_scan_aps[found_idx];
        for (int i = found_idx; i > 0; i--) {
            s_scan_aps[i] = s_scan_aps[i - 1];
        }
        s_scan_aps[0] = tmp;
    }

    s_scan_gen++;
}

static esp_err_t start_scan_internal(void)
{
    wifi_scan_config_t scan_cfg = {
        .ssid = NULL,
        .bssid = NULL,
        .channel = 0,
        .show_hidden = false,
        .scan_type = WIFI_SCAN_TYPE_ACTIVE,
        .scan_time.active = {
            .min = 100,
            .max = 250,
        },
    };

    esp_err_t err = esp_wifi_scan_start(&scan_cfg, false);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "esp_wifi_scan_start failed: %s", esp_err_to_name(err));
        lock_state();
        s_scanning = false;
        s_scan_gen++;
        unlock_state();
    } else {
        ESP_LOGI(TAG, "Async 2.4 GHz Wi-Fi scan started");
    }
    return err;
}

static void handle_scan_done(void)
{
    uint16_t ap_num = 0;
    esp_err_t err = esp_wifi_scan_get_ap_num(&ap_num);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "esp_wifi_scan_get_ap_num failed: %s", esp_err_to_name(err));
    }

    uint16_t max_rec = WIFI_RAW_SCAN_MAX;
    memset(s_raw_aps, 0, sizeof(s_raw_aps));
    if (ap_num > 0) {
        err = esp_wifi_scan_get_ap_records(&max_rec, s_raw_aps);
        if (err != ESP_OK) {
            ESP_LOGW(TAG, "esp_wifi_scan_get_ap_records failed: %s", esp_err_to_name(err));
            max_rec = 0;
        }
    } else {
        max_rec = 0;
    }

    /* Deduplicate by SSID keeping strongest RSSI */
    size_t dedup_count = 0;
    for (uint16_t i = 0; i < max_rec; i++) {
        const char *ssid = (const char *)s_raw_aps[i].ssid;
        if (ssid[0] == '\0') {
            continue;
        }

        int existing = -1;
        for (size_t j = 0; j < dedup_count; j++) {
            if (strcmp(s_dedup_aps[j].ssid, ssid) == 0) {
                existing = (int)j;
                break;
            }
        }

        if (existing >= 0) {
            if (s_raw_aps[i].rssi > s_dedup_aps[existing].rssi) {
                s_dedup_aps[existing].rssi = s_raw_aps[i].rssi;
                s_dedup_aps[existing].channel = s_raw_aps[i].primary;
                s_dedup_aps[existing].sec_type = authmode_to_sec(s_raw_aps[i].authmode);
            }
        } else if (dedup_count < WIFI_RAW_SCAN_MAX) {
            wifi_ap_entry_t *e = &s_dedup_aps[dedup_count++];
            strlcpy(e->ssid, ssid, sizeof(e->ssid));
            e->rssi = s_raw_aps[i].rssi;
            e->channel = s_raw_aps[i].primary;
            e->sec_type = authmode_to_sec(s_raw_aps[i].authmode);
            e->is_connected = false;
        }
    }

    /* Check if currently connected so we can bubble connected AP to index 0 */
    bool is_conn = false;
    char conn_ssid[33] = {0};
    lock_state();
    if (s_wifi_info.state == APP_WIFI_CONNECTED && s_wifi_info.ssid[0] != '\0') {
        is_conn = true;
        strlcpy(conn_ssid, s_wifi_info.ssid, sizeof(conn_ssid));
    }
    unlock_state();

    bool conn_found = false;
    wifi_ap_entry_t conn_entry;
    memset(&conn_entry, 0, sizeof(conn_entry));

    if (is_conn) {
        for (size_t i = 0; i < dedup_count; i++) {
            if (strcmp(s_dedup_aps[i].ssid, conn_ssid) == 0) {
                s_dedup_aps[i].is_connected = true;
                conn_found = true;
                break;
            }
        }
        if (!conn_found) {
            wifi_ap_record_t cur_ap;
            if (esp_wifi_sta_get_ap_info(&cur_ap) == ESP_OK && cur_ap.ssid[0] != '\0') {
                strlcpy(conn_entry.ssid, (const char *)cur_ap.ssid, sizeof(conn_entry.ssid));
                conn_entry.rssi = cur_ap.rssi;
                conn_entry.channel = cur_ap.primary;
                conn_entry.sec_type = authmode_to_sec(cur_ap.authmode);
                conn_entry.is_connected = true;
                conn_found = true;
            }
        }
    }

    /* Sort descending by RSSI, keeping connected AP at index 0 */
    for (size_t i = 0; i < dedup_count; i++) {
        for (size_t j = i + 1; j < dedup_count; j++) {
            bool swap = false;
            if (s_dedup_aps[j].is_connected && !s_dedup_aps[i].is_connected) {
                swap = true;
            } else if (s_dedup_aps[j].is_connected == s_dedup_aps[i].is_connected &&
                       s_dedup_aps[j].rssi > s_dedup_aps[i].rssi) {
                swap = true;
            }
            if (swap) {
                wifi_ap_entry_t tmp = s_dedup_aps[i];
                s_dedup_aps[i] = s_dedup_aps[j];
                s_dedup_aps[j] = tmp;
            }
        }
    }

    lock_state();
    s_scan_count = 0;
    if (is_conn && conn_found &&
        (dedup_count == 0 || !s_dedup_aps[0].is_connected)) {
        s_scan_aps[s_scan_count++] = conn_entry;
    }
    for (size_t i = 0; i < dedup_count && s_scan_count < WIFI_MANAGER_MAX_APS; i++) {
        if (s_scan_count > 0 && strcmp(s_dedup_aps[i].ssid, s_scan_aps[0].ssid) == 0) {
            continue;
        }
        s_scan_aps[s_scan_count++] = s_dedup_aps[i];
    }
    s_scanning = false;
    s_scan_gen++;
    size_t final_cnt = s_scan_count;
    unlock_state();

    ESP_LOGI(TAG, "Scan done: %u raw AP(s), %u unique, showing %u",
             (unsigned)ap_num, (unsigned)dedup_count, (unsigned)final_cnt);
}

static void wifi_event_handler(void *arg,
                               esp_event_base_t event_base,
                               int32_t event_id,
                               void *event_data)
{
    (void)arg;

    if (event_base == WIFI_EVENT) {
        switch (event_id) {
        case WIFI_EVENT_STA_START: {
            bool auto_conn = false;
            lock_state();
            if (s_wifi_info.has_saved && s_wifi_info.ssid[0] != '\0') {
                s_wifi_info.state = APP_WIFI_CONNECTING;
                s_wifi_info.connected = false;
                strlcpy(s_wifi_info.ip_addr, "--", sizeof(s_wifi_info.ip_addr));
                s_wifi_info.rssi_dbm = 0;
                s_wifi_info.error_msg[0] = '\0';
                s_retry_count = 0;
                s_max_retries = WIFI_MAX_RETRIES;
                s_user_connect = false;
                publish_wifi_info_locked();
                auto_conn = true;
            }
            unlock_state();
            if (auto_conn) {
                ESP_LOGI(TAG, "Auto-connecting to saved Wi-Fi network...");
                esp_wifi_connect();
            }
            break;
        }

        case WIFI_EVENT_SCAN_DONE:
            handle_scan_done();
            break;

        case WIFI_EVENT_STA_CONNECTED:
            ESP_LOGI(TAG, "Associated with AP; waiting for DHCP IP...");
            break;

        case WIFI_EVENT_STA_DISCONNECTED: {
            wifi_event_sta_disconnected_t *disc = (wifi_event_sta_disconnected_t *)event_data;
            uint8_t reason = (disc != NULL) ? disc->reason : 0;

            bool do_pending_connect = false;
            bool do_pending_scan = false;
            bool do_retry = false;

            lock_state();
            if (s_expect_disconnect) {
                s_expect_disconnect = false;
                if (s_pending_connect) {
                    s_pending_connect = false;
                    do_pending_connect = true;
                    s_evt_cfg = s_target_cfg;
                } else if (s_pending_scan) {
                    s_pending_scan = false;
                    do_pending_scan = true;
                }
                unlock_state();
            } else {
                bool was_connecting = (s_wifi_info.state == APP_WIFI_CONNECTING);
                bool was_connected = (s_wifi_info.state == APP_WIFI_CONNECTED);
                if ((was_connecting || was_connected) && s_retry_count < s_max_retries) {
                    s_retry_count++;
                    s_wifi_info.state = APP_WIFI_CONNECTING;
                    s_wifi_info.connected = false;
                    strlcpy(s_wifi_info.ip_addr, "--", sizeof(s_wifi_info.ip_addr));
                    s_wifi_info.rssi_dbm = 0;
                    publish_wifi_info_locked();
                    do_retry = true;
                    unlock_state();
                    ESP_LOGW(TAG, "Wi-Fi disconnected (reason=%u), retry %u/%u",
                             (unsigned)reason, (unsigned)s_retry_count, (unsigned)s_max_retries);
                } else {
                    bool is_auth_err = is_auth_failure_reason(reason);
                    s_wifi_info.connected = false;
                    strlcpy(s_wifi_info.ip_addr, "--", sizeof(s_wifi_info.ip_addr));
                    s_wifi_info.rssi_dbm = 0;
                    s_wifi_info.has_saved = (s_saved_count > 0);
                    if (s_user_connect && is_auth_err) {
                        s_wifi_info.state = APP_WIFI_FAILED;
                        strlcpy(s_wifi_info.error_msg, reason_to_msg(reason),
                                sizeof(s_wifi_info.error_msg));
                        if (s_wifi_info.ssid[0] != '\0') {
                            strlcpy(s_auth_failed_ssid, s_wifi_info.ssid,
                                    sizeof(s_auth_failed_ssid));
                        }
                    } else if (s_user_connect && s_saved_count == 0) {
                        s_wifi_info.state = APP_WIFI_FAILED;
                        strlcpy(s_wifi_info.error_msg, reason_to_msg(reason),
                                sizeof(s_wifi_info.error_msg));
                    } else {
                        /* Router off / temporary loss: stay DISCONNECTED so tick() auto-reconnects */
                        s_wifi_info.state = APP_WIFI_DISCONNECTED;
                        s_wifi_info.error_msg[0] = '\0';
                        if (s_saved_count > 0) {
                            strlcpy(s_wifi_info.ssid, s_saved_nets[0].ssid,
                                    sizeof(s_wifi_info.ssid));
                        }
                    }
                    s_user_connect = false;
                    s_last_reconnect_us = esp_timer_get_time();
                    mark_connected_in_scan_locked(NULL, 0, false);
                    publish_wifi_info_locked();
                    if (s_pending_scan) {
                        s_pending_scan = false;
                        do_pending_scan = true;
                    }
                    unlock_state();
                    ESP_LOGW(TAG, "Wi-Fi disconnected (reason=%u: %s), will auto-reconnect=%s",
                             (unsigned)reason, reason_to_msg(reason),
                             (s_saved_count > 0 && !is_auth_err) ? "yes" : "no");
                }
            }

            if (do_pending_connect) {
                esp_err_t cerr = esp_wifi_set_config(WIFI_IF_STA, &s_evt_cfg);
                if (cerr == ESP_OK) {
                    cerr = esp_wifi_connect();
                }
                if (cerr != ESP_OK) {
                    ESP_LOGW(TAG, "Switch connect failed: %s", esp_err_to_name(cerr));
                    lock_state();
                    s_wifi_info.state = APP_WIFI_FAILED;
                    s_wifi_info.connected = false;
                    strlcpy(s_wifi_info.error_msg, "Unable to connect to router",
                            sizeof(s_wifi_info.error_msg));
                    publish_wifi_info_locked();
                    unlock_state();
                }
            } else if (do_retry) {
                esp_wifi_connect();
            } else if (do_pending_scan) {
                start_scan_internal();
            }
            break;
        }

        default:
            break;
        }
    } else if (event_base == IP_EVENT && event_id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *ev = (ip_event_got_ip_t *)event_data;
        memset(&s_evt_ap_info, 0, sizeof(s_evt_ap_info));
        bool have_ap = (esp_wifi_sta_get_ap_info(&s_evt_ap_info) == ESP_OK);

        lock_state();
        s_retry_count = 0;
        s_user_connect = false;
        s_auth_failed_ssid[0] = '\0';
        s_wifi_info.state = APP_WIFI_CONNECTED;
        s_wifi_info.connected = true;
        s_wifi_info.has_saved = true;
        s_wifi_info.error_msg[0] = '\0';
        snprintf(s_wifi_info.ip_addr, sizeof(s_wifi_info.ip_addr),
                 IPSTR, IP2STR(&ev->ip_info.ip));
        if (have_ap) {
            if (s_evt_ap_info.ssid[0] != '\0') {
                strlcpy(s_wifi_info.ssid, (const char *)s_evt_ap_info.ssid,
                        sizeof(s_wifi_info.ssid));
            }
            s_wifi_info.rssi_dbm = s_evt_ap_info.rssi;
        }
        if (s_wifi_info.ssid[0] != '\0') {
            strlcpy(s_nvs_pending_ssid, s_wifi_info.ssid, sizeof(s_nvs_pending_ssid));
            if (strcmp(s_last_attempt_ssid, s_wifi_info.ssid) == 0) {
                strlcpy(s_nvs_pending_pwd, s_last_attempt_pwd, sizeof(s_nvs_pending_pwd));
            } else {
                s_nvs_pending_pwd[0] = '\0';
            }
            s_nvs_save_pending = true;
        }
        mark_connected_in_scan_locked(s_wifi_info.ssid, s_wifi_info.rssi_dbm, true);
        publish_wifi_info_locked();
        int rssi_log = s_wifi_info.rssi_dbm;
        unlock_state();

        ESP_LOGI(TAG, "Connected to '%s' RSSI=%d dBm", s_wifi_info.ssid, rssi_log);
    }
}

esp_err_t wifi_manager_init(void)
{
    if (s_initialized) {
        return ESP_OK;
    }

    if (s_lock == NULL) {
        s_lock = xSemaphoreCreateMutex();
        if (s_lock == NULL) {
            return ESP_ERR_NO_MEM;
        }
    }

    esp_err_t err = esp_netif_init();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        return err;
    }

    err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        return err;
    }

    esp_netif_t *sta_netif = esp_netif_create_default_wifi_sta();
    if (sta_netif == NULL) {
        ESP_LOGE(TAG, "Failed to create default Wi-Fi STA netif");
        return ESP_FAIL;
    }

    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));

    ESP_ERROR_CHECK(esp_event_handler_instance_register(
        WIFI_EVENT, ESP_EVENT_ANY_ID, &wifi_event_handler, NULL, &s_wifi_inst));
    ESP_ERROR_CHECK(esp_event_handler_instance_register(
        IP_EVENT, IP_EVENT_STA_GOT_IP, &wifi_event_handler, NULL, &s_ip_inst));

    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_FLASH));
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));

    uint8_t mac[6] = {0};
    ESP_ERROR_CHECK(esp_wifi_get_mac(WIFI_IF_STA, mac));

    nvs_load_saved_nets();

    wifi_config_t saved_cfg;
    memset(&saved_cfg, 0, sizeof(saved_cfg));
    bool has_esp_saved = (esp_wifi_get_config(WIFI_IF_STA, &saved_cfg) == ESP_OK &&
                          saved_cfg.sta.ssid[0] != '\0');

    bool has_saved = false;
    char saved_ssid[33] = "";
    char saved_pwd[65] = "";

    lock_state();
    if (s_saved_count > 0 && s_saved_nets[0].ssid[0] != '\0') {
        has_saved = true;
        strlcpy(saved_ssid, s_saved_nets[0].ssid, sizeof(saved_ssid));
        strlcpy(saved_pwd, s_saved_nets[0].password, sizeof(saved_pwd));
    }
    unlock_state();

    if (!has_saved && has_esp_saved) {
        has_saved = true;
        strlcpy(saved_ssid, (const char *)saved_cfg.sta.ssid, sizeof(saved_ssid));
        strlcpy(saved_pwd, (const char *)saved_cfg.sta.password, sizeof(saved_pwd));
        nvs_save_net(saved_ssid, saved_pwd);
    } else if (has_saved) {
        fill_wifi_config(&saved_cfg, saved_ssid, saved_pwd);
        (void)esp_wifi_set_config(WIFI_IF_STA, &saved_cfg);
    }

    lock_state();
    memset(&s_wifi_info, 0, sizeof(s_wifi_info));
    s_wifi_info.state = APP_WIFI_DISCONNECTED;
    s_wifi_info.connected = false;
    s_wifi_info.has_saved = has_saved;
    strlcpy(s_wifi_info.ip_addr, "--", sizeof(s_wifi_info.ip_addr));
    snprintf(s_wifi_info.mac_addr, sizeof(s_wifi_info.mac_addr),
             "%02X:%02X:%02X:%02X:%02X:%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    if (has_saved) {
        strlcpy(s_wifi_info.ssid, saved_ssid, sizeof(s_wifi_info.ssid));
        strlcpy(s_last_attempt_ssid, saved_ssid, sizeof(s_last_attempt_ssid));
        strlcpy(s_last_attempt_pwd, saved_pwd, sizeof(s_last_attempt_pwd));
    }
    s_last_reconnect_us = esp_timer_get_time();
    publish_wifi_info_locked();
    unlock_state();

    ESP_ERROR_CHECK(esp_wifi_start());
    (void)esp_wifi_set_ps(WIFI_PS_NONE);
    /* Cap TX power at 14 dBm (56 * 0.25 dBm) to cut peak 5V USB surges causing backlight throbbing */
    (void)esp_wifi_set_max_tx_power(56);

    s_initialized = true;
    ESP_LOGI(TAG, "Wi-Fi STA ready (MAC=%02X:%02X:%02X:%02X:%02X:%02X, saved=%s)",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5],
             has_saved ? saved_ssid : "none");
    return ESP_OK;
}

esp_err_t wifi_manager_scan(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    bool defer = false;
    lock_state();
    if (s_scanning) {
        unlock_state();
        return ESP_OK;
    }
    if (s_wifi_info.state == APP_WIFI_CONNECTING) {
        s_pending_scan = true;
        s_expect_disconnect = true;
        s_wifi_info.state = APP_WIFI_DISCONNECTED;
        s_wifi_info.connected = false;
        s_wifi_info.error_msg[0] = '\0';
        publish_wifi_info_locked();
        defer = true;
    }
    s_scanning = true;
    s_scan_gen++;
    unlock_state();

    if (defer) {
        esp_err_t derr = esp_wifi_disconnect();
        if (derr == ESP_ERR_WIFI_NOT_CONNECT) {
            lock_state();
            s_pending_scan = false;
            s_expect_disconnect = false;
            unlock_state();
            return start_scan_internal();
        }
        return derr;
    }

    return start_scan_internal();
}

esp_err_t wifi_manager_connect(const char *ssid, const char *password)
{
    if (!s_initialized || ssid == NULL || ssid[0] == '\0') {
        return ESP_ERR_INVALID_ARG;
    }

    wifi_config_t cfg;
    fill_wifi_config(&cfg, ssid, password);

    bool stop_scan = false;
    bool need_disconnect = false;

    lock_state();
    if (s_scanning) {
        stop_scan = true;
        s_scanning = false;
        s_scan_gen++;
    }
    need_disconnect = (s_wifi_info.state == APP_WIFI_CONNECTED ||
                       s_wifi_info.state == APP_WIFI_CONNECTING);
    s_wifi_info.state = APP_WIFI_CONNECTING;
    s_wifi_info.connected = false;
    s_wifi_info.has_saved = (s_saved_count > 0);
    strlcpy(s_wifi_info.ssid, ssid, sizeof(s_wifi_info.ssid));
    strlcpy(s_last_attempt_ssid, ssid, sizeof(s_last_attempt_ssid));
    strlcpy(s_last_attempt_pwd, (password != NULL) ? password : "", sizeof(s_last_attempt_pwd));
    s_auth_failed_ssid[0] = '\0';
    strlcpy(s_wifi_info.ip_addr, "--", sizeof(s_wifi_info.ip_addr));
    s_wifi_info.rssi_dbm = 0;
    s_wifi_info.error_msg[0] = '\0';
    s_retry_count = 0;
    s_max_retries = WIFI_MAX_RETRIES;
    s_user_connect = true;
    s_pending_scan = false;
    mark_connected_in_scan_locked(NULL, 0, false);
    if (need_disconnect) {
        s_target_cfg = cfg;
        s_pending_connect = true;
        s_expect_disconnect = true;
    } else {
        s_pending_connect = false;
        s_expect_disconnect = false;
    }
    publish_wifi_info_locked();
    unlock_state();

    if (stop_scan) {
        (void)esp_wifi_scan_stop();
    }

    if (need_disconnect) {
        esp_err_t derr = esp_wifi_disconnect();
        if (derr == ESP_ERR_WIFI_NOT_CONNECT) {
            lock_state();
            s_pending_connect = false;
            s_expect_disconnect = false;
            unlock_state();
        } else {
            return derr;
        }
    }

    esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &cfg);
    if (err == ESP_OK) {
        err = esp_wifi_connect();
    }
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "esp_wifi_connect failed: %s", esp_err_to_name(err));
        lock_state();
        s_wifi_info.state = APP_WIFI_FAILED;
        s_wifi_info.connected = false;
        strlcpy(s_wifi_info.error_msg, "Unable to connect to router",
                sizeof(s_wifi_info.error_msg));
        publish_wifi_info_locked();
        unlock_state();
    }
    return err;
}

bool wifi_manager_is_saved_ssid(const char *ssid)
{
    if (ssid == NULL || ssid[0] == '\0') {
        return false;
    }
    bool found = false;
    lock_state();
    if (strcmp(s_auth_failed_ssid, ssid) != 0) {
        for (size_t i = 0; i < s_saved_count; i++) {
            if (strcmp(s_saved_nets[i].ssid, ssid) == 0) {
                found = true;
                break;
            }
        }
    }
    unlock_state();
    return found;
}

esp_err_t wifi_manager_connect_saved(const char *ssid)
{
    if (!s_initialized || ssid == NULL || ssid[0] == '\0') {
        return ESP_ERR_INVALID_ARG;
    }
    char pwd[65] = "";
    bool found = false;
    lock_state();
    for (size_t i = 0; i < s_saved_count; i++) {
        if (strcmp(s_saved_nets[i].ssid, ssid) == 0) {
            strlcpy(pwd, s_saved_nets[i].password, sizeof(pwd));
            found = true;
            break;
        }
    }
    unlock_state();
    if (!found) {
        return ESP_ERR_NOT_FOUND;
    }
    ESP_LOGI(TAG, "Reconnecting to saved Wi-Fi '%s' without re-entering password", ssid);
    return wifi_manager_connect(ssid, pwd);
}

esp_err_t wifi_manager_forget(void)
{
    if (!s_initialized) {
        return ESP_ERR_INVALID_STATE;
    }

    lock_state();
    s_expect_disconnect = true;
    s_pending_connect = false;
    s_pending_scan = false;
    s_retry_count = 0;
    s_user_connect = false;
    s_wifi_info.state = APP_WIFI_DISCONNECTED;
    s_wifi_info.connected = false;
    s_wifi_info.has_saved = false;
    s_wifi_info.ssid[0] = '\0';
    strlcpy(s_wifi_info.ip_addr, "--", sizeof(s_wifi_info.ip_addr));
    s_wifi_info.rssi_dbm = 0;
    s_wifi_info.error_msg[0] = '\0';
    mark_connected_in_scan_locked(NULL, 0, false);
    publish_wifi_info_locked();
    unlock_state();

    esp_err_t derr = esp_wifi_disconnect();
    if (derr == ESP_ERR_WIFI_NOT_CONNECT) {
        lock_state();
        s_expect_disconnect = false;
        unlock_state();
    }

    wifi_config_t empty_cfg;
    memset(&empty_cfg, 0, sizeof(empty_cfg));
    esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &empty_cfg);
    nvs_clear_saved_nets();
    ESP_LOGI(TAG, "Saved Wi-Fi credentials cleared");
    return err;
}

void wifi_manager_tick(void)
{
    if (!s_initialized) {
        return;
    }

    /* Flush deferred NVS credential save safely on main_task (off sys_evt stack) */
    bool do_save = false;
    char save_ssid[33] = "";
    char save_pwd[65] = "";
    lock_state();
    if (s_nvs_save_pending) {
        s_nvs_save_pending = false;
        strlcpy(save_ssid, s_nvs_pending_ssid, sizeof(save_ssid));
        strlcpy(save_pwd, s_nvs_pending_pwd, sizeof(save_pwd));
        do_save = (save_ssid[0] != '\0');
    }
    unlock_state();
    if (do_save) {
        if (save_pwd[0] == '\0') {
            wifi_config_t cur_cfg;
            memset(&cur_cfg, 0, sizeof(cur_cfg));
            if (esp_wifi_get_config(WIFI_IF_STA, &cur_cfg) == ESP_OK &&
                strcmp((const char *)cur_cfg.sta.ssid, save_ssid) == 0) {
                strlcpy(save_pwd, (const char *)cur_cfg.sta.password, sizeof(save_pwd));
            }
        }
        nvs_save_net(save_ssid, save_pwd);
    }

    int64_t now_us = esp_timer_get_time();

    /* Background auto-reconnect every 10s when disconnected after router outage */
    if ((now_us - s_last_reconnect_us) >= WIFI_RECONNECT_INTERVAL_US) {
        char target_ssid[33] = "";
        char target_pwd[65] = "";
        bool should_reconn = false;

        lock_state();
        if (s_wifi_info.state == APP_WIFI_DISCONNECTED &&
            s_saved_count > 0 &&
            s_saved_nets[0].ssid[0] != '\0' &&
            !s_scanning && !s_pending_scan && !s_pending_connect &&
            strcmp(s_auth_failed_ssid, s_saved_nets[0].ssid) != 0) {
            strlcpy(target_ssid, s_saved_nets[0].ssid, sizeof(target_ssid));
            strlcpy(target_pwd, s_saved_nets[0].password, sizeof(target_pwd));
            strlcpy(s_wifi_info.ssid, target_ssid, sizeof(s_wifi_info.ssid));
            strlcpy(s_last_attempt_ssid, target_ssid, sizeof(s_last_attempt_ssid));
            strlcpy(s_last_attempt_pwd, target_pwd, sizeof(s_last_attempt_pwd));
            s_wifi_info.state = APP_WIFI_CONNECTING;
            s_wifi_info.connected = false;
            s_wifi_info.has_saved = true;
            s_wifi_info.error_msg[0] = '\0';
            s_retry_count = 0;
            s_max_retries = 1;
            s_user_connect = false;
            s_last_reconnect_us = now_us;
            publish_wifi_info_locked();
            should_reconn = true;
        }
        unlock_state();

        if (should_reconn) {
            wifi_config_t cfg;
            fill_wifi_config(&cfg, target_ssid, target_pwd);
            ESP_LOGI(TAG, "Auto-reconnecting to saved router '%s'...", target_ssid);
            if (esp_wifi_set_config(WIFI_IF_STA, &cfg) == ESP_OK) {
                (void)esp_wifi_connect();
            }
            return;
        }
    }

    if ((now_us - s_last_rssi_poll_us) < WIFI_RSSI_POLL_US) {
        return;
    }
    s_last_rssi_poll_us = now_us;

    bool should_poll = false;
    lock_state();
    should_poll = (s_wifi_info.state == APP_WIFI_CONNECTED && !s_scanning);
    unlock_state();

    if (!should_poll) {
        return;
    }

    wifi_ap_record_t ap_info;
    if (esp_wifi_sta_get_ap_info(&ap_info) == ESP_OK) {
        lock_state();
        if (s_wifi_info.state == APP_WIFI_CONNECTED && s_wifi_info.rssi_dbm != ap_info.rssi) {
            s_wifi_info.rssi_dbm = ap_info.rssi;
            publish_wifi_info_locked();
        }
        unlock_state();
    }
}

uint32_t wifi_manager_get_state_gen(void)
{
    uint32_t gen = 0;
    lock_state();
    gen = s_state_gen;
    unlock_state();
    return gen;
}

size_t wifi_manager_get_scan_results(wifi_ap_entry_t *out_aps,
                                     size_t max_aps,
                                     bool *out_scanning,
                                     uint32_t *out_scan_gen)
{
    size_t count = 0;
    lock_state();
    if (out_scanning != NULL) {
        *out_scanning = s_scanning;
    }
    if (out_scan_gen != NULL) {
        *out_scan_gen = s_scan_gen;
    }
    if (out_aps != NULL && max_aps > 0) {
        count = (s_scan_count < max_aps) ? s_scan_count : max_aps;
        if (count > 0) {
            memcpy(out_aps, s_scan_aps, count * sizeof(wifi_ap_entry_t));
        }
    } else {
        count = s_scan_count;
    }
    unlock_state();
    return count;
}
