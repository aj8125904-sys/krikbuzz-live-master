import { useCallback, useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Shield, StepForward } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { SimulatorStatus, UserProfile } from '../shared/types';

interface AdminConsoleViewProps {
  user: UserProfile | null;
  onUserUpdated: (user: UserProfile) => void;
  onRequestSignIn: () => void;
  onFixturesChanged: () => void;
}

export function AdminConsoleView({
  user,
  onUserUpdated,
  onRequestSignIn,
  onFixturesChanged,
}: AdminConsoleViewProps) {
  const [passcode, setPasscode] = useState('');
  const [claimStatus, setClaimStatus] = useState<{
    envPasscodeConfigured: boolean;
    claimedHashExists: boolean;
  } | null>(null);
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof api.adminOverview>> | null>(
    null,
  );
  const [simulator, setSimulator] = useState<SimulatorStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Create fixture form state
  const [title, setTitle] = useState('');
  const [series, setSeries] = useState('Krikbuzz Invitational');
  const [format, setFormat] = useState<'T20' | 'ODI'>('T20');
  const [venue, setVenue] = useState('');
  const [teamA, setTeamA] = useState('');
  const [teamAShort, setTeamAShort] = useState('');
  const [teamB, setTeamB] = useState('');
  const [teamBShort, setTeamBShort] = useState('');

  const loadOverview = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    try {
      const data = await api.adminOverview();
      setOverview(data);
      setSimulator(data.simulator);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadOverview();
    } else if (user) {
      void api.adminStatus().then(setClaimStatus).catch(() => undefined);
    }
  }, [user, loadOverview]);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await api.claimAdmin(passcode);
      setAuthToken(res.token);
      onUserUpdated(res.user);
      setPasscode('');
      setMessage(
        res.mode === 'claimed'
          ? 'Admin passcode claimed and admin privileges enabled.'
          : 'Admin privileges unlocked.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock admin access.');
    } finally {
      setLoading(false);
    }
  };

  const runSim = async (
    action: 'pause' | 'resume' | 'step' | 'reset' | 'speed',
    intervalMs?: number,
  ) => {
    setError('');
    setMessage('');
    try {
      const res = await api.simulate('demo', { action, intervalMs });
      setSimulator(res.simulator);
      setMessage(`Simulator action "${action}" completed.`);
      await loadOverview();
      onFixturesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulator command failed.');
    }
  };

  const handleCreateFixture = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.createFixture({
        title,
        series,
        format,
        venue,
        teamA,
        teamAShort,
        teamB,
        teamBShort,
      });
      setTitle('');
      setVenue('');
      setTeamA('');
      setTeamAShort('');
      setTeamB('');
      setTeamBShort('');
      setMessage('Fixture created and added to schedule.');
      onFixturesChanged();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create fixture.');
    }
  };

  const handleModerate = async (msgId: number, action: 'hide' | 'restore') => {
    setError('');
    try {
      await api.moderateChat(msgId, action);
      setMessage(`Message #${msgId} updated (${action}).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation update failed.');
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <Shield className="w-10 h-10 text-[#3B82F6] mx-auto" />
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Admin Console
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Sign in to control the DEMO match simulator, create fixtures, moderate chat, and inspect audit logs.
        </p>
        <button
          type="button"
          onClick={onRequestSignIn}
          className="h-11 px-6 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-sm font-semibold cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  if (user.role !== 'admin') {
    const isFirstRun =
      claimStatus && !claimStatus.envPasscodeConfigured && !claimStatus.claimedHashExists;
    return (
      <div className="max-w-md mx-auto py-12 space-y-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {isFirstRun ? 'First-Run Admin Setup' : 'Admin Access Required'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isFirstRun
              ? 'No admin passcode is configured yet. Choose a passcode (6+ characters) to claim admin control for this workspace.'
              : 'Enter the admin passcode configured on the server to unlock simulator and moderation controls.'}
          </p>
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <form onSubmit={handleClaimAdmin} className="space-y-3">
            <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {isFirstRun ? 'Create Admin Passcode' : 'Admin Passcode'}
            </label>
            <input
              id="admin-passcode"
              type="password"
              required
              minLength={6}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isFirstRun ? 'Claim Admin Access' : 'Verify Passcode'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16 animate-fade-slide">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Admin Console
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Control the DEMO simulator, create fixtures, moderate flagged chat, and inspect audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Simulator Controls */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              DEMO Simulator Controls
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Status: {simulator?.running ? 'Running' : 'Paused'} · Interval: {simulator?.intervalMs ?? 2600}ms · Ticks: {simulator?.ticksExecuted ?? 0} · Clients: {overview?.demoClients ?? 0}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {simulator?.running ? (
              <button
                type="button"
                onClick={() => runSim('pause')}
                className="h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-4 h-4" /> Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={() => runSim('resume')}
                className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4" /> Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => runSim('step')}
              className="h-10 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <StepForward className="w-4 h-4" /> Step 1 Ball
            </button>
            <button
              type="button"
              onClick={() => runSim('reset')}
              className="h-10 px-4 rounded-lg border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> Reset DEMO
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 mr-2">Speed:</span>
          {[
            { label: 'Fast (1.0s)', ms: 1000 },
            { label: 'Brisk (1.8s)', ms: 1800 },
            { label: 'Default (2.6s)', ms: 2600 },
            { label: 'Slow (3.0s)', ms: 3000 },
          ].map((s) => (
            <button
              key={s.ms}
              type="button"
              onClick={() => runSim('speed', s.ms)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                simulator?.intervalMs === s.ms
                  ? 'border-[#3B82F6] bg-[#3B82F6]/10 text-[#3B82F6]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Fixture Form */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Create Upcoming Fixture
          </h2>
          <form onSubmit={handleCreateFixture} className="space-y-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Match title (e.g. Delhi vs Chennai · Match 4)"
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                placeholder="Series name"
                className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white"
              />
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as 'T20' | 'ODI')}
                aria-label="Match format"
                className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white"
              >
                <option value="T20">T20</option>
                <option value="ODI">ODI</option>
              </select>
            </div>
            <input
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Stadium & city"
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
                placeholder="Team A"
                className="col-span-2 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white"
              />
              <input
                required
                maxLength={6}
                value={teamAShort}
                onChange={(e) => setTeamAShort(e.target.value)}
                placeholder="Code"
                className="h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white uppercase"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
                placeholder="Team B"
                className="col-span-2 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white"
              />
              <input
                required
                maxLength={6}
                value={teamBShort}
                onChange={(e) => setTeamBShort(e.target.value)}
                placeholder="Code"
                className="h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white uppercase"
              />
            </div>
            <button
              type="submit"
              className="w-full h-10 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-sm font-semibold cursor-pointer"
            >
              Add Fixture
            </button>
          </form>
        </section>

        {/* Moderation Queue */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Chat Moderation Queue
          </h2>
          {!overview?.flaggedChat?.length ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No flagged or blocked chat messages at the moment.
            </p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto broadcast-scroll">
              {overview.flaggedChat.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {m.userName} · {m.moderationStatus}
                      {m.reportCount > 0 ? ` · ${m.reportCount} report(s)` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {m.moderationStatus !== 'hidden' && (
                        <button
                          type="button"
                          onClick={() => handleModerate(m.id, 'hide')}
                          className="text-red-600 dark:text-red-400 font-medium hover:underline cursor-pointer"
                        >
                          Hide
                        </button>
                      )}
                      {m.moderationStatus === 'hidden' && (
                        <button
                          type="button"
                          onClick={() => handleModerate(m.id, 'restore')}
                          className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200">{m.text}</p>
                  {m.moderationReason && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Reason: {m.moderationReason}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Audit Log */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Audit Log
          </h2>
        </div>
        <div className="overflow-x-auto max-h-72 broadcast-scroll">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th className="px-5 py-2.5 text-left font-medium">Time</th>
                <th className="px-5 py-2.5 text-left font-medium">Actor</th>
                <th className="px-5 py-2.5 text-left font-medium">Action</th>
                <th className="px-5 py-2.5 text-left font-medium">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono">
              {(overview?.auditLogs ?? []).map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-2.5 tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="px-5 py-2.5 font-sans text-slate-800 dark:text-slate-200">
                    {log.actorName}
                  </td>
                  <td className="px-5 py-2.5 text-[#3B82F6]">{log.action}</td>
                  <td className="px-5 py-2.5 text-slate-600 dark:text-slate-400">{log.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
