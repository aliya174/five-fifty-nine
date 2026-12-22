import type { PlaceConfig } from '../types/game';

export const PLACES: PlaceConfig[] = [
  {
    id: 'bedroom',
    name: 'Bedroom',
    timeRange: '12:00 – 2:00',
    bgColor: 0x070914,
    gridColor: 0x161c36,
    accentColor: 0x8b5cf6,
    ambientTint: 0x1e1b4b,
    floorLabel: 'DESK LAMP ZONE',
  },
  {
    id: 'hall',
    name: 'Hackathon Hall',
    timeRange: '2:00 – 4:00',
    bgColor: 0x080d1c,
    gridColor: 0x162844,
    accentColor: 0x22d3ee,
    ambientTint: 0x0e293d,
    floorLabel: 'TABLE 14 // OVERCLOCK',
  },
  {
    id: 'stage',
    name: 'Demo Stage',
    timeRange: '4:00 – 5:59',
    bgColor: 0x110716,
    gridColor: 0x2e1538,
    accentColor: 0xff4d6d,
    ambientTint: 0x3b0f26,
    floorLabel: 'FINAL SUBMISSION STAGE',
  },
];

export function getPlaceForProgress(timeProgress: number): PlaceConfig {
  if (timeProgress < 1 / 3) return PLACES[0];
  if (timeProgress < 2 / 3) return PLACES[1];
  return PLACES[2];
}
