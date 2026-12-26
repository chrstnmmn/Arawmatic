#ifndef CLOUD_SYNC_H
#define CLOUD_SYNC_H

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

/* Transport-agnostic cloud boundary: swap in Custom PWA (WebSocket/REST) or Blynk later. */
esp_err_t cloud_sync_init(void);
esp_err_t cloud_sync_publish_telemetry(const arawmatic_telemetry_t *telemetry);
esp_err_t cloud_sync_send_alert(cloud_alert_type_t alert, const char *message);
esp_err_t cloud_sync_poll_command(arawmatic_cmd_t *out_cmd);

#ifdef __cplusplus
}
#endif

#endif /* CLOUD_SYNC_H */
