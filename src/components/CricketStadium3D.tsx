import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Coins,
  Gamepad2,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api';
import { TeamLeagueBuilder } from './TeamLeagueBuilder';
import type { AuctionSquadLaunchPayload } from './AuctionRoomView';
import type {
  CustomTeamRecord,
  GameSessionRecord,
  LeagueRecord,
  LeagueStandingRecord,
  PlayerCatalogItem,
  UserProfile,
} from '../shared/types';

interface CricketStadium3DProps {
  user: UserProfile | null;
  auctionSquad?: AuctionSquadLaunchPayload | null;
  onRequestSignIn?: () => void;
}

type ShotId =
  | 'defend'
  | 'drive'
  | 'cut'
  | 'pull'
  | 'sweep'
  | 'flick'
  | 'loft'
  | 'helicopter';

type FootworkId = 'front' | 'back' | 'advance';
type ShotZoneId = 'third_man' | 'cover' | 'straight' | 'mid_wicket' | 'square_leg' | 'fine_leg';
type DeliveryId = 'fast' | 'outswing' | 'inswing' | 'bouncer' | 'yorker' | 'off_spin' | 'leg_spin';
type PitchLine = 'off' | 'middle' | 'leg';
type PitchLength = 'yorker' | 'full' | 'good' | 'short';
type PitchType = 'flat' | 'green' | 'dusty' | 'bouncy';
type Difficulty = 'club' | 'pro' | 'world_class';
type CameraPreset = 'broadcast' | 'stump' | 'follow' | 'aerial';
type PlayMode = 'bat_chase' | 'bowl_challenge';
type ArenaSubTab = 'play' | 'leagues' | 'records';

interface WagonSpoke {
  angleDeg: number;
  distance: number; // 0..1
  runs: number;
  isWicket: boolean;
}

interface BallLogItem {
  label: string;
  runs: number;
  isWicket: boolean;
  isExtra: boolean;
  desc: string;
}

interface MatchConfig {
  leagueId: string;
  mode: PlayMode;
  oversLimit: number;
  pitchType: PitchType;
  difficulty: Difficulty;
  battingTeam: { name: string; short: string; color: string; players: string[] };
  bowlingTeam: { name: string; short: string; color: string; players: string[] };
  target: number;
}

interface MatchSnapshotLocal {
  runs: number;
  wickets: number;
  legalBalls: number;
  fours: number;
  sixes: number;
  freeHit: boolean;
  strikerIdx: number;
  nonStrikerIdx: number;
  bowlerIdx: number;
  inningsEnded: boolean;
  won: boolean;
  resultSummary: string;
}

interface ActiveAnim {
  kind: 'idle' | 'bowling' | 'shot' | 'wicket';
  elapsed: number;
  duration: number;
  startPos: THREE.Vector3;
  bouncePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  peakHeight: number;
  hitRuns: number;
  hitIsWicket: boolean;
  hitIsExtra: boolean;
  hitLabel: string;
  hitDesc: string;
  hitAngleDeg: number;
  hitDist: number;
  shotId: ShotId;
  deliveryId: DeliveryId;
  umpireSignal: 'none' | 'four' | 'six' | 'out' | 'wide';
  resolved: boolean;
}

const SHOT_LIST: Array<{ id: ShotId; label: string; key: string; power: number; risk: number }> = [
  { id: 'defend', label: 'Defend', key: 'S', power: 0.25, risk: 0.05 },
  { id: 'drive', label: 'Drive', key: 'J', power: 0.72, risk: 0.14 },
  { id: 'cut', label: 'Cut', key: 'C', power: 0.75, risk: 0.17 },
  { id: 'pull', label: 'Pull', key: 'K', power: 0.85, risk: 0.21 },
  { id: 'sweep', label: 'Sweep', key: 'X', power: 0.76, risk: 0.19 },
  { id: 'flick', label: 'Flick', key: 'F', power: 0.72, risk: 0.13 },
  { id: 'loft', label: 'Loft 6', key: 'Space', power: 1.0, risk: 0.28 },
  { id: 'helicopter', label: 'Helicopter', key: 'Y', power: 1.08, risk: 0.32 },
];

const ZONE_LIST: Array<{ id: ShotZoneId; label: string; angleDeg: number }> = [
  { id: 'third_man', label: 'Third Man', angleDeg: -130 },
  { id: 'cover', label: 'Off / Cover', angleDeg: -65 },
  { id: 'straight', label: 'Straight', angleDeg: 0 },
  { id: 'mid_wicket', label: 'Mid-Wicket', angleDeg: 62 },
  { id: 'square_leg', label: 'Leg / Square', angleDeg: 108 },
  { id: 'fine_leg', label: 'Fine Leg', angleDeg: 145 },
];

const DELIVERY_LIST: Array<{ id: DeliveryId; label: string; speed: number; spin: number }> = [
  { id: 'fast', label: 'Fast', speed: 145, spin: 0 },
  { id: 'outswing', label: 'Outswing', speed: 138, spin: -0.2 },
  { id: 'inswing', label: 'Inswing', speed: 139, spin: 0.2 },
  { id: 'bouncer', label: 'Bouncer', speed: 143, spin: 0 },
  { id: 'yorker', label: 'Yorker', speed: 142, spin: 0 },
  { id: 'off_spin', label: 'Off-Spin', speed: 88, spin: 0.32 },
  { id: 'leg_spin', label: 'Leg-Spin', speed: 85, spin: -0.35 },
];

const PITCH_INFO: Record<PitchType, { label: string; bounce: number; seam: number; spin: number }> = {
  flat: { label: 'Flat Batting Deck', bounce: 0.9, seam: 0.1, spin: 0.1 },
  green: { label: 'Green Seam Track', bounce: 1.0, seam: 0.45, spin: 0.08 },
  dusty: { label: 'Dusty Turner', bounce: 0.72, seam: 0.12, spin: 0.5 },
  bouncy: { label: 'Bouncy Pace Deck', bounce: 1.25, seam: 0.25, spin: 0.12 },
};

const DIFFICULTY_INFO: Record<Difficulty, { label: string; speedMult: number; aiSkill: number }> = {
  club: { label: 'Club', speedMult: 0.85, aiSkill: 0.75 },
  pro: { label: 'Pro', speedMult: 1.15, aiSkill: 1.0 },
  world_class: { label: 'World Class', speedMult: 1.45, aiSkill: 1.28 },
};

const TRAIL_POINTS = 28;
const CROWD_COUNT = 440;

// Module-scope reusable math objects to guarantee zero GC in render loop
const _tmpCam = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpCurLook = new THREE.Vector3(0, 1.4, -3);
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

function createOutfieldTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const cx = 512;
  const cy = 512;

  ctx.fillStyle = '#1b5e2e';
  ctx.fillRect(0, 0, 1024, 1024);

  // Concentric mowing rings
  for (let r = 500; r > 0; r -= 38) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = (Math.floor(r / 38) % 2 === 0) ? '#1f6e34' : '#18592b';
    ctx.fill();
  }

  // Straight turf sheen stripes
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#a7f3d0' : '#052e16';
    ctx.fillRect(i * (1024 / 24), 0, 1024 / 48, 1024);
  }
  ctx.globalAlpha = 1;

  // Boundary rope & 30-yard circle
  ctx.strokeStyle = 'rgba(255,253,245,0.88)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 455, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([16, 12]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,253,245,0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, 205, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPitchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#b99867');
  grad.addColorStop(0.25, '#ceb07c');
  grad.addColorStop(0.5, '#d5ba86');
  grad.addColorStop(0.75, '#ceb07c');
  grad.addColorStop(1, '#b99867');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 1024);

  // Subtle footmark wear patches near both ends
  ctx.fillStyle = 'rgba(110, 82, 48, 0.25)';
  ctx.beginPath();
  ctx.ellipse(128, 165, 58, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(128, 860, 58, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle grain specks
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 1024;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92,68,38,0.12)' : 'rgba(255,244,214,0.1)';
    ctx.fillRect(x, y, 2, 3);
  }

  // White popping, bowling, and return creases
  ctx.strokeStyle = 'rgba(255,253,245,0.92)';
  ctx.lineWidth = 6;
  // Striker end (near bottom)
  ctx.beginPath();
  ctx.moveTo(16, 840);
  ctx.lineTo(240, 840);
  ctx.moveTo(30, 888);
  ctx.lineTo(226, 888);
  ctx.moveTo(42, 840);
  ctx.lineTo(42, 922);
  ctx.moveTo(214, 840);
  ctx.lineTo(214, 922);
  // Bowler end (near top)
  ctx.moveTo(16, 184);
  ctx.lineTo(240, 184);
  ctx.moveTo(30, 136);
  ctx.lineTo(226, 136);
  ctx.moveTo(42, 184);
  ctx.lineTo(42, 102);
  ctx.moveTo(214, 184);
  ctx.lineTo(214, 102);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawScoreboardCanvas(
  canvas: HTMLCanvasElement,
  title: string,
  scoreLine: string,
  subLine: string,
  bannerText: string,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#0B0825';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#F5D565';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#F5D565';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title.toUpperCase(), canvas.width / 2, 58);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 82px monospace';
  ctx.fillText(scoreLine, canvas.width / 2, 152);

  ctx.fillStyle = '#DCF29B';
  ctx.font = 'bold 30px monospace';
  ctx.fillText(subLine, canvas.width / 2, 206);

  if (bannerText) {
    ctx.fillStyle = bannerText.includes('WICKET') || bannerText.includes('OUT')
      ? '#E11D48'
      : '#F5D565';
    ctx.fillRect(48, 224, canvas.width - 96, 48);
    ctx.fillStyle = bannerText.includes('WICKET') || bannerText.includes('OUT')
      ? '#FFFFFF'
      : '#110D35';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(bannerText, canvas.width / 2, 258);
  }
}

function buildCompositeCricketer(opts: {
  jerseyMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  helmetMat?: THREE.MeshStandardMaterial;
  withBat?: boolean;
  withGloves?: boolean;
  isUmpire?: boolean;
}): {
  group: THREE.Group;
  batPivot?: THREE.Group;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
} {
  const group = new THREE.Group();

  // Legs (left/right)
  const legGeo = new THREE.CylinderGeometry(0.11, 0.095, 0.85, 8);
  const legL = new THREE.Mesh(legGeo, opts.pantsMat);
  legL.position.set(-0.14, 0.425, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, opts.pantsMat);
  legR.position.set(0.14, 0.425, 0);
  legR.castShadow = true;
  group.add(legL, legR);

  // Shoes
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
  const shoeGeo = new THREE.BoxGeometry(0.14, 0.1, 0.28);
  const shoeL = new THREE.Mesh(shoeGeo, shoeMat);
  shoeL.position.set(-0.14, 0.05, 0.06);
  const shoeR = new THREE.Mesh(shoeGeo, shoeMat);
  shoeR.position.set(0.14, 0.05, 0.06);
  group.add(shoeL, shoeR);

  // Pads for batter/keeper
  if (opts.withBat || opts.withGloves) {
    const padMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.32 });
    const padGeo = new THREE.BoxGeometry(0.17, 0.56, 0.1);
    const padL = new THREE.Mesh(padGeo, padMat);
    padL.position.set(-0.14, 0.36, 0.08);
    const padR = new THREE.Mesh(padGeo, padMat);
    padR.position.set(0.14, 0.36, 0.08);
    group.add(padL, padR);
  }

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.26), opts.jerseyMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  group.add(torso);

  // Neck + Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), opts.skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  group.add(head);

  if (opts.helmetMat) {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      opts.helmetMat,
    );
    helmet.position.y = 1.64;
    group.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.09, 0.16),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.78, roughness: 0.2 }),
    );
    visor.position.set(0, 1.56, 0.17);
    group.add(visor);
  } else if (opts.isUmpire) {
    const hat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.04, 16),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 }),
    );
    hat.position.y = 1.77;
    const hatTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.19, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 }),
    );
    hatTop.position.y = 1.84;
    group.add(hat, hatTop);
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.3, 1.38, 0);
  const armMeshL = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.56, 8), opts.jerseyMat);
  armMeshL.position.y = -0.26;
  leftArm.add(armMeshL);
  group.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.3, 1.38, 0);
  const armMeshR = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.56, 8), opts.jerseyMat);
  armMeshR.position.y = -0.26;
  rightArm.add(armMeshR);
  group.add(rightArm);

  let batPivot: THREE.Group | undefined;
  if (opts.withBat) {
    batPivot = new THREE.Group();
    batPivot.position.set(0.24, 1.05, 0.16);
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 }),
    );
    handle.position.y = -0.1;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.62, 0.055),
      new THREE.MeshStandardMaterial({ color: '#eab676', roughness: 0.52 }),
    );
    blade.position.y = -0.52;
    blade.castShadow = true;
    batPivot.add(handle, blade);
    batPivot.rotation.set(0.25, 0, -0.18);
    group.add(batPivot);
  }

  return { group, batPivot, leftArm, rightArm };
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function pitchCoordFromGrid(line: PitchLine, length: PitchLength): { x: number; z: number } {
  const x = line === 'off' ? -0.45 : line === 'leg' ? 0.45 : 0;
  const z =
    length === 'yorker' ? 8.6 : length === 'full' ? 6.2 : length === 'good' ? 3.4 : 0.4;
  return { x, z };
}

const STORAGE_KEY_3D_MATCH = 'krikbuzz-3d-match-v1';

interface Persisted3DState {
  selectedLeagueId: string;
  playMode: PlayMode;
  oversLimit: number;
  pitchType: PitchType;
  difficulty: Difficulty;
  myTeamKey: string;
  oppTeamKey: string;
  activeConfig: MatchConfig;
  matchState: MatchSnapshotLocal;
  wagonSpokes: WagonSpoke[];
  ballLog: BallLogItem[];
}

function readPersisted3DMatch(): Persisted3DState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_3D_MATCH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Persisted3DState>;
    if (!parsed.activeConfig || !parsed.matchState) return null;
    return parsed as Persisted3DState;
  } catch {
    return null;
  }
}

export function CricketStadium3D({
  user,
  auctionSquad,
  onRequestSignIn,
}: CricketStadium3DProps) {
  const [persisted] = useState<Persisted3DState | null>(() => readPersisted3DMatch());
  const [arenaTab, setArenaTab] = useState<ArenaSubTab>('play');
  const [leagues, setLeagues] = useState<LeagueRecord[]>([]);
  const [playersCatalog, setPlayersCatalog] = useState<PlayerCatalogItem[]>([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState(persisted?.selectedLeagueId ?? 'premier-t20');
  const [leagueTeams, setLeagueTeams] = useState<CustomTeamRecord[]>([]);
  const [standings, setStandings] = useState<LeagueStandingRecord[]>([]);
  const [loadingLeague, setLoadingLeague] = useState(false);

  const [sessions, setSessions] = useState<GameSessionRecord[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');

  // Pre-match config controls
  const [playMode, setPlayMode] = useState<PlayMode>(persisted?.playMode ?? 'bat_chase');
  const [oversLimit, setOversLimit] = useState<number>(persisted?.oversLimit ?? 2);
  const [pitchType, setPitchType] = useState<PitchType>(persisted?.pitchType ?? 'flat');
  const [difficulty, setDifficulty] = useState<Difficulty>(persisted?.difficulty ?? 'pro');
  const [myTeamKey, setMyTeamKey] = useState<string>(persisted?.myTeamKey ?? '');
  const [oppTeamKey, setOppTeamKey] = useState<string>(persisted?.oppTeamKey ?? '');
  const [tossBanner, setTossBanner] = useState<string | null>(null);

  // Live Match state
  const [activeConfig, setActiveConfig] = useState<MatchConfig>(
    persisted?.activeConfig ?? {
      leagueId: 'premier-t20',
      mode: 'bat_chase',
      oversLimit: 2,
      pitchType: 'flat',
      difficulty: 'pro',
      battingTeam: {
        name: 'Mumbai Mavericks',
        short: 'MUM',
        color: '#2563EB',
        players: ['Aarav Sharma', 'Ishaan Verma', 'Rohan Kulkarni', 'Kabir Nair', 'Devansh Patel', 'Arjun Menon'],
      },
      bowlingTeam: {
        name: 'Bengaluru Strikers',
        short: 'BLR',
        color: '#E11D48',
        players: ['Siddharth Reddy', 'Karan Malhotra', 'Vikram Shetty', 'Deepak Chawla', 'Rishabh Tiwari', 'Cameron Blake'],
      },
      target: 28,
    },
  );

  const [matchState, setMatchState] = useState<MatchSnapshotLocal>(
    persisted?.matchState ?? {
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      fours: 0,
      sixes: 0,
      freeHit: false,
      strikerIdx: 0,
      nonStrikerIdx: 1,
      bowlerIdx: 0,
      inningsEnded: false,
      won: false,
      resultSummary: '',
    },
  );
  const [wagonSpokes, setWagonSpokes] = useState<WagonSpoke[]>(persisted?.wagonSpokes ?? []);
  const [ballLog, setBallLog] = useState<BallLogItem[]>(persisted?.ballLog ?? []);
  const [callout, setCallout] = useState<{ label: string; desc: string; tone: 'gold' | 'crimson' | 'emerald' } | null>(null);

  // Batting & Bowling control state
  const [footwork, setFootwork] = useState<FootworkId>('front');
  const [shotZone, setShotZone] = useState<ShotZoneId>('straight');
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryId>('fast');
  const [pitchLine, setPitchLine] = useState<PitchLine>('off');
  const [pitchLength, setPitchLength] = useState<PitchLength>('good');
  const [timingValue, setTimingValue] = useState<number>(50);
  const [isAnimatingBall, setIsAnimatingBall] = useState(false);

  // Refs read inside single-mount Three.js loop
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const cameraPresetRef = useRef<CameraPreset>('broadcast');
  const pitchTargetRef = useRef<{ x: number; z: number; visible: boolean }>({
    x: -0.45,
    z: 3.4,
    visible: false,
  });
  const animRef = useRef<ActiveAnim>({
    kind: 'idle',
    elapsed: 0,
    duration: 1.5,
    startPos: new THREE.Vector3(0, 2.1, -9.2),
    bouncePos: new THREE.Vector3(0, 0.08, 3.2),
    targetPos: new THREE.Vector3(0, 1.0, 9.6),
    peakHeight: 2.2,
    hitRuns: 0,
    hitIsWicket: false,
    hitIsExtra: false,
    hitLabel: '',
    hitDesc: '',
    hitAngleDeg: 0,
    hitDist: 0,
    shotId: 'drive',
    deliveryId: 'fast',
    umpireSignal: 'none',
    resolved: true,
  });
  const matchRef = useRef<MatchSnapshotLocal>(matchState);
  const configRef = useRef<MatchConfig>(activeConfig);
  const timingRef = useRef<number>(50);
  const timingDirRef = useRef<number>(1);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const materialsRef = useRef<{
    batJersey: THREE.MeshStandardMaterial;
    bowlJersey: THREE.MeshStandardMaterial;
    scoreboardCanvas: HTMLCanvasElement;
    scoreboardTex: THREE.CanvasTexture;
  } | null>(null);
  const commitBallRef = useRef<(anim: ActiveAnim) => void>(() => {});
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
  }, [cameraPreset]);
  useEffect(() => {
    matchRef.current = matchState;
  }, [matchState]);
  useEffect(() => {
    configRef.current = activeConfig;
  }, [activeConfig]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    const pt = pitchCoordFromGrid(pitchLine, pitchLength);
    pitchTargetRef.current = { x: pt.x, z: pt.z, visible: playMode === 'bowl_challenge' };
  }, [pitchLine, pitchLength, playMode]);

  // Update 3D jersey colors & scoreboard without tearing down WebGL
  const refreshScoreboard3D = useCallback((banner = '') => {
    const mats = materialsRef.current;
    if (!mats) return;
    const cfg = configRef.current;
    const ms = matchRef.current;
    mats.batJersey.color.set(cfg.battingTeam.color);
    mats.bowlJersey.color.set(cfg.bowlingTeam.color);
    const title = `${cfg.battingTeam.short} vs ${cfg.bowlingTeam.short} · ${cfg.mode === 'bat_chase' ? 'CHASE' : 'DEFEND'}`;
    const scoreLine = `${ms.runs}/${ms.wickets} (${formatOvers(ms.legalBalls)}/${cfg.oversLimit})`;
    const need = Math.max(0, cfg.target - ms.runs);
    const rem = Math.max(0, cfg.oversLimit * 6 - ms.legalBalls);
    const subLine = ms.inningsEnded
      ? ms.resultSummary.slice(0, 32)
      : `TGT ${cfg.target} · NEED ${need} OFF ${rem}B`;
    drawScoreboardCanvas(mats.scoreboardCanvas, title, scoreLine, subLine, banner);
    mats.scoreboardTex.needsUpdate = true;
  }, []);

  useEffect(() => {
    refreshScoreboard3D(callout?.label ?? '');
  }, [activeConfig, matchState, callout, refreshScoreboard3D]);

  const playSfx = useCallback((kind: 'bat' | 'six' | 'four' | 'wicket' | 'bowl' | 'win') => {
    if (!soundEnabledRef.current) return;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (kind === 'bat') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.08);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.095);
      } else if (kind === 'bowl') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.16);
      } else if (kind === 'four' || kind === 'six' || kind === 'win') {
        osc.type = 'sawtooth';
        const base = kind === 'six' ? 392 : kind === 'win' ? 523 : 330;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.5, now + 0.25);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.start(now);
        osc.stop(now + 0.35);
      } else if (kind === 'wicket') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.28);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.31);
      }
    } catch {
      // AudioContext unavailable in headless/muted environments
    }
  }, []);

  // Load Leagues, Players, and Game Sessions from PostgreSQL
  const loadLeagueData = useCallback(async (leagueId: string) => {
    setLoadingLeague(true);
    try {
      const [tRes, sRes] = await Promise.all([
        api.listLeagueTeams(leagueId),
        api.getLeagueStandings(leagueId),
      ]);
      setLeagueTeams(tRes.teams);
      setStandings(sRes.standings);
      if (tRes.teams.length > 0) {
        const mum = tRes.teams.find((t) => t.shortName === 'MUM') ?? tRes.teams[0];
        const blr = tRes.teams.find((t) => t.shortName === 'BLR' && t.id !== mum.id) ?? tRes.teams.find((t) => t.id !== mum.id) ?? mum;
        setMyTeamKey((prev) => prev || String(mum.id));
        setOppTeamKey((prev) => prev || String(blr.id));
      }
    } catch {
      // keep existing state cleanly
    } finally {
      setLoadingLeague(false);
    }
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      const res = await api.listGameSessions();
      setSessions(res.sessions);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    Promise.all([api.listLeagues(), api.listPlayers()])
      .then(([lRes, pRes]) => {
        setLeagues(lRes.leagues);
        setPlayersCatalog(pRes.players);
      })
      .catch(() => {});
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    void loadLeagueData(selectedLeagueId);
  }, [selectedLeagueId, loadLeagueData]);

  // Helper to resolve a team record or imported auction squad to player names
  const resolvePlayerNames = useCallback(
    (ids: string[], fallbackPrefix: string): string[] => {
      const map = new Map(playersCatalog.map((p) => [p.id, p.name]));
      const names = ids.map((id) => map.get(id)).filter((n): n is string => Boolean(n));
      if (names.length >= 2) return names;
      return [
        `${fallbackPrefix} Opener 1`,
        `${fallbackPrefix} Opener 2`,
        `${fallbackPrefix} No. 3`,
        `${fallbackPrefix} All-Rounder`,
        `${fallbackPrefix} Finisher`,
        `${fallbackPrefix} Strike Bowler`,
      ];
    },
    [playersCatalog],
  );

  // Build available team dropdown entries (including Auction Squad if launched!)
  const teamOptions = useMemo(() => {
    const base = leagueTeams.map((t) => ({
      key: String(t.id),
      name: t.name,
      short: t.shortName,
      color: t.primaryColor,
      players: resolvePlayerNames(t.playerIds, t.shortName),
      isAuction: false,
    }));
    if (auctionSquad) {
      base.unshift({
        key: `auction:${auctionSquad.teamShort}`,
        name: `${auctionSquad.teamName} (Auction Squad)`,
        short: auctionSquad.teamShort,
        color: auctionSquad.color,
        players:
          auctionSquad.playerNames.length >= 2
            ? auctionSquad.playerNames
            : ['Auction Star 1', 'Auction Star 2', 'Auction Star 3'],
        isAuction: true,
      });
    }
    return base;
  }, [leagueTeams, auctionSquad, resolvePlayerNames]);

  // Keep myTeamKey and oppTeamKey strictly valid and distinct whenever teamOptions updates
  useEffect(() => {
    if (teamOptions.length === 0) return;
    const validMy = teamOptions.find((t) => t.key === myTeamKey) ?? teamOptions[0];
    if (validMy.key !== myTeamKey) {
      setMyTeamKey(validMy.key);
    }
    const validOpp =
      teamOptions.find((t) => t.key === oppTeamKey && t.key !== validMy.key) ??
      teamOptions.find((t) => t.key !== validMy.key) ??
      validMy;
    if (validOpp.key !== oppTeamKey) {
      setOppTeamKey(validOpp.key);
    }
  }, [teamOptions, myTeamKey, oppTeamKey]);

  // Persist ongoing 3D match across tab switches and page refreshes
  useEffect(() => {
    try {
      const payload: Persisted3DState = {
        selectedLeagueId,
        playMode,
        oversLimit,
        pitchType,
        difficulty,
        myTeamKey,
        oppTeamKey,
        activeConfig,
        matchState,
        wagonSpokes: wagonSpokes.slice(-80),
        ballLog: ballLog.slice(-80),
      };
      window.localStorage.setItem(STORAGE_KEY_3D_MATCH, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    selectedLeagueId,
    playMode,
    oversLimit,
    pitchType,
    difficulty,
    myTeamKey,
    oppTeamKey,
    activeConfig,
    matchState,
    wagonSpokes,
    ballLog,
  ]);

  // Auto-select imported auction squad if provided
  useEffect(() => {
    if (auctionSquad) {
      setMyTeamKey(`auction:${auctionSquad.teamShort}`);
      setSelectedLeagueId('auction-franchise');
      setArenaTab('play');
    }
  }, [auctionSquad]);

  const startNewMatch = useCallback(
    (override?: {
      leagueId?: string;
      mode?: PlayMode;
      overs?: number;
      myTeam?: { name: string; short: string; color: string; players: string[] };
      oppTeam?: { name: string; short: string; color: string; players: string[] };
    }) => {
      const targetLeague = override?.leagueId ?? selectedLeagueId;
      const mode = override?.mode ?? playMode;
      const overs = override?.overs ?? oversLimit;
      const myOpt =
        override?.myTeam ??
        teamOptions.find((t) => t.key === myTeamKey) ??
        teamOptions[0] ?? {
          name: 'Mumbai Mavericks',
          short: 'MUM',
          color: '#2563EB',
          players: ['Aarav Sharma', 'Ishaan Verma', 'Rohan Kulkarni', 'Kabir Nair'],
        };
      const oppOpt =
        override?.oppTeam ??
        teamOptions.find((t) => t.key === oppTeamKey && t.key !== myTeamKey) ??
        teamOptions.find((t) => t.short !== myOpt.short) ?? {
          name: 'Bengaluru Strikers',
          short: 'BLR',
          color: '#E11D48',
          players: ['Siddharth Reddy', 'Karan Malhotra', 'Vikram Shetty', 'Deepak Chawla'],
        };

      const targetBase = overs * 13 + (difficulty === 'world_class' ? 5 : difficulty === 'pro' ? 2 : -2);
      const target = Math.max(8, targetBase + Math.floor(Math.random() * 5));

      const batTeam = mode === 'bat_chase' ? myOpt : oppOpt;
      const bowlTeam = mode === 'bat_chase' ? oppOpt : myOpt;

      const cfg: MatchConfig = {
        leagueId: targetLeague,
        mode,
        oversLimit: overs,
        pitchType,
        difficulty,
        battingTeam: {
          name: batTeam.name,
          short: batTeam.short,
          color: batTeam.color,
          players: batTeam.players,
        },
        bowlingTeam: {
          name: bowlTeam.name,
          short: bowlTeam.short,
          color: bowlTeam.color,
          players: bowlTeam.players,
        },
        target,
      };
      const fresh: MatchSnapshotLocal = {
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        fours: 0,
        sixes: 0,
        freeHit: false,
        strikerIdx: 0,
        nonStrikerIdx: 1,
        bowlerIdx: 0,
        inningsEnded: false,
        won: false,
        resultSummary: '',
      };
      configRef.current = cfg;
      matchRef.current = fresh;
      setActiveConfig(cfg);
      setMatchState(fresh);
      setWagonSpokes([]);
      setBallLog([]);
      setCallout(null);
      setIsAnimatingBall(false);
      animRef.current.kind = 'idle';
      animRef.current.resolved = true;
      animRef.current.umpireSignal = 'none';
      refreshScoreboard3D('');
    },
    [selectedLeagueId, playMode, oversLimit, teamOptions, myTeamKey, oppTeamKey, difficulty, pitchType, refreshScoreboard3D],
  );

  // Toss coin flip!
  const handleToss = () => {
    const wonToss = Math.random() >= 0.45;
    const chosenMode: PlayMode = wonToss
      ? playMode
      : Math.random() >= 0.5
        ? 'bat_chase'
        : 'bowl_challenge';
    setPlayMode(chosenMode);
    setTossBanner(
      wonToss
        ? `You won the toss! Elected to ${chosenMode === 'bat_chase' ? 'BAT FIRST (Chase Target)' : 'BOWL FIRST (Defend Total)'}.`
        : `Opponent won the toss! You will ${chosenMode === 'bat_chase' ? 'BAT' : 'BOWL'}.`,
    );
    startNewMatch({ mode: chosenMode });
  };

  // Persist finished match to PostgreSQL + auto-update league_standings
  const persistFinishedMatch = useCallback(
    async (cfg: MatchConfig, ms: MatchSnapshotLocal) => {
      try {
        await api.saveGameSession({
          leagueId: cfg.leagueId,
          mode: cfg.mode,
          playerName: user?.name ?? 'Guest Captain',
          battingTeam: cfg.battingTeam.short,
          bowlingTeam: cfg.bowlingTeam.short,
          oversLimit: cfg.oversLimit,
          runs: ms.runs,
          wickets: ms.wickets,
          ballsFaced: ms.legalBalls,
          fours: ms.fours,
          sixes: ms.sixes,
          target: cfg.target,
          won: ms.won,
          resultSummary: ms.resultSummary,
        });
        void loadSessions();
        void loadLeagueData(cfg.leagueId);
      } catch {
        // non-blocking save error
      }
    },
    [user, loadSessions, loadLeagueData],
  );

  // Commit ball outcome atomically using matchRef (fixes stale closure bug!)
  commitBallRef.current = (anim: ActiveAnim) => {
    const cfg = configRef.current;
    const prev = matchRef.current;
    if (prev.inningsEnded) return;

    const legalBalls = prev.legalBalls + (anim.hitIsExtra ? 0 : 1);
    const runs = prev.runs + anim.hitRuns;
    const wickets = prev.wickets + (anim.hitIsWicket ? 1 : 0);
    const fours = prev.fours + (anim.hitRuns === 4 && !anim.hitIsExtra ? 1 : 0);
    const sixes = prev.sixes + (anim.hitRuns === 6 ? 1 : 0);
    const freeHit = anim.hitLabel === 'NO BALL';

    let strikerIdx = prev.strikerIdx;
    let nonStrikerIdx = prev.nonStrikerIdx;
    let bowlerIdx = prev.bowlerIdx;

    if (anim.hitIsWicket) {
      strikerIdx = Math.max(strikerIdx, nonStrikerIdx) + 1;
    } else if (anim.hitRuns % 2 === 1 && !anim.hitIsExtra) {
      [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
    }
    if (!anim.hitIsExtra && legalBalls > 0 && legalBalls % 6 === 0) {
      [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
      bowlerIdx = (bowlerIdx + 1) % Math.max(1, cfg.bowlingTeam.players.length);
    }

    const totalBalls = cfg.oversLimit * 6;
    const battingWon = runs >= cfg.target;
    const inningsOver = battingWon || wickets >= 10 || legalBalls >= totalBalls;
    let won = false;
    let resultSummary = '';

    if (inningsOver) {
      const userIsBatting = cfg.mode === 'bat_chase';
      if (battingWon) {
        won = userIsBatting;
        const wktsLeft = Math.max(0, 10 - wickets);
        resultSummary = `${cfg.battingTeam.short} won by ${wktsLeft} wkt${wktsLeft === 1 ? '' : 's'}`;
      } else if (runs === cfg.target - 1) {
        won = false;
        resultSummary = `Match Tied (${runs}/${wickets})`;
      } else {
        won = !userIsBatting;
        const runMargin = Math.max(0, cfg.target - 1 - runs);
        resultSummary = `${cfg.bowlingTeam.short} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
      }
      playSfx('win');
    }

    const next: MatchSnapshotLocal = {
      runs,
      wickets,
      legalBalls,
      fours,
      sixes,
      freeHit,
      strikerIdx,
      nonStrikerIdx,
      bowlerIdx,
      inningsEnded: inningsOver,
      won,
      resultSummary,
    };
    matchRef.current = next;
    setMatchState(next);
    setIsAnimatingBall(false);

    if (anim.hitRuns > 0 || anim.hitIsWicket) {
      setWagonSpokes((prevW) => [
        ...prevW,
        {
          angleDeg: anim.hitAngleDeg,
          distance: anim.hitDist,
          runs: anim.hitRuns,
          isWicket: anim.hitIsWicket,
        },
      ]);
    }
    setBallLog((prevL) =>
      [
        {
          label: anim.hitLabel,
          runs: anim.hitRuns,
          isWicket: anim.hitIsWicket,
          isExtra: anim.hitIsExtra,
          desc: anim.hitDesc,
        },
        ...prevL,
      ].slice(0, 12),
    );
    setCallout({
      label: anim.hitLabel,
      desc: inningsOver ? resultSummary : anim.hitDesc,
      tone: anim.hitIsWicket ? 'crimson' : anim.hitRuns >= 4 ? 'gold' : 'emerald',
    });
    refreshScoreboard3D(anim.hitLabel);

    if (inningsOver) {
      void persistFinishedMatch(cfg, next);
    }
  };

  // Trigger a Batting Shot!
  const triggerShot = useCallback(
    (shotId: ShotId) => {
      if (isAnimatingBall || matchRef.current.inningsEnded || activeConfig.mode !== 'bat_chase') return;
      const shot = SHOT_LIST.find((s) => s.id === shotId) ?? SHOT_LIST[1];
      const zone = ZONE_LIST.find((z) => z.id === shotZone) ?? ZONE_LIST[2];
      const pitch = PITCH_INFO[activeConfig.pitchType];
      const diff = DIFFICULTY_INFO[activeConfig.difficulty];
      const timing = timingRef.current; // 0..100, 50 is sweet spot
      const err = Math.abs(timing - 50) / 50; // 0 = perfect, 1 = worst
      const footworkBonus = footwork === 'advance' ? 0.14 : footwork === 'front' ? 0.06 : 0.04;
      const freeHitSafe = matchRef.current.freeHit;

      const wicketChance = freeHitSafe
        ? 0
        : Math.max(0.02, shot.risk * diff.aiSkill * (0.35 + err * 1.35) + (pitch.seam * 0.06) - footworkBonus * 0.4);

      const roll = Math.random();
      let runs = 0;
      let isWicket = false;
      let isExtra = false;
      let label = 'DOT';
      let desc = 'Blocked solidly back down the pitch.';
      let umpireSignal: ActiveAnim['umpireSignal'] = 'none';
      let dist = 0.22;

      if (Math.random() < 0.04 && !freeHitSafe) {
        isExtra = true;
        runs = 1;
        label = 'NO BALL';
        desc = 'Overstepped! Free Hit coming up!';
        umpireSignal = 'wide';
      } else if (roll < wicketChance) {
        isWicket = true;
        label = 'WICKET!';
        desc = err > 0.65 ? 'Mistimed edge! Timber shattered!' : 'Caught in the deep! Big breakthrough!';
        umpireSignal = 'out';
        dist = 0.65;
        playSfx('wicket');
      } else if (shotId === 'defend') {
        runs = err < 0.28 ? 1 : 0;
        label = runs === 1 ? '1 RUN' : 'DOT';
        desc = runs === 1 ? 'Soft hands, quick single.' : 'Dead bat defence right under the eyes.';
        dist = 0.28;
        playSfx('bat');
      } else {
        const quality = (1 - err) * shot.power + footworkBonus + (pitch.bounce - 0.8) * 0.15;
        if (quality > 0.88) {
          runs = 6;
          label = 'SIX!';
          desc = `${shot.label} launched high over ${zone.label}!`;
          umpireSignal = 'six';
          dist = 0.98;
          playSfx('six');
        } else if (quality > 0.62) {
          runs = 4;
          label = 'FOUR!';
          desc = `Pierced the gap through ${zone.label} for four!`;
          umpireSignal = 'four';
          dist = 0.88;
          playSfx('four');
        } else if (quality > 0.42) {
          runs = 2;
          label = '2 RUNS';
          desc = `Driven deep into ${zone.label}, pushed for two.`;
          dist = 0.56;
          playSfx('bat');
        } else if (quality > 0.22) {
          runs = 1;
          label = '1 RUN';
          desc = `Worked neatly to ${zone.label} for a single.`;
          dist = 0.36;
          playSfx('bat');
        } else {
          runs = 0;
          label = 'DOT';
          desc = 'Beaten for pace — straight to the keeper.';
          dist = 0.12;
          playSfx('bowl');
        }
      }

      const angleDeg = zone.angleDeg + (Math.random() - 0.5) * 18;
      const rad = (angleDeg * Math.PI) / 180;
      const worldR = dist * 46;
      const targetPos = new THREE.Vector3(
        Math.sin(rad) * worldR,
        runs === 6 ? 1.5 : 0.22,
        -Math.cos(rad) * worldR,
      );

      animRef.current = {
        kind: isWicket ? 'wicket' : 'shot',
        elapsed: 0,
        duration: runs >= 4 ? 1.7 : 1.35,
        startPos: new THREE.Vector3(0, 2.05, -9.2),
        bouncePos: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.08, 3.6 + (Math.random() - 0.5) * 2.2),
        targetPos,
        peakHeight: runs === 6 ? 14.5 : runs === 4 ? 3.2 : isWicket ? 4.8 : 2.1,
        hitRuns: runs,
        hitIsWicket: isWicket,
        hitIsExtra: isExtra,
        hitLabel: label,
        hitDesc: desc,
        hitAngleDeg: angleDeg,
        hitDist: dist,
        shotId,
        deliveryId: 'fast',
        umpireSignal,
        resolved: false,
      };
      setIsAnimatingBall(true);
      playSfx('bowl');
    },
    [isAnimatingBall, activeConfig, shotZone, footwork, playSfx],
  );

  // Trigger a Bowling Delivery!
  const triggerBowl = useCallback(() => {
    if (isAnimatingBall || matchRef.current.inningsEnded || activeConfig.mode !== 'bowl_challenge') return;
    const deliv = DELIVERY_LIST.find((d) => d.id === selectedDelivery) ?? DELIVERY_LIST[0];
    const pitch = PITCH_INFO[activeConfig.pitchType];
    const timing = timingRef.current;
    const err = Math.abs(timing - 50) / 50; // 0 = perfect release
    const targetPt = pitchCoordFromGrid(pitchLine, pitchLength);

    let runs = 0;
    let isWicket = false;
    let isExtra = false;
    let label = 'DOT';
    let desc = '';
    let umpireSignal: ActiveAnim['umpireSignal'] = 'none';
    let dist = 0.25;
    const angleDeg = (Math.random() - 0.5) * 240;

    if (err > 0.78) {
      isExtra = true;
      runs = 1;
      label = Math.random() > 0.5 ? 'WIDE' : 'NO BALL';
      desc = `${deliv.label} strayed off the mark! +1 extra.`;
      umpireSignal = 'wide';
    } else {
      const lengthBonus =
        (pitchLength === 'yorker' && deliv.id === 'yorker') ||
        (pitchLength === 'short' && deliv.id === 'bouncer') ||
        (pitchLength === 'good' && (deliv.id === 'outswing' || deliv.id === 'inswing'))
          ? 0.22
          : 0.06;
      const pitchBonus =
        (deliv.id.includes('spin') ? pitch.spin : pitch.seam) * 0.25;
      const wicketChance = Math.max(0.06, 0.28 + lengthBonus + pitchBonus - err * 0.25);

      const roll = Math.random();
      if (roll < wicketChance) {
        isWicket = true;
        label = 'WICKET!';
        desc = `Unplayable ${deliv.label} (${deliv.speed} kph) removes the batter!`;
        umpireSignal = 'out';
        dist = 0.5;
        playSfx('wicket');
      } else if (roll < wicketChance + 0.14 * (0.4 + err)) {
        runs = 6;
        label = 'SIX!';
        desc = `Batter dispatched the ${deliv.label} over the rope!`;
        umpireSignal = 'six';
        dist = 0.96;
        playSfx('six');
      } else if (roll < wicketChance + 0.34 * (0.45 + err)) {
        runs = 4;
        label = 'FOUR!';
        desc = `Punished for four off your ${pitchLength} ${deliv.label}.`;
        umpireSignal = 'four';
        dist = 0.86;
        playSfx('four');
      } else if (roll < wicketChance + 0.62) {
        runs = Math.random() > 0.4 ? 1 : 2;
        label = runs === 1 ? '1 RUN' : '2 RUNS';
        desc = `Good ${deliv.label} kept the batter quiet.`;
        dist = 0.42;
        playSfx('bat');
      } else {
        runs = 0;
        label = 'DOT';
        desc = `Sharp ${deliv.label} beat the outside edge!`;
        dist = 0.1;
        playSfx('bowl');
      }
    }

    const rad = (angleDeg * Math.PI) / 180;
    const worldR = dist * 44;
    animRef.current = {
      kind: isWicket ? 'wicket' : 'bowling',
      elapsed: 0,
      duration: 1.5,
      startPos: new THREE.Vector3(0.3, 2.1, -9.2),
      bouncePos: new THREE.Vector3(targetPt.x, 0.08, targetPt.z),
      targetPos: new THREE.Vector3(
        Math.sin(rad) * worldR,
        runs === 6 ? 1.6 : 0.22,
        -Math.cos(rad) * worldR,
      ),
      peakHeight: runs === 6 ? 13.5 : deliv.id === 'bouncer' ? 3.8 : 2.1,
      hitRuns: runs,
      hitIsWicket: isWicket,
      hitIsExtra: isExtra,
      hitLabel: label,
      hitDesc: desc,
      hitAngleDeg: angleDeg,
      hitDist: dist,
      shotId: 'drive',
      deliveryId: selectedDelivery,
      umpireSignal,
      resolved: false,
    };
    setIsAnimatingBall(true);
    playSfx('bowl');
  }, [isAnimatingBall, activeConfig, selectedDelivery, pitchLine, pitchLength, playSfx]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (arenaTab !== 'play') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'h') {
        setHudCollapsed((v) => !v);
        return;
      }
      if (k === ' ') {
        e.preventDefault();
        if (activeConfig.mode === 'bat_chase') triggerShot('loft');
        else triggerBowl();
        return;
      }
      if (activeConfig.mode === 'bat_chase') {
        if (k === 'q') setFootwork('front');
        else if (k === 'e') setFootwork('back');
        else if (k === 'r') setFootwork('advance');
        else if (k === 's') triggerShot('defend');
        else if (k === 'j') triggerShot('drive');
        else if (k === 'c') triggerShot('cut');
        else if (k === 'k') triggerShot('pull');
        else if (k === 'x') triggerShot('sweep');
        else if (k === 'f') triggerShot('flick');
        else if (k === 'y') triggerShot('helicopter');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [arenaTab, activeConfig.mode, triggerShot, triggerBowl]);

  // Oscillating timing meter needle
  useEffect(() => {
    if (arenaTab !== 'play') return;
    let id = 0;
    const step = () => {
      const speed = DIFFICULTY_INFO[activeConfig.difficulty].speedMult * 1.45;
      timingRef.current += timingDirRef.current * speed;
      if (timingRef.current >= 98) {
        timingRef.current = 98;
        timingDirRef.current = -1;
      } else if (timingRef.current <= 2) {
        timingRef.current = 2;
        timingDirRef.current = 1;
      }
      setTimingValue(timingRef.current);
      id = window.setTimeout(step, 40);
    };
    id = window.setTimeout(step, 40);
    return () => window.clearTimeout(id);
  }, [arenaTab, activeConfig.difficulty]);

  // SINGLE-MOUNT Three.js Stadium Engine (NEVER rebuilds on ball events!)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(320, mount.clientWidth);
    const height = Math.max(260, mount.clientHeight || 420);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E0A2E');
    scene.fog = new THREE.FogExp2('#0E0A2E', 0.0052);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 260);
    camera.position.set(0, 14, 28);
    camera.lookAt(0, 1.4, -3);

    // Balanced warm/cool stadium lighting rig
    const hemi = new THREE.HemisphereLight('#a5b4fc', '#14532d', 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff5db', 2.2);
    keyLight.position.set(28, 42, 30);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -28;
      keyLight.shadow.camera.right = 28;
      keyLight.shadow.camera.top = 28;
      keyLight.shadow.camera.bottom = -28;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#818cf8', 0.85);
    rimLight.position.set(-34, 22, -32);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Outfield & surrounding ground apron
    const outerApron = new THREE.Mesh(
      new THREE.CircleGeometry(140, 48),
      new THREE.MeshStandardMaterial({ color: '#11102a', roughness: 0.95 }),
    );
    outerApron.rotation.x = -Math.PI / 2;
    outerApron.position.y = -0.05;
    scene.add(outerApron);

    const outfieldTex = createOutfieldTexture();
    outfieldTex.anisotropy = maxAniso;
    const outfield = new THREE.Mesh(
      new THREE.CircleGeometry(56, 64),
      new THREE.MeshStandardMaterial({ map: outfieldTex, roughness: 0.88 }),
    );
    outfield.rotation.x = -Math.PI / 2;
    outfield.receiveShadow = true;
    scene.add(outfield);

    // 22-yard cricket pitch
    const pitchTex = createPitchTexture();
    pitchTex.anisotropy = maxAniso;
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 22.4),
      new THREE.MeshStandardMaterial({
        map: pitchTex,
        roughness: 0.92,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.025;
    pitch.receiveShadow = true;
    scene.add(pitch);

    // 3-tier indigo stadium bowl + roof overhang + gold LED ribbon bands
    const standMat = new THREE.MeshStandardMaterial({ color: '#1D1754', roughness: 0.78 });
    const ledMat = new THREE.MeshStandardMaterial({
      color: '#F5D565',
      emissive: '#F5D565',
      emissiveIntensity: 0.95,
      roughness: 0.3,
    });
    const crimsonBandMat = new THREE.MeshStandardMaterial({
      color: '#E11D48',
      emissive: '#E11D48',
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });

    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(64, 57, 6.2, 48, 1, true), standMat);
    tier1.material.side = THREE.BackSide;
    tier1.position.y = 3.1;
    scene.add(tier1);

    const tier2 = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 65, 8.2, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#151042', roughness: 0.82, side: THREE.BackSide }),
    );
    tier2.position.y = 10.2;
    scene.add(tier2);

    const ribbonLow = new THREE.Mesh(new THREE.TorusGeometry(57.5, 0.28, 8, 64), ledMat);
    ribbonLow.rotation.x = Math.PI / 2;
    ribbonLow.position.y = 6.2;
    scene.add(ribbonLow);

    const ribbonHigh = new THREE.Mesh(new THREE.TorusGeometry(65.3, 0.32, 8, 64), crimsonBandMat);
    ribbonHigh.rotation.x = Math.PI / 2;
    ribbonHigh.position.y = 14.1;
    scene.add(ribbonHigh);

    const roofRing = new THREE.Mesh(
      new THREE.RingGeometry(58, 76, 48),
      new THREE.MeshStandardMaterial({ color: '#0f0b30', roughness: 0.65, side: THREE.DoubleSide }),
    );
    roofRing.rotation.x = Math.PI / 2;
    roofRing.position.y = 17.6;
    scene.add(roofRing);

    // 4 Floodlight Towers
    const towerMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#fffbeb',
      emissive: '#fef08a',
      emissiveIntensity: 2.2,
    });
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const pole = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 30, 8), towerMat);
      mast.position.y = 15;
      const head = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.6, 0.8), lampMat);
      head.position.y = 30.5;
      head.lookAt(0, 0, 0);
      pole.add(mast, head);
      pole.position.set(Math.cos(ang) * 63, 0, Math.sin(ang) * 63);
      pole.lookAt(0, 0, 0);
      scene.add(pole);
    }

    // 3D Live Scoreboard Screen on the North Stand (framed cleanly below roof overhang)
    const scoreboardCanvas = document.createElement('canvas');
    scoreboardCanvas.width = 512;
    scoreboardCanvas.height = 288;
    const scoreboardTex = new THREE.CanvasTexture(scoreboardCanvas);
    scoreboardTex.colorSpace = THREE.SRGBColorSpace;
    drawScoreboardCanvas(
      scoreboardCanvas,
      'KRIKBUZZ 3D ARENA',
      '0/0 (0.0/2)',
      'LIVE MATCH READY',
      '',
    );
    const boardGroup = new THREE.Group();
    const boardFrame = new THREE.Mesh(
      new THREE.BoxGeometry(16.8, 9.6, 0.9),
      new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.65, roughness: 0.3 }),
    );
    const boardScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(15.6, 8.6),
      new THREE.MeshBasicMaterial({ map: scoreboardTex }),
    );
    boardScreen.position.z = 0.5;
    boardGroup.add(boardFrame, boardScreen);
    boardGroup.position.set(0, 7.6, -53.5);
    scene.add(boardGroup);

    // 440 Instanced cheering spectators
    const crowdGeo = new THREE.CylinderGeometry(0.32, 0.38, 1.1, 6);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, CROWD_COUNT);
    const crowdPalette = ['#F5D565', '#E11D48', '#3B82F6', '#DCF29B', '#F8FAFC', '#A78BFA'];
    const crowdBasePos: Array<{ x: number; y: number; z: number; phase: number }> = [];
    for (let i = 0; i < CROWD_COUNT; i++) {
      const tier = i % 2;
      const angle = (i / CROWD_COUNT) * Math.PI * 2 * (tier === 0 ? 1 : 1.3);
      const radius = (tier === 0 ? 58.6 : 66.2) + (Math.random() - 0.5) * 2.2;
      const y = (tier === 0 ? 2.4 : 8.6) + Math.random() * 2.4;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      crowdBasePos.push({ x, y, z, phase: Math.random() * Math.PI * 2 });
      _dummy.position.set(x, y, z);
      _dummy.scale.setScalar(0.85 + Math.random() * 0.3);
      _dummy.updateMatrix();
      crowdMesh.setMatrixAt(i, _dummy.matrix);
      _tmpColor.set(crowdPalette[i % crowdPalette.length]);
      crowdMesh.setColorAt(i, _tmpColor);
    }
    crowdMesh.instanceMatrix.needsUpdate = true;
    if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
    crowdMesh.computeBoundingSphere();
    scene.add(crowdMesh);

    // Stumps & flying bails at both ends
    const woodMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.45 });
    const bailMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 });
    const buildWickets = (z: number) => {
      const g = new THREE.Group();
      for (const x of [-0.12, 0, 0.12]) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), woodMat);
        s.position.set(x, 0.36, 0);
        s.castShadow = true;
        g.add(s);
      }
      const bailL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.13, 6), bailMat);
      bailL.rotation.z = Math.PI / 2;
      bailL.position.set(-0.06, 0.73, 0);
      const bailR = bailL.clone();
      bailR.position.x = 0.06;
      g.add(bailL, bailR);
      g.position.set(0, 0, z);
      scene.add(g);
      return { g, bailL, bailR };
    };
    const strikerWickets = buildWickets(10.05);
    buildWickets(-10.05);

    // Shared jersey materials updated dynamically without remounting WebGL!
    const batJersey = new THREE.MeshStandardMaterial({ color: configRef.current.battingTeam.color, roughness: 0.55 });
    const bowlJersey = new THREE.MeshStandardMaterial({ color: configRef.current.bowlingTeam.color, roughness: 0.55 });
    const whitePants = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    const darkPants = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#c68642', roughness: 0.68 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.45, roughness: 0.3 });

    materialsRef.current = { batJersey, bowlJersey, scoreboardCanvas, scoreboardTex };

    // Composite cricketers
    const batter = buildCompositeCricketer({
      jerseyMat: batJersey,
      pantsMat: whitePants,
      skinMat,
      helmetMat,
      withBat: true,
    });
    batter.group.position.set(-0.32, 0, 8.8);
    batter.group.rotation.y = Math.PI * 0.85;
    scene.add(batter.group);

    const nonStriker = buildCompositeCricketer({
      jerseyMat: batJersey,
      pantsMat: whitePants,
      skinMat,
      helmetMat,
    });
    nonStriker.group.position.set(1.25, 0, -8.8);
    scene.add(nonStriker.group);

    const bowler = buildCompositeCricketer({
      jerseyMat: bowlJersey,
      pantsMat: whitePants,
      skinMat,
    });
    bowler.group.position.set(0.35, 0, -10.8);
    scene.add(bowler.group);

    const keeper = buildCompositeCricketer({
      jerseyMat: bowlJersey,
      pantsMat: whitePants,
      skinMat,
      helmetMat,
      withGloves: true,
    });
    keeper.group.position.set(0, 0, 12.6);
    keeper.group.rotation.y = Math.PI;
    scene.add(keeper.group);

    const umpire = buildCompositeCricketer({
      jerseyMat: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 }),
      pantsMat: darkPants,
      skinMat,
      isUmpire: true,
    });
    umpire.group.position.set(-0.2, 0, -12.6);
    scene.add(umpire.group);

    // 4 Fielders around the ring
    const fielderPositions = [
      [-18, -4],
      [19, -2],
      [-24, 18],
      [25, 22],
    ];
    for (const [fx, fz] of fielderPositions) {
      const f = buildCompositeCricketer({
        jerseyMat: bowlJersey,
        pantsMat: whitePants,
        skinMat,
      });
      f.group.position.set(fx, 0, fz);
      f.group.lookAt(0, 0, 8.8);
      scene.add(f.group);
    }

    // Match Cricket Ball + Dynamic Trajectory Trail
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, metalness: 0.08 }),
    );
    ball.castShadow = true;
    ball.position.set(0.3, 1.8, -9.2);
    scene.add(ball);

    const trailPositions = new Float32Array(TRAIL_POINTS * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: '#F5D565', transparent: true, opacity: 0.9 }),
    );
    trailLine.frustumCulled = false;
    scene.add(trailLine);

    // Pitch Aiming Target Ring (used during Bowling Challenge)
    const targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.54, 24),
      new THREE.MeshBasicMaterial({ color: '#F5D565', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    targetRing.rotation.x = -Math.PI / 2;
    targetRing.position.set(-0.45, 0.05, 3.4);
    scene.add(targetRing);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize observer
    const onResize = () => {
      if (!mount) return;
      const w = Math.max(320, mount.clientWidth);
      const h = Math.max(260, mount.clientHeight || 420);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(mount);

    let lastTimeMs = performance.now();
    let elapsedTime = 0;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateTrailAt(idx: number, x: number, y: number, z: number) {
      trailPositions[idx * 3] = x;
      trailPositions[idx * 3 + 1] = y;
      trailPositions[idx * 3 + 2] = z;
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      elapsedTime += dt;
      const anim = animRef.current;

      // Target marker visibility
      targetRing.visible = pitchTargetRef.current.visible && anim.kind === 'idle';
      if (targetRing.visible) {
        targetRing.position.x = THREE.MathUtils.damp(targetRing.position.x, pitchTargetRef.current.x, 12, dt);
        targetRing.position.z = THREE.MathUtils.damp(targetRing.position.z, pitchTargetRef.current.z, 12, dt);
      }

      // Crowd excitement jump on boundaries/wickets
      const excited = anim.kind !== 'idle' && (anim.hitRuns >= 4 || anim.hitIsWicket);
      for (let i = 0; i < CROWD_COUNT; i += 2) {
        const bp = crowdBasePos[i];
        const jump = excited ? Math.abs(Math.sin(elapsedTime * 7 + bp.phase)) * 0.55 : Math.sin(elapsedTime * 1.4 + bp.phase) * 0.06;
        _dummy.position.set(bp.x, bp.y + jump, bp.z);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, _dummy.matrix);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;

      // Animate ball, batter swing, bowler run-up, bails, and trail
      if (anim.kind !== 'idle') {
        anim.elapsed += dt;
        const t = Math.min(1, anim.elapsed / anim.duration);

        if (t < 0.34) {
          // Delivery phase: bowler → pitch bounce → batter crease
          const pt = t / 0.34;
          bowler.group.position.z = THREE.MathUtils.lerp(-12.2, -9.6, pt);
          if (pt < 0.6) {
            const sub = pt / 0.6;
            ball.position.lerpVectors(anim.startPos, anim.bouncePos, sub);
            ball.position.y += Math.sin(sub * Math.PI) * 0.7;
          } else {
            const sub = (pt - 0.6) / 0.4;
            _tmpVec.set(0, 0.95, 8.9);
            ball.position.lerpVectors(anim.bouncePos, _tmpVec, sub);
          }
          if (batter.batPivot) {
            batter.batPivot.rotation.x = THREE.MathUtils.damp(batter.batPivot.rotation.x, 0.55, 10, dt);
          }
          strikerWickets.bailL.position.set(-0.06, 0.73, 0);
          strikerWickets.bailR.position.set(0.06, 0.73, 0);
        } else {
          // Post-impact phase: shot flight or flying bails
          const pt = (t - 0.34) / 0.66;
          if (batter.batPivot) {
            batter.batPivot.rotation.x = THREE.MathUtils.damp(batter.batPivot.rotation.x, -1.65, 14, dt);
          }
          if (anim.hitIsWicket) {
            strikerWickets.bailL.position.set(-0.06 - pt * 1.4, 0.73 + Math.sin(pt * Math.PI) * 1.8, pt * 2.2);
            strikerWickets.bailR.position.set(0.06 + pt * 1.1, 0.73 + Math.sin(pt * Math.PI) * 1.5, pt * 1.9);
            strikerWickets.bailL.rotation.z += dt * 10;
            strikerWickets.bailR.rotation.x += dt * 9;
          }
          _tmpVec.set(0, 0.95, 8.9);
          ball.position.lerpVectors(_tmpVec, anim.targetPos, pt);
          ball.position.y += Math.sin(pt * Math.PI) * anim.peakHeight;
        }

        // Shift trail points
        for (let i = TRAIL_POINTS - 1; i > 0; i--) {
          trailPositions[i * 3] = trailPositions[(i - 1) * 3];
          trailPositions[i * 3 + 1] = trailPositions[(i - 1) * 3 + 1];
          trailPositions[i * 3 + 2] = trailPositions[(i - 1) * 3 + 2];
        }
        updateTrailAt(0, ball.position.x, ball.position.y, ball.position.z);
        trailGeo.attributes.position.needsUpdate = true;
        trailLine.visible = true;

        // Umpire signal animations!
        if (t > 0.36 && umpire.leftArm && umpire.rightArm) {
          if (anim.umpireSignal === 'six' || anim.umpireSignal === 'wide') {
            umpire.leftArm.rotation.z = THREE.MathUtils.damp(
              umpire.leftArm.rotation.z,
              anim.umpireSignal === 'six' ? -2.9 : -1.55,
              10,
              dt,
            );
            umpire.rightArm.rotation.z = THREE.MathUtils.damp(
              umpire.rightArm.rotation.z,
              anim.umpireSignal === 'six' ? 2.9 : 1.55,
              10,
              dt,
            );
          } else if (anim.umpireSignal === 'out') {
            umpire.rightArm.rotation.z = THREE.MathUtils.damp(umpire.rightArm.rotation.z, 2.95, 12, dt);
          } else if (anim.umpireSignal === 'four') {
            umpire.rightArm.rotation.z = Math.sin(elapsedTime * 14) * 0.45 + 1.4;
          }
        }

        if (t >= 1 && !anim.resolved) {
          anim.resolved = true;
          commitBallRef.current(anim);
          anim.kind = 'idle';
        }
      } else {
        trailLine.visible = false;
        bowler.group.position.z = THREE.MathUtils.damp(bowler.group.position.z, -10.8, 6, dt);
        if (batter.batPivot) {
          batter.batPivot.rotation.x = THREE.MathUtils.damp(batter.batPivot.rotation.x, 0.25, 6, dt);
        }
        if (umpire.leftArm && umpire.rightArm) {
          umpire.leftArm.rotation.z = THREE.MathUtils.damp(umpire.leftArm.rotation.z, 0, 6, dt);
          umpire.rightArm.rotation.z = THREE.MathUtils.damp(umpire.rightArm.rotation.z, 0, 6, dt);
        }
        ball.position.set(0.3, 1.4 + Math.sin(elapsedTime * 2) * 0.08, -10.2);
      }

      // Smoothly damped Camera Presets
      const preset = cameraPresetRef.current;
      if (preset === 'broadcast') {
        _tmpCam.set(0, 11.8, 28);
        _tmpLook.set(0, 2.2, -6);
      } else if (preset === 'stump') {
        _tmpCam.set(0.2, 2.2, 14.5);
        _tmpLook.set(0, 1.1, -6);
      } else if (preset === 'follow') {
        if (anim.kind !== 'idle') {
          _tmpCam.set(ball.position.x * 0.55 + 4, Math.max(5.5, ball.position.y + 4.5), ball.position.z + 18);
          _tmpLook.copy(ball.position);
        } else {
          _tmpCam.set(4, 9.5, 22);
          _tmpLook.set(0, 1.2, 0);
        }
      } else {
        _tmpCam.set(0, 48, 36);
        _tmpLook.set(0, 0, 0);
      }
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _tmpCam.x, 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _tmpCam.y, 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _tmpCam.z, 5.5, dt);
      _tmpCurLook.x = THREE.MathUtils.damp(_tmpCurLook.x, _tmpLook.x, 6.5, dt);
      _tmpCurLook.y = THREE.MathUtils.damp(_tmpCurLook.y, _tmpLook.y, 6.5, dt);
      _tmpCurLook.z = THREE.MathUtils.damp(_tmpCurLook.z, _tmpLook.z, 6.5, dt);
      camera.lookAt(_tmpCurLook);

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      outfieldTex.dispose();
      pitchTex.dispose();
      scoreboardTex.dispose();
      envRT.dispose();
      renderer.dispose();
      materialsRef.current = null;
    };
  }, []);

  const ballsLeft = Math.max(0, activeConfig.oversLimit * 6 - matchState.legalBalls);
  const runsNeeded = Math.max(0, activeConfig.target - matchState.runs);
  const isPowerplay = Math.floor(matchState.legalBalls / 6) === 0;
  const timingQuality =
    Math.abs(timingValue - 50) <= 10
      ? 'PERFECT'
      : Math.abs(timingValue - 50) <= 22
        ? 'GOOD'
        : 'EARLY / LATE';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-4">
      {/* Top Arena Header & Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-poster text-2xl sm:text-3xl text-[#19144A] dark:text-[#FFFDF5] tracking-wide flex items-center gap-2">
            <Gamepad2 className="w-6 h-6 text-[#E11D48] dark:text-[#F5D565]" />
            3D Cricket Arena &amp; Leagues
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#DDD6FE]/75">
            Play batting chases, bowl with pitch targeting, build custom Playing XIs, and track PostgreSQL standings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'play', label: 'Play Arena', Icon: Gamepad2 },
              { id: 'leagues', label: 'Leagues & Team Builder', Icon: Shield },
              { id: 'records', label: `Match Records (${sessions.length})`, Icon: Trophy },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setArenaTab(id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                arenaTab === id
                  ? 'bg-[#F5D565] text-[#110D35]'
                  : 'bg-[#161242] text-[#DDD6FE] border border-[#312A75] hover:border-[#F5D565]/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {arenaTab === 'leagues' && (
        <TeamLeagueBuilder
          user={user}
          leagues={leagues}
          selectedLeagueId={selectedLeagueId}
          onChangeLeague={setSelectedLeagueId}
          players={playersCatalog}
          teams={leagueTeams}
          standings={standings}
          loading={loadingLeague}
          onTeamsChanged={() => void loadLeagueData(selectedLeagueId)}
          onRequestSignIn={onRequestSignIn ?? (() => {})}
          onSelectMatchTeams={({ leagueId, myTeam, opponent }) => {
            setSelectedLeagueId(leagueId);
            setMyTeamKey(String(myTeam.id));
            setOppTeamKey(String(opponent.id));
            startNewMatch({
              leagueId,
              myTeam: {
                name: myTeam.name,
                short: myTeam.shortName,
                color: myTeam.primaryColor,
                players: resolvePlayerNames(myTeam.playerIds, myTeam.shortName),
              },
              oppTeam: {
                name: opponent.name,
                short: opponent.shortName,
                color: opponent.primaryColor,
                players: resolvePlayerNames(opponent.playerIds, opponent.shortName),
              },
            });
            setArenaTab('play');
          }}
        />
      )}

      {arenaTab === 'records' && (
        <div className="rounded-2xl bg-[#161242] border border-[#312A75] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#312A75] flex items-center justify-between">
            <h2 className="font-poster text-xl text-[#FFFDF5] tracking-wide">
              Saved 3D Match History
            </h2>
            <span className="font-mono text-[10px] text-[#DCF29B] uppercase">PostgreSQL Sync</span>
          </div>
          {sessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#DDD6FE]/75">
              Complete a match in the Play Arena to save your first result and update league standings.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#110D35] text-[#DDD6FE]/70 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">League</th>
                    <th className="py-2.5 px-3">Match</th>
                    <th className="py-2.5 px-3">Mode</th>
                    <th className="py-2.5 px-3">Score</th>
                    <th className="py-2.5 px-3">4s / 6s</th>
                    <th className="py-2.5 px-3">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2B2468]">
                  {sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#1E1859]/60">
                      <td className="py-2.5 px-3 font-mono text-[#F5D565] uppercase text-[10px]">
                        {s.leagueId}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#FFFDF5]">
                        {s.battingTeam} vs {s.bowlingTeam}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px] text-[#DDD6FE]">
                        {s.mode === 'bowl_challenge' ? 'BOWL' : 'BAT'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#FFFDF5]">
                        {s.runs}/{s.wickets} ({formatOvers(s.ballsFaced)})
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#DDD6FE]">
                        {s.fours} / {s.sixes}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-semibold ${
                            s.won ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {s.resultSummary}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PLAY ARENA (always mounted when active — WebGL canvas isolated from HUD!) */}
      <div className={arenaTab === 'play' ? 'space-y-3' : 'hidden'}>
        {/* Match Setup / Toss Bar */}
        <div className="rounded-2xl bg-[#161242] border border-[#312A75] p-3 flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="League"
            value={selectedLeagueId}
            onChange={(e) => setSelectedLeagueId(e.target.value)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2.5 text-[#FFFDF5] font-semibold"
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.shortName} · {l.name}
              </option>
            ))}
          </select>

          <select
            aria-label="My Team"
            value={myTeamKey}
            onChange={(e) => {
              const nextMy = e.target.value;
              if (nextMy === oppTeamKey) {
                const swap = teamOptions.find((t) => t.key !== nextMy);
                setOppTeamKey(myTeamKey && myTeamKey !== nextMy ? myTeamKey : (swap?.key ?? ''));
              }
              setMyTeamKey(nextMy);
            }}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] font-semibold min-w-0 lg:max-w-[140px]"
          >
            {teamOptions.map((t) => (
              <option key={t.key} value={t.key}>
                {t.short} — {t.name}
              </option>
            ))}
          </select>

          <span className="font-mono text-[#F5D565] font-bold hidden sm:inline">vs</span>

          <select
            aria-label="Opponent Team"
            value={oppTeamKey}
            onChange={(e) => {
              const nextOpp = e.target.value;
              if (nextOpp === myTeamKey) {
                const swap = teamOptions.find((t) => t.key !== nextOpp);
                setMyTeamKey(oppTeamKey && oppTeamKey !== nextOpp ? oppTeamKey : (swap?.key ?? ''));
              }
              setOppTeamKey(nextOpp);
            }}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] font-semibold min-w-0 lg:max-w-[140px]"
          >
            {teamOptions.map((t) => (
              <option key={t.key} value={t.key}>
                {t.short} — {t.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Overs"
            value={oversLimit}
            onChange={(e) => setOversLimit(Number(e.target.value))}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] font-mono shrink-0"
          >
            {[1, 2, 5, 10].map((o) => (
              <option key={o} value={o}>
                {o} Ov
              </option>
            ))}
          </select>

          <select
            aria-label="Pitch Type"
            value={pitchType}
            onChange={(e) => setPitchType(e.target.value as PitchType)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] min-w-0 lg:max-w-[138px]"
          >
            {(Object.keys(PITCH_INFO) as PitchType[]).map((pt) => (
              <option key={pt} value={pt}>
                {PITCH_INFO[pt].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] shrink-0"
          >
            {(Object.keys(DIFFICULTY_INFO) as Difficulty[]).map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_INFO[d].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Mode"
            value={playMode}
            onChange={(e) => setPlayMode(e.target.value as PlayMode)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#F5D565] font-bold shrink-0"
          >
            <option value="bat_chase">Batting Chase</option>
            <option value="bowl_challenge">Bowling Mode</option>
          </select>

          <button
            type="button"
            onClick={handleToss}
            className="h-9 px-2.5 rounded-lg bg-[#2A226E] hover:bg-[#3A308F] border border-[#F5D565]/40 text-[#F5D565] font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Coins className="w-3.5 h-3.5" />
            Toss
          </button>

          <button
            type="button"
            onClick={() => startNewMatch()}
            className="h-9 px-3 rounded-lg mi-btn-gold font-bold flex items-center gap-1 cursor-pointer shrink-0 ml-auto"
          >
            <Play className="w-3.5 h-3.5" />
            Start Match
          </button>
        </div>

        {tossBanner && (
          <div className="rounded-xl bg-[#241C68] border border-[#F5D565]/50 px-4 py-2 text-xs font-bold text-[#F5D565] flex items-center justify-between">
            <span>{tossBanner}</span>
            <button type="button" onClick={() => setTossBanner(null)} className="text-white/70 hover:text-white cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* 3D STADIUM VIEWPORT (Attached Broadcast Header Bar prevents mobile & 3D scoreboard overlap!) */}
        <div className="rounded-2xl overflow-hidden border border-[#312A75] bg-[#0E0A2E]">
          <div className="bg-[#110D35] border-b border-[#312A75] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            {/* Live Scoreboard */}
            <div className="flex items-center gap-3 text-[#FFFDF5]">
              <div>
                <div className="font-mono text-[10px] text-[#F5D565] uppercase tracking-wider flex items-center gap-1.5">
                  <span>{activeConfig.battingTeam.short}</span>
                  <span>vs</span>
                  <span>{activeConfig.bowlingTeam.short}</span>
                  {isPowerplay && <span className="text-[#DCF29B]">· PP</span>}
                  {matchState.freeHit && <span className="text-[#E11D48] font-bold">· FREE HIT</span>}
                </div>
                <div className="font-poster text-xl sm:text-2xl leading-none tracking-wide tabular-nums mt-0.5">
                  {matchState.runs}/{matchState.wickets}{' '}
                  <span className="font-mono text-xs text-[#DDD6FE]">
                    ({formatOvers(matchState.legalBalls)}/{activeConfig.oversLimit})
                  </span>
                </div>
              </div>
              <div className="border-l border-[#312A75] pl-3 font-mono text-[10px] sm:text-[11px] leading-snug">
                <div className="text-[#DCF29B] font-bold">TGT {activeConfig.target}</div>
                {matchState.inningsEnded ? (
                  <div className="text-[#F5D565] font-bold">{matchState.resultSummary || 'Innings Complete'}</div>
                ) : (
                  <div className="text-[#DDD6FE]">
                    Need {runsNeeded} run{runsNeeded === 1 ? '' : 's'} off {ballsLeft}b
                  </div>
                )}
              </div>
            </div>

            {/* Camera & Sound Pills */}
            <div className="flex flex-wrap items-center gap-1">
              {(['broadcast', 'stump', 'follow', 'aerial'] as CameraPreset[]).map((cam) => (
                <button
                  key={cam}
                  type="button"
                  onClick={() => setCameraPreset(cam)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer ${
                    cameraPreset === cam
                      ? 'bg-[#F5D565] text-[#110D35]'
                      : 'bg-[#19144A] text-[#DDD6FE] border border-[#312A75] hover:border-[#F5D565]/60'
                  }`}
                >
                  <Camera className="w-3 h-3 hidden sm:inline" />
                  {cam}
                </button>
              ))}
              <button
                type="button"
                aria-label="Toggle Sound"
                onClick={() => setSoundEnabled((v) => !v)}
                className="p-1.5 rounded-lg bg-[#19144A] border border-[#312A75] text-[#FFFDF5] cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#DCF29B]" /> : <VolumeX className="w-3.5 h-3.5 text-rose-400" />}
              </button>
            </div>
          </div>

          <div className="relative">
            <div
              ref={canvasMountRef}
              className="w-full h-[310px] sm:h-[360px] lg:h-[395px]"
            />

          {/* Transient Broadcast Event Banner (Four / Six / Wicket) */}
          {callout && (
            <div
              className={`absolute bottom-12 left-1/2 -translate-x-1/2 px-5 py-2 rounded-xl border text-center pointer-events-none ${
                callout.tone === 'crimson'
                  ? 'bg-[#9F1239]/95 border-[#FDA4AF] text-white'
                  : callout.tone === 'gold'
                    ? 'bg-[#F5D565] border-[#FFFDF5] text-[#110D35]'
                    : 'bg-[#110D35]/92 border-[#DCF29B]/60 text-[#FFFDF5]'
              }`}
            >
              <div className="font-poster text-xl tracking-wider leading-none">{callout.label}</div>
              <div className="text-[11px] font-semibold mt-0.5">{callout.desc}</div>
            </div>
          )}

          {/* Collapse / Expand Controls Toggle on Bottom Edge */}
          <button
            type="button"
            onClick={() => setHudCollapsed((v) => !v)}
            className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-[#110D35]/92 border border-[#312A75] text-[10px] font-bold text-[#F5D565] flex items-center gap-1 cursor-pointer"
          >
            {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {hudCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
          </button>
          </div>
        </div>

        {/* WCC-GRADE CONTROLS DOCK (Below canvas so 3D viewport is 100% unobstructed!) */}
        {!hudCollapsed && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Primary Gameplay Controls */}
            <div className="lg:col-span-8 rounded-2xl bg-[#161242] border border-[#312A75] p-4 space-y-3">
              {/* Match Complete Banner */}
              {matchState.inningsEnded ? (
                <div className="rounded-xl bg-[#241C68] border border-[#F5D565] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-poster text-2xl text-[#F5D565] tracking-wide">
                      {matchState.resultSummary}
                    </div>
                    <div className="text-xs text-[#DDD6FE]">
                      Final Score: {matchState.runs}/{matchState.wickets} ({formatOvers(matchState.legalBalls)} ov) ·{' '}
                      4s: {matchState.fours} · 6s: {matchState.sixes} · Standings updated in PostgreSQL!
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setArenaTab('leagues')}
                      className="px-3.5 py-2 rounded-lg bg-[#110D35] border border-[#312A75] text-xs font-bold text-[#DCF29B] cursor-pointer"
                    >
                      View Points Table
                    </button>
                    <button
                      type="button"
                      onClick={() => startNewMatch()}
                      className="mi-btn-gold px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Rematch
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Timing Meter Bar (Shared between Batting & Bowling) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#DDD6FE] uppercase">
                        {activeConfig.mode === 'bat_chase'
                          ? `Batting Timing · Striker: ${activeConfig.battingTeam.players[matchState.strikerIdx % Math.max(1, activeConfig.battingTeam.players.length)]}`
                          : `Release Timing · Bowler: ${activeConfig.bowlingTeam.players[matchState.bowlerIdx % Math.max(1, activeConfig.bowlingTeam.players.length)]}`}
                      </span>
                      <span
                        className={
                          timingQuality === 'PERFECT'
                            ? 'text-[#DCF29B] font-bold'
                            : timingQuality === 'GOOD'
                              ? 'text-[#F5D565] font-bold'
                              : 'text-rose-300'
                        }
                      >
                        {timingQuality}
                      </span>
                    </div>
                    <div className="relative h-4 rounded-full bg-[#0E0A2E] border border-[#312A75] overflow-hidden">
                      <div className="absolute inset-y-0 left-[28%] right-[28%] bg-[#F5D565]/25" />
                      <div className="absolute inset-y-0 left-[40%] right-[40%] bg-emerald-400/50" />
                      <div
                        className="absolute top-0 bottom-0 w-1.5 bg-[#FFFDF5] rounded-full shadow"
                        style={{ left: `calc(${timingValue}% - 3px)` }}
                      />
                    </div>
                  </div>

                  {activeConfig.mode === 'bat_chase' ? (
                    <div className="space-y-3">
                      {/* Footwork & 6-Zone Direction */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] uppercase text-[#DDD6FE]/70 mr-1">
                            Footwork
                          </span>
                          {(
                            [
                              { id: 'front', label: 'Front [Q]' },
                              { id: 'back', label: 'Back [E]' },
                              { id: 'advance', label: 'Advance [R]' },
                            ] as const
                          ).map((fw) => (
                            <button
                              key={fw.id}
                              type="button"
                              onClick={() => setFootwork(fw.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                footwork === fw.id
                                  ? 'bg-[#DCF29B] text-[#110D35]'
                                  : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                              }`}
                            >
                              {fw.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {ZONE_LIST.map((z) => (
                            <button
                              key={z.id}
                              type="button"
                              onClick={() => setShotZone(z.id)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                shotZone === z.id
                                  ? 'bg-[#3B82F6] text-white'
                                  : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                              }`}
                            >
                              {z.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 8 WCC Shot Buttons */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {SHOT_LIST.map((shot) => (
                          <button
                            key={shot.id}
                            type="button"
                            disabled={isAnimatingBall}
                            onClick={() => triggerShot(shot.id)}
                            className={`h-11 rounded-xl font-bold text-xs px-3 flex items-center justify-between transition-all cursor-pointer disabled:opacity-50 ${
                              shot.id === 'loft' || shot.id === 'helicopter'
                                ? 'mi-btn-crimson'
                                : 'bg-[#241C68] hover:bg-[#312880] border border-[#F5D565]/40 text-[#FFFDF5]'
                            }`}
                          >
                            <span>{shot.label}</span>
                            <span className="font-mono text-[10px] opacity-80">[{shot.key}]</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    /* Bowling Challenge Controls */
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-5 space-y-2">
                        <div className="font-mono text-[10px] uppercase text-[#DDD6FE]/70">
                          Delivery Type
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {DELIVERY_LIST.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => setSelectedDelivery(d.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                                selectedDelivery === d.id
                                  ? 'bg-[#F5D565] text-[#110D35]'
                                  : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                              }`}
                            >
                              {d.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="md:col-span-4 space-y-1">
                        <div className="font-mono text-[10px] uppercase text-[#DDD6FE]/70">
                          Pitch Target Grid (Updates 3D Ring)
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(['yorker', 'full', 'good', 'short'] as PitchLength[]).map((len) =>
                            (['off', 'middle', 'leg'] as PitchLine[]).map((ln) => {
                              const active = pitchLine === ln && pitchLength === len;
                              return (
                                <button
                                  key={`${ln}-${len}`}
                                  type="button"
                                  onClick={() => {
                                    setPitchLine(ln);
                                    setPitchLength(len);
                                  }}
                                  className={`py-1 rounded text-[9px] font-mono uppercase cursor-pointer ${
                                    active
                                      ? 'bg-[#DCF29B] text-[#110D35] font-bold'
                                      : 'bg-[#110D35] text-[#DDD6FE]/70 border border-[#312A75]'
                                  }`}
                                >
                                  {len.slice(0, 3)}·{ln[0]}
                                </button>
                              );
                            }),
                          )}
                        </div>
                      </div>

                      <div className="md:col-span-3">
                        <button
                          type="button"
                          disabled={isAnimatingBall}
                          onClick={triggerBowl}
                          className="w-full h-14 mi-btn-gold rounded-xl font-poster text-xl tracking-wider cursor-pointer disabled:opacity-50"
                        >
                          {isAnimatingBall ? 'BOWLING...' : 'BOWL [SPACE]'}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right Card: 2D SVG Wagon Wheel + Recent Balls */}
            <div className="lg:col-span-4 rounded-2xl bg-[#161242] border border-[#312A75] p-3.5 flex items-center gap-3">
              {/* Wagon Wheel */}
              <svg
                viewBox="0 0 120 120"
                className="w-28 h-28 shrink-0"
                aria-label="Wagon Wheel Shot Chart"
              >
                <circle cx="60" cy="60" r="54" fill="#134e26" stroke="#F5D565" strokeWidth="1.5" />
                <circle
                  cx="60"
                  cy="60"
                  r="26"
                  fill="none"
                  stroke="rgba(255,255,255,0.45)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <rect x="57" y="48" width="6" height="24" fill="#d5ba86" rx="1" />
                {wagonSpokes.map((sp, i) => {
                  const rad = (sp.angleDeg * Math.PI) / 180;
                  const x2 = 60 + Math.sin(rad) * sp.distance * 51;
                  const y2 = 60 - Math.cos(rad) * sp.distance * 51;
                  const col = sp.isWicket
                    ? '#E11D48'
                    : sp.runs === 6
                      ? '#F5D565'
                      : sp.runs === 4
                        ? '#38BDF8'
                        : '#6EE7B7';
                  return (
                    <g key={i}>
                      <line x1="60" y1="60" x2={x2} y2={y2} stroke={col} strokeWidth="2" opacity="0.92" />
                      <circle cx={x2} cy={y2} r="2.6" fill={col} />
                    </g>
                  );
                })}
              </svg>

              {/* Recent Deliveries Strip */}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-[#F5D565] font-bold">
                    Wagon Wheel &amp; Log
                  </span>
                  <span className="font-mono text-[10px] text-[#DDD6FE]/70">
                    4s:{matchState.fours} · 6s:{matchState.sixes}
                  </span>
                </div>
                {ballLog.length === 0 ? (
                  <p className="text-[11px] text-[#DDD6FE]/70 leading-snug">
                    {activeConfig.mode === 'bat_chase'
                      ? 'Pick a shot or press Space to launch your first ball!'
                      : 'Aim the 3D ring and press Bowl [Space]!'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {ballLog.slice(0, 8).map((b, idx) => (
                      <span
                        key={idx}
                        title={b.desc}
                        className={`font-mono text-[10px] font-bold px-2 py-1 rounded-md ${
                          b.isWicket
                            ? 'bg-rose-600 text-white'
                            : b.runs === 6
                              ? 'bg-[#F5D565] text-[#110D35]'
                              : b.runs === 4
                                ? 'bg-[#3B82F6] text-white'
                                : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                        }`}
                      >
                        {b.isWicket ? 'W' : b.isExtra ? 'EX' : b.runs}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
