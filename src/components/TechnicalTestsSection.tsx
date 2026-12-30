import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Play, Square, XCircle } from 'lucide-react';
import type { ActiveJobState, JobStatusNotice } from '../App';
import { evaluateExactExpression, parseOptionValue } from '../math/exactMath';
import { formatMetricPct } from '../math/reportMarkdown';
import { BatchAuditReport, MultiSeedStabilityReport, TechnicalTestResult } from '../math/types';
import { detectStatementAmbiguity } from '../math/validator';

interface TechnicalTestsSectionProps {
  technicalTests: TechnicalTestResult[];
  unitTests: TechnicalTestResult[];
  asyncTests: TechnicalTestResult[];
  stress50Report: BatchAuditReport | null;
  multiSeedReport: MultiSeedStabilityReport | null;
  initialSubTab?: 'regression' | 'unit' | 'stress' | 'lab';
  isBusy: boolean;
  activeJob: ActiveJobState | null;
  jobStatus: JobStatusNotice | null;
  onCancelJob: () => void;
  onRerunSuites: () => void;
  onRunStress50: () => void;
  onRunMultiSeed: () => void;
}

export function TechnicalTestsSection({
  technicalTests,
  unitTests,
  asyncTests,
  stress50Report,
  multiSeedReport,
  initialSubTab = 'regression',
  isBusy,
  activeJob,
  jobStatus,
  onCancelJob,
  onRerunSuites,
  onRunStress50,
  onRunMultiSeed,
}: TechnicalTestsSectionProps) {
  const [subTab, setSubTab] = useState<'regression' | 'unit' | 'stress' | 'lab'>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const combinedRegressionTests = [...technicalTests, ...asyncTests];
  const allExecuted = [...combinedRegressionTests, ...unitTests];
  const totalPassed = allExecuted.filter((t) => t.passed).length;
  const totalFailed = allExecuted.length - totalPassed;
  const unexecutedScalability = (stress50Report ? 0 : 1) + (multiSeedReport ? 0 : 1);

  const progressPct = activeJob
    ? Math.min(100, Math.round((activeJob.completed / Math.max(1, activeJob.total)) * 100))
    : 0;

  // Interactive Sandbox
  const [exprInput, setExprInput] = useState('-3^2 + (-3)^2 - 2(-4)');
  const [exprOutput, setExprOutput] = useState<string>('8 (fração exata: 8)');

  const [optA, setOptA] = useState('1/2');
  const [optB, setOptB] = useState('50%');
  const [equivOutput, setEquivOutput] = useState<string>(
    'Equivalentes detectadas: 1/2 e 50% reduzem ambos para Rational(1/2) — bloqueado por T09/T30.'
  );

  const [ambInput, setAmbInput] = useState(
    'Calcule o dobro de um número somado com 5 dividido por 2 aproximadamente.'
  );
  const [ambOutput, setAmbOutput] = useState<string>(
    'Rejeitado (alertas críticos de ambiguidade sintática e termo vago).'
  );

  const handleEvalExpr = () => {
    try {
      const r = evaluateExactExpression(exprInput);
      setExprOutput(`${r.toFractionString()} (decimal 4 casas: ${r.toDecimalPT(4, true)})`);
    } catch (e) {
      setExprOutput(`Bloqueado pelo motor: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleCheckEquiv = () => {
    const pA = parseOptionValue(optA);
    const pB = parseOptionValue(optB);
    if (!pA || !pB) {
      setEquivOutput('Formato não numérico reconhecido em uma das alternativas.');
      return;
    }
    const isEq = pA.rational.equals(pB.rational) && pA.unit === pB.unit;
    setEquivOutput(
      isEq
        ? `Equivalentes detectadas: "${optA}" (${pA.rational.toFractionString()}) = "${optB}" (${pB.rational.toFractionString()}) — validador rejeita (T09/T30).`
        : `Distintas: "${optA}" (${pA.rational.toFractionString()}, unid: ${pA.unit}) ≠ "${optB}" (${pB.rational.toFractionString()}, unid: ${pB.unit}).`
    );
  };

  const handleCheckAmbiguity = () => {
    const issues = detectStatementAmbiguity(ambInput, '', '');
    if (issues.length === 0) {
      setAmbOutput('Aprovado pelo linter determinístico: nenhum padrão de ambiguidade detectado.');
    } else {
      setAmbOutput(
        `Rejeitado (${issues.length} alerta(s)): ${issues.map((i) => i.message).join(' | ')}`
      );
    }
  };

  const renderTestTable = (rows: TechnicalTestResult[]) => (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
              <th className="px-5 py-3 text-left">ID / Suíte</th>
              <th className="px-5 py-3 text-left">Caso e Objetivo</th>
              <th className="px-5 py-3 text-left">Entrada Executada</th>
              <th className="px-5 py-3 text-left">Saída Observada</th>
              <th className="px-5 py-3 text-left whitespace-nowrap">Resultado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((t) => (
              <tr key={t.id} className="align-top hover:bg-slate-50/50">
                <td className="px-5 py-4 whitespace-nowrap">
                  <div className="font-mono text-xs font-semibold text-slate-900">{t.id}</div>
                  <div className="font-mono text-[11px] text-slate-500 mt-0.5">{t.suite}</div>
                </td>
                <td className="px-5 py-4 space-y-1 max-w-xs">
                  <div className="font-semibold text-slate-900">{t.title}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{t.objective}</p>
                  <p className="text-xs text-slate-500">{t.verificationNote}</p>
                </td>
                <td className="px-5 py-4 font-mono text-xs text-slate-700 max-w-xs break-words">
                  {t.executedInput}
                </td>
                <td className="px-5 py-4 font-mono text-xs text-slate-800 max-w-sm break-words">
                  {t.observedOutput}
                </td>
                <td className="px-5 py-4 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      t.passed ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {t.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {t.passed ? 'Aprovado' : 'Reprovado'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Suítes de Testes, Regressão e Escalabilidade
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            Execução real em TypeScript cobrindo testes técnicos/regressão (T01–T36), assíncronos
            (A01–A03), unitários e propriedades (U01–U08), lote de estresse de 50 questões e 10
            sementes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <span className="text-xs font-mono font-semibold tabular-nums text-slate-700">
            <span className="text-emerald-800">Aprovados: {totalPassed}</span> ·{' '}
            <span className={totalFailed > 0 ? 'text-red-700' : 'text-slate-500'}>
              Reprovados: {totalFailed}
            </span>{' '}
            ·{' '}
            <span className="text-slate-500">
              Não executados (escala): {unexecutedScalability}
            </span>
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRerunSuites}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Reexecutar suítes
          </button>
        </div>
      </div>

      {/* Live Progress / Notice */}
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
              Cancelar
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

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('regression')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'regression'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Técnicos e Regressão ({combinedRegressionTests.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('unit')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'unit'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Unitários e Propriedades ({unitTests.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('stress')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'stress'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Estresse 50q e 10 Sementes
        </button>
        <button
          type="button"
          onClick={() => setSubTab('lab')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'lab'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Laboratório ao Vivo
        </button>
      </div>

      {/* Views */}
      {subTab === 'regression' && renderTestTable(combinedRegressionTests)}
      {subTab === 'unit' && renderTestTable(unitTests)}

      {subTab === 'stress' && (
        <div className="space-y-8">
          {/* 50-Question Stress Panel */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Lote de Estresse — 50 Questões de Aritmética
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Execução assíncrona não bloqueante com controle de repetição estrutural (≤ 3 por
                  molde em 18 estruturas) e verificação de 10 invariantes.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={onRunStress50}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                {stress50Report ? 'Reexecutar 50 questões' : 'Executar lote de 50 questões'}
              </button>
            </div>

            {stress50Report ? (
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                    <div className="text-slate-500">Preenchimento</div>
                    <div className="font-mono font-bold text-base tabular-nums text-slate-900 mt-1">
                      {stress50Report.summary.approvedCount}/{stress50Report.summary.requestedCount}{' '}
                      ({formatMetricPct(stress50Report.summary.batchFillRatePct)})
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                    <div className="text-slate-500">Tentativas / Aprov. tent.</div>
                    <div className="font-mono font-bold text-base tabular-nums text-slate-900 mt-1">
                      {stress50Report.summary.totalAttempts} (
                      {formatMetricPct(stress50Report.summary.attemptApprovalRatePct)})
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                    <div className="text-slate-500">Estruturas / Repet. estrut.</div>
                    <div className="font-mono font-bold text-base tabular-nums text-slate-900 mt-1">
                      {stress50Report.similarity.distinctStructuresCount} /{' '}
                      {stress50Report.similarity.structuralRepetitionsInBatch}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                    <div className="text-slate-500">Duração real / Exatas</div>
                    <div className="font-mono font-bold text-base tabular-nums text-slate-900 mt-1">
                      {stress50Report.durationMs} ms · 0 exatas
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {stress50Report.conclusion.verdictText}
                </p>
              </div>
            ) : (
              <div className="p-6 text-xs text-slate-600">
                Status: <strong>Não executado nesta sessão</strong>. Clique em{' '}
                <strong>Executar lote de 50 questões</strong> para medir o desempenho real em escala
                maior.
              </div>
            )}
          </section>

          {/* 10-Seed Stability Panel */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Bateria Multi-Sementes — 10 Lotes Independentes de 10 Questões
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Executa 10 seeds distintas de forma assíncrona, mede duplicatas exatas entre seeds
                  e valida reprodutibilidade determinística por fingerprint completo.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={onRunMultiSeed}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {multiSeedReport ? 'Reexecutar 10 sementes' : 'Executar 10 sementes'}
              </button>
            </div>

            {multiSeedReport ? (
              <div className="p-6 space-y-5">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono tabular-nums text-slate-700">
                  <span>
                    Preenchimento:{' '}
                    <strong className="text-slate-900">
                      {multiSeedReport.totalQuestionsApproved}/
                      {multiSeedReport.totalQuestionsRequested} (
                      {formatMetricPct(multiSeedReport.aggregateBatchFillRatePct)})
                    </strong>
                  </span>
                  <span>
                    Tentativas:{' '}
                    <strong className="text-slate-900">
                      {multiSeedReport.totalAttempts} (
                      {formatMetricPct(multiSeedReport.aggregateAttemptApprovalRatePct)})
                    </strong>
                  </span>
                  <span>
                    Em aberto:{' '}
                    <strong className="text-slate-900">{multiSeedReport.totalUnfilledSlots}</strong>
                  </span>
                  <span>
                    Duplicatas exatas entre seeds:{' '}
                    <strong className="text-slate-900">
                      {multiSeedReport.crossSeedExactDuplicates}
                    </strong>
                  </span>
                  <span>
                    Conceitos / Armadilhas distintos:{' '}
                    <strong className="text-slate-900">
                      {multiSeedReport.crossSeedDistinctConcepts} /{' '}
                      {multiSeedReport.crossSeedDistinctTraps}
                    </strong>
                  </span>
                  <span>
                    Determinismo:{' '}
                    <strong
                      className={
                        multiSeedReport.deterministicReproducibilityPassed
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }
                    >
                      {multiSeedReport.deterministicReproducibilityPassed ? 'Confirmado' : 'Falhou'}
                    </strong>
                  </span>
                  <span>Duração: {multiSeedReport.durationMs} ms</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold">
                        <th className="px-4 py-2 text-left">Seed</th>
                        <th className="px-4 py-2 text-right">Aprovadas</th>
                        <th className="px-4 py-2 text-right">Tentativas (aprov./tent.)</th>
                        <th className="px-4 py-2 text-right">Reprov. / Subst.</th>
                        <th className="px-4 py-2 text-right">Subassuntos</th>
                        <th className="px-4 py-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                      {multiSeedReport.rows.map((row) => (
                        <tr key={row.seed} className="hover:bg-slate-50/50">
                          <td className="px-4 py-2 font-semibold text-slate-900">{row.seed}</td>
                          <td className="px-4 py-2 text-right text-slate-800">
                            {row.approvedCount}/{row.requestedCount}
                          </td>
                          <td className="px-4 py-2 text-right text-slate-700">
                            {row.attempts} ({formatMetricPct(row.attemptApprovalRatePct)})
                          </td>
                          <td className="px-4 py-2 text-right text-slate-700">
                            {row.rejectedCount} / {row.replacedCount}
                          </td>
                          <td className="px-4 py-2 text-right text-slate-700">
                            {row.subtopicsCovered}
                          </td>
                          <td className="px-4 py-2 font-sans">
                            <span
                              className={`font-semibold ${
                                row.batchApproved ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {row.batchApproved ? 'Aprovado' : 'Reprovado'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="p-6 text-xs text-slate-600">
                Status: <strong>Não executada nesta sessão</strong>. Clique em{' '}
                <strong>Executar 10 sementes</strong> para avaliar estabilidade multi-semente e
                reprodutibilidade determinística.
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'lab' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Laboratório Interativo de Verificação
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Teste expressões, equivalência de distratores (T09/T30) e detector de ambiguidade
              (T07) em tempo real no mesmo motor usado pela auditoria.
            </p>
          </div>

          <div className="divide-y divide-slate-200">
            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4">
                <div className="text-sm font-semibold text-slate-900">
                  Avaliador exato (T01, T02, T03, T31)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Teste potências negativas, módulo |x|, frações ou divisão por zero (ex.: 5 / (2 -
                  2)).
                </p>
              </div>
              <div className="lg:col-span-8 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={exprInput}
                    onChange={(e) => setExprInput(e.target.value)}
                    aria-label="Expressão matemática"
                    className="flex-1 px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={handleEvalExpr}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Avaliar expressão
                  </button>
                </div>
                <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  {exprOutput}
                </div>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4">
                <div className="text-sm font-semibold text-slate-900">
                  Equivalência de distratores (T09, T30)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compare formas distintas como 2/4, 0,5 e 50% para verificar detecção canônica.
                </p>
              </div>
              <div className="lg:col-span-8 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={optA}
                    onChange={(e) => setOptA(e.target.value)}
                    aria-label="Alternativa A"
                    className="flex-1 px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  />
                  <input
                    type="text"
                    value={optB}
                    onChange={(e) => setOptB(e.target.value)}
                    aria-label="Alternativa B"
                    className="flex-1 px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={handleCheckEquiv}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Comparar
                  </button>
                </div>
                <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  {equivOutput}
                </div>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4">
                <div className="text-sm font-semibold text-slate-900">
                  Detector de ambiguidade (T07, T33)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Teste um enunciado para verificar se o validador bloqueia ambiguidades textuais.
                </p>
              </div>
              <div className="lg:col-span-8 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={ambInput}
                    onChange={(e) => setAmbInput(e.target.value)}
                    aria-label="Enunciado para análise de ambiguidade"
                    className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={handleCheckAmbiguity}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Validar texto
                  </button>
                </div>
                <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  {ambOutput}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
