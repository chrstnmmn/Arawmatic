import type { AcidityKey, AppLanguage, FaultKey } from "../../shared/types";

export const STRINGS = {
  en: {
    // Nav & header
    navLive: "Live",
    navThermal: "Thermal",
    navHistory: "History",
    navSettings: "Settings",
    statusLive: "Live",
    statusOffline: "Offline",
    statusDemo: "Demo Mode",
    updatedAgo: (sec: number) =>
      sec < 5 ? "Just now" : sec < 60 ? `${sec}s ago` : `${Math.floor(sec / 60)}m ago`,

    // Acidity words (matching ESP32 ui_controller.c)
    acidity: {
      ready: "Ready",
      resting: "Resting",
      optimal: "Optimal",
      normal: "Normal",
      high: "High",
    } as Record<AcidityKey, string>,

    // Fault labels
    faults: {
      uart_link: "Dryer link interrupted",
      sht45: "Temp & humidity sensor (SHT45)",
      bme680: "Air & acidity sensor (BME680)",
      mlx90640: "Thermal camera (MLX90640)",
      overtemp: "Tray hotspot exceeded 40°C",
      actuator: "Heater/UV/fan interlock check",
    } as Record<FaultKey, string>,

    // Onboarding (M01)
    pairEyebrow: "First-Time Setup",
    pairTitle: "Connect to Arawmatic #01",
    pairSub: "Dariano Cacao Farm — enter the pairing code from the QR sticker or magic link.",
    pairTokenLabel: "Pairing Token",
    pairTokenPlaceholder: "e.g. ARW-XXXXXXXXXXXX",
    pairBtn: "PAIR DRYER",
    pairBtnSub: "No account or password needed",
    pairInvalid: "That pairing code did not match. Please double-check the dryer sticker.",
    pairError: "Could not reach the dryer server. Check your internet and try again.",
    installTitle: "Install on Home Screen ($0)",
    installIosStep:
      "On iPhone/iPad (Safari 16.4+): tap Share, then Add to Home Screen so push alerts work.",
    installAndroidStep:
      "On Android (Chrome): tap Install App below to add Arawmatic to your phone.",
    installAndroidMenuStep:
      "On Android (Chrome): open the browser menu (⋮), then tap Install app or Add to Home screen.",
    installBtn: "INSTALL APP",
    installDone: "Already installed as a Home Screen app.",
    continueBtn: "OPEN DASHBOARD",

    // Modes
    modeIdleEyebrow: "Standby",
    modeIdleTitle: "Ready to Dry",
    modeIdleSub: "Tray is cool and sensors are standing by for the next cacao batch.",
    modePreflightEyebrow: "Pre-Flight Check",
    modePreflightTitle: "Checking Sensors",
    modePreflightSub: "Verifying sensors and airflow before turning on UV and heater.",
    modeSunEyebrow: "Active Cycle",
    modeSunTitle: "Sun-Baking",
    modeSunSub: "UV and gentle heater drying beans toward 7.0% target moisture.",
    modeCloudEyebrow: "Safety Pause",
    modeCloudTitle: "Cloud Rest",
    modeCloudSubHot: "Hotspot above 40°C detected. Heater and UV paused while fan cools tray.",
    modeCloudSubNorm: "Letting beans rest briefly to keep drying even and protect flavor.",
    modeAerationEyebrow: "Final Stage",
    modeAerationTitle: "Aeration",
    modeAerationSub: "Gentle fan airflow equalizing moisture before finishing.",
    modeCompleteEyebrow: "Finished",
    modeCompleteTitle: "Drying Complete",
    modeCompleteSub: "Target moisture reached. Beans are ready to unload from the tray.",
    modeFaultEyebrow: "Safety Lock",
    modeFaultTitle: "Fault Detected",
    modeFaultSub: "Heater and UV are locked off until the failed check passes again.",
    modeCooldownEyebrow: "Manual Stop",
    modeCooldownTitle: "Cooling Down",
    modeCooldownSub: "Fan is running to safely cool the tray after stopping the batch.",
    modeRecoveryEyebrow: "Power Restored",
    modeRecoveryTitle: "Blackout Recovery",
    modeRecoverySub: "Power returned during an active batch. Choose how to continue safely.",

    // Metrics
    metricMoisture: "Moisture",
    metricTemp: "Chamber Temp",
    metricHumidity: "Humidity",
    metricAcidity: "Bean Acidity",
    metricTarget: "Target 7.0%",
    metricLimit: "Limit 40.0°C",
    metricElapsed: "Elapsed",
    metricRemaining: "Est. Left",
    metricCloudRests: "Cloud Rests",
    metricTrayMax: "Hottest Spot",
    metricStandby: "Standby",
    metricAwaiting: "Starts with batch",

    // Actuators
    actUv: "UV",
    actHeater: "Heater",
    actFan: "Fan",
    actOn: "ON",
    actOff: "OFF",

    // Buttons & Hold-to-Stop
    startBtn: "START DRYING",
    startBtnSub: "Runs 5-second safety check",
    viewHistoryBtn: "VIEW BATCH HISTORY",
    openThermalBtn: "OPEN THERMAL MAP",
    holdStopBtn: "HOLD 3s TO STOP DRYING",
    holdStopSub: "No PIN required — release to cancel",
    holdingCount: (sec: number) => `HOLDING... ${sec}s`,
    holdingStopping: "STOPPING...",
    holdPromptSub: "Keep holding until bar fills",
    doneBtn: "DONE — BACK TO READY",
    doneBtnSub: "Prepares dryer for next batch",
    retryCheckBtn: "RETRY SAFETY CHECK",
    retryCheckSub: "Re-tests all sensors",
    resumeBtn: "RESUME DRYING",
    resumeBtnSub: "Continues previous batch",
    discardBtn: "DISCARD & RESET",
    discardBtnSub: "Clears paused batch",
    commandQueued: "Command sent to dryer — waiting for confirmation.",

    // Stop Confirm Modal (M12 — NO PIN!)
    stopModalTitle: "Stop this batch now?",
    stopModalBody:
      "The heater and UV lamp will turn off right away. The cooling fan will keep running until the tray is safe to touch.",
    stopModalCancel: "CANCEL",
    stopModalCancelSub: "Keep Drying",
    stopModalConfirm: "YES, STOP",
    stopModalConfirmSub: "Cool Down Safely",

    // Offline Banner (M09)
    offlineTitle: "Dryer Offline — Controls Locked",
    offlineBody: (sec: number) =>
      `Last update ${sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m`} ago. Drying continues locally on the unit if power is on.`,

    // Thermal Screen (M06)
    thermalTitle: "Thermal Map",
    thermalSub: "Live 32×24 tray surface view (tap anywhere to inspect).",
    thermalCoolest: "Coolest",
    thermalAverage: "Average",
    thermalHottest: "Hottest",
    thermalHotspotAlert: (t: number) => `${t.toFixed(1)}°C • LIMIT 40°C`,
    thermalInterlockTitle: "Safety Interlock",
    thermalInterlockSafe: "Normal — all zones below 40.0°C safety ceiling.",
    thermalInterlockTrip: "Tripped — hotspot reached 40.0°C. Heater & UV paused, fan cooling.",
    thermalProbeLabel: (t: number) => `Spot: ${t.toFixed(1)}°C`,

    // History Screen (M07)
    historyTitle: "Batch History",
    historyTabTempRh: "Temp & RH",
    historyTabMoisture: "Moisture",
    historyTabAcidity: "Acidity",
    historySummaryDuration: "Duration",
    historySummaryMoisture: "Final Moisture",
    historySummaryPeak: "Peak Temp",
    historySummaryAcidity: "Acidity",
    historyExportCsv: "EXPORT CSV",
    historyPastBatches: "Past Batches",
    historyNoData: "No readings recorded for this batch yet.",
    historyLegendTemp: "Temp (°C)",
    historyLegendRh: "RH (%)",
    historyLegendMoisture: "Moisture (%)",
    historyLegendTarget: "Target 7%",
    historyLegendLimit: "Limit 40°C",
    historyLegendAcidity: "Gas Index (kΩ)",

    // Settings Screen (M08)
    settingsTitle: "Settings",
    settingsPushTitle: "Push Alerts",
    settingsPushSub: "Instant $0 alerts for hotspots, faults & finish.",
    settingsPushTest: "SEND TEST ALERT",
    settingsPushEnabledMsg: "Push alerts enabled on this phone.",
    settingsPushIosHint:
      "Tip: On iPhone, add Arawmatic to your Home Screen first so Web Push works.",
    settingsEmailTitle: "Backup Email",
    settingsEmailSub: "Optional fallback when email API key is configured.",
    settingsEmailPlaceholder: "name@example.com",
    settingsEmailSave: "SAVE EMAIL",
    settingsEmailSaved: "Backup email saved.",
    settingsEmailReady: "Email provider connected.",
    settingsEmailNotReady: "Hook ready — add RESEND_API_KEY or BREVO_API_KEY to activate sending.",
    settingsLangTitle: "Language",
    settingsLangSub: "Switches labels across the app and new alerts.",
    settingsLangEn: "ENGLISH",
    settingsLangTl: "TAGALOG-ENGLISH",
    settingsUnitTitle: "Paired Unit",
    settingsInstallBtn: "INSTALL GUIDE",
    settingsUnpairBtn: "UNPAIR / RE-PAIR",
    settingsOn: "ON",
    settingsOff: "OFF",

    // Service / Defense Demo Mode
    demoCardTitle: "Service / Defense Demo Mode",
    demoCardSubLocked: "PIN locked — test every screen state without waiting hours.",
    demoCardSubActive: "Active — simulated states update live database and alerts.",
    demoUnlockBtn: "UNLOCK DEMO MODE",
    demoExitBtn: "EXIT DEMO MODE",
    demoPinModalTitle: "Enter Demo Mode PIN",
    demoPinModalSub: "This PIN only protects Demo Mode. Start and Stop never require a PIN.",
    demoPinPlaceholder: "Enter PIN",
    demoPinConfirm: "UNLOCK",
    demoPinCancel: "CANCEL",
    demoPinWrong: "Incorrect PIN. Try again.",
    demoActiveLabel: "DEMO MODE ACTIVE",

    // Alerts drawer
    alertsTitle: "Recent Alerts",
    alertsMarkRead: "MARK ALL READ",
    alertsEmpty: "No alerts yet.",
    alertsClose: "CLOSE",
  },
  tl_en: {
    // Nav & header
    navLive: "Live",
    navThermal: "Thermal",
    navHistory: "History",
    navSettings: "Settings",
    statusLive: "Live",
    statusOffline: "Offline",
    statusDemo: "Demo Mode",
    updatedAgo: (sec: number) =>
      sec < 5 ? "Ngayon lang" : sec < 60 ? `${sec}s nakalipas` : `${Math.floor(sec / 60)}m nakalipas`,

    // Acidity words
    acidity: {
      ready: "Handa",
      resting: "Nagpapahinga",
      optimal: "Sakto",
      normal: "Normal",
      high: "Mataas",
    } as Record<AcidityKey, string>,

    // Fault labels
    faults: {
      uart_link: "Naputol ang link sa dryer",
      sht45: "Temp at humidity sensor (SHT45)",
      bme680: "Air at acidity sensor (BME680)",
      mlx90640: "Thermal camera (MLX90640)",
      overtemp: "Lumampas sa 40°C ang tray",
      actuator: "Check ng heater/UV/fan interlock",
    } as Record<FaultKey, string>,

    // Onboarding (M01)
    pairEyebrow: "Unang Setup",
    pairTitle: "Ikonekta sa Arawmatic #01",
    pairSub: "Dariano Cacao Farm — ilagay ang pairing code mula sa QR sticker o magic link.",
    pairTokenLabel: "Pairing Token",
    pairTokenPlaceholder: "hal. ARW-XXXXXXXXXXXX",
    pairBtn: "I-PAIR ANG DRYER",
    pairBtnSub: "Walang kailangang account o password",
    pairInvalid: "Mali ang pairing code. Pakisuri muli ang sticker sa dryer.",
    pairError: "Hindi maabot ang server. I-check ang internet at subukan ulit.",
    installTitle: "I-install sa Home Screen (Libre)",
    installIosStep:
      "Sa iPhone/iPad (Safari 16.4+): pindutin ang Share, tapos Add to Home Screen para gumana ang alert.",
    installAndroidStep:
      "Sa Android (Chrome): pindutin ang Install App sa ibaba para ilagay sa phone.",
    installAndroidMenuStep:
      "Sa Android (Chrome): buksan ang menu (⋮), tapos pindutin ang Install app o Add to Home screen.",
    installBtn: "I-INSTALL ANG APP",
    installDone: "Naka-install na bilang Home Screen app.",
    continueBtn: "BUKSAN ANG DASHBOARD",

    // Modes
    modeIdleEyebrow: "Standby",
    modeIdleTitle: "Handa nang Magpatuyo",
    modeIdleSub: "Malamig ang tray at handa ang mga sensor para sa susunod na batch.",
    modePreflightEyebrow: "Pre-Flight Check",
    modePreflightTitle: "Tinitingnan ang Sensors",
    modePreflightSub: "Sinisigurado ang airflow at sensors bago buksan ang UV at heater.",
    modeSunEyebrow: "Aktibong Batch",
    modeSunTitle: "Sun-Baking",
    modeSunSub: "Pinapatuyo ng UV at banayad na heater papuntang 7.0% moisture.",
    modeCloudEyebrow: "Safety Pause",
    modeCloudTitle: "Cloud Rest",
    modeCloudSubHot: "May hotspot na lampas 40°C. Naka-pause ang heater habang nagpapalamig ang fan.",
    modeCloudSubNorm: "Pinagpapahinga sandali ang cacao para pantay ang pagkatuyo.",
    modeAerationEyebrow: "Huling Yugto",
    modeAerationTitle: "Aeration",
    modeAerationSub: "Banayad na hangin mula sa fan para pantay ang moisture.",
    modeCompleteEyebrow: "Tapos Na",
    modeCompleteTitle: "Tapos nang Patuyuin",
    modeCompleteSub: "Naabot na ang target na moisture. Puwede nang hanguin ang beans.",
    modeFaultEyebrow: "Safety Lock",
    modeFaultTitle: "May Babala sa Sensor",
    modeFaultSub: "Naka-lock ang heater at UV hanggang pumasa ulit ang check.",
    modeCooldownEyebrow: "Manual Stop",
    modeCooldownTitle: "Nagpapalamig",
    modeCooldownSub: "Umaandar ang fan para ligtas na lumamig ang tray pagkatapos i-stop.",
    modeRecoveryEyebrow: "Bumalik ang Kuryente",
    modeRecoveryTitle: "Blackout Recovery",
    modeRecoverySub: "Bumalik ang kuryente habang may batch. Pumili kung itutuloy o ii-reset.",

    // Metrics
    metricMoisture: "Moisture",
    metricTemp: "Init sa Loob",
    metricHumidity: "Humidity",
    metricAcidity: "Asim ng Beans",
    metricTarget: "Target 7.0%",
    metricLimit: "Limit 40.0°C",
    metricElapsed: "Lumipas",
    metricRemaining: "Natitira (est.)",
    metricCloudRests: "Cloud Rests",
    metricTrayMax: "Pinakamainit",
    metricStandby: "Standby",
    metricAwaiting: "Magsisimula sa batch",

    // Actuators
    actUv: "UV",
    actHeater: "Heater",
    actFan: "Fan",
    actOn: "ON",
    actOff: "OFF",

    // Buttons & Hold-to-Stop
    startBtn: "SIMULAN ANG DRYING",
    startBtnSub: "May 5-segundong safety check",
    viewHistoryBtn: "TINGNAN ANG HISTORY",
    openThermalBtn: "BUKSAN ANG THERMAL MAP",
    holdStopBtn: "DIINAN 3s PARA I-STOP",
    holdStopSub: "Walang PIN — bitawan para ikansela",
    holdingCount: (sec: number) => `NAKA-HOLD... ${sec}s`,
    holdingStopping: "PINAPAHINTO...",
    holdPromptSub: "Ituloy ang pagdiin hanggang mapuno",
    doneBtn: "TAPOS — BALIK SA READY",
    doneBtnSub: "Inihahanda para sa susunod na batch",
    retryCheckBtn: "ULITIN ANG SAFETY CHECK",
    retryCheckSub: "Susuriin ulit lahat ng sensor",
    resumeBtn: "ITULOY ANG DRYING",
    resumeBtnSub: "Ipagpatuloy ang dating batch",
    discardBtn: "I-RESET ANG BATCH",
    discardBtnSub: "Burahin ang naka-pause na batch",
    commandQueued: "Naipadala na sa dryer — naghihintay ng kumpirmasyon.",

    // Stop Confirm Modal (M12 — NO PIN!)
    stopModalTitle: "Ihinto na ang batch na ito?",
    stopModalBody:
      "Agad na papatayin ang heater at UV lamp. Magpapatuloy ang fan para ligtas na lumamig ang tray.",
    stopModalCancel: "KANSELAHIN",
    stopModalCancelSub: "Ituloy ang Drying",
    stopModalConfirm: "OO, I-STOP",
    stopModalConfirmSub: "Palamigin nang Ligtas",

    // Offline Banner (M09)
    offlineTitle: "Offline ang Dryer — Naka-lock ang Controls",
    offlineBody: (sec: number) =>
      `Huling update ${sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m`} ang nakalipas. Tuloy pa rin ang pagtuyo sa dryer kung may kuryente.`,

    // Thermal Screen (M06)
    thermalTitle: "Thermal Map",
    thermalSub: "Live 32×24 init ng tray (i-tap kahit saan para tingnan).",
    thermalCoolest: "Pinakamalamig",
    thermalAverage: "Average",
    thermalHottest: "Pinakamainit",
    thermalHotspotAlert: (t: number) => `${t.toFixed(1)}°C • LIMIT 40°C`,
    thermalInterlockTitle: "Safety Interlock",
    thermalInterlockSafe: "Normal — lahat ng parte ay nasa ibaba ng 40.0°C.",
    thermalInterlockTrip: "Nag-trip — umabot sa 40.0°C. Naka-pause ang heater at nagpapalamig ang fan.",
    thermalProbeLabel: (t: number) => `Punto: ${t.toFixed(1)}°C`,

    // History Screen (M07)
    historyTitle: "Batch History",
    historyTabTempRh: "Temp & RH",
    historyTabMoisture: "Moisture",
    historyTabAcidity: "Asim",
    historySummaryDuration: "Tagal",
    historySummaryMoisture: "Huling Moisture",
    historySummaryPeak: "Peak Temp",
    historySummaryAcidity: "Asim",
    historyExportCsv: "I-EXPORT ANG CSV",
    historyPastBatches: "Nakaraang Batches",
    historyNoData: "Wala pang naka-save na reading para dito.",
    historyLegendTemp: "Temp (°C)",
    historyLegendRh: "RH (%)",
    historyLegendMoisture: "Moisture (%)",
    historyLegendTarget: "Target 7%",
    historyLegendLimit: "Limit 40°C",
    historyLegendAcidity: "Gas Index (kΩ)",

    // Settings Screen (M08)
    settingsTitle: "Settings",
    settingsPushTitle: "Push Alerts",
    settingsPushSub: "Libreng alert para sa hotspot, sira, at tapos na batch.",
    settingsPushTest: "MAGPADALA NG TEST ALERT",
    settingsPushEnabledMsg: "Naka-on na ang push alerts sa phone na ito.",
    settingsPushIosHint:
      "Tip: Sa iPhone, ilagay muna sa Home Screen ang Arawmatic para gumana ang Web Push.",
    settingsEmailTitle: "Backup Email",
    settingsEmailSub: "Opsyonal na email fallback kapag may naka-set na API key.",
    settingsEmailPlaceholder: "name@example.com",
    settingsEmailSave: "I-SAVE ANG EMAIL",
    settingsEmailSaved: "Na-save na ang backup email.",
    settingsEmailReady: "Nakakonekta ang email provider.",
    settingsEmailNotReady: "Handa ang hook — maglagay ng RESEND_API_KEY o BREVO_API_KEY para gumana.",
    settingsLangTitle: "Wika / Language",
    settingsLangSub: "Pinapalitan ang wika sa app at sa bagong alerts.",
    settingsLangEn: "ENGLISH",
    settingsLangTl: "TAGALOG-ENGLISH",
    settingsUnitTitle: "Nakakonektang Dryer",
    settingsInstallBtn: "INSTALL GUIDE",
    settingsUnpairBtn: "I-UNPAIR / PALITAN",
    settingsOn: "ON",
    settingsOff: "OFF",

    // Service / Defense Demo Mode
    demoCardTitle: "Service / Defense Demo Mode",
    demoCardSubLocked: "May PIN — subukan lahat ng screen state nang hindi naghihintay.",
    demoCardSubActive: "Aktibo — gumagamit ng live database at alerts.",
    demoUnlockBtn: "BUKSAN ANG DEMO MODE",
    demoExitBtn: "ISARA ANG DEMO MODE",
    demoPinModalTitle: "Ilagay ang Demo Mode PIN",
    demoPinModalSub: "Para lang sa Demo Mode ang PIN na ito. Walang PIN ang Start at Stop.",
    demoPinPlaceholder: "Ilagay ang PIN",
    demoPinConfirm: "BUKSAN",
    demoPinCancel: "KANSELAHIN",
    demoPinWrong: "Mali ang PIN. Subukan ulit.",
    demoActiveLabel: "AKTIBO ANG DEMO MODE",

    // Alerts drawer
    alertsTitle: "Mga Alert",
    alertsMarkRead: "NABASA NA LAHAT",
    alertsEmpty: "Wala pang alert.",
    alertsClose: "ISARA",
  },
} as const;

export function t(lang: AppLanguage) {
  return STRINGS[lang];
}
