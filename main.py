from datetime import date
import traceback

from kivy.app import App
from kivy.clock import Clock
from kivy.metrics import dp
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.gridlayout import GridLayout
from kivy.uix.label import Label
from kivy.uix.popup import Popup
from kivy.uix.scrollview import ScrollView
from kivy.uix.textinput import TextInput
from kivy.uix.button import Button

COLORS = {
    "navy": (0.07, 0.14, 0.22, 1),
    "teal": (0.08, 0.61, 0.58, 1),
    "light": (0.95, 0.97, 0.98, 1),
    "white": (1, 1, 1, 1),
    "border": (0.82, 0.86, 0.88, 1),
    "danger": (0.82, 0.26, 0.25, 1),
    "warning": (0.95, 0.65, 0.20, 1),
}


class Card(BoxLayout):
    pass


class PharmacyApp(App):
    def build(self):
        self.title = "Pharmacy Manager"
        self.store = None
        try:
            from pharmacy import PharmacyStore

            self.store = PharmacyStore(self.user_data_dir + "/pharmacy.db")
            return self.build_main_screen()
        except Exception:
            return self.error_screen(traceback.format_exc())

    def build_main_screen(self):
        root = BoxLayout(orientation="vertical")
        self.root_layout = root

        header = BoxLayout(
            size_hint_y=None,
            height=dp(64),
            padding=dp(14),
            spacing=dp(10),
        )
        header.add_widget(Label(text="PHARMACY MANAGER", bold=True))
        add_button = Button(
            text="+ Add Medicine",
            size_hint_x=None,
            width=dp(140),
            background_normal="",
            background_color=COLORS["teal"],
        )
        add_button.bind(on_release=self.open_add_popup)
        header.add_widget(add_button)
        root.add_widget(header)

        self.summary_layout = GridLayout(
            cols=4,
            size_hint_y=None,
            height=dp(90),
            padding=dp(10),
            spacing=dp(8),
        )
        root.add_widget(self.summary_layout)

        search_row = BoxLayout(
            size_hint_y=None,
            height=dp(48),
            padding=[dp(10), 0, dp(10), dp(8)],
        )
        self.search = TextInput(
            hint_text="Search medicine, manufacturer or batch",
            multiline=False,
        )
        self.search.bind(text=lambda *args: Clock.schedule_once(self.refresh, 0.15))
        search_row.add_widget(self.search)
        root.add_widget(search_row)

        scroll = ScrollView()
        self.list_layout = GridLayout(
            cols=1,
            spacing=dp(7),
            size_hint_y=None,
            padding=dp(10),
        )
        self.list_layout.bind(minimum_height=self.list_layout.setter("height"))
        scroll.add_widget(self.list_layout)
        root.add_widget(scroll)

        Clock.schedule_once(self.safe_refresh)
        return root

    def safe_refresh(self, *args):
        try:
            self.refresh()
        except Exception:
            self.root_layout.clear_widgets()
            self.root_layout.add_widget(
                self.error_screen(traceback.format_exc())
            )

    def error_screen(self, details):
        try:
            with open(self.user_data_dir + "/startup-error.txt", "w", encoding="utf-8") as log:
                log.write(details)
        except OSError:
            pass

        screen = BoxLayout(
            orientation="vertical",
            padding=dp(16),
            spacing=dp(10),
        )
        screen.add_widget(
            Label(
                text="Pharmacy Manager could not start. Please share this error:",
                size_hint_y=None,
                height=dp(60),
            )
        )
        screen.add_widget(
            TextInput(
                text=details,
                readonly=True,
                multiline=True,
            )
        )
        return screen

    def make_summary_card(self, title, value, color):
        card = BoxLayout(
            orientation="vertical",
            padding=dp(8),
        )
        card.add_widget(Label(text=str(value), font_size="20sp", bold=True, color=color))
        card.add_widget(Label(text=title, font_size="12sp"))
        return card

    def refresh(self, *args):
        self.summary_layout.clear_widgets()
        summary = self.store.summary()
        cards = (
            ("Medicines", summary["medicines"], COLORS["teal"]),
            ("Total Stock", summary["stock"], COLORS["white"]),
            ("Low Stock", summary["low"], COLORS["warning"]),
            ("Expired", summary["expired"], COLORS["danger"]),
        )
        for title, value, color in cards:
            self.summary_layout.add_widget(
                self.make_summary_card(title, value, color)
            )

        self.list_layout.clear_widgets()
        rows = self.store.list(self.search.text)
        if not rows:
            self.list_layout.add_widget(
                Label(
                    text="No medicines found",
                    size_hint_y=None,
                    height=dp(90),
                    color=(0.35, 0.38, 0.40, 1),
                )
            )
            return

        for row in rows:
            item = BoxLayout(
                orientation="horizontal",
                size_hint_y=None,
                height=dp(96),
                padding=dp(10),
                spacing=dp(8),
            )
            expired = row["expiry"] < date.today().isoformat()
            status = "EXPIRED" if expired else ("LOW STOCK" if row["quantity"] <= 10 else "IN STOCK")
            status_color = COLORS["danger"] if expired else (
                COLORS["warning"] if row["quantity"] <= 10 else COLORS["teal"]
            )
            details = (
                f"{row['name']}\n"
                f"{row['manufacturer']}  |  Batch: {row['batch']}\n"
                f"Expiry: {row['expiry']}  |  Qty: {row['quantity']}  |  Rs {row['price']:.2f}"
            )
            item.add_widget(Label(
                text=details,
                halign="left",
                valign="middle",
                text_size=(dp(260), None),
            ))
            item.add_widget(Label(
                text=status,
                size_hint_x=None,
                width=dp(86),
                font_size="11sp",
                bold=True,
                color=status_color,
            ))
            sell = Button(
                text="Sell",
                size_hint_x=None,
                width=dp(58),
                background_normal="",
                background_color=COLORS["teal"],
            )
            sell.bind(on_release=lambda button, medicine=row: self.open_sell_popup(medicine))
            item.add_widget(sell)
            self.list_layout.add_widget(item)

    def open_add_popup(self, *args):
        layout = GridLayout(cols=2, spacing=dp(8), padding=dp(12), size_hint_y=None)
        layout.bind(minimum_height=layout.setter("height"))
        fields = {}
        definitions = (
            ("name", "Medicine name"),
            ("manufacturer", "Manufacturer"),
            ("batch", "Batch number"),
            ("expiry", "Expiry YYYY-MM-DD"),
            ("quantity", "Opening quantity"),
            ("price", "Price"),
        )
        for key, hint in definitions:
            layout.add_widget(Label(text=hint, size_hint_y=None, height=dp(38)))
            field = TextInput(multiline=False, size_hint_y=None, height=dp(38))
            fields[key] = field
            layout.add_widget(field)
        save = Button(
            text="Save Medicine",
            size_hint_y=None,
            height=dp(44),
            background_normal="",
            background_color=COLORS["teal"],
        )
        layout.add_widget(Label())
        layout.add_widget(save)

        popup = Popup(
            title="Add Medicine",
            content=layout,
            size_hint=(0.92, 0.75),
        )

        def save_medicine(*args):
            try:
                self.store.add(
                    fields["name"].text,
                    fields["manufacturer"].text,
                    fields["batch"].text,
                    fields["expiry"].text,
                    fields["quantity"].text or "0",
                    fields["price"].text or "0",
                )
                popup.dismiss()
                self.refresh()
            except (ValueError, Exception) as error:
                popup.title = str(error)

        save.bind(on_release=save_medicine)
        popup.open()

    def open_sell_popup(self, medicine):
        layout = BoxLayout(
            orientation="vertical",
            spacing=dp(10),
            padding=dp(12),
        )
        layout.add_widget(Label(
            text=f"{medicine['name']} — available: {medicine['quantity']}",
        ))
        quantity = TextInput(
            text="1",
            input_filter="int",
            multiline=False,
            size_hint_y=None,
            height=dp(42),
        )
        layout.add_widget(quantity)
        confirm = Button(
            text="Confirm Sale",
            size_hint_y=None,
            height=dp(44),
            background_normal="",
            background_color=COLORS["teal"],
        )
        layout.add_widget(confirm)
        popup = Popup(
            title="Sell Medicine",
            content=layout,
            size_hint=(0.88, 0.48),
        )

        def confirm_sale(*args):
            try:
                self.store.sell(medicine["id"], quantity.text)
                popup.dismiss()
                self.refresh()
            except (ValueError, Exception) as error:
                popup.title = str(error)

        confirm.bind(on_release=confirm_sale)
        popup.open()

    def on_stop(self):
        if self.store is not None:
            self.store.close()


if __name__ == "__main__":
    PharmacyApp().run()
