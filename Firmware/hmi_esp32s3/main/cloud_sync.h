#ifndef CLOUD_SYNC_H
#define CLOUD_SYNC_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    CLOUD_ALERT_NONE = 0,
    CLOUD_ALERT_HOTSPOT,
    CLOUD_ALERT_FAULT,
    CLOUD_ALERT_BATCH_COMPLETE
} cloud_alert_type_t;

/* Cloud boundary for the Arawmatic Mobile PWA (Cloudflare Workers REST API). */
esp_err_t   cloud_sync_init(void);
esp_err_t   cloud_sync_publish_telemetry(const arawmatic_telemetry_t *telemetry);
esp_err_t   cloud_sync_send_alert(cloud_alert_type_t alert, const char *message);
esp_err_t   cloud_sync_poll_command(arawmatic_cmd_t *out_cmd);
void        cloud_sync_get_status(bool *out_synced, uint32_t *out_age_sec);
void        cloud_sync_notify_state_changed(void);
void        cloud_sync_set_offline_sim(bool paused);
bool        cloud_sync_is_offline_sim(void);
const char *cloud_sync_get_base_url(void);
const char *cloud_sync_get_pairing_token(void);

#ifdef __cplusplus
}
#endif

#endif /* CLOUD_SYNC_H */
