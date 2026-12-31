import {
  Rational,
  evaluateExactExpression,
  exactIntSqrt,
  parseOptionValue,
} from './exactMath';
import {
  MathQuestion,
  ProblemSpec,
  StatementIntegrityCheck,
  StatementIntegrityResult,
  ValidationIssue,
} from './types';

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

/**
 * Normalizes Unicode mathematical notation (minus, multiplication, division, superscripts)
 * into canonical ASCII form so expressions extracted from statements can be compared and
 * independently evaluated.
 */
export function normalizeMathText(input: string): string {
  let out = input
    .replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/');

  // Convert contiguous superscript digit runs into ^digits
  out = out.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => {
    const digits = Array.from(run)
      .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
      .join('');
    return `^${digits}`;
  });

  return out;
}

function compactExpr(expr: string): string {
  return normalizeMathText(expr).replace(/\s+/g, '');
}

function parsePtNumber(raw: string): Rational | null {
  const cleaned = normalizeMathText(raw).trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  if (/^[+-]?\d+\/\d+$/.test(cleaned)) {
    const [n, d] = cleaned.split('/').map((x) => BigInt(x));
    if (d === 0n) return null;
    return new Rational(n, d);
  }
  const normalized = cleaned.replace(/\.(?=\d{3}(?:[.,]|$))/g, '').replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null;
  return Rational.fromDecimalString(normalized);
}

function extractExpressionAfterColon(statement: string): string | null {
  const idx = statement.lastIndexOf(':');
  if (idx === -1) return null;
  const tail = statement.slice(idx + 1).trim().replace(/[.?!;]+$/, '').trim();
  return tail.length > 0 ? tail : null;
}

function extractBRLAmounts(text: string): Rational[] {
  const norm = normalizeMathText(text);
  const matches = [...norm.matchAll(/R\$\s*([+-]?\d+(?:\.\d{3})*(?:,\d{1,2})?)/gi)];
  const out: Rational[] = [];
  for (const m of matches) {
    const r = parsePtNumber(m[1]);
    if (r) out.push(r);
  }
  return out;
}

function extractAllPercentages(text: string): Rational[] {
  const norm = normalizeMathText(text);
  const matches = [...norm.matchAll(/([+-]?\d+(?:[.,]\d+)?)\s*%/g)];
  const out: Rational[] = [];
  for (const m of matches) {
    const r = parsePtNumber(m[1]);
    if (r) out.push(r);
  }
  return out;
}

function extractAllFractions(text: string): Array<{ num: number; den: number; raw: string }> {
  const norm = normalizeMathText(text);
  const matches = [...norm.matchAll(/(?<![\d.,])(\d+)\s*\/\s*(\d+)(?![\d.,])/g)];
  return matches.map((m) => ({
    num: Number(m[1]),
    den: Number(m[2]),
    raw: `${m[1]}/${m[2]}`,
  }));
}

function containsNumberToken(text: string, value: number): boolean {
  const norm = normalizeMathText(text);
  const escaped = String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<!(?:\\d|\\d[.,]))${escaped}(?!(?:\\d|[.,]\\d))`);
  return re.test(norm);
}

function hasDecimalPlacesMention(statement: string, places: number): boolean {
  const lower = statement.toLowerCase();
  const wordMap: Record<number, string> = {
    0: '(?:zero|0|inteiro)',
    1: '(?:uma|1)\\s+casa\\s+decimal',
    2: '(?:duas|2)\\s+casas\\s+decimais|centavos',
    3: '(?:tr[êe]s|3)\\s+casas\\s+decimais',
    4: '(?:quatro|4)\\s+casas\\s+decimais',
  };
  const pat = wordMap[places] ?? `${places}\\s+casas\\s+decimais`;
  return new RegExp(pat, 'i').test(lower);
}

function extractConclusionCandidate(lastStep: string): string {
  const cleaned = lastStep.trim().replace(/[.?!;]+$/, '').trim();
  const delimiters = ['→', '=', ' é ', ':'];
  let bestPos = -1;
  let bestLen = 0;
  for (const delim of delimiters) {
    const pos = cleaned.lastIndexOf(delim);
    if (pos > bestPos) {
      bestPos = pos;
      bestLen = delim.length;
    }
  }
  if (bestPos >= 0) {
    return cleaned.slice(bestPos + bestLen).trim();
  }
  return cleaned;
}

export interface IntegritySolutionReference {
  formattedAnswer: string;
  canonicalRational: Rational;
  unit: string;
}

/**
 * Independently verifies verifiable correspondence between:
 *  1. Student-facing `statement` (extracted numbers, signs, operations, expressions, units, target question)
 *  2. Formal mathematical model `spec`
 *  3. Metadata `parameters` and `mathRepresentation`
 *  4. Step-by-step resolution `stepByStep` and final answer `correctAnswer` / `options`
 */
export function validateStatementModelIntegrity(
  question: MathQuestion,
  independentSol: IntegritySolutionReference | null
): StatementIntegrityResult {
  const checks: StatementIntegrityCheck[] = [];
  const issues: ValidationIssue[] = [];
  const stmt = question.statement.trim();
  const normStmt = normalizeMathText(stmt);
  const normMathRep = normalizeMathText(question.mathRepresentation);
  const spec = question.spec;

  const recordCheck = (
    id: string,
    label: string,
    passed: boolean,
    expected: string,
    observed: string,
    issueCode: string,
    issueMessage: string,
    category: ValidationIssue['category'] = 'PROBLEMA_TEXTO',
    criterion: ValidationIssue['criterion'] = 'C'
  ) => {
    checks.push({ id, label, passed, expected, observed });
    if (!passed) {
      issues.push({
        code: issueCode,
        category,
        severity: 'critical',
        criterion,
        message: issueMessage,
      });
    }
  };

  // 1. Model-specific extraction & verification directly from `statement`
  switch (spec.kind) {
    case 'pct_chain': {
      const clauseRe =
        /(aumento|acr[ée]scimo|alta|eleva[çc][ãa]o|redu[çc][ãa]o|desconto|queda)\s+de\s+(\d+(?:[.,]\d+)?)\s*%/gi;
      const clauses = [...normStmt.matchAll(clauseRe)].map((m) => ({
        verb: m[1].toLowerCase(),
        isIncrease: /^(aumento|acr[ée]scimo|alta|eleva[çc][ãa]o)$/i.test(m[1]),
        value: parsePtNumber(m[2]),
        raw: m[0],
      }));
      const allPcts = extractAllPercentages(normStmt);
      const exactMatch =
        clauses.length === 3 &&
        allPcts.length === 3 &&
        clauses[0].isIncrease &&
        clauses[0].value?.equals(new Rational(spec.pct1)) === true &&
        !clauses[1].isIncrease &&
        clauses[1].value?.equals(new Rational(spec.pct2)) === true &&
        !clauses[2].isIncrease &&
        clauses[2].value?.equals(new Rational(spec.pct3)) === true;

      recordCheck(
        'stmt_pct_chain_rates',
        'Taxas e sentidos percentuais no enunciado',
        exactMatch,
        `+ ${spec.pct1}%, - ${spec.pct2}%, - ${spec.pct3}% (3 taxas)`,
        clauses.length > 0 ? clauses.map((c) => c.raw).join(' | ') : `${allPcts.length} % encontrados`,
        'ENUNCIADO_DIVERGE_MODELO',
        `Enunciado não corresponde exatamente à cadeia percentual (+${spec.pct1}%, −${spec.pct2}%, −${spec.pct3}%) do spec.`
      );

      const asksAccumulated =
        /varia[çc][ãa]o\s+percentual\s+acumulada/i.test(stmt) &&
        /(sobre\s+o\s+(total|valor|saldo)|consecutiv)/i.test(stmt);
      recordCheck(
        'stmt_pct_chain_semantics',
        'Semântica de composição sucessiva e pergunta alvo',
        asksAccumulated,
        'Composição sucessiva + pergunta de variação percentual acumulada',
        asksAccumulated ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não preserva a semântica de variações percentuais sucessivas sobre base atualizada.'
      );

      const repOk =
        compactExpr(normMathRep).includes(`100+${spec.pct1}`) &&
        compactExpr(normMathRep).includes(`100-${spec.pct2}`) &&
        compactExpr(normMathRep).includes(`100-${spec.pct3}`);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `Fatores 100+${spec.pct1}, 100-${spec.pct2}, 100-${spec.pct3}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation não reflete os percentuais do spec.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'pct_reverse_recovery': {
      const prices = extractBRLAmounts(normStmt);
      const expectedPrice = new Rational(spec.initialPrice);
      const priceOk =
        prices.length >= 1 && prices.every((p) => p.equals(expectedPrice));
      recordCheck(
        'stmt_reverse_price',
        'Preço inicial em R$ no enunciado',
        priceOk,
        `R$ ${spec.initialPrice},00`,
        prices.length > 0 ? prices.map((p) => `R$ ${p.toDecimalPT(2, false)}`).join(', ') : 'Nenhum valor em R$',
        'ENUNCIADO_DIVERGE_MODELO',
        `Preço em R$ no enunciado diverge de spec.initialPrice (${spec.initialPrice}).`
      );

      const allPcts = extractAllPercentages(normStmt);
      const discountClause = normStmt.match(
        /(desconto|redu[çc][ãa]o|abatimento)\s+de\s+(\d+(?:[.,]\d+)?)\s*%/i
      );
      const discountVal = discountClause ? parsePtNumber(discountClause[2]) : null;
      const discountOk =
        allPcts.length === 1 &&
        discountVal !== null &&
        discountVal.equals(new Rational(spec.discountPct));
      recordCheck(
        'stmt_reverse_discount',
        'Operação de desconto e taxa no enunciado',
        discountOk,
        `desconto de ${spec.discountPct}%`,
        discountClause ? discountClause[0] : `taxas=%[${allPcts.map((p) => p.toDecimalPT(2, true)).join(', ')}]`,
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        `Enunciado não apresenta exatamente um desconto de ${spec.discountPct}% compatível com spec.`
      );

      const recoveryQuestionOk =
        /(percentual.*aumento|aumento.*percentual|acr[ée]scimo)/i.test(stmt) &&
        /(volte\s+a\s+custar|recompor|retornar\s+ao\s+pre[çc]o)/i.test(stmt);
      recordCheck(
        'stmt_reverse_target',
        'Pergunta de recomposição sobre base reduzida',
        recoveryQuestionOk,
        'Percentual de aumento para voltar ao preço original',
        recoveryQuestionOk ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não solicita o percentual de aumento necessário para retornar ao preço original.'
      );

      const compactRep = compactExpr(normMathRep);
      const repOk =
        containsNumberToken(normMathRep, spec.discountPct) &&
        (compactRep.includes(`100-${spec.discountPct}`) || compactRep.includes(`${spec.discountPct}/100`));
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `Desconto ${spec.discountPct}% na fórmula de recomposição`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de spec.discountPct.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'frac_remainder_total': {
      const fracs = extractAllFractions(normStmt);
      const fracsOk =
        fracs.length === 2 &&
        fracs[0].num === spec.num1 &&
        fracs[0].den === spec.den1 &&
        fracs[1].num === spec.num2 &&
        fracs[1].den === spec.den2;
      recordCheck(
        'stmt_frac_pair',
        'Frações sucessivas no enunciado',
        fracsOk,
        `${spec.num1}/${spec.den1} e ${spec.num2}/${spec.den2}`,
        fracs.map((f) => f.raw).join(', ') || 'Nenhuma fração',
        'ENUNCIADO_DIVERGE_MODELO',
        `Frações no enunciado (${fracs.map((f) => f.raw).join(', ')}) divergem de ${spec.num1}/${spec.den1} e ${spec.num2}/${spec.den2}.`
      );

      const remMatch = normStmt.match(/(?:restam|sobram|faltam)\s+(\d+)\s+([^\s.,;?!]+)/i);
      const remVal = remMatch ? Number(remMatch[1]) : null;
      const remUnit = remMatch ? remMatch[2].toLowerCase() : '';
      const remainderSemanticsOk =
        remVal === spec.remainingUnits &&
        remUnit === spec.unitLabel.toLowerCase() &&
        /(que\s+(?:ainda\s+)?faltav|do\s+restante|do\s+que\s+restou|do\s+saldo)/i.test(stmt) &&
        /(ao\s+todo|no\s+total|total)/i.test(stmt);
      recordCheck(
        'stmt_frac_remainder_semantics',
        'Saldo restante, unidade e pergunta do todo',
        remainderSemanticsOk,
        `2ª fração sobre restante + restam ${spec.remainingUnits} ${spec.unitLabel} + pergunta de total`,
        remMatch ? `${remMatch[0]}` : 'Saldo restante não identificado',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        `Enunciado não preserva a relação de fração do restante, saldo (${spec.remainingUnits} ${spec.unitLabel}) ou pergunta pelo total.`
      );

      const repOk =
        normMathRep.includes(`${spec.num1}/${spec.den1}`) &&
        normMathRep.includes(`${spec.num2}/${spec.den2}`) &&
        containsNumberToken(normMathRep, spec.remainingUnits);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `${spec.num1}/${spec.den1}, ${spec.num2}/${spec.den2}, ${spec.remainingUnits}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge dos parâmetros de frac_remainder_total.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'compound_frac_div': {
      const rawExpr = extractExpressionAfterColon(stmt);
      const normExpr = rawExpr ? compactExpr(rawExpr) : '';
      const expectedCompact = `(${spec.aNum}/${spec.aDen}-${spec.bNum}/${spec.bDen})/(${spec.cNum}/${spec.cDen}-${spec.dNum}/${spec.dDen})`;
      let evalMatches = false;
      let evalObserved = 'Expressão ausente ou inválida';
      if (rawExpr) {
        try {
          const evaluated = evaluateExactExpression(normalizeMathText(rawExpr));
          evalObserved = `${normExpr} => ${evaluated.toFractionString()}`;
          evalMatches =
            normExpr === expectedCompact &&
            independentSol !== null &&
            evaluated.equals(independentSol.canonicalRational);
        } catch (err) {
          evalObserved = `Erro AST: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
      recordCheck(
        'stmt_compound_frac_expr',
        'Expressão de fração composta extraída e reavaliada do enunciado',
        evalMatches,
        expectedCompact,
        evalObserved,
        'ENUNCIADO_DIVERGE_MODELO',
        `Expressão no enunciado ("${rawExpr ?? 'ausente'}") diverge do modelo (${expectedCompact}).`,
        'ERRO_MATEMATICO',
        'A'
      );

      const repCompact = compactExpr(normMathRep);
      const repOk = repCompact === expectedCompact;
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        expectedCompact,
        repCompact,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge da expressão de compound_frac_div.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'expr_ast': {
      const rawExpr = extractExpressionAfterColon(stmt);
      const stmtCompact = rawExpr ? compactExpr(rawExpr) : '';
      const specCompact = compactExpr(spec.expression);
      let stmtEvalOk = false;
      let stmtObserved = 'Expressão ausente no enunciado';
      if (rawExpr) {
        try {
          const evaluated = evaluateExactExpression(normalizeMathText(rawExpr));
          stmtObserved = `${stmtCompact} => ${evaluated.toFractionString()}`;
          stmtEvalOk =
            stmtCompact === specCompact &&
            independentSol !== null &&
            evaluated.equals(independentSol.canonicalRational);
        } catch (err) {
          stmtObserved = `Erro AST: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
      recordCheck(
        'stmt_ast_expression',
        'Expressão numérica extraída e reavaliada diretamente do enunciado',
        stmtEvalOk,
        specCompact,
        stmtObserved,
        'ENUNCIADO_DIVERGE_MODELO',
        `Expressão apresentada no enunciado ("${rawExpr ?? 'ausente'}") diverge de spec.expression ("${spec.expression}").`,
        'ERRO_MATEMATICO',
        'A'
      );

      const repCompact = compactExpr(normMathRep);
      let repOk = false;
      try {
        const repVal = evaluateExactExpression(normalizeMathText(question.mathRepresentation));
        repOk =
          repCompact === specCompact &&
          independentSol !== null &&
          repVal.equals(independentSol.canonicalRational);
      } catch {
        repOk = false;
      }
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        specCompact,
        repCompact,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de spec.expression.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'radical_pythagorean_expr': {
      const rawExpr = extractExpressionAfterColon(stmt);
      const normExpr = rawExpr ? compactExpr(rawExpr) : '';
      const radMatch = normExpr.match(
        /^√\((\d+)\^2\+(\d+)\^2\)-√\((\d+)\^2-(\d+)\^2\)$/
      );
      let stmtRadOk = false;
      let observed = rawExpr ?? 'Expressão ausente';
      if (radMatch) {
        const a = Number(radMatch[1]);
        const b = Number(radMatch[2]);
        const c = Number(radMatch[3]);
        const d = Number(radMatch[4]);
        const r1 = exactIntSqrt(BigInt(a * a + b * b));
        const r2 = exactIntSqrt(BigInt(c * c - d * d));
        const val = r1 !== null && r2 !== null ? new Rational(r1 - r2) : null;
        observed = `√(${a}²+${b}²)−√(${c}²−${d}²) => ${val?.toFractionString() ?? 'não exata'}`;
        stmtRadOk =
          a === spec.a &&
          b === spec.b &&
          c === spec.c &&
          d === spec.d &&
          val !== null &&
          independentSol !== null &&
          val.equals(independentSol.canonicalRational);
      }
      recordCheck(
        'stmt_radical_expr',
        'Expressão com radicais extraída e reavaliada do enunciado',
        stmtRadOk,
        `√(${spec.a}²+${spec.b}²)−√(${spec.c}²−${spec.d}²)`,
        observed,
        'ENUNCIADO_DIVERGE_MODELO',
        `Expressão radical no enunciado ("${rawExpr ?? 'ausente'}") diverge de spec (${spec.a}, ${spec.b}, ${spec.c}, ${spec.d}).`,
        'ERRO_MATEMATICO',
        'A'
      );

      const repCompact = compactExpr(normMathRep);
      const expectedRep = `√(${spec.a}^2+${spec.b}^2)-√(${spec.c}^2-${spec.d}^2)`;
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repCompact === expectedRep,
        expectedRep,
        repCompact,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge dos radicais do spec.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'signed_temp_delta': {
      const tempMatches = [...normStmt.matchAll(/([+-]?\d+(?:[.,]\d+)?)\s*°C(?!\/h)/gi)].map((m) =>
        parsePtNumber(m[1])
      );
      const hoursMatch = normStmt.match(/(\d+(?:[.,]\d+)?)\s*horas?/i);
      const parsedHours = hoursMatch ? parsePtNumber(hoursMatch[1]) : null;
      const tempsOk =
        tempMatches.length === 2 &&
        tempMatches[0]?.equals(new Rational(spec.startTemp)) === true &&
        tempMatches[1]?.equals(new Rational(spec.endTemp)) === true &&
        parsedHours?.equals(new Rational(spec.hours)) === true;

      recordCheck(
        'stmt_temp_values',
        'Temperaturas com sinal e duração em horas no enunciado',
        tempsOk,
        `de ${spec.startTemp} °C até +${spec.endTemp} °C em ${spec.hours} h`,
        `temps=[${tempMatches.map((t) => t?.toFractionString() ?? '?').join(', ')}], horas=${parsedHours?.toFractionString() ?? '?'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        `Dados térmicos/temporais do enunciado divergem de spec (${spec.startTemp} °C → ${spec.endTemp} °C em ${spec.hours} h).`
      );

      const asksRate =
        /taxa\s+m[ée]dia/i.test(stmt) &&
        /°C\/h/i.test(stmt) &&
        /(elevada|aquecimento|subiu)/i.test(stmt);
      recordCheck(
        'stmt_temp_semantics',
        'Semântica de aquecimento e unidade alvo (°C/h)',
        asksRate,
        'Taxa média de aquecimento em °C/h',
        asksRate ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não solicita taxa média de aquecimento em °C/h compatível com o modelo.'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.endTemp) &&
        containsNumberToken(normMathRep, spec.startTemp) &&
        containsNumberToken(normMathRep, spec.hours);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `endTemp=${spec.endTemp}, startTemp=${spec.startTemp}, hours=${spec.hours}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge dos parâmetros de signed_temp_delta.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'weighted_mean': {
      const groupSizes = [
        ...normStmt.matchAll(/possui\s+(\d+)\s+(?:estudantes|alunos|participantes)/gi),
      ].map((m) => Number(m[1]));
      const groupMeans = [...normStmt.matchAll(/nota\s+m[ée]dia\s+(\d+(?:[.,]\d+)?)/gi)].map((m) =>
        parsePtNumber(m[1])
      );
      const totalMatch = normStmt.match(/todos\s+os\s+(\d+)\s+(?:estudantes|alunos|participantes)/i);
      const statedTotal = totalMatch ? Number(totalMatch[1]) : null;
      const m1 = new Rational(spec.mean1Num, spec.mean1Den);
      const m2 = new Rational(spec.mean2Num, spec.mean2Den);

      const dataOk =
        groupSizes.length === 2 &&
        groupMeans.length === 2 &&
        groupSizes[0] === spec.n1 &&
        groupSizes[1] === spec.n2 &&
        groupMeans[0]?.equals(m1) === true &&
        groupMeans[1]?.equals(m2) === true &&
        (statedTotal === null || statedTotal === spec.n1 + spec.n2);

      recordCheck(
        'stmt_weighted_mean_data',
        'Tamanhos de turma e médias parciais no enunciado',
        dataOk,
        `n1=${spec.n1} (m1=${m1.toDecimalPT(2, true)}), n2=${spec.n2} (m2=${m2.toDecimalPT(2, true)}), total=${spec.n1 + spec.n2}`,
        `tamanhos=[${groupSizes.join(', ')}], médias=[${groupMeans.map((x) => x?.toDecimalPT(2, true) ?? '?').join(', ')}], total=${statedTotal ?? 'n/a'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Tamanhos de grupo ou médias no enunciado divergem de spec (weighted_mean).'
      );

      const asksCombined = /m[ée]dia.*(reunid|geral|todos|total)/i.test(stmt);
      recordCheck(
        'stmt_weighted_mean_semantics',
        'Pergunta pela média geral ponderada',
        asksCombined,
        'Nota média exata dos grupos reunidos',
        asksCombined ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não solicita a média conjunta dos dois grupos.'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.n1) &&
        containsNumberToken(normMathRep, spec.n2) &&
        normMathRep.includes(`${spec.mean1Num}/${spec.mean1Den}`) &&
        normMathRep.includes(`${spec.mean2Num}/${spec.mean2Den}`);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `n1=${spec.n1}, m1=${spec.mean1Num}/${spec.mean1Den}, n2=${spec.n2}, m2=${spec.mean2Num}/${spec.mean2Den}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de weighted_mean.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'mean_removal': {
      const initCountMatch = normStmt.match(/m[ée]dia\s+aritm[ée]tica\s+de\s+(\d+)/i);
      const initMeanMatch = normStmt.match(/(?:^|\s)[ée]\s+(?:exatamente\s+)?(\d+(?:[.,]\d+)?)/i);
      const removeMatch = normStmt.match(
        /(descartar|remover|excluir|retirar)[^.?!]*?(\d+(?:[.,]\d+)?)/i
      );
      const remCountMatch = normStmt.match(/(\d+)\s+medi[çc][õo]es\s+restantes/i);

      const c0 = initCountMatch ? Number(initCountMatch[1]) : null;
      const m0 = initMeanMatch ? parsePtNumber(initMeanMatch[1]) : null;
      const remVal = removeMatch ? parsePtNumber(removeMatch[2]) : null;
      const remCount = remCountMatch ? Number(remCountMatch[1]) : null;

      const dataOk =
        c0 === spec.countInitial &&
        m0?.equals(new Rational(spec.meanInitial)) === true &&
        remVal?.equals(new Rational(spec.removedValue)) === true &&
        (remCount === null || remCount === spec.countInitial - 1);

      recordCheck(
        'stmt_mean_removal_data',
        'Contagem inicial, média, operação de remoção e valor removido no enunciado',
        dataOk,
        `n=${spec.countInitial}, média=${spec.meanInitial}, remover=${spec.removedValue}, restantes=${spec.countInitial - 1}`,
        `n=${c0 ?? '?'}, média=${m0?.toFractionString() ?? '?'}, remover=${remVal?.toFractionString() ?? '?'}, restantes=${remCount ?? '?'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Dados ou operação de remoção no enunciado divergem de spec (mean_removal).'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.countInitial) &&
        containsNumberToken(normMathRep, spec.meanInitial) &&
        containsNumberToken(normMathRep, spec.removedValue);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `countInitial=${spec.countInitial}, meanInitial=${spec.meanInitial}, removedValue=${spec.removedValue}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de mean_removal.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'avg_speed_unequal': {
      const dists = [...normStmt.matchAll(/(\d+(?:[.,]\d+)?)\s*km(?!\/h)/gi)].map((m) =>
        parsePtNumber(m[1])
      );
      const speeds = [...normStmt.matchAll(/(\d+(?:[.,]\d+)?)\s*km\/h/gi)].map((m) =>
        parsePtNumber(m[1])
      );
      const dataOk =
        dists.length === 2 &&
        speeds.length === 2 &&
        dists[0]?.equals(new Rational(spec.dist1)) === true &&
        dists[1]?.equals(new Rational(spec.dist2)) === true &&
        speeds[0]?.equals(new Rational(spec.speed1)) === true &&
        speeds[1]?.equals(new Rational(spec.speed2)) === true;

      recordCheck(
        'stmt_avg_speed_data',
        'Distâncias (km) e velocidades (km/h) dos dois trechos no enunciado',
        dataOk,
        `(${spec.dist1} km a ${spec.speed1} km/h; ${spec.dist2} km a ${spec.speed2} km/h)`,
        `dists=[${dists.map((d) => d?.toFractionString() ?? '?').join(', ')}], vels=[${speeds.map((s) => s?.toFractionString() ?? '?').join(', ')}]`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Distâncias ou velocidades no enunciado divergem de spec (avg_speed_unequal).'
      );

      const asksGlobalSpeed = /velocidade\s+m[ée]dia.*(percurso\s+inteiro|trajeto\s+total|todo)/i.test(
        stmt
      );
      recordCheck(
        'stmt_avg_speed_target',
        'Pergunta pela velocidade média no percurso inteiro',
        asksGlobalSpeed,
        'Velocidade média no percurso inteiro',
        asksGlobalSpeed ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não solicita a velocidade média do percurso inteiro.'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.dist1) &&
        containsNumberToken(normMathRep, spec.dist2) &&
        containsNumberToken(normMathRep, spec.speed1) &&
        containsNumberToken(normMathRep, spec.speed2);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `d1=${spec.dist1}, s1=${spec.speed1}, d2=${spec.dist2}, s2=${spec.speed2}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de avg_speed_unequal.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'lcm_common_remainder': {
      const divs = [...normStmt.matchAll(/(\d+)\s+livros\s+por\s+caixa/gi)].map((m) => Number(m[1]));
      const rems = [...normStmt.matchAll(/sobram\s+(?:exatamente\s+)?(\d+)/gi)].map((m) =>
        Number(m[1])
      );
      const boundsMatch = normStmt.match(/mais\s+de\s+(\d+)\s+e\s+menos\s+de\s+(\d+)/i);
      const minB = boundsMatch ? Number(boundsMatch[1]) : null;
      const maxB = boundsMatch ? Number(boundsMatch[2]) : null;

      const dataOk =
        divs.length === 2 &&
        divs[0] === spec.d1 &&
        divs[1] === spec.d2 &&
        rems.length === 2 &&
        rems[0] === spec.rem &&
        rems[1] === spec.rem &&
        minB === spec.minBound &&
        maxB === spec.maxBound &&
        /quantos\s+livros/i.test(stmt);

      recordCheck(
        'stmt_lcm_rem_data',
        'Divisores, resto comum ("sobram") e intervalo aberto no enunciado',
        dataOk,
        `d1=${spec.d1}, d2=${spec.d2}, sobram=${spec.rem}, (${spec.minBound}, ${spec.maxBound})`,
        `divs=[${divs.join(', ')}], sobram=[${rems.join(', ')}], intervalo=(${minB ?? '?'}, ${maxB ?? '?'})`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Divisores, condição de sobra ou limites do intervalo no enunciado divergem de spec (lcm_common_remainder).'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.d1) &&
        containsNumberToken(normMathRep, spec.d2) &&
        containsNumberToken(normMathRep, spec.rem) &&
        containsNumberToken(normMathRep, spec.minBound) &&
        containsNumberToken(normMathRep, spec.maxBound);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `mod ${spec.d1}, mod ${spec.d2}, rem=${spec.rem}, (${spec.minBound}, ${spec.maxBound})`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de lcm_common_remainder.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'gcd_kits_items_per_kit': {
      const qtyMatch = normStmt.match(/distribuir\s+(\d+)\s+\S+\s+e\s+(\d+)/i);
      const q1 = qtyMatch ? Number(qtyMatch[1]) : null;
      const q2 = qtyMatch ? Number(qtyMatch[2]) : null;
      const qtyOk = q1 === spec.qty1 && q2 === spec.qty2;

      recordCheck(
        'stmt_gcd_quantities',
        'Quantidades de estoque no enunciado',
        qtyOk,
        `qty1=${spec.qty1}, qty2=${spec.qty2}`,
        `qty1=${q1 ?? '?'}, qty2=${q2 ?? '?'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        `Quantidades no enunciado (${q1 ?? '?'}, ${q2 ?? '?'}) divergem de spec (${spec.qty1}, ${spec.qty2}).`
      );

      const semanticsOk =
        /maior\s+n[úu]mero\s+poss[íi]vel\s+de\s+kits\s+id[êe]nticos/i.test(stmt) &&
        /sem\s+sobras/i.test(stmt) &&
        /quantos\s+itens[^?]*em\s+cada\s+kit/i.test(stmt);
      recordCheck(
        'stmt_gcd_target',
        'Condição de MDC máximo e pergunta de itens por kit',
        semanticsOk,
        'Maior número de kits idênticos sem sobras + pergunta: quantos itens em cada kit',
        semanticsOk ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não exige maior número de kits idênticos sem sobras ou não pergunta por itens em cada kit.'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.qty1) &&
        containsNumberToken(normMathRep, spec.qty2) &&
        /MDC/i.test(normMathRep);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `MDC(${spec.qty1}, ${spec.qty2})`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de gcd_kits_items_per_kit.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'modular_linear': {
      const minNMatch = normStmt.match(/n\s*(?:>=|≥)\s*(\d+)/i);
      const remMatch = normStmt.match(/deixa\s+resto\s+(\d+)/i);
      const div1Match = normStmt.match(/dividid[oa]\s+por\s+(\d+)/i);
      const div2Match = normStmt.match(/por\s+(\d+)\s*\?/i);
      const exprMatch = normStmt.match(/(\d+)\s*n\s*([+-])\s*(\d+)/i);

      const parsedMinN = minNMatch ? Number(minNMatch[1]) : null;
      const parsedRem = remMatch ? Number(remMatch[1]) : null;
      const parsedDiv1 = div1Match ? Number(div1Match[1]) : null;
      const parsedDiv2 = div2Match ? Number(div2Match[1]) : null;
      const parsedCoef = exprMatch ? Number(exprMatch[1]) : null;
      const parsedOffset = exprMatch
        ? (exprMatch[2] === '-' ? -1 : 1) * Number(exprMatch[3])
        : null;

      const dataOk =
        parsedMinN === spec.minN &&
        parsedRem === spec.rem &&
        parsedDiv1 === spec.divisor &&
        parsedDiv2 === spec.divisor &&
        parsedCoef === spec.coef &&
        parsedOffset === spec.offset &&
        /qual\s+[ée]\s+o\s+resto\s+da\s+divis[ãa]o/i.test(stmt);

      recordCheck(
        'stmt_modular_linear_data',
        'Parâmetros modulares e expressão linear (a·n ± b) no enunciado',
        dataOk,
        `n≥${spec.minN}, rem=${spec.rem}, div=${spec.divisor}, expr=${spec.coef}n${spec.offset >= 0 ? `+${spec.offset}` : spec.offset}`,
        `n≥${parsedMinN ?? '?'}, rem=${parsedRem ?? '?'}, div=[${parsedDiv1 ?? '?'}, ${parsedDiv2 ?? '?'}], expr=${parsedCoef ?? '?'}n${parsedOffset !== null ? (parsedOffset >= 0 ? `+${parsedOffset}` : parsedOffset) : '?'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Parâmetros ou sinal da expressão linear no enunciado divergem de spec (modular_linear).'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.coef) &&
        containsNumberToken(normMathRep, spec.rem) &&
        containsNumberToken(normMathRep, Math.abs(spec.offset)) &&
        containsNumberToken(normMathRep, spec.divisor) &&
        /mod/i.test(normMathRep);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `(${spec.coef}·${spec.rem} ${spec.offset < 0 ? '-' : '+'} ${Math.abs(spec.offset)}) mod ${spec.divisor}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de modular_linear.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'divisibility_min_addition': {
      const addMatch = normStmt.match(
        /menor\s+n[úu]mero\s+inteiro\s+positivo[^?]*somado\s+a\s+(\d+)/i
      );
      const divMatch = normStmt.match(
        /divis[íi]vel\s+simultaneamente\s+por\s+(\d+)\s+e\s+por\s+(\d+)/i
      );
      const baseNum = addMatch ? Number(addMatch[1]) : null;
      const d1 = divMatch ? Number(divMatch[1]) : null;
      const d2 = divMatch ? Number(divMatch[2]) : null;

      const dataOk =
        baseNum === spec.baseNumber && d1 === spec.div1 && d2 === spec.div2;
      recordCheck(
        'stmt_divisibility_data',
        'Operação de menor acréscimo positivo, número base e divisores no enunciado',
        dataOk,
        `menor positivo somado a ${spec.baseNumber}, divisível por ${spec.div1} e ${spec.div2}`,
        `base=${baseNum ?? '?'}, div1=${d1 ?? '?'}, div2=${d2 ?? '?'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Número base, divisores ou operação (somar menor positivo) no enunciado divergem de spec (divisibility_min_addition).'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.baseNumber) &&
        containsNumberToken(normMathRep, spec.div1) &&
        containsNumberToken(normMathRep, spec.div2) &&
        /MMC/i.test(normMathRep);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `MMC(${spec.div1}, ${spec.div2}), base=${spec.baseNumber}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de divisibility_min_addition.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'ratio_shift_add_second': {
      const volMatch = normStmt.match(/(\d+)\s+litros/i);
      const ratios = [...normStmt.matchAll(/de\s+(\d+)\s+para\s+(\d+)/gi)].map((m) => [
        Number(m[1]),
        Number(m[2]),
      ]);
      const parsedVol = volMatch ? Number(volMatch[1]) : null;
      const dataOk =
        parsedVol === spec.totalInitial &&
        ratios.length === 2 &&
        ratios[0][0] === spec.r1A &&
        ratios[0][1] === spec.r1B &&
        ratios[1][0] === spec.r2A &&
        ratios[1][1] === spec.r2B;

      recordCheck(
        'stmt_ratio_shift_data',
        'Volume inicial e razões inicial/final no enunciado',
        dataOk,
        `${spec.totalInitial} L, ${spec.r1A}:${spec.r1B} → ${spec.r2A}:${spec.r2B}`,
        `vol=${parsedVol ?? '?'}, razões=[${ratios.map((r) => `${r[0]}:${r[1]}`).join(', ')}]`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Volume inicial ou razões no enunciado divergem de spec (ratio_shift_add_second).'
      );

      const semanticsOk =
        /raz[ãa]o\s+entre\s+os\s+volumes\s+de\s+[áa]lcool\s+e\s+[áa]gua/i.test(stmt) &&
        /quantos\s+litros\s+de\s+[áa]gua[^?]*adicionad/i.test(stmt);
      recordCheck(
        'stmt_ratio_shift_semantics',
        'Ordem dos componentes e operação de adição de água',
        semanticsOk,
        'Razão álcool:água + adição de água pura',
        semanticsOk ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não preserva a ordem álcool:água ou a operação de adição de água.'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.totalInitial) &&
        containsNumberToken(normMathRep, spec.r1A) &&
        containsNumberToken(normMathRep, spec.r1B) &&
        containsNumberToken(normMathRep, spec.r2A) &&
        containsNumberToken(normMathRep, spec.r2B);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `${spec.totalInitial}, ${spec.r1A}/${spec.r1B}, ${spec.r2A}/${spec.r2B}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de ratio_shift_add_second.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'inverse_prop_work': {
      const workersMatch = normStmt.match(/(\d+)\s+(?:impressoras|m[áa]quinas|oper[áa]rios)/i);
      const plannedMatch = normStmt.match(/em\s+(\d+)\s+dias/i);
      const workedMatch = normStmt.match(/por\s+(\d+)\s+dias/i);
      const addedMatch = normStmt.match(
        /(?:entraram\s+em\s+opera[çc][ãa]o|foram\s+adicionad[oa]s|juntaram-se)\s+mais\s+(\d+)/i
      );

      const w0 = workersMatch ? Number(workersMatch[1]) : null;
      const pDays = plannedMatch ? Number(plannedMatch[1]) : null;
      const dWorked = workedMatch ? Number(workedMatch[1]) : null;
      const wAdd = addedMatch ? Number(addedMatch[1]) : null;

      const dataOk =
        w0 === spec.initialWorkers &&
        pDays === spec.plannedDays &&
        dWorked === spec.daysWorkedBeforeChange &&
        wAdd === spec.workersAdded;

      recordCheck(
        'stmt_inverse_work_data',
        'Equipe inicial, prazo, dias decorridos e reforço de máquinas no enunciado',
        dataOk,
        `w0=${spec.initialWorkers}, prazo=${spec.plannedDays}d, trabalhados=${spec.daysWorkedBeforeChange}d, +${spec.workersAdded}`,
        `w0=${w0 ?? '?'}, prazo=${pDays ?? '?'}d, trabalhados=${dWorked ?? '?'}d, +${wAdd ?? '?'}`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Parâmetros de equipe, dias ou reforço no enunciado divergem de spec (inverse_prop_work).'
      );

      const asksTotalDays = /quantos\s+dias[^?]*no\s+total/i.test(stmt);
      recordCheck(
        'stmt_inverse_work_target',
        'Pergunta pelo prazo total desde o início',
        asksTotalDays,
        'Quantos dias no total desde o início',
        asksTotalDays ? 'Confirmada' : 'Ausente ou alterada',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        'Enunciado não solicita explicitamente o total de dias desde o início.'
      );

      const repOk =
        containsNumberToken(normMathRep, spec.initialWorkers) &&
        containsNumberToken(normMathRep, spec.plannedDays) &&
        containsNumberToken(normMathRep, spec.daysWorkedBeforeChange) &&
        containsNumberToken(normMathRep, spec.workersAdded);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `${spec.initialWorkers}, ${spec.plannedDays}, ${spec.daysWorkedBeforeChange}, ${spec.workersAdded}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de inverse_prop_work.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }

    case 'decimal_unit_rounding': {
      const meters = [...normStmt.matchAll(/(\d+)\s+metros/gi)].map((m) => Number(m[1]));
      const prices = extractBRLAmounts(normStmt);
      const expectedPrice = new Rational(spec.basePriceNum, spec.basePriceDen);

      const dataOk =
        meters.length === 2 &&
        meters[0] === spec.baseQty &&
        meters[1] === spec.targetQty &&
        prices.length === 1 &&
        prices[0].equals(expectedPrice);

      recordCheck(
        'stmt_decimal_data',
        'Quantidades em metros e preço base em R$ no enunciado',
        dataOk,
        `${spec.baseQty} m por R$ ${expectedPrice.toDecimalPT(2, false)}, alvo=${spec.targetQty} m`,
        `metros=[${meters.join(', ')}], preços=[${prices.map((p) => `R$ ${p.toDecimalPT(2, false)}`).join(', ')}]`,
        'ENUNCIADO_DIVERGE_MODELO',
        'Quantidades ou preço base no enunciado divergem de spec (decimal_unit_rounding).'
      );

      const roundingMatch =
        !spec.roundingDeclared ||
        (/arredonde/i.test(stmt) && hasDecimalPlacesMention(stmt, spec.decimalPlaces));
      recordCheck(
        'stmt_decimal_rounding_rule',
        'Declaração explícita da precisão de arredondamento no enunciado',
        roundingMatch,
        spec.roundingDeclared
          ? `Arredondamento declarado para ${spec.decimalPlaces} casas decimais`
          : 'Sem arredondamento obrigatório',
        roundingMatch ? 'Confirmada' : 'Ausente ou divergente',
        'ENUNCIADO_OPERACAO_INCOMPATIVEL',
        `spec.roundingDeclared=true exige regra de arredondamento para ${spec.decimalPlaces} casas decimais no enunciado.`
      );

      const repOk =
        containsNumberToken(normMathRep, spec.targetQty) &&
        containsNumberToken(normMathRep, spec.basePriceNum) &&
        containsNumberToken(normMathRep, spec.baseQty);
      recordCheck(
        'math_rep_match',
        'Coerência da representação matemática',
        repOk,
        `targetQty=${spec.targetQty}, basePrice=${spec.basePriceNum}, baseQty=${spec.baseQty}`,
        question.mathRepresentation,
        'REPRESENTACAO_DIVERGE_MODELO',
        'mathRepresentation diverge de decimal_unit_rounding.',
        'ERRO_MATEMATICO',
        'A'
      );
      break;
    }
  }

  // 2. Parameters metadata ↔ spec agreement check
  const paramMismatches = findParameterSpecMismatches(spec, question.parameters);
  recordCheck(
    'params_spec_sync',
    'Sincronia entre parameters e spec',
    paramMismatches.length === 0,
    'Todos os parâmetros numéricos sincronizados com spec',
    paramMismatches.length === 0 ? 'Sincronizados' : paramMismatches.join('; '),
    'PARAMETROS_DIVERGEM_SPEC',
    `Metadados parameters divergem de spec: ${paramMismatches.join('; ')}.`,
    'VIOLACAO_RESTRICAO',
    'B'
  );

  // 3. Step-by-step resolution ↔ independent solution & spec consistency
  const hasSteps =
    Array.isArray(question.stepByStep) &&
    question.stepByStep.length >= 2 &&
    question.stepByStep.every((s) => s.trim().length >= 5);
  recordCheck(
    'step_by_step_present',
    'Presença de resolução passo a passo estruturada',
    hasSteps,
    'Pelo menos 2 etapas não vazias',
    `${question.stepByStep.length} etapa(s)`,
    'RESOLUCAO_INCONSISTENTE',
    'Resolução passo a passo ausente ou insuficiente (menos de 2 etapas válidas).'
  );

  if (hasSteps && independentSol) {
    const lastStep = question.stepByStep[question.stepByStep.length - 1];
    const conclusionSegment = extractConclusionCandidate(lastStep);
    const parsedConclusion = parseOptionValue(conclusionSegment);
    const normLastStep = normalizeMathText(lastStep).toLowerCase();
    const normIndepAnswer = normalizeMathText(independentSol.formattedAnswer).toLowerCase();

    const parsedMatches =
      parsedConclusion !== null &&
      parsedConclusion.rational.equals(independentSol.canonicalRational) &&
      (parsedConclusion.unit === independentSol.unit ||
        (parsedConclusion.unit === 'ratio' && independentSol.unit === 'ratio'));

    const textContainsAnswer = normLastStep.includes(normIndepAnswer);
    // Reject if final conclusion explicitly parses to a DIFFERENT mathematical value!
    const parsedContradicts =
      parsedConclusion !== null &&
      (!parsedConclusion.rational.equals(independentSol.canonicalRational) ||
        (parsedConclusion.unit !== 'ratio' &&
          independentSol.unit !== 'ratio' &&
          parsedConclusion.unit !== independentSol.unit));

    const conclusionOk = !parsedContradicts && (parsedMatches || textContainsAnswer);

    recordCheck(
      'step_by_step_conclusion',
      'Coerência entre a conclusão do passo a passo e a resposta exata',
      conclusionOk,
      `${independentSol.formattedAnswer} (${independentSol.canonicalRational.toFractionString()})`,
      parsedConclusion
        ? `"${conclusionSegment}" (${parsedConclusion.rational.toFractionString()}, unid=${parsedConclusion.unit})`
        : `"${conclusionSegment}"`,
      'RESOLUCAO_INCONSISTENTE',
      `A etapa final do stepByStep ("${lastStep}") não converge para a resposta independente "${independentSol.formattedAnswer}".`,
      'ERRO_MATEMATICO',
      'A'
    );

    const joinedSteps = normalizeMathText(question.stepByStep.join(' '));
    const missingStepTokens = getCoreSpecTokensForStepCheck(spec).filter(
      (tok) => !stepContainsToken(joinedSteps, tok)
    );
    recordCheck(
      'step_by_step_params_grounding',
      'Presença dos dados do modelo nas etapas de resolução',
      missingStepTokens.length === 0,
      'Todos os parâmetros centrais do spec referenciados no passo a passo',
      missingStepTokens.length === 0
        ? 'Confirmada'
        : `Ausentes no passo a passo: ${missingStepTokens.join(', ')}`,
      'RESOLUCAO_INCONSISTENTE',
      `O passo a passo não referencia os parâmetros centrais do spec (${missingStepTokens.join(', ')}).`,
      'ERRO_MATEMATICO',
      'A'
    );
  }

  // 4. Unit consistency across options & independent solution
  if (independentSol && independentSol.unit !== 'ratio') {
    const wrongUnitOptions = question.options.filter((opt) => {
      const parsed = parseOptionValue(opt.text);
      return parsed !== null && parsed.unit !== independentSol.unit;
    });
    recordCheck(
      'options_unit_consistency',
      'Coerência de unidade entre enunciado, resposta e alternativas',
      wrongUnitOptions.length === 0,
      `Unidade "${independentSol.unit}" em todas as alternativas`,
      wrongUnitOptions.length === 0
        ? `Todas em "${independentSol.unit}"`
        : `Divergentes: ${wrongUnitOptions.map((o) => `${o.letter}="${o.text}"`).join(', ')}`,
      'UNIDADE_INCOMPATIVEL',
      `Alternativa(s) com unidade incompatível com "${independentSol.unit}": ${wrongUnitOptions.map((o) => `${o.letter} ("${o.text}")`).join(', ')}.`,
      'PROBLEMA_DISTRATOR',
      'C'
    );
  }

  const verified = issues.length === 0;
  const passedCount = checks.filter((c) => c.passed).length;

  return {
    verified,
    specKind: spec.kind,
    checks,
    issues,
    summary: verified
      ? `Integridade verificada (${passedCount}/${checks.length} checagens): enunciado, parâmetros, representação matemática, resolução passo a passo e unidades coincidem com o spec (${spec.kind}).`
      : `Divergência detectada (${passedCount}/${checks.length} checagens): ${issues.map((i) => i.message).join(' | ')}`,
  };
}

function findParameterSpecMismatches(
  spec: ProblemSpec,
  params: Record<string, number | string | boolean>
): string[] {
  const mismatches: string[] = [];
  const checkKey = (specVal: number | boolean, paramKeys: string[], label: string) => {
    for (const k of paramKeys) {
      if (k in params) {
        if (params[k] !== specVal) {
          mismatches.push(`${label}: parameters.${k}=${String(params[k])} ≠ spec=${String(specVal)}`);
        }
        return;
      }
    }
  };

  switch (spec.kind) {
    case 'pct_chain':
      checkKey(spec.pct1, ['pct1'], 'pct1');
      checkKey(spec.pct2, ['pct2'], 'pct2');
      checkKey(spec.pct3, ['pct3'], 'pct3');
      break;
    case 'pct_reverse_recovery':
      checkKey(spec.initialPrice, ['initialPrice'], 'initialPrice');
      checkKey(spec.discountPct, ['discountPct'], 'discountPct');
      break;
    case 'frac_remainder_total':
      checkKey(spec.num1, ['num1'], 'num1');
      checkKey(spec.den1, ['den1'], 'den1');
      checkKey(spec.num2, ['num2'], 'num2');
      checkKey(spec.den2, ['den2'], 'den2');
      checkKey(spec.remainingUnits, ['remainingUnits', 'rem'], 'remainingUnits');
      break;
    case 'compound_frac_div':
      checkKey(spec.aNum, ['aNum'], 'aNum');
      checkKey(spec.aDen, ['aDen'], 'aDen');
      checkKey(spec.bNum, ['bNum'], 'bNum');
      checkKey(spec.bDen, ['bDen'], 'bDen');
      checkKey(spec.cNum, ['cNum'], 'cNum');
      checkKey(spec.cDen, ['cDen'], 'cDen');
      checkKey(spec.dNum, ['dNum'], 'dNum');
      checkKey(spec.dDen, ['dDen'], 'dDen');
      break;
    case 'radical_pythagorean_expr':
      checkKey(spec.a, ['a'], 'a');
      checkKey(spec.b, ['b'], 'b');
      checkKey(spec.c, ['c'], 'c');
      checkKey(spec.d, ['d'], 'd');
      break;
    case 'signed_temp_delta':
      checkKey(spec.startTemp, ['startTemp'], 'startTemp');
      checkKey(spec.endTemp, ['endTemp'], 'endTemp');
      checkKey(spec.hours, ['hours'], 'hours');
      break;
    case 'weighted_mean':
      checkKey(spec.n1, ['n1'], 'n1');
      checkKey(spec.mean1Num, ['mean1Num', 'm1Num'], 'mean1Num');
      checkKey(spec.mean1Den, ['mean1Den', 'm1Den'], 'mean1Den');
      checkKey(spec.n2, ['n2'], 'n2');
      checkKey(spec.mean2Num, ['mean2Num', 'm2Num'], 'mean2Num');
      checkKey(spec.mean2Den, ['mean2Den', 'm2Den'], 'mean2Den');
      break;
    case 'mean_removal':
      checkKey(spec.countInitial, ['countInitial'], 'countInitial');
      checkKey(spec.meanInitial, ['meanInitial'], 'meanInitial');
      checkKey(spec.removedValue, ['removedValue'], 'removedValue');
      break;
    case 'avg_speed_unequal':
      checkKey(spec.dist1, ['dist1', 'd1'], 'dist1');
      checkKey(spec.speed1, ['speed1', 's1'], 'speed1');
      checkKey(spec.dist2, ['dist2', 'd2'], 'dist2');
      checkKey(spec.speed2, ['speed2', 's2'], 'speed2');
      break;
    case 'lcm_common_remainder':
      checkKey(spec.d1, ['d1'], 'd1');
      checkKey(spec.d2, ['d2'], 'd2');
      checkKey(spec.rem, ['rem'], 'rem');
      checkKey(spec.minBound, ['minBound'], 'minBound');
      checkKey(spec.maxBound, ['maxBound'], 'maxBound');
      break;
    case 'gcd_kits_items_per_kit':
      checkKey(spec.qty1, ['qty1'], 'qty1');
      checkKey(spec.qty2, ['qty2'], 'qty2');
      break;
    case 'modular_linear':
      checkKey(spec.divisor, ['divisor'], 'divisor');
      checkKey(spec.rem, ['rem'], 'rem');
      checkKey(spec.coef, ['coef'], 'coef');
      checkKey(spec.offset, ['offset'], 'offset');
      checkKey(spec.minN, ['minN'], 'minN');
      break;
    case 'divisibility_min_addition':
      checkKey(spec.baseNumber, ['baseNumber'], 'baseNumber');
      checkKey(spec.div1, ['div1'], 'div1');
      checkKey(spec.div2, ['div2'], 'div2');
      break;
    case 'ratio_shift_add_second':
      checkKey(spec.totalInitial, ['totalInitial'], 'totalInitial');
      checkKey(spec.r1A, ['r1A'], 'r1A');
      checkKey(spec.r1B, ['r1B'], 'r1B');
      checkKey(spec.r2A, ['r2A'], 'r2A');
      checkKey(spec.r2B, ['r2B'], 'r2B');
      break;
    case 'inverse_prop_work':
      checkKey(spec.initialWorkers, ['initialWorkers'], 'initialWorkers');
      checkKey(spec.plannedDays, ['plannedDays'], 'plannedDays');
      checkKey(spec.daysWorkedBeforeChange, ['daysWorkedBeforeChange'], 'daysWorkedBeforeChange');
      checkKey(spec.workersAdded, ['workersAdded'], 'workersAdded');
      break;
    case 'decimal_unit_rounding':
      checkKey(spec.baseQty, ['baseQty'], 'baseQty');
      checkKey(spec.basePriceNum, ['basePriceNum', 'basePrice'], 'basePriceNum');
      checkKey(spec.targetQty, ['targetQty'], 'targetQty');
      checkKey(spec.decimalPlaces, ['decimalPlaces'], 'decimalPlaces');
      checkKey(spec.roundingDeclared, ['roundingDeclared'], 'roundingDeclared');
      break;
    case 'expr_ast':
      if (spec.trapParams) {
        for (const [k, val] of Object.entries(spec.trapParams)) {
          checkKey(val, [k], k);
        }
      }
      break;
  }

  return mismatches;
}

function stepContainsToken(joinedNormSteps: string, token: string): boolean {
  if (/^\d+\/\d+$/.test(token)) {
    return joinedNormSteps.includes(token);
  }
  const num = Number(token);
  if (!Number.isNaN(num)) {
    if (containsNumberToken(joinedNormSteps, num)) return true;
    if (Number.isInteger(num)) {
      const escaped = String(num).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reZeroDec = new RegExp(`(?<!(?:\\d|\\d[.,]))${escaped}[.,]0+(?!\\d)`);
      return reZeroDec.test(joinedNormSteps);
    }
    return false;
  }
  return joinedNormSteps.includes(token);
}

function getCoreSpecTokensForStepCheck(spec: ProblemSpec): string[] {
  switch (spec.kind) {
    case 'pct_chain':
      return [String(spec.pct1), String(spec.pct2), String(spec.pct3)];
    case 'pct_reverse_recovery':
      return [String(spec.initialPrice), String(spec.discountPct)];
    case 'frac_remainder_total':
      return [
        `${spec.num1}/${spec.den1}`,
        `${spec.num2}/${spec.den2}`,
        String(spec.remainingUnits),
      ];
    case 'compound_frac_div':
      return [
        `${spec.aNum}/${spec.aDen}`,
        `${spec.bNum}/${spec.bDen}`,
        `${spec.cNum}/${spec.cDen}`,
        `${spec.dNum}/${spec.dDen}`,
      ];
    case 'expr_ast': {
      const nums = [
        ...normalizeMathText(spec.expression).matchAll(/\d+/g),
      ].map((m) => m[0]);
      return Array.from(new Set(nums)).slice(0, 4);
    }
    case 'radical_pythagorean_expr':
      return [String(spec.a), String(spec.b), String(spec.c), String(spec.d)];
    case 'signed_temp_delta':
      return [String(Math.abs(spec.startTemp)), String(spec.endTemp), String(spec.hours)];
    case 'weighted_mean':
      return [String(spec.n1), String(spec.n2)];
    case 'mean_removal':
      return [String(spec.countInitial), String(spec.meanInitial), String(spec.removedValue)];
    case 'avg_speed_unequal':
      return [
        String(spec.dist1),
        String(spec.speed1),
        String(spec.dist2),
        String(spec.speed2),
      ];
    case 'lcm_common_remainder':
      return [String(spec.d1), String(spec.d2), String(spec.rem)];
    case 'gcd_kits_items_per_kit':
      return [String(spec.qty1), String(spec.qty2)];
    case 'modular_linear':
      return [
        String(spec.divisor),
        String(spec.rem),
        String(spec.coef),
        String(Math.abs(spec.offset)),
      ];
    case 'divisibility_min_addition':
      return [String(spec.baseNumber), String(spec.div1), String(spec.div2)];
    case 'ratio_shift_add_second':
      return [
        String(spec.totalInitial),
        String(spec.r1A),
        String(spec.r1B),
        String(spec.r2A),
        String(spec.r2B),
      ];
    case 'inverse_prop_work':
      return [
        String(spec.initialWorkers),
        String(spec.plannedDays),
        String(spec.daysWorkedBeforeChange),
        String(spec.workersAdded),
      ];
    case 'decimal_unit_rounding':
      return [String(spec.baseQty), String(spec.basePriceNum), String(spec.targetQty)];
  }
}

