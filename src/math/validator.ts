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
import { validateAllDistractors } from './distractorValidator';
import { checkDifficultySupport } from './registry';
import {
  analyzeBatchSimilarity,
  buildExactInstanceKey,
  checkCandidateAgainstPool,
} from './similarity';
import { validateStatementModelIntegrity } from './statementIntegrity';
import { validateConceptualTrap } from './trapValidator';
import {
  BatchAuditReport,
  BatchConfig,
  FamilyCode,
  MathQuestion,
  MetricInvariantCheck,
  MultiSeedBatchRow,
  MultiSeedStabilityReport,
  ProblemSpec,
  QuestionAuditResult,
  RejectionCategory,
  ReplacementRecord,
  RubricBreakdown,
  SlotAuditRecord,
  TemplateId,
  ValidationIssue,
  ValidationStepResult,
} from './types';

export const MAX_ALLOWED_BATCH_SIZE = 200;
export const MAX_ALLOWED_ATTEMPTS = 2000;

function roundPct(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  const raw = (numerator / denominator) * 100;
  return Math.round(raw * 10) / 10;
}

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

  // Stage B2: Verifiable Integrity between Statement, Spec, MathRepresentation, StepByStep & Units
  const statementIntegrity = validateStatementModelIntegrity(question, independentSol);
  if (!statementIntegrity.verified) {
    issues.push(...statementIntegrity.issues);
    const hasStatementModelDivergence = statementIntegrity.issues.some(
      (i) =>
        i.code === 'ENUNCIADO_DIVERGE_MODELO' ||
        i.code === 'ENUNCIADO_OPERACAO_INCOMPATIVEL'
    );
    const hasParamSpecDivergence = statementIntegrity.issues.some(
      (i) => i.code === 'PARAMETROS_DIVERGEM_SPEC'
    );
    if (hasStatementModelDivergence) {
      mathScore = 0;
    } else {
      mathScore = Math.min(mathScore, 15);
    }
    if (hasParamSpecDivergence) {
      paramScore = 0;
    }
  }

  validationSteps.push({
    stage: 'B2_STATEMENT_SPEC_INTEGRITY',
    label: 'Integridade enunciado ↔ modelo e resolução',
    status: statementIntegrity.verified ? 'passed' : 'failed',
    detail: statementIntegrity.summary,
    automated: true,
  });

  // Stage C: Distractors, mathematical equivalence & executable error-route verification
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
    const letters = question.options.map((o) => o.letter);
    const uniqueLetters = new Set(letters);
    if (uniqueLetters.size !== letters.length) {
      distractorScore = 0;
      distractorIssues.push({
        code: 'LETRAS_ALTERNATIVAS_DUPLICADAS',
        category: 'PROBLEMA_DISTRATOR',
        severity: 'critical',
        criterion: 'A',
        message: `Alternativas possuem letras duplicadas (${letters.join(', ')}).`,
      });
    }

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
  }

  const distractorAudit = validateAllDistractors(
    question,
    independentSol ? independentSol.canonicalRational : null,
    independentSol ? independentSol.unit : 'ratio'
  );
  if (!distractorAudit.allVerified) {
    distractorScore = 0;
    distractorIssues.push(...distractorAudit.issues);
  }
  issues.push(...distractorIssues);

  validationSteps.push({
    stage: 'C_DISTRACTORS',
    label: 'Equivalência e comprovação executável de todos os distratores',
    status: distractorIssues.length === 0 ? 'passed' : 'failed',
    detail:
      distractorIssues.length === 0
        ? `4 alternativas distintas; ${distractorAudit.summary}`
        : distractorIssues.map((i) => i.message).join(' | '),
    automated: true,
  });

  // Pre-evaluate text ambiguity so Stage D can explicitly reject ambiguity-based traps
  const ambiguityIssues = detectStatementAmbiguity(
    question.statement,
    question.hint,
    question.correctAnswer
  );
  const hasCriticalTextAmbiguity = ambiguityIssues.some((i) => i.severity === 'critical');
  const hasMultipleDefensibleAnswers = distractorIssues.some(
    (i) => i.code === 'MULTIPLAS_RESPOSTAS_CORRETAS'
  );

  // Stage D: Independent Trap Proof (Part 3 & Fase 5)
  const trapValidation = independentSol
    ? validateConceptualTrap(question, independentSol.canonicalRational, independentSol.unit, {
        hasTextAmbiguity: hasCriticalTextAmbiguity,
        hasMultipleDefensibleAnswers,
      })
    : {
        proven: false,
        estimatedSubtlety: 0,
        matchesRequested: false,
        reproducedWrongValue: 'N/A',
        foundInDistractors: false,
        matchedDistractorLetter: null,
        subtletyBreakdown: {
          reproducibleAndDistinct: 0,
          plausibleDistractor: 0,
          nonTrivialConceptualStep: 0,
          supportedByMultipleErrorRoutes: 0,
          multiLayerOrHighDiscrimination: 0,
        },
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
    const trapDiff = Math.abs(trapValidation.estimatedSubtlety - question.requestedTrapDifficulty);
    const trapMismatchCritical = strictDifficulty || trapDiff >= 2;
    trapScore = trapDiff >= 2 ? 0 : Math.max(10, trapScore - 5);
    issues.push({
      code: 'SUTILEZA_ARMADILHA_DIVERGENTE',
      category: 'ARMADILHA_INVALIDA',
      severity: trapMismatchCritical ? 'critical' : 'warning',
      criterion: 'D',
      message: `Armadilha solicitada ${question.requestedTrapDifficulty}/5 vs. sutileza estrutural validada ${trapValidation.estimatedSubtlety}/5.`,
    });
  }

  validationSteps.push({
    stage: 'D_TRAP_PROOF',
    label: 'Comprovação independente da armadilha',
    status: !trapValidation.proven
      ? 'failed'
      : trapValidation.matchesRequested
        ? 'passed'
        : strictDifficulty ||
            Math.abs(trapValidation.estimatedSubtlety - question.requestedTrapDifficulty) >= 2
          ? 'failed'
          : 'warning',
    detail: `${trapValidation.proofTrace} (Sutileza validada: ${trapValidation.estimatedSubtlety}/5; solicitada: ${question.requestedTrapDifficulty}/5).`,
    automated: true,
  });

  // Stage E: Independent Difficulty Rubric (Part 4 & Fase 5)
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
      message: `Dificuldade solicitada (${difficultyEvaluation.requested}/5) diverge da estimativa estrutural (${difficultyEvaluation.estimated}/5).`,
    });
  }

  validationSteps.push({
    stage: 'E_DIFFICULTY_RUBRIC',
    label: 'Rubrica estrutural heurística de dificuldade',
    status: difficultyEvaluation.matchesRequested
      ? 'passed'
      : Math.abs(difficultyEvaluation.divergence) >= 2 || strictDifficulty
        ? 'failed'
        : 'warning',
    detail: difficultyEvaluation.rationale,
    automated: true,
  });

  // Stage F: Text Clarity & Ambiguity Linter
  issues.push(...ambiguityIssues);
  let clarityScore = 10;
  if (hasCriticalTextAmbiguity || !statementIntegrity.verified) {
    clarityScore = 0;
    if (hasCriticalTextAmbiguity) {
      trapScore = 0;
    }
  } else if (ambiguityIssues.length > 0 || question.statement.trim().length < 25) {
    clarityScore = 5;
  }

  validationSteps.push({
    stage: 'F_TEXT_CLARITY',
    label: 'Clareza textual e detecção de ambiguidade',
    status: hasCriticalTextAmbiguity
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
    'Revisão editorial da fluidez linguística, adequação pedagógica e plausibilidade narrativa do enunciado (a correspondência numérica/operacional enunciado ↔ modelo foi verificada automaticamente).',
    'Calibração psicométrica empírica (TRI/aplicação com estudantes) — a rubrica automática é uma estimativa heurística.',
  ];

  const justification = approved
    ? `Aprovada (${total}/100, zero erros críticos): cálculo independente confirmou "${independentAnswer}", integridade enunciado ↔ modelo verificada, armadilha reproduzida (${trapValidation.matchedDistractorLetter}) e rubrica estimou ${difficultyEvaluation.estimated}/5.`
    : `Reprovada (${total}/100): ${criticalErrors.map((e) => `[${e.category}] ${e.message}`).join(' | ') || 'nota abaixo do mínimo de 90/100'}.`;

  return {
    question: auditedQuestion,
    status: approved ? 'approved' : 'rejected',
    approved,
    independentAnswer,
    independentExactRational,
    independentTrace,
    statementIntegrity,
    distractorAudit,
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
 * Validates mathematical invariants over a BatchAuditReport so UI, Markdown, and JSON
 * are guaranteed to reflect self-consistent metrics.
 */
export function validateBatchMetricInvariants(report: BatchAuditReport): MetricInvariantCheck[] {
  const s = report.summary;
  const checks: MetricInvariantCheck[] = [];

  checks.push({
    name: 'approved_le_requested',
    passed: s.requestedCount <= 0 ? s.approvedCount === 0 : s.approvedCount <= s.requestedCount,
    detail: `approvedCount (${s.approvedCount}) <= requestedCount (${s.requestedCount})`,
  });

  checks.push({
    name: 'attempts_le_maxAttempts',
    passed: s.totalAttempts <= report.config.maxAttempts || !report.configValid,
    detail: `totalAttempts (${s.totalAttempts}) <= maxAttempts (${report.config.maxAttempts})`,
  });

  checks.push({
    name: 'attempts_partition',
    passed:
      s.approvedCount + s.rejectedCount + s.attemptsWithoutValidCandidate === s.totalAttempts,
    detail: `aprovados (${s.approvedCount}) + reprovados (${s.rejectedCount}) + sem_candidato (${s.attemptsWithoutValidCandidate}) === tentativas (${s.totalAttempts})`,
  });

  checks.push({
    name: 'candidates_ge_rejected',
    passed:
      s.rejectedCount <= s.generatedCandidatesCount &&
      s.approvedCount + s.rejectedCount === s.generatedCandidatesCount,
    detail: `aprovados (${s.approvedCount}) + reprovados (${s.rejectedCount}) === candidatos_construidos (${s.generatedCandidatesCount})`,
  });

  checks.push({
    name: 'slots_fill_partition',
    passed: !report.configValid || s.approvedCount + s.unfilledSlotsCount === s.requestedCount,
    detail: `aprovadas (${s.approvedCount}) + vagas_nao_preenchidas (${s.unfilledSlotsCount}) === solicitadas (${s.requestedCount})`,
  });

  checks.push({
    name: 'approved_origin_partition',
    passed: s.firstPassApprovedCount + s.finalEnteredAsReplacementCount === s.approvedCount,
    detail: `primeira_avaliacao (${s.firstPassApprovedCount}) + substitutas_finais (${s.finalEnteredAsReplacementCount}) === aprovadas (${s.approvedCount})`,
  });

  const completedSlotReplacements = report.slotRecords.filter(
    (sl) => sl.replacementCompleted
  ).length;
  checks.push({
    name: 'replacements_reproducible_from_slots',
    passed:
      s.replacedCount === report.replacements.length &&
      s.replacedCount === completedSlotReplacements &&
      s.replacedCount === s.finalEnteredAsReplacementCount &&
      s.replacedCount <= s.rejectedSlotsCount,
    detail: `substituicoes (${s.replacedCount}) === registros (${report.replacements.length}) === slots_substituidos (${completedSlotReplacements}) <= vagas_com_rejeicao (${s.rejectedSlotsCount})`,
  });

  const approvedIds = report.items.map((it) => it.question.id);
  checks.push({
    name: 'unique_approved_ids',
    passed: new Set(approvedIds).size === approvedIds.length,
    detail: `${new Set(approvedIds).size} IDs distintos em ${approvedIds.length} vagas preenchidas`,
  });

  const rates = [
    s.attemptApprovalRatePct,
    s.attemptRejectionRatePct,
    s.batchFillRatePct,
    s.replacementRatePct,
  ];
  const ratesInRange = rates.every((r) => r === null || (r >= 0 && r <= 100));
  checks.push({
    name: 'rates_in_bounds',
    passed: ratesInRange,
    detail: `Taxas dentro de [0, 100] ou null quando denominador = 0`,
  });

  checks.push({
    name: 'incomplete_batch_never_approved',
    passed: !(s.unfilledSlotsCount > 0 && s.batchApproved) && !(s.batchApproved && !report.configValid),
    detail: `vagas_nao_preenchidas=${s.unfilledSlotsCount}, configValid=${report.configValid}, batchApproved=${s.batchApproved}`,
  });

  return checks;
}

export interface ControlledBatchStepper {
  readonly totalStepsUpperBound: number;
  readonly configValid: boolean;
  isDone(): boolean;
  step(): {
    attempts: number;
    maxAttempts: number;
    approvedCount: number;
    targetCount: number;
    rejectedCount: number;
    currentSlotIndex: number;
  };
  finalize(): BatchAuditReport;
}

/**
 * Deterministic, step-by-step controlled batch engine shared by both synchronous
 * and asynchronous (chunked/worker) runners — guaranteeing bit-for-bit identical results.
 */
export function createControlledBatchStepper(
  partialConfig: Partial<BatchConfig> = {}
): ControlledBatchStepper {
  const startTime = nowMs();

  const rawTargetCount = partialConfig.targetCount ?? 10;
  const seed = partialConfig.seed ?? 202601;
  const requestedMathDifficulty = partialConfig.requestedMathDifficulty ?? 3;
  const requestedTrapDifficulty = partialConfig.requestedTrapDifficulty ?? 4;
  const rawMaxAttempts =
    partialConfig.maxAttempts ??
    Math.max(Math.max(1, Number.isFinite(rawTargetCount) ? Math.floor(rawTargetCount) : 10) * 8, 40);
  const allowDifficultyFlexibility = partialConfig.allowDifficultyFlexibility ?? false;

  // Validate input configuration bounds and real catalog difficulty support explicitly
  const difficultySupport = checkDifficultySupport(
    requestedMathDifficulty,
    requestedTrapDifficulty,
    allowDifficultyFlexibility
  );
  const eligibleTemplateIds: TemplateId[] = difficultySupport.eligibleTemplates.map(
    (t) => t.templateId
  );
  const maxStructuralPerTemplate =
    partialConfig.maxStructuralPerTemplate ??
    (eligibleTemplateIds.length > 0
      ? rawTargetCount <= eligibleTemplateIds.length
        ? 1
        : Math.ceil(Math.max(1, rawTargetCount) / eligibleTemplateIds.length)
      : 1);
  const injectFaultsCount = Math.max(0, partialConfig.injectFaultsCount ?? 0);
  const faultAttemptNumbers = partialConfig.faultAttemptNumbers
    ? [...partialConfig.faultAttemptNumbers]
    : undefined;

  let configValid = true;
  let configError: string | null = null;
  if (
    !Number.isInteger(rawTargetCount) ||
    rawTargetCount < 1 ||
    rawTargetCount > MAX_ALLOWED_BATCH_SIZE
  ) {
    configValid = false;
    configError = `Quantidade solicitada inválida (${rawTargetCount}): informe um inteiro entre 1 e ${MAX_ALLOWED_BATCH_SIZE}.`;
  } else if (
    !Number.isInteger(rawMaxAttempts) ||
    rawMaxAttempts < 0 ||
    rawMaxAttempts > MAX_ALLOWED_ATTEMPTS
  ) {
    configValid = false;
    configError = `Limite de tentativas inválido (${rawMaxAttempts}): informe um inteiro entre 0 e ${MAX_ALLOWED_ATTEMPTS}.`;
  } else if (!Number.isInteger(requestedMathDifficulty) || requestedMathDifficulty < 1 || requestedMathDifficulty > 5) {
    configValid = false;
    configError = `Dificuldade matemática solicitada inválida (${requestedMathDifficulty}): use inteiro entre 1 e 5.`;
  } else if (!Number.isInteger(requestedTrapDifficulty) || requestedTrapDifficulty < 0 || requestedTrapDifficulty > 5) {
    configValid = false;
    configError = `Dificuldade de armadilha solicitada inválida (${requestedTrapDifficulty}): use inteiro entre 0 e 5.`;
  } else if (!difficultySupport.supported) {
    configValid = false;
    configError = difficultySupport.reason;
  } else if (rawTargetCount > eligibleTemplateIds.length * maxStructuralPerTemplate) {
    configValid = false;
    configError = `Capacidade estrutural insuficiente para Matemática ${requestedMathDifficulty}/5 e Armadilhas ${requestedTrapDifficulty}/5: ${eligibleTemplateIds.length} molde(s) compatível(is) × teto ${maxStructuralPerTemplate}/estrutura = máx. ${eligibleTemplateIds.length * maxStructuralPerTemplate} questões (solicitado: ${rawTargetCount}).`;
  }

  const targetCount = configValid ? rawTargetCount : Math.max(0, Math.trunc(rawTargetCount));
  const maxAttempts = configValid ? rawMaxAttempts : Math.max(0, Math.trunc(rawMaxAttempts));

  const rng = createSeededRng(seed);

  // Build deterministic shuffled queue strictly from templates eligible for the requested difficulty
  const shuffledTemplates: TemplateId[] = [...eligibleTemplateIds];
  for (let i = shuffledTemplates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledTemplates[i], shuffledTemplates[j]] = [shuffledTemplates[j], shuffledTemplates[i]];
  }

  // Explicit per-slot audit records (1..targetCount)
  const slotRecords: SlotAuditRecord[] = configValid
    ? Array.from({ length: targetCount }, (_, i) => ({
        slotIndex: i + 1,
        status: 'unfilled',
        requiredReplacement: false,
        replacementCompleted: false,
        initialRejectedCandidateId: null,
        rejectedCandidateIds: [],
        finalApprovedCandidateId: null,
        attempts: [],
      }))
    : [];

  const initialRejectedBySlot = new Map<number, QuestionAuditResult>();
  const approvedItems: QuestionAuditResult[] = [];
  const approvedCandidateIds = new Set<string>();
  const rejectedArchive: QuestionAuditResult[] = [];
  const replacements: ReplacementRecord[] = [];

  let currentSlotCursor = 0;
  let attempts = 0;
  let generatedCandidatesCount = 0;
  let attemptsWithoutValidCandidate = 0;
  let firstPassApprovedCount = 0;
  let finalEnteredAsReplacementCount = 0;
  let exactRepetitionsRejected = 0;
  let structuralRepetitionsRejected = 0;
  let faultsInjectedSoFar = 0;
  let revalidatedCount = 0;

  // Deterministic injection indices
  const faultTriggerAttempts = new Set<number>();
  if (faultAttemptNumbers && faultAttemptNumbers.length > 0) {
    faultAttemptNumbers.forEach((n) => {
      if (Number.isInteger(n) && n >= 1) faultTriggerAttempts.add(n);
    });
  } else if (injectFaultsCount > 0) {
    for (let f = 0; f < injectFaultsCount; f++) {
      faultTriggerAttempts.add(2 + f * 3);
    }
  }
  const effectiveFaultLimit =
    faultAttemptNumbers && faultAttemptNumbers.length > 0
      ? faultTriggerAttempts.size
      : injectFaultsCount;

  const isDone = (): boolean => {
    if (!configValid) return true;
    return currentSlotCursor >= targetCount || attempts >= maxAttempts;
  };

  const step = () => {
    if (isDone()) {
      return {
        attempts,
        maxAttempts,
        approvedCount: approvedItems.length,
        targetCount,
        rejectedCount: rejectedArchive.length,
        currentSlotIndex: Math.min(currentSlotCursor + 1, targetCount),
      };
    }

    attempts++;
    const slot = slotRecords[currentSlotCursor];
    const templateId = shuffledTemplates[(attempts - 1) % shuffledTemplates.length];
    const slotNum = String(slot.slotIndex).padStart(2, '0');
    const candId = slot.requiredReplacement
      ? `Q-ARI-${slotNum}-R${attempts}`
      : `Q-ARI-${slotNum}-A${attempts}`;

    let candidate: MathQuestion | null = null;
    let buildErrorMsg: string | null = null;
    try {
      candidate = buildQuestionFromTemplate({
        templateId,
        id: candId,
        seedUsed: seed,
        requestedMathDifficulty,
        requestedTrapDifficulty,
        rng,
      });

      if (faultTriggerAttempts.has(attempts) && faultsInjectedSoFar < effectiveFaultLimit) {
        const faultType = (faultsInjectedSoFar % 3) as 0 | 1 | 2;
        candidate = injectDefectiveFault(candidate, faultType);
        faultsInjectedSoFar++;
      }
    } catch (err) {
      buildErrorMsg = err instanceof Error ? err.message : String(err);
      candidate = null;
    }

    if (!candidate) {
      attemptsWithoutValidCandidate++;
      slot.attempts.push({
        attemptNumber: attempts,
        candidateId: null,
        templateId,
        outcome: 'no_candidate',
        revalidationStatus: 'sem_candidato',
        rejectionCategories: ['VIOLACAO_RESTRICAO'],
        rejectionReason: buildErrorMsg ?? 'Falha na construção do candidato.',
      });
      return {
        attempts,
        maxAttempts,
        approvedCount: approvedItems.length,
        targetCount,
        rejectedCount: rejectedArchive.length,
        currentSlotIndex: slot.slotIndex,
      };
    }

    generatedCandidatesCount++;

    const audit = validateSingleQuestion(candidate, {
      strictDifficultyMatch: !allowDifficultyFlexibility,
      strictTrapProof: true,
    });
    audit.slotIndex = slot.slotIndex;
    audit.attemptNumber = attempts;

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
        detail: `${divCheck.reason} [${divCheck.comparisonRule}]`,
        automated: true,
      });
    } else {
      audit.validationSteps.push({
        stage: 'G_DIVERSITY',
        label: 'Diversidade e anti-repetição no lote',
        status: divCheck.level === 'near' ? 'warning' : 'passed',
        detail: `${divCheck.reason} [${divCheck.comparisonRule}]`,
        automated: true,
      });
    }

    if (audit.approved && !approvedCandidateIds.has(audit.question.id)) {
      approvedCandidateIds.add(audit.question.id);

      if (slot.requiredReplacement) {
        const initialRejected = initialRejectedBySlot.get(slot.slotIndex)!;
        audit.replacedFromId = initialRejected.question.id;
        revalidatedCount++;
        finalEnteredAsReplacementCount++;
        slot.status = 'filled_after_replacement';
        slot.replacementCompleted = true;
        slot.finalApprovedCandidateId = audit.question.id;
        slot.attempts.push({
          attemptNumber: attempts,
          candidateId: audit.question.id,
          templateId: audit.question.templateId,
          outcome: 'approved',
          revalidationStatus: 'revalidada_como_substituta',
          rejectionCategories: [],
          rejectionReason: null,
          comparisonRuleApplied: divCheck.comparisonRule,
        });

        const categories = Array.from(new Set(initialRejected.issues.map((i) => i.category)));
        replacements.push({
          slotIndex: slot.slotIndex,
          rejectedId: initialRejected.question.id,
          rejectedAttemptNumber: initialRejected.attemptNumber ?? 0,
          rejectedTemplateId: initialRejected.question.templateId,
          rejectedScore: initialRejected.rubric.total,
          intermediateRejectedIds: slot.rejectedCandidateIds.slice(1),
          categories,
          criticalErrors: initialRejected.issues
            .filter((i) => i.severity === 'critical')
            .map((i) => `[${i.category}] ${i.code}: ${i.message}`),
          replacedById: audit.question.id,
          replacedByAttemptNumber: attempts,
          replacedByTemplateId: audit.question.templateId,
          revalidationPassed: true,
          reason: initialRejected.justification,
        });
      } else {
        firstPassApprovedCount++;
        slot.status = 'filled_initial';
        slot.finalApprovedCandidateId = audit.question.id;
        slot.attempts.push({
          attemptNumber: attempts,
          candidateId: audit.question.id,
          templateId: audit.question.templateId,
          outcome: 'approved',
          revalidationStatus: 'primeira_avaliacao',
          rejectionCategories: [],
          rejectionReason: null,
          comparisonRuleApplied: divCheck.comparisonRule,
        });
      }

      approvedItems.push(audit);
      currentSlotCursor++;
    } else {
      rejectedArchive.push(audit);
      if (!slot.requiredReplacement) {
        slot.requiredReplacement = true;
        slot.initialRejectedCandidateId = audit.question.id;
        initialRejectedBySlot.set(slot.slotIndex, audit);
      }
      slot.rejectedCandidateIds.push(audit.question.id);
      slot.attempts.push({
        attemptNumber: attempts,
        candidateId: audit.question.id,
        templateId: audit.question.templateId,
        outcome: 'rejected',
        revalidationStatus: 'reprovada',
        rejectionCategories: Array.from(new Set(audit.issues.map((i) => i.category))),
        rejectionReason: audit.justification,
        comparisonRuleApplied: divCheck.comparisonRule,
      });
    }

    return {
      attempts,
      maxAttempts,
      approvedCount: approvedItems.length,
      targetCount,
      rejectedCount: rejectedArchive.length,
      currentSlotIndex: Math.min(currentSlotCursor + 1, targetCount),
    };
  };

  const finalize = (): BatchAuditReport => {
    const approvedCount = approvedItems.length;
    const rejectedCount = rejectedArchive.length;
    const rejectedSlotsCount = slotRecords.filter((sl) => sl.requiredReplacement).length;
    const replacedCount = replacements.length;
    const unfilledSlotsCount = configValid ? Math.max(0, targetCount - approvedCount) : 0;
    const maxAttemptsReached = configValid && approvedCount < targetCount && attempts >= maxAttempts;

    const attemptApprovalRatePct = roundPct(approvedCount, attempts);
    const attemptRejectionRatePct = roundPct(rejectedCount, attempts);
    const batchFillRatePct = configValid ? roundPct(approvedCount, targetCount) : null;
    const replacementRatePct = roundPct(replacedCount, rejectedSlotsCount);

    const scores = approvedItems.map((it) => it.rubric.total);
    const averageScore =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : null;
    const minScore = scores.length > 0 ? Math.min(...scores) : null;

    const similarity = analyzeBatchSimilarity(
      approvedItems.map((it) => it.question),
      exactRepetitionsRejected,
      structuralRepetitionsRejected
    );

    const batchApproved =
      configValid &&
      approvedCount === targetCount &&
      unfilledSlotsCount === 0 &&
      minScore !== null &&
      minScore >= 90 &&
      !maxAttemptsReached &&
      approvedItems.every((it) => it.approved);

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

    const templateMap = new Map<
      TemplateId,
      { templateId: TemplateId; familyCode: FamilyCode; questionCount: number }
    >();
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
      const prevTpl = templateMap.get(q.templateId);
      if (prevTpl) {
        prevTpl.questionCount++;
      } else {
        templateMap.set(q.templateId, {
          templateId: q.templateId,
          familyCode: q.familyCode,
          questionCount: 1,
        });
      }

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
    if (!configValid && configError) {
      generatorProblemsFound.push(`Configuração inválida: ${configError}`);
    }
    if (rejectedArchive.length > 0) {
      for (const rej of rejectedArchive.slice(0, 12)) {
        const crits = rej.issues
          .filter((i) => i.severity === 'critical')
          .map((i) => `[${i.category}] ${i.code}: ${i.message}`);
        generatorProblemsFound.push(
          `[Vaga ${String(rej.slotIndex ?? 0).padStart(2, '0')} · Tent. ${rej.attemptNumber ?? 0} · ${rej.question.id}] Reprovada (${rej.rubric.total}/100) — ${crits.join(' ; ')}`
        );
      }
      if (rejectedArchive.length > 12) {
        generatorProblemsFound.push(
          `... e mais ${rejectedArchive.length - 12} candidata(s) reprovada(s) registradas integralmente no arquivo.`
        );
      }
    }
    if (maxAttemptsReached) {
      generatorProblemsFound.push(
        `Limite máximo de tentativas (${maxAttempts}) atingido com ${approvedCount}/${targetCount} vagas preenchidas e ${unfilledSlotsCount} vaga(s) não preenchida(s).`
      );
    }
    if (generatorProblemsFound.length === 0) {
      generatorProblemsFound.push(
        'Nenhuma candidata foi reprovada neste lote específico. Observação: 0 substituições indica ausência de falhas detectadas nesta seed — não comprova o mecanismo de substituição (use "Simular 3 falhas" ou os testes T17/T19–T21).'
      );
    }

    const scalabilityStatus = !batchApproved
      ? 'LOTE_PARCIAL_OU_REPROVADO'
      : targetCount >= 50
        ? 'LOTE_ESTRESSE_CONCLUIDO'
        : 'LOTE_APROVADO_ESCALABILIDADE_NAO_DEMONSTRADA';

    const verdictText = !configValid
      ? `Lote NÃO aprovado por erro de configuração: ${configError}`
      : !batchApproved
        ? `Lote NÃO aprovado: ${approvedCount} de ${targetCount} vagas preenchidas (${unfilledSlotsCount} vaga(s) em aberto) em ${attempts} tentativa(s) (limite ${maxAttempts}).`
        : targetCount >= 50
          ? `Lote de estresse de ${targetCount} questões concluído com ${approvedCount}/${targetCount} vagas preenchidas em ${attempts} tentativas (taxa por tentativa: ${attemptApprovalRatePct ?? 'N/A'}%; ${similarity.distinctStructuresCount} estruturas distintas, ${similarity.structuralRepetitionsInBatch} repetições estruturais ≤ ${maxStructuralPerTemplate}/estrutura e 0 repetições exatas).`
          : `Lote atual aprovado (${approvedCount}/${targetCount} vagas preenchidas, taxa por tentativa ${attemptApprovalRatePct ?? 'N/A'}%, nota mínima ${minScore}/100 e zero erros críticos); escalabilidade para lotes maiores ainda não demonstrada apenas por este lote.`;

    const durationMs = Number((nowMs() - startTime).toFixed(2));

    const draftReport: BatchAuditReport = {
      reportVersion: '2.1.0',
      seed,
      stressMode: injectFaultsCount > 0 || (faultAttemptNumbers?.length ?? 0) > 0 || targetCount >= 50,
      generatedAtIso: new Date().toISOString(),
      durationMs,
      configValid,
      configError,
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
        ...(faultAttemptNumbers ? { faultAttemptNumbers } : {}),
        allowDifficultyFlexibility,
        eligibleTemplateCount: eligibleTemplateIds.length,
      },
      items: approvedItems,
      rejectedArchive,
      slotRecords,
      replacements,
      similarity,
      summary: {
        requestedCount: targetCount,
        totalAttempts: attempts,
        generatedCandidatesCount,
        attemptsWithoutValidCandidate,
        maxAttemptsReached,
        totalEvaluated: generatedCandidatesCount,
        firstPassApprovedCount,
        approvedCount,
        finalEnteredAsReplacementCount,
        rejectedCount,
        rejectedByExactRepetitionCount: exactRepetitionsRejected,
        rejectedByStructuralRepetitionCount: structuralRepetitionsRejected,
        rejectedSlotsCount,
        replacedCount,
        revalidatedCount,
        unfilledSlotsCount,
        attemptApprovalRatePct,
        attemptRejectionRatePct,
        batchFillRatePct,
        replacementRatePct,
        approvalRatePct: attemptApprovalRatePct,
        averageScore,
        minScore,
        batchApproved,
      },
      invariantChecks: [],
      failureCountsByCategory,
      templateDistribution: Array.from(templateMap.values()).sort((a, b) =>
        a.templateId.localeCompare(b.templateId)
      ),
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
          'Cálculo matemático independente via frações racionais exatas (BigInt) e parser AST recursivo (sem eval() nem SymPy externo).',
          'Verificação determinística de integridade entre enunciado (números, sinais, expressões, operações e unidades), spec, parameters, mathRepresentation e conclusão do stepByStep.',
          'Validação matemática executável de TODOS os distratores (não apenas da armadilha principal): execução do modelo de erro a partir do spec, avaliação determinística de simulatedErrorRoute, checagem de equivalência canônica e coerência semântica do diagnóstico.',
          'Reprodução independente da rota de erro de cada armadilha e confirmação de presença nos distratores sem ambiguidade.',
          'Rastreamento por vaga (slotRecords) com invariantes verificadas automaticamente para tentativas, rejeições e substituições.',
          'Bloqueio explícito de combinações de dificuldade matemática/armadilha sem cobertura no catálogo (sem substituição silenciosa de níveis).',
          'Detecção de repetição exata, estrutural (assinatura e esqueleto matemático normalizado) e similaridade próxima.',
        ],
        heuristicEstimates: [
          'Classificação de dificuldade matemática (1–5) estimada por rubrica estrutural de 7 fatores (0–20 pontos), sensível à complexidade da instância.',
          'Sutileza da armadilha (0–5) estimada por 5 critérios verificáveis (reprodutibilidade, distrator, etapa conceitual, suporte por rotas, multicamada).',
          'Nota complementar (0–100) indica ausência de falhas detectadas pelas regras atuais, não perfeição pedagógica.',
        ],
        pendingHumanReview: [
          'Revisão editorial de fluidez linguística, estilo e adequação pedagógica da narrativa.',
          'Calibração psicométrica empírica (TRI/aplicação com estudantes reais) para dificuldade observada.',
        ],
      },
      conclusion: {
        scalabilityStatus,
        readyForLargerBatches: targetCount >= 50 && batchApproved && injectFaultsCount === 0,
        verdictText,
        caveats: [
          `Catálogo atual possui ${ALL_ARITHMETIC_TEMPLATES.length} moldes estruturais distintos de Aritmética; lotes acima de ${ALL_ARITHMETIC_TEMPLATES.length} questões usam reutilização controlada de estruturas com parâmetros diferentes (teto: ${maxStructuralPerTemplate}/estrutura).`,
          'A verificação matemática usa motor racional exato próprio em TypeScript (BigInt), sem eval() nem CAS externo.',
          'Estimativas de dificuldade e sutileza são heurísticas estruturais e não comprovam dificuldade empírica com estudantes.',
        ],
      },
    };

    draftReport.invariantChecks = validateBatchMetricInvariants(draftReport);
    return draftReport;
  };

  return {
    totalStepsUpperBound: maxAttempts,
    configValid,
    isDone,
    step,
    finalize,
  };
}

/**
 * Controlled batch generation & validation flow (synchronous entry point).
 */
export function runControlledBatch(partialConfig: Partial<BatchConfig> = {}): BatchAuditReport {
  const stepper = createControlledBatchStepper(partialConfig);
  while (!stepper.isDone()) {
    stepper.step();
  }
  return stepper.finalize();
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
    maxStructuralPerTemplate: 3,
    injectFaultsCount: 0,
    allowDifficultyFlexibility: true,
  });
}

/**
 * Produces a deterministic snapshot excluding timing/ISO timestamps for strict equality verification.
 */
export function buildDeterministicReportFingerprint(report: BatchAuditReport): string {
  const normalized = {
    reportVersion: report.reportVersion,
    seed: report.seed,
    configValid: report.configValid,
    configError: report.configError,
    config: report.config,
    summary: report.summary,
    failureCountsByCategory: report.failureCountsByCategory,
    slotRecords: report.slotRecords,
    replacements: report.replacements,
    items: report.items.map((it) => ({
      id: it.question.id,
      slotIndex: it.slotIndex,
      attemptNumber: it.attemptNumber,
      templateId: it.question.templateId,
      statement: it.question.statement,
      correctAnswer: it.question.correctAnswer,
      score: it.rubric.total,
      replacedFromId: it.replacedFromId ?? null,
    })),
    rejectedArchive: report.rejectedArchive.map((r) => ({
      id: r.question.id,
      slotIndex: r.slotIndex,
      attemptNumber: r.attemptNumber,
      codes: r.issues.map((i) => i.code),
    })),
  };
  return JSON.stringify(normalized);
}

/**
 * Executes 10 independent 10-question batches across distinct seeds,
 * measuring cross-seed exact duplicates, coverage, approval/fill/replacement rates, and determinism.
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
  let totalUnfilledSlots = 0;
  let totalAttempts = 0;
  let totalRejected = 0;
  let totalRejectedSlots = 0;
  let totalReplaced = 0;
  let crossSeedExactDuplicates = 0;

  let firstBatchFingerprint = '';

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
      firstBatchFingerprint = buildDeterministicReportFingerprint(batch);
    }

    totalQuestionsApproved += batch.summary.approvedCount;
    totalQuestionsRequested += batch.summary.requestedCount;
    totalUnfilledSlots += batch.summary.unfilledSlotsCount;
    totalAttempts += batch.summary.totalAttempts;
    totalRejected += batch.summary.rejectedCount;
    totalRejectedSlots += batch.summary.rejectedSlotsCount;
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
      unfilledSlotsCount: batch.summary.unfilledSlotsCount,
      rejectedCount: batch.summary.rejectedCount,
      rejectedSlotsCount: batch.summary.rejectedSlotsCount,
      replacedCount: batch.summary.replacedCount,
      attempts: batch.summary.totalAttempts,
      attemptApprovalRatePct: batch.summary.attemptApprovalRatePct,
      batchFillRatePct: batch.summary.batchFillRatePct,
      approvalRatePct: batch.summary.attemptApprovalRatePct,
      subtopicsCovered: batch.subtopicDistribution.length,
      batchApproved: batch.summary.batchApproved,
      rejectionSummary: activeRejCats.length > 0 ? activeRejCats.join(', ') : 'Nenhuma rejeição',
    });
  }

  // Deterministic reproducibility check on first seed (full report fingerprint excluding duration/timestamp)
  const replay =
    seeds.length > 0
      ? runControlledBatch({
          targetCount: 10,
          seed: seeds[0],
          requestedMathDifficulty: 3,
          requestedTrapDifficulty: 4,
          maxStructuralPerTemplate: 1,
          injectFaultsCount: 0,
        })
      : null;
  const replayFingerprint = replay ? buildDeterministicReportFingerprint(replay) : '';

  return {
    seedsTested: seeds,
    batchSize: 10,
    totalQuestionsApproved,
    totalQuestionsRequested,
    totalUnfilledSlots,
    totalAttempts,
    totalRejected,
    totalRejectedSlots,
    totalReplaced,
    aggregateAttemptApprovalRatePct: roundPct(totalQuestionsApproved, totalAttempts),
    aggregateBatchFillRatePct: roundPct(totalQuestionsApproved, totalQuestionsRequested),
    crossSeedExactDuplicates,
    crossSeedDistinctConcepts: distinctConcepts.size,
    crossSeedDistinctTraps: distinctTraps.size,
    deterministicReproducibilityPassed: seeds.length === 0 || firstBatchFingerprint === replayFingerprint,
    durationMs: Number((nowMs() - start).toFixed(2)),
    rows,
  };
}
