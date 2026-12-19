import {security} from './security.ts'
import {readFileSync,writeFileSync} from 'node:fs'
import {z} from 'zod'
const source=readFileSync('server.ts','utf8')
const schema=source.slice(source.indexOf('const field'),source.indexOf('type Input')).replace('max: number','max')
const request=Function('z',schema+';return request')(z)
const body=z.toJSONSchema(z.union([request,security]),{io:"input"})
const json=schema=>({'application/json':{schema}})
const str={type:'string'},num={type:'number'}
const object=properties=>({type:'object',properties,required:Object.keys(properties)})
const array=items=>({type:'array',items})
const text={'text/plain':{schema:str},'text/html':{schema:str}}
const ok=content=>({description:'Success',content})
const error=description=>({description,content:json(object({error:str}))})
const paths={}
for(const [path,mime] of [['/library-tools.js','text/javascript'],['/planner.js','text/javascript'],['/planner.css','text/css'],['/work.js','text/javascript'],['/boot.js','text/javascript'],['/sw.js','text/javascript'],['/manifest.json','application/manifest+json'],['/icon.png','image/png'],['/cover.png','image/png'],['/','text/html'],['/app.js','text/javascript'],['/scene.js','text/javascript'],['/studio.js','text/javascript'],['/studio.css','text/css'],['/import.js','text/javascript'],['/mark.svg','image/svg+xml'],['/space-grotesk.woff2','font/woff2'],['/dm-sans.woff2','font/woff2'],['/style.css','text/css']])paths[path]={get:{responses:{200:ok({[mime]:{schema:str}})}}}
paths['/share/{token}']={get:{parameters:[{in:'path',name:'token',required:true,schema:{type:'string',pattern:'^[a-f0-9]{64}$'}}],responses:{200:ok(text),404:error('Invalid, expired or revoked')}}}
const state=object({email:str,workspace:str,spaceId:str,google:array(str),items:array(object({id:str,kind:str,title:str,status:str,body:{},created:str,shared:{type:'boolean'}}))})
const answerBase=object({text:str,hits:array(object({id:str,title:str,text:str,page:num,score:num,lexicalRank:num,vectorRank:num})),preferences:array(str)})
const answer={...answerBase,properties:{...answerBase.properties,kind:{enum:['overview','comparison']},source:str,compare:str}}
paths['/api']={post:{description:'Cookie required except signup, login, logged-out state, forgot, confirmEmail, redeemKey and reset. Exact origin required.',security:[{}, {session:[]}],requestBody:{required:true,content:json(body)},responses:{200:ok(json({anyOf:[state,answer,object({revision:str}),object({ok:{type:'boolean'}}),object({verified:{type:'boolean'},enabled:{type:'boolean'}}),object({secret:str}),object({ticket:str,ticketExpiry:str}),object({path:str}),object({email:{const:''},removedSpaces:array(str)}),object({email:{const:''}})]})),400:error('Invalid input or duplicate'),401:error('Authentication required'),403:error('Origin, host or type'),404:error('Unknown item'),409:error('Workspace changed'),413:error('Body limit'),429:error('Rate limit'),500:error('Internal error'),503:error('Provider unavailable')}}}
writeFileSync('docs/openapi.yaml',JSON.stringify({openapi:'3.1.0',info:{title:'RecallOS',version:'1.0.0'},components:{securitySchemes:{session:{type:'apiKey',in:'cookie',name:'recall'}}},paths},null,2))
const sql=readFileSync('schema.sql','utf8')
const links=[]
for(const [,table,fields] of sql.matchAll(/create table if not exists (\w+)\((.*)\);/g)){
 for(const [,field,owner] of fields.matchAll(/(\w+) uuid references (\w+)/g))links.push(owner+' ||--o{ '+table+' : '+field)
}
writeFileSync('docs/ER.md','# Local foreign keys\n\n```mermaid\nerDiagram\n  '+links.join('\n  ')+'\n```\n\nGenerated from schema.sql with node generate.mjs. Documents, messages, preferences, edges, collections, cards and tasks share the items table. JSON links are checked by application code.\n')
