// ARM Portfolio Web : moteur de calcul (navigateur et Node).
// Toutes les formules suivent les hypothèses de l'Excel (onglet ASSUMPTIONS).

export const Z95 = 1.645;
export const Z99 = 2.326;
export const DAYS = 252;

// ---------- Outils ----------
export function normPdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
export function normCdf(x) {
  // Approximation de Hart (précision 1e-7), même ordre que NORM.S.DIST d'Excel
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const s = x < 0 ? -1 : 1; const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + p * z);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
  return 0.5 * (1 + s * y);
}
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
function covar(a, b) { const ma = mean(a), mb = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); }
export function todayISO(d = new Date()) { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); }
function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
function rng(seed) { // mulberry32, pour un Monte Carlo reproductible
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

// ---------- Black-Scholes ----------
export function bs(S, K, T, r, v, type) {
  const call = type === 'call';
  if (!(T > 0) || !(v > 0) || !(S > 0)) {
    const intr = Math.max(call ? S - K : K - S, 0);
    const itm = call ? S > K : S < K;
    return { price: intr, delta: itm ? (call ? 1 : -1) : 0, gamma: 0, vega: 0, theta: 0, rho: 0, d1: NaN, d2: NaN };
  }
  const sq = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * v * v) * T) / (v * sq);
  const d2 = d1 - v * sq;
  const df = Math.exp(-r * T);
  const price = call ? S * normCdf(d1) - K * df * normCdf(d2) : K * df * normCdf(-d2) - S * normCdf(-d1);
  const delta = call ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = normPdf(d1) / (S * v * sq);
  const vega = S * normPdf(d1) * sq / 100;                       // pour 1 point de volatilité
  const theta = (call ? (-S * normPdf(d1) * v / (2 * sq) - r * K * df * normCdf(d2))
                      : (-S * normPdf(d1) * v / (2 * sq) + r * K * df * normCdf(-d2))) / 365; // par jour
  const rho = (call ? K * T * df * normCdf(d2) : -K * T * df * normCdf(-d2)) / 100;
  return { price, delta, gamma, vega, theta, rho, d1, d2 };
}

// ---------- Marché ----------
export function buildMarket(data) {
  const series = new Map();
  for (const p of data.prices) {
    if (!series.has(p.ticker)) series.set(p.ticker, []);
    series.get(p.ticker).push({ d: p.d, close: +p.close, open: p.open == null ? null : +p.open, high: p.high == null ? null : +p.high, low: p.low == null ? null : +p.low });
  }
  for (const s of series.values()) s.sort((a, b) => a.d < b.d ? -1 : 1);
  const quotes = new Map(data.quotes.map(q => [q.ticker, q]));
  const inst = new Map(data.instruments.map(i => [i.ticker, i]));
  const spot = tk => {
    const q = quotes.get(tk); if (q && +q.price > 0) return +q.price;
    const s = series.get(tk); return s && s.length ? s[s.length - 1].close : null;
  };
  const prevClose = tk => { // clôture de la séance précédente, lue dans l'historique (la source oublie parfois une séance dans prev_close)
    const s = series.get(tk); if (s && s.length > 1) return s[s.length - 2].close;
    const q = quotes.get(tk); return q && q.prev_close ? +q.prev_close : null;
  };
  // Calendrier commun : dates de l'EURO STOXX 50 (comme RETURNS dans l'Excel)
  const ref = series.get('SX5E') || [...series.values()].sort((a, b) => b.length - a.length)[0] || [];
  const calendar = ref.slice(-(DAYS + 1)).map(x => x.d);
  const aligned = tk => { // cours alignés sur le calendrier, report du dernier cours connu
    const s = series.get(tk); if (!s || s.length < 30) return null;
    const out = []; let j = 0, last = null;
    for (const d of calendar) { while (j < s.length && s[j].d <= d) { last = s[j].close; j++; } out.push(last); }
    const first = out.findIndex(x => x != null); if (first < 0 || first > calendar.length * 0.4) return null;
    for (let i = 0; i < first; i++) out[i] = out[first];
    return out;
  };
  const retCache = new Map();
  const returns = tk => {
    if (retCache.has(tk)) return retCache.get(tk);
    const a = aligned(tk); let r = null;
    if (a) { r = []; for (let i = 1; i < a.length; i++) r.push(a[i] / a[i - 1] - 1); }
    retCache.set(tk, r); return r;
  };
  const fx = cur => cur === 'USD' ? (spot('EURUSD') || 1) : 1; // cours en devise / fx = EUR
  const lastUpdate = data.quotes.reduce((m, q) => (q.updated_at > m ? q.updated_at : m), '');
  return { series, quotes, inst, spot, prevClose, calendar, returns, fx, lastUpdate };
}

// ---------- Valorisation ----------
const sgn = p => (p.side === 'short' ? -1 : 1);

export function valueOption(p, S, asOf, shiftDays = 0) {
  const T = Math.max(0, (daysBetween(asOf, p.maturity) - shiftDays) / 365);
  return bs(S, +p.strike, T, +(p.rate ?? 0.025), +(p.vol ?? 0.2), p.opt_type);
}

export function settingsMap(data) {
  const m = {}; for (const s of data.settings) m[s.key] = +s.value;
  return Object.assign({ initial_capital: 1e6, hard_floor: 7e5, trailing_floor: 0.7, trailing_alert: 0.85, exposure_cap: 3,
    stop_loss: -0.3, sell_target: 0.3, early_warning: 0.25 }, m);
}

export function valuePortfolio(data, mkt, { asOf = todayISO(), spot = mkt.spot } = {}) {
  const set = settingsMap(data);
  const open = data.positions.filter(p => p.status === 'open');
  const stocks = [], options = [], futures = [];
  for (const p of open) {
    const s = sgn(p);
    if (p.kind === 'stock') {
      const last = spot(p.ticker) ?? +p.entry_price; const fx = mkt.fx(p.currency);
      const prev = mkt.prevClose(p.ticker);
      stocks.push({ ...p, last, mv: s * p.qty * last / fx, cost: s * p.qty * p.entry_price / fx,
        pnl: s * p.qty * (last - p.entry_price) / fx, ret: s * (last / p.entry_price - 1),
        dayChg: prev ? last / prev - 1 : null });
    } else if (p.kind === 'option') {
      const S = spot(p.ticker); const g = valueOption(p, S, asOf); const n = p.qty * p.mult;
      const mv = s * n * g.price;
      options.push({ ...p, spot: S, theo: g.price, d1: g.d1, d2: g.d2, delta: g.delta, gamma: g.gamma, vega: g.vega, theta: g.theta, rho: g.rho,
        T: Math.max(0, daysBetween(asOf, p.maturity) / 365), mv, pnl: mv - s * n * p.entry_price,
        posDelta: s * n * g.delta, deltaExp: s * n * g.delta * S, posGamma: s * n * g.gamma, posVega: s * n * g.vega, posTheta: s * n * g.theta });
    } else if (p.kind === 'future') {
      const last = spot(p.ticker) ?? +p.entry_price; const notional = p.qty * p.mult * last;
      futures.push({ ...p, last, notional, signedNotional: s * notional, pnl: s * (last - p.entry_price) * p.qty * p.mult,
        margin: notional * (+p.margin_rate || 0) });
    }
  }
  const sum = (a, k) => a.reduce((t, x) => t + (x[k] || 0), 0);
  const cash = set.initial_capital + data.transactions.reduce((t, x) => t + (+x.amount || 0), 0);
  const equity = sum(stocks, 'mv'), optMV = sum(options, 'mv'), futPnL = sum(futures, 'pnl'), margin = sum(futures, 'margin');
  const total = cash + equity + optMV + futPnL;
  const realised = k => data.positions.filter(p => p.kind === k).reduce((t, p) => t + (+p.realised || 0), 0);
  const ernx = stocks.filter(x => x.ticker === 'ERNX' && x.side === 'long').reduce((t, x) => t + x.mv, 0);
  const netExposure = equity + sum(futures, 'signedNotional') + sum(options, 'deltaExp') - ernx;
  const dayPnL = stocks.reduce((t, x) => t + (x.dayChg != null ? x.mv * x.dayChg / (1 + x.dayChg) : 0), 0);
  return {
    asOf, stocks, options, futures, set,
    cash, freeCash: cash - margin, margin, equity, optMV, futPnL, total, dayPnL,
    ret: total / set.initial_capital - 1, deployed: total ? equity / total : 0,
    realised: { stock: realised('stock'), option: realised('option'), future: realised('future') },
    unrealised: { stock: sum(stocks, 'pnl'), option: sum(options, 'pnl'), future: futPnL },
    optDelta: sum(options, 'posDelta'), optDeltaExp: sum(options, 'deltaExp'),
    futNotional: futures.reduce((t, x) => t + Math.abs(x.notional), 0), futNetContracts: futures.reduce((t, x) => t + (x.side === 'short' ? x.qty : -x.qty), 0),
    ernx, netExposure, exposureRatio: total ? netExposure / total : 0,
  };
}

// Portefeuille tel qu'il était à la clôture du jour d : positions, trésorerie et cours connus ce jour-là
export function portfolioAt(data, mkt, d) {
  const last = tk => { const s = mkt.series.get(tk); if (!s) return -1; let a = 0, b = s.length - 1, k = -1; while (a <= b) { const m = (a + b) >> 1; if (s[m].d <= d) { k = m; a = m + 1; } else b = m - 1; } return k; };
  const spot = tk => { const k = last(tk); return k < 0 ? null : mkt.series.get(tk)[k].close; };
  const prevClose = tk => { const k = last(tk); return k < 1 ? null : mkt.series.get(tk)[k - 1].close; };
  const m = { ...mkt, spot, prevClose, fx: cur => cur === 'USD' ? (spot('EURUSD') || 1) : 1 };
  const positions = data.positions.filter(p => p.open_date <= d).map(p => (p.status === 'closed' && p.close_date > d ? { ...p, status: 'open', realised: 0 } : p));
  const sub = { ...data, positions, transactions: data.transactions.filter(t => t.d <= d) };
  return { data: sub, mkt: m, val: valuePortfolio(sub, m, { asOf: d }) };
}

// Historique recalculé aux cours de clôture à partir du jour `from` (les lignes antérieures sont gardées telles quelles)
export function rebuildHistory(data, mkt, from, to) {
  const kept = data.history.filter(h => h.d < from); const rec = new Map(data.history.map(h => [h.d, h]));
  const days = (mkt.series.get('SX5E') || []).map(x => x.d).filter(d => d >= from && d <= to);
  return [...kept, ...days.map(d => { const { mkt: m, val } = portfolioAt(data, mkt, d);
    return { d, cash: val.cash, equity: val.equity, options: val.optMV, futures: val.futPnL, total: val.total, sx5e: m.spot('SX5E'), sxxp: m.spot('SXXP'), var99: rec.get(d)?.var99 ?? null, source: 'Clôtures' }; })];
}

// Regroupe les lignes d'actions ouvertes par titre (prix moyen pondéré)
export function groupStocks(val) {
  const m = new Map();
  for (const s of val.stocks) {
    const k = s.ticker + '|' + s.side;
    const g = m.get(k) || { ticker: s.ticker, name: s.name, side: s.side, qty: 0, costSum: 0, mv: 0, pnl: 0, last: s.last, dayChg: s.dayChg, lots: [] };
    g.qty += s.qty; g.costSum += s.qty * s.entry_price; g.mv += s.mv; g.pnl += s.pnl; g.lots.push(s);
    m.set(k, g);
  }
  return [...m.values()].map(g => ({ ...g, avg: g.costSum / g.qty, ret: (g.side === 'short' ? -1 : 1) * (g.last / (g.costSum / g.qty) - 1),
    weight: val.equity ? g.mv / val.equity : 0 })).sort((a, b) => b.mv - a.mv);
}

// ---------- Risque ----------
export function riskModel(data, mkt, val, { sims = 10000, seed = 42 } = {}) {
  const expo = new Map(), expoStocks = new Map();
  const add = (m, tk, v) => m.set(tk, (m.get(tk) || 0) + v);
  for (const s of val.stocks) { add(expo, s.ticker, s.mv); add(expoStocks, s.ticker, s.mv); }
  for (const o of val.options) add(expo, o.ticker, o.deltaExp);
  for (const f of val.futures) add(expo, f.ticker, f.signedNotional);
  const tickers = [...new Set([...expo.keys(), 'SX5E'])].filter(tk => mkt.returns(tk));
  const missing = [...expo.keys()].filter(tk => !mkt.returns(tk));
  const R = tickers.map(tk => mkt.returns(tk));
  const n = tickers.length, T = R[0] ? R[0].length : 0;
  const cov = tickers.map((_, i) => tickers.map((_, j) => covar(R[i], R[j])));
  const iM = tickers.indexOf('SX5E');
  const vol = tickers.map((_, i) => Math.sqrt(cov[i][i]));
  const beta = tickers.map((_, i) => cov[i][iM] / cov[iM][iM]);
  const corr = cov.map((row, i) => row.map((c, j) => (vol[i] * vol[j] > 0 ? c / (vol[i] * vol[j]) : (i === j ? 1 : 0))));
  const info = Object.fromEntries(tickers.map((tk, i) => [tk, { vol: vol[i] * Math.sqrt(DAYS), dvol: vol[i], beta: beta[i] }]));

  const quad = e => { let s = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) s += e[i] * cov[i][j] * e[j]; return Math.sqrt(Math.max(s, 0)); };
  const vecOf = m => tickers.map(tk => m.get(tk) || 0);
  const eS = vecOf(expoStocks), eT = vecOf(expo);
  const sigS = quad(eS), sigT = quad(eT);
  const param = sig => ({ sigma: sig, var95: Z95 * sig, var99: Z99 * sig, var99_10: Z99 * sig * Math.sqrt(10),
    es95: sig * normPdf(Z95) / 0.05, es99: sig * normPdf(Z99) / 0.01 });
  const contrib = eT.map((e, i) => { let s = 0; for (let j = 0; j < n; j++) s += cov[i][j] * eT[j]; return sigT ? Z99 * e * s / sigT : 0; });

  // Réévaluation complète : actions et futures linéaires, options repricées en Black-Scholes
  const optVal = val.options.map(o => ({ o, idx: tickers.indexOf(o.ticker), base: o.mv }));
  const linIdx = tickers.map((tk, i) => (expoStocks.get(tk) || 0) + val.futures.filter(f => f.ticker === tk).reduce((t, f) => t + f.signedNotional, 0));
  const pnlOf = r => {
    let p = 0; for (let i = 0; i < n; i++) p += linIdx[i] * r[i];
    for (const ov of optVal) {
      if (ov.idx < 0) continue; const o = ov.o;
      const g = valueOption(o, o.spot * (1 + r[ov.idx]), val.asOf, 1);
      p += sgn(o) * o.qty * o.mult * g.price - ov.base;
    }
    return p;
  };
  const tail = (pnls, a) => { const s = [...pnls].sort((x, y) => x - y); const k = Math.max(1, Math.ceil(s.length * (1 - a) - 1e-9)); // comme l'Excel : k = 1 % des scénarios arrondi au-dessus
    return { var: -s[k - 1], es: -mean(s.slice(0, k)) }; };

  const histP = []; for (let t = 0; t < T; t++) histP.push(pnlOf(R.map(r => r[t])));
  const h95 = tail(histP, 0.95), h99 = tail(histP, 0.99);

  // Monte Carlo : rendements normaux corrélés (Cholesky)
  const L = cholesky(cov); const rand = rng(seed); const mcP = [];
  for (let k = 0; k < sims; k++) {
    const z = []; for (let i = 0; i < n; i++) { const u1 = rand() || 1e-12, u2 = rand(); z.push(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)); }
    const r = []; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j <= i; j++) s += L[i][j] * z[j]; r.push(s); }
    mcP.push(pnlOf(r));
  }
  const m95 = tail(mcP, 0.95), m99 = tail(mcP, 0.99);

  const betaStocks = val.equity ? eS.reduce((t, e, i) => t + e * beta[i], 0) / val.equity : 0;
  const betaTotal = val.total ? eT.reduce((t, e, i) => t + e * beta[i], 0) / val.total : 0;
  return {
    tickers, info, corr, cov, missing, obs: T,
    stocksOnly: { ...param(sigS), annualVol: val.equity ? sigS / val.equity * Math.sqrt(DAYS) : 0, beta: betaStocks },
    total: { ...param(sigT), annualVol: val.total ? sigT / val.total * Math.sqrt(DAYS) : 0, beta: betaTotal },
    hist: { var95: h95.var, var99: h99.var, es95: h95.es, es99: h99.es, var99_10: h99.var * Math.sqrt(10), pnls: histP },
    mc: { var95: m95.var, var99: m99.var, es95: m95.es, es99: m99.es, var99_10: m99.var * Math.sqrt(10), pnls: mcP, sims },
    contrib: tickers.map((tk, i) => ({ ticker: tk, exposure: eT[i], contrib: contrib[i] })).filter(c => c.exposure).sort((a, b) => b.contrib - a.contrib),
    pnlOf,
  };
}

// ---------- Backtests ----------
// P&L simulé : positions actuelles rejouées sur les séances passées, contre une VaR EWMA (hors échantillon) et la VaR paramétrique du jour
export function simBacktest(pnls, staticVar, lambda = 0.94, burn = 20) {
  let v = 0; for (let i = 0; i < burn; i++) v += pnls[i] ** 2 / burn;
  let ewma = 0, stat = 0, n = 0; const series = [];
  for (let i = burn; i < pnls.length; i++) { const q = Z99 * Math.sqrt(v); if (pnls[i] < -q) ewma++; if (pnls[i] < -staticVar) stat++; n++; series.push({ pnl: pnls[i], ewma: q }); v = lambda * v + (1 - lambda) * pnls[i] ** 2; }
  return { n, ewma, stat, expected: n * 0.01, series, lastEwma: Z99 * Math.sqrt(v) };
}
// Zone de Bâle : probabilité cumulée d'observer x dépassements ou moins si la VaR 99 % est juste
export function baselZone(n, x) {
  let cdf = 0, c = 1; for (let k = 0; k <= x; k++) { cdf += c * Math.pow(0.01, k) * Math.pow(0.99, n - k); c = c * (n - k) / (k + 1); }
  return { cdf, zone: cdf < 0.95 ? 'ok' : cdf < 0.9999 ? 'warn' : 'bad' };
}

export function cholesky(A) {
  const n = A.length; const L = A.map(() => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) L[i][j] = Math.sqrt(Math.max(s, 1e-14)); else L[i][j] = s / L[j][j];
  }
  return L;
}

// ---------- Mandat ----------
export function mandate(data, val) {
  const s = val.set;
  const hwm = Math.max(val.total, ...data.history.map(h => +h.total || 0));
  const floor = Math.max(s.hard_floor, s.trailing_floor * hwm);
  const alertLevel = Math.max(floor, s.trailing_alert * hwm);
  let status, level;
  if (val.total <= floor) { status = 'COUPURE : fermer tout le levier'; level = 'bad'; }
  else if (val.total <= alertLevel) { status = 'ALERTE : la moitié de la poche risquée passe en ERNX'; level = 'warn'; }
  else if (val.exposureRatio > s.exposure_cap) { status = "PLAFOND D'EXPOSITION DÉPASSÉ : réduire le levier"; level = 'warn'; }
  else { status = 'OK : mandat respecté'; level = 'ok'; }
  return { hwm, floor, alertLevel, drawdown: val.total / hwm - 1, distance: val.total - floor, status, level,
    exposureRatio: val.exposureRatio, cap: s.exposure_cap };
}

export function alerts(data, mkt, val) {
  const s = val.set;
  return groupStocks(val).filter(g => g.side === 'long').map(g => {
    const ins = mkt.inst.get(g.ticker) || {};
    const stopInit = g.avg * (1 + s.stop_loss);
    const stop = Math.max(stopInit, +ins.raised_stop || 0);
    const target = g.avg * (1 + s.sell_target);
    let status = 'SANS RÈGLE', level = 'muted';
    if (ins.alert_rule) {
      if (g.last <= stop) { status = 'STOP ATTEINT'; level = 'bad'; }
      else if (g.last >= target) { status = 'OBJECTIF ATTEINT'; level = 'ok'; }
      else if (g.ret <= -s.early_warning || g.last / stop - 1 < 0.1) { status = 'PROCHE DU STOP'; level = 'warn'; }
      else if (g.ret >= s.early_warning) { status = "PROCHE DE L'OBJECTIF"; level = 'warn'; }
      else { status = 'OK'; level = 'ok'; }
    }
    return { ...g, rule: !!ins.alert_rule, stopInit, raised: ins.raised_stop, stop, target,
      distStop: 1 - stop / g.last, distTarget: target / g.last - 1, status, level };
  });
}

// ---------- Couverture ----------
export function hedge(val, risk, mkt, targetBeta = 0, underlying = 'SX5E', mult = 10) {
  const S = mkt.spot(underlying);
  const contracts = (risk.total.beta - targetBeta) * val.total / (S * mult);
  const rounded = Math.round(contracts);
  return { S, contracts, rounded, side: rounded > 0 ? 'short' : 'long',
    residualBeta: risk.total.beta - rounded * S * mult / val.total };
}

// ---------- Stress tests ----------
export const DEFAULT_STRESS = { market: -0.2, betaFloor: 1, energy: -0.15, oilServices: -0.2, semi: -0.4, slippage: -0.05, window: 10 };

export function stress(data, mkt, val, risk, mand, p = DEFAULT_STRESS) {
  const sleeve = tk => (mkt.inst.get(tk) || {}).sleeve || (tk === 'SX5E' ? 'INDICE' : 'AUTRE');
  const beta = tk => (risk.info[tk] ? risk.info[tk].beta : 1);
  const stopOf = new Map(alerts(data, mkt, val).filter(a => a.rule).map(a => [a.ticker, a.stop]));
  const scen = [
    { key: 'crash', name: 'Krach corrélé', desc: `Indice ${pct(p.market)}, bêta plancher ${p.betaFloor}`,
      shock: tk => sleeve(tk) === 'MONETAIRE' ? 0 : p.market * Math.max(beta(tk), p.betaFloor) },
    { key: 'energy', name: 'Choc pétrolier', desc: `Majors ${pct(p.energy)}, parapétrolier ${pct(p.oilServices)}`,
      shock: tk => sleeve(tk) === 'ENERGIE' ? p.energy : sleeve(tk) === 'PARAPETROLIER' ? p.oilServices : 0 },
    { key: 'semi', name: 'Avertissement semi-conducteurs', desc: `Poche SEMI ${pct(p.semi)}`,
      shock: tk => sleeve(tk) === 'SEMI' ? p.semi : 0 },
    { key: 'stops', name: 'Stops déclenchés', desc: `Vente au stop avec un glissement de ${pct(p.slippage)}`,
      shock: tk => { const st = stopOf.get(tk); const last = mkt.spot(tk); return st && last ? st * (1 + p.slippage) / last - 1 : 0; } },
  ];
  const rows = scen.map(sc => {
    let eq = 0, opt = 0, fut = 0; const lines = [];
    for (const s of val.stocks) { const d = s.mv * sc.shock(s.ticker); eq += d; }
    for (const o of val.options) { const g = valueOption(o, o.spot * (1 + sc.shock(o.ticker)), val.asOf); const d = sgn(o) * o.qty * o.mult * g.price - o.mv; opt += d; lines.push({ o, d }); }
    for (const f of val.futures) fut += f.signedNotional * sc.shock(f.ticker);
    const pnl = eq + opt + fut; const after = val.total + pnl;
    return { ...sc, eq, opt, fut, pnl, pctValue: pnl / val.total, after, ret: after / val.set.initial_capital - 1,
      dd: after / mand.hwm - 1, distFloor: after - mand.floor, optLines: lines };
  });
  // Pire période historique, expositions actuelles (approximation linéaire, delta des options)
  const pn = risk.hist.pnls.map((_, t) => {
    let s = 0; risk.tickers.forEach((tk, i) => { const r = mkt.returns(tk); const e = risk.contrib.find(c => c.ticker === tk); if (e) s += e.exposure * r[t]; }); return s; });
  let worst = 0, wEnd = 0;
  for (let t = p.window - 1; t < pn.length; t++) { let s = 0; for (let k = t - p.window + 1; k <= t; k++) s += pn[k]; if (s < worst) { worst = s; wEnd = t; } }
  const after = val.total + worst;
  rows.push({ key: 'hist', name: `Pire période de ${p.window} jours`, desc: `Fenêtre terminée le ${(mkt.calendar[wEnd + 1] || '').split('-').reverse().join('/')}`,
    eq: worst, opt: 0, fut: 0, pnl: worst, pctValue: worst / val.total, after, ret: after / val.set.initial_capital - 1, dd: after / mand.hwm - 1, distFloor: after - mand.floor, optLines: [] });
  return rows;
}
const pct = x => (x * 100).toFixed(0).replace('.', ',').replace('-', '−') + ' %';

// ---------- Optimisation variance minimale ----------
export function minVariance(mkt, tickers, lo = 0.05, hi = 0.2, iters = 4000) {
  tickers = tickers.filter(tk => mkt.returns(tk)); // un titre sans historique est ignoré
  const R = tickers.map(tk => mkt.returns(tk)); const n = R.length;
  if (n === 0 || lo * n > 1 || hi * n < 1) return null;
  const C = R.map(a => R.map(b => covar(a, b)));
  const proj = v => { let a = -1, b = 1; for (let k = 0; k < 80; k++) { const m = (a + b) / 2; const s = v.reduce((t, x) => t + Math.min(hi, Math.max(lo, x - m)), 0); if (s > 1) a = m; else b = m; }
    const m = (a + b) / 2; return v.map(x => Math.min(hi, Math.max(lo, x - m))); };
  let w = proj(new Array(n).fill(1 / n));
  const tr = C.reduce((t, r, i) => t + r[i], 0); const eta = 0.5 / tr;
  for (let it = 0; it < iters; it++) { const g = C.map(r => r.reduce((t, c, j) => t + c * w[j], 0)); w = proj(w.map((x, i) => x - eta * g[i])); }
  const v = Math.sqrt(w.reduce((t, wi, i) => t + wi * C[i].reduce((s, c, j) => s + c * w[j], 0), 0) * DAYS);
  return { weights: tickers.map((tk, i) => ({ ticker: tk, w: w[i] })), vol: v };
}

// ---------- Photo quotidienne (onglet HISTORY) ----------
export function snapshotRow(data, mkt, val, risk) {
  return { d: val.asOf, cash: val.cash, equity: val.equity, options: val.optMV, futures: val.futPnL, total: val.total,
    sx5e: mkt.spot('SX5E'), sxxp: mkt.spot('SXXP'), var99: risk ? risk.total.var99 : null, source: 'Web' };
}
