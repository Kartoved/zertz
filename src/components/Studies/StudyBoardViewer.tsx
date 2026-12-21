import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import HexBoard from '../Board/HexBoard';
import MarbleSelector from '../UI/MarbleSelector';
import StudyMoveTree, { type StudyTreeEdit } from './StudyMoveTree';
import { StudyNode } from '../../db/studiesApi';
import { deserializeTree, serializeTree, deserializeState } from '../../db/apiClient';
import { findDeepestMainLine, promoteToMainLine, moveVariationUp, truncateAfter } from '../../utils/gameTreeUtils';
import { getValidRemovableRings } from '../../game/Board';
import { stateToZip } from '../../game/zip';
import { treeToZen } from '../../game/zen';
import NotationButtons from '../UI/NotationButtons';
import ConfirmModal from '../UI/ConfirmModal';
import {
  computeAnalysisRingSelection,
  applyAnalysisPlacement,
  applyAnalysisRingRemoval,
  applyAnalysisCapture,
} from '../../store/analysisActions';
import { studyStateAtNode, findNodeById } from './studyState';
import { GameNode, GameState, MarbleColor, CaptureMove, Captures, WIN_CONDITIONS, Shape, MoveGlyph } from '../../game/types';
import { useI18n } from '../../i18n';
import { toggleShape } from '../../game/shapes';
import { MOVE_GLYPHS, GLYPH_COLOR } from '../../game/glyphs';
import { useCaptureSteps } from '../Board/useCaptureSteps';
import { MarbleIcon } from '../Board/marbleStyle';
import { useCaptureStepView, stepBack, stepForward, navigateWhole, useActiveCaptureStep } from '../../store/captureStepView';
import OnlineChallengeModal from '../Layout/OnlineChallengeModal';
import { useAuthStore } from '../../store/authStore';
import { Bot, Check, ChevronLeft, ChevronRight, Eye, EyeOff, Pencil, Save, SkipBack, SkipForward, Swords, Target, Trash2, Trophy, Undo2 } from 'lucide-react';

const noop = () => {};

// One player's captured-marble tally, highlighting any color that reached its
// win threshold.
function CapturesCard({ label, caps, active }: { label: string; caps: Captures; active: boolean }) {
  const cell = (color: MarbleColor, n: number, win: number) => (
    <span className="flex items-center gap-1">
      <MarbleIcon color={color} size={15} />
      <span className={`text-xs ${n >= win ? 'text-green-500 font-bold' : 'text-gray-700 dark:text-gray-200'}`}>{n}</span>
    </span>
  );
  return (
    <div className={`flex-1 min-w-0 rounded-lg px-2.5 py-1.5 border ${active ? 'ring-2 ring-indigo-400 border-transparent bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'}`}>
      <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 truncate">{label}</div>
      <div className="flex gap-2.5 mt-0.5">
        {cell('white', caps.white, WIN_CONDITIONS.white)}
        {cell('gray', caps.gray, WIN_CONDITIONS.gray)}
        {cell('black', caps.black, WIN_CONDITIONS.black)}
      </div>
    </div>
  );
}

// Etap C2 — interactive viewer. The reader plays variations on the board; moves
// branch into a LOCAL working copy of the study tree (deserialized fresh, never
// the study prop) and are NOT persisted. "Back to author's line" discards the
// exploration. The same interaction will power author editing (Etap E, + save).
const TRAINING_KEY = 'zertz_study_training:';

// Effective training state for a study: the reader's per-study localStorage
// override wins; otherwise the author default from meta.training.
function readTraining(study: StudyNode): boolean {
  const ls = typeof localStorage !== 'undefined' ? localStorage.getItem(`${TRAINING_KEY}${study.id}`) : null;
  if (ls === '1') return true;
  if (ls === '0') return false;
  return study.meta?.training ?? false;
}

// Deep link to a move: `/studies/owner/slug#m=<nodeId>`. The viewer opens on
// that move and keeps the hash in sync while navigating, so the address bar is
// always a shareable link to the current position.
function nodeFromHash(root: GameNode): GameNode {
  const m = window.location.hash.match(/^#m=(.+)$/);
  return (m && findNodeById(root, decodeURIComponent(m[1]))) || root;
}
function writeMoveHash(node: GameNode): void {
  try {
    const url = node.parent ? `#m=${encodeURIComponent(node.id)}` : window.location.pathname + window.location.search;
    window.history.replaceState(window.history.state, '', url);
  } catch { /* ignore */ }
}

export default function StudyBoardViewer({ study, onSaveTree }: { study: StudyNode; onSaveTree: (treeJson: string) => Promise<void> }) {
  const { t } = useI18n();
  const canEdit = study.isOwner;

  // Working tree: private, mutable, discardable. Re-init on study change.
  const rootRef = useRef<GameNode>(deserializeTree(study.treeJson));
  const [currentNode, setCurrentNode] = useState<GameNode>(() => nodeFromHash(rootRef.current));
  const [boardState, setBoardState] = useState<GameState>(() => studyStateAtNode(study.setupJson, nodeFromHash(rootRef.current)));
  const [saving, setSaving] = useState(false);
  const [deleteBranchNode, setDeleteBranchNode] = useState<GameNode | null>(null);
  const [playFrom, setPlayFrom] = useState<GameState | null>(null);
  const { user } = useAuthStore();

  // Training mode: hide the whole solution (move tree, comments, arrows, forward
  // nav) so the learner explores freely without spoilers. Effective value =
  // per-study localStorage override, else the author default (meta.training).
  // Computed synchronously so training applies on the first render (no flash).
  const [training, setTraining] = useState<boolean>(() => readTraining(study));
  useEffect(() => { setTraining(readTraining(study)); }, [study.id, study.meta?.training]);
  const toggleTraining = () => {
    setTraining(v => {
      const next = !v;
      try { localStorage.setItem(`${TRAINING_KEY}${study.id}`, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  };

  // Guards the reinit effect: after our own save we bump these so the incoming
  // treeJson prop change doesn't reset the board to root.
  const lastStudyIdRef = useRef(study.id);
  const lastTreeJsonRef = useRef(study.treeJson);

  // Selection / input state.
  const [selectedRingId, setSelectedRingId] = useState<string | null>(null);
  const [highlightedCaptures, setHighlightedCaptures] = useState<CaptureMove[]>([]);
  const [availableChains, setAvailableChains] = useState<CaptureMove[][]>([]);
  const [selectedMarble, setSelectedMarble] = useState<MarbleColor | null>(null);
  const [dirty, setDirty] = useState(false);
  const [commentMode, setCommentMode] = useState<'edit' | 'read'>('edit');
  const [, setChangeSeq] = useState(0); // rerender on in-place tree mutations
  const changeSeqRef = useRef(0);       // latest edit id, for save-race detection

  const clearSelection = () => { setSelectedRingId(null); setHighlightedCaptures([]); setAvailableChains([]); };

  // Marks an in-place tree edit: rerender + flag dirty (drives autosave).
  const markEdited = () => { changeSeqRef.current++; setChangeSeq(changeSeqRef.current); setDirty(true); };

  const reinit = (treeJson: string) => {
    const fresh = deserializeTree(treeJson);
    rootRef.current = fresh;
    const start = nodeFromHash(fresh);
    setCurrentNode(start);
    setBoardState(studyStateAtNode(study.setupJson, start));
    setSelectedMarble(null);
    clearSelection();
    setDirty(false);
  };

  useEffect(() => {
    // Skip when the change is our own save (same study, treeJson we just wrote).
    if (study.id === lastStudyIdRef.current && study.treeJson === lastTreeJsonRef.current) return;
    lastStudyIdRef.current = study.id;
    lastTreeJsonRef.current = study.treeJson;
    reinit(study.treeJson);
    /* eslint-disable-next-line */
  }, [study.id, study.treeJson]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    const seqAtStart = changeSeqRef.current;
    try {
      const treeJson = serializeTree(rootRef.current);
      lastTreeJsonRef.current = treeJson; // pre-empt the reinit from our own write
      await onSaveTree(treeJson);
      // Keep dirty if the author edited again while the save was in flight.
      if (changeSeqRef.current === seqAtStart) setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  // Autosave (owner only): debounced, and never mid-move (a placement still
  // owing a ring removal would persist a half-finished node).
  useEffect(() => {
    if (!canEdit || !dirty || saving) return;
    if (boardState.phase === 'ringRemoval') return;
    const id = setTimeout(() => { handleSave(); }, 1200);
    return () => clearTimeout(id);
    /* eslint-disable-next-line */
  }, [changeSeqRef.current, dirty, saving, canEdit, boardState.phase]);

  const handleDeleteBranch = (node: GameNode) => {
    if (node.parent) setDeleteBranchNode(node);
  };

  const confirmDeleteBranch = () => {
    const node = deleteBranchNode;
    setDeleteBranchNode(null);
    const parent = node?.parent;
    if (!node || !parent) return;
    // If the viewed node lives inside the pruned subtree, retreat to the parent.
    if (findNodeById(node, currentNode.id)) navigateTo(parent);
    parent.children = parent.children.filter(c => c !== node);
    markEdited();
  };

  // Variation editing (author). Truncation is confirmed; reordering is instant.
  const [truncateNode, setTruncateNode] = useState<GameNode | null>(null);
  const confirmTruncate = () => {
    const node = truncateNode;
    setTruncateNode(null);
    if (!node) return;
    if (node.id !== currentNode.id && findNodeById(node, currentNode.id)) navigateTo(node);
    truncateAfter(node);
    markEdited();
  };
  const treeEdit: StudyTreeEdit = {
    onDelete: handleDeleteBranch,
    onPromote: (n) => { promoteToMainLine(n); markEdited(); },
    onMoveUp: (n) => { moveVariationUp(n); markEdited(); },
    onTruncate: (n) => setTruncateNode(n),
  };

  const navigateTo = (node: GameNode) => {
    writeMoveHash(node);
    setCurrentNode(node);
    setBoardState(studyStateAtNode(study.setupJson, node));
    setSelectedMarble(null);
    clearSelection();
  };

  // Keyboard navigation: ←/→ step through the line, Home/End jump to the ends.
  // Ignored while typing in the comment editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return;
      // ←/→ walk jump by jump through multi-jump captures (see captureStepView).
      const vs = useCaptureStepView.getState();
      const step = vs.nodeId === currentNode.id ? vs.step : null;
      if (e.key === 'ArrowLeft') stepBack(currentNode, step, navigateTo);
      // Forward navigation is disabled in training — it would reveal the solution.
      else if (e.key === 'ArrowRight') { if (!training) stepForward(currentNode, step, navigateTo); }
      else if (e.key === 'Home') navigateTo(rootRef.current);
      else if (e.key === 'End') { if (!training) navigateTo(findDeepestMainLine(rootRef.current)); }
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    /* eslint-disable-next-line */
  }, [currentNode, training]);

  // Toggle a quality mark on the current move (same mark again removes it).
  const toggleGlyph = (g: MoveGlyph) => {
    if (!currentNode.move) return;
    currentNode.glyph = currentNode.glyph === g ? undefined : g;
    markEdited();
  };

  const updateComment = (value: string) => {
    currentNode.comment = value || undefined;
    markEdited();
  };

  // Toggle a drawn shape on the current node (persisted with the study tree).
  const handleDrawShape = (shape: Shape) => {
    const list = toggleShape(currentNode.shapes, shape);
    currentNode.shapes = list.length ? list : undefined;
    markEdited();
  };

  const clearShapes = () => {
    if (!currentNode.shapes?.length) return;
    currentNode.shapes = undefined;
    markEdited();
  };

  // Wipe annotations from every move of the study (author tool, confirmed).
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const anyShapes = (function has(n: GameNode): boolean {
    return !!n.shapes?.length || n.children.some(has);
  })(rootRef.current);
  const clearAllShapes = () => {
    (function wipe(n: GameNode) {
      n.shapes = undefined;
      n.children.forEach(wipe);
    })(rootRef.current);
    markEdited();
  };

  const selectRing = (ringId: string) => {
    const slice = computeAnalysisRingSelection(boardState, ringId);
    if (!slice) return;
    setSelectedRingId(slice.selectedRingId);
    setHighlightedCaptures(slice.highlightedCaptures);
    setAvailableChains(slice.availableCaptureChains ?? []);
  };

  const captureSteps = useCaptureSteps(availableChains);
  // Stepping through a multi-jump capture in the move list: show the position
  // after `step` jumps (parent position + those jumps), read-only.
  const subStep = useActiveCaptureStep(currentNode);
  const subStepBase = subStep && currentNode.parent ? studyStateAtNode(study.setupJson, currentNode.parent) : null;

  const validRemovableRings = boardState.phase === 'ringRemoval'
    ? getValidRemovableRings(boardState.rings)
    : [];

  const handleRingClick = (ringId: string) => {
    if (boardState.winner) return;
    const ring = boardState.rings.get(ringId);
    if (!ring || ring.isRemoved) return;

    if (boardState.phase === 'ringRemoval') {
      if (!validRemovableRings.includes(ringId)) return;
      const res = applyAnalysisRingRemoval(boardState, currentNode, ringId);
      if (!res) return;
      setBoardState(res.analysisState);
      clearSelection();
      markEdited();
    } else if (boardState.phase === 'capture') {
      // Jump-by-jump: each click lands one jump; the last one plays the chain.
      const step = captureSteps.click(ringId);
      if (step?.kind === 'complete') {
        const res = applyAnalysisCapture(boardState, currentNode, step.chain);
        setBoardState(res.analysisState);
        if (res.analysisCurrentNode) setCurrentNode(res.analysisCurrentNode);
        clearSelection();
        markEdited();
        return;
      }
      if (step) return;
      if (ring.marble) selectRing(ringId);
    } else if (boardState.phase === 'placement') {
      if (!ring.marble && selectedMarble) {
        const res = applyAnalysisPlacement(boardState, currentNode, ringId, selectedMarble);
        if (!res) return;
        setBoardState(res.analysisState);
        if (res.analysisCurrentNode) setCurrentNode(res.analysisCurrentNode);
        setSelectedMarble(null);
        clearSelection();
        markEdited();
      } else if (!ring.marble) {
        selectRing(ringId);
      }
    }
  };

  const NavBtn = ({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-9 h-9 flex items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-40 disabled:cursor-default"
    >
      {children}
    </button>
  );

  const getZip = () => stateToZip(boardState);
  const getZen = () => {
    const players = study.meta?.players;
    return treeToZen(deserializeState(study.setupJson), rootRef.current, {
      Event: study.title || 'Study',
      ...(players?.white ? { Player1: players.white } : {}),
      ...(players?.black ? { Player2: players.black } : {}),
      Result: '*',
    });
  };

  const phaseLabel = boardState.winner
    ? <Trophy size={15} aria-label={t.winner} />
    : boardState.phase === 'placement' ? t.phasePlacement
    : boardState.phase === 'ringRemoval' ? t.phaseRingRemoval
    : boardState.phase === 'capture' ? t.phaseCapture : '';

  return (
    <div className="flex flex-col lg:flex-row gap-4 mt-4">
      {/* Board */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-2 max-w-[520px] mx-auto">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">{phaseLabel}</span>
            <button
              type="button"
              onClick={toggleTraining}
              title={t.studyTraining}
              className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                training
                  ? 'bg-amber-500 text-white'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
              }`}
            >
              <span className="inline-flex items-center gap-1">{training ? <EyeOff size={12} /> : <Target size={12} />}{training ? t.studyTrainingHidden : t.studyTraining}</span>
            </button>
          </div>
          {canEdit ? (
            <span className="text-[11px] text-gray-400 dark:text-gray-500 inline-flex items-center gap-1">
              {saving || dirty ? <Save size={12} /> : <Check size={12} />}{saving || dirty ? t.studySaving : t.studySaved}
            </span>
          ) : dirty ? (
            <button
              type="button"
              onClick={() => reinit(study.treeJson)}
              className="text-xs font-medium px-2 py-1 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60"
            >
              <Undo2 size={13} className="inline mr-1" />{t.studyResetLine}
            </button>
          ) : null}
        </div>
        <div className="flex items-stretch gap-2 mb-2 max-w-[520px] mx-auto">
          <CapturesCard
            label={study.meta?.players?.white || t.studyPlayer1}
            caps={boardState.captures.player1}
            active={boardState.currentPlayer === 'player1'}
          />
          <CapturesCard
            label={study.meta?.players?.black || t.studyPlayer2}
            caps={boardState.captures.player2}
            active={boardState.currentPlayer === 'player2'}
          />
        </div>
        <div className="w-full max-w-[520px] mx-auto aspect-square rounded-xl overflow-hidden bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
          <HexBoard
            state={subStepBase ?? boardState}
            selectedRingId={subStep && subStepBase ? subStep.jumps[subStep.step - 1].to : captureSteps.position ?? selectedRingId}
            highlightedCaptures={subStepBase ? [] : availableChains.length ? captureSteps.nextJumps : highlightedCaptures}
            capturePath={subStep && subStepBase ? subStep.jumps.slice(0, subStep.step) : captureSteps.path}
            validRemovableRings={subStepBase ? [] : validRemovableRings}
            onRingClick={subStepBase ? noop : handleRingClick}
            shapes={training ? undefined : currentNode.shapes}
            drawable={!training}
            onShapeDraw={handleDrawShape}
            onClearShapes={clearShapes}
            preview
            coordinates
            lastMove={currentNode.move}
            fadeLastMoveTrace={currentNode.children.length === 0}
          />
        </div>
        <div className="flex items-center justify-center gap-2 mt-3">
          <NavBtn onClick={() => navigateTo(rootRef.current)} disabled={currentNode === rootRef.current}><SkipBack size={17} /></NavBtn>
          <NavBtn onClick={() => currentNode.parent && navigateTo(currentNode.parent)} disabled={!currentNode.parent}><ChevronLeft size={18} /></NavBtn>
          {/* Forward navigation hidden in training — it would reveal the solution. */}
          <NavBtn onClick={() => !training && currentNode.children[0] && navigateTo(currentNode.children[0])} disabled={training || !currentNode.children[0]}><ChevronRight size={18} /></NavBtn>
          <NavBtn onClick={() => !training && navigateTo(findDeepestMainLine(rootRef.current))} disabled={training}><SkipForward size={17} /></NavBtn>
        </div>
        <div className={`${training ? 'hidden' : 'hidden sm:flex'} items-center justify-center gap-3 mt-2`}>
          <span className="text-[11px] text-gray-400 dark:text-gray-500">{t.studyDrawHint}</span>
          {anyShapes ? (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="text-[11px] px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
            >
              <Trash2 size={12} className="inline mr-1" />{t.studyClearAllShapes}
            </button>
          ) : null}
        </div>

        {/* Marble picker (placement phase) */}
        {boardState.phase === 'placement' && !boardState.winner && (
          <div className="max-w-[520px] mx-auto mt-3">
            <MarbleSelector
              reserve={boardState.reserve}
              selectedColor={selectedMarble}
              onSelect={setSelectedMarble}
              phase={boardState.phase}
              currentPlayer={boardState.currentPlayer}
              captures={boardState.captures[boardState.currentPlayer]}
              stateForCaptures={boardState}
            />
          </div>
        )}
      </div>

      {/* Notation panel + node comment */}
      <div className="lg:w-72 flex-shrink-0 flex flex-col gap-3">
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-2 max-h-[360px] overflow-y-auto">
          {training ? (
            <p className="text-xs text-gray-400 dark:text-gray-500 py-6 text-center flex items-center justify-center gap-1.5"><EyeOff size={14} />{t.studyTrainingHidden}</p>
          ) : (
            <StudyMoveTree root={rootRef.current} currentId={currentNode.id} onSelect={n => navigateWhole(n, navigateTo)} edit={canEdit ? treeEdit : undefined} boardSize={boardState.boardSize} />
          )}
        </div>
        {/* Play the current position out against someone (bots: coming soon) */}
        {user && !training && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPlayFrom(boardState)}
              disabled={boardState.phase === 'ringRemoval' || !!boardState.winner}
              title={t.studyPlayFromHereHint}
              className="flex-1 px-3 py-1.5 text-sm rounded-lg bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 hover:bg-green-200 dark:hover:bg-green-900/70 disabled:opacity-40"
            >
              <Swords size={15} className="inline mr-1.5" />{t.studyPlayFromHere}
            </button>
            <button
              type="button"
              disabled
              className="flex-1 px-3 py-1.5 text-sm rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
            >
              <Bot size={15} className="inline mr-1.5" />{t.studyPlayBot} · {t.comingSoon}
            </button>
          </div>
        )}
        <NotationButtons
          getZip={getZip}
          getZen={getZen}
          className="flex flex-wrap gap-2"
          buttonClassName="flex-1 px-3 py-1.5 text-sm rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600"
        />
        {training ? null : canEdit ? (
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-2">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              {currentNode.move ? (
                <div className="flex gap-0.5" title={t.studyMoveGlyph}>
                  {MOVE_GLYPHS.map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGlyph(g)}
                      className={`min-w-[26px] px-1 py-0.5 rounded text-xs font-bold border ${
                        currentNode.glyph === g ? 'text-white border-transparent' : 'border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700'
                      }`}
                      style={currentNode.glyph === g ? { background: GLYPH_COLOR[g] } : { color: GLYPH_COLOR[g] }}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              ) : <span />}
              <div className="flex text-[11px] font-medium rounded-md overflow-hidden border border-gray-200 dark:border-gray-600">
                <button type="button" onClick={() => setCommentMode('edit')}
                  className={`px-2 py-0.5 ${commentMode === 'edit' ? 'bg-indigo-500 text-white' : 'bg-gray-50 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>
                  <Pencil size={12} className="inline mr-1" />{t.studyTabEdit}
                </button>
                <button type="button" onClick={() => setCommentMode('read')}
                  className={`px-2 py-0.5 ${commentMode === 'read' ? 'bg-indigo-500 text-white' : 'bg-gray-50 dark:bg-gray-700 text-gray-600 dark:text-gray-300'}`}>
                  <Eye size={12} className="inline mr-1" />{t.studyTabRead}
                </button>
              </div>
            </div>
            {commentMode === 'edit' ? (
              <textarea
                value={currentNode.comment ?? ''}
                onChange={e => updateComment(e.target.value)}
                placeholder={t.studyCommentPlaceholder}
                className="w-full min-h-[90px] text-sm bg-transparent text-gray-800 dark:text-gray-100 resize-y outline-none placeholder:text-gray-400"
              />
            ) : currentNode.comment ? (
              <div className="prose prose-sm dark:prose-invert max-w-none">
                <ReactMarkdown>{currentNode.comment}</ReactMarkdown>
              </div>
            ) : (
              <p className="text-xs text-gray-400 dark:text-gray-500 py-2">{t.studyNoComment}</p>
            )}
          </div>
        ) : currentNode.comment ? (
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown>{currentNode.comment}</ReactMarkdown>
          </div>
        ) : null}
        <p className="text-[11px] text-gray-400 dark:text-gray-500 px-1">{canEdit ? t.studyEditHint : t.studyExploreHint}</p>
      </div>

      {deleteBranchNode && (
        <ConfirmModal
          message={t.studyDeleteVariantConfirm}
          confirmLabel={t.studyDelete}
          danger
          onClose={() => setDeleteBranchNode(null)}
          onConfirm={confirmDeleteBranch}
        />
      )}
      {truncateNode && (
        <ConfirmModal
          message={t.studyTruncateConfirm}
          confirmLabel={t.studyTruncateAfter}
          danger
          onClose={() => setTruncateNode(null)}
          onConfirm={confirmTruncate}
        />
      )}
      {playFrom && (
        <OnlineChallengeModal
          onClose={() => setPlayFrom(null)}
          initialStep="board"
          initialPreset="5+5"
          initialStartState={playFrom}
        />
      )}
      {confirmClearAll && (
        <ConfirmModal
          message={t.studyClearAllShapesConfirm}
          confirmLabel={t.studyClearAllShapes}
          danger
          onClose={() => setConfirmClearAll(false)}
          onConfirm={() => { clearAllShapes(); setConfirmClearAll(false); }}
        />
      )}
    </div>
  );
}
