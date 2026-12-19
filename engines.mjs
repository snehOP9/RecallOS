import {chromium,firefox,webkit} from "playwright";
import {serve} from "./server.ts"
import {randomUUID} from "node:crypto"
import assert from "node:assert/strict"
const app=await serve(0,"memory://")
for(const engine of [chromium,firefox,webkit]){
 let b,stage="launch"
 try{
 b=await engine.launch(engine===chromium?{channel:"chrome"}:{})
 const p=await b.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"})
 p.setDefaultTimeout(10000)
 const errors=[];p.on("pageerror",e=>errors.push(e.message))
 stage="entry"
 await p.goto(app.url)
 await p.fill("[name=email]",randomUUID()+"@example.org")
 await p.fill("[name=password]",randomUUID())
 stage="signup";await p.click(".auth .primary");await p.waitForSelector(".banner")
 stage="sample";await p.click("[data-do=sample]");await p.waitForSelector(".doc")
 stage="ask";await p.click("[data-do=quickAsk]");await p.click("[data-action=ask] .primary");await p.click("[data-do=hit]")
 assert.match(await p.innerText("dialog"),/Alpine|northern|expedition/i)
 await p.keyboard.press("Escape");await p.waitForSelector("dialog",{state:"hidden"})
 stage="planner";await p.click(".mobile [data-go=More]");await p.click("dialog [data-go=Planner]");await p.waitForSelector(".weekDays");stage="more";await p.click(".mobile [data-go=More]");await p.click("dialog [data-go=Settings]")
 await p.waitForSelector(".settings");assert.equal(await p.locator(".mobile [data-go=More]").getAttribute("aria-current"),"page")
 stage="logout";await p.click("[data-do=logout]");await p.waitForSelector("[name=email]");assert.deepEqual(errors,[])
 console.log("PASS",engine.name(),b.version(),"mobile signup, sample, ask, citation, planner, more, settings, logout")
 }catch(e){console.log("FAIL",engine.name(),stage,e.message.slice(0,280));process.exitCode=1}
 finally{await b?.close()}
}
await app.close()
