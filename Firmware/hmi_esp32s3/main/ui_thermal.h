#ifndef UI_THERMAL_H
#define UI_THERMAL_H

#include "esp_err.h"
#include "lvgl.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

#define UI_THERMAL_WIDTH   288U
#define UI_THERMAL_HEIGHT  216U

esp_err_t ui_thermal_init(void);
void      ui_thermal_update_frame(const float frame[ARAWMATIC_THERMAL_POINTS]);
void      ui_thermal_bind_to(lv_obj_t *img_obj);

#ifdef __cplusplus
}
#endif

#endif /* UI_THERMAL_H */
