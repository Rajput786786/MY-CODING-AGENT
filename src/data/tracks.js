/**
 * Track definitions.
 *
 * A track is a centreline (x/z points, metres) plus a width. Everything else
 * (road mesh, markings, barriers, decor) is generated from it at load time.
 *
 * Design rules from the PRD:
 *  - readable road boundaries, clear start/finish, no invisible walls
 *  - Nature Run: long, mostly-straight speed section with only gentle bends
 *  - Airport Runway: very long straight + wide paved area for drifting
 */

export const TRACKS = [
  {
    id: 'nature',
    name: 'Nature Run',
    klass: 'Mountain • Forest • Desert',
    desc: 'A long scenic point-to-point road. Mostly straight with gentle bends — built for top-speed runs.',
    width: 12.5,
    shoulder: 2.6,
    surface: 'asphalt',
    decor: 'nature',
    startZ: 0,
    modes: ['free', 'speedtest', 'drag', 'drift', 'timetrial'],
    points: [
      [0, -40], [0, 260], [10, 430], [46, 600], [104, 745],
      [150, 920], [152, 1120], [112, 1300], [48, 1440], [8, 1600],
      [0, 1780], [26, 1950], [78, 2110], [128, 2240],
    ],
    checkpoints: [0.28, 0.55, 0.82, 1.0],
  },
  {
    id: 'airport',
    name: 'Airport Runway',
    klass: 'Airfield • Paved',
    desc: 'One huge runway and a broad apron. Drag racing, 0–speed tests and open drift space.',
    width: 58,
    shoulder: 6,
    surface: 'runway',
    decor: 'airport',
    startZ: 0,
    modes: ['free', 'drag', 'speedtest', 'drift', 'timetrial'],
    points: [
      [0, -60], [0, 300], [0, 700], [0, 1100], [0, 1500], [0, 1900], [0, 2260],
    ],
    checkpoints: [0.35, 0.7, 1.0],
  },
];

export const TRACKS_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

export function getTrack(id) {
  return TRACKS_BY_ID[id] || TRACKS[0];
}

export const MODES = {
  free: {
    id: 'free',
    name: 'Free Drive',
    desc: 'No pressure. Learn the car and the road.',
    icon: '∞',
  },
  drag: {
    id: 'drag',
    name: 'Drag Race',
    desc: '400 m, head to head, from a standing start.',
    icon: '⇉',
  },
  drift: {
    id: 'drift',
    name: 'Drift Challenge',
    desc: 'Score from sustained slides — angle, speed and time all count.',
    icon: '◎',
  },
  speedtest: {
    id: 'speedtest',
    name: 'Speed Test',
    desc: '0–100 km/h, 0–200 km/h and your measured top speed.',
    icon: '⟶',
  },
  timetrial: {
    id: 'timetrial',
    name: 'Time Trial',
    desc: 'Race the clock through the checkpoints and set a record.',
    icon: '⏱',
  },
};

export const LOADING_TIPS = [
  'Brake <b>before</b> the corner, then get back on the throttle early.',
  'Handbrake instantly cuts rear grip — the fastest way into a drift.',
  'Press and hold <b>Accelerate</b> from the countdown to launch cleanly.',
  'Rainbow Mode changes the camera. Cockpit view is the hardest and fastest.',
  'Long drifts score far more than short flicks — keep the angle steady.',
  'Off the road you lose grip and speed. Get back on the tarmac fast.',
  'Top speed runs work best on the Airport Runway.',
  'Drift score needs speed. Spinning on the spot scores nothing.',
];
