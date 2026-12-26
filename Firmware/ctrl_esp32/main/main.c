#include "actuators_hal.h"
#include "arawmatic_proto.h"
#include "dryer_fsm.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sensors_hal.h"
#include "uart_slave.h"

static const char *TAG = "arawmatic_ctrl";

void app_main(void)
{
    ESP_LOGI(TAG, "Arawmatic Control Board (ESP32-WROOM-32) booting (proto v%u)",
             ARAWMATIC_PROTO_VERSION);

    /* Safety first: keep all actuators OFF before initializing anything else. */
    ESP_ERROR_CHECK(actuators_hal_init());
    ESP_ERROR_CHECK(sensors_hal_init());
    ESP_ERROR_CHECK(dryer_fsm_init());
    ESP_ERROR_CHECK(uart_slave_init());

    ESP_LOGI(TAG, "Control board ready");

    while (1) {
        dryer_fsm_tick();
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
