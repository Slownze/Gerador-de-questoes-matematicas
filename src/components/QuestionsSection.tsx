import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  XCircle,
} from 'lucide-react';
import { FamilyCode, QuestionAuditResult } from '../math/types';

interface QuestionsSectionProps {
  items: QuestionAuditResult[];
  rejectedArchive: QuestionAuditResult[];
  initialPool?: 'approved' | 'rejected';
}

export function QuestionsSection({
  items,
  rejectedArchive,
  initialPool = 'approved',
}: QuestionsSectionProps) {
  const [poolView, setPoolView] = useState<'approved' | 'rejected'>(initialPool);
  const [practiceMode, setPracticeMode] = useState(false);
  const [selectedFamily, setSelectedFamily] = useState<'ALL' | FamilyCode>('ALL');
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [openHints, setOpenHints] = useState<Record<string, boolean>>({});
  const [expandedAudit, setExpandedAudit] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPoolView(initialPool);
  }, [initialPool]);

  const activeList = poolView === 'rejected' && rejectedArchive.length > 0 ? rejectedArchive : items;
  const uniqueFamilies = Array.from(new Set(activeList.map((it) => it.question.familyCode))).sort();
  const visibleItems =
    selectedFamily === 'ALL'
      ? activeList
      : activeList.filter((it) => it.question.familyCode === selectedFamily);

  const handleSelectOption = (questionId: string, letter: string) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: letter }));
  };

  const toggleHint = (questionId: string) => {
    setOpenHints((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const toggleAuditPanel = (questionId: string) => {
    setExpandedAudit((prev) => ({ ...prev, [questionId]: !(prev[questionId] ?? true) }));
  };

  const answeredCount = Object.keys(selectedAnswers).length;
  const correctUserCount = items.filter((it) => {
    const chosen = selectedAnswers[it.question.id];
    const correctOpt = it.question.options.find((o) => o.isCorrect);
    return chosen && correctOpt && chosen === correctOpt.letter;
  }).length;

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Questões Geradas e Inspeção de Auditoria
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspecione parâmetros sorteados, cálculo independente exato, prova da armadilha, rotas
            de erro dos distratores, rubrica estrutural e pendências humanas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPracticeMode((p) => !p)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              practiceMode
                ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {practiceMode ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {practiceMode ? 'Modo auditoria completa' : 'Modo simulado (ocultar gabarito)'}
          </button>
          {practiceMode && answeredCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedAnswers({})}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Limpar respostas ({correctUserCount}/{answeredCount})
            </button>
          )}
        </div>
      </div>

      {/* Pool Switcher (Approved vs Rejected) + Family Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => {
              setPoolView('approved');
              setSelectedFamily('ALL');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              poolView === 'approved'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Aprovadas ({items.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setPoolView('rejected');
              setSelectedFamily('ALL');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              poolView === 'rejected'
                ? 'bg-white text-red-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Reprovadas ({rejectedArchive.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSelectedFamily('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              selectedFamily === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Todas ({activeList.length})
          </button>
          {uniqueFamilies.map((code) => {
            const count = activeList.filter((it) => it.question.familyCode === code).length;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedFamily(code)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedFamily === code
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {code} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty state for rejected archive when 0 rejections */}
      {poolView === 'rejected' && rejectedArchive.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-600">
          Nenhuma candidata foi reprovada nesta execução. Para inspecionar candidatas rejeitadas e
          o fluxo real de substituição, ative <strong className="text-slate-900">Simular 3 falhas</strong>{' '}
          na aba Resumo ou execute os testes T09–T17 na aba Testes.
        </div>
      ) : (
        <div className="space-y-6">
          {visibleItems.map((item, idx) => {
            const q = item.question;
            const userChoice = selectedAnswers[q.id];
            const showResolution = !practiceMode || Boolean(userChoice) || item.status === 'rejected';
            const isAuditOpen = expandedAudit[q.id] ?? true;
            const statusTone =
              item.status === 'approved'
                ? 'text-emerald-700'
                : item.status === 'pending'
                ? 'text-amber-700'
                : 'text-red-700';
            const statusLabel =
              item.status === 'approved'
                ? 'Aprovada'
                : item.status === 'pending'
                ? 'Pendente'
                : 'Reprovada';

            return (
              <article
                key={`${item.status}-${q.id}-${idx}`}
                className={`bg-white border rounded-lg overflow-hidden ${
                  item.status === 'rejected' ? 'border-red-200' : 'border-slate-200'
                }`}
              >
                {/* Unboxed Metadata Header Line */}
                <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}. {q.id}
                    </span>
                    {item.slotIndex !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500">
                          Vaga #{item.slotIndex} / Tent. #{item.attemptNumber ?? '-'}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-medium text-slate-700">{q.familyCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500">{q.conceptId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-800">{q.conceptName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">{q.subtopic}</span>
                    {item.replacedFromId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-800 font-medium">
                          Substituiu {item.replacedFromId}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
                    <span className="text-slate-600">
                      Mat {item.difficultyEvaluation.estimated}/5 (ped.{' '}
                      {item.difficultyEvaluation.requested})
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      /
                    </span>
                    <span className="text-slate-600">
                      Armadilha {item.trapValidation.estimatedSubtlety}/5 (ped.{' '}
                      {q.requestedTrapDifficulty})
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      /
                    </span>
                    <span className="font-semibold text-slate-900">{item.rubric.total}/100</span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className={`inline-flex items-center gap-1 font-sans font-semibold ${statusTone}`}>
                      {item.status === 'approved' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : item.status === 'pending' ? (
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Rejection Banner if Rejected */}
                {item.issues.length > 0 && (
                  <div
                    className={`px-6 py-3 border-b text-xs space-y-1 ${
                      item.status === 'rejected'
                        ? 'bg-red-50/70 border-red-200 text-red-900'
                        : 'bg-amber-50/70 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {item.status === 'rejected'
                        ? 'Motivos categorizados de rejeição:'
                        : 'Alertas registrados na auditoria:'}
                    </div>
                    <ul className="list-disc pl-5 space-y-0.5">
                      {item.issues.map((iss, i) => (
                        <li key={i}>
                          <span className="font-mono font-semibold">
                            [{iss.category} / {iss.code}]
                          </span>{' '}
                          {iss.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Statement & Interactive Options */}
                <div className="p-6 space-y-5">
                  <p className="text-base font-medium text-slate-900 leading-relaxed max-w-[74ch]">
                    {q.statement}
                  </p>

                  <div>
                    <button
                      type="button"
                      onClick={() => toggleHint(q.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      {openHints[q.id] ? 'Ocultar dica inicial' : 'Ver dica inicial (sem gabarito)'}
                    </button>
                    {openHints[q.id] && (
                      <p className="mt-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 max-w-[74ch]">
                        <strong className="font-semibold text-slate-800">Dica:</strong> {q.hint}
                      </p>
                    )}
                  </div>

                  {/* Options Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {q.options.map((opt) => {
                      const isChosen = userChoice === opt.letter;
                      const revealCorrect = showResolution && opt.isCorrect;
                      const revealWrongChoice = showResolution && isChosen && !opt.isCorrect;

                      let optionStyle = 'border-slate-200 bg-white hover:border-slate-300';
                      if (revealCorrect) {
                        optionStyle = 'border-emerald-300 bg-emerald-50/50';
                      } else if (revealWrongChoice) {
                        optionStyle = 'border-red-300 bg-red-50/50';
                      } else if (isChosen) {
                        optionStyle = 'border-[#1D4ED8] bg-blue-50/40';
                      }

                      return (
                        <button
                          key={opt.letter}
                          type="button"
                          onClick={() => handleSelectOption(q.id, opt.letter)}
                          className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${optionStyle}`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-2.5">
                              <span className="font-mono text-xs font-semibold text-slate-500">
                                {opt.letter})
                              </span>
                              <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                                {opt.text}
                              </span>
                            </div>
                            {revealCorrect && (
                              <span className="text-xs font-semibold text-emerald-700 shrink-0">
                                Correta
                              </span>
                            )}
                            {revealWrongChoice && (
                              <span className="text-xs font-semibold text-red-700 shrink-0">
                                Sua escolha
                              </span>
                            )}
                          </div>
                          {showResolution && (
                            <div className="mt-1.5 pl-6 space-y-0.5 text-xs text-slate-600 leading-snug">
                              <div>{opt.errorDiagnosis}</div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {opt.errorCode} · {opt.simulatedErrorRoute}
                              </div>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Expanded Structured Audit Drawer */}
                {showResolution && (
                  <div className="border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => toggleAuditPanel(q.id)}
                      className="w-full px-6 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <span>
                        Detalhes estruturados: cálculo independente, prova de armadilha, rubrica e
                        etapas A–G
                      </span>
                      {isAuditOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      )}
                    </button>

                    {isAuditOpen && (
                      <div className="px-6 pb-6 pt-3 space-y-6 border-t border-slate-100">
                        {/* Technical Traceability Strip */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md p-3.5 text-slate-700">
                          <div>
                            <span className="text-slate-500">Molde:</span> {q.templateId} v
                            {q.templateVersion} · <span className="text-slate-500">Seed:</span>{' '}
                            {q.seedUsed}
                          </div>
                          <div>
                            <span className="text-slate-500">Assinatura:</span>{' '}
                            {q.canonicalSignature}
                          </div>
                          <div className="lg:col-span-2">
                            <span className="text-slate-500">Parâmetros:</span>{' '}
                            {JSON.stringify(q.parameters)}
                          </div>
                          <div className="lg:col-span-2">
                            <span className="text-slate-500">Expressão canônica:</span>{' '}
                            {q.mathRepresentation} ·{' '}
                            <span className="text-slate-500">Racional exato:</span>{' '}
                            {item.independentExactRational}
                          </div>
                        </div>

                        {/* Resolution + Trap Proof */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                          <div className="lg:col-span-6 space-y-3">
                            <div className="text-xs font-semibold text-slate-900">
                              Resolução passo a passo · Resposta: {q.correctAnswer}
                            </div>
                            <ol className="space-y-1.5 text-sm text-slate-700 list-decimal pl-5">
                              {q.stepByStep.map((step, i) => (
                                <li key={i} className="leading-relaxed">
                                  {step}
                                </li>
                              ))}
                            </ol>
                            <div className="pt-1 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                              Cálculo independente: {item.independentTrace}
                            </div>
                            <div className="text-xs text-slate-500">
                              <strong className="text-slate-700">Restrições de domínio:</strong>{' '}
                              {q.domainConstraints.join(' · ')}
                            </div>
                          </div>

                          <div className="lg:col-span-6 space-y-3 text-sm">
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                Armadilha conceitual ({q.trapId} · {q.trapCategory})
                              </div>
                              <p className="text-slate-700 mt-1 leading-relaxed">
                                {q.intendedTrap}
                              </p>
                              <div className="mt-1.5 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                                Prova independente: {item.trapValidation.proofTrace}
                              </div>
                            </div>

                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                Erro mais provável
                              </div>
                              <p className="text-slate-700 mt-1 leading-relaxed">
                                {q.probableError}
                              </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
                              <div>
                                <div className="font-semibold text-slate-900">
                                  Dificuldade matemática: {item.difficultyEvaluation.estimated}/5
                                  (solicitada {item.difficultyEvaluation.requested}/5)
                                </div>
                                <p className="text-slate-600 mt-0.5 leading-relaxed">
                                  {item.difficultyEvaluation.rationale}
                                </p>
                                <p className="text-[11px] font-mono text-slate-500 mt-1">
                                  Confiança: {item.difficultyEvaluation.confidence} · Status:{' '}
                                  {item.difficultyEvaluation.empiricalDifficultyStatus}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {item.difficultyEvaluation.disclaimer}
                                </p>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900">
                                  Sutileza da armadilha: {item.trapValidation.estimatedSubtlety}/5
                                  (solicitada {q.requestedTrapDifficulty}/5)
                                </div>
                                <p className="text-slate-600 mt-0.5 leading-relaxed">
                                  {q.trapDifficultyJustification}
                                </p>
                                <p className="text-[11px] font-mono text-slate-500 mt-1">
                                  Critérios: reprod={item.trapValidation.subtletyBreakdown.reproducibleAndDistinct} · distr={item.trapValidation.subtletyBreakdown.plausibleDistractor} · etapa={item.trapValidation.subtletyBreakdown.nonTrivialConceptualStep} · rotas={item.trapValidation.subtletyBreakdown.supportedByMultipleErrorRoutes} · multicam={item.trapValidation.subtletyBreakdown.multiLayerOrHighDiscrimination}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Validation Stages A–G */}
                        <div className="border-t border-slate-200 pt-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900">
                              Etapas da validação automática e nota complementar ({item.rubric.total}
                              /100)
                            </span>
                            <span className="text-slate-600">{item.justification}</span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                            {item.validationSteps.map((st) => (
                              <div
                                key={st.stage}
                                className="px-3 py-2 rounded border border-slate-200 bg-slate-50/60 space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800">{st.label}</span>
                                  <span
                                    className={`font-mono text-[11px] font-semibold ${
                                      st.status === 'passed'
                                        ? 'text-emerald-700'
                                        : st.status === 'warning'
                                        ? 'text-amber-700'
                                        : 'text-red-700'
                                    }`}
                                  >
                                    {st.status === 'passed'
                                      ? 'OK'
                                      : st.status === 'warning'
                                      ? 'ALERTA'
                                      : 'FALHA'}
                                  </span>
                                </div>
                                <p className="text-slate-600 leading-snug">{st.detail}</p>
                              </div>
                            ))}
                          </div>

                          {/* Pending Human Checks */}
                          <div className="pt-2 text-xs text-slate-600">
                            <span className="font-semibold text-slate-800">
                              Verificações pendentes de revisão humana:
                            </span>{' '}
                            {item.pendingHumanChecks.join(' · ')}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
