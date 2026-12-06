import React from 'react';
import { Award, CheckCircle2, Lock, Radio, RotateCcw, Shirt } from 'lucide-react';
import type { AchievementUnlockMap, ClueItem, GarmentItem } from '../types/vita';
import { ACHIEVEMENTS_CATALOG } from '../utils/saveSystem';

interface ClueJournalViewProps {
  seed: number;
  clues: ClueItem[];
  garments: GarmentItem[];
  achievements: AchievementUnlockMap;
  onResetProgress: () => void;
  onJumpToViewport: () => void;
}

export const ClueJournalView: React.FC<ClueJournalViewProps> = ({
  seed,
  clues,
  garments,
  achievements,
  onResetProgress,
  onJumpToViewport,
}) => {
  const collectedCount = clues.filter((c) => c.collected).length;
  const secretsCount = clues.filter((c) => c.secretRevealed).length;
  const garmentsCount = garments.filter((g) => g.collected).length;
  const canEvacuate = collectedCount >= 3 && clues[3]?.collected;
  const unlockedAchCount = Object.keys(achievements).length;

  return (
    <div className="h-full overflow-y-auto bg-[#070b14] text-slate-200">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-10">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 border-b border-white/10 pb-8">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Progresión y Supervivencia</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-amber-300">
                Semilla #{seed}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {collectedCount}/{clues.length} pistas
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {secretsCount}/{clues.length} reversos
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {garmentsCount}/{Math.max(4, garments.length)} prendas
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-amber-300">
                {unlockedAchCount}/{ACHIEVEMENTS_CATALOG.length} logros
              </span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">
              Diario de Pistas, Logros y Abrigo
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              Cada partida guardada en <span className="font-mono text-amber-300">ux0:data/SierraNocturna/</span> conserva sus propios logros desbloqueados, prendas térmicas, refugios remodelados y pistas.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onResetProgress}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nueva semilla</span>
            </button>
            <button
              type="button"
              onClick={onJumpToViewport}
              className="px-4 py-2 text-xs font-medium bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap"
            >
              Volver a la montaña 3D
            </button>
          </div>
        </header>

        {/* Estado de la Baliza de Regreso a Casa */}
        <section className="p-6 rounded-xl bg-[#0c1322] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Radio className="w-4 h-4 text-amber-400" />
              <span>Fase de Baliza de Rescate</span>
            </div>
            <h2 className="text-lg font-semibold text-white">
              {canEvacuate
                ? 'Señal de evacuación lista en Torre #07'
                : 'Explora la cordillera 360° a pie con brújula y mapa'}
            </h2>
            <p className="text-sm text-slate-300">
              {canEvacuate
                ? 'Tienes la llave del repetidor entregada en el refugio habitado. Oriéntate con tu mapa topográfico físico hacia la Torre #07 para emitir en 148.6 MHz.'
                : 'Registra la cabaña del guardabosques y el Almacén El Pino, equipa prendas térmicas en los refugios y sigue las luces cálidas de las zonas habitadas.'}
            </p>
          </div>
          <div className="font-mono tabular-nums text-sm px-4 py-2.5 rounded-lg bg-[#070b14] border border-white/10 text-amber-300 shrink-0">
            {canEvacuate ? 'BALIZA ACTIVA' : `FASE ${Math.min(3, collectedCount)} / 3`}
          </div>
        </section>

        {/* Logros vinculados a esta partida */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Award className="w-4 h-4 text-amber-400" />
              <h2>Logros vinculados a esta partida ({unlockedAchCount}/{ACHIEVEMENTS_CATALOG.length})</h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {ACHIEVEMENTS_CATALOG.map((ach) => {
              const unlockedAt = achievements[ach.id];
              return (
                <div
                  key={ach.id}
                  className={`p-3.5 rounded-xl border ${
                    unlockedAt
                      ? 'bg-[#121a28] border-amber-400/45'
                      : 'bg-[#090e19] border-white/10 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={unlockedAt ? 'text-amber-300 font-mono' : 'text-slate-500 font-mono'}>
                      {ach.points}G
                    </span>
                    {unlockedAt ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </div>
                  <h3 className="text-xs font-semibold text-white mt-1.5">{ach.title}</h3>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">{ach.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Prendas de abrigo encontradas */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shirt className="w-4 h-4 text-emerald-400" />
            <h2>Prendas Térmicas (en refugios y cabañas)</h2>
          </div>
          {garments.length === 0 ? (
            <p className="text-xs text-slate-400">
              Inicia una expedición desde la pantalla de inicio para generar la ubicación de las 4 prendas de abrigo en esta semilla.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {garments.map((g) => (
                <div
                  key={g.id}
                  className={`p-4 rounded-xl border ${
                    g.collected
                      ? 'bg-[#0c1824] border-emerald-500/35'
                      : 'bg-[#090e19] border-white/10 opacity-85'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-emerald-300">
                      -{g.coldReductionPct}% frío
                    </span>
                    <span className={g.collected ? 'text-emerald-300' : 'text-slate-500'}>
                      {g.collected ? 'Equipada' : 'Sin hallar'}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white mt-1.5">{g.name}</h3>
                  <p className="text-[11px] text-slate-400 mt-1">{g.locationLabel}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Lista de Pistas */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {clues.map((clue) => (
            <article
              key={clue.id}
              className={`p-6 rounded-xl border transition-colors ${
                clue.collected
                  ? 'bg-[#0d1526] border-white/15'
                  : 'bg-[#090e19] border-white/5 opacity-85'
              }`}
            >
              <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
                <span>
                  Pista 0{clue.index} · {clue.locationLabel}
                </span>
                {clue.collected ? (
                  <span className="flex items-center gap-1 text-emerald-300 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Recogida
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-slate-500">
                    <Lock className="w-3.5 h-3.5" />
                    Sin descubrir
                  </span>
                )}
              </div>

              <h3 className="text-lg font-semibold text-white mt-2">{clue.title}</h3>

              <p className="text-sm text-slate-300 mt-2 leading-relaxed font-serif">
                {clue.collected
                  ? clue.frontNote
                  : 'Aún sin recoger. Explora el sector indicado guiándote con el mapa en papel y tu brújula.'}
              </p>

              <div className="mt-4 pt-3 border-t border-white/10 text-xs">
                {clue.secretRevealed ? (
                  <p className="text-amber-200 leading-relaxed">{clue.hiddenBackNote}</p>
                ) : (
                  <p className="text-slate-500">
                    {clue.collected
                      ? 'Reverso sin inspeccionar: gira este objeto 180° en el visor 3D para revelar su anotación oculta.'
                      : 'Ubicación marcada en la carta topográfica física (tecla M).'}
                  </p>
                )}
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
};
