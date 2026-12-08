import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  ClueItem,
  CluePropType,
  GameDifficulty,
  GarmentItem,
  GeneratedLandmark,
  GroundSurfaceType,
  NPCCharacter,
  ResourceCrateItem,
  RustedTruckState,
  TruckPartItem,
} from '../types/vita';
import type { MaterialTextureSet } from './proceduralTextures';

function createRng(seed: number): () => number {
  let a = (seed >>> 0) || 133742;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2dSeed(ix: number, iz: number, seed: number): number {
  let n = (ix * 374761393 + iz * 668265263) ^ (seed | 0);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n & 0x7fffffff) >>> 0) / 2147483647;
}

function valueNoiseSeed(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2dSeed(ix, iz, seed);
  const b = hash2dSeed(ix + 1, iz, seed);
  const c = hash2dSeed(ix, iz + 1, seed);
  const d = hash2dSeed(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export interface WallAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface EnterableBuilding {
  id: string;
  name: string;
  isInhabited: boolean;
  remodeled: boolean;
  cx: number;
  cz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  wallBoxes: WallAABB[];
  boardedPlank?: THREE.Mesh;
  windowMat?: THREE.MeshStandardMaterial;
  stoveGrateMat?: THREE.MeshStandardMaterial;
  interiorLight?: THREE.PointLight;
}

export interface DynamicFlickerLight {
  light: THREE.PointLight;
  baseIntensity: number;
  bulbMat?: THREE.MeshStandardMaterial;
  seed: number;
}

export interface PassObstacle {
  x: number;
  z: number;
  radius: number;
  mesh: THREE.Object3D;
}

export interface DrivableTruckRig {
  state: RustedTruckState;
  group: THREE.Group;
  headlight: THREE.SpotLight;
  headlightBulbMat: THREE.MeshStandardMaterial;
}

export interface SeededMountainProfile {
  seed: number;
  difficulty: GameDifficulty;
  offsetX: number;
  offsetZ: number;
  passAngle: number;
  landmarks: GeneratedLandmark[];
}

export interface WorldBuildResult {
  profile: SeededMountainProfile;
  worldGroup: THREE.Group;
  buildings: EnterableBuilding[];
  solidObstacles: WallAABB[];
  circleObstacles: CircleCollider[];
  flickerLights: DynamicFlickerLight[];
  smokeEmitters: THREE.Vector3[];
  generatorPos: THREE.Vector3;
  towerPos: THREE.Vector3;
  rescueTower: {
    group: THREE.Group;
    beaconLight: THREE.PointLight;
    beaconBulbMat: THREE.MeshStandardMaterial;
  };
  helicopter?: {
    group: THREE.Group;
    pos: THREE.Vector3;
    mainRotor: THREE.Group;
    tailRotor: THREE.Group;
    strobeLight: THREE.PointLight;
  };
  trucks: DrivableTruckRig[];
  truckParts: TruckPartItem[];
  passStartPos?: THREE.Vector3;
  passExitPos?: THREE.Vector3;
  passObstacles: PassObstacle[];
  npcs: NPCCharacter[];
  initialClues: ClueItem[];
  initialGarments: GarmentItem[];
  initialCrates: ResourceCrateItem[];
}

export function createSeededProfile(
  seed: number,
  difficulty: GameDifficulty = 'hardcore'
): SeededMountainProfile {
  const rng = createRng(seed);
  const offsetX = (rng() - 0.5) * 600;
  const offsetZ = (rng() - 0.5) * 600;

  // Generación radial 360° no lineal: cada partida coloca los pueblos y el objetivo de salida en ángulos distintos
  const specs: Array<{
    id: string;
    name: string;
    kind: GeneratedLandmark['kind'];
    minR: number;
    maxR: number;
    sector: number;
  }> = [
    { id: 'ranger', name: 'Cabaña del Guardabosques', kind: 'abandoned', minR: 30, maxR: 46, sector: 0 },
    { id: 'store', name: 'Almacén El Pino (Tienda)', kind: 'store', minR: 46, maxR: 72, sector: 1 },
    { id: 'refuge-south', name: 'Refugio Valle de San Elías', kind: 'inhabited', minR: 60, maxR: 88, sector: 2 },
    { id: 'abandoned-hamlet', name: 'Aldea Paso del Cuervo', kind: 'abandoned', minR: 68, maxR: 102, sector: 3 },
    { id: 'refuge-north', name: 'Campamento del Generador', kind: 'inhabited', minR: 80, maxR: 112, sector: 4 },
    { id: 'overlook', name: 'Mirador del Siniestro', kind: 'overlook', minR: 42, maxR: 74, sector: 5 },
    {
      id: 'tower',
      name: difficulty === 'hardcore' ? 'Helicóptero de Evacuación' : 'Desfiladero de Salida (Camioneta)',
      kind: difficulty === 'hardcore' ? 'helicopter' : 'pass',
      minR: difficulty === 'hardcore' ? 116 : 110,
      maxR: difficulty === 'hardcore' ? 142 : 122,
      sector: 6,
    },
  ];

  const basePhase = rng() * Math.PI * 2;
  let passAngle = basePhase + (6 / specs.length) * Math.PI * 2;
  const landmarks: GeneratedLandmark[] = specs.map((sp) => {
    const ang = basePhase + (sp.sector / specs.length) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    if (sp.id === 'tower') passAngle = ang;
    const dist = sp.minR + rng() * (sp.maxR - sp.minR);
    return {
      id: sp.id,
      name: sp.name,
      kind: sp.kind,
      x: Math.round(Math.cos(ang) * dist * 10) / 10,
      z: Math.round(Math.sin(ang) * dist * 10) / 10,
    };
  });

  return { seed, difficulty, offsetX, offsetZ, passAngle, landmarks };
}

export function sampleMountainHeightSeeded(
  profile: SeededMountainProfile,
  wx: number,
  wz: number
): number {
  const sx = wx + profile.offsetX;
  const sz = wz + profile.offsetZ;

  const ridge = valueNoiseSeed(sx * 0.014, sz * 0.014, profile.seed) * 20.0;
  const hills = valueNoiseSeed(sx * 0.048, sz * 0.048, profile.seed ^ 0x9e3779b9) * 5.2;
  const drift = valueNoiseSeed(sx * 0.16, sz * 0.16, profile.seed ^ 0x517cc1b7) * 0.85;

  // Elevación suave en los confines exteriores de la cordillera
  const radialDist = Math.hypot(wx, wz);
  const outerRim = Math.pow(Math.max(0, (radialDist - 155) / 45), 2) * 18.0;

  let h = ridge + hills + drift + outerRim;

  // Meseta nivelada en el spawn (0, 0) y en cada asentamiento generado
  const spawnW = Math.exp(-(wx * wx + wz * wz) / 64);
  const spawnBase = valueNoiseSeed(profile.offsetX * 0.014, profile.offsetZ * 0.014, profile.seed) * 20.0 + 2.0;
  h = THREE.MathUtils.lerp(h, spawnBase, spawnW * 0.9);

  for (const lm of profile.landmarks) {
    const dx = wx - lm.x;
    const dz = wz - lm.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 260) {
      const target =
        valueNoiseSeed((lm.x + profile.offsetX) * 0.014, (lm.z + profile.offsetZ) * 0.014, profile.seed) *
          20.0 +
        2.5;
      const w = Math.exp(-d2 / 72);
      h = THREE.MathUtils.lerp(h, target, w * 0.92);
    }
  }

  // Corredor plano para el Desfiladero de Salida en modo Relaxed
  if (profile.difficulty === 'relaxed') {
    const dirX = Math.cos(profile.passAngle);
    const dirZ = Math.sin(profile.passAngle);
    const proj = wx * dirX + wz * dirZ;
    const perp = Math.abs(-wx * dirZ + wz * dirX);
    if (proj > 95 && perp < 14) {
      const passTarget =
        valueNoiseSeed(
          (dirX * 110 + profile.offsetX) * 0.014,
          (dirZ * 110 + profile.offsetZ) * 0.014,
          profile.seed
        ) *
          20.0 +
        2.5;
      const centerWeight = Math.max(0, 1 - perp / 9.5);
      const bankRaise = perp > 6.5 ? (perp - 6.5) * 1.4 : 0;
      h = THREE.MathUtils.lerp(h, passTarget + bankRaise, centerWeight * 0.92);
    }
  }

  return h;
}

export function queryGroundSurface(
  profile: SeededMountainProfile,
  wx: number,
  wz: number,
  buildings: EnterableBuilding[]
): {
  y: number;
  surface: GroundSurfaceType;
  indoors: boolean;
  inWarmRefuge: boolean;
  zoneName: string;
} {
  for (const b of buildings) {
    if (wx >= b.minX && wx <= b.maxX && wz >= b.minZ && wz <= b.maxZ) {
      return {
        y: b.floorY,
        surface: 'wood',
        indoors: true,
        inWarmRefuge: b.isInhabited,
        zoneName: b.name,
      };
    }
  }

  const groundY = sampleMountainHeightSeeded(profile, wx, wz);
  let nearestName = 'Cordillera Salvaje';
  let minD = 32;
  for (const lm of profile.landmarks) {
    const d = Math.hypot(wx - lm.x, wz - lm.z);
    if (d < minD) {
      minD = d;
      nearestName = lm.name;
    }
  }

  return {
    y: groundY,
    surface: minD < 14 ? 'road' : 'snow',
    indoors: false,
    inWarmRefuge: false,
    zoneName: nearestName,
  };
}

function createMountainTerrain(
  profile: SeededMountainProfile,
  tex: MaterialTextureSet
): THREE.Mesh {
  const size = 380;
  const segs = 176;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, sampleMountainHeightSeeded(profile, x, z));
  }
  geo.computeVertexNormals();
  geo.computeTangents();

  const normals = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ny = normals.getY(i);
    const rockFactor = THREE.MathUtils.smoothstep(0.84 - ny, 0.0, 0.25);

    let r = 0.82;
    let g = 0.87;
    let b = 0.94;

    r = THREE.MathUtils.lerp(r, 0.2, rockFactor);
    g = THREE.MathUtils.lerp(g, 0.23, rockFactor);
    b = THREE.MathUtils.lerp(b, 0.28, rockFactor);

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    map: tex.snowAlbedo,
    normalMap: tex.snowNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: tex.snowRoughness,
    roughness: 0.78,
    metalness: 0.04,
    vertexColors: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function displaceBoughGeometry(
  geo: THREE.BufferGeometry,
  seedOffset: number,
  droop: number
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = nonIdx.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rad = Math.sqrt(x * x + z * z);
    const branchWave =
      Math.sin(ang * 7 + seedOffset) * 0.16 * rad + Math.cos(ang * 11 - seedOffset) * 0.08 * rad;
    const radialScale = 1 + branchWave;
    pos.setXYZ(
      i,
      x * radialScale,
      y - rad * droop * (0.6 + 0.4 * Math.sin(ang * 5)),
      z * radialScale
    );
  }
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function createPineForest(
  profile: SeededMountainProfile,
  tex: MaterialTextureSet,
  circleObstacles: CircleCollider[]
): THREE.Group {
  const forestGroup = new THREE.Group();
  const rng = createRng(profile.seed ^ 0xa1b2c3d4);

  const trunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.11, 0.24, 3.8, 8).toNonIndexed();
  mainTrunk.translate(0, 1.9, 0);
  trunkParts.push(mainTrunk);
  const rootFlare = new THREE.CylinderGeometry(0.22, 0.36, 0.55, 7).toNonIndexed();
  rootFlare.translate(0, 0.27, 0);
  trunkParts.push(rootFlare);

  const trunkGeo = mergeGeometries(trunkParts);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: tex.barkAlbedo,
    normalMap: tex.barkNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.92,
  });

  const boughParts: THREE.BufferGeometry[] = [];
  const tiers = [
    { r: 1.65, h: 1.75, y: 2.35, seed: 1.2, droop: 0.22 },
    { r: 1.3, h: 1.6, y: 3.4, seed: 2.7, droop: 0.2 },
    { r: 0.96, h: 1.45, y: 4.4, seed: 4.1, droop: 0.17 },
    { r: 0.58, h: 1.25, y: 5.3, seed: 5.8, droop: 0.12 },
  ];
  for (const t of tiers) {
    const c = new THREE.ConeGeometry(t.r, t.h, 11, 2);
    c.translate(0, t.y, 0);
    boughParts.push(displaceBoughGeometry(c, t.seed, t.droop));
    c.dispose();
  }
  const boughGeo = mergeGeometries(boughParts);
  const boughMat = new THREE.MeshStandardMaterial({
    color: 0x101c15,
    roughness: 0.9,
    flatShading: true,
  });

  const snowCapParts: THREE.BufferGeometry[] = [];
  for (const t of tiers.slice(1)) {
    const sc = new THREE.ConeGeometry(t.r * 0.78, t.h * 0.42, 9, 1);
    sc.translate(0, t.y + t.h * 0.18, 0);
    snowCapParts.push(displaceBoughGeometry(sc, t.seed + 0.5, 0.08));
    sc.dispose();
  }
  const snowCapGeo = mergeGeometries(snowCapParts);
  const snowCapMat = new THREE.MeshStandardMaterial({
    map: tex.snowAlbedo,
    normalMap: tex.snowNormal,
    color: 0xcbd8e8,
    roughness: 0.7,
  });

  const placements: Array<{ x: number; z: number; scale: number; rotY: number; tilt: number }> = [];
  const passDirX = Math.cos(profile.passAngle);
  const passDirZ = Math.sin(profile.passAngle);
  for (let i = 0; i < 680; i++) {
    const rx = (rng() - 0.5) * 330;
    const rz = (rng() - 0.5) * 330;
    if (Math.hypot(rx, rz) < 10) continue;
    if (profile.landmarks.some((lm) => Math.hypot(rx - lm.x, rz - lm.z) < 14.5)) continue;
    if (profile.difficulty === 'relaxed') {
      const proj = rx * passDirX + rz * passDirZ;
      const perp = Math.abs(-rx * passDirZ + rz * passDirX);
      if (proj > 95 && perp < 11.5) continue;
    }
    placements.push({
      x: rx,
      z: rz,
      scale: 0.85 + rng() * 0.62,
      rotY: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.06,
    });
  }

  const count = placements.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const boughInst = new THREE.InstancedMesh(boughGeo, boughMat, count);
  const capInst = new THREE.InstancedMesh(snowCapGeo, snowCapMat, count);

  trunkInst.castShadow = true;
  boughInst.castShadow = true;
  boughInst.receiveShadow = true;
  capInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  placements.forEach((p, idx) => {
    const y = sampleMountainHeightSeeded(profile, p.x, p.z) - 0.1;
    dummy.position.set(p.x, y, p.z);
    dummy.rotation.set(p.tilt, p.rotY, p.tilt * 0.6);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    boughInst.setMatrixAt(idx, dummy.matrix);
    capInst.setMatrixAt(idx, dummy.matrix);

    circleObstacles.push({ x: p.x, z: p.z, radius: 0.34 * p.scale });

    const shade = 0.8 + (idx % 5) * 0.06;
    tint.setRGB(0.07 * shade, 0.14 * shade, 0.10 * shade);
    boughInst.setColorAt(idx, tint);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  boughInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  if (boughInst.instanceColor) boughInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  boughInst.computeBoundingSphere();
  capInst.computeBoundingSphere();

  forestGroup.add(trunkInst, boughInst, capInst);
  return forestGroup;
}

function createGraniteOutcrops(
  profile: SeededMountainProfile,
  tex: MaterialTextureSet,
  circleObstacles: CircleCollider[]
): THREE.InstancedMesh {
  const rng = createRng(profile.seed ^ 0x4f3e2d1c);
  const baseGeo = new THREE.IcosahedronGeometry(1.15, 2).toNonIndexed();
  const pos = baseGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.76 + 0.42 * Math.sin(x * 2.3 + y * 1.9) * Math.cos(z * 2.7);
    pos.setXYZ(i, x * n, y * n * 0.72, z * n);
  }
  baseGeo.computeVertexNormals();
  baseGeo.computeTangents();

  const mat = new THREE.MeshStandardMaterial({
    map: tex.rockAlbedo,
    normalMap: tex.rockNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.9,
    metalness: 0.06,
    flatShading: true,
  });

  const placements: Array<{ x: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [];
  for (let i = 0; i < 160; i++) {
    const x = (rng() - 0.5) * 320;
    const z = (rng() - 0.5) * 320;
    if (Math.hypot(x, z) < 9) continue;
    if (profile.landmarks.some((lm) => Math.hypot(x - lm.x, z - lm.z) < 11)) continue;
    placements.push({
      x,
      z,
      sx: 0.7 + rng() * 1.9,
      sy: 0.5 + rng() * 1.3,
      sz: 0.7 + rng() * 1.9,
      ry: rng() * Math.PI * 2,
    });
  }

  const inst = new THREE.InstancedMesh(baseGeo, mat, placements.length);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  placements.forEach((p, idx) => {
    const y = sampleMountainHeightSeeded(profile, p.x, p.z) + p.sy * 0.15;
    dummy.position.set(p.x, y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
    circleObstacles.push({ x: p.x, z: p.z, radius: Math.max(p.sx, p.sz) * 0.72 });
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

function createWoodStove(
  tex: MaterialTextureSet,
  lit: boolean
): { group: THREE.Group; grateMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({
    map: tex.rustAlbedo,
    normalMap: tex.rustNormal,
    roughness: 0.55,
    metalness: 0.78,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.74, 0.62), iron);
  body.position.y = 0.52;
  body.castShadow = true;
  g.add(body);

  [[-0.26, -0.24], [0.26, -0.24], [-0.26, 0.24], [0.26, 0.24]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.2, 6), iron);
    leg.position.set(lx, 0.1, lz);
    g.add(leg);
  });

  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 2.2, 10), iron);
  pipe.position.set(0, 1.98, -0.1);
  g.add(pipe);

  const grateMat = new THREE.MeshStandardMaterial({
    color: lit ? 0x3b1208 : 0x181a1d,
    emissive: lit ? 0xff5a1f : 0x000000,
    emissiveIntensity: lit ? 2.0 : 0,
    roughness: 0.5,
  });
  const grate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.03), grateMat);
  grate.position.set(0, 0.5, 0.31);
  g.add(grate);
  return { group: g, grateMat };
}

function createCashRegister(tex: MaterialTextureSet): THREE.Group {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0x9b793e, roughness: 0.36, metalness: 0.85 });
  const darkIron = new THREE.MeshStandardMaterial({ map: tex.rustAlbedo, roughness: 0.52, metalness: 0.72 });
  const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.4), darkIron);
  drawer.position.y = 0.07;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.32), brass);
  upper.position.set(0, 0.25, -0.02);
  const topFlag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.02), brass);
  topFlag.position.set(0, 0.44, -0.04);
  g.add(drawer, upper, topFlag);
  return g;
}

function createShelfWithCans(tex: MaterialTextureSet): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodAlbedo, normalMap: tex.woodNormal, roughness: 0.9 });
  const canMat = new THREE.MeshStandardMaterial({ map: tex.rustAlbedo, roughness: 0.48, metalness: 0.72 });
  [-0.78, 0.78].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 0.42), wood);
    post.position.set(px, 0.95, 0);
    g.add(post);
  });
  [0.25, 0.82, 1.38, 1.85].forEach((py, rowIdx) => {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.05, 0.42), wood);
    plank.position.set(0, py, 0);
    g.add(plank);
    if (rowIdx < 3) {
      for (let c = 0; c < 4; c++) {
        if ((rowIdx + c) % 3 === 1) continue;
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.16, 10), canMat);
        can.position.set(-0.5 + c * 0.32, py + 0.105, c % 2 === 0 ? 0.06 : -0.06);
        g.add(can);
      }
    }
  });
  return g;
}

function createUnmadeBed(tex: MaterialTextureSet): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tex.woodAlbedo, roughness: 0.88 });
  const mattressMat = new THREE.MeshStandardMaterial({ color: 0x7b786f, roughness: 0.94 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x3b2a26, roughness: 0.92 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 2.05), wood);
  frame.position.y = 0.22;
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 0.08), wood);
  headboard.position.set(0, 0.46, -0.98);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.18, 1.92), mattressMat);
  mattress.position.y = 0.46;
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.09, 1.18), blanketMat);
  blanket.position.set(0.03, 0.56, 0.28);
  blanket.rotation.y = 0.08;
  g.add(frame, headboard, mattress, blanket);
  return g;
}

function createDrivableRustedTruck(tex: MaterialTextureSet): {
  group: THREE.Group;
  headlight: THREE.SpotLight;
  headlightBulbMat: THREE.MeshStandardMaterial;
} {
  const truck = new THREE.Group();
  const rust = new THREE.MeshStandardMaterial({
    map: tex.rustAlbedo,
    normalMap: tex.rustNormal,
    roughness: 0.75,
    metalness: 0.64,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x223344,
    roughness: 0.25,
    metalness: 0.2,
    transparent: true,
    opacity: 0.62,
  });
  const snowMat = new THREE.MeshStandardMaterial({ map: tex.snowAlbedo, color: 0xcbd8e8, roughness: 0.72 });

  // Chasis y caja trasera de camioneta
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.56, 4.45), rust);
  chassis.position.set(0, 0.62, 0);
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 1.95), rust);
  bedFloor.position.set(0, 0.92, 1.18);
  const bedSideL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 1.95), rust);
  bedSideL.position.set(-0.9, 1.15, 1.18);
  const bedSideR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 1.95), rust);
  bedSideR.position.set(0.9, 1.15, 1.18);

  // Cabina, parabrisas y capó hacia -Z
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.84, 1.0, 1.4), rust);
  cab.position.set(0, 1.38, -0.25);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.56, 0.08), glassMat);
  windshield.position.set(0, 1.48, -0.96);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.38, 1.25), rust);
  hood.position.set(0, 1.05, -1.55);
  const snowCab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 1.32), snowMat);
  snowCab.position.set(0, 1.94, -0.25);
  truck.add(chassis, bedFloor, bedSideL, bedSideR, cab, windshield, hood, snowCab);

  // Faros delanteros (se encienden al reparar la camioneta)
  const headlightBulbMat = new THREE.MeshStandardMaterial({
    color: 0x3b3528,
    emissive: 0xffd28a,
    emissiveIntensity: 0,
    roughness: 0.25,
  });
  [-0.65, 0.65].forEach((hx) => {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10), headlightBulbMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(hx, 0.98, -2.18);
    truck.add(lamp);
  });

  const headlight = new THREE.SpotLight(0xffe5b4, 0, 42, 0.54, 0.65, 1.35);
  headlight.position.set(0, 1.1, -2.2);
  headlight.target.position.set(0, 0.6, -16);
  truck.add(headlight, headlight.target);

  [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.35], [0.95, 1.35]].forEach(([wx, wz]) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, 0.42, wz);
    truck.add(tire);
  });
  return { group: truck, headlight, headlightBulbMat };
}

function createRescueHelicopter(tex: MaterialTextureSet): {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  strobeLight: THREE.PointLight;
} {
  const heli = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    map: tex.rustAlbedo,
    color: 0x993524,
    roughness: 0.45,
    metalness: 0.52,
  });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.5, metalness: 0.78 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3b5978,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.7,
  });

  // Fuselaje principal
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.75, 4.4), hullMat);
  body.position.set(0, 1.45, 0);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.25, 1.4), glassMat);
  nose.position.set(0, 1.35, -2.55);
  const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 4.2), hullMat);
  tailBoom.position.set(0, 1.75, 4.1);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 0.9), hullMat);
  tailFin.position.set(0, 2.35, 6.0);
  heli.add(body, nose, tailBoom, tailFin);

  // Patines de aterrizaje
  [-0.95, 0.95].forEach((sx) => {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), darkMetal);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.12, -0.2);
    const strutF = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), darkMetal);
    strutF.position.set(sx, 0.42, -1.1);
    const strutB = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), darkMetal);
    strutB.position.set(sx, 0.42, 0.9);
    heli.add(skid, strutF, strutB);
  });

  // Rotor principal
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.55, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.45, 10), darkMetal);
  mainRotor.add(hub);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 4.2), darkMetal);
    blade.rotation.y = (i * Math.PI) / 2;
    blade.position.set(Math.sin(blade.rotation.y) * 2.1, 0.14, Math.cos(blade.rotation.y) * 2.1);
    mainRotor.add(blade);
  }
  heli.add(mainRotor);

  // Rotor de cola
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.24, 2.65, 6.0);
  const tb1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.3, 0.14), darkMetal);
  const tb2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 1.3), darkMetal);
  tailRotor.add(tb1, tb2);
  heli.add(tailRotor);

  const strobeLight = new THREE.PointLight(0xff5232, 9, 24, 1.5);
  strobeLight.position.set(0, 3.1, 0);
  heli.add(strobeLight);

  return { group: heli, mainRotor, tailRotor, strobeLight };
}

export function createTruckPartMesh(): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x7a8594, roughness: 0.38, metalness: 0.85 });
  const copper = new THREE.MeshStandardMaterial({
    color: 0xd97d36,
    emissive: 0x5c2c0a,
    emissiveIntensity: 0.4,
    roughness: 0.35,
    metalness: 0.72,
  });
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 0.36), metal);
  const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.38, 12), copper);
  coil.rotation.z = Math.PI / 2;
  coil.position.set(0, 0.22, 0);
  g.add(block, coil);
  return g;
}

function buildEnterableBuilding(opts: {
  id: string;
  name: string;
  profile: SeededMountainProfile;
  cx: number;
  cz: number;
  w: number;
  d: number;
  doorSide: 'east' | 'west';
  isInhabited: boolean;
  tex: MaterialTextureSet;
  isStore?: boolean;
}): {
  group: THREE.Group;
  record: EnterableBuilding;
  light?: THREE.PointLight;
  smokePos?: THREE.Vector3;
} {
  const { id, name, profile, cx, cz, w, d, doorSide, isInhabited, tex, isStore } = opts;
  const groundY = sampleMountainHeightSeeded(profile, cx, cz);
  const floorY = groundY + 0.28;
  const h = 3.1;
  const wt = 0.24;

  const group = new THREE.Group();
  group.position.set(cx, groundY, cz);

  const woodMat = new THREE.MeshStandardMaterial({
    map: tex.woodAlbedo,
    normalMap: tex.woodNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.88,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: tex.floorWoodAlbedo,
    normalMap: tex.floorWoodNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.85,
  });
  const stoneMat = new THREE.MeshStandardMaterial({ map: tex.rockAlbedo, normalMap: tex.rockNormal, roughness: 0.92 });
  const snowMat = new THREE.MeshStandardMaterial({ map: tex.snowAlbedo, color: 0xcbd8e8, roughness: 0.72 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.3, d + 0.3), stoneMat);
  plinth.position.y = 0.14;
  group.add(plinth);

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.08, d - 0.1), floorMat);
  floorMesh.position.y = 0.28;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const porchX = doorSide === 'west' ? -w / 2 - 0.85 : w / 2 + 0.85;
  const porch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.28, 3.2), woodMat);
  porch.position.set(porchX, 0.16, 0);
  group.add(porch);

  const wallBoxes: WallAABB[] = [];
  const addWall = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, addAABB = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), woodMat);
    m.position.set(lx, ly, lz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (addAABB) {
      wallBoxes.push({
        minX: cx + lx - sx / 2 - 0.04,
        maxX: cx + lx + sx / 2 + 0.04,
        minZ: cz + lz - sz / 2 - 0.04,
        maxZ: cz + lz + sz / 2 + 0.04,
      });
    }
  };

  addWall(0, 0.28 + h / 2, -d / 2 + wt / 2, w, h, wt);
  addWall(0, 0.28 + h / 2, d / 2 - wt / 2, w, h, wt);

  const backX = doorSide === 'west' ? w / 2 - wt / 2 : -w / 2 + wt / 2;
  addWall(backX, 0.28 + h / 2, 0, wt, h, d - wt * 2);

  const frontX = doorSide === 'west' ? -w / 2 + wt / 2 : w / 2 - wt / 2;
  const segLen = (d - 1.9) / 2;
  addWall(frontX, 0.28 + h / 2, -d / 2 + segLen / 2, wt, h, segLen);
  addWall(frontX, 0.28 + h / 2, d / 2 - segLen / 2, wt, h, segLen);
  addWall(frontX, 0.28 + 2.65, 0, wt, 0.9, 1.9, false);

  const winMat = new THREE.MeshStandardMaterial({
    color: isInhabited ? 0x3b2818 : 0x10151c,
    emissive: isInhabited ? 0xff8a30 : 0x000000,
    emissiveIntensity: isInhabited ? 1.15 : 0,
    roughness: isInhabited ? 0.25 : 0.4,
  });
  const winPane = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 0.08), winMat);
  winPane.position.set(0, 1.85, d / 2 + 0.02);
  group.add(winPane);

  let boardedPlank: THREE.Mesh | undefined;
  if (!isInhabited) {
    boardedPlank = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.06), woodMat);
    boardedPlank.position.set(0, 1.95, d / 2 + 0.08);
    boardedPlank.rotation.z = 0.24;
    group.add(boardedPlank);
  }

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w / 2 - 0.45, 0);
  roofShape.lineTo(0, 1.75);
  roofShape.lineTo(w / 2 + 0.45, 0);
  roofShape.lineTo(w / 2 + 0.2, -0.2);
  roofShape.lineTo(0, 1.45);
  roofShape.lineTo(-w / 2 - 0.2, -0.2);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 0.7, bevelEnabled: false });
  roofGeo.translate(0, 0.28 + h, -(d + 0.7) / 2);
  const roof = new THREE.Mesh(roofGeo, woodMat);
  roof.castShadow = true;
  group.add(roof);

  const snowShape = new THREE.Shape();
  snowShape.moveTo(-w / 2 - 0.4, 0.05);
  snowShape.lineTo(0, 1.82);
  snowShape.lineTo(w / 2 + 0.4, 0.05);
  snowShape.lineTo(w / 2 + 0.25, 0.22);
  snowShape.lineTo(0, 1.98);
  snowShape.lineTo(-w / 2 - 0.25, 0.22);
  snowShape.closePath();
  const snowRoofGeo = new THREE.ExtrudeGeometry(snowShape, { depth: d + 0.6, bevelEnabled: false });
  snowRoofGeo.translate(0, 0.28 + h, -(d + 0.6) / 2);
  const snowRoof = new THREE.Mesh(snowRoofGeo, snowMat);
  group.add(snowRoof);

  const stoveX = doorSide === 'west' ? w / 2 - 0.95 : -w / 2 + 0.95;
  const stoveZ = -d / 2 + 1.0;
  const stove = createWoodStove(tex, isInhabited);
  stove.group.position.set(stoveX, 0.32, stoveZ);
  group.add(stove.group);
  wallBoxes.push({
    minX: cx + stoveX - 0.36,
    maxX: cx + stoveX + 0.36,
    minZ: cz + stoveZ - 0.34,
    maxZ: cz + stoveZ + 0.34,
  });

  const wallMap = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 0.95),
    new THREE.MeshStandardMaterial({ map: tex.paperMapTex, roughness: 0.85 })
  );
  wallMap.position.set(0, 1.82, -d / 2 + wt + 0.04);
  group.add(wallMap);

  if (isStore) {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.92, 3.6), woodMat);
    counter.position.set(-1.2, 0.78, -0.8);
    group.add(counter);
    wallBoxes.push({ minX: cx - 1.75, maxX: cx - 0.65, minZ: cz - 2.6, maxZ: cz + 1.0 });

    const reg = createCashRegister(tex);
    reg.position.set(-1.15, 1.24, -1.6);
    reg.rotation.y = Math.PI / 2;
    group.add(reg);

    const shelf1 = createShelfWithCans(tex);
    shelf1.position.set(0.6, 0.32, -d / 2 + 0.58);
    group.add(shelf1);
    wallBoxes.push({ minX: cx - 0.22, maxX: cx + 1.42, minZ: cz - d / 2 + 0.36, maxZ: cz - d / 2 + 0.8 });
  } else {
    const bedX = doorSide === 'west' ? w / 2 - 1.15 : -w / 2 + 1.15;
    const bedZ = d / 2 - 1.45;
    const bed = createUnmadeBed(tex);
    bed.position.set(bedX, 0.32, bedZ);
    group.add(bed);
    wallBoxes.push({ minX: cx + bedX - 0.58, maxX: cx + bedX + 0.58, minZ: cz + bedZ - 1.02, maxZ: cz + bedZ + 1.02 });

    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.78, 0.8), woodMat);
    desk.position.set(0, 0.71, -d / 2 + 0.75);
    group.add(desk);
    wallBoxes.push({ minX: cx - 0.75, maxX: cx + 0.75, minZ: cz - d / 2 + 0.35, maxZ: cz - d / 2 + 1.15 });
  }

  const interiorLight = new THREE.PointLight(0xff9442, isInhabited ? 8.5 : 0, 18, 1.6);
  interiorLight.position.set(0, 2.48, 0);
  group.add(interiorLight);

  let smokePos: THREE.Vector3 | undefined;
  if (isInhabited) {
    smokePos = new THREE.Vector3(
      cx + (doorSide === 'west' ? w / 2 - 0.95 : -w / 2 + 0.95),
      groundY + 0.28 + h + 1.5,
      cz - d / 2 + 1.0
    );
  }

  return {
    group,
    record: {
      id,
      name,
      isInhabited,
      remodeled: isInhabited,
      cx,
      cz,
      minX: cx - w / 2 + wt,
      maxX: cx + w / 2 - wt,
      minZ: cz - d / 2 + wt,
      maxZ: cz + d / 2 - wt,
      floorY,
      wallBoxes,
      boardedPlank,
      windowMat: winMat,
      stoveGrateMat: stove.grateMat,
      interiorLight,
    },
    light: undefined,
    smokePos,
  };
}

export function remodelAbandonedBuilding(b: EnterableBuilding): boolean {
  if (b.isInhabited || b.remodeled) return false;
  b.isInhabited = true;
  b.remodeled = true;
  if (b.boardedPlank) b.boardedPlank.visible = false;
  if (b.windowMat) {
    b.windowMat.color.setHex(0x3b2818);
    b.windowMat.emissive.setHex(0xff8a30);
    b.windowMat.emissiveIntensity = 1.15;
  }
  if (b.stoveGrateMat) {
    b.stoveGrateMat.color.setHex(0x3b1208);
    b.stoveGrateMat.emissive.setHex(0xff5a1f);
    b.stoveGrateMat.emissiveIntensity = 2.0;
  }
  if (b.interiorLight) {
    b.interiorLight.intensity = 8.5;
  }
  return true;
}

function createNPCFigure(npc: NPCCharacter, groundY: number, isWarm: boolean): THREE.Group {
  const g = new THREE.Group();
  g.position.set(npc.worldPos[0], groundY, npc.worldPos[2]);
  g.rotation.y = npc.yaw;

  const coatMat = new THREE.MeshStandardMaterial({ color: isWarm ? 0x733524 : 0x2a3c4a, roughness: 0.86 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1d2229, roughness: 0.9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc29b82, roughness: 0.72 });

  [-0.11, 0.11].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.82, 8), pantsMat);
    leg.position.set(lx, 0.41, 0);
    g.add(leg);
  });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.78, 10), coatMat);
  torso.position.y = 1.15;
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), coatMat);
  hood.position.set(0, 1.66, -0.03);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 10), skinMat);
  head.position.set(0, 1.65, 0.03);
  g.add(torso, hood, head);
  return g;
}

export function createSurvivorAvatar(platform: 'web' | 'psvita'): {
  group: THREE.Group;
  beamMesh: THREE.Mesh;
  spotLight: THREE.PointLight;
} {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({
    color: platform === 'psvita' ? 0x2a6f97 : 0xb55d28,
    roughness: 0.8,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1c2128, roughness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd4b29a, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.82, 10), coatMat);
  torso.position.y = 1.12;
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.78, 8), pantsMat);
  legs.position.y = 0.4;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), headMat);
  head.position.y = 1.66;

  // Haz de linterna visible desde lejos en la oscuridad
  const coneGeo = new THREE.ConeGeometry(1.4, 7.0, 16, 1, true);
  coneGeo.translate(0, -3.5, 0);
  coneGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe0b2,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.Mesh(coneGeo, beamMat);
  beamMesh.position.set(0.22, 1.38, -0.2);

  const spotLight = new THREE.PointLight(0xffdca8, 4.5, 9, 1.6);
  spotLight.position.set(0, 1.45, -0.7);

  g.add(torso, legs, head, beamMesh, spotLight);
  return { group: g, beamMesh, spotLight };
}

export function createCampfireMesh(tex: MaterialTextureSet): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ map: tex.rockAlbedo, roughness: 0.92 });
  const logMat = new THREE.MeshStandardMaterial({ map: tex.barkAlbedo, roughness: 0.9 });

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), stoneMat);
    stone.position.set(Math.cos(a) * 0.45, 0.08, Math.sin(a) * 0.45);
    g.add(stone);
  }
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.75, 7), logMat);
    log.position.set(0, 0.14, 0);
    log.rotation.z = Math.PI / 2 - 0.25;
    log.rotation.y = (i / 4) * Math.PI;
    g.add(log);
  }

  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xff5412,
      emissive: 0xff6b1a,
      emissiveIntensity: 2.4,
      roughness: 0.4,
    })
  );
  ember.scale.set(1.2, 0.55, 1.2);
  ember.position.y = 0.12;
  g.add(ember);

  const fireLight = new THREE.PointLight(0xff7b29, 14, 16, 1.5);
  fireLight.position.set(0, 0.85, 0);
  fireLight.name = 'campfire_light';
  g.add(fireLight);

  return g;
}

export function createModularShelterMesh(level: 1 | 2 | 3, tex: MaterialTextureSet): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    map: tex.woodAlbedo,
    normalMap: tex.woodNormal,
    roughness: 0.88,
  });
  const snowMat = new THREE.MeshStandardMaterial({ map: tex.snowAlbedo, color: 0xcbd8e8, roughness: 0.7 });

  // Nivel 1: Refugio básico inclinado (3 paredes + techo)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 3.4), woodMat);
  floor.position.y = 0.07;
  g.add(floor);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 0.18), woodMat);
  backWall.position.set(0, 1.15, -1.6);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 3.2), woodMat);
  leftWall.position.set(-1.6, 1.15, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 3.2), woodMat);
  rightWall.position.set(1.6, 1.15, 0);
  g.add(backWall, leftWall, rightWall);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 3.8), woodMat);
  roof.position.set(0, 2.38, 0);
  roof.rotation.x = level === 1 ? 0.16 : 0.0;
  const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 3.6), snowMat);
  roofSnow.position.set(0, 2.5, 0);
  roofSnow.rotation.x = roof.rotation.x;
  g.add(roof, roofSnow);

  // Nivel 2: Pared frontal con vano de puerta reforzado
  if (level >= 2) {
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.2, 0.18), woodMat);
    frontL.position.set(-1.15, 1.15, 1.6);
    const frontR = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.2, 0.18), woodMat);
    frontR.position.set(1.15, 1.15, 1.6);
    g.add(frontL, frontR);
  }

  // Nivel 3: Remodelación térmica con estufa interior encendida y luz cálida
  if (level >= 3) {
    const stove = createWoodStove(tex, true);
    stove.group.position.set(-0.95, 0.14, -0.95);
    g.add(stove.group);

    const warmLight = new THREE.PointLight(0xff9238, 9, 12, 1.5);
    warmLight.position.set(0, 1.9, 0);
    g.add(warmLight);
  }

  return g;
}

export function createGarmentPropMesh(): THREE.Group {
  const g = new THREE.Group();
  const woolMat = new THREE.MeshStandardMaterial({ color: 0x993d28, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.42), woolMat);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.05, 8, 16), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.1, -0.06);
  g.add(base, collar);
  return g;
}

function createRescueTower(
  profile: SeededMountainProfile,
  tx: number,
  tz: number,
  tex: MaterialTextureSet
): {
  group: THREE.Group;
  beaconLight: THREE.PointLight;
  beaconBulbMat: THREE.MeshStandardMaterial;
} {
  const tower = new THREE.Group();
  const ty = sampleMountainHeightSeeded(profile, tx, tz);
  tower.position.set(tx, ty, tz);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.84 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.55, metalness: 0.72 });
  const snowMat = new THREE.MeshStandardMaterial({ map: tex.snowAlbedo, color: 0xcbd8e8, roughness: 0.7 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.45, 4.4), snowMat);
  pad.position.y = 0.2;
  tower.add(pad);

  [[-1.25, -1.25], [1.25, -1.25], [1.25, 1.25], [-1.25, 1.25]].forEach(([cx, cz]) => {
    const legCurve = new THREE.LineCurve3(
      new THREE.Vector3(cx, 0.4, cz),
      new THREE.Vector3(cx * 0.3, 12.0, cz * 0.3)
    );
    const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 2, 0.08, 6, false), steelMat);
    tower.add(leg);
  });

  [3.2, 6.6, 9.8].forEach((h, idx) => {
    const scale = 1 - idx * 0.22;
    const ring = new THREE.Mesh(new THREE.BoxGeometry(2.2 * scale, 0.12, 2.2 * scale), darkMetal);
    ring.position.y = h;
    tower.add(ring);
  });

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 3.8, 8), steelMat);
  mast.position.y = 13.5;
  tower.add(mast);

  const beaconBulbMat = new THREE.MeshStandardMaterial({
    color: 0x45120d,
    emissive: 0xff3b2f,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), beaconBulbMat);
  beaconBulb.position.y = 15.5;
  tower.add(beaconBulb);

  const beaconLight = new THREE.PointLight(0xff4230, 5.5, 24, 1.5);
  beaconLight.position.set(0, 15.5, 0);
  tower.add(beaconLight);

  return { group: tower, beaconLight, beaconBulbMat };
}

export function buildMountainWorld(
  tex: MaterialTextureSet,
  seed: number,
  difficulty: GameDifficulty = 'hardcore'
): WorldBuildResult {
  const profile = createSeededProfile(seed, difficulty);
  const worldGroup = new THREE.Group();
  const buildings: EnterableBuilding[] = [];
  const solidObstacles: WallAABB[] = [];
  const circleObstacles: CircleCollider[] = [];
  const flickerLights: DynamicFlickerLight[] = [];
  const smokeEmitters: THREE.Vector3[] = [];
  const npcs: NPCCharacter[] = [];
  const trucks: DrivableTruckRig[] = [];
  const passObstacles: PassObstacle[] = [];

  worldGroup.add(createMountainTerrain(profile, tex));
  worldGroup.add(createPineForest(profile, tex, circleObstacles));
  worldGroup.add(createGraniteOutcrops(profile, tex, circleObstacles));

  const lmById = new Map(profile.landmarks.map((l) => [l.id, l]));
  const rangerLm = lmById.get('ranger')!;
  const storeLm = lmById.get('store')!;
  const refugeSouthLm = lmById.get('refuge-south')!;
  const hamletLm = lmById.get('abandoned-hamlet')!;
  const refugeNorthLm = lmById.get('refuge-north')!;
  const overlookLm = lmById.get('overlook')!;
  const towerLm = lmById.get('tower')!;

  // 1. Cabaña del Guardabosques (Abandonada)
  const ranger = buildEnterableBuilding({
    id: 'ranger-cabin',
    name: rangerLm.name,
    profile,
    cx: rangerLm.x,
    cz: rangerLm.z,
    w: 6.2,
    d: 5.8,
    doorSide: 'west',
    isInhabited: false,
    tex,
  });
  worldGroup.add(ranger.group);
  buildings.push(ranger.record);
  solidObstacles.push(...ranger.record.wallBoxes);

  // 2. Tienda de Suministros "Almacén El Pino" (Abandonada)
  const store = buildEnterableBuilding({
    id: 'supply-store',
    name: storeLm.name,
    profile,
    cx: storeLm.x,
    cz: storeLm.z,
    w: 7.4,
    d: 7.2,
    doorSide: 'east',
    isInhabited: false,
    tex,
    isStore: true,
  });
  worldGroup.add(store.group);
  buildings.push(store.record);
  solidObstacles.push(...store.record.wallBoxes);

  // 3. Aldea Paso del Cuervo + camión oxidado enterrado
  const hamlet = buildEnterableBuilding({
    id: 'hamlet-cabin',
    name: hamletLm.name,
    profile,
    cx: hamletLm.x,
    cz: hamletLm.z,
    w: 6.0,
    d: 5.8,
    doorSide: 'west',
    isInhabited: false,
    tex,
  });
  worldGroup.add(hamlet.group);
  buildings.push(hamlet.record);
  solidObstacles.push(...hamlet.record.wallBoxes);

  // Camioneta oxidada nº 1 junto a Aldea Paso del Cuervo
  const truckAnchors = [
    { id: 'truck-1', label: 'Camioneta #1 (Paso del Cuervo)', x: hamletLm.x - 6.2, z: hamletLm.z + 3.5, yaw: -0.58 },
    { id: 'truck-2', label: 'Camioneta #2 (Almacén El Pino)', x: storeLm.x + 6.5, z: storeLm.z - 5.2, yaw: 1.1 },
    { id: 'truck-3', label: 'Camioneta #3 (Guardabosques)', x: rangerLm.x - 6.0, z: rangerLm.z - 4.0, yaw: 2.2 },
    { id: 'truck-4', label: 'Camioneta #4 (Campamento Norte)', x: refugeNorthLm.x - 6.8, z: refugeNorthLm.z + 4.5, yaw: -1.35 },
    { id: 'truck-5', label: 'Camioneta #5 (Valle San Elías)', x: refugeSouthLm.x + 7.2, z: refugeSouthLm.z - 3.6, yaw: 0.45 },
  ];

  truckAnchors.forEach((ta) => {
    const ty = sampleMountainHeightSeeded(profile, ta.x, ta.z);
    const rig = createDrivableRustedTruck(tex);
    rig.group.position.set(ta.x, ty, ta.z);
    rig.group.rotation.y = ta.yaw;
    worldGroup.add(rig.group);
    trucks.push({
      state: {
        id: ta.id,
        label: ta.label,
        x: ta.x,
        y: ty,
        z: ta.z,
        yaw: ta.yaw,
        partsInstalled: 0,
      },
      ...rig,
    });
  });

  // 4. Refugio Habitado "Valle de San Elías"
  const refugeS = buildEnterableBuilding({
    id: 'refuge-south',
    name: refugeSouthLm.name,
    profile,
    cx: refugeSouthLm.x,
    cz: refugeSouthLm.z,
    w: 6.8,
    d: 6.4,
    doorSide: 'west',
    isInhabited: true,
    tex,
  });
  worldGroup.add(refugeS.group);
  buildings.push(refugeS.record);
  solidObstacles.push(...refugeS.record.wallBoxes);
  if (refugeS.light) worldGroup.add(refugeS.light);
  if (refugeS.smokePos) smokeEmitters.push(refugeS.smokePos);

  // 5. Campamento Norte Habitado + Generador Diésel
  const refugeN = buildEnterableBuilding({
    id: 'refuge-north',
    name: refugeNorthLm.name,
    profile,
    cx: refugeNorthLm.x,
    cz: refugeNorthLm.z,
    w: 6.4,
    d: 6.0,
    doorSide: 'east',
    isInhabited: true,
    tex,
  });
  worldGroup.add(refugeN.group);
  buildings.push(refugeN.record);
  solidObstacles.push(...refugeN.record.wallBoxes);
  if (refugeN.light) worldGroup.add(refugeN.light);
  if (refugeN.smokePos) smokeEmitters.push(refugeN.smokePos);

  const genPos = new THREE.Vector3(
    refugeNorthLm.x + 6.5,
    sampleMountainHeightSeeded(profile, refugeNorthLm.x + 6.5, refugeNorthLm.z + 2.5),
    refugeNorthLm.z + 2.5
  );
  const genGroup = new THREE.Group();
  genGroup.position.copy(genPos);
  const genBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1.05, 0.9),
    new THREE.MeshStandardMaterial({ map: tex.rustAlbedo, color: 0x8a5224, roughness: 0.6, metalness: 0.55 })
  );
  genBody.position.y = 0.52;
  genGroup.add(genBody);
  worldGroup.add(genGroup);
  solidObstacles.push({
    minX: genPos.x - 0.72,
    maxX: genPos.x + 0.72,
    minZ: genPos.z - 0.48,
    maxZ: genPos.z + 0.48,
  });

  // NPCs en los dos refugios habitados
  const npc1: NPCCharacter = {
    id: 'npc-marta',
    name: 'Marta (Operadora)',
    role: 'Refugio Valle de San Elías',
    worldPos: [refugeSouthLm.x - 0.8, refugeS.record.floorY, refugeSouthLm.z - 0.4],
    yaw: -1.45,
    indoors: true,
    dialogueLines: [
      'Entra rápido junto a la estufa para entrar en calor. En este refugio encontrarás un abrigo térmico.',
      `Esta cordillera cambia con cada ventisca. La torre de radio #07 está hacia (${Math.round(towerLm.x)}, ${Math.round(towerLm.z)}).`,
      'Si el frío te alcanza lejos de aquí, construye una hoguera: reduce el frío a la mitad mientras buscas pistas.',
    ],
  };
  const npc2: NPCCharacter = {
    id: 'npc-tomas',
    name: 'Tomás (Mecánico)',
    role: 'Campamento del Generador',
    worldPos: [refugeNorthLm.x + 5.2, genPos.y, refugeNorthLm.z + 2.2],
    yaw: -0.6,
    indoors: false,
    dialogueLines: [
      'Recoge las cajas de madera por los asentamientos para levantar refugios propios y remodelarlos con estufa.',
      `En el Almacén El Pino (${Math.round(storeLm.x)}, ${Math.round(storeLm.z)}) quedó una grabadora detrás del mostrador.`,
    ],
  };
  npcs.push(npc1, npc2);
  worldGroup.add(createNPCFigure(npc1, npc1.worldPos[1], true));
  worldGroup.add(createNPCFigure(npc2, npc2.worldPos[1], false));

  // Farola parpadeante junto al almacén abandonado
  const lampY = sampleMountainHeightSeeded(profile, storeLm.x + 5.5, storeLm.z + 4.2);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.13, 5.0, 8),
    new THREE.MeshStandardMaterial({ map: tex.woodAlbedo, roughness: 0.9 })
  );
  pole.position.set(storeLm.x + 5.5, lampY + 2.5, storeLm.z + 4.2);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x3b2a18, emissive: 0xff9f45, emissiveIntensity: 1.4 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bulbMat);
  bulb.position.set(storeLm.x + 5.5, lampY + 4.8, storeLm.z + 4.2);
  const fLight = new THREE.PointLight(0xff9b42, 4.5, 16, 1.7);
  fLight.position.copy(bulb.position);
  worldGroup.add(pole, bulb, fLight);
  flickerLights.push({ light: fLight, baseIntensity: 4.5, bulbMat, seed: 2.3 });

  const towerPos = new THREE.Vector3(towerLm.x, sampleMountainHeightSeeded(profile, towerLm.x, towerLm.z), towerLm.z);
  const rescueTower = createRescueTower(profile, towerLm.x, towerLm.z, tex);
  worldGroup.add(rescueTower.group);
  solidObstacles.push({
    minX: towerLm.x - 1.45,
    maxX: towerLm.x + 1.45,
    minZ: towerLm.z - 1.45,
    maxZ: towerLm.z + 1.45,
  });

  // Modo HARDCORE: Helicóptero de rescate en claro exterior antes de los 15 minutos
  let helicopter: WorldBuildResult['helicopter'];
  if (difficulty === 'hardcore') {
    const heliRig = createRescueHelicopter(tex);
    heliRig.group.position.set(towerLm.x + 5.5, sampleMountainHeightSeeded(profile, towerLm.x + 5.5, towerLm.z + 4), towerLm.z + 4);
    heliRig.group.rotation.y = 0.65;
    worldGroup.add(heliRig.group);
    circleObstacles.push({
      x: heliRig.group.position.x,
      z: heliRig.group.position.z,
      radius: 1.85,
    });
    helicopter = {
      group: heliRig.group,
      pos: heliRig.group.position.clone(),
      mainRotor: heliRig.mainRotor,
      tailRotor: heliRig.tailRotor,
      strobeLight: heliRig.strobeLight,
    };
  }

  // Modo RELAXED: 8 piezas mecánicas por el valle (hacen falta 5) + Desfiladero de salida
  const rng = createRng(seed ^ 0x77112233);
  const truckParts: TruckPartItem[] = [];
  let passStartPos: THREE.Vector3 | undefined;
  let passExitPos: THREE.Vector3 | undefined;

  if (difficulty === 'relaxed') {
    const partDefs = [
      { id: 'part-1', name: 'Batería de 12V', label: rangerLm.name, x: rangerLm.x + 0.5, z: rangerLm.z + 1.8 },
      { id: 'part-2', name: 'Alternador blindado', label: storeLm.name, x: storeLm.x + 1.5, z: storeLm.z - 1.4 },
      { id: 'part-3', name: 'Bujías y correa', label: hamletLm.name, x: hamletLm.x - 1.1, z: hamletLm.z + 1.2 },
      { id: 'part-4', name: 'Filtro de combustible', label: overlookLm.name, x: overlookLm.x + 2.2, z: overlookLm.z - 1.5 },
      { id: 'part-5', name: 'Motor de arranque', label: refugeSouthLm.name, x: refugeSouthLm.x - 1.4, z: refugeSouthLm.z + 1.6 },
      { id: 'part-6', name: 'Radiador reparado', label: refugeNorthLm.name, x: refugeNorthLm.x + 1.2, z: refugeNorthLm.z - 1.3 },
      { id: 'part-7', name: 'Bomba de inyección', label: storeLm.name, x: storeLm.x - 5.2, z: storeLm.z + 4.4 },
      { id: 'part-8', name: 'Cableado de encendido', label: hamletLm.name, x: hamletLm.x + 4.8, z: hamletLm.z - 2.6 },
    ];
    partDefs.forEach((p) => {
      truckParts.push({
        id: p.id,
        name: p.name,
        locationLabel: p.label,
        worldPos: [p.x, 0, p.z],
        collected: false,
      });
    });

    const dirX = Math.cos(profile.passAngle);
    const dirZ = Math.sin(profile.passAngle);
    const perpX = -dirZ;
    const perpZ = dirX;
    passStartPos = new THREE.Vector3(
      dirX * 108,
      sampleMountainHeightSeeded(profile, dirX * 108, dirZ * 108),
      dirZ * 108
    );
    passExitPos = new THREE.Vector3(
      dirX * 176,
      sampleMountainHeightSeeded(profile, dirX * 176, dirZ * 176),
      dirZ * 176
    );

    // Postes guía del desfiladero de salida
    const woodMat = new THREE.MeshStandardMaterial({ map: tex.woodAlbedo, roughness: 0.9 });
    const rockMat = new THREE.MeshStandardMaterial({ map: tex.rockAlbedo, normalMap: tex.rockNormal, roughness: 0.92, flatShading: true });
    for (let dist = 108; dist <= 176; dist += 11) {
      [-6.2, 6.2].forEach((side) => {
        const px = dirX * dist + perpX * side;
        const pz = dirZ * dist + perpZ * side;
        const py = sampleMountainHeightSeeded(profile, px, pz);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.2, 7), woodMat);
        post.position.set(px, py + 1.0, pz);
        worldGroup.add(post);
      });
    }

    // Obstáculos a esquivar con la camioneta a lo largo del desfiladero
    for (let i = 0; i < 10; i++) {
      const dist = 114 + i * 6.0;
      const lateral = (i % 2 === 0 ? 1 : -1) * (1.3 + rng() * 2.8);
      const ox = dirX * dist + perpX * lateral;
      const oz = dirZ * dist + perpZ * lateral;
      const oy = sampleMountainHeightSeeded(profile, ox, oz);

      let obsMesh: THREE.Object3D;
      let rad = 1.4;
      if (i % 2 === 0) {
        obsMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
        obsMesh.position.set(ox, oy + 0.75, oz);
        obsMesh.scale.set(1.2, 0.9, 1.1);
        rad = 1.5;
      } else {
        obsMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 3.2, 8), woodMat);
        obsMesh.rotation.z = Math.PI / 2;
        obsMesh.rotation.y = profile.passAngle + 0.25;
        obsMesh.position.set(ox, oy + 0.35, oz);
        rad = 1.65;
      }
      worldGroup.add(obsMesh);
      passObstacles.push({ x: ox, z: oz, radius: rad, mesh: obsMesh });
    }
  }

  // Pistas dinámicas vinculadas a la semilla aleatoria de la partida
  const initialClues: ClueItem[] = [
    {
      id: 'clue-map',
      index: 1,
      type: 'map',
      title: 'Carta Topográfica del Guarda',
      locationLabel: `${rangerLm.name} (Interior)`,
      worldPos: [rangerLm.x, 0, rangerLm.z - 2.0],
      indoors: true,
      frontNote: 'Mapa doblado sobre el escritorio polvoriento con anotaciones recientes de búsqueda.',
      hiddenBackNote: `Reverso: "Almacén El Pino en (${Math.round(storeLm.x)}, ${Math.round(storeLm.z)}). Busca la grabadora tras el mostrador".`,
      beaconStage: 1,
      collected: false,
      secretRevealed: false,
    },
    {
      id: 'clue-recorder',
      index: 2,
      type: 'recorder',
      title: 'Grabadora del Equipo 4',
      locationLabel: `${storeLm.name} · Mostrador`,
      worldPos: [storeLm.x - 1.6, 0, storeLm.z - 0.8],
      indoors: true,
      frontNote: 'Cinta helada que registra el impacto en la tormenta.',
      hiddenBackNote: `Etiqueta: "Refugio caliente en (${Math.round(refugeSouthLm.x)}, ${Math.round(refugeSouthLm.z)})".`,
      beaconStage: 1,
      collected: false,
      secretRevealed: false,
    },
    {
      id: 'clue-photo',
      index: 3,
      type: 'photograph',
      title: 'Fotografía Polaroid',
      locationLabel: `${overlookLm.name}`,
      worldPos: [overlookLm.x, 0, overlookLm.z],
      indoors: false,
      frontNote: 'Apareces junto al fuselaje cubierto de nieve antes de separarte del equipo.',
      hiddenBackNote:
        difficulty === 'hardcore'
          ? `Reverso: "Helicóptero de evacuación en (${Math.round(towerLm.x)}, ${Math.round(towerLm.z)}) antes de que cierre la ventisca".`
          : `Reverso: "Repara una camioneta oxidada con 5 piezas y sal por el desfiladero en (${Math.round(towerLm.x)}, ${Math.round(towerLm.z)})".`,
      beaconStage: 2,
      collected: false,
      secretRevealed: false,
    },
    {
      id: 'clue-key',
      index: 4,
      type: 'key',
      title: 'Llave de la Torre / Arranque',
      locationLabel: `${refugeSouthLm.name} (Interior)`,
      worldPos: [refugeSouthLm.x + 1.2, 0, refugeSouthLm.z - 1.4],
      indoors: true,
      frontNote: 'Llave maestra guardada junto a la estufa del refugio.',
      hiddenBackNote: `Grabado: "SALIDA DE EMERGENCIA · (${Math.round(towerLm.x)}, ${Math.round(towerLm.z)})".`,
      beaconStage: 3,
      collected: false,
      secretRevealed: false,
    },
  ];

  // Prendas de abrigo encontradas dentro de refugios y cabañas
  const initialGarments: GarmentItem[] = [
    {
      id: 'garment-coat',
      name: 'Abrigo Térmico de Lana',
      coldReductionPct: 28,
      locationLabel: refugeSouthLm.name,
      worldPos: [refugeSouthLm.x + 1.6, 0, refugeSouthLm.z + 1.4],
      indoors: true,
      collected: false,
    },
    {
      id: 'garment-beanie',
      name: 'Gorro y Bufanda Alpina',
      coldReductionPct: 16,
      locationLabel: rangerLm.name,
      worldPos: [rangerLm.x + 1.4, 0, rangerLm.z + 1.2],
      indoors: true,
      collected: false,
    },
    {
      id: 'garment-gloves',
      name: 'Guantes Cortavientos',
      coldReductionPct: 14,
      locationLabel: storeLm.name,
      worldPos: [storeLm.x + 1.4, 0, storeLm.z + 1.8],
      indoors: true,
      collected: false,
    },
    {
      id: 'garment-boots',
      name: 'Botas Térmicas Forradas',
      coldReductionPct: 17,
      locationLabel: refugeNorthLm.name,
      worldPos: [refugeNorthLm.x - 1.2, 0, refugeNorthLm.z + 1.1],
      indoors: true,
      collected: false,
    },
  ];

  // Cajas de madera/chatarra recolectables para construir refugios y hogueras
  const initialCrates: ResourceCrateItem[] = [];
  const crateAnchors = [
    [6, -6],
    [-8, 5],
    [rangerLm.x - 4.5, rangerLm.z + 2],
    [storeLm.x + 4.5, storeLm.z - 2],
    [hamletLm.x + 4, hamletLm.z - 4],
    [refugeSouthLm.x - 5, refugeSouthLm.z + 3],
    [overlookLm.x + 4, overlookLm.z - 3],
    [refugeNorthLm.x + 3, refugeNorthLm.z - 5],
  ];
  crateAnchors.forEach(([cx, cz], idx) => {
    initialCrates.push({
      id: `crate-${idx}`,
      worldPos: [cx + (rng() - 0.5) * 2, 0, cz + (rng() - 0.5) * 2],
      timber: 3 + (idx % 2),
      scrap: 1 + (idx % 2),
      collected: false,
    });
  });

  return {
    profile,
    worldGroup,
    buildings,
    solidObstacles,
    circleObstacles,
    flickerLights,
    smokeEmitters,
    generatorPos: genPos,
    towerPos,
    rescueTower,
    helicopter,
    trucks,
    truckParts,
    passStartPos,
    passExitPos,
    passObstacles,
    npcs,
    initialClues,
    initialGarments,
    initialCrates,
  };
}

export function createCluePropGroup(type: CluePropType): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.38, metalness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc59b49, roughness: 0.32, metalness: 0.88 });
  const orangeTagMat = new THREE.MeshStandardMaterial({ color: 0xd95f24, roughness: 0.65 });

  if (type === 'recorder') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.62, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.55, metalness: 0.35 })
    );
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.03), metalMat);
    grille.position.set(0, 0.14, 0.075);
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.015), orangeTagMat);
    backPlate.position.set(0, -0.05, -0.075);
    g.add(body, grille, backPlate);
  } else if (type === 'map') {
    const sheet = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.48, 0.016),
      new THREE.MeshStandardMaterial({ color: 0xd7cbb4, roughness: 0.88 })
    );
    const redRoute = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.025, 0.022),
      new THREE.MeshStandardMaterial({ color: 0xb9382c, roughness: 0.7 })
    );
    redRoute.position.set(0.02, 0.04, 0.004);
    redRoute.rotation.z = 0.42;
    const backNote = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.16, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.85 })
    );
    backNote.position.set(0, 0, -0.008);
    g.add(sheet, redRoute, backNote);
  } else if (type === 'photograph') {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.52, 0.018),
      new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.62 })
    );
    const picture = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.34, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x1d2b3a, roughness: 0.25 })
    );
    picture.position.set(0, 0.05, 0.004);
    const backInk = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.22, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x2b3648, roughness: 0.8 })
    );
    backInk.position.set(0, -0.02, -0.008);
    g.add(frame, picture, backInk);
  } else {
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.032, 16), brassMat);
    bow.rotation.x = Math.PI / 2;
    bow.position.set(-0.12, 0, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.36, 12), brassMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.11, 0, 0);
    const fob = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.024), orangeTagMat);
    fob.position.set(-0.32, -0.06, 0);
    g.add(bow, shaft, fob);
  }
  return g;
}

function pushOutAABB(
  px: number,
  pz: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): [number, number] {
  const closestX = Math.max(minX, Math.min(px, maxX));
  const closestZ = Math.max(minZ, Math.min(pz, maxZ));
  const dx = px - closestX;
  const dz = pz - closestZ;
  const dist2 = dx * dx + dz * dz;

  if (dist2 === 0) {
    // Centro dentro de la caja: empujar hacia la cara más cercana
    const dLeft = Math.abs(px - minX);
    const dRight = Math.abs(maxX - px);
    const dTop = Math.abs(pz - minZ);
    const dBottom = Math.abs(maxZ - pz);
    const m = Math.min(dLeft, dRight, dTop, dBottom);
    if (m === dLeft) return [minX - r, pz];
    if (m === dRight) return [maxX + r, pz];
    if (m === dTop) return [px, minZ - r];
    return [px, maxZ + r];
  }

  if (dist2 < r * r) {
    const dist = Math.sqrt(dist2);
    const overlap = r - dist;
    return [px + (dx / dist) * overlap, pz + (dz / dist) * overlap];
  }
  return [px, pz];
}

export interface ShelterCollisionEntry {
  kind: 'campfire' | 'shelter';
  level: number;
  x: number;
  z: number;
  yaw: number;
}

export function resolveEntityWorldCollision(opts: {
  x: number;
  z: number;
  radius: number;
  solidObstacles: WallAABB[];
  circleObstacles: CircleCollider[];
  builtStructures: Iterable<ShelterCollisionEntry>;
  trucks: DrivableTruckRig[];
  ignoreTruckId?: string | null;
}): { x: number; z: number; collided: boolean } {
  let x = opts.x;
  let z = opts.z;
  const r = opts.radius;
  let collided = false;

  for (let pass = 0; pass < 2; pass++) {
    // 1. Paredes de cabañas/refugios y mobiliario interior (AABBs)
    for (let i = 0; i < opts.solidObstacles.length; i++) {
      const box = opts.solidObstacles[i];
      if (x + r > box.minX && x - r < box.maxX && z + r > box.minZ && z - r < box.maxZ) {
        const [nx, nz] = pushOutAABB(x, z, r, box.minX, box.maxX, box.minZ, box.maxZ);
        if (nx !== x || nz !== z) {
          x = nx;
          z = nz;
          collided = true;
        }
      }
    }

    // 2. Árboles, rocas y helicóptero
    for (let i = 0; i < opts.circleObstacles.length; i++) {
      const c = opts.circleObstacles[i];
      const dx = x - c.x;
      const dz = z - c.z;
      const minD = r + c.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        x = c.x + (dx / d) * minD;
        z = c.z + (dz / d) * minD;
        collided = true;
      }
    }

    // 3. Refugios modulares construidos y hogueras (cajas orientadas según yaw)
    for (const st of opts.builtStructures) {
      if (st.kind === 'campfire') {
        const dx = x - st.x;
        const dz = z - st.z;
        const minD = r + 0.52;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          const d = Math.sqrt(d2) || 0.001;
          x = st.x + (dx / d) * minD;
          z = st.z + (dz / d) * minD;
          collided = true;
        }
      } else {
        const cos = Math.cos(st.yaw);
        const sin = Math.sin(st.yaw);
        const relX = x - st.x;
        const relZ = z - st.z;
        // Rotar a espacio local del refugio
        let lx = relX * cos - relZ * sin;
        let lz = relX * sin + relZ * cos;

        // Solo evaluar si está cerca del refugio (3.4 x 3.4)
        if (Math.abs(lx) < 2.6 + r && Math.abs(lz) < 2.6 + r) {
          const beforeX = lx;
          const beforeZ = lz;
          // Pared trasera, izquierda, derecha
          [lx, lz] = pushOutAABB(lx, lz, r, -1.72, 1.72, -1.72, -1.48);
          [lx, lz] = pushOutAABB(lx, lz, r, -1.72, -1.48, -1.72, 1.72);
          [lx, lz] = pushOutAABB(lx, lz, r, 1.48, 1.72, -1.72, 1.72);
          // Nivel >= 2: paredes frontales dejando vano central de 1.2 m (-0.6..0.6)
          if (st.level >= 2) {
            [lx, lz] = pushOutAABB(lx, lz, r, -1.72, -0.60, 1.48, 1.72);
            [lx, lz] = pushOutAABB(lx, lz, r, 0.60, 1.72, 1.48, 1.72);
          }
          // Nivel >= 3: estufa interior
          if (st.level >= 3) {
            [lx, lz] = pushOutAABB(lx, lz, r, -1.32, -0.58, -1.32, -0.58);
          }
          if (lx !== beforeX || lz !== beforeZ) {
            // Volver a espacio de mundo
            x = st.x + lx * cos + lz * sin;
            z = st.z - lx * sin + lz * cos;
            collided = true;
          }
        }
      }
    }

    // 4. Camionetas oxidadas (cajas orientadas)
    for (let i = 0; i < opts.trucks.length; i++) {
      const tr = opts.trucks[i];
      if (opts.ignoreTruckId && tr.state.id === opts.ignoreTruckId) continue;
      const cos = Math.cos(tr.state.yaw);
      const sin = Math.sin(tr.state.yaw);
      const relX = x - tr.state.x;
      const relZ = z - tr.state.z;
      let lx = relX * cos - relZ * sin;
      let lz = relX * sin + relZ * cos;
      if (Math.abs(lx) < 1.8 + r && Math.abs(lz) < 2.8 + r) {
        const [nlx, nlz] = pushOutAABB(lx, lz, r, -1.04, 1.04, -2.26, 2.26);
        if (nlx !== lx || nlz !== lz) {
          lx = nlx;
          lz = nlz;
          x = tr.state.x + lx * cos + lz * sin;
          z = tr.state.z - lx * sin + lz * cos;
          collided = true;
        }
      }
    }
  }

  return { x, z, collided };
}
