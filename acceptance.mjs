import {chromium} from 'playwright'
import {serve} from './server.ts'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import axe from 'axe-core'
import {mkdir} from 'node:fs/promises'
const app=await serve(0,"memory://")
const b=await chromium.launch({channel:'chrome'})
const c=await b.newContext({viewport:{width:360,height:640},hasTouch:true,reducedMotion:'reduce'})
const p=await c.newPage(), errors=[]
p.setDefaultTimeout(8000)
p.on("pageerror",e=>errors.push(e.message))
p.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text().slice(0,100))})
const act=k=>p.locator('[data-do='+k+']:visible').first(),nav=k=>p.click('.rail [data-go='+k+']')
async function call(action,data={}){
const r=await p.request.post(app.url+'/api',{headers:{origin:app.url},data:{action,...data}})
assert.equal(r.status(),200,action);return r.json()
}
await mkdir("Screenshots/Audit",{recursive:true})
try{
await p.goto(app.url)
await act('passwordEye').tap();assert.equal(await p.getAttribute('[name=password]','type'),'text')
await p.keyboard.press('Enter');assert.equal(await p.getAttribute('[name=password]','type'),'password')
const paths=await p.evaluate(()=>[...document.querySelectorAll('.auth .primary,.auth [data-do=auth]')].map(n=>[n.tabIndex,n.getBoundingClientRect().bottom]))
assert.ok(paths.length===2&&paths.every(([i,h])=>i===0&&h<=640))
console.log("PASS AU04 ON03 touch, keyboard, auth controls",paths)
const credentials={email:randomUUID()+'@example.org',password:randomUUID()}
await call("signup",credentials)
await call('ingest',{title:"Field notes",text:"Send proposal by Friday. The delay was due to weather. TODO: Pick up the folders."})
await call('zone',{zone:'Asia/Kolkata'})
await call('add',{kind:'card',title:'Where?',body:'South'})
await p.goto(app.url+'/#Library');await p.reload();await p.waitForSelector('.doc')
for(const width of [360,390]){
await p.setViewportSize({width,height:844})
for (const sel of ['.doc [data-do=pin]','.doc [data-do=remove]','.doc .link','header .quick','header .avatar']){
const n=p.locator(sel).first();await n.evaluate(n=>n.scrollIntoView({block:'center'}))
assert.ok(await n.evaluate(n=>{const r=n.getBoundingClientRect();return r.width>=44&&r.height>=44&&[[r.left+1,r.y+r.height/2],[r.right-1,r.y+r.height/2],[r.x+r.width/2,r.top+1],[r.x+r.width/2,r.bottom-1]].every(([x,y])=>n.contains(document.elementFromPoint(x,y)))}),sel+" "+width)
}
for(const k of ["Planner","Tasks","Settings","Notebook","Collections","Timeline","Constellation","Flashcards","Memory"]){
await p.tap(".mobile [data-go=More]");await p.tap("dialog [data-go="+k+"]")
assert.equal(await p.getAttribute(".mobile [aria-current]","data-go"),"More")
}
await p.tap(".mobile [data-go=Library]")
}
console.log("PASS RS01 NV03 touch hit testing and nine More routes at 360 and 390")
await p.setViewportSize({width:1440,height:900})
await p.once('dialog',d=>d.dismiss());await act("remove").click();assert.equal((await call("state")).items.filter(x=>x.kind==='doc').length,1)
await nav("Tasks");await p.locator("[name=review]").first().check();await p.locator("[name=review]").last().check()
const tab=await c.newPage();await tab.goto(app.url+'/#Tasks');await tab.waitForSelector('[name=review]')
await p.click("[data-do=bulk][data-id=yes]")
await tab.waitForSelector(".task:has-text('Mark done')")
await tab.close();await nav('Library');p.once('dialog',d=>d.accept());await act("remove").click()
await p.waitForSelector('.notice [data-do=recover]')
assert.equal((await call("state")).items.filter(x=>x.kind==="task").length,2)
await p.click('.notice [data-do=recover]');await p.waitForSelector('.doc')
console.log("PASS AU01 FT04 FT05 cancel, bulk confirmation in another tab, independent tasks, undo")
await nav("Flashcards");await p.click('.deck summary')
const expected=await p.evaluate(()=>window.day(4))
assert.match(await p.innerText('.deck .primary'),new RegExp(expected))
await p.click(".deck .primary");await p.waitForSelector('.card:has-text("Next review '+expected+'")')
assert.equal(await p.locator('[data-do=update]').count(),0)
console.log("PASS FT07 UI02 next review matches four local calendar days",expected)
await nav('Settings');await p.selectOption('#paletteChoice','light')
await p.evaluate(axe.source)
for(const dest of ["Planner","Settings","Today","Library","Ask","Tasks","Studio","Notebook","Collections","Timeline","Constellation","Flashcards","Memory"]){
await nav(dest)
const problems=await p.evaluate(async()=> (await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa']})).violations.map(v=>[v.id,v.nodes[0].target.join(' '),v.nodes[0].failureSummary?.slice(0,160)]))
if(problems.length)errors.push([dest,problems])
if(dest==='Library')await p.screenshot({path:"Screenshots/Audit/Light.png"})
}
await nav("Settings");await p.selectOption("#paletteChoice","system");await p.emulateMedia({colorScheme:'dark'});await p.waitForFunction(()=>!document.documentElement.classList.contains("light"))
await p.emulateMedia({colorScheme:'light'});await p.waitForFunction(()=>document.documentElement.classList.contains("light"))
await nav("Ask");await p.fill("[name=query]","Private question");await p.waitForSelector(".savedState:has-text('protected')")
await call('signup',{email:randomUUID()+'@example.org',password:randomUUID()})
await p.reload();await p.waitForSelector('[name=query]');assert.equal(await p.inputValue('[name=query]'),"")
console.log("PASS FT02 browser account change isolates encrypted draft")
assert.deepEqual(errors,[])
console.log("PASS Light axe 13 routes, system palette change, clean console")
}finally{await b.close();await app.close()}
