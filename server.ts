import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  chatMessages,
  gameSessions,
  matches,
  predictions,
  userPreferences,
  users,
} from './src/db/schema.ts';
import {
  addCustomAuctionPlayer,
  claimAuctionTeam,
  DEFAULT_AUCTION_ROOM_ID,
  ensurePlayersAndAuctionSeeded,
  getAuctionRoomState,
  listAuctionRooms,
  listPlayerCatalog,
  placeAuctionBid,
  runAuctionHammerAction,
} from './src/server/auctionService.ts';
import {
  createCustomTeam,
  deleteCustomTeam,
  ensureLeaguesSeeded,
  getLeagueStandings,
  listLeagues,
  listTeamsForLeague,
  recordLeagueMatchResult,
} from './src/server/leagueService.ts';
import {
  clearAuthCookie,
  hashPassword,
  isAdminClaimAvailable,
  optionalAuth,
  requireAdmin,
  requireAuth,
  resolveUserFromToken,
  setAuthCookie,
  signToken,
  toUserProfile,
  verifyOrClaimAdminPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from './src/server/auth.ts';
import { broadcastBus, MatchWebSocketHub } from './src/server/broadcastBus.ts';
import { askTheMatch, moderateChatMessage } from './src/server/geminiService.ts';
import {
  demoSimulator,
  ensureSeeded,
  getAllBalls,
  getApprovedChat,
  getBallsSince,
  getLeaderboard,
  getMatchDetail,
  getMatchSnapshot,
  listMatches,
  logAudit,
  resetDemoMatch,
} from './src/server/matchService.ts';
import { createCricketDataProvider } from './src/server/providerAdapter.ts';
import {
  askRateLimiter,
  authRateLimiter,
  chatRateLimiter,
  predictionRateLimiter,
} from './src/server/rateLimit.ts';
import { DEMO_MATCH_ID, SAMPLE_RANKINGS } from './src/server/seedData.ts';

const PORT = Number.parseInt(process.env['PORT'] ?? '3000', 10) || 3000;
const isProduction = process.env['NODE_ENV'] === 'production';

const signupSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(2).max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(0).max(49),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

const chatSchema = z.object({
  text: z.string().trim().min(1).max(300),
});

const askSchema = z.object({
  question: z.string().trim().min(2).max(300),
});

const simulateSchema = z.object({
  action: z.enum(['pause', 'resume', 'step', 'reset', 'speed']),
  intervalMs: z.number().int().min(800).max(5000).optional(),
});

const createMatchSchema = z.object({
  title: z.string().trim().min(4).max(120),
  series: z.string().trim().min(2).max(100),
  format: z.enum(['T20', 'ODI']),
  venue: z.string().trim().min(2).max(120),
  teamA: z.string().trim().min(2).max(60),
  teamAShort: z.string().trim().min(2).max(6),
  teamB: z.string().trim().min(2).max(60),
  teamBShort: z.string().trim().min(2).max(6),
  scheduledAt: z.string().optional(),
});

const moderateSchema = z.object({
  action: z.enum(['hide', 'restore']),
  reason: z.string().trim().max(200).optional(),
});

const claimAdminSchema = z.object({
  passcode: z.string().trim().min(6).max(128),
});

async function bootstrapServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '256kb' }));

  const provider = createCricketDataProvider();

  // ---- Health Check (PDF 2 required contract) ----
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'krikbuzz-live',
      provider: provider.isConfigured ? provider.name : 'SIMULATOR',
      simulator: demoSimulator.getStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  // ---- Auth Routes (PDF 2 required contract + Google ID token sync) ----
  app.post('/api/auth/signup', async (req, res) => {
    const clientIp = req.ip ?? 'unknown';
    const rl = authRateLimiter.check(`signup:${clientIp}`);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many signup attempts. Please wait a moment.' });
      return;
    }

    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid name, email, and password (6+ chars).' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    try {
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const [created] = await db
        .insert(users)
        .values({
          uid: `email:${crypto.randomUUID()}`,
          email,
          name: parsed.data.name,
          passwordHash,
          role: 'fan',
          authProvider: 'email',
        })
        .returning();

      const profile = toUserProfile(created);
      const token = signToken(profile);
      setAuthCookie(req, res, token);
      await logAudit(String(profile.id), profile.name, 'auth.signup', profile.email);
      res.status(201).json({ token, user: profile });
    } catch (error) {
      console.error('Signup error:', error);
      res.status(500).json({ error: 'Unable to create account right now.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip ?? 'unknown';
    const rl = authRateLimiter.check(`login:${clientIp}`);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a moment.' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    try {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (!row || !row.passwordHash) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const valid = await verifyPassword(parsed.data.password, row.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const profile = toUserProfile(row);
      const token = signToken(profile);
      setAuthCookie(req, res, token);
      res.json({ token, user: profile });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/google', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }
    const profile = await resolveUserFromToken(idToken);
    if (!profile) {
      res.status(401).json({ error: 'Could not verify Google sign-in token.' });
      return;
    }
    const token = signToken(profile);
    setAuthCookie(req, res, token);
    res.json({ token, user: profile });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearAuthCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', optionalAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user ?? null });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.get('/api/auth/admin-status', optionalAuth, async (_req, res) => {
    const status = await isAdminClaimAvailable();
    res.json(status);
  });

  app.post('/api/admin/claim', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = claimAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
      return;
    }
    try {
      const check = await verifyOrClaimAdminPasscode(parsed.data.passcode);
      if (!check.ok) {
        res.status(403).json({ error: check.error ?? 'Invalid admin passcode.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ role: 'admin' })
        .where(eq(users.id, req.user!.id))
        .returning();
      const profile = toUserProfile(updated);
      const token = signToken(profile);
      setAuthCookie(req, res, token);
      await logAudit(String(profile.id), profile.name, 'admin.claim', profile.email, {
        mode: check.mode,
      });
      res.json({ token, user: profile, mode: check.mode });
    } catch (error) {
      console.error('Admin claim error:', error);
      res.status(500).json({ error: 'Failed to process admin claim.' });
    }
  });

  // ---- Matches & Replay Routes ----
  app.get('/api/matches', async (_req, res) => {
    try {
      const items = await listMatches();
      res.json({
        matches: items,
        simulator: demoSimulator.getStatus(),
      });
    } catch (error) {
      console.error('Failed to list matches:', error);
      res.status(500).json({ error: 'Failed to load matches.' });
    }
  });

  app.get('/api/matches/:id', async (req, res) => {
    try {
      const detail = await getMatchDetail(req.params.id);
      if (!detail) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      res.json({
        ...detail,
        simulator: demoSimulator.getStatus(),
      });
    } catch (error) {
      console.error('Failed to load match detail:', error);
      res.status(500).json({ error: 'Failed to load match details.' });
    }
  });

  // PDF 2 exact contract: GET /api/matches/:id/balls?since=<seq> -> { balls: [...] }
  app.get('/api/matches/:id/balls', async (req, res) => {
    try {
      const sinceRaw = String(req.query['since'] ?? '0');
      const sinceSeq = Math.max(0, Number.parseInt(sinceRaw, 10) || 0);
      const balls = await getBallsSince(req.params.id, sinceSeq);
      res.json({ balls });
    } catch (error) {
      console.error('Failed to fetch balls:', error);
      res.status(500).json({ error: 'Failed to load ball events.' });
    }
  });

  // ---- Predictions & Leaderboard (PDF 2 exact contract) ----
  app.post('/api/matches/:id/predictions', requireAuth, async (req: AuthenticatedRequest, res) => {
    const rl = predictionRateLimiter.check(`pred:${req.user!.id}`);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many prediction requests. Slow down slightly.' });
      return;
    }

    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide valid innings (1-2), over (0+), and bucket (0-5, 6-10, or 11+).',
      });
      return;
    }

    const matchId = req.params.id;
    const { innings: innNum, over, bucket } = parsed.data;

    try {
      const snapshot = await getMatchSnapshot(matchId);
      if (!snapshot) {
        res.status(404).json({ error: 'Match not found or not started.' });
        return;
      }
      if (snapshot.status === 'completed') {
        res.status(409).json({ error: 'Predictions are closed because this match has ended.' });
        return;
      }

      const inn = snapshot.innings[innNum - 1];
      if (!inn) {
        res.status(400).json({ error: 'Invalid innings number.' });
        return;
      }
      if (over >= snapshot.maxOvers) {
        res.status(400).json({ error: `Over must be less than ${snapshot.maxOvers}.` });
        return;
      }
      // Lock prediction as soon as the over has started!
      const currentOverStarted = Math.floor(inn.legalBalls / 6);
      if (innNum < snapshot.currentInnings || (innNum === snapshot.currentInnings && over <= currentOverStarted)) {
        res.status(409).json({
          error: `Predictions for innings ${innNum}, over ${over + 1} are locked because that over has started.`,
        });
        return;
      }

      const [created] = await db
        .insert(predictions)
        .values({
          matchId,
          userId: req.user!.id,
          userName: req.user!.name,
          inningsNumber: innNum,
          overNumber: over,
          bucket,
        })
        .returning();

      res.status(201).json({
        prediction: {
          id: created.id,
          matchId: created.matchId,
          inningsNumber: created.inningsNumber,
          overNumber: created.overNumber,
          bucket: created.bucket,
          actualRuns: created.actualRuns,
          actualBucket: created.actualBucket,
          pointsAwarded: created.pointsAwarded,
          lockedAt: created.lockedAt.toISOString(),
          scoredAt: created.scoredAt?.toISOString() ?? null,
        },
      });
    } catch (error: unknown) {
      const pgCode =
        (error as { code?: string; cause?: { code?: string } })?.code ??
        (error as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        res.status(409).json({ error: 'You have already submitted a prediction for this over.' });
        return;
      }
      console.error('Prediction error:', error);
      res.status(500).json({ error: 'Failed to save prediction.' });
    }
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(predictions)
        .where(
          and(
            eq(predictions.matchId, req.params.id),
            eq(predictions.userId, req.user!.id),
          ),
        )
        .orderBy(desc(predictions.inningsNumber), desc(predictions.overNumber));

      res.json({
        predictions: rows.map((r) => ({
          id: r.id,
          matchId: r.matchId,
          inningsNumber: r.inningsNumber,
          overNumber: r.overNumber,
          bucket: r.bucket,
          actualRuns: r.actualRuns,
          actualBucket: r.actualBucket,
          pointsAwarded: r.pointsAwarded,
          lockedAt: r.lockedAt.toISOString(),
          scoredAt: r.scoredAt?.toISOString() ?? null,
        })),
      });
    } catch (error) {
      console.error('Failed to load user predictions:', error);
      res.status(500).json({ error: 'Failed to load predictions.' });
    }
  });

  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    try {
      const leaderboard = await getLeaderboard(req.params.id);
      res.json({ leaderboard });
    } catch (error) {
      console.error('Failed to load leaderboard:', error);
      res.status(500).json({ error: 'Failed to load leaderboard.' });
    }
  });

  app.get('/api/leaderboard', async (_req, res) => {
    try {
      const leaderboard = await getLeaderboard();
      res.json({ leaderboard });
    } catch (error) {
      console.error('Failed to load global leaderboard:', error);
      res.status(500).json({ error: 'Failed to load leaderboard.' });
    }
  });

  // ---- Fan Chat & Moderation (PDF 2 exact contract: 5/10s + HTTP 422) ----
  app.get('/api/matches/:id/chat', async (req, res) => {
    try {
      const messages = await getApprovedChat(req.params.id);
      res.json({ messages });
    } catch (error) {
      console.error('Failed to load chat:', error);
      res.status(500).json({ error: 'Failed to load fan chat.' });
    }
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    const rl = chatRateLimiter.check(`chat:${req.user!.id}`);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Rate limit exceeded (max 5 messages per 10 seconds). Retry in ${Math.ceil(rl.retryAfterMs / 1000)}s.`,
      });
      return;
    }

    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message must be between 1 and 300 characters.' });
      return;
    }

    try {
      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        await db.insert(chatMessages).values({
          matchId: req.params.id,
          userId: req.user!.id,
          userName: req.user!.name,
          userRole: req.user!.role,
          text: parsed.data.text,
          moderationStatus: 'blocked',
          moderationReason: moderation.reason,
        });
        res.status(422).json({
          error: moderation.reason || 'Message blocked by moderation.',
        });
        return;
      }

      const [saved] = await db
        .insert(chatMessages)
        .values({
          matchId: req.params.id,
          userId: req.user!.id,
          userName: req.user!.name,
          userRole: req.user!.role,
          text: parsed.data.text,
          moderationStatus: 'approved',
        })
        .returning();

      const payload = {
        id: saved.id,
        matchId: saved.matchId,
        userId: saved.userId,
        userName: saved.userName,
        userRole: saved.userRole,
        text: saved.text,
        moderationStatus: saved.moderationStatus,
        reportCount: saved.reportCount,
        createdAt: saved.createdAt.toISOString(),
      };

      broadcastBus.publish(req.params.id, {
        type: 'chat',
        matchId: req.params.id,
        occurredAt: payload.createdAt,
        message: payload,
      });

      res.status(201).json({ message: payload });
    } catch (error) {
      console.error('Chat post error:', error);
      res.status(500).json({ error: 'Unable to send chat message right now.' });
    }
  });

  app.post(
    '/api/matches/:id/chat/:msgId/report',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const msgId = Number.parseInt(req.params.msgId, 10);
      if (!Number.isFinite(msgId)) {
        res.status(400).json({ error: 'Invalid message ID.' });
        return;
      }
      try {
        const [existing] = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.id, msgId))
          .limit(1);
        if (!existing) {
          res.status(404).json({ error: 'Message not found.' });
          return;
        }
        await db
          .update(chatMessages)
          .set({
            reportCount: existing.reportCount + 1,
            moderationStatus: existing.moderationStatus === 'approved' ? 'reported' : existing.moderationStatus,
          })
          .where(eq(chatMessages.id, msgId));
        await logAudit(String(req.user!.id), req.user!.name, 'chat.report', `msg:${msgId}`, {
          matchId: req.params.id,
        });
        res.json({ reported: true });
      } catch (error) {
        console.error('Report message error:', error);
        res.status(500).json({ error: 'Failed to report message.' });
      }
    },
  );

  // ---- Ask the Match AI (PDF 2 exact contract: { answer }) ----
  app.post('/api/matches/:id/ask', optionalAuth, async (req: AuthenticatedRequest, res) => {
    const key = req.user ? `ask:u:${req.user.id}` : `ask:ip:${req.ip ?? 'unknown'}`;
    const rl = askRateLimiter.check(key);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many questions. Please wait a few seconds.' });
      return;
    }

    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid question (2–300 characters).' });
      return;
    }

    try {
      const snapshot = await getMatchSnapshot(req.params.id);
      if (!snapshot) {
        res.status(404).json({ error: 'Match data is not available yet for this fixture.' });
        return;
      }
      const balls = await getAllBalls(req.params.id);
      const reply = await askTheMatch(parsed.data.question, snapshot, balls);
      res.json(reply);
    } catch (error) {
      console.error('Ask the match error:', error);
      res.status(500).json({ error: 'Unable to answer right now. Please try again.' });
    }
  });

  // ---- Rankings (Clearly labelled sample data) ----
  app.get('/api/rankings', (_req, res) => {
    res.json(SAMPLE_RANKINGS);
  });

  // ---- Admin-Only Simulator Control (PDF 2 exact contract) ----
  app.post(
    '/api/matches/:id/simulate',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = simulateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulator action.' });
        return;
      }
      const { action, intervalMs } = parsed.data;
      try {
        let steppedBall = null;
        if (action === 'pause') demoSimulator.pause();
        else if (action === 'resume') demoSimulator.resume();
        else if (action === 'speed' && intervalMs) demoSimulator.setSpeed(intervalMs);
        else if (action === 'step') {
          const out = await demoSimulator.stepOnce();
          steppedBall = out?.ball ?? null;
        } else if (action === 'reset') {
          await resetDemoMatch();
        }

        await logAudit(
          String(req.user!.id),
          req.user!.name,
          `simulator.${action}`,
          req.params.id,
          intervalMs ? { intervalMs } : {},
        );

        res.json({
          ok: true,
          action,
          simulator: demoSimulator.getStatus(),
          ball: steppedBall,
        });
      } catch (error) {
        console.error('Simulator control error:', error);
        res.status(500).json({ error: 'Failed to execute simulator command.' });
      }
    },
  );

  // ---- Admin Overview, Fixtures & Chat Moderation ----
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireAdmin,
    async (_req, res) => {
      try {
        const [recentAudit, flaggedChat, fixtureRows] = await Promise.all([
          db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(40),
          db
            .select()
            .from(chatMessages)
            .where(
              sql`${chatMessages.moderationStatus} IN ('reported', 'blocked', 'hidden')`,
            )
            .orderBy(desc(chatMessages.createdAt))
            .limit(40),
          listMatches(),
        ]);

        res.json({
          simulator: demoSimulator.getStatus(),
          wsClients: wsHub.getTotalClients(),
          demoClients: wsHub.getMatchClientCount(DEMO_MATCH_ID),
          provider: provider.isConfigured ? provider.name : 'SIMULATOR (fallback active)',
          fixturesCount: fixtureRows.length,
          flaggedChat: flaggedChat.map((m) => ({
            id: m.id,
            matchId: m.matchId,
            userName: m.userName,
            text: m.text,
            moderationStatus: m.moderationStatus,
            moderationReason: m.moderationReason,
            reportCount: m.reportCount,
            createdAt: m.createdAt.toISOString(),
          })),
          auditLogs: recentAudit.map((a) => ({
            id: a.id,
            actorName: a.actorName,
            action: a.action,
            target: a.target,
            metadata: a.metadataJson,
            createdAt: a.createdAt.toISOString(),
          })),
        });
      } catch (error) {
        console.error('Admin overview error:', error);
        res.status(500).json({ error: 'Failed to load admin overview.' });
      }
    },
  );

  app.post(
    '/api/admin/matches',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = createMatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all fixture fields.' });
        return;
      }
      const d = parsed.data;
      const id = `fixture-${crypto.randomUUID().slice(0, 8)}`;
      try {
        const [created] = await db
          .insert(matches)
          .values({
            id,
            title: d.title,
            shortTitle: `${d.teamAShort.toUpperCase()} vs ${d.teamBShort.toUpperCase()}`,
            series: d.series,
            format: d.format,
            maxOvers: d.format === 'ODI' ? 50 : 20,
            venue: d.venue,
            teamA: d.teamA,
            teamAShort: d.teamAShort.toUpperCase(),
            teamAColor: '#3B82F6',
            teamB: d.teamB,
            teamBShort: d.teamBShort.toUpperCase(),
            teamBColor: '#F4D35E',
            status: 'upcoming',
            sourceType: 'SEEDED',
            isDemo: true,
            scheduledAt: d.scheduledAt ? new Date(d.scheduledAt) : new Date(Date.now() + 86400_000),
            tossSummary: 'Scheduled fixture',
          })
          .returning();
        await logAudit(String(req.user!.id), req.user!.name, 'match.create', id, {
          title: d.title,
        });
        res.status(201).json({ match: created });
      } catch (error) {
        console.error('Create match error:', error);
        res.status(500).json({ error: 'Failed to create fixture.' });
      }
    },
  );

  app.post(
    '/api/admin/chat/:msgId/moderate',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const msgId = Number.parseInt(req.params.msgId, 10);
      const parsed = moderateSchema.safeParse(req.body);
      if (!Number.isFinite(msgId) || !parsed.success) {
        res.status(400).json({ error: 'Invalid moderation request.' });
        return;
      }
      try {
        const status = parsed.data.action === 'hide' ? 'hidden' : 'approved';
        const [updated] = await db
          .update(chatMessages)
          .set({
            moderationStatus: status,
            moderationReason: parsed.data.reason ?? (status === 'hidden' ? 'Hidden by admin' : null),
          })
          .where(eq(chatMessages.id, msgId))
          .returning();

        if (!updated) {
          res.status(404).json({ error: 'Chat message not found.' });
          return;
        }
        await logAudit(String(req.user!.id), req.user!.name, `chat.${parsed.data.action}`, `msg:${msgId}`);
        broadcastBus.publish(updated.matchId, {
          type: 'chat_moderated',
          matchId: updated.matchId,
          occurredAt: new Date().toISOString(),
          messageId: updated.id,
          status,
        });
        res.json({ message: updated });
      } catch (error) {
        console.error('Chat moderation error:', error);
        res.status(500).json({ error: 'Failed to update chat moderation status.' });
      }
    },
  );

  // ---- Player Catalog (Normalized DB) ----
  app.get('/api/players', async (_req, res) => {
    try {
      const list = await listPlayerCatalog();
      res.json({ players: list });
    } catch (error) {
      console.error('Players catalog error:', error);
      res.status(500).json({ error: 'Failed to load player catalog.' });
    }
  });

  // ---- User Preferences (Persisted per Authenticated User) ----
  const preferencesSchema = z.object({
    theme: z.enum(['dark', 'light']).optional(),
    favoriteTeam: z.string().trim().min(2).max(8).optional(),
    wicketAlerts: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
    defaultView: z.enum(['home', 'live', 'game', 'auction', 'fixtures', 'rankings']).optional(),
  });

  app.get('/api/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const [row] = await db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, req.user!.id))
        .limit(1);
      res.json({
        preferences: row ?? {
          userId: req.user!.id,
          theme: 'dark',
          favoriteTeam: 'MUM',
          wicketAlerts: true,
          soundEnabled: true,
          defaultView: 'home',
        },
      });
    } catch (error) {
      console.error('Load preferences error:', error);
      res.status(500).json({ error: 'Failed to load user preferences.' });
    }
  });

  app.put('/api/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preference values.' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, req.user!.id))
        .limit(1);

      const nextValues = {
        userId: req.user!.id,
        theme: parsed.data.theme ?? existing?.theme ?? 'dark',
        favoriteTeam: parsed.data.favoriteTeam?.toUpperCase() ?? existing?.favoriteTeam ?? 'MUM',
        wicketAlerts: parsed.data.wicketAlerts ?? existing?.wicketAlerts ?? true,
        soundEnabled: parsed.data.soundEnabled ?? existing?.soundEnabled ?? true,
        defaultView: parsed.data.defaultView ?? existing?.defaultView ?? 'home',
        updatedAt: new Date(),
      };

      await db
        .insert(userPreferences)
        .values(nextValues)
        .onConflictDoUpdate({
          target: userPreferences.userId,
          set: nextValues,
        });
      res.json({ preferences: nextValues });
    } catch (error) {
      console.error('Save preferences error:', error);
      res.status(500).json({ error: 'Failed to save preferences.' });
    }
  });

  // ---- Live Franchise Player Auction Routes ----
  app.get('/api/auctions', async (_req, res) => {
    try {
      const rooms = await listAuctionRooms();
      res.json({ rooms });
    } catch (error) {
      console.error('Auction rooms list error:', error);
      res.status(500).json({ error: 'Failed to list auction rooms.' });
    }
  });

  app.get('/api/auction/:roomId', async (req, res) => {
    try {
      const roomId = req.params.roomId || DEFAULT_AUCTION_ROOM_ID;
      const room = await getAuctionRoomState(roomId);
      if (!room) {
        res.status(404).json({ error: 'Auction room not found.' });
        return;
      }
      res.json({ auction: room });
    } catch (error) {
      console.error('Auction load error:', error);
      res.status(500).json({ error: 'Failed to load auction room.' });
    }
  });

  app.post(
    '/api/auction/:roomId/teams/:teamId/claim',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const teamId = Number.parseInt(req.params.teamId, 10);
      if (!Number.isFinite(teamId)) {
        res.status(400).json({ error: 'Invalid team ID.' });
        return;
      }
      try {
        const auction = await claimAuctionTeam(req.params.roomId, teamId, req.user!);
        res.json({ auction });
      } catch (error) {
        const status = (error as { status?: number }).status ?? 500;
        res.status(status).json({ error: error instanceof Error ? error.message : 'Unable to claim team.' });
      }
    },
  );

  const auctionBidSchema = z.object({
    teamId: z.number().int().positive(),
    incrementLakhs: z.number().int().min(10).max(500).optional(),
  });

  app.post('/api/auction/:roomId/bid', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = auctionBidSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bid payload.' });
      return;
    }
    try {
      const auction = await placeAuctionBid(
        req.params.roomId,
        parsed.data.teamId,
        req.user!,
        parsed.data.incrementLakhs,
      );
      res.json({ auction });
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Bid rejected.' });
    }
  });

  const hammerSchema = z.object({
    action: z.enum(['sell', 'unsold', 'next', 'pause', 'resume', 'reset', 'reauction_unsold', 'rival_bid']),
  });

  app.post(
    '/api/auction/:roomId/hammer',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = hammerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid auctioneer action.' });
        return;
      }
      try {
        const auction = await runAuctionHammerAction(
          req.params.roomId,
          parsed.data.action,
          req.user!,
        );
        res.json({ auction });
      } catch (error) {
        const status = (error as { status?: number }).status ?? 500;
        res.status(status).json({ error: error instanceof Error ? error.message : 'Action failed.' });
      }
    },
  );

  const addAuctionPlayerSchema = z.object({
    name: z.string().trim().min(2).max(60),
    country: z.string().trim().min(2).max(40).default('India'),
    role: z.enum(['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper']),
    basePriceLakhs: z.number().int().min(20).max(500),
    rating: z.number().int().min(600).max(999).default(800),
    bowlingStyle: z.string().trim().max(60).optional(),
  });

  app.post(
    '/api/auction/:roomId/players',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = addAuctionPlayerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid player details.' });
        return;
      }
      try {
        const auction = await addCustomAuctionPlayer(req.params.roomId, parsed.data);
        res.json({ auction });
      } catch (error) {
        console.error('Add auction player error:', error);
        res.status(500).json({ error: 'Failed to add player to auction pool.' });
      }
    },
  );

  // ---- Leagues, Custom Playing XI Teams & Standings ----
  app.get('/api/leagues', async (_req, res) => {
    try {
      const items = await listLeagues();
      res.json({ leagues: items });
    } catch (error) {
      console.error('Load leagues error:', error);
      res.status(500).json({ error: 'Failed to load cricket leagues.' });
    }
  });

  app.get('/api/leagues/:leagueId/teams', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const teams = await listTeamsForLeague(req.params.leagueId, req.user?.id ?? null);
      res.json({ teams });
    } catch (error) {
      console.error('Load league teams error:', error);
      res.status(500).json({ error: 'Failed to load league teams.' });
    }
  });

  const createCustomTeamSchema = z.object({
    name: z.string().trim().min(2).max(50),
    shortName: z.string().trim().min(2).max(5),
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3B82F6'),
    secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#F5D565'),
    homeVenue: z.string().trim().min(2).max(80).default('Krikbuzz Arena'),
    playerIds: z.array(z.string().min(1)).min(2).max(15),
  });

  app.post('/api/leagues/:leagueId/teams', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = createCustomTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid team name, short code, colors, and at least 2 players.' });
      return;
    }
    try {
      const team = await createCustomTeam({
        userId: req.user!.id,
        leagueId: req.params.leagueId,
        ...parsed.data,
      });
      res.status(201).json({ team });
    } catch (error) {
      console.error('Create custom team error:', error);
      res.status(500).json({ error: 'Failed to save custom team.' });
    }
  });

  app.delete('/api/teams/:teamId', requireAuth, async (req: AuthenticatedRequest, res) => {
    const teamId = Number.parseInt(req.params.teamId, 10);
    if (!Number.isFinite(teamId)) {
      res.status(400).json({ error: 'Invalid team ID.' });
      return;
    }
    try {
      const ok = await deleteCustomTeam(teamId, req.user!.id, req.user!.role === 'admin');
      if (!ok) {
        res.status(404).json({ error: 'Custom team not found or cannot be deleted.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Unable to delete team.' });
    }
  });

  app.get('/api/leagues/:leagueId/standings', async (req, res) => {
    try {
      const standings = await getLeagueStandings(req.params.leagueId);
      res.json({ standings });
    } catch (error) {
      console.error('Load standings error:', error);
      res.status(500).json({ error: 'Failed to load league standings.' });
    }
  });

  // ---- 3D Cricket Stadium Game Persisted Sessions ----
  const gameSessionSchema = z.object({
    leagueId: z.string().trim().min(2).max(50).default('premier-t20'),
    mode: z.enum(['chase', 'full_match', 'bowling', 'bat_chase', 'bowl_challenge']).default('bat_chase'),
    playerName: z.string().trim().min(1).max(50),
    battingTeam: z.string().trim().min(2).max(30),
    bowlingTeam: z.string().trim().min(2).max(30),
    oversLimit: z.number().int().min(1).max(20),
    runs: z.number().int().min(0).max(500),
    wickets: z.number().int().min(0).max(10),
    ballsFaced: z.number().int().min(0).max(120),
    fours: z.number().int().min(0).max(80),
    sixes: z.number().int().min(0).max(60),
    target: z.number().int().min(1).max(500),
    won: z.boolean(),
    resultSummary: z.string().trim().max(180),
  });

  app.get('/api/arcade/sessions', async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(gameSessions)
        .orderBy(desc(gameSessions.runs), desc(gameSessions.createdAt))
        .limit(25);
      res.json({
        sessions: rows.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('Load game sessions error:', error);
      res.status(500).json({ error: 'Failed to load 3D game leaderboard.' });
    }
  });

  app.post('/api/arcade/sessions', optionalAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = gameSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid match session summary.' });
      return;
    }
    try {
      const [created] = await db
        .insert(gameSessions)
        .values({
          userId: req.user?.id ?? null,
          ...parsed.data,
        })
        .returning();

      // Update live PostgreSQL league points table / NRR automatically!
      await recordLeagueMatchResult({
        leagueId: parsed.data.leagueId,
        battingTeam: parsed.data.battingTeam,
        bowlingTeam: parsed.data.bowlingTeam,
        runsScored: parsed.data.runs,
        ballsFaced: parsed.data.ballsFaced,
        target: parsed.data.target,
        oversLimit: parsed.data.oversLimit,
        won: parsed.data.won,
        mode: parsed.data.mode,
      }).catch((err) => console.error('Standings update skipped:', err));

      res.status(201).json({
        session: { ...created, createdAt: created.createdAt.toISOString() },
      });
    } catch (error) {
      console.error('Save game session error:', error);
      res.status(500).json({ error: 'Failed to save 3D match score.' });
    }
  });

  // ---- HTTP + WebSocket Server + Frontend Serving ----
  const httpServer = http.createServer(app);
  const wsHub = new MatchWebSocketHub(httpServer, {
    getBallsSince,
    getSnapshot: getMatchSnapshot,
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
          return next();
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Krikbuzz Live server listening on http://0.0.0.0:${PORT}`);
    // Seed DEMO match, players, auctions, and leagues after server binds (never blocks startup)
    void Promise.all([ensureSeeded(), ensurePlayersAndAuctionSeeded(), ensureLeaguesSeeded()])
      .then(() => {
        demoSimulator.start();
      })
      .catch((err) => {
        console.error('Initial seed deferred until next request:', err instanceof Error ? err.message : err);
      });
  });

  const shutdown = () => {
    demoSimulator.stop();
    wsHub.close();
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void bootstrapServer();
