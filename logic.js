// Расчёты без DOM. Даты — строки 'ГГГГ-ММ-ДД', считаются в целых днях (без часовых поясов).
(function (root) {
  const DAY = 86400000;
  const toDay = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const toStr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const diff = (a, b) => toDay(a) - toDay(b);
  const addDays = (s, n) => toStr(toDay(s) + n);
  const addMonths = (s, n) => {
    const [y, m, d] = s.split('-').map(Number);
    const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
    return toStr(Date.UTC(y, m - 1 + n, Math.min(d, last)) / DAY);
  };
  const today = () => {
    const d = new Date();
    return toStr(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
  };
  const sortPayments = (list) => [...list].sort((a, b) => a.window_from.localeCompare(b.window_from) || a.id - b.id);

  // Состояние одного платежа относительно сегодняшней даты
  function paymentState(p, now) {
    if (p.status === 'confirmed') return { key: 'paid' };
    if (p.status === 'sent') return { key: 'sent' };
    if (diff(now, p.window_to) > 0) return { key: 'overdue', days: diff(now, p.window_to) };
    if (diff(now, p.window_from) >= 0) return { key: 'open', days: diff(p.window_to, now) };
    return { key: 'wait', days: diff(p.window_from, now) };
  }

  function summary(settings, payments, now) {
    const list = sortPayments(payments);
    const sum = (f) => list.filter(f).reduce((a, p) => a + p.amount, 0);
    const { total, deposit, start_date: start } = settings;
    // Отсчёт идёт с start, но первые free дней бесплатные: платный год начинается после них
    const free = settings.free_days || 0;
    const paidStart = addDays(start, free);
    const end = addMonths(paidStart, 12);
    const days = diff(end, start);
    const paidTotal = diff(end, paidStart);
    const passed = Math.min(days, Math.max(0, diff(now, start)));
    const paid = sum((p) => p.status === 'confirmed');
    const sent = sum((p) => p.status === 'sent');
    const planned = sum(() => true);
    const perDay = total / paidTotal;
    const paidDays = Math.min(paidTotal, Math.floor(paid / perDay));
    return {
      list, total, deposit, start, free, paidStart, end, days, passed, left: days - passed,
      paid, sent, perDay, paidDays,
      paidUntil: addDays(paidStart, paidDays),
      toPay: Math.max(0, total - deposit - paid),
      paidCount: list.filter((p) => p.status === 'confirmed').length,
      mismatch: planned + deposit - total, // 0 — график сходится с суммой договора
      next: list.find((p) => p.status !== 'confirmed') || null,
      overdue: list.filter((p) => paymentState(p, now).key === 'overdue'),
    };
  }

  // Начальный график: аванс 11.12, дни 11–19 декабря, затем окна 20–25 числа по ноябрь.
  // Залог не переводится: на него меньше последний платёж.
  function seed() {
    const settings = { total: 600000, deposit: 30000, start_date: '2026-12-07', free_days: 4 };
    const paidStart = addDays(settings.start_date, settings.free_days);
    const daysSum = Math.round((settings.total / 365) * diff('2026-12-20', paidStart));
    const row = (values) => ({ label: '', status: 'pending', sent_at: null, confirmed_at: null, buyer_note: '', seller_note: '', ...values });
    const payments = [
      row({ label: 'Декабрь – январь', window_from: paidStart, window_to: paidStart, amount: 50000, status: 'confirmed', sent_at: paidStart, confirmed_at: paidStart }),
      row({ label: 'За 11–19 декабря', window_from: '2026-12-20', window_to: '2026-12-25', amount: daysSum, seller_note: '9 дней по 1 643,84 ₽' }),
    ];
    for (let i = 0; i < 11; i++) {
      payments.push(row({ window_from: addMonths('2027-01-20', i), window_to: addMonths('2027-01-25', i), amount: 50000 }));
    }
    const last = payments[payments.length - 1];
    last.amount = settings.total - settings.deposit - payments.slice(0, -1).reduce((a, p) => a + p.amount, 0);
    last.seller_note = 'Остаток с учётом залога 30 000 ₽';
    return { settings, payments: payments.map((p, i) => ({ id: i + 1, ...p })) };
  }

  const isUnpaid = (p) => p.status === 'pending' || p.status === 'rejected';

  // Раскладывает переведённую сумму: сначала выбранный платёж, дальше по датам
  function allocate(payments, id, amount) {
    const queue = sortPayments(payments).filter(isUnpaid);
    queue.sort((a, b) => (b.id === id) - (a.id === id));
    const max = queue.reduce((a, p) => a + p.amount, 0);
    if (!Number.isInteger(amount) || amount <= 0) throw new Error('Введите сумму целыми рублями');
    if (amount > max) throw new Error('Это больше остатка: ' + max + ' ₽');
    const parts = [];
    for (const p of queue) {
      if (!amount) break;
      const take = Math.min(amount, p.amount);
      parts.push({ id: p.id, take, rest: p.amount - take });
      amount -= take;
    }
    return parts;
  }

  const api = { toDay, toStr, diff, addDays, addMonths, today, sortPayments, paymentState, summary, seed, isUnpaid, allocate };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
