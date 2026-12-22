import type { ReactNode } from 'react';
import { Bot, UserRound } from 'lucide-react';
import { WIN_CONDITIONS, type Captures } from '../../game/types';
import { useI18n } from '../../i18n';
import { MarbleIcon } from '../Board/marbleStyle';
import CountryBadge from './CountryBadge';

interface Props {
  name: string;
  captures: Captures;
  active: boolean;
  bot?: boolean;
  mine?: boolean;
  vacant?: boolean;
  country?: string | null;
  rating?: number | null;
  delta?: { before: number; after: number; delta: number } | null;
  clock?: string;
  clockAction?: ReactNode;
  urgent?: boolean;
  onProfile?: () => void;
  onRename?: (name: string) => void;
}

export default function PlayerBar({ name, captures, active, bot, mine, vacant, country,
  rating, delta, clock, clockAction, urgent, onProfile, onRename }: Props) {
  const { t } = useI18n();
  const label = vacant ? t.lobbyWaiting : name;
  return (
    <div className={`match-player match-card ${active ? 'is-active' : ''}`}>
      <span className="match-avatar" aria-hidden="true">
        {bot ? <Bot size={19} /> : vacant ? <UserRound size={18} /> : Array.from(name)[0]?.toUpperCase()}
      </span>
      <div className="flex-1 min-w-0 text-sm">
        <div className="flex items-center gap-1.5">
          {country && <CountryBadge country={country} size={16} className="shrink-0" />}
          {onRename ? (
            <input key={name} aria-label={name} defaultValue={name} title={name}
              className="min-w-0 w-full bg-transparent font-semibold truncate rounded"
              onBlur={e => {
                const next = e.target.value.trim() || name;
                e.target.value = next;
                if (next !== name) onRename(next);
              }}
              onKeyDown={e => {
                if (e.key === 'Escape') e.currentTarget.value = name;
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
              }} />
          ) : onProfile ? (
            <button className="truncate font-semibold hover:underline" title={name} onClick={onProfile}>{name}</button>
          ) : <span className="truncate font-semibold" title={label}>{label}</span>}
          {mine && <span className="hidden sm:inline text-xs text-indigo-700 dark:text-indigo-300">{t.you}</span>}
        </div>
        {(rating != null || delta) && <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
          {delta ? <>{delta.before} → {delta.after} <b className={delta.delta < 0 ? 'text-red-500' : 'text-emerald-500'}>{delta.delta >= 0 ? '+' : ''}{delta.delta}</b></> : rating}
        </div>}
      </div>
      <div className="flex gap-2 sm:gap-4 text-xs sm:text-sm font-semibold tabular-nums" title={t.capturedMarbles}>
        {(['white', 'gray', 'black'] as const).map((color, i) => (
          <span key={color} className="flex items-center gap-1">
            <MarbleIcon color={color} size={20} />
            <span className="sr-only">{[t.marbleWhite, t.marbleGray, t.marbleBlack][i]} </span>
            <span className={captures[color] >= WIN_CONDITIONS[color] ? 'text-emerald-500' : ''}>{captures[color]}</span>
          </span>
        ))}
      </div>
      {clock && (
        <div className="flex shrink-0 items-center gap-1 sm:gap-2 sm:ml-2">
          {clockAction}
          <span className={`match-clock ${urgent ? 'is-urgent' : ''}`}>{clock}</span>
        </div>
      )}
    </div>
  );
}
