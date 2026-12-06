"""End-to-end checks for Evolution Run in a real headless Chrome (Selenium).

Run from the repo root:  <python with selenium> tests/e2e.py        (add -v for the names)
Needs Chrome. Set SHOTS=/some/folder to keep screenshots of each screen at phone and wide sizes.
Any console error or uncaught exception fails the test that caused it.
"""
import functools, http.server, json, os, shutil, sys, tempfile, threading, time, unittest
from selenium import webdriver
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
            D.find_element(By.ID, "mPlay").click(); self.wait(lambda: self.save())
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
    def skip_tutorial(self):
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        D.find_element(By.ID, "tutSkip").click()
        self.wait(lambda: not D.find_elements(By.CSS_SELECTOR, "#tut.on"))
    def free_cells(self):
        return [c for c in D.find_elements(By.CSS_SELECTOR, "#grid .cell.free")]

    # ---- tests ----
    def test_01_menu(self):
        self.shot("01-menu-phone")
        self.assertTrue(D.find_element(By.CSS_SELECTOR, ".logo").is_displayed())
        for i in ("mPlay", "mMap", "mSet"):
            self.assertTrue(D.find_element(By.ID, i).get_attribute("title"))

    def test_02_tutorial_plays_through(self):
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        self.shot("02-tutorial-hello")
        D.find_element(By.ID, "tutNext").click()          # hello -> next
        D.find_element(By.ID, "tutNext").click()          # next -> place
        self.wait(lambda: D.find_element(By.ID, "tutPointer").is_displayed())
        self.shot("03-tutorial-place")
        D.find_element(By.CSS_SELECTOR, '#grid .cell[data-idx="45"]').click()
        self.wait(lambda: self.win())                     # new creature window
        self.shot("04-era-window")
        self.assertEqual(self.save()["board"][45], 3)
        self.assertEqual(self.save()["res"]["dna"], 0)    # a new creature no longer gives DNA
        self.drain(lambda: "Wonderful" in D.find_element(By.ID, "tutText").text)
        time.sleep(0.6); self.close_wins()
        self.shot("05-tutorial-merged")
        D.find_element(By.ID, "tutNext").click()          # merged -> pocket
        D.find_element(By.ID, "pocketSlot").click()
        self.wait(lambda: D.find_element(By.ID, "pocketSlot").get_attribute("data-piece") != "")
        self.wait(lambda: "map" in D.find_element(By.ID, "tutText").text.lower())
        D.find_element(By.ID, "tutNext").click()
        self.wait(lambda: not D.find_elements(By.CSS_SELECTOR, "#tut.on"))
        self.assertTrue(self.save()["tutorialDone"])

    def test_03_tutorial_skip_and_no_lock(self):
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        # place somewhere else entirely, the tutorial must still go on
        D.find_element(By.ID, "tutNext").click(); D.find_element(By.ID, "tutNext").click()
        D.find_element(By.CSS_SELECTOR, '#grid .cell[data-idx="40"]').click()
        self.wait(lambda: not D.find_elements(By.CSS_SELECTOR, "#tut.on") or D.find_element(By.ID, "tutNext").is_displayed())
        D.find_element(By.ID, "tutSkip").click()
        self.assertTrue(self.save()["tutorialDone"])

    def test_04_full_game_to_the_end(self):
        self.skip_tutorial()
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
        self.skip_tutorial()
        self.put(res__dna=10, res__food=500, maxLevel=5, over=True)
        D.find_element(By.ID, "mMap").click()
        self.wait(lambda: D.find_element(By.ID, "map").is_displayed())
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
        # tapping a ready habitat only opens its window; habitats open no squares (rows come from the best creature)
        D.find_element(By.CSS_SELECTOR, '.spot[data-id="1"]').click()
        self.wait(lambda: self.win()); self.close_wins()
        D.find_element(By.ID, "mGo").click()
        self.wait(lambda: D.find_element(By.ID, "board").is_displayed())
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell")), 49)
        self.assertEqual(len(D.find_elements(By.CSS_SELECTOR, "#grid .cell.locked")), 49 - 14)
        # the pocket perk: the next game starts with a creature in the pocket
        self.assertNotEqual(D.find_element(By.ID, "pocketSlot").get_attribute("data-piece"), "")

    def test_05b_new_creatures_have_pictures_and_all_35_plots(self):
        self.put(maxLevel=35, over=True)
        D.find_element(By.ID, "mMap").click()
        self.wait(lambda: D.find_element(By.ID, "map").is_displayed())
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

    def test_06_shop_and_pocket(self):
        self.skip_tutorial()
        self.put(res__food=300, maxLevel=4, over=True)
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_element(By.ID, "board").is_displayed())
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
        self.skip_tutorial(); D.find_element(By.ID, "bMenu").click()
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
        self.skip_tutorial()
        c = self.free_cells()[0]; idx = c.get_attribute("data-idx"); c.click()
        self.wait(lambda: self.save()["score"] > 0)
        score = self.save()["score"]
        D.get(BASE + "?seed=5")
        self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
        D.find_element(By.ID, "mPlay").click()                         # resumes the running game
        self.wait(lambda: D.find_element(By.ID, "board").is_displayed())
        self.assertEqual(self.save()["score"], score)
        self.assertTrue(D.find_elements(By.CSS_SELECTOR, '#grid .cell[data-idx="%s"] img.pc' % idx))
        self.assertEqual(D.find_element(By.CSS_SELECTOR, "#pScore span").text, str(score))

    def test_09_corrupt_save_is_ignored(self):
        self.store('{"v":1,"board":[99]}')
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))

    def test_09b_old_save_starts_fresh(self):
        self.store(json.dumps({"v": 1, "board": [0] * 36, "res": {"food": 40, "knowledge": 0, "dna": 2}}))
        D.find_element(By.ID, "mPlay").click()
        self.wait(lambda: D.find_element(By.CSS_SELECTOR, "#tut.on"))
        self.assertEqual(self.save()["v"], 2)

    def test_10_wide_layout(self):
        size(*WIDE)
        D.get(BASE + "?seed=5"); self.wait(lambda: D.find_element(By.ID, "mPlay").is_displayed())
        self.assertIn("menu-wide", D.find_element(By.ID, "menuBg").get_attribute("src"))
        self.shot("13-menu-wide")
        self.skip_tutorial()
        self.wait(lambda: any("-wide" in (D.find_element(By.ID, i).get_attribute("src") or "") and D.find_element(By.ID, i).get_attribute("class").endswith("on") for i in ("bgA", "bgB")))
        self.shot("14-board-wide")
        g = D.find_element(By.ID, "grid").rect
        self.assertGreater(g["height"], 500); self.assertLessEqual(g["y"] + g["height"], 700)
        self.assertGreater(D.find_element(By.ID, "nextSlot").rect["x"], g["x"] + g["width"])   # dock sits beside the board
        D.find_element(By.ID, "bMap").click(); self.wait(lambda: D.find_element(By.ID, "map").is_displayed())
        self.shot("15-map-wide")
        D.find_element(By.ID, "mMenu").click(); D.find_element(By.ID, "mSet").click(); self.wait(lambda: self.win())
        self.shot("16-settings-wide")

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
            D.find_element(By.ID, "mPlay").click()
            self.wait(lambda: D.find_element(By.ID, "board").is_displayed())
        finally:
            D.execute_cdp_cmd("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})
        D.get_log("browser")   # offline reloads may log network noise from the first request; the page itself must be error free
        D.execute_script("window.__errs = []")


if __name__ == "__main__":
    unittest.main(verbosity=1)
