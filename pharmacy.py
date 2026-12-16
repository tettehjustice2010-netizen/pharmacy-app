import sqlite3
from datetime import date
from pathlib import Path


class PharmacyStore:
    def __init__(self, db_path):
        self.db_path = str(db_path)
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self._create_tables()

    def _create_tables(self):
        self.conn.execute(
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
        self.conn.commit()

    def add(self, name, manufacturer, batch, expiry, quantity, price):
        if not name.strip():
            raise ValueError("Medicine name is required")
        if not expiry.strip():
            raise ValueError("Expiry date is required")
        quantity = int(quantity)
        price = float(price)
        if quantity < 0:
            raise ValueError("Quantity cannot be negative")
        if price < 0:
            raise ValueError("Price cannot be negative")
        date.fromisoformat(expiry)
        self.conn.execute(
            """
            INSERT INTO medicines
            (name, manufacturer, batch, expiry, quantity, price)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (name.strip(), manufacturer.strip(), batch.strip(), expiry, quantity, price),
        )
        self.conn.commit()

    def sell(self, medicine_id, quantity):
        quantity = int(quantity)
        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero")
        row = self.conn.execute(
            "SELECT quantity FROM medicines WHERE id = ?", (medicine_id,)
        ).fetchone()
        if row is None:
            raise ValueError("Medicine not found")
        if quantity > row["quantity"]:
            raise ValueError("Not enough stock")
        self.conn.execute(
            "UPDATE medicines SET quantity = quantity - ? WHERE id = ?",
            (quantity, medicine_id),
        )
        self.conn.commit()

    def delete(self, medicine_id):
        self.conn.execute("DELETE FROM medicines WHERE id = ?", (medicine_id,))
        self.conn.commit()

    def list(self, query=""):
        query = query.strip()
        if query:
            like = f"%{query}%"
            return self.conn.execute(
                """
                SELECT * FROM medicines
                WHERE name LIKE ? OR manufacturer LIKE ? OR batch LIKE ?
                ORDER BY name COLLATE NOCASE
                """,
                (like, like, like),
            ).fetchall()
        return self.conn.execute(
            "SELECT * FROM medicines ORDER BY name COLLATE NOCASE"
        ).fetchall()

    def summary(self):
        total = self.conn.execute("SELECT COUNT(*) FROM medicines").fetchone()[0]
        stock = self.conn.execute("SELECT COALESCE(SUM(quantity), 0) FROM medicines").fetchone()[0]
        value = self.conn.execute(
            "SELECT COALESCE(SUM(quantity * price), 0) FROM medicines"
        ).fetchone()[0]
        today = date.today().isoformat()
        low = self.conn.execute(
            "SELECT COUNT(*) FROM medicines WHERE quantity <= 10"
        ).fetchone()[0]
        expired = self.conn.execute(
            "SELECT COUNT(*) FROM medicines WHERE expiry < ?", (today,)
        ).fetchone()[0]
        return {
            "medicines": total,
            "stock": stock,
            "value": value,
            "low": low,
            "expired": expired,
        }

    def close(self):
        self.conn.close()
