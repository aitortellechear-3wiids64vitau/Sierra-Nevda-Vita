import React from 'react';
import { MapPin, Trash2, X } from 'lucide-react';
import type { GeneratedLandmark, MapMarkerPin } from '../types/vita';

interface PaperMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  seed: number;
  landmarks: GeneratedLandmark[];
  markers: MapMarkerPin[];
  onAddMarker: (nx: number, ny: number) => void;
  onClearMarkers: () => void;
}

export const PaperMapModal: React.FC<PaperMapModalProps> = ({
  isOpen,
  onClose,
  seed,
  landmarks,
  markers,
  onAddMarker,
  onClearMarkers,
}) => {
  if (!isOpen) return null;

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.min(0.96, Math.max(0.04, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(0.96, Math.max(0.04, (e.clientY - rect.top) / rect.height));
    onAddMarker(nx, ny);
  };

  // Convertir coordenadas de mundo [-170, 170] a SVG [0..800, 0..500]
  const toSvg = (wx: number, wz: number) => ({
    sx: 400 + (wx / 175) * 350,
    sy: 250 + (wz / 175) * 210,
  });

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-4">
      <div className="w-full max-w-2xl bg-[#101622] border border-white/15 rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#0b101b]">
          <div>
            <p className="text-[11px] text-amber-400 font-medium">
              Pantalla Táctil Frontal · Carta Topográfica (Semilla #{seed})
            </p>
            <h3 className="text-base font-semibold text-white">
              Mapa Aleatorio de la Cordillera (Sin GPS · Orientación por Brújula)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {markers.length > 0 && (
              <button
                type="button"
                onClick={onClearMarkers}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 rounded-md transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Borrar marcas</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-md transition-colors"
              aria-label="Cerrar mapa"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 bg-[#080c14]">
          <div
            onClick={handleMapClick}
            className="relative w-full aspect-[16/10] rounded-lg overflow-hidden cursor-crosshair border border-amber-900/50 shadow-inner"
            style={{
              background:
                'radial-gradient(circle at 45% 45%, #d6c8a8 0%, #c0ae89 65%, #9f8c67 100%)',
            }}
          >
            <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-black/15" />
            <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-black/15" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/15" />

            <svg viewBox="0 0 800 500" className="w-full h-full pointer-events-none" aria-hidden="true">
              {/* Curvas de nivel concéntricas */}
              <ellipse cx="400" cy="250" rx="310" ry="185" fill="none" stroke="#6f5d42" strokeOpacity="0.28" strokeWidth="1.2" />
              <ellipse cx="400" cy="250" rx="220" ry="130" fill="none" stroke="#6f5d42" strokeOpacity="0.32" strokeWidth="1.2" />
              <ellipse cx="400" cy="250" rx="120" ry="72" fill="none" stroke="#6f5d42" strokeOpacity="0.35" strokeWidth="1.2" />

              {/* Punto de inicio aproximado (centro del valle) */}
              <circle cx="400" cy="250" r="5" fill="#3a2c1d" />
              <text x="409" y="254" fill="#3a2c1d" fontSize="11" fontFamily="serif" fontWeight="700">
                Zona de Caída (0, 0)
              </text>

              {/* Zonas generadas aleatoriamente por la semilla */}
              {landmarks.map((lm) => {
                const { sx, sy } = toSvg(lm.x, lm.z);
                const isWarm = lm.kind === 'inhabited';
                const isTower = lm.kind === 'tower' || lm.kind === 'helicopter' || lm.kind === 'pass';
                return (
                  <g key={lm.id}>
                    <line
                      x1="400"
                      y1="250"
                      x2={sx}
                      y2={sy}
                      stroke="#5e4b34"
                      strokeOpacity="0.25"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <circle
                      cx={sx}
                      cy={sy}
                      r={isTower ? 6 : 4.5}
                      fill={isTower ? '#991b1b' : isWarm ? '#b45309' : '#3a2c1d'}
                    />
                    <text
                      x={sx + 8}
                      y={sy + 4}
                      fill={isTower ? '#7f1d1d' : isWarm ? '#78350f' : '#3a2c1d'}
                      fontSize="11"
                      fontFamily="serif"
                      fontWeight={isWarm || isTower ? '700' : '500'}
                    >
                      {lm.name}
                    </text>
                  </g>
                );
              })}

              {/* Rosa de los vientos */}
              <g transform="translate(738, 62)">
                <circle cx="0" cy="0" r="24" fill="none" stroke="#4a3826" strokeWidth="1.5" />
                <polygon points="0,-20 4.5,0 -4.5,0" fill="#8c2d20" />
                <polygon points="0,20 4.5,0 -4.5,0" fill="#4a3826" />
                <text x="-4" y="-26" fill="#3a2c1d" fontSize="12" fontWeight="700">N</text>
              </g>
            </svg>

            {markers.map((m) => (
              <div
                key={m.id}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
                style={{ left: `${m.nx * 100}%`, top: `${m.ny * 100}%` }}
              >
                <MapPin className="w-5 h-5 text-red-700 drop-shadow" />
                <span className="text-[10px] font-mono font-semibold text-red-900 bg-amber-100/80 px-1 rounded">
                  {m.label}
                </span>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-400 mt-3 leading-relaxed">
            Este mapa refleja el relieve aleatorio generado para la semilla #{seed}. Toca para marcar tu propia ruta a lápiz y oriéntate con la brújula: no hay seguimiento GPS automático.
          </p>
        </div>
      </div>
    </div>
  );
};
