export type CutawayMode = 'solid' | 'cutaway' | 'xray';
export type FanMode = 'off' | 'extract' | 'aeration';

export interface ScenePreset {
  doorOpen: boolean;
  cutawayMode: CutawayMode;
  topLidOpen: boolean;
  showDimensions: boolean;
  showSolarUPS: boolean;
  showThermalOverlay: boolean;
  thermalCamActive: boolean;
  halogenOn: boolean;
  cheOn: boolean;
  fanMode: FanMode;
  injectHotspot: boolean;
  blackoutMode: boolean;
  highlightIds: string[];
}

export interface CameraPreset {
  position: [number, number, number];
  target: [number, number, number];
}

export interface MetricPill {
  value: string;
  label: string;
  tone?: 'teal' | 'amber' | 'danger' | 'uv';
}

export interface CardBlock {
  badge?: string;
  title: string;
  body: string;
  footer?: string;
  tone?: 'teal' | 'amber' | 'neutral';
}

export interface SlideDefinition {
  id: number;
  kicker: string;
  title: string;
  subtitle?: string;
  layout:
    | 'title'
    | 'background'
    | 'problem'
    | 'limitations'
    | 'objectives'
    | 'scope'
    | 'feature1'
    | 'feature2'
    | 'feature3'
    | 'feature4'
    | 'feature5'
    | 'feature6'
    | 'feature7'
    | 'demo'
    | 'thankyou';
  metrics?: MetricPill[];
  cards?: CardBlock[];
  bullets?: { heading: string; text: string }[];
  banner?: string;
  footnote?: string;
  cameraPreset: CameraPreset;
  scenePreset: ScenePreset;
}

export const SLIDES: SlideDefinition[] = [
  {
    id: 1,
    kicker: 'AGRI-TECH 4.0  /  THESIS PROPOSAL',
    title: 'Arawmatic: IoT-Integrated Cacao Drying System',
    subtitle:
      'with Artificial Sun-Baking, Thermal Matrix Mapping, and Edge Analytics for Dariano Cacao Farm',
    layout: 'title',
    bullets: [
      { heading: 'Proponents', text: 'Christian Emmanuel D. Collo • Danicka E. Dahan • Noreene Bai D. Dela Cruz' },
      { heading: 'Program & Adviser', text: 'BS Computer Engineering • Adviser: Engr. Kian Angelo L. Abesamis' },
      { heading: 'Institution', text: 'STI College Calamba • November 2026 • From Natural Sun to Intelligent Drying' },
    ],
    cameraPreset: { position: [1.65, 1.38, 1.88], target: [0.16, 0.72, 0.0] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'solid',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: true,
      showThermalOverlay: false,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['enclosure', 'hmi', 'solar'],
    },
  },
  {
    id: 2,
    kicker: '/ 01 /  BACKGROUND OF THE STUDY',
    title: 'A weather-dependent craft, a time-sensitive harvest',
    subtitle: 'Farm-level problem framed by the client interview at Dariano Cacao Farm',
    layout: 'background',
    metrics: [
      { value: '07', label: 'DAYS (OPTIMAL SUN)', tone: 'teal' },
      { value: '14', label: 'DAYS (RAINY SEASON)', tone: 'amber' },
      { value: 'MOLD', label: 'ASPERGILLUS & PENICILLIUM RISK', tone: 'danger' },
    ],
    cards: [
      {
        title: 'Traditional sun-baking',
        body: 'Gradual solar UV exposure and gentle heating over roughly 7 days oxidize bitter polyphenols and volatilize acetic acid to create the signature artisan aroma.',
        tone: 'teal',
      },
      {
        title: 'Manual, sensory quality checks',
        body: 'Farm owner Ms. Lea Dariano inspects smell (no vinegar/sour note), cut-bean internal brown color, and texture by hand across unpredictable tropical weather.',
        tone: 'amber',
      },
    ],
    footnote: 'Research manuscript: pp. 2–3, 105–116 (Dariano Cacao Farm client interview)',
    cameraPreset: { position: [0.55, 0.88, 1.15], target: [0.0, 0.72, -0.02] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: true,
      cheOn: false,
      fanMode: 'off',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['halogen'],
    },
  },
  {
    id: 3,
    kicker: '/ 02 /  STATEMENT OF THE PROBLEM',
    title: 'Three gaps hold back reliable cacao drying',
    subtitle: 'Operational failure • biochemical risk • inaccessible controls',
    layout: 'problem',
    cards: [
      {
        badge: '01',
        title: 'Weather + fungal spoilage',
        body: 'Open-air drying depends on sunlight. Rain stretches the cycle from 7 to 14 days, prolonging high-moisture exposure and triggering toxic Aspergillus & Penicillium mold.',
        footer: 'WEATHER VULNERABILITY',
        tone: 'teal',
      },
      {
        badge: '02',
        title: 'Rapid ovens compromise flavor',
        body: 'Continuous high-heat ovens (>60°C) cause premature shell case-hardening, trapping sour volatile acetic acid inside the nib while lacking UV photochemical reactions.',
        footer: 'QUALITY TRADE-OFF',
        tone: 'amber',
      },
      {
        badge: '03',
        title: 'Hotspots + interface complexity',
        body: 'Single-point contact probes miss localized tray hotspots; complicated multi-dial panels create adoption barriers for rural smallholder farmers.',
        footer: 'MONITORING + USABILITY',
        tone: 'teal',
      },
    ],
    banner: 'RESEARCH RESPONSE: SUN SIMULATION  +  THERMAL MATRIX SENSING  +  ONE-TOUCH EDGE CONTROL',
    cameraPreset: { position: [-0.85, 1.04, 1.15], target: [0.0, 0.76, -0.04] },
    scenePreset: {
      doorOpen: true,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: true,
      thermalCamActive: true,
      halogenOn: false,
      cheOn: true,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['mlx90640', 'bme680', 'sht45'],
    },
  },
  {
    id: 4,
    kicker: 'OVERVIEW OF CURRENT TECHNOLOGY',
    title: 'Limitations of Current Drying Technology',
    subtitle: 'Why conventional dehydrators fail artisan cacao standards — and how Arawmatic fixes each gap',
    layout: 'limitations',
    bullets: [
      {
        heading: 'Hardware Blind Spots',
        text: 'Single-point contact probes miss localized thermal hotspots, risking uneven drying and lipid degradation.',
      },
      {
        heading: 'High Usability Barriers',
        text: 'Complex multi-dial control panels create a steep learning curve for non-tech-savvy smallholder farmers.',
      },
      {
        heading: 'Biochemical Flaws',
        text: 'Aggressive rapid baking (>60°C) induces premature case-hardening and traps sour volatile acetic acid inside the nib.',
      },
      {
        heading: 'Lack of UV Spectrum',
        text: 'Strictly thermal convection fails to trigger photochemical reactions needed for pleasant chocolate notes.',
      },
      {
        heading: 'Zero Traceability',
        text: 'No real-time volatile emission tracking or historical SPIFFS/cloud logging to replicate artisan batches.',
      },
    ],
    cameraPreset: { position: [1.05, 0.96, 1.05], target: [0.0, 0.78, 0.0] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: true,
      cheOn: true,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['enclosure', 'halogen', 'che'],
    },
  },
  {
    id: 5,
    kicker: '/ 03 /  OBJECTIVES OF THE STUDY',
    title: 'One system. Three verifiable objectives.',
    subtitle:
      'Develop an IoT-integrated cacao dryer featuring edge-computing moisture extraction, artificial sun-baking with real-time VOC tracking, and thermal matrix mapping.',
    layout: 'objectives',
    cards: [
      {
        badge: '01',
        title: 'Edge-Computing Moisture Extraction',
        body: 'Utilize an SHT45 sensor to compute real-time moisture drop derivatives and actively extract humid air, targeting 7.0–7.5% final moisture and <15% mold growth.',
        tone: 'teal',
      },
      {
        badge: '02',
        title: 'Artificial Sun-Baking & VOC Tracking',
        body: 'Integrate a Bosch BME680 sensor at the exhaust to track escaping acetic acid in real time, dynamically triggering "Passing Cloud" resting periods.',
        tone: 'amber',
      },
      {
        badge: '03',
        title: 'Thermal Mapping & One-Touch UX',
        body: 'Prevent >40°C hotspots (<2s override) via a ceiling MLX90640 IR camera, operated via a single-button 7.0" HMI touchscreen and remote Blynk dashboard.',
        tone: 'teal',
      },
    ],
    banner: 'VALIDATION FRAME: Traditional sun-drying provides the control baseline; outcomes are research evaluation targets.',
    cameraPreset: { position: [1.18, 1.08, 1.24], target: [0.0, 0.80, -0.02] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'xray',
      topLidOpen: true,
      showDimensions: false,
      showSolarUPS: true,
      showThermalOverlay: true,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['sht45', 'bme680', 'mlx90640', 'hmi', 'esp32'],
    },
  },
  {
    id: 6,
    kicker: '/ 04 /  SCOPE OF THE STUDY & ENCLOSURE CAD',
    title: 'Core Development Goals & Prototype Enclosure',
    subtitle: 'Workstation-scale microwave-sized cabinet (610mm W × 790mm H × 550mm D) from Solid Edge CAD',
    layout: 'scope',
    cards: [
      {
        title: 'IoT Automation',
        body: 'Dual-MCU architecture (ESP32-S3 Master + ESP32-WROOM-32 Slave) automating a closed-loop 14-day max weather simulation cycle.',
        tone: 'teal',
      },
      {
        title: 'Mold Prevention',
        body: 'Rockwool-insulated 4.5mm mirror aluminum chamber with active 12V exhaust ventilation and 30-min post-drying aeration.',
        tone: 'amber',
      },
      {
        title: 'Artisan Quality',
        body: '6mm UV-filtering tempered glass viewing port, side tray slide rails, and non-volatile SPIFFS batch profiling.',
        tone: 'teal',
      },
    ],
    cameraPreset: { position: [1.22, 1.02, 1.28], target: [0.0, 0.82, 0.0] },
    scenePreset: {
      doorOpen: true,
      cutawayMode: 'solid',
      topLidOpen: false,
      showDimensions: true,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: true,
      cheOn: false,
      fanMode: 'off',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['enclosure'],
    },
  },
  {
    id: 7,
    kicker: 'FEATURE 1  /  MAIN HEATING CHAMBER',
    title: 'Artificial Sun-Baking & VOC Tracking',
    subtitle: 'Decoupled light & gentle base heat governed by real-time Bosch BME680 acetic acid telemetry',
    layout: 'feature1',
    cards: [
      {
        title: '75W Halogen UVA/UVB Bulb (Left Bay)',
        body: 'Triggers biochemical polyphenol oxidation & authentic chocolate flavor reactions during "Daytime" sun-baking.',
        tone: 'amber',
      },
      {
        title: '50W Ceramic Heat Emitter (Right Bay)',
        body: 'Lightless pure IR warmth during "Passing Cloud" and "Nighttime" resting so beans stay warm without scorching.',
        tone: 'teal',
      },
      {
        title: 'BME680 Dynamic Override',
        body: 'Monitors exhaust acetic acid VOCs. Sudden vapor drop signals pore constriction → forces "Passing Cloud" resting.',
        tone: 'amber',
      },
    ],
    cameraPreset: { position: [0.22, 0.88, 1.05], target: [0.0, 0.78, -0.02] },
    scenePreset: {
      doorOpen: true,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['halogen', 'che', 'bme680'],
    },
  },
  {
    id: 8,
    kicker: 'FEATURE 2  /  SPATIAL THERMOGRAPHY',
    title: 'Thermal Matrix Mapping',
    subtitle: 'Ceiling-mounted Melexis MLX90640 (32×24 = 768 pts) on isolated I2C Bus 2 with Bilinear Interpolation',
    layout: 'feature2',
    bullets: [
      {
        heading: '32×24 Thermal Grid Capture',
        text: '110°×75° wide-angle IR array scans the entire cacao bed without physical probe interference.',
      },
      {
        heading: 'C++ Bilinear Interpolation',
        text: 'Mathematically blends discrete 32×24 sensor points into a smooth real-time thermal map on the LVGL display.',
      },
      {
        heading: 'Safety Override (>40°C)',
        text: 'Detects localized hotspots in <2 seconds and forces "Passing Cloud" cooling (Halogen OFF, CHE ON, Fan ON).',
      },
    ],
    cameraPreset: { position: [0.46, 1.15, 0.88], target: [0.0, 0.72, 0.0] },
    scenePreset: {
      doorOpen: true,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: true,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['mlx90640'],
    },
  },
  {
    id: 9,
    kicker: 'FEATURE 3  /  LOCAL EDGE ANALYTICS',
    title: 'Edge-Computing Moisture Analytics',
    subtitle: 'Sensirion SHT45 (±1.0% RH, ±0.1°C) with internal condensation micro-heater feeds local ESP32 calculus',
    layout: 'feature3',
    cards: [
      {
        title: 'Predictive Derivative Calculus',
        body: 'ESP32 computes real-time moisture drop rate (dM/dt) locally without cloud dependency to project dynamic batch ETA.',
        tone: 'teal',
      },
      {
        title: 'Anti-Condensation Micro-Heater',
        body: 'SHT45 periodically pulses its internal micro-heater to dispel droplets during humid initial drying phases.',
        tone: 'amber',
      },
      {
        title: 'Resource Efficiency',
        body: 'Autonomously terminates the active heating cycle once target moisture (7.0–7.5%) is reached, preventing over-drying.',
        tone: 'teal',
      },
    ],
    cameraPreset: { position: [0.34, 0.92, 0.76], target: [0.0, 0.82, -0.22] },
    scenePreset: {
      doorOpen: true,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: false,
      cheOn: true,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['sht45', 'esp32'],
    },
  },
  {
    id: 10,
    kicker: 'FEATURE 4  /  TOP CONTROL COMPARTMENT',
    title: 'Pre-Flight Diagnostics & One-Touch UX',
    subtitle: 'Isolated upper bay houses ESP32-S3 HMI, ESP32-WROOM-32, 4-Channel Relay, 12V PSU & LM2596',
    layout: 'feature4',
    bullets: [
      {
        heading: 'Single Digital "START" Trigger',
        text: 'One capacitive touch initiates the entire automated cycle — zero temperature dials or timers.',
      },
      {
        heading: '5-Second Pre-Flight Diagnostic',
        text: 'Verifies UART handshake, I2C1 (SHT45, BME680), I2C2 (MLX90640), and relay coils before heating.',
      },
      {
        heading: 'Failsafe Lock',
        text: 'Refuses "blind heating" and alerts the farmer if any sensor bus or wire is damaged.',
      },
    ],
    cameraPreset: { position: [0.58, 1.68, 0.68], target: [0.0, 1.06, 0.02] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'cutaway',
      topLidOpen: true,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: false,
      cheOn: false,
      fanMode: 'off',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['hmi', 'esp32', 'relay', 'psu'],
    },
  },
  {
    id: 11,
    kicker: 'FEATURE 5  /  EXHAUST SUB-SYSTEM',
    title: 'Moisture Extraction & Post-Drying Aeration',
    subtitle: '12V DC 120mm Exhaust Fan + Rear Louvered Grate with inline Bosch BME680 VOC sampling',
    layout: 'feature5',
    cards: [
      {
        title: 'Active Extraction (RH > 60% / High VOC)',
        body: 'Relay 3 actuates the 120mm fan to pull humid air & acetic acid across the bean bed and past the BME680 in the rear grate.',
        tone: 'teal',
      },
      {
        title: '30-Minute Post-Drying Aeration',
        body: 'At cycle completion, heaters turn OFF while the fan runs continuously to cool beans to room temperature and prevent sweating.',
        tone: 'amber',
      },
    ],
    cameraPreset: { position: [-0.88, 0.88, -1.06], target: [0.0, 0.72, -0.22] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: false,
      halogenOn: false,
      cheOn: true,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['fan', 'bme680', 'sht45'],
    },
  },
  {
    id: 12,
    kicker: 'FEATURE 6  /  DUAL-MONITORING & PROFILING',
    title: 'Dual-Monitoring & Artisan Profiling',
    subtitle: 'On-site 7.0" IPS LVGL Canvas + Remote Blynk IoT Mobile Dashboard + SPIFFS Flash Logs',
    layout: 'feature6',
    cards: [
      {
        title: '7.0-Inch LVGL Touch Display',
        body: 'Displays real-time sensor dials and bilinear thermal map offline via hardware-accelerated C structs.',
        tone: 'teal',
      },
      {
        title: 'Blynk IoT Mobile Application',
        body: '2.4 GHz Wi-Fi telemetry syncs live batch curves and pushes completion alerts (<5s delay) to the farmer’s phone.',
        tone: 'amber',
      },
      {
        title: 'SPIFFS Non-Volatile Memory',
        body: 'Logs microclimate curves locally so artisan chocolatiers can trace and replicate top-performing batches.',
        tone: 'teal',
      },
    ],
    cameraPreset: { position: [0.06, 1.14, 0.72], target: [0.0, 1.12, 0.25] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'solid',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: false,
      showThermalOverlay: false,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['hmi', 'esp32'],
    },
  },
  {
    id: 13,
    kicker: 'FEATURE 7  /  UNINTERRUPTIBLE POWER SYSTEM',
    title: 'Hybrid Solar-Grid Power & Blackout Recovery',
    subtitle: 'PowMr 1kW Hybrid Inverter (80A MPPT, <20ms ATS) + 2× 300W 10BB Solar Panels + 2× 12V 150Ah GEL Bank',
    layout: 'feature7',
    bullets: [
      {
        heading: 'Utility Grid Normalcy',
        text: 'Runs on standard 220V AC farm utility grid with solar-preferred MPPT charging.',
      },
      {
        heading: 'Seamless Solar Switch (<20ms ATS)',
        text: 'Transfers to 12V 150Ah GEL battery bank in 10–20 ms during outages — zero ESP32 reboots.',
      },
      {
        heading: 'SPIFFS Blackout Recovery',
        text: 'Saves exact day/hour checkpoint to internal flash so multi-day curing resumes accurately even after total depletion.',
      },
    ],
    cameraPreset: { position: [1.55, 0.92, 1.65], target: [0.22, 0.42, 0.0] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: true,
      showThermalOverlay: false,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['inverter', 'battery', 'solar'],
    },
  },
  {
    id: 14,
    kicker: 'PITCHING DEMO  /  METHODOLOGY & LIVE SIMULATOR',
    title: 'Interactive System Sandbox',
    subtitle: 'Test the Weather Simulation Algorithm, inspect Dual-MCU Pinouts, and explore the ₱49,020 BOM live in 3D',
    layout: 'demo',
    cameraPreset: { position: [1.28, 1.18, 1.38], target: [0.05, 0.72, 0.0] },
    scenePreset: {
      doorOpen: true,
      cutawayMode: 'cutaway',
      topLidOpen: true,
      showDimensions: false,
      showSolarUPS: true,
      showThermalOverlay: true,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: ['halogen', 'che', 'mlx90640', 'sht45', 'bme680', 'fan', 'hmi', 'esp32'],
    },
  },
  {
    id: 15,
    kicker: 'AGRI-TECH 4.0  /  THESIS PROPOSAL',
    title: 'Thank You',
    subtitle: 'Arawmatic: IoT-Integrated Cacao Drying System for Dariano Cacao Farm — From Natural Sun to Intelligent Drying',
    layout: 'thankyou',
    bullets: [
      { heading: 'Proponents', text: 'Christian Emmanuel D. Collo • Danicka E. Dahan • Noreene Bai D. Dela Cruz' },
      { heading: 'Adviser & Institution', text: 'Engr. Kian Angelo L. Abesamis • STI College Calamba • November 2026' },
      { heading: 'Interactive Mode', text: 'Drag to orbit 360°, scroll to zoom, or click any 3D component pin to inspect specs.' },
    ],
    cameraPreset: { position: [1.62, 1.32, 1.82], target: [0.14, 0.70, 0.0] },
    scenePreset: {
      doorOpen: false,
      cutawayMode: 'cutaway',
      topLidOpen: false,
      showDimensions: false,
      showSolarUPS: true,
      showThermalOverlay: true,
      thermalCamActive: true,
      halogenOn: true,
      cheOn: false,
      fanMode: 'extract',
      injectHotspot: false,
      blackoutMode: false,
      highlightIds: [],
    },
  },
];
