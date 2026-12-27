import type {
  AuctionRoomState,
  AuctionRoomSummary,
  BallRecord,
  ChatMessageRecord,
  CustomTeamRecord,
  GameSessionRecord,
  LeaderboardEntry,
  LeagueRecord,
  LeagueStandingRecord,
  MatchListItem,
  PlayerCatalogItem,
  PredictionBucket,
  PredictionRecord,
  RankingsPayload,
  SimulatorStatus,
  UserPreferencesRecord,
  UserProfile,
} from '../shared/types';

// Keep auth Bearer token strictly in memory (never localStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const res = await fetch(path, { ...init, headers, credentials: 'include' });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const retryAfterHeader = res.headers.get('retry-after');
    let retryAfterMs: number | undefined;
    if (retryAfterHeader) {
      const asSeconds = Number(retryAfterHeader);
      if (Number.isFinite(asSeconds) && asSeconds > 0) {
        retryAfterMs = Math.round(asSeconds * 1000);
      } else {
        const asDate = Date.parse(retryAfterHeader);
        if (Number.isFinite(asDate) && asDate > Date.now()) {
          retryAfterMs = asDate - Date.now();
        }
      }
    }
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      retryAfterMs?: number;
    };
    err.status = res.status;
    if (retryAfterMs !== undefined) err.retryAfterMs = retryAfterMs;
    throw err;
  }
  return data;
}

export const api = {
  health: () => apiRequest<{ status: string; provider: string; simulator: SimulatorStatus }>('/api/health'),

  signup: (payload: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginWithGoogleToken: (idToken: string) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),

  session: () => apiRequest<{ user: UserProfile | null }>('/api/auth/session'),

  me: () => apiRequest<{ user: UserProfile }>('/api/auth/me'),

  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  adminStatus: () =>
    apiRequest<{ envPasscodeConfigured: boolean; claimedHashExists: boolean }>(
      '/api/auth/admin-status',
    ),

  claimAdmin: (passcode: string) =>
    apiRequest<{ token: string; user: UserProfile; mode: string }>('/api/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  listMatches: () =>
    apiRequest<{ matches: MatchListItem[]; simulator: SimulatorStatus }>('/api/matches'),

  getMatchDetail: (matchId: string) =>
    apiRequest<{
      match: MatchListItem;
      balls: BallRecord[];
      leaderboard: LeaderboardEntry[];
      chat: ChatMessageRecord[];
      simulator: SimulatorStatus;
    }>(`/api/matches/${encodeURIComponent(matchId)}`),

  getBallsSince: (matchId: string, since: number) =>
    apiRequest<{ balls: BallRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`,
    ),

  submitPrediction: (
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket },
  ) =>
    apiRequest<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  myPredictions: (matchId: string) =>
    apiRequest<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
    ),

  leaderboard: (matchId: string) =>
    apiRequest<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
    ),

  sendChat: (matchId: string, text: string) =>
    apiRequest<{ message: ChatMessageRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
    ),

  reportChat: (matchId: string, msgId: number) =>
    apiRequest<{ reported: boolean }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat/${msgId}/report`,
      { method: 'POST' },
    ),

  askMatch: (matchId: string, question: string) =>
    apiRequest<{ answer: string; grounded: boolean; source: 'ai' | 'deterministic' }>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) },
    ),

  rankings: () => apiRequest<RankingsPayload>('/api/rankings'),

  simulate: (
    matchId: string,
    payload: { action: 'pause' | 'resume' | 'step' | 'reset' | 'speed'; intervalMs?: number },
  ) =>
    apiRequest<{ ok: boolean; simulator: SimulatorStatus; ball: BallRecord | null }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  adminOverview: () =>
    apiRequest<{
      simulator: SimulatorStatus;
      wsClients: number;
      demoClients: number;
      provider: string;
      fixturesCount: number;
      flaggedChat: Array<{
        id: number;
        matchId: string;
        userName: string;
        text: string;
        moderationStatus: string;
        moderationReason: string | null;
        reportCount: number;
        createdAt: string;
      }>;
      auditLogs: Array<{
        id: number;
        actorName: string;
        action: string;
        target: string;
        metadata: Record<string, unknown>;
        createdAt: string;
      }>;
    }>('/api/admin/overview'),

  createFixture: (payload: {
    title: string;
    series: string;
    format: 'T20' | 'ODI';
    venue: string;
    teamA: string;
    teamAShort: string;
    teamB: string;
    teamBShort: string;
    scheduledAt?: string;
  }) =>
    apiRequest<{ match: MatchListItem }>('/api/admin/matches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  moderateChat: (msgId: number, action: 'hide' | 'restore', reason?: string) =>
    apiRequest<{ message: ChatMessageRecord }>(`/api/admin/chat/${msgId}/moderate`, {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    }),

  listPlayers: () => apiRequest<{ players: PlayerCatalogItem[] }>('/api/players'),

  getPreferences: () =>
    apiRequest<{ preferences: UserPreferencesRecord }>('/api/preferences'),

  savePreferences: (payload: Partial<Omit<UserPreferencesRecord, 'userId'>>) =>
    apiRequest<{ preferences: UserPreferencesRecord }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listAuctionRooms: () =>
    apiRequest<{ rooms: AuctionRoomSummary[] }>('/api/auctions'),

  getAuction: (roomId = 'premier-2026') =>
    apiRequest<{ auction: AuctionRoomState }>(`/api/auction/${encodeURIComponent(roomId)}`),

  claimAuctionTeam: (roomId: string, teamId: number) =>
    apiRequest<{ auction: AuctionRoomState }>(
      `/api/auction/${encodeURIComponent(roomId)}/teams/${teamId}/claim`,
      { method: 'POST' },
    ),

  placeAuctionBid: (roomId: string, teamId: number, incrementLakhs?: number) =>
    apiRequest<{ auction: AuctionRoomState }>(
      `/api/auction/${encodeURIComponent(roomId)}/bid`,
      { method: 'POST', body: JSON.stringify({ teamId, incrementLakhs }) },
    ),

  auctionHammer: (
    roomId: string,
    action: 'sell' | 'unsold' | 'next' | 'pause' | 'resume' | 'reset' | 'reauction_unsold' | 'rival_bid',
  ) =>
    apiRequest<{ auction: AuctionRoomState }>(
      `/api/auction/${encodeURIComponent(roomId)}/hammer`,
      { method: 'POST', body: JSON.stringify({ action }) },
    ),

  addAuctionPlayer: (
    roomId: string,
    payload: {
      name: string;
      country: string;
      role: 'Batter' | 'Bowler' | 'All-Rounder' | 'Wicketkeeper';
      basePriceLakhs: number;
      rating: number;
      bowlingStyle?: string;
    },
  ) =>
    apiRequest<{ auction: AuctionRoomState }>(
      `/api/auction/${encodeURIComponent(roomId)}/players`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  listLeagues: () =>
    apiRequest<{ leagues: LeagueRecord[] }>('/api/leagues'),

  listLeagueTeams: (leagueId: string) =>
    apiRequest<{ teams: CustomTeamRecord[] }>(`/api/leagues/${encodeURIComponent(leagueId)}/teams`),

  createCustomTeam: (
    leagueId: string,
    payload: {
      name: string;
      shortName: string;
      primaryColor: string;
      secondaryColor: string;
      homeVenue: string;
      playerIds: string[];
    },
  ) =>
    apiRequest<{ team: CustomTeamRecord }>(`/api/leagues/${encodeURIComponent(leagueId)}/teams`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCustomTeam: (teamId: number) =>
    apiRequest<{ deleted: boolean }>(`/api/teams/${teamId}`, { method: 'DELETE' }),

  getLeagueStandings: (leagueId: string) =>
    apiRequest<{ standings: LeagueStandingRecord[] }>(`/api/leagues/${encodeURIComponent(leagueId)}/standings`),

  listGameSessions: () =>
    apiRequest<{ sessions: GameSessionRecord[] }>('/api/arcade/sessions'),

  saveGameSession: (payload: Omit<GameSessionRecord, 'id' | 'userId' | 'createdAt'>) =>
    apiRequest<{ session: GameSessionRecord }>('/api/arcade/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
