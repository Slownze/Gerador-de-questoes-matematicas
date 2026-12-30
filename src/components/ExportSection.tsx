import { useState } from 'react';
import { Check, CheckCircle2, Copy, Download, ShieldCheck, XCircle } from 'lucide-react';
import {
  CURRENT_SCHEMA_VERSION,
  JsonRoundTripCheck,
  importAndValidateBatchJson,
} from '../math/reportMarkdown';

interface ExportSectionProps {
  markdown: string;
  jsonExport: string;
  seed: number;
}

export function ExportSection({ markdown, jsonExport, seed }: ExportSectionProps) {
  const [format, setFormat] = useState<'markdown' | 'json' | 'validate'>('markdown');
  const [copied, setCopied] = useState(false);
  const [importDraft, setImportDraft] = useState('');
  const [roundTripResult, setRoundTripResult] = useState<JsonRoundTripCheck | null>(null);

  const activeContent = format === 'json' ? jsonExport : markdown;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = (ext: 'md' | 'json') => {
    const isJson = ext === 'json';
    const blob = new Blob([isJson ? jsonExport : markdown], {
      type: isJson ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-auditoria-aritmetica-seed-${seed}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleTestCurrentRoundTrip = () => {
    setImportDraft(jsonExport);
    setRoundTripResult(importAndValidateBatchJson(jsonExport));
  };

  const handleValidateDraft = () => {
    setRoundTripResult(importAndValidateBatchJson(importDraft));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Exportar Relatório Completo (Markdown e JSON)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Exporte em Markdown legível ou JSON estruturado reprodutível (schema v
            {CURRENT_SCHEMA_VERSION}, sem chaves privadas), com validação de versão e preservação de
            campos desconhecidos seguros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {format !== 'validate' && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copiado' : format === 'json' ? 'Copiar JSON' : 'Copiar Markdown'}
            </button>
          )}

          <button
            type="button"
            onClick={() => handleDownload('md')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Baixar .md
          </button>

          <button
            type="button"
            onClick={() => handleDownload('json')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Baixar .json
          </button>
        </div>
      </div>

      {/* Format Switcher */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setFormat('markdown')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            format === 'markdown'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Markdown (.md)
        </button>
        <button
          type="button"
          onClick={() => setFormat('json')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            format === 'json'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          JSON Reprodutível (.json)
        </button>
        <button
          type="button"
          onClick={() => setFormat('validate')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            format === 'validate'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Validar Round-Trip JSON
        </button>
      </div>

      {format !== 'validate' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <pre className="p-6 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto max-h-[70vh]">
            {activeContent}
          </pre>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Verificação de Reimportação JSON (Round-Trip)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Valida integridade estrutural, fidelidade sem perda de dados e ausência de chaves
                privadas.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTestCurrentRoundTrip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Testar lote atual
              </button>
              <button
                type="button"
                onClick={handleValidateDraft}
                className="px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Validar conteúdo colado
              </button>
            </div>
          </div>

          <textarea
            rows={10}
            value={importDraft}
            onChange={(e) => setImportDraft(e.target.value)}
            placeholder="Cole um relatório .json exportado ou clique em 'Testar lote atual'..."
            aria-label="Conteúdo JSON para validação de reimportação"
            className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
          />

          {roundTripResult && (
            <div
              className={`p-3.5 rounded-md border text-xs flex items-start gap-2 ${
                roundTripResult.valid
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-red-50/70 border-red-200 text-red-900'
              }`}
            >
              {roundTripResult.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {roundTripResult.valid
                    ? `Round-trip aprovado (schema v${roundTripResult.schemaVersion})`
                    : 'Falha na validação do JSON'}
                </div>
                <div>{roundTripResult.message}</div>
                {roundTripResult.unknownFieldsPreserved.length > 0 && (
                  <div className="font-mono text-[11px] text-emerald-800">
                    Campos extras preservados sem perda:{' '}
                    {roundTripResult.unknownFieldsPreserved.join(', ')}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
