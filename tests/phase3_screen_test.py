import asyncio
import importlib.util
from pathlib import Path
import sys
import unittest

REPO = Path(__file__).resolve().parent.parent
VOICE_PKG = REPO / "resources" / "stonic-voice"
OVERLAY_DIR = VOICE_PKG / "overlay"
if str(VOICE_PKG) not in sys.path:
    sys.path.insert(0, str(VOICE_PKG))

from stonic_voice import hands, screen  # noqa: E402
from stonic_voice.config import ScreenLimits  # noqa: E402


class _FakeTurn:
    def __init__(self, owes: bool = False) -> None:
        self._owes = owes
        self._seq = 1

    def current_tool_id(self):
        return "tool-1"

    def message_seq(self) -> int:
        return self._seq

    def later_tool_names(self, tool_id):
        return []

    def owes_line(self) -> bool:
        return self._owes


class _FakeHands:
    def __init__(self, mons=None) -> None:
        self.available = True
        self._monitors = list(mons or [
            hands.Monitor(1, 0, 0, 1920, 1080, True),
            hands.Monitor(2, -1920, 0, 1920, 1080, False),
        ])
        self.calls: list[tuple[str, tuple, dict]] = []

    async def run(self, fn, *args, **kwargs):
        return fn(*args, **kwargs)

    def cancel(self):
        self.calls.append(("cancel", (), {}))

    def resume(self):
        self.calls.append(("resume", (), {}))

    def forget_cursor(self):
        self.calls.append(("forget_cursor", (), {}))

    def monitors(self):
        return list(self._monitors)

    def active_monitor(self, monitors=None):
        return self._monitors[0] if self._monitors else None

    def window_map(self, monitors=None):
        return {2: ["Visual Studio Code"]}

    def capture(self, max_dim, quality=85, multiple=1, area=None):
        self.calls.append(("capture", (max_dim, quality, multiple, area), {}))
        return hands.Shot(data=b"jpeg", width=1366, height=768)

    def zoom(self, box, max_dim, quality=90, area=None):
        self.calls.append(("zoom", (box, max_dim, quality, area), {}))
        return hands.Shot(data=b"zoom", width=800, height=600)

    def click(self, fx, fy, button="left", count=1, modifiers=None, area=None):
        self.calls.append(("click", (fx, fy, button, count, modifiers, area), {}))

    def drag(self, start, end, modifiers=None, area=None, end_area=None):
        self.calls.append(("drag", (start, end, modifiers, area, end_area), {}))

    def user_moved(self):
        return False


class Phase3HandsAndScreenTests(unittest.TestCase):
    def test_monitor_numbering_and_virtual_math(self):
        mons = hands.number_monitors([
            ((-1920, 0, 1920, 1080), False),
            ((0, 0, 1920, 1080), True),
            ((1920, 0, 1920, 1080), False),
        ])
        self.assertEqual([m.number for m in mons], [1, 2, 3])
        self.assertTrue(mons[0].primary)
        self.assertEqual(hands.where_is(mons[0], mons[0]), "main screen")
        self.assertEqual(hands.where_is(mons[1], mons[0]), "left of 1")
        self.assertEqual(hands.where_is(mons[2], mons[0]), "right of 1")

        vx, vy = hands.to_virtual(0.5, 0.5, mons[1].area)
        self.assertEqual((vx, vy), (-960, 540))
        desktop = (-1920, 0, 5760, 1080)
        ax, ay = hands.to_absolute(-1920, 0, desktop)
        self.assertEqual((ax, ay), (0, 0))
        bx, by = hands.to_absolute(3839, 1079, desktop)
        self.assertEqual((bx, by), (65535, 65535))

        self.assertEqual(hands.clean_title("Program Manager"), "")
        self.assertEqual(hands.clean_title("  Hello   World  "), "Hello World")

    def test_screen_tools_multimonitor_flow(self):
        events: list[tuple[str, dict]] = []
        fh = _FakeHands()
        limits = ScreenLimits(settle_ms=0, between_ms=0, screens="all", max_wide_looks=2)
        st = screen.ScreenTools(aim="claude", hands=fh, limits=limits, emit=lambda ev, **kw: events.append((ev, kw)))
        turn = _FakeTurn(owes=True)
        st.bind(turn)

        res_all = asyncio.run(st.call("screenshot", {"monitor": "all"}))
        self.assertFalse(res_all["is_error"])
        self.assertIn("Screens 1, 2", res_all["content"][0]["text"])
        self.assertIn(screen.SAY_FIRST.strip(), res_all["content"][0]["text"])

        res_fail = asyncio.run(st.call("left_click", {"coordinate": [100, 100], "target": "Btn"}))
        self.assertTrue(res_fail["is_error"])
        self.assertIn("monitor", res_fail["content"][0]["text"])

        turn._seq += 1
        res_click = asyncio.run(st.call("left_click", {"coordinate": [683, 384], "target": "Btn", "monitor": 2}))
        self.assertFalse(res_click["is_error"])
        click_calls = [c for c in fh.calls if c[0] == "click"]
        self.assertEqual(click_calls[-1][1][5], (-1920, 0, 1920, 1080))
        where_events = [kw for _ev, kw in events if kw.get("phase") == "where"]
        self.assertTrue(where_events)
        self.assertEqual(where_events[-1]["area"], [-1920, 0, 1920, 1080])

        turn._seq += 1
        res_all2 = asyncio.run(st.call("screenshot", {"monitor": "all"}))
        self.assertFalse(res_all2["is_error"])

        turn._seq += 1
        res_drag = asyncio.run(st.call("left_click_drag", {
            "start_coordinate": [100, 100],
            "start_monitor": 2,
            "coordinate": [200, 200],
            "monitor": 1,
            "target": "Dropzone",
        }))
        self.assertFalse(res_drag["is_error"])
        drag_calls = [c for c in fh.calls if c[0] == "drag"]
        self.assertEqual(drag_calls[-1][1][3], (-1920, 0, 1920, 1080))
        self.assertEqual(drag_calls[-1][1][4], (0, 0, 1920, 1080))

        # Screens changed mid-turn detection
        turn._seq += 1
        fh._monitors = [hands.Monitor(1, 0, 0, 2560, 1440, True)]
        res_changed = asyncio.run(st.call("left_click", {"coordinate": [50, 50], "target": "Btn"}))
        self.assertTrue(res_changed["is_error"])
        self.assertIn("screens changed", res_changed["content"][0]["text"])

        st.turn_ended(False, unfinished="max_steps")
        end_events = [kw for _ev, kw in events if kw.get("phase") == "end"]
        self.assertEqual(end_events[-1]["status"], "max_steps")

    def test_main_only_privacy_guard(self):
        fh = _FakeHands()
        limits = ScreenLimits(settle_ms=0, between_ms=0, screens="main", max_wide_looks=2)
        st = screen.ScreenTools(aim="claude", hands=fh, limits=limits, emit=lambda *a, **k: None)
        res = asyncio.run(st.call("screenshot", {"monitor": "2"}))
        self.assertTrue(res["is_error"])
        self.assertIn("stays private", res["content"][0]["text"])

    def test_overlay_valid_area(self):
        spec = importlib.util.spec_from_file_location("voice_overlay_hud", OVERLAY_DIR / "overlay_hud.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.assertEqual(mod.OverlayApp._valid_area([-1920, 0, 1920, 1080]), (-1920, 0, 1920, 1080))
        self.assertIsNone(mod.OverlayApp._valid_area([0, 0, 100, 100]))
        self.assertIsNone(mod.OverlayApp._valid_area("bad"))


if __name__ == "__main__":
    unittest.main()
