import { useMemo, useState } from 'react';
import { BrowserLaunchMenu } from './components/BrowserLaunchMenu';
import { ExportSection } from './components/ExportSection';
import { OverviewSection } from './components/OverviewSection';
import { QuestionsSection } from './components/QuestionsSection';
import { ReferencesSection } from './components/ReferencesSection';
import { TechnicalTestsSection } from './components/TechnicalTestsSection';
import { runReferenceCasesVerification } from './math/referenceCases';
import { buildAuditMarkdownReport, exportBatchToJson } from './math/reportMarkdown';
import { runTechnicalTestSuite, runUnitAndPropertyTests } from './math/technicalTests';
import { BatchAuditReport, MultiSeedStabilityReport } from './math/types';
import {
  runControlledBatch,
  runMultiSeedStabilitySuite,
  runStress50Batch,
} from './math/validator';

type ActiveTab = 'overview' | 'questions' | 'references' | 'technical' | 'export';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [questionsPool, setQuestionsPool] = useState<'approved' | 'rejected'>('approved');
  const [testsSubTab, setTestsSubTab] = useState<'regression' | 'unit' | 'stress' | 'lab'>(
    'regression'
  );
  const [seed, setSeed] = useState(202601);
  const [injectFaultsCount, setInjectFaultsCount] = useState(0);
  const [targetCount, setTargetCount] = useState(10);
  const [isBusy, setIsBusy] = useState(false);
  const [techRunTick, setTechRunTick] = useState(0);

  const [stress50Report, setStress50Report] = useState<BatchAuditReport | null>(null);
  const [multiSeedReport, setMultiSeedReport] = useState<MultiSeedStabilityReport | null>(null);

  const report = useMemo(
    () =>
      runControlledBatch({
        subject: 'ARITMETICA',
        targetCount,
        seed,
        requestedMathDifficulty: 3,
        requestedTrapDifficulty: 4,
        maxAttempts: Math.max(targetCount * 4, 40),
        maxStructuralPerTemplate: targetCount <= 18 ? 1 : 3,
        injectFaultsCount,
        allowDifficultyFlexibility: true,
      }),
    [seed, injectFaultsCount, targetCount]
  );

  const referenceCases = useMemo(() => runReferenceCasesVerification(), []);

  const technicalTests = useMemo(() => {
    void techRunTick;
    return runTechnicalTestSuite();
  }, [techRunTick]);

  const unitTests = useMemo(() => {
    void techRunTick;
    return runUnitAndPropertyTests();
  }, [techRunTick]);

  const allTestsForExport = useMemo(
    () => [...unitTests, ...technicalTests],
    [unitTests, technicalTests]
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

  const handleGenerateWithSeed = (nextSeed: number, nextFaults: number, nextTarget: number) => {
    setIsBusy(true);
    setSeed(nextSeed);
    setInjectFaultsCount(nextFaults);
    setTargetCount(nextTarget);
    setIsBusy(false);
  };

  const handleRunStress50 = () => {
    setIsBusy(true);
    const result = runStress50Batch(seed + 50);
    setStress50Report(result);
    setIsBusy(false);
  };

  const handleRunMultiSeed = () => {
    setIsBusy(true);
    const seeds = Array.from({ length: 10 }, (_, i) => seed + i);
    const result = runMultiSeedStabilitySuite(seeds);
    setMultiSeedReport(result);
    setIsBusy(false);
  };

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
            stress50Report={stress50Report}
            multiSeedReport={multiSeedReport}
            initialSubTab={testsSubTab}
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
            Auditoria de Qualidade · Aritmética (Dificuldade 3/5 · Armadilhas 4/5 · 18 estruturas)
          </span>
          <span className="font-mono tabular-nums">
            Motor racional exato (BigInt) · Seed {seed}
          </span>
        </div>
      </footer>
    </div>
  );
}
