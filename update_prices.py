"""Mise à jour des cours dans Supabase (lancée par GitHub Actions).
- quotes : dernier cours et clôture de la veille de chaque instrument
- prices : clôtures quotidiennes ; un an d'historique est chargé pour tout nouveau titre
Variables d'environnement : SUPABASE_URL, SUPABASE_SERVICE_KEY
"""
import os, sys, datetime as dt
import requests
import yfinance as yf

URL = os.environ['SUPABASE_URL'].rstrip('/') + '/rest/v1'
KEY = os.environ['SUPABASE_SERVICE_KEY']
SCHEMA = os.environ.get('SUPABASE_SCHEMA', 'arm')
H = {'apikey': KEY, 'Content-Type': 'application/json', 'Accept-Profile': SCHEMA, 'Content-Profile': SCHEMA}
if KEY.startswith('eyJ'):  # ancienne clé service_role (JWT) ; les nouvelles clés sb_secret_ passent par apikey seul
    H['Authorization'] = 'Bearer ' + KEY


def get(path):
    r = requests.get(URL + path, headers=H, timeout=30); r.raise_for_status(); return r.json()


def upsert(table, rows, conflict):
    for i in range(0, len(rows), 500):
        r = requests.post(f'{URL}/{table}?on_conflict={conflict}', json=rows[i:i + 500],
                          headers={**H, 'Prefer': 'resolution=merge-duplicates,return=minimal'}, timeout=60)
        if r.status_code >= 300:
            print('Erreur', table, r.status_code, r.text[:300]); r.raise_for_status()


instruments = [i for i in get('/instruments?select=ticker,yahoo&yahoo=not.is.null') if i['yahoo']]
if os.environ.get('ONLY_24H'):  # passage horaire hors séance : crypto seulement (BTC-EUR, ETH-USD...)
    instruments = [i for i in instruments if i['yahoo'].upper().endswith(('-EUR', '-USD'))]
    print('Passage hors séance :', ', '.join(i['yahoo'] for i in instruments) or 'aucun actif 24h/24')
    if not instruments:
        sys.exit(0)
counts = {r['ticker']: r['n'] for r in get('/price_counts?select=ticker,n')}
try:  # titres dont l'historique n'a pas encore ouverture / plus haut / plus bas (bougies)
    ohlc = {r['ticker']: r['n'] for r in get('/ohlc_counts?select=ticker,n')}
except Exception:
    ohlc = None

quotes, prices, failed = [], [], []
now = dt.datetime.now(dt.timezone.utc).isoformat()
for ins in instruments:
    tk, sym = ins['ticker'], ins['yahoo']
    period = '1y' if counts.get(tk, 0) < 200 or (ohlc is not None and ohlc.get(tk, 0) < 200) else '10d'
    try:
        h = yf.Ticker(sym).history(period=period, interval='1d', auto_adjust=False)
        h = h[h['Close'].notna()]
        if h.empty:
            failed.append(sym); continue
        for idx, r in h.iterrows():
            row = {'ticker': tk, 'd': idx.date().isoformat(), 'close': round(float(r['Close']), 6)}
            for k, col in (('open', 'Open'), ('high', 'High'), ('low', 'Low')):
                v = r.get(col)
                row[k] = None if v is None or v != v else round(float(v), 6)  # v != v : NaN
            prices.append(row)
        last = float(h['Close'].iloc[-1])
        prev = float(h['Close'].iloc[-2]) if len(h) > 1 else None
        quotes.append({'ticker': tk, 'price': round(last, 6), 'prev_close': prev and round(prev, 6), 'updated_at': now})
    except Exception as e:  # un symbole en erreur ne bloque pas les autres
        failed.append(f'{sym} ({e})')

upsert('prices', prices, 'ticker,d')
upsert('quotes', quotes, 'ticker')
print(f'{len(quotes)} cours mis à jour, {len(prices)} clôtures écrites')
if failed:
    print('Symboles sans données :', ', '.join(failed))
if not quotes:
    sys.exit(1)
