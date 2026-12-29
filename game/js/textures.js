import * as THREE from '../vendor/three.module.js';

export function createProceduralTextures() {
  return {
    road2Lane: makeRoadTexture(false),
    road4Lane: makeRoadTexture(true),
    buildingGlass: makeBuildingTexture('glass'),
    buildingConcrete: makeBuildingTexture('concrete'),
    villageWall: makeVillageTexture(),
    terrainGrass: makeTerrainTexture(),
    bridgeDeck: makeBridgeDeckTexture(),
    carbonFiber: makeCarbonTexture()
  };
}

function makeRoadTexture(fourLane = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Rich asphalt base with subtle grain
  ctx.fillStyle = '#25282e';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear tracks
  ctx.fillStyle = 'rgba(15,17,20,0.28)';
  if (fourLane) {
    [95, 165, 347, 417].forEach(x => ctx.fillRect(x - 16, 0, 32, 512));
  } else {
    [140, 372].forEach(x => ctx.fillRect(x - 22, 0, 44, 512));
  }

  // Edge lines (solid white)
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  if (fourLane) {
    // Double yellow center line
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(249, 0, 5, 512);
    ctx.fillRect(258, 0, 5, 512);
    // Dashed lane dividers
    ctx.fillStyle = '#e5e7eb';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(130, y, 5, 32);
      ctx.fillRect(377, y, 5, 32);
    }
  } else {
    // Dashed yellow center
    ctx.fillStyle = '#fbbf24';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(253, y, 6, 34);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBuildingTexture(type) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = type === 'glass' ? '#162030' : '#2a2e38';
  ctx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const padX = 6;
  const padY = 6;
  const w = (256 - padX * (cols + 1)) / cols;
  const h = (512 - padY * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = padX + col * (w + padX);
      const y = padY + r * (h + padY);
      const lit = Math.random();
      if (lit > 0.62) {
        ctx.fillStyle = lit > 0.88 ? '#fde68a' : (lit > 0.75 ? '#93c5fd' : '#e0f2fe');
      } else {
        ctx.fillStyle = type === 'glass' ? '#24344d' : '#1b1f27';
      }
      ctx.fillRect(x, y, w, h);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeVillageTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d6ccc2';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle plaster & timber framing
  ctx.fillStyle = '#5c4033';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 242, 256, 14);
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  // Warm windows
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(46, 70, 56, 68);
  ctx.fillRect(154, 70, 56, 68);
  ctx.strokeStyle = '#3e2723';
  ctx.lineWidth = 6;
  ctx.strokeRect(46, 70, 56, 68);
  ctx.strokeRect(154, 70, 56, 68);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTerrainTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#354f32';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const g = 58 + Math.floor(Math.random() * 38);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.7)},${g},${Math.floor(g * 0.55)})`;
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBridgeDeckTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#333842';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 32, 512);
  ctx.fillRect(480, 0, 32, 512);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(250, 0, 12, 512);
  ctx.fillStyle = '#e5e7eb';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(140, y, 6, 36);
    ctx.fillRect(366, y, 6, 36);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCarbonTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#141619';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#22262b';
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      if ((x + y) % 16 === 0) ctx.fillRect(x, y, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEnvironmentMap(renderer) {
  // Generates a crisp procedural HDR-like environment map for realistic PBR car paint reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(50, 32, 16);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1e3a8a');
  grad.addColorStop(0.35, '#60a5fa');
  grad.addColorStop(0.49, '#fed7aa');
  grad.addColorStop(0.51, '#334155');
  grad.addColorStop(1.0, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Bright sun disc & studio highlight strips for crisp car body reflections
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(380, 95, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(40, 60, 140, 10);
  ctx.fillRect(260, 50, 160, 8);

  const envTex = new THREE.CanvasTexture(canvas);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;

  const skyMat = new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  const rt = pmrem.fromScene(envScene, 0.02);
  pmrem.dispose();
  envTex.dispose();
  skyGeo.dispose();
  skyMat.dispose();
  return rt.texture;
}
