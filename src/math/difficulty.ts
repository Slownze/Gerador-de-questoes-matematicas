import { DifficultyFactorScores, DifficultyRubricResult, MathQuestion } from './types';

/**
 * Independent, transparent heuristic rubric for estimating Mathematical Difficulty (1–5)
 * from structural AND instance-level properties (steps, operations, parameter magnitudes,
 * fractions/negatives/radicals, abstraction, constraints, operational risk).
 *
 * NEVER copies requestedMathDifficulty.
 * NEVER equates to empirical psychometric difficulty (TRI).
 *
 * Factor weights (raw total 0..20):
 *  - stepsScore (0..4): algorithmic stages required (base model + actual step count / operator depth)
 *  - operationsVarietyScore (0..3): distinct arithmetic operation families combined
 *  - conceptCombinationScore (0..3): multi-concept synthesis & active domain/parameter constraints
 *  - abstractionScore (0..3): symbolic variables, invariant modeling, base shifting, modular classes
 *  - numericComplexityScore (0..2): parameter magnitudes, unlike denominators, negatives, repeating decimals
 *  - conditionInterpretationScore (0..3): contextual conditions, intervals, phase changes, constraints
 *  - operationalRiskScore (0..2): precedence, sign, rounding, or remainder error exposure
 *
 * Level mapping (Arithmetic):
 *  0..4   -> 1 (Elementar)
 *  5..8   -> 2 (Básica)
 *  9..12  -> 3 (Intermediária)
 *  13..16 -> 4 (Difícil)
 *  17..20 -> 5 (Avançada)
 */
export interface DifficultyDimensionSpec {
  key: keyof Omit<DifficultyFactorScores, 'rawTotal'>;
  label: string;
  maxPoints: number;
  description: string;
}

export const MATH_DIFFICULTY_RUBRIC_SPEC: {
  scale: { min: 1; max: 5 };
  maxRawScore: 20;
  nature: 'heuristic_structural_estimate';
  dimensions: readonly DifficultyDimensionSpec[];
  thresholds: ReadonlyArray<{ level: 1 | 2 | 3 | 4 | 5; name: string; minRaw: number; maxRaw: number }>;
} = {
  scale: { min: 1, max: 5 },
  maxRawScore: 20,
  nature: 'heuristic_structural_estimate',
  dimensions: [
    { key: 'stepsScore', label: 'Etapas algorítmicas', maxPoints: 4, description: 'Quantidade e encadeamento de etapas reais de resolução.' },
    { key: 'operationsVarietyScore', label: 'Variedade de operações', maxPoints: 3, description: 'Famílias distintas de operações aritméticas combinadas.' },
    { key: 'conceptCombinationScore', label: 'Combinação conceitual', maxPoints: 3, description: 'Síntese de múltiplos conceitos e restrições de domínio.' },
    { key: 'abstractionScore', label: 'Abstração e modelagem', maxPoints: 3, description: 'Invariantes, mudança de base, classes modulares e representação simbólica.' },
    { key: 'numericComplexityScore', label: 'Complexidade numérica', maxPoints: 2, description: 'Magnitude dos parâmetros, denominadores distintos, sinais negativos e dízimas.' },
    { key: 'conditionInterpretationScore', label: 'Interpretação de condições', maxPoints: 3, description: 'Restrições contextuais, intervalos, mudança de fase ou taxa composta.' },
    { key: 'operationalRiskScore', label: 'Risco operacional', maxPoints: 2, description: 'Exposição a erros de precedência, sinal, módulo, resto euclidiano ou arredondamento.' },
  ],
  thresholds: [
    { level: 1, name: 'Elementar', minRaw: 0, maxRaw: 4 },
    { level: 2, name: 'Básica', minRaw: 5, maxRaw: 8 },
    { level: 3, name: 'Intermediária', minRaw: 9, maxRaw: 12 },
    { level: 4, name: 'Difícil', minRaw: 13, maxRaw: 16 },
    { level: 5, name: 'Avançada', minRaw: 17, maxRaw: 20 },
  ],
};

export function evaluateMathDifficultyRubric(question: MathQuestion): DifficultyRubricResult {
  const s = question.spec;
  const paramValues = Object.values(question.parameters).filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  const maxAbsParam = paramValues.reduce((acc, v) => Math.max(acc, Math.abs(v)), 0);
  const hasNegativeParam = paramValues.some((v) => v < 0);
  const extraStepsBonus = question.stepByStep.length >= 6 ? 1 : 0;
  const extraConstraintsBonus =
    question.parameterConstraints.length + question.domainConstraints.length >= 7 ? 1 : 0;
  const largeNumberBonus = maxAbsParam >= 500 ? 1 : 0;

  let stepsScore = 1;
  let operationsVarietyScore = 1;
  let conceptCombinationScore = 0;
  let abstractionScore = 0;
  let numericComplexityScore = 0;
  let conditionInterpretationScore = 0;
  let operationalRiskScore = 0;

  switch (s.kind) {
    case 'pct_chain': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 2;
      numericComplexityScore =
        s.pct1 % 5 !== 0 || s.pct2 % 5 !== 0 || s.pct3 % 5 !== 0 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;
    }

    case 'pct_reverse_recovery': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 2;
      numericComplexityScore = s.initialPrice >= 500 || s.discountPct % 10 !== 0 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;
    }

    case 'frac_remainder_total': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 2;
      abstractionScore = 2;
      numericComplexityScore = s.den1 >= 8 || s.den2 >= 8 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;
    }

    case 'compound_frac_div': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      const maxDen = Math.max(s.aDen, s.bDen, s.cDen, s.dDen);
      numericComplexityScore = maxDen >= 6 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 2;
      break;
    }

    case 'expr_ast': {
      const expr = s.expression.replace(/\u2212/g, '-');
      const hasPow = expr.includes('^');
      const hasAbs = expr.includes('|');
      const hasDiv = expr.includes('/') || expr.includes('÷');
      const hasMul = expr.includes('*') || expr.includes('×') || /\d\(/.test(expr);
      const hasAddSub = /[+\-]/.test(expr.slice(1));
      const opCount = (expr.match(/[+\-*/÷×^|]/g) ?? []).length;
      const nums = (expr.match(/\d+/g) ?? []).map((n) => Number(n));
      const maxNum = nums.reduce((a, b) => Math.max(a, b), 0);

      stepsScore = opCount >= 12 ? 4 : opCount >= 7 ? 3 : opCount >= 3 ? 2 : 1;
      const distinctOps =
        (hasAddSub ? 1 : 0) +
        (hasMul || hasDiv ? 1 : 0) +
        (hasPow ? 1 : 0) +
        (hasAbs ? 1 : 0);
      operationsVarietyScore = Math.min(3, Math.max(1, distinctOps));
      conceptCombinationScore =
        (hasPow ? 1 : 0) + (hasAbs ? 1 : 0) + (hasDiv ? 1 : 0);
      abstractionScore =
        hasPow && hasAbs && hasDiv ? 3 : hasPow || hasAbs ? 1 : 0;
      numericComplexityScore =
        maxNum >= 100 || (expr.includes('-') && hasDiv)
          ? 2
          : expr.includes('-') || maxNum >= 20
            ? 1
            : 0;
      conditionInterpretationScore =
        opCount >= 10 ? 2 : hasPow || hasAbs ? 1 : 0;
      operationalRiskScore =
        hasPow && hasAbs
          ? 2
          : hasPow || hasAbs || (hasDiv && expr.includes('-'))
            ? 2
            : opCount >= 3
              ? 1
              : 0;
      break;
    }

    case 'radical_pythagorean_expr': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      const maxLeg = Math.max(s.a, s.b, s.c, s.d);
      numericComplexityScore = maxLeg >= 20 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 2;
      break;
    }

    case 'signed_temp_delta': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = Math.abs(s.startTemp) >= 50 || s.endTemp >= 50 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;
    }

    case 'weighted_mean': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = s.n1 + s.n2 >= 100 ? 2 : 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;
    }

    case 'mean_removal': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = s.countInitial >= 20 || s.removedValue >= 100 ? 2 : 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;
    }

    case 'avg_speed_unequal': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 2;
      abstractionScore = 1;
      numericComplexityScore = s.dist1 + s.dist2 >= 500 ? 2 : 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;
    }

    case 'lcm_common_remainder': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 2;
      abstractionScore = 2;
      numericComplexityScore = s.maxBound >= 1000 || s.d1 >= 30 || s.d2 >= 30 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;
    }

    case 'gcd_kits_items_per_kit': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = s.qty1 >= 500 || s.qty2 >= 500 ? 2 : 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;
    }

    case 'modular_linear': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 2;
      abstractionScore = 2;
      numericComplexityScore = s.divisor >= 20 || Math.abs(s.offset) >= 50 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 2;
      break;
    }

    case 'divisibility_min_addition': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 2;
      abstractionScore = 1;
      numericComplexityScore = s.baseNumber >= 5000 ? 2 : 1;
      conditionInterpretationScore = 1;
      operationalRiskScore = 1;
      break;
    }

    case 'ratio_shift_add_second': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 2;
      numericComplexityScore = s.totalInitial >= 500 ? 2 : 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;
    }

    case 'inverse_prop_work': {
      stepsScore = 3;
      operationsVarietyScore = 2;
      conceptCombinationScore = 2;
      abstractionScore = 1;
      numericComplexityScore = s.initialWorkers * s.plannedDays >= 1000 ? 2 : 1;
      conditionInterpretationScore = 2;
      operationalRiskScore = 1;
      break;
    }

    case 'decimal_unit_rounding': {
      stepsScore = 2;
      operationsVarietyScore = 2;
      conceptCombinationScore = 1;
      abstractionScore = 1;
      numericComplexityScore = 2;
      conditionInterpretationScore = 1;
      operationalRiskScore = 2;
      break;
    }
  }

  // Instance-level dynamic adjustments (ensuring difficulty responds to real complexity changes)
  if (extraStepsBonus > 0) {
    stepsScore = Math.min(4, stepsScore + extraStepsBonus);
  }
  if (extraConstraintsBonus > 0) {
    conditionInterpretationScore = Math.min(3, conditionInterpretationScore + extraConstraintsBonus);
  }
  if (largeNumberBonus > 0 && s.kind !== 'divisibility_min_addition') {
    numericComplexityScore = Math.min(2, numericComplexityScore + 1);
  }
  if (hasNegativeParam && numericComplexityScore === 0) {
    numericComplexityScore = 1;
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
  else if (rawTotal <= 8) estimated = 2;
  else if (rawTotal <= 12) estimated = 3;
  else if (rawTotal <= 16) estimated = 4;
  else estimated = 5;

  const requested = question.requestedMathDifficulty;
  const divergence = estimated - requested;
  const matchesRequested = estimated === requested;

  const hasInsufficientEvidence =
    question.stepByStep.length === 0 ||
    (question.domainConstraints.length === 0 && question.parameterConstraints.length === 0);
  const confidence: 'estrutural_padrao' | 'baixa_confianca' = hasInsufficientEvidence
    ? 'baixa_confianca'
    : 'estrutural_padrao';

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

  const confidenceTag =
    confidence === 'baixa_confianca'
      ? ' [baixa confiança estrutural: faltam etapas ou restrições documentadas]'
      : '';

  const rationale = `Estimativa estrutural ${rawTotal}/20 (etapas ${stepsScore}/4, operações ${operationsVarietyScore}/3, combinação ${conceptCombinationScore}/3, abstração ${abstractionScore}/3, números ${numericComplexityScore}/2, condições ${conditionInterpretationScore}/3, risco operacional ${operationalRiskScore}/2) → Nível estimado ${estimated}/5 (${levelNames[estimated]})${confidenceTag}.`;

  return {
    requested,
    estimated,
    matchesRequested,
    divergence,
    confidence,
    empiricalDifficultyStatus:
      'Não medida (sem dados empíricos de estudantes; apenas estimativa estrutural heurística).',
    factors,
    rationale,
    disclaimer:
      'Estimativa estrutural heurística (não é calibração psicométrica/TRI nem comprovação de dificuldade empírica com estudantes).',
  };
}
