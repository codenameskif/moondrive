#!/usr/bin/env python3
"""Automotive Core browser contract smoke test. Simulates native events, not physical ACC/CAN."""
import importlib.util
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

spec = importlib.util.spec_from_file_location("responsive_harness", Path(__file__).with_name("check-responsive.py"))
harness = importlib.util.module_from_spec(spec)
spec.loader.exec_module(harness)

PROFILE = "moondrive_launcher_profile_v1"
JOURNAL = "moondrive_launcher_profile_recovery_v1"
CHECKPOINT = "moondrive_automotive_session_v1"


def main():
    with harness.serve_bundle() as base, sync_playwright() as pw:
        options = {"headless": True, "args": ["--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}
        if os.environ.get("MOONDRIVE_CHROMIUM"):
            options["executable_path"] = os.environ["MOONDRIVE_CHROMIUM"]
        browser = pw.chromium.launch(**options)
        ctx = browser.new_context(viewport={"width": 800, "height": 480}, locale="ru-RU", service_workers="block")
        try:
            ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
            fixture = {"vehicleName": "Automotive regression", "themeSettings":{"backgroundStyle":"kitsune"},
                       "systemSettings":{"language":"ru","autoBackup":False,"autoCheckUpdates":False},
                       "safetySettings":{"autoDrivingMode":False}}
            ctx.add_init_script("""
              window.__pulseCount=0; window.__gpsWatchCount=0;
              window.MoonDriveBridge={
                getAutomotiveCore:()=>JSON.stringify({schemaVersion:1,active:true,rawCanAvailable:false}),
                notifyUiHeartbeat:()=>{window.__pulseCount++;return true;},
                notifyUiReady:()=>true
              };
              window.__roadReadyOnline=false;
              Object.defineProperty(navigator,'onLine',{get:()=>window.__roadReadyOnline,configurable:true});
              Object.defineProperty(navigator,'geolocation',{value:{
                watchPosition(ok,err){window.__gpsWatchCount++;setTimeout(()=>err?.({code:1,message:'denied'}),30);return window.__gpsWatchCount;},
                clearWatch(){},getCurrentPosition(ok,err){err?.({code:1,message:'denied'});}
              },configurable:true});
              localStorage.setItem('moondrive_first_run_setup_done_v1','1');
              if (!sessionStorage.getItem('automotive-fixture')) {
                localStorage.setItem(%s,'{corrupted');
                localStorage.setItem(%s,JSON.stringify(%s));
                sessionStorage.setItem('automotive-fixture','1');
              }
              if(sessionStorage.getItem('roadready-corrupt-checkpoint')==='1'){
                localStorage.setItem('moondrive_automotive_session_v1','{broken');
                sessionStorage.removeItem('roadready-corrupt-checkpoint');
              }
            """ % (json.dumps(PROFILE),json.dumps(JOURNAL),json.dumps(fixture,ensure_ascii=False)))
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(base, wait_until="networkidle")
            expect(page.locator(".vision-hero, [data-workspace]")).to_be_visible(timeout=20000)
            page.wait_for_function("window.__gpsWatchCount > 0 && window.__pulseCount > 0")
            saved = page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",PROFILE)
            assert saved["vehicleName"] == fixture["vehicleName"]
            assert saved["themeSettings"]["backgroundStyle"] == "kitsune"
            print("PASS offline launch + denied permission + corrupted profile recovery",flush=True)
            harness.dock(page,"Приложения")
            harness.screen(page,"apps")
            shell = page.locator("[data-foreground][data-adaptive]")
            for _ in range(10):
                page.evaluate("window.dispatchEvent(new CustomEvent('moondrive:lifecycle',{detail:{foreground:false}}))")
                expect(shell).to_have_attribute("data-foreground","false")
                checkpoint = page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",CHECKPOINT)
                assert checkpoint["screen"] == "apps"
                before = page.evaluate("window.__pulseCount")
                page.evaluate("window.dispatchEvent(new Event('moondrive:heartbeat-probe'))")
                assert page.evaluate("window.__pulseCount")==before
                page.evaluate("window.dispatchEvent(new CustomEvent('moondrive:lifecycle',{detail:{foreground:true}}))")
                expect(shell).to_have_attribute("data-foreground","true")
                assert page.evaluate("window.__pulseCount") == before+1
                awake_checkpoint = page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",CHECKPOINT)
                assert awake_checkpoint["schema"] == 1 and awake_checkpoint["screen"] == "apps" and awake_checkpoint["at"] >= checkpoint["at"]
                page.evaluate("window.dispatchEvent(new Event('moondrive:heartbeat-probe'))")
                assert page.evaluate("window.__pulseCount")==before+2
            print("PASS repeated background/wake transitions + checkpoint",flush=True)
            page.evaluate("window.dispatchEvent(new CustomEvent('moondrive:memory-pressure',{detail:{level:100}}))")
            expect(shell).to_have_attribute("data-adaptive","lite")
            print("PASS memory pressure degrades governor",flush=True)
            page.evaluate("window.dispatchEvent(new CustomEvent('moondrive:lifecycle',{detail:{foreground:false}}))")
            expect(shell).to_have_attribute("data-foreground","false")
            page.reload(wait_until="networkidle")
            harness.screen(page,"apps")
            assert page.evaluate("(key)=>JSON.parse(localStorage.getItem(key)).vehicleName",PROFILE) == fixture["vehicleName"]
            assert not errors, f"Unhandled JS errors: {errors}"
            print("PASS session restores selected screen after reload; user profile intact",flush=True)
            page.evaluate("sessionStorage.setItem('roadready-corrupt-checkpoint','1')")
            page.reload(wait_until="networkidle")
            expect(page.locator(".vision-hero, [data-workspace]")).to_be_visible(timeout=20000)
            page.wait_for_function("(key)=>{try{return JSON.parse(localStorage.getItem(key)).screen==='home'}catch{return false}}",arg=CHECKPOINT)
            assert page.evaluate("(key)=>JSON.parse(localStorage.getItem(key)).vehicleName",PROFILE) == fixture["vehicleName"]
            print("PASS corrupted session checkpoint safely starts at home",flush=True)
            assert not errors, f"Unhandled JS errors: {errors}"
            print("Automotive smoke: OK (simulated browser/native contract)",flush=True)
        finally:
            ctx.close()
            browser.close()

if __name__ == "__main__":
    main()
