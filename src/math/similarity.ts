import { evaluateExactExpression } from './exactMath';
import { MathQuestion, SimilarityReport } from './types';

/**
 * Normalizes a question statement for exact-repetition comparison (case/whitespace/symbols).
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u2212/g, '-')
    .replace(/÷/g, '/')
    .replace(/[×·]/g, '*')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes a mathematical representation into a canonical structural skeleton:
 * - unifies unicode symbols (−, ÷, ×, ·, superscripts ²³⁴⁵)
 * - normalizes implicit multiplication (`2(` -> `2*(`, `)(` -> `)*(`)
 * - replaces concrete numeric literals with `#`
 * - normalizes redundant parentheses around a simple power literal (`-(#^#)` -> `-#^#`)
 * to detect equivalent mathematical structures written with different surface formatting.
 */
export function buildStructuralExpressionSkeleton(mathRepresentation: string): string {
  const unified = mathRepresentation
    .toLowerCase()
    .replace(/\u2212/g, '-')
    .replace(/÷/g, '/')
    .replace(/[×·]/g, '*')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/\s+/g, '')
    .replace(/(\d)\(/g, '$1*(')
    .replace(/\)\(/g, ')*(')
    .replace(/\)\|(?=\d|\()/g, ')*|');
  return unified
    .replace(/\d+(?:[.,]\d+)?/g, '#')
    .replace(/\(#\^#\)/g, '#^#');
}

/**
 * Builds an exact mathematical instance key combining spec kind + canonical math parameters + answer.
 * Catches exact repetitions even when IDs differ or cosmetic wording/names/redundant scale values change.
 * Specifically omits cosmetic `initialPrice` in `pct_reverse_recovery` because `100*d/(100-d)` is invariant to price.
 */
export function buildExactInstanceKey(question: MathQuestion): string {
  const ignoredKeys = new Set<string>(
    question.spec.kind === 'pct_reverse_recovery' ? ['initialPrice'] : []
  );
  const sortedParams = Object.keys(question.parameters)
    .filter((k) => !ignoredKeys.has(k))
    .sort()
    .map((k) => `${k}=${String(question.parameters[k])}`)
    .join('&');
  return `${question.spec.kind}|${sortedParams}|ans=${question.correctAnswer.trim()}`;
}

export interface ProblemStructureDescriptor {
  specKind: MathQuestion['spec']['kind'];
  relationFamily:
    | 'multiplicative_chain'
    | 'inverse_ratio_recovery'
    | 'sequential_complement'
    | 'rational_quotient'
    | 'precedence_ast'
    | 'nonlinear_radical'
    | 'signed_rate'
    | 'weighted_aggregation'
    | 'divisibility_modular'
    | 'invariant_proportion'
    | 'inverse_work_rate'
    | 'decimal_precision';
  operationsSignature: string;
  independentParamKeys: string[];
  cosmeticParamKeys: string[];
  trapMechanism: string;
}

/**
 * Lightweight structured intermediate representation derived directly from ProblemSpec
 * (complementing hand-authored canonicalSignature and procedureFingerprint strings).
 */
export function buildProblemStructureDescriptor(
  question: MathQuestion
): ProblemStructureDescriptor {
  const allParamKeys = Object.keys(question.parameters).sort();
  switch (question.spec.kind) {
    case 'pct_chain':
      return {
        specKind: 'pct_chain',
        relationFamily: 'multiplicative_chain',
        operationsSignature: 'PROD(1+r1, 1-r2, 1-r3) - 1',
        independentParamKeys: ['pct1', 'pct2', 'pct3'],
        cosmeticParamKeys: allParamKeys.filter((k) => !['pct1', 'pct2', 'pct3'].includes(k)),
        trapMechanism: question.trapId,
      };
    case 'pct_reverse_recovery':
      return {
        specKind: 'pct_reverse_recovery',
        relationFamily: 'inverse_ratio_recovery',
        operationsSignature: 'd / (1 - d)',
        independentParamKeys: ['discountPct'],
        cosmeticParamKeys: ['initialPrice'],
        trapMechanism: question.trapId,
      };
    case 'frac_remainder_total':
      return {
        specKind: 'frac_remainder_total',
        relationFamily: 'sequential_complement',
        operationsSignature: 'rem / ((1 - f1) * (1 - f2))',
        independentParamKeys: ['den1', 'den2', 'num1', 'num2', 'remainingUnits'],
        cosmeticParamKeys: allParamKeys.filter(
          (k) => !['den1', 'den2', 'num1', 'num2', 'remainingUnits'].includes(k)
        ),
        trapMechanism: question.trapId,
      };
    case 'compound_frac_div':
      return {
        specKind: 'compound_frac_div',
        relationFamily: 'rational_quotient',
        operationsSignature: '(a/b - c/d) / (e/f - g/h)',
        independentParamKeys: allParamKeys,
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'expr_ast':
      return {
        specKind: 'expr_ast',
        relationFamily: 'precedence_ast',
        operationsSignature: buildStructuralExpressionSkeleton(question.spec.expression),
        independentParamKeys: allParamKeys,
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'radical_pythagorean_expr':
      return {
        specKind: 'radical_pythagorean_expr',
        relationFamily: 'nonlinear_radical',
        operationsSignature: 'sqrt(a^2+b^2) - sqrt(c^2-d^2)',
        independentParamKeys: ['a', 'b', 'c', 'd'],
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'signed_temp_delta':
      return {
        specKind: 'signed_temp_delta',
        relationFamily: 'signed_rate',
        operationsSignature: '(end - start) / hours',
        independentParamKeys: ['endTemp', 'hours', 'startTemp'],
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'weighted_mean':
      return {
        specKind: 'weighted_mean',
        relationFamily: 'weighted_aggregation',
        operationsSignature: '(n1*m1 + n2*m2) / (n1 + n2)',
        independentParamKeys: allParamKeys,
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'mean_removal':
      return {
        specKind: 'mean_removal',
        relationFamily: 'weighted_aggregation',
        operationsSignature: '(n*m - x) / (n - 1)',
        independentParamKeys: ['countInitial', 'meanInitial', 'removedValue'],
        cosmeticParamKeys: allParamKeys.filter(
          (k) => !['countInitial', 'meanInitial', 'removedValue'].includes(k)
        ),
        trapMechanism: question.trapId,
      };
    case 'avg_speed_unequal':
      return {
        specKind: 'avg_speed_unequal',
        relationFamily: 'weighted_aggregation',
        operationsSignature: '(d1 + d2) / (d1/v1 + d2/v2)',
        independentParamKeys: ['dist1', 'dist2', 'speed1', 'speed2'],
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'lcm_common_remainder':
      return {
        specKind: 'lcm_common_remainder',
        relationFamily: 'divisibility_modular',
        operationsSignature: 'k*lcm(d1,d2) + rem in (min, max)',
        independentParamKeys: ['d1', 'd2', 'maxBound', 'minBound', 'rem'],
        cosmeticParamKeys: allParamKeys.filter(
          (k) => !['d1', 'd2', 'maxBound', 'minBound', 'rem'].includes(k)
        ),
        trapMechanism: question.trapId,
      };
    case 'gcd_kits_items_per_kit':
      return {
        specKind: 'gcd_kits_items_per_kit',
        relationFamily: 'divisibility_modular',
        operationsSignature: '(q1 + q2) / gcd(q1, q2)',
        independentParamKeys: ['qty1', 'qty2'],
        cosmeticParamKeys: allParamKeys.filter((k) => !['qty1', 'qty2'].includes(k)),
        trapMechanism: question.trapId,
      };
    case 'modular_linear':
      return {
        specKind: 'modular_linear',
        relationFamily: 'divisibility_modular',
        operationsSignature: 'euclideanMod(coef*rem + offset, divisor)',
        independentParamKeys: ['coef', 'divisor', 'minN', 'offset', 'rem'],
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'divisibility_min_addition':
      return {
        specKind: 'divisibility_min_addition',
        relationFamily: 'divisibility_modular',
        operationsSignature: 'lcm(d1,d2) - mod(base, lcm(d1,d2))',
        independentParamKeys: ['baseNumber', 'div1', 'div2'],
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'ratio_shift_add_second':
      return {
        specKind: 'ratio_shift_add_second',
        relationFamily: 'invariant_proportion',
        operationsSignature: 'fixedPart*(r2B/r2A) - initialSecondPart',
        independentParamKeys: allParamKeys,
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'inverse_prop_work':
      return {
        specKind: 'inverse_prop_work',
        relationFamily: 'inverse_work_rate',
        operationsSignature: 't0 + w0*(T - t0)/(w0 + dw)',
        independentParamKeys: allParamKeys,
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
    case 'decimal_unit_rounding':
      return {
        specKind: 'decimal_unit_rounding',
        relationFamily: 'decimal_precision',
        operationsSignature: 'round((price/baseQty)*targetQty, places)',
        independentParamKeys: allParamKeys,
        cosmeticParamKeys: [],
        trapMechanism: question.trapId,
      };
  }
}

export type ComparisonRule =
  | 'EXACT_STATEMENT'
  | 'EXACT_MATH_INSTANCE'
  | 'EXACT_EQUIVALENT_EXPRESSION'
  | 'STRUCTURAL_CANONICAL_SIGNATURE'
  | 'STRUCTURAL_EXPRESSION_SKELETON'
  | 'NEAR_PROCEDURE_FINGERPRINT'
  | 'NONE';

export interface CandidateDiversityCheck {
  allowed: boolean;
  level: 'unique' | 'near' | 'structural' | 'exact';
  comparisonRule: ComparisonRule;
  reason: string;
  collidingQuestionId: string | null;
}

/**
 * Evaluates a candidate question against an existing pool at 3 strictly separated levels:
 *  1. Exact repetition: identical normalized text, identical parameterized spec + answer,
 *     or equivalent pure arithmetic expression evaluating to the same canonical Rational with same skeleton
 *     -> ALWAYS REJECTED
 *  2. Structural repetition: same canonicalSignature OR same normalized mathematical skeleton + trapId
 *     (even across different templateIds or alternative surface notation!) -> capped by maxStructuralPerTemplate
 *  3. Near similarity: different structure sharing procedureFingerprint -> allowed & logged transparently
 */
export function checkCandidateAgainstPool(
  candidate: MathQuestion,
  existing: MathQuestion[],
  maxStructuralPerTemplate: number
): CandidateDiversityCheck {
  const candNormStmt = normalizeText(candidate.statement);
  const candExactKey = buildExactInstanceKey(candidate);
  const candSkeleton = buildStructuralExpressionSkeleton(candidate.mathRepresentation);

  // Level 1: Exact repetition
  for (const prev of existing) {
    if (normalizeText(prev.statement) === candNormStmt) {
      return {
        allowed: false,
        level: 'exact',
        comparisonRule: 'EXACT_STATEMENT',
        reason: `Repetição exata de enunciado com ${prev.id} (regra: EXACT_STATEMENT).`,
        collidingQuestionId: prev.id,
      };
    }
    if (buildExactInstanceKey(prev) === candExactKey) {
      return {
        allowed: false,
        level: 'exact',
        comparisonRule: 'EXACT_MATH_INSTANCE',
        reason: `Repetição exata de dados matemáticos e resposta com ${prev.id} (${candExactKey}; regra: EXACT_MATH_INSTANCE).`,
        collidingQuestionId: prev.id,
      };
    }
    // Check pure arithmetic expressions written in alternate surface forms (e.g. "2/3 ÷ 4/5" vs "(2/3)/(4/5)")
    if (candidate.spec.kind === 'expr_ast' && prev.spec.kind === 'expr_ast') {
      try {
        const prevVal = evaluateExactExpression(prev.spec.expression);
        const candVal = evaluateExactExpression(candidate.spec.expression);
        if (
          prevVal.equals(candVal) &&
          buildStructuralExpressionSkeleton(prev.spec.expression) ===
            buildStructuralExpressionSkeleton(candidate.spec.expression) &&
          prev.trapId === candidate.trapId
        ) {
          return {
            allowed: false,
            level: 'exact',
            comparisonRule: 'EXACT_EQUIVALENT_EXPRESSION',
            reason: `Expressão equivalente escrita de outra forma com mesmo valor (${candVal.toFractionString()}) e mesma estrutura de ${prev.id} (regra: EXACT_EQUIVALENT_EXPRESSION).`,
            collidingQuestionId: prev.id,
          };
        }
      } catch {
        // Non-AST expressions handled by other rules
      }
    }
  }

  // Level 2: Structural repetition (canonicalSignature OR equivalent normalized skeleton + same concept/trap)
  const sameBySignature = existing.filter(
    (prev) => prev.canonicalSignature === candidate.canonicalSignature
  );
  if (sameBySignature.length >= maxStructuralPerTemplate) {
    return {
      allowed: false,
      level: 'structural',
      comparisonRule: 'STRUCTURAL_CANONICAL_SIGNATURE',
      reason: `Repetição estrutural (${candidate.canonicalSignature}) atingiu o limite de ${maxStructuralPerTemplate} ocorrência(s) no lote (já presente em ${sameBySignature.map((x) => x.id).join(', ')}; regra: STRUCTURAL_CANONICAL_SIGNATURE).`,
      collidingQuestionId: sameBySignature[0].id,
    };
  }

  const sameBySkeleton = existing.filter(
    (prev) =>
      prev.canonicalSignature !== candidate.canonicalSignature &&
      buildStructuralExpressionSkeleton(prev.mathRepresentation) === candSkeleton &&
      candSkeleton.length >= 6 &&
      (prev.conceptId === candidate.conceptId || prev.trapId === candidate.trapId)
  );
  if (sameBySkeleton.length >= maxStructuralPerTemplate) {
    return {
      allowed: false,
      level: 'structural',
      comparisonRule: 'STRUCTURAL_EXPRESSION_SKELETON',
      reason: `Estrutura matemática equivalente escrita em outro molde/formato (esqueleto "${candSkeleton}") colidiu com ${sameBySkeleton[0].id} (regra: STRUCTURAL_EXPRESSION_SKELETON).`,
      collidingQuestionId: sameBySkeleton[0].id,
    };
  }

  // Level 3: Near similarity (different structure, same procedureFingerprint)
  const nearMatch = existing.find(
    (prev) =>
      prev.canonicalSignature !== candidate.canonicalSignature &&
      prev.procedureFingerprint === candidate.procedureFingerprint
  );
  if (nearMatch) {
    return {
      allowed: true,
      level: 'near',
      comparisonRule: 'NEAR_PROCEDURE_FINGERPRINT',
      reason: `Similaridade próxima de procedimento (${candidate.procedureFingerprint}) com ${nearMatch.id}; permitida e registrada para revisão (regra: NEAR_PROCEDURE_FINGERPRINT).`,
      collidingQuestionId: nearMatch.id,
    };
  }

  return {
    allowed: true,
    level: 'unique',
    comparisonRule: 'NONE',
    reason: 'Estrutura e procedimento distintos no lote.',
    collidingQuestionId: null,
  };
}

/**
 * Computes full similarity & multi-level diversity summary over a finalized set of questions.
 */
export function analyzeBatchSimilarity(
  questions: MathQuestion[],
  exactRejected: number,
  structuralRejected: number
): SimilarityReport {
  const sigCounts = new Map<string, number>();
  const instanceKeys = new Set<string>();
  const procedures = new Set<string>();
  const concepts = new Set<string>();

  for (const q of questions) {
    sigCounts.set(q.canonicalSignature, (sigCounts.get(q.canonicalSignature) ?? 0) + 1);
    instanceKeys.add(buildExactInstanceKey(q));
    procedures.add(q.procedureFingerprint);
    concepts.add(q.conceptId);
  }

  let structuralInBatch = 0;
  for (const count of sigCounts.values()) {
    if (count > 1) {
      structuralInBatch += count - 1;
    }
  }

  const nearSimilarityPairs: SimilarityReport['nearSimilarityPairs'] = [];
  for (let i = 0; i < questions.length; i++) {
    for (let j = i + 1; j < questions.length; j++) {
      const a = questions[i];
      const b = questions[j];
      if (
        a.canonicalSignature !== b.canonicalSignature &&
        a.procedureFingerprint === b.procedureFingerprint
      ) {
        nearSimilarityPairs.push({
          idA: a.id,
          idB: b.id,
          procedureFingerprint: a.procedureFingerprint,
          ruleApplied: 'NEAR_PROCEDURE_FINGERPRINT',
          reason: `${a.conceptId} e ${b.conceptId} compartilham família procedimental (${a.procedureFingerprint}) com estruturas distintas.`,
        });
      }
    }
  }

  return {
    exactRepetitionsRejected: exactRejected,
    structuralRepetitionsInBatch: structuralInBatch,
    structuralRepetitionsRejected: structuralRejected,
    nearSimilarityPairs,
    distinctStructuresCount: sigCounts.size,
    uniqueInstancesCount: instanceKeys.size,
    distinctProceduresCount: procedures.size,
    distinctConceptsCount: concepts.size,
  };
}
