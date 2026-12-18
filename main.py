"""Pharmacy Manager: an offline Kivy app for small pharmacies."""

import traceback
from datetime import date, datetime

from kivy.app import App
from kivy.clock import Clock
from kivy.core.window import Window
from kivy.lang import Builder
from kivy.metrics import dp, sp
from kivy.properties import (
    BooleanProperty,
    ColorProperty,
    NumericProperty,
    StringProperty,
)
from kivy.uix.anchorlayout import AnchorLayout
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.button import Button
from kivy.uix.floatlayout import FloatLayout
from kivy.uix.gridlayout import GridLayout
from kivy.uix.label import Label
from kivy.uix.modalview import ModalView
from kivy.uix.screenmanager import FadeTransition, Screen, ScreenManager
from kivy.uix.scrollview import ScrollView
from kivy.uix.textinput import TextInput
from kivy.uix.widget import Widget

APP_VERSION = "1.1.0"


def rgb(hex_code, alpha=1.0):
    hex_code = hex_code.lstrip("#")
    return tuple(int(hex_code[i : i + 2], 16) / 255 for i in (0, 2, 4)) + (alpha,)


# Calm clinical palette: deep pharmacy green on a warm off-white.
PRIMARY = rgb("0E6B5C")
PRIMARY_DARK = rgb("0A5246")
PRIMARY_SOFT = rgb("E3F1EE")
BG = rgb("F5F6F4")
SURFACE = rgb("FFFFFF")
INK = rgb("17211F")
MUTED = rgb("5E6B68")
FAINT = rgb("8A9592")
LINE = rgb("E2E6E4")
DANGER = rgb("B42318")
DANGER_SOFT = rgb("FDECEA")
WARN = rgb("A15C07")
WARN_SOFT = rgb("FEF3DC")
OK = rgb("1B7A43")
OK_SOFT = rgb("E5F4EA")
WHITE = (1, 1, 1, 1)

STATUS_STYLE = {
    "expired": ("Expired", DANGER, DANGER_SOFT),
    "out": ("Out of stock", DANGER, DANGER_SOFT),
    "expiring": ("Expiring soon", WARN, WARN_SOFT),
    "low": ("Low stock", WARN, WARN_SOFT),
    "ok": ("In stock", OK, OK_SOFT),
}

KV = """
<Surface>:
    canvas.before:
        Color:
            rgba: self.border_color
        RoundedRectangle:
            pos: self.x - dp(1), self.y - dp(1)
            size: self.width + dp(2), self.height + dp(2)
            radius: [self.radius + dp(1)]
        Color:
            rgba: self.bg
        RoundedRectangle:
            pos: self.pos
            size: self.size
            radius: [self.radius]

<Fill>:
    canvas.before:
        Color:
            rgba: self.bg
        Rectangle:
            pos: self.pos
            size: self.size

<Text>:
    halign: "left"
    valign: "middle"
    text_size: self.width, None
    size_hint_y: None
    height: self.texture_size[1]

<Pill>:
    size_hint: None, None
    size: self.texture_size[0] + dp(20), dp(24)
    font_size: sp(11.5)
    bold: True
    canvas.before:
        Color:
            rgba: self.bg
        RoundedRectangle:
            pos: self.pos
            size: self.size
            radius: [dp(12)]

<Btn>:
    background_normal: ""
    background_down: ""
    background_color: 0, 0, 0, 0
    color: self.fg
    font_size: sp(15)
    bold: True
    size_hint_y: None
    height: dp(48)
    canvas.before:
        Color:
            rgba: self.border_color
        RoundedRectangle:
            pos: self.pos
            size: self.size
            radius: [dp(10)]
        Color:
            rgba: self.bg_down if self.state == "down" else self.bg
        RoundedRectangle:
            pos: self.x + dp(1), self.y + dp(1)
            size: self.width - dp(2), self.height - dp(2)
            radius: [dp(9)]

<Field>:
    background_normal: ""
    background_active: ""
    background_color: 1, 1, 1, 1
    foreground_color: 0.09, 0.13, 0.12, 1
    hint_text_color: 0.54, 0.58, 0.57, 1
    cursor_color: 0.05, 0.42, 0.36, 1
    selection_color: 0.05, 0.42, 0.36, 0.25
    font_size: sp(15)
    padding: [dp(12), (self.height - self.line_height) / 2]
    multiline: False
    write_tab: False
    size_hint_y: None
    height: dp(48)
    canvas.after:
        Color:
            rgba: (0.05, 0.42, 0.36, 1) if self.focus else (0.82, 0.85, 0.84, 1)
        Line:
            rounded_rectangle: (self.x, self.y, self.width, self.height, dp(9))
            width: dp(1.3) if self.focus else dp(1)

<NavButton>:
    background_normal: ""
    background_down: ""
    background_color: 0, 0, 0, 0
    color: (0.05, 0.42, 0.36, 1) if self.active else (0.37, 0.42, 0.41, 1)
    bold: self.active
    font_size: sp(13)
    canvas.before:
        Color:
            rgba: (0.05, 0.42, 0.36, 1) if self.active else (0, 0, 0, 0)
        RoundedRectangle:
            pos: self.center_x - dp(18), self.top - dp(3)
            size: dp(36), dp(3)
            radius: [dp(2)]

<Divider>:
    size_hint_y: None
    height: dp(1)
    canvas:
        Color:
            rgba: 0.89, 0.9, 0.89, 1
        Rectangle:
            pos: self.pos
            size: self.size
"""


# ---------------------------------------------------------------- primitives
class Surface(BoxLayout):
    bg = ColorProperty(SURFACE)
    border_color = ColorProperty(LINE)
    radius = NumericProperty(dp(14))


class Fill(BoxLayout):
    bg = ColorProperty(BG)


class Text(Label):
    pass


class Pill(Label):
    bg = ColorProperty(OK_SOFT)


class Btn(Button):
    bg = ColorProperty(PRIMARY)
    bg_down = ColorProperty(PRIMARY_DARK)
    fg = ColorProperty(WHITE)
    border_color = ColorProperty(PRIMARY)


class Field(TextInput):
    pass


class NavButton(Button):
    active = BooleanProperty(False)
    target = StringProperty("")


class Divider(Widget):
    pass


class Tappable(Surface):
    """A card that responds to taps."""

    def __init__(self, on_tap=None, **kwargs):
        super().__init__(**kwargs)
        self._on_tap = on_tap

    def on_touch_down(self, touch):
        if self.collide_point(*touch.pos) and self._on_tap:
            touch.ud["tap_card"] = self
            self._down_pos = touch.pos
            self.bg = rgb("F1F4F3")
        return super().on_touch_down(touch)

    def on_touch_up(self, touch):
        if touch.ud.get("tap_card") is self:
            self.bg = SURFACE
            moved = abs(touch.pos[1] - self._down_pos[1]) + abs(touch.pos[0] - self._down_pos[0])
            if self.collide_point(*touch.pos) and moved < dp(12):
                Clock.schedule_once(lambda dt: self._on_tap(), 0)
                return True
        return super().on_touch_up(touch)


def text(value, size=15, color=INK, bold=False, halign="left", **kw):
    return Text(text=str(value), font_size=sp(size), color=color, bold=bold, halign=halign, **kw)


def primary_button(label, on_press, **kw):
    button = Btn(text=label, **kw)
    button.bind(on_release=lambda *a: on_press())
    return button


def secondary_button(label, on_press, color=PRIMARY, **kw):
    button = Btn(
        text=label,
        bg=SURFACE,
        bg_down=rgb("EEF2F1"),
        fg=color,
        border_color=LINE,
        **kw,
    )
    button.bind(on_release=lambda *a: on_press())
    return button


def column(spacing=8, padding=0, **kw):
    box = BoxLayout(
        orientation="vertical",
        spacing=dp(spacing),
        padding=dp(padding) if isinstance(padding, (int, float)) else padding,
        size_hint_y=None,
        **kw,
    )
    box.bind(minimum_height=box.setter("height"))
    return box


def row(spacing=10, height=None, **kw):
    box = BoxLayout(orientation="horizontal", spacing=dp(spacing), **kw)
    if height is not None:
        box.size_hint_y = None
        box.height = dp(height)
    return box


def card(padding=16, spacing=8, **kw):
    box = Surface(
        orientation="vertical",
        padding=dp(padding),
        spacing=dp(spacing),
        size_hint_y=None,
        **kw,
    )
    box.bind(minimum_height=box.setter("height"))
    return box


def scroll_page(content):
    view = ScrollView(do_scroll_x=False, bar_width=dp(3), bar_color=rgb("0E6B5C", 0.4))
    view.add_widget(content)
    return view


def labeled(label, widget):
    box = column(spacing=6)
    box.add_widget(text(label, size=13, color=MUTED, bold=True))
    box.add_widget(widget)
    return box


def vcenter(widget, size_hint_x=None, width=None):
    box = AnchorLayout(anchor_x="right", anchor_y="center")
    if width is not None:
        box.size_hint_x = None
        box.width = width
    elif size_hint_x is not None:
        box.size_hint_x = size_hint_x
    box.add_widget(widget)
    return box


def status_pill(status):
    label, fg, bg = STATUS_STYLE[status]
    return Pill(text=label, color=fg, bg=bg)


def greeting():
    hour = datetime.now().hour
    if hour < 12:
        return "Good morning"
    if hour < 17:
        return "Good afternoon"
    return "Good evening"


# -------------------------------------------------------------------- sheets
class Sheet(ModalView):
    """A white dialog card with a title, scrollable body and action buttons."""

    def __init__(self, title, subtitle="", max_height=0.86, **kwargs):
        super().__init__(
            size_hint=(0.94, None),
            background="",
            background_color=(0, 0, 0, 0),
            overlay_color=(0.05, 0.08, 0.07, 0.55),
            auto_dismiss=True,
            **kwargs,
        )
        self.max_height = max_height
        self.panel = Surface(orientation="vertical", padding=dp(20), spacing=dp(14), radius=dp(18))
        header = column(spacing=4)
        self.title_label = text(title, size=19, bold=True)
        header.add_widget(self.title_label)
        if subtitle:
            header.add_widget(text(subtitle, size=13.5, color=MUTED))
        self.panel.add_widget(header)

        self.body = column(spacing=12)
        self.body_scroll = ScrollView(do_scroll_x=False, size_hint_y=None, bar_width=dp(3))
        self.body_scroll.add_widget(self.body)
        self.panel.add_widget(self.body_scroll)

        self.error = text("", size=13.5, color=DANGER)
        self.panel.add_widget(self.error)

        self.actions = row(spacing=10, height=48)
        self.panel.add_widget(self.actions)
        self.add_widget(self.panel)

        self.body.bind(height=self._resize)
        self.error.bind(height=self._resize)
        Window.bind(height=self._resize)
        self.bind(on_dismiss=lambda *a: Window.unbind(height=self._resize))
        Clock.schedule_once(self._resize, 0)

    def _resize(self, *args):
        chrome = dp(20) * 2 + dp(14) * 3 + self.panel.children[-1].height + dp(48) + self.error.height
        available = Window.height * self.max_height - chrome
        self.body_scroll.height = max(dp(40), min(self.body.height, available))
        self.height = self.body_scroll.height + chrome

    def show_error(self, message):
        self.error.text = str(message)

    def add_action(self, widget):
        self.actions.add_widget(widget)


# -------------------------------------------------------------------- the app
class PharmacyApp(App):
    title = "Pharmacy Manager"

    def build(self):
        Window.clearcolor = BG
        Window.softinput_mode = "below_target"
        self.store = None
        self.inventory_filter = "all"
        Builder.load_string(KV)
        try:
            from pharmacy import CATEGORIES, PharmacyStore, format_date

            self.CATEGORIES = CATEGORIES
            self.format_date = format_date
            self.store = PharmacyStore(self.user_data_dir + "/pharmacy.db")
            return self.build_shell()
        except Exception:
            return self.error_screen(traceback.format_exc())

    # ---------------------------------------------------------------- shell
    def build_shell(self):
        root = FloatLayout()
        shell = BoxLayout(orientation="vertical")
        root.add_widget(shell)

        # App bar
        bar = Fill(bg=PRIMARY, size_hint_y=None, height=dp(72), padding=[dp(20), dp(12)], orientation="vertical")
        self.bar_title = text("", size=19, color=WHITE, bold=True)
        self.bar_subtitle = text("", size=13, color=(1, 1, 1, 0.78))
        bar.add_widget(self.bar_title)
        bar.add_widget(self.bar_subtitle)
        shell.add_widget(bar)

        # Screens
        self.screens = ScreenManager(transition=FadeTransition(duration=0.12))
        self.pages = {}
        for name in ("home", "stock", "sales", "settings"):
            screen = Screen(name=name)
            self.pages[name] = screen
            self.screens.add_widget(screen)
        shell.add_widget(self.screens)

        # Bottom navigation
        nav = Fill(bg=SURFACE, size_hint_y=None, height=dp(62), orientation="vertical")
        nav.add_widget(Divider())
        tabs = row(spacing=0)
        self.nav_buttons = []
        for target, label in (
            ("home", "Overview"),
            ("stock", "Inventory"),
            ("sales", "Sales"),
            ("settings", "Settings"),
        ):
            button = NavButton(text=label, target=target)
            button.bind(on_release=lambda b: self.go(b.target))
            tabs.add_widget(button)
            self.nav_buttons.append(button)
        nav.add_widget(tabs)
        shell.add_widget(nav)

        # Toast
        self.toast = Pill(
            text="",
            color=WHITE,
            bg=rgb("17211F", 0.92),
            font_size=sp(14),
            pos_hint={"center_x": 0.5, "y": 0.1},
            opacity=0,
        )
        self.toast.bind(texture_size=lambda w, s: setattr(w, "size", (s[0] + dp(32), dp(40))))
        root.add_widget(self.toast)
        self._toast_event = None

        Clock.schedule_once(lambda dt: self.go("home"), 0)
        return root

    def go(self, name):
        try:
            for button in self.nav_buttons:
                button.active = button.target == name
            self.current = name
            self.render(name)
            self.screens.current = name
        except Exception:
            self.show_fatal(traceback.format_exc())

    def render(self, name):
        pharmacy = self.store.setting("pharmacy_name")
        today = date.today().strftime("%A, %d %B %Y")
        titles = {
            "home": (pharmacy, today),
            "stock": ("Inventory", "Medicines, stock levels and expiry dates"),
            "sales": ("Sales", "Every sale recorded on this phone"),
            "settings": ("Settings", "Pharmacy details and alert rules"),
        }
        self.bar_title.text, self.bar_subtitle.text = titles[name]
        page = self.pages[name]
        page.clear_widgets()
        page.add_widget(getattr(self, f"page_{name}")())

    def refresh(self):
        self.render(self.current)

    def notify(self, message):
        self.toast.text = message
        self.toast.opacity = 1
        if self._toast_event:
            self._toast_event.cancel()
        self._toast_event = Clock.schedule_once(lambda dt: setattr(self.toast, "opacity", 0), 2.6)

    def money(self, value):
        return f"{self.store.setting('currency')} {value:,.2f}"

    # ------------------------------------------------------------- overview
    def page_home(self):
        s = self.store.summary()
        page = column(spacing=16, padding=[dp(16), dp(18), dp(16), dp(24)])

        intro = column(spacing=4)
        intro.add_widget(text(greeting(), size=22, bold=True))
        if s["medicines"]:
            attention = s["low"] + s["expiring"] + s["expired"]
            line = (
                f"{attention} item{'s' if attention != 1 else ''} need your attention today."
                if attention
                else "All medicines are in good standing."
            )
        else:
            line = "Add your first medicine to start tracking stock and sales."
        intro.add_widget(text(line, size=14.5, color=MUTED))
        page.add_widget(intro)

        # Headline sales card
        hero = Surface(
            orientation="vertical",
            bg=PRIMARY,
            border_color=PRIMARY,
            padding=dp(18),
            spacing=dp(4),
            size_hint_y=None,
            radius=dp(16),
        )
        hero.bind(minimum_height=hero.setter("height"))
        hero.add_widget(text("Today's sales", size=13.5, color=(1, 1, 1, 0.8), bold=True))
        hero.add_widget(text(self.money(s["today_total"]), size=30, color=WHITE, bold=True))
        hero.add_widget(
            text(
                f"{s['today_count']} sale{'s' if s['today_count'] != 1 else ''} today  ·  "
                f"{self.money(s['week_total'])} this week",
                size=13.5,
                color=(1, 1, 1, 0.8),
            )
        )
        page.add_widget(hero)

        # Stat grid
        grid = GridLayout(cols=2, spacing=dp(12), size_hint_y=None)
        grid.bind(minimum_height=grid.setter("height"))
        stats = (
            ("Medicines", f"{s['medicines']}", f"{s['units']:,} units in stock", INK, "all"),
            ("Stock value", self.money(s["value"]), "at selling price", INK, "all"),
            ("Low stock", f"{s['low']}", f"at or below {self.store.int_setting('low_stock')} units", WARN if s["low"] else INK, "low"),
            ("Expiring / expired", f"{s['expiring']} / {s['expired']}", f"within {self.store.int_setting('expiry_days')} days", DANGER if s["expired"] else (WARN if s["expiring"] else INK), "expired" if s["expired"] else "expiring"),
        )
        for title, value, note, color, flt in stats:
            stat = Tappable(
                on_tap=lambda f=flt: self.open_inventory(f),
                orientation="vertical",
                padding=dp(14),
                spacing=dp(4),
                size_hint_y=None,
            )
            stat.bind(minimum_height=stat.setter("height"))
            stat.add_widget(text(title, size=12.5, color=MUTED, bold=True))
            stat.add_widget(text(value, size=20, color=color, bold=True))
            stat.add_widget(text(note, size=12, color=FAINT))
            grid.add_widget(stat)
        page.add_widget(grid)

        actions = row(spacing=12, height=50)
        actions.add_widget(primary_button("Record a sale", self.open_sale_picker))
        actions.add_widget(secondary_button("Add medicine", lambda: self.open_medicine_form()))
        page.add_widget(actions)

        # Attention list
        alerts = self.store.alerts()
        section = card(padding=16, spacing=12)
        head = row(height=24)
        head.add_widget(text("Needs attention", size=16, bold=True))
        if alerts:
            head.add_widget(text(f"{len(alerts)} item{'s' if len(alerts) != 1 else ''}", size=13, color=MUTED, halign="right"))
        section.add_widget(head)
        if not s["medicines"]:
            section.add_widget(
                text(
                    "Your inventory is empty. Add medicines one by one, or load a sample list to explore the app.",
                    size=14,
                    color=MUTED,
                )
            )
            section.add_widget(secondary_button("Load sample medicines", self.load_samples))
        elif not alerts:
            section.add_widget(text("Nothing is expired, expiring soon or running low.", size=14, color=MUTED))
        else:
            for i, (status, med) in enumerate(alerts[:6]):
                if i:
                    section.add_widget(Divider())
                section.add_widget(self.alert_row(status, med))
            if len(alerts) > 6:
                section.add_widget(secondary_button(f"View all {len(alerts)}", lambda: self.open_inventory("low")))
        page.add_widget(section)

        # Recent sales
        recent = self.store.sales(limit=4)
        if recent:
            sales_card = card(padding=16, spacing=12)
            sales_card.add_widget(text("Recent sales", size=16, bold=True))
            for i, sale in enumerate(recent):
                if i:
                    sales_card.add_widget(Divider())
                sales_card.add_widget(self.sale_row(sale))
            page.add_widget(sales_card)

        return scroll_page(page)

    def alert_row(self, status, med):
        if status == "expired":
            reason = f"Expired on {self.format_date(med['expiry'])}"
        elif status == "expiring":
            days = (date.fromisoformat(med["expiry"]) - date.today()).days
            reason = f"Expires in {days} day{'s' if days != 1 else ''}  ·  {med['quantity']} left"
        elif status == "out":
            reason = "No units left"
        else:
            reason = f"Only {med['quantity']} unit{'s' if med['quantity'] != 1 else ''} left"
        line = Tappable(
            on_tap=lambda m=med["id"]: self.open_medicine(m),
            orientation="horizontal",
            spacing=dp(10),
            size_hint_y=None,
            height=dp(52),
            bg=SURFACE,
            border_color=SURFACE,
            radius=dp(8),
        )
        info = BoxLayout(orientation="vertical", spacing=dp(2))
        info.add_widget(text(med["name"], size=15, bold=True))
        info.add_widget(text(reason, size=13, color=MUTED))
        line.add_widget(info)
        pill_box = AnchorLayout(anchor_x="right", anchor_y="center", size_hint_x=None, width=dp(112))
        pill_box.add_widget(status_pill(status))
        line.add_widget(pill_box)
        return line

    def load_samples(self):
        self.store.load_sample_data()
        self.notify("Sample medicines added")
        self.refresh()

    # ------------------------------------------------------------ inventory
    def open_inventory(self, status="all"):
        self.inventory_filter = status
        self.go("stock")

    def page_stock(self):
        outer = BoxLayout(orientation="vertical", padding=[dp(16), dp(14), dp(16), 0], spacing=dp(12))

        top = row(spacing=10, height=48)
        self.search = Field(hint_text="Search name, category or batch")
        self.search.text = getattr(self, "_search_text", "")
        self.search.bind(text=self._on_search)
        top.add_widget(self.search)
        top.add_widget(primary_button("+ Add", lambda: self.open_medicine_form(), size_hint_x=None, width=dp(92)))
        outer.add_widget(top)

        s = self.store.summary()
        chips = row(spacing=8, height=36)
        for key, label in (
            ("all", f"All {s['medicines']}"),
            ("low", f"Low {s['low']}"),
            ("expiring", f"Expiring {s['expiring']}"),
            ("expired", f"Expired {s['expired']}"),
        ):
            active = self.inventory_filter == key
            chip = Btn(
                text=label,
                height=dp(36),
                font_size=sp(13),
                bg=PRIMARY if active else SURFACE,
                bg_down=PRIMARY_DARK if active else rgb("EEF2F1"),
                fg=WHITE if active else MUTED,
                border_color=PRIMARY if active else LINE,
            )
            chip.bind(on_release=lambda b, k=key: self.set_filter(k))
            chips.add_widget(chip)
        outer.add_widget(chips)

        self.stock_list = column(spacing=10, padding=[0, 0, 0, dp(20)])
        outer.add_widget(scroll_page(self.stock_list))
        self.fill_stock_list()
        return outer

    def _on_search(self, field, value):
        self._search_text = value
        if getattr(self, "_search_event", None):
            self._search_event.cancel()
        self._search_event = Clock.schedule_once(lambda dt: self.fill_stock_list(), 0.2)

    def set_filter(self, key):
        self.inventory_filter = key
        self.render("stock")

    def fill_stock_list(self):
        self.stock_list.clear_widgets()
        rows = self.store.list(self.search.text, self.inventory_filter)
        if not rows:
            empty = card(padding=20, spacing=6)
            if self.search.text.strip():
                empty.add_widget(text("No matches", size=16, bold=True))
                empty.add_widget(text("Try a different name, category or batch number.", size=14, color=MUTED))
            elif self.inventory_filter != "all":
                empty.add_widget(text("Nothing here", size=16, bold=True))
                empty.add_widget(text("No medicines match this filter right now.", size=14, color=MUTED))
            else:
                empty.add_widget(text("No medicines yet", size=16, bold=True))
                empty.add_widget(text("Tap + Add to record your first medicine.", size=14, color=MUTED))
            self.stock_list.add_widget(empty)
            return
        for med in rows:
            self.stock_list.add_widget(self.medicine_card(med))

    def medicine_card(self, med):
        status = self.store.status(med)
        item = Tappable(
            on_tap=lambda m=med["id"]: self.open_medicine(m),
            orientation="vertical",
            padding=[dp(16), dp(14)],
            spacing=dp(8),
            size_hint_y=None,
        )
        item.bind(minimum_height=item.setter("height"))

        top = row(spacing=8, height=26)
        top.add_widget(text(med["name"], size=16, bold=True, shorten=True, shorten_from="right"))
        pill_box = AnchorLayout(anchor_x="right", size_hint_x=None, width=dp(112))
        pill_box.add_widget(status_pill(status))
        top.add_widget(pill_box)
        item.add_widget(top)

        details = [med["category"] or "Other"]
        if med["batch"]:
            details.append(f"Batch {med['batch']}")
        item.add_widget(text("  ·  ".join(details), size=13, color=MUTED))

        bottom = row(spacing=8, height=22)
        expiry_color = DANGER if status == "expired" else (WARN if status == "expiring" else MUTED)
        bottom.add_widget(text(f"Expires {self.format_date(med['expiry'])}", size=13, color=expiry_color))
        bottom.add_widget(
            text(
                f"{med['quantity']:,} units  ·  {self.money(med['price'])}",
                size=13.5,
                bold=True,
                halign="right",
            )
        )
        item.add_widget(bottom)
        return item

    # ------------------------------------------------------- medicine detail
    def open_medicine(self, medicine_id):
        med = self.store.get(medicine_id)
        if med is None:
            return
        status = self.store.status(med)
        sheet = Sheet(med["name"], subtitle=med["manufacturer"] or med["category"])

        pill_row = row(height=26)
        pill_row.add_widget(status_pill(status))
        pill_row.add_widget(Widget())
        sheet.body.add_widget(pill_row)

        facts = card(padding=14, spacing=10, bg=BG, border_color=BG)
        for label, value in (
            ("Category", med["category"] or "Other"),
            ("Manufacturer", med["manufacturer"] or "Not recorded"),
            ("Batch number", med["batch"] or "Not recorded"),
            ("Expiry date", self.format_date(med["expiry"])),
            ("In stock", f"{med['quantity']:,} units"),
            ("Unit price", self.money(med["price"])),
            ("Stock value", self.money(med["quantity"] * med["price"])),
        ):
            line = row(height=22)
            line.add_widget(text(label, size=14, color=MUTED))
            line.add_widget(text(value, size=14, bold=True, halign="right"))
            facts.add_widget(line)
        sheet.body.add_widget(facts)

        more = row(spacing=10, height=48)
        more.add_widget(secondary_button("Restock", lambda: (sheet.dismiss(), self.open_restock(med["id"]))))
        more.add_widget(secondary_button("Edit", lambda: (sheet.dismiss(), self.open_medicine_form(med["id"]))))
        more.add_widget(secondary_button("Delete", lambda: (sheet.dismiss(), self.confirm_delete(med["id"])), color=DANGER))
        sheet.body.add_widget(more)

        sheet.add_action(secondary_button("Close", sheet.dismiss, color=MUTED))
        sell = primary_button("Sell", lambda: (sheet.dismiss(), self.open_sell(med["id"])))
        if med["quantity"] <= 0 or status == "expired":
            sell.disabled = True
            sell.opacity = 0.45
        sheet.add_action(sell)
        sheet.open()

    def open_medicine_form(self, medicine_id=None):
        med = self.store.get(medicine_id) if medicine_id else None
        sheet = Sheet(
            "Edit medicine" if med else "Add medicine",
            subtitle="Fields marked * are required.",
        )
        fields = {}

        def add_field(key, label, hint="", value="", input_filter=None):
            field = Field(hint_text=hint, text=str(value), input_filter=input_filter)
            fields[key] = field
            sheet.body.add_widget(labeled(label, field))
            return field

        add_field("name", "Medicine name *", "e.g. Paracetamol 500mg", med["name"] if med else "")

        sheet.body.add_widget(text("Category", size=13, color=MUTED, bold=True))
        chosen = {"value": (med["category"] if med else "") or "Analgesic"}
        grid = GridLayout(cols=2, spacing=dp(8), size_hint_y=None)
        grid.bind(minimum_height=grid.setter("height"))
        chips = []

        def pick(button):
            chosen["value"] = button.text
            for chip in chips:
                on = chip.text == chosen["value"]
                chip.bg = PRIMARY_SOFT if on else SURFACE
                chip.fg = PRIMARY if on else MUTED
                chip.border_color = PRIMARY if on else LINE

        for name in self.CATEGORIES:
            chip = Btn(text=name, height=dp(38), font_size=sp(13), bg=SURFACE, bg_down=rgb("EEF2F1"), fg=MUTED, border_color=LINE)
            chip.bind(on_release=pick)
            chips.append(chip)
            grid.add_widget(chip)
        sheet.body.add_widget(grid)
        pick(type("C", (), {"text": chosen["value"]})())

        add_field("manufacturer", "Manufacturer", "e.g. Ernest Chemists", med["manufacturer"] if med else "")
        add_field("batch", "Batch number", "e.g. PC2401", med["batch"] if med else "")
        add_field("expiry", "Expiry date *", "YYYY-MM-DD or DD/MM/YYYY", med["expiry"] if med else "")
        pair = row(spacing=10)
        pair.size_hint_y = None
        q = labeled("Quantity in stock", Field(hint_text="0", text=str(med["quantity"]) if med else "", input_filter="int"))
        p = labeled(f"Unit price ({self.store.setting('currency')})", Field(hint_text="0.00", text=f"{med['price']:.2f}" if med else "", input_filter="float"))
        fields["quantity"] = q.children[0]
        fields["price"] = p.children[0]
        pair.add_widget(q)
        pair.add_widget(p)
        q.bind(height=lambda w, h: setattr(pair, "height", h))
        sheet.body.add_widget(pair)

        def save():
            try:
                values = (
                    fields["name"].text,
                    chosen["value"],
                    fields["manufacturer"].text,
                    fields["batch"].text,
                    fields["expiry"].text,
                    fields["quantity"].text,
                    fields["price"].text,
                )
                if med:
                    self.store.update(med["id"], *values)
                    self.notify("Medicine updated")
                else:
                    self.store.add(*values)
                    self.notify("Medicine added")
                sheet.dismiss()
                self.refresh()
            except Exception as error:
                sheet.show_error(error)

        sheet.add_action(secondary_button("Cancel", sheet.dismiss, color=MUTED))
        sheet.add_action(primary_button("Save", save))
        sheet.open()

    def open_restock(self, medicine_id):
        med = self.store.get(medicine_id)
        sheet = Sheet("Restock", subtitle=f"{med['name']}  ·  {med['quantity']:,} units now")
        amount = Field(hint_text="Units received", input_filter="int")
        sheet.body.add_widget(labeled("Units received", amount))

        def save():
            try:
                self.store.restock(med["id"], amount.text or "0")
                sheet.dismiss()
                self.notify(f"Added {int(amount.text):,} units")
                self.refresh()
            except Exception as error:
                sheet.show_error(error)

        sheet.add_action(secondary_button("Cancel", sheet.dismiss, color=MUTED))
        sheet.add_action(primary_button("Add stock", save))
        sheet.open()

    def confirm_delete(self, medicine_id):
        med = self.store.get(medicine_id)
        sheet = Sheet("Delete medicine?", subtitle=f"{med['name']} will be removed from your inventory. Past sales stay in your records.")

        def delete():
            self.store.delete(med["id"])
            sheet.dismiss()
            self.notify("Medicine deleted")
            self.refresh()

        sheet.add_action(secondary_button("Keep", sheet.dismiss, color=MUTED))
        sheet.add_action(Btn(text="Delete", bg=DANGER, bg_down=rgb("8F1C13"), border_color=DANGER, on_release=lambda *a: delete()))
        sheet.open()

    # ----------------------------------------------------------------- sell
    def open_sale_picker(self):
        meds = [m for m in self.store.list() if m["quantity"] > 0 and self.store.status(m) != "expired"]
        if not meds:
            self.notify("No medicines available to sell")
            return
        sheet = Sheet("Record a sale", subtitle="Choose the medicine being sold.")
        search = Field(hint_text="Search medicines")
        sheet.body.add_widget(search)
        results = column(spacing=8)
        sheet.body.add_widget(results)

        def fill(*args):
            results.clear_widgets()
            query = search.text.strip().lower()
            shown = [m for m in meds if query in m["name"].lower() or query in (m["category"] or "").lower()]
            if not shown:
                results.add_widget(text("No matches", size=14, color=MUTED))
            for med in shown[:40]:
                option = Tappable(
                    on_tap=lambda m=med["id"]: (sheet.dismiss(), self.open_sell(m)),
                    orientation="horizontal",
                    padding=[dp(14), dp(10)],
                    size_hint_y=None,
                    height=dp(58),
                    radius=dp(10),
                )
                info = BoxLayout(orientation="vertical")
                info.add_widget(text(med["name"], size=15, bold=True, shorten=True))
                info.add_widget(text(f"{med['quantity']:,} in stock", size=12.5, color=MUTED))
                option.add_widget(info)
                option.add_widget(vcenter(text(self.money(med["price"]), size=14, bold=True, halign="right"), size_hint_x=0.42))
                results.add_widget(option)

        search.bind(text=fill)
        fill()
        sheet.add_action(secondary_button("Cancel", sheet.dismiss, color=MUTED))
        sheet.open()

    def open_sell(self, medicine_id):
        med = self.store.get(medicine_id)
        sheet = Sheet("Sell medicine", subtitle=f"{med['name']}  ·  {med['quantity']:,} in stock")
        qty = Field(text="1", input_filter="int")
        sheet.body.add_widget(labeled("Quantity", qty))

        stepper = row(spacing=10, height=44)
        total = text("", size=22, bold=True, halign="right")

        def update(*args):
            try:
                n = int(qty.text or 0)
            except ValueError:
                n = 0
            total.text = self.money(max(n, 0) * med["price"])

        def bump(delta):
            try:
                n = int(qty.text or 0) + delta
            except ValueError:
                n = 1
            qty.text = str(min(max(n, 1), med["quantity"]))

        stepper.add_widget(secondary_button("-1", lambda: bump(-1), height=dp(44)))
        stepper.add_widget(secondary_button("+1", lambda: bump(1), height=dp(44)))
        stepper.add_widget(secondary_button("+10", lambda: bump(10), height=dp(44)))
        sheet.body.add_widget(stepper)

        summary = card(padding=14, spacing=4, bg=PRIMARY_SOFT, border_color=PRIMARY_SOFT)
        line = row(height=32)
        line.add_widget(text("Total", size=15, color=PRIMARY_DARK, bold=True))
        total.color = PRIMARY_DARK
        line.add_widget(total)
        summary.add_widget(line)
        summary.add_widget(text(f"Unit price {self.money(med['price'])}", size=13, color=MUTED))
        sheet.body.add_widget(summary)
        qty.bind(text=update)
        update()

        def confirm():
            try:
                amount = self.store.sell(med["id"], qty.text or "0")
                sheet.dismiss()
                self.notify(f"Sale recorded: {self.money(amount)}")
                self.refresh()
            except Exception as error:
                sheet.show_error(error)

        sheet.add_action(secondary_button("Cancel", sheet.dismiss, color=MUTED))
        sheet.add_action(primary_button("Confirm sale", confirm))
        sheet.open()

    # ---------------------------------------------------------------- sales
    def sale_row(self, sale):
        line = row(spacing=10, height=46)
        info = BoxLayout(orientation="vertical", spacing=dp(2))
        info.add_widget(text(sale["name"], size=15, bold=True, shorten=True))
        when = datetime.strptime(sale["sold_at"], "%Y-%m-%d %H:%M:%S")
        stamp = when.strftime("%H:%M") if when.date() == date.today() else when.strftime("%d %b, %H:%M")
        info.add_widget(text(f"{sale['quantity']} × {self.money(sale['unit_price'])}  ·  {stamp}", size=12.5, color=MUTED))
        line.add_widget(info)
        line.add_widget(vcenter(text(self.money(sale["total"]), size=15, bold=True, halign="right"), size_hint_x=0.4))
        return line

    def page_sales(self):
        s = self.store.summary()
        page = column(spacing=16, padding=[dp(16), dp(18), dp(16), dp(24)])

        grid = GridLayout(cols=2, spacing=dp(12), size_hint_y=None)
        grid.bind(minimum_height=grid.setter("height"))
        for title, value, note in (
            ("Today", self.money(s["today_total"]), f"{s['today_count']} sale{'s' if s['today_count'] != 1 else ''}"),
            ("This week", self.money(s["week_total"]), f"{s['week_count']} sale{'s' if s['week_count'] != 1 else ''}"),
        ):
            stat = card(padding=14, spacing=4)
            stat.add_widget(text(title, size=12.5, color=MUTED, bold=True))
            stat.add_widget(text(value, size=20, bold=True))
            stat.add_widget(text(note, size=12, color=FAINT))
            grid.add_widget(stat)
        page.add_widget(grid)

        page.add_widget(primary_button("Record a sale", self.open_sale_picker))

        history = card(padding=16, spacing=12)
        history.add_widget(text("Sales history", size=16, bold=True))
        sales = self.store.sales(limit=200)
        if not sales:
            history.add_widget(text("No sales yet. Sales you record will appear here with the time and amount.", size=14, color=MUTED))
        last_day = None
        for sale in sales:
            day = sale["sold_at"][:10]
            if day != last_day:
                label = "Today" if day == date.today().isoformat() else self.format_date(day)
                history.add_widget(text(label, size=12.5, color=PRIMARY, bold=True))
                last_day = day
            history.add_widget(self.sale_row(sale))
        page.add_widget(history)
        return scroll_page(page)

    # ------------------------------------------------------------- settings
    def page_settings(self):
        page = column(spacing=16, padding=[dp(16), dp(18), dp(16), dp(24)])

        details = card(padding=16, spacing=14)
        details.add_widget(text("Pharmacy details", size=16, bold=True))
        name = Field(text=self.store.setting("pharmacy_name"), hint_text="Pharmacy name")
        currency = Field(text=self.store.setting("currency"), hint_text="GHS")
        details.add_widget(labeled("Pharmacy name", name))
        details.add_widget(labeled("Currency label", currency))
        page.add_widget(details)

        rules = card(padding=16, spacing=14)
        rules.add_widget(text("Alert rules", size=16, bold=True))
        low = Field(text=str(self.store.int_setting("low_stock")), input_filter="int")
        days = Field(text=str(self.store.int_setting("expiry_days")), input_filter="int")
        rules.add_widget(labeled("Low stock when units are at or below", low))
        rules.add_widget(labeled("Warn this many days before expiry", days))
        page.add_widget(rules)

        error = text("", size=13.5, color=DANGER)

        def save():
            try:
                self.store.save_settings(name.text, currency.text, low.text, days.text)
                error.text = ""
                self.notify("Settings saved")
                self.render("settings")
            except Exception as exc:
                error.text = str(exc)

        page.add_widget(error)
        page.add_widget(primary_button("Save settings", save))

        about = card(padding=16, spacing=6)
        about.add_widget(text("About", size=16, bold=True))
        about.add_widget(
            text(
                f"Pharmacy Manager {APP_VERSION}. Works fully offline: your medicines, "
                "sales and settings are stored only on this phone, so no internet "
                "connection is needed.",
                size=14,
                color=MUTED,
            )
        )
        page.add_widget(about)
        return scroll_page(page)

    # --------------------------------------------------------------- errors
    def show_fatal(self, details):
        root = self.root
        if root is not None:
            root.clear_widgets()
            root.add_widget(self.error_screen(details))

    def error_screen(self, details):
        try:
            with open(self.user_data_dir + "/startup-error.txt", "w", encoding="utf-8") as log:
                log.write(details)
        except OSError:
            pass
        screen = BoxLayout(orientation="vertical", padding=dp(16), spacing=dp(10))
        screen.add_widget(
            Label(
                text="Pharmacy Manager hit a problem. Please share this error:",
                size_hint_y=None,
                height=dp(60),
            )
        )
        screen.add_widget(TextInput(text=details, readonly=True, multiline=True))
        return screen

    def on_stop(self):
        if self.store is not None:
            self.store.close()


if __name__ == "__main__":
    PharmacyApp().run()
