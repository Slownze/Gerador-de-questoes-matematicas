import {
  Rational,
  euclideanMod,
  evaluateExactExpression,
  exactIntSqrt,
  formatSignedInt,
  gcd,
  lcm,
} from './exactMath';
import { ARITHMETIC_TEMPLATE_CATALOG, getTemplateDescriptor } from './registry';
import { MathQuestion, QuestionOption, TemplateId } from './types';

interface RawOptionDraft {
  text: string;
  isCorrect: boolean;
  errorCode: string;
  errorStage: string;
  errorDiagnosis: string;
  whyPlausible: string;
  simulatedErrorRoute: string;
  generatedByErrorRoute: boolean;
}

function shuffleOptions(rawOptions: RawOptionDraft[], rng: () => number): QuestionOption[] {
  const arr = [...rawOptions];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  return arr.map((opt, idx) => ({
    letter: letters[idx],
    ...opt,
  }));
}

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function formatVariationPct(r: Rational): string {
  const pct = r.mul(new Rational(100));
  const isNeg = pct.num < 0n;
  const absPct = pct.abs().toDecimalPT(2, true);
  return `${isNeg ? 'Redução' : 'Aumento'} de ${absPct}%`;
}

export interface BuildQuestionOptions {
  templateId: TemplateId;
  id: string;
  seedUsed: number;
  requestedMathDifficulty?: number;
  requestedTrapDifficulty?: number;
  rng: () => number;
}

export function buildQuestionFromTemplate(opts: BuildQuestionOptions): MathQuestion {
  const { templateId, id, seedUsed, rng } = opts;
  const reqMath = opts.requestedMathDifficulty ?? 3;
  const reqTrap = opts.requestedTrapDifficulty ?? 4;
  const desc = getTemplateDescriptor(templateId);

  const baseMeta = {
    id,
    subject: desc.subject,
    subtopic: desc.subtopic,
    templateId: desc.templateId,
    templateVersion: desc.templateVersion,
    familyCode: desc.familyCode,
    conceptCode: desc.familyCode,
    conceptId: desc.conceptId,
    conceptName: desc.conceptName,
    trapId: desc.trapId,
    trapCategory: desc.trapCategory,
    canonicalSignature: desc.canonicalSignature,
    procedureFingerprint: desc.procedureFingerprint,
    seedUsed,
    requestedMathDifficulty: reqMath,
    mathDifficulty: reqMath,
    requestedTrapDifficulty: reqTrap,
    trapDifficulty: reqTrap,
    isMultiSelect: false,
  };

  switch (templateId) {
    case 'TPL_PCT_CHAIN': {
      const tuples = [
        { pct1: 25, pct2: 20, pct3: 25 },
        { pct1: 20, pct2: 25, pct3: 20 },
        { pct1: 50, pct2: 20, pct3: 25 },
        { pct1: 40, pct2: 25, pct3: 20 },
        { pct1: 60, pct2: 25, pct3: 20 },
        { pct1: 30, pct2: 20, pct3: 25 },
        { pct1: 25, pct2: 40, pct3: 20 },
        { pct1: 50, pct2: 30, pct3: 20 },
        { pct1: 80, pct2: 25, pct3: 20 },
        { pct1: 20, pct2: 10, pct3: 25 },
      ];
      const contexts = [
        'o estoque de insumos de uma gráfica',
        'o volume mensal de pedidos de uma distribuidora',
        'a receita operacional de uma oficina técnica',
        'o número de atendimentos de um laboratório',
        'a produção mensal de peças de uma fábrica',
      ];
      const v = pick(tuples, rng);
      const ctx = pick(contexts, rng);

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
      const errAddText = formatVariationPct(errAdditive);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Composição multiplicativa completa',
            errorDiagnosis: 'Resposta correta obtida pela multiplicação dos três fatores sucessivos.',
            whyPlausible: 'Aplica cada taxa sobre a base efetivamente atualizada no mês anterior.',
            simulatedErrorRoute: `(${100 + v.pct1}/100)·(${100 - v.pct2}/100)·(${100 - v.pct3}/100) − 1`,
            generatedByErrorRoute: true,
          },
          {
            text: errAddText,
            isCorrect: false,
            errorCode: 'ERR-PCT-LINEAR',
            errorStage: 'Combinação das taxas',
            errorDiagnosis: `Somou algebricamente as taxas (+${v.pct1}% − ${v.pct2}% − ${v.pct3}%), ignorando a mudança de base.`,
            whyPlausible: 'Induzido pela intuição aditiva de que percentuais sucessivos podem ser somados.',
            simulatedErrorRoute: `(+${v.pct1} − ${v.pct2} − ${v.pct3}) / 100`,
            generatedByErrorRoute: true,
          },
          {
            text: formatVariationPct(errCombinedDrops),
            isCorrect: false,
            errorCode: 'ERR-PCT-QUEDAS-SOMADAS',
            errorStage: 'Segunda e terceira etapas',
            errorDiagnosis: `Somou as duas reduções (${v.pct2}% + ${v.pct3}%) em uma queda única sobre o valor do 1º mês.`,
            whyPlausible: 'Reconhece a primeira mudança de base, mas lineariza as duas reduções consecutivas.',
            simulatedErrorRoute: `(${100 + v.pct1}/100)·(1 − (${v.pct2}+${v.pct3})/100) − 1`,
            generatedByErrorRoute: true,
          },
          {
            text: formatVariationPct(errLinearMiddle),
            isCorrect: false,
            errorCode: 'ERR-PCT-SUB-DIRETA',
            errorStage: 'Segunda etapa',
            errorDiagnosis: `Subtraiu ${v.pct2} pontos percentuais diretamente de ${100 + v.pct1}% em vez de multiplicar por ${f2.toDecimalPT(2)}.`,
            whyPlausible: 'Confunde redução percentual relativa com subtração de pontos percentuais.',
            simulatedErrorRoute: `((${100 + v.pct1} − ${v.pct2})/100)·(${100 - v.pct3}/100) − 1`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Linearização de taxas sobre bases distintas',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: 'Multiplicar os fatores (1 + a/100)·(1 − b/100)·(1 − c/100).',
          expectedMisconception: 'Somar algebricamente +a − b − c como se a base permanecesse fixa.',
          stageInProblem: 'Composição das três variações percentuais consecutivas.',
          concreteConsequence: `Produz ${errAddText} em vez de ${correctText}.`,
          expectedWrongValue: errAddText,
          plausibilityJustification: 'A soma algébrica direta gera taxa inteira limpa e imediata.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { pct1: v.pct1, pct2: v.pct2, pct3: v.pct3 },
        parameterConstraints: ['pct1 > 0', '0 < pct2 < 100', '0 < pct3 < 100', 'pct2 + pct3 < 100'],
        domainConstraints: ['Fatores multiplicativos positivos', 'Base inicial simbólica > 0'],
        mathRepresentation: `Δ = ((100+${v.pct1})/100) × ((100−${v.pct2})/100) × ((100−${v.pct3})/100) − 1`,
        statement: `Em três meses consecutivos, ${ctx} sofreu um aumento de ${v.pct1}% no primeiro mês, uma redução de ${v.pct2}% sobre o total do primeiro mês no segundo mês e uma nova redução de ${v.pct3}% sobre o total do segundo mês no terceiro mês. Em relação ao valor inicial antes do primeiro mês, qual foi a variação percentual acumulada?`,
        hint: 'Converta cada variação em um fator multiplicativo e aplique-os sequencialmente sobre uma base inicial de 100.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          'Considere o valor inicial igual a 1 (ou 100%).',
          `1º mês (+${v.pct1}%): fator = ${f1.toDecimalPT(2)}.`,
          `2º mês (−${v.pct2}% sobre a nova base): ${f1.toDecimalPT(2)} × ${f2.toDecimalPT(2)} = ${f1.mul(f2).toDecimalPT(4, true)}.`,
          `3º mês (−${v.pct3}% sobre o saldo do 2º mês): ${f1.mul(f2).toDecimalPT(4, true)} × ${f3.toDecimalPT(2)} = ${f1.mul(f2).mul(f3).toDecimalPT(4, true)}.`,
          `Variação acumulada: ${f1.mul(f2).mul(f3).toDecimalPT(4, true)} − 1 = ${exactVar.mul(new Rational(100)).toDecimalPT(2, true)}% → ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a soma algébrica direta das porcentagens (+a − b − c) ou a linearização parcial das quedas sobre bases distintas.',
        probableError: `Somar +${v.pct1}% − ${v.pct2}% − ${v.pct3}% e responder ${errAddText}.`,
        mathDifficultyJustification:
          'Exige encadear três fatores racionais e interpretar a diferença em relação à unidade como variação percentual.',
        trapDifficultyJustification:
          'Taxas compostas tornam a soma linear imediata e geram distratores plausíveis para erros parciais de base.',
        spec: { kind: 'pct_chain', pct1: v.pct1, pct2: v.pct2, pct3: v.pct3 },
      };
    }

    case 'TPL_PCT_REVERSE_RECOVERY': {
      const discounts = [20, 36, 50, 60, 80];
      const prices = [200, 250, 320, 400, 480, 600, 750, 800];
      const d = pick(discounts, rng);
      const price = pick(prices, rng);

      const discounted = new Rational(price).mul(new Rational(100 - d, 100));
      const exactPct = new Rational(100 * d, 100 - d); // percentage value e.g. 25 for 25%
      const errSymmetry = new Rational(d, 1);
      const errProduct = new Rational(d * (100 - d), 100);
      const errAddedSelf = new Rational(d * (100 + d), 100);

      const fmtPct = (r: Rational) => `${r.toDecimalPT(2, true)}%`;
      const correctText = fmtPct(exactPct);
      const errSymText = fmtPct(errSymmetry);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Divisão do desconto pela base reduzida',
            errorDiagnosis: 'Resposta correta dividindo o valor descontado pelo preço promocional reduzido.',
            whyPlausible: 'Calcula o aumento relativo à nova base após o desconto.',
            simulatedErrorRoute: `(100 · ${d}) / (100 − ${d})`,
            generatedByErrorRoute: true,
          },
          {
            text: errSymText,
            isCorrect: false,
            errorCode: 'ERR-PCT-SIMETRIA',
            errorStage: 'Identificação da base do aumento',
            errorDiagnosis: `Supôs que um aumento de ${d}% sobre o preço reduzido desfaz exatamente o desconto de ${d}%.`,
            whyPlausible: 'Viés de simetria percentual — o erro mais comum em variações inversas.',
            simulatedErrorRoute: `${d}%`,
            generatedByErrorRoute: true,
          },
          {
            text: fmtPct(errProduct),
            isCorrect: false,
            errorCode: 'ERR-PCT-PRODUTO',
            errorStage: 'Relação entre taxa e fator restante',
            errorDiagnosis: `Multiplicou ${d}% pelo fator restante (${100 - d}%) em vez de dividir por ele.`,
            whyPlausible: 'Aplica multiplicação direta em vez de razão inversa.',
            simulatedErrorRoute: `(${d} · (100 − ${d})) / 100`,
            generatedByErrorRoute: true,
          },
          {
            text: fmtPct(errAddedSelf),
            isCorrect: false,
            errorCode: 'ERR-PCT-COMPOSTO-DIRETO',
            errorStage: 'Ajuste de recomposição',
            errorDiagnosis: `Calculou ${d}% aumentado em ${d}% (${d} × ${(100 + d) / 100}) em vez de resolver 1/(1 − ${d}/100) − 1.`,
            whyPlausible: 'Percebe que a taxa precisa ser maior que o desconto, mas aplica acréscimo aproximado incorreto.',
            simulatedErrorRoute: `(${d} · (100 + ${d})) / 100`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Simetria falsa entre desconto e aumento posterior',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Calcular o acréscimo sobre a base reduzida (${discounted.toBRL()}).`,
          expectedMisconception: `Responder ${d}% assumindo que aumentar o mesmo percentual restaura o preço original.`,
          stageInProblem: 'Escolha do denominador ao calcular a taxa de recomposição.',
          concreteConsequence: `Leva a ${errSymText} (preço final inferior ao inicial) em vez de ${correctText}.`,
          expectedWrongValue: errSymText,
          plausibilityJustification: 'O preço inicial R$ explicitado reforça a ilusão de simetria entre queda e volta.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { initialPrice: price, discountPct: d },
        parameterConstraints: ['initialPrice > 0', '0 < discountPct < 100', '100*d/(100-d) decimal finito'],
        domainConstraints: ['Preço promocional > 0'],
        mathRepresentation: `x% = ((P − P·(1 − ${d}/100)) / (P·(1 − ${d}/100))) × 100 = 100·${d} / (100 − ${d})`,
        statement: `Um equipamento que custava R$ ${price},00 recebeu um desconto de ${d}% em uma promoção. Encerrada a promoção, qual percentual exato de aumento deve ser aplicado sobre o preço promocional para que o equipamento volte a custar exatamente R$ ${price},00?`,
        hint: 'Calcule primeiro o preço promocional em reais e use esse novo valor como base (100%) para o cálculo do aumento.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Preço após desconto de ${d}%: R$ ${price},00 × (1 − ${d}/100) = ${discounted.toBRL()}.`,
          `Valor a recuperar em reais: R$ ${price},00 − ${discounted.toBRL()} = ${new Rational(price).sub(discounted).toBRL()}.`,
          `Taxa relativa ao preço promocional: (${new Rational(price).sub(discounted).toFractionString()}) ÷ (${discounted.toFractionString()}) = ${exactPct.div(new Rational(100)).toFractionString()}.`,
          `Em porcentagem: ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a resposta simétrica igual ao percentual de desconto sem alterar o denominador para o preço já reduzido.',
        probableError: `Responder ${errSymText} acreditando que desconto e aumento de mesma taxa se cancelam.`,
        mathDifficultyJustification:
          'Envolve duas etapas inversas com mudança explícita de base percentual e divisão racional.',
        trapDifficultyJustification:
          'A simetria intuitiva entre −d% e +d% e o distrator de correção parcial exigem domínio real da base de cálculo.',
        spec: { kind: 'pct_reverse_recovery', initialPrice: price, discountPct: d },
      };
    }

    case 'TPL_FRAC_REMAINDER': {
      const variants = [
        { num1: 2, den1: 5, num2: 1, den2: 3, rem: 36 },
        { num1: 2, den1: 5, num2: 1, den2: 3, rem: 48 },
        { num1: 2, den1: 5, num2: 1, den2: 3, rem: 60 },
        { num1: 1, den1: 4, num2: 2, den2: 5, rem: 63 },
        { num1: 1, den1: 4, num2: 2, den2: 5, rem: 126 },
        { num1: 1, den1: 3, num2: 1, den2: 4, rem: 45 },
        { num1: 1, den1: 3, num2: 1, den2: 4, rem: 75 },
        { num1: 3, den1: 7, num2: 1, den2: 4, rem: 27 },
        { num1: 3, den1: 7, num2: 1, den2: 4, rem: 54 },
      ];
      const subjects = [
        { verb: 'revisou', noun: 'manual técnico', unit: 'páginas' },
        { verb: 'catalogou', noun: 'arquivo de relatórios', unit: 'páginas' },
        { verb: 'diagramou', noun: 'caderno de exercícios', unit: 'páginas' },
      ];
      const v = pick(variants, rng);
      const s = pick(subjects, rng);

      const f1 = new Rational(v.num1, v.den1);
      const rem1 = new Rational(1).sub(f1);
      const f2OfTotal = rem1.mul(new Rational(v.num2, v.den2));
      const remFinal = rem1.sub(f2OfTotal);
      const total = new Rational(v.rem).div(remFinal);

      const errSameBaseDen = new Rational(1).sub(f1).sub(new Rational(v.num2, v.den2));
      const errSameBase = new Rational(v.rem).div(errSameBaseDen);
      const errIgnoreSecond = new Rational(v.rem).div(rem1);
      const errUseStep2AsRem = new Rational(v.rem).div(f2OfTotal);

      const correctText = `${total.toFractionString()} ${s.unit}`;
      const errSameBaseText = `${errSameBase.toDecimalPT(2, true)} ${s.unit}`;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Recomposição do todo pela fração restante',
            errorDiagnosis: 'Resposta correta invertendo a fração efetivamente restante após as duas etapas.',
            whyPlausible: 'Aplica a segunda fração sobre o saldo restante e divide pela fração complementar.',
            simulatedErrorRoute: `${v.rem} ÷ ((1 − ${v.num1}/${v.den1})·(1 − ${v.num2}/${v.den2}))`,
            generatedByErrorRoute: true,
          },
          {
            text: errSameBaseText,
            isCorrect: false,
            errorCode: 'ERR-FRAC-BASE-TOT',
            errorStage: 'Aplicação da segunda fração',
            errorDiagnosis: `Subtraiu ${v.num2}/${v.den2} do total inteiro em vez de aplicá-la sobre o restante (${rem1.toFractionString()}).`,
            whyPlausible: 'Soma direta de frações sobre o mesmo todo gera um valor inteiro plausível.',
            simulatedErrorRoute: `${v.rem} ÷ (1 − ${v.num1}/${v.den1} − ${v.num2}/${v.den2})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errIgnoreSecond.toDecimalPT(2, true)} ${s.unit}`,
            isCorrect: false,
            errorCode: 'ERR-FRAC-OMITE-ETAPA2',
            errorStage: 'Interpretação do saldo final',
            errorDiagnosis: `Igualou as ${v.rem} ${s.unit} diretamente ao restante da primeira etapa (${rem1.toFractionString()}).`,
            whyPlausible: 'Esquece de descontar a parcela executada na segunda semana.',
            simulatedErrorRoute: `${v.rem} ÷ (1 − ${v.num1}/${v.den1})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errUseStep2AsRem.toDecimalPT(2, true)} ${s.unit}`,
            isCorrect: false,
            errorCode: 'ERR-FRAC-TROCA-CONCLUIDO',
            errorStage: 'Complementar da segunda etapa',
            errorDiagnosis: `Confundiu a fração executada na 2ª etapa (${f2OfTotal.toFractionString()}) com a fração que faltava.`,
            whyPlausible: 'Usa a fração multiplicada da segunda etapa sem calcular seu complemento.',
            simulatedErrorRoute: `${v.rem} ÷ ((1 − ${v.num1}/${v.den1})·(${v.num2}/${v.den2}))`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Confusão de base em frações sucessivas',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Calcular ${v.num2}/${v.den2} sobre o restante (${rem1.toFractionString()}) antes de recompor o total.`,
          expectedMisconception: `Subtrair ${v.num1}/${v.den1} e ${v.num2}/${v.den2} diretamente da unidade 1.`,
          stageInProblem: 'Modelagem da fração executada na segunda semana.',
          concreteConsequence: `Produz ${errSameBaseText} em vez de ${correctText}.`,
          expectedWrongValue: errSameBaseText,
          plausibilityJustification: 'A subtração direta resulta em inteiro exato, mascarando o erro de base.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: {
          num1: v.num1,
          den1: v.den1,
          num2: v.num2,
          den2: v.den2,
          remainingUnits: v.rem,
        },
        parameterConstraints: ['0 < f1 < 1', '0 < f2 < 1', 'total inteiro positivo'],
        domainConstraints: ['Contagem de páginas inteira e positiva'],
        mathRepresentation: `T = ${v.rem} ÷ ((1 − ${v.num1}/${v.den1}) × (1 − ${v.num2}/${v.den2}))`,
        statement: `Uma equipe ${s.verb} ${v.num1}/${v.den1} de um ${s.noun} na primeira semana. Na segunda semana, trabalhou em ${v.num2}/${v.den2} das ${s.unit} que ainda faltavam. Sabendo que ainda restam ${v.rem} ${s.unit} sem concluir, quantas ${s.unit} tem o ${s.noun} ao todo?`,
        hint: 'Determine primeiro que fração sobrou após a primeira semana antes de calcular a fração da segunda semana.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Após a 1ª semana, restou 1 − ${v.num1}/${v.den1} = ${rem1.toFractionString()} do total.`,
          `Na 2ª semana, concluiu (${v.num2}/${v.den2}) × (${rem1.toFractionString()}) = ${f2OfTotal.toFractionString()} do total.`,
          `Fração ainda restante: ${rem1.toFractionString()} − ${f2OfTotal.toFractionString()} = ${remFinal.toFractionString()}.`,
          `Total = ${v.rem} ÷ (${remFinal.toFractionString()}) = ${correctText}.`,
        ],
        intendedTrap:
          'Levar o estudante a somar as duas frações sobre a mesma base inicial em vez de aplicar a segunda fração sobre o saldo restante.',
        probableError: `Calcular 1 − ${v.num1}/${v.den1} − ${v.num2}/${v.den2} e obter ${errSameBaseText}.`,
        mathDifficultyJustification:
          'Exige multiplicação encadeada de frações complementares e divisão por fração para recompor o todo.',
        trapDifficultyJustification:
          `A soma direta das frações sobre o todo resulta em valor limpo (${errSameBaseText}), escondendo o erro conceitual.`,
        spec: {
          kind: 'frac_remainder_total',
          num1: v.num1,
          den1: v.den1,
          num2: v.num2,
          den2: v.den2,
          remainingUnits: v.rem,
          unitLabel: s.unit,
        },
      };
    }

    case 'TPL_COMPOUND_FRAC_DIV': {
      const variants = [
        { aNum: 5, aDen: 6, bNum: 1, bDen: 4, cNum: 7, cDen: 12, dNum: 1, dDen: 3 },
        { aNum: 7, aDen: 8, bNum: 1, bDen: 6, cNum: 5, cDen: 12, dNum: 1, dDen: 4 },
        { aNum: 5, aDen: 8, bNum: 1, bDen: 4, cNum: 3, cDen: 4, dNum: 1, dDen: 6 },
        { aNum: 7, aDen: 10, bNum: 1, bDen: 5, cNum: 5, cDen: 6, dNum: 1, dDen: 2 },
        { aNum: 9, aDen: 10, bNum: 1, bDen: 4, cNum: 7, cDen: 8, dNum: 3, dDen: 4 },
        { aNum: 4, aDen: 5, bNum: 1, bDen: 3, cNum: 5, cDen: 6, dNum: 1, dDen: 4 },
      ];
      const v = pick(variants, rng);
      const numVal = new Rational(v.aNum, v.aDen).sub(new Rational(v.bNum, v.bDen));
      const denVal = new Rational(v.cNum, v.cDen).sub(new Rational(v.dNum, v.dDen));
      const exact = numVal.div(denVal);

      const errNoInvert = numVal.mul(denVal);
      const errInvertFirst = new Rational(1).div(numVal).mul(denVal);
      const errNaiveSub = new Rational(v.aNum - v.bNum, v.aDen - v.bDen).div(
        new Rational(v.cNum - v.dNum, v.cDen - v.dDen)
      );

      const correctText = exact.toFractionString();
      const errInvFirstText = errInvertFirst.toFractionString();

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Simplificação após inversão do divisor',
            errorDiagnosis: 'Resposta correta reduzida à forma irredutível após subtração e inversão do divisor.',
            whyPlausible: 'Respeita denominador comum nos parênteses e a definição de divisão de frações.',
            simulatedErrorRoute: `(${numVal.toFractionString()}) × (${new Rational(1).div(denVal).toFractionString()})`,
            generatedByErrorRoute: true,
          },
          {
            text: errNoInvert.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-FRAC-SEM-INVERSAO',
            errorStage: 'Operação de divisão de frações',
            errorDiagnosis: `Multiplicou ${numVal.toFractionString()} por ${denVal.toFractionString()} sem inverter o divisor.`,
            whyPlausible: 'Acerta as duas subtrações internas, mas aplica multiplicação direta na etapa final.',
            simulatedErrorRoute: `(${numVal.toFractionString()}) × (${denVal.toFractionString()})`,
            generatedByErrorRoute: true,
          },
          {
            text: errInvFirstText,
            isCorrect: false,
            errorCode: 'ERR-FRAC-INV-PRIMEIRA',
            errorStage: 'Escolha da fração a inverter',
            errorDiagnosis: `Inverteu o dividendo (${numVal.toFractionString()}) em vez do divisor (${denVal.toFractionString()}).`,
            whyPlausible: 'Lembra da regra "inverter e multiplicar", mas inverte o termo errado.',
            simulatedErrorRoute: `(1 / (${numVal.toFractionString()})) × (${denVal.toFractionString()})`,
            generatedByErrorRoute: true,
          },
          {
            text: errNaiveSub.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-FRAC-SUB-LINEAR',
            errorStage: 'Subtração de frações de denominadores distintos',
            errorDiagnosis: 'Subtraiu numeradores entre si e denominadores entre si antes de dividir.',
            whyPlausible: 'Generaliza indevidamente a regra da multiplicação para a subtração de frações.',
            simulatedErrorRoute: `((${v.aNum}−${v.bNum})/(${v.aDen}−${v.bDen})) ÷ ((${v.cNum}−${v.dNum})/(${v.cDen}−${v.dDen}))`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Inversão trocada na divisão e subtração linear de termos',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: 'Reduzir cada parêntese ao denominador comum e multiplicar pelo inverso do divisor.',
          expectedMisconception: 'Inverter a primeira fração ou subtrair numeradores e denominadores diretamente.',
          stageInProblem: 'Execução da divisão entre os dois resultados parciais.',
          concreteConsequence: `Leva a ${errInvFirstText} em vez de ${correctText}.`,
          expectedWrongValue: errInvFirstText,
          plausibilityJustification: 'O inverso da fração correta ou o produto direto geram frações irredutíveis plausíveis.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['aDen, bDen, cDen, dDen > 0', 'cNum/cDen − dNum/dDen ≠ 0'],
        domainConstraints: ['Divisor estritamente diferente de zero', 'Resultado em forma irredutível'],
        mathRepresentation: `(${v.aNum}/${v.aDen} − ${v.bNum}/${v.bDen}) ÷ (${v.cNum}/${v.cDen} − ${v.dNum}/${v.dDen})`,
        statement: `Calcule o valor exato, na forma mais simples, da expressão: (${v.aNum}/${v.aDen} − ${v.bNum}/${v.bDen}) ÷ (${v.cNum}/${v.cDen} − ${v.dNum}/${v.dDen}).`,
        hint: 'Reduza primeiro cada parêntese a uma única fração com denominador comum antes de efetuar a divisão.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `1º parêntese: ${v.aNum}/${v.aDen} − ${v.bNum}/${v.bDen} = ${numVal.toFractionString()}.`,
          `2º parêntese: ${v.cNum}/${v.cDen} − ${v.dNum}/${v.dDen} = ${denVal.toFractionString()}.`,
          `Divisão: (${numVal.toFractionString()}) × (${new Rational(1).div(denVal).toFractionString()}) = ${correctText}.`,
        ],
        intendedTrap:
          'Testar simultaneamente a subtração de frações de denominadores distintos e a escolha correta de qual fração inverter.',
        probableError: `Inverter a primeira fração (${errInvFirstText}) ou subtrair numeradores e denominadores diretamente (${errNaiveSub.toFractionString()}).`,
        mathDifficultyJustification:
          'Combina dois cálculos de denominador comum, divisão racional e simplificação final irredutível.',
        trapDifficultyJustification:
          'Cada distrator representa uma violação específica das regras de operações com frações.',
        spec: { kind: 'compound_frac_div', ...v },
      };
    }

    case 'TPL_SIGNED_POWERS': {
      const variants = [
        { b1: 2, e1: 4, b2: 2, e2: 3, b3: 3, div3: -3, e4: 5 },
        { b1: 4, e1: 2, b2: 2, e2: 3, b3: 6, div3: -4, e4: 7 },
        { b1: 3, e1: 2, b2: 2, e2: 3, b3: 4, div3: -2, e4: 5 },
        { b1: 5, e1: 2, b2: 3, e2: 3, b3: 6, div3: -9, e4: 3 },
        { b1: 6, e1: 2, b2: 2, e2: 3, b3: 4, div3: -8, e4: 9 },
        { b1: 2, e1: 4, b2: 3, e2: 3, b3: 6, div3: -3, e4: 7 },
      ];
      const v = pick(variants, rng);
      const sup = (n: number) =>
        String(n)
          .replace(/2/g, '²')
          .replace(/3/g, '³')
          .replace(/4/g, '⁴')
          .replace(/5/g, '⁵')
          .replace(/7/g, '⁷')
          .replace(/9/g, '⁹');

      const display = `−${v.b1}${sup(v.e1)} − (−${v.b2})${sup(v.e2)} + (−${v.b3})² ÷ (${formatSignedInt(v.div3)}) − (−1)${sup(v.e4)}`;
      const expr = `-${v.b1}^${v.e1} - (-${v.b2})^${v.e2} + (-${v.b3})^2 / (${v.div3}) - (-1)^${v.e4}`;

      const t1 = -(v.b1 ** v.e1);
      const t2 = v.b2 ** v.e2; // -(-b2^e2)
      const t3 = new Rational(v.b3 ** 2, v.div3);
      const t4 = 1; // -(-1)^odd = +1

      const exact = evaluateExactExpression(expr);
      // Error route 1: treat -b1^e1 as +b1^e1
      const errUnaryPow = exact.add(new Rational(2 * (v.b1 ** v.e1)));
      // Error route 2: miss double negation on -(-b2)^e2
      const errDoubleNeg = exact.sub(new Rational(2 * t2));
      // Error route 3: evaluate (-1)^odd as +1 -> -(1) = -1 instead of +1
      const errOddExp = exact.sub(new Rational(2));

      const correctText = exact.toFractionString();
      const err1Text = errUnaryPow.toFractionString();

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Precedência completa',
            errorDiagnosis: 'Resposta correta respeitando exponenciação antes do sinal unário e paridade de expoentes.',
            whyPlausible: 'Avalia cada potência com seu escopo exato de parênteses.',
            simulatedErrorRoute: expr,
            generatedByErrorRoute: true,
          },
          {
            text: err1Text,
            isCorrect: false,
            errorCode: 'ERR-POT-SINAL-EXT',
            errorStage: 'Primeiro termo (−b^e)',
            errorDiagnosis: `Interpretou −${v.b1}${sup(v.e1)} como (−${v.b1})${sup(v.e1)} = +${v.b1 ** v.e1}.`,
            whyPlausible: 'Confusão clássica entre −a² e (−a)².',
            simulatedErrorRoute: `+(${v.b1}^${v.e1}) − (−${v.b2})^${v.e2} + (−${v.b3})² ÷ (${v.div3}) − (−1)^${v.e4}`,
            generatedByErrorRoute: true,
          },
          {
            text: errDoubleNeg.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-DUPLA-NEG-POT',
            errorStage: 'Segundo termo (−(−b)³)',
            errorDiagnosis: `Manteve o resultado negativo em −(−${v.b2})${sup(v.e2)}, ignorando a inversão da subtração.`,
            whyPlausible: 'Calcula corretamente a potência cúbica negativa, mas descarta o sinal externo.',
            simulatedErrorRoute: `${t1} − ${t2} + (${t3.toFractionString()}) + ${t4}`,
            generatedByErrorRoute: true,
          },
          {
            text: errOddExp.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-EXP-IMPAR',
            errorStage: 'Quarto termo (−(−1)^ímpar)',
            errorDiagnosis: `Avaliou (−1)${sup(v.e4)} como +1 em vez de −1, confundindo expoente ímpar com par.`,
            whyPlausible: 'Aplica a regra de expoente par automaticamente a qualquer potência de −1.',
            simulatedErrorRoute: `${t1} + ${t2} + (${t3.toFractionString()}) − 1`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Escopo do sinal negativo em potências e expoente ímpar',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Avaliar −${v.b1}${sup(v.e1)} como −(${v.b1}${sup(v.e1)}) = ${formatSignedInt(t1)}.`,
          expectedMisconception: `Avaliar −${v.b1}${sup(v.e1)} como positivo (+${v.b1 ** v.e1}).`,
          stageInProblem: 'Precedência entre exponenciação e sinal unário no primeiro termo.',
          concreteConsequence: `Desloca o resultado de ${correctText} para ${err1Text}.`,
          expectedWrongValue: err1Text,
          plausibilityJustification: 'A presença simultânea de −b^e e (−b)^e induz generalização de sinal.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['div3 ≠ 0', 'b3² divisível por div3', 'e1 par', 'e2 e e4 ímpares'],
        domainConstraints: ['Divisor não nulo', 'Resultado inteiro exato'],
        mathRepresentation: expr,
        statement: `Calcule o valor exato da expressão numérica: ${display}.`,
        hint: 'Avalie cada potência observando se o sinal negativo está protegido por parênteses ou fora deles.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `1º termo: −${v.b1}${sup(v.e1)} = −(${v.b1 ** v.e1}) = ${formatSignedInt(t1)}.`,
          `2º termo: (−${v.b2})${sup(v.e2)} = −${t2}, logo −(−${v.b2})${sup(v.e2)} = +${t2}.`,
          `3º termo: (−${v.b3})² ÷ (${formatSignedInt(v.div3)}) = ${v.b3 ** 2} ÷ (${formatSignedInt(v.div3)}) = ${t3.toFractionString()}.`,
          `4º termo: (−1)${sup(v.e4)} = −1, logo −(−1)${sup(v.e4)} = +1.`,
          `Soma final: (${formatSignedInt(t1)}) + ${t2} + (${t3.toFractionString()}) + 1 = ${correctText}.`,
        ],
        intendedTrap:
          'Combinar sinal externo à potência par, subtração de cubo negativo, divisão após quadrado e potência ímpar de −1.',
        probableError: `Avaliar o primeiro termo como positivo (+${v.b1 ** v.e1}) e obter ${err1Text}.`,
        mathDifficultyJustification:
          'Exige avaliar quatro termos combinando exponenciação, divisão inteira e sinais negativos.',
        trapDifficultyJustification:
          'Qualquer falha isolada em precedência de sinal ou paridade leva exatamente a um distrator.',
        spec: {
          kind: 'expr_ast',
          expression: expr,
          expectedFormat: 'integer',
          trapKind: 'signed_powers',
          trapParams: { b1: v.b1, e1: v.e1 },
        },
      };
    }

    case 'TPL_RADICAL_SUM_TRAP': {
      const pairs = [
        { a: 6, b: 8, c: 5, d: 4 },   // h1=10, h2=3 -> exact 7; err1=13, err2=11, err3=9
        { a: 5, b: 12, c: 5, d: 3 },  // h1=13, h2=4 -> exact 9; err1=15, err2=13, err3=11
        { a: 8, b: 15, c: 10, d: 6 }, // h1=17, h2=8 -> exact 9; err1=19, err2=15, err3=13
        { a: 9, b: 12, c: 13, d: 12 },// h1=15, h2=5 -> exact 10; err1=20, err2=16, err3=14
        { a: 7, b: 24, c: 10, d: 8 }, // h1=25, h2=6 -> exact 19; err1=29, err2=25, err3=23
        { a: 12, b: 16, c: 13, d: 5 },// h1=20, h2=12 -> exact 8; err1=20 (wait check! 28-8=20, err2=16, err3=12)
      ];
      const v = pick(pairs, rng);
      const h1 = Number(exactIntSqrt(BigInt(v.a * v.a + v.b * v.b))!);
      const h2 = Number(exactIntSqrt(BigInt(v.c * v.c - v.d * v.d))!);
      const exact = new Rational(h1 - h2);
      const errDistBoth = new Rational(v.a + v.b - (v.c - v.d));
      const errDistFirst = new Rational(v.a + v.b - h2);
      const errDistSecond = new Rational(h1 - (v.c - v.d));

      const correctText = exact.toFractionString();
      const errBothText = errDistBoth.toFractionString();

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Cálculo interno aos radicais antes da raiz',
            errorDiagnosis: 'Resposta correta calculando os quadrados e somando/subtraindo dentro de cada radical.',
            whyPlausible: 'Respeita a não distributividade da radiciação sobre adição e subtração.',
            simulatedErrorRoute: `√(${v.a}²+${v.b}²) − √(${v.c}²−${v.d}²) = ${h1} − ${h2}`,
            generatedByErrorRoute: true,
          },
          {
            text: errBothText,
            isCorrect: false,
            errorCode: 'ERR-RAIZ-DISTRIB-AMBOS',
            errorStage: 'Simplificação dos dois radicais',
            errorDiagnosis: `Cancelou a raiz com os quadrados separadamente: (${v.a} + ${v.b}) − (${v.c} − ${v.d}).`,
            whyPlausible: 'Erro clássico de linearizar √(x² ± y²) como x ± y.',
            simulatedErrorRoute: `(${v.a} + ${v.b}) − (${v.c} − ${v.d})`,
            generatedByErrorRoute: true,
          },
          {
            text: errDistFirst.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-RAIZ-DISTRIB-SOMA',
            errorStage: 'Primeiro radical',
            errorDiagnosis: `Calculou √(${v.a}² + ${v.b}²) incorretamente como ${v.a} + ${v.b} = ${v.a + v.b}, acertando apenas o segundo radical.`,
            whyPlausible: 'Aplica a simplificação inválida na soma sob o radical.',
            simulatedErrorRoute: `(${v.a} + ${v.b}) − ${h2}`,
            generatedByErrorRoute: true,
          },
          {
            text: errDistSecond.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-RAIZ-DISTRIB-DIF',
            errorStage: 'Segundo radical',
            errorDiagnosis: `Calculou √(${v.c}² − ${v.d}²) como ${v.c} − ${v.d} = ${v.c - v.d}, acertando apenas o primeiro radical.`,
            whyPlausible: 'Aplica a simplificação inválida na subtração sob o radical.',
            simulatedErrorRoute: `${h1} − (${v.c} − ${v.d})`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Distributividade inválida da raiz quadrada sobre soma e diferença',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: 'Efetuar as potências e operações internas ao radical antes de extrair a raiz.',
          expectedMisconception: 'Cancelar o índice da raiz com cada expoente 2 individualmente: √(a² + b²) = a + b.',
          stageInProblem: 'Avaliação dos radicais de soma e diferença de quadrados.',
          concreteConsequence: `Produz ${errBothText} em vez de ${correctText}.`,
          expectedWrongValue: errBothText,
          plausibilityJustification: 'O cancelamento visual entre √ e ² é um dos erros algébrico-aritméticos mais persistentes.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['a²+b² quadrado perfeito', 'c²−d² quadrado perfeito positivo', '(a+b)−h1 ≠ h2−(c−d)'],
        domainConstraints: ['Radicandos não negativos com raiz inteira exata'],
        mathRepresentation: `√(${v.a}² + ${v.b}²) − √(${v.c}² − ${v.d}²)`,
        statement: `Calcule o valor exato da expressão: √(${v.a}² + ${v.b}²) − √(${v.c}² − ${v.d}²).`,
        hint: 'Resolva todas as potências e somas/subtrações dentro de cada raiz antes de extrair a raiz quadrada.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Primeiro radical: ${v.a}² + ${v.b}² = ${v.a * v.a} + ${v.b * v.b} = ${v.a * v.a + v.b * v.b}, e √${v.a * v.a + v.b * v.b} = ${h1}.`,
          `Segundo radical: ${v.c}² − ${v.d}² = ${v.c * v.c} − ${v.d * v.d} = ${v.c * v.c - v.d * v.d}, e √${v.c * v.c - v.d * v.d} = ${h2}.`,
          `Diferença final: ${h1} − ${h2} = ${correctText}.`,
        ],
        intendedTrap:
          'Induzir o cancelamento indevido da raiz quadrada com os expoentes quadráticos separados por soma ou subtração.',
        probableError: `Simplificar √(${v.a}² + ${v.b}²) como ${v.a + v.b} e √(${v.c}² − ${v.d}²) como ${v.c - v.d}, respondendo ${errBothText}.`,
        mathDifficultyJustification:
          'Exige calcular quatro quadrados, duas operações internas, extração exata de duas raízes e subtração final.',
        trapDifficultyJustification:
          'A falsa linearidade do radical gera três distratores limpos correspondentes a erros totais ou parciais.',
        spec: { kind: 'radical_pythagorean_expr', ...v },
      };
    }

    case 'TPL_SIGNED_TEMP_DELTA': {
      const variants = [
        { startTemp: -12, endTemp: 24, hours: 6 },
        { startTemp: -15, endTemp: 25, hours: 8 },
        { startTemp: -18, endTemp: 27, hours: 9 },
        { startTemp: -14, endTemp: 22, hours: 6 },
        { startTemp: -16, endTemp: 20, hours: 9 },
        { startTemp: -20, endTemp: 28, hours: 8 },
      ];
      const v = pick(variants, rng);
      const delta = new Rational(v.endTemp - v.startTemp); // end - (-|start|)
      const exact = delta.div(new Rational(v.hours));
      const errSubAbs = new Rational(Math.abs(v.endTemp - Math.abs(v.startTemp)), v.hours);
      const errNoDiv = delta;
      const errOnlyPositive = new Rational(v.endTemp, v.hours);

      const fmt = (r: Rational) => `${r.toDecimalPT(2, true)} °C/h`;
      const correctText = fmt(exact);
      const err1Text = fmt(errSubAbs);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Amplitude térmica algébrica dividida pelo tempo',
            errorDiagnosis: 'Resposta correta calculando ΔT = T_final − T_inicial e dividindo pelas horas.',
            whyPlausible: 'Considera corretamente o cruzamento pelo zero na escala térmica.',
            simulatedErrorRoute: `(${v.endTemp} − (${v.startTemp})) ÷ ${v.hours}`,
            generatedByErrorRoute: true,
          },
          {
            text: err1Text,
            isCorrect: false,
            errorCode: 'ERR-INT-DIF-MOD',
            errorStage: 'Cálculo da variação de temperatura',
            errorDiagnosis: `Subtraiu os módulos (${v.endTemp} − ${Math.abs(v.startTemp)}) em vez de calcular ${v.endTemp} − (${v.startTemp}).`,
            whyPlausible: 'Erro frequente ao medir distância entre um inteiro negativo e um positivo.',
            simulatedErrorRoute: `(${v.endTemp} − ${Math.abs(v.startTemp)}) ÷ ${v.hours}`,
            generatedByErrorRoute: true,
          },
          {
            text: fmt(errNoDiv),
            isCorrect: false,
            errorCode: 'ERR-OMITE-TAXA',
            errorStage: 'Cálculo da taxa por hora',
            errorDiagnosis: `Respondeu a variação total de temperatura (${delta.toFractionString()} °C) sem dividir por ${v.hours} horas.`,
            whyPlausible: 'Acerta a diferença com sinal negativo, mas para antes de obter a taxa horária.',
            simulatedErrorRoute: `${v.endTemp} − (${v.startTemp})`,
            generatedByErrorRoute: true,
          },
          {
            text: fmt(errOnlyPositive),
            isCorrect: false,
            errorCode: 'ERR-IGNORA-NEGATIVO',
            errorStage: 'Temperatura inicial',
            errorDiagnosis: `Dividiu apenas a temperatura final (${v.endTemp} °C) por ${v.hours} horas, ignorando o trecho abaixo de 0 °C.`,
            whyPlausible: 'Trata o zero como ponto de partida ao calcular a taxa média.',
            simulatedErrorRoute: `${v.endTemp} ÷ ${v.hours}`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Subtração de módulos em vez de variação algébrica',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Calcular ΔT = ${v.endTemp} − (${v.startTemp}) = ${delta.toFractionString()} °C e dividir por ${v.hours} h.`,
          expectedMisconception: `Subtrair ${v.endTemp} − ${Math.abs(v.startTemp)} ignorando o sinal negativo da temperatura inicial.`,
          stageInProblem: 'Cálculo da variação total através do zero.',
          concreteConsequence: `Leva a ${err1Text} em vez de ${correctText}.`,
          expectedWrongValue: err1Text,
          plausibilityJustification: 'Ambas as operações produzem valores divisíveis pelas horas com unidade correta.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['startTemp < 0', 'endTemp > 0', 'hours > 0', 'endTemp ≠ |startTemp|'],
        domainConstraints: ['Tempo positivo', 'Taxa positiva de aquecimento'],
        mathRepresentation: `taxa = (${v.endTemp} − (${v.startTemp})) ÷ ${v.hours}`,
        statement: `Durante um ensaio, uma câmara térmica teve sua temperatura elevada de maneira uniforme de ${formatSignedInt(v.startTemp)} °C até +${v.endTemp} °C ao longo de ${v.hours} horas. Qual foi a taxa média de aquecimento da câmara, em °C/h?`,
        hint: 'Calcule primeiro quantos graus a temperatura subiu no total até chegar a 0 °C e depois até a temperatura final.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Variação total de temperatura: ΔT = ${v.endTemp} − (${formatSignedInt(v.startTemp)}) = ${v.endTemp} + ${Math.abs(v.startTemp)} = ${delta.toFractionString()} °C.`,
          `Taxa média de aquecimento: ${delta.toFractionString()} °C ÷ ${v.hours} h = ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a subtração direta dos valores absolutos ao calcular a amplitude térmica entre um valor negativo e um positivo.',
        probableError: `Calcular (${v.endTemp} − ${Math.abs(v.startTemp)}) ÷ ${v.hours} = ${err1Text}.`,
        mathDifficultyJustification:
          'Combina subtração de inteiro negativo com divisão para obtenção de taxa média com unidade composta.',
        trapDifficultyJustification:
          'Subtrair os módulos sem atravessar o zero produz uma taxa inteira ou decimal limpa e plausível.',
        spec: { kind: 'signed_temp_delta', ...v },
      };
    }

    case 'TPL_ABS_NESTED': {
      const variants = [
        { a: 4, b: -11, c: -3, d: 5, e: 2, f: 7 },
        { a: 5, b: -14, c: -4, d: 7, e: 3, f: 9 },
        { a: 6, b: -15, c: -2, d: 8, e: 4, f: 11 },
        { a: 3, b: -12, c: -5, d: 6, e: 1, f: 8 },
        { a: 7, b: -16, c: -3, d: 9, e: 5, f: 12 },
      ];
      const v = pick(variants, rng);
      const display = `−|${v.a} − |${formatSignedInt(v.b)}|| + |${formatSignedInt(v.c)} − ${v.d}| − |${v.e} − ${v.f}|`;
      const expr = `-|${v.a} - |${v.b}|| + |${v.c} - ${v.d}| - |${v.e} - ${v.f}|`;

      const inner1 = Math.abs(v.a - Math.abs(v.b)); // |a - |b||
      const term2 = Math.abs(v.c - v.d);
      const term3 = Math.abs(v.e - v.f);
      const exact = evaluateExactExpression(expr); // -inner1 + term2 - term3

      const errDropOuterNeg = new Rational(inner1 + term2 - term3);
      const errDoubleNegInside = new Rational(-(v.a + Math.abs(v.b)) + term2 - term3);
      const errFlipLastMinus = new Rational(-inner1 + term2 + term3);

      const correctText = exact.toFractionString();
      const err1Text = errDropOuterNeg.toFractionString();

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Avaliação de dentro para fora',
            errorDiagnosis: 'Resposta correta avaliando o módulo interno primeiro e mantendo sinais externos.',
            whyPlausible: 'Aplica a definição de valor absoluto sem alterar operações externas.',
            simulatedErrorRoute: expr,
            generatedByErrorRoute: true,
          },
          {
            text: err1Text,
            isCorrect: false,
            errorCode: 'ERR-ABS-SINAL-EXT',
            errorStage: 'Primeiro termo (−|...|)',
            errorDiagnosis: `Eliminou o sinal negativo externo ao primeiro módulo, trocando −${inner1} por +${inner1}.`,
            whyPlausible: 'Crença equivocada de que "módulo torna o termo inteiro positivo".',
            simulatedErrorRoute: `+${inner1} + ${term2} − ${term3}`,
            generatedByErrorRoute: true,
          },
          {
            text: errDoubleNegInside.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-ABS-DUPLA-NEG',
            errorStage: 'Módulo aninhado interno',
            errorDiagnosis: `Aplicou regra de sinal através das barras: ${v.a} − (${formatSignedInt(v.b)}) = ${v.a + Math.abs(v.b)}.`,
            whyPlausible: 'Trata as barras internas de módulo como parênteses comuns.',
            simulatedErrorRoute: `−(${v.a} + ${Math.abs(v.b)}) + ${term2} − ${term3}`,
            generatedByErrorRoute: true,
          },
          {
            text: errFlipLastMinus.toFractionString(),
            isCorrect: false,
            errorCode: 'ERR-ABS-TROCA-SUB',
            errorStage: 'Terceiro termo (−|e − f|)',
            errorDiagnosis: `Transformou −|${v.e} − ${v.f}| em +${term3}, trocando a subtração externa em soma.`,
            whyPlausible: 'Confunde a positividade do resultado do módulo com o sinal da operação que o precede.',
            simulatedErrorRoute: `−${inner1} + ${term2} + ${term3}`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Anulação indevida de sinal externo ou dupla negação através do módulo',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: 'Resolver |b| antes da subtração interna e manter o sinal externo −|...|.',
          expectedMisconception: 'Considerar −|a − |b|| como positivo (+|a − |b||).',
          stageInProblem: 'Eliminação do sinal negativo posicionado fora das barras.',
          concreteConsequence: `Altera o resultado de ${correctText} para ${err1Text}.`,
          expectedWrongValue: err1Text,
          plausibilityJustification: 'Módulo aninhado com subtração externa aciona dois hábitos incorretos simultaneamente.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['b < 0', 'a < |b|', 'c < 0', 'd > 0', 'e < f'],
        domainConstraints: ['Expressão inteira exata'],
        mathRepresentation: expr,
        statement: `Calcule o valor exato da expressão com valor absoluto: ${display}.`,
        hint: 'Resolva primeiro o módulo mais interno e mantenha intactos os sinais de subtração posicionados fora das barras.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Módulo interno: |${formatSignedInt(v.b)}| = ${Math.abs(v.b)}; logo ${v.a} − ${Math.abs(v.b)} = ${formatSignedInt(v.a - Math.abs(v.b))}.`,
          `Primeiro termo: −|${formatSignedInt(v.a - Math.abs(v.b))}| = −${inner1}.`,
          `Segundo termo: |${formatSignedInt(v.c)} − ${v.d}| = |${formatSignedInt(v.c - v.d)}| = ${term2}.`,
          `Terceiro termo: −|${v.e} − ${v.f}| = −|${formatSignedInt(v.e - v.f)}| = −${term3}.`,
          `Resultado: −${inner1} + ${term2} − ${term3} = ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a eliminação do sinal negativo externo ao módulo ou a aplicação de dupla negação através das barras.',
        probableError: `Tratar −|...| como positivo e obter ${err1Text}.`,
        mathDifficultyJustification:
          'Envolve avaliação aninhada de módulos combinada com três termos de inteiros negativos.',
        trapDifficultyJustification:
          'As barras internas dentro de uma subtração testam se o aluno distingue módulo de parênteses.',
        spec: {
          kind: 'expr_ast',
          expression: expr,
          expectedFormat: 'integer',
          trapKind: 'abs_nested',
          trapParams: { inner1, term2, term3 },
        },
      };
    }

    case 'TPL_WEIGHTED_MEAN': {
      const variants = [
        { n1: 12, m1Num: 15, m1Den: 2, n2: 18, m2Num: 9, m2Den: 1 },  // 7.5, 9.0 -> 8.4
        { n1: 10, m1Num: 6, m1Den: 1, n2: 15, m2Num: 9, m2Den: 1 },   // 6.0, 9.0 -> 7.8
        { n1: 8, m1Num: 13, m1Den: 2, n2: 12, m2Num: 8, m2Den: 1 },   // 6.5, 8.0 -> 7.4
        { n1: 16, m1Num: 11, m1Den: 2, n2: 24, m2Num: 8, m2Den: 1 },  // 5.5, 8.0 -> 7.0
        { n1: 14, m1Num: 6, m1Den: 1, n2: 21, m2Num: 17, m2Den: 2 },  // 6.0, 8.5 -> 7.5
      ];
      const v = pick(variants, rng);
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
      const errSimpleText = errSimpleAvg.toDecimalPT(2, true);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Ponderação pelos tamanhos das turmas',
            errorDiagnosis: 'Resposta correta somando as notas totais de cada turma e dividindo pelo total de estudantes.',
            whyPlausible: 'Respeita o peso proporcional de cada grupo.',
            simulatedErrorRoute: `(${v.n1}·${m1.toDecimalPT(1)} + ${v.n2}·${m2.toDecimalPT(1)}) ÷ ${v.n1 + v.n2}`,
            generatedByErrorRoute: true,
          },
          {
            text: errSimpleText,
            isCorrect: false,
            errorCode: 'ERR-MEDIA-SIMPLES',
            errorStage: 'Combinação das duas médias',
            errorDiagnosis: `Calculou a média aritmética simples (${m1.toDecimalPT(1)} + ${m2.toDecimalPT(1)}) ÷ 2, ignorando os pesos.`,
            whyPlausible: 'Assume que a média de duas médias é a média geral.',
            simulatedErrorRoute: `(${m1.toDecimalPT(1)} + ${m2.toDecimalPT(1)}) ÷ 2`,
            generatedByErrorRoute: true,
          },
          {
            text: errSwapped.toDecimalPT(2, true),
            isCorrect: false,
            errorCode: 'ERR-PESOS-INVERTIDOS',
            errorStage: 'Associação peso × nota',
            errorDiagnosis: `Inverteu os pesos das turmas (${v.n2}×${m1.toDecimalPT(1)} + ${v.n1}×${m2.toDecimalPT(1)}).`,
            whyPlausible: 'Aplica média ponderada, mas cruza os tamanhos das turmas.',
            simulatedErrorRoute: `(${v.n2}·${m1.toDecimalPT(1)} + ${v.n1}·${m2.toDecimalPT(1)}) ÷ ${v.n1 + v.n2}`,
            generatedByErrorRoute: true,
          },
          {
            text: errWrongRatio.toDecimalPT(2, true),
            isCorrect: false,
            errorCode: 'ERR-RAZAO-PESOS',
            errorStage: 'Simplificação dos pesos',
            errorDiagnosis: `Aproximou a razão ${v.n1}:${v.n2} como 1:2 em vez de 2:3.`,
            whyPlausible: 'Tenta simplificar os pesos mentalmente sem manter a proporção exata.',
            simulatedErrorRoute: `(${m1.toDecimalPT(1)} + 2·${m2.toDecimalPT(1)}) ÷ 3`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Média simples de médias de grupos desiguais',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: 'Reconstruir a soma total das notas em cada turma e dividir pelo total de estudantes.',
          expectedMisconception: 'Fazer a média simples (m₁ + m₂) ÷ 2.',
          stageInProblem: 'Agregação das médias das duas turmas.',
          concreteConsequence: `Produz ${errSimpleText} em vez de ${correctText}.`,
          expectedWrongValue: errSimpleText,
          plausibilityJustification: 'O valor central entre as duas médias é intuitivamente atraente e próximo do real.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['n1 > 0', 'n2 > 0', 'n1 ≠ n2', 'm1 ≠ m2'],
        domainConstraints: ['Quantidades inteiras positivas', 'Notas exatas'],
        mathRepresentation: `M = (${v.n1}·(${v.m1Num}/${v.m1Den}) + ${v.n2}·(${v.m2Num}/${v.m2Den})) ÷ (${v.n1} + ${v.n2})`,
        statement: `Em uma avaliação técnica, a turma A possui ${v.n1} estudantes e obteve nota média ${m1.toDecimalPT(1)}, enquanto a turma B possui ${v.n2} estudantes e obteve nota média ${m2.toDecimalPT(1)}. Qual é a nota média exata considerando todos os ${v.n1 + v.n2} estudantes reunidos?`,
        hint: 'Calcule primeiro a soma total das notas em cada turma antes de dividir pelo número total de estudantes.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Soma da turma A: ${v.n1} × ${m1.toDecimalPT(1)} = ${n1.mul(m1).toDecimalPT(2, true)}.`,
          `Soma da turma B: ${v.n2} × ${m2.toDecimalPT(1)} = ${n2.mul(m2).toDecimalPT(2, true)}.`,
          `Soma total: ${n1.mul(m1).add(n2.mul(m2)).toDecimalPT(2, true)} para ${v.n1 + v.n2} estudantes.`,
          `Média geral: ${n1.mul(m1).add(n2.mul(m2)).toDecimalPT(2, true)} ÷ ${v.n1 + v.n2} = ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a média aritmética simples entre as duas médias informadas, desconsiderando a diferença de tamanho entre os grupos.',
        probableError: `Calcular (${m1.toDecimalPT(1)} + ${m2.toDecimalPT(1)}) ÷ 2 = ${errSimpleText}.`,
        mathDifficultyJustification:
          'Requer reconstruir somas parciais com decimais e calcular a média ponderada exata.',
        trapDifficultyJustification:
          'A proximidade entre a média simples e a ponderada impede estimativa visual grosseira.',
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

    case 'TPL_MEAN_REMOVAL': {
      const nChoices = [5, 8, 10];
      const mChoices = [16, 18, 20, 22, 24];
      const kChoices = [2, 3, 4];
      const countInitial = pick(nChoices, rng);
      const meanInitial = pick(mChoices, rng);
      const k = pick(kChoices, rng);
      const removedValue = meanInitial + k * (countInitial - 1);

      const initialSum = new Rational(countInitial * meanInitial);
      const remainingSum = initialSum.sub(new Rational(removedValue));
      const exact = remainingSum.div(new Rational(countInitial - 1)); // meanInitial - k

      const errKeepDen = remainingSum.div(new Rational(countInitial));
      const errShiftOverN = new Rational(meanInitial).sub(
        new Rational(removedValue - meanInitial, countInitial)
      );
      const errInvertDir = new Rational(meanInitial + k);

      const correctText = exact.toDecimalPT(2, true);
      const errKeepDenText = errKeepDen.toDecimalPT(2, true);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Divisão da nova soma por n − 1',
            errorDiagnosis: 'Resposta correta atualizando tanto a soma quanto a quantidade de medições para n − 1.',
            whyPlausible: 'Aplica a definição de média aritmética sobre o conjunto reduzido.',
            simulatedErrorRoute: `(${countInitial}·${meanInitial} − ${removedValue}) ÷ (${countInitial} − 1)`,
            generatedByErrorRoute: true,
          },
          {
            text: errKeepDenText,
            isCorrect: false,
            errorCode: 'ERR-MEDIA-DEN-FIXO',
            errorStage: 'Escolha do divisor da nova média',
            errorDiagnosis: `Subtraíu ${removedValue} da soma total, mas dividiu pelo total antigo (${countInitial}) em vez de ${countInitial - 1}.`,
            whyPlausible: 'Esquece de reduzir o denominador após excluir um elemento.',
            simulatedErrorRoute: `(${countInitial}·${meanInitial} − ${removedValue}) ÷ ${countInitial}`,
            generatedByErrorRoute: true,
          },
          {
            text: errShiftOverN.toDecimalPT(2, true),
            isCorrect: false,
            errorCode: 'ERR-DESVIO-POR-N',
            errorStage: 'Distribuição do desvio removido',
            errorDiagnosis: `Distribuiu o excesso (${removedValue} − ${meanInitial}) pelos ${countInitial} itens originais em vez dos ${countInitial - 1} restantes.`,
            whyPlausible: 'Raciocínio intuitivo de desvio médio quase correto, mas com divisor errado.',
            simulatedErrorRoute: `${meanInitial} − (${removedValue} − ${meanInitial}) ÷ ${countInitial}`,
            generatedByErrorRoute: true,
          },
          {
            text: errInvertDir.toDecimalPT(2, true),
            isCorrect: false,
            errorCode: 'ERR-SENTIDO-REMOCAO',
            errorStage: 'Sinal da alteração da média',
            errorDiagnosis: `Somou ${k} à média em vez de subtrair, invertendo o efeito de remover um valor acima da média.`,
            whyPlausible: 'Calcula corretamente a magnitude da variação, mas erra a direção.',
            simulatedErrorRoute: `${meanInitial} + (${removedValue} − ${meanInitial}) ÷ (${countInitial} − 1)`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Manutenção indevida do tamanho original na média',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Recalcular (${countInitial}·${meanInitial} − ${removedValue}) ÷ ${countInitial - 1}.`,
          expectedMisconception: `Dividir a nova soma pelo total antigo (${countInitial}) sem descontar o item removido.`,
          stageInProblem: 'Ajuste simultâneo do numerador e do denominador da média.',
          concreteConsequence: `Produz ${errKeepDenText} em vez de ${correctText}.`,
          expectedWrongValue: errKeepDenText,
          plausibilityJustification: 'A divisão por 5, 8 ou 10 produz decimal exato e aparente consistência.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { countInitial, meanInitial, removedValue },
        parameterConstraints: ['countInitial >= 5', 'removedValue > meanInitial', 'nova média inteira'],
        domainConstraints: ['Conjunto restante com n − 1 >= 4 elementos'],
        mathRepresentation: `M_nova = (${countInitial} × ${meanInitial} − ${removedValue}) ÷ (${countInitial} − 1)`,
        statement: `A média aritmética de ${countInitial} medições experimentais é exatamente ${meanInitial}. Ao descartar uma medição atípica de valor ${removedValue}, qual passa a ser a nova média aritmética exata das ${countInitial - 1} medições restantes?`,
        hint: 'Reconstrua a soma total das medições iniciais antes de remover o valor atípico e ajuste a quantidade de elementos.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Soma inicial das ${countInitial} medições: ${countInitial} × ${meanInitial} = ${initialSum.toFractionString()}.`,
          `Soma após remover ${removedValue}: ${initialSum.toFractionString()} − ${removedValue} = ${remainingSum.toFractionString()}.`,
          `Nova média das ${countInitial - 1} medições: ${remainingSum.toFractionString()} ÷ ${countInitial - 1} = ${correctText}.`,
        ],
        intendedTrap:
          'Induzir a divisão da nova soma pela quantidade original de medições (ou distribuir o desvio por n em vez de n − 1).',
        probableError: `Dividir ${remainingSum.toFractionString()} por ${countInitial} e responder ${errKeepDenText}.`,
        mathDifficultyJustification:
          'Exige reverter a fórmula da média para a soma total, atualizar soma e contagem e recalcular a razão.',
        trapDifficultyJustification:
          'Tanto manter o denominador original quanto dividir o desvio por n geram decimais limpos próximos da resposta.',
        spec: { kind: 'mean_removal', countInitial, meanInitial, removedValue },
      };
    }

    case 'TPL_AVG_SPEED_UNEQUAL': {
      const variants = [
        { d1: 30, s1: 15, d2: 90, s2: 30 },
        { d1: 60, s1: 30, d2: 180, s2: 60 },
        { d1: 40, s1: 20, d2: 120, s2: 40 },
        { d1: 50, s1: 25, d2: 150, s2: 50 },
        { d1: 45, s1: 15, d2: 90, s2: 45 },
      ];
      const v = pick(variants, rng);
      const t1 = new Rational(v.d1, v.s1);
      const t2 = new Rational(v.d2, v.s2);
      const totalD = new Rational(v.d1 + v.d2);
      const totalT = t1.add(t2);
      const exact = totalD.div(totalT);

      const errArith = new Rational(v.s1 + v.s2, 2);
      const errHarmonic = new Rational(2 * v.s1 * v.s2, v.s1 + v.s2);
      const errDistWeighted = new Rational(v.d1 * v.s1 + v.d2 * v.s2, v.d1 + v.d2);

      const fmt = (r: Rational) => `${r.toDecimalPT(2, true)} km/h`;
      const correctText = fmt(exact);
      const errHarmText = fmt(errHarmonic);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Razão distância total / tempo total',
            errorDiagnosis: 'Resposta correta dividindo a distância total pela soma exata dos tempos de cada trecho.',
            whyPlausible: 'Aplica a definição física e aritmética de velocidade média.',
            simulatedErrorRoute: `(${v.d1} + ${v.d2}) ÷ (${v.d1}/${v.s1} + ${v.d2}/${v.s2})`,
            generatedByErrorRoute: true,
          },
          {
            text: fmt(errArith),
            isCorrect: false,
            errorCode: 'ERR-VEL-ARITMETICA',
            errorStage: 'Composição das velocidades',
            errorDiagnosis: 'Calculou a média aritmética simples das velocidades, ignorando durações diferentes.',
            whyPlausible: 'Atalho intuitivo mais comum em questões de velocidade média.',
            simulatedErrorRoute: `(${v.s1} + ${v.s2}) ÷ 2`,
            generatedByErrorRoute: true,
          },
          {
            text: errHarmText,
            isCorrect: false,
            errorCode: 'ERR-VEL-HARMONICA',
            errorStage: 'Escolha da fórmula de velocidade média',
            errorDiagnosis: 'Aplicou mecanicamente a média harmônica de trechos iguais (2·v₁·v₂)/(v₁+v₂) em trechos desiguais.',
            whyPlausible: 'Captura quem decorou a fórmula de distâncias iguais sem verificar as hipóteses.',
            simulatedErrorRoute: `(2 · ${v.s1} · ${v.s2}) ÷ (${v.s1} + ${v.s2})`,
            generatedByErrorRoute: true,
          },
          {
            text: fmt(errDistWeighted),
            isCorrect: false,
            errorCode: 'ERR-VEL-POND-DIST',
            errorStage: 'Escolha dos pesos da média',
            errorDiagnosis: 'Ponderou as velocidades pelas distâncias em vez de ponderá-las pelos tempos.',
            whyPlausible: 'Reconhece que há pesos diferentes, mas usa a grandeza explícita (km) no lugar do tempo (h).',
            simulatedErrorRoute: `(${v.d1}·${v.s1} + ${v.d2}·${v.s2}) ÷ (${v.d1} + ${v.d2})`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Aplicação mecânica de média aritmética ou fórmula harmônica de trechos iguais',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: 'Calcular t₁ = d₁/v₁, t₂ = d₂/v₂ e dividir (d₁ + d₂) por (t₁ + t₂).',
          expectedMisconception: 'Aplicar a fórmula harmônica (2·v₁·v₂)/(v₁+v₂) ignorando que d₁ ≠ d₂.',
          stageInProblem: 'Seleção do método de composição de velocidades.',
          concreteConsequence: `Produz ${errHarmText} (ou média simples ${fmt(errArith)}) em vez de ${correctText}.`,
          expectedWrongValue: errHarmText,
          plausibilityJustification: 'Neutraliza tanto a média simples quanto a fórmula decorada de trechos iguais.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['d1 ≠ d2', 's1 ≠ s2', 't1 ≠ t2', 'd1, d2, s1, s2 > 0'],
        domainConstraints: ['Distâncias e velocidades estritamente positivas'],
        mathRepresentation: `v_m = (${v.d1} + ${v.d2}) ÷ (${v.d1}/${v.s1} + ${v.d2}/${v.s2})`,
        statement: `Um ciclista percorre ${v.d1} km em subida a uma velocidade média de ${v.s1} km/h e, em seguida, percorre mais ${v.d2} km em terreno plano a uma velocidade média de ${v.s2} km/h. Qual é a velocidade média do ciclista no percurso inteiro?`,
        hint: 'Determine separadamente a duração em horas de cada trecho antes de calcular a taxa média global.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Tempo no 1º trecho: ${v.d1} ÷ ${v.s1} = ${t1.toDecimalPT(2, true)} h.`,
          `Tempo no 2º trecho: ${v.d2} ÷ ${v.s2} = ${t2.toDecimalPT(2, true)} h.`,
          `Distância total = ${v.d1 + v.d2} km; tempo total = ${totalT.toDecimalPT(2, true)} h.`,
          `Velocidade média = ${v.d1 + v.d2} ÷ ${totalT.toDecimalPT(2, true)} = ${correctText}.`,
        ],
        intendedTrap:
          'Capturar tanto a média aritmética simples quanto o uso mecânico da fórmula harmônica de trechos iguais ou ponderação por distância.',
        probableError: `Aplicar a média harmônica (${errHarmText}) ou a média simples (${fmt(errArith)}) sem calcular os tempos.`,
        mathDifficultyJustification:
          'Requer calcular tempos parciais por razão inversa e compor a razão distância total por tempo total.',
        trapDifficultyJustification:
          'Inclui distratores para três modelos mentais distintos e frequentes (aritmético, harmônico e ponderado por distância).',
        spec: {
          kind: 'avg_speed_unequal',
          dist1: v.d1,
          speed1: v.s1,
          dist2: v.d2,
          speed2: v.s2,
        },
      };
    }

    case 'TPL_LCM_REMAINDER': {
      const variants = [
        { d1: 12, d2: 18, rem: 5, minBound: 100, maxBound: 140, multSum: 4 },
        { d1: 14, d2: 21, rem: 6, minBound: 110, maxBound: 160, multSum: 4 },
        { d1: 10, d2: 15, rem: 4, minBound: 100, maxBound: 140, multSum: 5 },
        { d1: 16, d2: 24, rem: 7, minBound: 120, maxBound: 175, multSum: 4 },
        { d1: 12, d2: 15, rem: 5, minBound: 160, maxBound: 220, multSum: 7 },
      ];
      const v = pick(variants, rng);
      const m = lcm(v.d1, v.d2);
      let multipleInRange = 0;
      for (let k = 1; k * m < v.maxBound + m; k++) {
        const cand = k * m + v.rem;
        if (cand > v.minBound && cand < v.maxBound) {
          multipleInRange = k * m;
          break;
        }
      }
      const exact = multipleInRange + v.rem;
      const errNoRem = multipleInRange;
      const errSubRem = multipleInRange - v.rem;
      const errSumDivisors = v.multSum * (v.d1 + v.d2) + v.rem;

      const correctText = `${exact} livros`;
      const errNoRemText = `${errNoRem} livros`;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Múltiplo do MMC somado ao resto comum',
            errorDiagnosis: 'Resposta correta somando o resto comum ao único múltiplo do MMC no intervalo.',
            whyPlausible: 'Satisfaz simultaneamente ambos os restos e os limites do intervalo.',
            simulatedErrorRoute: `${multipleInRange} + ${v.rem}`,
            generatedByErrorRoute: true,
          },
          {
            text: errNoRemText,
            isCorrect: false,
            errorCode: 'ERR-MMC-SEM-RESTO',
            errorStage: 'Incorporação do resto comum',
            errorDiagnosis: `Encontrou o múltiplo do MMC(${v.d1}, ${v.d2}) = ${m} no intervalo, mas esqueceu de somar o resto ${v.rem}.`,
            whyPlausible: 'Interrompe o procedimento logo após enquadrar o múltiplo do MMC no intervalo.',
            simulatedErrorRoute: `${multipleInRange}`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errSubRem} livros`,
            isCorrect: false,
            errorCode: 'ERR-MMC-SUB-RESTO',
            errorStage: 'Sinal do resto comum',
            errorDiagnosis: `Subtraiu o resto ${v.rem} do múltiplo do MMC em vez de somá-lo.`,
            whyPlausible: 'Confunde a passagem algébrica N − r = múltiplo com N = múltiplo − r.',
            simulatedErrorRoute: `${multipleInRange} − ${v.rem}`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errSumDivisors} livros`,
            isCorrect: false,
            errorCode: 'ERR-MMC-SOMA-DIV',
            errorStage: 'Determinação do período comum',
            errorDiagnosis: `Usou múltiplos da soma (${v.d1} + ${v.d2} = ${v.d1 + v.d2}) em vez do MMC(${v.d1}, ${v.d2}) = ${m}.`,
            whyPlausible: 'Pertence ao intervalo informado e inclui a soma do resto.',
            simulatedErrorRoute: `${v.multSum}·(${v.d1} + ${v.d2}) + ${v.rem}`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Omissão ou inversão do resto comum e confusão entre soma e MMC',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Encontrar N = ${m}k + ${v.rem} no intervalo (${v.minBound}, ${v.maxBound}).`,
          expectedMisconception: `Responder o múltiplo exato ${multipleInRange} sem somar o resto ${v.rem}.`,
          stageInProblem: 'Tradução da condição "sobram r" para a forma N = múltiplo + r.',
          concreteConsequence: `Produz ${errNoRemText} em vez de ${correctText}.`,
          expectedWrongValue: errNoRemText,
          plausibilityJustification: 'Todos os distratores pertencem ao intervalo restrito, bloqueando eliminação trivial.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['d1, d2 > 0', '0 < rem < min(d1, d2)', 'exatamente 1 solução no intervalo'],
        domainConstraints: ['Contagem inteira positiva no intervalo aberto (minBound, maxBound)'],
        mathRepresentation: `N ≡ ${v.rem} (mod ${v.d1}), N ≡ ${v.rem} (mod ${v.d2}), ${v.minBound} < N < ${v.maxBound}`,
        statement: `Um bibliotecário organiza uma coleção de livros em caixas. Se colocar ${v.d1} livros por caixa, sobram exatamente ${v.rem}; se colocar ${v.d2} livros por caixa, também sobram exatamente ${v.rem}. Sabendo que o acervo tem estritamente mais de ${v.minBound} e menos de ${v.maxBound} livros, quantos livros há na coleção?`,
        hint: 'Se você retirar temporariamente os livros que sobram, a quantidade restante será divisível pelos dois números.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `N − ${v.rem} é múltiplo comum de ${v.d1} e ${v.d2}.`,
          `MMC(${v.d1}, ${v.d2}) = ${m}.`,
          `Único valor de ${m}k + ${v.rem} entre ${v.minBound} e ${v.maxBound}: ${multipleInRange} + ${v.rem} = ${exact} livros.`,
        ],
        intendedTrap:
          'Manter todas as quatro opções dentro do intervalo permitido para punir quem esquece o resto, inverte seu sinal ou soma os divisores.',
        probableError: `Responder ${errNoRemText} ao parar no múltiplo do MMC.`,
        mathDifficultyJustification:
          'Combina cálculo de MMC, modelagem de resto comum e filtragem por intervalo com unicidade.',
        trapDifficultyJustification:
          'Todos os distratores respeitam os limites numéricos do enunciado, exigindo verificação real do resto.',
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

    case 'TPL_GCD_KITS': {
      const variants = [
        { qty1: 84, item1: 'cadernos', qty2: 126, item2: 'canetas' },
        { qty1: 96, item1: 'lápis', qty2: 120, item2: 'borrachas' },
        { qty1: 72, item1: 'pastas', qty2: 108, item2: 'etiquetas' },
        { qty1: 60, item1: 'réguas', qty2: 96, item2: 'compassos' },
        { qty1: 90, item1: 'blocos', qty2: 135, item2: 'marcadores' },
        { qty1: 112, item1: 'fichas', qty2: 140, item2: 'clipes' },
      ];
      const v = pick(variants, rng);
      const g = gcd(v.qty1, v.qty2);
      const l = lcm(v.qty1, v.qty2);
      const perKit1 = v.qty1 / g;
      const perKit2 = v.qty2 / g;
      const exact = perKit1 + perKit2;
      const errNonMax = exact * 2;

      const correctText = `${exact} itens`;
      const errGcdText = `${g} itens`;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Repartição dos estoques pelo MDC',
            errorDiagnosis: 'Resposta correta dividindo cada estoque pelo MDC e somando os itens por kit.',
            whyPlausible: 'Responde exatamente à grandeza pedida (itens dentro de cada kit).',
            simulatedErrorRoute: `${v.qty1}/MDC(${v.qty1},${v.qty2}) + ${v.qty2}/MDC(${v.qty1},${v.qty2})`,
            generatedByErrorRoute: true,
          },
          {
            text: errGcdText,
            isCorrect: false,
            errorCode: 'ERR-MDC-CONTA-GRUPOS',
            errorStage: 'Interpretação do resultado do MDC',
            errorDiagnosis: `Respondeu o próprio MDC(${v.qty1}, ${v.qty2}) = ${g}, que é o número de kits e não o total de itens por kit.`,
            whyPlausible: 'Erro clássico de parar o problema assim que encontra o MDC.',
            simulatedErrorRoute: `MDC(${v.qty1}, ${v.qty2})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errNonMax} itens`,
            isCorrect: false,
            errorCode: 'ERR-DIV-NAO-MAX',
            errorStage: 'Cálculo do divisor comum',
            errorDiagnosis: `Usou divisor comum não máximo (${g / 2} kits em vez de ${g}), dobrando o tamanho de cada kit.`,
            whyPlausible: 'Fatora parcialmente sem extrair o maior divisor comum.',
            simulatedErrorRoute: `${v.qty1}/(${g}/2) + ${v.qty2}/(${g}/2)`,
            generatedByErrorRoute: true,
          },
          {
            text: `${l} itens`,
            isCorrect: false,
            errorCode: 'ERR-TROCA-MDC-MMC',
            errorStage: 'Escolha entre MDC e MMC',
            errorDiagnosis: `Calculou o MMC(${v.qty1}, ${v.qty2}) = ${l} no lugar do MDC.`,
            whyPlausible: 'Confusão clássica entre mínimo múltiplo comum e máximo divisor comum.',
            simulatedErrorRoute: `MMC(${v.qty1}, ${v.qty2})`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Confusão entre número de grupos (MDC) e elementos por grupo',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Calcular MDC = ${g} kits e depois somar ${v.qty1}/${g} + ${v.qty2}/${g} = ${exact} itens.`,
          expectedMisconception: `Marcar diretamente o valor do MDC (${g}) como resposta final.`,
          stageInProblem: 'Leitura da grandeza solicitada na pergunta final.',
          concreteConsequence: `Produz ${errGcdText} em vez de ${correctText}.`,
          expectedWrongValue: errGcdText,
          plausibilityJustification: 'O MDC é um marco intermediário obrigatório que frequentemente é confundido com a resposta.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { qty1: v.qty1, qty2: v.qty2 },
        parameterConstraints: ['qty1, qty2 > 0', 'MDC par para divisor não máximo inteiro', 'MDC ≠ itens/kit'],
        domainConstraints: ['Divisão exata sem sobras'],
        mathRepresentation: `itens/kit = ${v.qty1} ÷ MDC(${v.qty1}, ${v.qty2}) + ${v.qty2} ÷ MDC(${v.qty1}, ${v.qty2})`,
        statement: `Um almoxarifado precisa distribuir ${v.qty1} ${v.item1} e ${v.qty2} ${v.item2} para formar o maior número possível de kits idênticos, utilizando todos os materiais sem sobras. Quantos itens (${v.item1} + ${v.item2}) haverá em cada kit?`,
        hint: 'Determine primeiro o maior número possível de kits idênticos e depois divida cada estoque por essa quantidade.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Maior número de kits idênticos = MDC(${v.qty1}, ${v.qty2}) = ${g} kits.`,
          `${v.item1} por kit: ${v.qty1} ÷ ${g} = ${perKit1}; ${v.item2} por kit: ${v.qty2} ÷ ${g} = ${perKit2}.`,
          `Total de itens por kit: ${perKit1} + ${perKit2} = ${exact} itens.`,
        ],
        intendedTrap:
          'Induzir o encerramento precoce no valor do MDC, confundindo quantidade de kits com quantidade de itens por kit.',
        probableError: `Marcar ${errGcdText} (o número de kits) ou o MMC (${l}).`,
        mathDifficultyJustification:
          'Exige cálculo do MDC seguido de dupla divisão exata e soma dos quocientes.',
        trapDifficultyJustification:
          'A troca de grandeza (kits vs. itens por kit) captura alunos que aplicam MDC mecanicamente.',
        spec: { kind: 'gcd_kits_items_per_kit', qty1: v.qty1, qty2: v.qty2 },
      };
    }

    case 'TPL_MODULAR_NEG': {
      const variants = [
        { divisor: 9, rem: 2, coef: 2, offset: -7, minN: 11 },
        { divisor: 11, rem: 2, coef: 3, offset: -10, minN: 13 },
        { divisor: 8, rem: 1, coef: 3, offset: -6, minN: 9 },
        { divisor: 13, rem: 3, coef: 2, offset: -11, minN: 16 },
        { divisor: 7, rem: 1, coef: 2, offset: -5, minN: 8 },
        { divisor: 12, rem: 2, coef: 2, offset: -9, minN: 14 },
        { divisor: 10, rem: 2, coef: 3, offset: -9, minN: 12 },
      ].filter((x) => {
        const raw = x.coef * x.rem + x.offset;
        const ex = euclideanMod(raw, x.divisor);
        const absErr = Math.abs(raw);
        const signFlip = euclideanMod(x.coef * x.rem - x.offset, x.divisor);
        return raw < 0 && new Set([ex, raw, absErr, signFlip]).size === 4;
      });
      const v = pick(variants, rng);
      const rawSubst = v.coef * v.rem + v.offset; // strictly negative
      const exact = euclideanMod(rawSubst, v.divisor);
      const errNeg = rawSubst;
      const errAbs = Math.abs(rawSubst);
      const errSignFlip = euclideanMod(v.coef * v.rem - v.offset, v.divisor);

      const exprText = `${v.coef}n − ${Math.abs(v.offset)}`;
      const correctText = `${exact}`;
      const errAbsText = `${errAbs}`;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Redução euclidiana módulo d',
            errorDiagnosis: `Resposta correta após somar o divisor ${v.divisor} ao intermediário negativo (${rawSubst} + ${v.divisor} = ${exact}).`,
            whyPlausible: 'Satisfaz 0 ≤ r < divisor na divisão euclidiana.',
            simulatedErrorRoute: `(${v.coef}·${v.rem} + (${v.offset})) mod ${v.divisor}`,
            generatedByErrorRoute: true,
          },
          {
            text: formatSignedInt(errNeg),
            isCorrect: false,
            errorCode: 'ERR-MOD-RESTO-NEG',
            errorStage: 'Condição de não negatividade do resto',
            errorDiagnosis: `Aceitou o resultado negativo ${formatSignedInt(errNeg)} como resto, violando 0 ≤ r < ${v.divisor}.`,
            whyPlausible: 'Substitui n pelo resto diretamente sem reduzir ao intervalo canônico.',
            simulatedErrorRoute: `${v.coef}·${v.rem} − ${Math.abs(v.offset)}`,
            generatedByErrorRoute: true,
          },
          {
            text: errAbsText,
            isCorrect: false,
            errorCode: 'ERR-MOD-ABS',
            errorStage: 'Correção de resto negativo',
            errorDiagnosis: `Tomou o módulo |${formatSignedInt(errNeg)}| = ${errAbs} em vez de somar o divisor ${v.divisor}.`,
            whyPlausible: 'Sabe que o resto não pode ser negativo, mas apenas apaga o sinal.',
            simulatedErrorRoute: `|${v.coef}·${v.rem} − ${Math.abs(v.offset)}|`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errSignFlip}`,
            isCorrect: false,
            errorCode: 'ERR-MOD-SINAL-OFFSET',
            errorStage: 'Substituição na expressão modular',
            errorDiagnosis: `Somou ${Math.abs(v.offset)} em vez de subtrair ao avaliar ${exprText}, obtendo (${v.coef}·${v.rem} + ${Math.abs(v.offset)}) mod ${v.divisor} = ${errSignFlip}.`,
            whyPlausible: 'Inverte o sinal do termo constante para evitar intermediário negativo.',
            simulatedErrorRoute: `(${v.coef}·${v.rem} + ${Math.abs(v.offset)}) mod ${v.divisor}`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Resto negativo ou módulo simples em vez de redução euclidiana',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Reduzir ${formatSignedInt(rawSubst)} módulo ${v.divisor} somando ${v.divisor} para obter ${exact}.`,
          expectedMisconception: `Descartar o sinal negativo e responder |${formatSignedInt(rawSubst)}| = ${errAbs}.`,
          stageInProblem: 'Conversão do valor intermediário negativo para resto euclidiano.',
          concreteConsequence: `Produz ${errAbsText} (ou ${formatSignedInt(errNeg)}) em vez de ${correctText}.`,
          expectedWrongValue: errAbsText,
          plausibilityJustification: 'O valor absoluto cai dentro de [0, divisor − 1], parecendo um resto válido.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['divisor > 1', '0 ≤ rem < divisor', 'coef*rem + offset < 0', 'coef*minN + offset > 0'],
        domainConstraints: ['Dividendo positivo (n ≥ minN)', 'Resto euclidiano 0 ≤ r < divisor'],
        mathRepresentation: `(${v.coef}·${v.rem} − ${Math.abs(v.offset)}) mod ${v.divisor}`,
        statement: `Um número inteiro n ≥ ${v.minN} deixa resto ${v.rem} quando dividido por ${v.divisor}. Qual é o resto da divisão de ${exprText} por ${v.divisor}?`,
        hint: 'Escreva n como múltiplo do divisor mais o resto e lembre-se de que o resto da divisão euclidiana satisfaz 0 ≤ r < divisor.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Escrevemos n = ${v.divisor}k + ${v.rem}, com k inteiro positivo (pois n ≥ ${v.minN}).`,
          `${exprText} = ${v.coef}(${v.divisor}k + ${v.rem}) − ${Math.abs(v.offset)} = ${v.divisor}(${v.coef}k) + (${formatSignedInt(rawSubst)}).`,
          `Reagrupando um múltiplo de ${v.divisor}: ${v.divisor}(${v.coef}k − 1) + (${v.divisor} − ${Math.abs(rawSubst)}) = ${v.divisor}(${v.coef}k − 1) + ${exact}.`,
          `Teste com n = ${v.minN}: ${v.coef * v.minN + v.offset} = ${Math.floor((v.coef * v.minN + v.offset) / v.divisor)}×${v.divisor} + ${exact}. Logo, o resto é ${exact}.`,
        ],
        intendedTrap:
          'Gerar resto intermediário negativo para capturar quem responde valor negativo ou apenas remove o sinal (valor absoluto).',
        probableError: `Calcular ${formatSignedInt(rawSubst)} e responder ${errAbsText} ou ${formatSignedInt(errNeg)}.`,
        mathDifficultyJustification:
          'Requer representação algébrica n = d·k + r e ajuste de quociente para garantir resto no intervalo canônico.',
        trapDifficultyJustification:
          'Tomar o módulo de um resto negativo gera um inteiro dentro de [0, d − 1], tornando o erro sutil.',
        spec: { kind: 'modular_linear', ...v },
      };
    }

    case 'TPL_DIVISIBILITY_DIGIT': {
      const variants = [
        { baseNumber: 145, div1: 6, div2: 8 },  // lcm=24, r=1 -> exact 23; err1=1, err2=47, err3=7
        { baseNumber: 205, div1: 6, div2: 9 },  // lcm=18, r=7 -> exact 11; err1=7, err2=11? check: 205 mod 54 = 43 -> 54-43=11 COLLISION!
        { baseNumber: 193, div1: 8, div2: 12 }, // lcm=24, r=1 -> exact 23; P=96, 193 mod 96=1 -> 95; max=12, 193 mod 12=1 -> 11
        { baseNumber: 215, div1: 6, div2: 10 }, // lcm=30, r=5 -> exact 25; P=60, 215 mod 60=35 -> 25 COLLISION!
        { baseNumber: 185, div1: 6, div2: 10 }, // lcm=30, r=5 -> exact 25; P=60, 185 mod 60=5 -> 55; max=10, 185 mod 10=5 -> 5 (collision err1=5!)
        { baseNumber: 157, div1: 6, div2: 8 },  // lcm=24, r=13 -> exact 11; P=48, 157 mod 48=13 -> 35; max=8, 157 mod 8=5 -> 3
        { baseNumber: 221, div1: 9, div2: 12 }, // lcm=36, r=5 -> exact 31; P=108, 221 mod 108=5 -> 103; max=12, 221 mod 12=5 -> 7
        { baseNumber: 259, div1: 8, div2: 12 }, // lcm=24, r=19 -> exact 5; P=96, 259 mod 96=67 -> 29; max=12, 259 mod 12=7 -> 5 COLLISION!
        { baseNumber: 295, div1: 9, div2: 12 }, // lcm=36, r=7 -> exact 29; P=108, 295 mod 108=79 -> 29 COLLISION!
        { baseNumber: 331, div1: 9, div2: 12 }, // lcm=36, r=7 -> exact 29; P=108, 331 mod 108=7 -> 101; max=12, 331 mod 12=7 -> 5
        { baseNumber: 253, div1: 6, div2: 9 },  // lcm=18, r=1 -> exact 17; P=54, 253 mod 54=37 -> 17 COLLISION!
        { baseNumber: 217, div1: 6, div2: 9 },  // lcm=18, r=1 -> exact 17; P=54, 217 mod 54=1 -> 53; max=9, 217 mod 9=1 -> 8
      ];
      // Filter strictly verified distinct tuples programmatically!
      const verified = variants.filter((x) => {
        const m = lcm(x.div1, x.div2);
        const r = euclideanMod(x.baseNumber, m);
        const exact = m - r;
        const p = x.div1 * x.div2;
        const errP = p - euclideanMod(x.baseNumber, p);
        const maxD = Math.max(x.div1, x.div2);
        const errMaxD = maxD - euclideanMod(x.baseNumber, maxD);
        return r > 0 && new Set([exact, r, errP, errMaxD]).size === 4;
      });

      const v = pick(verified, rng);
      const m = lcm(v.div1, v.div2);
      const r = euclideanMod(v.baseNumber, m);
      const exact = m - r;
      const p = v.div1 * v.div2;
      const errP = p - euclideanMod(v.baseNumber, p);
      const maxD = Math.max(v.div1, v.div2);
      const errMaxD = maxD - euclideanMod(v.baseNumber, maxD);

      const correctText = `${exact}`;
      const errRemText = `${r}`;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Complemento até o próximo múltiplo do MMC',
            errorDiagnosis: `Resposta correta calculando MMC(${v.div1}, ${v.div2}) − resto = ${m} − ${r} = ${exact}.`,
            whyPlausible: 'Garante divisibilidade simultânea com o menor acréscimo positivo.',
            simulatedErrorRoute: `MMC(${v.div1},${v.div2}) − (${v.baseNumber} mod MMC(${v.div1},${v.div2}))`,
            generatedByErrorRoute: true,
          },
          {
            text: errRemText,
            isCorrect: false,
            errorCode: 'ERR-DIV-RESTO-DIRETO',
            errorStage: 'Interpretação de soma vs. subtração',
            errorDiagnosis: `Respondeu o resto ${r} (que deveria ser subtraído) em vez do complemento ${exact} que deve ser somado.`,
            whyPlausible: 'Confunde "quanto falta para o próximo múltiplo" com "quanto sobra do múltiplo anterior".',
            simulatedErrorRoute: `${v.baseNumber} mod MMC(${v.div1},${v.div2})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errP}`,
            isCorrect: false,
            errorCode: 'ERR-DIV-PRODUTO',
            errorStage: 'Cálculo do múltiplo comum',
            errorDiagnosis: `Usou o produto ${v.div1}×${v.div2} = ${p} no lugar do MMC(${v.div1}, ${v.div2}) = ${m}.`,
            whyPlausible: 'Produz um número divisível por ambos, mas falha na exigência de menor acréscimo.',
            simulatedErrorRoute: `${p} − (${v.baseNumber} mod ${p})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errMaxD}`,
            isCorrect: false,
            errorCode: 'ERR-DIV-APENAS-MAIOR',
            errorStage: 'Verificação simultânea dos divisores',
            errorDiagnosis: `Calculou apenas o acréscimo necessário para divisibilidade por ${maxD}, ignorando ${Math.min(v.div1, v.div2)}.`,
            whyPlausible: 'Acerta um dos critérios de divisibilidade e esquece a condição conjunta.',
            simulatedErrorRoute: `${maxD} − (${v.baseNumber} mod ${maxD})`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Responder o resto em vez do complemento até o próximo múltiplo do MMC',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Dividir ${v.baseNumber} por MMC(${v.div1}, ${v.div2}) = ${m} e calcular ${m} − resto = ${exact}.`,
          expectedMisconception: `Responder o próprio resto (${r}) em vez do quanto falta para completar ${m}.`,
          stageInProblem: 'Passagem do resto da divisão para o menor acréscimo positivo.',
          concreteConsequence: `Produz ${errRemText} (que não torna a soma divisível) em vez de ${correctText}.`,
          expectedWrongValue: errRemText,
          plausibilityJustification: 'O resto é obtido diretamente na divisão e frequentemente confundido com o ajuste a somar.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['baseNumber > lcm', 'baseNumber mod lcm > 0', 'gcd(div1, div2) > 1'],
        domainConstraints: ['Menor inteiro positivo a somar'],
        mathRepresentation: `x = MMC(${v.div1}, ${v.div2}) − (${v.baseNumber} mod MMC(${v.div1}, ${v.div2}))`,
        statement: `Qual é o menor número inteiro positivo que deve ser somado a ${v.baseNumber} para que o resultado seja divisível simultaneamente por ${v.div1} e por ${v.div2}?`,
        hint: 'Um número divisível simultaneamente por dois inteiros é múltiplo do MMC deles; depois verifique quanto falta até o próximo múltiplo.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Para ser divisível por ${v.div1} e por ${v.div2}, o número deve ser múltiplo de MMC(${v.div1}, ${v.div2}) = ${m}.`,
          `Dividindo ${v.baseNumber} por ${m}: ${v.baseNumber} = ${Math.floor(v.baseNumber / m)}×${m} + ${r} (resto ${r}).`,
          `Para atingir o próximo múltiplo de ${m}, falta somar ${m} − ${r} = ${exact}.`,
        ],
        intendedTrap:
          'Induzir a resposta igual ao resto da divisão (valor a subtrair) ou ao complemento do produto d₁·d₂ em vez do MMC.',
        probableError: `Responder o resto ${errRemText} ou usar o produto ${p} obtendo ${errP}.`,
        mathDifficultyJustification:
          'Combina cálculo do MMC, divisão euclidiana e cálculo do complemento modular.',
        trapDifficultyJustification:
          'Captura três erros conceituais distintos: resto vs. complemento, produto vs. MMC e critério parcial.',
        spec: { kind: 'divisibility_min_addition', ...v },
      };
    }

    case 'TPL_RATIO_SHIFT': {
      const variants = [
        { totalInitial: 60, r1A: 2, r1B: 3, r2A: 1, r2B: 2 },  // 24,36 -> 48 -> +12
        { totalInitial: 50, r1A: 2, r1B: 3, r2A: 1, r2B: 3 },  // 20,30 -> 60 -> +30
        { totalInitial: 70, r1A: 3, r1B: 4, r2A: 1, r2B: 2 },  // 30,40 -> 60 -> +20
        { totalInitial: 45, r1A: 4, r1B: 5, r2A: 1, r2B: 2 },  // 20,25 -> 40 -> +15
        { totalInitial: 80, r1A: 3, r1B: 5, r2A: 1, r2B: 3 },  // 30,50 -> 90 -> +40
        { totalInitial: 90, r1A: 2, r1B: 3, r2A: 1, r2B: 2 },  // 36,54 -> 72 -> +18
      ];
      const v = pick(variants, rng);
      const alc = (v.totalInitial * v.r1A) / (v.r1A + v.r1B);
      const wat = (v.totalInitial * v.r1B) / (v.r1A + v.r1B);
      const targetWat = (alc * v.r2B) / v.r2A;
      const exact = targetWat - wat;
      const errFixedTotal = Math.abs(
        Math.round((v.totalInitial * v.r2B) / (v.r2A + v.r2B) - wat)
      );

      const correctText = `${exact} litros`;
      const errFinalVolText = `${targetWat} litros`;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Diferença sobre o componente variável',
            errorDiagnosis: 'Resposta correta mantendo o volume de álcool constante e subtraindo a água inicial.',
            whyPlausible: 'Identifica a grandeza invariante e calcula somente o acréscimo.',
            simulatedErrorRoute: `(${alc} · ${v.r2B}/${v.r2A}) − ${wat}`,
            generatedByErrorRoute: true,
          },
          {
            text: errFinalVolText,
            isCorrect: false,
            errorCode: 'ERR-RAZAO-VOL-FINAL',
            errorStage: 'Interpretação do pedido final',
            errorDiagnosis: `Respondeu o volume final total de água (${targetWat} L) em vez do acréscimo.`,
            whyPlausible: 'Esquece de subtrair os litros de água já existentes na mistura.',
            simulatedErrorRoute: `${alc} · (${v.r2B}/${v.r2A})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${alc} litros`,
            isCorrect: false,
            errorCode: 'ERR-RAZAO-COMP-FIXO',
            errorStage: 'Identificação do componente alterado',
            errorDiagnosis: `Confundiu o volume invariante de álcool (${alc} L) com o volume de água a acrescentar.`,
            whyPlausible: 'Calcula corretamente a parte fixa e a reporta como resposta.',
            simulatedErrorRoute: `${v.totalInitial} · ${v.r1A}/(${v.r1A}+${v.r1B})`,
            generatedByErrorRoute: true,
          },
          {
            text: `${errFixedTotal} litros`,
            isCorrect: false,
            errorCode: 'ERR-RAZAO-TOTAL-FIXO',
            errorStage: 'Conservação do volume total',
            errorDiagnosis: `Calculou a nova quantidade de água assumindo volume total fixo de ${v.totalInitial} L.`,
            whyPlausible: 'Ignora que adicionar água aumenta o volume total da solução.',
            simulatedErrorRoute: `${v.totalInitial}·(${v.r2B}/(${v.r2A}+${v.r2B})) − ${wat}`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Confusão entre volume final e acréscimo ou invariância falsa do total',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Manter álcool = ${alc} L, achar água final = ${targetWat} L e subtrair ${wat} L.`,
          expectedMisconception: `Responder o volume final de água (${targetWat} L) sem subtrair o volume inicial.`,
          stageInProblem: 'Subtração da quantidade inicial após resolver a nova proporção.',
          concreteConsequence: `Produz ${errFinalVolText} em vez de ${correctText}.`,
          expectedWrongValue: errFinalVolText,
          plausibilityJustification: 'O volume final de água é o resultado direto da regra de três.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['r1A/r1B > r2A/r2B', 'alc, wat, targetWat inteiros', 'targetWat > wat'],
        domainConstraints: ['Volumes positivos em litros'],
        mathRepresentation: `Δ_água = (${v.totalInitial}·${v.r1A}/(${v.r1A}+${v.r1B}))·(${v.r2B}/${v.r2A}) − (${v.totalInitial}·${v.r1B}/(${v.r1A}+${v.r1B}))`,
        statement: `Em um reservatório com ${v.totalInitial} litros de mistura, a razão entre os volumes de álcool e água é de ${v.r1A} para ${v.r1B}. Quantos litros de água pura devem ser adicionados à mistura para que a nova razão entre álcool e água passe a ser de ${v.r2A} para ${v.r2B}?`,
        hint: 'Identifique qual dos dois componentes permanece com o mesmo volume durante o processo.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Dividindo ${v.totalInitial} L em ${v.r1A} + ${v.r1B} = ${v.r1A + v.r1B} partes: álcool = ${alc} L e água = ${wat} L.`,
          `O álcool permanece em ${alc} L. Para a razão ${v.r2A}:${v.r2B}, a água final deve ser ${targetWat} L.`,
          `Água adicionada: ${targetWat} − ${wat} = ${exact} litros.`,
        ],
        intendedTrap:
          'Induzir a resposta igual ao volume final de água ou supor que o volume total continua fixo.',
        probableError: `Responder ${errFinalVolText} sem descontar os ${wat} litros já presentes.`,
        mathDifficultyJustification:
          'Exige decomposição proporcional, identificação de invariante e cálculo de acréscimo.',
        trapDifficultyJustification:
          'O volume final de água e a hipótese de total constante produzem distratores inteiros imediatos.',
        spec: { kind: 'ratio_shift_add_second', ...v },
      };
    }

    case 'TPL_INVERSE_PROP_WORK': {
      const variants = [
        { initialWorkers: 4, plannedDays: 15, daysWorkedBeforeChange: 3, workersAdded: 2 }, // 3 + 8 = 11; err1=8, err2=10, err3=21
        { initialWorkers: 4, plannedDays: 18, daysWorkedBeforeChange: 6, workersAdded: 2 }, // 6 + 8 = 14; err1=8, err2=12, err3=24
        { initialWorkers: 6, plannedDays: 15, daysWorkedBeforeChange: 3, workersAdded: 3 }, // 3 + 8 = 11; err1=8, err2=10, err3=21
        { initialWorkers: 8, plannedDays: 21, daysWorkedBeforeChange: 3, workersAdded: 4 }, // 3 + 12 = 15; err1=12, err2=14, err3=30
        { initialWorkers: 4, plannedDays: 14, daysWorkedBeforeChange: 4, workersAdded: 4 }, // 4 + 5 = 9; err1=5, err2=7, err3=24
        { initialWorkers: 6, plannedDays: 18, daysWorkedBeforeChange: 6, workersAdded: 3 }, // 6 + 8 = 14; err1=8, err2=12, err3=24
      ];
      const v = pick(variants, rng);
      const remWork = new Rational(v.initialWorkers * (v.plannedDays - v.daysWorkedBeforeChange));
      const newTeam = new Rational(v.initialWorkers + v.workersAdded);
      const remDays = remWork.div(newTeam);
      const exactTotal = new Rational(v.daysWorkedBeforeChange).add(remDays);

      const errOnlyRem = remDays;
      const errIgnoreElapsed = new Rational(v.initialWorkers * v.plannedDays).div(newTeam);
      const errDirectProp = new Rational(v.daysWorkedBeforeChange).add(
        new Rational(v.plannedDays - v.daysWorkedBeforeChange)
          .mul(newTeam)
          .div(new Rational(v.initialWorkers))
      );

      const fmt = (r: Rational) => `${r.toDecimalPT(2, true)} dias`;
      const correctText = fmt(exactTotal);
      const errOnlyRemText = fmt(errOnlyRem);

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Tempo decorrido + tempo restante ajustado',
            errorDiagnosis: 'Resposta correta somando os dias já trabalhados aos dias restantes com a nova equipe.',
            whyPlausible: 'Conserva o trabalho restante e respeita proporcionalidade inversa.',
            simulatedErrorRoute: `${v.daysWorkedBeforeChange} + (${v.initialWorkers}·(${v.plannedDays}−${v.daysWorkedBeforeChange})) ÷ (${v.initialWorkers}+${v.workersAdded})`,
            generatedByErrorRoute: true,
          },
          {
            text: errOnlyRemText,
            isCorrect: false,
            errorCode: 'ERR-PROP-SO-RESTANTE',
            errorStage: 'Leitura do período solicitado (total vs. restante)',
            errorDiagnosis: `Respondeu apenas os ${errOnlyRemText} restantes após o reforço, esquecendo de somar os ${v.daysWorkedBeforeChange} dias iniciais.`,
            whyPlausible: 'Resolve corretamente a regra de três inversa do saldo, mas esquece os dias decorridos.',
            simulatedErrorRoute: `(${v.initialWorkers}·(${v.plannedDays}−${v.daysWorkedBeforeChange})) ÷ (${v.initialWorkers}+${v.workersAdded})`,
            generatedByErrorRoute: true,
          },
          {
            text: fmt(errIgnoreElapsed),
            isCorrect: false,
            errorCode: 'ERR-PROP-IGNORA-INICIO',
            errorStage: 'Trabalho já concluído',
            errorDiagnosis: `Aplicou a regra de três inversa sobre o prazo inteiro (${v.plannedDays} dias) como se as ${v.workersAdded} máquinas extras estivessem presentes desde o 1º dia.`,
            whyPlausible: 'Ignora a mudança no meio do processo e recalcula o projeto do zero.',
            simulatedErrorRoute: `(${v.initialWorkers}·${v.plannedDays}) ÷ (${v.initialWorkers}+${v.workersAdded})`,
            generatedByErrorRoute: true,
          },
          {
            text: fmt(errDirectProp),
            isCorrect: false,
            errorCode: 'ERR-PROP-DIRETA',
            errorStage: 'Tipo de proporcionalidade',
            errorDiagnosis: 'Usou proporcionalidade direta (mais máquinas → mais dias) ao calcular o prazo restante.',
            whyPlausible: 'Erro clássico de multiplicar em cruz sem inverter grandezas inversamente proporcionais.',
            simulatedErrorRoute: `${v.daysWorkedBeforeChange} + (${v.plannedDays}−${v.daysWorkedBeforeChange})·(${v.initialWorkers}+${v.workersAdded}) ÷ ${v.initialWorkers}`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Omissão dos dias iniciais, recálculo do zero ou proporcionalidade direta',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Calcular dias restantes = ${remDays.toFractionString()} e somar os ${v.daysWorkedBeforeChange} dias iniciais.`,
          expectedMisconception: `Responder apenas os dias restantes (${errOnlyRemText}) ou recalcular o prazo inteiro do zero (${fmt(errIgnoreElapsed)}).`,
          stageInProblem: 'Composição do prazo total após mudança de equipe em andamento.',
          concreteConsequence: `Leva a ${errOnlyRemText} (ou ${fmt(errIgnoreElapsed)}) em vez de ${correctText}.`,
          expectedWrongValue: errOnlyRemText,
          plausibilityJustification: 'Os dias restantes são o número obtido diretamente pela regra de três inversa.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: { ...v },
        parameterConstraints: ['0 < daysWorkedBeforeChange < plannedDays', 'initialWorkers, workersAdded > 0'],
        domainConstraints: ['Produtividade constante por máquina', 'Prazo positivo'],
        mathRepresentation: `T_total = ${v.daysWorkedBeforeChange} + (${v.initialWorkers}·(${v.plannedDays} − ${v.daysWorkedBeforeChange})) ÷ (${v.initialWorkers} + ${v.workersAdded})`,
        statement: `Em uma gráfica, ${v.initialWorkers} impressoras idênticas trabalhando no mesmo ritmo foram programadas para concluir um pedido em ${v.plannedDays} dias. Após trabalharem juntas por ${v.daysWorkedBeforeChange} dias, entraram em operação mais ${v.workersAdded} impressoras idênticas às anteriores. Quantos dias, no total (contando desde o início do pedido), foram necessários para concluir todo o serviço?`,
        hint: 'Calcule primeiro quantos dias de trabalho restavam para a equipe original antes da entrada das novas impressoras.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Após ${v.daysWorkedBeforeChange} dias, restavam ${v.plannedDays} − ${v.daysWorkedBeforeChange} = ${v.plannedDays - v.daysWorkedBeforeChange} dias para ${v.initialWorkers} impressoras (${remWork.toFractionString()} impressoras-dia).`,
          `Com ${v.initialWorkers} + ${v.workersAdded} = ${newTeam.toFractionString()} impressoras, o restante leva ${remWork.toFractionString()} ÷ ${newTeam.toFractionString()} = ${remDays.toFractionString()} dias.`,
          `Tempo total desde o início: ${v.daysWorkedBeforeChange} + ${remDays.toFractionString()} = ${correctText}.`,
        ],
        intendedTrap:
          'Testar proporcionalidade inversa em duas fases, capturando quem responde só o trecho restante, ignora o trecho inicial ou aplica regra direta.',
        probableError: `Responder ${errOnlyRemText} (apenas o restante) ou ${fmt(errIgnoreElapsed)} (como se o reforço atuasse desde o dia 1).`,
        mathDifficultyJustification:
          'Combina subtração de prazo decorrido, conservação de trabalho (proporcionalidade inversa) e soma do tempo total.',
        trapDifficultyJustification:
          'Três armadilhas independentes e naturais produzem valores inteiros plausíveis.',
        spec: { kind: 'inverse_prop_work', ...v },
      };
    }

    case 'TPL_DECIMAL_ROUNDING': {
      const variants = [
        { baseQty: 3, basePrice: 20, targetQty: 7 },
        { baseQty: 3, basePrice: 10, targetQty: 8 },
        { baseQty: 6, basePrice: 25, targetQty: 7 },
        { baseQty: 3, basePrice: 40, targetQty: 5 },
        { baseQty: 3, basePrice: 25, targetQty: 8 },
        { baseQty: 6, basePrice: 35, targetQty: 7 },
      ].map((x) => {
        const unitExact = new Rational(x.basePrice, x.baseQty);
        const unitRounded = Rational.fromDecimalString(unitExact.toDecimalPT(2, false));
        const exact = unitExact.mul(new Rational(x.targetQty));
        const exactRounded = Rational.fromDecimalString(exact.toDecimalPT(2, false));
        const primaryErr = unitRounded.mul(new Rational(x.targetQty));
        const primaryUnit = primaryErr.equals(exactRounded)
          ? unitRounded.add(new Rational(1, 100))
          : unitRounded;
        const altUnit = primaryUnit.gt(unitExact)
          ? primaryUnit.sub(new Rational(1, 100))
          : primaryUnit.add(new Rational(1, 100));
        const truncFinalCents = (exact.num * 100n) / exact.den;
        const truncFinal = new Rational(truncFinalCents, 100n);
        return {
          ...x,
          exact,
          exactStr: exact.toBRL(),
          primaryUnitStr: primaryUnit.toDecimalPT(2, false),
          primaryErrStr: primaryUnit.mul(new Rational(x.targetQty)).toBRL(),
          altUnitStr: altUnit.toDecimalPT(2, false),
          altErrStr: altUnit.mul(new Rational(x.targetQty)).toBRL(),
          truncFinalStr: truncFinal.toBRL(),
        };
      }).filter((x) => new Set([x.exactStr, x.primaryErrStr, x.altErrStr, x.truncFinalStr]).size === 4);

      const v = pick(variants, rng);
      const exactRational = v.exact;
      const correctText = v.exactStr;
      const errPrematurePrimary = v.primaryErrStr;
      const errPrematureAlt = v.altErrStr;
      const errTruncFinal = v.truncFinalStr;

      const options = shuffleOptions(
        [
          {
            text: correctText,
            isCorrect: true,
            errorCode: 'CORRETA',
            errorStage: 'Arredondamento exclusivo na etapa final',
            errorDiagnosis: 'Resposta correta mantendo a fração exata até o arredondamento final para 2 casas decimais.',
            whyPlausible: 'Evita propagação de erro por arredondamento intermediário.',
            simulatedErrorRoute: `arredondar(${v.targetQty} × (${v.basePrice}/${v.baseQty}), 2)`,
            generatedByErrorRoute: true,
          },
          {
            text: errPrematurePrimary,
            isCorrect: false,
            errorCode: 'ERR-DEC-ARRED-PREM',
            errorStage: 'Cálculo do preço unitário',
            errorDiagnosis: `Arredondou o preço unitário prematuramente para R$ ${v.primaryUnitStr} e multiplicou por ${v.targetQty}.`,
            whyPlausible: 'Hábito cotidiano de arredondar valores em reais a cada divisão intermediária.',
            simulatedErrorRoute: `${v.targetQty} × ${v.primaryUnitStr}`,
            generatedByErrorRoute: true,
          },
          {
            text: errPrematureAlt,
            isCorrect: false,
            errorCode: 'ERR-DEC-TRUNC-UNIT',
            errorStage: 'Cálculo do preço unitário',
            errorDiagnosis: `Ajustou o preço unitário para R$ ${v.altUnitStr} antes de multiplicar por ${v.targetQty}.`,
            whyPlausible: 'Trunca ou arredonda no sentido oposto logo na primeira divisão.',
            simulatedErrorRoute: `${v.targetQty} × ${v.altUnitStr}`,
            generatedByErrorRoute: true,
          },
          {
            text: errTruncFinal,
            isCorrect: false,
            errorCode: 'ERR-DEC-TRUNC-FINAL',
            errorStage: 'Arredondamento final',
            errorDiagnosis: 'Truncou a dízima final em vez de aplicar a regra de arredondamento declarada.',
            whyPlausible: 'Calcula a fração exata, mas ignora a regra de dígito ≥ 5.',
            simulatedErrorRoute: `truncar(${v.targetQty} × ${v.basePrice}/${v.baseQty}, 2)`,
            generatedByErrorRoute: true,
          },
        ],
        rng
      );

      return {
        ...baseMeta,
        trapType: 'Erro acumulado por arredondamento intermediário prematuro',
        trapSpec: {
          trapId: desc.trapId,
          category: desc.trapCategory,
          conceptInvolved: desc.conceptName,
          correctInterpretation: `Manter ${v.basePrice}/${v.baseQty} exato e arredondar ${v.basePrice * v.targetQty}/${v.baseQty} somente ao final.`,
          expectedMisconception: `Arredondar o preço unitário para R$ ${v.primaryUnitStr} e multiplicar por ${v.targetQty}.`,
          stageInProblem: 'Decisão sobre quando aplicar o arredondamento decimal.',
          concreteConsequence: `Propaga desvio de centavos levando a ${errPrematurePrimary} em vez de ${correctText}.`,
          expectedWrongValue: errPrematurePrimary,
          plausibilityJustification: 'A diferença de poucos centavos exige rigor na ordem das operações.',
          requestedTrapDifficulty: reqTrap,
        },
        parameters: {
          baseQty: v.baseQty,
          basePrice: v.basePrice,
          targetQty: v.targetQty,
          decimalPlaces: 2,
          roundingDeclared: true,
        },
        parameterConstraints: ['baseQty > 0', 'targetQty > 0', 'fração não exata em base 10', 'precisão declarada'],
        domainConstraints: ['Proporcionalidade exata', 'Arredondamento half-up para 2 casas decimais'],
        mathRepresentation: `arredondar_2(${v.targetQty} × (${v.basePrice} / ${v.baseQty}))`,
        statement: `Um rolo com ${v.baseQty} metros de cabo técnico custa exatamente R$ ${v.basePrice},00. Mantendo-se a proporcionalidade exata sem arredondamentos intermediários, quanto custarão ${v.targetQty} metros desse cabo? Arredonde apenas o resultado final para duas casas decimais (regra padrão: dígito igual ou superior a 5 arredonda para cima).`,
        hint: 'Mantenha o preço por metro em forma de fração até efetuar a multiplicação final.',
        options,
        correctAnswer: correctText,
        stepByStep: [
          `Preço exato por metro: R$ ${v.basePrice},00 ÷ ${v.baseQty} = ${v.basePrice}/${v.baseQty} reais.`,
          `Custo exato de ${v.targetQty} metros: ${v.targetQty} × (${v.basePrice}/${v.baseQty}) = ${exactRational.toFractionString()} ≈ ${exactRational.toDecimalPT(4, false)} reais.`,
          `Arredondando para 2 casas decimais pela regra padrão: ${correctText}.`,
        ],
        intendedTrap:
          'Induzir o arredondamento prematuro do preço unitário em moeda antes de multiplicar pela quantidade final.',
        probableError: `Arredondar para R$ ${v.primaryUnitStr} por metro e responder ${errPrematurePrimary}.`,
        mathDifficultyJustification:
          'Requer preservar fração de dízima periódica e aplicar arredondamento exato apenas ao final.',
        trapDifficultyJustification:
          'Diferenças de centavos geradas por arredondamento precoce e truncamento tornam as alternativas muito próximas.',
        spec: {
          kind: 'decimal_unit_rounding',
          baseQty: v.baseQty,
          basePriceNum: v.basePrice,
          basePriceDen: 1,
          targetQty: v.targetQty,
          decimalPlaces: 2,
          roundingDeclared: true,
        },
      };
    }
  }
}

export const ALL_ARITHMETIC_TEMPLATES: TemplateId[] = ARITHMETIC_TEMPLATE_CATALOG.map(
  (t) => t.templateId
);

/**
 * Intentionally corrupts a question in fault-injection stress tests so the validator
 * can be verified against real defective outputs (math error, equivalent distractor, unproven trap).
 */
export function injectDefectiveFault(question: MathQuestion, faultType: 0 | 1 | 2): MathQuestion {
  const clone: MathQuestion = {
    ...question,
    options: question.options.map((o) => ({ ...o })),
    trapSpec: { ...question.trapSpec },
  };

  if (faultType === 0) {
    // Fault A: Corrupt marked correct answer (critical math error)
    const wrongOpt = clone.options.find((o) => !o.isCorrect);
    if (wrongOpt) {
      clone.options.forEach((o) => {
        o.isCorrect = o.letter === wrongOpt.letter;
      });
      clone.correctAnswer = wrongOpt.text;
    }
    return clone;
  }

  if (faultType === 1) {
    // Fault B: Inject mathematically equivalent distractor (critical distractor error)
    const correctOpt = clone.options.find((o) => o.isCorrect);
    const distractorOpt = clone.options.find((o) => !o.isCorrect);
    if (correctOpt && distractorOpt) {
      if (correctOpt.text.includes('/')) {
        const [n, d] = correctOpt.text.split('/').map((x) => Number(x.replace('−', '-')));
        if (Number.isInteger(n) && Number.isInteger(d)) {
          distractorOpt.text = `${n * 2}/${d * 2}`;
          return clone;
        }
      }
      distractorOpt.text = correctOpt.text;
    }
    return clone;
  }

  // Fault C: Ambiguous linguistic corruption (critical text clarity error)
  clone.statement = `${clone.statement} Calcule aproximadamente o dobro de um número somado com 5 para alguns casos.`;
  return clone;
}
