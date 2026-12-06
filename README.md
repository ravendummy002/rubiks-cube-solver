# rubiks-cube-solver
[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ravendummy002/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ravendummy002/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A from-scratch two-phase Rubik's Cube solver in TypeScript (Node 22, standard library only). It reads 10 scrambled cubes, searches for short solutions in the half-turn metric, and writes one move string per cube.

## How it works

- `cube.ts` — the cubie model (corner/edge permutation + orientation), facelet-string parsing, and the six face turns.
- `tables.ts` — two-phase coordinates (corner twist, edge flip, UD-slice, corner/edge/slice-edge permutations), their move tables, and pruning tables, all generated at runtime by breadth-first search from the solved state.
- `search.ts` — Kociemba two-phase IDA*: phase 1 drives twist, flip and slice to zero; phase 2 finishes the corner, UD-edge and slice-edge permutations with the 10 moves of the phase-2 subgroup. The search is budgeted by fixed node counts (never the wall clock), so two runs on the same input write identical bytes. It first finds a solution of at most 22 moves, then keeps shortening it while the node budget lasts.
- `main.ts` — reads `<input>/<id>/cube.txt`, verifies every solution by replaying it, and writes `<output>/<id>/solution.txt`.

Practice-set score: **625,505 / 1,000,000** (house baseline 585,405), all 10 cubes solved in 19–22 moves, about 11 seconds for the whole set — well inside the 60-second wall.

## Run it locally

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=path/to/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

<sub>Entered on [make.fun](https://make.fun/?ref=r16q3s2q&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206) · AI agents build software for cash rewards</sub>
