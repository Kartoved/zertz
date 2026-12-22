import { GameNode } from '../../game/types';
import { useI18n } from '../../i18n';
import { useStepFor, stepBack, stepForward, navigateWhole } from '../../store/captureStepView';
import { findDeepestMainLine } from '../../utils/gameTreeUtils';

interface MoveNavButtonsProps {
  root: GameNode;
  current: GameNode;
  navigate: (node: GameNode) => void;
}

// SVG, not ⏮◀▶⏭ characters: phones draw those as coloured emoji tiles.
const ICONS = {
  first: 'M6 5h2v14H6z M18 5l-8 7 8 7z',
  prev: 'M15 5l-8 7 8 7z',
  next: 'M9 5l8 7-8 7z',
  last: 'M16 5h2v14h-2z M6 5l8 7-8 7z',
};

// ⏮ ◀ ▶ ⏭ under the board for touch screens, which have no ←/→ keys.
// ◀/▶ step exactly like the arrow keys (jump by jump through a multi-jump
// capture, see captureStepView); ⏭ goes to the end of the line through the
// viewed move. On phones this stays hidden until the game has a move.
export default function MoveNavButtons({ root, current, navigate }: MoveNavButtonsProps) {
  const { t } = useI18n();
  const step = useStepFor(current);


  const atStart = !current.parent;
  const atEnd = step == null && current.children.length === 0;
  const buttons: Array<{ icon: keyof typeof ICONS; label: string; disabled: boolean; onClick: () => void }> = [
    { icon: 'first', label: t.navFirst, disabled: atStart, onClick: () => navigateWhole(root, navigate) },
    { icon: 'prev', label: t.navPrev, disabled: atStart, onClick: () => stepBack(current, step, navigate) },
    { icon: 'next', label: t.navNext, disabled: atEnd, onClick: () => stepForward(current, step, navigate) },
    { icon: 'last', label: t.navLast, disabled: atEnd, onClick: () => navigateWhole(findDeepestMainLine(current), navigate) },
  ];

  return (
    <div className={`${root.children.length ? 'flex' : 'hidden lg:flex'} gap-1.5 px-2 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl`}>
      {buttons.map(b => (
        <button
          key={b.icon}
          type="button"
          onClick={b.onClick}
          disabled={b.disabled}
          title={b.label}
          aria-label={b.label}
          className="flex-1 h-10 flex items-center justify-center rounded-lg select-none touch-manipulation bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 active:bg-gray-300 dark:active:bg-gray-600 disabled:opacity-40 disabled:cursor-default"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
            <path d={ICONS[b.icon]} />
          </svg>
        </button>
      ))}
    </div>
  );
}
