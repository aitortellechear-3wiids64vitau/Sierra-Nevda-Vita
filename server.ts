import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REQUIRED_TRUCK_PARTS = 5;

interface PlayerStateMsg {
  id: string;
  name: string;
  platform: 'web' | 'psvita';
  x: number;
  y: number;
  z: number;
  yaw: number;
  flashlightOn: boolean;
  coldBar: number;
  timber: number;
  garmentsCount: number;
}

interface BuiltStructureRecord {
  id: string;
  kind: 'campfire' | 'shelter';
  level: 1 | 2 | 3; // 1: base, 2: reforzado, 3: refugio térmico con estufa
  x: number;
  y: number;
  z: number;
  yaw: number;
  ownerId: string;
}

interface ChatMessageRecord {
  id: string;
  senderId: string;
  senderName: string;
  platform: 'web' | 'psvita' | 'system';
  text: string;
  timestamp: number;
}

interface RoomState {
  roomCode: string;
  seed: number;
  difficulty: 'hardcore' | 'relaxed';
  players: Map<string, PlayerStateMsg>;
  structures: Map<string, BuiltStructureRecord>;
  remodeledBuildings: Set<string>;
  trucksInstalled: Map<string, number>;
  chatHistory: ChatMessageRecord[];
  sockets: Map<string, WebSocket>;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(
  roomCode: string,
  requestedSeed?: number,
  requestedDiff?: 'hardcore' | 'relaxed'
): RoomState {
  const cleanCode = roomCode.trim().toUpperCase().slice(0, 16) || 'SIERRA-01';
  let room = rooms.get(cleanCode);
  if (!room) {
    room = {
      roomCode: cleanCode,
      seed: requestedSeed ?? Math.floor(100000 + Math.random() * 899999),
      difficulty: requestedDiff === 'relaxed' ? 'relaxed' : 'hardcore',
      players: new Map(),
      structures: new Map(),
      remodeledBuildings: new Set(),
      trucksInstalled: new Map(),
      chatHistory: [],
      sockets: new Map(),
      cleanupTimer: null,
    };
    rooms.set(cleanCode, room);
  } else if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = null;
  }
  return room;
}

function broadcastRoom(room: RoomState, payload: unknown, exceptId?: string): void {
  const raw = JSON.stringify(payload);
  for (const [pid, sock] of room.sockets.entries()) {
    if (pid === exceptId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(raw);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeRooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.players.size > 0)
      .map((r) => {
        let webCount = 0;
        let vitaCount = 0;
        for (const p of r.players.values()) {
          if (p.platform === 'psvita') vitaCount++;
          else webCount++;
        }
        return {
          roomCode: r.roomCode,
          seed: r.seed,
          difficulty: r.difficulty,
          playerCount: r.players.size,
          webCount,
          vitaCount,
        };
      });
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let joinedRoom: RoomState | null = null;
    let clientId = '';

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'room:join') {
          clientId = String(
            msg.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
          );
          const platform: 'web' | 'psvita' = msg.platform === 'psvita' ? 'psvita' : 'web';
          const name = String(
            msg.name || (platform === 'psvita' ? 'Jugador Vita' : 'Explorador Web')
          ).slice(0, 24);
          const reqDiff = msg.difficulty === 'relaxed' ? 'relaxed' : 'hardcore';
          joinedRoom = getOrCreateRoom(
            String(msg.roomCode || 'SIERRA-01'),
            Number(msg.seed) || undefined,
            reqDiff
          );

          const pState: PlayerStateMsg = {
            id: clientId,
            name,
            platform,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 2,
            z: Number(msg.z) || 0,
            yaw: Number(msg.yaw) || 0,
            flashlightOn: msg.flashlightOn !== false,
            coldBar: typeof msg.coldBar === 'number' ? msg.coldBar : 100,
            timber: typeof msg.timber === 'number' ? msg.timber : 10,
            garmentsCount: typeof msg.garmentsCount === 'number' ? msg.garmentsCount : 0,
          };

          joinedRoom.players.set(clientId, pState);
          joinedRoom.sockets.set(clientId, ws);

          const joinNotice: ChatMessageRecord = {
            id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            senderId: 'system',
            senderName: 'Sistema',
            platform: 'system',
            text: `${name} (${platform === 'psvita' ? 'PS Vita' : 'Web'}) se unió a la expedición.`,
            timestamp: Date.now(),
          };
          joinedRoom.chatHistory.push(joinNotice);
          if (joinedRoom.chatHistory.length > 40) joinedRoom.chatHistory.shift();

          const trucksObj: Record<string, number> = {};
          for (const [tid, count] of joinedRoom.trucksInstalled.entries()) {
            trucksObj[tid] = count;
          }

          ws.send(
            JSON.stringify({
              type: 'room:init',
              roomCode: joinedRoom.roomCode,
              seed: joinedRoom.seed,
              difficulty: joinedRoom.difficulty,
              selfId: clientId,
              players: Array.from(joinedRoom.players.values()),
              structures: Array.from(joinedRoom.structures.values()),
              remodeledBuildings: Array.from(joinedRoom.remodeledBuildings.values()),
              trucksInstalled: trucksObj,
              chatHistory: joinedRoom.chatHistory,
            })
          );

          broadcastRoom(joinedRoom, { type: 'player:joined', player: pState }, clientId);
          broadcastRoom(joinedRoom, { type: 'chat:message', message: joinNotice }, clientId);
          return;
        }

        if (!joinedRoom || !clientId) return;

        if (msg.type === 'player:move') {
          const cur = joinedRoom.players.get(clientId);
          if (!cur) return;
          cur.x = Number(msg.x) || 0;
          cur.y = Number(msg.y) || 0;
          cur.z = Number(msg.z) || 0;
          cur.yaw = Number(msg.yaw) || 0;
          cur.flashlightOn = Boolean(msg.flashlightOn);
          if (typeof msg.coldBar === 'number') cur.coldBar = msg.coldBar;
          if (typeof msg.timber === 'number') cur.timber = msg.timber;
          if (typeof msg.garmentsCount === 'number') cur.garmentsCount = msg.garmentsCount;
          broadcastRoom(joinedRoom, { type: 'player:moved', player: cur }, clientId);
        } else if (msg.type === 'structure:build') {
          const st: BuiltStructureRecord = {
            id: String(msg.id || `st_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`),
            kind: msg.kind === 'campfire' ? 'campfire' : 'shelter',
            level: 1,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            yaw: Number(msg.yaw) || 0,
            ownerId: clientId,
          };
          if (!joinedRoom.structures.has(st.id)) {
            joinedRoom.structures.set(st.id, st);
            broadcastRoom(joinedRoom, { type: 'structure:built', structure: st });
          }
        } else if (msg.type === 'structure:remodel') {
          const st = joinedRoom.structures.get(String(msg.id));
          if (st && st.kind === 'shelter' && st.level < 3) {
            st.level = (st.level + 1) as 1 | 2 | 3;
            broadcastRoom(joinedRoom, { type: 'structure:remodeled', structure: st });
          }
        } else if (msg.type === 'structure:demolish') {
          const id = String(msg.id);
          if (joinedRoom.structures.delete(id)) {
            broadcastRoom(joinedRoom, { type: 'structure:demolished', id });
          }
        } else if (msg.type === 'building:remodel') {
          const bid = String(msg.buildingId || '').slice(0, 48);
          if (bid && !joinedRoom.remodeledBuildings.has(bid)) {
            joinedRoom.remodeledBuildings.add(bid);
            broadcastRoom(joinedRoom, { type: 'building:remodeled', buildingId: bid });
          }
        } else if (msg.type === 'truck:install') {
          const truckId = String(msg.truckId || '').slice(0, 32);
          const count = Math.min(
            REQUIRED_TRUCK_PARTS,
            Math.max(0, Number(msg.partsInstalled) || 0)
          );
          if (truckId) {
            const prev = joinedRoom.trucksInstalled.get(truckId) || 0;
            if (count > prev) {
              joinedRoom.trucksInstalled.set(truckId, count);
              broadcastRoom(joinedRoom, {
                type: 'truck:updated',
                truckId,
                partsInstalled: count,
              });
            }
          }
        } else if (msg.type === 'chat:send') {
          const sender = joinedRoom.players.get(clientId);
          const cleanText = String(msg.text || '').trim().slice(0, 180);
          if (!sender || !cleanText) return;
          const chatMsg: ChatMessageRecord = {
            id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: clientId,
            senderName: sender.name || String(msg.author || 'Explorador').slice(0, 24),
            platform: sender.platform,
            text: cleanText,
            timestamp: Date.now(),
          };
          joinedRoom.chatHistory.push(chatMsg);
          if (joinedRoom.chatHistory.length > 40) joinedRoom.chatHistory.shift();
          broadcastRoom(joinedRoom, { type: 'chat:message', message: chatMsg });
        }
      } catch {
        // Ignorar mensajes malformados
      }
    });

    ws.on('close', () => {
      if (joinedRoom && clientId) {
        const roomRef = joinedRoom;
        const leftPlayer = roomRef.players.get(clientId);
        roomRef.players.delete(clientId);
        roomRef.sockets.delete(clientId);
        broadcastRoom(roomRef, { type: 'player:left', playerId: clientId });
        if (leftPlayer) {
          const leaveNotice: ChatMessageRecord = {
            id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            senderId: 'system',
            senderName: 'Sistema',
            platform: 'system',
            text: `${leftPlayer.name} salió de la sala.`,
            timestamp: Date.now(),
          };
          roomRef.chatHistory.push(leaveNotice);
          if (roomRef.chatHistory.length > 40) roomRef.chatHistory.shift();
          broadcastRoom(roomRef, { type: 'chat:message', message: leaveNotice });
        }
        if (roomRef.players.size === 0) {
          if (roomRef.cleanupTimer) clearTimeout(roomRef.cleanupTimer);
          roomRef.cleanupTimer = setTimeout(() => {
            if (roomRef.players.size === 0) {
              rooms.delete(roomRef.roomCode);
            }
          }, 20000);
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT =
    process.env.NODE_ENV === 'production'
      ? Number(process.env.PORT) || 3000
      : Number(process.env.DEFAULT_APP_PORT) || 3000;

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sierra Nocturna server listening on port ${PORT}`);
  });
}

startServer();
