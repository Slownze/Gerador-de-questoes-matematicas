import { useEffect, useRef, useState } from 'react';
import { Bookmark, Check, Copy, ExternalLink, GripVertical, X } from 'lucide-react';

export function BrowserLaunchMenu() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const appUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  const isMac =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  const shortcutLabel = isMac ? '⌘ + D' : 'Ctrl + D';

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
      >
        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        Abrir / Favoritar
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Abrir em nova guia ou favoritar no navegador"
          className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-lg z-30 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Nova guia e favoritos do navegador
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar menu"
              className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 space-y-4">
            {/* 1. Direct Open in New Browser Tab */}
            <div className="space-y-1.5">
              <a
                href={appUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Abrir app em nova guia
              </a>
              <p className="text-xs text-slate-500 leading-relaxed">
                Abre esta aplicação diretamente em uma guia independente do navegador.
              </p>
            </div>

            {/* 2. Drag directly to Browser Bookmarks Bar */}
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Salvar nos favoritos do navegador
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Arraste o atalho abaixo para a barra de favoritos do navegador, ou abra em nova guia
                e pressione <kbd className="font-mono font-semibold text-slate-900">{shortcutLabel}</kbd>.
              </p>

              <div className="flex items-center gap-2">
                <a
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  draggable
                  title="Arraste para a barra de favoritos do navegador"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-md border border-dashed border-slate-300 bg-slate-50 text-slate-900 hover:border-[#1D4ED8] hover:bg-blue-50/40 transition-colors cursor-grab active:cursor-grabbing whitespace-nowrap"
                >
                  <GripVertical className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <Bookmark className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                  Auditoria Matemática
                </a>
              </div>
            </div>

            {/* 3. Copy URL */}
            <div className="pt-3 border-t border-slate-200 space-y-1.5">
              <div className="text-xs font-medium text-slate-600">Endereço direto do app</div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={appUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="URL direta da aplicação"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md"
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Navegadores bloqueiam a adição automática aos favoritos via código; arrastar o
                atalho acima ou usar {shortcutLabel} na nova guia salva diretamente.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
