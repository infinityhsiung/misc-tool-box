const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.BODY_METRICS_URL||'http://127.0.0.1:8765';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/body_metrics_logger.html');
  await page.evaluate(()=>localStorage.setItem('everyday_toolkit_body_metrics_v1',JSON.stringify({version:1,custom:[],records:Array.from({length:24},(_,i)=>({id:'r'+i,timestamp:new Date(Date.UTC(2026,8,18,0,i)).toISOString(),metric:'chest_circumference',value:94+i/10,unit:'cm',side:'',condition:'relaxed',device:'',note:''}))})));
  await page.reload();
  const first=page.locator('.record').first(),second=page.locator('.record').nth(1);
  const surface=row=>row.locator('.record-surface');
  const expanded=row=>surface(row).getAttribute('aria-expanded');
  assert.equal(await expanded(first),'false');
  assert.equal(await first.getByRole('button',{name:'删除'}).count(),0);
  assert((await first.boundingBox()).height<105,'Rows should have no separate action line');
  const cdp=await context.newCDPSession(page);
  async function drag(row,dx,dy=0,cancel=false){
   await row.scrollIntoViewIfNeeded();const box=await row.boundingBox();
   const x=dx<0?box.x+box.width-30:box.x+50,y=box.y+box.height/2;
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   for(let i=1;i<=6;i++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/6,y:y+dy*i/6}]});
    await page.waitForTimeout(20);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
   await page.waitForTimeout(220);
  }
  await drag(first,-22);assert.equal(await expanded(first),'false');
  await drag(first,-120);assert.equal(await expanded(first),'true');
  assert(await first.getByRole('button',{name:'删除'}).isVisible());
  if(process.env.BODY_METRICS_SCREENSHOTS)await page.screenshot({path:process.env.BODY_METRICS_SCREENSHOTS+'/body-swipe.png'});
  await drag(second,-115);assert.equal(await expanded(second),'true');assert.equal(await expanded(first),'false');
  await drag(second,125);assert.equal(await expanded(second),'false');
  await drag(first,-110,0,true);assert.equal(await expanded(first),'false');
  await first.scrollIntoViewIfNeeded();const before=await page.evaluate(()=>scrollY);
  await drag(first,0,-100);assert.equal(await expanded(first),'false');
  const after=await page.evaluate(()=>scrollY);assert(after>before,'Vertical touch should scroll');
  await drag(first,-120);await first.getByRole('button',{name:'修改'}).click();
  assert(await page.locator('#entry-dialog').isVisible());await page.locator('#close-entry').click();
  await surface(first).click();page.once('dialog',dialog=>dialog.accept());await first.getByRole('button',{name:'删除'}).click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('everyday_toolkit_body_metrics_v1')).records.length),23);
  await page.locator('#undo-save').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('everyday_toolkit_body_metrics_v1')).records.length),24);
  // Pointer and keyboard alternatives use the same compact surface.
  await surface(first).click();assert.equal(await expanded(first),'true');
  await page.locator('#recent-title').click();assert.equal(await expanded(first),'false');
  await surface(first).focus();await page.keyboard.press('ArrowLeft');assert.equal(await expanded(first),'true');
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.textContent),'修改');
  await page.keyboard.press('Escape');assert.equal(await expanded(first),'false');
  await page.keyboard.press('Enter');assert.equal(await expanded(first),'true');
  await page.keyboard.press('ArrowRight');assert.equal(await expanded(first),'false');
  await page.setViewportSize({width:320,height:700});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('Real touch swipe, short/cancelled gestures, right-swipe close, single expanded row, vertical scrolling, edit/delete/undo, tap, keyboard and compact layout passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
