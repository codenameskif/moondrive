"""Compare the production bundle with the six approved Vision Workspace PNGs."""
import base64
import json
import os
from pathlib import Path
import runpy
from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parent
checks = runpy.run_path(str(HERE / 'check-responsive.py'))
OUT = checks['ARTIFACTS'] / 'visual'
REF = HERE / 'visual'
# Reference boxes in native pixels, not percentages of the current DOM.
# Only the live map surface is excluded from the raster score. Check its HUD separately.
CASES = [
    ('01-Vision-Original', 'original', 1280, 720, 16, {
        '.ws-player': [100,462,394,240], '.ws-apps':[507,462,349,240], '.ws-metrics':[869,462,393,240]}),
    ('02-Panorama', 'panorama',1280,720,18, {
        '.ws-region':[100,76,790,626], '.ws-player':[904,76,358,275], '.ws-metrics':[904,365,358,337]}),
    ('03-UltraWide','wide',1920,720,16, {
        '.ws-banner':[104,80,494,334], '.ws-region':[614,80,789,619],
        '.ws-car':[1419,80,480,344], '.ws-metrics':[1419,440,480,259]}),
    ('04-Portrait','portrait',720,1280,23, {
        '.ws-region':[20,327,680,516], '.ws-player':[20,858,680,157], '.ws-metrics':[20,1030,680,124],
        '[data-vision-dock]':[20,1172,680,88]}),
    ('05-Cockpit','cockpit',1280,720,18, {
        '.ws-dials':[100,76,1162,415], '.ws-metrics':[100,505,1162,99], '.ws-player':[100,618,1162,84]}),
    ('06-Workspace-Editor','editor',1280,720,17, {
        '.ws-canvas':[22,89,834,476], '.ws-panel':[870,89,388,609], '.ws-tabs':[22,579,834,119]}),
]

def data(png):
    return 'data:image/png;base64,' + base64.b64encode(png).decode()

def capture(browser, base, case, comparator):
    name, preset, w, h, limit, anchors = case
    route = json.loads(json.dumps(checks['ROUTE']))
    route['route']['steps'][1]['streetName'] = 'улица Академика Сатпаева'
    ctx = browser.new_context(viewport={'width':w, 'height':h}, locale='ru-RU',
                              timezone_id='Asia/Almaty', device_scale_factor=1, reduced_motion='reduce',
                              has_touch=True, service_workers='block')
    try:
        ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
        ctx.add_init_script("""localStorage.setItem('moondrive_first_run_setup_done_v1','1');
          window.MoonDriveBridge={getInstalledApps:()=>'[]'};
          const route=""" + json.dumps(route,ensure_ascii=False) + """;
          route.savedAt=Date.now();
          localStorage.setItem('moondrive:active-route:v1',JSON.stringify(route));
          Object.defineProperty(navigator,'geolocation',{value:{
            watchPosition(cb){const sample=()=>cb({coords:{latitude:55.75,longitude:37.620,heading:90,speed:0,accuracy:4},timestamp:Date.now()});
              setTimeout(sample,100);return setInterval(sample,3000)},
            clearWatch(id){clearInterval(id)},getCurrentPosition(cb){cb({coords:{latitude:55.75,longitude:37.620,accuracy:4},timestamp:Date.now()})}
          }, configurable:true});""")
        p=ctx.new_page()
        p.set_default_timeout(20000)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base,wait_until='domcontentloaded')
        root=p.locator('[data-workspace]')
        expect(root.locator('.ws-pages')).to_be_visible(timeout=20000)
        day = preset=='portrait'
        if day != ('ws-day' in root.get_attribute('class').split()):
            root.locator('.ws-status button[aria-label]').first.click()
            p.wait_for_function("day=>document.querySelector('.ws').classList.contains('ws-day')===day",arg=day)
        if preset=='editor':
            root.locator('.ws-pages').click()
            root.locator('.ws-edit').click()
            expect(root.locator('.ws-panel')).to_be_visible()
        elif root.get_attribute('data-workspace')!=preset:
            root.locator('.ws-pages').click()
            root.locator('[data-page="'+preset+'"]').click()
            expect(root).to_have_attribute('data-workspace',preset)
        if '.ws-region' in anchors:
            expect(root.locator('.ws-turn')).to_be_visible(timeout=15000)
            expect(root.locator('.ws-lanes')).to_be_visible(timeout=15000)
        p.evaluate("""async()=>{await document.fonts.ready;
          await Promise.all(Array.from(document.querySelectorAll('.ws-paper img'),img=>img.decode()));
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))) }""")
        p.wait_for_timeout(550)
        png=p.screenshot(path=OUT/(name+'.png'),animations='disabled')
        actual = root.evaluate("""(root,keys)=>Object.fromEntries(keys.map(key=>{
          const {x,y,width,height}=root.querySelector(key).getBoundingClientRect();
          return [key,[x,y,width,height].map(Math.round)]
        }))""",list(anchors))
        issues=errors[:]
        for key,box in actual.items():
            if max(abs(a-b) for a,b in zip(box,anchors[key]))>8:
                issues.append(f'{key}: {box} vs {anchors[key]}')
        if '.ws-region' in anchors:
            street=root.locator('.ws-turn small')
            checks['inside'](checks['rect'](street),checks['rect'](root.locator('.ws-turn')),'street')
            lines = street.evaluate("""e=>{
               const range=document.createRange();
               range.selectNodeContents(e);
               const box=e.getBoundingClientRect();
               return Array.from(range.getClientRects(),r=>[r.x-box.x,r.y-box.y,r.right-box.right,r.bottom-box.bottom]);
            }""")
            assert len(lines)==2 and all(x>=-2 and y>=-2 and r<=2 and b<=2 for x,y,r,b in lines), lines
            for key in ['.ws-turn','.ws-eta','.ws-tools','.ws-lanes']:
                checks['inside'](checks['rect'](root.locator(key)),checks['rect'](root.locator('.ws-region')),key)
            for a,b in [('.ws-turn','.ws-lanes'),('.ws-lanes','.ws-tools'),('.ws-tools','.ws-eta')]:
                checks['separate'](checks['rect'](root.locator(a)),checks['rect'](root.locator(b)),a+'/'+b)
        result=comparator.evaluate((HERE/'compare-visual.js').read_text(),
            [data((REF/(name+'.png')).read_bytes()),data(png),w,h,anchors.get('.ws-region')])
        if result['mae']>limit:
            issues.append(f"RGB error {result['mae']} > {limit}")
        return dict(name=name,limit=limit,boxes=actual,issues=issues,**result)
    finally:
        ctx.close()

def main():
    OUT.mkdir(exist_ok=True,parents=True)
    results=[]
    with checks['serve_bundle']() as base, sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('MOONDRIVE_CHROMIUM'),args=['--disable-dev-shm-usage',
            '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        comparator=browser.new_page()
        for case in CASES:
            try:
                entry=capture(browser,base,case,comparator)
            except Exception as exc:
                entry=dict(name=case[0],issues=[str(exc)])
            results.append(entry)
            (OUT/'report.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
            print('FAIL' if entry['issues'] else 'PASS',entry,flush=True)
        browser.close()
    return int(any(r['issues'] for r in results))

if __name__=='__main__':
    raise SystemExit(main())
