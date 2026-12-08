import { useCallback, useEffect, useMemo, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type {
  AchievementId,
  AchievementUnlockMap,
  AppTab,
  ClueItem,
  GameDifficulty,
  GameMode,
  GarmentItem,
  SaveGameData,
  SaveSlotId,
} from './types/vita';
import { INITIAL_CLUES } from './data/vitaSourceBundle';
import { MountainAudioEngine } from './three/mountainAudio';
import { MountainViewport } from './components/MountainViewport';
import { StartScreen } from './components/StartScreen';
import { TechnicalPlanView } from './components/TechnicalPlanView';
import { VitaCodeExplorer } from './components/VitaCodeExplorer';
import { ClueJournalView } from './components/ClueJournalView';
import {
  deleteSaveSlot,
  importSaveFromText,
  loadAllSaveSlots,
  writeSaveSlot,
} from './utils/saveSystem';

function generateRandomSeed(): number {
  return Math.floor(100000 + Math.random() * 8999999);
}

function readInitialUrlRoom(): { mode: GameMode; room: string } {
  try {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room')?.trim().toUpperCase();
    const modeParam = params.get('mode');
    return {
      mode: modeParam === 'online' || Boolean(roomParam) ? 'online' : 'single',
      room: roomParam && roomParam.length > 0 ? roomParam.slice(0, 18) : 'SIERRA-01',
    };
  } catch {
    return { mode: 'single', room: 'SIERRA-01' };
  }
}

export default function App() {
  const initialRoomConfig = useMemo(() => readInitialUrlRoom(), []);
  const [activeTab, setActiveTab] = useState<AppTab>('viewport');
  const [inGame, setInGame] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(1);
  const [seed, setSeed] = useState<number>(() => generateRandomSeed());
  const [gameMode, setGameMode] = useState<GameMode>(initialRoomConfig.mode);
  const [difficulty, setDifficulty] = useState<GameDifficulty>('hardcore');
  const [roomCode, setRoomCode] = useState(initialRoomConfig.room);
  const [playerName, setPlayerName] = useState('Explorador Web');

  const [saveSlots, setSaveSlots] = useState<Record<SaveSlotId, SaveGameData | null>>(() =>
    loadAllSaveSlots()
  );
  const [activeSave, setActiveSave] = useState<SaveGameData | null>(null);
  const [achievements, setAchievements] = useState<AchievementUnlockMap>({});

  const [clues, setClues] = useState<ClueItem[]>(INITIAL_CLUES);
  const [garments, setGarments] = useState<GarmentItem[]>([]);
  const [audioEnabled, setAudioEnabled] = useState(false);

  const audioEngine = useMemo(() => new MountainAudioEngine(), []);

  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, [audioEngine]);

  const handleToggleAudio = useCallback(() => {
    const next = audioEngine.toggle();
    setAudioEnabled(next);
  }, [audioEngine]);

  const handleInitWorldItems = useCallback(
    (generatedClues: ClueItem[], generatedGarments: GarmentItem[]) => {
      setClues(generatedClues);
      setGarments(generatedGarments);
    },
    []
  );

  const handleCollectClue = useCallback((clueId: string) => {
    setClues((prev) =>
      prev.map((c) => (c.id === clueId ? { ...c, collected: true } : c))
    );
  }, []);

  const handleRevealSecret = useCallback((clueId: string) => {
    setClues((prev) =>
      prev.map((c) =>
        c.id === clueId && !c.secretRevealed ? { ...c, secretRevealed: true } : c
      )
    );
  }, []);

  const handleCollectGarment = useCallback((garmentId: string) => {
    setGarments((prev) =>
      prev.map((g) => (g.id === garmentId ? { ...g, collected: true } : g))
    );
  }, []);

  const handleUnlockAchievement = useCallback((id: AchievementId) => {
    setAchievements((prev) => (prev[id] ? prev : { ...prev, [id]: Date.now() }));
  }, []);

  const handleSaveToSlot = useCallback(
    (slotId: SaveSlotId, snapshot: Omit<SaveGameData, 'slotId' | 'ux0Path' | 'savedAt'>) => {
      const saved = writeSaveSlot(slotId, {
        ...snapshot,
        slotId,
        ux0Path: `ux0:data/SierraNocturna/${slotId}.sav`,
        savedAt: Date.now(),
      });
      setSaveSlots(loadAllSaveSlots());
      return saved;
    },
    []
  );

  const handleLoadSaveSlot = useCallback((save: SaveGameData) => {
    setSeed(save.seed);
    setDifficulty(save.difficulty);
    setGameMode(save.gameMode);
    setPlayerName(save.playerName || 'Explorador Web');
    setActiveSave(save);
    setAchievements({ ...(save.achievements || {}) });
    setSessionRevision((r) => r + 1);
    setInGame(true);
    setActiveTab('viewport');
  }, []);

  const handleDeleteSaveSlot = useCallback((slotId: SaveSlotId) => {
    deleteSaveSlot(slotId);
    setSaveSlots(loadAllSaveSlots());
  }, []);

  const handleImportSaveText = useCallback((rawText: string, slotId: SaveSlotId) => {
    const imported = importSaveFromText(rawText, slotId);
    if (imported) {
      setSaveSlots(loadAllSaveSlots());
    }
  }, []);

  const handleSeedSyncedFromServer = useCallback((serverSeed: number) => {
    setSeed((prev) => (prev === serverSeed ? prev : serverSeed));
  }, []);

  const handleDifficultySyncedFromServer = useCallback((serverDifficulty: GameDifficulty) => {
    setDifficulty((prev) => (prev === serverDifficulty ? prev : serverDifficulty));
  }, []);

  const handleRandomizeSeed = useCallback(() => {
    setSeed(generateRandomSeed());
  }, []);

  const handleResetProgress = useCallback(() => {
    setSeed(generateRandomSeed());
    setActiveSave(null);
    setAchievements({});
    setClues((prev) =>
      prev.map((c) => ({ ...c, collected: false, secretRevealed: false }))
    );
    setGarments((prev) => prev.map((g) => ({ ...g, collected: false })));
  }, []);

  const handleStartExpedition = useCallback(() => {
    setActiveSave(null);
    setAchievements({});
    setSessionRevision((r) => r + 1);
    setInGame(true);
    setActiveTab('viewport');
  }, []);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#050911] text-slate-100 font-sans overflow-hidden">
      {/* Top Bar Contract: 3 zonas exactas separadas por gap-8 */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-6 border-b border-white/10 bg-[#080d18] z-30">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('viewport');
          }}
          className="text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Sierra Nocturna
        </a>

        <nav className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('viewport')}
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
              activeTab === 'viewport'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            Prototipo 3D
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('architecture')}
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
              activeTab === 'architecture'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            Plan Técnico
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('codebase')}
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
              activeTab === 'codebase'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            Código VitaSDK
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('journal')}
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
              activeTab === 'journal'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            Diario y Pistas
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleToggleAudio}
            className={`flex items-center gap-2 px-4 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              audioEnabled
                ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400'
                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
            }`}
          >
            {audioEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>Sonido activo</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>Activar sonido</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Área principal */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        {activeTab === 'viewport' && !inGame && (
          <StartScreen
            seed={seed}
            gameMode={gameMode}
            difficulty={difficulty}
            roomCode={roomCode}
            playerName={playerName}
            saveSlots={saveSlots}
            onChangeSeed={setSeed}
            onRandomizeSeed={handleRandomizeSeed}
            onChangeMode={setGameMode}
            onChangeDifficulty={setDifficulty}
            onChangeRoomCode={setRoomCode}
            onChangePlayerName={setPlayerName}
            onLoadSaveSlot={handleLoadSaveSlot}
            onDeleteSaveSlot={handleDeleteSaveSlot}
            onImportSaveText={handleImportSaveText}
            onStartExpedition={handleStartExpedition}
          />
        )}

        {inGame && (
          <div className={activeTab === 'viewport' ? 'w-full h-full block' : 'hidden'}>
            <MountainViewport
              key={sessionRevision}
              seed={seed}
              gameMode={gameMode}
              difficulty={difficulty}
              roomCode={roomCode}
              playerName={playerName}
              isTabHidden={activeTab !== 'viewport'}
              clues={clues}
              garments={garments}
              initialSave={activeSave}
              achievements={achievements}
              onInitWorldItems={handleInitWorldItems}
              onCollectClue={handleCollectClue}
              onRevealClueSecret={handleRevealSecret}
              onCollectGarment={handleCollectGarment}
              onUnlockAchievement={handleUnlockAchievement}
              onSaveToSlot={handleSaveToSlot}
              onLoadFromSlot={handleLoadSaveSlot}
              onSeedSyncedFromServer={handleSeedSyncedFromServer}
              onDifficultySyncedFromServer={handleDifficultySyncedFromServer}
              onExitToMenu={() => {
                setSaveSlots(loadAllSaveSlots());
                setInGame(false);
              }}
              audioEngine={audioEngine}
            />
          </div>
        )}

        {activeTab === 'architecture' && <TechnicalPlanView />}
        {activeTab === 'codebase' && <VitaCodeExplorer />}
        {activeTab === 'journal' && (
          <ClueJournalView
            seed={seed}
            clues={clues}
            garments={garments}
            achievements={achievements}
            onResetProgress={handleResetProgress}
            onJumpToViewport={() => setActiveTab('viewport')}
          />
        )}
      </main>
    </div>
  );
}
