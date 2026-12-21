import { MarbleColor, GameState, Captures } from '../../game/types';
import { useGameStore } from '../../store/gameStore';
import { hasAvailableCaptures } from '../../game/GameEngine';
import { useI18n } from '../../i18n';
import { MarbleIcon } from '../Board/marbleStyle';
import { Check } from 'lucide-react';

interface MarbleSelectorProps {
  /** The mobile board already displays the current action above it. */
  compact?: boolean;
  reserve?: { white: number; gray: number; black: number };
  selectedColor?: MarbleColor | null;
  onSelect?: (color: MarbleColor | null) => void;
  captures?: Captures;
  phase?: GameState['phase'];
  currentPlayer?: GameState['currentPlayer'];
  stateForCaptures?: GameState;
}

export default function MarbleSelector(props: MarbleSelectorProps = {}) {
  const { t } = useI18n();
  const gameStore = useGameStore();
  
  const state = props.stateForCaptures || gameStore.state;
  const reserve = props.reserve || gameStore.state.reserve;
  const selectedMarbleColor = props.selectedColor !== undefined ? props.selectedColor : gameStore.selectedMarbleColor;
  const selectMarbleColor = props.onSelect || gameStore.selectMarbleColor;
  const phase = props.phase || gameStore.state.phase;
  const currentPlayer = props.currentPlayer || gameStore.state.currentPlayer;
  const captures = props.captures || gameStore.state.captures[currentPlayer];
  
  const mustCapture = hasAvailableCaptures(state);
  const isDisabled = phase !== 'placement' || mustCapture;

  const reserveTotal = reserve.white + reserve.gray + reserve.black;
  const sourceCounts = reserveTotal > 0 ? reserve : captures;
  
  const labels = { white: t.marbleWhite, gray: t.marbleGray, black: t.marbleBlack };

  const marbles: { color: MarbleColor; count: number }[] = [
    { color: 'white', count: sourceCounts.white },
    { color: 'gray', count: sourceCounts.gray },
    { color: 'black', count: sourceCounts.black },
  ];
  
  return (
    <div className="flex flex-col gap-2">
      {(!props.compact || mustCapture || reserveTotal === 0) && (
        <div className="text-sm font-medium text-gray-600 dark:text-gray-400">
          {mustCapture ? t.mandatoryCapture : reserveTotal === 0 ? t.marbleFromCaptures : t.chooseMarble}
        </div>
      )}
      <div className="flex gap-2 justify-between">
        {marbles.map(({ color, count }) => (
          <button
            key={color}
            type="button"
            aria-label={`${labels[color]}: ${count}`}
            aria-pressed={selectedMarbleColor === color}
            onClick={() => !isDisabled && count > 0 && selectMarbleColor(color)}
            disabled={isDisabled || count === 0}
            className={`
              relative flex flex-col flex-1 min-w-0 min-h-14 items-center justify-center gap-1 p-2 rounded-xl transition-colors touch-manipulation focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500
              ${selectedMarbleColor === color 
                ? 'bg-blue-100 dark:bg-blue-900 ring-2 ring-blue-500' 
                : 'bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700'}
              ${(isDisabled || count === 0) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
            `}
          >
            <span className="flex items-center gap-2"><MarbleIcon color={color} size={32} /><span className="text-base font-bold text-gray-800 dark:text-gray-100">{count}</span></span>
            {selectedMarbleColor === color && <Check aria-hidden="true" size={15} className="absolute top-1 right-1 text-blue-700 dark:text-blue-200" />}
          </button>
        ))}
      </div>
    </div>
  );
}
