export type ConceptCode =
  | 'ARI-01'
  | 'ARI-02'
  | 'ARI-03'
  | 'ARI-04'
  | 'ARI-05'
  | 'ARI-06'
  | 'ARI-08'
  | 'INT-07';

export type TemplateId =
  | 'TPL_PCT_CHAIN'
  | 'TPL_FRAC_REMAINDER'
  | 'TPL_SIGNED_POWERS'
  | 'TPL_ABS_NESTED'
  | 'TPL_WEIGHTED_MEAN'
  | 'TPL_LCM_REMAINDER'
  | 'TPL_AVG_SPEED_UNEQUAL'
  | 'TPL_COMPOUND_FRAC_DIV'
  | 'TPL_GCD_KITS'
  | 'TPL_MODULAR_NEG'
  | 'TPL_RATIO_SHIFT'
  | 'TPL_DECIMAL_ROUNDING';

export interface QuestionOption {
  letter: 'A' | 'B' | 'C' | 'D';
  text: string;
  isCorrect: boolean;
  /** Conceptual error diagnosis for distractors; empty/explanatory for correct option */
  errorDiagnosis: string;
}

export type ProblemSpec =
  | {
      kind: 'pct_chain';
      pct1: number; // +pct1%
      pct2: number; // -pct2%
      pct3: number; // -pct3%
    }
  | {
      kind: 'frac_remainder_total';
      num1: number;
      den1: number;
      num2: number;
      den2: number;
      remainingUnits: number;
      unitLabel: string;
    }
  | {
      kind: 'expr_ast';
      expression: string; // e.g. "-2^4 - (-2)^3 + (-3)^2 / (-3) - (-1)^5"
      expectedFormat: 'integer' | 'fraction';
      unitLabel?: string;
    }
  | {
      kind: 'weighted_mean';
      n1: number;
      mean1Num: number;
      mean1Den: number;
      n2: number;
      mean2Num: number;
      mean2Den: number;
    }
  | {
      kind: 'lcm_common_remainder';
      d1: number;
      d2: number;
      rem: number;
      minBound: number;
      maxBound: number;
    }
  | {
      kind: 'avg_speed_unequal';
      dist1: number;
      speed1: number;
      dist2: number;
      speed2: number;
    }
  | {
      kind: 'compound_frac_div';
      aNum: number;
      aDen: number;
      bNum: number;
      bDen: number;
      cNum: number;
      cDen: number;
      dNum: number;
      dDen: number;
    }
  | {
      kind: 'gcd_kits_items_per_kit';
      qty1: number;
      qty2: number;
    }
  | {
      kind: 'modular_linear';
      divisor: number;
      rem: number;
      coef: number;
      offset: number; // can be negative, e.g. 2n - 7
      minN: number;
    }
  | {
      kind: 'ratio_shift_add_second';
      totalInitial: number;
      r1A: number;
      r1B: number;
      r2A: number;
      r2B: number;
    }
  | {
      kind: 'decimal_unit_rounding';
      baseQty: number;
      basePriceNum: number;
      basePriceDen: number;
      targetQty: number;
      decimalPlaces: number;
      roundingDeclared: boolean;
    };

export interface MathQuestion {
  id: string;
  templateId: TemplateId;
  conceptCode: ConceptCode;
  conceptName: string;
  trapType: string;
  statement: string;
  hint: string;
  options: QuestionOption[];
  correctAnswer: string;
  stepByStep: string[];
  intendedTrap: string;
  probableError: string;
  mathDifficulty: number; // 1..5, target 3
  mathDifficultyJustification: string;
  trapDifficulty: number; // 1..5, target 4
  trapDifficultyJustification: string;
  isMultiSelect: boolean;
  spec: ProblemSpec;
}

export interface RubricBreakdown {
  mathCorrectness: number; // max 30
  parameterValidity: number; // max 15
  trapQuality: number; // max 20
  difficultyFit: number; // max 15
  statementClarity: number; // max 10
  distractorQuality: number; // max 10
  total: number; // max 100
}

export interface ValidationIssue {
  code: string;
  severity: 'critical' | 'warning';
  criterion: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  message: string;
}

export interface QuestionAuditResult {
  question: MathQuestion;
  approved: boolean;
  independentAnswer: string;
  independentTrace: string;
  rubric: RubricBreakdown;
  issues: ValidationIssue[];
  justification: string;
  replacedFromId?: string;
}

export interface ReplacementRecord {
  rejectedId: string;
  rejectedTemplateId: TemplateId;
  rejectedScore: number;
  criticalErrors: string[];
  replacedById: string;
  replacedByTemplateId: TemplateId;
  reason: string;
}

export interface BatchAuditReport {
  seed: number;
  stressMode: boolean;
  generatedAtIso: string;
  config: {
    subject: string;
    mathDifficultyTarget: string;
    trapDifficultyTarget: string;
    targetCount: number;
  };
  items: QuestionAuditResult[];
  rejectedArchive: QuestionAuditResult[];
  replacements: ReplacementRecord[];
  summary: {
    totalEvaluated: number;
    approvedCount: number;
    rejectedCount: number;
    replacedCount: number;
    averageScore: number;
    minScore: number;
    batchApproved: boolean;
  };
  conceptDistribution: Array<{ code: ConceptCode; concept: string; count: number }>;
  trapDistribution: Array<{ trapType: string; count: number }>;
  generatorProblemsFound: string[];
  conclusion: {
    readyForLargerBatches: boolean;
    verdictText: string;
    caveats: string[];
  };
}

export interface ReferenceCaseResult {
  caseNumber: number;
  title: string;
  codes: string[];
  statement: string;
  expectedReference: string;
  computedByEngine: string;
  matchesReference: boolean;
  trap: string;
  verificationSteps: string[];
}

export interface TechnicalTestResult {
  id: string;
  title: string;
  objective: string;
  executedInput: string;
  observedOutput: string;
  passed: boolean;
  verificationNote: string;
}
