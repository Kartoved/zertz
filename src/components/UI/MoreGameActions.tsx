import { ReactNode, useEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import NotationButtons from './NotationButtons';
import { MoreHorizontal } from 'lucide-react';

interface Props {
  getZip: () => string;
  getZen: () => string;
  children?: ReactNode;
}

export default function MoreGameActions({ getZip, getZen, children }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (ref.current && event.target instanceof Node && !ref.current.contains(event.target)) ref.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <details ref={ref} className="relative shrink-0 justify-self-end col-start-3 lg:col-start-4">
      <summary aria-label={t.moreActions} title={t.moreActions}
        className="list-none [&::-webkit-details-marker]:hidden cursor-pointer min-w-11 min-h-11 flex items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400">
        <MoreHorizontal size={22} />
      </summary>
      <div className="absolute right-0 top-full mt-2 z-[65] w-64 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-8rem)] overflow-y-auto p-2 space-y-1 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-xl">
        <NotationButtons getZip={getZip} getZen={getZen} className="flex flex-col gap-1"
          buttonClassName="w-full min-h-11 px-3 py-2 text-left rounded-lg text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700" />
        {children}
      </div>
    </details>
  );
}
