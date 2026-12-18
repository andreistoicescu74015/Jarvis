import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, buildWeeks, isDate, weekDates, weekOf, weekdayOf } from '../src/kb/calendar.js';

const BREAK = { from: '2026-12-21', to: '2027-01-03' };
const WEEKS = buildWeeks('2026-10-05', 14, [BREAK]);

test('buildWeeks: numbers the weeks and skips the breaks', () => {
  assert.equal(WEEKS.length, 14);
  assert.deepEqual(WEEKS[0], { n: 1, monday: '2026-10-05' });
  assert.deepEqual(WEEKS[9], { n: 10, monday: '2026-12-07' });
  assert.deepEqual(WEEKS[11], { n: 12, monday: '2027-01-04' });
  assert.deepEqual(WEEKS[12], { n: 13, monday: '2027-01-11' });
});

test('buildWeeks: a week is skipped only when all of Monday to Friday is free', () => {
  const second = (breaks) => buildWeeks('2027-03-01', 2, breaks)[1].monday;
  assert.equal(second([]), '2027-03-08');
  assert.equal(second([{ from: '2027-03-08', to: '2027-03-11' }]), '2027-03-08'); // Friday is not free
  assert.equal(second([{ from: '2027-03-08', to: '2027-03-12' }]), '2027-03-15'); // the weekend does not matter
  const split = [{ from: '2027-03-08', to: '2027-03-09' }, { from: '2027-03-10', to: '2027-03-14' }];
  assert.equal(second(split), '2027-03-15'); // two breaks cover the week together
});

test('buildWeeks: refuses a start that is not a Monday', () => {
  // 2026-02-30 does not exist, and JS would roll it forward to a Monday.
  for (const bad of ['2026-10-06', '2026-02-30', 'luni']) assert.throws(() => buildWeeks(bad, 14, []), /not a Monday/);
});

test('weekOf: Monday to Sunday belong to the week; breaks and other days to none', () => {
  assert.equal(weekOf('2026-12-07', WEEKS), 10);
  assert.equal(weekOf('2026-12-13', WEEKS), 10);
  assert.equal(weekOf('2026-12-14', WEEKS), 11);
  assert.equal(weekOf('2027-01-11', WEEKS), 13);
  for (const none of ['2026-12-25', '2026-10-04', '2027-01-25']) assert.equal(weekOf(none, WEEKS), undefined, none);
});

test('weekDates: the dates of a week, or undefined when there is no such week', () => {
  assert.deepEqual(weekDates(13, WEEKS), { from: '2027-01-11', to: '2027-01-17' });
  assert.equal(weekDates(15, WEEKS), undefined);
  assert.equal(weekDates(0, WEEKS), undefined);
});

test('addDays and weekdayOf: one day is one day, also when the clock changes', () => {
  // The spring and autumn changes of Romania, New York and Auckland.
  for (const day of ['2026-03-29', '2026-10-25', '2026-03-08', '2026-11-01', '2026-04-05', '2026-09-27']) {
    assert.equal(weekdayOf(day), 7, day);
    assert.equal(addDays(addDays(day, 1), -1), day);
    assert.equal(weekdayOf(addDays(day, 1)), 1, day);
  }
  assert.equal(addDays('2026-10-24', 2), '2026-10-26');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('isDate: only days that exist, written in full', () => {
  for (const good of ['2026-11-30', '2028-02-29']) assert.equal(isDate(good), true, good);
  for (const bad of ['2026-11-31', '2027-02-29', '2026-13-01', '2026-00-10', '2026-1-1', '']) assert.equal(isDate(bad), false, bad);
});
