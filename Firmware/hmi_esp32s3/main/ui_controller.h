#ifndef UI_CONTROLLER_H
#define UI_CONTROLLER_H

#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t ui_controller_init(void);
void      ui_controller_tick(void);

#ifdef __cplusplus
}
#endif

#endif /* UI_CONTROLLER_H */
