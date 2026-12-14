/* ===== sincronizzazione (Supabase) — attiva solo se config.js ha url e chiave ===== */
const CFG=(typeof window!=='undefined'&&window.GF_CONFIG)||{};
const CLOUD=!!(CFG.url&&CFG.key&&typeof window!=='undefined'&&window.supabase);
const sb=CLOUD?window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true}}):null;
const HAS_DEMO=typeof DEMO!=='undefined'&&DEMO.famiglia&&DEMO.famiglia.length>0;
const CloudCtx=React.createContext({cloud:false});
const stable=(v)=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,y)=>(o[y]=x[y],o),{}):x);
function flatten(d){const m=new Map();
  (d.tx||[]).forEach(t=>m.set('tx|'+t.id,t));(d.sw||[]).forEach(s=>m.set('sw|'+s.id,s));
  m.set('rules|all',{v:d.rules||[]});
  Object.entries(d.over||{}).forEach(([k,v])=>m.set('over|'+k,{v}));
  Object.entries(d.imports||{}).forEach(([k,v])=>m.set('imp|'+k,v));
  Object.entries(d.set||{}).forEach(([k,v])=>m.set('set|'+k,{v}));
  return m}
function unflatten(m){const d={tx:[],sw:[],rules:[],over:{},imports:{},set:{}};
  m.forEach((v,k)=>{const i=k.indexOf('|');const kind=k.slice(0,i),id=k.slice(i+1);
    if(kind==='tx')d.tx.push(v);else if(kind==='sw')d.sw.push(v);else if(kind==='rules')d.rules=v.v||[];
    else if(kind==='over')d.over[id]=v.v;else if(kind==='imp')d.imports[id]=v;else if(kind==='set')d.set[id]=v.v});
  const c=(a,b)=>String(a.date).localeCompare(String(b.date))||String(a.id).localeCompare(String(b.id));
  d.tx.sort(c);d.sw.sort(c);return d}
const splitKey=(k)=>{const i=k.indexOf('|');return [k.slice(0,i),k.slice(i+1)]};

function Login({onDone}){
  const [email,setEmail]=useState('');const [pw,setPw]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  async function go(e){e.preventDefault();setBusy(true);setErr('');
    const {data,error}=await sb.auth.signInWithPassword({email:email.trim(),password:pw});
    setBusy(false);if(error){setErr('Email o password non corrette.');return}
    onDone(data.user.email)}
  return html`<div className="min-h-screen flex items-center justify-center px-2"><form onSubmit=${go} className="w-full max-w-[380px] rounded-2xl border border-line bg-surface p-6 flex flex-col gap-3">
    <div className="font-display text-2xl font-bold">Conti di casa</div>
    <p className="text-sm text-mute">Accedi con l'email e la password che avete creato per voi due.</p>
    <input type="email" autoComplete="username" value=${email} onChange=${e=>setEmail(e.target.value)} placeholder="Email" className="min-h-[48px] rounded-xl border border-line bg-bg px-3 text-base outline-none focus:border-accent"/>
    <input type="password" autoComplete="current-password" value=${pw} onChange=${e=>setPw(e.target.value)} placeholder="Password" className="min-h-[48px] rounded-xl border border-line bg-bg px-3 text-base outline-none focus:border-accent"/>
    ${err&&html`<div className="text-sm text-bad">${err}</div>`}
    <button type="submit" disabled=${busy||!email||!pw} className="min-h-[48px] rounded-xl bg-fg text-bg font-semibold disabled:opacity-40">${busy?'Accesso…':'Entra'}</button></form></div>`}

/* ===== lettura screenshot Splitwise (OCR nel telefono) ===== */
const MESI3=['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'];
function parseSwOcr(text,who,today=new Date()){
  const L=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const out=[];
  const rxM=new RegExp('^('+MESI3.join('|')+')\\b[^\\s]*\\s+(.*)$','i');
  for(let i=0;i<L.length-1;i++){
    const m=L[i].match(rxM);if(!m)continue;
    let rest=m[2].replace(/\s+(hai prestato|devi restituire|hai preso in prestito|ti ha prestato|non coinvolto)\s*$/i,'');
    rest=rest.replace(/^(\S{1,3}\s+)(?=\S)/,(t)=>/^[A-Za-zÀ-ÿ0-9]{3}\s/.test(t)||/^\d/.test(t)?t:'').replace(/^[^A-Za-zÀ-ÿ0-9]+/,'').trim();
    const n=L[i+1].match(/^(\d{1,2})\b.*?(?:\b(hai)|\b([A-Za-zÀ-ÿ]+)\s+ha)\s+pagato\s+([\d.,]+)\s*€\s*([\d.,]+)?/i);
    if(!n)continue;
    const day=+n[1],mon=MESI3.indexOf(m[1].toLowerCase());let y=today.getFullYear();
    let dt=new Date(y,mon,day);if(dt>new Date(today.getTime()+2*864e5))y--;
    const date=y+'-'+String(mon+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    const total=toNum(n[4]);if(total==null||!rest)continue;
    const payer=n[2]?who:(n[3]||'').replace(/^./,c=>c.toUpperCase());
    out.push({date,desc:rest.replace(/\.{2,}|…/g,'').trim(),cat:/^ticket/i.test(rest)?'Ticket':'Da chiarire',payer,total,quota:n[5]?toNum(n[5]):total/2});i++}
  return out}
async function ocrFiles(files,who,onProg){
  const w=await window.Tesseract.createWorker('eng',1,{logger:m=>{if(m.status==='recognizing text')onProg&&onProg(m.progress)}});
  let rows=[];try{for(const f of files){const r=await w.recognize(f);rows=rows.concat(parseSwOcr(r.data.text,who))}}finally{await w.terminate()}
  const seen=new Set();return rows.filter(r=>{const k=r.date+'|'+r.desc+'|'+r.total;if(seen.has(k))return false;seen.add(k);return true})}

function download(name,text,type){try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:type||'application/json'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);return true}catch(e){return false}}
