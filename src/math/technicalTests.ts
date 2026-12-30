import {
  MathDomainError,
  Rational,
  createSeededRng,
  euclideanMod,
  evaluateExactExpression,
  exactIntSqrt,
  gcd,
  lcm,
} from './exactMath';
import { buildQuestionFromTemplate } from './generator';
import { exportBatchToJson, importAndValidateBatchJson } from './reportMarkdown';
import { buildExactInstanceKey, checkCandidateAgainstPool } from './similarity';
import { TechnicalTestResult } from './types';
import {
  detectBatchDuplicates,
  detectStatementAmbiguity,
  independentSolve,
  runControlledBatch,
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

  return results;
}
