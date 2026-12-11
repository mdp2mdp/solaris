(function () {
  const L = window.Logic;
  const store = window.store;
  const app = document.getElementById('app');
  const dialog = document.getElementById('dialog');
  const SELLER = 'Юсуп';
  let me = null;
  let data = null;

  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rub = (n) => Math.round(n).toLocaleString('ru-RU') + ' ₽';
  const fmt = (s, opts) => new Date(s + 'T00:00:00Z').toLocaleDateString('ru-RU', { timeZone: 'UTC', ...opts });
  const dShort = (s) => fmt(s, { day: 'numeric', month: 'short' }).replace('.', '');
  const dLong = (s) => fmt(s, { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
  const plural = (n, a, b, c) => {
    const m = n % 100, k = n % 10;
    return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c;
  };
  const daysWord = (n) => plural(n, 'день', 'дня', 'дней');
  const windowText = (p) => p.window_from.slice(0, 7) === p.window_to.slice(0, 7)
    ? `${Number(p.window_from.slice(8))}–${dLong(p.window_to)}`
    : `${dShort(p.window_from)} – ${dLong(p.window_to)}`;
  const title = (p) => p.label || `${MONTHS[Number(p.window_from.slice(5, 7)) - 1]} ${p.window_from.slice(0, 4)}`;

  const btn = (action, label, id, kind = '') => `<button class="btn ${kind}" data-action="${action}" ${id ? `data-id="${id}"` : ''}>${label}</button>`;

  function actions(p, isNext) {
    if (me.role === 'seller') {
      const edit = btn('edit', 'Изменить', p.id, 'ghost');
      if (p.status === 'sent') return btn('accept', 'Деньги получил', p.id, 'primary') + btn('reject', 'Не получил', p.id) + edit;
      if (p.status === 'confirmed') return btn('reopen', 'Снять подтверждение', p.id, 'ghost') + edit;
      return (isNext ? btn('receive', 'Отметить полученным', p.id) : '') + edit;
    }
    if (p.status === 'sent') return btn('cancel', 'Отменить отметку', p.id, 'ghost');
    if (p.status !== 'confirmed') {
      const early = L.diff(p.window_from, L.today()) > 0;
      return btn('send', early ? 'Отправить досрочно' : 'Я отправил деньги', p.id, isNext ? 'primary' : '');
    }
    return '';
  }

  function badge(p, st) {
    if (p.status === 'rejected') return '<span class="badge bad">Не получено</span>';
    const map = {
      paid: ['ok', 'Получено'],
      sent: ['info', 'Ждёт подтверждения'],
      overdue: ['bad', `Просрочено на ${st.days} ${daysWord(st.days)}`],
      open: ['warn', 'Пора платить'],
      wait: ['', `Через ${st.days} ${daysWord(st.days)}`],
    };
    return `<span class="badge ${map[st.key][0]}">${map[st.key][1]}</span>`;
  }

  function counter(s, now) {
    const p = s.next;
    if (!p) return `<section class="card counter ok"><p class="label">Рассрочка закрыта</p><p class="big">Всё оплачено</p></section>`;
    const st = L.paymentState(p, now);
    let tone = '', label, big, sub;
    if (st.key === 'sent') {
      tone = 'info';
      label = me.role === 'seller' ? 'Тимур отправил деньги' : 'Отметка отправлена';
      big = rub(p.amount);
      sub = me.role === 'seller' ? 'Проверьте счёт и подтвердите получение' : `${SELLER} ещё не подтвердил получение`;
    } else if (st.key === 'overdue') {
      tone = 'bad';
      label = 'Платёж просрочен';
      big = `${st.days} <small>${daysWord(st.days)}</small>`;
      sub = `${rub(p.amount)} нужно было внести до ${dLong(p.window_to)}`;
    } else if (st.key === 'open') {
      tone = 'warn';
      label = 'Окно оплаты открыто';
      big = st.days === 0 ? 'Сегодня' : `${st.days} <small>${daysWord(st.days)}</small>`;
      sub = st.days === 0 ? `Последний день для ${rub(p.amount)}` : `осталось, чтобы внести ${rub(p.amount)}`;
    } else {
      label = 'До следующего платежа';
      big = `${st.days} <small>${daysWord(st.days)}</small>`;
      sub = `${rub(p.amount)} · ${windowText(p)}`;
    }
    const rejected = p.status === 'rejected' ? `<p class="alert">${SELLER} не получил деньги${p.seller_note ? ': ' + esc(p.seller_note) : ''}</p>` : '';
    const more = s.overdue.length > 1 ? `<p class="alert">Всего просроченных платежей: ${s.overdue.length}</p>` : '';
    const index = s.list.indexOf(p);
    return `<section class="card counter ${tone}">
      <p class="label">${label}</p><p class="big">${big}</p><p class="sub">${sub}</p>${rejected}${more}
      <div class="row">${actions(p, true)}</div>
      <p class="muted">Платёж ${index + 1} из ${s.list.length}</p>
    </section>`;
  }

  function money(s) {
    const pct = (n) => Math.min(100, Math.max(0, (n / s.total) * 100));
    return `<section class="card">
      <h2>Деньги</h2>
      <div class="stats">
        <div><span>Сумма договора</span><b>${rub(s.total)}</b></div>
        <div><span>Получено</span><b class="ok">${rub(s.paid)}</b></div>
        <div><span>Залог у Юсупа</span><b class="accent">${rub(s.deposit)}</b></div>
        <div><span>Осталось перевести</span><b>${rub(s.toPay)}</b></div>
      </div>
      <div class="bar" role="img" aria-label="Получено ${Math.round(pct(s.paid))}%, залог ${Math.round(pct(s.deposit))}%">
        <i class="fill-ok" style="width:${pct(s.paid)}%"></i><i class="fill-info" style="width:${pct(s.sent)}%"></i><i class="fill-deposit" style="width:${pct(s.deposit)}%"></i>
      </div>
      <p class="legend"><span class="k ok"></span>получено <span class="k info"></span>на подтверждении <span class="k accent"></span>залог</p>
      <p class="muted">Залог засчитывается в конце: последний платёж меньше на его сумму.</p>
    </section>`;
  }

  function byDays(s, now) {
    const ahead = L.diff(s.paidUntil, now);
    const note = ahead >= 0
      ? `Полученных денег хватает до <b>${dLong(s.paidUntil)}</b> — это ${ahead} ${daysWord(ahead)} вперёд.`
      : `По дням оплата отстаёт на <b>${-ahead} ${daysWord(-ahead)}</b>.`;

    const windows = {}, from = L.toDay(s.start), to = L.toDay(s.end), today = L.toDay(now);
    s.list.forEach((p) => {
      for (let d = L.toDay(p.window_from); d <= L.toDay(p.window_to); d++) windows[d] = p.status === 'confirmed' ? 'w-ok' : 'w';
    });
    const [sy, sm] = s.start.split('-').map(Number);
    let months = '';
    for (let i = 0; i <= 12; i++) {
      const first = L.addMonths(`${sy}-${String(sm).padStart(2, '0')}-01`, i);
      const [y, m] = first.split('-').map(Number);
      const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
      let cells = '<i class="empty"></i>'.repeat(offset);
      for (let n = 1; n <= count; n++) {
        const d = L.toDay(first) + n - 1;
        const cls = [d < from || d > to ? 'out' : d < from + s.free ? 'free' : d < today ? 'past' : '', windows[d] || '', d === today ? 'today' : ''].join(' ');
        const dayNo = d >= from && d <= to ? ` · день ${d - from} из ${s.days}` : '';
        cells += `<i class="${cls}" title="${dLong(L.toStr(d))}${dayNo}">${n}</i>`;
      }
      months += `<div class="month"><h3>${MONTHS[m - 1]} ${y}</h3><div class="grid">${cells}</div></div>`;
    }

    return `<section class="card">
      <h2>По дням</h2>
      <div class="stats">
        <div><span>Прошло</span><b>${s.passed} ${daysWord(s.passed)}</b></div>
        <div><span>Осталось</span><b>${s.left} ${daysWord(s.left)}</b></div>
        <div><span>Всего</span><b>${s.days} ${daysWord(s.days)}</b></div>
        <div><span>В среднем в день</span><b>${rub(s.perDay)}</b></div>
      </div>
      <div class="bar"><i class="fill-accent" style="width:${(s.passed / s.days) * 100}%"></i></div>
      <p class="muted">${dLong(s.start)} — ${dLong(s.end)}</p>
      ${s.free ? `<p class="muted">Первые ${s.free} ${daysWord(s.free)} (${dShort(s.start)} – ${dShort(L.addDays(s.paidStart, -1))}) — бесплатно, на подготовку машины. Платный год начинается ${dLong(s.paidStart)}.</p>` : ''}
      <p>${note}</p>
      <details><summary>Календарь на весь срок</summary>
        <p class="legend"><span class="k accent"></span>окно оплаты <span class="k ok"></span>оплаченное окно <span class="k ring"></span>сегодня <span class="k free"></span>бесплатные дни</p>
        <div class="months">${months}</div>
      </details>
    </section>`;
  }

  function schedule(s, now) {
    const seller = me.role === 'seller';
    const items = s.list.map((p, i) => {
      const st = L.paymentState(p, now);
      const ahead = p.sent_at ? L.diff(p.window_from, p.sent_at) : 0;
      const meta = [
        ahead > 0 && `досрочно на ${ahead} ${daysWord(ahead)}`,
        p.sent_at && `отправлено ${dShort(p.sent_at)}`,
        p.confirmed_at && `получено ${dShort(p.confirmed_at)}`,
        p.buyer_note && `Тимур: ${esc(p.buyer_note)}`,
        p.seller_note && `${SELLER}: ${esc(p.seller_note)}`,
      ].filter(Boolean).join(' · ');
      return `<li class="pay ${st.key} ${p === s.next ? 'next' : ''}">
        <span class="num">${i + 1}</span>
        <div class="info"><b>${esc(title(p))}</b><span class="muted">${p.window_from === p.window_to ? dLong(p.window_from) : windowText(p)}</span>${meta ? `<span class="muted">${meta}</span>` : ''}</div>
        <div class="sum"><b>${rub(p.amount)}</b>${badge(p, st)}</div>
        <div class="row">${actions(p, p === s.next)}</div>
      </li>`;
    }).join('');
    const warn = s.mismatch !== 0
      ? `<p class="alert">График не сходится с договором: платежи и залог ${s.mismatch > 0 ? 'больше' : 'меньше'} суммы на ${rub(Math.abs(s.mismatch))}. ${seller ? btn('balance', 'Выровнять последним платежом') : `Напишите: ${SELLER}.`}</p>` : '';
    return `<section class="card">
      <h2>График платежей</h2>${warn}
      <ol class="list">${items}</ol>
      ${seller ? `<div class="row">${btn('add', 'Добавить платёж')}${btn('settings', 'Условия договора')}</div>` : ''}
    </section>`;
  }

  function history() {
    if (!data.events.length) return '';
    const rows = data.events.slice(0, 15).map((e) =>
      `<li><span class="muted">${new Date(e.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span> <b>${esc(e.actor)}</b> ${esc(e.text)}</li>`).join('');
    return `<section class="card"><h2>История</h2><ul class="history">${rows}</ul></section>`;
  }

  function render() {
    const now = L.today();
    const s = L.summary(data.settings, data.payments, now);
    const open = app.querySelector('details')?.open;
    const top = store.demo
      ? `<div class="demo"><span>Демо-режим: отметки видны только на этом устройстве.</span>
          <div class="switch" role="group" aria-label="Кто смотрит">
            <button data-action="role" data-role="seller" aria-pressed="${me.role === 'seller'}">${SELLER}</button>
            <button data-action="role" data-role="buyer" aria-pressed="${me.role === 'buyer'}">Тимур</button>
          </div></div>`
      : `<div class="demo"><span>Вы вошли как <b>${esc(me.name)}</b></span>${btn('logout', 'Выйти', null, 'ghost')}</div>`;
    app.innerHTML = `${top}
      <header class="hero">
        <img src="car.jpg" alt="Оранжевый хэтчбек Hyundai Solaris" width="1280" height="560">
        <div><h1>Hyundai Solaris</h1><p>2014 · хэтчбек · рестайлинг · механика · оранжевый</p></div>
      </header>
      ${counter(s, now)}${money(s)}${byDays(s, now)}${schedule(s, now)}${history()}`;
    if (open) app.querySelector('details').open = true;
  }

  function renderLogin() {
    app.innerHTML = `<form class="card login" id="login">
      <h1>Solaris — рассрочка</h1>
      <label>Логин<input name="login" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label>Пароль<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="alert" hidden></p>
      <button class="btn primary">Войти</button>
    </form>`;
    app.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target, error = f.querySelector('.alert');
      error.hidden = true;
      try {
        const login = f.login.value.trim().toLowerCase();
        // Supabase входит по почте, поэтому к логину добавляется служебный домен
        await store.signIn(login.includes('@') ? login : login + '@solaris.local', f.password.value);
        await refresh();
      } catch (err) { error.textContent = err.message; error.hidden = false; }
    });
  }

  async function refresh() {
    me = await store.session();
    if (!me) return renderLogin();
    data = await store.load();
    render();
  }

  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 4000);
  }

  // Окно с формой; onOk получает значения полей
  function ask(heading, fields, okLabel, onOk, extra = '') {
    dialog.innerHTML = `<form method="dialog"><h2>${heading}</h2>${fields}
      <div class="row"><button class="btn primary" value="ok">${okLabel}</button><button class="btn" value="cancel" formnovalidate>Отмена</button>${extra}</div></form>`;
    const form = dialog.querySelector('form');
    form.onsubmit = async (e) => {
      const value = e.submitter?.value || 'ok'; // Enter в поле = первая кнопка
      if (value !== 'ok' && value !== 'delete') return;
      const values = Object.fromEntries(new FormData(form));
      try { await onOk(values, value); await refresh(); toast('Сохранено'); }
      catch (err) { toast('Не сохранилось: ' + err.message); }
    };
    dialog.showModal();
  }

  const input = (name, label, type, value, extra = 'required') =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;

  function editPayment(p) {
    const fields = input('label', 'Название (необязательно)', 'text', p.label ?? '', 'maxlength="60"')
      + input('amount', 'Сумма, ₽', 'number', p.amount ?? 50000, 'required min="1" step="1"')
      + input('window_from', 'Окно оплаты с', 'date', p.window_from)
      + input('window_to', 'по', 'date', p.window_to)
      + input('seller_note', 'Комментарий', 'text', p.seller_note ?? '', 'maxlength="200"');
    ask(p.id ? 'Изменить платёж' : 'Новый платёж', fields, 'Сохранить', (v, how) => {
      if (how === 'delete') return store.deletePayment(p.id);
      if (v.window_to < v.window_from) throw new Error('конец окна раньше начала');
      return store.savePayment({ id: p.id, ...v, amount: Number(v.amount) });
    }, p.id ? '<button class="btn danger" value="delete" formnovalidate>Удалить</button>' : '');
  }

  app.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const { action } = el.dataset;
    const id = Number(el.dataset.id);
    const p = data.payments.find((x) => x.id === id);
    const now = L.today();

    if (action === 'role') { store.setRole(el.dataset.role); return refresh(); }
    if (action === 'logout') { await store.signOut(); return refresh(); }
    if (action === 'send' || action === 'receive') {
      const mine = action === 'receive';
      const max = data.payments.filter(L.isUnpaid).reduce((a, x) => a + x.amount, 0);
      return ask(mine ? 'Получили деньги?' : 'Отправили деньги?',
        input('amount', 'Сумма, ₽', 'number', p.amount, `required min="1" max="${max}" step="1"`)
        + `<p class="muted">Можно досрочно и любую сумму до ${rub(max)}. Лишнее перейдёт на следующие платежи, недостающее останется в этом.</p>`
        + input('date', mine ? 'Когда получили' : 'Когда отправили', 'date', now)
        + (mine ? '' : input('note', 'Комментарий (например, банк)', 'text', '', 'maxlength="200"')),
        mine ? 'Да, получил' : 'Да, отправил', (v) => store.pay(id, v.date, v.note || '', Number(v.amount)));
    }
    if (action === 'accept') {
      return ask(`Получили ${rub(p.amount)}?`, input('date', 'Когда получили', 'date', now), 'Да, получил', (v) => store.confirm(id, v.date));
    }
    if (action === 'reject') {
      return ask('Деньги не пришли?', input('reason', 'Что написать Тимуру', 'text', '', 'maxlength="200"'), 'Отметить', (v) => store.reject(id, v.reason));
    }
    if (action === 'cancel') return ask('Отменить отметку об отправке?', '', 'Отменить отметку', () => store.cancelSent(id));
    if (action === 'reopen') return ask('Снять подтверждение получения?', '', 'Снять', () => store.reopen(id));
    if (action === 'edit') return editPayment(p);
    if (action === 'balance') {
      const last = L.sortPayments(data.payments).filter(L.isUnpaid).at(-1);
      const amount = last ? last.amount - L.summary(data.settings, data.payments, now).mismatch : 0;
      if (!(amount > 0)) return toast('Одним платежом не выровнять — измените суммы вручную');
      return ask(`Последний платёж станет ${rub(amount)}?`, '', 'Выровнять', () => store.savePayment({ id: last.id, amount }));
    }
    if (action === 'add') {
      const last = L.sortPayments(data.payments).at(-1);
      return editPayment(last
        ? { window_from: L.addMonths(last.window_from, 1), window_to: L.addMonths(last.window_to, 1) }
        : { window_from: now, window_to: L.addDays(now, 5) });
    }
    if (action === 'settings') {
      const c = data.settings;
      return ask('Условия договора',
        input('total', 'Сумма договора, ₽', 'number', c.total, 'required min="1" step="1"')
        + input('deposit', 'Залог, ₽', 'number', c.deposit, 'required min="0" step="1"')
        + input('start_date', 'Начало отсчёта', 'date', c.start_date)
        + input('free_days', 'Бесплатных дней в начале', 'number', c.free_days ?? 0, 'required min="0" step="1"'),
        'Сохранить', (v) => store.saveSettings({ total: Number(v.total), deposit: Number(v.deposit), start_date: v.start_date, free_days: Number(v.free_days) }));
    }
  });

  if (!store) {
    app.innerHTML = '<p class="loading">Не загрузилась библиотека базы данных. Проверьте интернет и обновите страницу.</p>';
    return;
  }
  const fail = (err) => { app.innerHTML = `<p class="loading">Ошибка: ${esc(err.message)}</p>`; };
  refresh().catch(fail);
  // Подтягиваем изменения другой стороны и смену даты
  const poll = () => { if (me && !dialog.open && !document.hidden) refresh().catch(() => toast('Нет связи с базой')); };
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 60000);
})();
