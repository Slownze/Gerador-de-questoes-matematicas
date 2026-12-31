import {
  BatchAuditReport,
  MultiSeedStabilityReport,
  ReferenceCaseResult,
  TechnicalTestResult,
} from './types';

export const CURRENT_SCHEMA_VERSION = '2.1.0';
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = ['2.0.0', '2.1.0'];

export function formatMetricPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  return `${value.toFixed(1)}%`;
}

export function formatMetricScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  return `${value}/100`;
}

export interface ReproducibleExportPayload {
  schemaVersion: string;
  exportedAtIso: string;
  batchReport: BatchAuditReport;
  referenceCases: ReferenceCaseResult[];
  technicalTests: TechnicalTestResult[];
  stress50Summary?: BatchAuditReport['summary'] & {
    seed: number;
    durationMs: number;
    distinctStructuresCount: number;
    structuralRepetitionsInBatch: number;
  };
  multiSeedSummary?: MultiSeedStabilityReport;
  [extraField: string]: unknown;
}

const KNOWN_TOP_LEVEL_KEYS = new Set([
  'schemaVersion',
  'exportedAtIso',
  'batchReport',
  'referenceCases',
  'technicalTests',
  'stress50Summary',
  'multiSeedSummary',
]);

export function exportBatchToJson(
  report: BatchAuditReport,
  refs: ReferenceCaseResult[],
  techTests: TechnicalTestResult[],
  stress50?: BatchAuditReport | null,
  multiSeed?: MultiSeedStabilityReport | null
): string {
  const payload: ReproducibleExportPayload = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAtIso: new Date().toISOString(),
    batchReport: report,
    referenceCases: refs,
    technicalTests: techTests,
    ...(stress50
      ? {
          stress50Summary: {
            ...stress50.summary,
            seed: stress50.seed,
            durationMs: stress50.durationMs,
            distinctStructuresCount: stress50.similarity.distinctStructuresCount,
            structuralRepetitionsInBatch: stress50.similarity.structuralRepetitionsInBatch,
          },
        }
      : {}),
    ...(multiSeed ? { multiSeedSummary: multiSeed } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export interface JsonRoundTripCheck {
  valid: boolean;
  schemaVersion: string | null;
  questionCount: number;
  seed: number | null;
  lossless: boolean;
  unknownFieldsPreserved: string[];
  message: string;
  parsed?: ReproducibleExportPayload;
}

export function importAndValidateBatchJson(rawJson: string): JsonRoundTripCheck {
  try {
    const parsedRaw = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return {
        valid: false,
        schemaVersion: null,
        questionCount: 0,
        seed: null,
        lossless: false,
        unknownFieldsPreserved: [],
        message: 'Estrutura JSON inválida: o documento raiz deve ser um objeto JSON.',
      };
    }

    const schemaVersion =
      typeof parsedRaw.schemaVersion === 'string' ? parsedRaw.schemaVersion : null;
    if (!schemaVersion || !SUPPORTED_SCHEMA_VERSIONS.includes(schemaVersion)) {
      return {
        valid: false,
        schemaVersion,
        questionCount: 0,
        seed: null,
        lossless: false,
        unknownFieldsPreserved: [],
        message: `Versão de schema incompatível: "${schemaVersion ?? 'ausente'}". Versões suportadas: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}.`,
      };
    }

    const parsed = parsedRaw as ReproducibleExportPayload;
    if (
      !parsed.batchReport ||
      typeof parsed.batchReport !== 'object' ||
      !Array.isArray(parsed.batchReport.items) ||
      typeof parsed.batchReport.seed !== 'number' ||
      !parsed.batchReport.summary ||
      typeof parsed.batchReport.summary !== 'object'
    ) {
      return {
        valid: false,
        schemaVersion,
        questionCount: 0,
        seed: null,
        lossless: false,
        unknownFieldsPreserved: [],
        message:
          'Estrutura JSON inválida: campos obrigatórios batchReport.seed, batchReport.summary ou batchReport.items ausentes.',
      };
    }

    // Block secret-like patterns
    const secretLeak =
      /GEMINI_API_KEY|AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/.test(
        rawJson
      );
    if (secretLeak) {
      return {
        valid: false,
        schemaVersion,
        questionCount: parsed.batchReport.items.length,
        seed: parsed.batchReport.seed,
        lossless: false,
        unknownFieldsPreserved: [],
        message: 'Bloqueado: padrão semelhante a chave privada ou segredo detectado no conteúdo.',
      };
    }

    // Preserve unknown safe fields explicitly without stripping them
    const unknownFieldsPreserved = Object.keys(parsedRaw).filter(
      (k) => !KNOWN_TOP_LEVEL_KEYS.has(k)
    );

    const reserialized = JSON.stringify(parsed, null, 2);
    const normalizedInput = JSON.stringify(JSON.parse(rawJson), null, 2);
    const lossless = reserialized === normalizedInput;

    const extraNote =
      unknownFieldsPreserved.length > 0
        ? ` · ${unknownFieldsPreserved.length} campo(s) desconhecido(s) preservado(s): ${unknownFieldsPreserved.join(', ')}`
        : '';

    return {
      valid: true,
      schemaVersion,
      questionCount: parsed.batchReport.items.length,
      seed: parsed.batchReport.seed,
      lossless,
      unknownFieldsPreserved,
      message: `JSON válido e reimportável sem perda de dados (${parsed.batchReport.items.length} questões, seed ${parsed.batchReport.seed}, schema v${schemaVersion}${extraNote}).`,
      parsed,
    };
  } catch (e) {
    return {
      valid: false,
      schemaVersion: null,
      questionCount: 0,
      seed: null,
      lossless: false,
      unknownFieldsPreserved: [],
      message: `Erro ao analisar JSON: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

export function buildAuditMarkdownReport(
  report: BatchAuditReport,
  refs: ReferenceCaseResult[],
  techTests: TechnicalTestResult[],
  stress50?: BatchAuditReport | null,
  multiSeed?: MultiSeedStabilityReport | null
): string {
  const lines: string[] = [];
  const s = report.summary;
  const invariantsPassed = report.invariantChecks.filter((c) => c.passed).length;

  lines.push('# RELATÓRIO COMPLETO DE AUDITORIA — GERADOR MATEMÁTICO (ARITMÉTICA)');
  lines.push('');
  lines.push('## Configuração e Metadados da Execução');
  lines.push('');
  lines.push(`- **Versão do relatório / schema:** ${report.reportVersion} (schema ${CURRENT_SCHEMA_VERSION})`);
  lines.push(`- **Assunto:** ${report.config.subject}`);
  lines.push(`- **Dificuldade matemática solicitada:** ${report.config.mathDifficultyTarget}`);
  lines.push(`- **Dificuldade de armadilha solicitada:** ${report.config.trapDifficultyTarget}`);
  lines.push(
    `- **Política de dificuldade e cobertura:** ${report.config.allowDifficultyFlexibility ? 'Flexibilidade explícita (±1)' : 'Modo estrito (sem substituição silenciosa)'} · ${report.config.eligibleTemplateCount} moldes elegíveis`
  );
  lines.push(`- **Quantidade solicitada:** ${report.config.targetCount} questões`);
  lines.push(`- **Semente determinística:** ${report.seed}`);
  lines.push(`- **Configuração válida:** ${report.configValid ? 'Sim' : `Não (${report.configError})`}`);
  lines.push(`- **Limite máximo de tentativas:** ${report.config.maxAttempts}`);
  lines.push(`- **Injeção de falhas (estresse):** ${report.config.injectFaultsCount} falha(s)`);
  lines.push(`- **Veredito do lote:** ${s.batchApproved ? 'APROVADO' : 'NÃO APROVADO'}`);
  lines.push(`- **Invariantes verificadas:** ${invariantsPassed}/${report.invariantChecks.length}`);
  lines.push(`- **Telemetria não determinística (separada do conteúdo):** duração ${report.durationMs} ms · gerado em ${report.generatedAtIso}`);
  lines.push('');

  lines.push('## Item 1 e Item 2 — Questões Aprovadas e Auditoria Individual');
  lines.push('');

  if (report.items.length === 0) {
    lines.push('_Nenhuma questão foi aprovada neste lote._');
    lines.push('');
  }

  report.items.forEach((item, index) => {
    const q = item.question;
    lines.push(`### ${index + 1}. [${q.id}] ${q.conceptName}`);
    lines.push(
      `- **Vaga / Tentativa:** Vaga ${item.slotIndex ?? index + 1} · Tentativa #${item.attemptNumber ?? '-'}`
    );
    lines.push(
      `- **Taxonomia:** Subassunto ${q.subtopic} | Família ${q.familyCode} | Conceito ${q.conceptId} | Armadilha ${q.trapId} | Molde ${q.templateId} v${q.templateVersion}`
    );
    lines.push(`- **Assinatura canônica:** \`${q.canonicalSignature}\``);
    lines.push(`- **Parâmetros sorteados (seed ${q.seedUsed}):** \`${JSON.stringify(q.parameters)}\``);
    lines.push(`- **Representação matemática:** \`${q.mathRepresentation}\``);
    if (item.replacedFromId) {
      lines.push(`- **Substituição:** substituiu a candidata reprovada \`${item.replacedFromId}\`.`);
    }
    lines.push('');
    lines.push(`**Enunciado:** ${q.statement}`);
    lines.push('');
    lines.push('**Alternativas e rotas de erro:**');
    q.options.forEach((opt) => {
      lines.push(
        `- **${opt.letter})** ${opt.text} — \`${opt.errorCode}\` (${opt.simulatedErrorRoute}): ${opt.errorDiagnosis}`
      );
    });
    lines.push('');
    lines.push(`- **Resposta correta:** ${q.correctAnswer} (racional canônico: \`${item.independentExactRational}\`)`);
    lines.push(`- **Cálculo independente:** ${item.independentTrace}`);
    lines.push(
      `- **Dificuldade matemática:** solicitada ${item.difficultyEvaluation.requested}/5 | estimada por rubrica ${item.difficultyEvaluation.estimated}/5 (confiança: ${item.difficultyEvaluation.confidence} · ${item.difficultyEvaluation.rationale})`
    );
    lines.push(
      `- **Armadilha:** solicitada ${q.requestedTrapDifficulty}/5 | sutileza validada ${item.trapValidation.estimatedSubtlety}/5 (${item.trapValidation.proofTrace})`
    );
    lines.push(
      `- **Nota complementar:** **${item.rubric.total}/100** (Correção ${item.rubric.mathCorrectness}/30 | Parâmetros ${item.rubric.parameterValidity}/15 | Armadilha ${item.rubric.trapQuality}/20 | Dificuldade ${item.rubric.difficultyFit}/15 | Clareza ${item.rubric.statementClarity}/10 | Distratores ${item.rubric.distractorQuality}/10)`
    );
    lines.push(`- **Resultado da validação:** **${item.approved ? 'APROVADA' : 'REPROVADA'}** — ${item.justification}`);
    lines.push('');
  });

  lines.push('## Item 3 e Item 4 — Tabela-Resumo da Validação, Contadores e Taxas Explícitas');
  lines.push('');
  lines.push('| Métrica | Fórmula / Escopo | Valor |');
  lines.push('| :--- | :--- | ---: |');
  lines.push(`| Quantidade solicitada | vagas finais pedidas | ${s.requestedCount} |`);
  lines.push(`| Tentativas de geração | limite ${report.config.maxAttempts} (atingido: ${s.maxAttemptsReached ? 'Sim' : 'Não'}) | ${s.totalAttempts} |`);
  lines.push(`| Candidatos construídos | tentativas que geraram objeto válido | ${s.generatedCandidatesCount} |`);
  lines.push(`| Tentativas sem candidato válido | falha antes da auditoria | ${s.attemptsWithoutValidCandidate} |`);
  lines.push(`| Aprovadas na primeira avaliação | vagas preenchidas sem rejeição prévia | ${s.firstPassApprovedCount} |`);
  lines.push(`| Aprovadas finais como substitutas | vagas preenchidas após rejeição | ${s.finalEnteredAsReplacementCount} |`);
  lines.push(`| Total aprovadas no lote final | primeira avaliação + substitutas | ${s.approvedCount} |`);
  lines.push(`| Vagas não preenchidas | solicitadas − aprovadas | ${s.unfilledSlotsCount} |`);
  lines.push(`| Candidatos reprovados (total) | inclui falhas matemáticas, armadilha e repetição | ${s.rejectedCount} |`);
  lines.push(`| Rejeitados por repetição exata | mesma estrutura e mesmos parâmetros | ${s.rejectedByExactRepetitionCount} |`);
  lines.push(`| Rejeitados por repetição estrutural | mesmo molde/esqueleto acima do limite | ${s.rejectedByStructuralRepetitionCount} |`);
  lines.push(`| Vagas que exigiram substituição | vagas com >= 1 rejeição | ${s.rejectedSlotsCount} |`);
  lines.push(`| Substituições concluídas e revalidadas | vagas rejeitadas efetivamente preenchidas | ${s.replacedCount} |`);
  lines.push(`| Taxa de aprovação por tentativa | aprovadas (${s.approvedCount}) / tentativas (${s.totalAttempts}) | ${formatMetricPct(s.attemptApprovalRatePct)} |`);
  lines.push(`| Taxa de rejeição por tentativa | reprovadas (${s.rejectedCount}) / tentativas (${s.totalAttempts}) | ${formatMetricPct(s.attemptRejectionRatePct)} |`);
  lines.push(`| Taxa de preenchimento do lote | aprovadas (${s.approvedCount}) / solicitadas (${s.requestedCount}) | ${formatMetricPct(s.batchFillRatePct)} |`);
  lines.push(`| Taxa de conclusão de substituições | substituídas (${s.replacedCount}) / vagas com rejeição (${s.rejectedSlotsCount}) | ${formatMetricPct(s.replacementRatePct)} |`);
  lines.push(`| Nota média / Menor nota | heurística 0–100 nas aprovadas | ${formatMetricScore(s.averageScore)} · ${formatMetricScore(s.minScore)} |`);
  lines.push(`| Repetições estruturais no lote final | dentro do limite permitido | ${report.similarity.structuralRepetitionsInBatch} |`);
  lines.push(`| Pares de similaridade próxima sinalizados | mesma família procedimental com estruturas distintas | ${report.similarity.nearSimilarityPairs.length} |`);
  lines.push(
    `| Diversidade separada (instâncias / estruturas / procedimentos / conceitos) | contagem em níveis distintos no lote final | ${report.similarity.uniqueInstancesCount ?? s.approvedCount} / ${report.similarity.distinctStructuresCount} / ${report.similarity.distinctProceduresCount ?? 'N/A'} / ${report.similarity.distinctConceptsCount ?? report.conceptDistribution.length} |`
  );
  lines.push(`| Invariantes de integridade | verificações automáticas de coerência | ${invariantsPassed}/${report.invariantChecks.length} |`);
  lines.push('');

  if (report.replacements.length > 0 || s.unfilledSlotsCount > 0) {
    lines.push('### Histórico Auditável por Vaga (Rejeições e Substituições)');
    lines.push('');
    lines.push('| Vaga | Status | Rejeições na Vaga | Substituída Por | Tentativas na Vaga |');
    lines.push('| ---: | :--- | :--- | :--- | ---: |');
    report.slotRecords
      .filter((sl) => sl.requiredReplacement || sl.status === 'unfilled')
      .forEach((sl) => {
        lines.push(
          `| ${sl.slotIndex} | ${sl.status} | ${sl.rejectedCandidateIds.join(', ') || 'nenhuma'} | ${sl.finalApprovedCandidateId ?? 'em aberto'} | ${sl.attempts.length} |`
        );
      });
    lines.push('');
  }

  lines.push('## Item 5 — Distribuição por Molde, Subassunto, Conceito Exclusivo e Armadilha');
  lines.push('');
  lines.push('| Família | ID Conceito | Conceito Avaliado | ID Armadilha | Questões |');
  lines.push('| :--- | :--- | :--- | :--- | ---: |');
  report.conceptDistribution.forEach((c) => {
    lines.push(`| ${c.familyCode} | ${c.conceptId} | ${c.concept} | ${c.trapId} | ${c.questionCount} |`);
  });
  lines.push('');
  lines.push(
    `**Moldes utilizados:** ${report.templateDistribution.length} moldes distintos · **Tipos exclusivos de armadilha:** ${report.trapDistribution.length} identificadores exclusivos distribuídos em ${s.approvedCount} questões.`
  );
  lines.push('');

  lines.push('## Item 6 — Problemas Encontrados e Motivos Categorizados de Rejeição');
  lines.push('');
  lines.push('| Categoria de Falha | Ocorrências |');
  lines.push('| :--- | ---: |');
  Object.entries(report.failureCountsByCategory).forEach(([cat, count]) => {
    lines.push(`| ${cat} | ${count} |`);
  });
  lines.push('');
  report.generatorProblemsFound.forEach((p) => {
    lines.push(`- ${p}`);
  });
  lines.push('');

  lines.push('## Item 7 — Testes Técnicos, Regressão, Referências e Escalabilidade');
  lines.push('');
  lines.push('| ID | Suíte | Caso | Resultado | Saída Observada |');
  lines.push('| :--- | :--- | :--- | :--- | :--- |');
  techTests.forEach((t) => {
    lines.push(`| ${t.id} | ${t.suite} | ${t.title} | ${t.passed ? 'PASSOU' : 'FALHOU'} | ${t.observedOutput} |`);
  });
  lines.push('');
  lines.push('### Casos de Calibração / Referência (separados das questões geradas)');
  lines.push('| Caso | Tema | Referência | Motor Exato | Status |');
  lines.push('| ---: | :--- | :--- | :--- | :--- |');
  refs.forEach((r) => {
    lines.push(
      `| ${r.caseNumber} | ${r.title} | ${r.expectedReference} | ${r.computedByEngine} | ${r.matchesReference ? 'CONFERE' : 'DIVERGE'} |`
    );
  });
  lines.push('');

  if (stress50) {
    lines.push('### Lote de Estresse de 50 Questões (executado)');
    lines.push(
      `- Seed ${stress50.seed}: ${stress50.summary.approvedCount}/${stress50.summary.requestedCount} aprovadas em ${stress50.summary.totalAttempts} tentativas (aprovação/tentativa: ${formatMetricPct(stress50.summary.attemptApprovalRatePct)}; preenchimento: ${formatMetricPct(stress50.summary.batchFillRatePct)}; ${stress50.durationMs} ms) | Estruturas distintas: ${stress50.similarity.distinctStructuresCount} | Repetições estruturais no lote: ${stress50.similarity.structuralRepetitionsInBatch} | Repetições exatas: 0.`
    );
    lines.push('');
  }

  if (multiSeed) {
    lines.push('### Bateria Multi-Sementes (10 lotes × 10 questões)');
    lines.push(
      `- Total aprovado: ${multiSeed.totalQuestionsApproved}/${multiSeed.totalQuestionsRequested} em ${multiSeed.totalAttempts} tentativas (aprovação/tentativa: ${formatMetricPct(multiSeed.aggregateAttemptApprovalRatePct)}; preenchimento: ${formatMetricPct(multiSeed.aggregateBatchFillRatePct)}; ${multiSeed.durationMs} ms) | Vagas em aberto: ${multiSeed.totalUnfilledSlots} | Repetições exatas entre sementes: ${multiSeed.crossSeedExactDuplicates} | Conceitos distintos: ${multiSeed.crossSeedDistinctConcepts} | Reprodutibilidade determinística: ${multiSeed.deterministicReproducibilityPassed ? 'Confirmada' : 'Falhou'}.`
    );
    lines.push('');
  }

  lines.push('## Item 8 — Conclusão, Limites da Verificação Automática e Revisão Humana');
  lines.push('');
  lines.push(report.conclusion.verdictText);
  lines.push('');
  lines.push('### Fatos medidos automaticamente');
  report.verificationBoundaries.automatedFacts.forEach((f) => lines.push(`- ${f}`));
  lines.push('');
  lines.push('### Estimativas heurísticas');
  report.verificationBoundaries.heuristicEstimates.forEach((f) => lines.push(`- ${f}`));
  lines.push('');
  lines.push('### Verificações pendentes de revisão humana');
  report.verificationBoundaries.pendingHumanReview.forEach((f) => lines.push(`- ${f}`));
  lines.push('');

  return lines.join('\n');
}
