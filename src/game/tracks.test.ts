import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COURSES,
  getNearestTrackInfo,
  getStartingGridSlot,
  isSampleInGap,
  resolveBuildingCollision,
} from './tracks';

test('all 3 courses form closed, non-empty loops with valid road width and gaps', () => {
  for (const id of ['outer', 'inner', 'cross'] as const) {
    const course = COURSES[id];
    assert.ok(course.samples.length >= 200, `${id} should have dense spline samples`);
    assert.ok(course.totalLength > 750, `${id} should be an enlarged campus circuit`);
    assert.ok(course.roadHalfWidth >= 8, `${id} road should fit multiple karts side-by-side`);
    assert.ok(course.ramps.length >= 3, `${id} should have jump ramps`);
    assert.ok(course.gaps.length >= 2, `${id} should have jump-over gaps`);
    assert.ok(course.obstacles.length >= 3, `${id} should have obstacles`);
    assert.ok(course.itemBoxCoords.length >= 12, `${id} should have item boxes`);
  }
});

test('all 3 course splines maintain building clearance along the center racing line', () => {
  for (const id of ['outer', 'inner', 'cross'] as const) {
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

test('Course 2 passes through 大体育館 interior while Course 1 & 3 stay outside', () => {
  // 大体育館 center is (88, -138)
  const colOuter = resolveBuildingCollision('outer', 88, -138, 1.2);
  const colInner = resolveBuildingCollision('inner', 88, -138, 1.2);
  const colCross = resolveBuildingCollision('cross', 88, -138, 1.2);
  assert.equal(colOuter.hit, true, 'Course 1 treats 大体育館 as solid');
  assert.equal(colInner.hit, false, 'Course 2 opens central pass-through inside 大体育館');
  assert.equal(colCross.hit, true, 'Course 3 treats 大体育館 as solid');
});

test('starting grid slots spawn up to 8 racers on road without hitting buildings or gaps', () => {
  for (const id of ['outer', 'inner', 'cross'] as const) {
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
