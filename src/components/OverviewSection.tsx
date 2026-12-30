import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { SUBJECT_REGISTRY } from '../math/registry';
import { BatchAuditReport, MultiSeedStabilityReport, RejectionCategory } from '../math/types';

interface OverviewSectionProps {
  report: BatchAuditReport;
  stress50Report: BatchAuditReport | null;
  multiSeedReport: MultiSeedStabilityReport | null;
  seed: number;
  isBusy: boolean;
  onGenerateWithSeed: (nextSeed: number, injectFaults: number, targetCount: number) => void;
  onRunStress50: () => void;
  onRunMultiSeed: () => void;
  onSelectQuestionsTab: (initialFilter?: 'approved' | 'rejected') => void;
  onSelectTestsTab: (subtab?: 'stress') => void;
}

const CATEGORY_LABELS: Record<RejectionCategory, string> = {
  ERRO_MATEMATICO: 'Erro matemático / gabarito',
  VIOLACAO_RESTRICAO: 'Violação de domínio ou parâmetro',
  PROBLEMA_TEXTO: 'Ambiguidade ou spoiler textual',
  PROBLEMA_DISTRATOR: 'Distrator equivalente ou sem rota',
  ARMADILHA_INVALIDA: 'Armadilha não comprovada',
  DIFICULDADE_INCOMPATIVEL: 'Divergência na rubrica de dificuldade',
  REPETICAO: 'Repetição exata ou estrutural',
};

export function OverviewSection({
  report,
  stress50Report,
  multiSeedReport,
  seed,
  isBusy,
  onGenerateWithSeed,
  onRunStress50,
  onRunMultiSeed,
  onSelectQuestionsTab,
  onSelectTestsTab,
}: OverviewSectionProps) {
  const [seedInput, setSeedInput] = useState(String(seed));
  const {
    summary,
    config,
    conceptDistribution,
    trapDistribution,
    subtopicDistribution,
    mathDifficultyDistribution,
    trapDifficultyDistribution,
    failureCountsByCategory,
    replacements,
    similarity,
    verificationBoundaries,
    conclusion,
  } = report;

  const appUrl = typeof window !== 'undefined' ? window.location.href : '';
  const totalCategorizedFailures = Object.values(failureCountsByCategory).reduce(
    (a, b) => a + b,
    0
  );

  const parseSeedInput = (): number => {
    const parsed = Number.parseInt(seedInput.trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : seed;
  };

  const handleApplySeed = () => {
    const next = parseSeedInput();
    setSeedInput(String(next));
    onGenerateWithSeed(next, config.injectFaultsCount, 10);
  };

  const handleNextSeed = () => {
    const next = seed + 1;
    setSeedInput(String(next));
    onGenerateWithSeed(next, config.injectFaultsCount, 10);
  };

  const handleToggleFaultInjection = () => {
    const nextFaults = config.injectFaultsCount > 0 ? 0 : 3;
    onGenerateWithSeed(parseSeedInput(), nextFaults, 10);
  };

  const scalabilityBadge =
    stress50Report && multiSeedReport
      ? 'Estresse 50q e 10 sementes executados'
      : conclusion.scalabilityStatus === 'LOTE_ESTRESSE_CONCLUIDO'
      ? 'Lote de estresse executado'
      : conclusion.scalabilityStatus === 'LOTE_PARCIAL_OU_REPROVADO'
      ? 'Lote incompleto ou reprovado'
      : 'Lote aprovado · escalabilidade não demonstrada';

  return (
    <div className="space-y-10">
      {/* Executive Header & Interactive Batch Controls */}
      <section className="flex flex-col gap-6 pb-8 border-b border-slate-200">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
              <span>Assunto: {config.subject}</span>
              <span aria-hidden="true">·</span>
              <span>Matemática {config.mathDifficultyTarget}</span>
              <span aria-hidden="true">·</span>
              <span>Armadilhas {config.trapDifficultyTarget}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Seed {report.seed}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{report.durationMs} ms</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Auditoria do Gerador Matemático
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Lote de {config.targetCount} questões de Aritmética validadas por resolução
              independente em frações exatas (<span className="font-mono text-xs">BigInt</span>),
              prova de armadilhas, rubrica estrutural de dificuldade e controle de repetição em 3
              níveis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onSelectQuestionsTab('approved')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inspecionar {summary.approvedCount} questões
            </button>
            {report.rejectedArchive.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onSelectQuestionsTab('rejected')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border border-red-200 bg-red-50/60 text-red-800 hover:bg-red-100/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver {report.rejectedArchive.length} reprovadas
              </button>
            )}
            <a
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Nova guia
            </a>
          </div>
        </div>

        {/* Controlled Generation & Stress Toolbar */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="seed-input" className="text-xs font-semibold text-slate-600">
              Seed:
            </label>
            <input
              id="seed-input"
              type="number"
              min={1}
              value={seedInput}
              disabled={isBusy}
              onChange={(e) => setSeedInput(e.target.value)}
              className="w-28 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={handleApplySeed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              Gerar 10q
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleNextSeed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Próxima seed
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleToggleFaultInjection}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                config.injectFaultsCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              {config.injectFaultsCount > 0
                ? `Injeção ativa (${config.injectFaultsCount} falhas)`
                : 'Simular 3 falhas'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onRunStress50}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              {stress50Report
                ? `Estresse 50q (${stress50Report.summary.approvedCount}/50)`
                : 'Rodar estresse 50q'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onRunMultiSeed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {multiSeedReport
                ? `10 sementes (${multiSeedReport.totalQuestionsApproved}/${multiSeedReport.totalQuestionsRequested})`
                : 'Rodar 10 sementes'}
            </button>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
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
              {summary.batchApproved ? 'Lote Aprovado' : 'Lote Não Aprovado'}
            </span>
          </div>
          <div className="text-xs text-slate-500">{scalabilityBadge}</div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Aprovadas / Solicitadas</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.approvedCount} / {summary.requestedCount}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {summary.totalAttempts}/{config.maxAttempts} tentativas · taxa {summary.approvalRatePct}%
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Reprovadas / Substituídas</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.rejectedCount} / {summary.replacedCount}
          </div>
          <div className="text-xs text-slate-500">
            {summary.rejectedCount === 0
              ? '0 rejeições não comprova substituição; teste em "Simular 3 falhas" ou T17.'
              : `${summary.revalidatedCount} substituta(s) revalidada(s) integralmente`}
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Nota complementar (média / mín.)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.averageScore} <span className="text-base font-normal text-slate-400">/</span>{' '}
            {summary.minScore}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            0–100 (heurística) · {report.durationMs} ms
          </div>
        </div>
      </section>

      {/* Scalability Summary Banner when Stress 50 or 10-Seed Executed */}
      {(stress50Report || multiSeedReport) && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-xs text-slate-700">
            <div className="text-sm font-semibold text-slate-900">
              Resultados de Escalabilidade Executados nesta Sessão
            </div>
            {stress50Report && (
              <p className="font-mono tabular-nums">
                Lote 50q (seed {stress50Report.seed}): {stress50Report.summary.approvedCount}/50
                aprovadas em {stress50Report.summary.totalAttempts} tentativas (
                {stress50Report.durationMs} ms) · {stress50Report.similarity.distinctStructuresCount}{' '}
                estruturas distintas · {stress50Report.similarity.structuralRepetitionsInBatch}{' '}
                repetições estruturais · 0 repetições exatas.
              </p>
            )}
            {multiSeedReport && (
              <p className="font-mono tabular-nums">
                10 sementes × 10q: {multiSeedReport.totalQuestionsApproved}/
                {multiSeedReport.totalQuestionsRequested} aprovadas em{' '}
                {multiSeedReport.totalAttempts} tentativas ({multiSeedReport.durationMs} ms) ·{' '}
                {multiSeedReport.crossSeedExactDuplicates} duplicatas exatas entre sementes ·
                determinismo: {multiSeedReport.deterministicReproducibilityPassed ? 'OK' : 'FALHOU'}.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onSelectTestsTab('stress')}
            className="px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Abrir detalhes na aba Testes
          </button>
        </section>
      )}

      {/* Validation Metrics & Categorized Failures */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Validation Metrics Table */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Tabela-Resumo da Execução e Repetição
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contagens reais medidas na execução atual (seed {report.seed}).
            </p>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-200">
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Quantidade solicitada</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {summary.requestedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Candidatas geradas / Tentativas</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {summary.totalAttempts} / {config.maxAttempts}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Aprovadas no lote final</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                  {summary.approvedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Reprovadas na auditoria</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-red-700">
                  {summary.rejectedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Substituídas e revalidadas</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                  {summary.replacedCount}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Taxa de aprovação por tentativa</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {summary.approvalRatePct}%
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Repetições exatas rejeitadas</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {similarity.exactRepetitionsRejected}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">
                  Repetições estruturais (no lote / rejeitadas)
                </td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {similarity.structuralRepetitionsInBatch} /{' '}
                  {similarity.structuralRepetitionsRejected}
                </td>
              </tr>
              <tr className="hover:bg-slate-50/60">
                <td className="px-5 py-2.5 text-slate-600">Pares com similaridade próxima</td>
                <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {similarity.nearSimilarityPairs.length}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Categorized Failures & Subtopic Distribution */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Falhas Categorizadas na Auditoria
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ocorrências críticas registradas em candidatas rejeitadas.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold tabular-nums text-slate-700">
                Total: {totalCategorizedFailures}
              </span>
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-200">
                {(Object.keys(CATEGORY_LABELS) as RejectionCategory[]).map((cat) => {
                  const count = failureCountsByCategory[cat];
                  return (
                    <tr key={cat} className="hover:bg-slate-50/60">
                      <td className="px-5 py-2.5 text-slate-700">{CATEGORY_LABELS[cat]}</td>
                      <td className="px-5 py-2.5 font-mono text-slate-400">{cat}</td>
                      <td
                        className={`px-5 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          count > 0 ? 'text-red-700' : 'text-slate-500'
                        }`}
                      >
                        {count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Distribuição por Subassunto ({subtopicDistribution.length} subassuntos)
              </h2>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
              {subtopicDistribution.map((st) => (
                <div key={st.subtopic} className="flex items-baseline justify-between gap-2">
                  <span className="text-slate-700">{st.subtopic}</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {st.questionCount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Concept, Unique Trap ID, and Difficulty Distributions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Distribuição por Família, Conceito Exclusivo e Armadilha
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Código de família (ex.: ARI-02) separado do identificador exclusivo de conceito e do
              identificador exclusivo de armadilha ({trapDistribution.length} tipos exclusivos de
              armadilha em {summary.approvedCount} questões).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
                  <th className="px-4 py-2.5 text-left">Família</th>
                  <th className="px-4 py-2.5 text-left">ID Conceito</th>
                  <th className="px-4 py-2.5 text-left">Conceito</th>
                  <th className="px-4 py-2.5 text-left">ID Armadilha</th>
                  <th className="px-4 py-2.5 text-right">Qtd</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {conceptDistribution.map((row) => (
                  <tr key={row.conceptId} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {row.familyCode}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {row.conceptId}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800">{row.concept}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {row.trapId}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.questionCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Difficulty Requested vs Estimated */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Dificuldade Solicitada vs. Estimada
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Estimativa heurística por rubrica estrutural de 7 fatores (não equivale a calibração
              psicométrica com estudantes reais).
            </p>
          </div>
          <div className="divide-y divide-slate-200">
            <div className="p-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Dificuldade Matemática (escala 1–5)
              </div>
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-1.5 text-left font-sans">Nível</th>
                    <th className="py-1.5 text-right font-sans">Solicitada</th>
                    <th className="py-1.5 text-right font-sans">Estimada (rubrica)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mathDifficultyDistribution.map((row) => (
                    <tr key={row.level}>
                      <td className="py-1.5 text-slate-700">{row.level}/5</td>
                      <td className="py-1.5 text-right text-slate-600">{row.requestedCount}</td>
                      <td className="py-1.5 text-right font-semibold text-slate-900">
                        {row.estimatedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Sutileza da Armadilha (escala 0–5)
              </div>
              <table className="w-full text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-1.5 text-left font-sans">Nível</th>
                    <th className="py-1.5 text-right font-sans">Solicitada</th>
                    <th className="py-1.5 text-right font-sans">Validada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trapDifficultyDistribution.map((row) => (
                    <tr key={row.level}>
                      <td className="py-1.5 text-slate-700">{row.level}/5</td>
                      <td className="py-1.5 text-right text-slate-600">{row.requestedCount}</td>
                      <td className="py-1.5 text-right font-semibold text-slate-900">
                        {row.validatedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Problems Found & Replacement Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Registro de Problemas e Substituições
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Candidatas reprovadas ficam arquivadas para inspeção com motivo categorizado; nenhuma
            substituta entra sem passar por todas as etapas de validação.
          </p>
        </div>

        <div className="p-5 space-y-4">
          <ul className="space-y-2 text-sm text-slate-700">
            {report.generatorProblemsFound.map((msg, i) => (
              <li key={i} className="flex items-start gap-2.5">
                {summary.rejectedCount > 0 || !summary.batchApproved ? (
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
                    <th className="py-2 pr-4 text-left">Categorias</th>
                    <th className="py-2 pr-4 text-left">Motivo Crítico</th>
                    <th className="py-2 text-left">Substituta Revalidada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {replacements.map((rep) => (
                    <tr key={rep.rejectedId}>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-red-700 whitespace-nowrap">
                        {rep.rejectedId} ({rep.rejectedScore}/100)
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-600 whitespace-nowrap">
                        {rep.categories.join(', ')}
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

      {/* Verification Boundaries & Extensible Subject Architecture */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Conclusão, Limites da Verificação e Revisão Humana
          </h2>
          <span className="text-xs font-semibold text-slate-700">{scalabilityBadge}</span>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">{conclusion.verdictText}</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-200 text-xs">
          <div className="space-y-2">
            <div className="font-semibold text-emerald-800">Fatos medidos automaticamente</div>
            <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
              {verificationBoundaries.automatedFacts.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-amber-800">Estimativas heurísticas</div>
            <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
              {verificationBoundaries.heuristicEstimates.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-slate-900">
              Verificações pendentes de revisão humana
            </div>
            <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
              {verificationBoundaries.pendingHumanReview.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Extensible Subject Registry Status */}
        <div className="pt-4 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Arquitetura extensível de assuntos (registro atual)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {Object.values(SUBJECT_REGISTRY).map((subj) => (
              <div
                key={subj.id}
                className="p-3 rounded-md border border-slate-200 bg-slate-50/50 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{subj.name}</span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      subj.implemented ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {subj.implemented ? 'Implementado (18)' : 'Planejado'}
                  </span>
                </div>
                <p className="text-slate-500 leading-snug">
                  {subj.plannedSubtopics.slice(0, 4).join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
