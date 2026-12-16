import { expect, test } from 'vitest';
import { circle, cross, hop } from './paths';

// The strings lane-graph.ts drew before these helpers were shared (issue #87): its marks must not change.
test('hop running right draws what the lane graph drew', () => {
  expect(hop(40, 20, 120, 80, 100, 8)).toBe('M40,20H92Q100,20 100,28V72Q100,80 108,80H120');
  expect(hop(40, 80, 120, 20, 100, 8)).toBe('M40,80H92Q100,80 100,72V28Q100,20 108,20H120');
  expect(hop(40, 20, 120, 26, 100, 8)).toBe('M40,20H97Q100,20 100,23V23Q100,26 103,26H120');
  expect(hop(0, 5, 30, 5, 10, 4)).toBe('M0,5H30');
});

test('hop running down is the same line turned a quarter', () => {
  expect(hop(20, 40, 80, 120, 100, 8, 'down')).toBe('M20,40V92Q20,100 28,100H72Q80,100 80,108V120');
  expect(hop(5, 0, 5, 30, 10, 4, 'down')).toBe('M5,0V30');
});

test('circle and cross draw what the lane graph drew', () => {
  expect(circle(10, 20, 3.75)).toBe('M6.25,20a3.75,3.75 0 1,0 7.5,0a3.75,3.75 0 1,0 -7.5,0z');
  expect(cross(10, 20, 2)).toBe('M8,18L12,22M8,22L12,18');
});
