import { Rational, euclideanMod, evaluateExactExpression, lcm } from './exactMath';
import { ReferenceCaseResult } from './types';

/**
 * Independently solves and verifies all 10 Reference Cases from the QA specification
 * using exact BigInt Rational math, GCD/LCM, modular arithmetic, and AST evaluation.
 */
export function runReferenceCasesVerification(): ReferenceCaseResult[] {
  // CASO 1 — PORCENTAGENS SUCESSIVAS
  const c1Price = new Rational(200)
    .mul(new Rational(85, 100))
    .mul(new Rational(115, 100));
  const c1Str = c1Price.toBRL();

  // CASO 2 — FRAÇÃO DE UMA QUANTIDADE
  const c2Init = new Rational(3, 5);
  const c2Consumed = c2Init.mul(new Rational(1, 4));
  const c2Remaining = c2Init.sub(c2Consumed);
  const c2Str = c2Remaining.toFractionString();

  // CASO 3 — POTÊNCIAS E SINAIS
  const c3Val = evaluateExactExpression('-3^2 + (-3)^2 - 2(-4)');
  const c3Str = c3Val.toFractionString();

  // CASO 4 — VALOR ABSOLUTO
  const c4Val = evaluateExactExpression('|-8| - |3 - 9| + |-2|');
  const c4Str = c4Val.toFractionString();

  // CASO 5 — MÉDIA ARITMÉTICA
  const c5Total = new Rational(18).mul(new Rational(5));
  const c5Known = new Rational(12 + 15 + 20 + 23);
  const c5Fifth = c5Total.sub(c5Known);
  const c5Str = c5Fifth.toFractionString();

  // CASO 6 — MMC E EVENTOS PERIÓDICOS
  const c6Val = lcm(18, 24);
  const c6Str = `${c6Val} minutos`;

  // CASO 7 — VELOCIDADE MÉDIA
  const c7T1 = new Rational(60, 30);
  const c7T2 = new Rational(60, 60);
  const c7Avg = new Rational(120).div(c7T1.add(c7T2));
  const c7Str = `${c7Avg.toDecimalPT(2, true)} km/h`;

  // CASO 8 — DIVISÃO DE FRAÇÕES
  const c8Val = evaluateExactExpression('(2/3) / (4/5) + 1/6');
  const c8Str = c8Val.toFractionString();

  // CASO 9 — DIVISIBILIDADE E MMC
  const c9Val = lcm(6, 10);
  const c9Str = `${c9Val}`;

  // CASO 10 — RESTOS DE DIVISÃO
  const c10Val = euclideanMod(2 * 5, 7);
  const c10Str = `${c10Val}`;

  return [
    {
      caseNumber: 1,
      title: 'Porcentagens sucessivas',
      codes: ['ARI-05'],
      statement:
        'Um produto custa R$ 200,00. Seu preço sofre um desconto de 15% e, depois, um aumento de 15% sobre o preço já descontado. Qual é o preço final?',
      expectedReference: 'R$ 195,50',
      computedByEngine: c1Str,
      matchesReference: c1Str === 'R$ 195,50',
      trap: 'Supor que um desconto de 15% e um aumento posterior de 15% se anulam.',
      verificationSteps: [
        'Após desconto de 15%: 200 × 85/100 = R$ 170,00.',
        'Após aumento de 15% sobre R$ 170,00: 170 × 115/100 = 391/2 = R$ 195,50.',
      ],
    },
    {
      caseNumber: 2,
      title: 'Fração de uma quantidade',
      codes: ['ARI-03'],
      statement:
        'Um reservatório está com 3/5 de sua capacidade. Consome-se 1/4 da água que está nele. Que fração da capacidade total permanece no reservatório?',
      expectedReference: '9/20',
      computedByEngine: c2Str,
      matchesReference: c2Str === '9/20',
      trap: 'Subtrair 1/4 da capacidade total, em vez de calcular 1/4 da quantidade existente.',
      verificationSteps: [
        'Consumo: (1/4) × (3/5) = 3/20 da capacidade total.',
        'Restante: 3/5 − 3/20 = 12/20 − 3/20 = 9/20 (irredutível).',
      ],
    },
    {
      caseNumber: 3,
      title: 'Potências e sinais',
      codes: ['ARI-01', 'ARI-02'],
      statement: 'Calcule: −3² + (−3)² − 2(−4).',
      expectedReference: '8',
      computedByEngine: c3Str,
      matchesReference: c3Str === '8',
      trap: 'Ignorar a precedência das operações e a diferença entre −3² e (−3)².',
      verificationSteps: [
        '−3² = −(3²) = −9; (−3)² = 9; −2(−4) = +8.',
        'Avaliação exata via AST: −9 + 9 + 8 = 8.',
      ],
    },
    {
      caseNumber: 4,
      title: 'Valor absoluto',
      codes: ['ARI-08'],
      statement: 'Calcule: |−8| − |3 − 9| + |−2|.',
      expectedReference: '4',
      computedByEngine: c4Str,
      matchesReference: c4Str === '4',
      trap: 'Interpretar o valor absoluto como se preservasse o sinal do número original ou aplicar incorretamente a operação à expressão interna.',
      verificationSteps: [
        '|−8| = 8; |3 − 9| = |−6| = 6; |−2| = 2.',
        'Avaliação exata via AST: 8 − 6 + 2 = 4.',
      ],
    },
    {
      caseNumber: 5,
      title: 'Média aritmética',
      codes: ['INT-07'],
      statement:
        'A média de cinco números é 18. Quatro deles são 12, 15, 20 e 23. Qual é o quinto número?',
      expectedReference: '20',
      computedByEngine: c5Str,
      matchesReference: c5Str === '20',
      trap: 'Calcular a média dos quatro valores conhecidos e confundi-la com o quinto valor.',
      verificationSteps: [
        'Soma dos cinco números: 5 × 18 = 90.',
        'Soma dos quatro conhecidos: 12 + 15 + 20 + 23 = 70 → Quinto número: 90 − 70 = 20.',
      ],
    },
    {
      caseNumber: 6,
      title: 'MMC e eventos periódicos',
      codes: ['ARI-02'],
      statement:
        'Dois alarmes tocam em intervalos regulares: um a cada 18 minutos e outro a cada 24 minutos. Se tocaram juntos agora, depois de quantos minutos tocarão juntos novamente?',
      expectedReference: '72 minutos',
      computedByEngine: c6Str,
      matchesReference: c6Str === '72 minutos',
      trap: 'Usar o MDC no lugar do MMC.',
      verificationSteps: [
        'Fatoração: 18 = 2 × 3² e 24 = 2³ × 3.',
        'MMC(18, 24) = 2³ × 3² = 72 minutos.',
      ],
    },
    {
      caseNumber: 7,
      title: 'Velocidade média',
      codes: ['INT-07'],
      statement:
        'Um veículo percorre 60 km a 30 km/h e, em seguida, mais 60 km a 60 km/h. Qual é sua velocidade média no percurso inteiro?',
      expectedReference: '40 km/h',
      computedByEngine: c7Str,
      matchesReference: c7Str === '40 km/h',
      trap: 'Calcular a média aritmética das velocidades (45 km/h), sem considerar que os trechos têm a mesma distância, mas durações diferentes.',
      verificationSteps: [
        'Tempo 1 = 60/30 = 2 h; Tempo 2 = 60/60 = 1 h; Tempo total = 3 h.',
        'Velocidade média = 120 km ÷ 3 h = 40 km/h.',
      ],
    },
    {
      caseNumber: 8,
      title: 'Divisão de frações',
      codes: ['ARI-03'],
      statement: 'Calcule: (2/3) ÷ (4/5) + 1/6.',
      expectedReference: '1',
      computedByEngine: c8Str,
      matchesReference: c8Str === '1',
      trap: 'Realizar incorretamente a divisão de frações ou somar antes de respeitar a ordem das operações.',
      verificationSteps: [
        '(2/3) ÷ (4/5) = (2/3) × (5/4) = 10/12 = 5/6.',
        '5/6 + 1/6 = 6/6 = 1.',
      ],
    },
    {
      caseNumber: 9,
      title: 'Divisibilidade e MMC',
      codes: ['ARI-02'],
      statement: 'Qual é o menor inteiro positivo divisível simultaneamente por 6 e por 10?',
      expectedReference: '30',
      computedByEngine: c9Str,
      matchesReference: c9Str === '30',
      trap: 'Responder 60 por multiplicar os números sem verificar se o resultado é o menor possível.',
      verificationSteps: [
        'MDC(6, 10) = 2.',
        'MMC(6, 10) = (6 × 10) ÷ 2 = 30.',
      ],
    },
    {
      caseNumber: 10,
      title: 'Restos de divisão',
      codes: ['ARI-02'],
      statement:
        'Um inteiro positivo n deixa resto 5 quando dividido por 7. Qual é o resto de 2n quando dividido por 7?',
      expectedReference: '3',
      computedByEngine: c10Str,
      matchesReference: c10Str === '3',
      trap: 'Dobrar o resto e responder 10, sem reduzir o resultado módulo 7.',
      verificationSteps: [
        '2n ≡ 2 × 5 = 10 (mod 7).',
        'Redução euclidiana: 10 = 1 × 7 + 3 → resto 3.',
      ],
    },
  ];
}
