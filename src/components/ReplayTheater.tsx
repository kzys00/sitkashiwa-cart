import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Camera,
  Download,
  Film,
  Home,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  buildCampusAndTrackScene,
  buildKartMesh,
  detectSoftwareWebGL,
  disposeObject3D,
  type BuiltCampusScene,
  type KartMeshRig,
} from '../game/models';
import { createContactShadowTexture } from '../game/textures';
import { COURSES, getNearestTrackInfo, resolveBuildingCollision } from '../game/tracks';
import type { QualityMode, RaceReplayData, ReplayFrame, ReplayKartSample } from '../game/types';

export type ReplayCameraMode = 'auto' | 'chase' | 'tv' | 'bumper' | 'side' | 'overhead';

const CAMERA_LABELS: Array<{ id: ReplayCameraMode; label: string }> = [
  { id: 'auto', label: 'おまかせミックス' },
  { id: 'chase', label: '後方チェイス' },
  { id: 'tv', label: 'TV中継カメラ' },
  { id: 'bumper', label: 'バンパー視点' },
  { id: 'side', label: 'サイド並走' },
  { id: 'overhead', label: '空撮ドローン' },
];

const AUTO_MIX_SEQUENCE: Array<Exclude<ReplayCameraMode, 'auto'>> = [
  'tv',
  'chase',
  'side',
  'bumper',
  'overhead',
];

interface ReplayTheaterProps {
  replay: RaceReplayData;
  quality: QualityMode;
  onBackToResults: () => void;
  onReturnTitle: () => void;
}

function formatMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function sampleFrameAtTime(frames: ReplayFrame[], timeMs: number): Map<string, ReplayKartSample> {
  const out = new Map<string, ReplayKartSample>();
  if (frames.length === 0) return out;
  if (frames.length === 1 || timeMs <= frames[0].tMs) {
    for (const k of frames[0].karts) out.set(k.id, k);
    return out;
  }
  const last = frames[frames.length - 1];
  if (timeMs >= last.tMs) {
    for (const k of last.karts) out.set(k.id, k);
    return out;
  }

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].tMs <= timeMs) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const f0 = frames[lo];
  const f1 = frames[hi];
  const span = Math.max(1, f1.tMs - f0.tMs);
  const alpha = Math.max(0, Math.min(1, (timeMs - f0.tMs) / span));

  const map1 = new Map(f1.karts.map((k) => [k.id, k]));
  for (const k0 of f0.karts) {
    const k1 = map1.get(k0.id);
    if (!k1) {
      out.set(k0.id, k0);
      continue;
    }
    out.set(k0.id, {
      id: k0.id,
      x: k0.x + (k1.x - k0.x) * alpha,
      y: k0.y + (k1.y - k0.y) * alpha,
      z: k0.z + (k1.z - k0.z) * alpha,
      heading: lerpAngle(k0.heading, k1.heading, alpha),
      speed: k0.speed + (k1.speed - k0.speed) * alpha,
      steerAngle: k0.steerAngle + (k1.steerAngle - k0.steerAngle) * alpha,
      boost: alpha < 0.5 ? k0.boost : k1.boost,
      star: alpha < 0.5 ? k0.star : k1.star,
      shield: alpha < 0.5 ? k0.shield : k1.shield,
      spin: alpha < 0.5 ? k0.spin : k1.spin,
    });
  }
  return out;
}

function pickSupportedVideoMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

export function ReplayTheater({
  replay,
  quality,
  onBackToResults,
  onReturnTitle,
}: ReplayTheaterProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  const [playing, setPlaying] = useState(true);
  const [playSpeed, setPlaySpeed] = useState<0.5 | 1 | 2>(1);
  const [cameraMode, setCameraMode] = useState<ReplayCameraMode>('auto');
  const [activeAutoAngle, setActiveAutoAngle] =
    useState<Exclude<ReplayCameraMode, 'auto'>>('tv');
  const [focusKartId, setFocusKartId] = useState<string>(replay.localPlayerId);
  const [currentMs, setCurrentMs] = useState(0);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState('race_replay.webm');

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const playSpeedRef = useRef(playSpeed);
  playSpeedRef.current = playSpeed;
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const focusKartIdRef = useRef(focusKartId);
  focusKartIdRef.current = focusKartId;
  const playTimeMsRef = useRef(0);
  const autoFullRecordRef = useRef(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const downloadUrlRef = useRef<string | null>(null);

  const course = COURSES[replay.courseId];
  const durationMs = Math.max(1000, replay.durationMs);
  const canRecord = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      'captureStream' in HTMLCanvasElement.prototype,
    []
  );

  const stopRecording = (triggerAutoSave = true) => {
    autoFullRecordRef.current = false;
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = () => {
        const blobType = rec.mimeType || 'video/webm';
        const blob = new Blob(recChunksRef.current, { type: blobType });
        recChunksRef.current = [];
        if (downloadUrlRef.current) {
          URL.revokeObjectURL(downloadUrlRef.current);
        }
        const url = URL.createObjectURL(blob);
        downloadUrlRef.current = url;
        const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        const fname = `${replay.courseId}_replay_${ts}.webm`;
        setDownloadFilename(fname);
        setDownloadUrl(url);
        setIsRecording(false);
        if (triggerAutoSave) {
          const a = document.createElement('a');
          a.href = url;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
      };
      rec.stop();
    } else {
      setIsRecording(false);
    }
  };

  const startRecording = (fullFromStart: boolean) => {
    const canvas = rendererRef.current?.domElement;
    if (!canvas || !canRecord || typeof canvas.captureStream !== 'function') {
      setRecordingError('このブラウザでは動画録画（MediaRecorder）を利用できません。');
      return;
    }
    setRecordingError(null);
    if (fullFromStart) {
      playTimeMsRef.current = 0;
      setCurrentMs(0);
      setPlaySpeed(1);
      playSpeedRef.current = 1;
      setPlaying(true);
      playingRef.current = true;
      autoFullRecordRef.current = true;
    } else {
      autoFullRecordRef.current = false;
      if (!playingRef.current) {
        setPlaying(true);
        playingRef.current = true;
      }
    }

    try {
      const stream = canvas.captureStream(30);
      const mimeType = pickSupportedVideoMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_500_000 })
        : new MediaRecorder(stream);

      recChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recChunksRef.current.push(ev.data);
        }
      };
      recorder.onerror = () => {
        setRecordingError('録画中にエラーが発生しました。');
        stopRecording(false);
      };
      recorder.start(250);
      recorderRef.current = recorder;
      setIsRecording(true);
      setRecordingSeconds(0);
      if (recTimerRef.current !== null) window.clearInterval(recTimerRef.current);
      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setRecordingError('録画の開始に失敗しました。');
      setIsRecording(false);
    }
  };

  useEffect(() => {
    return () => {
      if (recTimerRef.current !== null) {
        window.clearInterval(recTimerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
        downloadUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const lowPerf = isSoftwareGl || quality === 'light';

    const renderer = new THREE.WebGLRenderer({
      antialias: !lowPerf,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    rendererRef.current = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(lowPerf ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = !lowPerf;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      60,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.5,
      1650
    );

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    const builtCampus: BuiltCampusScene = buildCampusAndTrackScene(
      scene,
      course,
      maxAniso,
      isSoftwareGl,
      lowPerf
    );

    const rigs = new Map<string, KartMeshRig>();
    for (const r of replay.racers) {
      const rig = buildKartMesh(r.chassisId, r.tireId, r.color, shadowTex, !lowPerf);
      scene.add(rig.root);
      rigs.set(r.id, rig);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const desiredPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    let lastTimeMs = performance.now();
    let uiSyncAccum = 0;
    let tvAnchorPos = new THREE.Vector3();
    let lastTvSwitchMs = -99999;
    let lastAutoIdx = -1;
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
          frameId = window.setTimeout(cb, 50);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;

      if (playingRef.current) {
        playTimeMsRef.current += dt * 1000 * playSpeedRef.current;
        if (playTimeMsRef.current >= durationMs) {
          if (autoFullRecordRef.current) {
            playTimeMsRef.current = durationMs;
            setCurrentMs(durationMs);
            setPlaying(false);
            playingRef.current = false;
            stopRecording(true);
          } else {
            playTimeMsRef.current = 0;
          }
        }
      }

      const tMs = playTimeMsRef.current;
      uiSyncAccum += dt;
      if (uiSyncAccum >= 0.08) {
        uiSyncAccum = 0;
        setCurrentMs(Math.round(tMs));
      }

      const samples = sampleFrameAtTime(replay.frames, tMs);

      // Update kart visuals
      for (const [id, rig] of rigs.entries()) {
        const s = samples.get(id);
        if (!s) continue;
        rig.root.position.set(s.x, s.y, s.z);
        rig.root.rotation.y = s.heading;

        if (s.spin) {
          rig.bodyTiltGroup.rotation.y += dt * 15;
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
          -s.steerAngle * 0.25,
          10,
          dt
        );
        for (const piv of rig.frontWheelPivots) {
          piv.rotation.y = s.steerAngle;
        }
        for (const w of rig.wheelSpinMeshes) {
          w.rotation.x += s.speed * dt * (playingRef.current ? playSpeedRef.current : 0) * 1.9;
        }
        for (const fl of rig.boostFlames) {
          fl.visible = s.boost || s.star;
          if (fl.visible) fl.scale.y = 0.8 + Math.random() * 0.6;
        }
        rig.shieldGroup.visible = s.shield;
        if (rig.shieldGroup.visible) rig.shieldGroup.rotation.y += dt * 3.8;
        rig.starRing.visible = s.star;
        if (rig.starRing.visible) rig.starRing.rotation.z += dt * 5.0;
        rig.shadowDisc.position.y = Math.max(0.04, -s.y + 0.045);
      }

      // Compute multi-camera angle
      const targetSample =
        samples.get(focusKartIdRef.current) ??
        samples.get(replay.localPlayerId) ??
        Array.from(samples.values())[0];

      if (targetSample) {
        let effectiveMode: Exclude<ReplayCameraMode, 'auto'>;
        if (cameraModeRef.current === 'auto') {
          const autoIdx = Math.floor(tMs / 4500) % AUTO_MIX_SEQUENCE.length;
          effectiveMode = AUTO_MIX_SEQUENCE[autoIdx];
          if (autoIdx !== lastAutoIdx) {
            lastAutoIdx = autoIdx;
            setActiveAutoAngle(effectiveMode);
          }
        } else {
          effectiveMode = cameraModeRef.current;
        }

        const fx = Math.sin(targetSample.heading);
        const fz = Math.cos(targetSample.heading);
        const rx = fz;
        const rz = -fx;

        if (effectiveMode === 'chase') {
          const distBack = targetSample.boost ? 10.6 : 9.2;
          let wx = targetSample.x - fx * distBack;
          let wz = targetSample.z - fz * distBack;
          const bCol = resolveBuildingCollision(course.id, wx, wz, 1.1);
          if (bCol.hit) {
            wx = (targetSample.x + bCol.x) * 0.5;
            wz = (targetSample.z + bCol.z) * 0.5;
          }
          desiredPos.set(wx, targetSample.y + 4.3, wz);
          camera.position.lerp(desiredPos, 1 - Math.exp(-9 * dt));
          lookTarget.set(targetSample.x + fx * 6.5, targetSample.y + 1.5, targetSample.z + fz * 6.5);
          camera.lookAt(lookTarget);
          camera.fov = THREE.MathUtils.damp(camera.fov, targetSample.boost ? 72 : 62, 8, dt);
        } else if (effectiveMode === 'bumper') {
          camera.position.set(
            targetSample.x + fx * 1.45,
            targetSample.y + 1.45,
            targetSample.z + fz * 1.45
          );
          lookTarget.set(
            targetSample.x + fx * 22,
            targetSample.y + 1.15,
            targetSample.z + fz * 22
          );
          camera.lookAt(lookTarget);
          camera.fov = THREE.MathUtils.damp(camera.fov, targetSample.boost ? 78 : 70, 8, dt);
        } else if (effectiveMode === 'side') {
          let sx = targetSample.x + rx * 6.2 + fx * 2.2;
          let sz = targetSample.z + rz * 6.2 + fz * 2.2;
          const bCol = resolveBuildingCollision(course.id, sx, sz, 1.0);
          if (bCol.hit) {
            sx = targetSample.x - rx * 6.2 + fx * 2.2;
            sz = targetSample.z - rz * 6.2 + fz * 2.2;
          }
          desiredPos.set(sx, targetSample.y + 2.2, sz);
          camera.position.lerp(desiredPos, 1 - Math.exp(-8 * dt));
          lookTarget.set(targetSample.x + fx * 2.5, targetSample.y + 1.1, targetSample.z + fz * 2.5);
          camera.lookAt(lookTarget);
          camera.fov = THREE.MathUtils.damp(camera.fov, 54, 8, dt);
        } else if (effectiveMode === 'overhead') {
          desiredPos.set(
            targetSample.x - fx * 16,
            targetSample.y + 28,
            targetSample.z - fz * 16
          );
          camera.position.lerp(desiredPos, 1 - Math.exp(-5 * dt));
          lookTarget.set(targetSample.x + fx * 8, targetSample.y + 1.0, targetSample.z + fz * 8);
          camera.lookAt(lookTarget);
          camera.fov = THREE.MathUtils.damp(camera.fov, 56, 6, dt);
        } else {
          // Trackside TV Camera: places static camera pole slightly ahead & roadside, refreshing every ~3.8s or >65m
          const distToCam = camera.position.distanceTo(
            lookTarget.set(targetSample.x, targetSample.y, targetSample.z)
          );
          if (Math.abs(tMs - lastTvSwitchMs) > 3800 || distToCam > 68 || lastTvSwitchMs < 0) {
            lastTvSwitchMs = tMs;
            const info = getNearestTrackInfo(course, targetSample.x, targetSample.z);
            const n = course.samples.length;
            const aheadS = course.samples[(info.idx + 12) % n];
            const sideSign = ((info.idx >> 3) % 2 === 0 ? 1 : -1);
            let tx = aheadS.x + aheadS.nx * sideSign * (course.roadHalfWidth + 6.5);
            let tz = aheadS.z + aheadS.nz * sideSign * (course.roadHalfWidth + 6.5);
            const bCol = resolveBuildingCollision(course.id, tx, tz, 1.2);
            if (bCol.hit) {
              tx = aheadS.x - aheadS.nx * sideSign * (course.roadHalfWidth + 6.5);
              tz = aheadS.z - aheadS.nz * sideSign * (course.roadHalfWidth + 6.5);
            }
            tvAnchorPos.set(tx, Math.max(6.2, targetSample.y + 6.5), tz);
            camera.position.copy(tvAnchorPos);
          } else {
            camera.position.copy(tvAnchorPos);
          }
          lookTarget.set(targetSample.x + fx * 2, targetSample.y + 1.2, targetSample.z + fz * 2);
          camera.lookAt(lookTarget);
          const zoomFov = Math.max(30, Math.min(60, 62 - distToCam * 0.42));
          camera.fov = THREE.MathUtils.damp(camera.fov, zoomFov, 6, dt);
        }
        camera.updateProjectionMatrix();
      }

      renderer.render(scene, camera);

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
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      for (const rig of rigs.values()) {
        scene.remove(rig.root);
        disposeObject3D(rig.root);
      }
      scene.remove(builtCampus.worldGroup);
      for (const d of builtCampus.disposables) d.dispose();
      envTex.dispose();
      shadowTex.dispose();
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [replay, quality, course, durationMs]);

  const activeCameraBadge =
    cameraMode === 'auto'
      ? `おまかせ (${CAMERA_LABELS.find((c) => c.id === activeAutoAngle)?.label ?? 'TV'})`
      : CAMERA_LABELS.find((c) => c.id === cameraMode)?.label ?? '';

  return (
    <div className="fixed inset-0 z-20 bg-slate-950">
      <div ref={mountRef} data-testid="replay-canvas" className="fixed inset-0 w-full h-full" />

      {/* Top Broadcast Header */}
      <div className="fixed inset-x-0 top-0 p-4 md:p-5 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-3 bg-slate-950/88 border border-white/20 rounded-2xl px-4 py-2 shadow-xl">
          <Film className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <div className="text-[11px] font-bold text-amber-300 uppercase tracking-wider">
              マルチアングル・リプレイシアター
            </div>
            <div className="text-sm font-black text-white flex items-center gap-2">
              <span>{course.name}</span>
              <span className="text-xs font-semibold text-sky-300 px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40">
                <Camera className="w-3 h-3 inline mr-1 -mt-0.5" />
                {activeCameraBadge}
              </span>
            </div>
          </div>
          {isRecording && (
            <div className="ml-2 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-600/90 text-white text-xs font-black animate-pulse">
              <span className="w-2 h-2 rounded-full bg-white" />
              REC {recordingSeconds}s
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              if (isRecording) stopRecording(false);
              onBackToResults();
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-950/88 hover:bg-slate-800 border border-white/20 text-white text-xs md:text-sm font-bold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            結果へ戻る
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              if (isRecording) stopRecording(false);
              onReturnTitle();
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-950/88 hover:bg-slate-800 border border-white/20 text-slate-200 text-xs md:text-sm font-semibold cursor-pointer"
          >
            <Home className="w-4 h-4" />
            タイトル
          </button>
        </div>
      </div>

      {/* Bottom Broadcast Control Deck */}
      <div className="fixed inset-x-0 bottom-0 p-4 md:p-5 pointer-events-none">
        <div className="pointer-events-auto max-w-5xl mx-auto bg-slate-950/92 border border-white/20 rounded-2xl p-3.5 md:p-4 shadow-2xl space-y-3">
          {/* Timeline Scrubber */}
          <div className="flex items-center gap-3">
            <span className="font-mono-num text-xs font-bold text-amber-300 w-20">
              {formatMs(currentMs)}
            </span>
            <input
              type="range"
              aria-label="リプレイ再生位置"
              min={0}
              max={durationMs}
              step={20}
              value={Math.min(durationMs, currentMs)}
              onChange={(e) => {
                const next = Number(e.target.value);
                playTimeMsRef.current = next;
                setCurrentMs(next);
              }}
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <span className="font-mono-num text-xs font-semibold text-slate-400 w-20 text-right">
              {formatMs(durationMs)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Transport & Speed */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  playTimeMsRef.current = 0;
                  setCurrentMs(0);
                  setPlaying(true);
                  playingRef.current = true;
                }}
                aria-label="最初から"
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPlaying((p) => !p);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                {playing ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    一時停止
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    再生
                  </>
                )}
              </button>
              <div className="flex items-center bg-slate-900 rounded-xl p-0.5 border border-slate-700">
                {([0.5, 1, 2] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setPlaySpeed(sp);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      playSpeed === sp
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            {/* Focus Racer */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400">注目マシン:</span>
              <select
                aria-label="注目マシン"
                value={focusKartId}
                onChange={(e) => setFocusKartId(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                {replay.racers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                    {r.isLocal ? ' (あなた)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Recording & Video Download Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {!isRecording ? (
                <>
                  <button
                    type="button"
                    data-testid="record-full-btn"
                    disabled={!canRecord}
                    onClick={() => {
                      soundEngine.playClick();
                      startRecording(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-black cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    全編を録画＆DL
                  </button>
                  <button
                    type="button"
                    disabled={!canRecord}
                    onClick={() => {
                      soundEngine.playClick();
                      startRecording(false);
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-slate-600 text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    今から録画
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    stopRecording(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  録画を終了して保存
                </button>
              )}

              {downloadUrl && !isRecording && (
                <a
                  href={downloadUrl}
                  download={downloadFilename}
                  data-testid="download-video-link"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black"
                >
                  <Download className="w-4 h-4" />
                  動画を再DL (.webm)
                </a>
              )}
            </div>
          </div>

          {/* Camera Perspective Picker */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
            <span className="text-[11px] font-bold text-slate-400 mr-1">カメラ視点:</span>
            {CAMERA_LABELS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setCameraMode(cam.id);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  cameraMode === cam.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          {recordingError && (
            <div className="text-xs font-semibold text-red-400">{recordingError}</div>
          )}
        </div>
      </div>
    </div>
  );
}
