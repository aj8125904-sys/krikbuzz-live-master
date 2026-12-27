import crypto from 'node:crypto';
import { and, asc, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { db, isTransientDbError, withDbRetry } from '../db/index.ts';
import {
  auditLogs,
  ballEvents,
  chatMessages,
  innings as inningsTable,
  matches,
  matchSnapshots,
  predictions,
} from '../db/schema.ts';
import {
  applyBallDelivery,
  scorePrediction,
  type DeliveryInput,
} from '../lib/cricketEngine.ts';
import type {
  BallRecord,
  ChatMessageRecord,
  ExtraType,
  LeaderboardEntry,
  MatchListItem,
  MatchSnapshotState,
  PredictionBucket,
  SimulatorStatus,
  WicketType,
} from '../shared/types.ts';
import { broadcastBus } from './broadcastBus.ts';
import { generateBallCommentary, generateInningsSummary } from './geminiService.ts';
import {
  createSeededDemoSnapshot,
  DEMO_MATCH_ID,
  SAMPLE_FIXTURES,
} from './seedData.ts';

function rowToBallRecord(row: typeof ballEvents.$inferSelect): BallRecord {
  return {
    eventId: row.eventId,
    matchId: row.matchId,
    inningsNumber: row.inningsNumber === 2 ? 2 : 1,
    seq: row.seq,
    overNumber: row.overNumber,
    ballInOver: row.ballInOver,
    overLabel: row.overLabel,
    batter: row.batter,
    nonStriker: row.nonStriker,
    bowler: row.bowler,
    runsOffBat: row.runsOffBat,
    extraRuns: row.extraRuns,
    extraType: row.extraType as ExtraType,
    totalRuns: row.totalRuns,
    isLegalDelivery: row.isLegalDelivery,
    isWicket: row.isWicket,
    wicketType: (row.wicketType as WicketType | null) ?? null,
    dismissedBatter: row.dismissedBatter ?? null,
    eventType: row.eventType as BallRecord['eventType'],
    milestone: row.milestone ?? null,
    commentary: row.commentary,
    commentarySource: row.commentarySource === 'ai' ? 'ai' : 'deterministic',
    teamRunsAfter: row.teamRunsAfter,
    teamWicketsAfter: row.teamWicketsAfter,
    legalBallsAfter: row.legalBallsAfter,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function logAudit(
  actorId: string,
  actorName: string,
  action: string,
  target: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId,
      actorName,
      action,
      target,
      metadataJson: metadata,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

let seedPromise: Promise<void> | null = null;
let seeded = false;

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const existingDemo = await db
        .select({ id: matches.id })
        .from(matches)
        .where(eq(matches.id, DEMO_MATCH_ID))
        .limit(1);

      if (existingDemo.length === 0) {
        let demoState = createSeededDemoSnapshot();
        await db
          .insert(matches)
          .values({
            id: demoState.matchId,
            title: demoState.title,
            shortTitle: demoState.shortTitle,
            series: demoState.series,
            format: demoState.format,
            maxOvers: demoState.maxOvers,
            venue: demoState.venue,
            teamA: demoState.teamA,
            teamAShort: demoState.teamAShort,
            teamAColor: demoState.teamAColor,
            teamB: demoState.teamB,
            teamBShort: demoState.teamBShort,
            teamBColor: demoState.teamBColor,
            status: 'live',
            sourceType: 'SIMULATOR',
            isDemo: true,
            currentInnings: 1,
            tossSummary: demoState.tossSummary,
            resultSummary: '',
          })
          .onConflictDoNothing();

        // Seed 14 realistic opening balls through the deterministic engine
        const openingDeliveries: Array<Omit<DeliveryInput, 'eventId' | 'seq'>> = [
          { runsOffBat: 0 },
          { runsOffBat: 4 },
          { runsOffBat: 1 },
          { extraType: 'wide', extraRuns: 1 },
          { runsOffBat: 2 },
          { runsOffBat: 0 },
          { runsOffBat: 6 },
          { runsOffBat: 1 },
          { isWicket: true, wicketType: 'caught', dismissedBatter: 'striker' },
          { runsOffBat: 0 },
          { runsOffBat: 4 },
          { extraType: 'legbye', extraRuns: 1 },
          { runsOffBat: 1 },
          { runsOffBat: 4 },
        ];

        const insertedBalls: typeof ballEvents.$inferInsert[] = [];
        const prior: BallRecord[] = [];
        for (let i = 0; i < openingDeliveries.length; i++) {
          const seq = i + 1;
          const res = applyBallDelivery(
            demoState,
            {
              eventId: `seed-demo-${seq}`,
              seq,
              ...openingDeliveries[i],
              createdAt: new Date(Date.now() - (openingDeliveries.length - i) * 3000).toISOString(),
            },
            prior,
          );
          if (res.applied && res.ball) {
            demoState = res.state;
            prior.push(res.ball);
            insertedBalls.push({
              eventId: res.ball.eventId,
              matchId: res.ball.matchId,
              inningsNumber: res.ball.inningsNumber,
              seq: res.ball.seq,
              overNumber: res.ball.overNumber,
              ballInOver: res.ball.ballInOver,
              overLabel: res.ball.overLabel,
              batter: res.ball.batter,
              nonStriker: res.ball.nonStriker,
              bowler: res.ball.bowler,
              runsOffBat: res.ball.runsOffBat,
              extraRuns: res.ball.extraRuns,
              extraType: res.ball.extraType,
              totalRuns: res.ball.totalRuns,
              isLegalDelivery: res.ball.isLegalDelivery,
              isWicket: res.ball.isWicket,
              wicketType: res.ball.wicketType,
              dismissedBatter: res.ball.dismissedBatter,
              eventType: res.ball.eventType,
              milestone: res.ball.milestone,
              commentary: res.ball.commentary,
              commentarySource: res.ball.commentarySource,
              teamRunsAfter: res.ball.teamRunsAfter,
              teamWicketsAfter: res.ball.teamWicketsAfter,
              legalBallsAfter: res.ball.legalBallsAfter,
              createdAt: new Date(res.ball.createdAt),
            });
          }
        }

        for (const inn of demoState.innings) {
          await db
            .insert(inningsTable)
            .values({
              matchId: DEMO_MATCH_ID,
              inningsNumber: inn.inningsNumber,
              battingTeam: inn.battingTeam,
              bowlingTeam: inn.bowlingTeam,
              runs: inn.runs,
              wickets: inn.wickets,
              legalBalls: inn.legalBalls,
              extrasJson: inn.extras,
              battingCardJson: inn.battingCard,
              bowlingCardJson: inn.bowlingCard,
              fallOfWicketsJson: inn.fallOfWickets,
              isComplete: inn.isComplete,
            })
            .onConflictDoNothing();
        }

        if (insertedBalls.length > 0) {
          await db.insert(ballEvents).values(insertedBalls).onConflictDoNothing();
        }

        await db
          .insert(matchSnapshots)
          .values({
            matchId: DEMO_MATCH_ID,
            lastSeq: demoState.lastSeq,
            stateJson: demoState,
          })
          .onConflictDoNothing();
      }

      // Seed clearly labeled sample upcoming & completed fixtures
      for (const fix of SAMPLE_FIXTURES) {
        await db
          .insert(matches)
          .values({
            id: fix.id,
            title: fix.title,
            shortTitle: fix.shortTitle,
            series: fix.series,
            format: fix.format,
            maxOvers: fix.maxOvers,
            venue: fix.venue,
            teamA: fix.teamA,
            teamAShort: fix.teamAShort,
            teamAColor: fix.teamAColor,
            teamB: fix.teamB,
            teamBShort: fix.teamBShort,
            teamBColor: fix.teamBColor,
            status: fix.status,
            sourceType: fix.sourceType,
            isDemo: fix.isDemo,
            scheduledAt: new Date(Date.now() + fix.scheduledAtOffsetHours * 3600_000),
            currentInnings: fix.status === 'completed' ? 2 : 1,
            tossSummary: fix.tossSummary,
            resultSummary: fix.resultSummary,
            target: fix.target,
          })
          .onConflictDoNothing();
      }

      seeded = true;
    } catch (error) {
      console.error('Database seed failed:', error);
      seedPromise = null;
      throw new Error('Failed to initialize match data.', { cause: error });
    }
  })();

  return seedPromise;
}

export async function listMatches(): Promise<MatchListItem[]> {
  await ensureSeeded();
  const [rows, snaps] = await withDbRetry(() =>
    Promise.all([
      db.select().from(matches).orderBy(asc(matches.scheduledAt)),
      db.select().from(matchSnapshots),
    ]),
  );
  const snapMap = new Map<string, MatchSnapshotState>();
  for (const s of snaps) {
    snapMap.set(s.matchId, s.stateJson as MatchSnapshotState);
  }

  return rows
    .sort((a, b) => {
      const order: Record<string, number> = { live: 0, upcoming: 1, completed: 2 };
      return (order[a.status] ?? 3) - (order[b.status] ?? 3);
    })
    .map((r) => ({
      id: r.id,
      title: r.title,
      shortTitle: r.shortTitle,
      series: r.series,
      format: r.format === 'ODI' ? 'ODI' : 'T20',
      maxOvers: r.maxOvers,
      venue: r.venue,
      teamA: r.teamA,
      teamAShort: r.teamAShort,
      teamAColor: r.teamAColor,
      teamB: r.teamB,
      teamBShort: r.teamBShort,
      teamBColor: r.teamBColor,
      status: r.status as MatchListItem['status'],
      sourceType: r.sourceType as MatchListItem['sourceType'],
      isDemo: r.isDemo,
      scheduledAt: r.scheduledAt.toISOString(),
      currentInnings: r.currentInnings,
      tossSummary: r.tossSummary,
      resultSummary: r.resultSummary,
      target: r.target,
      snapshot: snapMap.get(r.id) ?? null,
    }));
}

export async function getMatchSnapshot(matchId: string): Promise<MatchSnapshotState | null> {
  await ensureSeeded();
  const [snap] = await withDbRetry(() =>
    db
      .select()
      .from(matchSnapshots)
      .where(eq(matchSnapshots.matchId, matchId))
      .limit(1),
  );
  return snap ? (snap.stateJson as MatchSnapshotState) : null;
}

export async function getBallsSince(matchId: string, sinceSeq: number): Promise<BallRecord[]> {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(ballEvents)
    .where(and(eq(ballEvents.matchId, matchId), gt(ballEvents.seq, sinceSeq)))
    .orderBy(asc(ballEvents.seq));
  return rows.map(rowToBallRecord);
}

export async function getAllBalls(matchId: string): Promise<BallRecord[]> {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(ballEvents)
    .where(eq(ballEvents.matchId, matchId))
    .orderBy(asc(ballEvents.seq));
  return rows.map(rowToBallRecord);
}

export async function getMatchDetail(matchId: string): Promise<{
  match: MatchListItem;
  balls: BallRecord[];
  leaderboard: LeaderboardEntry[];
  chat: ChatMessageRecord[];
} | null> {
  await ensureSeeded();
  const all = await listMatches();
  const match = all.find((m) => m.id === matchId);
  if (!match) return null;

  const [balls, leaderboard, chatRows] = await Promise.all([
    getAllBalls(matchId),
    getLeaderboard(matchId),
    getApprovedChat(matchId),
  ]);

  return { match, balls, leaderboard, chat: chatRows };
}

export async function getApprovedChat(matchId: string): Promise<ChatMessageRecord[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.matchId, matchId),
        sql`${chatMessages.moderationStatus} IN ('approved', 'reported')`,
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(60);

  return rows.reverse().map((r) => ({
    id: r.id,
    matchId: r.matchId,
    userId: r.userId,
    userName: r.userName,
    userRole: r.userRole,
    text: r.text,
    moderationStatus: r.moderationStatus,
    reportCount: r.reportCount,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getLeaderboard(matchId?: string): Promise<LeaderboardEntry[]> {
  const rows = matchId
    ? await db
        .select({
          userId: predictions.userId,
          userName: predictions.userName,
          points: sql<number>`COALESCE(SUM(${predictions.pointsAwarded}), 0)::int`,
          predictionsCount: sql<number>`COUNT(*)::int`,
          exactHits: sql<number>`COUNT(*) FILTER (WHERE ${predictions.pointsAwarded} = 10)::int`,
          adjacentHits: sql<number>`COUNT(*) FILTER (WHERE ${predictions.pointsAwarded} = 3)::int`,
        })
        .from(predictions)
        .where(and(eq(predictions.matchId, matchId), isNotNull(predictions.pointsAwarded)))
        .groupBy(predictions.userId, predictions.userName)
        .orderBy(sql`COALESCE(SUM(${predictions.pointsAwarded}), 0) DESC`, predictions.userName)
        .limit(30)
    : await db
        .select({
          userId: predictions.userId,
          userName: predictions.userName,
          points: sql<number>`COALESCE(SUM(${predictions.pointsAwarded}), 0)::int`,
          predictionsCount: sql<number>`COUNT(*)::int`,
          exactHits: sql<number>`COUNT(*) FILTER (WHERE ${predictions.pointsAwarded} = 10)::int`,
          adjacentHits: sql<number>`COUNT(*) FILTER (WHERE ${predictions.pointsAwarded} = 3)::int`,
        })
        .from(predictions)
        .where(isNotNull(predictions.pointsAwarded))
        .groupBy(predictions.userId, predictions.userName)
        .orderBy(sql`COALESCE(SUM(${predictions.pointsAwarded}), 0) DESC`, predictions.userName)
        .limit(30);

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.userId,
    userName: r.userName,
    points: r.points,
    predictionsCount: r.predictionsCount,
    exactHits: r.exactHits,
    adjacentHits: r.adjacentHits,
  }));
}

async function scoreCompletedOverPredictions(
  matchId: string,
  inningsNumber: number,
  overNumber: number,
  actualRuns: number,
): Promise<void> {
  const pending = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.matchId, matchId),
        eq(predictions.inningsNumber, inningsNumber),
        eq(predictions.overNumber, overNumber),
      ),
    );

  if (pending.length === 0) return;

  for (const row of pending) {
    if (row.pointsAwarded !== null) continue;
    const { actualBucket, points } = scorePrediction(row.bucket as PredictionBucket, actualRuns);
    await db
      .update(predictions)
      .set({
        actualRuns,
        actualBucket,
        pointsAwarded: points,
        scoredAt: new Date(),
      })
      .where(eq(predictions.id, row.id));
  }

  const leaderboard = await getLeaderboard(matchId);
  broadcastBus.publish(matchId, {
    type: 'leaderboard',
    matchId,
    occurredAt: new Date().toISOString(),
    leaderboard,
  });
}

let deliveryLock = false;

export async function recordBallDelivery(
  matchId: string,
  input: Omit<DeliveryInput, 'seq' | 'eventId'> & { eventId?: string },
): Promise<{ ball: BallRecord; snapshot: MatchSnapshotState } | null> {
  if (deliveryLock) return null;
  deliveryLock = true;

  try {
    await ensureSeeded();
    const result = await db.transaction(async (tx) => {
      const [snapRow] = await tx
        .select()
        .from(matchSnapshots)
        .where(eq(matchSnapshots.matchId, matchId))
        .for('update')
        .limit(1);

      if (!snapRow) return null;
      const currentState = snapRow.stateJson as MatchSnapshotState;
      const [maxSeqRow] = await tx
        .select({ maxSeq: sql<number>`coalesce(max(${ballEvents.seq}), 0)` })
        .from(ballEvents)
        .where(eq(ballEvents.matchId, matchId));
      const seq = Math.max(currentState.lastSeq, Number(maxSeqRow?.maxSeq ?? 0)) + 1;
      const eventId = input.eventId ?? `${matchId}-${seq}-${crypto.randomUUID().slice(0, 8)}`;

      const currentInnIdx = currentState.currentInnings - 1;
      const currentInn = currentState.innings[currentInnIdx];
      if (!currentInn || currentState.status === 'completed') return null;

      const overNumber = Math.floor(currentInn.legalBalls / 6);
      const priorRows = await tx
        .select()
        .from(ballEvents)
        .where(
          and(
            eq(ballEvents.matchId, matchId),
            eq(ballEvents.inningsNumber, currentInn.inningsNumber),
            eq(ballEvents.overNumber, overNumber),
          ),
        );
      const priorBalls = priorRows.map(rowToBallRecord);

      const applied = applyBallDelivery(
        currentState,
        { ...input, eventId, seq },
        priorBalls,
      );
      if (!applied.applied || !applied.ball) return null;

      const ball = applied.ball;
      const nextState = applied.state;

      await tx.insert(ballEvents).values({
        eventId: ball.eventId,
        matchId: ball.matchId,
        inningsNumber: ball.inningsNumber,
        seq: ball.seq,
        overNumber: ball.overNumber,
        ballInOver: ball.ballInOver,
        overLabel: ball.overLabel,
        batter: ball.batter,
        nonStriker: ball.nonStriker,
        bowler: ball.bowler,
        runsOffBat: ball.runsOffBat,
        extraRuns: ball.extraRuns,
        extraType: ball.extraType,
        totalRuns: ball.totalRuns,
        isLegalDelivery: ball.isLegalDelivery,
        isWicket: ball.isWicket,
        wicketType: ball.wicketType,
        dismissedBatter: ball.dismissedBatter,
        eventType: ball.eventType,
        milestone: ball.milestone,
        commentary: ball.commentary,
        commentarySource: ball.commentarySource,
        teamRunsAfter: ball.teamRunsAfter,
        teamWicketsAfter: ball.teamWicketsAfter,
        legalBallsAfter: ball.legalBallsAfter,
        createdAt: new Date(ball.createdAt),
      });

      for (const inn of nextState.innings) {
        await tx
          .insert(inningsTable)
          .values({
            matchId,
            inningsNumber: inn.inningsNumber,
            battingTeam: inn.battingTeam,
            bowlingTeam: inn.bowlingTeam,
            runs: inn.runs,
            wickets: inn.wickets,
            legalBalls: inn.legalBalls,
            extrasJson: inn.extras,
            battingCardJson: inn.battingCard,
            bowlingCardJson: inn.bowlingCard,
            fallOfWicketsJson: inn.fallOfWickets,
            isComplete: inn.isComplete,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [inningsTable.matchId, inningsTable.inningsNumber],
            set: {
              runs: inn.runs,
              wickets: inn.wickets,
              legalBalls: inn.legalBalls,
              extrasJson: inn.extras,
              battingCardJson: inn.battingCard,
              bowlingCardJson: inn.bowlingCard,
              fallOfWicketsJson: inn.fallOfWickets,
              isComplete: inn.isComplete,
              updatedAt: new Date(),
            },
          });
      }

      await tx
        .update(matchSnapshots)
        .set({
          lastSeq: nextState.lastSeq,
          stateJson: nextState,
          updatedAt: new Date(),
        })
        .where(eq(matchSnapshots.matchId, matchId));

      await tx
        .update(matches)
        .set({
          status: nextState.status,
          currentInnings: nextState.currentInnings,
          target: nextState.target,
          resultSummary: nextState.resultSummary,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, matchId));

      return { applied, ball, nextState };
    });

    if (!result) return null;

    // Broadcast ONLY AFTER DB transaction commit succeeds!
    broadcastBus.publish(matchId, {
      type: 'ball',
      matchId,
      seq: result.ball.seq,
      occurredAt: result.ball.createdAt,
      ball: result.ball,
      snapshot: result.nextState,
    });

    // Score predictions after completed over
    if (
      result.applied.overCompleted &&
      result.applied.completedOverNumber !== undefined &&
      result.applied.completedInningsNumber !== undefined &&
      result.applied.completedOverRuns !== undefined
    ) {
      void scoreCompletedOverPredictions(
        matchId,
        result.applied.completedInningsNumber,
        result.applied.completedOverNumber,
        result.applied.completedOverRuns,
      ).catch((err) => console.error('Prediction scoring error:', err));
    }

    // Non-blocking AI commentary enrichment (never blocks live feed!)
    if (aiEnrichInFlight < MAX_AI_ENRICH_CONCURRENCY || result.ball.isWicket || result.ball.runsOffBat >= 4) {
      void enrichBallCommentaryAsync(matchId, result.ball, result.nextState);
    }

    // Generate 3-highlight AI innings summary when an innings ends
    if (result.applied.inningsCompleted) {
      const completedInn = result.nextState.innings[result.ball.inningsNumber - 1];
      if (completedInn) {
        void generateAndStoreInningsSummary(matchId, completedInn, result.nextState);
      }
    }

    return { ball: result.ball, snapshot: result.nextState };
  } finally {
    deliveryLock = false;
  }
}

const MAX_AI_ENRICH_CONCURRENCY = 3;
let aiEnrichInFlight = 0;

async function enrichBallCommentaryAsync(
  matchId: string,
  ball: BallRecord,
  snapshot: MatchSnapshotState,
): Promise<void> {
  aiEnrichInFlight += 1;
  let aiResult: { commentary: string; source: 'ai' | 'deterministic' };
  try {
    aiResult = await generateBallCommentary(ball, snapshot);
  } finally {
    aiEnrichInFlight = Math.max(0, aiEnrichInFlight - 1);
  }
  if (aiResult.source !== 'ai') return;

  try {
    await db
      .update(ballEvents)
      .set({
        commentary: aiResult.commentary,
        commentarySource: 'ai',
      })
      .where(and(eq(ballEvents.matchId, matchId), eq(ballEvents.seq, ball.seq)));

    // Keep snapshot recentBalls in sync inside a row-locked transaction so we NEVER revert lastSeq
    await db.transaction(async (tx) => {
      const [snapRow] = await tx
        .select()
        .from(matchSnapshots)
        .where(eq(matchSnapshots.matchId, matchId))
        .for('update')
        .limit(1);
      if (!snapRow) return;
      const snap = snapRow.stateJson as MatchSnapshotState;
      const hasBall = snap.recentBalls.some((b) => b.seq === ball.seq);
      if (!hasBall) return;
      const updatedRecent = snap.recentBalls.map((b) =>
        b.seq === ball.seq
          ? { ...b, commentary: aiResult.commentary, commentarySource: 'ai' as const }
          : b,
      );
      await tx
        .update(matchSnapshots)
        .set({ stateJson: { ...snap, recentBalls: updatedRecent } })
        .where(eq(matchSnapshots.matchId, matchId));
    });

    broadcastBus.publish(matchId, {
      type: 'commentary_update',
      matchId,
      seq: ball.seq,
      occurredAt: new Date().toISOString(),
      commentary: aiResult.commentary,
      commentarySource: 'ai',
    });
  } catch (err) {
    console.warn('Failed to persist enriched commentary:', err);
  }
}

async function generateAndStoreInningsSummary(
  matchId: string,
  inn: MatchSnapshotState['innings'][number],
  snapshot: MatchSnapshotState,
): Promise<void> {
  try {
    const summary = await generateInningsSummary(inn, snapshot);
    await db
      .update(inningsTable)
      .set({ aiSummaryJson: summary })
      .where(
        and(
          eq(inningsTable.matchId, matchId),
          eq(inningsTable.inningsNumber, inn.inningsNumber),
        ),
      );
    const [snapRow] = await db
      .select()
      .from(matchSnapshots)
      .where(eq(matchSnapshots.matchId, matchId))
      .limit(1);
    if (snapRow) {
      const snap = snapRow.stateJson as MatchSnapshotState;
      const nextInnings = snap.innings.map((i) =>
        i.inningsNumber === inn.inningsNumber ? { ...i, aiSummary: summary } : i,
      );
      await db
        .update(matchSnapshots)
        .set({ stateJson: { ...snap, innings: nextInnings } })
        .where(eq(matchSnapshots.matchId, matchId));
    }
    broadcastBus.publish(matchId, {
      type: 'innings_summary',
      matchId,
      occurredAt: new Date().toISOString(),
      inningsNumber: inn.inningsNumber,
      summary,
    });
  } catch (err) {
    console.warn('Failed to store innings summary:', err);
  }
}

export async function resetDemoMatch(): Promise<MatchSnapshotState> {
  await ensureSeeded();
  const demoState = createSeededDemoSnapshot();
  await db.transaction(async (tx) => {
    await tx.delete(ballEvents).where(eq(ballEvents.matchId, DEMO_MATCH_ID));
    await tx.delete(inningsTable).where(eq(inningsTable.matchId, DEMO_MATCH_ID));
    for (const inn of demoState.innings) {
      await tx.insert(inningsTable).values({
        matchId: DEMO_MATCH_ID,
        inningsNumber: inn.inningsNumber,
        battingTeam: inn.battingTeam,
        bowlingTeam: inn.bowlingTeam,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extrasJson: inn.extras,
        battingCardJson: inn.battingCard,
        bowlingCardJson: inn.bowlingCard,
        fallOfWicketsJson: inn.fallOfWickets,
        isComplete: false,
      });
    }
    await tx
      .update(matchSnapshots)
      .set({ lastSeq: 0, stateJson: demoState, updatedAt: new Date() })
      .where(eq(matchSnapshots.matchId, DEMO_MATCH_ID));
    await tx
      .update(matches)
      .set({
        status: 'live',
        currentInnings: 1,
        target: null,
        resultSummary: '',
        updatedAt: new Date(),
      })
      .where(eq(matches.id, DEMO_MATCH_ID));
  });

  broadcastBus.publish(DEMO_MATCH_ID, {
    type: 'match_reset',
    matchId: DEMO_MATCH_ID,
    occurredAt: new Date().toISOString(),
    snapshot: demoState,
  });

  return demoState;
}

// Weighted realistic T20 ball outcome generator (purely drives the DEMO simulator)
function pickSimulatedDelivery(): Omit<DeliveryInput, 'eventId' | 'seq'> {
  const r = Math.random();
  if (r < 0.28) return { runsOffBat: 0 };
  if (r < 0.56) return { runsOffBat: 1 };
  if (r < 0.67) return { runsOffBat: 2 };
  if (r < 0.69) return { runsOffBat: 3 };
  if (r < 0.82) return { runsOffBat: 4 };
  if (r < 0.89) return { runsOffBat: 6 };
  if (r < 0.925) return { extraType: 'wide', extraRuns: 1 };
  if (r < 0.94) return { extraType: 'noball', extraRuns: 1, runsOffBat: Math.random() < 0.4 ? 1 : 0 };
  if (r < 0.955) return { extraType: 'legbye', extraRuns: 1 };
  const wicketTypes: WicketType[] = ['caught', 'bowled', 'lbw', 'run_out', 'stumped'];
  const wicketType = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
  return {
    isWicket: true,
    wicketType,
    dismissedBatter: wicketType === 'run_out' && Math.random() < 0.3 ? 'nonStriker' : 'striker',
  };
}

class DemoMatchSimulator {
  private timer: NodeJS.Timeout | null = null;
  private enabled = process.env['SIMULATOR_ENABLED'] !== 'false';
  private running = true;
  private intervalMs = Math.min(
    3000,
    Math.max(1000, Number.parseInt(process.env['SIMULATOR_INTERVAL_MS'] ?? '2600', 10) || 2600),
  );
  private ticksExecuted = 0;
  private lastTickAt: string | null = null;
  private ticking = false;
  private restartCooldownTicks = 0;

  getStatus(): SimulatorStatus {
    return {
      enabled: this.enabled,
      running: this.running,
      intervalMs: this.intervalMs,
      ticksExecuted: this.ticksExecuted,
      lastTickAt: this.lastTickAt,
    };
  }

  start(): void {
    if (!this.enabled || this.timer) return;
    this.running = true;
    this.schedule();
  }

  pause(): void {
    this.running = false;
    this.clearTimer();
    this.emitStatus();
  }

  resume(): void {
    this.enabled = true;
    this.running = true;
    this.schedule();
    this.emitStatus();
  }

  setSpeed(nextIntervalMs: number): void {
    this.intervalMs = Math.min(5000, Math.max(800, Math.round(nextIntervalMs)));
    if (this.running) {
      this.clearTimer();
      this.schedule();
    }
    this.emitStatus();
  }

  async stepOnce(knownSnap?: MatchSnapshotState | null): Promise<{ ball: BallRecord; snapshot: MatchSnapshotState } | null> {
    const snap = knownSnap === undefined ? await getMatchSnapshot(DEMO_MATCH_ID) : knownSnap;
    if (snap?.status === 'completed') {
      await resetDemoMatch();
      return null;
    }
    const delivery = pickSimulatedDelivery();
    const res = await withDbRetry(() => recordBallDelivery(DEMO_MATCH_ID, delivery));
    if (res) {
      this.ticksExecuted += 1;
      this.lastTickAt = new Date().toISOString();
    }
    return res;
  }

  stop(): void {
    this.clearTimer();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    this.clearTimer();
    this.timer = setInterval(() => {
      if (!this.running || this.ticking) return;
      this.ticking = true;
      void (async () => {
        try {
          const snap = await getMatchSnapshot(DEMO_MATCH_ID);
          if (snap?.status === 'completed') {
            this.restartCooldownTicks += 1;
            if (this.restartCooldownTicks >= 4) {
              this.restartCooldownTicks = 0;
              await resetDemoMatch();
            }
            return;
          }
          await this.stepOnce(snap);
        } catch (err) {
          if (isTransientDbError(err)) {
            console.warn('Demo simulator skipped tick due to transient SQL disconnect; will retry automatically.');
          } else {
            console.error('Demo simulator tick error:', err);
          }
        } finally {
          this.ticking = false;
        }
      })();
    }, this.intervalMs);
  }

  private emitStatus(): void {
    broadcastBus.publish(DEMO_MATCH_ID, {
      type: 'simulator_status',
      matchId: DEMO_MATCH_ID,
      occurredAt: new Date().toISOString(),
      status: this.getStatus(),
    });
  }
}

export const demoSimulator = new DemoMatchSimulator();
