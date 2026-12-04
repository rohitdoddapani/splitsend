import test from 'node:test';
import assert from 'node:assert/strict';
import {openLedger} from './ledger.mjs';
function approve(l,q,who){return l.approve(q.id,q.digest,who);}
test('quoted terms, distinct approvals and one mock charge',()=>{
 const l=openLedger(':memory:'); const q=l.create('first');
 assert.throws(()=>l.approve(q.id,'altered','A')); approve(l,q,'A');approve(l,q,'A');
 assert.deepEqual(l.balances(),{A:18,B:12});const {q:held,claimed}=approve(l,q,'B');assert.ok(claimed);
 assert.equal(approve(l,q,'B').claimed,undefined);l.mockPay(q.id,held.attempt);l.reconcile(q.id);l.reconcile(q.id);
 assert.deepEqual(l.balances(),{A:4,B:6});assert.equal(l.all()[0].signerCalls,1);
 const next=l.create('followup');approve(l,next,'B');const blocked=approve(l,next,'A').q;
 assert.deepEqual(blocked.shortfall,{who:'A',available:4,owed:7});assert.equal(blocked.signerCalls,0);assert.equal(blocked.attempt,undefined);assert.equal(blocked.receipt,undefined);assert.deepEqual(l.balances(),{A:4,B:6});l.close();
});
test('outstanding hold blocks a competing quote; uncertain attempt stays reserved',()=>{
 const l=openLedger(':memory:');const a=l.create('first'),b=l.create('first');approve(l,a,'A');approve(l,b,'B');
 const held=approve(l,a,'B').q;assert.equal(approve(l,b,'A').q.status,'blocked');
 assert.equal(l.reconcile(a.id).status,'checking');assert.equal(approve(l,a,'B').claimed,undefined);
 l.mockPay(a.id,held.attempt);assert.throws(()=>l.mockPay(a.id,held.attempt));assert.equal(l.reconcile(a.id).status,'settled');l.close();
});
test('expired approvals cannot reserve',()=>{let t=0;const l=openLedger(':memory:',()=>t);const q=l.create('first');approve(l,q,'A');t=q.terms.expires;assert.equal(approve(l,q,'B').q.status,'expired');assert.deepEqual(l.balances(),{A:18,B:12});l.close();});
