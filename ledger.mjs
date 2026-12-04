import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';

export const transcript = 'Mira: I will draft the launch checklist by Friday. Theo: I will review it on Monday.';
export const items = ['Mira — Draft the launch checklist by Friday.', 'Theo — Review the checklist on Monday.'];
const hash = text => createHash('sha256').update(text).digest('hex');
export function openLedger(path, now = Date.now) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS provider(attempt TEXT PRIMARY KEY, receipt TEXT NOT NULL);`);
  const all = () => db.prepare('SELECT data FROM quotes ORDER BY rowid').all().map(r => JSON.parse(r.data));
  const save = q => db.prepare('INSERT INTO quotes VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(q.id,JSON.stringify(q));
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch(e) { db.exec('ROLLBACK'); throw e; }
  }
  function balances() {
    const available = {A:18,B:12};
    for (const q of all().filter(q=>['checking','settled'].includes(q.status))) {
      for (const who of ['A','B']) available[who] -= q.terms.shares[who];
    }
    return available;
  }
  function create(kind, binding={}) {
    if (!['first','followup'].includes(kind)) throw Error('Unknown tool request');
    const price = kind === 'first' ? 20 : 10;
    const id = randomUUID();
    const terms = {id,tool:'POST /tools/action-items',input:hash(transcript),network:'simulated Hedera testnet',asset:'DEMO',unitDecimals:2,treasury:'mock-treasury',payTo:'mock-tool',feePayer:'mock-facilitator',price,shares:{A:price*7/10,B:price*3/10},...binding,expires:now()+(binding.required?.maxTimeoutSeconds??900)*1000};
    const q = {id,terms,digest:hash(JSON.stringify(terms)),approved:[],status:'awaiting',signerCalls:0};
    save(q); return q;
  }
  function approve(id, digest, who) {
    return atomic(()=>{
      const q = all().find(r=>r.id===id);
      if (!q || digest!==q.digest || !['A','B'].includes(who)) throw Error('Invalid approval');
      if(q.status!=='awaiting') return {q};
      if(now()>=q.terms.expires) { q.status='expired'; save(q); return {q}; }
      if(!q.approved.includes(who)) q.approved.push(who);
      if(q.approved.length<2) { save(q); return {q}; }
      const available = balances();
      const short = ['A','B'].find(p=>available[p]<q.terms.shares[p]);
      if(short) {
        q.status='blocked';
        q.shortfall={who:short,available:available[short],owed:q.terms.shares[short]};
        save(q); return {q};
      }
      q.attempt=randomUUID(); q.status='checking'; save(q);
      return {q,claimed:true};
    });
  }
  // The provider's durable journal models an external settlement record.
  function mockPay(id, attempt) {
    return atomic(()=>{
      const q=all().find(r=>r.id===id);
      if(q?.status!=='checking'||q.attempt!==attempt||q.signerCalls) throw Error('Inactive attempt');
      q.signerCalls++; save(q);
      const receipt={id:'mock-'+attempt,asset:q.terms.asset,amount:q.terms.price,from:q.terms.treasury,to:q.terms.payTo,quote:id,items};
      db.prepare('INSERT INTO provider VALUES(?,?)').run(attempt,JSON.stringify(receipt));
      return receipt;
    });
  }
  function reconcile(id) {
    return atomic(()=>{
      const q=all().find(r=>r.id===id);
      if(q?.status!=='checking') return q;
      const result=db.prepare('SELECT receipt FROM provider WHERE attempt=?').get(q.attempt);
      if(result) { q.receipt=JSON.parse(result.receipt); q.status='settled'; save(q); }
      return q;
    });
  }
  function updateAttempt(q,change) {
    return atomic(()=>{
      const current=all().find(row=>row.id===q.id);
      if(current?.status!=='checking'||current.attempt!==q.attempt) return;
      change(current);save(current);return current;
    });
  }
  function recordTx(q,txId) {
    const updated=updateAttempt(q,current=>{
      if(current.txId) throw Error('Attempt already signed');
      current.txId=txId;current.signerCalls++;
    });
    if(!updated) throw Error('No active reservation');
  }
  function finish(q,receipt) {
    return updateAttempt(q,current=>{
      if(!current.txId||current.txId!==receipt.id) throw Error('Transaction mismatch');
      current.receipt={...receipt,items};current.status='settled';
    });
  }
  function abortUnsigned(q) {
    return updateAttempt(q,current=>{if(!current.txId) current.status='failed';});
  }
  return {create,approve,mockPay,reconcile,all,balances,recordTx,finish,abortUnsigned,close:()=>db.close()};
}
