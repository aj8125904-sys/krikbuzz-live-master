import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('fan'), // 'fan' | 'admin'
  avatarUrl: text('avatar_url'),
  authProvider: text('auth_provider').notNull().default('email'), // 'email' | 'google'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  shortTitle: text('short_title').notNull(),
  series: text('series').notNull(),
  format: text('format').notNull().default('T20'), // 'T20' | 'ODI'
  maxOvers: integer('max_overs').notNull().default(20),
  venue: text('venue').notNull(),
  teamA: text('team_a').notNull(),
  teamAShort: text('team_a_short').notNull(),
  teamAColor: text('team_a_color').notNull().default('#3B82F6'),
  teamB: text('team_b').notNull(),
  teamBShort: text('team_b_short').notNull(),
  teamBColor: text('team_b_color').notNull().default('#F4D35E'),
  status: text('status').notNull().default('live'), // 'live' | 'upcoming' | 'completed'
  sourceType: text('source_type').notNull().default('SIMULATOR'), // 'SIMULATOR' | 'PROVIDER' | 'SEEDED'
  isDemo: boolean('is_demo').notNull().default(false),
  scheduledAt: timestamp('scheduled_at').defaultNow().notNull(),
  currentInnings: integer('current_innings').notNull().default(1),
  tossSummary: text('toss_summary').notNull().default(''),
  resultSummary: text('result_summary').notNull().default(''),
  target: integer('target'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const innings = pgTable(
  'innings',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    battingTeam: text('batting_team').notNull(),
    bowlingTeam: text('bowling_team').notNull(),
    runs: integer('runs').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    extrasJson: jsonb('extras_json').notNull().default({}),
    battingCardJson: jsonb('batting_card_json').notNull().default([]),
    bowlingCardJson: jsonb('bowling_card_json').notNull().default([]),
    fallOfWicketsJson: jsonb('fall_of_wickets_json').notNull().default([]),
    isComplete: boolean('is_complete').notNull().default(false),
    aiSummaryJson: jsonb('ai_summary_json'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('innings_match_num_idx').on(table.matchId, table.inningsNumber)],
);

export const ballEvents = pgTable(
  'ball_events',
  {
    id: serial('id').primaryKey(),
    eventId: text('event_id').notNull().unique(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    seq: integer('seq').notNull(),
    overNumber: integer('over_number').notNull(),
    ballInOver: integer('ball_in_over').notNull(),
    overLabel: text('over_label').notNull(),
    batter: text('batter').notNull(),
    nonStriker: text('non_striker').notNull(),
    bowler: text('bowler').notNull(),
    runsOffBat: integer('runs_off_bat').notNull().default(0),
    extraRuns: integer('extra_runs').notNull().default(0),
    extraType: text('extra_type').notNull().default('none'), // 'none' | 'wide' | 'noball' | 'bye' | 'legbye' | 'penalty'
    totalRuns: integer('total_runs').notNull().default(0),
    isLegalDelivery: boolean('is_legal_delivery').notNull().default(true),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: text('wicket_type'),
    dismissedBatter: text('dismissed_batter'),
    eventType: text('event_type').notNull().default('dot'),
    milestone: text('milestone'),
    commentary: text('commentary').notNull(),
    commentarySource: text('commentary_source').notNull().default('deterministic'),
    teamRunsAfter: integer('team_runs_after').notNull().default(0),
    teamWicketsAfter: integer('team_wickets_after').notNull().default(0),
    legalBallsAfter: integer('legal_balls_after').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('ball_events_match_seq_idx').on(table.matchId, table.seq)],
);

export const matchSnapshots = pgTable('match_snapshots', {
  matchId: text('match_id')
    .primaryKey()
    .references(() => matches.id, { onDelete: 'cascade' }),
  lastSeq: integer('last_seq').notNull().default(0),
  stateJson: jsonb('state_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const predictions = pgTable(
  'predictions',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    inningsNumber: integer('innings_number').notNull(),
    overNumber: integer('over_number').notNull(),
    bucket: text('bucket').notNull(), // '0-5' | '6-10' | '11+'
    actualRuns: integer('actual_runs'),
    actualBucket: text('actual_bucket'),
    pointsAwarded: integer('points_awarded'),
    lockedAt: timestamp('locked_at').defaultNow().notNull(),
    scoredAt: timestamp('scored_at'),
  },
  (table) => [
    uniqueIndex('predictions_unique_user_over_idx').on(
      table.matchId,
      table.userId,
      table.inningsNumber,
      table.overNumber,
    ),
  ],
);

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  matchId: text('match_id')
    .notNull()
    .references(() => matches.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  userName: text('user_name').notNull(),
  userRole: text('user_role').notNull().default('fan'),
  text: text('text').notNull(),
  moderationStatus: text('moderation_status').notNull().default('approved'), // 'approved' | 'blocked' | 'reported' | 'hidden'
  moderationReason: text('moderation_reason'),
  reportCount: integer('report_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: text('actor_id').notNull(),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: jsonb('value_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ---- Normalized Players, Overs, Player Stats & User Preferences ----

export const players = pgTable('players', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  country: text('country').notNull().default('India'),
  teamShort: text('team_short').notNull().default('IND'),
  role: text('role').notNull().default('All-Rounder'), // 'Batter' | 'Bowler' | 'All-Rounder' | 'Wicketkeeper'
  battingStyle: text('batting_style').notNull().default('Right-hand bat'),
  bowlingStyle: text('bowling_style').notNull().default('Right-arm medium'),
  rating: integer('rating').notNull().default(750),
  matchesPlayed: integer('matches_played').notNull().default(40),
  careerRuns: integer('career_runs').notNull().default(950),
  careerWickets: integer('career_wickets').notNull().default(12),
  battingAvg: integer('batting_avg_x10').notNull().default(320), // stored x10 for exact integer math
  strikeRate: integer('strike_rate_x10').notNull().default(1320),
  economy: integer('economy_x100').notNull().default(780),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const overs = pgTable(
  'overs',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    inningsId: integer('innings_id')
      .notNull()
      .references(() => innings.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    overNumber: integer('over_number').notNull(),
    bowlerName: text('bowler_name').notNull(),
    runs: integer('runs').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    isComplete: boolean('is_complete').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('overs_match_inn_over_idx').on(
      table.matchId,
      table.inningsNumber,
      table.overNumber,
    ),
  ],
);

export const playerMatchStats = pgTable(
  'player_match_stats',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    playerId: text('player_id').references(() => players.id, { onDelete: 'set null' }),
    playerName: text('player_name').notNull(),
    teamShort: text('team_short').notNull(),
    runsScored: integer('runs_scored').notNull().default(0),
    ballsFaced: integer('balls_faced').notNull().default(0),
    fours: integer('fours').notNull().default(0),
    sixes: integer('sixes').notNull().default(0),
    isOut: boolean('is_out').notNull().default(false),
    dismissalText: text('dismissal_text').notNull().default(''),
    legalBallsBowled: integer('legal_balls_bowled').notNull().default(0),
    runsConceded: integer('runs_conceded').notNull().default(0),
    wicketsTaken: integer('wickets_taken').notNull().default(0),
    wides: integer('wides').notNull().default(0),
    noBalls: integer('no_balls').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('player_match_stats_unique_idx').on(
      table.matchId,
      table.inningsNumber,
      table.playerName,
    ),
  ],
);

export const userPreferences = pgTable('user_preferences', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  theme: text('theme').notNull().default('dark'), // 'dark' | 'light'
  favoriteTeam: text('favorite_team').notNull().default('MUM'),
  wicketAlerts: boolean('wicket_alerts').notNull().default(true),
  soundEnabled: boolean('sound_enabled').notNull().default(true),
  defaultView: text('default_view').notNull().default('home'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ---- Live Franchise Player Auction (Amounts stored as integer ₹ Lakhs: 100 = ₹1.00 Cr) ----

export const auctionRooms = pgTable('auction_rooms', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  status: text('status').notNull().default('live'), // 'lobby' | 'live' | 'paused' | 'completed'
  currentPlayerId: integer('current_player_id'),
  currentBidLakhs: integer('current_bid_lakhs').notNull().default(0),
  currentBidderTeamId: integer('current_bidder_team_id'),
  minIncrementLakhs: integer('min_increment_lakhs').notNull().default(50),
  timerEndsAt: timestamp('timer_ends_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auctionTeams = pgTable(
  'auction_teams',
  {
    id: serial('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => auctionRooms.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    shortName: text('short_name').notNull(),
    color: text('color').notNull().default('#F5D565'),
    purseTotalLakhs: integer('purse_total_lakhs').notNull().default(10000), // ₹100.00 Cr
    purseRemainingLakhs: integer('purse_remaining_lakhs').notNull().default(10000),
    maxSquadSize: integer('max_squad_size').notNull().default(15),
    ownerUserId: integer('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    ownerName: text('owner_name'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('auction_teams_room_short_idx').on(table.roomId, table.shortName)],
);

export const auctionPlayers = pgTable('auction_players', {
  id: serial('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => auctionRooms.id, { onDelete: 'cascade' }),
  playerRefId: text('player_ref_id').references(() => players.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  country: text('country').notNull().default('India'),
  role: text('role').notNull().default('Batter'),
  categorySet: text('category_set').notNull().default('Batters'),
  bowlingStyle: text('bowling_style').notNull().default('Right-arm medium'),
  basePriceLakhs: integer('base_price_lakhs').notNull().default(200),
  rating: integer('rating').notNull().default(820),
  battingAvg: integer('batting_avg_x10').notNull().default(340),
  strikeRate: integer('strike_rate_x10').notNull().default(1380),
  economy: integer('economy_x100').notNull().default(760),
  wickets: integer('wickets').notNull().default(18),
  matchesPlayed: integer('matches_played').notNull().default(62),
  status: text('status').notNull().default('upcoming'), // 'upcoming' | 'live' | 'sold' | 'unsold'
  soldPriceLakhs: integer('sold_price_lakhs'),
  soldToTeamId: integer('sold_to_team_id').references(() => auctionTeams.id, {
    onDelete: 'set null',
  }),
  lotOrder: integer('lot_order').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auctionBids = pgTable('auction_bids', {
  id: serial('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => auctionRooms.id, { onDelete: 'cascade' }),
  playerId: integer('player_id')
    .notNull()
    .references(() => auctionPlayers.id, { onDelete: 'cascade' }),
  teamId: integer('team_id')
    .notNull()
    .references(() => auctionTeams.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  bidderName: text('bidder_name').notNull(),
  amountLakhs: integer('amount_lakhs').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ---- Leagues, Custom Playing XI Teams & Standings ----

export const leagues = pgTable('leagues', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  format: text('format').notNull().default('T20'), // 'T20' | 'ODI' | 'Test'
  oversDefault: integer('overs_default').notNull().default(2),
  country: text('country').notNull().default('Global'),
  accentColor: text('accent_color').notNull().default('#F5D565'),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customTeams = pgTable('custom_teams', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  leagueId: text('league_id')
    .notNull()
    .references(() => leagues.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  primaryColor: text('primary_color').notNull().default('#3B82F6'),
  secondaryColor: text('secondary_color').notNull().default('#F5D565'),
  homeVenue: text('home_venue').notNull().default('Krikbuzz Arena'),
  playerIdsJson: jsonb('player_ids_json').notNull().default([]),
  isPreset: boolean('is_preset').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const leagueStandings = pgTable(
  'league_standings',
  {
    id: serial('id').primaryKey(),
    leagueId: text('league_id')
      .notNull()
      .references(() => leagues.id, { onDelete: 'cascade' }),
    teamName: text('team_name').notNull(),
    teamShort: text('team_short').notNull(),
    color: text('color').notNull().default('#F5D565'),
    played: integer('played').notNull().default(0),
    won: integer('won').notNull().default(0),
    lost: integer('lost').notNull().default(0),
    tied: integer('tied').notNull().default(0),
    points: integer('points').notNull().default(0),
    runsFor: integer('runs_for').notNull().default(0),
    ballsFor: integer('balls_for').notNull().default(0),
    runsAgainst: integer('runs_against').notNull().default(0),
    ballsAgainst: integer('balls_against').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('league_standings_league_short_idx').on(table.leagueId, table.teamShort)],
);

// ---- 3D Cricket Stadium Game Persisted Sessions ----

export const gameSessions = pgTable('game_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  leagueId: text('league_id').notNull().default('premier-t20'),
  mode: text('mode').notNull().default('chase'), // 'chase' | 'full_match' | 'bowling'
  playerName: text('player_name').notNull(),
  battingTeam: text('batting_team').notNull(),
  bowlingTeam: text('bowling_team').notNull(),
  oversLimit: integer('overs_limit').notNull().default(2),
  runs: integer('runs').notNull().default(0),
  wickets: integer('wickets').notNull().default(0),
  ballsFaced: integer('balls_faced').notNull().default(0),
  fours: integer('fours').notNull().default(0),
  sixes: integer('sixes').notNull().default(0),
  target: integer('target').notNull().default(24),
  won: boolean('won').notNull().default(false),
  resultSummary: text('result_summary').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
