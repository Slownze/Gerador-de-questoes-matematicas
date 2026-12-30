import { useState } from 'react';
import { CheckCircle2, Play, XCircle } from 'lucide-react';
import { evaluateExactExpression, parseOptionValue } from '../math/exactMath';
import { TechnicalTestResult } from '../math/types';
import { detectStatementAmbiguity } from '../math/validator';

interface TechnicalTestsSectionProps {
  tests: TechnicalTestResult[];
  onRerun: () => void;
}

export function TechnicalTestsSection({ tests, onRerun }: TechnicalTestsSectionProps) {
  const passedCount = tests.filter((t) => t.passed).length;

  // Interactive Sandbox to prove the engine runs live on arbitrary user input
  const [exprInput, setExprInput] = useState('-3^2 + (-3)^2 - 2(-4)');
  const [exprOutput, setExprOutput] = useState<string>('8 (fração exata: 8)');

  const [optA, setOptA] = useState('1/2');
  const [optB, setOptB] = useState('50%');
  const [equivOutput, setEquivOutput] = useState<string>(
    'Equivalentes detectadas: 1/2 e 50% reduzem ambos para Rational(1/2) — bloqueado por T09.'
  );

  const [ambInput, setAmbInput] = useState(
    'Calcule o dobro de um número somado com 5 dividido por 2 aproximadamente.'
  );
  const [ambOutput, setAmbOutput] = useState<string>(
    'Rejeitado (3 alertas críticos de ambiguidade sintática e termo vago).'
  );

  const handleEvalExpr = () => {
    try {
      const r = evaluateExactExpression(exprInput);
      setExprOutput(
        `${r.toFractionString()} (decimal 4 casas: ${r.toDecimalPT(4, true)})`
      );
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
        ? `Equivalentes detectadas: "${optA}" (${pA.rational.toFractionString()}) = "${optB}" (${pB.rational.toFractionString()}) — validador rejeita (T09).`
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

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Casos Técnicos de Teste (T01 a T10)
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            Testes realmente executados em TypeScript contra o motor aritmético exato, o gerador e o
            validador — sem resultados simulados ou inventados.
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="text-sm font-mono font-semibold tabular-nums text-emerald-800">
            {passedCount}/{tests.length} aprovados
          </span>
          <button
            type="button"
            onClick={onRerun}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Reexecutar suíte
          </button>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3 text-left">ID</th>
                <th className="px-5 py-3 text-left">Caso Técnico e Objetivo</th>
                <th className="px-5 py-3 text-left">Entrada Executada</th>
                <th className="px-5 py-3 text-left">Saída Observada</th>
                <th className="px-5 py-3 text-left whitespace-nowrap">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tests.map((t) => (
                <tr key={t.id} className="align-top hover:bg-slate-50/50">
                  <td className="px-5 py-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {t.id}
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
                      {t.passed ? 'Passou' : 'Falhou'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Interactive Engine Verifier */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Laboratório Interativo de Verificação
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Teste expressões, equivalência de distratores (T09) e detector de ambiguidade (T07) em
            tempo real no mesmo motor usado pela auditoria.
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {/* Expression Evaluator */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <div className="text-sm font-semibold text-slate-900">
                Avaliador exato (T01, T02, T03)
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Teste potências negativas, módulo |x|, frações ou divisão por zero (ex.: 5 / (2 - 2)).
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

          {/* Equivalent Distractor Checker */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <div className="text-sm font-semibold text-slate-900">
                Equivalência de distratores (T09)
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

          {/* Ambiguity Detector */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <div className="text-sm font-semibold text-slate-900">
                Detector de ambiguidade (T07)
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
    </div>
  );
}
