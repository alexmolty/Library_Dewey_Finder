from playwright.sync_api import sync_playwright
import json, os
origin='http://127.0.0.1:8765'
api='https://library-dewey-api.alexmolt.workers.dev/api/locations'
initial=[
 {"id":"fiction","name":"משרד","items":[{"type":"range","from":"ס פאב","to":"ס תיל"}]},
 {"id":"math","name":"Math","items":[{"type":"range","from":"510","to":"519.999"}]},
 {"id":"other","name":"<img src=x onerror=alert(1)>","items":[{"type":"point","value":"004"}]}
]
passcode='synthetic-editor-test-token'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROME_BIN'],args=['--no-sandbox'])
 for width,height in [(1280,830),(390,844),(320,750)]:
  state={'record':initial,'revision':'a'*64,'writes':0,'attempts':0,'conflict':False}
  page=b.new_page(viewport={'width':width,'height':height})
  def route_api(route):
   req=route.request
   hdr={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, PUT, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'}
   if req.method=='OPTIONS': route.fulfill(status=204,headers=hdr); return
   if req.method=='GET': route.fulfill(status=200,headers=hdr,json={'record':state['record'],'revision':state['revision']});return
   state['attempts']+=1
   if req.headers.get('authorization')!='Bearer '+passcode:route.fulfill(status=401,headers=hdr,json={'error':'denied'});return
   payload=req.post_data_json
   if state['conflict'] or payload['revision']!=state['revision']:route.fulfill(status=409,headers=hdr,json={'error':'conflict'});return
   state['record']=payload['record'];state['revision']='b'*64;state['writes']+=1
   route.fulfill(status=200,headers=hdr,json={'revision':state['revision']})
  page.route(api,route_api)
  page.on('dialog',lambda d:d.accept())
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(origin+'/index.html')
  page.wait_for_selector('.room')
  assert page.locator('.room').count()==3
  assert page.locator('#other img').count()==0
  def search(q):
   page.locator('#search').fill(q);page.locator('#btn-search').click()
  search('פאב')
  assert page.locator('.room.main').get_attribute('id')=='fiction'
  search('515.2')
  assert page.locator('.room.main').get_attribute('id')=='math'
  def add(code):
   page.locator('.add-tag-btn').click();page.locator('#inline-add-input').fill(code);page.locator('.confirm-add-btn').click()
  add('515.2')
  page.locator('#edit-auth').wait_for(state='visible')
  page.get_by_role('button',name='Cancel',exact=True).click()
  page.locator('#edit-auth').wait_for(state='hidden')
  page.wait_for_function("() => !document.querySelector('#btn-sync').disabled")
  assert state['attempts']==0 and '515.2' not in page.locator('#details').inner_text()
  add('515.2')
  page.locator('#edit-password').fill('incorrect')
  page.get_by_role('button',name='Unlock & save').click()
  page.wait_for_function("() => !document.querySelector('#btn-sync').disabled")
  assert state['attempts']==1 and state['writes']==0 and '515.2' not in page.locator('#details').inner_text()
  add('515.2')
  page.locator('#edit-password').fill(passcode)
  page.get_by_role('button',name='Unlock & save').click()
  page.wait_for_function("() => !document.querySelector('#btn-sync').disabled")
  assert state['writes']==1 and '515.2' in page.locator('#details').inner_text()
  assert page.locator('#btn-lock').is_visible()
  assert not page.evaluate("() => JSON.stringify(localStorage).includes('synthetic-editor-test-token')")
  add('515.3')
  page.wait_for_function("() => !document.querySelector('#btn-sync').disabled")
  assert state['writes']==2
  state['conflict']=True
  add('515.4')
  page.wait_for_function("() => !document.querySelector('#btn-sync').disabled")
  assert state['writes']==2 and '515.4' not in page.locator('#details').inner_text()
  page.locator('#btn-lock').click()
  assert not page.locator('#btn-lock').is_visible()
  assert page.evaluate('() => document.documentElement.scrollWidth <= innerWidth')
  assert not errors,errors
  print(f'{width}px: public read, author search, cancel, wrong password, successful writes, conflict rollback, lock; mock API only')
  page.close()
 b.close()
