import test from 'node:test';
import assert from 'node:assert/strict';
import {PrivateKey,Transaction} from '@hiero-ledger/sdk';
import {adapter,configuration,encode,decode} from './testnet.mjs';
import {openLedger} from './ledger.mjs';

const c=configuration({SPLIT_FACILITATOR:'https://facilitator.invalid',SPLIT_TREASURY:'0.0.1001',SPLIT_RECIPIENT:'0.0.1002',SPLIT_TOKEN:'0.0.1003',SPLIT_FEE_PAYER:'0.0.1004',SPLIT_TESTNET_KEY_FILE:'UNUSED'});
const resource='http://127.0.0.1:4173/tools/action-items';
function fixture(){
 let keyCalls=0;
 const key=PrivateKey.generateED25519();
 const f={network:'hedera:testnet',records:[],calls:[],valid:true};
 const transport=async(url,opts)=>{
   f.calls.push({url,body:opts.body&&JSON.parse(opts.body)});
   let data;
   if(url.endsWith('/supported')) data={kinds:[{x402Version:2,network:f.network,scheme:'exact',extra:{feePayer:c.feePayer}}]};
   else if(url.includes('/tokens/')) data={token_id:c.asset,decimals:'6',type:'FUNGIBLE_COMMON',custom_fees:{}};
   else if(url.endsWith('/verify')) data={isValid:f.valid};
   else if(url.endsWith('/settle')) data={success:true};
   else if(url.includes('/transactions/')) data={transactions:f.records};
   else throw Error('Unexpected boundary');
   return Response.json(data);
 };
 return Object.assign(f,{rail:adapter(c,transport,()=>{keyCalls++;return key;}),keyCalls:()=>keyCalls});
}
test('SDK transfer is partially signed only after both holds; verifies and settles once',async()=>{
 const f=fixture(),l=openLedger(':memory:');
 const q=l.create('first',await f.rail.terms(20,resource));assert.equal(q.terms.required.amount,'200000');
 l.approve(q.id,q.digest,'A');assert.equal(f.keyCalls(),0);
 const held=l.approve(q.id,q.digest,'B').q;
 const p=await f.rail.sign(held,id=>l.recordTx(held,id));assert.deepEqual(decode(encode(p)),p);
 const tx=Transaction.fromBytes(Buffer.from(p.payload.transaction,'base64'));
 assert.equal(tx.transactionId.accountId.toString(),c.feePayer);
 const transfers=tx.tokenTransfers.get(c.asset);assert.equal(transfers.get(c.treasury).toString(),'-200000');assert.equal(transfers.get(c.payTo).toString(),'200000');
 assert.equal(f.keyCalls(),1);
 await f.rail.settle(q.terms.required,p);assert.deepEqual(f.calls.slice(-2).map(r=>r.url.split('/').pop()),['verify','settle']);
 const pending=l.all()[0];assert.equal(await f.rail.receipt(pending),undefined);
 const record={transaction_id:pending.txId.replace('@','-').replace(/\.(\d+)$/,'-$1'),name:'CRYPTOTRANSFER',result:'SUCCESS',nonce:0,token_transfers:[{account:c.treasury,token_id:c.asset,amount:-200000},{account:c.payTo,token_id:c.asset,amount:199999}]};
 f.records=[record];assert.equal(await f.rail.receipt(pending),undefined);record.token_transfers[1].amount=200000;
 l.finish(pending,await f.rail.receipt(pending));assert.match(l.all()[0].receipt.explorer,/hashscan.io\/testnet/);
 const n=l.create('followup',await f.rail.terms(10,resource));l.approve(n.id,n.digest,'B');const blocked=l.approve(n.id,n.digest,'A');
 assert.equal(blocked.claimed,undefined);assert.equal(blocked.q.status,'blocked');assert.equal(f.keyCalls(),1);assert.equal(f.calls.filter(r=>r.url.endsWith('/settle')).length,1);l.close();
});
test('changed network and declined verification fail closed',async()=>{
 const f=fixture(),l=openLedger(':memory:');const q=l.create('first',await f.rail.terms(20,resource));l.approve(q.id,q.digest,'A');const held=l.approve(q.id,q.digest,'B').q;
 f.network='hedera:mainnet';await assert.rejects(f.rail.sign(held,id=>l.recordTx(held,id)));assert.equal(f.keyCalls(),0);
 f.valid=false;await assert.rejects(f.rail.settle(q.terms.required,{}));assert.equal(f.calls.some(r=>r.url.endsWith('/settle')),false);
 l.abortUnsigned(held);assert.deepEqual(l.balances(),{A:18,B:12});l.close();
});
