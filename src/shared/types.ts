export type MatchStatus = 'live' | 'upcoming' | 'completed';
export type MatchSourceType = 'SIMULATOR' | 'PROVIDER' | 'SEEDED';
export type MatchFormat = 'T20' | 'ODI';
export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye' | 'penalty';
export type WicketType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'stumped'
  | 'hit_wicket'
  | 'run_out'
  | 'retired_hurt';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type BallEventType =
  | 'dot'
  | 'single'
  | 'double'
  | 'triple'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'noball'
  | 'bye'
  | 'legbye'
  | 'penalty';

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  total: number;
}

export interface BattingEntry {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText: string;
  strikeRate: number;
  order: number;
}

export interface BowlingEntry {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batter: string;
  bowler: string;
  wicketType: WicketType;
}

export interface PartnershipEntry {
  pair: string;
  batterA: string;
  batterB: string;
  runs: number;
  balls: number;
  startScore: number;
  endScore: number;
  isCurrent: boolean;
}

export interface InningsState {
  inningsNumber: 1 | 2;
  battingTeam: string;
  battingTeamShort: string;
  bowlingTeam: string;
  bowlingTeamShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: ExtrasBreakdown;
  striker: string;
  nonStriker: string;
  currentBowler: string;
  previousBowler: string | null;
  battingOrder: string[];
  bowlingOrder: string[];
  nextBatterIndex: number;
  battingCard: BattingEntry[];
  bowlingCard: BowlingEntry[];
  fallOfWickets: FallOfWicket[];
  partnerships: PartnershipEntry[];
  isComplete: boolean;
  aiSummary?: string[];
}

export interface BallRecord {
  eventId: string;
  matchId: string;
  inningsNumber: 1 | 2;
  seq: number;
  overNumber: number;
  ballInOver: number;
  overLabel: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extraRuns: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatter: string | null;
  eventType: BallEventType;
  milestone: string | null;
  commentary: string;
  commentarySource: 'deterministic' | 'ai';
  teamRunsAfter: number;
  teamWicketsAfter: number;
  legalBallsAfter: number;
  createdAt: string;
}

export interface MatchSnapshotState {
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
  status: MatchStatus;
  sourceType: MatchSourceType;
  isDemo: boolean;
  tossSummary: string;
  resultSummary: string;
  currentInnings: 1 | 2;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  lastSeq: number;
  recentBalls: BallRecord[];
  innings: InningsState[];
  updatedAt: string;
  seenEventIds?: string[];
}

export interface MatchListItem {
  id: string;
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
  status: MatchStatus;
  sourceType: MatchSourceType;
  isDemo: boolean;
  scheduledAt: string;
  currentInnings: number;
  tossSummary: string;
  resultSummary: string;
  target: number | null;
  snapshot: MatchSnapshotState | null;
}

export interface OverSummary {
  inningsNumber: 1 | 2;
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  balls: string[];
}

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  avatarUrl?: string | null;
  authProvider?: string;
}

export interface PredictionRecord {
  id: number;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  lockedAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  userName: string;
  points: number;
  predictionsCount: number;
  exactHits: number;
  adjacentHits: number;
}

export interface ChatMessageRecord {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  userRole: string;
  text: string;
  moderationStatus: string;
  reportCount: number;
  createdAt: string;
}

export interface RankingTeamRow {
  rank: number;
  team: string;
  shortCode: string;
  matches: number;
  points: number;
  rating: number;
}

export interface RankingPlayerRow {
  rank: number;
  name: string;
  team: string;
  role: string;
  rating: number;
}

export interface RankingsPayload {
  sourceLabel: string;
  teams: Record<'T20' | 'ODI' | 'Test', RankingTeamRow[]>;
  batters: Record<'T20' | 'ODI' | 'Test', RankingPlayerRow[]>;
  bowlers: Record<'T20' | 'ODI' | 'Test', RankingPlayerRow[]>;
}

export interface SimulatorStatus {
  enabled: boolean;
  running: boolean;
  intervalMs: number;
  ticksExecuted: number;
  lastTickAt: string | null;
}

export interface UserPreferencesRecord {
  userId: number;
  theme: 'dark' | 'light';
  favoriteTeam: string;
  wicketAlerts: boolean;
  soundEnabled: boolean;
  defaultView: string;
}

export interface PlayerCatalogItem {
  id: string;
  name: string;
  shortName: string;
  country: string;
  teamShort: string;
  role: string;
  battingStyle: string;
  bowlingStyle: string;
  rating: number;
  matchesPlayed: number;
  careerRuns: number;
  careerWickets: number;
  battingAvg: number;
  strikeRate: number;
  economy: number;
}

export interface AuctionTeamState {
  id: number;
  roomId: string;
  name: string;
  shortName: string;
  color: string;
  purseTotalLakhs: number;
  purseRemainingLakhs: number;
  maxSquadSize: number;
  ownerUserId: number | null;
  ownerName: string | null;
  squadCount: number;
}

export interface AuctionPlayerState {
  id: number;
  roomId: string;
  playerRefId: string | null;
  name: string;
  country: string;
  role: string;
  categorySet: string;
  bowlingStyle: string;
  basePriceLakhs: number;
  rating: number;
  battingAvg: number;
  strikeRate: number;
  economy: number;
  wickets: number;
  matchesPlayed: number;
  status: 'upcoming' | 'live' | 'sold' | 'unsold';
  soldPriceLakhs: number | null;
  soldToTeamId: number | null;
  soldToTeamShort?: string | null;
  lotOrder: number;
}

export interface AuctionBidState {
  id: number;
  roomId: string;
  playerId: number;
  teamId: number;
  teamShort: string;
  teamColor: string;
  userId: number | null;
  bidderName: string;
  amountLakhs: number;
  createdAt: string;
}

export interface AuctionRoomSummary {
  id: string;
  title: string;
  status: 'lobby' | 'live' | 'paused' | 'completed';
  teamCount: number;
  soldCount: number;
  totalPlayers: number;
}

export interface AuctionRoomState {
  id: string;
  title: string;
  status: 'lobby' | 'live' | 'paused' | 'completed';
  currentPlayerId: number | null;
  currentBidLakhs: number;
  currentBidderTeamId: number | null;
  minIncrementLakhs: number;
  timerEndsAt: string | null;
  teams: AuctionTeamState[];
  players: AuctionPlayerState[];
  recentBids: AuctionBidState[];
}

export interface LeagueRecord {
  id: string;
  name: string;
  shortName: string;
  format: 'T20' | 'ODI' | 'Test';
  oversDefault: number;
  country: string;
  accentColor: string;
  description: string;
}

export interface CustomTeamRecord {
  id: number;
  userId: number | null;
  leagueId: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  homeVenue: string;
  playerIds: string[];
  isPreset: boolean;
  createdAt: string;
}

export interface LeagueStandingRecord {
  id: number;
  leagueId: string;
  teamName: string;
  teamShort: string;
  color: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
  nrr: number;
}

export interface GameSessionRecord {
  id: number;
  userId: number | null;
  leagueId: string;
  mode: string;
  playerName: string;
  battingTeam: string;
  bowlingTeam: string;
  oversLimit: number;
  runs: number;
  wickets: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  target: number;
  won: boolean;
  resultSummary: string;
  createdAt: string;
}
