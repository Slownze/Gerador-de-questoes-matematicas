import { DifficultyFactorScores, DifficultyRubricResult, MathQuestion } from './types';

/**
 * Independent, transparent heuristic rubric for estimating Mathematical Difficulty (1–5)
 * purely from structural properties of ProblemSpec and operations — NEVER copies requestedDifficulty.
 *
 * Factors (raw total 0..20):
 *  - stepsScore (0..4): distinct algorithmic steps required
 *  - operationsVarietyScore (0..3): distinct operation families combined
 *  - conceptCombinationScore (0..3): multi-concept synthesis required
 *  - abstractionScore (0..3): symbolic variables / invariant modeling / base shifting
 *  - numericComplexityScore (0..2): fractions, negative bases, repeating decimals, modular rings
 *  - conditionInterpretationScore (0..3): contextual constraints (intervals, phase changes, unequal legs)
 *  - operationalRiskScore (0..2): precedence/sign/rounding/remainder error exposure
 *
 * Mapping (within Arithmetic):
 *  0..4   -> 1 (Elementar)
 *  5..7   -> 2 (Básica)
 *  8..12  -> 3 (Intermediária)
 *  13..16 -> 4 (Difícil)
 *  17..20 -> 5 (Avançada)
 */
export function evaluateMathDifficultyRubric(question: MathQuestion): DifficultyRubricResult {
  const s = question.spec;
  let stepsScore = 2;
  let operationsVarietyScore = 1;
  let conceptCombinationScore = 1;
  let abstractionScore = 1;
  let numericComplexityScore = 1;
  let conditionInterpretationScore = 1;
  let operationalRiskScore = 1;

  switch (s.kind) {
    case 'pct_chain':
      stepsScore = 3; // 3 multiplicative updates + delta conversion
      operationsVarietyScore = 2; // percentages, decimal/rational mul, subtraction
      conceptCombinationScore = 1;
      abstractionScore = 2; // symbolic base 100
      numericComplexityScore = 1;
      conditionInterpretationScore = 2; // sequential base-change text
      operationalRiskScore = 1;
      break;

    case 'pct_reverse_recovery':
      stepsScore = 2; // discounted price, diff, divide by new base
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 2; // inverse base shift
      numericComplexityScore = 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;

    case 'frac_remainder_total':
      stepsScore = 3; // rem1, step2 frac, remFinal, inverse division
      operationsVarietyScore = 2;
      conceptCombinationScore = 2; // complementary fractions + inverse total reconstruction
      abstractionScore = 2;
      numericComplexityScore = 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;

    case 'compound_frac_div':
      stepsScore = 3; // 2 common denominators + division + reduction
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 2; // 4 unlike denominators
      conditionInterpretationScore = 1;
      operationalRiskScore = 2; // inversion & reduction risk
      break;

    case 'expr_ast': {
      const expr = s.expression;
      const hasPow = expr.includes('^');
      const hasAbs = expr.includes('|');
      const hasDiv = expr.includes('/');
      const opCount = (expr.match(/[+\-*/^|]/g) ?? []).length;
      stepsScore = opCount >= 8 ? 3 : opCount >= 4 ? 2 : 1;
      operationsVarietyScore = (hasPow ? 1 : 0) + (hasAbs ? 1 : 0) + (hasDiv ? 1 : 0) + 1;
      operationsVarietyScore = Math.min(3, operationsVarietyScore);
      conceptCombinationScore = hasPow && hasDiv ? 2 : hasAbs ? 1 : 0;
      abstractionScore = 1;
      numericComplexityScore = expr.includes('-') ? 1 : 0;
      conditionInterpretationScore = 1;
      operationalRiskScore = hasPow || hasAbs ? 2 : 1;
      break;
    }

    case 'radical_pythagorean_expr':
      stepsScore = 3; // 4 squares, sum/diff, 2 roots, subtraction
      operationsVarietyScore = 2; // powers, roots, add/sub
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 2; // non-linearity of radical
      break;

    case 'signed_temp_delta':
      stepsScore = 2; // signed delta + rate division
      operationsVarietyScore = 2; // signed subtraction + division
      conceptCombinationScore = 1; // integers + rate
      abstractionScore = 1;
      numericComplexityScore = 1; // negative integer
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;

    case 'weighted_mean':
      stepsScore = 3; // sum1, sum2, combine, divide
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 2; // unequal group weights
      operationalRiskScore = 1;
      break;

    case 'mean_removal':
      stepsScore = 2; // initial sum, subtract outlier, divide by n-1
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 2; // denominator update n -> n-1
      operationalRiskScore = 1;
      break;

    case 'avg_speed_unequal':
      stepsScore = 3; // t1, t2, totalD/totalT
      operationsVarietyScore = 2;
      conceptCombinationScore = 2; // rate inverse + composite mean
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 2; // unequal distances
      operationalRiskScore = 1;
      break;

    case 'lcm_common_remainder':
      stepsScore = 3; // LCM + k*m + r + interval filtering
      operationsVarietyScore = 2;
      conceptCombinationScore = 2; // LCM + modular remainder + interval bound
      abstractionScore = 2;
      numericComplexityScore = 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;

    case 'gcd_kits_items_per_kit':
      stepsScore = 2; // GCD + 2 divisions + sum
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 2; // kits vs items per kit
      operationalRiskScore = 1;
      break;

    case 'modular_linear':
      stepsScore = 2; // substitute + negative Euclidean reduction
      operationsVarietyScore = 2;
      conceptCombinationScore = 2; // algebraic n = dk + r + Euclidean mod
      abstractionScore = 2; // symbolic n
      numericComplexityScore = 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 2; // negative remainder reduction
      break;

    case 'divisibility_min_addition':
      stepsScore = 2; // LCM + mod + complement
      operationsVarietyScore = 2;
      conceptCombinationScore = 2; // divisibility + LCM + remainder complement
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;

    case 'ratio_shift_add_second':
      stepsScore = 3; // initial parts, invariant part, new target, delta
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 2; // invariant modeling
      numericComplexityScore = 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;

    case 'inverse_prop_work':
      stepsScore = 3; // remaining work, inverse rate, total days
      operationsVarietyScore = 2;
      conceptCombinationScore = 2; // inverse proportion + two-phase timeline
      abstractionScore = 1;
      numericComplexityScore = 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;

    case 'decimal_unit_rounding':
      stepsScore = 2; // exact unit fraction, scale, final half-up rounding
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 2; // repeating decimal
      conditionInterpretationScore = 1;
      operationalRiskScore = 2; // premature rounding exposure
      break;
  }

  const rawTotal =
    stepsScore +
    operationsVarietyScore +
    conceptCombinationScore +
    abstractionScore +
    numericComplexityScore +
    conditionInterpretationScore +
    operationalRiskScore;

  let estimated: number;
  if (rawTotal <= 4) estimated = 1;
  else if (rawTotal <= 7) estimated = 2;
  else if (rawTotal <= 12) estimated = 3;
  else if (rawTotal <= 16) estimated = 4;
  else estimated = 5;

  const requested = question.requestedMathDifficulty;
  const divergence = estimated - requested;
  const matchesRequested = estimated === requested;

  const factors: DifficultyFactorScores = {
    stepsScore,
    operationsVarietyScore,
    conceptCombinationScore,
    abstractionScore,
    numericComplexityScore,
    conditionInterpretationScore,
    operationalRiskScore,
    rawTotal,
  };

  const levelNames: Record<number, string> = {
    1: 'Elementar',
    2: 'Básica',
    3: 'Intermediária',
    4: 'Difícil',
    5: 'Avançada',
  };

  const rationale = `Pontuação estrutural ${rawTotal}/20 (etapas ${stepsScore}/4, operações ${operationsVarietyScore}/3, combinação ${conceptCombinationScore}/3, abstração ${abstractionScore}/3, números ${numericComplexityScore}/2, condições ${conditionInterpretationScore}/3, risco operacional ${operationalRiskScore}/2) → Nível estimado ${estimated}/5 (${levelNames[estimated]}).`;

  return {
    requested,
    estimated,
    matchesRequested,
    divergence,
    factors,
    rationale,
    disclaimer:
      'Estimativa heurística baseada em rubrica estrutural determinística; não constitui calibração psicométrica empírica (TRI).',
  };
}
