import { BatchAuditReport, ReferenceCaseResult, TechnicalTestResult } from './types';

export function buildAuditMarkdownReport(
  report: BatchAuditReport,
  refs: ReferenceCaseResult[],
  techTests: TechnicalTestResult[]
): string {
  const lines: string[] = [];

  lines.push('# RELATÓRIO DE AUDITORIA — GERADOR MATEMÁTICO (ARITMÉTICA)');
  lines.push('');
  lines.push(`- **Assunto:** ${report.config.subject}`);
  lines.push(`- **Dificuldade matemática alvo:** ${report.config.mathDifficultyTarget}`);
  lines.push(`- **Dificuldade de armadilhas alvo:** ${report.config.trapDifficultyTarget}`);
  lines.push(`- **Quantidade alvo:** ${report.config.targetCount} questões`);
  lines.push(`- **Seed determinística:** ${report.seed}`);
  lines.push(`- **Modo estresse (injeção de falhas):** ${report.stressMode ? 'Ativo' : 'Desativado'}`);
  lines.push(
    `- **Status do lote:** ${report.summary.batchApproved ? 'APROVADO (10/10 válidas, nota mínima ≥ 90/100, zero erros críticos)' : 'REPROVADO'}`
  );
  lines.push('');

  lines.push('## 1 e 2. As 10 Questões Geradas e Auditoria Individual');
  lines.push('');

  report.items.forEach((item, index) => {
    const q = item.question;
    lines.push(`### ${index + 1}. [${q.id}] ${q.conceptName} (${q.conceptCode})`);
    if (item.replacedFromId) {
      lines.push(`> *Substituiu a questão reprovada ${item.replacedFromId}.*`);
    }
    lines.push('');
    lines.push(`**Enunciado:** ${q.statement}`);
    lines.push('');
    lines.push('**Alternativas:**');
    q.options.forEach((opt) => {
      lines.push(`- **${opt.letter})** ${opt.text} — *${opt.errorDiagnosis}*`);
    });
    lines.push('');
    lines.push(`- **Resposta correta:** ${q.correctAnswer}`);
    lines.push(`- **Verificação independente:** ${item.independentTrace}`);
    lines.push(`- **Conceito avaliado:** ${q.conceptCode} — ${q.conceptName}`);
    lines.push(`- **Armadilha pretendida:** ${q.intendedTrap}`);
    lines.push(`- **Erro mais provável:** ${q.probableError}`);
    lines.push(
      `- **Dificuldade matemática:** ${q.mathDifficulty}/5 — ${q.mathDifficultyJustification}`
    );
    lines.push(
      `- **Dificuldade da armadilha:** ${q.trapDifficulty}/5 — ${q.trapDifficultyJustification}`
    );
    lines.push(
      `- **Nota de qualidade:** **${item.rubric.total}/100** (Correção ${item.rubric.mathCorrectness}/30 | Parâmetros ${item.rubric.parameterValidity}/15 | Armadilha ${item.rubric.trapQuality}/20 | Dificuldade ${item.rubric.difficultyFit}/15 | Clareza ${item.rubric.statementClarity}/10 | Distratores ${item.rubric.distractorQuality}/10)`
    );
    lines.push(
      `- **Resultado da validação:** **${item.approved ? 'APROVADA' : 'REPROVADA'}** — ${item.justification}`
    );
    lines.push('');
    lines.push('**Resolução passo a passo:**');
    q.stepByStep.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
    lines.push('');
  });

  lines.push('## 3 e 4. Tabela-Resumo da Validação');
  lines.push('');
  lines.push('| Métrica | Valor |');
  lines.push('| :--- | ---: |');
  lines.push(`| Candidatas avaliadas no total | ${report.summary.totalEvaluated} |`);
  lines.push(`| Questões aprovadas no lote final | ${report.summary.approvedCount} |`);
  lines.push(`| Questões reprovadas | ${report.summary.rejectedCount} |`);
  lines.push(`| Questões substituídas | ${report.summary.replacedCount} |`);
  lines.push(`| Nota média do lote final | ${report.summary.averageScore}/100 |`);
  lines.push(`| Menor nota do lote final | ${report.summary.minScore}/100 |`);
  lines.push('');

  lines.push('## 5. Distribuição por Conceito e Tipo de Armadilha');
  lines.push('');
  lines.push('### Por conceito');
  lines.push('| Código | Conceito | Quantidade |');
  lines.push('| :--- | :--- | ---: |');
  report.conceptDistribution.forEach((c) => {
    lines.push(`| ${c.code} | ${c.concept} | ${c.count} |`);
  });
  lines.push('');
  lines.push('### Por tipo de armadilha');
  lines.push('| Tipo de armadilha | Quantidade |');
  lines.push('| :--- | ---: |');
  report.trapDistribution.forEach((t) => {
    lines.push(`| ${t.trapType} | ${t.count} |`);
  });
  lines.push('');

  lines.push('## 6. Problemas Encontrados no Gerador');
  lines.push('');
  report.generatorProblemsFound.forEach((p) => {
    lines.push(`- ${p}`);
  });
  lines.push('');

  lines.push('## 7. Resultado dos Casos Técnicos (T01 a T10) e Referências (1 a 10)');
  lines.push('');
  lines.push('### Suíte Técnica T01–T10 (executada em código TypeScript)');
  lines.push('| ID | Caso Técnico | Resultado | Saída Observada |');
  lines.push('| :--- | :--- | :--- | :--- |');
  techTests.forEach((t) => {
    lines.push(`| ${t.id} | ${t.title} | ${t.passed ? 'PASSOU' : 'FALHOU'} | ${t.observedOutput} |`);
  });
  lines.push('');
  lines.push('### Conferência dos 10 Casos de Referência');
  lines.push('| Caso | Tema | Referência | Calculado | Status |');
  lines.push('| ---: | :--- | :--- | :--- | :--- |');
  refs.forEach((r) => {
    lines.push(
      `| ${r.caseNumber} | ${r.title} | ${r.expectedReference} | ${r.computedByEngine} | ${r.matchesReference ? 'CONFERE' : 'DIVERGE'} |`
    );
  });
  lines.push('');

  lines.push('## 8. Conclusão e Limitações Declaradas');
  lines.push('');
  lines.push(report.conclusion.verdictText);
  lines.push('');
  report.conclusion.caveats.forEach((c) => {
    lines.push(`- ${c}`);
  });

  return lines.join('\n');
}
