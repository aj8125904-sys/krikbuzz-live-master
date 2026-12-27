import { EventEmitter } from 'node:events';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { BallRecord } from '../shared/types.ts';

export interface RealtimeEnvelope {
  type:
    | 'connected'
    | 'ball'
    | 'commentary_update'
    | 'snapshot'
    | 'chat'
    | 'chat_moderated'
    | 'leaderboard'
    | 'innings_summary'
    | 'simulator_status'
    | 'match_reset'
    | 'presence'
    | 'auction_update'
    | 'auction_hammer'
    | 'error';
  matchId: string;
  seq?: number;
  occurredAt: string;
  [key: string]: unknown;
}

export interface BroadcastBus {
  publish(matchId: string, event: RealtimeEnvelope): void;
  subscribe(matchId: string, listener: (event: RealtimeEnvelope) => void): () => void;
}

class InProcessBroadcastBus implements BroadcastBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  publish(matchId: string, event: RealtimeEnvelope): void {
    this.emitter.emit(`match:${matchId}`, event);
    this.emitter.emit('match:*', event);
  }

  subscribe(matchId: string, listener: (event: RealtimeEnvelope) => void): () => void {
    const channel = `match:${matchId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }
}

export const broadcastBus: BroadcastBus = new InProcessBroadcastBus();

interface WsClientMeta {
  ws: WebSocket;
  matchId: string;
  isAlive: boolean;
}

export interface ReplayProvider {
  getBallsSince(matchId: string, sinceSeq: number): Promise<BallRecord[]>;
  getSnapshot(matchId: string): Promise<unknown | null>;
}

export class MatchWebSocketHub {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<WsClientMeta>();
  private readonly unsubs = new Map<WebSocket, () => void>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(httpServer: HttpServer, replayProvider: ReplayProvider) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });

    this.wss.on('connection', async (ws, req) => {
      const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
      const matchId = url.searchParams.get('matchId')?.trim() || 'demo';
      const sinceRaw = url.searchParams.get('since');
      const sinceSeq = sinceRaw !== null && sinceRaw !== '' ? Math.max(0, Number.parseInt(sinceRaw, 10) || 0) : null;

      const meta: WsClientMeta = { ws, matchId, isAlive: true };
      this.clients.add(meta);

      // Buffer live events while replaying missed events so ordering is strictly preserved
      const liveQueue: RealtimeEnvelope[] = [];
      let replaying = true;
      let lastSentSeq = sinceSeq ?? -1;

      const unsub = broadcastBus.subscribe(matchId, (event) => {
        if (replaying) {
          liveQueue.push(event);
          return;
        }
        if (event.type === 'ball' && typeof event.seq === 'number') {
          if (event.seq <= lastSentSeq) return;
          lastSentSeq = event.seq;
        }
        this.safeSend(ws, event);
      });
      this.unsubs.set(ws, unsub);

      ws.on('pong', () => {
        meta.isAlive = true;
      });

      ws.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString()) as { type?: string };
          if (parsed.type === 'ping') {
            this.safeSend(ws, {
              type: 'connected',
              matchId,
              occurredAt: new Date().toISOString(),
              pong: true,
            });
          }
        } catch {
          // ignore malformed client frames
        }
      });

      ws.on('close', () => {
        this.clients.delete(meta);
        const dispose = this.unsubs.get(ws);
        if (dispose) dispose();
        this.unsubs.delete(ws);
        this.broadcastPresence(matchId);
      });

      ws.on('error', () => {
        ws.terminate();
      });

      try {
        const isAuctionChannel = matchId.startsWith('auction:');
        const snapshot = (isAuctionChannel
          ? null
          : await replayProvider.getSnapshot(matchId)) as { lastSeq?: number } | null;

        // If client had a higher seq than current DB snapshot (e.g., cached pre-reset seq),
        // reset replay cursor so the client catches up cleanly instead of dropping new balls.
        let effectiveSinceSeq = sinceSeq;
        if (
          !isAuctionChannel &&
          snapshot &&
          typeof snapshot.lastSeq === 'number' &&
          effectiveSinceSeq !== null &&
          effectiveSinceSeq > snapshot.lastSeq
        ) {
          effectiveSinceSeq = 0;
          lastSentSeq = -1;
        }

        const currentCount = this.getMatchClientCount(matchId);
        this.safeSend(ws, {
          type: 'connected',
          matchId,
          occurredAt: new Date().toISOString(),
          snapshot,
          activeClients: currentCount,
        });
        this.broadcastPresence(matchId);

        // Replay missed balls strictly in ascending seq order before live events
        if (!isAuctionChannel && effectiveSinceSeq !== null) {
          const missed = await replayProvider.getBallsSince(matchId, effectiveSinceSeq);
          for (const ball of missed) {
            if (ball.seq > lastSentSeq) {
              lastSentSeq = ball.seq;
            }
            this.safeSend(ws, {
              type: 'ball',
              matchId,
              seq: ball.seq,
              occurredAt: ball.createdAt,
              ball,
              replayed: true,
            });
          }
        }
      } catch (err) {
        console.error('WebSocket replay failed:', err);
        this.safeSend(ws, {
          type: 'error',
          matchId,
          occurredAt: new Date().toISOString(),
          message: 'Replay temporarily unavailable. Please reconnect.',
        });
      } finally {
        replaying = false;
        while (liveQueue.length > 0) {
          const queued = liveQueue.shift()!;
          if (queued.type === 'ball' && typeof queued.seq === 'number') {
            if (queued.seq <= lastSentSeq) continue;
            lastSentSeq = queued.seq;
          }
          this.safeSend(ws, queued);
        }
      }
    });

    this.heartbeatTimer = setInterval(() => {
      const affected = new Set<string>();
      for (const meta of this.clients) {
        if (!meta.isAlive) {
          meta.ws.terminate();
          this.clients.delete(meta);
          affected.add(meta.matchId);
          continue;
        }
        meta.isAlive = false;
        try {
          meta.ws.ping();
        } catch {
          meta.ws.terminate();
          this.clients.delete(meta);
          affected.add(meta.matchId);
        }
      }
      for (const mId of affected) {
        this.broadcastPresence(mId);
      }
    }, 25_000);
  }

  getMatchClientCount(matchId: string): number {
    let count = 0;
    for (const meta of this.clients) {
      if (meta.matchId === matchId && meta.ws.readyState === WebSocket.OPEN) {
        count += 1;
      }
    }
    return count;
  }

  broadcastPresence(matchId: string): void {
    const activeClients = this.getMatchClientCount(matchId);
    const envelope: RealtimeEnvelope = {
      type: 'presence',
      matchId,
      occurredAt: new Date().toISOString(),
      activeClients,
    };
    for (const meta of this.clients) {
      if (meta.matchId === matchId && meta.ws.readyState === WebSocket.OPEN) {
        this.safeSend(meta.ws, envelope);
      }
    }
  }

  getTotalClients(): number {
    return this.clients.size;
  }

  private safeSend(ws: WebSocket, payload: RealtimeEnvelope): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // socket closing
    }
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.wss.close();
  }
}
