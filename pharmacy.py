"""Offline data layer for Pharmacy Manager (SQLite)."""

import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path

DEFAULT_SETTINGS = {
    "pharmacy_name": "My Pharmacy",
    "currency": "GHS",
    "low_stock": "10",
    "expiry_days": "60",
}

CATEGORIES = (
    "Analgesic",
    "Antibiotic",
    "Antimalarial",
    "Antihypertensive",
    "Antidiabetic",
    "Vitamin / Supplement",
    "Cough & Cold",
    "Gastrointestinal",
    "Skin care",
    "Other",
)


def parse_date(text):
    """Accept YYYY-MM-DD or DD/MM/YYYY and return an ISO date string."""
    text = (text or "").strip()
    if not text:
        raise ValueError("Expiry date is required")
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            pass
    raise ValueError("Use a date like 2027-03-31 or 31/03/2027")


def format_date(iso):
    try:
        return datetime.strptime(iso, "%Y-%m-%d").strftime("%d %b %Y")
    except (TypeError, ValueError):
        return iso or ""


class PharmacyStore:
    def __init__(self, db_path):
        self.db_path = str(db_path)
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self._migrate()

    # ------------------------------------------------------------------ schema
    def _migrate(self):
        c = self.conn
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS medicines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                manufacturer TEXT NOT NULL DEFAULT '',
                batch TEXT NOT NULL DEFAULT '',
                expiry TEXT NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 0,
                price REAL NOT NULL DEFAULT 0
            )
            """
        )
        columns = {row[1] for row in c.execute("PRAGMA table_info(medicines)")}
        if "category" not in columns:
            c.execute(
                "ALTER TABLE medicines ADD COLUMN category TEXT NOT NULL DEFAULT 'Other'"
            )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS sales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                medicine_id INTEGER,
                name TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                unit_price REAL NOT NULL,
                total REAL NOT NULL,
                sold_at TEXT NOT NULL
            )
            """
        )
        c.execute(
            "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
        )
        for key, value in DEFAULT_SETTINGS.items():
            c.execute("INSERT OR IGNORE INTO settings VALUES (?, ?)", (key, value))
        c.commit()

    # ---------------------------------------------------------------- settings
    def setting(self, key):
        row = self.conn.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
        return row[0] if row else DEFAULT_SETTINGS.get(key, "")

    def int_setting(self, key):
        try:
            return max(0, int(self.setting(key)))
        except ValueError:
            return int(DEFAULT_SETTINGS[key])

    def save_settings(self, pharmacy_name, currency, low_stock, expiry_days):
        pharmacy_name = pharmacy_name.strip() or DEFAULT_SETTINGS["pharmacy_name"]
        currency = currency.strip() or DEFAULT_SETTINGS["currency"]
        try:
            low_stock = int(low_stock)
            expiry_days = int(expiry_days)
        except ValueError:
            raise ValueError("Thresholds must be whole numbers")
        if low_stock < 0 or expiry_days < 0:
            raise ValueError("Thresholds cannot be negative")
        for key, value in (
            ("pharmacy_name", pharmacy_name),
            ("currency", currency),
            ("low_stock", str(low_stock)),
            ("expiry_days", str(expiry_days)),
        ):
            self.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES (?, ?)", (key, value)
            )
        self.conn.commit()

    # --------------------------------------------------------------- medicines
    @staticmethod
    def _clean(name, category, manufacturer, batch, expiry, quantity, price):
        name = (name or "").strip()
        if not name:
            raise ValueError("Medicine name is required")
        expiry = parse_date(expiry)
        try:
            quantity = int(str(quantity).strip() or 0)
        except ValueError:
            raise ValueError("Quantity must be a whole number")
        try:
            price = float(str(price).strip() or 0)
        except ValueError:
            raise ValueError("Price must be a number, e.g. 12.50")
        if quantity < 0:
            raise ValueError("Quantity cannot be negative")
        if price < 0:
            raise ValueError("Price cannot be negative")
        return (
            name,
            (category or "Other").strip() or "Other",
            (manufacturer or "").strip(),
            (batch or "").strip(),
            expiry,
            quantity,
            round(price, 2),
        )

    def add(self, name, category, manufacturer, batch, expiry, quantity, price):
        values = self._clean(name, category, manufacturer, batch, expiry, quantity, price)
        cur = self.conn.execute(
            """
            INSERT INTO medicines
            (name, category, manufacturer, batch, expiry, quantity, price)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            values,
        )
        self.conn.commit()
        return cur.lastrowid

    def update(self, medicine_id, name, category, manufacturer, batch, expiry, quantity, price):
        values = self._clean(name, category, manufacturer, batch, expiry, quantity, price)
        self.conn.execute(
            """
            UPDATE medicines SET name = ?, category = ?, manufacturer = ?, batch = ?,
            expiry = ?, quantity = ?, price = ? WHERE id = ?
            """,
            values + (medicine_id,),
        )
        self.conn.commit()

    def get(self, medicine_id):
        return self.conn.execute(
            "SELECT * FROM medicines WHERE id = ?", (medicine_id,)
        ).fetchone()

    def restock(self, medicine_id, quantity):
        try:
            quantity = int(quantity)
        except ValueError:
            raise ValueError("Quantity must be a whole number")
        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero")
        self.conn.execute(
            "UPDATE medicines SET quantity = quantity + ? WHERE id = ?",
            (quantity, medicine_id),
        )
        self.conn.commit()

    def sell(self, medicine_id, quantity):
        try:
            quantity = int(quantity)
        except ValueError:
            raise ValueError("Quantity must be a whole number")
        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero")
        row = self.get(medicine_id)
        if row is None:
            raise ValueError("Medicine not found")
        if quantity > row["quantity"]:
            raise ValueError(f"Only {row['quantity']} in stock")
        total = round(quantity * row["price"], 2)
        self.conn.execute(
            "UPDATE medicines SET quantity = quantity - ? WHERE id = ?",
            (quantity, medicine_id),
        )
        self.conn.execute(
            """
            INSERT INTO sales (medicine_id, name, quantity, unit_price, total, sold_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                medicine_id,
                row["name"],
                quantity,
                row["price"],
                total,
                datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            ),
        )
        self.conn.commit()
        return total

    def delete(self, medicine_id):
        self.conn.execute("DELETE FROM medicines WHERE id = ?", (medicine_id,))
        self.conn.commit()

    def status(self, row):
        """Return one of: expired, expiring, out, low, ok."""
        today = date.today().isoformat()
        soon = (date.today() + timedelta(days=self.int_setting("expiry_days"))).isoformat()
        if row["expiry"] < today:
            return "expired"
        if row["quantity"] <= 0:
            return "out"
        if row["expiry"] <= soon:
            return "expiring"
        if row["quantity"] <= self.int_setting("low_stock"):
            return "low"
        return "ok"

    def list(self, query="", status="all"):
        query = (query or "").strip()
        sql = "SELECT * FROM medicines"
        params = ()
        if query:
            like = f"%{query}%"
            sql += (
                " WHERE name LIKE ? OR manufacturer LIKE ? OR batch LIKE ?"
                " OR category LIKE ?"
            )
            params = (like, like, like, like)
        sql += " ORDER BY name COLLATE NOCASE"
        rows = self.conn.execute(sql, params).fetchall()
        if status == "all":
            return rows
        if status == "low":
            return [r for r in rows if self.status(r) in ("low", "out")]
        return [r for r in rows if self.status(r) == status]

    # ------------------------------------------------------------------- sales
    def sales(self, limit=200):
        return self.conn.execute(
            "SELECT * FROM sales ORDER BY sold_at DESC, id DESC LIMIT ?", (limit,)
        ).fetchall()

    def sales_since(self, day):
        row = self.conn.execute(
            "SELECT COUNT(*), COALESCE(SUM(total), 0) FROM sales WHERE sold_at >= ?",
            (day.isoformat(),),
        ).fetchone()
        return row[0], row[1]

    # ----------------------------------------------------------------- summary
    def summary(self):
        rows = self.conn.execute("SELECT * FROM medicines").fetchall()
        statuses = [self.status(r) for r in rows]
        today = date.today()
        sales_count, sales_total = self.sales_since(today)
        week_count, week_total = self.sales_since(today - timedelta(days=today.weekday()))
        return {
            "medicines": len(rows),
            "units": sum(r["quantity"] for r in rows),
            "value": sum(r["quantity"] * r["price"] for r in rows),
            "low": sum(1 for s in statuses if s in ("low", "out")),
            "expiring": statuses.count("expiring"),
            "expired": statuses.count("expired"),
            "today_count": sales_count,
            "today_total": sales_total,
            "week_count": week_count,
            "week_total": week_total,
        }

    def alerts(self):
        order = {"expired": 0, "out": 1, "expiring": 2, "low": 3}
        rows = [
            (self.status(r), r)
            for r in self.conn.execute("SELECT * FROM medicines").fetchall()
        ]
        rows = [(s, r) for s, r in rows if s != "ok"]
        rows.sort(key=lambda item: (order[item[0]], item[1]["expiry"]))
        return rows

    def load_sample_data(self):
        today = date.today()
        samples = (
            ("Paracetamol 500mg", "Analgesic", "Ernest Chemists", "PC2401", 420, 120, 0.50),
            ("Amoxicillin 500mg", "Antibiotic", "Kinapharma", "AM8812", 300, 8, 2.20),
            ("Artemether/Lumefantrine", "Antimalarial", "Danadams", "AL0931", 45, 36, 25.00),
            ("Amlodipine 5mg", "Antihypertensive", "Tobinco", "AD5520", 540, 60, 1.80),
            ("Metformin 500mg", "Antidiabetic", "Letap Pharmaceuticals", "MF1207", -5, 40, 1.20),
            ("Vitamin C 1000mg", "Vitamin / Supplement", "M&G Pharmaceuticals", "VC3304", 700, 95, 0.90),
            ("Cough syrup 100ml", "Cough & Cold", "Ayrton Drug", "CS7701", 210, 4, 18.50),
            ("ORS sachets", "Gastrointestinal", "Ernest Chemists", "OR6605", 365, 150, 1.50),
        )
        for name, category, maker, batch, days, qty, price in samples:
            self.add(
                name,
                category,
                maker,
                batch,
                (today + timedelta(days=days)).isoformat(),
                qty,
                price,
            )

    def close(self):
        self.conn.close()
