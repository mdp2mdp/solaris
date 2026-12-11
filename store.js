// Два хранилища с одинаковым набором действий: демо (в браузере) и Supabase (общее).
(function () {
  const L = window.Logic;

  function demoStore() {
    const KEY = 'solaris-demo-v3';
    let db;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (_) { db = null; }
    if (!db) db = { ...L.seed(), events: [] };
    let role = sessionStorage.getItem('solaris-role') || 'seller';
    const save = () => localStorage.setItem(KEY, JSON.stringify(db));
    const name = () => (role === 'seller' ? 'Юсуп' : 'Тимур');
    const log = (text) => db.events.unshift({ at: new Date().toISOString(), actor: name(), text });
    const rub = (n) => n.toLocaleString('ru-RU') + ' ₽';
    const patch = (id, values, text) => {
      const p = db.payments.find((x) => x.id === id);
      Object.assign(p, values);
      log(`${text}: ${rub(p.amount)}`);
      save();
    };
    return {
      demo: true,
      async session() { return { role, name: name() }; },
      setRole(r) { role = r; sessionStorage.setItem('solaris-role', r); },
      async load() { return structuredClone(db); },
      async pay(id, date, note, amount) {
        for (const part of L.allocate(db.payments, id, amount)) {
          const p = db.payments.find((x) => x.id === part.id);
          if (part.rest) {
            db.payments.push({ ...p, id: Math.max(...db.payments.map((x) => x.id)) + 1, amount: part.rest, status: 'pending', sent_at: null });
          }
          const seller = role === 'seller';
          const values = seller
            ? { status: 'confirmed', confirmed_at: date, sent_at: p.sent_at || date }
            : { status: 'sent', sent_at: date, buyer_note: note };
          patch(p.id, { ...values, amount: part.take }, seller ? 'подтвердил получение' : 'отметил отправку');
        }
      },
      async cancelSent(id) {
        const p = db.payments.find((x) => x.id === id);
        const twin = db.payments.find((x) => x.id !== id && x.status === 'pending' && x.window_from === p.window_from && x.window_to === p.window_to && x.label === p.label);
        if (twin) db.payments = db.payments.filter((x) => x !== twin);
        patch(id, { status: 'pending', sent_at: null, amount: p.amount + (twin ? twin.amount : 0) }, 'отменил отметку');
      },
      async confirm(id, date) { patch(id, { status: 'confirmed', confirmed_at: date }, 'подтвердил получение'); },
      async reject(id, reason) { patch(id, { status: 'rejected', seller_note: reason }, 'не получил деньги'); },
      async reopen(id) { patch(id, { status: 'pending', sent_at: null, confirmed_at: null }, 'снял подтверждение'); },
      async savePayment(p) {
        if (p.id) return patch(p.id, p, 'изменил платёж');
        db.payments.push({ status: 'pending', sent_at: null, confirmed_at: null, buyer_note: '', ...p, id: Math.max(0, ...db.payments.map((x) => x.id)) + 1 });
        log(`добавил платёж: ${rub(p.amount)}`);
        save();
      },
      async deletePayment(id) {
        const p = db.payments.find((x) => x.id === id);
        db.payments = db.payments.filter((x) => x.id !== id);
        log(`удалил платёж: ${rub(p.amount)}`);
        save();
      },
      async saveSettings(s) { db.settings = s; log('изменил условия'); save(); },
    };
  }

  function supabaseStore(url, key) {
    const sb = window.supabase.createClient(url, key);
    const run = async (query) => {
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data;
    };
    const update = (id, values) => run(sb.from('payments').update(values).eq('id', id).select().single());
    return {
      demo: false,
      async session() {
        const { data } = await sb.auth.getSession();
        if (!data.session) return null;
        const email = data.session.user.email.toLowerCase();
        const me = await run(sb.from('members').select('role,name').eq('email', email).maybeSingle());
        if (!me) {
          await sb.auth.signOut();
          throw new Error('Этого логина нет в списке участников (таблица members).');
        }
        return me;
      },
      async signIn(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error('Не получилось войти. Проверьте логин и пароль.');
      },
      async signOut() { await sb.auth.signOut(); },
      async load() {
        const [settings, payments, events] = await Promise.all([
          run(sb.from('settings').select('total,deposit,start_date,free_days').eq('id', 1).single()),
          run(sb.from('payments').select('*')),
          run(sb.from('events').select('at,actor,text').order('at', { ascending: false }).limit(50)),
        ]);
        return { settings, payments, events };
      },
      pay: (id, date, note, amount) => run(sb.rpc('pay', { p_id: id, p_date: date, p_note: note, p_amount: amount })),
      cancelSent: (id) => run(sb.rpc('cancel_sent', { p_id: id })),
      confirm: (id, date) => update(id, { status: 'confirmed', confirmed_at: date }),
      reject: (id, reason) => update(id, { status: 'rejected', seller_note: reason }),
      reopen: (id) => update(id, { status: 'pending', sent_at: null, confirmed_at: null }),
      savePayment: ({ id, ...values }) => (id ? update(id, values) : run(sb.from('payments').insert(values))),
      deletePayment: (id) => run(sb.from('payments').delete().eq('id', id).select().single()),
      saveSettings: (s) => run(sb.from('settings').update(s).eq('id', 1).select().single()),
    };
  }

  const c = window.CONFIG || {};
  if (c.SUPABASE_URL && c.SUPABASE_ANON_KEY) {
    // Если библиотека не загрузилась, не подменяем общую базу демо-данными
    window.store = window.supabase ? supabaseStore(c.SUPABASE_URL, c.SUPABASE_ANON_KEY) : null;
  } else {
    window.store = demoStore();
  }
})();
