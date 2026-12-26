get_filename_component(UI_DIR "${CMAKE_CURRENT_LIST_DIR}/../../../../EEZ_Studio_UI/arawmatic_ui/src/ui" ABSOLUTE)

if(NOT EXISTS "${UI_DIR}/ui.h")
    message(FATAL_ERROR "EEZ Studio UI export not found at: ${UI_DIR}")
endif()

file(GLOB UI_SRCS "${UI_DIR}/*.c")

idf_component_register(
    SRCS ${UI_SRCS}
    INCLUDE_DIRS "${UI_DIR}"
    REQUIRES lvgl
)
