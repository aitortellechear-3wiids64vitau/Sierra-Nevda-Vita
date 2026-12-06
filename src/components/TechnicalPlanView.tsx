import React from 'react';

const MEMORY_BUDGET = [
  { subsystem: 'Chunks de terreno 3×3 (128 m cada uno)', ram: '24.0 MB', vram: '16.0 MB', notes: 'Generación 360° por semilla xorshift32 (world_gen.c) + vértices 44 B' },
  { subsystem: 'Pueblos, refugios y construcciones (.VMSH)', ram: '38.0 MB', vram: '28.0 MB', notes: 'Cabañas transitables, tienda, hogueras (-50% frío) y refugios Lv1–Lv3' },
  { subsystem: 'Texturas .GXT (PVRTC 4bpp / DXT5)', ram: '12.0 MB', vram: '54.0 MB', notes: 'Nieve, corteza, tablones, metal oxidado, prendas y normal maps' },
  { subsystem: 'Buffers TBDR vitaGL + Framebuffers', ram: '0.0 MB', vram: '22.0 MB', notes: '960×544 MSAA 2x + 16 MB parameter buffer sceGxm' },
  { subsystem: 'Red SceNet + Audio ATRAC9 + Sistema', ram: '86.0 MB', vram: '0.0 MB', notes: 'Cross-Play WebSocket PS Vita ↔ Web, viento posicional y muffle interior' },
];

export const TechnicalPlanView: React.FC = () => {
  return (
    <div className="h-full overflow-y-auto bg-[#070b14] text-slate-200">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-12">
        <header className="space-y-3 border-b border-white/10 pb-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Arquitectura PlayStation Vita + Cross-Play Web</span>
            <span aria-hidden="true">·</span>
            <span>PowerVR SGX543MP4+</span>
            <span aria-hidden="true">·</span>
            <span>GitHub Actions VitaSDK VPK</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white max-w-2xl">
            Mundo Abierto por Semilla, Supervivencia Térmica y Cross-Play
          </h1>
          <p className="text-base text-slate-300 max-w-3xl leading-relaxed">
            Diseño técnico orientado a exprimir la PS Vita a 960×544: oscuridad nocturna absoluta más allá de la linterna, niebla fija espesa (sin deslizadores de trampa), mundo gigante generado 360° por semilla aleatoria, prendas térmicas, construcción modular y multijugador online PS Vita ↔ Web.
          </p>
        </header>

        {/* 01. Generación Aleatoria, Oscuridad y Niebla */}
        <section className="space-y-5">
          <h2 className="text-xl font-semibold text-white">
            01. Mundo Gigante Aleatorio (360°) y Oscuridad Extrema
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2.5">
              <h3 className="text-sm font-semibold text-amber-300">
                Semilla Única xorshift32 (world_gen.c)
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Cada partida arranca con una semilla distinta tomada del reloj de hardware (<span className="font-mono text-slate-100">sceKernelGetProcessTimeWide</span>) o sincronizada desde la sala online. El relieve de crestas, los asentamientos abandonados, las tiendas y los refugios habitados se reparten en los 360° con mesetas suavizadas alrededor de cada edificio.
              </p>
            </div>
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2.5">
              <h3 className="text-sm font-semibold text-amber-300">
                Oscuridad Casi Total + Niebla Fija
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                El shader <span className="font-mono text-slate-100">snow_terrain.cg</span> fija la luz ambiental residual en apenas <span className="font-mono text-slate-100">0.002–0.008</span> y aplica niebla Exp2 fija (<span className="font-mono text-slate-100">0.078–0.084</span>), recortando la visibilidad real a unos metros y permitiendo fijar <span className="font-mono text-slate-100">zFar = 44 m</span> en Vita.
              </p>
            </div>
          </div>
        </section>

        {/* 02. Supervivencia, Prendas y Construcción Modular */}
        <section className="space-y-5">
          <h2 className="text-xl font-semibold text-white">
            02. Barra de Frío, Prendas, Hogueras (-50%) y Refugios
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2">
              <div className="text-xs text-slate-400">Termorregulación (survival_build.c)</div>
              <h3 className="text-base font-medium text-white">Barra de Frío y Refugios</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Al explorar la intemperie desciende la barra de calor corporal. Entrar en pueblos habitados o en un refugio propio Nivel 3 con estufa regenera calor rápidamente.
              </p>
            </div>
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2">
              <div className="text-xs text-slate-400">Equipamiento de Abrigo</div>
              <h3 className="text-base font-medium text-white">4 Prendas Térmicas</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Dentro de cabañas y refugios puedes recoger Abrigo Térmico (-28%), Gorro y Bufanda (-16%), Guantes (-14%) y Botas Polares (-17%), acumulando resistencia al viento helado.
              </p>
            </div>
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2">
              <div className="text-xs text-slate-400">Ingeniería en Campo</div>
              <h3 className="text-base font-medium text-white">Hogueras y Remodelación</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Recolecta madera para construir hogueras (reducen 50% el frío en 7 m) y refugios desde cero (4 mad.), o remodela cabañas abandonadas por solo 2 de madera encendiendo su estufa.
              </p>
            </div>
          </div>
        </section>

        {/* 03. Modos Hardcore/Relaxed, Cross-Play y Chat */}
        <section className="space-y-5">
          <h2 className="text-xl font-semibold text-white">
            03. Hardcore / Relaxed, Multijugador con Chat y Compilación VPK
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2.5">
              <h3 className="text-sm font-semibold text-amber-300">
                Cross-Play WebSocket (vita_net.c), Barras Individuales y Colisiones
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Cada jugador dispone de sus propias barras independientes de calor, madera y prendas (en pantalla dividida offline y sincronizadas en online). En modo <span className="text-slate-100">Hardcore</span> dispones de 15:00 para alcanzar el helicóptero; en <span className="text-slate-100">Relaxed</span> reparas 1 de 5 camionetas hasta el amanecer soleado (<span className="text-slate-100">FIN</span>). Las paredes de refugios, mobiliario, construcciones y rocas emplean push-out AABB/OBB con sub-stepping para impedir atravesar muros.
              </p>
            </div>
            <div className="p-5 rounded-xl bg-[#0c1322] border border-white/10 space-y-2.5">
              <h3 className="text-sm font-semibold text-amber-300">
                Guardado en ux0:data/, Logros por Partida y Pipeline VPK
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                El módulo <span className="font-mono text-slate-100">save_ux0.c</span> crea <span className="font-mono text-slate-100">ux0:data/SierraNocturna/slot%d.sav</span> mediante <span className="font-mono text-slate-100">sceIoOpen</span> con 10 logros vinculados de forma aislada a cada partida guardada, junto al workflow de <span className="font-mono text-slate-100">vitasdk/vitasdk:latest</span> para compilar <span className="font-mono text-slate-100">SierraNocturna.vpk</span>.
              </p>
            </div>
          </div>
        </section>

        {/* 04. Presupuesto Real RAM / VRAM */}
        <section className="space-y-5">
          <h2 className="text-xl font-semibold text-white">
            04. Presupuesto de Memoria en PS Vita (512 MB RAM / 128 MB VRAM)
          </h2>
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0c1322]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Subsistema</th>
                  <th className="py-3 px-4 font-medium">RAM Principal</th>
                  <th className="py-3 px-4 font-medium">VRAM (CDRAM)</th>
                  <th className="py-3 px-4 font-medium">Estrategia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {MEMORY_BUDGET.map((row) => (
                  <tr key={row.subsystem}>
                    <td className="py-3 px-4 font-medium text-slate-100">{row.subsystem}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-sky-300">{row.ram}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-amber-300">{row.vram}</td>
                    <td className="py-3 px-4 text-slate-400">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
