import ReserveCounts from './ReserveCounts';
import { MarbleColor, GameState } from '../../game/types';
import { useGameStore } from '../../store/gameStore';
import { hasAvailableCaptures } from '../../game/GameEngine';
import { useI18n } from '../../i18n';
import { MarbleIcon } from '../Board/marbleStyle';
import { Check } from 'lucide-react';

interface MarbleSelectorProps {
  /** The mobile board already displays the current action above it. */
  compact?: boolean;
  panel?: boolean;
  state?: GameState;
  readOnly?: boolean;
  selectedColor?: MarbleColor | null;
  onSelect?: (color: MarbleColor | null) => void;
}

export default function MarbleSelector(props: MarbleSelectorProps) {
  const { t } = useI18n();
  const gameStore = useGameStore();

  const state = props.state ?? gameStore.state;
  const { reserve, phase, currentPlayer } = state;
  const readOnly = props.readOnly || !!state.winner || phase !== 'placement';
  if (!props.panel && readOnly) {
    return <ReserveCounts reserve={reserve} />;
  }

  const selectedMarbleColor = props.selectedColor !== undefined ? props.selectedColor : gameStore.selectedMarbleColor;
  const selectMarbleColor = props.onSelect || gameStore.selectMarbleColor;
  const captures = state.captures[currentPlayer];
  const mustCapture = !readOnly && hasAvailableCaptures(state);

  const reserveTotal = reserve.white + reserve.gray + reserve.black;
  const fromCaptures = reserveTotal === 0 && !readOnly && !mustCapture;
  const sourceCounts = fromCaptures ? captures : reserve;

  const labels = { white: t.marbleWhite, gray: t.marbleGray, black: t.marbleBlack };

  const marbles: { color: MarbleColor; count: number }[] = [
    { color: 'white', count: sourceCounts.white },
    { color: 'gray', count: sourceCounts.gray },
    { color: 'black', count: sourceCounts.black },
  ];

  return (
    <div className="flex flex-col gap-2">
      {fromCaptures && <ReserveCounts reserve={reserve} />}
      {(!props.compact || (!props.panel && mustCapture) || fromCaptures) && (
        <div className="text-sm font-medium text-gray-600 dark:text-gray-400">
          {mustCapture ? t.mandatoryCapture : reserveTotal === 0 ? t.marbleFromCaptures : t.chooseMarble}
        </div>
      )}
      <div className="flex gap-2 justify-between">
        {marbles.map(({ color, count }) => {
          const content = (
            <span className={`flex items-center gap-2 ${props.panel ? 'lg:flex-col lg:gap-1' : ''}`}>
              <MarbleIcon color={color} size={props.panel ? 36 : 32} />
              <span key={count} className="text-base font-bold tabular-nums text-gray-800 dark:text-gray-100">
                <span className="sr-only">{labels[color]}: </span>{count}
              </span>
            </span>
          );
          if (readOnly || mustCapture) return (
            <div key={color} className="flex flex-1 min-w-0 min-h-14 items-center justify-center p-2 rounded-xl bg-gray-50 dark:bg-gray-900/50">{content}</div>
          );
          return (
            <button
              key={color}
              type="button"
              aria-label={`${labels[color]}: ${count}`}
              aria-pressed={selectedMarbleColor === color}
              onClick={() => selectMarbleColor(color)}
              disabled={count === 0}
              className={`
                relative flex flex-col flex-1 min-w-0 min-h-14 items-center justify-center gap-1 p-2 rounded-xl transition-colors touch-manipulation focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500
                ${selectedMarbleColor === color
                  ? 'bg-blue-100 dark:bg-blue-900 ring-2 ring-blue-500'
                  : 'bg-gray-100 dark:bg-gray-900/60 hover:bg-gray-200 dark:hover:bg-gray-700'}
                ${count === 0 ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
              `}
            >
              {content}
              {selectedMarbleColor === color && <Check aria-hidden="true" size={15} className="absolute top-1 right-1 text-blue-700 dark:text-blue-200" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
