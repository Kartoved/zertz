import { ThemeSettings } from '../../themes/ThemeSettings';
import { useTheme } from '../../themes/ThemeProvider';
import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUIStore, Language } from '../../store/uiStore';
import { useGameStore } from '../../store/gameStore';
import { useAuthStore } from '../../store/authStore';
import { useI18n } from '../../i18n';
import { APP_VERSION } from '../../version';
import AuthModal from '../Auth/AuthModal';
import ProfileModal from '../Auth/ProfileModal';
import PlayersModal from '../Auth/PlayersModal';
import ChallengesModal from '../Auth/ChallengesModal';
import PlayerProfileCard from '../UI/PlayerProfileCard';
import GlobalChat from '../UI/GlobalChat';
import {
  Bell,
  BookOpen,
  Bot,
  ChevronDown,
  DoorOpen,
  GraduationCap,
  History,
  Import,
  Menu,
  Moon,
  Newspaper,
  Settings,
  Sparkles,
  Sun,
  Swords,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import LoadGameModal from './LoadGameModal';
import ImportPositionModal from './ImportPositionModal';
import RulesModal from './RulesModal';
import WhatsNewModal, { getUnseenVersion } from './WhatsNewModal';
import BoardSelectionModal from './BoardSelectionModal';
import BotGameModal from './BotGameModal';
import SearchingMatchOverlay from './SearchingMatchOverlay';
import OnlineChallengeModal from './OnlineChallengeModal';
import { useMainMenuModals, NavTab } from './useMainMenuModals';
import { useMatchmaking } from './useMatchmaking';
import MiniGamePreview from '../UI/MiniGamePreview';
import RoomsPanel from '../Lobby/RoomsPanel';
import LiveGamesTV from '../Lobby/LiveGamesTV';
import { useTvGames } from '../Lobby/useTvGames';
import OnlinePlayersStrip from '../Lobby/OnlinePlayersStrip';
import IncomingChallengesBanner from './IncomingChallengesBanner';
import TimeControlIcon from '../UI/TimeControlIcon';
import CountryBadge from '../UI/CountryBadge';

export type TimePresetId = '5+5' | '15+0' | '30+0' | '7d';

export const FISCHER_PRESETS: Array<{ id: TimePresetId; baseMs: number; incrementMs: number }> = [
  { id: '5+5', baseMs: 5 * 60 * 1000, incrementMs: 5 * 1000 },
  { id: '15+0', baseMs: 15 * 60 * 1000, incrementMs: 0 },
  { id: '30+0', baseMs: 30 * 60 * 1000, incrementMs: 0 },
  { id: '7d', baseMs: 7 * 24 * 60 * 60 * 1000, incrementMs: -1 },
];

const EsperantoFlag = () => (
  <svg viewBox="0 0 20 14" className="w-5 h-4 inline-block" xmlns="http://www.w3.org/2000/svg">
    <rect width="20" height="14" fill="#009000" />
    <rect width="7" height="7" fill="white" />
    <text x="3.5" y="4" fontSize="5.5" fill="#009000" textAnchor="middle" dominantBaseline="middle">★</text>
  </svg>
);

const LANGUAGE_BUTTONS: Array<{ code: Language; icon: React.ReactNode; label: string }> = [
  { code: 'en', icon: <CountryBadge country="GB" size={20} />, label: 'English' },
  { code: 'ru', icon: <CountryBadge country="RU" size={20} />, label: 'Russian' },
  { code: 'eo', icon: <EsperantoFlag />, label: 'Esperanto' },
];

export const TIME_CONTROLS = [
  { id: 'blitz', enabled: true, preset: '5+5' as TimePresetId },
  { id: 'rapid', enabled: true, preset: '15+0' as TimePresetId },
  { id: 'long', enabled: true, preset: '30+0' as TimePresetId },
  { id: 'correspondence', enabled: true, preset: '7d' as TimePresetId },
] as const;

// Whose turn is it in an online game, from the current user's point of view.
// Returns null when not applicable (local hot-seat game, or a spectator who
// isn't one of the two named players). moveCount reflects moveNumber, which
// starts at 1 — odd count means it's player1's move.
export function isMyTurnInGame(
  game: { isOnline: boolean; playerNames: { player1: string; player2: string }; moveCount: number },
  username: string | undefined
): boolean | null {
  if (!game.isOnline || !username) return null;
  const isP1 = game.playerNames.player1 === username;
  const isP2 = game.playerNames.player2 === username;
  if (!isP1 && !isP2) return null;
  const isP1Turn = game.moveCount % 2 === 1;
  return (isP1 && isP1Turn) || (isP2 && !isP1Turn);
}

export default function MainMenu() {
  const navigate = useNavigate();
  const theme = useTheme();
  const { setScreen, toggleDarkMode, isDarkMode, language, setLanguage, pushEnabled, pushPending, togglePush } = useUIStore();
  const { t } = useI18n();
  const { newGame, newBotGame, savedGames, refreshSavedGames, loadSavedGame } = useGameStore();

  const modals = useMainMenuModals();
  // Matchmaking is kept in the codebase but not currently exposed in the UI
  // (too few active players); only the overlay for an in-flight search remains.
  const { isSearchingMatch, cancelSearch } = useMatchmaking();

  // Board size / time control are no longer chosen on the menu (that lived in the
  // removed "Ladder" tab) — the create-game modal collects them. Kept as fixed
  // defaults that seed the modal and the (dormant) matchmaking overlay.
  const selectedBoardSize: 37 | 48 | 61 = 37;
  const [selectedPreset, setSelectedPreset] = useState<TimePresetId>('5+5');
  const selectedTimeControl: 'blitz' | 'rapid' | 'long' | 'correspondence' = 'blitz';
  const [mobileMainTab, setMobileMainTab] = useState<'play' | 'tv' | 'chat'>('play');
  const { live: tvLive, fallback: tvFallback } = useTvGames();

  const { user, fetchMe, incomingChallengesCount } = useAuthStore();
  const boardLabels: Record<number, string> = { 37: t.board37, 48: t.board48, 61: t.board61 };

  useEffect(() => {
    refreshSavedGames();
    fetchMe();
  }, [refreshSavedGames, fetchMe, user?.id]);


  const handleSelectBoard = (boardSize: 37 | 48 | 61) => {
    newGame(boardSize);
    setScreen('game');
    modals.setShowBoardDialog(false);
  };

  const handleStartBotGame = (config: import('../../ai/levels').BotGameConfig) => {
    newBotGame(config);
    setScreen('game');
    modals.setShowBotDialog(false);
  };

  const handleLoadGame = async (gameId: string) => {
    const game = savedGames.find(g => g.id === gameId);

    if (!game) {
      // Archive game not in local savedGames — navigate directly as spectator
      modals.setShowLoadDialog(false);
      navigate(`/room/${gameId}`);
      return;
    }

    modals.setShowLoadDialog(false);

    if (game.isOnline) {
      // RoomScreen re-fetches authoritative state via joinRoom, so don't gate the
      // open on the local IndexedDB read — navigate immediately.
      navigate(`/room/${gameId}`);
    } else {
      await loadSavedGame(gameId);
      setScreen('game');
    }
  };

  const [activeDropdown, setActiveDropdown] = useState<'play' | 'learning' | 'community' | 'settings' | null>(null);
  const [showWhatsNewModal, setShowWhatsNewModal] = useState(() => getUnseenVersion());

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (!(e.target as Element).closest('.nav-dropdown-container')) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const mobileMenuGroups: Array<{
    label: string;
    items: Array<{
      id: NavTab | 'studies' | 'tournaments' | 'news';
      label: string;
      icon: React.ReactNode;
      authOnly?: boolean;
    }>;
  }> = [
    {
      label: t.tabMainPlay,
      items: [
        { id: 'playLocal', label: t.playLocal, icon: <Users size={17} /> },
        { id: 'playBot', label: t.playVsBot, icon: <Bot size={17} /> },
        { id: 'loadGame', label: t.loadGame, icon: <History size={17} /> },
        { id: 'import', label: t.importPosition, icon: <Import size={17} /> },
        { id: 'challenges', label: t.challenges, icon: <Swords size={17} />, authOnly: true },
        { id: 'lobby', label: t.lobby, icon: <DoorOpen size={17} /> },
      ],
    },
    {
      label: t.tabMainLearning,
      items: [
        { id: 'rules', label: t.rules, icon: <BookOpen size={17} /> },
        { id: 'studies', label: t.studies, icon: <GraduationCap size={17} /> },
      ],
    },
    {
      label: t.community,
      items: [
        { id: 'players', label: t.players, icon: <Users size={17} /> },
        { id: 'tournaments', label: t.tournaments, icon: <Trophy size={17} /> },
        { id: 'news', label: t.tabMainNews, icon: <Newspaper size={17} /> },
      ],
    },
  ];

  const handleMobileMenuItem = (id: NavTab | 'studies' | 'tournaments' | 'news') => {
    if (id === 'studies' || id === 'tournaments' || id === 'news') {
      modals.setShowMobileMenu(false);
      navigate(`/${id}`);
      return;
    }
    modals.handleNavTab(id);
  };
  const currentGames = useMemo(() => savedGames.filter(g => !g.winner), [savedGames]);

  // Order for the current-games list: games where it's your move first, then
  // other online games (waiting on opponent), then local hot-seat games last.
  const sortedCurrentGames = useMemo(() => {
    const rank = (g: typeof currentGames[number]): number => {
      if (!g.isOnline) return 2;
      return isMyTurnInGame(g, user?.username) ? 0 : 1;
    };
    return [...currentGames].sort((a, b) => rank(a) - rank(b));
  }, [currentGames, user?.username]);

  return (
    <div className="theme-page theme-lobby h-screen h-[100dvh] overflow-hidden flex flex-col bg-gray-100 dark:bg-gray-900">
      {theme.LobbyArt && <Suspense fallback={null}><theme.LobbyArt /></Suspense>}
      {/* ═══════ TOP NAV BAR ═══════ */}
      <header className="theme-header bg-white dark:bg-gray-800 shadow-sm border-b border-gray-200/80 dark:border-gray-700 px-4 py-2 flex items-center justify-between relative z-30">
        {/* Logo */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <img src={(isDarkMode && theme.darkLogo) || theme.logo || '/logo.png'} alt="" className="w-8 h-8 rounded-lg flex-shrink-0" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">ZERTZ</h1>
        </div>

        {/* Nav tabs (Dropdowns) */}
        <nav className="hidden lg:flex items-center gap-4 ml-6 nav-dropdown-container">
          {/* PLAY */}
          <div className="relative group">
            <button
              onClick={() => setActiveDropdown(activeDropdown === 'play' ? null : 'play')}
              className="px-4 py-2 text-sm font-semibold rounded-lg transition-colors
                text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700
                hover:text-gray-900 dark:hover:text-white uppercase tracking-wide flex items-center gap-1"
            >
              {t.tabMainPlay}
              <ChevronDown size={12} className="opacity-70" />
            </button>
            {activeDropdown === 'play' && (
              <div className="absolute top-full left-0 mt-1 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 z-50">
                <button
                  onClick={() => { modals.handleNavTab('playLocal'); setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {t.playLocal}
                </button>
                <button
                  onClick={() => { modals.handleNavTab('playBot'); setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <span className="flex items-center gap-2"><Bot size={16} />{t.playVsBot}</span>
                </button>
                <button
                  onClick={() => { modals.handleNavTab('loadGame'); setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {t.loadGame}
                </button>
                <button
                  onClick={() => { modals.handleNavTab('import'); setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {t.importPosition}
                </button>
              </div>
            )}
          </div>

          {/* LEARNING */}
          <div className="relative group">
            <button
              onClick={() => setActiveDropdown(activeDropdown === 'learning' ? null : 'learning')}
              className="px-4 py-2 text-sm font-semibold rounded-lg transition-colors
                text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700
                hover:text-gray-900 dark:hover:text-white uppercase tracking-wide flex items-center gap-1"
            >
              {t.tabMainLearning}
              <ChevronDown size={12} className="opacity-70" />
            </button>
            {activeDropdown === 'learning' && (
              <div className="absolute top-full left-0 mt-1 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 z-50">
                <button
                  onClick={() => { modals.handleNavTab('rules'); setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {t.rules}
                </button>
                <button
                  onClick={() => { setActiveDropdown(null); navigate('/studies'); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {t.studies}
                </button>
                <button
                  onClick={() => { setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-400 dark:text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-not-allowed"
                >
                  {t.tasks} ({t.comingSoon})
                </button>
              </div>
            )}
          </div>

          {/* COMMUNITY */}
          <div className="relative group">
            <button
              onClick={() => setActiveDropdown(activeDropdown === 'community' ? null : 'community')}
              className="px-4 py-2 text-sm font-semibold rounded-lg transition-colors
                text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700
                hover:text-gray-900 dark:hover:text-white uppercase tracking-wide flex items-center gap-1"
            >
              {t.tabMainCommunity}
              <ChevronDown size={12} className="opacity-70" />
            </button>
            {activeDropdown === 'community' && (
              <div className="absolute top-full left-0 mt-1 w-56 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 z-50">
                <button
                  onClick={() => { modals.handleNavTab('players'); setActiveDropdown(null); }}
                  className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {t.players}
                </button>
                <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
                <a
                  href="https://t.me/iteracia_community"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setActiveDropdown(null)}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <img src="/iteracia-logo.png" alt="" className="w-5 h-5 rounded-sm flex-shrink-0" />
                  {t.iteraciaClub}
                </a>
                <a
                  href="https://vk.com/zertz_game"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setActiveDropdown(null)}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="#0077FF">
                    <path d="M15.07 2H8.93C3.33 2 2 3.33 2 8.93v6.14C2 20.67 3.33 22 8.93 22h6.14C20.67 22 22 20.67 22 15.07V8.93C22 3.33 20.67 2 15.07 2zm3.08 13.85h-1.6c-.6 0-.79-.48-1.87-1.57-1-.92-1.43-1.04-1.67-1.04-.34 0-.44.1-.44.57v1.43c0 .4-.13.65-1.17.65-1.74 0-3.66-1.05-5.01-3-2.04-2.86-2.6-5-2.6-5.43 0-.24.1-.46.57-.46h1.6c.43 0 .59.2.75.65.83 2.38 2.21 4.47 2.78 4.47.21 0 .31-.1.31-.65V9.27c-.07-1.17-.68-1.27-.68-1.69 0-.2.16-.4.42-.4h2.52c.36 0 .48.2.48.62v3.32c0 .36.16.48.26.48.21 0 .39-.12.77-.5 1.2-1.34 2.05-3.4 2.05-3.4.11-.24.31-.46.74-.46h1.6c.48 0 .59.25.48.59-.2.92-2.16 3.69-2.16 3.69-.17.28-.23.4 0 .72.17.24.72.72 1.09 1.15.67.77 1.18 1.41 1.32 1.85.13.43-.09.65-.54.65z"/>
                  </svg>
                  {t.vkCommunity}
                </a>
                <a
                  href="https://discord.gg/CxQAQHS2Zk"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setActiveDropdown(null)}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="#5865F2">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>
                  </svg>
                  {t.discordCommunity}
                </a>
              </div>
            )}
          </div>

          {/* TOURNAMENTS — top-level tab, links to /tournaments */}
          <button
            onClick={() => navigate('/tournaments')}
            className="px-4 py-2 text-sm font-semibold rounded-lg transition-colors
              text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700
              hover:text-gray-900 dark:hover:text-white uppercase tracking-wide"
          >
            {t.tournaments}
          </button>

          {/* NEWS — top-level tab, links to /news */}
          <button
            onClick={() => navigate('/news')}
            className="px-4 py-2 text-sm font-semibold rounded-lg transition-colors
              text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700
              hover:text-gray-900 dark:hover:text-white uppercase tracking-wide"
          >
            {t.tabMainNews}
          </button>
        </nav>

        <div className="flex-1" />

        {/* Right: User icons */}
        <div className="flex items-center gap-2 flex-shrink-0 relative">
          <button
            type="button"
            onClick={() => modals.setShowMobileMenu((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200"
            title={modals.showMobileMenu ? t.closeMenu : t.openMenu}
          >
            {modals.showMobileMenu ? <X size={20} /> : <Menu size={20} />}
          </button>

          {user && (
            <>
              {/* Challenges */}
              <button
                className={`relative p-2 rounded-lg transition-colors ${incomingChallengesCount > 0 ? 'text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                title={t.challenges}
                onClick={() => modals.handleNavTab('challenges')}
              >
                <Swords size={20} />
                {incomingChallengesCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {incomingChallengesCount}
                  </span>
                )}
              </button>
              {/* Friends/Players */}
              <button
                className="hidden lg:block p-2 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                title={t.friends}
                onClick={() => modals.handleNavTab('players')}
              >
                <Users size={20} />
              </button>
            </>
          )}

          {/* Settings Icon (Language & Theme) */}
          <div className="relative nav-dropdown-container">
            <button
               onClick={() => setActiveDropdown(activeDropdown === 'settings' ? null : 'settings')}
               className="hidden lg:block p-2 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
               title={t.settings}
            >
              <Settings size={20} />
            </button>

            {activeDropdown === 'settings' && (
              <div className="fixed left-3 right-3 top-16 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-2 z-50 lg:absolute lg:left-auto lg:right-0 lg:top-full lg:w-64 max-h-[calc(100dvh-5rem)] overflow-y-auto">
                <div className="px-4 py-2 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100 dark:border-gray-700 mb-1">
                  {t.language}
                </div>
                <div className="flex justify-around px-2 mb-2">
                  {LANGUAGE_BUTTONS.map((btn) => (
                    <button
                      key={btn.code}
                      onClick={() => setLanguage(btn.code)}
                      className={`p-2 rounded-lg text-lg transition-colors ${language === btn.code ? 'bg-indigo-100 dark:bg-indigo-900 shadow-inner' : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                      title={btn.label}
                    >
                      {btn.icon}
                    </button>
                  ))}
                </div>
                <div className="px-4 py-2 border-t border-gray-100 dark:border-gray-700 mt-1 flex justify-between items-center">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    {isDarkMode ? t.lightMode : t.darkMode}
                  </span>
                  <button
                    onClick={toggleDarkMode}
                    className="p-1.5 rounded bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                  >
                    {isDarkMode ? <Sun size={17} /> : <Moon size={17} />}
                  </button>
                </div>
                <ThemeSettings />
                {'Notification' in window && (
                  <div className="px-4 py-2 border-t border-gray-100 dark:border-gray-700 mt-1 flex justify-between items-center">
                    <span className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                      <Bell size={16} />{pushEnabled ? t.pushDisable : t.pushEnable}
                    </span>
                    <button
                      onClick={togglePush}
                      disabled={pushPending}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${pushEnabled ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-600'} ${pushPending ? 'opacity-50' : ''}`}
                    >
                      <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${pushEnabled ? 'translate-x-5' : 'translate-x-1'}`} />
                    </button>
                  </div>
                )}
                <div className="px-2 pt-1 border-t border-gray-100 dark:border-gray-700">
                  <button
                    onClick={() => { setActiveDropdown(null); setShowWhatsNewModal(true); }}
                    className="w-full text-left px-2 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                  >
                    <span className="flex items-center gap-2"><Sparkles size={16} />{t.whatsNew}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* User avatar / login */}
          {user ? (
            <button
              onClick={() => modals.setShowProfileModal(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-white text-sm font-bold">
                {user.username.charAt(0).toUpperCase()}
              </div>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300 hidden sm:inline">
                {user.username}
              </span>
            </button>
          ) : (
            <button
              onClick={() => modals.setShowAuthModal(true)}
              className="hidden sm:block px-4 py-1.5 bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {t.loginRegister}
            </button>
          )}
        </div>
      </header>

      <div className="lg:hidden px-3 pt-3 flex-shrink-0">
        <div className="grid grid-cols-3 bg-white dark:bg-gray-800 rounded-xl p-1 shadow-sm border border-gray-200 dark:border-gray-700">
          <button
            type="button"
            onClick={() => setMobileMainTab('play')}
            className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
              mobileMainTab === 'play'
                ? 'bg-indigo-500 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            {t.tabPlay}
          </button>
          <button
            type="button"
            onClick={() => setMobileMainTab('tv')}
            className={`relative py-2 text-sm font-semibold rounded-lg transition-colors ${
              mobileMainTab === 'tv'
                ? 'bg-indigo-500 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="flex items-center gap-1.5"><Tv size={16} />TV</span>
              {tvLive.length > 0 && (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMainTab('chat')}
            className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
              mobileMainTab === 'chat'
                ? 'bg-indigo-500 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            {t.globalChat}
          </button>
        </div>
      </div>

      {modals.showMobileMenu && (
        <div className="lg:hidden flex-1 min-h-0 overflow-y-auto bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-4">
          <div className="space-y-4">
            {mobileMenuGroups.map(group => (
              <section key={group.label}>
                <h2 className="px-1 mb-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  {group.label}
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  {group.items
                    .filter(item => !item.authOnly || user)
                    .map(item => (
                      <button
                        key={item.id}
                        onClick={() => handleMobileMenuItem(item.id)}
                        className="flex items-center w-full min-h-12 h-full text-left leading-snug px-3 py-2 rounded-lg text-sm font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-700/70 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                      >
                        <span className="mr-2 flex-shrink-0 text-gray-500 dark:text-gray-400">{item.icon}</span>
                        <span>{item.label}</span>
                      </button>
                    ))}
                </div>
              </section>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t border-gray-200 dark:border-gray-700">
            <button
              onClick={() => {
                modals.setShowMobileMenu(false);
                setActiveDropdown('settings');
              }}
              className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg text-sm font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-700/70"
            >
              <Settings size={17} />
              {t.settings}
            </button>
            <div className="grid grid-cols-3 gap-2 mt-3">
            <a
              href="https://t.me/iteracia_community"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => modals.setShowMobileMenu(false)}
              className="flex min-w-0 flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-lg text-[11px] leading-tight text-center font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-700/70 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <img src="/iteracia-logo.png" alt="" className="w-5 h-5 rounded-sm flex-shrink-0" />
              {t.iteraciaClub}
            </a>
            <a
              href="https://vk.com/zertz_game"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => modals.setShowMobileMenu(false)}
              className="flex min-w-0 flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-lg text-[11px] leading-tight text-center font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-700/70 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="#0077FF">
                <path d="M15.07 2H8.93C3.33 2 2 3.33 2 8.93v6.14C2 20.67 3.33 22 8.93 22h6.14C20.67 22 22 20.67 22 15.07V8.93C22 3.33 20.67 2 15.07 2zm3.08 13.85h-1.6c-.6 0-.79-.48-1.87-1.57-1-.92-1.43-1.04-1.67-1.04-.34 0-.44.1-.44.57v1.43c0 .4-.13.65-1.17.65-1.74 0-3.66-1.05-5.01-3-2.04-2.86-2.6-5-2.6-5.43 0-.24.1-.46.57-.46h1.6c.43 0 .59.2.75.65.83 2.38 2.21 4.47 2.78 4.47.21 0 .31-.1.31-.65V9.27c-.07-1.17-.68-1.27-.68-1.69 0-.2.16-.4.42-.4h2.52c.36 0 .48.2.48.62v3.32c0 .36.16.48.26.48.21 0 .39-.12.77-.5 1.2-1.34 2.05-3.4 2.05-3.4.11-.24.31-.46.74-.46h1.6c.48 0 .59.25.48.59-.2.92-2.16 3.69-2.16 3.69-.17.28-.23.4 0 .72.17.24.72.72 1.09 1.15.67.77 1.18 1.41 1.32 1.85.13.43-.09.65-.54.65z"/>
              </svg>
              {t.vkCommunity}
            </a>
            <a
              href="https://discord.gg/CxQAQHS2Zk"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => modals.setShowMobileMenu(false)}
              className="flex min-w-0 flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-lg text-[11px] leading-tight text-center font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-700/70 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="#5865F2">
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>
              </svg>
              {t.discordCommunity}
            </a>
          </div>
          {!user && (
            <button
              onClick={() => {
                modals.setShowMobileMenu(false);
                modals.setShowAuthModal(true);
              }}
              className="w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-white bg-indigo-500"
            >
              {t.loginRegister}
            </button>
          )}
          </div>
        </div>
      )}

      {/* Searching Match Overlay */}
      {isSearchingMatch && (
        <SearchingMatchOverlay
          onCancel={cancelSearch}
          icon={<TimeControlIcon id={selectedTimeControl} size={32} />}
          timeControlId={TIME_CONTROLS.find(t => t.id === selectedTimeControl)?.id.toUpperCase() || ''}
          boardSize={selectedBoardSize}
        />
      )}

      {/* ═══════ MAIN CONTENT: 3 columns ═══════ */}
      <main className={`flex-1 min-h-0 flex-col lg:flex-row gap-4 p-3 md:p-4 overflow-y-auto lg:overflow-hidden max-w-[1400px] mx-auto w-full ${modals.showMobileMenu ? 'hidden lg:flex' : 'flex'}`}>
        {/* LEFT: Player profile card */}
        <aside className="hidden lg:flex w-full lg:w-72 flex-shrink-0 flex-col order-2 lg:order-1 gap-4 items-start">
          <div className="w-full">
            <PlayerProfileCard
              onLoginClick={() => modals.setShowAuthModal(true)}
            />
          </div>
          <div className="w-full">
            <LiveGamesTV live={tvLive} fallback={tvFallback} />
          </div>
        </aside>

        {/* CENTER: Current games and play actions */}
        <section className={`flex flex-col min-w-0 min-h-0 order-1 lg:order-2 lg:flex-1 ${mobileMainTab !== 'play' ? 'hidden lg:flex' : ''}`}>
          {/* Incoming challenges — prominent so they aren't missed */}
          <IncomingChallengesBanner />

          {/* Mobile: current games carousel */}
          {sortedCurrentGames.length > 0 && (
            <div className="lg:hidden mb-3">
              <h2 className="px-1 mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                {t.loadCurrent} ({sortedCurrentGames.length})
              </h2>
              <div
                className="flex gap-2 overflow-x-auto pb-1"
                style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch' }}
              >
                {sortedCurrentGames.map(game => (
                  <MiniGamePreview
                    key={game.id}
                    gameId={game.id}
                    playerNames={game.playerNames}
                    moveCount={game.moveCount}
                    isOnline={game.isOnline}
                    isMyTurn={isMyTurnInGame(game, user?.username)}
                    onClick={() => handleLoadGame(game.id)}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-200/80 dark:border-gray-700 p-4 sm:p-6 flex flex-col overflow-y-auto">
            {/* Desktop: current games — wrapping grid of mini previews (your-turn first) */}
            {sortedCurrentGames.length > 0 && (
              <div className="hidden lg:block mb-4">
                <h2 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
                  {t.loadCurrent} ({sortedCurrentGames.length})
                </h2>
                <div className="flex flex-wrap gap-2.5">
                  {sortedCurrentGames.map(game => (
                    <MiniGamePreview
                      key={game.id}
                      gameId={game.id}
                      playerNames={game.playerNames}
                      moveCount={game.moveCount}
                      isOnline={game.isOnline}
                      size={140}
                      isMyTurn={isMyTurnInGame(game, user?.username)}
                      onClick={() => handleLoadGame(game.id)}
                    />
                  ))}
                </div>
                <div className="border-t border-gray-200 dark:border-gray-700 mt-4" />
              </div>
            )}

            <RoomsPanel
              onCreateGame={() => {
                const tc = TIME_CONTROLS.find(c => c.id === selectedTimeControl);
                if (tc && tc.preset !== null) setSelectedPreset(tc.preset);
                modals.setOnlineModalInitialStep('board');
                modals.setShowOnlineDialog(true);
              }}
              onPlayLocal={() => modals.setShowBoardDialog(true)}
              onPlayBot={() => modals.setShowBotDialog(true)}
            />

          </div>

          {/* Footer */}
          <footer className="mt-3 text-xs text-gray-400 dark:text-gray-500 text-center leading-5">
            <div>
              <span>v{APP_VERSION} <span className="text-amber-500 dark:text-amber-400 font-medium">beta</span></span>
              <span className="mx-2">·</span>
              <span>{t.developedBy}</span>
            </div>
            <div>{t.zertzByKrisBurm}</div>
          </footer>
        </section>

        {/* MOBILE: ZERTZ TV tab (desktop shows it in the left column instead) */}
        <section className={`lg:hidden flex-col min-h-0 order-2 ${mobileMainTab === 'tv' ? 'flex flex-1' : 'hidden'}`}>
          <LiveGamesTV live={tvLive} fallback={tvFallback} />
        </section>

        {/* RIGHT: Online players strip + global chat */}
        <aside className={`w-full lg:w-80 lg:flex-shrink-0 flex-col min-h-0 order-3 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-200/80 dark:border-gray-700 overflow-hidden ${mobileMainTab === 'chat' ? 'flex flex-1' : 'hidden lg:flex'}`}>
          {user && <OnlinePlayersStrip />}
          <div className="flex-1 min-h-0">
            <GlobalChat />
          </div>
        </aside>
      </main>
      
      {modals.showLoadDialog && (
        <LoadGameModal
          savedGames={savedGames}
          boardLabels={boardLabels}
          onClose={() => modals.setShowLoadDialog(false)}
          onLoadGame={handleLoadGame}
        />
      )}

      {modals.showImportDialog && (
        <ImportPositionModal onClose={() => modals.setShowImportDialog(false)} />
      )}

      {modals.showBoardDialog && (
        <BoardSelectionModal
          onClose={() => modals.setShowBoardDialog(false)}
          onSelectBoard={handleSelectBoard}
        />
      )}

      {modals.showBotDialog && (
        <BotGameModal
          onClose={() => modals.setShowBotDialog(false)}
          onStart={handleStartBotGame}
        />
      )}

      {modals.showOnlineDialog && (
        <OnlineChallengeModal
          onClose={() => modals.setShowOnlineDialog(false)}
          initialStep={modals.onlineModalInitialStep}
          initialPreset={selectedPreset}
          initialBoardSize={selectedBoardSize}
        />
      )}

      {modals.showAuthModal && <AuthModal onClose={() => modals.setShowAuthModal(false)} />}
      {modals.showProfileModal && <ProfileModal onClose={() => modals.setShowProfileModal(false)} />}
      {modals.showPlayersModal && <PlayersModal onClose={() => modals.setShowPlayersModal(false)} />}
      {modals.showChallengesModal && <ChallengesModal onClose={() => modals.setShowChallengesModal(false)} />}

{modals.showRulesModal && <RulesModal onClose={() => modals.setShowRulesModal(false)} />}
      {showWhatsNewModal && <WhatsNewModal onClose={() => setShowWhatsNewModal(false)} />}
    </div>
  );
}
