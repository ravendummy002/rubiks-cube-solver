// main.ts — answer every cube in the input set in one run.
//
// Reads <input>/<id>/cube.txt for each instance id, solves it with the
// two-phase search in search.ts, verifies the solution by replaying it on
// the scrambled cube, and writes <output>/<id>/solution.txt.
//
// Determinism: the search is budgeted by fixed node counts only — no clock
// reads, no randomness — so two runs on the same input write identical bytes.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cubeFromFacelets, movesToString } from './cube.ts';
import { buildTables } from './tables.ts';
import { NodeBudget, solveCube, solveCheap } from './search.ts';

const IN = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fixed work budgets (node counts, not wall time).
const GLOBAL_NODES = 40_000_000;
const PER_D1_NODES = 500_000;
const CHEAP_NODES = 400_000;

const tables = buildTables();
const budget = new NodeBudget(GLOBAL_NODES);

const ids = readdirSync(IN).sort();
const solved = new Map<string, number[]>();

function verifyAndKeep(id: string, text: string, moves: number[] | null): void {
  if (moves === null) return;
  const cube = cubeFromFacelets(text);
  if (cube === null) return;
  const check = cube.clone();
  check.applyMoves(moves);
  if (check.isSolved()) solved.set(id, moves);
}

// First pass: each cube gets an even share of the nodes still unspent.
for (let i = 0; i < ids.length; i++) {
  const id = ids[i];
  const text = readFileSync(join(IN, id, 'cube.txt'), 'utf8').trim();
  const cube = cubeFromFacelets(text);
  if (cube === null) continue;
  const remaining = Math.max(0, GLOBAL_NODES - budget.used);
  const allowance = Math.max(200_000, Math.floor(remaining / (ids.length - i)));
  let moves: number[] | null = null;
  try {
    moves = solveCube(cube, tables, budget, allowance, PER_D1_NODES);
  } catch {
    moves = null;
  }
  verifyAndKeep(id, text, moves);
}

// Second pass: anything still unsolved gets a cheap wide search with
// whatever nodes are left, so no instance goes unanswered for lack of try.
for (const id of ids) {
  if (solved.has(id)) continue;
  if (budget.used >= GLOBAL_NODES) break;
  const text = readFileSync(join(IN, id, 'cube.txt'), 'utf8').trim();
  const cube = cubeFromFacelets(text);
  if (cube === null) continue;
  let moves: number[] | null = null;
  try {
    moves = solveCheap(cube, tables, budget, CHEAP_NODES);
  } catch {
    moves = null;
  }
  verifyAndKeep(id, text, moves);
}

for (const id of ids) {
  mkdirSync(join(OUT, id), { recursive: true });
  const moves = solved.get(id);
  writeFileSync(join(OUT, id, 'solution.txt'), moves === undefined ? '\n' : movesToString(moves) + '\n');
}
