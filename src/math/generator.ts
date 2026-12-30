import {
  Rational,
  createSeededRng,
  euclideanMod,
  evaluateExactExpression,
  gcd,
  lcm,
} from './exactMath';
import { MathQuestion, QuestionOption, TemplateId } from './types';

function shuffleOptions(
  rawOptions: Array<{ text: string; isCorrect: boolean; errorDiagnosis: string }>,
  rng: () => number
): QuestionOption[] {
  const arr = [...rawOptions];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  return arr.map((opt, idx) => ({
    letter: letters[idx],
    text: opt.text,
    isCorrect: opt.isCorrect,
    errorDiagnosis: opt.errorDiagnosis,
  }));
}

function formatVariationPct(r: Rational): string {
  const pct = r.mul(new Rational(100));
  const isNeg = pct.num < 0n;
  const absPct = pct.abs().toDecimalPT(2, true);
  return `${isNeg ? 'Redução' : 'Aumento'} de ${absPct}%`;
}

export function buildQuestionFromTemplate(
  templateId: TemplateId,
  id: string,
  variantIndex: number,
  rng: () => number
): MathQuestion {
  switch (templateId) {
    case 'TPL_PCT_CHAIN': {
      const variants = [
        { pct1: 25, pct2: 20, pct3: 25, ctx: 'o estoque de insumos de uma gráfica' },
        { pct1: 20, pct2: 25, pct3: 20, ctx: 'o volume mensal de pedidos de uma distribuidora' },
        { pct1: 50, pct2: 20, pct3: 25, ctx: 'a receita trimestral de uma oficina técnica' },
      ];
      const v = variants[variantIndex % variants.length];
      const f1 = new Rational(100 + v.pct1, 100);
      const f2 = new Rational(100 - v.pct2, 100);
      const f3 = new Rational(100 - v.pct3, 100);
      const exactVar = f1.mul(f2).mul(f3).sub(new Rational(1));

      const errAdditive = new Rational(v.pct1 - v.pct2 - v.pct3, 100);
      const errCombinedDrops = f1
        .mul(new Rational(100 - (v.pct2 + v.pct3), 100))
        .sub(new Rational(1));
      const errLinearMiddle = f1
        .sub(new Rational(v.pct2, 100))
        .mul(f3)
        .sub(new Rational(1));

      const correctText = formatVariationPct(exactVar);
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta obtida pela multiplicação dos fatores sucessivos.',
          },
          {
            text: formatVariationPct(errAdditive),
            isCorrect: false,
            errorDiagnosis: `Somou algebricamente as taxas (+${v.pct1}% − ${v.pct2}% − ${v.pct3}%), ignorando que cada percentual incide sobre uma base diferente.`,
          },
          {
            text: formatVariationPct(errCombinedDrops),
            isCorrect: false,
            errorDiagnosis: `Somou as duas reduções (${v.pct2}% + ${v.pct3}%) em uma única queda sobre o valor elevado do 1º mês.`,
          },
          {
            text: formatVariationPct(errLinearMiddle),
            isCorrect: false,
            errorDiagnosis: `Subtraiu ${v.pct2} pontos percentuais diretamente do fator ${f1.mul(new Rational(100)).toDecimalPT(0)}% em vez de multiplicar por ${f2.toDecimalPT(2)}.`,
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-05',
        conceptName: 'Porcentagens sucessivas com mudança de base',
        trapType: 'Linearização de taxas sobre bases distintas',
        statement: `Em três meses consecutivos, ${v.ctx} sofreu um aumento de ${v.pct1}% no primeiro mês, uma redução de ${v.pct2}% sobre o total do primeiro mês no segundo mês e uma nova redução de ${v.pct3}% sobre o total do segundo mês no terceiro mês. Em relação ao valor inicial antes do primeiro mês, qual foi a variação percentual acumulada?`,
        hint: 'Converta cada variação em um fator multiplicativo e aplique-os sequencialmente sobre um valor inicial simbólico de 100.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Represente o valor inicial por 1 (ou 100%).`,
          `Após aumento de ${v.pct1}%: fator = ${f1.toDecimalPT(2)}.`,
          `Após redução de ${v.pct2}% sobre a nova base: ${f1.toDecimalPT(2)} × ${f2.toDecimalPT(2)} = ${f1.mul(f2).toDecimalPT(4, true)}.`,
          `Após redução de ${v.pct3}% sobre o total do segundo mês: ${f1.mul(f2).toDecimalPT(4, true)} × ${f3.toDecimalPT(2)} = ${f1.mul(f2).mul(f3).toDecimalPT(4, true)}.`,
          `Variação acumulada: ${f1.mul(f2).mul(f3).toDecimalPT(4, true)} − 1 = ${exactVar.mul(new Rational(100)).toDecimalPT(2, true)}% → ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a soma algébrica direta das porcentagens (+a − b − c) ou o cancelamento aparente entre percentuais numericamente iguais aplicados em momentos distintos.',
        probableError: `Somar +${v.pct1}% − ${v.pct2}% − ${v.pct3}% e responder ${formatVariationPct(errAdditive)}, desconsiderando a alteração da base a cada etapa.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige encadear três fatores multiplicativos racionais e converter o fator resultante em variação percentual acumulada.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'As taxas simétricas tornam a soma linear extremamente intuitiva, e os distratores espelham erros parciais plausíveis de mudança de base.',
        isMultiSelect: false,
        spec: { kind: 'pct_chain', pct1: v.pct1, pct2: v.pct2, pct3: v.pct3 },
      };
    }

    case 'TPL_FRAC_REMAINDER': {
      const variants = [
        { num1: 2, den1: 5, num2: 1, den2: 3, rem: 36, unit: 'páginas', ctx: 'Uma editora revisou' },
        { num1: 1, den1: 4, num2: 2, den2: 5, rem: 63, unit: 'páginas', ctx: 'Uma equipe diagramou' },
      ];
      const v = variants[variantIndex % variants.length];
      const f1 = new Rational(v.num1, v.den1);
      const rem1 = new Rational(1).sub(f1);
      const f2OfTotal = rem1.mul(new Rational(v.num2, v.den2));
      const remFinal = rem1.sub(f2OfTotal);
      const total = new Rational(v.rem).div(remFinal);

      const errSameBase = new Rational(v.rem).div(new Rational(1).sub(f1).sub(new Rational(v.num2, v.den2)));
      const errIgnoreSecond = new Rational(v.rem).div(rem1);
      const errUseStep2AsRem = new Rational(v.rem).div(f2OfTotal);

      const correctText = `${total.toFractionString()} ${v.unit}`;
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta ao recompor o total a partir da fração efetivamente restante.',
          },
          {
            text: `${errSameBase.toFractionString()} ${v.unit}`,
            isCorrect: false,
            errorDiagnosis: `Subtraiu ${v.num2}/${v.den2} do total inteiro em vez de aplicá-la sobre o restante (${rem1.toFractionString()}).`,
          },
          {
            text: `${errIgnoreSecond.toFractionString()} ${v.unit}`,
            isCorrect: false,
            errorDiagnosis: `Atribuiu as ${v.rem} ${v.unit} restantes diretamente à fração remanescente da primeira etapa (${rem1.toFractionString()}).`,
          },
          {
            text: `${errUseStep2AsRem.toFractionString()} ${v.unit}`,
            isCorrect: false,
            errorDiagnosis: `Confundiu a fração executada na segunda etapa (${f2OfTotal.toFractionString()}) com a fração que ainda faltava.`,
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-03',
        conceptName: 'Fração do restante e recomposição do todo',
        trapType: 'Confusão de base em frações sucessivas',
        statement: `${v.ctx} ${v.num1}/${v.den1} de um manual técnico na primeira semana. Na segunda semana, trabalhou em ${v.num2}/${v.den2} das ${v.unit} que ainda faltavam. Sabendo que ainda restam ${v.rem} ${v.unit} sem concluir, quantas ${v.unit} tem o manual ao todo?`,
        hint: 'Calcule primeiro que fração do manual sobrou após a primeira semana antes de aplicar a segunda fração.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Após a primeira semana, restou 1 − ${v.num1}/${v.den1} = ${rem1.toFractionString()} do manual.`,
          `Na segunda semana, foi concluído (${v.num2}/${v.den2}) × (${rem1.toFractionString()}) = ${f2OfTotal.toFractionString()} do total.`,
          `A fração ainda restante é ${rem1.toFractionString()} − ${f2OfTotal.toFractionString()} = ${remFinal.toFractionString()} do manual.`,
          `Como ${remFinal.toFractionString()} do total corresponde a ${v.rem} ${v.unit}, o total é ${v.rem} ÷ (${remFinal.toFractionString()}) = ${total.toFractionString()} ${v.unit}.`,
        ],
        intendedTrap:
          'Levar o estudante a somar as duas frações diretamente sobre o todo (base inicial) em vez de calcular a segunda fração sobre o saldo restante.',
        probableError: `Calcular 1 − ${v.num1}/${v.den1} − ${v.num2}/${v.den2} e obter ${errSameBase.toFractionString()} ${v.unit}.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Requer multiplicar frações em cadeia e inverter a fração restante para reconstruir o valor total inteiro.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          `A soma direta das frações gera um resultado inteiro plausível (${errSameBase.toFractionString()}), sem dar pistas aritméticas de erro.`,
        isMultiSelect: false,
        spec: {
          kind: 'frac_remainder_total',
          num1: v.num1,
          den1: v.den1,
          num2: v.num2,
          den2: v.den2,
          remainingUnits: v.rem,
          unitLabel: v.unit,
        },
      };
    }

    case 'TPL_SIGNED_POWERS': {
      const variants = [
        {
          display: '−2⁴ − (−2)³ + (−3)² ÷ (−3) − (−1)⁵',
          expr: '-2^4 - (-2)^3 + (-3)^2 / (-3) - (-1)^5',
          t1: -16,
          t2: 8,
          t3: -3,
          t4: 1,
          err1Expr: '16 + 8 - 3 + 1',
          err1Desc: 'Interpretou −2⁴ como (−2)⁴ = +16, ignorando que o sinal negativo é externo à potência.',
          err2Expr: '-16 - 8 - 3 + 1',
          err2Desc: 'Errou a dupla negação em −(−2)³, subtraindo 8 em vez de somar 8.',
          err3Expr: '-16 + 8 - 3 - 1',
          err3Desc: 'Considerou (−1)⁵ = +1 em vez de −1, confundindo expoente ímpar com expoente par.',
        },
        {
          display: '−4² − (−2)³ + (−6)² ÷ (−4) − (−1)⁷',
          expr: '-4^2 - (-2)^3 + (-6)^2 / (-4) - (-1)^7',
          t1: -16,
          t2: 8,
          t3: -9,
          t4: 1,
          err1Expr: '16 + 8 - 9 + 1',
          err1Desc: 'Interpretou −4² como (−4)² = +16, violando a precedência da exponenciação sobre o sinal unário.',
          err2Expr: '-16 - 8 - 9 + 1',
          err2Desc: 'Manteve o sinal negativo em −(−2)³ = −8, esquecendo a inversão de sinal da subtração.',
          err3Expr: '-16 + 8 - 9 - 1',
          err3Desc: 'Avaliou (−1)⁷ como +1 em vez de −1.',
        },
      ];
      const v = variants[variantIndex % variants.length];
      const exact = evaluateExactExpression(v.expr);
      const err1 = evaluateExactExpression(v.err1Expr);
      const err2 = evaluateExactExpression(v.err2Expr);
      const err3 = evaluateExactExpression(v.err3Expr);

      const correctText = exact.toFractionString();
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta respeitando precedência de potências, divisão e regras de sinais.',
          },
          { text: err1.toFractionString(), isCorrect: false, errorDiagnosis: v.err1Desc },
          { text: err2.toFractionString(), isCorrect: false, errorDiagnosis: v.err2Desc },
          { text: err3.toFractionString(), isCorrect: false, errorDiagnosis: v.err3Desc },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-01',
        conceptName: 'Precedência de operações, potências e sinais negativos',
        trapType: 'Escopo do sinal negativo em potências e expoente ímpar',
        statement: `Calcule o valor exato da expressão numérica: ${v.display}.`,
        hint: 'Avalie separadamente cada potência distinguindo quando o sinal negativo está dentro ou fora dos parênteses.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Primeiro termo: o sinal negativo está fora da potência, resultando em ${v.t1 < 0 ? '−' + Math.abs(v.t1) : v.t1}.`,
          `Segundo termo: (−2)³ = −8, logo −(−2)³ = +${v.t2}.`,
          `Terceiro termo: avalie a potência antes da divisão, obtendo ${v.t3 < 0 ? '−' + Math.abs(v.t3) : v.t3}.`,
          `Quarto termo: potência ímpar de −1 resulta em −1; com o sinal externo, −(−1) = +${v.t4}.`,
          `Soma final: (${v.t1}) + (${v.t2}) + (${v.t3}) + (${v.t4}) = ${correctText}.`,
        ],
        intendedTrap:
          'Combinar quatro armadilhas de precedência e paridade de expoentes na mesma expressão (sinal fora da potência, subtração de cubo negativo, divisão após quadrado e potência ímpar de −1).',
        probableError: `Avaliar o primeiro termo como positivo (${Math.abs(v.t1)}) e obter ${err1.toFractionString()}.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Requer controle simultâneo de quatro termos envolvendo exponenciação, divisão inteira e sinais negativos.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'Um único deslize na precedência do sinal unário ou na paridade do expoente desloca diretamente o resultado para um dos distratores.',
        isMultiSelect: false,
        spec: { kind: 'expr_ast', expression: v.expr, expectedFormat: 'integer' },
      };
    }

    case 'TPL_ABS_NESTED': {
      const variants = [
        {
          display: '−|4 − |−11|| + |−3 − 5| − |2 − 7|',
          expr: '-|4 - |-11|| + |-3 - 5| - |2 - 7|',
          inner: '4 − 11 = −7, logo |4 − |−11|| = 7 e −|4 − |−11|| = −7',
          mid: '|−3 − 5| = |−8| = 8',
          last: '|2 − 7| = |−5| = 5, precedido pelo sinal de subtração: −5',
          err1Expr: '7 + 8 - 5',
          err1Desc: 'Eliminou o sinal negativo externo ao primeiro módulo, tratando −|4 − |−11|| como +7.',
          err2Expr: '-15 + 8 - 5',
          err2Desc: 'Fez regra de sinal antes do módulo interno (4 − (−11) = 15), obtendo −15 no primeiro termo.',
          err3Expr: '-7 + 8 + 5',
          err3Desc: 'Transformou −|2 − 7| em +5 por confundir a positividade do módulo com o sinal da operação externa.',
        },
        {
          display: '−|5 − |−14|| + |−4 − 7| − |3 − 9|',
          expr: '-|5 - |-14|| + |-4 - 7| - |3 - 9|',
          inner: '5 − 14 = −9, logo |5 − |−14|| = 9 e −|5 − |−14|| = −9',
          mid: '|−4 − 7| = |−11| = 11',
          last: '|3 − 9| = |−6| = 6, precedido pelo sinal de subtração: −6',
          err1Expr: '9 + 11 - 6',
          err1Desc: 'Ignorou o sinal negativo externo ao módulo aninhado, trocando −9 por +9.',
          err2Expr: '-19 + 11 - 6',
          err2Desc: 'Aplicou dupla negação em 5 − |−14| como se fosse 5 − (−14) = 19.',
          err3Expr: '-9 + 11 + 6',
          err3Desc: 'Somou 6 em vez de subtrair 6 em −|3 − 9|, atribuindo o sinal positivo do módulo à operação.',
        },
      ];
      const v = variants[variantIndex % variants.length];
      const exact = evaluateExactExpression(v.expr);
      const err1 = evaluateExactExpression(v.err1Expr);
      const err2 = evaluateExactExpression(v.err2Expr);
      const err3 = evaluateExactExpression(v.err3Expr);

      const correctText = exact.toFractionString();
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta avaliando o módulo de dentro para fora e preservando sinais externos.',
          },
          { text: err1.toFractionString(), isCorrect: false, errorDiagnosis: v.err1Desc },
          { text: err2.toFractionString(), isCorrect: false, errorDiagnosis: v.err2Desc },
          { text: err3.toFractionString(), isCorrect: false, errorDiagnosis: v.err3Desc },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-08',
        conceptName: 'Valor absoluto aninhado e sinais externos',
        trapType: 'Anulação indevida de sinal externo ou dupla negação através do módulo',
        statement: `Calcule o valor exato da expressão com valor absoluto: ${v.display}.`,
        hint: 'Resolva primeiro o módulo mais interno e mantenha intactos os sinais de subtração posicionados fora das barras.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Termo aninhado: ${v.inner}.`,
          `Segundo termo: ${v.mid}.`,
          `Terceiro termo: ${v.last}.`,
          `Combinando os três resultados na ordem: ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a crença de que o valor absoluto elimina sinais negativos externos ou permite cancelar o sinal de subtração com o negativo interno (4 − |−11| tratado como 4 + 11).',
        probableError: `Tratar −|...| como positivo ou expandir 4 − |−11| como 4 + 11, chegando a ${err1.toFractionString()} ou ${err2.toFractionString()}.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Envolve avaliação aninhada de módulos e combinação de operações com inteiros negativos.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'O módulo interno dentro de uma subtração ativa o reflexo incorreto de regra de sinais ("menos com menos dá mais") através das barras.',
        isMultiSelect: false,
        spec: { kind: 'expr_ast', expression: v.expr, expectedFormat: 'integer' },
      };
    }

    case 'TPL_WEIGHTED_MEAN': {
      const variants = [
        { n1: 12, m1Num: 15, m1Den: 2, n2: 18, m2Num: 9, m2Den: 1 },
        { n1: 10, m1Num: 6, m1Den: 1, n2: 15, m2Num: 9, m2Den: 1 },
      ];
      const v = variants[variantIndex % variants.length];
      const m1 = new Rational(v.m1Num, v.m1Den);
      const m2 = new Rational(v.m2Num, v.m2Den);
      const n1 = new Rational(v.n1);
      const n2 = new Rational(v.n2);
      const totalN = n1.add(n2);

      const exact = n1.mul(m1).add(n2.mul(m2)).div(totalN);
      const errSimpleAvg = m1.add(m2).div(new Rational(2));
      const errSwapped = n2.mul(m1).add(n1.mul(m2)).div(totalN);
      const errWrongRatio = m1.add(m2.mul(new Rational(2))).div(new Rational(3));

      const correctText = exact.toDecimalPT(2, true);
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta ponderando as médias pelas quantidades reais de alunos.',
          },
          {
            text: errSimpleAvg.toDecimalPT(2, true),
            isCorrect: false,
            errorDiagnosis: `Calculou a média aritmética simples (${m1.toDecimalPT(1)} + ${m2.toDecimalPT(1)}) ÷ 2, ignorando que as turmas têm tamanhos diferentes.`,
          },
          {
            text: errSwapped.toDecimalPT(2, true),
            isCorrect: false,
            errorDiagnosis: `Inverteu os pesos das turmas ao multiplicar ${v.n2} por ${m1.toDecimalPT(1)} e ${v.n1} por ${m2.toDecimalPT(1)}.`,
          },
          {
            text: errWrongRatio.toDecimalPT(2, true),
            isCorrect: false,
            errorDiagnosis: `Simplificou erroneamente a razão ${v.n1}:${v.n2} como 1:2 em vez de 2:3 ao ponderar as notas.`,
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'INT-07',
        conceptName: 'Média aritmética combinada (média ponderada)',
        trapType: 'Média simples de médias de grupos desiguais',
        statement: `Em uma avaliação técnica, a turma A possui ${v.n1} estudantes e obteve nota média ${m1.toDecimalPT(1)}, enquanto a turma B possui ${v.n2} estudantes e obteve nota média ${m2.toDecimalPT(1)}. Qual é a nota média exata considerando todos os ${v.n1 + v.n2} estudantes reunidos?`,
        hint: 'Calcule primeiro a soma total das notas em cada turma antes de dividir pelo número total de estudantes.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Soma das notas da turma A: ${v.n1} × ${m1.toDecimalPT(1)} = ${n1.mul(m1).toDecimalPT(2, true)}.`,
          `Soma das notas da turma B: ${v.n2} × ${m2.toDecimalPT(1)} = ${n2.mul(m2).toDecimalPT(2, true)}.`,
          `Soma global das notas: ${n1.mul(m1).toDecimalPT(2, true)} + ${n2.mul(m2).toDecimalPT(2, true)} = ${n1.mul(m1).add(n2.mul(m2)).toDecimalPT(2, true)}.`,
          `Média geral: ${n1.mul(m1).add(n2.mul(m2)).toDecimalPT(2, true)} ÷ ${v.n1 + v.n2} = ${correctText}.`,
        ],
        intendedTrap:
          'Fazer o estudante calcular a média simples das duas médias informadas, desconsiderando a diferença de tamanho entre os dois grupos.',
        probableError: `Somar ${m1.toDecimalPT(1)} com ${m2.toDecimalPT(1)} e dividir por 2, respondendo ${errSimpleAvg.toDecimalPT(2, true)}.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige reconstruir somas parciais a partir de médias com decimais e calcular a razão ponderada exata.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'A média simples das médias gera um valor central extremamente atraente e próximo do correto, exigindo rigor conceitual sobre pesos.',
        isMultiSelect: false,
        spec: {
          kind: 'weighted_mean',
          n1: v.n1,
          mean1Num: v.m1Num,
          mean1Den: v.m1Den,
          n2: v.n2,
          mean2Num: v.m2Num,
          mean2Den: v.m2Den,
        },
      };
    }

    case 'TPL_LCM_REMAINDER': {
      const variants = [
        { d1: 12, d2: 18, rem: 5, minBound: 100, maxBound: 140, multSum: 4 },
        { d1: 14, d2: 21, rem: 6, minBound: 110, maxBound: 160, multSum: 4 },
      ];
      const v = variants[variantIndex % variants.length];
      const m = lcm(v.d1, v.d2);
      // Find unique multiple k*m + rem in (minBound, maxBound)
      let multipleInRange = 0;
      for (let k = 1; k * m < v.maxBound + m; k++) {
        const candidate = k * m + v.rem;
        if (candidate > v.minBound && candidate < v.maxBound) {
          multipleInRange = k * m;
          break;
        }
      }
      const exact = multipleInRange + v.rem;
      const errNoRem = multipleInRange;
      const errSubRem = multipleInRange - v.rem;
      const errSumDivisors = v.multSum * (v.d1 + v.d2) + v.rem;

      const correctText = `${exact} livros`;
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta somando o resto comum ao único múltiplo do MMC no intervalo.',
          },
          {
            text: `${errNoRem} livros`,
            isCorrect: false,
            errorDiagnosis: `Encontrou o múltiplo do MMC(${v.d1}, ${v.d2}) = ${m} no intervalo, mas esqueceu de somar o resto ${v.rem}.`,
          },
          {
            text: `${errSubRem} livros`,
            isCorrect: false,
            errorDiagnosis: `Subtraiu o resto ${v.rem} do múltiplo do MMC em vez de somá-lo.`,
          },
          {
            text: `${errSumDivisors} livros`,
            isCorrect: false,
            errorDiagnosis: `Usou múltiplos da soma (${v.d1} + ${v.d2} = ${v.d1 + v.d2}) em vez do MMC(${v.d1}, ${v.d2}) = ${m}.`,
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-02',
        conceptName: 'MMC aplicado a resto comum em intervalo restrito',
        trapType: 'Omissão ou inversão do resto comum e confusão entre soma e MMC',
        statement: `Um bibliotecário organiza uma coleção de livros em caixas. Se colocar ${v.d1} livros por caixa, sobram exatamente ${v.rem}; se colocar ${v.d2} livros por caixa, também sobram exatamente ${v.rem}. Sabendo que o acervo tem estritamente mais de ${v.minBound} e menos de ${v.maxBound} livros, quantos livros há na coleção?`,
        hint: 'Observe que, se você retirar temporariamente os livros que sobram, a quantidade restante será divisível simultaneamente pelos dois números.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Se N é o total de livros, então N − ${v.rem} é divisível simultaneamente por ${v.d1} e por ${v.d2}.`,
          `Calculando o mínimo múltiplo comum: MMC(${v.d1}, ${v.d2}) = ${m}.`,
          `Portanto, N = ${m}k + ${v.rem} para algum inteiro positivo k.`,
          `Buscando o valor dentro de (${v.minBound}, ${v.maxBound}): o único múltiplo válido é ${multipleInRange}, dando N = ${multipleInRange} + ${v.rem} = ${exact} livros.`,
        ],
        intendedTrap:
          'Todas as quatro alternativas estão dentro do intervalo informado; o aluno erra ao responder apenas o múltiplo do MMC, subtrair o resto ou usar a soma dos divisores.',
        probableError: `Responder ${errNoRem} livros por parar no múltiplo do MMC sem incorporar a sobra de ${v.rem} livros.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Combina decomposição para cálculo de MMC com modelagem de resto comum e filtragem por intervalo.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'Todos os distratores pertencem ao intervalo permitido, impedindo eliminação superficial e punindo erros de sinal no resto.',
        isMultiSelect: false,
        spec: {
          kind: 'lcm_common_remainder',
          d1: v.d1,
          d2: v.d2,
          rem: v.rem,
          minBound: v.minBound,
          maxBound: v.maxBound,
        },
      };
    }

    case 'TPL_AVG_SPEED_UNEQUAL': {
      const variants = [
        { d1: 30, s1: 15, d2: 90, s2: 30 },
        { d1: 60, s1: 30, d2: 180, s2: 60 },
      ];
      const v = variants[variantIndex % variants.length];
      const t1 = new Rational(v.d1, v.s1);
      const t2 = new Rational(v.d2, v.s2);
      const totalD = new Rational(v.d1 + v.d2);
      const totalT = t1.add(t2);
      const exact = totalD.div(totalT);

      const errArith = new Rational(v.s1 + v.s2, 2);
      const errHarmonic = new Rational(2 * v.s1 * v.s2, v.s1 + v.s2);
      const errDistWeighted = new Rational(v.d1 * v.s1 + v.d2 * v.s2, v.d1 + v.d2);

      const correctText = `${exact.toDecimalPT(2, true)} km/h`;
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta pela razão distância total dividida pelo tempo total.',
          },
          {
            text: `${errArith.toDecimalPT(2, true)} km/h`,
            isCorrect: false,
            errorDiagnosis: 'Calculou a média aritmética simples das duas velocidades, ignorando tempos diferentes.',
          },
          {
            text: `${errHarmonic.toDecimalPT(2, true)} km/h`,
            isCorrect: false,
            errorDiagnosis: 'Aplicou mecanicamente a média harmônica de trechos iguais (2·v₁·v₂)/(v₁+v₂) em um percurso de distâncias desiguais.',
          },
          {
            text: `${errDistWeighted.toDecimalPT(2, true)} km/h`,
            isCorrect: false,
            errorDiagnosis: 'Ponderou as velocidades pelas distâncias em vez de ponderá-las pelos tempos de viagem.',
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'INT-07',
        conceptName: 'Velocidade média em trechos de distâncias desiguais',
        trapType: 'Aplicação mecânica de média aritmética ou fórmula harmônica de trechos iguais',
        statement: `Um ciclista percorre ${v.d1} km em subida a uma velocidade média de ${v.s1} km/h e, em seguida, percorre mais ${v.d2} km em terreno plano a uma velocidade média de ${v.s2} km/h. Qual é a velocidade média do ciclista no percurso inteiro?`,
        hint: 'Determine separadamente a duração em horas de cada trecho antes de calcular a taxa média global.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Tempo no primeiro trecho: ${v.d1} km ÷ ${v.s1} km/h = ${t1.toDecimalPT(2, true)} h.`,
          `Tempo no segundo trecho: ${v.d2} km ÷ ${v.s2} km/h = ${t2.toDecimalPT(2, true)} h.`,
          `Distância total = ${v.d1} + ${v.d2} = ${v.d1 + v.d2} km; tempo total = ${t1.toDecimalPT(2, true)} + ${t2.toDecimalPT(2, true)} = ${totalT.toDecimalPT(2, true)} h.`,
          `Velocidade média = ${v.d1 + v.d2} ÷ ${totalT.toDecimalPT(2, true)} = ${correctText}.`,
        ],
        intendedTrap:
          'Dupla armadilha conceitual: além de capturar quem faz média simples, captura também quem decorou a fórmula da média harmônica (válida apenas para distâncias iguais) ou pondera por distância.',
        probableError: `Aplicar média simples (${errArith.toDecimalPT(2, true)} km/h) ou média harmônica (${errHarmonic.toDecimalPT(2, true)} km/h) sem calcular os tempos.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige calcular tempos parciais por razão inversa e compor a razão global distância total por tempo total.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'Neutraliza inclusive o atalho decorado da média harmônica, premiando apenas a definição conceitual correta de velocidade média.',
        isMultiSelect: false,
        spec: {
          kind: 'avg_speed_unequal',
          dist1: v.d1,
          speed1: v.s1,
          dist2: v.d2,
          speed2: v.s2,
        },
      };
    }

    case 'TPL_COMPOUND_FRAC_DIV': {
      const variants = [
        { aNum: 5, aDen: 6, bNum: 1, bDen: 4, cNum: 7, cDen: 12, dNum: 1, dDen: 3 },
        { aNum: 7, aDen: 8, bNum: 1, bDen: 6, cNum: 5, cDen: 12, dNum: 1, dDen: 4 },
      ];
      const v = variants[variantIndex % variants.length];
      const numVal = new Rational(v.aNum, v.aDen).sub(new Rational(v.bNum, v.bDen));
      const denVal = new Rational(v.cNum, v.cDen).sub(new Rational(v.dNum, v.dDen));
      const exact = numVal.div(denVal);

      const errNoInvert = numVal.mul(denVal);
      const errInvertFirst = new Rational(1).div(numVal).mul(denVal);
      const naiveNum = new Rational(v.aNum - v.bNum, v.aDen - v.bDen);
      const naiveDen = new Rational(v.cNum - v.dNum, v.cDen - v.dDen);
      const errNaiveSub = naiveNum.div(naiveDen);

      const correctText = exact.toFractionString();
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta em forma irredutível após subtração com denominador comum e inversão do divisor.',
          },
          {
            text: errNoInvert.toFractionString(),
            isCorrect: false,
            errorDiagnosis: `Multiplicou ${numVal.toFractionString()} por ${denVal.toFractionString()} diretamente, esquecendo de inverter a segunda fração.`,
          },
          {
            text: errInvertFirst.toFractionString(),
            isCorrect: false,
            errorDiagnosis: `Inverteu o dividendo (${numVal.toFractionString()}) em vez do divisor (${denVal.toFractionString()}).`,
          },
          {
            text: errNaiveSub.toFractionString(),
            isCorrect: false,
            errorDiagnosis: 'Subtraiu numeradores entre si e denominadores entre si antes de dividir.',
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-03',
        conceptName: 'Divisão de frações compostas e simplificação',
        trapType: 'Inversão trocada na divisão e subtração linear de numeradores/denominadores',
        statement: `Calcule o valor exato, na forma mais simples, da expressão: (${v.aNum}/${v.aDen} − ${v.bNum}/${v.bDen}) ÷ (${v.cNum}/${v.cDen} − ${v.dNum}/${v.dDen}).`,
        hint: 'Reduza primeiro cada parêntese a uma única fração com denominador comum antes de efetuar a divisão.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Primeiro parêntese: ${v.aNum}/${v.aDen} − ${v.bNum}/${v.bDen} = ${numVal.toFractionString()}.`,
          `Segundo parêntese: ${v.cNum}/${v.cDen} − ${v.dNum}/${v.dDen} = ${denVal.toFractionString()}.`,
          `Divisão pela multiplicação do inverso do divisor: (${numVal.toFractionString()}) × (${new Rational(1).div(denVal).toFractionString()}) = ${correctText}.`,
          `A fração ${correctText} já está na forma irredutível.`,
        ],
        intendedTrap:
          'Testar simultaneamente a subtração de frações de denominadores distintos e a escolha correta de qual fração inverter na divisão.',
        probableError: `Inverter a primeira fração (${errInvertFirst.toFractionString()}) ou subtrair numeradores e denominadores separadamente (${errNaiveSub.toFractionString()}).`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige dois cálculos de denominador comum, divisão de racionais e simplificação final irreduzível.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'Cada distrator corresponde a uma distorção aritmética clássica com resultado limpo e simplificado.',
        isMultiSelect: false,
        spec: {
          kind: 'compound_frac_div',
          aNum: v.aNum,
          aDen: v.aDen,
          bNum: v.bNum,
          bDen: v.bDen,
          cNum: v.cNum,
          cDen: v.cDen,
          dNum: v.dNum,
          dDen: v.dDen,
        },
      };
    }

    case 'TPL_GCD_KITS': {
      const variants = [
        { qty1: 84, item1: 'cadernos', qty2: 126, item2: 'canetas' },
        { qty1: 96, item1: 'lápis', qty2: 120, item2: 'borrachas' },
      ];
      const v = variants[variantIndex % variants.length];
      const g = gcd(v.qty1, v.qty2);
      const l = lcm(v.qty1, v.qty2);
      const perKit1 = v.qty1 / g;
      const perKit2 = v.qty2 / g;
      const exact = perKit1 + perKit2;
      // Non-maximal common divisor g/2 gives double items per kit
      const errNonMaxDiv = exact * 2;

      const correctText = `${exact} itens`;
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta somando as quantidades de cada item por kit após obter o MDC.',
          },
          {
            text: `${g} itens`,
            isCorrect: false,
            errorDiagnosis: `Respondeu o próprio MDC(${v.qty1}, ${v.qty2}) = ${g}, que representa a quantidade de kits e não o total de itens em cada kit.`,
          },
          {
            text: `${errNonMaxDiv} itens`,
            isCorrect: false,
            errorDiagnosis: `Dividiu os estoques por um divisor comum não máximo (${g / 2} kits em vez de ${g} kits).`,
          },
          {
            text: `${l} itens`,
            isCorrect: false,
            errorDiagnosis: `Calculou o MMC(${v.qty1}, ${v.qty2}) = ${l} em vez do MDC.`,
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-02',
        conceptName: 'MDC e interpretação da grandeza solicitada',
        trapType: 'Confusão entre número de grupos (MDC) e elementos por grupo',
        statement: `Um almoxarifado precisa distribuir ${v.qty1} ${v.item1} e ${v.qty2} ${v.item2} para formar o maior número possível de kits idênticos, utilizando todos os materiais sem sobras. Quantos itens (${v.item1} + ${v.item2}) haverá em cada kit?`,
        hint: 'Determine primeiro qual é o maior número possível de kits idênticos e depois divida cada estoque por essa quantidade.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `O maior número possível de kits idênticos sem sobras é dado por MDC(${v.qty1}, ${v.qty2}) = ${g} kits.`,
          `Quantidade de ${v.item1} em cada kit: ${v.qty1} ÷ ${g} = ${perKit1}.`,
          `Quantidade de ${v.item2} em cada kit: ${v.qty2} ÷ ${g} = ${perKit2}.`,
          `Total de itens por kit: ${perKit1} + ${perKit2} = ${exact} itens.`,
        ],
        intendedTrap:
          'Fazer o aluno parar no cálculo do MDC e marcá-lo diretamente como resposta, sem perceber que a pergunta pede o número de itens dentro de cada kit.',
        probableError: `Marcar ${g} itens (que é o número de kits) ou confundir MDC com MMC (${l}).`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige calcular o MDC por fatoração ou Euclides e realizar etapa adicional de repartição proporcional.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'O valor do MDC é o ponto onde estudantes treinados mecanicamente encerram o problema, tornando o distrator extremamente persuasivo.',
        isMultiSelect: false,
        spec: { kind: 'gcd_kits_items_per_kit', qty1: v.qty1, qty2: v.qty2 },
      };
    }

    case 'TPL_MODULAR_NEG': {
      const variants = [
        { divisor: 9, rem: 2, coef: 2, offset: -7, minN: 11 },
        { divisor: 11, rem: 2, coef: 3, offset: -10, minN: 13 },
      ];
      const v = variants[variantIndex % variants.length];
      const rawSubst = v.coef * v.rem + v.offset; // negative intermediate value
      const exact = euclideanMod(rawSubst, v.divisor);
      const errNeg = rawSubst;
      const errAbs = Math.abs(rawSubst);
      const errIgnoreCoef = Math.abs(v.rem + v.offset);

      const exprText = `${v.coef}n − ${Math.abs(v.offset)}`;
      const correctText = `${exact}`;
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: `Resposta correta após redução euclidiana módulo ${v.divisor} (${rawSubst} + ${v.divisor} = ${exact}).`,
          },
          {
            text: `−${Math.abs(errNeg)}`,
            isCorrect: false,
            errorDiagnosis: `Substituiu n pelo resto ${v.rem} e aceitou o valor negativo −${Math.abs(errNeg)} como resto, violando 0 ≤ r < ${v.divisor}.`,
          },
          {
            text: `${errAbs}`,
            isCorrect: false,
            errorDiagnosis: `Tomou o módulo |−${Math.abs(errNeg)}| = ${errAbs} em vez de somar o divisor ${v.divisor}.`,
          },
          {
            text: `${errIgnoreCoef}`,
            isCorrect: false,
            errorDiagnosis: `Ignorou o coeficiente ${v.coef} ao operar diretamente com o resto (${v.rem} − ${Math.abs(v.offset)}) e tomou seu valor absoluto.`,
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-02',
        conceptName: 'Restos de divisão e redução modular de valor negativo',
        trapType: 'Resto negativo ou módulo simples em vez de redução euclidiana',
        statement: `Um número inteiro n ≥ ${v.minN} deixa resto ${v.rem} quando dividido por ${v.divisor}. Qual é o resto da divisão de ${exprText} por ${v.divisor}?`,
        hint: 'Escreva n na forma de um múltiplo do divisor mais o resto e lembre-se de que o resto da divisão euclidiana nunca é negativo.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Como n deixa resto ${v.rem} na divisão por ${v.divisor}, podemos escrever n = ${v.divisor}k + ${v.rem}, com k inteiro positivo (pois n ≥ ${v.minN}).`,
          `Substituindo em ${exprText}: ${v.coef}(${v.divisor}k + ${v.rem}) − ${Math.abs(v.offset)} = ${v.divisor}(${v.coef}k) + (${rawSubst}).`,
          `Como o resto deve satisfazer 0 ≤ r < ${v.divisor}, reescrevemos: ${v.divisor}(${v.coef}k − 1) + (${v.divisor} + (${rawSubst})) = ${v.divisor}(${v.coef}k − 1) + ${exact}.`,
          `Verificação com n = ${v.minN}: ${v.coef}×${v.minN} − ${Math.abs(v.offset)} = ${v.coef * v.minN + v.offset} = ${Math.floor((v.coef * v.minN + v.offset) / v.divisor)}×${v.divisor} + ${exact}. Logo, o resto é ${exact}.`,
        ],
        intendedTrap:
          'A substituição direta do resto gera um inteiro negativo, induzindo o aluno a responder o número negativo ou apenas descartar o sinal (valor absoluto) em vez de somar o divisor.',
        probableError: `Calcular ${v.coef}×${v.rem} − ${Math.abs(v.offset)} = ${rawSubst} e responder −${Math.abs(errNeg)} ou |${rawSubst}| = ${errAbs}.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige expressar n = q·d + r e reagrupar múltiplos do divisor para garantir resto no intervalo canônico [0, d − 1].',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'Remover o sinal negativo de um resto intermediário (|−r| em vez de d − r) é um dos erros conceituais mais frequentes em aritmética modular.',
        isMultiSelect: false,
        spec: {
          kind: 'modular_linear',
          divisor: v.divisor,
          rem: v.rem,
          coef: v.coef,
          offset: v.offset,
          minN: v.minN,
        },
      };
    }

    case 'TPL_RATIO_SHIFT': {
      const totalInitial = 60;
      const r1A = 2;
      const r1B = 3;
      const r2A = 1;
      const r2B = 2;
      const alc = (totalInitial * r1A) / (r1A + r1B); // 24
      const wat = (totalInitial * r1B) / (r1A + r1B); // 36
      const targetWat = (alc * r2B) / r2A; // 48
      const exact = targetWat - wat; // 12

      const correctText = `${exact} litros`;
      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta mantendo o volume de álcool constante e calculando apenas o acréscimo de água.',
          },
          {
            text: `${targetWat} litros`,
            isCorrect: false,
            errorDiagnosis: 'Respondeu o volume final total de água (48 L) em vez da quantidade adicionada.',
          },
          {
            text: `${alc} litros`,
            isCorrect: false,
            errorDiagnosis: 'Confundiu o volume fixo de álcool (24 L) com o volume de água a acrescentar.',
          },
          {
            text: `6 litros`,
            isCorrect: false,
            errorDiagnosis: 'Supôs que alterar a razão de 2:3 para 1:2 mantém o volume total fixo em 60 litros.',
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-04',
        conceptName: 'Razão e proporção com acréscimo unilateral',
        trapType: 'Confusão entre volume final e acréscimo ou invariância falsa do total',
        statement: `Em um reservatório com ${totalInitial} litros de mistura, a razão entre os volumes de álcool e água é de ${r1A} para ${r1B}. Quantos litros de água pura devem ser adicionados à mistura para que a nova razão entre álcool e água passe a ser de ${r2A} para ${r2B}?`,
        hint: 'Identifique qual dos dois componentes não muda de volume durante o processo.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Inicialmente há ${r1A} + ${r1B} = 5 partes para ${totalInitial} L, logo cada parte vale 12 L.`,
          `Volume inicial de álcool = 2 × 12 = ${alc} L; volume inicial de água = 3 × 12 = ${wat} L.`,
          `Como só se adiciona água, o álcool permanece em ${alc} L. Para a razão 1:2, a água final deve ser 2 × ${alc} = ${targetWat} L.`,
          `Água adicionada = ${targetWat} − ${wat} = ${exact} litros.`,
        ],
        intendedTrap:
          'Induzir o estudante a responder o volume final de água (48 L) ou assumir que o volume total continua sendo 60 L.',
        probableError: `Calcular o novo volume de água (${targetWat} L) e esquecer de subtrair os ${wat} L já presentes.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Exige decomposição proporcional inicial, identificação da grandeza invariante e cálculo da diferença final.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'O volume final (48 L) e o erro de total fixo (6 L) são distratores naturais para leituras apressadas de razão.',
        isMultiSelect: false,
        spec: {
          kind: 'ratio_shift_add_second',
          totalInitial,
          r1A,
          r1B,
          r2A,
          r2B,
        },
      };
    }

    case 'TPL_DECIMAL_ROUNDING': {
      const baseQty = 3;
      const basePrice = new Rational(20, 1);
      const targetQty = 7;
      const exactRational = basePrice.mul(new Rational(targetQty, baseQty)); // 140/3
      const correctText = exactRational.toBRL(); // R$ 46,67

      const errPrematureUp = Rational.fromDecimalString('6.67').mul(new Rational(targetQty)); // 46.69
      const errPrematureDown = Rational.fromDecimalString('6.66').mul(new Rational(targetQty)); // 46.62
      const errTruncateFinal = Rational.fromDecimalString('46.66');

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorDiagnosis: 'Resposta correta mantendo a fração exata até o arredondamento final para 2 casas decimais.',
          },
          {
            text: errPrematureUp.toBRL(),
            isCorrect: false,
            errorDiagnosis: 'Arredondou o preço unitário prematuramente para R$ 6,67 e multiplicou por 7, acumulando erro de centavos.',
          },
          {
            text: errPrematureDown.toBRL(),
            isCorrect: false,
            errorDiagnosis: 'Truncou o preço unitário para R$ 6,66 antes de multiplicar por 7.',
          },
          {
            text: errTruncateFinal.toBRL(),
            isCorrect: false,
            errorDiagnosis: 'Truncou a dízima final 46,666... em vez de arredondar pela regra padrão declarada.',
          },
        ],
        rng
      );

      return {
        id,
        templateId,
        conceptCode: 'ARI-06',
        conceptName: 'Proporcionalidade decimal e arredondamento final',
        trapType: 'Erro acumulado por arredondamento intermediário prematuro',
        statement: `Três metros de um cabo técnico custam exatamente R$ 20,00. Mantendo-se a proporcionalidade exata sem arredondamentos intermediários, quanto custarão ${targetQty} metros desse cabo? Arredonde apenas o resultado final para duas casas decimais (regra padrão: dígito igual ou superior a 5 arredonda para cima).`,
        hint: 'Mantenha o preço por metro em forma de fração até efetuar a multiplicação final.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Preço exato por metro: R$ 20,00 ÷ 3 = 20/3 reais.`,
          `Custo exato para ${targetQty} metros: ${targetQty} × (20/3) = 140/3 = 46,6666... reais.`,
          `Aplicando o arredondamento padrão na terceira casa decimal (6 ≥ 5): ${correctText}.`,
        ],
        intendedTrap:
          'Induzir o arredondamento imediato do preço unitário (R$ 6,67) antes de multiplicar por 7, propagando um desvio de R$ 0,02.',
        probableError: `Dividir 20 por 3, arredondar para R$ 6,67 e multiplicar por 7, obtendo ${errPrematureUp.toBRL()}.`,
        mathDifficulty: 3,
        mathDifficultyJustification:
          'Requer preservar representação racional de dízima periódica e aplicar corretamente a precisão declarada ao final.',
        trapDifficulty: 4,
        trapDifficultyJustification:
          'Arredondar o preço unitário em moeda é hábito comum no cotidiano, levando diretamente ao distrator R$ 46,69.',
        isMultiSelect: false,
        spec: {
          kind: 'decimal_unit_rounding',
          baseQty,
          basePriceNum: 20,
          basePriceDen: 1,
          targetQty,
          decimalPlaces: 2,
          roundingDeclared: true,
        },
      };
    }
  }
}

export const PRIMARY_TEMPLATES: TemplateId[] = [
  'TPL_PCT_CHAIN',
  'TPL_FRAC_REMAINDER',
  'TPL_SIGNED_POWERS',
  'TPL_ABS_NESTED',
  'TPL_WEIGHTED_MEAN',
  'TPL_LCM_REMAINDER',
  'TPL_AVG_SPEED_UNEQUAL',
  'TPL_COMPOUND_FRAC_DIV',
  'TPL_GCD_KITS',
  'TPL_MODULAR_NEG',
];

export const RESERVE_TEMPLATES: TemplateId[] = [
  'TPL_RATIO_SHIFT',
  'TPL_DECIMAL_ROUNDING',
];

/**
 * Generates an initial 10-question candidate batch.
 * When stressMode is true, intentionally injects two defective generator outputs
 * (1 wrong arithmetic answer, 1 equivalent distractor pair) so the auditor can
 * verify real rejection, logging, replacement, and re-validation behavior.
 */
export function generateCandidateBatch(seed: number, stressMode: boolean): MathQuestion[] {
  const rng = createSeededRng(seed);
  const questions = PRIMARY_TEMPLATES.map((tpl, idx) => {
    const numStr = String(idx + 1).padStart(2, '0');
    const variantIdx = Math.floor(rng() * 10);
    return buildQuestionFromTemplate(tpl, `Q-ARI-${numStr}`, variantIdx, rng);
  });

  if (stressMode) {
    // Fault 1 on index 2: corrupt the marked correct answer (math error)
    const qFault1 = { ...questions[2], options: questions[2].options.map((o) => ({ ...o })) };
    const wrongOpt = qFault1.options.find((o) => !o.isCorrect);
    if (wrongOpt) {
      qFault1.options.forEach((o) => {
        o.isCorrect = o.letter === wrongOpt.letter;
      });
      qFault1.correctAnswer = wrongOpt.text;
    }
    questions[2] = qFault1;

    // Fault 2 on index 7: inject an equivalent fraction distractor (e.g., 14/6 alongside 7/3)
    const qFault2 = { ...questions[7], options: questions[7].options.map((o) => ({ ...o })) };
    const correctOpt = qFault2.options.find((o) => o.isCorrect);
    const distractorOpt = qFault2.options.find((o) => !o.isCorrect);
    if (correctOpt && distractorOpt && correctOpt.text.includes('/')) {
      const [n, d] = correctOpt.text.split('/').map((x) => Number(x.replace('−', '-')));
      if (Number.isFinite(n) && Number.isFinite(d)) {
        distractorOpt.text = `${n * 2}/${d * 2}`;
      }
    }
    questions[7] = qFault2;
  }

  return questions;
}
