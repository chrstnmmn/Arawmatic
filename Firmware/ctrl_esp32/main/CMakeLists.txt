idf_component_register(
    SRCS
        "main.c"
        "uart_slave.c"
        "dryer_fsm.c"
        "sensors_hal.c"
        "actuators_hal.c"
    INCLUDE_DIRS "."
    REQUIRES driver arawmatic_proto
)
