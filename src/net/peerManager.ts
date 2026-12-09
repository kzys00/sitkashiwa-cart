import Peer, { type DataConnection } from 'peerjs';
import { PLAYER_COLORS } from '../game/catalog';
import type {
  ChassisId,
  CourseId,
  GameEdition,
  NetMessage,
  PlayerLobbyInfo,
  RoomSettings,
  TireId,
} from '../game/types';

export interface PeerRoomCallbacks {
  onStatusChange: (status: 'idle' | 'connecting' | 'connected' | 'error', errorMsg?: string) => void;
  onLobbyUpdate: (players: PlayerLobbyInfo[], settings: RoomSettings, localPlayerId: string) => void;
  onRaceStart: (settings: RoomSettings, players: PlayerLobbyInfo[], seed: number) => void;
  onRaceMessage: (msg: NetMessage) => void;
  onReturnToLobby: () => void;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `KASHIWA-${out}`;
}

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

export class PeerRoomManager {
  private peer: Peer | null = null;
  private isHost = false;
  private localId = '';
  private roomId = '';
  private connections = new Map<string, DataConnection>();
  private hostConn: DataConnection | null = null;
  private players: PlayerLobbyInfo[] = [];
  private settings: RoomSettings = {
    edition: 'shiba',
    courseId: 'outer',
    laps: 3,
    cpuCount: 3,
    cpuDifficulty: 'normal',
    itemsEnabled: true,
  };
  private callbacks: PeerRoomCallbacks;
  private colorCursor = 0;

  constructor(callbacks: PeerRoomCallbacks) {
    this.callbacks = callbacks;
  }

  getRoomId(): string {
    return this.roomId;
  }

  getLocalId(): string {
    return this.localId;
  }

  getIsHost(): boolean {
    return this.isHost;
  }

  getPlayers(): PlayerLobbyInfo[] {
    return this.players;
  }

  getSettings(): RoomSettings {
    return this.settings;
  }

  createRoom(
    hostName: string,
    chassisId: ChassisId,
    tireId: TireId,
    edition: GameEdition = 'shiba',
    courseId: CourseId = 'outer'
  ): Promise<string> {
    this.destroy();
    this.isHost = true;
    this.roomId = generateRoomCode();
    this.colorCursor = 0;
    this.settings = {
      ...this.settings,
      edition,
      courseId,
    };
    this.callbacks.onStatusChange('connecting');

    return new Promise((resolve, reject) => {
      const peer = new Peer(this.roomId, PEER_CONFIG);
      this.peer = peer;

      const timeout = window.setTimeout(() => {
        if (peer.disconnected || !peer.open) {
          this.callbacks.onStatusChange('error', 'PeerJSサーバーへの接続がタイムアウトしました');
          reject(new Error('PeerJS connection timeout'));
        }
      }, 12000);

      peer.on('open', (id) => {
        window.clearTimeout(timeout);
        this.localId = id;
        const hostPlayer: PlayerLobbyInfo = {
          id,
          name: hostName || 'ホスト',
          color: PLAYER_COLORS[0],
          chassisId,
          tireId,
          ready: false,
          isHost: true,
          isCpu: false,
        };
        this.colorCursor = 1;
        this.players = [hostPlayer];
        this.callbacks.onStatusChange('connected');
        this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
        resolve(id);
      });

      peer.on('connection', (conn) => {
        this.setupHostConnection(conn);
      });

      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        const msg = `通信エラー: ${err.type || err.message}`;
        this.callbacks.onStatusChange('error', msg);
        reject(err);
      });
    });
  }

  joinRoom(
    targetRoomId: string,
    playerName: string,
    chassisId: ChassisId,
    tireId: TireId
  ): Promise<void> {
    this.destroy();
    this.isHost = false;
    this.roomId = targetRoomId.trim().toUpperCase();
    this.callbacks.onStatusChange('connecting');

    return new Promise((resolve, reject) => {
      const peer = new Peer(PEER_CONFIG);
      this.peer = peer;

      const timeout = window.setTimeout(() => {
        this.callbacks.onStatusChange('error', 'ルームが見つからないか、接続がタイムアウトしました');
        reject(new Error('Join timeout'));
      }, 14000);

      peer.on('open', (myId) => {
        this.localId = myId;
        const conn = peer.connect(this.roomId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          const req: NetMessage = {
            type: 'join_request',
            name: playerName || 'プレイヤー',
            chassisId,
            tireId,
          };
          conn.send(req);
        });

        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (msg.type === 'welcome') {
            window.clearTimeout(timeout);
            this.localId = msg.playerId;
            this.players = msg.players;
            this.settings = msg.settings;
            this.callbacks.onStatusChange('connected');
            this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
            resolve();
            return;
          }
          this.handleClientMessage(msg);
        });

        conn.on('close', () => {
          this.callbacks.onStatusChange('error', 'ホストとの接続が切断されました');
        });

        conn.on('error', () => {
          window.clearTimeout(timeout);
          this.callbacks.onStatusChange('error', 'ホストへの接続に失敗しました');
          reject(new Error('Conn error'));
        });
      });

      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        this.callbacks.onStatusChange('error', `接続エラー: ${err.type || err.message}`);
        reject(err);
      });
    });
  }

  private setupHostConnection(conn: DataConnection) {
    conn.on('data', (raw) => {
      const msg = raw as NetMessage;
      if (msg.type === 'join_request') {
        const assignedColor = PLAYER_COLORS[this.colorCursor % PLAYER_COLORS.length];
        this.colorCursor += 1;
        const playerId = conn.peer;
        this.connections.set(playerId, conn);

        const existingIdx = this.players.findIndex((p) => p.id === playerId);
        const newPlayer: PlayerLobbyInfo = {
          id: playerId,
          name: msg.name.slice(0, 14) || 'プレイヤー',
          color: assignedColor,
          chassisId: msg.chassisId,
          tireId: msg.tireId,
          ready: false,
          isHost: false,
          isCpu: false,
        };
        if (existingIdx >= 0) {
          this.players[existingIdx] = newPlayer;
        } else {
          this.players = [...this.players, newPlayer];
        }

        const welcome: NetMessage = {
          type: 'welcome',
          playerId,
          players: this.players,
          settings: this.settings,
        };
        conn.send(welcome);
        this.broadcastLobbyState();
        return;
      }

      if (msg.type === 'player_update') {
        this.players = this.players.map((p) =>
          p.id === conn.peer
            ? {
                ...p,
                chassisId: msg.chassisId,
                tireId: msg.tireId,
                ready: msg.ready,
                name: msg.name ?? p.name,
              }
            : p
        );
        this.broadcastLobbyState();
        this.checkAllReadyAndStart();
        return;
      }

      // Race messages from client -> relay to other clients & notify host
      if (
        msg.type === 'kart_sync' ||
        msg.type === 'spawn_hazard' ||
        msg.type === 'spawn_projectile' ||
        msg.type === 'item_box_taken' ||
        msg.type === 'hazard_removed' ||
        msg.type === 'projectile_removed'
      ) {
        for (const [peerId, c] of this.connections.entries()) {
          if (peerId !== conn.peer && c.open) {
            c.send(msg);
          }
        }
        this.callbacks.onRaceMessage(msg);
      }
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
      this.players = this.players.filter((p) => p.id !== conn.peer);
      this.broadcastLobbyState();
    });
  }

  private handleClientMessage(msg: NetMessage) {
    if (msg.type === 'lobby_state') {
      this.players = msg.players;
      this.settings = msg.settings;
      this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
      return;
    }
    if (msg.type === 'start_race') {
      this.players = msg.players;
      this.settings = msg.settings;
      this.callbacks.onRaceStart(msg.settings, msg.players, msg.seed);
      return;
    }
    if (msg.type === 'return_to_lobby') {
      this.callbacks.onReturnToLobby();
      return;
    }
    this.callbacks.onRaceMessage(msg);
  }

  private broadcastLobbyState() {
    const payload: NetMessage = {
      type: 'lobby_state',
      players: this.players,
      settings: this.settings,
    };
    this.broadcast(payload);
    this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
  }

  updateLocalPlayer(chassisId: ChassisId, tireId: TireId, ready: boolean) {
    if (this.isHost) {
      this.players = this.players.map((p) =>
        p.id === this.localId ? { ...p, chassisId, tireId, ready } : p
      );
      this.broadcastLobbyState();
      this.checkAllReadyAndStart();
    } else if (this.hostConn && this.hostConn.open) {
      const msg: NetMessage = { type: 'player_update', chassisId, tireId, ready };
      this.hostConn.send(msg);
    }
  }

  updateHostSettings(next: RoomSettings) {
    if (!this.isHost) return;
    this.settings = next;
    this.broadcastLobbyState();
  }

  private checkAllReadyAndStart() {
    if (!this.isHost || this.players.length === 0) return;
    const allReady = this.players.every((p) => p.ready);
    if (!allReady) return;
    const seed = Math.floor(Math.random() * 100000);
    const startMsg: NetMessage = {
      type: 'start_race',
      settings: this.settings,
      players: this.players,
      seed,
    };
    this.broadcast(startMsg);
    this.callbacks.onRaceStart(this.settings, this.players, seed);
  }

  sendRaceMessage(msg: NetMessage) {
    if (this.isHost) {
      this.broadcast(msg);
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  sendReturnToLobby() {
    if (!this.isHost) return;
    this.players = this.players.map((p) => ({ ...p, ready: false }));
    this.broadcast({ type: 'return_to_lobby' });
    this.broadcastLobbyState();
    this.callbacks.onReturnToLobby();
  }

  private broadcast(msg: NetMessage) {
    for (const conn of this.connections.values()) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  destroy() {
    for (const c of this.connections.values()) {
      c.close();
    }
    this.connections.clear();
    if (this.hostConn) {
      this.hostConn.close();
      this.hostConn = null;
    }
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    this.players = [];
  }
}
