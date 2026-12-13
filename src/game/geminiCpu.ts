import { getNearestTrackInfo, type CourseDefinition } from './tracks';
import type { CpuAiDirective, CpuDifficulty, HazardEntity, KartState } from './types';

export interface CpuStrategyResponse {
  model: string;
  difficulty: CpuDifficulty;
  strategies: CpuAiDirective[];
}

export async function fetchGeminiCpuStrategies(params: {
  course: CourseDefinition;
  difficulty: CpuDifficulty;
  totalLaps: number;
  karts: KartState[];
  hazards?: HazardEntity[];
  unifiedMaxSpeed?: number;
  signal?: AbortSignal;
}): Promise<{ ok: true; data: CpuStrategyResponse } | { ok: false; error: string }> {
  const { course, difficulty, totalLaps, karts, hazards = [], unifiedMaxSpeed, signal } = params;
  const cpuKarts = karts.filter((k) => (k.isCpu && !k.finished) || (k.isLocal && k.finished));
  if (cpuKarts.length === 0) {
    return {
      ok: true,
      data: { model: 'gemini-4-hydrogen', difficulty, strategies: [] },
    };
  }

  const safeHalf = Math.max(3, course.roadHalfWidth - 2.0);
  const telemetry = cpuKarts.map((cpu) => {
    let nearestGapDist = 999;
    for (const g of course.gaps) {
      const d = Math.hypot(g.x - cpu.x, g.z - cpu.z);
      if (d < nearestGapDist) nearestGapDist = d;
    }

    let aheadRivalDist = 999;
    let behindRivalDist = 999;
    for (const other of karts) {
      if (other.id === cpu.id) continue;
      const d = Math.hypot(other.x - cpu.x, other.z - cpu.z);
      if (other.trackProgress >= cpu.trackProgress && d < aheadRivalDist) {
        aheadRivalDist = d;
      } else if (other.trackProgress < cpu.trackProgress && d < behindRivalDist) {
        behindRivalDist = d;
      }
    }

    const fx = Math.sin(cpu.heading);
    const fz = Math.cos(cpu.heading);
    const aheadObstacles: Array<{
      kind: string;
      distAhead: number;
      lateralOffset: number;
      radius: number;
    }> = [];

    const nSamples = course.samples.length;
    const considerBlocker = (kind: string, bx: number, bz: number, radius: number) => {
      const dx = bx - cpu.x;
      const dz = bz - cpu.z;
      if (Math.hypot(dx, dz) > 70) return;
      const fwd = dx * fx + dz * fz;
      if (fwd < 0 || fwd > 65) return;
      const info = getNearestTrackInfo(course, bx, bz, cpu.waypointIdx);
      if (info.dist > course.roadHalfWidth + 2.5) return;
      if ((info.idx - cpu.waypointIdx + nSamples) % nSamples > 28) return;
      const lat = (bx - info.sample.x) * info.sample.nx + (bz - info.sample.z) * info.sample.nz;
      aheadObstacles.push({
        kind,
        distAhead: Math.round(fwd),
        lateralOffset: Math.round(lat * 10) / 10,
        radius: Math.round(radius * 10) / 10,
      });
    };

    for (const obs of course.obstacles) {
      considerBlocker(obs.kind, obs.x, obs.z, obs.radius);
    }
    for (const h of hazards) {
      considerBlocker(h.type, h.x, h.z, h.type === 'nerikeshi' ? 1.85 : 1.7);
    }
    aheadObstacles.sort((a, b) => a.distAhead - b.distAhead);
    const topObstacles = aheadObstacles.slice(0, 4);

    let recommendedSafeLaneBias = 0;
    if (topObstacles.length > 0) {
      const first = topObstacles[0];
      const shift = first.radius + 3.2;
      if (first.lateralOffset >= 0) {
        recommendedSafeLaneBias = Math.max(-safeHalf, Math.round((first.lateralOffset - shift) * 10) / 10);
      } else {
        recommendedSafeLaneBias = Math.min(safeHalf, Math.round((first.lateralOffset + shift) * 10) / 10);
      }
    }

    return {
      id: cpu.id,
      name: cpu.name,
      rank: cpu.rank,
      lap: cpu.lap,
      progressPct: Math.round((cpu.trackProgress / Math.max(1, totalLaps)) * 100),
      speed: Math.round(cpu.speed * 10) / 10,
      maxSpeed: Math.round((unifiedMaxSpeed ?? 31) * 10) / 10,
      heldItem: cpu.heldItem,
      nearestGapDist: Math.round(nearestGapDist),
      aheadRivalDist: Math.round(aheadRivalDist),
      behindRivalDist: Math.round(behindRivalDist),
      aheadObstacles: topObstacles,
      recommendedSafeLaneBias: Math.max(-5.5, Math.min(5.5, recommendedSafeLaneBias)),
    };
  });

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 7000);
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const res = await fetch('/api/cpu-strategy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: course.id,
        courseName: course.name,
        difficulty,
        totalLaps,
        cpus: telemetry,
      }),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Partial<CpuStrategyResponse> & {
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || `HTTP ${res.status}` };
    }
    return { ok: true, data: json as CpuStrategyResponse };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gemini CPU API communication failed',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
