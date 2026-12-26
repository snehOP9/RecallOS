import pg from "pg"
import {readFileSync} from "node:fs"
const db=new pg.Client({connectionString:process.env.DATABASE_URL_UNPOOLED||process.env.DATABASE_URL})
await db.connect()
try{
await db.query("begin")
await db.query("create schema if not exists recall_audit_preview")
await db.query("set local search_path = recall_audit_preview, pg_catalog")
await db.query("grant usage on schema recall_audit_preview to archive_client")
await db.query(readFileSync("schema.sql","utf8").replace(/create extension if not exists vector;/i,""))
await db.query("create table if not exists rate_limits (key text not null, bucket timestamptz not null, n integer not null, primary key(key,bucket))")
await db.query("commit")
console.log("Preview schema ready")
} catch(err){await db.query("rollback");console.log("Rolled back",err.code);process.exitCode=1}finally{await db.end()}