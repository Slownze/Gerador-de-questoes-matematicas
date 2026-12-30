import { CheckCircle2, XCircle } from 'lucide-react';
import { ReferenceCaseResult } from '../math/types';

interface ReferencesSectionProps {
  cases: ReferenceCaseResult[];
}

export function ReferencesSection({ cases }: ReferencesSectionProps) {
  const allMatched = cases.every((c) => c.matchesReference);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Conferência dos 10 Casos de Referência
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            Os 10 casos abaixo são testes de calibração resolvidos independentemente pelo motor
            aritmético exato (<span className="font-mono text-xs">BigInt</span>). Eles ficam
            estritamente separados dos lotes gerados e não contam como questões inéditas.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold shrink-0">
          {allMatched ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          ) : (
            <XCircle className="w-4 h-4 text-red-700" aria-hidden="true" />
          )}
          <span className={allMatched ? 'text-emerald-800' : 'text-red-800'}>
            {cases.filter((c) => c.matchesReference).length}/10 conferidos com exatidão
          </span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3 text-left">Caso</th>
                <th className="px-5 py-3 text-left">Enunciado e Armadilha</th>
                <th className="px-5 py-3 text-left whitespace-nowrap">Referência</th>
                <th className="px-5 py-3 text-left whitespace-nowrap">Motor Exato</th>
                <th className="px-5 py-3 text-left whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {cases.map((c) => (
                <tr key={c.caseNumber} className="align-top hover:bg-slate-50/50">
                  <td className="px-5 py-4 whitespace-nowrap">
                    <div className="font-mono text-xs font-semibold text-slate-900">
                      CASO {String(c.caseNumber).padStart(2, '0')}
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      {c.codes.join(' / ')}
                    </div>
                  </td>
                  <td className="px-5 py-4 space-y-1.5 max-w-xl">
                    <div className="font-semibold text-slate-900">{c.title}</div>
                    <p className="text-slate-700 leading-relaxed">{c.statement}</p>
                    <p className="text-xs text-slate-500">
                      <strong className="font-semibold text-slate-700">Armadilha:</strong> {c.trap}
                    </p>
                    <div className="text-xs font-mono text-slate-600 pt-1">
                      {c.verificationSteps.join(' · ')}
                    </div>
                  </td>
                  <td className="px-5 py-4 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                    {c.expectedReference}
                  </td>
                  <td className="px-5 py-4 font-mono font-semibold tabular-nums text-[#1D4ED8] whitespace-nowrap">
                    {c.computedByEngine}
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        c.matchesReference ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {c.matchesReference ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {c.matchesReference ? 'Confere' : 'Diverge'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
