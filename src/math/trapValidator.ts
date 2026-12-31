import {
  Rational,
  euclideanMod,
  evaluateExactExpression,
  gcd,
  lcm,
  parseOptionValue,
} from './exactMath';
import { MathQuestion, ProblemSpec, TrapSubtletyBreakdown, TrapValidationResult } from './types';

interface SimulatedTrapOutcome {
  reproducedValue: Rational;
  reproducedUnit: string;
  reproducedText: string;
  routeDescription: string;
  nonTrivialConceptualStep: boolean;
  multiLayerTrap: boolean;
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
      };
    }

    case 'expr_ast': {
      const exact = evaluateExactExpression(spec.expression);
      const hasMultiLayer =
        spec.expression.includes('^') &&
        spec.expression.includes('|') &&
        (spec.expression.includes('/') || spec.expression.includes('÷'));
      if (spec.trapKind === 'signed_powers' && spec.trapParams?.b1 && spec.trapParams?.e1) {
        const delta = 2 * (spec.trapParams.b1 ** spec.trapParams.e1);
        const err = exact.add(new Rational(delta));
        return {
          reproducedValue: err,
          reproducedUnit: 'ratio',
          reproducedText: err.toFractionString(),
          routeDescription: `Interpretar −${spec.trapParams.b1}^${spec.trapParams.e1} como positivo adiciona ${delta}, gerando ${err.toFractionString()}`,
          nonTrivialConceptualStep: true,
          multiLayerTrap: hasMultiLayer,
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
          nonTrivialConceptualStep: true,
          multiLayerTrap: hasMultiLayer,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
      };
    }

    case 'gcd_kits_items_per_kit': {
      const g = gcd(spec.qty1, spec.qty2);
      return {
        reproducedValue: new Rational(g),
        reproducedUnit: 'itens',
        reproducedText: `${g} itens`,
        routeDescription: `Responder o próprio MDC(${spec.qty1}, ${spec.qty2}) = ${g} (kits) em vez de itens/kit`,
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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
        nonTrivialConceptualStep: true,
        multiLayerTrap: false,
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

export interface TrapValidationContext {
  hasTextAmbiguity?: boolean;
  hasMultipleDefensibleAnswers?: boolean;
}

/**
 * Validates that the declared conceptual trap is genuinely reproduced by the problem's math,
 * produces an answer strictly different from the true solution, maps to a concrete distractor,
 * does not rely on textual ambiguity or multiple defensible answers, and scores subtlety (0..5)
 * exclusively from verifiable structural criteria.
 */
export function validateConceptualTrap(
  question: MathQuestion,
  independentCorrectRational: Rational,
  independentCorrectUnit: string,
  context: TrapValidationContext = {}
): TrapValidationResult {
  const issues: string[] = [];
  const requested = question.requestedTrapDifficulty;
  const spec = question.trapSpec;

  const emptyBreakdown: TrapSubtletyBreakdown = {
    reproducibleAndDistinct: 0,
    plausibleDistractor: 0,
    nonTrivialConceptualStep: 0,
    supportedByMultipleErrorRoutes: 0,
    multiLayerOrHighDiscrimination: 0,
  };

  if (context.hasTextAmbiguity) {
    return {
      proven: false,
      estimatedSubtlety: 0,
      matchesRequested: requested === 0,
      reproducedWrongValue: 'Invalidada por ambiguidade',
      foundInDistractors: false,
      matchedDistractorLetter: null,
      subtletyBreakdown: emptyBreakdown,
      proofTrace: 'Armadilha rejeitada: enunciado possui ambiguidade ou omissão de regra.',
      issues: ['Armadilha baseada em ambiguidade textual ou informação ausente é proibida.'],
    };
  }

  if (context.hasMultipleDefensibleAnswers) {
    return {
      proven: false,
      estimatedSubtlety: 0,
      matchesRequested: requested === 0,
      reproducedWrongValue: 'Invalidada por múltiplas respostas',
      foundInDistractors: false,
      matchedDistractorLetter: null,
      subtletyBreakdown: emptyBreakdown,
      proofTrace: 'Armadilha rejeitada: mais de uma alternativa é matematicamente defensável.',
      issues: ['Armadilha inválida quando gera mais de uma resposta correta/defensável.'],
    };
  }

  if (
    !spec ||
    !spec.trapId ||
    spec.conceptInvolved.trim().length < 4 ||
    spec.expectedMisconception.trim().length < 10
  ) {
    return {
      proven: false,
      estimatedSubtlety: 0,
      matchesRequested: requested === 0,
      reproducedWrongValue: 'N/A',
      foundInDistractors: false,
      matchedDistractorLetter: null,
      subtletyBreakdown: emptyBreakdown,
      proofTrace: 'Especificação da armadilha ausente ou incompleta (conceito/erro conceitual não declarados).',
      issues: ['Armadilha sem especificação verificável (trapSpec ausente ou incompleto).'],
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
      subtletyBreakdown: emptyBreakdown,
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
  let matchedOptionHasErrorRoute = false;
  for (const opt of question.options) {
    if (opt.isCorrect) continue;
    const parsed = parseOptionValue(opt.text);
    if (matchesTrapOutcome(parsed, outcome)) {
      matchedLetter = opt.letter;
      matchedOptionHasErrorRoute =
        opt.generatedByErrorRoute && opt.simulatedErrorRoute.trim().length > 0;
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
  const declaredMatchesReproduced = Boolean(
    parsedExpectedWrong && matchesTrapOutcome(parsedExpectedWrong, outcome)
  );
  if (parsedExpectedWrong && !declaredMatchesReproduced) {
    issues.push(
      `Valor de erro declarado na etiqueta ("${spec.expectedWrongValue}") diverge do valor reproduzido ("${outcome.reproducedText}").`
    );
  }

  // Compute independent verifiable subtlety breakdown (0..5) — NEVER gives high score merely for having a distractor
  const routeDistractorsCount = question.options.filter(
    (o) =>
      !o.isCorrect &&
      o.generatedByErrorRoute &&
      o.simulatedErrorRoute.trim().length > 0 &&
      o.errorDiagnosis.trim().length >= 8
  ).length;

  const reproducibleAndDistinct = !collidesWithCorrect ? 1 : 0;
  const plausibleDistractor =
    foundInDistractors && declaredMatchesReproduced && matchedOptionHasErrorRoute ? 1 : 0;
  const nonTrivialConceptualStep =
    outcome.nonTrivialConceptualStep && spec.stageInProblem.trim().length >= 8 ? 1 : 0;
  const supportedByMultipleErrorRoutes = routeDistractorsCount >= 3 ? 1 : 0;
  const multiLayerOrHighDiscrimination =
    outcome.multiLayerTrap || spec.category.includes('+') ? 1 : 0;

  const subtletyBreakdown: TrapSubtletyBreakdown = {
    reproducibleAndDistinct,
    plausibleDistractor,
    nonTrivialConceptualStep,
    supportedByMultipleErrorRoutes,
    multiLayerOrHighDiscrimination,
  };

  const proven = !collidesWithCorrect && foundInDistractors && issues.length === 0;
  const estimatedSubtlety = proven
    ? reproducibleAndDistinct +
      plausibleDistractor +
      nonTrivialConceptualStep +
      supportedByMultipleErrorRoutes +
      multiLayerOrHighDiscrimination
    : 0;

  return {
    proven,
    estimatedSubtlety,
    matchesRequested: estimatedSubtlety === requested,
    reproducedWrongValue: outcome.reproducedText,
    foundInDistractors,
    matchedDistractorLetter: matchedLetter,
    subtletyBreakdown,
    proofTrace: proven
      ? `Comprovada estruturalmente (${estimatedSubtlety}/5: erro reproduzível=${reproducibleAndDistinct}, distrator mapeado=${plausibleDistractor}, etapa=${nonTrivialConceptualStep}, múltiplas rotas=${supportedByMultipleErrorRoutes}, multicamada=${multiLayerOrHighDiscrimination}): ${outcome.routeDescription} ≠ resposta correta; capturada no distrator ${matchedLetter}).`
      : `Não comprovada: ${issues.join(' | ')}`,
    issues,
    empiricalCognitiveSubtletyStatus:
      'Não medida empiricamente (sem taxa real de escolha de estudantes; o escore 0–5 reflete apenas critérios estruturais reproduzíveis).',
  };
}
