import { CaptureMove } from '../../game/types';
import { BotMove } from '../apply';
import { EMPTY, colorOf } from './board';
import { COLOR_NAMES, FastState } from './state';
import { CaptureSeq } from './rules';
import { KIND_CAPTURE, captureIndexOf, fieldA, fieldB, kindOf, removedOf } from './moves';

/** `before` is the position in which the packed move was generated. */
export function toBotMove(before: FastState, move: number, captures: CaptureSeq[]): BotMove {
  const id = (cell: number) => before.geo.ids[cell];
  if (kindOf(move) === KIND_CAPTURE) {
    const cells = before.cells.slice();
    const chain: CaptureMove[] = captures[captureIndexOf(move)].map(jump => {
      const marbleColor = COLOR_NAMES[colorOf(cells[jump.from])];
      const capturedColor = COLOR_NAMES[colorOf(cells[jump.over])];
      const mover = cells[jump.from];
      cells[jump.from] = EMPTY;
      cells[jump.over] = EMPTY;
      cells[jump.to] = mover;
      return { from: id(jump.from), to: id(jump.to), captured: id(jump.over), marbleColor, capturedColor };
    });
    return { type: 'capture', chain };
  }
  const removed = removedOf(move);
  return {
    type: 'placement',
    ringId: id(fieldA(move)),
    color: COLOR_NAMES[fieldB(move)],
    removedRingId: removed >= 0 ? id(removed) : null,
  };
}
