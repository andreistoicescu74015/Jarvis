import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSlot, likelySlot, parseDate, parseGroups, parseSlot, severalDays } from '../src/kb/when.js';

const TODAY = '2026-11-10';
const slot = (text, today = TODAY) => {
  const read = parseSlot(text, { today });
  assert.equal(read.ok, true, `${text}: ${JSON.stringify(read)}`);
  return read.slot;
};
const error = (text, today = TODAY) => {
  const { ok, ...rest } = parseSlot(text, { today });
  assert.equal(ok, false, text);
  return rest;
};
const at = (date, rest) => ({ type: 'at', date, ...rest });

test('parseSlot: a day in each of its forms', () => {
  for (const text of ['19.11', '19.11.2026', '19.11.26', '2026-11-19', 'joi 19.11', 'thu 19.11', 'Thursday 2026-11-19', '19 noiembrie', '19 nov 2026']) {
    assert.deepEqual(slot(text), at('2026-11-19'), text);
  }
  for (const text of ['vin 13.11', 'vineri 13 noiembrie', 'fri 13.11', 'VINERI, 13 Noiembrie', 'vin. 13 nov.']) {
    assert.deepEqual(slot(text), at('2026-11-13'), text);
  }
});

test('parseSlot: weekday names with and without diacritics; "mar" is Tuesday before a date, March after a day', () => {
  for (const text of ['sambata 14.11', 's\u00e2mb\u0103t\u0103 14.11', 's\u00e2m 14.11', 'Saturday 14.11']) {
    assert.deepEqual(slot(text), at('2026-11-14'), text);
  }
  for (const text of ['mar 17.11', 'mar\u021bi 17.11', 'mar\u0163i 17.11', 'tue 17.11', 'tues 17.11']) {
    assert.deepEqual(slot(text), at('2026-11-17'), text);
  }
  assert.deepEqual(slot('mar 2 mar 2027'), at('2027-03-02'));
  assert.deepEqual(slot('duminic\u0103 7 martie 2027'), at('2027-03-07'));
});

test('parseSlot: the hours after a day', () => {
  assert.deepEqual(slot('19.11 14:00'), at('2026-11-19', { start: '14:00' }));
  assert.deepEqual(slot('19.11 9:30'), at('2026-11-19', { start: '09:30' }));
  assert.deepEqual(slot('19.11 14.00-16.30'), at('2026-11-19', { start: '14:00', end: '16:30' }));
  for (const text of ['19.11 14:00-16:00', '19.11 14-16', '19.11, 14:00 - 16', '19 noiembrie 14-16']) {
    assert.deepEqual(slot(text), at('2026-11-19', { start: '14:00', end: '16:00' }), text);
  }
  for (const text of ['19.11 14', '19.11 25:00', '19.11 14:60', '19.11 14-24', '19.11 24-25', '19.11 B12']) {
    assert.deepEqual(error(text), { code: 'bad-time' }, text);
  }
  for (const text of ['19.11 16:00-14:00', '19.11 14-14']) assert.deepEqual(error(text), { code: 'reversed-range' }, text);
});

test('parseSlot: several days, with the hours of each', () => {
  for (const text of ['19.11 - 21.11', '19.11-21.11.2026', 'thu 19.11 - sat 21.11', '2026-11-19 - 2026-11-21', '19-21 noiembrie', '19 - 21 nov. 2026', '19 nov - 21 nov', 'joi, 19 noiembrie \u2013 s\u00e2mb\u0103t\u0103, 21 noiembrie']) {
    assert.deepEqual(slot(text), at('2026-11-19', { dateTo: '2026-11-21' }), text);
  }
  assert.deepEqual(slot('19-21 nov 9-17 (101)'), at('2026-11-19', { dateTo: '2026-11-21', start: '09:00', end: '17:00', groups: ['101'] }));
  assert.deepEqual(slot('30 dec - 2 jan'), at('2026-12-30', { dateTo: '2027-01-02' }));
  assert.deepEqual(slot('28.12.2027 - 3 jan'), at('2027-12-28', { dateTo: '2028-01-03' })); // the first one after it
  // The year can stand only at the end, and is that of both days, or of the last one.
  for (const text of ['3-5 feb 2028', '3 feb - 5 feb 2028', '03.02 - 05.02.2028', 'thu 3 feb - 5 feb 2028']) assert.deepEqual(slot(text), at('2028-02-03', { dateTo: '2028-02-05' }), text);
  assert.deepEqual(slot('28 dec - 3 jan 2029'), at('2028-12-28', { dateTo: '2029-01-03' }));
  assert.deepEqual(slot('1 ian - 31 dec 2028'), at('2028-01-01', { dateTo: '2028-12-31' }));
  for (const text of ['21.11 - 19.11', '19.11 - 19.11']) assert.deepEqual(error(text), { code: 'reversed-range' }, text);
  assert.deepEqual(error('30.11 - 31.11'), { code: 'bad-date' });
  assert.equal(error('19.11 - fri 21.11').code, 'weekday-mismatch');
});

test('parseSlot: teaching weeks', () => {
  for (const text of ['week 7', 'saptamana 7', 's\u0103pt\u0103m\u00e2na 7', 'sapt 7', 'Week 7-7']) {
    assert.deepEqual(slot(text), { type: 'week', weekFrom: 7, weekTo: 7 }, text);
  }
  assert.deepEqual(slot('sapt 13-14'), { type: 'week', weekFrom: 13, weekTo: 14 });
  assert.deepEqual(error('week 14-13'), { code: 'reversed-range' });
  assert.deepEqual(error('week 0'), { code: 'bad-week' });
  assert.deepEqual(error('week 0-3'), { code: 'bad-week' });
});

test('parseSlot: every week, and not known yet', () => {
  for (const text of ['every fri 16:00-18:00', 'in fiecare vineri 16-18', '\u00een fiecare vineri 16:00-18:00']) {
    assert.deepEqual(slot(text), { type: 'weekly', weekday: 5, start: '16:00', end: '18:00' }, text);
  }
  assert.deepEqual(slot('in fiecare vineri'), { type: 'weekly', weekday: 5 });
  assert.deepEqual(slot('every mar 8:00'), { type: 'weekly', weekday: 2, start: '08:00' });
  assert.deepEqual(slot('TBD'), { type: 'tbd' });
  assert.deepEqual(error('every day'), { code: 'bad-when' });
  assert.deepEqual(error('every fri 16'), { code: 'bad-time' });
});

test('parseSlot: an audience at the end of any time', () => {
  assert.deepEqual(slot('19.11 14:00 (101, 102/1)'), at('2026-11-19', { start: '14:00', groups: ['101', '102/1'] }));
  assert.deepEqual(slot('week 7(103)'), { type: 'week', weekFrom: 7, weekTo: 7, groups: ['103'] });
  assert.deepEqual(slot('tbd (101)'), { type: 'tbd', groups: ['101'] });
  assert.deepEqual(error('19.11 (101 102)'), { code: 'bad-group', value: '101 102' });
  assert.deepEqual(error('19.11 (101,)'), { code: 'bad-group', value: '' });
  assert.deepEqual(error('19.11 (Seria A)'), { code: 'bad-group', value: 'Seria A' });
});

test('parseSlot: the hours after a word, with which an hour alone is clear', () => {
  for (const text of ['19.11 ora 9:00', '19.11 la 9:00', '19.11 at 9:00', '19.11, ora 9', '19.11 la 9', '19.11 at 9', '19.11 la ora 9', 'joi, 19 noiembrie, de la 9', '19 Nov from 9.00', '19.11 orele 9']) {
    assert.deepEqual(slot(text), at('2026-11-19', { start: '09:00' }), text);
  }
  for (const text of ['19.11 de la 10:00 la 12:00', '19.11 from 10:00 to 12:00', '19.11 10:00 to 12:00', '19.11 10:00 la 12', '19.11 de la 10 la 12', '19.11 from 10 to 12', '19.11 de la 10 p\u00e2n\u0103 la 12', '19.11 ora 10-12', '19.11 de la ora 10 la ora 12', '19.11 la 10:00-12:00', '19.11 from 10-12']) {
    assert.deepEqual(slot(text), at('2026-11-19', { start: '10:00', end: '12:00' }), text);
  }
  assert.deepEqual(slot('\u00een fiecare vineri de la 16 la 18 (101)'), { type: 'weekly', weekday: 5, start: '16:00', end: '18:00', groups: ['101'] });
  assert.deepEqual(slot('19-21 nov from 9 to 17'), at('2026-11-19', { dateTo: '2026-11-21', start: '09:00', end: '17:00' }));
  // "10 to 12" is also ten to twelve, and a word is no hour.
  for (const text of ['19.11 14', '19.11 10 to 12', '19.11 at 10 to 12', '19.11 10 la 12', '19.11 ora', '19.11 la', '19.11 de la 10 la', '19.11 from 10:00 to noon', '19.11 at 25', '19.11 la B12', '19.11 10:00 to 12:00 to 14:00', 'every fri 16', 'every fri at noon']) {
    assert.deepEqual(error(text), { code: 'bad-time' }, text);
  }
  assert.deepEqual(error('19.11 de la 12 la 10'), { code: 'reversed-range' });
  for (const text of ['la 10', 'ora 10:00', 'from 10 to 12']) assert.deepEqual(error(text), { code: 'bad-when' }, text); // no day
});

test('parseGroups: a list the way people write it, and the way answers show it', () => {
  for (const text of ['101, 102/1', '101,102/1', '101 and 102/1', '101 \u0219i 102/1', '101 \u015fi 102/1', '101 s\u0326i 102/1', '101 SI 102/1', 'grupele 101, 102/1', 'Grupele 101 \u0219i 102/1', 'groups 101 and 102/1', 'group 101, group 102/1']) {
    assert.deepEqual(parseGroups(text), { ok: true, groups: ['101', '102/1'] }, text);
    assert.deepEqual(slot(`19.11 14:00 (${text})`), at('2026-11-19', { start: '14:00', groups: ['101', '102/1'] }), text);
  }
  for (const text of ['101, 102 \u0219i 103', '101, 102, and 103']) assert.deepEqual(parseGroups(text).groups, ['101', '102', '103'], text);
  for (const text of ['grupa 101', 'grupe 101', 'group 101', ' 101 ']) assert.deepEqual(parseGroups(text).groups, ['101'], text);
  for (const [text, value] of [['101 102', '101 102'], ['grupele 101 102', '101 102'], ['101, toate', 'toate'], ['grupa', 'grupa'], ['Seria A', 'Seria A'], ['101 and', '101 and'], ['101,', ''], ['101 or 102', '101 or 102'], ['101-103', '101-103'], ['', '']]) {
    assert.deepEqual(parseGroups(text), { ok: false, code: 'bad-group', value }, text);
  }
});

test('likelySlot: what cannot be read is only shown the way it may be meant, and is still refused', () => {
  for (const [text, meant] of [
    ['14:00 20.11', '20.11 14:00'], ['14:00-16:00, vineri 20.11 (101)', 'vineri 20.11 14:00-16:00 (101)'], // the hours before the day
    ['19.11 14', '19.11 14:00'], ['19.11 14 (101)', '19.11 14:00 (101)'], ['every fri 16', 'every fri 16:00'],
    ['20/11 10:00', '20.11 10:00'], ['20/11/2026', '20.11.2026'], ['vineri 20/11, ora 10', 'vineri 20.11, ora 10'], ['vineri 20.11 14', 'vineri 20.11 14:00'],
    ['19.11 14:00 for 101 and 102', '19.11 14:00 (101 and 102)'], ['19.11 14:00 101', '19.11 14:00 (101)'], ['19.11 (101 102)', '19.11 (101, 102)'], ['101: every fri 16:00', 'every fri 16:00 (101)'],
    ['vineri', 'vineri 13.11'], ['vineri 10.00', 'vineri 13.11 10.00'], ['Tuesday 10:00', 'Tuesday 17.11 10:00'], // today is one, so it is the next
    ['m\u00e2ine la 10', '11.11 la 10'], ['today 18:00', '10.11 18:00'],
    ['until 19.11', '19.11'], ['p\u00e2n\u0103 pe 19.11 14:00', '19.11 14:00'], ['on 19 November', '19 November'],
  ]) {
    assert.equal(likelySlot(text, { today: TODAY }), meant, text);
    error(text);
    slot(meant);
  }
  for (const text of ['', 'later', '31.11', 'joi 20.11', '19.11 B12', 'week 0', 'every day', '19.11 16:00-14:00', 'next friday']) assert.equal(likelySlot(text, { today: TODAY }), undefined, text);
  assert.equal(likelySlot('19.11 14:00', { today: TODAY }), '19.11 14:00'); // nothing to correct
});

test('likelySlot: the words of a sentence are read as the form has them', () => {
  for (const [text, want] of Object.entries({
    'lunea 10:00': 'în fiecare luni 10:00', 'joia 14-16': 'în fiecare joi 14-16', 'Mondays 10:00': 'every Monday 10:00',
    '20.11 8am': '20.11 8:00', '20.11 2:30 pm': '20.11 14:30', '20.11 12 am': '20.11 0:00', '20.11 12pm': '20.11 12:00',
    'între 11 și 15 ianuarie': '11-15 ianuarie', 'from 11 to 15 January': '11-15 January',
  })) assert.equal(likelySlot(text, { today: TODAY }), want, text);
});

test('likelySlot: "2-4pm" is two hours of the afternoon, because the am or pm of the end is also that of the start', () => {
  for (const [hours, want] of Object.entries({
    '2-4pm': '14:00-16:00', '2 - 4 PM': '14:00-16:00', '2-4 p.m.': '14:00-16:00', '2:30-4 pm': '14:30-16:00', '2.30-4.15 pm': '14:30-16:15', '2:30-2:45pm': '14:30-14:45', '8-10pm': '20:00-22:00', '9-11am': '09:00-11:00',
    'from 2 to 4 pm': 'from 14:00-16:00', '2 to 4 pm': '14:00-16:00', 'de la 2 la 4 pm': 'de la 14:00-16:00', 'de la 2 până la 4 pm': 'de la 14:00-16:00',
    // The start is in the other half of the day when it would come after the end.
    '10-2pm': '10:00-14:00', '9-5pm': '09:00-17:00', '7-7pm': '07:00-19:00', '11-12pm': '11:00-12:00', '12-1pm': '12:00-13:00', '12-2pm': '12:00-14:00', '12-1am': '00:00-01:00',
    // Both hours say it, or the start has a form in which it needs nothing.
    '2pm-4pm': '14:00-16:00', '10am-2pm': '10:00-14:00', '14-4pm': '14-16:00', '14:00-4pm': '14:00-16:00', '0:30-2am': '0:30-2:00',
  })) {
    assert.equal(likelySlot(`20.11 ${hours}`, { today: TODAY }), `20.11 ${want}`, hours);
    const pad = (hour) => (hour.includes(':') ? hour : `${hour}:00`).padStart(5, '0');
    const [start, end] = want.replace(/^\D+/, '').split('-').map(pad);
    assert.deepEqual(slot(`20.11 ${want}`), at('2026-11-20', { start, end }), hours);
  }
  for (const [text, want] of Object.entries({ 'every fri 2-4pm (101)': 'every fri 14:00-16:00 (101)', '3-5 feb 2-4pm': '3-5 feb 14:00-16:00', '2-4pm 22.01': '22.01 14:00-16:00', 'mon 2-4pm': 'mon 16.11 14:00-16:00' })) assert.equal(likelySlot(text, { today: TODAY }), want, text);
  // From ten in the evening to midnight goes over two days, and one half alone can be a slip.
  for (const hours of ['10-12am', '11-1am', '10pm-12am', '2pm-4', 'between 2 and 4 pm']) assert.equal(likelySlot(`20.11 ${hours}`, { today: TODAY }), undefined, hours);
});

test('likelySlot: the month of a date is no hour of a range, so "20.01 la 2pm" is one hour', () => {
  for (const [text, want] of Object.entries({
    'miercuri la 2pm pentru 101': 'miercuri 11.11 la 14:00 (101)', 'pe 20.01 la 2pm': '20.01 la 14:00', '20.01 la 2pm': '20.01 la 14:00', 'marti la 9am pentru grupa 101': 'marti 17.11 la 9:00 (grupa 101)',
    'joi la 2pm (101 102)': 'joi 12.11 la 14:00 (101, 102)', 'vineri 5.02 la 2pm 101': 'vineri 5.02 la 14:00 (101)', '20.01 to 2pm': undefined,
    // Not from two minutes after midnight, every Friday or on the next one.
    'vinerea 12.02 la 10 am': undefined, 'vineri 12.02-10 am': undefined,
    // Between two hours the same words are a range.
    '20.01 2-4pm': '20.01 14:00-16:00', 'pe 20.01 2:30-4pm': '20.01 14:30-16:00', '20.01 de la 2 la 4pm': '20.01 de la 14:00-16:00', 'miercuri 10-2pm pentru 101': 'miercuri 11.11 10:00-14:00 (101)', 'vineri 5.02 de la 2:30 la 4pm': 'vineri 5.02 de la 14:30-16:00',
  })) {
    assert.equal(likelySlot(text, { today: TODAY }), want, text);
    if (want) slot(want);
  }
});

// "Joi 7 la 2pm" is mostly Thursday the 7th at 2 pm. A suggestion with the hours 7 and 14 would be copied and saved.
test('likelySlot: "la" joins two hours only after "de la"', () => {
  for (const text of ['joi 7 la 2pm', 'vineri 8 la 6pm', 'luni 3 la 2pm', 'joi 4 la 10 am', '20.01 2 la 4pm']) assert.equal(likelySlot(text, { today: TODAY }), undefined, text);
  assert.equal(likelySlot('joi de la 7 la 2pm', { today: TODAY }), 'joi 12.11 de la 07:00-14:00');
});

test('severalDays: more than one day on a line, each as it goes on a line of its own', () => {
  for (const [text, want] of Object.entries({
    '22.01, 25.01 10:00': ['22.01 10:00', '25.01 10:00'],
    '22 and 25 January': ['22 January', '25 January'],
    '12, 14 și 16 ianuarie 10:00-12:00': ['12 ianuarie 10:00-12:00', '14 ianuarie 10:00-12:00', '16 ianuarie 10:00-12:00'],
    'every tue and thu 14:00': ['every tue 14:00', 'every thu 14:00'],
    'marți și joi 14:00': ['în fiecare marți 14:00', 'în fiecare joi 14:00'],
    'every mon, wed (101)': ['every mon (101)', 'every wed (101)'],
  })) assert.deepEqual(severalDays(text, { today: TODAY }), want, text);
  for (const text of ['22.01', '22.01 10:00', 'friday, 22.01', '3-5 feb', 'every tue 14:00', '22.01 Room 2, B12', 'later, maybe', '']) assert.equal(severalDays(text, { today: TODAY }), undefined, text);
});

test('parseSlot: two days on one line are not a day and an hour', () => {
  for (const text of ['12.01, 14.01', '12.01 and 14.01', '12.01 și 14.01', '12.01.2027; 14.01']) assert.deepEqual(parseSlot(text, { today: TODAY }), { ok: false, code: 'bad-time' }, text);
  assert.deepEqual(parseSlot('12.01, 14.30', { today: TODAY }).slot, { type: 'at', date: '2027-01-12', start: '14:30' }); // no such month
  assert.deepEqual(parseSlot('12.01 14:01', { today: TODAY }).slot, { type: 'at', date: '2027-01-12', start: '14:01' });
});

test('parseSlot: a day without a year lands between 90 days back and 275 ahead, over New Year too', () => {
  assert.equal(slot('15.01', '2026-12-18').date, '2027-01-15');
  assert.equal(slot('20.12', '2027-01-10').date, '2026-12-20');
  assert.equal(slot('joi 14 ianuarie', '2026-12-31').date, '2027-01-14');
  // The last days of the window on each side, and the first ones outside it.
  assert.equal(slot('20.09', '2026-12-18').date, '2026-09-20');
  assert.equal(slot('18.09', '2026-12-18').date, '2027-09-18');
  assert.equal(slot('19.09', '2026-12-18').date, '2026-09-19'); // both ends: the past one
  assert.equal(slot('18.09', '2027-12-18').date, '2028-09-18'); // the last day, with a 29 February before it
  // A written year is taken as it is.
  assert.equal(slot('15.01.2026', '2026-12-18').date, '2026-01-15');
});

test('parseSlot: refuses impossible dates and a weekday that does not match', () => {
  for (const text of ['31.11', '31.11.2026', '2026-02-30', '19.13', '0.11', '31 noiembrie 14:00']) {
    assert.deepEqual(error(text), { code: 'bad-date' }, text);
  }
  assert.deepEqual(error('29.02', '2026-12-18'), { code: 'bad-date' });
  assert.equal(slot('29.02', '2027-12-18').date, '2028-02-29');
  assert.deepEqual(error('joi 20.11 14:00'), { code: 'weekday-mismatch', expected: 5, date: '2026-11-20' });
});

test('parseSlot: refuses what is not in the grammar', () => {
  for (const text of ['', undefined, 'maine', 'vineri', 'vineri 14:00', 'xyz 19.11', '19 brumar', '19.11.6', 'week', 'week 100', 'week x', '20.11)']) {
    assert.deepEqual(error(text), { code: 'bad-when' }, String(text));
  }
});

test('parseSlot: long dashes and non-breaking spaces read as the plain ones', () => {
  assert.deepEqual(slot('vin\u00a020.11\u00a014:00\u201316:00'), at('2026-11-20', { start: '14:00', end: '16:00' }));
  assert.deepEqual(slot('20.11 14 \u2014 16'), at('2026-11-20', { start: '14:00', end: '16:00' }));
  assert.deepEqual(slot('week 13\u201314'), { type: 'week', weekFrom: 13, weekTo: 14 });
});

test('parseSlot: the days on which the clock changes are days like the others', () => {
  assert.equal(slot('dum 25.10 03:30').date, '2026-10-25');
  assert.equal(slot('sun 29.03.2026 03:30').date, '2026-03-29');
  // Counted from a change and across the next one, the window still starts and ends on 27 July.
  assert.equal(slot('27.07', '2026-10-25').date, '2026-07-27');
  assert.equal(slot('26.07', '2026-10-25').date, '2027-07-26');
});

test('parseDate: a day and nothing after it', () => {
  assert.deepEqual(parseDate('vineri 20 noiembrie', { today: TODAY }), { ok: true, date: '2026-11-20' });
  for (const text of ['20.11 14:00', '31.11', 'week 7', 'curand']) {
    assert.deepEqual(parseDate(text, { today: TODAY }), { ok: false, code: 'bad-date' }, text);
  }
  assert.equal(parseDate('joi 20.11', { today: TODAY }).expected, 5);
});

test('formatSlot: canonical English text, which reads back to the same slot on any day', () => {
  const canonical = [
    'thu 19.11.2026',
    'fri 20.11.2026 14:00',
    'fri 20.11.2026 14:00-16:00 (101, 102/1)',
    'thu 19.11.2026 - sat 21.11.2026 09:00-17:00 (101)',
    'week 7',
    'week 13-14 (103)',
    'every fri',
    'every tue 08:00-10:00 (101)',
    'tbd',
    'tbd (101)',
  ];
  for (const text of canonical) {
    assert.equal(formatSlot(slot(text)), text);
    assert.deepEqual(slot(text, '2031-05-05'), slot(text));
  }
  assert.equal(formatSlot(slot('in fiecare marti 8-10')), 'every tue 08:00-10:00');
});
