import type { PlaceConfig } from '../types/game';

export const PLACES: PlaceConfig[] = [
  {
    id: 'bedroom',
    name: 'Bedroom',
    timeRange: '12:00 – 2:00',
    bgColor: 0x4b3fb5,
    gridColor: 0x5749c6,
    accentColor: 0xffd23f,
    ambientTint: 0x1e1b4b,
    floorLabel: 'DESK LAMP ZONE',
  },
  {
    id: 'hall',
    name: 'Hackathon Hall',
    timeRange: '2:00 – 4:00',
    bgColor: 0x0f8fa8,
    gridColor: 0x14a0ba,
    accentColor: 0xb8fff4,
    ambientTint: 0x0e293d,
    floorLabel: 'TABLE 14 // OVERCLOCK',
  },
  {
    id: 'stage',
    name: 'Demo Stage',
    timeRange: '4:00 – 5:59',
    bgColor: 0xb8336f,
    gridColor: 0xc9427e,
    accentColor: 0xffe14d,
    ambientTint: 0x3b0f26,
    floorLabel: 'FINAL SUBMISSION STAGE',
  },
];

export function getPlaceForProgress(timeProgress: number): PlaceConfig {
  if (timeProgress < 1 / 3) return PLACES[0];
  if (timeProgress < 2 / 3) return PLACES[1];
  return PLACES[2];
}
