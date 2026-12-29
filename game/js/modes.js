import * as THREE from '../vendor/three.module.js';
import { getSurfaceHeight } from './world.js';
import { CAR_LIST } from './cars-data.js';
import { buildCarMesh } from './car-builder.js';

export const RACE_CHECKPOINTS = [
  { x: 0, z: 0 },
  { x: 240, z: 0 },
  { x: 420, z: 0 },     // Grand Suspension Bridge!
  { x: 760, z: 0 },     // East Highway
  { x: 760, z: -560 },  // North-East Highway
  { x: 420, z: -560 },  // North Arch Bridge!
  { x: 0, z: -560 },
  { x: 0, z: -240 },
  { x: -240, z: -240 },
  { x: -240, z: 0 }
];

export class GameModeManager {
  constructor(scene, audio, saveManager) {
    this.scene = scene;
    this.audio = audio;
    this.save = saveManager;
    this.mode = 'freedrive'; // 'freedrive' | 'race' | 'drift' | 'timetrial'
    this.active = false;
    this.countdown = 0;
    this.elapsed = 0;
    this.lap = 1;
    this.totalLaps = 2;
    this.cpIndex = 0;
    this.driftScore = 0;
    this.driftCombo = 1;
    this.driftBank = 0;
    this.driftTimer = 0;
    this.timeTrialLimit = 110;
    this.finished = false;
    this.finishSummary = null;

    // Glowing 3D Checkpoint ring
    this.cpRing = this.createCheckpointRing();
    this.scene.add(this.cpRing);

    // AI Racers (3 opponents)
    this.aiRacers = [];
  }

  createCheckpointRing() {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.5, 0.35, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4, transparent: true, opacity: 0.85 })
    );
    ring.position.y = 4.2;
    group.add(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(6.2, 6.2, 18, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
    );
    beam.position.y = 9;
    group.add(beam);

    group.visible = false;
    return group;
  }

  clearRacers() {
    for (const r of this.aiRacers) {
      this.scene.remove(r.mesh.root);
    }
    this.aiRacers = [];
  }

  startMode(mode, physics) {
    this.mode = mode;
    this.active = true;
    this.finished = false;
    this.finishSummary = null;
    this.elapsed = 0;
    this.lap = 1;
    this.cpIndex = 0;
    this.driftScore = 0;
    this.driftCombo = 1;
    this.driftBank = 0;
    this.clearRacers();

    if (mode === 'freedrive') {
      this.countdown = 0;
      this.cpRing.visible = false;
      physics.reset(0, 120, Math.PI);
      return;
    }

    if (mode === 'drift') {
      this.countdown = 3.2;
      this.driftTimer = 90;
      this.cpRing.visible = false;
      physics.reset(-120, -120, 0);
      return;
    }

    // Race or Time Trial
    this.countdown = 3.5;
    this.cpRing.visible = true;
    this.updateCheckpointVisual();
    physics.reset(-40, 0, Math.PI / 2);

    if (mode === 'race') {
      const oppSpecs = [CAR_LIST[8], CAR_LIST[10], CAR_LIST[12]];
      const oppColors = ['#ff5400', '#3a86ff', '#ffb703'];
      oppSpecs.forEach((spec, idx) => {
        const mesh = buildCarMesh(spec, {
          color: oppColors[idx],
          finish: 'metallic',
          wheelStyle: 'forged',
          rimColor: '#1a1a1a',
          spoiler: 'gt'
        }, { isTraffic: true });
        this.scene.add(mesh.root);

        const startX = -46 - idx * 8;
        const startZ = (idx % 2 === 0 ? 4 : -4);
        this.aiRacers.push({
          mesh,
          spec,
          pos: new THREE.Vector3(startX, getSurfaceHeight(startX, startZ), startZ),
          heading: Math.PI / 2,
          speed: 0,
          maxSpeed: 54 + idx * 4.5, // m/s (~195-230 km/h)
          cpIndex: 0,
          lap: 1
        });
      });
    }
  }

  updateCheckpointVisual() {
    const cp = RACE_CHECKPOINTS[this.cpIndex];
    const next = RACE_CHECKPOINTS[(this.cpIndex + 1) % RACE_CHECKPOINTS.length];
    const y = getSurfaceHeight(cp.x, cp.z);
    this.cpRing.position.set(cp.x, y, cp.z);
    this.cpRing.rotation.y = Math.atan2(next.x - cp.x, next.z - cp.z);
  }

  update(dt, physics) {
    if (!this.active || this.finished) return;

    if (this.countdown > 0) {
      const prevCeil = Math.ceil(this.countdown);
      this.countdown -= dt;
      const newCeil = Math.ceil(this.countdown);
      if (newCeil !== prevCeil && newCeil >= 0) {
        this.audio.playBeep(newCeil === 0 ? 880 : 520, newCeil === 0 ? 0.25 : 0.12);
      }
      if (this.countdown < 0) this.countdown = 0;
      return;
    }

    this.elapsed += dt;

    // Drift scoring (active in Free Drive & Drift Mode)
    if (physics.isDrifting) {
      this.driftBank += (physics.speedKmh * 0.45 + physics.driftAngleDeg * 1.8) * dt * this.driftCombo;
      this.driftCombo = Math.min(5, this.driftCombo + dt * 0.35);
      this.driftGrace = 1.4;
    } else if (this.driftBank > 0) {
      this.driftGrace = (this.driftGrace || 0) - dt;
      if (this.driftGrace <= 0) {
        const pts = Math.round(this.driftBank);
        this.driftScore += pts;
        if (this.mode === 'freedrive' && pts > 100) {
          this.save.addCredits(Math.round(pts * 0.15));
        }
        this.driftBank = 0;
        this.driftCombo = 1;
      }
    }

    if (this.mode === 'drift') {
      this.driftTimer -= dt;
      if (this.driftTimer <= 0) {
        this.driftScore += Math.round(this.driftBank);
        this.driftBank = 0;
        const reward = Math.max(1500, Math.round(this.driftScore * 0.8));
        if (this.driftScore > this.save.data.records.bestDrift) {
          this.save.data.records.bestDrift = this.driftScore;
        }
        this.save.addCredits(reward);
        this.finished = true;
        this.finishSummary = {
          title: 'DRIFT SESSION COMPLETE',
          subtitle: `Total Drift Score: ${this.driftScore.toLocaleString()}`,
          reward
        };
      }
      return;
    }

    if (this.mode === 'race' || this.mode === 'timetrial') {
      this.cpRing.children[0].rotation.z += dt * 1.5;

      const cp = RACE_CHECKPOINTS[this.cpIndex];
      const dist = Math.hypot(physics.pos.x - cp.x, physics.pos.z - cp.z);
      if (dist < 14) {
        this.audio.playBeep(780, 0.1);
        this.cpIndex++;
        if (this.cpIndex >= RACE_CHECKPOINTS.length) {
          this.cpIndex = 0;
          this.lap++;
          const targetLaps = this.mode === 'timetrial' ? 1 : this.totalLaps;
          if (this.lap > targetLaps) {
            this.finishRace();
            return;
          }
        }
        this.updateCheckpointVisual();
      }

      if (this.mode === 'timetrial' && this.elapsed >= this.timeTrialLimit) {
        this.finished = true;
        this.finishSummary = {
          title: 'TIME EXPIRED',
          subtitle: 'Try a faster line or upgrade your engine!',
          reward: 500
        };
        this.save.addCredits(500);
      }

      // Update AI Racers
      for (const r of this.aiRacers) {
        const target = RACE_CHECKPOINTS[r.cpIndex];
        const dx = target.x - r.pos.x;
        const dz = target.z - r.pos.z;
        const d = Math.hypot(dx, dz);
        const desiredHeading = Math.atan2(dx, dz);

        let diff = desiredHeading - r.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        r.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff * 3.5 * dt));
        const cornerSlow = Math.abs(diff) > 0.5 ? 0.65 : 1.0;
        const targetSpd = r.maxSpeed * cornerSlow;
        r.speed += (targetSpd - r.speed) * Math.min(1, dt * 1.6);

        r.pos.x += Math.sin(r.heading) * r.speed * dt;
        r.pos.z += Math.cos(r.heading) * r.speed * dt;
        r.pos.y = getSurfaceHeight(r.pos.x, r.pos.z);

        r.mesh.root.position.copy(r.pos);
        r.mesh.root.rotation.y = r.heading;
        for (const w of r.mesh.wheels) {
          w.rotation.x += (r.speed / r.spec.dims.wheelR) * dt;
        }

        if (d < 14) {
          r.cpIndex++;
          if (r.cpIndex >= RACE_CHECKPOINTS.length) {
            r.cpIndex = 0;
            r.lap++;
          }
        }
      }
    }
  }

  getPlayerPosition() {
    if (this.mode !== 'race') return 1;
    const playerProg = (this.lap - 1) * RACE_CHECKPOINTS.length + this.cpIndex;
    let pos = 1;
    for (const r of this.aiRacers) {
      const rProg = (r.lap - 1) * RACE_CHECKPOINTS.length + r.cpIndex;
      if (rProg > playerProg) pos++;
    }
    return pos;
  }

  finishRace() {
    this.finished = true;
    this.cpRing.visible = false;
    if (this.mode === 'race') {
      const pos = this.getPlayerPosition();
      const rewards = [0, 25000, 14000, 8000, 4000];
      const reward = rewards[pos] || 4000;
      if (pos === 1) this.save.data.records.raceWins++;
      this.save.addCredits(reward);
      this.finishSummary = {
        title: pos === 1 ? '1ST PLACE VICTORY!' : `FINISHED P${pos}`,
        subtitle: `Race Time: ${this.elapsed.toFixed(1)}s`,
        reward
      };
    } else {
      const reward = Math.max(3000, Math.round((this.timeTrialLimit - this.elapsed) * 350));
      if (!this.save.data.records.bestTimeTrial || this.elapsed < this.save.data.records.bestTimeTrial) {
        this.save.data.records.bestTimeTrial = Number(this.elapsed.toFixed(1));
      }
      this.save.addCredits(reward);
      this.finishSummary = {
        title: 'TIME TRIAL COMPLETE!',
        subtitle: `Official Time: ${this.elapsed.toFixed(2)}s`,
        reward
      };
    }
  }
}
