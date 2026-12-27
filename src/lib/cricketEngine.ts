import type {
  BallEventType,
  BallRecord,
  BattingEntry,
  BowlingEntry,
  ExtraType,
  InningsState,
  MatchFormat,
  MatchSnapshotState,
  OverSummary,
  PredictionBucket,
  WicketType,
} from '../shared/types';

export interface CreateMatchStateInput {
  matchId: string;
  title: string;
  shortTitle: string;
  series: string;
  format: MatchFormat;
  maxOvers: number;
  venue: string;
  teamA: string;
  teamAShort: string;
  teamAColor: string;
  teamB: string;
  teamBShort: string;
  teamBColor: string;
  tossSummary: string;
  isDemo: boolean;
  sourceType: 'SIMULATOR' | 'PROVIDER' | 'SEEDED';
  teamABatters: string[];
  teamABowlers: string[];
  teamBBatters: string[];
  teamBBowlers: string[];
}

export interface DeliveryInput {
  eventId: string;
  seq: number;
  runsOffBat?: number;
  extraRuns?: number;
  extraType?: ExtraType;
  isWicket?: boolean;
  wicketType?: WicketType | null;
  dismissedBatter?: 'striker' | 'nonStriker' | string | null;
  bowler?: string;
  commentary?: string;
  commentarySource?: 'deterministic' | 'ai';
  createdAt?: string;
}

export interface ApplyDeliveryResult {
  applied: boolean;
  duplicate: boolean;
  reason?: string;
  state: MatchSnapshotState;
  ball?: BallRecord;
  overCompleted: boolean;
  completedOverNumber?: number;
  completedInningsNumber?: 1 | 2;
  completedOverRuns?: number;
  inningsCompleted: boolean;
  matchCompleted: boolean;
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((Math.max(0, runs) * 6) / legalBalls).toFixed(2));
}

export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(1));
}

export function calculateEconomy(runsConceded: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runsConceded * 6) / legalBalls).toFixed(2));
}

export function getRunsBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

const BUCKET_ORDER: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number,
): { actualBucket: PredictionBucket; points: number } {
  const actualBucket = getRunsBucket(Math.max(0, actualRuns));
  const pIdx = BUCKET_ORDER.indexOf(predicted);
  const aIdx = BUCKET_ORDER.indexOf(actualBucket);
  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return { actualBucket, points: 10 };
  if (diff === 1) return { actualBucket, points: 3 };
  return { actualBucket, points: 0 };
}

function createInitialInnings(
  inningsNumber: 1 | 2,
  battingTeam: string,
  battingTeamShort: string,
  bowlingTeam: string,
  bowlingTeamShort: string,
  battingOrder: string[],
  bowlingOrder: string[],
): InningsState {
  const striker = battingOrder[0];
  const nonStriker = battingOrder[1];
  const currentBowler = bowlingOrder[0];

  const battingCard: BattingEntry[] = [
    {
      name: striker,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      strikeRate: 0,
      order: 1,
    },
    {
      name: nonStriker,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      strikeRate: 0,
      order: 2,
    },
  ];

  const bowlingCard: BowlingEntry[] = [
    {
      name: currentBowler,
      legalBalls: 0,
      overs: '0.0',
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      economy: 0,
      wides: 0,
      noBalls: 0,
    },
  ];

  return {
    inningsNumber,
    battingTeam,
    battingTeamShort,
    bowlingTeam,
    bowlingTeamShort,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, total: 0 },
    striker,
    nonStriker,
    currentBowler,
    previousBowler: null,
    battingOrder: [...battingOrder],
    bowlingOrder: [...bowlingOrder],
    nextBatterIndex: 2,
    battingCard,
    bowlingCard,
    fallOfWickets: [],
    partnerships: [
      {
        pair: `${striker} & ${nonStriker}`,
        batterA: striker,
        batterB: nonStriker,
        runs: 0,
        balls: 0,
        startScore: 0,
        endScore: 0,
        isCurrent: true,
      },
    ],
    isComplete: false,
  };
}

export function createInitialMatchState(input: CreateMatchStateInput): MatchSnapshotState {
  const firstInnings = createInitialInnings(
    1,
    input.teamA,
    input.teamAShort,
    input.teamB,
    input.teamBShort,
    input.teamABatters,
    input.teamBBowlers,
  );
  const secondInnings = createInitialInnings(
    2,
    input.teamB,
    input.teamBShort,
    input.teamA,
    input.teamAShort,
    input.teamBBatters,
    input.teamABowlers,
  );

  return {
    matchId: input.matchId,
    title: input.title,
    shortTitle: input.shortTitle,
    series: input.series,
    format: input.format,
    maxOvers: input.maxOvers,
    venue: input.venue,
    teamA: input.teamA,
    teamAShort: input.teamAShort,
    teamAColor: input.teamAColor,
    teamB: input.teamB,
    teamBShort: input.teamBShort,
    teamBColor: input.teamBColor,
    status: 'live',
    sourceType: input.sourceType,
    isDemo: input.isDemo,
    tossSummary: input.tossSummary,
    resultSummary: '',
    currentInnings: 1,
    target: null,
    runsNeeded: null,
    ballsRemaining: input.maxOvers * 6,
    requiredRunRate: null,
    lastSeq: 0,
    recentBalls: [],
    innings: [firstInnings, secondInnings],
    updatedAt: new Date().toISOString(),
    seenEventIds: [],
  };
}

function ensureBatter(inn: InningsState, name: string): BattingEntry {
  let entry = inn.battingCard.find((b) => b.name === name);
  if (!entry) {
    entry = {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      strikeRate: 0,
      order: inn.battingCard.length + 1,
    };
    inn.battingCard.push(entry);
  }
  return entry;
}

function ensureBowler(inn: InningsState, name: string): BowlingEntry {
  let entry = inn.bowlingCard.find((b) => b.name === name);
  if (!entry) {
    entry = {
      name,
      legalBalls: 0,
      overs: '0.0',
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      economy: 0,
      wides: 0,
      noBalls: 0,
    };
    inn.bowlingCard.push(entry);
  }
  return entry;
}

function determineDismissalText(wicketType: WicketType, bowler: string): string {
  switch (wicketType) {
    case 'bowled':
      return `b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'caught':
      return `c field b ${bowler}`;
    case 'stumped':
      return `st keeper b ${bowler}`;
    case 'hit_wicket':
      return `hit wkt b ${bowler}`;
    case 'run_out':
      return 'run out';
    case 'retired_hurt':
      return 'retired hurt';
  }
}

export function buildDeterministicCommentary(params: {
  bowler: string;
  batter: string;
  runsOffBat: number;
  extraRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatter: string | null;
  overLabel: string;
  milestone: string | null;
}): string {
  const { bowler, batter, runsOffBat, extraRuns, extraType, isWicket, wicketType, dismissedBatter, milestone } =
    params;

  let base = '';
  if (isWicket && wicketType) {
    const outName = dismissedBatter ?? batter;
    if (wicketType === 'bowled') base = `OUT! ${bowler} crashes through ${outName}'s stumps.`;
    else if (wicketType === 'caught') base = `OUT! ${outName} mistimes ${bowler} and is taken cleanly.`;
    else if (wicketType === 'lbw') base = `OUT! Trapped in front! ${outName} departs LBW to ${bowler}.`;
    else if (wicketType === 'run_out') base = `OUT! Direct hit in the circle — ${outName} is run out!`;
    else if (wicketType === 'stumped') base = `OUT! Sharp glovework behind the stumps sends ${outName} back.`;
    else base = `OUT! ${outName} departs (${wicketType.replace('_', ' ')}).`;
  } else if (extraType === 'wide') {
    base = `Wide ball from ${bowler}. ${extraRuns} extra run${extraRuns === 1 ? '' : 's'} added.`;
  } else if (extraType === 'noball') {
    base = `No-ball by ${bowler}! ${runsOffBat > 0 ? `${batter} adds ${runsOffBat} off the bat.` : 'Free hit coming up.'}`;
  } else if (extraType === 'bye') {
    base = `${extraRuns} bye${extraRuns === 1 ? '' : 's'} sneaked past the keeper off ${bowler}.`;
  } else if (extraType === 'legbye') {
    base = `Clips the pad off ${bowler} — ${extraRuns} leg bye${extraRuns === 1 ? '' : 's'}.`;
  } else if (extraType === 'penalty') {
    base = `Penalty awarded — ${extraRuns} runs added to the total.`;
  } else if (runsOffBat === 6) {
    base = `SIX! ${batter} launches ${bowler} cleanly over the rope.`;
  } else if (runsOffBat === 4) {
    base = `FOUR! ${batter} threads the gap against ${bowler}.`;
  } else if (runsOffBat === 0) {
    base = `Dot ball. ${bowler} keeps it tight to ${batter}.`;
  } else {
    base = `${batter} works ${bowler} away for ${runsOffBat} run${runsOffBat === 1 ? '' : 's'}.`;
  }

  return milestone ? `${base} ${milestone}!` : base;
}

function classifyEventType(
  runsOffBat: number,
  extraType: ExtraType,
  isWicket: boolean,
): BallEventType {
  if (isWicket) return 'wicket';
  if (extraType === 'wide') return 'wide';
  if (extraType === 'noball') return 'noball';
  if (extraType === 'bye') return 'bye';
  if (extraType === 'legbye') return 'legbye';
  if (extraType === 'penalty') return 'penalty';
  if (runsOffBat === 6) return 'six';
  if (runsOffBat === 4) return 'four';
  if (runsOffBat === 3) return 'triple';
  if (runsOffBat === 2) return 'double';
  if (runsOffBat === 1) return 'single';
  return 'dot';
}

export function applyBallDelivery(
  currentState: MatchSnapshotState,
  input: DeliveryInput,
  allPriorBallsForOver: BallRecord[] = [],
): ApplyDeliveryResult {
  const seen = currentState.seenEventIds ?? [];
  if (seen.includes(input.eventId) || input.seq <= currentState.lastSeq) {
    return {
      applied: false,
      duplicate: true,
      reason: 'Duplicate or stale sequence number ignored.',
      state: currentState,
      overCompleted: false,
      inningsCompleted: false,
      matchCompleted: currentState.status === 'completed',
    };
  }

  if (currentState.status === 'completed') {
    return {
      applied: false,
      duplicate: false,
      reason: 'Match is already completed.',
      state: currentState,
      overCompleted: false,
      inningsCompleted: true,
      matchCompleted: true,
    };
  }

  const nextState: MatchSnapshotState = structuredClone(currentState);
  const inn = nextState.innings[nextState.currentInnings - 1];
  if (!inn || inn.isComplete) {
    return {
      applied: false,
      duplicate: false,
      reason: 'Current innings is already complete.',
      state: currentState,
      overCompleted: false,
      inningsCompleted: true,
      matchCompleted: nextState.status === 'completed',
    };
  }

  const extraType: ExtraType = input.extraType ?? 'none';
  const runsOffBat = Math.max(0, Math.floor(input.runsOffBat ?? 0));
  const extraRuns = Math.max(
    0,
    Math.floor(
      input.extraRuns ??
        (extraType === 'wide' || extraType === 'noball'
          ? 1
          : extraType === 'penalty'
            ? 5
            : 0),
    ),
  );
  const isLegalDelivery = extraType !== 'wide' && extraType !== 'noball' && extraType !== 'penalty';
  const isWicket = Boolean(input.isWicket);
  const wicketType: WicketType | null = isWicket ? (input.wicketType ?? 'caught') : null;

  const bowlerName = input.bowler ?? inn.currentBowler;
  inn.currentBowler = bowlerName;
  const batterName = inn.striker;
  const nonStrikerName = inn.nonStriker;

  const batter = ensureBatter(inn, batterName);
  const bowler = ensureBowler(inn, bowlerName);
  const prevBatterRuns = batter.runs;
  const prevBowlerWickets = bowler.wickets;

  const overNumber = Math.floor(inn.legalBalls / 6);
  const ballInOver = isLegalDelivery ? (inn.legalBalls % 6) + 1 : (inn.legalBalls % 6) + 1;
  const overLabel = `${overNumber}.${ballInOver}`;

  // Update extras
  let totalRuns = runsOffBat + extraRuns;
  if (extraType === 'wide') {
    inn.extras.wides += extraRuns;
    totalRuns = extraRuns; // wide cannot have runsOffBat
  } else if (extraType === 'noball') {
    inn.extras.noBalls += Math.max(1, extraRuns);
    totalRuns = runsOffBat + Math.max(1, extraRuns);
  } else if (extraType === 'bye') {
    inn.extras.byes += extraRuns;
    totalRuns = extraRuns;
  } else if (extraType === 'legbye') {
    inn.extras.legByes += extraRuns;
    totalRuns = extraRuns;
  } else if (extraType === 'penalty') {
    inn.extras.penalties += extraRuns;
    totalRuns = extraRuns;
  }
  inn.extras.total =
    inn.extras.wides +
    inn.extras.noBalls +
    inn.extras.byes +
    inn.extras.legByes +
    inn.extras.penalties;

  // Batter accounting
  const batterRunsAdded =
    extraType === 'none' || extraType === 'noball' ? runsOffBat : 0;
  if (extraType !== 'wide' && extraType !== 'penalty') {
    batter.balls += 1;
  }
  batter.runs += batterRunsAdded;
  if (batterRunsAdded === 4) batter.fours += 1;
  if (batterRunsAdded === 6) batter.sixes += 1;
  batter.strikeRate = calculateStrikeRate(batter.runs, batter.balls);

  // Team accounting
  inn.runs += totalRuns;
  if (isLegalDelivery) {
    inn.legalBalls += 1;
  }
  inn.overs = formatOvers(inn.legalBalls);
  inn.runRate = calculateRunRate(inn.runs, inn.legalBalls);

  // Bowler accounting
  const bowlerRunsAdded =
    extraType === 'bye' || extraType === 'legbye' || extraType === 'penalty'
      ? 0
      : totalRuns;
  bowler.runsConceded += bowlerRunsAdded;
  if (isLegalDelivery) bowler.legalBalls += 1;
  if (extraType === 'wide') bowler.wides += 1;
  if (extraType === 'noball') bowler.noBalls += 1;
  bowler.overs = formatOvers(bowler.legalBalls);
  bowler.economy = calculateEconomy(bowler.runsConceded, bowler.legalBalls);

  // Current partnership
  let currentPartnership = inn.partnerships[inn.partnerships.length - 1];
  if (!currentPartnership || !currentPartnership.isCurrent) {
    currentPartnership = {
      pair: `${inn.striker} & ${inn.nonStriker}`,
      batterA: inn.striker,
      batterB: inn.nonStriker,
      runs: 0,
      balls: 0,
      startScore: inn.runs - totalRuns,
      endScore: inn.runs,
      isCurrent: true,
    };
    inn.partnerships.push(currentPartnership);
  }
  currentPartnership.runs += totalRuns;
  if (isLegalDelivery) currentPartnership.balls += 1;
  currentPartnership.endScore = inn.runs;

  // Milestone detection
  let milestone: string | null = null;
  if (prevBatterRuns < 50 && batter.runs >= 50) {
    milestone = `${batter.name} brings up a sparkling 50`;
  } else if (prevBatterRuns < 100 && batter.runs >= 100) {
    milestone = `${batter.name} reaches a magnificent 100`;
  }

  // Wicket handling
  let dismissedName: string | null = null;
  if (isWicket && wicketType) {
    const outSide = input.dismissedBatter === 'nonStriker' ? 'nonStriker' : 'striker';
    dismissedName = outSide === 'nonStriker' ? inn.nonStriker : inn.striker;
    const outEntry = ensureBatter(inn, dismissedName);
    outEntry.isOut = true;
    outEntry.dismissalText = determineDismissalText(wicketType, bowlerName);

    if (wicketType !== 'retired_hurt') {
      inn.wickets += 1;
    }
    if (wicketType !== 'run_out' && wicketType !== 'retired_hurt') {
      bowler.wickets += 1;
      if (!milestone && prevBowlerWickets < 3 && bowler.wickets >= 3) {
        milestone = `${bowler.name} completes a 3-wicket haul`;
      } else if (!milestone && prevBowlerWickets < 5 && bowler.wickets >= 5) {
        milestone = `${bowler.name} claims a 5-wicket haul`;
      }
    }

    inn.fallOfWickets.push({
      wicketNumber: inn.wickets,
      score: inn.runs,
      overs: inn.overs,
      batter: dismissedName,
      bowler: bowlerName,
      wicketType,
    });

    currentPartnership.isCurrent = false;

    if (inn.wickets < 10 && inn.nextBatterIndex < inn.battingOrder.length) {
      const nextBatter = inn.battingOrder[inn.nextBatterIndex];
      inn.nextBatterIndex += 1;
      ensureBatter(inn, nextBatter);
      if (outSide === 'nonStriker') {
        inn.nonStriker = nextBatter;
      } else {
        inn.striker = nextBatter;
      }
      inn.partnerships.push({
        pair: `${inn.striker} & ${inn.nonStriker}`,
        batterA: inn.striker,
        batterB: inn.nonStriker,
        runs: 0,
        balls: 0,
        startScore: inn.runs,
        endScore: inn.runs,
        isCurrent: true,
      });
    }
  }

  // Strike rotation for running runs (boundaries do not rotate strike)
  const runningRuns =
    extraType === 'wide'
      ? Math.max(0, extraRuns - 1)
      : extraType === 'noball'
        ? runsOffBat
        : extraType === 'bye' || extraType === 'legbye'
          ? extraRuns
          : extraType === 'none'
            ? runsOffBat
            : 0;
  const isBoundary = extraType === 'none' && (runsOffBat === 4 || runsOffBat === 6);
  if (!isBoundary && runningRuns % 2 === 1) {
    const tmp = inn.striker;
    inn.striker = inn.nonStriker;
    inn.nonStriker = tmp;
  }

  // Over completion check
  const overCompleted = isLegalDelivery && inn.legalBalls % 6 === 0;
  let completedOverRuns: number | undefined;
  if (overCompleted) {
    const mergedBySeq = new Map<number, BallRecord>();
    for (const b of currentState.recentBalls) {
      mergedBySeq.set(b.seq, b);
    }
    for (const b of allPriorBallsForOver) {
      mergedBySeq.set(b.seq, b);
    }
    const prevOverBalls = Array.from(mergedBySeq.values()).filter(
      (b) => b.inningsNumber === inn.inningsNumber && b.overNumber === overNumber && b.seq < input.seq,
    );
    const priorRuns = prevOverBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    completedOverRuns = priorRuns + totalRuns;
    if (completedOverRuns === 0 && prevOverBalls.length >= 5) {
      bowler.maidens += 1;
    }

    // End of over strike swap
    const tmp = inn.striker;
    inn.striker = inn.nonStriker;
    inn.nonStriker = tmp;

    // Rotate bowler for next over
    inn.previousBowler = inn.currentBowler;
    const currentIdx = inn.bowlingOrder.indexOf(inn.currentBowler);
    const nextIdx = (currentIdx + 1) % inn.bowlingOrder.length;
    inn.currentBowler = inn.bowlingOrder[nextIdx];
    ensureBowler(inn, inn.currentBowler);
  }

  const eventType = classifyEventType(runsOffBat, extraType, isWicket);
  const commentary =
    input.commentary ??
    buildDeterministicCommentary({
      bowler: bowlerName,
      batter: batterName,
      runsOffBat,
      extraRuns,
      extraType,
      isWicket,
      wicketType,
      dismissedBatter: dismissedName,
      overLabel,
      milestone,
    });

  const ball: BallRecord = {
    eventId: input.eventId,
    matchId: nextState.matchId,
    inningsNumber: inn.inningsNumber,
    seq: input.seq,
    overNumber,
    ballInOver,
    overLabel,
    batter: batterName,
    nonStriker: nonStrikerName,
    bowler: bowlerName,
    runsOffBat: batterRunsAdded,
    extraRuns,
    extraType,
    totalRuns,
    isLegalDelivery,
    isWicket,
    wicketType,
    dismissedBatter: dismissedName,
    eventType,
    milestone,
    commentary,
    commentarySource: input.commentarySource ?? 'deterministic',
    teamRunsAfter: inn.runs,
    teamWicketsAfter: inn.wickets,
    legalBallsAfter: inn.legalBalls,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };

  // Check innings / match completion
  const maxLegalBalls = nextState.maxOvers * 6;
  const chaseAchieved =
    inn.inningsNumber === 2 && nextState.target !== null && inn.runs >= nextState.target;
  const inningsCompleted = inn.wickets >= 10 || inn.legalBalls >= maxLegalBalls || chaseAchieved;
  let matchCompleted = false;

  if (inningsCompleted) {
    inn.isComplete = true;
    if (inn.inningsNumber === 1) {
      nextState.target = inn.runs + 1;
      nextState.currentInnings = 2;
      nextState.runsNeeded = nextState.target;
      nextState.ballsRemaining = maxLegalBalls;
      nextState.requiredRunRate = calculateRunRate(nextState.target, maxLegalBalls);
    } else {
      matchCompleted = true;
      nextState.status = 'completed';
      const target = nextState.target ?? nextState.innings[0].runs + 1;
      if (inn.runs >= target) {
        const wktsLeft = Math.max(0, 10 - inn.wickets);
        nextState.resultSummary = `${inn.battingTeamShort} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
        nextState.runsNeeded = 0;
      } else if (inn.runs === target - 1) {
        nextState.resultSummary = 'Match tied';
        nextState.runsNeeded = 0;
      } else {
        const runMargin = target - 1 - inn.runs;
        nextState.resultSummary = `${nextState.innings[0].battingTeamShort} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
        nextState.runsNeeded = runMargin + 1;
      }
      nextState.ballsRemaining = Math.max(0, maxLegalBalls - inn.legalBalls);
      nextState.requiredRunRate = 0;
    }
  } else if (inn.inningsNumber === 2 && nextState.target !== null) {
    nextState.runsNeeded = Math.max(0, nextState.target - inn.runs);
    nextState.ballsRemaining = Math.max(0, maxLegalBalls - inn.legalBalls);
    nextState.requiredRunRate =
      nextState.ballsRemaining > 0
        ? calculateRunRate(nextState.runsNeeded, nextState.ballsRemaining)
        : 0;
  } else {
    nextState.ballsRemaining = Math.max(0, maxLegalBalls - inn.legalBalls);
  }

  nextState.lastSeq = input.seq;
  nextState.recentBalls = [ball, ...nextState.recentBalls].slice(0, 24);
  nextState.seenEventIds = [...seen, input.eventId].slice(-120);
  nextState.updatedAt = ball.createdAt;

  return {
    applied: true,
    duplicate: false,
    state: nextState,
    ball,
    overCompleted,
    completedOverNumber: overCompleted ? overNumber : undefined,
    completedInningsNumber: overCompleted ? inn.inningsNumber : undefined,
    completedOverRuns,
    inningsCompleted,
    matchCompleted,
  };
}

export function buildOverSummaries(balls: BallRecord[]): OverSummary[] {
  const map = new Map<string, OverSummary>();
  const ordered = [...balls].sort((a, b) => a.seq - b.seq);
  const cumulative = new Map<number, number>();

  for (const ball of ordered) {
    const key = `${ball.inningsNumber}-${ball.overNumber}`;
    let summary = map.get(key);
    if (!summary) {
      summary = {
        inningsNumber: ball.inningsNumber,
        overNumber: ball.overNumber,
        runs: 0,
        wickets: 0,
        cumulativeRuns: cumulative.get(ball.inningsNumber) ?? 0,
        balls: [],
      };
      map.set(key, summary);
    }
    summary.runs += ball.totalRuns;
    if (ball.isWicket) summary.wickets += 1;
    const prevCum = cumulative.get(ball.inningsNumber) ?? 0;
    const nextCum = prevCum + ball.totalRuns;
    cumulative.set(ball.inningsNumber, nextCum);
    summary.cumulativeRuns = nextCum;

    let label = String(ball.totalRuns);
    if (ball.isWicket) label = 'W';
    else if (ball.extraType === 'wide') label = `${ball.extraRuns}Wd`;
    else if (ball.extraType === 'noball') label = `${ball.totalRuns}Nb`;
    else if (ball.extraType === 'bye') label = `${ball.extraRuns}B`;
    else if (ball.extraType === 'legbye') label = `${ball.extraRuns}Lb`;
    else if (ball.runsOffBat === 4) label = '4';
    else if (ball.runsOffBat === 6) label = '6';
    else if (ball.runsOffBat === 0) label = '•';
    summary.balls.push(label);
  }

  return Array.from(map.values()).sort(
    (a, b) => a.inningsNumber - b.inningsNumber || a.overNumber - b.overNumber,
  );
}

export function getShortBallLabel(ball: BallRecord): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return `${ball.extraRuns}Wd`;
  if (ball.extraType === 'noball') return `${ball.totalRuns}Nb`;
  if (ball.extraType === 'bye') return `${ball.extraRuns}B`;
  if (ball.extraType === 'legbye') return `${ball.extraRuns}Lb`;
  return String(ball.runsOffBat);
}
