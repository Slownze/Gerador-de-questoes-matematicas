import { FamilyCode, SubjectId, TemplateId } from './types';

export interface TemplateDescriptor {
  templateId: TemplateId;
  templateVersion: string;
  subject: SubjectId;
  subtopic: string;
  familyCode: FamilyCode;
  conceptId: string;
  conceptName: string;
  trapId: string;
  trapCategory: string;
  canonicalSignature: string;
  procedureFingerprint: string;
  supportedMathDifficulties: number[];
  supportedTrapDifficulties: number[];
}

export interface SubjectModuleMetadata {
  id: SubjectId;
  name: string;
  implemented: boolean;
  plannedSubtopics: string[];
}

/**
 * Extensible subject registry prepared for future Algebra, Equations, and Functions modules
 * without modifying the core validation, difficulty, trap, or similarity engines.
 */
export const SUBJECT_REGISTRY: Record<SubjectId, SubjectModuleMetadata> = {
  ARITMETICA: {
    id: 'ARITMETICA',
    name: 'Aritmética',
    implemented: true,
    plannedSubtopics: [
      'Operações fundamentais e inteiros',
      'Potências, raízes e sinais',
      'Valor absoluto',
      'Frações e racionais',
      'Decimais e arredondamento',
      'Porcentagem',
      'Razão e proporção',
      'Divisibilidade, MMC, MDC e restos',
      'Médias e taxas',
    ],
  },
  ALGEBRA: {
    id: 'ALGEBRA',
    name: 'Álgebra',
    implemented: false,
    plannedSubtopics: [
      'Expressões algébricas',
      'Simplificação e distributividade',
      'Produtos notáveis',
      'Fatoração',
    ],
  },
  EQUACOES: {
    id: 'EQUACOES',
    name: 'Equações',
    implemented: false,
    plannedSubtopics: [
      'Equações lineares',
      'Equações quadráticas',
      'Sistemas lineares',
      'Inequações e problemas contextualizados',
    ],
  },
  FUNCOES: {
    id: 'FUNCOES',
    name: 'Funções',
    implemented: false,
    plannedSubtopics: [
      'Domínio e imagem',
      'Avaliação e composição',
      'Gráficos, raízes e transformações',
    ],
  },
};

export const ARITHMETIC_TEMPLATE_CATALOG: TemplateDescriptor[] = [
  {
    templateId: 'TPL_PCT_CHAIN',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Porcentagem',
    familyCode: 'ARI-05',
    conceptId: 'CON-ARI-PCT-SUC',
    conceptName: 'Porcentagens sucessivas com mudança de base',
    trapId: 'TRAP-PCT-LINEAR',
    trapCategory: 'Mudança de base percentual',
    canonicalSignature: 'ARITMETICA|PCT_CHAIN|MUL_3_FACTORS|TRAP-PCT-LINEAR',
    procedureFingerprint: 'PROC-PCT-BASE-SHIFT',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_PCT_REVERSE_RECOVERY',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Porcentagem',
    familyCode: 'ARI-05',
    conceptId: 'CON-ARI-PCT-REV',
    conceptName: 'Recomposição percentual após desconto',
    trapId: 'TRAP-PCT-SIMETRIA',
    trapCategory: 'Simetria falsa de taxas percentuais',
    canonicalSignature: 'ARITMETICA|PCT_REVERSE|INV_FACTOR_RECOVERY|TRAP-PCT-SIMETRIA',
    procedureFingerprint: 'PROC-PCT-BASE-SHIFT',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_FRAC_REMAINDER',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Frações e racionais',
    familyCode: 'ARI-03',
    conceptId: 'CON-ARI-FRAC-REST',
    conceptName: 'Fração do restante e recomposição do todo',
    trapId: 'TRAP-FRAC-BASE-TOT',
    trapCategory: 'Confusão de base em frações',
    canonicalSignature: 'ARITMETICA|FRAC_REM|CHAIN_COMPLEMENT_INV|TRAP-FRAC-BASE-TOT',
    procedureFingerprint: 'PROC-FRAC-CHAIN',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_COMPOUND_FRAC_DIV',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Frações e racionais',
    familyCode: 'ARI-03',
    conceptId: 'CON-ARI-FRAC-DIV',
    conceptName: 'Divisão de frações compostas e simplificação',
    trapId: 'TRAP-FRAC-INV-ERR',
    trapCategory: 'Inversão incorreta na divisão racional',
    canonicalSignature: 'ARITMETICA|FRAC_DIV|SUB_DIV_REDUCE|TRAP-FRAC-INV-ERR',
    procedureFingerprint: 'PROC-FRAC-ARITH',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_SIGNED_POWERS',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Potências, raízes e sinais',
    familyCode: 'ARI-01',
    conceptId: 'CON-ARI-POT-SINAL',
    conceptName: 'Precedência de operações, potências e sinais negativos',
    trapId: 'TRAP-POT-SINAL-EXT',
    trapCategory: 'Precedência entre exponenciação e sinal unário',
    canonicalSignature: 'ARITMETICA|EXPR_POW|UNARY_NEG_EVEN_ODD_DIV|TRAP-POT-SINAL-EXT',
    procedureFingerprint: 'PROC-PRECEDENCE-SIGNS',
    supportedMathDifficulties: [4],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_RADICAL_SUM_TRAP',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Potências, raízes e sinais',
    familyCode: 'ARI-01',
    conceptId: 'CON-ARI-RAIZ-PROP',
    conceptName: 'Raiz quadrada de soma e diferença de quadrados',
    trapId: 'TRAP-RAIZ-DISTRIB',
    trapCategory: 'Distributividade inválida do radical sobre soma',
    canonicalSignature: 'ARITMETICA|RADICAL|SQRT_SUM_DIFF_SQUARES|TRAP-RAIZ-DISTRIB',
    procedureFingerprint: 'PROC-RADICAL-NONLINEAR',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_SIGNED_TEMP_DELTA',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Operações fundamentais e inteiros',
    familyCode: 'ARI-01',
    conceptId: 'CON-ARI-INT-DELTA',
    conceptName: 'Variação total e taxa média em inteiros com sinal',
    trapId: 'TRAP-INT-DIF-MOD',
    trapCategory: 'Subtração de módulos em vez de variação algébrica',
    canonicalSignature: 'ARITMETICA|SIGNED_DELTA|END_MINUS_NEG_START_DIV|TRAP-INT-DIF-MOD',
    procedureFingerprint: 'PROC-SIGNED-RATE',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_ABS_NESTED',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Valor absoluto',
    familyCode: 'ARI-08',
    conceptId: 'CON-ARI-MOD-ANINHADO',
    conceptName: 'Valor absoluto aninhado e sinais externos',
    trapId: 'TRAP-ABS-SINAL-EXT',
    trapCategory: 'Anulação indevida de sinal externo ao módulo',
    canonicalSignature: 'ARITMETICA|ABS_NESTED|OUTER_NEG_INNER_ABS|TRAP-ABS-SINAL-EXT',
    procedureFingerprint: 'PROC-PRECEDENCE-SIGNS',
    supportedMathDifficulties: [4],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_WEIGHTED_MEAN',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Médias e taxas',
    familyCode: 'INT-07',
    conceptId: 'CON-ARI-MEDIA-POND',
    conceptName: 'Média aritmética combinada de grupos desiguais',
    trapId: 'TRAP-MEDIA-SIMPLES',
    trapCategory: 'Média simples de médias ponderadas',
    canonicalSignature: 'ARITMETICA|WEIGHTED_MEAN|COMBINE_UNEQUAL_GROUPS|TRAP-MEDIA-SIMPLES',
    procedureFingerprint: 'PROC-MEAN-SUM-RECON',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_MEAN_REMOVAL',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Médias e taxas',
    familyCode: 'INT-07',
    conceptId: 'CON-ARI-MEDIA-REM',
    conceptName: 'Recálculo da média após remoção de elemento',
    trapId: 'TRAP-MEDIA-DEN-FIXO',
    trapCategory: 'Manutenção indevida do tamanho original na média',
    canonicalSignature: 'ARITMETICA|MEAN_REMOVAL|TOTAL_SUB_DIV_N_MINUS_1|TRAP-MEDIA-DEN-FIXO',
    procedureFingerprint: 'PROC-MEAN-SUM-RECON',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_AVG_SPEED_UNEQUAL',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Médias e taxas',
    familyCode: 'INT-07',
    conceptId: 'CON-ARI-VEL-MEDIA',
    conceptName: 'Velocidade média em trechos de distâncias desiguais',
    trapId: 'TRAP-VEL-HARMONICA',
    trapCategory: 'Uso indevido de média aritmética ou harmônica de trechos iguais',
    canonicalSignature: 'ARITMETICA|AVG_SPEED|TOTAL_DIST_OVER_TOTAL_TIME|TRAP-VEL-HARMONICA',
    procedureFingerprint: 'PROC-RATE-COMPOSITION',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_LCM_REMAINDER',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Divisibilidade, MMC, MDC e restos',
    familyCode: 'ARI-02',
    conceptId: 'CON-ARI-MMC-RESTO',
    conceptName: 'MMC aplicado a resto comum em intervalo restrito',
    trapId: 'TRAP-MMC-SEM-RESTO',
    trapCategory: 'Omissão ou inversão do resto comum no MMC',
    canonicalSignature: 'ARITMETICA|LCM_REM|MULT_LCM_PLUS_R_BOUNDED|TRAP-MMC-SEM-RESTO',
    procedureFingerprint: 'PROC-DIVISIBILITY-LCM',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_GCD_KITS',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Divisibilidade, MMC, MDC e restos',
    familyCode: 'ARI-02',
    conceptId: 'CON-ARI-MDC-PART',
    conceptName: 'MDC em partição máxima e itens por conjunto',
    trapId: 'TRAP-MDC-CONTA-GRUPOS',
    trapCategory: 'Confusão entre quantidade de grupos (MDC) e itens por grupo',
    canonicalSignature: 'ARITMETICA|GCD_PART|DIVIDE_BY_GCD_AND_SUM|TRAP-MDC-CONTA-GRUPOS',
    procedureFingerprint: 'PROC-DIVISIBILITY-GCD',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_MODULAR_NEG',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Divisibilidade, MMC, MDC e restos',
    familyCode: 'ARI-02',
    conceptId: 'CON-ARI-RESTO-MOD',
    conceptName: 'Restos de divisão e redução modular de valor negativo',
    trapId: 'TRAP-MOD-RESTO-NEG',
    trapCategory: 'Resto negativo ou módulo simples em vez de redução euclidiana',
    canonicalSignature: 'ARITMETICA|MOD_LIN|NEG_INTERMEDIATE_EUCLIDEAN|TRAP-MOD-RESTO-NEG',
    procedureFingerprint: 'PROC-MODULAR-REDUCTION',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_DIVISIBILITY_DIGIT',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Divisibilidade, MMC, MDC e restos',
    familyCode: 'ARI-02',
    conceptId: 'CON-ARI-DIV-COMB',
    conceptName: 'Menor acréscimo para divisibilidade simultânea',
    trapId: 'TRAP-DIV-RESTO-DIRETO',
    trapCategory: 'Responder o resto em vez do complemento até o próximo múltiplo',
    canonicalSignature: 'ARITMETICA|DIV_ADD|LCM_MINUS_MOD|TRAP-DIV-RESTO-DIRETO',
    procedureFingerprint: 'PROC-DIVISIBILITY-LCM',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_RATIO_SHIFT',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Razão e proporção',
    familyCode: 'ARI-04',
    conceptId: 'CON-ARI-RAZAO-ACRES',
    conceptName: 'Razão e proporção com acréscimo unilateral',
    trapId: 'TRAP-RAZAO-VOL-FINAL',
    trapCategory: 'Confusão entre grandeza final e acréscimo mantendo componente fixo',
    canonicalSignature: 'ARITMETICA|RATIO_SHIFT|INVARIANT_PART_DELTA|TRAP-RAZAO-VOL-FINAL',
    procedureFingerprint: 'PROC-PROPORTION-INVARIANT',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_INVERSE_PROP_WORK',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Razão e proporção',
    familyCode: 'ARI-04',
    conceptId: 'CON-ARI-PROP-INV',
    conceptName: 'Proporcionalidade inversa com alteração de equipe em andamento',
    trapId: 'TRAP-PROP-DIRETA-OU-TOTAL',
    trapCategory: 'Aplicação direta ou desconsideração do trabalho já executado',
    canonicalSignature: 'ARITMETICA|INV_PROP_WORK|REMAINING_WORK_NEW_TEAM|TRAP-PROP-DIRETA-OU-TOTAL',
    procedureFingerprint: 'PROC-PROPORTION-INVERSE',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
  {
    templateId: 'TPL_DECIMAL_ROUNDING',
    templateVersion: '2.0.0',
    subject: 'ARITMETICA',
    subtopic: 'Decimais e arredondamento',
    familyCode: 'ARI-06',
    conceptId: 'CON-ARI-DEC-ARRED',
    conceptName: 'Proporcionalidade decimal e arredondamento final declarado',
    trapId: 'TRAP-DEC-ARRED-PREM',
    trapCategory: 'Erro acumulado por arredondamento intermediário prematuro',
    canonicalSignature: 'ARITMETICA|DEC_ROUND|EXACT_RATIO_FINAL_ROUND|TRAP-DEC-ARRED-PREM',
    procedureFingerprint: 'PROC-DECIMAL-PRECISION',
    supportedMathDifficulties: [3],
    supportedTrapDifficulties: [4],
  },
];

export function getTemplateDescriptor(templateId: TemplateId): TemplateDescriptor {
  const found = ARITHMETIC_TEMPLATE_CATALOG.find((t) => t.templateId === templateId);
  if (!found) {
    throw new Error(`Molde não registrado no catálogo: ${templateId}`);
  }
  return found;
}

export interface ArithmeticCoverageMatrix {
  totalTemplates: number;
  mathDifficultyCounts: Record<1 | 2 | 3 | 4 | 5, number>;
  trapDifficultyCounts: Record<0 | 1 | 2 | 3 | 4 | 5, number>;
  unsupportedMathLevels: number[];
  unsupportedTrapLevels: number[];
}

/**
 * Summarizes the exact declared coverage of the implemented Arithmetic catalog
 * across mathematical difficulty (1–5) and structural trap subtlety (0–5).
 */
export function getArithmeticCoverageMatrix(): ArithmeticCoverageMatrix {
  const mathDifficultyCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const trapDifficultyCounts: Record<0 | 1 | 2 | 3 | 4 | 5, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  for (const tpl of ARITHMETIC_TEMPLATE_CATALOG) {
    for (const m of tpl.supportedMathDifficulties) {
      if (m >= 1 && m <= 5) {
        mathDifficultyCounts[m as 1 | 2 | 3 | 4 | 5]++;
      }
    }
    for (const t of tpl.supportedTrapDifficulties) {
      if (t >= 0 && t <= 5) {
        trapDifficultyCounts[t as 0 | 1 | 2 | 3 | 4 | 5]++;
      }
    }
  }

  return {
    totalTemplates: ARITHMETIC_TEMPLATE_CATALOG.length,
    mathDifficultyCounts,
    trapDifficultyCounts,
    unsupportedMathLevels: ([1, 2, 3, 4, 5] as const).filter((l) => mathDifficultyCounts[l] === 0),
    unsupportedTrapLevels: ([0, 1, 2, 3, 4, 5] as const).filter(
      (l) => trapDifficultyCounts[l] === 0
    ),
  };
}

export interface DifficultySupportCheck {
  supported: boolean;
  requestedMathDifficulty: number;
  requestedTrapDifficulty: number;
  allowDifficultyFlexibility: boolean;
  exactMatchingTemplates: TemplateDescriptor[];
  eligibleTemplates: TemplateDescriptor[];
  maxDistinctStructures: number;
  reason: string | null;
}

/**
 * Checks whether the implemented Arithmetic catalog genuinely supports a requested
 * (mathDifficulty, trapDifficulty) pair.
 *
 * Anti-silent-substitution policy:
 *  - Unsupported target levels (zero native templates matching the exact requested pair)
 *    are ALWAYS rejected, even if `allowDifficultyFlexibility` is true.
 *  - Strict mode (`allowDifficultyFlexibility: false`, default) returns ONLY templates
 *    matching the exact requested math and trap difficulty.
 *  - Explicit flexible mode (`allowDifficultyFlexibility: true`) only expands to ±1 math
 *    difficulty neighbors when the requested target itself already has native support.
 */
export function checkDifficultySupport(
  requestedMathDifficulty: number,
  requestedTrapDifficulty: number,
  allowDifficultyFlexibility = false
): DifficultySupportCheck {
  const exactMatchingTemplates = ARITHMETIC_TEMPLATE_CATALOG.filter(
    (t) =>
      t.supportedMathDifficulties.includes(requestedMathDifficulty) &&
      t.supportedTrapDifficulties.includes(requestedTrapDifficulty)
  );

  if (exactMatchingTemplates.length === 0) {
    const cov = getArithmeticCoverageMatrix();
    const supportedMathDesc = ([1, 2, 3, 4, 5] as const)
      .filter((l) => cov.mathDifficultyCounts[l] > 0)
      .map((l) => `${l}/5 (${cov.mathDifficultyCounts[l]} moldes)`)
      .join(', ');
    const supportedTrapDesc = ([0, 1, 2, 3, 4, 5] as const)
      .filter((l) => cov.trapDifficultyCounts[l] > 0)
      .map((l) => `${l}/5 (${cov.trapDifficultyCounts[l]} moldes)`)
      .join(', ');

    return {
      supported: false,
      requestedMathDifficulty,
      requestedTrapDifficulty,
      allowDifficultyFlexibility,
      exactMatchingTemplates: [],
      eligibleTemplates: [],
      maxDistinctStructures: 0,
      reason: `Nível sem cobertura no catálogo atual de Aritmética: solicitado Matemática ${requestedMathDifficulty}/5 com Armadilhas ${requestedTrapDifficulty}/5. Cobertura disponível: Matemática ${supportedMathDesc}; Armadilhas ${supportedTrapDesc}. Nenhuma substituição silenciosa foi realizada.`,
    };
  }

  const eligibleTemplates = allowDifficultyFlexibility
    ? ARITHMETIC_TEMPLATE_CATALOG.filter(
        (t) =>
          t.supportedMathDifficulties.some((m) => Math.abs(m - requestedMathDifficulty) <= 1) &&
          t.supportedTrapDifficulties.includes(requestedTrapDifficulty)
      )
    : exactMatchingTemplates;

  return {
    supported: true,
    requestedMathDifficulty,
    requestedTrapDifficulty,
    allowDifficultyFlexibility,
    exactMatchingTemplates,
    eligibleTemplates,
    maxDistinctStructures: eligibleTemplates.length,
    reason: null,
  };
}


