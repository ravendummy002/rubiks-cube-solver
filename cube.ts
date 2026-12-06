// cube.ts — the 3x3x3 cubie model, written from scratch for this entry.
//
// A cube is kept as corner/edge permutation + orientation:
//   cp[8], co[8] — corners in the order URF UFL ULB UBR DFR DLF DBL DRB
//   ep[12], eo[12] — edges in the order UR UF UL UB DR DF DL DB FR FL BL BR
// A move is a number m = face*3 + power, face in U=0 R=1 F=2 D=3 L=4 B=5,
// power 0 = quarter clockwise, 1 = half turn, 2 = counter-clockwise quarter.
// The six quarter turns below are the task's own move definitions (the
// geometry of a face turn); everything else here is derived from them.

export const FACE_LETTERS = 'URFDLB';
export const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) {
  for (let p = 0; p < 3; p++) MOVE_NAMES.push(FACE_LETTERS[f] + ['', '2', "'"][p]);
}

// One quarter turn of each face, as "the piece that moves into slot i comes
// from slot table[i]" plus the orientation added at slot i.
export interface Turn { cp: number[]; co: number[]; ep: number[]; eo: number[] }
export const QUARTER: Turn[] = [
  // U: corners UBR->URF->UFL->ULB, edges UB->UR->UF->UL; no twists or flips.
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R: corners DFR->URF, URF->UBR, UBR->DRB, DRB->DFR with twists.
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F: corners UFL->URF, DLF->UFL, URF->DFR, DFR->DLF; flips UF, DF, FR, FL.
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D: corners DLF->DFR->DRB->DBL, edges DF->DR->DB->DL; no twists or flips.
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L: corners ULB->UFL, DBL->ULB, DLF->DBL, UFL->DLF with twists.
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B: corners UBR->ULB, DRB->UBR, DBL->DRB, ULB->DBL; flips UB, DB, BL, BR.
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet positions (face*9 + row-major index) of each cubie, in the order
// the corner/edge colour strings list their faces. Derived from the net:
// U is rows 0-8, R 9-17, F 18-26, D 27-35, L 36-44, B 45-53.
export const CORNER_FACELETS: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
export const EDGE_FACELETS: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLORS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLORS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export class Cube {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
  constructor() {
    this.cp = [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone(): Cube {
    const c = new Cube();
    c.cp = this.cp.slice(); c.co = this.co.slice();
    c.ep = this.ep.slice(); c.eo = this.eo.slice();
    return c;
  }
  // Apply one quarter turn of `face` (0..5) to this cube, in place.
  turnFace(face: number): void {
    const t = QUARTER[face];
    const cp = new Array<number>(8);
    const co = new Array<number>(8);
    for (let i = 0; i < 8; i++) { cp[i] = this.cp[t.cp[i]]; co[i] = (this.co[t.cp[i]] + t.co[i]) % 3; }
    const ep = new Array<number>(12);
    const eo = new Array<number>(12);
    for (let i = 0; i < 12; i++) { ep[i] = this.ep[t.ep[i]]; eo[i] = (this.eo[t.ep[i]] + t.eo[i]) % 2; }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
  }
  // Apply move number m (face*3 + power): a quarter turn repeated power+1 times.
  applyMove(m: number): void {
    const reps = (m % 3) + 1;
    for (let k = 0; k < reps; k++) this.turnFace((m / 3) | 0);
  }
  applyMoves(moves: number[]): void {
    for (const m of moves) this.applyMove(m);
  }
  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets(): string {
    const out = new Array<string>(54);
    for (let f = 0; f < 6; f++) out[9 * f + 4] = FACE_LETTERS[f];
    for (let i = 0; i < 8; i++) {
      const cols = CORNER_COLORS[this.cp[i]];
      for (let n = 0; n < 3; n++) out[CORNER_FACELETS[i][(n + this.co[i]) % 3]] = cols[n];
    }
    for (let i = 0; i < 12; i++) {
      const cols = EDGE_COLORS[this.ep[i]];
      for (let n = 0; n < 2; n++) out[EDGE_FACELETS[i][(n + this.eo[i]) % 2]] = cols[n];
    }
    return out.join('');
  }
}

// Parse a 54-letter facelet string (Kociemba order U R F D L B) into a cube,
// or null when the string names no reachable cube.
export function cubeFromFacelets(s: string): Cube | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let f = 0; f < 6; f++) if (s[9 * f + 4] !== FACE_LETTERS[f]) return null;
  const c = new Cube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    // Orientation: which of the three facelets carries the U or D colour.
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELETS[i][ori]] !== 'U' && s[CORNER_FACELETS[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[CORNER_FACELETS[i][ori]];
    const b = s[CORNER_FACELETS[i][(ori + 1) % 3]];
    const d = s[CORNER_FACELETS[i][(ori + 2) % 3]];
    const j = CORNER_COLORS.findIndex((cc) => cc[0] === a && cc[1] === b && cc[2] === d);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELETS[i][0]];
    const b = s[EDGE_FACELETS[i][1]];
    let j = EDGE_COLORS.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLORS.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (c.toFacelets() !== s) return null;
  return c;
}

// Parse a move string ("U R2 F' ...") into move numbers, or null on a bad token.
export function parseMoves(text: string): number[] | null {
  const out: number[] = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACE_LETTERS.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

export function movesToString(moves: number[]): string {
  return moves.map((m) => MOVE_NAMES[m]).join(' ');
}
