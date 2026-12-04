import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {openLedger, transcript} from './ledger.mjs';
const mode=process.env.SPLIT_MODE||'mock';
if(!['mock','testnet'].includes(mode)) throw Error('Unknown payment mode');
const live=mode==='testnet';
const api=live?await import('./testnet.mjs'):null;
const config=live?api.configuration(process.env):null;
const rail=live?api.adapter(config):null;
const ledger=openLedger(process.env.SPLITSPEND_DB || (live?'splitspend-testnet.sqlite':'splitspend.sqlite'));
if(ledger.all().some(q=>live?(q.terms.network!=='hedera:testnet'||q.terms.treasury!==config.treasury||q.terms.asset!==config.asset):q.terms.required)) throw Error('Use a separate ledger for this treasury and mode');
const tokens=Object.fromEntries(['A','B'].map(who=>[who,randomBytes(24).toString('hex')]));
const port=Number(process.env.PORT||4173);
const base='http://127.0.0.1:'+port;
const providerKey=randomBytes(24).toString('hex');
const session=randomBytes(24).toString('hex');
const json=(res,code,value)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,base);
    if(![new URL(base).host,'localhost:'+port].includes(req.headers.host)) return json(res,403,'Local demo only');
    if(req.method==='GET' && ['/','/ui.js','/style.css'].includes(url.pathname)){
      const file={'/':'index.html','/ui.js':'dist/ui.js','/style.css':'style.css'}[url.pathname];
      res.setHeader('Content-Type',{'/':'text/html','/ui.js':'text/javascript','/style.css':'text/css'}[url.pathname]);
      res.end(readFileSync(new URL(file,import.meta.url)));return;
    }
    if(req.method==='GET' && url.pathname==='/api/state'){
      for(const q of ledger.all().filter(q=>q.status==='checking')) {
        if(live) {
          try { const receipt=await rail.receipt(q); if(receipt) ledger.finish(q,receipt); } catch { /* mirror pending */ }
        } else ledger.reconcile(q.id);
      }
      return json(res,200,{mode,asset:config?.asset||'DEMO',quotes:ledger.all(),balances:ledger.balances(),transcript,tokens,session});
    }
    if(req.method!=='POST') return json(res,404,'Unknown route');
    let raw=''; for await(const part of req){raw+=part;if(raw.length>4096) return json(res,413,'Body too large');}
    const body=JSON.parse(raw||'{}');
    if(url.pathname==='/tools/action-items'){
      if(req.headers['x-provider-key']!==providerKey) return json(res,403,'Internal tool only');
      if(live){
        if(!req.headers['payment-signature']){
          if(!['first','followup'].includes(body.kind)) throw Error('Unknown request');
          const binding=await rail.terms(body.kind==='first'?20:10,base+url.pathname);
          const q=ledger.create(body.kind,binding);
          res.setHeader('PAYMENT-REQUIRED',api.encode({x402Version:2,resource:{url:binding.tool},accepts:[binding.required]}));
          return json(res,402,q);
        }
        const q=ledger.all().find(row=>row.id===body.id);
        if(!q?.txId||q.status!=='checking'||q.attempt!==body.payment) throw Error('Inactive payment');
        const payload=api.decode(req.headers['payment-signature']);
        if(JSON.stringify(payload.accepted)!==JSON.stringify(q.terms.required)) throw Error('Payment requirements changed');
        const result=await rail.settle(q.terms.required,payload);
        res.setHeader('PAYMENT-RESPONSE',api.encode(result));
        return json(res,result.success===true?200:502,{id:q.id});
      }
      if(!body.payment) return json(res,402,ledger.create(body.kind));
      return json(res,200,ledger.mockPay(body.id,body.payment));
    }
    if(req.headers['x-demo-session']!==session) return json(res,403,'Invalid session');
    const post=(payload,headers={})=>fetch(base+'/tools/action-items',{method:'POST',headers:{'Content-Type':'application/json','x-provider-key':providerKey,...headers},body:JSON.stringify(payload)});
    if(url.pathname==='/api/quotes'){
      const response=await post({kind:body.kind});
      if(response.status!==402) throw Error('Quote unavailable');
      const q=await response.json();
      if(live&&JSON.stringify(api.decode(response.headers.get('payment-required')).accepts[0])!==JSON.stringify(q.terms.required)) throw Error('Quote challenge mismatch');
      return json(res,201,q);
    }
    if(url.pathname==='/api/approve'){
      const who=Object.keys(tokens).find(k=>tokens[k]===body.token);
      const {q,claimed}=ledger.approve(body.id,body.digest,who);
      if(claimed&&live){
        try {
          const payload=await rail.sign(q,id=>ledger.recordTx(q,id));
          await post({id:q.id,payment:q.attempt},{'PAYMENT-SIGNATURE':api.encode(payload)});
        } catch { ledger.abortUnsigned(q); }
      } else if(claimed){
        try { const response=await post({id:q.id,payment:q.attempt}); if(response.ok) ledger.reconcile(q.id); }
        catch { /* Keep the hold. Reads reconcile the original attempt. */ }
      }
      return json(res,200,{id:q.id});
    }
    return json(res,404,'Unknown route');
  } catch(e){json(res,400,{error:e.message});}
});
server.listen(port,'127.0.0.1',()=>console.log('SplitSpend • '+mode+' • '+base));
