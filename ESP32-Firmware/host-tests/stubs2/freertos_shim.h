#pragma once
#include <stdint.h>
typedef void* SemaphoreHandle_t; typedef uint32_t TickType_t;
#define pdTRUE 1
#define pdMS_TO_TICKS(x) (x)
inline SemaphoreHandle_t xSemaphoreCreateMutex() { return (void*)1; }
inline int xSemaphoreTake(SemaphoreHandle_t, TickType_t) { return 1; }
inline int xSemaphoreGive(SemaphoreHandle_t) { return 1; }
inline int xTaskCreatePinnedToCore(void(*)(void*), const char*, uint32_t, void*, int, void*, int) { return 1; }   // netTask is NOT started in the host test
inline void vTaskDelay(TickType_t) {}
