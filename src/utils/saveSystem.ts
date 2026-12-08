import type {
  AchievementDefinition,
  AchievementId,
  SaveGameData,
  SaveSlotId,
} from '../types/vita';

export const UX0_BASE_DIR = 'ux0:data/SierraNocturna';

export const SAVE_SLOTS: Array<{ id: SaveSlotId; label: string; ux0Path: string }> = [
  { id: 'slot1', label: 'Ranura 1', ux0Path: `${UX0_BASE_DIR}/slot1.sav` },
  { id: 'slot2', label: 'Ranura 2', ux0Path: `${UX0_BASE_DIR}/slot2.sav` },
  { id: 'slot3', label: 'Ranura 3', ux0Path: `${UX0_BASE_DIR}/slot3.sav` },
];

export const ACHIEVEMENTS_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_fire',
    title: 'Chispa en la Ventisca',
    description: 'Enciende tu primera hoguera de campo (-50% frío).',
    points: 10,
  },
  {
    id: 'shelter_builder',
    title: 'Arquitecto Polar',
    description: 'Construye un refugio modular propio en la montaña.',
    points: 15,
  },
  {
    id: 'remodel_cabin',
    title: 'Nuevo Hogar',
    description: 'Remodela una cabaña abandonada o sube un refugio a Nivel 3.',
    points: 20,
  },
  {
    id: 'warm_wardrobe',
    title: 'Equipado para el Ártico',
    description: 'Encuentra y equipa las 4 prendas térmicas en esta partida.',
    points: 20,
  },
  {
    id: 'clue_hunter',
    title: 'Verdad en el Hielo',
    description: 'Recoge las 4 pistas e inspecciona un reverso oculto.',
    points: 25,
  },
  {
    id: 'social_survivor',
    title: 'Voces en la Niebla',
    description: 'Habla con ambos supervivientes (Marta y Tomás).',
    points: 15,
  },
  {
    id: 'cold_recovery',
    title: 'Al Borde de la Hipotermia',
    description: 'Sobrevive por debajo del 25% de calor y recupérate al 80%.',
    points: 20,
  },
  {
    id: 'mechanic_master',
    title: 'Mecánico del Valle',
    description: 'Repara una camioneta oxidada con 5 piezas en modo Relaxed.',
    points: 25,
  },
  {
    id: 'hardcore_escape',
    title: 'Extracción Nocturna',
    description: 'Escapa en el helicóptero antes de los 15:00 en modo Hardcore.',
    points: 35,
  },
  {
    id: 'sunny_dawn',
    title: 'Amanecer en la Cordillera',
    description: 'Cruza el desfiladero en camioneta hasta ver el sol (FIN).',
    points: 35,
  },
];

function storageKeyForSlot(slotId: SaveSlotId): string {
  return `${UX0_BASE_DIR}/${slotId}.sav`;
}

export function getAchievementTitle(id: AchievementId): string {
  return ACHIEVEMENTS_CATALOG.find((a) => a.id === id)?.title || id;
}

export function loadSaveSlot(slotId: SaveSlotId): SaveGameData | null {
  try {
    const raw = window.localStorage.getItem(storageKeyForSlot(slotId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveGameData;
    if (!parsed || typeof parsed.seed !== 'number') return null;
    return {
      ...parsed,
      slotId,
      ux0Path: storageKeyForSlot(slotId),
      achievements: parsed.achievements || {},
    };
  } catch {
    return null;
  }
}

export function loadAllSaveSlots(): Record<SaveSlotId, SaveGameData | null> {
  return {
    slot1: loadSaveSlot('slot1'),
    slot2: loadSaveSlot('slot2'),
    slot3: loadSaveSlot('slot3'),
  };
}

export function writeSaveSlot(slotId: SaveSlotId, data: SaveGameData): SaveGameData {
  const payload: SaveGameData = {
    ...data,
    slotId,
    ux0Path: storageKeyForSlot(slotId),
    savedAt: Date.now(),
  };
  window.localStorage.setItem(storageKeyForSlot(slotId), JSON.stringify(payload));
  return payload;
}

export function deleteSaveSlot(slotId: SaveSlotId): void {
  window.localStorage.removeItem(storageKeyForSlot(slotId));
}

export function exportSaveToUx0File(data: SaveGameData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SierraNocturna_${data.slotId}.sav`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function importSaveFromText(rawText: string, slotId: SaveSlotId): SaveGameData | null {
  try {
    const parsed = JSON.parse(rawText) as SaveGameData;
    if (!parsed || typeof parsed.seed !== 'number' || !parsed.p1) return null;
    return writeSaveSlot(slotId, { ...parsed, slotId });
  } catch {
    return null;
  }
}
