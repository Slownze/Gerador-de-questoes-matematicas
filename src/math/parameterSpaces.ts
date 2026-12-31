import {
  Rational,
  euclideanMod,
  exactIntSqrt,
  gcd,
  lcm,
} from './exactMath';
import { TemplateId } from './types';

function formatVariationPct(r: Rational): string {
  const pct = r.mul(new Rational(100));
  const isNeg = pct.num < 0n;
  const absPct = pct.abs().toDecimalPT(2, true);
  return `${isNeg ? 'Redução' : 'Aumento'} de ${absPct}%`;
}

function isExactWithinDecimals(r: Rational, decimals: number): boolean {
  const factor = 10n ** BigInt(decimals);
  return (r.num * factor) % r.den === 0n;
}

function allDistinctStrings(values: string[]): boolean {
  return new Set(values).size === values.length;
}

function allDistinctRationals(values: Rational[]): boolean {
  for (let i = 0; i < values.length; i++) {
    for (let j = i + 1; j < values.length; j++) {
      if (values[i].equals(values[j])) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// 1. TPL_PCT_CHAIN
// ---------------------------------------------------------------------------
export interface PctChainTuple {
  pct1: number;
  pct2: number;
  pct3: number;
}
let cachedPctChain: PctChainTuple[] | null = null;
export function getPctChainSpace(): readonly PctChainTuple[] {
  if (cachedPctChain) return cachedPctChain;
  const out: PctChainTuple[] = [];
  for (let pct1 = 10; pct1 <= 90; pct1 += 5) {
    for (let pct2 = 10; pct2 <= 45; pct2 += 5) {
      for (let pct3 = 10; pct3 <= 45; pct3 += 5) {
        if (pct2 + pct3 >= 85) continue;
        const f1 = new Rational(100 + pct1, 100);
        const f2 = new Rational(100 - pct2, 100);
        const f3 = new Rational(100 - pct3, 100);
        const exactVar = f1.mul(f2).mul(f3).sub(new Rational(1));
        if (exactVar.num === 0n) continue;
        if (!isExactWithinDecimals(exactVar.mul(new Rational(100)), 2)) continue;

        const errAdditive = new Rational(pct1 - pct2 - pct3, 100);
        if (errAdditive.num === 0n) continue;
        const errCombinedDrops = f1
          .mul(new Rational(100 - (pct2 + pct3), 100))
          .sub(new Rational(1));
        if (errCombinedDrops.num === 0n) continue;
        const errLinearMiddle = f1
          .sub(new Rational(pct2, 100))
          .mul(f3)
          .sub(new Rational(1));
        if (errLinearMiddle.num === 0n) continue;

        const vals = [exactVar, errAdditive, errCombinedDrops, errLinearMiddle];
        if (!allDistinctRationals(vals)) continue;
        const formatted = vals.map(formatVariationPct);
        if (!allDistinctStrings(formatted)) continue;
        out.push({ pct1, pct2, pct3 });
        if (out.length >= 420) break;
      }
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedPctChain = out;
  return cachedPctChain;
}

// ---------------------------------------------------------------------------
// 2. TPL_PCT_REVERSE_RECOVERY
// Exact 1D mathematical ceiling: integer 0 < d < 100 with 100*d/(100-d) terminating
// in <= 2 decimal places (100 - d = 2^a * 5^b) and 4 distinct formatted options.
// ---------------------------------------------------------------------------
export interface PctReverseSpace {
  discounts: readonly number[];
  prices: readonly number[];
}
let cachedPctReverse: PctReverseSpace | null = null;
export function getPctReverseSpace(): PctReverseSpace {
  if (cachedPctReverse) return cachedPctReverse;
  const discounts: number[] = [];
  for (let d = 5; d <= 95; d++) {
    const exactPct = new Rational(100 * d, 100 - d);
    if (!isExactWithinDecimals(exactPct, 2)) continue;
    // Keep difficulty rubric at 3/5 (not 4/5): exactPct finite & clean
    const errSym = new Rational(d, 1);
    const errProd = new Rational(d * (100 - d), 100);
    const errAdd = new Rational(d * (100 + d), 100);
    const vals = [exactPct, errSym, errProd, errAdd];
    if (!allDistinctRationals(vals)) continue;
    const fmt = vals.map((r) => `${r.toDecimalPT(2, true)}%`);
    if (!allDistinctStrings(fmt)) continue;
    discounts.push(d);
  }
  const prices = [
    150, 200, 240, 250, 300, 320, 360, 400, 420, 450, 480, 500, 560, 600, 640, 720, 750, 800, 900,
    960,
  ];
  cachedPctReverse = { discounts, prices };
  return cachedPctReverse;
}

// ---------------------------------------------------------------------------
// 3. TPL_FRAC_REMAINDER
// Keep den1, den2 <= 7 and rem < 400 to preserve math difficulty 3/5 strictly.
// ---------------------------------------------------------------------------
export interface FracRemainderTuple {
  num1: number;
  den1: number;
  num2: number;
  den2: number;
  rem: number;
}
let cachedFracRemainder: FracRemainderTuple[] | null = null;
export function getFracRemainderSpace(): readonly FracRemainderTuple[] {
  if (cachedFracRemainder) return cachedFracRemainder;
  const out: FracRemainderTuple[] = [];
  for (let den1 = 3; den1 <= 7; den1++) {
    for (let num1 = 1; num1 < den1; num1++) {
      if (gcd(num1, den1) !== 1) continue;
      for (let den2 = 3; den2 <= 7; den2++) {
        for (let num2 = 1; num2 < den2; num2++) {
          if (gcd(num2, den2) !== 1) continue;
          const f1 = new Rational(num1, den1);
          const f2 = new Rational(num2, den2);
          const errSameBaseDen = new Rational(1).sub(f1).sub(f2);
          if (errSameBaseDen.num <= 0n) continue;
          const rem1 = new Rational(1).sub(f1);
          const f2OfTotal = rem1.mul(f2);
          const remFinal = rem1.sub(f2OfTotal);
          if (remFinal.num <= 0n || f2OfTotal.num <= 0n) continue;

          // Choose rem as multiples of remFinal.num so total = rem / remFinal is exact integer
          const baseMult = Number(remFinal.num);
          let addedForPair = 0;
          for (let k = 2; k <= 14 && addedForPair < 6; k++) {
            const rem = baseMult * k;
            if (rem < 18 || rem >= 400) continue;
            const total = new Rational(rem).div(remFinal);
            if (!total.isInteger() || total.num > 1200n) continue;

            const errSameBase = new Rational(rem).div(errSameBaseDen);
            const errIgnoreSecond = new Rational(rem).div(rem1);
            const errUseStep2AsRem = new Rational(rem).div(f2OfTotal);
            if (
              !isExactWithinDecimals(errSameBase, 2) ||
              !isExactWithinDecimals(errIgnoreSecond, 2) ||
              !isExactWithinDecimals(errUseStep2AsRem, 2)
            ) {
              continue;
            }
            const vals = [total, errSameBase, errIgnoreSecond, errUseStep2AsRem];
            if (!allDistinctRationals(vals)) continue;
            const strs = [
              total.toFractionString(),
              errSameBase.toDecimalPT(2, true),
              errIgnoreSecond.toDecimalPT(2, true),
              errUseStep2AsRem.toDecimalPT(2, true),
            ];
            if (!allDistinctStrings(strs)) continue;

            out.push({ num1, den1, num2, den2, rem });
            addedForPair++;
            if (out.length >= 420) break;
          }
          if (out.length >= 420) break;
        }
        if (out.length >= 420) break;
      }
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedFracRemainder = out;
  return cachedFracRemainder;
}

// ---------------------------------------------------------------------------
// 4. TPL_COMPOUND_FRAC_DIV
// ---------------------------------------------------------------------------
export interface CompoundFracTuple {
  aNum: number;
  aDen: number;
  bNum: number;
  bDen: number;
  cNum: number;
  cDen: number;
  dNum: number;
  dDen: number;
}
let cachedCompoundFrac: CompoundFracTuple[] | null = null;
export function getCompoundFracSpace(): readonly CompoundFracTuple[] {
  if (cachedCompoundFrac) return cachedCompoundFrac;
  const pairs: Array<{ n1: number; d1: number; n2: number; d2: number; diff: Rational }> = [];
  for (let d1 = 5; d1 <= 12; d1++) {
    for (let n1 = 3; n1 < d1; n1++) {
      if (gcd(n1, d1) !== 1) continue;
      for (let d2 = 2; d2 < d1; d2++) {
        for (let n2 = 1; n2 < Math.min(d2, n1); n2++) {
          if (gcd(n2, d2) !== 1) continue;
          const diff = new Rational(n1, d1).sub(new Rational(n2, d2));
          if (diff.num <= 0n) continue;
          pairs.push({ n1, d1, n2, d2, diff });
        }
      }
    }
  }
  const out: CompoundFracTuple[] = [];
  for (let i = 0; i < pairs.length && out.length < 450; i++) {
    const p1 = pairs[i];
    for (let j = 0; j < pairs.length && out.length < 450; j++) {
      if (i === j) continue;
      const p2 = pairs[j];
      if (p1.diff.equals(p2.diff)) continue;
      const exact = p1.diff.div(p2.diff);
      const errNoInvert = p1.diff.mul(p2.diff);
      const errInvertFirst = new Rational(1).div(p1.diff).mul(p2.diff);
      const errNaiveSub = new Rational(p1.n1 - p1.n2, p1.d1 - p1.d2).div(
        new Rational(p2.n1 - p2.n2, p2.d1 - p2.d2)
      );
      if (exact.den > 40n || exact.num > 80n) continue;
      const vals = [exact, errNoInvert, errInvertFirst, errNaiveSub];
      if (!allDistinctRationals(vals)) continue;
      if (!allDistinctStrings(vals.map((v) => v.toFractionString()))) continue;
      out.push({
        aNum: p1.n1,
        aDen: p1.d1,
        bNum: p1.n2,
        bDen: p1.d2,
        cNum: p2.n1,
        cDen: p2.d1,
        dNum: p2.n2,
        dDen: p2.d2,
      });
    }
  }
  cachedCompoundFrac = out;
  return cachedCompoundFrac;
}

// ---------------------------------------------------------------------------
// 5. TPL_SIGNED_POWERS (4/5 — keep all literals < 100 so raw stays <= 16)
// ---------------------------------------------------------------------------
export interface SignedPowersTuple {
  b1: number;
  e1: number;
  b2: number;
  e2: number;
  b3: number;
  div3: number;
  e4: number;
}
let cachedSignedPowers: SignedPowersTuple[] | null = null;
export function getSignedPowersSpace(): readonly SignedPowersTuple[] {
  if (cachedSignedPowers) return cachedSignedPowers;
  const out: SignedPowersTuple[] = [];
  const p1s: Array<{ b1: number; e1: number }> = [
    { b1: 2, e1: 4 },
    { b1: 3, e1: 2 },
    { b1: 4, e1: 2 },
    { b1: 5, e1: 2 },
    { b1: 6, e1: 2 },
    { b1: 7, e1: 2 },
    { b1: 8, e1: 2 },
    { b1: 9, e1: 2 },
    { b1: 3, e1: 4 },
  ];
  const b2s = [2, 3, 4];
  const b3Divs: Array<{ b3: number; div3: number }> = [
    { b3: 2, div3: -2 },
    { b3: 3, div3: -3 },
    { b3: 4, div3: -2 },
    { b3: 4, div3: -4 },
    { b3: 4, div3: -8 },
    { b3: 6, div3: -2 },
    { b3: 6, div3: -3 },
    { b3: 6, div3: -4 },
    { b3: 6, div3: -6 },
    { b3: 6, div3: -9 },
    { b3: 6, div3: -12 },
    { b3: 8, div3: -4 },
    { b3: 8, div3: -8 },
    { b3: 9, div3: -3 },
    { b3: 9, div3: -9 },
  ];
  const e4s = [3, 5, 7, 9];

  for (const p1 of p1s) {
    for (const b2 of b2s) {
      for (const bd of b3Divs) {
        for (const e4 of e4s) {
          const e2 = 3;
          const t1 = -(p1.b1 ** p1.e1);
          const t2 = b2 ** e2;
          const t3 = (bd.b3 ** 2) / bd.div3;
          if (!Number.isInteger(t3)) continue;
          const exact = t1 + t2 + t3 + 1;
          const err1 = exact + 2 * (p1.b1 ** p1.e1);
          const err2 = exact - 2 * t2;
          const err3 = exact - 2;
          if (new Set([exact, err1, err2, err3]).size !== 4) continue;
          out.push({ b1: p1.b1, e1: p1.e1, b2, e2, b3: bd.b3, div3: bd.div3, e4 });
          if (out.length >= 450) break;
        }
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedSignedPowers = out;
  return cachedSignedPowers;
}

// ---------------------------------------------------------------------------
// 6. TPL_RADICAL_SUM_TRAP
// ---------------------------------------------------------------------------
export interface RadicalPairTuple {
  a: number;
  b: number;
  c: number;
  d: number;
}
let cachedRadicalPairs: RadicalPairTuple[] | null = null;
export function getRadicalPairSpace(): readonly RadicalPairTuple[] {
  if (cachedRadicalPairs) return cachedRadicalPairs;
  const triples: Array<{ x: number; y: number; h: number }> = [];
  for (let x = 3; x <= 48; x++) {
    for (let y = x + 1; y <= 60; y++) {
      const sumSq = BigInt(x * x + y * y);
      const root = exactIntSqrt(sumSq);
      if (root !== null && Number(root) <= 75) {
        triples.push({ x, y, h: Number(root) });
      }
    }
  }
  const out: RadicalPairTuple[] = [];
  for (const t1 of triples) {
    for (const t2 of triples) {
      // Second radical is sqrt(c^2 - d^2) with c = t2.h and d in {t2.x, t2.y}
      for (const d of [t2.x, t2.y]) {
        const c = t2.h;
        const h2 = d === t2.x ? t2.y : t2.x;
        const h1 = t1.h;
        if (h1 <= h2) continue;
        const exact = h1 - h2;
        const errBoth = t1.x + t1.y - (c - d);
        const errFirst = t1.x + t1.y - h2;
        const errSecond = h1 - (c - d);
        if (new Set([exact, errBoth, errFirst, errSecond]).size !== 4) continue;
        out.push({ a: t1.x, b: t1.y, c, d });
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedRadicalPairs = out;
  return cachedRadicalPairs;
}

// ---------------------------------------------------------------------------
// 7. TPL_SIGNED_TEMP_DELTA
// ---------------------------------------------------------------------------
export interface SignedTempTuple {
  startTemp: number;
  endTemp: number;
  hours: number;
}
let cachedSignedTemp: SignedTempTuple[] | null = null;
export function getSignedTempSpace(): readonly SignedTempTuple[] {
  if (cachedSignedTemp) return cachedSignedTemp;
  const out: SignedTempTuple[] = [];
  for (let startTemp = -30; startTemp <= -6; startTemp += 2) {
    for (let endTemp = Math.abs(startTemp) + 4; endTemp <= 58; endTemp += 2) {
      for (const hours of [4, 5, 6, 8, 9, 10, 12]) {
        const delta = new Rational(endTemp - startTemp);
        const exact = delta.div(new Rational(hours));
        const errSubAbs = new Rational(Math.abs(endTemp - Math.abs(startTemp)), hours);
        const errNoDiv = delta;
        const errOnlyPos = new Rational(endTemp, hours);
        if (
          !isExactWithinDecimals(exact, 2) ||
          !isExactWithinDecimals(errSubAbs, 2) ||
          !isExactWithinDecimals(errOnlyPos, 2)
        ) {
          continue;
        }
        const vals = [exact, errSubAbs, errNoDiv, errOnlyPos];
        if (!allDistinctRationals(vals)) continue;
        if (!allDistinctStrings(vals.map((r) => `${r.toDecimalPT(2, true)} °C/h`))) continue;
        out.push({ startTemp, endTemp, hours });
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedSignedTemp = out;
  return cachedSignedTemp;
}

// ---------------------------------------------------------------------------
// 8. TPL_ABS_NESTED (4/5 — keep all literals < 40 so raw stays 13–14)
// ---------------------------------------------------------------------------
export interface AbsNestedTuple {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
let cachedAbsNested: AbsNestedTuple[] | null = null;
export function getAbsNestedSpace(): readonly AbsNestedTuple[] {
  if (cachedAbsNested) return cachedAbsNested;
  const out: AbsNestedTuple[] = [];
  for (let a = 2; a <= 11; a += 2) {
    for (let bAbs = a + 4; bAbs <= 22; bAbs += 3) {
      const b = -bAbs;
      for (let c = -8; c <= -2; c += 2) {
        for (let d = 4; d <= 12; d += 3) {
          for (let e = 1; e <= 7; e += 2) {
            const f = e + 4 + ((a + d) % 5);
            const inner1 = Math.abs(a - bAbs);
            const term2 = Math.abs(c - d);
            const term3 = Math.abs(e - f);
            const exact = -inner1 + term2 - term3;
            const err1 = inner1 + term2 - term3;
            const err2 = -(a + bAbs) + term2 - term3;
            const err3 = -inner1 + term2 + term3;
            if (new Set([exact, err1, err2, err3]).size !== 4) continue;
            out.push({ a, b, c, d, e, f });
            if (out.length >= 450) break;
          }
          if (out.length >= 450) break;
        }
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedAbsNested = out;
  return cachedAbsNested;
}

// ---------------------------------------------------------------------------
// 9. TPL_WEIGHTED_MEAN
// ---------------------------------------------------------------------------
export interface WeightedMeanTuple {
  n1: number;
  m1Num: number;
  m1Den: number;
  n2: number;
  m2Num: number;
  m2Den: number;
}
let cachedWeightedMean: WeightedMeanTuple[] | null = null;
export function getWeightedMeanSpace(): readonly WeightedMeanTuple[] {
  if (cachedWeightedMean) return cachedWeightedMean;
  const out: WeightedMeanTuple[] = [];
  // Keep n1 + n2 in {20, 25, 30, 40, 50} so exact weighted mean terminates cleanly in 2 decimals,
  // and n1/n2 != 1/2 so errWrongRatio = (m1 + 2*m2)/3 never equals exact!
  const groupPairs: Array<[number, number]> = [
    [8, 12],
    [12, 8],
    [6, 14],
    [14, 6],
    [10, 15],
    [15, 10],
    [5, 20],
    [12, 18],
    [18, 12],
    [9, 21],
    [6, 24],
    [16, 24],
    [24, 16],
    [10, 30],
    [12, 28],
    [15, 35],
    [20, 30],
    [30, 20],
    [14, 21],
    [21, 14],
    [16, 34],
    [18, 32],
  ];
  const halfMarks: Array<[number, number]> = [
    [9, 2],  // 4.5
    [5, 1],  // 5.0
    [11, 2], // 5.5
    [6, 1],  // 6.0
    [13, 2], // 6.5
    [7, 1],  // 7.0
    [15, 2], // 7.5
    [8, 1],  // 8.0
    [17, 2], // 8.5
    [9, 1],  // 9.0
    [19, 2], // 9.5
  ];

  for (const [n1, n2] of groupPairs) {
    if (2 * n1 === n2) continue;
    for (let i = 0; i < halfMarks.length; i++) {
      for (let j = i + 2; j < halfMarks.length; j++) {
        const [m1Num, m1Den] = halfMarks[i];
        const [m2Num, m2Den] = halfMarks[j];
        const m1 = new Rational(m1Num, m1Den);
        const m2 = new Rational(m2Num, m2Den);
        const rn1 = new Rational(n1);
        const rn2 = new Rational(n2);
        const totalN = rn1.add(rn2);
        const exact = rn1.mul(m1).add(rn2.mul(m2)).div(totalN);
        const errSimple = m1.add(m2).div(new Rational(2));
        const errSwapped = rn2.mul(m1).add(rn1.mul(m2)).div(totalN);
        const errWrongRatio = m1.add(m2.mul(new Rational(2))).div(new Rational(3));

        if (
          !isExactWithinDecimals(exact, 2) ||
          !isExactWithinDecimals(errSimple, 2) ||
          !isExactWithinDecimals(errSwapped, 2) ||
          !isExactWithinDecimals(errWrongRatio, 2)
        ) {
          continue;
        }
        const vals = [exact, errSimple, errSwapped, errWrongRatio];
        if (!allDistinctRationals(vals)) continue;
        if (!allDistinctStrings(vals.map((r) => r.toDecimalPT(2, true)))) continue;
        out.push({ n1, m1Num, m1Den, n2, m2Num, m2Den });
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedWeightedMean = out;
  return cachedWeightedMean;
}

// ---------------------------------------------------------------------------
// 10. TPL_MEAN_REMOVAL
// ---------------------------------------------------------------------------
export interface MeanRemovalTuple {
  countInitial: number;
  meanInitial: number;
  k: number;
}
let cachedMeanRemoval: MeanRemovalTuple[] | null = null;
export function getMeanRemovalSpace(): readonly MeanRemovalTuple[] {
  if (cachedMeanRemoval) return cachedMeanRemoval;
  const out: MeanRemovalTuple[] = [];
  // Keep countInitial < 20 and removedValue < 100 so raw stays 10–11 (strictly 3/5)
  const nChoices = [5, 6, 8, 10, 12, 15, 16];
  for (const countInitial of nChoices) {
    for (let meanInitial = 12; meanInitial <= 44; meanInitial += 2) {
      for (let k = 2; k <= 6; k++) {
        const removedValue = meanInitial + k * (countInitial - 1);
        if (removedValue >= 100) continue;
        const initialSum = new Rational(countInitial * meanInitial);
        const remainingSum = initialSum.sub(new Rational(removedValue));
        const exact = remainingSum.div(new Rational(countInitial - 1));
        const errKeepDen = remainingSum.div(new Rational(countInitial));
        const errShiftOverN = new Rational(meanInitial).sub(
          new Rational(removedValue - meanInitial, countInitial)
        );
        const errInvertDir = new Rational(meanInitial + k);
        if (!isExactWithinDecimals(errKeepDen, 2) || !isExactWithinDecimals(errShiftOverN, 2)) {
          continue;
        }
        const vals = [exact, errKeepDen, errShiftOverN, errInvertDir];
        if (!allDistinctRationals(vals)) continue;
        if (!allDistinctStrings(vals.map((r) => r.toDecimalPT(2, true)))) continue;
        out.push({ countInitial, meanInitial, k });
        if (out.length >= 420) break;
      }
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedMeanRemoval = out;
  return cachedMeanRemoval;
}

// ---------------------------------------------------------------------------
// 11. TPL_AVG_SPEED_UNEQUAL
// Keep d1 + d2 < 500 so math difficulty remains strictly 3/5.
// ---------------------------------------------------------------------------
export interface AvgSpeedTuple {
  d1: number;
  s1: number;
  d2: number;
  s2: number;
}
let cachedAvgSpeed: AvgSpeedTuple[] | null = null;
export function getAvgSpeedSpace(): readonly AvgSpeedTuple[] {
  if (cachedAvgSpeed) return cachedAvgSpeed;
  const out: AvgSpeedTuple[] = [];
  const speeds1 = [12, 15, 18, 20, 24, 25, 30, 36, 40];
  const speeds2 = [24, 30, 36, 40, 45, 50, 60, 72, 75, 80, 90];
  for (const s1 of speeds1) {
    for (const s2 of speeds2) {
      if (s2 <= s1 + 5) continue;
      for (let t1 = 1; t1 <= 4; t1++) {
        for (let t2 = 1; t2 <= 5; t2++) {
          if (t1 === t2) continue;
          const d1 = s1 * t1;
          const d2 = s2 * t2;
          if (d1 === d2 || d1 + d2 >= 480) continue;
          const exact = new Rational(d1 + d2, t1 + t2);
          const errArith = new Rational(s1 + s2, 2);
          const errHarm = new Rational(2 * s1 * s2, s1 + s2);
          const errDistW = new Rational(d1 * s1 + d2 * s2, d1 + d2);
          if (!isExactWithinDecimals(exact, 2)) continue;
          const vals = [exact, errArith, errHarm, errDistW];
          if (!allDistinctRationals(vals)) continue;
          if (!allDistinctStrings(vals.map((r) => `${r.toDecimalPT(2, true)} km/h`))) continue;
          out.push({ d1, s1, d2, s2 });
          if (out.length >= 450) break;
        }
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedAvgSpeed = out;
  return cachedAvgSpeed;
}

// ---------------------------------------------------------------------------
// 12. TPL_LCM_REMAINDER
// Keep d1 < 30, d2 < 30, maxBound < 500 so math difficulty stays strictly 3/5.
// ---------------------------------------------------------------------------
export interface LcmRemainderTuple {
  d1: number;
  d2: number;
  rem: number;
  minBound: number;
  maxBound: number;
  multSum: number;
}
let cachedLcmRemainder: LcmRemainderTuple[] | null = null;
export function getLcmRemainderSpace(): readonly LcmRemainderTuple[] {
  if (cachedLcmRemainder) return cachedLcmRemainder;
  const out: LcmRemainderTuple[] = [];
  for (let d1 = 6; d1 <= 22; d1 += 2) {
    for (let d2 = d1 + 2; d2 <= 28; d2++) {
      if (gcd(d1, d2) <= 1 || d2 % d1 === 0) continue;
      const m = lcm(d1, d2);
      if (m < 24 || m > 120) continue;
      for (let rem = 2; rem < Math.min(d1, 10); rem++) {
        for (let k = 2; k <= 4; k++) {
          const mult = k * m;
          const exact = mult + rem;
          const minBound = mult - rem - 5;
          const maxBound = exact + Math.min(18, m - rem - 2);
          if (minBound <= 20 || maxBound >= 480) continue;
          if (maxBound - minBound >= m) continue;
          // Ensure unique solution in (minBound, maxBound)
          let solCount = 0;
          for (let j = 1; j * m + rem < maxBound; j++) {
            if (j * m + rem > minBound) solCount++;
          }
          if (solCount !== 1) continue;
          const errNoRem = mult;
          const errSubRem = mult - rem;
          if (errSubRem <= minBound) continue;
          // Find a multSum so errSumDivisors lies inside (minBound, maxBound) and is distinct
          const sumD = d1 + d2;
          let chosenMultSum = 0;
          for (let ms = 2; ms <= 15; ms++) {
            const cand = ms * sumD + rem;
            if (
              cand > minBound &&
              cand < maxBound &&
              new Set([exact, errNoRem, errSubRem, cand]).size === 4
            ) {
              chosenMultSum = ms;
              break;
            }
          }
          if (chosenMultSum === 0) continue;
          out.push({ d1, d2, rem, minBound, maxBound, multSum: chosenMultSum });
          if (out.length >= 420) break;
        }
        if (out.length >= 420) break;
      }
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedLcmRemainder = out;
  return cachedLcmRemainder;
}

// ---------------------------------------------------------------------------
// 13. TPL_GCD_KITS
// Keep qty1 < 500, qty2 < 500 and even g so g/2 is integer and difficulty stays 3/5.
// ---------------------------------------------------------------------------
export interface GcdKitsTuple {
  qty1: number;
  qty2: number;
}
let cachedGcdKits: GcdKitsTuple[] | null = null;
export function getGcdKitsSpace(): readonly GcdKitsTuple[] {
  if (cachedGcdKits) return cachedGcdKits;
  const out: GcdKitsTuple[] = [];
  for (let g = 6; g <= 48; g += 2) {
    for (let p = 2; p <= 8; p++) {
      for (let q = p + 1; q <= 11; q++) {
        if (gcd(p, q) !== 1) continue;
        const qty1 = g * p;
        const qty2 = g * q;
        if (qty1 >= 480 || qty2 >= 480) continue;
        const exact = p + q;
        const errNonMax = exact * 2;
        const l = lcm(qty1, qty2);
        if (new Set([exact, g, errNonMax, l]).size !== 4) continue;
        out.push({ qty1, qty2 });
        if (out.length >= 420) break;
      }
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedGcdKits = out;
  return cachedGcdKits;
}

// ---------------------------------------------------------------------------
// 14. TPL_MODULAR_NEG
// Keep divisor < 20 and |offset| < 50 so math difficulty stays strictly 3/5,
// and -divisor < coef*rem + offset < 0 so raw + divisor === exact.
// ---------------------------------------------------------------------------
export interface ModularNegTuple {
  divisor: number;
  rem: number;
  coef: number;
  offset: number;
  minN: number;
}
let cachedModularNeg: ModularNegTuple[] | null = null;
export function getModularNegSpace(): readonly ModularNegTuple[] {
  if (cachedModularNeg) return cachedModularNeg;
  const out: ModularNegTuple[] = [];
  for (let divisor = 7; divisor <= 19; divisor++) {
    for (let rem = 1; rem <= 5; rem++) {
      if (rem >= divisor) continue;
      for (let coef = 2; coef <= 4; coef++) {
        const base = coef * rem;
        for (let absOffset = base + 1; absOffset < base + divisor; absOffset++) {
          const offset = -absOffset;
          const raw = base + offset; // strictly in (-divisor, 0)
          if (raw >= 0 || raw <= -divisor) continue;
          const minN = divisor + rem;
          if (coef * minN + offset <= 0) continue;
          const exact = euclideanMod(raw, divisor);
          const absErr = Math.abs(raw);
          const signFlip = euclideanMod(coef * rem - offset, divisor);
          if (new Set([exact, raw, absErr, signFlip]).size !== 4) continue;
          out.push({ divisor, rem, coef, offset, minN });
          if (out.length >= 450) break;
        }
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedModularNeg = out;
  return cachedModularNeg;
}

// ---------------------------------------------------------------------------
// 15. TPL_DIVISIBILITY_DIGIT
// ---------------------------------------------------------------------------
export interface DivisibilityTuple {
  baseNumber: number;
  div1: number;
  div2: number;
}
let cachedDivisibility: DivisibilityTuple[] | null = null;
export function getDivisibilitySpace(): readonly DivisibilityTuple[] {
  if (cachedDivisibility) return cachedDivisibility;
  const out: DivisibilityTuple[] = [];
  const divPairs: Array<[number, number]> = [
    [6, 8],
    [6, 9],
    [6, 10],
    [8, 10],
    [8, 12],
    [9, 12],
    [10, 12],
    [10, 15],
    [12, 15],
    [12, 16],
    [12, 18],
    [14, 21],
    [15, 20],
    [16, 24],
    [18, 24],
  ];
  for (const [div1, div2] of divPairs) {
    const m = lcm(div1, div2);
    const p = div1 * div2;
    const maxD = Math.max(div1, div2);
    let added = 0;
    for (let baseNumber = 121; baseNumber <= 980 && added < 32; baseNumber += 7) {
      const r = euclideanMod(baseNumber, m);
      if (r === 0) continue;
      const exact = m - r;
      const errP = p - euclideanMod(baseNumber, p);
      const errMaxD = maxD - euclideanMod(baseNumber, maxD);
      if (new Set([exact, r, errP, errMaxD]).size !== 4) continue;
      out.push({ baseNumber, div1, div2 });
      added++;
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedDivisibility = out;
  return cachedDivisibility;
}

// ---------------------------------------------------------------------------
// 16. TPL_RATIO_SHIFT
// Keep totalInitial < 500 so math difficulty stays strictly 3/5.
// ---------------------------------------------------------------------------
export interface RatioShiftTuple {
  totalInitial: number;
  r1A: number;
  r1B: number;
  r2A: number;
  r2B: number;
}
let cachedRatioShift: RatioShiftTuple[] | null = null;
export function getRatioShiftSpace(): readonly RatioShiftTuple[] {
  if (cachedRatioShift) return cachedRatioShift;
  const out: RatioShiftTuple[] = [];
  const ratioPairs: Array<[number, number, number, number]> = [
    [2, 3, 1, 2],
    [2, 3, 1, 3],
    [2, 3, 1, 4],
    [3, 4, 1, 2],
    [3, 4, 1, 3],
    [3, 5, 1, 2],
    [3, 5, 1, 3],
    [4, 5, 1, 2],
    [4, 5, 2, 5],
    [3, 2, 1, 2],
    [3, 2, 1, 3],
    [5, 3, 1, 2],
    [5, 4, 1, 2],
    [2, 1, 1, 2],
    [2, 1, 2, 3],
    [4, 3, 1, 2],
    [5, 6, 1, 2],
    [5, 6, 1, 3],
  ];
  for (const [r1A, r1B, r2A, r2B] of ratioPairs) {
    if (r1A * r2B <= r2A * r1B) continue;
    const sum1 = r1A + r1B;
    let added = 0;
    for (let k = 3; k <= 45 && added < 26; k++) {
      const totalInitial = k * sum1;
      if (totalInitial < 30 || totalInitial >= 450) continue;
      const alcR = new Rational(totalInitial * r1A, sum1);
      const watR = new Rational(totalInitial * r1B, sum1);
      const targetWatR = alcR.mul(new Rational(r2B, r2A));
      if (!targetWatR.isInteger()) continue;
      const exactR = targetWatR.sub(watR);
      if (exactR.num <= 0n) continue;
      const errFixedTotalR = new Rational(totalInitial * r2B, r2A + r2B).sub(watR).abs();
      if (errFixedTotalR.num === 0n) continue;
      const vals = [exactR, targetWatR, alcR, errFixedTotalR];
      if (!allDistinctRationals(vals)) continue;
      const errFixedText = errFixedTotalR.isTerminatingDecimal()
        ? `${errFixedTotalR.toDecimalPT(2, true)} litros`
        : `${errFixedTotalR.toFractionString()} litros`;
      const strs = [
        `${exactR.toFractionString()} litros`,
        `${targetWatR.toFractionString()} litros`,
        `${alcR.toFractionString()} litros`,
        errFixedText,
      ];
      if (!allDistinctStrings(strs)) continue;
      out.push({ totalInitial, r1A, r1B, r2A, r2B });
      added++;
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedRatioShift = out;
  return cachedRatioShift;
}

// ---------------------------------------------------------------------------
// 17. TPL_INVERSE_PROP_WORK
// Keep initialWorkers * plannedDays < 1000 so math difficulty stays strictly 3/5.
// ---------------------------------------------------------------------------
export interface InversePropWorkTuple {
  initialWorkers: number;
  plannedDays: number;
  daysWorkedBeforeChange: number;
  workersAdded: number;
}
let cachedInverseProp: InversePropWorkTuple[] | null = null;
export function getInversePropWorkSpace(): readonly InversePropWorkTuple[] {
  if (cachedInverseProp) return cachedInverseProp;
  const out: InversePropWorkTuple[] = [];
  for (let initialWorkers = 3; initialWorkers <= 12; initialWorkers++) {
    for (let workersAdded = 2; workersAdded <= 10; workersAdded++) {
      const newTeam = initialWorkers + workersAdded;
      const step = newTeam / gcd(initialWorkers, newTeam);
      for (let m = 2; m <= 6; m++) {
        const remPlanned = m * step;
        for (let daysWorkedBeforeChange = 2; daysWorkedBeforeChange <= 10; daysWorkedBeforeChange += 2) {
          const plannedDays = daysWorkedBeforeChange + remPlanned;
          if (plannedDays > 45 || initialWorkers * plannedDays >= 950) continue;
          const remDays = new Rational(initialWorkers * remPlanned, newTeam);
          const exactTotal = new Rational(daysWorkedBeforeChange).add(remDays);
          const errOnlyRem = remDays;
          const errIgnoreElapsed = new Rational(initialWorkers * plannedDays, newTeam);
          const errDirectProp = new Rational(daysWorkedBeforeChange).add(
            new Rational(remPlanned * newTeam, initialWorkers)
          );
          if (
            !isExactWithinDecimals(errIgnoreElapsed, 2) ||
            !isExactWithinDecimals(errDirectProp, 2)
          ) {
            continue;
          }
          const vals = [exactTotal, errOnlyRem, errIgnoreElapsed, errDirectProp];
          if (!allDistinctRationals(vals)) continue;
          if (!allDistinctStrings(vals.map((r) => `${r.toDecimalPT(2, true)} dias`))) continue;
          out.push({ initialWorkers, plannedDays, daysWorkedBeforeChange, workersAdded });
          if (out.length >= 420) break;
        }
        if (out.length >= 420) break;
      }
      if (out.length >= 420) break;
    }
    if (out.length >= 420) break;
  }
  cachedInverseProp = out;
  return cachedInverseProp;
}

// ---------------------------------------------------------------------------
// 18. TPL_DECIMAL_ROUNDING
// ---------------------------------------------------------------------------
export interface DecimalRoundingTuple {
  baseQty: number;
  basePrice: number;
  targetQty: number;
}
let cachedDecimalRounding: DecimalRoundingTuple[] | null = null;
export function getDecimalRoundingSpace(): readonly DecimalRoundingTuple[] {
  if (cachedDecimalRounding) return cachedDecimalRounding;
  const out: DecimalRoundingTuple[] = [];
  const baseQtys = [3, 6, 7, 9, 11, 12];
  for (const baseQty of baseQtys) {
    for (let basePrice = 10; basePrice <= 85; basePrice += 5) {
      if (basePrice % baseQty === 0) continue;
      const unitExact = new Rational(basePrice, baseQty);
      if (unitExact.isTerminatingDecimal()) continue;
      for (let targetQty = 4; targetQty <= 19; targetQty++) {
        if ((basePrice * targetQty) % baseQty === 0) continue;
        const unitRounded = Rational.fromDecimalString(unitExact.toDecimalPT(2, false));
        const exact = unitExact.mul(new Rational(targetQty));
        if (exact.isTerminatingDecimal()) continue;
        const exactRounded = Rational.fromDecimalString(exact.toDecimalPT(2, false));
        const primaryErr = unitRounded.mul(new Rational(targetQty));
        const primaryUnit = primaryErr.equals(exactRounded)
          ? unitRounded.add(new Rational(1, 100))
          : unitRounded;
        const altUnit = primaryUnit.gt(unitExact)
          ? primaryUnit.sub(new Rational(1, 100))
          : primaryUnit.add(new Rational(1, 100));
        const truncFinalCents = (exact.num * 100n) / exact.den;
        const truncFinal = new Rational(truncFinalCents, 100n);
        const strs = [
          exact.toBRL(),
          primaryUnit.mul(new Rational(targetQty)).toBRL(),
          altUnit.mul(new Rational(targetQty)).toBRL(),
          truncFinal.toBRL(),
        ];
        if (!allDistinctStrings(strs)) continue;
        out.push({ baseQty, basePrice, targetQty });
        if (out.length >= 450) break;
      }
      if (out.length >= 450) break;
    }
    if (out.length >= 450) break;
  }
  cachedDecimalRounding = out;
  return cachedDecimalRounding;
}

export interface TemplateCardinalitySummary {
  templateId: TemplateId;
  uniqueMathInstances: number;
  note: string;
}

export function getTemplateParameterSpaceStats(): TemplateCardinalitySummary[] {
  return [
    { templateId: 'TPL_PCT_CHAIN', uniqueMathInstances: getPctChainSpace().length, note: 'Espaço parametrizado (pct1, pct2, pct3)' },
    { templateId: 'TPL_PCT_REVERSE_RECOVERY', uniqueMathInstances: getPctReverseSpace().discounts.length, note: 'Teto matemático 1D: descontos inteiros com 100d/(100-d) decimal finito ≤2 casas (preço inicial é cosmético)' },
    { templateId: 'TPL_FRAC_REMAINDER', uniqueMathInstances: getFracRemainderSpace().length, note: 'Espaço parametrizado (f1, f2, rem)' },
    { templateId: 'TPL_COMPOUND_FRAC_DIV', uniqueMathInstances: getCompoundFracSpace().length, note: 'Espaço parametrizado (4 frações próprias irredutíveis)' },
    { templateId: 'TPL_SIGNED_POWERS', uniqueMathInstances: getSignedPowersSpace().length, note: 'Espaço parametrizado (b1, e1, b2, b3, div3, e4)' },
    { templateId: 'TPL_RADICAL_SUM_TRAP', uniqueMathInstances: getRadicalPairSpace().length, note: 'Espaço parametrizado de pares de ternas pitagóricas' },
    { templateId: 'TPL_SIGNED_TEMP_DELTA', uniqueMathInstances: getSignedTempSpace().length, note: 'Espaço parametrizado (startTemp, endTemp, hours)' },
    { templateId: 'TPL_ABS_NESTED', uniqueMathInstances: getAbsNestedSpace().length, note: 'Espaço parametrizado (a, b, c, d, e, f)' },
    { templateId: 'TPL_WEIGHTED_MEAN', uniqueMathInstances: getWeightedMeanSpace().length, note: 'Espaço parametrizado (n1, n2, m1, m2)' },
    { templateId: 'TPL_MEAN_REMOVAL', uniqueMathInstances: getMeanRemovalSpace().length, note: 'Espaço parametrizado (n, média, k)' },
    { templateId: 'TPL_AVG_SPEED_UNEQUAL', uniqueMathInstances: getAvgSpeedSpace().length, note: 'Espaço parametrizado (d1, s1, d2, s2)' },
    { templateId: 'TPL_LCM_REMAINDER', uniqueMathInstances: getLcmRemainderSpace().length, note: 'Espaço parametrizado (d1, d2, rem, intervalo)' },
    { templateId: 'TPL_GCD_KITS', uniqueMathInstances: getGcdKitsSpace().length, note: 'Espaço parametrizado (qty1, qty2 com MDC par)' },
    { templateId: 'TPL_MODULAR_NEG', uniqueMathInstances: getModularNegSpace().length, note: 'Espaço parametrizado (divisor, rem, coef, offset)' },
    { templateId: 'TPL_DIVISIBILITY_DIGIT', uniqueMathInstances: getDivisibilitySpace().length, note: 'Espaço parametrizado (baseNumber, div1, div2)' },
    { templateId: 'TPL_RATIO_SHIFT', uniqueMathInstances: getRatioShiftSpace().length, note: 'Espaço parametrizado (total, r1, r2)' },
    { templateId: 'TPL_INVERSE_PROP_WORK', uniqueMathInstances: getInversePropWorkSpace().length, note: 'Espaço parametrizado (equipe, prazo, fase, reforço)' },
    { templateId: 'TPL_DECIMAL_ROUNDING', uniqueMathInstances: getDecimalRoundingSpace().length, note: 'Espaço parametrizado (baseQty, basePrice, targetQty)' },
  ];
}
