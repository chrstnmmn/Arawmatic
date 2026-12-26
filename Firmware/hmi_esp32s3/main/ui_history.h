#ifndef UI_HISTORY_H
#define UI_HISTORY_H

#include <stdint.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

esp_err_t ui_history_init(void);
void      ui_history_select_batch(uint8_t batch_idx);
void      ui_history_select_tab(uint8_t tab_idx);
void      ui_history_refresh(void);

#ifdef __cplusplus
}
#endif

#endif /* UI_HISTORY_H */
