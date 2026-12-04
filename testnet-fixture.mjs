// Test-only preload. Public services are intercepted; only this app's loopback URL passes through.
import {PrivateKey,Transaction} from '@hiero-ledger/sdk';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'splitspend-fixture-'));
const file=join(dir,'throwaway.key');
writeFileSync(file,PrivateKey.generateED25519().toStringDer(),{mode:0o600});
Object.assign(process.env,{SPLIT_MODE:'testnet',SPLIT_TREASURY:'0.0.1001',SPLIT_RECIPIENT:'0.0.1002',SPLIT_TOKEN:'0.0.1003',SPLIT_FEE_PAYER:'0.0.1004',SPLIT_FACILITATOR:'https://fixture.invalid',SPLIT_TESTNET_KEY_FILE:file});
process.once('exit',()=>{unlinkSync(file);rmdirSync(dir);});
const localFetch=globalThis.fetch;
let record;
globalThis.fetch=async(url,opts)=>{
 if(String(url).startsWith('http://127.0.0.1:'+process.env.PORT+'/')) return localFetch(url,opts);
 if(url==='https://fixture.invalid/supported') return Response.json({kinds:[{x402Version:2,network:'hedera:testnet',scheme:'exact',extra:{feePayer:'0.0.1004'}}]});
 if(url==='https://testnet.mirrornode.hedera.com/api/v1/tokens/0.0.1003') return Response.json({token_id:'0.0.1003',decimals:6,type:'FUNGIBLE_COMMON',custom_fees:{}});
 if(url==='https://fixture.invalid/verify') return Response.json({isValid:true});
 if(url==='https://fixture.invalid/settle'){
   if(record) throw Error('Unexpected second settlement');
   const body=JSON.parse(opts.body);
   const tx=Transaction.fromBytes(Buffer.from(body.paymentPayload.payload.transaction,'base64'));
   const id=tx.transactionId.toString().replace('@','-').replace(/\.(\d+)$/,'-$1');
   const transfers=tx.tokenTransfers.get('0.0.1003');
   record={transaction_id:id,name:'CRYPTOTRANSFER',result:'SUCCESS',nonce:0,token_transfers:['0.0.1001','0.0.1002'].map(account=>({account,token_id:'0.0.1003',amount:transfers.get(account).toNumber()}))};
   return Response.json({success:true,transaction:tx.transactionId.toString(),network:'hedera:testnet'});
 }
 if(record&&url==='https://testnet.mirrornode.hedera.com/api/v1/transactions/'+record.transaction_id) return Response.json({transactions:[record]});
 throw Error('Unrecognized fixture URL');
};
