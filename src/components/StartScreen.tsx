import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Car,
  Check,
  Clock,
  Compass,
  Copy,
  Dices,
  Flame,
  Gamepad2,
  Globe,
  HardDrive,
  Play,
  RefreshCw,
  Shirt,
  Snowflake,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { GameDifficulty, GameMode, SaveGameData, SaveSlotId } from '../types/vita';
import { ACHIEVEMENTS_CATALOG, SAVE_SLOTS } from '../utils/saveSystem';

interface ActiveRoomEntry {
  roomCode: string;
  seed: number;
  difficulty: GameDifficulty;
  playerCount: number;
  webCount: number;
  vitaCount: number;
}

interface StartScreenProps {
  seed: number;
  gameMode: GameMode;
  difficulty: GameDifficulty;
  roomCode: string;
  playerName: string;
  saveSlots: Record<SaveSlotId, SaveGameData | null>;
  onChangeSeed: (seed: number) => void;
  onRandomizeSeed: () => void;
  onChangeMode: (mode: GameMode) => void;
  onChangeDifficulty: (diff: GameDifficulty) => void;
  onChangeRoomCode: (code: string) => void;
  onChangePlayerName: (name: string) => void;
  onLoadSaveSlot: (save: SaveGameData) => void;
  onDeleteSaveSlot: (slotId: SaveSlotId) => void;
  onImportSaveText: (rawText: string, slotId: SaveSlotId) => void;
  onStartExpedition: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  seed,
  gameMode,
  difficulty,
  roomCode,
  playerName,
  saveSlots,
  onChangeSeed,
  onRandomizeSeed,
  onChangeMode,
  onChangeDifficulty,
  onChangeRoomCode,
  onChangePlayerName,
  onLoadSaveSlot,
  onDeleteSaveSlot,
  onImportSaveText,
  onStartExpedition,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importTargetSlotRef = useRef<SaveSlotId>('slot1');
  const [activeRooms, setActiveRooms] = useState<ActiveRoomEntry[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const fetchActiveRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: ActiveRoomEntry[] };
      if (Array.isArray(data.rooms)) {
        setActiveRooms(data.rooms);
      }
    } catch {
      // Sin conexión al servidor local todavía
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (gameMode !== 'online') return;
    void fetchActiveRooms();
    const timer = window.setInterval(() => {
      void fetchActiveRooms();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [gameMode, fetchActiveRooms]);

  const handleCopyInvite = () => {
    const cleanRoom = roomCode.trim().toUpperCase() || 'SIERRA-01';
    const url = `${window.location.origin}${window.location.pathname}?mode=online&room=${encodeURIComponent(cleanRoom)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    }
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  };

  return (
    <div className="relative h-full w-full overflow-y-auto bg-[#04070e] text-slate-100 flex items-center justify-center p-6">
      {/* Fondo atmosférico nocturno sutil */}
      <div
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 50% 20%, rgba(30, 58, 138, 0.22) 0%, rgba(4, 7, 14, 0.96) 62%, #020408 100%)',
        }}
      />

      <div className="relative z-10 w-full max-w-4xl bg-[#080d18] border border-white/10 rounded-xl p-6 sm:p-8 shadow-2xl space-y-6 my-auto">
        {/* Cabecera */}
        <header className="space-y-2 border-b border-white/10 pb-5">
          <div className="flex items-center gap-2 text-xs text-amber-300 font-mono">
            <Compass className="w-4 h-4" />
            <span>CORDILLERA ABIERTA · NOCHE CERRADA · PS VITA &amp; WEB</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            Sierra Nocturna
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
            Despiertas en una cordillera gigante generada por semilla aleatoria. Recorre cabañas abandonadas, tiendas y refugios habitados, equipa prendas térmicas, remodela cabañas abandonadas o construye hogueras (-50% frío) para sobrevivir.
          </p>
        </header>

        {/* Semilla del mundo */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end bg-[#050911] border border-white/10 rounded-lg p-4">
          <div className="space-y-1.5">
            <label
              htmlFor="world-seed-input"
              className="block text-xs font-medium text-slate-300"
            >
              Semilla de mundo abierto (nunca habrá dos partidas iguales)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="world-seed-input"
                type="number"
                value={seed}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val) && val > 0) {
                    onChangeSeed(val >>> 0);
                  }
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0b1220] border border-white/15 rounded-lg text-amber-300 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={onRandomizeSeed}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/15 rounded-lg text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Dices className="w-3.5 h-3.5 text-amber-300" />
                <span>Nueva semilla</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs text-slate-400">
            <div className="p-2.5 rounded-lg bg-[#090f1c] border border-white/10 flex flex-col gap-1">
              <Snowflake className="w-3.5 h-3.5 text-sky-300" />
              <span className="text-slate-200 font-medium">Barra por jugador</span>
              <span className="text-[11px]">J1 / J2 / Online</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#090f1c] border border-white/10 flex flex-col gap-1">
              <Shirt className="w-3.5 h-3.5 text-emerald-300" />
              <span className="text-slate-200 font-medium">4 prendas</span>
              <span className="text-[11px]">Aislamiento térmico</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#090f1c] border border-white/10 flex flex-col gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              <span className="text-slate-200 font-medium">Hogueras -50%</span>
              <span className="text-[11px]">Remodela cabañas</span>
            </div>
          </div>
        </section>

        {/* Selección de Objetivo / Reglas (Hardcore vs Relaxed) */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Modalidad de Supervivencia y Escape
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onChangeDifficulty('hardcore')}
              className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${
                difficulty === 'hardcore'
                  ? 'bg-[#1a1314] border-red-400 text-white'
                  : 'bg-[#060b14] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-red-300">
                  <Clock className="w-4 h-4" />
                  Hardcore (Límite 15:00)
                </span>
                <span className="text-[11px] font-mono text-red-300/80">CONTRARRELOJ</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Tienes 15 minutos antes de que la tormenta cierre la cordillera. Encuentra el helicóptero de rescate en medio de la oscuridad y logra evacuar a tiempo.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onChangeDifficulty('relaxed')}
              className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${
                difficulty === 'relaxed'
                  ? 'bg-[#0f1a24] border-sky-400 text-white'
                  : 'bg-[#060b14] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-sky-300">
                  <Car className="w-4 h-4" />
                  Relaxed (Sin tiempo · Escape difícil)
                </span>
                <span className="text-[11px] font-mono text-sky-300/80">MECÁNICA &amp; RUTA</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sin reloj, pero sin helicóptero: reúne 5 piezas por el valle para reparar una de las 5 camionetas oxidadas y conduce por el desfiladero esquivando obstáculos hasta que salga el sol.
              </p>
            </button>
          </div>
        </section>

        {/* Selección de Modo de Juego */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Modo de Jugadores
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onChangeMode('single')}
              className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${
                gameMode === 'single'
                  ? 'bg-[#101a2e] border-amber-400 text-white'
                  : 'bg-[#060b14] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <Gamepad2 className="w-5 h-5 text-amber-400" />
                <span className="text-[11px] font-mono text-slate-400">PS VITA / WEB</span>
              </div>
              <div className="text-base font-semibold">Un Jugador</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Supervivencia y misterio en solitario con oscuridad total y exploración libre 360°.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onChangeMode('splitscreen')}
              className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${
                gameMode === 'splitscreen'
                  ? 'bg-[#101a2e] border-amber-400 text-white'
                  : 'bg-[#060b14] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <Users className="w-5 h-5 text-sky-400" />
                <span className="text-[11px] font-mono text-slate-400">SOLO WEB</span>
              </div>
              <div className="text-base font-semibold">Multijugador Offline</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Pantalla dividida simultánea con barras térmicas e inventario propios para J1 y J2.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onChangeMode('online')}
              className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${
                gameMode === 'online'
                  ? 'bg-[#101a2e] border-amber-400 text-white'
                  : 'bg-[#060b14] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <Globe className="w-5 h-5 text-emerald-400" />
                <span className="text-[11px] font-mono text-slate-400">WEB ↔ WEB / VITA</span>
              </div>
              <div className="text-base font-semibold">Online Cross-Play</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Multijugador Web ↔ Web y PS Vita ↔ Web con chat, piezas de camioneta, refugios y semilla compartida.
              </p>
            </button>
          </div>
        </section>

        {/* Configuración de sala Online */}
        {gameMode === 'online' && (
          <section className="space-y-4 p-4 rounded-lg bg-[#050911] border border-emerald-500/30">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="room-code-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Código de sala compartida (Web ↔ Web o PS Vita ↔ Web)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="room-code-input"
                    type="text"
                    maxLength={18}
                    value={roomCode}
                    onChange={(e) => onChangeRoomCode(e.target.value.toUpperCase())}
                    placeholder="SIERRA-01"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0b1220] border border-white/15 rounded-lg text-white focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedInvite ? 'Copiado' : 'Copiar enlace'}</span>
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="player-name-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Nombre de explorador
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => onChangePlayerName(e.target.value)}
                  placeholder="Explorador"
                  className="w-full px-3 py-2 text-sm bg-[#0b1220] border border-white/15 rounded-lg text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Salas activas en tiempo real (haz clic para unirte con misma semilla y modo)
                </span>
                <button
                  type="button"
                  onClick={() => void fetchActiveRooms()}
                  className="flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
                >
                  <RefreshCw className={`w-3 h-3 ${roomsLoading ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>
              {activeRooms.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeRooms.map((r) => (
                    <button
                      key={r.roomCode}
                      type="button"
                      onClick={() => {
                        onChangeRoomCode(r.roomCode);
                        onChangeSeed(r.seed);
                        onChangeDifficulty(r.difficulty);
                      }}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                        roomCode.trim().toUpperCase() === r.roomCode
                          ? 'bg-emerald-950/50 border-emerald-400 text-white'
                          : 'bg-[#090f1c] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="font-mono font-semibold text-emerald-300">{r.roomCode}</div>
                        <div className="text-[11px] text-slate-400">
                          #{r.seed} · {r.difficulty.toUpperCase()}
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11px] tabular-nums text-slate-300">
                        <div>{r.playerCount} jug.</div>
                        <div className="text-slate-400">
                          Web {r.webCount} · Vita {r.vitaCount}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  No hay otras salas activas aún. Inicia tu expedición para crear la sala y comparte el código o enlace con otro navegador o tu PS Vita.
                </p>
              )}
            </div>
          </section>
        )}

        {/* Partidas Guardadas en ux0:data/SierraNocturna/ y Logros Vinculados */}
        <section className="space-y-2.5 bg-[#050911] border border-white/10 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <HardDrive className="w-3.5 h-3.5 text-amber-400" />
              Partidas Guardadas en ux0:data/SierraNocturna/ (con Logros vinculados)
            </h2>
            <input
              ref={fileInputRef}
              type="file"
              accept=".sav,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    onImportSaveText(reader.result, importTargetSlotRef.current);
                  }
                };
                reader.readAsText(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {SAVE_SLOTS.map((slot) => {
              const saved = saveSlots[slot.id];
              const achCount = saved ? Object.keys(saved.achievements || {}).length : 0;
              return (
                <div
                  key={slot.id}
                  className="p-3 rounded-lg bg-[#090f1c] border border-white/10 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-amber-300">
                      <span>{slot.label} · {slot.id}.sav</span>
                      {saved && (
                        <span className="flex items-center gap-1 text-amber-200">
                          <Award className="w-3 h-3" />
                          {achCount}/{ACHIEVEMENTS_CATALOG.length}
                        </span>
                      )}
                    </div>
                    {saved ? (
                      <div className="text-[11px] text-slate-300 space-y-0.5">
                        <div>
                          #{saved.seed} · {saved.difficulty.toUpperCase()} · {saved.gameMode}
                        </div>
                        <div className="text-slate-400">
                          Calor {Math.round(saved.p1.coldBar)}% · {new Date(saved.savedAt).toLocaleDateString()}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">Ranura vacía ({slot.ux0Path})</div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {saved ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onLoadSaveSlot(saved)}
                          className="flex-1 py-1.5 text-xs font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/35 rounded-md"
                        >
                          Cargar
                        </button>
                        <button
                          type="button"
                          title="Borrar ranura"
                          onClick={() => onDeleteSaveSlot(slot.id)}
                          className="p-1.5 text-slate-400 hover:text-red-300 bg-white/5 hover:bg-red-500/15 border border-white/10 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          importTargetSlotRef.current = slot.id;
                          fileInputRef.current?.click();
                        }}
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 text-xs text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-md"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Importar .sav</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Acción principal */}
        <footer className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2">
          <p className="text-xs text-slate-400">
            Sin viaje rápido: brújula, mapa [M], chat [T], hogueras [1], refugios [2], remodelar [R] y pausa/guardar [Menú].
          </p>
          <button
            type="button"
            onClick={onStartExpedition}
            className="flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Nueva Expedición</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
