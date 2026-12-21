import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Crown,
  History,
  LayoutGrid,
  ListOrdered,
  Loader2,
  Monitor,
  PlayCircle,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  Trophy,
  X,
} from 'lucide-react';
import { useI18n, getWinTypeLabel } from '../../i18n';
import { listPublicGames } from '../../db/gamesApi';

type GameSummary = {
  id: string;
  playerNames: { player1: string; player2: string };
  updatedAt: number;
  moveCount: number;
  winner: string | null;
  winType: string | null;
  boardSize: 37 | 48 | 61;
  isOnline: boolean;
  rated?: boolean;
};

type LoadTab = 'current' | 'completed' | 'archive';
type SourceFilter = 'all' | 'local' | 'online';
type BoardFilter = 'all' | '37' | '48' | '61';
type ResultFilter = 'all' | 'player1' | 'player2' | 'cancelled';
type RatingFilter = 'all' | 'rated' | 'unrated';
type PeriodFilter = 'all' | '7' | '30';
type SortOrder = 'recent' | 'oldest' | 'movesDesc' | 'movesAsc' | 'players';

const WIN_TYPE_FILTERS = ['white', 'gray', 'black', 'mixed', 'time', 'fullBoard', 'surrender'] as const;
type WinTypeFilter = 'all' | (typeof WIN_TYPE_FILTERS)[number];

interface LoadGameModalProps {
  savedGames: GameSummary[];
  boardLabels: Record<number, string>;
  onClose: () => void;
  onLoadGame: (gameId: string) => void;
}

const selectClass = `mt-1.5 w-full rounded-lg border border-gray-200 dark:border-gray-600
  bg-white dark:bg-gray-800 px-3 py-2.5 text-sm text-gray-800 dark:text-gray-100
  outline-none transition-colors cursor-pointer hover:border-gray-300 dark:hover:border-gray-500
  focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20`;
const labelClass = 'block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400';

export default function LoadGameModal({ savedGames, boardLabels, onClose, onLoadGame }: LoadGameModalProps) {
  const { t, locale } = useI18n();
  const [loadTab, setLoadTab] = useState<LoadTab>('current');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [boardFilter, setBoardFilter] = useState<BoardFilter>('all');
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all');
  const [winTypeFilter, setWinTypeFilter] = useState<WinTypeFilter>('all');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent');
  const [player1Query, setPlayer1Query] = useState('');
  const [player2Query, setPlayer2Query] = useState('');
  const [strictSides, setStrictSides] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [archiveGames, setArchiveGames] = useState<GameSummary[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState(false);

  const fetchArchive = useCallback(() => {
    setArchiveLoading(true);
    setArchiveError(false);
    listPublicGames()
      .then(setArchiveGames)
      .catch(() => setArchiveError(true))
      .finally(() => setArchiveLoading(false));
  }, []);

  useEffect(() => {
    fetchArchive();
  }, [fetchArchive]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const currentGames = useMemo(() => savedGames.filter(game => !game.winner), [savedGames]);
  const completedGames = useMemo(() => savedGames.filter(game => !!game.winner), [savedGames]);
  const baseGames = loadTab === 'current' ? currentGames : loadTab === 'completed' ? completedGames : archiveGames;

  const filteredGames = useMemo(() => {
    const normalizedPlayer1 = player1Query.trim().toLocaleLowerCase();
    const normalizedPlayer2 = player2Query.trim().toLocaleLowerCase();
    const periodStart = periodFilter === 'all'
      ? 0
      : Date.now() - Number(periodFilter) * 24 * 60 * 60 * 1000;

    const games = baseGames.filter(game => {
      const player1Name = game.playerNames.player1.toLocaleLowerCase();
      const player2Name = game.playerNames.player2.toLocaleLowerCase();
      if (strictSides) {
        if (normalizedPlayer1 && !player1Name.includes(normalizedPlayer1)) return false;
        if (normalizedPlayer2 && !player2Name.includes(normalizedPlayer2)) return false;
      } else if (normalizedPlayer1 && normalizedPlayer2) {
        const directMatch = player1Name.includes(normalizedPlayer1) && player2Name.includes(normalizedPlayer2);
        const swappedMatch = player1Name.includes(normalizedPlayer2) && player2Name.includes(normalizedPlayer1);
        if (!directMatch && !swappedMatch) return false;
      } else {
        const playerQuery = normalizedPlayer1 || normalizedPlayer2;
        if (playerQuery && !player1Name.includes(playerQuery) && !player2Name.includes(playerQuery)) return false;
      }
      if (loadTab !== 'archive' && sourceFilter !== 'all') {
        if (sourceFilter === 'online' && !game.isOnline) return false;
        if (sourceFilter === 'local' && game.isOnline) return false;
      }
      if (boardFilter !== 'all' && game.boardSize !== Number(boardFilter)) return false;
      if (loadTab !== 'current' && resultFilter !== 'all' && game.winner !== resultFilter) return false;
      if (loadTab !== 'current' && winTypeFilter !== 'all' && game.winType !== winTypeFilter) return false;
      if (loadTab === 'archive' && ratingFilter !== 'all' && !!game.rated !== (ratingFilter === 'rated')) return false;
      return game.updatedAt >= periodStart;
    });

    return games.sort((a, b) => {
      if (sortOrder === 'oldest') return a.updatedAt - b.updatedAt;
      if (sortOrder === 'movesDesc') return b.moveCount - a.moveCount || b.updatedAt - a.updatedAt;
      if (sortOrder === 'movesAsc') return a.moveCount - b.moveCount || b.updatedAt - a.updatedAt;
      if (sortOrder === 'players') {
        const aNames = `${a.playerNames.player1} ${a.playerNames.player2}`;
        const bNames = `${b.playerNames.player1} ${b.playerNames.player2}`;
        return aNames.localeCompare(bNames, locale);
      }
      return b.updatedAt - a.updatedAt;
    });
  }, [baseGames, boardFilter, loadTab, locale, periodFilter, player1Query, player2Query, ratingFilter, resultFilter, sortOrder, sourceFilter, strictSides, winTypeFilter]);

  const activeFilterCount = [
    player1Query.trim().length > 0,
    player2Query.trim().length > 0,
    strictSides && (player1Query.trim().length > 0 || player2Query.trim().length > 0),
    loadTab !== 'archive' && sourceFilter !== 'all',
    boardFilter !== 'all',
    loadTab !== 'current' && resultFilter !== 'all',
    loadTab !== 'current' && winTypeFilter !== 'all',
    loadTab === 'archive' && ratingFilter !== 'all',
    periodFilter !== 'all',
  ].filter(Boolean).length;

  const resetFilters = () => {
    setPlayer1Query('');
    setPlayer2Query('');
    setStrictSides(false);
    setSourceFilter('all');
    setBoardFilter('all');
    setResultFilter('all');
    setWinTypeFilter('all');
    setRatingFilter('all');
    setPeriodFilter('all');
    setSortOrder('recent');
  };

  const formatDate = (timestamp: number) => new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));

  const tabs: Array<{ id: LoadTab; label: string; count: number; icon: typeof PlayCircle }> = [
    { id: 'current', label: t.loadCurrent, count: currentGames.length, icon: PlayCircle },
    { id: 'completed', label: t.loadCompleted, count: completedGames.length, icon: CheckCircle2 },
    { id: 'archive', label: t.loadArchive, count: archiveGames.length, icon: Archive },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-0 sm:p-4 lg:p-6 backdrop-blur-[2px]"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="games-browser-title"
        className="flex h-[100dvh] w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl dark:bg-gray-800 sm:h-[92dvh] sm:max-h-[900px] sm:rounded-2xl"
      >
        <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-4 dark:border-gray-700 sm:px-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
            <History size={23} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="games-browser-title" className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">
              {t.loadGame}
            </h2>
            <p className="mt-0.5 hidden text-sm text-gray-500 dark:text-gray-400 sm:block">
              {t.gamesBrowserSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-700 dark:hover:text-gray-200"
          >
            <X size={22} />
          </button>
        </header>

        <div className="grid grid-cols-3 gap-2 border-b border-gray-200 bg-gray-50/70 px-3 py-3 dark:border-gray-700 dark:bg-gray-900/40 sm:px-6">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const active = loadTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLoadTab(tab.id)}
                className={`flex min-w-0 items-center justify-center gap-1 rounded-xl border px-1 py-2.5 text-[11px] font-semibold transition-colors sm:gap-2 sm:px-4 sm:text-sm ${
                  active
                    ? 'border-blue-200 bg-blue-100 text-blue-800 dark:border-blue-700 dark:bg-blue-900/50 dark:text-blue-200'
                    : 'border-transparent text-gray-600 hover:border-gray-200 hover:bg-white dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-gray-800'
                }`}
              >
                <Icon size={17} className="hidden shrink-0 sm:block" />
                <span className="truncate">{tab.label}</span>
                <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] ${active ? 'bg-white/70 dark:bg-gray-800/70' : 'bg-gray-200 dark:bg-gray-700'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setFiltersOpen(open => !open)}
          className="flex items-center gap-2 border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-700 dark:border-gray-700 dark:text-gray-200 lg:hidden"
          aria-expanded={filtersOpen}
        >
          <SlidersHorizontal size={18} />
          <span>{t.filters}</span>
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
              {activeFilterCount}
            </span>
          )}
          <ChevronDown size={17} className={`ml-auto transition-transform ${filtersOpen ? 'rotate-180' : ''}`} />
        </button>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside className={`${filtersOpen ? 'block' : 'hidden'} w-full shrink-0 space-y-4 overflow-y-auto border-b border-gray-200 bg-gray-50/70 p-4 dark:border-gray-700 dark:bg-gray-900/30 lg:block lg:w-64 lg:border-b-0 lg:border-r lg:p-5`}>
            <div className="hidden items-center justify-between lg:flex">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-100">
                <SlidersHorizontal size={17} />
                {t.filters}
              </h3>
              {(activeFilterCount > 0 || sortOrder !== 'recent' || strictSides) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  <RotateCcw size={13} />
                  {t.resetFilters}
                </button>
              )}
            </div>

            <label className="block">
              <span className={labelClass}>{t.player1Filter}</span>
              <span className="relative mt-1.5 block">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="search"
                  aria-label={t.player1Filter}
                  value={player1Query}
                  onChange={event => setPlayer1Query(event.target.value)}
                  placeholder={t.searchGamesPlaceholder}
                  className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-800 outline-none transition-colors placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                />
              </span>
            </label>

            <label className="block">
              <span className={labelClass}>{t.player2Filter}</span>
              <span className="relative mt-1.5 block">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="search"
                  aria-label={t.player2Filter}
                  value={player2Query}
                  onChange={event => setPlayer2Query(event.target.value)}
                  placeholder={t.searchGamesPlaceholder}
                  className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-800 outline-none transition-colors placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                />
              </span>
            </label>

            <div>
              <span className={labelClass}>{t.playerSearchMode}</span>
              <div role="group" aria-label={t.playerSearchMode} className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-gray-200/70 p-1 dark:bg-gray-700">
                <button
                  type="button"
                  aria-pressed={!strictSides}
                  onClick={() => setStrictSides(false)}
                  className={`rounded-md px-2 py-2 text-xs font-semibold transition-colors ${
                    !strictSides
                      ? 'bg-white text-blue-700 shadow-sm dark:bg-gray-800 dark:text-blue-300'
                      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  }`}
                >
                  {t.anySideOrder}
                </button>
                <button
                  type="button"
                  aria-pressed={strictSides}
                  onClick={() => setStrictSides(true)}
                  className={`rounded-md px-2 py-2 text-xs font-semibold transition-colors ${
                    strictSides
                      ? 'bg-white text-blue-700 shadow-sm dark:bg-gray-800 dark:text-blue-300'
                      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  }`}
                >
                  {t.strictPlayerSides}
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                {strictSides ? t.playerSearchStrictSides : t.playerSearchAnySide}
              </p>
            </div>

            {loadTab !== 'archive' && (
              <label className="block">
                <span className={labelClass}>{t.gameType}</span>
                <select value={sourceFilter} onChange={event => setSourceFilter(event.target.value as SourceFilter)} className={selectClass}>
                  <option value="all">{t.filterAll}</option>
                  <option value="local">{t.filterLocal}</option>
                  <option value="online">{t.filterOnline}</option>
                </select>
              </label>
            )}

            <label className="block">
              <span className={labelClass}>{t.board}</span>
              <select value={boardFilter} onChange={event => setBoardFilter(event.target.value as BoardFilter)} className={selectClass}>
                <option value="all">{t.allBoards}</option>
                {([37, 48, 61] as const).map(size => (
                  <option key={size} value={size}>{boardLabels[size] ?? size}</option>
                ))}
              </select>
            </label>

            {loadTab !== 'current' && (
              <label className="block">
                <span className={labelClass}>{t.gameResult}</span>
                <select value={resultFilter} onChange={event => setResultFilter(event.target.value as ResultFilter)} className={selectClass}>
                  <option value="all">{t.anyResult}</option>
                  <option value="player1">{t.resultPlayer1}</option>
                  <option value="player2">{t.resultPlayer2}</option>
                  <option value="cancelled">{t.cancelledStatus}</option>
                </select>
              </label>
            )}

            {loadTab !== 'current' && (
              <label className="block">
                <span className={labelClass}>{t.winMethod}</span>
                <select aria-label={t.winMethod} value={winTypeFilter} onChange={event => setWinTypeFilter(event.target.value as WinTypeFilter)} className={selectClass}>
                  <option value="all">{t.anyWinMethod}</option>
                  {WIN_TYPE_FILTERS.map(winType => (
                    <option key={winType} value={winType}>{getWinTypeLabel(t, winType)}</option>
                  ))}
                </select>
              </label>
            )}

            {loadTab === 'archive' && (
              <label className="block">
                <span className={labelClass}>{t.ratingFilter}</span>
                <select value={ratingFilter} onChange={event => setRatingFilter(event.target.value as RatingFilter)} className={selectClass}>
                  <option value="all">{t.filterAll}</option>
                  <option value="rated">{t.lobbyRated}</option>
                  <option value="unrated">{t.lobbyUnrated}</option>
                </select>
              </label>
            )}

            <label className="block">
              <span className={labelClass}>{t.period}</span>
              <select value={periodFilter} onChange={event => setPeriodFilter(event.target.value as PeriodFilter)} className={selectClass}>
                <option value="all">{t.allTime}</option>
                <option value="7">{t.last7Days}</option>
                <option value="30">{t.last30Days}</option>
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{t.sortBy}</span>
              <select value={sortOrder} onChange={event => setSortOrder(event.target.value as SortOrder)} className={selectClass}>
                <option value="recent">{t.sortRecent}</option>
                <option value="oldest">{t.sortOldest}</option>
                <option value="movesDesc">{t.sortMovesDesc}</option>
                <option value="movesAsc">{t.sortMovesAsc}</option>
                <option value="players">{t.sortPlayers}</option>
              </select>
            </label>

            {(activeFilterCount > 0 || sortOrder !== 'recent' || strictSides) && (
              <button
                type="button"
                onClick={resetFilters}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 lg:hidden"
              >
                <RotateCcw size={15} />
                {t.resetFilters}
              </button>
            )}
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-700/70 sm:px-5">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t.gamesShown}: <span className="font-semibold text-gray-800 dark:text-gray-200">{filteredGames.length}</span> {t.gamesShownOf} {baseGames.length}
              </p>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  {t.filters}: {activeFilterCount}
                </span>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto bg-gray-50/60 p-3 dark:bg-gray-900/20 sm:p-5">
              {loadTab === 'archive' && archiveLoading ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-gray-500 dark:text-gray-400">
                  <Loader2 size={28} className="animate-spin" />
                  <p>{t.loading}</p>
                </div>
              ) : loadTab === 'archive' && archiveError ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-center">
                  <AlertCircle size={32} className="text-red-500" />
                  <p className="text-sm text-gray-600 dark:text-gray-300">{t.archiveLoadError}</p>
                  <button type="button" onClick={fetchArchive} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                    {t.retry}
                  </button>
                </div>
              ) : filteredGames.length === 0 ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-center">
                  <SearchX size={36} className="text-gray-300 dark:text-gray-600" />
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {baseGames.length === 0 ? t.noGames : t.noGamesMatchFilters}
                  </p>
                  {baseGames.length > 0 && activeFilterCount > 0 && (
                    <button type="button" onClick={resetFilters} className="flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-800 dark:text-blue-400">
                      <RotateCcw size={15} />
                      {t.resetFilters}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredGames.map(game => {
                    const winnerName = game.winner === 'player1'
                      ? game.playerNames.player1
                      : game.winner === 'player2'
                        ? game.playerNames.player2
                        : null;
                    const actionLabel = loadTab === 'archive' ? t.watchGame : game.winner ? t.openGame : t.continueGame;
                    return (
                      <article
                        key={game.id}
                        className="group flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-all hover:border-blue-300 hover:shadow-md dark:border-gray-700 dark:bg-gray-800 dark:hover:border-blue-600 sm:flex-row"
                      >
                        <button
                          type="button"
                          onClick={() => onLoadGame(game.id)}
                          className="min-w-0 flex-1 p-4 text-left outline-none focus-visible:bg-blue-50/60 dark:focus-visible:bg-blue-900/20"
                        >
                          <div className="mb-2 flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              game.winner
                                ? 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                            }`}>
                              {!game.winner && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                              {game.winner ? t.loadCompleted : t.inProgress}
                            </span>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              game.isOnline
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                            }`}>
                              {game.isOnline ? <PlayCircle size={11} /> : <Monitor size={11} />}
                              {game.isOnline ? t.filterOnline : t.filterLocal}
                            </span>
                            {loadTab === 'archive' && (
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                game.rated
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                  : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
                              }`}>
                                {game.rated ? t.lobbyRated : t.lobbyUnrated}
                              </span>
                            )}
                          </div>

                          <div className="text-base font-bold leading-snug text-gray-900 dark:text-white sm:text-lg">
                            <span className="break-words">{game.playerNames.player1}</span>
                            <span className="mx-2 text-xs font-medium uppercase text-gray-400">vs</span>
                            <span className="break-words">{game.playerNames.player2}</span>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-500 dark:text-gray-400 sm:text-sm">
                            <span className="inline-flex items-center gap-1.5">
                              <LayoutGrid size={14} />
                              {boardLabels[game.boardSize] ?? game.boardSize}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <ListOrdered size={14} />
                              {t.moves}: {Math.max(0, game.moveCount - 1)}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarDays size={14} />
                              {formatDate(game.updatedAt)}
                            </span>
                          </div>

                          {winnerName && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
                              <Crown size={15} />
                              <span>{t.winner}:</span>
                              <span className="font-semibold">{winnerName}</span>
                            </div>
                          )}
                          {game.winType && game.winner !== 'cancelled' && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-blue-700 dark:text-blue-300">
                              <Trophy size={15} />
                              <span className="font-medium">{getWinTypeLabel(t, game.winType)}</span>
                            </div>
                          )}
                          {game.winner === 'cancelled' && (
                            <div className="mt-2.5 flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                              <Ban size={15} />
                              {game.winType ? getWinTypeLabel(t, game.winType) : t.cancelledStatus}
                            </div>
                          )}
                        </button>

                        <div className="flex shrink-0 items-center border-t border-gray-100 p-3 dark:border-gray-700 sm:border-l sm:border-t-0 sm:pl-0">
                          <button
                            type="button"
                            onClick={() => onLoadGame(game.id)}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto"
                          >
                            {actionLabel}
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
