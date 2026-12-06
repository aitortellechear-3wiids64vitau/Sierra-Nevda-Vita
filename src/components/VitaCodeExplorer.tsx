import React, { useState } from 'react';
import { Check, Copy, FileCode2, FolderTree } from 'lucide-react';
import { VITA_SOURCE_FILES } from '../data/vitaSourceBundle';

export const VitaCodeExplorer: React.FC = () => {
  const [selectedPath, setSelectedPath] = useState(VITA_SOURCE_FILES[1].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile =
    VITA_SOURCE_FILES.find((f) => f.path === selectedPath) || VITA_SOURCE_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      window.setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Silencio si el entorno bloquea portapapeles
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row bg-[#070b14] text-slate-200 overflow-hidden">
      {/* Barra lateral del árbol de archivos VitaSDK */}
      <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#090f1c] p-5 flex flex-col gap-4 shrink-0 overflow-y-auto">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <FolderTree className="w-3.5 h-3.5 text-amber-400" />
            <span>Proyecto VitaSDK / vitaGL</span>
          </div>
          <h2 className="text-base font-semibold text-white">Arquitectura de Código C/C++</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Archivos reales en <span className="font-mono text-slate-300">/psvita/</span> y <span className="font-mono text-slate-300">.github/workflows/</span> listos para compilar el <span className="font-mono text-slate-300">.vpk</span> automáticamente.
          </p>
        </div>

        <nav className="flex flex-col gap-1">
          {VITA_SOURCE_FILES.map((file) => {
            const isSelected = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-[#121c30] border-amber-400/40 text-white'
                    : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2 font-mono text-xs truncate">
                  <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">{file.path}</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                  {file.summary}
                </p>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Visor de código fuente */}
      <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-3.5 border-b border-white/10 bg-[#0b1220]">
          <div className="min-w-0">
            <div className="font-mono text-xs text-amber-300 truncate">{activeFile.path}</div>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{activeFile.summary}</p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copiedPath === activeFile.path ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar código</span>
              </>
            )}
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6 bg-[#060a12]">
          <pre className="font-mono text-xs sm:text-[13px] leading-relaxed text-slate-200 whitespace-pre">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};
