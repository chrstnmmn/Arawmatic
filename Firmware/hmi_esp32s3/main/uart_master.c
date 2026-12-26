#include "uart_master.h"

#include "esp_log.h"

static const char *TAG = "uart_master";

esp_err_t uart_master_init(void)
{
    /* TODO(Phase 3): Configure UART on GPIO43/44 at 115200 bps and start RX/TX task. */
    ESP_LOGI(TAG, "UART master stub ready (baud=%u, TX=GPIO%d, RX=GPIO%d)",
             ARAWMATIC_UART_BAUD_RATE, UART_MASTER_TX_GPIO, UART_MASTER_RX_GPIO);
    return ESP_OK;
}

esp_err_t uart_master_send_cmd(const arawmatic_cmd_t *cmd)
{
    (void)cmd;
    return ESP_OK;
}
