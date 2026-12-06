// tables.ts — two-phase coordinates, their move tables, and pruning tables.
//
// Coordinates (all derived from the cubie model in cube.ts):
//   twist  0..2186  corner orientation, base-3 over the first 7 corners
//   flip   0..2047  edge orientation, bits over the first 11 edges
//   slice  0..494   which 4 of the 12 edge slots hold UD-slice edges
//   cperm  0..40319 corner permutation, Lehmer code
//   eperm  0..40319 permutation of the 8 non-slice edges, Lehmer code
// Phase 1 works on (twist, flip, slice); phase 2 on (cperm, eperm) with the
// 10 moves that keep the cube inside the phase-2 subgroup.
// Every table here is generated at runtime from the cubie model by breadth
// first search from the solved state — nothing is copied in.

import { QUARTER } from './cube.ts';

export const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2

// ---- small combinatorics -------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
export function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

// ---- coordinate encode / decode ------------------------------------------
export function encodeTwist(co: number[]): number {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
export function decodeTwist(t: number, co: number[]): void {
  let sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
export function encodeFlip(eo: number[]): number {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
export function decodeFlip(f: number, eo: number[]): void {
  let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = f % 2; sum += eo[i]; f = (f / 2) | 0; }
  eo[11] = sum % 2;
}
// Slice rank: positions p (increasing) holding a slice edge contribute C(p, r)
// for r = 1..4, the r-th chosen slot. The rank is flipped (494 - rank) so
// the solved cube — slice edges in slots 8..11 — has coordinate 0.
const SLICE_MAX = 494;
export function encodeSlice(ep: number[]): number {
  let idx = 0;
  let r = 0;
  for (let p = 0; p < 12; p++) {
    if (ep[p] >= 8) { r++; idx += binom(p, r); }
  }
  return SLICE_MAX - idx;
}
export function decodeSlice(idx: number, slots: number[]): void {
  // slots[] receives the 4 chosen positions, increasing.
  let rest = SLICE_MAX - idx;
  let k = 0;
  for (let r = 4; r >= 1; r--) {
    let p = r - 1;
    while (binom(p + 1, r) <= rest) p++;
    slots[k++] = p;
    rest -= binom(p, r);
  }
  slots.sort((a, b) => a - b);
}
export function encodePerm(p: number[], n: number): number {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
export function decodePerm(idx: number, n: number, p: number[]): void {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  let rest = idx;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (rest / f) | 0;
    rest -= q * f;
    p[i] = avail[q];
    avail.splice(q, 1);
  }
}

// Slice-edge permutation: the order of the four slice edges (pieces 8..11)
// in slots 8..11, as a Lehmer code over 0..3, 0 = solved order.
export function encodeSlicePerm(ep: number[]): number {
  const p = [ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8];
  return encodePerm(p, 4);
}
export function decodeSlicePerm(idx: number, p: number[]): void {
  decodePerm(idx, 4, p);
  for (let i = 0; i < 4; i++) p[i] += 8;
}

// ---- raw array move application (scratch arrays, no allocation) ----------
const sCp = new Array<number>(8);
const sCo = new Array<number>(8);
const sEp = new Array<number>(12);
const sEo = new Array<number>(12);
function applyQuarterToArrays(cp: number[], co: number[], ep: number[], eo: number[], face: number): void {
  const t = QUARTER[face];
  for (let i = 0; i < 8; i++) { sCp[i] = cp[t.cp[i]]; sCo[i] = (co[t.cp[i]] + t.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { sEp[i] = ep[t.ep[i]]; sEo[i] = (eo[t.ep[i]] + t.eo[i]) % 2; }
  for (let i = 0; i < 8; i++) { cp[i] = sCp[i]; co[i] = sCo[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = sEp[i]; eo[i] = sEo[i]; }
}
export function applyMoveToArrays(cp: number[], co: number[], ep: number[], eo: number[], m: number): void {
  const reps = (m % 3) + 1;
  const face = (m / 3) | 0;
  for (let k = 0; k < reps; k++) applyQuarterToArrays(cp, co, ep, eo, face);
}

// ---- tables ---------------------------------------------------------------
export interface Tables {
  twistMove: Uint16Array; // [2187*18]
  flipMove: Uint16Array;  // [2048*18]
  sliceMove: Uint16Array; // [495*18]
  cpMove: Uint16Array;    // [40320*18], phase-2 moves only
  epMove: Uint16Array;    // [40320*18], phase-2 moves only
  slicePermMove: Uint16Array; // [24*18], phase-2 moves only
  twistPrune: Uint8Array; // [2187]
  flipSlicePrune: Uint8Array; // [2048*495]
  twistSlicePrune: Uint8Array; // [2187*495]
  cpPrune: Uint8Array;    // [40320]
  epPrune: Uint8Array;    // [40320]
  slicePermPrune: Uint8Array; // [24]
  cpSpPrune: Uint8Array;  // [40320*24] corner perm x slice perm
  epSpPrune: Uint8Array;  // [40320*24] UD-edge perm x slice perm
}

function bfsPrune(size: number, moveTable: Uint16Array, moves: number[]): Uint8Array {
  const prune = new Uint8Array(size);
  prune.fill(255);
  prune[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const cur = queue[head++];
      const base = cur * 18;
      for (let k = 0; k < moves.length; k++) {
        const nxt = moveTable[base + moves[k]];
        if (prune[nxt] === 255) {
          prune[nxt] = depth;
          queue[tail++] = nxt;
        }
      }
    }
  }
  return prune;
}

function bfsPruneFlipSlice(flipMove: Uint16Array, sliceMove: Uint16Array): Uint8Array {
  const size = 2048 * 495;
  const prune = new Uint8Array(size);
  prune.fill(255);
  prune[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const cur = queue[head++];
      const f = (cur / 495) | 0;
      const s = cur - f * 495;
      const fb = f * 18;
      const sb = s * 18;
      for (let m = 0; m < 18; m++) {
        const ni = flipMove[fb + m] * 495 + sliceMove[sb + m];
        if (prune[ni] === 255) {
          prune[ni] = depth;
          queue[tail++] = ni;
        }
      }
    }
  }
  return prune;
}

function bfsPruneTwistSlice(twistMove: Uint16Array, sliceMove: Uint16Array): Uint8Array {
  const size = 2187 * 495;
  const prune = new Uint8Array(size);
  prune.fill(255);
  prune[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const cur = queue[head++];
      const t = (cur / 495) | 0;
      const s = cur - t * 495;
      const tb = t * 18;
      const sb = s * 18;
      for (let m = 0; m < 18; m++) {
        const ni = twistMove[tb + m] * 495 + sliceMove[sb + m];
        if (prune[ni] === 255) {
          prune[ni] = depth;
          queue[tail++] = ni;
        }
      }
    }
  }
  return prune;
}

// Pruning table over a pair of coordinates (a, b): BFS from (0, 0) using
// the two move tables. Captures how the coordinates interact, so it is a
// strictly stronger lower bound than the max of the two single tables.
function bfsPrunePair(moveA: Uint16Array, sizeA: number, moveB: Uint16Array, sizeB: number, moves: number[]): Uint8Array {
  const size = sizeA * sizeB;
  const prune = new Uint8Array(size);
  prune.fill(255);
  prune[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 1;
  queue[0] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const cur = queue[head++];
      const a = (cur / sizeB) | 0;
      const b = cur - a * sizeB;
      const ab = a * 18;
      const bb = b * 18;
      for (let k = 0; k < moves.length; k++) {
        const m = moves[k];
        const ni = moveA[ab + m] * sizeB + moveB[bb + m];
        if (prune[ni] === 255) {
          prune[ni] = depth;
          queue[tail++] = ni;
        }
      }
    }
  }
  return prune;
}

export function buildTables(): Tables {
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cpMove = new Uint16Array(40320 * 18);
  const epMove = new Uint16Array(40320 * 18);
  const slicePermMove = new Uint16Array(24 * 18);

  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  const slots = new Array<number>(4);

  // Twist move table: decode, apply, encode.
  for (let t = 0; t < 2187; t++) {
    decodeTwist(t, co);
    for (let i = 0; i < 8; i++) cp[i] = i;
    for (let m = 0; m < 18; m++) {
      const co2 = co.slice();
      const cp2 = cp.slice();
      const ep2 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      const eo2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      applyMoveToArrays(cp2, co2, ep2, eo2, m);
      twistMove[t * 18 + m] = encodeTwist(co2);
    }
  }
  // Flip move table.
  for (let f = 0; f < 2048; f++) {
    decodeFlip(f, eo);
    for (let m = 0; m < 18; m++) {
      const eo2 = eo.slice();
      const cp2 = [0, 1, 2, 3, 4, 5, 6, 7];
      const co2 = [0, 0, 0, 0, 0, 0, 0, 0];
      const ep2 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      applyMoveToArrays(cp2, co2, ep2, eo2, m);
      flipMove[f * 18 + m] = encodeFlip(eo2);
    }
  }
  // Slice move table: canonical cube with slice edges at the chosen slots.
  for (let s = 0; s < 495; s++) {
    decodeSlice(s, slots);
    const chosen = new Set(slots);
    let slicePiece = 8;
    let udPiece = 0;
    for (let p = 0; p < 12; p++) ep[p] = chosen.has(p) ? slicePiece++ : udPiece++;
    for (let m = 0; m < 18; m++) {
      const ep2 = ep.slice();
      const cp2 = [0, 1, 2, 3, 4, 5, 6, 7];
      const co2 = [0, 0, 0, 0, 0, 0, 0, 0];
      const eo2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      applyMoveToArrays(cp2, co2, ep2, eo2, m);
      sliceMove[s * 18 + m] = encodeSlice(ep2);
    }
  }
  // Corner-permutation move table (phase-2 moves only).
  for (let c = 0; c < 40320; c++) {
    decodePerm(c, 8, cp);
    for (const m of P2_MOVES) {
      const cp2 = cp.slice();
      const co2 = [0, 0, 0, 0, 0, 0, 0, 0];
      const ep2 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      const eo2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      applyMoveToArrays(cp2, co2, ep2, eo2, m);
      cpMove[c * 18 + m] = encodePerm(cp2, 8);
    }
  }
  // UD-edge permutation move table (phase-2 moves only; slice edges stay put).
  const ep8 = new Array<number>(8);
  for (let e = 0; e < 40320; e++) {
    decodePerm(e, 8, ep8);
    for (let i = 0; i < 8; i++) ep[i] = ep8[i];
    for (let i = 8; i < 12; i++) ep[i] = i;
    for (const m of P2_MOVES) {
      const ep2 = ep.slice();
      const cp2 = [0, 1, 2, 3, 4, 5, 6, 7];
      const co2 = [0, 0, 0, 0, 0, 0, 0, 0];
      const eo2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      applyMoveToArrays(cp2, co2, ep2, eo2, m);
      epMove[e * 18 + m] = encodePerm(ep2.slice(0, 8), 8);
    }
  }

  // Slice-edge permutation move table (phase-2 moves only).
  const sp4 = new Array<number>(4);
  for (let s = 0; s < 24; s++) {
    decodeSlicePerm(s, sp4);
    for (let i = 0; i < 8; i++) ep[i] = i;
    for (let i = 0; i < 4; i++) ep[8 + i] = sp4[i];
    for (const m of P2_MOVES) {
      const ep2 = ep.slice();
      const cp2 = [0, 1, 2, 3, 4, 5, 6, 7];
      const co2 = [0, 0, 0, 0, 0, 0, 0, 0];
      const eo2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      applyMoveToArrays(cp2, co2, ep2, eo2, m);
      slicePermMove[s * 18 + m] = encodeSlicePerm(ep2);
    }
  }

  const allMoves = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const twistPrune = bfsPrune(2187, twistMove, allMoves);
  const flipSlicePrune = bfsPruneFlipSlice(flipMove, sliceMove);
  const twistSlicePrune = bfsPruneTwistSlice(twistMove, sliceMove);
  const cpPrune = bfsPrune(40320, cpMove, P2_MOVES);
  const epPrune = bfsPrune(40320, epMove, P2_MOVES);
  const slicePermPrune = bfsPrune(24, slicePermMove, P2_MOVES);
  const cpSpPrune = bfsPrunePair(cpMove, 40320, slicePermMove, 24, P2_MOVES);
  const epSpPrune = bfsPrunePair(epMove, 40320, slicePermMove, 24, P2_MOVES);

  return { twistMove, flipMove, sliceMove, cpMove, epMove, slicePermMove, twistPrune, flipSlicePrune, twistSlicePrune, cpPrune, epPrune, slicePermPrune, cpSpPrune, epSpPrune };
}
