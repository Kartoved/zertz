import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { createInitialState } from '../../game/GameEngine';
import { en } from '../../locales/en';
import MarbleSelector from './MarbleSelector';

vi.mock('../../store/gameStore', () => ({ useGameStore: () => ({}) }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ t: en }) }));

it.each(['placement', 'capture', 'ringRemoval', 'gameOver'] as const)(
  'shows the displayed position’s reserve without buttons in read-only %s',
  phase => {
    const state = createInitialState();
    state.phase = phase;
    state.reserve.white = 3;
    const html = renderToStaticMarkup(createElement(MarbleSelector, { state, readOnly: phase === 'placement' }));
    expect(html).toContain(en.reserveTitle);
    expect(html).toContain(en.marbleWhite + ': </span>3');
    expect(html).not.toContain('<button');
  },
);

it('keeps empty reserve counts separate from selectable captures', () => {
  const state = createInitialState();
  state.reserve = { white: 0, gray: 0, black: 0 };
  state.captures[state.currentPlayer].white = 2;
  const html = renderToStaticMarkup(createElement(MarbleSelector, { state, compact: true }));
  expect(html).toContain(en.marbleWhite + ': </span>0');
  expect(html).toContain(en.marbleFromCaptures);
  expect(html).toContain(`aria-label="${en.marbleWhite}: 2"`);
});

it('keeps all three counts in the match panel without duplicating the board prompt', () => {
  const state = createInitialState();
  for (const readOnly of [true, false]) {
    const html = renderToStaticMarkup(createElement(MarbleSelector, { state, compact: true, panel: true, readOnly }));
    expect(html).not.toContain(en.chooseMarble);
    expect(html).toContain(en.marbleWhite + ': </span>6');
    expect(html).toContain(en.marbleGray + ': </span>8');
    expect(html).toContain(en.marbleBlack + ': </span>10');
    expect(html.includes('<button')).toBe(!readOnly);
  }
});
