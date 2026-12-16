#!/usr/bin/env python3
"""
Pharmacy Manager for Termux (Python 3, no extra packages needed)

Run:            python pharmacy.py
Daily report:   python pharmacy.py --daily     (Telegram + backup + alerts)
Web dashboard:  python pharmacy.py --web       (this phone only)
                python pharmacy.py --web-lan   (other devices on same Wi-Fi)
"""
import sqlite3, os, sys, csv, shutil, json, math, uuid, secrets, hashlib, getpass
import urllib.request, urllib.parse
from datetime import date, datetime, timedelta
from html import escape
from http.server import HTTPServer, BaseHTTPRequestHandler

HOME = os.environ.get("PHARMACY_HOME", os.path.expanduser("~/projects/pharmacy"))
os.makedirs(HOME, exist_ok=True)
CFG_FILE = os.path.join(HOME, "config.json")
CUR = "GH₵"
WARN_DAYS = 90          # "expiring soon" window
USER = {"id": None, "name": "-", "role": "owner"}

db = sqlite3.connect(os.path.join(HOME, "pharmacy.db"))
db.executescript("""
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, pin TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, phone TEXT);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, barcode TEXT,
    min_qty INTEGER DEFAULT 0, sell_price REAL DEFAULT 0, controlled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS batches(id INTEGER PRIMARY KEY, item_id INTEGER, supplier_id INTEGER,
    qty INTEGER, expiry TEXT, cost REAL, received TEXT);
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, phone TEXT);
CREATE TABLE IF NOT EXISTS receipts(id INTEGER PRIMARY KEY, sold TEXT, user_id INTEGER, customer_id INTEGER,
    total REAL, paid REAL);
CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY, receipt_id INTEGER, item_id INTEGER, qty INTEGER,
    price REAL, cost REAL, sold TEXT);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, customer_id INTEGER, amount REAL, paid_on TEXT, user_id INTEGER);
CREATE TABLE IF NOT EXISTS writeoffs(id INTEGER PRIMARY KEY, item_id INTEGER, qty INTEGER, cost REAL,
    reason TEXT, done TEXT, user_id INTEGER);
""")

# ---------- helpers ----------
def today(): return date.today().isoformat()
def ago(n): return (date.today() - timedelta(days=n)).isoformat()
def money(x): return f"{CUR}{x:,.2f}"

def ask(prompt, cast=str, default=None):
    suffix = f" [{default}]" if default is not None else ""
    while True:
        s = input(f"{prompt}{suffix}: ").strip()
        if s == "":
            if default is not None: return default
            if cast is str: return ""
            continue
        try: return cast(s)
        except ValueError: print("Invalid, try again.")

def yes(prompt): return input(f"{prompt} (y/n): ").strip().lower() == "y"

def parse_exp(s):
    s = s.strip()
    try: return datetime.strptime(s, "%Y-%m-%d").date().isoformat()
    except ValueError: pass
    m, y = map(int, s.split("/"))          # MM/YYYY -> last day of month
    if not 1 <= m <= 12: raise ValueError
    return (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)).isoformat()

def ask_expiry(default=None):
    while True:
        s = input(f"Expiry (YYYY-MM-DD or MM/YYYY){f' [{default}]' if default else ''}: ").strip()
        if not s and default: return default
        try: return parse_exp(s)
        except Exception: print("Bad date.")

def sh(cmd): os.system(cmd + " >/dev/null 2>&1 &")

def cfg():
    try:
        with open(CFG_FILE) as f: return json.load(f)
    except Exception: return {}

def save_cfg(c):
    with open(CFG_FILE, "w") as f: json.dump(c, f)

def shared_dir(sub):
    base = os.path.expanduser("~/storage/shared")
    d = os.path.join(base if os.path.isdir(base) else HOME, sub)
    os.makedirs(d, exist_ok=True)
    return d

# ---------- users ----------
def hp(pin, salt=None):
    salt = salt or secrets.token_hex(8)
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", pin.encode(), salt.encode(), 100000).hex()

def login():
    global USER
    if not db.execute("SELECT 1 FROM users").fetchone():
        print("First run: create the OWNER account.")
        n = ""
        while not n: n = ask("Your name")
        pin = ""
        while not pin: pin = getpass.getpass("Choose a PIN: ")
        uid = db.execute("INSERT INTO users(name,pin,role) VALUES(?,?,'owner')", (n, hp(pin))).lastrowid
        db.commit()
        USER = {"id": uid, "name": n, "role": "owner"}
        return True
    for _ in range(3):
        n = input("User: ").strip()
        pin = getpass.getpass("PIN: ")
        r = db.execute("SELECT id,name,pin,role FROM users WHERE name=?", (n,)).fetchone()
        if r and hp(pin, r[2].split("$")[0]) == r[2]:
            USER = {"id": r[0], "name": r[1], "role": r[3]}
            return True
        print("Wrong name or PIN.")
    return False

def manage_users():
    for _, n, r in db.execute("SELECT id,name,role FROM users"): print(f" - {n} ({r})")
    c = input("1 Add user  2 Reset PIN  Enter back > ").strip()
    if c == "1":
        n = ask("New user name"); pin = getpass.getpass("PIN: ")
        role = "owner" if ask("Role: attendant or owner", str, "attendant").lower() == "owner" else "attendant"
        if n and pin:
            try:
                db.execute("INSERT INTO users(name,pin,role) VALUES(?,?,?)", (n, hp(pin), role)); db.commit(); print("User added.")
            except sqlite3.IntegrityError: print("That name exists.")
    elif c == "2":
        n = ask("User name"); pin = getpass.getpass("New PIN: ")
        if pin and db.execute("UPDATE users SET pin=? WHERE name=?", (hp(pin), n)).rowcount:
            db.commit(); print("PIN changed.")
        else: print("Not changed.")

# ---------- stock helpers ----------
COLS = "id,name,sell_price,controlled,min_qty,barcode"

def valid_qty(iid):
    return db.execute("SELECT COALESCE(SUM(qty),0) FROM batches WHERE item_id=? AND expiry>=?", (iid, today())).fetchone()[0]

def find(q):
    rows = db.execute(f"SELECT {COLS} FROM items WHERE barcode=? OR name=?", (q, q)).fetchall()
    return rows or db.execute(f"SELECT {COLS} FROM items WHERE name LIKE ? ORDER BY name LIMIT 15", (f"%{q}%",)).fetchall()

def choose(rows):
    if len(rows) == 1: return rows[0]
    for i, r in enumerate(rows, 1): print(f" {i}. {r[1]}  (stock {valid_qty(r[0])})")
    n = ask("Pick number (0 = cancel)", int, 0)
    return rows[n - 1] if 1 <= n <= len(rows) else None

def pick_item(prompt="Drug name or barcode"):
    q = input(prompt + ": ").strip()
    if not q: return None
    rows = find(q)
    if not rows: print("Not found."); return None
    return choose(rows)

def supplier_id(name):
    if not name: return None
    r = db.execute("SELECT id FROM suppliers WHERE name=?", (name,)).fetchone()
    return r[0] if r else db.execute("INSERT INTO suppliers(name) VALUES(?)", (name,)).lastrowid

def customer_id(name):
    r = db.execute("SELECT id FROM customers WHERE name=?", (name,)).fetchone()
    return r[0] if r else db.execute("INSERT INTO customers(name) VALUES(?)", (name,)).lastrowid

def fefo_take(iid, qty, include_expired=False):
    """Take qty from earliest-expiring batches first. Returns total cost of units taken."""
    sql = "SELECT id,qty,cost FROM batches WHERE item_id=? AND qty>0" + ("" if include_expired else " AND expiry>=?") + " ORDER BY expiry"
    args = (iid,) if include_expired else (iid, today())
    cost, left = 0.0, qty
    for bid, bq, bc in db.execute(sql, args).fetchall():
        t = min(bq, left)
        db.execute("UPDATE batches SET qty=qty-? WHERE id=?", (t, bid))
        cost += t * (bc or 0); left -= t
        if left == 0: break
    return cost

def writeoff(iid, qty, reason):
    cost = fefo_take(iid, qty, include_expired=True)
    db.execute("INSERT INTO writeoffs(item_id,qty,cost,reason,done,user_id) VALUES(?,?,?,?,?,?)",
               (iid, qty, cost, reason, today(), USER["id"]))

# ---------- add stock ----------
def add_stock():
    q = input("Drug name or barcode: ").strip()
    if not q: return
    rows = find(q)
    if rows:
        it = choose(rows)
        if not it: return
        iid, name = it[0], it[1]
    else:
        if not yes(f"'{q}' is new. Create it?"): return
        name = ask("Drug name", str, q)
        barcode = ask("Barcode (Enter to skip)") or None
        mn = ask("Alert me when stock reaches", int, 10)
        price = ask(f"Selling price per unit ({CUR})", float, 0.0)
        ctrl = 1 if yes("Controlled / prescription-only?") else 0
        try:
            iid = db.execute("INSERT INTO items(name,barcode,min_qty,sell_price,controlled) VALUES(?,?,?,?,?)",
                             (name, barcode, mn, price, ctrl)).lastrowid
        except sqlite3.IntegrityError:
            print("A drug with that name already exists."); return
    qty = ask("Qty bought", int)
    if qty <= 0: print("Qty must be above 0."); return
    exp = ask_expiry()
    cost = ask(f"Cost per unit ({CUR})", float)
    sup = ask("Supplier (Enter to skip)")
    db.execute("INSERT INTO batches(item_id,supplier_id,qty,expiry,cost,received) VALUES(?,?,?,?,?,?)",
               (iid, supplier_id(sup), qty, exp, cost, today()))
    db.commit()
    print(f"Saved: {name} x{qty}, expires {exp}.")

# ---------- sell ----------
def sell():
    cart = []
    while True:
        q = input("Drug/barcode (Enter = done): ").strip()
        if not q: break
        rows = find(q)
        if not rows: print("Not found."); continue
        it = choose(rows)
        if not it: continue
        iid, name, price, ctrl = it[0], it[1], it[2] or 0, it[3]
        have = valid_qty(iid) - sum(c[1] for c in cart if c[0][0] == iid)
        print(f"{name}: {have} available" + ("  [CONTROLLED]" if ctrl else ""))
        if have <= 0: print("🔴 Out of stock / only expired stock left."); continue
        qty = ask("Qty", int)
        if qty <= 0 or qty > have: print("Not enough valid stock."); continue
        p = ask("Price each", float, price) if price > 0 else ask("Price each", float)
        if price == 0 and yes("Save as this drug's default price?"):
            db.execute("UPDATE items SET sell_price=? WHERE id=?", (p, iid))
        cart.append((it, qty, p))
        print(f"Cart total: {money(sum(c[1] * c[2] for c in cart))}")
    if not cart: db.commit(); return
    total = sum(c[1] * c[2] for c in cart)
    cname = ask("Customer name (Enter = walk-in)")
    if any(c[0][3] for c in cart):
        while not cname: cname = ask("Controlled drug - customer name REQUIRED")
    paid = min(ask(f"Amount paid (total {money(total)})", float, total), total)
    if paid < total:
        while not cname: cname = ask("Credit sale - customer name REQUIRED")
    cid = customer_id(cname) if cname else None
    rid = db.execute("INSERT INTO receipts(sold,user_id,customer_id,total,paid) VALUES(?,?,?,?,?)",
                     (today(), USER["id"], cid, total, paid)).lastrowid
    for it, qty, p in cart:
        cost = fefo_take(it[0], qty)
        db.execute("INSERT INTO sales(receipt_id,item_id,qty,price,cost,sold) VALUES(?,?,?,?,?,?)",
                   (rid, it[0], qty, p, cost, today()))
    db.commit()
    print(f"\nSold. Total {money(total)}, paid {money(paid)}" + (f", OWES {money(total - paid)}" if paid < total else "."))
    show_alerts(notify=True)

# ---------- alerts ----------
LOWSQL = """SELECT name,q,min_qty FROM (SELECT i.name name, i.min_qty min_qty,
    COALESCE(SUM(CASE WHEN b.expiry>=? THEN b.qty END),0) q FROM items i LEFT JOIN batches b ON b.item_id=i.id
    GROUP BY i.id) WHERE q<=min_qty ORDER BY q, name"""

def balances():
    return db.execute("""SELECT c.id, c.name,
        COALESCE((SELECT SUM(total-paid) FROM receipts WHERE customer_id=c.id),0)
        - COALESCE((SELECT SUM(amount) FROM payments WHERE customer_id=c.id),0)
        FROM customers c ORDER BY c.name""").fetchall()

def alert_lines():
    t, s = today(), (date.today() + timedelta(days=WARN_DAYS)).isoformat()
    L = []
    for name, q, mn in db.execute(LOWSQL, (t,)):
        L.append(f"🔴 OUT OF STOCK: {name}" if q == 0 else f"🟡 LOW: {name} - {q} left (min {mn})")
    for name, q, e in db.execute("SELECT i.name,b.qty,b.expiry FROM batches b JOIN items i ON i.id=b.item_id "
                                 "WHERE b.qty>0 AND b.expiry<? ORDER BY b.expiry", (t,)):
        L.append(f"⛔ EXPIRED: {name} x{q} ({e})")
    for name, q, e in db.execute("SELECT i.name,b.qty,b.expiry FROM batches b JOIN items i ON i.id=b.item_id "
                                 "WHERE b.qty>0 AND b.expiry BETWEEN ? AND ? ORDER BY b.expiry", (t, s)):
        L.append(f"🟠 EXPIRING: {name} x{q} ({e}, {(date.fromisoformat(e) - date.today()).days}d)")
    owing = [r for r in balances() if r[2] > 0.005]
    if owing: L.append(f"💸 {len(owing)} customer(s) owe {money(sum(r[2] for r in owing))}")
    return L

def shout():
    sh("termux-vibrate -d 600")
    sh("termux-tts-speak 'Warning. You have stock alerts.'")

def show_alerts(notify=False):
    L = alert_lines()
    print("\n=== ALERTS ===")
    print("\n".join(L) if L else "✅ All good")
    if L and notify: shout()
    return L

# ---------- view / search / edit ----------
def show():
    f = input("Search (Enter = all): ").strip()
    print(f"\n{'DRUG':22}{'QTY':>6}{'PRICE':>9}  NEAREST EXPIRY")
    for name, price, ctrl, q, e in db.execute("""SELECT i.name,i.sell_price,i.controlled,
        COALESCE(SUM(CASE WHEN b.expiry>=? THEN b.qty END),0), MIN(CASE WHEN b.qty>0 THEN b.expiry END)
        FROM items i LEFT JOIN batches b ON b.item_id=i.id WHERE i.name LIKE ? GROUP BY i.id ORDER BY i.name""",
                                              (today(), f"%{f}%")):
        print(f"{(name + (' Rx' if ctrl else ''))[:21]:22}{q:>6}{price or 0:>9.2f}  {e or '-'}")

def edit():
    it = pick_item()
    if not it: return
    iid = it[0]
    c = input("1 Edit drug details  2 Edit a batch > ").strip()
    if c == "1":
        r = db.execute("SELECT name,barcode,min_qty,sell_price,controlled FROM items WHERE id=?", (iid,)).fetchone()
        name = ask("Name", str, r[0]); bc = ask("Barcode", str, r[1] or "") or None
        mn = ask("Alert level", int, r[2]); pr = ask("Selling price", float, r[3])
        ctrl = 1 if ask("Controlled y/n", str, "y" if r[4] else "n").lower() == "y" else 0
        try:
            db.execute("UPDATE items SET name=?,barcode=?,min_qty=?,sell_price=?,controlled=? WHERE id=?",
                       (name, bc, mn, pr, ctrl, iid)); db.commit(); print("Updated.")
        except sqlite3.IntegrityError: print("That name is taken.")
    elif c == "2":
        bs = db.execute("SELECT b.id,b.qty,b.expiry,b.cost,COALESCE(s.name,'-') FROM batches b "
                        "LEFT JOIN suppliers s ON s.id=b.supplier_id WHERE b.item_id=? ORDER BY b.expiry", (iid,)).fetchall()
        for b in bs: print(f" #{b[0]}  qty {b[1]}  exp {b[2]}  cost {b[3]}  {b[4]}")
        bid = ask("Batch # to edit (0 = cancel)", int, 0)
        r = next((b for b in bs if b[0] == bid), None)
        if not r: return
        qty = ask("Qty", int, r[1]); exp = ask_expiry(r[2]); cost = ask("Cost", float, r[3])
        db.execute("UPDATE batches SET qty=?,expiry=?,cost=? WHERE id=?", (qty, exp, cost, bid)); db.commit(); print("Updated.")

# ---------- write-offs & stock-take ----------
def writeoffs_menu():
    c = input("1 Write off ALL expired  2 Damaged/returned/other  3 Loss history > ").strip()
    if c == "1":
        rows = db.execute("SELECT id,item_id,qty,cost FROM batches WHERE qty>0 AND expiry<?", (today(),)).fetchall()
        if not rows: print("No expired stock."); return
        lost = sum(r[2] * (r[3] or 0) for r in rows)
        if not yes(f"Remove {len(rows)} expired batch(es), loss {money(lost)}?"): return
        for bid, iid, q, cost in rows:
            db.execute("INSERT INTO writeoffs(item_id,qty,cost,reason,done,user_id) VALUES(?,?,?,?,?,?)",
                       (iid, q, q * (cost or 0), "expired", today(), USER["id"]))
            db.execute("UPDATE batches SET qty=0 WHERE id=?", (bid,))
        db.commit(); print(f"Done. Loss recorded: {money(lost)}")
    elif c == "2":
        it = pick_item()
        if not it: return
        have = db.execute("SELECT COALESCE(SUM(qty),0) FROM batches WHERE item_id=?", (it[0],)).fetchone()[0]
        qty = ask(f"Qty to remove (have {have})", int)
        if not 0 < qty <= have: print("Invalid qty."); return
        writeoff(it[0], qty, ask("Reason", str, "damaged")); db.commit(); print("Recorded.")
    elif c == "3":
        for d, n, q, cost, r, u in db.execute("SELECT w.done,i.name,w.qty,w.cost,w.reason,COALESCE(u.name,'-') FROM writeoffs w "
                                              "JOIN items i ON i.id=w.item_id LEFT JOIN users u ON u.id=w.user_id "
                                              "ORDER BY w.id DESC LIMIT 30"):
            print(f" {d} {n} x{q} {money(cost)} ({r}, {u})")

def stocktake():
    print("Count the shelf. Enter = skip, q = quit.")
    for iid, name in db.execute("SELECT id,name FROM items ORDER BY name").fetchall():
        sysq = db.execute("SELECT COALESCE(SUM(qty),0) FROM batches WHERE item_id=?", (iid,)).fetchone()[0]
        s = input(f"{name} (app says {sysq}) counted: ").strip()
        if s.lower() == "q": break
        if not s: continue
        try: d = int(s) - sysq
        except ValueError: continue
        if d < 0 and yes(f"  MISSING {-d}. Write off?"): writeoff(iid, -d, "stock-take missing")
        elif d > 0: print(f"  Surplus {d}: record it with Add stock.")
    db.commit()

# ---------- reports ----------
def profit_report():
    def loss(a): return db.execute("SELECT COALESCE(SUM(cost),0) FROM writeoffs WHERE done>=?", (a,)).fetchone()[0]
    print(f"\n{'PERIOD':9}{'SALES':>12}{'COST':>11}{'LOSSES':>10}{'PROFIT':>12}")
    for label, d in (("Today", 0), ("7 days", 6), ("30 days", 29)):
        s, c = db.execute("SELECT COALESCE(SUM(qty*price),0),COALESCE(SUM(cost),0) FROM sales WHERE sold>=?", (ago(d),)).fetchone()
        l = loss(ago(d))
        print(f"{label:9}{s:>12,.2f}{c:>11,.2f}{l:>10,.2f}{s - c - l:>12,.2f}")
    print("\nLast 7 days:")
    for d in range(6, -1, -1):
        s, c = db.execute("SELECT COALESCE(SUM(qty*price),0),COALESCE(SUM(cost),0) FROM sales WHERE sold=?", (ago(d),)).fetchone()
        print(f" {ago(d)}  sales {s:>10,.2f}  profit {s - c:>10,.2f}")
    owed = sum(r[2] for r in balances() if r[2] > 0.005)
    print(f"\nMoney owed to you: {money(owed)}")

def best_sellers():
    print("\nTOP SELLERS (30 days)")
    for n, q, rev in db.execute("SELECT i.name,SUM(s.qty),SUM(s.qty*s.price) FROM sales s JOIN items i ON i.id=s.item_id "
                                "WHERE s.sold>=? GROUP BY i.id ORDER BY 2 DESC LIMIT 10", (ago(30),)):
        print(f" {n[:22]:22} {q:>5} sold  {money(rev)}")
    print("\nDEAD STOCK (no sale in 60 days)")
    for n, q, tied in db.execute("SELECT i.name,SUM(b.qty),SUM(b.qty*b.cost) FROM items i JOIN batches b ON b.item_id=i.id "
                                 "WHERE b.qty>0 AND i.id NOT IN (SELECT item_id FROM sales WHERE sold>=?) "
                                 "GROUP BY i.id ORDER BY 3 DESC", (ago(60),)):
        print(f" {n[:22]:22} {q:>5} left  {money(tied or 0)} tied up")

def reorder_rows():
    out = []
    for iid, name, mn in db.execute("SELECT id,name,min_qty FROM items ORDER BY name").fetchall():
        have = valid_qty(iid)
        sold = db.execute("SELECT COALESCE(SUM(qty),0) FROM sales WHERE item_id=? AND sold>=?", (iid, ago(30))).fetchone()[0]
        rate = sold / 30
        if have <= mn or (rate > 0 and have / rate < 14):
            need = max(math.ceil(rate * 30) + mn - have, 1)
            sup = db.execute("SELECT COALESCE(s.name,'-'),b.cost FROM batches b LEFT JOIN suppliers s ON s.id=b.supplier_id "
                             "WHERE b.item_id=? ORDER BY b.id DESC LIMIT 1", (iid,)).fetchone() or ("-", 0)
            out.append((name, have, need, rate, sup[0], sup[1] or 0))
    return out

def reorder_list():
    rows = reorder_rows()
    if not rows: print("Nothing to reorder."); return
    print(f"\n{'DRUG':20}{'HAVE':>5}{'BUY':>5}{'/DAY':>6}  SUPPLIER   EST.COST")
    for n, h, b, r, s, c in rows: print(f"{n[:19]:20}{h:>5}{b:>5}{r:>6.1f}  {s[:10]:10} {b * c:>8.2f}")
    print(f"\nEstimated total: {money(sum(r[2] * r[5] for r in rows))}  (buys ~30 days of stock + alert level)")

def debts():
    rows = [r for r in balances() if r[2] > 0.005]
    if not rows: print("Nobody owes you."); return
    for i, (_, n, b) in enumerate(rows, 1): print(f" {i}. {n} owes {money(b)}")
    n = ask("Receive payment from # (0 = back)", int, 0)
    if 1 <= n <= len(rows):
        amt = ask("Amount received", float)
        if amt > 0:
            db.execute("INSERT INTO payments(customer_id,amount,paid_on,user_id) VALUES(?,?,?,?)",
                       (rows[n - 1][0], amt, today(), USER["id"])); db.commit(); print("Payment recorded.")

def controlled_log():
    print("\nCONTROLLED DRUG SALES (latest 30)")
    for d, n, q, c, u in db.execute("SELECT r.sold,i.name,s.qty,COALESCE(c.name,'-'),COALESCE(u.name,'-') FROM sales s "
                                    "JOIN items i ON i.id=s.item_id JOIN receipts r ON r.id=s.receipt_id "
                                    "LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN users u ON u.id=r.user_id "
                                    "WHERE i.controlled=1 ORDER BY s.id DESC LIMIT 30"):
        print(f" {d} {n} x{q}  to {c}  by {u}")

def expiry_list():
    print(f"\n{'DRUG':22}{'QTY':>5}  EXPIRY       DAYS")
    for n, q, e in db.execute("SELECT i.name,b.qty,b.expiry FROM batches b JOIN items i ON i.id=b.item_id "
                              "WHERE b.qty>0 ORDER BY b.expiry"):
        print(f"{n[:21]:22}{q:>5}  {e}  {(date.fromisoformat(e) - date.today()).days:>5}")

def reports():
    m = {"1": profit_report, "2": best_sellers, "3": reorder_list, "4": debts, "5": controlled_log, "6": expiry_list}
    print("1 Profit  2 Best sellers/dead stock  3 Reorder list  4 Debtors  5 Controlled log  6 Expiry list")
    m.get(input("> ").strip(), lambda: None)()

# ---------- telegram, backup, export ----------
def tg_send(text):
    c = cfg()
    if not (c.get("token") and c.get("chat_id")): print("Telegram not set up."); return False
    try:
        data = urllib.parse.urlencode({"chat_id": c["chat_id"], "text": text[:4000]}).encode()
        urllib.request.urlopen(f"https://api.telegram.org/bot{c['token']}/sendMessage", data, timeout=20)
        return True
    except Exception as e:
        print("Telegram failed:", e); return False

def tg_file(path):
    c = cfg()
    if not (c.get("token") and c.get("chat_id")): return False
    try:
        b = uuid.uuid4().hex
        body = (f'--{b}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n{c["chat_id"]}\r\n'
                f'--{b}\r\nContent-Disposition: form-data; name="document"; filename="{os.path.basename(path)}"\r\n'
                f'Content-Type: application/octet-stream\r\n\r\n').encode()
        with open(path, "rb") as f: body += f.read()
        body += f"\r\n--{b}--\r\n".encode()
        req = urllib.request.Request(f"https://api.telegram.org/bot{c['token']}/sendDocument", body,
                                     {"Content-Type": f"multipart/form-data; boundary={b}"})
        urllib.request.urlopen(req, timeout=60)
        return True
    except Exception as e:
        print("Telegram file failed:", e); return False

def telegram_setup():
    print("1) In Telegram, message @BotFather, send /newbot, copy the token.")
    print("2) Message your new bot once, then message @userinfobot to get your chat ID.")
    c = cfg()
    c["token"] = ask("Bot token", str, c.get("token", "")); c["chat_id"] = ask("Chat ID", str, c.get("chat_id", ""))
    save_cfg(c)
    print("Test message sent." if tg_send("✅ Pharmacy bot connected.") else "Could not send. Check token/ID and internet.")

def daily_report():
    r = db.execute("SELECT COALESCE(SUM(qty*price),0),COALESCE(SUM(cost),0) FROM sales WHERE sold=?", (ago(1),)).fetchone()
    L = [f"📋 Pharmacy report {today()}", f"Yesterday: sales {money(r[0])}, profit {money(r[0] - r[1])}", ""]
    L += alert_lines() or ["✅ No alerts"]
    rr = reorder_rows()
    if rr:
        L += ["", "🛒 REORDER:"] + [f"{n}: have {h}, buy {b} ({s})" for n, h, b, _, s, _ in rr]
    return "\n".join(L)

def backup(send=True):
    db.commit()
    d = os.path.join(HOME, "backups"); os.makedirs(d, exist_ok=True)
    p = os.path.join(d, f"pharmacy-{datetime.now():%Y%m%d-%H%M}.db")
    bk = sqlite3.connect(p); db.backup(bk); bk.close()
    shutil.copy(p, shared_dir("PharmacyBackup"))
    for old in sorted(os.listdir(d))[:-30]: os.remove(os.path.join(d, old))
    sent = tg_file(p) if send else False
    print(f"Backup saved: {p}" + (" (sent to Telegram)" if sent else ""))

def export_csv():
    d = shared_dir("PharmacyExports")
    jobs = {
        "stock.csv": ("Drug,Barcode,Controlled,Price,Qty,Expiry,Cost,Supplier",
                      "SELECT i.name,i.barcode,i.controlled,i.sell_price,b.qty,b.expiry,b.cost,COALESCE(s.name,'') FROM batches b "
                      "JOIN items i ON i.id=b.item_id LEFT JOIN suppliers s ON s.id=b.supplier_id WHERE b.qty>0 ORDER BY i.name"),
        "sales.csv": ("Date,Drug,Qty,Price,Cost,Customer,User",
                      "SELECT s.sold,i.name,s.qty,s.price,s.cost,COALESCE(c.name,''),COALESCE(u.name,'') FROM sales s "
                      "JOIN items i ON i.id=s.item_id JOIN receipts r ON r.id=s.receipt_id "
                      "LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN users u ON u.id=r.user_id ORDER BY s.id"),
    }
    for fn, (head, sql) in jobs.items():
        with open(os.path.join(d, fn), "w", newline="") as f:
            w = csv.writer(f); w.writerow(head.split(",")); w.writerows(db.execute(sql))
    print(f"Exported stock.csv and sales.csv to {d}")

# ---------- web dashboard ----------
def page():
    A = "".join(f"<li>{escape(l)}</li>" for l in alert_lines()) or "<li>✅ All good</li>"
    R = "".join(f"<tr><td>{escape(n)}</td><td>{q}</td><td>{p or 0:.2f}</td><td>{e or '-'}</td></tr>" for n, p, q, e in db.execute(
        "SELECT i.name,i.sell_price,COALESCE(SUM(CASE WHEN b.expiry>=? THEN b.qty END),0),MIN(CASE WHEN b.qty>0 THEN b.expiry END) "
        "FROM items i LEFT JOIN batches b ON b.item_id=i.id GROUP BY i.id ORDER BY i.name", (today(),)))
    return (f"<html><head><meta name=viewport content='width=device-width,initial-scale=1'><title>Pharmacy</title>"
            f"<style>body{{font-family:sans-serif;margin:12px}}td,th{{padding:4px 8px;border-bottom:1px solid #ccc;text-align:left}}</style></head>"
            f"<body><h2>Pharmacy {today()}</h2><h3>Alerts</h3><ul>{A}</ul><h3>Stock</h3>"
            f"<table><tr><th>Drug</th><th>Qty</th><th>Price</th><th>Next expiry</th></tr>{R}</table></body></html>")

def web(lan=False):
    c = cfg()
    if not c.get("web_key"): c["web_key"] = secrets.token_urlsafe(8); save_cfg(c)
    key = c["web_key"]
    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            ok = q.get("key", [""])[0] == key
            body = (page() if ok else "Forbidden").encode()
            self.send_response(200 if ok else 403)
            self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers(); self.wfile.write(body)
        def log_message(self, *a): pass
    print(f"Dashboard (read-only): http://127.0.0.1:8080/?key={key}")
    if lan: print("Other devices: use this phone's Wi-Fi IP (run: ifconfig) instead of 127.0.0.1. Not encrypted - trusted Wi-Fi only.")
    print("Ctrl+C to stop.")
    HTTPServer(("0.0.0.0" if lan else "127.0.0.1", 8080), H).serve_forever()

def settings():
    print("1 Telegram setup  2 Send report to Telegram now  3 Users  4 Backup now  5 Export CSV  6 Web dashboard info")
    c = input("> ").strip()
    if c == "1": telegram_setup()
    elif c == "2": print("Sent." if tg_send(daily_report()) else "Not sent.")
    elif c == "3": manage_users()
    elif c == "4": backup()
    elif c == "5": export_csv()
    elif c == "6": print("Run in a new Termux session:  python pharmacy.py --web   (or --web-lan)")

# ---------- main ----------
def daily():
    msg = daily_report()
    print(msg)
    tg_send(msg)
    backup(send=True)
    if alert_lines(): shout()

def main():
    if "--daily" in sys.argv: return daily()
    if "--web" in sys.argv: return web()
    if "--web-lan" in sys.argv: return web(lan=True)
    if not login(): print("Too many failed attempts."); return
    show_alerts(notify=True)
    menu = {"1": sell, "2": add_stock, "3": show, "4": lambda: show_alerts(True), "5": edit, "6": reports,
            "7": writeoffs_menu, "8": stocktake, "9": settings}
    owner_only = {"2", "5", "6", "7", "8", "9"}
    while True:
        print(f"\n[{USER['name']}] 1 Sell  2 Add stock  3 View  4 Alerts  5 Edit  6 Reports  7 Write-offs  8 Stock-take  9 Settings  0 Exit")
        c = input("> ").strip()
        if c == "0": break
        if c in owner_only and USER["role"] != "owner": print("Owner only."); continue
        menu.get(c, lambda: print("?"))()

if __name__ == "__main__":
    try: main()
    except (EOFError, KeyboardInterrupt): print("\nBye.")
    finally: db.commit()
