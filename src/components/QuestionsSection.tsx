import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Eye, EyeOff, HelpCircle, XCircle } from 'lucide-react';
import { ConceptCode, QuestionAuditResult } from '../math/types';

interface QuestionsSectionProps {
  items: QuestionAuditResult[];
}

export function QuestionsSection({ items }: QuestionsSectionProps) {
  const [practiceMode, setPracticeMode] = useState(false);
  const [selectedCode, setSelectedCode] = useState<'ALL' | ConceptCode>('ALL');
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [openHints, setOpenHints] = useState<Record<string, boolean>>({});
  const [expandedAudit, setExpandedAudit] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    items.forEach((it) => {
      init[it.question.id] = true;
    });
    return init;
  });

  const uniqueCodes = Array.from(new Set(items.map((it) => it.question.conceptCode))).sort();
  const visibleItems =
    selectedCode === 'ALL'
      ? items
      : items.filter((it) => it.question.conceptCode === selectedCode);

  const handleSelectOption = (questionId: string, letter: string) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: letter }));
  };

  const toggleHint = (questionId: string) => {
    setOpenHints((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const toggleAuditPanel = (questionId: string) => {
    setExpandedAudit((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const answeredCount = Object.keys(selectedAnswers).length;
  const correctUserCount = items.filter((it) => {
    const chosen = selectedAnswers[it.question.id];
    const correctOpt = it.question.options.find((o) => o.isCorrect);
    return chosen && correctOpt && chosen === correctOpt.letter;
  }).length;

  return (
    <div className="space-y-8">
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            As 10 Questões Geradas e Auditoria Individual
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Cada item traz resolução independente, mapeamento de armadilha, justificativas separadas
            de dificuldade e pontuação detalhada (0–100).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPracticeMode((p) => !p);
            }}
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

      {/* Segmented Filter Bar (Interactive filter buttons allowed per Design Constitution) */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSelectedCode('ALL')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            selectedCode === 'ALL'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Todas ({items.length})
        </button>
        {uniqueCodes.map((code) => {
          const count = items.filter((it) => it.question.conceptCode === code).length;
          return (
            <button
              key={code}
              type="button"
              onClick={() => setSelectedCode(code)}
              className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                selectedCode === code
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {code} ({count})
            </button>
          );
        })}
      </div>

      {/* Question List */}
      <div className="space-y-6">
        {visibleItems.map((item) => {
          const q = item.question;
          const originalIndex = items.findIndex((x) => x.question.id === q.id) + 1;
          const userChoice = selectedAnswers[q.id];
          const showResolution = !practiceMode || Boolean(userChoice);
          const isAuditOpen = expandedAudit[q.id] ?? true;

          return (
            <article
              key={q.id}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden"
            >
              {/* Unboxed Metadata Header Line (Zero-Pill Discipline) */}
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {String(originalIndex).padStart(2, '0')}. {q.id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-medium text-slate-700">{q.conceptCode}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-800">{q.conceptName}</span>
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
                  <span className="text-slate-600">Mat {q.mathDifficulty}/5</span>
                  <span aria-hidden="true" className="text-slate-300">
                    /
                  </span>
                  <span className="text-slate-600">Armadilha {q.trapDifficulty}/5</span>
                  <span aria-hidden="true" className="text-slate-300">
                    /
                  </span>
                  <span className="font-semibold text-slate-900">{item.rubric.total}/100</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-sans font-semibold ${
                      item.approved ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {item.approved ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {item.approved ? 'Aprovada' : 'Reprovada'}
                  </span>
                </div>
              </div>

              {/* Statement & Interactive Options */}
              <div className="p-6 space-y-5">
                <p className="text-base font-medium text-slate-900 leading-relaxed max-w-[74ch]">
                  {q.statement}
                </p>

                {/* Optional non-spoiler Hint */}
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
                          <p className="mt-1.5 text-xs text-slate-600 leading-snug pl-6">
                            {opt.errorDiagnosis}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audit Details Drawer (Visible in Audit Mode or after user answers in Practice Mode) */}
              {showResolution && (
                <div className="border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => toggleAuditPanel(q.id)}
                    className="w-full px-6 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span>
                      Resolução passo a passo, análise da armadilha e rubrica de qualidade
                    </span>
                    {isAuditOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    )}
                  </button>

                  {isAuditOpen && (
                    <div className="px-6 pb-6 pt-2 space-y-6 border-t border-slate-100">
                      {/* Two-column resolution + trap analysis */}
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
                          <div className="pt-2 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                            Verificação independente: {item.independentTrace}
                          </div>
                        </div>

                        <div className="lg:col-span-6 space-y-3 text-sm">
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              Armadilha conceitual pretendida ({q.trapType})
                            </div>
                            <p className="text-slate-700 mt-1 leading-relaxed">{q.intendedTrap}</p>
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              Erro mais provável
                            </div>
                            <p className="text-slate-700 mt-1 leading-relaxed">{q.probableError}</p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
                            <div>
                              <div className="font-semibold text-slate-900">
                                Dificuldade matemática: {q.mathDifficulty}/5
                              </div>
                              <p className="text-slate-600 mt-0.5 leading-relaxed">
                                {q.mathDifficultyJustification}
                              </p>
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900">
                                Dificuldade da armadilha: {q.trapDifficulty}/5
                              </div>
                              <p className="text-slate-600 mt-0.5 leading-relaxed">
                                {q.trapDifficultyJustification}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 0-100 Rubric Table */}
                      <div className="border-t border-slate-200 pt-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            Pontuação por critério obrigatório (0–100)
                          </span>
                          <span className="text-slate-600">{item.justification}</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs font-mono tabular-nums">
                          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="font-sans text-slate-500">Correção</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {item.rubric.mathCorrectness}/30
                            </div>
                          </div>
                          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="font-sans text-slate-500">Parâmetros</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {item.rubric.parameterValidity}/15
                            </div>
                          </div>
                          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="font-sans text-slate-500">Armadilha</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {item.rubric.trapQuality}/20
                            </div>
                          </div>
                          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="font-sans text-slate-500">Dificuldade</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {item.rubric.difficultyFit}/15
                            </div>
                          </div>
                          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="font-sans text-slate-500">Clareza</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {item.rubric.statementClarity}/10
                            </div>
                          </div>
                          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="font-sans text-slate-500">Distratores</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {item.rubric.distractorQuality}/10
                            </div>
                          </div>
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
    </div>
  );
}
