import 'dotenv/config'
import pg from 'pg'
import {readFileSync} from 'node:fs'
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL})
try { await pool.query(readFileSync('schema.sql','utf8').replace(/^\uFEFF/,'')); await pool.query('grant archive_client to current_user'); await pool.query('create table if not exists rate_limits (key text not null, bucket timestamptz not null, n integer not null, primary key(key,bucket))'); console.log('Schema ready') } finally { await pool.end() }



// Neon requires explicit role membership for SET LOCAL ROLE.

