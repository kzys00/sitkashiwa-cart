import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

type CpuDifficulty = 'easy' | 'normal' | 'hard';

interface AheadObstacleTelemetry {
  kind: string;
  distAhead: number;
  lateralOffset: number;
  radius: number;
}

interface CpuTelemetry {
  id: string;
  name: string;
  rank: number;
  lap: number;
  progressPct: number;
  speed: number;
  maxSpeed: number;
  heldItem: string | null;
  nearestGapDist: number;
  aheadRivalDist: number;
  behindRivalDist: number;
  aheadObstacles?: AheadObstacleTelemetry[];
  recommendedSafeLaneBias?: number;
}

interface CpuStrategyRequestBody {
  courseId?: string;
  courseName?: string;
  difficulty?: CpuDifficulty;
  totalLaps?: number;
  cpus?: CpuTelemetry[];
}

interface CpuStrategyDirective {
  id: string;
  speedScale: number;
  lookAheadSteps: number;
  laneBias: number;
  itemAggression: number;
  gapJumpConfidence: number;
  tacticLabel: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getDifficultyBounds(difficulty: CpuDifficulty) {
  if (difficulty === 'easy') {
    return {
      thinkingLevel: ThinkingLevel.LOW,
      minSpeed: 1.0,
      maxSpeed: 1.0,
      minAgg: 0.2,
      maxAgg: 0.48,
      minJump: 0.22,
      maxJump: 0.58,
      profileDesc:
        'Same top speed & acceleration as player, but casual rookie technique: wide late cornering lines (lookAheadSteps 11-14), hesitant item timing, and often misses ramp jump-tricks.',
    };
  }
  if (difficulty === 'hard') {
    return {
      thinkingLevel: ThinkingLevel.HIGH,
      minSpeed: 1.0,
      maxSpeed: 1.0,
      minAgg: 0.85,
      maxAgg: 1.0,
      minJump: 0.92,
      maxJump: 1.0,
      profileDesc:
        'Same top speed & acceleration as player, but elite Shibaura Kashiwa ace technique: tight apexes (lookAheadSteps 6-8), smart overtaking lines, accurate item sniping, and consistently nails ramp jump-tricks & gap jumps.',
    };
  }
  return {
    thinkingLevel: ThinkingLevel.MEDIUM,
    minSpeed: 1.0,
    maxSpeed: 1.0,
    minAgg: 0.55,
    maxAgg: 0.82,
    minJump: 0.68,
    maxJump: 0.88,
    profileDesc:
      'Same top speed & acceleration as player, with balanced intermediate technique: clean racing lines (lookAheadSteps 8-10), fair duels, and solid ramp jump timing.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, geminiConfigured: Boolean(getGeminiClient()) });
  });

  app.post('/api/cpu-strategy', async (req, res) => {
    const body = (req.body ?? {}) as CpuStrategyRequestBody;
    const difficulty: CpuDifficulty =
      body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'normal';
    const cpus = Array.isArray(body.cpus) ? body.cpus.slice(0, 7) : [];

    if (cpus.length === 0) {
      res.status(400).json({ error: 'CPU telemetry list is empty.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY が設定されていないため、Gemini CPU戦略を取得できませんでした。Settings > Secrets を確認してください。',
      });
      return;
    }

    const bounds = getDifficultyBounds(difficulty);
    const promptPayload = {
      courseId: body.courseId ?? 'outer',
      courseName: body.courseName ?? '芝柏キャンパス',
      difficulty,
      totalLaps: body.totalLaps ?? 3,
      cpus,
    };

    try {
      const requestConfig = {
        systemInstruction:
          `You are the real-time race strategist for 3D kart racing CPU drivers on campus circuits. ` +
          `All racers share identical speed and acceleration rules (always output speedScale = 1.0). ` +
          `Difficulty="${difficulty}" ONLY changes driving technique: ${bounds.profileDesc} ` +
          `Each CPU telemetry includes "aheadObstacles" (forward static obstacles/hazards with distAhead in meters and lateralOffset from centerline) and "recommendedSafeLaneBias". ` +
          `When "aheadObstacles" is non-empty, ALWAYS steer "laneBias" onto the clear safe side away from obstacles/hazards (near recommendedSafeLaneBias, avoiding obstacles' lateralOffset) and use a tag like "障害物回避" or "危険回避". ` +
          `Output one directive per input CPU matching its exact "id". ` +
          `Set speedScale to 1.0, lookAheadSteps integer in [6, 14], ` +
          `laneBias in [-5.5, 5.5] (meters left/right of centerline to avoid aheadObstacles, clip apexes, or slipstream), ` +
          `itemAggression in [${bounds.minAgg}, ${bounds.maxAgg}], gapJumpConfidence in [${bounds.minJump}, ${bounds.maxJump}] (controls ramp jump-trick & pit jump timing), ` +
          `and tacticLabel as a concise Japanese tactical tag (4-10 chars, e.g. 障害物回避, イン攻め, ジャンプ加速狙い, アイテム狙撃).`,
        thinkingConfig: { thinkingLevel: bounds.thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            strategies: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  speedScale: { type: Type.NUMBER },
                  lookAheadSteps: { type: Type.INTEGER },
                  laneBias: { type: Type.NUMBER },
                  itemAggression: { type: Type.NUMBER },
                  gapJumpConfidence: { type: Type.NUMBER },
                  tacticLabel: { type: Type.STRING },
                },
                required: [
                  'id',
                  'speedScale',
                  'lookAheadSteps',
                  'laneBias',
                  'itemAggression',
                  'gapJumpConfidence',
                  'tacticLabel',
                ],
              },
            },
          },
          required: ['strategies'],
        },
      };

      const contents = `Generate racing AI tactical directives for each CPU kart based on live telemetry:\n${JSON.stringify(promptPayload)}`;
      let activeModel = 'gemini-4-hydrogen';
      let response;
      try {
        response = await ai.models.generateContent({
          model: activeModel,
          contents,
          config: requestConfig,
        });
      } catch (primaryErr) {
        const errText = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (/503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand/i.test(errText)) {
          activeModel = 'gemini-3.1-flash-lite';
          response = await ai.models.generateContent({
            model: activeModel,
            contents,
            config: requestConfig,
          });
        } else {
          throw primaryErr;
        }
      }

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText) as { strategies?: CpuStrategyDirective[] };
      const list = Array.isArray(parsed.strategies) ? parsed.strategies : [];

      const strategies: CpuStrategyDirective[] = cpus.map((cpu) => {
        const match = list.find((s) => s.id === cpu.id);
        return {
          id: cpu.id,
          speedScale: 1.0,
          lookAheadSteps: Math.round(clamp(match?.lookAheadSteps ?? (difficulty === 'hard' ? 7 : difficulty === 'easy' ? 13 : 9), 6, 14)),
          laneBias: clamp(match?.laneBias ?? (cpu.recommendedSafeLaneBias ?? 0), -5.5, 5.5),
          itemAggression: clamp(match?.itemAggression ?? (bounds.minAgg + bounds.maxAgg) * 0.5, bounds.minAgg, bounds.maxAgg),
          gapJumpConfidence: clamp(match?.gapJumpConfidence ?? (bounds.minJump + bounds.maxJump) * 0.5, bounds.minJump, bounds.maxJump),
          tacticLabel: (match?.tacticLabel || '標準走行').slice(0, 14),
        };
      });

      res.json({
        model: activeModel,
        difficulty,
        strategies,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini CPU strategy request failed';
      console.warn('[Gemini CPU Fallback]', msg);
      const fallbackStrategies: CpuStrategyDirective[] = cpus.map((cpu, idx) => ({
        id: cpu.id,
        speedScale: 1.0,
        lookAheadSteps: difficulty === 'hard' ? 7 : difficulty === 'easy' ? 13 : 9,
        laneBias: clamp(
          cpu.recommendedSafeLaneBias ?? ((idx % 3) - 1) * 1.9,
          -5.5,
          5.5
        ),
        itemAggression: (bounds.minAgg + bounds.maxAgg) * 0.5,
        gapJumpConfidence: (bounds.minJump + bounds.maxJump) * 0.5,
        tacticLabel: (cpu.aheadObstacles?.length ?? 0) > 0 ? '障害物回避' : '標準走行',
      }));
      res.json({
        model: 'deterministic-fallback',
        difficulty,
        strategies: fallbackStrategies,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
