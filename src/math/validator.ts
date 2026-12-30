import {
  MathDomainError,
  Rational,
  createSeededRng,
  euclideanMod,
  evaluateExactExpression,
  gcd,
  lcm,
  parseOptionValue,
} from './exactMath';
import {
  RESERVE_TEMPLATES,
  buildQuestionFromTemplate,
  generateCandidateBatch,
} from './generator';
import {
  BatchAuditReport,
  ConceptCode,
  MathQuestion,
  ProblemSpec,
  QuestionAuditResult,
  ReplacementRecord,
  RubricBreakdown,
  TemplateId,
  ValidationIssue,
} from './types';

export interface IndependentSolution {
  formattedAnswer: string;
  canonicalRational: Rational;
  unit: string;
  trace: string;
  parameterIssues: ValidationIssue[];
}

/**
 * Solves any ProblemSpec completely independently of the generator's answer string,
 * using BigInt exact rational arithmetic and strict domain guards.
 */
export function independentSolve(spec: ProblemSpec): IndependentSolution {
  const parameterIssues: ValidationIssue[] = [];

  switch (spec.kind) {
    case 'pct_chain': {
      if (spec.pct1 <= 0 || spec.pct2 <= 0 || spec.pct2 >= 100 || spec.pct3 <= 0 || spec.pct3 >= 100) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: 'Percentuais fora do intervalo válido (reduções devem estar entre 0% e 100%).',
        });
      }
      const f = new Rational(100 + spec.pct1, 100)
        .mul(new Rational(100 - spec.pct2, 100))
        .mul(new Rational(100 - spec.pct3, 100));
      const diff = f.sub(new Rational(1));
      const pct = diff.mul(new Rational(100));
      const dir = pct.num < 0n ? 'Redução' : 'Aumento';
      const formatted = `${dir} de ${pct.abs().toDecimalPT(2, true)}%`;
      return {
        formattedAnswer: formatted,
        canonicalRational: diff,
        unit: 'ratio',
        trace: `Fator exato = (${100 + spec.pct1}/100)·(${100 - spec.pct2}/100)·(${100 - spec.pct3}/100) = ${f.toFractionString()} → Δ = ${diff.toFractionString()} (${formatted})`,
        parameterIssues,
      };
    }

    case 'frac_remainder_total': {
      if (spec.den1 === 0 || spec.den2 === 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Denominador nulo na fração de entrada.');
      }
      const f1 = new Rational(spec.num1, spec.den1);
      const f2 = new Rational(spec.num2, spec.den2);
      if (f1.num <= 0n || f1.num >= f1.den || f2.num <= 0n || f2.num >= f2.den || spec.remainingUnits <= 0) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: 'Frações devem estar estritamente entre 0 e 1, e quantidade restante deve ser positiva.',
        });
      }
      const remFrac = new Rational(1).sub(f1).mul(new Rational(1).sub(f2));
      const total = new Rational(spec.remainingUnits).div(remFrac);
      if (!total.isInteger()) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: `Quantidade total obtida (${total.toFractionString()}) não é inteira para contagem de ${spec.unitLabel}.`,
        });
      }
      const formatted = `${total.toFractionString()} ${spec.unitLabel}`;
      return {
        formattedAnswer: formatted,
        canonicalRational: total,
        unit: spec.unitLabel.toLowerCase(),
        trace: `Fração restante = (1 − ${f1.toFractionString()})·(1 − ${f2.toFractionString()}) = ${remFrac.toFractionString()} → Total = ${spec.remainingUnits} ÷ ${remFrac.toFractionString()} = ${formatted}`,
        parameterIssues,
      };
    }

    case 'expr_ast': {
      const val = evaluateExactExpression(spec.expression);
      const formatted =
        spec.expectedFormat === 'integer' && val.isInteger()
          ? val.toFractionString()
          : val.toFractionString();
      return {
        formattedAnswer: spec.unitLabel ? `${formatted} ${spec.unitLabel}` : formatted,
        canonicalRational: val,
        unit: (spec.unitLabel ?? 'ratio').toLowerCase(),
        trace: `Avaliador AST independente("${spec.expression}") = ${val.toFractionString()}`,
        parameterIssues,
      };
    }

    case 'weighted_mean': {
      if (spec.n1 <= 0 || spec.n2 <= 0 || spec.mean1Den === 0 || spec.mean2Den === 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Tamanho de turma ou denominador de média inválido.');
      }
      const m1 = new Rational(spec.mean1Num, spec.mean1Den);
      const m2 = new Rational(spec.mean2Num, spec.mean2Den);
      const sum = m1.mul(new Rational(spec.n1)).add(m2.mul(new Rational(spec.n2)));
      const mean = sum.div(new Rational(spec.n1 + spec.n2));
      const formatted = mean.toDecimalPT(2, true);
      return {
        formattedAnswer: formatted,
        canonicalRational: mean,
        unit: 'ratio',
        trace: `Soma = ${spec.n1}·(${m1.toFractionString()}) + ${spec.n2}·(${m2.toFractionString()}) = ${sum.toFractionString()} → Média = ${sum.toFractionString()} ÷ ${spec.n1 + spec.n2} = ${mean.toFractionString()} (${formatted})`,
        parameterIssues,
      };
    }

    case 'lcm_common_remainder': {
      if (spec.d1 <= 0 || spec.d2 <= 0 || spec.rem < 0 || spec.rem >= Math.min(spec.d1, spec.d2)) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: 'Divisores devem ser positivos e o resto comum deve ser estritamente menor que ambos.',
        });
      }
      const m = lcm(spec.d1, spec.d2);
      const solutions: number[] = [];
      for (let k = 1; k * m + spec.rem < spec.maxBound; k++) {
        const val = k * m + spec.rem;
        if (val > spec.minBound && val < spec.maxBound) {
          solutions.push(val);
        }
      }
      if (solutions.length !== 1) {
        parameterIssues.push({
          code: 'SOLUCAO_NAO_UNICA',
          severity: 'critical',
          criterion: 'B',
          message: `O intervalo (${spec.minBound}, ${spec.maxBound}) admite ${solutions.length} soluções (${solutions.join(', ')}); deve admitir exatamente 1.`,
        });
      }
      const ans = solutions[0] ?? 0;
      const formatted = `${ans} livros`;
      return {
        formattedAnswer: formatted,
        canonicalRational: new Rational(ans),
        unit: 'livros',
        trace: `MMC(${spec.d1}, ${spec.d2}) = ${m}; única solução de ${m}k + ${spec.rem} em (${spec.minBound}, ${spec.maxBound}) = ${ans}`,
        parameterIssues,
      };
    }

    case 'avg_speed_unequal': {
      if (spec.dist1 <= 0 || spec.dist2 <= 0 || spec.speed1 <= 0 || spec.speed2 <= 0) {
        throw new MathDomainError('PARAMETRO_INVALIDO', 'Distâncias e velocidades devem ser estritamente positivas.');
      }
      const t1 = new Rational(spec.dist1, spec.speed1);
      const t2 = new Rational(spec.dist2, spec.speed2);
      const avg = new Rational(spec.dist1 + spec.dist2).div(t1.add(t2));
      const formatted = `${avg.toDecimalPT(2, true)} km/h`;
      return {
        formattedAnswer: formatted,
        canonicalRational: avg,
        unit: 'km/h',
        trace: `t₁ = ${t1.toFractionString()} h, t₂ = ${t2.toFractionString()} h → v_m = ${spec.dist1 + spec.dist2} ÷ ${t1.add(t2).toFractionString()} = ${avg.toFractionString()} (${formatted})`,
        parameterIssues,
      };
    }

    case 'compound_frac_div': {
      if (spec.aDen === 0 || spec.bDen === 0 || spec.cDen === 0 || spec.dDen === 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Denominador igual a zero detectado em fração composta.');
      }
      const num = new Rational(spec.aNum, spec.aDen).sub(new Rational(spec.bNum, spec.bDen));
      const den = new Rational(spec.cNum, spec.cDen).sub(new Rational(spec.dNum, spec.dDen));
      if (den.num === 0n) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'O divisor da fração composta resultou em zero.');
      }
      const res = num.div(den);
      const formatted = res.toFractionString();
      return {
        formattedAnswer: formatted,
        canonicalRational: res,
        unit: 'ratio',
        trace: `Numerador = ${num.toFractionString()}; Divisor = ${den.toFractionString()} → Quociente irredutível = ${formatted}`,
        parameterIssues,
      };
    }

    case 'gcd_kits_items_per_kit': {
      if (spec.qty1 <= 0 || spec.qty2 <= 0) {
        throw new MathDomainError('PARAMETRO_INVALIDO', 'Quantidades de estoque devem ser inteiros positivos.');
      }
      const g = gcd(spec.qty1, spec.qty2);
      const itemsPerKit = spec.qty1 / g + spec.qty2 / g;
      const formatted = `${itemsPerKit} itens`;
      return {
        formattedAnswer: formatted,
        canonicalRational: new Rational(itemsPerKit),
        unit: 'itens',
        trace: `MDC(${spec.qty1}, ${spec.qty2}) = ${g} kits → ${spec.qty1}/${g} + ${spec.qty2}/${g} = ${itemsPerKit} itens/kit`,
        parameterIssues,
      };
    }

    case 'modular_linear': {
      if (spec.divisor <= 1 || spec.rem < 0 || spec.rem >= spec.divisor) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: 'Divisor modular deve ser > 1 e resto inicial deve satisfazer 0 ≤ r < d.',
        });
      }
      if (spec.coef * spec.minN + spec.offset < 0) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: 'O valor mínimo de n não garante dividendo positivo, criando ambiguidade entre resto euclidiano e truncado.',
        });
      }
      const r = euclideanMod(spec.coef * spec.rem + spec.offset, spec.divisor);
      const formatted = `${r}`;
      return {
        formattedAnswer: formatted,
        canonicalRational: new Rational(r),
        unit: 'ratio',
        trace: `${spec.coef}·${spec.rem} + (${spec.offset}) = ${spec.coef * spec.rem + spec.offset} ≡ ${r} (mod ${spec.divisor})`,
        parameterIssues,
      };
    }

    case 'ratio_shift_add_second': {
      if (
        spec.totalInitial <= 0 ||
        spec.r1A <= 0 ||
        spec.r1B <= 0 ||
        spec.r2A <= 0 ||
        spec.r2B <= 0
      ) {
        throw new MathDomainError('PARAMETRO_INVALIDO', 'Termos de razão e volume inicial devem ser positivos.');
      }
      const alc = new Rational(spec.totalInitial * spec.r1A, spec.r1A + spec.r1B);
      const wat = new Rational(spec.totalInitial * spec.r1B, spec.r1A + spec.r1B);
      const newWat = alc.mul(new Rational(spec.r2B, spec.r2A));
      const added = newWat.sub(wat);
      if (added.num <= 0n) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          severity: 'critical',
          criterion: 'B',
          message: 'A nova razão exigiria remoção em vez de adição de água.',
        });
      }
      const formatted = `${added.toFractionString()} litros`;
      return {
        formattedAnswer: formatted,
        canonicalRational: added,
        unit: 'litros',
        trace: `Álcool = ${alc.toFractionString()} L, Água inicial = ${wat.toFractionString()} L, Água final = ${newWat.toFractionString()} L → Acréscimo = ${formatted}`,
        parameterIssues,
      };
    }

    case 'decimal_unit_rounding': {
      if (spec.baseQty <= 0 || spec.basePriceDen === 0 || spec.targetQty <= 0 || spec.decimalPlaces < 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Parâmetros inválidos no cálculo decimal.');
      }
      const exact = new Rational(spec.basePriceNum, spec.basePriceDen).mul(
        new Rational(spec.targetQty, spec.baseQty)
      );
      if (!exact.isTerminatingDecimal() && !spec.roundingDeclared) {
        parameterIssues.push({
          code: 'ARREDONDAMENTO_NAO_DECLARADO',
          severity: 'critical',
          criterion: 'B',
          message: 'O resultado é dízima periódica, mas a precisão/regra de arredondamento não foi declarada no enunciado.',
        });
      }
      const roundedStr = exact.toDecimalPT(spec.decimalPlaces, false);
      const formatted = `R$ ${roundedStr}`;
      return {
        formattedAnswer: formatted,
        canonicalRational: Rational.fromDecimalString(roundedStr),
        unit: 'BRL',
        trace: `Valor exato = ${exact.toFractionString()} ≈ ${exact.toDecimalPT(spec.decimalPlaces + 2, false)} → arredondado (${spec.decimalPlaces} casas) = ${formatted}`,
        parameterIssues,
      };
    }
  }
}

/**
 * Deterministic linguistic ambiguity & leakage detector (Criterion C & F, T07).
 */
export function detectStatementAmbiguity(statement: string, hint: string, correctAnswer: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const lower = statement.toLowerCase();

  const vaguePatterns: Array<{ regex: RegExp; reason: string }> = [
    {
      regex: /\b(aproximadamente|mais ou menos|cerca de)\b/i,
      reason: 'Uso de termo vago ("aproximadamente"/"cerca de") sem critério explícito de arredondamento.',
    },
    {
      regex: /\b(alguns|algumas|vários|diversos)\b/i,
      reason: 'Quantificador indeterminado que impede solução numérica única.',
    },
    {
      regex: /\b(dobro|triplo|metade)\s+de\s+um\s+número\s+somado\s+com\b/i,
      reason: 'Estrutura sintática ambígua sem delimitação clara de escopo (e.g., 2x + 5 vs 2(x + 5)).',
    },
    {
      regex: /\bdividido\s+por\s+\d+\b.*\b(somado|subtraído)\b|\b(somado|subtraído)\b.*\bdividido\s+por\s+\d+\b/i,
      reason: 'Cadeia verbal de operações sem vírgulas/parênteses que definam a precedência.',
    },
  ];

  for (const pat of vaguePatterns) {
    if (pat.regex.test(statement)) {
      const hasExplicitRounding = /arredond(e|ando)|casas decimais/i.test(statement);
      if (pat.regex.source.includes('aproximadamente') && hasExplicitRounding) {
        continue;
      }
      issues.push({
        code: 'AMBIGUIDADE_ENUNCIADO',
        severity: 'critical',
        criterion: 'C',
        message: pat.reason,
      });
    }
  }

  // Guideline 8: Do not reveal the answer in statement or initial hint
  const normalizedAns = correctAnswer.trim().toLowerCase();
  if (normalizedAns.length >= 4 && hint.toLowerCase().includes(normalizedAns)) {
    issues.push({
      code: 'VAZAMENTO_RESPOSTA_DICA',
      severity: 'warning',
      criterion: 'F',
      message: 'A dica inicial contém diretamente o texto da resposta correta.',
    });
  }

  // Check if rounding mentioned in statement when word "dízima" or non-integer decimal without rule
  if (lower.includes('arredonde') && !/casas decimais|centavos|inteiro/i.test(lower)) {
    issues.push({
      code: 'PRECISAO_AUSENTE',
      severity: 'critical',
      criterion: 'B',
      message: 'O enunciado solicita arredondamento sem declarar a precisão exigida.',
    });
  }

  return issues;
}

/**
 * Validates a single question across criteria A, B, C, D, F and computes the exact 0–100 rubric score.
 */
export function validateSingleQuestion(question: MathQuestion): QuestionAuditResult {
  const issues: ValidationIssue[] = [];
  let independentAnswer = 'ERRO';
  let independentTrace = '';
  let independentSol: IndependentSolution | null = null;

  // Criterion A (30 pts) & B (15 pts)
  let mathScore = 30;
  let paramScore = 15;

  try {
    independentSol = independentSolve(question.spec);
    independentAnswer = independentSol.formattedAnswer;
    independentTrace = independentSol.trace;
    if (independentSol.parameterIssues.length > 0) {
      issues.push(...independentSol.parameterIssues);
      paramScore = 0;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro desconhecido na resolução independente.';
    const code = err instanceof MathDomainError ? err.code : 'ERRO_MATEMATICO';
    issues.push({
      code,
      severity: 'critical',
      criterion: code === 'DIVISAO_POR_ZERO' || code === 'PARAMETRO_INVALIDO' ? 'B' : 'A',
      message: msg,
    });
    mathScore = 0;
    paramScore = 0;
    independentTrace = `Falha na resolução independente: ${msg}`;
  }

  // Verify declared correctAnswer matches independent solver
  if (independentSol) {
    const parsedDeclared = parseOptionValue(question.correctAnswer);
    const matchesDeclared =
      parsedDeclared !== null &&
      parsedDeclared.rational.equals(independentSol.canonicalRational) &&
      parsedDeclared.unit === independentSol.unit;

    if (!matchesDeclared) {
      mathScore = 0;
      issues.push({
        code: 'RESPOSTA_INCORRETA',
        severity: 'critical',
        criterion: 'A',
        message: `Resposta informada pelo gerador ("${question.correctAnswer}") diverge da resolução independente ("${independentSol.formattedAnswer}").`,
      });
    }

    // Verify options match independent solver uniquely
    const matchingOptions = question.options.filter((opt) => {
      const parsed = parseOptionValue(opt.text);
      return (
        parsed !== null &&
        parsed.rational.equals(independentSol!.canonicalRational) &&
        parsed.unit === independentSol!.unit
      );
    });

    const flaggedCorrect = question.options.filter((o) => o.isCorrect);
    if (!question.isMultiSelect) {
      if (matchingOptions.length !== 1) {
        mathScore = 0;
        issues.push({
          code: 'UNICIDADE_RESPOSTA_VIOLADA',
          severity: 'critical',
          criterion: 'A',
          message: `Encontradas ${matchingOptions.length} alternativas matematicamente iguais à resposta exata "${independentSol.formattedAnswer}" (esperado: exatamente 1).`,
        });
      } else if (flaggedCorrect.length !== 1 || flaggedCorrect[0].letter !== matchingOptions[0].letter) {
        mathScore = 0;
        issues.push({
          code: 'GABARITO_DESALINHADO',
          severity: 'critical',
          criterion: 'A',
          message: `A alternativa marcada como gabarito não coincide com a única alternativa matematicamente correta (${matchingOptions[0].letter}).`,
        });
      }
    }
  }

  // Criterion C: Trap Quality & Linguistic Ambiguity (20 pts)
  let trapScore = 20;
  const ambiguityIssues = detectStatementAmbiguity(
    question.statement,
    question.hint,
    question.correctAnswer
  );
  issues.push(...ambiguityIssues);
  if (ambiguityIssues.some((i) => i.severity === 'critical')) {
    trapScore = 0;
  }
  if (!question.conceptCode || question.intendedTrap.trim().length < 15 || question.probableError.trim().length < 10) {
    trapScore = Math.max(0, trapScore - 10);
    issues.push({
      code: 'ARMADILHA_INCOMPLETA',
      severity: 'warning',
      criterion: 'C',
      message: 'Descrição da armadilha conceitual ou do erro provável está insuficiente.',
    });
  }

  // Criterion D: Difficulty Fit (15 pts)
  let difficultyScore = 15;
  if (question.mathDifficulty !== 3 || question.trapDifficulty !== 4) {
    difficultyScore = 5;
    issues.push({
      code: 'DIFICULDADE_DESALINHADA',
      severity: 'warning',
      criterion: 'D',
      message: `Classificação fora do alvo solicitado (recebido Mat ${question.mathDifficulty}/5 e Armadilha ${question.trapDifficulty}/5; alvo: 3/5 e 4/5).`,
    });
  }
  if (
    question.mathDifficultyJustification.trim().length < 15 ||
    question.trapDifficultyJustification.trim().length < 15
  ) {
    difficultyScore = Math.max(0, difficultyScore - 5);
    issues.push({
      code: 'JUSTIFICATIVA_DIFICULDADE_AUSENTE',
      severity: 'warning',
      criterion: 'D',
      message: 'Justificativas separadas de dificuldade matemática e dificuldade de armadilha são obrigatórias.',
    });
  }

  // Criterion F: Statement Clarity (10 pts)
  let clarityScore = 10;
  if (question.statement.trim().length < 25 || question.stepByStep.length < 2) {
    clarityScore = Math.max(0, clarityScore - 5);
    issues.push({
      code: 'CLAREZA_INSUFICIENTE',
      severity: 'warning',
      criterion: 'F',
      message: 'Enunciado ou resolução passo a passo excessivamente resumido.',
    });
  }
  if (ambiguityIssues.some((i) => i.code === 'VAZAMENTO_RESPOSTA_DICA')) {
    clarityScore = Math.max(0, clarityScore - 5);
  }

  // Distractor Quality (10 pts) — checks T09 mathematical equivalence across all options
  let distractorScore = 10;
  if (question.options.length < 4) {
    distractorScore = 0;
    issues.push({
      code: 'OPCOES_INSUFICIENTES',
      severity: 'critical',
      criterion: 'A',
      message: 'Questão de múltipla escolha deve possuir ao menos 4 alternativas.',
    });
  } else {
    const parsedOptions = question.options.map((o) => ({
      opt: o,
      parsed: parseOptionValue(o.text),
    }));

    let hasEquivalence = false;
    for (let i = 0; i < parsedOptions.length; i++) {
      for (let j = i + 1; j < parsedOptions.length; j++) {
        const a = parsedOptions[i];
        const b = parsedOptions[j];
        const sameText = a.opt.text.trim().toLowerCase() === b.opt.text.trim().toLowerCase();
        const sameMath =
          a.parsed !== null &&
          b.parsed !== null &&
          a.parsed.rational.equals(b.parsed.rational) &&
          a.parsed.unit === b.parsed.unit;
        if (sameText || sameMath) {
          hasEquivalence = true;
          issues.push({
            code: 'DISTRATOR_EQUIVALENTE',
            severity: 'critical',
            criterion: 'A',
            message: `Alternativas ${a.opt.letter} ("${a.opt.text}") e ${b.opt.letter} ("${b.opt.text}") são matematicamente equivalentes.`,
          });
        }
      }
    }
    if (hasEquivalence) {
      distractorScore = 0;
    }

    const missingDiagnosis = question.options.filter(
      (o) => !o.isCorrect && o.errorDiagnosis.trim().length < 10
    );
    if (missingDiagnosis.length > 0) {
      distractorScore = Math.max(0, distractorScore - 4);
      issues.push({
        code: 'DISTRATOR_SEM_DIAGNOSTICO',
        severity: 'warning',
        criterion: 'C',
        message: 'Nem todos os distratores possuem mapeamento para um erro conceitual identificável.',
      });
    }
  }

  const total =
    mathScore + paramScore + trapScore + difficultyScore + clarityScore + distractorScore;
  const criticalErrors = issues.filter((i) => i.severity === 'critical');
  const approved = total >= 90 && criticalErrors.length === 0;

  const rubric: RubricBreakdown = {
    mathCorrectness: mathScore,
    parameterValidity: paramScore,
    trapQuality: trapScore,
    difficultyFit: difficultyScore,
    statementClarity: clarityScore,
    distractorQuality: distractorScore,
    total,
  };

  const justification = approved
    ? `Aprovada com ${total}/100 sem erros críticos; resolução independente confirmou "${independentAnswer}" com alternativa única e distratores distintos.`
    : `Reprovada (${total}/100): ${criticalErrors.map((e) => e.message).join(' | ') || 'pontuação abaixo do mínimo de 90/100'}.`;

  return {
    question,
    approved,
    independentAnswer,
    independentTrace,
    rubric,
    issues,
    justification,
  };
}

/**
 * Criterion E: Checks structural diversity across a batch (T08).
 */
export function detectBatchDuplicates(questions: MathQuestion[]): ValidationIssue[] {
  const seenTemplates = new Map<TemplateId, string>();
  const issues: ValidationIssue[] = [];
  for (const q of questions) {
    const existingId = seenTemplates.get(q.templateId);
    if (existingId) {
      issues.push({
        code: 'DUPLICACAO_ESTRUTURAL',
        severity: 'critical',
        criterion: 'E',
        message: `Duplicação estrutural detectada entre ${existingId} e ${q.id} (mesmo molde ${q.templateId} com troca superficial de números).`,
      });
    } else {
      seenTemplates.set(q.templateId, q.id);
    }
  }
  return issues;
}

/**
 * Executes the full audit lifecycle:
 * 1. Generate 10 candidates
 * 2. Independently validate each item & check batch diversity
 * 3. Reject & automatically replace any failed candidate using an unused reserve template
 * 4. Re-validate the full final batch and compile sections 1–8 of the Final Audit Report
 */
export function runBatchAudit(seed = 202601, stressMode = false): BatchAuditReport {
  const rng = createSeededRng(seed + 7919);
  const initialCandidates = generateCandidateBatch(seed, stressMode);

  const rejectedArchive: QuestionAuditResult[] = [];
  const replacements: ReplacementRecord[] = [];
  const finalItems: QuestionAuditResult[] = [];
  const usedTemplates = new Set<TemplateId>(initialCandidates.map((q) => q.templateId));
  let reserveIdx = 0;

  for (let i = 0; i < initialCandidates.length; i++) {
    const candidate = initialCandidates[i];
    const audit = validateSingleQuestion(candidate);

    if (audit.approved) {
      finalItems.push(audit);
    } else {
      rejectedArchive.push(audit);

      // Select unused reserve template to guarantee zero structural duplication
      let replacementTemplate: TemplateId;
      if (reserveIdx < RESERVE_TEMPLATES.length) {
        replacementTemplate = RESERVE_TEMPLATES[reserveIdx++];
      } else {
        // Fallback: regenerate same template cleanly with a fresh seed
        replacementTemplate = candidate.templateId;
      }
      usedTemplates.add(replacementTemplate);

      const newId = `${candidate.id}-R1`;
      const replacementQ = buildQuestionFromTemplate(
        replacementTemplate,
        newId,
        Math.floor(rng() * 10),
        rng
      );
      const replacementAudit = validateSingleQuestion(replacementQ);
      replacementAudit.replacedFromId = candidate.id;

      replacements.push({
        rejectedId: candidate.id,
        rejectedTemplateId: candidate.templateId,
        rejectedScore: audit.rubric.total,
        criticalErrors: audit.issues
          .filter((x) => x.severity === 'critical')
          .map((x) => `${x.code}: ${x.message}`),
        replacedById: replacementQ.id,
        replacedByTemplateId: replacementTemplate,
        reason: audit.justification,
      });

      finalItems.push(replacementAudit);
    }
  }

  // Re-validate batch-level diversity across final 10 items
  const duplicateIssues = detectBatchDuplicates(finalItems.map((it) => it.question));

  const approvedCount = finalItems.filter((it) => it.approved).length;
  const rejectedCount = rejectedArchive.length;
  const replacedCount = replacements.length;
  const scores = finalItems.map((it) => it.rubric.total);
  const averageScore =
    scores.length > 0 ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)) : 0;
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;

  const batchApproved =
    finalItems.length === 10 &&
    approvedCount === 10 &&
    minScore >= 90 &&
    duplicateIssues.length === 0;

  // Concept distribution
  const conceptMap = new Map<string, { code: ConceptCode; concept: string; count: number }>();
  for (const item of finalItems) {
    const key = `${item.question.conceptCode}|${item.question.conceptName}`;
    const prev = conceptMap.get(key);
    if (prev) {
      prev.count++;
    } else {
      conceptMap.set(key, {
        code: item.question.conceptCode,
        concept: item.question.conceptName,
        count: 1,
      });
    }
  }

  // Trap distribution
  const trapMap = new Map<string, number>();
  for (const item of finalItems) {
    const t = item.question.trapType;
    trapMap.set(t, (trapMap.get(t) ?? 0) + 1);
  }

  const generatorProblemsFound: string[] = [];
  if (rejectedArchive.length > 0) {
    for (const rej of rejectedArchive) {
      const crits = rej.issues.filter((i) => i.severity === 'critical').map((i) => `${i.code}: ${i.message}`);
      generatorProblemsFound.push(
        `[${rej.question.id}] Reprovada (${rej.rubric.total}/100) — ${crits.join(' ; ')} (substituída automaticamente).`
      );
    }
  }
  if (duplicateIssues.length > 0) {
    for (const d of duplicateIssues) {
      generatorProblemsFound.push(`[LOTE] ${d.code}: ${d.message}`);
    }
  }
  if (generatorProblemsFound.length === 0) {
    generatorProblemsFound.push(
      'Nenhum erro matemático, parâmetro inválido, ambiguidade, duplicação estrutural ou distrator equivalente foi detectado nas 10 questões geradas neste lote.'
    );
  }

  const readyForLargerBatches = batchApproved && !stressMode;
  const verdictText = batchApproved
    ? stressMode
      ? 'Lote final aprovado (10/10 com nota ≥ 90/100) após rejeição e substituição automática das falhas injetadas no modo estresse. O validador bloqueou os defeitos corretamente; para produção em escala, o gerador deve operar sem injeção de falhas e com expansão do catálogo de moldes.'
      : 'Lote aprovado (10/10 válidas, nota mínima ≥ 90/100 e zero erros críticos). O gerador está apto para lotes maiores desde que cada novo molde passe pelo validador independente com aritmética racional exata e que o catálogo de estruturas seja expandido proporcionalmente ao tamanho do lote para evitar repetição estrutural.'
    : 'Lote reprovado: existem pendências críticas ou pontuação abaixo de 90/100.';

  return {
    seed,
    stressMode,
    generatedAtIso: new Date().toISOString(),
    config: {
      subject: 'Aritmética',
      mathDifficultyTarget: '3/5 (intermediária)',
      trapDifficultyTarget: '4/5 (difícil)',
      targetCount: 10,
    },
    items: finalItems,
    rejectedArchive,
    replacements,
    summary: {
      totalEvaluated: initialCandidates.length + replacements.length,
      approvedCount,
      rejectedCount,
      replacedCount,
      averageScore,
      minScore,
      batchApproved,
    },
    conceptDistribution: Array.from(conceptMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    ),
    trapDistribution: Array.from(trapMap.entries()).map(([trapType, count]) => ({
      trapType,
      count,
    })),
    generatorProblemsFound,
    conclusion: {
      readyForLargerBatches,
      verdictText,
      caveats: [
        'A verificação matemática executada nesta plataforma utiliza motor aritmético racional exato em TypeScript (BigInt) e parser AST próprio — não utiliza SymPy ou CAS externo.',
        'Atualmente o catálogo contém 12 moldes estruturais distintos (10 principais + 2 reservas); lotes acima de 12 questões sem repetição estrutural exigem novos moldes validados.',
        'O detector de ambiguidade linguística baseia-se em regras determinísticas de sintaxe e precisão; revisão editorial humana continua recomendada ao introduzir novos textos.',
      ],
    },
  };
}
