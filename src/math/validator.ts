import { evaluateMathDifficultyRubric } from './difficulty';
import {
  MathDomainError,
  Rational,
  createSeededRng,
  euclideanMod,
  evaluateExactExpression,
  exactIntSqrt,
  gcd,
  lcm,
  parseOptionValue,
} from './exactMath';
import {
  ALL_ARITHMETIC_TEMPLATES,
  buildQuestionFromTemplate,
  injectDefectiveFault,
} from './generator';
import {
  analyzeBatchSimilarity,
  buildExactInstanceKey,
  checkCandidateAgainstPool,
} from './similarity';
import { validateConceptualTrap } from './trapValidator';
import {
  BatchAuditReport,
  BatchConfig,
  FamilyCode,
  MathQuestion,
  MultiSeedBatchRow,
  MultiSeedStabilityReport,
  ProblemSpec,
  QuestionAuditResult,
  RejectionCategory,
  ReplacementRecord,
  RubricBreakdown,
  TemplateId,
  ValidationIssue,
  ValidationStepResult,
} from './types';

export interface IndependentSolution {
  formattedAnswer: string;
  canonicalRational: Rational;
  unit: string;
  trace: string;
  parameterIssues: ValidationIssue[];
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Solves any ProblemSpec completely independently of the generator's declared answer,
 * using exact BigInt Rational math and strict domain guards.
 */
export function independentSolve(spec: ProblemSpec): IndependentSolution {
  const parameterIssues: ValidationIssue[] = [];

  switch (spec.kind) {
    case 'pct_chain': {
      if (
        spec.pct1 <= 0 ||
        spec.pct2 <= 0 ||
        spec.pct2 >= 100 ||
        spec.pct3 <= 0 ||
        spec.pct3 >= 100
      ) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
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

    case 'pct_reverse_recovery': {
      if (spec.initialPrice <= 0 || spec.discountPct <= 0 || spec.discountPct >= 100) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: 'Preço inicial deve ser positivo e desconto deve estar estritamente entre 0% e 100%.',
        });
      }
      const denom = 100 - spec.discountPct;
      if (denom === 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Desconto de 100% anula a base de recomposição.');
      }
      const recoveryRatio = new Rational(spec.discountPct, denom);
      const recoveryPct = recoveryRatio.mul(new Rational(100));
      if (!recoveryPct.isTerminatingDecimal()) {
        parameterIssues.push({
          code: 'ARREDONDAMENTO_NAO_DECLARADO',
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: `Taxa de recomposição (${recoveryPct.toFractionString()}%) é dízima periódica sem arredondamento declarado.`,
        });
      }
      const formatted = `${recoveryPct.toDecimalPT(2, true)}%`;
      return {
        formattedAnswer: formatted,
        canonicalRational: recoveryRatio,
        unit: 'ratio',
        trace: `Base descontada = ${spec.initialPrice}·(${denom}/100) → Recomposição = ${spec.discountPct}/${denom} = ${formatted}`,
        parameterIssues,
      };
    }

    case 'frac_remainder_total': {
      if (spec.den1 === 0 || spec.den2 === 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Denominador nulo na fração de entrada.');
      }
      const f1 = new Rational(spec.num1, spec.den1);
      const f2 = new Rational(spec.num2, spec.den2);
      if (
        f1.num <= 0n ||
        f1.num >= f1.den ||
        f2.num <= 0n ||
        f2.num >= f2.den ||
        spec.remainingUnits <= 0
      ) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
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
          category: 'VIOLACAO_RESTRICAO',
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
      const formatted = val.toFractionString();
      return {
        formattedAnswer: spec.unitLabel ? `${formatted} ${spec.unitLabel}` : formatted,
        canonicalRational: val,
        unit: (spec.unitLabel ?? 'ratio').toLowerCase(),
        trace: `Avaliador AST independente("${spec.expression}") = ${val.toFractionString()}`,
        parameterIssues,
      };
    }

    case 'radical_pythagorean_expr': {
      const r1Sq = BigInt(spec.a) * BigInt(spec.a) + BigInt(spec.b) * BigInt(spec.b);
      const r2Sq = BigInt(spec.c) * BigInt(spec.c) - BigInt(spec.d) * BigInt(spec.d);
      if (r2Sq < 0n) {
        throw new MathDomainError('PARAMETRO_INVALIDO', 'Radicando negativo em raiz quadrada real.');
      }
      const h1 = exactIntSqrt(r1Sq);
      const h2 = exactIntSqrt(r2Sq);
      if (h1 === null || h2 === null) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: 'Radicandos devem ser quadrados perfeitos para raiz inteira exata.',
        });
      }
      const ans = new Rational((h1 ?? 0n) - (h2 ?? 0n));
      return {
        formattedAnswer: ans.toFractionString(),
        canonicalRational: ans,
        unit: 'ratio',
        trace: `exactIntSqrt(${r1Sq}) − exactIntSqrt(${r2Sq}) = ${h1 ?? '?'} − ${h2 ?? '?'} = ${ans.toFractionString()}`,
        parameterIssues,
      };
    }

    case 'signed_temp_delta': {
      if (spec.hours <= 0) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Intervalo de tempo deve ser estritamente positivo.');
      }
      if (spec.startTemp >= 0 || spec.endTemp <= 0) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: 'Temperatura inicial deve ser negativa e final positiva para o modelo de travessia do zero.',
        });
      }
      const rate = new Rational(spec.endTemp - spec.startTemp, spec.hours);
      const formatted = `${rate.toDecimalPT(2, true)} °C/h`;
      return {
        formattedAnswer: formatted,
        canonicalRational: rate,
        unit: '°c/h',
        trace: `ΔT = ${spec.endTemp} − (${spec.startTemp}) = ${spec.endTemp - spec.startTemp} °C → taxa = ${rate.toFractionString()} (${formatted})`,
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
        trace: `Soma = ${spec.n1}·(${m1.toFractionString()}) + ${spec.n2}·(${m2.toFractionString()}) = ${sum.toFractionString()} → Média = ${mean.toFractionString()} (${formatted})`,
        parameterIssues,
      };
    }

    case 'mean_removal': {
      if (spec.countInitial <= 1) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Conjunto inicial precisa ter ao menos 2 elementos para remoção.');
      }
      const remSum = new Rational(spec.countInitial * spec.meanInitial - spec.removedValue);
      const mean = remSum.div(new Rational(spec.countInitial - 1));
      const formatted = mean.toDecimalPT(2, true);
      return {
        formattedAnswer: formatted,
        canonicalRational: mean,
        unit: 'ratio',
        trace: `(${spec.countInitial}·${spec.meanInitial} − ${spec.removedValue}) ÷ ${spec.countInitial - 1} = ${mean.toFractionString()} (${formatted})`,
        parameterIssues,
      };
    }

    case 'lcm_common_remainder': {
      if (spec.d1 <= 0 || spec.d2 <= 0 || spec.rem < 0 || spec.rem >= Math.min(spec.d1, spec.d2)) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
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
          category: 'VIOLACAO_RESTRICAO',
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
      if (den.isZero()) {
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
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: 'Divisor modular deve ser > 1 e resto inicial deve satisfazer 0 ≤ r < d.',
        });
      }
      if (spec.coef * spec.minN + spec.offset < 0) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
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

    case 'divisibility_min_addition': {
      if (spec.div1 <= 1 || spec.div2 <= 1 || spec.baseNumber <= 0) {
        throw new MathDomainError('PARAMETRO_INVALIDO', 'Divisores devem ser > 1 e número base positivo.');
      }
      const m = lcm(spec.div1, spec.div2);
      const r = euclideanMod(spec.baseNumber, m);
      if (r === 0) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: 'O número base já é divisível pelo MMC, violando a condição de resto positivo.',
        });
      }
      const ans = r === 0 ? m : m - r;
      return {
        formattedAnswer: `${ans}`,
        canonicalRational: new Rational(ans),
        unit: 'ratio',
        trace: `MMC(${spec.div1}, ${spec.div2}) = ${m}; ${spec.baseNumber} mod ${m} = ${r} → complemento = ${ans}`,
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
          category: 'VIOLACAO_RESTRICAO',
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

    case 'inverse_prop_work': {
      if (
        spec.initialWorkers <= 0 ||
        spec.plannedDays <= 0 ||
        spec.daysWorkedBeforeChange <= 0 ||
        spec.daysWorkedBeforeChange >= spec.plannedDays ||
        spec.workersAdded <= 0
      ) {
        parameterIssues.push({
          code: 'PARAMETRO_INVALIDO',
          category: 'VIOLACAO_RESTRICAO',
          severity: 'critical',
          criterion: 'B',
          message: 'Parâmetros de equipe ou prazo violam 0 < dias_iniciais < prazo_planejado e máquinas > 0.',
        });
      }
      const remWork = new Rational(spec.initialWorkers * (spec.plannedDays - spec.daysWorkedBeforeChange));
      const newTeam = new Rational(spec.initialWorkers + spec.workersAdded);
      const totalDays = new Rational(spec.daysWorkedBeforeChange).add(remWork.div(newTeam));
      const formatted = `${totalDays.toDecimalPT(2, true)} dias`;
      return {
        formattedAnswer: formatted,
        canonicalRational: totalDays,
        unit: 'dias',
        trace: `Trabalho restante = ${remWork.toFractionString()} máquinas-dia ÷ ${newTeam.toFractionString()} máquinas + ${spec.daysWorkedBeforeChange} dias = ${formatted}`,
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
          category: 'VIOLACAO_RESTRICAO',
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
export function detectStatementAmbiguity(
  statement: string,
  hint: string,
  correctAnswer: string
): ValidationIssue[] {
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
        category: 'PROBLEMA_TEXTO',
        severity: 'critical',
        criterion: 'C',
        message: pat.reason,
      });
    }
  }

  const normalizedAns = correctAnswer.trim().toLowerCase();
  if (normalizedAns.length >= 4 && hint.toLowerCase().includes(normalizedAns)) {
    issues.push({
      code: 'VAZAMENTO_RESPOSTA_DICA',
      category: 'PROBLEMA_TEXTO',
      severity: 'warning',
      criterion: 'F',
      message: 'A dica inicial contém diretamente o texto da resposta correta.',
    });
  }

  if (lower.includes('arredonde') && !/casas decimais|centavos|inteiro/i.test(lower)) {
    issues.push({
      code: 'PRECISAO_AUSENTE',
      category: 'VIOLACAO_RESTRICAO',
      severity: 'critical',
      criterion: 'B',
      message: 'O enunciado solicita arredondamento sem declarar a precisão exigida.',
    });
  }

  return issues;
}

export interface ValidateQuestionOptions {
  strictDifficultyMatch?: boolean;
  strictTrapProof?: boolean;
}

/**
 * Validates a single question independently across all stages:
 *  A. Independent math calculation & exact Rational match
 *  B. Domain & parameter constraints
 *  C. Alternatives & simulated error-route distractors (zero equivalent options)
 *  D. Independent conceptual trap proof (reproduces error route & checks distractor presence)
 *  E. Transparent 7-factor heuristic difficulty rubric (never copies requestedDifficulty)
 *  F. Statement clarity & deterministic ambiguity linter
 */
export function validateSingleQuestion(
  question: MathQuestion,
  opts: ValidateQuestionOptions = {}
): QuestionAuditResult {
  const strictDifficulty = opts.strictDifficultyMatch ?? false;
  const strictTrap = opts.strictTrapProof ?? true;

  const issues: ValidationIssue[] = [];
  const validationSteps: ValidationStepResult[] = [];
  let independentAnswer = 'ERRO';
  let independentExactRational = 'N/A';
  let independentTrace = '';
  let independentSol: IndependentSolution | null = null;

  let mathScore = 30;
  let paramScore = 15;

  // Stage A & B: Independent solver + Domain/Parameter validation
  try {
    independentSol = independentSolve(question.spec);
    independentAnswer = independentSol.formattedAnswer;
    independentExactRational = independentSol.canonicalRational.toFractionString();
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
      category: code === 'DIVISAO_POR_ZERO' || code === 'PARAMETRO_INVALIDO' ? 'VIOLACAO_RESTRICAO' : 'ERRO_MATEMATICO',
      severity: 'critical',
      criterion: code === 'DIVISAO_POR_ZERO' || code === 'PARAMETRO_INVALIDO' ? 'B' : 'A',
      message: msg,
    });
    mathScore = 0;
    paramScore = 0;
    independentTrace = `Falha na resolução independente: ${msg}`;
  }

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
        category: 'ERRO_MATEMATICO',
        severity: 'critical',
        criterion: 'A',
        message: `Resposta declarada ("${question.correctAnswer}") diverge do motor independente ("${independentSol.formattedAnswer}").`,
      });
    }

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
      if (matchingOptions.length === 0) {
        mathScore = 0;
        issues.push({
          code: 'RESPOSTA_AUSENTE_NAS_OPCOES',
          category: 'ERRO_MATEMATICO',
          severity: 'critical',
          criterion: 'A',
          message: `Nenhuma alternativa corresponde matematicamente à resposta exata "${independentSol.formattedAnswer}".`,
        });
      } else if (matchingOptions.length > 1) {
        mathScore = 0;
        issues.push({
          code: 'MULTIPLAS_RESPOSTAS_CORRETAS',
          category: 'ERRO_MATEMATICO',
          severity: 'critical',
          criterion: 'A',
          message: `Encontradas ${matchingOptions.length} alternativas equivalentes à resposta correta "${independentSol.formattedAnswer}" (exigido: exatamente 1).`,
        });
      } else if (flaggedCorrect.length !== 1 || flaggedCorrect[0].letter !== matchingOptions[0].letter) {
        mathScore = 0;
        issues.push({
          code: 'GABARITO_DESALINHADO',
          category: 'ERRO_MATEMATICO',
          severity: 'critical',
          criterion: 'A',
          message: `O gabarito marcado não coincide com a única alternativa matematicamente correta (${matchingOptions[0].letter}).`,
        });
      }
    }
  }

  validationSteps.push({
    stage: 'A_INDEPENDENT_MATH',
    label: 'Cálculo matemático independente',
    status: mathScore === 30 ? 'passed' : 'failed',
    detail:
      mathScore === 30
        ? `Confirmado: ${independentAnswer} (racional canônico ${independentExactRational}).`
        : issues
            .filter((i) => i.criterion === 'A' && i.category === 'ERRO_MATEMATICO')
            .map((i) => i.message)
            .join(' | ') || 'Erro matemático crítico.',
    automated: true,
  });

  validationSteps.push({
    stage: 'B_DOMAIN_PARAMS',
    label: 'Domínio, parâmetros e unicidade',
    status: paramScore === 15 ? 'passed' : 'failed',
    detail:
      paramScore === 15
        ? `Restrições atendidas (${question.parameterConstraints.join('; ')}).`
        : issues
            .filter((i) => i.category === 'VIOLACAO_RESTRICAO')
            .map((i) => i.message)
            .join(' | '),
    automated: true,
  });

  // Stage C: Distractors & mathematical equivalence check
  let distractorScore = 10;
  const distractorIssues: ValidationIssue[] = [];
  if (question.options.length < 4) {
    distractorScore = 0;
    distractorIssues.push({
      code: 'OPCOES_INSUFICIENTES',
      category: 'PROBLEMA_DISTRATOR',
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
          distractorIssues.push({
            code: 'DISTRATOR_EQUIVALENTE',
            category: 'PROBLEMA_DISTRATOR',
            severity: 'critical',
            criterion: 'A',
            message: `Alternativas ${a.opt.letter} ("${a.opt.text}") e ${b.opt.letter} ("${b.opt.text}") são matematicamente equivalentes.`,
          });
        }
      }
    }
    if (hasEquivalence) distractorScore = 0;

    const unjustified = question.options.filter(
      (o) =>
        !o.isCorrect &&
        (o.errorDiagnosis.trim().length < 10 ||
          !o.generatedByErrorRoute ||
          o.simulatedErrorRoute.trim().length === 0)
    );
    if (unjustified.length > 0) {
      distractorScore = Math.max(0, distractorScore - 5);
      distractorIssues.push({
        code: 'DISTRATOR_SEM_JUSTIFICATIVA',
        category: 'PROBLEMA_DISTRATOR',
        severity: 'critical',
        criterion: 'C',
        message: `${unjustified.length} distrator(es) sem justificativa de erro conceitual ou sem rota de erro simulada.`,
      });
    }
  }
  issues.push(...distractorIssues);

  validationSteps.push({
    stage: 'C_DISTRACTORS',
    label: 'Equivalência e rotas de erro dos distratores',
    status: distractorIssues.length === 0 ? 'passed' : 'failed',
    detail:
      distractorIssues.length === 0
        ? '4 alternativas matematicamente distintas; todos os distratores gerados por rotas de erro identificáveis.'
        : distractorIssues.map((i) => i.message).join(' | '),
    automated: true,
  });

  // Stage D: Independent Trap Proof (Part 3)
  const trapValidation = independentSol
    ? validateConceptualTrap(
        question,
        independentSol.canonicalRational,
        independentSol.unit
      )
    : {
        proven: false,
        estimatedSubtlety: 0,
        matchesRequested: false,
        reproducedWrongValue: 'N/A',
        foundInDistractors: false,
        matchedDistractorLetter: null,
        proofTrace: 'Não verificável devido a falha na resolução matemática.',
        issues: ['Resolução matemática falhou antes da validação da armadilha.'],
      };

  let trapScore = 20;
  if (!trapValidation.proven) {
    trapScore = 0;
    issues.push({
      code: 'ARMADILHA_NAO_COMPROVADA',
      category: 'ARMADILHA_INVALIDA',
      severity: strictTrap ? 'critical' : 'warning',
      criterion: 'C',
      message: trapValidation.proofTrace,
    });
  } else if (!trapValidation.matchesRequested) {
    trapScore = Math.max(10, trapScore - 5);
    issues.push({
      code: 'SUTILEZA_ARMADILHA_DIVERGENTE',
      category: 'ARMADILHA_INVALIDA',
      severity: 'warning',
      criterion: 'D',
      message: `Armadilha solicitada ${question.requestedTrapDifficulty}/5 vs. sutileza estimada ${trapValidation.estimatedSubtlety}/5.`,
    });
  }

  validationSteps.push({
    stage: 'D_TRAP_PROOF',
    label: 'Comprovação independente da armadilha',
    status: trapValidation.proven
      ? trapValidation.matchesRequested
        ? 'passed'
        : 'warning'
      : 'failed',
    detail: `${trapValidation.proofTrace} (Sutileza estimada: ${trapValidation.estimatedSubtlety}/5; solicitada: ${question.requestedTrapDifficulty}/5).`,
    automated: true,
  });

  // Stage E: Independent Difficulty Rubric (Part 4)
  const difficultyEvaluation = evaluateMathDifficultyRubric(question);
  let difficultyScore = 15;
  if (!difficultyEvaluation.matchesRequested) {
    const absDiff = Math.abs(difficultyEvaluation.divergence);
    difficultyScore = absDiff >= 2 ? 0 : 8;
    issues.push({
      code: 'DIFICULDADE_INCOMPATIVEL_RUBRICA',
      category: 'DIFICULDADE_INCOMPATIVEL',
      severity: strictDifficulty || absDiff >= 2 ? 'critical' : 'warning',
      criterion: 'D',
      message: `Dificuldade solicitada (${difficultyEvaluation.requested}/5) diverge da rubrica heurística (${difficultyEvaluation.estimated}/5).`,
    });
  }

  validationSteps.push({
    stage: 'E_DIFFICULTY_RUBRIC',
    label: 'Rubrica heurística de dificuldade matemática',
    status: difficultyEvaluation.matchesRequested
      ? 'passed'
      : Math.abs(difficultyEvaluation.divergence) >= 2 || strictDifficulty
        ? 'failed'
        : 'warning',
    detail: difficultyEvaluation.rationale,
    automated: true,
  });

  // Stage F: Text Clarity & Ambiguity Linter
  const ambiguityIssues = detectStatementAmbiguity(
    question.statement,
    question.hint,
    question.correctAnswer
  );
  issues.push(...ambiguityIssues);
  let clarityScore = 10;
  if (ambiguityIssues.some((i) => i.severity === 'critical')) {
    clarityScore = 0;
    trapScore = 0; // Ambiguity invalidates trap legitimacy per Part 3
  } else if (ambiguityIssues.length > 0 || question.statement.trim().length < 25) {
    clarityScore = 5;
  }

  validationSteps.push({
    stage: 'F_TEXT_CLARITY',
    label: 'Clareza textual e detecção de ambiguidade',
    status:
      ambiguityIssues.some((i) => i.severity === 'critical')
        ? 'failed'
        : ambiguityIssues.length > 0
          ? 'warning'
          : 'passed',
    detail:
      ambiguityIssues.length === 0
        ? 'Nenhum padrão sintático ambíguo ou vazamento de resposta detectado pelo linter determinístico.'
        : ambiguityIssues.map((i) => i.message).join(' | '),
    automated: true,
  });

  // Sync question's display difficulty fields to estimated values without mutating requested targets
  const auditedQuestion: MathQuestion = {
    ...question,
    mathDifficulty: difficultyEvaluation.estimated,
    trapDifficulty: trapValidation.estimatedSubtlety,
  };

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

  const pendingHumanChecks = [
    'Revisão editorial da coerência semântica completa entre a narrativa contextualizada e a representação matemática.',
    'Calibração psicométrica empírica (TRI/aplicação com estudantes) — a rubrica automática é uma estimativa heurística.',
  ];

  const justification = approved
    ? `Aprovada (${total}/100, zero erros críticos): cálculo independente confirmou "${independentAnswer}", armadilha reproduzida (${trapValidation.matchedDistractorLetter}) e rubrica estimou ${difficultyEvaluation.estimated}/5.`
    : `Reprovada (${total}/100): ${criticalErrors.map((e) => `[${e.category}] ${e.message}`).join(' | ') || 'nota abaixo do mínimo de 90/100'}.`;

  return {
    question: auditedQuestion,
    status: approved ? 'approved' : 'rejected',
    approved,
    independentAnswer,
    independentExactRational,
    independentTrace,
    difficultyEvaluation,
    trapValidation,
    rubric,
    validationSteps,
    issues,
    pendingHumanChecks,
    justification,
  };
}

/**
 * Legacy helper kept exported for T08 & backward compatibility.
 */
export function detectBatchDuplicates(questions: MathQuestion[]): ValidationIssue[] {
  const seenSignatures = new Map<string, string>();
  const issues: ValidationIssue[] = [];
  for (const q of questions) {
    const existingId = seenSignatures.get(q.canonicalSignature);
    if (existingId) {
      issues.push({
        code: 'DUPLICACAO_ESTRUTURAL',
        category: 'REPETICAO',
        severity: 'critical',
        criterion: 'E',
        message: `Duplicação estrutural detectada entre ${existingId} e ${q.id} (assinatura ${q.canonicalSignature}).`,
      });
    } else {
      seenSignatures.set(q.canonicalSignature, q.id);
    }
  }
  return issues;
}

/**
 * Controlled batch generation & validation flow (Part 6 & Part 8):
 * - Selects compatible templates seeded deterministically
 * - Independently validates every candidate (and every replacement!)
 * - Enforces 3-level repetition/similarity checks
 * - Enforces configurable maxAttempts guard (zero infinite loops)
 * - Never declares batch approved if approvedCount < targetCount
 */
export function runControlledBatch(partialConfig: Partial<BatchConfig> = {}): BatchAuditReport {
  const startTime = nowMs();

  const targetCount = partialConfig.targetCount ?? 10;
  const seed = partialConfig.seed ?? 202601;
  const requestedMathDifficulty = partialConfig.requestedMathDifficulty ?? 3;
  const requestedTrapDifficulty = partialConfig.requestedTrapDifficulty ?? 4;
  const maxAttempts = partialConfig.maxAttempts ?? Math.max(targetCount * 8, 40);
  const maxStructuralPerTemplate =
    partialConfig.maxStructuralPerTemplate ??
    (targetCount <= ALL_ARITHMETIC_TEMPLATES.length
      ? 1
      : Math.ceil(targetCount / ALL_ARITHMETIC_TEMPLATES.length));
  const injectFaultsCount = partialConfig.injectFaultsCount ?? 0;
  const allowDifficultyFlexibility = partialConfig.allowDifficultyFlexibility ?? false;

  const rng = createSeededRng(seed);

  // Build deterministic shuffled template queue cycled cleanly across attempts
  const shuffledTemplates: TemplateId[] = [...ALL_ARITHMETIC_TEMPLATES];
  for (let i = shuffledTemplates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledTemplates[i], shuffledTemplates[j]] = [shuffledTemplates[j], shuffledTemplates[i]];
  }

  const approvedItems: QuestionAuditResult[] = [];
  const rejectedArchive: QuestionAuditResult[] = [];
  const replacements: ReplacementRecord[] = [];

  let attempts = 0;
  let exactRepetitionsRejected = 0;
  let structuralRepetitionsRejected = 0;
  let faultsInjectedSoFar = 0;
  let pendingReplacementFor: QuestionAuditResult | null = null;
  let revalidatedCount = 0;

  // Deterministic injection indices spread across initial candidates when fault injection is requested
  const faultTriggerAttempts = new Set<number>();
  if (injectFaultsCount > 0) {
    for (let f = 0; f < injectFaultsCount; f++) {
      faultTriggerAttempts.add(2 + f * 3);
    }
  }

  while (approvedItems.length < targetCount && attempts < maxAttempts) {
    attempts++;
    const templateId = shuffledTemplates[(attempts - 1) % shuffledTemplates.length];
    const slotNum = String(approvedItems.length + 1).padStart(2, '0');
    const candId = pendingReplacementFor
      ? `Q-ARI-${slotNum}-R${attempts}`
      : `Q-ARI-${slotNum}-A${attempts}`;

    let candidate = buildQuestionFromTemplate({
      templateId,
      id: candId,
      seedUsed: seed,
      requestedMathDifficulty,
      requestedTrapDifficulty,
      rng,
    });

    if (faultTriggerAttempts.has(attempts) && faultsInjectedSoFar < injectFaultsCount) {
      const faultType = (faultsInjectedSoFar % 3) as 0 | 1 | 2;
      candidate = injectDefectiveFault(candidate, faultType);
      faultsInjectedSoFar++;
    }

    const audit = validateSingleQuestion(candidate, {
      strictDifficultyMatch: !allowDifficultyFlexibility,
      strictTrapProof: true,
    });

    // Stage G: 3-level repetition & diversity check against already-approved pool
    const divCheck = checkCandidateAgainstPool(
      audit.question,
      approvedItems.map((it) => it.question),
      maxStructuralPerTemplate
    );

    if (!divCheck.allowed) {
      if (divCheck.level === 'exact') exactRepetitionsRejected++;
      if (divCheck.level === 'structural') structuralRepetitionsRejected++;

      const repIssue: ValidationIssue = {
        code: divCheck.level === 'exact' ? 'REPETICAO_EXATA' : 'REPETICAO_ESTRUTURAL',
        category: 'REPETICAO',
        severity: 'critical',
        criterion: 'E',
        message: divCheck.reason,
      };
      audit.issues.push(repIssue);
      audit.approved = false;
      audit.status = 'rejected';
      audit.justification = `Reprovada por diversidade: ${divCheck.reason}`;
      audit.validationSteps.push({
        stage: 'G_DIVERSITY',
        label: 'Diversidade e anti-repetição no lote',
        status: 'failed',
        detail: divCheck.reason,
        automated: true,
      });
    } else {
      audit.validationSteps.push({
        stage: 'G_DIVERSITY',
        label: 'Diversidade e anti-repetição no lote',
        status: divCheck.level === 'near' ? 'warning' : 'passed',
        detail: divCheck.reason,
        automated: true,
      });
    }

    if (audit.approved) {
      if (pendingReplacementFor) {
        audit.replacedFromId = pendingReplacementFor.question.id;
        revalidatedCount++;
        const categories = Array.from(
          new Set(pendingReplacementFor.issues.map((i) => i.category))
        );
        replacements.push({
          rejectedId: pendingReplacementFor.question.id,
          rejectedTemplateId: pendingReplacementFor.question.templateId,
          rejectedScore: pendingReplacementFor.rubric.total,
          categories,
          criticalErrors: pendingReplacementFor.issues
            .filter((i) => i.severity === 'critical')
            .map((i) => `[${i.category}] ${i.code}: ${i.message}`),
          replacedById: audit.question.id,
          replacedByTemplateId: audit.question.templateId,
          reason: pendingReplacementFor.justification,
        });
        pendingReplacementFor = null;
      }
      approvedItems.push(audit);
    } else {
      rejectedArchive.push(audit);
      // Track non-repetition rejections (or first rejection for this slot) for replacement audit trail
      if (!pendingReplacementFor) {
        pendingReplacementFor = audit;
      }
    }
  }

  const maxAttemptsReached = approvedItems.length < targetCount && attempts >= maxAttempts;
  const approvedCount = approvedItems.length;
  const rejectedCount = rejectedArchive.length;
  const replacedCount = replacements.length;
  const approvalRatePct =
    attempts > 0 ? Number(((approvedCount / attempts) * 100).toFixed(1)) : 0;

  const scores = approvedItems.map((it) => it.rubric.total);
  const averageScore =
    scores.length > 0 ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)) : 0;
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;

  const similarity = analyzeBatchSimilarity(
    approvedItems.map((it) => it.question),
    exactRepetitionsRejected,
    structuralRepetitionsRejected
  );

  const batchApproved =
    approvedCount === targetCount &&
    minScore >= 90 &&
    !maxAttemptsReached &&
    approvedItems.every((it) => it.approved);

  // Failure counts by category across all rejected candidates
  const failureCountsByCategory: Record<RejectionCategory, number> = {
    ERRO_MATEMATICO: 0,
    VIOLACAO_RESTRICAO: 0,
    PROBLEMA_TEXTO: 0,
    PROBLEMA_DISTRATOR: 0,
    ARMADILHA_INVALIDA: 0,
    DIFICULDADE_INCOMPATIVEL: 0,
    REPETICAO: 0,
  };
  for (const rej of rejectedArchive) {
    const cats = new Set(rej.issues.map((i) => i.category));
    cats.forEach((cat) => {
      failureCountsByCategory[cat]++;
    });
  }

  // Distributions with separated familyCode, conceptId, trapId
  const subtopicMap = new Map<string, number>();
  const conceptMap = new Map<
    string,
    {
      familyCode: FamilyCode;
      conceptId: string;
      concept: string;
      trapId: string;
      trapCategory: string;
      questionCount: number;
    }
  >();
  const trapMap = new Map<
    string,
    { trapId: string; trapCategory: string; trapType: string; questionCount: number }
  >();
  const mathDiffMap = new Map<number, { requestedCount: number; estimatedCount: number }>();
  const trapDiffMap = new Map<number, { requestedCount: number; validatedCount: number }>();

  for (const item of approvedItems) {
    const q = item.question;
    subtopicMap.set(q.subtopic, (subtopicMap.get(q.subtopic) ?? 0) + 1);

    const prevConcept = conceptMap.get(q.conceptId);
    if (prevConcept) {
      prevConcept.questionCount++;
    } else {
      conceptMap.set(q.conceptId, {
        familyCode: q.familyCode,
        conceptId: q.conceptId,
        concept: q.conceptName,
        trapId: q.trapId,
        trapCategory: q.trapCategory,
        questionCount: 1,
      });
    }

    const prevTrap = trapMap.get(q.trapId);
    if (prevTrap) {
      prevTrap.questionCount++;
    } else {
      trapMap.set(q.trapId, {
        trapId: q.trapId,
        trapCategory: q.trapCategory,
        trapType: q.trapType,
        questionCount: 1,
      });
    }

    const reqM = item.difficultyEvaluation.requested;
    const estM = item.difficultyEvaluation.estimated;
    mathDiffMap.set(reqM, {
      requestedCount: (mathDiffMap.get(reqM)?.requestedCount ?? 0) + 1,
      estimatedCount: mathDiffMap.get(reqM)?.estimatedCount ?? 0,
    });
    mathDiffMap.set(estM, {
      requestedCount: mathDiffMap.get(estM)?.requestedCount ?? 0,
      estimatedCount: (mathDiffMap.get(estM)?.estimatedCount ?? 0) + 1,
    });

    const reqT = q.requestedTrapDifficulty;
    const valT = item.trapValidation.estimatedSubtlety;
    trapDiffMap.set(reqT, {
      requestedCount: (trapDiffMap.get(reqT)?.requestedCount ?? 0) + 1,
      validatedCount: trapDiffMap.get(reqT)?.validatedCount ?? 0,
    });
    trapDiffMap.set(valT, {
      requestedCount: trapDiffMap.get(valT)?.requestedCount ?? 0,
      validatedCount: (trapDiffMap.get(valT)?.validatedCount ?? 0) + 1,
    });
  }

  const generatorProblemsFound: string[] = [];
  if (rejectedArchive.length > 0) {
    for (const rej of rejectedArchive.slice(0, 12)) {
      const crits = rej.issues
        .filter((i) => i.severity === 'critical')
        .map((i) => `[${i.category}] ${i.code}: ${i.message}`);
      generatorProblemsFound.push(
        `[${rej.question.id}] Reprovada (${rej.rubric.total}/100) — ${crits.join(' ; ')}`
      );
    }
    if (rejectedArchive.length > 12) {
      generatorProblemsFound.push(
        `... e mais ${rejectedArchive.length - 12} candidata(s) reprovada(s) registradas no arquivo completo.`
      );
    }
  }
  if (maxAttemptsReached) {
    generatorProblemsFound.push(
      `Limite máximo de tentativas (${maxAttempts}) atingido com apenas ${approvedCount}/${targetCount} questões aprovadas.`
    );
  }
  if (generatorProblemsFound.length === 0) {
    generatorProblemsFound.push(
      'Nenhuma candidata foi reprovada neste lote específico. Observação: 0 substituições indica ausência de falhas detectadas neste seed — não comprova o mecanismo de substituição (use "Simular falhas" ou a suíte de testes para exercitá-lo).'
    );
  }

  const scalabilityStatus = !batchApproved
    ? 'LOTE_PARCIAL_OU_REPROVADO'
    : targetCount >= 50
      ? 'LOTE_ESTRESSE_CONCLUIDO'
      : 'LOTE_APROVADO_ESCALABILIDADE_NAO_DEMONSTRADA';

  const verdictText = !batchApproved
    ? `Lote NÃO aprovado: apenas ${approvedCount} de ${targetCount} questões atingiram os critérios obrigatórios em ${attempts} tentativas (limite ${maxAttempts}). Verifique os motivos categorizados de rejeição antes de escalar.`
    : targetCount >= 50
      ? `Lote de estresse de ${targetCount} questões concluído com ${approvedCount}/${targetCount} aprovadas em ${attempts} tentativas (${similarity.distinctStructuresCount} estruturas distintas, ${similarity.structuralRepetitionsInBatch} repetições estruturais dentro do teto de ${maxStructuralPerTemplate}/molde e 0 repetições exatas).`
      : `Lote atual aprovado (${approvedCount}/${targetCount} válidas com nota mínima ${minScore}/100 e zero erros críticos); escalabilidade para lotes maiores ainda não demonstrada apenas por este lote — execute o lote de estresse de 50 questões e a bateria de 10 sementes para evidência estatística.`;

  const durationMs = Number((nowMs() - startTime).toFixed(2));

  return {
    reportVersion: '2.0.0',
    seed,
    stressMode: injectFaultsCount > 0 || targetCount >= 50,
    generatedAtIso: new Date().toISOString(),
    durationMs,
    config: {
      subject: 'Aritmética',
      subjectId: 'ARITMETICA',
      mathDifficultyTarget: `${requestedMathDifficulty}/5`,
      trapDifficultyTarget: `${requestedTrapDifficulty}/5`,
      requestedMathDifficulty,
      requestedTrapDifficulty,
      targetCount,
      maxAttempts,
      maxStructuralPerTemplate,
      injectFaultsCount,
    },
    items: approvedItems,
    rejectedArchive,
    replacements,
    similarity,
    summary: {
      requestedCount: targetCount,
      generatedCandidatesCount: attempts,
      totalAttempts: attempts,
      maxAttemptsReached,
      totalEvaluated: attempts,
      approvedCount,
      rejectedCount,
      replacedCount,
      revalidatedCount,
      approvalRatePct,
      averageScore,
      minScore,
      batchApproved,
    },
    failureCountsByCategory,
    subtopicDistribution: Array.from(subtopicMap.entries())
      .map(([subtopic, questionCount]) => ({ subtopic, questionCount }))
      .sort((a, b) => b.questionCount - a.questionCount),
    conceptDistribution: Array.from(conceptMap.values()).sort((a, b) =>
      a.conceptId.localeCompare(b.conceptId)
    ),
    trapDistribution: Array.from(trapMap.values()).sort((a, b) =>
      a.trapId.localeCompare(b.trapId)
    ),
    mathDifficultyDistribution: Array.from(mathDiffMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([level, counts]) => ({ level, ...counts })),
    trapDifficultyDistribution: Array.from(trapDiffMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([level, counts]) => ({ level, ...counts })),
    generatorProblemsFound,
    verificationBoundaries: {
      automatedFacts: [
        'Cálculo matemático independente via frações racionais exatas (BigInt) e parser AST recursivo (sem SymPy externo).',
        'Comparação matemática canônica de todas as alternativas e rejeição de equivalências (ex.: 1/2 = 2/4 = 0,5 = 50%).',
        'Reprodução independente da rota de erro de cada armadilha e confirmação de presença nos distratores.',
        'Detecção de repetição exata (enunciado e instância parametrizada), estrutural (assinatura canônica) e similaridade próxima.',
      ],
      heuristicEstimates: [
        'Classificação de dificuldade matemática (1–5) estimada por rubrica estrutural de 7 fatores (0–20 pontos).',
        'Nível de sutileza da armadilha (0–5) estimado por regras estruturais e quantidade de rotas de erro.',
        'Nota complementar de qualidade (0–100) — nota 100/100 indica ausência de falhas detectadas pelas regras atuais, não perfeição pedagógica absoluta.',
      ],
      pendingHumanReview: [
        'Coerência semântica completa de enunciados contextualizados em língua portuguesa.',
        'Calibração psicométrica empírica (dificuldade real e poder discriminativo via aplicação com estudantes).',
      ],
    },
    conclusion: {
      scalabilityStatus,
      readyForLargerBatches: targetCount >= 50 && batchApproved && injectFaultsCount === 0,
      verdictText,
      caveats: [
        `Catálogo atual possui ${ALL_ARITHMETIC_TEMPLATES.length} moldes estruturais distintos de Aritmética; lotes acima de ${ALL_ARITHMETIC_TEMPLATES.length} questões exigem reutilização controlada de estruturas com parâmetros diferentes (teto configurado: ${maxStructuralPerTemplate}/estrutura).`,
        'A verificação matemática usa motor racional exato próprio em TypeScript (BigInt), sem dependência de SymPy ou CAS externo.',
        'A nota 100/100 e a classificação 3/5 são verificações técnicas/heurísticas e não substituem revisão pedagógica e validação psicométrica.',
      ],
    },
  };
}

/**
 * Backward-compatible entry point used by default views and existing callers.
 */
export function runBatchAudit(seed = 202601, stressMode = false): BatchAuditReport {
  return runControlledBatch({
    targetCount: 10,
    seed,
    requestedMathDifficulty: 3,
    requestedTrapDifficulty: 4,
    injectFaultsCount: stressMode ? 3 : 0,
    maxStructuralPerTemplate: 1,
  });
}

/**
 * Executes the mandatory 50-question Arithmetic stress batch with explicit structural cap and full validation.
 */
export function runStress50Batch(seed = 202650): BatchAuditReport {
  return runControlledBatch({
    targetCount: 50,
    seed,
    requestedMathDifficulty: 3,
    requestedTrapDifficulty: 4,
    maxAttempts: 400,
    maxStructuralPerTemplate: 3, // 18 templates * 3 = 54 capacity >= 50 without any exact duplicates
    injectFaultsCount: 0,
    allowDifficultyFlexibility: true,
  });
}

/**
 * Executes 10 independent 10-question batches across 10 distinct seeds (Part 7),
 * measuring cross-seed exact duplicates, coverage, approval/replacement rates, and determinism.
 */
export function runMultiSeedStabilitySuite(
  seeds: number[] = [202601, 202602, 202603, 202604, 202605, 202606, 202607, 202608, 202609, 202610]
): MultiSeedStabilityReport {
  const start = nowMs();
  const rows: MultiSeedBatchRow[] = [];
  const seenExactKeysGlobal = new Map<string, number>();
  const distinctConcepts = new Set<string>();
  const distinctTraps = new Set<string>();

  let totalQuestionsApproved = 0;
  let totalQuestionsRequested = 0;
  let totalAttempts = 0;
  let totalRejected = 0;
  let totalReplaced = 0;
  let crossSeedExactDuplicates = 0;

  let firstBatchSnapshot = '';

  for (let idx = 0; idx < seeds.length; idx++) {
    const s = seeds[idx];
    const batch = runControlledBatch({
      targetCount: 10,
      seed: s,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 0,
    });

    if (idx === 0) {
      firstBatchSnapshot = JSON.stringify(
        batch.items.map((it) => ({
          id: it.question.id,
          stmt: it.question.statement,
          ans: it.question.correctAnswer,
        }))
      );
    }

    totalQuestionsApproved += batch.summary.approvedCount;
    totalQuestionsRequested += batch.summary.requestedCount;
    totalAttempts += batch.summary.totalAttempts;
    totalRejected += batch.summary.rejectedCount;
    totalReplaced += batch.summary.replacedCount;

    for (const item of batch.items) {
      distinctConcepts.add(item.question.conceptId);
      distinctTraps.add(item.question.trapId);
      const exactKey = buildExactInstanceKey(item.question);
      if (seenExactKeysGlobal.has(exactKey)) {
        crossSeedExactDuplicates++;
      } else {
        seenExactKeysGlobal.set(exactKey, s);
      }
    }

    const activeRejCats = Object.entries(batch.failureCountsByCategory)
      .filter(([, count]) => count > 0)
      .map(([cat, count]) => `${cat}: ${count}`);

    rows.push({
      seed: s,
      requestedCount: batch.summary.requestedCount,
      approvedCount: batch.summary.approvedCount,
      rejectedCount: batch.summary.rejectedCount,
      replacedCount: batch.summary.replacedCount,
      attempts: batch.summary.totalAttempts,
      approvalRatePct: batch.summary.approvalRatePct,
      subtopicsCovered: batch.subtopicDistribution.length,
      batchApproved: batch.summary.batchApproved,
      rejectionSummary: activeRejCats.length > 0 ? activeRejCats.join(', ') : 'Nenhuma rejeição',
    });
  }

  // Deterministic reproducibility check on first seed
  const replay = runControlledBatch({
    targetCount: 10,
    seed: seeds[0],
    requestedMathDifficulty: 3,
    requestedTrapDifficulty: 4,
    maxStructuralPerTemplate: 1,
    injectFaultsCount: 0,
  });
  const replaySnapshot = JSON.stringify(
    replay.items.map((it) => ({
      id: it.question.id,
      stmt: it.question.statement,
      ans: it.question.correctAnswer,
    }))
  );

  return {
    seedsTested: seeds,
    batchSize: 10,
    totalQuestionsApproved,
    totalQuestionsRequested,
    totalAttempts,
    totalRejected,
    totalReplaced,
    crossSeedExactDuplicates,
    crossSeedDistinctConcepts: distinctConcepts.size,
    crossSeedDistinctTraps: distinctTraps.size,
    deterministicReproducibilityPassed: firstBatchSnapshot === replaySnapshot,
    durationMs: Number((nowMs() - start).toFixed(2)),
    rows,
  };
}
