// ARM Portfolio Web : accès aux données (Supabase, ou instantané local en mode démo)
import { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SCHEMA } from './config.js?v=33';
const SCHEMA = SUPABASE_SCHEMA || 'public';

const TABLES = ['instruments', 'prices', 'quotes', 'positions', 'transactions', 'history', 'settings', 'notes'];
const KEYS = { instruments: 'ticker', quotes: 'ticker', history: 'd', settings: 'key', notes: 'key', prices: null };

// Deux portefeuilles : « final » (projet rendu, figé au 18/12, fichier final.json) et « live » (suivi en direct, base Supabase)
export const store = {
  view: 'final', mode: 'final', sb: null, user: null, isMember: false,
  sets: { final: null, live: null }, listeners: new Set(),
  get data() { return this.sets[this.view]; },
  get asOf() { return this.view === 'final' ? this.sets.final.asOf : null; },
  get member() { return this.view === 'live' && this.isMember; }, // le projet rendu ne se modifie pas
  onChange(fn) { this.listeners.add(fn); },
  emit(what) { for (const fn of this.listeners) fn(what); },
};

// une première page avec le nombre total de lignes, puis toutes les autres pages en parallèle
async function fetchAll(table, order) {
  const step = 1000;
  const page = (from, count) => { let q = store.sb.from(table).select('*', count ? { count: 'exact' } : undefined).range(from, from + step - 1);
    if (order) q = q.order(order[0], { ascending: true }).order(order[1] || order[0], { ascending: true }); return q; };
  const first = await page(0, true);
  if (first.error) { if (table === 'notes') return []; throw first.error; } // notes : facultative
  const out = [...first.data]; const total = first.count ?? first.data.length;
  if (total > step) {
    const rest = await Promise.all(Array.from({ length: Math.ceil(total / step) - 1 }, (_, k) => page((k + 1) * step)));
    for (const r of rest) { if (r.error) throw r.error; out.push(...r.data); }
  }
  return out;
}
const ORDER = { prices: ['ticker', 'd'], positions: ['id'], transactions: ['id'], history: ['d'], instruments: ['ticker'], quotes: ['ticker'], settings: ['key'], notes: ['key'] };

// final.json range les cours par titre, sur une liste de dates commune, pour rester léger
function unpack(f) {
  const prices = [];
  for (const tk in f.px) { const s = f.px[tk]; let k = 0;
    s.i.forEach((g, j) => { k = j ? k + g : g; prices.push({ ticker: tk, d: f.days[k], close: s.c[j], open: s.o[j], high: s.h[j], low: s.l[j] }); }); }
  const { px, days, ...rest } = f; return { ...rest, prices, quotes: [] };
}
async function loadFinal() {
  if (store.sets.final) return;
  const r = await fetch('final.json?v=33'); if (!r.ok) throw new Error('le fichier du projet rendu est introuvable');
  store.sets.final = unpack(await r.json());
}

export async function init() {
  let want = 'final';
  try { const q = new URLSearchParams(location.search).get('vue'); want = q === 'direct' ? 'live' : q === 'final' ? 'final' : localStorage.getItem('arm-view') === 'live' ? 'live' : 'final'; } catch (e) { }
  await setView(want);
}
export async function setView(v) {
  if (v === 'live') { try { await loadLive(); } catch (e) { await loadFinal(); if (!store.sets.live) { startDemo(e); } } }
  else { try { await loadFinal(); } catch (e) { await loadLive(); v = 'live'; } store.mode = 'final'; }
  if (v === 'live') store.mode = store.demo ? 'demo' : 'live';
  store.view = v;
  try { localStorage.setItem('arm-view', v); } catch (e) { }
}
// base injoignable : le suivi en direct devient une démonstration à partir du projet rendu, rien n'est enregistré
function startDemo(e) {
  console.error('Supabase indisponible, passage en mode démo', e);
  store.error = e?.message || String(e); store.demo = true; store.isMember = true;
  const f = store.sets.final; store.sets.live = { ...f, positions: f.positions.map(x => ({ ...x })), transactions: f.transactions.map(x => ({ ...x })), instruments: f.instruments.map(x => ({ ...x })), settings: f.settings.map(x => ({ ...x })), history: [...f.history], notes: [], asOf: null };
}

let liveReady = null;
export function loadLive() { return liveReady ||= connect().catch(e => { liveReady = null; throw e; }); }
async function connect() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('base non configurée');
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  store.sb ||= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { db: { schema: SCHEMA } });
  const load = async () => Object.fromEntries(await Promise.all(TABLES.map(async t => [t, await fetchAll(t, ORDER[t])])));
  const cached = readCache();
  if (cached) { // affichage immédiat avec la dernière copie, puis mise à jour en arrière-plan
    store.sets.live = cached;
    load().then(d => { store.sets.live = d; writeCache(d); store.emit('data'); }).catch(e => console.error('Rafraîchissement impossible', e));
  } else { store.sets.live = await load(); writeCache(store.sets.live); }
  const { data: { session } } = await store.sb.auth.getSession();
  await setUser(session?.user || null);
  store.sb.auth.onAuthStateChange((_e, s) => { setTimeout(() => setUser(s?.user || null).then(() => store.emit('auth')), 0); });
  subscribe();
  setInterval(refreshQuotes, 60000); // filet de sécurité si le temps réel décroche
}

const CACHE = 'arm-cache-v1';
function readCache() { try { const c = JSON.parse(localStorage.getItem(CACHE)); return c && Date.now() - c.t < 7 * 864e5 && TABLES.every(t => Array.isArray(c.d[t])) ? c.d : null; } catch (e) { return null; } }
function writeCache(d) { try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* stockage plein ou interdit : on s'en passe */ } }

async function setUser(user) {
  store.user = user; store.isMember = false; store.memberName = null;
  if (user) {
    const { data } = await store.sb.from('members').select('*').limit(1);
    store.isMember = !!(data && data.length);
    store.memberName = data?.[0]?.first_name || null;
  }
}

async function refreshQuotes() {
  const { data } = await store.sb.from('quotes').select('*');
  if (data) { store.sets.live.quotes = data; store.emit('quotes'); }
}

function subscribe() {
  const ch = store.sb.channel('arm-live');
  ch.on('postgres_changes', { event: '*', schema: SCHEMA, table: 'quotes' }, p => {
    const row = p.new; if (!row || !row.ticker) return;
    const q = store.sets.live.quotes; const i = q.findIndex(x => x.ticker === row.ticker);
    if (i >= 0) q[i] = row; else q.push(row);
    clearTimeout(subscribe.t); subscribe.t = setTimeout(() => store.emit('quotes'), 400);
  });
  for (const t of ['positions', 'transactions']) {
    ch.on('postgres_changes', { event: '*', schema: SCHEMA, table: t }, async () => {
      store.sets.live[t] = await fetchAll(t, ORDER[t]); store.emit(t);
    });
  }
  ch.subscribe();
}

export async function signIn(email, password) {
  const { error } = await store.sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signOut() { await store.sb.auth.signOut(); }

// ---------- Écritures ----------
let demoId = 100000;
async function insert(table, row) {
  if (store.mode === 'demo') {
    const r = { ...row }; if (!KEYS[table] && table !== 'prices') r.id = ++demoId;
    store.sets.live[table].push(r); return r;
  }
  const { data, error } = await store.sb.from(table).insert(row).select().single();
  if (error) throw error; store.sets.live[table].push(data); return data;
}
async function update(table, key, patch) {
  const k = KEYS[table] || 'id';
  if (store.mode !== 'demo') {
    const { error } = await store.sb.from(table).update(patch).eq(k, key);
    if (error) throw error;
  }
  const r = store.sets.live[table].find(x => x[k] === key); if (r) Object.assign(r, patch);
}
export async function upsert(table, row) {
  const k = KEYS[table];
  if (store.mode !== 'demo') {
    const { error } = await store.sb.from(table).upsert(row, { onConflict: k });
    if (error) throw error;
  }
  const arr = store.sets.live[table]; const i = arr.findIndex(x => x[k] === row[k]);
  if (i >= 0) arr[i] = { ...arr[i], ...row }; else arr.push(row);
}
export { update };

// Une seule ligne de transaction pour une vente qui solde plusieurs lots (FIFO)
export async function logTrade(parts) {
  if (!parts.length) return 0;
  const qty = parts.reduce((t, x) => t + x.qty, 0), realised = parts.reduce((t, x) => t + x.realised, 0);
  const amount = parts.reduce((t, x) => t + x.amount, 0);
  await insert('transactions', { ...parts[0], qty, amount, realised, position_id: parts[parts.length - 1].position_id });
  store.emit('positions');
  return realised;
}

// prénom seulement : la table est lisible par tous, l'adresse e-mail n'a pas à y figurer
const by = () => store.memberName || store.user?.email?.split('@')[0] || (store.mode === 'demo' ? 'démo' : null);

// Ouverture d'une position (action, option ou future) avec sa ligne de transaction
export async function openPosition(p, fx = 1) {
  const s = p.side === 'short' ? -1 : 1;
  const pos = await insert('positions', { ...p, status: 'open', realised: 0, created_by: by() });
  let type, amount, name = p.name;
  if (p.kind === 'stock') { type = s > 0 ? 'BUY' : 'SHORT SELL'; amount = -s * p.qty * p.entry_price / fx; }
  else if (p.kind === 'option') {
    type = (s > 0 ? 'BUY' : 'SELL') + ' OPTION'; amount = -s * p.qty * p.mult * p.entry_price;
    name = `${p.name} ${p.opt_type === 'call' ? 'Call' : 'Put'} ${p.strike} ${p.maturity}`;
  } else { type = (s > 0 ? 'BUY' : 'SELL') + ' FUTURE'; amount = 0; }
  await insert('transactions', { d: p.open_date, type, ticker: p.ticker, name, qty: p.qty, price: p.entry_price,
    amount, realised: 0, reason: p.reason || null, position_id: pos.id, created_by: by() });
  store.emit('positions');
  return pos;
}

// Clôture totale ou partielle : la partie clôturée devient une ligne fermée, le reste reste ouvert
export async function closePosition(pos, qty, price, date, reason, fx = 1, log = true) {
  const s = pos.side === 'short' ? -1 : 1;
  const mult = pos.kind === 'stock' ? 1 / fx : pos.mult;
  const realised = s * (price - pos.entry_price) * qty * mult;
  let amount;
  if (pos.kind === 'stock') amount = s * qty * price / fx;
  else if (pos.kind === 'option') amount = s * qty * pos.mult * price;
  else amount = realised;
  const closed = { status: 'closed', close_date: date, close_price: price, realised };
  let closedId = pos.id;
  if (qty < pos.qty - 1e-9) {
    await update('positions', pos.id, { qty: pos.qty - qty });
    const { id, created_at, ...rest } = pos;
    const row = await insert('positions', { ...rest, qty, ...closed, reason: reason || pos.reason, created_by: by() });
    closedId = row.id;
  } else {
    await update('positions', pos.id, closed);
  }
  const verb = pos.kind === 'stock' ? (s > 0 ? 'SELL' : 'BUY BACK')
    : (s > 0 ? 'SELL' : 'BUY BACK') + (pos.kind === 'option' ? ' OPTION' : ' FUTURE');
  const tx = { d: date, type: verb, ticker: pos.ticker, name: pos.name, qty, price, amount, realised,
    reason: reason || null, position_id: closedId, created_by: by() };
  if (!log) return tx; // l'appelant enregistre une transaction groupée
  await insert('transactions', tx);
  store.emit('positions');
  return realised;
}

export async function addInstrument(ins) {
  await insert('instruments', ins); store.emit('instruments');
}
