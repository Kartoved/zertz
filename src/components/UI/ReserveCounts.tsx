import { GameState } from '../../game/types';
import { useI18n } from '../../i18n';
import { MarbleIcon } from '../Board/marbleStyle';

export default function ReserveCounts({ reserve, mini = false }: {
  reserve: GameState['reserve'];
  mini?: boolean;
}) {
  const { t } = useI18n();
  const labels = { white: t.marbleWhite, gray: t.marbleGray, black: t.marbleBlack };
  return (
    <div role="group" aria-label={t.reserveTitle} title={t.reserveTitle}
      className={`flex shrink-0 items-center justify-evenly w-full text-gray-800 dark:text-gray-100 tabular-nums ${mini ? 'text-xs py-0.5' : 'text-sm py-1'}`}>
      {!mini && <span className="text-xs">{t.editorReserve}</span>}
      {(['white', 'gray', 'black'] as const).map(color => (
        <span key={color} className="flex items-center gap-1 font-bold">
          <MarbleIcon color={color} size={mini ? 14 : 22} />
          <span className="sr-only">{labels[color]}: </span>{reserve[color]}
        </span>
      ))}
    </div>
  );
}
