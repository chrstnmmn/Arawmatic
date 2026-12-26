import * as THREE from 'three';
import { FanMode } from '../data/slides';
import { HmiTextureController } from './hmiTexture';

export interface TopCompartmentController {
  group: THREE.Group;
  update: (opts: {
    topLidOpen: boolean;
    halogenOn: boolean;
    cheOn: boolean;
    fanMode: FanMode;
    timeSec: number;
    dt: number;
  }) => void;
}

export function buildTopCompartment(hmiTex: HmiTextureController): TopCompartmentController {
  const group = new THREE.Group();
  group.name = 'TopCompartmentGroup';

  const register = (obj: THREE.Object3D, id: string) => {
    obj.userData.componentId = id;
    obj.traverse((c) => {
      c.userData.componentId = id;
    });
  };

  // Liftable / fadeable Top Lid (hinged at rear z = -0.275, y = 1.23)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.232, -0.275);
  const lidMat = new THREE.MeshStandardMaterial({
    color: 0x626c74,
    metalness: 0.72,
    roughness: 0.34,
    transparent: true,
    opacity: 1,
  });
  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.014, 0.55), lidMat);
  lidMesh.position.set(0, 0, 0.275);
  lidMesh.castShadow = true;
  lidPivot.add(lidMesh);
  group.add(lidPivot);

  // 1) Front Panel: ESP32-S3 7.0" Capacitive Touch HMI Display Module (y = 1.12, z = 0.273)
  const hmiGroup = new THREE.Group();
  hmiGroup.position.set(0, 1.12, 0.273);

  const hmiFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.14, 0.014),
    new THREE.MeshStandardMaterial({ color: 0x121518, roughness: 0.3, metalness: 0.4 })
  );
  hmiGroup.add(hmiFrame);

  const hmiScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.214, 0.122),
    new THREE.MeshBasicMaterial({ map: hmiTex.texture })
  );
  hmiScreen.position.z = 0.008;
  hmiGroup.add(hmiScreen);

  register(hmiGroup, 'hmi');
  group.add(hmiGroup);

  // 2) Interior Rear-Right: 12V 5A Industrial PSU (S-60-12) + LM2596 Buck Converter
  const psuGroup = new THREE.Group();
  psuGroup.position.set(0.155, 1.052, -0.105);

  const psuBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.115, 0.068, 0.165),
    new THREE.MeshStandardMaterial({ color: 0xc9d0d6, metalness: 0.78, roughness: 0.35 })
  );
  psuGroup.add(psuBody);

  // Perforated honeycomb visual strips
  const psuStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.117, 0.036, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x454e54, roughness: 0.7 })
  );
  psuStrip.position.y = 0.008;
  psuGroup.add(psuStrip);

  // Blue LM2596 Buck Converter adjacent to PSU
  const buckPcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.006, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x1653a6, roughness: 0.4 })
  );
  buckPcb.position.set(-0.095, -0.025, 0.02);
  psuGroup.add(buckPcb);

  const buckCoil = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.012, 0.014),
    new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.5 })
  );
  buckCoil.position.set(-0.095, -0.016, 0.02);
  psuGroup.add(buckCoil);

  // Inline 5A AC Fuse holder (yellow/black cylinder)
  const fuseHolder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.042, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.45 })
  );
  fuseHolder.rotation.z = Math.PI / 2;
  fuseHolder.position.set(-0.09, -0.022, -0.04);
  psuGroup.add(fuseHolder);

  register(psuGroup, 'psu');
  group.add(psuGroup);

  // 3) Interior Front-Center: ESP32-WROOM-32 Slave Controller Board
  const espGroup = new THREE.Group();
  espGroup.position.set(0.035, 1.022, 0.085);

  const espPcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.006, 0.034),
    new THREE.MeshStandardMaterial({ color: 0x181c20, roughness: 0.45 })
  );
  espGroup.add(espPcb);

  const espShield = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.007, 0.024),
    new THREE.MeshStandardMaterial({ color: 0xcad2d8, metalness: 0.85, roughness: 0.22 })
  );
  espShield.position.set(-0.012, 0.006, 0);
  espGroup.add(espShield);

  const espLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
  });
  const espLed = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.004, 0.005), espLedMat);
  espLed.position.set(0.018, 0.006, 0.008);
  espGroup.add(espLed);

  register(espGroup, 'esp32');
  group.add(espGroup);

  // 4) Interior Front-Left: 4-Channel 5V Opto-Isolated Relay Module (Screenshot 6812)
  const relayGroup = new THREE.Group();
  relayGroup.position.set(-0.095, 1.022, 0.085);

  const relayPcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.086, 0.006, 0.058),
    new THREE.MeshStandardMaterial({ color: 0x1653a6, roughness: 0.42 })
  );
  relayGroup.add(relayPcb);

  const relayCubeMat = new THREE.MeshStandardMaterial({ color: 0x2277d6, roughness: 0.35 });
  const relayLedMats: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < 4; i++) {
    const rx = -0.028 + i * 0.019;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.018, 0.022), relayCubeMat);
    cube.position.set(rx, 0.012, -0.008);
    relayGroup.add(cube);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.1,
    });
    relayLedMats.push(ledMat);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.004), ledMat);
    led.position.set(rx, 0.005, 0.018);
    relayGroup.add(led);
  }

  register(relayGroup, 'relay');
  group.add(relayGroup);

  // 5) Wire Harnesses inside Top Compartment (UART, I2C, Relay Control)
  const addWire = (pts: [number, number, number][], color: number) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, 0.0026, 6, false),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
    );
    group.add(tube);
  };

  // UART TX/RX (ESP32-WROOM-32 -> ESP32-S3 HMI)
  addWire(
    [
      [0.035, 1.026, 0.10],
      [0.03, 1.035, 0.19],
      [0.0, 1.08, 0.255],
    ],
    0x4ad6c5
  );
  // GPIO Relay bus (ESP32 -> 4-Ch Relay)
  addWire(
    [
      [0.01, 1.026, 0.085],
      [-0.03, 1.032, 0.095],
      [-0.06, 1.026, 0.095],
    ],
    0xf5b841
  );
  // 5V Power rail (LM2596 -> ESP32 & Relay)
  addWire(
    [
      [0.06, 1.03, -0.08],
      [0.05, 1.028, 0.01],
      [0.035, 1.026, 0.068],
    ],
    0xef4444
  );

  let currentLidAngle = 0;

  function update({
    topLidOpen,
    halogenOn,
    cheOn,
    fanMode,
    timeSec,
    dt,
  }: {
    topLidOpen: boolean;
    halogenOn: boolean;
    cheOn: boolean;
    fanMode: FanMode;
    timeSec: number;
    dt: number;
  }) {
    const targetAngle = topLidOpen ? 1.12 : 0;
    currentLidAngle += (targetAngle - currentLidAngle) * Math.min(1, dt * 6);
    lidPivot.rotation.x = -currentLidAngle;
    lidMat.opacity = topLidOpen ? 0.35 : 1;
    lidMat.depthWrite = !topLidOpen;

    // ESP32 heartbeat blink
    espLedMat.emissiveIntensity = 0.4 + 1.2 * (0.5 + 0.5 * Math.sin(timeSec * 6));

    // Live Relay LED indicators matching active actuators!
    relayLedMats[0].emissiveIntensity = halogenOn ? 2.0 : 0.06; // Relay 1: Halogen
    relayLedMats[1].emissiveIntensity = cheOn ? 2.0 : 0.06; // Relay 2: CHE
    relayLedMats[2].emissiveIntensity = fanMode !== 'off' ? 2.0 : 0.06; // Relay 3: 12V Fan
    relayLedMats[3].emissiveIntensity = 0.06; // Spare channel
  }

  return { group, update };
}
