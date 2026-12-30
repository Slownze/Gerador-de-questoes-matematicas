import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { BatchAuditReport } from '../math/types';

interface OverviewSectionProps {
  report: BatchAuditReport;
  onSelectQuestionsTab: () => void;
  onToggleStressMode: () => void;
  onNextSeed: () => void;
}

export function OverviewSection({
  report,
  onSelectQuestionsTab,
  onToggleStressMode,
  onNextSeed,
}: OverviewSectionProps) {
  const { summary, config, conceptDistribution, trapDistribution, replacements, conclusion } =
    report;

  return (
    <div className="space-y-10">
      {/* Executive Header & Controls */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-200">
        <div className="space-y-3 max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
            <span>Assunto: {config.subject}</span>
            <span aria-hidden="true">·</span>
            <span>Matemática {config.mathDifficultyTarget}</span>
            <span aria-hidden="true">·</span>
            <span>Armadilhas {config.trapDifficultyTarget}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Seed {report.seed}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Relatório de Auditoria do Gerador Matemático
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Validação determinística de {config.targetCount} questões inéditas de Aritmética com
            resolução independente por frações exatas (<span className="font-mono text-xs">BigInt</span>),
            rubrica ponderada de 0 a 100 pontos e substituição automática de itens reprovados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleStressMode}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              report.stressMode
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            {report.stressMode ? 'Modo estresse: ativo (2 falhas)' : 'Simular falhas do gerador'}
          </button>

          <button
            type="button"
            onClick={onNextSeed}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Alternar seed
          </button>

          <button
            type="button"
            onClick={onSelectQuestionsTab}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspecionar 10 questões
          </button>
        </div>
      </section>

      {/* Primary KPI Strip (Single elevation, hairline dividers, tabular numbers) */}
      <section className="bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Veredito do lote</div>
          <div className="flex items-center gap-2">
            {summary.batchApproved ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <XCircle className="w-5 h-5 text-red-700 shrink-0" aria-hidden="true" />
            )}
            <span
              className={`text-lg font-bold tracking-tight ${
                summary.batchApproved ? 'text-emerald-800' : 'text-red-800'
              }`}
            >
              {summary.batchApproved ? 'Lote Aprovado' : 'Lote Reprovado'}
            </span>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            Exigência: 10/10 válidas e nota ≥ 90
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Aprovadas no lote final</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.approvedCount} / {config.targetCount}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {summary.totalEvaluated} candidatas avaliadas no ciclo
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Reprovadas / Substituídas</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.rejectedCount} / {summary.replacedCount}
          </div>
          <div className="text-xs text-slate-500">
            {summary.rejectedCount === 0
              ? 'Nenhuma rejeição neste seed'
              : 'Todas substituídas e revalidadas'}
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Nota média / Menor nota</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.averageScore} <span className="text-base font-normal text-slate-400">/</span>{' '}
            {summary.minScore}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            Escala ponderada de 0 a 100 pontos
          </div>
        </div>
      </section>

      {/* Sections 4 & 5: Summary Table & Concept/Trap Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Section 4: Summary Table */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Tabela-Resumo da Validação
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contagem real de candidatas geradas, aprovadas, reprovadas e substituídas.
            </p>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-200">
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-3 text-slate-600">Questões geradas inicialmente</td>
                <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                  10
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-3 text-slate-600">Aprovadas no lote final</td>
                <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                  {summary.approvedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-3 text-slate-600">Reprovadas na auditoria</td>
                <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-red-700">
                  {summary.rejectedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-3 text-slate-600">Substituídas e revalidadas</td>
                <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-amber-700">
                  {summary.replacedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-3 text-slate-600">Total de avaliações executadas</td>
                <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {summary.totalEvaluated}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-3 text-slate-600">Erros críticos no lote final</td>
                <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                  0
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Section 5: Concept Distribution */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Distribuição por Conceito e Armadilha
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cobertura estrutural das 10 questões finais sem repetição de molde.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-2.5 text-left">Código</th>
                  <th className="px-5 py-2.5 text-left">Conceito Avaliado</th>
                  <th className="px-5 py-2.5 text-right">Qtd</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {conceptDistribution.map((row) => (
                  <tr key={`${row.code}-${row.concept}`} className="hover:bg-slate-50/60">
                    <td className="px-5 py-2.5 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="px-5 py-2.5 text-slate-700">{row.concept}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/40">
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Tipos de armadilha cobertos ({trapDistribution.length} distintos)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-600">
              {trapDistribution.map((t) => (
                <div key={t.trapType} className="flex items-baseline justify-between gap-2">
                  <span className="truncate" title={t.trapType}>
                    {t.trapType}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                    {t.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 6: Problems Found & Replacement Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Problemas Encontrados no Gerador e Registro de Substituições
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Qualquer item com erro crítico ou nota inferior a 90/100 é bloqueado e substituído por
              molde reserva antes da revalidação do lote.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <ul className="space-y-2 text-sm text-slate-700">
            {report.generatorProblemsFound.map((msg, i) => (
              <li key={i} className="flex items-start gap-2.5">
                {summary.rejectedCount > 0 ? (
                  <AlertTriangle
                    className="w-4 h-4 text-amber-700 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>{msg}</span>
              </li>
            ))}
          </ul>

          {replacements.length > 0 && (
            <div className="pt-4 border-t border-slate-200 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2 pr-4 text-left">Reprovada</th>
                    <th className="py-2 pr-4 text-right">Nota</th>
                    <th className="py-2 pr-4 text-left">Motivo Crítico</th>
                    <th className="py-2 text-left">Substituta Aprovada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {replacements.map((rep) => (
                    <tr key={rep.rejectedId}>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-red-700 whitespace-nowrap">
                        {rep.rejectedId}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                        {rep.rejectedScore}/100
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {rep.criticalErrors.join(' · ')}
                      </td>
                      <td className="py-2.5 font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {rep.replacedById} ({rep.replacedByTemplateId})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Section 8: Conclusion & Honest Technical Limitations */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Conclusão sobre Aptidão para Lotes Maiores
          </h2>
          <span
            className={`text-xs font-semibold ${
              conclusion.readyForLargerBatches ? 'text-emerald-800' : 'text-amber-800'
            }`}
          >
            {conclusion.readyForLargerBatches
              ? 'Apto com expansão de catálogo'
              : 'Lote saneado após substituição de falhas'}
          </span>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
          {conclusion.verdictText}
        </p>

        <div className="pt-4 border-t border-slate-200 space-y-2">
          <div className="text-xs font-semibold text-slate-600">
            Escopo efetivamente verificado e limitações declaradas
          </div>
          <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-5">
            {conclusion.caveats.map((caveat, i) => (
              <li key={i} className="leading-relaxed">
                {caveat}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
