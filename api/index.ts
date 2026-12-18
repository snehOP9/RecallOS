import {open} from '../db.ts'
import {handlerFor} from '../server.ts'
export const config={api:{bodyParser:false}}
const db = await open('neon')
export default await handlerFor(db,0,true)
