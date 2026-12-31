import {
  MathDomainError,
  Rational,
  euclideanMod,
  evaluateExactExpression,
  exactIntSqrt,
  gcd,
  lcm,
  parseOptionValue,
} from './exactMath';
import { normalizeMathText } from './statementIntegrity';
import {
  DistractorAuditSummary,
  DistractorVerificationEntry,
  MathQuestion,
  ProblemSpec,
  QuestionOption,
  ValidationIssue,
} from './types';

export interface RouteEvalResult {
  value: Rational;
  hadPercentSuffix: boolean;
}

function splitTopLevelArgs(argStr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(argStr.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(argStr.slice(start).trim());
  return parts;
}

function replaceInnermostCall(
  expr: string,
  fnNameRegex: RegExp,
  handler: (fnName: string, args: string[]) => string
): { expr: string; replaced: boolean } {
  // Find innermost function call whose parentheses contain no nested '('
  const re = new RegExp(`(${fnNameRegex.source})\\(([^()]+)\\)`, 'i');
  const m = expr.match(re);
  if (!m || m.index === undefined) {
    return { expr, replaced: false };
  }
  const fnName = m[1];
  const args = splitTopLevelArgs(m[2]);
  const replacement = handler(fnName, args);
  const next = expr.slice(0, m.index) + `(${replacement})` + expr.slice(m.index + m[0].length);
  return { expr: next, replaced: true };
}

function evalSimpleArithOrMod(rawExpr: string): Rational {
  let expr = rawExpr.trim();
  // Convert PT-BR decimal commas (e.g. 5,5 or 13,33) into exact fractions (55/10)
  expr = expr.replace(/(\d+),(\d+)/g, (_, intPart: string, fracPart: string) => {
    const den = 10n ** BigInt(fracPart.length);
    const num = BigInt(intPart + fracPart);
    return `(${num.toString()}/${den.toString()})`;
  });

  // Resolve innermost parenthesized `mod` expressions first: (A mod B)
  let safety = 0;
  while (/\bmod\b/i.test(expr) && safety < 20) {
    safety++;
    const parenMod = expr.match(/\(([^()]*?\bmod\b[^()]*?)\)/i);
    if (parenMod && parenMod.index !== undefined) {
      const inner = parenMod[1];
      const modIdx = inner.search(/\bmod\b/i);
      const lhs = evalSimpleArithOrMod(inner.slice(0, modIdx));
      const rhs = evalSimpleArithOrMod(inner.slice(modIdx + 3));
      if (!lhs.isInteger() || !rhs.isInteger() || rhs.num <= 0n) {
        throw new MathDomainError('EXPRESSAO_INVALIDA', 'Operação mod requer operandos inteiros e divisor positivo.');
      }
      const res = euclideanMod(Number(lhs.num), Number(rhs.num));
      expr = expr.slice(0, parenMod.index) + `(${res})` + expr.slice(parenMod.index + parenMod[0].length);
      continue;
    }

    // Top-level mod: split at the first top-level `mod`
    const topMatch = expr.match(/\bmod\b/i);
    if (!topMatch || topMatch.index === undefined) break;
    const lhs = evalSimpleArithOrMod(expr.slice(0, topMatch.index));
    const rhs = evalSimpleArithOrMod(expr.slice(topMatch.index + 3));
    if (!lhs.isInteger() || !rhs.isInteger() || rhs.num <= 0n) {
      throw new MathDomainError('EXPRESSAO_INVALIDA', 'Operação mod requer operandos inteiros e divisor positivo.');
    }
    return new Rational(euclideanMod(Number(lhs.num), Number(rhs.num)));
  }

  return evaluateExactExpression(expr);
}

/**
 * Deterministically evaluates a distractor's `simulatedErrorRoute` expression using
 * exact BigInt Rational arithmetic (supporting MDC, MMC, arredondar, truncar, √, mod,
 * PT-BR decimals, Unicode operators, superscripts, and standalone % values).
 */
export function evaluateErrorRouteExpression(route: string): RouteEvalResult {
  const trimmed = route.trim();
  if (!trimmed) {
    throw new MathDomainError('EXPRESSAO_INVALIDA', 'Rota de erro vazia.');
  }

  // Strip optional trailing " = <result>" explanation only if NOT present;
  // we require pure executable expressions (never accept arbitrary prose)
  let expr = normalizeMathText(trimmed);

  // Handle standalone percentage like "60%" or "20,5%"
  const standalonePct = expr.match(/^([+-]?\d+(?:[.,]\d+)?)\s*%$/);
  if (standalonePct) {
    const val = Rational.fromDecimalString(standalonePct[1].replace(',', '.')).div(new Rational(100));
    return { value: val, hadPercentSuffix: true };
  }

  // Iteratively evaluate innermost function calls: MDC, MMC, arredondar, truncar, √
  let safety = 0;
  while (safety < 30) {
    safety++;
    const step = replaceInnermostCall(expr, /(?:MDC|MMC|arredondar|truncar|√)/, (fnName, args) => {
      const lower = fnName.toLowerCase();
      if (lower === 'mdc' || lower === 'mmc') {
        if (args.length !== 2) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', `${fnName} requer exatamente 2 argumentos.`);
        }
        const a = evalSimpleArithOrMod(args[0]);
        const b = evalSimpleArithOrMod(args[1]);
        if (!a.isInteger() || !b.isInteger()) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', `${fnName} requer argumentos inteiros.`);
        }
        const res = lower === 'mdc' ? gcd(Number(a.num), Number(b.num)) : lcm(Number(a.num), Number(b.num));
        return String(res);
      }
      if (lower === 'arredondar' || lower === 'truncar') {
        if (args.length !== 2) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', `${fnName} requer exatamente 2 argumentos.`);
        }
        const val = evalSimpleArithOrMod(args[0]);
        const dec = evalSimpleArithOrMod(args[1]);
        if (!dec.isInteger() || dec.num < 0n || dec.num > 6n) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', `Precisão inválida em ${fnName}.`);
        }
        const places = Number(dec.num);
        if (lower === 'arredondar') {
          const rounded = Rational.fromDecimalString(val.toDecimalPT(places, false));
          return rounded.toFractionString();
        }
        const factor = 10n ** BigInt(places);
        const truncNum = (val.num * factor) / val.den;
        return new Rational(truncNum, factor).toFractionString();
      }
      if (fnName === '√') {
        if (args.length !== 1) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', '√ requer 1 argumento.');
        }
        const inner = evalSimpleArithOrMod(args[0]);
        if (!inner.isInteger() || inner.num < 0n) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', '√ requer inteiro não negativo.');
        }
        const root = exactIntSqrt(inner.num);
        if (root === null) {
          throw new MathDomainError('EXPRESSAO_INVALIDA', 'Radicando não é quadrado perfeito.');
        }
        return root.toString();
      }
      throw new MathDomainError('EXPRESSAO_INVALIDA', `Função desconhecida: ${fnName}`);
    });
    expr = step.expr;
    if (!step.replaced) break;
  }

  const value = evalSimpleArithOrMod(expr);
  return { value, hadPercentSuffix: false };
}

interface ComputedDistractorModel {
  expectedValue: Rational;
  unit: string;
  /** Whether simulatedErrorRoute evaluates to percentage points (e.g. 96 for 96%) while option is parsed as 96/100 */
  routeIsPercentPoints?: boolean;
  /** Whether displayed option value is formatted as percentage (e.g. "Redução de 25%") */
  optionIsPercent?: boolean;
  displayDecimals: number;
  diagnosisPattern: RegExp;
  pedagogicalLabel: string;
}

function parseSignedPowersFromExpr(expr: string): {
  b1: number;
  e1: number;
  b2: number;
  e2: number;
  b3: number;
  div3: number;
  e4: number;
} | null {
  const m = normalizeMathText(expr)
    .replace(/\s+/g, '')
    .match(/^-(\d+)\^(\d+)-\(-(\d+)\)\^(\d+)\+\(-(\d+)\)\^2\/\((-?\d+)\)-\(-1\)\^(\d+)$/);
  if (!m) return null;
  return {
    b1: Number(m[1]),
    e1: Number(m[2]),
    b2: Number(m[3]),
    e2: Number(m[4]),
    b3: Number(m[5]),
    div3: Number(m[6]),
    e4: Number(m[7]),
  };
}

function parseAbsNestedFromExpr(expr: string): {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
} | null {
  const m = normalizeMathText(expr)
    .replace(/\s+/g, '')
    .match(/^-\|(\d+)-\|(-\d+)\|\|\+\|(-\d+)-(\d+)\|-\|(\d+)-(\d+)\|$/);
  if (!m) return null;
  return {
    a: Number(m[1]),
    b: Number(m[2]),
    c: Number(m[3]),
    d: Number(m[4]),
    e: Number(m[5]),
    f: Number(m[6]),
  };
}

/**
 * Executable mathematical model registry for ALL distractor error codes across all 18 templates.
 * Computes the exact wrong value independently from `spec` + `errorCode` and provides the
 * required semantic grounding pattern for `errorDiagnosis`.
 */
function executeDistractorErrorModel(
  spec: ProblemSpec,
  errorCode: string,
  params: Record<string, number | string | boolean>
): ComputedDistractorModel | null {
  switch (spec.kind) {
    case 'pct_chain': {
      const f1 = new Rational(100 + spec.pct1, 100);
      const f3 = new Rational(100 - spec.pct3, 100);
      if (errorCode === 'ERR-PCT-LINEAR') {
        return {
          expectedValue: new Rational(spec.pct1 - spec.pct2 - spec.pct3, 100),
          unit: 'ratio',
          optionIsPercent: true,
          displayDecimals: 2,
          diagnosisPattern: /(algebricamente|mudan[çc]a\s+de\s+base|taxas|percentu)/i,
          pedagogicalLabel: 'Soma algébrica linear das taxas sobre base fixa',
        };
      }
      if (errorCode === 'ERR-PCT-QUEDAS-SOMADAS') {
        return {
          expectedValue: f1.mul(new Rational(100 - (spec.pct2 + spec.pct3), 100)).sub(new Rational(1)),
          unit: 'ratio',
          optionIsPercent: true,
          displayDecimals: 2,
          diagnosisPattern: /(redu[çc][õo]es|queda\s+[úu]nica|1º\s+m[êe]s)/i,
          pedagogicalLabel: 'Linearização das duas reduções consecutivas em queda única',
        };
      }
      if (errorCode === 'ERR-PCT-SUB-DIRETA') {
        return {
          expectedValue: f1.sub(new Rational(spec.pct2, 100)).mul(f3).sub(new Rational(1)),
          unit: 'ratio',
          optionIsPercent: true,
          displayDecimals: 2,
          diagnosisPattern: /(pontos?\s+percentu|multiplicar\s+por\s+\d)/i,
          pedagogicalLabel: 'Subtração direta de pontos percentuais na segunda etapa',
        };
      }
      return null;
    }

    case 'pct_reverse_recovery': {
      const d = spec.discountPct;
      if (errorCode === 'ERR-PCT-SIMETRIA') {
        return {
          expectedValue: new Rational(d, 100),
          unit: 'ratio',
          optionIsPercent: true,
          displayDecimals: 2,
          diagnosisPattern: /(desconto|pre[çc]o\s+reduzido|simetri|desfaz)/i,
          pedagogicalLabel: 'Viés de simetria percentual (−d% desfeito por +d%)',
        };
      }
      if (errorCode === 'ERR-PCT-PRODUTO') {
        return {
          expectedValue: new Rational(d * (100 - d), 10000),
          unit: 'ratio',
          routeIsPercentPoints: true,
          optionIsPercent: true,
          displayDecimals: 2,
          diagnosisPattern: /(fator\s+restante|%\s+pelo\s+fator|vez\s+de\s+dividir\s+por\s+ele)/i,
          pedagogicalLabel: 'Multiplicação da taxa pelo fator restante em vez de divisão',
        };
      }
      if (errorCode === 'ERR-PCT-COMPOSTO-DIRETO') {
        return {
          expectedValue: new Rational(d * (100 + d), 10000),
          unit: 'ratio',
          routeIsPercentPoints: true,
          optionIsPercent: true,
          displayDecimals: 2,
          diagnosisPattern: /(%\s+aumentado|1\/\(1|acr[ée]scimo\s+compost)/i,
          pedagogicalLabel: 'Acréscimo composto aproximado d·(1 + d/100)',
        };
      }
      return null;
    }

    case 'frac_remainder_total': {
      const f1 = new Rational(spec.num1, spec.den1);
      const rem1 = new Rational(1).sub(f1);
      const f2 = new Rational(spec.num2, spec.den2);
      const f2OfTotal = rem1.mul(f2);
      const unit = spec.unitLabel.toLowerCase();
      if (errorCode === 'ERR-FRAC-BASE-TOT') {
        const den = new Rational(1).sub(f1).sub(f2);
        if (den.isZero()) return null;
        return {
          expectedValue: new Rational(spec.remainingUnits).div(den),
          unit,
          displayDecimals: 2,
          diagnosisPattern: /(total\s+inteiro|sobre\s+o\s+restante|mesma\s+base)/i,
          pedagogicalLabel: 'Subtração da segunda fração diretamente sobre o todo inicial',
        };
      }
      if (errorCode === 'ERR-FRAC-OMITE-ETAPA2') {
        return {
          expectedValue: new Rational(spec.remainingUnits).div(rem1),
          unit,
          displayDecimals: 2,
          diagnosisPattern: /(primeira\s+etapa|restante\s+da\s+primeira)/i,
          pedagogicalLabel: 'Omissão da segunda etapa fracionária',
        };
      }
      if (errorCode === 'ERR-FRAC-TROCA-CONCLUIDO') {
        return {
          expectedValue: new Rational(spec.remainingUnits).div(f2OfTotal),
          unit,
          displayDecimals: 2,
          diagnosisPattern: /(fra[çc][ãa]o\s+executada|2ª\s+etapa|fra[çc][ãa]o\s+que\s+faltava)/i,
          pedagogicalLabel: 'Troca da fração restante pela fração executada na 2ª etapa',
        };
      }
      return null;
    }

    case 'compound_frac_div': {
      const numVal = new Rational(spec.aNum, spec.aDen).sub(new Rational(spec.bNum, spec.bDen));
      const denVal = new Rational(spec.cNum, spec.cDen).sub(new Rational(spec.dNum, spec.dDen));
      if (errorCode === 'ERR-FRAC-SEM-INVERSAO') {
        return {
          expectedValue: numVal.mul(denVal),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(sem\s+inverter\s+o\s+divisor|sem\s+inverter)/i,
          pedagogicalLabel: 'Multiplicação direta das frações sem inverter o divisor',
        };
      }
      if (errorCode === 'ERR-FRAC-INV-PRIMEIRA') {
        if (numVal.isZero()) return null;
        return {
          expectedValue: new Rational(1).div(numVal).mul(denVal),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(inverteu\s+o\s+dividendo|vez\s+do\s+divisor)/i,
          pedagogicalLabel: 'Inversão do dividendo em vez do divisor',
        };
      }
      if (errorCode === 'ERR-FRAC-SUB-LINEAR') {
        const d1 = spec.aDen - spec.bDen;
        const d2 = spec.cDen - spec.dDen;
        if (d1 === 0 || d2 === 0 || spec.cNum - spec.dNum === 0) return null;
        return {
          expectedValue: new Rational(spec.aNum - spec.bNum, d1).div(
            new Rational(spec.cNum - spec.dNum, d2)
          ),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(numeradores.*denominadores|denominadores\s+entre\s+si)/i,
          pedagogicalLabel: 'Subtração linear termo a termo de numeradores e denominadores',
        };
      }
      return null;
    }

    case 'expr_ast': {
      const exact = evaluateExactExpression(spec.expression);
      if (spec.trapKind === 'signed_powers') {
        const parsed = parseSignedPowersFromExpr(spec.expression);
        if (!parsed) return null;
        const t2 = parsed.b2 ** parsed.e2;
        if (errorCode === 'ERR-POT-SINAL-EXT') {
          return {
            expectedValue: exact.add(new Rational(2 * parsed.b1 ** parsed.e1)),
            unit: 'ratio',
            displayDecimals: 2,
            diagnosisPattern: /(interpretou\s+[−-]\d|pot[êe]ncia|sinal\s+negativo\s+externo)/i,
            pedagogicalLabel: 'Tratar −b^e como (−b)^e positivo',
          };
        }
        if (errorCode === 'ERR-DUPLA-NEG-POT') {
          return {
            expectedValue: exact.sub(new Rational(2 * t2)),
            unit: 'ratio',
            displayDecimals: 2,
            diagnosisPattern: /(resultado\s+negativo|invers[ãa]o\s+da\s+subtra[çc][ãa]o|dupla\s+nega[çc][ãa]o)/i,
            pedagogicalLabel: 'Omissão da dupla negação em −(−b)³',
          };
        }
        if (errorCode === 'ERR-EXP-IMPAR') {
          return {
            expectedValue: exact.sub(new Rational(2)),
            unit: 'ratio',
            displayDecimals: 2,
            diagnosisPattern: /(expoente\s+[íi]mpar|confundindo\s+expoente|\(−1\)|\(-1\))/i,
            pedagogicalLabel: 'Avaliação de (−1)^ímpar como +1',
          };
        }
      }
      if (spec.trapKind === 'abs_nested') {
        const parsed = parseAbsNestedFromExpr(spec.expression);
        if (!parsed) return null;
        const inner1 = Math.abs(parsed.a - Math.abs(parsed.b));
        const term2 = Math.abs(parsed.c - parsed.d);
        const term3 = Math.abs(parsed.e - parsed.f);
        if (errorCode === 'ERR-ABS-SINAL-EXT') {
          return {
            expectedValue: new Rational(inner1 + term2 - term3),
            unit: 'ratio',
            displayDecimals: 2,
            diagnosisPattern: /(sinal\s+negativo\s+externo|primeiro\s+m[óo]dulo|externo\s+ao)/i,
            pedagogicalLabel: 'Eliminação do sinal negativo externo ao módulo',
          };
        }
        if (errorCode === 'ERR-ABS-DUPLA-NEG') {
          return {
            expectedValue: new Rational(-(parsed.a + Math.abs(parsed.b)) + term2 - term3),
            unit: 'ratio',
            displayDecimals: 2,
            diagnosisPattern: /(atrav[ée]s\s+das\s+barras|barras\s+de\s+m[óo]dulo|regra\s+de\s+sinal)/i,
            pedagogicalLabel: 'Aplicação de dupla negação atravessando barras de módulo',
          };
        }
        if (errorCode === 'ERR-ABS-TROCA-SUB') {
          return {
            expectedValue: new Rational(-inner1 + term2 + term3),
            unit: 'ratio',
            displayDecimals: 2,
            diagnosisPattern: /(subtra[çc][ãa]o\s+externa|transformou\s+[−-]\|)/i,
            pedagogicalLabel: 'Conversão da subtração externa −|e − f| em adição',
          };
        }
      }
      return null;
    }

    case 'radical_pythagorean_expr': {
      const h1 = Number(exactIntSqrt(BigInt(spec.a * spec.a + spec.b * spec.b)) ?? 0n);
      const h2 = Number(exactIntSqrt(BigInt(spec.c * spec.c - spec.d * spec.d)) ?? 0n);
      if (errorCode === 'ERR-RAIZ-DISTRIB-AMBOS') {
        return {
          expectedValue: new Rational(spec.a + spec.b - (spec.c - spec.d)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(cancelou\s+a\s+raiz|raiz\s+com\s+os\s+quadrados|distributiv)/i,
          pedagogicalLabel: 'Distributividade inválida da raiz nos dois radicais',
        };
      }
      if (errorCode === 'ERR-RAIZ-DISTRIB-SOMA') {
        return {
          expectedValue: new Rational(spec.a + spec.b - h2),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(√\(|segundo\s+radical|soma\s+sob\s+o\s+radical)/i,
          pedagogicalLabel: 'Distributividade inválida apenas na soma sob o radical',
        };
      }
      if (errorCode === 'ERR-RAIZ-DISTRIB-DIF') {
        return {
          expectedValue: new Rational(h1 - (spec.c - spec.d)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(√\(|primeiro\s+radical|subtra[çc][ãa]o\s+sob\s+o\s+radical)/i,
          pedagogicalLabel: 'Distributividade inválida apenas na diferença sob o radical',
        };
      }
      return null;
    }

    case 'signed_temp_delta': {
      if (errorCode === 'ERR-INT-DIF-MOD') {
        return {
          expectedValue: new Rational(Math.abs(spec.endTemp - Math.abs(spec.startTemp)), spec.hours),
          unit: '°c/h',
          displayDecimals: 2,
          diagnosisPattern: /(subtraiu\s+os\s+m[óo]dulos|m[óo]dulos\s*\()/i,
          pedagogicalLabel: 'Subtração dos módulos das temperaturas em vez de ΔT algébrico',
        };
      }
      if (errorCode === 'ERR-OMITE-TAXA') {
        return {
          expectedValue: new Rational(spec.endTemp - spec.startTemp),
          unit: '°c/h',
          displayDecimals: 2,
          diagnosisPattern: /(varia[çc][ãa]o\s+total\s+de\s+temperatura|sem\s+dividir\s+por\s+\d+\s+horas)/i,
          pedagogicalLabel: 'Omissão da divisão pelo intervalo de horas',
        };
      }
      if (errorCode === 'ERR-IGNORA-NEGATIVO') {
        return {
          expectedValue: new Rational(spec.endTemp, spec.hours),
          unit: '°c/h',
          displayDecimals: 2,
          diagnosisPattern: /(temperatura\s+final|abaixo\s+de\s+0\s*°C)/i,
          pedagogicalLabel: 'Divisão apenas da temperatura final ignorando o trecho negativo',
        };
      }
      return null;
    }

    case 'weighted_mean': {
      const m1 = new Rational(spec.mean1Num, spec.mean1Den);
      const m2 = new Rational(spec.mean2Num, spec.mean2Den);
      const n1 = new Rational(spec.n1);
      const n2 = new Rational(spec.n2);
      const tot = n1.add(n2);
      if (errorCode === 'ERR-MEDIA-SIMPLES') {
        return {
          expectedValue: m1.add(m2).div(new Rational(2)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(m[ée]dia\s+aritm[ée]tica\s+simples|ignorando\s+os\s+pesos)/i,
          pedagogicalLabel: 'Média aritmética simples ignorando pesos dos grupos',
        };
      }
      if (errorCode === 'ERR-PESOS-INVERTIDOS') {
        return {
          expectedValue: n2.mul(m1).add(n1.mul(m2)).div(tot),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(inverteu\s+os\s+pesos|pesos\s+das\s+turmas)/i,
          pedagogicalLabel: 'Inversão dos pesos entre as duas turmas',
        };
      }
      if (errorCode === 'ERR-RAZAO-PESOS') {
        return {
          expectedValue: m1.add(m2.mul(new Rational(2))).div(new Rational(3)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(aproximou\s+a\s+raz[ãa]o|raz[ãa]o.*como\s+1:2)/i,
          pedagogicalLabel: 'Aproximação incorreta da razão entre os pesos (1:2)',
        };
      }
      return null;
    }

    case 'mean_removal': {
      const remSum = new Rational(spec.countInitial * spec.meanInitial - spec.removedValue);
      if (errorCode === 'ERR-MEDIA-DEN-FIXO') {
        return {
          expectedValue: remSum.div(new Rational(spec.countInitial)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(total\s+antigo|denominador\s+original|soma\s+total.*dividiu)/i,
          pedagogicalLabel: 'Manutenção do denominador original n após remoção',
        };
      }
      if (errorCode === 'ERR-DESVIO-POR-N') {
        return {
          expectedValue: new Rational(spec.meanInitial).sub(
            new Rational(spec.removedValue - spec.meanInitial, spec.countInitial)
          ),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(distribuiu\s+o\s+excesso|itens\s+originais.*restantes|desvio.*por\s+n)/i,
          pedagogicalLabel: 'Distribuição do desvio por n em vez de n − 1',
        };
      }
      if (errorCode === 'ERR-SENTIDO-REMOCAO') {
        return {
          expectedValue: new Rational(spec.meanInitial).add(
            new Rational(spec.removedValue - spec.meanInitial, spec.countInitial - 1)
          ),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(m[ée]dia.*vez\s+de\s+subtrair|valor\s+acima\s+da\s+m[ée]dia|efeito\s+de\s+remover)/i,
          pedagogicalLabel: 'Inversão do sentido de variação ao remover valor acima da média',
        };
      }
      return null;
    }

    case 'avg_speed_unequal': {
      if (errorCode === 'ERR-VEL-ARITMETICA') {
        return {
          expectedValue: new Rational(spec.speed1 + spec.speed2, 2),
          unit: 'km/h',
          displayDecimals: 2,
          diagnosisPattern: /(m[ée]dia\s+aritm[ée]tica\s+simples\s+das\s+velocidades|dura[çc][õo]es\s+diferentes)/i,
          pedagogicalLabel: 'Média aritmética simples das velocidades',
        };
      }
      if (errorCode === 'ERR-VEL-HARMONICA') {
        return {
          expectedValue: new Rational(2 * spec.speed1 * spec.speed2, spec.speed1 + spec.speed2),
          unit: 'km/h',
          displayDecimals: 2,
          diagnosisPattern: /(m[ée]dia\s+harm[ôo]nica|trechos\s+iguais)/i,
          pedagogicalLabel: 'Aplicação mecânica da média harmônica em trechos desiguais',
        };
      }
      if (errorCode === 'ERR-VEL-POND-DIST') {
        return {
          expectedValue: new Rational(
            spec.dist1 * spec.speed1 + spec.dist2 * spec.speed2,
            spec.dist1 + spec.dist2
          ),
          unit: 'km/h',
          displayDecimals: 2,
          diagnosisPattern: /(ponderou\s+as\s+velocidades\s+pelas\s+dist[âa]ncias|dist[âa]ncias.*tempos)/i,
          pedagogicalLabel: 'Ponderação das velocidades pelas distâncias em vez dos tempos',
        };
      }
      return null;
    }

    case 'lcm_common_remainder': {
      const m = lcm(spec.d1, spec.d2);
      let mult = 0;
      for (let k = 1; k * m + spec.rem < spec.maxBound; k++) {
        if (k * m + spec.rem > spec.minBound) {
          mult = k * m;
          break;
        }
      }
      if (mult === 0) return null;
      if (errorCode === 'ERR-MMC-SEM-RESTO') {
        return {
          expectedValue: new Rational(mult),
          unit: 'livros',
          displayDecimals: 2,
          diagnosisPattern: /(m[úu]ltiplo\s+do\s+MMC|esqueceu\s+de\s+somar\s+o\s+resto)/i,
          pedagogicalLabel: 'Omissão da soma do resto comum ao múltiplo do MMC',
        };
      }
      if (errorCode === 'ERR-MMC-SUB-RESTO') {
        return {
          expectedValue: new Rational(mult - spec.rem),
          unit: 'livros',
          displayDecimals: 2,
          diagnosisPattern: /(subtraiu\s+o\s+resto|m[úu]ltiplo\s+do\s+MMC.*som[áa]-lo)/i,
          pedagogicalLabel: 'Subtração do resto em vez de soma ao múltiplo do MMC',
        };
      }
      if (errorCode === 'ERR-MMC-SOMA-DIV') {
        const multSum = Number(params.multSum);
        if (!Number.isInteger(multSum) || multSum <= 0) return null;
        return {
          expectedValue: new Rational(multSum * (spec.d1 + spec.d2) + spec.rem),
          unit: 'livros',
          displayDecimals: 2,
          diagnosisPattern: /(m[úu]ltiplos\s+da\s+soma|vez\s+do\s+MMC)/i,
          pedagogicalLabel: 'Uso de múltiplos da soma dos divisores em vez do MMC',
        };
      }
      return null;
    }

    case 'gcd_kits_items_per_kit': {
      const g = gcd(spec.qty1, spec.qty2);
      const l = lcm(spec.qty1, spec.qty2);
      const exactItems = spec.qty1 / g + spec.qty2 / g;
      if (errorCode === 'ERR-MDC-CONTA-GRUPOS') {
        return {
          expectedValue: new Rational(g),
          unit: 'itens',
          displayDecimals: 2,
          diagnosisPattern: /(pr[óo]prio\s+MDC|n[úu]mero\s+de\s+kits.*itens\s+por\s+kit)/i,
          pedagogicalLabel: 'Responder o número de kits (MDC) em vez de itens por kit',
        };
      }
      if (errorCode === 'ERR-DIV-NAO-MAX') {
        return {
          expectedValue: new Rational(exactItems * 2),
          unit: 'itens',
          displayDecimals: 2,
          diagnosisPattern: /(divisor\s+comum\s+n[ãa]o\s+m[áa]ximo|dobrando\s+o\s+tamanho\s+de\s+cada\s+kit)/i,
          pedagogicalLabel: 'Uso de divisor comum não máximo (MDC/2)',
        };
      }
      if (errorCode === 'ERR-TROCA-MDC-MMC') {
        return {
          expectedValue: new Rational(l),
          unit: 'itens',
          displayDecimals: 2,
          diagnosisPattern: /(MMC.*lugar\s+do\s+MDC)/i,
          pedagogicalLabel: 'Troca do MDC pelo MMC',
        };
      }
      return null;
    }

    case 'modular_linear': {
      const raw = spec.coef * spec.rem + spec.offset;
      if (errorCode === 'ERR-MOD-RESTO-NEG') {
        return {
          expectedValue: new Rational(raw),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(resultado\s+negativo.*como\s+resto|violando\s+0\s*≤)/i,
          pedagogicalLabel: 'Aceitação de resto negativo fora de [0, d − 1]',
        };
      }
      if (errorCode === 'ERR-MOD-ABS') {
        return {
          expectedValue: new Rational(Math.abs(raw)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(tomou\s+o\s+m[óo]dulo|vez\s+de\s+somar\s+o\s+divisor)/i,
          pedagogicalLabel: 'Uso do valor absoluto do resto negativo em vez de somar o divisor',
        };
      }
      if (errorCode === 'ERR-MOD-SINAL-OFFSET') {
        return {
          expectedValue: new Rational(euclideanMod(spec.coef * spec.rem - spec.offset, spec.divisor)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(vez\s+de\s+subtrair\s+ao\s+avaliar|\bmod\s+\d+)/i,
          pedagogicalLabel: 'Inversão do sinal do termo constante na expressão modular',
        };
      }
      return null;
    }

    case 'divisibility_min_addition': {
      const m = lcm(spec.div1, spec.div2);
      const r = euclideanMod(spec.baseNumber, m);
      const p = spec.div1 * spec.div2;
      const maxD = Math.max(spec.div1, spec.div2);
      if (errorCode === 'ERR-DIV-RESTO-DIRETO') {
        return {
          expectedValue: new Rational(r),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(respondeu\s+o\s+resto|complemento.*deve\s+ser\s+somado)/i,
          pedagogicalLabel: 'Responder o resto em vez do complemento até o próximo múltiplo',
        };
      }
      if (errorCode === 'ERR-DIV-PRODUTO') {
        return {
          expectedValue: new Rational(p - euclideanMod(spec.baseNumber, p)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(usou\s+o\s+produto.*lugar\s+do\s+MMC)/i,
          pedagogicalLabel: 'Uso do produto d₁·d₂ em vez do MMC(d₁, d₂)',
        };
      }
      if (errorCode === 'ERR-DIV-APENAS-MAIOR') {
        return {
          expectedValue: new Rational(maxD - euclideanMod(spec.baseNumber, maxD)),
          unit: 'ratio',
          displayDecimals: 2,
          diagnosisPattern: /(divisibilidade\s+por\s+\d+,\s*ignorando)/i,
          pedagogicalLabel: 'Verificação de divisibilidade apenas pelo maior divisor',
        };
      }
      return null;
    }

    case 'ratio_shift_add_second': {
      const alc = new Rational(spec.totalInitial * spec.r1A, spec.r1A + spec.r1B);
      const wat = new Rational(spec.totalInitial * spec.r1B, spec.r1A + spec.r1B);
      const targetWat = alc.mul(new Rational(spec.r2B, spec.r2A));
      if (errorCode === 'ERR-RAZAO-VOL-FINAL') {
        return {
          expectedValue: targetWat,
          unit: 'litros',
          displayDecimals: 2,
          diagnosisPattern: /(volume\s+final\s+total\s+de\s+[áa]gua|vez\s+do\s+acr[ée]scimo)/i,
          pedagogicalLabel: 'Responder o volume final de água em vez do acréscimo',
        };
      }
      if (errorCode === 'ERR-RAZAO-COMP-FIXO') {
        return {
          expectedValue: alc,
          unit: 'litros',
          displayDecimals: 2,
          diagnosisPattern: /(volume\s+invariante\s+de\s+[áa]lcool|confundiu.*invariante)/i,
          pedagogicalLabel: 'Confusão entre o componente invariante e a quantidade adicionada',
        };
      }
      if (errorCode === 'ERR-RAZAO-TOTAL-FIXO') {
        return {
          expectedValue: new Rational(spec.totalInitial * spec.r2B, spec.r2A + spec.r2B)
            .sub(wat)
            .abs(),
          unit: 'litros',
          displayDecimals: 2,
          diagnosisPattern: /(volume\s+total\s+fixo|total\s+fixo\s+de\s+\d+)/i,
          pedagogicalLabel: 'Suposição falsa de volume total constante após adição',
        };
      }
      return null;
    }

    case 'inverse_prop_work': {
      const remWork = new Rational(
        spec.initialWorkers * (spec.plannedDays - spec.daysWorkedBeforeChange)
      );
      const newTeam = new Rational(spec.initialWorkers + spec.workersAdded);
      const remDays = remWork.div(newTeam);
      if (errorCode === 'ERR-PROP-SO-RESTANTE') {
        return {
          expectedValue: remDays,
          unit: 'dias',
          displayDecimals: 2,
          diagnosisPattern: /(restantes\s+ap[óo]s\s+o\s+refor[çc]o|esquece.*dias\s+iniciais)/i,
          pedagogicalLabel: 'Responder apenas os dias restantes omitindo os dias iniciais',
        };
      }
      if (errorCode === 'ERR-PROP-IGNORA-INICIO') {
        return {
          expectedValue: new Rational(spec.initialWorkers * spec.plannedDays).div(newTeam),
          unit: 'dias',
          displayDecimals: 2,
          diagnosisPattern: /(prazo\s+inteiro|desde\s+o\s+1º\s+dia)/i,
          pedagogicalLabel: 'Recálculo sobre o prazo total ignorando trabalho já concluído',
        };
      }
      if (errorCode === 'ERR-PROP-DIRETA') {
        return {
          expectedValue: new Rational(spec.daysWorkedBeforeChange).add(
            new Rational(spec.plannedDays - spec.daysWorkedBeforeChange)
              .mul(newTeam)
              .div(new Rational(spec.initialWorkers))
          ),
          unit: 'dias',
          displayDecimals: 2,
          diagnosisPattern: /(proporcionalidade\s+direta|mais\s+m[áa]quinas.*mais\s+dias)/i,
          pedagogicalLabel: 'Uso de proporcionalidade direta em grandezas inversas',
        };
      }
      return null;
    }

    case 'decimal_unit_rounding': {
      const unitExact = new Rational(spec.basePriceNum, spec.basePriceDen * spec.baseQty);
      const unitRounded = Rational.fromDecimalString(
        unitExact.toDecimalPT(spec.decimalPlaces, false)
      );
      const exact = unitExact.mul(new Rational(spec.targetQty));
      const exactRounded = Rational.fromDecimalString(exact.toDecimalPT(spec.decimalPlaces, false));
      const primaryErr = unitRounded.mul(new Rational(spec.targetQty));
      const primaryUnit = primaryErr.equals(exactRounded)
        ? unitRounded.add(new Rational(1, 100))
        : unitRounded;
      const altUnit = primaryUnit.gt(unitExact)
        ? primaryUnit.sub(new Rational(1, 100))
        : primaryUnit.add(new Rational(1, 100));
      const factor = 10n ** BigInt(spec.decimalPlaces);
      const truncFinal = new Rational((exact.num * factor) / exact.den, factor);

      if (errorCode === 'ERR-DEC-ARRED-PREM') {
        return {
          expectedValue: primaryUnit.mul(new Rational(spec.targetQty)),
          unit: 'BRL',
          displayDecimals: spec.decimalPlaces,
          diagnosisPattern: /(arredondou\s+o\s+pre[çc]o\s+unit[áa]rio\s+prematuramente)/i,
          pedagogicalLabel: 'Arredondamento prematuro do valor unitário antes da multiplicação',
        };
      }
      if (errorCode === 'ERR-DEC-TRUNC-UNIT') {
        return {
          expectedValue: altUnit.mul(new Rational(spec.targetQty)),
          unit: 'BRL',
          displayDecimals: spec.decimalPlaces,
          diagnosisPattern: /(ajustou\s+o\s+pre[çc]o\s+unit[áa]rio|pre[çc]o\s+unit[áa]rio.*antes\s+de\s+multiplicar)/i,
          pedagogicalLabel: 'Truncamento/ajuste alternativo do preço unitário intermediário',
        };
      }
      if (errorCode === 'ERR-DEC-TRUNC-FINAL') {
        return {
          expectedValue: truncFinal,
          unit: 'BRL',
          displayDecimals: spec.decimalPlaces,
          diagnosisPattern: /(truncou\s+a\s+d[íi]zima\s+final|regra\s+de\s+arredondamento)/i,
          pedagogicalLabel: 'Truncamento da dízima final ignorando regra de arredondamento',
        };
      }
      return null;
    }
  }
}

function matchesExactOrDisplayed(
  parsedValue: Rational,
  computedValue: Rational,
  displayDecimals: number,
  isPercentRatio: boolean
): boolean {
  if (parsedValue.equals(computedValue)) return true;
  if (isPercentRatio) {
    const pctRounded = Rational.fromDecimalString(
      computedValue.mul(new Rational(100)).toDecimalPT(displayDecimals, false)
    ).div(new Rational(100));
    return parsedValue.equals(pctRounded);
  }
  const rounded = Rational.fromDecimalString(computedValue.toDecimalPT(displayDecimals, false));
  return parsedValue.equals(rounded);
}

function extractRationalTokens(text: string, out: Set<string>): void {
  const matches = normalizeMathText(text).match(/\d+(?:[.,]\d+)?/g);
  if (!matches) return;
  for (const m of matches) {
    try {
      out.add(Rational.fromDecimalString(m.replace(',', '.')).toFractionString());
    } catch {
      // Ignore malformed numeric tokens
    }
  }
}

function collectProblemNumbers(value: unknown, out: Set<string>): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    try {
      out.add(Rational.fromDecimalString(String(Math.abs(value))).toFractionString());
    } catch {
      // Ignore non-finite
    }
  } else if (typeof value === 'string') {
    extractRationalTokens(value, out);
  } else if (Array.isArray(value)) {
    for (const item of value) collectProblemNumbers(item, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectProblemNumbers(v, out);
  }
}

/**
 * Validates EVERY distractor option mathematically and pedagogically:
 *  1. Executes the conceptual error model independently from `spec` + `errorCode`
 *  2. Executes `opt.simulatedErrorRoute` independently (no eval, pure Rational AST)
 *  3. Verifies exact value & unit match between model, route, and displayed option text
 *  4. Verifies numeric grounding of `simulatedErrorRoute` in the problem parameters/derivations
 *  5. Verifies strict distinctness from the correct answer and uniqueness of `errorCode`
 *  6. Verifies semantic grounding of `errorDiagnosis` + presence of `errorStage` & `whyPlausible`
 */
export function validateAllDistractors(
  question: MathQuestion,
  independentCorrectRational: Rational | null,
  independentCorrectUnit: string
): DistractorAuditSummary {
  const distractors = question.options.filter((o) => !o.isCorrect);
  const entries: DistractorVerificationEntry[] = [];
  const issues: ValidationIssue[] = [];
  const seenErrorCodes = new Set<string>();
  const problemNumbers = new Set<string>();
  collectProblemNumbers(question.spec, problemNumbers);
  collectProblemNumbers(question.parameters, problemNumbers);
  for (const step of question.stepByStep) {
    extractRationalTokens(step, problemNumbers);
  }

  for (const opt of distractors) {
    const entryIssues: string[] = [];
    const parsedOpt = parseOptionValue(opt.text);

    // Check required pedagogical metadata presence
    const hasBasicMeta =
      opt.generatedByErrorRoute &&
      opt.simulatedErrorRoute.trim().length > 0 &&
      opt.errorCode.trim().length >= 3 &&
      opt.errorStage.trim().length >= 4 &&
      opt.errorDiagnosis.trim().length >= 12 &&
      opt.whyPlausible.trim().length >= 10;

    if (!hasBasicMeta) {
      entryIssues.push(
        `Metadados pedagógicos/rota incompletos na alternativa ${opt.letter} (exigido errorCode, errorStage, errorDiagnosis, whyPlausible e simulatedErrorRoute).`
      );
      issues.push({
        code: 'DISTRATOR_SEM_JUSTIFICATIVA',
        category: 'PROBLEMA_DISTRATOR',
        severity: 'critical',
        criterion: 'C',
        message: `Distrator ${opt.letter} ("${opt.text}") sem justificativa conceitual completa ou sem rota de erro simulada.`,
      });
    }

    // Check errorCode uniqueness across distractors
    if (opt.errorCode.trim().length > 0) {
      if (seenErrorCodes.has(opt.errorCode)) {
        entryIssues.push(`Código de erro duplicado "${opt.errorCode}" entre distratores.`);
        issues.push({
          code: 'CODIGO_ERRO_DUPLICADO',
          category: 'PROBLEMA_DISTRATOR',
          severity: 'critical',
          criterion: 'C',
          message: `Distrator ${opt.letter} reutiliza o código de erro "${opt.errorCode}" de outro distrator.`,
        });
      }
      seenErrorCodes.add(opt.errorCode);
    }

    // Layer 1: Execute independent model-level conceptual error from spec + errorCode
    let model: ComputedDistractorModel | null = null;
    try {
      model = executeDistractorErrorModel(question.spec, opt.errorCode, question.parameters);
    } catch (e) {
      entryIssues.push(
        `Falha ao executar modelo de erro ${opt.errorCode}: ${e instanceof Error ? e.message : String(e)}`
      );
    }

    let modelVerified = false;
    let distinctFromCorrect = true;
    let diagnosisGrounded = false;
    let computedModelValue = 'Não registrado/erro';

    if (!model) {
      entryIssues.push(
        `Código de erro "${opt.errorCode}" não possui modelo matemático executável compatível com spec (${question.spec.kind}).`
      );
      issues.push({
        code: 'DISTRATOR_MODELO_DESCONHECIDO',
        category: 'PROBLEMA_DISTRATOR',
        severity: 'critical',
        criterion: 'C',
        message: `Distrator ${opt.letter} ("${opt.errorCode}") não corresponde a uma rota de erro executável de ${question.spec.kind}.`,
      });
    } else {
      computedModelValue = model.optionIsPercent
        ? `${model.expectedValue.mul(new Rational(100)).toDecimalPT(2, true)}% (${model.expectedValue.toFractionString()})`
        : `${model.expectedValue.toFractionString()}${model.unit !== 'ratio' ? ` ${model.unit}` : ''}`;

      // Check distinctness from true answer
      if (independentCorrectRational !== null) {
        const collides =
          model.expectedValue.equals(independentCorrectRational) &&
          model.unit === independentCorrectUnit;
        if (collides) {
          distinctFromCorrect = false;
          entryIssues.push(
            `A rota de erro ${opt.errorCode} gera valor igual à resposta correta (${independentCorrectRational.toFractionString()}).`
          );
          issues.push({
            code: 'DISTRATOR_COLIDE_CORRETA',
            category: 'PROBLEMA_DISTRATOR',
            severity: 'critical',
            criterion: 'A',
            message: `Distrator ${opt.letter} (${opt.errorCode}) reproduz a própria resposta correta.`,
          });
        }
      }

      // Check displayed option matches model-computed wrong value & unit
      const valueMatchesModel =
        parsedOpt !== null &&
        parsedOpt.unit === model.unit &&
        matchesExactOrDisplayed(
          parsedOpt.rational,
          model.expectedValue,
          model.displayDecimals,
          Boolean(model.optionIsPercent)
        );
      modelVerified = valueMatchesModel && distinctFromCorrect;

      if (!valueMatchesModel) {
        entryIssues.push(
          `Texto "${opt.text}" diverge do valor calculado pelo erro ${opt.errorCode} (${computedModelValue}).`
        );
        issues.push({
          code: 'DISTRATOR_VALOR_DIVERGENTE',
          category: 'PROBLEMA_DISTRATOR',
          severity: 'critical',
          criterion: 'C',
          message: `Distrator ${opt.letter} ("${opt.text}") não corresponde ao valor calculado pela rota conceitual ${opt.errorCode} (${computedModelValue}).`,
        });
      }

      // Layer 3: Semantic grounding of errorDiagnosis against errorCode concept
      diagnosisGrounded = model.diagnosisPattern.test(opt.errorDiagnosis);
      if (!diagnosisGrounded) {
        entryIssues.push(
          `Diagnóstico "${opt.errorDiagnosis}" não corresponde semanticamente ao erro conceitual ${opt.errorCode} (${model.pedagogicalLabel}).`
        );
        issues.push({
          code: 'DIAGNOSTICO_DISTRATOR_INCOMPATIVEL',
          category: 'PROBLEMA_DISTRATOR',
          severity: 'critical',
          criterion: 'C',
          message: `Diagnóstico pedagógico do distrator ${opt.letter} (${opt.errorCode}) não condiz com o erro conceitual esperado (${model.pedagogicalLabel}).`,
        });
      }
    }

    // Layer 2: Independent execution of opt.simulatedErrorRoute
    let routeExecutable = false;
    let routeMatchesOption = false;
    let computedRouteValue = 'Não avaliada';

    if (opt.simulatedErrorRoute.trim().length > 0) {
      try {
        const evalRes = evaluateErrorRouteExpression(opt.simulatedErrorRoute);
        routeExecutable = true;
        // Convert percentage-point routes (e.g. "(60 * (100 + 60)) / 100" = 96 -> 96/100)
        // ONLY when the registered model declares routeIsPercentPoints AND route had no '%' suffix
        const normalizedRouteVal =
          model?.routeIsPercentPoints && !evalRes.hadPercentSuffix
            ? evalRes.value.div(new Rational(100))
            : evalRes.value;

        computedRouteValue = normalizedRouteVal.toFractionString();

        const matchesDisplayed =
          parsedOpt !== null &&
          matchesExactOrDisplayed(
            parsedOpt.rational,
            normalizedRouteVal,
            model?.displayDecimals ?? 2,
            Boolean(model?.optionIsPercent)
          );
        const matchesModel =
          model === null ||
          matchesExactOrDisplayed(
            normalizedRouteVal,
            model.expectedValue,
            model.displayDecimals,
            Boolean(model.optionIsPercent)
          );

        const routeNumbers = new Set<string>();
        extractRationalTokens(opt.simulatedErrorRoute, routeNumbers);
        const routeGroundedInProblem = [...routeNumbers].some((rn) => problemNumbers.has(rn));

        routeMatchesOption = matchesDisplayed && matchesModel && routeGroundedInProblem;
        if (!routeGroundedInProblem) {
          entryIssues.push(
            `simulatedErrorRoute ("${opt.simulatedErrorRoute}") não referencia nenhum parâmetro ou etapa numérica do problema.`
          );
          issues.push({
            code: 'ROTA_ERRO_INCOMPATIVEL',
            category: 'PROBLEMA_DISTRATOR',
            severity: 'critical',
            criterion: 'C',
            message: `Rota simulada do distrator ${opt.letter} ("${opt.simulatedErrorRoute}") é desconectada dos parâmetros numéricos do problema.`,
          });
        } else if (!matchesDisplayed || !matchesModel) {
          entryIssues.push(
            `simulatedErrorRoute ("${opt.simulatedErrorRoute}" => ${computedRouteValue}) diverge da alternativa "${opt.text}" ou do modelo (${computedModelValue}).`
          );
          issues.push({
            code: 'ROTA_ERRO_INCOMPATIVEL',
            category: 'PROBLEMA_DISTRATOR',
            severity: 'critical',
            criterion: 'C',
            message: `Rota simulada do distrator ${opt.letter} ("${opt.simulatedErrorRoute}" = ${computedRouteValue}) não produz o valor da alternativa ("${opt.text}").`,
          });
        }
      } catch (err) {
        computedRouteValue = `Erro: ${err instanceof Error ? err.message : String(err)}`;
        entryIssues.push(
          `simulatedErrorRoute ("${opt.simulatedErrorRoute}") não pôde ser executada pelo avaliador determinístico: ${computedRouteValue}.`
        );
        issues.push({
          code: 'ROTA_ERRO_NAO_EXECUTAVEL',
          category: 'PROBLEMA_DISTRATOR',
          severity: 'critical',
          criterion: 'C',
          message: `Rota simulada do distrator ${opt.letter} ("${opt.simulatedErrorRoute}") não é matematicamente executável.`,
        });
      }
    }

    const passed =
      hasBasicMeta &&
      modelVerified &&
      routeExecutable &&
      routeMatchesOption &&
      diagnosisGrounded &&
      distinctFromCorrect &&
      entryIssues.length === 0;

    entries.push({
      letter: opt.letter,
      errorCode: opt.errorCode,
      optionText: opt.text,
      modelVerified,
      routeExecutable,
      routeMatchesOption,
      diagnosisGrounded,
      distinctFromCorrect,
      computedModelValue,
      computedRouteValue,
      pedagogicalSummary: model?.pedagogicalLabel ?? 'Erro conceitual não registrado',
      passed,
      issues: entryIssues,
    });
  }

  const verifiedCount = entries.filter((e) => e.passed).length;
  const allVerified = distractors.length >= 3 && verifiedCount === distractors.length && issues.length === 0;

  return {
    allVerified,
    verifiedCount,
    totalDistractors: distractors.length,
    entries,
    issues,
    summary: allVerified
      ? `Todos os ${verifiedCount}/${distractors.length} distratores foram reproduzidos e comprovados matematicamente (modelo de erro + execução da rota simulada + diagnóstico coerente).`
      : `${verifiedCount}/${distractors.length} distratores verificados: ${issues.map((i) => i.message).join(' | ')}`,
  };
}
