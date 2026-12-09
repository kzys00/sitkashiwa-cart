export type GameScreen = 'title' | 'lobby' | 'playing' | 'paused' | 'gameover';

export type PlayMode = 'solo' | 'host' | 'client';

export type CourseId = 'outer' | 'inner' | 'cross';

export type ChassisId = 'standard' | 'speedster' | 'buggy' | 'gt';

export type TireId = 'normal' | 'slick' | 'offroad' | 'roller';

export type ItemType =
  | 'nerikeshi'
  | 'mushroom'
  | 'pencil'
  | 'eraser'
  | 'ruler'
  | 'chalk_shield'
  | 'golden_compass';

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

export interface KeyBindings {
  jump: string; // e.g. 'ShiftLeft' or 'KeyE' (also supports ShiftRight when ShiftLeft is bound)
  item: string; // e.g. 'Space'
  accelerate: string; // e.g. 'KeyW' (ArrowUp always works as secondary)
  brake: string; // e.g. 'KeyS' (ArrowDown always works as secondary)
  left: string; // e.g. 'KeyA' (ArrowLeft always works as secondary)
  right: string; // e.g. 'KeyD' (ArrowRight always works as secondary)
}

export interface GameSettings {
  bindings: KeyBindings;
  muted: boolean;
}

export interface KartStats {
  maxSpeed: number;     // m/s (26 - 38)
  accel: number;        // m/s^2 (16 - 28)
  handling: number;     // rad/s turn rate (2.0 - 3.3)
  weight: number;       // 1 - 5
  offroadGrip: number;  // 0.45 - 0.92 speed retention off-road
}

export interface ChassisDef {
  id: ChassisId;
  name: string;
  subtitle: string;
  stats: KartStats;
  bodyStyle: 'balanced' | 'formula' | 'buggy' | 'gt';
}

export interface TireDef {
  id: TireId;
  name: string;
  subtitle: string;
  modifiers: {
    maxSpeed: number;
    accel: number;
    handling: number;
    weight: number;
    offroadGrip: number;
  };
  radius: number;
  width: number;
  treadColor: string;
  rimColor: string;
}

export interface RoomSettings {
  courseId: CourseId;
  laps: number;
  cpuCount: number;
  cpuDifficulty: CpuDifficulty;
  itemsEnabled: boolean;
}

export interface PlayerLobbyInfo {
  id: string;
  name: string;
  color: string;
  chassisId: ChassisId;
  tireId: TireId;
  ready: boolean;
  isHost: boolean;
  isCpu: boolean;
}

export interface KartState {
  id: string;
  name: string;
  color: string;
  chassisId: ChassisId;
  tireId: TireId;
  isCpu: boolean;
  isLocal: boolean;

  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // radians, 0 = +Z or -Z? Let's define: forward = (sin(heading), 0, cos(heading))
  speed: number;   // signed forward scalar speed
  steerAngle: number;
  grounded: boolean;

  // Effects
  boostTimer: number;   // Dash mushroom boost
  slowTimer: number;    // Kneaded eraser slow
  spinTimer: number;    // Pencil / Eraser / Ruler spin-out
  invulnTimer: number;  // Brief post-spin grace
  shieldTimer: number;  // Chalkboard eraser shield (blocks 1 hit)
  starTimer: number;    // Golden compass (invincible + super speed + knockback)
  pitRespawnTimer: number; // Falling into a jump gap rescue timer
  jumpSquash: number;   // Visual squash-stretch timer

  // Item & Race progress
  heldItem: ItemType | null;
  lap: number;          // 1..totalLaps
  waypointIdx: number;  // Nearest spline index 0..N-1
  trackProgress: number; // Continuous progress: (lap - 1) + normalizedT
  maxProgressReached: number;
  finished: boolean;
  finishTimeMs: number | null;
  rank: number;         // 1..totalRacers
}

export interface HazardEntity {
  id: string;
  type: 'nerikeshi' | 'pencil';
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotationY: number;
  settled: boolean;
  ttl: number;
}

export interface ProjectileEntity {
  id: string;
  type: 'eraser' | 'ruler';
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotationY: number;
  bouncesLeft: number;
  ttl: number;
}

export interface ItemBoxState {
  id: string;
  x: number;
  y: number;
  z: number;
  respawnTimer: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jumpJustPressed: boolean;
  itemJustPressed: boolean;
}

export interface NameplateProjection {
  id: string;
  name: string;
  color: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  distance: number;
}

export interface RaceHudState {
  countdown: number; // 3, 2, 1, 0 (GO!), -1 (running)
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  speedKmh: number;
  heldItem: ItemType | null;
  boostActive: boolean;
  slowActive: boolean;
  spinActive: boolean;
  shieldActive: boolean;
  starActive: boolean;
  elapsedMs: number;
  minimapKarts: Array<{
    id: string;
    x: number;
    z: number;
    color: string;
    isLocal: boolean;
  }>;
  nameplates: NameplateProjection[];
}

export interface RaceResultEntry {
  id: string;
  name: string;
  color: string;
  rank: number;
  finishTimeMs: number | null;
  isLocal: boolean;
  isCpu: boolean;
  chassisId: ChassisId;
  tireId: TireId;
}

// PeerJS wire protocol messages
export type NetMessage =
  | { type: 'join_request'; name: string; chassisId: ChassisId; tireId: TireId }
  | { type: 'welcome'; playerId: string; players: PlayerLobbyInfo[]; settings: RoomSettings }
  | { type: 'lobby_state'; players: PlayerLobbyInfo[]; settings: RoomSettings }
  | { type: 'player_update'; chassisId: ChassisId; tireId: TireId; ready: boolean; name?: string }
  | { type: 'start_race'; settings: RoomSettings; players: PlayerLobbyInfo[]; seed: number }
  | {
      type: 'kart_sync';
      id: string;
      x: number;
      y: number;
      z: number;
      heading: number;
      speed: number;
      steerAngle: number;
      boostTimer: number;
      slowTimer: number;
      spinTimer: number;
      shieldTimer: number;
      starTimer: number;
      lap: number;
      trackProgress: number;
      finished: boolean;
      finishTimeMs: number | null;
      heldItem: ItemType | null;
    }
  | {
      type: 'spawn_hazard';
      hazard: HazardEntity;
    }
  | {
      type: 'spawn_projectile';
      projectile: ProjectileEntity;
    }
  | {
      type: 'item_box_taken';
      boxId: string;
    }
  | {
      type: 'hazard_removed';
      hazardId: string;
    }
  | {
      type: 'projectile_removed';
      projectileId: string;
    }
  | {
      type: 'return_to_lobby';
    };
