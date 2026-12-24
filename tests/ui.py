from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN','/usr/bin/google-chrome'),args=['--no-sandbox'])
    for width,height in [(1280,830),(390,844),(320,750)]:
        page=b.new_page(viewport={'width':width,'height':height})
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto('http://127.0.0.1:8765/index.html')
        page.wait_for_selector('.room')
        assert page.locator('.room').count()==6
        assert page.locator('#room-f img').count()==0
        assert '<img src=x onerror=alert(1)>' in page.locator('#room-f').inner_text()
        page.locator('#room-f').click()
        assert page.locator('#details img').count()==0
        page.locator('.edit-name-btn').click()
        assert page.locator('#inline-name-input').input_value()=='<img src=x onerror=alert(1)>'
        page.locator('#search').fill('<img src=x onerror=alert(1)>')
        page.locator('#btn-search').click()
        assert page.locator('#details img').count()==0
        assert '<img src=x onerror=alert(1)>' in page.locator('#details').inner_text()
        page.locator('#btn-reset').click()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('#search').fill('515.2')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').count()==1
        assert page.locator('.room.secondary').count()==1
        assert page.locator('#details').inner_text().find('515.2')>=0
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=f'preview-{width}.png',full_page=True)
        page.locator('.add-tag-btn').click()
        page.locator('#inline-add-input').fill('519.5')
        page.locator('.confirm-add-btn').click()
        assert '519.5' in page.locator('#details').inner_text()
        page.locator('.edit-name-btn').click()
        page.locator('#inline-name-input').fill('Test renamed location')
        page.locator('.confirm-name-btn').click()
        assert 'Test renamed location' in page.locator('#details').inner_text()
        page.locator('#btn-reset').click()
        assert page.locator('.room.main').count()==0
        # Fiction and numeric records use the same UI but separate matching systems.
        page.locator('#search').fill('ס רומ')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').get_attribute('id')=='room-c'
        assert 'ס פאב' in page.locator('#details').inner_text()
        page.locator('#search').fill('פאב')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').get_attribute('id')=='room-c'
        page.locator('#search').fill('רומ')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').get_attribute('id')=='room-c'
        page.locator('#search').fill('ס אבי')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').count()==0
        page.locator('#search').fill('ס')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').get_attribute('id')=='room-c'
        page.locator('.add-tag-btn').click()
        page.locator('#inline-add-input').fill('ס אבי - ס דני')
        page.locator('.confirm-add-btn').click()
        assert 'ס אבי' in page.locator('#details').inner_text()
        page.locator('#search').fill('ס ברא')
        page.locator('#btn-search').click()
        assert page.locator('.room.main').get_attribute('id')=='room-c'
        assert page.evaluate('compareDewey("ס כץ","ס כת") < 0')
        assert page.evaluate('compareDewey("515.2","ס פאב") < 0')
        assert page.evaluate('parseInput("ס פאב - תיל")[0].to === "ס תיל"')
        assert page.evaluate('(()=>{try{parseInput("ס פאב - 600"); return false;}catch{return true;}})()')
        assert page.evaluate('(()=>{try{parseInput("ס תיל - ס פאב"); return false;}catch{return true;}})()')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        print(f'{width}px: search, editing, reset, no horizontal overflow, no JS errors')
        page.close()
    b.close()
