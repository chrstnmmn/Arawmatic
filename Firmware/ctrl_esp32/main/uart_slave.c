#include "uart_slave.h"

#include "arawmatic_proto.h"
#include "driver/uart.h"
#include "esp_log.h"
#include "sdkconfig.h"

static const char *TAG = "uart_slave";

esp_err_t uart_slave_init(void)
{
    /* TODO(Phase 3): Configure UART2 with CONFIG_ARAWMATIC_UART_TX_GPIO / RX_GPIO at 115200 bps
     * and start framed RX/TX task using arawmatic_frame_hdr_t + arawmatic_crc16().
     */
    ESP_LOGI(TAG, "UART slave stub ready (baud=%u, TX=GPIO%d, RX=GPIO%d)",
             ARAWMATIC_UART_BAUD_RATE,
             CONFIG_ARAWMATIC_UART_TX_GPIO,
             CONFIG_ARAWMATIC_UART_RX_GPIO);
    return ESP_OK;
}
