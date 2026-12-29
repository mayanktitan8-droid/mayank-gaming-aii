import * as THREE from '../vendor/three.module.js';

export const WORLD_HALF = 1050;

// Smoothstep helper
function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// River runs North-South at x = 420, width ~130m
export function isRiverX(x) {
  return x > 350 && x < 490;
}

// Terrain heightmap (deterministic, fast, flat in city & along major highways)
export function getTerrainHeight(x, z) {
  // Riverbed depression around x = 420
  const distRiver = Math.abs(x - 420);
  if (distRiver < 85) {
    const t = 1 - smoothstep(45, 85, distRiver);
    return -5.5 * t;
  }

  // City basin flat
  const distCity = Math.max(Math.abs(x), Math.abs(z));
  if (distCity < 340) return 0;

  // Keep highway ring & main east-west corridors flat
  const nearHighway =
    Math.abs(Math.abs(x) - 760) < 34 ||
    Math.abs(Math.abs(z) - 760) < 34 ||
    Math.abs(z) < 28 ||
    Math.abs(z + 560) < 26;
  if (nearHighway) return 0;

  let h = 0;

  // Northwest Mountain Range (x < -420, z < -320)
  if (x < -380 && z < -280) {
    const mx = (-x - 380) / 600;
    const mz = (-z - 280) / 600;
    const peak = Math.sin(x * 0.011) * Math.cos(z * 0.011) * 28 + 30;
    const mask = Math.min(1, mx * 1.4) * Math.min(1, mz * 1.4);
    h += Math.max(0, peak * mask);
  }

  // Southwest Hills (x < -420, z > 380)
  if (x < -380 && z > 360) {
    const hill = (Math.sin(x * 0.008 + 1.2) * Math.cos(z * 0.009) + 1) * 14;
    const mask = smoothstep(-380, -560, x) * smoothstep(360, 540, z);
    h += hill * mask;
  }

  // Village gentle rolling hills (x > 540, z > 100)
  if (x > 520 && z > 80) {
    const roll = (Math.sin(x * 0.012) + Math.cos(z * 0.014) + 1.2) * 3.2;
    const mask = smoothstep(520, 620, x) * smoothstep(80, 180, z);
    // Flatten right around village cottages
    const nearVillageRoad = Math.abs(x - 760) < 24 || Math.abs(z - 360) < 24;
    if (!nearVillageRoad) {
      h += roll * mask;
    }
  }

  return h;
}

// Bridge definitions (crossing the river at x = 420)
export const BRIDGES = [
  { z: 0, width: 22, deckHeight: 9.5, spanStart: 340, spanEnd: 500, rampLen: 80, name: 'Grand Suspension Bridge' },
  { z: -560, width: 18, deckHeight: 7.5, spanStart: 340, spanEnd: 500, rampLen: 70, name: 'North Arch Bridge' }
];

export function getSurfaceHeight(x, z) {
  for (const b of BRIDGES) {
    if (Math.abs(z - b.z) <= b.width * 0.52) {
      if (x >= b.spanStart && x <= b.spanEnd) {
        return b.deckHeight;
      }
      if (x >= b.spanStart - b.rampLen && x < b.spanStart) {
        const t = (x - (b.spanStart - b.rampLen)) / b.rampLen;
        return b.deckHeight * smoothstep(0, 1, t);
      }
      if (x > b.spanEnd && x <= b.spanEnd + b.rampLen) {
        const t = 1 - (x - b.spanEnd) / b.rampLen;
        return b.deckHeight * smoothstep(0, 1, t);
      }
    }
  }
  return getTerrainHeight(x, z);
}

// Road network for minimap, traffic, and race routes
export const ROAD_SEGMENTS = [
  // City grid (2-lane & 4-lane)
  { x1: -240, z1: -240, x2: 240, z2: -240, width: 16, lanes: 2 },
  { x1: -240, z1: 0, x2: 240, z2: 0, width: 20, lanes: 4 },
  { x1: -240, z1: 240, x2: 240, z2: 240, width: 16, lanes: 2 },
  { x1: -240, z1: -240, x2: -240, z2: 240, width: 16, lanes: 2 },
  { x1: 0, z1: -240, x2: 0, z2: 240, width: 20, lanes: 4 },
  { x1: 240, z1: -240, x2: 240, z2: 240, width: 16, lanes: 2 },

  // Connectors from City to Outer Highway
  { x1: -760, z1: 0, x2: -240, z2: 0, width: 20, lanes: 4 },
  { x1: 240, z1: 0, x2: 760, z2: 0, width: 20, lanes: 4 }, // Includes Grand Suspension Bridge!
  { x1: 0, z1: -760, x2: 0, z2: -240, width: 20, lanes: 4 },
  { x1: 0, z1: 240, x2: 0, z2: 760, width: 20, lanes: 4 },

  // Outer 4-Lane Highway Loop
  { x1: -760, z1: -760, x2: 760, z2: -760, width: 22, lanes: 4 },
  { x1: 760, z1: -760, x2: 760, z2: 760, width: 22, lanes: 4 },
  { x1: 760, z1: 760, x2: -760, z2: 760, width: 22, lanes: 4 },
  { x1: -760, z1: 760, x2: -760, z2: -760, width: 22, lanes: 4 },

  // North Arch Bridge Expressway
  { x1: 0, z1: -560, x2: 760, z2: -560, width: 18, lanes: 4 },
  { x1: 0, z1: -560, x2: 0, z2: -240, width: 18, lanes: 4 },

  // Village Road Loop (East of River)
  { x1: 560, z1: 360, x2: 960, z2: 360, width: 14, lanes: 2 },
  { x1: 560, z1: 0, x2: 560, z2: 760, width: 14, lanes: 2 }
];

export class WorldBuilder {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.colliders = []; // { minX, maxX, minZ, maxZ, height }
    this.streetLights = []; // emissive bulbs to toggle at night
    this.waterMesh = null;
    this.build();
  }

  build() {
    this.buildTerrain();
    this.buildWater();
    this.buildRoads();
    this.buildBridges();
    this.buildCity();
    this.buildVillage();
    this.buildMountainProps();
    this.buildStreetLamps();
  }

  buildTerrain() {
    const size = 2400;
    const segs = 120;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      if (y < -1) {
        c.set('#3b3a2e'); // riverbed sand
      } else if (Math.abs(x) < 330 && Math.abs(z) < 330) {
        c.set('#2b303a'); // urban concrete/park base
      } else if (y > 28) {
        c.set('#7c8594'); // rocky alpine peak
      } else if (y > 14) {
        c.set('#4a5d43'); // mountain forest
      } else {
        c.set('#3f5e36'); // lush grass
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.terrainGrass,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(170, 2400, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x0a4f6e,
      roughness: 0.12,
      metalness: 0.15,
      transmission: 0.25,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1
    });
    this.waterMesh = new THREE.Mesh(geo, mat);
    this.waterMesh.position.set(420, -1.6, 0);
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);
  }

  buildRoads() {
    this.roadMaterials = [];
    for (const seg of ROAD_SEGMENTS) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);

      // Skip bridge span on flat road (bridge builds its own elevated deck)
      const isBridgeCorridor =
        (Math.abs(seg.z1) < 5 && Math.abs(seg.z2) < 5 && seg.x1 < 420 && seg.x2 > 420) ||
        (Math.abs(seg.z1 + 560) < 5 && Math.abs(seg.z2 + 560) < 5 && seg.x1 < 420 && seg.x2 > 420);

      if (isBridgeCorridor) {
        // Build flat segments on either side of the bridge ramp
        const b = BRIDGES.find(br => Math.abs(br.z - seg.z1) < 10);
        const leftEnd = b.spanStart - b.rampLen;
        const rightStart = b.spanEnd + b.rampLen;
        if (leftEnd > seg.x1) {
          this.addRoadStrip(seg.x1, seg.z1, leftEnd, seg.z2, seg.width, seg.lanes);
        }
        if (seg.x2 > rightStart) {
          this.addRoadStrip(rightStart, seg.z1, seg.x2, seg.z2, seg.width, seg.lanes);
        }
        continue;
      }

      const tex = (seg.lanes === 4 ? this.textures.road4Lane : this.textures.road2Lane).clone();
      tex.needsUpdate = true;
      tex.repeat.set(1, Math.max(1, len / 22));

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.78,
        metalness: 0.08
      });
      this.roadMaterials.push(mat);

      const geo = new THREE.PlaneGeometry(seg.width, len);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((seg.x1 + seg.x2) / 2, 0.06, (seg.z1 + seg.z2) / 2);
      mesh.rotation.y = angle;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  addRoadStrip(x1, z1, x2, z2, width, lanes) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const tex = (lanes === 4 ? this.textures.road4Lane : this.textures.road2Lane).clone();
    tex.needsUpdate = true;
    tex.repeat.set(1, Math.max(1, len / 22));
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.08 });
    this.roadMaterials.push(mat);
    const geo = new THREE.PlaneGeometry(width, len);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x1 + x2) / 2, 0.06, (z1 + z2) / 2);
    mesh.rotation.y = angle;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  buildBridges() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xc1121f, metalness: 0.7, roughness: 0.3 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 });

    for (const b of BRIDGES) {
      const spanLen = b.spanEnd - b.spanStart;
      const deckTex = this.textures.bridgeDeck.clone();
      deckTex.needsUpdate = true;
      deckTex.repeat.set(1, spanLen / 16);
      const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.7, metalness: 0.12 });
      this.roadMaterials.push(deckMat);

      // Main horizontal deck
      const deckGeo = new THREE.BoxGeometry(spanLen, 1.2, b.width);
      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.position.set((b.spanStart + b.spanEnd) / 2, b.deckHeight - 0.6, b.z);
      deck.receiveShadow = true;
      deck.castShadow = true;
      this.scene.add(deck);

      // Side guardrails
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(spanLen, 1.1, 0.5),
          concreteMat
        );
        rail.position.set((b.spanStart + b.spanEnd) / 2, b.deckHeight + 0.55, b.z + side * (b.width / 2 - 0.3));
        this.scene.add(rail);
      }

      // Approach ramps (smoothly sloped boxes)
      for (const dir of [-1, 1]) {
        const rx = dir === -1 ? b.spanStart - b.rampLen / 2 : b.spanEnd + b.rampLen / 2;
        const rampGeo = new THREE.BoxGeometry(b.rampLen, 1.0, b.width);
        const ramp = new THREE.Mesh(rampGeo, deckMat);
        const slopeAngle = Math.atan2(b.deckHeight, b.rampLen);
        ramp.position.set(rx, b.deckHeight / 2 - 0.5, b.z);
        ramp.rotation.z = dir === -1 ? slopeAngle : -slopeAngle;
        ramp.receiveShadow = true;
        this.scene.add(ramp);
      }

      // Suspension towers
      for (const tx of [b.spanStart + 28, b.spanEnd - 28]) {
        for (const side of [-1, 1]) {
          const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 34, 3.2), steelMat);
          tower.position.set(tx, 14, b.z + side * (b.width / 2 + 1.2));
          tower.castShadow = true;
          this.scene.add(tower);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, b.width + 4), steelMat);
        cross.position.set(tx, 29, b.z);
        this.scene.add(cross);
      }

      // Suspension cables
      for (const side of [-1, 1]) {
        const cz = b.z + side * (b.width / 2 + 1.2);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, spanLen * 0.72, 6), cableMat);
        cable.rotation.z = Math.PI / 2;
        cable.position.set((b.spanStart + b.spanEnd) / 2, 24, cz);
        this.scene.add(cable);
      }
    }
  }

  buildCity() {
    const glassMat = new THREE.MeshStandardMaterial({
      map: this.textures.buildingGlass,
      roughness: 0.25,
      metalness: 0.65,
      emissive: new THREE.Color(0x1e293b),
      emissiveIntensity: 0.45
    });
    const concMat = new THREE.MeshStandardMaterial({
      map: this.textures.buildingConcrete,
      roughness: 0.65,
      metalness: 0.2,
      emissive: new THREE.Color(0x111827),
      emissiveIntensity: 0.35
    });

    // City blocks between roads at [-240, 0, 240]
    const blockCenters = [
      [-120, -120], [120, -120],
      [-120, 120], [120, 120],
      [-310, -120], [-310, 120],
      [-120, -310], [120, -310],
      [-120, 310], [120, 310]
    ];

    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (const [bx, bz] of blockCenters) {
      const subOffsets = [
        [-45, -45], [45, -45],
        [-45, 45], [45, 45]
      ];
      for (const [ox, oz] of subOffsets) {
        const w = 34 + rand() * 24;
        const d = 34 + rand() * 24;
        const h = 28 + rand() * 88;
        const x = bx + ox;
        const z = bz + oz;

        const mat = rand() > 0.45 ? glassMat : concMat;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(x, h / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        // Rooftop neon accent on tall towers
        if (h > 75) {
          const neon = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.6, 1.2, d + 0.6),
            new THREE.MeshBasicMaterial({ color: rand() > 0.5 ? 0x00f5d4 : 0xff006e })
          );
          neon.position.set(x, h - 1.5, z);
          this.scene.add(neon);
        }

        this.colliders.push({
          minX: x - w / 2,
          maxX: x + w / 2,
          minZ: z - d / 2,
          maxZ: z + d / 2,
          height: h
        });
      }
    }
  }

  buildVillage() {
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.villageWall, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x9b2226, roughness: 0.75 });

    const houseSpots = [
      [620, 290], [680, 290], [840, 290], [900, 290],
      [620, 430], [680, 430], [840, 430], [900, 430],
      [620, 190], [860, 190], [640, 540], [880, 540]
    ];

    for (const [x, z] of houseSpots) {
      const y = getTerrainHeight(x, z);
      const w = 13;
      const d = 11;
      const h = 7;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.set(x, y + h / 2, z);
      body.castShadow = true;
      body.receiveShadow = true;
      this.scene.add(body);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(9.5, 5, 4), roofMat);
      roof.position.set(x, y + h + 2.5, z);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      this.scene.add(roof);

      this.colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        height: h + 5
      });
    }
  }

  buildMountainProps() {
    // Instanced pine trees across mountains, village outskirts, and parks for 60FPS performance
    const treeCount = 260;
    const trunkGeo = new THREE.CylinderGeometry(0.4, 0.6, 3.5, 5);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.9 });
    const crownGeo = new THREE.ConeGeometry(3.2, 10, 6);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.85 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    crowns.castShadow = true;

    const dummy = new THREE.Object3D();
    let placed = 0;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let attempt = 0; attempt < 900 && placed < treeCount; attempt++) {
      const x = (rand() * 2 - 1) * 980;
      const z = (rand() * 2 - 1) * 980;
      // Avoid city center, river, and highways
      if (Math.abs(x) < 350 && Math.abs(z) < 350) continue;
      if (isRiverX(x)) continue;
      if (Math.abs(Math.abs(x) - 760) < 30 || Math.abs(Math.abs(z) - 760) < 30) continue;
      if (Math.abs(z) < 26 || Math.abs(x) < 26 || Math.abs(z + 560) < 24) continue;

      const y = getTerrainHeight(x, z);
      if (y > 38) continue;

      const s = 0.8 + rand() * 0.9;
      dummy.position.set(x, y + 1.75 * s, z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, y + 7.5 * s, z);
      dummy.updateMatrix();
      crowns.setMatrixAt(placed, dummy.matrix);
      placed++;
    }

    trunks.count = placed;
    crowns.count = placed;
    this.scene.add(trunks);
    this.scene.add(crowns);
  }

  buildStreetLamps() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
    this.lampBulbMat = bulbMat;

    const lampPositions = [];
    for (let x = -240; x <= 240; x += 80) {
      lampPositions.push([x, -12], [x, 12], [x, -252], [x, 252]);
    }
    for (let z = -200; z <= 200; z += 80) {
      lampPositions.push([-12, z], [12, z]);
    }

    const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 7.5, 6);
    const bulbGeo = new THREE.BoxGeometry(0.8, 0.3, 0.4);

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);

    const dummy = new THREE.Object3D();
    lampPositions.forEach(([x, z], idx) => {
      dummy.position.set(x, 3.75, z);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, 7.5, z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
    });

    this.scene.add(poles);
    this.scene.add(bulbs);
  }

  setWetRoads(wetness) {
    // Increase specular reflections on asphalt when raining
    for (const mat of this.roadMaterials) {
      mat.roughness = 0.78 - wetness * 0.58;
      mat.metalness = 0.08 + wetness * 0.35;
    }
  }

  setNightMode(isNight) {
    if (this.lampBulbMat) {
      this.lampBulbMat.color.setHex(isNight ? 0xffe066 : 0x64748b);
    }
  }
}
