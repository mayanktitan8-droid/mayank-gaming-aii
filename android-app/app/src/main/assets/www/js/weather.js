import * as THREE from '../vendor/three.module.js';

export class WeatherSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.timeOfDay = 14.5; // 0..24
    this.autoCycle = true;
    this.weather = 'clear'; // 'clear' | 'overcast' | 'rain' | 'storm'
    this.wetness = 0;

    // Directional Sun/Moon light with shadow map following player
    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x334155, 0.85);
    this.scene.add(this.hemiLight);

    // Sky & Fog
    this.skyColor = new THREE.Color(0x60a5fa);
    this.fog = new THREE.FogExp2(0x93c5fd, 0.0012);
    this.scene.background = this.skyColor;
    this.scene.fog = this.fog;

    // Starfield for night sky
    this.stars = this.createStars();
    this.scene.add(this.stars);

    // Rain particle system
    this.rainCount = 900;
    this.rainSystem = this.createRain();
    this.scene.add(this.rainSystem);

    this.isNight = false;
  }

  createStars() {
    const geo = new THREE.BufferGeometry();
    const count = 450;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45;
      const r = 900;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 80;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, transparent: true, opacity: 0 });
    return new THREE.Points(geo, mat);
  }

  createRain() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 45;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.35,
      transparent: true,
      opacity: 0.65
    });
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    return pts;
  }

  setQuality(quality) {
    const mapRes = quality === 'ultra' ? 2048 : quality === 'high' ? 1024 : 512;
    this.sunLight.castShadow = quality !== 'low';
    if (this.sunLight.shadow.mapSize.x !== mapRes) {
      this.sunLight.shadow.mapSize.set(mapRes, mapRes);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  update(dt, playerPos) {
    if (this.autoCycle) {
      // 1 full day-night cycle every ~4 minutes (0.1 hr per second)
      this.timeOfDay = (this.timeOfDay + dt * 0.08) % 24;
    }

    // Sun angle: 6:00 = sunrise (0), 12:00 = noon (PI/2), 18:00 = sunset (PI)
    const sunAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);

    this.sunLight.position.set(
      playerPos.x + sunX * 110,
      Math.max(18, Math.abs(sunY) * 120),
      playerPos.z + 55
    );
    this.sunLight.target.position.copy(playerPos);

    const dayFactor = Math.max(0, Math.min(1, (sunY + 0.15) / 0.5));
    const sunsetFactor = Math.max(0, 1 - Math.abs(sunY) * 4.5);
    this.isNight = dayFactor < 0.25;

    // Weather modifiers
    const isRain = this.weather === 'rain' || this.weather === 'storm';
    const isStorm = this.weather === 'storm';
    const isOvercast = this.weather === 'overcast' || isRain;

    const targetWet = isRain ? 1.0 : 0.0;
    this.wetness += (targetWet - this.wetness) * Math.min(1, dt * 0.6);
    this.world.setWetRoads(this.wetness);
    this.world.setNightMode(this.isNight);

    // Sky & Fog colors
    const nightCol = new THREE.Color(0x090d1a);
    const dayCol = new THREE.Color(isOvercast ? 0x64748b : 0x56a3f5);
    const sunsetCol = new THREE.Color(0xf97316);

    this.skyColor.copy(nightCol).lerp(dayCol, dayFactor);
    if (!isOvercast) {
      this.skyColor.lerp(sunsetCol, sunsetFactor * 0.55);
    }
    if (isStorm) {
      this.skyColor.multiplyScalar(0.55);
    }

    this.fog.color.copy(this.skyColor);
    this.fog.density = isStorm ? 0.0042 : isRain ? 0.0028 : isOvercast ? 0.0019 : 0.0011;

    // Lighting intensities
    const weatherDim = isStorm ? 0.45 : isOvercast ? 0.68 : 1.0;
    this.sunLight.intensity = (0.35 + dayFactor * 2.1) * weatherDim;
    this.sunLight.color.setHex(this.isNight ? 0x818cf8 : sunsetFactor > 0.35 ? 0xfdba74 : 0xfff8eb);
    this.hemiLight.intensity = (0.35 + dayFactor * 0.65) * weatherDim;

    // Stars at night
    this.stars.position.set(playerPos.x, 0, playerPos.z);
    this.stars.material.opacity = isOvercast ? 0 : Math.max(0, 1 - dayFactor * 3);

    // Rain particles around player
    this.rainSystem.visible = isRain;
    if (isRain) {
      this.rainSystem.position.set(playerPos.x, playerPos.y, playerPos.z);
      const pos = this.rainSystem.geometry.attributes.position;
      const speed = isStorm ? 55 : 38;
      for (let i = 0; i < this.rainCount; i++) {
        let y = pos.getY(i) - speed * dt;
        if (y < -2) y = 42;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
  }
}
