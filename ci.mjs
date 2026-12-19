import {spawnSync} from 'node:child_process'
import {writeFileSync,appendFileSync} from 'node:fs'
const report='docs/test-reports/audit-ci.txt'
writeFileSync(report,[process.platform,process.version,'Chrome via Playwright','Other outstanding checks are listed in docs/QA_REPORT.md'].join(' ')+'\n')
for(const cmd of ['npm ci','npm audit','npm run check']){
const r=spawnSync(cmd,{shell:true,encoding:'utf8',timeout:360000})
const log=cmd+'\n'+r.stdout+r.stderr+'\nExit '+r.status+'\n'
appendFileSync(report,log)
console.log(log.slice(-700))
if(r.status!==0)process.exit(1)
}