#!/usr/bin/env python3
"""Pharmacy Manager - Flask web app. Same database as pharmacy.py.
Run:  pip install flask && python app.py   then open http://127.0.0.1:5000
Other devices on your Wi-Fi:  HOST=0.0.0.0 python app.py
"""
import os, math, secrets, sqlite3, hashlib
from datetime import date, datetime, timedelta
from functools import wraps
from flask import (Flask, request, session, redirect, flash, g, send_file,
                   render_template_string as R)

HOME = os.environ.get("PHARMACY_HOME", os.path.expanduser("~/projects/pharmacy"))
os.makedirs(HOME, exist_ok=True)
DBF = os.path.join(HOME, "pharmacy.db")
KEYF = os.path.join(HOME, "secret.key")
if not os.path.exists(KEYF):
    with open(KEYF, "w") as f: f.write(secrets.token_hex(24))
app = Flask(__name__)
app.secret_key = open(KEYF).read()
CUR, WARN = "GH₵", 90

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, pin TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, phone TEXT);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, barcode TEXT,
    min_qty INTEGER DEFAULT 0, sell_price REAL DEFAULT 0, controlled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS batches(id INTEGER PRIMARY KEY, item_id INTEGER, supplier_id INTEGER, qty INTEGER, expiry TEXT, cost REAL, received TEXT);
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, phone TEXT);
CREATE TABLE IF NOT EXISTS receipts(id INTEGER PRIMARY KEY, sold TEXT, user_id INTEGER, customer_id INTEGER, total REAL, paid REAL);
CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY, receipt_id INTEGER, item_id INTEGER, qty INTEGER, price REAL, cost REAL, sold TEXT);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, customer_id INTEGER, amount REAL, paid_on TEXT, user_id INTEGER);
CREATE TABLE IF NOT EXISTS writeoffs(id INTEGER PRIMARY KEY, item_id INTEGER, qty INTEGER, cost REAL, reason TEXT, done TEXT, user_id INTEGER);
"""
_c = sqlite3.connect(DBF); _c.executescript(SCHEMA); _c.close()

# ---------- helpers ----------
def D():
    if "db" not in g: g.db = sqlite3.connect(DBF)
    return g.db
def q(sql, a=()): return D().execute(sql, a).fetchall()
def q1(sql, a=()): return D().execute(sql, a).fetchone()

@app.teardown_appcontext
def _close(e):
    d = g.pop("db", None)
    if d:
        d.rollback() if e else d.commit(); d.close()

def today(): return date.today().isoformat()
def ago(n): return (date.today() - timedelta(days=n)).isoformat()
@app.template_filter("m")
def money(x): return f"{CUR}{(x or 0):,.2f}"

def hp(pin, salt=None):
    salt = salt or secrets.token_hex(8)
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", pin.encode(), salt.encode(), 100000).hex()

def parse_exp(s):
    s = s.strip()
    try: return datetime.strptime(s, "%Y-%m-%d").date().isoformat()
    except ValueError: pass
    m, y = map(int, s.split("/"))
    if not 1 <= m <= 12: raise ValueError
    return (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)).isoformat()

def valid_qty(iid): return q1("SELECT COALESCE(SUM(qty),0) FROM batches WHERE item_id=? AND expiry>=?", (iid, today()))[0]

def fefo_take(iid, qty):
    cost, left = 0.0, qty
    for bid, bq, bc in q("SELECT id,qty,cost FROM batches WHERE item_id=? AND qty>0 AND expiry>=? ORDER BY expiry", (iid, today())):
        t = min(bq, left)
        D().execute("UPDATE batches SET qty=qty-? WHERE id=?", (t, bid))
        cost += t * (bc or 0); left -= t
        if left == 0: break
    return cost

def get_or_make(table, name):
    r = q1(f"SELECT id FROM {table} WHERE name=?", (name,))
    return r[0] if r else D().execute(f"INSERT INTO {table}(name) VALUES(?)", (name,)).lastrowid

def balances():
    return q("""SELECT c.id,c.name,COALESCE((SELECT SUM(total-paid) FROM receipts WHERE customer_id=c.id),0)
        -COALESCE((SELECT SUM(amount) FROM payments WHERE customer_id=c.id),0) FROM customers c ORDER BY c.name""")

def alert_lines():
    t, s = today(), (date.today() + timedelta(days=WARN)).isoformat()
    L = []
    for n, qt, mn in q("""SELECT name,q,min_qty FROM (SELECT i.name name,i.min_qty min_qty,
        COALESCE(SUM(CASE WHEN b.expiry>=? THEN b.qty END),0) q FROM items i LEFT JOIN batches b ON b.item_id=i.id
        GROUP BY i.id) WHERE q<=min_qty ORDER BY q,name""", (t,)):
        L.append(("bad", f"OUT OF STOCK: {n}") if qt == 0 else ("warn", f"LOW: {n} - {qt} left (min {mn})"))
    for n, qt, e in q("SELECT i.name,b.qty,b.expiry FROM batches b JOIN items i ON i.id=b.item_id WHERE b.qty>0 AND b.expiry<? ORDER BY b.expiry", (t,)):
        L.append(("bad", f"EXPIRED: {n} x{qt} ({e})"))
    for n, qt, e in q("SELECT i.name,b.qty,b.expiry FROM batches b JOIN items i ON i.id=b.item_id WHERE b.qty>0 AND b.expiry BETWEEN ? AND ? ORDER BY b.expiry", (t, s)):
        L.append(("warn", f"EXPIRING: {n} x{qt} ({e}, {(date.fromisoformat(e) - date.today()).days}d)"))
    ow = [r for r in balances() if r[2] > 0.005]
    if ow: L.append(("info", f"{len(ow)} customer(s) owe {money(sum(r[2] for r in ow))}"))
    return L

def reorder_rows():
    out = []
    for iid, n, mn in q("SELECT id,name,min_qty FROM items ORDER BY name"):
        have = valid_qty(iid)
        rate = q1("SELECT COALESCE(SUM(qty),0) FROM sales WHERE item_id=? AND sold>=?", (iid, ago(30)))[0] / 30
        if have <= mn or (rate > 0 and have / rate < 14):
            sup = q1("SELECT COALESCE(s.name,'-'),b.cost FROM batches b LEFT JOIN suppliers s ON s.id=b.supplier_id WHERE b.item_id=? ORDER BY b.id DESC LIMIT 1", (iid,)) or ("-", 0)
            out.append((n, have, max(math.ceil(rate * 30) + mn - have, 1), rate, sup[0], sup[1] or 0))
    return out

# ---------- layout ----------
BASE = """<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<meta name=theme-color content="#10b981"><title>{{title}} - PharmaTrack</title><style>
:root{--bg:#f3f5f9;--fg:#0f172a;--muted:#64748b;--card:#fff;--line:#e8ecf3;--pri:#10b981;--pri2:#0ea5e9;--sh:0 1px 2px rgba(15,23,42,.04),0 8px 24px rgba(15,23,42,.07)}
@media(prefers-color-scheme:dark){:root{--bg:#0b1020;--fg:#e8edf7;--muted:#8b97b1;--card:#141b2e;--line:#212b45;--sh:0 8px 24px rgba(0,0,0,.35)}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;background:var(--bg);color:var(--fg);padding-bottom:100px;line-height:1.4}
body.auth{background:radial-gradient(circle at 15% 0%,rgba(16,185,129,.25),transparent 50%),radial-gradient(circle at 95% 8%,rgba(14,165,233,.25),transparent 45%),var(--bg);min-height:100vh}
header{position:sticky;top:0;z-index:8;background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);padding:12px 18px;display:flex;justify-content:space-between;align-items:center}
.brand{font-weight:800;font-size:19px;letter-spacing:-.02em}.brand em{font-style:normal;background:linear-gradient(135deg,var(--pri),var(--pri2));-webkit-background-clip:text;background-clip:text;color:transparent}
.who{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)}
.avatar{width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,var(--pri),var(--pri2));color:#fff;display:grid;place-items:center;font-weight:700}
nav{position:fixed;left:0;right:0;bottom:12px;margin:0 auto;width:calc(100% - 24px);max-width:640px;background:color-mix(in srgb,var(--card) 88%,transparent);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid var(--line);border-radius:24px;box-shadow:var(--sh);display:flex;padding:6px;z-index:9}
nav a{flex:1;text-align:center;text-decoration:none;color:var(--muted);font-size:10.5px;font-weight:600;padding:7px 2px;border-radius:18px;transition:.15s}
nav a i{display:block;font-style:normal;font-size:19px;line-height:1.25}
nav a.on{background:linear-gradient(135deg,var(--pri),var(--pri2));color:#fff;box-shadow:0 6px 16px rgba(16,185,129,.35)}
main{max-width:760px;margin:auto;padding:6px 14px 14px}
h2{letter-spacing:-.02em;margin:6px 2px 12px}h3{margin:0 0 12px;font-size:16px;letter-spacing:-.01em}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:16px;margin-bottom:14px;overflow-x:auto;box-shadow:var(--sh)}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:10px 6px;border-bottom:1px solid var(--line);text-align:left}
th{color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.06em;font-weight:700}tr:last-child td{border-bottom:0}
input,select{font:inherit;width:100%;padding:13px 14px;margin:5px 0;border:1.5px solid var(--line);border-radius:14px;background:var(--bg);color:var(--fg);transition:.15s}
input:focus,select:focus{outline:0;border-color:var(--pri);box-shadow:0 0 0 4px rgba(16,185,129,.18)}
input[type=checkbox]{width:auto}details{margin:8px 0}summary{cursor:pointer;color:var(--muted);padding:6px 0}
button{font:inherit;font-weight:700;padding:13px 20px;margin:5px 3px;border:0;border-radius:14px;background:linear-gradient(135deg,var(--pri),var(--pri2));color:#fff;cursor:pointer;box-shadow:0 6px 16px rgba(16,185,129,.28);transition:.12s}
button:active{transform:scale(.97)}
.hero{background:linear-gradient(135deg,#10b981,#0ea5e9);color:#fff;border-radius:26px;padding:20px 22px;margin-bottom:14px;box-shadow:0 14px 34px rgba(16,185,129,.32)}
.hero small{opacity:.9;font-size:13px}.hero b{display:block;font-size:34px;letter-spacing:-.03em;margin-top:2px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:14px;box-shadow:var(--sh);display:flex;gap:12px;align-items:center}
.stat span{display:block;font-size:12px;color:var(--muted)}.stat b{font-size:20px}
.ico{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;font-size:19px;background:rgba(14,165,233,.15)}.ico.r{background:rgba(239,68,68,.14)}.ico.g{background:rgba(16,185,129,.16)}
.chip{padding:11px 14px;border-radius:14px;margin:7px 0;font-size:14px;font-weight:500}
.chip.bad{background:rgba(239,68,68,.12);color:#ef4444}.chip.warn{background:rgba(245,158,11,.14);color:#d97706}
.chip.info{background:rgba(59,130,246,.12);color:#3b82f6}.chip.ok{background:rgba(16,185,129,.14);color:#10b981}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 2px;border-bottom:1px solid var(--line)}.row:last-child{border-bottom:0}
.row small{display:block;color:var(--muted);font-size:12px;margin-top:2px}.row .r{text-align:right;font-weight:700}
.pill{padding:4px 12px;border-radius:99px;font-size:13px;font-weight:700;display:inline-block}
.pill.ok{background:rgba(16,185,129,.15);color:#10b981}.pill.low{background:rgba(245,158,11,.16);color:#d97706}.pill.out{background:rgba(239,68,68,.15);color:#ef4444}
.bad{color:#ef4444}.warn{color:#d97706}.info{color:#3b82f6}
.msg{background:var(--card);border:1px solid var(--line);border-left:5px solid var(--pri);padding:12px 14px;border-radius:14px;margin:8px 0 14px;box-shadow:var(--sh);font-weight:500}
.login{max-width:360px;margin:9vh auto 0;text-align:center}.login p{color:var(--muted);margin:0 0 16px}
.logo{width:76px;height:76px;margin:0 auto 14px;border-radius:24px;display:grid;place-items:center;font-size:38px;background:linear-gradient(135deg,var(--pri),var(--pri2));box-shadow:0 14px 30px rgba(16,185,129,.35)}
</style></head><body class="{{'auth' if not user}}">
{% if user %}<header><div class=brand>Pharma<em>Track</em></div><div class=who>{{user.name}}<div class=avatar>{{user.name[:1]|upper}}</div></div></header>
<nav>{% set L=[('/','🏠','Home'),('/sell','🛒','Sell')] %}
{% if user.role=='owner' %}{% set L=L+[('/add','➕','Add'),('/reports','📊','Reports'),('/users','👥','Users'),('/backup','💾','Backup')] %}{% endif %}
{% for h,i,t in L+[('/logout','🚪','Exit')] %}<a href="{{h}}" class="{{'on' if request.path==h}}"><i>{{i}}</i>{{t}}</a>{% endfor %}</nav>{% endif %}
<main>{% for m in msgs %}<div class=msg>{{m}}</div>{% endfor %}{{body|safe}}</main></body></html>"""

def page(title, tmpl, **kw):
    from flask import get_flashed_messages
    body = R(tmpl, **kw)
    return R(BASE, title=title, body=body, user=session.get("u"), msgs=get_flashed_messages())

def need(owner=False):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            u = session.get("u")
            if not u: return redirect("/login")
            if owner and u["role"] != "owner":
                flash("Owner only."); return redirect("/")
            return f(*a, **k)
        return w
    return deco

# ---------- auth ----------
@app.route("/login", methods=["GET", "POST"])
def login():
    first = not q1("SELECT 1 FROM users")
    if request.method == "POST":
        n, pin = request.form["name"].strip(), request.form["pin"]
        if first and n and pin:
            uid = D().execute("INSERT INTO users(name,pin,role) VALUES(?,?,'owner')", (n, hp(pin))).lastrowid
            session["u"] = {"id": uid, "name": n, "role": "owner"}; return redirect("/")
        r = q1("SELECT id,name,pin,role FROM users WHERE name=?", (n,))
        if r and hp(pin, r[2].split("$")[0]) == r[2]:
            session["u"] = {"id": r[0], "name": r[1], "role": r[3]}; return redirect("/")
        flash("Wrong name or PIN.")
    return page("Login", """<div class=login><div class=logo>💊</div><h2 style="margin:0 0 4px">PharmaTrack</h2>
      <p>{{'Welcome! Create the owner account to begin.' if first else 'Sign in to manage your pharmacy'}}</p>
      <div class=card><form method=post><input name=name placeholder="Name" required autocomplete=username><input name=pin type=password placeholder="PIN" required autocomplete=current-password>
      <button style="width:100%;margin:10px 0 0">{{'Create account' if first else 'Login'}}</button></form></div></div>""", first=first)

@app.route("/logout")
def logout(): session.clear(); return redirect("/login")

# ---------- home ----------
@app.route("/")
@need()
def home():
    s = (request.args.get("s") or "").strip()
    rows = q("""SELECT i.name,i.sell_price,i.controlled,COALESCE(SUM(CASE WHEN b.expiry>=? THEN b.qty END),0),
        MIN(CASE WHEN b.qty>0 THEN b.expiry END),i.min_qty FROM items i LEFT JOIN batches b ON b.item_id=i.id
        WHERE i.name LIKE ? OR i.barcode=? GROUP BY i.id ORDER BY i.name""", (today(), f"%{s}%", s))
    t = q1("SELECT COALESCE(SUM(qty*price),0) FROM sales WHERE sold=?", (today(),))[0]
    return page("Home", """<div class=hero><small>{{greet}}, {{user_name}} 👋<br>Today's sales</small><b>{{t|m}}</b></div>
      <div class=grid>
      <div class=stat><div class="ico g">💊</div><div><span>Drugs</span><b>{{rows|length}}</b></div></div>
      <div class=stat><div class="ico {{'r' if alerts}}">🔔</div><div><span>Alerts</span><b class="{{'bad' if alerts}}">{{alerts|length}}</b></div></div></div>
      <div class=card><h3>Needs attention</h3>{% for k,l in alerts %}<div class="chip {{k}}">{{l}}</div>{% else %}<div class="chip ok">✅ All good, nothing to worry about</div>{% endfor %}</div>
      <div class=card><form style="display:flex;gap:6px"><input name=s value="{{s}}" placeholder="🔍 Search name or barcode" style="margin:0"><button style="margin:0">Go</button></form>
      <div style="margin-top:8px">{% for n,p,c,qt,e,mn in rows %}<div class=row><div>{{n}}{{' 🔒' if c}}<small>Expires {{e or '-'}}</small></div>
      <div class=r><span class="pill {{'out' if qt==0 else 'low' if qt<=mn else 'ok'}}">{{qt}}</span><small>{{p|m}}</small></div></div>{% else %}<div class=row>No drugs yet. Tap Add to start.</div>{% endfor %}</div></div>""",
                t=t, alerts=alert_lines(), rows=rows, s=s, user_name=session["u"]["name"],
                greet="Good morning" if datetime.now().hour < 12 else "Good afternoon" if datetime.now().hour < 17 else "Good evening")

# ---------- add stock ----------
@app.route("/add", methods=["GET", "POST"])
@need(owner=True)
def add():
    if request.method == "POST":
        f = request.form
        name, bc = f["name"].strip(), f.get("barcode", "").strip() or None
        try: exp = parse_exp(f["expiry"]); qty = int(f["qty"]); cost = float(f["cost"])
        except Exception: flash("Check qty, cost and expiry (YYYY-MM-DD or MM/YYYY)."); return redirect("/add")
        if qty <= 0: flash("Qty must be above 0."); return redirect("/add")
        r = q1("SELECT id FROM items WHERE name=? OR (barcode IS NOT NULL AND barcode=?)", (name, bc))
        if r: iid = r[0]
        else:
            iid = D().execute("INSERT INTO items(name,barcode,min_qty,sell_price,controlled) VALUES(?,?,?,?,?)",
                (name, bc, int(f.get("min") or 10), float(f.get("price") or 0), 1 if f.get("ctrl") else 0)).lastrowid
        sup = f.get("supplier", "").strip()
        D().execute("INSERT INTO batches(item_id,supplier_id,qty,expiry,cost,received) VALUES(?,?,?,?,?,?)",
                    (iid, get_or_make("suppliers", sup) if sup else None, qty, exp, cost, today()))
        flash(f"Saved {name} x{qty}, expires {exp}."); return redirect("/add")
    return page("Add stock", """<div class=card><h3>Add stock</h3><form method=post>
      <input name=name list=dl placeholder="Drug name" required><datalist id=dl>{% for (n,) in names %}<option>{{n}}{% endfor %}</datalist><br>
      <input name=qty type=number placeholder="Qty bought" required><br>
      <input name=expiry placeholder="Expiry: 2027-06-30 or 06/2027" required><br>
      <input name=cost type=number step=any placeholder="Cost per unit" required><br>
      <input name=supplier placeholder="Supplier (optional)"><br>
      <details><summary>New drug details (ignored if drug exists)</summary>
      <input name=barcode placeholder=Barcode><br><input name=min type=number placeholder="Alert level (10)"><br>
      <input name=price type=number step=any placeholder="Selling price"><br><label><input type=checkbox name=ctrl> Controlled / prescription-only</label></details>
      <button>Save</button></form></div>""", names=q("SELECT name FROM items ORDER BY name"))

# ---------- sell ----------
@app.route("/sell", methods=["GET", "POST"])
@need()
def sell():
    cart = session.get("cart", [])
    if request.method == "POST":
        key = request.form["item"].strip()
        rows = q("SELECT id,name,sell_price FROM items WHERE barcode=? OR name=?", (key, key)) or \
               q("SELECT id,name,sell_price FROM items WHERE name LIKE ? LIMIT 5", (f"%{key}%",))
        if len(rows) != 1:
            flash("Not found." if not rows else "Be more specific: " + ", ".join(r[1] for r in rows)); return redirect("/sell")
        iid, name, price = rows[0]
        try: qty = int(request.form["qty"]); p = float(request.form.get("price") or price or 0)
        except ValueError: flash("Invalid qty/price."); return redirect("/sell")
        have = valid_qty(iid) - sum(c[2] for c in cart if c[0] == iid)
        if qty <= 0 or qty > have: flash(f"{name}: only {have} valid in stock."); return redirect("/sell")
        if p <= 0: flash("Enter a price."); return redirect("/sell")
        cart.append([iid, name, qty, p]); session["cart"] = cart
        return redirect("/sell")
    return page("Sell", """<div class=card><h3>Sell</h3><form method=post>
      <input name=item list=dl placeholder="Drug name or barcode" required autofocus><datalist id=dl>{% for (n,) in names %}<option>{{n}}{% endfor %}</datalist><br>
      <input name=qty type=number value=1 min=1 style="width:80px"> <input name=price type=number step=any placeholder="Price (default)" style="width:140px">
      <button>Add to cart</button></form></div>
      {% if cart %}<div class=card><table><tr><th>Drug<th>Qty<th>Price<th>Total</tr>
      {% for c in cart %}<tr><td>{{c[1]}}<td>{{c[2]}}<td>{{c[3]|m}}<td>{{(c[2]*c[3])|m}}</tr>{% endfor %}
      <tr><th colspan=3>Total<th>{{total|m}}</tr></table>
      <form method=post action="/sell/checkout"><input name=customer placeholder="Customer (needed for credit / controlled drugs)"><br>
      <input name=paid type=number step=any placeholder="Amount paid (blank = full)"><br>
      <button>Complete sale</button> <button formaction="/sell/clear" formnovalidate style="background:#888">Clear</button></form></div>{% endif %}""",
                names=q("SELECT name FROM items ORDER BY name"), cart=cart, total=sum(c[2] * c[3] for c in cart))

@app.post("/sell/clear")
@need()
def clear(): session.pop("cart", None); return redirect("/sell")

@app.post("/sell/checkout")
@need()
def checkout():
    cart = session.get("cart", [])
    if not cart: return redirect("/sell")
    total = sum(c[2] * c[3] for c in cart)
    try: paid = min(float(request.form.get("paid") or total), total)
    except ValueError: flash("Invalid amount."); return redirect("/sell")
    cname = request.form.get("customer", "").strip()
    ctrl = any(q1("SELECT controlled FROM items WHERE id=?", (c[0],))[0] for c in cart)
    if (ctrl or paid < total) and not cname:
        flash("Customer name is required for controlled drugs and credit sales."); return redirect("/sell")
    need_q = {}
    for c in cart: need_q[c[0]] = need_q.get(c[0], 0) + c[2]
    if any(valid_qty(i) < n for i, n in need_q.items()):
        flash("Stock changed. Clear the cart and try again."); return redirect("/sell")
    cid = get_or_make("customers", cname) if cname else None
    rid = D().execute("INSERT INTO receipts(sold,user_id,customer_id,total,paid) VALUES(?,?,?,?,?)",
                      (today(), session["u"]["id"], cid, total, paid)).lastrowid
    for iid, _, qty, p in cart:
        D().execute("INSERT INTO sales(receipt_id,item_id,qty,price,cost,sold) VALUES(?,?,?,?,?,?)", (rid, iid, qty, p, fefo_take(iid, qty), today()))
    session.pop("cart", None)
    flash(f"Sold {money(total)}, paid {money(paid)}" + (f", OWES {money(total - paid)}" if paid < total else "."))
    return redirect("/sell")

# ---------- reports ----------
@app.route("/reports")
@need(owner=True)
def reports():
    prof = []
    for label, d in (("Today", 0), ("7 days", 6), ("30 days", 29)):
        s, c = q1("SELECT COALESCE(SUM(qty*price),0),COALESCE(SUM(cost),0) FROM sales WHERE sold>=?", (ago(d),))
        l = q1("SELECT COALESCE(SUM(cost),0) FROM writeoffs WHERE done>=?", (ago(d),))[0]
        prof.append((label, s, c, l, s - c - l))
    return page("Reports", """
      <div class=card><h3>Profit</h3><table><tr><th>Period<th>Sales<th>Cost<th>Losses<th>Profit</tr>
      {% for r in prof %}<tr><td>{{r[0]}}<td>{{r[1]|m}}<td>{{r[2]|m}}<td>{{r[3]|m}}<td><b>{{r[4]|m}}</b></tr>{% endfor %}</table></div>
      <div class=card><h3>Reorder list</h3><table><tr><th>Drug<th>Have<th>Buy<th>Supplier<th>Est. cost</tr>
      {% for n,h,b,r,s,c in reorder %}<tr><td>{{n}}<td>{{h}}<td>{{b}}<td>{{s}}<td>{{(b*c)|m}}</tr>{% else %}<tr><td colspan=5>Nothing to reorder</tr>{% endfor %}</table></div>
      <div class=card><h3>Top sellers (30 days)</h3><table>{% for n,qt,rev in top %}<tr><td>{{n}}<td>{{qt}} sold<td>{{rev|m}}</tr>{% endfor %}</table></div>
      <div class=card><h3>Dead stock (no sale in 60 days)</h3><table>{% for n,qt,t in dead %}<tr><td>{{n}}<td>{{qt}}<td>{{t|m}} tied up</tr>{% endfor %}</table></div>
      <div class=card><h3>Debtors</h3>{% for cid,n,b in debts %}<form method=post action="/pay" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <span>{{n}} owes {{b|m}}</span><input type=hidden name=cid value={{cid}}><input name=amt type=number step=any placeholder=Amount style="width:110px"><button>Receive</button></form>
        {% else %}Nobody owes you.{% endfor %}</div>
      <div class=card><h3>Expiry list</h3><table><tr><th>Drug<th>Qty<th>Expiry</tr>{% for n,qt,e in exp %}<tr><td>{{n}}<td>{{qt}}<td class="{{'bad' if e<today}}">{{e}}</tr>{% endfor %}</table>
        <form method=post action="/writeoff" onsubmit="return confirm('Write off all expired stock?')"><button style="background:#d93025">Write off ALL expired stock</button></form></div>
      <div class=card><h3>Controlled drug log</h3><table>{% for d,n,qt,c,u in ctrl %}<tr><td>{{d}}<td>{{n}} x{{qt}}<td>{{c}}<td>{{u}}</tr>{% endfor %}</table></div>""",
        prof=prof, reorder=reorder_rows(), today=today(),
        top=q("SELECT i.name,SUM(s.qty),SUM(s.qty*s.price) FROM sales s JOIN items i ON i.id=s.item_id WHERE s.sold>=? GROUP BY i.id ORDER BY 2 DESC LIMIT 10", (ago(30),)),
        dead=q("SELECT i.name,SUM(b.qty),SUM(b.qty*b.cost) FROM items i JOIN batches b ON b.item_id=i.id WHERE b.qty>0 AND i.id NOT IN (SELECT item_id FROM sales WHERE sold>=?) GROUP BY i.id ORDER BY 3 DESC", (ago(60),)),
        debts=[r for r in balances() if r[2] > 0.005],
        exp=q("SELECT i.name,b.qty,b.expiry FROM batches b JOIN items i ON i.id=b.item_id WHERE b.qty>0 ORDER BY b.expiry"),
        ctrl=q("SELECT r.sold,i.name,s.qty,COALESCE(c.name,'-'),COALESCE(u.name,'-') FROM sales s JOIN items i ON i.id=s.item_id JOIN receipts r ON r.id=s.receipt_id LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN users u ON u.id=r.user_id WHERE i.controlled=1 ORDER BY s.id DESC LIMIT 30"))

@app.post("/pay")
@need(owner=True)
def pay():
    try: amt = float(request.form["amt"])
    except ValueError: amt = 0
    if amt > 0:
        D().execute("INSERT INTO payments(customer_id,amount,paid_on,user_id) VALUES(?,?,?,?)", (request.form["cid"], amt, today(), session["u"]["id"]))
        flash("Payment recorded.")
    return redirect("/reports")

@app.post("/writeoff")
@need(owner=True)
def writeoff():
    rows = q("SELECT id,item_id,qty,cost FROM batches WHERE qty>0 AND expiry<?", (today(),))
    for bid, iid, qt, c in rows:
        D().execute("INSERT INTO writeoffs(item_id,qty,cost,reason,done,user_id) VALUES(?,?,?,?,?,?)", (iid, qt, qt * (c or 0), "expired", today(), session["u"]["id"]))
        D().execute("UPDATE batches SET qty=0 WHERE id=?", (bid,))
    flash(f"Wrote off {len(rows)} expired batch(es)." if rows else "No expired stock.")
    return redirect("/reports")

# ---------- users & backup ----------
@app.route("/users", methods=["GET", "POST"])
@need(owner=True)
def users():
    if request.method == "POST":
        n, pin = request.form["name"].strip(), request.form["pin"]
        role = "owner" if request.form["role"] == "owner" else "attendant"
        try:
            D().execute("INSERT INTO users(name,pin,role) VALUES(?,?,?)", (n, hp(pin), role)); flash("User added.")
        except sqlite3.IntegrityError: flash("That name exists.")
        return redirect("/users")
    return page("Users", """<div class=card><h3>Users</h3>{% for n,r in us %}<div>{{n}} ({{r}})</div>{% endfor %}</div>
      <div class=card><h3>Add user</h3><form method=post><input name=name placeholder=Name required><br><input name=pin type=password placeholder=PIN required><br>
      <select name=role><option>attendant<option>owner</select><br><button>Add</button></form></div>""", us=q("SELECT name,role FROM users"))

@app.route("/backup")
@need(owner=True)
def backup():
    D().commit()
    d = os.path.join(HOME, "backups"); os.makedirs(d, exist_ok=True)
    p = os.path.join(d, f"pharmacy-{datetime.now():%Y%m%d-%H%M}.db")
    bk = sqlite3.connect(p); D().backup(bk); bk.close()
    return send_file(p, as_attachment=True)

# ---------- automatic daily backup ----------
import threading, time, shutil

def _prune(d):
    for f in sorted(x for x in os.listdir(d) if x.startswith("auto-"))[:-30]:
        os.remove(os.path.join(d, f))

def auto_backup():
    """Once a day (while the app is running): copy the database to backups/ and to phone storage."""
    while True:
        try:
            d = os.path.join(HOME, "backups"); os.makedirs(d, exist_ok=True)
            p = os.path.join(d, f"auto-{date.today():%Y%m%d}.db")
            if not os.path.exists(p):
                src, dst = sqlite3.connect(DBF), sqlite3.connect(p)
                src.backup(dst); dst.close(); src.close()
                shared = os.path.expanduser("~/storage/shared")
                if os.path.isdir(shared):
                    t = os.path.join(shared, "PharmacyBackup"); os.makedirs(t, exist_ok=True)
                    shutil.copy(p, t); _prune(t)
                _prune(d)
        except Exception as e:
            print("Auto-backup failed:", e)
        time.sleep(3600)

if os.environ.get("AUTO_BACKUP", "1") == "1":
    threading.Thread(target=auto_backup, daemon=True).start()

if __name__ == "__main__":
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", 5000)))
