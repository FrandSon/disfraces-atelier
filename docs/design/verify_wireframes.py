"""Local design-only tests; not WCAG conformance nor production UI tests."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, sys

design=Path(__file__).resolve().parent
def lum(h):
    vals=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    srgb=[v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4 for v in vals]
    return sum(x*y for x,y in zip(srgb,(0.2126,0.7152,0.0722)))
def contrast(fg,bg):
    a,b=sorted((lum(fg),lum(bg)),reverse=True)
    return (a+.05)/(b+.05)
for fg,bg,minimum in [("#241B20","#FFF8EF",4.5),("#702040","#FFFFFF",4.5),("#702040","#FFF8EF",4.5),("#77616B","#FFF8EF",3),("#77616B","#FFFFFF",3),("#604A55","#FFFFFF",4.5),("#604A55","#F2E5CD",4.5),("#205A40","#FFF8EF",4.5),("#713D0D","#FFF8EF",4.5),("#9B1741","#FFF8EF",4.5),("#17492F","#E9F5EC",4.5),("#4A2B08","#FFF4E0",4.5),("#4B3D43","#E5DAD3",4.5)]:
    c=contrast(fg,bg); print(f"{'PASS' if c>=minimum else 'FAIL'} {fg}/{bg}: {c:.2f}:1 (>= {minimum})"); assert c>=minimum
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('ATELIER_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    for w in (320,1280):
        page=browser.new_page(viewport={"width":w,"height":900},device_scale_factor=1,locale="es-EC")
        page.goto((design/'wireframes.html').as_uri())
        assert page.locator('h1').count()==1
        assert page.locator('main').count()==1
        assert page.locator('section.screen').count()==8
        overflow=page.evaluate("document.documentElement.scrollWidth > innerWidth")
        print(f"{'PASS' if not overflow else 'FAIL'} width {w}px: no page horizontal overflow")
        assert not overflow
        missing=page.locator('input,select,textarea').evaluate_all("els=>els.filter(x=>!x.labels.length).map(x=>x.id)")
        print(f"PASS width {w}px: every form control has label")
        assert not missing, missing
        small=page.locator('button,.button,nav a,input,select,textarea').evaluate_all("els=>els.filter(e=>{let r=e.getBoundingClientRect();return r.width<43.9||r.height<43.9}).map(e=>[e.textContent,e.id,e.getBoundingClientRect().width,e.getBoundingClientRect().height])")
        print(f"{'PASS' if not small else 'FAIL'} width {w}px: intended controls >=44×44")
        assert not small,small
        page.keyboard.press('Tab')
        assert page.evaluate("document.activeElement.classList.contains('skip')")
        page.keyboard.press('Tab')
        assert page.evaluate("document.activeElement.matches('nav a')")
        print(f"PASS width {w}px: skip and nav focusable via keyboard")
        screens=design/'screens'; screens.mkdir(exist_ok=True)
        for ident in ('login','dashboard','inventory','ticket','return','admin','audit','states'):
            page.locator('#'+ident).screenshot(path=str(screens/f'{ident}-{w}.png'))
        page.close()
    browser.close()
print("LIMIT: static design checks only; no backend, real dialogs/forms, TalkBack/Orca/NVDA, zoom/text-spacing, full manual WCAG or user testing.")
