import { useMemo, useState } from 'react';
import {
  Check,
  Gamepad2,
  Plus,
  Search,
  Shield,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  CustomTeamRecord,
  LeagueRecord,
  LeagueStandingRecord,
  PlayerCatalogItem,
  UserProfile,
} from '../shared/types';

interface TeamLeagueBuilderProps {
  user: UserProfile | null;
  leagues: LeagueRecord[];
  selectedLeagueId: string;
  onChangeLeague: (leagueId: string) => void;
  players: PlayerCatalogItem[];
  teams: CustomTeamRecord[];
  standings: LeagueStandingRecord[];
  loading?: boolean;
  onTeamsChanged: () => void;
  onRequestSignIn: () => void;
  onSelectMatchTeams: (payload: {
    leagueId: string;
    myTeam: CustomTeamRecord;
    opponent: CustomTeamRecord;
  }) => void;
}

const ROLE_FILTERS = ['All', 'Batter', 'All-Rounder', 'Wicketkeeper', 'Bowler'] as const;

const JERSEY_SWATCHES = [
  '#2563EB',
  '#E11D48',
  '#6D28D9',
  '#059669',
  '#D97706',
  '#0284C7',
  '#DB2777',
  '#1E293B',
  '#F59E0B',
  '#10B981',
];

const SECONDARY_SWATCHES = ['#F5D565', '#DCF29B', '#FFFFFF', '#FDE047', '#38BDF8', '#FDA4AF'];

function formatNrr(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return `${num >= 0 ? '+' : ''}${num.toFixed(3)}`;
}

export function TeamLeagueBuilder({
  user,
  leagues,
  selectedLeagueId,
  onChangeLeague,
  players,
  teams,
  standings,
  loading = false,
  onTeamsChanged,
  onRequestSignIn,
  onSelectMatchTeams,
}: TeamLeagueBuilderProps) {
  const [subTab, setSubTab] = useState<'standings' | 'builder'>('standings');
  const [teamName, setTeamName] = useState('');
  const [shortName, setShortName] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#2563EB');
  const [secondaryColor, setSecondaryColor] = useState('#F5D565');
  const [homeVenue, setHomeVenue] = useState('Wankhede Stadium, Mumbai');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_FILTERS)[number]>('All');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeLeague = leagues.find((l) => l.id === selectedLeagueId) ?? leagues[0] ?? null;

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (roleFilter !== 'All' && p.role !== roleFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        p.bowlingStyle.toLowerCase().includes(q)
      );
    });
  }, [players, roleFilter, search]);

  const selectedPlayers = useMemo(() => {
    const map = new Map(players.map((p) => [p.id, p]));
    return selectedIds.map((id) => map.get(id)).filter((p): p is PlayerCatalogItem => Boolean(p));
  }, [players, selectedIds]);

  const roleStats = useMemo(() => {
    let bat = 0;
    let wk = 0;
    let ar = 0;
    let bwl = 0;
    let totalRating = 0;
    for (const p of selectedPlayers) {
      totalRating += p.rating;
      if (p.role === 'Batter') bat += 1;
      else if (p.role === 'Wicketkeeper') wk += 1;
      else if (p.role === 'All-Rounder') ar += 1;
      else bwl += 1;
    }
    return {
      bat,
      wk,
      ar,
      bwl,
      avgRating: selectedPlayers.length > 0 ? Math.round(totalRating / selectedPlayers.length) : 0,
    };
  }, [selectedPlayers]);

  const togglePlayer = (playerId: string) => {
    setFeedback(null);
    setSelectedIds((prev) => {
      if (prev.includes(playerId)) return prev.filter((id) => id !== playerId);
      if (prev.length >= 15) {
        setFeedback({ type: 'err', text: 'A squad can contain up to 15 players.' });
        return prev;
      }
      return [...prev, playerId];
    });
  };

  const autoFillBalancedXI = () => {
    const sorted = [...players].sort((a, b) => b.rating - a.rating);
    const pick = (role: string, count: number) =>
      sorted.filter((p) => p.role === role).slice(0, count).map((p) => p.id);
    const xi = Array.from(
      new Set([
        ...pick('Batter', 4),
        ...pick('Wicketkeeper', 1),
        ...pick('All-Rounder', 3),
        ...pick('Bowler', 3),
      ]),
    );
    for (const p of sorted) {
      if (xi.length >= 11) break;
      if (!xi.includes(p.id)) xi.push(p.id);
    }
    setSelectedIds(xi.slice(0, 11));
    setFeedback({ type: 'ok', text: 'Auto-filled a balanced 11-player XI from the catalog.' });
  };

  const handleSaveTeam = async () => {
    if (!user) {
      onRequestSignIn();
      return;
    }
    if (!activeLeague) return;
    if (teamName.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Enter a team name (at least 2 characters).' });
      return;
    }
    const cleanShort = shortName.trim().toUpperCase();
    if (cleanShort.length < 2 || cleanShort.length > 5) {
      setFeedback({ type: 'err', text: 'Short code must be 2 to 5 letters (e.g. INDX).' });
      return;
    }
    if (selectedIds.length < 2) {
      setFeedback({ type: 'err', text: 'Select at least 2 players (11 recommended for a full XI).' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await api.createCustomTeam(activeLeague.id, {
        name: teamName.trim(),
        shortName: cleanShort,
        primaryColor,
        secondaryColor,
        homeVenue: homeVenue.trim() || 'Indigo Arena Stadium',
        playerIds: selectedIds,
      });
      setTeamName('');
      setShortName('');
      setSelectedIds([]);
      setFeedback({ type: 'ok', text: `Saved ${cleanShort} to ${activeLeague.name}.` });
      onTeamsChanged();
      setSubTab('standings');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save custom team.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTeam = async (team: CustomTeamRecord) => {
    if (!user) {
      onRequestSignIn();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await api.deleteCustomTeam(team.id);
      setFeedback({ type: 'ok', text: `Removed ${team.name}.` });
      onTeamsChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not delete team.',
      });
    } finally {
      setBusy(false);
    }
  };

  const launchTeamVsOpponent = (myTeam: CustomTeamRecord) => {
    const opp = teams.find((t) => t.id !== myTeam.id) ?? myTeam;
    if (!activeLeague) return;
    onSelectMatchTeams({ leagueId: activeLeague.id, myTeam, opponent: opp });
  };

  return (
    <div className="space-y-5">
      {/* League Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {leagues.map((league) => {
          const isActive = league.id === selectedLeagueId;
          return (
            <button
              key={league.id}
              type="button"
              onClick={() => onChangeLeague(league.id)}
              className={`text-left rounded-2xl p-4 border transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#1D1754] border-[#F5D565] shadow-[0_0_0_1px_rgba(245,213,101,0.5)]'
                  : 'bg-[#161242] border-[#312A75] hover:border-[#F5D565]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className="font-mono text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider text-[#110D35]"
                  style={{ backgroundColor: league.accentColor }}
                >
                  {league.format} · {league.oversDefault} ov
                </span>
                <span className="font-mono text-[11px] text-[#DDD6FE]/70">{league.country}</span>
              </div>
              <div className="font-poster text-lg text-[#FFFDF5] tracking-wide leading-tight">
                {league.name}
              </div>
              <p className="text-xs text-[#DDD6FE]/75 mt-1 line-clamp-2">{league.description}</p>
            </button>
          );
        })}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[#110D35] p-1 border border-[#312A75]">
          <button
            type="button"
            onClick={() => setSubTab('standings')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'standings'
                ? 'bg-[#F5D565] text-[#110D35]'
                : 'text-[#DDD6FE] hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            Points Table &amp; Teams ({teams.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('builder')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'builder'
                ? 'bg-[#F5D565] text-[#110D35]'
                : 'text-[#DDD6FE] hover:text-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Build Custom XI
          </button>
        </div>

        {activeLeague && (
          <div className="font-mono text-[11px] text-[#DDD6FE]/80">
            Active League:{' '}
            <span className="text-[#F5D565] font-bold">{activeLeague.name}</span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'standings' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Standings Table */}
          <div className="lg:col-span-7 mi-card rounded-2xl overflow-hidden bg-[#161242] border border-[#312A75]">
            <div className="px-5 py-3.5 border-b border-[#312A75] flex items-center justify-between">
              <h3 className="font-poster text-xl text-[#FFFDF5] tracking-wide flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#F5D565]" />
                League Standings
              </h3>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#DCF29B]">
                Live PostgreSQL Sync
              </span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-[#DDD6FE]/75">Loading standings...</div>
            ) : standings.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#DDD6FE]/75">
                No standings yet for this league. Play a 3D match to record the first result.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#110D35] text-[#DDD6FE]/70 font-mono uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Pos</th>
                      <th className="py-2.5 px-3">Team</th>
                      <th className="py-2.5 px-2 text-right">P</th>
                      <th className="py-2.5 px-2 text-right">W</th>
                      <th className="py-2.5 px-2 text-right">L</th>
                      <th className="py-2.5 px-2 text-right">T</th>
                      <th className="py-2.5 px-2 text-right">Pts</th>
                      <th className="py-2.5 px-3 text-right">NRR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2B2468]">
                    {standings.map((row, idx) => (
                      <tr key={row.id} className="hover:bg-[#1E1859]/70 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#F5D565] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="font-bold text-[#FFFDF5]">{row.teamName}</span>
                            <span className="font-mono text-[10px] text-[#DDD6FE]/60">
                              {row.teamShort}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#DDD6FE]">
                          {row.played}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-300">
                          {row.won}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-300">
                          {row.lost}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#DDD6FE]/80">
                          {row.tied}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums text-[#F5D565]">
                          {row.points}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                            row.nrr >= 0 ? 'text-[#DCF29B]' : 'text-rose-300'
                          }`}
                        >
                          {formatNrr(row.nrr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Squads in League */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-poster text-xl text-[#FFFDF5] tracking-wide flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#DCF29B]" />
                League Teams
              </h3>
              <button
                type="button"
                onClick={() => setSubTab('builder')}
                className="text-xs font-bold text-[#F5D565] hover:underline cursor-pointer"
              >
                + New Custom XI
              </button>
            </div>

            {teams.map((team) => {
              const canDelete =
                !team.isPreset && user && (team.userId === user.id || user.role === 'admin');
              return (
                <div
                  key={team.id}
                  className="rounded-2xl bg-[#161242] border border-[#312A75] p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-poster text-sm tracking-wide shrink-0 border-2"
                      style={{
                        backgroundColor: team.primaryColor,
                        borderColor: team.secondaryColor,
                        color: '#FFFDF5',
                      }}
                    >
                      {team.shortName}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-[#FFFDF5] truncate">
                          {team.name}
                        </span>
                        {!team.isPreset && (
                          <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#F5D565]/20 text-[#F5D565]">
                            Custom
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#DDD6FE]/70 truncate">
                        {team.playerIds.length} players · {team.homeVenue}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => launchTeamVsOpponent(team)}
                      className="mi-btn-gold px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Gamepad2 className="w-3.5 h-3.5" />
                      Play
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteTeam(team)}
                        aria-label={`Delete ${team.name}`}
                        className="p-1.5 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Team Builder Panel */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Team Identity Form */}
          <div className="lg:col-span-5 space-y-4 rounded-2xl bg-[#161242] border border-[#312A75] p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-poster text-xl text-[#FFFDF5] tracking-wide flex items-center gap-2">
                <Users className="w-4 h-4 text-[#F5D565]" />
                Create Playing XI
              </h3>
              <button
                type="button"
                onClick={autoFillBalancedXI}
                className="text-[11px] font-bold text-[#DCF29B] hover:underline cursor-pointer"
              >
                Auto-fill XI
              </button>
            </div>

            {!user && (
              <div className="rounded-xl bg-[#241C68] border border-[#F5D565]/40 p-3 flex items-center justify-between gap-3">
                <span className="text-xs text-[#FFFDF5]">
                  Sign in to save your custom team to PostgreSQL.
                </span>
                <button
                  type="button"
                  onClick={onRequestSignIn}
                  className="mi-btn-gold px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#DDD6FE]/70">
                  Team Name
                </label>
                <input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. Indigo Super Kings"
                  className="w-full h-10 rounded-xl bg-[#110D35] border border-[#312A75] px-3 text-sm text-[#FFFDF5] focus:outline-none focus:border-[#F5D565]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#DDD6FE]/70">
                  Code (2-5)
                </label>
                <input
                  value={shortName}
                  maxLength={5}
                  onChange={(e) => setShortName(e.target.value.toUpperCase())}
                  placeholder="ISK"
                  className="w-full h-10 rounded-xl bg-[#110D35] border border-[#312A75] px-3 text-sm font-mono uppercase text-[#FFFDF5] focus:outline-none focus:border-[#F5D565]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono uppercase text-[#DDD6FE]/70">
                Home Venue
              </label>
              <input
                value={homeVenue}
                onChange={(e) => setHomeVenue(e.target.value)}
                placeholder="Wankhede Stadium, Mumbai"
                className="w-full h-10 rounded-xl bg-[#110D35] border border-[#312A75] px-3 text-sm text-[#FFFDF5] focus:outline-none focus:border-[#F5D565]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase text-[#DDD6FE]/70">
                Primary Jersey Color
              </div>
              <div className="flex flex-wrap gap-2">
                {JERSEY_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Primary color ${hex}`}
                    onClick={() => setPrimaryColor(hex)}
                    className={`w-7 h-7 rounded-lg border-2 transition-transform cursor-pointer ${
                      primaryColor === hex ? 'border-[#FFFDF5] scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase text-[#DDD6FE]/70">
                Trim / Accent Color
              </div>
              <div className="flex flex-wrap gap-2">
                {SECONDARY_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Secondary color ${hex}`}
                    onClick={() => setSecondaryColor(hex)}
                    className={`w-7 h-7 rounded-lg border-2 transition-transform cursor-pointer ${
                      secondaryColor === hex ? 'border-[#E11D48] scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Selected XI Summary */}
            <div className="rounded-xl bg-[#110D35] border border-[#2B2468] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#FFFDF5]">
                  Selected Squad: {selectedIds.length} / 15
                </span>
                <span className="font-mono text-[#F5D565]">AVG RTG {roleStats.avgRating}</span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center font-mono text-[10px]">
                <div className="rounded-lg bg-[#1A154A] py-1.5 text-[#DDD6FE]">
                  BAT <strong className="text-white">{roleStats.bat}</strong>
                </div>
                <div className="rounded-lg bg-[#1A154A] py-1.5 text-[#DDD6FE]">
                  WK <strong className="text-white">{roleStats.wk}</strong>
                </div>
                <div className="rounded-lg bg-[#1A154A] py-1.5 text-[#DDD6FE]">
                  AR <strong className="text-white">{roleStats.ar}</strong>
                </div>
                <div className="rounded-lg bg-[#1A154A] py-1.5 text-[#DDD6FE]">
                  BWL <strong className="text-white">{roleStats.bwl}</strong>
                </div>
              </div>
              {selectedPlayers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 max-h-24 overflow-y-auto">
                  {selectedPlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePlayer(p.id)}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#292170] text-[#FFFDF5] hover:bg-rose-800 cursor-pointer"
                    >
                      {p.shortName} ×
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveTeam()}
              className="w-full mi-btn-crimson h-11 rounded-xl font-bold text-sm tracking-wide cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving to PostgreSQL...' : `Save Squad to ${activeLeague?.shortName ?? 'League'}`}
            </button>
          </div>

          {/* Player Catalog Picker */}
          <div className="lg:col-span-7 rounded-2xl bg-[#161242] border border-[#312A75] p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-[#DDD6FE]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search 56 players by name, country, bowling..."
                  className="w-full h-9 rounded-xl bg-[#110D35] border border-[#312A75] pl-9 pr-3 text-xs text-[#FFFDF5] focus:outline-none focus:border-[#F5D565]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ROLE_FILTERS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase cursor-pointer ${
                      roleFilter === r
                        ? 'bg-[#F5D565] text-[#110D35]'
                        : 'bg-[#110D35] text-[#DDD6FE] border border-[#312A75] hover:border-[#F5D565]/50'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-1">
              {filteredPlayers.map((player) => {
                const picked = selectedIds.includes(player.id);
                return (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => togglePlayer(player.id)}
                    className={`text-left rounded-xl p-3 border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      picked
                        ? 'bg-[#261E68] border-[#F5D565]'
                        : 'bg-[#110D35] border-[#2B2468] hover:border-[#6D5FD6]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs text-[#FFFDF5] truncate">
                          {player.name}
                        </span>
                        <span className="font-mono text-[9px] text-[#F5D565] font-bold">
                          {player.rating}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#DDD6FE]/70 truncate">
                        {player.country} · {player.role} · {player.bowlingStyle}
                      </div>
                      <div className="font-mono text-[9px] text-[#DCF29B]/80 mt-0.5 tabular-nums">
                        Avg {player.battingAvg.toFixed(1)} · SR {player.strikeRate.toFixed(0)} · Wkt{' '}
                        {player.careerWickets}
                      </div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center ${
                        picked ? 'bg-[#F5D565] text-[#110D35]' : 'bg-[#1D1754] text-[#DDD6FE]/60'
                      }`}
                    >
                      {picked ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
