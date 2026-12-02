import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// 1. Cube representation & Singmaster facelet parsing
// ---------------------------------------------------------------------------

const FACES = 'URFDLB';
const fIdx = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;

const CORNER_FACELET: readonly [number, number, number][] = [
  [fIdx('U', 9), fIdx('R', 1), fIdx('F', 3)],
  [fIdx('U', 7), fIdx('F', 1), fIdx('L', 3)],
  [fIdx('U', 1), fIdx('L', 1), fIdx('B', 3)],
  [fIdx('U', 3), fIdx('B', 1), fIdx('R', 3)],
  [fIdx('D', 3), fIdx('F', 9), fIdx('R', 7)],
  [fIdx('D', 1), fIdx('L', 9), fIdx('F', 7)],
  [fIdx('D', 7), fIdx('B', 9), fIdx('L', 7)],
  [fIdx('D', 9), fIdx('R', 9), fIdx('B', 7)],
];

const EDGE_FACELET: readonly [number, number][] = [
  [fIdx('U', 6), fIdx('R', 2)],
  [fIdx('U', 8), fIdx('F', 2)],
  [fIdx('U', 4), fIdx('L', 2)],
  [fIdx('U', 2), fIdx('B', 2)],
  [fIdx('D', 6), fIdx('R', 8)],
  [fIdx('D', 2), fIdx('F', 8)],
  [fIdx('D', 4), fIdx('L', 8)],
  [fIdx('D', 8), fIdx('B', 8)],
  [fIdx('F', 6), fIdx('R', 4)],
  [fIdx('F', 4), fIdx('L', 6)],
  [fIdx('B', 6), fIdx('L', 4)],
  [fIdx('B', 4), fIdx('R', 6)],
];

const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

interface Cubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

const BASIC: readonly Cubie[] = [
  { cp: Uint8Array.from([3, 0, 1, 2, 4, 5, 6, 7]), co: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]), ep: Uint8Array.from([3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11]), eo: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: Uint8Array.from([4, 1, 2, 0, 7, 5, 6, 3]), co: Uint8Array.from([2, 0, 0, 1, 1, 0, 0, 2]), ep: Uint8Array.from([8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0]), eo: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: Uint8Array.from([1, 5, 2, 3, 0, 4, 6, 7]), co: Uint8Array.from([1, 2, 0, 0, 2, 1, 0, 0]), ep: Uint8Array.from([0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11]), eo: Uint8Array.from([0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]) },
  { cp: Uint8Array.from([0, 1, 2, 3, 5, 6, 7, 4]), co: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]), ep: Uint8Array.from([0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11]), eo: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: Uint8Array.from([0, 2, 6, 3, 4, 1, 5, 7]), co: Uint8Array.from([0, 1, 2, 0, 0, 2, 1, 0]), ep: Uint8Array.from([0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11]), eo: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: Uint8Array.from([0, 1, 3, 7, 4, 5, 2, 6]), co: Uint8Array.from([0, 0, 1, 2, 0, 0, 2, 1]), ep: Uint8Array.from([0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7]), eo: Uint8Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1]) },
];

const _ncp = new Uint8Array(8), _nco = new Uint8Array(8), _nep = new Uint8Array(12), _neo = new Uint8Array(12);
function cornerMul(cp: Uint8Array, co: Uint8Array, m: Cubie): void {
  const mcp = m.cp, mco = m.co;
  for (let i = 0; i < 8; i++) { const from = mcp[i]; _ncp[i] = cp[from]; _nco[i] = (co[from] + mco[i]) % 3; }
  cp.set(_ncp); co.set(_nco);
}

function edgeMul(ep: Uint8Array, eo: Uint8Array, m: Cubie): void {
  const mep = m.ep, meo = m.eo;
  for (let i = 0; i < 12; i++) { const from = mep[i]; _nep[i] = ep[from]; _neo[i] = eo[from] ^ meo[i]; }
  ep.set(_nep); eo.set(_neo);
}

function fromFacelets(s: string): Cubie {
  const cp = new Uint8Array(8), co = new Uint8Array(8), ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    const c0 = s[CORNER_FACELET[i][ori]], c1 = s[CORNER_FACELET[i][(ori + 1) % 3]], c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    cp[i] = CORNER_COLOR.findIndex((cc) => cc[0] === c0 && cc[1] === c1 && cc[2] === c2);
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b), o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

function invertCubie(c: Cubie): Cubie {
  const cp = new Uint8Array(8), co = new Uint8Array(8), ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) { const p = c.cp[i]; cp[p] = i; co[p] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const p = c.ep[i]; ep[p] = i; eo[p] = c.eo[i]; }
  return { cp, co, ep, eo };
}

const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------------------
// 2. Shared WebAssembly Linear Memory (~125 MB total, Zero Temp Allocations!)
// ---------------------------------------------------------------------------

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_FS_CLS = 64430;
const N_P1 = N_FS_CLS * N_TWIST;
const N_P2_CLS = 2768;
const N_CORNER = N_P2_CLS * N_TWIST;
const BITSET_WORDS = (N_P1 + 31) >>> 5;
const CORNER_BIT_WORDS = (N_CORNER + 31) >>> 5;
const PRUN_HI_WORDS = (N_P1 + 15) >>> 4;
const SMALL_P1_SIZE = 131072;
const SMALL_P1_MASK = SMALL_P1_SIZE - 1;

let memCursor = 0;
const allocMem = (bytes: number): number => {
  const off = (memCursor + 15) & ~15;
  memCursor = off + bytes;
  return off;
};

// Scratch & search stacks (L1 hot)
const OFF_PATH          = allocMem(64);
const OFF_SAVED_RES     = allocMem(32);
const OFF_OUT_RES       = allocMem(32);
const OFF_CP_C_STK      = allocMem(32 * 4);
const OFF_CP_S_STK      = allocMem(32);
const OFF_MP_STK        = allocMem(32 * 2);
const OFF_U4_STK        = allocMem(32 * 2);
const OFF_D4_STK        = allocMem(32 * 2);
const OFF_TW1_STK       = allocMem(32 * 2);
const OFF_FSC1_STK      = allocMem(32 * 4);
const OFF_FSS1_STK      = allocMem(32);
const OFF_TW2_STK       = allocMem(32 * 2);
const OFF_FSC2_STK      = allocMem(32 * 4);
const OFF_FSS2_STK      = allocMem(32);
const OFF_Z_CUBIE       = allocMem(8 * 48);
const OFF_Z_MOVES       = allocMem(16);
const OFF_Z_SAVED_RES   = allocMem(16);
const OFF_Z_OUT_RES     = allocMem(16);
const OFF_TMP_ROT       = allocMem(48);
const OFF_LEAF_TMP      = allocMem(80); // 0..15: d1[8] i16, 16..31: d2[8] i16, 32..55: ebit[12] u16, 56..79: fbit[12] u16
const OFF_CO_D1         = allocMem(24 * 2);
const OFF_CO_D2         = allocMem(24 * 2);
const OFF_OPT_PATH      = allocMem(32);
const OFF_OPT_SAVED     = allocMem(32);
const OFF_OPT_OUT       = allocMem(32);
const OFF_O_TW0         = allocMem(32 * 2);
const OFF_O_FSC0        = allocMem(32 * 4);
const OFF_O_FSS0        = allocMem(32);
const OFF_O_TW1         = allocMem(32 * 2);
const OFF_O_FSC1        = allocMem(32 * 4);
const OFF_O_FSS1        = allocMem(32);
const OFF_O_TW2         = allocMem(32 * 2);
const OFF_O_FSC2        = allocMem(32 * 4);
const OFF_O_FSS2        = allocMem(32);
const OFF_O_CPC         = allocMem(32 * 4);
const OFF_O_CPS         = allocMem(32);

// Small L1 tables (pre-scaled byte offsets to eliminate shifts in inner loops!)
const OFF_NEXT1         = allocMem(7 * 20);
const OFF_NEXT1_LAST    = allocMem(7 * 12);
const OFF_SYM_MOVE      = allocMem(48 * 18);
const OFF_SYM_MOVE4     = allocMem(16 * 18); // symMove[s*18+m] << 2
const OFF_SYM_MOVE_AX1_4= allocMem(16 * 18); // symMove[s*18+symMove[16*18+m]] << 2
const OFF_SYM_MOVE_AX2_4= allocMem(16 * 18); // symMove[s*18+symMove[32*18+m]] << 2
const OFF_SYM_M2_AX1    = allocMem(18);      // symMove[16*18+m] << 1
const OFF_SYM_M2_AX2    = allocMem(18);      // symMove[32*18+m] << 1
const OFF_SYM_MULT      = allocMem(16 * 16);
const OFF_SYM_MULT_T2   = allocMem(16 * 16); // symMultT[s*16+sd] << 1 (byte offset into twistConj!)
const OFF_MOVE_CUBIE    = allocMem(18 * 48);
const OFF_ROT16         = allocMem(48);
const OFF_ROT32         = allocMem(48);
const OFF_FACT          = allocMem(10 * 4);
const OFF_CNK           = allocMem(13 * 13 * 4);
const OFF_MPERM_CONJ    = allocMem(24 * 16);
const OFF_U4_COMB_EC    = allocMem(70);
const OFF_ECOMB_CONJ    = allocMem(70 * 16);
const OFF_CCOMB_CONJ    = allocMem(70 * 16);
const OFF_CMC           = allocMem(16 * 10 * 70);
const OFF_MMC           = allocMem(16 * 10 * 24);
const OFF_TWIST_DIST_P1 = allocMem(N_TWIST);
const OFF_TWIST_DIST_OPT= allocMem(N_TWIST);
const OFF_TWIST_MOVE    = allocMem(N_TWIST * 18 * 2);
const OFF_TWIST_CONJ    = allocMem(N_TWIST * 16 * 2);
const OFF_PRUN_CP_MP    = allocMem(N_P2_CLS * 24);
const OFF_FS_DIST_P1    = allocMem(N_FS_CLS);
const OFF_FS_DIST_OPT   = allocMem(N_FS_CLS);
const OFF_CP_RAW2SYM    = allocMem(40320 * 4);
const OFF_CP_MOVE18     = allocMem(N_P2_CLS * 18 * 4); // converted in-place to ((nCpC*N_TWIST)<<4)|sd after init!
const OFF_CP_MOVE10     = allocMem(N_P2_CLS * 10 * 4);
const OFF_EP_MOVE10     = allocMem(N_P2_CLS * 10 * 4);
const OFF_CP_SELF_SYM   = allocMem(N_P2_CLS * 2);
const OFF_EP_SELF_SYM   = allocMem(N_P2_CLS * 2);
const OFF_FRTOBR_MOVE18 = allocMem(11880 * 18 * 2);
const OFF_U4_MOVE18     = allocMem(11880 * 18 * 2);
const OFF_SMALL_P1_KEY  = allocMem(SMALL_P1_SIZE * 4);
const OFF_SMALL_P1_VAL  = allocMem(SMALL_P1_SIZE);
const OFF_IS_CORNER_GE9 = allocMem(CORNER_BIT_WORDS * 4);
const OFF_IS_CORNER_GE10= allocMem(CORNER_BIT_WORDS * 4);
const OFF_PRUN_CORNER   = allocMem((N_CORNER + 1) >>> 1);
const OFF_RAW2FS_SYM    = allocMem(N_SLICE * N_FLIP * 4);
const OFF_FS_MOVE       = allocMem(N_FS_CLS * 18 * 4); // converted in-place to ((nFsC*N_TWIST)<<4)|sd after init!
const OFF_SLICE_MASK    = allocMem(4096 * 2);
const OFF_FS_SELF_SYM   = allocMem(N_FS_CLS * 2);
const OFF_TMC           = allocMem(16 * 18 * N_TWIST * 2);
const OFF_PRUN_P2A      = allocMem(N_P2_CLS * 70 * 24);
const OFF_PRUN_P2B      = allocMem(N_P2_CLS * 70 * 24);
const OFF_PRUN_HI       = allocMem(PRUN_HI_WORDS * 4);
const OFF_IS_GE10       = allocMem(BITSET_WORDS * 4);
const OFF_IS_GE9        = allocMem(BITSET_WORDS * 4);
const OFF_IS_GE8        = allocMem(BITSET_WORDS * 4);

const WASM_PAGES = Math.ceil((memCursor + 65536) / 65536);
const wasmMem = new WebAssembly.Memory({ initial: WASM_PAGES, maximum: WASM_PAGES });
const wbuf = wasmMem.buffer;

const path          = new Int8Array(wbuf, OFF_PATH, 64);
const savedResumeBuf= new Int8Array(wbuf, OFF_SAVED_RES, 32);
const outResumeBuf  = new Int8Array(wbuf, OFF_OUT_RES, 32);
const cpCStk        = new Int32Array(wbuf, OFF_CP_C_STK, 32);
const cpSStk        = new Uint8Array(wbuf, OFF_CP_S_STK, 32);
const mpStk         = new Uint16Array(wbuf, OFF_MP_STK, 32);
const u4Stk         = new Uint16Array(wbuf, OFF_U4_STK, 32);
const d4Stk         = new Uint16Array(wbuf, OFF_D4_STK, 32);
const tw1Stk        = new Uint16Array(wbuf, OFF_TW1_STK, 32);
const fsC1Stk       = new Int32Array(wbuf, OFF_FSC1_STK, 32);
const fsS1Stk       = new Uint8Array(wbuf, OFF_FSS1_STK, 32);
const tw2Stk        = new Uint16Array(wbuf, OFF_TW2_STK, 32);
const fsC2Stk       = new Int32Array(wbuf, OFF_FSC2_STK, 32);
const fsS2Stk       = new Uint8Array(wbuf, OFF_FSS2_STK, 32);
const zCubieMem     = new Uint8Array(wbuf, OFF_Z_CUBIE, 8 * 48);
const zMoves        = new Int8Array(wbuf, OFF_Z_MOVES, 16);
const zSavedRes     = new Int8Array(wbuf, OFF_Z_SAVED_RES, 16);
const zOutRes       = new Int8Array(wbuf, OFF_Z_OUT_RES, 16);
const optPath       = new Int8Array(wbuf, OFF_OPT_PATH, 32);
const optSavedResume= new Int8Array(wbuf, OFF_OPT_SAVED, 32);
const optOutResume  = new Int8Array(wbuf, OFF_OPT_OUT, 32);
const oTw0          = new Uint16Array(wbuf, OFF_O_TW0, 32);
const oFsC0         = new Int32Array(wbuf, OFF_O_FSC0, 32);
const oFsS0         = new Uint8Array(wbuf, OFF_O_FSS0, 32);
const oTw1          = new Uint16Array(wbuf, OFF_O_TW1, 32);
const oFsC1         = new Int32Array(wbuf, OFF_O_FSC1, 32);
const oFsS1         = new Uint8Array(wbuf, OFF_O_FSS1, 32);
const oTw2          = new Uint16Array(wbuf, OFF_O_TW2, 32);
const oFsC2         = new Int32Array(wbuf, OFF_O_FSC2, 32);
const oFsS2         = new Uint8Array(wbuf, OFF_O_FSS2, 32);
const oCpC          = new Int32Array(wbuf, OFF_O_CPC, 32);
const oCpS          = new Uint8Array(wbuf, OFF_O_CPS, 32);

const next1Mem      = new Uint8Array(wbuf, OFF_NEXT1, 7 * 20);
const next1LastMem  = new Uint8Array(wbuf, OFF_NEXT1_LAST, 7 * 12);
const symMove       = new Uint8Array(wbuf, OFF_SYM_MOVE, 48 * 18);
const symMove4      = new Uint8Array(wbuf, OFF_SYM_MOVE4, 16 * 18);
const symMoveAx1_4  = new Uint8Array(wbuf, OFF_SYM_MOVE_AX1_4, 16 * 18);
const symMoveAx2_4  = new Uint8Array(wbuf, OFF_SYM_MOVE_AX2_4, 16 * 18);
const symM2Ax1      = new Uint8Array(wbuf, OFF_SYM_M2_AX1, 18);
const symM2Ax2      = new Uint8Array(wbuf, OFF_SYM_M2_AX2, 18);
const symMult       = new Uint8Array(wbuf, OFF_SYM_MULT, 16 * 16);
const symMultT2     = new Uint8Array(wbuf, OFF_SYM_MULT_T2, 16 * 16);
const moveCubieMem  = new Uint8Array(wbuf, OFF_MOVE_CUBIE, 18 * 48);
const rot16Mem      = new Uint8Array(wbuf, OFF_ROT16, 48);
const rot32Mem      = new Uint8Array(wbuf, OFF_ROT32, 48);
const factMem       = new Int32Array(wbuf, OFF_FACT, 10);
const coD1Mem       = new Int16Array(wbuf, OFF_CO_D1, 24);
const coD2Mem       = new Int16Array(wbuf, OFF_CO_D2, 24);
{
  const POW3 = [729, 243, 81, 27, 9, 3, 1, 0];
  for (let i = 0; i < 8; i++) {
    for (let o = 0; o < 3; o++) {
      coD1Mem[i * 3 + o] = (o === 2 ? -2 : 1) * POW3[i];
      coD2Mem[i * 3 + o] = (o === 0 ? 2 : -1) * POW3[i];
    }
  }
}
const cnkFlat       = new Int32Array(wbuf, OFF_CNK, 13 * 13);
const mpermConj     = new Uint8Array(wbuf, OFF_MPERM_CONJ, 24 * 16);
const u4CombToEcomb = new Uint8Array(wbuf, OFF_U4_COMB_EC, 70);
const ecombConj     = new Uint8Array(wbuf, OFF_ECOMB_CONJ, 70 * 16);
const ccombConj     = new Uint8Array(wbuf, OFF_CCOMB_CONJ, 70 * 16);
const cmcMem        = new Uint8Array(wbuf, OFF_CMC, 16 * 10 * 70);
const mmcMem        = new Uint8Array(wbuf, OFF_MMC, 16 * 10 * 24);
const twistDistP1   = new Uint8Array(wbuf, OFF_TWIST_DIST_P1, N_TWIST);
const twistDistOpt  = new Uint8Array(wbuf, OFF_TWIST_DIST_OPT, N_TWIST);
const twistMove     = new Uint16Array(wbuf, OFF_TWIST_MOVE, N_TWIST * 18);
const twistConj     = new Uint16Array(wbuf, OFF_TWIST_CONJ, N_TWIST * 16);
const prunCpMp      = new Uint8Array(wbuf, OFF_PRUN_CP_MP, N_P2_CLS * 24);
const fsDistP1      = new Uint8Array(wbuf, OFF_FS_DIST_P1, N_FS_CLS);
const fsDistOpt     = new Uint8Array(wbuf, OFF_FS_DIST_OPT, N_FS_CLS);
const cpRaw2Sym     = new Int32Array(wbuf, OFF_CP_RAW2SYM, 40320).fill(-1);
const cpMove18      = new Uint32Array(wbuf, OFF_CP_MOVE18, N_P2_CLS * 18);
const cpMove10      = new Int32Array(wbuf, OFF_CP_MOVE10, N_P2_CLS * 10);
const epMove10      = new Int32Array(wbuf, OFF_EP_MOVE10, N_P2_CLS * 10);
const cpSelfSym     = new Uint16Array(wbuf, OFF_CP_SELF_SYM, N_P2_CLS);
const epSelfSym     = new Uint16Array(wbuf, OFF_EP_SELF_SYM, N_P2_CLS);
const frtobrMove18  = new Uint16Array(wbuf, OFF_FRTOBR_MOVE18, 11880 * 18);
const u4Move18      = new Uint16Array(wbuf, OFF_U4_MOVE18, 11880 * 18);
const smallP1Key    = new Int32Array(wbuf, OFF_SMALL_P1_KEY, SMALL_P1_SIZE).fill(-1);
const smallP1Val    = new Uint8Array(wbuf, OFF_SMALL_P1_VAL, SMALL_P1_SIZE);
const prunCorner    = new Uint8Array(wbuf, OFF_PRUN_CORNER, (N_CORNER + 1) >>> 1);
const raw2fsSym     = new Int32Array(wbuf, OFF_RAW2FS_SYM, N_SLICE * N_FLIP).fill(-1);
const fsMove        = new Uint32Array(wbuf, OFF_FS_MOVE, N_FS_CLS * 18);
const sliceMask2Coord = new Uint16Array(wbuf, OFF_SLICE_MASK, 4096);
const fsSelfSym     = new Uint16Array(wbuf, OFF_FS_SELF_SYM, N_FS_CLS);
const tmc           = new Uint16Array(wbuf, OFF_TMC, 16 * 18 * N_TWIST);
const prunP2A       = new Uint8Array(wbuf, OFF_PRUN_P2A, N_P2_CLS * 70 * 24);
const prunP2B       = new Uint8Array(wbuf, OFF_PRUN_P2B, N_P2_CLS * 70 * 24);
const prunHi        = new Uint32Array(wbuf, OFF_PRUN_HI, PRUN_HI_WORDS);

for (let m = 0; m < 18; m++) {
  const cp = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]), co = new Uint8Array(8);
  const ep = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), eo = new Uint8Array(12);
  const f = (m / 3) | 0;
  for (let p = 0; p <= m % 3; p++) { cornerMul(cp, co, BASIC[f]); edgeMul(ep, eo, BASIC[f]); }
  const base = m * 48;
  moveCubieMem.set(cp, base); moveCubieMem.set(co, base + 8); moveCubieMem.set(ep, base + 16); moveCubieMem.set(eo, base + 28);
}

// ---------------------------------------------------------------------------
// 3. Symmetry Group Oh(48) & D4h(16) + Tables
// ---------------------------------------------------------------------------

const FACE_NORM = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const FACE_RIGHT = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
const FACE_DOWN = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
const FCOORDS = Array.from({ length: 54 }, (_, idx) => {
  const f = (idx / 9) | 0, rem = idx % 9, r = ((rem / 3) | 0) - 1, c = (rem % 3) - 1;
  const n = FACE_NORM[f], rt = FACE_RIGHT[f], dn = FACE_DOWN[f];
  return { n, p: [n[0] * 2 + rt[0] * c + dn[0] * r, n[1] * 2 + rt[1] * c + dn[1] * r, n[2] * 2 + rt[2] * c + dn[2] * r] };
});
const COORD_MAP = new Map(FCOORDS.map(({ n, p }, i) => [`${n}|${p}`, i]));
const matMulVec = (M: number[][], v: number[]): number[] => [
  M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
  M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
  M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
];
const matMul = (A: number[][], B: number[][]): number[][] =>
  A.map((r) => [
    r[0] * B[0][0] + r[1] * B[1][0] + r[2] * B[2][0],
    r[0] * B[0][1] + r[1] * B[1][1] + r[2] * B[2][1],
    r[0] * B[0][2] + r[1] * B[1][2] + r[2] * B[2][2],
  ]);

const SYM_MAT: number[][][] = [], SYM_FACELET: Uint8Array[] = [], SYM_FACE: Uint8Array[] = [], SYM_DET: number[] = [];
const MAT_KEY = new Map<string, number>();
{
  const M_URF3 = [[0, 1, 0], [0, 0, 1], [1, 0, 0]], M_F2 = [[-1, 0, 0], [0, -1, 0], [0, 0, 1]];
  const M_U4 = [[0, 0, -1], [0, 1, 0], [1, 0, 0]], M_LR2 = [[-1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let mURF = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let a = 0; a < 3; a++) {
    let mF2 = mURF;
    for (let b = 0; b < 2; b++) {
      let mU4 = mF2;
      for (let c = 0; c < 4; c++) {
        let mLR = mU4;
        for (let d = 0; d < 2; d++) {
          MAT_KEY.set(mLR.flat().join(','), SYM_MAT.length);
          SYM_MAT.push(mLR);
          const perm = new Uint8Array(54);
          for (let i = 0; i < 54; i++) { const { n, p } = FCOORDS[i]; perm[i] = COORD_MAP.get(`${matMulVec(mLR, n)}|${matMulVec(mLR, p)}`)!; }
          SYM_FACELET.push(perm);
          const fp = new Uint8Array(6); for (let f = 0; f < 6; f++) fp[f] = (perm[f * 9 + 4] / 9) | 0;
          SYM_FACE.push(fp);
          const det = mLR[0][0] * (mLR[1][1] * mLR[2][2] - mLR[1][2] * mLR[2][1]) -
                      mLR[0][1] * (mLR[1][0] * mLR[2][2] - mLR[1][2] * mLR[2][0]) +
                      mLR[0][2] * (mLR[1][0] * mLR[2][1] - mLR[1][1] * mLR[2][0]);
          SYM_DET.push(det);
          mLR = matMul(mLR, M_LR2);
        }
        mU4 = matMul(mU4, M_U4);
      }
      mF2 = matMul(mF2, M_F2);
    }
    mURF = matMul(mURF, M_URF3);
  }
}

const symInv = new Uint8Array(48);
for (let i = 0; i < 48; i++) {
  for (let j = 0; j < 48; j++) {
    const k = MAT_KEY.get(matMul(SYM_MAT[i], SYM_MAT[j]).flat().join(','))!;
    if (i < 16 && j < 16) { symMult[i * 16 + j] = k; symMultT2[j * 16 + i] = k << 1; }
    if (k === 0) symInv[i] = j;
  }
}

function conjugateFacelets(s: string, symIdx: number): string {
  const perm = SYM_FACELET[symIdx], fp = SYM_FACE[symIdx], out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[perm[i]] = FACES[fp[FACES.indexOf(s[i])]];
  return out.join('');
}

const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const MOVES2_FACE = Uint8Array.from([0, 0, 0, 1, 2, 3, 3, 3, 4, 5]);
const IN_MOVES2 = new Uint8Array(18);
const M1_TO_M2 = new Int8Array(18).fill(-1);
for (let i = 0; i < MOVES2.length; i++) { IN_MOVES2[MOVES2[i]] = 1; M1_TO_M2[MOVES2[i]] = i; }

const symMove10 = new Uint8Array(16 * 10);
{
  const moveFacelets = Array.from({ length: 18 }, (_, m) => {
    const c = fromFacelets('UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB');
    const f = (m / 3) | 0;
    for (let k = 0; k <= m % 3; k++) { cornerMul(c.cp, c.co, BASIC[f]); edgeMul(c.ep, c.eo, BASIC[f]); }
    return toFacelets(c);
  });
  const fMap = new Map(moveFacelets.map((s, m) => [s, m]));
  for (let s = 0; s < 48; s++) for (let m = 0; m < 18; m++) symMove[s * 18 + m] = fMap.get(conjugateFacelets(moveFacelets[m], s))!;
  for (let m = 0; m < 18; m++) {
    symM2Ax1[m] = symMove[16 * 18 + m] << 1;
    symM2Ax2[m] = symMove[32 * 18 + m] << 1;
  }
  for (let s = 0; s < 16; s++) {
    for (let m = 0; m < 18; m++) {
      symMove4[s * 18 + m] = symMove[s * 18 + m] << 2;
      symMoveAx1_4[s * 18 + m] = symMove[s * 18 + symMove[16 * 18 + m]] << 2;
      symMoveAx2_4[s * 18 + m] = symMove[s * 18 + symMove[32 * 18 + m]] << 2;
    }
    for (let mi = 0; mi < 10; mi++) symMove10[s * 10 + mi] = M1_TO_M2[symMove[s * 18 + MOVES2[mi]]];
  }
}

const cPosMap = Array.from({ length: 16 }, () => new Uint8Array(8));
const ePosMap = Array.from({ length: 16 }, () => new Uint8Array(12));
const eFlipMap = Array.from({ length: 16 }, () => new Uint8Array(12));
for (let s = 0; s < 16; s++) {
  const perm = SYM_FACELET[s];
  for (let i = 0; i < 8; i++) {
    const img0 = perm[CORNER_FACELET[i][0]];
    for (let j = 0; j < 8; j++) if (CORNER_FACELET[j][0] === img0) { cPosMap[s][i] = j; break; }
  }
  for (let i = 0; i < 12; i++) {
    const img0 = perm[EDGE_FACELET[i][0]], img1 = perm[EDGE_FACELET[i][1]];
    for (let j = 0; j < 12; j++) {
      if (EDGE_FACELET[j][0] === img0 && EDGE_FACELET[j][1] === img1) { ePosMap[s][i] = j; eFlipMap[s][i] = 0; break; }
      if (EDGE_FACELET[j][0] === img1 && EDGE_FACELET[j][1] === img0) { ePosMap[s][i] = j; eFlipMap[s][i] = 1; break; }
    }
  }
}

function fillRotMem(sym: number, dst: Uint8Array): void {
  const perm = SYM_FACELET[sym];
  for (let i = 0; i < 8; i++) {
    const f0 = perm[CORNER_FACELET[i][0]];
    for (let j = 0; j < 8; j++) for (let ori = 0; ori < 3; ori++) if (CORNER_FACELET[j][ori] === f0) { dst[i] = j; dst[8 + i] = ori; }
  }
  for (let i = 0; i < 12; i++) {
    const f0 = perm[EDGE_FACELET[i][0]];
    for (let j = 0; j < 12; j++) {
      if (EDGE_FACELET[j][0] === f0) { dst[16 + i] = j; dst[28 + i] = 0; }
      else if (EDGE_FACELET[j][1] === f0) { dst[16 + i] = j; dst[28 + i] = 1; }
    }
  }
}
fillRotMem(16, rot16Mem);
fillRotMem(32, rot32Mem);

const Cnk = Array.from({ length: 13 }, () => new Int32Array(13));
for (let n = 0; n <= 12; n++) {
  Cnk[n][0] = 1; cnkFlat[n * 13] = 1;
  for (let k = 1; k <= n; k++) { const v = Cnk[n - 1][k - 1] + Cnk[n - 1][k]; Cnk[n][k] = v; cnkFlat[n * 13 + k] = v; }
}
for (let mask = 0; mask < 4096; mask++) {
  let sCoord = 0, x = 0;
  for (let j = 11; j >= 0; j--) if ((mask >>> j) & 1) sCoord += Cnk[11 - j][++x];
  if (x === 4) sliceMask2Coord[mask] = sCoord;
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
for (let i = 0; i < FACT.length; i++) factMem[i] = FACT[i];

function getSlice(ep: ArrayLike<number>): number {
  let s = 0, x = 0;
  for (let j = 11; j >= 0; j--) if (ep[j] >= 8) s += Cnk[11 - j][++x];
  return s;
}
function setSlice(ep: Uint8Array, s: number): void {
  let x = 4;
  for (let j = 0; j < 12; j++) { const c = Cnk[11 - j][x]; if (s >= c) { ep[j] = 8 + (4 - x); s -= c; x--; } else ep[j] = 0; }
}
function get8Perm(arr: ArrayLike<number>): number {
  let idx = 0;
  for (let i = 0; i < 8; i++) { let cnt = 0; const v = arr[i]; for (let j = i + 1; j < 8; j++) if (arr[j] < v) cnt++; idx += cnt * FACT[7 - i]; }
  return idx;
}
function set8Perm(arr: Uint8Array, idx: number): void {
  let rem = idx, avail = 0xff;
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i]; let q = (rem / f) | 0; rem -= q * f;
    let b = 0; while (true) { if (avail & (1 << b)) { if (q === 0) break; q--; } b++; }
    arr[i] = b; avail ^= 1 << b;
  }
}
function get4Perm(arr: ArrayLike<number>, off: number): number {
  const a0 = arr[off], a1 = arr[off + 1], a2 = arr[off + 2], a3 = arr[off + 3];
  let c0 = 0, c1 = 0, c2 = 0;
  if (a1 < a0) c0++; if (a2 < a0) c0++; if (a3 < a0) c0++;
  if (a2 < a1) c1++; if (a3 < a1) c1++;
  if (a3 < a2) c2++;
  return (c0 * 3 + c1) * 2 + c2;
}
function set4Perm(arr: Uint8Array, off: number, idx: number, baseVal: number): void {
  let rem = idx, avail = 0x0f;
  for (let i = 0; i < 4; i++) {
    const f = FACT[3 - i]; let q = (rem / f) | 0; rem -= q * f;
    let b = 0; while (true) { if (avail & (1 << b)) { if (q === 0) break; q--; } b++; }
    arr[off + i] = baseVal + b; avail ^= 1 << b;
  }
}
function getComb4(arr: ArrayLike<number>): number {
  let s = 0, x = 0;
  for (let j = 7; j >= 0; j--) if (arr[j] < 4) s += Cnk[7 - j][++x];
  return s;
}
function setComb4(arr: Uint8Array, s: number): void {
  let x = 4;
  for (let j = 0; j < 8; j++) { const c = Cnk[7 - j][x]; if (s >= c) { arr[j] = 0; s -= c; x--; } else arr[j] = 4; }
}

const flipMove = new Uint16Array(N_FLIP * 18);
const sliceMove = new Uint16Array(N_SLICE * 18);
const epRaw2Sym = new Int32Array(40320).fill(-1);
const mpermMove10 = new Uint8Array(24 * 10);
const ccombMove10 = new Uint8Array(70 * 10);
const ecombMove10 = new Uint8Array(70 * 10);
const mergeEp8 = new Uint16Array(1680 * 24);
const cpSymToComb = new Uint8Array(N_P2_CLS * 16);
const P1_LAST_MOVES_LIST = [3, 5, 6, 8, 12, 14, 15, 17];

function getSmallP1(idx: number): number {
  let h = (Math.imul(idx, 0x9e3779b1) >>> 15) & SMALL_P1_MASK;
  while (true) { const sk = smallP1Key[h]; if (sk === idx) return smallP1Val[h]; if (sk === -1) return 7; h = (h + 1) & SMALL_P1_MASK; }
}
function getExactP1(idx: number): number {
  const v = (prunHi[idx >>> 4] >>> ((idx & 15) << 1)) & 3;
  if (v) return v + 7;
  return getSmallP1(idx);
}

const AXIS_SYMS = [0, 16, 32];
for (let last = 0; last < 7; last++) {
  const out1: number[] = [], outL: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) { const m = face * 3 + p; out1.push(m); if (!IN_MOVES2[m]) outL.push(m); }
    }
  }
  next1Mem[last * 20] = out1.length;
  for (let i = 0; i < out1.length; i++) next1Mem[last * 20 + 1 + i] = out1[i];
  next1LastMem[last * 12] = outL.length;
  for (let i = 0; i < outL.length; i++) next1LastMem[last * 12 + 1 + i] = outL[i];
}
const NEXT2 = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let mi = 0; mi < 10; mi++) { const face = MOVES2_FACE[mi]; if (last === 6 || (face !== last && face !== last - 3)) out.push(mi); }
  return Int8Array.from(out);
});
const NEXT2_FIRST = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let mi = 0; mi < 10; mi++) if (last === 6 || MOVES2_FACE[mi] !== last) out.push(mi);
  return Int8Array.from(out);
});
const INV_MOVE = new Int8Array(18);
for (let f = 0; f < 6; f++) { INV_MOVE[f * 3 + 0] = f * 3 + 2; INV_MOVE[f * 3 + 1] = f * 3 + 1; INV_MOVE[f * 3 + 2] = f * 3 + 0; }

function initTables(): void {
  const _our = new Uint8Array(4);
  {
    const co = new Uint8Array(8), nco = new Uint8Array(8), cp = new Uint8Array(8), ep = new Uint8Array(12), eo = new Uint8Array(12);
    for (let i = 0; i < N_TWIST; i++) {
      let v = i, sum = 0;
      for (let j = 6; j >= 0; j--) { const o = v % 3; v = (v / 3) | 0; co[j] = o; sum += o; }
      co[7] = (3 - (sum % 3)) % 3;
      for (let s = 0; s < 16; s++) {
        const det = SYM_DET[s], map = cPosMap[s];
        for (let j = 0; j < 8; j++) nco[map[j]] = det === 1 ? co[j] : (co[j] === 0 ? 0 : 3 - co[j]);
        let tv = 0; for (let j = 0; j < 7; j++) tv = tv * 3 + nco[j];
        twistConj[i * 16 + s] = tv;
      }
      const cco = co.slice();
      for (let f = 0; f < 6; f++) {
        for (let k = 0; k < 3; k++) { cornerMul(cp, cco, BASIC[f]); let tv = 0; for (let j = 0; j < 7; j++) tv = tv * 3 + cco[j]; twistMove[i * 18 + f * 3 + k] = tv; }
        cornerMul(cp, cco, BASIC[f]);
      }
    }
    for (let i = 0; i < N_FLIP; i++) {
      let v = i, sum = 0;
      for (let j = 10; j >= 0; j--) { const o = v & 1; v >>= 1; eo[j] = o; sum ^= o; }
      eo[11] = sum;
      for (let f = 0; f < 6; f++) {
        for (let k = 0; k < 3; k++) { edgeMul(ep, eo, BASIC[f]); let fv = 0; for (let j = 0; j < 11; j++) fv = (fv << 1) | eo[j]; flipMove[i * 18 + f * 3 + k] = fv; }
        edgeMul(ep, eo, BASIC[f]);
      }
    }
    for (let i = 0; i < N_SLICE; i++) {
      setSlice(ep, i);
      for (let f = 0; f < 6; f++) {
        for (let k = 0; k < 3; k++) { edgeMul(ep, eo, BASIC[f]); sliceMove[i * 18 + f * 3 + k] = getSlice(ep); }
        edgeMul(ep, eo, BASIC[f]);
      }
    }
    const getBwd4 = (arr: ArrayLike<number>, base: number): number => {
      let a = 0, x = 0;
      for (let j = 11; j >= 0; j--) if (arr[j] >= base && arr[j] < base + 4) { a += Cnk[11 - j][++x]; _our[4 - x] = arr[j] - base; }
      return a * 24 + get4Perm(_our, 0);
    };
    const setBwd4 = (arr: Uint8Array, idx: number, base: number): void => {
      let a = (idx / 24) | 0; const b = idx - a * 24;
      set4Perm(_our, 0, b, base); arr.fill(255);
      let x = 4, oi = 0;
      for (let j = 0; j < 12; j++) { const c = Cnk[11 - j][x]; if (a >= c) { arr[j] = _our[oi++]; a -= c; x--; } }
    };
    for (let i = 0; i < 11880; i++) {
      setBwd4(ep, i, 8);
      for (let f = 0; f < 6; f++) {
        for (let k = 0; k < 3; k++) { edgeMul(ep, eo, BASIC[f]); frtobrMove18[i * 18 + f * 3 + k] = getBwd4(ep, 8); }
        edgeMul(ep, eo, BASIC[f]);
      }
    }
  }

  {
    const ep = new Uint8Array(12), eo = new Uint8Array(12);
    const getFwd4 = (arr: ArrayLike<number>, base: number): number => {
      let a = 0, x = 0;
      for (let j = 0; j < 12; j++) if (arr[j] >= base && arr[j] < base + 4) { a += Cnk[j][++x]; _our[x - 1] = arr[j] - base; }
      return a * 24 + get4Perm(_our, 0);
    };
    const setFwd4 = (arr: Uint8Array, idx: number): void => {
      let a = (idx / 24) | 0; const b = idx - a * 24;
      set4Perm(_our, 0, b, 0); arr.fill(255);
      let x = 4, oi = 3;
      for (let j = 11; j >= 0; j--) { const c = Cnk[j][x]; if (a >= c) { arr[j] = _our[oi--]; a -= c; x--; } }
    };
    for (let i = 0; i < 11880; i++) {
      setFwd4(ep, i);
      for (let f = 0; f < 6; f++) {
        for (let k = 0; k < 3; k++) { edgeMul(ep, eo, BASIC[f]); u4Move18[i * 18 + f * 3 + k] = getFwd4(ep, 0); }
        edgeMul(ep, eo, BASIC[f]);
      }
    }
    const ep8 = new Uint8Array(8), d4arr = new Uint8Array(4);
    for (let u4 = 0; u4 < 1680; u4++) {
      setFwd4(ep, u4);
      if (u4 % 24 === 0) u4CombToEcomb[(u4 / 24) | 0] = getComb4(ep);
      for (let d4p = 0; d4p < 24; d4p++) {
        set4Perm(d4arr, 0, d4p, 4);
        let di = 0;
        for (let j = 0; j < 8; j++) ep8[j] = ep[j] < 4 ? ep[j] : d4arr[di++];
        mergeEp8[u4 * 24 + d4p] = get8Perm(ep8);
      }
    }
  }

  {
    const sliceConj = new Uint16Array(N_SLICE * 16), sliceFlipXor = new Uint16Array(N_SLICE * 16), flipConjBase = new Uint16Array(N_FLIP * 16);
    const ep = new Uint8Array(12), nep = new Uint8Array(12);
    for (let sl = 0; sl < N_SLICE; sl++) {
      setSlice(ep, sl);
      for (let s = 0; s < 16; s++) {
        const map = ePosMap[s], fMap = eFlipMap[s]; let xorBits = 0;
        for (let i = 0; i < 12; i++) {
          const ni = map[i]; nep[ni] = ep[i] >= 8 ? 8 : 0;
          const fx = fMap[i] ^ (ep[i] >= 8 ? fMap[8] : 0);
          if (ni < 11 && fx) xorBits |= 1 << (10 - ni);
        }
        sliceConj[sl * 16 + s] = getSlice(nep); sliceFlipXor[sl * 16 + s] = xorBits;
      }
    }
    const eo = new Uint8Array(12), neo = new Uint8Array(12);
    for (let fl = 0; fl < N_FLIP; fl++) {
      let v = fl, sum = 0;
      for (let j = 10; j >= 0; j--) { const o = v & 1; v >>= 1; eo[j] = o; sum ^= o; }
      eo[11] = sum;
      for (let s = 0; s < 16; s++) {
        const map = ePosMap[s]; for (let i = 0; i < 12; i++) neo[map[i]] = eo[i];
        let fv = 0; for (let j = 0; j < 11; j++) fv = (fv << 1) | neo[j];
        flipConjBase[fl * 16 + s] = fv;
      }
    }
    const sym2raw = new Int32Array(N_FS_CLS); let nc = 0;
    for (let sl = 0; sl < N_SLICE; sl++) {
      const slBase = sl * N_FLIP, scOff = sl * 16;
      for (let fl = 0; fl < N_FLIP; fl++) {
        const raw = slBase + fl; if (raw2fsSym[raw] !== -1) continue;
        const cls = nc++; sym2raw[cls] = raw; let ssym = 0; const flOff = fl * 16;
        for (let s = 0; s < 16; s++) {
          const craw = sliceConj[scOff + s] * N_FLIP + (flipConjBase[flOff + s] ^ sliceFlipXor[scOff + s]);
          if (craw === raw) ssym |= 1 << s;
          if (raw2fsSym[craw] === -1) raw2fsSym[craw] = (cls << 4) | symInv[s];
        }
        fsSelfSym[cls] = ssym;
      }
    }
    for (let cls = 0; cls < N_FS_CLS; cls++) {
      const raw = sym2raw[cls], slOff = (raw >> 11) * 18, flOff = (raw & 2047) * 18, dstOff = cls * 18;
      for (let m = 0; m < 18; m++) fsMove[dstOff + m] = raw2fsSym[(sliceMove[slOff + m] << 11) | flipMove[flOff + m]];
    }
    for (let s = 0; s < 16; s++) for (let m = 0; m < 18; m++) {
      const base = (s * 18 + m) * N_TWIST;
      for (let t = 0; t < N_TWIST; t++) tmc[base + t] = twistConj[twistMove[t * 18 + m] * 16 + s];
    }
    const q = new Int32Array(N_FS_CLS);
    twistDistOpt.fill(255); twistDistOpt[0] = 0; q[0] = 0;
    for (let h = 0, t = 1; h < t; ) { const u = q[h++], d = twistDistOpt[u] + 1; for (let m = 0; m < 18; m++) { const v = twistMove[u * 18 + m]; if (twistDistOpt[v] === 255) { twistDistOpt[v] = d; q[t++] = v; } } }
    twistDistP1.fill(255);
    { let h = 0, t = 0; for (const m of P1_LAST_MOVES_LIST) { const v = twistMove[m]; if (twistDistP1[v] === 255) { twistDistP1[v] = 1; q[t++] = v; } }
      while (h < t) { const u = q[h++], d = twistDistP1[u] + 1; for (let m = 0; m < 18; m++) { const v = twistMove[u * 18 + m]; if (twistDistP1[v] === 255) { twistDistP1[v] = d; q[t++] = v; } } } }
    fsDistOpt.fill(255); fsDistOpt[0] = 0; q[0] = 0;
    for (let h = 0, t = 1; h < t; ) { const u = q[h++], d = fsDistOpt[u] + 1; for (let m = 0; m < 18; m++) { const v = fsMove[u * 18 + m] >>> 4; if (fsDistOpt[v] === 255) { fsDistOpt[v] = d; q[t++] = v; } } }
    fsDistP1.fill(255);
    { let h = 0, t = 0; for (const m of P1_LAST_MOVES_LIST) { const v = fsMove[m] >>> 4; if (fsDistP1[v] === 255) { fsDistP1[v] = 1; q[t++] = v; } }
      while (h < t) { const u = q[h++], d = fsDistP1[u] + 1; for (let m = 0; m < 18; m++) { const v = fsMove[u * 18 + m] >>> 4; if (fsDistP1[v] === 255) { fsDistP1[v] = d; q[t++] = v; } } } }
  }

  prunHi.fill(0xffffffff);
  prunHi[0] = 0xfffffffc;
  { let h = (Math.imul(0, 0x9e3779b1) >>> 15) & SMALL_P1_MASK; smallP1Key[h] = 0; smallP1Val[h] = 0; }
  wasm.bfs07();
  wasm.bfs89();

  {
    const p = new Uint8Array(8), np = new Uint8Array(8), s2rCP = new Int32Array(N_P2_CLS); let nc = 0;
    for (let i = 0; i < 40320; i++) {
      if (cpRaw2Sym[i] !== -1) continue;
      set8Perm(p, i); const cls = nc++; s2rCP[cls] = i; let ssym = 0;
      for (let s = 0; s < 16; s++) {
        const map = cPosMap[s]; for (let j = 0; j < 8; j++) np[map[j]] = map[p[j]];
        const ci = get8Perm(np); if (ci === i) ssym |= 1 << s;
        if (cpRaw2Sym[ci] === -1) cpRaw2Sym[ci] = (cls << 4) | symInv[s];
      }
      cpSelfSym[cls] = ssym;
    }
    const co = new Uint8Array(8);
    for (let cls = 0; cls < N_P2_CLS; cls++) {
      set8Perm(p, s2rCP[cls]);
      for (let f = 0; f < 6; f++) {
        for (let k = 0; k < 3; k++) { cornerMul(p, co, BASIC[f]); cpMove18[cls * 18 + f * 3 + k] = cpRaw2Sym[get8Perm(p)]; }
        cornerMul(p, co, BASIC[f]);
      }
      for (let mi = 0; mi < 10; mi++) cpMove10[cls * 10 + mi] = cpMove18[cls * 18 + MOVES2[mi]];
    }

    wasm.buildCorner();

    const s2rEP = new Int32Array(N_P2_CLS); nc = 0;
    for (let i = 0; i < 40320; i++) {
      if (epRaw2Sym[i] !== -1) continue;
      set8Perm(p, i); const cls = nc++; s2rEP[cls] = i; let ssym = 0;
      for (let s = 0; s < 16; s++) {
        const map = ePosMap[s]; for (let j = 0; j < 8; j++) np[map[j]] = map[p[j]];
        const ci = get8Perm(np); if (ci === i) ssym |= 1 << s;
        if (epRaw2Sym[ci] === -1) epRaw2Sym[ci] = (cls << 4) | symInv[s];
      }
      epSelfSym[cls] = ssym;
    }
    const ep12 = new Uint8Array(12), eo12 = new Uint8Array(12);
    for (let cls = 0; cls < N_P2_CLS; cls++) {
      set8Perm(ep12, s2rEP[cls]);
      for (let mi = 0; mi < 10; mi++) {
        const m = MOVES2[mi], f = (m / 3) | 0, pow = m % 3, save = ep12.slice();
        for (let k = 0; k <= pow; k++) edgeMul(ep12, eo12, BASIC[f]);
        epMove10[cls * 10 + mi] = epRaw2Sym[get8Perm(ep12)]; ep12.set(save);
      }
    }

    const nep12 = new Uint8Array(12);
    for (let i = 0; i < 24; i++) {
      set4Perm(ep12, 8, i, 8);
      for (let s = 0; s < 16; s++) { const map = ePosMap[s]; for (let j = 8; j < 12; j++) nep12[map[j]] = map[ep12[j]]; mpermConj[i * 16 + s] = get4Perm(nep12, 8); }
      for (let mi = 0; mi < 10; mi++) {
        const m = MOVES2[mi], f = (m / 3) | 0, pow = m % 3, save = ep12.slice();
        for (let k = 0; k <= pow; k++) edgeMul(ep12, eo12, BASIC[f]);
        mpermMove10[i * 10 + mi] = get4Perm(ep12, 8); ep12.set(save);
      }
    }

    const arr = new Uint8Array(8), narr = new Uint8Array(8), cp8 = new Uint8Array(8);
    for (let i = 0; i < 70; i++) {
      setComb4(arr, i);
      for (let s = 0; s < 16; s++) {
        const cMap = cPosMap[s], eMap = ePosMap[s];
        for (let j = 0; j < 8; j++) narr[cMap[j]] = cMap[arr[j]]; ccombConj[i * 16 + s] = getComb4(narr);
        for (let j = 0; j < 8; j++) narr[eMap[j]] = eMap[arr[j]]; ecombConj[i * 16 + s] = getComb4(narr);
      }
      for (let mi = 0; mi < 10; mi++) {
        const m = MOVES2[mi], f = (m / 3) | 0, pow = m % 3;
        cp8.set(arr); for (let k = 0; k <= pow; k++) cornerMul(cp8, co, BASIC[f]); ccombMove10[i * 10 + mi] = getComb4(cp8);
        ep12.set(arr, 0); for (let k = 0; k <= pow; k++) edgeMul(ep12, eo12, BASIC[f]); ecombMove10[i * 10 + mi] = getComb4(ep12);
      }
    }

    for (let cls = 0; cls < N_P2_CLS; cls++) {
      set8Perm(p, s2rCP[cls]); const baseComb = getComb4(p);
      for (let s = 0; s < 16; s++) cpSymToComb[cls * 16 + s] = ccombConj[baseComb * 16 + symInv[s]];
    }

    const rootIdx = getComb4([0, 1, 2, 3, 4, 5, 6, 7]) * 24;
    for (let s = 0; s < 16; s++) for (let mi = 0; mi < 10; mi++) for (let x = 0; x < 24; x++) mmcMem[(s * 10 + mi) * 24 + x] = mpermConj[mpermMove10[x * 10 + mi] * 16 + s];
    for (let s = 0; s < 16; s++) for (let mi = 0; mi < 10; mi++) for (let x = 0; x < 70; x++) cmcMem[(s * 10 + mi) * 70 + x] = ecombConj[ecombMove10[x * 10 + mi] * 16 + s];
    wasm.buildP2(OFF_PRUN_P2A, OFF_CP_MOVE10, OFF_CP_SELF_SYM, OFF_ECOMB_CONJ, rootIdx);
    for (let s = 0; s < 16; s++) for (let mi = 0; mi < 10; mi++) for (let x = 0; x < 70; x++) cmcMem[(s * 10 + mi) * 70 + x] = ccombConj[ccombMove10[x * 10 + mi] * 16 + s];
    wasm.buildP2(OFF_PRUN_P2B, OFF_EP_MOVE10, OFF_EP_SELF_SYM, OFF_CCOMB_CONJ, rootIdx);
    wasm.packBits();

    prunCpMp.fill(255);
    for (let cls = 0; cls < N_P2_CLS; cls++) {
      const dstB = cls * 24, srcC = cls * 1680;
      for (let cm = 0; cm < 70; cm++) {
        const srcCM = srcC + cm * 24;
        for (let mp = 0; mp < 24; mp++) { const v = prunP2A[srcCM + mp]; if (v < prunCpMp[dstB + mp]) prunCpMp[dstB + mp] = v; }
      }
    }

    // In-place premultiply fsMove & cpMove18 by N_TWIST: eliminates ALL mul(2187) from hot loops (ZERO extra RAM!)
    for (let i = 0; i < fsMove.length; i++) {
      const v = fsMove[i];
      fsMove[i] = ((((v >>> 4) * N_TWIST) << 4) | (v & 15)) >>> 0;
    }
    for (let i = 0; i < cpMove18.length; i++) {
      const v = cpMove18[i];
      cpMove18[i] = ((((v >>> 4) * N_TWIST) << 4) | (v & 15)) >>> 0;
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Ultra-Lean Zero-Trampoline Inline WebAssembly Engine (V14)
// ---------------------------------------------------------------------------

const G_WORK          = 0;
const G_VIEW_CAP      = 1;
const G_ADD_WORK      = 2;
const G_STOPPED       = 3;
const G_BEST_LEN      = 4;
const G_TARGET_MAX    = 5;
const G_D1            = 6;
const G_TAIL_K        = 7;
const G_PROVEN_OPT    = 8;
const G_SAVED_RLEN    = 9;
const G_OUT_RLEN      = 10;
const G_VALID_CP      = 11;
const G_VALID_MP      = 12;
const G_VALID_U4      = 13;
const G_VALID_D4      = 14;
const G_VALID_AX1     = 15;
const G_VALID_AX2     = 16;
const G_LEAF_CP_RDY   = 17;
const G_LEAF_AX1_RDY  = 18;
const G_LEAF_AX2_RDY  = 19;
const G_LEAF_EDGE_RDY = 20;
const G_Z_STOPPED     = 21;
const G_Z_SAVED_LEN   = 22;
const G_Z_OUT_LEN     = 23;
const G_STOP_AT_LEN   = 24;
const G_OPT_WORK      = 25;
const G_OPT_CAP       = 26;
const G_OPT_STOPPED   = 27;
const G_OPT_SAVED     = 28;
const G_OPT_OUT       = 29;
const G_D1_FLOOR      = 30;
const G_NUM_GLOBALS   = 31;

const F_ON_P2_PASS    = 0;
const F_ON_OPT_HIT    = 1;
const F_GET_SMALL_P1  = 2;
const F_INIT_LEAF_CP  = 3;
const F_INIT_LEAF_AX  = 4;
const F_INIT_LEAF_EDG = 5;
const F_PRE_PHASE2    = 6;
const F_DFS1          = 7;
const F_LEFT_MUL      = 8;
const F_CHECK_LEAF    = 9;
const F_Z_DFS         = 10;
const F_OPT_DEEP      = 11;
const F_OPT_SHALLOW   = 12;
const F_GET_GLOBAL    = 13;
const F_SET_GLOBAL    = 14;
const F_BFS07         = 15;
const F_BFS89         = 16;
const F_BUILD_CORNER  = 17;
const F_BUILD_P2      = 18;
const F_PACK_BITS     = 19;
const F_OPT9          = 20;
const F_OPT8          = 21;

function buildWasmEngine(imports: {
  onP2Pass: (len1: number, cpCls: number, cpS: number, mp: number, u4: number, d4: number, ec: number, dA: number) => void;
  onOptHit: (len: number) => number;
}) {
  const uleb = (v: number): number[] => { const out: number[] = []; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v); return out; };
  const sleb = (v: number): number[] => {
    const out: number[] = []; let more = true;
    while (more) { let b = v & 0x7f; v >>= 7; if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) more = false; else b |= 0x80; out.push(b); }
    return out;
  };
  const sec = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const str = (s: string): number[] => [s.length, ...Array.from(s, (c) => c.charCodeAt(0))];
  const I32 = 0x7f, VOID = 0x40;

  class Code {
    b: number[] = [];
    op(x: number): this { this.b.push(x); return this; }
    c(v: number): this { this.b.push(0x41, ...sleb(v)); return this; }
    lg(i: number): this { this.b.push(0x20, ...uleb(i)); return this; }
    ls(i: number): this { this.b.push(0x21, ...uleb(i)); return this; }
    lt(i: number): this { this.b.push(0x22, ...uleb(i)); return this; }
    gg(i: number): this { this.b.push(0x23, ...uleb(i)); return this; }
    gs(i: number): this { this.b.push(0x24, ...uleb(i)); return this; }
    ld8u(off = 0): this { this.b.push(0x2d, 0, ...uleb(off)); return this; }
    ld16s(off = 0): this { this.b.push(0x2e, 1, ...uleb(off)); return this; }
    ld16u(off = 0): this { this.b.push(0x2f, 1, ...uleb(off)); return this; }
    ld32(off = 0): this { this.b.push(0x28, 2, ...uleb(off)); return this; }
    st8(off = 0): this { this.b.push(0x3a, 0, ...uleb(off)); return this; }
    st16(off = 0): this { this.b.push(0x3b, 1, ...uleb(off)); return this; }
    st32(off = 0): this { this.b.push(0x36, 2, ...uleb(off)); return this; }
    ctz(): this { return this.op(0x68); }
    add(): this { return this.op(0x6a); }
    sub(): this { return this.op(0x6b); }
    mul(): this { return this.op(0x6c); }
    divu(): this { return this.op(0x6e); }
    and(): this { return this.op(0x71); }
    or(): this { return this.op(0x72); }
    xor(): this { return this.op(0x73); }
    shl(): this { return this.op(0x74); }
    shru(): this { return this.op(0x76); }
    eqz(): this { return this.op(0x45); }
    eq(): this { return this.op(0x46); }
    ne(): this { return this.op(0x47); }
    lts(): this { return this.op(0x48); }
    gts(): this { return this.op(0x4a); }
    les(): this { return this.op(0x4c); }
    ges(): this { return this.op(0x4e); }
    sel(): this { return this.op(0x1b); }
    blk(t = VOID): this { this.b.push(0x02, t); return this; }
    loop(t = VOID): this { this.b.push(0x03, t); return this; }
    if_(t = VOID): this { this.b.push(0x04, t); return this; }
    else_(): this { return this.op(0x05); }
    end(): this { return this.op(0x0b); }
    br(d: number): this { this.b.push(0x0c, ...uleb(d)); return this; }
    brIf(d: number): this { this.b.push(0x0d, ...uleb(d)); return this; }
    ret(): this { return this.op(0x0f); }
    call(f: number): this { this.b.push(0x10, ...uleb(f)); return this; }
    addWork(gIdx: number, n: number): this { return this.gg(gIdx).c(n).add().gs(gIdx); }
    prunHiVal(idxLoc: number): this {
      return this.lg(idxLoc).c(4).shru().c(2).shl().ld32(OFF_PRUN_HI).lg(idxLoc).c(15).and().c(1).shl().shru().c(3).and();
    }
    // Ultra-lean 8-bit byte-level bitset test (little-endian exact match, 2 fewer ops per check!)
    testBit8(bsBase: number, idxLoc: number): this {
      return this.lg(idxLoc).c(3).shru().ld8u(bsBase).lg(idxLoc).c(7).and().shru().c(1).and();
    }
    testBitVar8(bsBaseLoc: number, idxLoc: number): this {
      return this.lg(bsBaseLoc).lg(idxLoc).c(3).shru().add().ld8u(0).lg(idxLoc).c(7).and().shru().c(1).and();
    }
    cornerVal(cidxLoc: number): this {
      return this.lg(cidxLoc).c(1).shru().ld8u(OFF_PRUN_CORNER).lg(cidxLoc).c(1).and().c(2).shl().shru().c(15).and();
    }
    checkStopP1(): this {
      return this.gg(G_STOPPED).gg(G_PROVEN_OPT).or()
        .gg(G_D1).gg(G_TAIL_K).add().gg(G_BEST_LEN).ges().or()
        .gg(G_D1).gg(G_TARGET_MAX).gts().or();
    }
    finish(numLocals: number): number[] {
      const hdr = numLocals > 0 ? [1, ...uleb(numLocals), I32] : [0];
      return [...hdr, ...this.b, 0x0b];
    }
  }

  // F2: getSmallP1
  const fGetSmall = (() => {
    const w = new Code();
    w.lg(0).c(0x9e3779b1 | 0).mul().c(15).shru().c(SMALL_P1_MASK).and().ls(1);
    w.loop()
      .lg(1).c(2).shl().ld32(OFF_SMALL_P1_KEY).lt(2)
      .lg(0).eq().if_().lg(1).ld8u(OFF_SMALL_P1_VAL).ret().end()
      .lg(2).c(-1).eq().if_().c(7).ret().end()
      .lg(1).c(1).add().c(SMALL_P1_MASK).and().ls(1).br(0)
    .end().c(7);
    return w.finish(2);
  })();

  // F3: initLeafCp
  const fInitLeafCp = (() => {
    const w = new Code();
    w.gg(G_TAIL_K).c(48).mul().c(OFF_Z_CUBIE).add().ls(0).c(0).ls(1).c(0).ls(2);
    w.blk().loop()
      .lg(2).c(8).ges().brIf(1)
      .c(0).ls(4).lg(0).lg(2).add().ld8u(0).ls(5)
      .lg(2).c(1).add().ls(3)
      .blk().loop()
        .lg(3).c(8).ges().brIf(1)
        .lg(0).lg(3).add().ld8u(0).lg(5).lts().if_().lg(4).c(1).add().ls(4).end()
        .lg(3).c(1).add().ls(3).br(0)
      .end().end()
      .lg(1).lg(4).c(7).lg(2).sub().c(2).shl().ld32(OFF_FACT).mul().add().ls(1)
      .lg(2).c(1).add().ls(2).br(0)
    .end().end();
    w.lg(1).c(2).shl().ld32(OFF_CP_RAW2SYM).ls(6)
     .c(0).lg(6).c(4).shru().st32(OFF_CP_C_STK)
     .c(0).lg(6).c(15).and().st8(OFF_CP_S_STK)
     .c(0).gs(G_VALID_CP).c(1).gs(G_LEAF_CP_RDY);
    return w.finish(7);
  })();

  // F4: initLeafAx
  const fInitLeafAx = (() => {
    const w = new Code();
    w.gg(G_TAIL_K).c(48).mul().c(OFF_Z_CUBIE).add().ls(4);
    w.c(0).ls(5).blk().loop()
      .lg(5).c(8).ges().brIf(1)
      .lg(0).lg(5).add().ld8u(0).ls(6).lg(4).lg(5).add().ld8u(0).ls(7)
      .lg(4).lg(5).add().ld8u(8).lg(0).lg(5).add().ld8u(8).add().lg(0).lg(7).add().ld8u(8).sub().c(3).add().ls(8)
      .lg(8).c(3).ges().if_().lg(8).c(3).sub().ls(8).end()
      .lg(8).c(3).ges().if_().lg(8).c(3).sub().ls(8).end()
      .lg(6).lg(8).st8(OFF_TMP_ROT)
      .lg(5).c(1).add().ls(5).br(0)
    .end().end();
    w.c(0).ls(5).blk().loop()
      .lg(5).c(12).ges().brIf(1)
      .lg(0).lg(5).add().ld8u(16).ls(6).lg(4).lg(5).add().ld8u(16).ls(7)
      .lg(6).lg(0).lg(7).add().ld8u(16).st8(OFF_TMP_ROT + 16)
      .lg(6).lg(4).lg(5).add().ld8u(28).lg(0).lg(5).add().ld8u(28).xor().lg(0).lg(7).add().ld8u(28).xor().st8(OFF_TMP_ROT + 28)
      .lg(5).c(1).add().ls(5).br(0)
    .end().end();
    w.c(0).ls(9).c(0).ls(5).blk().loop().lg(5).c(7).ges().brIf(1).lg(9).c(3).mul().lg(5).ld8u(OFF_TMP_ROT).add().ls(9).lg(5).c(1).add().ls(5).br(0).end().end();
    w.c(0).ls(10).c(0).ls(5).blk().loop().lg(5).c(11).ges().brIf(1).lg(10).c(1).shl().lg(5).ld8u(OFF_TMP_ROT + 28).or().ls(10).lg(5).c(1).add().ls(5).br(0).end().end();
    w.c(0).ls(11).c(0).ls(12).c(11).ls(5).blk().loop()
      .lg(5).c(0).lts().brIf(1)
      .lg(5).ld8u(OFF_TMP_ROT + 16).c(8).ges().if_()
        .lg(12).c(1).add().ls(12)
        .lg(11).c(11).lg(5).sub().c(13).mul().lg(12).add().c(2).shl().ld32(OFF_CNK).add().ls(11)
      .end()
      .lg(5).c(1).sub().ls(5).br(0)
    .end().end();
    w.lg(11).c(11).shl().lg(10).or().c(2).shl().ld32(OFF_RAW2FS_SYM).ls(13)
     .lg(1).lg(9).st16(0).lg(2).lg(13).c(4).shru().st32(0).lg(3).lg(13).c(15).and().st8(0);
    return w.finish(10);
  })();

  // F5: initLeafEdges
  const fInitLeafEdges = (() => {
    const w = new Code();
    w.gg(G_TAIL_K).c(48).mul().c(OFF_Z_CUBIE + 16).add().ls(0);
    const emit4Perm = () => {
      w.c(0).ls(2).c(0).ls(6).blk().loop()
        .lg(6).c(4).ges().brIf(1).c(0).ls(8).lg(6).ld8u(OFF_TMP_ROT + 40).ls(5).lg(6).c(1).add().ls(7)
        .blk().loop().lg(7).c(4).ges().brIf(1).lg(7).ld8u(OFF_TMP_ROT + 40).lg(5).lts().if_().lg(8).c(1).add().ls(8).end().lg(7).c(1).add().ls(7).br(0).end().end()
        .lg(2).lg(8).c(3).lg(6).sub().c(2).shl().ld32(OFF_FACT).mul().add().ls(2).lg(6).c(1).add().ls(6).br(0)
      .end().end();
    };
    w.c(0).ls(1).c(0).ls(3).c(11).ls(4).blk().loop()
      .lg(4).c(0).lts().brIf(1)
      .lg(0).lg(4).add().ld8u(0).lt(5).c(8).ges().if_()
        .lg(3).c(1).add().ls(3).lg(1).c(11).lg(4).sub().c(13).mul().lg(3).add().c(2).shl().ld32(OFF_CNK).add().ls(1)
        .c(4).lg(3).sub().lg(5).c(8).sub().st8(OFF_TMP_ROT + 40)
      .end().lg(4).c(1).sub().ls(4).br(0)
    .end().end(); emit4Perm(); w.c(0).lg(1).c(24).mul().lg(2).add().st16(OFF_MP_STK);

    w.c(0).ls(1).c(0).ls(3).c(0).ls(4).blk().loop()
      .lg(4).c(12).ges().brIf(1)
      .lg(0).lg(4).add().ld8u(0).lt(5).c(4).lts().if_()
        .lg(3).c(1).add().ls(3).lg(1).lg(4).c(13).mul().lg(3).add().c(2).shl().ld32(OFF_CNK).add().ls(1)
        .lg(3).c(1).sub().lg(5).st8(OFF_TMP_ROT + 40)
      .end().lg(4).c(1).add().ls(4).br(0)
    .end().end(); emit4Perm(); w.c(0).lg(1).c(24).mul().lg(2).add().st16(OFF_U4_STK);

    w.c(0).ls(1).c(0).ls(3).c(0).ls(4).blk().loop()
      .lg(4).c(12).ges().brIf(1)
      .lg(0).lg(4).add().ld8u(0).lt(5).c(4).ges().lg(5).c(8).lts().and().if_()
        .lg(3).c(1).add().ls(3).lg(1).lg(4).c(13).mul().lg(3).add().c(2).shl().ld32(OFF_CNK).add().ls(1)
        .lg(3).c(1).sub().lg(5).c(4).sub().st8(OFF_TMP_ROT + 40)
      .end().lg(4).c(1).add().ls(4).br(0)
    .end().end(); emit4Perm(); w.c(0).lg(1).c(24).mul().lg(2).add().st16(OFF_D4_STK);

    w.c(0).gs(G_VALID_MP).c(0).gs(G_VALID_U4).c(0).gs(G_VALID_D4).c(1).gs(G_LEAF_EDGE_RDY);
    return w.finish(9);
  })();

  // F6: prePhase2 (uses premultiplied OFF_CP_MOVE18 -> divu(N_TWIST) on sync!)
  const fPrePhase2 = (() => {
    const w = new Code();
    w.gg(G_BEST_LEN).c(1).sub().gg(G_TAIL_K).sub().lt(2).gg(G_TARGET_MAX).lt(3).lg(2).lg(3).lts().sel().lg(0).sub().lt(1).c(0).lts().if_().ret().end();
    w.gg(G_LEAF_CP_RDY).eqz().if_().call(F_INIT_LEAF_CP).end();
    w.gg(G_LEAF_EDGE_RDY).eqz().if_().call(F_INIT_LEAF_EDG).end();

    w.gg(G_VALID_CP).ls(2).blk().loop()
      .lg(2).lg(0).ges().brIf(1).lg(2).ld8u(OFF_PATH).ls(3).lg(2).ld8u(OFF_CP_S_STK).ls(4)
      .lg(2).c(2).shl().ld32(OFF_CP_C_STK).c(72).mul().c(OFF_CP_MOVE18).add()
        .lg(4).c(18).mul().lg(3).add().ld8u(OFF_SYM_MOVE4).add().ld32(0).ls(5)
      .lg(2).c(1).add().c(2).shl().lg(5).c(4).shru().c(N_TWIST).divu().st32(OFF_CP_C_STK)
      .lg(2).c(1).add().lg(4).c(4).shl().lg(5).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(OFF_CP_S_STK)
      .lg(2).c(1).add().ls(2).br(0)
    .end().end().lg(0).gs(G_VALID_CP);

    w.gg(G_VALID_MP).ls(2).blk().loop()
      .lg(2).lg(0).ges().brIf(1)
      .lg(2).c(1).add().c(1).shl().lg(2).c(1).shl().ld16u(OFF_MP_STK).c(18).mul().lg(2).ld8u(OFF_PATH).add().c(1).shl().ld16u(OFF_FRTOBR_MOVE18).st16(OFF_MP_STK)
      .lg(2).c(1).add().ls(2).br(0)
    .end().end().lg(0).gs(G_VALID_MP);

    w.lg(0).c(2).shl().ld32(OFF_CP_C_STK).ls(6).lg(0).ld8u(OFF_CP_S_STK).ls(7).lg(0).c(1).shl().ld16u(OFF_MP_STK).ls(8)
     .lg(8).c(4).shl().lg(7).add().ld8u(OFF_MPERM_CONJ).ls(9)
     .lg(6).c(24).mul().lg(9).add().ld8u(OFF_PRUN_CP_MP).lg(1).gts().if_().ret().end();

    w.gg(G_VALID_U4).ls(2).blk().loop()
      .lg(2).lg(0).ges().brIf(1)
      .lg(2).c(1).add().c(1).shl().lg(2).c(1).shl().ld16u(OFF_U4_STK).c(18).mul().lg(2).ld8u(OFF_PATH).add().c(1).shl().ld16u(OFF_U4_MOVE18).st16(OFF_U4_STK)
      .lg(2).c(1).add().ls(2).br(0)
    .end().end().lg(0).gs(G_VALID_U4);

    w.lg(0).c(1).shl().ld16u(OFF_U4_STK).lt(10).c(24).divu().ld8u(OFF_U4_COMB_EC).ls(11)
     .lg(6).c(70).mul().lg(11).c(4).shl().lg(7).add().ld8u(OFF_ECOMB_CONJ).add().c(24).mul().lg(9).add().ld8u(OFF_PRUN_P2A).lt(12)
     .lg(1).gts().if_().ret().end();

    w.gg(G_VALID_D4).ls(2).blk().loop()
      .lg(2).lg(0).ges().brIf(1)
      .lg(2).c(1).add().c(1).shl().lg(2).c(1).shl().ld16u(OFF_D4_STK).c(18).mul().lg(2).ld8u(OFF_PATH).add().c(1).shl().ld16u(OFF_U4_MOVE18).st16(OFF_D4_STK)
      .lg(2).c(1).add().ls(2).br(0)
    .end().end().lg(0).gs(G_VALID_D4);

    w.lg(0).lg(6).lg(7).lg(8).lg(10).lg(0).c(1).shl().ld16u(OFF_D4_STK).lg(11).lg(12).call(F_ON_P2_PASS);
    return w.finish(13);
  })();

  // F7: dfs1 (ZERO mul 2187, pre-scaled byte bases, symMultT2, testBit8!)
  const fDfs1 = (() => {
    const w = new Code();
    const L_TB0 = 7, L_FSB0 = 8, L_FSSB0 = 9, L_NEXT_BASE = 10, L_NEXT_LEN = 11, L_K = 12, L_K0 = 13, L_FIRST_RES = 14;
    const L_REM1 = 15, L_M = 16, L_NTW0 = 17, L_FSV0 = 18, L_NFSC0 = 19, L_NFSS0 = 20, L_IDX0 = 21, L_BS = 22;
    const L_EFFMAX = 23, L_REMAFTER = 24, L_I = 25;
    const L_CP_RDY = 26, L_CPB = 27, L_CPS = 28, L_CPSB = 29;
    const L_AX1_RDY = 30, L_TB1 = 31, L_FSB1 = 32, L_FSS1 = 33, L_FSSB1 = 34;
    const L_AX2_RDY = 35, L_TB2 = 36, L_FSB2 = 37, L_FSS2 = 38, L_FSSB2 = 39;
    const L_NCPC = 40, L_NCPS = 41, L_NTW1 = 42, L_NFSC1 = 43, L_NFSS1 = 44, L_NTW2 = 45, L_NFSC2 = 46, L_NFSS2 = 47;
    const L_TMP = 48, L_TMP2 = 49, L_M12 = 50, L_D1 = 51, L_LW = 52, L_SM0 = 53, L_PR = 54;

    w.gg(G_STOPPED).gg(G_PROVEN_OPT).or().if_().ret().end();
    w.gg(G_BEST_LEN).c(25).lts()
      .gg(G_WORK).gg(G_VIEW_CAP).ges().gg(G_WORK).gg(G_ADD_WORK).ges().or().and()
      .if_()
        .c(1).gs(G_STOPPED)
        .gg(G_TAIL_K).eqz().if_()
          .lg(0).gs(G_OUT_RLEN)
          .c(0).ls(L_I).blk().loop().lg(L_I).lg(0).ges().brIf(1).lg(L_I).lg(L_I).ld8u(OFF_PATH).st8(OFF_OUT_RES).lg(L_I).c(1).add().ls(L_I).br(0).end().end()
        .end()
        .ret()
      .end();

    // Pre-scaled byte pointers (with table base offsets folded in!)
    w.lg(2).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB0)
     .lg(3).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB0)
     .lg(4).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_FSSB0)
     .lg(4).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM0)
     .lg(0).c(1).add().ls(L_D1);

    const clampAllValid = () => {
      w.gg(G_VALID_CP).lg(0).gts().if_().lg(0).gs(G_VALID_CP).end()
       .gg(G_VALID_MP).lg(0).gts().if_().lg(0).gs(G_VALID_MP).end()
       .gg(G_VALID_U4).lg(0).gts().if_().lg(0).gs(G_VALID_U4).end()
       .gg(G_VALID_D4).lg(0).gts().if_().lg(0).gs(G_VALID_D4).end()
       .gg(G_VALID_AX1).lg(0).gts().if_().lg(0).gs(G_VALID_AX1).end()
       .gg(G_VALID_AX2).lg(0).gts().if_().lg(0).gs(G_VALID_AX2).end();
    };

    // rem === 1
    w.lg(1).c(1).eq().if_()
      .addWork(G_WORK, 2)
      .lg(5).c(12).mul().c(OFF_NEXT1_LAST).add().lt(L_TMP).ld8u(0).ls(L_NEXT_LEN)
      .lg(L_TMP).c(1).add().ls(L_NEXT_BASE).c(0).ls(L_K)
      .lg(6).lg(0).gg(G_SAVED_RLEN).lts().and().if_()
        .lg(0).ld8u(OFF_SAVED_RES).ls(L_TMP)
        .blk().loop().lg(L_K).lg(L_NEXT_LEN).ges().brIf(1).lg(L_NEXT_BASE).lg(L_K).add().ld8u(0).lg(L_TMP).eq().brIf(1).lg(L_K).c(1).add().ls(L_K).br(0).end().end()
        .lg(L_K).lg(L_NEXT_LEN).lts().if_().lg(L_K).c(1).add().ls(L_K).end()
      .end()
      .blk().loop()
        .lg(L_K).lg(L_NEXT_LEN).ges().brIf(1)
        .lg(L_NEXT_BASE).lg(L_K).add().ld8u(0).ls(L_M).lg(L_K).c(1).add().ls(L_K)
        .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).brIf(0)
        .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).c(4).shru().brIf(0);
        clampAllValid();
        w.lg(0).lg(L_M).st8(OFF_PATH).addWork(G_WORK, 5).lg(L_D1).call(F_PRE_PHASE2)
         .checkStopP1().if_()
           .gg(G_STOPPED).gg(G_TAIL_K).eqz().and().gg(G_OUT_RLEN).eqz().and().if_()
             .lg(L_D1).gs(G_OUT_RLEN)
             .c(0).ls(L_I).blk().loop().lg(L_I).lg(L_D1).ges().brIf(1).lg(L_I).lg(L_I).ld8u(OFF_PATH).st8(OFF_OUT_RES).lg(L_I).c(1).add().ls(L_I).br(0).end().end()
           .end().ret()
         .end().br(0)
      .end().end().ret()
    .end();

    // rem >= 2
    w.lg(5).c(20).mul().c(OFF_NEXT1).add().lt(L_TMP).ld8u(0).ls(L_NEXT_LEN)
     .lg(L_TMP).c(1).add().ls(L_NEXT_BASE).lg(1).c(1).sub().ls(L_REM1).c(0).ls(L_K0).c(0).ls(L_FIRST_RES);
    w.lg(6).lg(0).gg(G_SAVED_RLEN).lts().and().if_()
      .lg(0).ld8u(OFF_SAVED_RES).ls(L_TMP)
      .blk().loop().lg(L_K0).lg(L_NEXT_LEN).ges().brIf(1).lg(L_NEXT_BASE).lg(L_K0).add().ld8u(0).lg(L_TMP).eq().brIf(1).lg(L_K0).c(1).add().ls(L_K0).br(0).end().end()
      .c(1).ls(L_FIRST_RES)
    .end();

    w.gg(G_BEST_LEN).c(1).sub().gg(G_TAIL_K).sub().lt(L_TMP).gg(G_TARGET_MAX).lt(L_TMP2).lg(L_TMP).lg(L_TMP2).lts().sel().ls(L_EFFMAX);
    const flushLw = () => { w.gg(G_WORK).lg(L_LW).add().gs(G_WORK).c(0).ls(L_LW); };

    const emitRecNoCross = (kBeforeIncLoc: number, needDiv: boolean) => {
      flushLw();
      w.lg(0).lg(L_M).st8(OFF_PATH);
      clampAllValid();
      w.lg(L_D1).lg(L_REM1).lg(L_NTW0);
      if (needDiv) w.lg(L_NFSC0).c(N_TWIST).divu();
      else w.lg(L_NFSC0);
      w.lg(L_NFSS0).c(1).shru().lg(L_M).c(3).divu()
       .lg(L_FIRST_RES).lg(kBeforeIncLoc).lg(L_K0).eq().and().call(F_DFS1)
       .checkStopP1().if_().ret().end();
    };

    // Fast path: effMax - 1 - depth > 9
    w.lg(L_EFFMAX).c(1).sub().lg(0).sub().c(9).gts().if_()
      .c(0).ls(L_LW)
      .lg(L_REM1).c(10).ges().if_()
        .lg(L_K0).ls(L_K).blk().loop()
          .lg(L_K).lg(L_NEXT_LEN).ges().brIf(1)
          .lg(L_NEXT_BASE).lg(L_K).add().ld8u(0).ls(L_M)
          .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).ls(L_NTW0)
          .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_FSV0)
          .lg(L_LW).c(1).add().ls(L_LW)
          .lg(L_FSV0).c(4).shru().ls(L_NFSC0)
          .lg(L_SM0).lg(L_FSV0).c(15).and().add().ld8u(0).ls(L_NFSS0);
          emitRecNoCross(L_K, true);
          w.lg(L_K).c(1).add().ls(L_K).br(0)
        .end().end(); flushLw(); w.ret()
      .end()

      // rem1 in 7..9 (ULTRA-TIGHT: ptr loop, zero L_LW in loop, folded offsets, single brIf(0)!)
      .lg(L_REM1).c(7).ges().if_()
        .c(OFF_IS_GE10).c(OFF_IS_GE9).c(OFF_IS_GE8).lg(L_REM1).c(8).eq().sel().lg(L_REM1).c(9).eq().sel().ls(L_BS)
        .lg(L_NEXT_BASE).lg(L_K0).add().lt(L_K).lt(L_TMP).ls(L_TMP2) // L_K=p, L_TMP=pMark, L_TMP2=p0
        .lg(L_NEXT_BASE).lg(L_NEXT_LEN).add().ls(L_NEXT_LEN).c(OFF_TWIST_CONJ).ls(L_NTW1)
        .blk().loop()
          .lg(L_K).lg(L_NEXT_LEN).ges().brIf(1)
          .lg(L_K).ld8u(0).ls(L_M).lg(L_K).c(1).add().ls(L_K)
          .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).ls(L_NTW0)
          .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_FSV0)
          .lg(L_FSV0).c(4).shru().ls(L_NFSC0)
          .lg(L_SM0).lg(L_FSV0).c(15).and().add().ld8u(0).ls(L_NFSS0)
          .lg(L_NFSC0).lg(L_NTW0).c(5).shl().lg(L_NFSS0).add().lg(L_NTW1).add().ld16u(0).add().ls(L_IDX0)
          .testBitVar8(L_BS, L_IDX0).brIf(0)
          // Survivor: flush lazy work = (p - pMark) * 3
          .gg(G_WORK).lg(L_K).lg(L_TMP).sub().c(3).mul().add().gs(G_WORK).lg(L_K).ls(L_TMP)
          .lg(0).lg(L_M).st8(OFF_PATH);
          clampAllValid();
          w.lg(L_D1).lg(L_REM1).lg(L_NTW0).lg(L_NFSC0).c(N_TWIST).divu()
           .lg(L_NFSS0).c(1).shru().lg(L_M).c(3).divu()
           .lg(L_FIRST_RES).lg(L_K).c(1).sub().lg(L_TMP2).eq().and().call(F_DFS1)
           .checkStopP1().if_().ret().end()
          .br(0)
        .end().end()
        .gg(G_WORK).lg(L_K).lg(L_TMP).sub().c(3).mul().add().gs(G_WORK).ret()
      .end()

      // rem1 <= 6
      .lg(L_K0).ls(L_K).blk().loop()
        .lg(L_K).lg(L_NEXT_LEN).ges().brIf(1)
        .lg(L_NEXT_BASE).lg(L_K).add().ld8u(0).ls(L_M).lg(L_K).c(1).add().ls(L_K)
        .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).ls(L_NTW0)
        .lg(L_REM1).c(4).les().if_().lg(L_NTW0).ld8u(OFF_TWIST_DIST_P1).lg(L_REM1).gts().brIf(1).end()
        .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_FSV0)
        .lg(L_FSV0).c(4).shru().lt(L_TMP2).c(N_TWIST).divu().ls(L_NFSC0).lg(L_LW).c(1).add().ls(L_LW)
        .lg(L_NFSC0).ld8u(OFF_FS_DIST_P1).lg(L_REM1).gts().brIf(0)
        .lg(L_SM0).lg(L_FSV0).c(15).and().add().ld8u(0).ls(L_NFSS0)
        .lg(L_TMP2).lg(L_NTW0).c(5).shl().lg(L_NFSS0).add().ld16u(OFF_TWIST_CONJ).add().ls(L_IDX0)
        .lg(L_LW).c(2).add().ls(L_LW)
        .testBit8(OFF_IS_GE8, L_IDX0).brIf(0)
        .lg(L_IDX0).call(F_GET_SMALL_P1).lg(L_REM1).gts().brIf(0)
        .lg(L_K).c(1).sub().ls(L_TMP);
        emitRecNoCross(L_TMP, false);
        w.br(0)
      .end().end(); flushLw(); w.ret()
    .end();

    // Cross-pruned path: remAfter <= 9
    w.c(OFF_IS_GE10).c(OFF_IS_GE9).c(OFF_IS_GE8).lg(L_REM1).c(8).eq().sel().lg(L_REM1).c(9).eq().sel().ls(L_BS)
     .c(0).ls(L_CP_RDY).c(0).ls(L_AX1_RDY).c(0).ls(L_AX2_RDY).c(0).ls(L_LW).lg(L_K0).ls(L_K);

    const emitSyncCp = () => {
      w.lg(L_CP_RDY).eqz().if_()
        .gg(G_LEAF_CP_RDY).eqz().if_().call(F_INIT_LEAF_CP).end()
        .gg(G_VALID_CP).lg(0).gts().if_().lg(0).gs(G_VALID_CP).end()
        .gg(G_VALID_CP).ls(L_I).blk().loop()
          .lg(L_I).lg(0).ges().brIf(1)
          .lg(L_I).ld8u(OFF_PATH).ls(L_M12).lg(L_I).ld8u(OFF_CP_S_STK).ls(L_TMP)
          .lg(L_I).c(2).shl().ld32(OFF_CP_C_STK).c(72).mul().c(OFF_CP_MOVE18).add()
            .lg(L_TMP).c(18).mul().lg(L_M12).add().ld8u(OFF_SYM_MOVE4).add().ld32(0).ls(L_TMP2)
          .lg(L_I).c(1).add().c(2).shl().lg(L_TMP2).c(4).shru().c(N_TWIST).divu().st32(OFF_CP_C_STK)
          .lg(L_I).c(1).add().lg(L_TMP).c(4).shl().lg(L_TMP2).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(OFF_CP_S_STK)
          .lg(L_I).c(1).add().ls(L_I).br(0)
        .end().end()
        .lg(0).gs(G_VALID_CP)
        .lg(0).c(2).shl().ld32(OFF_CP_C_STK).c(72).mul().c(OFF_CP_MOVE18).add().ls(L_CPB)
        .lg(0).ld8u(OFF_CP_S_STK).lt(L_CPS).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_CPSB)
        .lg(L_CPS).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_CPS)
        .c(1).ls(L_CP_RDY)
      .end();
    };

    const emitSyncAx = (
      rdyLoc: number, leafFlag: number, rotOff: number, validG: number,
      smOff: number, smAx4Off: number, twOff: number, fscOff: number, fssOff: number,
      tbLoc: number, fsbLoc: number, fssLoc: number, fssbLoc: number,
    ) => {
      w.lg(rdyLoc).eqz().if_()
        .gg(leafFlag).eqz().if_().c(rotOff).c(twOff).c(fscOff).c(fssOff).call(F_INIT_LEAF_AX).c(0).gs(validG).c(1).gs(leafFlag).end()
        .gg(validG).lg(0).gts().if_().lg(0).gs(validG).end()
        .gg(validG).ls(L_I).blk().loop()
          .lg(L_I).lg(0).ges().brIf(1)
          .lg(L_I).ld8u(OFF_PATH).ld8u(smOff).ls(L_M12).lg(L_I).ld8u(fssOff).ls(L_TMP)
          .lg(L_I).c(1).add().c(1).shl().lg(L_I).c(1).shl().ld16u(twOff).c(18).mul().lg(L_M12).add().c(1).shl().ld16u(OFF_TWIST_MOVE).st16(twOff)
          .lg(L_I).c(2).shl().ld32(fscOff).c(72).mul().c(OFF_FS_MOVE).add()
            .lg(L_TMP).c(18).mul().lg(L_M12).add().ld8u(OFF_SYM_MOVE4).add().ld32(0).ls(L_TMP2)
          .lg(L_I).c(1).add().c(2).shl().lg(L_TMP2).c(4).shru().c(N_TWIST).divu().st32(fscOff)
          .lg(L_I).c(1).add().lg(L_TMP).c(4).shl().lg(L_TMP2).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(fssOff)
          .lg(L_I).c(1).add().ls(L_I).br(0)
        .end().end()
        .lg(0).gs(validG)
        .lg(0).c(1).shl().ld16u(twOff).c(36).mul().c(OFF_TWIST_MOVE).add().ls(tbLoc)
        .lg(0).c(2).shl().ld32(fscOff).c(72).mul().c(OFF_FS_MOVE).add().ls(fsbLoc)
        .lg(0).ld8u(fssOff).lt(fssLoc).c(18).mul().c(smAx4Off).add().ls(fssbLoc)
        .lg(fssLoc).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(fssLoc)
        .c(1).ls(rdyLoc)
      .end();
    };

    w.blk().loop()
      .lg(L_K).lg(L_NEXT_LEN).ges().brIf(1)
      .lg(L_NEXT_BASE).lg(L_K).add().ld8u(0).ls(L_M).lg(L_K).c(1).add().ls(L_K)

      // ax0 (ZERO mul 2187, folded offsets!)
      .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).ls(L_NTW0)
      .lg(L_REM1).c(4).les().if_().lg(L_NTW0).ld8u(OFF_TWIST_DIST_P1).lg(L_REM1).gts().brIf(1).end()
      .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_FSV0)
      .lg(L_FSV0).c(4).shru().ls(L_NFSC0).lg(L_LW).c(1).add().ls(L_LW)
      .lg(L_REM1).c(6).les().if_().lg(L_NFSC0).c(N_TWIST).divu().ld8u(OFF_FS_DIST_P1).lg(L_REM1).gts().brIf(1).end()
      .lg(L_SM0).lg(L_FSV0).c(15).and().add().ld8u(0).ls(L_NFSS0)
      .lg(L_REM1).c(9).les().if_()
        .lg(L_NFSC0).lg(L_NTW0).c(5).shl().lg(L_NFSS0).add().ld16u(OFF_TWIST_CONJ).add().ls(L_IDX0)
        .lg(L_LW).c(2).add().ls(L_LW)
        .testBitVar8(L_BS, L_IDX0).brIf(1)
        .lg(L_REM1).c(6).les().if_().lg(L_IDX0).call(F_GET_SMALL_P1).lg(L_REM1).gts().brIf(2).end()
      .end()

      .gg(G_BEST_LEN).c(1).sub().gg(G_TAIL_K).sub().lt(L_TMP)
      .gg(G_TARGET_MAX).lt(L_TMP2)
      .lg(L_TMP).lg(L_TMP2).lts().sel().c(1).sub().lg(0).sub().ls(L_REMAFTER)

      // remAfter === 9: 3-way parallel branchless, folded offsets!
      .lg(L_REMAFTER).c(9).eq().if_();
        emitSyncAx(L_AX1_RDY, G_LEAF_AX1_RDY, OFF_ROT16, G_VALID_AX1, OFF_SYM_MOVE + 16 * 18, OFF_SYM_MOVE_AX1_4, OFF_TW1_STK, OFF_FSC1_STK, OFF_FSS1_STK, L_TB1, L_FSB1, L_FSS1, L_FSSB1);
        emitSyncAx(L_AX2_RDY, G_LEAF_AX2_RDY, OFF_ROT32, G_VALID_AX2, OFF_SYM_MOVE + 32 * 18, OFF_SYM_MOVE_AX2_4, OFF_TW2_STK, OFF_FSC2_STK, OFF_FSS2_STK, L_TB2, L_FSB2, L_FSS2, L_FSSB2);
        emitSyncCp();
        w.lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
         .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_TMP)
         .lg(L_TMP).c(4).shru().ls(L_NFSC1)
         .lg(L_FSS1).lg(L_TMP).c(15).and().add().ld8u(0).ls(L_NFSS1)
         .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().ld16u(OFF_TWIST_CONJ).add().ls(L_TMP2)
         .testBit8(OFF_IS_GE10, L_TMP2).ls(L_PR)

         .lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
         .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_TMP)
         .lg(L_TMP).c(4).shru().ls(L_NFSC2)
         .lg(L_FSS2).lg(L_TMP).c(15).and().add().ld8u(0).ls(L_NFSS2)
         .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().ld16u(OFF_TWIST_CONJ).add().ls(L_TMP2)
         .lg(L_PR).testBit8(OFF_IS_GE10, L_TMP2).or().ls(L_PR)

         .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_TMP)
         .lg(L_TMP).c(4).shru().ls(L_NCPC)
         .lg(L_CPS).lg(L_TMP).c(15).and().add().ld8u(0).ls(L_NCPS)
         .lg(L_NCPC).lg(L_NTW0).c(5).shl().lg(L_NCPS).add().ld16u(OFF_TWIST_CONJ).add().ls(L_TMP2)
         .lg(L_LW).c(5).add().ls(L_LW)
         .lg(L_PR).testBit8(OFF_IS_CORNER_GE10, L_TMP2).or().brIf(1)
      .else_();
        emitSyncCp();
        w.lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_TMP)
         .lg(L_TMP).c(4).shru().ls(L_NCPC)
         .lg(L_CPS).lg(L_TMP).c(15).and().add().ld8u(0).ls(L_NCPS)
         .lg(L_NCPC).lg(L_NTW0).c(5).shl().lg(L_NCPS).add().ld16u(OFF_TWIST_CONJ).add().ls(L_TMP2)
         .lg(L_LW).c(1).add().ls(L_LW)
         .lg(L_REMAFTER).c(8).eq().if_().testBit8(OFF_IS_CORNER_GE9, L_TMP2).brIf(2)
         .else_().cornerVal(L_TMP2).lg(L_REMAFTER).gts().brIf(2).end();

        emitSyncAx(L_AX1_RDY, G_LEAF_AX1_RDY, OFF_ROT16, G_VALID_AX1, OFF_SYM_MOVE + 16 * 18, OFF_SYM_MOVE_AX1_4, OFF_TW1_STK, OFF_FSC1_STK, OFF_FSS1_STK, L_TB1, L_FSB1, L_FSS1, L_FSSB1);
        w.lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
         .lg(L_REMAFTER).c(4).les().if_().lg(L_NTW1).ld8u(OFF_TWIST_DIST_OPT).lg(L_REMAFTER).gts().brIf(2).end()
         .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_TMP)
         .lg(L_TMP).c(4).shru().ls(L_NFSC1).lg(L_LW).c(1).add().ls(L_LW)
         .lg(L_REMAFTER).c(6).les().if_().lg(L_NFSC1).c(N_TWIST).divu().ld8u(OFF_FS_DIST_OPT).lg(L_REMAFTER).gts().brIf(2).end()
         .lg(L_FSS1).lg(L_TMP).c(15).and().add().ld8u(0).ls(L_NFSS1)
         .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().ld16u(OFF_TWIST_CONJ).add().ls(L_TMP2)
         .lg(L_LW).c(2).add().ls(L_LW)
         .lg(L_REMAFTER).c(8).eq().if_().testBit8(OFF_IS_GE9, L_TMP2).brIf(2)
         .else_()
           .testBit8(OFF_IS_GE8, L_TMP2).brIf(2)
           .lg(L_REMAFTER).c(7).lts().if_().lg(L_TMP2).call(F_GET_SMALL_P1).lg(L_REMAFTER).gts().brIf(3).end()
         .end();

        emitSyncAx(L_AX2_RDY, G_LEAF_AX2_RDY, OFF_ROT32, G_VALID_AX2, OFF_SYM_MOVE + 32 * 18, OFF_SYM_MOVE_AX2_4, OFF_TW2_STK, OFF_FSC2_STK, OFF_FSS2_STK, L_TB2, L_FSB2, L_FSS2, L_FSSB2);
        w.lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
         .lg(L_REMAFTER).c(4).les().if_().lg(L_NTW2).ld8u(OFF_TWIST_DIST_OPT).lg(L_REMAFTER).gts().brIf(2).end()
         .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_TMP)
         .lg(L_TMP).c(4).shru().ls(L_NFSC2).lg(L_LW).c(1).add().ls(L_LW)
         .lg(L_REMAFTER).c(6).les().if_().lg(L_NFSC2).c(N_TWIST).divu().ld8u(OFF_FS_DIST_OPT).lg(L_REMAFTER).gts().brIf(2).end()
         .lg(L_FSS2).lg(L_TMP).c(15).and().add().ld8u(0).ls(L_NFSS2)
         .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().ld16u(OFF_TWIST_CONJ).add().ls(L_TMP2)
         .lg(L_LW).c(2).add().ls(L_LW)
         .lg(L_REMAFTER).c(8).eq().if_().testBit8(OFF_IS_GE9, L_TMP2).brIf(2)
         .else_()
           .testBit8(OFF_IS_GE8, L_TMP2).brIf(2)
           .lg(L_REMAFTER).c(7).lts().if_().lg(L_TMP2).call(F_GET_SMALL_P1).lg(L_REMAFTER).gts().brIf(3).end()
         .end();
      w.end();

      flushLw();
      w.lg(0).lg(L_M).st8(OFF_PATH)
       .gg(G_VALID_MP).lg(0).gts().if_().lg(0).gs(G_VALID_MP).end()
       .gg(G_VALID_U4).lg(0).gts().if_().lg(0).gs(G_VALID_U4).end()
       .gg(G_VALID_D4).lg(0).gts().if_().lg(0).gs(G_VALID_D4).end()
       .lg(L_D1).c(2).shl().lg(L_NCPC).c(N_TWIST).divu().st32(OFF_CP_C_STK).lg(L_D1).lg(L_NCPS).c(1).shru().st8(OFF_CP_S_STK).lg(L_D1).gs(G_VALID_CP)
       .lg(L_D1).c(1).shl().lg(L_NTW1).st16(OFF_TW1_STK).lg(L_D1).c(2).shl().lg(L_NFSC1).c(N_TWIST).divu().st32(OFF_FSC1_STK).lg(L_D1).lg(L_NFSS1).c(1).shru().st8(OFF_FSS1_STK).lg(L_D1).gs(G_VALID_AX1)
       .lg(L_D1).c(1).shl().lg(L_NTW2).st16(OFF_TW2_STK).lg(L_D1).c(2).shl().lg(L_NFSC2).c(N_TWIST).divu().st32(OFF_FSC2_STK).lg(L_D1).lg(L_NFSS2).c(1).shru().st8(OFF_FSS2_STK).lg(L_D1).gs(G_VALID_AX2)
       .lg(L_D1).lg(L_REM1).lg(L_NTW0).lg(L_NFSC0).c(N_TWIST).divu().lg(L_NFSS0).c(1).shru().lg(L_M).c(3).divu()
       .lg(L_FIRST_RES).lg(L_K).c(1).sub().lg(L_K0).eq().and().call(F_DFS1)
       .checkStopP1().if_().ret().end()
      .br(0)
    .end().end();
    flushLw();
    return w.finish(49);
  })();

  // F8: leftMul (fully unrolled!)
  const fLeftMul = (() => {
    const w = new Code();
    w.lg(0).c(48).mul().c(OFF_Z_CUBIE).add().ls(3)
     .lg(1).c(48).mul().c(OFF_Z_CUBIE).add().ls(4)
     .lg(2).c(48).mul().c(OFF_MOVE_CUBIE).add().ls(5);
    for (let i = 0; i < 8; i++) {
      w.lg(3).ld8u(i).ls(6)
       .lg(4).lg(5).lg(6).add().ld8u(0).st8(i)
       .lg(5).lg(6).add().ld8u(8).lg(3).ld8u(8 + i).add().ls(7)
       .lg(4).lg(7).c(3).sub().lg(7).lg(7).c(3).ges().sel().st8(8 + i);
    }
    for (let i = 0; i < 12; i++) {
      w.lg(3).ld8u(16 + i).ls(6)
       .lg(4).lg(5).lg(6).add().ld8u(16).st8(16 + i)
       .lg(4).lg(5).lg(6).add().ld8u(28).lg(3).ld8u(28 + i).xor().st8(28 + i);
    }
    return w.finish(5);
  })();

  const LEAF_FACE_WORK = 6;

  // F9: runLeafMove(k:0, d1Target:1, m:2, tw:3, fsC:4, fsS:5, d1Min:6) -> void
  // Only invoked on the ~1-5% of face-merged leaves that survive P1 pruning!
  const fCheckLeaf = (() => {
    const w = new Code();
    // params: 0:k, 1:d1Target, 2:m, 3:tw, 4:fsC, 5:fsS, 6:d1Min
    // locals: 7:maxXY, 8:d1Max, 9:d1
    w.gg(G_BEST_LEN).c(1).sub().lg(0).sub().lt(7).c(0).lts().if_().ret().end();
    w.lg(6).lg(7).gts().if_().ret().end();

    w.lg(0).c(1).sub().lg(0).lg(2).call(F_LEFT_MUL);
    w.c(0).gs(G_LEAF_CP_RDY).c(0).gs(G_LEAF_AX1_RDY).c(0).gs(G_LEAF_AX2_RDY).c(0).gs(G_LEAF_EDGE_RDY)
     .c(0).gs(G_VALID_CP).c(0).gs(G_VALID_MP).c(0).gs(G_VALID_U4).c(0).gs(G_VALID_D4)
     .c(0).gs(G_VALID_AX1).c(0).gs(G_VALID_AX2).c(0).gs(G_SAVED_RLEN);

    w.lg(1).lg(7).lg(1).lg(7).lts().sel().ls(8).lg(6).ls(9);
    w.blk().loop()
      .lg(9).lg(8).gts().gg(G_PROVEN_OPT).or().brIf(1)
      .lg(9).lg(0).add().gg(G_BEST_LEN).ges().brIf(1)
      .lg(9).gs(G_D1)
      .gg(G_BEST_LEN).c(1).sub().lg(0).sub().gs(G_TARGET_MAX)
      .c(0).gs(G_STOPPED).c(0x7fffffff).gs(G_VIEW_CAP)
      .lg(9).eqz().if_().lg(3).eqz().lg(4).eqz().and().if_().c(0).call(F_PRE_PHASE2).end()
      .else_().c(0).lg(9).lg(3).lg(4).lg(5).c(6).c(0).call(F_DFS1).end()
      .gg(G_STOPPED).if_().c(1).gs(G_Z_STOPPED).ret().end()
      .gg(G_BEST_LEN).gg(G_STOP_AT_LEN).les().if_().ret().end()
      .lg(9).c(1).add().ls(9).br(0)
    .end().end();
    return w.finish(3);
  })();

  // F10: zDfs (Face-Merged + 4-Piece Delta Leaf Evaluation: 2x fewer raw2fsSym/isGe probes + 4-op updates!)
  const fZDfs = (() => {
    const w = new Code();
    // params: 0:step, 1:k, 2:d1Target, 3:lastFace, 4:resuming
    // locals: 5:src, 6:nb/srcTw, 7:nl/srcFl, 8:i/srcSm, 9:i0/startM, 10:fr/tw, 11:m/sm, 12:j/fl,
    //         13:tmp/fsV, 14:fsC, 15:fsS, 16:idx, 17:d1Min, 18:maxXY
    const saveZOutStep1 = () => {
      w.lg(0).c(1).add().gs(G_Z_OUT_LEN)
       .c(0).ls(12).blk().loop().lg(12).lg(0).gts().brIf(1).lg(12).lg(12).ld8u(OFF_Z_MOVES).st8(OFF_Z_OUT_RES).lg(12).c(1).add().ls(12).br(0).end().end();
    };

    w.gg(G_Z_STOPPED).gg(G_PROVEN_OPT).or().gg(G_BEST_LEN).gg(G_STOP_AT_LEN).les().or().if_().ret().end();
    w.gg(G_WORK).gg(G_ADD_WORK).ges().if_()
      .c(1).gs(G_Z_STOPPED).lg(0).gs(G_Z_OUT_LEN)
      .c(0).ls(12).blk().loop().lg(12).lg(0).ges().brIf(1).lg(12).lg(12).ld8u(OFF_Z_MOVES).st8(OFF_Z_OUT_RES).lg(12).c(1).add().ls(12).br(0).end().end()
      .ret()
    .end();

    // Leaf level: step === k - 1 -> Face-Merged (X and X' share exact P1 coords!) + 4-Piece Delta!
    w.lg(0).lg(1).c(1).sub().eq().if_()
      .c(0).ls(9)
      .lg(4).lg(0).gg(G_Z_SAVED_LEN).lts().and().if_().lg(0).ld8u(OFF_Z_SAVED_RES).ls(9).end()
      .lg(0).c(48).mul().c(OFF_Z_CUBIE).add().ls(5)
      // Precompute srcTw + d1[0..7] + d2[0..7] ONCE for parent
      .c(0).ls(6);
      for (let i = 0; i < 7; i++) {
        w.lg(5).ld8u(8 + i).ls(13)
         .lg(6).c(3).mul().lg(13).add().ls(6)
         .lg(5).ld8u(i).c(1).shl().ls(12)
         .lg(12).lg(13).c(i * 3).add().c(1).shl().ld16u(OFF_CO_D1).st16(OFF_LEAF_TMP)
         .lg(12).lg(13).c(i * 3).add().c(1).shl().ld16u(OFF_CO_D2).st16(OFF_LEAF_TMP + 16);
      }
      w.lg(5).ld8u(7).c(1).shl().ls(12)
       .lg(12).c(0).st16(OFF_LEAF_TMP)
       .lg(12).c(0).st16(OFF_LEAF_TMP + 16)
      // Precompute srcFl + srcSm + ebit[0..11] + fbit[0..11] ONCE for parent
       .c(0).ls(7).c(0).ls(8);
      for (let i = 0; i < 11; i++) {
        w.lg(5).ld8u(16 + i).ls(13)
         .lg(7).c(1).shl().lg(5).ld8u(28 + i).or().ls(7)
         .lg(8).lg(13).c(3).shru().c(i).shl().or().ls(8)
         .lg(13).c(1).shl().lt(12).c(1 << i).st16(OFF_LEAF_TMP + 32)
         .lg(12).c(1 << (10 - i)).st16(OFF_LEAF_TMP + 56);
      }
      w.lg(5).ld8u(27).ls(13)
       .lg(8).lg(13).c(3).shru().c(11).shl().or().ls(8)
       .lg(13).c(1).shl().lt(12).c(1 << 11).st16(OFF_LEAF_TMP + 32)
       .lg(12).c(0).st16(OFF_LEAF_TMP + 56);

      const emitFace = (
        face: number,
        emitCond: () => void,
        cD: [number, number, number, number], // byte offsets into OFF_LEAF_TMP for d1/d2 (0..14 = d1, 16..30 = d2)
        eIdx: [number, number, number, number],
        flipsEo: boolean,
      ) => {
        const m1 = face * 3, m2 = face * 3 + 2;
        emitCond();
        w.c(m2).lg(9).ges().and().if_().blk()
          // Budget check before evaluating face
          .gg(G_WORK).gg(G_ADD_WORK).ges().if_()
            .c(1).gs(G_Z_STOPPED)
            .lg(0).c(m1).c(m2).c(m1).lg(9).ges().sel().st8(OFF_Z_MOVES);
            saveZOutStep1();
            w.ret()
          .end()
          // tw = srcTw + 4 corner deltas
          .lg(6)
          .c(0).ld16s(OFF_LEAF_TMP + cD[0]).add()
          .c(0).ld16s(OFF_LEAF_TMP + cD[1]).add()
          .c(0).ld16s(OFF_LEAF_TMP + cD[2]).add()
          .c(0).ld16s(OFF_LEAF_TMP + cD[3]).add().ls(10)
          // sm = srcSm ^ 4 ebits
          .lg(8)
          .c(0).ld16u(OFF_LEAF_TMP + 32 + eIdx[0] * 2).xor()
          .c(0).ld16u(OFF_LEAF_TMP + 32 + eIdx[1] * 2).xor()
          .c(0).ld16u(OFF_LEAF_TMP + 32 + eIdx[2] * 2).xor()
          .c(0).ld16u(OFF_LEAF_TMP + 32 + eIdx[3] * 2).xor().ls(11);
        if (flipsEo) {
          w.lg(7)
           .c(0).ld16u(OFF_LEAF_TMP + 56 + eIdx[0] * 2).xor()
           .c(0).ld16u(OFF_LEAF_TMP + 56 + eIdx[1] * 2).xor()
           .c(0).ld16u(OFF_LEAF_TMP + 56 + eIdx[2] * 2).xor()
           .c(0).ld16u(OFF_LEAF_TMP + 56 + eIdx[3] * 2).xor().ls(12);
        } else {
          w.lg(7).ls(12);
        }
        // Lookup (fsC, fsS, idx) ONCE for both m1 and m2!
        w.lg(11).c(1).shl().ld16u(OFF_SLICE_MASK).c(11).shl().lg(12).or().c(2).shl().ld32(OFF_RAW2FS_SYM).ls(13)
         .lg(13).c(4).shru().ls(14).lg(13).c(15).and().ls(15)
         .lg(14).c(N_TWIST).mul().lg(10).c(4).shl().lg(15).add().c(1).shl().ld16u(OFF_TWIST_CONJ).add().ls(16)
         .addWork(G_WORK, LEAF_FACE_WORK)
         // Prune ONCE for both m1 and m2!
         .lg(2).c(9).eq().if_().testBit8(OFF_IS_GE10, 16).brIf(1).end()
         .lg(2).c(8).eq().if_().testBit8(OFF_IS_GE9, 16).brIf(1).end()
         .lg(2).c(7).les().if_()
           .testBit8(OFF_IS_GE8, 16).brIf(1)
           .lg(2).c(7).lts().if_().lg(16).call(F_GET_SMALL_P1).lg(2).gts().brIf(2).end()
         .end()
         // Survivor face (~1-5%): compute d1Min ONCE
         .gg(G_BEST_LEN).c(1).sub().lg(1).sub().lt(18).c(0).lts().brIf(0)
         .prunHiVal(16).lt(13).if_().lg(13).c(7).add().ls(17).else_().lg(16).call(F_GET_SMALL_P1).ls(17).end()
         .gg(G_D1_FLOOR).lg(17).gts().if_().gg(G_D1_FLOOR).ls(17).end()
         .lg(17).lg(2).gts().lg(17).lg(18).gts().or().brIf(0)
         // Run m1 = face*3 (if m1 >= startM)
         .c(m1).lg(9).ges().if_()
           .lg(0).c(m1).st8(OFF_Z_MOVES)
           .lg(1).lg(2).c(m1).lg(10).lg(14).lg(15).lg(17).call(F_CHECK_LEAF)
           .gg(G_Z_STOPPED).gg(G_BEST_LEN).gg(G_STOP_AT_LEN).les().or().if_()
             .gg(G_Z_OUT_LEN).eqz().if_(); saveZOutStep1(); w.end()
             .c(1).gs(G_Z_STOPPED).ret()
           .end()
           .gg(G_PROVEN_OPT).if_().ret().end()
         .end()
         // Run m2 = face*3 + 2
         .gg(G_WORK).gg(G_ADD_WORK).ges().if_()
           .c(1).gs(G_Z_STOPPED).lg(0).c(m2).st8(OFF_Z_MOVES);
           saveZOutStep1();
           w.ret()
         .end()
         .lg(0).c(m2).st8(OFF_Z_MOVES)
         .lg(1).lg(2).c(m2).lg(10).lg(14).lg(15).lg(17).call(F_CHECK_LEAF)
         .gg(G_Z_STOPPED).gg(G_BEST_LEN).gg(G_STOP_AT_LEN).les().or().if_()
           .gg(G_Z_OUT_LEN).eqz().if_(); saveZOutStep1(); w.end()
           .c(1).gs(G_Z_STOPPED).ret()
         .end()
         .gg(G_PROVEN_OPT).if_().ret().end()
        .end().end();
      };

      // Exact order: R(1), F(2), L(4), B(5)
      emitFace(1, () => w.lg(3).c(1).ne().lg(3).c(4).ne().and(), [16 + 0, 0 + 6, 0 + 8, 16 + 14], [0, 4, 8, 11], false);
      emitFace(2, () => w.lg(3).c(2).ne().lg(3).c(5).ne().and(), [0 + 0, 16 + 2, 16 + 8, 0 + 10], [1, 5, 8, 9], true);
      emitFace(4, () => w.lg(3).c(4).ne(),                        [0 + 2, 16 + 4, 16 + 10, 0 + 12], [2, 6, 9, 10], false);
      emitFace(5, () => w.lg(3).c(5).ne(),                        [0 + 4, 16 + 6, 16 + 12, 0 + 14], [3, 7, 10, 11], true);
      w.ret()
    .end();

    // Non-leaf level: step < k - 1
    w.lg(3).c(20).mul().c(OFF_NEXT1).add().lt(13).ld8u(0).ls(7).lg(13).c(1).add().ls(6)
     .c(0).ls(9).c(0).ls(10);
    w.lg(4).lg(0).gg(G_Z_SAVED_LEN).lts().and().if_()
      .lg(0).ld8u(OFF_Z_SAVED_RES).ls(13)
      .blk().loop().lg(9).lg(7).ges().brIf(1).lg(6).lg(9).add().ld8u(0).lg(13).eq().brIf(1).lg(9).c(1).add().ls(9).br(0).end().end()
      .c(1).ls(10)
    .end();
    w.lg(9).ls(8).blk().loop()
      .lg(8).lg(7).ges().brIf(1).lg(6).lg(8).add().ld8u(0).ls(11).lg(0).lg(11).st8(OFF_Z_MOVES)
      .lg(0).lg(0).c(1).add().lg(11).call(F_LEFT_MUL)
      .lg(0).c(1).add().lg(1).lg(2).lg(11).c(3).divu().lg(10).lg(8).lg(9).eq().and().call(F_Z_DFS)
      .gg(G_Z_STOPPED).if_().ret().end()
      .gg(G_PROVEN_OPT).gg(G_BEST_LEN).gg(G_STOP_AT_LEN).les().or().if_().ret().end()
      .lg(8).c(1).add().ls(8).br(0)
    .end().end();
    return w.finish(14);
  })();

  // F11: optDfsDeep (14 params, 2-stage rem1===9, folded offsets, ptr loop, zero L_LW in rem1===9!)
  const fOptDeep = (() => {
    const w = new Code();
    const L_NB = 14, L_NL = 15, L_REM1 = 16, L_P = 17, L_END = 18, L_I = 19;
    const L_TB0 = 20, L_FSB0 = 21, L_FSSB0 = 22, L_TB1 = 23, L_FSB1 = 24, L_FSSB1 = 25;
    const L_TB2 = 26, L_FSB2 = 27, L_FSSB2 = 28, L_CPB = 29, L_CPSB = 30;
    const L_M = 31, L_NTW0 = 32, L_NFSC0 = 33, L_NFSS0 = 34, L_NTW1 = 35, L_NFSC1 = 36, L_NFSS1 = 37;
    const L_NTW2 = 38, L_NFSC2 = 39, L_NFSS2 = 40, L_NCPC = 41, L_NCPS = 42, L_T1 = 43, L_T2 = 44, L_PR = 45, L_LW = 46;
    const L_SM0 = 47, L_SM1 = 48, L_SM2 = 49, L_SMC = 50;

    w.lg(1).c(10).eq().if_()
      .gg(G_OPT_STOPPED).if_().c(0).ret().end()
      .gg(G_OPT_WORK).gg(G_OPT_CAP).ges().if_()
        .c(1).gs(G_OPT_STOPPED).lg(0).gs(G_OPT_OUT)
        .c(0).ls(L_I).blk().loop().lg(L_I).lg(0).ges().brIf(1).lg(L_I).lg(L_I).ld8u(OFF_OPT_PATH).st8(OFF_OPT_OUT).lg(L_I).c(1).add().ls(L_I).br(0).end().end()
        .c(0).ret()
      .end()
    .end();

    w.lg(2).c(20).mul().c(OFF_NEXT1).add().lt(L_T1).ld8u(0).ls(L_NL).lg(L_T1).c(1).add().lt(L_NB).lg(L_NL).add().ls(L_END)
     .lg(1).c(1).sub().ls(L_REM1).c(0).ls(L_LW);

    // Pre-scaled byte pointers with table base offsets folded in!
    w.lg(3).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB0)
     .lg(4).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB0).lg(5).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_FSSB0).lg(5).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM0)
     .lg(6).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB1)
     .lg(7).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB1).lg(8).c(18).mul().c(OFF_SYM_MOVE_AX1_4).add().ls(L_FSSB1).lg(8).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM1)
     .lg(9).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB2)
     .lg(10).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB2).lg(11).c(18).mul().c(OFF_SYM_MOVE_AX2_4).add().ls(L_FSSB2).lg(11).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM2)
     .lg(12).c(72).mul().c(OFF_CP_MOVE18).add().ls(L_CPB).lg(13).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_CPSB).lg(13).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SMC);

    const flushOpt = () => { w.gg(G_OPT_WORK).lg(L_LW).add().gs(G_OPT_WORK).c(0).ls(L_LW); };
    const emitOptCall = (remVal: number, ntw0Shifted: boolean) => {
      w.lg(0).lg(L_M).st8(OFF_OPT_PATH)
       .lg(0).c(1).add().c(remVal).lg(L_M).c(3).divu();
      if (ntw0Shifted) w.lg(L_NTW0).c(5).shru();
      else w.lg(L_NTW0);
      w.lg(L_NFSC0).c(N_TWIST).divu().lg(L_NFSS0).c(1).shru()
       .lg(L_NTW1).lg(L_NFSC1).c(N_TWIST).divu().lg(L_NFSS1).c(1).shru()
       .lg(L_NTW2).lg(L_NFSC2).c(N_TWIST).divu().lg(L_NFSS2).c(1).shru()
       .lg(L_NCPC).c(N_TWIST).divu().lg(L_NCPS).c(1).shru()
       .call(F_OPT_DEEP).if_()
         .gg(G_OPT_WORK).lg(L_P).lg(L_NB).sub().c(6).mul().add().gs(G_OPT_WORK)
         .c(1).ret()
       .end();
    };

    // rem1 === 9 (2-stage: ax0 | ax1 -> corner | ax2; ptr loop, folded offsets, ZERO L_LW in loop, pre-shifted L_NTW0!)
    w.lg(L_REM1).c(9).eq().if_()
      .lg(L_NB).ls(L_P).blk().loop()
        .lg(L_P).lg(L_END).ges().brIf(1).lg(L_P).ld8u(0).ls(L_M).lg(L_P).c(1).add().ls(L_P)
        .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).c(5).shl().ls(L_NTW0)
        .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NFSC0).lg(L_SM0).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS0)
        .lg(L_NFSC0).lg(L_NTW0).lg(L_NFSS0).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .testBit8(OFF_IS_GE10, L_T2).ls(L_PR)

        .lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
        .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NFSC1).lg(L_SM1).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS1)
        .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .lg(L_PR).testBit8(OFF_IS_GE10, L_T2).or().brIf(0)

        .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NCPC).lg(L_SMC).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NCPS)
        .lg(L_NCPC).lg(L_NTW0).lg(L_NCPS).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .testBit8(OFF_IS_CORNER_GE10, L_T2).ls(L_PR)

        .lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
        .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NFSC2).lg(L_SM2).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS2)
        .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .lg(L_PR).testBit8(OFF_IS_GE10, L_T2).or().brIf(0);
        emitOptCall(9, true);
        w.br(0)
      .end().end()
      .gg(G_OPT_WORK).lg(L_NL).c(6).mul().add().gs(G_OPT_WORK).c(0).ret()
    .end();

    // rem1 === 8 (corner first -> 65.5% L2 prune, folded offsets, ptr loop, pre-shifted L_NTW0!)
    w.lg(L_REM1).c(8).eq().if_()
      .lg(L_NB).ls(L_P).blk().loop()
        .lg(L_P).lg(L_END).ges().brIf(1).lg(L_P).ld8u(0).ls(L_M).lg(L_P).c(1).add().ls(L_P)
        .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).c(5).shl().ls(L_NTW0)
        .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NCPC).lg(L_SMC).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NCPS)
        .lg(L_NCPC).lg(L_NTW0).lg(L_NCPS).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .lg(L_LW).c(1).add().ls(L_LW).testBit8(OFF_IS_CORNER_GE9, L_T2).brIf(0)

        .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NFSC0).lg(L_SM0).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS0)
        .lg(L_NFSC0).lg(L_NTW0).lg(L_NFSS0).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .lg(L_LW).c(3).add().ls(L_LW).testBit8(OFF_IS_GE9, L_T2).brIf(0)

        .lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
        .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NFSC1).lg(L_SM1).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS1)
        .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .lg(L_LW).c(3).add().ls(L_LW).testBit8(OFF_IS_GE9, L_T2).brIf(0)

        .lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
        .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
        .lg(L_T1).c(4).shru().ls(L_NFSC2).lg(L_SM2).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS2)
        .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
        .lg(L_LW).c(3).add().ls(L_LW).testBit8(OFF_IS_GE9, L_T2).brIf(0);
        w.lg(0).lg(L_M).st8(OFF_OPT_PATH)
         .lg(0).c(1).add().c(8).lg(L_M).c(3).divu()
         .lg(L_NTW0).c(5).shru().lg(L_NFSC0).c(N_TWIST).divu().lg(L_NFSS0).c(1).shru()
         .lg(L_NTW1).lg(L_NFSC1).c(N_TWIST).divu().lg(L_NFSS1).c(1).shru()
         .lg(L_NTW2).lg(L_NFSC2).c(N_TWIST).divu().lg(L_NFSS2).c(1).shru()
         .lg(L_NCPC).c(N_TWIST).divu().lg(L_NCPS).c(1).shru()
         .call(F_OPT_DEEP).if_().c(1).ret().end()
        .br(0)
      .end().end(); flushOpt(); w.c(0).ret()
    .end();

    // rem1 === 0
    w.lg(L_REM1).eqz().if_()
      .addWork(G_OPT_WORK, 1)
      .lg(L_NB).ls(L_P).blk().loop()
        .lg(L_P).lg(L_END).ges().brIf(1).lg(L_P).ld8u(0).ls(L_M).lg(L_P).c(1).add().ls(L_P)
        .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).brIf(0)
        .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).c(4).shru().brIf(0)
        .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).c(4).shru().brIf(0)
        .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).c(4).shru().brIf(0)
        .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).c(4).shru().brIf(0)
        .lg(0).lg(L_M).st8(OFF_OPT_PATH).lg(0).c(1).add().call(F_ON_OPT_HIT).if_().c(1).ret().end()
        .br(0)
      .end().end().c(0).ret()
    .end();

    // rem1 <= 7
    w.lg(L_NB).ls(L_P).blk().loop()
      .lg(L_P).lg(L_END).ges().brIf(1).lg(L_P).ld8u(0).ls(L_M).lg(L_P).c(1).add().ls(L_P)
      .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).ls(L_NTW0)
      .lg(L_REM1).c(4).les().if_().lg(L_NTW0).ld8u(OFF_TWIST_DIST_OPT).lg(L_REM1).gts().brIf(1).end()
      .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NCPC).lg(L_SMC).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NCPS)
      .lg(L_NCPC).lg(L_NTW0).c(5).shl().lg(L_NCPS).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
      .lg(L_LW).c(1).add().ls(L_LW).cornerVal(L_T2).lg(L_REM1).gts().brIf(0)
      .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC0).lg(L_LW).c(1).add().ls(L_LW)
      .lg(L_REM1).c(6).les().if_().lg(L_NFSC0).c(N_TWIST).divu().ld8u(OFF_FS_DIST_OPT).lg(L_REM1).gts().brIf(1).end()
      .lg(L_SM0).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS0)
      .lg(L_NFSC0).lg(L_NTW0).c(5).shl().lg(L_NFSS0).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
      .lg(L_LW).c(2).add().ls(L_LW).testBit8(OFF_IS_GE8, L_T2).brIf(0)
      .lg(L_REM1).c(7).lts().if_().lg(L_T2).call(F_GET_SMALL_P1).lg(L_REM1).gts().brIf(1).end()
      .lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
      .lg(L_REM1).c(4).les().if_().lg(L_NTW1).ld8u(OFF_TWIST_DIST_OPT).lg(L_REM1).gts().brIf(1).end()
      .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC1).lg(L_LW).c(1).add().ls(L_LW)
      .lg(L_REM1).c(6).les().if_().lg(L_NFSC1).c(N_TWIST).divu().ld8u(OFF_FS_DIST_OPT).lg(L_REM1).gts().brIf(1).end()
      .lg(L_SM1).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS1)
      .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
      .lg(L_LW).c(2).add().ls(L_LW).testBit8(OFF_IS_GE8, L_T2).brIf(0)
      .lg(L_REM1).c(7).lts().if_().lg(L_T2).call(F_GET_SMALL_P1).lg(L_REM1).gts().brIf(1).end()
      .lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
      .lg(L_REM1).c(4).les().if_().lg(L_NTW2).ld8u(OFF_TWIST_DIST_OPT).lg(L_REM1).gts().brIf(1).end()
      .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC2).lg(L_LW).c(1).add().ls(L_LW)
      .lg(L_REM1).c(6).les().if_().lg(L_NFSC2).c(N_TWIST).divu().ld8u(OFF_FS_DIST_OPT).lg(L_REM1).gts().brIf(1).end()
      .lg(L_SM2).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS2)
      .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().ld16u(OFF_TWIST_CONJ).add().ls(L_T2)
      .lg(L_LW).c(2).add().ls(L_LW).testBit8(OFF_IS_GE8, L_T2).brIf(0)
      .lg(L_REM1).c(7).lts().if_().lg(L_T2).call(F_GET_SMALL_P1).lg(L_REM1).gts().brIf(1).end();
      w.lg(0).lg(L_M).st8(OFF_OPT_PATH).lg(0).c(1).add().lg(L_REM1).lg(L_M).c(3).divu()
       .lg(L_NTW0).lg(L_NFSC0).c(N_TWIST).divu().lg(L_NFSS0).c(1).shru()
       .lg(L_NTW1).lg(L_NFSC1).c(N_TWIST).divu().lg(L_NFSS1).c(1).shru()
       .lg(L_NTW2).lg(L_NFSC2).c(N_TWIST).divu().lg(L_NFSS2).c(1).shru()
       .lg(L_NCPC).c(N_TWIST).divu().lg(L_NCPS).c(1).shru()
       .call(F_OPT_DEEP).if_().c(1).ret().end().br(0)
    .end().end(); flushOpt(); w.c(0);
    return w.finish(37);
  })();

  // F12: optDfsShallow
  const fOptShallow = (() => {
    const w = new Code();
    const L_NB = 4, L_NL = 5, L_K = 6, L_K0 = 7, L_FR = 8, L_D1 = 9, L_R1 = 10;
    const L_TB0 = 11, L_FSB0 = 12, L_FSS0 = 13, L_FSSB0 = 14;
    const L_TB1 = 15, L_FSB1 = 16, L_FSS1 = 17, L_FSSB1 = 18;
    const L_TB2 = 19, L_FSB2 = 20, L_FSS2 = 21, L_FSSB2 = 22;
    const L_CPB = 23, L_CPS = 24, L_CPSB = 25, L_M = 26, L_T1 = 27;

    w.lg(1).c(10).eq().if_()
      .lg(0).lg(2)
      .lg(0).c(1).shl().ld16u(OFF_O_TW0).lg(0).c(2).shl().ld32(OFF_O_FSC0).lg(0).ld8u(OFF_O_FSS0)
      .lg(0).c(1).shl().ld16u(OFF_O_TW1).lg(0).c(2).shl().ld32(OFF_O_FSC1).lg(0).ld8u(OFF_O_FSS1)
      .lg(0).c(1).shl().ld16u(OFF_O_TW2).lg(0).c(2).shl().ld32(OFF_O_FSC2).lg(0).ld8u(OFF_O_FSS2)
      .lg(0).c(2).shl().ld32(OFF_O_CPC).lg(0).ld8u(OFF_O_CPS)
      .call(F_OPT9).ret()
    .end();
    w.lg(1).c(10).lts().if_()
      .lg(0).lg(1).lg(2)
      .lg(0).c(1).shl().ld16u(OFF_O_TW0).lg(0).c(2).shl().ld32(OFF_O_FSC0).lg(0).ld8u(OFF_O_FSS0)
      .lg(0).c(1).shl().ld16u(OFF_O_TW1).lg(0).c(2).shl().ld32(OFF_O_FSC1).lg(0).ld8u(OFF_O_FSS1)
      .lg(0).c(1).shl().ld16u(OFF_O_TW2).lg(0).c(2).shl().ld32(OFF_O_FSC2).lg(0).ld8u(OFF_O_FSS2)
      .lg(0).c(2).shl().ld32(OFF_O_CPC).lg(0).ld8u(OFF_O_CPS)
      .call(F_OPT_DEEP).ret()
    .end();
    w.gg(G_OPT_STOPPED).if_().c(0).ret().end();
    w.lg(2).c(20).mul().c(OFF_NEXT1).add().lt(L_T1).ld8u(0).ls(L_NL).lg(L_T1).c(1).add().ls(L_NB).c(0).ls(L_K0).c(0).ls(L_FR);
    w.lg(3).lg(0).gg(G_OPT_SAVED).lts().and().if_()
      .lg(0).ld8u(OFF_OPT_SAVED).ls(L_T1)
      .blk().loop().lg(L_K0).lg(L_NL).ges().brIf(1).lg(L_NB).lg(L_K0).add().ld8u(0).lg(L_T1).eq().brIf(1).lg(L_K0).c(1).add().ls(L_K0).br(0).end().end()
      .c(1).ls(L_FR)
    .end();

    w.lg(0).c(1).add().ls(L_D1).lg(1).c(1).sub().ls(L_R1)
     .lg(0).c(1).shl().ld16u(OFF_O_TW0).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB0)
     .lg(0).c(2).shl().ld32(OFF_O_FSC0).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB0).lg(0).ld8u(OFF_O_FSS0).lt(L_FSS0).c(18).mul().ls(L_FSSB0).lg(L_FSS0).c(4).shl().ls(L_FSS0)
     .lg(0).c(1).shl().ld16u(OFF_O_TW1).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB1)
     .lg(0).c(2).shl().ld32(OFF_O_FSC1).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB1).lg(0).ld8u(OFF_O_FSS1).lt(L_FSS1).c(18).mul().ls(L_FSSB1).lg(L_FSS1).c(4).shl().ls(L_FSS1)
     .lg(0).c(1).shl().ld16u(OFF_O_TW2).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB2)
     .lg(0).c(2).shl().ld32(OFF_O_FSC2).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB2).lg(0).ld8u(OFF_O_FSS2).lt(L_FSS2).c(18).mul().ls(L_FSSB2).lg(L_FSS2).c(4).shl().ls(L_FSS2)
     .lg(0).c(2).shl().ld32(OFF_O_CPC).c(72).mul().c(OFF_CP_MOVE18).add().ls(L_CPB).lg(0).ld8u(OFF_O_CPS).lt(L_CPS).c(18).mul().ls(L_CPSB).lg(L_CPS).c(4).shl().ls(L_CPS);

    w.lg(L_K0).ls(L_K).blk().loop()
      .lg(L_K).lg(L_NL).ges().brIf(1).lg(L_NB).lg(L_K).add().ld8u(0).ls(L_M)
      .lg(L_D1).c(1).shl().lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).st16(OFF_O_TW0)
      .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(OFF_SYM_MOVE4).add().ld32(0).ls(L_T1)
      .lg(L_D1).c(2).shl().lg(L_T1).c(4).shru().c(N_TWIST).divu().st32(OFF_O_FSC0).lg(L_D1).lg(L_FSS0).lg(L_T1).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(OFF_O_FSS0)
      .lg(L_D1).c(1).shl().lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).st16(OFF_O_TW1)
      .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(OFF_SYM_MOVE_AX1_4).add().ld32(0).ls(L_T1)
      .lg(L_D1).c(2).shl().lg(L_T1).c(4).shru().c(N_TWIST).divu().st32(OFF_O_FSC1).lg(L_D1).lg(L_FSS1).lg(L_T1).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(OFF_O_FSS1)
      .lg(L_D1).c(1).shl().lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).st16(OFF_O_TW2)
      .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(OFF_SYM_MOVE_AX2_4).add().ld32(0).ls(L_T1)
      .lg(L_D1).c(2).shl().lg(L_T1).c(4).shru().c(N_TWIST).divu().st32(OFF_O_FSC2).lg(L_D1).lg(L_FSS2).lg(L_T1).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(OFF_O_FSS2)
      .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(OFF_SYM_MOVE4).add().ld32(0).ls(L_T1)
      .lg(L_D1).c(2).shl().lg(L_T1).c(4).shru().c(N_TWIST).divu().st32(OFF_O_CPC).lg(L_D1).lg(L_CPS).lg(L_T1).c(15).and().add().ld8u(OFF_SYM_MULT_T2).c(1).shru().st8(OFF_O_CPS)
      .addWork(G_OPT_WORK, 3).lg(0).lg(L_M).st8(OFF_OPT_PATH)
      .lg(L_D1).lg(L_R1).lg(L_M).c(3).divu().lg(L_FR).lg(L_K).lg(L_K0).eq().and().call(F_OPT_SHALLOW).if_().c(1).ret().end()
      .gg(G_OPT_STOPPED).if_().c(0).ret().end()
      .lg(L_K).c(1).add().ls(L_K).br(0)
    .end().end().c(0);
    return w.finish(24);
  })();

  const fGetG = (() => { const w = new Code(); for (let i = 0; i < G_NUM_GLOBALS; i++) w.lg(0).c(i).eq().if_().gg(i).ret().end(); w.c(0); return w.finish(0); })();
  const fSetG = (() => { const w = new Code(); for (let i = 0; i < G_NUM_GLOBALS; i++) w.lg(0).c(i).eq().if_().lg(1).gs(i).ret().end(); return w.finish(0); })();

  // F15: bfs07
  const fBfs07 = (() => {
    const w = new Code();
    w.c(OFF_PRUN_P2A).ls(0).c(OFF_PRUN_P2B).ls(1).lg(0).c(0).st32(0).c(1).ls(2).c(0).ls(3);
    const emitInsSmall = (idxLoc: number) => {
      w.lg(idxLoc).c(0x9e3779b1 | 0).mul().c(15).shru().c(SMALL_P1_MASK).and().ls(22);
      w.blk().loop().lg(22).c(2).shl().ld32(OFF_SMALL_P1_KEY).c(-1).eq().brIf(1).lg(22).c(1).add().c(SMALL_P1_MASK).and().ls(22).br(0).end().end();
      w.lg(22).c(2).shl().lg(idxLoc).st32(OFF_SMALL_P1_KEY).lg(22).lg(4).st8(OFF_SMALL_P1_VAL);
    };
    w.blk().loop()
      .lg(3).c(7).gts().brIf(1)
      .lg(3).c(1).add().ls(4).c(0).ls(5).lg(3).c(7).lts().ls(6).lg(4).c(8).eq().ls(7)
      .c(0).ls(8).blk().loop()
        .lg(8).lg(2).ges().brIf(1)
        .lg(0).lg(8).c(2).shl().add().ld32(0).ls(9)
        .lg(9).c(N_TWIST).divu().lt(10).c(18).mul().ls(12).lg(9).lg(10).c(N_TWIST).mul().sub().ls(11)
        .c(0).ls(13).blk().loop()
          .lg(13).c(18).ges().brIf(1)
          .lg(12).lg(13).add().c(2).shl().ld32(OFF_FS_MOVE).ls(14)
          .lg(14).c(4).shru().lt(15).c(N_TWIST).mul().ls(17)
          .lg(14).c(15).and().c(18).mul().lg(13).add().c(N_TWIST).mul().lg(11).add().c(1).shl().ld16u(OFF_TMC).ls(16)
          .lg(17).lg(16).add().ls(18)
          .lg(18).c(4).shru().c(2).shl().ls(19).lg(18).c(15).and().c(1).shl().ls(20)
          .lg(19).ld32(OFF_PRUN_HI).lt(21).lg(20).shru().c(3).and().c(3).eq().if_()
            .lg(19).lg(21).c(3).lg(20).shl().c(-1).xor().and().lg(7).lg(20).shl().or().st32(OFF_PRUN_HI)
            .lg(6).if_().lg(1).lg(5).c(2).shl().add().lg(18).st32(0).lg(5).c(1).add().ls(5).end()
            .lg(4).c(6).les().if_(); emitInsSmall(18); w.end()
            .lg(15).c(1).shl().ld16u(OFF_FS_SELF_SYM).lt(23).c(1).ne().if_()
              .c(1).ls(24).blk().loop()
                .lg(24).c(16).ges().brIf(1)
                .lg(23).lg(24).shru().c(1).and().if_()
                  .lg(17).lg(16).c(4).shl().lg(24).add().c(1).shl().ld16u(OFF_TWIST_CONJ).add().ls(25)
                  .lg(25).c(4).shru().c(2).shl().ls(19).lg(25).c(15).and().c(1).shl().ls(20)
                  .lg(19).ld32(OFF_PRUN_HI).lt(21).lg(20).shru().c(3).and().c(3).eq().if_()
                    .lg(19).lg(21).c(3).lg(20).shl().c(-1).xor().and().lg(7).lg(20).shl().or().st32(OFF_PRUN_HI)
                    .lg(6).if_().lg(1).lg(5).c(2).shl().add().lg(25).st32(0).lg(5).c(1).add().ls(5).end()
                    .lg(4).c(6).les().if_(); emitInsSmall(25); w.end()
                  .end()
                .end().lg(24).c(1).add().ls(24).br(0)
              .end().end()
            .end()
          .end().lg(13).c(1).add().ls(13).br(0)
        .end().end().lg(8).c(1).add().ls(8).br(0)
      .end().end()
      .lg(0).ls(22).lg(1).ls(0).lg(22).ls(1).lg(5).ls(2).lg(3).c(1).add().ls(3).br(0)
    .end().end();
    return w.finish(26);
  })();

  // F16: bfs89
  const fBfs89 = (() => {
    const w = new Code();
    w.c(0).ls(0).blk().loop()
      .lg(0).c(N_FS_CLS).ges().brIf(1)
      .lg(0).c(N_TWIST).mul().lt(1).c(N_TWIST).add().ls(2).c(0).ls(6)
      .lg(1).c(4).shru().ls(3).lg(2).c(1).sub().c(4).shru().ls(4)
      .blk().loop()
        .lg(3).lg(4).gts().brIf(1)
        .lg(3).c(2).shl().ld32(OFF_PRUN_HI).lt(21).lg(21).c(1).shru().c(-1).xor().and().c(0x55555555).and().ls(5)
        .lg(5).if_()
          .lg(3).c(4).shl().lg(1).lts().if_().lg(5).c(-1).lg(1).c(15).and().c(1).shl().shl().and().ls(5).end()
          .lg(3).lg(4).eq().if_().lg(2).c(15).and().lt(21).if_().lg(5).c(1).lg(21).c(1).shl().shl().c(1).sub().and().ls(5).end().end()
          .blk().loop()
            .lg(5).eqz().brIf(1).lg(5).ctz().ls(7)
            .lg(6).c(1).shl().lg(3).c(4).shl().lg(7).c(1).shru().add().lg(1).sub().c(1).shl().st16(OFF_PRUN_P2A)
            .lg(6).c(1).add().ls(6).lg(5).lg(5).c(1).sub().and().ls(5).br(0)
          .end().end()
        .end().lg(3).c(1).add().ls(3).br(0)
      .end().end()
      .lg(6).if_()
        .lg(0).c(18).mul().ls(10)
        .lg(6).c(1).shl().c(OFF_PRUN_P2A).add().ls(6) // pEnd byte pointer!
        .c(0).ls(9).blk().loop()
          .lg(9).c(18).ges().brIf(1)
          .lg(10).lg(9).add().c(2).shl().ld32(OFF_FS_MOVE).ls(11)
          .lg(11).c(4).shru().lt(12).c(N_TWIST).mul().ls(13)
          .lg(11).c(15).and().c(18).mul().lg(9).add().c(N_TWIST * 2).mul().c(OFF_TMC).add().ls(14)
          .lg(12).c(1).shl().ld16u(OFF_FS_SELF_SYM).ls(15)
          .lg(15).c(1).eq().if_()
            .c(OFF_PRUN_HI).ls(23)
            .c(OFF_PRUN_P2A).ls(16).blk().loop()
              .lg(16).lg(6).ges().brIf(1)
              .lg(14).lg(16).ld16u(0).add().ld16u(0).lg(13).add().ls(18)
              .lg(18).c(2).shru().lg(23).add().ls(19)
              .c(1).lg(18).c(3).and().c(1).shl().shl().ls(20)
              .lg(19).lg(19).ld8u(0).lt(21).lg(21).c(1).shru().lg(21).and().lg(20).and().xor().st8(0)
              .lg(16).c(2).add().ls(16).br(0)
            .end().end()
          .else_()
            .c(OFF_PRUN_P2A).ls(16).blk().loop()
              .lg(16).lg(6).ges().brIf(1)
              .lg(14).lg(16).ld16u(0).add().ld16u(0).lt(17).lg(13).add().ls(18)
              .lg(18).c(2).shru().ls(19).lg(18).c(3).and().c(1).shl().ls(20)
              .lg(19).ld8u(OFF_PRUN_HI).lt(21).lg(20).shru().c(3).and().c(3).eq().if_()
                .lg(19).lg(21).c(1).lg(20).shl().xor().st8(OFF_PRUN_HI)
                .c(1).ls(22).blk().loop()
                  .lg(22).c(16).ges().brIf(1)
                  .lg(15).lg(22).shru().c(1).and().if_()
                    .lg(13).lg(17).c(4).shl().lg(22).add().c(1).shl().ld16u(OFF_TWIST_CONJ).add().ls(23)
                    .lg(23).c(2).shru().ls(19).lg(23).c(3).and().c(1).shl().ls(20)
                    .lg(19).ld8u(OFF_PRUN_HI).lt(21).lg(20).shru().c(3).and().c(3).eq().if_()
                      .lg(19).lg(21).c(1).lg(20).shl().xor().st8(OFF_PRUN_HI)
                    .end()
                  .end().lg(22).c(1).add().ls(22).br(0)
                .end().end()
              .end().lg(16).c(2).add().ls(16).br(0)
            .end().end()
          .end().lg(9).c(1).add().ls(9).br(0)
        .end().end()
      .end().lg(0).c(1).add().ls(0).br(0)
    .end().end();
    return w.finish(24);
  })();

  // F17: buildCorner
  const fBuildCorner = (() => {
    const w = new Code();
    const QOFF = OFF_IS_GE10;
    w.c(0).ls(0).blk().loop().lg(0).c(N_CORNER).ges().brIf(1).lg(0).c(-1).st32(OFF_PRUN_P2A).lg(0).c(4).add().ls(0).br(0).end().end();
    w.c(0).c(0).st8(OFF_PRUN_P2A).c(0).c(0).st32(QOFF).c(0).ls(3).c(1).ls(4).c(1).ls(19).c(0).ls(1);
    w.blk().loop()
      .lg(1).c(7).gts().brIf(1).lg(1).c(1).add().ls(2).lg(4).ls(5)
      .blk().loop()
        .lg(3).lg(5).ges().brIf(1).lg(3).c(2).shl().ld32(QOFF).ls(6).lg(3).c(1).add().ls(3)
        .lg(6).c(N_TWIST).divu().lt(7).c(18).mul().ls(9).lg(6).lg(7).c(N_TWIST).mul().sub().ls(8)
        .c(0).ls(10).blk().loop()
          .lg(10).c(18).ges().brIf(1)
          .lg(9).lg(10).add().c(2).shl().ld32(OFF_CP_MOVE18).ls(11)
          .lg(11).c(4).shru().lt(12).c(N_TWIST).mul().ls(13)
          .lg(11).c(15).and().c(18).mul().lg(10).add().c(N_TWIST).mul().lg(8).add().c(1).shl().ld16u(OFF_TMC).ls(14)
          .lg(13).lg(14).add().ls(15)
          .lg(15).ld8u(OFF_PRUN_P2A).c(255).eq().if_()
            .lg(15).lg(2).st8(OFF_PRUN_P2A).lg(19).c(1).add().ls(19)
            .lg(1).c(7).lts().if_().lg(4).c(2).shl().lg(15).st32(QOFF).lg(4).c(1).add().ls(4).end()
            .lg(12).c(1).shl().ld16u(OFF_CP_SELF_SYM).lt(16).c(1).ne().if_()
              .c(1).ls(17).blk().loop()
                .lg(17).c(16).ges().brIf(1)
                .lg(16).lg(17).shru().c(1).and().if_()
                  .lg(13).lg(14).c(4).shl().lg(17).add().c(1).shl().ld16u(OFF_TWIST_CONJ).add().ls(18)
                  .lg(18).ld8u(OFF_PRUN_P2A).c(255).eq().if_()
                    .lg(18).lg(2).st8(OFF_PRUN_P2A).lg(19).c(1).add().ls(19)
                    .lg(1).c(7).lts().if_().lg(4).c(2).shl().lg(18).st32(QOFF).lg(4).c(1).add().ls(4).end()
                  .end()
                .end().lg(17).c(1).add().ls(17).br(0)
              .end().end()
            .end()
          .end().lg(10).c(1).add().ls(10).br(0)
        .end().end().br(0)
      .end().end().lg(1).c(1).add().ls(1).br(0)
    .end().end();

    w.blk().loop()
      .lg(19).c(N_CORNER).ges().lg(1).c(12).ges().or().brIf(1)
      .c(0).ls(20).lg(1).c(1).add().ls(2)
      .c(0).ls(7).blk().loop()
        .lg(7).c(N_P2_CLS).ges().brIf(1).lg(7).c(N_TWIST).mul().ls(21).lg(7).c(18).mul().ls(9)
        .c(0).ls(10).blk().loop()
          .lg(10).c(18).ges().brIf(1).lg(9).lg(10).add().c(2).shl().ld32(OFF_CP_MOVE18).ls(11)
          .lg(10).c(2).shl().lg(11).c(4).shru().c(N_TWIST).mul().st32(OFF_O_FSC0)
          .lg(10).c(2).shl().lg(11).c(15).and().c(18).mul().lg(10).add().c(N_TWIST).mul().st32(OFF_O_FSC1)
          .lg(10).c(1).add().ls(10).br(0)
        .end().end()
        .c(0).ls(8).blk().loop()
          .lg(8).c(N_TWIST).ges().brIf(1)
          .lg(21).lg(8).add().lt(6).ld8u(OFF_PRUN_P2A).c(255).eq().if_()
            .c(0).ls(10).blk().loop()
              .lg(10).c(18).ges().brIf(1)
              .lg(10).c(2).shl().ld32(OFF_O_FSC0).lg(10).c(2).shl().ld32(OFF_O_FSC1).lg(8).add().c(1).shl().ld16u(OFF_TMC).add()
                .ld8u(OFF_PRUN_P2A).lg(1).eq().if_().lg(6).lg(2).st8(OFF_PRUN_P2A).lg(20).c(1).add().ls(20).br(2).end()
              .lg(10).c(1).add().ls(10).br(0)
            .end().end()
          .end().lg(8).c(1).add().ls(8).br(0)
        .end().end().lg(7).c(1).add().ls(7).br(0)
      .end().end()
      .lg(20).eqz().brIf(1).lg(19).lg(20).add().ls(19).lg(1).c(1).add().ls(1).br(0)
    .end().end();

    w.c(0).ls(0).blk().loop()
      .lg(0).c(CORNER_BIT_WORDS).ges().brIf(1).c(0).ls(24).c(0).ls(25).c(0).ls(10)
      .blk().loop()
        .lg(10).c(32).ges().brIf(1).lg(0).c(5).shl().lg(10).add().ls(6)
        .lg(6).c(N_CORNER).lts().if_()
          .lg(6).ld8u(OFF_PRUN_P2A).ls(22)
          .lg(6).c(1).add().c(N_CORNER).lts().if_().lg(6).c(1).add().ld8u(OFF_PRUN_P2A).ls(23).else_().c(0).ls(23).end()
          .lg(6).c(1).shru().lg(22).lg(23).c(4).shl().or().st8(OFF_PRUN_CORNER)
          .lg(22).c(9).ges().if_().lg(24).c(1).lg(10).shl().or().ls(24).lg(22).c(10).ges().if_().lg(25).c(1).lg(10).shl().or().ls(25).end().end()
          .lg(23).c(9).ges().if_().lg(24).c(1).lg(10).c(1).add().shl().or().ls(24).lg(23).c(10).ges().if_().lg(25).c(1).lg(10).c(1).add().shl().or().ls(25).end().end()
        .end().lg(10).c(2).add().ls(10).br(0)
      .end().end()
      .lg(0).c(2).shl().lg(24).st32(OFF_IS_CORNER_GE9).lg(0).c(2).shl().lg(25).st32(OFF_IS_CORNER_GE10)
      .lg(0).c(1).add().ls(0).br(0)
    .end().end();
    return w.finish(26);
  })();

  // F18: buildP2
  const fBuildP2 = (() => {
    const w = new Code();
    const N = N_P2_CLS * 70 * 24, QOFF = OFF_IS_GE10;
    w.c(0).ls(5).blk().loop().lg(5).c(N).ges().brIf(1).lg(0).lg(5).add().c(-1).st32(0).lg(5).c(4).add().ls(5).br(0).end().end();
    w.lg(0).lg(4).add().c(0).st8(0).c(0).lg(4).st32(QOFF).c(0).ls(6).c(1).ls(7).c(1).ls(8).c(0).ls(9);
    w.blk().loop()
      .lg(9).c(9).gts().lg(6).lg(7).ges().or().brIf(1).lg(9).c(1).add().ls(10).lg(7).ls(11).lg(9).c(9).lts().ls(12)
      .blk().loop()
        .lg(6).lg(11).ges().brIf(1).lg(6).c(2).shl().ld32(QOFF).ls(13).lg(6).c(1).add().ls(6)
        .lg(13).c(1680).divu().lt(14).c(10).mul().ls(18).lg(13).lg(14).c(1680).mul().sub().ls(15)
        .lg(15).c(24).divu().ls(16).lg(15).lg(16).c(24).mul().sub().ls(17)
        .c(0).ls(19).blk().loop()
          .lg(19).c(10).ges().brIf(1)
          .lg(1).lg(18).lg(19).add().c(2).shl().add().ld32(0).ls(20)
          .lg(20).c(4).shru().ls(21).lg(20).c(15).and().c(10).mul().lg(19).add().ls(22)
          .lg(22).c(70).mul().lg(16).add().ld8u(OFF_CMC).ls(23)
          .lg(22).c(24).mul().lg(17).add().ld8u(OFF_MMC).ls(24)
          .lg(21).c(70).mul().lg(23).add().c(24).mul().lg(24).add().ls(25)
          .lg(0).lg(25).add().ld8u(0).c(255).eq().if_()
            .lg(0).lg(25).add().lg(10).st8(0).lg(8).c(1).add().ls(8)
            .lg(12).if_().lg(7).c(2).shl().lg(25).st32(QOFF).lg(7).c(1).add().ls(7).end()
            .lg(2).lg(21).c(1).shl().add().ld16u(0).lt(26).c(1).ne().if_()
              .c(1).ls(27).blk().loop()
                .lg(27).c(16).ges().brIf(1)
                .lg(26).lg(27).shru().c(1).and().if_()
                  .lg(21).c(70).mul().lg(3).lg(23).c(4).shl().lg(27).add().add().ld8u(0).add().c(24).mul()
                    .lg(24).c(4).shl().lg(27).add().ld8u(OFF_MPERM_CONJ).add().ls(28)
                  .lg(0).lg(28).add().ld8u(0).c(255).eq().if_()
                    .lg(0).lg(28).add().lg(10).st8(0).lg(8).c(1).add().ls(8)
                    .lg(12).if_().lg(7).c(2).shl().lg(28).st32(QOFF).lg(7).c(1).add().ls(7).end()
                  .end()
                .end().lg(27).c(1).add().ls(27).br(0)
              .end().end()
            .end()
          .end().lg(19).c(1).add().ls(19).br(0)
        .end().end().br(0)
      .end().end().lg(9).c(1).add().ls(9).br(0)
    .end().end();

    w.blk().loop()
      .lg(8).c(N).ges().lg(9).c(20).ges().or().brIf(1).c(0).ls(29).lg(9).c(1).add().ls(10)
      .c(0).ls(14).blk().loop()
        .lg(14).c(N_P2_CLS).ges().brIf(1).lg(14).c(1680).mul().ls(30).lg(14).c(10).mul().ls(18)
        .c(0).ls(19).blk().loop()
          .lg(19).c(10).ges().brIf(1).lg(1).lg(18).lg(19).add().c(2).shl().add().ld32(0).ls(20)
          .lg(19).c(2).shl().lg(20).c(4).shru().c(1680).mul().st32(OFF_O_FSC0)
          .lg(19).c(2).shl().lg(20).c(15).and().c(10).mul().lg(19).add().st32(OFF_O_FSC1)
          .lg(19).c(1).add().ls(19).br(0)
        .end().end()
        .c(0).ls(16).blk().loop()
          .lg(16).c(70).ges().brIf(1).lg(30).lg(16).c(24).mul().add().ls(31)
          .c(0).ls(17).blk().loop()
            .lg(17).c(24).ges().brIf(1).lg(31).lg(17).add().ls(13)
            .lg(0).lg(13).add().ld8u(0).c(255).eq().if_()
              .c(0).ls(19).blk().loop()
                .lg(19).c(10).ges().brIf(1).lg(19).c(2).shl().ld32(OFF_O_FSC1).ls(22)
                .lg(0).lg(19).c(2).shl().ld32(OFF_O_FSC0).lg(22).c(70).mul().lg(16).add().ld8u(OFF_CMC).c(24).mul().add()
                  .lg(22).c(24).mul().lg(17).add().ld8u(OFF_MMC).add().add().ld8u(0).lg(9).eq().if_()
                    .lg(0).lg(13).add().lg(10).st8(0).lg(29).c(1).add().ls(29).br(2)
                  .end().lg(19).c(1).add().ls(19).br(0)
              .end().end()
            .end().lg(17).c(1).add().ls(17).br(0)
          .end().end().lg(16).c(1).add().ls(16).br(0)
        .end().end().lg(14).c(1).add().ls(14).br(0)
      .end().end().lg(29).eqz().brIf(1).lg(8).lg(29).add().ls(8).lg(9).c(1).add().ls(9).br(0)
    .end().end();
    return w.finish(27);
  })();

  // F19: packBits
  const fPackBits = (() => {
    const w = new Code();
    const pack16 = (loc: number) => {
      w.lg(loc).lg(loc).c(1).shru().or().c(0x33333333).and().ls(loc)
       .lg(loc).lg(loc).c(2).shru().or().c(0x0f0f0f0f).and().ls(loc)
       .lg(loc).lg(loc).c(4).shru().or().c(0x00ff00ff).and().ls(loc)
       .lg(loc).lg(loc).c(8).shru().or().c(0x0000ffff).and().ls(loc);
    };
    w.c(0).ls(0).blk().loop()
      .lg(0).c(BITSET_WORDS).ges().brIf(1)
      .lg(0).c(3).shl().ld32(OFF_PRUN_HI).ls(1)
      .lg(0).c(3).shl().c(4).add().ld32(OFF_PRUN_HI).ls(2)
      .lg(1).lg(1).c(1).shru().and().c(0x55555555).and().ls(3); pack16(3);
      w.lg(2).lg(2).c(1).shru().and().c(0x55555555).and().ls(4); pack16(4);
      w.lg(0).c(2).shl().lg(3).lg(4).c(16).shl().or().st32(OFF_IS_GE10)
      .lg(1).c(1).shru().c(0x55555555).and().ls(3); pack16(3);
      w.lg(2).c(1).shru().c(0x55555555).and().ls(4); pack16(4);
      w.lg(0).c(2).shl().lg(3).lg(4).c(16).shl().or().st32(OFF_IS_GE9)
      .lg(1).lg(1).c(1).shru().or().c(0x55555555).and().ls(3); pack16(3);
      w.lg(2).lg(2).c(1).shru().or().c(0x55555555).and().ls(4); pack16(4);
      w.lg(0).c(2).shl().lg(3).lg(4).c(16).shl().or().st32(OFF_IS_GE8)
      .lg(0).c(1).add().ls(0).br(0)
    .end().end();
    return w.finish(5);
  })();


  // F20: opt9 (dedicated rem===10 -> rem1===9: 2-stage ax0|ax1 -> corner|ax2, ZERO spills, calls F_OPT8 without divu for ax1/ax2!)
  const fOpt9 = (() => {
    const w = new Code();
    // params: 0:depth, 1:last, 2:tw0, 3:fsC0, 4:fsS0, 5:tw1, 6:fsC1, 7:fsS1, 8:tw2, 9:fsC2, 10:fsS2, 11:cpC, 12:cpS (13 params -> type 11)
    const L_NB = 13, L_NL = 14, L_P = 15, L_END = 16, L_I = 17;
    const L_TB0 = 18, L_FSB0 = 19, L_FSSB0 = 20, L_SM0 = 21;
    const L_TB1 = 22, L_FSB1 = 23, L_FSSB1 = 24, L_SM1 = 25;
    const L_TB2 = 26, L_FSB2 = 27, L_FSSB2 = 28, L_SM2 = 29;
    const L_CPB = 30, L_CPSB = 31, L_SMC = 32;
    const L_M = 33, L_NTW0 = 34, L_NFSC0 = 35, L_NFSS0 = 36, L_NTW1 = 37, L_NFSC1 = 38, L_NFSS1 = 39;
    const L_NTW2 = 40, L_NFSC2 = 41, L_NFSS2 = 42, L_NCPC = 43, L_NCPS = 44, L_T1 = 45, L_T2 = 46, L_PR = 47, L_GE10 = 48, L_TC = 49;

    w.gg(G_OPT_STOPPED).if_().c(0).ret().end()
     .gg(G_OPT_WORK).gg(G_OPT_CAP).ges().if_()
       .c(1).gs(G_OPT_STOPPED).lg(0).gs(G_OPT_OUT)
       .c(0).ls(L_I).blk().loop().lg(L_I).lg(0).ges().brIf(1).lg(L_I).lg(L_I).ld8u(OFF_OPT_PATH).st8(OFF_OPT_OUT).lg(L_I).c(1).add().ls(L_I).br(0).end().end()
       .c(0).ret()
     .end();

    w.lg(1).c(20).mul().c(OFF_NEXT1).add().lt(L_T1).ld8u(0).ls(L_NL).lg(L_T1).c(1).add().lt(L_NB).lg(L_NL).add().ls(L_END)
     .lg(2).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB0)
     .lg(3).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB0).lg(4).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_FSSB0).lg(4).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM0)
     .lg(5).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB1)
     .lg(6).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB1).lg(7).c(18).mul().c(OFF_SYM_MOVE_AX1_4).add().ls(L_FSSB1).lg(7).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM1)
     .lg(8).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB2)
     .lg(9).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB2).lg(10).c(18).mul().c(OFF_SYM_MOVE_AX2_4).add().ls(L_FSSB2).lg(10).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM2)
     .lg(11).c(72).mul().c(OFF_CP_MOVE18).add().ls(L_CPB).lg(12).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_CPSB).lg(12).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SMC)
     .c(OFF_IS_GE10).ls(L_GE10).c(OFF_TWIST_CONJ).ls(L_TC);

    w.lg(L_NB).ls(L_P).blk().loop()
      .lg(L_P).lg(L_END).ges().brIf(1).lg(L_P).ld8u(0).ls(L_M).lg(L_P).c(1).add().ls(L_P)
      .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).c(5).shl().ls(L_NTW0)
      .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC0).lg(L_SM0).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS0)
      .lg(L_NFSC0).lg(L_NTW0).lg(L_NFSS0).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .testBitVar8(L_GE10, L_T2).ls(L_PR)

      .lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
      .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC1).lg(L_SM1).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS1)
      .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .lg(L_PR).testBitVar8(L_GE10, L_T2).or().brIf(0)

      .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NCPC).lg(L_SMC).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NCPS)
      .lg(L_NCPC).lg(L_NTW0).lg(L_NCPS).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .testBit8(OFF_IS_CORNER_GE10, L_T2).ls(L_PR)

      .lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
      .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC2).lg(L_SM2).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS2)
      .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .lg(L_PR).testBitVar8(L_GE10, L_T2).or().brIf(0)

      // Pass L_NFSC1 & L_NFSC2 RAW (premultiplied) -> fOpt8 only divu(2187) lazily if reached!
      .lg(0).lg(L_M).st8(OFF_OPT_PATH)
      .lg(0).c(1).add().lg(L_M).c(3).divu()
      .lg(L_NTW0).c(5).shru().lg(L_NFSC0).c(N_TWIST).divu().lg(L_NFSS0).c(1).shru()
      .lg(L_NTW1).lg(L_NFSC1).lg(L_NFSS1).c(1).shru()
      .lg(L_NTW2).lg(L_NFSC2).lg(L_NFSS2).c(1).shru()
      .lg(L_NCPC).c(N_TWIST).divu().lg(L_NCPS).c(1).shru()
      .call(F_OPT8).if_()
        .gg(G_OPT_WORK).lg(L_P).lg(L_NB).sub().c(6).mul().add().gs(G_OPT_WORK)
        .c(1).ret()
      .end()
      .br(0)
    .end().end()
    .gg(G_OPT_WORK).lg(L_NL).c(6).mul().add().gs(G_OPT_WORK).c(0);
    return w.finish(37);
  })();

  // F21: opt8 (dedicated rem===9 -> rem1===8: lazy ax1/ax2 init + lazy L_LW + minimal live regs!)
  const fOpt8 = (() => {
    const w = new Code();
    // params: 0:depth, 1:last, 2:tw0, 3:fsC0, 4:fsS0, 5:tw1, 6:fsB1Raw, 7:fsS1, 8:tw2, 9:fsB2Raw, 10:fsS2, 11:cpC, 12:cpS
    const L_NB = 13, L_NL = 14, L_P = 15, L_END = 16;
    const L_TB0 = 17, L_FSB0 = 18, L_FSSB0 = 19, L_SM0 = 20, L_CPB = 21, L_CPSB = 22, L_SMC = 23;
    const L_AX1_RDY = 24, L_TB1 = 25, L_FSB1 = 26, L_FSSB1 = 27, L_SM1 = 28;
    const L_AX2_RDY = 29, L_TB2 = 30, L_FSB2 = 31, L_FSSB2 = 32, L_SM2 = 33;
    const L_M = 34, L_NTW0 = 35, L_NFSC0 = 36, L_NFSS0 = 37, L_NTW1 = 38, L_NFSC1 = 39, L_NFSS1 = 40;
    const L_NTW2 = 41, L_NFSC2 = 42, L_NFSS2 = 43, L_NCPC = 44, L_NCPS = 45, L_T1 = 46, L_T2 = 47, L_LW = 48, L_GE9 = 49, L_TC = 50;

    w.lg(1).c(20).mul().c(OFF_NEXT1).add().lt(L_T1).ld8u(0).ls(L_NL).lg(L_T1).c(1).add().lt(L_NB).lg(L_NL).add().ls(L_END)
     .lg(2).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB0)
     .lg(3).c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB0).lg(4).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_FSSB0).lg(4).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM0)
     .lg(11).c(72).mul().c(OFF_CP_MOVE18).add().ls(L_CPB).lg(12).c(18).mul().c(OFF_SYM_MOVE4).add().ls(L_CPSB).lg(12).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SMC)
     .c(0).ls(L_AX1_RDY).c(0).ls(L_AX2_RDY).lg(L_NL).ls(L_LW).c(OFF_IS_GE9).ls(L_GE9).c(OFF_TWIST_CONJ).ls(L_TC);

    w.lg(L_NB).ls(L_P).blk().loop()
      .lg(L_P).lg(L_END).ges().brIf(1).lg(L_P).ld8u(0).ls(L_M).lg(L_P).c(1).add().ls(L_P)
      .lg(L_TB0).lg(L_M).c(1).shl().add().ld16u(0).c(5).shl().ls(L_NTW0)
      .lg(L_CPB).lg(L_CPSB).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NCPC).lg(L_SMC).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NCPS)
      .lg(L_NCPC).lg(L_NTW0).lg(L_NCPS).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .testBit8(OFF_IS_CORNER_GE9, L_T2).brIf(0)

      .lg(L_FSB0).lg(L_FSSB0).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC0).lg(L_SM0).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS0)
      .lg(L_NFSC0).lg(L_NTW0).lg(L_NFSS0).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .lg(L_LW).c(3).add().ls(L_LW).testBitVar8(L_GE9, L_T2).brIf(0)

      // Lazy ax1 init (skipped on 60% of calls!)
      .lg(L_AX1_RDY).eqz().if_()
        .lg(5).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB1)
        .lg(6).c(N_TWIST).divu().c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB1)
        .lg(7).c(18).mul().c(OFF_SYM_MOVE_AX1_4).add().ls(L_FSSB1)
        .lg(7).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM1)
        .c(1).ls(L_AX1_RDY)
      .end()
      .lg(L_TB1).lg(L_M).ld8u(OFF_SYM_M2_AX1).add().ld16u(0).ls(L_NTW1)
      .lg(L_FSB1).lg(L_FSSB1).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC1).lg(L_SM1).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS1)
      .lg(L_NFSC1).lg(L_NTW1).c(5).shl().lg(L_NFSS1).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .lg(L_LW).c(3).add().ls(L_LW).testBitVar8(L_GE9, L_T2).brIf(0)

      // Lazy ax2 init (skipped on 95% of calls!)
      .lg(L_AX2_RDY).eqz().if_()
        .lg(8).c(36).mul().c(OFF_TWIST_MOVE).add().ls(L_TB2)
        .lg(9).c(N_TWIST).divu().c(72).mul().c(OFF_FS_MOVE).add().ls(L_FSB2)
        .lg(10).c(18).mul().c(OFF_SYM_MOVE_AX2_4).add().ls(L_FSSB2)
        .lg(10).c(4).shl().c(OFF_SYM_MULT_T2).add().ls(L_SM2)
        .c(1).ls(L_AX2_RDY)
      .end()
      .lg(L_TB2).lg(L_M).ld8u(OFF_SYM_M2_AX2).add().ld16u(0).ls(L_NTW2)
      .lg(L_FSB2).lg(L_FSSB2).lg(L_M).add().ld8u(0).add().ld32(0).ls(L_T1)
      .lg(L_T1).c(4).shru().ls(L_NFSC2).lg(L_SM2).lg(L_T1).c(15).and().add().ld8u(0).ls(L_NFSS2)
      .lg(L_NFSC2).lg(L_NTW2).c(5).shl().lg(L_NFSS2).add().lg(L_TC).add().ld16u(0).add().ls(L_T2)
      .lg(L_LW).c(3).add().ls(L_LW).testBitVar8(L_GE9, L_T2).brIf(0)

      .lg(0).lg(L_M).st8(OFF_OPT_PATH)
      .lg(0).c(1).add().c(8).lg(L_M).c(3).divu()
      .lg(L_NTW0).c(5).shru().lg(L_NFSC0).c(N_TWIST).divu().lg(L_NFSS0).c(1).shru()
      .lg(L_NTW1).lg(L_NFSC1).c(N_TWIST).divu().lg(L_NFSS1).c(1).shru()
      .lg(L_NTW2).lg(L_NFSC2).c(N_TWIST).divu().lg(L_NFSS2).c(1).shru()
      .lg(L_NCPC).c(N_TWIST).divu().lg(L_NCPS).c(1).shru()
      .call(F_OPT_DEEP).if_().gg(G_OPT_WORK).lg(L_LW).add().gs(G_OPT_WORK).c(1).ret().end()
      .br(0)
    .end().end()
    .gg(G_OPT_WORK).lg(L_LW).add().gs(G_OPT_WORK).c(0);
    return w.finish(38);
  })();

  const ft = (p: number[], r: number[]) => [0x60, ...uleb(p.length), ...p, ...uleb(r.length), ...r];
  const types = [
    ft([], []),                                  // 0
    ft([I32], []),                               // 1
    ft([I32], [I32]),                            // 2
    ft([I32, I32], []),                          // 3
    ft([I32, I32, I32], []),                     // 4
    ft([I32, I32, I32, I32], []),                // 5
    ft([I32, I32, I32, I32], [I32]),             // 6
    ft([I32, I32, I32, I32, I32], []),           // 7
    ft([I32, I32, I32, I32, I32, I32, I32], []), // 8
    ft(Array(8).fill(I32), []),                  // 9
    ft(Array(14).fill(I32), [I32]),              // 10
    ft(Array(13).fill(I32), [I32]),              // 11
  ];
  const typeSec = sec(1, [...uleb(types.length), ...types.flat()]);
  const impSec = sec(2, [
    3,
    ...str('e'), ...str('m'), 0x02, 0x01, ...uleb(WASM_PAGES), ...uleb(WASM_PAGES),
    ...str('e'), ...str('p'), 0x00, 9,
    ...str('e'), ...str('o'), 0x00, 2,
  ]);
  // F2..F19: F_CHECK_LEAF is now type 8 (7 args: k, d1Target, m, tw, fsC, fsS, d1Min)
  const funcTypes = [2, 0, 5, 0, 1, 8, 4, 8, 7, 10, 6, 2, 3, 0, 0, 0, 7, 0, 11, 11];
  const funcSec = sec(3, [...uleb(funcTypes.length), ...funcTypes]);
  const globBody: number[] = [...uleb(G_NUM_GLOBALS)];
  for (let i = 0; i < G_NUM_GLOBALS; i++) globBody.push(I32, 0x01, 0x41, 0x00, 0x0b);
  const globSec = sec(6, globBody);
  const expSec = sec(7, [
    11,
    ...str('dfs1'),       0x00, F_DFS1,
    ...str('zDfs'),       0x00, F_Z_DFS,
    ...str('optS'),       0x00, F_OPT_SHALLOW,
    ...str('preP2'),      0x00, F_PRE_PHASE2,
    ...str('gg'),         0x00, F_GET_GLOBAL,
    ...str('sg'),         0x00, F_SET_GLOBAL,
    ...str('bfs07'),      0x00, F_BFS07,
    ...str('bfs89'),      0x00, F_BFS89,
    ...str('buildCorner'),0x00, F_BUILD_CORNER,
    ...str('buildP2'),    0x00, F_BUILD_P2,
    ...str('packBits'),   0x00, F_PACK_BITS,
  ]);
  const bodies = [
    fGetSmall, fInitLeafCp, fInitLeafAx, fInitLeafEdges, fPrePhase2, fDfs1, fLeftMul, fCheckLeaf,
    fZDfs, fOptDeep, fOptShallow, fGetG, fSetG, fBfs07, fBfs89, fBuildCorner, fBuildP2, fPackBits, fOpt9, fOpt8,
  ];
  const codeBody: number[] = [...uleb(bodies.length)];
  for (const b of bodies) codeBody.push(...uleb(b.length), ...b);
  const codeSec = sec(10, codeBody);
  const bytes = Uint8Array.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...typeSec, ...impSec, ...funcSec, ...globSec, ...expSec, ...codeSec]);
  const inst = new WebAssembly.Instance(new WebAssembly.Module(bytes), {
    e: { m: wasmMem, p: imports.onP2Pass, o: imports.onOptHit },
  });
  return inst.exports as {
    dfs1: (depth: number, rem: number, tw0: number, fsC0: number, fsS0: number, last: number, resuming: number) => void;
    zDfs: (step: number, k: number, d1Target: number, lastFace: number, resuming: number) => void;
    optS: (depth: number, rem: number, last: number, resuming: number) => number;
    preP2: (len1: number) => void;
    gg: (idx: number) => number;
    sg: (idx: number, val: number) => void;
    bfs07: () => void;
    bfs89: () => void;
    buildCorner: () => void;
    buildP2: (prunOff: number, pMoveOff: number, sSymOff: number, combConjOff: number, rootIdx: number) => void;
    packBits: () => void;
  };
}

// ---------------------------------------------------------------------------
// 5. Cube/View State & Phase 2 Finishing Callback
// ---------------------------------------------------------------------------

function isCubeSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function getBwd4Init(ep: Uint8Array, base: number): number {
  let a = 0, b = 0, x = 0; const our = [0, 0, 0, 0];
  for (let j = 11; j >= 0; j--) if (ep[j] >= base && ep[j] < base + 4) { a += Cnk[11 - j][++x]; our[4 - x] = ep[j] - base; }
  for (let i = 0; i < 4; i++) { let cnt = 0; const v = our[i]; for (let j = i + 1; j < 4; j++) if (our[j] < v) cnt++; b += cnt * FACT[3 - i]; }
  return a * 24 + b;
}
function getFwd4Init(ep: Uint8Array, base: number): number {
  let a = 0, b = 0, x = 0; const our = [0, 0, 0, 0];
  for (let j = 0; j < 12; j++) if (ep[j] >= base && ep[j] < base + 4) { a += Cnk[j][++x]; our[x - 1] = ep[j] - base; }
  for (let i = 0; i < 4; i++) { let cnt = 0; const v = our[i]; for (let j = i + 1; j < 4; j++) if (our[j] < v) cnt++; b += cnt * FACT[3 - i]; }
  return a * 24 + b;
}

interface AxisCoord { fsCls: number; fsSym: number; twist: number; d1Min: number; }
function getAxisCoord(vc: Cubie): AxisCoord {
  let twist = 0; for (let i = 0; i < 7; i++) twist = twist * 3 + vc.co[i];
  let flip = 0; for (let i = 0; i < 11; i++) flip = (flip << 1) | vc.eo[i];
  const slice = getSlice(vc.ep);
  const fsVal = raw2fsSym[(slice << 11) | flip];
  const fsCls = fsVal >>> 4, fsSym = fsVal & 15;
  return { fsCls, fsSym, twist, d1Min: getExactP1(fsCls * N_TWIST + twistConj[twist * 16 + fsSym]) };
}

interface View {
  sym: number; inv: boolean; vc: Cubie;
  ax0: AxisCoord; ax1: AxisCoord; ax2: AxisCoord;
  cpCls: number; cpS: number; hCorner: number;
  u4: number; d4: number; mp: number;
  nextD1: number; resumePath: Int8Array; resumeLen: number;
}
interface SlidingTask {
  k: number; d1Target: number; bvIdx: number; zResPath: Int8Array; zResLen: number; done: boolean;
}
interface CubeState {
  id: string; cubeFwd: Cubie; cubeInv: Cubie; solved: boolean;
  views: View[]; bestMoves: number[]; bestLen: number; lowerBound: number;
  provenOptimal: boolean; workSpent: number;
  opt15ResumePath: Int8Array; opt15ResumeLen: number;
  opt16ResumePath: Int8Array; opt16ResumeLen: number;
  opt15Done: boolean; opt16Done: boolean;
  doneD1: Int8Array;
  tasks13: SlidingTask[]; task13Idx: number;
  tasks14: SlidingTask[]; task14Idx: number;
  tasks15: SlidingTask[]; task15Idx: number;
}

const TASKS_13_SPECS: readonly [number, number][] = [
  [0, 13], [3, 10], [2, 11], [4, 9], [1, 12], [5, 8], [6, 7],
];
const TASKS_14_SPECS: readonly [number, number][] = [
  [4, 10], [5, 9], [3, 11], [2, 12], [1, 13], [6, 8], [0, 14],
];
const TASKS_15_SPECS: readonly [number, number][] = [
  [4, 11], [5, 10], [3, 12], [2, 13], [1, 14], [0, 15], [6, 9],
];
const makeTasks = (specs: readonly [number, number][]): SlidingTask[] =>
  specs.map(([k, d1Target]) => ({ k, d1Target, bvIdx: 0, zResPath: new Int8Array(8), zResLen: 0, done: false }));

function prepareCube(id: string, cube: Cubie): CubeState {
  if (isCubeSolved(cube)) {
    return {
      id, cubeFwd: cube, cubeInv: cube, solved: true, views: [],
      bestMoves: [], bestLen: 0, lowerBound: 0, provenOptimal: true,
      workSpent: 0,
      opt15ResumePath: new Int8Array(32), opt15ResumeLen: 0,
      opt16ResumePath: new Int8Array(32), opt16ResumeLen: 0,
      opt15Done: true, opt16Done: true,
      doneD1: new Int8Array(7).fill(-1),
      tasks13: [], task13Idx: 0, tasks14: [], task14Idx: 0, tasks15: [], task15Idx: 0,
    };
  }
  const cubeInv = invertCubie(cube);
  const faceletsFwd = toFacelets(cube), faceletsInv = toFacelets(cubeInv);
  const views: View[] = [];
  for (const sym of AXIS_SYMS) {
    for (const inv of [false, true]) {
      const fStr = conjugateFacelets(inv ? faceletsInv : faceletsFwd, sym);
      const vc = fromFacelets(fStr);
      const ax0 = getAxisCoord(vc);
      const ax1 = getAxisCoord(fromFacelets(conjugateFacelets(fStr, 16)));
      const ax2 = getAxisCoord(fromFacelets(conjugateFacelets(fStr, 32)));
      const cpVal = cpRaw2Sym[get8Perm(vc.cp)];
      const cpCls = cpVal >>> 4, cpS = cpVal & 15;
      const cidx = cpCls * N_TWIST + twistConj[ax0.twist * 16 + cpS];
      const cb = prunCorner[cidx >>> 1];
      const hCorner = (cidx & 1) ? (cb >>> 4) : (cb & 15);
      views.push({
        sym, inv, vc, ax0, ax1, ax2, cpCls, cpS, hCorner,
        u4: getFwd4Init(vc.ep, 0), d4: getFwd4Init(vc.ep, 4), mp: getBwd4Init(vc.ep, 8),
        nextD1: ax0.d1Min, resumePath: new Int8Array(32), resumeLen: 0,
      });
    }
  }
  const byAx = [0, 16, 32].map((sym) => views.filter((v) => v.sym === sym).sort((a, b) => b.ax0.d1Min - a.ax0.d1Min));
  const first3 = byAx.map((g) => g[0]).sort((a, b) => b.ax0.d1Min - a.ax0.d1Min);
  const next3 = byAx.map((g) => g[1]).sort((a, b) => b.ax0.d1Min - a.ax0.d1Min);
  views.length = 0; views.push(...first3, ...next3);
  const lb = Math.max(
    views[0].ax0.d1Min, views[0].ax1.d1Min, views[0].ax2.d1Min, views[0].hCorner,
    views[1].ax0.d1Min, views[1].ax1.d1Min, views[1].ax2.d1Min, views[1].hCorner,
  );
  return {
    id, cubeFwd: cube, cubeInv, solved: false, views,
    bestMoves: [], bestLen: 25, lowerBound: lb, provenOptimal: false,
    workSpent: 0,
    opt15ResumePath: new Int8Array(32), opt15ResumeLen: 0,
    opt16ResumePath: new Int8Array(32), opt16ResumeLen: 0,
    opt15Done: false, opt16Done: false,
    doneD1: new Int8Array(7).fill(-1),
    tasks13: makeTasks(TASKS_13_SPECS), task13Idx: 0,
    tasks14: makeTasks(TASKS_14_SPECS), task14Idx: 0,
    tasks15: makeTasks(TASKS_15_SPECS), task15Idx: 0,
  };
}

let gCs!: CubeState;
let gOptBaseCube!: Cubie;
let gTailK = 0, gSym = 0, gInv = false;
let globalWorkSpent = 0;
let wasm!: ReturnType<typeof buildWasmEngine>;

function recordSolution(xyLen: number): void {
  const totalLen = xyLen + gTailK;
  if (totalLen >= gCs.bestLen) return;
  gCs.bestLen = totalLen;
  wasm.sg(G_BEST_LEN, totalLen);
  const invSym = symInv[gSym], invOff = invSym * 18;
  const mapped = new Array<number>(totalLen);
  if (!gInv) {
    for (let i = 0; i < xyLen; i++) mapped[i] = symMove[invOff + path[i]];
    for (let i = 0; i < gTailK; i++) mapped[xyLen + i] = symMove[invOff + zMoves[gTailK - 1 - i]];
  } else {
    let dst = 0;
    for (let i = 0; i < gTailK; i++) mapped[dst++] = INV_MOVE[symMove[invOff + zMoves[i]]];
    for (let i = xyLen - 1; i >= 0; i--) mapped[dst++] = INV_MOVE[symMove[invOff + path[i]]];
  }
  gCs.bestMoves = mapped;
  if (gCs.bestLen <= gCs.lowerBound) { gCs.provenOptimal = true; wasm.sg(G_PROVEN_OPT, 1); }
}

let p2Work = 0, p2ViewCap = 0, p2AddWork = 0, p2Stopped = false;

function phase2(
  depth: number, togo: number,
  cpCls: number, cpS: number, epCls: number, epS: number,
  mp: number, cc: number, ec: number, last: number, isFirst: boolean,
): boolean {
  p2Work += 8;
  if (gCs.bestLen < 25 && (p2Work >= p2ViewCap || p2Work >= p2AddWork)) { p2Stopped = true; return false; }
  const next = isFirst ? NEXT2_FIRST[last] : NEXT2[last];
  const cpB = cpCls * 10, cpSB = cpS * 10, epB = epCls * 10, epSB = epS * 10;
  const mpB = mp * 10, ccB = cc * 10, ecB = ec * 10;

  if (togo === 1) {
    for (let k = 0; k < next.length; k++) {
      const mi = next[k];
      if (mpermMove10[mpB + mi] !== 0) continue;
      if ((cpMove10[cpB + symMove10[cpSB + mi]] >>> 4) !== 0) continue;
      if ((epMove10[epB + symMove10[epSB + mi]] >>> 4) !== 0) continue;
      path[depth] = MOVES2[mi];
      return true;
    }
    return false;
  }

  const ntogo = togo - 1;
  for (let k = 0; k < next.length; k++) {
    const mi = next[k];
    const nmp = mpermMove10[mpB + mi];
    const cpVal = cpMove10[cpB + symMove10[cpSB + mi]];
    const nCpC = cpVal >>> 4, nCpS = symMult[(cpVal & 15) * 16 + cpS];
    const nec = ecombMove10[ecB + mi];
    if (prunP2A[(nCpC * 70 + ecombConj[nec * 16 + nCpS]) * 24 + mpermConj[nmp * 16 + nCpS]] > ntogo) continue;
    const epVal = epMove10[epB + symMove10[epSB + mi]];
    const nEpC = epVal >>> 4, nEpS = symMult[(epVal & 15) * 16 + epS];
    const ncc = ccombMove10[ccB + mi];
    if (prunP2B[(nEpC * 70 + ccombConj[ncc * 16 + nEpS]) * 24 + mpermConj[nmp * 16 + nEpS]] > ntogo) continue;
    path[depth] = MOVES2[mi];
    if (phase2(depth + 1, ntogo, nCpC, nCpS, nEpC, nEpS, nmp, ncc, nec, MOVES2_FACE[mi], false)) return true;
    if (p2Stopped) return false;
  }
  return false;
}

function onP2Pass(len1: number, cpCls: number, cpS: number, mp: number, u4: number, d4: number, ec: number, dA: number): void {
  const targetMax = wasm.gg(G_TARGET_MAX);
  const maxXY = gCs.bestLen - 1 - gTailK < targetMax ? gCs.bestLen - 1 - gTailK : targetMax;
  const maxD2 = maxXY - len1;
  if (maxD2 < 0) return;

  const epRaw = mergeEp8[u4 * 24 + (d4 % 24)];
  const epVal = epRaw2Sym[epRaw];
  const epCls = epVal >>> 4, epS = epVal & 15;
  const cc = cpSymToComb[cpCls * 16 + cpS];
  const dB = prunP2B[(epCls * 70 + ccombConj[cc * 16 + epS]) * 24 + mpermConj[mp * 16 + epS]];
  const d2Min = dA > dB ? dA : dB;
  if (d2Min > maxD2) return;
  if (d2Min === 0) { recordSolution(len1); return; }

  p2Work = wasm.gg(G_WORK);
  p2ViewCap = wasm.gg(G_VIEW_CAP);
  p2AddWork = wasm.gg(G_ADD_WORK);
  p2Stopped = false;
  const last = len1 === 0 ? 6 : (path[len1 - 1] / 3) | 0;
  for (let d2 = d2Min; d2 <= maxD2; d2++) {
    if (len1 + d2 + gTailK >= gCs.bestLen || len1 + d2 > targetMax || p2Stopped) break;
    if (phase2(len1, d2, cpCls, cpS, epCls, epS, mp, cc, ec, last, true)) {
      wasm.sg(G_WORK, p2Work);
      recordSolution(len1 + d2);
      return;
    }
  }
  wasm.sg(G_WORK, p2Work);
  if (p2Stopped) wasm.sg(G_STOPPED, 1);
}

function onOptHit(len: number): number {
  const ep = gOptBaseCube.ep.slice(), eo = gOptBaseCube.eo.slice();
  for (let i = 0; i < len; i++) {
    const m = optPath[i], f = (m / 3) | 0, pow = m % 3;
    for (let p = 0; p <= pow; p++) edgeMul(ep, eo, BASIC[f]);
  }
  for (let i = 0; i < 12; i++) if (ep[i] !== i || eo[i] !== 0) return 0;
  return 1;
}

// ---------------------------------------------------------------------------
// 6. High-Level Search Wrappers
// ---------------------------------------------------------------------------

function selectOptView(cs: CubeState): View {
  let vFwd!: View, vInv!: View;
  for (const v of cs.views) { if (v.sym === 0 && !v.inv) vFwd = v; if (v.sym === 0 && v.inv) vInv = v; }
  const scoreV = (v: View) =>
    Math.max(v.ax0.d1Min, v.ax1.d1Min, v.ax2.d1Min, v.hCorner) * 100 +
    v.ax0.d1Min + v.ax1.d1Min + v.ax2.d1Min + v.hCorner;
  return scoreV(vInv) > scoreV(vFwd) ? vInv : vFwd;
}

function runOptimalUpTo(cs: CubeState, maxD: number): void {
  if (cs.provenOptimal || cs.bestLen <= cs.lowerBound) { cs.provenOptimal = true; return; }
  const targetMax = Math.min(maxD, cs.bestLen - 1);
  if (targetMax < cs.lowerBound) { if (cs.bestLen <= cs.lowerBound) cs.provenOptimal = true; return; }
  const v = selectOptView(cs);
  gOptBaseCube = v.inv ? cs.cubeInv : cs.cubeFwd;
  oTw0[0] = v.ax0.twist; oFsC0[0] = v.ax0.fsCls; oFsS0[0] = v.ax0.fsSym;
  oTw1[0] = v.ax1.twist; oFsC1[0] = v.ax1.fsCls; oFsS1[0] = v.ax1.fsSym;
  oTw2[0] = v.ax2.twist; oFsC2[0] = v.ax2.fsCls; oFsS2[0] = v.ax2.fsSym;
  oCpC[0] = v.cpCls; oCpS[0] = v.cpS;
  wasm.sg(G_OPT_WORK, 0); wasm.sg(G_OPT_CAP, 0x7fffffff); wasm.sg(G_OPT_STOPPED, 0);

  for (let d = cs.lowerBound; d <= targetMax; d++) {
    wasm.sg(G_OPT_SAVED, 0); wasm.sg(G_OPT_OUT, 0);
    if (wasm.optS(0, d, 6, 0)) {
      const mapped = new Array<number>(d);
      if (!v.inv) for (let i = 0; i < d; i++) mapped[i] = optPath[i];
      else for (let i = 0; i < d; i++) mapped[i] = INV_MOVE[optPath[d - 1 - i]];
      cs.bestMoves = mapped; cs.bestLen = d; cs.lowerBound = d; cs.provenOptimal = true;
      const w = wasm.gg(G_OPT_WORK); globalWorkSpent += w; cs.workSpent += w;
      return;
    }
    cs.lowerBound = d + 1;
  }
  const w = wasm.gg(G_OPT_WORK); globalWorkSpent += w; cs.workSpent += w;
  if (cs.bestLen <= cs.lowerBound) cs.provenOptimal = true;
}

function runOptimalExact(cs: CubeState, d: number, workCap: number): boolean {
  if (cs.provenOptimal || cs.bestLen <= d || workCap <= 0) return true;
  const v = selectOptView(cs);
  gOptBaseCube = v.inv ? cs.cubeInv : cs.cubeFwd;
  oTw0[0] = v.ax0.twist; oFsC0[0] = v.ax0.fsCls; oFsS0[0] = v.ax0.fsSym;
  oTw1[0] = v.ax1.twist; oFsC1[0] = v.ax1.fsCls; oFsS1[0] = v.ax1.fsSym;
  oTw2[0] = v.ax2.twist; oFsC2[0] = v.ax2.fsCls; oFsS2[0] = v.ax2.fsSym;
  oCpC[0] = v.cpCls; oCpS[0] = v.cpS;

  wasm.sg(G_OPT_WORK, 0);
  wasm.sg(G_OPT_CAP, Math.min(1_000_000_000, Math.floor(workCap)));
  wasm.sg(G_OPT_STOPPED, 0);
  const resPath = d === 15 ? cs.opt15ResumePath : cs.opt16ResumePath;
  const slen = d === 15 ? cs.opt15ResumeLen : cs.opt16ResumeLen;
  const useRes = slen > 0 ? 1 : 0;
  wasm.sg(G_OPT_SAVED, slen);
  for (let i = 0; i < slen; i++) optSavedResume[i] = resPath[i];
  wasm.sg(G_OPT_OUT, 0);
  if (d === 15) cs.opt15ResumeLen = 0;
  else cs.opt16ResumeLen = 0;

  if (wasm.optS(0, d, 6, useRes)) {
    const mapped = new Array<number>(d);
    if (!v.inv) for (let i = 0; i < d; i++) mapped[i] = optPath[i];
    else for (let i = 0; i < d; i++) mapped[i] = INV_MOVE[optPath[d - 1 - i]];
    cs.bestMoves = mapped; cs.bestLen = d;
    if (d <= cs.lowerBound) cs.provenOptimal = true;
    if (d === 15) cs.opt15Done = true;
    if (d === 16) cs.opt16Done = true;
    const w = wasm.gg(G_OPT_WORK); globalWorkSpent += w; cs.workSpent += w;
    return true;
  }
  const w = wasm.gg(G_OPT_WORK); globalWorkSpent += w; cs.workSpent += w;
  if (wasm.gg(G_OPT_STOPPED)) {
    const olen = wasm.gg(G_OPT_OUT);
    if (d === 15) cs.opt15ResumeLen = olen;
    else cs.opt16ResumeLen = olen;
    for (let i = 0; i < olen; i++) resPath[i] = optOutResume[i];
    return false;
  }
  if (d === 15) cs.opt15Done = true;
  if (d === 16) cs.opt16Done = true;
  if (d === cs.lowerBound) cs.lowerBound = d + 1;
  if (cs.bestLen <= cs.lowerBound) cs.provenOptimal = true;
  return true;
}

function searchTwoPhase(
  cs: CubeState, addWork: number, maxD1Limit: number, targetMaxOverride: number, fwdOnly: boolean,
): boolean {
  if (cs.provenOptimal || cs.bestLen <= cs.lowerBound || addWork <= 0) {
    if (cs.bestLen <= cs.lowerBound) cs.provenOptimal = true;
    return true;
  }
  const views = cs.views;
  gCs = cs; gTailK = 0;
  const addCap = Math.min(1_000_000_000, Math.floor(addWork));
  wasm.sg(G_TAIL_K, 0);
  wasm.sg(G_TARGET_MAX, targetMaxOverride);
  wasm.sg(G_BEST_LEN, cs.bestLen);
  wasm.sg(G_PROVEN_OPT, 0);
  wasm.sg(G_WORK, 0);
  wasm.sg(G_ADD_WORK, addCap);
  wasm.sg(G_LEAF_CP_RDY, 1); wasm.sg(G_LEAF_AX1_RDY, 1); wasm.sg(G_LEAF_AX2_RDY, 1); wasm.sg(G_LEAF_EDGE_RDY, 1);

  let minNextD1 = 99;
  for (const v of views) { if (fwdOnly && v.inv) continue; if (v.nextD1 < minNextD1) minNextD1 = v.nextD1; }
  const d1Cap = Math.min(cs.bestLen - 1, targetMaxOverride, maxD1Limit);

  let allFinished = true;
  for (let d1 = minNextD1; d1 <= d1Cap && wasm.gg(G_WORK) < addCap && !cs.provenOptimal; d1++) {
    wasm.sg(G_D1, d1);
    for (let vi = 0; vi < views.length && wasm.gg(G_WORK) < addCap && !cs.provenOptimal; vi++) {
      const v = views[vi];
      if ((fwdOnly && v.inv) || v.nextD1 > d1 || d1 >= cs.bestLen || d1 > targetMaxOverride) continue;
      let remViews = 0;
      for (let j = vi; j < views.length; j++) if ((!fwdOnly || !views[j].inv) && views[j].nextD1 <= d1) remViews++;
      const curW = wasm.gg(G_WORK);
      wasm.sg(G_VIEW_CAP, curW + Math.max(150_000, ((addCap - curW) / remViews) | 0));
      wasm.sg(G_STOPPED, 0);
      gSym = v.sym; gInv = v.inv;

      cpCStk[0] = v.cpCls; cpSStk[0] = v.cpS;
      mpStk[0] = v.mp; u4Stk[0] = v.u4; d4Stk[0] = v.d4;
      tw1Stk[0] = v.ax1.twist; fsC1Stk[0] = v.ax1.fsCls; fsS1Stk[0] = v.ax1.fsSym;
      tw2Stk[0] = v.ax2.twist; fsC2Stk[0] = v.ax2.fsCls; fsS2Stk[0] = v.ax2.fsSym;
      wasm.sg(G_VALID_CP, 0); wasm.sg(G_VALID_MP, 0); wasm.sg(G_VALID_U4, 0); wasm.sg(G_VALID_D4, 0);
      wasm.sg(G_VALID_AX1, 0); wasm.sg(G_VALID_AX2, 0);

      const slen = v.resumeLen;
      wasm.sg(G_SAVED_RLEN, slen);
      for (let i = 0; i < slen; i++) savedResumeBuf[i] = v.resumePath[i];
      wasm.sg(G_OUT_RLEN, 0);
      v.resumeLen = 0;

      if (d1 === 0) {
        if (v.ax0.twist === 0 && v.ax0.fsCls === 0) wasm.preP2(0);
      } else {
        wasm.dfs1(0, d1, v.ax0.twist, v.ax0.fsCls, v.ax0.fsSym, 6, slen > 0 ? 1 : 0);
      }
      if (!wasm.gg(G_STOPPED)) {
        v.nextD1 = d1 + 1;
        v.resumeLen = 0;
      } else {
        const olen = wasm.gg(G_OUT_RLEN);
        v.resumeLen = olen;
        for (let i = 0; i < olen; i++) v.resumePath[i] = outResumeBuf[i];
        allFinished = false;
      }
    }
    if (d1 >= cs.bestLen) break;
  }
  const spent = wasm.gg(G_WORK);
  globalWorkSpent += spent; cs.workSpent += spent;
  if (spent >= addCap) allFinished = false;
  return allFinished;
}

function runSlidingTask(cs: CubeState, task: SlidingTask, addWork: number, stopAtLen: number): boolean {
  if (task.done) return true;
  if (cs.provenOptimal || cs.bestLen <= stopAtLen || addWork <= 0) return false;
  if (task.k === 0) {
    const prevLen = cs.bestLen;
    const tgt = cs.bestLen >= 20 && task.d1Target === 14 ? 18 : cs.bestLen - 1;
    const done = searchTwoPhase(cs, addWork, task.d1Target, tgt, false);
    if (done && cs.bestLen <= prevLen) task.done = true;
    return task.done;
  }

  gCs = cs; gTailK = task.k;
  const addCap = Math.min(1_000_000_000, Math.floor(addWork));
  wasm.sg(G_TAIL_K, task.k);
  wasm.sg(G_BEST_LEN, cs.bestLen);
  wasm.sg(G_PROVEN_OPT, 0);
  wasm.sg(G_WORK, 0);
  wasm.sg(G_ADD_WORK, addCap);
  wasm.sg(G_STOP_AT_LEN, stopAtLen);
  wasm.sg(G_D1_FLOOR, cs.doneD1[task.k] + 1);

  const views = cs.views;
  while (task.bvIdx < views.length && wasm.gg(G_WORK) < addCap && !cs.provenOptimal && cs.bestLen > stopAtLen) {
    const v = views[task.bvIdx];
    gSym = v.sym; gInv = v.inv;
    zCubieMem.set(v.vc.cp, 0);
    zCubieMem.set(v.vc.co, 8);
    zCubieMem.set(v.vc.ep, 16);
    zCubieMem.set(v.vc.eo, 28);

    const slen = task.zResLen;
    wasm.sg(G_Z_SAVED_LEN, slen);
    for (let i = 0; i < slen; i++) zSavedRes[i] = task.zResPath[i];
    wasm.sg(G_Z_OUT_LEN, 0);
    wasm.sg(G_Z_STOPPED, 0);
    task.zResLen = 0;

    wasm.zDfs(0, task.k, task.d1Target, 6, slen > 0 ? 1 : 0);
    if (!wasm.gg(G_Z_STOPPED)) {
      task.bvIdx++;
      task.zResLen = 0;
    } else {
      const olen = wasm.gg(G_Z_OUT_LEN);
      task.zResLen = olen;
      for (let i = 0; i < olen; i++) task.zResPath[i] = zOutRes[i];
      break;
    }
  }
  const spent = wasm.gg(G_WORK);
  globalWorkSpent += spent; cs.workSpent += spent;
  if (task.bvIdx >= views.length) {
    task.done = true;
    if (task.d1Target > cs.doneD1[task.k]) cs.doneD1[task.k] = task.d1Target;
  }
  return task.done;
}

// ---------------------------------------------------------------------------
// 7. Entrypoint
// ---------------------------------------------------------------------------


const I = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const O = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

wasm = buildWasmEngine({ onP2Pass, onOptHit });
initTables();

const ids = readdirSync(I).sort();
const states: CubeState[] = ids.map((id) => {
  const facelets = readFileSync(join(I, id, "cube.txt"), "utf8").trim();
  return prepareCube(id, fromFacelets(facelets));
});

const TOTAL_WORK_CAP = 8_200_000_000;
const TIER3_CAP = 6_000_000_000;
const remGlobal = (): number => Math.max(0, TOTAL_WORK_CAP - globalWorkSpent);
const remTier3 = (): number => Math.max(0, Math.min(TOTAL_WORK_CAP, TIER3_CAP) - globalWorkSpent);

// Tier 0: Fast Stage-1 + exact optimal <= 14
for (const cs of states) searchTwoPhase(cs, 35_000_000, 13, 99, false);
for (const cs of states) runOptimalUpTo(cs, 14);

function drainOpt15(): void {
  for (const cs of states) {
    if (remGlobal() <= 0) break;
    if (!cs.provenOptimal && cs.bestLen === 16 && !cs.opt15Done && cs.lowerBound <= 15) {
      runOptimalExact(cs, 15, Math.min(remGlobal(), 350_000_000));
    }
  }
}

function stepTasks(cs: CubeState, tasks: SlidingTask[], idxKey: "task13Idx" | "task14Idx" | "task15Idx", budget: number, stopAtLen: number, maxIdx = tasks.length): void {
  const startW = cs.workSpent;
  while (cs[idxKey] < maxIdx && !cs.provenOptimal && cs.bestLen > stopAtLen && cs.workSpent - startW < budget) {
    const left = budget - (cs.workSpent - startW);
    const task = tasks[cs[idxKey]];
    const done = runSlidingTask(cs, task, left, stopAtLen);
    if (done) cs[idxKey]++;
    else break;
  }
}

drainOpt15();

// Tier 1a: Complete SW13 k=0..5 (95.5% coverage of 16-move solutions, ~0.7s/cube!) across ALL bestLen >= 17 cubes
for (const cs of states) {
  if (remGlobal() <= 0) break;
  if (!cs.provenOptimal && cs.bestLen >= 17) {
    const fastEnd = Math.min(6, cs.tasks13.length);
    stepTasks(cs, cs.tasks13, "task13Idx", Math.min(remGlobal(), 500_000_000), 16, fastEnd);
    if (!cs.provenOptimal && cs.bestLen === 16 && !cs.opt15Done && cs.lowerBound <= 15 && remGlobal() > 0) {
      runOptimalExact(cs, 15, Math.min(remGlobal(), 350_000_000));
    }
  }
}

// Tier 1b: Complete SW13 [6,7] (+1.6% -> 97.1% coverage, ~0.3s/cube in v14!) across remaining bestLen >= 17 cubes
for (const cs of states) {
  if (remGlobal() <= 0) break;
  if (!cs.provenOptimal && cs.bestLen >= 17 && cs.task13Idx < cs.tasks13.length) {
    stepTasks(cs, cs.tasks13, "task13Idx", Math.min(remGlobal(), 400_000_000), 16);
    if (!cs.provenOptimal && cs.bestLen === 16 && !cs.opt15Done && cs.lowerBound <= 15 && remGlobal() > 0) {
      runOptimalExact(cs, 15, Math.min(remGlobal(), 350_000_000));
    }
  }
}

// Tier 2: Complete SW14 (97.4% coverage of 17-move solutions) across ALL bestLen >= 18 cubes (fair round-robin, NEVER starved by opt16!)
for (let round = 0; round < 16 && remGlobal() > 4_000_000; round++) {
  const active = states.filter((cs) => !cs.provenOptimal && cs.bestLen >= 18 && cs.task14Idx < cs.tasks14.length);
  if (active.length === 0) break;
  // Prioritize higher bestLen (19/20 before 18) and advance ~1 window per round fairly
  active.sort((a, b) => (b.bestLen - a.bestLen) || (a.task14Idx - b.task14Idx));
  const perCube = Math.min(350_000_000, Math.max(40_000_000, Math.floor(remGlobal() / active.length)));
  for (const cs of active) {
    if (remGlobal() <= 0) break;
    stepTasks(cs, cs.tasks14, "task14Idx", Math.min(remGlobal(), perCube), 17);
    if (!cs.provenOptimal && cs.bestLen === 16 && !cs.opt15Done && cs.lowerBound <= 15 && remGlobal() > 0) {
      runOptimalExact(cs, 15, Math.min(remGlobal(), 350_000_000));
    }
  }
}

// Tier 3 (Optional tail within TIER3_CAP): exact opt16 on bestLen===17 (highest residual ROI), then SW15 on bestLen>=18
for (let round = 0; round < 16 && remTier3() > 4_000_000; round++) {
  drainOpt15();
  const rem3 = remTier3();
  if (rem3 <= 4_000_000) break;
  const opt16Cubes = states.filter((cs) => !cs.provenOptimal && cs.bestLen === 17 && !cs.opt16Done);
  if (opt16Cubes.length > 0) {
    // Finish shortest-progress or lowest-work cubes fairly in chunks
    const chunk = Math.min(rem3, 400_000_000, Math.max(50_000_000, Math.floor(rem3 / opt16Cubes.length)));
    for (const cs of opt16Cubes) {
      if (remTier3() <= 0) break;
      runOptimalExact(cs, 16, Math.min(remTier3(), chunk));
      if (!cs.provenOptimal && cs.bestLen === 16 && !cs.opt15Done && cs.lowerBound <= 15 && remGlobal() > 0) {
        runOptimalExact(cs, 15, Math.min(remGlobal(), 350_000_000));
      }
    }
    continue;
  }
  const sw15Cubes = states.filter((cs) => !cs.provenOptimal && cs.bestLen >= 18 && cs.task15Idx < cs.tasks15.length);
  if (sw15Cubes.length === 0) break;
  const chunk = Math.min(rem3, 400_000_000, Math.max(50_000_000, Math.floor(rem3 / sw15Cubes.length)));
  for (const cs of sw15Cubes) {
    if (remTier3() <= 0) break;
    stepTasks(cs, cs.tasks15, "task15Idx", Math.min(remTier3(), chunk), 17);
  }
}

for (const cs of states) {
  mkdirSync(join(O, cs.id), { recursive: true });
  writeFileSync(join(O, cs.id, "solution.txt"), cs.bestMoves.map(moveName).join(" ") + "\n");
}
