// Запуск: node logic.test.js
const assert = require('assert');
const L = require('./logic.js');

const { settings, payments } = L.seed();
const s = L.summary(settings, payments, '2026-12-11');

assert.strictEqual(payments.length, 13);
assert.strictEqual(s.mismatch, 0, 'платежи + залог = 600 000');
assert.strictEqual(s.days, 369); // 4 бесплатных + 365 платных
assert.strictEqual(s.passed, 4);
assert.strictEqual(s.paidStart, '2026-12-11');
assert.strictEqual(s.end, '2027-12-11');
assert.strictEqual(Math.round(s.perDay), 1644);
assert.strictEqual(s.paidUntil, '2027-01-10');
assert.strictEqual(s.paid, 50000);
assert.strictEqual(s.toPay, 520000);
assert.strictEqual(s.next.amount, 14795);
assert.strictEqual(s.next.window_from, '2026-12-20');
assert.strictEqual(payments[12].window_to, '2027-11-25');
assert.strictEqual(payments[12].amount, 5205);
assert.deepStrictEqual(L.paymentState(s.next, '2026-12-11'), { key: 'wait', days: 9 });
assert.deepStrictEqual(L.paymentState(s.next, '2026-12-20'), { key: 'open', days: 5 });
assert.deepStrictEqual(L.paymentState(s.next, '2026-12-25'), { key: 'open', days: 0 });
assert.deepStrictEqual(L.paymentState(s.next, '2026-12-28'), { key: 'overdue', days: 3 });
// досрочно больше платежа: излишек уходит дальше
assert.deepStrictEqual(L.allocate(payments, 2, 40000), [{ id: 2, take: 14795, rest: 0 }, { id: 3, take: 25205, rest: 24795 }]);
assert.deepStrictEqual(L.allocate(payments, 2, 10000), [{ id: 2, take: 10000, rest: 4795 }]);
assert.strictEqual(L.allocate(payments, 2, 520000).length, 12);
assert.throws(() => L.allocate(payments, 2, 520001));
assert.strictEqual(L.addMonths('2027-01-31', 1), '2027-02-28');
console.log('OK');
