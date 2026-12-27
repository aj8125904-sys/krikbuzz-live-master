import { useEffect, useRef, useState } from 'react';
import type {
  BallRecord,
  ChatMessageRecord,
  LeaderboardEntry,
  MatchSnapshotState,
  SimulatorStatus,
} from '../shared/types';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface SocketHandlers {
  onSnapshot?: (snapshot: MatchSnapshotState) => void;
  onBall?: (ball: BallRecord, snapshot?: MatchSnapshotState, replayed?: boolean) => void;
  onCommentaryUpdate?: (seq: number, commentary: string, source: 'ai' | 'deterministic') => void;
  onChat?: (message: ChatMessageRecord) => void;
  onChatModerated?: (messageId: number, status: string) => void;
  onLeaderboard?: (leaderboard: LeaderboardEntry[]) => void;
  onInningsSummary?: (inningsNumber: number, summary: string[]) => void;
  onSimulatorStatus?: (status: SimulatorStatus) => void;
  onReset?: (snapshot: MatchSnapshotState) => void;
}

export function useMatchSocket(
  matchId: string | null,
  lastSeq: number,
  enabled: boolean,
  handlers: SocketHandlers,
): { status: ConnectionStatus; activeClients: number } {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [activeClients, setActiveClients] = useState(1);

  const lastSeqRef = useRef(lastSeq);
  const handlersRef = useRef(handlers);
  useEffect(() => {
    lastSeqRef.current = Math.max(lastSeqRef.current, lastSeq);
  }, [lastSeq]);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!matchId || !enabled) {
      setStatus('offline');
      return;
    }

    lastSeqRef.current = lastSeq;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setStatus('connected');
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const data = JSON.parse(event.data) as Record<string, unknown>;
          const type = String(data['type'] ?? '');
          const h = handlersRef.current;

          if (type === 'connected') {
            if (data['snapshot']) {
              const snap = data['snapshot'] as MatchSnapshotState;
              if (typeof snap.lastSeq === 'number') {
                lastSeqRef.current = snap.lastSeq;
              }
              h.onSnapshot?.(snap);
            }
            if (typeof data['activeClients'] === 'number') {
              setActiveClients(data['activeClients']);
            }
          } else if (type === 'presence' && typeof data['activeClients'] === 'number') {
            setActiveClients(data['activeClients']);
          } else if (type === 'ball' && data['ball']) {
            const ball = data['ball'] as BallRecord;
            if (typeof ball.seq === 'number' && ball.seq > lastSeqRef.current) {
              lastSeqRef.current = ball.seq;
            }
            h.onBall?.(
              ball,
              data['snapshot'] as MatchSnapshotState | undefined,
              Boolean(data['replayed']),
            );
          } else if (type === 'commentary_update' && typeof data['seq'] === 'number') {
            h.onCommentaryUpdate?.(
              data['seq'],
              String(data['commentary'] ?? ''),
              data['commentarySource'] === 'ai' ? 'ai' : 'deterministic',
            );
          } else if (type === 'chat' && data['message']) {
            h.onChat?.(data['message'] as ChatMessageRecord);
          } else if (type === 'chat_moderated' && typeof data['messageId'] === 'number') {
            h.onChatModerated?.(data['messageId'], String(data['status'] ?? 'hidden'));
          } else if (type === 'leaderboard' && Array.isArray(data['leaderboard'])) {
            h.onLeaderboard?.(data['leaderboard'] as LeaderboardEntry[]);
          } else if (type === 'innings_summary' && Array.isArray(data['summary'])) {
            h.onInningsSummary?.(
              Number(data['inningsNumber'] ?? 1),
              data['summary'] as string[],
            );
          } else if (type === 'simulator_status' && data['status']) {
            h.onSimulatorStatus?.(data['status'] as SimulatorStatus);
          } else if (type === 'match_reset' && data['snapshot']) {
            lastSeqRef.current = 0;
            h.onReset?.(data['snapshot'] as MatchSnapshotState);
          }
        } catch {
          // ignore malformed payload
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        scheduleReconnect();
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      attempt += 1;
      setStatus('reconnecting');
      const delay = Math.min(10_000, 600 * Math.pow(1.6, Math.min(attempt, 6)) + Math.random() * 250);
      retryTimer = setTimeout(connect, delay);
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [matchId, enabled]);

  return { status, activeClients };
}
