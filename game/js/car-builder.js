import * as THREE from '../vendor/three.module.js';
import { PAINT_FINISHES, WHEEL_STYLES } from './cars-data.js';

export function buildCarMesh(carSpec, config, options = {}) {
  const { isPlayer = false, isTraffic = false } = options;
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group(); // Pivots for pitch/roll suspension
  root.add(bodyGroup);

  const { w, h, l, wheelR, wheelW, clearance } = carSpec.dims;
  const finish = PAINT_FINISHES.find(f => f.id === config.finish) || PAINT_FINISHES[1];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.color || carSpec.defaultColor),
    metalness: finish.metalness,
    roughness: finish.roughness,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.4
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.42,
    metalness: 0.35
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1320,
    metalness: 0.1,
    roughness: 0.05,
    transparent: true,
    opacity: isPlayer ? 0.42 : 0.72,
    envMapIntensity: 1.8
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    metalness: 0.95,
    roughness: 0.1
  });

  const isSUV = carSpec.category === 'SUV';
  const isWedge = carSpec.style === 'wedge' || carSpec.style === 'hypercar' || carSpec.style === 'supercar';
  const bodyBottom = clearance + wheelR * 0.35;
  const lowerH = (h - clearance) * (isSUV ? 0.56 : 0.46);
  const cabinH = (h - clearance) * (isSUV ? 0.44 : 0.48);

  // Lower chassis
  const chassisGeo = new THREE.BoxGeometry(w, lowerH, l);
  const chassis = new THREE.Mesh(chassisGeo, paintMat);
  chassis.position.y = bodyBottom + lowerH / 2;
  chassis.castShadow = !isTraffic;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Front aerodynamic nose / hood slope
  const noseLen = l * (isWedge ? 0.30 : 0.26);
  const noseGeo = new THREE.BoxGeometry(w * 0.96, lowerH * 0.72, noseLen);
  const nose = new THREE.Mesh(noseGeo, paintMat);
  nose.position.set(0, bodyBottom + lowerH * 0.42, l / 2 - noseLen / 2 + 0.05);
  nose.rotation.x = isWedge ? 0.18 : 0.08;
  nose.castShadow = !isTraffic;
  bodyGroup.add(nose);

  // Front splitter & rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.07, 0.45), carbonMat);
  splitter.position.set(0, bodyBottom + 0.03, l / 2 - 0.12);
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.14, 0.35), carbonMat);
  diffuser.position.set(0, bodyBottom + 0.07, -l / 2 + 0.12);
  bodyGroup.add(diffuser);

  // Cabin / Greenhouse
  const cabinLen = l * (isSUV ? 0.62 : isWedge ? 0.44 : 0.48);
  const cabinZ = isSUV ? -l * 0.08 : isWedge ? 0.08 : -0.12;
  const cabinW = w * (isSUV ? 0.90 : 0.80);

  // Roof + pillars (hollow-friendly for cockpit camera!)
  const roofY = bodyBottom + lowerH + cabinH;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.92, 0.08, cabinLen * 0.72), paintMat);
  roof.position.set(0, roofY, cabinZ - 0.05);
  roof.castShadow = !isTraffic;
  bodyGroup.add(roof);

  // Windshield (angled)
  const wsLen = Math.hypot(cabinH, cabinLen * 0.28);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.90, 0.04, wsLen), glassMat);
  ws.position.set(0, bodyBottom + lowerH + cabinH * 0.5, cabinZ + cabinLen * 0.36);
  ws.rotation.x = Math.atan2(cabinH, cabinLen * 0.28);
  bodyGroup.add(ws);

  // Rear window
  const rw = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.04, wsLen * 0.95), glassMat);
  rw.position.set(0, bodyBottom + lowerH + cabinH * 0.5, cabinZ - cabinLen * 0.38);
  rw.rotation.x = -Math.atan2(cabinH, cabinLen * 0.28);
  bodyGroup.add(rw);

  // Side windows
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.04, cabinH * 0.82, cabinLen * 0.68), glassMat);
    sw.position.set(side * (cabinW / 2 - 0.02), bodyBottom + lowerH + cabinH * 0.45, cabinZ);
    bodyGroup.add(sw);

    // Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.14), paintMat);
    mirror.position.set(side * (w / 2 + 0.06), bodyBottom + lowerH + 0.12, cabinZ + cabinLen * 0.28);
    bodyGroup.add(mirror);
  }

  // Headlights (emissive LED bars)
  const headMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.20, 0.09, 0.08), headMat);
    hl.position.set(side * (w * 0.34), bodyBottom + lowerH * 0.55, l / 2 + 0.01);
    bodyGroup.add(hl);
  }

  // Taillights (brighten on brake!)
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.26, 0.09, 0.08), tailMat);
    tl.position.set(side * (w * 0.32), bodyBottom + lowerH * 0.62, -l / 2 - 0.01);
    bodyGroup.add(tl);
  }

  // Twin/Quad exhaust tips + Nitro flames
  const nitroFlames = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 8), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * (w * 0.24), bodyBottom + 0.10, -l / 2 - 0.04);
    bodyGroup.add(pipe);

    if (isPlayer) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.75, 8), flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(side * (w * 0.24), bodyBottom + 0.10, -l / 2 - 0.42);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }
  }

  // Spoiler
  const spoilerY = bodyBottom + lowerH + 0.02;
  const spoilerZ = -l / 2 + 0.22;
  if (config.spoiler === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.07, 0.18), carbonMat);
    lip.position.set(0, spoilerY + 0.03, spoilerZ);
    bodyGroup.add(lip);
  } else if (config.spoiler === 'street' || config.spoiler === 'gt') {
    const wingH = config.spoiler === 'gt' ? 0.34 : 0.18;
    const wingW = config.spoiler === 'gt' ? w * 1.04 : w * 0.92;
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, wingH, 0.18), carbonMat);
      strut.position.set(side * (w * 0.28), spoilerY + wingH / 2, spoilerZ);
      bodyGroup.add(strut);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.06, 0.30), carbonMat);
    blade.position.set(0, spoilerY + wingH, spoilerZ - 0.04);
    blade.rotation.x = 0.12;
    bodyGroup.add(blade);
  } else if (config.spoiler === 'rally') {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.84, 0.10, cabinLen * 0.60), carbonMat);
    rack.position.set(0, roofY + 0.09, cabinZ - 0.05);
    bodyGroup.add(rack);
  }

  // First-person Cockpit Interior (steering wheel + digital dash)
  let steeringWheel = null;
  if (isPlayer) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.84, 0.24, 0.38), carbonMat);
    dash.position.set(0, bodyBottom + lowerH + 0.02, cabinZ + cabinLen * 0.26);
    bodyGroup.add(dash);

    const cluster = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4 })
    );
    cluster.position.set(-0.28, bodyBottom + lowerH + 0.08, cabinZ + cabinLen * 0.08);
    cluster.rotation.y = Math.PI;
    bodyGroup.add(cluster);

    steeringWheel = new THREE.Group();
    steeringWheel.position.set(-0.28, bodyBottom + lowerH + 0.06, cabinZ + cabinLen * 0.02);
    steeringWheel.rotation.x = -0.35;

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 18), carbonMat);
    steeringWheel.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.028, 0.02), chromeMat);
    steeringWheel.add(spoke);
    const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), paintMat);
    centerCap.rotation.x = Math.PI / 2;
    steeringWheel.add(centerCap);
    bodyGroup.add(steeringWheel);
  }

  // Headlight SpotLight (player only for performance)
  let headSpot = null;
  if (isPlayer) {
    headSpot = new THREE.SpotLight(0xe0f2fe, 0, 75, Math.PI / 4.5, 0.45, 1.3);
    headSpot.position.set(0, bodyBottom + lowerH * 0.6, l / 2);
    const target = new THREE.Object3D();
    target.position.set(0, 0.2, l / 2 + 22);
    bodyGroup.add(target);
    headSpot.target = target;
    bodyGroup.add(headSpot);
  }

  // 4 Wheels
  const wheelStyle = WHEEL_STYLES.find(ws => ws.id === config.wheelStyle) || WHEEL_STYLES[0];
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.rimColor || '#d9d9d9'),
    metalness: 0.88,
    roughness: 0.18
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.86, metalness: 0.05 });

  const wheels = [];
  const frontPivots = [];
  const wheelPositions = [
    { x: -w / 2 + wheelW * 0.35, z: l * 0.31, front: true },
    { x: w / 2 - wheelW * 0.35, z: l * 0.31, front: true },
    { x: -w / 2 + wheelW * 0.35, z: -l * 0.31, front: false },
    { x: w / 2 - wheelW * 0.35, z: -l * 0.31, front: false }
  ];

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wheelR, wp.z);
    root.add(pivot);
    if (wp.front) frontPivots.push(pivot);

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);
    wheels.push(spinGroup);

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = !isTraffic;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, wheelW + 0.015, 14), rimMat);
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    // Spokes
    const spokeCount = wheelStyle.spokes;
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(wheelW + 0.025, wheelR * 0.12, wheelR * 1.15), rimMat);
      sp.rotation.x = ang;
      spinGroup.add(sp);
    }
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontPivots,
    steeringWheel,
    tailMat,
    headSpot,
    nitroFlames,
    cockpitPos: new THREE.Vector3(-0.28, bodyBottom + lowerH + cabinH * 0.56, cabinZ - 0.18),
    hoodPos: new THREE.Vector3(0, bodyBottom + lowerH + 0.15, l * 0.25)
  };
}
