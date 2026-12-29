import * as THREE from '../vendor/three.module.js';
import {
  CAR_LIST, PAINT_COLORS, PAINT_FINISHES,
  WHEEL_STYLES, RIM_COLORS, SPOILER_STYLES
} from './cars-data.js';
import { SaveManager } from './storage.js';
import { createProceduralTextures, createEnvironmentMap } from './textures.js';
import { WorldBuilder, ROAD_SEGMENTS, BRIDGES } from './world.js';
import { WeatherSystem } from './weather.js';
import { buildCarMesh } from './car-builder.js';
import { CarPhysics } from './physics.js';
import { AudioEngine } from './audio.js';
import { TrafficManager } from './traffic.js';
import { GameModeManager, RACE_CHECKPOINTS } from './modes.js';

const CAM_MODES = ['CHASE', 'FAR', 'COCKPIT', 'HOOD'];

class ApexHorizonGame {
  constructor() {
    this.save = new SaveManager();
    this.audio = new AudioEngine();
    this.state = 'menu'; // 'menu' | 'garage' | 'playing' | 'paused'
    this.camIndex = 0;
    this.garageCategory = 'All';
    this.garagePreviewCarId = this.save.data.selectedCarId;
    this.menuOrbitAngle = 0;

    // Input state
    this.keys = {};
    this.touch = { left: false, right: false, gas: false, brake: false, drift: false, nitro: false, wheelSteer: 0 };

    // FPS tracking
    this.fpsFrames = 0;
    this.fpsTime = 0;
    this.currentFps = 60;

    this.initRenderer();
    this.initScene();
    this.initUI();
    this.applySettings();
    this.rebuildPlayerCar();

    this.lastTime = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }

  initRenderer() {
    const canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.environment = createEnvironmentMap(this.renderer);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 1100);
    this.camPosSmooth = new THREE.Vector3(0, 6, 130);
    this.camLookSmooth = new THREE.Vector3(0, 1, 120);

    this.textures = createProceduralTextures();
    this.world = new WorldBuilder(this.scene, this.textures);
    this.weather = new WeatherSystem(this.scene, this.world);
    this.physics = new CarPhysics(this.scene);
    this.traffic = new TrafficManager(this.scene);
    this.modes = new GameModeManager(this.scene, this.audio, this.save);

    this.playerCarVisual = null;
  }

  rebuildPlayerCar(carIdOverride = null) {
    if (this.playerCarVisual) {
      this.scene.remove(this.playerCarVisual.root);
    }
    const carId = carIdOverride || this.save.data.selectedCarId;
    const spec = CAR_LIST.find(c => c.id === carId) || CAR_LIST[0];
    const config = this.save.getCarConfig(spec.id);
    this.activeCarSpec = spec;
    this.activeCarConfig = config;
    this.playerCarVisual = buildCarMesh(spec, config, { isPlayer: true });
    this.scene.add(this.playerCarVisual.root);
    this.playerCarVisual.root.position.copy(this.physics.pos);
    this.playerCarVisual.root.rotation.y = this.physics.heading;

    this.updateMenuCarBadge();
  }

  updateMenuCarBadge() {
    const spec = this.save.getSelectedCar();
    document.getElementById('menu-credits').textContent = this.save.data.credits.toLocaleString();
    document.getElementById('garage-credits').textContent = this.save.data.credits.toLocaleString();
    document.getElementById('menu-car-cat').textContent = spec.category.toUpperCase();
    document.getElementById('menu-car-name').textContent = spec.name;
    document.getElementById('menu-car-speed').textContent = `${spec.topSpeed} km/h`;
    document.getElementById('menu-car-drive').textContent = spec.drive;
  }

  initUI() {
    const unlockAudio = () => this.audio.init();
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    // Mode buttons
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.audio.init();
        this.audio.playBeep(620, 0.08);
        this.startPlaying(btn.dataset.mode);
      });
    });

    // Garage & Settings navigation
    document.getElementById('btn-open-garage').addEventListener('click', () => {
      this.audio.init();
      this.audio.playBeep(540, 0.07);
      this.openGarage();
    });
    document.getElementById('btn-garage-back').addEventListener('click', () => {
      this.audio.playBeep(480, 0.07);
      this.closeGarage();
    });
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      this.audio.init();
      this.openSettings();
    });
    document.getElementById('btn-pause-settings').addEventListener('click', () => this.openSettings());
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      document.getElementById('settings-modal').classList.add('hidden');
      this.save.save();
    });

    // Pause / Finish modals
    document.getElementById('btn-pause').addEventListener('click', () => this.togglePause(true));
    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause(false));
    document.getElementById('btn-restart-mode').addEventListener('click', () => {
      document.getElementById('pause-modal').classList.add('hidden');
      this.startPlaying(this.modes.mode);
    });
    document.getElementById('btn-exit-menu').addEventListener('click', () => this.exitToMenu());
    document.getElementById('btn-finish-retry').addEventListener('click', () => {
      document.getElementById('finish-modal').classList.add('hidden');
      this.startPlaying(this.modes.mode);
    });
    document.getElementById('btn-finish-menu').addEventListener('click', () => {
      document.getElementById('finish-modal').classList.add('hidden');
      this.exitToMenu();
    });

    // Camera & Reset buttons
    document.getElementById('btn-cam').addEventListener('click', () => this.cycleCamera());
    document.getElementById('btn-reset-car').addEventListener('click', () => {
      this.physics.reset(this.physics.pos.x, this.physics.pos.z, this.physics.heading);
    });

    // Bind touch pedals & steering buttons
    this.bindHoldButton('btn-left', 'left');
    this.bindHoldButton('btn-right', 'right');
    this.bindHoldButton('btn-gas', 'gas');
    this.bindHoldButton('btn-brake', 'brake');
    this.bindHoldButton('btn-drift', 'drift');
    this.bindHoldButton('btn-nitro', 'nitro');

    // Virtual steering wheel pad
    const wheelPad = document.getElementById('steer-wheel-pad');
    let wheelPointerId = null;
    wheelPad.addEventListener('pointerdown', e => {
      wheelPointerId = e.pointerId;
      wheelPad.setPointerCapture(e.pointerId);
      this.updateWheelSteer(e, wheelPad);
    });
    wheelPad.addEventListener('pointermove', e => {
      if (e.pointerId === wheelPointerId) this.updateWheelSteer(e, wheelPad);
    });
    const endWheel = e => {
      if (e.pointerId === wheelPointerId) {
        wheelPointerId = null;
        this.touch.wheelSteer = 0;
        wheelPad.style.transform = 'rotate(0deg)';
      }
    };
    wheelPad.addEventListener('pointerup', endWheel);
    wheelPad.addEventListener('pointercancel', endWheel);

    // Keyboard controls
    window.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.code === 'KeyC' && this.state === 'playing') this.cycleCamera();
      if (e.code === 'KeyR' && this.state === 'playing') {
        this.physics.reset(this.physics.pos.x, this.physics.pos.z, this.physics.heading);
      }
      if (e.code === 'Escape' && (this.state === 'playing' || this.state === 'paused')) {
        this.togglePause(this.state === 'playing');
      }
    });
    window.addEventListener('keyup', e => {
      this.keys[e.code] = false;
    });

    // Settings bindings
    document.getElementById('set-quality').addEventListener('change', e => {
      this.save.data.settings.quality = e.target.value;
      this.applySettings();
    });
    document.getElementById('set-steer').addEventListener('change', e => {
      this.save.data.settings.steerMode = e.target.value;
      this.applySettings();
    });
    document.getElementById('set-weather').addEventListener('change', e => {
      this.save.data.settings.weather = e.target.value;
      this.applySettings();
    });
    document.getElementById('set-time').addEventListener('change', e => {
      if (e.target.value === 'auto') {
        this.save.data.settings.autoDayNight = true;
      } else {
        this.save.data.settings.autoDayNight = false;
        this.save.data.settings.timeOfDay = parseFloat(e.target.value);
      }
      this.applySettings();
    });
    document.getElementById('set-sound').addEventListener('change', e => {
      this.save.data.settings.sound = e.target.value === 'on';
      this.applySettings();
    });
    document.getElementById('set-fps').addEventListener('change', e => {
      this.save.data.settings.showFps = e.target.value === 'on';
      this.applySettings();
    });

    this.initGarageUI();
  }

  bindHoldButton(id, key) {
    const el = document.getElementById(id);
    const down = e => {
      e.preventDefault();
      this.touch[key] = true;
      el.classList.add('pressed');
    };
    const up = e => {
      e.preventDefault();
      this.touch[key] = false;
      el.classList.remove('pressed');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  updateWheelSteer(e, pad) {
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const norm = Math.max(-1, Math.min(1, (e.clientX - cx) / (rect.width * 0.45)));
    this.touch.wheelSteer = -norm;
    pad.style.transform = `rotate(${norm * 45}deg)`;
  }

  applySettings() {
    const s = this.save.data.settings;
    const dpr = s.quality === 'ultra' ? Math.min(window.devicePixelRatio, 2.0)
      : s.quality === 'high' ? Math.min(window.devicePixelRatio, 1.4)
      : s.quality === 'medium' ? 1.0 : 0.75;
    this.renderer.setPixelRatio(dpr);
    this.weather.setQuality(s.quality);
    this.weather.weather = s.weather;
    this.weather.autoCycle = s.autoDayNight;
    if (!s.autoDayNight) this.weather.timeOfDay = s.timeOfDay;
    this.audio.setEnabled(s.sound);

    document.getElementById('fps-pill').classList.toggle('hidden', !s.showFps);
    const isWheel = s.steerMode === 'wheel';
    document.getElementById('steer-buttons-pad').classList.toggle('hidden', isWheel);
    document.getElementById('steer-wheel-pad').classList.toggle('hidden', !isWheel);
  }

  openSettings() {
    const s = this.save.data.settings;
    document.getElementById('set-quality').value = s.quality;
    document.getElementById('set-steer').value = s.steerMode;
    document.getElementById('set-weather').value = s.weather;
    document.getElementById('set-time').value = s.autoDayNight ? 'auto' : String(s.timeOfDay);
    document.getElementById('set-sound').value = s.sound ? 'on' : 'off';
    document.getElementById('set-fps').value = s.showFps ? 'on' : 'off';
    document.getElementById('settings-modal').classList.remove('hidden');
  }

  cycleCamera() {
    this.camIndex = (this.camIndex + 1) % CAM_MODES.length;
    document.getElementById('hud-cam-name').textContent = CAM_MODES[this.camIndex];
  }

  startPlaying(mode) {
    this.state = 'playing';
    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('garage-ui').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    this.rebuildPlayerCar();
    this.modes.startMode(mode, this.physics);
  }

  togglePause(pause) {
    this.state = pause ? 'paused' : 'playing';
    document.getElementById('pause-modal').classList.toggle('hidden', !pause);
  }

  exitToMenu() {
    this.state = 'menu';
    this.modes.active = false;
    this.modes.clearRacers();
    this.modes.cpRing.visible = false;
    document.getElementById('pause-modal').classList.add('hidden');
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('main-menu').classList.remove('hidden');
    this.physics.reset(0, 120, Math.PI);
    this.rebuildPlayerCar();
  }

  // --- GARAGE & CUSTOMIZATION ---
  initGarageUI() {
    document.querySelectorAll('#garage-ui .cat-tabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#garage-ui .cat-tabs .tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.garageCategory = btn.dataset.cat;
        this.renderGarageCarList();
      });
    });

    document.getElementById('btn-car-action').addEventListener('click', () => {
      const spec = CAR_LIST.find(c => c.id === this.garagePreviewCarId);
      if (!spec) return;
      if (this.save.isUnlocked(spec.id)) {
        this.save.data.selectedCarId = spec.id;
        this.save.save();
        this.audio.playBeep(700, 0.1);
      } else {
        if (this.save.unlockCar(spec.id, spec.price)) {
          this.audio.playBeep(880, 0.15);
        } else {
          this.audio.playBeep(240, 0.15);
        }
      }
      this.renderGarageDetails();
      this.renderGarageCarList();
      this.updateMenuCarBadge();
    });
  }

  openGarage() {
    this.state = 'garage';
    this.garagePreviewCarId = this.save.data.selectedCarId;
    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('garage-ui').classList.remove('hidden');
    this.renderGarageCarList();
    this.renderGarageDetails();
  }

  closeGarage() {
    this.state = 'menu';
    document.getElementById('garage-ui').classList.add('hidden');
    document.getElementById('main-menu').classList.remove('hidden');
    this.rebuildPlayerCar();
  }

  renderGarageCarList() {
    const container = document.getElementById('garage-car-list');
    container.innerHTML = '';
    const filtered = this.garageCategory === 'All'
      ? CAR_LIST
      : CAR_LIST.filter(c => c.category === this.garageCategory);

    for (const car of filtered) {
      const chip = document.createElement('button');
      chip.className = 'car-chip' + (car.id === this.garagePreviewCarId ? ' selected' : '');
      const unlocked = this.save.isUnlocked(car.id);
      const isSelected = this.save.data.selectedCarId === car.id;
      chip.innerHTML = `
        <div style="font-weight:800;">${car.name}</div>
        <div class="price">${isSelected ? 'EQUIPPED' : unlocked ? 'OWNED' : car.price.toLocaleString() + ' CR'}</div>
      `;
      chip.addEventListener('click', () => {
        this.garagePreviewCarId = car.id;
        this.rebuildPlayerCar(car.id);
        this.renderGarageCarList();
        this.renderGarageDetails();
      });
      container.appendChild(chip);
    }
  }

  renderGarageDetails() {
    const spec = CAR_LIST.find(c => c.id === this.garagePreviewCarId) || CAR_LIST[0];
    const cfg = this.save.getCarConfig(spec.id);
    const unlocked = this.save.isUnlocked(spec.id);
    const equipped = this.save.data.selectedCarId === spec.id;

    document.getElementById('g-car-cat').textContent = `${spec.brand} • ${spec.category} • ${spec.topSpeed} KM/H`;
    document.getElementById('g-car-name').textContent = spec.name;
    document.getElementById('garage-credits').textContent = this.save.data.credits.toLocaleString();

    const actBtn = document.getElementById('btn-car-action');
    if (equipped) {
      actBtn.textContent = 'EQUIPPED';
      actBtn.className = 'btn';
    } else if (unlocked) {
      actBtn.textContent = 'SELECT CAR';
      actBtn.className = 'btn btn-accent';
    } else {
      actBtn.textContent = `BUY ${spec.price.toLocaleString()} CR`;
      actBtn.className = 'btn btn-warn';
    }

    // Paint swatches
    const paintRow = document.getElementById('paint-swatches');
    paintRow.innerHTML = '';
    for (const p of PAINT_COLORS) {
      const sw = document.createElement('div');
      sw.className = 'swatch' + (cfg.color === p.hex ? ' active' : '');
      sw.style.background = p.hex;
      sw.addEventListener('click', () => {
        cfg.color = p.hex;
        this.save.save();
        this.rebuildPlayerCar(spec.id);
        this.renderGarageDetails();
      });
      paintRow.appendChild(sw);
    }

    // Paint finish tabs
    const finTabs = document.getElementById('finish-tabs');
    finTabs.innerHTML = '';
    for (const f of PAINT_FINISHES) {
      const b = document.createElement('button');
      b.className = 'tab-btn' + (cfg.finish === f.id ? ' active' : '');
      b.textContent = f.name;
      b.addEventListener('click', () => {
        cfg.finish = f.id;
        this.save.save();
        this.rebuildPlayerCar(spec.id);
        this.renderGarageDetails();
      });
      finTabs.appendChild(b);
    }

    // Wheel styles
    const wTabs = document.getElementById('wheel-tabs');
    wTabs.innerHTML = '';
    for (const w of WHEEL_STYLES) {
      const b = document.createElement('button');
      b.className = 'tab-btn' + (cfg.wheelStyle === w.id ? ' active' : '');
      b.textContent = w.name;
      b.addEventListener('click', () => {
        cfg.wheelStyle = w.id;
        this.save.save();
        this.rebuildPlayerCar(spec.id);
        this.renderGarageDetails();
      });
      wTabs.appendChild(b);
    }

    // Rim color swatches
    const rimRow = document.getElementById('rim-swatches');
    rimRow.innerHTML = '';
    for (const rc of RIM_COLORS) {
      const sw = document.createElement('div');
      sw.className = 'swatch' + (cfg.rimColor === rc.hex ? ' active' : '');
      sw.style.background = rc.hex;
      sw.addEventListener('click', () => {
        cfg.rimColor = rc.hex;
        this.save.save();
        this.rebuildPlayerCar(spec.id);
        this.renderGarageDetails();
      });
      rimRow.appendChild(sw);
    }

    // Spoilers
    const spTabs = document.getElementById('spoiler-tabs');
    spTabs.innerHTML = '';
    for (const sp of SPOILER_STYLES) {
      const b = document.createElement('button');
      b.className = 'tab-btn' + (cfg.spoiler === sp.id ? ' active' : '');
      b.textContent = sp.name;
      b.addEventListener('click', () => {
        cfg.spoiler = sp.id;
        this.save.save();
        this.rebuildPlayerCar(spec.id);
        this.renderGarageDetails();
      });
      spTabs.appendChild(b);
    }

    // Performance Upgrades
    const upgList = document.getElementById('upgrade-list');
    upgList.innerHTML = '';
    const upgDefs = [
      { key: 'engine', label: 'Engine & Top Speed' },
      { key: 'turbo', label: 'Turbo & Nitro Boost' },
      { key: 'tires', label: 'Tires & Grip' },
      { key: 'brakes', label: 'Brakes & Handling' }
    ];
    for (const u of upgDefs) {
      const lvl = cfg.upgrades[u.key] || 1;
      const cost = lvl * 3500;
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `<span>${u.label} (Lv.${lvl}/5)</span>`;
      const btn = document.createElement('button');
      btn.className = 'upg-btn';
      btn.textContent = lvl >= 5 ? 'MAXED' : `UPGRADE ${cost.toLocaleString()} CR`;
      btn.disabled = lvl >= 5;
      btn.addEventListener('click', () => {
        if (lvl < 5 && this.save.spendCredits(cost)) {
          cfg.upgrades[u.key] = lvl + 1;
          this.save.save();
          this.audio.playBeep(820, 0.08);
          this.renderGarageDetails();
          this.updateMenuCarBadge();
        }
      });
      row.appendChild(btn);
      upgList.appendChild(row);
    }
  }

  getInput() {
    const k = this.keys;
    let steer = 0;
    if (k.KeyA || k.ArrowLeft || this.touch.left) steer += 1;
    if (k.KeyD || k.ArrowRight || this.touch.right) steer -= 1;
    if (this.save.data.settings.steerMode === 'wheel' && Math.abs(this.touch.wheelSteer) > 0.02) {
      steer = this.touch.wheelSteer;
    }

    const throttle = (k.KeyW || k.ArrowUp || this.touch.gas) ? 1 : 0;
    const brake = (k.KeyS || k.ArrowDown || this.touch.brake) ? 1 : 0;
    const handbrake = !!(k.Space || this.touch.drift);
    const nitro = !!(k.ShiftLeft || k.ShiftRight || k.KeyN || this.touch.nitro);

    return { steer, throttle, brake, handbrake, nitro };
  }

  updateCamera(dt) {
    if (this.state === 'menu' || this.state === 'garage') {
      this.menuOrbitAngle += dt * 0.35;
      const dist = this.state === 'garage' ? 5.6 : 6.4;
      const cx = this.physics.pos.x + Math.sin(this.menuOrbitAngle) * dist;
      const cz = this.physics.pos.z + Math.cos(this.menuOrbitAngle) * dist;
      this.camera.position.set(cx, this.physics.pos.y + 2.1, cz);
      this.camera.lookAt(this.physics.pos.x, this.physics.pos.y + 0.85, this.physics.pos.z);
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      return;
    }

    const mode = CAM_MODES[this.camIndex];
    const h = this.physics.heading;
    const fwdX = Math.sin(h);
    const fwdZ = Math.cos(h);

    if (mode === 'COCKPIT') {
      const local = this.playerCarVisual.cockpitPos.clone();
      local.applyAxisAngle(new THREE.Vector3(0, 1, 0), h);
      this.camera.position.copy(this.physics.pos).add(local);
      this.camera.lookAt(
        this.camera.position.x + fwdX * 30,
        this.camera.position.y - 0.8,
        this.camera.position.z + fwdZ * 30
      );
      this.camera.fov = 72 + (this.physics.isNitro ? 8 : 0);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (mode === 'HOOD') {
      const local = this.playerCarVisual.hoodPos.clone();
      local.applyAxisAngle(new THREE.Vector3(0, 1, 0), h);
      this.camera.position.copy(this.physics.pos).add(local);
      this.camera.lookAt(
        this.camera.position.x + fwdX * 30,
        this.camera.position.y - 0.5,
        this.camera.position.z + fwdZ * 30
      );
      this.camera.fov = 68 + (this.physics.isNitro ? 8 : 0);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Third-person Chase / Far
    const dist = mode === 'FAR' ? 9.8 : 6.6;
    const height = mode === 'FAR' ? 3.8 : 2.55;
    const targetCamPos = new THREE.Vector3(
      this.physics.pos.x - fwdX * dist,
      this.physics.pos.y + height,
      this.physics.pos.z - fwdZ * dist
    );
    const targetLook = new THREE.Vector3(
      this.physics.pos.x + fwdX * 8,
      this.physics.pos.y + 1.1,
      this.physics.pos.z + fwdZ * 8
    );

    this.camPosSmooth.lerp(targetCamPos, Math.min(1, dt * 8.5));
    this.camLookSmooth.lerp(targetLook, Math.min(1, dt * 12));
    this.camera.position.copy(this.camPosSmooth);
    this.camera.lookAt(this.camLookSmooth);

    const targetFov = 60 + Math.min(18, this.physics.speedKmh * 0.05) + (this.physics.isNitro ? 7 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
  }

  updateHUD() {
    document.getElementById('hud-speed').textContent = Math.round(this.physics.speedKmh);
    document.getElementById('hud-gear').textContent = this.physics.gear === -1 ? 'R' : this.physics.gear;
    document.getElementById('hud-rpm-bar').style.width = `${Math.min(100, (this.physics.rpm / 8200) * 100)}%`;
    document.getElementById('hud-nos-bar').style.width = `${this.physics.nitro}%`;

    // Mode HUD
    const mLabel = document.getElementById('hud-mode-label');
    const mStat = document.getElementById('hud-mode-stat');
    if (this.modes.mode === 'freedrive') {
      mLabel.textContent = 'FREE DRIVE';
      mStat.textContent = `CR ${this.save.data.credits.toLocaleString()}`;
    } else if (this.modes.mode === 'race') {
      mLabel.textContent = `LAP ${Math.min(this.modes.lap, this.modes.totalLaps)}/${this.modes.totalLaps}`;
      mStat.textContent = `POS ${this.modes.getPlayerPosition()} / 4 • ${this.modes.elapsed.toFixed(1)}s`;
    } else if (this.modes.mode === 'drift') {
      mLabel.textContent = `DRIFT • ${Math.max(0, Math.ceil(this.modes.driftTimer))}s`;
      mStat.textContent = `SCORE ${this.modes.driftScore.toLocaleString()}`;
    } else if (this.modes.mode === 'timetrial') {
      const rem = Math.max(0, this.modes.timeTrialLimit - this.modes.elapsed);
      mLabel.textContent = `CP ${this.modes.cpIndex + 1}/${RACE_CHECKPOINTS.length}`;
      mStat.textContent = `${rem.toFixed(1)}s LEFT`;
    }

    // Countdown & Drift popup
    const cdEl = document.getElementById('countdown-text');
    if (this.modes.countdown > 0) {
      const c = Math.ceil(this.modes.countdown);
      cdEl.textContent = c > 0 ? c : 'GO!';
    } else {
      cdEl.textContent = '';
    }

    const dpEl = document.getElementById('drift-popup');
    if (this.modes.driftBank > 30) {
      dpEl.textContent = `DRIFT +${Math.round(this.modes.driftBank)} (x${this.modes.driftCombo.toFixed(1)})`;
    } else {
      dpEl.textContent = '';
    }

    if (this.modes.finished && this.modes.finishSummary) {
      document.getElementById('finish-title').textContent = this.modes.finishSummary.title;
      document.getElementById('finish-sub').textContent = this.modes.finishSummary.subtitle;
      document.getElementById('finish-reward').textContent = `+${this.modes.finishSummary.reward.toLocaleString()} CR`;
      document.getElementById('finish-modal').classList.remove('hidden');
      this.modes.finishSummary = null;
    }

    this.drawMinimap();
  }

  drawMinimap() {
    const canvas = document.getElementById('minimap');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const scale = 0.14;
    const px = this.physics.pos.x;
    const pz = this.physics.pos.z;

    ctx.save();
    ctx.translate(w / 2, h / 2);

    // River
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect((355 - px) * scale, -h, 130 * scale, h * 2);

    // Roads
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    for (const seg of ROAD_SEGMENTS) {
      ctx.beginPath();
      ctx.moveTo((seg.x1 - px) * scale, (seg.z1 - pz) * scale);
      ctx.lineTo((seg.x2 - px) * scale, (seg.z2 - pz) * scale);
      ctx.stroke();
    }

    // Bridges
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 5;
    for (const b of BRIDGES) {
      ctx.beginPath();
      ctx.moveTo((b.spanStart - px) * scale, (b.z - pz) * scale);
      ctx.lineTo((b.spanEnd - px) * scale, (b.z - pz) * scale);
      ctx.stroke();
    }

    // Traffic dots
    ctx.fillStyle = '#94a3b8';
    for (const tv of this.traffic.vehicles) {
      ctx.fillRect((tv.pos.x - px) * scale - 1.5, (tv.pos.z - pz) * scale - 1.5, 3, 3);
    }

    // AI Racers
    ctx.fillStyle = '#fb7185';
    for (const r of this.modes.aiRacers) {
      ctx.beginPath();
      ctx.arc((r.pos.x - px) * scale, (r.pos.z - pz) * scale, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Checkpoint
    if (this.modes.mode === 'race' || this.modes.mode === 'timetrial') {
      const cp = RACE_CHECKPOINTS[this.modes.cpIndex];
      ctx.fillStyle = '#00f5d4';
      ctx.beginPath();
      ctx.arc((cp.x - px) * scale, (cp.z - pz) * scale, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player arrow
    ctx.rotate(-this.physics.heading + Math.PI);
    ctx.fillStyle = '#00f5d4';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    // FPS counter
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTime);
      document.getElementById('fps-pill').textContent = `${this.currentFps} FPS`;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }

    if (this.state !== 'paused') {
      this.weather.update(dt, this.physics.pos);
      if (this.playerCarVisual && this.playerCarVisual.headSpot) {
        this.playerCarVisual.headSpot.intensity = this.weather.isNight ? 3.8 : 0;
      }
      this.traffic.update(dt, this.physics.pos, this.weather.isNight);
    }

    if (this.state === 'playing') {
      const input = this.modes.countdown > 0 ? { steer: 0, throttle: 0, brake: 0, handbrake: false, nitro: false } : this.getInput();
      const { hit } = this.physics.update(
        dt, input, this.activeCarSpec, this.activeCarConfig,
        this.playerCarVisual, this.world.colliders, this.traffic.vehicles, this.weather.wetness
      );
      if (hit) this.audio.playCrash();

      this.modes.update(dt, this.physics);
      this.audio.update(
        this.physics.rpm, input.throttle, this.physics.isDrifting,
        this.physics.isNitro, this.activeCarSpec.engineType, false
      );
      this.updateHUD();
    } else {
      this.audio.update(900, 0, false, false, 'V8', true);
    }

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__GAME__ = new ApexHorizonGame();
});
