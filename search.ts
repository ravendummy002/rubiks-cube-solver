// search.ts — a from-scratch two-phase solver (Kociemba's structure, my own
// implementation). Phase 1 drives (twist, flip, slice) to zero with IDA*
// over all 18 moves; phase 2 finishes (corner perm, UD-edge perm,
// slice-edge perm) with the 10 moves of the phase-2 subgroup. All budgets
// are fixed node counts, so the same input always yields the same output —
// never the wall clock.
//
// Move-order rule (keeps the search complete while killing duplicates):
// never turn the same face twice in a row, and of an opposite pair only
// ever go low face -> high face (U->D, R->L, F->B), never the reverse.

import { Cube, movesToString, MOVE_NAMES } from './cube.ts';
import type { Tables } from './tables.ts';
import {
  P2_MOVES, encodeTwist, encodeFlip, encodeSlice, encodePerm, encodeSlicePerm,
  applyMoveToArrays,
} from './tables.ts';

export const BUDGET_GLOBAL = { kind: 'global' };
export const BUDGET_CUBE = { kind: 'cube' };
export const BUDGET_D1 = { kind: 'd1' };

export class NodeBudget {
  used = 0;
  cubeCap = Infinity;
  d1Cap = Infinity;
  globalLimit: number;
  constructor(globalLimit: number) { this.globalLimit = globalLimit; }
  tick(): void {
    this.used++;
    if (this.used >= this.globalLimit) throw BUDGET_GLOBAL;
    if (this.used >= this.cubeCap) throw BUDGET_CUBE;
    if (this.used >= this.d1Cap) throw BUDGET_D1;
  }
}

// Faces U=0 R=1 F=2 D=3 L=4 B=5; opposite pairs (0,3) (1,4) (2,5).
function opposite(face: number): number {
  return face < 3 ? face + 3 : face - 3;
}
function faceBlocked(face: number, prevFace: number): boolean {
  if (prevFace < 0) return false;
  if (face === prevFace) return true;
  return opposite(face) === prevFace && face < prevFace;
}
function inverseMove(m: number): number {
  const face = (m / 3) | 0;
  const power = m % 3;
  return face * 3 + (power === 1 ? 1 : 2 - power);
}

interface Phase1Goal {
  moves: number[];
  cp: number; // corner-permutation coordinate at the goal state
  ep: number; // UD-edge permutation coordinate at the goal state
  sp: number; // slice-edge permutation coordinate at the goal state
}

// Enumerates phase-1 goal states reachable in exactly d1 moves, in a fixed
// deterministic order, resuming after each yield.
export function* phase1Goals(
  tables: Tables, t0: number, f0: number, s0: number,
  cp0: number[], ep0: number[], d1: number, budget: NodeBudget,
): Generator<Phase1Goal> {
  const moves: number[] = [];
  const cp = cp0.slice();
  const ep = ep0.slice();
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let twist = t0;
  let flip = f0;
  let slice = s0;

  function* dfs(depth: number, prevFace: number): Generator<Phase1Goal> {
    budget.tick();
    if (depth === d1) {
      if (twist === 0 && flip === 0 && slice === 0) {
        yield {
          moves: moves.slice(),
          cp: encodePerm(cp, 8),
          ep: encodePerm(ep.slice(0, 8), 8),
          sp: encodeSlicePerm(ep),
        };
      }
      return;
    }
    // Phase-1 heuristic: the best of the two pair tables (twist+slice and
    // flip+slice) — each alone is a lower bound on the moves still needed.
    const h = Math.max(
      tables.twistSlicePrune[twist * 495 + slice],
      tables.flipSlicePrune[flip * 495 + slice],
    );
    if (h > d1 - depth) return;
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (faceBlocked(face, prevFace)) continue;
      const nt = tables.twistMove[twist * 18 + m];
      const nf = tables.flipMove[flip * 18 + m];
      const ns = tables.sliceMove[slice * 18 + m];
      const ot = twist; const of = flip; const os = slice;
      twist = nt; flip = nf; slice = ns;
      applyMoveToArrays(cp, co, ep, eo, m);
      moves.push(m);
      yield* dfs(depth + 1, face);
      moves.pop();
      applyMoveToArrays(cp, co, ep, eo, inverseMove(m));
      twist = ot; flip = of; slice = os;
    }
  }
  yield* dfs(0, -1);
}

// Phase-2 IDA*: solve (cp, ep, sp) within `limit` moves, or null. All three
// coordinates must reach zero: corner perm and UD-edge perm alone do not
// determine the cube inside the phase-2 subgroup (the slice edges can still
// be permuted), so the slice-edge permutation is tracked as well.
// Iterative deepening from the heuristic lower bound: this returns the
// shortest phase-2 solution up to the limit, and keeps large-limit searches
// from wandering a deep tree before finding anything.
export function phase2Search(
  tables: Tables, cp0: number, ep0: number, sp0: number, limit: number, budget: NodeBudget,
): number[] | null {
  const h0 = phase2Heuristic(tables, cp0, ep0, sp0);
  for (let lim = h0; lim <= limit; lim++) {
    const moves: number[] = [];
    if (dfsPhase2(tables, cp0, ep0, sp0, 0, -1, lim, moves, budget)) return moves;
  }
  return null;
}

function phase2Heuristic(tables: Tables, cp: number, ep: number, sp: number): number {
  return Math.max(
    tables.cpPrune[cp],
    tables.epPrune[ep],
    tables.slicePermPrune[sp],
    tables.cpSpPrune[cp * 24 + sp],
    tables.epSpPrune[ep * 24 + sp],
  );
}

function dfsPhase2(
  tables: Tables, cp: number, ep: number, sp: number, depth: number,
  prevFace: number, limit: number, moves: number[], budget: NodeBudget,
): boolean {
  budget.tick();
  if (cp === 0 && ep === 0 && sp === 0) return true;
  if (depth === limit) return false;
  if (phase2Heuristic(tables, cp, ep, sp) > limit - depth) return false;
  for (const m of P2_MOVES) {
    const face = (m / 3) | 0;
    if (faceBlocked(face, prevFace)) continue;
    moves.push(m);
    if (dfsPhase2(tables, tables.cpMove[cp * 18 + m], tables.epMove[ep * 18 + m], tables.slicePermMove[sp * 18 + m], depth + 1, face, limit, moves, budget)) return true;
    moves.pop();
  }
  return false;
}

// Find a solution of total length at most L (phase 1 depth d1, phase 2 the
// rest), or null when the budgets run out before one is found. A null here
// is never proof of "no solution of length L" — the per-d1 caps cut the
// search short on purpose.
export function searchTotal(
  tables: Tables, cube: Cube, total: number, budget: NodeBudget, perD1: number,
): number[] | null {
  const t0 = encodeTwist(cube.co);
  const f0 = encodeFlip(cube.eo);
  const s0 = encodeSlice(cube.ep);
  const maxD1 = Math.min(12, total);
  // Ascending d1: small phase-1 depths are pruned at the root when they
  // cannot work (cheap), and the phase-1 goals found early leave phase 2
  // the largest remaining limit, where its attempts succeed most often.
  for (let d1 = 0; d1 <= maxD1; d1++) {
    const d2 = total - d1;
    budget.d1Cap = budget.used + perD1;
    try {
      for (const goal of phase1Goals(tables, t0, f0, s0, cube.cp, cube.ep, d1, budget)) {
        const p2 = phase2Search(tables, goal.cp, goal.ep, goal.sp, d2, budget);
        if (p2 !== null) {
          budget.d1Cap = Infinity;
          return goal.moves.concat(p2);
        }
      }
    } catch (e) {
      if (e === BUDGET_D1) {
        // This d1 slice spent its allowance; try the next depth split.
        continue;
      }
      budget.d1Cap = Infinity;
      throw e;
    }
    budget.d1Cap = Infinity;
  }
  return null;
}

// Solve one cube. First find any solution of length <= 22, then keep
// shortening it while the cube's node allowance lasts.
export function solveCube(
  cube: Cube, tables: Tables, budget: NodeBudget, cubeAllowance: number, perD1: number,
): number[] | null {
  budget.cubeCap = budget.used + cubeAllowance;
  budget.d1Cap = Infinity;
  let best: number[] | null = null;
  try {
    best = searchTotal(tables, cube, 22, budget, perD1);
    if (best === null) best = searchTotal(tables, cube, 24, budget, perD1);
    if (best === null) best = searchTotal(tables, cube, 28, budget, perD1);
  } catch (e) {
    if (e !== BUDGET_CUBE && e !== BUDGET_GLOBAL) throw e;
  }
  if (best === null) return null;
  // Shorten while the cube's allowance lasts; par is 14-16, so a solution
  // of 14 already scores full points on most cubes.
  while (best.length > 14) {
    let cand: number[] | null = null;
    try {
      cand = searchTotal(tables, cube, best.length - 1, budget, perD1);
    } catch (e) {
      if (e === BUDGET_CUBE || e === BUDGET_GLOBAL) break;
      throw e;
    }
    if (cand === null) break;
    best = cand;
  }
  return best;
}

// A cheap guaranteed solve for a cube the main budget could not reach:
// phase 1 to depth 12, phase 2 with a wide limit, tiny node cap.
export function solveCheap(
  cube: Cube, tables: Tables, budget: NodeBudget, allowance: number,
): number[] | null {
  const saveCap = budget.cubeCap;
  budget.cubeCap = budget.used + allowance;
  budget.d1Cap = Infinity;
  try {
    const found = searchTotal(tables, cube, 30, budget, allowance);
    budget.cubeCap = saveCap;
    return found;
  } catch (e) {
    budget.cubeCap = saveCap;
    if (e === BUDGET_CUBE || e === BUDGET_GLOBAL) return null;
    throw e;
  }
}

export function solutionString(moves: number[]): string {
  return movesToString(moves);
}
export { MOVE_NAMES };
