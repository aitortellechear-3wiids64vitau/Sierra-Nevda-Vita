import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Award,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Eye,
  Flame,
  Flashlight,
  Gamepad2,
  Hammer,
  Hand,
  HardDrive,
  Home,
  Lock,
  Map as MapIcon,
  MessageSquare,
  Monitor,
  Pause,
  Play,
  RotateCw,
  Save,
  Send,
  Shirt,
  Snowflake,
  Sun,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AchievementId,
  AchievementUnlockMap,
  BuiltStructure,
  ChatMessage,
  ClueItem,
  GameDifficulty,
  GameMode,
  GarmentItem,
  GeneratedLandmark,
  MapMarkerPin,
  RemotePlayer,
  SaveGameData,
  SaveSlotId,
  TelemetrySnapshot,
  VitaSimulationSettings,
} from '../types/vita';
import { createProceduralTextureSet } from '../three/proceduralTextures';
import {
  buildMountainWorld,
  createCampfireMesh,
  createCluePropGroup,
  createGarmentPropMesh,
  createModularShelterMesh,
  createSurvivorAvatar,
  createTruckPartMesh,
  queryGroundSurface,
  remodelAbandonedBuilding,
  resolveEntityWorldCollision,
  sampleMountainHeightSeeded,
} from '../three/worldAssets';
import type { MountainAudioEngine } from '../three/mountainAudio';
import { PaperMapModal } from './PaperMapModal';
import { RealisticCompassHud } from './RealisticCompassHud';
import {
  ACHIEVEMENTS_CATALOG,
  SAVE_SLOTS,
  exportSaveToUx0File,
  getAchievementTitle,
  loadAllSaveSlots,
} from '../utils/saveSystem';

interface MountainViewportProps {
  seed: number;
  gameMode: GameMode;
  difficulty: GameDifficulty;
  roomCode: string;
  playerName: string;
  isTabHidden?: boolean;
  clues: ClueItem[];
  garments: GarmentItem[];
  initialSave: SaveGameData | null;
  achievements: AchievementUnlockMap;
  onInitWorldItems: (clues: ClueItem[], garments: GarmentItem[]) => void;
  onCollectClue: (clueId: string) => void;
  onRevealClueSecret: (clueId: string) => void;
  onCollectGarment: (garmentId: string) => void;
  onUnlockAchievement: (id: AchievementId) => void;
  onSaveToSlot: (
    slotId: SaveSlotId,
    snapshot: Omit<SaveGameData, 'slotId' | 'ux0Path' | 'savedAt'>
  ) => SaveGameData;
  onLoadFromSlot: (save: SaveGameData) => void;
  onSeedSyncedFromServer?: (seed: number) => void;
  onDifficultySyncedFromServer?: (difficulty: GameDifficulty) => void;
  onExitToMenu: () => void;
  audioEngine: MountainAudioEngine;
}

type GameOutcome = null | 'escaped_hardcore' | 'escaped_relaxed' | 'timeout' | 'frozen';

const FIXED_FOG_DENSITY = 0.084;
const HARDCORE_LIMIT_SEC = 15 * 60;
const REQUIRED_TRUCK_PARTS = 5;
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _nightColor = new THREE.Color(0x010205);
const _sunnyColor = new THREE.Color(0x7cc4f5);
const _nightHemiSky = new THREE.Color(0x060a14);
const _sunnyHemiSky = new THREE.Color(0xcceaff);
const _nightHemiGround = new THREE.Color(0x010204);
const _sunnyHemiGround = new THREE.Color(0xb8c8d8);
const _nightRim = new THREE.Color(0x101c30);
const _sunnyRim = new THREE.Color(0xfff1cf);

function formatTimerMMSS(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const MountainViewport: React.FC<MountainViewportProps> = ({
  seed,
  gameMode,
  difficulty,
  roomCode,
  playerName,
  isTabHidden = false,
  clues,
  garments,
  initialSave,
  achievements,
  onInitWorldItems,
  onCollectClue,
  onRevealClueSecret,
  onCollectGarment,
  onUnlockAchievement,
  onSaveToSlot,
  onLoadFromSlot,
  onSeedSyncedFromServer,
  onDifficultySyncedFromServer,
  onExitToMenu,
  audioEngine,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [pauseSubTab, setPauseSubTab] = useState<'saves' | 'achievements'>('saves');
  const [saveSlots, setSaveSlots] = useState<Record<SaveSlotId, SaveGameData | null>>(() =>
    loadAllSaveSlots()
  );
  const [gameOutcome, setGameOutcome] = useState<GameOutcome>(null);
  const [inspectingClueId, setInspectingClueId] = useState<string | null>(null);
  const [activeDialogue, setActiveDialogue] = useState<{
    npcName: string;
    role: string;
    line: string;
  } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerPin[]>([]);
  const [landmarks, setLandmarks] = useState<GeneratedLandmark[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [copiedRoomInvite, setCopiedRoomInvite] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [achievementBanner, setAchievementBanner] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const [chatOpen, setChatOpen] = useState(gameMode !== 'single');
  const [chatText, setChatText] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'init-hint',
      senderId: 'system',
      senderName: 'Radio',
      platform: 'system',
      text:
        difficulty === 'hardcore'
          ? 'Modo Hardcore: localiza el helicóptero de rescate en menos de 15:00.'
          : 'Modo Relaxed: busca 5 piezas mecánicas, repara una de las 5 camionetas oxidadas y escapa por el desfiladero.',
      timestamp: Date.now(),
    },
  ]);

  const [settings, setSettings] = useState<VitaSimulationSettings>({
    flashlightOn: true,
    beamFocus: 0.58,
    gyroSway: true,
    vitaFrameMode: false,
    frostLevel: 0.2,
    showVirtualSticks: false,
  });

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    playerX: 0,
    playerY: 1.72,
    playerZ: 0,
    yawRad: 0,
    chunkX: 0,
    chunkZ: 0,
    surfaceType: 'snow',
    indoors: false,
    inWarmRefuge: false,
    nearCampfire: false,
    coldBar: 100,
    coldDrainPct: 100,
    timber: 10,
    scrap: 4,
    truckParts: 0,
    drivingTruckId: null,
    truckSpeedKmh: 0,
    hardcoreTimeLeftSec: HARDCORE_LIMIT_SEC,
    zoneName: 'Zona de Caída',
    distanceToBeacon: 125,
    objectiveLabel: difficulty === 'hardcore' ? 'Helicóptero' : 'Piezas',
    objectiveBearingRad: 0,
    objectiveDistM: 125,
    nearbyPrompt: null,
    nearbyStructureId: null,
    nearbyStructureKind: null,
    nearbyStructureLevel: null,
    nearbyAbandonedBuildingId: null,
    footprintsCount: 0,
    p2Bars:
      gameMode === 'splitscreen'
        ? {
            coldBar: 100,
            coldDrainPct: 100,
            timber: 8,
            scrap: 2,
            truckParts: 0,
            garmentsCount: 0,
            indoors: false,
            inWarmRefuge: false,
            nearCampfire: false,
            zoneName: 'Zona de Caída',
            nearbyPrompt: null,
          }
        : undefined,
    remotePlayersList: [],
  });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const cluesRef = useRef(clues);
  cluesRef.current = clues;
  const garmentsRef = useRef(garments);
  garmentsRef.current = garments;
  const achievementsRef = useRef(achievements);
  achievementsRef.current = achievements;
  const initialSaveRef = useRef(initialSave);
  const inspectingIdRef = useRef(inspectingClueId);
  inspectingIdRef.current = inspectingClueId;
  const activeDialogueRef = useRef(activeDialogue);
  activeDialogueRef.current = activeDialogue;
  const mapOpenRef = useRef(mapOpen);
  mapOpenRef.current = mapOpen;
  const pausedRef = useRef(isPaused || isTabHidden);
  pausedRef.current = isPaused || isTabHidden;
  const outcomeRef = useRef(gameOutcome);
  outcomeRef.current = gameOutcome;

  const callbacksRef = useRef({
    onInitWorldItems,
    onCollectClue,
    onRevealClueSecret,
    onCollectGarment,
    onUnlockAchievement,
    onSeedSyncedFromServer,
    onDifficultySyncedFromServer,
  });
  callbacksRef.current = {
    onInitWorldItems,
    onCollectClue,
    onRevealClueSecret,
    onCollectGarment,
    onUnlockAchievement,
    onSeedSyncedFromServer,
    onDifficultySyncedFromServer,
  };

  const virtualInputRef = useRef({ moveX: 0, moveY: 0, lookX: 0, lookY: 0 });
  const inspectRotRef = useRef({ yaw: 0.35, pitch: 0.15 });

  const actionBridgeRef = useRef<{
    triggerInteract: () => void;
    buildStructure: (kind: 'campfire' | 'shelter') => void;
    remodelNearest: () => void;
    demolishNearest: () => void;
    sendChat: (text: string) => void;
    captureSaveSnapshot: () => Omit<SaveGameData, 'slotId' | 'ux0Path' | 'savedAt'>;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => {
      setStatusBanner((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  const triggerAchievementBanner = useCallback((id: AchievementId) => {
    const title = getAchievementTitle(id);
    setAchievementBanner(`Logro desbloqueado: ${title}`);
    window.setTimeout(() => {
      setAchievementBanner((cur) => (cur === `Logro desbloqueado: ${title}` ? null : cur));
    }, 3400);
  }, []);

  const wipeFrost = useCallback(() => {
    setSettings((prev) => ({ ...prev, frostLevel: 0 }));
  }, []);

  const toggleFlashlight = useCallback(() => {
    audioEngine.playFlashlightClick();
    setSettings((prev) => ({ ...prev, flashlightOn: !prev.flashlightOn }));
  }, [audioEngine]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen]);

  const handleSendChat = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = chatText.trim();
      if (!trimmed) return;
      actionBridgeRef.current?.sendChat(trimmed);
      setChatText('');
    },
    [chatText]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 960, container.clientHeight || 544);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color(0x010205);
    scene.background = fogColor;
    const sceneFog = new THREE.FogExp2(0x010205, FIXED_FOG_DENSITY);
    scene.fog = sceneFog;

    // Oscuridad extrema al iniciar (se vuelve soleado y luminoso al lograr la salida)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.015;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0x060a14, 0x010204, 0.06);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0x101c30, 0.03);
    sunLight.position.set(35, 55, 25);
    scene.add(sunLight);

    const camP1 = new THREE.PerspectiveCamera(
      64,
      (container.clientWidth || 960) / (container.clientHeight || 544),
      0.1,
      220
    );
    const camP2 = new THREE.PerspectiveCamera(
      64,
      ((container.clientWidth || 960) * 0.5) / (container.clientHeight || 544),
      0.1,
      220
    );

    // Linterna Jugador 1
    const flash1 = new THREE.SpotLight(0xffe1b5, 34, 35, 0.44, 0.65, 1.55);
    flash1.castShadow = !isSoftwareGl;
    flash1.shadow.mapSize.set(1024, 1024);
    flash1.shadow.camera.near = 0.25;
    flash1.shadow.camera.far = 34;
    flash1.shadow.bias = -0.0004;
    scene.add(flash1, flash1.target);

    const coneGeo = new THREE.ConeGeometry(4.0, 12.5, 24, 1, true);
    coneGeo.translate(0, -6.25, 0);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat1 = new THREE.MeshBasicMaterial({
      color: 0xffe4be,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const volCone1 = new THREE.Mesh(coneGeo, coneMat1);
    scene.add(volCone1);

    // Linterna Jugador 2 (Split-Screen offline)
    const flash2 = new THREE.SpotLight(0xcbe8ff, 30, 32, 0.46, 0.65, 1.55);
    scene.add(flash2, flash2.target);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const tex = createProceduralTextureSet(maxAniso);

    // Construir mundo aleatorio completo según semilla y dificultad
    const world = buildMountainWorld(tex, seed, difficulty);
    scene.add(world.worldGroup);
    setLandmarks(world.profile.landmarks);
    const loadedSave = initialSaveRef.current;

    const hydratedClues = world.initialClues.map((c) => ({
      ...c,
      collected: loadedSave ? loadedSave.collectedClueIds.includes(c.id) : false,
      secretRevealed: loadedSave ? loadedSave.revealedClueIds.includes(c.id) : false,
    }));
    const hydratedGarments = world.initialGarments.map((g) => ({
      ...g,
      collected: loadedSave
        ? loadedSave.p1.garmentIds.includes(g.id) || loadedSave.p2.garmentIds.includes(g.id)
        : false,
    }));
    callbacksRef.current.onInitWorldItems(hydratedClues, hydratedGarments);

    // Avatar de Jugador 1 (visible para Jugador 2 en Split-Screen y para jugadores online)
    const p1Avatar = createSurvivorAvatar('web');
    p1Avatar.group.visible = false;
    scene.add(p1Avatar.group);

    // Avatar de Jugador 2 (visible para Jugador 1 en Split-Screen)
    const p2Avatar = createSurvivorAvatar('psvita');
    p2Avatar.group.visible = gameMode === 'splitscreen';
    scene.add(p2Avatar.group);

    // Pistas 3D
    const worldClueNodes = new Map<string, { root: THREE.Group; prop: THREE.Group }>();
    hydratedClues.forEach((clue) => {
      const [wx, , wz] = clue.worldPos;
      const surf = queryGroundSurface(world.profile, wx, wz, world.buildings);
      const baseY = surf.indoors ? surf.y + 0.8 : surf.y;

      const root = new THREE.Group();
      root.position.set(wx, baseY, wz);
      if (!surf.indoors) {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.45, 0.68),
          new THREE.MeshStandardMaterial({ map: tex.woodAlbedo, normalMap: tex.woodNormal, roughness: 0.85 })
        );
        crate.position.y = 0.22;
        root.add(crate);
      }
      const prop = createCluePropGroup(clue.type);
      prop.position.set(0, surf.indoors ? 0.14 : 0.62, 0);
      prop.rotation.x = -0.3;
      root.add(prop);
      root.visible = !clue.collected;
      scene.add(root);
      worldClueNodes.set(clue.id, { root, prop });
    });

    // Prendas de abrigo
    const worldGarmentNodes = new Map<string, THREE.Group>();
    hydratedGarments.forEach((gItem) => {
      const [wx, , wz] = gItem.worldPos;
      const surf = queryGroundSurface(world.profile, wx, wz, world.buildings);
      const mesh = createGarmentPropMesh();
      mesh.position.set(wx, surf.y + 0.6, wz);
      mesh.visible = !gItem.collected;
      scene.add(mesh);
      worldGarmentNodes.set(gItem.id, mesh);
    });

    // Piezas mecánicas para reparar una de las 5 camionetas oxidadas (Modo Relaxed)
    const truckPartsState = world.truckParts.map((tp) => ({
      ...tp,
      collected: loadedSave ? loadedSave.collectedTruckPartIds.includes(tp.id) : false,
    }));
    const truckPartNodes = new Map<string, THREE.Group>();
    truckPartsState.forEach((tp) => {
      const [px, , pz] = tp.worldPos;
      const surf = queryGroundSurface(world.profile, px, pz, world.buildings);
      const m = createTruckPartMesh();
      m.position.set(px, surf.y + 0.55, pz);
      m.visible = !tp.collected;
      scene.add(m);
      truckPartNodes.set(tp.id, m);
    });

    // Restaurar camionetas reparadas si proviene de guardado
    if (loadedSave) {
      world.trucks.forEach((tr) => {
        const inst = loadedSave.trucksInstalled[tr.state.id] || 0;
        tr.state.partsInstalled = inst;
        if (inst >= REQUIRED_TRUCK_PARTS) {
          tr.headlight.intensity = 28;
          tr.headlightBulbMat.emissiveIntensity = 3.2;
        }
      });
      loadedSave.remodeledBuildingIds.forEach((bid) => {
        const b = world.buildings.find((item) => item.id === bid);
        if (b) remodelAbandonedBuilding(b);
      });
    }

    // Cajas de madera/chatarra
    const cratesState = world.initialCrates.map((c) => ({
      ...c,
      collected: loadedSave ? loadedSave.collectedCrateIds.includes(c.id) : false,
    }));
    const crateNodes = new Map<string, THREE.Mesh>();
    const resCrateGeo = new THREE.BoxGeometry(0.75, 0.55, 0.75);
    const resCrateMat = new THREE.MeshStandardMaterial({
      map: tex.woodAlbedo,
      normalMap: tex.woodNormal,
      roughness: 0.88,
    });
    cratesState.forEach((c) => {
      const [cx, , cz] = c.worldPos;
      const cy = sampleMountainHeightSeeded(world.profile, cx, cz);
      const m = new THREE.Mesh(resCrateGeo, resCrateMat);
      m.position.set(cx, cy + 0.27, cz);
      m.visible = !c.collected;
      scene.add(m);
      crateNodes.set(c.id, m);
    });

    // Estructuras construidas (Hogueras + Refugios Modulares)
    const builtStructures = new Map<string, BuiltStructure>();
    const builtMeshes = new Map<string, THREE.Group>();

    const syncStructureMesh = (st: BuiltStructure) => {
      const existing = builtMeshes.get(st.id);
      if (existing) {
        scene.remove(existing);
        builtMeshes.delete(st.id);
      }
      const mesh =
        st.kind === 'campfire'
          ? createCampfireMesh(tex)
          : createModularShelterMesh(st.level, tex);
      mesh.position.set(st.x, st.y, st.z);
      mesh.rotation.y = st.yaw;
      scene.add(mesh);
      builtMeshes.set(st.id, mesh);
    };

    const removeStructureMesh = (id: string) => {
      const existing = builtMeshes.get(id);
      if (existing) {
        scene.remove(existing);
        builtMeshes.delete(id);
      }
    };

    if (loadedSave) {
      loadedSave.builtStructures.forEach((st) => {
        builtStructures.set(st.id, st);
        syncStructureMesh(st);
      });
    }

    // Jugadores remotos (Online Cross-Play Web <-> Web y PS Vita <-> Web)
    const remotePlayers = new Map<string, RemotePlayer>();
    const remoteAvatars = new Map<string, ReturnType<typeof createSurvivorAvatar>>();
    let ws: WebSocket | null = null;
    let reconnectTimer = 0;
    let isDisposedForNet = false;
    let selfNetId = '';

    const upsertRemotePlayer = (rp: RemotePlayer) => {
      if (rp.id === selfNetId) return;
      remotePlayers.set(rp.id, rp);
      let av = remoteAvatars.get(rp.id);
      if (!av) {
        av = createSurvivorAvatar(rp.platform);
        scene.add(av.group);
        remoteAvatars.set(rp.id, av);
      }
      av.group.position.set(rp.x, rp.y - 1.72, rp.z);
      av.group.rotation.y = rp.yaw;
      av.beamMesh.visible = rp.flashlightOn;
      av.spotLight.intensity = rp.flashlightOn ? 4.5 : 0;
      setOnlineCount(1 + remotePlayers.size);
    };

    const removeRemotePlayer = (id: string) => {
      remotePlayers.delete(id);
      const av = remoteAvatars.get(id);
      if (av) {
        scene.remove(av.group);
        remoteAvatars.delete(id);
      }
      setOnlineCount(1 + remotePlayers.size);
    };

    const applyTruckSync = (truckId: string, partsInstalled: number) => {
      const tr = world.trucks.find((item) => item.state.id === truckId);
      if (!tr) return;
      tr.state.partsInstalled = Math.max(tr.state.partsInstalled, Math.min(REQUIRED_TRUCK_PARTS, partsInstalled));
      if (tr.state.partsInstalled >= REQUIRED_TRUCK_PARTS) {
        tr.headlight.intensity = 28;
        tr.headlightBulbMat.emissiveIntensity = 3.2;
      }
    };

    const connectOnlineSocket = () => {
      if (isDisposedForNet || gameMode !== 'online') return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws = socket;
      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: 'room:join',
            roomCode,
            seed,
            difficulty,
            name: playerName || 'Explorador Web',
            platform: 'web',
            x: p1.x,
            y: p1.y,
            z: p1.z,
            yaw: p1.yaw,
            flashlightOn: settingsRef.current.flashlightOn,
            coldBar: p1.coldBar,
            timber: p1.timber,
            garmentsCount: p1.garmentIds.size,
          })
        );
      };
      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'room:init') {
            selfNetId = msg.selfId;
            if (typeof msg.seed === 'number' && msg.seed !== seed) {
              callbacksRef.current.onSeedSyncedFromServer?.(msg.seed);
            }
            if (
              (msg.difficulty === 'hardcore' || msg.difficulty === 'relaxed') &&
              msg.difficulty !== difficulty
            ) {
              callbacksRef.current.onDifficultySyncedFromServer?.(msg.difficulty);
            }
            (msg.players as RemotePlayer[])?.forEach(upsertRemotePlayer);
            (msg.structures as BuiltStructure[])?.forEach((st) => {
              if (!builtStructures.has(st.id)) {
                builtStructures.set(st.id, st);
                syncStructureMesh(st);
              }
            });
            (msg.remodeledBuildings as string[])?.forEach((bid) => {
              const b = world.buildings.find((item) => item.id === bid);
              if (b) remodelAbandonedBuilding(b);
            });
            if (msg.trucksInstalled && typeof msg.trucksInstalled === 'object') {
              Object.entries(msg.trucksInstalled as Record<string, number>).forEach(([tid, count]) => {
                if (typeof count === 'number') applyTruckSync(tid, count);
              });
            }
            if (Array.isArray(msg.chatHistory)) {
              setChatMessages((prev) => [...prev.slice(0, 1), ...(msg.chatHistory as ChatMessage[])]);
            }
            showToast(`Sala ${msg.roomCode} conectada (Web ↔ Web / PS Vita)`);
          } else if (msg.type === 'player:joined' || msg.type === 'player:moved') {
            upsertRemotePlayer(msg.player as RemotePlayer);
          } else if (msg.type === 'player:left') {
            removeRemotePlayer(String(msg.playerId));
          } else if (msg.type === 'structure:built') {
            const st = msg.structure as BuiltStructure;
            if (!builtStructures.has(st.id)) {
              builtStructures.set(st.id, st);
              syncStructureMesh(st);
            }
          } else if (msg.type === 'structure:remodeled') {
            const st = msg.structure as BuiltStructure;
            builtStructures.set(st.id, st);
            syncStructureMesh(st);
          } else if (msg.type === 'structure:demolished') {
            const id = String(msg.id);
            builtStructures.delete(id);
            removeStructureMesh(id);
          } else if (msg.type === 'building:remodeled') {
            const b = world.buildings.find((item) => item.id === msg.buildingId);
            if (b) remodelAbandonedBuilding(b);
          } else if (msg.type === 'truck:updated') {
            applyTruckSync(String(msg.truckId), Number(msg.partsInstalled) || 0);
          } else if (msg.type === 'chat:message' && msg.message) {
            setChatMessages((prev) => [...prev.slice(-45), msg.message as ChatMessage]);
          }
        } catch {
          // Ignorar paquetes inválidos
        }
      };
      socket.onclose = () => {
        if (!isDisposedForNet && gameMode === 'online') {
          reconnectTimer = window.setTimeout(connectOnlineSocket, 2500);
        }
      };
    };

    if (gameMode === 'online') {
      connectOnlineSocket();
    }

    // Inspector 3D frente a cámara
    const inspectStage = new THREE.Group();
    inspectStage.visible = false;
    scene.add(inspectStage);
    const inspectFillLight = new THREE.PointLight(0xffdcb0, 3.6, 4);
    inspectStage.add(inspectFillLight);
    let activeInspectProp: THREE.Group | null = null;
    let lastInspectedId: string | null = null;

    // Huellas
    const MAX_FOOTPRINTS = 120;
    const fpGeo = new THREE.PlaneGeometry(0.32, 0.56);
    fpGeo.rotateX(-Math.PI / 2);
    const fpMat = new THREE.MeshStandardMaterial({
      map: tex.footprintAlpha,
      transparent: true,
      opacity: 0.78,
      roughness: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const footprints: THREE.Mesh[] = [];
    for (let i = 0; i < MAX_FOOTPRINTS; i++) {
      const fp = new THREE.Mesh(fpGeo, fpMat);
      fp.visible = false;
      scene.add(fp);
      footprints.push(fp);
    }
    let fpCursor = 0;
    let totalFootprints = 0;

    // Ventisca
    const SNOW_COUNT = 850;
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    const snowSpeeds = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 34;
      snowPositions[i * 3 + 1] = Math.random() * 14;
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
      snowSpeeds[i] = 1.6 + Math.random() * 2.2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      map: tex.snowParticle,
      color: 0xd0e2f7,
      size: 0.14,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const snowSystem = new THREE.Points(snowGeo, snowMat);
    scene.add(snowSystem);

    if (!isSoftwareGl) {
      renderer.compile(scene, camP1);
    }

    const p1 = {
      x: loadedSave ? loadedSave.p1.x : 0,
      y: loadedSave ? loadedSave.p1.y : sampleMountainHeightSeeded(world.profile, 0, 0) + 1.72,
      z: loadedSave ? loadedSave.p1.z : 0,
      yaw: loadedSave ? loadedSave.p1.yaw : 0,
      pitch: loadedSave ? loadedSave.p1.pitch : -0.05,
      targetYaw: loadedSave ? loadedSave.p1.yaw : 0,
      targetPitch: loadedSave ? loadedSave.p1.pitch : -0.05,
      stepAccum: 0,
      nextLeft: false,
      bobPhase: 0,
      coldBar: loadedSave ? loadedSave.p1.coldBar : 100,
      timber: loadedSave ? loadedSave.p1.timber : 10,
      scrap: loadedSave ? loadedSave.p1.scrap : 4,
      truckParts: loadedSave ? loadedSave.p1.truckParts : 0,
      garmentIds: new Set<string>(loadedSave ? loadedSave.p1.garmentIds : []),
      wasBelow25Cold: false,
    };

    const p2 = {
      x: loadedSave ? loadedSave.p2.x : 2.4,
      y: loadedSave ? loadedSave.p2.y : sampleMountainHeightSeeded(world.profile, 2.4, 1.6) + 1.72,
      z: loadedSave ? loadedSave.p2.z : 1.6,
      yaw: loadedSave ? loadedSave.p2.yaw : 0,
      pitch: loadedSave ? loadedSave.p2.pitch : -0.05,
      flashlightOn: true,
      coldBar: loadedSave ? loadedSave.p2.coldBar : 100,
      timber: loadedSave ? loadedSave.p2.timber : 8,
      scrap: loadedSave ? loadedSave.p2.scrap : 2,
      truckParts: loadedSave ? loadedSave.p2.truckParts : 0,
      garmentIds: new Set<string>(loadedSave ? loadedSave.p2.garmentIds : []),
      coldDrainPct: 100,
      inWarmRefuge: false,
      nearCampfire: false,
      indoors: false,
      zoneName: 'Zona de Caída',
      nearbyPrompt: null as string | null,
      wasBelow25Cold: false,
    };

    const talkedNpcIds = new Set<string>(loadedSave ? loadedSave.talkedNpcIds : []);
    const unlockAchievement = (id: AchievementId) => {
      if (!achievementsRef.current[id]) {
        callbacksRef.current.onUnlockAchievement(id);
        triggerAchievementBanner(id);
      }
    };

    let drivingTruck: (typeof world.trucks)[number] | null = null;
    let truckSpeed = 0;
    let hardcoreTimeLeft = loadedSave ? loadedSave.hardcoreTimeLeftSec : HARDCORE_LIMIT_SEC;
    let sunTransition = 0;

    const npcDialogueIndex = new Map<string, number>();
    const keys = new Set<string>();
    let dragging = false;
    let lastPtrX = 0;
    let lastPtrY = 0;

    const findNearestStructure = (px: number, pz: number, maxDist: number): BuiltStructure | null => {
      let best: BuiltStructure | null = null;
      let bestD2 = maxDist * maxDist;
      for (const st of builtStructures.values()) {
        const d2 = (px - st.x) * (px - st.x) + (pz - st.z) * (pz - st.z);
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = st;
        }
      }
      return best;
    };

    const findNearestAbandonedBuilding = (px: number, pz: number) => {
      for (const b of world.buildings) {
        if (!b.isInhabited && !b.remodeled) {
          if (Math.hypot(px - b.cx, pz - b.cz) <= 6.2) {
            return b;
          }
        }
      }
      return null;
    };

    const applyWorldCollision = (
      tx: number,
      tz: number,
      radius: number,
      ignoreTruckId?: string | null
    ) =>
      resolveEntityWorldCollision({
        x: tx,
        z: tz,
        radius,
        solidObstacles: world.solidObstacles,
        circleObstacles: world.circleObstacles,
        builtStructures: builtStructures.values(),
        trucks: world.trucks,
        ignoreTruckId,
      });

    const buildStructureFor = (who: typeof p1 | typeof p2, kind: 'campfire' | 'shelter', owner: string) => {
      if (pausedRef.current || outcomeRef.current || (who === p1 && drivingTruck)) return;
      const cost = kind === 'campfire' ? 2 : 4;
      if (who.timber < cost) {
        if (who === p1) showToast(`Necesitas ${cost} de madera (recoge cajas en los asentamientos)`);
        return;
      }
      const bx = who.x - Math.sin(who.yaw) * 2.8;
      const bz = who.z - Math.cos(who.yaw) * 2.8;
      // Impedir construir dentro de las paredes de un refugio existente
      for (const b of world.buildings) {
        if (bx >= b.minX - 1.5 && bx <= b.maxX + 1.5 && bz >= b.minZ - 1.5 && bz <= b.maxZ + 1.5) {
          if (who === p1) showToast('No puedes construir tan cerca o dentro de una cabaña');
          return;
        }
      }
      const by = sampleMountainHeightSeeded(world.profile, bx, bz);
      const st: BuiltStructure = {
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        level: 1,
        x: bx,
        y: by,
        z: bz,
        yaw: who.yaw,
        ownerId: selfNetId || owner,
      };
      who.timber -= cost;
      builtStructures.set(st.id, st);
      syncStructureMesh(st);
      // Asegurar separación inmediata si algún jugador quedó tocando la pared recién construida
      const r1 = applyWorldCollision(p1.x, p1.z, 0.42);
      p1.x = r1.x;
      p1.z = r1.z;
      if (gameMode === 'splitscreen') {
        const r2 = applyWorldCollision(p2.x, p2.z, 0.42);
        p2.x = r2.x;
        p2.z = r2.z;
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'structure:build', ...st }));
      }
      if (kind === 'campfire') {
        unlockAchievement('first_fire');
        showToast('Hoguera encendida (-50% frío en 7 m)');
      } else {
        unlockAchievement('shelter_builder');
        showToast('Refugio básico construido');
      }
    };

    const buildStructure = (kind: 'campfire' | 'shelter') => buildStructureFor(p1, kind, 'local-p1');

    const remodelNearest = () => {
      if (pausedRef.current || outcomeRef.current || drivingTruck) return;

      // 1. Remodelar refugio/cabaña abandonada del mapa (cuesta 2 de madera vs 4 construir de cero)
      const abandoned = findNearestAbandonedBuilding(p1.x, p1.z);
      if (abandoned) {
        if (p1.timber < 2) {
          showToast('Necesitas 2 de madera para remodelar este refugio abandonado');
          return;
        }
        p1.timber -= 2;
        remodelAbandonedBuilding(abandoned);
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'building:remodel', buildingId: abandoned.id }));
        }
        unlockAchievement('remodel_cabin');
        showToast(`${abandoned.name} remodelado (2 mad.) · Estufa y calor activos`);
        return;
      }

      // 2. Remodelar refugio construido por jugadores
      const st = findNearestStructure(p1.x, p1.z, 4.5);
      if (!st || st.kind !== 'shelter') {
        showToast('Acércate a un refugio abandonado o propio para remodelarlo');
        return;
      }
      if (st.level >= 3) {
        showToast('El refugio ya está al nivel máximo (Térmico con estufa)');
        return;
      }
      if (p1.timber < 2) {
        showToast('Necesitas 2 de madera para remodelar');
        return;
      }
      p1.timber -= 2;
      st.level = (st.level + 1) as 1 | 2 | 3;
      syncStructureMesh(st);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'structure:remodel', id: st.id }));
      }
      if (st.level >= 3) unlockAchievement('remodel_cabin');
      showToast(
        st.level === 2
          ? 'Refugio remodelado a Nivel 2 (Pared frontal)'
          : 'Refugio remodelado a Nivel 3 (Estufa térmica interior)'
      );
    };

    const demolishNearest = () => {
      if (pausedRef.current || outcomeRef.current || drivingTruck) return;
      const st = findNearestStructure(p1.x, p1.z, 4.5);
      if (!st) {
        showToast('No hay ninguna hoguera ni refugio propio cerca para demoler');
        return;
      }
      builtStructures.delete(st.id);
      removeStructureMesh(st.id);
      p1.timber += st.kind === 'campfire' ? 1 : 2;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'structure:demolish', id: st.id }));
      }
      showToast('Estructura demolida (+Madera recuperada)');
    };

    const sendChat = (text: string) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'chat:send', text }));
      } else {
        setChatMessages((prev) => [
          ...prev.slice(-45),
          {
            id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            senderId: 'local-p1',
            senderName: playerName || 'Explorador',
            platform: 'web',
            text,
            timestamp: Date.now(),
          },
        ]);
      }
    };

    const handleInteractP2 = () => {
      if (pausedRef.current || outcomeRef.current || gameMode !== 'splitscreen') return;
      if (difficulty === 'hardcore' && world.helicopter) {
        if (Math.hypot(p2.x - world.helicopter.pos.x, p2.z - world.helicopter.pos.z) <= 5.2) {
          audioEngine.playClueChime();
          unlockAchievement('hardcore_escape');
          setGameOutcome('escaped_hardcore');
          return;
        }
      }
      if (difficulty === 'relaxed') {
        for (const tr of world.trucks) {
          if (Math.hypot(p2.x - tr.state.x, p2.z - tr.state.z) <= 4.2 && tr.state.partsInstalled < REQUIRED_TRUCK_PARTS) {
            if (p2.truckParts > 0) {
              const needed = Math.min(REQUIRED_TRUCK_PARTS - tr.state.partsInstalled, p2.truckParts);
              tr.state.partsInstalled += needed;
              p2.truckParts -= needed;
              if (tr.state.partsInstalled >= REQUIRED_TRUCK_PARTS) {
                tr.headlight.intensity = 28;
                tr.headlightBulbMat.emissiveIntensity = 3.2;
                unlockAchievement('mechanic_master');
              }
              showToast(`J2 instaló piezas en ${tr.state.label} (${tr.state.partsInstalled}/${REQUIRED_TRUCK_PARTS})`);
              return;
            }
          }
        }
        for (const tp of truckPartsState) {
          if (!tp.collected && Math.hypot(p2.x - tp.worldPos[0], p2.z - tp.worldPos[2]) <= 3.1) {
            tp.collected = true;
            p2.truckParts += 1;
            const node = truckPartNodes.get(tp.id);
            if (node) node.visible = false;
            showToast(`J2 recogió pieza: ${tp.name}`);
            return;
          }
        }
      }
      for (const g of garmentsRef.current) {
        if (!g.collected && Math.hypot(p2.x - g.worldPos[0], p2.z - g.worldPos[2]) <= 3.0) {
          p2.garmentIds.add(g.id);
          callbacksRef.current.onCollectGarment(g.id);
          audioEngine.playClueChime();
          showToast(`J2 equipó prenda: ${g.name}`);
          return;
        }
      }
      for (const c of cratesState) {
        if (!c.collected && Math.hypot(p2.x - c.worldPos[0], p2.z - c.worldPos[2]) <= 3.0) {
          c.collected = true;
          const mesh = crateNodes.get(c.id);
          if (mesh) mesh.visible = false;
          p2.timber += c.timber;
          p2.scrap += c.scrap;
          showToast(`J2 recogió +${c.timber} Madera`);
          return;
        }
      }
    };

    const handleInteract = () => {
      if (pausedRef.current || outcomeRef.current) return;
      if (inspectingIdRef.current) {
        setInspectingClueId(null);
        return;
      }
      if (activeDialogueRef.current) {
        setActiveDialogue(null);
        return;
      }

      if (drivingTruck) {
        const exitSpot = applyWorldCollision(
          drivingTruck.state.x + Math.cos(drivingTruck.state.yaw) * 2.3,
          drivingTruck.state.z - Math.sin(drivingTruck.state.yaw) * 2.3,
          0.42
        );
        p1.x = exitSpot.x;
        p1.z = exitSpot.z;
        p1.y = sampleMountainHeightSeeded(world.profile, p1.x, p1.z) + 1.72;
        drivingTruck = null;
        truckSpeed = 0;
        showToast('Has bajado de la camioneta');
        return;
      }

      // 0. Helicóptero en Modo HARDCORE
      if (difficulty === 'hardcore' && world.helicopter) {
        const dHeli = Math.hypot(p1.x - world.helicopter.pos.x, p1.z - world.helicopter.pos.z);
        if (dHeli <= 5.2) {
          audioEngine.playClueChime();
          unlockAchievement('hardcore_escape');
          setGameOutcome('escaped_hardcore');
          return;
        }
      }

      // 0b. Reparar / Subir a una de las 5 Camionetas Oxidadas en Modo RELAXED (5 piezas)
      if (difficulty === 'relaxed') {
        for (const tr of world.trucks) {
          const dTruck = Math.hypot(p1.x - tr.state.x, p1.z - tr.state.z);
          if (dTruck <= 4.2) {
            if (tr.state.partsInstalled < REQUIRED_TRUCK_PARTS) {
              if (p1.truckParts > 0) {
                const needed = Math.min(REQUIRED_TRUCK_PARTS - tr.state.partsInstalled, p1.truckParts);
                tr.state.partsInstalled += needed;
                p1.truckParts -= needed;
                if (ws && ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      type: 'truck:install',
                      truckId: tr.state.id,
                      partsInstalled: tr.state.partsInstalled,
                    })
                  );
                }
                if (tr.state.partsInstalled >= REQUIRED_TRUCK_PARTS) {
                  tr.headlight.intensity = 28;
                  tr.headlightBulbMat.emissiveIntensity = 3.2;
                  audioEngine.playClueChime();
                  unlockAchievement('mechanic_master');
                  showToast(`${tr.state.label} reparada (5/5). Pulsa [E] para conducir al desfiladero.`);
                } else {
                  showToast(`${tr.state.label}: ${tr.state.partsInstalled}/${REQUIRED_TRUCK_PARTS} piezas instaladas`);
                }
              } else {
                showToast(
                  `${tr.state.label} (${tr.state.partsInstalled}/${REQUIRED_TRUCK_PARTS} piezas). Busca piezas mecánicas por las cabañas.`
                );
              }
              return;
            } else {
              drivingTruck = tr;
              truckSpeed = 0;
              p1.yaw = tr.state.yaw;
              p1.targetYaw = tr.state.yaw;
              showToast('Conduciendo: W/S acelerar · A/D girar · Esquiva obstáculos en el desfiladero');
              return;
            }
          }
        }

        for (const tp of truckPartsState) {
          if (tp.collected) continue;
          const dx = p1.x - tp.worldPos[0];
          const dz = p1.z - tp.worldPos[2];
          if (dx * dx + dz * dz <= 9.0) {
            tp.collected = true;
            p1.truckParts += 1;
            const node = truckPartNodes.get(tp.id);
            if (node) node.visible = false;
            audioEngine.playClueChime();
            showToast(`Pieza recogida: ${tp.name} (Total: ${p1.truckParts})`);
            return;
          }
        }
      }

      // 1. Pistas
      for (const c of cluesRef.current) {
        if (c.collected) continue;
        const dx = p1.x - c.worldPos[0];
        const dz = p1.z - c.worldPos[2];
        if (dx * dx + dz * dz <= 9.5) {
          callbacksRef.current.onCollectClue(c.id);
          audioEngine.playClueChime();
          inspectRotRef.current = { yaw: 0.25, pitch: 0.15 };
          setInspectingClueId(c.id);
          return;
        }
      }

      // 2. Prendas de abrigo
      for (const g of garmentsRef.current) {
        if (g.collected) continue;
        const dx = p1.x - g.worldPos[0];
        const dz = p1.z - g.worldPos[2];
        if (dx * dx + dz * dz <= 9.0) {
          p1.garmentIds.add(g.id);
          callbacksRef.current.onCollectGarment(g.id);
          audioEngine.playClueChime();
          if (p1.garmentIds.size >= 4) unlockAchievement('warm_wardrobe');
          showToast(`Prenda equipada: ${g.name} (-${g.coldReductionPct}% frío)`);
          return;
        }
      }

      // 3. Cajas de madera/chatarra
      for (const c of cratesState) {
        if (c.collected) continue;
        const dx = p1.x - c.worldPos[0];
        const dz = p1.z - c.worldPos[2];
        if (dx * dx + dz * dz <= 9.0) {
          c.collected = true;
          const mesh = crateNodes.get(c.id);
          if (mesh) mesh.visible = false;
          p1.timber += c.timber;
          p1.scrap += c.scrap;
          showToast(`+${c.timber} Madera · +${c.scrap} Chatarra`);
          return;
        }
      }

      // 4. NPCs
      for (const npc of world.npcs) {
        const dx = p1.x - npc.worldPos[0];
        const dz = p1.z - npc.worldPos[2];
        if (dx * dx + dz * dz <= 10.2) {
          talkedNpcIds.add(npc.id);
          if (talkedNpcIds.size >= 2) unlockAchievement('social_survivor');
          const curIdx = npcDialogueIndex.get(npc.id) || 0;
          const line = npc.dialogueLines[curIdx % npc.dialogueLines.length];
          npcDialogueIndex.set(npc.id, (curIdx + 1) % npc.dialogueLines.length);
          setActiveDialogue({ npcName: npc.name, role: npc.role, line });
          return;
        }
      }
    };

    const captureSaveSnapshot = (): Omit<SaveGameData, 'slotId' | 'ux0Path' | 'savedAt'> => {
      const trucksInstalled: Record<string, number> = {};
      world.trucks.forEach((tr) => {
        trucksInstalled[tr.state.id] = tr.state.partsInstalled;
      });
      return {
        seed,
        difficulty,
        gameMode,
        playerName: playerName || 'Explorador',
        hardcoreTimeLeftSec: hardcoreTimeLeft,
        p1: {
          x: p1.x,
          y: p1.y,
          z: p1.z,
          yaw: p1.yaw,
          pitch: p1.pitch,
          coldBar: p1.coldBar,
          timber: p1.timber,
          scrap: p1.scrap,
          truckParts: p1.truckParts,
          garmentIds: Array.from(p1.garmentIds),
        },
        p2: {
          x: p2.x,
          y: p2.y,
          z: p2.z,
          yaw: p2.yaw,
          pitch: p2.pitch,
          coldBar: p2.coldBar,
          timber: p2.timber,
          scrap: p2.scrap,
          truckParts: p2.truckParts,
          garmentIds: Array.from(p2.garmentIds),
        },
        collectedClueIds: cluesRef.current.filter((c) => c.collected).map((c) => c.id),
        revealedClueIds: cluesRef.current.filter((c) => c.secretRevealed).map((c) => c.id),
        collectedCrateIds: cratesState.filter((c) => c.collected).map((c) => c.id),
        collectedTruckPartIds: truckPartsState.filter((t) => t.collected).map((t) => t.id),
        trucksInstalled,
        remodeledBuildingIds: world.buildings.filter((b) => b.remodeled).map((b) => b.id),
        builtStructures: Array.from(builtStructures.values()),
        talkedNpcIds: Array.from(talkedNpcIds),
        achievements: { ...achievementsRef.current },
      };
    };

    actionBridgeRef.current = {
      triggerInteract: handleInteract,
      buildStructure,
      remodelNearest,
      demolishNearest,
      sendChat,
      captureSaveSnapshot,
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement === chatInputRef.current) {
        if (e.code === 'Escape') {
          chatInputRef.current?.blur();
        }
        return;
      }

      const code = e.code;
      keys.add(code);

      if (code === 'Escape') {
        if (inspectingIdRef.current) setInspectingClueId(null);
        else if (mapOpenRef.current) setMapOpen(false);
        else if (activeDialogueRef.current) setActiveDialogue(null);
        else setIsPaused((prev) => !prev);
        return;
      }

      if (pausedRef.current || outcomeRef.current) return;

      if (code === 'KeyT') {
        e.preventDefault();
        setChatOpen(true);
        window.setTimeout(() => chatInputRef.current?.focus(), 20);
      } else if (code === 'KeyF') {
        audioEngine.playFlashlightClick();
        setSettings((prev) => ({ ...prev, flashlightOn: !prev.flashlightOn }));
      } else if (code === 'KeyE') {
        handleInteract();
      } else if (code === 'Digit1') {
        buildStructure('campfire');
      } else if (code === 'Digit2') {
        buildStructure('shelter');
      } else if (code === 'KeyR') {
        remodelNearest();
      } else if (code === 'KeyX') {
        demolishNearest();
      } else if (code === 'KeyM') {
        setMapOpen((prev) => !prev);
      } else if (code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (gameMode === 'splitscreen') {
        if (code === 'KeyK') {
          p2.flashlightOn = !p2.flashlightOn;
        } else if (code === 'Enter' || code === 'Numpad0') {
          handleInteractP2();
        } else if (code === 'Digit9') {
          buildStructureFor(p2, 'campfire', 'local-p2');
        } else if (code === 'Digit0') {
          buildStructureFor(p2, 'shelter', 'local-p2');
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

    const dom = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging || pausedRef.current || outcomeRef.current) return;
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;

      if (inspectingIdRef.current) {
        inspectRotRef.current.yaw += dx * 0.014;
        inspectRotRef.current.pitch = THREE.MathUtils.clamp(
          inspectRotRef.current.pitch + dy * 0.012,
          -1.2,
          1.2
        );
        const normYaw = Math.abs(
          ((inspectRotRef.current.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
        );
        if (normYaw > 2.25 && normYaw < 4.05) {
          callbacksRef.current.onRevealClueSecret(inspectingIdRef.current);
          const allCollected = cluesRef.current.every((c) => c.collected);
          if (allCollected) unlockAchievement('clue_hunter');
        }
      } else if (!mapOpenRef.current) {
        p1.targetYaw -= dx * 0.0045;
        p1.targetPitch = THREE.MathUtils.clamp(p1.targetPitch - dy * 0.004, -1.15, 1.15);
      }
    };
    const onPointerUp = () => {
      dragging = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 544;
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let telemetryTimer = 0;
    let netSyncTimer = 0;
    let passWarnCooldown = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const curSettings = settingsRef.current;
      const pausedNow = pausedRef.current;
      const curOutcome = outcomeRef.current;

      // Transición soleada de día cuando termina el escape (FIN)
      if (curOutcome === 'escaped_relaxed' || curOutcome === 'escaped_hardcore') {
        sunTransition = Math.min(1, sunTransition + dt * 0.65);
        fogColor.copy(_nightColor).lerp(_sunnyColor, sunTransition);
        sceneFog.color.copy(fogColor);
        sceneFog.density = THREE.MathUtils.lerp(FIXED_FOG_DENSITY, 0.0045, sunTransition);
        hemiLight.color.copy(_nightHemiSky).lerp(_sunnyHemiSky, sunTransition);
        hemiLight.groundColor.copy(_nightHemiGround).lerp(_sunnyHemiGround, sunTransition);
        hemiLight.intensity = THREE.MathUtils.lerp(0.06, 1.35, sunTransition);
        sunLight.color.copy(_nightRim).lerp(_sunnyRim, sunTransition);
        sunLight.intensity = THREE.MathUtils.lerp(0.03, 2.75, sunTransition);
        scene.environmentIntensity = THREE.MathUtils.lerp(0.015, 0.85, sunTransition);
        snowMat.opacity = THREE.MathUtils.lerp(0.62, 0.04, sunTransition);
      }

      if (!pausedNow && !curOutcome) {
        elapsed += dt;
        passWarnCooldown = Math.max(0, passWarnCooldown - dt);

        if (difficulty === 'hardcore') {
          hardcoreTimeLeft = Math.max(0, hardcoreTimeLeft - dt);
          if (hardcoreTimeLeft <= 0) {
            setGameOutcome('timeout');
          }
        }

        if (world.helicopter) {
          world.helicopter.mainRotor.rotation.y += dt * 7.5;
          world.helicopter.tailRotor.rotation.x += dt * 18.0;
          world.helicopter.strobeLight.intensity = Math.sin(elapsed * 8.0) > 0.25 ? 11 : 1.5;
        }

        p1.targetYaw -= virtualInputRef.current.lookX * 1.9 * dt;
        p1.targetPitch = THREE.MathUtils.clamp(
          p1.targetPitch - virtualInputRef.current.lookY * 1.4 * dt,
          -1.15,
          1.15
        );
        if (keys.has('KeyQ')) p1.targetYaw += 1.8 * dt;
        if (keys.has('KeyC')) p1.targetYaw -= 1.8 * dt;

        p1.yaw = THREE.MathUtils.damp(p1.yaw, p1.targetYaw, 14, dt);
        p1.pitch = THREE.MathUtils.damp(p1.pitch, p1.targetPitch, 14, dt);

        const surfaceInfo = queryGroundSurface(world.profile, p1.x, p1.z, world.buildings);

        let nearCampfire = false;
        let insideBuiltShelter = false;
        let builtShelterLevel = 0;
        for (const st of builtStructures.values()) {
          const d2 = (p1.x - st.x) * (p1.x - st.x) + (p1.z - st.z) * (p1.z - st.z);
          if (st.kind === 'campfire' && d2 <= 49) nearCampfire = true;
          if (st.kind === 'shelter' && d2 <= 10) {
            insideBuiltShelter = true;
            builtShelterLevel = Math.max(builtShelterLevel, st.level);
          }
        }

        let garmentMult = 1.0;
        for (const g of garmentsRef.current) {
          if (p1.garmentIds.has(g.id)) garmentMult *= 1 - g.coldReductionPct / 100;
        }
        if (insideBuiltShelter) garmentMult *= builtShelterLevel >= 2 ? 0.45 : 0.65;
        if (nearCampfire) garmentMult *= 0.5;
        if (drivingTruck) garmentMult *= 0.35;

        if (surfaceInfo.inWarmRefuge || (insideBuiltShelter && builtShelterLevel >= 3)) {
          p1.coldBar = Math.min(100, p1.coldBar + dt * 7.5);
        } else if (nearCampfire && insideBuiltShelter) {
          p1.coldBar = Math.min(100, p1.coldBar + dt * 3.8);
        } else {
          p1.coldBar = Math.max(0, p1.coldBar - 1.35 * garmentMult * dt);
          if (p1.coldBar <= 0) {
            setGameOutcome('frozen');
          }
        }
        if (p1.coldBar < 25) p1.wasBelow25Cold = true;
        if (p1.wasBelow25Cold && p1.coldBar >= 80) unlockAchievement('cold_recovery');
        if (p1.garmentIds.size >= 4) unlockAchievement('warm_wardrobe');

        if (elapsed % 1 < dt) {
          setSettings((prev) => {
            const nextFrost =
              surfaceInfo.inWarmRefuge || nearCampfire || drivingTruck
                ? Math.max(0, prev.frostLevel - 0.06)
                : Math.min(0.72, prev.frostLevel + 0.015);
            if (Math.abs(nextFrost - prev.frostLevel) < 0.001) return prev;
            return { ...prev, frostLevel: nextFrost };
          });
        }

        // Conducción de camioneta reparada o movimiento a pie
        if (!inspectingIdRef.current && !mapOpenRef.current) {
          if (drivingTruck) {
            let throttle = 0;
            if (keys.has('KeyW') || (gameMode !== 'splitscreen' && keys.has('ArrowUp'))) throttle += 1;
            if (keys.has('KeyS') || (gameMode !== 'splitscreen' && keys.has('ArrowDown'))) throttle -= 1;
            let steer = 0;
            if (keys.has('KeyA') || (gameMode !== 'splitscreen' && keys.has('ArrowLeft'))) steer += 1;
            if (keys.has('KeyD') || (gameMode !== 'splitscreen' && keys.has('ArrowRight'))) steer -= 1;

            if (throttle !== 0) {
              truckSpeed = THREE.MathUtils.clamp(truckSpeed + throttle * 14 * dt, -7, 17);
            } else {
              truckSpeed = THREE.MathUtils.damp(truckSpeed, 0, 4.5, dt);
            }

            if (Math.abs(truckSpeed) > 0.3) {
              const turnDir = truckSpeed >= 0 ? 1 : -1;
              drivingTruck.state.yaw += steer * turnDir * 1.65 * dt;
              p1.targetYaw = drivingTruck.state.yaw;
              p1.yaw = drivingTruck.state.yaw;
            }

            const tx = THREE.MathUtils.clamp(
              drivingTruck.state.x - Math.sin(drivingTruck.state.yaw) * truckSpeed * dt,
              -182,
              182
            );
            const tz = THREE.MathUtils.clamp(
              drivingTruck.state.z - Math.cos(drivingTruck.state.yaw) * truckSpeed * dt,
              -182,
              182
            );

            const trCol = applyWorldCollision(tx, tz, 1.15, drivingTruck.state.id);
            drivingTruck.state.x = trCol.x;
            drivingTruck.state.z = trCol.z;
            if (trCol.collided) {
              truckSpeed = -truckSpeed * 0.35;
            }

            // Colisión con obstáculos del desfiladero (esquivar troncos y rocas)
            for (const obs of world.passObstacles) {
              const dObs = Math.hypot(drivingTruck.state.x - obs.x, drivingTruck.state.z - obs.z);
              if (dObs < obs.radius + 1.15) {
                const pushX = (drivingTruck.state.x - obs.x) / Math.max(0.01, dObs);
                const pushZ = (drivingTruck.state.z - obs.z) / Math.max(0.01, dObs);
                drivingTruck.state.x = obs.x + pushX * (obs.radius + 1.25);
                drivingTruck.state.z = obs.z + pushZ * (obs.radius + 1.25);
                truckSpeed *= -0.35;
                if (passWarnCooldown <= 0) {
                  passWarnCooldown = 1.4;
                  showToast('¡Golpe con obstáculo! Esquiva rocas y troncos por el desfiladero');
                }
              }
            }

            const ty = sampleMountainHeightSeeded(world.profile, drivingTruck.state.x, drivingTruck.state.z);
            drivingTruck.state.y = ty;
            drivingTruck.group.position.set(drivingTruck.state.x, ty, drivingTruck.state.z);
            drivingTruck.group.rotation.y = drivingTruck.state.yaw;

            p1.x = drivingTruck.state.x;
            p1.z = drivingTruck.state.z;
            p1.y = ty + 2.05;

            if (difficulty === 'relaxed') {
              const dirX = Math.cos(world.profile.passAngle);
              const dirZ = Math.sin(world.profile.passAngle);
              const proj = drivingTruck.state.x * dirX + drivingTruck.state.z * dirZ;
              const perp = Math.abs(-drivingTruck.state.x * dirZ + drivingTruck.state.z * dirX);
              if (proj >= 171 && perp <= 12) {
                audioEngine.playClueChime();
                unlockAchievement('sunny_dawn');
                setGameOutcome('escaped_relaxed');
              }
            }
          } else {
            let moveFwd = virtualInputRef.current.moveY;
            let moveRight = virtualInputRef.current.moveX;
            if (keys.has('KeyW') || (gameMode !== 'splitscreen' && keys.has('ArrowUp'))) moveFwd += 1;
            if (keys.has('KeyS') || (gameMode !== 'splitscreen' && keys.has('ArrowDown'))) moveFwd -= 1;
            if (keys.has('KeyD') || (gameMode !== 'splitscreen' && keys.has('ArrowRight'))) moveRight += 1;
            if (keys.has('KeyA') || (gameMode !== 'splitscreen' && keys.has('ArrowLeft'))) moveRight -= 1;

            const mag = Math.hypot(moveFwd, moveRight);
            if (mag > 1) {
              moveFwd /= mag;
              moveRight /= mag;
            }

            const coldSlow = p1.coldBar < 20 ? 0.72 : 1.0;
            const surfaceSpeed =
              (surfaceInfo.surface === 'wood' ? 3.8 : surfaceInfo.surface === 'road' ? 3.4 : 2.75) *
              coldSlow;
            const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1.55 : 1.0;
            const speed = surfaceSpeed * sprint;

            const fwdX = -Math.sin(p1.yaw);
            const fwdZ = -Math.cos(p1.yaw);
            const rgtX = Math.cos(p1.yaw);
            const rgtZ = -Math.sin(p1.yaw);

            const dx = (fwdX * moveFwd + rgtX * moveRight) * speed * dt;
            const dz = (fwdZ * moveFwd + rgtZ * moveRight) * speed * dt;

            // Sub-stepping de colisión para impedir traspasar paredes de refugios en cualquier modo
            const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.14));
            for (let s = 0; s < steps; s++) {
              let candX = THREE.MathUtils.clamp(p1.x + dx / steps, -172, 172);
              let candZ = THREE.MathUtils.clamp(p1.z + dz / steps, -172, 172);

              if (difficulty === 'relaxed') {
                const dirX = Math.cos(world.profile.passAngle);
                const dirZ = Math.sin(world.profile.passAngle);
                const proj = candX * dirX + candZ * dirZ;
                const perp = Math.abs(-candX * dirZ + candZ * dirX);
                if (proj > 108 && perp < 14) {
                  candX = p1.x;
                  candZ = p1.z;
                  if (passWarnCooldown <= 0) {
                    passWarnCooldown = 2.0;
                    showToast('Paso cerrado por nieve profunda: solo puedes cruzar en camioneta reparada');
                  }
                }
              }

              const res = applyWorldCollision(candX, candZ, 0.42);
              p1.x = res.x;
              p1.z = res.z;
            }

            // Separación física entre Jugador 1 y jugadores remotos (Online)
            if (gameMode === 'online') {
              for (const rp of remotePlayers.values()) {
                const dxR = p1.x - rp.x;
                const dzR = p1.z - rp.z;
                const dR = Math.hypot(dxR, dzR);
                if (dR < 0.8 && dR > 0.001) {
                  p1.x = rp.x + (dxR / dR) * 0.8;
                  p1.z = rp.z + (dzR / dR) * 0.8;
                }
              }
            }

            const postSurf = queryGroundSurface(world.profile, p1.x, p1.z, world.buildings);
            p1.y = THREE.MathUtils.damp(p1.y, postSurf.y + 1.72, 12, dt);

            const movedDist = Math.hypot(dx, dz);
            if (movedDist > 0.002) {
              p1.bobPhase += movedDist * 2.2;
              p1.stepAccum += movedDist;
              if (p1.stepAccum >= 0.88) {
                p1.stepAccum = 0;
                audioEngine.playFootstep(postSurf.surface);
                if (!postSurf.indoors) {
                  const sideOffset = p1.nextLeft ? -0.18 : 0.18;
                  const fx = p1.x + rgtX * sideOffset;
                  const fz = p1.z + rgtZ * sideOffset;
                  const fy = sampleMountainHeightSeeded(world.profile, fx, fz) + 0.03;
                  const fp = footprints[fpCursor];
                  fp.position.set(fx, fy, fz);
                  fp.rotation.set(0, p1.yaw, 0);
                  fp.visible = true;
                  fpCursor = (fpCursor + 1) % MAX_FOOTPRINTS;
                  totalFootprints = Math.min(MAX_FOOTPRINTS, totalFootprints + 1);
                }
                p1.nextLeft = !p1.nextLeft;
              }
            }
          }
        }

        // Actualizar avatar visible de Jugador 1 (para J2 en Split-Screen y Online)
        p1Avatar.group.position.set(p1.x, p1.y - 1.72, p1.z);
        p1Avatar.group.rotation.y = p1.yaw;
        p1Avatar.beamMesh.visible = curSettings.flashlightOn && !drivingTruck;
        p1Avatar.spotLight.intensity = curSettings.flashlightOn ? 4.5 : 0;

        // Jugador 2 en Split-Screen Offline (Flechas + J/L/I/U + barra térmica e inventario propios)
        if (gameMode === 'splitscreen') {
          if (keys.has('KeyJ')) p2.yaw += 1.9 * dt;
          if (keys.has('KeyL')) p2.yaw -= 1.9 * dt;
          if (keys.has('KeyI')) p2.pitch = Math.min(1.0, p2.pitch + 1.2 * dt);
          if (keys.has('KeyU')) p2.pitch = Math.max(-1.0, p2.pitch - 1.2 * dt);

          let f2 = 0;
          if (keys.has('ArrowUp')) f2 += 1;
          if (keys.has('ArrowDown')) f2 -= 1;
          let r2 = 0;
          if (keys.has('ArrowRight')) r2 += 1;
          if (keys.has('ArrowLeft')) r2 -= 1;

          const s2Before = queryGroundSurface(world.profile, p2.x, p2.z, world.buildings);
          const coldSlow2 = p2.coldBar < 20 ? 0.72 : 1.0;
          const spd2 = (s2Before.surface === 'wood' ? 3.8 : s2Before.surface === 'road' ? 3.4 : 3.0) * coldSlow2;
          const dx2 = (-Math.sin(p2.yaw) * f2 + Math.cos(p2.yaw) * r2) * spd2 * dt;
          const dz2 = (-Math.cos(p2.yaw) * f2 - Math.sin(p2.yaw) * r2) * spd2 * dt;

          const steps2 = Math.max(1, Math.ceil(Math.hypot(dx2, dz2) / 0.14));
          for (let s = 0; s < steps2; s++) {
            let cx2 = THREE.MathUtils.clamp(p2.x + dx2 / steps2, -172, 172);
            let cz2 = THREE.MathUtils.clamp(p2.z + dz2 / steps2, -172, 172);
            if (difficulty === 'relaxed') {
              const dirX = Math.cos(world.profile.passAngle);
              const dirZ = Math.sin(world.profile.passAngle);
              if (cx2 * dirX + cz2 * dirZ > 108 && Math.abs(-cx2 * dirZ + cz2 * dirX) < 14) {
                cx2 = p2.x;
                cz2 = p2.z;
              }
            }
            const res2 = applyWorldCollision(cx2, cz2, 0.42);
            p2.x = res2.x;
            p2.z = res2.z;
          }

          // Separación entre J1 y J2 para no solaparse
          const d12 = Math.hypot(p1.x - p2.x, p1.z - p2.z);
          if (d12 < 0.82 && d12 > 0.001 && !drivingTruck) {
            const nx = (p2.x - p1.x) / d12;
            const nz = (p2.z - p1.z) / d12;
            p2.x = p1.x + nx * 0.82;
            p2.z = p1.z + nz * 0.82;
          }

          const s2 = queryGroundSurface(world.profile, p2.x, p2.z, world.buildings);
          p2.y = THREE.MathUtils.damp(p2.y, s2.y + 1.72, 12, dt);
          p2.indoors = s2.indoors;
          p2.inWarmRefuge = s2.inWarmRefuge;
          p2.zoneName = s2.zoneName;

          // Barra de frío independiente de J2
          let p2NearFire = false;
          let p2InBuilt = false;
          let p2BuiltLvl = 0;
          for (const st of builtStructures.values()) {
            const d2 = (p2.x - st.x) * (p2.x - st.x) + (p2.z - st.z) * (p2.z - st.z);
            if (st.kind === 'campfire' && d2 <= 49) p2NearFire = true;
            if (st.kind === 'shelter' && d2 <= 10) {
              p2InBuilt = true;
              p2BuiltLvl = Math.max(p2BuiltLvl, st.level);
            }
          }
          p2.nearCampfire = p2NearFire;

          let p2Mult = 1.0;
          for (const g of garmentsRef.current) {
            if (p2.garmentIds.has(g.id)) p2Mult *= 1 - g.coldReductionPct / 100;
          }
          if (p2InBuilt) p2Mult *= p2BuiltLvl >= 2 ? 0.45 : 0.65;
          if (p2NearFire) p2Mult *= 0.5;
          p2.coldDrainPct = Math.round(p2Mult * 100);

          if (s2.inWarmRefuge || (p2InBuilt && p2BuiltLvl >= 3)) {
            p2.coldBar = Math.min(100, p2.coldBar + dt * 7.5);
          } else if (p2NearFire && p2InBuilt) {
            p2.coldBar = Math.min(100, p2.coldBar + dt * 3.8);
          } else {
            p2.coldBar = Math.max(0, p2.coldBar - 1.35 * p2Mult * dt);
            if (p2.coldBar <= 0) {
              setGameOutcome('frozen');
            }
          }

          // Prompt contextual de J2
          let p2Prompt: string | null = null;
          if (
            difficulty === 'hardcore' &&
            world.helicopter &&
            Math.hypot(p2.x - world.helicopter.pos.x, p2.z - world.helicopter.pos.z) <= 5.2
          ) {
            p2Prompt = 'Subir al helicóptero [Enter]';
          } else {
            for (const g of garmentsRef.current) {
              if (!g.collected && Math.hypot(p2.x - g.worldPos[0], p2.z - g.worldPos[2]) <= 3.0) {
                p2Prompt = `Prenda [Enter]: ${g.name}`;
                break;
              }
            }
            if (!p2Prompt) {
              for (const c of cratesState) {
                if (!c.collected && Math.hypot(p2.x - c.worldPos[0], p2.z - c.worldPos[2]) <= 3.0) {
                  p2Prompt = `Madera +${c.timber} [Enter]`;
                  break;
                }
              }
            }
          }
          p2.nearbyPrompt = p2Prompt;

          p2Avatar.group.position.set(p2.x, p2.y - 1.72, p2.z);
          p2Avatar.group.rotation.y = p2.yaw;
          p2Avatar.beamMesh.visible = p2.flashlightOn;
          p2Avatar.spotLight.intensity = p2.flashlightOn ? 4.5 : 0;

          camP2.position.set(p2.x, p2.y, p2.z);
          _quatA.setFromEuler(new THREE.Euler(p2.pitch, p2.yaw, 0, 'YXZ'));
          camP2.quaternion.copy(_quatA);

          _vec3A.set(0.22, -0.16, -0.1).applyQuaternion(camP2.quaternion);
          flash2.position.copy(camP2.position).add(_vec3A);
          _vec3B.set(0, 0, -1).applyQuaternion(camP2.quaternion);
          flash2.target.position.copy(flash2.position).addScaledVector(_vec3B, 14);
          flash2.target.updateMatrixWorld();
          flash2.intensity = p2.flashlightOn ? 30 : 0;
        } else {
          flash2.intensity = 0;
        }

        const headBob = drivingTruck ? 0 : Math.sin(p1.bobPhase) * 0.035;
        camP1.position.set(p1.x, p1.y + headBob, p1.z);
        _quatA.setFromEuler(new THREE.Euler(p1.pitch, p1.yaw, 0, 'YXZ'));
        camP1.quaternion.copy(_quatA);

        const tremor = p1.coldBar < 25 ? 0.025 : 0.0;
        const gyroX = curSettings.gyroSway ? Math.sin(elapsed * 1.5) * (0.016 + tremor) : 0;
        const gyroY = curSettings.gyroSway ? Math.cos(elapsed * 2.1) * (0.014 + tremor) : 0;

        _vec3A.set(0.24, -0.18, -0.1).applyQuaternion(camP1.quaternion);
        flash1.position.copy(camP1.position).add(_vec3A);
        _vec3B.set(gyroX, gyroY, -1).normalize().applyQuaternion(camP1.quaternion);
        flash1.target.position.copy(flash1.position).addScaledVector(_vec3B, 14);
        flash1.target.updateMatrixWorld();

        flash1.intensity = curSettings.flashlightOn && !drivingTruck ? 34 : 0;
        flash1.angle = THREE.MathUtils.lerp(0.56, 0.21, curSettings.beamFocus);
        flash1.penumbra = THREE.MathUtils.lerp(0.82, 0.42, curSettings.beamFocus);

        volCone1.visible = curSettings.flashlightOn && !drivingTruck;
        volCone1.position.copy(flash1.position);
        volCone1.lookAt(flash1.target.position);
        const coneScale = THREE.MathUtils.lerp(1.15, 0.5, curSettings.beamFocus);
        volCone1.scale.set(coneScale, coneScale, 1);

        world.flickerLights.forEach((fl) => {
          const wave = 0.65 + 0.35 * Math.sin(elapsed * 16 + fl.seed);
          const drop = Math.sin(elapsed * 3.1 + fl.seed) > 0.84 ? 0.12 : 1.0;
          fl.light.intensity = fl.baseIntensity * wave * drop;
          if (fl.bulbMat) fl.bulbMat.emissiveIntensity = 1.4 * wave * drop;
        });
        builtMeshes.forEach((grp) => {
          const fLight = grp.getObjectByName('campfire_light') as THREE.PointLight | undefined;
          if (fLight) {
            fLight.intensity = 12 + Math.sin(elapsed * 18 + grp.position.x) * 3.2;
          }
        });

        // Nieve
        const snowArr = snowGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < SNOW_COUNT; i++) {
          let sx = snowArr.getX(i);
          let sy = snowArr.getY(i);
          let sz = snowArr.getZ(i);
          sy -= snowSpeeds[i] * dt;
          sx += (1.1 + Math.sin(elapsed * 0.8 + i) * 0.4) * dt;
          sz += 0.55 * dt;
          if (sy < p1.y - 3) sy = p1.y + 11;
          if (sx - p1.x > 17) sx -= 34;
          if (sx - p1.x < -17) sx += 34;
          if (sz - p1.z > 17) sz -= 34;
          if (sz - p1.z < -17) sz += 34;
          snowArr.setXYZ(i, sx, sy, sz);
        }
        snowArr.needsUpdate = true;

        // Baliza
        const collectedCount = cluesRef.current.filter((c) => c.collected).length;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * (collectedCount >= 3 ? 4.5 : 1.6));
        world.rescueTower.beaconLight.intensity = (collectedCount >= 3 ? 9.5 : 3.5) * (0.35 + pulse);
        world.rescueTower.beaconBulbMat.emissiveIntensity = 0.8 + pulse * 1.5;

        // Prompts contextuales
        let nearbyPrompt: string | null = null;
        if (drivingTruck) {
          nearbyPrompt = 'Bajar de la camioneta (E)';
        } else if (
          difficulty === 'hardcore' &&
          world.helicopter &&
          Math.hypot(p1.x - world.helicopter.pos.x, p1.z - world.helicopter.pos.z) <= 5.2
        ) {
          nearbyPrompt = 'Subir al helicóptero y escapar (E)';
        } else if (difficulty === 'relaxed') {
          for (const tr of world.trucks) {
            if (Math.hypot(p1.x - tr.state.x, p1.z - tr.state.z) <= 4.2) {
              nearbyPrompt =
                tr.state.partsInstalled >= REQUIRED_TRUCK_PARTS
                  ? `Conducir ${tr.state.label} (E)`
                  : `Reparar ${tr.state.label} (${tr.state.partsInstalled}/${REQUIRED_TRUCK_PARTS} piezas) · (E)`;
              break;
            }
          }
          if (!nearbyPrompt) {
            for (const tp of truckPartsState) {
              if (!tp.collected && Math.hypot(p1.x - tp.worldPos[0], p1.z - tp.worldPos[2]) <= 3.1) {
                nearbyPrompt = `Recoger pieza (E): ${tp.name}`;
                break;
              }
            }
          }
        }

        cluesRef.current.forEach((c) => {
          const node = worldClueNodes.get(c.id);
          if (!node) return;
          node.root.visible = !c.collected;
          if (!c.collected) {
            node.prop.rotation.y = elapsed * 0.7 + c.index;
            if (!nearbyPrompt && Math.hypot(p1.x - c.worldPos[0], p1.z - c.worldPos[2]) <= 3.1) {
              nearbyPrompt = `Examinar pista (E): ${c.title}`;
            }
          }
        });

        garmentsRef.current.forEach((g) => {
          const node = worldGarmentNodes.get(g.id);
          if (!node) return;
          node.visible = !g.collected;
          if (!g.collected) {
            node.rotation.y = elapsed * 0.5;
            if (!nearbyPrompt && Math.hypot(p1.x - g.worldPos[0], p1.z - g.worldPos[2]) <= 3.0) {
              nearbyPrompt = `Equipar prenda (E): ${g.name}`;
            }
          }
        });

        truckPartsState.forEach((tp) => {
          const node = truckPartNodes.get(tp.id);
          if (node && !tp.collected) {
            node.rotation.y = elapsed * 0.9;
          }
        });

        if (!nearbyPrompt && !drivingTruck) {
          for (const c of cratesState) {
            if (!c.collected && Math.hypot(p1.x - c.worldPos[0], p1.z - c.worldPos[2]) <= 3.0) {
              nearbyPrompt = `Recoger suministros (E): +${c.timber} Madera`;
              break;
            }
          }
        }

        if (!nearbyPrompt && !drivingTruck) {
          for (const npc of world.npcs) {
            if (Math.hypot(p1.x - npc.worldPos[0], p1.z - npc.worldPos[2]) <= 3.2) {
              nearbyPrompt = `Hablar (E): ${npc.name}`;
              break;
            }
          }
        }

        // Inspector 3D
        const activeId = inspectingIdRef.current;
        if (activeId !== lastInspectedId) {
          if (activeInspectProp) {
            inspectStage.remove(activeInspectProp);
            activeInspectProp = null;
          }
          if (activeId) {
            const found = cluesRef.current.find((c) => c.id === activeId);
            if (found) {
              activeInspectProp = createCluePropGroup(found.type);
              activeInspectProp.scale.setScalar(1.35);
              inspectStage.add(activeInspectProp);
            }
          }
          lastInspectedId = activeId;
        }
        if (activeId && activeInspectProp) {
          inspectStage.visible = true;
          _vec3A.set(0, -0.02, -0.95).applyQuaternion(camP1.quaternion);
          inspectStage.position.copy(camP1.position).add(_vec3A);
          inspectStage.quaternion.copy(camP1.quaternion);
          activeInspectProp.rotation.set(inspectRotRef.current.pitch, inspectRotRef.current.yaw, 0);
          inspectFillLight.position.set(0.35, 0.35, 0.65);
        } else {
          inspectStage.visible = false;
        }

        // Sincronización WebSocket Online (~12 Hz) incluyendo barras propias
        netSyncTimer += dt;
        if (ws && ws.readyState === WebSocket.OPEN && netSyncTimer >= 0.085) {
          netSyncTimer = 0;
          ws.send(
            JSON.stringify({
              type: 'player:move',
              x: p1.x,
              y: p1.y,
              z: p1.z,
              yaw: p1.yaw,
              flashlightOn: curSettings.flashlightOn && !drivingTruck,
              coldBar: Math.round(p1.coldBar),
              timber: p1.timber,
              garmentsCount: p1.garmentIds.size,
            })
          );
        }

        const distToGen = Math.hypot(p1.x - world.generatorPos.x, p1.z - world.generatorPos.z);
        audioEngine.updateAtmosphere(elapsed, p1.y, surfaceInfo.indoors, distToGen);

        telemetryTimer += dt;
        if (telemetryTimer > 0.14) {
          telemetryTimer = 0;
          const nearSt = findNearestStructure(p1.x, p1.z, 4.5);
          const nearAb = findNearestAbandonedBuilding(p1.x, p1.z);

          let objX = world.towerPos.x;
          let objZ = world.towerPos.z;
          let objLabel = 'Torre';
          if (difficulty === 'hardcore' && world.helicopter) {
            objX = world.helicopter.pos.x;
            objZ = world.helicopter.pos.z;
            objLabel = 'Heli';
          } else if (difficulty === 'relaxed') {
            if (drivingTruck && world.passExitPos) {
              objX = world.passExitPos.x;
              objZ = world.passExitPos.z;
              objLabel = 'Salida';
            } else {
              const readyTruck = world.trucks.find((tr) => tr.state.partsInstalled >= REQUIRED_TRUCK_PARTS);
              if (readyTruck) {
                objX = readyTruck.state.x;
                objZ = readyTruck.state.z;
                objLabel = 'Camioneta';
              } else if (p1.truckParts < REQUIRED_TRUCK_PARTS) {
                let bestPartDist = Infinity;
                for (const tp of truckPartsState) {
                  if (!tp.collected) {
                    const d = Math.hypot(tp.worldPos[0] - p1.x, tp.worldPos[2] - p1.z);
                    if (d < bestPartDist) {
                      bestPartDist = d;
                      objX = tp.worldPos[0];
                      objZ = tp.worldPos[2];
                      objLabel = 'Pieza';
                    }
                  }
                }
              } else {
                let bestTruckDist = Infinity;
                for (const tr of world.trucks) {
                  const d = Math.hypot(tr.state.x - p1.x, tr.state.z - p1.z);
                  if (d < bestTruckDist) {
                    bestTruckDist = d;
                    objX = tr.state.x;
                    objZ = tr.state.z;
                    objLabel = 'Camioneta';
                  }
                }
              }
            }
          }
          const objectiveBearingRad = Math.atan2(objX - p1.x, -(objZ - p1.z));
          const objectiveDistM = Math.hypot(objX - p1.x, objZ - p1.z);

          setTelemetry({
            playerX: p1.x,
            playerY: p1.y,
            playerZ: p1.z,
            yawRad: p1.yaw,
            chunkX: Math.floor(p1.x / 128),
            chunkZ: Math.floor(p1.z / 128),
            surfaceType: surfaceInfo.surface,
            indoors: surfaceInfo.indoors,
            inWarmRefuge: surfaceInfo.inWarmRefuge,
            nearCampfire,
            coldBar: p1.coldBar,
            coldDrainPct: Math.round(garmentMult * 100),
            timber: p1.timber,
            scrap: p1.scrap,
            truckParts: p1.truckParts,
            drivingTruckId: drivingTruck?.state.id || null,
            truckSpeedKmh: Math.round(Math.abs(truckSpeed) * 3.6),
            hardcoreTimeLeftSec: hardcoreTimeLeft,
            zoneName: drivingTruck ? drivingTruck.state.label : surfaceInfo.zoneName,
            distanceToBeacon: Math.hypot(p1.x - world.towerPos.x, p1.z - world.towerPos.z),
            objectiveLabel: objLabel,
            objectiveBearingRad,
            objectiveDistM,
            nearbyPrompt,
            nearbyStructureId: nearSt?.id || null,
            nearbyStructureKind: nearSt?.kind || null,
            nearbyStructureLevel: nearSt?.level || null,
            nearbyAbandonedBuildingId: nearAb?.id || null,
            footprintsCount: totalFootprints,
            p2Bars:
              gameMode === 'splitscreen'
                ? {
                    coldBar: p2.coldBar,
                    coldDrainPct: p2.coldDrainPct,
                    timber: p2.timber,
                    scrap: p2.scrap,
                    truckParts: p2.truckParts,
                    garmentsCount: p2.garmentIds.size,
                    indoors: p2.indoors,
                    inWarmRefuge: p2.inWarmRefuge,
                    nearCampfire: p2.nearCampfire,
                    zoneName: p2.zoneName,
                    nearbyPrompt: p2.nearbyPrompt,
                  }
                : undefined,
            remotePlayersList: Array.from(remotePlayers.values()),
          });
        }
      }

      // Renderizado: 1 vista o Pantalla Dividida Offline (J1 y J2 ambos visibles mutuamente)
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 544;
      if (gameMode === 'splitscreen') {
        const halfW = Math.floor(w / 2);
        renderer.setScissorTest(true);

        // Viewport Izquierdo (Jugador 1): oculta su propio avatar, ve al Jugador 2
        p1Avatar.group.visible = false;
        p2Avatar.group.visible = true;
        camP1.aspect = halfW / h;
        camP1.updateProjectionMatrix();
        renderer.setViewport(0, 0, halfW, h);
        renderer.setScissor(0, 0, halfW, h);
        renderer.render(scene, camP1);

        // Viewport Derecho (Jugador 2): ve al Jugador 1, oculta su propio avatar
        p1Avatar.group.visible = true;
        p2Avatar.group.visible = false;
        camP2.aspect = (w - halfW) / h;
        camP2.updateProjectionMatrix();
        renderer.setViewport(halfW, 0, w - halfW, h);
        renderer.setScissor(halfW, 0, w - halfW, h);
        renderer.render(scene, camP2);

        renderer.setScissorTest(false);
      } else {
        p1Avatar.group.visible = false;
        p2Avatar.group.visible = false;
        camP1.aspect = w / h;
        camP1.updateProjectionMatrix();
        renderer.setViewport(0, 0, w, h);
        renderer.render(scene, camP1);
      }

      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(() => tick(performance.now()));
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      isDisposedForNet = true;
      window.clearTimeout(reconnectTimer);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ws?.close();
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('webglcontextlost', onLost);
      dom.removeEventListener('webglcontextrestored', onRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
      envTex.dispose();
      tex.disposeAll();
      renderer.dispose();
    };
  }, [audioEngine, difficulty, gameMode, playerName, roomCode, seed, showToast]);

  const activeClue = clues.find((c) => c.id === inspectingClueId) || null;
  const collectedCluesCount = clues.filter((c) => c.collected).length;
  const equippedGarmentsCount = garments.filter((g) => g.collected).length;

  return (
    <div className="relative w-full h-full bg-[#010205] overflow-hidden select-none flex items-center justify-center">
      <div
        className={
          settings.vitaFrameMode
            ? 'relative w-full max-w-[960px] aspect-[960/544] rounded-2xl border-4 border-slate-700/80 shadow-2xl overflow-hidden bg-black'
            : 'relative w-full h-full'
        }
      >
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Divisor central y barras independientes J1 / J2 en Split-Screen */}
        {gameMode === 'splitscreen' && (
          <>
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 bg-white/25 z-10" />
            <div className="pointer-events-none absolute bottom-24 left-4 z-10 px-2.5 py-1 bg-black/75 border border-white/15 rounded text-[11px] text-slate-200">
              J1: WASD + Ratón/Q-C · E Acción · 1/2 Construir · F Linterna
            </div>
            <div className="pointer-events-none absolute bottom-24 right-4 z-10 px-2.5 py-1 bg-black/75 border border-white/15 rounded text-[11px] text-sky-200">
              J2: Flechas + J/L/I/U · Enter Acción · 9/0 Construir · K Linterna
            </div>
          </>
        )}

        {contextLost && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#020408] text-slate-200 p-6 text-center z-30">
            <p className="text-base font-medium">Contexto WebGL suspendido temporalmente.</p>
          </div>
        )}

        {/* Escarcha en los bordes de la lente */}
        {settings.frostLevel > 0.03 && !gameOutcome && (
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: settings.frostLevel * 0.78,
              boxShadow: 'inset 0 0 95px 30px rgba(175, 215, 255, 0.36)',
            }}
          />
        )}

        {/* HUD Jugador 1 (Superior Izquierdo) */}
        <div
          className={`pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-2 ${
            gameMode === 'splitscreen' ? 'max-w-[46vw]' : 'max-w-[92vw]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-200 bg-[#070c16]/92 border border-white/10 px-3 py-1.5 rounded-md">
            {gameMode === 'splitscreen' && (
              <span className="font-mono font-bold text-amber-400">J1</span>
            )}
            <span className="font-medium text-amber-300">{telemetry.zoneName}</span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums">Semilla #{seed}</span>
            <span className="text-slate-500">·</span>
            {difficulty === 'hardcore' ? (
              <span
                className={`font-mono tabular-nums flex items-center gap-1 font-semibold ${
                  telemetry.hardcoreTimeLeftSec < 120 ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                <Clock className="w-3 h-3" />
                {formatTimerMMSS(telemetry.hardcoreTimeLeftSec)}
              </span>
            ) : (
              <span className="font-mono tabular-nums flex items-center gap-1 text-sky-300">
                <Car className="w-3 h-3" />
                Piezas: {telemetry.truckParts}/5
              </span>
            )}
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums">
              Pistas {collectedCluesCount}/{clues.length}
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums flex items-center gap-1">
              <Shirt className="w-3 h-3 text-sky-300" />
              {equippedGarmentsCount}/{garments.length}
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums text-amber-200">
              Madera: {telemetry.timber}
            </span>
            {gameMode === 'online' && (
              <>
                <span className="text-slate-500">·</span>
                <span className="font-mono tabular-nums text-emerald-300 flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  {roomCode} ({onlineCount})
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 bg-[#070c16]/92 border border-white/10 px-3 py-1.5 rounded-md w-fit">
            <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
              {gameMode === 'splitscreen' ? 'Calor J1' : 'Calor corporal'}
            </span>
            <div className="w-32 sm:w-36 h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  telemetry.inWarmRefuge || telemetry.nearCampfire
                    ? 'bg-amber-400'
                    : telemetry.coldBar < 30
                    ? 'bg-sky-400'
                    : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.round(telemetry.coldBar)}%` }}
              />
            </div>
            <span className="font-mono tabular-nums text-[11px] text-white">
              {Math.round(telemetry.coldBar)}%
            </span>
            <span className="text-[10px] text-slate-400">
              {telemetry.drivingTruckId
                ? `${telemetry.truckSpeedKmh} km/h`
                : telemetry.inWarmRefuge
                ? 'Refugio caliente'
                : telemetry.nearCampfire
                ? 'Hoguera (-50% frío)'
                : `Drenaje ${telemetry.coldDrainPct}%`}
            </span>
          </div>

          {/* Barras propias de compañeros en modo Online */}
          {gameMode === 'online' && telemetry.remotePlayersList.length > 0 && (
            <div className="flex flex-col gap-1.5 bg-[#070c16]/90 border border-emerald-500/25 px-3 py-2 rounded-md w-fit">
              <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                Barras del Escuadrón Online
              </div>
              {telemetry.remotePlayersList.map((rp) => {
                const cb = Math.round(rp.coldBar ?? 100);
                return (
                  <div key={rp.id} className="flex items-center gap-2 text-[11px]">
                    <span className="text-slate-200 font-medium w-28 truncate">
                      {rp.name} {rp.platform === 'psvita' ? '[Vita]' : '[Web]'}
                    </span>
                    <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${cb < 30 ? 'bg-sky-400' : 'bg-emerald-400'}`}
                        style={{ width: `${cb}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-slate-300 w-8">{cb}%</span>
                    <span className="font-mono text-[10px] text-amber-200">
                      Mad:{rp.timber ?? 0}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* HUD propio de Jugador 2 (Mitad Derecha en Split-Screen Offline) */}
        {gameMode === 'splitscreen' && telemetry.p2Bars && (
          <div className="pointer-events-none absolute top-4 left-[calc(50%+12px)] z-10 flex flex-col gap-2 max-w-[calc(50%-185px)]">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-sky-100 bg-[#070c16]/92 border border-sky-400/25 px-3 py-1.5 rounded-md">
              <span className="font-mono font-bold text-sky-400">J2</span>
              <span className="font-medium text-sky-200">{telemetry.p2Bars.zoneName}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono tabular-nums">Prendas: {telemetry.p2Bars.garmentsCount}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono tabular-nums text-amber-200">
                Madera: {telemetry.p2Bars.timber}
              </span>
              {difficulty === 'relaxed' && (
                <>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono tabular-nums text-sky-300">
                    Piezas: {telemetry.p2Bars.truckParts}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 bg-[#070c16]/92 border border-sky-400/25 px-3 py-1.5 rounded-md w-fit">
              <span className="text-[11px] font-medium text-sky-200 whitespace-nowrap">
                Calor J2
              </span>
              <div className="w-28 sm:w-32 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    telemetry.p2Bars.inWarmRefuge || telemetry.p2Bars.nearCampfire
                      ? 'bg-amber-400'
                      : telemetry.p2Bars.coldBar < 30
                      ? 'bg-red-400'
                      : 'bg-sky-400'
                  }`}
                  style={{ width: `${Math.round(telemetry.p2Bars.coldBar)}%` }}
                />
              </div>
              <span className="font-mono tabular-nums text-[11px] text-white">
                {Math.round(telemetry.p2Bars.coldBar)}%
              </span>
              <span className="text-[10px] text-slate-400">
                {telemetry.p2Bars.inWarmRefuge
                  ? 'Refugio caliente'
                  : telemetry.p2Bars.nearCampfire
                  ? 'Hoguera (-50%)'
                  : `Drenaje ${telemetry.p2Bars.coldDrainPct}%`}
              </span>
            </div>

            {telemetry.p2Bars.nearbyPrompt && (
              <div className="px-3 py-1.5 rounded bg-[#0a1220]/95 border border-sky-400/40 text-sky-200 text-[11px] w-fit">
                {telemetry.p2Bars.nearbyPrompt}
              </div>
            )}
          </div>
        )}

        {/* Brújula realista + Botón Menú y Enlace Online */}
        <div className="absolute top-4 right-4 z-10 flex items-start gap-2">
          <RealisticCompassHud
            yawRad={telemetry.yawRad}
            playerX={telemetry.playerX}
            playerZ={telemetry.playerZ}
            chunkX={telemetry.chunkX}
            chunkZ={telemetry.chunkZ}
            objectiveLabel={telemetry.objectiveLabel}
            objectiveBearingRad={telemetry.objectiveBearingRad}
            objectiveDistM={telemetry.objectiveDistM}
            remotePlayers={telemetry.remotePlayersList}
          />

          <div className="flex flex-col gap-1.5 items-end">
            <button
              type="button"
              onClick={() => {
                setSaveSlots(loadAllSaveSlots());
                setIsPaused((p) => !p);
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#070c16]/92 hover:bg-[#131d31] text-slate-200 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5 text-amber-300" />
              <span>Menú</span>
            </button>

            {gameMode === 'online' && (
              <button
                type="button"
                onClick={() => {
                  const clean = roomCode.trim().toUpperCase() || 'SIERRA-01';
                  const url = `${window.location.origin}${window.location.pathname}?mode=online&room=${encodeURIComponent(clean)}`;
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(url);
                  }
                  setCopiedRoomInvite(true);
                  window.setTimeout(() => setCopiedRoomInvite(false), 2000);
                  showToast(`Enlace de sala ${clean} copiado`);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-emerald-950/85 hover:bg-emerald-900/80 text-emerald-200 border border-emerald-400/35 rounded-lg transition-colors whitespace-nowrap"
              >
                {copiedRoomInvite ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedRoomInvite ? 'Copiado' : 'Invitar'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Chat Multijugador (Esquina Inferior Izquierda) */}
        <div className="absolute bottom-24 left-4 z-20 w-72 sm:w-80 flex flex-col">
          {chatOpen ? (
            <div className="bg-[#070c16]/92 border border-white/15 rounded-lg overflow-hidden shadow-xl">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 text-[11px] text-slate-300">
                <span className="flex items-center gap-1.5 font-medium">
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                  Chat {gameMode === 'online' ? `(${roomCode})` : 'de Expedición'}
                </span>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div
                ref={chatScrollRef}
                className="max-h-32 overflow-y-auto px-3 py-2 space-y-1.5 text-[11px]"
              >
                {chatMessages.map((m) => (
                  <div key={m.id} className="leading-snug">
                    {m.platform === 'system' ? (
                      <span className="text-amber-300">{m.text}</span>
                    ) : (
                      <>
                        <span
                          className={`font-semibold ${
                            m.platform === 'psvita' ? 'text-sky-300' : 'text-emerald-300'
                          }`}
                        >
                          {m.senderName}
                          {m.platform === 'psvita' ? ' [Vita]' : ''}:{' '}
                        </span>
                        <span className="text-slate-200">{m.text}</span>
                      </>
                    )}
                  </div>
                ))}
              </div>
              <form onSubmit={handleSendChat} className="flex border-t border-white/10">
                <input
                  ref={chatInputRef}
                  type="text"
                  maxLength={160}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Escribe mensaje (Enter)..."
                  className="flex-1 bg-transparent px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 text-amber-300 hover:text-amber-200 border-l border-white/10"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="w-fit flex items-center gap-1.5 px-3 py-1.5 bg-[#070c16]/90 hover:bg-[#10182a] border border-white/15 rounded-lg text-xs text-slate-300"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
              <span>Chat (T)</span>
            </button>
          )}
        </div>

        {/* Notificación temporal y aviso de logro */}
        {achievementBanner && (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-lg bg-[#161205]/95 border border-amber-400 text-amber-200 text-xs font-semibold shadow-2xl">
            <Award className="w-4 h-4 text-amber-400" />
            <span>{achievementBanner}</span>
          </div>
        )}
        {statusBanner && (
          <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-[#0c1526]/95 border border-amber-400/40 text-amber-200 text-xs font-medium shadow-xl">
            {statusBanner}
          </div>
        )}

        {/* Aviso contextual */}
        {telemetry.nearbyPrompt && !activeClue && !activeDialogue && !isPaused && !gameOutcome && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-12 z-20">
            <button
              type="button"
              onClick={() => actionBridgeRef.current?.triggerInteract()}
              className="flex items-center gap-2 px-4 py-2 bg-[#0a1220]/95 hover:bg-[#14223a] text-amber-200 border border-amber-400/40 rounded-lg text-xs font-medium shadow-lg transition-colors"
            >
              {telemetry.nearbyPrompt.startsWith('Hablar') ? (
                <MessageSquare className="w-4 h-4 text-amber-400" />
              ) : (
                <Eye className="w-4 h-4 text-amber-400" />
              )}
              <span>{telemetry.nearbyPrompt}</span>
            </button>
          </div>
        )}

        {/* Diálogo NPC */}
        {activeDialogue && !isPaused && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 max-w-lg w-[92vw] z-20 bg-[#09111e]/95 border border-amber-400/35 rounded-xl p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] text-amber-400 font-medium">{activeDialogue.role}</div>
                <h4 className="text-sm font-semibold text-white">{activeDialogue.npcName}</h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialogue(null)}
                className="p-1 text-slate-400 hover:text-white rounded hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-200 mt-2 leading-relaxed font-serif">
              “{activeDialogue.line}”
            </p>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => actionBridgeRef.current?.triggerInteract()}
                className="text-xs text-amber-300 hover:text-amber-200 font-medium"
              >
                Siguiente frase (E)
              </button>
            </div>
          </div>
        )}

        {/* Inspección 3D */}
        {activeClue && !isPaused && (
          <div className="pointer-events-none absolute inset-x-0 top-20 flex flex-col items-center z-20 px-4">
            <div className="pointer-events-auto max-w-lg w-full bg-[#09111e]/95 border border-white/15 rounded-xl p-4 text-slate-100 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-amber-400 font-medium">
                    Inspección 3D · Panel Táctil Trasero
                  </p>
                  <h3 className="text-base font-semibold text-white mt-0.5">{activeClue.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectingClueId(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">{activeClue.frontNote}</p>
              <div className="mt-3 pt-2.5 border-t border-white/10 text-xs">
                {activeClue.secretRevealed ? (
                  <p className="text-amber-200 font-medium leading-relaxed">
                    {activeClue.hiddenBackNote}
                  </p>
                ) : (
                  <p className="text-slate-400 flex items-center gap-1.5">
                    <RotateCw className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Arrastra el objeto 180° para inspeccionar su reverso oculto.</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Menú de Pausa: Guardar en ux0:data, Cargar y Logros vinculados a la partida */}
        {isPaused && !gameOutcome && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
            <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#09111e] border border-white/15 rounded-xl p-6 space-y-5 shadow-2xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs font-mono text-amber-300">
                    PAUSA · SEMILLA #{seed} · {difficulty.toUpperCase()} · {gameMode.toUpperCase()}
                  </p>
                  <h2 className="text-xl font-semibold text-white">
                    Expedición en Pausa (Progreso intacto)
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsPaused(false)}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Continuar</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExitToMenu}
                    className="px-3.5 py-2 text-xs font-medium bg-white/5 hover:bg-red-500/20 text-slate-200 hover:text-red-200 border border-white/15 hover:border-red-400/40 rounded-lg transition-colors"
                  >
                    Título
                  </button>
                </div>
              </div>

              {/* Pestañas internas del Menú de Pausa */}
              <div className="flex items-center gap-4 border-b border-white/10 pb-2 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setPauseSubTab('saves')}
                  className={`flex items-center gap-1.5 pb-1 border-b-2 transition-colors ${
                    pauseSubTab === 'saves'
                      ? 'text-amber-300 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>Guardar en ux0:data/SierraNocturna/</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPauseSubTab('achievements')}
                  className={`flex items-center gap-1.5 pb-1 border-b-2 transition-colors ${
                    pauseSubTab === 'achievements'
                      ? 'text-amber-300 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>
                    Logros de esta partida ({Object.keys(achievements).length}/
                    {ACHIEVEMENTS_CATALOG.length})
                  </span>
                </button>
              </div>

              {pauseSubTab === 'saves' ? (
                <div className="space-y-3">
                  {SAVE_SLOTS.map((slot) => {
                    const existing = saveSlots[slot.id];
                    const achCount = existing ? Object.keys(existing.achievements || {}).length : 0;
                    return (
                      <div
                        key={slot.id}
                        className="p-3.5 rounded-lg bg-[#060b14] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs font-mono text-amber-300">
                            <span>{slot.ux0Path}</span>
                          </div>
                          {existing ? (
                            <div className="text-xs text-slate-300 space-y-0.5">
                              <div>
                                Semilla #{existing.seed} · {existing.difficulty.toUpperCase()} · Calor{' '}
                                {Math.round(existing.p1.coldBar)}% · Logros {achCount}/
                                {ACHIEVEMENTS_CATALOG.length}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Guardado: {new Date(existing.savedAt).toLocaleString()}
                              </div>
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500">Ranura vacía</div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (!actionBridgeRef.current) return;
                              const saved = onSaveToSlot(
                                slot.id,
                                actionBridgeRef.current.captureSaveSnapshot()
                              );
                              setSaveSlots((prev) => ({ ...prev, [slot.id]: saved }));
                              showToast(`Partida y logros guardados en ${slot.ux0Path}`);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 rounded-md"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Guardar</span>
                          </button>

                          {existing && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsPaused(false);
                                  onLoadFromSlot(existing);
                                }}
                                className="px-3 py-1.5 text-xs font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/40 rounded-md"
                              >
                                Cargar
                              </button>
                              <button
                                type="button"
                                title="Exportar archivo .sav de ux0:data"
                                onClick={() => exportSaveToUx0File(existing)}
                                className="p-1.5 text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-md"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {ACHIEVEMENTS_CATALOG.map((ach) => {
                    const unlockedAt = achievements[ach.id];
                    return (
                      <div
                        key={ach.id}
                        className={`p-3 rounded-lg border ${
                          unlockedAt
                            ? 'bg-[#101a2a] border-amber-400/40'
                            : 'bg-[#060b14] border-white/10 opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white flex items-center gap-1.5">
                            {unlockedAt ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            {ach.title}
                          </span>
                          <span className="font-mono text-[11px] text-amber-300">
                            {ach.points}G
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                          {ach.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Pantalla Final (FIN Soleado o Derrota) */}
        {gameOutcome && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-6">
            <div className="w-full max-w-lg bg-[#08101c]/95 border border-white/20 rounded-xl p-8 text-center space-y-5 shadow-2xl">
              {(gameOutcome === 'escaped_relaxed' || gameOutcome === 'escaped_hardcore') ? (
                <>
                  <div className="mx-auto w-12 h-12 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center">
                    <Sun className="w-6 h-6 text-amber-300" />
                  </div>
                  <h2 className="text-4xl font-bold tracking-widest text-amber-300">FIN</h2>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {gameOutcome === 'escaped_relaxed'
                      ? 'Reparaste la camioneta oxidada, esquivaste los obstáculos del desfiladero y saliste de la cordillera justo cuando amaneció un día despejado y soleado.'
                      : `Alcanzaste el helicóptero de rescate a tiempo (${formatTimerMMSS(
                          telemetry.hardcoreTimeLeftSec
                        )} restantes) antes de que la ventisca cerrara el valle.`}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-3xl font-bold text-red-400">
                    {gameOutcome === 'timeout' ? 'Ventisca Cerrada (15:00)' : 'Hipotermia Extrema'}
                  </h2>
                  <p className="text-sm text-slate-300">
                    {gameOutcome === 'timeout'
                      ? 'Se agotaron los 15 minutos en modo Hardcore y el helicóptero tuvo que despegar sin ti.'
                      : 'Tu temperatura corporal llegó a cero lejos del fuego o de un refugio caliente.'}
                  </p>
                </>
              )}
              <button
                type="button"
                onClick={onExitToMenu}
                className="px-6 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors"
              >
                Volver al título
              </button>
            </div>
          </div>
        )}

        {/* Virtual Sticks */}
        {settings.showVirtualSticks && !activeClue && !isPaused && (
          <div className="absolute bottom-24 inset-x-6 flex justify-between pointer-events-none z-10">
            <div className="pointer-events-auto grid grid-cols-3 gap-1 bg-[#09111e]/85 p-2 rounded-xl border border-white/10">
              <div />
              <button type="button" onPointerDown={() => (virtualInputRef.current.moveY = 1)} onPointerUp={() => (virtualInputRef.current.moveY = 0)} onPointerLeave={() => (virtualInputRef.current.moveY = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">▲</button>
              <div />
              <button type="button" onPointerDown={() => (virtualInputRef.current.moveX = -1)} onPointerUp={() => (virtualInputRef.current.moveX = 0)} onPointerLeave={() => (virtualInputRef.current.moveX = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">◀</button>
              <button type="button" onPointerDown={() => (virtualInputRef.current.moveY = -1)} onPointerUp={() => (virtualInputRef.current.moveY = 0)} onPointerLeave={() => (virtualInputRef.current.moveY = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">▼</button>
              <button type="button" onPointerDown={() => (virtualInputRef.current.moveX = 1)} onPointerUp={() => (virtualInputRef.current.moveX = 0)} onPointerLeave={() => (virtualInputRef.current.moveX = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">▶</button>
            </div>
            <div className="pointer-events-auto grid grid-cols-3 gap-1 bg-[#09111e]/85 p-2 rounded-xl border border-white/10">
              <div />
              <button type="button" onPointerDown={() => (virtualInputRef.current.lookY = -1)} onPointerUp={() => (virtualInputRef.current.lookY = 0)} onPointerLeave={() => (virtualInputRef.current.lookY = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">▲</button>
              <div />
              <button type="button" onPointerDown={() => (virtualInputRef.current.lookX = -1)} onPointerUp={() => (virtualInputRef.current.lookX = 0)} onPointerLeave={() => (virtualInputRef.current.lookX = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">◀</button>
              <button type="button" onPointerDown={() => (virtualInputRef.current.lookY = 1)} onPointerUp={() => (virtualInputRef.current.lookY = 0)} onPointerLeave={() => (virtualInputRef.current.lookY = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">▼</button>
              <button type="button" onPointerDown={() => (virtualInputRef.current.lookX = 1)} onPointerUp={() => (virtualInputRef.current.lookX = 0)} onPointerLeave={() => (virtualInputRef.current.lookX = 0)} className="w-9 h-9 rounded bg-white/10 text-xs text-white">▶</button>
            </div>
          </div>
        )}
      </div>

      {/* Mapa físico en papel */}
      <PaperMapModal
        isOpen={mapOpen}
        onClose={() => setMapOpen(false)}
        seed={seed}
        landmarks={landmarks}
        markers={mapMarkers}
        onAddMarker={(nx, ny) =>
          setMapMarkers((prev) => [
            ...prev,
            { id: `${Date.now()}-${prev.length}`, nx, ny, label: `M${prev.length + 1}` },
          ])
        }
        onClearMarkers={() => setMapMarkers([])}
      />

      {/* Dock Inferior Colapsable */}
      <div
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1 bg-[#09101c]/95 text-slate-300 hover:text-white border border-b-0 border-white/15 rounded-t-lg text-[11px] font-medium whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Mostrar controles (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Ocultar controles (H)</span>
            </>
          )}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2 px-3.5 py-2.5 bg-[#09101c]/95 border border-white/15 rounded-xl shadow-2xl max-w-[96vw]">
          <button
            type="button"
            onClick={toggleFlashlight}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              settings.flashlightOn
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
            }`}
          >
            <Flashlight className="w-3.5 h-3.5" />
            <span>Linterna</span>
          </button>

          <button
            type="button"
            onClick={() => setMapOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <MapIcon className="w-3.5 h-3.5 text-amber-300" />
            <span>Mapa (M)</span>
          </button>

          <button
            type="button"
            onClick={() => actionBridgeRef.current?.buildStructure('campfire')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-orange-500/15 hover:bg-orange-500/25 text-orange-200 border border-orange-400/35 transition-colors whitespace-nowrap shrink-0"
          >
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            <span>Hoguera [1]</span>
          </button>

          <button
            type="button"
            onClick={() => actionBridgeRef.current?.buildStructure('shelter')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Home className="w-3.5 h-3.5 text-amber-300" />
            <span>Refugio [2]</span>
          </button>

          {(telemetry.nearbyAbandonedBuildingId ||
            (telemetry.nearbyStructureKind === 'shelter' &&
              (telemetry.nearbyStructureLevel || 0) < 3)) && (
            <button
              type="button"
              onClick={() => actionBridgeRef.current?.remodelNearest()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/40 transition-colors whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                {telemetry.nearbyAbandonedBuildingId
                  ? 'Remodelar cabaña (2 mad.) [R]'
                  : 'Remodelar [R]'}
              </span>
            </button>
          )}

          {telemetry.nearbyStructureId && (
            <button
              type="button"
              onClick={() => actionBridgeRef.current?.demolishNearest()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-500/15 hover:bg-red-500/25 text-red-200 border border-red-400/35 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Demoler [X]</span>
            </button>
          )}

          {!telemetry.nearbyStructureId && !telemetry.nearbyAbandonedBuildingId && (
            <button
              type="button"
              onClick={() => actionBridgeRef.current?.remodelNearest()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>Remodelar [R]</span>
            </button>
          )}

          <label className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap">
            <span>Foco</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.beamFocus}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, beamFocus: parseFloat(e.target.value) }))
              }
              className="w-16 accent-amber-400"
            />
          </label>

          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, gyroSway: !prev.gyroSway }))}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              settings.gyroSway
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span>SixAxis</span>
          </button>

          <button
            type="button"
            onClick={wipeFrost}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <Snowflake className="w-3.5 h-3.5 text-sky-300" />
            <span>{Math.round(settings.frostLevel * 100)}%</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSettings((prev) => ({ ...prev, vitaFrameMode: !prev.vitaFrameMode }))
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              settings.vitaFrameMode
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>960×544</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSettings((prev) => ({ ...prev, showVirtualSticks: !prev.showVirtualSticks }))
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              settings.showVirtualSticks
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>Sticks</span>
          </button>
        </div>
      </div>
    </div>
  );
};
