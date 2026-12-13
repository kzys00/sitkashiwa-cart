import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from '../game/audio';
import { ULTRA_SENSHU_OFFSET } from '../game/campus';
import {
  computeKartStats,
  CPU_NAMES,
  getAvailableChassisIds,
  getAvailableTireIds,
  getEditionFromCourseId,
  PLAYER_COLORS,
  SENSHU_CPU_NAMES,
} from '../game/catalog';
import { fetchGeminiCpuStrategies } from '../game/geminiCpu';
import {
  buildCampusAndTrackScene,
  buildHazardMesh,
  buildKartMesh,
  buildProjectileMesh,
  detectSoftwareWebGL,
  disposeObject3D,
  type BuiltCampusScene,
  type KartMeshRig,
} from '../game/models';
import {
  areAllKartsFinished,
  buildFinalRaceResults,
  computeCpuInput,
  computeRankings,
  createInitialKartState,
  resolveKartToKartCollisions,
  SLIPSTREAM_CHARGE_SECONDS,
  stepHazardsAndProjectiles,
  stepKartPhysics,
  stepSlipstream,
  useKartItem,
} from '../game/physics';
import { createContactShadowTexture } from '../game/textures';
import { COURSES, getStartingGridSlot, resolveBuildingCollision } from '../game/tracks';
import type {
  CpuAiDirective,
  GameScreen,
  HazardEntity,
  InputState,
  ItemBoxState,
  KartState,
  KeyBindings,
  NameplateProjection,
  NetMessage,
  PlayerLobbyInfo,
  ProjectileEntity,
  QualityMode,
  RaceHudState,
  RaceReplayData,
  RaceResultEntry,
  ReplayFrame,
  RoomSettings,
} from '../game/types';
import type { PeerRoomManager } from '../net/peerManager';

interface RaceViewportProps {
  screen: GameScreen;
  raceSessionId: number;
  settings: RoomSettings;
  lobbyPlayers: PlayerLobbyInfo[];
  localPlayerId: string;
  bindings: KeyBindings;
  steerSensitivity?: number;
  quality: QualityMode;
  peerManager: PeerRoomManager | null;
  onHudUpdate: (hud: RaceHudState) => void;
  onRaceFinish: (results: RaceResultEntry[], replay: RaceReplayData) => void;
  onStatusBanner: (msg: string | null) => void;
  registerNetHandler: (handler: (msg: NetMessage) => void) => void;
}

// Pre-allocated scratch vectors (Zero-GC in animation loop)
const _camDesired = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

const PARTICLE_POOL_SIZE = 96;

export function RaceViewport({
  screen,
  raceSessionId,
  settings,
  lobbyPlayers,
  localPlayerId,
  bindings,
  steerSensitivity = 1.0,
  quality,
  peerManager,
  onHudUpdate,
  onRaceFinish,
  onStatusBanner,
  registerNetHandler,
}: RaceViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Store latest props in refs so WebGLRenderer mounts once and never resets
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lobbyPlayersRef = useRef(lobbyPlayers);
  lobbyPlayersRef.current = lobbyPlayers;
  const localPlayerIdRef = useRef(localPlayerId);
  localPlayerIdRef.current = localPlayerId;
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  const steerSensitivityRef = useRef(steerSensitivity);
  steerSensitivityRef.current = steerSensitivity;
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const peerManagerRef = useRef(peerManager);
  peerManagerRef.current = peerManager;
  const onHudUpdateRef = useRef(onHudUpdate);
  onHudUpdateRef.current = onHudUpdate;
  const onRaceFinishRef = useRef(onRaceFinish);
  onRaceFinishRef.current = onRaceFinish;
  const onStatusBannerRef = useRef(onStatusBanner);
  onStatusBannerRef.current = onStatusBanner;

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const softwareGlRef = useRef(false);
  const cpuDirectivesRef = useRef<Map<string, CpuAiDirective>>(new Map());
  const geminiPendingRef = useRef(false);
  const geminiLastFetchMsRef = useRef(0);
  const geminiErrorLoggedRef = useRef(false);
  const geminiAbortRef = useRef<AbortController | null>(null);

  // Mutable simulation state shared between scene setup & session resets
  const simRef = useRef<{
    rebuildSession: () => void;
    handleNetMessage: (msg: NetMessage) => void;
  } | null>(null);

  useEffect(() => {
    registerNetHandler((msg) => {
      simRef.current?.handleNetMessage(msg);
    });
  }, [registerNetHandler]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    softwareGlRef.current = isSoftwareGl;
    const initialLowPerf = isSoftwareGl || qualityRef.current === 'light';

    const renderer = new THREE.WebGLRenderer({
      antialias: !initialLowPerf,
      powerPreference: 'high-performance',
    });
    rendererRef.current = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(initialLowPerf ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = !initialLowPerf;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.5,
      1650
    );
    camera.position.set(-105, 58, 175);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();

    // Pooled Zero-GC Particles
    const pGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    const pMat = new THREE.MeshBasicMaterial({ color: '#FDE047' });
    const pInstanced = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    pInstanced.frustumCulled = false;
    scene.add(pInstanced);

    const particlePool: ParticleSlot[] = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      scale: 0,
    }));
    let particleCursor = 0;

    const spawnParticles = (x: number, y: number, z: number, count: number, spread = 5) => {
      for (let i = 0; i < count; i++) {
        const slot = particlePool[particleCursor % PARTICLE_POOL_SIZE];
        particleCursor += 1;
        slot.active = true;
        slot.x = x;
        slot.y = y + 0.35;
        slot.z = z;
        slot.vx = (Math.random() - 0.5) * spread;
        slot.vy = 2 + Math.random() * 4;
        slot.vz = (Math.random() - 0.5) * spread;
        slot.life = 0.45 + Math.random() * 0.25;
        slot.maxLife = slot.life;
        slot.scale = 0.8 + Math.random() * 0.7;
      }
    };

    // Active scene state
    let builtCampus: BuiltCampusScene | null = null;
    let karts: KartState[] = [];
    let kartSteps = new Map<string, number>();
    let kartRigs = new Map<string, KartMeshRig>();
    let hazards: HazardEntity[] = [];
    let hazardMeshes = new Map<string, THREE.Group>();
    let projectiles: ProjectileEntity[] = [];
    let projectileMeshes = new Map<string, THREE.Group>();
    let itemBoxes: ItemBoxState[] = [];
    let countdownValue = 3;
    let countdownTimer = 3.0;
    let raceElapsedMs = 0;
    let raceFinishNotified = false;
    let localGoalAnnounced = false;
    let finishTimerId: number | null = null;
    let lastBeepSec = 3;
    let bannerTimer = 0;
    let netSyncAccum = 0;
    let hudAccum = 0;
    let replayAccum = 0;
    let replayFrames: ReplayFrame[] = [];
    let trauma = 0;
    let prevLocalLap = 1;
    let flyoverAngle = 0.4;
    let lastTimeMs = performance.now();

    // Input tracking on window
    const keysDown = new Set<string>();
    let itemBuffered = false;

    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current !== 'playing') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!keysDown.has(e.code)) {
        if (e.code === bindingsRef.current.item) itemBuffered = true;
      }
      keysDown.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
    };

    const clearInputs = () => {
      keysDown.clear();
      itemBuffered = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);

    let slowFrames = 0;
    let autoDowngraded = false;

    const clearDynamicEntities = () => {
      for (const rig of kartRigs.values()) {
        scene.remove(rig.root);
        disposeObject3D(rig.root);
      }
      kartRigs.clear();
      for (const hm of hazardMeshes.values()) {
        scene.remove(hm);
        disposeObject3D(hm);
      }
      hazardMeshes.clear();
      for (const pm of projectileMeshes.values()) {
        scene.remove(pm);
        disposeObject3D(pm);
      }
      projectileMeshes.clear();
      hazards = [];
      projectiles = [];
      for (const p of particlePool) {
        p.active = false;
        p.y = -100;
      }
    };

    const triggerGeminiCpuUpdate = (
      course: (typeof COURSES)[keyof typeof COURSES],
      curSettings: RoomSettings,
      activeKarts: KartState[],
      activeHazards: HazardEntity[],
      unifiedMaxSpeed: number,
      nowMs: number
    ) => {
      if (geminiPendingRef.current) return;
      if (!activeKarts.some((k) => (k.isCpu && !k.finished) || (k.isLocal && k.finished))) return;

      geminiPendingRef.current = true;
      geminiLastFetchMsRef.current = nowMs;
      const ctrl = new AbortController();
      geminiAbortRef.current = ctrl;

      void fetchGeminiCpuStrategies({
        course,
        difficulty: curSettings.cpuDifficulty,
        totalLaps: curSettings.laps,
        karts: activeKarts,
        hazards: activeHazards,
        unifiedMaxSpeed,
        signal: ctrl.signal,
      })
        .then((res) => {
          if (disposed || ctrl.signal.aborted) return;
          if (res.ok) {
            for (const strat of res.data.strategies) {
              cpuDirectivesRef.current.set(strat.id, strat);
            }
          } else if (!geminiErrorLoggedRef.current) {
            geminiErrorLoggedRef.current = true;
            console.warn('[Gemini CPU]', res.error);
          }
        })
        .finally(() => {
          if (geminiAbortRef.current === ctrl) {
            geminiAbortRef.current = null;
          }
          geminiPendingRef.current = false;
        });
    };

    const rebuildSession = () => {
      geminiAbortRef.current?.abort();
      geminiAbortRef.current = null;
      geminiPendingRef.current = false;
      geminiLastFetchMsRef.current = 0;
      geminiErrorLoggedRef.current = false;
      cpuDirectivesRef.current.clear();

      clearDynamicEntities();
      clearInputs();

      const curSettings = settingsRef.current;
      const course = COURSES[curSettings.courseId];
      const curLowPerf = isSoftwareGl || qualityRef.current === 'light' || autoDowngraded;

      if (builtCampus) {
        scene.remove(builtCampus.worldGroup);
        for (const d of builtCampus.disposables) d.dispose();
        builtCampus = null;
      }

      builtCampus = buildCampusAndTrackScene(scene, course, maxAniso, isSoftwareGl, curLowPerf);

      // Build Item Box logical states
      itemBoxes = course.itemBoxCoords.map((pt, idx) => ({
        id: `box_${idx}`,
        x: pt.x,
        y: 0,
        z: pt.z,
        respawnTimer: 0,
      }));

      // Build Racers list: human lobby players + CPU fillers matching edition
      const activeEdition = curSettings.edition ?? getEditionFromCourseId(curSettings.courseId);
      const chassisIds = getAvailableChassisIds(activeEdition);
      const tireIds = getAvailableTireIds(activeEdition);
      const cpuPool = activeEdition === 'shiba' ? CPU_NAMES : SENSHU_CPU_NAMES;

      const humans = lobbyPlayersRef.current;
      const racers: PlayerLobbyInfo[] =
        humans.length > 0
          ? humans.map((p) => ({
              ...p,
              chassisId: chassisIds.includes(p.chassisId) ? p.chassisId : chassisIds[0],
              tireId: tireIds.includes(p.tireId) ? p.tireId : tireIds[0],
            }))
          : [
              {
                id: localPlayerIdRef.current || 'local',
                name: 'プレイヤー',
                color: PLAYER_COLORS[0],
                chassisId: chassisIds[0],
                tireId: tireIds[0],
                ready: true,
                isHost: true,
                isCpu: false,
              },
            ];

      for (let c = 0; c < curSettings.cpuCount; c++) {
        const colorIdx = (racers.length + c) % PLAYER_COLORS.length;
        racers.push({
          id: `cpu_${c}`,
          name: cpuPool[c % cpuPool.length],
          color: PLAYER_COLORS[colorIdx],
          chassisId: chassisIds[(c + 1) % chassisIds.length],
          tireId: tireIds[(c + 2) % tireIds.length],
          ready: true,
          isHost: false,
          isCpu: true,
        });
      }

      karts = [];
      kartSteps = new Map();

      racers.forEach((r, slotIdx) => {
        const slot = getStartingGridSlot(course, slotIdx);
        const isLocal = !r.isCpu && r.id === (localPlayerIdRef.current || racers[0].id);
        const { kart, accumulatedSteps } = createInitialKartState({
          id: r.id,
          name: r.name,
          color: r.color,
          chassisId: r.chassisId,
          tireId: r.tireId,
          isCpu: r.isCpu,
          isLocal,
          spawnX: slot.x,
          spawnZ: slot.z,
          spawnHeading: slot.heading,
          course,
        });
        karts.push(kart);
        kartSteps.set(kart.id, accumulatedSteps);

        const rig = buildKartMesh(r.chassisId, r.tireId, r.color, shadowTex, !curLowPerf);
        rig.root.position.set(kart.x, kart.y, kart.z);
        rig.root.rotation.y = kart.heading;
        scene.add(rig.root);
        kartRigs.set(kart.id, rig);
      });

      const localKart = karts.find((k) => k.isLocal) ?? karts[0];
      if (localKart && screenRef.current !== 'title') {
        const fx = Math.sin(localKart.heading);
        const fz = Math.cos(localKart.heading);
        camera.position.set(localKart.x - fx * 9.5, localKart.y + 4.8, localKart.z - fz * 9.5);
        camera.lookAt(localKart.x + fx * 6, localKart.y + 1.5, localKart.z + fz * 6);
      }

      countdownValue = 3;
      countdownTimer = 3.0;
      lastBeepSec = 3;
      raceElapsedMs = 0;
      raceFinishNotified = false;
      localGoalAnnounced = false;
      replayAccum = 0;
      replayFrames = [];
      hudAccum = 0.07;
      if (finishTimerId !== null) {
        window.clearTimeout(finishTimerId);
        finishTimerId = null;
      }
      prevLocalLap = 1;
      trauma = 0;
      onStatusBannerRef.current(null);

      if (screenRef.current === 'playing' && (!peerManagerRef.current || peerManagerRef.current.getIsHost())) {
        const refKart = localKart ?? karts[0];
        const baselineMax = refKart
          ? computeKartStats(refKart.chassisId, refKart.tireId).maxSpeed
          : computeKartStats('standard', 'normal').maxSpeed;
        triggerGeminiCpuUpdate(course, curSettings, karts, hazards, baselineMax, performance.now());
      }

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Reset frame clock after scene compile so "3" gets a full, exact 1.0s interval
      lastTimeMs = performance.now();
      if (screenRef.current === 'playing') {
        soundEngine.playCountdownBeep(3);
      }
    };

    const handleNetMessage = (msg: NetMessage) => {
      if (msg.type === 'kart_sync') {
        const target = karts.find((k) => k.id === msg.id);
        if (target && !target.isLocal) {
          target.x = msg.x;
          target.y = msg.y;
          target.z = msg.z;
          target.heading = msg.heading;
          target.speed = msg.speed;
          target.steerAngle = msg.steerAngle;
          target.boostTimer = msg.boostTimer;
          target.slowTimer = msg.slowTimer;
          target.spinTimer = msg.spinTimer;
          target.shieldTimer = msg.shieldTimer;
          target.starTimer = msg.starTimer;
          target.lap = msg.lap;
          target.trackProgress = msg.trackProgress;
          target.finished = msg.finished;
          target.finishTimeMs = msg.finishTimeMs;
          target.heldItem = msg.heldItem;
        }
      } else if (msg.type === 'spawn_hazard') {
        if (!hazards.some((h) => h.id === msg.hazard.id)) {
          hazards.push(msg.hazard);
        }
      } else if (msg.type === 'spawn_projectile') {
        if (!projectiles.some((p) => p.id === msg.projectile.id)) {
          projectiles.push(msg.projectile);
        }
      } else if (msg.type === 'item_box_taken') {
        const b = itemBoxes.find((ib) => ib.id === msg.boxId);
        if (b) b.respawnTimer = 4.0;
      }
    };

    simRef.current = { rebuildSession, handleNetMessage };
    rebuildSession();

    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const nowMs = performance.now();
      const rawDt = Math.max(0.001, (nowMs - lastTimeMs) / 1000);
      lastTimeMs = nowMs;

      // Adaptive performance guard for lower-spec PCs in 'auto' mode
      if (!isSoftwareGl && qualityRef.current === 'auto' && !autoDowngraded && rawDt < 0.25) {
        if (rawDt > 0.032) {
          slowFrames += 1;
          if (slowFrames >= 45) {
            autoDowngraded = true;
            renderer.setPixelRatio(1);
            renderer.shadowMap.enabled = false;
            scene.traverse((obj) => {
              if (obj instanceof THREE.DirectionalLight) {
                obj.castShadow = false;
              }
            });
          }
        } else if (slowFrames > 0) {
          slowFrames -= 1;
        }
      }

      // Sub-step elapsed time in chunks <= 0.05s so software WebGL stays real-time without tunneling
      const totalFrameDt = Math.min(rawDt, 0.25);
      const subSteps = Math.max(1, Math.ceil(totalFrameDt / 0.05));
      const dt = totalFrameDt / subSteps;
      const curScreen = screenRef.current;
      const curSettings = settingsRef.current;
      const course = COURSES[curSettings.courseId];

      // 1. Title Live World Camera Flyover
      if (curScreen === 'title') {
        flyoverAngle += totalFrameDt * 0.14;
        const isUltra = curSettings.courseId === 'ultra_grand';
        const centerX = isUltra ? ULTRA_SENSHU_OFFSET.x * 0.5 : 0;
        const rx = isUltra ? 430 : 225;
        const rz = isUltra ? 305 : 235;
        const camY = isUltra ? 148 : 82;
        const camX = centerX + Math.cos(flyoverAngle) * rx;
        const camZ = Math.sin(flyoverAngle) * rz;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(centerX, isUltra ? 10 : 8, isUltra ? 0 : -10);
        camera.fov = 56;
        camera.updateProjectionMatrix();

        // Ambient demo karts cruising on the title backdrop
        for (let step = 0; step < subSteps; step++) {
          karts.forEach((k, idx) => {
            const { input } = computeCpuInput(k, course, 'normal', karts, idx, undefined, hazards);
            const steps = kartSteps.get(k.id) ?? 0;
            const res = stepKartPhysics(k, steps, input, course, 99, 0, dt, true);
            kartSteps.set(k.id, res.accumulatedSteps);
          });
        }
      }

      // 2. Active Race Simulation
      if (curScreen === 'playing') {
        const localKartStats = (() => {
          const lk = karts.find((k) => k.isLocal) ?? karts[0];
          const s = lk
            ? computeKartStats(lk.chassisId, lk.tireId)
            : computeKartStats('standard', 'normal');
          return { maxSpeed: s.maxSpeed, accel: s.accel, offroadGrip: s.offroadGrip };
        })();

        const isHostOrSoloNow = !peerManagerRef.current || peerManagerRef.current.getIsHost();
        const geminiTargets = isHostOrSoloNow
          ? karts.filter((k) => (k.isCpu && !k.finished) || (k.isLocal && k.finished))
          : karts.filter((k) => k.isLocal && k.finished);
        if (
          geminiTargets.length > 0 &&
          (geminiLastFetchMsRef.current === 0 || nowMs - geminiLastFetchMsRef.current >= 4500)
        ) {
          triggerGeminiCpuUpdate(
            course,
            curSettings,
            isHostOrSoloNow ? karts : karts.filter((k) => !k.isCpu),
            hazards,
            localKartStats.maxSpeed,
            nowMs
          );
        }

        const bnd = bindingsRef.current;
        for (let step = 0; step < subSteps; step++) {
          const raceStarted = countdownTimer <= 0;
          if (!raceStarted) {
            countdownTimer = Math.max(0, countdownTimer - dt);
            const ceilSec = Math.ceil(countdownTimer);
            countdownValue = ceilSec;
            if (ceilSec < lastBeepSec && ceilSec >= 1) {
              lastBeepSec = ceilSec;
              soundEngine.playCountdownBeep(ceilSec);
            }
            if (countdownTimer === 0 && lastBeepSec !== 0) {
              lastBeepSec = 0;
              countdownValue = 0;
              soundEngine.playCountdownBeep(0);
              bannerTimer = 0.9;
              onStatusBannerRef.current('GO!!');
            }
          } else {
            raceElapsedMs += dt * 1000;
            countdownValue = -1;
            if (bannerTimer > 0) {
              bannerTimer -= dt;
              if (bannerTimer <= 0) {
                onStatusBannerRef.current(null);
              }
            }
          }

          const isHostOrSolo = !peerManagerRef.current || peerManagerRef.current.getIsHost();

          const localInput: InputState = {
            forward: keysDown.has(bnd.accelerate) || keysDown.has('ArrowUp'),
            backward: keysDown.has(bnd.brake) || keysDown.has('ArrowDown'),
            left: keysDown.has(bnd.left) || keysDown.has('ArrowLeft'),
            right: keysDown.has(bnd.right) || keysDown.has('ArrowRight'),
            itemJustPressed: step === 0 ? itemBuffered : false,
          };
          if (step === 0) {
            itemBuffered = false;
          }

        let cpuIdx = 0;
        for (const kart of karts) {
          if (kart.isLocal) {
            // Post-goal auto-driving controlled by Gemini tactical directives
            const activeInput = kart.finished
              ? computeCpuInput(
                  kart,
                  course,
                  'hard',
                  karts,
                  0,
                  cpuDirectivesRef.current.get(kart.id),
                  hazards,
                  localKartStats.maxSpeed
                ).input
              : localInput;
            const steps = kartSteps.get(kart.id) ?? 0;
            const res = stepKartPhysics(
              kart,
              steps,
              activeInput,
              course,
              curSettings.laps,
              raceElapsedMs,
              dt,
              raceStarted,
              { steerSensitivity: steerSensitivityRef.current }
            );
            kartSteps.set(kart.id, res.accumulatedSteps);

            if (res.events.jumped) {
              soundEngine.playJump();
              spawnParticles(kart.x, kart.y, kart.z, 10, 5);
            }
            if (res.events.landed) soundEngine.playLand();
            if (res.events.rampLandBoost) {
              soundEngine.playBoost();
              trauma = Math.min(1, trauma + 0.38);
              spawnParticles(kart.x, kart.y, kart.z, 12, 6);
              if (bannerTimer <= 0) {
                bannerTimer = 1.0;
                onStatusBannerRef.current('ジャンプアクション加速！');
              }
            } else if (res.events.boosted) {
              soundEngine.playBoost();
              trauma = Math.min(1, trauma + 0.35);
            }
            if (res.events.hitObstacle) {
              soundEngine.playBump();
              trauma = Math.min(1, trauma + 0.25);
            }
            if (res.events.fellInPit) {
              soundEngine.playPitFall();
              trauma = Math.min(1, trauma + 0.45);
              bannerTimer = 1.25;
              onStatusBannerRef.current('コース復帰！');
            }
            if (kart.lap > prevLocalLap && !kart.finished) {
              prevLocalLap = kart.lap;
              soundEngine.playLap();
              bannerTimer = 1.6;
              onStatusBannerRef.current(
                kart.lap === curSettings.laps ? 'FINAL LAP!' : `LAP ${kart.lap}`
              );
            }
            if (res.events.finished && !localGoalAnnounced) {
              localGoalAnnounced = true;
              soundEngine.playFinish();
              bannerTimer = 2.4;
              onStatusBannerRef.current('GOAL!!');
              triggerGeminiCpuUpdate(
                course,
                curSettings,
                isHostOrSolo ? karts : karts.filter((k) => !k.isCpu),
                hazards,
                localKartStats.maxSpeed,
                nowMs
              );
            }

            // Item use by local player
            if (raceStarted && !kart.finished && localInput.itemJustPressed && kart.heldItem) {
              const throwFwd = localInput.forward;
              const usedRes = useKartItem(kart, throwFwd, kart.id);
              if (usedRes.used === 'mushroom') {
                soundEngine.playBoost();
                trauma = Math.min(1, trauma + 0.4);
                spawnParticles(kart.x, kart.y, kart.z, 12, 6);
              } else if (usedRes.used === 'chalk_shield') {
                soundEngine.playShieldActivate();
              } else if (usedRes.used === 'golden_compass') {
                soundEngine.playStarActivate();
                trauma = Math.min(1, trauma + 0.35);
                spawnParticles(kart.x, kart.y, kart.z, 16, 7);
              } else if (usedRes.spawnedHazard) {
                soundEngine.playItemThrow();
                hazards.push(usedRes.spawnedHazard);
                peerManagerRef.current?.sendRaceMessage({
                  type: 'spawn_hazard',
                  hazard: usedRes.spawnedHazard,
                });
              } else if (usedRes.spawnedProjectile) {
                soundEngine.playItemThrow();
                projectiles.push(usedRes.spawnedProjectile);
                peerManagerRef.current?.sendRaceMessage({
                  type: 'spawn_projectile',
                  projectile: usedRes.spawnedProjectile,
                });
              }
            }
          } else if (kart.isCpu && isHostOrSolo) {
            const { input, throwForward } = computeCpuInput(
              kart,
              course,
              curSettings.cpuDifficulty,
              karts,
              cpuIdx++,
              cpuDirectivesRef.current.get(kart.id),
              hazards,
              localKartStats.maxSpeed
            );
            const steps = kartSteps.get(kart.id) ?? 0;
            const res = stepKartPhysics(
              kart,
              steps,
              input,
              course,
              curSettings.laps,
              raceElapsedMs,
              dt,
              raceStarted,
              { cpuBaselineStats: localKartStats }
            );
            kartSteps.set(kart.id, res.accumulatedSteps);

            if (raceStarted && !kart.finished && input.itemJustPressed && kart.heldItem) {
              const usedRes = useKartItem(kart, throwForward, kart.id);
              if (usedRes.spawnedHazard) {
                hazards.push(usedRes.spawnedHazard);
                peerManagerRef.current?.sendRaceMessage({
                  type: 'spawn_hazard',
                  hazard: usedRes.spawnedHazard,
                });
              } else if (usedRes.spawnedProjectile) {
                projectiles.push(usedRes.spawnedProjectile);
                peerManagerRef.current?.sendRaceMessage({
                  type: 'spawn_projectile',
                  projectile: usedRes.spawnedProjectile,
                });
              }
            }
          }
        }

        resolveKartToKartCollisions(karts);

        // Drafting / Slipstream boost when following closely behind another kart
        const triggeredSlipIds = stepSlipstream(karts, dt, raceStarted, localKartStats);
        const localKartSlip = karts.find((k) => k.isLocal);
        if (localKartSlip && triggeredSlipIds.includes(localKartSlip.id)) {
          soundEngine.playSlipstreamBoost();
          trauma = Math.min(1, trauma + 0.42);
          spawnParticles(localKartSlip.x, localKartSlip.y, localKartSlip.z, 14, 6);
          if (bannerTimer <= 0) {
            bannerTimer = 1.25;
            onStatusBannerRef.current('スリップストリーム加速！');
          }
        }

        const itemStep = stepHazardsAndProjectiles({
          hazards,
          projectiles,
          itemBoxes,
          karts,
          course,
          itemsEnabled: curSettings.itemsEnabled,
          dt,
        });

        for (const picked of itemStep.pickedBoxes) {
          if (karts.find((k) => k.id === picked.kartId)?.isLocal) {
            soundEngine.playItemPickup();
          }
          peerManagerRef.current?.sendRaceMessage({
            type: 'item_box_taken',
            boxId: picked.boxId,
          });
        }

        for (const hit of itemStep.hitKartIds) {
          const victim = karts.find((k) => k.id === hit.kartId);
          if (victim) {
            spawnParticles(victim.x, victim.y, victim.z, 14, 7);
            if (victim.isLocal) {
              trauma = Math.min(1, trauma + 0.55);
              if (hit.effect === 'shield_break') {
                soundEngine.playShieldBreak();
                bannerTimer = 1.2;
                onStatusBannerRef.current('黒板消しバリアで防御！');
              } else if (hit.effect === 'slow') {
                soundEngine.playSlow();
                bannerTimer = 1.4;
                onStatusBannerRef.current('練り消しでスピードダウン！');
              } else {
                soundEngine.playSpin();
                bannerTimer = 1.4;
                onStatusBannerRef.current('スピン！');
              }
            }
          }
        }

        computeRankings(karts);

        // Capture replay snapshot at ~18Hz once GO!! fires
        if (raceStarted && !raceFinishNotified) {
          replayAccum += dt;
          if ((replayFrames.length === 0 || replayAccum >= 0.055) && replayFrames.length < 5600) {
            replayAccum = 0;
            replayFrames.push({
              tMs: Math.round(raceElapsedMs),
              karts: karts.map((k) => ({
                id: k.id,
                x: Math.round(k.x * 100) / 100,
                y: Math.round(k.y * 100) / 100,
                z: Math.round(k.z * 100) / 100,
                heading: Math.round(k.heading * 1000) / 1000,
                speed: Math.round(k.speed * 10) / 10,
                steerAngle: Math.round(k.steerAngle * 100) / 100,
                boost: k.boostTimer > 0,
                star: k.starTimer > 0,
                shield: k.shieldTimer > 0,
                spin: k.spinTimer > 0,
              })),
            });
          }
        }

        if (!raceFinishNotified && areAllKartsFinished(karts)) {
          raceFinishNotified = true;
          replayFrames.push({
            tMs: Math.round(raceElapsedMs),
            karts: karts.map((k) => ({
              id: k.id,
              x: Math.round(k.x * 100) / 100,
              y: Math.round(k.y * 100) / 100,
              z: Math.round(k.z * 100) / 100,
              heading: Math.round(k.heading * 1000) / 1000,
              speed: Math.round(k.speed * 10) / 10,
              steerAngle: Math.round(k.steerAngle * 100) / 100,
              boost: k.boostTimer > 0,
              star: k.starTimer > 0,
              shield: k.shieldTimer > 0,
              spin: k.spinTimer > 0,
            })),
          });
          const replayData: RaceReplayData = {
            courseId: curSettings.courseId,
            edition: curSettings.edition ?? getEditionFromCourseId(curSettings.courseId),
            localPlayerId:
              (karts.find((k) => k.isLocal) ?? karts[0])?.id ?? localPlayerIdRef.current,
            totalLaps: curSettings.laps,
            durationMs: Math.max(
              Math.round(raceElapsedMs),
              replayFrames[replayFrames.length - 1]?.tMs ?? 0
            ),
            racers: karts.map((k) => ({
              id: k.id,
              name: k.name,
              color: k.color,
              chassisId: k.chassisId,
              tireId: k.tireId,
              isLocal: k.isLocal,
            })),
            frames: replayFrames,
          };
          const results = buildFinalRaceResults(karts);
          if (!localGoalAnnounced) {
            localGoalAnnounced = true;
            soundEngine.playFinish();
            bannerTimer = 2.0;
            onStatusBannerRef.current('GOAL!!');
          } else {
            soundEngine.playFinish();
            bannerTimer = 1.6;
            onStatusBannerRef.current('全員ゴール！結果発表！');
          }
          finishTimerId = window.setTimeout(() => {
            finishTimerId = null;
            onRaceFinishRef.current(results, replayData);
          }, 1050);
        }

        // Broadcast PeerJS states at 20Hz
        netSyncAccum += dt;
        if (peerManagerRef.current && netSyncAccum >= 0.05) {
          netSyncAccum = 0;
          const localK = karts.find((k) => k.isLocal);
          if (localK) {
            peerManagerRef.current.sendRaceMessage({
              type: 'kart_sync',
              id: localK.id,
              x: localK.x,
              y: localK.y,
              z: localK.z,
              heading: localK.heading,
              speed: localK.speed,
              steerAngle: localK.steerAngle,
              boostTimer: localK.boostTimer,
              slowTimer: localK.slowTimer,
              spinTimer: localK.spinTimer,
              shieldTimer: localK.shieldTimer,
              starTimer: localK.starTimer,
              lap: localK.lap,
              trackProgress: localK.trackProgress,
              finished: localK.finished,
              finishTimeMs: localK.finishTimeMs,
              heldItem: localK.heldItem,
            });
          }
          if (isHostOrSolo) {
            for (const cpuK of karts) {
              if (!cpuK.isCpu) continue;
              peerManagerRef.current.sendRaceMessage({
                type: 'kart_sync',
                id: cpuK.id,
                x: cpuK.x,
                y: cpuK.y,
                z: cpuK.z,
                heading: cpuK.heading,
                speed: cpuK.speed,
                steerAngle: cpuK.steerAngle,
                boostTimer: cpuK.boostTimer,
                slowTimer: cpuK.slowTimer,
                spinTimer: cpuK.spinTimer,
                shieldTimer: cpuK.shieldTimer,
                starTimer: cpuK.starTimer,
                lap: cpuK.lap,
                trackProgress: cpuK.trackProgress,
                finished: cpuK.finished,
                finishTimeMs: cpuK.finishTimeMs,
                heldItem: cpuK.heldItem,
              });
            }
          }
        }

        // Third-Person Chase Camera with Exponential Damping, Boost FOV Kick & Building Pull-In
        const localK = karts.find((k) => k.isLocal) ?? karts[0];
        if (localK) {
          const fx = Math.sin(localK.heading);
          const fz = Math.cos(localK.heading);
          const distBack = localK.boostTimer > 0 ? 10.6 : 9.4;
          let wantX = localK.x - fx * distBack;
          let wantZ = localK.z - fz * distBack;
          const wantY = localK.y + 4.4;

          // Pull camera out of building colliders if tight
          const camCol = resolveBuildingCollision(course.id, wantX, wantZ, 1.1);
          if (camCol.hit) {
            wantX = (localK.x + camCol.x) * 0.5;
            wantZ = (localK.z + camCol.z) * 0.5;
          }

          _camDesired.set(wantX, wantY, wantZ);
          const dampAlpha = 1 - Math.exp(-9.5 * dt);
          camera.position.lerp(_camDesired, dampAlpha);

          trauma = Math.max(0, trauma - 1.8 * dt);
          const shakeAmt = trauma * trauma * 0.45;
          const shakeX = (Math.random() - 0.5) * shakeAmt;
          const shakeY = (Math.random() - 0.5) * shakeAmt;

          _camTarget.set(localK.x + fx * 6.5 + shakeX, localK.y + 1.5 + shakeY, localK.z + fz * 6.5);
          camera.lookAt(_camTarget);

          const targetFov = localK.boostTimer > 0 ? 73 : 62 + Math.min(6, Math.abs(localK.speed) * 0.14);
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, totalFrameDt);
          camera.updateProjectionMatrix();
        }
        } // end subSteps loop
      }

      // 3. Sync 3D Visual Meshes (Karts, Item Boxes, Hazards, Projectiles, Particles)
      for (const kart of karts) {
        const rig = kartRigs.get(kart.id);
        if (!rig) continue;
        rig.root.position.set(kart.x, kart.y, kart.z);
        rig.root.rotation.y = kart.heading;

        // Spin-out & Squash-Stretch
        if (kart.spinTimer > 0) {
          rig.bodyTiltGroup.rotation.y += dt * 16;
        } else {
          rig.bodyTiltGroup.rotation.y = THREE.MathUtils.damp(
            rig.bodyTiltGroup.rotation.y,
            0,
            12,
            dt
          );
        }
        rig.bodyTiltGroup.rotation.z = THREE.MathUtils.damp(
          rig.bodyTiltGroup.rotation.z,
          -kart.steerAngle * 0.25,
          10,
          dt
        );
        const wantPitch = !kart.grounded && kart.pendingRampBoost > 0 ? -0.26 : 0;
        rig.bodyTiltGroup.rotation.x = THREE.MathUtils.damp(
          rig.bodyTiltGroup.rotation.x,
          wantPitch,
          12,
          dt
        );

        const sq = kart.jumpSquash > 0 ? 1 + Math.sin((kart.jumpSquash / 0.22) * Math.PI) * 0.16 : 1;
        rig.bodyTiltGroup.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));

        // Wheels steer & spin
        for (const piv of rig.frontWheelPivots) {
          piv.rotation.y = kart.steerAngle;
        }
        for (const w of rig.wheelSpinMeshes) {
          w.rotation.x += kart.speed * dt * 1.9;
        }

        // Boost Flames & Shield / Golden Compass Auras
        const showFlames = kart.boostTimer > 0 || kart.starTimer > 0;
        for (const fl of rig.boostFlames) {
          fl.visible = showFlames;
          if (showFlames) {
            fl.scale.y = 0.8 + Math.random() * 0.6;
          }
        }
        rig.shieldGroup.visible = kart.shieldTimer > 0;
        if (rig.shieldGroup.visible) {
          rig.shieldGroup.rotation.y += dt * 3.8;
        }
        rig.starRing.visible = kart.starTimer > 0;
        if (rig.starRing.visible) {
          rig.starRing.rotation.z += dt * 5.0;
          const pulse = 1.0 + Math.sin(performance.now() * 0.015) * 0.08;
          rig.starRing.scale.set(pulse, pulse, 1);
        }
        if (showFlames && Math.random() < 0.4) {
          spawnParticles(kart.x, kart.y, kart.z, 1, 2);
        }

        // Contact shadow sits on ground below kart
        rig.shadowDisc.position.y = Math.max(0.04, -kart.y + 0.045);
      }

      // Animate Instanced Item Boxes (2 draw calls total)
      if (builtCampus && course.itemBoxCoords.length > 0) {
        const boxTime = nowMs * 0.004;
        const boxRot = nowMs * 0.0018;
        for (let i = 0; i < course.itemBoxCoords.length; i++) {
          const pt = course.itemBoxCoords[i];
          const logic = itemBoxes[i];
          const active = curSettings.itemsEnabled && (!logic || logic.respawnTimer <= 0);
          if (active) {
            _dummyObj.position.set(pt.x, 1.35 + Math.sin(boxTime + i) * 0.18, pt.z);
            _dummyObj.rotation.set(0, boxRot + i * 0.4, 0);
            _dummyObj.scale.set(1, 1, 1);
            _dummyObj.updateMatrix();
            builtCampus.itemBoxCubesInst.setMatrixAt(i, _dummyObj.matrix);

            _dummyObj.position.set(pt.x, 0.055, pt.z);
            _dummyObj.rotation.set(0, 0, 0);
            _dummyObj.scale.set(1, 1, 1);
            _dummyObj.updateMatrix();
            builtCampus.itemBoxShadowsInst.setMatrixAt(i, _dummyObj.matrix);
          } else {
            _dummyObj.position.set(0, -100, 0);
            _dummyObj.rotation.set(0, 0, 0);
            _dummyObj.scale.setScalar(0.001);
            _dummyObj.updateMatrix();
            builtCampus.itemBoxCubesInst.setMatrixAt(i, _dummyObj.matrix);
            builtCampus.itemBoxShadowsInst.setMatrixAt(i, _dummyObj.matrix);
          }
        }
        builtCampus.itemBoxCubesInst.instanceMatrix.needsUpdate = true;
        builtCampus.itemBoxShadowsInst.instanceMatrix.needsUpdate = true;
      }

      // Sync Hazard Meshes
      const activeHazardIds = new Set(hazards.map((h) => h.id));
      for (const [id, mesh] of hazardMeshes.entries()) {
        if (!activeHazardIds.has(id)) {
          scene.remove(mesh);
          disposeObject3D(mesh);
          hazardMeshes.delete(id);
        }
      }
      for (const h of hazards) {
        let mesh = hazardMeshes.get(h.id);
        if (!mesh) {
          mesh = buildHazardMesh(h.type);
          scene.add(mesh);
          hazardMeshes.set(h.id, mesh);
        }
        mesh.position.set(h.x, h.y + 0.04, h.z);
        mesh.rotation.y = h.rotationY;
      }

      // Sync Projectile Meshes
      const activeProjIds = new Set(projectiles.map((p) => p.id));
      for (const [id, mesh] of projectileMeshes.entries()) {
        if (!activeProjIds.has(id)) {
          scene.remove(mesh);
          disposeObject3D(mesh);
          projectileMeshes.delete(id);
        }
      }
      for (const p of projectiles) {
        let mesh = projectileMeshes.get(p.id);
        if (!mesh) {
          mesh = buildProjectileMesh(p.type);
          scene.add(mesh);
          projectileMeshes.set(p.id, mesh);
        }
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.y = p.rotationY;
      }

      // Update Pooled Particles
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = particlePool[i];
        if (p.active) {
          p.life -= dt;
          if (p.life <= 0) {
            p.active = false;
            _dummyObj.position.set(0, -100, 0);
            _dummyObj.scale.setScalar(0.001);
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            p.vy -= 12 * dt;
            const s = p.scale * (p.life / p.maxLife);
            _dummyObj.position.set(p.x, p.y, p.z);
            _dummyObj.scale.setScalar(s);
          }
        } else {
          _dummyObj.position.set(0, -100, 0);
          _dummyObj.scale.setScalar(0.001);
        }
        _dummyObj.updateMatrix();
        pInstanced.setMatrixAt(i, _dummyObj.matrix);
      }
      pInstanced.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      // 4. Throttled HUD & Floating Nameplate Projections (~15Hz)
      hudAccum += dt;
      if (curScreen === 'playing' && hudAccum >= 0.066) {
        hudAccum = 0;
        const localK = karts.find((k) => k.isLocal) ?? karts[0];
        const w = container.clientWidth || 1280;
        const h = container.clientHeight || 720;

        const nameplates: NameplateProjection[] = [];
        for (const k of karts) {
          if (k.isLocal) continue;
          _projVec.set(k.x, k.y + 2.45, k.z);
          const dist = camera.position.distanceTo(_projVec);
          _projVec.project(camera);
          const visible = _projVec.z >= -1 && _projVec.z <= 1 && dist < 110;
          if (visible) {
            nameplates.push({
              id: k.id,
              name: k.name,
              color: k.color,
              screenX: (_projVec.x * 0.5 + 0.5) * w,
              screenY: (-_projVec.y * 0.5 + 0.5) * h,
              visible: true,
              distance: dist,
            });
          }
        }

        if (localK) {
          onHudUpdateRef.current({
            countdown: countdownValue,
            rank: localK.rank,
            totalRacers: karts.length,
            lap: localK.lap,
            totalLaps: curSettings.laps,
            speedKmh: Math.round(Math.abs(localK.speed) * 3.4),
            heldItem: localK.heldItem,
            boostActive: localK.boostTimer > 0,
            slowActive: localK.slowTimer > 0,
            spinActive: localK.spinTimer > 0,
            shieldActive: localK.shieldTimer > 0,
            starActive: localK.starTimer > 0,
            slipstreamPct: Math.min(
              100,
              Math.round((localK.slipstreamCharge / SLIPSTREAM_CHARGE_SECONDS) * 100)
            ),
            elapsedMs: raceElapsedMs,
            localFinished: localK.finished,
            finishedCount: karts.filter((k) => k.finished).length,
            localFinishTimeMs: localK.finishTimeMs,
            autoDriveTactic: localK.finished
              ? (cpuDirectivesRef.current.get(localK.id)?.tacticLabel ?? 'Gemini自動走行')
              : null,
            minimapKarts: karts.map((k) => ({
              id: k.id,
              x: k.x,
              z: k.z,
              color: k.color,
              isLocal: k.isLocal,
            })),
            nameplates,
          });
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      tick();
    } else {
      frameId = requestAnimationFrame(tick);
    }

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      if (finishTimerId !== null) {
        window.clearTimeout(finishTimerId);
        finishTimerId = null;
      }
      geminiAbortRef.current?.abort();
      geminiAbortRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
      clearDynamicEntities();
      if (builtCampus) {
        for (const d of builtCampus.disposables) d.dispose();
      }
      pGeo.dispose();
      pMat.dispose();
      envTex.dispose();
      shadowTex.dispose();
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || softwareGlRef.current) return;
    const lowPerf = quality === 'light';
    renderer.setPixelRatio(lowPerf ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = !lowPerf;
  }, [quality]);

  // Trigger clean session rebuild when entering a new race session or switching course/quality tier
  useEffect(() => {
    if (screen === 'playing' || screen === 'title') {
      simRef.current?.rebuildSession();
    }
  }, [raceSessionId, settings.courseId, screen === 'title', quality === 'light']);

  return (
    <div
      ref={mountRef}
      data-testid="race-canvas"
      className="fixed inset-0 w-full h-full z-0"
    />
  );
}
