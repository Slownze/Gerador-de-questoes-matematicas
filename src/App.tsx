import { useMemo, useState } from 'react';
import { ExportSection } from './components/ExportSection';
import { OverviewSection } from './components/OverviewSection';
import { QuestionsSection } from './components/QuestionsSection';
import { ReferencesSection } from './components/ReferencesSection';
import { TechnicalTestsSection } from './components/TechnicalTestsSection';
import { runReferenceCasesVerification } from './math/referenceCases';
import { buildAuditMarkdownReport } from './math/reportMarkdown';
import { runTechnicalTestSuite } from './math/technicalTests';
import { runBatchAudit } from './math/validator';

type ActiveTab = 'overview' | 'questions' | 'references' | 'technical' | 'export';

const PRESET_SEEDS = [202601, 202602, 202603, 202604];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [seedIndex, setSeedIndex] = useState(0);
  const [stressMode, setStressMode] = useState(false);
  const [techRunTick, setTechRunTick] = useState(0);

  const currentSeed = PRESET_SEEDS[seedIndex % PRESET_SEEDS.length];

  const report = useMemo(
    () => runBatchAudit(currentSeed, stressMode),
    [currentSeed, stressMode]
  );

  const referenceCases = useMemo(() => runReferenceCasesVerification(), []);

  const technicalTests = useMemo(() => {
    void techRunTick;
    return runTechnicalTestSuite();
  }, [techRunTick]);

  const markdownReport = useMemo(
    () => buildAuditMarkdownReport(report, referenceCases, technicalTests),
    [report, referenceCases, technicalTests]
  );

  const handleNextSeed = () => {
    setSeedIndex((prev) => (prev + 1) % PRESET_SEEDS.length);
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'overview', label: 'Resumo' },
    { id: 'questions', label: '10 Questões' },
    { id: 'references', label: 'Referências' },
    { id: 'technical', label: 'Testes T01–T10' },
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

          {/* Zone 3: 1 Primary CTA Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleNextSeed}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Novo lote
            </button>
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
            onSelectQuestionsTab={() => setActiveTab('questions')}
            onToggleStressMode={() => setStressMode((s) => !s)}
            onNextSeed={handleNextSeed}
          />
        )}

        {activeTab === 'questions' && <QuestionsSection items={report.items} />}

        {activeTab === 'references' && <ReferencesSection cases={referenceCases} />}

        {activeTab === 'technical' && (
          <TechnicalTestsSection
            tests={technicalTests}
            onRerun={() => setTechRunTick((t) => t + 1)}
          />
        )}

        {activeTab === 'export' && (
          <ExportSection markdown={markdownReport} seed={currentSeed} />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Auditoria de Qualidade · Aritmética (Dificuldade 3/5 · Armadilhas 4/5)
          </span>
          <span className="font-mono tabular-nums">
            Motor racional exato (BigInt) · Seed {currentSeed}
          </span>
        </div>
      </footer>
    </div>
  );
}
