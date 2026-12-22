import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, GitBranch, Loader2, Trash2, Zap } from 'lucide-react';
import type { GameNode, Player } from '../../game/types';
import { useI18n } from '../../i18n';

interface Props {
  anchor: GameNode;
  owner: Player;
  ownTurn: boolean;
  current: GameNode;
  incomplete: boolean;
  armed: number;
  onNavigate: (node: GameNode) => void;
  onBoard: () => void;
  onDelete: (id: string) => void;
  onClear: () => void;
  onArm: (hasReplies: boolean) => Promise<void>;
}

// Only the main reply at each position can be played automatically.
function planRows(parent: GameNode, owner: Player, depth = 0, excluded = false) {
  const rows: { node: GameNode; depth: number; skipped: boolean }[] = [];
  parent.children.filter(n => n.move).forEach((node, index) => {
    const skipped = excluded || (node.player === owner && index > 0);
    rows.push({ node, depth, skipped });
    rows.push(...planRows(node, owner, depth + 1, skipped));
  });
  return rows;
}

export default function PlanPanel({ anchor, owner, ownTurn, current, incomplete, armed,
  onNavigate, onBoard, onDelete, onClear, onArm }: Props) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const selected = useRef<HTMLDivElement>(null);
  const rows = planRows(anchor, owner);
  const first = rows[0]?.node;
  const playsLive = first?.player === owner;
  const replies = rows.filter(({ node, skipped, depth }) =>
    !skipped && depth > 0 && node.player === owner && !(incomplete && current.id === node.id)).length;
  const canActivate = !incomplete && (playsLive || replies > 0);
  const steps = [...(ownTurn ? [t.planFirst] : []), t.planPredict, t.planReply];
  const activeStep = rows.find(row => row.node.id === current.id);
  const nextStep = !activeStep ? steps[0]
    : activeStep.node.player !== owner ? t.planReply
    : activeStep.depth === 0 ? t.planPredict : t.planMore;

  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' });
  }, [current.id]);

  async function activate() {
    setSaving(true);
    try { await onArm(replies > 0); } finally { setSaving(false); }
  }

  return (
    <section className="flex h-full flex-col text-sm" aria-label={t.planTitle}>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
        <div className="flex items-center gap-2">
          <GitBranch size={18} className="text-indigo-600 dark:text-indigo-300" />
          <h2 className="font-bold text-base">{t.planTitle}</h2>
          <span className="ml-auto text-xs text-gray-600 dark:text-gray-300" aria-live="polite">
            {t.planCount.replace('{n}', String(replies))}
          </span>
        </div>
        {armed > 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-indigo-50 dark:bg-indigo-950 px-2 py-1 text-xs">
            <Check size={16} />{t.premoveArmedCount.replace('{n}', String(armed))}
            <button type="button" className="ml-auto min-h-9 font-semibold text-red-600 dark:text-red-300" onClick={onClear}>{t.planDisable}</button>
          </div>
        )}
        {!first ? <>
          <p className="leading-5 text-gray-600 dark:text-gray-300">{t.premovesHint}</p>
          <ol className="space-y-1">
            {steps.map((step, i) => (
              <li key={step} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl ${i === 0
                ? 'bg-indigo-50 dark:bg-indigo-900 font-semibold'
                : 'text-gray-600 dark:text-gray-300'}`}>
                <span className={`grid place-items-center rounded-full w-7 h-7 shrink-0 text-xs font-bold ${i === 0
                  ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-gray-700'}`}>{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </> : <>
          <button type="button" onClick={() => onNavigate(anchor)}
            className="min-h-9 text-indigo-700 dark:text-indigo-300 hover:underline font-medium">{t.planRoot}</button>
          <div>
            {rows.map(({ node, depth, skipped }) => {
              const active = current.id === node.id;
              const mine = node.player === owner;
              return (
                <div key={node.id} ref={active ? selected : undefined}
                  style={{ marginLeft: Math.min(depth, 5) * 10 }}
                  className={`flex items-center rounded-lg mb-1 border ${active
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900'
                    : 'border-transparent bg-gray-50 dark:bg-gray-700/50'}`}>
                  <button type="button" aria-current={active ? 'step' : undefined}
                    onClick={() => onNavigate(node)}
                    className="flex items-center gap-2 px-2 py-2 min-h-11 flex-1 min-w-0 text-left hover:underline">
                    <span className={`text-xs shrink-0 ${mine ? 'font-semibold text-indigo-700 dark:text-indigo-200' : 'text-gray-600 dark:text-gray-300'}`}>
                      {mine ? t.you : t.planOpponent}
                    </span>
                    <span className="font-mono font-semibold break-all">{node.notation}</span>
                    {skipped && <span className="ml-auto text-xs text-gray-500 dark:text-gray-300">{t.planSkipped}</span>}
                  </button>
                  <button type="button" onClick={() => onDelete(node.id)}
                    aria-label={t.deleteVariant + ' ' + node.notation} title={t.deleteVariant}
                    className="grid place-items-center h-11 w-10 shrink-0 rounded-lg text-gray-500 dark:text-gray-300 hover:text-red-600 hover:bg-red-50">
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
          </div>
          {rows.some(row => row.skipped) && <p className="text-xs">{t.planOnlyFirst}</p>}
          {(!current.children.length || incomplete) && <p className="text-gray-600 dark:text-gray-300">
            {incomplete ? t.removeRing : nextStep}
          </p>}
        </>}
        <button type="button" onClick={onBoard} className="lg:hidden flex items-center justify-center gap-2 min-h-11 w-full rounded-lg border border-indigo-400 font-semibold">
          {t.planBoard}<ArrowRight size={16} />
        </button>
      </div>
      <div className="shrink-0 border-t border-gray-200 dark:border-gray-700 p-3 space-y-2">
        {playsLive && <p className="text-xs font-medium text-amber-800 dark:text-amber-200">{t.planLive.replace('{move}', first.notation)}</p>}
        <button type="button" disabled={!canActivate || saving} onClick={activate}
          className="flex items-center justify-center gap-2 w-full min-h-11 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:bg-gray-100 disabled:text-gray-500 dark:disabled:bg-gray-700 dark:disabled:text-gray-300 disabled:cursor-not-allowed">
          {saving ? <Loader2 size={17} className="animate-spin" /> : <Zap size={17} />}
          {playsLive ? (replies ? t.playAndArm : t.sendMove) : armed ? t.planReplace : t.armFromAnalysis}
        </button>
      </div>
    </section>
  );
}
