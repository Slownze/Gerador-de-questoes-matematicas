import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserLaunchMenu } from './components/BrowserLaunchMenu';
import { ExportSection } from './components/ExportSection';
import { OverviewSection } from './components/OverviewSection';
import { QuestionsSection } from './components/QuestionsSection';
import { ReferencesSection } from './components/ReferencesSection';
import { TechnicalTestsSection } from './components/TechnicalTestsSection';
import {
  BatchCancelledError,
  BatchProgressEvent,
  runControlledBatchAsync,
  runMultiSeedStabilityAsync,
  runStress50BatchAsync,
} from './math/asyncRunner';
import { runReferenceCasesVerification } from './math/referenceCases';
import { checkDifficultySupport } from './math/registry';
import { buildAuditMarkdownReport, exportBatchToJson } from './math/reportMarkdown';
import {
  runAsyncExecutionTests,
  runTechnicalTestSuite,
  runUnitAndPropertyTests,
} from './math/technicalTests';
import { BatchAuditReport, MultiSeedStabilityReport, TechnicalTestResult } from './math/types';
import { runControlledBatch } from './math/validator';

type ActiveTab = 'overview' | 'questions' | 'references' | 'technical' | 'export';

export interface ActiveJobState {
  label: string;
  completed: number;
  total: number;
  detail: string;
}

export interface JobStatusNotice {
  kind: 'cancelled' | 'error';
  message: string;
}

function buildDefaultBatchConfig(
  seed: number,
  injectFaultsCount: number,
  targetCount: number,
  requestedMathDifficulty = 3,
  requestedTrapDifficulty = 4
) {
  const support = checkDifficultySupport(requestedMathDifficulty, requestedTrapDifficulty, false);
  const eligible = Math.max(1, support.maxDistinctStructures);
  return {
    subject: 'ARITMETICA' as const,
    targetCount,
    seed,
    requestedMathDifficulty,
    requestedTrapDifficulty,
    maxAttempts: Math.max(targetCount * 4, 40),
    maxStructuralPerTemplate: targetCount <= eligible ? 1 : Math.ceil(targetCount / eligible),
    injectFaultsCount,
    allowDifficultyFlexibility: false,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [questionsPool, setQuestionsPool] = useState<'approved' | 'rejected'>('approved');
  const [testsSubTab, setTestsSubTab] = useState<'regression' | 'unit' | 'stress' | 'lab'>(
    'regression'
  );
  const [seed, setSeed] = useState(202601);
  const [injectFaultsCount, setInjectFaultsCount] = useState(0);
  const [targetCount, setTargetCount] = useState(10);
  const [requestedMathDifficulty, setRequestedMathDifficulty] = useState(3);
  const [requestedTrapDifficulty, setRequestedTrapDifficulty] = useState(4);

  const [report, setReport] = useState<BatchAuditReport>(() =>
    runControlledBatch(buildDefaultBatchConfig(202601, 0, 10, 3, 4))
  );

  const [activeJob, setActiveJob] = useState<ActiveJobState | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatusNotice | null>(null);
  const [techRunTick, setTechRunTick] = useState(0);

  const [stress50Report, setStress50Report] = useState<BatchAuditReport | null>(null);
  const [multiSeedReport, setMultiSeedReport] = useState<MultiSeedStabilityReport | null>(null);
  const [asyncTests, setAsyncTests] = useState<TechnicalTestResult[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  const isBusy = activeJob !== null;

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const referenceCases = useMemo(() => runReferenceCasesVerification(), []);

  const technicalTests = useMemo(() => {
    void techRunTick;
    return runTechnicalTestSuite();
  }, [techRunTick]);

  const unitTests = useMemo(() => {
    void techRunTick;
    return runUnitAndPropertyTests();
  }, [techRunTick]);

  useEffect(() => {
    let active = true;
    runAsyncExecutionTests()
      .then((res) => {
        if (active) setAsyncTests(res);
      })
      .catch(() => {
        if (active) setAsyncTests([]);
      });
    return () => {
      active = false;
    };
  }, [techRunTick]);

  const allTestsForExport = useMemo(
    () => [...unitTests, ...technicalTests, ...asyncTests],
    [unitTests, technicalTests, asyncTests]
  );

  const markdownReport = useMemo(
    () =>
      buildAuditMarkdownReport(
        report,
        referenceCases,
        allTestsForExport,
        stress50Report,
        multiSeedReport
      ),
    [report, referenceCases, allTestsForExport, stress50Report, multiSeedReport]
  );

  const jsonReport = useMemo(
    () =>
      exportBatchToJson(
        report,
        referenceCases,
        allTestsForExport,
        stress50Report,
        multiSeedReport
      ),
    [report, referenceCases, allTestsForExport, stress50Report, multiSeedReport]
  );

  const handleCancelJob = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const updateProgress = useCallback((label: string, ev: BatchProgressEvent) => {
    setActiveJob({
      label,
      completed: ev.completed,
      total: Math.max(1, ev.total),
      detail: ev.detail,
    });
  }, []);

  const handleGenerateWithSeed = useCallback(
    async (
      nextSeed: number,
      nextFaults: number,
      nextTarget: number,
      nextMathDiff = requestedMathDifficulty,
      nextTrapDiff = requestedTrapDifficulty
    ) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setJobStatus(null);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const label =
        nextFaults > 0
          ? `Gerando ${nextTarget} questões (${nextMathDiff}/5 · arm. ${nextTrapDiff}/5) com ${nextFaults} falhas (seed ${nextSeed})`
          : `Gerando lote de ${nextTarget} questões (${nextMathDiff}/5 · arm. ${nextTrapDiff}/5 · seed ${nextSeed})`;

      setActiveJob({
        label,
        completed: 0,
        total: Math.max(1, nextTarget),
        detail: 'Preparando execução assíncrona...',
      });

      try {
        const nextReport = await runControlledBatchAsync(
          buildDefaultBatchConfig(nextSeed, nextFaults, nextTarget, nextMathDiff, nextTrapDiff),
          {
            signal: controller.signal,
            chunkSize: 2,
            onProgress: (ev) => updateProgress(label, ev),
          }
        );
        setSeed(nextSeed);
        setInjectFaultsCount(nextFaults);
        setTargetCount(nextTarget);
        setRequestedMathDifficulty(nextMathDiff);
        setRequestedTrapDifficulty(nextTrapDiff);
        setReport(nextReport);
      } catch (err) {
        if (err instanceof BatchCancelledError) {
          setJobStatus({
            kind: 'cancelled',
            message: `Execução cancelada com segurança (${label}). O lote anterior permanece intacto.`,
          });
        } else {
          setJobStatus({
            kind: 'error',
            message: `Falha ao gerar lote: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      } finally {
        runningRef.current = false;
        abortControllerRef.current = null;
        setActiveJob(null);
      }
    },
    [requestedMathDifficulty, requestedTrapDifficulty, updateProgress]
  );

  const handleRunStress50 = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setJobStatus(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const stressSeed = seed + 50;
    const label = `Lote de estresse de 50 questões (seed ${stressSeed})`;
    setActiveJob({
      label,
      completed: 0,
      total: 50,
      detail: 'Iniciando estresse assíncrono de 50 questões...',
    });

    try {
      const result = await runStress50BatchAsync(stressSeed, {
        signal: controller.signal,
        chunkSize: 3,
        onProgress: (ev) => updateProgress(label, ev),
      });
      setStress50Report(result);
    } catch (err) {
      if (err instanceof BatchCancelledError) {
        setJobStatus({
          kind: 'cancelled',
          message: 'Execução do lote de estresse (50 questões) cancelada pelo usuário.',
        });
      } else {
        setJobStatus({
          kind: 'error',
          message: `Erro no lote de 50 questões: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    } finally {
      runningRef.current = false;
      abortControllerRef.current = null;
      setActiveJob(null);
    }
  }, [seed, updateProgress]);

  const handleRunMultiSeed = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setJobStatus(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const seeds = Array.from({ length: 10 }, (_, i) => seed + i);
    const label = `Bateria multi-sementes (${seeds[0]}–${seeds[seeds.length - 1]})`;
    setActiveJob({
      label,
      completed: 0,
      total: 11,
      detail: 'Iniciando 10 lotes de 10 questões + verificação de determinismo...',
    });

    try {
      const result = await runMultiSeedStabilityAsync(seeds, {
        signal: controller.signal,
        onProgress: (ev) => updateProgress(label, ev),
      });
      setMultiSeedReport(result);
    } catch (err) {
      if (err instanceof BatchCancelledError) {
        setJobStatus({
          kind: 'cancelled',
          message: 'Bateria multi-sementes cancelada pelo usuário.',
        });
      } else {
        setJobStatus({
          kind: 'error',
          message: `Erro na bateria multi-sementes: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    } finally {
      runningRef.current = false;
      abortControllerRef.current = null;
      setActiveJob(null);
    }
  }, [seed, updateProgress]);

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'overview', label: 'Resumo' },
    { id: 'questions', label: 'Questões' },
    { id: 'references', label: 'Referências' },
    { id: 'technical', label: 'Testes' },
    { id: 'export', label: 'Exportar' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Auditoria Matemática
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav
            aria-label="Seções do relatório"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((nav) => {
              const isActive = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-slate-900 border-[#1D4ED8] font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary CTA Action (Open in new browser tab / Bookmark) */}
          <div className="shrink-0">
            <BrowserLaunchMenu />
          </div>
        </div>

        {/* Compact Mobile Navigation Row (only below md) */}
        <div className="md:hidden border-t border-slate-200 px-4 py-2 flex items-center gap-4 overflow-x-auto">
          {navItems.map((nav) => {
            const isActive = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`text-xs whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                  isActive ? 'font-semibold text-[#1D4ED8]' : 'text-slate-600'
                }`}
              >
                {nav.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {activeTab === 'overview' && (
          <OverviewSection
            report={report}
            stress50Report={stress50Report}
            multiSeedReport={multiSeedReport}
            seed={seed}
            isBusy={isBusy}
            activeJob={activeJob}
            jobStatus={jobStatus}
            onCancelJob={handleCancelJob}
            onGenerateWithSeed={handleGenerateWithSeed}
            onRunStress50={handleRunStress50}
            onRunMultiSeed={handleRunMultiSeed}
            onSelectQuestionsTab={(pool = 'approved') => {
              setQuestionsPool(pool);
              setActiveTab('questions');
            }}
            onSelectTestsTab={(sub = 'stress') => {
              setTestsSubTab(sub);
              setActiveTab('technical');
            }}
          />
        )}

        {activeTab === 'questions' && (
          <QuestionsSection
            items={report.items}
            rejectedArchive={report.rejectedArchive}
            initialPool={questionsPool}
          />
        )}

        {activeTab === 'references' && <ReferencesSection cases={referenceCases} />}

        {activeTab === 'technical' && (
          <TechnicalTestsSection
            technicalTests={technicalTests}
            unitTests={unitTests}
            asyncTests={asyncTests}
            stress50Report={stress50Report}
            multiSeedReport={multiSeedReport}
            initialSubTab={testsSubTab}
            isBusy={isBusy}
            activeJob={activeJob}
            jobStatus={jobStatus}
            onCancelJob={handleCancelJob}
            onRerunSuites={() => setTechRunTick((t) => t + 1)}
            onRunStress50={handleRunStress50}
            onRunMultiSeed={handleRunMultiSeed}
          />
        )}

        {activeTab === 'export' && (
          <ExportSection markdown={markdownReport} jsonExport={jsonReport} seed={seed} />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Auditoria de Qualidade · Aritmética ({targetCount}q · Matemática{' '}
            {report.config.mathDifficultyTarget} · Armadilhas {report.config.trapDifficultyTarget}{' '}
            · {report.config.eligibleTemplateCount} moldes elegíveis ·{' '}
            {report.config.allowDifficultyFlexibility ? 'Flexível ±1' : 'Modo estrito'} · Falhas
            injetadas: {injectFaultsCount})
          </span>
          <span className="font-mono tabular-nums">
            Motor racional exato (BigInt) · Schema v2.1.0 · Seed {seed}
          </span>
        </div>
      </footer>
    </div>
  );
}
