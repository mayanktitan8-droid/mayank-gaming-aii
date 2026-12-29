import * as THREE from '../vendor/three.module.js';
import { ROAD_SEGMENTS, getSurfaceHeight } from './world.js';
import { CAR_LIST } from './cars-data.js';
import { buildCarMesh } from './car-builder.js';

const TRAFFIC_COLORS = ['#e2e8f0', '#475569', '#1e40af', '#b91c1c', '#f59e0b', '#0f766e', '#6d28d9'];

export class TrafficManager {
  constructor(scene) {
    this.scene = scene;
    this.vehicles = [];
    this.spawnTraffic(18);
  }

  spawnTraffic(count) {
    const sampleSpecs = [CAR_LIST[0], CAR_LIST[5], CAR_LIST[18], CAR_LIST[19], CAR_LIST[2]];
    for (let i = 0; i < count; i++) {
      const seg = ROAD_SEGMENTS[i % ROAD_SEGMENTS.length];
      const spec = sampleSpecs[i % sampleSpecs.length];
      const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
      const dir = i % 2 === 0 ? 1 : -1;
      const t = (i * 0.37) % 1;

      const mesh = buildCarMesh(spec, {
        color,
        finish: 'gloss',
        wheelStyle: 'sport5',
        rimColor: '#cbd5e1',
        spoiler: 'none'
      }, { isTraffic: true });

      this.scene.add(mesh.root);

      this.vehicles.push({
        seg,
        dir,
        t,
        speed: 14 + (i % 5) * 2.5,
        pos: new THREE.Vector3(),
        heading: 0,
        mesh,
        spec
      });
    }
  }

  update(dt, playerPos, isNight) {
    for (const v of this.vehicles) {
      const dx = v.seg.x2 - v.seg.x1;
      const dz = v.seg.z2 - v.seg.z1;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;

      // Lane offset (right-hand traffic)
      const laneOffset = (v.seg.width * 0.24) * v.dir;
      const rx = -uz * laneOffset;
      const rz = ux * laneOffset;

      const curX = v.seg.x1 + dx * v.t + rx;
      const curZ = v.seg.z1 + dz * v.t + rz;

      // Slow down if player is close ahead
      const distPlayer = Math.hypot(playerPos.x - curX, playerPos.z - curZ);
      const targetSpeed = distPlayer < 16 ? 2 : v.speed;

      v.t += (v.dir * targetSpeed * dt) / len;
      if (v.t > 1) v.t = 0;
      if (v.t < 0) v.t = 1;

      const x = v.seg.x1 + dx * v.t + rx;
      const z = v.seg.z1 + dz * v.t + rz;
      const y = getSurfaceHeight(x, z);

      v.pos.set(x, y, z);
      v.heading = Math.atan2(dx * v.dir, dz * v.dir);

      v.mesh.root.position.copy(v.pos);
      v.mesh.root.rotation.y = v.heading;
      v.mesh.tailMat.color.setHex(distPlayer < 16 ? 0xff2222 : isNight ? 0xef4444 : 0x7f1d1d);

      for (const w of v.mesh.wheels) {
        w.rotation.x += (targetSpeed / v.spec.dims.wheelR) * dt;
      }
    }
  }
}
