/**
 * Vehicle roster — 12 original LR MOTORSPORT designs.
 *
 * IMPORTANT (legal): these are ORIGINAL designs owned by the project, deliberately
 * NOT reproductions of real manufacturer vehicles. Body-class archetypes
 * (wedge hypercar, mid-engine berlinetta, muscle coupe, ...) are followed so each
 * car reads correctly, but no trademark, badge or proprietary shape is copied.
 * See docs/ASSET_AND_RIGHTS.md before swapping in any licensed model.
 *
 * All shape values are normalised to the car's own length (L) and height (H)
 * so the builder can scale one profile into very different silhouettes.
 */

const P = {
  // shared defaults, overridden per car
  clearance: 0.115,
  tumblehome: 0.16,
  noseTaper: 0.2,
  tailTaper: 0.14,
  wing: 'lip',
  exhaust: 2,
};

export const CARS = [
  {
    id: 'vortex_x1',
    name: 'Vortex X1',
    klass: 'Hypercar',
    tagline: 'Wedge nose. V12 howl. No compromise.',
    dims: { length: 4.95, width: 2.04, height: 1.14, wheelbase: 2.82, wheelRadius: 0.355, wheelWidth: 0.34 },
    shape: {
      beltH: 0.70, roofH: 1.0, hoodH: 0.555, noseH: 0.40, tailH: 0.66, deckH: 0.685,
      cabinFront: 0.10, cabinRear: -0.20, windshieldRake: 0.30, rearRake: 0.14,
      tumblehome: 0.20, noseTaper: 0.235, tailTaper: 0.16, archRadius: 1.16,
    },
    wing: 'gt',
    exhaust: 1,
    engine: { mass: 1620, power: 1.0, gears: 7, topSpeedKph: 348, zeroTo100: 2.6, grip: 1.06, drift: 8 },
    paints: ['#d81f2a', '#f2f4f8', '#12141a', '#1c3f8f', '#c9a227'],
    accent: '#111',
  },
  {
    id: 'corsa_296',
    name: 'Corsa 296',
    klass: 'Supercar',
    tagline: 'Compact berlinetta with a hybrid heart.',
    dims: { length: 4.60, width: 1.96, height: 1.19, wheelbase: 2.60, wheelRadius: 0.335, wheelWidth: 0.30 },
    shape: {
      beltH: 0.715, roofH: 1.0, hoodH: 0.56, noseH: 0.44, tailH: 0.70, deckH: 0.72,
      cabinFront: 0.02, cabinRear: -0.24, windshieldRake: 0.34, rearRake: 0.16,
      tumblehome: 0.22, noseTaper: 0.21, tailTaper: 0.15, archRadius: 1.14,
    },
    wing: 'duck',
    exhaust: 2,
    engine: { mass: 1470, power: 0.95, gears: 8, topSpeedKph: 330, zeroTo100: 2.9, grip: 1.04, drift: 8 },
    paints: ['#c8102e', '#e8eaee', '#1b2f6b', '#0f1116'],
    accent: '#1b2f6b',
  },
  {
    id: 'aetheon',
    name: 'Aetheon',
    klass: 'Luxury Hypercar',
    tagline: 'Low, wide, and impossibly calm at speed.',
    dims: { length: 5.02, width: 2.06, height: 1.16, wheelbase: 2.94, wheelRadius: 0.36, wheelWidth: 0.36 },
    shape: {
      beltH: 0.68, roofH: 1.0, hoodH: 0.545, noseH: 0.415, tailH: 0.665, deckH: 0.69,
      cabinFront: 0.08, cabinRear: -0.22, windshieldRake: 0.32, rearRake: 0.13,
      tumblehome: 0.185, noseTaper: 0.22, tailTaper: 0.17, archRadius: 1.16,
    },
    wing: 'none',
    exhaust: 2,
    engine: { mass: 1995, power: 1.02, gears: 8, topSpeedKph: 352, zeroTo100: 2.5, grip: 1.02, drift: 7 },
    paints: ['#1d3a72', '#cfd4dc', '#0a0c10', '#5c1d22'],
    accent: '#c9a227',
  },
  {
    id: 'sprint_750',
    name: 'Sprint 750',
    klass: 'Supercar',
    tagline: 'Cab-forward teardrop. Pure airflow.',
    dims: { length: 4.57, width: 1.98, height: 1.16, wheelbase: 2.67, wheelRadius: 0.34, wheelWidth: 0.32 },
    shape: {
      beltH: 0.70, roofH: 1.0, hoodH: 0.53, noseH: 0.40, tailH: 0.68, deckH: 0.70,
      cabinFront: 0.14, cabinRear: -0.18, windshieldRake: 0.36, rearRake: 0.18,
      tumblehome: 0.24, noseTaper: 0.235, tailTaper: 0.15, archRadius: 1.15,
    },
    wing: 'duck',
    exhaust: 1,
    engine: { mass: 1419, power: 0.93, gears: 7, topSpeedKph: 332, zeroTo100: 2.8, grip: 1.07, drift: 9 },
    paints: ['#ff6b1a', '#c9ced6', '#22262e', '#0e1014'],
    accent: '#ff6b1a',
  },
  {
    id: 'gt3_rs',
    name: 'GT3 RS',
    klass: 'Track Coupe',
    tagline: 'Rear engine, swan-neck wing, zero excuses.',
    dims: { length: 4.62, width: 1.98, height: 1.26, wheelbase: 2.53, wheelRadius: 0.35, wheelWidth: 0.33 },
    shape: {
      beltH: 0.665, roofH: 1.0, hoodH: 0.50, noseH: 0.455, tailH: 0.70, deckH: 0.735,
      cabinFront: -0.02, cabinRear: -0.30, windshieldRake: 0.30, rearRake: 0.21,
      tumblehome: 0.20, noseTaper: 0.175, tailTaper: 0.20, archRadius: 1.20,
    },
    wing: 'swan',
    exhaust: 2,
    engine: { mass: 1450, power: 0.90, gears: 7, topSpeedKph: 296, zeroTo100: 3.2, grip: 1.12, drift: 8 },
    paints: ['#f4f6f8', '#1f4d3a', '#6d737c', '#0c0e12'],
    accent: '#c8102e',
  },
  {
    id: 'm_sport_cs',
    name: 'M-Sport CS',
    klass: 'Performance Coupe',
    tagline: 'Long bonnet, big grille, track-bred.',
    dims: { length: 4.79, width: 1.94, height: 1.38, wheelbase: 2.86, wheelRadius: 0.34, wheelWidth: 0.31 },
    shape: {
      beltH: 0.70, roofH: 1.0, hoodH: 0.615, noseH: 0.545, tailH: 0.76, deckH: 0.775,
      cabinFront: 0.08, cabinRear: -0.22, windshieldRake: 0.26, rearRake: 0.20,
      tumblehome: 0.15, noseTaper: 0.12, tailTaper: 0.12, archRadius: 1.16,
    },
    wing: 'lip',
    exhaust: 4,
    engine: { mass: 1625, power: 0.83, gears: 8, topSpeedKph: 307, zeroTo100: 3.7, grip: 1.0, drift: 7 },
    paints: ['#8b939e', '#0d0f13', '#eef1f4', '#2a4b8d'],
    accent: '#c8102e',
  },
  {
    id: 'black_arrow',
    name: 'Black Arrow',
    klass: 'Track Supercar',
    tagline: 'Very long bonnet. Very short patience.',
    dims: { length: 4.92, width: 2.02, height: 1.29, wheelbase: 2.86, wheelRadius: 0.355, wheelWidth: 0.34 },
    shape: {
      beltH: 0.69, roofH: 1.0, hoodH: 0.60, noseH: 0.50, tailH: 0.75, deckH: 0.78,
      cabinFront: -0.04, cabinRear: -0.30, windshieldRake: 0.32, rearRake: 0.22,
      tumblehome: 0.19, noseTaper: 0.15, tailTaper: 0.16, archRadius: 1.20,
    },
    wing: 'gt',
    exhaust: 2,
    engine: { mass: 1520, power: 0.97, gears: 7, topSpeedKph: 325, zeroTo100: 3.1, grip: 1.09, drift: 9 },
    paints: ['#9aa1ab', '#0a0b0e', '#3a3f47', '#c8102e'],
    accent: '#f5c451',
  },
  {
    id: 'nightblade',
    name: 'Nightblade',
    klass: 'Street Performance',
    tagline: 'Muscular, squared-off, brutally quick.',
    dims: { length: 4.71, width: 1.95, height: 1.37, wheelbase: 2.78, wheelRadius: 0.345, wheelWidth: 0.32 },
    shape: {
      beltH: 0.71, roofH: 1.0, hoodH: 0.64, noseH: 0.58, tailH: 0.80, deckH: 0.80,
      cabinFront: 0.02, cabinRear: -0.24, windshieldRake: 0.25, rearRake: 0.19,
      tumblehome: 0.13, noseTaper: 0.10, tailTaper: 0.13, archRadius: 1.18,
    },
    wing: 'lip',
    exhaust: 2,
    engine: { mass: 1752, power: 0.85, gears: 6, topSpeedKph: 315, zeroTo100: 3.4, grip: 1.03, drift: 8 },
    paints: ['#4a4f58', '#f0f2f5', '#c8102e', '#0b0d11'],
    accent: '#8b9199',
  },
  {
    id: 'apex_6',
    name: 'Apex 6',
    klass: 'Sports Coupe',
    tagline: 'Long bonnet, short cabin, huge grip.',
    dims: { length: 4.50, width: 1.89, height: 1.29, wheelbase: 2.47, wheelRadius: 0.335, wheelWidth: 0.30 },
    shape: {
      beltH: 0.685, roofH: 1.0, hoodH: 0.585, noseH: 0.545, tailH: 0.74, deckH: 0.75,
      cabinFront: 0.0, cabinRear: -0.26, windshieldRake: 0.29, rearRake: 0.20,
      tumblehome: 0.17, noseTaper: 0.135, tailTaper: 0.15, archRadius: 1.16,
    },
    wing: 'duck',
    exhaust: 2,
    engine: { mass: 1540, power: 0.84, gears: 8, topSpeedKph: 295, zeroTo100: 3.9, grip: 1.05, drift: 9 },
    paints: ['#1f7ae0', '#eef1f4', '#f5c451', '#c8102e'],
    accent: '#12141a',
  },
  {
    id: 'stallion',
    name: 'Stallion',
    klass: 'Muscle Coupe',
    tagline: 'Fastback roof, broad shoulders, V8 rumble.',
    dims: { length: 4.90, width: 1.99, height: 1.36, wheelbase: 2.86, wheelRadius: 0.35, wheelWidth: 0.34 },
    shape: {
      beltH: 0.72, roofH: 1.0, hoodH: 0.635, noseH: 0.575, tailH: 0.79, deckH: 0.795,
      cabinFront: 0.06, cabinRear: -0.20, windshieldRake: 0.27, rearRake: 0.22,
      tumblehome: 0.14, noseTaper: 0.11, tailTaper: 0.12, archRadius: 1.17,
    },
    wing: 'none',
    exhaust: 2,
    engine: { mass: 1765, power: 0.86, gears: 6, topSpeedKph: 301, zeroTo100: 4.1, grip: 0.99, drift: 10 },
    paints: ['#12224a', '#0c0e12', '#c8102e', '#dfe3e8'],
    accent: '#c0c6cf',
  },
  {
    id: 'stingray_z',
    name: 'Stingray Z',
    klass: 'Mid-Engine Sports',
    tagline: 'Angular nose, huge haunches, quad exhaust.',
    dims: { length: 4.70, width: 1.96, height: 1.22, wheelbase: 2.72, wheelRadius: 0.345, wheelWidth: 0.32 },
    shape: {
      beltH: 0.70, roofH: 1.0, hoodH: 0.555, noseH: 0.47, tailH: 0.71, deckH: 0.72,
      cabinFront: 0.06, cabinRear: -0.24, windshieldRake: 0.33, rearRake: 0.17,
      tumblehome: 0.21, noseTaper: 0.20, tailTaper: 0.15, archRadius: 1.17,
    },
    wing: 'duck',
    exhaust: 4,
    engine: { mass: 1560, power: 0.95, gears: 8, topSpeedKph: 320, zeroTo100: 3.0, grip: 1.08, drift: 9 },
    paints: ['#d4262f', '#f0f2f5', '#7b8189', '#10203f'],
    accent: '#12141a',
  },
  {
    id: 'r10_quattro',
    name: 'R10 Quattro',
    klass: 'Mid-Engine Supercar',
    tagline: 'Low cabin, side blade, ten cylinders.',
    dims: { length: 4.43, width: 1.94, height: 1.24, wheelbase: 2.65, wheelRadius: 0.34, wheelWidth: 0.31 },
    shape: {
      beltH: 0.695, roofH: 1.0, hoodH: 0.55, noseH: 0.48, tailH: 0.72, deckH: 0.73,
      cabinFront: 0.05, cabinRear: -0.26, windshieldRake: 0.34, rearRake: 0.18,
      tumblehome: 0.22, noseTaper: 0.19, tailTaper: 0.16, archRadius: 1.16,
    },
    wing: 'duck',
    exhaust: 2,
    engine: { mass: 1595, power: 0.92, gears: 7, topSpeedKph: 331, zeroTo100: 3.1, grip: 1.06, drift: 8 },
    paints: ['#9aa0a6', '#c8102e', '#1c3f8f', '#0b0d11'],
    accent: '#20242b',
  },
];

export const CARS_BY_ID = Object.fromEntries(CARS.map((c) => [c.id, c]));

export function getCar(id) {
  return CARS_BY_ID[id] || CARS[0];
}

/** Normalise shape defaults so the builder never reads undefined values. */
export function resolvedShape(car) {
  return { ...P, ...car.shape };
}

/** 0-1 stat bars used by the garage UI (game tuning values, NOT manufacturer figures). */
export function statBars(car) {
  const e = car.engine;
  const speed = Math.min(1, (e.topSpeedKph - 250) / 110);
  const accel = Math.min(1, (5.2 - e.zeroTo100) / 3.0);
  const handling = Math.min(1, (e.grip - 0.94) / 0.2);
  const braking = Math.min(1, (e.grip - 0.93) / 0.22);
  const drift = e.drift / 10;
  return { speed, accel, handling, braking, drift };
}
