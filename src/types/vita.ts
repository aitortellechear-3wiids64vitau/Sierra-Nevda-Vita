export type AppTab = 'viewport' | 'architecture' | 'codebase' | 'journal';

export type GameMode = 'single' | 'splitscreen' | 'online';

export type GameDifficulty = 'hardcore' | 'relaxed';

export type CluePropType = 'recorder' | 'map' | 'photograph' | 'key';

export type GroundSurfaceType = 'snow' | 'road' | 'wood';

export interface ClueItem {
  id: string;
  index: number;
  type: CluePropType;
  title: string;
  locationLabel: string;
  worldPos: [number, number, number];
  indoors?: boolean;
  frontNote: string;
  hiddenBackNote: string;
  beaconStage: number;
  collected: boolean;
  secretRevealed: boolean;
}

export interface GarmentItem {
  id: string;
  name: string;
  coldReductionPct: number;
  locationLabel: string;
  worldPos: [number, number, number];
  indoors: boolean;
  collected: boolean;
}

export interface ResourceCrateItem {
  id: string;
  worldPos: [number, number, number];
  timber: number;
  scrap: number;
  collected: boolean;
}

export interface TruckPartItem {
  id: string;
  name: string;
  worldPos: [number, number, number];
  locationLabel: string;
  collected: boolean;
}

export interface RustedTruckState {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  partsInstalled: number; // 0..5 (5 = reparada y conducible)
}

export interface BuiltStructure {
  id: string;
  kind: 'campfire' | 'shelter';
  level: 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
  yaw: number;
  ownerId: string;
}

export interface RemotePlayer {
  id: string;
  name: string;
  platform: 'web' | 'psvita';
  x: number;
  y: number;
  z: number;
  yaw: number;
  flashlightOn: boolean;
  coldBar?: number;
  timber?: number;
  garmentsCount?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  platform: 'web' | 'psvita' | 'system';
  text: string;
  timestamp: number;
}

export interface NPCCharacter {
  id: string;
  name: string;
  role: string;
  worldPos: [number, number, number];
  yaw: number;
  indoors: boolean;
  dialogueLines: string[];
}

export interface MapMarkerPin {
  id: string;
  nx: number;
  ny: number;
  label: string;
}

export interface GeneratedLandmark {
  id: string;
  name: string;
  kind: 'abandoned' | 'store' | 'inhabited' | 'tower' | 'overlook' | 'helicopter' | 'pass';
  x: number;
  z: number;
}

export interface VitaSimulationSettings {
  flashlightOn: boolean;
  beamFocus: number; // 0 (wide flood) -> 1 (tight spot)
  gyroSway: boolean;
  vitaFrameMode: boolean; // 960x544 OLED frame preview
  frostLevel: number;
  showVirtualSticks: boolean;
}

export type AchievementId =
  | 'first_fire'
  | 'shelter_builder'
  | 'remodel_cabin'
  | 'warm_wardrobe'
  | 'clue_hunter'
  | 'social_survivor'
  | 'cold_recovery'
  | 'mechanic_master'
  | 'hardcore_escape'
  | 'sunny_dawn';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  points: number;
}

export type AchievementUnlockMap = Partial<Record<AchievementId, number>>;

export type SaveSlotId = 'slot1' | 'slot2' | 'slot3';

export interface PlayerSaveSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  coldBar: number;
  timber: number;
  scrap: number;
  truckParts: number;
  garmentIds: string[];
}

export interface SaveGameData {
  slotId: SaveSlotId;
  ux0Path: string;
  savedAt: number;
  seed: number;
  difficulty: GameDifficulty;
  gameMode: GameMode;
  playerName: string;
  hardcoreTimeLeftSec: number;
  p1: PlayerSaveSnapshot;
  p2: PlayerSaveSnapshot;
  collectedClueIds: string[];
  revealedClueIds: string[];
  collectedCrateIds: string[];
  collectedTruckPartIds: string[];
  trucksInstalled: Record<string, number>;
  remodeledBuildingIds: string[];
  builtStructures: BuiltStructure[];
  talkedNpcIds: string[];
  achievements: AchievementUnlockMap;
}

export interface PlayerBarsSnapshot {
  coldBar: number;
  coldDrainPct: number;
  timber: number;
  scrap: number;
  truckParts: number;
  garmentsCount: number;
  indoors: boolean;
  inWarmRefuge: boolean;
  nearCampfire: boolean;
  zoneName: string;
  nearbyPrompt: string | null;
}

export interface TelemetrySnapshot {
  playerX: number;
  playerY: number;
  playerZ: number;
  yawRad: number;
  chunkX: number;
  chunkZ: number;
  surfaceType: GroundSurfaceType;
  indoors: boolean;
  inWarmRefuge: boolean;
  nearCampfire: boolean;
  coldBar: number; // 0..100
  coldDrainPct: number;
  timber: number;
  scrap: number;
  truckParts: number;
  drivingTruckId: string | null;
  truckSpeedKmh: number;
  hardcoreTimeLeftSec: number;
  zoneName: string;
  distanceToBeacon: number;
  objectiveLabel: string;
  objectiveBearingRad: number;
  objectiveDistM: number;
  nearbyPrompt: string | null;
  nearbyStructureId: string | null;
  nearbyStructureKind: 'campfire' | 'shelter' | null;
  nearbyStructureLevel: number | null;
  nearbyAbandonedBuildingId: string | null;
  footprintsCount: number;
  p2Bars?: PlayerBarsSnapshot;
  remotePlayersList: RemotePlayer[];
}
