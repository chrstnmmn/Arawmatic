#ifndef STORAGE_SPIFFS_H
#define STORAGE_SPIFFS_H

#include <stddef.h>
#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t storage_spiffs_init(void);
esp_err_t storage_spiffs_save_checkpoint(const arawmatic_telemetry_t *state);
esp_err_t storage_spiffs_load_checkpoint(arawmatic_telemetry_t *out_state);
esp_err_t storage_spiffs_get_usage(size_t *total_bytes, size_t *used_bytes);

#ifdef __cplusplus
}
#endif

#endif /* STORAGE_SPIFFS_H */
