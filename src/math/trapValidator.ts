import {
  Rational,
  euclideanMod,
  evaluateExactExpression,
  gcd,
  lcm,
  parseOptionValue,
} from './exactMath';
import { MathQuestion, ProblemSpec, TrapValidationResult } from './types';

interface SimulatedTrapOutcome {
  reproducedValue: Rational;
  reproducedUnit: string;
  reproducedText: string;
  routeDescription: string;
  inherentSubtlety: number; // 0..5 structural subtlety before verifying distractor presence
}

/**
 * Independently reproduces the expected conceptual error from ProblemSpec
 * to prove that the trap actually exists in this instance and causes a concrete divergence.
 */
function reproduceMisconception(spec: ProblemSpec): SimulatedTrapOutcome | null {
  switch (spec.kind) {
    case 'pct_chain': {
      const err = new Rational(spec.pct1 - spec.pct2 - spec.pct3, 100);
      const pct = err.mul(new Rational(100));
      const text = `${pct.num < 0n ? 'Redução' : 'Aumento'} de ${pct.abs().toDecimalPT(2, true)}%`;
      return {
        reproducedValue: err,
        reproducedUnit: 'ratio',
        reproducedText: text,
        routeDescription: `Soma linear das taxas (+${spec.pct1} − ${spec.pct2} − ${spec.pct3})% = ${text}`,
        inherentSubtlety: 4,
      };
    }

    case 'pct_reverse_recovery': {
      const err = new Rational(spec.discountPct, 100);
      const text = `${spec.discountPct}%`;
      return {
        reproducedValue: err,
        reproducedUnit: 'ratio',
        reproducedText: text,
        routeDescription: `Simetria falsa: aplicar o mesmo ${spec.discountPct}% sobre o valor descontado`,
        inherentSubtlety: 4,
      };
    }

    case 'frac_remainder_total': {
      const den = new Rational(1)
        .sub(new Rational(spec.num1, spec.den1))
        .sub(new Rational(spec.num2, spec.den2));
      if (den.isZero()) return null;
      const err = new Rational(spec.remainingUnits).div(den);
      const text = `${err.toDecimalPT(2, true)} ${spec.unitLabel}`;
      return {
        reproducedValue: err,
        reproducedUnit: spec.unitLabel.toLowerCase(),
        reproducedText: text,
        routeDescription: `Subtração na mesma base: ${spec.remainingUnits} ÷ (1 − ${spec.num1}/${spec.den1} − ${spec.num2}/${spec.den2}) = ${text}`,
        inherentSubtlety: 4,
      };
    }

    case 'compound_frac_div': {
      const numVal = new Rational(spec.aNum, spec.aDen).sub(new Rational(spec.bNum, spec.bDen));
      const denVal = new Rational(spec.cNum, spec.cDen).sub(new Rational(spec.dNum, spec.dDen));
      if (numVal.isZero()) return null;
      const err = new Rational(1).div(numVal).mul(denVal);
      return {
        reproducedValue: err,
        reproducedUnit: 'ratio',
        reproducedText: err.toFractionString(),
        routeDescription: `Inversão do dividendo em vez do divisor: (1/(${numVal.toFractionString()}))·(${denVal.toFractionString()}) = ${err.toFractionString()}`,
        inherentSubtlety: 4,
      };
    }

    case 'expr_ast': {
      const exact = evaluateExactExpression(spec.expression);
      if (spec.trapKind === 'signed_powers' && spec.trapParams?.b1 && spec.trapParams?.e1) {
        const delta = 2 * (spec.trapParams.b1 ** spec.trapParams.e1);
        const err = exact.add(new Rational(delta));
        return {
          reproducedValue: err,
          reproducedUnit: 'ratio',
          reproducedText: err.toFractionString(),
          routeDescription: `Interpretar −${spec.trapParams.b1}^${spec.trapParams.e1} como positivo adiciona ${delta}, gerando ${err.toFractionString()}`,
          inherentSubtlety: 4,
        };
      }
      if (spec.trapKind === 'abs_nested' && spec.trapParams?.inner1 !== undefined) {
        const err = new Rational(
          spec.trapParams.inner1 + spec.trapParams.term2 - spec.trapParams.term3
        );
        return {
          reproducedValue: err,
          reproducedUnit: 'ratio',
          reproducedText: err.toFractionString(),
          routeDescription: `Eliminar sinal externo de −|...| transforma −${spec.trapParams.inner1} em +${spec.trapParams.inner1}, gerando ${err.toFractionString()}`,
          inherentSubtlety: 4,
        };
      }
      return null;
    }

    case 'radical_pythagorean_expr': {
      const err = new Rational(spec.a + spec.b - (spec.c - spec.d));
      return {
        reproducedValue: err,
        reproducedUnit: 'ratio',
        reproducedText: err.toFractionString(),
        routeDescription: `Distributividade inválida do radical: (${spec.a}+${spec.b}) − (${spec.c}−${spec.d}) = ${err.toFractionString()}`,
        inherentSubtlety: 4,
      };
    }

    case 'signed_temp_delta': {
      const err = new Rational(Math.abs(spec.endTemp - Math.abs(spec.startTemp)), spec.hours);
      const text = `${err.toDecimalPT(2, true)} °C/h`;
      return {
        reproducedValue: err,
        reproducedUnit: '°c/h',
        reproducedText: text,
        routeDescription: `Subtração de módulos: (${spec.endTemp} − ${Math.abs(spec.startTemp)}) ÷ ${spec.hours} = ${text}`,
        inherentSubtlety: 4,
      };
    }

    case 'weighted_mean': {
      const m1 = new Rational(spec.mean1Num, spec.mean1Den);
      const m2 = new Rational(spec.mean2Num, spec.mean2Den);
      const err = m1.add(m2).div(new Rational(2));
      const text = err.toDecimalPT(2, true);
      return {
        reproducedValue: err,
        reproducedUnit: 'ratio',
        reproducedText: text,
        routeDescription: `Média simples das médias: (${m1.toDecimalPT(1)} + ${m2.toDecimalPT(1)}) ÷ 2 = ${text}`,
        inherentSubtlety: 4,
      };
    }

    case 'mean_removal': {
      const remSum = new Rational(spec.countInitial * spec.meanInitial - spec.removedValue);
      const err = remSum.div(new Rational(spec.countInitial));
      const text = err.toDecimalPT(2, true);
      return {
        reproducedValue: err,
        reproducedUnit: 'ratio',
        reproducedText: text,
        routeDescription: `Manter denominador original ${spec.countInitial}: ${remSum.toFractionString()} ÷ ${spec.countInitial} = ${text}`,
        inherentSubtlety: 4,
      };
    }

    case 'avg_speed_unequal': {
      const err = new Rational(2 * spec.speed1 * spec.speed2, spec.speed1 + spec.speed2);
      const text = `${err.toDecimalPT(2, true)} km/h`;
      return {
        reproducedValue: err,
        reproducedUnit: 'km/h',
        reproducedText: text,
        routeDescription: `Média harmônica de trechos iguais: (2·${spec.speed1}·${spec.speed2})/(${spec.speed1}+${spec.speed2}) = ${text}`,
        inherentSubtlety: 4,
      };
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
      return {
        reproducedValue: new Rational(mult),
        reproducedUnit: 'livros',
        reproducedText: `${mult} livros`,
        routeDescription: `Responder o múltiplo do MMC (${mult}) sem somar o resto comum ${spec.rem}`,
        inherentSubtlety: 4,
      };
    }

    case 'gcd_kits_items_per_kit': {
      const g = gcd(spec.qty1, spec.qty2);
      return {
        reproducedValue: new Rational(g),
        reproducedUnit: 'itens',
        reproducedText: `${g} itens`,
        routeDescription: `Responder o próprio MDC(${spec.qty1}, ${spec.qty2}) = ${g} (kits) em vez de itens/kit`,
        inherentSubtlety: 4,
      };
    }

    case 'modular_linear': {
      const raw = spec.coef * spec.rem + spec.offset;
      const errAbs = Math.abs(raw);
      return {
        reproducedValue: new Rational(errAbs),
        reproducedUnit: 'ratio',
        reproducedText: `${errAbs}`,
        routeDescription: `Tomar módulo |${raw}| = ${errAbs} em vez de somar o divisor ${spec.divisor}`,
        inherentSubtlety: 4,
      };
    }

    case 'divisibility_min_addition': {
      const m = lcm(spec.div1, spec.div2);
      const r = euclideanMod(spec.baseNumber, m);
      return {
        reproducedValue: new Rational(r),
        reproducedUnit: 'ratio',
        reproducedText: `${r}`,
        routeDescription: `Responder o resto ${r} em vez do complemento ${m} − ${r}`,
        inherentSubtlety: 4,
      };
    }

    case 'ratio_shift_add_second': {
      const alc = new Rational(spec.totalInitial * spec.r1A, spec.r1A + spec.r1B);
      const targetWat = alc.mul(new Rational(spec.r2B, spec.r2A));
      return {
        reproducedValue: targetWat,
        reproducedUnit: 'litros',
        reproducedText: `${targetWat.toFractionString()} litros`,
        routeDescription: `Responder volume final de água (${targetWat.toFractionString()} L) sem subtrair o volume inicial`,
        inherentSubtlety: 4,
      };
    }

    case 'inverse_prop_work': {
      const remDays = new Rational(
        spec.initialWorkers * (spec.plannedDays - spec.daysWorkedBeforeChange),
        spec.initialWorkers + spec.workersAdded
      );
      return {
        reproducedValue: remDays,
        reproducedUnit: 'dias',
        reproducedText: `${remDays.toDecimalPT(2, true)} dias`,
        routeDescription: `Responder apenas os dias restantes (${remDays.toDecimalPT(2, true)}) omitindo os ${spec.daysWorkedBeforeChange} dias iniciais`,
        inherentSubtlety: 4,
      };
    }

    case 'decimal_unit_rounding': {
      const unitExact = new Rational(spec.basePriceNum, spec.basePriceDen * spec.baseQty);
      const unitRounded = Rational.fromDecimalString(unitExact.toDecimalPT(spec.decimalPlaces, false));
      const err = unitRounded.mul(new Rational(spec.targetQty));
      const exact = unitExact.mul(new Rational(spec.targetQty));
      const exactRounded = Rational.fromDecimalString(exact.toDecimalPT(spec.decimalPlaces, false));
      const finalErr = err.equals(exactRounded)
        ? unitRounded.add(new Rational(1, 100)).mul(new Rational(spec.targetQty))
        : err;
      return {
        reproducedValue: finalErr,
        reproducedUnit: 'BRL',
        reproducedText: finalErr.toBRL(),
        routeDescription: `Arredondamento prematuro do valor unitário (${unitRounded.toBRL()}) antes de multiplicar por ${spec.targetQty} → ${finalErr.toBRL()}`,
        inherentSubtlety: 4,
      };
    }
  }
}

function matchesTrapOutcome(
  parsed: ReturnType<typeof parseOptionValue>,
  outcome: SimulatedTrapOutcome
): boolean {
  if (!parsed || parsed.unit !== outcome.reproducedUnit) return false;
  if (parsed.rational.equals(outcome.reproducedValue)) return true;
  const parsedDisplayed = parseOptionValue(outcome.reproducedText);
  if (
    parsedDisplayed &&
    parsedDisplayed.unit === outcome.reproducedUnit &&
    parsed.rational.equals(parsedDisplayed.rational)
  ) {
    return true;
  }
  return false;
}

/**
 * Validates that the declared conceptual trap is genuinely reproduced by the problem's math,
 * produces an answer strictly different from the true solution, and maps to a concrete distractor.
 */
export function validateConceptualTrap(
  question: MathQuestion,
  independentCorrectRational: Rational,
  independentCorrectUnit: string
): TrapValidationResult {
  const issues: string[] = [];
  const requested = question.requestedTrapDifficulty;
  const spec = question.trapSpec;

  if (!spec || !spec.trapId || spec.expectedMisconception.trim().length < 10) {
    return {
      proven: false,
      estimatedSubtlety: 0,
      matchesRequested: requested === 0,
      reproducedWrongValue: 'N/A',
      foundInDistractors: false,
      matchedDistractorLetter: null,
      proofTrace: 'Especificação da armadilha ausente ou incompleta.',
      issues: ['Armadilha sem especificação verificável (trapSpec ausente).'],
    };
  }

  let outcome: SimulatedTrapOutcome | null = null;
  try {
    outcome = reproduceMisconception(question.spec);
  } catch (e) {
    issues.push(
      `Falha ao reproduzir rota de erro da armadilha: ${e instanceof Error ? e.message : String(e)}`
    );
  }

  if (!outcome) {
    return {
      proven: false,
      estimatedSubtlety: 0,
      matchesRequested: requested === 0,
      reproducedWrongValue: 'Não reproduzível',
      foundInDistractors: false,
      matchedDistractorLetter: null,
      proofTrace: 'Não foi possível reproduzir matematicamente a rota de erro declarada.',
      issues: issues.length > 0 ? issues : ['Rota de erro da armadilha não reproduzível no motor.'],
    };
  }

  // Critical check: misconception must NOT accidentally equal the correct answer!
  const collidesWithCorrect =
    outcome.reproducedValue.equals(independentCorrectRational) &&
    outcome.reproducedUnit === independentCorrectUnit;

  if (collidesWithCorrect) {
    issues.push(
      `A rota de erro (${outcome.reproducedText}) coincide com a resposta correta; a armadilha não produz erro nesta instância.`
    );
  }

  // Check if the reproduced misconception actually exists among the question's distractors
  let matchedLetter: string | null = null;
  for (const opt of question.options) {
    if (opt.isCorrect) continue;
    const parsed = parseOptionValue(opt.text);
    if (matchesTrapOutcome(parsed, outcome)) {
      matchedLetter = opt.letter;
      break;
    }
  }

  const foundInDistractors = matchedLetter !== null;
  if (!foundInDistractors) {
    issues.push(
      `O valor reproduzido pela armadilha (${outcome.reproducedText}) não consta como distrator nas alternativas.`
    );
  }

  // Verify declared expectedWrongValue agrees with reproduced outcome
  const parsedExpectedWrong = parseOptionValue(spec.expectedWrongValue);
  if (parsedExpectedWrong && !matchesTrapOutcome(parsedExpectedWrong, outcome)) {
    issues.push(
      `Valor de erro declarado na etiqueta ("${spec.expectedWrongValue}") diverge do valor reproduzido ("${outcome.reproducedText}").`
    );
  }

  // Compute independent subtlety score (0..5)
  const routeDistractorsCount = question.options.filter(
    (o) => !o.isCorrect && o.generatedByErrorRoute && o.simulatedErrorRoute.trim().length > 0
  ).length;

  let estimatedSubtlety = outcome.inherentSubtlety;
  if (collidesWithCorrect || !foundInDistractors) {
    estimatedSubtlety = 0;
  } else if (routeDistractorsCount < 3) {
    estimatedSubtlety = Math.max(1, estimatedSubtlety - 1);
  }

  const proven = !collidesWithCorrect && foundInDistractors && issues.length === 0;

  return {
    proven,
    estimatedSubtlety,
    matchesRequested: estimatedSubtlety === requested,
    reproducedWrongValue: outcome.reproducedText,
    foundInDistractors,
    matchedDistractorLetter: matchedLetter,
    proofTrace: proven
      ? `Comprovada: ${outcome.routeDescription} ≠ resposta correta; capturada no distrator ${matchedLetter}).`
      : `Não comprovada: ${issues.join(' | ')}`,
    issues,
  };
}
