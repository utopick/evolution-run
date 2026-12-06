"""End-to-end checks for Evolution Run in a real headless Chrome (Selenium).

Run from the repo root:  <python with selenium> tests/e2e.py        (add -v for the names)
Needs Chrome. Set SHOTS=/some/folder to keep screenshots of each screen at phone and wide sizes.
Any console error or uncaught exception fails the test that caused it.
"""
import functools, http.server, json, os, shutil, sys, tempfile, threading, time, unittest
from selenium import webdriver
from selenium.webdriver import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get("SHOTS")
PHONE, WIDE = (390, 844), (1400, 700)

HOOK = """
window.__errs = [];
addEventListener('error', e => __errs.push(String(e.message)));
addEventListener('unhandledrejection', e => __errs.push('promise: ' + (e.reason && e.reason.message || e.reason)));
const ce = console.error; console.error = (...a) => { __errs.push('console: ' + a.join(' ')); ce.apply(console, a); };
"""


# the page saves when it is left; switch its writes off so a test can set the storage and reload
BLOCK = "const real = Storage.prototype.setItem; Storage.prototype.setItem = function () {};"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass


def setUpModule():
    global SRV, BASE, PROFILE, D
    SRV = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
    threading.Thread(target=SRV.serve_forever, daemon=True).start()
    BASE = "http://127.0.0.1:%d/" % SRV.server_address[1]
    PROFILE = tempfile.mkdtemp(prefix="evorun-chrome-")
    o = webdriver.ChromeOptions()
    for a in ("--headless=new", "--mute-audio", "--user-data-dir=" + PROFILE, "--no-first-run", "--disable-gpu", "--lang=en-US"):
        o.add_argument(a)
    o.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    o.add_experimental_option("prefs", {"intl.accept_languages": "en-US,en"})
    D = webdriver.Chrome(options=o)
    D.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": HOOK})


def tearDownModule():
    D.quit(); SRV.shutdown(); shutil.rmtree(PROFILE, ignore_errors=True)


def size(w, h):
    D.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False})


class T(unittest.TestCase):
    def setUp(self):
        size(*PHONE)
        D.get(BASE + "?seed=5")
        D.execute_script(BLOCK + "localStorage.clear()")
        D.get(BASE + "?seed=5")
        self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())

    def tearDown(self):
        errs = D.execute_script("return window.__errs || []")
        logs = [l["message"] for l in D.get_log("browser") if l["level"] in ("SEVERE",)]
        self.assertEqual(errs, [], "page errors")
        self.assertEqual(logs, [], "console errors")

    # helpers
    def wait(self, fn, t=8):
        return WebDriverWait(D, t, 0.1).until(lambda d: fn())
    def shot(self, name):
        if SHOTS:
            time.sleep(0.7)   # let windows finish sliding in
            os.makedirs(SHOTS, exist_ok=True)
            D.save_screenshot(os.path.join(SHOTS, name + ".png"))
    def save(self): return json.loads(D.execute_script("return localStorage.getItem('evorun.save')"))
    def put(self, **mods):
        """Change the saved game, then reload so the page uses it."""
        s = self.save() if D.execute_script("return !!localStorage.getItem('evorun.save')") else None
        if s is None:
            self.start_drop(); self.wait(lambda: self.save())
            s = self.save()
        for k, v in mods.items():
            cur = s
            *path, last = k.split("__")
            for p in path: cur = cur[p]
            cur[last] = v
        self.store(json.dumps(s))
    def store(self, text):
        D.execute_script("const real = Storage.prototype.setItem; real.call(localStorage, 'evorun.save', arguments[0]); Storage.prototype.setItem = function () {};", text)
        D.get(BASE + "?seed=5")
        self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
    def win(self): return D.find_elements(By.CSS_SELECTOR, ".backdrop .win")
    def click_win(self, title):
        end = time.time() + 3
        while time.time() < end:
            for b in D.find_elements(By.CSS_SELECTOR, ".backdrop .win button"):
                if b.get_attribute("title") == title and b.is_displayed():
                    try: b.click(); return
                    except Exception: pass     # still sliding in
            time.sleep(0.1)
        self.fail("no window button " + title)
    def close_wins(self):
        for _ in range(6):
            w = self.win()
            if not w: return
            w[-1].find_element(By.CSS_SELECTOR, ".x").click(); time.sleep(0.3)
    def drain(self, done, t=8):
        """Close new-creature windows as they appear until done() is true."""
        end = time.time() + t
        while time.time() < end:
            if done(): return
            if self.win(): self.close_wins()
            time.sleep(0.15)
        self.fail("drain timed out")
    def pick(self, mode, button="mPlay"):
        """Press a Play button and choose a mode on the card window."""
        D.find_element(By.ID, button).click()
        self.wait(lambda: D.find_elements(By.CSS_SELECTOR, '.modecard[data-mode="%s"]' % mode))
        time.sleep(0.3)
        D.find_element(By.CSS_SELECTOR, '.modecard[data-mode="%s"]' % mode).click()
        self.wait(lambda: D.find_element(By.ID, "board").is_displayed())
    def start_drop(self, button="mPlay"):
        self.pick("drop", button)
        self.close_wins()                                 # the first-time Drop introduction
        self.wait(lambda: not self.win())
    def start_slide(self, button="mPlay"):
        """Start Slide and skip the lesson if it comes up."""
        self.pick("slide", button)
        if D.find_elements(By.CSS_SELECTOR, "#tut.on"):
            D.find_element(By.ID, "tutSkip").click()
            self.wait(lambda: not D.find_elements(By.CSS_SELECTOR, "#tut.on"))
    def cell(self, i): return D.find_element(By.CSS_SELECTOR, '#grid .cell[data-idx="%d"]' % i)
    def drag(self, i, dx, dy):
        """A real mouse drag that starts on square i."""
        ActionChains(D).move_to_element(self.cell(i)).click_and_hold().move_by_offset(dx // 2, dy // 2).move_by_offset(dx - dx // 2, dy - dy // 2).release().perform()
    def slide_game(self, board, **mods):
        """Reload with a chosen Slide game running (square: level), no eggs, lesson done."""
        b = [0] * 49
        for k, v in board.items(): b[k] = v
        d = dict(mode="slide", tutorialDone=True, dropIntroDone=True, slide__board=b, slide__eggs=[], slide__eggLv=[], slide__over=False, slide__pocket=None)
        d.update(mods)
        self.put(**d)
        self.start_slide()
    def map_ready(self, level="close"):
        """Wait until the map is displayed and its zoom has settled (the zoom-in on entering takes about a second)."""
        self.wait(lambda: D.find_element(By.ID, "map").is_displayed())
        self.wait(lambda: D.find_element(By.ID, "mapInner").get_attribute("data-zoom") == level)
    def on_screen(self, el, slack=0):
        r = D.execute_script("const r = arguments[0].getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]", el)
        return r[0] >= -slack and r[1] >= -slack and r[2] <= r[4] + slack and r[3] <= r[5] + slack
    def free_cells(self):
        return [c for c in D.find_elements(By.CSS_SELECTOR, "#grid .cell.free")]

    # ---- tests ----
    def test_01_menu(self):
        self.shot("01-menu-phone")
        self.assertTrue(D.find_element(By.CSS_SELECTOR, ".logo").is_displayed())
        for i in ("mPlay", "mMap", "mSet"):
            self.assertTrue(D.find_element(By.ID, i).get_attribute("title"))

    def test_02_slide_lesson_plays_through(self):
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_elements(By.CSS_SELECTOR, ".modecard"))
        modes = [c.get_attribute("data-mode") for c in D.find_elements(By.CSS_SELECTOR, ".modecard")]
        self.assertEqual(modes, ["slide", "drop"])        # Slide first, and the default
        self.assertIn("last", D.find_element(By.CSS_SELECTOR, '.modecard[data-mode="slide"]').get_attribute("class"))
        self.shot("01b-mode-picker")
        time.sleep(0.3); D.find_element(By.CSS_SELECTOR, '.modecard[data-mode="slide"]').click()
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        self.shot("02-tutorial-hello")
        D.find_element(By.ID, "tutNext").click()          # hello -> eggs
        self.wait(lambda: D.find_element(By.ID, "tutPointer").is_displayed())
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .egg")), 2)
        self.shot("02b-tutorial-eggs")
        D.find_element(By.ID, "tutNext").click()          # eggs -> drag
        self.wait(lambda: D.find_element(By.ID, "tutArrow").is_displayed())
        self.assertEqual(D.find_element(By.ID, "tutArrow").text, "\u2193")
        self.shot("03-tutorial-drag")
        self.drag(18, 0, 90)                              # the creature the turtle points at, down
        self.wait(lambda: self.win())                     # new creature window
        self.shot("04-era-window")
        s = self.save()["slide"]
        self.assertEqual(s["board"][32], 2); self.assertEqual(s["board"][30], 0)
        self.assertEqual(self.save()["res"]["dna"], 0)
        self.drain(lambda: "Wonderful" in D.find_element(By.ID, "tutText").text)
        time.sleep(0.6); self.close_wins()
        self.shot("05-tutorial-merged")
        D.find_element(By.ID, "tutNext").click()          # merged -> second drag
        self.wait(lambda: D.find_element(By.ID, "tutArrow").is_displayed())
        self.assertIn("combo", D.find_element(By.ID, "tutText").text)
        self.drag(17, 0, 90)
        self.drain(lambda: "A combo" in D.find_element(By.ID, "tutText").text)
        time.sleep(0.6); self.close_wins()
        D.find_element(By.ID, "tutNext").click()          # combo -> pocket
        D.find_element(By.ID, "tutNext").click()          # pocket -> map
        self.wait(lambda: "map" in D.find_element(By.ID, "tutText").text.lower())
        D.find_element(By.ID, "tutNext").click()
        self.wait(lambda: not D.find_elements(By.CSS_SELECTOR, "#tut.on"))
        self.assertTrue(self.save()["tutorialDone"])
        self.assertEqual(self.save()["mode"], "slide")

    def test_03_tutorial_skip_and_no_lock(self):
        self.pick("slide")
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        D.find_element(By.ID, "tutNext").click(); D.find_element(By.ID, "tutNext").click()
        self.drag(30, 0, -90)                             # a different drag than the one asked for: the lesson must go on
        self.wait(lambda: not D.find_elements(By.CSS_SELECTOR, "#tut.on") or D.find_element(By.ID, "tutNext").is_displayed())
        D.find_element(By.ID, "tutSkip").click()
        self.assertTrue(self.save()["tutorialDone"])

    def test_04_full_game_to_the_end(self):
        self.start_drop()
        self.shot("06-board-phone")
        for _ in range(400):
            w = self.win()
            if w and "Game over" in w[-1].text: break
            if w:                                         # new creature windows
                w[-1].find_element(By.CSS_SELECTOR, ".x").click(); time.sleep(0.3); continue
            nxt = D.find_element(By.ID, "nextSlot").get_attribute("data-piece")
            if nxt in ("meteor", "mutation"):
                full = [c for c in D.find_elements(By.CSS_SELECTOR, "#grid .cell") if c.find_elements(By.CSS_SELECTOR, "img.pc")]
                cells = full[:1]
            else:
                cells = self.free_cells()[:1]
            if not cells: time.sleep(0.2); continue
            try: cells[0].click()
            except Exception: pass                         # a new-creature window opened just now
            time.sleep(0.05)
        self.wait(lambda: self.win() and "Game over" in self.win()[-1].text, 10)
        self.shot("07-results")
        s = self.save()
        self.assertTrue(s["over"]); self.assertGreater(s["best"], 0); self.assertEqual(s["best"], s["last"]["score"])
        self.close_wins()
        self.wait(lambda: D.find_element(By.ID, "map").is_displayed())   # results lead to the map
        self.shot("08-map-phone")

    def test_05_map_grow_finish_perk(self):
        self.start_drop()
        self.put(res__dna=10, res__food=500, maxLevel=5, over=True)
        D.find_element(By.ID, "mMap").click()
        self.map_ready()
        spot = D.find_element(By.CSS_SELECTOR, '.spot[data-id="1"]')
        self.assertTrue(spot.get_attribute("title"))
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, ".spot .badge")), 0)    # nothing to collect any more
        spot.click()
        self.wait(lambda: self.win()); self.shot("09-habitat-window")
        self.assertIn("pocket", D.find_element(By.CSS_SELECTOR, ".win .perk").get_attribute("textContent"))
        self.click_win("Grow")
        self.wait(lambda: self.save()["hab"].get("1", {}).get("s") == "growing")
        self.click_win("Finish now")
        self.wait(lambda: self.save()["hab"]["1"]["s"] == "grown")
        self.assertEqual(self.save()["hab"]["1"], {"s": "grown"})
        self.assertIn("stage 1", D.find_element(By.CSS_SELECTOR, ".win .perknow").get_attribute("textContent"))
        self.shot("10-habitat-ready")
        self.close_wins()
        # tapping a ready habitat only opens its window; habitats open no squares in Drop (rings come from the best creature)
        D.find_element(By.CSS_SELECTOR, '.spot[data-id="1"]').click()
        self.wait(lambda: self.win()); self.close_wins()
        self.start_drop("mGo")
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell")), 49)
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell.locked")), 49 - 9)   # Drop starts as the middle 3 x 3
        # the pocket perk: the next game starts with a creature in the pocket
        self.assertNotEqual(D.find_element(By.ID, "pocketSlot").get_attribute("data-piece"), "")

    def test_05b_new_creatures_have_pictures_and_all_35_plots(self):
        self.put(maxLevel=35, over=True)
        D.find_element(By.ID, "mMap").click()
        self.map_ready()
        spots = D.find_elements(By.CSS_SELECTOR, ".spot")
        self.assertEqual(len(spots), 35)
        xs = [float(D.execute_script("return parseFloat(arguments[0].style.left)", sp)) for sp in spots]
        self.assertEqual(xs, sorted(xs))                       # in order along the path
        ok = D.execute_script("""return [...document.querySelectorAll('.spot img.hab')].every(i => i.complete && i.naturalWidth > 0)""")
        self.assertTrue(ok)
        D.find_element(By.CSS_SELECTOR, '.spot[data-id="35"]').click()
        self.wait(lambda: self.win())
        self.assertIn("Nebula Isle", D.find_element(By.CSS_SELECTOR, ".win .head").get_attribute("textContent"))
        self.shot("09b-habitat-35")

    def clearings_centred(self):
        # every plot has a clearing drawn under it, centred on the plot, with the habitat and the + inside it, and no two clearings overlap
        r = D.execute_script("""return [...document.querySelectorAll('.spot')].map(s => { const q = e => { const r = (e || s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
            return [q(s), q(s.querySelector('.clear')), q(s.querySelector('img.hab')), q(s.querySelector('.plus'))]; })""")
        self.assertEqual(len(r), 35)
        for i, (sp, cl, hb, pl) in enumerate(r):
            self.assertAlmostEqual((sp[0] + sp[2]) / 2, (cl[0] + cl[2]) / 2, delta=1.5)
            self.assertAlmostEqual((sp[1] + sp[3]) / 2, (cl[1] + cl[3]) / 2, delta=1.5)
            self.assertAlmostEqual((pl[0] + pl[2]) / 2, (cl[0] + cl[2]) / 2, delta=1.5)
            self.assertAlmostEqual((pl[1] + pl[3]) / 2, (cl[1] + cl[3]) / 2, delta=1.5)
            self.assertTrue(hb[0] >= cl[0] and hb[2] <= cl[2], "habitat %d is wider than its clearing" % (i + 1))
            self.assertTrue(pl[0] >= cl[0] and pl[2] <= cl[2] and pl[1] >= cl[1] and pl[3] <= cl[3], "+ %d does not fit its clearing" % (i + 1))
        for i in range(35):
            for j in range(i + 1, 35):
                a, b = r[i][1], r[j][1]
                self.assertFalse(a[0] < b[2] - 0.5 and b[0] < a[2] - 0.5 and a[1] < b[3] - 0.5 and b[1] < a[3] - 0.5, "clearings %d and %d overlap" % (i + 1, j + 1))

    def map_zoom_checks(self, shot):
        self.put(maxLevel=35, over=True)
        D.find_element(By.ID, "mMap").click()
        self.wait(lambda: D.find_element(By.ID, "map").is_displayed())
        self.assertEqual(D.find_element(By.ID, "mapInner").get_attribute("data-zoom") in ("overview", "moving", "close"), True)
        self.map_ready()                                                       # it zooms in by itself
        vw = D.execute_script("return innerWidth")
        self.assertGreater(D.find_element(By.ID, "mapInner").rect["width"], vw * 1.4)
        self.assertTrue(self.on_screen(D.find_element(By.CSS_SELECTOR, '.spot[data-id="35"]')))   # nothing grown: the newest creature
        self.shot(shot + "-map-close")
        self.clearings_centred()
        # close view: no two habitat pictures overlap
        rects = D.execute_script("return [...document.querySelectorAll('.spot img.hab')].map(i => { const r = i.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })")
        self.assertEqual(len(rects), 35)
        for i in range(35):
            for j in range(i + 1, 35):
                a, b = rects[i], rects[j]
                self.assertFalse(a[0] < b[2] - 0.5 and b[0] < a[2] - 0.5 and a[1] < b[3] - 0.5 and b[1] < a[3] - 0.5, "habitats %d and %d overlap" % (i + 1, j + 1))
        # the round button goes to the overview, where all 35 plots fit the width, and back
        D.find_element(By.ID, "mZoom").click()
        self.map_ready("overview")
        self.assertTrue(all(self.on_screen(sp) for sp in D.find_elements(By.CSS_SELECTOR, ".spot")))
        self.shot(shot + "-map-overview")
        self.clearings_centred()
        # a tap on a plot zooms into it
        D.find_element(By.CSS_SELECTOR, '.spot[data-id="12"]').click()
        self.map_ready("close")
        sp = D.find_element(By.CSS_SELECTOR, '.spot[data-id="12"]')
        self.assertTrue(self.on_screen(sp))
        r = sp.rect; self.assertAlmostEqual(r["x"] + r["width"] / 2, D.execute_script("return innerWidth") / 2, delta=8)
        self.assertEqual(len(self.win()), 0)                                    # the tap only zoomed, it did not open the habitat
        sp.click(); self.wait(lambda: self.win()); self.close_wins()            # in the close view it opens the habitat
        D.find_element(By.ID, "mZoom").click(); self.map_ready("overview")
        D.find_element(By.ID, "mZoom").click(); self.map_ready("close")

    def test_05c_map_zoom_phone(self):
        self.map_zoom_checks("09c")

    def test_05d_map_zoom_wide(self):
        size(*WIDE)
        self.map_zoom_checks("09d")

    def test_05e_map_opens_on_the_newest_habitat_to_grow(self):
        self.put(maxLevel=6, over=True, hab__1={"s": "grown"}, hab__2={"s": "grown"})
        D.find_element(By.ID, "mMap").click(); self.map_ready()
        self.assertTrue(self.on_screen(D.find_element(By.CSS_SELECTOR, '.spot[data-id="6"]')))
        self.assertFalse(self.on_screen(D.find_element(By.CSS_SELECTOR, '.spot[data-id="1"]')))

    def test_06_shop_and_pocket(self):
        self.start_drop()
        self.put(res__food=300, maxLevel=4, over=True)
        self.start_drop()
        D.find_element(By.ID, "bShop").click()
        self.wait(lambda: self.win()); self.shot("11-shop")
        D.find_element(By.CSS_SELECTOR, '.shopitem[data-piece="meteor"]').click()
        self.wait(lambda: self.save()["pocket"] == "meteor")
        D.find_element(By.CSS_SELECTOR, '.shopitem[data-piece="mutation"]').click()   # pocket is full: refused
        self.assertEqual(self.save()["pocket"], "meteor"); self.assertEqual(self.save()["res"]["food"], 260)
        self.close_wins()
        before = D.find_element(By.ID, "nextSlot").get_attribute("data-piece")
        D.find_element(By.ID, "pocketSlot").click()                    # swap: the meteor comes out
        self.wait(lambda: D.find_element(By.ID, "nextSlot").get_attribute("data-piece") == "meteor")
        self.assertEqual(D.find_element(By.ID, "pocketSlot").get_attribute("data-piece"), before)

    def test_07_settings_language_export_import_reset(self):
        D.find_element(By.ID, "mSet").click(); self.wait(lambda: self.win())
        self.shot("12-settings")
        self.click_win("Español")
        self.wait(lambda: D.find_element(By.ID, "mPlay").text == "Jugar")
        self.assertEqual(D.find_element(By.ID, "mMap").text, "Mapa")
        self.click_win("English")
        self.wait(lambda: D.find_element(By.ID, "mPlay").text == "Play")
        D.find_element(By.CSS_SELECTOR, '[data-switch="sound"]').click()
        self.wait(lambda: self.save()["settings"]["sound"] is False)
        self.click_win("How to play"); self.wait(lambda: "three" in self.win()[-1].text); self.close_wins()
        # export, edit, import
        self.start_drop(); D.find_element(By.ID, "bMenu").click()
        self.put(best=4242, res__dna=7)
        D.find_element(By.ID, "mSet").click(); self.click_win("Export progress")
        text = D.find_element(By.CSS_SELECTOR, 'textarea[data-role="export"]').get_attribute("value")
        data = json.loads(text); self.assertEqual(data["best"], 4242)
        self.close_wins()
        data["best"] = 777; data["res"]["dna"] = 1
        D.find_element(By.ID, "mSet").click(); self.click_win("Import progress")
        ta = D.find_element(By.CSS_SELECTOR, 'textarea[data-role="import"]')
        # bad import first: markup in a field, then junk
        evil = dict(data); evil["settings"] = {"sound": True, "music": True, "lang": "<img src=x onerror=alert(1)>"}
        for bad in (json.dumps(evil), "not json", "{}"):
            ta.clear(); ta.send_keys(bad); self.click_win("Import")
            self.wait(lambda: any("not valid" in t.text for t in D.find_elements(By.CSS_SELECTOR, ".toast")))
            self.assertEqual(self.save()["best"], 4242)
            time.sleep(0.2)
        ta.clear(); D.execute_script("arguments[0].value = arguments[1]", ta, json.dumps(data))
        self.click_win("Import")
        self.wait(lambda: self.save()["best"] == 777)
        # reset needs the confirmation
        D.find_element(By.ID, "mSet").click(); self.click_win("Reset progress")
        self.click_win("Keep playing")
        self.assertEqual(self.save()["best"], 777)
        D.find_element(By.ID, "mSet").click(); self.click_win("Reset progress"); self.click_win("Erase everything")
        self.wait(lambda: self.save()["best"] == 0)
        self.assertEqual(self.save()["res"]["food"], 0)

    def test_08_reload_keeps_progress(self):
        self.start_drop()
        c = self.free_cells()[0]; idx = c.get_attribute("data-idx"); c.click()
        self.wait(lambda: self.save()["score"] > 0)
        score = self.save()["score"]
        D.get(BASE + "?seed=5")
        self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
        self.start_drop()                                              # resumes the running game
        self.assertEqual(self.save()["score"], score)
        self.assertTrue(D.find_elements(By.CSS_SELECTOR, '#grid .cell[data-idx="%s"] img.pc' % idx))
        self.assertEqual(D.find_element(By.CSS_SELECTOR, "#pScore span").text, str(score))

    def test_09_corrupt_save_is_ignored(self):
        self.store('{"v":1,"board":[99]}')
        self.pick("slide")
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))

    def test_09b_old_save_starts_fresh(self):
        self.store(json.dumps({"v": 1, "board": [0] * 36, "res": {"food": 40, "knowledge": 0, "dna": 2}}))
        self.pick("slide")
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        self.assertEqual(self.save()["v"], 3)

    def test_09c_version_2_save_migrates(self):
        v2 = {"v": 2, "board": [0] * 49, "next": 3, "pocket": None, "score": 99, "best": 1234, "placed": 5, "over": False, "last": None,
              "run": {"know": 0, "dna": 0}, "res": {"food": 77, "knowledge": 8, "dna": 4}, "maxLevel": 7, "tutorialDone": True,
              "hab": {"1": {"s": "grown"}}, "settings": {"sound": True, "music": True, "lang": ""}}
        v2["board"][31] = 4
        self.store(json.dumps(v2))
        self.start_slide()                                # Slide's lesson is new to them
        s = self.save()
        self.assertEqual((s["v"], s["best"], s["res"]["food"], s["maxLevel"], s["hab"]), (3, 1234, 77, 7, {"1": {"s": "grown"}}))
        self.assertEqual(s["slide"]["best"], 0); self.assertEqual(s["score"], 0); self.assertTrue(s["over"])
        self.assertTrue(s["tutorialDone"])                # skipped just now
        # one square opened for the grown habitat: 10 open squares in Slide
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell.locked")), 49 - 10)

    def test_10_wide_layout(self):
        size(*WIDE)
        D.get(BASE + "?seed=5"); self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
        self.assertIn("menu-wide", D.find_element(By.ID, "menuBg").get_attribute("src"))
        self.shot("13-menu-wide")
        self.start_slide()
        self.wait(lambda: any("-wide" in (D.find_element(By.ID, i).get_attribute("src") or "") and D.find_element(By.ID, i).get_attribute("class").endswith("on") for i in ("bgA", "bgB")))
        self.shot("14-board-wide")
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell.locked")), 40)
        # the open 3 x 3 sits in the middle of the board
        o = [c.rect for c in D.find_elements(By.CSS_SELECTOR, "#grid .cell:not(.locked)")]
        gr = D.find_element(By.ID, "grid").rect
        self.assertAlmostEqual((min(r["x"] for r in o) + max(r["x"] + r["width"] for r in o)) / 2, gr["x"] + gr["width"] / 2, delta=3)
        self.assertAlmostEqual((min(r["y"] for r in o) + max(r["y"] + r["height"] for r in o)) / 2, gr["y"] + gr["height"] / 2, delta=3)
        g = D.find_element(By.ID, "grid").rect
        self.assertGreater(g["height"], 500); self.assertLessEqual(g["y"] + g["height"], 700)
        self.assertGreater(D.find_element(By.ID, "pocketSlot").rect["x"], g["x"] + g["width"])   # dock sits beside the board
        D.find_element(By.ID, "bMap").click(); self.map_ready()
        self.shot("15-map-wide")
        D.find_element(By.ID, "mMenu").click(); D.find_element(By.ID, "mSet").click(); self.wait(lambda: self.win())
        self.shot("16-settings-wide")

    def test_10a_open_squares_look_empty_in_every_era_and_size(self):
        """Free squares have the light dashed dish, closed ones the padlock and no dish; screenshots with SHOTS."""
        habs = {9: 0, 25: 16, 44: 35}
        for k, (lvl, open_n) in enumerate([(1, 9), (6, 25), (12, 44), (17, 9), (23, 25), (29, 44), (33, 25)]):
            for view in (PHONE, WIDE):
                size(*view)
                n = habs[open_n]
                D.execute_script(BLOCK + "localStorage.clear()"); D.get(BASE + "?seed=5")   # no habitats left over from the last round
                self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
                board = {24: lvl, 17: max(1, lvl - 1)}
                self.slide_game(board, maxLevel=max(lvl, n), slide__eggs=[16, 31], slide__eggLv=[2, 3],
                                **{"hab__%d" % i: {"s": "grown"} for i in range(1, n + 1)})
                self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell:not(.locked)")), min(49, 9 + n + max(0, min(5, max(lvl, n) - 30))))   # a grown habitat opens a square, and so do creatures 31 to 35
                free = D.find_elements(By.CSS_SELECTOR, "#grid .cell.free")
                self.assertTrue(len(free) > 4, "%d free at era %d, %d open, %s" % (len(free), lvl, open_n, self.save()["slide"]))
                dish = lambda c: D.execute_script("return getComputedStyle(arguments[0], '::after').content", c)
                self.assertTrue(all(dish(c) != "none" for c in free))
                locked = D.find_elements(By.CSS_SELECTOR, "#grid .cell.locked")
                if locked: self.assertTrue(all(dish(c) == "none" for c in locked[:5]))
                self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell.free img.egg")), 2)   # a preview square still reads as free
                self.shot("17-open-squares-era%d-%d-%s" % (lvl, len(D.find_elements(By.CSS_SELECTOR, '#grid .cell:not(.locked)')), "wide" if view == WIDE else "phone"))
        size(*PHONE)

    def test_10b_slide_board_on_the_phone(self):
        self.start_slide()
        self.shot("06-slide-board-phone")
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell:not(.locked)")), 9)
        self.assertFalse(D.find_element(By.ID, "nextSlot").is_displayed())      # Slide has no Next spot
        self.assertTrue(D.find_element(By.ID, "pocketSlot").is_displayed())
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .egg")), 2)
        g = D.find_element(By.ID, "grid").rect
        self.assertLessEqual(g["x"] + g["width"], 390); self.assertLessEqual(g["y"] + g["height"], 844)
        # only the rows and columns with an open square show, zoomed to fill the width
        self.assertFalse(self.cell(0).is_displayed())
        self.assertEqual(len([c for c in D.find_elements(By.CSS_SELECTOR, "#grid .cell") if c.is_displayed()]), 9)
        self.assertGreater(g["width"], 340)
        self.assertEqual(D.find_element(By.ID, "bubbles").value_of_css_property("pointer-events"), "none")

    def test_12_a_mouse_drag_slides_and_merges(self):
        self.slide_game({18: 1, 30: 1, 31: 1})
        self.drag(18, 0, 90)
        self.wait(lambda: self.save()["slide"]["board"][32] == 2)
        s = self.save()["slide"]
        self.assertEqual((s["board"][30], s["board"][31]), (0, 0))   # the three 1s are gone
        self.assertEqual(s["score"], 30)
        self.assertEqual(len(s["eggs"]), 2)               # the old eggs hatched, new ones are planned
        self.assertEqual(sum(1 for v in s["board"] if v), 1)   # just the 2 (this game had no eggs)
        self.drain(lambda: not self.win())
        self.close_wins()

    def test_12a_eggs_preview_the_creature_and_hatchlings_merge(self):
        self.slide_game({17: 1, 30: 2}, slide__eggs=[16, 18], slide__eggLv=[1, 4])
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell.free img.egg")), 2)
        e = D.find_element(By.CSS_SELECTOR, '#grid .cell[data-idx="18"] img.egg')
        self.assertIn("creatures/04", e.get_attribute("src"))
        self.assertLess(float(e.value_of_css_property("opacity")), 0.6)         # see-through and grey, not a real piece
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid img.pc")), 2)
        self.shot("11-eggs-preview")
        self.drag(30, 90, 0)                                                    # 30 slides right to 32: nothing merges
        self.wait(lambda: self.save()["slide"]["board"][18] == 4)
        s = self.save()["slide"]
        self.assertEqual(s["board"][16], 1)                                      # the eggs hatched into what they showed
        self.drain(lambda: not self.win())

    def test_12a2_hatching_that_makes_three_merges_at_once(self):
        self.slide_game({16: 1, 17: 1, 30: 2}, slide__eggs=[18], slide__eggLv=[1])
        self.drag(30, 90, 0)                                                    # a slide that does not touch the pair
        self.wait(lambda: self.save()["slide"]["board"][18] == 2)
        s = self.save()["slide"]
        self.assertEqual((s["board"][16], s["board"][17]), (0, 0))              # the hatchling joined the pair straight away
        self.assertEqual(s["score"], 30)
        self.drain(lambda: not self.win())

    def test_12b_short_or_blocked_drags_do_nothing(self):
        self.slide_game({25: 1, 24: 2})
        before = self.save()["slide"]
        self.drag(24, 8, 0)                               # shorter than a quarter of a square
        self.drag(25, 50, 0)                              # nothing moves: the edge of the open squares
        time.sleep(0.8)
        self.assertEqual(self.save()["slide"], before)
        self.drag(25, -0, 90)                             # down: now it moves
        self.wait(lambda: self.save()["slide"]["board"][25] == 0)

    def test_12c_pocket_is_dragged_and_a_full_board_ends_the_game(self):
        chk = lambda i: (i // 7 + i % 7) % 2 + 1
        board = {i: chk(i) for i in (16, 17, 18, 23, 25, 30, 31, 32)}
        self.slide_game(board)
        self.put(slide__pocket=1)
        self.start_slide()
        D.find_element(By.ID, "pocketSlot").click()       # a tap only explains
        self.wait(lambda: any("Drag" in t.text for t in D.find_elements(By.CSS_SELECTOR, ".toast")))
        ActionChains(D).click_and_hold(D.find_element(By.ID, "pocketSlot")).move_by_offset(0, -60).move_to_element(self.cell(24)).release().perform()
        self.wait(lambda: self.win() and "Game over" in self.win()[-1].text, 10)
        self.shot("07-slide-results")
        s = self.save()
        self.assertTrue(s["slide"]["over"]); self.assertEqual(s["slide"]["best"], s["slide"]["score"]); self.assertEqual(s["best"], 0)
        self.close_wins()
        self.wait(lambda: D.find_element(By.ID, "map").is_displayed())

    def test_12d_a_finger_drags_the_pocket_onto_a_full_board(self):
        # a phone finger, not a mouse: the browser must not take the drag as a page pan (it did, and nothing happened)
        self.slide_game({i: (i // 7 + i % 7) % 2 + 1 for i in (16, 17, 18, 23, 24, 25, 30, 31, 32)})
        self.put(slide__pocket="mutation")
        self.start_slide()
        D.execute_cdp_cmd("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 1})
        try:
            p, c = D.find_element(By.ID, "pocketSlot").rect, self.cell(24).rect
            x0, y0, x1, y1 = p["x"] + p["width"] / 2, p["y"] + p["height"] / 2, c["x"] + c["width"] / 2, c["y"] + c["height"] / 2
            t = lambda kind, x, y: D.execute_cdp_cmd("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if kind == "touchEnd" else [{"x": x, "y": y}]})
            t("touchStart", x0, y0)
            for k in range(1, 13): t("touchMove", x0 + (x1 - x0) * k / 12, y0 + (y1 - y0) * k / 12); time.sleep(0.02)
            t("touchEnd", x1, y1)
            self.wait(lambda: self.save()["slide"]["pocket"] is None)               # the mutation was used: 24 grew and merged
        finally:
            D.execute_cdp_cmd("Emulation.setTouchEmulationEnabled", {"enabled": False})
        self.drain(lambda: not self.win())

    def test_13_switching_modes_keeps_both_games(self):
        self.slide_game({18: 1, 30: 1, 31: 1})
        self.drag(18, 0, 90)
        self.wait(lambda: self.save()["slide"]["score"] == 30)
        self.drain(lambda: not self.win()); self.close_wins()
        slide_before = self.save()["slide"]
        D.find_element(By.ID, "bMenu").click()
        self.start_drop()
        self.assertEqual(self.save()["mode"], "drop")
        c = self.free_cells()[0]; idx = int(c.get_attribute("data-idx")); c.click()
        self.wait(lambda: self.save()["score"] > 0)
        drop_before = {k: self.save()[k] for k in ("board", "score", "next")}
        self.assertEqual(self.save()["slide"], slide_before)
        D.find_element(By.ID, "bMenu").click()
        D.find_element(By.ID, "mPlay").click()            # the picker remembers the last mode and shows the games waiting
        self.wait(lambda: D.find_elements(By.CSS_SELECTOR, ".modecard"))
        self.assertIn("last", D.find_element(By.CSS_SELECTOR, '.modecard[data-mode="drop"]').get_attribute("class"))
        self.wait(lambda: "waiting" in D.find_element(By.CSS_SELECTOR, '.modecard[data-mode="slide"]').text)
        self.shot("01c-mode-picker-running")
        time.sleep(0.3); D.find_element(By.CSS_SELECTOR, '.modecard[data-mode="slide"]').click()
        self.wait(lambda: D.find_element(By.ID, "board").is_displayed())
        self.assertEqual(self.save()["slide"], slide_before)            # resumed, not restarted
        self.assertTrue(D.find_elements(By.CSS_SELECTOR, '#grid .cell[data-idx="32"] img.pc'))
        D.find_element(By.ID, "bMenu").click()
        self.start_drop()
        self.assertEqual({k: self.save()[k] for k in ("board", "score", "next")}, drop_before)
        self.assertTrue(D.find_elements(By.CSS_SELECTOR, '#grid .cell[data-idx="%d"] img.pc' % idx))

    def test_14_drop_introduction_shows_once(self):
        self.pick("drop")
        self.wait(lambda: self.win())
        self.wait(lambda: "Step 1 of 3" in self.win()[-1].text)
        self.shot("04b-drop-intro")
        self.click_win("Next"); self.click_win("Next")
        self.wait(lambda: "Step 3 of 3" in self.win()[-1].text)
        self.click_win("Let us play!")
        self.wait(lambda: not self.win())
        self.assertTrue(self.save()["dropIntroDone"])
        D.find_element(By.ID, "bMenu").click()
        self.start_drop()                                 # the second time there is no window

    def test_15_jingles_duck_the_music(self):
        stub = """
        window.__ramps = [];
        class P { constructor(v) { this.value = v || 0; } setValueAtTime(v, t) { __ramps.push(['set', v, t]); } linearRampToValueAtTime(v, t) { __ramps.push(['ramp', v, t]); }
          exponentialRampToValueAtTime() {} cancelScheduledValues() {} }
        const node = () => ({ gain: new P(1), frequency: new P(), connect() {}, start() {}, stop() {}, loop: false });
        window.AudioContext = function () { this.currentTime = 10; this.state = 'running'; this.destination = {}; this.createGain = () => { const n = node(); n.gain.value = 1; return n; };
          this.createBufferSource = node; this.createOscillator = node; this.decodeAudioData = (ab, ok) => ok({ duration: 2 }); this.resume = () => {}; this.suspend = () => {}; };
        """
        ident = D.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": stub})["identifier"]
        try:
            board = {i: (i // 7 + i % 7) % 2 + 1 for i in (16, 17, 18, 23, 25, 30, 31, 32)}
            self.slide_game(board)
            self.put(slide__pocket=1)
            D.execute_script("window.__ramps = []")
            self.start_slide()
            time.sleep(2.5)                               # the sounds load after the first touch
            D.find_element(By.ID, "pocketSlot").click()
            ActionChains(D).click_and_hold(D.find_element(By.ID, "pocketSlot")).move_by_offset(0, -60).move_to_element(self.cell(24)).release().perform()
            self.wait(lambda: self.win() and "Game over" in self.win()[-1].text, 10)
            r = D.execute_script("return __ramps")
            self.assertIn(["ramp", 0.1, 10.15], r)        # down to a tenth in 0.15 s
            self.assertIn(["set", 0.1, 12.15], r)         # held for the jingle's two seconds
            self.assertTrue(any(x[:2] == ["ramp", 0.55] and abs(x[2] - 12.95) < 1e-6 for x in r))   # and back over 0.8 s
            self.assertEqual([x for x in r if x[0] == "ramp" and x[1] == 0.1 and x[2] != 10.15], [])
        finally:
            D.execute_cdp_cmd("Page.removeScriptToEvaluateOnNewDocument", {"identifier": ident})
        self.close_wins()

    def test_11_offline_after_first_visit(self):
        self.wait(lambda: D.execute_script("return navigator.serviceWorker.ready.then(r => !!r.active)"), 15)
        self.wait(lambda: D.execute_script(
            "return caches.keys().then(k => k.length ? caches.open(k[0]).then(c => c.keys()).then(r => r.length > 100) : false)"), 30)
        D.execute_cdp_cmd("Network.enable", {})
        D.execute_cdp_cmd("Network.emulateNetworkConditions", {"offline": True, "latency": 0, "downloadThroughput": 0, "uploadThroughput": 0})
        try:
            D.get(BASE)
            self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
            self.assertTrue(D.execute_script("return document.querySelector('.logo').naturalWidth > 0"))
            self.pick("slide")
        finally:
            D.execute_cdp_cmd("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})
        D.get_log("browser")   # offline reloads may log network noise from the first request; the page itself must be error free
        D.execute_script("window.__errs = []")


if __name__ == "__main__":
    unittest.main(verbosity=1)
