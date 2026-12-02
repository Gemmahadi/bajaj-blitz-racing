// Bajaj Blitz: Pasar Malam Grand Prix — every tuning number, colour and name in one place.
// The world is a fixed 3600x2400 night-market street circuit; the renderer scales a 1280x720
// logical view over it, so no rule below depends on the browser window size.

export const STEP = 1 / 60;
export const LAPS = 3;
export const WORLD = { width: 3600, height: 2400 };
export const VIEW = { width: 1280, height: 720 };

/** Road width in world pixels; the sidewalk band is drawn a little wider than this. */
export const TRACK_HALF_WIDTH = 90;
export const SIDEWALK_HALF_WIDTH = 116;

/** Centreline control points, clockwise, starting on the start/finish straight. The big arc
 *  around (1350, 800) is the Bundaran HI roundabout: the road sweeps ~200 degrees around the
 *  fountain plaza, so the circuit's shape reads at a glance on the minimap too. */
export const TRACK_POINTS = [
  [420, 1980], [900, 1980], [1600, 1980], [2250, 1980],
  [2680, 1920], [2960, 1680], [2920, 1360], [2620, 1160],
  [2280, 1060], [2080, 820], [2280, 560], [2100, 330],
  [1680, 270], [1300, 280], [950, 360], [700, 600],
  [660, 950], [820, 1240], [1080, 1380], [1020, 1680],
  [760, 1830], [540, 1900], // closing dip stays above the start straight (never crosses it)
];

/** The roundabout plaza in the middle of the big arc: fountain + statue, drawn on the ground. */
export const PLAZA = { x: 1350, y: 800, radius: 350, fountain: 120 };

/** Where the checkered line sits on the start straight (world x), and the gantry text. */
export const FINISH_X = 900;
export const GANTRY_TEXT = 'PASAR MALAM GP';

/** Boost pads sit at these fractions of the lap; cones guard these fractions of the lap. */
export const BOOST_FRACTIONS = [0.10, 0.45, 0.72];
export const CONE_FRACTIONS = [0.30, 0.52, 0.60];

/** Six vehicles, one silhouette and one handling character each. Top speed is in world px/s;
 *  the HUD shows km/h as px/s * KMH_PER_PX. Rubber-band numbers live in ai.js. */
export const KMH_PER_PX = 0.32;

export const VEHICLES = [
  {
    id: 'player', name: 'KAMU', title: 'Bajaj Blitz', kind: 'bajaj',
    body: '#ff7a1a', trim: '#ffd23f', topSpeed: 560, accel: 430, grip: 6.5,
    steer: 2.7, radius: 24, length: 46, width: 30, drift: 0.55,
  },
  {
    id: 'biru', name: 'BUDI', title: 'Bajaj Biru', kind: 'bajaj',
    body: '#1e88e5', trim: '#bbdefb', topSpeed: 545, accel: 490, grip: 6.9,
    steer: 2.8, radius: 24, length: 46, width: 30, drift: 0.5,
  },
  {
    id: 'ojek', name: 'SARI', title: 'Ojek Hijau', kind: 'motor',
    body: '#43a047', trim: '#c8e6c9', topSpeed: 625, accel: 390, grip: 4.6,
    steer: 3.1, radius: 20, length: 50, width: 18, drift: 0.85,
  },
  {
    id: 'taksi', name: 'AGUS', title: 'Taksi Kuning', kind: 'sedan',
    body: '#fdd835', trim: '#212121', topSpeed: 645, accel: 340, grip: 6.1,
    steer: 2.4, radius: 25, length: 54, width: 28, drift: 0.4,
  },
  {
    id: 'angkot', name: 'RINA', title: 'Angkot Merah', kind: 'bus',
    body: '#e53935', trim: '#ffcdd2', topSpeed: 500, accel: 370, grip: 7.6,
    steer: 2.2, radius: 27, length: 62, width: 30, drift: 0.3,
  },
  {
    id: 'pickup', name: 'DEDI', title: 'Pickup Ungu', kind: 'pickup',
    body: '#8e24aa', trim: '#e1bee7', topSpeed: 585, accel: 460, grip: 6.3,
    steer: 2.5, radius: 25, length: 56, width: 30, drift: 0.5,
  },
];

/** Night-market palette: asphalt, neon and warm stall light against a dark blue night. */
export const PALETTE = {
  night: '#0b101c',
  ground: '#121826',
  block: '#1a2233',
  building: '#232c40',
  buildingLit: '#ffd166',
  asphalt: '#262b33',
  asphaltEdge: '#3a4150',
  curbRed: '#d64545',
  curbWhite: '#e8e8e8',
  lineWhite: '#dfe6ee',
  lineYellow: '#e8c33a',
  sidewalk: '#2c3340',
  grass: '#16241a',
  plaza: '#2e2a3a',
  fountain: '#3fc1e8',
  gold: '#f2c14e',
  boost: '#39d353',
  boostDark: '#1d7a33',
  smoke: 'rgba(200, 205, 215, 0.55)',
  skid: 'rgba(8, 8, 10, 0.55)',
  hudPanel: 'rgba(10, 14, 24, 0.72)',
  hudBorder: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f6fa',
  muted: '#9aa5b5',
  accent: '#ffb020',
  red: '#ff5252',
  green: '#4ade80',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const FONT_DISPLAY = '"Arial Black", "Trebuchet MS", system-ui, sans-serif';

/** localStorage keys for the time-trial bests (this browser only). */
export const BEST_LAP_KEY = 'bajaj-blitz.best-lap';
export const BEST_RACE_KEY = 'bajaj-blitz.best-race';

/** A tiny deterministic RNG (mulberry32) so staged screenshots repeat exactly. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
