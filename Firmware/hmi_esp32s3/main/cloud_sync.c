#include "cloud_sync.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "app_state.h"
#include "demo_simulator.h"
#include "cJSON.h"
#include "esp_crt_bundle.h"
#include "esp_heap_caps.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "esp_websocket_client.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#if __has_include("cloud_secrets.h")
#include "cloud_secrets.h"
#endif

#ifndef ARAWMATIC_CLOUD_BASE_URL
#define ARAWMATIC_CLOUD_BASE_URL "https://arawmatic-app.digitalmavira.workers.dev"
#endif
#ifndef ARAWMATIC_DEVICE_API_KEY
#define ARAWMATIC_DEVICE_API_KEY ""
#endif
#ifndef ARAWMATIC_PAIRING_TOKEN
#define ARAWMATIC_PAIRING_TOKEN ""
#endif

static const char *TAG = "cloud_sync";

#define CLOUD_SYNC_WS_INTERVAL_MS   500U
#define CLOUD_SYNC_HTTP_INTERVAL_MS 3000U
#define CLOUD_SYNC_TIMEOUT_MS       8000
#define CLOUD_RESP_MAX_BYTES        1024
#define CLOUD_ALERT_QUEUE_MAX       4
#define CLOUD_CMD_QUEUE_MAX         4

typedef struct {
    cloud_alert_type_t type;
    float              value_c;
    char               detail[128];
} queued_alert_t;

static SemaphoreHandle_t          s_lock = NULL;
static TaskHandle_t               s_task = NULL;
static esp_websocket_client_handle_t s_ws = NULL;
static bool                       s_ws_started = false;
static bool                       s_ws_connected = false;

static bool                       s_has_synced = false;
static int64_t                    s_last_sync_us = 0;
static bool                       s_offline_sim = false;

static arawmatic_cmd_t            s_cmd_queue[CLOUD_CMD_QUEUE_MAX];
static char                       s_cmd_ids[CLOUD_CMD_QUEUE_MAX][48];
static uint8_t                    s_cmd_head = 0;
static uint8_t                    s_cmd_count = 0;
static char                       s_ack_cmd_id[48] = "";
static char                       s_last_rx_cmd_id[48] = "";

static queued_alert_t             s_alert_queue[CLOUD_ALERT_QUEUE_MAX];
static uint8_t                    s_alert_head = 0;
static uint8_t                    s_alert_count = 0;

static char                       s_resp_buf[CLOUD_RESP_MAX_BYTES];
static size_t                     s_resp_len = 0;
static char                       s_ws_rx_buf[CLOUD_RESP_MAX_BYTES];
static size_t                     s_ws_rx_len = 0;
#define CLOUD_THERMAL_JSON_MAX_BYTES   4800U
#define CLOUD_THERMAL_GRID_INTERVAL_US 1000000LL /* 1 Hz thermal grid stream (matches HMI) */

static char                       s_ws_uri[192];
static char                       s_ws_headers[160];
static float                     *s_cloud_thermal_frame = NULL;
static char                      *s_thermal_grid_json = NULL;
static int64_t                    s_last_grid_sent_us = 0;
static uint8_t                    s_last_grid_mode = 0xFFU;

static void handle_incoming_command_json(cJSON *cmd_obj)
{
    if (!cJSON_IsObject(cmd_obj)) {
        return;
    }
    cJSON *id_item = cJSON_GetObjectItem(cmd_obj, "id");
    cJSON *type_item = cJSON_GetObjectItem(cmd_obj, "cmd_type");
    if (!cJSON_IsString(id_item) || !cJSON_IsNumber(type_item)) {
        return;
    }
    cJSON *arg0_item = cJSON_GetObjectItem(cmd_obj, "arg0");
    cJSON *arg1_item = cJSON_GetObjectItem(cmd_obj, "arg1");

    arawmatic_cmd_t cmd;
    memset(&cmd, 0, sizeof(cmd));
    cmd.cmd_type = (uint8_t)type_item->valueint;
    cmd.arg0 = cJSON_IsNumber(arg0_item) ? (uint8_t)arg0_item->valueint : 0U;
    cmd.arg1 = cJSON_IsNumber(arg1_item) ? (uint16_t)arg1_item->valueint : 0U;

    bool should_ack_ws = false;
    char ack_id[48] = "";

    xSemaphoreTake(s_lock, portMAX_DELAY);
    if (strcmp(s_last_rx_cmd_id, id_item->valuestring) != 0) {
        strlcpy(s_last_rx_cmd_id, id_item->valuestring, sizeof(s_last_rx_cmd_id));
        if (!(cmd.cmd_type == (uint8_t)ARAWMATIC_CMD_DEMO_EVENT && cmd.arg0 == (uint8_t)ARAWMATIC_DEMO_ARG_OFFLINE)) {
            s_offline_sim = false;
        }
        uint8_t idx = (uint8_t)((s_cmd_head + s_cmd_count) % CLOUD_CMD_QUEUE_MAX);
        if (s_cmd_count == CLOUD_CMD_QUEUE_MAX) {
            s_cmd_head = (uint8_t)((s_cmd_head + 1U) % CLOUD_CMD_QUEUE_MAX);
        } else {
            s_cmd_count++;
        }
        s_cmd_queue[idx] = cmd;
        strlcpy(s_cmd_ids[idx], id_item->valuestring, sizeof(s_cmd_ids[idx]));
        strlcpy(s_ack_cmd_id, id_item->valuestring, sizeof(s_ack_cmd_id));
        strlcpy(ack_id, id_item->valuestring, sizeof(ack_id));
        should_ack_ws = (s_ws_connected && s_ws != NULL);
        ESP_LOGI(TAG, "Received remote command type=%d arg0=%d id=%s",
                 (int)cmd.cmd_type, (int)cmd.arg0, id_item->valuestring);
    }
    xSemaphoreGive(s_lock);

    if (should_ack_ws && esp_websocket_client_is_connected(s_ws)) {
        char ack_json[96];
        snprintf(ack_json, sizeof(ack_json), "{\"type\":\"ack\",\"id\":\"%s\"}", ack_id);
        (void)esp_websocket_client_send_text(s_ws, ack_json, (int)strlen(ack_json), pdMS_TO_TICKS(1000));
    }
}

static void handle_ws_text_frame(const char *json)
{
    if (json == NULL || strcmp(json, "pong") == 0) {
        return;
    }
    cJSON *parsed = cJSON_Parse(json);
    if (parsed == NULL) {
        return;
    }
    cJSON *type_item = cJSON_GetObjectItem(parsed, "type");
    if (cJSON_IsString(type_item) && strcmp(type_item->valuestring, "command") == 0) {
        cJSON *cmd_obj = cJSON_GetObjectItem(parsed, "command");
        handle_incoming_command_json(cmd_obj);
    }
    cJSON_Delete(parsed);
}

static void websocket_event_handler(void *handler_args, esp_event_base_t base,
                                    int32_t event_id, void *event_data)
{
    (void)handler_args;
    (void)base;
    esp_websocket_event_data_t *data = (esp_websocket_event_data_t *)event_data;

    switch (event_id) {
    case WEBSOCKET_EVENT_CONNECTED:
        ESP_LOGI(TAG, "WebSocket connected (real-time sync active)");
        xSemaphoreTake(s_lock, portMAX_DELAY);
        s_ws_connected = true;
        s_ws_rx_len = 0;
        s_ws_rx_buf[0] = '\0';
        xSemaphoreGive(s_lock);
        cloud_sync_notify_state_changed();
        break;

    case WEBSOCKET_EVENT_DISCONNECTED:
        ESP_LOGW(TAG, "WebSocket disconnected — HTTP fallback active until reconnect");
        xSemaphoreTake(s_lock, portMAX_DELAY);
        s_ws_connected = false;
        s_ws_rx_len = 0;
        s_ws_rx_buf[0] = '\0';
        xSemaphoreGive(s_lock);
        break;

    case WEBSOCKET_EVENT_ERROR:
        ESP_LOGW(TAG, "WebSocket error event");
        break;

    case WEBSOCKET_EVENT_DATA:
        if (data == NULL || data->data_ptr == NULL || data->data_len <= 0) {
            break;
        }
        /* Text frames (opcode 0x01) or continuation frames (opcode 0x00) */
        if (data->op_code == 0x01 || data->op_code == 0x00) {
            if (data->payload_offset == 0) {
                s_ws_rx_len = 0;
                s_ws_rx_buf[0] = '\0';
            }
            size_t avail = sizeof(s_ws_rx_buf) - 1U - s_ws_rx_len;
            size_t copy_len = (size_t)data->data_len < avail ? (size_t)data->data_len : avail;
            if (copy_len > 0) {
                memcpy(s_ws_rx_buf + s_ws_rx_len, data->data_ptr, copy_len);
                s_ws_rx_len += copy_len;
                s_ws_rx_buf[s_ws_rx_len] = '\0';
            }
            if ((data->payload_offset + data->data_len) >= data->payload_len && s_ws_rx_len > 0) {
                handle_ws_text_frame(s_ws_rx_buf);
                s_ws_rx_len = 0;
                s_ws_rx_buf[0] = '\0';
            }
        }
        break;

    default:
        break;
    }
}

static void build_ws_uri(char *out_uri, size_t out_size)
{
    const char *base = ARAWMATIC_CLOUD_BASE_URL;
    if (strncmp(base, "https://", 8) == 0) {
        snprintf(out_uri, out_size, "wss://%s/api/ws/device", base + 8);
    } else if (strncmp(base, "http://", 7) == 0) {
        snprintf(out_uri, out_size, "ws://%s/api/ws/device", base + 7);
    } else {
        snprintf(out_uri, out_size, "wss://%s/api/ws/device", base);
    }
}

static void ensure_ws_started(bool wifi_connected)
{
    if (!wifi_connected) {
        if (s_ws != NULL && s_ws_started) {
            (void)esp_websocket_client_stop(s_ws);
            s_ws_started = false;
            xSemaphoreTake(s_lock, portMAX_DELAY);
            s_ws_connected = false;
            xSemaphoreGive(s_lock);
        }
        return;
    }

    if (s_ws == NULL) {
        build_ws_uri(s_ws_uri, sizeof(s_ws_uri));
        snprintf(s_ws_headers, sizeof(s_ws_headers),
                 "X-Device-Key: %s\r\n", ARAWMATIC_DEVICE_API_KEY);

        esp_websocket_client_config_t ws_cfg = {
            .uri = s_ws_uri,
            .headers = s_ws_headers,
            .crt_bundle_attach = esp_crt_bundle_attach,
            .reconnect_timeout_ms = 5000,
            .network_timeout_ms = 10000,
            .ping_interval_sec = 25,
            .task_stack = 6144,
            .buffer_size = 2048,
        };
        s_ws = esp_websocket_client_init(&ws_cfg);
        if (s_ws == NULL) {
            ESP_LOGE(TAG, "esp_websocket_client_init failed");
            return;
        }
        (void)esp_websocket_register_events(
            s_ws, WEBSOCKET_EVENT_ANY, websocket_event_handler, NULL);
    }

    if (!s_ws_started) {
        esp_err_t err = esp_websocket_client_start(s_ws);
        if (err == ESP_OK) {
            s_ws_started = true;
            ESP_LOGI(TAG, "Starting WebSocket -> %s", s_ws_uri);
        } else {
            ESP_LOGW(TAG, "esp_websocket_client_start failed: %s", esp_err_to_name(err));
        }
    }
}

static esp_err_t http_event_handler(esp_http_client_event_t *evt)
{
    if (evt->event_id == HTTP_EVENT_ON_DATA && evt->data != NULL && evt->data_len > 0) {
        size_t avail = sizeof(s_resp_buf) - 1U - s_resp_len;
        size_t copy_len = (size_t)evt->data_len < avail ? (size_t)evt->data_len : avail;
        if (copy_len > 0) {
            memcpy(s_resp_buf + s_resp_len, evt->data, copy_len);
            s_resp_len += copy_len;
            s_resp_buf[s_resp_len] = '\0';
        }
    }
    return ESP_OK;
}

static int perform_post_json(const char *path, const char *json_body, char *out_resp, size_t out_size)
{
    if (ARAWMATIC_DEVICE_API_KEY[0] == '\0') {
        return -1;
    }

    char url[192];
    snprintf(url, sizeof(url), "%s%s", ARAWMATIC_CLOUD_BASE_URL, path);

    s_resp_len = 0;
    s_resp_buf[0] = '\0';

    esp_http_client_config_t cfg = {
        .url = url,
        .method = HTTP_METHOD_POST,
        .timeout_ms = CLOUD_SYNC_TIMEOUT_MS,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .event_handler = http_event_handler,
        .buffer_size = 1024,
        .buffer_size_tx = 1024,
    };

    esp_http_client_handle_t client = esp_http_client_init(&cfg);
    if (client == NULL) {
        return -1;
    }

    (void)esp_http_client_set_header(client, "Content-Type", "application/json");
    (void)esp_http_client_set_header(client, "X-Device-Key", ARAWMATIC_DEVICE_API_KEY);
    (void)esp_http_client_set_post_field(client, json_body, (int)strlen(json_body));

    esp_err_t err = esp_http_client_perform(client);
    int status = -1;
    if (err == ESP_OK) {
        status = esp_http_client_get_status_code(client);
        if (out_resp != NULL && out_size > 0) {
            strlcpy(out_resp, s_resp_buf, out_size);
        }
    } else {
        ESP_LOGW(TAG, "HTTPS POST %s failed: %s", path, esp_err_to_name(err));
    }

    esp_http_client_cleanup(client);
    return status;
}

static bool is_thermal_active_mode(uint8_t mode)
{
    return mode == (uint8_t)ARAWMATIC_MODE_SUN_BAKING ||
           mode == (uint8_t)ARAWMATIC_MODE_CLOUD_REST ||
           mode == (uint8_t)ARAWMATIC_MODE_AERATION ||
           mode == (uint8_t)ARAWMATIC_MODE_MANUAL_COOLDOWN;
}

static bool format_thermal_grid_json(char *out, size_t out_size)
{
    if (out == NULL || out_size < 4U || s_cloud_thermal_frame == NULL) {
        return false;
    }
    demo_simulator_get_thermal_frame(s_cloud_thermal_frame);
    size_t pos = 0;
    out[pos++] = '[';
    for (uint32_t i = 0; i < ARAWMATIC_THERMAL_POINTS; i++) {
        int n = snprintf(out + pos, out_size - pos,
                         (i == 0U) ? "%.1f" : ",%.1f",
                         (double)s_cloud_thermal_frame[i]);
        if (n < 0 || (size_t)n >= (out_size - pos - 2U)) {
            return false;
        }
        pos += (size_t)n;
    }
    out[pos++] = ']';
    out[pos] = '\0';
    return true;
}

static char *build_telemetry_json(const app_state_t *st, const char *ack_id, bool include_ws_type)
{
    const arawmatic_telemetry_t *tel = &st->telemetry;
    cJSON *root = cJSON_CreateObject();
    if (root == NULL) {
        return NULL;
    }
    if (include_ws_type) {
        cJSON_AddStringToObject(root, "type", "telemetry");
    }
    cJSON_AddNumberToObject(root, "mode", (int)tel->mode);
    cJSON_AddNumberToObject(root, "actuator_bits", (int)tel->actuator_bits);
    cJSON_AddNumberToObject(root, "fault_flags", (int)tel->fault_flags);
    cJSON_AddNumberToObject(root, "batch_id", (int)(tel->batch_id > 0 ? tel->batch_id : 5));
    cJSON_AddNumberToObject(root, "resting_cycles", (int)tel->resting_cycles);
    cJSON_AddNumberToObject(root, "elapsed_sec", (double)tel->elapsed_sec);
    cJSON_AddNumberToObject(root, "remaining_sec", (double)tel->remaining_sec);
    cJSON_AddNumberToObject(root, "temp_c", tel->temp_c);
    cJSON_AddNumberToObject(root, "humidity_rh", tel->humidity_rh);
    cJSON_AddNumberToObject(root, "gas_res_ohm", tel->gas_res_ohm);
    cJSON_AddNumberToObject(root, "moisture_pct", tel->moisture_pct);
    cJSON_AddNumberToObject(root, "thermal_min_c", tel->thermal_min_c);
    cJSON_AddNumberToObject(root, "thermal_avg_c", tel->thermal_avg_c);
    cJSON_AddNumberToObject(root, "thermal_max_c", tel->thermal_max_c);
    if (include_ws_type && is_thermal_active_mode(tel->mode) && s_thermal_grid_json != NULL) {
        int64_t now_us = esp_timer_get_time();
        if (tel->mode != s_last_grid_mode ||
            (now_us - s_last_grid_sent_us) >= CLOUD_THERMAL_GRID_INTERVAL_US) {
            if (format_thermal_grid_json(s_thermal_grid_json, CLOUD_THERMAL_JSON_MAX_BYTES)) {
                cJSON_AddRawToObject(root, "thermal_grid", s_thermal_grid_json);
                s_last_grid_sent_us = now_us;
                s_last_grid_mode = tel->mode;
            }
        }
    } else if (!is_thermal_active_mode(tel->mode)) {
        s_last_grid_mode = tel->mode;
    }
    cJSON_AddNumberToObject(root, "preflight_mask", (int)st->preflight_mask);
    cJSON_AddNumberToObject(root, "is_demo", st->settings.demo_mode ? 1 : 0);
    if (ack_id != NULL && ack_id[0] != '\0') {
        cJSON_AddStringToObject(root, "ack_command_id", ack_id);
    }

    char *body = cJSON_PrintUnformatted(root);
    cJSON_Delete(root);
    return body;
}

static void flush_queued_alerts(bool use_ws)
{
    for (;;) {
        queued_alert_t item;
        bool have = false;
        xSemaphoreTake(s_lock, portMAX_DELAY);
        if (s_alert_count > 0) {
            item = s_alert_queue[s_alert_head];
            s_alert_head = (uint8_t)((s_alert_head + 1U) % CLOUD_ALERT_QUEUE_MAX);
            s_alert_count--;
            have = true;
        }
        xSemaphoreGive(s_lock);
        if (!have) {
            break;
        }

        cJSON *root = cJSON_CreateObject();
        if (root == NULL) {
            break;
        }
        if (use_ws) {
            cJSON_AddStringToObject(root, "type", "alert");
        }
        cJSON_AddNumberToObject(root, "alert_type", (int)item.type);
        if (item.value_c > 0.1f) {
            cJSON_AddNumberToObject(root, "value_c", item.value_c);
        }
        if (item.detail[0] != '\0') {
            cJSON_AddStringToObject(root, "detail", item.detail);
        }
        char *body = cJSON_PrintUnformatted(root);
        cJSON_Delete(root);
        if (body != NULL) {
            if (use_ws && s_ws != NULL && esp_websocket_client_is_connected(s_ws)) {
                int sent = esp_websocket_client_send_text(s_ws, body, (int)strlen(body), pdMS_TO_TICKS(2000));
                ESP_LOGI(TAG, "Alert WS type=%d bytes=%d", (int)item.type, sent);
            } else {
                int status = perform_post_json("/api/alert", body, NULL, 0);
                ESP_LOGI(TAG, "Alert POST type=%d status=%d", (int)item.type, status);
            }
            cJSON_free(body);
        }
    }
}

static void sync_telemetry_once(void)
{
    app_state_t st;
    app_state_get(&st);
    ensure_ws_started(st.wifi_connected);
    if (!st.wifi_connected) {
        return;
    }

    char ack_id[48] = "";
    bool ws_ready = false;
    bool offline_sim = false;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    offline_sim = s_offline_sim;
    if (s_ack_cmd_id[0] != '\0') {
        strlcpy(ack_id, s_ack_cmd_id, sizeof(ack_id));
    }
    ws_ready = s_ws_connected && s_ws != NULL && esp_websocket_client_is_connected(s_ws);
    xSemaphoreGive(s_lock);

    if (offline_sim) {
        return;
    }

    if (ws_ready) {
        char *ws_body = build_telemetry_json(&st, ack_id, true);
        if (ws_body != NULL) {
            int sent = esp_websocket_client_send_text(s_ws, ws_body, (int)strlen(ws_body), pdMS_TO_TICKS(2000));
            cJSON_free(ws_body);
            if (sent >= 0) {
                xSemaphoreTake(s_lock, portMAX_DELAY);
                s_has_synced = true;
                s_last_sync_us = esp_timer_get_time();
                if (ack_id[0] != '\0' && strcmp(s_ack_cmd_id, ack_id) == 0) {
                    s_ack_cmd_id[0] = '\0';
                }
                xSemaphoreGive(s_lock);
                flush_queued_alerts(true);
                return;
            }
        }
    }

    /* Automatic HTTPS fallback when WebSocket is disconnected */
    char *body = build_telemetry_json(&st, ack_id, false);
    if (body == NULL) {
        return;
    }

    char resp[CLOUD_RESP_MAX_BYTES] = "";
    int status = perform_post_json("/api/telemetry", body, resp, sizeof(resp));
    cJSON_free(body);

    if (status == 200) {
        xSemaphoreTake(s_lock, portMAX_DELAY);
        s_has_synced = true;
        s_last_sync_us = esp_timer_get_time();
        if (ack_id[0] != '\0' && strcmp(s_ack_cmd_id, ack_id) == 0) {
            s_ack_cmd_id[0] = '\0';
        }
        xSemaphoreGive(s_lock);

        cJSON *parsed = cJSON_Parse(resp);
        if (parsed != NULL) {
            cJSON *cmd_obj = cJSON_GetObjectItem(parsed, "command");
            handle_incoming_command_json(cmd_obj);
            cJSON_Delete(parsed);
        }
    } else if (status > 0) {
        ESP_LOGW(TAG, "Telemetry POST returned HTTP %d", status);
    }

    flush_queued_alerts(false);
}

static void cloud_sync_task(void *arg)
{
    (void)arg;
    vTaskDelay(pdMS_TO_TICKS(1500));

    for (;;) {
        sync_telemetry_once();
        bool ws_conn = false;
        xSemaphoreTake(s_lock, portMAX_DELAY);
        ws_conn = s_ws_connected;
        xSemaphoreGive(s_lock);
        uint32_t interval_ms = ws_conn ? CLOUD_SYNC_WS_INTERVAL_MS : CLOUD_SYNC_HTTP_INTERVAL_MS;
        (void)ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(interval_ms));
    }
}

esp_err_t cloud_sync_init(void)
{
    if (s_lock == NULL) {
        s_lock = xSemaphoreCreateMutex();
        if (s_lock == NULL) {
            return ESP_ERR_NO_MEM;
        }
    }

    if (ARAWMATIC_DEVICE_API_KEY[0] == '\0') {
        ESP_LOGW(TAG, "cloud_secrets.h missing or empty — cloud sync disabled");
        return ESP_OK;
    }

    if (s_cloud_thermal_frame == NULL) {
        s_cloud_thermal_frame = heap_caps_malloc(
            ARAWMATIC_THERMAL_POINTS * sizeof(float),
            MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (s_cloud_thermal_frame == NULL) {
            s_cloud_thermal_frame = malloc(ARAWMATIC_THERMAL_POINTS * sizeof(float));
        }
    }
    if (s_thermal_grid_json == NULL) {
        s_thermal_grid_json = heap_caps_malloc(
            CLOUD_THERMAL_JSON_MAX_BYTES,
            MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (s_thermal_grid_json == NULL) {
            s_thermal_grid_json = malloc(CLOUD_THERMAL_JSON_MAX_BYTES);
        }
    }

    if (s_task == NULL) {
        BaseType_t ok = xTaskCreatePinnedToCore(
            cloud_sync_task, "cloud_sync", 6144, NULL, 4, &s_task, 0);
        if (ok != pdPASS) {
            ESP_LOGE(TAG, "Failed to create cloud_sync task");
            return ESP_FAIL;
        }
    }

    ESP_LOGI(TAG, "Live WebSocket + HTTPS cloud sync ready (%s)", ARAWMATIC_CLOUD_BASE_URL);
    return ESP_OK;
}

esp_err_t cloud_sync_publish_telemetry(const arawmatic_telemetry_t *telemetry)
{
    (void)telemetry;
    cloud_sync_notify_state_changed();
    return ESP_OK;
}

esp_err_t cloud_sync_send_alert(cloud_alert_type_t alert, const char *message)
{
    if (s_lock == NULL || alert == CLOUD_ALERT_NONE) {
        return ESP_OK;
    }
    app_state_t st;
    app_state_get(&st);

    xSemaphoreTake(s_lock, portMAX_DELAY);
    uint8_t idx = (uint8_t)((s_alert_head + s_alert_count) % CLOUD_ALERT_QUEUE_MAX);
    if (s_alert_count == CLOUD_ALERT_QUEUE_MAX) {
        s_alert_head = (uint8_t)((s_alert_head + 1U) % CLOUD_ALERT_QUEUE_MAX);
    } else {
        s_alert_count++;
    }
    s_alert_queue[idx].type = alert;
    s_alert_queue[idx].value_c = (alert == CLOUD_ALERT_HOTSPOT) ? st.telemetry.thermal_max_c : 0.0f;
    strlcpy(s_alert_queue[idx].detail, message ? message : "", sizeof(s_alert_queue[idx].detail));
    xSemaphoreGive(s_lock);

    cloud_sync_notify_state_changed();
    return ESP_OK;
}

esp_err_t cloud_sync_poll_command(arawmatic_cmd_t *out_cmd)
{
    if (s_lock == NULL || out_cmd == NULL) {
        return ESP_ERR_NOT_FOUND;
    }
    esp_err_t ret = ESP_ERR_NOT_FOUND;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    if (s_cmd_count > 0) {
        *out_cmd = s_cmd_queue[s_cmd_head];
        s_cmd_head = (uint8_t)((s_cmd_head + 1U) % CLOUD_CMD_QUEUE_MAX);
        s_cmd_count--;
        ret = ESP_OK;
    }
    xSemaphoreGive(s_lock);
    return ret;
}

void cloud_sync_get_status(bool *out_synced, uint32_t *out_age_sec)
{
    if (s_lock == NULL) {
        if (out_synced) *out_synced = false;
        if (out_age_sec) *out_age_sec = 0;
        return;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    bool synced = s_has_synced;
    int64_t last_us = s_last_sync_us;
    xSemaphoreGive(s_lock);

    if (out_synced) *out_synced = synced;
    if (out_age_sec) {
        int64_t diff_us = esp_timer_get_time() - last_us;
        *out_age_sec = (synced && diff_us > 0) ? (uint32_t)(diff_us / 1000000LL) : 0U;
    }
}

void cloud_sync_notify_state_changed(void)
{
    if (s_task != NULL) {
        xTaskNotifyGive(s_task);
    }
}

void cloud_sync_set_offline_sim(bool paused)
{
    if (s_lock == NULL) {
        return;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    s_offline_sim = paused;
    xSemaphoreGive(s_lock);
}

bool cloud_sync_is_offline_sim(void)
{
    if (s_lock == NULL) {
        return false;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    bool paused = s_offline_sim;
    xSemaphoreGive(s_lock);
    return paused;
}

const char *cloud_sync_get_base_url(void)
{
    return ARAWMATIC_CLOUD_BASE_URL;
}

const char *cloud_sync_get_pairing_token(void)
{
    return ARAWMATIC_PAIRING_TOKEN;
}
