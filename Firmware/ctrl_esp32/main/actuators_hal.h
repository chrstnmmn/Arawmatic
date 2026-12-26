#ifndef ACTUATORS_HAL_H
#define ACTUATORS_HAL_H

#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t actuators_hal_init(void);
esp_err_t actuators_hal_all_off(void);
esp_err_t actuators_hal_apply(uint8_t actuator_bits, float max_thermal_c);
uint8_t   actuators_hal_get_state(void);

#ifdef __cplusplus
}
#endif

#endif /* ACTUATORS_HAL_H */
