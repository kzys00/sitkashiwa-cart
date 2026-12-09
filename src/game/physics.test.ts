import test from 'node:test';
import assert from 'node:assert/strict';
import { computeKartStats } from './catalog';
import {
  ABSOLUTE_MAX_SPEED,
  computeRankings,
  createInitialKartState,
  resolveKartToKartCollisions,
  stepHazardsAndProjectiles,
  stepKartPhysics,
  useKartItem,
} from './physics';
import { COURSES, getStartingGridSlot } from './tracks';
import type { HazardEntity, InputState, ItemBoxState, ProjectileEntity } from './types';

const IDLE_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jumpJustPressed: false,
  itemJustPressed: false,
};

test('computeKartStats combines chassis and tire modifiers accurately', () => {
  const stdNormal = computeKartStats('standard', 'normal');
  const speedSlick = computeKartStats('speedster', 'slick');
  const buggyOffroad = computeKartStats('buggy', 'offroad');

  assert.ok(speedSlick.maxSpeed > stdNormal.maxSpeed, 'Speedster+Slick should have higher maxSpeed');
  assert.ok(buggyOffroad.offroadGrip > speedSlick.offroadGrip, 'Buggy+Offroad should have better offroad grip');
  assert.ok(buggyOffroad.accel > speedSlick.accel, 'Buggy+Offroad should accelerate faster');
});

test('kart accelerates forward, steers left/right, jumps cleanly, and respects top-speed cap', () => {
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

  // Accelerate + steer left for 0.5s with jump on frame 0
  for (let i = 0; i < 10; i++) {
    const res = stepKartPhysics(
      kart,
      steps,
      { ...IDLE_INPUT, forward: true, left: true, jumpJustPressed: i === 0 },
      course,
      3,
      i * 50,
      0.05,
      true
    );
    steps = res.accumulatedSteps;
    if (i === 0) {
      assert.equal(res.events.jumped, true, 'Jump triggers on first frame');
      assert.equal(kart.grounded, false, 'Kart is airborne after jump');
    }
  }

  assert.ok(kart.speed > 5, 'Kart gains forward speed');
  assert.ok(kart.heading > initialHeading, 'Steering left increases heading in right-handed Three.js XZ');

  // Keep accelerating straight for 4s and verify speed stays strictly capped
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
    assert.ok(kart.speed <= ABSOLUTE_MAX_SPEED + 0.001, `Speed ${kart.speed} never exceeds ABSOLUTE_MAX_SPEED`);
  }

  // After boosts expire, speed returns cleanly to stats.maxSpeed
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
  assert.ok(kart.speed <= stats.maxSpeed + 0.25, `Normal speed ${kart.speed} settles at or below maxSpeed ${stats.maxSpeed}`);
});

test('kart falls into gap pit when unjumped and gets rescued before pit', () => {
  const course = COURSES.outer;
  const gap = course.gaps[0];
  const n = course.samples.length;
  const preGap = course.samples[(gap.startIdx - 2 + n) % n];

  const { kart, accumulatedSteps } = createInitialKartState({
    id: 'p_gap',
    name: 'GapTester',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: preGap.x,
    spawnZ: preGap.z,
    spawnHeading: Math.atan2(preGap.tx, preGap.tz),
    course,
  });
  kart.speed = 24;
  let steps = accumulatedSteps;
  let sawFallRescue = false;

  for (let i = 0; i < 20; i++) {
    const res = stepKartPhysics(
      kart,
      steps,
      { ...IDLE_INPUT, forward: true },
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

  assert.equal(sawFallRescue, true, 'Driving into pit triggers pit rescue');
  assert.ok(kart.y > 0, 'Rescued kart spawns back above road safely');
  assert.ok(kart.invulnTimer > 1.0, 'Rescued kart gets brief invulnerability');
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

  // 1. Mushroom
  player.heldItem = 'mushroom';
  assert.equal(useKartItem(player, false, 'm1').used, 'mushroom');
  assert.ok(player.boostTimer > 1.0);

  // 2. Nerikeshi
  player.heldItem = 'nerikeshi';
  const nerRes = useKartItem(player, true, 'n1');
  assert.equal(nerRes.used, 'nerikeshi');
  assert.equal(nerRes.spawnedHazard?.type, 'nerikeshi');

  // 3. Pencil
  player.heldItem = 'pencil';
  const penRes = useKartItem(player, false, 'pen1');
  assert.equal(penRes.used, 'pencil');
  assert.equal(penRes.spawnedHazard?.type, 'pencil');
  assert.equal(penRes.spawnedHazard?.settled, true);

  // 4. Eraser
  player.heldItem = 'eraser';
  const eraRes = useKartItem(player, false, 'e1');
  assert.equal(eraRes.used, 'eraser');
  assert.equal(eraRes.spawnedProjectile?.type, 'eraser');

  // 5. Ruler (三角定規)
  player.heldItem = 'ruler';
  const rulRes = useKartItem(player, false, 'r1');
  assert.equal(rulRes.used, 'ruler');
  assert.equal(rulRes.spawnedProjectile?.type, 'ruler');
  assert.equal(rulRes.spawnedProjectile?.bouncesLeft, 2);

  // 6. Chalk Shield (黒板消しバリア)
  player.heldItem = 'chalk_shield';
  assert.equal(useKartItem(player, false, 'cs1').used, 'chalk_shield');
  assert.ok(player.shieldTimer >= 6.5);

  // 7. Golden Compass (金のコンパス)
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

  // Shield absorbs nerikeshi!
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
  assert.equal(defender.slowTimer, 0, 'Shield blocks slow effect');

  // Now hit with Eraser without shield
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

  // Golden compass star kart spins rival on contact
  defender.invulnTimer = 0;
  defender.spinTimer = 0;
  const starKart = { ...defender, id: 'star_kart', starTimer: 4.0, invulnTimer: 0 };
  resolveKartToKartCollisions([starKart, defender]);
  assert.ok(defender.spinTimer > 1.0, 'Golden compass body-check spins non-star rival');
});

test('computeRankings orders finished karts by time and active karts by progress', () => {
  const course = COURSES.outer;
  const s0 = getStartingGridSlot(course, 0);
  const k1 = createInitialKartState({
    id: '1',
    name: 'A',
    color: '#EF4444',
    chassisId: 'standard',
    tireId: 'normal',
    isCpu: false,
    isLocal: true,
    spawnX: s0.x,
    spawnZ: s0.z,
    spawnHeading: s0.heading,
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
});
