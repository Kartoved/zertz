import { Clock3, Flag, Hexagon, Star, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { MarbleIcon } from '../Board/marbleStyle';

interface GameWinMarkerProps {
  winner: string | null | undefined;
  winType: string | null | undefined;
}

export default function GameWinMarker({ winner, winType }: GameWinMarkerProps) {
  const { t } = useI18n();
  if (!winner) return null;

  let label = t.gameOver;
  let icon = <Star size={15} strokeWidth={1.8} />;
  if (winner === 'cancelled') {
    label = t.cancelledStatus;
    icon = <X size={15} strokeWidth={1.8} />;
  } else if (winType === 'white' || winType === 'gray' || winType === 'black') {
    label = winType === 'white' ? t.winByWhite : winType === 'gray' ? t.winByGray : t.winByBlack;
    icon = <MarbleIcon color={winType} size={15} />;
  } else if (winType === 'mixed') {
    label = t.winByMixed;
    icon = (
      <span className="inline-flex items-center gap-0.5">
        <MarbleIcon color="white" size={11} />
        <MarbleIcon color="gray" size={11} />
        <MarbleIcon color="black" size={11} />
      </span>
    );
  } else if (winType === 'time') {
    label = t.winByTime;
    icon = <Clock3 size={15} strokeWidth={1.8} />;
  } else if (winType === 'fullBoard') {
    label = t.winByFullBoard;
    icon = <Hexagon size={15} strokeWidth={1.8} />;
  } else if (winType === 'surrender') {
    label = t.surrender;
    icon = <Flag size={15} strokeWidth={1.8} />;
  }

  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex items-center px-1 select-none text-gray-600 dark:text-gray-300"
    >
      {icon}
    </span>
  );
}
