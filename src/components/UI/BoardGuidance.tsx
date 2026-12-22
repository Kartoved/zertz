import { GameState, MarbleColor } from '../../game/types';
import { useI18n } from '../../i18n';

interface Props {
  state: GameState;
  selectedColor: MarbleColor | null;
  continuingCapture: boolean;
  history?: boolean;
  analysis?: boolean;
  waiting?: string;
  yourTurn?: boolean;
  onReturn?: () => void;
}

/** Context stays next to the board at every screen size. */
export default function BoardGuidance({ state, selectedColor, continuingCapture, history, analysis, waiting, yourTurn, onReturn }: Props) {
  const { t } = useI18n();
  const action = continuingCapture ? t.continueCapture
    : state.phase === 'capture' ? t.mandatoryCapture
    : state.phase === 'ringRemoval' ? t.phaseRingRemoval
    : state.phase === 'placement' ? (selectedColor ? t.phasePlacement : t.chooseMarble)
    : t.gameOver;
  if (state.winner && !history && !analysis) return null;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 my-1 text-sm border ${history || analysis
      ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-100'
      : 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-100'}`}>
      <div role="status" aria-live="polite" aria-atomic="true" className="min-w-0">
        {yourTurn && !waiting && !analysis && !history && <span className="font-bold">{t.yourTurn} · </span>}
        <span className="font-semibold">{analysis ? t.analysisMode : history ? t.viewingHistory : waiting || action}</span>
        {analysis && <span className="block text-xs mt-0.5">{action}</span>}
      </div>
      {(history || analysis) && onReturn && (
        <button type="button" onClick={onReturn}
          className="min-h-11 px-3 rounded-lg font-semibold bg-white/80 dark:bg-gray-800 hover:bg-white dark:hover:bg-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 touch-manipulation">
          {t.returnToGame} →
        </button>
      )}
    </div>
  );
}
