import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getChallenges, acceptChallenge, declineChallenge, Challenge } from '../../db/authApi';
import { useAuthStore } from '../../store/authStore';
import { useI18n } from '../../i18n';
import { formatTimeControl } from '../../utils/timeControl';
import { Swords } from 'lucide-react';
import TimeControlIcon, { timeControlIconId } from '../UI/TimeControlIcon';
import CountryBadge from '../UI/CountryBadge';

// Prominent menu banner for pending incoming challenges so they aren't missed
// behind the header icon. Self-contained: polls, and accepts/declines inline
// (accept navigates straight into the room). Renders nothing when there are none.
export default function IncomingChallengesBanner() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user, pollChallenges } = useAuthStore();
  const [incoming, setIncoming] = useState<Challenge[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (!user) { setIncoming([]); return; }
    try {
      const all = await getChallenges();
      setIncoming(all.filter(c => c.toUserId === user.id && c.status === 'pending'));
    } catch {
      /* ignore transient errors */
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    refresh();
    const iv = setInterval(refresh, 8000);
    return () => clearInterval(iv);
  }, [refresh, user?.id]);

  const accept = async (c: Challenge) => {
    setBusyId(c.id);
    try {
      const { roomId } = await acceptChallenge(c.id);
      pollChallenges();
      navigate(`/room/${roomId}`);
    } catch {
      setBusyId(null);
    }
  };

  const decline = async (c: Challenge) => {
    setBusyId(c.id);
    try {
      await declineChallenge(c.id);
      setIncoming(prev => prev.filter(x => x.id !== c.id));
      pollChallenges();
    } finally {
      setBusyId(null);
    }
  };

  if (incoming.length === 0) return null;

  return (
    <div className="w-full bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-200/80 dark:border-gray-700 border-l-4 border-l-indigo-500 p-4 mb-4">
      <h2 className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300 uppercase tracking-wide mb-3">
        <Swords size={15} strokeWidth={1.8} />
        {t.incomingChallenges} ({incoming.length})
      </h2>
      <div className="flex flex-col gap-2">
        {incoming.map(c => (
          <div
            key={c.id}
            className="flex items-center gap-3 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-800 dark:text-gray-100 min-w-0">
                {c.fromCountry && <CountryBadge country={c.fromCountry} size={16} className="flex-shrink-0" />}
                <span className="truncate">{c.fromUsername}</span>
                <span className="text-xs text-indigo-500 dark:text-indigo-300 flex-shrink-0">{c.fromRating}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-200">
                  <TimeControlIcon id={timeControlIconId(c.timeControlBaseMs, c.timeControlIncrementMs)} />
                  {formatTimeControl(t, c.timeControlBaseMs, c.timeControlIncrementMs)}
                </span>
                <span className="font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700">{c.boardSize}</span>
                <span className={`px-1.5 py-0.5 rounded font-medium ${
                  c.rated
                    ? 'bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300'
                    : 'bg-gray-200 dark:bg-gray-600 text-gray-500 dark:text-gray-400'
                }`}>
                  {c.rated ? t.lobbyRated : t.lobbyUnrated}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => accept(c)}
                className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50"
              >
                {t.accepted}
              </button>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => decline(c)}
                className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 transition-colors disabled:opacity-50"
              >
                {t.decline}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
