import { CAR_LIST } from './cars-data.js';

const STORAGE_KEY = 'apex_horizon_save_v1';

function defaultCarConfig(car) {
  return {
    color: car.defaultColor,
    finish: 'metallic',
    wheelStyle: car.category === 'SUV' ? 'beadlock' : 'sport5',
    rimColor: '#d9d9d9',
    spoiler: car.category === 'Hypercar' ? 'gt' : 'none',
    upgrades: {
      engine: 1,   // 1..5
      turbo: 1,    // 1..5
      tires: 1,    // 1..5
      brakes: 1    // 1..5
    }
  };
}

function getDefaultSave() {
  const unlocked = {};
  const configs = {};
  for (const car of CAR_LIST) {
    if (car.unlockedByDefault) unlocked[car.id] = true;
    configs[car.id] = defaultCarConfig(car);
  }
  return {
    credits: 150000, // Generous starter credits so players can immediately buy & customize cars
    selectedCarId: 'apex_gt86',
    unlocked,
    configs,
    records: {
      bestDrift: 0,
      bestTimeTrial: null,
      raceWins: 0,
      totalDistanceKm: 0
    },
    settings: {
      quality: 'high',       // 'low' | 'medium' | 'high' | 'ultra'
      steerMode: 'buttons',  // 'buttons' | 'wheel'
      sound: true,
      showFps: true,
      autoDayNight: true,
      timeOfDay: 14.5,       // 0..24 hours
      weather: 'clear'       // 'clear' | 'overcast' | 'rain' | 'storm'
    }
  };
}

export class SaveManager {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getDefaultSave();
      const parsed = JSON.parse(raw);
      const def = getDefaultSave();
      // Merge safely
      const merged = {
        ...def,
        ...parsed,
        unlocked: { ...def.unlocked, ...(parsed.unlocked || {}) },
        configs: { ...def.configs, ...(parsed.configs || {}) },
        records: { ...def.records, ...(parsed.records || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) }
      };
      for (const car of CAR_LIST) {
        if (!merged.configs[car.id]) merged.configs[car.id] = defaultCarConfig(car);
      }
      return merged;
    } catch {
      return getDefaultSave();
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore quota errors
    }
  }

  getSelectedCar() {
    return CAR_LIST.find(c => c.id === this.data.selectedCarId) || CAR_LIST[0];
  }

  getCarConfig(carId) {
    return this.data.configs[carId] || defaultCarConfig(CAR_LIST[0]);
  }

  isUnlocked(carId) {
    return !!this.data.unlocked[carId];
  }

  addCredits(amount) {
    this.data.credits = Math.max(0, Math.round(this.data.credits + amount));
    this.save();
  }

  spendCredits(amount) {
    if (this.data.credits < amount) return false;
    this.data.credits -= amount;
    this.save();
    return true;
  }

  unlockCar(carId, price) {
    if (this.isUnlocked(carId)) return true;
    if (!this.spendCredits(price)) return false;
    this.data.unlocked[carId] = true;
    this.data.selectedCarId = carId;
    this.save();
    return true;
  }
}
