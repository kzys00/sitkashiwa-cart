import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKartStats,
  getAvailableChassisIds,
  getAvailableTireIds,
} from './catalog';
import {
  ABSOLUTE_MAX_SPEED,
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
} from './physics';
import { COURSES, getNearestTrackInfo, getStartingGridSlot } from './tracks';
import type { CpuAiDirective, HazardEntity, InputState, ItemBoxState, ProjectileEntity } from './types';

const IDLE_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  itemJustPressed: false,
};

test('computeKartStats and edition part filters work for Shibaura, Senshu, and Ultra', () => {
  const stdNormal = computeKartStats('standard', 'normal');
  const speedSlick = computeKartStats('speedster', 'slick');
  const buggyOffroad = computeKartStats('buggy', 'offroad');
  const senshuSport = computeKartStats('senshu_green', 'turf_grip');

  assert.ok(speedSlick.maxSpeed > stdNormal.maxSpeed);
  assert.ok(buggyOffroad.offroadGrip > speedSlick.offroadGrip);
  assert.ok(senshuSport.offroadGrip > stdNormal.offroadGrip);

  assert.equal(getAvailableChassisIds('shiba').length, 4);
  assert.equal(getAvailableTireIds('shiba').length, 4);
  assert.equal(getAvailableChassisIds('senshu').length, 4);
  assert.equal(getAvailableTireIds('senshu').length, 4);
  assert.equal(getAvailableChassisIds('ultra').length, 8);
  assert.equal(getAvailableTireIds('ultra').length, 8);
});

test('kart accelerates forward, steers left/right, and respects top-speed cap without jump button', () => {
  const course = COURSES.outer;
  const spawn = getStartingGridSlot(course, 0);
  const { kart, accumulatedSteps } = createInitialKartState({
    id: 'p1',
    name: 'Tester',
    color: '#EF4444',
    chassisId: 'speedster',
    tireId: 'slick',
    isCpu: false,
    isLocal: true,
    spawnX: spawn.x,
    spawnZ: spawn.z,
    spawnHeading: spawn.heading,
    course,
  });

  const stats = computeKartStats('speedster', 'slick');
  const initialHeading = kart.heading;
  let steps = accumulatedSteps;

  for (let i = 0; i < 10; i++) {
    const res = stepKartPhysics(
      kart,
      steps,
      { ...IDLE_INPUT, forward: true, left: true },
      course,
      3,
      i * 50,
      0.05,
      true
    );
    steps = res.accumulatedSteps;
  }

  assert.ok(kart.speed > 5, 'Kart gains forward speed');
  assert.ok(kart.heading > initialHeading, 'Steering left increases heading in right-handed Three.js XZ');

  kart.starTimer = 5;
  kart.boostTimer = 5;
  for (let i = 0; i < 80; i++) {
    const res = stepKartPhysics(
      kart,
      steps,
      { ...IDLE_INPUT, forward: true },
      course,
      3,
      500 + i * 50,
      0.05,
      true
    );
    steps = res.accumulatedSteps;
    assert.ok(kart.speed <= ABSOLUTE_MAX_SPEED + 0.001);
  }

  kart.starTimer = 0;
  kart.boostTimer = 0;
  for (let i = 0; i < 60; i++) {
    const res = stepKartPhysics(
      kart,
      steps,
      { ...IDLE_INPUT, forward: true },
      course,
      3,
      5000 + i * 50,
      0.05,
      true
    );
    steps = res.accumulatedSteps;
  }
  assert.ok(kart.speed <= stats.maxSpeed + 0.25);
});

test('pre-gap jump ramp launches kart automatically over pit and triggers post-landing boost', () => {
  for (const id of ['outer', 'senshu_oval', 'ultra_grand'] as const) {
    const course = COURSES[id];
    const gap = course.gaps[0];
    const ramp = course.ramps.find((r) => r.id === `${gap.id}_ramp`)!;
    const fx = Math.sin(ramp.rotY);
    const fz = Math.cos(ramp.rotY);

    const { kart, accumulatedSteps } = createInitialKartState({
      id: `ramp_test_${id}`,
      name: 'RampTester',
      color: '#EF4444',
      chassisId: 'standard',
      tireId: 'normal',
      isCpu: false,
      isLocal: true,
      spawnX: ramp.x - fx * 3.5,
      spawnZ: ramp.z - fz * 3.5,
      spawnHeading: ramp.rotY,
      course,
    });
    kart.speed = 26;

    let steps = accumulatedSteps;
    let jumped = false;
    let landedBoost = false;
    let fell = false;

    for (let i = 0; i < 65; i++) {
      const res = stepKartPhysics(
        kart,
        steps,
        { ...IDLE_INPUT, forward: true },
        course,
        3,
        i * 30,
        0.03,
        true
      );
      steps = res.accumulatedSteps;
      if (res.events.jumped) jumped = true;
      if (res.events.fellInPit) fell = true;
      if (res.events.rampLandBoost) {
        landedBoost = true;
        break;
      }
    }

    assert.equal(jumped, true, `${id} pre-gap ramp launches kart automatically`);
    assert.equal(fell, false, `${id} fast kart clears pit cleanly via pre-gap ramp`);
    assert.equal(landedBoost, true, `${id} triggers post-landing acceleration boost`);
    assert.ok(kart.boostTimer > 0.7, `${id} retains boost right upon landing`);
  }
});

test('kart entering gap slowly without clearing triggers pit rescue safely', () => {
  const course = COURSES.outer;
  const gap = course.gaps[0];
  const gx = Math.sin(gap.rotY);
  const gz = Math.cos(gap.rotY);

  const { kart, accumulatedSteps } = createInitialKartState({
    id: 'p_gap',
    name: 'GapTester',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: gap.x - gx * 1.5,
    spawnZ: gap.z - gz * 1.5,
    spawnHeading: gap.rotY,
    course,
  });
  kart.speed = 4;
  let steps = accumulatedSteps;
  let sawFallRescue = false;

  for (let i = 0; i < 25; i++) {
    const res = stepKartPhysics(
      kart,
      steps,
      { ...IDLE_INPUT },
      course,
      3,
      i * 40,
      0.04,
      true
    );
    steps = res.accumulatedSteps;
    if (res.events.fellInPit) {
      sawFallRescue = true;
      break;
    }
  }

  assert.equal(sawFallRescue, true, 'Slow kart dropping into pit triggers pit rescue');
  assert.ok(kart.y > 0, 'Rescued kart spawns back above road safely');
});

test('slipstream drafting behind a rival charges up and triggers speed boost burst', () => {
  const course = COURSES.outer;
  const s0 = course.samples[10];
  const heading = Math.atan2(s0.tx, s0.tz);
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);

  const leader = createInitialKartState({
    id: 'leader',
    name: 'Leader',
    color: '#2563EB',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: s0.x + fx * 12,
    spawnZ: s0.z + fz * 12,
    spawnHeading: heading,
    course,
  }).kart;
  leader.speed = 28;

  const follower = createInitialKartState({
    id: 'follower',
    name: 'Follower',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: s0.x,
    spawnZ: s0.z,
    spawnHeading: heading,
    course,
  }).kart;
  follower.speed = 28;

  let triggered = false;
  const dt = 0.1;
  const ticks = Math.ceil((SLIPSTREAM_CHARGE_SECONDS + 0.3) / dt);
  for (let i = 0; i < ticks; i++) {
    const bursts = stepSlipstream([leader, follower], dt, true);
    if (bursts.includes('follower')) {
      triggered = true;
      break;
    }
  }

  assert.equal(triggered, true, 'Following behind a rival triggers slipstream boost');
  assert.ok(follower.boostTimer > 1.0, 'Slipstream sets boostTimer');
  assert.ok(follower.speed > 36, 'Slipstream bursts kart speed above base maxSpeed');
});

test('using items produces expected effects for all 7 items', () => {
  const course = COURSES.outer;
  const spawn = getStartingGridSlot(course, 0);
  const { kart: player } = createInitialKartState({
    id: 'p1',
    name: 'P1',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: spawn.x,
    spawnZ: spawn.z,
    spawnHeading: spawn.heading,
    course,
  });

  player.heldItem = 'mushroom';
  assert.equal(useKartItem(player, false, 'm1').used, 'mushroom');
  assert.ok(player.boostTimer > 1.0);

  player.heldItem = 'nerikeshi';
  const nerRes = useKartItem(player, true, 'n1');
  assert.equal(nerRes.used, 'nerikeshi');
  assert.equal(nerRes.spawnedHazard?.type, 'nerikeshi');

  player.heldItem = 'pencil';
  const penRes = useKartItem(player, false, 'pen1');
  assert.equal(penRes.used, 'pencil');
  assert.equal(penRes.spawnedHazard?.type, 'pencil');
  assert.equal(penRes.spawnedHazard?.settled, true);

  player.heldItem = 'eraser';
  const eraRes = useKartItem(player, false, 'e1');
  assert.equal(eraRes.used, 'eraser');
  assert.equal(eraRes.spawnedProjectile?.type, 'eraser');

  player.heldItem = 'ruler';
  const rulRes = useKartItem(player, false, 'r1');
  assert.equal(rulRes.used, 'ruler');
  assert.equal(rulRes.spawnedProjectile?.type, 'ruler');
  assert.equal(rulRes.spawnedProjectile?.bouncesLeft, 2);

  player.heldItem = 'chalk_shield';
  assert.equal(useKartItem(player, false, 'cs1').used, 'chalk_shield');
  assert.ok(player.shieldTimer >= 6.5);

  player.heldItem = 'golden_compass';
  assert.equal(useKartItem(player, false, 'gc1').used, 'golden_compass');
  assert.ok(player.starTimer >= 4.5);
});

test('chalk_shield blocks hits and golden_compass spins out rivals on contact', () => {
  const course = COURSES.outer;
  const spawn = getStartingGridSlot(course, 1);
  const { kart: defender } = createInitialKartState({
    id: 'defender',
    name: 'Defender',
    color: '#2563EB',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: spawn.x,
    spawnZ: spawn.z,
    spawnHeading: spawn.heading,
    course,
  });
  defender.speed = 25;
  defender.shieldTimer = 5.0;

  const hazards: HazardEntity[] = [
    {
      id: 'h_neri',
      type: 'nerikeshi',
      ownerId: 'attacker',
      x: defender.x,
      y: 0,
      z: defender.z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotationY: 0,
      settled: true,
      ttl: 10,
    },
  ];
  const projectiles: ProjectileEntity[] = [];
  const itemBoxes: ItemBoxState[] = [];

  const resShield = stepHazardsAndProjectiles({
    hazards,
    projectiles,
    itemBoxes,
    karts: [defender],
    course,
    itemsEnabled: true,
    dt: 0.016,
  });
  assert.equal(resShield.hitKartIds[0]?.effect, 'shield_break');
  assert.equal(defender.shieldTimer, 0);
  assert.equal(defender.slowTimer, 0);

  defender.invulnTimer = 0;
  projectiles.push({
    id: 'p_era',
    type: 'eraser',
    ownerId: 'attacker',
    x: defender.x,
    y: 0.55,
    z: defender.z,
    vx: 0,
    vz: 0,
    rotationY: 0,
    bouncesLeft: 1,
    ttl: 3,
  });
  const resSpin = stepHazardsAndProjectiles({
    hazards,
    projectiles,
    itemBoxes,
    karts: [defender],
    course,
    itemsEnabled: true,
    dt: 0.016,
  });
  assert.equal(resSpin.hitKartIds[0]?.effect, 'spin');
  assert.ok(defender.spinTimer > 1.0);

  defender.invulnTimer = 0;
  defender.spinTimer = 0;
  const starKart = { ...defender, id: 'star_kart', starTimer: 4.0, invulnTimer: 0 };
  resolveKartToKartCollisions([starKart, defender]);
  assert.ok(defender.spinTimer > 1.0);
});

test('computeRankings and computeCpuInput keep equal speed across CPU difficulties', () => {
  const course = COURSES.outer;
  const s0 = course.samples[0];
  const k1 = createInitialKartState({
    id: '1',
    name: 'A',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: s0.x,
    spawnZ: s0.z,
    spawnHeading: Math.atan2(s0.tx, s0.tz),
    course,
  }).kart;
  const k2 = { ...k1, id: '2', name: 'B', trackProgress: 1.5 };
  const k3 = { ...k1, id: '3', name: 'C', finished: true, finishTimeMs: 42000, trackProgress: 3.1 };
  const k4 = { ...k1, id: '4', name: 'D', finished: true, finishTimeMs: 39000, trackProgress: 3.0 };

  k1.trackProgress = 0.8;
  computeRankings([k1, k2, k3, k4]);
  assert.equal(k4.rank, 1);
  assert.equal(k3.rank, 2);
  assert.equal(k2.rank, 3);
  assert.equal(k1.rank, 4);

  k1.speed = 29;
  assert.equal(computeCpuInput(k1, course, 'easy', [k1], 0).input.forward, true);
  assert.equal(computeCpuInput(k1, course, 'hard', [k1], 0).input.forward, true);

  k1.heading += 0.62;
  k1.speed = 26;
  assert.equal(computeCpuInput(k1, course, 'easy', [k1], 0).input.backward, true);
  assert.equal(computeCpuInput(k1, course, 'hard', [k1], 0).input.forward, true);

  k1.heading = Math.atan2(s0.tx, s0.tz);
  const directive: CpuAiDirective = {
    id: '1',
    speedScale: 1.0,
    lookAheadSteps: 7,
    laneBias: 4.5,
    itemAggression: 0.95,
    gapJumpConfidence: 0.99,
    tacticLabel: 'イン攻め',
  };
  const dPos = computeCpuInput(k1, course, 'hard', [k1], 0, directive);
  const dNeg = computeCpuInput(k1, course, 'hard', [k1], 0, { ...directive, laneBias: -4.5 });
  assert.ok((dPos.input.left && dNeg.input.right) || (dPos.input.right && dNeg.input.left));
});

test('steerSensitivity scales player turning rate and cpuBaselineStats enforces exact speed parity', () => {
  const course = COURSES.outer;
  const s0 = course.samples[10];
  const heading0 = Math.atan2(s0.tx, s0.tz);

  const lowSens = createInitialKartState({
    id: 'low',
    name: 'Low',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: s0.x,
    spawnZ: s0.z,
    spawnHeading: heading0,
    course,
  });
  const highSens = createInitialKartState({
    id: 'high',
    name: 'High',
    color: '#2563EB',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: s0.x,
    spawnZ: s0.z,
    spawnHeading: heading0,
    course,
  });
  lowSens.kart.speed = 24;
  highSens.kart.speed = 24;

  for (let i = 0; i < 6; i++) {
    stepKartPhysics(
      lowSens.kart,
      lowSens.accumulatedSteps,
      { ...IDLE_INPUT, forward: true, left: true },
      course,
      3,
      i * 30,
      0.03,
      true,
      { steerSensitivity: 0.65 }
    );
    stepKartPhysics(
      highSens.kart,
      highSens.accumulatedSteps,
      { ...IDLE_INPUT, forward: true, left: true },
      course,
      3,
      i * 30,
      0.03,
      true,
      { steerSensitivity: 1.55 }
    );
  }
  assert.ok(
    highSens.kart.heading - heading0 > (lowSens.kart.heading - heading0) * 1.8,
    'Higher steerSensitivity yields sharper turning angle'
  );

  // CPU wearing fast Senshu wing + slick parts must still cap to player baseline speed
  const baseline = computeKartStats('standard', 'normal');
  const cpuFastParts = createInitialKartState({
    id: 'cpu_fast',
    name: 'FastCPU',
    color: '#10B981',
    chassisId: 'matsudo_wing',
    tireId: 'track_slick',
    isCpu: true,
    isLocal: false,
    spawnX: s0.x,
    spawnZ: s0.z,
    spawnHeading: heading0,
    course,
  });

  let cpuSteps = cpuFastParts.accumulatedSteps;
  for (let i = 0; i < 120; i++) {
    const res = stepKartPhysics(
      cpuFastParts.kart,
      cpuSteps,
      { ...IDLE_INPUT, forward: true },
      course,
      3,
      i * 50,
      0.05,
      true,
      {
        cpuBaselineStats: {
          maxSpeed: baseline.maxSpeed,
          accel: baseline.accel,
          offroadGrip: baseline.offroadGrip,
        },
      }
    );
    cpuSteps = res.accumulatedSteps;
  }

  assert.ok(
    cpuFastParts.kart.speed <= baseline.maxSpeed + 0.05,
    `CPU speed (${cpuFastParts.kart.speed.toFixed(2)}) must never exceed player baseline (${baseline.maxSpeed})`
  );

  // Slipstream must not charge while already boosting
  cpuFastParts.kart.boostTimer = 1.0;
  cpuFastParts.kart.slipstreamCharge = 0.5;
  stepSlipstream([lowSens.kart, cpuFastParts.kart], 0.5, true, {
    maxSpeed: baseline.maxSpeed,
    accel: baseline.accel,
    offroadGrip: baseline.offroadGrip,
  });
  assert.ok(cpuFastParts.kart.slipstreamCharge < 0.5, 'Slipstream should not chain-charge during active boost');
});

test('CPU detects upcoming track obstacles and placed hazards and steers cleanly around them', () => {
  const course = COURSES.senshu_oval;
  const obs = course.obstacles[0];
  const obsInfo = getNearestTrackInfo(course, obs.x, obs.z);
  const n = course.samples.length;
  const aheadSample = course.samples[(obsInfo.idx - 10 + n) % n];
  const obsLat =
    (obs.x - obsInfo.sample.x) * obsInfo.sample.nx + (obs.z - obsInfo.sample.z) * obsInfo.sample.nz;

  // Spawn CPU aligned directly toward the obstacle's lateral lane
  const cpuObs = createInitialKartState({
    id: 'cpu_obs',
    name: 'ObstacleAvoider',
    color: '#F59E0B',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: aheadSample.x + aheadSample.nx * obsLat,
    spawnZ: aheadSample.z + aheadSample.nz * obsLat,
    spawnHeading: Math.atan2(aheadSample.tx, aheadSample.tz),
    course,
  }).kart;
  cpuObs.speed = 25;

  const obsDecision = computeCpuInput(
    cpuObs,
    course,
    'normal',
    [cpuObs],
    1,
    {
      id: 'cpu_obs',
      speedScale: 1,
      lookAheadSteps: 9,
      laneBias: obsLat,
      itemAggression: 0.7,
      gapJumpConfidence: 0.8,
      tacticLabel: '標準',
    },
    []
  );
  assert.ok(
    obsDecision.input.left || obsDecision.input.right,
    'CPU must actively steer left or right to dodge an obstacle directly ahead'
  );

  // Also test placed nerikeshi hazard directly 10m ahead on a clear straight
  const clearSample = course.samples[15];
  const fx = Math.sin(Math.atan2(clearSample.tx, clearSample.tz));
  const fz = Math.cos(Math.atan2(clearSample.tx, clearSample.tz));
  const cpuHaz = createInitialKartState({
    id: 'cpu_haz',
    name: 'HazardAvoider',
    color: '#8B5CF6',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: clearSample.x,
    spawnZ: clearSample.z,
    spawnHeading: Math.atan2(clearSample.tx, clearSample.tz),
    course,
  }).kart;
  cpuHaz.speed = 25;

  const hazard: HazardEntity = {
    id: 'haz_ahead',
    type: 'nerikeshi',
    ownerId: 'p1',
    x: clearSample.x + fx * 10,
    y: 0,
    z: clearSample.z + fz * 10,
    vx: 0,
    vy: 0,
    vz: 0,
    rotationY: 0,
    settled: true,
    ttl: 20,
  };

  const hazDecision = computeCpuInput(cpuHaz, course, 'hard', [cpuHaz], 1, undefined, [hazard]);
  assert.ok(
    hazDecision.input.left || hazDecision.input.right,
    'CPU must steer away from a placed nerikeshi hazard directly ahead'
  );
});

test('CPU hitting a frontal building wall or obstacle reverses while turning, then drives forward to escape', () => {
  const course = COURSES.outer;
  // Spawn CPU nose-first facing north directly into central building 'chuo' south wall (z = 25)
  const { kart: cpu, accumulatedSteps } = createInitialKartState({
    id: 'cpu_wall_test',
    name: 'WallRecoverCPU',
    color: '#2563EB',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: -44,
    spawnZ: 27.5,
    spawnHeading: Math.PI, // facing -Z toward chuo south face
    course,
  });
  cpu.speed = 24;
  const headingBeforeImpact = cpu.heading;

  let steps = accumulatedSteps;
  let armedReverse = false;
  let sawBackwardInput = false;
  let achievedReverseSpeed = false;
  let resumedForwardTurn = false;
  let minZReached = cpu.z;
  let maxZAfterImpact = cpu.z;

  for (let i = 0; i < 45; i++) {
    const decision = computeCpuInput(cpu, course, 'normal', [cpu], 0);
    if (cpu.wallReverseTimer > 0.35 && decision.input.backward && !decision.input.forward) {
      sawBackwardInput = true;
    }
    if (
      cpu.wallReverseTimer > 0 &&
      cpu.wallReverseTimer <= 0.35 &&
      decision.input.forward &&
      !decision.input.backward &&
      (decision.input.left || decision.input.right)
    ) {
      resumedForwardTurn = true;
    }

    const res = stepKartPhysics(
      cpu,
      steps,
      decision.input,
      course,
      3,
      i * 33,
      0.033,
      true
    );
    steps = res.accumulatedSteps;

    if (cpu.wallReverseTimer > 0.5) armedReverse = true;
    if (cpu.speed < -1.0) achievedReverseSpeed = true;
    minZReached = Math.min(minZReached, cpu.z);
    if (armedReverse) {
      maxZAfterImpact = Math.max(maxZAfterImpact, cpu.z);
    }
  }

  let headingDelta = cpu.heading - headingBeforeImpact;
  while (headingDelta > Math.PI) headingDelta -= Math.PI * 2;
  while (headingDelta < -Math.PI) headingDelta += Math.PI * 2;

  assert.equal(armedReverse, true, 'Frontal building collision must arm wallReverseTimer');
  assert.equal(sawBackwardInput, true, 'CPU must output backward=true during Phase 1 recovery');
  assert.equal(achievedReverseSpeed, true, 'CPU kart must actually gain negative reverse speed');
  assert.ok(maxZAfterImpact > minZReached + 0.5, 'CPU must physically back away from the wall');
  assert.ok(Math.abs(headingDelta) > 0.25, 'CPU must rotate heading while reversing/escaping');
  assert.equal(resumedForwardTurn, true, 'CPU must transition to forward+turn in Phase 2 to clear wall');
});

test('results remain gated until every kart finishes and finished auto-drive karts cruise cleanly', () => {
  const course = COURSES.outer;
  const slot0 = getStartingGridSlot(course, 0);
  const slot1 = getStartingGridSlot(course, 1);

  const localKart = createInitialKartState({
    id: 'local_p1',
    name: 'Player',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: slot0.x,
    spawnZ: slot0.z,
    spawnHeading: slot0.heading,
    course,
  }).kart;

  const cpuKart = createInitialKartState({
    id: 'cpu_0',
    name: 'CPU',
    color: '#2563EB',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: slot1.x,
    spawnZ: slot1.z,
    spawnHeading: slot1.heading,
    course,
  }).kart;

  // Player finishes first while CPU is still racing
  localKart.finished = true;
  localKart.finishTimeMs = 41230;
  localKart.heldItem = 'mushroom';
  assert.equal(areAllKartsFinished([localKart, cpuKart]), false, 'Must wait until CPU finishes too');

  // Auto-driving finished kart drives forward smoothly without firing items
  const autoDrive = computeCpuInput(localKart, course, 'normal', [localKart, cpuKart], 0);
  assert.equal(autoDrive.input.forward, true);
  assert.equal(autoDrive.input.itemJustPressed, false, 'Finished auto-driving kart must not use items');

  // Finished kart is untouched by placed hazards while cruising
  const hazard: HazardEntity = {
    id: 'h_post_goal',
    type: 'pencil',
    ownerId: 'cpu_0',
    x: localKart.x,
    y: 0,
    z: localKart.z,
    vx: 0,
    vy: 0,
    vz: 0,
    rotationY: 0,
    settled: true,
    ttl: 15,
  };
  const hazRes = stepHazardsAndProjectiles({
    hazards: [hazard],
    projectiles: [],
    itemBoxes: [],
    karts: [localKart, cpuKart],
    course,
    itemsEnabled: true,
    dt: 0.016,
  });
  assert.equal(hazRes.hitKartIds.length, 0, 'Finished auto-drive kart must ignore hazards');
  assert.equal(localKart.spinTimer, 0);

  // CPU finishes afterward -> now everyone is finished and final rankings reflect exact times
  cpuKart.finished = true;
  cpuKart.finishTimeMs = 45890;
  assert.equal(areAllKartsFinished([localKart, cpuKart]), true);

  const results = buildFinalRaceResults([cpuKart, localKart]);
  assert.equal(results.length, 2);
  assert.equal(results[0].id, 'local_p1');
  assert.equal(results[0].rank, 1);
  assert.equal(results[0].finishTimeMs, 41230);
  assert.equal(results[1].id, 'cpu_0');
  assert.equal(results[1].rank, 2);
  assert.equal(results[1].finishTimeMs, 45890);
});

test('angled wall and guardrail contact slides smoothly forward without reversing or stalling', () => {
  const course = COURSES.outer;
  const s0 = course.samples[12];
  const trackHeading = Math.atan2(s0.tx, s0.tz);

  // Place player kart near right guardrail angled ~22 deg into the barrier
  const startLat = course.roadHalfWidth + 0.4;
  const { kart: scraper, accumulatedSteps } = createInitialKartState({
    id: 'wall_scraper',
    name: 'Scraper',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: s0.x + s0.nx * startLat,
    spawnZ: s0.z + s0.nz * startLat,
    spawnHeading: trackHeading + 0.35,
    course,
  });
  scraper.speed = 26;

  let steps = accumulatedSteps;
  for (let i = 0; i < 20; i++) {
    const res = stepKartPhysics(
      scraper,
      steps,
      { ...IDLE_INPUT, forward: true },
      course,
      3,
      i * 33,
      0.033,
      true
    );
    steps = res.accumulatedSteps;
  }

  assert.equal(scraper.wallReverseTimer, 0, 'Angled wall scrape must not arm reverse timer');
  assert.ok(scraper.speed > 20, `Angled wall scrape must retain forward glide speed (got ${scraper.speed.toFixed(1)})`);
});

test('CPUs on curved pre-pit ramps never get stuck repeating pit falls across courses and difficulties', () => {
  for (const cid of ['senshu_campus', 'senshu_oval', 'outer', 'ultra_grand'] as const) {
    const course = COURSES[cid];
    const gap = course.gaps[0];
    const n = course.samples.length;
    const spawnIdx = (gap.startIdx - 14 + n) % n;
    const s = course.samples[spawnIdx];

    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const { kart, accumulatedSteps } = createInitialKartState({
        id: `cpu_ramp_${cid}_${diff}`,
        name: 'RampCPU',
        color: '#2563EB',
        chassisId: 'standard',
        tireId: 'normal',
        isCpu: true,
        isLocal: false,
        spawnX: s.x,
        spawnZ: s.z,
        spawnHeading: Math.atan2(s.tx, s.tz),
        course,
      });
      kart.speed = 14;
      kart.pitRespawnTimer = 1.25;

      const extremeDir: CpuAiDirective = {
        id: kart.id,
        speedScale: 1,
        lookAheadSteps: diff === 'easy' ? 13 : 9,
        laneBias: -5.5,
        itemAggression: 0.5,
        gapJumpConfidence: 0.5,
        tacticLabel: 'イン攻め',
      };

      let steps = accumulatedSteps;
      let pitFalls = 0;
      let cleared = false;
      for (let i = 0; i < 140; i++) {
        const { input } = computeCpuInput(kart, course, diff, [kart], 0, extremeDir);
        const res = stepKartPhysics(kart, steps, input, course, 3, i * 40, 0.04, true);
        steps = res.accumulatedSteps;
        if (res.events.fellInPit) pitFalls++;
        if (((kart.waypointIdx - gap.endIdx + n) % n) >= 3 && ((kart.waypointIdx - gap.endIdx + n) % n) < 30) {
          cleared = true;
          break;
        }
      }

      assert.equal(pitFalls, 0, `${cid} (${diff}) CPU must clear gap without falling after rescue`);
      assert.equal(cleared, true, `${cid} (${diff}) CPU must advance cleanly past gap exit`);
    }
  }

  // Steep solid-ground landing from an extra ramp at max dt=0.05 must never false-trigger fellInPit
  const outer = COURSES.outer;
  const er = outer.ramps.find((r) => r.id === 'outer_er1')!;
  const fx = Math.sin(er.rotY);
  const fz = Math.cos(er.rotY);
  const { kart: lander, accumulatedSteps } = createInitialKartState({
    id: 'er_lander',
    name: 'Lander',
    color: '#10B981',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: true,
    isLocal: false,
    spawnX: er.x - fx * 3,
    spawnZ: er.z - fz * 3,
    spawnHeading: er.rotY,
    course: outer,
  });
  lander.speed = 31;
  let steps = accumulatedSteps;
  let sawPit = false;
  let sawBoost = false;
  for (let i = 0; i < 45; i++) {
    const res = stepKartPhysics(
      lander,
      steps,
      { ...IDLE_INPUT, forward: true },
      outer,
      3,
      i * 50,
      0.05,
      true
    );
    steps = res.accumulatedSteps;
    if (res.events.fellInPit) sawPit = true;
    if (res.events.rampLandBoost) sawBoost = true;
  }
  assert.equal(sawPit, false, 'Solid-ground landing from extraRamp must never trigger fellInPit');
  assert.equal(sawBoost, true, 'Extra ramp landing must still trigger rampLandBoost');
});



