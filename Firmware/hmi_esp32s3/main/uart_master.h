#ifndef UART_MASTER_H
#define UART_MASTER_H

#include "esp_err.h"
#include "arawmatic_proto.h"

#ifdef __cplusplus
extern "C" {
#endif

#define UART_MASTER_TX_GPIO 43
#define UART_MASTER_RX_GPIO 44

esp_err_t uart_master_init(void);
esp_err_t uart_master_send_cmd(const arawmatic_cmd_t *cmd);

#ifdef __cplusplus
}
#endif

#endif /* UART_MASTER_H */
