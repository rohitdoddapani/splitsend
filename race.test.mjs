import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
test('concurrent final approvals reserve one budget and one payment',{timeout:15000},async()=>{
 const base='http://127.0.0.1:4175';
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'4175',SPLITSPEND_DB:':memory:'}});
 try{
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Test server failed to start');})]);
  const state=()=>fetch(base+'/api/state').then(r=>r.json());const {session,tokens}=await state();
  async function post(path,body){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'x-demo-session':session},body:JSON.stringify(body)});assert.ok(r.ok);return r.json();}
  const quotes=await Promise.all([post('quotes',{kind:'first'}),post('quotes',{kind:'first'})]);
  const approve=(q,p)=>post('approve',{id:q.id,digest:q.digest,token:tokens[p]});
  await Promise.all(quotes.map(q=>approve(q,'A')));
  await Promise.all(quotes.flatMap(q=>[approve(q,'B'),approve(q,'B')]));
  const s=await state();assert.deepEqual(s.quotes.map(q=>q.status).sort(),['blocked','settled']);assert.deepEqual(s.balances,{A:4,B:6});assert.equal(s.quotes.reduce((n,q)=>n+q.signerCalls,0),1);
 }finally{child.kill();}
});
