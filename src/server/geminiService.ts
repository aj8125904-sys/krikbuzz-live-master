import { GoogleGenAI } from '@google/genai';
import type { BallRecord, InningsState, MatchSnapshotState } from '../shared/types.ts';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const SECONDARY_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;
const modelCooldownUntil = new Map<string, number>();

function getAiClient(): GoogleGenAI | null {
  const key = process.env['GEMINI_API_KEY']?.trim() || '';
  if (!key) return null;
  if (cachedClient && cachedApiKey === key) return cachedClient;
  cachedApiKey = key;
  cachedClient = new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      retryOptions: { attempts: 1 },
    },
  });
  return cachedClient;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 429 || /429|rate limit|too_many_requests|quota/i.test(msg);
}

async function runGeminiJson(params: {
  preferLite?: boolean;
  systemInstruction: string;
  input: string;
  thinkingLevel: 'minimal' | 'low';
  schema: Record<string, unknown>;
  timeoutMs: number;
}): Promise<string | null> {
  const aiClient = getAiClient();
  if (!aiClient) return null;

  const configuredPrimary = process.env['GEMINI_MODEL']?.trim() || DEFAULT_MODEL;
  const candidates = params.preferLite
    ? [DEFAULT_MODEL]
    : configuredPrimary === DEFAULT_MODEL
      ? [DEFAULT_MODEL, SECONDARY_MODEL]
      : [configuredPrimary, DEFAULT_MODEL];

  const now = Date.now();
  const modelsToTry = candidates.filter((m) => now >= (modelCooldownUntil.get(m) ?? 0));

  for (const model of modelsToTry) {
    try {
      const interaction = await withTimeout(
        aiClient.interactions.create({
          model,
          system_instruction: params.systemInstruction,
          input: params.input,
          generation_config: { thinking_level: params.thinkingLevel },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        }),
        params.timeoutMs,
      );
      const raw = interaction.output_text?.trim();
      if (raw) return raw;
    } catch (err) {
      if (isRateLimitError(err)) {
        modelCooldownUntil.set(model, Date.now() + 5 * 60 * 1000);
        continue;
      }
      throw err;
    }
  }
  return null;
}

const PROFANITY_PATTERNS = [
  /\b(fuck|shit|bastard|bitch|asshole|dickhead|motherfucker|idiot|loser|scam|spammer)\b/i,
  /\b(kill yourself|kys|die\s+you)\b/i,
  /\b(chutiya|madarchod|behenchod|bhosdike|harami)\b/i,
];

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini timeout')), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function generateBallCommentary(
  ball: BallRecord,
  snapshot: MatchSnapshotState,
): Promise<{ commentary: string; source: 'ai' | 'deterministic' }> {
  const aiClient = getAiClient();
  if (!aiClient) {
    return { commentary: ball.commentary, source: 'deterministic' };
  }

  const inn = snapshot.innings[ball.inningsNumber - 1];
  const facts = {
    sourceLabel: snapshot.isDemo ? 'DEMO / SIMULATED' : 'LIVE',
    match: snapshot.shortTitle,
    innings: ball.inningsNumber,
    score: `${ball.teamRunsAfter}/${ball.teamWicketsAfter}`,
    over: ball.overLabel,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    milestone: ball.milestone,
    target: snapshot.target,
    runsNeeded: snapshot.runsNeeded,
    battingTeam: inn?.battingTeamShort ?? snapshot.teamAShort,
  };

  try {
    const raw = await runGeminiJson({
      preferLite: true,
      systemInstruction:
        'You are a concise cricket broadcast commentator. Write exactly ONE punchy sentence (max 22 words) describing ONLY the supplied ball facts. Never invent speeds, shot placements not implied, quotes, or numbers not in the input.',
      input: JSON.stringify(facts),
      thinkingLevel: 'minimal',
      schema: {
        type: 'object',
        properties: {
          line: { type: 'string', description: 'One crisp factual commentary line.' },
        },
        required: ['line'],
      },
      timeoutMs: 6000,
    });
    if (!raw) return { commentary: ball.commentary, source: 'deterministic' };
    const parsed = JSON.parse(raw) as { line?: string };
    const line = parsed.line?.trim();
    if (!line || line.length > 220) {
      return { commentary: ball.commentary, source: 'deterministic' };
    }
    return { commentary: line, source: 'ai' };
  } catch (err) {
    console.warn('AI commentary fallback triggered:', err instanceof Error ? err.message : err);
    return { commentary: ball.commentary, source: 'deterministic' };
  }
}

export async function askTheMatch(
  question: string,
  snapshot: MatchSnapshotState,
  allBalls: BallRecord[],
): Promise<{ answer: string; grounded: boolean; source: 'ai' | 'deterministic' }> {
  const inn = snapshot.innings[snapshot.currentInnings - 1];
  const topScorers = snapshot.innings.flatMap((i) =>
    i.battingCard.map((b) => ({
      team: i.battingTeamShort,
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.strikeRate,
      isOut: b.isOut,
    })),
  );
  topScorers.sort((a, b) => b.runs - a.runs);

  const topBowlers = snapshot.innings.flatMap((i) =>
    i.bowlingCard.map((b) => ({
      team: i.bowlingTeamShort,
      name: b.name,
      wickets: b.wickets,
      runsConceded: b.runsConceded,
      overs: b.overs,
      economy: b.economy,
    })),
  );
  topBowlers.sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  const recentOverRuns = allBalls.slice(-18).map((b) => ({
    over: b.overLabel,
    batter: b.batter,
    bowler: b.bowler,
    runs: b.totalRuns,
    event: b.eventType,
  }));

  const contextObj = {
    sourceLabel: snapshot.isDemo ? 'DEMO / SIMULATED MATCH' : 'LIVE MATCH',
    title: snapshot.title,
    venue: snapshot.venue,
    status: snapshot.status,
    toss: snapshot.tossSummary,
    result: snapshot.resultSummary || 'In progress',
    currentInnings: snapshot.currentInnings,
    battingTeam: inn?.battingTeam,
    score: inn ? `${inn.runs}/${inn.wickets}` : '0/0',
    overs: inn?.overs ?? '0.0',
    runRate: inn?.runRate ?? 0,
    target: snapshot.target,
    runsNeeded: snapshot.runsNeeded,
    ballsRemaining: snapshot.ballsRemaining,
    requiredRunRate: snapshot.requiredRunRate,
    striker: inn?.striker,
    nonStriker: inn?.nonStriker,
    currentBowler: inn?.currentBowler,
    topBatters: topScorers.slice(0, 5),
    topBowlers: topBowlers.slice(0, 5),
    fallOfWickets: inn?.fallOfWickets.slice(-5) ?? [],
    recentDeliveries: recentOverRuns,
    totalBallsRecorded: allBalls.length,
  };

  const aiClient = getAiClient();
  if (!aiClient) {
    return buildDeterministicAnswer(question, contextObj, topScorers, topBowlers);
  }

  try {
    const raw = await runGeminiJson({
      systemInstruction:
        'You are "Ask the Match" for Krikbuzz Live. Answer using ONLY the supplied JSON match facts. Never invent statistics, player histories, weather, injuries, or predictions. If the requested fact is absent from the supplied data, explicitly state that this information is not available in the current match data and set grounded to false. Always note when the match is DEMO / SIMULATED if relevant. Keep responses crisp (2-3 sentences max).',
      input: JSON.stringify({ question: question.slice(0, 300), matchData: contextObj }),
      thinkingLevel: 'minimal',
      schema: {
        type: 'object',
        properties: {
          answer: { type: 'string' },
          grounded: { type: 'boolean' },
        },
        required: ['answer', 'grounded'],
      },
      timeoutMs: 6000,
    });
    if (!raw) return buildDeterministicAnswer(question, contextObj, topScorers, topBowlers);
    const parsed = JSON.parse(raw) as { answer?: string; grounded?: boolean };
    if (!parsed.answer?.trim()) {
      return buildDeterministicAnswer(question, contextObj, topScorers, topBowlers);
    }
    return {
      answer: parsed.answer.trim(),
      grounded: Boolean(parsed.grounded),
      source: 'ai',
    };
  } catch (err) {
    console.warn('Ask the Match fallback triggered:', err instanceof Error ? err.message : err);
    return buildDeterministicAnswer(question, contextObj, topScorers, topBowlers);
  }
}

function buildDeterministicAnswer(
  question: string,
  ctx: Record<string, unknown>,
  topScorers: Array<{ team: string; name: string; runs: number; balls: number }>,
  topBowlers: Array<{ team: string; name: string; wickets: number; runsConceded: number; overs: string }>,
): { answer: string; grounded: boolean; source: 'deterministic' } {
  const q = question.toLowerCase();
  if (q.includes('top scorer') || q.includes('highest') || q.includes('most runs')) {
    const top = topScorers[0];
    if (!top) {
      return {
        answer: 'No batter has recorded runs yet in the stored match data.',
        grounded: true,
        source: 'deterministic',
      };
    }
    return {
      answer: `${top.name} (${top.team}) is currently the top scorer with ${top.runs} runs off ${top.balls} balls (${ctx.sourceLabel}).`,
      grounded: true,
      source: 'deterministic',
    };
  }
  if (q.includes('wicket') || q.includes('bowler') || q.includes('best bowling')) {
    const top = topBowlers[0];
    if (!top) {
      return {
        answer: 'No bowling figures are recorded yet in the stored match data.',
        grounded: true,
        source: 'deterministic',
      };
    }
    return {
      answer: `${top.name} (${top.team}) leads the bowling with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runsConceded} runs in ${top.overs} overs.`,
      grounded: true,
      source: 'deterministic',
    };
  }
  if (q.includes('weather') || q.includes('pitch') || q.includes('injury') || q.includes('career') || q.includes('world cup')) {
    return {
      answer: 'That information is not available in the stored match data. I can only answer questions about the current match scorecard, batters, bowlers, run rate, and recent balls.',
      grounded: false,
      source: 'deterministic',
    };
  }
  if (q.includes('score') || q.includes('rate') || q.includes('target') || q.includes('need')) {
    const targetBit =
      ctx.target !== null && ctx.target !== undefined
        ? ` Target is ${ctx.target}, needing ${ctx.runsNeeded} off ${ctx.ballsRemaining} balls (RRR ${ctx.requiredRunRate}).`
        : '';
    return {
      answer: `${ctx.battingTeam} are ${ctx.score} in ${ctx.overs} overs at a run rate of ${ctx.runRate}.${targetBit} (${ctx.sourceLabel}).`,
      grounded: true,
      source: 'deterministic',
    };
  }
  return {
    answer: `In ${ctx.title} (${ctx.sourceLabel}), ${ctx.battingTeam} are ${ctx.score} in ${ctx.overs} overs (CRR ${ctx.runRate}). Ask about the top scorer, leading bowler, target, or recent deliveries.`,
    grounded: true,
    source: 'deterministic',
  };
}

export async function moderateChatMessage(
  text: string,
): Promise<{ allowed: boolean; reason: string }> {
  const cleaned = text.trim();
  if (!cleaned) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  if (cleaned.length > 300) {
    return { allowed: false, reason: 'Message must be 300 characters or fewer.' };
  }
  if (/https?:\/\/|www\./i.test(cleaned)) {
    return { allowed: false, reason: 'External links are blocked in live fan chat.' };
  }
  for (const pat of PROFANITY_PATTERNS) {
    if (pat.test(cleaned)) {
      return {
        allowed: false,
        reason: 'Message blocked by moderation policy for abusive language.',
      };
    }
  }

  const aiClient = getAiClient();
  if (!aiClient) {
    return { allowed: true, reason: '' };
  }

  try {
    const raw = await runGeminiJson({
      systemInstruction:
        'You are a strict live sports fan chat moderator. Allow enthusiastic banter and cricket cheering. Block hate speech, slurs, harassment, insults calling people worthless/garbage, threats, explicit sexual content, scams, or spam.',
      input: cleaned,
      thinkingLevel: 'minimal',
      schema: {
        type: 'object',
        properties: {
          allowed: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['allowed', 'reason'],
      },
      timeoutMs: 5000,
    });
    if (!raw) return { allowed: true, reason: '' };
    const parsed = JSON.parse(raw) as { allowed?: boolean; reason?: string };
    return {
      allowed: parsed.allowed !== false,
      reason: parsed.reason?.trim() || 'Blocked by moderation policy.',
    };
  } catch {
    return { allowed: true, reason: '' };
  }
}

export async function generateInningsSummary(
  inn: InningsState,
  snapshot: MatchSnapshotState,
): Promise<string[]> {
  const topBat = [...inn.battingCard].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...inn.bowlingCard].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];

  const fallback = [
    `${inn.battingTeamShort} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs (CRR ${inn.runRate}).`,
    topBat
      ? `${topBat.name} top-scored with ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6).`
      : 'No individual batting milestone recorded.',
    topBowl
      ? `${topBowl.name} led the attack with ${topBowl.wickets}/${topBowl.runsConceded} in ${topBowl.overs} overs.`
      : `Extras contributed ${inn.extras.total} runs to the innings total.`,
  ];

  const aiClient = getAiClient();
  if (!aiClient) return fallback;

  try {
    const raw = await runGeminiJson({
      systemInstruction:
        'Summarize a completed cricket innings in exactly 3 crisp bullet strings using ONLY supplied facts. Never invent numbers.',
      input: JSON.stringify({
        battingTeam: inn.battingTeam,
        score: `${inn.runs}/${inn.wickets}`,
        overs: inn.overs,
        runRate: inn.runRate,
        extras: inn.extras.total,
        topBatters: [...inn.battingCard].sort((a, b) => b.runs - a.runs).slice(0, 3),
        topBowlers: [...inn.bowlingCard].sort((a, b) => b.wickets - a.wickets).slice(0, 3),
        sourceLabel: snapshot.isDemo ? 'DEMO / SIMULATED' : 'LIVE',
      }),
      thinkingLevel: 'low',
      schema: {
        type: 'object',
        properties: {
          highlights: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['highlights'],
      },
      timeoutMs: 6500,
    });
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { highlights?: string[] };
    const clean = (parsed.highlights ?? []).filter(Boolean).slice(0, 3);
    return clean.length === 3 ? clean : fallback;
  } catch {
    return fallback;
  }
}
