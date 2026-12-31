import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import type { ActiveJobState, JobStatusNotice } from '../App';
import { getArithmeticCoverageMatrix, SUBJECT_REGISTRY } from '../math/registry';
import { formatMetricPct, formatMetricScore } from '../math/reportMarkdown';
import { BatchAuditReport, MultiSeedStabilityReport, RejectionCategory } from '../math/types';

interface OverviewSectionProps {
  report: BatchAuditReport;
  stress50Report: BatchAuditReport | null;
  multiSeedReport: MultiSeedStabilityReport | null;
  seed: number;
  isBusy: boolean;
  activeJob: ActiveJobState | null;
  jobStatus: JobStatusNotice | null;
  onCancelJob: () => void;
  onGenerateWithSeed: (
    nextSeed: number,
    injectFaults: number,
    targetCount: number,
    requestedMathDifficulty?: number,
    requestedTrapDifficulty?: number
  ) => void;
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
  activeJob,
  jobStatus,
  onCancelJob,
  onGenerateWithSeed,
  onRunStress50,
  onRunMultiSeed,
  onSelectQuestionsTab,
  onSelectTestsTab,
}: OverviewSectionProps) {
  const [seedInput, setSeedInput] = useState(String(seed));

  useEffect(() => {
    setSeedInput(String(seed));
  }, [seed]);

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
    slotRecords,
    invariantChecks,
    similarity,
    verificationBoundaries,
    conclusion,
  } = report;

  const appUrl = typeof window !== 'undefined' ? window.location.href : '';
  const totalCategorizedFailures = Object.values(failureCountsByCategory).reduce(
    (a, b) => a + b,
    0
  );
  const invariantsPassed = invariantChecks.filter((c) => c.passed).length;
  const nonTrivialSlots = slotRecords.filter(
    (sl) => sl.requiredReplacement || sl.status === 'unfilled'
  );
  const catalogCoverage = getArithmeticCoverageMatrix();

  const parseSeedInput = (): number => {
    const parsed = Number.parseInt(seedInput.trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : seed;
  };

  const handleApplySeed = () => {
    const next = parseSeedInput();
    setSeedInput(String(next));
    onGenerateWithSeed(
      next,
      config.injectFaultsCount,
      config.targetCount,
      config.requestedMathDifficulty,
      config.requestedTrapDifficulty
    );
  };

  const handleNextSeed = () => {
    const next = seed + 1;
    setSeedInput(String(next));
    onGenerateWithSeed(
      next,
      config.injectFaultsCount,
      config.targetCount,
      config.requestedMathDifficulty,
      config.requestedTrapDifficulty
    );
  };

  const handleToggleFaultInjection = () => {
    const nextFaults = config.injectFaultsCount > 0 ? 0 : Math.min(3, config.targetCount);
    onGenerateWithSeed(
      parseSeedInput(),
      nextFaults,
      config.targetCount,
      config.requestedMathDifficulty,
      config.requestedTrapDifficulty
    );
  };

  const handleChangeMathDifficulty = (nextLevel: number) => {
    const supportedCount = catalogCoverage.mathDifficultyCounts[nextLevel as 1 | 2 | 3 | 4 | 5] ?? 0;
    const nextTarget = supportedCount > 0 ? Math.min(10, supportedCount) : config.targetCount;
    const nextFaults = Math.min(config.injectFaultsCount, nextTarget);
    onGenerateWithSeed(
      parseSeedInput(),
      nextFaults,
      nextTarget,
      nextLevel,
      config.requestedTrapDifficulty
    );
  };

  const handleChangeTrapDifficulty = (nextTrap: number) => {
    onGenerateWithSeed(
      parseSeedInput(),
      config.injectFaultsCount,
      config.targetCount,
      config.requestedMathDifficulty,
      nextTrap
    );
  };

  const scalabilityBadge =
    stress50Report && multiSeedReport
      ? 'Estresse 50q e 10 sementes executados'
      : conclusion.scalabilityStatus === 'LOTE_ESTRESSE_CONCLUIDO'
        ? 'Lote de estresse executado'
        : conclusion.scalabilityStatus === 'LOTE_PARCIAL_OU_REPROVADO'
          ? 'Lote incompleto ou reprovado'
          : 'Lote aprovado · escalabilidade não demonstrada';

  const progressPct = activeJob
    ? Math.min(100, Math.round((activeJob.completed / Math.max(1, activeJob.total)) * 100))
    : 0;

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
              <span>
                {config.allowDifficultyFlexibility ? 'Flexível ±1' : 'Modo estrito'} (
                {config.eligibleTemplateCount} moldes)
              </span>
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
              rastreamento por vaga, prova de armadilhas, rubrica estrutural de dificuldade e
              controle de repetição em 3 níveis.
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
              Gerar {config.targetCount}q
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
            <label htmlFor="math-diff-select" className="text-xs font-semibold text-slate-600 ml-1">
              Mat.:
            </label>
            <select
              id="math-diff-select"
              value={config.requestedMathDifficulty}
              disabled={isBusy}
              onChange={(e) => handleChangeMathDifficulty(Number(e.target.value))}
              className="px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8] disabled:opacity-50"
            >
              {([1, 2, 3, 4, 5] as const).map((lvl) => {
                const count = catalogCoverage.mathDifficultyCounts[lvl];
                return (
                  <option key={lvl} value={lvl} disabled={count === 0}>
                    {count > 0 ? `${lvl}/5 (${count} moldes)` : `${lvl}/5 — sem cobertura`}
                  </option>
                );
              })}
            </select>
            <label htmlFor="trap-diff-select" className="text-xs font-semibold text-slate-600">
              Arm.:
            </label>
            <select
              id="trap-diff-select"
              value={config.requestedTrapDifficulty}
              disabled={isBusy}
              onChange={(e) => handleChangeTrapDifficulty(Number(e.target.value))}
              className="px-2 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8] disabled:opacity-50"
            >
              {([0, 1, 2, 3, 4, 5] as const).map((lvl) => {
                const count = catalogCoverage.trapDifficultyCounts[lvl];
                return (
                  <option key={lvl} value={lvl} disabled={count === 0}>
                    {count > 0 ? `${lvl}/5 (${count} moldes)` : `${lvl}/5 — sem cobertura`}
                  </option>
                );
              })}
            </select>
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

        {/* Live Async Execution Progress & Safe Cancel */}
        {activeJob && (
          <div
            role="status"
            aria-live="polite"
            className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-slate-900">{activeJob.label}</div>
                <div className="text-xs font-mono text-slate-600">{activeJob.detail}</div>
              </div>
              <button
                type="button"
                onClick={onCancelJob}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-red-200 bg-white text-red-700 hover:bg-red-50 whitespace-nowrap cursor-pointer"
              >
                <Square className="w-3 h-3" aria-hidden="true" />
                Cancelar execução
              </button>
            </div>
            <div className="w-full h-1.5 bg-blue-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Cancelled / Error Feedback Notice */}
        {jobStatus && !activeJob && (
          <div
            className={`rounded-lg border px-4 py-3 text-xs flex items-center gap-2 ${
              jobStatus.kind === 'error'
                ? 'bg-red-50/70 border-red-200 text-red-900'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{jobStatus.message}</span>
          </div>
        )}
      </section>

      {/* Primary KPI Strip (Explicit Denominators) */}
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
          <div className="text-xs text-slate-500">
            {scalabilityBadge} · Invariantes {invariantsPassed}/{invariantChecks.length}
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Preenchimento do lote</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.approvedCount} / {summary.requestedCount}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            preench. {formatMetricPct(summary.batchFillRatePct)}
            {summary.unfilledSlotsCount > 0
              ? ` · ${summary.unfilledSlotsCount} em aberto`
              : ` · 1ª aval.: ${summary.firstPassApprovedCount}, subst.: ${summary.finalEnteredAsReplacementCount}`}
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Tentativas e taxa por tentativa</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.totalAttempts}{' '}
            <span className="text-base font-normal text-slate-400">/ {config.maxAttempts}</span>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            aprov. {formatMetricPct(summary.attemptApprovalRatePct)} · reprov.{' '}
            {formatMetricPct(summary.attemptRejectionRatePct)}
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">
            Reprovadas / Substituições concluídas
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary.rejectedCount} <span className="text-base font-normal text-slate-400">/</span>{' '}
            {summary.replacedCount}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {summary.rejectedSlotsCount === 0
              ? `nota ${formatMetricScore(summary.averageScore)} · 0 vagas c/ rejeição`
              : `${summary.replacedCount}/${summary.rejectedSlotsCount} vagas (${formatMetricPct(summary.replacementRatePct)}) · nota ${formatMetricScore(summary.averageScore)}`}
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
                aprovadas em {stress50Report.summary.totalAttempts} tentativas (aprov./tent.{' '}
                {formatMetricPct(stress50Report.summary.attemptApprovalRatePct)} · preench.{' '}
                {formatMetricPct(stress50Report.summary.batchFillRatePct)} ·{' '}
                {stress50Report.durationMs} ms) · {stress50Report.similarity.distinctStructuresCount}{' '}
                estruturas distintas · {stress50Report.similarity.structuralRepetitionsInBatch}{' '}
                repetições estruturais · 0 exatas.
              </p>
            )}
            {multiSeedReport && (
              <p className="font-mono tabular-nums">
                10 sementes × 10q: {multiSeedReport.totalQuestionsApproved}/
                {multiSeedReport.totalQuestionsRequested} aprovadas em{' '}
                {multiSeedReport.totalAttempts} tentativas (aprov./tent.{' '}
                {formatMetricPct(multiSeedReport.aggregateAttemptApprovalRatePct)} ·{' '}
                {multiSeedReport.durationMs} ms) · {multiSeedReport.crossSeedExactDuplicates}{' '}
                duplicatas exatas entre seeds · determinismo:{' '}
                {multiSeedReport.deterministicReproducibilityPassed ? 'OK' : 'FALHOU'}.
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
              Tabela-Resumo da Execução, Contadores e Taxas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contagens e denominadores explícitos medidos na seed {report.seed} (tempo separado:{' '}
              {report.durationMs} ms).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <tbody className="divide-y divide-slate-200">
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">Quantidade solicitada (vagas)</td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {summary.requestedCount}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Tentativas executadas / Limite{' '}
                    {summary.maxAttemptsReached ? '(limite atingido)' : ''}
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {summary.totalAttempts} / {config.maxAttempts}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Candidatos construídos / Sem candidato válido
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {summary.generatedCandidatesCount} / {summary.attemptsWithoutValidCandidate}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Aprovadas (1ª avaliação + substitutas finais)
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-emerald-700">
                    {summary.approvedCount} ({summary.firstPassApprovedCount} +{' '}
                    {summary.finalEnteredAsReplacementCount})
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">Vagas não preenchidas</td>
                  <td
                    className={`px-5 py-2 text-right font-mono font-semibold tabular-nums ${
                      summary.unfilledSlotsCount > 0 ? 'text-red-700' : 'text-slate-600'
                    }`}
                  >
                    {summary.unfilledSlotsCount}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Candidatos reprovados (exatas / estruturais)
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-red-700">
                    {summary.rejectedCount} ({summary.rejectedByExactRepetitionCount} /{' '}
                    {summary.rejectedByStructuralRepetitionCount})
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Substituições concluídas / Vagas com rejeição
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-amber-700">
                    {summary.replacedCount} / {summary.rejectedSlotsCount}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Taxa de aprovação por tentativa (aprov./tent.)
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatMetricPct(summary.attemptApprovalRatePct)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Taxa de rejeição por tentativa (reprov./tent.)
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatMetricPct(summary.attemptRejectionRatePct)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Taxa de preenchimento (aprov./solicit.)
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatMetricPct(summary.batchFillRatePct)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Taxa de conclusão de substituições
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatMetricPct(summary.replacementRatePct)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Nota complementar (média / mín.) — heurística
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatMetricScore(summary.averageScore)} · {formatMetricScore(summary.minScore)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Repetições estruturais no lote / Similares próximos
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {similarity.structuralRepetitionsInBatch} / {similarity.nearSimilarityPairs.length}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/60">
                  <td className="px-5 py-2 text-slate-600">
                    Diversidade (instâncias / estruturas / procedimentos / conceitos)
                  </td>
                  <td className="px-5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {similarity.uniqueInstancesCount ?? summary.approvedCount} /{' '}
                    {similarity.distinctStructuresCount} /{' '}
                    {similarity.distinctProceduresCount ?? '-'} /{' '}
                    {similarity.distinctConceptsCount ?? conceptDistribution.length}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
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
            <div className="overflow-x-auto">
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
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Distribuição por Subassunto ({subtopicDistribution.length} subassuntos ·{' '}
                {report.templateDistribution.length} moldes)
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
              Estimativa heurística por rubrica estrutural de 7 fatores sensível à instância (não
              equivale a calibração psicométrica empírica).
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
                Sutileza da Armadilha (escala 0–5 · 5 critérios verificáveis)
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

            <div className="px-4 py-3 bg-slate-50/70 text-[11px] text-slate-600 leading-relaxed space-y-1">
              <div className="font-semibold text-slate-700">
                Cobertura declarada do catálogo atual ({catalogCoverage.totalTemplates} moldes):
              </div>
              <p>
                Matemática: {catalogCoverage.mathDifficultyCounts[3]} moldes em 3/5 e{' '}
                {catalogCoverage.mathDifficultyCounts[4]} em 4/5 (níveis{' '}
                {catalogCoverage.unsupportedMathLevels.join(', ')} bloqueados por ausência de
                cobertura). Armadilhas: {catalogCoverage.trapDifficultyCounts[4]} moldes em sutileza
                estrutural 4/5 (níveis {catalogCoverage.unsupportedTrapLevels.join(', ')} bloqueados;
                sutileza cognitiva empírica não medida). Política ativa:{' '}
                <span className="font-semibold text-slate-700">
                  {config.allowDifficultyFlexibility
                    ? 'Flexibilidade explícita (±1)'
                    : 'Modo estrito (zero substituição silenciosa)'}
                </span>
                .
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Problems Found, Per-Slot Audit & Replacement Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Registro de Problemas, Vagas e Substituições
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cada vaga preserva todas as tentativas, rejeições intermediárias e a substituta
            efetivamente revalidada.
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
                    <th className="py-2 pr-4 text-left">Vaga</th>
                    <th className="py-2 pr-4 text-left">Reprovada Inicial</th>
                    <th className="py-2 pr-4 text-left">Intermediárias</th>
                    <th className="py-2 pr-4 text-left">Motivo Crítico</th>
                    <th className="py-2 text-left">Substituta Revalidada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {replacements.map((rep) => (
                    <tr key={`${rep.slotIndex}-${rep.rejectedId}`}>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        #{String(rep.slotIndex).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-red-700 whitespace-nowrap">
                        {rep.rejectedId} ({rep.rejectedScore}/100)
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-600 whitespace-nowrap">
                        {rep.intermediateRejectedIds.length > 0
                          ? rep.intermediateRejectedIds.join(', ')
                          : '0'}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {rep.criticalErrors.join(' · ')}
                      </td>
                      <td className="py-2.5 font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {rep.replacedById} (tent. #{rep.replacedByAttemptNumber})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {nonTrivialSlots.some((s) => s.status === 'unfilled') && (
            <div className="pt-4 border-t border-slate-200 text-xs text-red-800 space-y-1">
              <div className="font-semibold">Vagas não preenchidas ao final da execução:</div>
              <div className="font-mono">
                {nonTrivialSlots
                  .filter((s) => s.status === 'unfilled')
                  .map(
                    (s) =>
                      `Vaga #${String(s.slotIndex).padStart(2, '0')} (${s.rejectedCandidateIds.length} rejeições)`
                  )
                  .join(' · ')}
              </div>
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
