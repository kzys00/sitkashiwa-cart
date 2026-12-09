import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKartStats,
  getAvailableChassisIds,
  getAvailableTireIds,
} from './catalog';
import {
  ABSOLUTE_MAX_SPEED,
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
import { COURSES, getStartingGridSlot } from './tracks';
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
