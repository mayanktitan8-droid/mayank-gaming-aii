import * as THREE from '../vendor/three.module.js';
import { getSurfaceHeight, WORLD_HALF } from './world.js';

export class CarPhysics {
  constructor(scene) {
    this.scene = scene;
    this.pos = new THREE.Vector3(0, 0, 120);
    this.vel = new THREE.Vector3();
    this.heading = Math.PI; // Facing North (-Z)
    this.steerAngle = 0;
    this.speedKmh = 0;
    this.rpm = 900;
    this.gear = 1; // 1..6, 0=N, -1=R
    this.nitro = 100;
    this.isNitro = false;
    this.isBraking = false;
    this.isDrifting = false;
    this.driftAngleDeg = 0;
    this.wheelSpin = 0;
    this.pitch = 0;
    this.roll = 0;

    // Pooled tire smoke particles
    this.smokePool = [];
    this.smokeIdx = 0;
    this.initSmokePool();
  }

  initSmokePool() {
    const geo = new THREE.SphereGeometry(0.42, 6, 6);
    for (let i = 0; i < 45; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd1d5db,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.smokePool.push({ mesh: m, life: 0, vx: 0, vy: 0, vz: 0 });
    }
  }

  spawnSmoke(x, y, z) {
    const p = this.smokePool[this.smokeIdx];
    this.smokeIdx = (this.smokeIdx + 1) % this.smokePool.length;
    p.life = 0.55;
    p.mesh.position.set(x + (Math.random() - 0.5) * 0.4, y + 0.25, z + (Math.random() - 0.5) * 0.4);
    p.mesh.scale.setScalar(0.7);
    p.mesh.visible = true;
    p.mesh.material.opacity = 0.42;
    p.vx = (Math.random() - 0.5) * 1.5;
    p.vy = 1.2 + Math.random() * 1.2;
    p.vz = (Math.random() - 0.5) * 1.5;
  }

  updateSmoke(dt) {
    for (const p of this.smokePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const s = 0.7 + (0.55 - p.life) * 3.2;
      p.mesh.scale.setScalar(s);
      p.mesh.material.opacity = (p.life / 0.55) * 0.38;
    }
  }

  reset(x = 0, z = 120, heading = Math.PI) {
    this.pos.set(x, getSurfaceHeight(x, z), z);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.steerAngle = 0;
    this.speedKmh = 0;
    this.rpm = 900;
    this.gear = 1;
    this.nitro = 100;
    this.pitch = 0;
    this.roll = 0;
  }

  update(dt, input, carSpec, carConfig, carVisual, colliders, trafficVehicles, wetness = 0) {
    const upg = carConfig.upgrades || { engine: 1, turbo: 1, tires: 1, brakes: 1 };

    // Effective stats with upgrades (each level +5-7%)
    const maxSpeedMs = (carSpec.topSpeed * (1 + (upg.engine - 1) * 0.055)) / 3.6;
    const accelForce = (carSpec.accel * 3.4) * (1 + (upg.engine - 1) * 0.07);
    const gripBase = (carSpec.handling * 0.95) * (1 + (upg.tires - 1) * 0.065) * (1 - wetness * 0.16);
    const brakeForce = 32 * (1 + (upg.brakes - 1) * 0.08);
    const nitroPower = 1.42 + (upg.turbo - 1) * 0.08;

    // Forward and Right unit vectors in XZ plane
    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    // Project velocity onto car local axes
    let fwdSpeed = this.vel.x * fwdX + this.vel.z * fwdZ;
    let latSpeed = this.vel.x * rightX + this.vel.z * rightZ;

    // Smooth steering input
    const targetSteer = input.steer * (0.58 - Math.min(0.32, Math.abs(fwdSpeed) / 140));
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 10);

    // Nitro handling
    this.isNitro = input.nitro && this.nitro > 1 && input.throttle > 0.1;
    if (this.isNitro) {
      this.nitro = Math.max(0, this.nitro - dt * 22);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 5.5);
    }

    // Throttle, Brake, and Automatic Reverse
    let driveAccel = 0;
    this.isBraking = false;

    if (input.throttle > 0) {
      const speedRatio = Math.max(0, fwdSpeed / maxSpeedMs);
      const torqueCurve = Math.max(0.18, 1 - speedRatio * 0.82);
      driveAccel = input.throttle * accelForce * torqueCurve * (this.isNitro ? nitroPower : 1);
      if (fwdSpeed < -1) {
        driveAccel = brakeForce; // braking from reverse
        this.isBraking = true;
      }
    } else if (input.brake > 0) {
      if (fwdSpeed > 1.2) {
        driveAccel = -brakeForce * input.brake;
        this.isBraking = true;
      } else {
        // Reverse gear!
        driveAccel = -accelForce * 0.55 * input.brake;
        if (fwdSpeed < -maxSpeedMs * 0.32) driveAccel = 0;
      }
    }

    // Handbrake / Drift
    const handbrake = input.handbrake;
    if (handbrake && Math.abs(fwdSpeed) > 3) {
      driveAccel -= Math.sign(fwdSpeed) * 9.5;
      this.isBraking = true;
    }

    // Aerodynamic drag & rolling resistance
    const drag = 0.0022 * fwdSpeed * Math.abs(fwdSpeed) + 0.35 * fwdSpeed;
    fwdSpeed += (driveAccel - drag) * dt;

    // Turning angular velocity
    const speedFactor = Math.min(1, Math.abs(fwdSpeed) / 5.5);
    const dirSign = fwdSpeed >= -0.2 ? 1 : -1;
    const driftTurnBoost = handbrake ? 1.48 : 1.0;
    const yawRate = this.steerAngle * (2.5 + carSpec.handling * 0.08) * speedFactor * dirSign * driftTurnBoost;
    this.heading += yawRate * dt;

    // Lateral tire grip (lower grip during handbrake or high-angle slide = smooth drifting!)
    const lateralGrip = handbrake ? gripBase * 0.24 : gripBase * (Math.abs(latSpeed) > 7 ? 0.62 : 1.15);
    latSpeed -= Math.sign(latSpeed) * Math.min(Math.abs(latSpeed), lateralGrip * dt * 3.2);

    // Reconstruct world velocity
    const nFwdX = Math.sin(this.heading);
    const nFwdZ = Math.cos(this.heading);
    const nRightX = Math.cos(this.heading);
    const nRightZ = -Math.sin(this.heading);

    this.vel.x = nFwdX * fwdSpeed + nRightX * latSpeed;
    this.vel.z = nFwdZ * fwdSpeed + nRightZ * latSpeed;

    // Move & check collisions
    const nextX = this.pos.x + this.vel.x * dt;
    const nextZ = this.pos.z + this.vel.z * dt;

    let hit = false;
    const carRadius = carSpec.dims.w * 0.58;

    // World bounds
    let clampedX = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, nextX));
    let clampedZ = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, nextZ));
    if (clampedX !== nextX || clampedZ !== nextZ) {
      this.vel.multiplyScalar(-0.35);
      hit = true;
    }

    // Building AABB collisions
    for (const box of colliders) {
      const closestX = Math.max(box.minX, Math.min(clampedX, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(clampedZ, box.maxZ));
      const dx = clampedX - closestX;
      const dz = clampedZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < carRadius * carRadius) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = carRadius - dist;
        const nx = dx / dist;
        const nz = dz / dist;
        clampedX += nx * push;
        clampedZ += nz * push;
        const vn = this.vel.x * nx + this.vel.z * nz;
        if (vn < 0) {
          this.vel.x -= 1.4 * vn * nx;
          this.vel.z -= 1.4 * vn * nz;
          this.vel.multiplyScalar(0.65);
          hit = true;
        }
      }
    }

    // Traffic vehicle collisions
    for (const tv of trafficVehicles) {
      const dx = clampedX - tv.pos.x;
      const dz = clampedZ - tv.pos.z;
      const minD = carRadius + 1.15;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && Math.abs(this.pos.y - tv.pos.y) < 2.2) {
        const d = Math.sqrt(d2) || 0.01;
        const nx = dx / d;
        const nz = dz / d;
        const push = minD - d;
        clampedX += nx * push * 0.7;
        clampedZ += nz * push * 0.7;
        tv.pos.x -= nx * push * 0.3;
        tv.pos.z -= nz * push * 0.3;
        this.vel.multiplyScalar(0.6);
        hit = true;
      }
    }

    this.pos.x = clampedX;
    this.pos.z = clampedZ;
    const groundY = getSurfaceHeight(this.pos.x, this.pos.z);
    this.pos.y += (groundY - this.pos.y) * Math.min(1, dt * 16);

    // Speed, Gear & RPM calculation
    const totalSpeedMs = Math.hypot(this.vel.x, this.vel.z);
    this.speedKmh = totalSpeedMs * 3.6;

    if (fwdSpeed < -0.5) {
      this.gear = -1; // Reverse
      this.rpm = 1200 + Math.min(5500, Math.abs(fwdSpeed) * 260);
    } else {
      const ratio = Math.min(1, totalSpeedMs / maxSpeedMs);
      this.gear = Math.max(1, Math.min(6, Math.floor(ratio * 5.99) + 1));
      const gearLow = (this.gear - 1) / 6;
      const gearHigh = this.gear / 6;
      const inGear = (ratio - gearLow) / (gearHigh - gearLow);
      this.rpm = 1100 + Math.max(0, Math.min(1, inGear)) * 6800 + (this.isNitro ? 600 : 0);
    }

    // Drift detection
    this.driftAngleDeg = Math.abs(Math.atan2(latSpeed, Math.abs(fwdSpeed) + 0.5) * (180 / Math.PI));
    this.isDrifting = this.speedKmh > 32 && this.driftAngleDeg > 13;

    if (this.isDrifting && Math.random() < 0.75) {
      const rearX = this.pos.x - nFwdX * (carSpec.dims.l * 0.33);
      const rearZ = this.pos.z - nFwdZ * (carSpec.dims.l * 0.33);
      this.spawnSmoke(rearX + nRightX * 0.75, this.pos.y, rearZ + nRightZ * 0.75);
      this.spawnSmoke(rearX - nRightX * 0.75, this.pos.y, rearZ - nRightZ * 0.75);
    }
    this.updateSmoke(dt);

    // Update 3D car visual transforms
    if (carVisual) {
      carVisual.root.position.copy(this.pos);
      carVisual.root.rotation.y = this.heading;

      // Terrain slope pitch
      const aheadY = getSurfaceHeight(this.pos.x + nFwdX * 1.8, this.pos.z + nFwdZ * 1.8);
      const slopePitch = Math.atan2(groundY - aheadY, 1.8);

      // Weight transfer pitch & cornering roll
      const targetPitch = slopePitch + (this.isBraking ? 0.032 : input.throttle > 0 ? -0.025 : 0);
      const targetRoll = Math.max(-0.08, Math.min(0.08, latSpeed * 0.008));
      this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 10);
      this.roll += (targetRoll - this.roll) * Math.min(1, dt * 10);

      carVisual.bodyGroup.rotation.x = this.pitch;
      carVisual.bodyGroup.rotation.z = this.roll;

      // Wheel spin & front steering
      this.wheelSpin += (fwdSpeed / carSpec.dims.wheelR) * dt;
      for (const w of carVisual.wheels) {
        w.rotation.x = this.wheelSpin;
      }
      for (const fp of carVisual.frontPivots) {
        fp.rotation.y = this.steerAngle * 0.85;
      }
      if (carVisual.steeringWheel) {
        carVisual.steeringWheel.rotation.z = -this.steerAngle * 2.2;
      }

      // Brake lights & nitro flames
      carVisual.tailMat.color.setHex(this.isBraking ? 0xff1e1e : 0x881313);
      for (const f of carVisual.nitroFlames) {
        f.visible = this.isNitro;
        if (this.isNitro) {
          f.scale.set(1, 0.8 + Math.random() * 0.5, 1);
        }
      }
    }

    return { hit };
  }
}
