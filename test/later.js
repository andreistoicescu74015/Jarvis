// Moves the clock of the process 400 days ahead, for `npm run test:later`. A test that is right only until a date it
// names then fails on the day it is written, and not on a day when nobody changed anything. A test that sets its own
// clock keeps it, and so does a program that a test starts, which runs on the real date.
const real = Date.now;
Date.now = () => real() + 400 * 86_400_000;
globalThis.Date = new Proxy(Date, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [Date.now()], newTarget),
});
