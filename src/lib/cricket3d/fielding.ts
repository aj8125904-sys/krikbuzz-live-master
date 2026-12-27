import type { FieldPreset } from './types';

// 9 outfielder positions around the striker's crease at (0, 8.8).
// Pitch runs along Z: bowler end is -10.05, batter end is +10.05.
// Looking from bowler toward batter: -X = OFF side (left for viewer? Wait: standard broadcast from bowler looks toward +Z):
// From bowler (0, -10) looking toward batter (0, +10): RIGHT hand side of screen is -X (Off-side for right-hander), LEFT hand side is +X (Leg-side).
export const FIELD_PRESETS: Record<FieldPreset, Array<{ name: string; x: number; z: number }>> = {
  attacking: [
    { name: '1st Slip', x: -3.2, z: 13.8 },
    { name: 'Gully', x: -7.5, z: 11.4 },
    { name: 'Point', x: -15.5, z: 7.2 },
    { name: 'Extra Cover', x: -16.2, z: -2.2 },
    { name: 'Mid-Off', x: -9.5, z: -12.5 },
    { name: 'Mid-On', x: 9.2, z: -12.2 },
    { name: 'Mid-Wicket', x: 16.0, z: -1.5 },
    { name: 'Square Leg', x: 16.5, z: 9.5 },
    { name: 'Short Fine Leg', x: 6.8, z: 17.5 },
  ],
  balanced: [
    { name: 'Slip', x: -3.6, z: 14.2 },
    { name: 'Third Man', x: -24.5, z: 28.0 },
    { name: 'Point', x: -19.5, z: 7.5 },
    { name: 'Cover', x: -20.5, z: -5.5 },
    { name: 'Long-Off', x: -14.0, z: -34.0 },
    { name: 'Mid-On', x: 12.5, z: -16.5 },
    { name: 'Deep Mid-Wicket', x: 35.0, z: -8.5 },
    { name: 'Square Leg', x: 20.5, z: 9.5 },
    { name: 'Fine Leg', x: 18.0, z: 31.0 },
  ],
  defensive: [
    { name: 'Third Man', x: -29.0, z: 32.0 },
    { name: 'Deep Point', x: -41.0, z: 9.5 },
    { name: 'Deep Cover', x: -37.0, z: -14.0 },
    { name: 'Long-Off', x: -16.5, z: -41.0 },
    { name: 'Long-On', x: 16.5, z: -41.0 },
    { name: 'Deep Mid-Wicket', x: 38.5, z: -13.0 },
    { name: 'Deep Square', x: 40.5, z: 12.5 },
    { name: 'Fine Leg', x: 22.0, z: 36.0 },
    { name: 'Cover Circle', x: -15.5, z: -2.0 },
  ],
  death: [
    { name: 'Third Man', x: -30.5, z: 31.0 },
    { name: 'Deep Point', x: -43.0, z: 11.0 },
    { name: 'Long-Off', x: -17.0, z: -44.5 },
    { name: 'Long-On', x: 17.0, z: -44.5 },
    { name: 'Cow Corner', x: 34.0, z: -26.0 },
    { name: 'Deep Mid-Wicket', x: 42.5, z: -5.0 },
    { name: 'Deep Square', x: 41.0, z: 16.0 },
    { name: 'Fine Leg', x: 19.0, z: 39.0 },
    { name: 'Short Cover', x: -13.5, z: -2.5 },
  ],
};

// Clamp interactive pitch target coordinates inside bowling landing zone
export function clampPitchTarget(x: number, z: number): { x: number; z: number } {
  return {
    x: Math.max(-1.45, Math.min(1.45, x)),
    z: Math.max(-3.6, Math.min(9.0, z)),
  };
}

export function describePitchTarget(x: number, z: number): { lineLabel: string; lengthLabel: string } {
  const lineLabel =
    x < -0.75 ? 'Wide Off' : x < -0.18 ? 'Outside Off' : x <= 0.18 ? 'Stumps' : x <= 0.75 ? 'Leg Stump' : 'Wide Leg';
  const lengthLabel =
    z >= 7.6 ? 'Yorker' : z >= 5.2 ? 'Full' : z >= 2.2 ? 'Good' : z >= -0.6 ? 'Back of Length' : 'Short / Bouncer';
  return { lineLabel, lengthLabel };
}

// Compute exact world target point for a shot angle in degrees (0 = straight down ground toward -Z,
// -90 = Off / Cover (-X), +90 = Leg / Mid-wicket (+X), ±180 = Fine leg / Third man (+Z)).
export function shotTargetWorld(angleDeg: number, distNorm: number, batterZ = 8.8): { x: number; z: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const r = distNorm * 56;
  return {
    x: Math.sin(rad) * r,
    z: batterZ - Math.cos(rad) * r,
  };
}

export function findNearestFielder(
  preset: FieldPreset,
  tx: number,
  tz: number,
): { idx: number; name: string; x: number; z: number; dist: number } {
  const list = FIELD_PRESETS[preset];
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < list.length; i++) {
    const dx = list[i].x - tx;
    const dz = list[i].z - tz;
    const d = Math.hypot(dx, dz);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const f = list[bestIdx];
  return { idx: bestIdx, name: f.name, x: f.x, z: f.z, dist: bestDist };
}
