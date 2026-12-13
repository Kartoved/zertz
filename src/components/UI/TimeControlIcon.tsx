import { Clock3, Gauge, Hourglass, Infinity as InfinityIcon, Zap } from 'lucide-react';

export type TimeControlIconId = 'blitz' | 'rapid' | 'long' | 'correspondence';

interface TimeControlIconProps {
  id: string;
  size?: number;
  className?: string;
}

export function timeControlIconId(baseMs: number | null, incMs: number | null): TimeControlIconId {
  if (incMs === -1 || baseMs == null) return 'correspondence';
  const mins = baseMs / 60000;
  if (mins >= 30) return 'long';
  if (mins >= 15) return 'rapid';
  return 'blitz';
}

export default function TimeControlIcon({ id, size = 14, className = '' }: TimeControlIconProps) {
  const Icon = id === 'blitz'
    ? Zap
    : id === 'rapid'
      ? Gauge
      : id === 'long'
        ? Hourglass
        : id === 'correspondence'
          ? InfinityIcon
          : Clock3;
  return <Icon size={size} strokeWidth={1.8} className={`flex-shrink-0 ${className}`} aria-hidden="true" />;
}
