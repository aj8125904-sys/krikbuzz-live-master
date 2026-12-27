export type ShotIntent = 'defend' | 'ground' | 'loft' | 'helicopter' | 'sweep' | 'cut' | 'pull' | 'flick';
export type FootworkMode = 'front' | 'back' | 'advance';
export type DeliveryType =
  | 'fast'
  | 'inswing'
  | 'outswing'
  | 'bouncer'
  | 'yorker'
  | 'cutter'
  | 'off_spin'
  | 'leg_spin'
  | 'googly';
export type BowlerSide = 'over' | 'round';
export type FieldPreset = 'attacking' | 'balanced' | 'defensive' | 'death';
export type PitchType = 'flat' | 'green' | 'dusty' | 'bouncy';
export type Difficulty = 'club' | 'pro' | 'world_class';
export type CameraAngle = 'auto' | 'broadcast' | 'batter' | 'bowler' | 'side' | 'ballcam' | 'aerial';
export type UserRole = 'bat' | 'bowl';
export type UmpireSignal = 'none' | 'four' | 'six' | 'out' | 'wide' | 'noball';

export type DeliveryPhase =
  | 'ready'          // Waiting for user to press BOWL (if bowling) or FACE BALL / auto-runup (if batting)
  | 'runup'          // Bowler sprinting to crease and delivering
  | 'ball_to_bat'    // Ball flying bowler -> pitch -> batter (timing window active for batting!)
  | 'ball_in_play'   // Post-contact flight, bounce, fielder chasing, batters running
  | 'celebrate'      // Umpire signal, wicket/boundary celebration
  | 'replay';        // Playing recorded frames in slow-motion

export interface TeamSide {
  name: string;
  short: string;
  color: string;
  players: string[];
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal: string;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface BallLogEntry {
  seq: number;
  overLabel: string;
  label: string;
  runs: number;
  isWicket: boolean;
  isExtra: boolean;
  extraType?: 'wide' | 'noball';
  desc: string;
  speedKph: number;
  deliveryType: DeliveryType;
  angleDeg: number;
  distance: number; // 0..1
  pitchX: number;
  pitchZ: number;
}

export interface ReplayFrame {
  t: number; // seconds from delivery start
  phase: 'runup' | 'ball_to_bat' | 'ball_in_play' | 'celebrate';
  ballPos: [number, number, number];
  ballVisible: boolean;
  bowlerZ: number;
  bowlerX: number;
  bowlerRunPhase: number;
  bowlerActionPhase: number; // 0..1
  batterZ: number;
  batterX: number;
  nonStrikerZ: number;
  batterSwingPhase: number; // 0..1
  batterShotAngle: number;
  batterLoft: boolean;
  batterFootwork: FootworkMode;
  batterRunning: boolean;
  runPhase: number;
  bailLPos: [number, number, number];
  bailLRot: [number, number, number];
  bailRPos: [number, number, number];
  bailRRot: [number, number, number];
  stumpTilt: number;
  umpireSignal: UmpireSignal;
  chaserIdx: number;
  chaserPos: [number, number, number];
  keeperX: number;
  keeperDive: number;
}

export interface MatchInningsData {
  inningsNumber: 1 | 2;
  battingTeam: TeamSide;
  bowlingTeam: TeamSide;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  fours: number;
  sixes: number;
  freeHit: boolean;
  strikerIdx: number;
  nonStrikerIdx: number;
  bowlerIdx: number;
  lastBowlerIdx: number;
  batterCard: BatterStats[];
  bowlerCard: BowlerStats[];
  ballLog: BallLogEntry[];
  wagonSpokes: Array<{ angleDeg: number; distance: number; runs: number; isWicket: boolean }>;
}

export interface MatchState3D {
  stage: 'setup' | 'toss' | 'playing' | 'innings_break' | 'completed';
  leagueId: string;
  oversLimit: number;
  pitchType: PitchType;
  difficulty: Difficulty;
  myTeam: TeamSide;
  oppTeam: TeamSide;
  tossCall: 'heads' | 'tails';
  tossWinner: 'user' | 'opponent' | null;
  tossResultSide: 'heads' | 'tails' | null;
  tossSummary: string;
  userFirstRole: UserRole;
  currentInnings: 1 | 2;
  target: number | null;
  innings1: MatchInningsData;
  innings2: MatchInningsData | null;
  needsBowlerSelection: boolean;
  needsBatterSelection: boolean;
  userWon: boolean;
  resultSummary: string;
}

export const DELIVERY_META: Record<
  DeliveryType,
  {
    label: string;
    short: string;
    baseSpeed: number;
    defaultSwing: number; // -1..1 (- = away/out, + = in)
    isSpinner: boolean;
    defaultLengthZ: number; // positive = closer to batter (+10.05 is batter stumps)
    arcBoost: number;
  }
> = {
  fast: { label: 'Fast Seam', short: 'FAST', baseSpeed: 144, defaultSwing: 0.05, isSpinner: false, defaultLengthZ: 3.4, arcBoost: 0.2 },
  inswing: { label: 'Inswinger', short: 'IN', baseSpeed: 138, defaultSwing: 0.72, isSpinner: false, defaultLengthZ: 5.0, arcBoost: 0.25 },
  outswing: { label: 'Outswinger', short: 'OUT', baseSpeed: 139, defaultSwing: -0.72, isSpinner: false, defaultLengthZ: 4.8, arcBoost: 0.25 },
  bouncer: { label: 'Bouncer', short: 'BNCR', baseSpeed: 145, defaultSwing: 0, isSpinner: false, defaultLengthZ: -1.6, arcBoost: 0.15 },
  yorker: { label: 'Yorker', short: 'YRKR', baseSpeed: 142, defaultSwing: 0.15, isSpinner: false, defaultLengthZ: 8.2, arcBoost: 0.1 },
  cutter: { label: 'Off Cutter', short: 'CUT', baseSpeed: 124, defaultSwing: 0.5, isSpinner: false, defaultLengthZ: 4.2, arcBoost: 0.55 },
  off_spin: { label: 'Off Spin', short: 'OSPN', baseSpeed: 89, defaultSwing: 0.8, isSpinner: true, defaultLengthZ: 4.6, arcBoost: 1.55 },
  leg_spin: { label: 'Leg Spin', short: 'LSPN', baseSpeed: 85, defaultSwing: -0.82, isSpinner: true, defaultLengthZ: 4.9, arcBoost: 1.65 },
  googly: { label: 'Googly', short: 'GGLY', baseSpeed: 84, defaultSwing: 0.78, isSpinner: true, defaultLengthZ: 5.2, arcBoost: 1.72 },
};

export const PITCH_META: Record<
  PitchType,
  { label: string; bounce: number; seam: number; spin: number; color: string; tint: string }
> = {
  flat: { label: 'Flat Batting Deck', bounce: 0.92, seam: 0.12, spin: 0.12, color: '#d4b886', tint: '#e4cca0' },
  green: { label: 'Green Seam Track', bounce: 1.04, seam: 0.52, spin: 0.1, color: '#b4af78', tint: '#8ca868' },
  dusty: { label: 'Dusty Turner', bounce: 0.78, seam: 0.14, spin: 0.62, color: '#c49d72', tint: '#b08758' },
  bouncy: { label: 'Bouncy Pace Deck', bounce: 1.24, seam: 0.28, spin: 0.15, color: '#cbb590', tint: '#dccaa7' },
};

export const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; ballSpeedScale: number; timingWindowScale: number; aiBatSkill: number; aiBowlSkill: number }
> = {
  club: { label: 'Club', ballSpeedScale: 0.82, timingWindowScale: 1.35, aiBatSkill: 0.78, aiBowlSkill: 0.78 },
  pro: { label: 'Pro', ballSpeedScale: 1.0, timingWindowScale: 1.0, aiBatSkill: 1.0, aiBowlSkill: 1.0 },
  world_class: { label: 'World Class', ballSpeedScale: 1.2, timingWindowScale: 0.78, aiBatSkill: 1.25, aiBowlSkill: 1.22 },
};

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
