import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Coins,
  Film,
  Gamepad2,
  ListChecks,
  Play,
  RotateCcw,
  Shield,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api';
import { CricketAudio } from '../lib/cricket3d/audio';
import {
  buildCricketerRig,
  poseBatterSwing,
  poseBowlerAction,
  poseFielderReady,
  poseIdleBatter,
  poseKeeperCrouch,
  poseSprint,
  poseUmpire,
  type CricketerRig,
} from '../lib/cricket3d/characterRig';
import {
  FIELD_PRESETS,
  clampPitchTarget,
  describePitchTarget,
  findNearestFielder,
  shotTargetWorld,
} from '../lib/cricket3d/fielding';
import {
  applyBallOutcome,
  createNewMatchState,
  getActiveInnings,
  getUserCurrentRole,
  startSecondInnings,
} from '../lib/cricket3d/matchLogic';
import {
  createContactShadowTexture,
  createCricketBallTexture,
  createOutfieldTexture,
  createPerimeterBannerTexture,
  createPitchTexture,
  drawScoreboardCanvas,
} from '../lib/cricket3d/textures';
import {
  DELIVERY_META,
  DIFFICULTY_META,
  PITCH_META,
  formatOvers,
  type BowlerSide,
  type CameraAngle,
  type DeliveryPhase,
  type DeliveryType,
  type Difficulty,
  type FieldPreset,
  type FootworkMode,
  type MatchState3D,
  type PitchType,
  type ReplayFrame,
  type ShotIntent,
  type TeamSide,
  type UmpireSignal,
  type UserRole,
} from '../lib/cricket3d/types';
import { TeamLeagueBuilder } from './TeamLeagueBuilder';
import { Cricket3DTossModal } from './Cricket3DTossModal';
import {
  MatchScorecardPanel,
  ReplayControlBar,
  ShotDirectionWheel,
} from './Cricket3DControls';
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

type ArenaSubTab = 'play' | 'scorecard' | 'leagues' | 'records';

interface LiveDeliverySim {
  phase: DeliveryPhase;
  deliveryElapsed: number;
  phaseElapsed: number;
  deliveryType: DeliveryType;
  bowlerSide: BowlerSide;
  pitchX: number;
  pitchZ: number;
  swingAmount: number; // -1..1
  speedKph: number;
  bowlerReleasePos: THREE.Vector3;
  // Computed outcomes
  isExtra: boolean;
  extraType?: 'wide' | 'noball';
  shotChosen: boolean;
  shotIntent: ShotIntent;
  shotAngleDeg: number;
  footwork: FootworkMode;
  shotTimingQuality: number; // 0..1 (1 = perfect)
  runs: number;
  isWicket: boolean;
  dismissalText: string;
  label: string;
  desc: string;
  umpireSignal: UmpireSignal;
  hitAngleDeg: number;
  hitDistNorm: number;
  ballTargetPos: THREE.Vector3;
  ballPeakHeight: number;
  chaserIdx: number;
  chaserStartPos: THREE.Vector3;
  resolved: boolean;
  bounceSoundPlayed: boolean;
  batSoundPlayed: boolean;
  wicketSoundPlayed: boolean;
}

const STORAGE_KEY_3D_V2 = 'krikbuzz-3d-match-v2';
const TRAIL_POINTS = 32;
const PREVIEW_POINTS = 28;
const CROWD_COUNT = 460;

const _tmpCam = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpCurLook = new THREE.Vector3(0, 1.4, -2);
const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

function defaultTeamA(): TeamSide {
  return {
    name: 'Mumbai Mavericks',
    short: 'MUM',
    color: '#2563EB',
    players: [
      'Aarav Sharma',
      'Ishaan Verma',
      'Rohan Kulkarni',
      'Kabir Nair',
      'Devansh Patel',
      'Arjun Menon',
      'Siddharth Iyer',
      'Varun Deshmukh',
      'Nikhil Rao',
      'Pranav Joshi',
      'Harshvardhan Gill',
    ],
  };
}

function defaultTeamB(): TeamSide {
  return {
    name: 'Bengaluru Strikers',
    short: 'BLR',
    color: '#E11D48',
    players: [
      'Siddharth Reddy',
      'Karan Malhotra',
      'Vikram Shetty',
      'Deepak Chawla',
      'Rishabh Tiwari',
      'Cameron Blake',
      'Aditya Hegde',
      'Tushar Bhat',
      'Yashwant Kumar',
      'Manish Gowda',
      'Kunal Sawant',
    ],
  };
}

interface PersistedV2 {
  selectedLeagueId: string;
  oversLimit: number;
  pitchType: PitchType;
  difficulty: Difficulty;
  myTeamKey: string;
  oppTeamKey: string;
  matchState: MatchState3D;
}

function readPersistedMatch(): PersistedV2 | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_3D_V2);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedV2>;
    if (!parsed.matchState || !parsed.matchState.innings1) return null;
    return parsed as PersistedV2;
  } catch {
    return null;
  }
}

export function CricketStadium3D({
  user,
  auctionSquad,
  onRequestSignIn,
}: CricketStadium3DProps) {
  const [persisted] = useState<PersistedV2 | null>(() => readPersistedMatch());
  const [arenaTab, setArenaTab] = useState<ArenaSubTab>('play');
  const [leagues, setLeagues] = useState<LeagueRecord[]>([]);
  const [playersCatalog, setPlayersCatalog] = useState<PlayerCatalogItem[]>([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState(persisted?.selectedLeagueId ?? 'premier-t20');
  const [leagueTeams, setLeagueTeams] = useState<CustomTeamRecord[]>([]);
  const [standings, setStandings] = useState<LeagueStandingRecord[]>([]);
  const [loadingLeague, setLoadingLeague] = useState(false);
  const [sessions, setSessions] = useState<GameSessionRecord[]>([]);

  // Setup selectors
  const [oversLimit, setOversLimit] = useState(persisted?.oversLimit ?? 2);
  const [pitchType, setPitchType] = useState<PitchType>(persisted?.pitchType ?? 'flat');
  const [difficulty, setDifficulty] = useState<Difficulty>(persisted?.difficulty ?? 'pro');
  const [myTeamKey, setMyTeamKey] = useState(persisted?.myTeamKey ?? '');
  const [oppTeamKey, setOppTeamKey] = useState(persisted?.oppTeamKey ?? '');
  const [showTossModal, setShowTossModal] = useState(false);

  // Authoritative 2-innings Match State
  const [matchState, setMatchState] = useState<MatchState3D>(
    () =>
      persisted?.matchState ??
      createNewMatchState({
        leagueId: 'premier-t20',
        oversLimit: 2,
        pitchType: 'flat',
        difficulty: 'pro',
        myTeam: defaultTeamA(),
        oppTeam: defaultTeamB(),
        tossCall: 'heads',
        tossWinner: 'user',
        tossResultSide: 'heads',
        tossSummary: 'Tap Toss to flip Heads or Tails, or jump right in!',
        userFirstRole: 'bat',
        stage: 'playing',
      }),
  );

  // Live Gameplay Controls
  const [cameraAngle, setCameraAngle] = useState<CameraAngle>('auto');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [autoReplay, setAutoReplay] = useState(true);
  const [autoBowl, setAutoBowl] = useState(true);
  const [deliveryPhase, setDeliveryPhase] = useState<DeliveryPhase>('ready');

  // Bowling controls
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('fast');
  const [bowlerSide, setBowlerSide] = useState<BowlerSide>('over');
  const [pitchTarget, setPitchTarget] = useState<{ x: number; z: number }>({ x: -0.32, z: 3.6 });
  const [swingAmount, setSwingAmount] = useState<number>(0.15); // -1..1
  const [fieldPreset, setFieldPreset] = useState<FieldPreset>('balanced');

  // Batting controls
  const [shotAngleDeg, setShotAngleDeg] = useState<number>(-35);
  const [footwork, setFootwork] = useState<FootworkMode>('front');

  // Replay controls
  const [replayAvailable, setReplayAvailable] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(0.45);
  const [replayProgress, setReplayProgress] = useState<number>(0);
  const [replayDuration, setReplayDuration] = useState<number>(0);

  const [callout, setCallout] = useState<{ label: string; desc: string; tone: 'gold' | 'crimson' | 'emerald' } | null>(null);

  // Refs read directly by single-mount Three.js loop
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<CricketAudio>(new CricketAudio());
  const matchRef = useRef<MatchState3D>(matchState);
  const cameraAngleRef = useRef<CameraAngle>(cameraAngle);
  const cameraSnapRef = useRef<boolean>(true);
  const fieldPresetRef = useRef<FieldPreset>(fieldPreset);
  const pitchTargetRef = useRef<{ x: number; z: number }>(pitchTarget);
  const swingRef = useRef<number>(swingAmount);
  const deliveryTypeRef = useRef<DeliveryType>(deliveryType);
  const bowlerSideRef = useRef<BowlerSide>(bowlerSide);
  const shotAngleRef = useRef<number>(shotAngleDeg);
  const footworkRef = useRef<FootworkMode>(footwork);
  const meterRef = useRef<number>(50);
  const meterDirRef = useRef<number>(1);
  const meterNeedleRef = useRef<HTMLDivElement | null>(null);
  const meterQualityRef = useRef<HTMLSpanElement | null>(null);
  const userRoleRef = useRef<UserRole>(getUserCurrentRole(matchState));
  const autoReplayRef = useRef<boolean>(autoReplay);

  const replayFramesRef = useRef<ReplayFrame[]>([]);
  const replayStateRef = useRef<{ active: boolean; playing: boolean; time: number; speed: number; duration: number }>({
    active: false,
    playing: false,
    time: 0,
    speed: 0.45,
    duration: 0,
  });

  const simRef = useRef<LiveDeliverySim>({
    phase: 'ready',
    deliveryElapsed: 0,
    phaseElapsed: 0,
    deliveryType: 'fast',
    bowlerSide: 'over',
    pitchX: -0.32,
    pitchZ: 3.6,
    swingAmount: 0.15,
    speedKph: 144,
    bowlerReleasePos: new THREE.Vector3(-0.35, 2.25, -9.8),
    isExtra: false,
    shotChosen: false,
    shotIntent: 'ground',
    shotAngleDeg: -35,
    footwork: 'front',
    shotTimingQuality: 0.5,
    runs: 0,
    isWicket: false,
    dismissalText: 'bowled',
    label: '',
    desc: '',
    umpireSignal: 'none',
    hitAngleDeg: 0,
    hitDistNorm: 0.3,
    ballTargetPos: new THREE.Vector3(0, 0.2, 0),
    ballPeakHeight: 2,
    chaserIdx: 0,
    chaserStartPos: new THREE.Vector3(0, 0, 0),
    resolved: true,
    bounceSoundPlayed: false,
    batSoundPlayed: false,
    wicketSoundPlayed: false,
  });

  const sceneHandlesRef = useRef<{
    batJersey: THREE.MeshStandardMaterial;
    bowlJersey: THREE.MeshStandardMaterial;
    pitchMat: THREE.MeshStandardMaterial;
    pitchTex: THREE.CanvasTexture;
    scoreboardCanvas: HTMLCanvasElement;
    scoreboardTex: THREE.CanvasTexture;
  } | null>(null);

  const onBallCompleteRef = useRef<(sim: LiveDeliverySim) => void>(() => {});
  const onPhaseSyncRef = useRef<(p: DeliveryPhase) => void>(() => {});
  const onReplayTimeRef = useRef<(t: number, d: number, active: boolean) => void>(() => {});

  const activeInnings = getActiveInnings(matchState);
  const userRole = getUserCurrentRole(matchState);
  const strikerName = activeInnings.batterCard[activeInnings.strikerIdx]?.name ?? activeInnings.battingTeam.short;
  const nonStrikerName = activeInnings.batterCard[activeInnings.nonStrikerIdx]?.name ?? '';
  const bowlerName = activeInnings.bowlerCard[activeInnings.bowlerIdx]?.name ?? activeInnings.bowlingTeam.short;

  // Keep refs synchronized
  useEffect(() => {
    matchRef.current = matchState;
    userRoleRef.current = getUserCurrentRole(matchState);
  }, [matchState]);
  useEffect(() => {
    cameraAngleRef.current = cameraAngle;
  }, [cameraAngle]);
  useEffect(() => { fieldPresetRef.current = fieldPreset; }, [fieldPreset]);
  useEffect(() => { pitchTargetRef.current = pitchTarget; }, [pitchTarget]);
  useEffect(() => { swingRef.current = swingAmount; }, [swingAmount]);
  useEffect(() => { deliveryTypeRef.current = deliveryType; }, [deliveryType]);
  useEffect(() => { bowlerSideRef.current = bowlerSide; }, [bowlerSide]);
  useEffect(() => { shotAngleRef.current = shotAngleDeg; }, [shotAngleDeg]);
  useEffect(() => { footworkRef.current = footwork; }, [footwork]);
  useEffect(() => { audioRef.current.enabled = soundEnabled; }, [soundEnabled]);
  useEffect(() => { autoReplayRef.current = autoReplay; }, [autoReplay]);
  useEffect(() => { replayStateRef.current.playing = replayPlaying; }, [replayPlaying]);
  useEffect(() => { replayStateRef.current.speed = replaySpeed; }, [replaySpeed]);

  onPhaseSyncRef.current = (p: DeliveryPhase) => setDeliveryPhase(p);
  onReplayTimeRef.current = (t: number, d: number, active: boolean) => {
    setReplayProgress(t);
    setReplayDuration(d);
    if (!active) setReplayPlaying(false);
  };

  // Persist active match
  useEffect(() => {
    try {
      const payload: PersistedV2 = {
        selectedLeagueId,
        oversLimit,
        pitchType,
        difficulty,
        myTeamKey,
        oppTeamKey,
        matchState,
      };
      window.localStorage.setItem(STORAGE_KEY_3D_V2, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [selectedLeagueId, oversLimit, pitchType, difficulty, myTeamKey, oppTeamKey, matchState]);

  // Refresh dynamic 3D textures (jerseys, pitch deck color, scoreboard screen)
  const refreshStadiumVisuals = useCallback((banner = '') => {
    const h = sceneHandlesRef.current;
    if (!h) return;
    const ms = matchRef.current;
    const inn = getActiveInnings(ms);
    h.batJersey.color.set(inn.battingTeam.color);
    h.bowlJersey.color.set(inn.bowlingTeam.color);

    const title = `${inn.battingTeam.short} vs ${inn.bowlingTeam.short} · INN ${ms.currentInnings}`;
    const scoreLine = `${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls)}/${ms.oversLimit})`;
    let subLine = `PITCH: ${PITCH_META[ms.pitchType].label.toUpperCase()}`;
    if (ms.stage === 'completed') subLine = ms.resultSummary.slice(0, 32);
    else if (ms.target !== null && ms.currentInnings === 2) {
      const need = Math.max(0, ms.target - inn.runs);
      const rem = Math.max(0, ms.oversLimit * 6 - inn.legalBalls);
      subLine = `TGT ${ms.target} · NEED ${need} OFF ${rem}B`;
    } else if (ms.stage === 'innings_break') {
      subLine = `TARGET SET: ${inn.runs + 1}`;
    }
    drawScoreboardCanvas(h.scoreboardCanvas, title, scoreLine, subLine, banner);
    h.scoreboardTex.needsUpdate = true;
  }, []);

  useEffect(() => {
    refreshStadiumVisuals(callout?.label ?? '');
  }, [matchState, callout, refreshStadiumVisuals]);

  useEffect(() => {
    const h = sceneHandlesRef.current;
    if (!h) return;
    const nextTex = createPitchTexture(matchState.pitchType);
    nextTex.anisotropy = 4;
    h.pitchMat.map = nextTex;
    h.pitchMat.needsUpdate = true;
    h.pitchTex.dispose();
    h.pitchTex = nextTex;
  }, [matchState.pitchType]);

  // Load Leagues, Players, and Game Sessions
  const loadLeagueData = useCallback(async (leagueId: string) => {
    setLoadingLeague(true);
    try {
      const [tRes, sRes] = await Promise.all([
        api.listLeagueTeams(leagueId),
        api.getLeagueStandings(leagueId),
      ]);
      setLeagueTeams(tRes.teams);
      setStandings(sRes.standings);
    } catch {
      // keep fallback state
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

  const resolvePlayerNames = useCallback(
    (ids: string[], prefix: string): string[] => {
      const map = new Map(playersCatalog.map((p) => [p.id, p.name]));
      const names = ids.map((id) => map.get(id)).filter((n): n is string => Boolean(n));
      if (names.length >= 6) return names;
      const base = [...names];
      const fillers = ['Opener', 'Top Order', 'Anchor', 'All-Rounder', 'Finisher', 'Keeper', 'Pacer', 'Swing Bowler', 'Spinner', 'Yorker Spec.', 'Strike Bowler'];
      while (base.length < 11) {
        base.push(`${prefix} ${fillers[base.length] ?? `Player ${base.length + 1}`}`);
      }
      return base;
    },
    [playersCatalog],
  );

  const teamOptions = useMemo(() => {
    const base = leagueTeams.map((t) => ({
      key: String(t.id),
      name: t.name,
      short: t.shortName,
      color: t.primaryColor,
      players: resolvePlayerNames(t.playerIds, t.shortName),
    }));
    if (auctionSquad) {
      base.unshift({
        key: `auction:${auctionSquad.teamShort}`,
        name: `${auctionSquad.teamName} (Auction Squad)`,
        short: auctionSquad.teamShort,
        color: auctionSquad.color,
        players: auctionSquad.playerNames.length >= 6 ? auctionSquad.playerNames : [...auctionSquad.playerNames, 'A. Patel', 'R. Verma', 'K. Sharma', 'V. Rao', 'S. Iyer'].slice(0, 11),
      });
    }
    if (base.length === 0) {
      const a = defaultTeamA();
      const b = defaultTeamB();
      return [
        { key: 'default-mum', ...a },
        { key: 'default-blr', ...b },
      ];
    }
    return base;
  }, [leagueTeams, auctionSquad, resolvePlayerNames]);

  useEffect(() => {
    if (teamOptions.length === 0) return;
    const validMy = teamOptions.find((t) => t.key === myTeamKey) ?? teamOptions[0];
    if (validMy.key !== myTeamKey) setMyTeamKey(validMy.key);
    const validOpp =
      teamOptions.find((t) => t.key === oppTeamKey && t.key !== validMy.key) ??
      teamOptions.find((t) => t.key !== validMy.key) ??
      validMy;
    if (validOpp.key !== oppTeamKey) setOppTeamKey(validOpp.key);

    // Keep idle unstarted match preview (scoreboard, Jumbotron, jerseys) matched to selected dropdown teams
    setMatchState((prev) => {
      if (
        prev.stage !== 'playing' ||
        prev.currentInnings !== 1 ||
        prev.innings1.ballLog.length > 0 ||
        (prev.innings1.battingTeam.short === validMy.short && prev.innings1.bowlingTeam.short === validOpp.short) ||
        (prev.innings1.battingTeam.short === validOpp.short && prev.innings1.bowlingTeam.short === validMy.short)
      ) {
        return prev;
      }
      const next = createNewMatchState({
        leagueId: selectedLeagueId,
        oversLimit,
        pitchType,
        difficulty,
        myTeam: { name: validMy.name, short: validMy.short, color: validMy.color, players: validMy.players },
        oppTeam: { name: validOpp.name, short: validOpp.short, color: validOpp.color, players: validOpp.players },
        tossCall: prev.tossCall,
        tossWinner: prev.tossWinner,
        tossResultSide: prev.tossResultSide,
        tossSummary: prev.tossSummary,
        userFirstRole: prev.userFirstRole,
        stage: 'playing',
      });
      matchRef.current = next;
      return next;
    });
  }, [teamOptions, myTeamKey, oppTeamKey, selectedLeagueId, oversLimit, pitchType, difficulty]);

  useEffect(() => {
    if (auctionSquad) {
      setMyTeamKey(`auction:${auctionSquad.teamShort}`);
      setSelectedLeagueId('auction-franchise');
      setArenaTab('play');
    }
  }, [auctionSquad]);

  const currentMyTeamOpt = teamOptions.find((t) => t.key === myTeamKey) ?? teamOptions[0] ?? defaultTeamA();
  const currentOppTeamOpt =
    teamOptions.find((t) => t.key === oppTeamKey && t.key !== myTeamKey) ??
    teamOptions.find((t) => t.key !== myTeamKey) ??
    defaultTeamB();

  // Exit replay cleanly back to ready state
  const exitReplay = useCallback(() => {
    replayStateRef.current.active = false;
    replayStateRef.current.playing = false;
    simRef.current.phase = 'ready';
    setReplayPlaying(false);
    setDeliveryPhase('ready');
  }, []);

  const startReplay = useCallback(() => {
    if (replayFramesRef.current.length < 4) return;
    const dur = replayFramesRef.current[replayFramesRef.current.length - 1].t;
    replayStateRef.current = {
      active: true,
      playing: true,
      time: 0,
      speed: replaySpeed,
      duration: Math.max(0.5, dur),
    };
    simRef.current.phase = 'replay';
    setReplayDuration(Math.max(0.5, dur));
    setReplayProgress(0);
    setReplayPlaying(true);
    setDeliveryPhase('replay');
  }, [replaySpeed]);

  // Save finished match to PostgreSQL
  const persistFinishedMatch = useCallback(
    async (ms: MatchState3D) => {
      try {
        const inn = getActiveInnings(ms);
        await api.saveGameSession({
          leagueId: ms.leagueId,
          mode: getUserCurrentRole(ms) === 'bowl' ? 'bowl_challenge' : 'bat_chase',
          playerName: user?.name ?? 'Guest Captain',
          battingTeam: inn.battingTeam.short,
          bowlingTeam: inn.bowlingTeam.short,
          oversLimit: ms.oversLimit,
          runs: inn.runs,
          wickets: inn.wickets,
          ballsFaced: inn.legalBalls,
          fours: inn.fours,
          sixes: inn.sixes,
          target: ms.target ?? ms.innings1.runs + 1,
          won: ms.userWon,
          resultSummary: ms.resultSummary,
        });
        void loadSessions();
        void loadLeagueData(ms.leagueId);
      } catch {
        // non-blocking
      }
    },
    [user, loadSessions, loadLeagueData],
  );

  const launchMatchWithRole = useCallback(
    (opts: {
      role: UserRole;
      tossCall?: 'heads' | 'tails';
      tossResultSide?: 'heads' | 'tails';
      tossWinner?: 'user' | 'opponent';
      tossSummary: string;
      myTeam?: TeamSide;
      oppTeam?: TeamSide;
      leagueId?: string;
    }) => {
      exitReplay();
      replayFramesRef.current = [];
      setReplayAvailable(false);
      setCallout(null);
      const fresh = createNewMatchState({
        leagueId: opts.leagueId ?? selectedLeagueId,
        oversLimit,
        pitchType,
        difficulty,
        myTeam: opts.myTeam ?? {
          name: currentMyTeamOpt.name,
          short: currentMyTeamOpt.short,
          color: currentMyTeamOpt.color,
          players: currentMyTeamOpt.players,
        },
        oppTeam: opts.oppTeam ?? {
          name: currentOppTeamOpt.name,
          short: currentOppTeamOpt.short,
          color: currentOppTeamOpt.color,
          players: currentOppTeamOpt.players,
        },
        tossCall: opts.tossCall ?? 'heads',
        tossWinner: opts.tossWinner ?? 'user',
        tossResultSide: opts.tossResultSide ?? 'heads',
        tossSummary: opts.tossSummary,
        userFirstRole: opts.role,
        stage: 'playing',
      });
      matchRef.current = fresh;
      userRoleRef.current = opts.role;
      cameraSnapRef.current = true;
      simRef.current.phase = 'ready';
      simRef.current.resolved = true;
      refreshStadiumVisuals('');
      setMatchState(fresh);
      setDeliveryPhase('ready');
    },
    [exitReplay, selectedLeagueId, oversLimit, pitchType, difficulty, currentMyTeamOpt, currentOppTeamOpt, refreshStadiumVisuals],
  );

  // Called when a simulated delivery finishes animating
  onBallCompleteRef.current = (sim: LiveDeliverySim) => {
    const prev = matchRef.current;
    const next = applyBallOutcome(
      prev,
      {
        label: sim.label,
        runs: sim.runs,
        isWicket: sim.isWicket,
        isExtra: sim.isExtra,
        extraType: sim.extraType,
        desc: sim.desc,
        speedKph: sim.speedKph,
        deliveryType: sim.deliveryType,
        angleDeg: sim.hitAngleDeg,
        distance: sim.hitDistNorm,
        pitchX: sim.pitchX,
        pitchZ: sim.pitchZ,
      },
      sim.dismissalText,
    );
    matchRef.current = next;
    setMatchState(next);
    setReplayAvailable(replayFramesRef.current.length > 4);
    setCallout({
      label: sim.label,
      desc: next.stage === 'completed' ? next.resultSummary : sim.desc,
      tone: sim.isWicket ? 'crimson' : sim.runs >= 4 ? 'gold' : 'emerald',
    });

    if (next.stage === 'completed') {
      audioRef.current.play('win');
      void persistFinishedMatch(next);
    }

    // Optional Auto-Replay on boundaries / wickets!
    if (
      autoReplayRef.current &&
      (sim.isWicket || sim.runs >= 4) &&
      replayFramesRef.current.length >= 6 &&
      next.stage === 'playing'
    ) {
      window.setTimeout(() => {
        if (simRef.current.phase === 'ready') startReplay();
      }, 320);
    }
  };

  // Start a Bowling Delivery (user is BOWLING)
  const triggerBowlDelivery = useCallback(() => {
    const ms = matchRef.current;
    if (ms.stage !== 'playing' || getUserCurrentRole(ms) !== 'bowl') return;
    if (ms.needsBowlerSelection || simRef.current.phase !== 'ready') return;

    const meta = DELIVERY_META[deliveryTypeRef.current];
    const diff = DIFFICULTY_META[ms.difficulty];
    const pMeta = PITCH_META[ms.pitchType];
    const meter = meterRef.current; // 0..100, 50 = sweet spot
    const err = Math.abs(meter - 50) / 50; // 0 = perfect, 1 = worst
    const speedKph = Math.round(meta.baseSpeed * (1.06 - err * 0.14));
    const sideX = bowlerSideRef.current === 'over' ? -0.58 : 0.62;
    const pt = clampPitchTarget(pitchTargetRef.current.x, pitchTargetRef.current.z);

    let isExtra = false;
    let extraType: 'wide' | 'noball' | undefined;
    let runs = 0;
    let isWicket = false;
    let dismissalText = 'not out';
    let label = 'DOT';
    let desc = '';
    let umpireSignal: UmpireSignal = 'none';
    let distNorm = 0.2;
    let angleDeg = (Math.random() - 0.5) * 220;

    if (err > 0.84) {
      isExtra = true;
      extraType = Math.random() > 0.45 ? 'wide' : 'noball';
      runs = 1;
      label = extraType === 'wide' ? 'WIDE!' : 'NO BALL!';
      desc = extraType === 'wide' ? 'Released way outside the line!' : 'Front foot overstepped! Free Hit next ball!';
      umpireSignal = extraType;
      distNorm = 0.08;
      angleDeg = pt.x < 0 ? -90 : 90;
    } else if (Math.abs(pt.x) > 1.08 && Math.random() > 0.3) {
      isExtra = true;
      extraType = 'wide';
      runs = 1;
      label = 'WIDE!';
      desc = 'Strayed past the wide guideline.';
      umpireSignal = 'wide';
      distNorm = 0.08;
      angleDeg = pt.x < 0 ? -95 : 95;
    } else {
      const lengthBonus =
        (deliveryTypeRef.current === 'yorker' && pt.z > 6.8) ||
        (deliveryTypeRef.current === 'bouncer' && pt.z < 0.8) ||
        ((deliveryTypeRef.current === 'inswing' || deliveryTypeRef.current === 'outswing') && pt.z >= 3.2 && pt.z <= 6.2) ||
        (meta.isSpinner && pt.z >= 3.4 && pt.z <= 6.4)
          ? 0.2
          : 0.05;
      const onStumps = Math.abs(pt.x) <= 0.42;
      const movementBonus = Math.abs(swingRef.current) * (meta.isSpinner ? pMeta.spin : pMeta.seam) * 0.28;
      const freeHit = getActiveInnings(ms).freeHit;
      const wicketChance = freeHit
        ? 0
        : Math.max(0.05, 0.22 + lengthBonus + movementBonus + (onStumps ? 0.08 : 0) - err * 0.22) / diff.aiBatSkill;

      const roll = Math.random();
      if (roll < wicketChance) {
        isWicket = true;
        const kind = onStumps && pt.z > 6.2 ? 'b' : Math.random() < 0.42 ? 'b' : Math.random() < 0.55 ? 'c' : 'lbw';
        const bowler = getActiveInnings(ms).bowlerCard[getActiveInnings(ms).bowlerIdx]?.name ?? 'Bowler';
        dismissalText = kind === 'b' ? `b ${bowler}` : kind === 'lbw' ? `lbw b ${bowler}` : `c fielder b ${bowler}`;
        label = 'WICKET!';
        desc =
          kind === 'b'
            ? `CRASHED INTO STUMPS! ${meta.label} (${speedKph} kph)!`
            : kind === 'lbw'
              ? `TRAPPED LBW! Dead plumb in front!`
              : `CAUGHT! Edged the ${meta.label} to a waiting fielder!`;
        umpireSignal = 'out';
        distNorm = kind === 'c' ? 0.55 : 0.08;
      } else {
        const hitQuality = (1 - Math.abs(swingRef.current) * 0.3) * (0.45 + err * 0.6) * diff.aiBatSkill;
        if (hitQuality > 0.72 && Math.random() < 0.35) {
          runs = 6;
          label = 'SIX!';
          desc = `AI batter launched your ${meta.label} over the rope!`;
          umpireSignal = 'six';
          distNorm = 1.04;
        } else if (hitQuality > 0.52 && Math.random() < 0.55) {
          runs = 4;
          label = 'FOUR!';
          desc = `Driven sharply past the ring off ${meta.label}.`;
          umpireSignal = 'four';
          distNorm = 0.88;
        } else if (Math.random() < 0.52) {
          runs = Math.random() < 0.72 ? 1 : 2;
          label = runs === 1 ? '1 RUN' : '2 RUNS';
          desc = `Worked into the gap for ${runs} run${runs === 1 ? '' : 's'}.`;
          distNorm = runs === 2 ? 0.58 : 0.36;
        } else {
          runs = 0;
          label = 'DOT BALL';
          desc = `Tight ${meta.label} (${speedKph} kph) — beaten!`;
          distNorm = 0.14;
        }
      }
    }

    const w = shotTargetWorld(angleDeg, distNorm);
    const chaser = findNearestFielder(fieldPresetRef.current, w.x, w.z);
    replayFramesRef.current = [];
    setReplayAvailable(false);
    setCallout(null);

    simRef.current = {
      phase: 'runup',
      deliveryElapsed: 0,
      phaseElapsed: 0,
      deliveryType: deliveryTypeRef.current,
      bowlerSide: bowlerSideRef.current,
      pitchX: pt.x,
      pitchZ: pt.z,
      swingAmount: swingRef.current,
      speedKph,
      bowlerReleasePos: new THREE.Vector3(sideX, 2.28, -9.8),
      isExtra,
      extraType,
      shotChosen: true,
      shotIntent: 'ground',
      shotAngleDeg: angleDeg,
      footwork: 'front',
      shotTimingQuality: 0.5,
      runs,
      isWicket,
      dismissalText,
      label,
      desc,
      umpireSignal,
      hitAngleDeg: angleDeg,
      hitDistNorm: distNorm,
      ballTargetPos: new THREE.Vector3(w.x, runs === 6 ? 1.8 : 0.18, w.z),
      ballPeakHeight: runs === 6 ? 14.5 : runs === 4 ? 2.6 : isWicket && dismissalText.startsWith('c ') ? 6.5 : 1.7,
      chaserIdx: chaser.idx,
      chaserStartPos: new THREE.Vector3(chaser.x, 0, chaser.z),
      resolved: false,
      bounceSoundPlayed: false,
      batSoundPlayed: false,
      wicketSoundPlayed: false,
    };
    setDeliveryPhase('runup');
  }, []);

  // Resolve a batting shot during `ball_to_bat` (or trigger a delivery automatically if ready!)
  const resolveBatterSwing = useCallback((intent: ShotIntent) => {
    const sim = simRef.current;
    const ms = matchRef.current;
    const diff = DIFFICULTY_META[ms.difficulty];
    const pMeta = PITCH_META[ms.pitchType];
    const inn = getActiveInnings(ms);

    const err = Math.abs(meterRef.current - 50) / 50; // 0 = perfect!
    const q = Math.max(0, 1 - err / diff.timingWindowScale);
    const angle = shotAngleRef.current;
    const fw = footworkRef.current;
    const fwBonus = fw === 'advance' ? 0.14 : fw === 'front' ? 0.08 : 0.05;

    const powerMap: Record<ShotIntent, number> = {
      defend: 0.25,
      ground: 0.72,
      flick: 0.75,
      cut: 0.8,
      pull: 0.86,
      sweep: 0.78,
      loft: 1.04,
      helicopter: 1.12,
    };
    const riskMap: Record<ShotIntent, number> = {
      defend: 0.04,
      ground: 0.11,
      flick: 0.12,
      cut: 0.15,
      pull: 0.18,
      sweep: 0.17,
      loft: 0.25,
      helicopter: 0.3,
    };

    const pwr = powerMap[intent];
    const risk = riskMap[intent] * (inn.freeHit ? 0 : 1);
    const wicketChance = inn.freeHit
      ? 0
      : Math.max(0.02, risk * (0.3 + err * 1.4) + pMeta.seam * 0.05 - fwBonus * 0.35);

    let runs = 0;
    let isWicket = false;
    let dismissalText = 'not out';
    let label = 'DOT';
    let desc = 'Defended back down the pitch.';
    let umpireSignal: UmpireSignal = 'none';
    let distNorm = 0.22;
    const hitAngle = angle + (Math.random() - 0.5) * (12 + err * 24);

    if (sim.isExtra) {
      runs = 1;
      label = sim.extraType === 'wide' ? 'WIDE!' : 'NO BALL!';
      desc = sim.extraType === 'wide' ? 'Wide ball — +1 extra!' : 'No Ball! Free Hit next ball!';
      umpireSignal = sim.extraType ?? 'wide';
      distNorm = 0.08;
    } else if (Math.random() < wicketChance) {
      isWicket = true;
      const bw = inn.bowlerCard[inn.bowlerIdx]?.name ?? 'Bowler';
      const isBowled = err > 0.52;
      dismissalText = isBowled ? `b ${bw}` : `c fielder b ${bw}`;
      label = 'WICKET!';
      desc = isBowled ? 'Mistimed shot! Timber shattered!' : 'Skied in the air — caught by the fielder!';
      umpireSignal = 'out';
      distNorm = isBowled ? 0.08 : 0.62;
    } else if (intent === 'defend') {
      runs = q > 0.65 ? 1 : 0;
      label = runs === 1 ? '1 RUN' : 'DOT BALL';
      desc = runs === 1 ? 'Soft hands! Quick single stolen.' : 'Solid defence under the eyes.';
      distNorm = runs === 1 ? 0.3 : 0.14;
    } else {
      const score = q * pwr + fwBonus + (pMeta.bounce - 0.9) * 0.12;
      if (score > 0.84 && (intent === 'loft' || intent === 'helicopter' || intent === 'pull' || q > 0.86)) {
        runs = 6;
        label = 'SIX!';
        desc = `MASSIVE ${intent.toUpperCase()} launched into the stands!`;
        umpireSignal = 'six';
        distNorm = 1.06;
      } else if (score > 0.58) {
        runs = 4;
        label = 'FOUR!';
        desc = `Timed through the gap for a crisp boundary!`;
        umpireSignal = 'four';
        distNorm = 0.9;
      } else if (score > 0.38) {
        runs = 2;
        label = '2 RUNS';
        desc = `Placed well into the outfield — sprinted back for two!`;
        distNorm = 0.58;
      } else if (score > 0.18) {
        runs = 1;
        label = '1 RUN';
        desc = `Pushed into space for a smart single.`;
        distNorm = 0.36;
      } else {
        runs = 0;
        label = 'DOT BALL';
        desc = 'Beaten for pace — collected by the keeper.';
        distNorm = 0.12;
      }
    }

    const w = shotTargetWorld(hitAngle, distNorm);
    const chaser = findNearestFielder(fieldPresetRef.current, w.x, w.z);
    sim.shotChosen = true;
    sim.shotIntent = intent;
    sim.shotAngleDeg = hitAngle;
    sim.footwork = fw;
    sim.shotTimingQuality = q;
    sim.runs = runs;
    sim.isWicket = isWicket;
    sim.dismissalText = dismissalText;
    sim.label = label;
    sim.desc = desc;
    sim.umpireSignal = umpireSignal;
    sim.hitAngleDeg = hitAngle;
    sim.hitDistNorm = distNorm;
    sim.ballTargetPos.set(w.x, runs === 6 ? 1.8 : 0.18, w.z);
    sim.ballPeakHeight = runs === 6 ? 14.8 : runs === 4 ? 2.5 : isWicket && dismissalText.startsWith('c ') ? 6.8 : 1.7;
    sim.chaserIdx = chaser.idx;
    sim.chaserStartPos.set(chaser.x, 0, chaser.z);
  }, []);

  // Launch AI Bowler run-up when user is batting
  const triggerAiDelivery = useCallback((immediateShotIntent?: ShotIntent) => {
    const ms = matchRef.current;
    if (ms.stage !== 'playing' || getUserCurrentRole(ms) !== 'bat') return;
    if (ms.needsBatterSelection || simRef.current.phase !== 'ready') return;

    const types: DeliveryType[] = ['fast', 'inswing', 'outswing', 'bouncer', 'yorker', 'cutter', 'off_spin', 'leg_spin'];
    const picked = types[Math.floor(Math.random() * types.length)];
    const meta = DELIVERY_META[picked];
    const diff = DIFFICULTY_META[ms.difficulty];
    const isWide = Math.random() < 0.04;
    const isNb = !isWide && Math.random() < 0.03;
    const px = isWide ? (Math.random() < 0.5 ? -1.32 : 1.32) : (Math.random() - 0.5) * 1.1;
    const pz = meta.defaultLengthZ + (Math.random() - 0.5) * 2.2;
    const side: BowlerSide = Math.random() < 0.8 ? 'over' : 'round';
    const sideX = side === 'over' ? -0.58 : 0.62;

    replayFramesRef.current = [];
    setReplayAvailable(false);
    setCallout(null);

    simRef.current = {
      phase: 'runup',
      deliveryElapsed: 0,
      phaseElapsed: 0,
      deliveryType: picked,
      bowlerSide: side,
      pitchX: px,
      pitchZ: pz,
      swingAmount: meta.defaultSwing,
      speedKph: Math.round(meta.baseSpeed * diff.ballSpeedScale),
      bowlerReleasePos: new THREE.Vector3(sideX, 2.28, -9.8),
      isExtra: isWide || isNb,
      extraType: isWide ? 'wide' : isNb ? 'noball' : undefined,
      shotChosen: false,
      shotIntent: immediateShotIntent ?? 'ground',
      shotAngleDeg: shotAngleRef.current,
      footwork: footworkRef.current,
      shotTimingQuality: 0.5,
      runs: 0,
      isWicket: false,
      dismissalText: 'bowled',
      label: isWide ? 'WIDE!' : isNb ? 'NO BALL!' : 'DOT BALL',
      desc: isWide ? 'Wide delivery!' : isNb ? 'Overstepped! Free hit!' : 'Played nothing — left to the keeper.',
      umpireSignal: isWide ? 'wide' : isNb ? 'noball' : 'none',
      hitAngleDeg: 0,
      hitDistNorm: 0.08,
      ballTargetPos: new THREE.Vector3(0, 0.25, 13.0),
      ballPeakHeight: 1.2,
      chaserIdx: 0,
      chaserStartPos: new THREE.Vector3(0, 0, 12.8),
      resolved: false,
      bounceSoundPlayed: false,
      batSoundPlayed: false,
      wicketSoundPlayed: false,
    };

    if (immediateShotIntent) {
      resolveBatterSwing(immediateShotIntent);
    }
    setDeliveryPhase('runup');
  }, [resolveBatterSwing]);

  const handleBatterAction = useCallback(
    (intent: ShotIntent) => {
      if (simRef.current.phase === 'ready') {
        triggerAiDelivery(intent);
      } else if (simRef.current.phase === 'runup' || simRef.current.phase === 'ball_to_bat') {
        resolveBatterSwing(intent);
      }
    },
    [triggerAiDelivery, resolveBatterSwing],
  );

  // Automatic AI bowler cadence when batting (starts automatically after the first ball is played)
  useEffect(() => {
    if (
      arenaTab !== 'play' ||
      showTossModal ||
      !autoBowl ||
      userRole !== 'bat' ||
      deliveryPhase !== 'ready' ||
      matchState.stage !== 'playing' ||
      matchState.needsBatterSelection ||
      activeInnings.ballLog.length === 0
    ) {
      return;
    }
    const id = window.setTimeout(() => {
      if (simRef.current.phase === 'ready' && userRoleRef.current === 'bat') {
        triggerAiDelivery();
      }
    }, 1850);
    return () => window.clearTimeout(id);
  }, [arenaTab, showTossModal, autoBowl, userRole, deliveryPhase, matchState.stage, matchState.needsBatterSelection, activeInnings.ballLog.length, triggerAiDelivery]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (arenaTab !== 'play') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'h') {
        setHudCollapsed((v) => !v);
        return;
      }
      if (k === 'r' && simRef.current.phase === 'ready' && replayFramesRef.current.length > 4) {
        startReplay();
        return;
      }
      if (k === 'arrowleft' || k === 'a') {
        if (userRoleRef.current === 'bat') setShotAngleDeg((d) => Math.max(-175, d - 12));
        else setPitchTarget((p) => clampPitchTarget(p.x - 0.16, p.z));
        return;
      }
      if (k === 'arrowright' || k === 'd') {
        if (userRoleRef.current === 'bat') setShotAngleDeg((d) => Math.min(175, d + 12));
        else setPitchTarget((p) => clampPitchTarget(p.x + 0.16, p.z));
        return;
      }
      if (k === 'arrowup' || k === 'w') {
        if (userRoleRef.current === 'bowl') setPitchTarget((p) => clampPitchTarget(p.x, p.z + 0.6));
        else setFootwork('advance');
        return;
      }
      if (k === 'arrowdown') {
        if (userRoleRef.current === 'bowl') setPitchTarget((p) => clampPitchTarget(p.x, p.z - 0.6));
        else setFootwork('back');
        return;
      }
      if (k === ' ') {
        e.preventDefault();
        if (userRoleRef.current === 'bowl') triggerBowlDelivery();
        else handleBatterAction('loft');
        return;
      }
      if (userRoleRef.current === 'bat') {
        if (k === 'j') handleBatterAction('ground');
        else if (k === 's') handleBatterAction('defend');
        else if (k === 'k') handleBatterAction('pull');
        else if (k === 'c') handleBatterAction('cut');
        else if (k === 'x') handleBatterAction('sweep');
        else if (k === 'f') handleBatterAction('flick');
        else if (k === 'y') handleBatterAction('helicopter');
        else if (k === 'q') setFootwork('front');
        else if (k === 'e') setFootwork('back');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [arenaTab, startReplay, triggerBowlDelivery, handleBatterAction]);

  // Oscillating timing needle driven via direct DOM refs (zero React re-renders per tick!)
  useEffect(() => {
    if (
      arenaTab !== 'play' ||
      deliveryPhase === 'replay' ||
      deliveryPhase === 'ball_in_play' ||
      deliveryPhase === 'celebrate'
    ) {
      return;
    }
    let id = 0;
    const step = () => {
      const speed = DIFFICULTY_META[matchState.difficulty].ballSpeedScale * (deliveryPhase === 'ball_to_bat' ? 2.4 : 1.75);
      meterRef.current += meterDirRef.current * speed;
      if (meterRef.current >= 98) {
        meterRef.current = 98;
        meterDirRef.current = -1;
      } else if (meterRef.current <= 2) {
        meterRef.current = 2;
        meterDirRef.current = 1;
      }
      if (meterNeedleRef.current) {
        meterNeedleRef.current.style.left = `calc(${meterRef.current}% - 3px)`;
      }
      if (meterQualityRef.current) {
        const diff = Math.abs(meterRef.current - 50);
        const label = diff <= 11 ? 'PERFECT' : diff <= 24 ? 'GOOD' : 'EARLY / LATE';
        const cls = diff <= 11 ? 'text-[#DCF29B] font-bold' : diff <= 24 ? 'text-[#F5D565] font-bold' : 'text-rose-300';
        if (meterQualityRef.current.textContent !== label) meterQualityRef.current.textContent = label;
        if (meterQualityRef.current.className !== cls) meterQualityRef.current.className = cls;
      }
      id = window.setTimeout(step, 36);
    };
    id = window.setTimeout(step, 36);
    return () => window.clearTimeout(id);
  }, [arenaTab, matchState.difficulty, deliveryPhase]);

  // SINGLE-MOUNT Three.js Stadium Engine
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
    const height = Math.max(280, mount.clientHeight || 440);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090722');
    scene.fog = new THREE.FogExp2('#090722', 0.0052);

    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmremGenerator.dispose();
    }

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 260);
    camera.position.set(0.35, 2.75, 15.6);
    camera.lookAt(0, 1.15, -6.5);

    // Balanced warm/cool night floodlight stadium rig
    const hemi = new THREE.HemisphereLight('#93c5fd', '#0d3b1e', 0.56);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2cc', 1.65);
    keyLight.position.set(28, 44, -22);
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

    const rimLight = new THREE.DirectionalLight('#60a5fa', 0.72);
    rimLight.position.set(-32, 24, 34);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Outfield & ground apron
    const outerApron = new THREE.Mesh(
      new THREE.CircleGeometry(140, 48),
      new THREE.MeshStandardMaterial({ color: '#0e1726', roughness: 0.95 }),
    );
    outerApron.rotation.x = -Math.PI / 2;
    outerApron.position.y = -0.05;
    scene.add(outerApron);

    const outfieldTex = createOutfieldTexture();
    outfieldTex.anisotropy = maxAniso;
    const outfield = new THREE.Mesh(
      new THREE.CircleGeometry(58, 64),
      new THREE.MeshStandardMaterial({ map: outfieldTex, roughness: 0.86 }),
    );
    outfield.rotation.x = -Math.PI / 2;
    outfield.receiveShadow = true;
    scene.add(outfield);

    // 22-yard cricket pitch + raycast plane for interactive bowling marker drag!
    const pitchTex = createPitchTexture(matchRef.current.pitchType);
    pitchTex.anisotropy = maxAniso;
    const pitchMat = new THREE.MeshStandardMaterial({
      map: pitchTex,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const pitchMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 22.8), pitchMat);
    pitchMesh.rotation.x = -Math.PI / 2;
    pitchMesh.position.y = 0.025;
    pitchMesh.receiveShadow = true;
    scene.add(pitchMesh);

    // Perimeter LED Sponsorship Wall
    const bannerTex = createPerimeterBannerTexture();
    bannerTex.anisotropy = maxAniso;
    const perimeterWall = new THREE.Mesh(
      new THREE.CylinderGeometry(54.5, 54.5, 1.35, 64, 1, true),
      new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.BackSide }),
    );
    perimeterWall.position.y = 0.68;
    scene.add(perimeterWall);

    // Multi-tier stadium stands + roof + LED ribbons
    const tier1 = new THREE.Mesh(
      new THREE.CylinderGeometry(64, 56.5, 6.8, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#1E1756', roughness: 0.78, side: THREE.BackSide }),
    );
    tier1.position.y = 3.4;
    scene.add(tier1);

    const tier2 = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 64.5, 8.8, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#140F3F', roughness: 0.82, side: THREE.BackSide }),
    );
    tier2.position.y = 11.2;
    scene.add(tier2);

    const ribbonGold = new THREE.Mesh(
      new THREE.TorusGeometry(57.2, 0.28, 8, 64),
      new THREE.MeshStandardMaterial({ color: '#F5D565', emissive: '#F5D565', emissiveIntensity: 0.9 }),
    );
    ribbonGold.rotation.x = Math.PI / 2;
    ribbonGold.position.y = 6.7;
    scene.add(ribbonGold);

    const ribbonCrimson = new THREE.Mesh(
      new THREE.TorusGeometry(65.0, 0.3, 8, 64),
      new THREE.MeshStandardMaterial({ color: '#E11D48', emissive: '#E11D48', emissiveIntensity: 0.6 }),
    );
    ribbonCrimson.rotation.x = Math.PI / 2;
    ribbonCrimson.position.y = 15.6;
    scene.add(ribbonCrimson);

    const roof = new THREE.Mesh(
      new THREE.RingGeometry(57, 76, 48),
      new THREE.MeshStandardMaterial({ color: '#0d092b', roughness: 0.68, side: THREE.DoubleSide }),
    );
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 18.8;
    scene.add(roof);

    // 4 Floodlight towers
    const towerMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fef08a', emissiveIntensity: 2.3 });
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const pole = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 32, 8), towerMat);
      mast.position.y = 16;
      const head = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 0.8), lampMat);
      head.position.y = 32.2;
      head.lookAt(0, 0, 0);
      pole.add(mast, head);
      pole.position.set(Math.cos(ang) * 63, 0, Math.sin(ang) * 63);
      pole.lookAt(0, 0, 0);
      scene.add(pole);
    }

    // Dual Live Jumbotron Scoreboards (South & North stands so both Batter & Bowler cams see live scores!)
    const scoreboardCanvas = document.createElement('canvas');
    scoreboardCanvas.width = 512;
    scoreboardCanvas.height = 288;
    const scoreboardTex = new THREE.CanvasTexture(scoreboardCanvas);
    scoreboardTex.colorSpace = THREE.SRGBColorSpace;
    const buildJumbotron = (zPos: number, rotY: number) => {
      const g = new THREE.Group();
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(17.5, 10.0, 0.9),
        new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7, roughness: 0.28 }),
      );
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(16.2, 9.0),
        new THREE.MeshBasicMaterial({ map: scoreboardTex }),
      );
      screen.position.z = 0.5;
      g.add(frame, screen);
      g.position.set(0, 10.2, zPos);
      g.rotation.y = rotY;
      scene.add(g);
    };
    buildJumbotron(53.5, Math.PI);
    buildJumbotron(-53.5, 0);

    // North & South TV Sight-Screens (crisp contrast behind bowler's arm like real WCC arenas)
    const buildSightScreen = (zPos: number) => {
      const sg = new THREE.Group();
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(11.5, 4.4, 0.3),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.72 }),
      );
      board.position.y = 2.4;
      const border = new THREE.Mesh(
        new THREE.BoxGeometry(12.0, 0.25, 0.42),
        new THREE.MeshStandardMaterial({ color: '#110D35', roughness: 0.5 }),
      );
      border.position.y = 4.68;
      sg.add(board, border);
      sg.position.set(0, 0, zPos);
      scene.add(sg);
    };
    buildSightScreen(-50.5);
    buildSightScreen(50.5);

    // 460 Instanced SEATED HUMAN SPECTATORS (torso/shoulders + distinct skin-tone heads!)
    const bodyGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.72, 6);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.82 });
    const crowdBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, CROWD_COUNT);

    const headGeo = new THREE.SphereGeometry(0.165, 6, 5);
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    const crowdHeads = new THREE.InstancedMesh(headGeo, headMat, CROWD_COUNT);

    const shirtPalette = ['#F5D565', '#E11D48', '#3B82F6', '#DCF29B', '#F8FAFC', '#A78BFA', '#FB923C', '#2DD4BF'];
    const headPalette = ['#d29963', '#b97a45', '#965c32', '#e0b185', '#7c4a28'];
    const crowdData: Array<{ x: number; y: number; z: number; yaw: number; scale: number; phase: number }> = [];
    for (let i = 0; i < CROWD_COUNT; i++) {
      const tier = i % 2;
      const angle = (i / CROWD_COUNT) * Math.PI * 2 * (tier === 0 ? 1 : 1.35);
      const radius = (tier === 0 ? 58.6 : 66.2) + (Math.random() - 0.5) * 2.2;
      const y = (tier === 0 ? 2.4 : 9.3) + Math.random() * 2.7;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const yaw = Math.atan2(-x, -z);
      const scale = 0.88 + Math.random() * 0.24;
      crowdData.push({ x, y, z, yaw, scale, phase: Math.random() * Math.PI * 2 });

      _dummy.position.set(x, y, z);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(scale * 1.15, scale, scale * 0.75);
      _dummy.updateMatrix();
      crowdBodies.setMatrixAt(i, _dummy.matrix);
      _tmpColor.set(shirtPalette[i % shirtPalette.length]);
      crowdBodies.setColorAt(i, _tmpColor);

      _dummy.position.set(x, y + 0.54 * scale, z);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      crowdHeads.setMatrixAt(i, _dummy.matrix);
      _tmpColor.set(headPalette[i % headPalette.length]);
      crowdHeads.setColorAt(i, _tmpColor);
    }
    crowdBodies.instanceMatrix.needsUpdate = true;
    crowdHeads.instanceMatrix.needsUpdate = true;
    if (crowdBodies.instanceColor) crowdBodies.instanceColor.needsUpdate = true;
    if (crowdHeads.instanceColor) crowdHeads.instanceColor.needsUpdate = true;
    crowdBodies.computeBoundingSphere();
    crowdHeads.computeBoundingSphere();
    scene.add(crowdBodies, crowdHeads);

    // Stumps & flying bails at both ends
    const woodMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.45 });
    const bailMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35 });
    const buildWickets = (z: number) => {
      const g = new THREE.Group();
      const stumps: THREE.Mesh[] = [];
      for (const x of [-0.115, 0, 0.115]) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.72, 10), woodMat);
        s.position.set(x, 0.36, 0);
        s.castShadow = true;
        g.add(s);
        stumps.push(s);
      }
      const bailL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.125, 8), bailMat);
      bailL.rotation.z = Math.PI / 2;
      bailL.position.set(-0.06, 0.735, 0);
      const bailR = bailL.clone();
      bailR.position.x = 0.06;
      g.add(bailL, bailR);
      g.position.set(0, 0, z);
      scene.add(g);
      return { g, stumps, bailL, bailR };
    };
    const strikerWickets = buildWickets(10.05);
    buildWickets(-10.05);

    // Shared dynamic team materials + contact shadow texture
    const inn0 = getActiveInnings(matchRef.current);
    const batJersey = new THREE.MeshStandardMaterial({ color: inn0.battingTeam.color, roughness: 0.52 });
    const bowlJersey = new THREE.MeshStandardMaterial({ color: inn0.bowlingTeam.color, roughness: 0.52 });
    const whitePants = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.62 });
    const darkPants = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.68 });
    const skinMatA = new THREE.MeshStandardMaterial({ color: '#c68642', roughness: 0.66 });
    const skinMatB = new THREE.MeshStandardMaterial({ color: '#a56734', roughness: 0.68 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.45, roughness: 0.28 });
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 });

    sceneHandlesRef.current = { batJersey, bowlJersey, pitchMat, pitchTex, scoreboardCanvas, scoreboardTex };

    // Articulated Players: Batter, Non-Striker, Bowler, Keeper, Umpire + 9 Fielders = 11 Fielding XI!
    const batter = buildCricketerRig({
      jerseyMat: batJersey,
      pantsMat: whitePants,
      skinMat: skinMatA,
      helmetMat,
      shadowMat,
      withBat: true,
      withPads: true,
      jerseyNumber: 18,
      withBeard: true,
    });
    batter.root.position.set(-0.28, 0, 8.85);
    batter.root.rotation.y = Math.PI; // Faces bowler (-Z)
    scene.add(batter.root);

    const nonStriker = buildCricketerRig({
      jerseyMat: batJersey,
      pantsMat: whitePants,
      skinMat: skinMatB,
      helmetMat,
      shadowMat,
      withBat: true,
      withPads: true,
      jerseyNumber: 45,
    });
    nonStriker.root.position.set(1.25, 0, -8.8);
    scene.add(nonStriker.root);

    const bowler = buildCricketerRig({
      jerseyMat: bowlJersey,
      pantsMat: whitePants,
      skinMat: skinMatA,
      shadowMat,
      jerseyNumber: 93,
      withBeard: true,
    });
    bowler.root.position.set(-0.58, 0, -14.2);
    scene.add(bowler.root);

    const keeper = buildCricketerRig({
      jerseyMat: bowlJersey,
      pantsMat: whitePants,
      skinMat: skinMatB,
      helmetMat,
      shadowMat,
      withPads: true,
      withGloves: true,
      jerseyNumber: 7,
    });
    keeper.root.position.set(0, 0, 12.6);
    keeper.root.rotation.y = Math.PI;
    scene.add(keeper.root);

    const umpire = buildCricketerRig({
      jerseyMat: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 }),
      pantsMat: darkPants,
      skinMat: skinMatA,
      shadowMat,
      isUmpire: true,
      withSunglasses: true,
    });
    umpire.root.position.set(0, 0, -12.6);
    scene.add(umpire.root);

    const fielderNumbers = [11, 23, 33, 44, 52, 66, 77, 88, 99];
    const fielders: CricketerRig[] = FIELD_PRESETS[fieldPresetRef.current].map((fp, i) => {
      const f = buildCricketerRig({
        jerseyMat: bowlJersey,
        pantsMat: whitePants,
        skinMat: i % 2 === 0 ? skinMatA : skinMatB,
        shadowMat,
        jerseyNumber: fielderNumbers[i % fielderNumbers.length],
        withSunglasses: i % 3 === 0,
        withBeard: i % 2 === 1,
      });
      f.root.position.set(fp.x, 0, fp.z);
      f.root.lookAt(0, 0, 8.8);
      scene.add(f.root);
      return f;
    });

    // Stitched Cricket Ball + Ball Shadow + Live Trajectory Trail
    const ballTex = createCricketBallTexture();
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 20, 16),
      new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.28, metalness: 0.08 }),
    );
    ball.castShadow = true;
    scene.add(ball);

    const ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.45), shadowMat);
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = 0.036;
    scene.add(ballShadow);

    const trailPositions = new Float32Array(TRAIL_POINTS * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: '#F5D565', transparent: true, opacity: 0.92 }),
    );
    trailLine.frustumCulled = false;
    scene.add(trailLine);

    // High-contrast Interactive Bowling Landing Ring + Beacon + Curved Swing/Spin Preview!
    const targetRingGroup = new THREE.Group();
    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.54, 32),
      new THREE.MeshBasicMaterial({ color: '#110D35', side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    ringOuter.rotation.x = -Math.PI / 2;
    const ringMid = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.38, 32),
      new THREE.MeshBasicMaterial({ color: '#F5D565', side: THREE.DoubleSide, transparent: true, opacity: 1 }),
    );
    ringMid.rotation.x = -Math.PI / 2;
    ringMid.position.y = 0.01;
    const ringInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.2, 24),
      new THREE.MeshBasicMaterial({ color: '#E11D48', side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.015;
    targetRingGroup.add(ringOuter, ringMid, ringInner);
    targetRingGroup.position.set(pitchTargetRef.current.x, 0.06, pitchTargetRef.current.z);
    scene.add(targetRingGroup);

    const previewPositions = new Float32Array(PREVIEW_POINTS * 3);
    const previewGeo = new THREE.BufferGeometry();
    previewGeo.setAttribute('position', new THREE.BufferAttribute(previewPositions, 3));
    const previewLine = new THREE.Line(
      previewGeo,
      new THREE.LineDashedMaterial({ color: '#E11D48', dashSize: 0.5, gapSize: 0.22, transparent: true, opacity: 0.95 }),
    );
    previewLine.frustumCulled = false;
    scene.add(previewLine);

    // Batting Ground Aim Arrow (shows where your shot direction wheel points!)
    const aimArrowGroup = new THREE.Group();
    const aimShaft = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 7.5),
      new THREE.MeshBasicMaterial({ color: '#F5D565', side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
    );
    aimShaft.rotation.x = -Math.PI / 2;
    aimShaft.position.set(0, 0.05, -4.2);
    const aimHead = new THREE.Mesh(
      new THREE.ConeGeometry(0.65, 1.4, 4),
      new THREE.MeshBasicMaterial({ color: '#F5D565' }),
    );
    aimHead.rotation.x = -Math.PI / 2;
    aimHead.position.set(0, 0.08, -8.5);
    aimArrowGroup.add(aimShaft, aimHead);
    aimArrowGroup.position.set(0, 0, 8.85);
    scene.add(aimArrowGroup);

    // Interactive Raycasting on the 3D Pitch so user can CLICK/DRAG bowling marker directly!
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let draggingPitch = false;

    const pickPitchAtPointer = (ev: PointerEvent) => {
      if (userRoleRef.current !== 'bowl' || simRef.current.phase !== 'ready') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(pitchMesh, false);
      if (hits.length > 0) {
        const clamped = clampPitchTarget(hits[0].point.x, hits[0].point.z);
        pitchTargetRef.current = clamped;
        setPitchTarget(clamped);
      }
    };
    const onPointerDown = (ev: PointerEvent) => {
      if (userRoleRef.current === 'bowl' && simRef.current.phase === 'ready') {
        draggingPitch = true;
        pickPitchAtPointer(ev);
      }
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (draggingPitch) pickPitchAtPointer(ev);
    };
    const onPointerUp = () => { draggingPitch = false; };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    refreshStadiumVisuals('');

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const onResize = () => {
      if (!mount) return;
      const w = Math.max(320, mount.clientWidth);
      const h = Math.max(280, mount.clientHeight || 440);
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
        if (state === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 24);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function pushTrail(x: number, y: number, z: number) {
      for (let i = TRAIL_POINTS - 1; i > 0; i--) {
        trailPositions[i * 3] = trailPositions[(i - 1) * 3];
        trailPositions[i * 3 + 1] = trailPositions[(i - 1) * 3 + 1];
        trailPositions[i * 3 + 2] = trailPositions[(i - 1) * 3 + 2];
      }
      trailPositions[0] = x;
      trailPositions[1] = y;
      trailPositions[2] = z;
      trailGeo.attributes.position.needsUpdate = true;
    }

    function updatePreviewArc() {
      const sideX = bowlerSideRef.current === 'over' ? -0.58 : 0.62;
      const pt = pitchTargetRef.current;
      const meta = DELIVERY_META[deliveryTypeRef.current];
      const sw = swingRef.current;
      for (let i = 0; i < PREVIEW_POINTS; i++) {
        const u = i / (PREVIEW_POINTS - 1);
        let x: number;
        let y: number;
        let z: number;
        if (u < 0.72) {
          const k = u / 0.72;
          const curve = Math.sin(k * Math.PI) * sw * 0.48;
          x = THREE.MathUtils.lerp(sideX, pt.x, k) + curve;
          z = THREE.MathUtils.lerp(-9.8, pt.z, k);
          y = THREE.MathUtils.lerp(2.25, 0.08, k * k) + Math.sin(k * Math.PI) * meta.arcBoost * 0.45;
        } else {
          const k = (u - 0.72) / 0.28;
          x = pt.x + k * sw * (meta.isSpinner ? 0.95 : 0.42);
          z = THREE.MathUtils.lerp(pt.z, 9.6, k);
          y = 0.08 + Math.sin(k * Math.PI * 0.85) * (deliveryTypeRef.current === 'bouncer' ? 1.55 : 0.88);
        }
        previewPositions[i * 3] = x;
        previewPositions[i * 3 + 1] = Math.max(0.05, y);
        previewPositions[i * 3 + 2] = z;
      }
      previewGeo.attributes.position.needsUpdate = true;
      previewLine.computeLineDistances();
    }

    function resetWicketsVisual() {
      strikerWickets.stumps[0].rotation.set(0, 0, 0);
      strikerWickets.stumps[1].rotation.set(0, 0, 0);
      strikerWickets.stumps[2].rotation.set(0, 0, 0);
      strikerWickets.bailL.position.set(-0.06, 0.735, 0);
      strikerWickets.bailL.rotation.set(0, 0, Math.PI / 2);
      strikerWickets.bailR.position.set(0.06, 0.735, 0);
      strikerWickets.bailR.rotation.set(0, 0, Math.PI / 2);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const rawDt = Math.max(0.001, (nowMs - lastTimeMs) / 1000);
      const dt = isSoftwareGl ? Math.min(0.28, rawDt) : Math.min(0.06, rawDt);
      lastTimeMs = nowMs;
      elapsedTime += dt;

      const sim = simRef.current;
      const rs = replayStateRef.current;
      const presetCoords = FIELD_PRESETS[fieldPresetRef.current];

      // Seated crowd excitement bounce (throttled when idle to keep CPU usage light)
      const excited =
        (sim.phase === 'ball_in_play' || sim.phase === 'celebrate' || sim.phase === 'replay') &&
        (sim.runs >= 4 || sim.isWicket);
      if (excited || !isSoftwareGl) {
        for (let i = 0; i < CROWD_COUNT; i += 2) {
          const bp = crowdData[i];
          const jump = excited ? Math.abs(Math.sin(elapsedTime * 7.5 + bp.phase)) * 0.56 : Math.sin(elapsedTime * 1.4 + bp.phase) * 0.04;
          _dummy.position.set(bp.x, bp.y + jump, bp.z);
          _dummy.rotation.set(0, bp.yaw, 0);
          _dummy.scale.set(bp.scale * 1.15, bp.scale, bp.scale * 0.75);
          _dummy.updateMatrix();
          crowdBodies.setMatrixAt(i, _dummy.matrix);

          _dummy.position.set(bp.x, bp.y + jump + 0.54 * bp.scale, bp.z);
          _dummy.scale.setScalar(bp.scale);
          _dummy.updateMatrix();
          crowdHeads.setMatrixAt(i, _dummy.matrix);
        }
        crowdBodies.instanceMatrix.needsUpdate = true;
        crowdHeads.instanceMatrix.needsUpdate = true;
      }

      // Move fielders smoothly to active tactical preset (unless one is chasing!)
      for (let i = 0; i < fielders.length; i++) {
        const isChaser = (sim.phase === 'ball_in_play' || sim.phase === 'replay') && i === sim.chaserIdx;
        if (!isChaser) {
          fielders[i].root.position.x = THREE.MathUtils.damp(fielders[i].root.position.x, presetCoords[i].x, 4, dt);
          fielders[i].root.position.z = THREE.MathUtils.damp(fielders[i].root.position.z, presetCoords[i].z, 4, dt);
          fielders[i].root.lookAt(0, 0, 8.85);
          poseFielderReady(fielders[i], elapsedTime, i * 0.9);
        }
      }

      // Target marker & ground aim visuals
      const isBowlReady = userRoleRef.current === 'bowl' && sim.phase === 'ready';
      const isBatReady = userRoleRef.current === 'bat' && (sim.phase === 'ready' || sim.phase === 'runup');
      targetRingGroup.visible = isBowlReady || sim.phase === 'ball_to_bat';
      if (isBowlReady) {
        targetRingGroup.position.x = THREE.MathUtils.damp(targetRingGroup.position.x, pitchTargetRef.current.x, 14, dt);
        targetRingGroup.position.z = THREE.MathUtils.damp(targetRingGroup.position.z, pitchTargetRef.current.z, 14, dt);
        updatePreviewArc();
        previewLine.visible = true;
      } else {
        targetRingGroup.position.set(sim.pitchX, 0.055, sim.pitchZ);
        previewLine.visible = false;
      }

      aimArrowGroup.visible = isBatReady;
      if (isBatReady) {
        // shotAngleDeg 0 = straight down ground (-Z), +90 = leg (+X), -90 = off (-X)
        aimArrowGroup.rotation.y = (-shotAngleRef.current * Math.PI) / 180;
      }

      let activeCameraPhase: 'ready' | 'runup' | 'ball_to_bat' | 'ball_in_play' | 'celebrate' = 'ready';

      // --- STATE MACHINE ---
      if (sim.phase === 'replay' && rs.active && replayFramesRef.current.length > 0) {
        if (rs.playing) {
          rs.time += dt * rs.speed;
          if (rs.time >= rs.duration) {
            rs.time = 0; // loop smoothly for analysis
          }
        }
        onReplayTimeRef.current(rs.time, rs.duration, true);

        // Find matching recorded frame
        const frames = replayFramesRef.current;
        let f = frames[0];
        for (let i = 0; i < frames.length; i++) {
          if (frames[i].t >= rs.time) {
            f = frames[i];
            break;
          }
          f = frames[i];
        }
        activeCameraPhase = f.phase;
        ball.visible = f.ballVisible;
        ball.position.set(f.ballPos[0], f.ballPos[1], f.ballPos[2]);
        ball.rotation.x += dt * 14 * rs.speed;
        ballShadow.position.set(f.ballPos[0], 0.036, f.ballPos[2]);

        bowler.root.position.set(f.bowlerX, 0, f.bowlerZ);
        if (f.phase === 'runup' && f.bowlerActionPhase < 0.05) {
          poseSprint(bowler, f.bowlerRunPhase, 1);
        } else if (f.phase === 'runup' || f.phase === 'ball_to_bat') {
          poseBowlerAction(bowler, f.bowlerActionPhase, DELIVERY_META[sim.deliveryType].isSpinner);
        } else {
          poseFielderReady(bowler, elapsedTime, 0);
        }

        batter.root.position.set(f.batterX, 0, f.batterZ);
        nonStriker.root.position.set(1.25, 0, f.nonStrikerZ);
        if (f.batterRunning) {
          poseSprint(batter, f.runPhase, 1);
          poseSprint(nonStriker, f.runPhase + 0.7, 1);
        } else if (f.batterSwingPhase > 0) {
          poseBatterSwing(batter, f.batterSwingPhase, f.batterShotAngle, f.batterLoft, f.batterFootwork);
          poseIdleBatter(nonStriker, elapsedTime);
        } else {
          poseIdleBatter(batter, elapsedTime);
          poseIdleBatter(nonStriker, elapsedTime);
        }

        keeper.root.position.x = f.keeperX;
        poseKeeperCrouch(keeper, elapsedTime, f.keeperDive);
        poseUmpire(umpire, f.umpireSignal, elapsedTime);

        strikerWickets.bailL.position.set(f.bailLPos[0], f.bailLPos[1], f.bailLPos[2]);
        strikerWickets.bailL.rotation.set(f.bailLRot[0], f.bailLRot[1], f.bailLRot[2]);
        strikerWickets.bailR.position.set(f.bailRPos[0], f.bailRPos[1], f.bailRPos[2]);
        strikerWickets.bailR.rotation.set(f.bailRRot[0], f.bailRRot[1], f.bailRRot[2]);
        strikerWickets.stumps[1].rotation.x = f.stumpTilt;

        const ch = fielders[f.chaserIdx];
        if (ch) {
          ch.root.position.set(f.chaserPos[0], 0, f.chaserPos[2]);
          ch.root.lookAt(f.ballPos[0], 0, f.ballPos[2]);
          poseSprint(ch, f.runPhase, f.phase === 'ball_in_play' ? 1 : 0.2);
        }
        trailLine.visible = true;
        pushTrail(f.ballPos[0], f.ballPos[1], f.ballPos[2]);
      } else if (sim.phase === 'ready') {
        activeCameraPhase = 'ready';
        trailLine.visible = false;
        resetWicketsVisual();
        const sideX = bowlerSideRef.current === 'over' ? -0.58 : 0.62;
        bowler.root.position.x = THREE.MathUtils.damp(bowler.root.position.x, sideX, 6, dt);
        bowler.root.position.z = THREE.MathUtils.damp(bowler.root.position.z, -14.8, 6, dt);
        poseFielderReady(bowler, elapsedTime, 0);

        batter.root.position.set(-0.28, 0, 8.85);
        batter.root.rotation.y = Math.PI;
        poseIdleBatter(batter, elapsedTime);
        nonStriker.root.position.set(1.25, 0, -8.8);
        nonStriker.root.rotation.y = 0;
        poseIdleBatter(nonStriker, elapsedTime + 1);
        keeper.root.position.x = THREE.MathUtils.damp(keeper.root.position.x, 0, 6, dt);
        poseKeeperCrouch(keeper, elapsedTime, 0);
        poseUmpire(umpire, 'none', elapsedTime);

        ball.position.set(bowler.root.position.x + 0.3, 1.35 + Math.sin(elapsedTime * 2) * 0.04, bowler.root.position.z + 0.25);
        ballShadow.position.set(ball.position.x, 0.036, ball.position.z);
      } else {
        // Active Delivery Phases: runup -> ball_to_bat -> ball_in_play -> celebrate
        sim.deliveryElapsed += dt;
        sim.phaseElapsed += dt;
        const meta = DELIVERY_META[sim.deliveryType];
        const sideX = sim.bowlerSide === 'over' ? -0.58 : 0.62;

        if (sim.phase === 'runup') {
          activeCameraPhase = 'runup';
          resetWicketsVisual();
          const runDur = meta.isSpinner ? 0.68 : 0.92;
          const k = Math.min(1, sim.phaseElapsed / runDur);
          const bz = THREE.MathUtils.lerp(-16.2, -9.8, k);
          bowler.root.position.set(sideX, 0, bz);
          if (k < 0.56) {
            poseSprint(bowler, sim.phaseElapsed * 15, 1);
            ball.position.set(sideX + 0.28, 1.28, bz + 0.22);
          } else {
            const ak = (k - 0.56) / 0.44;
            poseBowlerAction(bowler, Math.min(0.66, ak * 0.66), meta.isSpinner);
            ball.position.set(sideX + 0.26, THREE.MathUtils.lerp(1.4, 2.32, Math.sin(ak * Math.PI * 0.6)), bz + 0.28);
          }
          ballShadow.position.set(ball.position.x, 0.036, ball.position.z);
          poseIdleBatter(batter, elapsedTime);
          poseIdleBatter(nonStriker, elapsedTime);
          poseKeeperCrouch(keeper, elapsedTime, 0);
          poseUmpire(umpire, 'none', elapsedTime);
          trailLine.visible = false;

          if (k >= 1) {
            sim.phase = 'ball_to_bat';
            sim.phaseElapsed = 0;
            sim.bowlerReleasePos.set(sideX + 0.22, 2.28, -9.6);
            audioRef.current.play('bowler_release');
            onPhaseSyncRef.current('ball_to_bat');
          }
        } else if (sim.phase === 'ball_to_bat') {
          activeCameraPhase = 'ball_to_bat';
          const flightDur = (meta.isSpinner ? 0.85 : 0.58) / DIFFICULTY_META[matchRef.current.difficulty].ballSpeedScale;
          const k = Math.min(1, sim.phaseElapsed / flightDur);

          // Bowler follow-through
          bowler.root.position.set(sideX, 0, THREE.MathUtils.lerp(-9.8, -7.8, k));
          poseBowlerAction(bowler, 0.66 + k * 0.34, meta.isSpinner);

          // Curved flight: release -> pitch bounce -> batter crease!
          let bx: number;
          let by: number;
          let bz: number;
          if (k < 0.68) {
            const u = k / 0.68;
            const curve = Math.sin(u * Math.PI) * sim.swingAmount * 0.45;
            bx = THREE.MathUtils.lerp(sim.bowlerReleasePos.x, sim.pitchX, u) + curve;
            bz = THREE.MathUtils.lerp(sim.bowlerReleasePos.z, sim.pitchZ, u);
            by = THREE.MathUtils.lerp(sim.bowlerReleasePos.y, 0.09, u * u) + Math.sin(u * Math.PI) * meta.arcBoost * 0.42;
          } else {
            if (!sim.bounceSoundPlayed) {
              sim.bounceSoundPlayed = true;
              audioRef.current.play('bounce');
            }
            const u = (k - 0.68) / 0.32;
            const dev = sim.swingAmount * (meta.isSpinner ? 0.88 : 0.38);
            bx = sim.pitchX + u * dev;
            bz = THREE.MathUtils.lerp(sim.pitchZ, 8.95, u);
            by = 0.09 + Math.sin(u * Math.PI * 0.8) * (sim.deliveryType === 'bouncer' ? 1.5 : 0.82);
          }
          ball.position.set(bx, Math.max(0.08, by), bz);
          ball.rotation.x += dt * 26;
          ballShadow.position.set(bx, 0.036, bz);
          pushTrail(bx, ball.position.y, bz);
          trailLine.visible = true;

          // Batter anticipates and begins backlift
          if (sim.shotChosen && k > 0.52) {
            poseBatterSwing(batter, (k - 0.52) * 0.72, sim.shotAngleDeg, sim.runs === 6 || sim.shotIntent === 'loft', sim.footwork);
          } else {
            poseIdleBatter(batter, elapsedTime);
          }
          keeper.root.position.x = THREE.MathUtils.damp(keeper.root.position.x, bx * 0.55, 8, dt);
          poseKeeperCrouch(keeper, elapsedTime, bx * 0.15);

          if (k >= 1) {
            sim.phase = 'ball_in_play';
            sim.phaseElapsed = 0;
            if (!sim.batSoundPlayed && !sim.isExtra) {
              sim.batSoundPlayed = true;
              if (sim.isWicket && sim.dismissalText.startsWith('b ')) {
                sim.wicketSoundPlayed = true;
                audioRef.current.play('wicket');
              } else if (sim.runs >= 4) {
                audioRef.current.play('bat_sweet');
              } else if (sim.runs > 0) {
                audioRef.current.play('bat_edge');
              }
            }
            if (sim.runs === 6) audioRef.current.play('six');
            else if (sim.runs === 4) audioRef.current.play('four');
            else if (sim.isWicket && !sim.wicketSoundPlayed) {
              sim.wicketSoundPlayed = true;
              audioRef.current.play('wicket');
            }
            onPhaseSyncRef.current('ball_in_play');
          }
        } else if (sim.phase === 'ball_in_play') {
          activeCameraPhase = 'ball_in_play';
          const playDur = sim.runs >= 4 ? 1.65 : sim.isWicket ? 1.35 : 1.25;
          const k = Math.min(1, sim.phaseElapsed / playDur);

          // Ball post-contact arc!
          _tmpVec.set(0, 0.92, 8.95);
          ball.position.lerpVectors(_tmpVec, sim.ballTargetPos, k);
          if (sim.runs === 6) {
            ball.position.y += Math.sin(k * Math.PI) * sim.ballPeakHeight;
          } else if (sim.runs === 4) {
            const bounce = Math.abs(Math.sin(k * Math.PI * 2.2)) * (1 - k) * sim.ballPeakHeight;
            ball.position.y = Math.max(0.11, bounce);
          } else if (sim.isWicket && sim.dismissalText.startsWith('b ')) {
            ball.position.set(k * 1.4, Math.max(0.1, 0.8 - k * 0.7), 10.05 + k * 2.6);
          } else {
            ball.position.y += Math.sin(k * Math.PI) * sim.ballPeakHeight;
          }
          ball.rotation.x += dt * 18;
          ballShadow.position.set(ball.position.x, 0.036, ball.position.z);
          pushTrail(ball.position.x, ball.position.y, ball.position.z);
          trailLine.visible = true;

          // Flying bails & knocked middle stump!
          if (sim.isWicket && (sim.dismissalText.startsWith('b ') || sim.dismissalText.startsWith('lbw'))) {
            strikerWickets.bailL.position.set(-0.06 - k * 1.8, 0.74 + Math.sin(k * Math.PI) * 1.9, k * 2.8);
            strikerWickets.bailL.rotation.z += dt * 14;
            strikerWickets.bailR.position.set(0.06 + k * 1.4, 0.74 + Math.sin(k * Math.PI) * 1.5, k * 2.2);
            strikerWickets.bailR.rotation.x += dt * 12;
            strikerWickets.stumps[1].rotation.x = Math.min(0.65, k * 1.2);
          }

          // Batter follows through -> sprints between wickets on 1s/2s/3s!
          const shouldRun = !sim.isWicket && sim.runs >= 1 && sim.runs <= 3;
          if (shouldRun && k > 0.25) {
            const rk = (k - 0.25) / 0.75;
            const bPos = sim.runs === 2 ? Math.sin(rk * Math.PI) * -16.5 : -rk * 16.5;
            batter.root.position.set(-0.28, 0, 8.85 + bPos);
            nonStriker.root.position.set(1.25, 0, -8.8 - bPos);
            poseSprint(batter, sim.phaseElapsed * 13, 1);
            poseSprint(nonStriker, sim.phaseElapsed * 13 + 0.8, 1);
          } else {
            poseBatterSwing(batter, Math.min(1, 0.35 + k * 0.72), sim.shotAngleDeg, sim.runs === 6 || sim.shotIntent === 'loft', sim.footwork);
          }

          // Nearest fielder chases ball!
          const ch = fielders[sim.chaserIdx];
          if (ch && !sim.isExtra) {
            _tmpVec2.set(ball.position.x, 0, ball.position.z);
            ch.root.position.lerpVectors(sim.chaserStartPos, _tmpVec2, Math.min(0.88, k * 1.05));
            ch.root.lookAt(ball.position.x, 0, ball.position.z);
            poseSprint(ch, sim.phaseElapsed * 12.5, 1);
          }

          poseUmpire(umpire, sim.umpireSignal, elapsedTime);

          if (k >= 1) {
            sim.phase = 'celebrate';
            sim.phaseElapsed = 0;
            if (!sim.resolved) {
              sim.resolved = true;
              onBallCompleteRef.current(sim);
            }
          }
        } else if (sim.phase === 'celebrate') {
          activeCameraPhase = 'celebrate';
          poseUmpire(umpire, sim.umpireSignal, elapsedTime);
          if (sim.phaseElapsed > 0.35) {
            sim.phase = 'ready';
            onPhaseSyncRef.current('ready');
          }
        }

        // Record replay frame (up to ~140 frames per delivery!)
        if (replayFramesRef.current.length < 180) {
          const ch = fielders[sim.chaserIdx];
          replayFramesRef.current.push({
            t: sim.deliveryElapsed,
            phase: activeCameraPhase === 'ready' ? 'runup' : activeCameraPhase,
            ballPos: [ball.position.x, ball.position.y, ball.position.z],
            ballVisible: ball.visible,
            bowlerZ: bowler.root.position.z,
            bowlerX: bowler.root.position.x,
            bowlerRunPhase: sim.phaseElapsed * 15,
            bowlerActionPhase: sim.phase === 'ball_to_bat' ? 0.66 + Math.min(0.34, sim.phaseElapsed * 0.5) : sim.phase === 'runup' ? Math.max(0, Math.min(0.66, (sim.phaseElapsed - 0.38) * 1.2)) : 0,
            batterZ: batter.root.position.z,
            batterX: batter.root.position.x,
            nonStrikerZ: nonStriker.root.position.z,
            batterSwingPhase: sim.phase === 'ball_in_play' ? Math.min(1, 0.35 + sim.phaseElapsed * 0.7) : sim.shotChosen && sim.phase === 'ball_to_bat' ? 0.25 : 0,
            batterShotAngle: sim.shotAngleDeg,
            batterLoft: sim.runs === 6 || sim.shotIntent === 'loft',
            batterFootwork: sim.footwork,
            batterRunning: sim.phase === 'ball_in_play' && !sim.isWicket && sim.runs >= 1 && sim.runs <= 3 && sim.phaseElapsed > 0.25,
            runPhase: sim.phaseElapsed * 13,
            bailLPos: [strikerWickets.bailL.position.x, strikerWickets.bailL.position.y, strikerWickets.bailL.position.z],
            bailLRot: [strikerWickets.bailL.rotation.x, strikerWickets.bailL.rotation.y, strikerWickets.bailL.rotation.z],
            bailRPos: [strikerWickets.bailR.position.x, strikerWickets.bailR.position.y, strikerWickets.bailR.position.z],
            bailRRot: [strikerWickets.bailR.rotation.x, strikerWickets.bailR.rotation.y, strikerWickets.bailR.rotation.z],
            stumpTilt: strikerWickets.stumps[1].rotation.x,
            umpireSignal: sim.umpireSignal,
            chaserIdx: sim.chaserIdx,
            chaserPos: ch ? [ch.root.position.x, 0, ch.root.position.z] : [0, 0, 0],
            keeperX: keeper.root.position.x,
            keeperDive: ball.position.x * 0.14,
          });
        }
      }

      // --- MULTI-ANGLE BROADCAST CAMERA DIRECTOR (Dynamic TV cuts in Auto mode!) ---
      let chosenCam: Exclude<CameraAngle, 'auto'> = cameraAngleRef.current === 'auto' ? 'broadcast' : cameraAngleRef.current;
      if (cameraAngleRef.current === 'auto') {
        if (sim.phase === 'replay') {
          if (activeCameraPhase === 'runup') chosenCam = 'bowler';
          else if (activeCameraPhase === 'ball_to_bat') chosenCam = 'side';
          else if (activeCameraPhase === 'ball_in_play') chosenCam = sim.isWicket ? 'batter' : 'ballcam';
          else chosenCam = 'broadcast';
        } else if (sim.phase === 'ball_in_play') {
          chosenCam = sim.isWicket ? 'side' : sim.runs >= 4 ? 'ballcam' : 'broadcast';
        } else if (userRoleRef.current === 'bowl') {
          if (sim.phase === 'ball_to_bat') chosenCam = 'side';
          else chosenCam = 'bowler';
        } else {
          if (sim.phase === 'runup') chosenCam = 'bowler';
          else chosenCam = 'batter';
        }
      }

      if (chosenCam === 'bowler') {
        _tmpCam.set(0.85, 4.15, -21.8);
        _tmpLook.set(0, 1.1, 6.2);
      } else if (chosenCam === 'batter') {
        _tmpCam.set(0.35, 2.75, 15.6);
        _tmpLook.set(0, 1.15, -6.5);
      } else if (chosenCam === 'side') {
        _tmpCam.set(14.5, 3.3, 6.8);
        _tmpLook.set(0, 1.0, 6.0);
      } else if (chosenCam === 'ballcam') {
        _tmpCam.set(ball.position.x * 0.55 + 4.5, Math.max(4.2, ball.position.y + 3.6), ball.position.z - 16.5);
        _tmpLook.copy(ball.position);
      } else if (chosenCam === 'aerial') {
        _tmpCam.set(0, 52, -30);
        _tmpLook.set(0, 0, 2);
      } else {
        // Classic elevated broadcast behind bowler
        _tmpCam.set(0, 11.2, -28.5);
        _tmpLook.set(0, 1.6, 5.5);
      }

      if (cameraSnapRef.current) {
        camera.position.copy(_tmpCam);
        _tmpCurLook.copy(_tmpLook);
        cameraSnapRef.current = false;
      } else {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _tmpCam.x, 7.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _tmpCam.y, 7.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _tmpCam.z, 7.5, dt);
        _tmpCurLook.x = THREE.MathUtils.damp(_tmpCurLook.x, _tmpLook.x, 8.5, dt);
        _tmpCurLook.y = THREE.MathUtils.damp(_tmpCurLook.y, _tmpLook.y, 8.5, dt);
        _tmpCurLook.z = THREE.MathUtils.damp(_tmpCurLook.z, _tmpLook.z, 8.5, dt);
      }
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
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      outfieldTex.dispose();
      ballTex.dispose();
      bannerTex.dispose();
      shadowTex.dispose();
      scoreboardTex.dispose();
      sceneHandlesRef.current?.pitchTex.dispose();
      envRT?.dispose();
      renderer.dispose();
      sceneHandlesRef.current = null;
    };
  }, [refreshStadiumVisuals]);

  const targetDesc = describePitchTarget(pitchTarget.x, pitchTarget.z);
  const ballsLeft = Math.max(0, matchState.oversLimit * 6 - activeInnings.legalBalls);
  const runsNeeded = matchState.target !== null ? Math.max(0, matchState.target - activeInnings.runs) : 0;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-2.5 space-y-2.5">
      {/* Header & Arena Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="font-poster text-xl sm:text-3xl text-[#19144A] dark:text-[#FFFDF5] tracking-wide flex items-center gap-2">
            <Gamepad2 className="w-6 h-6 text-[#E11D48] dark:text-[#F5D565]" />
            WCC-Style 3D Cricket Arena
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-[#DDD6FE]/75">
            Play real Toss, full 11-player teams, pitch-target bowling, 360° shot batting, multi-angle cameras &amp; slow-mo replay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'play', label: 'Play Arena', Icon: Gamepad2 },
              { id: 'scorecard', label: 'Scorecard', Icon: ListChecks },
              { id: 'leagues', label: 'Teams & Leagues', Icon: Shield },
              { id: 'records', label: `Records (${sessions.length})`, Icon: Trophy },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setArenaTab(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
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

      {/* Sub-Tabs */}
      {arenaTab === 'scorecard' && <MatchScorecardPanel matchState={matchState} />}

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
            launchMatchWithRole({
              role: 'bat',
              leagueId,
              tossSummary: 'League match ready! Tap Toss to call Heads/Tails.',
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
          <div className="px-4 py-3 border-b border-[#312A75] flex items-center justify-between">
            <h2 className="font-poster text-xl text-[#FFFDF5]">Saved 3D Match History</h2>
            <span className="font-mono text-[10px] text-[#DCF29B] uppercase">PostgreSQL Sync</span>
          </div>
          {sessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#DDD6FE]/75">
              Complete a 2-innings match to save your scorecard result and update league points.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#110D35] text-[#DDD6FE]/70 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="py-2 px-3">League</th>
                    <th className="py-2 px-3">Match</th>
                    <th className="py-2 px-3">Score</th>
                    <th className="py-2 px-3">4s/6s</th>
                    <th className="py-2 px-3">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2B2468]">
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 px-3 font-mono text-[#F5D565] text-[10px] uppercase">{s.leagueId}</td>
                      <td className="py-2 px-3 font-bold text-[#FFFDF5]">{s.battingTeam} vs {s.bowlingTeam}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[#FFFDF5]">{s.runs}/{s.wickets} ({formatOvers(s.ballsFaced)})</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[#DDD6FE]">{s.fours}/{s.sixes}</td>
                      <td className={`py-2 px-3 font-semibold ${s.won ? 'text-emerald-300' : 'text-rose-300'}`}>{s.resultSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PLAY ARENA */}
      <div className={arenaTab === 'play' ? 'space-y-3' : 'hidden'}>
        {/* Match Setup / Toss Bar (single clean row on desktop) */}
        <div className="rounded-2xl bg-[#161242] border border-[#312A75] p-2 flex flex-wrap lg:flex-nowrap items-center gap-1.5 text-xs">
          <select
            aria-label="League"
            value={selectedLeagueId}
            onChange={(e) => setSelectedLeagueId(e.target.value)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] font-semibold min-w-0 max-w-[140px]"
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>{l.shortName} · {l.name}</option>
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
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] font-semibold min-w-0 max-w-[122px]"
          >
            {teamOptions.map((t) => (
              <option key={t.key} value={t.key}>{t.short} — {t.name}</option>
            ))}
          </select>

          <span className="font-mono text-[#F5D565] font-bold shrink-0">vs</span>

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
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-2 text-[#FFFDF5] font-semibold min-w-0 max-w-[122px]"
          >
            {teamOptions.map((t) => (
              <option key={t.key} value={t.key}>{t.short} — {t.name}</option>
            ))}
          </select>

          <select
            aria-label="Overs"
            value={oversLimit}
            onChange={(e) => setOversLimit(Number(e.target.value))}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-1.5 text-[#FFFDF5] font-mono shrink-0"
          >
            {[1, 2, 5, 10, 20].map((o) => <option key={o} value={o}>{o} Ov</option>)}
          </select>

          <select
            aria-label="Pitch Type"
            value={pitchType}
            onChange={(e) => setPitchType(e.target.value as PitchType)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-1.5 text-[#FFFDF5] min-w-0 max-w-[128px]"
          >
            {(Object.keys(PITCH_META) as PitchType[]).map((pt) => (
              <option key={pt} value={pt}>{PITCH_META[pt].label}</option>
            ))}
          </select>

          <select
            aria-label="Difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className="h-9 rounded-lg bg-[#110D35] border border-[#312A75] px-1.5 text-[#FFFDF5] shrink-0"
          >
            {(Object.keys(DIFFICULTY_META) as Difficulty[]).map((d) => (
              <option key={d} value={d}>{DIFFICULTY_META[d].label}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowTossModal(true)}
            className="h-9 px-2.5 rounded-lg bg-[#2A226E] hover:bg-[#3B3194] border border-[#F5D565]/60 text-[#F5D565] font-bold flex items-center gap-1 cursor-pointer ml-auto shrink-0 whitespace-nowrap"
          >
            <Coins className="w-3.5 h-3.5" />
            Toss
          </button>
          <button
            type="button"
            onClick={() => {
              cameraSnapRef.current = true;
              launchMatchWithRole({
                role: 'bat',
                tossSummary: 'Quick start: Batting first!',
              });
            }}
            className="h-9 px-2.5 rounded-lg mi-btn-gold font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Swords className="w-3.5 h-3.5" /> Bat
          </button>
          <button
            type="button"
            onClick={() => {
              cameraSnapRef.current = true;
              launchMatchWithRole({
                role: 'bowl',
                tossSummary: 'Quick start: Bowling first!',
              });
            }}
            className="h-9 px-2.5 rounded-lg mi-btn-crimson font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Shield className="w-3.5 h-3.5" /> Bowl
          </button>
        </div>

        {/* 3D STADIUM VIEWPORT */}
        <div className="rounded-2xl overflow-hidden border border-[#312A75] bg-[#0E0A2E]">
          {/* Attached Broadcast Top Score Strip */}
          <div className="bg-[#110D35] border-b border-[#312A75] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-[#FFFDF5]">
              <div>
                <div className="font-mono text-[10px] text-[#F5D565] uppercase tracking-wider flex items-center gap-1.5">
                  <span>{activeInnings.battingTeam.short}</span>
                  <span>vs</span>
                  <span>{activeInnings.bowlingTeam.short}</span>
                  <span className="text-[#DCF29B] font-bold">
                    · {userRole === 'bowl' ? 'YOU BOWL · AI BATS' : 'YOU BAT · AI BOWLS'}
                  </span>
                  {activeInnings.freeHit && <span className="text-[#E11D48] font-bold">· FREE HIT</span>}
                </div>
                <div className="font-poster text-xl sm:text-2xl leading-none tracking-wide tabular-nums mt-0.5">
                  {activeInnings.runs}/{activeInnings.wickets}{' '}
                  <span className="font-mono text-xs text-[#DDD6FE]">
                    ({formatOvers(activeInnings.legalBalls)}/{matchState.oversLimit})
                  </span>
                </div>
              </div>
              <div className="border-l border-[#312A75] pl-3 font-mono text-[10px] sm:text-[11px] leading-snug">
                {matchState.stage === 'completed' ? (
                  <div className="text-[#F5D565] font-bold">{matchState.resultSummary}</div>
                ) : matchState.target !== null && matchState.currentInnings === 2 ? (
                  <>
                    <div className="text-[#DCF29B] font-bold">TGT {matchState.target}</div>
                    <div className="text-[#DDD6FE]">
                      Need {runsNeeded} run{runsNeeded === 1 ? '' : 's'} off {ballsLeft}b
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-[#DCF29B] font-bold truncate max-w-[160px]">{strikerName}*</div>
                    <div className="text-[#DDD6FE] truncate max-w-[160px]">Bowl: {bowlerName}</div>
                  </>
                )}
              </div>
            </div>

            {/* Camera Angle & Replay Quick Buttons */}
            <div className="flex flex-wrap items-center gap-1">
              {(['auto', 'broadcast', 'bowler', 'batter', 'side', 'ballcam', 'aerial'] as CameraAngle[]).map((cam) => (
                <button
                  key={cam}
                  type="button"
                  onClick={() => {
                    cameraAngleRef.current = cam;
                    if (cam !== 'ballcam') cameraSnapRef.current = true;
                    setCameraAngle(cam);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer ${
                    cameraAngle === cam
                      ? 'bg-[#F5D565] text-[#110D35]'
                      : 'bg-[#19144A] text-[#DDD6FE] border border-[#312A75] hover:border-[#F5D565]/60'
                  }`}
                >
                  <Camera className="w-3 h-3 hidden md:inline" />
                  {cam === 'auto' ? 'Auto' : cam}
                </button>
              ))}
              <button
                type="button"
                disabled={!replayAvailable || deliveryPhase === 'runup' || deliveryPhase === 'ball_to_bat'}
                onClick={() => (deliveryPhase === 'replay' ? exitReplay() : startReplay())}
                className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase bg-[#E11D48] text-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <Film className="w-3 h-3" />
                {deliveryPhase === 'replay' ? 'Exit' : 'Replay'}
              </button>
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
            <div ref={canvasMountRef} className="w-full h-[290px] sm:h-[325px] lg:h-[340px]" />

            {/* Subtle top-left helper cue */}
            {deliveryPhase === 'ready' && matchState.stage === 'playing' && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#110D35]/85 border border-[#312A75] text-[10px] font-mono text-[#DCF29B] pointer-events-none">
                {userRole === 'bowl'
                  ? `Click / drag on 3D pitch to aim (${targetDesc.lengthLabel} · ${targetDesc.lineLabel})`
                  : `Aim with Shot Wheel · Press Shot or Space when ball arrives`}
              </div>
            )}

            {deliveryPhase === 'replay' && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#E11D48] text-white text-[10px] font-poster tracking-wider pointer-events-none">
                SLOW-MO REPLAY · {replaySpeed}x
              </div>
            )}

            {/* Event Banner */}
            {callout && deliveryPhase !== 'replay' && (
              <div
                className={`absolute bottom-11 left-1/2 -translate-x-1/2 px-5 py-2 rounded-xl border text-center pointer-events-none ${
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

            <button
              type="button"
              onClick={() => setHudCollapsed((v) => !v)}
              className="absolute bottom-2.5 right-3 px-2.5 py-1 rounded-lg bg-[#110D35]/90 border border-[#312A75] text-[10px] font-bold text-[#F5D565] flex items-center gap-1 cursor-pointer"
            >
              {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {hudCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
            </button>
          </div>
        </div>

        {/* Replay Scrubber Bar */}
        {deliveryPhase === 'replay' && (
          <ReplayControlBar
            progress={replayProgress}
            duration={replayDuration}
            playing={replayPlaying}
            speed={replaySpeed}
            cameraAngle={cameraAngle}
            onTogglePlay={() => setReplayPlaying((v) => !v)}
            onScrub={(sec) => {
              replayStateRef.current.time = sec;
              setReplayProgress(sec);
            }}
            onChangeSpeed={setReplaySpeed}
            onChangeCamera={setCameraAngle}
            onRestart={() => {
              replayStateRef.current.time = 0;
              setReplayProgress(0);
              setReplayPlaying(true);
            }}
            onExit={exitReplay}
          />
        )}

        {/* Controls Dock */}
        {!hudCollapsed && deliveryPhase !== 'replay' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <div className="lg:col-span-8 rounded-2xl bg-[#161242] border border-[#312A75] p-3 space-y-2.5">
              {/* Innings Break Banner */}
              {matchState.stage === 'innings_break' && (
                <div className="rounded-xl bg-[#241C68] border border-[#F5D565] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-poster text-2xl text-[#F5D565]">Innings Break!</div>
                    <div className="text-xs text-[#DDD6FE]">
                      {matchState.innings1.battingTeam.short} scored {matchState.innings1.runs}/{matchState.innings1.wickets}. Target is{' '}
                      <strong className="text-[#DCF29B]">{matchState.target}</strong>. Next you will{' '}
                      <strong>{userRole === 'bat' ? 'BOWL' : 'BAT'}</strong>!
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = startSecondInnings(matchState);
                      matchRef.current = next;
                      userRoleRef.current = getUserCurrentRole(next);
                      cameraSnapRef.current = true;
                      setMatchState(next);
                      setCallout(null);
                    }}
                    className="mi-btn-gold px-5 py-2.5 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    Start 2nd Innings →
                  </button>
                </div>
              )}

              {/* Match Complete Banner */}
              {matchState.stage === 'completed' && (
                <div className="rounded-xl bg-[#241C68] border border-[#F5D565] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-poster text-2xl text-[#F5D565]">{matchState.resultSummary}</div>
                    <div className="text-xs text-[#DDD6FE]">
                      {matchState.innings1.battingTeam.short}: {matchState.innings1.runs}/{matchState.innings1.wickets} ·{' '}
                      {matchState.innings2?.battingTeam.short}: {matchState.innings2?.runs}/{matchState.innings2?.wickets}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setArenaTab('scorecard')}
                      className="px-3.5 py-2 rounded-lg bg-[#110D35] border border-[#312A75] text-xs font-bold text-[#DCF29B] cursor-pointer"
                    >
                      Full Scorecard
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTossModal(true)}
                      className="mi-btn-gold px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> New Match
                    </button>
                  </div>
                </div>
              )}

              {/* Bowler Selection between overs */}
              {matchState.stage === 'playing' && matchState.needsBowlerSelection && (
                <div className="rounded-xl bg-[#241C68] border border-[#F5D565] p-3.5 space-y-2">
                  <div className="font-poster text-lg text-[#F5D565]">Over Complete — Choose Next Bowler</div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeInnings.bowlerCard.map((bw, idx) => (
                      <button
                        key={`${bw.name}-${idx}`}
                        type="button"
                        disabled={idx === activeInnings.lastBowlerIdx}
                        onClick={() => {
                          const updatedInn = { ...activeInnings, bowlerIdx: idx };
                          const next: MatchState3D = {
                            ...matchState,
                            needsBowlerSelection: false,
                            innings1: matchState.currentInnings === 1 ? updatedInn : matchState.innings1,
                            innings2: matchState.currentInnings === 2 ? updatedInn : matchState.innings2,
                          };
                          matchRef.current = next;
                          setMatchState(next);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#110D35] hover:bg-[#F5D565] hover:text-[#110D35] border border-[#312A75] text-xs font-bold text-[#FFFDF5] disabled:opacity-35 cursor-pointer"
                      >
                        {bw.name} ({formatOvers(bw.legalBalls)}ov · {bw.wickets}w)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Next Batter Selection after wicket */}
              {matchState.stage === 'playing' && matchState.needsBatterSelection && (
                <div className="rounded-xl bg-[#241C68] border border-[#E11D48] p-3.5 space-y-2">
                  <div className="font-poster text-lg text-[#FDA4AF]">Wicket! Send Next Batter</div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeInnings.batterCard.map((bt, idx) => {
                      if (bt.out || idx === activeInnings.nonStrikerIdx) return null;
                      return (
                        <button
                          key={`${bt.name}-${idx}`}
                          type="button"
                          onClick={() => {
                            const updatedInn = { ...activeInnings, strikerIdx: idx };
                            const next: MatchState3D = {
                              ...matchState,
                              needsBatterSelection: false,
                              innings1: matchState.currentInnings === 1 ? updatedInn : matchState.innings1,
                              innings2: matchState.currentInnings === 2 ? updatedInn : matchState.innings2,
                            };
                            matchRef.current = next;
                            setMatchState(next);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#110D35] hover:bg-[#DCF29B] hover:text-[#110D35] border border-[#312A75] text-xs font-bold text-[#FFFDF5] cursor-pointer"
                        >
                          {bt.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Active Play Controls */}
              {matchState.stage === 'playing' && !matchState.needsBowlerSelection && !matchState.needsBatterSelection && (
                <>
                  {/* Timing Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#DDD6FE] uppercase">
                        {userRole === 'bowl'
                          ? `Release Timing · ${bowlerName} · ${DELIVERY_META[deliveryType].baseSpeed} kph`
                          : `Timing Window · ${strikerName}* & ${nonStrikerName}`}
                      </span>
                      <span ref={meterQualityRef} className="text-[#DCF29B] font-bold">
                        PERFECT
                      </span>
                    </div>
                    <div className="relative h-4 rounded-full bg-[#0E0A2E] border border-[#312A75] overflow-hidden">
                      <div className="absolute inset-y-0 left-[26%] right-[26%] bg-[#F5D565]/25" />
                      <div className="absolute inset-y-0 left-[39%] right-[39%] bg-emerald-400/55" />
                      <div
                        ref={meterNeedleRef}
                        className="absolute top-0 bottom-0 w-1.5 bg-[#FFFDF5] rounded-full shadow"
                        style={{ left: 'calc(50% - 3px)' }}
                      />
                    </div>
                  </div>

                  {userRole === 'bat' ? (
                    <div className="flex flex-col sm:flex-row gap-3 items-center">
                      <ShotDirectionWheel angleDeg={shotAngleDeg} onChange={setShotAngleDeg} />

                      <div className="flex-1 w-full space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            {(['front', 'back', 'advance'] as FootworkMode[]).map((fw) => (
                              <button
                                key={fw}
                                type="button"
                                onClick={() => setFootwork(fw)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize cursor-pointer ${
                                  footwork === fw ? 'bg-[#DCF29B] text-[#110D35]' : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                                }`}
                              >
                                {fw}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1 text-[10px] font-mono text-[#DDD6FE] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={autoBowl}
                                onChange={(e) => setAutoBowl(e.target.checked)}
                                className="accent-[#F5D565]"
                              />
                              AI Auto-bowl
                            </label>
                            <button
                              type="button"
                              disabled={deliveryPhase !== 'ready'}
                              onClick={() => triggerAiDelivery()}
                              className="px-3 py-1 rounded-lg bg-[#2A226E] border border-[#F5D565]/50 text-[#F5D565] text-[11px] font-bold cursor-pointer disabled:opacity-45"
                            >
                              {deliveryPhase === 'ready' ? 'Start Ball' : 'Ball Incoming!'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {(
                            [
                              { id: 'defend', label: 'Defend', key: 'S', style: 'normal' },
                              { id: 'ground', label: 'Ground', key: 'J', style: 'normal' },
                              { id: 'cut', label: 'Cut', key: 'C', style: 'normal' },
                              { id: 'pull', label: 'Pull', key: 'K', style: 'normal' },
                              { id: 'sweep', label: 'Sweep', key: 'X', style: 'normal' },
                              { id: 'flick', label: 'Flick', key: 'F', style: 'normal' },
                              { id: 'loft', label: 'Loft 6', key: 'Space', style: 'hot' },
                              { id: 'helicopter', label: 'Helicopter', key: 'Y', style: 'hot' },
                            ] as const
                          ).map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => handleBatterAction(s.id)}
                              className={`h-10 rounded-xl font-bold text-xs px-2.5 flex items-center justify-between cursor-pointer ${
                                s.style === 'hot'
                                  ? 'mi-btn-crimson'
                                  : 'bg-[#241C68] hover:bg-[#332888] border border-[#F5D565]/35 text-[#FFFDF5]'
                              }`}
                            >
                              <span>{s.label}</span>
                              <span className="font-mono text-[9px] opacity-80">[{s.key}]</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* WCC Bowling Control Deck */
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(DELIVERY_META) as DeliveryType[]).map((dtKey) => (
                          <button
                            key={dtKey}
                            type="button"
                            onClick={() => {
                              setDeliveryType(dtKey);
                              setSwingAmount(DELIVERY_META[dtKey].defaultSwing);
                              setPitchTarget((p) => clampPitchTarget(p.x, DELIVERY_META[dtKey].defaultLengthZ));
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                              deliveryType === dtKey
                                ? 'bg-[#F5D565] text-[#110D35]'
                                : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                            }`}
                          >
                            {DELIVERY_META[dtKey].label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                        <div className="sm:col-span-4 space-y-1">
                          <div className="flex justify-between text-[10px] font-mono text-[#DDD6FE]">
                            <span>Swing / Spin</span>
                            <span className="text-[#F5D565]">{Math.round(swingAmount * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.05}
                            value={swingAmount}
                            onChange={(e) => setSwingAmount(Number(e.target.value))}
                            aria-label="Swing or Spin Curve"
                            className="w-full accent-[#F5D565] cursor-pointer"
                          />
                        </div>

                        <div className="sm:col-span-3 flex gap-1">
                          {(['over', 'round'] as BowlerSide[]).map((sd) => (
                            <button
                              key={sd}
                              type="button"
                              onClick={() => setBowlerSide(sd)}
                              className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase cursor-pointer ${
                                bowlerSide === sd
                                  ? 'bg-[#DCF29B] text-[#110D35]'
                                  : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                              }`}
                            >
                              {sd}
                            </button>
                          ))}
                        </div>

                        <div className="sm:col-span-5 flex flex-wrap gap-1">
                          {(['attacking', 'balanced', 'defensive', 'death'] as FieldPreset[]).map((fp) => (
                            <button
                              key={fp}
                              type="button"
                              onClick={() => setFieldPreset(fp)}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-bold capitalize cursor-pointer ${
                                fieldPreset === fp
                                  ? 'bg-[#3B82F6] text-white'
                                  : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                              }`}
                            >
                              {fp}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={deliveryPhase !== 'ready'}
                          onClick={triggerBowlDelivery}
                          className="flex-1 h-12 mi-btn-gold rounded-xl font-poster text-xl tracking-wider cursor-pointer disabled:opacity-50"
                        >
                          {deliveryPhase === 'ready' ? `BOWL ${DELIVERY_META[deliveryType].short} [SPACE]` : 'DELIVERING...'}
                        </button>
                        <div className="text-[11px] font-mono text-[#DCF29B] bg-[#110D35] border border-[#312A75] px-3 py-2 rounded-xl">
                          {targetDesc.lengthLabel} · {targetDesc.lineLabel}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right: Wagon Wheel + Replay Toggle + Ball Log */}
            <div className="lg:col-span-4 rounded-2xl bg-[#161242] border border-[#312A75] p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center gap-3">
                <svg viewBox="0 0 120 120" className="w-24 h-24 shrink-0" aria-label="Wagon Wheel">
                  <circle cx="60" cy="60" r="54" fill="#134e26" stroke="#F5D565" strokeWidth="1.5" />
                  <circle cx="60" cy="60" r="26" fill="none" stroke="rgba(255,255,255,0.45)" strokeDasharray="3 3" strokeWidth="1" />
                  <rect x="57" y="48" width="6" height="24" fill="#d5ba86" rx="1" />
                  {activeInnings.wagonSpokes.map((sp, i) => {
                    const rad = (sp.angleDeg * Math.PI) / 180;
                    const x2 = 60 + Math.sin(rad) * Math.min(1, sp.distance) * 51;
                    const y2 = 60 - Math.cos(rad) * Math.min(1, sp.distance) * 51;
                    const col = sp.isWicket ? '#E11D48' : sp.runs === 6 ? '#F5D565' : sp.runs === 4 ? '#38BDF8' : '#6EE7B7';
                    return (
                      <g key={i}>
                        <line x1="60" y1="60" x2={x2} y2={y2} stroke={col} strokeWidth="2" opacity="0.92" />
                        <circle cx={x2} cy={y2} r="2.5" fill={col} />
                      </g>
                    );
                  })}
                </svg>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-[#F5D565] font-bold uppercase">Over Log</span>
                    <span className="text-[#DDD6FE]/75">4s:{activeInnings.fours} · 6s:{activeInnings.sixes}</span>
                  </div>
                  {activeInnings.ballLog.length === 0 ? (
                    <p className="text-[11px] text-[#DDD6FE]/70 leading-snug">
                      {userRole === 'bowl' ? 'Drag pitch target & hit Bowl!' : 'Aim Shot Wheel & hit a shot!'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {activeInnings.ballLog.slice(0, 8).map((b) => (
                        <span
                          key={b.seq}
                          title={`${b.overLabel}: ${b.desc}`}
                          className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                            b.isWicket
                              ? 'bg-rose-600 text-white'
                              : b.runs === 6
                                ? 'bg-[#F5D565] text-[#110D35]'
                                : b.runs === 4
                                  ? 'bg-[#3B82F6] text-white'
                                  : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75]'
                          }`}
                        >
                          {b.isWicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runs}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#312A75] pt-2">
                <label className="flex items-center gap-1.5 text-[11px] text-[#DDD6FE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoReplay}
                    onChange={(e) => setAutoReplay(e.target.checked)}
                    className="accent-[#F5D565]"
                  />
                  Auto-replay 4 / 6 / W
                </label>
                <button
                  type="button"
                  disabled={!replayAvailable}
                  onClick={startReplay}
                  className="px-2.5 py-1 rounded-lg bg-[#241C68] hover:bg-[#E11D48] text-[#F5D565] hover:text-white border border-[#F5D565]/40 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Film className="w-3.5 h-3.5" />
                  Replay Ball
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Animated Heads / Tails Coin Toss Modal */}
      {showTossModal && (
        <Cricket3DTossModal
          myTeam={{
            name: currentMyTeamOpt.name,
            short: currentMyTeamOpt.short,
            color: currentMyTeamOpt.color,
            players: currentMyTeamOpt.players,
          }}
          oppTeam={{
            name: currentOppTeamOpt.name,
            short: currentOppTeamOpt.short,
            color: currentOppTeamOpt.color,
            players: currentOppTeamOpt.players,
          }}
          oversLimit={oversLimit}
          pitchLabel={PITCH_META[pitchType].label}
          onCancel={() => setShowTossModal(false)}
          onComplete={(res) => {
            setShowTossModal(false);
            audioRef.current.play('coin');
            launchMatchWithRole({
              role: res.chosenRole,
              tossCall: res.call,
              tossResultSide: res.resultSide,
              tossWinner: res.winner,
              tossSummary: res.summary,
            });
            setCallout({
              label: res.winner === 'user' ? 'TOSS WON!' : 'TOSS LOST',
              desc: res.summary,
              tone: 'gold',
            });
          }}
        />
      )}
    </div>
  );
}
