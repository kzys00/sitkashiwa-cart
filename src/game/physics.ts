import { computeKartStats, ITEM_METADATA } from './catalog';
import {
  type CourseDefinition,
  getNearestTrackInfo,
  getSurfaceAt,
  isNearBuilding,
  resolveBuildingCollision,
} from './tracks';
import type {
  CpuAiDirective,
  CpuDifficulty,
  HazardEntity,
  InputState,
  ItemBoxState,
  ItemType,
  KartState,
  ProjectileEntity,
  RaceResultEntry,
} from './types';

export interface PhysicsEvents {
  jumped?: boolean;
  landed?: boolean;
  boosted?: boolean;
  slowed?: boolean;
  spun?: boolean;
  fellInPit?: boolean;
  pickedItem?: ItemType;
  usedItem?: ItemType;
  hitObstacle?: boolean;
  rampLandBoost?: boolean;
  finished?: boolean;
}

const GRAVITY = 26;
const KART_RADIUS = 1.15;
// Strict global speed cap so speed can never climb endlessly (~163 km/h max)
export const ABSOLUTE_MAX_SPEED = 48;
export const SLIPSTREAM_CHARGE_SECONDS = 2.1;

export function createInitialKartState(params: {
  id: string;
  name: string;
  color: string;
  chassisId: KartState['chassisId'];
  tireId: KartState['tireId'];
  isCpu: boolean;
  isLocal: boolean;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
  course: CourseDefinition;
}): { kart: KartState; accumulatedSteps: number } {
  const nearest = getNearestTrackInfo(params.course, params.spawnX, params.spawnZ);
  const n = params.course.samples.length;
  const initialSteps = nearest.idx > n * 0.5 ? nearest.idx - n : nearest.idx;

  return {
    kart: {
      id: params.id,
      name: params.name,
      color: params.color,
      chassisId: params.chassisId,
      tireId: params.tireId,
      isCpu: params.isCpu,
      isLocal: params.isLocal,
      x: params.spawnX,
      y: 0,
      z: params.spawnZ,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: params.spawnHeading,
      speed: 0,
      steerAngle: 0,
      grounded: true,
      boostTimer: 0,
      slowTimer: 0,
      spinTimer: 0,
      invulnTimer: 0,
      shieldTimer: 0,
      starTimer: 0,
      pitRespawnTimer: 0,
      jumpSquash: 0,
      pendingRampBoost: 0,
      slipstreamCharge: 0,
      wallReverseTimer: 0,
      wallReverseSteer: 0,
      cpuBlockedTimer: 0,
      heldItem: null,
      lap: 1,
      waypointIdx: nearest.idx,
      trackProgress: initialSteps / n,
      maxProgressReached: initialSteps / n,
      finished: false,
      finishTimeMs: null,
      rank: 1,
    },
    accumulatedSteps: initialSteps,
  };
}

export interface StepKartOptions {
  steerSensitivity?: number;
  cpuBaselineStats?: {
    maxSpeed: number;
    accel: number;
    offroadGrip: number;
  };
}

export function stepKartPhysics(
  kart: KartState,
  accumulatedSteps: number,
  input: InputState,
  course: CourseDefinition,
  totalLaps: number,
  elapsedMs: number,
  dt: number,
  raceStarted: boolean,
  options?: StepKartOptions
): { accumulatedSteps: number; events: PhysicsEvents } {
  const events: PhysicsEvents = {};
  const rawStats = computeKartStats(kart.chassisId, kart.tireId);
  const stats =
    kart.isCpu && options?.cpuBaselineStats
      ? {
          ...rawStats,
          maxSpeed: options.cpuBaselineStats.maxSpeed,
          accel: options.cpuBaselineStats.accel,
          offroadGrip: options.cpuBaselineStats.offroadGrip,
        }
      : rawStats;

  // Tick timers
  if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  if (kart.slowTimer > 0) kart.slowTimer = Math.max(0, kart.slowTimer - dt);
  if (kart.spinTimer > 0) kart.spinTimer = Math.max(0, kart.spinTimer - dt);
  if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  if (kart.starTimer > 0) kart.starTimer = Math.max(0, kart.starTimer - dt);
  if (kart.pitRespawnTimer > 0) kart.pitRespawnTimer = Math.max(0, kart.pitRespawnTimer - dt);
  if (kart.jumpSquash > 0) kart.jumpSquash = Math.max(0, kart.jumpSquash - dt);
  if ((kart.wallReverseTimer ?? 0) > 0) {
    kart.wallReverseTimer = Math.max(0, kart.wallReverseTimer - dt);
  }

  if (!raceStarted) {
    return { accumulatedSteps, events };
  }

  const nearest = getNearestTrackInfo(course, kart.x, kart.z, kart.waypointIdx);
  const onRoad = nearest.dist <= course.roadHalfWidth + 0.6;
  const surface = getSurfaceAt(course, kart.x, kart.z);

  const isSpinning = kart.spinTimer > 0;
  const isSlowed = kart.slowTimer > 0 && kart.starTimer <= 0;
  const isBoosting = kart.boostTimer > 0;
  const isStar = kart.starTimer > 0;

  let effectiveMaxSpeed = stats.maxSpeed;
  if (!onRoad && !isBoosting && !isStar) {
    effectiveMaxSpeed *= stats.offroadGrip;
  }
  if (isSlowed) {
    effectiveMaxSpeed *= 0.42;
  }
  if (isStar && isBoosting) {
    effectiveMaxSpeed = stats.maxSpeed + 15;
  } else if (isStar) {
    effectiveMaxSpeed = stats.maxSpeed + 14;
  } else if (isBoosting) {
    effectiveMaxSpeed = stats.maxSpeed + 11;
  }
  effectiveMaxSpeed = Math.min(ABSOLUTE_MAX_SPEED, effectiveMaxSpeed);

  // Acceleration & Braking with strict speed cap
  if (isSpinning) {
    kart.speed *= Math.max(0, 1 - 3.2 * dt);
    kart.steerAngle = 0;
  } else {
    if (input.forward || isBoosting || isStar) {
      const accelForce = isStar ? stats.accel * 2.4 : isBoosting ? stats.accel * 2.1 : stats.accel;
      if (kart.speed < effectiveMaxSpeed) {
        kart.speed = Math.min(effectiveMaxSpeed, kart.speed + accelForce * dt);
      }
    } else if (input.backward) {
      if (kart.speed > 1.5) {
        kart.speed -= stats.accel * 1.9 * dt;
      } else {
        kart.speed -= stats.accel * 0.85 * dt;
      }
    } else {
      kart.speed *= Math.max(0, 1 - 1.8 * dt);
      if (Math.abs(kart.speed) < 0.1) kart.speed = 0;
    }

    const minReverse = -stats.maxSpeed * 0.35;
    if (kart.speed > effectiveMaxSpeed) {
      kart.speed = Math.max(effectiveMaxSpeed, kart.speed - 24 * dt);
    } else if (kart.speed < minReverse) {
      kart.speed = minReverse;
    }
    kart.speed = Math.min(ABSOLUTE_MAX_SPEED, kart.speed);

    // Steering (Left = +heading, Right = -heading in Three.js Y-up right-handed coords)
    let steerInput = 0;
    if (input.left) steerInput += 1;
    if (input.right) steerInput -= 1;

    const steerMult = kart.isLocal
      ? Math.max(0.5, Math.min(1.8, options?.steerSensitivity ?? 1))
      : 1;
    kart.steerAngle = steerInput * Math.min(0.52, 0.42 * (0.75 + 0.25 * steerMult));
    const speedFactor = Math.min(1, Math.abs(kart.speed) / 8 + 0.25);
    const reverseFlip = kart.speed < -0.5 ? -1 : 1;
    const airFactor = kart.grounded ? 1 : 0.48;
    kart.heading += steerInput * stats.handling * steerMult * speedFactor * reverseFlip * airFactor * dt;
  }

  // Automatic Ramp Launch & Post-Landing Turbo (manual jump button removed)
  if (surface.ramp && !isSpinning && kart.grounded && kart.speed > 10) {
    const r = surface.ramp;
    const dx = kart.x - r.x;
    const dz = kart.z - r.z;
    const cos = Math.cos(r.rotY);
    const sin = Math.sin(r.rotY);
    const lz = dx * sin + dz * cos;
    if (lz >= r.length * 0.22) {
      kart.vy = Math.max(kart.vy, r.launchVy);
      kart.grounded = false;
      kart.jumpSquash = 0.26;
      if (kart.speed >= 13) {
        kart.pendingRampBoost = 0.95;
      }
      events.jumped = true;
    }
  }

  // Horizontal integration
  const fx = Math.sin(kart.heading);
  const fz = Math.cos(kart.heading);
  kart.vx = fx * kart.speed;
  kart.vz = fz * kart.speed;
  kart.x += kart.vx * dt;
  kart.z += kart.vz * dt;

  // Vertical gravity & ground clamp (including jump gap drop & instant rescue!)
  const wasGrounded = kart.grounded;
  kart.vy -= GRAVITY * dt;
  kart.y += kart.vy * dt;

  const newSurface = getSurfaceAt(course, kart.x, kart.z);
  const floorY = newSurface.groundY;

  if (isSpinning) {
    kart.pendingRampBoost = 0;
  }

  if (newSurface.inGap && kart.y < -0.78) {
    // Fell into a jump gap pit -> rescue along centerline with enough runway to clear the ramp!
    const n = course.samples.length;
    const baseIdx = newSurface.inGap.startIdx;
    let rescueIdx = (baseIdx - 12 + n) % n;
    let runwayDist = 0;
    let stepBack = 0;
    while (runwayDist < 34 && stepBack < 22) {
      const prevIdx = (baseIdx - stepBack + n) % n;
      const nextBackIdx = (prevIdx - 1 + n) % n;
      runwayDist += Math.hypot(
        course.samples[prevIdx].x - course.samples[nextBackIdx].x,
        course.samples[prevIdx].z - course.samples[nextBackIdx].z
      );
      rescueIdx = nextBackIdx;
      stepBack += 1;
    }
    const rescueSample = course.samples[rescueIdx];
    kart.x = rescueSample.x;
    kart.z = rescueSample.z;
    kart.y = 1.4;
    kart.vy = 0;
    kart.speed = 14;
    kart.heading = Math.atan2(rescueSample.tx, rescueSample.tz);
    kart.grounded = false;
    kart.pendingRampBoost = 0;
    kart.slipstreamCharge = 0;
    kart.slowTimer = 0;
    kart.wallReverseTimer = 0;
    kart.cpuBlockedTimer = 0;
    kart.invulnTimer = 1.8;
    kart.pitRespawnTimer = 1.25;
    events.fellInPit = true;
  } else if (kart.y <= floorY) {
    kart.y = floorY;
    if (!wasGrounded) {
      if (kart.pendingRampBoost > 0 && !newSurface.inGap) {
        // Mario-Kart style post-landing acceleration boost from jump ramps!
        kart.boostTimer = Math.max(kart.boostTimer, kart.pendingRampBoost);
        kart.speed = Math.min(ABSOLUTE_MAX_SPEED, Math.max(kart.speed, stats.maxSpeed + 11));
        kart.pendingRampBoost = 0;
        kart.jumpSquash = 0.26;
        events.boosted = true;
        events.rampLandBoost = true;
        events.landed = true;
      } else if (kart.vy < -4) {
        kart.jumpSquash = 0.18;
        events.landed = true;
      }
    }
    kart.vy = 0;
    kart.grounded = true;
  } else {
    kart.grounded = false;
  }

  let frontalWallHit = false;
  let escapeHintX: number | null = null;
  let escapeHintZ: number | null = null;
  const preColSpeed = kart.speed;

  // Building collisions (buildings act directly as smooth-sliding corridor walls)
  const preBx = kart.x;
  const preBz = kart.z;
  const bCol = resolveBuildingCollision(course.id, kart.x, kart.z, KART_RADIUS);
  if (bCol.hit) {
    kart.x = bCol.x;
    kart.z = bCol.z;
    const px = bCol.x - preBx;
    const pz = bCol.z - preBz;
    const pLen = Math.hypot(px, pz);
    if (pLen > 1e-4) {
      const wnx = px / pLen;
      const wnz = pz / pLen;
      const intoWall = Math.max(0, -(fx * wnx + fz * wnz));
      const slideRatio = Math.sqrt(Math.max(0, 1 - intoWall * intoWall));
      // Preserve tangential speed while scraping angled walls; only scrub heavily on dead-on impacts
      kart.speed *= 0.86 + 0.12 * slideRatio;

      // Gently deflect kart nose along the forward-facing wall tangent so scraping slides smoothly
      if (intoWall < 0.86) {
        let tanX = -wnz;
        let tanZ = wnx;
        if (tanX * fx + tanZ * fz < 0) {
          tanX = -tanX;
          tanZ = -tanZ;
        }
        const tanHeading = Math.atan2(tanX, tanZ);
        let tDiff = tanHeading - kart.heading;
        while (tDiff > Math.PI) tDiff -= Math.PI * 2;
        while (tDiff < -Math.PI) tDiff += Math.PI * 2;
        kart.heading += tDiff * Math.min(1, 5.2 * dt);
      }

      if (intoWall >= 0.85 || (intoWall > 0.45 && Math.abs(preColSpeed) < 5)) {
        frontalWallHit = true;
        escapeHintX = bCol.x + wnx * 8;
        escapeHintZ = bCol.z + wnz * 8;
      }
    } else {
      kart.speed *= 0.9;
    }
    events.hitObstacle = true;
  }

  // Track obstacle collisions (slide cleanly past edges, only stall on dead-center impacts)
  for (const obs of course.obstacles) {
    const dx = kart.x - obs.x;
    const dz = kart.z - obs.z;
    const minDist = KART_RADIUS + obs.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < minDist * minDist && kart.y < obs.height) {
      const dist = Math.sqrt(d2) || 0.01;
      const nx = dx / dist;
      const nz = dz / dist;
      const push = minDist - dist;
      kart.x += nx * push;
      kart.z += nz * push;
      const intoObs = Math.max(0, -(fx * nx + fz * nz));
      const slideObs = Math.sqrt(Math.max(0, 1 - intoObs * intoObs));
      kart.speed *= isStar ? 0.94 : 0.68 + 0.24 * slideObs;
      events.hitObstacle = true;
      if (intoObs > 0.8) {
        frontalWallHit = true;
        // Aim escape perpendicular to obstacle away from kart's side
        const obsTrack = getNearestTrackInfo(course, obs.x, obs.z, kart.waypointIdx);
        const obsLat =
          (obs.x - obsTrack.sample.x) * obsTrack.sample.nx +
          (obs.z - obsTrack.sample.z) * obsTrack.sample.nz;
        const dodgeSide = obsLat >= 0 ? -1 : 1;
        const safeLat = Math.max(
          -(course.roadHalfWidth - 2),
          Math.min(course.roadHalfWidth - 2, obsLat + dodgeSide * (obs.radius + 3.4))
        );
        escapeHintX = obsTrack.sample.x + obsTrack.sample.nx * safeLat + obsTrack.sample.tx * 8;
        escapeHintZ = obsTrack.sample.z + obsTrack.sample.nz * safeLat + obsTrack.sample.tz * 8;
      }
    }
  }

  // Roadside Guardrail / Wall Containment (smooth rail-sliding without snagging or reversing)
  const edgeCheck = getNearestTrackInfo(course, kart.x, kart.z, kart.waypointIdx);
  const s = edgeCheck.sample;
  const offX = kart.x - s.x;
  const offZ = kart.z - s.z;
  const signedLateral = offX * s.nx + offZ * s.nz;
  const maxAllowedLateral = course.roadHalfWidth + 0.55;
  if (
    Math.abs(signedLateral) > maxAllowedLateral &&
    Math.abs(signedLateral) < course.roadHalfWidth + 24 &&
    kart.y < 7.0
  ) {
    const sign = signedLateral >= 0 ? 1 : -1;
    const wallX = s.x + s.nx * sign * (course.roadHalfWidth + 1.25);
    const wallZ = s.z + s.nz * sign * (course.roadHalfWidth + 1.25);
    const nearBuilding = isNearBuilding(course.id, wallX, wallZ, 1.05);
    const clampLimit = nearBuilding ? course.roadHalfWidth + 2.0 : maxAllowedLateral;
    if (Math.abs(signedLateral) > clampLimit) {
      const excess = Math.abs(signedLateral) - clampLimit;
      kart.x -= s.nx * sign * excess;
      kart.z -= s.nz * sign * excess;
      const wallFacingDot = sign * (fx * s.nx + fz * s.nz);
      const slideGuard = Math.sqrt(Math.max(0, 1 - Math.max(0, wallFacingDot) ** 2));
      kart.speed *= 0.94 + 0.05 * slideGuard;
      if (wallFacingDot > 0.85 && Math.abs(kart.speed) < 6.0) {
        frontalWallHit = true;
      }
      const trackHeading = Math.atan2(s.tx, s.tz);
      let diff = trackHeading - kart.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      kart.heading += diff * Math.min(1, 7.5 * dt);
    }
  }

  // CPU & post-goal auto-drive frontal wall-collision & stuck recovery: arm reverse-and-turn sequence
  if (
    (kart.isCpu || kart.finished) &&
    kart.spinTimer <= 0 &&
    kart.pitRespawnTimer <= 0
  ) {
    if ((kart.wallReverseTimer ?? 0) <= 0.15) {
      const pushingForwardSlowly =
        input.forward && !input.backward && Math.abs(kart.speed) < 6.5;
      kart.cpuBlockedTimer = pushingForwardSlowly
        ? (kart.cpuBlockedTimer ?? 0) + dt
        : Math.max(0, (kart.cpuBlockedTimer ?? 0) - dt * 2);

      if (frontalWallHit || (kart.cpuBlockedTimer ?? 0) >= 0.35) {
        const nSamples = course.samples.length;
        const aheadSample = course.samples[(edgeCheck.idx + 8) % nSamples];
        const aimX = escapeHintX ?? aheadSample.x;
        const aimZ = escapeHintZ ?? aheadSample.z;
        const wantHeading = Math.atan2(aimX - kart.x, aimZ - kart.z);
        let escapeDiff = wantHeading - kart.heading;
        while (escapeDiff > Math.PI) escapeDiff -= Math.PI * 2;
        while (escapeDiff < -Math.PI) escapeDiff += Math.PI * 2;

        // If target is almost dead behind/ahead, pick the side with more room toward road centerline
        let escapeSteer = escapeDiff >= 0 ? 1 : -1;
        if (Math.abs(escapeDiff) < 0.12) {
          const toCenterX = s.x - kart.x;
          const toCenterZ = s.z - kart.z;
          const centerLeftDot = toCenterX * fz - toCenterZ * fx;
          escapeSteer = centerLeftDot >= 0 ? 1 : -1;
        }

        kart.wallReverseTimer = 0.95;
        kart.wallReverseSteer = escapeSteer;
        kart.cpuBlockedTimer = 0;
        kart.boostTimer = 0;
        kart.speed = Math.min(kart.speed, 1.5);
      }
    } else {
      kart.cpuBlockedTimer = 0;
      // If backed away sufficiently and nose already points cleanly toward road ahead, switch to forward-turn Phase 2
      if ((kart.wallReverseTimer ?? 0) > 0.35 && (kart.wallReverseTimer ?? 0) < 0.72) {
        const aheadSample = course.samples[(edgeCheck.idx + 7) % course.samples.length];
        const openHeading = Math.atan2(aheadSample.x - kart.x, aheadSample.z - kart.z);
        let alignDiff = openHeading - kart.heading;
        while (alignDiff > Math.PI) alignDiff -= Math.PI * 2;
        while (alignDiff < -Math.PI) alignDiff += Math.PI * 2;
        if (Math.abs(alignDiff) < 0.24) {
          kart.wallReverseTimer = 0.35;
        }
      }
    }
  }

  // Outer world bounds (expanded for 専松＆芝柏超レース)
  const minX = -340;
  const maxX = course.id === 'ultra_grand' ? 850 : 340;
  const minZ = -340;
  const maxZ = 340;
  if (kart.x > maxX) {
    kart.x = maxX;
    kart.speed *= 0.7;
  } else if (kart.x < minX) {
    kart.x = minX;
    kart.speed *= 0.7;
  }
  if (kart.z > maxZ) {
    kart.z = maxZ;
    kart.speed *= 0.7;
  } else if (kart.z < minZ) {
    kart.z = minZ;
    kart.speed *= 0.7;
  }

  // Lap & Progress update using accumulated spline steps
  const afterInfo = getNearestTrackInfo(course, kart.x, kart.z, kart.waypointIdx);
  const n = course.samples.length;
  let stepDelta = afterInfo.idx - kart.waypointIdx;
  if (stepDelta > n * 0.5) stepDelta -= n;
  if (stepDelta < -n * 0.5) stepDelta += n;

  accumulatedSteps += stepDelta;
  kart.waypointIdx = afterInfo.idx;
  kart.trackProgress = accumulatedSteps / n;
  if (kart.trackProgress > kart.maxProgressReached) {
    kart.maxProgressReached = kart.trackProgress;
  }

  const computedLap = Math.max(1, Math.min(totalLaps, Math.floor(kart.trackProgress) + 1));
  if (!kart.finished) {
    kart.lap = computedLap;
    if (kart.trackProgress >= totalLaps) {
      kart.finished = true;
      kart.finishTimeMs = elapsedMs;
      events.finished = true;
    }
  }

  return { accumulatedSteps, events };
}

/**
 * Mario-Kart-style Slipstream (Drafting):
 * Following closely behind another kart for ~2.1s charges slipstream and triggers a speed burst!
 */
export function stepSlipstream(
  karts: KartState[],
  dt: number,
  raceStarted: boolean,
  cpuBaselineStats?: { maxSpeed: number; accel: number; offroadGrip: number }
): string[] {
  const triggeredIds: string[] = [];
  if (!raceStarted) return triggeredIds;

  for (const follower of karts) {
    if (
      follower.finished ||
      follower.spinTimer > 0 ||
      follower.slowTimer > 0 ||
      follower.boostTimer > 0 ||
      follower.starTimer > 0 ||
      follower.pitRespawnTimer > 0 ||
      follower.speed < 13
    ) {
      follower.slipstreamCharge = Math.max(0, follower.slipstreamCharge - dt * 1.8);
      continue;
    }

    const fx = Math.sin(follower.heading);
    const fz = Math.cos(follower.heading);
    let drafting = false;

    for (const leader of karts) {
      if (leader.id === follower.id || leader.finished) continue;
      if (leader.speed < 12) continue;

      const dx = leader.x - follower.x;
      const dz = leader.z - follower.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.0 || dist > 28) continue;

      const ux = dx / dist;
      const uz = dz / dist;
      // Leader must be closely ahead along follower's forward sightline
      const forwardDot = ux * fx + uz * fz;
      if (forwardDot < 0.86) continue;

      // Lateral offset from follower's centerline
      const lateral = Math.abs(ux * fz - uz * fx) * dist;
      if (lateral > 3.4) continue;

      // Both karts moving in roughly the same direction
      const lfx = Math.sin(leader.heading);
      const lfz = Math.cos(leader.heading);
      if (fx * lfx + fz * lfz < 0.75) continue;

      drafting = true;
      break;
    }

    if (drafting) {
      follower.slipstreamCharge += dt;
      if (follower.slipstreamCharge >= SLIPSTREAM_CHARGE_SECONDS) {
        follower.slipstreamCharge = 0;
        const baseMaxSpeed =
          follower.isCpu && cpuBaselineStats
            ? cpuBaselineStats.maxSpeed
            : computeKartStats(follower.chassisId, follower.tireId).maxSpeed;
        follower.boostTimer = Math.max(follower.boostTimer, 1.45);
        follower.speed = Math.min(ABSOLUTE_MAX_SPEED, Math.max(follower.speed, baseMaxSpeed + 11));
        triggeredIds.push(follower.id);
      }
    } else {
      follower.slipstreamCharge = Math.max(0, follower.slipstreamCharge - dt * 1.4);
    }
  }

  return triggeredIds;
}

export function resolveKartToKartCollisions(karts: KartState[]): void {
  const minDist = KART_RADIUS * 2.05;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      if (Math.abs(a.y - b.y) > 1.8) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDistSq) {
        const dist = Math.sqrt(d2) || 0.01;
        const overlap = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;

        const wA = computeKartStats(a.chassisId, a.tireId).weight;
        const wB = computeKartStats(b.chassisId, b.tireId).weight;
        const totalW = wA + wB;

        a.x -= nx * overlap * (wB / totalW) * 2;
        a.z -= nz * overlap * (wB / totalW) * 2;
        b.x += nx * overlap * (wA / totalW) * 2;
        b.z += nz * overlap * (wA / totalW) * 2;

        // Golden Compass star ramming & Chalkboard Shield bump
        if (a.starTimer > 0 && b.starTimer <= 0 && b.invulnTimer <= 0) {
          if (b.shieldTimer > 0) {
            b.shieldTimer = 0;
            b.invulnTimer = 0.8;
          } else {
            b.spinTimer = Math.max(b.spinTimer, 1.3);
            b.invulnTimer = 1.8;
            b.speed *= 0.4;
          }
        } else if (b.starTimer > 0 && a.starTimer <= 0 && a.invulnTimer <= 0) {
          if (a.shieldTimer > 0) {
            a.shieldTimer = 0;
            a.invulnTimer = 0.8;
          } else {
            a.spinTimer = Math.max(a.spinTimer, 1.3);
            a.invulnTimer = 1.8;
            a.speed *= 0.4;
          }
        } else if (a.shieldTimer > 0 && b.shieldTimer <= 0 && b.invulnTimer <= 0) {
          b.speed *= 0.72;
        } else if (b.shieldTimer > 0 && a.shieldTimer <= 0 && a.invulnTimer <= 0) {
          a.speed *= 0.72;
        }
      }
    }
  }
}

export function computeRankings(karts: KartState[]): void {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.trackProgress - a.trackProgress;
  });

  for (let i = 0; i < sorted.length; i++) {
    sorted[i].rank = i + 1;
  }
}

export function areAllKartsFinished(karts: KartState[]): boolean {
  return karts.length > 0 && karts.every((k) => k.finished);
}

export function buildFinalRaceResults(karts: KartState[]): RaceResultEntry[] {
  computeRankings(karts);
  return [...karts]
    .sort((a, b) => a.rank - b.rank)
    .map((k) => ({
      id: k.id,
      name: k.name,
      color: k.color,
      rank: k.rank,
      finishTimeMs: k.finishTimeMs,
      isLocal: k.isLocal,
      isCpu: k.isCpu,
      chassisId: k.chassisId,
      tireId: k.tireId,
    }));
}

export function rollRandomItem(rank: number, totalRacers: number, rng = Math.random): ItemType {
  const r = rng();
  const isTrailing = totalRacers > 1 && rank >= Math.ceil(totalRacers * 0.6);
  const isLeader = rank === 1 && totalRacers > 1;

  if (isTrailing) {
    if (r < 0.24) return 'mushroom';
    if (r < 0.44) return 'golden_compass';
    if (r < 0.68) return 'ruler';
    if (r < 0.84) return 'eraser';
    if (r < 0.94) return 'chalk_shield';
    return 'pencil';
  }
  if (isLeader) {
    if (r < 0.26) return 'nerikeshi';
    if (r < 0.50) return 'pencil';
    if (r < 0.72) return 'chalk_shield';
    if (r < 0.88) return 'eraser';
    return 'mushroom';
  }
  if (r < 0.16) return 'nerikeshi';
  if (r < 0.34) return 'mushroom';
  if (r < 0.50) return 'pencil';
  if (r < 0.66) return 'eraser';
  if (r < 0.80) return 'ruler';
  if (r < 0.92) return 'chalk_shield';
  return 'golden_compass';
}

export function useKartItem(
  kart: KartState,
  throwForward: boolean,
  idPrefix: string
): {
  used: ItemType | null;
  spawnedHazard?: HazardEntity;
  spawnedProjectile?: ProjectileEntity;
} {
  const item = kart.heldItem;
  if (!item) return { used: null };
  kart.heldItem = null;

  const fx = Math.sin(kart.heading);
  const fz = Math.cos(kart.heading);

  if (item === 'mushroom') {
    kart.boostTimer = Math.max(kart.boostTimer, 1.8);
    return { used: 'mushroom' };
  }

  if (item === 'chalk_shield') {
    kart.shieldTimer = Math.max(kart.shieldTimer, 7.0);
    return { used: 'chalk_shield' };
  }

  if (item === 'golden_compass') {
    kart.starTimer = Math.max(kart.starTimer, 5.0);
    kart.slowTimer = 0;
    kart.spinTimer = 0;
    return { used: 'golden_compass' };
  }

  if (item === 'eraser' || item === 'ruler') {
    const launchSpeed =
      item === 'ruler' ? Math.max(44, kart.speed + 22) : Math.max(48, kart.speed + 26);
    return {
      used: item,
      spawnedProjectile: {
        id: `${idPrefix}_${Math.random().toString(36).slice(2, 8)}`,
        type: item,
        ownerId: kart.id,
        x: kart.x + fx * 2.3,
        y: kart.y + 0.55,
        z: kart.z + fz * 2.3,
        vx: fx * launchSpeed,
        vz: fz * launchSpeed,
        rotationY: kart.heading,
        bouncesLeft: item === 'ruler' ? 2 : 1,
        ttl: item === 'ruler' ? 6.5 : 5.5,
      },
    };
  }

  if (throwForward) {
    const throwSpeed = Math.max(26, kart.speed + 14);
    return {
      used: item,
      spawnedHazard: {
        id: `${idPrefix}_${Math.random().toString(36).slice(2, 8)}`,
        type: item,
        ownerId: kart.id,
        x: kart.x + fx * 2.1,
        y: kart.y + 0.8,
        z: kart.z + fz * 2.1,
        vx: fx * throwSpeed,
        vy: 7.5,
        vz: fz * throwSpeed,
        rotationY: kart.heading + Math.PI * 0.5,
        settled: false,
        ttl: 30,
      },
    };
  } else {
    return {
      used: item,
      spawnedHazard: {
        id: `${idPrefix}_${Math.random().toString(36).slice(2, 8)}`,
        type: item,
        ownerId: kart.id,
        x: kart.x - fx * 2.2,
        y: kart.y,
        z: kart.z - fz * 2.2,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY: kart.heading + Math.PI * 0.5,
        settled: true,
        ttl: 35,
      },
    };
  }
}

export function stepHazardsAndProjectiles(params: {
  hazards: HazardEntity[];
  projectiles: ProjectileEntity[];
  itemBoxes: ItemBoxState[];
  karts: KartState[];
  course: CourseDefinition;
  itemsEnabled: boolean;
  dt: number;
}): {
  hitKartIds: Array<{ kartId: string; effect: 'slow' | 'spin' | 'shield_break'; removedId: string }>;
  pickedBoxes: Array<{ kartId: string; boxId: string; item: ItemType }>;
} {
  const { hazards, projectiles, itemBoxes, karts, course, itemsEnabled, dt } = params;
  const hitKartIds: Array<{
    kartId: string;
    effect: 'slow' | 'spin' | 'shield_break';
    removedId: string;
  }> = [];
  const pickedBoxes: Array<{ kartId: string; boxId: string; item: ItemType }> = [];

  for (const box of itemBoxes) {
    if (box.respawnTimer > 0) {
      box.respawnTimer = Math.max(0, box.respawnTimer - dt);
      continue;
    }
    if (!itemsEnabled) continue;

    for (const kart of karts) {
      if (kart.finished) continue;
      const dx = kart.x - box.x;
      const dz = kart.z - box.z;
      if (dx * dx + dz * dz < 2.2 * 2.2 && Math.abs(kart.y - box.y) < 2.2) {
        box.respawnTimer = 4.0;
        if (!kart.heldItem) {
          const item = rollRandomItem(kart.rank, karts.length);
          kart.heldItem = item;
          pickedBoxes.push({ kartId: kart.id, boxId: box.id, item });
        }
        break;
      }
    }
  }

  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    h.ttl -= dt;
    if (h.ttl <= 0) {
      hazards.splice(i, 1);
      continue;
    }

    if (!h.settled) {
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      h.vy -= GRAVITY * dt;
      h.y += h.vy * dt;
      const floorY = Math.max(0, getSurfaceAt(course, h.x, h.z).groundY);
      if (h.y <= floorY) {
        h.y = floorY;
        h.vy = 0;
        h.vx = 0;
        h.vz = 0;
        h.settled = true;
      }
    }

    let consumed = false;
    for (const kart of karts) {
      if (kart.finished) continue;
      if (!h.settled && kart.id === h.ownerId) continue;
      if (kart.invulnTimer > 0) continue;
      const dx = kart.x - h.x;
      const dz = kart.z - h.z;
      const hitR = h.type === 'nerikeshi' ? 1.85 : 1.7;
      if (dx * dx + dz * dz < hitR * hitR && Math.abs(kart.y - h.y) < 1.5) {
        if (kart.starTimer > 0) {
          consumed = true;
          break;
        }
        if (kart.shieldTimer > 0) {
          kart.shieldTimer = 0;
          kart.invulnTimer = 0.6;
          hitKartIds.push({ kartId: kart.id, effect: 'shield_break', removedId: h.id });
          consumed = true;
          break;
        }
        if (h.type === 'nerikeshi') {
          kart.slowTimer = Math.max(kart.slowTimer, 2.3);
          kart.speed *= 0.45;
          hitKartIds.push({ kartId: kart.id, effect: 'slow', removedId: h.id });
        } else {
          kart.spinTimer = Math.max(kart.spinTimer, 1.35);
          kart.invulnTimer = 1.8;
          hitKartIds.push({ kartId: kart.id, effect: 'spin', removedId: h.id });
        }
        consumed = true;
        break;
      }
    }
    if (consumed) {
      hazards.splice(i, 1);
    }
  }

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.ttl -= dt;
    if (p.ttl <= 0) {
      projectiles.splice(i, 1);
      continue;
    }

    if (p.type === 'ruler') {
      const pSpeed = Math.hypot(p.vx, p.vz) || 44;
      const dirX = p.vx / pSpeed;
      const dirZ = p.vz / pSpeed;
      let bestTarget: KartState | null = null;
      let bestDist = 36;
      for (const k of karts) {
        if (k.id === p.ownerId || k.finished) continue;
        const dx = k.x - p.x;
        const dz = k.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < bestDist && dist > 1) {
          const dot = (dx / dist) * dirX + (dz / dist) * dirZ;
          if (dot > 0.2) {
            bestDist = dist;
            bestTarget = k;
          }
        }
      }
      if (bestTarget) {
        const wantAngle = Math.atan2(bestTarget.x - p.x, bestTarget.z - p.z);
        const curAngle = Math.atan2(p.vx, p.vz);
        let diff = wantAngle - curAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = 2.6 * dt;
        const nextAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
        p.vx = Math.sin(nextAngle) * pSpeed;
        p.vz = Math.cos(nextAngle) * pSpeed;
      }
    }

    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y = Math.max(0, getSurfaceAt(course, p.x, p.z).groundY) + 0.55;
    p.rotationY += (p.type === 'ruler' ? 14 : 8) * dt;

    const bCol = resolveBuildingCollision(course.id, p.x, p.z, 0.75);
    if (bCol.hit) {
      if (p.bouncesLeft > 0) {
        p.bouncesLeft -= 1;
        const nx = bCol.x - p.x;
        const nz = bCol.z - p.z;
        const nLen = Math.hypot(nx, nz) || 1;
        const unx = nx / nLen;
        const unz = nz / nLen;
        const dot = p.vx * unx + p.vz * unz;
        p.vx -= 2 * dot * unx;
        p.vz -= 2 * dot * unz;
        p.x = bCol.x;
        p.z = bCol.z;
      } else {
        projectiles.splice(i, 1);
        continue;
      }
    }

    let hit = false;
    for (const kart of karts) {
      if (kart.finished) continue;
      if (kart.id === p.ownerId && p.ttl > 5.1) continue;
      if (kart.invulnTimer > 0) continue;
      const dx = kart.x - p.x;
      const dz = kart.z - p.z;
      if (dx * dx + dz * dz < 1.9 * 1.9 && Math.abs(kart.y - (p.y - 0.55)) < 1.6) {
        if (kart.starTimer > 0) {
          hit = true;
          break;
        }
        if (kart.shieldTimer > 0) {
          kart.shieldTimer = 0;
          kart.invulnTimer = 0.6;
          hitKartIds.push({ kartId: kart.id, effect: 'shield_break', removedId: p.id });
          hit = true;
          break;
        }
        kart.spinTimer = Math.max(kart.spinTimer, 1.45);
        kart.invulnTimer = 1.9;
        kart.speed *= 0.35;
        hitKartIds.push({ kartId: kart.id, effect: 'spin', removedId: p.id });
        hit = true;
        break;
      }
    }
    if (hit) {
      projectiles.splice(i, 1);
    }
  }

  return { hitKartIds, pickedBoxes };
}

export function computeCpuInput(
  kart: KartState,
  course: CourseDefinition,
  difficulty: CpuDifficulty,
  karts: KartState[],
  cpuIndex: number,
  directive?: CpuAiDirective,
  hazards: HazardEntity[] = [],
  cpuBaselineMaxSpeed?: number
): { input: InputState; throwForward: boolean } {
  // Active wall-collision recovery: reverse away from wall while turning, then accelerate past it
  const revTimer = kart.wallReverseTimer ?? 0;
  if (revTimer > 0) {
    const dir = (kart.wallReverseSteer ?? 1) >= 0 ? 1 : -1;
    if (revTimer > 0.35) {
      // Phase 1: back up; when speed < -0.5, flip steering input so nose swings in `dir`
      const flip = kart.speed < -0.5 ? -1 : 1;
      const steer = dir * flip;
      return {
        input: {
          forward: false,
          backward: true,
          left: steer > 0,
          right: steer < 0,
          itemJustPressed: false,
        },
        throwForward: false,
      };
    }
    // Phase 2: pull forward while turning in `dir` around the cleared wall/obstacle
    return {
      input: {
        forward: true,
        backward: false,
        left: dir > 0,
        right: dir < 0,
        itemJustPressed: false,
      },
      throwForward: false,
    };
  }

  const n = course.samples.length;
  const defaultLookAhead = difficulty === 'hard' ? 7 : difficulty === 'normal' ? 9 : 13;
  const lookAheadSteps = Math.max(5, Math.min(14, directive?.lookAheadSteps ?? defaultLookAhead));
  const targetIdx = (kart.waypointIdx + lookAheadSteps) % n;
  const target = course.samples[targetIdx];

  const safeRoadHalf = Math.max(3, course.roadHalfWidth - 2.0);
  const baseLane = ((cpuIndex % 3) - 1) * (difficulty === 'easy' ? 2.6 : 1.9);
  let laneOffset = Math.max(
    -course.roadHalfWidth * 0.62,
    Math.min(course.roadHalfWidth * 0.62, directive?.laneBias ?? baseLane)
  );

  // Real-time forward obstacle, building wall, & placed hazard detection + lateral evasion
  const fx = Math.sin(kart.heading);
  const fz = Math.cos(kart.heading);
  const curSample = course.samples[kart.waypointIdx];
  const kartLateral =
    (kart.x - curSample.x) * curSample.nx + (kart.z - curSample.z) * curSample.nz;
  const scanRange = difficulty === 'hard' ? 42 : difficulty === 'normal' ? 32 : 22;

  interface ThreatInfo {
    fwdDist: number;
    safeLat: number;
    sampleX: number;
    sampleZ: number;
    nx: number;
    nz: number;
  }
  let closestThreat: ThreatInfo | null = null;

  const checkBlocker = (bx: number, bz: number, radius: number) => {
    const dx = bx - kart.x;
    const dz = bz - kart.z;
    const euclidDist = Math.hypot(dx, dz);
    if (euclidDist > scanRange + 6) return;

    const fwdDist = dx * fx + dz * fz;
    const tangentFwd = dx * curSample.tx + dz * curSample.tz;
    const effectiveFwd = Math.max(fwdDist, tangentFwd);
    if (effectiveFwd < 0.4 || effectiveFwd > scanRange) return;

    const obsTrack = getNearestTrackInfo(course, bx, bz, kart.waypointIdx);
    if (obsTrack.dist > course.roadHalfWidth + 2.5) return;
    const splineFwdSteps = (obsTrack.idx - kart.waypointIdx + n) % n;
    if (splineFwdSteps > 28) return;

    const obsLat =
      (bx - obsTrack.sample.x) * obsTrack.sample.nx + (bz - obsTrack.sample.z) * obsTrack.sample.nz;

    // Kart-local lateral offset (leftvec = (fz, -fx))
    const kartLocalLat = dx * fz - dz * fx;
    const clearance = radius + 2.55;
    const alongIntendedLane =
      Math.abs(laneOffset - obsLat) < clearance || Math.abs(kartLateral - obsLat) < clearance;
    const directlyInNose = fwdDist > 0 && fwdDist < 20 && Math.abs(kartLocalLat) < clearance;
    if (!alongIntendedLane && !directlyInNose) return;

    const negTarget = obsLat - (radius + 3.2);
    const posTarget = obsLat + (radius + 3.2);
    let dodgeLat: number;
    if (negTarget < -safeRoadHalf && posTarget <= safeRoadHalf) {
      dodgeLat = posTarget;
    } else if (posTarget > safeRoadHalf && negTarget >= -safeRoadHalf) {
      dodgeLat = negTarget;
    } else if (obsLat >= 0) {
      dodgeLat = Math.max(-safeRoadHalf, negTarget);
    } else {
      dodgeLat = Math.min(safeRoadHalf, posTarget);
    }

    if (!closestThreat || effectiveFwd < closestThreat.fwdDist) {
      closestThreat = {
        fwdDist: effectiveFwd,
        safeLat: dodgeLat,
        sampleX: obsTrack.sample.x,
        sampleZ: obsTrack.sample.z,
        nx: obsTrack.sample.nx,
        nz: obsTrack.sample.nz,
      };
    }
  };

  for (const obs of course.obstacles) {
    checkBlocker(obs.x, obs.z, obs.radius);
  }
  for (const h of hazards) {
    if (h.ownerId === kart.id && !h.settled) continue;
    checkBlocker(h.x, h.z, h.type === 'nerikeshi' ? 1.85 : 1.7);
  }

  let tx = target.x + target.nx * laneOffset;
  let tz = target.z + target.nz * laneOffset;

  const threat = closestThreat as ThreatInfo | null;
  if (threat) {
    laneOffset = threat.safeLat;
    if (threat.fwdDist < 24) {
      // Aim directly past the obstacle's clear flank instead of cutting across its corner
      tx = threat.sampleX + threat.nx * threat.safeLat;
      tz = threat.sampleZ + threat.nz * threat.safeLat;
    } else {
      tx = target.x + target.nx * laneOffset;
      tz = target.z + target.nz * laneOffset;
    }
  } else {
    // Proactive building-wall probe along heading (8m / 16m / 24m) so CPUs steer clear before impact
    for (const probeDist of [8, 16, 24]) {
      const px = kart.x + fx * probeDist;
      const pz = kart.z + fz * probeDist;
      if (resolveBuildingCollision(course.id, px, pz, KART_RADIUS + 0.85).hit) {
        const leftHeading = kart.heading + 0.45;
        const rightHeading = kart.heading - 0.45;
        const leftBlocked = resolveBuildingCollision(
          course.id,
          kart.x + Math.sin(leftHeading) * probeDist,
          kart.z + Math.cos(leftHeading) * probeDist,
          KART_RADIUS + 0.7
        ).hit;
        const rightBlocked = resolveBuildingCollision(
          course.id,
          kart.x + Math.sin(rightHeading) * probeDist,
          kart.z + Math.cos(rightHeading) * probeDist,
          KART_RADIUS + 0.7
        ).hit;
        if (!leftBlocked && rightBlocked) {
          tx = kart.x + Math.sin(leftHeading) * 14;
          tz = kart.z + Math.cos(leftHeading) * 14;
        } else if (!rightBlocked && leftBlocked) {
          tx = kart.x + Math.sin(rightHeading) * 14;
          tz = kart.z + Math.cos(rightHeading) * 14;
        } else {
          // Aim straight back onto centerline ahead
          const nextS = course.samples[(kart.waypointIdx + 5) % n];
          tx = nextS.x;
          tz = nextS.z;
        }
        break;
      }
    }

    // Align straight through upcoming pre-pit ramps (no curve-cutting or braking before jump!)
    let approachingGapRamp = false;
    for (const gap of course.gaps) {
      const fwdSteps = (gap.startIdx - kart.waypointIdx + n) % n;
      const gDist = Math.hypot(gap.x - kart.x, gap.z - kart.z);
      if (gDist < 48 && fwdSteps <= 16) {
        approachingGapRamp = true;
        const ramp = course.ramps.find((r) => r.id === `${gap.id}_ramp`);
        if (ramp) {
          const rdx = ramp.x - kart.x;
          const rdz = ramp.z - kart.z;
          const rDot = rdx * Math.sin(ramp.rotY) + rdz * Math.cos(ramp.rotY);
          if (rDot > -2.5) {
            // Aim squarely at the ramp center (with tiny safe lane offset) before launch
            const safeBias = Math.max(-2.2, Math.min(2.2, laneOffset * 0.25));
            const rnx = -Math.cos(ramp.rotY);
            const rnz = Math.sin(ramp.rotY);
            tx = ramp.x + rnx * safeBias;
            tz = ramp.z + rnz * safeBias;
          } else {
            // Already on ramp lip / crossing gap -> aim directly at gap exit centerline
            const exitS = course.samples[(gap.endIdx + 3) % n];
            tx = exitS.x;
            tz = exitS.z;
          }
        } else {
          const shortTarget = course.samples[(kart.waypointIdx + 4) % n];
          tx = shortTarget.x;
          tz = shortTarget.z;
        }
        break;
      }
    }

    if (!approachingGapRamp && kart.pitRespawnTimer > 0) {
      const shortTarget = course.samples[(kart.waypointIdx + 4) % n];
      tx = shortTarget.x;
      tz = shortTarget.z;
    }
  }

  const desiredHeading = Math.atan2(tx - kart.x, tz - kart.z);
  let angleDiff = desiredHeading - kart.heading;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  // Equal speed conditions for ALL CPU levels (100% same top speed & acceleration as players).
  const maxAllowed =
    cpuBaselineMaxSpeed ?? computeKartStats(kart.chassisId, kart.tireId).maxSpeed;
  const deadzone = difficulty === 'hard' ? 0.04 : difficulty === 'normal' ? 0.08 : 0.15;
  const brakeThreshold = difficulty === 'hard' ? 0.92 : difficulty === 'normal' ? 0.76 : 0.56;
  const cornerTargetRatio = difficulty === 'hard' ? 0.86 : difficulty === 'normal' ? 0.78 : 0.72;
  const onRampOrNearGap =
    getSurfaceAt(course, kart.x, kart.z).ramp !== null ||
    course.gaps.some((g) => Math.hypot(g.x - kart.x, g.z - kart.z) < 28);
  const cornerBrake =
    !onRampOrNearGap &&
    Math.abs(angleDiff) > brakeThreshold &&
    kart.speed > maxAllowed * cornerTargetRatio;
  const shouldThrottle = !cornerBrake;

  let itemJustPressed = false;
  let throwForward = false;
  const itemAggression =
    directive?.itemAggression ?? (difficulty === 'hard' ? 0.95 : difficulty === 'normal' ? 0.7 : 0.32);

  if (kart.heldItem && !kart.finished) {
    if (kart.heldItem === 'mushroom' || kart.heldItem === 'golden_compass') {
      if (Math.abs(angleDiff) < 0.35 && Math.random() < itemAggression) {
        itemJustPressed = true;
      }
    } else if (kart.heldItem === 'chalk_shield') {
      if (kart.shieldTimer <= 0 && Math.random() < itemAggression) {
        itemJustPressed = true;
      }
    } else if (kart.heldItem === 'eraser' || kart.heldItem === 'ruler') {
      const fx = Math.sin(kart.heading);
      const fz = Math.cos(kart.heading);
      const maxRange = difficulty === 'hard' ? 42 : difficulty === 'normal' ? 32 : 24;
      const aimCos = difficulty === 'hard' ? 0.74 : difficulty === 'normal' ? 0.84 : 0.92;
      for (const other of karts) {
        if (other.id === kart.id || other.finished) continue;
        const dx = other.x - kart.x;
        const dz = other.z - kart.z;
        const dist = Math.hypot(dx, dz);
        if (dist < maxRange && (dx * fx + dz * fz) / (dist || 1) > aimCos) {
          if (Math.random() < itemAggression) {
            itemJustPressed = true;
            throwForward = true;
          }
          break;
        }
      }
    } else {
      const fx = Math.sin(kart.heading);
      const fz = Math.cos(kart.heading);
      let rivalCloseBehind = false;
      for (const other of karts) {
        if (other.id === kart.id || other.finished) continue;
        const dx = other.x - kart.x;
        const dz = other.z - kart.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 18 && (dx * fx + dz * fz) / (dist || 1) < -0.5) {
          rivalCloseBehind = true;
          break;
        }
      }
      if (rivalCloseBehind && Math.random() < itemAggression * 0.45) {
        itemJustPressed = true;
        throwForward = false;
      } else if (Math.random() < 0.025 * itemAggression) {
        itemJustPressed = true;
        throwForward = false;
      }
    }
  }

  return {
    input: {
      forward: shouldThrottle,
      backward: cornerBrake,
      left: angleDiff > deadzone,
      right: angleDiff < -deadzone,
      itemJustPressed,
    },
    throwForward,
  };
}

export function getItemDisplayMeta(item: ItemType | null) {
  return item ? ITEM_METADATA[item] : null;
}
