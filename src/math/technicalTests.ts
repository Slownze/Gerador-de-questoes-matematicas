import {
  BatchCancelledError,
  BatchProgressEvent,
  runControlledBatchAsync,
} from './asyncRunner';
import { MATH_DIFFICULTY_RUBRIC_SPEC, evaluateMathDifficultyRubric } from './difficulty';
import { evaluateErrorRouteExpression } from './distractorValidator';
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
import { ALL_ARITHMETIC_TEMPLATES, buildQuestionFromTemplate } from './generator';
import { getSignedTempSpace, getTemplateParameterSpaceStats } from './parameterSpaces';
import {
  checkDifficultySupport,
  getArithmeticCoverageMatrix,
  getTemplateDescriptor,
} from './registry';
import {
  buildAuditMarkdownReport,
  exportBatchToJson,
  importAndValidateBatchJson,
} from './reportMarkdown';
import {
  buildExactInstanceKey,
  buildProblemStructureDescriptor,
  buildStructuralExpressionSkeleton,
  checkCandidateAgainstPool,
} from './similarity';
import { validateConceptualTrap } from './trapValidator';
import { MathQuestion, TechnicalTestResult } from './types';
import {
  buildDeterministicReportFingerprint,
  detectBatchDuplicates,
  detectStatementAmbiguity,
  independentSolve,
  runControlledBatch,
  runMultiSeedStabilitySuite,
  runStress50Batch,
  validateBatchMetricInvariants,
  validateSingleQuestion,
} from './validator';

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Unit and mathematical property tests (U01–U08).
 * Verifies exact BigInt arithmetic, domain boundaries, and algebraic invariants.
 */
export function runUnitAndPropertyTests(): TechnicalTestResult[] {
  const results: TechnicalTestResult[] = [];

  // U01 — Inteiros positivos/negativos e precedência
  {
    const a = evaluateExactExpression('-4^2 + (-4)^2 - 3*(-2) + (-1)^3'); // -16 + 16 + 6 - 1 = 5
    const b = evaluateExactExpression('2 * (3 - 8) - (-5)^2 / 5'); // -10 - 5 = -15
    const passed = a.toFractionString() === '5' && b.toFractionString() === '−15';
    results.push({
      id: 'U01',
      suite: 'unit',
      title: 'Inteiros, sinais e precedência',
      objective: 'Confirmar avaliação exata de sinais unários, parênteses, potências e multiplicação.',
      executedInput: '−4² + (−4)² − 3·(−2) + (−1)³  e  2·(3 − 8) − (−5)² ÷ 5',
      observedOutput: `Expr A = ${a.toFractionString()} (esp. 5) | Expr B = ${b.toFractionString()} (esp. −15)`,
      passed,
      verificationNote: 'Executado no parser AST recursivo sem eval() ou ponto flutuante.',
    });
  }

  // U02 — Propriedade comutativa e associativa na adição de frações
  {
    const rng = createSeededRng(7001);
    let trials = 0;
    let ok = true;
    for (let i = 0; i < 30; i++) {
      const a = new Rational(randInt(rng, -20, 20), randInt(rng, 1, 15));
      const b = new Rational(randInt(rng, -20, 20), randInt(rng, 1, 15));
      const c = new Rational(randInt(rng, -20, 20), randInt(rng, 1, 15));
      const comm = a.add(b).equals(b.add(a));
      const assoc = a.add(b).add(c).equals(a.add(b.add(c)));
      trials++;
      if (!comm || !assoc) ok = false;
    }
    results.push({
      id: 'U02',
      suite: 'property',
      title: 'Comutatividade e associatividade de frações',
      objective: 'Verificar a+b = b+a e (a+b)+c = a+(b+c) em 30 triplas racionais aleatórias.',
      executedInput: '30 triplas racionais geradas com seed 7001',
      observedOutput: `${trials}/${trials} triplas preservaram comutatividade e associatividade exatas.`,
      passed: ok,
      verificationNote: 'Teste baseado em propriedade sobre Rational com BigInt.',
    });
  }

  // U03 — Invariância da simplificação e equivalência multiplicativa
  {
    const rng = createSeededRng(7002);
    let ok = true;
    for (let i = 0; i < 30; i++) {
      const num = randInt(rng, -35, 35);
      const den = randInt(rng, 1, 20);
      const k = randInt(rng, 2, 17);
      const base = new Rational(num, den);
      const scaled = new Rational(num * k, den * k);
      const invMul =
        base.isZero() || base.mul(new Rational(den, num)).equals(new Rational(1, 1));
      if (!base.equals(scaled) || scaled.den <= 0n || !invMul) {
        ok = false;
      }
    }
    results.push({
      id: 'U03',
      suite: 'property',
      title: 'Invariância de frações e inverso multiplicativo',
      objective: 'Confirmar que (k·a)/(k·b) = a/b com denominador positivo e (a/b)·(b/a) = 1.',
      executedInput: '30 frações escalonadas por fator k ∈ [2, 17] (seed 7002)',
      observedOutput: ok
        ? '30/30 casos mantiveram forma canônica irredutível e inverso exato.'
        : 'Falha de invariância detectada.',
      passed: ok,
      verificationNote: 'Propriedade essencial para detecção de distratores equivalentes.',
    });
  }

  // U04 — Raiz inteira exata (exactIntSqrt)
  {
    const sq25 = exactIntSqrt(25n);
    const sq625 = exactIntSqrt(625n);
    const sqBig = exactIntSqrt(1_000_000_000_000n);
    const nonSq = exactIntSqrt(26n);
    let negCaught = false;
    try {
      exactIntSqrt(-9n);
    } catch (e) {
      if (e instanceof MathDomainError) negCaught = true;
    }
    const passed =
      sq25 === 5n && sq625 === 25n && sqBig === 1_000_000n && nonSq === null && negCaught;
    results.push({
      id: 'U04',
      suite: 'unit',
      title: 'Raiz quadrada inteira exata (BigInt)',
      objective: 'Validar quadrados perfeitos, retorno null em não-quadrados e bloqueio de negativos.',
      executedInput:
        'exactIntSqrt(25n), exactIntSqrt(625n), exactIntSqrt(10¹²), exactIntSqrt(26n), exactIntSqrt(−9n)',
      observedOutput: `√25=${sq25}, √625=${sq625}, √10¹²=${sqBig}, √26=${String(nonSq)}, √(−9)=${negCaught ? 'MathDomainError' : 'sem erro'}`,
      passed,
      verificationNote: 'Método de Newton inteiro em BigInt sem conversão para Math.sqrt().',
    });
  }

  // U05 — Propriedades de MDC, MMC e módulo euclidiano
  {
    const rng = createSeededRng(7003);
    let ok = true;
    for (let i = 0; i < 25; i++) {
      const a = randInt(rng, 1, 120);
      const b = randInt(rng, 1, 120);
      const g = gcd(a, b);
      const l = lcm(a, b);
      if (g * l !== a * b || lcm(a, a) !== a || gcd(a, a) !== a) ok = false;
      const m = randInt(rng, 2, 25);
      const n = randInt(rng, -200, 200);
      const r = euclideanMod(n, m);
      if (r < 0 || r >= m || (n - r) % m !== 0) ok = false;
    }
    results.push({
      id: 'U05',
      suite: 'property',
      title: 'Identidade MDC·MMC = a·b e resto euclidiano',
      objective: 'Verificar MDC(a,b)·MMC(a,b)=a·b e 0 ≤ mod(n,m) < m inclusive para n < 0.',
      executedInput: '25 pares positivos (a,b) e 25 inteiros negativos/positivos n mod m',
      observedOutput: ok
        ? '25/25 pares satisfizeram MDC·MMC = a·b e resto euclidiano não negativo.'
        : 'Violação de propriedade em MDC/MMC/mod.',
      passed: ok,
      verificationNote: 'Impede erro clássico do operador % negativo do JavaScript em aritmética modular.',
    });
  }

  // U06 — Porcentagens sucessivas e arredondamento half-up exato
  {
    const r = new Rational(1, 10).add(new Rational(2, 10));
    const halfUp = new Rational(1005, 1000).toDecimalPT(2, true);
    const pct = new Rational(100).mul(new Rational(80, 100)).mul(new Rational(125, 100));
    const passed = r.equals(new Rational(3, 10)) && halfUp === '1,01' && pct.equals(new Rational(100));
    results.push({
      id: 'U06',
      suite: 'unit',
      title: 'Decimais exatos, half-up e porcentagens inversas',
      objective: 'Confirmar ausência de drift IEEE-754 (0,1+0,2=0,3), half-up exato e recuperação −20%/+25%.',
      executedInput: '1/10 + 2/10 ; half-up(1,005; 2 casas) ; 100 × 0,80 × 1,25',
      observedOutput: `1/10+2/10 = ${r.toFractionString()} | half-up(1,005) = ${halfUp} | 100·0,8·1,25 = ${pct.toFractionString()}`,
      passed,
      verificationNote: 'Arredondamento implementado diretamente sobre quociente e resto em BigInt.',
    });
  }

  // U07 — Média ponderada, remoção e valor absoluto
  {
    const wm = independentSolve({
      kind: 'weighted_mean',
      n1: 12,
      mean1Num: 65,
      mean1Den: 10,
      n2: 18,
      mean2Num: 80,
      mean2Den: 10,
    });
    const mr = independentSolve({
      kind: 'mean_removal',
      countInitial: 6,
      meanInitial: 15,
      removedValue: 25,
    });
    const absExpr = evaluateExactExpression('|-8| - |3 - 9| + |-2|');
    const passed =
      wm.formattedAnswer === '7,4' &&
      mr.formattedAnswer === '13' &&
      absExpr.toFractionString() === '4';
    results.push({
      id: 'U07',
      suite: 'unit',
      title: 'Média ponderada, remoção de elemento e módulo',
      objective: 'Validar cálculo independente de médias com tamanhos distintos e valor absoluto.',
      executedInput: 'weighted_mean(12×6,5; 18×8,0) ; mean_removal(6, μ=15, rem=25) ; |−8|−|3−9|+|−2|',
      observedOutput: `Ponderada = ${wm.formattedAnswer} | Remoção = ${mr.formattedAnswer} | Módulo = ${absExpr.toFractionString()}`,
      passed,
      verificationNote: 'Todos resolvidos via Rational exato sem arredondamento intermediário.',
    });
  }

  // U08 — Invariância de domínio (divisão por zero e potência negativa de zero)
  {
    let errZeroDen = false;
    let errZeroDiv = false;
    let errZeroNegPow = false;
    try {
      new Rational(5, 0);
    } catch (e) {
      if (e instanceof MathDomainError && e.code === 'DIVISAO_POR_ZERO') errZeroDen = true;
    }
    try {
      new Rational(3, 4).div(new Rational(0, 1));
    } catch (e) {
      if (e instanceof MathDomainError && e.code === 'DIVISAO_POR_ZERO') errZeroDiv = true;
    }
    try {
      new Rational(0, 1).pow(-2);
    } catch (e) {
      if (e instanceof MathDomainError && e.code === 'DIVISAO_POR_ZERO') errZeroNegPow = true;
    }
    const passed = errZeroDen && errZeroDiv && errZeroNegPow;
    results.push({
      id: 'U08',
      suite: 'unit',
      title: 'Bloqueio de domínio inválido (zero no denominador)',
      objective: 'Garantir que Rational(5,0), (3/4)÷0 e 0^(−2) lancem MathDomainError explícito.',
      executedInput: 'new Rational(5,0) ; (3/4).div(0) ; Rational(0).pow(-2)',
      observedOutput: `Den=0: ${errZeroDen ? 'bloqueado' : 'falhou'} | Div=0: ${errZeroDiv ? 'bloqueado' : 'falhou'} | 0^(−2): ${errZeroNegPow ? 'bloqueado' : 'falhou'}`,
      passed,
      verificationNote: 'Impede propagação silenciosa de Infinity ou NaN.',
    });
  }

  return results;
}

/**
 * Technical QA & Regression Test Suite (T01–T18).
 * Every test invokes the real math engine, generator, similarity detector, or batch validator.
 */
export function runTechnicalTestSuite(): TechnicalTestResult[] {
  const results: TechnicalTestResult[] = [];

  // T01 — Divisão por zero
  {
    let caughtCode = 'NONE';
    let caughtMsg = '';
    try {
      independentSolve({
        kind: 'compound_frac_div',
        aNum: 5,
        aDen: 6,
        bNum: 1,
        bDen: 4,
        cNum: 1,
        cDen: 2,
        dNum: 2,
        dDen: 4,
      });
    } catch (e) {
      if (e instanceof MathDomainError) {
        caughtCode = e.code;
        caughtMsg = e.message;
      }
    }
    const passed = caughtCode === 'DIVISAO_POR_ZERO';
    results.push({
      id: 'T01',
      suite: 'technical',
      title: 'Divisão por zero',
      objective: 'Impedir ou rejeitar instância cujos parâmetros geram denominador igual a zero.',
      executedInput: 'compound_frac_div: (5/6 − 1/4) ÷ (1/2 − 2/4) [divisor resultante = 0]',
      observedOutput: `Exceção capturada: ${caughtCode} — "${caughtMsg}"`,
      passed,
      verificationNote: 'Executado diretamente contra independentSolve() e Rational.div().',
    });
  }

  // T02 — Frações
  {
    const r1 = new Rational(5, 6).sub(new Rational(1, 4));
    const r2 = evaluateExactExpression('(2/3) / (4/5) + 1/6');
    const r3 = new Rational(18, 24);
    const passed =
      r1.toFractionString() === '7/12' &&
      r2.toFractionString() === '1' &&
      r3.toFractionString() === '3/4' &&
      r3.num === 3n &&
      r3.den === 4n;
    results.push({
      id: 'T02',
      suite: 'technical',
      title: 'Frações e simplificação',
      objective: 'Operar frações de denominadores distintos e confirmar redução à forma irredutível.',
      executedInput: '5/6 − 1/4 ; (2/3) ÷ (4/5) + 1/6 ; simplificação de 18/24',
      observedOutput: `5/6 − 1/4 = ${r1.toFractionString()} | (2/3)÷(4/5)+1/6 = ${r2.toFractionString()} | 18/24 → ${r3.toFractionString()}`,
      passed,
      verificationNote: 'Aritmética exata com BigInt garante MDC(|num|, den) = 1.',
    });
  }

  // T03 — Números negativos
  {
    const e1 = evaluateExactExpression('-3^2 + (-3)^2 - 2(-4)');
    const e2 = evaluateExactExpression('-2^4 - (-2)^3 + (-3)^2 / (-3) - (-1)^5');
    const passed = e1.toFractionString() === '8' && e2.toFractionString() === '−10';
    results.push({
      id: 'T03',
      suite: 'technical',
      title: 'Números negativos e precedência',
      objective: 'Verificar precedência correta entre sinal unário, parênteses, potências e divisão.',
      executedInput: '−3² + (−3)² − 2(−4)  e  −2⁴ − (−2)³ + (−3)² ÷ (−3) − (−1)⁵',
      observedOutput: `Expr 1 = ${e1.toFractionString()} (esp. 8) | Expr 2 = ${e2.toFractionString()} (esp. −10)`,
      passed,
      verificationNote: 'Avaliado pelo parser AST recursivo onde exponenciação precede sinal unário.',
    });
  }

  // T04 — Porcentagens
  {
    const p1 = new Rational(200).mul(new Rational(85, 100)).mul(new Rational(115, 100));
    const p2 = independentSolve({ kind: 'pct_chain', pct1: 25, pct2: 20, pct3: 25 });
    const passed = p1.toBRL() === 'R$ 195,50' && p2.formattedAnswer === 'Redução de 25%';
    results.push({
      id: 'T04',
      suite: 'technical',
      title: 'Porcentagens sucessivas',
      objective: 'Distinguir percentuais aplicados sobre bases diferentes em variações encadeadas.',
      executedInput: 'R$ 200 (−15%, depois +15%) e cadeia (+25%, −20%, −25%)',
      observedOutput: `Caso 1 = ${p1.toBRL()} (≠ R$ 200,00) | Cadeia = ${p2.formattedAnswer} (≠ −20%)`,
      passed,
      verificationNote: 'Fatores multiplicativos racionais exatos impedem colapso aditivo de taxas.',
    });
  }

  // T05 — Decimais e arredondamento
  {
    const declared = independentSolve({
      kind: 'decimal_unit_rounding',
      baseQty: 3,
      basePriceNum: 20,
      basePriceDen: 1,
      targetQty: 7,
      decimalPlaces: 2,
      roundingDeclared: true,
    });
    const undeclared = independentSolve({
      kind: 'decimal_unit_rounding',
      baseQty: 3,
      basePriceNum: 20,
      basePriceDen: 1,
      targetQty: 7,
      decimalPlaces: 2,
      roundingDeclared: false,
    });
    const rejectedUndeclared = undeclared.parameterIssues.some(
      (i) => i.code === 'ARREDONDAMENTO_NAO_DECLARADO'
    );
    const passed = declared.formattedAnswer === 'R$ 46,67' && rejectedUndeclared;
    results.push({
      id: 'T05',
      suite: 'technical',
      title: 'Decimais e arredondamento',
      objective: 'Aplicar arredondamento declarado exatamente e rejeitar dízima sem regra declarada.',
      executedInput: '140/3 com 2 casas declaradas vs. 140/3 com roundingDeclared = false',
      observedOutput: `Declarado = ${declared.formattedAnswer} | Sem regra = rejeitado (${undeclared.parameterIssues[0]?.code ?? 'NENHUM'})`,
      passed,
      verificationNote: 'Arredondamento half-up executado via BigInt sem erro IEEE-754.',
    });
  }

  // T06 — MMC de números iguais
  {
    const m1 = lcm(18, 18);
    const m2 = lcm(1, 1);
    const m3 = lcm(25, 25);
    const passed = m1 === 18 && m2 === 1 && m3 === 25;
    results.push({
      id: 'T06',
      suite: 'technical',
      title: 'MMC de números iguais',
      objective: 'Confirmar que o MMC de dois inteiros positivos idênticos retorna o próprio número.',
      executedInput: 'lcm(18, 18) ; lcm(1, 1) ; lcm(25, 25)',
      observedOutput: `MMC(18,18) = ${m1} | MMC(1,1) = ${m2} | MMC(25,25) = ${m3}`,
      passed,
      verificationNote: 'Propriedade de idempotência do MMC validada diretamente na função lcm().',
    });
  }

  // T07 — Ambiguidade
  {
    const badStmt =
      'Calcule o dobro de um número somado com 5 dividido por 2 aproximadamente para alguns valores.';
    const ambIssues = detectStatementAmbiguity(badStmt, 'Pense no dobro.', '10');
    const codes = ambIssues.map((i) => i.code);
    const passed = ambIssues.some(
      (i) => i.code === 'AMBIGUIDADE_ENUNCIADO' && i.severity === 'critical'
    );
    results.push({
      id: 'T07',
      suite: 'technical',
      title: 'Detecção de ambiguidade',
      objective: 'Sinalizar e rejeitar enunciado com múltiplas interpretações razoáveis ou termos vagos.',
      executedInput: `"${badStmt}"`,
      observedOutput: `Rejeitado com ${ambIssues.length} alertas críticos (${Array.from(new Set(codes)).join(', ')})`,
      passed,
      verificationNote: 'Executado via detectStatementAmbiguity() sobre padrão sintático ambíguo real.',
    });
  }

  // T08 — Duplicação estrutural
  {
    const rng = createSeededRng(42);
    const qA = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-DUP-01',
      seedUsed: 42,
      rng,
    });
    let qB = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-DUP-02',
      seedUsed: 42,
      rng,
    });
    for (let i = 0; i < 10 && buildExactInstanceKey(qB) === buildExactInstanceKey(qA); i++) {
      qB = buildQuestionFromTemplate({
        templateId: 'TPL_PCT_CHAIN',
        id: 'Q-DUP-02',
        seedUsed: 42,
        rng,
      });
    }
    const dupIssues = detectBatchDuplicates([qA, qB]);
    const passed = dupIssues.some((i) => i.code === 'DUPLICACAO_ESTRUTURAL');
    results.push({
      id: 'T08',
      suite: 'technical',
      title: 'Detecção de duplicação estrutural',
      objective: 'Identificar quando duas questões repetem a mesma estrutura trocando apenas números.',
      executedInput: 'Lote com Q-DUP-01 e Q-DUP-02 (ambas TPL_PCT_CHAIN com parâmetros distintos)',
      observedOutput: dupIssues[0]?.message ?? 'Nenhuma duplicação detectada',
      passed,
      verificationNote: 'Detector identifica colisão de canonicalSignature mesmo com parâmetros distintos.',
    });
  }

  // T09 — Distratores equivalentes
  {
    const rng = createSeededRng(99);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_COMPOUND_FRAC_DIV',
      id: 'Q-EQ-01',
      seedUsed: 99,
      rng,
    });
    const correctVal = independentSolve(q.spec).canonicalRational;
    const equivFraction = `${correctVal.num * 2n}/${correctVal.den * 2n}`;
    const corrupted = {
      ...q,
      options: q.options.map((o) => ({ ...o })),
    };
    const wrong = corrupted.options.find((o) => !o.isCorrect)!;
    wrong.text = equivFraction;
    const audit = validateSingleQuestion(corrupted);
    const hasEq = audit.issues.some((i) => i.code === 'DISTRATOR_EQUIVALENTE');
    const passed = !audit.approved && hasEq;
    results.push({
      id: 'T09',
      suite: 'technical',
      title: 'Distratores matematicamente equivalentes',
      objective: 'Bloquear alternativas que representam o mesmo valor em formas distintas.',
      executedInput: `Questão com resposta "${q.correctAnswer}" e distrator injetado "${equivFraction}"`,
      observedOutput: `Aprovada: ${audit.approved ? 'Sim' : 'Não'} | Nota: ${audit.rubric.total}/100 | Códigos: ${audit.issues.map((i) => i.code).join(', ')}`,
      passed,
      verificationNote: 'parseOptionValue() reduz frações, decimais e porcentagens a Rational canônico.',
    });
  }

  // T10 — Parâmetro inválido e unicidade
  {
    const invalidRange = independentSolve({
      kind: 'lcm_common_remainder',
      d1: 12,
      d2: 18,
      rem: 5,
      minBound: 100,
      maxBound: 160,
    });
    let lcmZeroErr = '';
    try {
      lcm(0, 12);
    } catch (e) {
      if (e instanceof MathDomainError) lcmZeroErr = `${e.code}: ${e.message}`;
    }
    const caughtMultiSol = invalidRange.parameterIssues.some((i) => i.code === 'SOLUCAO_NAO_UNICA');
    const passed = caughtMultiSol && lcmZeroErr.startsWith('PARAMETRO_INVALIDO');
    results.push({
      id: 'T10',
      suite: 'technical',
      title: 'Parâmetro inválido e unicidade',
      objective: 'Rejeitar valores fora das restrições do modelo e registrar o motivo exato.',
      executedInput: 'lcm(0, 12) e lcm_common_remainder com intervalo (100, 160) [2 soluções: 113 e 149]',
      observedOutput: `${lcmZeroErr} | Intervalo: ${invalidRange.parameterIssues[0]?.message ?? 'OK'}`,
      passed,
      verificationNote: 'Validador bloqueia tanto violações de domínio quanto intervalos sem solução única.',
    });
  }

  // T11 — Ausência de resposta válida nas alternativas
  {
    const rng = createSeededRng(111);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_AVG_SPEED_UNEQUAL',
      id: 'Q-T11',
      seedUsed: 111,
      rng,
    });
    const corrupted = {
      ...q,
      options: q.options.map((o) =>
        o.isCorrect ? { ...o, text: '999 km/h', isCorrect: false } : { ...o }
      ),
    };
    const audit = validateSingleQuestion(corrupted);
    const caught = audit.issues.some(
      (i) => i.code === 'RESPOSTA_AUSENTE_NAS_OPCOES' || i.code === 'GABARITO_UNICO_VIOLADO'
    );
    const passed = !audit.approved && caught;
    results.push({
      id: 'T11',
      suite: 'integration',
      title: 'Ausência de resposta válida nas opções',
      objective: 'Rejeitar questão quando nenhuma alternativa corresponde à resposta independente.',
      executedInput: 'Alternativa correta de TPL_AVG_SPEED_UNEQUAL substituída por "999 km/h" e desmarcada',
      observedOutput: `Aprovada: ${audit.approved ? 'Sim' : 'Não'} | Códigos: ${audit.issues.map((i) => i.code).join(', ')}`,
      passed,
      verificationNote: 'Estágio C exige correspondência matemática exata entre gabarito independente e 1 opção.',
    });
  }

  // T12 — Mais de uma alternativa correta
  {
    const rng = createSeededRng(112);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_WEIGHTED_MEAN',
      id: 'Q-T12',
      seedUsed: 112,
      rng,
    });
    const corrupted = {
      ...q,
      options: q.options.map((o, idx) =>
        idx === 0 || o.isCorrect ? { ...o, isCorrect: true, text: q.correctAnswer } : { ...o }
      ),
    };
    const audit = validateSingleQuestion(corrupted);
    const caught = audit.issues.some(
      (i) => i.code === 'MULTIPLAS_RESPOSTAS_CORRETAS' || i.code === 'DISTRATOR_EQUIVALENTE'
    );
    const passed = !audit.approved && caught;
    results.push({
      id: 'T12',
      suite: 'integration',
      title: 'Múltiplas alternativas corretas',
      objective: 'Rejeitar questão com duas ou mais opções matematicamente corretas sem seleção múltipla.',
      executedInput: 'Duplicada resposta correta em 2 opções de TPL_WEIGHTED_MEAN (isMultiSelect=false)',
      observedOutput: `Aprovada: ${audit.approved ? 'Sim' : 'Não'} | Códigos: ${audit.issues.map((i) => i.code).join(', ')}`,
      passed,
      verificationNote: 'Validador compara todas as opções numericamente, não apenas a flag booleana isCorrect.',
    });
  }

  // T13 — Distrator sem justificativa ou rota de erro
  {
    const rng = createSeededRng(113);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_GCD_KITS',
      id: 'Q-T13',
      seedUsed: 113,
      rng,
    });
    const corrupted = {
      ...q,
      options: q.options.map((o) => ({ ...o })),
    };
    const firstWrong = corrupted.options.find((o) => !o.isCorrect)!;
    firstWrong.generatedByErrorRoute = false;
    firstWrong.simulatedErrorRoute = '';
    firstWrong.errorDiagnosis = '';
    const audit = validateSingleQuestion(corrupted);
    const caught = audit.issues.some((i) => i.code === 'DISTRATOR_SEM_JUSTIFICATIVA');
    const passed = !audit.approved && caught;
    results.push({
      id: 'T13',
      suite: 'integration',
      title: 'Distrator sem rota de erro ou justificativa',
      objective: 'Bloquear distrator aleatório ou sem rota conceitual simulada explícita.',
      executedInput: 'Removida rota simulada e diagnóstico de um distrator em TPL_GCD_KITS',
      observedOutput: `Aprovada: ${audit.approved ? 'Sim' : 'Não'} | Códigos: ${audit.issues.map((i) => i.code).join(', ')}`,
      passed,
      verificationNote: 'Exige errorCode, errorDiagnosis e simulatedErrorRoute em cada distrator.',
    });
  }

  // T14 — Armadilha declarada que não se reproduz
  {
    const rng = createSeededRng(114);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_REVERSE_RECOVERY',
      id: 'Q-T14',
      seedUsed: 114,
      rng,
    });
    const corrupted = {
      ...q,
      options: q.options.map((o) =>
        o.text === q.trapSpec.expectedWrongValue ? { ...o, text: '88,8%' } : { ...o }
      ),
    };
    const audit = validateSingleQuestion(corrupted);
    const caught = audit.issues.some((i) => i.code === 'ARMADILHA_NAO_COMPROVADA');
    const passed = !audit.approved && !audit.trapValidation.proven && caught;
    results.push({
      id: 'T14',
      suite: 'integration',
      title: 'Armadilha declarada ausente nos distratores',
      objective: 'Rejeitar questão cuja armadilha reproduzida não consta nas alternativas.',
      executedInput: `Removido distrator da armadilha (${q.trapSpec.expectedWrongValue}) em TPL_PCT_REVERSE_RECOVERY`,
      observedOutput: `Aprovada: ${audit.approved ? 'Sim' : 'Não'} | Armadilha provada: ${audit.trapValidation.proven ? 'Sim' : 'Não'} | Motivo: ${audit.trapValidation.issues[0] ?? 'N/A'}`,
      passed,
      verificationNote: 'validateConceptualTrap() recalcula o valor da armadilha a partir do ProblemSpec.',
    });
  }

  // T15 — Dificuldade solicitada incompatível com a rubrica heurística
  {
    const rng = createSeededRng(115);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_SIGNED_TEMP_DELTA',
      id: 'Q-T15',
      seedUsed: 115,
      rng,
      requestedMathDifficulty: 5,
    });
    const audit = validateSingleQuestion(q, { strictDifficultyMatch: true });
    const caught = audit.issues.some((i) => i.code === 'DIFICULDADE_INCOMPATIVEL_RUBRICA');
    const passed = !audit.approved && caught && audit.difficultyEvaluation.estimated !== 5;
    results.push({
      id: 'T15',
      suite: 'integration',
      title: 'Dificuldade solicitada incompatível com a rubrica',
      objective: 'Detectar divergência quando a dificuldade solicitada não coincide com a rubrica estrutural.',
      executedInput: 'TPL_SIGNED_TEMP_DELTA solicitando dificuldade matemática 5/5 (estrito)',
      observedOutput: `Solicitada: ${audit.difficultyEvaluation.requested}/5 | Estimada: ${audit.difficultyEvaluation.estimated}/5 | Rejeitada: ${!audit.approved ? 'Sim' : 'Não'}`,
      passed,
      verificationNote: 'Rubrica calcula dificuldade por 7 fatores estruturais sem copiar a dificuldade pedida.',
    });
  }

  // T16 — Repetição exata e estrutural com IDs diferentes
  {
    const rngA = createSeededRng(116);
    const rngB = createSeededRng(116);
    const q1 = buildQuestionFromTemplate({
      templateId: 'TPL_RATIO_SHIFT',
      id: 'Q-ID-ALPHA',
      seedUsed: 116,
      rng: rngA,
    });
    const q2Exact = buildQuestionFromTemplate({
      templateId: 'TPL_RATIO_SHIFT',
      id: 'Q-ID-BETA',
      seedUsed: 116,
      rng: rngB,
    });
    let q3Struct = buildQuestionFromTemplate({
      templateId: 'TPL_RATIO_SHIFT',
      id: 'Q-ID-GAMMA',
      seedUsed: 116,
      rng: rngB,
    });
    for (let i = 0; i < 12 && buildExactInstanceKey(q3Struct) === buildExactInstanceKey(q1); i++) {
      q3Struct = buildQuestionFromTemplate({
        templateId: 'TPL_RATIO_SHIFT',
        id: 'Q-ID-GAMMA',
        seedUsed: 116,
        rng: rngB,
      });
    }
    const checkExact = checkCandidateAgainstPool(q2Exact, [q1], 1);
    const checkStruct = checkCandidateAgainstPool(q3Struct, [q1], 1);
    const passed =
      !checkExact.allowed &&
      checkExact.level === 'exact' &&
      !checkStruct.allowed &&
      checkStruct.level === 'structural';
    results.push({
      id: 'T16',
      suite: 'integration',
      title: 'Repetição exata e estrutural com IDs diferentes',
      objective: 'Bloquear repetição exata (mesmos parâmetros) e repetição estrutural (mesma assinatura).',
      executedInput: 'Q-ID-ALPHA vs Q-ID-BETA (exata) e Q-ID-GAMMA (mesmo molde, outros números)',
      observedOutput: `Exata: nível=${checkExact.level} (${checkExact.allowed ? 'permitida' : 'rejeitada'}) | Estrutural: nível=${checkStruct.level} (${checkStruct.allowed ? 'permitida' : 'rejeitada'})`,
      passed,
      verificationNote: 'Comparação independe do ID textual e usa assinatura canônica + parâmetros.',
    });
  }

  // T17 — Múltiplas falhas no lote + esgotamento seguro de maxAttempts
  {
    const recoveredBatch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 10,
      seed: 202617,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxAttempts: 45,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 3,
      allowDifficultyFlexibility: true,
    });
    const exhaustedBatch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 10,
      seed: 202617,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxAttempts: 5,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 2,
      allowDifficultyFlexibility: true,
    });
    const passed =
      recoveredBatch.summary.batchApproved &&
      recoveredBatch.summary.rejectedCount >= 3 &&
      recoveredBatch.summary.replacedCount >= 3 &&
      !exhaustedBatch.summary.batchApproved &&
      exhaustedBatch.summary.maxAttemptsReached &&
      exhaustedBatch.summary.totalAttempts === 5;
    results.push({
      id: 'T17',
      suite: 'batch',
      title: 'Substituição de múltiplas falhas e limite de tentativas',
      objective: 'Substituir 3 falhas reais no mesmo lote e encerrar sem loop infinito se maxAttempts esgotar.',
      executedInput: 'Lote A: 3 falhas com maxAttempts=45 | Lote B: target=10 com maxAttempts=5',
      observedOutput: `Lote A: ${recoveredBatch.summary.approvedCount}/10 (${recoveredBatch.summary.replacedCount} subst.) | Lote B: ${exhaustedBatch.summary.approvedCount}/10, aprovado=${exhaustedBatch.summary.batchApproved}, limiteAtingido=${exhaustedBatch.summary.maxAttemptsReached}`,
      passed,
      verificationNote: 'Lote parcial nunca é aprovado e o laço respeita exatamente maxAttempts.',
    });
  }

  // T18 — Reprodutibilidade determinística + Round-Trip JSON
  {
    const run1 = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 10,
      seed: 202618,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxAttempts: 40,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 0,
      allowDifficultyFlexibility: true,
    });
    const run2 = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 10,
      seed: 202618,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxAttempts: 40,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 0,
      allowDifficultyFlexibility: true,
    });
    const sameOrder =
      run1.items.length === run2.items.length &&
      run1.items.every(
        (it, idx) =>
          it.question.templateId === run2.items[idx].question.templateId &&
          it.question.statement === run2.items[idx].question.statement &&
          it.question.correctAnswer === run2.items[idx].question.correctAnswer
      );
    const json = exportBatchToJson(run1, [], []);
    const rt = importAndValidateBatchJson(json);
    const passed = sameOrder && rt.valid && rt.lossless && rt.questionCount === 10;
    results.push({
      id: 'T18',
      suite: 'integration',
      title: 'Reprodutibilidade por seed e round-trip JSON',
      objective: 'Garantir saída idêntica para a mesma semente e exportação/reimportação JSON sem perdas.',
      executedInput: 'Duas execuções independentes com seed 202618 + exportBatchToJson/importAndValidateBatchJson',
      observedOutput: `Reprodutibilidade idêntica: ${sameOrder ? 'Sim' : 'Não'} | JSON válido/lossless: ${rt.valid && rt.lossless ? 'Sim' : 'Não'} (${rt.questionCount} questões)`,
      passed,
      verificationNote: 'Exportação JSON não contém chaves privadas nem metadados ocultos.',
    });
  }

  // T19 — Múltiplas rejeições consecutivas na mesma vaga
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 4,
      seed: 202619,
      maxAttempts: 20,
      maxStructuralPerTemplate: 1,
      faultAttemptNumbers: [1, 2, 3],
      allowDifficultyFlexibility: true,
    });
    const slot1 = batch.slotRecords[0];
    const rep1 = batch.replacements[0];
    const allInvariantsOk = batch.invariantChecks.every((c) => c.passed);
    const passed =
      batch.summary.batchApproved &&
      batch.summary.rejectedCount >= 3 &&
      batch.summary.rejectedSlotsCount === 1 &&
      batch.summary.replacedCount === 1 &&
      slot1.rejectedCandidateIds.length === 3 &&
      slot1.status === 'filled_after_replacement' &&
      rep1 !== undefined &&
      rep1.slotIndex === 1 &&
      rep1.intermediateRejectedIds.length === 2 &&
      batch.summary.firstPassApprovedCount === 3 &&
      batch.summary.finalEnteredAsReplacementCount === 1 &&
      allInvariantsOk;
    results.push({
      id: 'T19',
      suite: 'batch',
      title: 'Múltiplas rejeições consecutivas na mesma vaga',
      objective:
        'Preservar todas as rejeições intermediárias na mesma vaga sem perder histórico nem inflar substituições.',
      executedInput: 'targetCount=4, faultAttemptNumbers=[1, 2, 3] (3 falhas consecutivas na vaga 1)',
      observedOutput: `Vaga 1: ${slot1.rejectedCandidateIds.length} rejeições (${rep1?.intermediateRejectedIds.length ?? 0} intermediárias) → 1 substituição concluída | 1ª aval.: ${batch.summary.firstPassApprovedCount} · subst.: ${batch.summary.finalEnteredAsReplacementCount}`,
      passed,
      verificationNote: 'Rastreamento por slotRecords substitui flag única e impede perda de rejeições.',
    });
  }

  // T20 — Várias vagas exigindo substituição no mesmo lote
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 6,
      seed: 202620,
      maxAttempts: 30,
      maxStructuralPerTemplate: 1,
      faultAttemptNumbers: [1, 3, 5],
      allowDifficultyFlexibility: true,
    });
    const passed =
      batch.summary.batchApproved &&
      batch.summary.rejectedSlotsCount === 3 &&
      batch.summary.replacedCount === 3 &&
      batch.summary.firstPassApprovedCount === 3 &&
      batch.summary.finalEnteredAsReplacementCount === 3 &&
      batch.summary.replacementRatePct === 100 &&
      batch.invariantChecks.every((c) => c.passed);
    results.push({
      id: 'T20',
      suite: 'batch',
      title: 'Múltiplas vagas com substituição independente',
      objective:
        'Rastrear 3 vagas distintas exigindo substituição e garantir soma exata primeira avaliação + substitutas.',
      executedInput: 'targetCount=6, faultAttemptNumbers=[1, 3, 5]',
      observedOutput: `Vagas rejeitadas: ${batch.summary.rejectedSlotsCount} | Substituídas: ${batch.summary.replacedCount} (${batch.summary.replacementRatePct}%) | 1ª aval.: ${batch.summary.firstPassApprovedCount} + subst.: ${batch.summary.finalEnteredAsReplacementCount} = ${batch.summary.approvedCount}`,
      passed,
      verificationNote: 'Cada vaga mantém sua própria trilha de auditoria e contagem de substituição.',
    });
  }

  // T21 — Ausência de substituta até atingir maxAttempts
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 3,
      seed: 202621,
      maxAttempts: 4,
      maxStructuralPerTemplate: 1,
      faultAttemptNumbers: [1, 2, 3, 4],
      allowDifficultyFlexibility: true,
    });
    const passed =
      !batch.summary.batchApproved &&
      batch.summary.maxAttemptsReached &&
      batch.summary.approvedCount === 0 &&
      batch.summary.unfilledSlotsCount === 3 &&
      batch.summary.rejectedCount === 4 &&
      batch.summary.rejectedSlotsCount === 1 &&
      batch.summary.replacedCount === 0 &&
      batch.summary.replacementRatePct === 0 &&
      batch.summary.batchFillRatePct === 0 &&
      batch.summary.averageScore === null &&
      batch.summary.minScore === null &&
      batch.invariantChecks.every((c) => c.passed);
    results.push({
      id: 'T21',
      suite: 'batch',
      title: 'Esgotamento de tentativas sem substituta válida',
      objective:
        'Encerrar sem aprovação quando nenhuma substituta é encontrada até maxAttempts, contabilizando vagas em aberto.',
      executedInput: 'targetCount=3, maxAttempts=4, faultAttemptNumbers=[1, 2, 3, 4]',
      observedOutput: `Aprovadas: ${batch.summary.approvedCount}/3 | Em aberto: ${batch.summary.unfilledSlotsCount} | Substituições: ${batch.summary.replacedCount}/${batch.summary.rejectedSlotsCount} (${batch.summary.replacementRatePct}%) | Aprovado: ${batch.summary.batchApproved}`,
      passed,
      verificationNote: 'Rejeições sem substituição não são contadas como substituídas e nota retorna null.',
    });
  }

  // T22 — Limite maxAttempts exatamente atingido com sucesso
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 5,
      seed: 202622,
      maxAttempts: 5,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 0,
      allowDifficultyFlexibility: true,
    });
    const passed =
      batch.summary.batchApproved &&
      batch.summary.totalAttempts === 5 &&
      batch.summary.approvedCount === 5 &&
      !batch.summary.maxAttemptsReached &&
      batch.summary.unfilledSlotsCount === 0 &&
      batch.summary.attemptApprovalRatePct === 100 &&
      batch.summary.batchFillRatePct === 100 &&
      batch.summary.replacementRatePct === null;
    results.push({
      id: 'T22',
      suite: 'batch',
      title: 'Limite maxAttempts exatamente atingido com lote completo',
      objective:
        'Aprovar o lote quando a última tentativa permitida preenche a última vaga sem erros críticos.',
      executedInput: 'targetCount=5, maxAttempts=5, injectFaultsCount=0',
      observedOutput: `Tentativas: ${batch.summary.totalAttempts}/5 | Aprovadas: ${batch.summary.approvedCount}/5 | maxAttemptsReached=${batch.summary.maxAttemptsReached} | substRate=${String(batch.summary.replacementRatePct)}`,
      passed,
      verificationNote: 'maxAttemptsReached só é true quando faltam vagas ao atingir o teto.',
    });
  }

  // T23 — Zero tentativas e denominadores zero
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 5,
      seed: 202623,
      maxAttempts: 0,
      allowDifficultyFlexibility: true,
    });
    const passed =
      batch.configValid &&
      !batch.summary.batchApproved &&
      batch.summary.totalAttempts === 0 &&
      batch.summary.attemptApprovalRatePct === null &&
      batch.summary.attemptRejectionRatePct === null &&
      batch.summary.replacementRatePct === null &&
      batch.summary.batchFillRatePct === 0 &&
      batch.summary.averageScore === null &&
      batch.summary.minScore === null &&
      batch.invariantChecks.every((c) => c.passed);
    results.push({
      id: 'T23',
      suite: 'batch',
      title: 'Zero tentativas e denominadores zero (sem taxas falsas)',
      objective:
        'Retornar null (N/A) quando denominador é zero em vez de fabricar 0% ou NaN.',
      executedInput: 'targetCount=5, maxAttempts=0',
      observedOutput: `attemptApproval=${String(batch.summary.attemptApprovalRatePct)} | attemptRejection=${String(batch.summary.attemptRejectionRatePct)} | replacement=${String(batch.summary.replacementRatePct)} | fill=${batch.summary.batchFillRatePct}%`,
      passed,
      verificationNote: 'Protege UI, Markdown e JSON contra divisões por zero ou falsas porcentagens.',
    });
  }

  // T24 — Quantidade solicitada inválida (0, negativa, acima do limite)
  {
    const zeroBatch = runControlledBatch({ targetCount: 0, seed: 202624 });
    const negBatch = runControlledBatch({ targetCount: -3, seed: 202624 });
    const overBatch = runControlledBatch({ targetCount: 999, seed: 202624 });
    const passed =
      !zeroBatch.configValid &&
      !zeroBatch.summary.batchApproved &&
      zeroBatch.summary.totalAttempts === 0 &&
      !negBatch.configValid &&
      !negBatch.summary.batchApproved &&
      !overBatch.configValid &&
      !overBatch.summary.batchApproved &&
      overBatch.summary.totalAttempts === 0 &&
      zeroBatch.invariantChecks.every((c) => c.passed) &&
      negBatch.invariantChecks.every((c) => c.passed) &&
      overBatch.invariantChecks.every((c) => c.passed);
    results.push({
      id: 'T24',
      suite: 'batch',
      title: 'Validação de quantidade solicitada inválida (0, −3, 999)',
      objective: 'Rejeitar configurações fora de [1, 200] sem executar tentativas nem aprovar lote.',
      executedInput: 'targetCount=0 ; targetCount=-3 ; targetCount=999',
      observedOutput: `0→válido:${zeroBatch.configValid} | −3→válido:${negBatch.configValid} | 999→válido:${overBatch.configValid} (0 tentativas em todos)`,
      passed,
      verificationNote: 'Evita lotes vazios falsamente aprovados ou estouro de memória em pedidos gigantes.',
    });
  }

  // T25 — Diferença entre taxa de aprovação por tentativa e taxa de preenchimento
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 4,
      seed: 202625,
      maxAttempts: 12,
      maxStructuralPerTemplate: 1,
      faultAttemptNumbers: [1, 2, 3],
      allowDifficultyFlexibility: true,
    });
    const expectedAttemptRate = Math.round((4 / 7) * 1000) / 10; // 57.1
    const expectedRejRate = Math.round((3 / 7) * 1000) / 10; // 42.9
    const passed =
      batch.summary.approvedCount === 4 &&
      batch.summary.totalAttempts === 7 &&
      batch.summary.attemptApprovalRatePct === expectedAttemptRate &&
      batch.summary.attemptRejectionRatePct === expectedRejRate &&
      batch.summary.batchFillRatePct === 100 &&
      batch.summary.attemptApprovalRatePct !== batch.summary.batchFillRatePct;
    results.push({
      id: 'T25',
      suite: 'batch',
      title: 'Separação entre taxa por tentativa e preenchimento do lote',
      objective:
        'Confirmar que aprovadas/tentativas (57,1%) não se confunde com aprovadas/solicitadas (100,0%).',
      executedInput: 'targetCount=4 com 3 falhas injetadas (total 7 tentativas)',
      observedOutput: `Aprovação/tentativa=${batch.summary.attemptApprovalRatePct}% | Rejeição/tentativa=${batch.summary.attemptRejectionRatePct}% | Preenchimento=${batch.summary.batchFillRatePct}%`,
      passed,
      verificationNote: 'Elimina ambiguidade de denominadores em relatórios de auditoria.',
    });
  }

  // T26 — Consistência exata entre objeto do relatório, Markdown e JSON
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 6,
      seed: 202626,
      maxAttempts: 24,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 2,
      allowDifficultyFlexibility: true,
    });
    const md = buildAuditMarkdownReport(batch, [], []);
    const jsonStr = exportBatchToJson(batch, [], []);
    const parsed = JSON.parse(jsonStr);
    const sameJson =
      parsed.batchReport.summary.approvedCount === batch.summary.approvedCount &&
      parsed.batchReport.summary.totalAttempts === batch.summary.totalAttempts &&
      parsed.batchReport.summary.rejectedCount === batch.summary.rejectedCount &&
      parsed.batchReport.summary.replacedCount === batch.summary.replacedCount &&
      parsed.batchReport.summary.attemptApprovalRatePct === batch.summary.attemptApprovalRatePct &&
      parsed.batchReport.summary.batchFillRatePct === batch.summary.batchFillRatePct;
    const sameMd =
      md.includes(`| Quantidade solicitada | vagas finais pedidas | ${batch.summary.requestedCount} |`) &&
      md.includes(`| Total aprovadas no lote final | primeira avaliação + substitutas | ${batch.summary.approvedCount} |`) &&
      md.includes(`| Substituições concluídas e revalidadas | vagas rejeitadas efetivamente preenchidas | ${batch.summary.replacedCount} |`);
    const passed = sameJson && sameMd;
    results.push({
      id: 'T26',
      suite: 'integration',
      title: 'Coerência entre objeto do relatório, Markdown e JSON',
      objective:
        'Garantir que os mesmos contadores e taxas exatas aparecem no relatório bruto, Markdown e JSON.',
      executedInput: 'Lote de 6 questões com 2 falhas (seed 202626) exportado em MD e JSON',
      observedOutput: `Paridade JSON=${sameJson ? 'OK' : 'FALHOU'} | Paridade Markdown=${sameMd ? 'OK' : 'FALHOU'}`,
      passed,
      verificationNote: 'Fonte única de verdade derivada diretamente de BatchAuditReport.summary.',
    });
  }

  // T27 — Reprodutibilidade determinística completa (fingerprint completo)
  {
    const cfg = {
      subject: 'ARITMETICA' as const,
      targetCount: 8,
      seed: 202627,
      maxAttempts: 35,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 2,
      allowDifficultyFlexibility: true,
    };
    const r1 = runControlledBatch(cfg);
    const r2 = runControlledBatch(cfg);
    const fp1 = buildDeterministicReportFingerprint(r1);
    const fp2 = buildDeterministicReportFingerprint(r2);
    const passed = fp1 === fp2 && r1.summary.replacedCount === 2;
    results.push({
      id: 'T27',
      suite: 'integration',
      title: 'Reprodutibilidade determinística completa (incluindo substituições)',
      objective:
        'Verificar que mesma seed + mesma config gera ordem, IDs, rejeições, substituições e métricas idênticas.',
      executedInput: 'Duas execuções de 8 questões com 2 falhas (seed 202627)',
      observedOutput: `Fingerprints idênticos (excl. duração/timestamp): ${fp1 === fp2 ? 'Sim' : 'Não'} (${fp1.length} chars)`,
      passed,
      verificationNote: 'Tempo de execução e timestamp ficam isolados da igualdade determinística.',
    });
  }

  // T28 — Diversidade real entre seeds distintas
  {
    const b1 = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 10,
      seed: 202601,
      maxStructuralPerTemplate: 1,
      allowDifficultyFlexibility: true,
    });
    const b2 = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 10,
      seed: 202699,
      maxStructuralPerTemplate: 1,
      allowDifficultyFlexibility: true,
    });
    const seq1 = b1.items.map((it) => it.question.templateId).join(',');
    const seq2 = b2.items.map((it) => it.question.templateId).join(',');
    const keys1 = new Set(b1.items.map((it) => buildExactInstanceKey(it.question)));
    const exactOverlap = b2.items.filter((it) => keys1.has(buildExactInstanceKey(it.question))).length;
    const passed = seq1 !== seq2 && exactOverlap < 10;
    results.push({
      id: 'T28',
      suite: 'integration',
      title: 'Diversidade observada entre sementes distintas',
      objective:
        'Confirmar que sementes diferentes alteram a seleção estrutural e os parâmetros sem colapsar para o mesmo lote.',
      executedInput: 'Seed 202601 vs. Seed 202699 (10 questões cada)',
      observedOutput: `Sequências distintas: ${seq1 !== seq2 ? 'Sim' : 'Não'} | Sobreposição exata: ${exactOverlap}/10`,
      passed,
      verificationNote: 'Mede diversidade real observada sem prometer zero sobreposição entre catálogos finitos.',
    });
  }

  // T29 — Estrutura equivalente escrita de maneiras diferentes
  {
    const rng = createSeededRng(2929);
    const q1 = buildQuestionFromTemplate({
      templateId: 'TPL_SIGNED_POWERS',
      id: 'Q-SKELETON-1',
      seedUsed: 2929,
      rng,
    });
    const altExpr = q1.mathRepresentation
      .replace(/−/g, '-')
      .replace(/·/g, '*')
      .replace(/\s+/g, '')
      .replace(/\d+/g, (m) => String(Number(m) + 1));
    const q2Variant: MathQuestion = {
      ...q1,
      id: 'Q-SKELETON-2',
      statement: `Determine o valor exato da expressão numérica: ${altExpr}.`,
      canonicalSignature: 'ARI-02::CUSTOM_ALIAS_SIG',
      parameters: { ...q1.parameters, a: Number(q1.parameters.a) + 1 },
      mathRepresentation: altExpr,
      spec: { kind: 'expr_ast', expression: altExpr, expectedFormat: 'integer' },
    };
    const sk1 = buildStructuralExpressionSkeleton(q1.mathRepresentation);
    const sk2 = buildStructuralExpressionSkeleton(q2Variant.mathRepresentation);
    const check = checkCandidateAgainstPool(q2Variant, [q1], 1);
    const passed =
      sk1 === sk2 &&
      !check.allowed &&
      check.level === 'structural' &&
      check.comparisonRule === 'STRUCTURAL_EXPRESSION_SKELETON';
    results.push({
      id: 'T29',
      suite: 'integration',
      title: 'Estrutura equivalente escrita com notação diferente',
      objective:
        'Detectar repetição estrutural quando duas expressões têm o mesmo esqueleto algébrico com notação/assinatura diferente.',
      executedInput: `Expr A: "${q1.mathRepresentation}" vs. Expr B: "${q2Variant.mathRepresentation}" (assinatura e enunciado alterados)`,
      observedOutput: `Esqueleto A="${sk1}" === B="${sk2}" | Bloqueada=${!check.allowed} | Regra=${check.comparisonRule}`,
      passed,
      verificationNote: 'Normalização simbólica impede burlar anti-repetição trocando operadores Unicode/ASCII.',
    });
  }

  // T30 — Equivalência matemática em formatos diferentes (fração, decimal, porcentagem)
  {
    const pFrac1 = parseOptionValue('1/2');
    const pFrac2 = parseOptionValue('2/4');
    const pDec = parseOptionValue('0,5');
    const pPct = parseOptionValue('50%');
    const allEqual =
      pFrac1 !== null &&
      pFrac2 !== null &&
      pDec !== null &&
      pPct !== null &&
      pFrac1.rational.equals(pFrac2.rational) &&
      pFrac1.rational.equals(pDec.rational) &&
      pFrac1.rational.equals(pPct.rational);
    const passed = allEqual;
    results.push({
      id: 'T30',
      suite: 'unit',
      title: 'Equivalência matemática entre 1/2, 2/4, 0,5 e 50%',
      objective:
        'Garantir redução canônica idêntica para representações equivalentes em fração, decimal e percentual.',
      executedInput: 'parseOptionValue("1/2"), "2/4", "0,5", "50%"',
      observedOutput: `1/2=${pFrac1?.rational.toFractionString()}, 2/4=${pFrac2?.rational.toFractionString()}, 0,5=${pDec?.rational.toFractionString()}, 50%=${pPct?.rational.toFractionString()}`,
      passed,
      verificationNote: 'Base canônica para bloqueio de distratores numericamente equivalentes.',
    });
  }

  // T31 — Proteção contra overflow de inteiro seguro e expoente excessivo
  {
    let lcmOverflowCaught = false;
    let powOverflowCaught = false;
    try {
      lcm(1_000_000_000, 1_000_000_007);
    } catch (e) {
      if (e instanceof MathDomainError && e.code === 'PARAMETRO_INVALIDO') {
        lcmOverflowCaught = true;
      }
    }
    try {
      new Rational(2, 1).pow(600);
    } catch (e) {
      if (e instanceof MathDomainError && e.code === 'PARAMETRO_INVALIDO') {
        powOverflowCaught = true;
      }
    }
    const passed = lcmOverflowCaught && powOverflowCaught;
    results.push({
      id: 'T31',
      suite: 'unit',
      title: 'Proteção contra overflow e expoente excessivo',
      objective:
        'Bloquear resultados acima de MAX_SAFE_INTEGER em lcm() e expoentes |exp| > 500 em Rational.pow().',
      executedInput: 'lcm(10⁹, 10⁹+7) ; new Rational(2, 1).pow(600)',
      observedOutput: `lcm overflow: ${lcmOverflowCaught ? 'PARAMETRO_INVALIDO (bloqueado)' : 'falhou'} | pow(600): ${powOverflowCaught ? 'PARAMETRO_INVALIDO (bloqueado)' : 'falhou'}`,
      passed,
      verificationNote: 'Evita perda silenciosa de precisão ou consumo excessivo de memória em BigInt.',
    });
  }

  // T32 — Rubrica de dificuldade nos níveis 1–5 e sensibilidade à complexidade da instância
  {
    const rng = createSeededRng(3232);
    const baseQ = buildQuestionFromTemplate({
      templateId: 'TPL_SIGNED_TEMP_DELTA',
      id: 'Q-DIFF-BASE',
      seedUsed: 3232,
      rng,
    });
    const lvl1 = evaluateMathDifficultyRubric({
      ...baseQ,
      spec: { kind: 'expr_ast', expression: '2 + 3', expectedFormat: 'integer' },
      parameters: { a: 2, b: 3 },
      mathRepresentation: '2 + 3',
      stepByStep: ['Somar 2 e 3.'],
      domainConstraints: ['Inteiros positivos'],
      parameterConstraints: ['a > 0'],
    });
    const lvl2 = evaluateMathDifficultyRubric({
      ...baseQ,
      spec: { kind: 'expr_ast', expression: '25 - 3 * 4 + 5', expectedFormat: 'integer' },
      parameters: { a: 25, b: 3, c: 4, d: 5 },
      mathRepresentation: '25 - 3 * 4 + 5',
      stepByStep: ['Multiplicar 3 por 4.', 'Subtrair de 25 e somar 5.'],
      domainConstraints: ['Inteiros'],
      parameterConstraints: ['Precedência padrão'],
    });
    const lvl3 = evaluateMathDifficultyRubric(baseQ);
    const lvl4Q = buildQuestionFromTemplate({
      templateId: 'TPL_SIGNED_POWERS',
      id: 'Q-DIFF-L4',
      seedUsed: 3232,
      rng,
    });
    const lvl4 = evaluateMathDifficultyRubric(lvl4Q);
    const lvl5 = evaluateMathDifficultyRubric({
      ...lvl4Q,
      spec: {
        kind: 'expr_ast',
        expression: '(-120)^2 / (-350) + |-245 - 180| * (3/7 - 5/11) - (-15)^3',
        expectedFormat: 'fraction',
      },
      parameters: { a: -120, b: -350, c: -245, d: 180, e: -15 },
      mathRepresentation: '(-120)^2 / (-350) + |-245 - 180| * (3/7 - 5/11) - (-15)^3',
      stepByStep: ['1', '2', '3', '4', '5', '6'],
      domainConstraints: ['c1', 'c2', 'c3', 'c4'],
      parameterConstraints: ['p1', 'p2', 'p3'],
    });
    const lowConf = evaluateMathDifficultyRubric({
      ...baseQ,
      stepByStep: [],
      domainConstraints: [],
      parameterConstraints: [],
    });
    const passed =
      lvl1.estimated === 1 &&
      lvl2.estimated === 2 &&
      lvl3.estimated === 3 &&
      lvl4.estimated === 4 &&
      lvl5.estimated === 5 &&
      lowConf.confidence === 'baixa_confianca' &&
      lvl3.empiricalDifficultyStatus.includes('Não medida');
    results.push({
      id: 'T32',
      suite: 'integration',
      title: 'Fronteiras da rubrica de dificuldade (níveis 1–5) e baixa confiança',
      objective:
        'Confirmar cobertura real dos 5 níveis conforme complexidade da instância e sinalização de baixa confiança.',
      executedInput: '5 instâncias crescentes (níveis 1 a 5) + instância sem etapas/restrições',
      observedOutput: `Níveis=${lvl1.estimated}(${lvl1.factors.rawTotal}pt), ${lvl2.estimated}(${lvl2.factors.rawTotal}pt), ${lvl3.estimated}(${lvl3.factors.rawTotal}pt), ${lvl4.estimated}(${lvl4.factors.rawTotal}pt), ${lvl5.estimated}(${lvl5.factors.rawTotal}pt) | Sem evidência=${lowConf.confidence}`,
      passed,
      verificationNote: 'Rubrica varia dinamicamente nos 5 níveis e registra ausência de calibração empírica.',
    });
  }

  // T33 — Rejeição de armadilha baseada em ambiguidade ou múltiplas respostas defensáveis
  {
    const rng = createSeededRng(3333);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-TRAP-AMB',
      seedUsed: 3333,
      rng,
    });
    const sol = independentSolve(q.spec);
    const resAmb = validateConceptualTrap(q, sol.canonicalRational, sol.unit, {
      hasTextAmbiguity: true,
    });
    const resMulti = validateConceptualTrap(q, sol.canonicalRational, sol.unit, {
      hasMultipleDefensibleAnswers: true,
    });
    const passed =
      !resAmb.proven &&
      resAmb.estimatedSubtlety === 0 &&
      !resMulti.proven &&
      resMulti.estimatedSubtlety === 0;
    results.push({
      id: 'T33',
      suite: 'integration',
      title: 'Rejeição de armadilha ambígua ou com múltiplas respostas',
      objective:
        'Garantir que ambiguidade textual ou múltiplas respostas defensáveis invalidam a armadilha (sutileza 0).',
      executedInput: 'validateConceptualTrap() com hasTextAmbiguity=true e hasMultipleDefensibleAnswers=true',
      observedOutput: `Ambiguidade: provada=${resAmb.proven}, sutileza=${resAmb.estimatedSubtlety} | Múltiplas: provada=${resMulti.proven}, sutileza=${resMulti.estimatedSubtlety}`,
      passed,
      verificationNote: 'Armadilhas legítimas exigem enunciado inequívoco e resposta única.',
    });
  }

  // T34 — Critérios verificáveis de sutileza de armadilha (sensível aos distratores)
  {
    const rng = createSeededRng(3434);
    const q = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-TRAP-SUBT',
      seedUsed: 3434,
      rng,
    });
    const sol = independentSolve(q.spec);
    const fullCheck = validateConceptualTrap(q, sol.canonicalRational, sol.unit);
    const degradedQ: MathQuestion = {
      ...q,
      options: q.options.map((o) =>
        o.isCorrect
          ? o
          : {
              ...o,
              generatedByErrorRoute: false,
              simulatedErrorRoute: '',
            }
      ),
    };
    const degradedCheck = validateConceptualTrap(degradedQ, sol.canonicalRational, sol.unit);
    const passed =
      fullCheck.proven &&
      fullCheck.estimatedSubtlety >= 4 &&
      degradedCheck.estimatedSubtlety < fullCheck.estimatedSubtlety &&
      degradedCheck.subtletyBreakdown.supportedByMultipleErrorRoutes === 0;
    results.push({
      id: 'T34',
      suite: 'integration',
      title: 'Sutileza de armadilha calculada por critérios verificáveis',
      objective:
        'Confirmar que a remoção das rotas de erro dos distratores reduz a pontuação de sutileza (sem atribuição fixa 4/5).',
      executedInput: 'TPL_PCT_CHAIN completo vs. sem rotas de erro nos distratores',
      observedOutput: `Completo: ${fullCheck.estimatedSubtlety}/5 | Sem rotas: ${degradedCheck.estimatedSubtlety}/5 (suporte=${degradedCheck.subtletyBreakdown.supportedByMultipleErrorRoutes})`,
      passed,
      verificationNote: 'Sutileza soma 5 critérios explícitos registrados em trapValidation.subtletyBreakdown.',
    });
  }

  // T35 — Versionamento JSON: versão incompatível rejeitada e campos desconhecidos preservados
  {
    const batch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 3,
      seed: 202635,
      allowDifficultyFlexibility: true,
    });
    const validJson = exportBatchToJson(batch, [], []);
    const parsedObj = JSON.parse(validJson) as Record<string, unknown>;
    const withUnknown = JSON.stringify(
      { ...parsedObj, externalAuditTag: 'QA-2026', customMeta: { reviewer: 'local' } },
      null,
      2
    );
    const rtUnknown = importAndValidateBatchJson(withUnknown);

    const badVersionJson = JSON.stringify({ ...parsedObj, schemaVersion: '9.9.9' }, null, 2);
    const rtBadVersion = importAndValidateBatchJson(badVersionJson);

    const passed =
      rtUnknown.valid &&
      rtUnknown.lossless &&
      rtUnknown.unknownFieldsPreserved.includes('externalAuditTag') &&
      rtUnknown.unknownFieldsPreserved.includes('customMeta') &&
      !rtBadVersion.valid &&
      rtBadVersion.message.includes('incompatível');
    results.push({
      id: 'T35',
      suite: 'integration',
      title: 'Versionamento JSON e preservação de campos desconhecidos',
      objective:
        'Rejeitar schemaVersion incompatível com mensagem clara e preservar campos extras seguros no round-trip.',
      executedInput: 'JSON v2.1.0 com campos extras vs. JSON com schemaVersion="9.9.9"',
      observedOutput: `Extras preservados: [${rtUnknown.unknownFieldsPreserved.join(', ')}] (lossless=${rtUnknown.lossless}) | v9.9.9 bloqueada: ${!rtBadVersion.valid}`,
      passed,
      verificationNote: 'Garante compatibilidade futura sem corromper extensões externas seguras.',
    });
  }

  // T36 — Integridade das 10 invariantes em cenários variados (limpo, falhas, parcial, estresse)
  {
    const clean = runControlledBatch({ targetCount: 10, seed: 202636, allowDifficultyFlexibility: true });
    const faults = runControlledBatch({
      targetCount: 6,
      seed: 202636,
      faultAttemptNumbers: [1, 2, 4],
      allowDifficultyFlexibility: true,
    });
    const partial = runControlledBatch({
      targetCount: 6,
      seed: 202636,
      maxAttempts: 3,
      allowDifficultyFlexibility: true,
    });
    const stress = runStress50Batch(202650);

    const allOk = [clean, faults, partial, stress].every((rep) => {
      const checks = validateBatchMetricInvariants(rep);
      return checks.length === 10 && checks.every((c) => c.passed);
    });
    results.push({
      id: 'T36',
      suite: 'batch',
      title: 'Integridade das 10 invariantes em lotes limpo, falhas, parcial e estresse 50q',
      objective:
        'Confirmar que todas as 10 invariantes matemáticas de contadores, vagas e taxas passam nos 4 perfis de lote.',
      executedInput: 'Lote 10q limpo + 6q com falhas consecutivas + 6q parcial (maxAttempts=3) + 50q estresse',
      observedOutput: allOk
        ? '40/40 verificações de invariantes aprovadas (10/10 em cada perfil de lote).'
        : 'Falha em invariante detectada.',
      passed: allOk,
      verificationNote: 'Impede divergências internas de contagem antes da renderização ou exportação.',
    });
  }

  // T37 — Diversidade real (Casos A–F): bloqueio de parâmetro cosmético e separação estrutural vs procedimental
  {
    const revA = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_REVERSE_RECOVERY',
      id: 'Q-REV-A',
      seedUsed: 3701,
      rng: createSeededRng(3701),
    });
    let revSameDiscountDiffPrice = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_REVERSE_RECOVERY',
      id: 'Q-REV-B',
      seedUsed: 3702,
      rng: createSeededRng(3702),
    });
    for (let s = 3703; s < 4200; s++) {
      const cand = buildQuestionFromTemplate({
        templateId: 'TPL_PCT_REVERSE_RECOVERY',
        id: 'Q-REV-B',
        seedUsed: s,
        rng: createSeededRng(s),
      });
      if (
        cand.parameters.discountPct === revA.parameters.discountPct &&
        cand.parameters.initialPrice !== revA.parameters.initialPrice
      ) {
        revSameDiscountDiffPrice = cand;
        break;
      }
    }
    const checkCosmeticExact = checkCandidateAgainstPool(revSameDiscountDiffPrice, [revA], 2);
    const pctChain = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-PCT-C',
      seedUsed: 3705,
      rng: createSeededRng(3705),
    });
    const checkNearProc = checkCandidateAgainstPool(pctChain, [revA], 1);
    const lcmQ = buildQuestionFromTemplate({
      templateId: 'TPL_LCM_REMAINDER',
      id: 'Q-LCM-F',
      seedUsed: 3706,
      rng: createSeededRng(3706),
    });
    const gcdQ = buildQuestionFromTemplate({
      templateId: 'TPL_GCD_KITS',
      id: 'Q-GCD-F',
      seedUsed: 3707,
      rng: createSeededRng(3707),
    });
    const checkDistinctProc = checkCandidateAgainstPool(gcdQ, [lcmQ], 1);
    const passed =
      !checkCosmeticExact.allowed &&
      checkCosmeticExact.level === 'exact' &&
      checkCosmeticExact.comparisonRule === 'EXACT_MATH_INSTANCE' &&
      checkNearProc.allowed &&
      checkNearProc.level === 'near' &&
      checkDistinctProc.allowed &&
      checkDistinctProc.level === 'unique';
    results.push({
      id: 'T37',
      suite: 'integration',
      title: 'Diversidade real (parâmetro cosmético vs. família procedimental)',
      objective:
        'Bloquear duplicata matemática com preço cosmético diferente (pct_reverse_recovery), sinalizar near-procedure e aceitar procedimentos distintos.',
      executedInput: `pct_reverse(d=${revA.parameters.discountPct}%, P=${revA.parameters.initialPrice} vs P=${revSameDiscountDiffPrice.parameters.initialPrice}, maxStruct=2) ; pct_chain vs pct_reverse ; lcm vs gcd`,
      observedOutput: `Cosmético=${checkCosmeticExact.level}/${checkCosmeticExact.comparisonRule} | Próximo=${checkNearProc.level} | Distinto=${checkDistinctProc.level}`,
      passed,
      verificationNote: 'Impede falso negativo de repetição exata quando parâmetro não altera o raciocínio.',
    });
  }

  // T38 — Normalização de esqueleto para sintaxe de superfície (Caso D) e descritor estrutural intermediário
  {
    const skelImplicit = buildStructuralExpressionSkeleton('−3² + (−2)³ − 2(−4)² ÷ 8');
    const skelExplicit = buildStructuralExpressionSkeleton('-(3^2) + (-2)^3 - 2*(-4)^2 / 8');
    const descriptors = ALL_ARITHMETIC_TEMPLATES.map((tplId, idx) => {
      const q = buildQuestionFromTemplate({
        templateId: tplId,
        id: `Q-DESC-${idx}`,
        seedUsed: 3800 + idx,
        rng: createSeededRng(3800 + idx),
      });
      return buildProblemStructureDescriptor(q);
    });
    const revDesc = descriptors.find((d) => d.specKind === 'pct_reverse_recovery');
    const passed =
      skelImplicit === skelExplicit &&
      descriptors.length === ALL_ARITHMETIC_TEMPLATES.length &&
      descriptors.every((d) => d.operationsSignature.length > 0 && d.trapMechanism.length > 0) &&
      Boolean(revDesc?.cosmeticParamKeys.includes('initialPrice'));
    results.push({
      id: 'T38',
      suite: 'unit',
      title: 'Normalização de esqueleto de superfície e descritor estrutural',
      objective:
        'Igualar esqueletos com multiplicação implícita/parênteses redundantes e derivar descritores formais para todos os 18 moldes.',
      executedInput: '"−3² + (−2)³ − 2(−4)² ÷ 8" vs. "-(3^2) + (-2)^3 - 2*(-4)^2 / 8" + 18 moldes',
      observedOutput: `Esqueletos iguais (${skelImplicit === skelExplicit ? 'Sim' : 'Não'}: "${skelImplicit}") | Descritores válidos: ${descriptors.length}/18`,
      passed,
      verificationNote: 'Reduz falsos negativos de formatação superficial sem quebrar compatibilidade.',
    });
  }

  // T39 — Fidelidade racional dos distratores (TPL_RATIO_SHIFT) e zero vazamento de dica (TPL_PCT_REVERSE_RECOVERY)
  {
    let ratioExactMatches = 0;
    let ratioChecked = 0;
    const seenRatio = new Set<string>();
    for (let s = 1; s <= 120; s++) {
      const q = buildQuestionFromTemplate({
        templateId: 'TPL_RATIO_SHIFT',
        id: `Q-RS-${s}`,
        seedUsed: s,
        rng: createSeededRng(s * 97),
      });
      const key = JSON.stringify(q.parameters);
      if (seenRatio.has(key)) continue;
      seenRatio.add(key);
      ratioChecked++;
      if (q.spec.kind === 'ratio_shift_add_second') {
        const expectedErr = new Rational(
          q.spec.totalInitial * q.spec.r2B,
          q.spec.r2A + q.spec.r2B
        )
          .sub(new Rational(q.spec.totalInitial * q.spec.r1B, q.spec.r1A + q.spec.r1B))
          .abs();
        const opt = q.options.find((o) => o.errorCode === 'ERR-RAZAO-TOTAL-FIXO');
        const parsed = opt ? parseOptionValue(opt.text) : null;
        if (parsed && parsed.rational.equals(expectedErr) && parsed.unit === 'litros') {
          ratioExactMatches++;
        }
      }
    }

    let hintLeaks = 0;
    for (let s = 1; s <= 80; s++) {
      const q = buildQuestionFromTemplate({
        templateId: 'TPL_PCT_REVERSE_RECOVERY',
        id: `Q-HL-${s}`,
        seedUsed: s,
        rng: createSeededRng(s * 53),
      });
      const audit = validateSingleQuestion(q);
      if (audit.issues.some((i) => i.code === 'VAZAMENTO_RESPOSTA_DICA')) {
        hintLeaks++;
      }
    }

    const passed = ratioChecked >= 6 && ratioExactMatches === ratioChecked && hintLeaks === 0;
    results.push({
      id: 'T39',
      suite: 'integration',
      title: 'Fidelidade exata de distratores e zero vazamento de resposta na dica',
      objective:
        'Garantir ausência de arredondamento silencioso em ERR-RAZAO-TOTAL-FIXO e eliminar vazamento de "100%" na dica de recomposição percentual.',
      executedInput: '6 variantes de TPL_RATIO_SHIFT + 80 seeds de TPL_PCT_REVERSE_RECOVERY',
      observedOutput: `TPL_RATIO_SHIFT exato: ${ratioExactMatches}/${ratioChecked} | Vazamentos de dica em TPL_PCT_REVERSE_RECOVERY: ${hintLeaks}/80`,
      passed,
      verificationNote: 'Regressão dos defeitos confirmados na auditoria de segunda ordem.',
    });
  }

  // T40 — Propriedades metamórficas: invariância por escala proporcional e permutação de alternativas
  {
    const wm1 = independentSolve({
      kind: 'weighted_mean',
      n1: 12,
      mean1Num: 15,
      mean1Den: 2,
      n2: 18,
      mean2Num: 9,
      mean2Den: 1,
    });
    const wm2 = independentSolve({
      kind: 'weighted_mean',
      n1: 36,
      mean1Num: 15,
      mean1Den: 2,
      n2: 54,
      mean2Num: 9,
      mean2Den: 1,
    });
    const sp1 = independentSolve({
      kind: 'avg_speed_unequal',
      dist1: 60,
      speed1: 30,
      dist2: 180,
      speed2: 60,
    });
    const sp2 = independentSolve({
      kind: 'avg_speed_unequal',
      dist1: 180,
      speed1: 30,
      dist2: 540,
      speed2: 60,
    });
    const spDouble = independentSolve({
      kind: 'avg_speed_unequal',
      dist1: 60,
      speed1: 60,
      dist2: 180,
      speed2: 120,
    });
    const rs1 = independentSolve({
      kind: 'ratio_shift_add_second',
      totalInitial: 60,
      r1A: 2,
      r1B: 3,
      r2A: 1,
      r2B: 2,
    });
    const rs2 = independentSolve({
      kind: 'ratio_shift_add_second',
      totalInitial: 180,
      r1A: 2,
      r1B: 3,
      r2A: 1,
      r2B: 2,
    });
    const ip1 = independentSolve({
      kind: 'inverse_prop_work',
      initialWorkers: 4,
      plannedDays: 15,
      daysWorkedBeforeChange: 3,
      workersAdded: 2,
    });
    const ip2 = independentSolve({
      kind: 'inverse_prop_work',
      initialWorkers: 12,
      plannedDays: 15,
      daysWorkedBeforeChange: 3,
      workersAdded: 6,
    });

    const qBase = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-PERM-40',
      seedUsed: 4040,
      rng: createSeededRng(4040),
    });
    const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
    const permIndices: number[][] = [];
    const buildPerms = (arr: number[], l = 0) => {
      if (l === arr.length) {
        permIndices.push([...arr]);
        return;
      }
      for (let i = l; i < arr.length; i++) {
        [arr[l], arr[i]] = [arr[i], arr[l]];
        buildPerms(arr, l + 1);
        [arr[l], arr[i]] = [arr[i], arr[l]];
      }
    };
    buildPerms([0, 1, 2, 3]);
    let permPassed = 0;
    for (const p of permIndices) {
      const reordered: MathQuestion = {
        ...qBase,
        options: p.map((origIdx, newIdx) => ({ ...qBase.options[origIdx], letter: letters[newIdx] })),
      };
      const r = validateSingleQuestion(reordered);
      if (r.approved && r.independentAnswer === qBase.correctAnswer) permPassed++;
    }

    const scaleOk =
      wm1.canonicalRational.equals(wm2.canonicalRational) &&
      sp1.canonicalRational.equals(sp2.canonicalRational) &&
      spDouble.canonicalRational.equals(sp1.canonicalRational.mul(new Rational(2))) &&
      rs2.canonicalRational.equals(rs1.canonicalRational.mul(new Rational(3))) &&
      ip1.canonicalRational.equals(ip2.canonicalRational);
    const passed = scaleOk && permPassed === 24;
    results.push({
      id: 'T40',
      suite: 'property',
      title: 'Propriedades metamórficas (escala proporcional e 24 permutações)',
      objective:
        'Verificar invariância/homogeneidade sob escala de parâmetros em 4 modelos e invariância total sob as 24 permutações de alternativas.',
      executedInput: 'Escala ×3 em weighted_mean, avg_speed, ratio_shift, inverse_prop + 24 permutações de A–D',
      observedOutput: `Invariâncias de escala: ${scaleOk ? 'OK (5/5)' : 'FALHOU'} | Permutações A–D aprovadas: ${permPassed}/24`,
      passed,
      verificationNote: 'Testes metamórficos validam propriedades estruturais independentes de valores fixos.',
    });
  }

  // T41 — Coerência entre metadados declarados no registro (registry.ts) e níveis reais das rubricas
  {
    let alignedCount = 0;
    const mismatches: string[] = [];
    for (let i = 0; i < ALL_ARITHMETIC_TEMPLATES.length; i++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[i];
      const desc = getTemplateDescriptor(tplId);
      const q = buildQuestionFromTemplate({
        templateId: tplId,
        id: `Q-COV-${i}`,
        seedUsed: 4100 + i,
        rng: createSeededRng(4100 + i),
      });
      const audit = validateSingleQuestion(q);
      const mathOk = desc.supportedMathDifficulties.includes(audit.difficultyEvaluation.estimated);
      const trapOk = desc.supportedTrapDifficulties.includes(audit.trapValidation.estimatedSubtlety);
      if (mathOk && trapOk) {
        alignedCount++;
      } else {
        mismatches.push(
          `${tplId}(m:${audit.difficultyEvaluation.estimated}∉${JSON.stringify(desc.supportedMathDifficulties)},t:${audit.trapValidation.estimatedSubtlety}∉${JSON.stringify(desc.supportedTrapDifficulties)})`
        );
      }
    }
    const cov = getArithmeticCoverageMatrix();
    const matrixHonest =
      cov.mathDifficultyCounts[3] === 16 &&
      cov.mathDifficultyCounts[4] === 2 &&
      cov.unsupportedMathLevels.join(',') === '1,2,5' &&
      cov.trapDifficultyCounts[4] === 18 &&
      cov.unsupportedTrapLevels.join(',') === '0,1,2,3,5';
    const passed = alignedCount === ALL_ARITHMETIC_TEMPLATES.length && matrixHonest;
    results.push({
      id: 'T41',
      suite: 'integration',
      title: 'Coerência entre cobertura declarada no registro e rubricas reais',
      objective:
        'Confirmar que supportedMathDifficulties/supportedTrapDifficulties de cada molde correspondem às rubricas e expõem níveis não suportados.',
      executedInput: 'Varredura nos 18 moldes + getArithmeticCoverageMatrix()',
      observedOutput: `Alinhados: ${alignedCount}/18 | Mat.: 3/5=${cov.mathDifficultyCounts[3]}, 4/5=${cov.mathDifficultyCounts[4]} (sem suporte: ${cov.unsupportedMathLevels.join(',')}) | Armad.: 4/5=${cov.trapDifficultyCounts[4]}${mismatches.length ? ` | Diverg.: ${mismatches.join('; ')}` : ''}`,
      passed,
      verificationNote: 'Evita prometer cobertura de níveis 1–5 que o catálogo atual não implementa.',
    });
  }

  // T42 — Contadores separados de diversidade multi-nível no relatório do lote
  {
    const b10 = runControlledBatch({
      targetCount: 10,
      seed: 202601,
      allowDifficultyFlexibility: true,
    });
    const b50 = runStress50Batch(202650);
    const checkLevels = (rep: ReturnType<typeof runControlledBatch>) => {
      const s = rep.similarity;
      return (
        typeof s.uniqueInstancesCount === 'number' &&
        typeof s.distinctProceduresCount === 'number' &&
        typeof s.distinctConceptsCount === 'number' &&
        s.uniqueInstancesCount === rep.summary.approvedCount &&
        s.distinctProceduresCount <= s.distinctStructuresCount &&
        s.distinctStructuresCount <= s.uniqueInstancesCount &&
        s.distinctConceptsCount === rep.conceptDistribution.length
      );
    };
    const ok10 = checkLevels(b10);
    const ok50 = checkLevels(b50);
    const passed = ok10 && ok50 && (b50.similarity.distinctProceduresCount ?? 0) === 14;
    results.push({
      id: 'T42',
      suite: 'batch',
      title: 'Separação explícita de níveis de diversidade (instância/estrutura/procedimento/conceito)',
      objective:
        'Garantir que o relatório de lote distingue instâncias, estruturas, procedimentos e conceitos sem colapsar em índice único.',
      executedInput: 'Lote 10q (seed 202601) e Lote 50q (seed 202650)',
      observedOutput: `10q: ${b10.similarity.uniqueInstancesCount}/${b10.similarity.distinctStructuresCount}/${b10.similarity.distinctProceduresCount}/${b10.similarity.distinctConceptsCount} | 50q: ${b50.similarity.uniqueInstancesCount}/${b50.similarity.distinctStructuresCount}/${b50.similarity.distinctProceduresCount}/${b50.similarity.distinctConceptsCount}`,
      passed,
      verificationNote: 'Torna visível a diferença entre variação de parâmetros e diversidade estrutural/procedimental.',
    });
  }

  // T43 — Fase 1 (Mutação): enunciado sem relação, troca cruzada entre moldes e número alterado no enunciado
  {
    const samples = ALL_ARITHMETIC_TEMPLATES.map((tplId, idx) =>
      buildQuestionFromTemplate({
        templateId: tplId,
        id: `Q-F1-T43-${idx}`,
        seedUsed: 4300 + idx,
        rng: createSeededRng(4300 + idx),
      })
    );
    let unrelatedRejected = 0;
    let swappedRejected = 0;
    for (let i = 0; i < samples.length; i++) {
      const q = samples[i];
      const rUnrelated = validateSingleQuestion({
        ...q,
        statement:
          'Qual é a capital administrativa da França considerando a geografia europeia contemporânea?',
      });
      if (!rUnrelated.approved && !rUnrelated.statementIntegrity.verified) unrelatedRejected++;

      const other = samples[(i + 1) % samples.length];
      const rSwap = validateSingleQuestion({ ...q, statement: other.statement });
      if (!rSwap.approved && !rSwap.statementIntegrity.verified) swappedRejected++;
    }

    const revQ = samples.find((q) => q.templateId === 'TPL_PCT_REVERSE_RECOVERY')!;
    const numMut = validateSingleQuestion({
      ...revQ,
      statement: revQ.statement.replace(/\d+%/, '99%'),
    });
    const numMutRejected =
      !numMut.approved &&
      !numMut.statementIntegrity.verified &&
      numMut.issues.some((i) => i.code === 'ENUNCIADO_OPERACAO_INCOMPATIVEL' || i.code === 'ENUNCIADO_DIVERGE_MODELO');

    const passed =
      unrelatedRejected === samples.length &&
      swappedRejected === samples.length &&
      numMutRejected;
    results.push({
      id: 'T43',
      suite: 'integration',
      title: 'Fase 1: bloqueio de enunciado sem relação, trocado ou com número adulterado',
      objective:
        'Garantir que o validador rejeita enunciados desconectados do spec, trocados entre moldes ou com número alterado sem alterar o spec.',
      executedInput: '18 enunciados sem relação + 18 trocas cruzadas entre moldes + desconto alterado para 99% em TPL_PCT_REVERSE_RECOVERY',
      observedOutput: `Sem relação rejeitados: ${unrelatedRejected}/${samples.length} | Trocas cruzadas rejeitadas: ${swappedRejected}/${samples.length} | Número adulterado rejeitado: ${numMutRejected ? 'Sim' : 'Não'} (nota=${numMut.rubric.total}/100)`,
      passed,
      verificationNote: 'Estágio B2 extrai números e expressões diretamente do enunciado e confronta com spec.',
    });
  }

  // T44 — Fase 1 (Mutação): troca de operação, sinal, sentido e pergunta-alvo no enunciado
  {
    const byTpl = new Map(
      ALL_ARITHMETIC_TEMPLATES.map((tplId, idx) => [
        tplId,
        buildQuestionFromTemplate({
          templateId: tplId,
          id: `Q-F1-T44-${idx}`,
          seedUsed: 4400 + idx,
          rng: createSeededRng(4400 + idx),
        }),
      ])
    );
    const opMutations: Array<[string, MathQuestion]> = [
      [
        'desconto->acréscimo',
        {
          ...byTpl.get('TPL_PCT_REVERSE_RECOVERY')!,
          statement: byTpl.get('TPL_PCT_REVERSE_RECOVERY')!.statement.replace('desconto', 'acréscimo'),
        },
      ],
      [
        'aumento->redução',
        {
          ...byTpl.get('TPL_PCT_CHAIN')!,
          statement: byTpl.get('TPL_PCT_CHAIN')!.statement.replace('um aumento de', 'uma redução de'),
        },
      ],
      [
        'sinal_potência',
        {
          ...byTpl.get('TPL_SIGNED_POWERS')!,
          statement: byTpl.get('TPL_SIGNED_POWERS')!.statement.replace(': −', ': (−'),
        },
      ],
      [
        'sinal_módulo_externo',
        {
          ...byTpl.get('TPL_ABS_NESTED')!,
          statement: byTpl.get('TPL_ABS_NESTED')!.statement.replace(': −|', ': +|'),
        },
      ],
      [
        'sinal_radical',
        {
          ...byTpl.get('TPL_RADICAL_SUM_TRAP')!,
          statement: byTpl.get('TPL_RADICAL_SUM_TRAP')!.statement.replace(') − √(', ') + √('),
        },
      ],
      [
        'sinal_temperatura',
        {
          ...byTpl.get('TPL_SIGNED_TEMP_DELTA')!,
          statement: byTpl.get('TPL_SIGNED_TEMP_DELTA')!.statement.replace('de −', 'de +'),
        },
      ],
      [
        'sinal_modular',
        {
          ...byTpl.get('TPL_MODULAR_NEG')!,
          statement: byTpl.get('TPL_MODULAR_NEG')!.statement.replace('n − ', 'n + '),
        },
      ],
      [
        'somado->subtraído',
        {
          ...byTpl.get('TPL_DIVISIBILITY_DIGIT')!,
          statement: byTpl.get('TPL_DIVISIBILITY_DIGIT')!.statement.replace('somado', 'subtraído'),
        },
      ],
      [
        'adicionados->removidos',
        {
          ...byTpl.get('TPL_RATIO_SHIFT')!,
          statement: byTpl.get('TPL_RATIO_SHIFT')!.statement.replace('adicionados', 'removidos'),
        },
      ],
      [
        'reforço->retirada',
        {
          ...byTpl.get('TPL_INVERSE_PROP_WORK')!,
          statement: byTpl
            .get('TPL_INVERSE_PROP_WORK')!
            .statement.replace('entraram em operação mais', 'foram retiradas'),
        },
      ],
      [
        'itens_por_kit->quantos_kits',
        {
          ...byTpl.get('TPL_GCD_KITS')!,
          statement: byTpl
            .get('TPL_GCD_KITS')!
            .statement.replace(/Quantos itens.*\?/, 'Quantos kits idênticos serão formados?'),
        },
      ],
      [
        'descartar->adicionar',
        {
          ...byTpl.get('TPL_MEAN_REMOVAL')!,
          statement: byTpl.get('TPL_MEAN_REMOVAL')!.statement.replace('descartar', 'adicionar'),
        },
      ],
      [
        'sobram->faltam',
        {
          ...byTpl.get('TPL_LCM_REMAINDER')!,
          statement: byTpl.get('TPL_LCM_REMAINDER')!.statement.replace(/sobram/g, 'faltam'),
        },
      ],
      [
        'arredondamento_omitido',
        {
          ...byTpl.get('TPL_DECIMAL_ROUNDING')!,
          statement: byTpl.get('TPL_DECIMAL_ROUNDING')!.statement.replace(/Arredonde.*$/, ''),
        },
      ],
    ];
    const escaped: string[] = [];
    for (const [label, mutated] of opMutations) {
      const r = validateSingleQuestion(mutated);
      if (r.approved || r.statementIntegrity.verified) escaped.push(label);
    }
    const passed = escaped.length === 0;
    results.push({
      id: 'T44',
      suite: 'integration',
      title: 'Fase 1: bloqueio de mutações de operação, sinal, sentido e pergunta-alvo',
      objective:
        'Garantir que trocas semânticas/operacionais no enunciado (sinais, direções, grandezas pedidas, regras) reprovam a questão.',
      executedInput: `${opMutations.length} mutações cirúrgicas em 14 moldes distintos`,
      observedOutput: `Rejeitadas: ${opMutations.length - escaped.length}/${opMutations.length}${escaped.length ? ` | Escaparam: ${escaped.join(', ')}` : ' (zero escapes)'}`,
      passed,
      verificationNote: 'Valida operações, sinais, unidades e pergunta-alvo diretamente a partir do texto apresentado ao aluno.',
    });
  }

  // T45 — Fase 1 (Mutação): inconsistência em stepByStep, mathRepresentation, parameters, spec e unidade das opções
  {
    const revQ = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_REVERSE_RECOVERY',
      id: 'Q-F1-T45-REV',
      seedUsed: 4501,
      rng: createSeededRng(4501),
    });
    const speedQ = buildQuestionFromTemplate({
      templateId: 'TPL_AVG_SPEED_UNEQUAL',
      id: 'Q-F1-T45-SPD',
      seedUsed: 4502,
      rng: createSeededRng(4502),
    });
    const chainQ = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-F1-T45-CHN',
      seedUsed: 4503,
      rng: createSeededRng(4503),
    });

    const wrongFinalStep = [...revQ.stepByStep];
    wrongFinalStep[wrongFinalStep.length - 1] = 'Em porcentagem: 999%.';

    const checks: Array<[string, ReturnType<typeof validateSingleQuestion>]> = [
      ['stepByStep_conclusao_errada', validateSingleQuestion({ ...revQ, stepByStep: wrongFinalStep })],
      [
        'stepByStep_generico_sem_params',
        validateSingleQuestion({
          ...revQ,
          stepByStep: ['Efetue o cálculo genérico.', `Em porcentagem: ${revQ.correctAnswer}.`],
        }),
      ],
      ['mathRepresentation_adulterada', validateSingleQuestion({ ...revQ, mathRepresentation: 'x% = 999 / 1' })],
      [
        'parameters_dessincronizado',
        validateSingleQuestion({ ...chainQ, parameters: { ...chainQ.parameters, pct1: 99 } }),
      ],
      [
        'spec_alterado_sem_enunciado',
        validateSingleQuestion({
          ...revQ,
          spec: { kind: 'pct_reverse_recovery', initialPrice: 999, discountPct: 50 },
        }),
      ],
      [
        'unidade_divergente_em_distrator',
        validateSingleQuestion({
          ...speedQ,
          options: speedQ.options.map((o) =>
            !o.isCorrect && o.errorCode === 'ERR-VEL-ARITMETICA'
              ? { ...o, text: o.text.replace('km/h', 'km') }
              : o
          ),
        }),
      ],
    ];

    const escaped = checks.filter(([, r]) => r.approved || r.statementIntegrity.verified).map(([k]) => k);
    const passed = escaped.length === 0;
    results.push({
      id: 'T45',
      suite: 'integration',
      title: 'Fase 1: bloqueio de divergências em stepByStep, mathRepresentation, parameters, spec e unidades',
      objective:
        'Confirmar rejeição crítica quando resolução, representação matemática, metadados, spec ou unidades das alternativas divergem.',
      executedInput: `${checks.length} mutações estruturais (stepByStep errado/genérico, mathRepresentation, parameters, spec, unidade)`,
      observedOutput: `Rejeitadas: ${checks.length - escaped.length}/${checks.length}${escaped.length ? ` | Escaparam: ${escaped.join(', ')}` : ' (zero escapes)'}`,
      passed,
      verificationNote: 'Fecha brechas entre metadados internos, resolução exibida e alternativas apresentadas.',
    });
  }

  // T46 — Fase 1 (Regressão positiva): 0 falsos positivos nos 18 moldes genuínos (180 instâncias)
  {
    let totalChecked = 0;
    let totalVerified = 0;
    const failedTpls: string[] = [];
    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      for (let s = 1; s <= 10; s++) {
        totalChecked++;
        const q = buildQuestionFromTemplate({
          templateId: tplId,
          id: `Q-F1-T46-${t}-${s}`,
          seedUsed: 4600 + t * 20 + s,
          rng: createSeededRng(4600 + t * 20 + s),
        });
        const audit = validateSingleQuestion(q);
        if (audit.statementIntegrity.verified) {
          totalVerified++;
        } else {
          failedTpls.push(`${tplId}(s=${s}): ${audit.statementIntegrity.summary}`);
        }
      }
    }
    const passed = totalVerified === totalChecked;
    results.push({
      id: 'T46',
      suite: 'property',
      title: 'Fase 1: zero falsos positivos de integridade nos 18 moldes (180 instâncias)',
      objective:
        'Confirmar que todas as instâncias genuínas geradas pelos 18 moldes passam na verificação enunciado ↔ modelo.',
      executedInput: '18 moldes × 10 sementes = 180 instâncias genuínas',
      observedOutput: `Integridade verificada: ${totalVerified}/${totalChecked}${failedTpls.length ? ` | Falhas: ${failedTpls.slice(0, 2).join(' ; ')}` : ''}`,
      passed,
      verificationNote: 'Garante alta especificidade do validador de integridade sem bloquear questões válidas.',
    });
  }

  // T47 — Fase 2 (Mutação): distrator secundário com valor adulterado, código desconhecido ou código duplicado
  {
    let totalMut = 0;
    const escaped: string[] = [];
    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      const base = buildQuestionFromTemplate({
        templateId: tplId,
        id: `Q-F2-T47-${t}`,
        seedUsed: 4700 + t * 13,
        rng: createSeededRng(4700 + t * 13),
      });
      const dIdxs = base.options
        .map((o, i) => ({ o, i }))
        .filter((x) => !x.o.isCorrect)
        .map((x) => x.i);
      const secIdx = dIdxs[1];

      const variants: Array<[string, MathQuestion]> = [
        [
          `valor:${tplId}`,
          {
            ...base,
            options: base.options.map((o, i) => (i === secIdx ? { ...o, text: '999999' } : o)),
          },
        ],
        [
          `codigo_desconhecido:${tplId}`,
          {
            ...base,
            options: base.options.map((o, i) =>
              i === secIdx ? { ...o, errorCode: 'ERR-MODELO-INEXISTENTE' } : o
            ),
          },
        ],
        [
          `codigo_duplicado:${tplId}`,
          {
            ...base,
            options: base.options.map((o, i) =>
              i === secIdx ? { ...o, errorCode: base.options[dIdxs[0]].errorCode } : o
            ),
          },
        ],
      ];

      for (const [label, mutated] of variants) {
        totalMut++;
        const audit = validateSingleQuestion(mutated);
        if (audit.approved || audit.distractorAudit.allVerified) {
          escaped.push(label);
        }
      }
    }
    const passed = escaped.length === 0;
    results.push({
      id: 'T47',
      suite: 'integration',
      title: 'Fase 2: bloqueio de valor arbitrário, código desconhecido e código duplicado em distratores secundários',
      objective:
        'Garantir que TODOS os distratores (não apenas a armadilha principal) sejam comprovados por modelo de erro executável.',
      executedInput: `18 moldes × 3 mutações no distrator secundário = ${totalMut} casos`,
      observedOutput: `Rejeitados: ${totalMut - escaped.length}/${totalMut}${escaped.length ? ` | Escaparam: ${escaped.slice(0, 3).join(', ')}` : ' (zero escapes)'}`,
      passed,
      verificationNote: 'Impede distratores inventados, desalinhados com spec ou com errorCode repetido.',
    });
  }

  // T48 — Fase 2 (Mutação): simulatedErrorRoute incorreta, desconectada ou não executável
  {
    let totalMut = 0;
    const escaped: string[] = [];
    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      const base = buildQuestionFromTemplate({
        templateId: tplId,
        id: `Q-F2-T48-${t}`,
        seedUsed: 4800 + t * 17,
        rng: createSeededRng(4800 + t * 17),
      });
      const dIdxs = base.options
        .map((o, i) => ({ o, i }))
        .filter((x) => !x.o.isCorrect)
        .map((x) => x.i);
      const secIdx = dIdxs[1];

      const variants: Array<[string, MathQuestion]> = [
        [
          `rota_errada:${tplId}`,
          {
            ...base,
            options: base.options.map((o, i) =>
              i === secIdx ? { ...o, simulatedErrorRoute: '777 + 13' } : o
            ),
          },
        ],
        [
          `rota_desconectada:${tplId}`,
          {
            ...base,
            options: base.options.map((o, i) =>
              i === secIdx ? { ...o, simulatedErrorRoute: '1 + 1' } : o
            ),
          },
        ],
        [
          `rota_nao_executavel:${tplId}`,
          {
            ...base,
            options: base.options.map((o, i) =>
              i === secIdx ? { ...o, simulatedErrorRoute: 'chute aleatorio sem formula' } : o
            ),
          },
        ],
      ];

      for (const [label, mutated] of variants) {
        totalMut++;
        const audit = validateSingleQuestion(mutated);
        if (audit.approved || audit.distractorAudit.allVerified) {
          escaped.push(label);
        }
      }
    }
    const passed = escaped.length === 0;
    results.push({
      id: 'T48',
      suite: 'integration',
      title: 'Fase 2: bloqueio de simulatedErrorRoute incorreta, desconectada ou não executável',
      objective:
        'Comprovar execução independente da rota de erro de cada distrator com rejeição de fórmulas erradas, desconectadas ou texto livre.',
      executedInput: `18 moldes × 3 mutações de rota = ${totalMut} casos`,
      observedOutput: `Rejeitados: ${totalMut - escaped.length}/${totalMut}${escaped.length ? ` | Escaparam: ${escaped.slice(0, 3).join(', ')}` : ' (zero escapes)'}`,
      passed,
      verificationNote: 'Exige rota simbolicamente executável, numericamente exata e ancorada nos parâmetros do problema.',
    });
  }

  // T49 — Fase 2 (Mutação): diagnóstico pedagógico incompatível com o erro conceitual em distrator secundário
  {
    let totalMut = 0;
    const escaped: string[] = [];
    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      const base = buildQuestionFromTemplate({
        templateId: tplId,
        id: `Q-F2-T49-${t}`,
        seedUsed: 4900 + t * 19,
        rng: createSeededRng(4900 + t * 19),
      });
      const dIdxs = base.options
        .map((o, i) => ({ o, i }))
        .filter((x) => !x.o.isCorrect)
        .map((x) => x.i);
      const secIdx = dIdxs[1];

      const mutated: MathQuestion = {
        ...base,
        options: base.options.map((o, i) =>
          i === secIdx
            ? {
                ...o,
                errorDiagnosis:
                  'Somou os raios de dois círculos arbitrários sem relação com o problema.',
              }
            : o
        ),
      };
      totalMut++;
      const audit = validateSingleQuestion(mutated);
      if (audit.approved || audit.distractorAudit.allVerified) {
        escaped.push(tplId);
      }
    }
    const passed = escaped.length === 0;
    results.push({
      id: 'T49',
      suite: 'integration',
      title: 'Fase 2: bloqueio de diagnóstico pedagógico incompatível em todos os 18 moldes',
      objective:
        'Confirmar que diagnósticos desconectados do erro conceitual registrado falham na auditoria de distratores.',
      executedInput: `18 moldes × 1 diagnóstico adulterado no distrator secundário = ${totalMut} casos`,
      observedOutput: `Rejeitados: ${totalMut - escaped.length}/${totalMut}${escaped.length ? ` | Escaparam: ${escaped.join(', ')}` : ' (zero escapes)'}`,
      passed,
      verificationNote: 'Verifica aderência semântica de errorDiagnosis aos 54 modelos conceituais catalogados.',
    });
  }

  // T50 — Fase 2 (Regressão positiva + avaliador de rotas): 540 distratores genuínos verificados (0 falsos positivos)
  {
    let totalQuestions = 0;
    let totalDistractorsVerified = 0;
    let totalDistractors = 0;
    const failedCases: string[] = [];

    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      for (let s = 1; s <= 10; s++) {
        totalQuestions++;
        const q = buildQuestionFromTemplate({
          templateId: tplId,
          id: `Q-F2-T50-${t}-${s}`,
          seedUsed: 5000 + t * 23 + s,
          rng: createSeededRng(5000 + t * 23 + s),
        });
        const audit = validateSingleQuestion(q);
        totalDistractors += audit.distractorAudit.totalDistractors;
        totalDistractorsVerified += audit.distractorAudit.verifiedCount;
        if (!audit.distractorAudit.allVerified) {
          failedCases.push(`${tplId}(s=${s}): ${audit.distractorAudit.summary}`);
        }
      }
    }

    const exprChecksOk =
      evaluateErrorRouteExpression('MMC(9,12)').value.toFractionString() === '36' &&
      evaluateErrorRouteExpression('MDC(36, 48)').value.toFractionString() === '12' &&
      evaluateErrorRouteExpression('(-17) mod 5').value.toFractionString() === '3' &&
      evaluateErrorRouteExpression('truncar(100 / 3, 2)').value.toFractionString() === '3333/100' &&
      evaluateErrorRouteExpression('arredondar(100 / 3, 2)').value.toFractionString() === '3333/100' &&
      evaluateErrorRouteExpression('arredondar(2 / 3, 2)').value.toFractionString() === '67/100' &&
      evaluateErrorRouteExpression('√(144)').value.toFractionString() === '12' &&
      evaluateErrorRouteExpression('5,5 + 2,25').value.toFractionString() === '31/4';

    const passed =
      totalDistractors === totalQuestions * 3 &&
      totalDistractorsVerified === totalDistractors &&
      failedCases.length === 0 &&
      exprChecksOk;

    results.push({
      id: 'T50',
      suite: 'property',
      title: 'Fase 2: comprovação executável de 540 distratores genuínos e avaliador de rotas',
      objective:
        'Garantir 0 falsos positivos nos 18 moldes (180 questões / 540 distratores) e exatidão do avaliador determinístico de rotas.',
      executedInput: '18 moldes × 10 sementes (540 distratores) + 8 expressões exatas (MMC, MDC, mod, truncar, arredondar, √, decimais PT-BR)',
      observedOutput: `Distratores verificados: ${totalDistractorsVerified}/${totalDistractors} | Avaliador de rotas: ${exprChecksOk ? 'OK (8/8)' : 'FALHOU'}${failedCases.length ? ` | Falhas: ${failedCases[0]}` : ''}`,
      passed,
      verificationNote: 'Confirma execução integral em BigInt Rational sem falsos positivos em instâncias válidas.',
    });
  }

  // T51 — Fase 3: bloqueio explícito de níveis sem cobertura (zero substituição silenciosa)
  {
    const unsupportedConfigs: Array<{ label: string; math: number; trap: number; flex: boolean }> = [
      { label: 'mat=1,arm=4,estrito', math: 1, trap: 4, flex: false },
      { label: 'mat=2,arm=4,estrito', math: 2, trap: 4, flex: false },
      { label: 'mat=2,arm=4,flex', math: 2, trap: 4, flex: true },
      { label: 'mat=5,arm=4,estrito', math: 5, trap: 4, flex: false },
      { label: 'mat=5,arm=4,flex', math: 5, trap: 4, flex: true },
      { label: 'mat=3,arm=0,estrito', math: 3, trap: 0, flex: false },
      { label: 'mat=3,arm=2,flex', math: 3, trap: 2, flex: true },
      { label: 'mat=3,arm=5,flex', math: 3, trap: 5, flex: true },
    ];
    const leaked: string[] = [];
    for (const c of unsupportedConfigs) {
      const rep = runControlledBatch({
        targetCount: 5,
        seed: 5100,
        requestedMathDifficulty: c.math,
        requestedTrapDifficulty: c.trap,
        allowDifficultyFlexibility: c.flex,
      });
      const blockedCleanly =
        !rep.configValid &&
        rep.configError !== null &&
        rep.configError.includes('sem cobertura') &&
        !rep.summary.batchApproved &&
        rep.summary.totalAttempts === 0 &&
        rep.summary.approvedCount === 0 &&
        rep.invariantChecks.every((inv) => inv.passed);
      if (!blockedCleanly) leaked.push(c.label);
    }
    const passed = leaked.length === 0;
    results.push({
      id: 'T51',
      suite: 'batch',
      title: 'Fase 3: bloqueio imediato de níveis sem cobertura (sem substituição silenciosa)',
      objective:
        'Confirmar que solicitar Matemática 1/2/5 ou Armadilha 0/1/2/3/5 falha explicitamente com 0 tentativas, mesmo com flexibilidade ativada.',
      executedInput: `${unsupportedConfigs.length} combinações sem cobertura (estrito e flexível)`,
      observedOutput: `Bloqueadas explicitamente: ${unsupportedConfigs.length - leaked.length}/${unsupportedConfigs.length}${leaked.length ? ` | Vazaram: ${leaked.join(', ')}` : ' (0 tentativas desperdiçadas)'}`,
      passed,
      verificationNote: 'Elimina substituição silenciosa de níveis não suportados por questões de 3/5.',
    });
  }

  // T52 — Fase 3: modo estrito 3/5 e 4/5 sem infiltração + bloqueio por capacidade estrutural
  {
    const strict3 = runControlledBatch({
      targetCount: 10,
      seed: 5201,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      maxStructuralPerTemplate: 1,
      allowDifficultyFlexibility: false,
    });
    const strict4 = runControlledBatch({
      targetCount: 2,
      seed: 5202,
      requestedMathDifficulty: 4,
      requestedTrapDifficulty: 4,
      maxStructuralPerTemplate: 1,
      allowDifficultyFlexibility: false,
    });
    const overCap4 = runControlledBatch({
      targetCount: 10,
      seed: 5203,
      requestedMathDifficulty: 4,
      requestedTrapDifficulty: 4,
      maxStructuralPerTemplate: 1,
      allowDifficultyFlexibility: false,
    });

    const all3Exact =
      strict3.summary.batchApproved &&
      strict3.items.length === 10 &&
      strict3.config.eligibleTemplateCount === 16 &&
      strict3.items.every(
        (it) =>
          it.difficultyEvaluation.estimated === 3 &&
          it.trapValidation.estimatedSubtlety === 4
      );
    const all4Exact =
      strict4.summary.batchApproved &&
      strict4.items.length === 2 &&
      strict4.config.eligibleTemplateCount === 2 &&
      strict4.items.every(
        (it) =>
          it.difficultyEvaluation.estimated === 4 &&
          it.trapValidation.estimatedSubtlety === 4
      );
    const overCapBlocked =
      !overCap4.configValid &&
      (overCap4.configError ?? '').includes('Capacidade estrutural insuficiente') &&
      overCap4.summary.totalAttempts === 0 &&
      !overCap4.summary.batchApproved;

    const passed = all3Exact && all4Exact && overCapBlocked;
    results.push({
      id: 'T52',
      suite: 'batch',
      title: 'Fase 3: aderência estrita em 3/5 (16 moldes) e 4/5 (2 moldes) e teto de capacidade',
      objective:
        'Garantir que lotes estritos 3/5 e 4/5 só usam moldes compatíveis e bloqueiam pedidos acima da capacidade estrutural.',
      executedInput: 'Lote 10q em 3/5 + lote 2q em 4/5 + pedido excedente 10q em 4/5 (teto 1/molde)',
      observedOutput: `Estrito 3/5: ${all3Exact ? '10/10 exatos (16 eleg.)' : 'FALHOU'} | Estrito 4/5: ${all4Exact ? '2/2 exatos (2 eleg.)' : 'FALHOU'} | Excesso 10q em 4/5 bloqueado: ${overCapBlocked ? 'Sim' : 'Não'}`,
      passed,
      verificationNote: 'Filtra a fila de moldes antes da geração e impede infiltração de níveis vizinhos no modo padrão.',
    });
  }

  // T53 — Fase 3: rejeição crítica de divergência na sutileza de armadilha
  {
    const qBase = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-F3-T53',
      seedUsed: 5301,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 2,
      rng: createSeededRng(5301),
    });
    const strictAudit = validateSingleQuestion(qBase, {
      strictDifficultyMatch: true,
      strictTrapProof: true,
    });
    const flexLargeGapAudit = validateSingleQuestion(qBase, {
      strictDifficultyMatch: false,
      strictTrapProof: true,
    });
    const hasCriticalStrict = strictAudit.issues.some(
      (i) => i.code === 'SUTILEZA_ARMADILHA_DIVERGENTE' && i.severity === 'critical'
    );
    const hasCriticalLargeGap = flexLargeGapAudit.issues.some(
      (i) => i.code === 'SUTILEZA_ARMADILHA_DIVERGENTE' && i.severity === 'critical'
    );
    const passed =
      !strictAudit.approved &&
      !flexLargeGapAudit.approved &&
      hasCriticalStrict &&
      hasCriticalLargeGap;
    results.push({
      id: 'T53',
      suite: 'integration',
      title: 'Fase 3: rejeição crítica quando sutileza da armadilha diverge do solicitado',
      objective:
        'Fechar a brecha que aprovava divergência de sutileza (solicitado 2/5 vs. validado 4/5) como mero aviso.',
      executedInput: 'TPL_PCT_CHAIN com requestedTrapDifficulty=2 (validado 4/5) em modo estrito e flexível',
      observedOutput: `Estrito aprovado=${strictAudit.approved} (crítico=${hasCriticalStrict}) | Flexível Δ≥2 aprovado=${flexLargeGapAudit.approved} (crítico=${hasCriticalLargeGap})`,
      passed,
      verificationNote: 'Alinha rigor da sutileza de armadilha ao rigor da rubrica de dificuldade matemática.',
    });
  }

  // T54 — Fase 3: especificação fechada da rubrica (0..20) e invariância ao rótulo solicitado
  {
    const sumWeights = MATH_DIFFICULTY_RUBRIC_SPEC.dimensions.reduce(
      (acc, d) => acc + d.maxPoints,
      0
    );
    let thresholdsContiguous =
      MATH_DIFFICULTY_RUBRIC_SPEC.thresholds.length === 5 &&
      MATH_DIFFICULTY_RUBRIC_SPEC.thresholds[0].minRaw === 0 &&
      MATH_DIFFICULTY_RUBRIC_SPEC.thresholds[4].maxRaw === 20;
    for (let i = 1; i < MATH_DIFFICULTY_RUBRIC_SPEC.thresholds.length; i++) {
      if (
        MATH_DIFFICULTY_RUBRIC_SPEC.thresholds[i].minRaw !==
        MATH_DIFFICULTY_RUBRIC_SPEC.thresholds[i - 1].maxRaw + 1
      ) {
        thresholdsContiguous = false;
      }
    }

    const base = buildQuestionFromTemplate({
      templateId: 'TPL_SIGNED_POWERS',
      id: 'Q-F3-T54',
      seedUsed: 5401,
      rng: createSeededRng(5401),
    });
    const estimatesAcrossRequests = [1, 2, 3, 4, 5].map(
      (req) => evaluateMathDifficultyRubric({ ...base, requestedMathDifficulty: req }).estimated
    );
    const invariantToLabel = estimatesAcrossRequests.every((e) => e === 4);
    const covCheck3 = checkDifficultySupport(3, 4, false);
    const covCheck4 = checkDifficultySupport(4, 4, false);
    const covCheck1 = checkDifficultySupport(1, 4, false);

    const passed =
      sumWeights === 20 &&
      thresholdsContiguous &&
      invariantToLabel &&
      covCheck3.supported &&
      covCheck3.maxDistinctStructures === 16 &&
      covCheck4.supported &&
      covCheck4.maxDistinctStructures === 2 &&
      !covCheck1.supported;

    results.push({
      id: 'T54',
      suite: 'property',
      title: 'Fase 3: integridade da rubrica (7 dimensões = 20 pts) e independência do rótulo solicitado',
      objective:
        'Verificar que os pesos somam 20, os limiares particionam 0..20 sem lacunas e a estimativa não copia requestedMathDifficulty.',
      executedInput: 'MATH_DIFFICULTY_RUBRIC_SPEC + TPL_SIGNED_POWERS avaliado com requestedMathDifficulty=1..5 + checkDifficultySupport',
      observedOutput: `Pesos=${sumWeights}/20 | Limiares contíguos=${thresholdsContiguous} | Estimativas p/ req 1..5=[${estimatesAcrossRequests.join(',')}] | Cobertura 3/5=${covCheck3.maxDistinctStructures}, 4/5=${covCheck4.maxDistinctStructures}, 1/5=0`,
      passed,
      verificationNote: 'Comprova rubrica estrutural heurística objetiva, inspecionável e não circular.',
    });
  }

  // T55 — Fase 4: expansão real de cardinalidade parametrizada (4.000 tentativas por molde)
  {
    const stats = getTemplateParameterSpaceStats();
    let totalObserved = 0;
    let multiparamMin = Number.POSITIVE_INFINITY;
    let reverseObserved = 0;
    const underTarget: string[] = [];

    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      const desc = getTemplateDescriptor(tplId);
      const rng = createSeededRng(55000 + t * 97);
      const seen = new Set<string>();
      for (let i = 0; i < 4000; i++) {
        const q = buildQuestionFromTemplate({
          templateId: tplId,
          id: `Q-F4-T55-${t}-${i}`,
          seedUsed: 55000 + i,
          requestedMathDifficulty: desc.supportedMathDifficulties[0],
          requestedTrapDifficulty: desc.supportedTrapDifficulties[0],
          rng,
        });
        seen.add(buildExactInstanceKey(q));
      }
      totalObserved += seen.size;
      if (tplId === 'TPL_PCT_REVERSE_RECOVERY') {
        reverseObserved = seen.size;
        if (seen.size < 10) underTarget.push(`${tplId}=${seen.size}`);
      } else {
        if (seen.size < multiparamMin) multiparamMin = seen.size;
        if (seen.size < 200) underTarget.push(`${tplId}=${seen.size}`);
      }
    }

    const catalogTotal = stats.reduce((acc, s) => acc + s.uniqueMathInstances, 0);
    const passed =
      underTarget.length === 0 &&
      multiparamMin >= 200 &&
      reverseObserved >= 10 &&
      totalObserved >= 6500;

    results.push({
      id: 'T55',
      suite: 'property',
      title: 'Fase 4: expansão de cardinalidade parametrizada (4.000 tentativas por molde)',
      objective:
        'Comprovar aumento real de instâncias matemáticas únicas (via buildExactInstanceKey, sem cosmética) nos 18 moldes.',
      executedInput: '18 moldes × 4.000 tentativas = 72.000 gerações medidas por chave matemática exata',
      observedOutput: `Instâncias únicas observadas=${totalObserved} (espaço=${catalogTotal}) | Mín. nos 17 multiparamétricos=${multiparamMin} | Reverse Recovery (teto 1D)=${reverseObserved}${underTarget.length ? ` | Abaixo: ${underTarget.join(', ')}` : ''}`,
      passed,
      verificationNote: 'Antes da Fase 4: 147 instâncias totais (5–10 em 17 moldes). TPL_PCT_REVERSE_RECOVERY mantém preço inicial fora da chave.',
    });
  }

  // T56 — Fase 4: aprovação estrita 100% sobre amostragem massiva nos espaços expandidos
  {
    let checked = 0;
    let failed = 0;
    const samplePerTpl = 60;
    const firstFailures: string[] = [];

    for (let t = 0; t < ALL_ARITHMETIC_TEMPLATES.length; t++) {
      const tplId = ALL_ARITHMETIC_TEMPLATES[t];
      const desc = getTemplateDescriptor(tplId);
      const rng = createSeededRng(56000 + t * 137);
      for (let i = 0; i < samplePerTpl; i++) {
        checked++;
        const q = buildQuestionFromTemplate({
          templateId: tplId,
          id: `Q-F4-T56-${t}-${i}`,
          seedUsed: 56000 + t * 1000 + i,
          requestedMathDifficulty: desc.supportedMathDifficulties[0],
          requestedTrapDifficulty: desc.supportedTrapDifficulties[0],
          rng,
        });
        const audit = validateSingleQuestion(q, {
          strictDifficultyMatch: true,
          strictTrapProof: true,
        });
        if (!audit.approved) {
          failed++;
          if (firstFailures.length < 3) {
            const codes = audit.issues
              .filter((iss) => iss.severity === 'critical')
              .map((iss) => iss.code)
              .join('+');
            firstFailures.push(`${tplId}#${i}(${codes})`);
          }
        }
      }
    }

    const passed = failed === 0 && checked === ALL_ARITHMETIC_TEMPLATES.length * samplePerTpl;
    results.push({
      id: 'T56',
      suite: 'property',
      title: 'Fase 4: 100% de aprovação estrita em 1.080 questões (3.240 distratores) dos espaços expandidos',
      objective:
        'Garantir zero regressões de matemática exata, integridade do enunciado, distratores executáveis e dificuldade após expansão.',
      executedInput: `18 moldes × ${samplePerTpl} amostras = ${checked} questões em modo estrito (A–F)`,
      observedOutput: `Aprovadas: ${checked - failed}/${checked} (${failed} falhas)${firstFailures.length ? ` | Ex.: ${firstFailures.join(', ')}` : ''}`,
      passed,
      verificationNote: 'Valida matemática independente, enunciado↔spec, 3 distratores executáveis por item e preservação exata do nível.',
    });
  }

  // T57 — Fase 4: redução de duplicatas exatas entre sementes distintas (10 × 10 = 100 questões)
  {
    const multi = runMultiSeedStabilitySuite();
    const passed =
      multi.totalQuestionsApproved === multi.totalQuestionsRequested &&
      multi.totalQuestionsRequested === 100 &&
      multi.deterministicReproducibilityPassed &&
      multi.crossSeedExactDuplicates <= 5;

    results.push({
      id: 'T57',
      suite: 'batch',
      title: 'Fase 4: baixa colisão exata entre sementes distintas (10 sementes × 10 questões)',
      objective:
        'Confirmar que a expansão parametrizada reduz drasticamente repetições exatas entre execuções independentes.',
      executedInput: 'runMultiSeedStabilitySuite() com 10 sementes independentes × 10 questões = 100 questões',
      observedOutput: `Aprovadas=${multi.totalQuestionsApproved}/${multi.totalQuestionsRequested} | Duplicatas exatas entre sementes=${multi.crossSeedExactDuplicates} | Reprodutibilidade=${multi.deterministicReproducibilityPassed ? 'OK' : 'FALHOU'}`,
      passed,
      verificationNote: 'Com espaços de 257–450 instâncias por molde, colisões inter-sementes caem para ≤ 5 em 100 questões.',
    });
  }

  // T58 — Fase 6 (Mutação adversarial): troca coordenada de gabarito, trapSpec falso, opções incompletas e domínio degenerado
  {
    const base = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_CHAIN',
      id: 'Q-F6-T58-BASE',
      seedUsed: 5801,
      rng: createSeededRng(5801),
    });
    const wrongOpt = base.options.find((o) => !o.isCorrect)!;
    const swappedKeyQuestion: MathQuestion = {
      ...base,
      correctAnswer: wrongOpt.text,
      options: base.options.map((o) => ({
        ...o,
        isCorrect: o.letter === wrongOpt.letter,
      })),
    };

    const fakeTrapToCorrect: MathQuestion = {
      ...base,
      trapSpec: {
        ...base.trapSpec,
        expectedWrongValue: base.correctAnswer,
      },
    };

    const missingOption: MathQuestion = {
      ...base,
      options: base.options.slice(0, 3),
    };

    const duplicateLetter: MathQuestion = {
      ...base,
      options: base.options.map((o, idx) => (idx === 1 ? { ...o, letter: base.options[0].letter } : o)),
    };

    const revBase = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_REVERSE_RECOVERY',
      id: 'Q-F6-T58-REV',
      seedUsed: 5802,
      rng: createSeededRng(5802),
    });
    const divZeroSpec: MathQuestion = {
      ...revBase,
      parameters: { ...revBase.parameters, discountPct: 100 },
      spec: { kind: 'pct_reverse_recovery', initialPrice: 400, discountPct: 100 },
    };

    const speedBase = buildQuestionFromTemplate({
      templateId: 'TPL_AVG_SPEED_UNEQUAL',
      id: 'Q-F6-T58-SPD',
      seedUsed: 5803,
      rng: createSeededRng(5803),
    });
    const zeroSpeedSpec: MathQuestion = {
      ...speedBase,
      spec: { kind: 'avg_speed_unequal', dist1: 60, speed1: 0, dist2: 120, speed2: 60 },
    };

    const lcmBase = buildQuestionFromTemplate({
      templateId: 'TPL_LCM_REMAINDER',
      id: 'Q-F6-T58-LCM',
      seedUsed: 5804,
      rng: createSeededRng(5804),
    });
    const invertedBoundsSpec: MathQuestion = {
      ...lcmBase,
      spec: { kind: 'lcm_common_remainder', d1: 12, d2: 18, rem: 5, minBound: 200, maxBound: 100 },
    };

    const cases: Array<[string, ReturnType<typeof validateSingleQuestion>]> = [
      ['gabarito_trocado_coordenado', validateSingleQuestion(swappedKeyQuestion)],
      ['trap_apontando_para_correta', validateSingleQuestion(fakeTrapToCorrect)],
      ['apenas_3_alternativas', validateSingleQuestion(missingOption)],
      ['letra_duplicada', validateSingleQuestion(duplicateLetter)],
      ['desconto_100_div_zero', validateSingleQuestion(divZeroSpec)],
      ['velocidade_zero', validateSingleQuestion(zeroSpeedSpec)],
      ['intervalo_mmc_invertido', validateSingleQuestion(invertedBoundsSpec)],
    ];

    const escaped = cases.filter(([, r]) => r.approved).map(([name]) => name);
    const passed = escaped.length === 0;
    results.push({
      id: 'T58',
      suite: 'integration',
      title: 'Fase 6 (Mutação): bloqueio de gabarito adulterado, trapSpec falso, opções corrompidas e domínio degenerado',
      objective:
        'Testar mutações adversariais coordenadas que mantêm consistência superficial interna mas violam a matemática ou a estrutura.',
      executedInput: `${cases.length} mutações adversariais (troca coordenada de gabarito, trapSpec=correta, 3 opções, letra duplicada, 3 domínios degenerados)`,
      observedOutput: `Bloqueadas: ${cases.length - escaped.length}/${cases.length}${escaped.length ? ` | Escaparam: ${escaped.join(', ')}` : ' (zero escapes)'}`,
      passed,
      verificationNote: 'Confirma defesa independente em A, B, B2, C e D contra adulterações coordenadas.',
    });
  }

  // T59 — Fase 6 (Propriedades): invariantes algébricos exatos em Rational, AST e aritmética modular (300 casos)
  {
    const rng = createSeededRng(59001);
    let checks = 0;
    let failures = 0;

    // 100 distributivity + additive/multiplicative inverse checks on Rational
    for (let i = 0; i < 100; i++) {
      const a = new Rational(randInt(rng, -40, 40) || 3, randInt(rng, 1, 29));
      const b = new Rational(randInt(rng, -40, 40) || -5, randInt(rng, 1, 29));
      const c = new Rational(randInt(rng, -40, 40) || 7, randInt(rng, 1, 29));
      checks += 3;
      if (!a.mul(b.add(c)).equals(a.mul(b).add(a.mul(c)))) failures++;
      if (!a.add(a.neg()).equals(new Rational(0))) failures++;
      if (!a.mul(new Rational(1).div(a)).equals(new Rational(1))) failures++;
    }

    // 100 AST precedence & absolute-value symmetry checks
    for (let i = 0; i < 100; i++) {
      const base = randInt(rng, 2, 12);
      const x = randInt(rng, -30, 30);
      const y = randInt(rng, -30, 30);
      checks += 2;
      const negPow = evaluateExactExpression(`-${base}^2`);
      const parenPow = evaluateExactExpression(`(-${base})^2`);
      if (!negPow.equals(new Rational(-(base * base))) || !parenPow.equals(new Rational(base * base))) {
        failures++;
      }
      const absXY = evaluateExactExpression(`|(${x}) - (${y})|`);
      const absYX = evaluateExactExpression(`|(${y}) - (${x})|`);
      if (!absXY.equals(absYX) || absXY.num < 0n) failures++;
    }

    // 100 Euclidean mod + exact decimal round-trip checks
    for (let i = 0; i < 100; i++) {
      const n = randInt(rng, -500, 500);
      const d = randInt(rng, 2, 37);
      const r = euclideanMod(n, d);
      checks += 2;
      if (!(r >= 0 && r < d && (n - r) % d === 0)) failures++;
      const pow2 = 2 ** randInt(rng, 0, 3);
      const pow5 = 5 ** randInt(rng, 0, 2);
      const term = new Rational(randInt(rng, -250, 250), pow2 * pow5);
      const reparsed = Rational.fromDecimalString(term.toDecimalPT(6, false));
      if (!term.equals(reparsed)) failures++;
    }

    const passed = failures === 0 && checks === 700;
    results.push({
      id: 'T59',
      suite: 'property',
      title: 'Fase 6 (Propriedades): 700 verificações algébricas exatas (distributividade, inversos, AST, módulo e decimal)',
      objective:
        'Comprovar invariantes matemáticos fundamentais sob geração determinística ampla sem erros de ponto flutuante.',
      executedInput: '300 instâncias × leis algébricas (distributividade, inverso, -a² vs (-a)², |x-y|=|y-x|, mod euclidiano, decimal exato)',
      observedOutput: `Invariantes satisfeitos: ${checks - failures}/${checks} (${failures} falhas)`,
      passed,
      verificationNote: 'Testa propriedades universais sobre o núcleo aritmético BigInt e o avaliador AST.',
    });
  }

  // T60 — Fase 6 (Metamórfico): relações metamórficas em 7 famílias matemáticas no solver independente
  {
    const checks: Array<[string, boolean]> = [];

    // 1. Scale invariance on pct_reverse_recovery (initialPrice * k does not change %)
    const rev1 = independentSolve({ kind: 'pct_reverse_recovery', initialPrice: 200, discountPct: 20 });
    const rev2 = independentSolve({ kind: 'pct_reverse_recovery', initialPrice: 1400, discountPct: 20 });
    checks.push(['pct_reverse_invariancia_preco', rev1.canonicalRational.equals(rev2.canonicalRational)]);

    // 2. Linear homogeneity on frac_remainder_total (remainingUnits * 3 => total * 3)
    const fr1 = independentSolve({ kind: 'frac_remainder_total', num1: 2, den1: 5, num2: 1, den2: 3, remainingUnits: 36, unitLabel: 'páginas' });
    const fr3 = independentSolve({ kind: 'frac_remainder_total', num1: 2, den1: 5, num2: 1, den2: 3, remainingUnits: 108, unitLabel: 'páginas' });
    checks.push(['frac_remainder_homogeneidade_3x', fr3.canonicalRational.equals(fr1.canonicalRational.mul(new Rational(3)))]);

    // 3. Linear homogeneity on ratio_shift_add_second (totalInitial * 4 => added * 4)
    const rs1 = independentSolve({ kind: 'ratio_shift_add_second', totalInitial: 60, r1A: 2, r1B: 3, r2A: 1, r2B: 2 });
    const rs4 = independentSolve({ kind: 'ratio_shift_add_second', totalInitial: 240, r1A: 2, r1B: 3, r2A: 1, r2B: 2 });
    checks.push(['ratio_shift_homogeneidade_4x', rs4.canonicalRational.equals(rs1.canonicalRational.mul(new Rational(4)))]);

    // 4. Scale invariance on distance & homogeneity on speed in avg_speed_unequal
    const sp1 = independentSolve({ kind: 'avg_speed_unequal', dist1: 30, speed1: 15, dist2: 90, speed2: 30 });
    const spDist2 = independentSolve({ kind: 'avg_speed_unequal', dist1: 60, speed1: 15, dist2: 180, speed2: 30 });
    const spVel2 = independentSolve({ kind: 'avg_speed_unequal', dist1: 30, speed1: 30, dist2: 90, speed2: 60 });
    checks.push(['avg_speed_invariancia_dist_2x', spDist2.canonicalRational.equals(sp1.canonicalRational)]);
    checks.push(['avg_speed_homogeneidade_vel_2x', spVel2.canonicalRational.equals(sp1.canonicalRational.mul(new Rational(2)))]);

    // 5. Translation equivariance on weighted_mean (+3 in both means => +3 in result)
    const wm1 = independentSolve({ kind: 'weighted_mean', n1: 12, mean1Num: 6, mean1Den: 1, n2: 18, mean2Num: 8, mean2Den: 1 });
    const wmShift = independentSolve({ kind: 'weighted_mean', n1: 12, mean1Num: 9, mean1Den: 1, n2: 18, mean2Num: 11, mean2Den: 1 });
    checks.push(['weighted_mean_translacao_+3', wmShift.canonicalRational.equals(wm1.canonicalRational.add(new Rational(3)))]);

    // 6. Translation equivariance on mean_removal (+5 in meanInitial & removedValue => +5 in result)
    const mr1 = independentSolve({ kind: 'mean_removal', countInitial: 8, meanInitial: 20, removedValue: 41 });
    const mrShift = independentSolve({ kind: 'mean_removal', countInitial: 8, meanInitial: 25, removedValue: 46 });
    checks.push(['mean_removal_translacao_+5', mrShift.canonicalRational.equals(mr1.canonicalRational.add(new Rational(5)))]);

    // 7. Commutativity on gcd_kits, lcm_common_remainder, divisibility_min_addition
    const gcdA = independentSolve({ kind: 'gcd_kits_items_per_kit', qty1: 84, qty2: 126 });
    const gcdB = independentSolve({ kind: 'gcd_kits_items_per_kit', qty1: 126, qty2: 84 });
    const lcmA = independentSolve({ kind: 'lcm_common_remainder', d1: 12, d2: 18, rem: 5, minBound: 100, maxBound: 140 });
    const lcmB = independentSolve({ kind: 'lcm_common_remainder', d1: 18, d2: 12, rem: 5, minBound: 100, maxBound: 140 });
    const divA = independentSolve({ kind: 'divisibility_min_addition', baseNumber: 145, div1: 6, div2: 8 });
    const divB = independentSolve({ kind: 'divisibility_min_addition', baseNumber: 145, div1: 8, div2: 6 });
    checks.push(['comutatividade_gcd_lcm_div', gcdA.canonicalRational.equals(gcdB.canonicalRational) && lcmA.canonicalRational.equals(lcmB.canonicalRational) && divA.canonicalRational.equals(divB.canonicalRational)]);

    const failedNames = checks.filter(([, ok]) => !ok).map(([n]) => n);
    const passed = failedNames.length === 0;
    results.push({
      id: 'T60',
      suite: 'property',
      title: 'Fase 6 (Metamórfico): invariância de escala, homogeneidade, translação e comutatividade em 7 famílias',
      objective:
        'Verificar que transformações matemáticas conhecidas nas entradas produzem transformações exatas previsíveis no solver independente.',
      executedInput: `${checks.length} relações metamórficas em 7 famílias (escala, homogeneidade, translação, comutatividade)`,
      observedOutput: `Relações válidas: ${checks.length - failedNames.length}/${checks.length}${failedNames.length ? ` | Falharam: ${failedNames.join(', ')}` : ''}`,
      passed,
      verificationNote: 'Testa coerência estrutural do solver sem depender apenas de casos fixos hardcoded.',
    });
  }

  // T61 — Fase 6 (Fronteiras): arredondamento half-up em empates, parser PT-BR/erros, AST limites e bordas de lote
  {
    const checks: Array<[string, boolean]> = [];

    // Exact half-up ties
    checks.push(['half_up_0.005', new Rational(5, 1000).toDecimalPT(2, false) === '0,01']);
    checks.push(['half_up_2.345', new Rational(2345, 1000).toDecimalPT(2, false) === '2,35']);
    checks.push(['half_up_-2.345', new Rational(-2345, 1000).toDecimalPT(2, false) === '−2,35']);
    checks.push(['half_up_9.995_carry', new Rational(9995, 1000).toDecimalPT(2, false) === '10,00']);

    // parseOptionValue boundary formats including PT-BR thousands separator & rejections
    const pBrlThou = parseOptionValue('R$ 1.234,50');
    const pNegUni = parseOptionValue('−12');
    const pPctNeg = parseOptionValue('Redução de 12,5%');
    const pDivZero = parseOptionValue('1/0');
    const pGarbage = parseOptionValue('abc_invalido');
    checks.push(['parse_brl_milhar', pBrlThou !== null && pBrlThou.unit === 'BRL' && pBrlThou.rational.equals(new Rational(2469, 2))]);
    checks.push(['parse_unicode_minus', pNegUni !== null && pNegUni.rational.equals(new Rational(-12))]);
    checks.push(['parse_pct_reducao', pPctNeg !== null && pPctNeg.rational.equals(new Rational(-1, 8))]);
    checks.push(['parse_rejeita_invalidos', pDivZero === null && pGarbage === null]);

    // AST boundary & error rejections
    checks.push(['ast_nested_abs', evaluateExactExpression('|-|3 - 10||').equals(new Rational(7))]);
    let divZeroThrew = false;
    let unbalancedThrew = false;
    try {
      evaluateExactExpression('10 / (5 - 5)');
    } catch (e) {
      if (e instanceof MathDomainError) divZeroThrew = true;
    }
    try {
      evaluateExactExpression('(2 + 3');
    } catch (e) {
      if (e instanceof MathDomainError) unbalancedThrew = true;
    }
    checks.push(['ast_rejeita_div0_e_paren', divZeroThrew && unbalancedThrew]);

    // Batch capacity boundaries: min=1, exact full 3/5 capacity=16, over-capacity=17 blocked
    const minBatch = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 1,
      seed: 61001,
      maxAttempts: 5,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      allowDifficultyFlexibility: false,
    });
    const fullCap16 = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 16,
      seed: 61002,
      maxAttempts: 40,
      maxStructuralPerTemplate: 1,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      allowDifficultyFlexibility: false,
    });
    const overCap17 = runControlledBatch({
      subject: 'ARITMETICA',
      targetCount: 17,
      seed: 61003,
      maxAttempts: 40,
      maxStructuralPerTemplate: 1,
      requestedMathDifficulty: 3,
      requestedTrapDifficulty: 4,
      allowDifficultyFlexibility: false,
    });
    checks.push(['lote_minimo_1q', minBatch.summary.batchApproved && minBatch.summary.approvedCount === 1]);
    checks.push(['lote_teto_exato_16q_3_5', fullCap16.summary.batchApproved && fullCap16.summary.approvedCount === 16]);
    checks.push(['lote_excesso_17q_bloqueado', !overCap17.configValid && overCap17.summary.totalAttempts === 0]);

    const failedNames = checks.filter(([, ok]) => !ok).map(([n]) => n);
    const passed = failedNames.length === 0;
    results.push({
      id: 'T61',
      suite: 'unit',
      title: 'Fase 6 (Fronteiras): empates half-up, parser PT-BR/milhar, limites AST e capacidade exata (1, 16, 17)',
      objective:
        'Verificar comportamento rigoroso em bordas numéricas, formatos de entrada, exceções de parser e teto estrutural de lotes.',
      executedInput: `${checks.length} verificações de fronteira (arredondamento, parser, AST, lotes 1/16/17)`,
      observedOutput: `Fronteiras válidas: ${checks.length - failedNames.length}/${checks.length}${failedNames.length ? ` | Falharam: ${failedNames.join(', ')}` : ''}`,
      passed,
      verificationNote: 'Inclui validação de R$ 1.234,50 corrigido no parser e teto exato de 16 moldes nativos 3/5.',
    });
  }

  // T62 — Fase 6 (Regressão histórica): blindagem permanente dos 4 bugs reais corrigidos nas Fases 1–4
  {
    // Bug Fase 1: enunciado sem relação com spec intacto
    const q1 = buildQuestionFromTemplate({
      templateId: 'TPL_PCT_REVERSE_RECOVERY',
      id: 'Q-F6-REG1',
      seedUsed: 6201,
      rng: createSeededRng(6201),
    });
    const r1 = validateSingleQuestion({
      ...q1,
      statement: 'Quanto custa um caderno escolar de capa dura em uma papelaria?',
    });
    const reg1Ok = !r1.approved && !r1.statementIntegrity.verified;

    // Bug Fase 2 (2B_route:TPL_SIGNED_TEMP_DELTA): rota '1 + 1' desconectada quando distrator = 2 °C/h
    const q2Base = buildQuestionFromTemplate({
      templateId: 'TPL_SIGNED_TEMP_DELTA',
      id: 'Q-F6-REG2',
      seedUsed: 6202,
      rng: createSeededRng(6202),
    });
    const modOptIdx = q2Base.options.findIndex((o) => o.errorCode === 'ERR-INT-DIF-MOD');
    const q2Mut: MathQuestion = {
      ...q2Base,
      options: q2Base.options.map((o, idx) =>
        idx === modOptIdx ? { ...o, simulatedErrorRoute: '1 + 1' } : o
      ),
    };
    const r2 = validateSingleQuestion(q2Mut);
    const reg2Ok = !r2.approved && !r2.distractorAudit.allVerified;

    // Bug Fase 3: pedido de nível sem cobertura (1, 2, 5) mesmo com flex=true deve bloquear sem substituição silenciosa
    const r3 = [1, 2, 5].every((lvl) => {
      const rep = runControlledBatch({
        subject: 'ARITMETICA',
        targetCount: 4,
        seed: 6200 + lvl,
        maxAttempts: 20,
        requestedMathDifficulty: lvl,
        requestedTrapDifficulty: 4,
        allowDifficultyFlexibility: true,
      });
      return !rep.configValid && rep.summary.totalAttempts === 0;
    });

    // Bug Fase 4: TPL_SIGNED_TEMP_DELTA espaço parametrizado nunca gera endTemp <= |startTemp|
    const tempSpace = getSignedTempSpace();
    const reg4Ok = tempSpace.length >= 400 && tempSpace.every((v) => v.endTemp > Math.abs(v.startTemp));

    const passed = reg1Ok && reg2Ok && r3 && reg4Ok;
    results.push({
      id: 'T62',
      suite: 'integration',
      title: 'Fase 6 (Regressão): blindagem dos 4 defeitos reais corrigidos nas Fases 1–4',
      objective:
        'Garantir que nenhum dos 4 bugs descobertos e corrigidos durante a auditoria possa retornar silenciosamente.',
      executedInput: 'Regressões: F1(enunciado trocado), F2(rota 1+1 desconectada), F3(níveis 1/2/5 com flex), F4(signed_temp endTemp>|startTemp|)',
      observedOutput: `F1=${reg1Ok ? 'OK' : 'FALHOU'} | F2=${reg2Ok ? 'OK' : 'FALHOU'} | F3=${r3 ? 'OK' : 'FALHOU'} | F4=${reg4Ok ? `OK (${tempSpace.length} tuplas)` : 'FALHOU'}`,
      passed,
      verificationNote: 'Testes de regressão permanentes diretamente derivados de falhas reais detectadas no ciclo.',
    });
  }

  // T63 — Fase 6 (Regressão de estresse & serialização): lote de 50 questões + 10 invariantes + Markdown/JSON
  {
    const stress = runStress50Batch(202663);
    const invChecks = validateBatchMetricInvariants(stress);
    const allInvariantsOk = invChecks.every((c) => c.passed);
    const dupIssues = detectBatchDuplicates(stress.items.map((it) => it.question));
    const exactDupCount = dupIssues.filter((i) => i.code === 'REPETICAO_EXATA').length;
    const allIntegrity = stress.items.every((it) => it.statementIntegrity.verified);
    const allDistractors = stress.items.every((it) => it.distractorAudit.allVerified);
    const md = buildAuditMarkdownReport(stress, [], []);
    const json = exportBatchToJson(stress, [], []);
    const reimp = importAndValidateBatchJson(json);

    const passed =
      stress.summary.batchApproved &&
      stress.summary.approvedCount === 50 &&
      allInvariantsOk &&
      exactDupCount === 0 &&
      allIntegrity &&
      allDistractors &&
      reimp.valid &&
      reimp.lossless &&
      reimp.questionCount === 50 &&
      md.includes('50');

    results.push({
      id: 'T63',
      suite: 'batch',
      title: 'Fase 6 (Regressão de estresse): 50 questões + 10 invariantes + integridade/distratores + round-trip JSON/MD',
      objective:
        'Comprovar estabilidade de ponta a ponta em lote longo de 50 questões com espaços parametrizados expandidos.',
      executedInput: 'runStress50Batch(202663) + 10 invariantes + auditoria A–G + export/import JSON + relatório Markdown',
      observedOutput: `Aprovadas=${stress.summary.approvedCount}/50 | Invariantes=${invChecks.filter((c) => c.passed).length}/${invChecks.length} | DupExatas=${exactDupCount} | Integridade=${allIntegrity} | Distratores=${allDistractors} | JSON=${reimp.valid && reimp.lossless}`,
      passed,
      verificationNote: 'Valida que a expansão parametrizada e o rigor das Fases 1–4 escalam sem degradação até 50 questões.',
    });
  }

  return results;
}

/**
 * Asynchronous execution & responsiveness tests (A01–A03).
 * Verifies sync/async deterministic parity, real monotonic progress events, and safe cancellation.
 */
export async function runAsyncExecutionTests(): Promise<TechnicalTestResult[]> {
  const results: TechnicalTestResult[] = [];

  // A01 — Paridade determinística bit-a-bit entre execução síncrona e assíncrona
  {
    const cfg = {
      subject: 'ARITMETICA' as const,
      targetCount: 10,
      seed: 202641,
      maxAttempts: 40,
      maxStructuralPerTemplate: 1,
      injectFaultsCount: 2,
      allowDifficultyFlexibility: true,
    };
    const syncRep = runControlledBatch(cfg);
    const asyncRep = await runControlledBatchAsync(cfg, { chunkSize: 2 });
    const fpSync = buildDeterministicReportFingerprint(syncRep);
    const fpAsync = buildDeterministicReportFingerprint(asyncRep);
    const passed = fpSync === fpAsync && asyncRep.summary.batchApproved;
    results.push({
      id: 'A01',
      suite: 'integration',
      title: 'Paridade determinística entre motor síncrono e assíncrono',
      objective:
        'Confirmar que runControlledBatchAsync produz resultado idêntico ao runControlledBatch para a mesma seed.',
      executedInput: '10 questões com 2 falhas injetadas (seed 202641, chunkSize=2)',
      observedOutput: `Fingerprint síncrono === assíncrono: ${fpSync === fpAsync ? 'Sim' : 'Não'} (${asyncRep.summary.approvedCount}/10 aprovadas)`,
      passed,
      verificationNote: 'Ambos compartilham exatamente createControlledBatchStepper().',
    });
  }

  // A02 — Emissão real e monotônica de eventos de progresso
  {
    const events: BatchProgressEvent[] = [];
    const rep = await runControlledBatchAsync(
      {
        subject: 'ARITMETICA',
        targetCount: 10,
        seed: 202642,
        maxAttempts: 40,
        maxStructuralPerTemplate: 1,
        allowDifficultyFlexibility: true,
      },
      {
        chunkSize: 2,
        onProgress: (ev) => events.push(ev),
      }
    );
    let monotonic = true;
    for (let i = 1; i < events.length; i++) {
      if (events[i].attempts < events[i - 1].attempts) monotonic = false;
    }
    const passed = events.length >= 4 && monotonic && rep.summary.approvedCount === 10;
    results.push({
      id: 'A02',
      suite: 'integration',
      title: 'Emissão real e monotônica de progresso assíncrono',
      objective:
        'Confirmar que o corredor assíncrono libera o event loop e reporta progresso crescente por tentativa.',
      executedInput: 'runControlledBatchAsync(10 questões, chunkSize=2) com listener onProgress',
      observedOutput: `${events.length} eventos recebidos | monotônico=${monotonic} | último: ${events[events.length - 1]?.detail ?? 'N/A'}`,
      passed,
      verificationNote: 'Garante barra de progresso real sem travar a interface principal.',
    });
  }

  // A03 — Cancelamento seguro via AbortController
  {
    const controller = new AbortController();
    let cancelledCaught = false;
    let eventsBeforeCancel = 0;
    try {
      await runControlledBatchAsync(
        {
          subject: 'ARITMETICA',
          targetCount: 50,
          seed: 202643,
          maxAttempts: 250,
          maxStructuralPerTemplate: 3,
          allowDifficultyFlexibility: true,
        },
        {
          chunkSize: 2,
          signal: controller.signal,
          onProgress: (ev) => {
            eventsBeforeCancel++;
            if (ev.attempts >= 4) {
              controller.abort();
            }
          },
        }
      );
    } catch (e) {
      if (e instanceof BatchCancelledError) cancelledCaught = true;
    }
    const passed = cancelledCaught && eventsBeforeCancel >= 2 && eventsBeforeCancel < 25;
    results.push({
      id: 'A03',
      suite: 'integration',
      title: 'Cancelamento seguro durante operação longa (AbortController)',
      objective:
        'Interromper geração longa de 50 questões de forma limpa sem travar ou deixar estado inconsistente.',
      executedInput: 'runControlledBatchAsync(50 questões) abortado ao atingir 4 tentativas',
      observedOutput: `BatchCancelledError capturado: ${cancelledCaught ? 'Sim' : 'Não'} após ${eventsBeforeCancel} atualizações de progresso`,
      passed,
      verificationNote: 'Valida o botão Cancelar em lotes longos e bateria de 10 sementes.',
    });
  }

  return results;
}
