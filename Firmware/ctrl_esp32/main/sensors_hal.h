#ifndef SENSORS_HAL_H
#define SENSORS_HAL_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    float    temp_c;
    float    humidity_rh;
    float    gas_res_ohm;
    float    thermal_min_c;
    float    thermal_avg_c;
    float    thermal_max_c;
    uint16_t fault_flags;
} sensors_snapshot_t;

esp_err_t sensors_hal_init(void);
esp_err_t sensors_hal_read(sensors_snapshot_t *out_snapshot);
esp_err_t sensors_hal_read_thermal_frame(float out_frame[ARAWMATIC_THERMAL_POINTS]);

#ifdef __cplusplus
}
#endif

#endif /* SENSORS_HAL_H */
