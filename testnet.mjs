import {readFileSync} from 'node:fs';
import {AccountId,PrivateKey,TransactionId,TransferTransaction} from '@hiero-ledger/sdk';

const network='hedera:testnet';
const mirror='https://testnet.mirrornode.hedera.com/api/v1';
const entity=id=>/^0\.0\.[1-9]\d*$/.test(id);
export const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64');
export const decode=value=>JSON.parse(Buffer.from(value,'base64').toString('utf8'));

export function configuration(env) {
  const facilitator=new URL(env.SPLIT_FACILITATOR);
  if(facilitator.protocol!=='https:'||facilitator.username||facilitator.password||facilitator.search||facilitator.hash) throw Error('Expected a facilitator HTTPS base URL');
  const c={facilitator:facilitator.href.replace(/\/$/,''),treasury:env.SPLIT_TREASURY,payTo:env.SPLIT_RECIPIENT,asset:env.SPLIT_TOKEN,feePayer:env.SPLIT_FEE_PAYER,keyFile:env.SPLIT_TESTNET_KEY_FILE};
  if(![c.treasury,c.payTo,c.asset,c.feePayer].every(entity)||new Set([c.treasury,c.payTo,c.feePayer]).size!==3||!c.keyFile) throw Error('Incomplete testnet configuration');
  return c;
}
export function adapter(config, transport=fetch, loadKey=()=>PrivateKey.fromString(readFileSync(config.keyFile,'utf8').trim())) {
  async function request(url,body) {
    const res=await transport(url,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json'},body:body&&JSON.stringify(body)});
    if(!res.ok) throw Error('Testnet service returned HTTP '+res.status);
    return res.json();
  }
  async function terms(price,resource) {
    const [supported,token]=await Promise.all([request(config.facilitator+'/supported'),request(mirror+'/tokens/'+config.asset)]);
    const kind=supported.kinds?.find(k=>k.x402Version===2&&k.scheme==='exact'&&k.network===network&&k.extra?.feePayer===config.feePayer&&(!k.extra.assetTransferMethods||k.extra.assetTransferMethods.includes('cryptoTransfer')));
    const decimals=Number(token.decimals);
    if(!kind||token.token_id!==config.asset||token.type!=='FUNGIBLE_COMMON'||!Number.isInteger(decimals)||decimals<2||decimals>12||token.deleted||!token.custom_fees||['fixed_fees','fractional_fees','royalty_fees'].some(f=>token.custom_fees[f]?.length)) throw Error('Unsupported testnet token or facilitator');
    const required={scheme:'exact',network,amount:String(BigInt(price)*10n**BigInt(decimals-2)),asset:config.asset,payTo:config.payTo,maxTimeoutSeconds:120,extra:{feePayer:config.feePayer}};
    return {network,asset:config.asset,treasury:config.treasury,payTo:config.payTo,feePayer:config.feePayer,tool:resource,decimals,required};
  }
  async function sign(quote,persist) {
    const t=quote.terms;
    const fresh=await terms(t.price,t.tool);
    if(quote.status!=='checking'||quote.approved.length!==2||Date.now()>=t.expires||fresh.treasury!==t.treasury||JSON.stringify(fresh.required)!==JSON.stringify(t.required)) throw Error('Approval terms unavailable or changed');
    const r=t.required;
    const id=TransactionId.generate(AccountId.fromString(config.feePayer));
    const tx=new TransferTransaction().setTransactionId(id).setTransactionValidDuration(120).setNodeAccountIds([AccountId.fromString('0.0.3')])
      .addTokenTransfer(r.asset,t.treasury,-Number(r.amount)).addTokenTransfer(r.asset,r.payTo,Number(r.amount)).freeze();
    persist(id.toString()); // Compare-and-set the hold before any key use.
    const signed=await tx.sign(loadKey());
    return {x402Version:2,resource:{url:t.tool},accepted:r,payload:{transaction:Buffer.from(signed.toBytes()).toString('base64')}};
  }
  async function settle(requirements,payload) {
    const body={x402Version:2,paymentPayload:payload,paymentRequirements:requirements};
    const verify=await request(config.facilitator+'/verify',body);
    if(verify.isValid!==true) throw Error('Facilitator declined verification');
    return request(config.facilitator+'/settle',body);
  }
  async function receipt(q) {
    if(!q.txId) return;
    const tx=q.txId.replace('@','-').replace(/\.(\d+)$/,'-$1');
    const result=await request(mirror+'/transactions/'+encodeURIComponent(tx));
    const record=result.transactions?.find(r=>r.transaction_id===tx&&r.result==='SUCCESS'&&r.name==='CRYPTOTRANSFER'&&r.nonce===0);
    const rows=record?.token_transfers??[];
    const expected=Number(q.terms.required.amount);
    if(rows.length!==2||!rows.every(r=>r.token_id===q.terms.asset)||!rows.some(r=>r.account===q.terms.treasury&&r.amount===-expected)||!rows.some(r=>r.account===q.terms.payTo&&r.amount===expected)) return;
    return {id:q.txId,explorer:'https://hashscan.io/testnet/transaction/'+tx};
  }
  return {terms,sign,settle,receipt};
}
