#ifndef EEZ_LVGL_UI_SCREENS_H
#define EEZ_LVGL_UI_SCREENS_H

#include <lvgl.h>

#ifdef __cplusplus
extern "C" {
#endif

// Screens

enum ScreensEnum {
    _SCREEN_ID_FIRST = 1,
    SCREEN_ID_P2_01_HOME = 1,
    SCREEN_ID_P2_02_PREFLIGHT = 2,
    SCREEN_ID_P2_03_SUN_BAKING = 3,
    SCREEN_ID_P2_04_CLOUD_REST = 4,
    SCREEN_ID_P2_05_AERATION = 5,
    SCREEN_ID_P2_06_COMPLETE = 6,
    SCREEN_ID_P2_07_RECOVERY = 7,
    SCREEN_ID_P2_08_FAULT = 8,
    SCREEN_ID_P2_09_STOP_MODAL = 9,
    SCREEN_ID_P2_09B_COOLDOWN = 10,
    SCREEN_ID_P2_10_HISTORY = 11,
    SCREEN_ID_P2_11_SETTINGS = 12,
    SCREEN_ID_P2_12_WIFI_SETUP = 13,
    SCREEN_ID_P2_12B_WIFI_PASSWORD = 14,
    SCREEN_ID_P2_12C_PAIR_QR = 15,
    _SCREEN_ID_LAST = 15
};

typedef struct _objects_t {
    lv_obj_t *p2_01_home;
    lv_obj_t *p2_02_preflight;
    lv_obj_t *p2_03_sun_baking;
    lv_obj_t *p2_04_cloud_rest;
    lv_obj_t *p2_05_aeration;
    lv_obj_t *p2_06_complete;
    lv_obj_t *p2_07_recovery;
    lv_obj_t *p2_08_fault;
    lv_obj_t *p2_09_stop_modal;
    lv_obj_t *p2_09b_cooldown;
    lv_obj_t *p2_10_history;
    lv_obj_t *p2_11_settings;
    lv_obj_t *p2_12_wifi_setup;
    lv_obj_t *p2_12b_wifi_password;
    lv_obj_t *p2_12c_pair_qr;
    lv_obj_t *panel_01_topbar;
    lv_obj_t *dot_01_mode;
    lv_obj_t *lbl_01_state;
    lv_obj_t *img_01_wifi;
    lv_obj_t *lbl_01_wifi;
    lv_obj_t *btn_01_history;
    lv_obj_t *obj0;
    lv_obj_t *btn_01_settings;
    lv_obj_t *panel_01_left;
    lv_obj_t *obj1;
    lv_obj_t *obj2;
    lv_obj_t *card_01_humidity;
    lv_obj_t *obj3;
    lv_obj_t *lbl_01_humidity;
    lv_obj_t *obj4;
    lv_obj_t *card_01_temp;
    lv_obj_t *obj5;
    lv_obj_t *lbl_01_temp;
    lv_obj_t *obj6;
    lv_obj_t *card_01_acidity;
    lv_obj_t *obj7;
    lv_obj_t *lbl_01_acidity;
    lv_obj_t *obj8;
    lv_obj_t *card_01_moisture;
    lv_obj_t *obj9;
    lv_obj_t *lbl_01_moisture;
    lv_obj_t *obj10;
    lv_obj_t *panel_01_actuators;
    lv_obj_t *dot_01_uv;
    lv_obj_t *lbl_01_uv;
    lv_obj_t *dot_01_heater;
    lv_obj_t *lbl_01_heater;
    lv_obj_t *dot_01_fan;
    lv_obj_t *lbl_01_fan;
    lv_obj_t *panel_01_thermal;
    lv_obj_t *obj11;
    lv_obj_t *lbl_01_thermal_sub;
    lv_obj_t *panel_01_ir_clip;
    lv_obj_t *img_01_thermal;
    lv_obj_t *obj12;
    lv_obj_t *obj13;
    lv_obj_t *obj14;
    lv_obj_t *obj15;
    lv_obj_t *obj16;
    lv_obj_t *obj17;
    lv_obj_t *obj18;
    lv_obj_t *obj19;
    lv_obj_t *obj20;
    lv_obj_t *obj21;
    lv_obj_t *obj22;
    lv_obj_t *lbl_01_t_min;
    lv_obj_t *obj23;
    lv_obj_t *lbl_01_t_avg;
    lv_obj_t *obj24;
    lv_obj_t *lbl_01_t_max;
    lv_obj_t *panel_01_hero;
    lv_obj_t *btn_01_start_drying;
    lv_obj_t *obj25;
    lv_obj_t *obj26;
    lv_obj_t *obj27;
    lv_obj_t *panel_02_topbar;
    lv_obj_t *dot_02_mode;
    lv_obj_t *lbl_02_state;
    lv_obj_t *img_02_wifi;
    lv_obj_t *lbl_02_wifi;
    lv_obj_t *panel_02_diag;
    lv_obj_t *obj28;
    lv_obj_t *obj29;
    lv_obj_t *bar_02_progress;
    lv_obj_t *lbl_02_progress;
    lv_obj_t *row_02_chk1;
    lv_obj_t *dot_02_chk1;
    lv_obj_t *obj30;
    lv_obj_t *lbl_02_chk1_status;
    lv_obj_t *row_02_chk2;
    lv_obj_t *dot_02_chk2;
    lv_obj_t *obj31;
    lv_obj_t *lbl_02_chk2_status;
    lv_obj_t *row_02_chk3;
    lv_obj_t *dot_02_chk3;
    lv_obj_t *obj32;
    lv_obj_t *lbl_02_chk3_status;
    lv_obj_t *row_02_chk4;
    lv_obj_t *dot_02_chk4;
    lv_obj_t *obj33;
    lv_obj_t *lbl_02_chk4_status;
    lv_obj_t *row_02_chk5;
    lv_obj_t *dot_02_chk5;
    lv_obj_t *obj34;
    lv_obj_t *lbl_02_chk5_status;
    lv_obj_t *obj35;
    lv_obj_t *btn_02_cancel;
    lv_obj_t *obj36;
    lv_obj_t *panel_03_topbar;
    lv_obj_t *dot_03_mode;
    lv_obj_t *lbl_03_state;
    lv_obj_t *lbl_03_wifi;
    lv_obj_t *btn_03_history;
    lv_obj_t *obj37;
    lv_obj_t *btn_03_settings;
    lv_obj_t *panel_03_left;
    lv_obj_t *obj38;
    lv_obj_t *obj39;
    lv_obj_t *card_03_humidity;
    lv_obj_t *obj40;
    lv_obj_t *arc_03_humidity;
    lv_obj_t *lbl_03_humidity;
    lv_obj_t *obj41;
    lv_obj_t *card_03_temp;
    lv_obj_t *obj42;
    lv_obj_t *arc_03_temp;
    lv_obj_t *lbl_03_temp;
    lv_obj_t *obj43;
    lv_obj_t *card_03_acidity;
    lv_obj_t *obj44;
    lv_obj_t *arc_03_acidity;
    lv_obj_t *lbl_03_acidity;
    lv_obj_t *obj45;
    lv_obj_t *card_03_moisture;
    lv_obj_t *obj46;
    lv_obj_t *arc_03_moisture;
    lv_obj_t *lbl_03_moisture;
    lv_obj_t *obj47;
    lv_obj_t *panel_03_actuators;
    lv_obj_t *dot_03_uv;
    lv_obj_t *lbl_03_uv;
    lv_obj_t *dot_03_heater;
    lv_obj_t *lbl_03_heater;
    lv_obj_t *dot_03_fan;
    lv_obj_t *lbl_03_fan;
    lv_obj_t *panel_03_thermal;
    lv_obj_t *obj48;
    lv_obj_t *lbl_03_thermal_sub;
    lv_obj_t *img_03_thermal;
    lv_obj_t *obj49;
    lv_obj_t *obj50;
    lv_obj_t *obj51;
    lv_obj_t *obj52;
    lv_obj_t *obj53;
    lv_obj_t *obj54;
    lv_obj_t *obj55;
    lv_obj_t *obj56;
    lv_obj_t *obj57;
    lv_obj_t *obj58;
    lv_obj_t *obj59;
    lv_obj_t *lbl_03_t_min;
    lv_obj_t *obj60;
    lv_obj_t *lbl_03_t_avg;
    lv_obj_t *obj61;
    lv_obj_t *lbl_03_t_max;
    lv_obj_t *panel_03_time1;
    lv_obj_t *obj62;
    lv_obj_t *lbl_03_days;
    lv_obj_t *lbl_03_elapsed;
    lv_obj_t *panel_03_time2;
    lv_obj_t *obj63;
    lv_obj_t *lbl_03_left_days;
    lv_obj_t *lbl_03_left_sub;
    lv_obj_t *btn_03_stop;
    lv_obj_t *img_03_stop_icon;
    lv_obj_t *lbl_03_stop_text;
    lv_obj_t *panel_04_topbar;
    lv_obj_t *dot_04_mode;
    lv_obj_t *lbl_04_state;
    lv_obj_t *lbl_04_wifi;
    lv_obj_t *btn_04_history;
    lv_obj_t *obj64;
    lv_obj_t *btn_04_settings;
    lv_obj_t *panel_04_left;
    lv_obj_t *obj65;
    lv_obj_t *obj66;
    lv_obj_t *card_04_humidity;
    lv_obj_t *obj67;
    lv_obj_t *arc_04_humidity;
    lv_obj_t *lbl_04_humidity;
    lv_obj_t *obj68;
    lv_obj_t *card_04_temp;
    lv_obj_t *obj69;
    lv_obj_t *arc_04_temp;
    lv_obj_t *lbl_04_temp;
    lv_obj_t *obj70;
    lv_obj_t *card_04_acidity;
    lv_obj_t *obj71;
    lv_obj_t *arc_04_acidity;
    lv_obj_t *lbl_04_acidity;
    lv_obj_t *obj72;
    lv_obj_t *card_04_moisture;
    lv_obj_t *obj73;
    lv_obj_t *arc_04_moisture;
    lv_obj_t *lbl_04_moisture;
    lv_obj_t *obj74;
    lv_obj_t *panel_04_actuators;
    lv_obj_t *dot_04_uv;
    lv_obj_t *lbl_04_uv;
    lv_obj_t *dot_04_heater;
    lv_obj_t *lbl_04_heater;
    lv_obj_t *dot_04_fan;
    lv_obj_t *lbl_04_fan;
    lv_obj_t *panel_04_time1;
    lv_obj_t *obj75;
    lv_obj_t *lbl_04_days;
    lv_obj_t *lbl_04_elapsed;
    lv_obj_t *btn_04_stop;
    lv_obj_t *img_04_stop_icon;
    lv_obj_t *lbl_04_stop_text;
    lv_obj_t *panel_04_thermal;
    lv_obj_t *obj76;
    lv_obj_t *lbl_04_thermal_sub;
    lv_obj_t *img_04_thermal;
    lv_obj_t *obj77;
    lv_obj_t *obj78;
    lv_obj_t *obj79;
    lv_obj_t *obj80;
    lv_obj_t *obj81;
    lv_obj_t *obj82;
    lv_obj_t *obj83;
    lv_obj_t *obj84;
    lv_obj_t *obj85;
    lv_obj_t *obj86;
    lv_obj_t *obj87;
    lv_obj_t *lbl_04_t_min;
    lv_obj_t *obj88;
    lv_obj_t *lbl_04_t_avg;
    lv_obj_t *obj89;
    lv_obj_t *obj90;
    lv_obj_t *lbl_04_t_max;
    lv_obj_t *panel_04_time2;
    lv_obj_t *obj91;
    lv_obj_t *lbl_04_left_days;
    lv_obj_t *lbl_04_left_sub;
    lv_obj_t *panel_05_topbar;
    lv_obj_t *dot_05_mode;
    lv_obj_t *lbl_05_state;
    lv_obj_t *lbl_05_wifi;
    lv_obj_t *btn_05_history;
    lv_obj_t *obj92;
    lv_obj_t *btn_05_settings;
    lv_obj_t *panel_05_left;
    lv_obj_t *card_05_hero;
    lv_obj_t *obj93;
    lv_obj_t *lbl_05_timer;
    lv_obj_t *obj94;
    lv_obj_t *bar_05_cool;
    lv_obj_t *obj95;
    lv_obj_t *card_05_temp;
    lv_obj_t *obj96;
    lv_obj_t *lbl_05_temp;
    lv_obj_t *obj97;
    lv_obj_t *card_05_humidity;
    lv_obj_t *obj98;
    lv_obj_t *lbl_05_humidity;
    lv_obj_t *obj99;
    lv_obj_t *panel_05_actuators;
    lv_obj_t *dot_05_uv;
    lv_obj_t *lbl_05_uv;
    lv_obj_t *dot_05_heater;
    lv_obj_t *lbl_05_heater;
    lv_obj_t *dot_05_fan;
    lv_obj_t *lbl_05_fan;
    lv_obj_t *panel_05_thermal;
    lv_obj_t *obj100;
    lv_obj_t *lbl_05_thermal_sub;
    lv_obj_t *img_05_thermal;
    lv_obj_t *obj101;
    lv_obj_t *obj102;
    lv_obj_t *obj103;
    lv_obj_t *obj104;
    lv_obj_t *obj105;
    lv_obj_t *obj106;
    lv_obj_t *obj107;
    lv_obj_t *obj108;
    lv_obj_t *obj109;
    lv_obj_t *obj110;
    lv_obj_t *obj111;
    lv_obj_t *lbl_05_t_min;
    lv_obj_t *obj112;
    lv_obj_t *lbl_05_t_avg;
    lv_obj_t *obj113;
    lv_obj_t *lbl_05_t_max;
    lv_obj_t *panel_05_goal;
    lv_obj_t *obj114;
    lv_obj_t *lbl_05_goal_val;
    lv_obj_t *lbl_05_goal_sub;
    lv_obj_t *btn_05_stop;
    lv_obj_t *img_05_stop_icon;
    lv_obj_t *lbl_05_stop_text;
    lv_obj_t *panel_06_topbar;
    lv_obj_t *dot_06_mode;
    lv_obj_t *lbl_06_state;
    lv_obj_t *lbl_06_wifi;
    lv_obj_t *lbl_06_note;
    lv_obj_t *btn_06_history;
    lv_obj_t *obj115;
    lv_obj_t *btn_06_settings;
    lv_obj_t *panel_06_main;
    lv_obj_t *card_06_banner;
    lv_obj_t *obj116;
    lv_obj_t *obj117;
    lv_obj_t *card_06_time;
    lv_obj_t *obj118;
    lv_obj_t *lbl_06_time;
    lv_obj_t *obj119;
    lv_obj_t *card_06_moist;
    lv_obj_t *obj120;
    lv_obj_t *lbl_06_moist;
    lv_obj_t *obj121;
    lv_obj_t *card_06_max_temp;
    lv_obj_t *obj122;
    lv_obj_t *lbl_06_max_temp;
    lv_obj_t *obj123;
    lv_obj_t *card_06_cycles;
    lv_obj_t *obj124;
    lv_obj_t *lbl_06_cycles;
    lv_obj_t *obj125;
    lv_obj_t *panel_06_actuators;
    lv_obj_t *dot_06_uv;
    lv_obj_t *lbl_06_uv;
    lv_obj_t *dot_06_heater;
    lv_obj_t *lbl_06_heater;
    lv_obj_t *dot_06_fan;
    lv_obj_t *lbl_06_fan;
    lv_obj_t *btn_06_history_big;
    lv_obj_t *obj126;
    lv_obj_t *btn_06_done;
    lv_obj_t *obj127;
    lv_obj_t *panel_07_topbar;
    lv_obj_t *dot_07_mode;
    lv_obj_t *lbl_07_state;
    lv_obj_t *lbl_07_wifi;
    lv_obj_t *obj128;
    lv_obj_t *panel_07_main;
    lv_obj_t *obj129;
    lv_obj_t *obj130;
    lv_obj_t *card_07_saved;
    lv_obj_t *obj131;
    lv_obj_t *lbl_07_batch;
    lv_obj_t *obj132;
    lv_obj_t *lbl_07_time;
    lv_obj_t *obj133;
    lv_obj_t *lbl_07_moist;
    lv_obj_t *obj134;
    lv_obj_t *lbl_07_mode;
    lv_obj_t *lbl_07_countdown;
    lv_obj_t *bar_07_countdown;
    lv_obj_t *btn_07_resume;
    lv_obj_t *obj135;
    lv_obj_t *btn_07_discard;
    lv_obj_t *obj136;
    lv_obj_t *panel_08_topbar;
    lv_obj_t *dot_08_mode;
    lv_obj_t *lbl_08_state;
    lv_obj_t *lbl_08_wifi;
    lv_obj_t *obj137;
    lv_obj_t *panel_08_main;
    lv_obj_t *card_08_banner;
    lv_obj_t *obj138;
    lv_obj_t *obj139;
    lv_obj_t *row_08_1;
    lv_obj_t *obj140;
    lv_obj_t *obj141;
    lv_obj_t *lbl_08_st1;
    lv_obj_t *row_08_2;
    lv_obj_t *obj142;
    lv_obj_t *obj143;
    lv_obj_t *lbl_08_st2;
    lv_obj_t *row_08_3;
    lv_obj_t *obj144;
    lv_obj_t *obj145;
    lv_obj_t *obj146;
    lv_obj_t *lbl_08_st3;
    lv_obj_t *row_08_4;
    lv_obj_t *obj147;
    lv_obj_t *obj148;
    lv_obj_t *lbl_08_st4;
    lv_obj_t *row_08_5;
    lv_obj_t *obj149;
    lv_obj_t *obj150;
    lv_obj_t *obj151;
    lv_obj_t *lbl_08_st5;
    lv_obj_t *btn_08_retry;
    lv_obj_t *obj152;
    lv_obj_t *btn_08_home;
    lv_obj_t *obj153;
    lv_obj_t *obj154;
    lv_obj_t *panel_09_scrim;
    lv_obj_t *card_09_dialog;
    lv_obj_t *obj155;
    lv_obj_t *obj156;
    lv_obj_t *btn_09_cancel;
    lv_obj_t *obj157;
    lv_obj_t *btn_09_confirm;
    lv_obj_t *obj158;
    lv_obj_t *panel_09b_topbar;
    lv_obj_t *dot_09b_mode;
    lv_obj_t *lbl_09b_state;
    lv_obj_t *lbl_09b_wifi;
    lv_obj_t *btn_09b_history;
    lv_obj_t *obj159;
    lv_obj_t *btn_09b_settings;
    lv_obj_t *panel_09b_left;
    lv_obj_t *card_09b_hero;
    lv_obj_t *obj160;
    lv_obj_t *lbl_09b_timer;
    lv_obj_t *obj161;
    lv_obj_t *bar_09b_cool;
    lv_obj_t *obj162;
    lv_obj_t *card_09b_temp;
    lv_obj_t *obj163;
    lv_obj_t *lbl_09b_temp;
    lv_obj_t *obj164;
    lv_obj_t *card_09b_status;
    lv_obj_t *obj165;
    lv_obj_t *lbl_09b_status;
    lv_obj_t *obj166;
    lv_obj_t *panel_09b_actuators;
    lv_obj_t *dot_09b_uv;
    lv_obj_t *lbl_09b_uv;
    lv_obj_t *dot_09b_heater;
    lv_obj_t *lbl_09b_heater;
    lv_obj_t *dot_09b_fan;
    lv_obj_t *lbl_09b_fan;
    lv_obj_t *panel_09b_thermal;
    lv_obj_t *obj167;
    lv_obj_t *lbl_09b_thermal_sub;
    lv_obj_t *img_09b_thermal;
    lv_obj_t *obj168;
    lv_obj_t *obj169;
    lv_obj_t *obj170;
    lv_obj_t *obj171;
    lv_obj_t *obj172;
    lv_obj_t *obj173;
    lv_obj_t *obj174;
    lv_obj_t *obj175;
    lv_obj_t *obj176;
    lv_obj_t *obj177;
    lv_obj_t *obj178;
    lv_obj_t *lbl_09b_t_min;
    lv_obj_t *obj179;
    lv_obj_t *lbl_09b_t_avg;
    lv_obj_t *obj180;
    lv_obj_t *lbl_09b_t_max;
    lv_obj_t *panel_09b_saved;
    lv_obj_t *obj181;
    lv_obj_t *lbl_09b_saved_val;
    lv_obj_t *lbl_09b_saved_sub;
    lv_obj_t *btn_09b_home;
    lv_obj_t *obj182;
    lv_obj_t *panel_10_topbar;
    lv_obj_t *btn_10_back;
    lv_obj_t *obj183;
    lv_obj_t *lbl_10_title;
    lv_obj_t *obj184;
    lv_obj_t *panel_10_sidebar;
    lv_obj_t *obj185;
    lv_obj_t *card_10_b4;
    lv_obj_t *obj186;
    lv_obj_t *obj187;
    lv_obj_t *card_10_b3;
    lv_obj_t *obj188;
    lv_obj_t *obj189;
    lv_obj_t *card_10_b2;
    lv_obj_t *obj190;
    lv_obj_t *obj191;
    lv_obj_t *card_10_b1;
    lv_obj_t *obj192;
    lv_obj_t *obj193;
    lv_obj_t *obj194;
    lv_obj_t *panel_10_main;
    lv_obj_t *btn_10_tab_trh;
    lv_obj_t *obj195;
    lv_obj_t *btn_10_tab_moist;
    lv_obj_t *obj196;
    lv_obj_t *btn_10_tab_acid;
    lv_obj_t *obj197;
    lv_obj_t *card_10_chart;
    lv_obj_t *chart_10_history;
    lv_obj_t *obj198;
    lv_obj_t *obj199;
    lv_obj_t *obj200;
    lv_obj_t *obj201;
    lv_obj_t *obj202;
    lv_obj_t *obj203;
    lv_obj_t *obj204;
    lv_obj_t *obj205;
    lv_obj_t *obj206;
    lv_obj_t *obj207;
    lv_obj_t *obj208;
    lv_obj_t *obj209;
    lv_obj_t *obj210;
    lv_obj_t *obj211;
    lv_obj_t *obj212;
    lv_obj_t *obj213;
    lv_obj_t *obj214;
    lv_obj_t *card_10_avg_t;
    lv_obj_t *obj215;
    lv_obj_t *lbl_10_avg_t;
    lv_obj_t *obj216;
    lv_obj_t *card_10_max_t;
    lv_obj_t *obj217;
    lv_obj_t *lbl_10_max_t;
    lv_obj_t *obj218;
    lv_obj_t *card_10_avg_h;
    lv_obj_t *obj219;
    lv_obj_t *lbl_10_avg_h;
    lv_obj_t *obj220;
    lv_obj_t *card_10_rests;
    lv_obj_t *obj221;
    lv_obj_t *lbl_10_rests;
    lv_obj_t *obj222;
    lv_obj_t *panel_11_topbar;
    lv_obj_t *btn_11_back;
    lv_obj_t *obj223;
    lv_obj_t *lbl_11_title;
    lv_obj_t *obj224;
    lv_obj_t *panel_11_left;
    lv_obj_t *obj225;
    lv_obj_t *obj226;
    lv_obj_t *card_11_brightness;
    lv_obj_t *obj227;
    lv_obj_t *lbl_11_bright;
    lv_obj_t *btn_11_bright_minus;
    lv_obj_t *obj228;
    lv_obj_t *slider_11_brightness;
    lv_obj_t *btn_11_bright_plus;
    lv_obj_t *obj229;
    lv_obj_t *card_11_autodim;
    lv_obj_t *obj230;
    lv_obj_t *obj231;
    lv_obj_t *btn_11_dim_on;
    lv_obj_t *obj232;
    lv_obj_t *btn_11_dim_off;
    lv_obj_t *obj233;
    lv_obj_t *card_11_lang;
    lv_obj_t *obj234;
    lv_obj_t *btn_11_lang_en;
    lv_obj_t *obj235;
    lv_obj_t *btn_11_lang_tl;
    lv_obj_t *obj236;
    lv_obj_t *card_11_wifi;
    lv_obj_t *obj237;
    lv_obj_t *lbl_11_wifi_info;
    lv_obj_t *btn_11_wifi_setup;
    lv_obj_t *obj238;
    lv_obj_t *btn_11_pair_qr;
    lv_obj_t *obj239;
    lv_obj_t *panel_11_right;
    lv_obj_t *obj240;
    lv_obj_t *obj241;
    lv_obj_t *row_11_uart;
    lv_obj_t *obj242;
    lv_obj_t *obj243;
    lv_obj_t *lbl_11_diag_uart;
    lv_obj_t *row_11_sht;
    lv_obj_t *obj244;
    lv_obj_t *obj245;
    lv_obj_t *lbl_11_diag_sht;
    lv_obj_t *row_11_bme;
    lv_obj_t *obj246;
    lv_obj_t *obj247;
    lv_obj_t *lbl_11_diag_bme;
    lv_obj_t *row_11_mlx;
    lv_obj_t *obj248;
    lv_obj_t *obj249;
    lv_obj_t *lbl_11_diag_mlx;
    lv_obj_t *row_11_exp;
    lv_obj_t *obj250;
    lv_obj_t *obj251;
    lv_obj_t *lbl_11_diag_exp;
    lv_obj_t *row_11_spiffs;
    lv_obj_t *obj252;
    lv_obj_t *obj253;
    lv_obj_t *lbl_11_diag_spiffs;
    lv_obj_t *btn_11_demo;
    lv_obj_t *lbl_11_demo_title;
    lv_obj_t *lbl_11_demo_sub;
    lv_obj_t *lbl_11_demo_status;
    lv_obj_t *panel_12_topbar;
    lv_obj_t *btn_12_back;
    lv_obj_t *obj254;
    lv_obj_t *lbl_12_title;
    lv_obj_t *lbl_12_mac_top;
    lv_obj_t *panel_12_left;
    lv_obj_t *obj255;
    lv_obj_t *dot_12_scan;
    lv_obj_t *lbl_12_scan;
    lv_obj_t *btn_12_rescan;
    lv_obj_t *obj256;
    lv_obj_t *btn_12_net_1;
    lv_obj_t *obj257;
    lv_obj_t *obj258;
    lv_obj_t *obj259;
    lv_obj_t *obj260;
    lv_obj_t *btn_12_net_2;
    lv_obj_t *obj261;
    lv_obj_t *obj262;
    lv_obj_t *obj263;
    lv_obj_t *btn_12_net_3;
    lv_obj_t *obj264;
    lv_obj_t *obj265;
    lv_obj_t *obj266;
    lv_obj_t *btn_12_net_4;
    lv_obj_t *obj267;
    lv_obj_t *obj268;
    lv_obj_t *obj269;
    lv_obj_t *btn_12_net_5;
    lv_obj_t *obj270;
    lv_obj_t *obj271;
    lv_obj_t *obj272;
    lv_obj_t *obj273;
    lv_obj_t *panel_12_status;
    lv_obj_t *obj274;
    lv_obj_t *dot_12_conn;
    lv_obj_t *lbl_12_conn_state;
    lv_obj_t *lbl_12_conn_net;
    lv_obj_t *lbl_12_conn_sync;
    lv_obj_t *btn_12_forget;
    lv_obj_t *obj275;
    lv_obj_t *panel_12_info;
    lv_obj_t *obj276;
    lv_obj_t *obj277;
    lv_obj_t *lbl_12_mac;
    lv_obj_t *obj278;
    lv_obj_t *lbl_12_ip;
    lv_obj_t *obj279;
    lv_obj_t *lbl_12_rssi;
    lv_obj_t *obj280;
    lv_obj_t *obj281;
    lv_obj_t *obj282;
    lv_obj_t *panel_12b_topbar;
    lv_obj_t *btn_12b_back;
    lv_obj_t *obj283;
    lv_obj_t *lbl_12b_title;
    lv_obj_t *obj284;
    lv_obj_t *panel_12b_input;
    lv_obj_t *lbl_12b_prompt;
    lv_obj_t *obj285;
    lv_obj_t *ta_12b_password;
    lv_obj_t *btn_12b_show;
    lv_obj_t *lbl_12b_show;
    lv_obj_t *btn_12b_connect;
    lv_obj_t *obj286;
    lv_obj_t *obj287;
    lv_obj_t *panel_12b_kb_wrap;
    lv_obj_t *kb_12b_wifi;
    lv_obj_t *obj288;
    lv_obj_t *btn_12c_back;
    lv_obj_t *obj289;
    lv_obj_t *obj290;
    lv_obj_t *lbl_12c_unit;
    lv_obj_t *obj291;
    lv_obj_t *obj292;
    lv_obj_t *panel_12c_qr_box;
    lv_obj_t *obj293;
    lv_obj_t *obj294;
    lv_obj_t *obj295;
    lv_obj_t *obj296;
    lv_obj_t *obj297;
    lv_obj_t *obj298;
    lv_obj_t *obj299;
    lv_obj_t *lbl_12c_url;
    lv_obj_t *lbl_12c_token;
    lv_obj_t *obj300;
    lv_obj_t *dot_12c_sync;
    lv_obj_t *lbl_12c_sync_state;
    lv_obj_t *obj301;
    lv_obj_t *btn_12c_wifi;
    lv_obj_t *obj302;
} objects_t;

extern objects_t objects;

typedef struct {
    lv_chart_series_t *series;
} screen_p2_10_history_state_t;

extern screen_p2_10_history_state_t screen_p2_10_history_state;

void create_screen_p2_01_home();
void tick_screen_p2_01_home();

void create_screen_p2_02_preflight();
void tick_screen_p2_02_preflight();

void create_screen_p2_03_sun_baking();
void tick_screen_p2_03_sun_baking();

void create_screen_p2_04_cloud_rest();
void tick_screen_p2_04_cloud_rest();

void create_screen_p2_05_aeration();
void tick_screen_p2_05_aeration();

void create_screen_p2_06_complete();
void tick_screen_p2_06_complete();

void create_screen_p2_07_recovery();
void tick_screen_p2_07_recovery();

void create_screen_p2_08_fault();
void tick_screen_p2_08_fault();

void create_screen_p2_09_stop_modal();
void tick_screen_p2_09_stop_modal();

void create_screen_p2_09b_cooldown();
void tick_screen_p2_09b_cooldown();

void create_screen_p2_10_history();
void tick_screen_p2_10_history();

void create_screen_p2_11_settings();
void tick_screen_p2_11_settings();

void create_screen_p2_12_wifi_setup();
void tick_screen_p2_12_wifi_setup();

void create_screen_p2_12b_wifi_password();
void tick_screen_p2_12b_wifi_password();

void create_screen_p2_12c_pair_qr();
void tick_screen_p2_12c_pair_qr();

void tick_screen_by_id(enum ScreensEnum screenId);
void tick_screen(int screen_index);

void create_screens();

// Color themes

enum Themes {
    THEME_ID_DEFAULT,
};
enum Colors {
    COLOR_ID_BG_SCREEN,
    COLOR_ID_BG_TOPBAR,
    COLOR_ID_BG_PANEL,
    COLOR_ID_BG_CARD,
    COLOR_ID_BG_VIEWPORT,
    COLOR_ID_BG_RECESSED,
    COLOR_ID_BTN_AMBER,
    COLOR_ID_BTN_DANGER,
    COLOR_ID_BTN_SUCCESS,
    COLOR_ID_BTN_LIGHT,
    COLOR_ID_BTN_SECONDARY,
    COLOR_ID_TX_PRIMARY,
    COLOR_ID_TX_SECONDARY,
    COLOR_ID_TX_MUTED,
    COLOR_ID_TX_DIM,
    COLOR_ID_TX_INVERSE,
    COLOR_ID_TX_AMBER_SUB,
    COLOR_ID_TX_TOPBAR_SUB,
    COLOR_ID_TX_BTN_LIGHT,
    COLOR_ID_TX_METRIC_SUB,
    COLOR_ID_TX_STAT_LBL,
    COLOR_ID_TX_STAT_VAL,
    COLOR_ID_DOT_OFF,
    COLOR_ID_DIVIDER_HAIRLINE,
    COLOR_ID_GAUGE_TRACK,
    COLOR_ID_GAUGE_SILVER,
    COLOR_ID_SIGNAL_AMBER,
    COLOR_ID_SIGNAL_COOL,
    COLOR_ID_SIGNAL_OK,
    COLOR_ID_SIGNAL_DANGER,
    COLOR_ID_BTN_AMBER_PRESSED,
    COLOR_ID_BTN_DANGER_PRESSED,
    COLOR_ID_BTN_SUCCESS_PRESSED,
    COLOR_ID_BTN_LIGHT_PRESSED,
    COLOR_ID_BTN_SECONDARY_PRESSED,
    COLOR_ID_BTN_DISABLED,
    COLOR_ID_TX_INVERSE_SUB,
    COLOR_ID_TX_LIGHT_SUB,
    COLOR_ID_CARD_PRESSED,
};
void change_color_theme(uint32_t themeIndex);
extern uint32_t theme_colors[1][39];
extern uint32_t active_theme_index;

#ifdef __cplusplus
}
#endif

#endif /*EEZ_LVGL_UI_SCREENS_H*/