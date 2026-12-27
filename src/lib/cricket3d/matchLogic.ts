import {
  formatOvers,
  type BallLogEntry,
  type BatterStats,
  type BowlerStats,
  type Difficulty,
  type MatchInningsData,
  type MatchState3D,
  type PitchType,
  type TeamSide,
  type UserRole,
} from './types';

export function buildInitialInnings(
  inningsNumber: 1 | 2,
  battingTeam: TeamSide,
  bowlingTeam: TeamSide,
): MatchInningsData {
  const batPlayers = battingTeam.players.length >= 2 ? battingTeam.players : [`${battingTeam.short} 1`, `${battingTeam.short} 2`];
  const bowlPlayers = bowlingTeam.players.length >= 1 ? bowlingTeam.players : [`${bowlingTeam.short} Bowler 1`];

  const batterCard: BatterStats[] = batPlayers.map((name) => ({
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    out: false,
    dismissal: 'not out',
  }));

  const bowlerCard: BowlerStats[] = bowlPlayers.map((name) => ({
    name,
    legalBalls: 0,
    runs: 0,
    wickets: 0,
    wides: 0,
    noBalls: 0,
  }));

  return {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    fours: 0,
    sixes: 0,
    freeHit: false,
    strikerIdx: 0,
    nonStrikerIdx: 1,
    bowlerIdx: bowlPlayers.length > 0 ? Math.min(bowlPlayers.length - 1, Math.max(0, bowlPlayers.length - 2)) : 0,
    lastBowlerIdx: -1,
    batterCard,
    bowlerCard,
    ballLog: [],
    wagonSpokes: [],
  };
}

export function createNewMatchState(opts: {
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
  stage?: MatchState3D['stage'];
}): MatchState3D {
  const batFirst = opts.userFirstRole === 'bat' ? opts.myTeam : opts.oppTeam;
  const bowlFirst = opts.userFirstRole === 'bat' ? opts.oppTeam : opts.myTeam;
  return {
    stage: opts.stage ?? 'playing',
    leagueId: opts.leagueId,
    oversLimit: opts.oversLimit,
    pitchType: opts.pitchType,
    difficulty: opts.difficulty,
    myTeam: opts.myTeam,
    oppTeam: opts.oppTeam,
    tossCall: opts.tossCall,
    tossWinner: opts.tossWinner,
    tossResultSide: opts.tossResultSide,
    tossSummary: opts.tossSummary,
    userFirstRole: opts.userFirstRole,
    currentInnings: 1,
    target: null,
    innings1: buildInitialInnings(1, batFirst, bowlFirst),
    innings2: null,
    needsBowlerSelection: false,
    needsBatterSelection: false,
    userWon: false,
    resultSummary: '',
  };
}

export function getActiveInnings(state: MatchState3D): MatchInningsData {
  return state.currentInnings === 2 && state.innings2 ? state.innings2 : state.innings1;
}

export function getUserCurrentRole(state: MatchState3D): UserRole {
  return state.currentInnings === 1
    ? state.userFirstRole
    : state.userFirstRole === 'bat'
      ? 'bowl'
      : 'bat';
}

export function applyBallOutcome(
  state: MatchState3D,
  entry: Omit<BallLogEntry, 'seq' | 'overLabel'>,
  dismissalText = 'bowled',
): MatchState3D {
  if (state.stage !== 'playing') return state;

  const inn = getActiveInnings(state);
  const nextLegalBalls = inn.legalBalls + (entry.isExtra ? 0 : 1);
  const overLabel = entry.isExtra
    ? `${formatOvers(inn.legalBalls)} (${entry.extraType === 'wide' ? 'Wd' : 'Nb'})`
    : formatOvers(nextLegalBalls);

  const fullEntry: BallLogEntry = {
    ...entry,
    seq: inn.ballLog.length + 1,
    overLabel,
  };

  const batterCard = inn.batterCard.map((b, i) => {
    if (i !== inn.strikerIdx) return b;
    const isLegalBat = !entry.isExtra || entry.extraType === 'noball';
    const batRuns = entry.extraType === 'wide' ? 0 : entry.isExtra && entry.extraType === 'noball' ? Math.max(0, entry.runs - 1) : entry.runs;
    return {
      ...b,
      runs: b.runs + batRuns,
      balls: b.balls + (isLegalBat ? 1 : 0),
      fours: b.fours + (!entry.isExtra && entry.runs === 4 ? 1 : 0),
      sixes: b.sixes + (entry.runs === 6 ? 1 : 0),
      out: b.out || entry.isWicket,
      dismissal: entry.isWicket ? dismissalText : b.dismissal,
    };
  });

  const bowlerCard = inn.bowlerCard.map((bw, i) => {
    if (i !== inn.bowlerIdx) return bw;
    return {
      ...bw,
      legalBalls: bw.legalBalls + (entry.isExtra ? 0 : 1),
      runs: bw.runs + entry.runs,
      wickets: bw.wickets + (entry.isWicket ? 1 : 0),
      wides: bw.wides + (entry.extraType === 'wide' ? 1 : 0),
      noBalls: bw.noBalls + (entry.extraType === 'noball' ? 1 : 0),
    };
  });

  const nextRuns = inn.runs + entry.runs;
  const nextWickets = inn.wickets + (entry.isWicket ? 1 : 0);
  const nextExtras = inn.extras + (entry.isExtra ? 1 : 0);
  const nextFours = inn.fours + (!entry.isExtra && entry.runs === 4 ? 1 : 0);
  const nextSixes = inn.sixes + (entry.runs === 6 ? 1 : 0);
  const nextFreeHit = entry.extraType === 'noball';

  let strikerIdx = inn.strikerIdx;
  let nonStrikerIdx = inn.nonStrikerIdx;
  let bowlerIdx = inn.bowlerIdx;
  let lastBowlerIdx = inn.lastBowlerIdx;
  let needsBatterSelection = false;
  let needsBowlerSelection = false;

  const maxBatters = batterCard.length;
  const maxWickets = Math.min(10, Math.max(1, maxBatters - 1));
  const totalBalls = state.oversLimit * 6;
  const chasedDown = state.currentInnings === 2 && state.target !== null && nextRuns >= state.target;
  const allOut = nextWickets >= maxWickets;
  const oversDone = nextLegalBalls >= totalBalls;
  const inningsEnded = chasedDown || allOut || oversDone;

  // Next batter / strike rotation
  if (!inningsEnded) {
    if (entry.isWicket) {
      const nextAvailable = batterCard.findIndex((b, idx) => !b.out && idx !== strikerIdx && idx !== nonStrikerIdx);
      if (nextAvailable !== -1) {
        strikerIdx = nextAvailable;
        const userRoleNow = getUserCurrentRole(state);
        if (userRoleNow === 'bat' && batterCard.filter((b, idx) => !b.out && idx !== nonStrikerIdx).length > 1) {
          needsBatterSelection = true;
        }
      }
    } else if (!entry.isExtra && entry.runs % 2 === 1) {
      [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
    }

    if (!entry.isExtra && nextLegalBalls > 0 && nextLegalBalls % 6 === 0) {
      [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
      lastBowlerIdx = bowlerIdx;
      const userRoleNow = getUserCurrentRole(state);
      if (userRoleNow === 'bowl' && bowlerCard.length > 1) {
        needsBowlerSelection = true;
      } else {
        bowlerIdx = (bowlerIdx + 1) % bowlerCard.length;
      }
    }
  }

  const nextInn: MatchInningsData = {
    ...inn,
    runs: nextRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    extras: nextExtras,
    fours: nextFours,
    sixes: nextSixes,
    freeHit: nextFreeHit,
    strikerIdx,
    nonStrikerIdx,
    bowlerIdx,
    lastBowlerIdx,
    batterCard,
    bowlerCard,
    ballLog: [fullEntry, ...inn.ballLog].slice(0, 120),
    wagonSpokes:
      entry.runs > 0 || entry.isWicket
        ? [...inn.wagonSpokes, { angleDeg: entry.angleDeg, distance: entry.distance, runs: entry.runs, isWicket: entry.isWicket }]
        : inn.wagonSpokes,
  };

  const baseNext: MatchState3D = {
    ...state,
    innings1: state.currentInnings === 1 ? nextInn : state.innings1,
    innings2: state.currentInnings === 2 ? nextInn : state.innings2,
    needsBowlerSelection,
    needsBatterSelection,
  };

  if (inningsEnded) {
    if (state.currentInnings === 1) {
      return {
        ...baseNext,
        stage: 'innings_break',
        target: nextRuns + 1,
        needsBowlerSelection: false,
        needsBatterSelection: false,
      };
    }

    // Match Complete!
    const target = state.target ?? state.innings1.runs + 1;
    const userBatting2nd = getUserCurrentRole(state) === 'bat';
    let userWon = false;
    let resultSummary = '';

    if (nextRuns >= target) {
      userWon = userBatting2nd;
      const wktsLeft = Math.max(0, maxWickets - nextWickets);
      resultSummary = `${nextInn.battingTeam.short} won by ${wktsLeft} wkt${wktsLeft === 1 ? '' : 's'}`;
    } else if (nextRuns === target - 1) {
      userWon = false;
      resultSummary = `Match Tied (${nextRuns}/${nextWickets})`;
    } else {
      userWon = !userBatting2nd;
      const runMargin = Math.max(0, target - 1 - nextRuns);
      resultSummary = `${nextInn.bowlingTeam.short} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
    }

    return {
      ...baseNext,
      stage: 'completed',
      userWon,
      resultSummary,
      needsBowlerSelection: false,
      needsBatterSelection: false,
    };
  }

  return baseNext;
}

export function startSecondInnings(state: MatchState3D): MatchState3D {
  const inn2 = buildInitialInnings(2, state.innings1.bowlingTeam, state.innings1.battingTeam);
  return {
    ...state,
    stage: 'playing',
    currentInnings: 2,
    target: state.innings1.runs + 1,
    innings2: inn2,
    needsBowlerSelection: false,
    needsBatterSelection: false,
  };
}
