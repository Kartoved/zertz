import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { getPendingRooms, getOpenRooms, deleteRoom, PendingRoom } from '../../db/roomsApi';
import { deleteGame } from '../../db/gamesStorage';
import { useGameStore } from '../../store/gameStore';
import { ArrowRight, Bot, Check, Copy, DoorOpen, LockKeyhole, Plus, Users, X } from 'lucide-react';
import EmptyState from '../UI/EmptyState';
import TimeControlIcon, { timeControlIconId } from '../UI/TimeControlIcon';
import CountryBadge from '../UI/CountryBadge';

interface RoomsPanelProps {
  onCreateGame: () => void;
  onPlayLocal: () => void;
  onPlayBot: () => void;
}

function formatTimeControl(baseMs: number | null, incMs: number | null): string {
  if (!baseMs) return '∞';
  const mins = Math.round(baseMs / 60000);
  if (incMs === -1) return `${mins}d`;
  const inc = Math.round((incMs || 0) / 1000);
  return `${mins}+${inc}`;
}

function RoomMeta({ room, t }: { room: PendingRoom; t: any }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {room.requiresPassword && (
        <span title={t.roomPassword} className="inline-flex text-amber-700 dark:text-amber-400">
          <LockKeyhole size={15} aria-label={t.roomPassword} />
        </span>
      )}
      <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 font-mono text-gray-600 dark:text-gray-300">{room.boardSize}</span>
      <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
        <TimeControlIcon id={timeControlIconId(room.timeControlBaseMs, room.timeControlIncrementMs)} />
        {formatTimeControl(room.timeControlBaseMs, room.timeControlIncrementMs)}
      </span>
      <span className={`text-xs px-1.5 py-0.5 rounded-md border font-medium ${room.rated ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300' : 'bg-gray-50 dark:bg-gray-700 border-gray-200 dark:border-gray-600 text-gray-500 dark:text-gray-400'}`}>
        {room.rated ? t.lobbyRated : t.lobbyUnrated}
      </span>
    </div>
  );
}

export default function RoomsPanel({ onCreateGame, onPlayLocal, onPlayBot }: RoomsPanelProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { refreshSavedGames } = useGameStore();

  const [myRooms, setMyRooms] = useState<PendingRoom[]>([]);
  const [openRooms, setOpenRooms] = useState<PendingRoom[]>([]);
  const [copiedRoomId, setCopiedRoomId] = useState<number | null>(null);

  const fetchRooms = useCallback(async () => {
    // Always fetch public open rooms (guests too)
    try {
      const all = await getOpenRooms();
      setOpenRooms(all);
    } catch { /* ignore */ }

    // My rooms only when authenticated
    if (user) {
      try {
        const mine = await getPendingRooms();
        setMyRooms(mine);
      } catch { /* ignore */ }
    } else {
      setMyRooms([]);
    }
  }, [user]);

  useEffect(() => {
    fetchRooms();
    const id = setInterval(fetchRooms, 5000);
    return () => clearInterval(id);
  }, [fetchRooms]);

  const handleCopy = useCallback((roomId: number) => {
    navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
    setCopiedRoomId(roomId);
    setTimeout(() => setCopiedRoomId(id => id === roomId ? null : id), 1800);
  }, []);

  const handleCancel = useCallback(async (roomId: number) => {
    try {
      await deleteRoom(roomId);
      setMyRooms(rs => rs.filter(r => r.id !== roomId));
      setOpenRooms(rs => rs.filter(r => r.id !== roomId));
      await deleteGame(String(roomId)).catch(() => {});
      await refreshSavedGames();
    } catch { /* ignore */ }
  }, [refreshSavedGames]);

  const myRoomIds = new Set(myRooms.map(r => r.id));
  // Others' rooms = open rooms that aren't mine
  const othersRooms = openRooms.filter(r => !myRoomIds.has(r.id));

  const sectionTitleClass = 'text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2';

  return (
    <div className="flex flex-col gap-3">
      {/* Play actions: create an online game (needs auth) + local hot-seat (always available) */}
      <button
        type="button"
        disabled={!user}
        onClick={() => user && onCreateGame()}
        className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold sm:text-lg text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Plus size={19} strokeWidth={1.8} />
        {t.createGame}
      </button>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onPlayLocal}
          className="inline-flex items-center justify-center gap-2 flex-1 min-w-0 py-3 px-3 rounded-xl font-semibold text-base transition-colors
            bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800
            hover:bg-indigo-50 dark:hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <Users size={18} strokeWidth={1.8} />
          {t.playLocalShort}
        </button>
        <button
          type="button"
          onClick={onPlayBot}
          className="inline-flex items-center justify-center gap-2 flex-1 min-w-0 py-3 px-3 rounded-xl font-semibold text-base transition-colors
            bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800
            hover:bg-indigo-50 dark:hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <Bot size={18} strokeWidth={1.8} />
          {t.playVsBot}
        </button>
      </div>

      {!user && (
        <p className="flex items-center justify-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 text-center">
          <LockKeyhole size={15} />
          {t.onlineRequiresAuth}
        </p>
      )}

      {/* My waiting rooms */}
      {myRooms.length > 0 && (
        <div>
          <p className={sectionTitleClass}>
            {t.lobbyWaiting}
          </p>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
          {myRooms.map(room => (
            <div key={room.id} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700">
              <div className="flex-1 min-w-0">
                <RoomMeta room={room} t={t} />
                <p className="text-xs text-indigo-500 dark:text-indigo-400 mt-1">{t.lobbyWaiting}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button onClick={() => handleCopy(room.id)} title={t.copyLink}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-white dark:bg-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 transition-colors border border-gray-200 dark:border-gray-600">
                  {copiedRoomId === room.id ? <Check size={16} /> : <Copy size={16} />}
                </button>
                <button onClick={() => navigate(`/room/${room.id}`)} title={t.goToGame}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-white dark:bg-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 transition-colors border border-gray-200 dark:border-gray-600">
                  <ArrowRight size={16} />
                </button>
                <button onClick={() => handleCancel(room.id)} title={t.lobbyCancel}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/30 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 transition-colors border border-red-200 dark:border-red-800">
                  <X size={14} />
                </button>
              </div>
            </div>
          ))}
          </div>
        </div>
      )}

      {/* Others' open rooms */}
      {othersRooms.length > 0 && (
        <div>
          <p className={sectionTitleClass}>
            {t.openRooms ?? 'Открытые комнаты'}
          </p>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
          {othersRooms.map(room => {
            const creatorName = room.creatorPlayer === 1 ? room.player1Name : room.player2Name;
            return (
              <div key={room.id} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-gray-50 dark:bg-gray-700/50 border border-gray-200 dark:border-gray-700">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1 min-w-0">
                    {room.creatorCountry && <CountryBadge country={room.creatorCountry} size={16} className="flex-shrink-0" />}
                    <span className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{creatorName}</span>
                    {room.creatorRating != null && (
                      <span className="text-xs font-semibold text-indigo-500 dark:text-indigo-300 flex-shrink-0">{room.creatorRating}</span>
                    )}
                  </div>
                  <RoomMeta room={room} t={t} />
                </div>
                <button
                  onClick={() => navigate(`/room/${room.id}`)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    user
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400'
                      : 'bg-gray-200 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-default'
                  }`}
                  title={!user ? t.loginToPlay : undefined}
                >
                  {user ? t.lobbyJoin : t.watchGame}
                </button>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {openRooms.length === 0 && myRooms.length === 0 && (
        <EmptyState icon={<DoorOpen size={24} strokeWidth={1.5} />} className="py-7">
          {t.lobbyEmpty}
        </EmptyState>
      )}
    </div>
  );
}
