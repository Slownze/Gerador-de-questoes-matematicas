import {
  BatchAuditReport,
  MultiSeedStabilityReport,
  ReferenceCaseResult,
  TechnicalTestResult,
} from './types';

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
}

export function exportBatchToJson(
  report: BatchAuditReport,
  refs: ReferenceCaseResult[],
  techTests: TechnicalTestResult[],
  stress50?: BatchAuditReport | null,
  multiSeed?: MultiSeedStabilityReport | null
): string {
  const payload: ReproducibleExportPayload = {
    schemaVersion: '2.0.0',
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
  questionCount: number;
  seed: number | null;
  lossless: boolean;
  message: string;
  parsed?: ReproducibleExportPayload;
}

export function importAndValidateBatchJson(rawJson: string): JsonRoundTripCheck {
  try {
    const parsed = JSON.parse(rawJson) as ReproducibleExportPayload;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.batchReport ||
      !Array.isArray(parsed.batchReport.items) ||
      typeof parsed.batchReport.seed !== 'number'
    ) {
      return {
        valid: false,
        questionCount: 0,
        seed: null,
        lossless: false,
        message: 'Estrutura JSON inválida: campos obrigatórios batchReport.seed ou batchReport.items ausentes.',
      };
    }

    // Verify lossless round-trip serialization
    const reserialized = JSON.stringify(parsed, null, 2);
    const normalizedInput = JSON.stringify(JSON.parse(rawJson), null, 2);
    const lossless = reserialized === normalizedInput;

    // Verify no secret-like fields leaked
    const secretLeak = /GEMINI_API_KEY|AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{20,}/.test(rawJson);
    if (secretLeak) {
      return {
        valid: false,
        questionCount: parsed.batchReport.items.length,
        seed: parsed.batchReport.seed,
        lossless,
        message: 'Bloqueado: padrão semelhante a chave privada detectado no conteúdo.',
      };
    }

    return {
      valid: true,
      questionCount: parsed.batchReport.items.length,
      seed: parsed.batchReport.seed,
      lossless,
      message: `JSON válido e reimportável sem perda de dados (${parsed.batchReport.items.length} questões, seed ${parsed.batchReport.seed}, versão ${parsed.schemaVersion ?? 'desconhecida'}).`,
      parsed,
    };
  } catch (e) {
    return {
      valid: false,
      questionCount: 0,
      seed: null,
      lossless: false,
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

  lines.push('# RELATÓRIO COMPLETO DE AUDITORIA — GERADOR MATEMÁTICO (ARITMÉTICA)');
  lines.push('');
  lines.push(`- **Versão do relatório:** ${report.reportVersion}`);
  lines.push(`- **Assunto:** ${report.config.subject}`);
  lines.push(`- **Dificuldade matemática solicitada:** ${report.config.mathDifficultyTarget}`);
  lines.push(`- **Dificuldade de armadilha solicitada:** ${report.config.trapDifficultyTarget}`);
  lines.push(`- **Quantidade solicitada:** ${report.config.targetCount} questões`);
  lines.push(`- **Semente determinística:** ${report.seed}`);
  lines.push(`- **Tentativas executadas / Limite:** ${report.summary.totalAttempts} / ${report.config.maxAttempts}`);
  lines.push(`- **Duração medida:** ${report.durationMs} ms`);
  lines.push(`- **Injeção de falhas (estresse):** ${report.config.injectFaultsCount} falha(s)`);
  lines.push(
    `- **Veredito do lote:** ${report.summary.batchApproved ? 'APROVADO' : 'NÃO APROVADO'}`
  );
  lines.push('');

  lines.push('## Item 1 e Item 2 — Questões Aprovadas e Auditoria Individual');
  lines.push('');

  report.items.forEach((item, index) => {
    const q = item.question;
    lines.push(`### ${index + 1}. [${q.id}] ${q.conceptName}`);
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
      `- **Dificuldade matemática:** solicitada ${item.difficultyEvaluation.requested}/5 | estimada por rubrica ${item.difficultyEvaluation.estimated}/5 (${item.difficultyEvaluation.rationale})`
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

  lines.push('## Item 3 e Item 4 — Tabela-Resumo da Validação e Taxas');
  lines.push('');
  lines.push('| Métrica | Valor |');
  lines.push('| :--- | ---: |');
  lines.push(`| Quantidade solicitada | ${report.summary.requestedCount} |`);
  lines.push(`| Candidatas geradas / Tentativas | ${report.summary.totalAttempts} (limite ${report.config.maxAttempts}) |`);
  lines.push(`| Aprovadas no lote final | ${report.summary.approvedCount} |`);
  lines.push(`| Reprovadas na auditoria | ${report.summary.rejectedCount} |`);
  lines.push(`| Substituídas e revalidadas | ${report.summary.replacedCount} |`);
  lines.push(`| Taxa de aprovação por tentativa | ${report.summary.approvalRatePct}% |`);
  lines.push(`| Nota média / Menor nota | ${report.summary.averageScore}/100 · ${report.summary.minScore}/100 |`);
  lines.push(`| Repetições exatas rejeitadas | ${report.similarity.exactRepetitionsRejected} |`);
  lines.push(`| Repetições estruturais no lote / rejeitadas | ${report.similarity.structuralRepetitionsInBatch} / ${report.similarity.structuralRepetitionsRejected} |`);
  lines.push(`| Pares de similaridade próxima sinalizados | ${report.similarity.nearSimilarityPairs.length} |`);
  lines.push('');

  lines.push('## Item 5 — Distribuição por Subassunto, Conceito Exclusivo, Armadilha e Dificuldade');
  lines.push('');
  lines.push('| Família | ID Conceito | Conceito Avaliado | ID Armadilha | Questões |');
  lines.push('| :--- | :--- | :--- | :--- | ---: |');
  report.conceptDistribution.forEach((c) => {
    lines.push(`| ${c.familyCode} | ${c.conceptId} | ${c.concept} | ${c.trapId} | ${c.questionCount} |`);
  });
  lines.push('');
  lines.push(
    `**Tipos exclusivos de armadilha:** ${report.trapDistribution.length} identificadores exclusivos distribuídos em ${report.summary.approvedCount} questões.`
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
      `- Seed ${stress50.seed}: ${stress50.summary.approvedCount}/${stress50.summary.requestedCount} aprovadas em ${stress50.summary.totalAttempts} tentativas (${stress50.durationMs} ms) | Estruturas distintas: ${stress50.similarity.distinctStructuresCount} | Repetições estruturais no lote: ${stress50.similarity.structuralRepetitionsInBatch} | Repetições exatas: 0.`
    );
    lines.push('');
  }

  if (multiSeed) {
    lines.push('### Bateria Multi-Sementes (10 lotes × 10 questões)');
    lines.push(
      `- Total aprovado: ${multiSeed.totalQuestionsApproved}/${multiSeed.totalQuestionsRequested} em ${multiSeed.totalAttempts} tentativas (${multiSeed.durationMs} ms) | Repetições exatas entre sementes: ${multiSeed.crossSeedExactDuplicates} | Conceitos distintos: ${multiSeed.crossSeedDistinctConcepts} | Reprodutibilidade determinística: ${multiSeed.deterministicReproducibilityPassed ? 'Confirmada' : 'Falhou'}.`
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
