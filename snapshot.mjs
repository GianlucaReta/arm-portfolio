// Photo quotidienne du portefeuille (équivalent de SaveDailySnapshot dans l'Excel).
// Lancée par GitHub Actions après la mise à jour des cours. Même moteur de calcul que le site.
import * as C from './calc.js';

const URL = process.env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1';
const KEY = process.env.SUPABASE_SERVICE_KEY;
const SCHEMA = process.env.SUPABASE_SCHEMA || 'arm';
const H = { apikey: KEY, 'Content-Type': 'application/json', 'Accept-Profile': SCHEMA, 'Content-Profile': SCHEMA, ...(KEY.startsWith('eyJ') ? { Authorization: 'Bearer ' + KEY } : {}) };

async function all(table, order) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${URL}/${table}?select=*&order=${order}`, { headers: { ...H, Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`${table} : ${r.status} ${await r.text()}`);
    const rows = await r.json(); out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

const data = {
  instruments: await all('instruments', 'ticker'), prices: await all('prices', 'ticker,d'), quotes: await all('quotes', 'ticker'),
  positions: await all('positions', 'id'), transactions: await all('transactions', 'id'), history: await all('history', 'd'),
  settings: await all('settings', 'key'),
};
const mkt = C.buildMarket(data);
const asOf = C.todayISO();
// pas de photo tant que la séance du jour n'a pas de cours : week-end, jour férié, ou avant l'ouverture
const last = mkt.series.get('SX5E')?.at(-1)?.d;
if (last !== asOf) { console.log(`Pas de photo : dernière séance connue ${last}, aujourd'hui ${asOf}`); process.exit(0); }
const val = C.valuePortfolio(data, mkt, { asOf });
const risk = C.riskModel(data, mkt, val, { sims: 2000 });
const row = { ...C.snapshotRow(data, mkt, val, risk), source: 'Tâche planifiée' };
const r = await fetch(`${URL}/history?on_conflict=d`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
if (!r.ok) throw new Error('history : ' + r.status + ' ' + await r.text());
console.log(`Photo du ${asOf} : valeur ${Math.round(val.total)} EUR, exposition ${val.exposureRatio.toFixed(2)} x`);
