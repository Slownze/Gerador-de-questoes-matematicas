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
 * - replaces concrete numeric literals with `#` to detect equivalent mathematical structures
 *   written with different surface formatting or swapped numbers.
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
    .replace(/\s+/g, '');
  return unified.replace(/\d+(?:[.,]\d+)?/g, '#');
}

/**
 * Builds an exact mathematical instance key combining spec kind + canonical parameters + answer.
 * Catches exact repetitions even when IDs differ or cosmetic wording/names change.
 */
export function buildExactInstanceKey(question: MathQuestion): string {
  const sortedParams = Object.keys(question.parameters)
    .sort()
    .map((k) => `${k}=${String(question.parameters[k])}`)
    .join('&');
  return `${question.spec.kind}|${sortedParams}|ans=${question.correctAnswer.trim()}`;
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
 * Computes full similarity & diversity summary over a finalized set of questions.
 */
export function analyzeBatchSimilarity(
  questions: MathQuestion[],
  exactRejected: number,
  structuralRejected: number
): SimilarityReport {
  const sigCounts = new Map<string, number>();
  for (const q of questions) {
    sigCounts.set(q.canonicalSignature, (sigCounts.get(q.canonicalSignature) ?? 0) + 1);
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
  };
}
