#include "app_state.h"
#include "arawmatic_proto.h"
#include "bsp_lcd_7b.h"
#include "cloud_sync.h"
#include "demo_simulator.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"
#include "storage_spiffs.h"
#include "uart_master.h"
#include "ui_controller.h"
#include "ui_history.h" F
#include "ui_thermal.h"
#include "wifi_manager.h"

static const char *TAG = "arawmatic_hmi";

void app_main(void) {
  ESP_LOGI(TAG, "Arawmatic HMI (ESP32-S3-Touch-LCD-7B) booting (proto v%u)",
           ARAWMATIC_PROTO_VERSION);

  esp_err_t nvs_ret = nvs_flash_init();
  if (nvs_ret == ESP_ERR_NVS_NO_FREE_PAGES ||
      nvs_ret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
    ESP_ERROR_CHECK(nvs_flash_erase());
    nvs_ret = nvs_flash_init();
  }
  ESP_ERROR_CHECK(nvs_ret);

  ESP_ERROR_CHECK(app_state_init());
  ESP_ERROR_CHECK(wifi_manager_init());
  ESP_ERROR_CHECK(storage_spiffs_init());
  ESP_ERROR_CHECK(bsp_lcd_7b_init());
  ESP_ERROR_CHECK(ui_thermal_init());
  ESP_ERROR_CHECK(demo_simulator_init());
  ESP_ERROR_CHECK(ui_controller_init());

  if (bsp_lcd_7b_lock(0)) {
    ESP_ERROR_CHECK(ui_history_init());
    bsp_lcd_7b_unlock();
  }

  ESP_ERROR_CHECK(uart_master_init());
  ESP_ERROR_CHECK(cloud_sync_init());

  ESP_LOGI(TAG,
           "HMI Phase 2 ready (15 screens + Wi-Fi STA live, expander=%s, "
           "touch=%s, int_free=%u KB, dma_max=%u KB, psram_free=%u KB)",
           bsp_lcd_7b_is_expander_ok() ? "OK" : "ERR",
           bsp_lcd_7b_is_touch_ok() ? "OK" : "ERR",
           (unsigned)(heap_caps_get_free_size(MALLOC_CAP_INTERNAL |
                                              MALLOC_CAP_8BIT) /
                      1024U),
           (unsigned)(heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL |
                                                       MALLOC_CAP_DMA) /
                      1024U),
           (unsigned)(heap_caps_get_free_size(MALLOC_CAP_SPIRAM) / 1024U));

  while (1) {
    demo_simulator_tick();
    wifi_manager_tick();
    ui_controller_tick();
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}
