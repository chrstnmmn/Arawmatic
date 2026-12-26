#ifndef DRYER_FSM_H
#define DRYER_FSM_H

#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t dryer_fsm_init(void);
void      dryer_fsm_tick(void);
esp_err_t dryer_fsm_handle_cmd(const arawmatic_cmd_t *cmd);
void      dryer_fsm_get_telemetry(arawmatic_telemetry_t *out_telemetry);

#ifdef __cplusplus
}
#endif

#endif /* DRYER_FSM_H */
