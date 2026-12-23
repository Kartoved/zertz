import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useRoomStore } from '../../store/roomStore';
import { useAuthStore } from '../../store/authStore';
import * as roomsApi from '../../db/roomsApi';
import { zipToState } from '../../game/zip';
import { GameState } from '../../game/types';
import { TimePresetId, FISCHER_PRESETS, TIME_CONTROLS } from './MainMenu';
import PositionEditorModal from '../Studies/PositionEditorModal';
import { Check, Import, Pencil, Plus, X } from 'lucide-react';
import TimeControlIcon from '../UI/TimeControlIcon';

interface OnlineChallengeModalProps {
  onClose: () => void;
  initialStep: 'board' | 'link';
  initialPreset: TimePresetId;
  initialBoardSize?: 37 | 48 | 61;
  /** Start the game from this position (e.g. "play from here" in a study).
   *  Such games default to unrated, like Lichess "from position" games. */
  initialStartState?: GameState | null;
}

export default function OnlineChallengeModal({
  onClose,
  initialStep = 'board',
  initialPreset = '5+5',
  initialBoardSize = 37,
  initialStartState = null,
}: OnlineChallengeModalProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { createRoom, isLoading: isCreatingRoom } = useRoomStore();

  const [onlineStep, setOnlineStep] = useState<'board' | 'link'>(initialStep);
  const [selectedBoardSize, setSelectedBoardSize] = useState<37 | 48 | 61>(initialStartState?.boardSize ?? initialBoardSize);
  const [selectedPreset, setSelectedPreset] = useState<TimePresetId>(initialPreset);
  const [selectedPlayer, setSelectedPlayer] = useState<1 | 2 | 'random'>('random');
  const [password, setPassword] = useState('');
  const [isRated, setIsRated] = useState(!initialStartState);
  const [createdRoomId, setCreatedRoomId] = useState<number | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  // Optional custom start position (imported ZIP). When set, board size is taken
  // from it and the size selector is disabled.
  const [importState, setImportState] = useState<GameState | null>(initialStartState);
  const [editing, setEditing] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importErr, setImportErr] = useState(false);

  const applyPosition = (position: GameState) => {
    setImportState(position);
    setSelectedBoardSize(position.boardSize);
    setEditing(false);
    setShowImport(false);
    setImportErr(false);
    setImportText('');
  };

  const applyImport = () => {
    try {
      applyPosition(zipToState(importText.trim()));
    } catch {
      setImportErr(true);
    }
  };

  if (editing) {
    return <PositionEditorModal
      boardSize={selectedBoardSize}
      initialState={importState}
      onClose={() => setEditing(false)}
      onApply={applyPosition}
    />;
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
        <div className="p-4 border-b dark:border-gray-700 flex justify-between items-center">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">
            {onlineStep === 'link' ? t.inviteLinkTitle : t.challengeSettings}
          </h2>
          <button
            onClick={onClose}
            aria-label={t.close}
            className="p-1 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-300 transition-colors"
          >
            <X size={20} />
          </button>
        </div>
        
        <div className="p-4 overflow-y-auto max-h-[80vh]">
          {onlineStep !== 'link' && (
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">{t.chooseBoardOnline}</label>
                <div className="grid grid-cols-3 gap-2">
                  {([37, 48, 61] as const).map((size) => (
                    <button
                      key={size}
                      disabled={!!importState}
                      onClick={() => setSelectedBoardSize(size)}
                      className={`p-2 text-center rounded-lg border-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        selectedBoardSize === size
                          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/40 text-gray-900 dark:text-white'
                          : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                      }`}
                    >
                      <div className="text-lg font-bold mb-0.5">{size}</div>
                    </button>
                  ))}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                  {importState ? (
                    <div className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 pl-2 text-indigo-700 dark:text-indigo-200">
                      <Check size={14} />
                      {t.editorTurn} · {importState.currentPlayer === 'player1' ? t.studyPlayer1 : t.studyPlayer2}
                      <button type="button" onClick={() => setImportState(null)}
                        aria-label={t.editorRemove} title={t.editorRemove} className="p-2 hover:text-red-500">
                        <X size={15} />
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setShowImport(!showImport)} aria-expanded={showImport}
                      className="inline-flex items-center gap-1.5 min-h-9 text-indigo-600 dark:text-indigo-300 hover:underline">
                      <Import size={15} />{t.importPosition}
                    </button>
                  )}
                  <button type="button" onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-1.5 min-h-9 text-indigo-600 dark:text-indigo-300 hover:underline">
                    <Pencil size={15} />{t.editorTitle}
                  </button>
                </div>
                {showImport && (
                  <div className="mt-1 space-y-1.5">
                    <textarea
                      value={importText}
                      onChange={(e) => { setImportText(e.target.value); setImportErr(false); }}
                      placeholder="ZIP…"
                      rows={2}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 p-2 font-mono text-xs text-gray-800 dark:text-gray-100 focus:outline-none focus:border-indigo-500 resize-y"
                    />
                    {importErr && <p className="text-xs text-red-500">{t.importError}</p>}
                    <button type="button" onClick={applyImport} disabled={!importText.trim()}
                      className="px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-500 hover:bg-indigo-600 text-white disabled:opacity-50">
                      {t.importLoad}
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">{t.selectTimeControl}</label>
                <div className="grid grid-cols-2 gap-2">
                  {FISCHER_PRESETS.map((preset) => {
                    const labelText = TIME_CONTROLS.find(c => c.preset === preset.id)?.id;
                    const labelKey = labelText ? t[labelText as keyof typeof t] as string : preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => setSelectedPreset(preset.id)}
                        className={`p-2 text-center rounded-lg border-2 transition-colors ${
                          selectedPreset === preset.id
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/40 text-gray-900 dark:text-white'
                            : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5 font-medium text-sm">
                          <TimeControlIcon id={labelText || preset.id} size={16} />
                          <span>{labelKey || preset.id} ({preset.id})</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">{t.choosePlayer}</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => setSelectedPlayer(1)}
                    className={`p-2 text-center rounded-lg border-2 transition-colors ${
                      selectedPlayer === 1
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/40 text-gray-900 dark:text-white'
                        : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                    }`}
                  >
                    <div className="font-medium text-sm">{t.firstShort || '1'}</div>
                  </button>
                  <button
                    onClick={() => setSelectedPlayer(2)}
                    className={`p-2 text-center rounded-lg border-2 transition-colors ${
                      selectedPlayer === 2
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/40 text-gray-900 dark:text-white'
                        : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                    }`}
                  >
                    <div className="font-medium text-sm">{t.secondShort || '2'}</div>
                  </button>
                  <button
                    onClick={() => setSelectedPlayer('random')}
                    className={`p-2 text-center rounded-lg border-2 transition-colors ${
                      selectedPlayer === 'random'
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/40 text-gray-900 dark:text-white'
                        : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                    }`}
                  >
                    <div className="font-medium text-sm">{t.random}</div>
                  </button>
                </div>
              </div>

              {user && (
                <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600">
                  <div>
                    <div className="font-medium text-gray-900 dark:text-white text-sm">{t.ratedGame}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">{t.ratedHint}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRated(!isRated)}
                    className={`relative w-12 h-6 rounded-full transition-colors ${
                      isRated ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-600'
                    }`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                      isRated ? 'translate-x-6' : ''
                    }`} />
                  </button>
                </div>
              )}

              {user && (
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {t.roomPassword}
                  <input type="password" autoComplete="new-password" maxLength={24}
                    value={password} onChange={e => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 font-normal" />
                  <span className="block mt-1 text-xs font-normal text-gray-500 dark:text-gray-400">{t.roomPasswordHint}</span>
                </label>
              )}

              <button
                disabled={isCreatingRoom || (!!password && !password.trim())}
                onClick={async () => {
                  try {
                    const player = selectedPlayer === 'random' 
                      ? (Math.random() < 0.5 ? 1 : 2) as 1 | 2
                      : selectedPlayer as 1 | 2;
                    const preset = FISCHER_PRESETS.find((p) => p.id === selectedPreset) || FISCHER_PRESETS[0];
                    const roomId = await createRoom(
                      selectedBoardSize,
                      player,
                      user ? isRated : false,
                      { baseMs: preset.baseMs, incrementMs: preset.incrementMs },
                      importState,
                      password || undefined
                    );
                    setPassword('');
                    setCreatedRoomId(roomId);
                    setOnlineStep('link');
                    // Make rooms list re-poll fast to show outgoing game immediately
                    setTimeout(() => roomsApi.getPendingRooms().catch(() => {}), 500);
                  } catch (err: any) {
                    alert(t.createRoomError + ' ' + (err.message || ''));
                  }
                }}
                className="inline-flex items-center justify-center gap-2 w-full py-3.5 bg-indigo-500 hover:bg-indigo-600 text-white font-semibold rounded-xl shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                <Plus size={19} strokeWidth={1.8} />
                {isCreatingRoom ? t.creating : t.createGame}
              </button>
            </div>
          )}

          {onlineStep === 'link' && createdRoomId && (
            <>
              <p className="text-gray-600 dark:text-gray-400 mb-4 text-center pb-2">
                {t.gameCreatedHint}
              </p>
              <div className="bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl p-4 mb-6">
                <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">{t.gameLink}</div>
                <a 
                  href={`${window.location.origin}/room/${createdRoomId}`}
                  className="text-indigo-600 dark:text-indigo-400 hover:underline break-all font-medium text-lg"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {window.location.origin}/room/{createdRoomId}
                </a>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/room/${createdRoomId}`);
                    setLinkCopied(true);
                    setTimeout(() => setLinkCopied(false), 2000);
                  }}
                  className="flex-1 py-3 px-4 bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-white font-semibold rounded-xl border border-gray-200 dark:border-gray-600 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                >
                  {linkCopied ? t.copied : t.copyLink}
                </button>
                <button
                  onClick={() => {
                    onClose();
                    navigate(`/room/${createdRoomId}`);
                  }}
                  className="flex-1 py-3 px-4 bg-indigo-500 hover:bg-indigo-600 text-white font-semibold rounded-xl shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  {t.goToGame}
                </button>
              </div>
              <button
                onClick={async () => {
                  await roomsApi.deleteRoom(createdRoomId).catch(() => {});
                  roomsApi.getPendingRooms().catch(() => {});
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 w-full mt-3 py-2.5 px-4 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-xl transition-colors"
              >
                <X size={16} />
                {t.lobbyCancel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
