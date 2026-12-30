import {
  MathDomainError,
  Rational,
  createSeededRng,
  evaluateExactExpression,
  lcm,
} from './exactMath';
import { buildQuestionFromTemplate } from './generator';
import { TechnicalTestResult } from './types';
import {
  detectBatchDuplicates,
  detectStatementAmbiguity,
  independentSolve,
  validateSingleQuestion,
} from './validator';

/**
 * Real, executable technical QA test suite (T01–T10).
 * Every test invokes the actual math engine, generator, or validator and inspects real outputs.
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
        dDen: 4, // 1/2 - 2/4 = 0 -> divisor zero!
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
    const r1 = new Rational(5, 6).sub(new Rational(1, 4)); // 7/12
    const r2 = evaluateExactExpression('(2/3) / (4/5) + 1/6'); // 1
    const r3 = new Rational(18, 24); // 3/4
    const passed =
      r1.toFractionString() === '7/12' &&
      r2.toFractionString() === '1' &&
      r3.toFractionString() === '3/4' &&
      r3.num === 3n &&
      r3.den === 4n;
    results.push({
      id: 'T02',
      title: 'Frações e simplificação',
      objective: 'Operar frações de denominadores distintos e confirmar redução à forma irredutível.',
      executedInput: '5/6 − 1/4 ; (2/3) ÷ (4/5) + 1/6 ; simplificação de 18/24',
      observedOutput: `5/6 − 1/4 = ${r1.toFractionString()} | (2/3)÷(4/5)+1/6 = ${r2.toFractionString()} | 18/24 → ${r3.toFractionString()}`,
      passed,
      verificationNote: 'Aritmética exata com BigInt garante MDC(|num|, den) = 1 em todas as operações.',
    });
  }

  // T03 — Números negativos
  {
    const e1 = evaluateExactExpression('-3^2 + (-3)^2 - 2(-4)');
    const e2 = evaluateExactExpression('-2^4 - (-2)^3 + (-3)^2 / (-3) - (-1)^5');
    const passed = e1.toFractionString() === '8' && e2.toFractionString() === '−10';
    results.push({
      id: 'T03',
      title: 'Números negativos e precedência',
      objective: 'Verificar precedência correta entre sinal unário, parênteses, potências e divisão.',
      executedInput: '−3² + (−3)² − 2(−4)  e  −2⁴ − (−2)³ + (−3)² ÷ (−3) − (−1)⁵',
      observedOutput: `Expr 1 = ${e1.toFractionString()} (esperado: 8) | Expr 2 = ${e2.toFractionString()} (esperado: −10)`,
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
      title: 'Decimais e arredondamento',
      objective: 'Aplicar arredondamento declarado exatamente e rejeitar dízima sem regra declarada.',
      executedInput: '140/3 com 2 casas declaradas vs. 140/3 com roundingDeclared = false',
      observedOutput: `Declarado = ${declared.formattedAnswer} | Sem regra = rejeitado (${undeclared.parameterIssues[0]?.code ?? 'NENHUM'})`,
      passed,
      verificationNote: 'Arredondamento half-up executado via BigInt sem erro de ponto flutuante IEEE-754.',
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
      title: 'Detecção de ambiguidade',
      objective: 'Sinalizar e rejeitar enunciado com múltiplas interpretações razoáveis ou termos vagos.',
      executedInput: `"${badStmt}"`,
      observedOutput: `Rejeitado com ${ambIssues.length} alertas críticos (${Array.from(new Set(codes)).join(', ')})`,
      passed,
      verificationNote: 'Executado via detectStatementAmbiguity() sobre padrão sintático ambíguo real.',
    });
  }

  // T08 — Duplicação
  {
    const rng = createSeededRng(42);
    const qA = buildQuestionFromTemplate('TPL_PCT_CHAIN', 'Q-DUP-01', 0, rng);
    const qB = buildQuestionFromTemplate('TPL_PCT_CHAIN', 'Q-DUP-02', 1, rng); // Same structure, swapped numbers
    const dupIssues = detectBatchDuplicates([qA, qB]);
    const passed = dupIssues.some((i) => i.code === 'DUPLICACAO_ESTRUTURAL');
    results.push({
      id: 'T08',
      title: 'Detecção de duplicação estrutural',
      objective: 'Identificar quando duas questões repetem a mesma estrutura trocando apenas números.',
      executedInput: 'Lote com Q-DUP-01 (TPL_PCT_CHAIN var 0) e Q-DUP-02 (TPL_PCT_CHAIN var 1)',
      observedOutput: dupIssues[0]?.message ?? 'Nenhuma duplicação detectada',
      passed,
      verificationNote: 'Validador de lote detecta colisão de templateId mesmo com parâmetros distintos.',
    });
  }

  // T09 — Distratores equivalentes
  {
    const rng = createSeededRng(99);
    const q = buildQuestionFromTemplate('TPL_COMPOUND_FRAC_DIV', 'Q-EQ-01', 0, rng);
    // Mutate a distractor to be mathematically equivalent to correct answer 7/3 -> 14/6
    const corrupted = {
      ...q,
      options: q.options.map((o) => ({ ...o })),
    };
    const wrong = corrupted.options.find((o) => !o.isCorrect)!;
    wrong.text = '14/6';
    const audit = validateSingleQuestion(corrupted);
    const hasEq = audit.issues.some((i) => i.code === 'DISTRATOR_EQUIVALENTE');
    const passed = !audit.approved && hasEq;
    results.push({
      id: 'T09',
      title: 'Distratores matematicamente equivalentes',
      objective: 'Bloquear alternativas que representam o mesmo valor em formas distintas (ex.: 7/3 e 14/6).',
      executedInput: 'Questão com alternativa correta "7/3" e distrator injetado "14/6"',
      observedOutput: `Aprovada: ${audit.approved ? 'Sim' : 'Não'} | Nota: ${audit.rubric.total}/100 | Códigos: ${audit.issues.map((i) => i.code).join(', ')}`,
      passed,
      verificationNote: 'parseOptionValue() reduz frações, decimais e porcentagens a Rational canônico.',
    });
  }

  // T10 — Parâmetro inválido
  {
    const invalidRange = independentSolve({
      kind: 'lcm_common_remainder',
      d1: 12,
      d2: 18,
      rem: 5,
      minBound: 100,
      maxBound: 160, // admits TWO solutions: 113 and 149!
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
      title: 'Parâmetro inválido e unicidade',
      objective: 'Rejeitar valores fora das restrições do modelo e registrar o motivo exato.',
      executedInput: 'lcm(0, 12) e lcm_common_remainder com intervalo (100, 160) [2 soluções: 113 e 149]',
      observedOutput: `${lcmZeroErr} | Intervalo: ${invalidRange.parameterIssues[0]?.message ?? 'OK'}`,
      passed,
      verificationNote: 'Validador bloqueia tanto violações de domínio quanto intervalos sem solução única.',
    });
  }

  return results;
}
