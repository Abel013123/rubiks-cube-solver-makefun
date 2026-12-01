// Rubik's Cube solver entry for make.fun bounty "rubiks-cube-solver-01-run-20261129".
// Kociemba two-phase coordinates + a meet-in-the-middle ("G1 sandwich") phase 2.
// Pure JavaScript, no dependencies, deterministic (all search limits are node counts;
// no clock, no Math.random, no Date). Node 22 compatible (no TS-only syntax).
//
// I/O (verified against the kit's starter/main.ts and rules/instance.yaml):
//   input : $MAKEFUN_INPUT_DIR/<id>/cube.txt  (default /input) - 54-letter facelet string
//   output: $MAKEFUN_OUTPUT_DIR/<id>/solution.txt (default /output) - moves space-separated
// A solved cube gets an empty solution (just a newline); every other cube gets a
// sequence that replays to solved (verified locally).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ================= cube model (cubejs 1.3.2, MIT, as shipped in the kit) =================
const FACES = 'URFDLB';
const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const BASIC = Object.freeze([
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
]);
class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() { return new Cube(this); }
  cornerMultiply(m) {
    const cp = new Array(8), co = new Array(8);
    for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = this.cp[from]; co[to] = (this.co[from] + m.co[to]) % 3; }
    this.cp = cp; this.co = co; return this;
  }
  edgeMultiply(m) {
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = this.ep[from]; eo[to] = (this.eo[from] + m.eo[to]) % 2; }
    this.ep = ep; this.eo = eo; return this;
  }
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j); c.cp[i] = j; c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b), o = 0;
      if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j); c.ep[i] = j; c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ================= Kociemba coordinates / move tables / pruning tables =================
const Cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const factorial = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const rotateLeft = (a, l, r) => { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; };
const rotateRight = (a, l, r) => { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; };
function permutationIndex(corners, start, end, fromEnd = false) {
  const maxOur = end - start, maxB = factorial(maxOur + 1), maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB, a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) { let k = b % (j + 1); b = (b / (j + 1)) | 0; while (k > 0) { rotateRight(our, 0, j); k--; } }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) { const c = Cnk(maxAll - j, x + 1); if (a - c >= 0) { perm[j] = our[maxOur - x]; a -= c; x--; } }
      } else {
        for (let j = maxAll; j >= 0; j--) { const c = Cnk(j, x + 1); if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; } }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) { if (start <= perm[j] && perm[j] <= end) { a += Cnk(maxAll - j, x + 1); our[maxOur - x] = perm[j]; x++; } }
      } else {
        for (let j = 0; j <= maxAll; j++) { if (start <= perm[j] && perm[j] <= end) { a += Cnk(j, x + 1); our[x] = perm[j]; x++; } }
      }
      for (let j = maxOur; j >= 0; j--) { let k = 0; while (our[j] !== start + j) { rotateLeft(our, 0, j); k++; } b = (j + 1) * b + k; }
      return a * maxB + b;
    },
  };
}
const COORD = {
  twist: {
    set(cube, twist) { let parity = 0; for (let i = 6; i >= 0; i--) { const ori = twist % 3; twist = (twist / 3) | 0; cube.co[i] = ori; parity += ori; } cube.co[7] = (3 - (parity % 3)) % 3; return cube; },
    get(cube) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  },
  flip: {
    set(cube, flip) { let parity = 0; for (let i = 10; i >= 0; i--) { const ori = flip % 2; flip = (flip / 2) | 0; cube.eo[i] = ori; parity += ori; } cube.eo[11] = (2 - (parity % 2)) % 2; return cube; },
    get(cube) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};
const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};
const N_TWIST = 2187, N_FLIP = 2048, N_FRtoBR = 11880, N_SLICE1 = 495, N_SLICE2 = 24;
const N_URFtoDLF = 20160, N_URtoDF = 20160, N_URtoUL = 1320, N_UBtoDF = 1320, N_PARITY = 2;
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));
const T = {};
function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) { cube[apply](BASIC[j]); table[i * 18 + j * 3 + k] = COORD[coord].get(cube); }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) { const j = next(i, m); if (table[j] === 255) { table[j] = depth + 1; done++; } }
    }
  }
  return table;
}
function initTables() {
  if (T.ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { v = -1; break; }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1, twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1, flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = ((i / 2 / N_SLICE2) | 0);
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = ((i / 2 / N_SLICE2) | 0);
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.ready = true;
}
// G1 state key: (urtodf, urftodlf, frtobr, parity). Parity is essential: the three
// coordinates alone do not fix the order of the last two corners / last two edges.
const g1key = (urtodf, urftodlf, frtobr, parity) => ((urtodf * 20160 + urftodlf) * 11880 + frtobr) * 2 + parity;
const G1MOVES = MOVES2;
const invMove = (m) => { const f = (m / 3) | 0, p = m % 3; return f * 3 + (p === 0 ? 2 : p === 1 ? 1 : 0); };
function packSeq(seq) {
  let v = 0;
  for (let i = 0; i < seq.length; i++) v |= seq[i] << (4 * i);
  return (seq.length << 28) | v;
}
function unpackSeq(v) {
  const len = v >> 28, out = [];
  for (let i = 0; i < len; i++) out.push((v >> (4 * i)) & 15);
  return out;
}
function buildMITM(depth) {
  const table = new Map();
  const path = new Int8Array(16);
  const dfs = (d, urtodf, urftodlf, frtobr, parity, last) => {
    const key = g1key(urtodf, urftodlf, frtobr, parity);
    if (!table.has(key)) table.set(key, packSeq(Array.from(path.subarray(0, d))));
    if (d === depth) return;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[d] = MOVES2.indexOf(m);
      dfs(d + 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0);
    }
  };
  dfs(0, 0, 0, 0, 0, 6);
  return table;
}
function inverseCube(cube) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) { inv.cp[cube.cp[i]] = i; inv.co[cube.cp[i]] = (3 - cube.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[cube.ep[i]] = i; inv.eo[cube.ep[i]] = cube.eo[i]; }
  return inv;
}
const dist1 = (flip, twist, slice) => Math.max(T.sliceFlip[N_SLICE1 * flip + slice], T.sliceTwist[N_SLICE1 * twist + slice]);
const dist2 = (urtodf, urftodlf, frtobr, parity) =>
  Math.max(T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity], T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity]);
function coordsOf(cube) {
  const flip = COORD.flip.get(cube);
  const twist = COORD.twist.get(cube);
  const frtobr = COORD.FRtoBR.get(cube);
  const slice = (frtobr / 24) | 0;
  const parity = cornerParity(cube);
  const urftodlf = COORD.URFtoDLF.get(cube);
  const urtoul = COORD.URtoUL.get(cube);
  const ubtodf = COORD.UBtoDF.get(cube);
  const inG1 = twist === 0 && flip === 0 && slice === 0;
  const urtodf = inG1 ? T.merge[urtoul * 336 + ubtodf] : -1;
  return { flip, twist, frtobr, slice, parity, urftodlf, urtoul, ubtodf, urtodf };
}
// Phase 2 via MITM table + bounded DFS (covers up to 7+k moves from a G1 state).
function p2search(table, urtodf, urftodlf, frtobr, parity, k, budget) {
  const path = new Int8Array(16);
  let spent = 0, stop = false, best = null, bestLen = 8 + k;
  const rec = (depth, a, b, c, p, last) => {
    if (++spent > budget) { stop = true; return; }
    const v = table.get(g1key(a, b, c, p));
    if (v !== undefined) {
      const total = depth + (v >> 28);
      if (total < bestLen) {
        bestLen = total;
        const tail = unpackSeq(v).map((gi) => invMove(G1MOVES[gi])).reverse();
        best = Array.from(path.subarray(0, depth)).concat(tail);
      }
    }
    if (depth === k) return;
    if (dist2(a, b, c, p) > 7 + (k - depth)) return;
    const next = NEXT2[last];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      path[depth] = m;
      rec(depth + 1, T.URtoDF[a * 18 + m], T.URFtoDLF[b * 18 + m], T.FRtoBR[c * 18 + m], PARITY_MOVE[p][m], (m / 3) | 0);
      if (stop) return;
    }
  };
  rec(0, urtodf, urftodlf, frtobr, parity, 6);
  return { moves: best, spent };
}
// The sandwich solver: phase-1 enumeration to depth maxA, MITM phase-2 lookup (Pass A),
// then a bounded DFS extension on stashed G1 states (Pass B).
function solveSandwich(cube, table, opts = {}) {
  const maxA = opts.maxA ?? 12;
  const k = opts.k ?? 3;
  const nodeBudget = opts.nodes ?? 60_000_000;
  const c0 = coordsOf(cube);
  let spent = 0, stop = false;
  let best = null, bestLen = 99;
  const path = new Int8Array(32);
  const stash = [];
  const enumA = (a, onG1) => {
    const rec = (d, togo, flip, twist, slice, urftodlf, urtoul, ubtodf, frtobr, parity, last) => {
      if (++spent > nodeBudget) { stop = true; return; }
      if (togo === 0) {
        if (dist1(flip, twist, slice) === 0) {
          const urtodf = T.merge[urtoul * 336 + ubtodf];
          onG1(urtodf, urftodlf, frtobr, parity);
        }
        return;
      }
      if (dist1(flip, twist, slice) > togo) return;
      const next = NEXT1[last];
      for (let i = 0; i < next.length; i++) {
        const m = next[i];
        path[d] = m;
        rec(d + 1, togo - 1,
          T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0,
          T.URFtoDLF[urftodlf * 18 + m], T.URtoUL[urtoul * 18 + m], T.UBtoDF[ubtodf * 18 + m],
          T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0);
        if (stop) return;
      }
    };
    rec(0, a, c0.flip, c0.twist, c0.slice, c0.urftodlf, c0.urtoul, c0.ubtodf, c0.frtobr, c0.parity, 6);
  };
  for (let a = 0; a <= maxA && !stop; a++) {
    if (a >= bestLen) break;
    const seen = new Set();
    enumA(a, (urtodf, urftodlf, frtobr, parity) => {
      const key = g1key(urtodf, urftodlf, frtobr, parity);
      if (seen.has(key)) return;
      seen.add(key);
      const v = table.get(key);
      if (v !== undefined) {
        const d2 = v >> 28;
        if (a + d2 < bestLen) {
          bestLen = a + d2;
          best = Array.from(path.subarray(0, a)).concat(unpackSeq(v).map((gi) => invMove(G1MOVES[gi])).reverse());
        }
      } else if (a + 7 + k < bestLen) {
        stash.push({ a, key, seq: Array.from(path.subarray(0, a)), urtodf, urftodlf, frtobr, parity });
      }
    });
  }
  if (!stop && bestLen > 16) {
    for (const s of stash) {
      if (stop) break;
      if (s.a + 7 + k >= bestLen) continue;
      const r = p2search(table, s.urtodf, s.urftodlf, s.frtobr, s.parity, k, nodeBudget - spent);
      spent += r.spent;
      if (r.moves && s.a + r.moves.length < bestLen) {
        bestLen = s.a + r.moves.length;
        best = s.seq.concat(r.moves);
      }
      if (spent >= nodeBudget) stop = true;
    }
  }
  return { moves: best, bestLen, spent, stop };
}
// Baseline-style two-phase fallback: shortest solution within a node budget.
function solveTwoPhase(cube, opts = {}) {
  const maxLength = opts.maxLength ?? 22;
  const nodes = opts.nodes ?? 15_000_000;
  const c0 = coordsOf(cube);
  const path = new Int8Array(64);
  let best = null, bestLen = maxLength + 1, spent = 0, stop = false;
  const d1 = (flip, twist, slice) => Math.max(T.sliceFlip[N_SLICE1 * flip + slice], T.sliceTwist[N_SLICE1 * twist + slice]);
  const d2 = (a, b, c, p) => Math.max(T.sliceURtoDFParity[(N_SLICE2 * a + c) * 2 + p], T.sliceURFtoDLFParity[(N_SLICE2 * b + c) * 2 + p]);
  function phase2(depth, togo, a, b, c, p, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return d2(a, b, c, p) === 0;
    if (d2(a, b, c, p) > togo) return false;
    const next = NEXT2[last];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[a * 18 + m], T.URFtoDLF[b * 18 + m], T.FRtoBR[c * 18 + m], PARITY_MOVE[p][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }
  function startPhase2(d1len) {
    let urftodlf = c0.urftodlf, frtobr = c0.frtobr, parity = c0.parity, urtoul = c0.urtoul, ubtodf = c0.ubtodf;
    for (let i = 0; i < d1len; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1len === 0 ? 6 : (path[d1len - 1] / 3) | 0;
    for (let d2len = d2(urtodf, urftodlf, frtobr, parity); d1len + d2len < bestLen; d2len++) {
      if (phase2(d1len, d2len, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1len + d2len));
        bestLen = d1len + d2len;
        return;
      }
      if (stop) return;
    }
  }
  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (d1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (d1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }
  for (let d = 0; d < bestLen && !stop; d++) phase1(0, d, c0.flip, c0.twist, c0.slice, 6);
  return { moves: best, bestLen, spent, stop };
}
// Solve one cube: sandwich on the cube and on its inverse (NISS), each with the full
// node budget (the inverse is a genuinely different search, not a leftover), then a
// two-phase fallback when the sandwich is weak or missing; take the shortest solution.
function solveCube(cube, table) {
  if (cube.isSolved()) return [];
  const budget = 60_000_000;
  let best = null;
  const r1 = solveSandwich(cube, table, { maxA: 12, k: 3, nodes: budget });
  if (r1.moves) best = r1.moves;
  const inv = inverseCube(cube);
  const r2 = solveSandwich(inv, table, { maxA: 12, k: 3, nodes: budget });
  if (r2.moves) {
    // A solution of the inverse cube, inverted, solves the cube.
    const cand = r2.moves.map(invMove).reverse();
    if (!best || cand.length < best.length) best = cand;
  }
  if (!best || best.length >= 20) {
    const r3 = solveTwoPhase(cube, { maxLength: 22, nodes: 15_000_000 });
    if (r3.moves && (!best || r3.moves.length < best.length)) best = r3.moves;
  }
  return best;
}

// ================= driver =================
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
initTables();
const mitm = buildMITM(7);
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  const moves = cube ? solveCube(cube, mitm) : null;
  mkdirSync(join(O, id), { recursive: true });
  // Empty solution (just a newline) for a solved cube; otherwise space-separated moves.
  writeFileSync(join(O, id, 'solution.txt'), moves && moves.length ? moves.map(moveName).join(' ') + '\n' : '\n');
}
