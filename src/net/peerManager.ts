import Peer, { type DataConnection } from 'peerjs';
import {
  getAvailableChassisIds,
  getAvailableTireIds,
  PLAYER_COLORS,
} from '../game/catalog';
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

const ROOM_CODE_LENGTH = 6;
const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ROOM_DIGITS = '23456789';
const ROOM_ALNUM = ROOM_LETTERS + ROOM_DIGITS;
const PEER_ID_PREFIX = 'skgp6-';
const MAX_HUMAN_PLAYERS = 8;

export function normalizeRoomCode(raw: string): string {
  const halfWidth = raw.replace(/[！-～]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
  return halfWidth
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function generateRoomCode(): string {
  // Always include letters and digits for a short, readable 6-char alphanumeric code
  const chars: string[] = [
    ROOM_LETTERS[Math.floor(Math.random() * ROOM_LETTERS.length)],
    ROOM_LETTERS[Math.floor(Math.random() * ROOM_LETTERS.length)],
    ROOM_DIGITS[Math.floor(Math.random() * ROOM_DIGITS.length)],
    ROOM_DIGITS[Math.floor(Math.random() * ROOM_DIGITS.length)],
    ROOM_ALNUM[Math.floor(Math.random() * ROOM_ALNUM.length)],
    ROOM_ALNUM[Math.floor(Math.random() * ROOM_ALNUM.length)],
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function generateClientId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${rand}${ts}`;
}

function buildWsRoomUrl(params: Record<string, string>): string | null {
  if (typeof window === 'undefined' || !window.location?.host) return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams(params).toString();
  return `${proto}//${window.location.host}/ws/room?${query}`;
}

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

interface ClientTransport {
  channel: 'peerjs' | 'ws';
  isOpen: () => boolean;
  send: (msg: NetMessage) => void;
  close: () => void;
}

export class PeerRoomManager {
  private peer: Peer | null = null;
  private isHost = false;
  private localId = '';
  private roomId = '';
  private connections = new Map<string, ClientTransport>();
  private hostConn: DataConnection | null = null;
  private hostWs: WebSocket | null = null;
  private guestWs: WebSocket | null = null;
  private guestTransport: 'peerjs' | 'ws' | null = null;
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
  private inRace = false;
  private destroyed = false;
  private timers: number[] = [];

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

  private setManagedTimeout(fn: () => void, ms: number): number {
    const id = window.setTimeout(fn, ms);
    this.timers.push(id);
    return id;
  }

  private clearManagedTimers() {
    for (const id of this.timers) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    this.timers = [];
  }

  private clampParts(chassisId: ChassisId, tireId: TireId): { chassisId: ChassisId; tireId: TireId } {
    const availC = getAvailableChassisIds(this.settings.edition);
    const availT = getAvailableTireIds(this.settings.edition);
    return {
      chassisId: availC.includes(chassisId) ? chassisId : availC[0],
      tireId: availT.includes(tireId) ? tireId : availT[0],
    };
  }

  createRoom(
    hostName: string,
    chassisId: ChassisId,
    tireId: TireId,
    edition: GameEdition = 'shiba',
    courseId: CourseId = 'outer'
  ): Promise<string> {
    this.destroy();
    this.destroyed = false;
    this.isHost = true;
    this.inRace = false;
    this.colorCursor = 0;
    this.settings = {
      ...this.settings,
      edition,
      courseId,
    };
    this.callbacks.onStatusChange('connecting');

    return this.attemptCreateRoom(hostName, chassisId, tireId, 0);
  }

  private attemptCreateRoom(
    hostName: string,
    chassisId: ChassisId,
    tireId: TireId,
    attempt: number
  ): Promise<string> {
    const code = generateRoomCode();
    const hostPlayerId = `${PEER_ID_PREFIX}${code}`;
    this.roomId = code;
    this.localId = hostPlayerId;

    return new Promise((resolve, reject) => {
      let settled = false;
      let peerReady = false;
      let wsReady = false;
      let peerFailed = false;
      let wsFailed = false;

      const finishSuccess = () => {
        if (settled || this.destroyed) return;
        settled = true;
        this.clearManagedTimers();
        const clamped = this.clampParts(chassisId, tireId);
        const hostPlayer: PlayerLobbyInfo = {
          id: hostPlayerId,
          name: hostName.trim().slice(0, 14) || 'ホスト',
          color: PLAYER_COLORS[0],
          chassisId: clamped.chassisId,
          tireId: clamped.tireId,
          ready: false,
          isHost: true,
          isCpu: false,
        };
        this.colorCursor = 1;
        this.players = [hostPlayer];
        this.callbacks.onStatusChange('connected');
        this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
        resolve(code);
      };

      const retryWithNewCode = () => {
        if (settled || this.destroyed) return;
        settled = true;
        this.cleanupSocketsAndPeer();
        if (attempt >= 3) {
          const msg = 'ルームの作成に失敗しました。もう一度お試しください。';
          this.callbacks.onStatusChange('error', msg);
          reject(new Error(msg));
          return;
        }
        this.attemptCreateRoom(hostName, chassisId, tireId, attempt + 1).then(resolve, reject);
      };

      const failAll = (msg: string) => {
        if (settled || this.destroyed) return;
        settled = true;
        this.clearManagedTimers();
        this.callbacks.onStatusChange('error', msg);
        reject(new Error(msg));
      };

      const peer = new Peer(hostPlayerId, PEER_CONFIG);
      this.peer = peer;

      const wsUrl = buildWsRoomUrl({ role: 'host', room: code, clientId: hostPlayerId });
      if (wsUrl) {
        try {
          const ws = new WebSocket(wsUrl);
          this.hostWs = ws;

          ws.onmessage = (ev) => {
            if (this.destroyed || this.hostWs !== ws) return;
            try {
              const payload = JSON.parse(String(ev.data)) as {
                kind?: string;
                code?: string;
                fromId?: string;
                clientId?: string;
                msg?: NetMessage;
              };
              if (payload.kind === 'room_ready') {
                wsReady = true;
                if (peerReady || peerFailed) {
                  finishSuccess();
                }
                return;
              }
              if (payload.kind === 'error' && payload.code === 'ROOM_TAKEN') {
                wsFailed = true;
                if (!settled) retryWithNewCode();
                return;
              }
              if (payload.kind === 'msg' && payload.fromId && payload.msg) {
                const senderId = payload.fromId;
                const transport: ClientTransport = {
                  channel: 'ws',
                  isOpen: () => ws.readyState === WebSocket.OPEN,
                  send: (m) => {
                    if (ws.readyState === WebSocket.OPEN) {
                      ws.send(JSON.stringify({ kind: 'send', targetId: senderId, msg: m }));
                    }
                  },
                  close: () => {
                    // guest socket lives on server relay
                  },
                };
                this.handleHostIncoming(senderId, payload.msg, transport);
                return;
              }
              if (payload.kind === 'guest_left' && payload.clientId) {
                const existing = this.connections.get(payload.clientId);
                if (existing?.channel === 'ws') {
                  this.removePlayer(payload.clientId);
                }
              }
            } catch {
              // ignore malformed relay frame
            }
          };

          ws.onerror = () => {
            wsFailed = true;
            if (peerFailed) {
              failAll('通信サーバーへの接続に失敗しました');
            }
          };

          ws.onclose = () => {
            if (!settled && !wsReady) {
              wsFailed = true;
            }
          };
        } catch {
          wsFailed = true;
        }
      } else {
        wsFailed = true;
      }

      peer.on('open', () => {
        if (this.destroyed || this.peer !== peer) return;
        peerReady = true;
        finishSuccess();
      });

      peer.on('connection', (conn) => {
        if (this.destroyed || this.peer !== peer) return;
        this.setupHostPeerConnection(conn);
      });

      peer.on('error', (err) => {
        if (this.destroyed || this.peer !== peer) return;
        if (err.type === 'unavailable-id' && !settled) {
          retryWithNewCode();
          return;
        }
        peerFailed = true;
        if (!settled) {
          if (wsReady) {
            finishSuccess();
          } else if (wsFailed) {
            failAll(`通信エラー: ${err.type || err.message}`);
          }
        }
      });

      // If PeerJS broker is slow/blocked while local WebSocket room is ready, proceed immediately
      this.setManagedTimeout(() => {
        if (!settled && wsReady) {
          finishSuccess();
        }
      }, 2200);

      this.setManagedTimeout(() => {
        if (!settled) {
          if (wsReady || peerReady) {
            finishSuccess();
          } else {
            failAll('サーバーへの接続がタイムアウトしました');
          }
        }
      }, 12000);
    });
  }

  joinRoom(
    targetRoomId: string,
    playerName: string,
    chassisId: ChassisId,
    tireId: TireId
  ): Promise<void> {
    this.destroy();
    this.destroyed = false;
    this.isHost = false;

    const code = normalizeRoomCode(targetRoomId);
    if (code.length !== ROOM_CODE_LENGTH) {
      const msg = '英数字6文字のルームコードを入力してください';
      this.callbacks.onStatusChange('error', msg);
      return Promise.reject(new Error(msg));
    }

    this.roomId = code;
    const myId = generateClientId('p');
    this.localId = myId;
    this.guestTransport = null;
    this.callbacks.onStatusChange('connecting');

    const hostPeerId = `${PEER_ID_PREFIX}${code}`;
    const joinReq: NetMessage = {
      type: 'join_request',
      name: playerName.trim().slice(0, 14) || 'プレイヤー',
      chassisId,
      tireId,
    };

    return new Promise((resolve, reject) => {
      let settled = false;
      let peerUnavailable = false;
      let peerErrored = false;
      let wsRoomNotFound = false;
      let wsErrored = false;
      let wsStarted = false;
      let peerRetryInterval: number | null = null;
      let wsRetryInterval: number | null = null;

      const clearIntervals = () => {
        if (peerRetryInterval !== null) {
          window.clearInterval(peerRetryInterval);
          peerRetryInterval = null;
        }
        if (wsRetryInterval !== null) {
          window.clearInterval(wsRetryInterval);
          wsRetryInterval = null;
        }
      };

      const failJoin = (msg: string) => {
        if (settled || this.destroyed) return;
        settled = true;
        clearIntervals();
        this.clearManagedTimers();
        this.cleanupSocketsAndPeer();
        this.callbacks.onStatusChange('error', msg);
        reject(new Error(msg));
      };

      const completeJoin = (
        transport: 'peerjs' | 'ws',
        welcomeMsg: Extract<NetMessage, { type: 'welcome' }>
      ) => {
        if (settled || this.destroyed) return;
        settled = true;
        this.guestTransport = transport;
        clearIntervals();
        this.clearManagedTimers();

        if (transport === 'peerjs' && this.guestWs) {
          try {
            this.guestWs.close();
          } catch {
            // ignore
          }
          this.guestWs = null;
        } else if (transport === 'ws' && this.hostConn) {
          try {
            this.hostConn.close();
          } catch {
            // ignore
          }
          this.hostConn = null;
        }

        this.localId = welcomeMsg.playerId;
        this.players = welcomeMsg.players;
        this.settings = welcomeMsg.settings;
        this.callbacks.onStatusChange('connected');
        this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
        resolve();
      };

      const maybeFailEarly = () => {
        if (settled || this.destroyed) return;
        if (wsRoomNotFound && (peerUnavailable || peerErrored)) {
          failJoin(`ルームコード「${code}」が見つかりません（ホストが待機中か確認してください）`);
        } else if (wsErrored && peerErrored) {
          failJoin('ルームへの接続に失敗しました。コードと通信状態を確認してください。');
        }
      };

      const startWsFallback = () => {
        if (wsStarted || settled || this.destroyed) return;
        wsStarted = true;
        const wsUrl = buildWsRoomUrl({ role: 'guest', room: code, clientId: myId });
        if (!wsUrl) {
          wsErrored = true;
          maybeFailEarly();
          return;
        }
        try {
          const ws = new WebSocket(wsUrl);
          this.guestWs = ws;

          ws.onmessage = (ev) => {
            if (this.destroyed || this.guestWs !== ws) return;
            try {
              const payload = JSON.parse(String(ev.data)) as {
                kind?: string;
                code?: string;
                msg?: NetMessage;
              };

              if (payload.kind === 'error') {
                if (payload.code === 'ROOM_NOT_FOUND') {
                  wsRoomNotFound = true;
                } else {
                  wsErrored = true;
                }
                maybeFailEarly();
                return;
              }

              if (payload.kind === 'joined') {
                if (settled) {
                  ws.close();
                  return;
                }
                const sendReq = () => {
                  if (!settled && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ kind: 'send', msg: joinReq }));
                  }
                };
                sendReq();
                wsRetryInterval = window.setInterval(() => {
                  if (settled || ws.readyState !== WebSocket.OPEN) {
                    if (wsRetryInterval !== null) {
                      window.clearInterval(wsRetryInterval);
                      wsRetryInterval = null;
                    }
                    return;
                  }
                  sendReq();
                }, 900);
                this.timers.push(wsRetryInterval);
                return;
              }

              if (payload.kind === 'host_closed') {
                if (!settled) {
                  wsRoomNotFound = true;
                  maybeFailEarly();
                } else if (this.guestTransport === 'ws') {
                  this.callbacks.onStatusChange('error', 'ホストとの接続が切断されました');
                }
                return;
              }

              if (payload.kind === 'msg' && payload.msg) {
                const msg = payload.msg;
                if (msg.type === 'welcome') {
                  completeJoin('ws', msg);
                  return;
                }
                if (msg.type === 'join_rejected') {
                  failJoin(msg.reason);
                  return;
                }
                if (settled && this.guestTransport === 'ws') {
                  this.handleClientMessage(msg);
                }
              }
            } catch {
              // ignore malformed message
            }
          };

          ws.onerror = () => {
            wsErrored = true;
            maybeFailEarly();
          };

          ws.onclose = () => {
            if (settled && !this.destroyed && this.guestTransport === 'ws') {
              this.callbacks.onStatusChange('error', 'ホストとの接続が切断されました');
            }
          };
        } catch {
          wsErrored = true;
          maybeFailEarly();
        }
      };

      const peer = new Peer(myId, PEER_CONFIG);
      this.peer = peer;

      peer.on('open', () => {
        if (this.destroyed || settled || this.peer !== peer) return;
        const conn = peer.connect(hostPeerId, { reliable: true, serialization: 'json' });
        this.hostConn = conn;

        conn.on('open', () => {
          if (settled || this.destroyed) return;
          try {
            conn.send(joinReq);
          } catch {
            // ignore
          }
          peerRetryInterval = window.setInterval(() => {
            if (settled || !conn.open) {
              if (peerRetryInterval !== null) {
                window.clearInterval(peerRetryInterval);
                peerRetryInterval = null;
              }
              return;
            }
            try {
              conn.send(joinReq);
            } catch {
              // ignore
            }
          }, 900);
          this.timers.push(peerRetryInterval);
        });

        conn.on('data', (raw) => {
          if (this.destroyed) return;
          const msg = raw as NetMessage;
          if (msg.type === 'welcome') {
            completeJoin('peerjs', msg);
            return;
          }
          if (msg.type === 'join_rejected') {
            failJoin(msg.reason);
            return;
          }
          if (settled && this.guestTransport === 'peerjs') {
            this.handleClientMessage(msg);
          }
        });

        conn.on('close', () => {
          if (settled && !this.destroyed && this.guestTransport === 'peerjs') {
            this.callbacks.onStatusChange('error', 'ホストとの接続が切断されました');
          }
        });

        conn.on('error', () => {
          peerErrored = true;
          if (!settled) {
            startWsFallback();
            maybeFailEarly();
          }
        });
      });

      peer.on('error', (err) => {
        if (this.destroyed || this.peer !== peer) return;
        if (err.type === 'peer-unavailable') {
          peerUnavailable = true;
        }
        peerErrored = true;
        if (!settled) {
          startWsFallback();
          maybeFailEarly();
        }
      });

      // Kick off server relay backup if PeerJS ICE hasn't completed handshake within 1s
      this.setManagedTimeout(() => {
        if (!settled) {
          startWsFallback();
        }
      }, 1000);

      this.setManagedTimeout(() => {
        if (!settled) {
          failJoin('ルームが見つからないか、接続がタイムアウトしました');
        }
      }, 12000);
    });
  }

  private setupHostPeerConnection(conn: DataConnection) {
    const peerId = conn.peer;
    const transport: ClientTransport = {
      channel: 'peerjs',
      isOpen: () => conn.open,
      send: (m) => {
        if (conn.open) {
          try {
            conn.send(m);
          } catch {
            // ignore
          }
        }
      },
      close: () => {
        try {
          conn.close();
        } catch {
          // ignore
        }
      },
    };

    conn.on('data', (raw) => {
      if (this.destroyed) return;
      this.handleHostIncoming(peerId, raw as NetMessage, transport);
    });

    conn.on('close', () => {
      const current = this.connections.get(peerId);
      if (current === transport) {
        this.removePlayer(peerId);
      }
    });

    conn.on('error', () => {
      const current = this.connections.get(peerId);
      if (current === transport) {
        this.removePlayer(peerId);
      }
    });
  }

  private handleHostIncoming(playerId: string, msg: NetMessage, transport: ClientTransport) {
    if (msg.type === 'join_request') {
      const existing = this.players.find((p) => p.id === playerId);
      if (!existing && this.inRace) {
        transport.send({ type: 'join_rejected', reason: 'レース進行中のため参加できません' });
        return;
      }
      if (!existing && this.players.length >= MAX_HUMAN_PLAYERS) {
        transport.send({
          type: 'join_rejected',
          reason: `ルームが満員です（最大${MAX_HUMAN_PLAYERS}人）`,
        });
        return;
      }

      const prevTransport = this.connections.get(playerId);
      if (prevTransport && prevTransport !== transport && prevTransport.channel !== transport.channel) {
        prevTransport.close();
      }
      this.connections.set(playerId, transport);

      const clamped = this.clampParts(msg.chassisId, msg.tireId);
      const assignedColor = existing
        ? existing.color
        : PLAYER_COLORS[this.colorCursor++ % PLAYER_COLORS.length];

      const playerInfo: PlayerLobbyInfo = {
        id: playerId,
        name: msg.name.trim().slice(0, 14) || 'プレイヤー',
        color: assignedColor,
        chassisId: clamped.chassisId,
        tireId: clamped.tireId,
        ready: existing ? existing.ready : false,
        isHost: false,
        isCpu: false,
      };

      if (existing) {
        this.players = this.players.map((p) => (p.id === playerId ? playerInfo : p));
      } else {
        this.players = [...this.players, playerInfo];
      }

      const welcome: NetMessage = {
        type: 'welcome',
        playerId,
        players: this.players,
        settings: this.settings,
      };
      transport.send(welcome);
      this.broadcastLobbyState();
      return;
    }

    if (msg.type === 'player_update') {
      const clamped = this.clampParts(msg.chassisId, msg.tireId);
      this.players = this.players.map((p) =>
        p.id === playerId
          ? {
              ...p,
              chassisId: clamped.chassisId,
              tireId: clamped.tireId,
              ready: msg.ready,
              name: msg.name ? msg.name.trim().slice(0, 14) || p.name : p.name,
            }
          : p
      );
      this.broadcastLobbyState();
      this.checkAllReadyAndStart();
      return;
    }

    if (
      msg.type === 'kart_sync' ||
      msg.type === 'spawn_hazard' ||
      msg.type === 'spawn_projectile' ||
      msg.type === 'item_box_taken' ||
      msg.type === 'hazard_removed' ||
      msg.type === 'projectile_removed'
    ) {
      for (const [otherId, t] of this.connections.entries()) {
        if (otherId !== playerId && t.isOpen()) {
          t.send(msg);
        }
      }
      this.callbacks.onRaceMessage(msg);
    }
  }

  private removePlayer(playerId: string) {
    this.connections.delete(playerId);
    const before = this.players.length;
    this.players = this.players.filter((p) => p.id !== playerId);
    if (this.players.length !== before) {
      this.broadcastLobbyState();
    }
  }

  private handleClientMessage(msg: NetMessage) {
    if (msg.type === 'lobby_state') {
      this.players = msg.players;
      this.settings = msg.settings;
      this.callbacks.onLobbyUpdate(this.players, this.settings, this.localId);
      return;
    }
    if (msg.type === 'start_race') {
      this.inRace = true;
      this.players = msg.players;
      this.settings = msg.settings;
      this.callbacks.onRaceStart(msg.settings, msg.players, msg.seed);
      return;
    }
    if (msg.type === 'return_to_lobby') {
      this.inRace = false;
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

  private sendClientToHost(msg: NetMessage) {
    if (this.guestTransport === 'peerjs' && this.hostConn && this.hostConn.open) {
      try {
        this.hostConn.send(msg);
      } catch {
        // ignore
      }
    } else if (this.guestTransport === 'ws' && this.guestWs && this.guestWs.readyState === WebSocket.OPEN) {
      try {
        this.guestWs.send(JSON.stringify({ kind: 'send', msg }));
      } catch {
        // ignore
      }
    }
  }

  updateLocalPlayer(chassisId: ChassisId, tireId: TireId, ready: boolean) {
    if (this.isHost) {
      const clamped = this.clampParts(chassisId, tireId);
      this.players = this.players.map((p) =>
        p.id === this.localId
          ? { ...p, chassisId: clamped.chassisId, tireId: clamped.tireId, ready }
          : p
      );
      this.broadcastLobbyState();
      this.checkAllReadyAndStart();
    } else {
      this.sendClientToHost({ type: 'player_update', chassisId, tireId, ready });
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
    this.inRace = true;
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
    } else {
      this.sendClientToHost(msg);
    }
  }

  sendReturnToLobby() {
    if (!this.isHost) return;
    this.inRace = false;
    this.players = this.players.map((p) => ({ ...p, ready: false }));
    this.broadcast({ type: 'return_to_lobby' });
    this.broadcastLobbyState();
    this.callbacks.onReturnToLobby();
  }

  private broadcast(msg: NetMessage) {
    for (const transport of this.connections.values()) {
      if (transport.isOpen()) {
        transport.send(msg);
      }
    }
  }

  private cleanupSocketsAndPeer() {
    for (const t of this.connections.values()) {
      t.close();
    }
    this.connections.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    if (this.hostWs) {
      try {
        this.hostWs.close();
      } catch {
        // ignore
      }
      this.hostWs = null;
    }
    if (this.guestWs) {
      try {
        this.guestWs.close();
      } catch {
        // ignore
      }
      this.guestWs = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  destroy() {
    this.destroyed = true;
    this.inRace = false;
    this.guestTransport = null;
    this.clearManagedTimers();
    this.cleanupSocketsAndPeer();
    this.players = [];
  }
}
