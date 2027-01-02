#!/usr/bin/env python3
"""Browser-based layout regression gate for the built MoonDrive Android web bundle.

All eight ActiveScreen routes, installed-app filters, active route guidance,
settings categories and the major system/driving overlays. No network or live
vehicle data is needed. On failure, exit nonzero and save diagnostics.
"""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import json
import os
import re
import threading
import traceback

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = Path(os.environ.get("MOONDRIVE_RESPONSIVE_RESULTS",str(ROOT / "responsive-results")))
VIEWPORTS = [(300,512), (320,568), (390,820), (480,800), (600,1000),
             (480,320), (800,480), (1024,600), (1280,700), (1280,720), (1280,480), (768,1024), (1080,1920), (1920,720), (1920,1080)]
# 76 installed apps plus internal modules, mirroring a real head unit.
APPS = [{"packageName": f"test.app{i}", "label": name} for i, name in enumerate(
    ["2ГИС", "70mai", "Безопасность", "Галерея", "Диктофон", "Диск", "Документы"] +
    [f"Приложение {i} — тестовый длинный заголовок" for i in range(69)])]
ROUTE = {
    "destination":{"name":"Пункт назначения","lat":55.7475,"lng":37.65},
    "selectedRouteIndex":0,
    "route":{"coords":[[55.75,37.618],[55.75,37.627],[55.7475,37.627],[55.7475,37.65]],
             "distanceMeters":2260,"durationMillis":420000,
             "steps":[{"type":"depart","label":"Старт","distanceMeters":570,"cumDistanceM":0,"streetName":"улица Тестовая"},
                      {"type":"turn","modifier":"right","label":"Поверните направо · улица Курмангазы","distanceMeters":275,"cumDistanceM":570,"streetName":"улица Курмангазы","lanes":[{"indications":["left"],"valid":False},{"indications":["straight","right"],"valid":True,"validIndication":"right"},{"indications":["right"],"valid":True}]},
                      {"type":"arrive","label":"Пункт назначения","distanceMeters":1400,"cumDistanceM":845,"streetName":"улица Тестовая"}]}}
PROFILE_KEY = "moondrive_launcher_profile_v1"
COVERED_SCREENS = {"home","apps","phone","checklist","weather","media","map","settings"}

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

@contextmanager
def serve_bundle():
    directory = ROOT / "dist"
    if not (directory / "index.html").is_file():
        raise RuntimeError("dist/index.html missing; run npm run build:android first")
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(directory)))
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{httpd.server_port}/"
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join()

def rect(locator, *, remount=False):
    expect(locator).to_be_visible(timeout=10000)
    result = locator.bounding_box()
    # A responsive widget can remount between the visibility check and measurement.
    # Retry only an empty measurement, never failed bounds or overlap assertions.
    if remount and (not result or not result["width"] or not result["height"]):
        locator.evaluate("e => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",timeout=3000)
        expect(locator).to_be_visible(timeout=3000)
        result = locator.bounding_box()
    assert result and result["width"] > 0 and result["height"] > 0, f"Zero-size element: {locator}"
    return result

def inside(inner, outer, label, axes="xy"):
    for axis, size in (("x","width"),("y","height")):
        if axis in axes:
            assert (inner[axis] >= outer[axis]-2 and
                    inner[axis]+inner[size] <= outer[axis]+outer[size]+2), f"{label}: out of bounds {inner} vs {outer}"

def separate(a, b, label):
    assert (a["x"]+a["width"]<=b["x"]+2 or b["x"]+b["width"]<=a["x"]+2 or
            a["y"]+a["height"]<=b["y"]+2 or b["y"]+b["height"]<=a["y"]+2), f"{label}: overlap {a}, {b}"

def no_horizontal_overflow(locator, name):
    sizes = locator.evaluate("(e) => [e.scrollWidth,e.clientWidth]")
    assert sizes[0] <= sizes[1]+3, f"{name}: horizontal overflow {sizes}"

def layout_root(page, selector):
    root = page.locator(selector)
    bounds = rect(root)
    viewport = {"x":0,"y":0,**page.viewport_size}
    inside(bounds, viewport, selector)
    assert bounds["height"] >= 70 and bounds["width"] >= 150, f"{selector} has no usable space: {bounds}"
    no_horizontal_overflow(root, selector)
    return root

def require_controls_inside(root, name):
    """Reject horizontally clipped buttons, ignoring intentionally scrollable strips.

    Vertical scroll is normal for lists/settings. A horizontal strip (e.g. settings
    categories or the dock) is allowed only when its overflow is actually scrollable.
    """
    bad = root.evaluate("""root => {
      const r = root.getBoundingClientRect(), bad = [];
      for (const el of root.querySelectorAll('button,input,select,[role="button"],[role="switch"]')) {
        const b = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (!b.width || !b.height || s.visibility === 'hidden' || s.display === 'none' ||
            el.closest('[aria-hidden="true"]') || b.bottom <= r.top || b.top >= r.bottom) continue;
        let clipped = b.left < r.left-3 || b.right > r.right+3, scrollable = false;
        for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
          const ps = getComputedStyle(p), pr = p.getBoundingClientRect();
          if (['auto','scroll'].includes(ps.overflowX) && p.scrollWidth > p.clientWidth+3) {
            scrollable = true; break;
          }
          if (['hidden','clip'].includes(ps.overflowX) &&
              (b.left < pr.left-3 || b.right > pr.right+3)) clipped = true;
        }
        if (clipped && !scrollable) bad.push((el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0,80));
      }
      return bad.slice(0,12);
    }""")
    assert not bad, f"{name}: clipped horizontal controls: {bad}"

def click(locator):
    locator.click(timeout=10000)

def dock(page, name):
    click(page.locator('[data-dock-position]').get_by_role('button',name=name,exact=True))

def screen(page, name):
    root = page.locator(f'[data-active-screen="{name}"]')
    expect(root.locator(':scope > *').first).to_be_visible(timeout=15000)
    page.evaluate("document.fonts.ready")
    return layout_root(page, f'[data-active-screen="{name}"]')

def check_home(page, root):
    workspace=root.locator("[data-workspace]")
    expect(workspace.locator(".ws-row")).to_be_visible()
    expect(workspace.locator(".ws-pages,.ws-picker")).to_have_count(0)
    if workspace.get_attribute("data-workspace")=="original":
        actions=workspace.locator(".ws-actions")
        btns=actions.locator("button").all()
        assert len(btns)==3, "Workspace shortcuts missing"
        inside(rect(actions),rect(workspace),"home actions")
        for i,btn in enumerate(btns):
            inside(rect(btn),rect(actions),"home shortcut")
            for old in btns[:i]: separate(rect(old),rect(btn),"home shortcuts")
    bar=workspace.locator(".ws-status")
    inside(rect(bar),rect(workspace),"status group")
    # The startup briefing expires on a timer. Capture all bounds in the same
    # frame so its disappearance cannot mix coordinates from two different states.
    snapshot=workspace.evaluate("""root=>{
      const box=e=>e && e.getBoundingClientRect().toJSON();
      const alert=root.querySelector('.ws-alert button,.ws-alert [role=button]');
      if (!alert || !alert.getClientRects().length || getComputedStyle(alert).visibility==='hidden') return null;
      return {alert:box(alert),stage:box(root),bar:box(root.querySelector('.ws-status')),
              actions:box(root.querySelector('.ws-actions'))};
    }""")
    if snapshot:
        alert=snapshot["alert"]
        assert alert["width"]>0 and alert["height"]>0,alert
        inside(alert,snapshot["stage"],"OBD alert")
        separate(snapshot["bar"],alert,"OBD alert/status")
        if snapshot["actions"]: separate(snapshot["actions"],alert,"OBD alert vs shortcuts")
    no_horizontal_overflow(root, "home")

def check_apps(page, root, tr, narrow):
    directory = root.locator(".app-directory")
    expect(directory.get_by_role("button",name="2ГИС",exact=True)).to_be_visible(timeout=10000)
    assert directory.locator(".app-directory-grid .app-directory-card").count() >= len(APPS), "Native apps fixture missing"
    search = directory.locator(".app-directory-search")
    filters = directory.locator(".app-directory-filters")
    controls = directory.locator(".app-directory-controls")
    inside(rect(search),rect(controls),"app search")
    inside(rect(filters),rect(controls),"app filters")
    separate(rect(search),rect(filters),"search / filters")
    if narrow:
        assert rect(filters)["y"] >= rect(search)["y"]+rect(search)["height"]-1, "App filters must occupy second row"
        assert rect(search)["width"] >= rect(controls)["width"]-3, "Search must use full row"
    no_horizontal_overflow(filters, "app filters")
    buttons = filters.locator("button").all()
    assert len(buttons)==3, "Missing app filters"
    for btn in buttons:
        inside(rect(btn),rect(filters),"app filter")
        click(btn)
        expect(btn).to_have_attribute("aria-pressed","true")
    click(buttons[0])
    field = search.locator("input")
    field.fill("2ГИС")
    expect(directory.get_by_role("button",name="2ГИС",exact=True)).to_be_visible()
    assert directory.locator(".app-directory-grid .app-directory-card").count()==1, "Search failed"
    click(search.get_by_role("button",name=tr("Очистить поиск")))
    assert directory.locator(".app-directory-grid .app-directory-card").count() >= len(APPS)
    no_horizontal_overflow(directory,"applications")

def check_map(page, root):
    card = root.get_by_test_id("route-guidance-card")
    label = root.get_by_test_id("route-turn-label")
    quick = root.locator(".map-quick-destinations")
    island = page.locator('[data-dock-over-map] .m3e-dock-island')
    inside(rect(label),rect(card),"maneuver")
    assert rect(label)["width"] >= 100, f"Maneuver squeezed: {rect(label)}"
    inside(rect(card),rect(root),"route card")
    trip = root.get_by_test_id("route-trip-card")
    progress = trip.get_by_test_id("route-progress-bar")
    lanes = root.get_by_test_id("lane-guidance-strip")
    inside(rect(lanes),rect(root),"independent lane guidance")
    inside(rect(trip),rect(root),"bottom trip")
    inside(rect(progress),rect(trip),"route progress")
    separate(rect(lanes),rect(card),"lane guidance / maneuver")
    separate(rect(card),rect(trip),"maneuver / trip")
    separate(rect(lanes),rect(trip),"lane guidance / trip")
    assert rect(card)["height"] <= 105, f"Maneuver card too tall: {rect(card)}"
    assert rect(progress)["width"] >= 100, "Route progress squeezed"
    assert lanes.locator('[role="listitem"]').count() == 3, "Lane data lost"
    assert lanes.locator('[aria-current="true"]').count() == 2, "Incorrect active lanes"
    no_horizontal_overflow(lanes,"lane strip")
    rail = root.locator(".premium-controls-rail")
    inside(rect(rail),rect(root),"map controls")
    separate(rect(card),rect(rail),"route card / controls")
    separate(rect(lanes),rect(rail),"lanes / controls")
    separate(rect(trip),rect(rail),"trip / controls")
    separate(rect(quick),rect(rail),"quick destinations / controls")
    inside(rect(quick),rect(root),"quick destinations")
    separate(rect(card),rect(quick),"route card / quick destinations")
    separate(rect(trip),rect(quick),"trip / quick destinations")
    separate(rect(lanes),rect(quick),"lanes / quick destinations")
    separate(rect(trip),rect(island),"trip / dock")
    separate(rect(lanes),rect(island),"lanes / dock")
    separate(rect(card),rect(island),"route card / dock")
    separate(rect(quick),rect(island),"quick destinations / dock")
    for btn in root.locator(".map-route-actions button").all():
        inside(rect(btn),rect(trip),"route action")
    if page.viewport_size["height"] > page.viewport_size["width"]:
        assert rect(island)["width"] >= page.viewport_size["width"]-20, "Portrait dock is not full width"

def check_settings(page, root):
    nav = root.locator(".vision-settings-nav")
    content = root.locator(".vision-settings-content")
    inside(rect(nav),rect(root),"settings categories")
    inside(rect(content),rect(root),"settings details")
    separate(rect(nav),rect(content),"settings navigation/details")
    assert nav.locator("button").count() == 12, "Settings category inventory changed: update coverage"
    assert page.evaluate("""async () => {
        const faces=await document.fonts.load('16px "MoonDrive Currency"', '₸₴');
        return faces.length > 0 && faces.every(f => f.status === 'loaded');
    }"""), "Local currency glyph font failed to load"

    w,h=page.viewport_size["width"],page.viewport_size["height"]
    if w>650 and w/h>=0.9:
        assert rect(nav)["width"]>=195, "Settings sidebar unexpectedly narrowed"
        for label in nav.locator("button > span:first-of-type").all():
            assert label.evaluate("e => e.scrollWidth <= e.clientWidth+2"), "Clipped settings category"

    for btn in nav.locator("button").all():
        click(btn)
        expect(btn).to_have_attribute("aria-pressed","true")
        currency=content.locator('#sys-currency-select')
        if currency.count() and currency.is_visible():
            assert currency.locator('.font-mono-tabular').first.evaluate("e => getComputedStyle(e).fontFamily.includes('MoonDrive Currency')"), "Currency select lost offline glyph fallback"
        no_horizontal_overflow(content,"settings details")
    click(nav.locator("button").first)

def check_system(page, tr):
    # Wi-Fi status icon opens the existing system dialog. No settings are changed.
    click(page.locator('.ws-status').get_by_role("button",name=tr("Подключения"),exact=True))
    dialog = layout_root(page,'.vision-system-dialog')
    tabs = dialog.locator(".vision-system-tabs button")
    assert tabs.count()==4
    for btn in tabs.all():
        click(btn)
        expect(btn).to_have_attribute("aria-pressed","true")
        body = dialog.locator(".vision-system-body")
        no_horizontal_overflow(body,"system body")
        # Stress font metrics as well as the default font: head units and CI
        # can have wider fallback glyphs than the developer's workstation.
        if page.viewport_size["width"] <= 320:
            wizard = body.get_by_role("button", name=tr("Мастер устройств (BT · OBD · TPMS)"), exact=True)
            if wizard.count():
                wizard.evaluate("(el) => el.style.fontSize = '14px'")
                try:
                    no_horizontal_overflow(body, "system body with wider labels")
                    inside(rect(wizard), rect(body), "Bluetooth device wizard", axes="x")
                finally:
                    wizard.evaluate("(el) => el.style.removeProperty('font-size')")
    close = dialog.get_by_role("button",name=tr("Закрыть"),exact=True)
    inside(rect(close),rect(dialog),"system close")
    click(close)
    expect(dialog).to_have_count(0)

def check_wizard(page, tr):
    dock(page,tr("Настройки"))
    root=screen(page,"settings")
    click(root.locator(".vision-settings-nav").get_by_role("button",name=tr("О программе"),exact=True))
    click(root.get_by_role("button",name=re.compile("^"+re.escape(tr("Мастер настройки (3 шага)")))))
    wizard=page.get_by_role("dialog",name=tr("Мастер настройки MoonDrive"))
    inside(rect(wizard),{"x":0,"y":0,**page.viewport_size},"first-run wizard")
    radios=wizard.get_by_role("radiogroup",name=tr("Шаги мастера настройки")).get_by_role("radio")
    assert radios.count()==3
    for radio in radios.all():
        click(radio)
        expect(radio).to_have_attribute("aria-checked","true")
    click(wizard.get_by_role("button",name=tr("Закрыть"),exact=True))
    expect(wizard).to_have_count(0)

def check_demo_alerts(page, tr):
    # Actual demo mode creates the alert/status state from the user's screenshot.
    dock(page,tr("Настройки"))
    root=screen(page,"settings")
    click(root.locator(".vision-settings-nav").get_by_role("button",name=tr("Общие"),exact=True))
    click(root.get_by_role("button",name=tr("Запустить"),exact=True))
    dock(page,tr("Домой"))
    root=screen(page,"home")
    stop=page.get_by_role("button",name=tr("Остановить демо-поездку"))
    expect(stop).to_be_visible(timeout=10000)
    alert=root.locator(".ws-alert").get_by_role("button").filter(has_text="Ошибки ЭБУ")
    expect(alert).to_be_visible(timeout=10000)
    check_home(page,root)
    click(alert)
    dialog=page.locator('[aria-labelledby="warnings-modal-title"]')
    inside(rect(dialog),{"x":0,"y":0,**page.viewport_size},"warnings dialog")
    click(dialog.get_by_role("button",name=tr("Закрыть"),exact=True))
    expect(dialog).to_have_count(0)
    click(stop)

def workspace_choice(page,preset=None):
    lang=page.evaluate("navigator.language.split('-')[0]")
    labels={} if lang=="ru" else json.loads((ROOT/"src"/"i18n"/f"{lang}.json").read_text())
    dock(page,labels.get("Настройки","Настройки"))
    root=screen(page,"settings")
    click(root.locator(".vision-settings-nav button").first)
    picker=root.locator("[data-workspace-picker]")
    expect(picker).to_be_visible()
    size=page.locator("[data-workspace-picker]").evaluate("el=>[innerWidth,innerHeight]")
    w,h=size
    expected={"portrait"} if h>w else {"wide"} if w>=2.12*h else {"original","panorama","cockpit"}
    present=set(picker.locator("[data-page]").evaluate_all("els=>els.map(el=>el.dataset.page)"))
    assert present & {"original","panorama","cockpit","wide","portrait"} == expected, (present,expected)
    if preset:
        option=picker.locator(f'[data-page="{preset}"]')
        click(option)
        expect(option).to_have_attribute("aria-pressed","true")
        dock(page,labels.get("Домой","Домой"))
    else:
        click(picker.locator("[data-editor]"))

def check_workspace(page, width, height):
    """Exercise Workspace, both editor entry points and the driving interlock."""
    root=page.locator("[data-workspace]")
    expect(root.locator(".ws-row")).to_be_visible(timeout=15000)
    def bounds(preset=None):
        # A portrait stage and a landscape stage have different origins and scales.
        # Read every DOMRect in one frame. Never combine two layouts or retry a failure.
        state=root.evaluate("""async root=>{
          await document.fonts.ready;
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const box=e=>{
            if (!e || getComputedStyle(e).visibility !== 'visible') throw Error("Hidden Workspace element");
            const {x,y,width,height}=e.getBoundingClientRect();
            if(!(width>0 && height>0)) throw Error("Empty Workspace element: "+e.className);
            return {x,y,width,height};
          };
          const row=root.querySelector('.ws-row');
          return {preset:root.dataset.workspace,box:box(root),dock:box(root.querySelector('[data-vision-dock]')),
            row:box(row),cards:Array.from(row.children,box)};
        }""")
        if preset: assert state["preset"]==preset, state
        box,dock,row,cards=(state[k] for k in ("box","dock","row","cards"))
        assert cards, state
        inside(dock,box,"workspace dock")
        inside(row,box,"workspace cards")
        separate(row,dock,"workspace/dock "+state["preset"])
        for i,card in enumerate(cards):
            inside(card,row,"workspace card")
            for other in cards[:i]: separate(card,other,"workspace cards")
    initial="portrait" if height>width else "wide" if width>=2.12*height else "original"
    bounds(initial)
    if (width,height) not in [(800,480),(1280,700),(1920,720),(390,820)]: return
    for preset in (("panorama","cockpit","original") if initial=="original" else (initial,)):
        workspace_choice(page,preset)
        expect(root).to_have_attribute("data-workspace",preset)
        bounds(preset)
        if preset in ("wide","panorama","portrait"):
            expect(root.locator(".ws-map")).to_be_visible()
            separate(rect(root.locator(".ws-tools")),rect(root.locator(".ws-eta")),"route/tools")
    if (width,height) in [(1280,700),(1920,720),(390,820)]:
        def read_ws():
            return page.evaluate("key=>JSON.parse(localStorage.getItem(key)).workspace",PROFILE_KEY)
        before=read_ws()
        workspace_choice(page)
        root.locator(".ws-done").click()
        expect(root.locator(".ws-row")).to_be_visible()
        bounds(initial)
        assert read_ws()==before,"Saving an untouched factory desktop modified the profile"
    if (width,height)!=(800,480): return
    # A drag never changes desks. Holding a free part of the same desk opens the editor.
    stage=rect(root.locator(".ws-stage"))
    x,y=stage["x"]+stage["width"]*.52,stage["y"]+stage["height"]*.25
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+85,y,steps=4)
    page.mouse.up()
    expect(root).to_have_attribute("data-workspace","original")
    expect(root.locator(".ws-row"),"A drag must leave the original desktop open").to_be_visible()
    canvas=root.locator(".ws-canvas")
    expect(canvas).to_have_count(0)
    # Wait for a real background hit, even if a transition is still covering it.
    page.wait_for_function("""([x,y]) => document.elementFromPoint(x,y)?.matches(
        '[data-workspace="original"] .ws-stage .ws-body'
    )""",arg=[x,y],timeout=5000)
    page.mouse.move(x,y)
    page.mouse.down()
    try:
        # A busy renderer can process pointerup before the overdue 650 ms timer.
        # Keep the pointer down until the real editor opens, bounded by the assertion.
        expect(canvas,"Workspace editor did not open on long press").to_be_visible(timeout=5000)
    finally:
        page.mouse.up()
    expect(canvas,"Workspace editor closed on pointer release").to_be_visible()
    separate(rect(canvas),rect(root.locator(".ws-panel")),"editor panel")
    separate(rect(canvas),rect(root.locator(".ws-tabs")),"editor tabs")
    expect(root.locator(".ws-tabs button")).to_have_count(5)
    root.locator(".ws-tabs button").nth(2).click()
    expect(root.locator(".ws-panel section > button")).to_have_count(3)
    root.locator(".ws-tabs button").first.click()
    click(root.locator('.ws-select button').nth(1))
    expect(root.locator('.ws-bindings [data-add]')).to_have_count(1)
    click(root.locator('.ws-select button').first)
    root.locator('[data-add="weather"]').click()
    expect(canvas.locator('[data-widget="weather"]')).to_be_visible()
    root.locator(".ws-tabs button").nth(3).click()
    sliders=root.locator(".ws-panel input[type=range]")
    expect(sliders).to_have_count(2)
    sliders.first.fill("70")
    sliders.last.fill("12")
    root.locator(".ws-default").click()
    expect(sliders.first).to_have_value("100")
    expect(sliders.last).to_have_value("20")
    root.locator(".ws-toolbar button").nth(2).click()
    expect(sliders.first).to_have_value("70")
    expect(sliders.last).to_have_value("12")
    root.locator(".ws-default").click()
    root.locator(".ws-tabs button").last.click()
    thumbs=root.locator(".ws-library .ws-paper svg")
    expect(thumbs).to_have_count(8)
    assert thumbs.evaluate_all("""svgs => svgs.every(s=>{
      const box=s.closest('.ws-paper')
      return s.clientWidth===box.clientWidth && s.clientHeight===box.clientHeight &&
        getComputedStyle(box,'::after').content==='none'
    })""")
    before=canvas.locator('.ws-tile').evaluate_all("els=>els.map(e=>[e.dataset.widget,e.style.gridArea])")
    root.locator(".ws-done").click()
    expect(root).to_have_attribute("data-workspace","custom")
    page.reload(wait_until="networkidle")
    expect(root.locator('[data-widget="weather"]')).to_be_visible()
    assert root.locator(".ws-tile").count()==4
    assert before==root.locator('.ws-tile').evaluate_all("els=>els.map(e=>[e.dataset.widget,e.style.gridArea])")
    style=root.locator('[data-widget="weather"] .ws-fit').evaluate("e=>[e.style.opacity,e.style.borderRadius]")
    assert style==["1","20px"],style
    bounds("custom")
    # Exercise the movement lock explicitly, outside the preset switch sequence.
    workspace_choice(page)
    expect(canvas,"Workspace editor did not open from Settings").to_be_visible()
    page.evaluate("window.__responsiveGpsSpeedMps=2")
    expect(canvas).to_have_count(0,timeout=16000)
    expect(root).to_have_attribute("data-workspace","custom")
    bounds("custom")
    print("PASS Workspace presets + editor + reload",flush=True)

def profile_context(browser, base, language, theme, width, height):
    ctx = browser.new_context(viewport={"width":width,"height":height}, locale=language,
                              has_touch=True, reduced_motion="reduce", service_workers="block")
    ctx.route("**/*",lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    ctx.add_init_script("""localStorage.setItem('moondrive_first_run_setup_done_v1','1');
      window.MoonDriveBridge = {getInstalledApps:()=>JSON.stringify("""+json.dumps(APPS,ensure_ascii=False)+""")};
      // Open the editor while stationary. A first moving fix can close an open picker.
      window.__responsiveGpsSpeedMps = sessionStorage.getItem('testDriving') ? 2 : 0;
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(cb){const sample=()=>cb({coords:{latitude:55.75,longitude:37.620,heading:90,speed:window.__responsiveGpsSpeedMps,accuracy:4,altitude:null},timestamp:Date.now()});setTimeout(sample,100);return setInterval(sample,4000);},
        clearWatch(id){clearInterval(id);}, getCurrentPosition(cb){cb({coords:{latitude:55.75,longitude:37.620,heading:90,speed:window.__responsiveGpsSpeedMps,accuracy:4},timestamp:Date.now()});}
      },configurable:true});
      if(!localStorage.getItem('moondrive:active-route:v1')){
        const route = """+json.dumps(ROUTE,ensure_ascii=False)+""";route.savedAt=Date.now();
        localStorage.setItem('moondrive:active-route:v1',JSON.stringify(route));}
    """)
    page=ctx.new_page()
    errors=[]
    page.on("pageerror", lambda error: errors.append(str(error)))
    return ctx,page,errors

def prepare_profile(page, base, language, theme, width, height):
    # The caller already owns the context for diagnostics if Workspace setup fails.
    page.goto(base,wait_until="networkidle")
    expect(page.locator("[data-workspace]")).to_be_visible(timeout=15000)
    profile=page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",PROFILE_KEY)
    check_workspace(page,width,height)
    page.evaluate("sessionStorage.setItem('testDriving','1')")
    profile["workspace"]["enabled"]=False # Migration must never revive the old launcher.
    profile["themeSettings"].update(mode=theme,backgroundStyle="kitsune",reduceMotion=True)
    profile["systemSettings"].update(language=language,autoCheckUpdates=False)
    profile["safetySettings"]["autoDrivingMode"]=False
    page.evaluate("([key,profile])=>localStorage.setItem(key,JSON.stringify(profile))",[PROFILE_KEY,profile])
    page.reload(wait_until="networkidle")
    expect(page.locator("[data-workspace]")).to_be_visible(timeout=15000)
    expect(page.locator(".vision-hero")).to_have_count(0)

def run_case(page, tr, width, height, full, lang):
    page.set_viewport_size({"width":width,"height":height})
    print(f"Checking {width}x{height}",flush=True)
    dock(page,tr("Домой"))
    root=screen(page,"home")
    check_home(page,root)
    require_controls_inside(root,"home")
    print("  home",flush=True)
    dock(page,tr("Приложения"))
    root=screen(page,"apps")
    check_apps(page,root,tr,width<=650)
    require_controls_inside(root,"apps")
    print("  apps",flush=True)
    for name,label in [("phone","Телефон BT"),("checklist","В дорогу"),("weather","Погода")]:
        click(root.locator(".app-directory").get_by_role("button",name=re.compile("^"+re.escape(tr(label)))).first)
        view=screen(page,name)
        require_controls_inside(view,name)
        print("  "+name,flush=True)
        dock(page,tr("Приложения"))
        root=screen(page,"apps")
    dock(page,tr("Медиа"))
    root=screen(page,"media")
    expect(root.locator('[data-vision-media]')).to_be_visible()
    require_controls_inside(root,"media")
    print("  media",flush=True)
    dock(page,tr("Карты"))
    root=screen(page,"map")
    check_map(page,root)
    print("  map",flush=True)
    dock(page,tr("Настройки"))
    root=screen(page,"settings")
    if full:
        check_settings(page,root)
    require_controls_inside(root,"settings")
    print("  settings",flush=True)
    if full:
        # OBD opens as an apps utility, not a ninth ActiveScreen.
        dock(page,tr("OBD-II CAN"))
        root=screen(page,"apps")
        console=root.locator(".vision-vehicle-console")
        expect(console).to_be_visible(timeout=10000)
        close=console.get_by_role("button",name=tr("Закрыть диагностику"))
        inside(rect(close),rect(root),"OBD close")
        click(close)
        expect(console).to_have_count(0)
        print("  obd",flush=True)
        dock(page,tr("Домой"))
        check_system(page,tr)
        print("  system",flush=True)
        dock(page,tr("Настройки"))
        root=screen(page,"settings")
        click(root.locator(".vision-settings-nav").get_by_role("button",name=tr("Автомобиль"),exact=True))
        click(root.get_by_role("radio",name=tr("Безопасность"),exact=True))
        click(root.get_by_role("button",name=tr("Проверить"),exact=True).first)
        driving=layout_root(page,'[data-vision-drive="true"]')
        exit_test=driving.get_by_role("button",name=tr("Завершить тест"))
        inside(rect(exit_test),rect(driving),"driving exit")
        gauge=driving.locator(".vision-drive-instrument")
        media=driving.locator(".vision-drive-media")
        player=media.locator(".vision-drive-player")
        mute=media.locator("button").first
        speed=driving.locator("[data-drive-speed]")
        body=driving.locator(".vision-drive-body")
        inside(rect(gauge),rect(body),"driving instrument inside available body")
        inside(rect(gauge),rect(driving),"driving instrument")
        inside(rect(speed),rect(gauge),"speed readout")
        inside(rect(player),rect(media),"driving player")
        inside(rect(mute),rect(media),"driving mute")
        separate(rect(mute),rect(player),"mute/player")
        separate(rect(gauge),rect(media),"instrument/player")
        p,m=rect(player),rect(media)
        assert abs((p["x"]+p["width"]/2)-(m["x"]+m["width"]/2))<=2, "Driving player is not centered"
        assert media.evaluate("e => getComputedStyle(e).borderTopWidth === '0px'"), "Unexpected media divider"
        assert player.evaluate("e => getComputedStyle(e).borderLeftWidth === '0px'"), "Unexpected mute divider"
        for wing in driving.locator("[data-drive-wing]:not([hidden])").all():
            inside(rect(wing),rect(driving),"driving wing",axes="x")
            separate(rect(wing),rect(gauge),"wing/instrument")
        no_horizontal_overflow(media,"driving media")

        if (width,height)==(800,480):
            # Stress the exact failing resolution in every locale. Growing the
            # header and media must shrink the gauge even without a window resize.
            header=driving.locator("header")
            old_diameter=rect(gauge)["height"]
            old_header=rect(header)["height"]
            old_media=rect(media)["height"]
            header.evaluate("(e,h)=>e.style.minHeight=h+'px'",old_header+24)
            media.evaluate("(e,h)=>e.style.minHeight=h+'px'",old_media+16)
            page.wait_for_function("""old => {
              const g=document.querySelector('.vision-drive-instrument').getBoundingClientRect();
              const b=document.querySelector('.vision-drive-body').getBoundingClientRect();
              return g.height < old - 2 && g.top >= b.top - 1 && g.bottom <= b.bottom + 1;
            }""",arg=old_diameter)
            inside(rect(gauge),rect(body),"instrument after header/footer grow")
            separate(rect(gauge),rect(media),"instrument/player after header/footer grow")
            inside(rect(speed),rect(gauge),"speed after header/footer grow")
            header.evaluate("e=>e.style.removeProperty('min-height')")
            media.evaluate("e=>e.style.removeProperty('min-height')")
            page.wait_for_function("""old => {
              const g=document.querySelector('.vision-drive-instrument').getBoundingClientRect();
              const b=document.querySelector('.vision-drive-body').getBoundingClientRect();
              return Math.abs(g.height-old)<=2 && g.bottom<=b.bottom+1;
            }""",arg=old_diameter)

        click(exit_test)
        expect(driving).to_have_count(0)
        print("  driving",flush=True)
        if lang=="ru" and (width,height) in [(390,820),(480,320)]:
            check_wizard(page,tr)
            print("  wizard (3 steps)",flush=True)
        if lang=="ru" and (width,height)==(390,820):
            check_demo_alerts(page,tr)
            print("  demo alerts",flush=True)
    dock(page,tr("Домой"))
    screen(page,"home")

def check_workspace_widgets(page,tr):
    profile=page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",PROFILE_KEY)
    shape="portrait" if page.viewport_size["height"]>page.viewport_size["width"] else "landscape"
    grid={"cols":4,"rows":2,"cells":[
        dict(widget="weather",x=0,y=0,w=2,h=2),
        dict(widget="clock_weather",x=2,y=0,w=2,h=1),
        dict(widget="speed_trip",x=2,y=1,w=2,h=1)]}
    ws=profile["workspace"]
    ws["pages"].append(dict(id="test-fit",theme="original",name="Fit",grids={shape:grid}))
    ws["selected"][shape]="test-fit"
    page.evaluate("([key,p])=>localStorage.setItem(key,JSON.stringify(p))",[PROFILE_KEY,profile])
    page.reload(wait_until="networkidle")
    home=page.locator('[data-workspace="custom"]')
    for widget,selector in [("weather",".ws-weather-now"),("clock_weather",".ws-time"),("speed_trip",".ws-metrics")]:
        slot=home.locator(f'[data-widget="{widget}"]')
        value=slot.locator(selector).first
        inside(rect(value),rect(slot),widget+" reading")
        no_horizontal_overflow(slot,widget)
    weather=home.locator(".ws-weather")
    assert rect(weather)["width"]>=rect(home.locator('[data-widget="weather"]'))["width"]-2
    assert rect(weather.locator("b").first)["width"]>=rect(weather)["width"]*.16
    separate(rect(weather),rect(home.locator(".ws-metrics")),"weather/speed")
    print("  Workspace weather, clock, speed",flush=True)

def check_auto_driving_dropdown(page, tr):
    # Reproduce: user opens the currency list, actual simulated GPS speed crosses
    # the automatic lock threshold, then the vehicle stops. No UI click closes it.
    profile=page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",PROFILE_KEY)
    profile["safetySettings"].update(autoDrivingMode=True,drivingSpeedThreshold=30)
    profile["hardwareModules"]["gpsEnabled"]=True
    initial_currency=profile["maintenanceSettings"]["currency"]
    page.evaluate("([key,profile])=>localStorage.setItem(key,JSON.stringify(profile))",[PROFILE_KEY,profile])
    page.reload(wait_until="networkidle")
    dock(page,tr("Настройки"))
    root=screen(page,"settings")
    click(root.locator(".vision-settings-nav").get_by_role("button",name=tr("Общие"),exact=True))
    currency=root.locator('#sys-currency-select')
    host=page.locator('[data-dropdown-host="true"]')
    menu=host.get_by_role('listbox')
    click(currency)
    expect(menu).to_be_visible()
    page.evaluate("window.__responsiveGpsSpeedMps=25")
    driving=page.locator('[data-vision-drive="true"]')
    expect(driving).to_be_visible(timeout=20000)
    expect(host).to_be_hidden()
    expect(host.locator('[role="listbox"]')).to_have_count(0)
    expect(currency).to_have_attribute('aria-expanded','false')
    expect(currency).to_be_disabled()
    page.keyboard.press('ArrowDown')
    assert page.evaluate("(key)=>JSON.parse(localStorage.getItem(key)).maintenanceSettings.currency",PROFILE_KEY)==initial_currency
    page.evaluate("window.__responsiveGpsSpeedMps=0")
    expect(driving).to_have_count(0,timeout=20000)
    expect(currency).to_be_enabled()
    expect(currency).to_have_attribute('aria-expanded','false')
    expect(host.locator('[role="listbox"]')).to_have_count(0)
    click(currency)
    expect(menu).to_be_visible()
    page.keyboard.press('Escape')
    expect(host.locator('[role="listbox"]')).to_have_count(0)
    print("  automatic driving dismisses currency dropdown and does not reopen it",flush=True)


def main():
    # Fail closed when a developer adds a new route without adding a browser check.
    declaration = re.search(r"export type ActiveScreen\s*=\s*([^;]+);",
                            (ROOT/"src/types/launcher.ts").read_text())
    assert declaration, "ActiveScreen definition not found"
    actual = set(re.findall(r"[\'\"]([^\'\"]+)[\'\"]", declaration.group(1)))
    assert actual == COVERED_SCREENS, f"Update responsive route coverage: {actual ^ COVERED_SCREENS}"
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--size", action="append", help="Only selected WxH cases (debugging)")
    parser.add_argument("--locale", choices=["ru","en","kk"], help="Only one locale (debugging)")
    args=parser.parse_args()
    sizes=[tuple(map(int,s.lower().split("x"))) for s in args.size] if args.size else VIEWPORTS
    # Full matrix in Russian; English and Kazakh exercise the narrow translations
    # and a common landscape size. Both light and dark themes are represented.
    suites=[("ru","dark",sizes)] if not args.locale else [(args.locale,"light" if args.locale=="en" else "dark",sizes)]
    if not args.locale:
        suites.extend([("en","light",sizes if args.size else [(300,512),(390,820),(800,480)]),
                       ("kk","dark",sizes if args.size else [(300,512),(390,820),(800,480)])])
    ARTIFACTS.mkdir(parents=True,exist_ok=True)
    results=[]
    with serve_bundle() as base, sync_playwright() as pw:
        options={"headless":True,"args":["--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}
        if os.environ.get("MOONDRIVE_CHROMIUM"):
            options["executable_path"]=os.environ["MOONDRIVE_CHROMIUM"]
        browser=pw.chromium.launch(**options)
        try:
            for lang,theme,case_sizes in suites:
                translations={} if lang=="ru" else json.loads((ROOT/"src"/"i18n"/f"{lang}.json").read_text())
                tr=lambda key: translations.get(key,key)
                for w,h in case_sizes:
                    name=f"{lang}-{theme}-{w}x{h}"
                    ctx=None
                    try:
                        ctx,page,errors=profile_context(browser,base,lang,theme,w,h)
                        prepare_profile(page,base,lang,theme,w,h)
                        run_case(page,tr,w,h,full=True,lang=lang)
                        if lang=="ru" and (w,h) in [(390,820),(800,480),(1024,600)]:
                            check_workspace_widgets(page,tr)
                        if lang=="ru" and (w,h)==(800,480):
                            check_auto_driving_dropdown(page,tr)
                        assert not errors, f"Unhandled JS errors: {errors}"
                        results.append({"case":name,"status":"passed"})
                        print(f"PASS {name}: 8 screens + 12 settings categories + OBD / system / driving",flush=True)
                    except Exception as error:
                        results.append({"case":name,"status":"failed","error":str(error)})
                        print(f"FAIL {name}: {error}",flush=True)
                        traceback.print_exc()
                        if ctx and ctx.pages:
                            try:
                                ctx.pages[0].screenshot(path=str(ARTIFACTS/f"{name}.png"),timeout=5000)
                                (ARTIFACTS/f"{name}.html").write_text(ctx.pages[0].content())
                            except Exception as capture_error:
                                print(f"Diagnostic capture failed: {capture_error}",flush=True)
                    finally:
                        if ctx: ctx.close()
                        (ARTIFACTS/"report.json").write_text(json.dumps(results,ensure_ascii=False,indent=2))
        finally:
            browser.close()
    failed=sum(r["status"]=="failed" for r in results)
    print(f"Responsive checks: {len(results)-failed}/{len(results)} passed",flush=True)
    return 1 if failed or not results else 0

if __name__=="__main__":
    raise SystemExit(main())
