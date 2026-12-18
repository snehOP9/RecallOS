import {spawnSync} from 'node:child_process'
import {writeFileSync,appendFileSync} from 'node:fs'
const report='docs/test-reports/2026-12-18-final.txt'
writeFileSync(report,[process.platform,process.version,'Chrome via Playwright','NOT RUN 5 E2E journeys and 6 additional suite groups per docs/TESTING.md'].join(' ')+'\n')
for(const cmd of ['npm ci','npm audit','npm run check']){
const r=spawnSync(cmd,{shell:true,encoding:'utf8',timeout:220000})
const log=cmd+'\n'+r.stdout+r.stderr+'\nExit '+r.status+'\n'
appendFileSync(report,log)
console.log(log.slice(-700))
if(r.status!==0)process.exit(1)
}
