import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
type Person='A'|'B';
type Quote={id:string,digest:string,status:string,approved:Person[],signerCalls:number,terms:{price:number,expires:number,shares:Record<Person,number>},shortfall?:{who:Person,available:number,owed:number},receipt?:{explorer?:string,id:string,items:string[]}};
type State={mode:string,asset:string,session:string,tokens:Record<Person,string>,quotes:Quote[],balances:Record<Person,number>,transcript:string};
const money=(c:number)=>(c/100).toFixed(2);
function App(){
  const [data,setData]=useState<State>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function refresh(){const r=await fetch('/api/state');if(!r.ok)throw Error('Could not load budget');setData(await r.json());}
  useEffect(()=>{refresh().catch(e=>setError(e.message));const timer=setInterval(()=>refresh().catch(e=>setError(e.message)),3000);return ()=>clearInterval(timer);},[]);
  async function send(path:string,body:object){
    setBusy(true);setError('');
    try{const r=await fetch('/api/'+path,{method:'POST',headers:{'content-type':'application/json','x-demo-session':data!.session},body:JSON.stringify(body)});if(!r.ok)throw Error('Request failed. Refresh and check the quote.');await refresh();}
    catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <><header><strong>SplitSpend</strong><span>{data?.mode==='testnet'?'Hedera testnet · HTS payments':'Local demo · Simulated payments'}</span></header><h1>Approval desk</h1>{error&&<p role="alert">{error}</p>}
  {data&&<><section className="budget"><h2>Available budget</h2><div>{(['A','B'] as const).map(p=><p key={p}>Contributor {p}<b>{money(data.balances[p])} <small>{data.asset}</small></b></p>)}<p>Pooled balance<b>{money(data.balances.A+data.balances.B)} <small>{data.asset}</small></b></p></div></section>
  <section><h2>Transcript to action items</h2><blockquote>{data.transcript}</blockquote><button disabled={busy} onClick={()=>send('quotes',{kind:data.quotes.length?'followup':'first'})}>Request {data.quotes.length?'0.10':'0.20'} quote</button></section>
  {[...data.quotes].reverse().map(q=><article key={q.id}><div className="row"><h2>{money(q.terms.price)} {data.asset}</h2><strong>{({awaiting:'Awaiting approvals',blocked:'Blocked',checking:'Checking settlement',failed:'Failed before signing',settled:data.mode==='testnet'?'Settled · testnet':'Settled · simulated',expired:'Expired'} as Record<string,string>)[q.status]}</strong></div>
  <p>70/30 split · Quote {q.id.slice(0,8)} · Expires {new Date(q.terms.expires).toLocaleTimeString()}</p>
  {(['A','B'] as const).map(p=><div className="line" key={p}><span>Contributor {p} · {money(q.terms.shares[p])} share{q.status==='awaiting'&&' · '+money(data.balances[p]-q.terms.shares[p])+' projected'}</span>
  {q.status==='awaiting'&&<button disabled={busy||q.approved.includes(p)} onClick={()=>send('approve',{id:q.id,digest:q.digest,token:data.tokens[p]})}>{q.approved.includes(p)?p+' approved':'Approve as '+p}</button>}</div>)}
  {q.shortfall&&<p role="status">Contributor {q.shortfall.who} has {money(q.shortfall.available)} and owes {money(q.shortfall.owed)}. Short by {money(q.shortfall.owed-q.shortfall.available)}. Signer calls: {q.signerCalls}.</p>}
  {q.status==='checking'&&<p>Funds reserved. Checking the original attempt.</p>}
  {q.receipt&&<details open><summary>{q.receipt.explorer?'Hedera testnet receipt':'Simulated receipt'}</summary><p>Demo treasury → tool provider · {money(q.terms.price)} {data.asset}</p><code>{q.receipt.id}</code> {q.receipt.explorer&&<a href={q.receipt.explorer}>View on HashScan</a>}<h3>Action items</h3><ul>{q.receipt.items.map(line=><li key={line}>{line}</li>)}</ul></details>}</article>)}</>}</>;
}
createRoot(document.getElementById('root')!).render(<App/>);
