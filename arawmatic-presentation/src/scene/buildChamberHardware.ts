import * as THREE from 'three';
import { FanMode } from '../data/slides';

export interface ChamberHardwareController {
  group: THREE.Group;
  fanRotor: THREE.Group;
  halogenLight: THREE.SpotLight;
  cheLight: THREE.PointLight;
  update: (opts: {
    halogenOn: boolean;
    cheOn: boolean;
    fanMode: FanMode;
    thermalCamActive: boolean;
    timeSec: number;
    dt: number;
  }) => void;
}

export function buildChamberHardware(): ChamberHardwareController {
  const group = new THREE.Group();
  group.name = 'ChamberHardwareGroup';

  const register = (obj: THREE.Object3D, id: string) => {
    obj.userData.componentId = id;
    obj.traverse((c) => {
      c.userData.componentId = id;
    });
  };

  // --- Ceiling Recessed Bulkhead (y = 0.96 .. 1.00) ---
  const ceilingPlateMat = new THREE.MeshStandardMaterial({
    color: 0xadb7be,
    metalness: 0.72,
    roughness: 0.32,
  });
  const ceilingPlate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.016, 0.46), ceilingPlateMat);
  ceilingPlate.position.set(0, 0.985, 0);
  group.add(ceilingPlate);

  const socketMat = new THREE.MeshStandardMaterial({
    color: 0xe6e1d8, // Ceramic porcelain E27
    roughness: 0.55,
    metalness: 0.08,
  });

  // 1) LEFT BAY: 75W Halogen UVA/UVB Basking Bulb (x = -0.155, y = 0.94, z = 0.02)
  const halogenGroup = new THREE.Group();
  halogenGroup.position.set(-0.155, 0.955, 0.02);

  const halSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.036, 20), socketMat);
  halSocket.position.y = 0.025;
  halogenGroup.add(halSocket);

  const halReflectorMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8de,
    metalness: 0.85,
    roughness: 0.18,
    side: THREE.DoubleSide,
  });
  const halReflector = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.022, 0.048, 24, 1, true),
    halReflectorMat
  );
  halReflector.position.y = -0.012;
  halogenGroup.add(halReflector);

  const halLensMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: 0xffe49c,
    emissiveIntensity: 0.1,
    roughness: 0.15,
    metalness: 0.1,
  });
  const halLens = new THREE.Mesh(new THREE.CircleGeometry(0.044, 24), halLensMat);
  halLens.rotation.x = Math.PI / 2;
  halLens.position.y = -0.034;
  halogenGroup.add(halLens);

  // Protective wire mesh ring
  const guardRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.047, 0.0025, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.8 })
  );
  guardRing.rotation.x = Math.PI / 2;
  guardRing.position.y = -0.036;
  halogenGroup.add(guardRing);

  register(halogenGroup, 'halogen');
  group.add(halogenGroup);

  const halogenLight = new THREE.SpotLight(0xffdfa0, 0, 1.2, Math.PI * 0.34, 0.65, 1.4);
  halogenLight.position.set(-0.155, 0.92, 0.02);
  halogenLight.target.position.set(-0.11, 0.64, 0.02);
  group.add(halogenLight);
  group.add(halogenLight.target);

  // 2) CENTER BAY: Melexis MLX90640 Thermal Camera (x = 0, y = 0.96, z = 0.02)
  const mlxGroup = new THREE.Group();
  mlxGroup.position.set(0, 0.968, 0.02);

  const mlxPcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.006, 0.044),
    new THREE.MeshStandardMaterial({ color: 0x262936, roughness: 0.5, metalness: 0.2 })
  );
  mlxGroup.add(mlxPcb);

  const mlxLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.015, 0.022, 20),
    new THREE.MeshStandardMaterial({ color: 0x16181d, metalness: 0.7, roughness: 0.25 })
  );
  mlxLens.position.y = -0.012;
  mlxGroup.add(mlxLens);

  const mlxEye = new THREE.Mesh(
    new THREE.CircleGeometry(0.009, 16),
    new THREE.MeshStandardMaterial({
      color: 0x102833,
      emissive: 0x4ad6c5,
      emissiveIntensity: 0.9,
      metalness: 0.9,
      roughness: 0.1,
    })
  );
  mlxEye.rotation.x = Math.PI / 2;
  mlxEye.position.y = -0.024;
  mlxGroup.add(mlxEye);

  register(mlxGroup, 'mlx90640');
  group.add(mlxGroup);

  // 3) RIGHT BAY: 50W Ceramic Heat Emitter (CHE) (x = +0.155, y = 0.95, z = 0.02)
  const cheGroup = new THREE.Group();
  cheGroup.position.set(0.155, 0.955, 0.02);

  const cheSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.036, 20), socketMat);
  cheSocket.position.y = 0.025;
  cheGroup.add(cheSocket);

  const cheBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d21,
    emissive: 0xff3b1f,
    emissiveIntensity: 0.0,
    roughness: 0.32,
    metalness: 0.15,
  });
  const cheNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.044, 0.028, 24), cheBodyMat);
  cheNeck.position.y = -0.004;
  cheGroup.add(cheNeck);

  const cheDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.045, 0.016, 24), cheBodyMat);
  cheDisc.position.y = -0.026;
  cheGroup.add(cheDisc);

  // Concentric ceramic heating ring groove visual
  const cheRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.03, 0.003, 10, 24),
    cheBodyMat
  );
  cheRing.rotation.x = Math.PI / 2;
  cheRing.position.y = -0.034;
  cheGroup.add(cheRing);

  register(cheGroup, 'che');
  group.add(cheGroup);

  const cheLight = new THREE.PointLight(0xff5226, 0, 0.8, 1.5);
  cheLight.position.set(0.155, 0.90, 0.02);
  group.add(cheLight);

  // --- Perforated Cacao Tray & ~200 3D Cacao Beans (y = 0.64) ---
  const trayGroup = new THREE.Group();
  trayGroup.position.set(0, 0.64, 0);

  const trayMat = new THREE.MeshStandardMaterial({
    color: 0x768087,
    metalness: 0.72,
    roughness: 0.38,
  });
  const trayBase = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.008, 0.42), trayMat);
  trayBase.receiveShadow = true;
  trayBase.castShadow = true;
  trayGroup.add(trayBase);

  // Tray side walls
  const wallFB = new THREE.BoxGeometry(0.50, 0.026, 0.01);
  const wFront = new THREE.Mesh(wallFB, trayMat);
  wFront.position.set(0, 0.012, 0.21);
  trayGroup.add(wFront);
  const wBack = new THREE.Mesh(wallFB, trayMat);
  wBack.position.set(0, 0.012, -0.21);
  trayGroup.add(wBack);

  const wallLR = new THREE.BoxGeometry(0.01, 0.026, 0.42);
  const wLeft = new THREE.Mesh(wallLR, trayMat);
  wLeft.position.set(-0.245, 0.012, 0);
  trayGroup.add(wLeft);
  const wRight = new THREE.Mesh(wallLR, trayMat);
  wRight.position.set(0.245, 0.012, 0);
  trayGroup.add(wRight);

  // Instanced 3D Cacao Beans (~200 beans distributed evenly across the bed)
  const beanCount = 204;
  const beanGeo = new THREE.SphereGeometry(0.014, 10, 8);
  beanGeo.scale(1.35, 0.58, 0.84); // authentic cacao bean almond/ovoid shape

  const beanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.06,
  });
  const beansMesh = new THREE.InstancedMesh(beanGeo, beanMat, beanCount);
  beansMesh.castShadow = true;
  beansMesh.receiveShadow = true;

  const beanCoords: { x: number; z: number; baseColor: THREE.Color; phase: number }[] = [];
  const dummy = new THREE.Object3D();
  const basePalette = [0x4c2b1a, 0x5d3520, 0x3e2214, 0x6b3e24, 0x522e1b];

  // Deterministic pseudo-random layout so beans look naturally piled in the tray
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < beanCount; i++) {
    const col = i % 17;
    const row = Math.floor(i / 17);
    const x = -0.205 + (col / 16) * 0.41 + (rand() - 0.5) * 0.016;
    const z = -0.17 + (row / 11) * 0.34 + (rand() - 0.5) * 0.016;
    const y = 0.012 + (rand() * 0.005);

    dummy.position.set(x, y, z);
    dummy.rotation.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);
    const s = 0.85 + rand() * 0.35;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    beansMesh.setMatrixAt(i, dummy.matrix);

    const colHex = basePalette[Math.floor(rand() * basePalette.length)];
    const c = new THREE.Color(colHex);
    beansMesh.setColorAt(i, c);
    beanCoords.push({ x, z, baseColor: c.clone(), phase: rand() * Math.PI * 2 });
  }
  beansMesh.instanceMatrix.needsUpdate = true;
  if (beansMesh.instanceColor) beansMesh.instanceColor.needsUpdate = true;

  trayGroup.add(beansMesh);
  group.add(trayGroup);

  // --- Rear Wall Hardware: SHT45 + 120mm Exhaust Fan + Rear Louver & Bosch BME680 ---
  // 1) Sensirion SHT45 (y = 0.86, z = -0.248) behind mesh window above fan
  const shtGroup = new THREE.Group();
  shtGroup.position.set(0, 0.86, -0.246);

  const shtGrate = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.044, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x3b4248, metalness: 0.7, roughness: 0.35 })
  );
  shtGroup.add(shtGrate);

  const shtPcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.028, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.4 })
  );
  shtPcb.position.z = -0.006;
  shtGroup.add(shtPcb);

  const shtChip = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.012, 0.004),
    new THREE.MeshStandardMaterial({ color: 0xd4d4d8, emissive: 0x4ad6c5, emissiveIntensity: 0.35 })
  );
  shtChip.position.z = 0.005;
  shtGroup.add(shtChip);

  register(shtGroup, 'sht45');
  group.add(shtGroup);

  // 2) 12V DC 120mm Exhaust Fan (y = 0.70, z = -0.262)
  const fanGroup = new THREE.Group();
  fanGroup.position.set(0, 0.70, -0.262);

  const fanFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.45, metalness: 0.3 });
  // Square outer shroud (4 bars around circular bore)
  const shroudTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.026), fanFrameMat);
  shroudTop.position.y = 0.062;
  fanGroup.add(shroudTop);
  const shroudBot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.026), fanFrameMat);
  shroudBot.position.y = -0.062;
  fanGroup.add(shroudBot);
  const shroudL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.108, 0.026), fanFrameMat);
  shroudL.position.x = -0.062;
  fanGroup.add(shroudL);
  const shroudR = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.108, 0.026), fanFrameMat);
  shroudR.position.x = 0.062;
  fanGroup.add(shroudR);

  // Rotating 7-blade rotor
  const fanRotor = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.018, 16), fanFrameMat);
  hub.rotation.x = Math.PI / 2;
  fanRotor.add(hub);

  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.4, metalness: 0.35 });
  for (let b = 0; b < 7; b++) {
    const bladeHolder = new THREE.Group();
    bladeHolder.rotation.z = (b / 7) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.004), bladeMat);
    blade.position.set(0.032, 0, 0);
    blade.rotation.x = 0.45;
    bladeHolder.add(blade);
    fanRotor.add(bladeHolder);
  }
  fanGroup.add(fanRotor);
  register(fanGroup, 'fan');
  group.add(fanGroup);

  // 3) Rear Louvered Exhaust Grate + Bosch BME680 VOC Sensor inside airstream (z = -0.285)
  const louverGroup = new THREE.Group();
  louverGroup.position.set(0, 0.70, -0.285);

  const louverFrameMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.5, metalness: 0.4 });
  const lTop = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.012, 0.014), louverFrameMat);
  lTop.position.y = 0.068;
  louverGroup.add(lTop);
  const lBot = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.012, 0.014), louverFrameMat);
  lBot.position.y = -0.068;
  louverGroup.add(lBot);
  const lLeft = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.13, 0.014), louverFrameMat);
  lLeft.position.x = -0.066;
  louverGroup.add(lLeft);
  const lRight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.13, 0.014), louverFrameMat);
  lRight.position.x = 0.066;
  louverGroup.add(lRight);

  // 4 horizontal louver slats
  [-0.036, -0.012, 0.012, 0.036].forEach((ly) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.005, 0.012), louverFrameMat);
    slat.position.y = ly;
    slat.rotation.x = 0.35;
    louverGroup.add(slat);
  });

  // Bosch BME680 breakout board mounted right in the exhaust airstream (Screenshot 6813)
  const bmePcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.026, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.45 })
  );
  bmePcb.position.set(0, 0, -0.002);
  louverGroup.add(bmePcb);

  const bmeCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.01, 0.01, 0.005),
    new THREE.MeshStandardMaterial({
      color: 0xd9c28c,
      metalness: 0.8,
      roughness: 0.2,
      emissive: 0xe5a94c,
      emissiveIntensity: 0.45,
    })
  );
  bmeCap.position.set(0, 0, -0.006);
  louverGroup.add(bmeCap);

  register(louverGroup, 'bme680');
  group.add(louverGroup);

  const tempCol = new THREE.Color();
  const uvTint = new THREE.Color(0xd19cff);
  const sunTint = new THREE.Color(0xf5b841);
  const cheTint = new THREE.Color(0xff5b2e);

  function update({
    halogenOn,
    cheOn,
    fanMode,
    thermalCamActive,
    timeSec,
    dt,
  }: {
    halogenOn: boolean;
    cheOn: boolean;
    fanMode: FanMode;
    thermalCamActive: boolean;
    timeSec: number;
    dt: number;
  }) {
    // Halogen bulb emissive & spotlight
    halLensMat.emissiveIntensity = halogenOn ? 2.4 + Math.sin(timeSec * 4) * 0.12 : 0.08;
    halogenLight.intensity = halogenOn ? 2.8 : 0;

    // CHE non-luminous IR glow & gentle point light
    const chePulse = 0.55 + Math.sin(timeSec * 2.4) * 0.18;
    cheBodyMat.emissiveIntensity = cheOn ? chePulse : 0;
    cheLight.intensity = cheOn ? 1.15 * chePulse : 0;

    // MLX90640 indicator glow
    mlxEye.material.emissiveIntensity = thermalCamActive ? 1.3 + Math.sin(timeSec * 5) * 0.3 : 0.15;

    // Fan rotation
    const rpmSpeed = fanMode === 'aeration' ? 22 : fanMode === 'extract' ? 12 : 0.6;
    fanRotor.rotation.z -= dt * rpmSpeed;

    // Dynamic Cacao Bean surface reaction when UV bulb or CHE is heating!
    for (let i = 0; i < beanCount; i++) {
      const b = beanCoords[i];
      tempCol.copy(b.baseColor);

      if (halogenOn) {
        // Proximity to left-mounted Halogen UVA/UVB bulb (x = -0.155)
        const dist = Math.hypot(b.x + 0.13, b.z - 0.02);
        const exposure = Math.max(0, 1 - dist / 0.38);
        const shimmer = 0.5 + 0.5 * Math.sin(timeSec * 3.1 + b.phase);
        tempCol.lerp(sunTint, exposure * 0.34);
        tempCol.lerp(uvTint, exposure * (0.12 + shimmer * 0.14));
      }

      if (cheOn) {
        // Proximity to right-mounted CHE emitter (x = +0.155)
        const dist = Math.hypot(b.x - 0.13, b.z - 0.02);
        const warmth = Math.max(0, 1 - dist / 0.42);
        const irPulse = 0.6 + 0.4 * Math.sin(timeSec * 2.5 + b.phase * 0.5);
        tempCol.lerp(cheTint, warmth * 0.28 * irPulse);
      }

      beansMesh.setColorAt(i, tempCol);
    }
    if (beansMesh.instanceColor) beansMesh.instanceColor.needsUpdate = true;
  }

  return { group, fanRotor, halogenLight, cheLight, update };
}
