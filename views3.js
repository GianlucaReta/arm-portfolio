// ARM Portfolio Web : passer un ordre, clôturer, textes modifiables, hypothèses et contrôle
import * as C from './calc.js?v=33';
import { LANG, tr } from './i18n.js?v=33';
import { store, openPosition, closePosition, logTrade, addInstrument, upsert } from './data.js?v=33';
import { $, $$, S, compute, toast, esc, fmt, eur, pct, sgnEur, tone, frDate, frDateTime, kv, card } from './ui.js?v=33';
import { header, params, rerender, openModal, switchView } from './app.js?v=33';
import { setPosTab } from './views1.js?v=33';

export function closeModal(id) {
  const { val, mkt } = S;
  const p = [...val.stocks, ...val.options, ...val.futures].find(x => x.id === id);
  const px = p.kind === 'option' ? p.theo : p.last;
  const unit = p.kind === 'stock' ? 'actions' : 'contrats';
  const m = openModal(`<div class="box"><h2>Clôturer ${esc(p.ticker)}${p.kind === 'option' ? ` ${p.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(p.strike)}` : ''}</h2>
  <p class="muted" style="margin:0 0 14px">Position ${p.side === 'long' ? 'longue' : 'courte'} de ${fmt(p.qty)} ${unit}, entrée à ${fmt(p.entry_price, 2)}</p>
  <div class="form">
    <label class="f">Quantité à clôturer<input id="cq" type="number" min="1" max="${p.qty}" step="any" value="${p.qty}"></label>
    <label class="f">Prix de sortie<input id="cp" type="number" step="any" value="${+px.toFixed(4)}"></label>
    <label class="f">Date<input id="cd" type="date" value="${C.todayISO()}"></label>
    <label class="f">Résultat estimé<input id="cr" disabled></label>
    <label class="f full">Justification<textarea id="cj" placeholder="Pourquoi cette clôture ?"></textarea></label>
  </div>
  <div class="actions"><button class="btn" id="cx">Annuler</button><button class="btn primary" id="ok">Confirmer la clôture</button></div></div>`);
  const s = p.side === 'short' ? -1 : 1; const mult = p.kind === 'stock' ? 1 / mkt.fx(p.currency) : p.mult;
  const upd = () => { const q = +$('#cq', m).value, c = +$('#cp', m).value; $('#cr', m).value = sgnEur(s * (c - p.entry_price) * q * mult, 2); };
  m.oninput = upd; upd();
  $('#cx', m).onclick = () => m.remove();
  $('#ok', m).onclick = async () => {
    const q = +$('#cq', m).value, c = +$('#cp', m).value;
    if (!(q > 0 && q <= p.qty + 1e-9) || !(c >= 0)) return toast('Quantité ou prix invalide');
    if (!$('#cj', m).value.trim()) return toast('Justification requise');
    try {
      const orig = store.data.positions.find(x => x.id === id);
      const r = await closePosition(orig, q, c, $('#cd', m).value, $('#cj', m).value.trim(), mkt.fx(p.currency));
      m.remove(); toast(`Position clôturée, résultat ${sgnEur(r, 2)}`);
    } catch (e) { toast('Erreur : ' + e.message); }
  };
}

// ================= Passer un ordre =================
let orderTab = 'stock';
function thirdFriday(y, m) { const d = new Date(Date.UTC(y, m, 1)); const off = (5 - d.getUTCDay() + 7) % 7; return new Date(Date.UTC(y, m, 1 + off + 14)).toISOString().slice(0, 10); }
function nextExpiry() { const n = new Date(); let tf = thirdFriday(n.getFullYear(), n.getMonth()); if (tf <= C.todayISO()) { const d = new Date(n.getFullYear(), n.getMonth() + 1, 1); tf = thirdFriday(d.getFullYear(), d.getMonth()); } return tf; }

export function viewOrder(el) {
  if (!S.live) { el.innerHTML = header('Passer un ordre') + '<div class="card"><div class="empty"><p>Le projet rendu est figé au 18/12/2026 : on ne peut plus y passer d\'ordre.</p><button class="btn primary" id="tolive" type="button">Ouvrir le suivi en direct</button></div></div>'; $('#tolive').onclick = () => switchView('live'); return; }
  const { mkt, data, risk } = S;
  const can = store.member;
  const tradable = data.instruments.filter(i => ['stock', 'etf'].includes(i.kind) && i.selected !== false).sort((a, b) => a.ticker.localeCompare(b.ticker));
  const underl = data.instruments.filter(i => ['stock', 'etf', 'index'].includes(i.kind) && i.selected !== false && mkt.spot(i.ticker)).sort((a, b) => (b.kind === 'index') - (a.kind === 'index') || a.ticker.localeCompare(b.ticker));
  const opt = (list, sel) => list.map(i => `<option value="${esc(i.ticker)}" ${i.ticker === sel ? 'selected' : ''}>${esc(i.ticker)}, ${esc(i.name)}${mkt.spot(i.ticker) ? ' (' + fmt(mkt.spot(i.ticker), 2) + ')' : ''}</option>`).join('');
  const today = C.todayISO();
  const pTk = params().get('tk'), pSide = params().get('side');
  if (pTk && orderTab !== 'stock') orderTab = 'stock';
  const forms = {
    stock: `<div class="form">
      <div class="sides full"><button type="button" class="side-btn buy ${pSide !== 'sell' ? 'on' : ''}" data-side="long">Acheter</button><button type="button" class="side-btn sell ${pSide === 'sell' ? 'on' : ''}" data-side="sell">Vendre</button><input type="hidden" name="side" value="${pSide === 'sell' ? 'sell' : 'long'}"></div>
      <label class="f full">Titre<select name="ticker">${opt(tradable, pTk && tradable.some(i => i.ticker === pTk) ? pTk : 'TTE')}</select></label>
      <label class="f">Date<input name="date" type="date" value="${today}"></label>
      <label class="f">Quantité<input name="qty" type="number" min="1" step="1" value="100"></label>
      <label class="f">ou montant visé <small>(en €, calcule la quantité)</small><input name="amount" type="number" step="1000" placeholder="ex : 50000"></label>
      <label class="f">Prix d'exécution <small>(dernier cours par défaut)</small><input name="price" type="number" step="any"></label>
      <label class="f full">Justification<textarea name="reason" placeholder="Pourquoi ce trade ?"></textarea></label></div>`,
    option: `<div class="form">
      <label class="f full">Sous-jacent<select name="ticker">${opt(underl, 'SX5E')}</select></label>
      <label class="f">Type<select name="opt_type"><option value="call">Call</option><option value="put">Put</option></select></label>
      <label class="f">Sens<select name="side"><option value="long">Achat</option><option value="short">Vente</option></select></label>
      <label class="f">Strike<input name="strike" type="number" step="any"></label>
      <label class="f">Échéance<input name="maturity" type="date" value="${nextExpiry()}"></label>
      <label class="f">Contrats<input name="qty" type="number" min="1" step="1" value="10"></label>
      <label class="f">Taille du contrat<input name="mult" type="number" step="1"></label>
      <label class="f">Volatilité <small>(historique annualisée par défaut)</small><input name="vol" type="number" step="0.001"></label>
      <label class="f">Taux sans risque<input name="rate" type="number" step="0.001" value="0.025"></label>
      <label class="f">Prime par titre <small>(Black-Scholes par défaut)</small><input name="price" type="number" step="any"></label>
      <label class="f">Date<input name="date" type="date" value="${today}"></label>
      <label class="f full">Justification<textarea name="reason" placeholder="Pourquoi ce trade ?"></textarea></label></div>`,
    future: `<div class="form">
      <label class="f full">Sous-jacent <small>(FESX sur EURO STOXX 50 par défaut)</small><select name="ticker">${opt(underl, 'SX5E')}</select></label>
      <label class="f">Nom du contrat<input name="name" value="EURO STOXX 50 Future (FESX)"></label>
      <label class="f">Sens<select name="side"><option value="long">Acheteur</option><option value="short">Vendeur</option></select></label>
      <label class="f">Contrats<input name="qty" type="number" min="1" step="1" value="5"></label>
      <label class="f">Multiplicateur<input name="mult" type="number" value="10"></label>
      <label class="f">Prix <small>(niveau du sous-jacent par défaut)</small><input name="price" type="number" step="any"></label>
      <label class="f">Taux de marge initiale<input name="margin_rate" type="number" step="0.01" value="0.09"></label>
      <label class="f">Échéance<input name="maturity" type="date" value="${nextExpiry()}"></label>
      <label class="f">Date<input name="date" type="date" value="${today}"></label>
      <label class="f full">Justification<textarea name="reason" placeholder="Pourquoi ce trade ?"></textarea></label></div>`,
    new: `<p class="prose">Ajoute un titre au vivier. Ses cours (un an d'historique) arrivent au prochain passage de la mise à jour automatique, en général sous 10 minutes en séance (du lundi au vendredi, 8h à 18h45). Le soir ou le week-end, il faut la lancer à la main sur <a href="https://github.com/GianlucaReta/arm-portfolio/actions/workflows/prices.yml" target="_blank" rel="noopener">GitHub (Actions, Run workflow)</a>. Les titres déjà présents dans la liste n'ont besoin de rien. Le symbole se trouve sur Yahoo Finance : .PA pour Paris, .DE pour Xetra, .AS pour Amsterdam, .MI pour Milan.</p>
      <div class="form">
      <label class="f">Code interne<input name="ticker" placeholder="ex : AIR…" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></label>
      <label class="f">Nom<input name="name" placeholder="ex : Airbus…" autocomplete="off"></label>
      <label class="f">Symbole Yahoo<input name="yahoo" placeholder="ex : AIR.PA…" autocomplete="off" spellcheck="false"></label>
      <label class="f">Devise<select name="currency"><option>EUR</option><option>USD</option></select></label>
      <label class="f">Poche (stress tests)<select name="sleeve"><option value="RISQUEE">RISQUEE</option><option>ENERGIE</option><option>PARAPETROLIER</option><option>SEMI</option><option>MONETAIRE</option><option value="">Aucune</option></select></label>
      <label class="f">Type<select name="kind"><option value="stock">Action</option><option value="etf">ETF</option></select></label>
      <label class="check full"><input type="checkbox" name="alert_rule" checked> Appliquer la règle stop-loss / objectif</label></div>`,
  };
  el.innerHTML = header('Passer un ordre', 'Chaque ordre crée la position et sa ligne dans le journal des transactions') + `
  ${!can ? `<div class="banner">${store.user ? 'Ce compte n\'est pas dans la liste des membres du groupe.' : 'Connecte-toi avec un compte du groupe pour passer des ordres. La simulation ci-dessous reste accessible.'}</div>` : ''}
  <div style="margin-bottom:14px" class="seg" id="otabs">${[['stock', 'Action'], ['option', 'Option'], ['future', 'Future'], ['new', 'Nouveau titre']].map(([k, l]) => `<button data-k="${k}" class="${k === orderTab ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="grid g2">
    <div class="card"><form id="of" autocomplete="off">${forms[orderTab]}</form></div>
    <div class="card"><header><h2>${orderTab === 'new' ? 'Vérification' : 'Impact avant validation'}</h2><p>${orderTab === 'new' ? '' : 'simulation, rien n\'est enregistré'}</p></header><div id="prev"></div>
      <div class="notes" id="checks"></div>
      <label class="check" id="ackl" style="display:none"><input type="checkbox" id="ack"> Je confirme malgré l'avertissement du mandat</label>
      <div id="recap"></div><div style="margin-top:14px;display:flex;gap:8px"><button class="btn primary big" id="go" ${can ? '' : 'disabled'}>${orderTab === 'new' ? 'Ajouter le titre' : 'Vérifier l\'ordre'}</button></div></div>
  </div>`;
  $$('#otabs button').forEach(b => b.onclick = () => { orderTab = b.dataset.k; if (location.hash.includes('?')) location.hash = '#/ordre'; else rerender(); });
  const f = $('#of');
  const g = n => f.elements[n];
  let touched = {};
  $$('.side-btn', f).forEach(b => b.onclick = () => { $$('.side-btn', f).forEach(x => x.classList.toggle('on', x === b)); g('side').value = b.dataset.side; refresh(); });
  f.addEventListener('input', e => { touched[e.target.name] = true; if (e.target.name === 'ticker') { touched = { ticker: true }; prefill(); } if (e.target.name === 'amount') touched.qty = false; refresh(); });

  function prefill() {
    if (orderTab === 'new') return;
    const tk = g('ticker').value; const sp = mkt.spot(tk);
    if (orderTab === 'stock' && g('price')) g('price').value = sp ? +sp.toFixed(4) : '';
    if (orderTab === 'future') g('price').value = sp ? +sp.toFixed(2) : '';
    if (orderTab === 'option') {
      const idx = mkt.inst.get(tk)?.kind === 'index';
      g('strike').value = sp ? (idx ? Math.round(sp / 50) * 50 : +(Math.round(sp * (sp > 100 ? 1 : sp > 20 ? 2 : 10)) / (sp > 100 ? 1 : sp > 20 ? 2 : 10)).toFixed(2)) : '';
      g('mult').value = idx ? 10 : 100;
      const r = mkt.returns(tk); let v = 0.25;
      if (r) { const m = r.reduce((a, b) => a + b, 0) / r.length; v = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * C.DAYS); }
      g('vol').value = v.toFixed(4);
    }
  }

  function build() {
    const tk = g('ticker').value.trim();
    const ins = mkt.inst.get(tk) || {};
    if (orderTab === 'stock') {
      const price = +g('price').value;
      if (g('amount').value && !touched.qty) g('qty').value = Math.floor(+g('amount').value / price) || 0;
      const held = S.val.stocks.filter(x => x.ticker === tk && x.side === 'long').reduce((t, x) => t + x.qty, 0);
      const want = g('side').value; const side = want === 'sell' ? (held > 0 ? 'sell' : 'short') : 'long';
      return { kind: 'stock', ticker: tk, name: ins.name || tk, side, held, qty: +g('qty').value, entry_price: price, open_date: g('date').value, mult: 1, currency: ins.currency || 'EUR', reason: g('reason').value.trim() };
    }
    if (orderTab === 'option') {
      const p = { kind: 'option', ticker: tk, name: ins.name || tk, side: g('side').value, qty: +g('qty').value, mult: +g('mult').value, opt_type: g('opt_type').value, strike: +g('strike').value, maturity: g('maturity').value, vol: +g('vol').value, rate: +g('rate').value, open_date: g('date').value, currency: 'EUR', reason: g('reason').value.trim() };
      const th = C.valueOption(p, mkt.spot(tk), p.open_date);
      if (!touched.price) g('price').value = th.price.toFixed(4);
      p.entry_price = +g('price').value; p._greeks = th; return p;
    }
    if (orderTab === 'future') return { kind: 'future', ticker: tk, name: g('name').value.trim() || 'Future ' + tk, side: g('side').value, qty: +g('qty').value, mult: +g('mult').value, entry_price: +g('price').value, margin_rate: +g('margin_rate').value, maturity: g('maturity').value, open_date: g('date').value, currency: 'EUR', reason: g('reason').value.trim() };
  }

  let current = null;
  function refresh() {
    const checks = [];
    if (orderTab === 'new') {
      const tk = g('ticker').value.trim().toUpperCase();
      if (!tk || !g('name').value.trim() || !g('yahoo').value.trim()) checks.push(['warn', 'Renseigne le code, le nom et le symbole Yahoo.']);
      else if (mkt.inst.has(tk)) checks.push(['bad', 'Ce code existe déjà dans le vivier.']);
      else checks.push(['ok', `${tk} sera ajouté avec le symbole ${g('yahoo').value.trim()}.`]);
      $('#prev').innerHTML = ''; showChecks(checks); return;
    }
    const p = build(); current = p;
    if (!(p.qty > 0) || !(p.entry_price >= 0) || !p.ticker) { $('#prev').innerHTML = '<div class="empty">Complète le formulaire.</div>'; showChecks([]); return; }
    // simulation : on ajoute la position et son flux de trésorerie à une copie des données
    $('#recap').innerHTML = ''; $('#go').textContent = orderTab === 'new' ? 'Ajouter le titre' : 'Vérifier l\'ordre'; $('#go').dataset.step = '';
    const s = p.side === 'short' || p.side === 'sell' ? -1 : 1; const fx = mkt.fx(p.currency);
    const flow = p.kind === 'stock' ? -s * p.qty * p.entry_price / fx : p.kind === 'option' ? -s * p.qty * p.mult * p.entry_price : 0;
    const sim = { ...S.data, positions: [...S.data.positions, { ...p, side: s < 0 ? 'short' : 'long', id: -1, status: 'open' }], transactions: [...S.data.transactions, { amount: flow }] };
    const v1 = C.valuePortfolio(sim, mkt); const r1 = C.riskModel(sim, mkt, v1, { sims: 0 });
    const v0 = S.val, r0 = S.risk;
    const m1 = C.mandate(sim, v1); const crash0 = C.stress(S.data, mkt, v0, r0, S.mand)[0].pnl, crash1 = C.stress(sim, mkt, v1, r1, m1)[0].pnl;
    const row = (l, a, b, f2 = eur) => `<div>${l}</div><div>${f2(a)} <span class="muted">→</span> <b>${f2(b)}</b></div>`;
    let extra = '';
    if (p.kind === 'option') { const gk = p._greeks; extra = `<div>Prix théorique Black-Scholes</div><div>${fmt(gk.price, 4)}</div><div>Delta / Gamma / Vega</div><div>${fmt(gk.delta, 3)} / ${fmt(gk.gamma, 4)} / ${fmt(gk.vega, 3)}</div>`; }
    if (p.kind === 'future') extra = `<div>Notionnel</div><div>${eur(p.qty * p.mult * p.entry_price)}</div><div>Marge initiale bloquée</div><div>${eur(p.qty * p.mult * p.entry_price * p.margin_rate)}</div>`;
    $('#prev').innerHTML = `<div class="kv">
      <div class="strong">Flux de trésorerie</div><div class="strong ${tone(flow)}">${sgnEur(flow, 2)}</div>${extra}
      ${row('Trésorerie disponible', v0.freeCash, v1.freeCash)}
      ${row('Exposition / valeur', v0.exposureRatio, v1.exposureRatio, x => fmt(x, 2) + ' x')}
      ${row('Bêta total', r0.total.beta, r1.total.beta, x => fmt(x, 2))}
      ${row('VaR 99 % 1 jour (paramétrique)', r0.total.var99, r1.total.var99)}
      ${row('Volatilité annuelle totale', r0.total.annualVol, r1.total.annualVol, x => pct(x))}
      ${row('Perte en krach corrélé (stress)', crash0, crash1, x => sgnEur(x))}
      ${row('Marge avant coupure', v0.total - S.mand.floor, v1.total - m1.floor)}</div>`;
    // contrôles du mandat
    const set = v0.set;
    if (p.kind === 'stock' && p.side === 'short') checks.push(['bad', "Tu ne détiens pas ce titre : ce serait une vente à découvert, interdite par le mandat."]);
    if (p.kind === 'stock' && p.side === 'sell' && p.qty > p.held) checks.push(['bad', `Tu ne détiens que ${fmt(p.held)} titres ${p.ticker}.`]);
    if (p.kind === 'stock' && p.side === 'sell' && p.qty <= p.held) {
      let left = p.qty, res = 0;
      for (const lot of store.data.positions.filter(x => x.status === 'open' && x.kind === 'stock' && x.ticker === p.ticker && x.side === 'long').sort((a, b) => (a.open_date || '').localeCompare(b.open_date || '') || a.id - b.id)) { if (left <= 0) break; const q = Math.min(left, lot.qty); res += (p.entry_price - lot.entry_price) * q / fx; left -= q; }
      checks.push(['ok', `Vente de ${fmt(p.qty)} titres sur ${fmt(p.held)} détenus (lots les plus anciens d'abord), résultat estimé ${sgnEur(res)}.`]); }
    if (p.kind === 'stock' && p.side === 'long') {
      const g0 = C.groupStocks(v0).find(x => x.ticker === p.ticker && x.side === 'long');
      if (g0 && g0.last < g0.avg) checks.push(['bad', `Moyenne à la baisse : ${p.ticker} est en perte (${pct(g0.ret, 1)}), le mandat interdit de renforcer.`]);
    }
    if (p.kind === 'option' && p.side === 'short') {
      if (p.opt_type === 'call') { const held = v0.stocks.filter(x => x.ticker === p.ticker && x.side === 'long').reduce((t, x) => t + x.qty, 0);
        if (held < p.qty * p.mult) checks.push(['bad', `Vente de call non couverte : ${fmt(held)} titres détenus pour ${fmt(p.qty * p.mult)} vendus.`]); }
      else if (v1.freeCash < p.strike * p.qty * p.mult) checks.push(['bad', `Put vendu non couvert par la trésorerie (il faudrait ${eur(p.strike * p.qty * p.mult)}).`]);
    }
    if (v1.freeCash < 0) checks.push(['bad', 'Trésorerie insuffisante après l\'ordre.']);
    if (v1.exposureRatio > set.exposure_cap) checks.push(v1.exposureRatio < v0.exposureRatio - 1e-6 ? ['ok', `L'exposition reste au-dessus du plafond de ${fmt(set.exposure_cap, 1)} x, mais cet ordre la réduit.`] : ['warn', `L'exposition dépasserait le plafond de ${fmt(set.exposure_cap, 1)} x.`]);
    if (!p.reason) checks.push(['warn', 'Justification requise : elle est consignée au journal des transactions.']);
    if (!checks.some(c => c[0] !== 'ok') && !checks.length) checks.push(['ok', 'Ordre conforme au mandat.']);
    else if (!checks.some(c => c[0] !== 'ok')) checks.push(['ok', 'Ordre conforme au mandat.']);
    showChecks(checks);
  }
  function showChecks(cs) {
    $('#checks').innerHTML = cs.map(([l, m]) => `<div class="note ${l}">${esc(m)}</div>`).join('');
    const bad = cs.some(c => c[0] === 'bad') && orderTab !== 'new';
    $('#ackl').style.display = bad ? 'flex' : 'none';
    $('#go').dataset.blocked = (cs.some(c => c[0] === 'bad') && orderTab === 'new') ? '1' : '';
    $('#go').dataset.needAck = bad ? '1' : '';
  }
  $('#go').onclick = async () => {
    const btn = $('#go');
    if (btn.dataset.blocked) return toast('Corrige le formulaire');
    if (btn.dataset.needAck && !$('#ack').checked) return toast('Coche la confirmation pour passer outre le mandat');
    try {
      if (orderTab === 'new') {
        const tk = g('ticker').value.trim().toUpperCase();
        if (!tk || !g('yahoo').value.trim()) return toast('Code et symbole requis');
        await addInstrument({ ticker: tk, name: g('name').value.trim(), yahoo: g('yahoo').value.trim(), currency: g('currency').value, kind: g('kind').value, sleeve: g('sleeve').value || null, alert_rule: g('alert_rule').checked, selected: true });
        toast(`${tk} ajouté au vivier`); compute(); rerender(); return;
      }
      const p = current; if (!p || !(p.qty > 0)) return toast('Ordre incomplet');
      if (!p.reason) return toast('Justification requise');
      if (btn.dataset.step !== 'recap') {
        const verb = p.kind === 'stock' ? { long: 'Achat', sell: 'Vente', short: 'Vente à découvert' }[p.side] : (p.side === 'long' ? 'Achat' : 'Vente');
        const unit = p.kind === 'stock' ? 'titres' : 'contrats'; const amt = p.kind === 'future' ? p.qty * p.mult * p.entry_price : p.qty * (p.kind === 'option' ? p.mult : 1) * p.entry_price / mkt.fx(p.currency);
        const what = p.kind === 'option' ? `${p.opt_type === 'call' ? 'Call' : 'Put'} ${p.ticker} ${fmt(p.strike)}` : p.kind === 'future' ? p.name : p.name;
        $('#recap').innerHTML = `<div class="recap"><div class="eyebrow">Récapitulatif</div><div class="line">${verb} de ${fmt(p.qty)} ${unit} ${esc(what)} à ${fmt(p.entry_price, 2)}, soit ${eur(amt, 2)}</div><div class="sub">Exécution au cours affiché, le ${frDate(p.open_date)}. ${p.kind === 'future' ? 'Aucun flux de trésorerie à l\'ouverture, marge bloquée.' : ''}</div><button class="btn ghost" id="back">Modifier</button></div>`;
        $('#back').onclick = () => { $('#recap').innerHTML = ''; btn.dataset.step = ''; btn.textContent = 'Vérifier l\'ordre'; };
        btn.dataset.step = 'recap'; btn.textContent = 'Confirmer l\'ordre'; return;
      }
      const { _greeks, held, ...row } = p;
      btn.disabled = true;
      if (p.kind === 'stock' && p.side === 'sell') {
        let left = p.qty;
        const lots = store.data.positions.filter(x => x.status === 'open' && x.kind === 'stock' && x.ticker === p.ticker && x.side === 'long').sort((a, b) => (a.open_date || '').localeCompare(b.open_date || '') || a.id - b.id);
        const parts = [];
        for (const lot of lots) { if (left <= 1e-9) break; const q = Math.min(left, lot.qty); parts.push(await closePosition(lot, q, p.entry_price, p.open_date, p.reason, mkt.fx(p.currency), false)); left -= q; }
        const res = await logTrade(parts);
        toast(`Vente enregistrée, résultat ${sgnEur(res, 2)}`); location.hash = '#/positions'; setPosTab('closed'); return;
      }
      await openPosition(row, mkt.fx(p.currency));
      toast('Ordre enregistré'); location.hash = '#/positions'; setPosTab(p.kind);
    } catch (e) { toast('Erreur : ' + e.message); btn.disabled = false; }
  };
  prefill(); refresh();
}

// ================= Hypothèses =================
export function viewAssumptions(el) {
  const sec = (t, items) => `<div class="card"><header><h2>${t}</h2></header><div class="kv txt">${items.map(([a, b]) => `<div>${a}</div><div>${b}</div>`).join('')}</div></div>`;
  const can = store.member, note = S.data.notes?.find(n => n.key === nk('hypotheses'));
  if (note && !editing.hypotheses) {
    el.innerHTML = header('Hypothèses de modélisation', 'Reprises de l\'onglet ASSUMPTIONS, adaptées à la version web', can ? '<button class="btn" data-edit="hypotheses">Modifier</button>' : '') + `<div class="grid g2">${parseHyp(note.body).map(([t, it]) => sec(t, it.map(([a, b]) => [esc(a), esc(b)]))).join('')}</div>${noteMeta(note)}`;
    bindNote('hypotheses'); return;
  }
  if (editing.hypotheses) { el.innerHTML = header('Hypothèses de modélisation', 'Modification en cours') + `<div class="card">${noteEditor('hypotheses', note ? note.body : hypText())}</div>`; bindNote('hypotheses'); return; }
  el.innerHTML = header('Hypothèses de modélisation', 'Reprises de l\'onglet ASSUMPTIONS, adaptées à la version web', can ? '<button class="btn" data-edit="hypotheses">Modifier</button>' : '') + `
  ${recon()}<div class="grid g2">
  ${sec('Données de marché', [['Source', "Yahoo Finance via une tâche GitHub planifiée (cours retardés d'environ 15 minutes)"], ['Projet rendu', "Clôtures du 18/12/2026, celles de l'Excel, figées dans un fichier : cette vue ne dépend plus d'aucun service"], ['Suivi en direct', 'Cours rafraîchis plusieurs fois par heure en séance, du lundi au vendredi'], ['Profondeur', 'Un an glissant, environ 250 séances'], ['Nature des prix', 'Cours de clôture, hors dividendes'], ['Alignement', "Calendrier de l'EURO STOXX 50, dernier cours connu reporté si un titre n'a pas coté"], ['STOXX 600', "Suivi via l'ETF iShares EXSA (Xetra), comme dans l'Excel"]])}
  ${sec('Risque de marché', [['Jours par an', '252'], ['Volatilité', 'Écart-type des rendements quotidiens, annualisé par racine de 252'], ['Bêta', "Covariance du titre avec l'EURO STOXX 50 divisée par la variance de l'indice"], ['Exposition', 'Actions en valeur de marché, options en équivalent delta, futures en notionnel signé'], ['Exposition / valeur', "Hors ERNX, qui est la poche monétaire"]])}
  ${sec('VaR et Expected Shortfall', [['Paramétrique', 'Rendements normaux, coefficients du cours 1,645 et 2,326, options au delta'], ['Historique', '252 scénarios réels, options réévaluées en Black-Scholes'], ['Monte Carlo', '10 000 tirages normaux corrélés (Cholesky), options réévaluées'], ['10 jours', 'VaR 1 jour multipliée par racine de 10'], ['Expected Shortfall', "Formule exacte de la loi normale en paramétrique (l'Excel utilisait 1,15 fois la VaR), moyenne de la queue en historique et Monte Carlo"]])}
  ${sec('Dérivés', [['Options', 'Black-Scholes européen, sans dividendes, volatilité historique du sous-jacent, prime égale au prix théorique'], ['Maturité', 'Jours calendaires restants divisés par 365'], ['Futures', "Prix approximé par le niveau du sous-jacent, marge initiale de 9 % immobilisée, P&L latent suivi, flux de trésorerie à la clôture"], ['Couverture', '(bêta actuel moins bêta cible) fois valeur, divisé par indice fois multiplicateur, arrondi au contrat']])}
  ${sec('Trésorerie et journal', [['Trésorerie', 'Capital initial plus la somme des flux du journal des transactions'], ['Clôture partielle', "La partie vendue devient une ligne clôturée, le reste reste ouvert"], ['Devises', 'Titres en dollars convertis au dernier EUR/USD']])}
  ${sec('Droits', [['Lecture', 'Ouverte à tous, sans compte'], ['Écriture', 'Réservée aux comptes du groupe, contrôlée par la base (règles RLS de Supabase)'], ['Photo quotidienne', "Enregistrée par la tâche planifiée, puis recalculée aux cours de clôture à l'affichage"]])}
  </div>`;
  bindNote('hypotheses');
}

// ---------- Contrôle : le site contre l'Excel remis ----------
function recon() {
  const x = S.data.excel; if (S.live || !x) return ''; const { val, risk, mand } = S; const st = Object.fromEntries(C.stress(S.data, S.mkt, val, risk, mand).map(s => [s.key, s.pnl]));
  const rows = [['Valeur du portefeuille', val.total, x.value, eur], ['Plus haut historique', mand.hwm, x.hwm, eur], ['Plancher du mandat', mand.floor, x.floor, eur], ['Exposition / valeur', val.exposureRatio, x.expo, v => fmt(v, 2) + ' x'], ['Choc pétrolier', st.energy, x.energy, eur], ['Choc semi-conducteurs', st.semi, x.semi, eur], ['Stops déclenchés', st.stops, x.stops, eur], ['Krach corrélé', st.crash, x.crash, eur], ['VaR 99 % paramétrique', risk.total.var99, x.varParam, eur], ['VaR 99 % historique', risk.hist.var99, x.varHist, eur], ['VaR 99 % Monte Carlo', risk.mc.var99, x.varMC, eur]];
  return card("Contrôle : le site contre l'Excel", 'deux moteurs de calcul séparés, le même portefeuille au 18/12/2026', `<div class="tbl"><table><thead><tr><th>Mesure</th><th class="n">Site</th><th class="n">Excel</th><th class="n">Écart</th></tr></thead><tbody>${rows.map(([l, a, b, f]) => { const d = a / b - 1; return `<tr><td>${l}</td><td class="n">${f(a)}</td><td class="n">${f(b)}</td><td class="n">${Math.abs(d) < 5e-4 ? '<span class="pill ok">identique</span>' : pct(d, 1, true)}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="hint">Les écarts restants portent sur les volatilités et les bêtas. L'Excel les calcule sur des cours Microsoft jusqu'au 27/11, le site sur des cours Yahoo jusqu'au 18/12. Monte Carlo ajoute son tirage aléatoire.</p>`, { cls: 'mb' });
}

// ---------- Textes modifiables (mandat, hypothèses) ----------
export const SET_INFO = {
  initial_capital: ['Capital initial', 'Point de départ de la performance', '€', 0],
  exposure_cap: ['Plafond d\'exposition', 'Exposition nette maximale, en multiple de la valeur du portefeuille', 'x', 1],
  trailing_alert: ['Seuil d\'alerte', 'En dessous de ce % du plus haut, la moitié de la poche risquée passe en monétaire', '%', 2],
  trailing_floor: ['Plancher glissant', 'En dessous de ce % du plus haut, tout le levier est fermé', '%', 3],
  hard_floor: ['Plancher absolu', 'Valeur minimale du portefeuille, quel que soit le plus haut', '€', 4],
  stop_loss: ['Stop-loss par titre', 'Perte depuis le prix moyen qui déclenche la sortie d\'une ligne', '%', 5],
  early_warning: ['Pré-alerte par titre', 'Signale une ligne qui se rapproche du stop ou de l\'objectif', '%', 6],
  sell_target: ['Objectif de gain par titre', 'Gain depuis le prix moyen à partir duquel on prend ses bénéfices', '%', 7],
};
const editing = {};
const nk = key => LANG === 'en' ? key + '_en' : key; // le texte anglais est une note à part
const MANDAT = [
  "Objectif. +10 % à +15 % sur l'horizon du projet, volatilité annuelle visée de 28 % à 30 %. On passe d'un portefeuille de variance minimale (10,4 %) à une exposition directionnelle avec levier. Tripler la volatilité ne triple pas le gain attendu, cela triple la dispersion des résultats possibles.",
  "Autorisé. Actions au comptant avec concentration acceptée, futures indiciels à l'achat, achats de calls (risque limité à la prime), puts vendus entièrement couverts par la trésorerie.",
  "Interdit. Calls vendus à découvert, puts vendus non couverts, vente à découvert d'actions, renforcement d'une ligne en perte.",
  "Conservé. Le put TotalEnergies, couverture de queue gardée malgré le risque plus élevé.",
  "Coupures. Une décision par semaine, le même jour, sur les chiffres du tableau de bord. Au seuil d'alerte, la moitié de la poche risquée passe en ERNX. Sous le plancher glissant, tout le levier est fermé le jour même. En fin de projet, le portefeuille est figé."];
const paras = (list, notr) => `<div class="prose"${notr ? ' data-notr' : ''}>${list.map(p => { const m = p.trim().match(/^([A-ZÀ-Ý][^\s.]{1,30}\.)\s(.*)$/s); return `<p>${m ? `<b>${esc(m[1])}</b> ${esc(m[2])}` : esc(p.trim())}</p>`; }).join('')}</div>`;
const MANDAT_DEFAULT = () => MANDAT.map(p => { const m = p.match(/^(\S+\.)\s(.*)$/s); return tr(m[1]) + ' ' + tr(m[2]); }).join('\n\n');
function hypText() { // texte par défaut des hypothèses, lu depuis la page affichée
  return [...document.querySelectorAll('#view .card')].map(c => '## ' + c.querySelector('h2').textContent + '\n' + [...c.querySelectorAll('.kv > div:nth-child(odd)')].map(a => a.textContent + ' : ' + a.nextElementSibling.textContent).join('\n')).join('\n\n');
}
function parseHyp(body) {
  const out = []; let cur = null;
  for (const line of body.split('\n')) { const l = line.trim(); if (!l) continue;
    if (l.startsWith('## ')) { cur = [l.slice(3), []]; out.push(cur); continue; }
    if (!cur) { cur = ['Hypothèses', []]; out.push(cur); }
    const i = l.indexOf(' : '); cur[1].push(i > 0 ? [l.slice(0, i), l.slice(i + 3)] : ['', l]); }
  return out;
}
const noteMeta = n => n?.updated_at ? `<p class="prose" style="color:var(--ink-3);font-size:12px;margin-top:4px">Modifié le ${frDateTime(n.updated_at)}${n.updated_by ? ' par ' + esc(n.updated_by.split('@')[0]) : ''}</p>` : '';
function noteEditor(key, text) {
  const hint = key === 'hypotheses' ? 'Une section commence par « ## Titre ». Une ligne par hypothèse, sous la forme « Libellé : texte ».' : 'Un paragraphe par bloc, séparés par une ligne vide. Le premier mot suivi d\'un point est mis en gras (ex. « Objectif. … »).';
  return `<p class="prose" style="color:var(--ink-3);font-size:12.5px;margin:0 0 10px">${hint}</p><textarea id="note-${key}" class="note-edit">${esc(text)}</textarea>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" data-save="${key}">Enregistrer</button><button class="btn" data-cancel="${key}">Annuler</button></div>`;
}
export function noteCard(key, title, can) {
  const n = S.data.notes?.find(x => x.key === nk(key));
  const tools = can && !editing[key] ? `<button class="btn sm" data-edit="${key}">Modifier</button>` : '';
  let body;
  if (editing[key]) body = noteEditor(key, n ? n.body : '');
  else if (n) body = paras(n.body.split(/\n\s*\n/), true) + noteMeta(n);
  else body = paras(MANDAT);
  return `<div class="card"><header><h2>${title}</h2>${tools}</header>${body}</div>`;
}
export function bindNote(key) {
  $$(`[data-edit="${key}"]`).forEach(b => b.onclick = () => {
    if (!S.data.notes?.find(n => n.key === nk(key))) editing['_' + key] = key === 'mandat' ? MANDAT_DEFAULT() : hypText();
    editing[key] = true; rerender();
    const t = $('#note-' + key); if (t && !t.value && editing['_' + key]) t.value = editing['_' + key];
  });
  $$(`[data-cancel="${key}"]`).forEach(b => b.onclick = () => { editing[key] = false; rerender(); });
  $$(`[data-save="${key}"]`).forEach(b => b.onclick = async () => {
    const body = $('#note-' + key).value.trim(); if (!body) return toast('Le texte est vide');
    try { b.disabled = true; await upsert('notes', { key: nk(key), body, updated_at: new Date().toISOString(), updated_by: store.memberName || null });
      editing[key] = false; rerender(); toast('Texte enregistré'); }
    catch (e) { b.disabled = false; toast('Erreur : ' + e.message + (/notes/.test(e.message) ? ' (table notes à créer dans Supabase)' : '')); }
  });
}
