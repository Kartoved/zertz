import { useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { ListOrdered, X } from 'lucide-react';

interface Props {
  top: ReactNode;
  bottom: ReactNode;
  children: ReactNode;
  reserve: ReactNode;
  status: ReactNode;
  history: ReactNode;
  navigation: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  chat?: ReactNode;
  showChat?: boolean;
  sideContent?: ReactNode;
  mobileOverlay?: ReactNode;
  mobileTools?: ReactNode;
  locked?: boolean;
}

export default function MatchLayout({ top, bottom, children, reserve, status, history,
  navigation, actions, tabs, chat, showChat, sideContent, mobileOverlay, mobileTools, locked }: Props) {
  const { t } = useI18n();
  const [movesOpen, setMovesOpen] = useState(false);
  const showMoves = movesOpen && !locked;
  return (
    <main className={`match-layout ${showMoves ? 'moves-open' : ''} ${mobileOverlay ? 'panel-open' : ''}`}>
      <section className={`match-play ${mobileOverlay ? 'hidden lg:flex' : 'flex'}`}>
        {top}
        <div className="match-board relative flex-1 min-h-0">
          <div className="absolute inset-0">{children}</div>
        </div>
        {bottom}
      </section>
      <aside className={`match-sidebar ${mobileOverlay ? 'hidden lg:flex' : 'contents lg:flex'}`}>
        <div className="match-reserve match-card order-3 lg:order-none">
          <h2 className="hidden lg:block mb-2 text-sm font-semibold">{t.reserveTitle}</h2>
          {reserve}
        </div>
        <div className="match-status order-1 lg:order-none">{status}</div>
        <div className="match-log match-card order-4 lg:order-none">
          <div className="hidden lg:block shrink-0 border-b border-gray-200 dark:border-gray-700">
            {tabs ?? <h2 className="flex items-center gap-2 px-4 py-3 font-semibold text-sm"><ListOrdered size={17} />{t.matchMoves}</h2>}
          </div>
          <div className={`match-history ${sideContent || showChat ? 'lg:hidden' : ''}`}>
            <div className="min-w-0">{history}</div>
          </div>
          {chat && <div className={showChat ? 'min-h-0 flex-1' : 'hidden'}>{chat}</div>}
          {sideContent && <div className="hidden lg:block min-h-0 flex-1 overflow-y-auto">{sideContent}</div>}
        </div>
        {!locked && <div className="match-nav order-5 lg:order-none rounded-xl overflow-hidden shrink-0">{navigation}</div>}
        <div className={`match-card match-tools order-6 lg:order-none shrink-0 p-1.5 ${actions ? '' : 'lg:hidden'}`}>
          {actions}
          {!locked && <button type="button" className="lg:hidden" aria-expanded={showMoves}
            onClick={() => setMovesOpen(open => !open)}>
            {showMoves ? <X size={17} /> : <ListOrdered size={17} />}
            {t.matchMoves}
          </button>}
          {!mobileOverlay && mobileTools}
        </div>
      </aside>
      {mobileOverlay && <>
        {mobileOverlay}
        <div className="match-tools match-card p-1 shrink-0">{mobileTools}</div>
      </>}
    </main>
  );
}
