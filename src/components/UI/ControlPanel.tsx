import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { useI18n } from '../../i18n';

interface ControlPanelProps {
  onSurrender?: () => void;
  /** Bot vs bot: nobody to resign or cancel for. */
  hideResign?: boolean;
}

export default function ControlPanel({ onSurrender, hideResign = false }: ControlPanelProps) {
  const { t } = useI18n();
  const { undo, currentNode } = useGameStore();
  const { setScreen } = useUIStore();

  const handleSurrender = () => {
    if (onSurrender) {
      onSurrender();
      return;
    }
    setScreen('menu');
  };

  return (
    <div className={`grid gap-2 ${hideResign ? 'grid-cols-1' : 'grid-cols-2'}`}>
      <button
        onClick={undo}
        disabled={!currentNode.parent}
        className="min-h-11 min-w-0 px-2 py-2 text-sm bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300
          dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed
          transition-colors text-gray-800 dark:text-gray-200"
      >
        ↶ {t.undo}
      </button>

      {!hideResign && (
        <button
          onClick={handleSurrender}
          className="min-h-11 min-w-0 px-2 py-2 text-sm bg-red-500 hover:bg-red-600 rounded-lg transition-colors text-white"
        >
          🏳️ {t.surrender}
        </button>
      )}

    </div>
  );
}
