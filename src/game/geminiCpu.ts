import type { CourseDefinition } from './tracks';
import type { CpuAiDirective, CpuDifficulty, KartState } from './types';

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
  signal?: AbortSignal;
}): Promise<{ ok: true; data: CpuStrategyResponse } | { ok: false; error: string }> {
  const { course, difficulty, totalLaps, karts, signal } = params;
  const cpuKarts = karts.filter((k) => k.isCpu && !k.finished);
  if (cpuKarts.length === 0) {
    return {
      ok: true,
      data: { model: 'gemini-4-hydrogen', difficulty, strategies: [] },
    };
  }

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

    return {
      id: cpu.id,
      name: cpu.name,
      rank: cpu.rank,
      lap: cpu.lap,
      progressPct: Math.round((cpu.trackProgress / Math.max(1, totalLaps)) * 100),
      speed: Math.round(cpu.speed * 10) / 10,
      maxSpeed: 32,
      heldItem: cpu.heldItem,
      nearestGapDist: Math.round(nearestGapDist),
      aheadRivalDist: Math.round(aheadRivalDist),
      behindRivalDist: Math.round(behindRivalDist),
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
