import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COURSES,
  getNearestTrackInfo,
  getStartingGridSlot,
  isPropClearOfTrack,
  isSampleInGap,
  resolveBuildingCollision,
} from './tracks';
import type { CourseId } from './types';

const ALL_COURSES: CourseId[] = [
  'outer',
  'inner',
  'cross',
  'senshu_oval',
  'senshu_campus',
  'senshu_cross',
  'ultra_grand',
];

test('all 7 courses form closed loops with pre-gap jump ramps and wide roads', () => {
  for (const id of ALL_COURSES) {
    const course = COURSES[id];
    assert.ok(course.samples.length >= 200, `${id} should have dense spline samples`);
    assert.ok(course.totalLength > 750, `${id} should be a full campus circuit`);
    assert.ok(course.roadHalfWidth >= 8, `${id} road should fit multiple karts side-by-side`);
    assert.ok(course.gaps.length >= 2, `${id} should have jump-over gaps`);
    assert.ok(
      course.ramps.length >= course.gaps.length,
      `${id} should place a jump ramp before every gap`
    );
    assert.ok(course.obstacles.length >= 3, `${id} should have obstacles`);
    assert.ok(course.itemBoxCoords.length >= 12, `${id} should have item boxes`);

    // Every gap must have its pre-pit ramp placed directly before it!
    for (const gap of course.gaps) {
      const ramp = course.ramps.find((r) => r.id === `${gap.id}_ramp`);
      assert.ok(ramp, `${id} gap ${gap.id} must have pre-gap ramp ${gap.id}_ramp`);
      const dist = Math.hypot(gap.x - ramp!.x, gap.z - ramp!.z);
      assert.ok(
        dist >= 7 && dist <= 13,
        `${id} pre-gap ramp distance (${dist.toFixed(1)}m) should sit directly ahead of gap ${gap.id}`
      );
    }
  }
});

test('all 7 course splines maintain building clearance along the center racing line', () => {
  for (const id of ALL_COURSES) {
    const course = COURSES[id];
    for (let i = 0; i < course.samples.length; i++) {
      const s = course.samples[i];
      const col = resolveBuildingCollision(id, s.x, s.z, 2.8);
      assert.equal(
        col.hit,
        false,
        `Course ${id} sample ${i} (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) collided with a building`
      );
    }
  }
});

test('Shibaura Course 2 passes through 大体育館 & Senshu Course 2 passes through 9号館総合体育館', () => {
  assert.equal(resolveBuildingCollision('outer', 74, -124, 1.2).hit, true);
  assert.equal(resolveBuildingCollision('inner', 74, -124, 1.2).hit, false);
  assert.equal(resolveBuildingCollision('senshu_oval', -6, -146, 1.2).hit, true);
  assert.equal(resolveBuildingCollision('senshu_campus', -6, -146, 1.2).hit, false);
});

test('starting grid slots spawn up to 8 racers on road without hitting buildings or gaps', () => {
  for (const id of ALL_COURSES) {
    const course = COURSES[id];
    for (let slot = 0; slot < 8; slot++) {
      const p = getStartingGridSlot(course, slot);
      const col = resolveBuildingCollision(id, p.x, p.z, 1.2);
      assert.equal(col.hit, false, `Start slot ${slot} on ${id} should be clear of buildings`);
      const nearest = getNearestTrackInfo(course, p.x, p.z);
      assert.ok(nearest.dist < course.roadHalfWidth, `Start slot ${slot} on ${id} should be on road`);
      assert.equal(isSampleInGap(course, nearest.idx), null, `Start slot ${slot} should not spawn in a gap`);
    }
  }
});

test('all 7 courses render ribbon edges cleanly without self-intersecting folds or fences inside road', () => {
  for (const id of ALL_COURSES) {
    const course = COURSES[id];
    const n = course.samples.length;
    const hw = course.roadHalfWidth;
    let leftFolds = 0;
    let rightFolds = 0;
    let fenceOnRoad = 0;

    for (let i = 0; i < n; i++) {
      const a = course.samples[i];
      const b = course.samples[(i + 1) % n];

      const lax = a.x + a.nx * hw;
      const laz = a.z + a.nz * hw;
      const lbx = b.x + b.nx * hw;
      const lbz = b.z + b.nz * hw;
      if ((lbx - lax) * a.tx + (lbz - laz) * a.tz <= 0) {
        leftFolds++;
      }

      const rax = a.x - a.nx * hw;
      const raz = a.z - a.nz * hw;
      const rbx = b.x - b.nx * hw;
      const rbz = b.z - b.nz * hw;
      if ((rbx - rax) * a.tx + (rbz - raz) * a.tz <= 0) {
        rightFolds++;
      }

      for (const side of [-1, 1]) {
        const fx = a.x + a.nx * side * (hw + 1.25);
        const fz = a.z + a.nz * side * (hw + 1.25);
        const info = getNearestTrackInfo(course, fx, fz, i);
        if (info.dist < hw - 0.15) {
          fenceOnRoad++;
        }
      }
    }

    assert.equal(leftFolds, 0, `${id} should have zero left ribbon folds`);
    assert.equal(rightFolds, 0, `${id} should have zero right ribbon folds`);
    assert.equal(fenceOnRoad, 0, `${id} should keep all guardrails outside drivable road`);
  }
});

test('isPropClearOfTrack filters out non-colliding tennis nets, soccer goal, and trees overlapping ultra_grand', () => {
  const ultra = COURSES.ultra_grand;
  // White tennis net crossing road right at Shibaura exit must be excluded
  assert.equal(isPropClearOfTrack(ultra, 130, -168, 9.5), false);
  assert.equal(isPropClearOfTrack(ultra, 149, -174, 9.5), false);
  // White soccer goal sitting on road inside Senshu must be excluded
  assert.equal(isPropClearOfTrack(ultra, 448.4, -20.1, 6.5), false);
  assert.equal(isPropClearOfTrack(COURSES.senshu_campus, -61.6, -20.1, 6.5), false);
  // Far tennis net well off the track stays rendered
  assert.equal(isPropClearOfTrack(COURSES.outer, 130, -168, 9.5), true);
});


