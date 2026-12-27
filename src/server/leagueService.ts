import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { customTeams, leagues, leagueStandings } from '../db/schema.ts';
import type {
  CustomTeamRecord,
  LeagueRecord,
  LeagueStandingRecord,
} from '../shared/types.ts';

export const SEED_LEAGUES: Array<LeagueRecord> = [
  {
    id: 'premier-t20',
    name: 'Indian Premier T20 League',
    shortName: 'IPTL',
    format: 'T20',
    oversDefault: 2,
    country: 'India',
    accentColor: '#F5D565',
    description: 'High-scoring franchise T20 league under packed floodlit bowls.',
  },
  {
    id: 'world-cup-odi',
    name: 'World Cricket Cup',
    shortName: 'WCC',
    format: 'ODI',
    oversDefault: 5,
    country: 'Global',
    accentColor: '#3B82F6',
    description: 'Top international nations battling across classic global venues.',
  },
  {
    id: 'big-smash-t20',
    name: 'Aussie Big Smash T20',
    shortName: 'BST',
    format: 'T20',
    oversDefault: 2,
    country: 'Australia',
    accentColor: '#10B981',
    description: 'Fast, bouncy pitches favoring pace bowlers and power hitters.',
  },
  {
    id: 'champions-trophy',
    name: 'Champions Trophy',
    shortName: 'CT',
    format: 'ODI',
    oversDefault: 5,
    country: 'England',
    accentColor: '#A78BFA',
    description: 'Knockout intensity with swinging new balls and green seam tracks.',
  },
  {
    id: 'world-test-championship',
    name: 'World Test Championship',
    shortName: 'WTC',
    format: 'Test',
    oversDefault: 5,
    country: 'Global',
    accentColor: '#F43F5E',
    description: 'Tactical red-ball style duels with sharp spin and disciplined bowling.',
  },
  {
    id: 'auction-franchise',
    name: 'My Auction Franchise League',
    shortName: 'AFL',
    format: 'T20',
    oversDefault: 2,
    country: 'India',
    accentColor: '#FB923C',
    description: 'Take the franchise squad you bought in the Live Auction onto the 3D field.',
  },
];

const SEED_PRESET_TEAMS: Array<{
  leagueId: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  homeVenue: string;
  playerIds: string[];
}> = [
  // Indian Premier T20 League
  {
    leagueId: 'premier-t20',
    name: 'Mumbai Mavericks',
    shortName: 'MUM',
    primaryColor: '#2563EB',
    secondaryColor: '#F5D565',
    homeVenue: 'Wankhede Stadium, Mumbai',
    playerIds: [
      'p-aarav-sharma', 'p-ishaan-verma', 'p-rohan-kulkarni', 'p-kabir-nair',
      'p-devansh-patel', 'p-samarth-rao', 'p-arjun-menon', 'p-pranav-iyer',
      'p-anirudh-bose', 'p-nikhil-deshmukh', 'p-yashwant-gill',
    ],
  },
  {
    leagueId: 'premier-t20',
    name: 'Bengaluru Strikers',
    shortName: 'BLR',
    primaryColor: '#E11D48',
    secondaryColor: '#F5D565',
    homeVenue: 'M. Chinnaswamy Stadium',
    playerIds: [
      'p-siddharth-reddy', 'p-karan-malhotra', 'p-vikram-shetty', 'p-karthik-gowda',
      'p-zoyaib-khan', 'p-harpreet-singh', 'p-deepak-chawla', 'p-rishabh-tiwari',
      'p-manav-kapoor', 'p-tanmay-kulkarni', 'p-cameron-blake',
    ],
  },
  {
    leagueId: 'premier-t20',
    name: 'Indigo Royals',
    shortName: 'INDG',
    primaryColor: '#6D28D9',
    secondaryColor: '#DCF29B',
    homeVenue: 'Sawai Mansingh Stadium',
    playerIds: [
      'p-liam-hartley', 'p-ethan-marsh', 'p-kane-henderson', 'p-hasan-farooq',
      'p-dinesh-perera', 'p-tarun-bhatia', 'p-rahul-sethi', 'p-sanjay-mehta',
      'p-marcus-reed', 'p-kusal-silva', 'p-ben-whitaker',
    ],
  },
  {
    leagueId: 'premier-t20',
    name: 'Chennai Super Knights',
    shortName: 'CSK',
    primaryColor: '#EAB308',
    secondaryColor: '#1E3A8A',
    homeVenue: 'M. A. Chidambaram Stadium',
    playerIds: [
      'p-harsh-joshi', 'p-mitchell-cole', 'p-ravindra-jade', 'p-shane-pollard',
      'p-wanindu-fernando', 'p-fawad-malik', 'p-aditya-nene', 'p-kagiso-mokoena',
      'p-tom-fletcher', 'p-arjun-menon', 'p-nikhil-deshmukh',
    ],
  },
  {
    leagueId: 'premier-t20',
    name: 'Delhi Capitals X',
    shortName: 'DEL',
    primaryColor: '#0284C7',
    secondaryColor: '#EF4444',
    homeVenue: 'Arun Jaitley Stadium',
    playerIds: [
      'p-kabir-nair', 'p-harry-brooks', 'p-tristan-stokes', 'p-shaheen-afridi-x',
      'p-kuldeep-sain', 'p-axar-solanki', 'p-quinton-boucher', 'p-glenn-turner-x',
      'p-josh-alvarez', 'p-anirudh-bose', 'p-aditya-nene',
    ],
  },
  {
    leagueId: 'premier-t20',
    name: 'Crimson Falcons',
    shortName: 'CRM',
    primaryColor: '#BE123C',
    secondaryColor: '#FDE68A',
    homeVenue: 'Rajiv Gandhi Intl Stadium',
    playerIds: [
      'p-nicholas-ray', 'p-andre-carter', 'p-pat-hayes', 'p-david-miller-x',
      'p-trent-walker', 'p-zoyaib-khan', 'p-dinesh-perera', 'p-tarun-bhatia',
      'p-samarth-rao', 'p-kusal-silva', 'p-shakib-hasan-x',
    ],
  },

  // World Cricket Cup
  {
    leagueId: 'world-cup-odi',
    name: 'India XI',
    shortName: 'IND',
    primaryColor: '#2563EB',
    secondaryColor: '#F59E0B',
    homeVenue: 'Narendra Modi Stadium',
    playerIds: [
      'p-aarav-sharma', 'p-siddharth-reddy', 'p-ishaan-verma', 'p-vikram-shetty',
      'p-rohan-kulkarni', 'p-ravindra-jade', 'p-arjun-menon', 'p-harpreet-singh',
      'p-kuldeep-sain', 'p-axar-solanki', 'p-pranav-iyer',
    ],
  },
  {
    leagueId: 'world-cup-odi',
    name: 'Australia XI',
    shortName: 'AUS',
    primaryColor: '#EAB308',
    secondaryColor: '#15803D',
    homeVenue: 'Melbourne Cricket Ground',
    playerIds: [
      'p-ethan-marsh', 'p-mitchell-cole', 'p-cameron-blake', 'p-pat-hayes',
      'p-glenn-turner-x', 'p-marcus-reed', 'p-josh-alvarez', 'p-liam-hartley',
      'p-ben-whitaker', 'p-kane-henderson', 'p-tom-fletcher',
    ],
  },
  {
    leagueId: 'world-cup-odi',
    name: 'England XI',
    shortName: 'ENG',
    primaryColor: '#1D4ED8',
    secondaryColor: '#E11D48',
    homeVenue: "Lord's Cricket Ground",
    playerIds: [
      'p-liam-hartley', 'p-harry-brooks', 'p-ben-whitaker', 'p-tom-fletcher',
      'p-marcus-reed', 'p-cameron-blake', 'p-tristan-stokes', 'p-kagiso-mokoena',
      'p-trent-walker', 'p-quinton-boucher', 'p-pat-hayes',
    ],
  },
  {
    leagueId: 'world-cup-odi',
    name: 'South Africa XI',
    shortName: 'SA',
    primaryColor: '#16A34A',
    secondaryColor: '#FACC15',
    homeVenue: 'Wanderers Stadium, Joburg',
    playerIds: [
      'p-quinton-boucher', 'p-david-miller-x', 'p-tristan-stokes', 'p-kagiso-mokoena',
      'p-marcus-reed', 'p-kane-henderson', 'p-trent-walker', 'p-glenn-turner-x',
      'p-andre-carter', 'p-nicholas-ray', 'p-josh-alvarez',
    ],
  },

  // Aussie Big Smash
  {
    leagueId: 'big-smash-t20',
    name: 'Melbourne Stars X',
    shortName: 'MEL',
    primaryColor: '#10B981',
    secondaryColor: '#111827',
    homeVenue: 'MCG, Melbourne',
    playerIds: [
      'p-ethan-marsh', 'p-glenn-turner-x', 'p-mitchell-cole', 'p-pat-hayes',
      'p-cameron-blake', 'p-josh-alvarez', 'p-marcus-reed', 'p-ben-whitaker',
      'p-tom-fletcher', 'p-zoyaib-khan', 'p-trent-walker',
    ],
  },
  {
    leagueId: 'big-smash-t20',
    name: 'Sydney Sixers X',
    shortName: 'SYD',
    primaryColor: '#EC4899',
    secondaryColor: '#1F2937',
    homeVenue: 'SCG, Sydney',
    playerIds: [
      'p-liam-hartley', 'p-harry-brooks', 'p-andre-carter', 'p-nicholas-ray',
      'p-wanindu-fernando', 'p-shaheen-afridi-x', 'p-kagiso-mokoena', 'p-dinesh-perera',
      'p-kusal-silva', 'p-devansh-patel', 'p-karan-malhotra',
    ],
  },

  // Champions Trophy
  {
    leagueId: 'champions-trophy',
    name: 'New Zealand XI',
    shortName: 'NZ',
    primaryColor: '#334155',
    secondaryColor: '#E2E8F0',
    homeVenue: 'Eden Park, Auckland',
    playerIds: [
      'p-kane-henderson', 'p-trent-walker', 'p-glenn-turner-x', 'p-mitchell-cole',
      'p-ben-whitaker', 'p-quinton-boucher', 'p-pat-hayes', 'p-cameron-blake',
      'p-tom-fletcher', 'p-ethan-marsh', 'p-marcus-reed',
    ],
  },
  {
    leagueId: 'champions-trophy',
    name: 'Pakistan XI',
    shortName: 'PAK',
    primaryColor: '#15803D',
    secondaryColor: '#FDE047',
    homeVenue: 'Gaddafi Stadium, Lahore',
    playerIds: [
      'p-fawad-malik', 'p-hasan-farooq', 'p-shaheen-afridi-x', 'p-zoyaib-khan',
      'p-shakib-hasan-x', 'p-dinesh-perera', 'p-kusal-silva', 'p-wanindu-fernando',
      'p-aditya-nene', 'p-rahul-sethi', 'p-tarun-bhatia',
    ],
  },

  // World Test Championship
  {
    leagueId: 'world-test-championship',
    name: 'India Test XI',
    shortName: 'INDT',
    primaryColor: '#1D4ED8',
    secondaryColor: '#FFFDF5',
    homeVenue: 'Eden Gardens, Kolkata',
    playerIds: [
      'p-aarav-sharma', 'p-siddharth-reddy', 'p-ishaan-verma', 'p-vikram-shetty',
      'p-ravindra-jade', 'p-axar-solanki', 'p-arjun-menon', 'p-harpreet-singh',
      'p-kuldeep-sain', 'p-pranav-iyer', 'p-rohan-kulkarni',
    ],
  },
  {
    leagueId: 'world-test-championship',
    name: 'Australia Test XI',
    shortName: 'AUST',
    primaryColor: '#CA8A04',
    secondaryColor: '#FFFDF5',
    homeVenue: 'The Gabba, Brisbane',
    playerIds: [
      'p-ethan-marsh', 'p-pat-hayes', 'p-mitchell-cole', 'p-josh-alvarez',
      'p-cameron-blake', 'p-marcus-reed', 'p-glenn-turner-x', 'p-kane-henderson',
      'p-tom-fletcher', 'p-ben-whitaker', 'p-liam-hartley',
    ],
  },

  // Auction Franchise League fallback preset
  {
    leagueId: 'auction-franchise',
    name: 'Indigo All-Stars',
    shortName: 'IAST',
    primaryColor: '#4F46E5',
    secondaryColor: '#F5D565',
    homeVenue: 'Mood Indigo Arena',
    playerIds: [
      'p-aarav-sharma', 'p-nicholas-ray', 'p-andre-carter', 'p-rohan-kulkarni',
      'p-zoyaib-khan', 'p-arjun-menon', 'p-shaheen-afridi-x', 'p-kagiso-mokoena',
      'p-vikram-shetty', 'p-harry-brooks', 'p-wanindu-fernando',
    ],
  },
  {
    leagueId: 'auction-franchise',
    name: 'Crimson Challenger XI',
    shortName: 'CRMX',
    primaryColor: '#E11D48',
    secondaryColor: '#FDE68A',
    homeVenue: 'Krikbuzz Stadium',
    playerIds: [
      'p-siddharth-reddy', 'p-david-miller-x', 'p-tristan-stokes', 'p-ethan-marsh',
      'p-ravindra-jade', 'p-pat-hayes', 'p-trent-walker', 'p-harpreet-singh',
      'p-quinton-boucher', 'p-glenn-turner-x', 'p-kuldeep-sain',
    ],
  },
];

let leaguesSeeded = false;

export async function ensureLeaguesSeeded(): Promise<void> {
  if (leaguesSeeded) return;
  for (const lg of SEED_LEAGUES) {
    await db
      .insert(leagues)
      .values({
        id: lg.id,
        name: lg.name,
        shortName: lg.shortName,
        format: lg.format,
        oversDefault: lg.oversDefault,
        country: lg.country,
        accentColor: lg.accentColor,
        description: lg.description,
      })
      .onConflictDoNothing();
  }

  const existingPresets = await db
    .select({ id: customTeams.id, leagueId: customTeams.leagueId, shortName: customTeams.shortName })
    .from(customTeams)
    .where(eq(customTeams.isPreset, true));

  const presetKeys = new Set(existingPresets.map((t) => `${t.leagueId}:${t.shortName}`));

  for (const team of SEED_PRESET_TEAMS) {
    const key = `${team.leagueId}:${team.shortName}`;
    if (!presetKeys.has(key)) {
      await db.insert(customTeams).values({
        userId: null,
        leagueId: team.leagueId,
        name: team.name,
        shortName: team.shortName,
        primaryColor: team.primaryColor,
        secondaryColor: team.secondaryColor,
        homeVenue: team.homeVenue,
        playerIdsJson: team.playerIds,
        isPreset: true,
      });
    }

    await db
      .insert(leagueStandings)
      .values({
        leagueId: team.leagueId,
        teamName: team.name,
        teamShort: team.shortName,
        color: team.primaryColor,
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        points: 0,
        runsFor: 0,
        ballsFor: 0,
        runsAgainst: 0,
        ballsAgainst: 0,
      })
      .onConflictDoNothing();
  }

  leaguesSeeded = true;
}

export async function listLeagues(): Promise<LeagueRecord[]> {
  await ensureLeaguesSeeded();
  const rows = await db.select().from(leagues).orderBy(asc(leagues.createdAt));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shortName: r.shortName,
    format: (r.format as LeagueRecord['format']) || 'T20',
    oversDefault: r.oversDefault,
    country: r.country,
    accentColor: r.accentColor,
    description: r.description,
  }));
}

export async function listTeamsForLeague(leagueId?: string, userId?: number | null): Promise<CustomTeamRecord[]> {
  await ensureLeaguesSeeded();
  const rows = leagueId
    ? await db
        .select()
        .from(customTeams)
        .where(eq(customTeams.leagueId, leagueId))
        .orderBy(asc(customTeams.isPreset), asc(customTeams.name))
    : await db.select().from(customTeams).orderBy(asc(customTeams.leagueId), asc(customTeams.name));

  // Filter so users see all presets + their own custom teams (or all public presets if logged out)
  return rows
    .filter((r) => r.isPreset || (userId && r.userId === userId) || r.userId === null)
    .map((r) => ({
      id: r.id,
      userId: r.userId,
      leagueId: r.leagueId,
      name: r.name,
      shortName: r.shortName,
      primaryColor: r.primaryColor,
      secondaryColor: r.secondaryColor,
      homeVenue: r.homeVenue,
      playerIds: Array.isArray(r.playerIdsJson) ? (r.playerIdsJson as string[]) : [],
      isPreset: r.isPreset,
      createdAt: r.createdAt.toISOString(),
    }));
}

export async function createCustomTeam(input: {
  userId: number | null;
  leagueId: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  homeVenue: string;
  playerIds: string[];
}): Promise<CustomTeamRecord> {
  await ensureLeaguesSeeded();
  const cleanShort = input.shortName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'CTM';

  const [created] = await db
    .insert(customTeams)
    .values({
      userId: input.userId,
      leagueId: input.leagueId,
      name: input.name,
      shortName: cleanShort,
      primaryColor: input.primaryColor,
      secondaryColor: input.secondaryColor,
      homeVenue: input.homeVenue,
      playerIdsJson: input.playerIds.slice(0, 15),
      isPreset: false,
    })
    .returning();

  await db
    .insert(leagueStandings)
    .values({
      leagueId: input.leagueId,
      teamName: created.name,
      teamShort: created.shortName,
      color: created.primaryColor,
    })
    .onConflictDoNothing();

  return {
    id: created.id,
    userId: created.userId,
    leagueId: created.leagueId,
    name: created.name,
    shortName: created.shortName,
    primaryColor: created.primaryColor,
    secondaryColor: created.secondaryColor,
    homeVenue: created.homeVenue,
    playerIds: Array.isArray(created.playerIdsJson) ? (created.playerIdsJson as string[]) : [],
    isPreset: created.isPreset,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function deleteCustomTeam(teamId: number, userId: number, isAdmin: boolean): Promise<boolean> {
  const [team] = await db.select().from(customTeams).where(eq(customTeams.id, teamId)).limit(1);
  if (!team || team.isPreset) return false;
  if (team.userId !== userId && !isAdmin) {
    throw Object.assign(new Error('You can only delete your own custom teams.'), { status: 403 });
  }
  await db.delete(customTeams).where(eq(customTeams.id, teamId));
  return true;
}

function computeNrr(runsFor: number, ballsFor: number, runsAgainst: number, ballsAgainst: number): number {
  const rrFor = ballsFor > 0 ? (runsFor * 6) / ballsFor : 0;
  const rrAgainst = ballsAgainst > 0 ? (runsAgainst * 6) / ballsAgainst : 0;
  return Number((rrFor - rrAgainst).toFixed(3));
}

export async function getLeagueStandings(leagueId: string): Promise<LeagueStandingRecord[]> {
  await ensureLeaguesSeeded();
  const rows = await db
    .select()
    .from(leagueStandings)
    .where(eq(leagueStandings.leagueId, leagueId))
    .orderBy(desc(leagueStandings.points), desc(leagueStandings.won));

  return rows
    .map((r) => ({
      id: r.id,
      leagueId: r.leagueId,
      teamName: r.teamName,
      teamShort: r.teamShort,
      color: r.color,
      played: r.played,
      won: r.won,
      lost: r.lost,
      tied: r.tied,
      points: r.points,
      runsFor: r.runsFor,
      ballsFor: r.ballsFor,
      runsAgainst: r.runsAgainst,
      ballsAgainst: r.ballsAgainst,
      nrr: computeNrr(r.runsFor, r.ballsFor, r.runsAgainst, r.ballsAgainst),
    }))
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won);
}

export async function recordLeagueMatchResult(params: {
  leagueId: string;
  battingTeam: string;
  bowlingTeam: string;
  runsScored: number;
  ballsFaced: number;
  target: number;
  oversLimit: number;
  won: boolean;
  mode?: string;
}): Promise<void> {
  await ensureLeaguesSeeded();
  const batShort = params.battingTeam.toUpperCase().slice(0, 6);
  const bowlShort = params.bowlingTeam.toUpperCase().slice(0, 6);
  const isTie = params.runsScored === params.target - 1;
  const bowlRuns = Math.max(1, params.target - 1);
  const bowlBalls = params.oversLimit * 6;

  const upsertTeam = async (
    short: string,
    isWinner: boolean,
    rf: number,
    bf: number,
    ra: number,
    ba: number,
  ) => {
    const [existing] = await db
      .select()
      .from(leagueStandings)
      .where(and(eq(leagueStandings.leagueId, params.leagueId), eq(leagueStandings.teamShort, short)))
      .limit(1);

    if (!existing) {
      await db.insert(leagueStandings).values({
        leagueId: params.leagueId,
        teamName: short,
        teamShort: short,
        color: '#F5D565',
        played: 1,
        won: isTie ? 0 : isWinner ? 1 : 0,
        lost: isTie ? 0 : isWinner ? 0 : 1,
        tied: isTie ? 1 : 0,
        points: isTie ? 1 : isWinner ? 2 : 0,
        runsFor: rf,
        ballsFor: bf,
        runsAgainst: ra,
        ballsAgainst: ba,
      });
    } else {
      await db
        .update(leagueStandings)
        .set({
          played: existing.played + 1,
          won: existing.won + (isTie ? 0 : isWinner ? 1 : 0),
          lost: existing.lost + (isTie ? 0 : isWinner ? 0 : 1),
          tied: existing.tied + (isTie ? 1 : 0),
          points: existing.points + (isTie ? 1 : isWinner ? 2 : 0),
          runsFor: existing.runsFor + rf,
          ballsFor: existing.ballsFor + bf,
          runsAgainst: existing.runsAgainst + ra,
          ballsAgainst: existing.ballsAgainst + ba,
          updatedAt: new Date(),
        })
        .where(eq(leagueStandings.id, existing.id));
    }
  };

  const isBowlingUserMode = params.mode === 'bowl_challenge' || params.mode === 'bowling';
  const battingTeamWon = !isTie && (isBowlingUserMode ? !params.won : params.won);
  const bowlingTeamWon = !isTie && !battingTeamWon;

  await upsertTeam(batShort, battingTeamWon, params.runsScored, params.ballsFaced, bowlRuns, bowlBalls);
  await upsertTeam(bowlShort, bowlingTeamWon, bowlRuns, bowlBalls, params.runsScored, params.ballsFaced);
}
