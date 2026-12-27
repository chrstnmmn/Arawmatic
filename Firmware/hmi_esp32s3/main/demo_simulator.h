#ifndef DEMO_SIMULATOR_H
#define DEMO_SIMULATOR_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t demo_simulator_init(void);
void      demo_simulator_set_enabled(bool enabled);
bool      demo_simulator_is_enabled(void);
void      demo_simulator_set_mode(arawmatic_mode_t mode);
void      demo_simulator_set_preflight_progress(uint8_t done_count);
void      demo_simulator_trigger_hotspot(void);
void      demo_simulator_get_thermal_frame(float out_frame[ARAWMATIC_THERMAL_POINTS]);
void      demo_simulator_tick(void);

#ifdef __cplusplus
}
#endif

#endif /* DEMO_SIMULATOR_H */
