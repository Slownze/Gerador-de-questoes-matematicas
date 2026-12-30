import { MathQuestion, SimilarityReport } from './types';

/**
 * Normalizes a question statement for exact-repetition comparison (case/whitespace/punctuation).
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u2212/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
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

export interface CandidateDiversityCheck {
  allowed: boolean;
  level: 'unique' | 'near' | 'structural' | 'exact';
  reason: string;
  collidingQuestionId: string | null;
}

/**
 * Evaluates a candidate question against an existing pool at 3 levels:
 *  1. Exact repetition (same text OR same normalized spec parameters + answer) -> ALWAYS REJECTED
 *  2. Structural repetition (same canonicalSignature: operation sequence + concept + trap) -> capped by maxStructuralPerTemplate
 *  3. Near similarity (different template/structure sharing the same procedureFingerprint) -> allowed & logged transparently
 */
export function checkCandidateAgainstPool(
  candidate: MathQuestion,
  existing: MathQuestion[],
  maxStructuralPerTemplate: number
): CandidateDiversityCheck {
  const candNormStmt = normalizeText(candidate.statement);
  const candExactKey = buildExactInstanceKey(candidate);

  // Level 1: Exact repetition
  for (const prev of existing) {
    if (normalizeText(prev.statement) === candNormStmt) {
      return {
        allowed: false,
        level: 'exact',
        reason: `Repetição exata de enunciado com ${prev.id}.`,
        collidingQuestionId: prev.id,
      };
    }
    if (buildExactInstanceKey(prev) === candExactKey) {
      return {
        allowed: false,
        level: 'exact',
        reason: `Repetição exata de dados matemáticos e resposta com ${prev.id} (${candExactKey}).`,
        collidingQuestionId: prev.id,
      };
    }
  }

  // Level 2: Structural repetition (canonical signature, NOT just templateId)
  const sameStructure = existing.filter(
    (prev) => prev.canonicalSignature === candidate.canonicalSignature
  );
  if (sameStructure.length >= maxStructuralPerTemplate) {
    return {
      allowed: false,
      level: 'structural',
      reason: `Repetição estrutural (${candidate.canonicalSignature}) atingiu o limite de ${maxStructuralPerTemplate} ocorrência(s) no lote (já presente em ${sameStructure.map((x) => x.id).join(', ')}).`,
      collidingQuestionId: sameStructure[0].id,
    };
  }

  // Level 3: Near similarity (different canonicalSignature, same procedureFingerprint)
  const nearMatch = existing.find(
    (prev) =>
      prev.canonicalSignature !== candidate.canonicalSignature &&
      prev.procedureFingerprint === candidate.procedureFingerprint
  );
  if (nearMatch) {
    return {
      allowed: true,
      level: 'near',
      reason: `Similaridade próxima de procedimento (${candidate.procedureFingerprint}) com ${nearMatch.id}; registrada para revisão.`,
      collidingQuestionId: nearMatch.id,
    };
  }

  return {
    allowed: true,
    level: 'unique',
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
