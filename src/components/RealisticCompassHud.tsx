import React from 'react';
import type { RemotePlayer } from '../types/vita';

interface RealisticCompassHudProps {
  yawRad: number;
  playerX: number;
  playerZ: number;
  chunkX: number;
  chunkZ: number;
  objectiveLabel: string;
  objectiveBearingRad: number;
  objectiveDistM: number;
  remotePlayers: RemotePlayer[];
}

function headingFromYaw(yawRad: number): { deg: number; cardinal: string } {
  const rawDeg = ((-yawRad * 180) / Math.PI) % 360;
  const deg = (rawDeg + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return {
    deg: Math.round(deg) % 360,
    cardinal: dirs[Math.round(deg / 45) % 8],
  };
}

function shortestAngleDiff(deg: number): number {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return a;
}

const MAJOR_TICKS = Array.from({ length: 72 }, (_, i) => i * 5);
const CARDINALS: Array<{ angle: number; label: string; color: string; size: number }> = [
  { angle: 0, label: 'N', color: '#ef4444', size: 10 },
  { angle: 45, label: 'NE', color: '#94a3b8', size: 6.5 },
  { angle: 90, label: 'E', color: '#e2e8f0', size: 8.5 },
  { angle: 135, label: 'SE', color: '#94a3b8', size: 6.5 },
  { angle: 180, label: 'S', color: '#e2e8f0', size: 8.5 },
  { angle: 225, label: 'SO', color: '#94a3b8', size: 6.5 },
  { angle: 270, label: 'O', color: '#e2e8f0', size: 8.5 },
  { angle: 315, label: 'NO', color: '#94a3b8', size: 6.5 },
];

export const RealisticCompassHud: React.FC<RealisticCompassHudProps> = ({
  yawRad,
  playerX,
  playerZ,
  chunkX,
  chunkZ,
  objectiveLabel,
  objectiveBearingRad,
  objectiveDistM,
  remotePlayers,
}) => {
  const heading = headingFromYaw(yawRad);
  const rawDeg = ((-yawRad * 180) / Math.PI) % 360;
  const headingFloatDeg = (rawDeg + 360) % 360;
  const objectiveAzimuthDeg = (objectiveBearingRad * 180) / Math.PI;
  const objectiveRelDeg = shortestAngleDiff(objectiveAzimuthDeg - headingFloatDeg);

  return (
    <div className="pointer-events-none flex items-center gap-3 bg-[#070c16]/94 border border-amber-300/20 px-3 py-2 rounded-xl shadow-2xl">
      {/* Carcasa y esfera líquida real */}
      <div className="relative w-[78px] h-[78px] shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
          <defs>
            <radialGradient id="compassDialBg" cx="50%" cy="42%" r="60%">
              <stop offset="0%" stopColor="#162134" />
              <stop offset="72%" stopColor="#090f1b" />
              <stop offset="100%" stopColor="#04070e" />
            </radialGradient>
            <linearGradient id="compassBrassRim" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#d4a853" />
              <stop offset="45%" stopColor="#6c562c" />
              <stop offset="100%" stopColor="#b88b3a" />
            </linearGradient>
            <linearGradient id="compassGlassSheen" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="38%" stopColor="#ffffff" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Bisel metálico exterior */}
          <circle cx="50" cy="50" r="48" fill="#0d131f" stroke="url(#compassBrassRim)" strokeWidth="2.6" />
          <circle cx="50" cy="50" r="44" fill="url(#compassDialBg)" stroke="#334155" strokeWidth="0.9" />

          {/* Rosa de los vientos giratoria (-heading grados para mantener Norte físico) */}
          <g transform={`rotate(${-headingFloatDeg} 50 50)`}>
            {MAJOR_TICKS.map((degTick) => {
              const isCard = degTick % 90 === 0;
              const isMid = degTick % 15 === 0;
              const rOuter = 42.5;
              const rInner = isCard ? 35 : isMid ? 37.5 : 39.8;
              return (
                <line
                  key={degTick}
                  x1="50"
                  y1={50 - rOuter}
                  x2="50"
                  y2={50 - rInner}
                  stroke={isCard ? '#f8fafc' : isMid ? '#94a3b8' : '#475569'}
                  strokeWidth={isCard ? 1.5 : isMid ? 1.0 : 0.6}
                  transform={`rotate(${degTick} 50 50)`}
                />
              );
            })}

            {/* Puntos cardinales impresos en la esfera */}
            {CARDINALS.map((c) => {
              const rad = (c.angle * Math.PI) / 180;
              const rTxt = 27.5;
              const tx = 50 + Math.sin(rad) * rTxt;
              const ty = 50 - Math.cos(rad) * rTxt;
              return (
                <text
                  key={c.label}
                  x={tx}
                  y={ty}
                  fill={c.color}
                  fontSize={c.size}
                  fontWeight={c.angle % 90 === 0 ? '700' : '600'}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${headingFloatDeg} ${tx} ${ty})`}
                >
                  {c.label}
                </text>
              );
            })}

            {/* Aguja magnética real (punta roja al Norte, contrapeso plateado al Sur) */}
            <polygon points="50,15 54,50 46,50" fill="#ef4444" opacity="0.95" />
            <polygon points="50,85 54,50 46,50" fill="#94a3b8" opacity="0.88" />
            <circle cx="50" cy="21" r="1.4" fill="#fca5a5" />
          </g>

          {/* Marcadores de compañeros Online alrededor del limbo */}
          {remotePlayers.map((rp) => {
            const rpAz = (Math.atan2(rp.x - playerX, -(rp.z - playerZ)) * 180) / Math.PI;
            const rpRel = shortestAngleDiff(rpAz - headingFloatDeg);
            return (
              <g key={rp.id} transform={`rotate(${rpRel} 50 50)`}>
                <circle
                  cx="50"
                  cy="7.5"
                  r="2.4"
                  fill={rp.platform === 'psvita' ? '#38bdf8' : '#34d399'}
                  stroke="#020617"
                  strokeWidth="0.7"
                />
              </g>
            );
          })}

          {/* Baliza / Objetivo principal sobre el anillo giratorio */}
          <g transform={`rotate(${objectiveRelDeg} 50 50)`}>
            <polygon
              points="50,3 54.5,11.5 45.5,11.5"
              fill="#fbbf24"
              stroke="#090d16"
              strokeWidth="0.8"
            />
          </g>

          {/* Línea de fe fija en las 12 en punto */}
          <polygon points="50,1 53,6.5 47,6.5" fill="#f8fafc" />
          <line x1="50" y1="6" x2="50" y2="16" stroke="#f8fafc" strokeWidth="1.1" opacity="0.7" />

          {/* Pivote central de latón y cristal antirreflejo */}
          <circle cx="50" cy="50" r="4.2" fill="#d4a853" stroke="#1e293b" strokeWidth="1" />
          <circle cx="50" cy="50" r="1.6" fill="#fef3c7" />
          <circle cx="50" cy="50" r="44" fill="url(#compassGlassSheen)" />
        </svg>
      </div>

      {/* Ventana telemétrica de rumbo y objetivo */}
      <div className="font-mono tabular-nums leading-tight space-y-0.5 min-w-[104px]">
        <div className="flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-white">
            {String(heading.deg).padStart(3, '0')}°
          </span>
          <span className="text-xs font-semibold text-red-400">{heading.cardinal}</span>
        </div>
        <div className="text-[11px] text-amber-300 font-medium">
          {objectiveLabel} · {Math.round(objectiveDistM)} m
        </div>
        <div className="text-[10px] text-slate-400">
          Sector [{chunkX}, {chunkZ}]
        </div>
      </div>
    </div>
  );
};
