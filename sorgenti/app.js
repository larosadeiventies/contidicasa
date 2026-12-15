const {useState,useEffect,useMemo,useRef,useCallback}=React;
const html=htm.bind(React.createElement);

/* ===== utilità ===== */
const MESI=['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
const eurF=new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'});
const eur=(n)=>eurF.format(Math.round((n||0)*100)/100);
const eur0=(n)=>eur(n);
const monthLabel=(m)=>{const [y,mm]=m.split('-');return MESI[+mm-1]+' '+y};
const shiftMonth=(m,d)=>{let [y,mm]=m.split('-').map(Number);mm+=d;while(mm>12){mm-=12;y++}while(mm<1){mm+=12;y--}return y+'-'+String(mm).padStart(2,'0')};
const r2=(n)=>Math.round(n*100)/100;
const dayDiff=(a,b)=>Math.abs((new Date(a)-new Date(b))/864e5);
const BOXES={marco:{n:'Marco',c:'bg-marco',t:'text-marco',sub:'Conto personale'},elisa:{n:'Elisa',c:'bg-elisa',t:'text-elisa',sub:'Conto personale'},famiglia:{n:'Famiglia',c:'bg-fam',t:'text-fam',sub:'Conto cointestato e Splitwise'}};

/* ===== categorie e regole ===== */
const NON_SPESA=new Set(['Trasferimento','Mutuo','Investimenti','Entrata']);
const CC='Spese Carta di Credito (saldo estratto)';
const CATMAP={'Uscite':'Ristoranti e uscite','Abbigliamento e casa':'Abbigliamento','Auto':'Auto e pedaggi','Carta di credito':CC};
const CATS=['Spesa alimentare','Ristoranti e uscite','Salute','Abbigliamento','Acquisti online','Abbonamenti e telefono','Utenze','Carburante','Auto e pedaggi','Figli','Scuola','Casa','Condominio','Tasse e PA','Tabacchi','Banca e commissioni',CC,'Regali','Altro','Trasferimento','Mutuo','Investimenti','Entrata'];
const DEFAULT_RULES=[
['Spesa alimentare',['LINEA CASA','SC CARNI','AMOROMA','TIGRE','PESCHERIA','CONAD','PAM -','PEWEX','PANIFICIO','GUIDONIA','TODIS','LIDL','EUROSPIN','ESSELUNGA','CARREFOUR','COOP ','SUPERMERCAT']],
['Ristoranti e uscite',['OFFICINA ALIMENTAR','ALICE PIZZA','4 STAGIONI','CANTINETTA','ARVOLO','RISTORANTE','PIZZERIA','BAR ']],
['Condominio',['CONDOMINIO']],
['Salute',['FARMACIA','PHARMA']],
['Abbigliamento',['ZALANDO','UPIM','OVS','TEZENIS','HENNES','HM ']],
['Acquisti online',['AMAZON','AMZN']],
['Abbonamenti e telefono',['NETFLIX','PRIME','ILIAD','SPOTIFY']],
['Utenze',['PLENITUDE','OCTOPUS']],
['Carburante',['ENI 54266']],
['Auto e pedaggi',['TELEPASS']],
['Scuola',['CARTOLERIA','SCOLASTIC','SCUOLA','LIBRI CLASSE','FONDO CASSA','MENSA','ASILO']],
['Figli',['BALOCCHI','TANALIBRI','FELTRINELLI']],
['Tasse e PA',['PAGOPA','MUN UFF','APP IO']],
['Tabacchi',['SIGARETTE','TABACC']],
['Banca e commissioni',['CANONE CONTO','COMMISSION']],
['Mutuo',['RIMB. FINANZ','PAGAMENTO RATA']],
['Investimenti',['DIRECTA']],
['Trasferimento',['POSTEPAY','PRIMA ASSICURAZIONI']]];
const norm=(d)=>String(d||'').toUpperCase().replace(/RIF:\S+/g,' ').replace(/\b(INST|BEN\.?|ORD\.?)\b/g,' ').split(/\s+/).filter(t=>t&&!/\d/.test(t)).join(' ');
const ruleKey=(d)=>norm(d).split(' ').slice(0,4).join(' ');
function categorize(desc,amount,causale,userRules){
  const n=norm(desc);
  for(const r of userRules||[]) if(n.includes(r.k)) return r.cat;
  const u=String(desc||'').toUpperCase();
  for(const [c,ks] of DEFAULT_RULES) if(ks.some(k=>u.includes(k))) return c;
  if(causale){
    if(/^Addebito Diretto/i.test(causale)) return 'Utenze';
    if(/Carta Di Credito/i.test(causale)) return Math.abs(amount)<20?'Banca e commissioni':CC;
    if(/^Commissione/i.test(causale)) return 'Banca e commissioni';
    if(/^Ricarica|^Giroconto|^Trasferimento/i.test(causale)) return 'Trasferimento';
  }
  if(amount>0) return 'Entrata';
  return 'Da chiarire';
}

/* ===== lettura file ===== */
const toISO=(v)=>{
  if(v instanceof Date){const d=new Date(v.getTime()+12*36e5);return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0')}
  const s=String(v||'').trim();let m;
  if((m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/)))return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
  if((m=s.match(/^(\d{4})-(\d{2})-(\d{2})/)))return m[0];
  return null;
};
const toNum=(v)=>{
  if(typeof v==='number')return v;
  let s=String(v==null?'':v).replace(/EUR|€|\s/g,'');
  if(!s||s==='-')return null;
  if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
  const n=parseFloat(s);return isNaN(n)?null:n;
};
function parseCSVText(text){
  const first=text.split(/\r?\n/)[0]||'';
  const delim=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':(first.includes('\t')?'\t':',');
  const out=[];let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++}else q=false}else cur+=ch}
    else if(ch==='"')q=true;
    else if(ch===delim){row.push(cur);cur=''}
    else if(ch==='\n'){row.push(cur);out.push(row);row=[];cur=''}
    else if(ch!=='\r')cur+=ch;}
  if(cur||row.length){row.push(cur);out.push(row)}
  return out.filter(r=>r.some(c=>String(c).trim()));
}
function parseTable(rows){
  // ING Arancio
  let h=rows.findIndex(r=>r&&r.some(c=>String(c||'').toUpperCase().trim()==='DATA CONTABILE')&&r.some(c=>String(c||'').toUpperCase().trim()==='CAUSALE'));
  if(h>=0){
    const H=rows[h].map(c=>String(c||'').toUpperCase().trim());
    const iD=H.indexOf('DATA CONTABILE'),iC=H.indexOf('CAUSALE'),iS=H.findIndex(x=>x.startsWith('DESCRIZIONE')),iA=H.findIndex(x=>x.startsWith('IMPORTO'));
    const out=[];
    for(const r of rows.slice(h+1)){const date=toISO(r[iD]);const a=toNum(r[iA]);if(!date||a==null)continue;
      const causale=String(r[iC]||'').trim();let desc=String(r[iS]||'').trim();
      if(/Pagamento Carta/i.test(causale)){const m=desc.match(/presso (.*?)( - Transazione.*)?$/i);if(m)desc=m[1].trim()}
      let ord='',note='';if(a>0){const mo=String(r[iS]||'').match(/Anagrafica Ordinante\s+(.*?)\s+Note:\s*(.*)$/i);if(mo){ord=mo[1].trim();note=mo[2].trim().slice(0,40)}}
      out.push({date,desc,causale,amount:a,...(ord?{ord,note}:{})});}
    return {rows:out,kind:'ING'};
  }
  // generico: cerca intestazione con data + importo
  for(let i=0;i<Math.min(rows.length,30);i++){
    const H=(rows[i]||[]).map(c=>String(c||'').toLowerCase().trim());
    const iD=H.findIndex(x=>/^data/.test(x)),iDesc=H.findIndex(x=>/descr|causale|operazione|dettagli|tipologia|esercente/.test(x));
    const iA=H.findIndex(x=>/^importo|^amount|^valore/.test(x));
    const iIn=H.findIndex(x=>/entrate|avere|accredit/.test(x)),iOut=H.findIndex(x=>/uscite|dare|addebit/.test(x));
    const iV=H.findIndex(x=>/^data valuta/.test(x));
    if(iD>=0&&iDesc>=0&&iA>=0&&iV>=0&&/importo \(euro\)/.test(H[iA])&&/descrizione operazioni/.test(H[iDesc])){
      const out=[];
      for(const r of rows.slice(i+1)){const date=toISO(r[iV])||toISO(r[iD]);const a=toNum(r[iA]);if(!date||a==null)continue;
        const raw=String(r[iDesc]||'').trim();
        if(a>0&&/ricarica/i.test(raw))continue;
        let d=raw.replace(/^Pagamento (E-Commerce|con codice QR|POS|Carta)\s*/i,'').replace(/\s+\d{2}\/\d{2}\/\d{4}\s+\d{1,2}[.:]\d{2}.*$/,'').replace(/\*\s*(?=[A-Z0-9]*\d)[A-Z0-9]+$/i,'').trim();
        if(a>0)d=d.replace(/\b(TRN|DA)\b.*$/i,'').trim()||'Accredito';
        out.push({date,desc:d||raw.slice(0,40),causale:'',amount:a});}
      return {rows:out,kind:'Postepay'};
    }
    if(iD>=0&&iDesc>=0&&(iA>=0||(iIn>=0&&iOut>=0))){
      const out=[];
      for(const r of rows.slice(i+1)){const date=toISO(r[iD]);if(!date)continue;
        let a=iA>=0?toNum(r[iA]):((toNum(r[iIn])||0)-Math.abs(toNum(r[iOut])||0));
        if(a==null)continue;out.push({date,desc:String(r[iDesc]||'').trim(),causale:'',amount:a});}
      return {rows:out,kind:'Tabella'};
    }
  }
  return null;
}
async function parsePdf(buf){
  const lib=window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const doc=await lib.getDocument({data:new Uint8Array(buf)}).promise;
  const out=[];let found=false;
  for(let p=1;p<=doc.numPages;p++){
    const tc=await (await doc.getPage(p)).getTextContent();
    const items=tc.items.map(i=>({s:i.str.trim(),x:i.transform[4],y:i.transform[5]})).filter(i=>i.s);
    const lines={};items.forEach(i=>{const k=Math.round(i.y/3);(lines[k]=lines[k]||[]).push(i)});
    for(const k of Object.keys(lines).map(Number).sort((a,b)=>b-a)){
      const L=lines[k].sort((a,b)=>a.x-b.x);
      if(L.some(i=>/^data contabile$/i.test(i.s)))found=true;
      const date=L[0]&&L[0].x<120?toISO(L[0].s):null;
      if(!date||!/^\d{2}\/\d{2}\/\d{4}$/.test(L[0].s))continue;
      let desc=L.filter(i=>i.x>=190&&i.x<300).map(i=>i.s).join(' ');
      const amt=L.find(i=>i.x>=300&&i.x<=470&&/^-?[\d.]+(,\d+)?(\s*EUR)?$/.test(i.s));
      if(!amt)continue;
      const a=toNum(amt.s);if(a==null)continue;
      let m;
      if(/PAGAMENTO POS/i.test(desc)&&(m=desc.match(/A \([A-Z]{2,3}\)\s+(.*)$/)))desc=m[1];
      else desc=desc.replace(/^[^-]*-\s*/,'');
      out.push({date,desc:desc.trim(),causale:'',amount:a,descRaw:L.filter(i=>i.x>=190&&i.x<300).map(i=>i.s).join(' ')});
    }
  }
  if(!found&&!out.length)return null;
  return {rows:out,kind:'PDF conto'};
}
async function readFile(file){
  const name=file.name.toLowerCase();
  const buf=await file.arrayBuffer();
  if(name.endsWith('.pdf'))return parsePdf(buf);
  if(/\.(xlsx|xls)$/.test(name)){
    const wb=XLSX.read(buf,{type:'array',cellDates:true});
    for(const sn of wb.SheetNames){const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:true,defval:null});const r=parseTable(rows);if(r&&r.rows.length)return r;}
    return null;
  }
  const text=new TextDecoder('utf-8').decode(buf);
  return parseTable(parseCSVText(text));
}
const SCUOLA_RX=/cartoler|scolast|scuola|libri classe|fondo cassa|mensa|asilo|iscrizione|gita/i;
const swCat=(c,d)=>(/^figli/i.test(c)?(SCUOLA_RX.test(d)?'Scuola':'Figli'):c);
function parseSplitwise(text){
  const rows=parseCSVText(text);const out=[];
  for(const r of rows){
    if(/^data$/i.test(String(r[0]).trim()))continue;
    const date=toISO(r[0]);const total=toNum(r[4]);if(!date||total==null)continue;
    out.push({id:'sw|'+date+'|'+String(r[1]).trim()+'|'+total,date,desc:String(r[1]||'').replace(/\(troncato\)/i,'').trim(),cat:swCat(String(r[2]||'').trim()||'Altro',String(r[1]||'')),payer:String(r[3]||'').trim(),total:Math.abs(total),quota:toNum(r[5])});
  }
  return out;
}

/* ===== dati ===== */
const EMPTY={tx:[],sw:[],rules:[],over:{},imports:{},set:{salMarco:1800,salElisa:1800,fam:550,rata1:381.87,rata2:104.29,ticketPrev:210,budG:{'Spesa alimentare':500,'Utenze, Condominio e Abbonamenti':250,'Ristoranti e uscite':150,'Auto, Carburante e Pedaggi':150,'Figli e Scuola':120,'Abbigliamento e Casa':80,'Salute, Regali e Varie':60},mortMarco:236.16,mortElisa:250,pac:500,nomeM:'',nomeF:'',bud:{'Spesa alimentare':600,'Ristoranti e uscite':150,'Salute':100,'Abbigliamento':100,'Acquisti online':100,'Abbonamenti e telefono':120,'Utenze':250,'Carburante':150,'Auto e pedaggi':200,'Figli':120,'Casa':100,'Condominio':200,'Scuola':200,'Regali':50,'Altro':100},budMarco:{'Spesa alimentare':50,'Auto e pedaggi':100,'Salute':40,'Casa':30,'Figli':50,'Banca e commissioni':10,'Ristoranti e uscite':80,'Abbigliamento':80,'Acquisti online':60,'Abbonamenti e telefono':40,'Tabacchi':30,'Regali':30,'Altro':50},budElisa:{'Spesa alimentare':50,'Auto e pedaggi':100,'Salute':40,'Casa':30,'Figli':50,'Banca e commissioni':10,'Ristoranti e uscite':80,'Abbigliamento':80,'Acquisti online':60,'Abbonamenti e telefono':40,'Tabacchi':30,'Regali':30,'Altro':50}}};
function addTx(data,box,rows,src){
  const have=new Set(data.tx.map(t=>t.id));const seen={};const add=[];let dup=0;
  for(const r of rows){
    const base=box+'|'+r.date+'|'+r.amount+'|'+norm(r.desc);seen[base]=(seen[base]||0)+1;const id=base+'#'+seen[base];
    if(have.has(id)){dup++;continue}
    const cat=categorize(r.descRaw||r.desc,r.amount,r.causale,data.rules);
    add.push({id,box,date:r.date,desc:r.desc,amount:r.amount,cat,src,...(r.who?{who:r.who}:{}),...(r.ord?{ord:r.ord}:{}),...(r.note?{note:r.note}:{})});
  }
  const dates=rows.map(r=>r.date).sort();
  return {data:{...data,tx:[...data.tx,...add],imports:{...data.imports,[box]:{at:new Date().toISOString().slice(0,10),n:add.length,from:dates[0],to:dates[dates.length-1]}}},added:add.length,dup};
}
const swFix=(x,rules)=>{let c=swCat(x.cat,x.desc);if(CATMAP[c])c=CATMAP[c];if(/incremento quota/i.test(x.desc))return {...x,cat:'Trasferimento'};if(c==='Da chiarire'){const k=categorize(x.desc,-x.total,'',rules);if(k!=='Da chiarire')c=k}return c===x.cat?x:{...x,cat:c}};
function loadDemo(data){
  let d=addTx(data,'famiglia',DEMO.famiglia,'Demo').data;d=addTx(d,'marco',DEMO.marco,'Demo').data;
  const have=new Set(d.sw.map(x=>x.id));
  const add=DEMO.sw.map(x=>swFix({...x,id:'sw|'+x.date+'|'+x.desc+'|'+x.total},d.rules)).filter(x=>!have.has(x.id));
  return {...d,sw:[...d.sw,...add],imports:{...d.imports,splitwise:{at:'prova',n:add.length}}};
}
function swStatus(data){
  const pool=data.tx.filter(t=>t.amount<0);const used=new Set();const res={};
  const rows=[...data.sw].sort((a,b)=>a.date<b.date?-1:1);
  for(const s of rows){
    const ov=data.over[s.id];
    let cands=pool.filter(t=>!used.has(t.id)&&Math.abs(Math.abs(t.amount)-s.total)<0.011&&dayDiff(t.date,s.date)<=4);
    let near=[];
    if(!cands.length)near=pool.filter(t=>!used.has(t.id)&&Math.abs(Math.abs(t.amount)-s.total)/s.total<=0.01&&dayDiff(t.date,s.date)<=3);
    if(!cands.length&&!near.length)near=pool.filter(t=>!used.has(t.id)&&Math.abs(t.amount)>s.total+0.01&&Math.abs(t.amount)<=s.total*1.2&&dayDiff(t.date,s.date)<=4&&(t.cat==='Tasse e PA'||t.cat==='Scuola'));
    let status,counted,bank=null;
    if(ov==='ignore'){status='ignore';counted=false}
    else if(ov==='same'){status='same';counted=false}
    else if(ov==='different'){status='different';counted=true}
    else if(cands.length===1){bank=cands[0];used.add(bank.id);status='bank';counted=NON_SPESA.has(bank.cat)||bank.cat==='Da chiarire'}
    else if(cands.length>1||near.length){status='ask';counted=false}
    else{status='cash';counted=true}
    res[s.id]={status,counted,bank,cands:cands.length?cands:near};
  }
  return res;
}
const isSpesa=(t)=>t.amount<0&&!NON_SPESA.has(t.cat)&&t.cat!=='Da chiarire';
function compute(data,month,sws){
  const out={marco:{tot:0,cats:{}},elisa:{tot:0,cats:{}},famiglia:{tot:0,cats:{}},ask:[],cash:0,toClarify:0,unc:0,ticket:0,ticketMarco:0};
  const addc=(b,c,v)=>{out[b].tot+=v;out[b].cats[c]=(out[b].cats[c]||0)+v};
  for(const t of data.tx){if(t.date.slice(0,7)!==month)continue;
    if(t.cat==='Da chiarire'){(out._k=out._k||new Set()).add(ruleKey(t.desc)||t.desc);out.toClarify=out._k.size;if(t.amount<0)out.unc+=-t.amount}
    if(isSpesa(t))addc(t.box,t.cat,-t.amount);}
  for(const s of data.sw){if(s.date.slice(0,7)!==month)continue;const st=sws[s.id];
    if(st.status==='ask')out.ask.push(s);
    if(st.counted){
      const tk=/ticket|buon/i.test(s.cat)&&/elisa/i.test(s.payer);
      if(tk){out.ticket+=s.total;out.ticketMarco+=(s.quota!=null?s.quota:s.total/2)}
      if(!tk){if(s.cat==='Da chiarire'||NON_SPESA.has(s.cat)){out.unc+=s.total}else{addc('famiglia',s.cat,s.total);if(st.status==='cash')out.cash+=s.total}}}}
  return out;
}
function verdict(data,c){
  const S=data.set;const fam2=S.fam*2;
  const deficit=c.famiglia.tot-c.ticket-fam2;const share=Math.max(0,deficit)/2;const owe=c.ticketMarco;
  const m=r2(S.salMarco-S.fam-S.mortMarco-c.marco.tot-share-owe);
  const e=r2(S.salElisa-S.fam-S.mortElisa-c.elisa.tot-share+owe);
  const okPac=m>=S.pac&&e>=S.pac,ok20=m>=S.salMarco*0.2&&e>=S.salElisa*0.2;
  return {deficit,share,m,e,owe,fam2,gapM:Math.max(0,S.pac-m),gapE:Math.max(0,S.pac-e),level:okPac?'good':(ok20?'warn':'bad')};
}

const DISC=['Ristoranti e uscite','Abbigliamento','Acquisti online','Abbonamenti e telefono','Tabacchi','Regali','Altro',CC];
const ANNUALI=['Assicurazioni','Tasse e PA'];
function sprechi(data,sws,month,c){
  const tot={};['marco','elisa','famiglia'].forEach(b=>Object.entries(c[b].cats).forEach(([k,v])=>{tot[k]=(tot[k]||0)+v}));
  const disc=Object.entries(tot).filter(([k])=>DISC.includes(k)).sort((a,b)=>b[1]-a[1]);
  const discTot=disc.reduce((x,[,v])=>x+v,0);
  const pm=shiftMonth(month,-1);const prev=data.tx.some(t=>t.date.slice(0,7)===pm)||data.sw.some(t=>t.date.slice(0,7)===pm)?compute(data,pm,sws):null;
  const ptot={};if(prev)['marco','elisa','famiglia'].forEach(b=>Object.entries(prev[b].cats).forEach(([k,v])=>{ptot[k]=(ptot[k]||0)+v}));
  const up=prev?Object.entries(tot).filter(([k,v])=>!ANNUALI.includes(k)&&v-(ptot[k]||0)>=50&&v>=(ptot[k]||0)*1.3).map(([k,v])=>[k,v,ptot[k]||0]).sort((a,b)=>(b[1]-b[2])-(a[1]-a[2])).slice(0,3):[];
  const big=[];
  data.tx.forEach(t=>{if(t.date.slice(0,7)===month&&isSpesa(t)&&!ANNUALI.includes(t.cat))big.push({d:t.desc,v:-t.amount,c:t.cat,date:t.date})});
  data.sw.forEach(x=>{if(x.date.slice(0,7)===month&&sws[x.id].counted&&!ANNUALI.includes(x.cat))big.push({d:x.desc,v:x.total,c:x.cat,date:x.date})});
  big.sort((a,b)=>b.v-a.v);
  const annual=Object.entries(tot).filter(([k])=>ANNUALI.includes(k));
  return {disc,discTot,up,big:big.slice(0,3),annual,hasPrev:!!prev};
}

/* ===== cifratura ===== */
const b64=(u)=>btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64=(s)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function deriveKey(pw,salt){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:200000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(obj,key,salt){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({v:1,s:b64(salt),i:b64(iv),d:b64(ct)});
}
async function unseal(str,pw){
  const o=JSON.parse(str);const salt=unb64(o.s);const key=await deriveKey(pw,salt);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(o.i)},key,unb64(o.d));
  return {data:JSON.parse(new TextDecoder().decode(pt)),key,salt};
}
/* Livello dati: qui si sostituisce con Supabase (stesso formato cifrato o righe in tabella) */
const Store={
  get(){try{return localStorage.getItem('gf_vault')}catch(e){return null}},
  put(v){try{localStorage.setItem('gf_vault',v);return true}catch(e){return false}},
  clear(){try{localStorage.removeItem('gf_vault')}catch(e){}}
};

/* ===== componenti base ===== */
const Btn=({children,onClick,kind='solid',className='',disabled,id})=>html`<button id=${id} disabled=${disabled} onClick=${onClick} className=${'min-h-[48px] rounded-xl px-4 font-semibold text-[15px] active:scale-[.98] transition disabled:opacity-40 '+(kind==='solid'?'bg-accent text-accent-fg':kind==='ghost'?'bg-transparent text-accent border border-line':'bg-surface text-fg border border-line')+' '+className}>${children}</button>`;
const Card=({children,className=''})=>html`<div className=${'rounded-2xl bg-surface border border-line p-4 '+className}>${children}</div>`;
const Label=({children})=>html`<div className="text-[11px] uppercase tracking-[.08em] text-mute font-semibold">${children}</div>`;
const Bar=({v,max,color='bg-accent'})=>html`<div className="h-2 rounded-full bg-line/60 overflow-hidden"><div className=${'h-full rounded-full '+color} style=${{width:Math.max(0,Math.min(100,max?v/max*100:0))+'%'}}></div></div>`;

function Lock({mode,onSubmit,err,busy,noStore}){
  const [pw,setPw]=useState('');const [pw2,setPw2]=useState('');
  const create=mode==='create';
  const ok=create?(pw.length>=8&&pw===pw2):pw.length>0;
  return html`<div className="min-h-screen flex flex-col justify-center gap-6 py-10">
    <div><div className="font-display text-3xl font-bold tracking-tight">Conti di casa</div>
    <p className="text-mute mt-1">${create?'Scegli una password. Cifra i dati sul telefono. Se la perdi, i dati non si recuperano: usa il backup.':'Inserisci la password.'}</p></div>
    <form className="flex flex-col gap-3" onSubmit=${(e)=>{e.preventDefault();if(ok&&!busy)onSubmit(pw)}}>
      <input id="pw" type="password" autoComplete=${create?'new-password':'current-password'} placeholder="Password" value=${pw} onChange=${e=>setPw(e.target.value)} className="min-h-[52px] rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"/>
      ${create&&html`<input id="pw2" type="password" autoComplete="new-password" placeholder="Ripeti password (almeno 8 caratteri)" value=${pw2} onChange=${e=>setPw2(e.target.value)} className="min-h-[52px] rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"/>`}
      ${err&&html`<div className="text-bad text-sm">${err}</div>`}
      ${noStore&&html`<div className="text-warn text-sm">Memoria del browser non disponibile: i dati restano solo finché la pagina è aperta.</div>`}
      <${Btn} id="go" disabled=${!ok||busy} onClick=${()=>ok&&!busy&&onSubmit(pw)}>${busy?'Attendi…':create?'Crea e entra':'Entra'}<//>
    </form></div>`;
}

/* ===== schermate ===== */
const SL=['--c1','--c2','--c3','--c4','--c5','--c6'];
function PieCard({c,month,title}){
  const [sel,setSel]=useState(null);
  const tot={};['famiglia'].forEach(b=>Object.entries(c[b].cats).forEach(([k,v])=>{tot[k]=(tot[k]||0)+v}));
  const all=Object.entries(tot).sort((a,b)=>b[1]-a[1]);const total=all.reduce((x,[,v])=>x+v,0);
  const top=all.slice(0,6);const rest=all.slice(6).reduce((x,[,v])=>x+v,0);
  const items=top.map(([n,v],i)=>[n,v,'rgb(var('+SL[i]+'))']);if(rest>0)items.push(['Altre voci',rest,'rgb(var(--mute))']);
  const R=72,r=46,cx=80,cy=80;let a0=-Math.PI/2;const pt=(a,rad)=>[cx+rad*Math.cos(a),cy+rad*Math.sin(a)];
  const paths=items.map(([n,v,col])=>{const f=v/total;const a1=a0+f*2*Math.PI;let d;
    if(f>0.999){d='M'+(cx-R)+' '+cy+'A'+R+' '+R+' 0 1 1 '+(cx+R)+' '+cy+'A'+R+' '+R+' 0 1 1 '+(cx-R)+' '+cy+'Z M'+(cx-r)+' '+cy+'A'+r+' '+r+' 0 1 0 '+(cx+r)+' '+cy+'A'+r+' '+r+' 0 1 0 '+(cx-r)+' '+cy+'Z'}
    else{const [x0,y0]=pt(a0,R),[x1,y1]=pt(a1,R),[x2,y2]=pt(a1,r),[x3,y3]=pt(a0,r);const lg=f>.5?1:0;d='M'+x0+' '+y0+'A'+R+' '+R+' 0 '+lg+' 1 '+x1+' '+y1+'L'+x2+' '+y2+'A'+r+' '+r+' 0 '+lg+' 0 '+x3+' '+y3+'Z'}
    a0=a1;return {n,v,col,d}});
  const cur=sel!==null&&paths[sel]?paths[sel]:null;
  if(total===0)return html`<${Card}><${Label}>${title||('Come spende la famiglia · '+MESI[+month.slice(5)-1])}<//>
    <div className="mt-3 flex items-center gap-4"><svg viewBox="0 0 160 160" width="110" height="110" className="shrink-0" aria-hidden="true"><circle cx="80" cy="80" r="59" fill="none" stroke="rgb(var(--line))" strokeWidth="26"/></svg>
    <p className="text-sm text-mute">Nessuna spesa registrata. Appena carichi i file, la torta si compila da sola e si aggiorna a ogni mese.</p></div><//>`;
  return html`<${Card}>
    <${Label}>${title||('Come spende la famiglia · '+MESI[+month.slice(5)-1])}<//>
    <div className="mt-3 flex flex-col items-center gap-4">
      <svg viewBox="0 0 160 160" width="170" height="170" role="img" aria-label="Grafico a torta delle spese per categoria" className="shrink-0">
        ${paths.map((p,i)=>html`<path key=${p.n} d=${p.d} fill=${p.col} fillRule="evenodd" stroke="rgb(var(--surface))" strokeWidth="2" opacity=${cur&&cur!==p?0.35:1} onClick=${()=>setSel(sel===i?null:i)} style=${{cursor:'pointer'}}/>`)}
        <text x="80" y="76" textAnchor="middle" fontSize="11" fill="rgb(var(--mute))">${cur?cur.n.slice(0,16):'Totale'}</text>
        <text x="80" y="95" textAnchor="middle" fontSize="17" fontWeight="700" fill="rgb(var(--fg))" style=${{fontFamily:'"Space Grotesk",Inter,sans-serif'}}>${eur0(cur?cur.v:total)}</text>
      </svg>
      <div className="w-full min-w-0 flex flex-col">${paths.map((p,i)=>html`<button key=${p.n} onClick=${()=>setSel(sel===i?null:i)} className=${'flex min-h-[40px] items-center gap-2.5 text-left text-sm '+(cur&&cur!==p?'opacity-50':'')}><span className="h-3 w-3 shrink-0 rounded-sm" style=${{background:p.col}}></span><span className="min-w-0 flex-1 truncate">${p.n}</span><span className="tabular-nums text-mute shrink-0 w-[34px] text-right">${Math.round(p.v/total*100)}%</span><span className="tabular-nums font-semibold min-w-[84px] shrink-0 whitespace-nowrap text-right">${eur0(p.v)}</span></button>`)}</div>
    </div>
  <//>`;
}
function BarCard({trend,month,limit,limField,field,title,color,empty}){
  const pts=trend;const n=pts.length;const val=(t)=>t[field]||0;const LM=(t)=>limField?(t[limField]||0):(limit||0);const limAny=limField?Math.max(0,...pts.map(LM)):limit;
  if(n===0)return html`<${Card}><${Label}>${title}<//>
    <div className="mt-3 flex items-center gap-4"><svg viewBox="0 0 160 80" width="110" height="60" className="shrink-0" aria-hidden="true"><rect x="14" y="40" width="26" height="36" rx="3" fill="rgb(var(--line))"/><rect x="52" y="20" width="26" height="56" rx="3" fill="rgb(var(--line))"/><rect x="90" y="30" width="26" height="46" rx="3" fill="rgb(var(--line))"/></svg>
    <p className="text-sm text-mute">Dopo il primo caricamento qui compaiono le colonne con le spese di ogni mese.</p></div><//>`;
  const dataMax=Math.max(0,...pts.map(val));
  const maxV=Math.max(1,limAny?limAny*1.08:0,dataMax);
  let step=maxV>3000?1000:maxV>1500?500:maxV>600?250:maxV>250?100:50;if(Math.ceil(maxV/step)>5)step*=2;const top=Math.ceil(maxV/step)*step;
  const ticks=[];for(let v=0;v<=top+1;v+=step)ticks.push(v);
  const W=340,H=200,pl=46,pr=10,pt=16,pb=28;const slot=(W-pl-pr)/n;const bw=Math.min(54,slot*0.6);
  const X=(i)=>pl+slot*i+slot/2;const Y=(v)=>H-pb-v/top*(H-pt-pb);
  const idx=pts.findIndex(t=>t.m===month);let cur,prev=null;if(idx>0){cur=pts[idx];prev=pts[idx-1]}else if(n>1){cur=idx===0?pts[1]:pts[n-1];prev=idx===0?pts[0]:pts[n-2]}else cur=pts[0];
  const fmtT=(v)=>v.toLocaleString('it-IT');
  const d=prev?val(cur)-val(prev):0;
  return html`<${Card}>
    <${Label}>${title}<//>
    ${prev&&dataMax>0&&html`<div className="mt-3 flex items-center justify-between rounded-xl bg-bg px-3 py-2"><span className="text-sm text-mute">${MESI[+cur.m.slice(5)-1]} contro ${MESI[+prev.m.slice(5)-1].toLowerCase()}</span><span className=${'font-display text-lg font-bold tabular-nums '+(Math.abs(d)<1?'':d>0?'text-bad':'text-good')}>${d>0?'+':d<0?'− ':''}${eur0(Math.abs(d))}</span></div>`}
    ${dataMax===0&&html`<p className="mt-3 text-sm text-mute">${empty||'Nessuna spesa registrata.'}</p>`}
    <svg viewBox=${'0 0 '+W+' '+H} className="mt-3 w-full" role="img" aria-label=${title}>
      <text x="2" y="10" fontSize="10" fill="rgb(var(--mute))">€</text>
      ${ticks.map(tv=>html`<g key=${tv}><line x1=${pl} x2=${W-pr} y1=${Y(tv)} y2=${Y(tv)} stroke="rgb(var(--line))" strokeWidth="1"/><text x=${pl-6} y=${Y(tv)+3} textAnchor="end" fontSize="10" fill="rgb(var(--mute))">${fmtT(Math.round(tv))}</text></g>`)}
      ${pts.map((t,i)=>{const dim=month&&t.m!==month?0.55:1;const v=val(t);
        if(limAny){const L=LM(t);const lo=Math.min(v,L),hi=Math.max(0,v-L);
          return html`<g key=${t.m} opacity=${dim}>
            ${lo>0&&html`<rect x=${X(i)-bw/2} y=${Y(lo)} width=${bw} height=${Math.max(0,Y(0)-Y(lo))} fill="rgb(var(--ok))"/>`}
            ${hi>0&&html`<rect x=${X(i)-bw/2} y=${Y(v)} width=${bw} height=${Math.max(0,Y(L)-Y(v))} fill="rgb(var(--over))"/>`}
            ${limField&&html`<line x1=${X(i)-bw/2-6} x2=${X(i)+bw/2+6} y1=${Y(L)} y2=${Y(L)} stroke="rgb(var(--lim))" strokeWidth="2.5"/>`}
            ${limField&&html`<text x=${X(i)+bw/2+9} y=${Y(L)+3.5} textAnchor="start" fontSize="10" fontWeight="700" fill="rgb(var(--lim))">${fmtT(Math.round(L))}</text>`}
            <text x=${X(i)} y=${Y(v)-5} textAnchor="middle" fontSize="11" fontWeight="700" fill="rgb(var(--fg))">${fmtT(Math.round(v))}</text>
            <text x=${X(i)} y=${H-9} textAnchor="middle" fontSize="11" fill="rgb(var(--mute))">${MESI[+t.m.slice(5)-1].slice(0,3)}</text></g>`}
        return html`<g key=${t.m} opacity=${dim}>
          ${v>0&&html`<rect x=${X(i)-bw/2} y=${Y(v)} width=${bw} height=${Math.max(0,Y(0)-Y(v))} rx="3" fill=${color}/>`}
          <text x=${X(i)} y=${Y(v)-5} textAnchor="middle" fontSize="11" fontWeight="700" fill="rgb(var(--fg))">${fmtT(Math.round(v))}</text>
          <text x=${X(i)} y=${H-9} textAnchor="middle" fontSize="11" fill="rgb(var(--mute))">${MESI[+t.m.slice(5)-1].slice(0,3)}</text></g>`})}
      <line x1=${pl} x2=${W-pr} y1=${Y(0)} y2=${Y(0)} stroke="rgb(var(--mute))" strokeWidth="1"/>
      ${limit&&!limField&&html`<g><line x1=${pl} x2=${W-pr} y1=${Y(limit)} y2=${Y(limit)} stroke="rgb(var(--lim))" strokeWidth="2.5"/>
      <text x=${W-pr} y=${Y(limit)-5} textAnchor="end" fontSize="10" fontWeight="700" fill="rgb(var(--lim))" stroke="rgb(var(--surface))" strokeWidth="3" paintOrder="stroke">Limite ${fmtT(Math.round(limit))} €</text></g>`}
    </svg>
    ${limAny&&html`<div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-mute mt-1"><span><i className="inline-block h-2 w-2 rounded-sm mr-1" style=${{background:'rgb(var(--ok))'}}></i>${limField?'Entro il budget':'Entro '+eur0(limit)}</span><span><i className="inline-block h-2 w-2 rounded-sm mr-1" style=${{background:'rgb(var(--over))'}}></i>Oltre il limite</span><span><i className="inline-block h-[3px] w-3 mr-1 align-middle" style=${{background:'rgb(var(--lim))'}}></i>${limField?'Budget del mese (versamenti + mutuo + buoni pasto)':'Limite versamenti'}</span></div>`}
  <//>`;
}
function BudgetCard({trend,month,who,data}){
  const S=data.set;const isM=who==='marco';const sal=isM?S.salMarco:S.salElisa;const mort=isM?S.mortMarco:S.mortElisa;
  const pcol=isM?'--marco':'--elisa';const name=isM?'Marco':'Elisa';
  const segs=[['Famiglia','--c1',()=>S.fam],['Mutuo','--c3',()=>mort],['Spese personali',pcol,(t)=>t[who]],['Extra famiglia','--mute',(t)=>Math.max(0,isM?t.sM:t.sE)],['PAC','--ok',()=>S.pac]];
  const pts=trend.map(t=>{const parts=segs.map(([n,c,f])=>[n,c,f(t)]);const tot=parts.reduce((a,x)=>a+x[2],0);return {m:t.m,parts,tot,has:t[who]>0}});
  const n=pts.length;if(!n)return null;
  const maxV=Math.max(sal*1.12,...pts.map(p=>p.tot*1.08));const step=maxV>2600?500:250;const top=Math.ceil(maxV/step)*step;
  const ticks=[];for(let v=0;v<=top+1;v+=step)ticks.push(v);
  const W=340,H=230,pl=46,pr=10,pt=22,pb=28;const slot=(W-pl-pr)/n;const bw=Math.min(60,slot*0.6);
  const X=(i)=>pl+slot*i+slot/2;const Y=(v)=>H-pb-v/top*(H-pt-pb);const f=(v)=>Math.round(v).toLocaleString('it-IT');
  const cur=pts.find(p=>p.m===month)||pts[pts.length-1];const diff=cur.tot-sal;
  return html`<${Card}><${Label}>${'Budget di '+name+': stipendio '+f(sal)+' €'}<//>
    <div className="mt-3 flex items-center justify-between rounded-xl bg-bg px-3 py-2"><span className="text-sm text-mute">${MESI[+cur.m.slice(5)-1]}</span>
      <span className=${'font-display text-base font-bold tabular-nums '+(!cur.has?'text-mute':diff>0?'text-bad':'text-good')}>${!cur.has?'Conto non caricato':diff>0?'Sfori di '+eur0(diff):'Sotto di '+eur0(-diff)}</span></div>
    <svg viewBox=${'0 0 '+W+' '+H} className="mt-3 w-full" role="img" aria-label=${'Budget '+name}>
      ${ticks.map(tv=>html`<g key=${tv}><line x1=${pl} x2=${W-pr} y1=${Y(tv)} y2=${Y(tv)} stroke="rgb(var(--line))"/><text x=${pl-6} y=${Y(tv)+3} textAnchor="end" fontSize="10" fill="rgb(var(--mute))">${f(tv)}</text></g>`)}
      ${pts.map((p,i)=>{let acc=0;const dim=month&&p.m!==month?0.55:1;const over=p.tot-sal;
        return html`<g key=${p.m} opacity=${dim}>
          ${p.parts.map(([nm,c,v])=>{if(v<=0)return null;const y0=Y(acc);acc+=v;return html`<rect key=${nm} x=${X(i)-bw/2} y=${Y(acc)} width=${bw} height=${Math.max(0,y0-Y(acc))} fill=${'rgb(var('+c+'))'} stroke="rgb(var(--surface))" strokeWidth="1"/>`})}
          ${over>0&&html`<rect x=${X(i)-bw/2} y=${Y(p.tot)} width=${bw} height=${Y(sal)-Y(p.tot)} fill="rgb(var(--over))" opacity="0.85"/>`}
          <text x=${X(i)} y=${Y(Math.max(p.tot,sal))-6} textAnchor="middle" fontSize="11" fontWeight="700" fill=${over>0?'rgb(var(--lim))':'rgb(var(--fg))'}>${over>0?'+'+f(over)+' €':f(p.tot)}</text>
          <text x=${X(i)} y=${H-9} textAnchor="middle" fontSize="11" fill="rgb(var(--mute))">${MESI[+p.m.slice(5)-1].slice(0,3)}</text></g>`})}
      <line x1=${pl} x2=${W-pr} y1=${Y(0)} y2=${Y(0)} stroke="rgb(var(--mute))"/>
      <line x1=${pl} x2=${W-pr} y1=${Y(sal)} y2=${Y(sal)} stroke="rgb(var(--lim))" strokeWidth="2.5"/>
    </svg>
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-mute mt-1">${segs.map(([nm,c])=>html`<span key=${nm}><i className="inline-block h-2 w-2 rounded-sm mr-1" style=${{background:'rgb(var('+c+'))'}}></i>${nm}</span>`)}<span><i className="inline-block h-2 w-2 rounded-sm mr-1" style=${{background:'rgb(var(--over))'}}></i>Oltre lo stipendio</span><span><i className="inline-block h-[3px] w-3 mr-1 align-middle" style=${{background:'rgb(var(--lim))'}}></i>Stipendio</span></div>
    <p className="mt-2 text-xs text-mute">Colonna = dove vanno i ${f(sal)} €. Se supera la linea rossa non ci stanno tutti i ${f(S.pac)} € di PAC.</p>
  <//>`;
}
function Istogrammi({trend,month,data}){
  return html`<${BarCard} trend=${trend} month=${month} limField="lim" field="fam" title="Spese della famiglia, mese per mese (mutuo incluso)" color="rgb(var(--fam))"/>
    <${BudgetCard} trend=${trend} month=${month} who="marco" data=${data}/>
    <${BudgetCard} trend=${trend} month=${month} who="elisa" data=${data}/>`;
}

const Row=({l,v,sign,sub,strong,tone})=>html`<div className=${'flex items-baseline justify-between gap-3 py-1.5 '+(strong?'border-t border-line mt-1 pt-2.5':'')}><div className="min-w-0"><span className=${strong?'font-semibold':'text-sm'}>${l}</span>${sub&&html`<div className="text-[11px] text-mute">${sub}</div>`}</div><span className=${'tabular-nums whitespace-nowrap '+(strong?'font-display text-xl font-bold ':'text-sm ')+(tone||(sign==='+'?'text-good':''))}>${sign==='-'?'− ':sign==='+'?'+ ':''}${eur0(v)}</span></div>`;

function Mese({data,month,setMonth,months,go,onDemo}){
  const [open,setOpen]=useState({});
  const sws=useMemo(()=>swStatus(data),[data]);
  const c=useMemo(()=>compute(data,month,sws),[data,month,sws]);
  const v=verdict(data,c);const S=data.set;
  const w=useMemo(()=>sprechi(data,sws,month,c),[data,sws,month,c]);
  const has=c.marco.tot+c.elisa.tot+c.famiglia.tot>0;
  const trend=useMemo(()=>months.slice(-6).map(m=>{const x=compute(data,m,sws);const v=verdict(data,x);const mt=r2(S.rata1+S.rata2);return {m,marco:x.marco.tot,elisa:x.elisa.tot,fam:x.famiglia.tot+mt,lim:S.fam*2+x.ticket+mt,sM:v.share+v.owe,sE:v.share-v.owe}}),[data,months,sws]);
  const tmax=Math.max(1,...trend.map(t=>t.marco+t.elisa+t.fam));
  const pend=c.toClarify+c.ask.length;
  const inMonth=(b)=>data.tx.some(t=>t.box===b&&t.date.slice(0,7)===month);
  const steps=[['Conto di Marco',inMonth('marco'),'importa'],['Conto di Elisa',inMonth('elisa'),'importa'],['Conto cointestato',inMonth('famiglia'),'importa'],['Splitwise',data.sw.some(x=>x.date.slice(0,7)===month),'importa'],['Domande da chiarire',pend===0&&has,'controlla',pend]];
  const todo=steps.filter(x=>!x[1]);
  const tog=(k)=>setOpen({...open,[k]:!open[k]});
  const cats=(b)=>Object.entries(c[b].cats).sort((x,y)=>y[1]-x[1]);
  const Det=({b})=>open[b]?html`<div className="mt-1 mb-2 rounded-xl bg-bg p-3 flex flex-col gap-1.5">${cats(b).map(([k,val])=>html`<div key=${k} className="flex justify-between text-sm"><span>${k}</span><span className="tabular-nums text-mute">${eur0(val)}</span></div>`)}${cats(b).length===0&&html`<div className="text-sm text-mute">Nessuna spesa.</div>`}</div>`:null;
  const Person=({b,sal,mort,left,gap,adj})=>html`<${Card} key=${b}>
    <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className=${'h-3 w-3 rounded-full '+BOXES[b].c}></span><span className="font-display text-xl font-bold">${BOXES[b].n}</span></div>
      <span className=${'text-sm font-semibold '+(!inMonth(b)?'text-mute':gap===0?'text-good':left>=sal*0.2?'text-warn':'text-bad')}>${!inMonth(b)?'Dati incompleti':gap===0?'PAC raggiunto':'Mancano '+eur0(gap)+' al PAC'}</span></div>
    <div className="mt-3 text-[11px] uppercase tracking-[.08em] text-mute font-semibold">Entra</div>
    <${Row} l="Stipendio" v=${sal} sign="+"/>
    ${adj>0&&html`<${Row} l="Buoni pasto restituiti da Marco" v=${adj} sign="+" sub="metà dei buoni pasto messi in famiglia"/>`}
    <div className="mt-2 text-[11px] uppercase tracking-[.08em] text-mute font-semibold">Esce</div>
    <${Row} l="Versato alla famiglia" v=${S.fam} sign="-" sub="conto comune"/>
    <${Row} l="Mutuo" v=${mort} sign="-"/>
    <button onClick=${()=>tog(b)} className="w-full text-left"><${Row} l=${'Spese personali '+(open[b]?'▴':'▾')} v=${c[b].tot} sign="-" sub=${inMonth(b)?'tocca per vedere il dettaglio':'conto non ancora caricato'}/></button>
    <${Det} b=${b}/>
    <${Row} l="Metà del buco della famiglia" v=${v.share} sign="-" sub=${v.deficit>0?'spese oltre i versamenti':'nessun buco questo mese'}/>
    ${adj<0&&html`<${Row} l="Buoni pasto restituiti a Elisa" v=${-adj} sign="-" sub="metà dei buoni pasto di Elisa"/>`}
    <${Row} l="Resta" v=${left} strong=${true} tone=${left>=S.pac?'text-good':left>=sal*0.2?'text-warn':'text-bad'}/>
    <div className="mt-2"><${Bar} v=${Math.max(0,left)} max=${S.pac} color=${left>=S.pac?'bg-good':left>=sal*0.2?'bg-warn':'bg-bad'}/></div>
    <div className="text-xs text-mute mt-1.5">${gap===0?'Sopra i '+eur0(S.pac)+' di PAC di '+eur0(left-S.pac)+'.':'Per il PAC di '+eur0(S.pac)+' servono ancora '+eur0(gap)+'.'} Il minimo del 20% è ${eur0(sal*0.2)}.</div>
  <//>`;
  return html`<div className="flex flex-col gap-4">
    <div className="flex items-center justify-between">
      <button aria-label="Mese precedente" onClick=${()=>setMonth(shiftMonth(month,-1))} className="min-h-[48px] min-w-[48px] rounded-xl border border-line bg-surface text-xl">‹</button>
      <div className="font-display text-xl font-bold">${monthLabel(month)}</div>
      <button aria-label="Mese successivo" onClick=${()=>setMonth(shiftMonth(month,1))} className="min-h-[48px] min-w-[48px] rounded-xl border border-line bg-surface text-xl">›</button>
    </div>
    <button onClick=${()=>go('home')} className="-mt-2 self-center min-h-[36px] rounded-full bg-line/60 px-4 text-xs font-semibold text-mute">Vedi tutti i mesi insieme</button>
    ${!has&&html`<${Card} className="text-center py-8"><div className="font-semibold">Nessuna spesa in questo mese</div><p className="text-mute text-sm mt-1">Carica gli estratti conto per vedere il rendiconto.</p><div className="mt-4 flex flex-col gap-2"><${Btn} onClick=${()=>go('importa')}>Carica i file<//>${HAS_DEMO&&html`<${Btn} id="demo" kind="ghost" onClick=${onDemo}>Prova con ottobre e novembre 2026<//>`}</div><//>`}
    <${PieCard} c=${c} month=${month}/>
    <${Istogrammi} trend=${trend} month=${month} data=${data}/>
    ${has&&html`<${Card}>
      <${Label}>Quanto manca al PAC di ${eur0(S.pac)} a testa<//>
      <div className="mt-3 grid grid-cols-2 gap-3">${[['Marco','marco',v.gapM,v.m],['Elisa','elisa',v.gapE,v.e]].map(([n,b,gap,left])=>html`<div key=${n} className=${'rounded-xl p-3 '+(!inMonth(b)?'bg-line/40':gap===0?'bg-good/10':'bg-bad/10')}>
        <div className="flex items-center gap-1.5 text-sm"><span className=${'h-2.5 w-2.5 rounded-full '+BOXES[b].c}></span>${n}</div>
        <div className=${'font-display text-[28px] leading-none font-bold mt-2 tabular-nums '+(!inMonth(b)?'text-mute':gap===0?'text-good':'text-bad')}>${!inMonth(b)?'?':gap===0?'✓':eur0(gap)}</div>
        <div className="text-xs text-mute mt-1.5">${!inMonth(b)?'carica il suo conto personale':gap===0?'PAC fatto, resta '+eur0(left):'ti restano '+eur0(left)}</div></div>`)}</div>
      ${pend>0&&html`<button onClick=${()=>go('controlla')} className="mt-3 w-full text-left text-xs text-warn font-semibold min-h-[40px]">Provvisorio: ${pend} ${pend===1?'domanda aperta':'domande aperte'} (${eur0(c.unc)} non ancora contati). Rispondi ›</button>`}<//>`}
    ${has&&todo.length>0&&html`<${Card}><${Label}>Per chiudere il mese<//>
      <div className="mt-2 flex flex-col">${steps.map(([l,ok,tab,n])=>html`<button key=${l} onClick=${()=>go(tab)} className="flex min-h-[48px] items-center gap-3 text-left border-b border-line last:border-0"><span className=${'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold '+(ok?'bg-good text-accent-fg':'bg-warn/20 text-warn')}>${ok?'✓':(n||'!')}</span><span className=${ok?'text-mute':'font-semibold'}>${l}${n?' ('+n+')':(ok?'':': da caricare')}</span><span className="ml-auto text-mute">›</span></button>`)}</div><//>`}
    ${has&&html`<${Person} b="marco" sal=${S.salMarco} mort=${S.mortMarco} left=${v.m} gap=${v.gapM} adj=${-v.owe}/>`}
    ${has&&html`<${Person} b="elisa" sal=${S.salElisa} mort=${S.mortElisa} left=${v.e} gap=${v.gapE} adj=${v.owe}/>`}
    ${has&&html`<${Card}>
      <div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-fam"></span><span className="font-display text-xl font-bold">Famiglia</span></div>
      <span className=${'text-sm font-semibold '+(v.deficit>0?'text-bad':'text-good')}>${v.deficit>0?'Mancano '+eur0(v.deficit):'Avanzano '+eur0(-v.deficit)}</span></div>
      <div className="mt-3 text-[11px] uppercase tracking-[.08em] text-mute font-semibold">Entra</div>
      <${Row} l="Versamento di Marco" v=${S.fam} sign="+"/><${Row} l="Versamento di Elisa" v=${S.fam} sign="+"/>
      ${c.ticket>0&&html`<${Row} l="Buoni pasto di Elisa" v=${c.ticket} sign="+" sub="extra oltre ai suoi versamenti"/>`}
      <div className="mt-2 text-[11px] uppercase tracking-[.08em] text-mute font-semibold">Esce</div>
      <button onClick=${()=>tog('famiglia')} className="w-full text-left"><${Row} l=${'Spese di famiglia '+(open.famiglia?'▴':'▾')} v=${c.famiglia.tot} sign="-" sub=${'conto comune e Splitwise · tocca per il dettaglio'}/></button>
      <${Det} b="famiglia"/>
      ${c.cash>0&&html`<div className="text-[11px] text-mute -mt-1 mb-1">${eur0(c.cash)} sono spese da Splitwise pagate in contanti o fuori dal conto comune.</div>`}
      <${Row} l=${v.deficit>0?'Manca':'Avanza'} v=${Math.abs(v.deficit)} strong=${true} tone=${v.deficit>0?'text-bad':'text-good'}/>
      <div className="text-xs text-mute mt-1">${v.deficit>0?'Si divide a metà: '+eur0(v.deficit/2)+' a testa, tolti dal risparmio di ognuno.':'Il conto comune chiude in positivo.'}</div>
    <//>`}
    ${has&&html`<${Card}>
      <${Label}>Dove sono gli sprechi<//>
      <p className="text-sm text-mute mt-1">Sono le spese che puoi ridurre senza toccare casa, cibo e figli.</p>
      <div className="mt-3 flex flex-col gap-2">${w.disc.length===0?html`<div className="text-sm text-mute">Niente di rilevante questo mese.</div>`:w.disc.map(([k,val])=>html`<div key=${k}><div className="flex justify-between text-sm"><span>${k}</span><span className="tabular-nums">${eur0(val)}</span></div><div className="mt-1"><${Bar} v=${val} max=${w.disc[0][1]} color="bg-warn"/></div></div>`)}</div>
      ${w.discTot>0&&html`<div className="mt-3 rounded-xl bg-warn/10 p-3 text-sm"><b>${eur0(w.discTot)}</b> di spese discrezionali. Tagliandone il 30% recuperate <b>${eur0(w.discTot*0.3)}</b> al mese${(v.gapM+v.gapE)>0?', contro i '+eur0(v.gapM+v.gapE)+' che mancano al PAC.':'.'}</div>`}
      ${w.up.length>0&&html`<div className="mt-4"><${Label}>Salite rispetto al mese scorso<//>${w.up.map(([k,cur,pr])=>html`<div key=${k} className="flex justify-between text-sm mt-1.5"><span>${k}</span><span className="tabular-nums text-bad">${eur0(pr)} → ${eur0(cur)}</span></div>`)}</div>`}
      ${w.big.length>0&&html`<div className="mt-4"><${Label}>Le tre spese singole più alte<//>${w.big.map(x=>html`<div key=${x.d+x.date+x.v} className="flex justify-between gap-2 text-sm mt-1.5"><span className="min-w-0 truncate">${x.d}</span><span className="tabular-nums">${eur0(x.v)}</span></div>`)}</div>`}
      ${w.annual.length>0&&html`<div className="mt-4 text-xs text-mute">Spese annuali, non sono sprechi (${w.annual.map(([k,x])=>k+' '+eur0(x)).join(', ')}): conviene accantonarne un dodicesimo ogni mese.</div>`}
    <//>`}
  </div>`;
}

function HomeTot({data,months,go,onDemo}){
  const sws=useMemo(()=>swStatus(data),[data]);
  const all=useMemo(()=>months.map(m=>({m,c:compute(data,m,sws)})),[data,months,sws]);
  const agg=useMemo(()=>{const a={marco:{cats:{}},elisa:{cats:{}},famiglia:{cats:{}}};all.forEach(({c})=>['famiglia'].forEach(b=>Object.entries(c[b].cats).forEach(([k,v])=>{a[b].cats[k]=(a[b].cats[k]||0)+v})));return a},[all]);
  const trend=all.map(({m,c})=>({m,marco:c.marco.tot,elisa:c.elisa.tot,fam:c.famiglia.tot+r2(data.set.rata1+data.set.rata2),lim:data.set.fam*2+c.ticket+r2(data.set.rata1+data.set.rata2),sM:verdict(data,c).share+verdict(data,c).owe,sE:verdict(data,c).share-verdict(data,c).owe}));
  const has=months.length>0;
  const span=has?(months.length===1?monthLabel(months[0]):MESI[+months[0].slice(5)-1]+' '+months[0].slice(0,4)+' – '+MESI[+months[months.length-1].slice(5)-1]+' '+months[months.length-1].slice(0,4)):'';
  return html`<div className="flex flex-col gap-4">
    <button onClick=${()=>go('mese')} className="self-start min-h-[36px] rounded-full bg-line/60 px-4 text-xs font-semibold text-mute">← Torna al mese</button>
    <div><div className="font-display text-2xl font-bold">Riepilogo</div><p className="text-sm text-mute">${has?'Tutti i mesi insieme: '+span+'. Torna al mese per il dettaglio.':'Ancora nessun dato.'}</p></div>
    ${!has&&html`<${Card} className="text-center py-8"><div className="font-semibold">Nessuna spesa caricata</div><div className="mt-4 flex flex-col gap-2"><${Btn} onClick=${()=>go('importa')}>Carica i file<//>${HAS_DEMO&&html`<${Btn} id="demo" kind="ghost" onClick=${onDemo}>Prova con ottobre e novembre 2026<//>`}</div><//>`}
    <${PieCard} c=${agg} title=${has?'Come spende la famiglia · tutti i mesi':null} month=${months[months.length-1]||'2026-12'}/>
    <${Istogrammi} trend=${trend} month=${null} data=${data}/>
  </div>`;
}

function Importa({data,setData,flash}){
  const [busy,setBusy]=useState('');const [swText,setSwText]=useState('');const [swOpen,setSwOpen]=useState(false);const [msg,setMsg]=useState('');const [ocr,setOcr]=useState(null);const [ocrWho,setOcrWho]=useState('Marco');const [prog,setProg]=useState(null);
  async function onFile(box,e){
    const f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return;
    setBusy(box);setMsg('');
    try{
      const r=await readFile(f);
      if(!r||!r.rows.length){setMsg('Formato non riconosciuto. Mandami un esempio di questo file e aggiungo il lettore.');}
      else{const res=addTx(data,box,r.rows,r.kind);setData(res.data);setMsg(BOXES[box].n+': '+res.added+' righe nuove'+(res.dup?', '+res.dup+' già presenti':'')+' ('+r.kind+').');}
    }catch(err){setMsg('Errore di lettura: '+(err&&err.message?err.message:err))}
    setBusy('');
  }
  function addSw(){
    const rows=parseSplitwise(swText);
    if(!rows.length){setMsg('Nessuna riga Splitwise riconosciuta. Incolla il testo che ti preparo io.');return}
    const have=new Set(data.sw.map(s=>s.id));const add=rows.filter(r=>!have.has(r.id));
    setData({...data,sw:[...data.sw,...add],imports:{...data.imports,splitwise:{at:new Date().toISOString().slice(0,10),n:add.length}}});
    setMsg('Splitwise: '+add.length+' righe nuove'+(rows.length-add.length?', '+(rows.length-add.length)+' già presenti':'')+'.');setSwText('');
  }
  async function onShots(e){
    const fs=[...(e.target.files||[])];e.target.value='';if(!fs.length)return;
    setMsg('');setProg(0);
    try{const rows=await ocrFiles(fs,ocrWho,setProg);
      if(!rows.length)setMsg('Non ho riconosciuto righe in questo screenshot. Prova con lo screenshot della lista spese del gruppo, a schermo intero.');
      else{const sw0=new Set(data.sw.map(x=>x.id));setOcr(rows.map((r,i)=>({...r,i,cat:r.cat==='Ticket'?'Ticket':categorize(r.desc,-r.total,'',data.rules),dup:sw0.has('sw|'+r.date+'|'+r.desc+'|'+r.total)})))}
    }catch(err){setMsg('Lettura screenshot non riuscita: '+(err&&err.message?err.message:err))}
    setProg(null)}
  const upd=(i,k,v)=>setOcr(ocr.map(r=>r.i===i?{...r,[k]:v}:r));
  function addOcr(){
    const rows=ocr.filter(r=>r.keep!==false&&!r.dup);
    const q=(v)=>'"'+String(v).replace(/"/g,'""')+'"';
    const csv=rows.map(r=>[r.date,q(r.desc),q(r.cat),q(r.payer),String(r.total),String(r.quota)].join(',')).join('\n');
    const add=parseSplitwise(csv);const have=new Set(data.sw.map(s=>s.id));const nw=add.filter(r=>!have.has(r.id));
    setData({...data,sw:[...data.sw,...nw],imports:{...data.imports,splitwise:{at:new Date().toISOString().slice(0,10),n:nw.length}}});
    setMsg('Splitwise: '+nw.length+' righe nuove.');setOcr(null)}
  const Box=({b})=>{const im=data.imports[b];return html`<${Card}>
    <div className="flex items-center gap-2"><span className=${'h-3 w-3 rounded-full '+BOXES[b].c}></span><span className="font-semibold text-lg">${BOXES[b].n}</span></div>
    <div className="text-sm text-mute">${BOXES[b].sub}${b==='famiglia'?' (ING)':''}</div>
    <div className="text-xs text-mute mt-1">${im?'Ultimo import '+im.at+': '+im.n+' righe'+(im.from?' dal '+im.from+' al '+im.to:''):'Nessun file importato'}</div>
    <label className=${'mt-3 flex min-h-[52px] items-center justify-center rounded-xl bg-fg text-bg font-semibold cursor-pointer '+(busy===b?'opacity-60':'')}>
      ${busy===b?'Lettura…':'Scegli il file'}<input id=${'file-'+b} type="file" accept=".xlsx,.xls,.csv,.pdf" className="sr-only" onChange=${(e)=>onFile(b,e)}/></label><//>`};
  return html`<div className="flex flex-col gap-4">
    <div><div className="font-display text-2xl font-bold">Carica i file</div><p className="text-sm text-mute">Tocca il conto e scegli il suo estratto. Se carichi due volte lo stesso file, nulla si duplica.</p></div>
    ${msg&&html`<div id="msg" className="rounded-xl bg-accent/10 border border-accent/30 p-3 text-sm">${msg}</div>`}
    <${Box} b="marco"/><${Box} b="elisa"/><${Box} b="famiglia"/>
    <${Card}>
      <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-mute"></span><span className="font-semibold text-lg">Splitwise</span></div>
      <p className="text-sm text-mute mt-1">Le spese già nei conti non si contano due volte.</p>
      ${window.Tesseract&&!ocr&&html`<div className="mt-3"><div className="flex items-center gap-2 text-sm"><span className="text-mute">Screenshot di:</span>${['Marco','Elisa'].map(n=>html`<button key=${n} onClick=${()=>setOcrWho(n)} className=${'min-h-[36px] rounded-full px-4 font-semibold '+(ocrWho===n?'bg-fg text-bg':'bg-line/60 text-mute')}>${n}</button>`)}</div>
        <label className=${'mt-2 flex min-h-[52px] items-center justify-center rounded-xl bg-fg text-bg font-semibold cursor-pointer '+(prog!==null?'opacity-60':'')}>${prog!==null?'Lettura… '+Math.round(prog*100)+'%':'Leggi screenshot Splitwise'}<input id="sw-shot" type="file" accept="image/*" multiple className="sr-only" onChange=${onShots}/></label>
        <p className="text-xs text-mute mt-1">La lettura avviene nel telefono: l'immagine non viene inviata a nessuno. Controlla le righe prima di salvare.</p></div>`}
      ${ocr&&html`<div className="mt-3"><div className="text-sm font-semibold">Controlla ${ocr.length} righe</div>
        <div className="mt-2 flex flex-col gap-2">${ocr.map(r=>html`<div key=${r.i} className=${'rounded-xl border border-line p-2 text-sm '+(r.dup?'opacity-50':'')}>
          <div className="flex gap-2"><input value=${r.date} onChange=${e=>upd(r.i,'date',e.target.value)} className="w-[110px] rounded-lg border border-line bg-bg px-2 min-h-[40px]"/><input value=${r.desc} onChange=${e=>upd(r.i,'desc',e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 min-h-[40px]"/></div>
          <div className="mt-1 flex gap-2"><select value=${r.cat} onChange=${e=>upd(r.i,'cat',e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-1 min-h-[40px]">${[...new Set([r.cat,...CATS])].map(c=>html`<option key=${c} value=${c}>${c}</option>`)}</select>
            <select value=${r.payer} onChange=${e=>upd(r.i,'payer',e.target.value)} className="w-[84px] rounded-lg border border-line bg-bg px-1 min-h-[40px]"><option>Marco</option><option>Elisa</option></select></div>
          <div className="mt-1 flex items-center gap-2"><label className="flex items-center gap-1 text-xs text-mute">Totale<input inputMode="decimal" value=${r.total} onChange=${e=>upd(r.i,'total',toNum(e.target.value)??0)} className="w-[80px] rounded-lg border border-line bg-bg px-2 min-h-[40px] text-fg"/></label><label className="flex items-center gap-1 text-xs text-mute">Quota<input inputMode="decimal" value=${r.quota} onChange=${e=>upd(r.i,'quota',toNum(e.target.value)??0)} className="w-[80px] rounded-lg border border-line bg-bg px-2 min-h-[40px] text-fg"/></label>
            ${r.dup?html`<span className="ml-auto text-xs text-mute">già presente</span>`:html`<button onClick=${()=>upd(r.i,'keep',r.keep===false)} className=${'ml-auto min-h-[36px] rounded-full px-3 text-xs font-semibold '+(r.keep===false?'bg-line text-mute':'bg-good/15 text-good')}>${r.keep===false?'Escluso':'Incluso'}</button>`}</div></div>`)}</div>
        <div className="mt-3 flex gap-2"><button onClick=${addOcr} className="min-h-[48px] flex-1 rounded-xl bg-fg text-bg font-semibold">Aggiungi le righe incluse</button><button onClick=${()=>setOcr(null)} className="min-h-[48px] rounded-xl border border-line px-4 font-semibold">Annulla</button></div></div>`}
      ${!swOpen&&!ocr&&html`<button id="sw-open" onClick=${()=>setSwOpen(true)} className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-xl bg-fg text-bg font-semibold">Incolla testo Splitwise</button>`}
      ${swOpen&&html`<div><p className="text-xs text-mute mt-2">Formato: data, descrizione, categoria, pagato da, totale, quota.</p>
      <textarea id="sw-text" rows="5" value=${swText} onChange=${e=>setSwText(e.target.value)} placeholder="2026-11-23,Riscaldamento,Casa,Elisa,181.05,90.52" className="mt-2 w-full rounded-xl border border-line bg-bg p-3 text-sm font-mono outline-none focus:border-accent"></textarea>
      <div className="mt-3 flex gap-2"><button id="sw-add" disabled=${!swText.trim()} onClick=${addSw} className="min-h-[48px] flex-1 rounded-xl bg-fg text-bg font-semibold disabled:opacity-40">Aggiungi righe Splitwise</button><button onClick=${()=>setSwOpen(false)} className="min-h-[48px] rounded-xl border border-line px-4 font-semibold">Chiudi</button></div></div>`}
      ${data.imports.splitwise&&html`<div className="text-xs text-mute mt-2">Ultimo import ${data.imports.splitwise.at}: ${data.imports.splitwise.n} righe. Totale in archivio: ${data.sw.length}.</div>`}
    <//>
  </div>`;
}

function Controlla({data,setData}){
  const [skip,setSkip]=useState(0);const [showCash,setShowCash]=useState(false);
  const sws=useMemo(()=>swStatus(data),[data]);
  const groups=useMemo(()=>{const g={};data.tx.filter(t=>t.cat==='Da chiarire').forEach(t=>{const k=ruleKey(t.desc)||t.desc;(g[k]=g[k]||{type:'g',k,n:0,sum:0,sample:t.desc,box:t.box,items:[]});g[k].n++;g[k].sum+=t.amount;if(g[k].items.length<3)g[k].items.push(t)});return Object.values(g).sort((a,b)=>Math.abs(b.sum)-Math.abs(a.sum))},[data]);
  const ask=data.sw.filter(s=>sws[s.id].status==='ask').map(s=>({type:'s',s}));
  const cash=data.sw.filter(s=>sws[s.id].status==='cash');
  const items=[...ask,...groups];const cur=items.length?items[skip%items.length]:null;
  function setCat(g,cat){
    const rules=[{k:g.k,cat},...data.rules.filter(r=>r.k!==g.k)];
    const tx=data.tx.map(t=>(t.cat==='Da chiarire'&&norm(t.desc).includes(g.k))?{...t,cat}:t);
    setData({...data,rules,tx});
  }
  const setOv=(id,v)=>setData({...data,over:{...data.over,[id]:v}});
  const setSame=(x)=>{const b=sws[x.id].cands[0];const fix=b&&(b.cat==='Tasse e PA'||b.cat==='Da chiarire')&&x.cat&&x.cat!=='Da chiarire';setData({...data,over:{...data.over,[x.id]:'same'},tx:fix?data.tx.map(t=>t.id===b.id?{...t,cat:x.cat}:t):data.tx})};
  const QUICK=['Spesa alimentare','Ristoranti e uscite','Salute','Abbigliamento','Acquisti online','Casa'];
  const clean=(d)=>d.replace(/RIF:\S+/g,'').replace(/\s+/g,' ').trim();
  const total=items.length;const pos=total?(skip%total)+1:0;
  return html`<div className="flex flex-col gap-4">
    <div><div className="font-display text-2xl font-bold">Domande</div><p className="text-sm text-mute">${total?'Rispondi una volta sola: la pagina ricorda la risposta per i mesi dopo.':'Nessuna domanda aperta.'}</p></div>
    ${total>0&&html`<div><div className="flex justify-between text-xs text-mute mb-1.5"><span>Domanda ${pos} di ${total}</span><span>${total} da chiarire</span></div><${Bar} v=${pos} max=${total}/></div>`}
    ${!total&&html`<${Card} className="text-center py-8"><div className="font-semibold text-good">Tutto chiarito</div><p className="text-sm text-mute mt-1">I totali del mese sono completi.</p><//>`}
    ${cur&&cur.type==='s'&&html`<${Card} key=${cur.s.id} className="flex flex-col gap-3">
      <${Label}>Spesa di Splitwise<//>
      <div className="flex justify-between gap-2"><div className="min-w-0"><div className="font-display text-xl font-bold">${cur.s.desc}</div><div className="text-xs text-mute">${cur.s.date} · pagata da ${cur.s.payer}</div></div><div className="font-display text-xl font-bold tabular-nums">${eur(cur.s.total)}</div></div>
      <div className="rounded-xl bg-bg p-3 text-sm"><div className="text-xs text-mute mb-1">Nei conti ho trovato una riga quasi uguale:</div>${sws[cur.s.id].cands.slice(0,3).map(t=>html`<div key=${t.id} className="flex justify-between gap-2"><span className="truncate">${t.date} · ${t.desc.slice(0,22)}</span><span className="tabular-nums">${eur(-t.amount)}</span></div>`)}</div>
      <p className="text-sm font-semibold">È la stessa spesa?</p>
      <div className="grid grid-cols-1 gap-2"><${Btn} onClick=${()=>setSame(cur.s)}>Sì, è già nel conto<//><${Btn} kind="ghost" onClick=${()=>setOv(cur.s.id,'different')}>No, è un’altra spesa: contala<//></div><//>`}
    ${cur&&cur.type==='g'&&html`<${Card} key=${cur.k} className="flex flex-col gap-3">
      <${Label}>${BOXES[cur.box].n} · ${cur.n} ${cur.n===1?'movimento':'movimenti'}<//>
      <div className="flex justify-between gap-2"><div className="min-w-0 font-display text-xl font-bold break-words">${clean(cur.sample).slice(0,40)}</div><div className=${'font-display text-xl font-bold tabular-nums '+(cur.sum>0?'text-good':'')}>${eur(cur.sum)}</div></div>
      <div className="rounded-xl bg-bg p-3 text-sm">${cur.items.map(t=>html`<div key=${t.id} className="flex justify-between gap-2"><span className="text-mute">${t.date}</span><span className="tabular-nums">${eur(t.amount)}</span></div>`)}</div>
      <p className="text-sm font-semibold">Che cos’è?</p>
      <div className="grid grid-cols-2 gap-2">
        ${(cur.sum>0?['Entrata','Trasferimento']:QUICK).map(k=>html`<${Btn} key=${k} kind="ghost" onClick=${()=>setCat(cur,k)} className="!text-fg text-sm">${k}<//>`)}
      </div>
      ${cur.sum<0&&html`<${Btn} onClick=${()=>setCat(cur,'Trasferimento')}>Non è una spesa (giroconto, bonifico a Elisa, ricarica)<//>`}
      <select aria-label="Altre categorie" defaultValue="" onChange=${e=>e.target.value&&setCat(cur,e.target.value)} className="min-h-[48px] rounded-xl border border-line bg-bg px-3 text-base"><option value="" disabled>Altre categorie…</option>${CATS.map(c=>html`<option key=${c} value=${c}>${c}</option>`)}</select><//>`}
    ${total>1&&html`<button onClick=${()=>setSkip(skip+1)} className="min-h-[48px] text-sm font-semibold text-mute">Salta, rispondo dopo</button>`}
    ${cash.length>0&&html`<${Card} className="!p-0 overflow-hidden"><button onClick=${()=>setShowCash(!showCash)} className="flex w-full min-h-[56px] items-center justify-between gap-2 p-4 text-left"><span><span className="font-semibold">Spese Splitwise in contanti</span><span className="block text-xs text-mute">${cash.length} voci non trovate nei conti, contate come spese</span></span><span className="text-mute">${showCash?'▴':'▾'}</span></button>
      ${showCash&&html`<div className="divide-y divide-line border-t border-line">${cash.map(s=>html`<div key=${s.id} className="flex items-center justify-between gap-2 p-3"><div className="min-w-0"><div className="text-sm font-semibold truncate">${s.desc}</div><div className="text-xs text-mute">${s.date} · ${s.payer}</div></div><div className="flex items-center gap-2"><span className="tabular-nums text-sm">${eur(s.total)}</span><button onClick=${()=>setOv(s.id,'ignore')} className="min-h-[40px] rounded-lg border border-line px-2 text-xs text-mute">Non contare</button></div></div>`)}</div>`}<//>`}
  </div>`;
}

function Altro({data,setData,vault,onReset,flash}){
  const cx=React.useContext(CloudCtx);const S=data.set;const [txt,setTxt]=useState('');const [imp,setImp]=useState('');const [ipw,setIpw]=useState('');const [note,setNote]=useState('');const [conf,setConf]=useState(false);
  const num=(k)=>html`<input id=${'s-'+k} inputMode="decimal" value=${S[k]} onChange=${e=>{const v=parseFloat(String(e.target.value).replace(',','.'));{const ns={...S,[k]:isNaN(v)?0:v};if(k==='rata1'||k==='rata2'||k==='mortElisa')ns.mortMarco=r2((ns.rata1||0)+(ns.rata2||0)-(ns.mortElisa||0));setData({...data,set:ns})}}} className="w-28 min-h-[44px] rounded-xl border border-line bg-bg px-3 text-right tabular-nums outline-none focus:border-accent"/>`;
  const row=(l,k)=>html`<div className="flex items-center justify-between gap-3"><label htmlFor=${'s-'+k} className="text-sm">${l}</label>${num(k)}</div>`;
  async function restore(){
    try{const t=imp.trim();const d=t.startsWith('{"v":1')?(await unseal(t,ipw)).data:JSON.parse(t);setData({...EMPTY,...d,set:{...EMPTY.set,...d.set}});setNote('Backup ripristinato.');setImp('');setIpw('')}catch(e){setNote('Backup non valido o password sbagliata.')}
  }
  return html`<div className="flex flex-col gap-4">
    <div className="font-display text-2xl font-bold">Impostazioni</div>
    <${Card} className="flex flex-col gap-3"><${Label}>Stipendi e quote mensili<//>
      ${row('Stipendio Marco (netto)','salMarco')}${row('Stipendio Elisa (netto)','salElisa')}${row('Versamento a testa nel conto comune','fam')}${row('Rata mutuo 1','rata1')}${row('Rata mutuo 2','rata2')}${row('Quota mutuo che rimborsa Elisa','mortElisa')}${row('Buoni pasto medi al mese','ticketPrev')}${row('PAC a testa','pac')}
      <p className="text-xs text-mute">Il mutuo e i trasferimenti verso conti propri o broker non contano come spese. Il resto del mese va nei box.</p><//>
    <${Card} className="flex flex-col gap-3"><${Label}>Nomi sui bonifici<//>
      <p className="text-xs text-mute">Servono per riconoscere i versamenti di ciascuno sul conto cointestato quando carichi l'estratto vero. Scrivi il nome come appare nell'estratto ${cx.cloud?'(si sincronizza tra i vostri telefoni).':'(resta solo su questo telefono).'}</p>
      ${[['Nome di Marco (M)','nomeM'],['Nome di Elisa (F)','nomeF']].map(([l,k])=>html`<label key=${k} className="flex flex-col gap-1 text-sm">${l}<input value=${data.set[k]||''} onChange=${e=>setData({...data,set:{...data.set,[k]:e.target.value}})} placeholder="COGNOME NOME" className="min-h-[48px] rounded-xl border border-line bg-bg px-3 text-base"/></label>`)}<//>
    <${Card}><${Label}>Regole imparate (${data.rules.length})<//>
      <div className="mt-2 flex flex-col gap-1">${data.rules.length===0?html`<p className="text-sm text-mute">Ancora nessuna. Nascono quando categorizzi una voce in “Da controllare”.</p>`:data.rules.map(r=>html`<div key=${r.k} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate">${r.k} → <b>${r.cat}</b></span><button aria-label=${'Elimina regola '+r.k} onClick=${()=>setData({...data,rules:data.rules.filter(x=>x.k!==r.k)})} className="min-h-[40px] min-w-[40px] text-mute">✕</button></div>`)}</div><//>
    <${Card} className="flex flex-col gap-3"><${Label}>Backup<//>
      <p className="text-sm text-mute">Copia il testo e salvalo dove vuoi (note, email a te stesso). Per ora non è protetto da password: tienilo privato.</p>
      <div className="grid grid-cols-2 gap-2"><${Btn} onClick=${()=>{const d=new Date().toISOString().slice(0,10);setNote(download('conti-di-casa-'+d+'.json',vault||JSON.stringify(data))?'Backup scaricato.':'Download non disponibile: usa "Mostra backup".')}}>Scarica backup<//>
      <${Btn} kind="ghost" onClick=${()=>{const q=(v)=>'"'+String(v??'').replace(/"/g,'""')+'"';const L=['data;descrizione;importo;categoria;conto'].concat(data.tx.slice().sort((a,b)=>a.date<b.date?-1:1).map(t=>[t.date,q(t.desc),String(t.amount).replace('.',','),q(t.cat),t.box].join(';')));setNote(download('movimenti-'+new Date().toISOString().slice(0,10)+'.csv','\ufeff'+L.join('\n'),'text/csv')?'CSV scaricato.':'Download non disponibile qui.')}}>Scarica CSV<//></div>
      <${Btn} kind="ghost" onClick=${()=>{setTxt(vault||'');setNote('')}}>Mostra backup<//>
      ${txt&&html`<textarea id="bk" readOnly rows="4" value=${txt} onFocus=${e=>e.target.select()} className="w-full rounded-xl border border-line bg-bg p-3 text-xs font-mono"></textarea>`}
      ${txt&&html`<${Btn} onClick=${async()=>{try{await navigator.clipboard.writeText(txt);setNote('Copiato.')}catch(e){setNote('Seleziona il testo e copialo a mano.')}}}>Copia<//>`}
      <div className="h-px bg-line"></div>
      <p className="text-sm text-mute">Ripristina da un backup:</p>
      <textarea id="imp" rows="3" value=${imp} onChange=${e=>setImp(e.target.value)} placeholder="Incolla qui il backup" className="w-full rounded-xl border border-line bg-bg p-3 text-xs font-mono"></textarea>
      <input id="ipw" type="password" value=${ipw} onChange=${e=>setIpw(e.target.value)} placeholder="Password del backup (solo se cifrato)" className="min-h-[48px] rounded-xl border border-line bg-bg px-3"/>
      <${Btn} kind="ghost" disabled=${!imp.trim()} onClick=${restore}>Ripristina<//>
      ${note&&html`<div className="text-sm text-mute">${note}</div>`}<//>
    ${HAS_DEMO&&html`<${Card} className="flex flex-col gap-2"><${Label}>Dati di prova<//>
      <p className="text-sm text-mute">Carica ottobre e novembre 2026 (conti e Splitwise, senza nomi né IBAN) per vedere come funziona.</p>
      <${Btn} kind="ghost" onClick=${()=>{setData(loadDemo(data));setNote('Dati di prova caricati: guarda la scheda Mese.')}}>Carica ott–nov 2026<//><//>`}
    ${cx.cloud?html`<${Card} className="flex flex-col gap-2"><${Label}>Condivisione tra telefoni<//>
      <p className="text-sm">Account: <b>${cx.user}</b></p>
      <p className="text-sm text-mute">${{ok:'Sincronizzato.',busy:'Sincronizzazione in corso…',err:'Errore di sincronizzazione: riprova.',off:'Sei offline: le modifiche partono appena torna la rete.'}[cx.sync]}</p>
      <div className="grid grid-cols-2 gap-2"><${Btn} onClick=${cx.syncNow}>Sincronizza ora<//><${Btn} kind="ghost" onClick=${cx.logout}>Esci<//></div><div className="text-[11px] text-mute">Versione 15 dic · lettore Postepay</div><//>`:html`<${Card} className="flex flex-col gap-2"><${Label}>Condivisione tra telefoni<//>
      <p className="text-sm text-mute">In questa anteprima i dati stanno solo su questo telefono. La sincronizzazione e il login a due si attivano nel sito pubblicato.</p><//>`}
    ${!cx.cloud&&html`    <${Card} className="flex flex-col gap-2"><${Label}>Zona pericolosa<//>
      ${!conf?html`<${Btn} kind="ghost" onClick=${()=>setConf(true)}>Cancella tutti i dati<//>`:html`<p className="text-sm text-bad">Cancella conti, regole e password da questo telefono. Non si annulla.</p><div className="grid grid-cols-2 gap-2"><${Btn} kind="ghost" onClick=${()=>setConf(false)}>Annulla<//><${Btn} onClick=${onReset} className="!bg-bad">Cancella tutto<//></div>`}<//>`}
  </div>`;
}


const Ico=({d,s=22})=>html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d=${d}/></svg>`;
const IC={sync:'M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z',home:'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',budget:'M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99h-8.97z',mov:'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',ric:'M12 6v3l4-4-4-4v3c-4.42 0-8 3.58-8 8 0 1.57.46 3.03 1.24 4.26L6.7 14.8A5.87 5.87 0 0 1 6 12c0-3.31 2.69-6 6-6zm6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8 0 3.31-2.69 6-6 6v-3l-4 4 4 4v-3c4.42 0 8-3.58 8-8 0-1.57-.46-3.03-1.24-4.26z',altro:'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',add:'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',bell:'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',cal:'M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10z'};
const CATCOL={'Spesa alimentare':'--c6','Ristoranti e uscite':'--c3','Utenze':'--c5','Casa':'--c2','Abbonamenti e telefono':'--c1','Mutuo':'--c2'};
const MonthNav=({month,setMonth})=>html`<div className="flex items-center justify-between">
  <button aria-label="Mese precedente" onClick=${()=>setMonth(shiftMonth(month,-1))} className="min-h-[48px] min-w-[48px] rounded-full bg-surface shadow-sm"><${Ico} d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></button>
  <div className="font-display text-xl font-bold">${monthLabel(month)}</div>
  <button aria-label="Mese successivo" onClick=${()=>setMonth(shiftMonth(month,1))} className="min-h-[48px] min-w-[48px] rounded-full bg-surface shadow-sm"><${Ico} d="M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z"/></button></div>`;

function Hero({title,sub,segs,limit,limitLabel,rows,inM=true,note}){
  const total=segs.reduce((a,x)=>a+x.v,0);const over=total-limit;const bad=inM&&over>0;
  const mx=Math.max(total,limit)*1.04||1;const pc=(v)=>(v/mx*100)+'%';
  let acc=0;const parts=[];
  segs.forEach(x=>{if(x.v<=0)return;const a=acc,b=acc+x.v;acc=b;
    const ok=Math.max(0,Math.min(b,limit)-a);const ov=Math.max(0,b-Math.max(a,limit));
    if(ok>0)parts.push({k:x.n+'a',l:a,w:ok,c:x.c});if(ov>0&&inM)parts.push({k:x.n+'b',l:Math.max(a,limit),w:ov,c:'--over'});else if(ov>0)parts.push({k:x.n+'b',l:Math.max(a,limit),w:ov,c:x.c})});
  const f=(v)=>v.toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2});
  const badge=!inM?['Dati incompleti','bg-line text-mute']:bad?['+'+f(over)+' € oltre il budget','bg-bad/10 text-bad']:['Restano '+f(-over)+' €','bg-good/10 text-good'];
  return html`<div className="rounded-2xl border border-line bg-surface p-4">
    <div className="flex items-start justify-between gap-2"><div className="text-[11px] uppercase tracking-[.08em] font-semibold text-mute">${title}</div>
      <span className=${'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums '+badge[1]}>${badge[0]}</span></div>
    <div className="mt-2 flex items-baseline gap-2"><span className="font-display text-3xl font-bold tabular-nums">${f(total)} €</span><span className="text-sm text-mute">su ${f(limit)} €</span></div>
    ${bad&&sub&&html`<div className="mt-1 text-xs text-mute">${sub}</div>`}
    <div className="relative mt-5 mb-9">
      <div className="relative h-9 overflow-hidden rounded-xl bg-line/70">${parts.map(x=>html`<div key=${x.k} className="absolute top-0 h-full" style=${{left:pc(x.l),width:pc(x.w),background:'rgb(var('+x.c+'))'}}></div>`)}</div>
      <div className="absolute -top-2 -bottom-2 w-[3px] rounded" style=${{left:'calc('+pc(limit)+' - 1px)',background:'rgb(var(--lim))'}}></div>
      <div className="absolute top-full mt-1 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold" style=${{left:pc(limit),color:'rgb(var(--lim))'}}>${limitLabel} ${f(limit)} €</div></div>
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-mute">${segs.filter(x=>x.v>0).map(x=>html`<span key=${x.n}><i className="inline-block h-2 w-2 rounded-sm mr-1" style=${{background:'rgb(var('+x.c+'))'}}></i>${x.n} ${f(x.v)} €</span>`)}${bad&&html`<span><i className="inline-block h-2 w-2 rounded-sm mr-1" style=${{background:'rgb(var(--over))'}}></i>Oltre il budget</span>`}</div>
    <div className="mt-4 rounded-xl bg-bg px-3 py-1">${rows.map(([l,v,t,strong])=>html`<div key=${l} className=${'flex justify-between gap-3 py-1.5 text-sm '+(strong?'border-t border-line mt-1 pt-2 font-bold':'')}><span>${l}</span><span className=${'tabular-nums '+(t||'')}>${v}</span></div>`)}</div>
    ${note&&html`<div className="mt-2 text-xs text-mute">${note}</div>`}
  </div>`;
}

const sg2=(v)=>(v>0?'+':v<0?'− ':'')+eur(Math.abs(v));
function Budget({data,setData,month,setMonth,months,go}){
  const [who,setWho]=useState('famiglia');
  const sws=useMemo(()=>swStatus(data),[data]);
  const c=useMemo(()=>compute(data,month,sws),[data,month,sws]);
  const v=verdict(data,c);const S=data.set;
  const fam=who==='famiglia';
  const fmt2=(n)=>(n||0).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2});
  const parse2=(x)=>{const v=parseFloat(String(x).replace(/\./g,'').replace(',','.'));return isNaN(v)?0:Math.max(0,Math.round(v*100)/100)};
  const mortTot=r2(S.rata1+S.rata2);
  const GR=[['Spesa alimentare',['Spesa alimentare']],['Utenze, Condominio e Abbonamenti',['Utenze','Condominio','Abbonamenti e telefono']],['Ristoranti e uscite',['Ristoranti e uscite']],['Auto, Carburante e Pedaggi',['Auto e pedaggi','Carburante']],['Figli e Scuola',['Figli','Scuola']],['Abbigliamento e Casa',['Abbigliamento','Casa']]];
  const ANN=['Assicurazioni','Tasse e PA'];
  const tot=c[who].cats;const clean=Object.keys(tot).filter(k=>!NON_SPESA.has(k)&&k!=='Da chiarire');
  const bk=fam?'budG':who==='marco'?'budMarco':'budElisa';const bud=S[bk]||{};
  let rows;
  if(fam){
    const used=new Set([...ANN,...GR.flatMap(g=>g[1])]);
    rows=[...GR.map(([k,cs])=>({k,cats:cs,spent:cs.reduce((a,x)=>a+(tot[x]||0),0),lim:bud[k]||0})),
      {k:'Salute, Regali e Varie',cats:clean.filter(x=>!used.has(x)),spent:clean.filter(x=>!used.has(x)).reduce((a,x)=>a+tot[x],0),lim:bud['Salute, Regali e Varie']||0}];
  }else{
    const keys=[...new Set([...Object.keys(bud),...clean])];
    rows=keys.map(k=>({k,spent:tot[k]||0,lim:bud[k]||0})).sort((x,y)=>y.spent-x.spent);
  }
  const annSpent=fam?ANN.reduce((a,x)=>a+(tot[x]||0),0):0;
  const limSum=rows.reduce((a,x)=>a+x.lim,0)+(fam?mortTot:0);
  const attesi=S.fam*2+mortTot+S.ticketPrev;
  const set=(k,val)=>setData({...data,set:{...S,[bk]:{...bud,[k]:parse2(val)}}});
  const col=(p,l)=>l===0?'bg-accent':p>1?'bg-bad':p>0.8?'bg-warn':'bg-good';
  const inM=data.tx.some(t=>t.box===who&&t.date.slice(0,7)===month);
  const sal=who==='marco'?S.salMarco:S.salElisa;const mort=who==='marco'?S.mortMarco:S.mortElisa;
  const extra=who==='marco'?v.share+v.owe:v.share-v.owe;
  const avail=fam?S.fam*2+c.ticket:Math.max(0,sal-S.fam-mort-S.pac-Math.max(0,extra));
  const spentTot=c[who].tot;const pct=avail?spentTot/avail:(spentTot>0?2:0);
  const left=who==='marco'?v.m:v.e;const gap=who==='marco'?v.gapM:v.gapE;
  return html`<div className="flex flex-col gap-4">
    <${MonthNav} month=${month} setMonth=${setMonth}/>
    <label className="flex items-center gap-3"><span className="text-[11px] uppercase tracking-[.08em] text-mute font-semibold">Budget di</span>
      <select value=${who} onChange=${(e)=>setWho(e.target.value)} aria-label="Scegli il budget" className="min-h-[48px] flex-1 rounded-xl border border-line bg-surface px-3 text-base font-semibold">
        <option value="famiglia">Famiglia</option><option value="marco">Marco</option><option value="elisa">Elisa</option></select></label>
    ${fam?html`<${Hero} title="Budget della famiglia" inM=${true} limit=${S.fam*2+c.ticket+mortTot} limitLabel="Budget"
        sub=${'Avevate '+eur0(S.fam*2+c.ticket+mortTot)+', ne sono usciti '+eur0(spentTot+mortTot)+'. Mancano '+eur0(v.deficit)+': '+eur0(v.share)+' a testa dal risparmio.'}
        segs=${[{n:'Mutuo',v:mortTot,c:'--c3'},{n:'Spese',v:spentTot,c:'--ok'}]}
        rows=${[['Versamenti (550 + 550)',eur0(S.fam*2)],['Mutuo fisso ('+fmt2(S.rata1)+' + '+fmt2(S.rata2)+')',eur0(mortTot)],...(c.ticket>0?[['Buoni pasto di Elisa',eur0(c.ticket)]]:[]),['Budget totale',eur0(S.fam*2+c.ticket+mortTot),'',true],['Uscite: mutuo + spese',eur0(spentTot+mortTot)],[spentTot+mortTot>S.fam*2+c.ticket+mortTot?'Sforamento':'Avanzo',eur0(Math.abs(spentTot-S.fam*2-c.ticket)),spentTot>S.fam*2+c.ticket?'text-bad':'text-good',true]]}/>`
    :html`<${Hero} title=${'Budget di '+BOXES[who].n} inM=${inM} limit=${sal}  limitLabel="Stipendio"
        sub=${'Il PAC da '+eur0(S.pac)+' non ci sta tutto: mancano '+eur0(gap)+'.'}
        segs=${[{n:'Famiglia',v:S.fam,c:'--c1'},{n:'Mutuo',v:mort,c:'--c3'},{n:'Personali',v:spentTot,c:who==='marco'?'--marco':'--elisa'},{n:'Extra famiglia',v:Math.max(0,extra),c:'--mute'},{n:'PAC',v:S.pac,c:'--ok'}]}
        rows=${[['Stipendio',eur0(sal)],['Famiglia fissa',eur0(S.fam)],['Mutuo fisso',eur0(mort)],['PAC da mettere via',eur0(S.pac)],['Resta per spese personali',eur0(sal-S.fam-mort-S.pac),'',true],['Spese personali + extra famiglia',eur0(spentTot+Math.max(0,extra)),spentTot+Math.max(0,extra)>sal-S.fam-mort-S.pac?'text-bad':'text-good'],[spentTot+Math.max(0,extra)>sal-S.fam-mort-S.pac?'Sforamento':'Avanzo',eur0(Math.abs(spentTot+Math.max(0,extra)-(sal-S.fam-mort-S.pac))),spentTot+Math.max(0,extra)>sal-S.fam-mort-S.pac?'text-bad':'text-good',true]]}
        note=${extra>0?'Extra famiglia = la tua metà dello sforamento della famiglia ('+eur0(extra)+').':null}/>`}
    ${!fam&&html`<${Card}><${Label}>PAC da ${eur0(S.pac)}<//>
      <div className="mt-2 flex justify-between text-sm"><span>${BOXES[who].n}</span><span className="tabular-nums text-mute">${eur0(Math.max(0,left))} / ${eur0(S.pac)}</span></div>
      <div className="mt-1.5"><${Bar} v=${Math.max(0,left)} max=${S.pac} color=${gap===0?'bg-good':'bg-bad'}/></div>
      <div className=${'text-xs mt-1 '+(!inM?'text-mute':gap===0?'text-good':'text-bad')}>${!inM?'Dati incompleti':gap===0?'Raggiunto':'Mancano '+eur0(gap)}</div><//>`}
    <${Card}><${Label}>${fam?'Limiti mensili della famiglia':'Limiti per categoria · '+BOXES[who].n}<//>
      <p className="text-xs text-mute mt-1">Tocca un limite per cambiarlo: sono valori di partenza, modificabili.</p>
      <div className="mt-3 flex flex-col gap-4">
      ${fam&&html`<div><div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Mutuo (fisso)</span><span className="text-sm tabular-nums whitespace-nowrap">${eur(mortTot)} <span className="text-mute">/</span> ${eur(mortTot)}</span></div><div className="mt-1.5"><${Bar} v=${mortTot} max=${mortTot} color="bg-good"/></div><div className="text-[11px] mt-1 text-mute">${eur(S.rata1)} + ${eur(S.rata2)}</div></div>`}
      ${rows.map(({k,cats,spent,lim})=>{const p=lim?spent/lim:0;return html`<div key=${who+k}>
        <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold min-w-0">${k}</span>
          <span className="flex items-center gap-1 text-sm tabular-nums whitespace-nowrap"><span className=${p>1?'text-bad font-bold':''}>${eur(spent)}</span><span className="text-mute">/</span><input aria-label=${'Limite '+k} inputMode="decimal" defaultValue=${fmt2(lim)} key=${who+k+lim} onBlur=${(e)=>set(k,e.target.value)} className="w-[88px] rounded-lg border border-line bg-bg px-1.5 py-1 text-right text-sm tabular-nums"/><span className="text-mute">€</span></span></div>
        ${fam&&cats&&cats.length>1&&html`<div className="text-[11px] text-mute mt-0.5">${cats.map(x=>x+' '+eur(tot[x]||0)).join(' · ')}</div>`}
        <div className="mt-1.5"><${Bar} v=${spent} max=${lim||spent||1} color=${col(p,lim)}/></div>
        <div className=${'text-[11px] mt-1 '+(p>1?'text-bad font-semibold':'text-mute')}>${lim===0?'Nessun limite impostato':p>1?'Oltre di '+eur(spent-lim):'Restano '+eur(lim-spent)}</div></div>`})}
      ${fam&&html`<div><div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Spese annuali</span><span className="text-sm tabular-nums whitespace-nowrap">${eur(annSpent)} <span className="text-mute">/ fuori piano</span></span></div><div className="text-[11px] mt-1 text-mute">Assicurazioni e Tasse e PA: pesano tutte nel mese in cui le paghi. Accantona un dodicesimo ogni mese.</div></div>`}
      ${rows.length===0&&html`<div className="text-sm text-mute">Nessuna spesa in questo mese.</div>`}</div><//>
    ${fam&&html`<${Card}><${Label}>Quadratura dei limiti<//>
      <div className="mt-2 flex flex-col gap-1 text-sm tabular-nums">
        <div className="flex justify-between"><span>Somma dei limiti (mutuo incluso)</span><b>${eur(limSum)}</b></div>
        <div className="flex justify-between text-mute"><span>Versamenti ${eur(S.fam*2)} + mutuo ${eur(mortTot)} + buoni pasto ${eur(S.ticketPrev)}</span><span>${eur(attesi)}</span></div>
        <div className=${'flex justify-between font-bold '+(Math.abs(limSum-attesi)<0.005?'text-good':'text-bad')}><span>${Math.abs(limSum-attesi)<0.005?'Quadra al centesimo':limSum>attesi?'Limiti oltre le entrate':'Margine non assegnato'}</span><span>${Math.abs(limSum-attesi)<0.005?'0,00 €':sg2(attesi-limSum)}</span></div></div><//>`}
  </div>`;
}


const MERCH={'TODIS SUPERMERCAT':'Todis','OFFICINA ALIMENTAR':'Officina Alimentare','SMOOKE SIGARETTE':'Smooke','SC CARNI DOC SRLS':'SC Carni Doc','PANIFICIO E PASTICCER.':'Panificio e Pasticceria','NETFLIX.COM':'Netflix','ILIAD ITALIA':'Iliad','FELTRINELLI RM':'Feltrinelli','WORLDPAY PAGOPA':'PagoPA','CONAD CITY':'Conad City','RIMB. FINANZ. RATA MUTUO':'Rata mutuo','BONIFICO IN USCITA':'Bonifico in uscita'};
const WORDS=['SUPERMERCATO','ALIMENTARE','PASTICCERIA','RISTORANTE','FARMACIA','TABACCHI','SIGARETTE','PANIFICIO','MACELLERIA','PESCHERIA','ORTOFRUTTA','CARTOLERIA','PIZZERIA','TRATTORIA','AUTOGRILL','DISTRIBUTORE','PARCHEGGIO','LAVANDERIA','PARRUCCHIERE','ELETTRODOMESTICI'];
const SMALL=new Set(['e','di','da','del','della','il','la','le','lo','in','a']);
function cleanName(d){
  const raw=String(d||'').trim();if(!raw)return raw;const u=raw.toUpperCase().replace(/\s+/g,' ');
  if(MERCH[u])return MERCH[u];
  const letters=raw.replace(/[^A-Za-zÀ-ÿ]/g,'');if(letters&&letters!==letters.toUpperCase()&&raw!==raw.toUpperCase())return raw;
  const t=u.replace(/\b(SRLS|SRL|SPA|SNC|SAS)\b\.?/g,'').replace(/\s+/g,' ').trim().split(' ').map((w,i)=>{
    const c=w.replace(/[.,]+$/,'');const full=c.length>=6&&WORDS.find(x=>x!==c&&x.startsWith(c));const base=(full||c).toLowerCase();
    if(i>0&&SMALL.has(base))return base;return base.charAt(0).toUpperCase()+base.slice(1)});
  return t.join(' ')||raw;
}

const FISSE=new Set(['Mutuo','Abbonamenti e telefono','Banca e commissioni','Utenze','Condominio','Assicurazioni']);
const AREE={vers:['Budget Versato','--ok'],altre:['Altre entrate','--c6'],fisse:['Spese Fisse','--c1'],var:['Spese Variabili','--c3'],pers:['Spese personali (non famiglia)','--c5'],risp:['Investimenti','--c2'],assegno:['Assegno Unico (conto figlia, fuori famiglia)','--fam'],giro:['Movimenti Carte & Ricariche Interni','--mute'],chiar:['Da Chiarire','--c4']};
const ORDER=['vers','altre','fisse','var','pers','risp','giro','chiar'];
function whoOf(t,set){if(t.who)return t.who;if(!t.ord)return '';const u=t.ord.toUpperCase();if(/INPS/.test(u))return 'INPS';
  const hit=(n)=>n&&n.toUpperCase().split(/\s+/).filter(Boolean).every(w=>u.includes(w));const m=hit(set.nomeM),f=hit(set.nomeF);return m&&!f?'M':f&&!m?'F':''}
function areaOf(x,gs,asg){const pos=x.v>0;
  if(asg&&asg.has(x.id))return 'assegno';
  if(x.cat==='Buoni pasto di Elisa')return 'vers';
  if(gs&&gs.has(x.id))return 'giro';
  if(pos&&x.src==='coint'){if(x.who==='M'||x.who==='F')return 'vers';if(/giroconto|trasferimento/i.test(x.d))return 'giro'}
  if(pos&&x.src==='pers'&&/ELISA|MARCO/i.test(x.d))return 'giro';
  if(x.cat==='Da chiarire')return 'chiar';
  if(x.cat==='Investimenti')return 'risp';
  if(x.cat==='Trasferimento')return 'giro';
  if(pos)return x.cat==='Mutuo'?'giro':'altre';
  if(FISSE.has(x.cat)&&(x.src!=='pers'||x.cat==='Mutuo'))return 'fisse';
  return x.src==='pers'&&x.cat!=='Mutuo'?'pers':'var'}
const LET={marco:'M',elisa:'E',famiglia:'C'};
const nameOf=(w)=>w==='M'?'Marco':w==='F'?'Elisa':w;
const payerLet=(p)=>/elisa/i.test(p)?'F':'M';
function Movimenti({data,month,setMonth}){
  const [src,setSrc]=useState('tutte');
  const S=data.set;
  const sws=useMemo(()=>swStatus(data),[data]);
  const all=useMemo(()=>{
    const a=data.tx.filter(t=>t.date.slice(0,7)===month).map(t=>({id:t.id,date:t.date,d:t.desc,cat:t.cat,v:t.amount,box:t.box,src:t.box==='famiglia'?'coint':'pers',who:whoOf(t,S),ord:t.ord,note:t.note}));
    data.sw.filter(x=>x.date.slice(0,7)===month).forEach(x=>{if(/ticket|buon/i.test(x.cat)&&/elisa/i.test(x.payer))a.push({id:x.id,date:x.date,d:x.desc,cat:'Buoni pasto di Elisa',v:x.total,box:'famiglia',src:'sw',payer:x.payer});else if(sws[x.id]&&sws[x.id].counted)a.push({id:x.id,date:x.date,d:x.desc,cat:x.cat,v:-x.total,box:'famiglia',src:'sw',payer:x.payer})});
    const gs=new Set();const used=new Set();const asg=new Set();const reimb=new Set();const usedS=new Set();const T=data.tx;const dd=(p,q)=>Math.abs((new Date(p)-new Date(q))/864e5);const isTr=(n)=>n.cat==='Trasferimento';
    T.filter(t=>t.amount>0&&whoOf(t,S)==='INPS').forEach(pp=>{asg.add(pp.id);const m=T.find(n=>n.amount<0&&!used.has(n.id)&&isTr(n)&&Math.abs(Math.abs(n.amount)-pp.amount)<0.005&&dd(n.date,pp.date)<=5);if(m){used.add(m.id);asg.add(m.id)}});
    T.filter(t=>t.amount>0&&t.box==='famiglia'&&whoOf(t,S)==='M').forEach(pp=>{const o=T.find(n=>n.amount<0&&!used.has(n.id)&&n.box==='marco'&&Math.abs(Math.abs(n.amount)-pp.amount)<0.005&&dd(n.date,pp.date)<=4);if(o){used.add(o.id);gs.add(o.id)}});
    T.filter(t=>t.amount>0&&t.box==='famiglia'&&(whoOf(t,S)==='M'||whoOf(t,S)==='F')&&Math.abs(t.amount-S.fam)>0.005).forEach(pp=>{
      const o=T.find(n=>n.amount<0&&!used.has(n.id)&&n.box===pp.box&&isTr(n)&&Math.abs(Math.abs(n.amount)-pp.amount)<0.005&&dd(n.date,pp.date)<=4);
      if(o){used.add(o.id);gs.add(o.id);gs.add(pp.id);return}
      const sx=data.sw.find(x=>!usedS.has(x.id)&&!/ticket|buon/i.test(x.cat)&&x.cat!=='Trasferimento'&&x.cat!=='Da chiarire'&&Math.abs(x.total-pp.amount)<0.005&&dd(x.date,pp.date)<=7);
      if(sx){usedS.add(sx.id);reimb.add(pp.id);gs.add(pp.id)}});
    T.filter(t=>t.amount>0&&!(t.box==='famiglia'&&whoOf(t,S))).forEach(pp=>{const m=T.find(n=>n.amount<0&&!used.has(n.id)&&n.id!==pp.id&&Math.abs(Math.abs(n.amount)-pp.amount)<0.005&&dd(n.date,pp.date)<=4&&n.box!==pp.box);if(m){used.add(m.id);gs.add(m.id);gs.add(pp.id)}});
    return a.map(x=>({...x,area:areaOf(x,gs,asg),matched:gs.has(x.id)||asg.has(x.id),reimb:reimb.has(x.id)}));
  },[data,month,sws,S.nomeM,S.nomeF]);
  const list=all.filter(x=>src==='tutte'||(src==='coint'?x.src==='coint':x.src==='sw'));
  const mk=(items,keyf)=>{const m={};items.forEach(x=>{const k=keyf(x);(m[k]=m[k]||{cat:k,tot:0,items:[]});m[k].tot+=Math.abs(x.v);m[k].items.push(x)});
    return Object.values(m).map(g=>({...g,items:g.items.sort((p,q)=>q.date.localeCompare(p.date))})).sort((p,q)=>q.tot-p.tot)};
  const sum=(arr)=>arr.reduce((a,x)=>a+Math.abs(x.v),0);
  const A=(k,l=all)=>l.filter(x=>x.area===k);
  const qM=sum(A('vers').filter(x=>x.who==='M')),qF=sum(A('vers').filter(x=>x.who==='F')),buoni=sum(A('vers').filter(x=>x.cat==='Buoni pasto di Elisa'));
  const versato=qM+qF+buoni;
  const sp=all.filter(x=>x.area==='fisse'||x.area==='var');
  const pCoint=sum(sp.filter(x=>x.src==='coint')),pSw=sum(sp.filter(x=>x.src==='sw')),pMut=sum(sp.filter(x=>x.src==='pers'));
  const speseFam=pCoint+pSw+pMut;
  const bank=all.filter(x=>x.src==='coint');const saldo=bank.reduce((a,x)=>a+x.v,0);
  const bVers=sum(bank.filter(x=>x.area==='vers')),bAltre=bank.filter(x=>x.area==='altre').reduce((a,x)=>a+x.v,0),bAsg=bank.filter(x=>x.area==='assegno').reduce((a,x)=>a+x.v,0),hasAsg=bank.some(x=>x.area==='assegno'),bSp=sum(bank.filter(x=>x.area==='fisse'||x.area==='var')),bAltro=bank.filter(x=>!['vers','altre','fisse','var','assegno'].includes(x.area)).reduce((a,x)=>a+x.v,0);
  const stip=S.salMarco+S.salElisa;const pers=sum(A('pers'));const cap=stip-speseFam;
  const sg=(v)=>(v>0?'+':v<0?'− ':'')+eur(Math.abs(v));
  const day=(d)=>{const [y,m,dd]=d.split('-');return +dd+' '+MESI[+m-1].slice(0,3).toLowerCase()};
  const nm=(x)=>{if(x.v>0&&x.src==='coint'&&(x.who==='M'||x.who==='F'||x.who==='INPS'))return (x.who==='INPS'?'Assegno unico INPS':'Bonifico da '+nameOf(x.who))+(x.note?' · '+x.note:'');return cleanName(x.d)};
  const Av=({x})=>{const l=x.src==='sw'?(payerLet(x.payer)==='F'?'E':'M'):LET[x.box];const c=x.src==='sw'?(l==='E'?'bg-elisa':'bg-marco'):BOXES[x.box].c;return html`<span title=${x.src==='sw'?'Anticipata da '+(l==='E'?'Elisa':'Marco'):x.src==='coint'?'Conto cointestato':'Conto personale'} className=${'h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold text-white '+c}>${l}</span>`};
  const Rows=({g,pos})=>html`<div className="bg-bg/60 px-4 pb-2">${g.items.map((x,i)=>html`<div key=${x.id+'-'+i} className="flex items-center gap-3 border-t border-line py-2 min-h-[48px]">
      <${Av} x=${x}/>
      <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 min-w-0"><span className="text-sm font-semibold truncate" title=${x.d}>${nm(x)}</span>${x.src==='sw'&&html`<span className="shrink-0 rounded px-1 py-[1px] text-[9px] font-extrabold tracking-wide text-white" style=${{background:'rgb(var(--c4))'}}>SW</span>`}</div><div className="text-[11px] text-mute">${day(x.date)}${x.src==='sw'?' · anticipata da '+(payerLet(x.payer)==='F'?'Elisa':'Marco'):''}</div></div>
      <span className=${'tabular-nums text-sm font-bold whitespace-nowrap text-right '+(x.v>0?'text-good':'')}>${x.v>0?'+':'− '}${eur(Math.abs(x.v))}</span></div>`)}</div>`;
  const Grp=({g,pos})=>html`<details className="group border-b border-line last:border-0">
    <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
      <span className="text-mute transition group-open:rotate-90"><${Ico} d="M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z" s=${20}/></span>
      <div className="min-w-0 flex-1"><div className="text-sm font-bold truncate">${g.cat}</div><div className="text-[11px] text-mute">${g.items.length} ${g.items.length===1?'movimento':'movimenti'}</div></div>
      <span className=${'tabular-nums text-sm font-bold whitespace-nowrap text-right '+(pos?'text-good':'')}>${pos?'+':''}${eur(g.tot)}</span></summary>
    <${Rows} g=${g} pos=${pos}/></details>`;
  const tint=(a,al)=>'rgb(var('+AREE[a][1]+') / '+al+')';
  const Area=({a,total,sub,pos,groups,tone,closed,warn})=>groups.length===0?null:html`<details open=${!closed} className="group/area overflow-hidden rounded-2xl border shadow-sm" style=${{background:tint(a,.09),borderColor:tint(a,.45)}}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden" style=${{background:tint(a,.20)}}>
      <div className="min-w-0"><div className="text-sm font-bold">${AREE[a][0]}</div>${sub&&html`<div className="mt-0.5 text-[11px] text-mute tabular-nums">${sub}</div>`}${warn&&html`<div className="mt-1 text-[11px] font-bold leading-snug" style=${{color:'rgb(var(--lim))'}}>⚠ ${warn}</div>`}</div>
      <span className=${'tabular-nums text-base font-bold whitespace-nowrap text-right '+(tone||'')}>${total}</span></summary>
    <div className="border-t" style=${{borderColor:tint(a,.35)}}>${groups.map(g=>html`<${Grp} key=${g.cat} g=${g} pos=${pos}/>`)}</div></details>`;
  const Kpi=({l,v,tone,children})=>html`<${Card}><${Label}>${l}<//><div className=${'font-display text-xl font-bold mt-1 tabular-nums '+tone}>${v}</div><div className="mt-1 min-h-[16px] text-[11px] text-mute tabular-nums leading-snug">${children}</div><//>`;
  const unm=A('giro').filter(x=>x.v<0&&!x.matched);
  const giroNet=A('giro').reduce((a,x)=>a+x.v,0);
  const gl=(x)=>(x.v>0?'In entrata · ':'In uscita · ')+(x.reimb?'Già contati su Splitwise':(x.cat==='Entrata'||x.cat==='Da chiarire'||x.cat==='Mutuo'?'Giroconti interni':x.cat));
  const tot=Math.max(speseFam,1);
  return html`<div className="flex flex-col gap-4">
    <${MonthNav} month=${month} setMonth=${setMonth}/>
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-line/60 p-1">${[['tutte','Tutte le spese'],['coint','Solo Cointestato'],['sw','Solo Splitwise']].map(([k,l])=>html`<button key=${k} onClick=${()=>setSrc(k)} aria-pressed=${src===k} className=${'min-h-[44px] rounded-lg px-1 text-[12px] leading-tight font-semibold '+(src===k?'bg-surface text-accent shadow-sm':'text-mute')}>${l}</button>`)}</div>
    <div className="grid grid-cols-2 gap-3">
      <${Kpi} l="Budget Versato" v=${eur(versato)} tone="text-good">Marco ${eur(qM)}<br/>Elisa ${eur(qF)}<br/>Buoni pasto ${eur(buoni)}<//>
      <${Kpi} l="Spese Totali Famiglia" v=${eur(speseFam)} tone="text-bad">
        <div className="mb-1 flex h-2 overflow-hidden rounded-full bg-line"><div style=${{width:(pCoint/tot*100)+'%',background:'rgb(var(--fam))'}}></div><div style=${{width:(pSw/tot*100)+'%',background:'rgb(var(--c4))'}}></div><div style=${{width:(pMut/tot*100)+'%',background:'rgb(var(--c3))'}}></div></div>
        Cointestato ${eur(pCoint)}<br/>Splitwise ${eur(pSw)}${pMut>0?html`<br/>Mutuo (conto Marco) ${eur(pMut)}`:''}<//>
      <${Kpi} l="Saldo Cointestato" v=${sg(saldo)} tone=${saldo>=0?'text-good':'text-bad'}>Versamenti ${sg(bVers)}${bAltre?html`<br/>Altre entrate ${sg(bAltre)}`:''}${hasAsg?html`<br/>Assegno unico (netto) ${sg(bAsg)}`:''}<br/>Spese pagate ${sg(-bSp)}<br/>Ricariche e altro ${sg(bAltro)}<//>
      <${Kpi} l="Capacità di Risparmio" v=${sg(cap)} tone=${cap>=0?'text-good':'text-bad'}>Stipendi ${eur(stip)} − famiglia ${eur(speseFam)}<br/>Dopo spese personali: ${sg(cap-pers)}<//>
    </div>
    ${src!=='sw'&&html`<div className="text-[11px] text-mute -mt-2 px-1">Il saldo cointestato conta tutti i movimenti del conto (spese, versamenti, ricariche) e deve tornare con l'estratto della banca. Splitwise non entra.</div>`}
    <${Area} a="vers" total=${'+'+eur(versato)} pos=${true} tone="text-good" groups=${mk(A('vers',list),x=>x.cat==='Buoni pasto di Elisa'?'Buoni pasto':'Quota '+nameOf(x.who))}/>
    <${Area} a="altre" total=${'+'+eur(sum(A('altre',list)))} pos=${true} tone="text-good" groups=${mk(A('altre',list),x=>x.who==='INPS'?'Assegno unico INPS':x.cat)}/>
    <${Area} a="fisse" total=${eur(sum(A('fisse',list)))} groups=${mk(A('fisse',list),x=>x.cat)}/>
    <${Area} a="var" total=${eur(sum(A('var',list)))} groups=${mk(A('var',list),x=>x.cat)}/>
    <${Area} a="pers" total=${eur(sum(A('pers',list)))} sub="Conti di Marco ed Elisa, esclusi dalle spese famiglia" groups=${mk(A('pers',list),x=>x.cat)}/>
    <${Area} a="risp" total=${eur(sum(A('risp',list)))} sub="Non entra nelle spese correnti" groups=${mk(A('risp',list),x=>x.cat)}/>
    <${Area} a="assegno" total=${sg(A('assegno',list).reduce((a,x)=>a+x.v,0))} sub="Non conta nelle entrate, nelle spese né nel budget famiglia" groups=${mk(A('assegno',list),x=>(x.v>0?'In entrata · Assegno unico INPS':'In uscita · Giroconto al conto della figlia'))}/>
    <${Area} a="giro" closed=${true} total=${sg(A('giro',list).reduce((a,x)=>a+x.v,0))} tone=${giroNet>=0?'text-good':'text-bad'} sub="Chiuso: tocca per aprire" warn=${unm.length?'Attenzione: '+unm.length+(unm.length===1?' ricarica in uscita senza':' ricariche in uscita senza')+' accredito corrispondente ('+unm.map(x=>eur(-x.v)).join(', ')+').':null} groups=${mk(A('giro',list),gl)}/>
    <${Area} a="chiar" total=${eur(sum(A('chiar',list)))} sub="Esclusi dai totali finché non li classifichi" groups=${mk(A('chiar',list),x=>x.cat)}/>
    ${list.length===0&&html`<${Card} className="text-center text-mute text-sm py-8">Nessun movimento in questo mese.<//>`}
  </div>`;
}

const REC_CATS=['Abbonamenti e telefono','Utenze','Assicurazioni'];const REC_OK=[...REC_CATS,'Condominio','Casa','Auto e pedaggi','Banca e commissioni',CC];
function Ricorrenti({data}){
  const {items,annual}=useMemo(()=>{
    const m={};const an={};
    data.tx.forEach(t=>{if(t.amount>=0||NON_SPESA.has(t.cat)||t.cat==='Da chiarire')return;
      if(ANNUALI.includes(t.cat)){const k=ruleKey(t.desc)||t.desc;an[k]=an[k]||{k,d:t.desc,cat:t.cat,v:0};an[k].v+=-t.amount;return}
      const k=ruleKey(t.desc)||norm(t.desc);const mo=t.date.slice(0,7);m[k]=m[k]||{k,d:t.desc,cat:t.cat,box:t.box,by:{}};m[k].by[mo]=(m[k].by[mo]||0)+(-t.amount)});
    const items=Object.values(m).map(x=>{const vals=Object.values(x.by);const avg=vals.reduce((a,b)=>a+b,0)/vals.length;const stable=Math.max(...vals)-Math.min(...vals)<=Math.max(5,avg*0.15);return {...x,n:vals.length,avg,stable}}).filter(x=>REC_OK.includes(x.cat)&&(REC_CATS.includes(x.cat)||(x.n>=2&&x.stable))).sort((a,b)=>b.avg-a.avg);
    return {items,annual:Object.values(an)};
  },[data.tx]);
  const tot=items.reduce((a,x)=>a+x.avg,0);const totA=annual.reduce((a,x)=>a+x.v,0)/12;
  return html`<div className="flex flex-col gap-4">
    <div><div className="font-display text-2xl font-bold">Spese ricorrenti</div><p className="text-sm text-mute">Voci che tornano ogni mese con lo stesso importo, più le categorie fisse (telefono, utenze).</p></div>
    <${Card}><${Label}>Totale al mese<//><div className="font-display text-3xl font-bold mt-1 tabular-nums">${eur0(tot+totA)}</div><div className="text-xs text-mute mt-1">${eur0((tot+totA)*12)} all'anno${totA>0?' · incluso '+eur0(totA)+'/mese di spese annuali (÷12)':''}</div><//>
    ${items.length===0&&html`<${Card} className="text-center text-mute text-sm py-8">Servono almeno due mesi di movimenti per riconoscere le ricorrenze.<//>`}
    ${items.length>0&&html`<${Card} className="!p-0 overflow-hidden">${items.map(x=>html`<div key=${x.k} className="flex items-center gap-3 px-4 min-h-[60px] py-2 border-b border-line last:border-0">
      <span className=${'h-9 w-9 shrink-0 rounded-full flex items-center justify-center text-white '+BOXES[x.box].c}><${Ico} d=${IC.ric} s=${18}/></span>
      <div className="min-w-0 flex-1"><div className="text-sm font-semibold truncate" title=${x.d}>${cleanName(x.d)}</div><div className="text-[11px] text-mute">${x.cat} · ${x.n} ${x.n===1?'mese':'mesi'}${x.stable?'':' · importo variabile'}</div></div>
      <div className="text-right"><div className="tabular-nums text-sm font-bold">${eur(x.avg)}</div><div className="text-[11px] text-mute tabular-nums">${eur0(x.avg*12)}/anno</div></div></div>`)}<//>`}
    ${annual.length>0&&html`<${Card}><${Label}>Annuali: accantona un dodicesimo<//>${annual.map(x=>html`<div key=${x.k} className="flex justify-between gap-2 text-sm mt-2"><span className="min-w-0 truncate">${x.d}</span><span className="tabular-nums">${eur0(x.v)} → <b>${eur0(x.v/12)}</b>/mese</span></div>`)}<//>`}
  </div>`;
}

function Shell({data,setData,vault,onReset}){
  const cx=React.useContext(CloudCtx);
  const [tab,setTab]=useState('mese');
  const months=useMemo(()=>{const x=new Set();data.tx.forEach(t=>x.add(t.date.slice(0,7)));data.sw.forEach(t=>x.add(t.date.slice(0,7)));return [...x].sort()},[data.tx,data.sw]);
  const [month,setMonth]=useState(()=>months.length?months[months.length-1]:new Date().toISOString().slice(0,7));
  const sws=useMemo(()=>swStatus(data),[data]);
  const pend=new Set(data.tx.filter(t=>t.cat==='Da chiarire').map(t=>ruleKey(t.desc)||t.desc)).size+Object.values(sws).filter(s=>s.status==='ask').length;
  useEffect(()=>{if(months.length&&!months.includes(month))setMonth(months[months.length-1])},[months.join(',')]);
  const totals=useMemo(()=>{const o={};months.forEach(m=>{const c=compute(data,m,sws);o[m]=c.marco.tot+c.elisa.tot+c.famiglia.tot});return o},[data,months,sws]);
  const go=(t)=>setTab(t);
  const items=[['mese','Panoramica',IC.home],['budget','Budget',IC.budget],['mov','Movimenti',IC.mov],['ric','Ricorrenti',IC.ric],['altro','Altro',IC.altro]];
  const hi=(id)=>tab===id||(id==='mese'&&tab==='home');
  return html`<div className="pt-[68px] pb-[96px] md:pb-10">
    <nav className="fixed left-0 right-0 z-20 nav-top">
      <div className="mx-auto max-w-[560px] md:max-w-[880px] px-3 h-[56px] flex items-center gap-2">
        <div className="font-display text-lg font-bold flex-1 md:flex-none md:mr-4 truncate">Conti di casa</div>
        <div className="hidden md:flex flex-1 items-center justify-center gap-1">${items.map(([id,l])=>html`<button key=${id} onClick=${()=>go(id)} aria-current=${hi(id)?'page':undefined} className=${'min-h-[36px] rounded-full px-4 text-sm font-semibold transition '+(hi(id)?'bg-fg text-bg':'text-mute hover:bg-line/60')}>${l}</button>`)}</div>
        ${cx.cloud&&html`<button aria-label="Sincronizza" onClick=${cx.syncNow} className="relative flex h-10 w-10 items-center justify-center rounded-full bg-line/60"><${Ico} d=${IC.sync} s=${20}/><span className=${'absolute bottom-1 right-1 h-2.5 w-2.5 rounded-full border border-surface '+({ok:'bg-good',busy:'bg-[#f59e0b]',err:'bg-bad',off:'bg-mute'}[cx.sync]||'bg-mute')}></span></button>`}
        <button aria-label="Domande da chiarire" onClick=${()=>go('controlla')} className="relative flex h-10 w-10 items-center justify-center rounded-full bg-line/60"><${Ico} d=${IC.bell} s=${20}/>${pend>0&&html`<span className="absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-[#f59e0b] px-1 text-center text-[10px] font-bold text-[#1f1300]">${pend}</span>`}</button>
        <button aria-label="Carica file" onClick=${()=>go('importa')} className="flex h-10 w-10 items-center justify-center rounded-full bg-fg text-bg"><${Ico} d=${IC.add} s=${22}/></button>
      </div>
    </nav>
    <nav className="fixed bottom-0 left-0 right-0 z-20 nav-bot md:hidden" aria-label="Navigazione principale">
      <div className="mx-auto max-w-[560px] grid grid-cols-5 px-2 pt-1.5">${items.map(([id,l,d])=>html`<button key=${id} onClick=${()=>go(id)} aria-current=${hi(id)?'page':undefined} className=${'flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition '+(hi(id)?'text-accent':'text-mute')}><${Ico} d=${d} s=${24}/>${l}</button>`)}</div>
    </nav>
    <div>${tab==='home'?html`<${HomeTot} data=${data} months=${months} go=${go} onDemo=${()=>setData(loadDemo(data))}/>`:tab==='mese'?html`<${Mese} data=${data} month=${month} setMonth=${setMonth} months=${months} go=${go} onDemo=${()=>setData(loadDemo(data))}/>`:tab==='budget'?html`<${Budget} data=${data} setData=${setData} month=${month} setMonth=${setMonth} months=${months} go=${go}/>`:tab==='mov'?html`<${Movimenti} data=${data} month=${month} setMonth=${setMonth}/>`:tab==='ric'?html`<${Ricorrenti} data=${data}/>`:tab==='importa'?html`<${Importa} data=${data} setData=${setData}/>`:tab==='controlla'?html`<${Controlla} data=${data} setData=${setData}/>`:html`<${Altro} data=${data} setData=${setData} vault=${vault} onReset=${onReset}/>`}</div>
  </div>`;
}

const USE_PASSWORD=false; /* quando serve la password si imposta a true: il resto è già pronto */
function App(){
  const [phase,setPhase]=useState('boot');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  const [data,setDataRaw]=useState(EMPTY);const [vault,setVault]=useState('');
  const keyRef=useRef(null);const saltRef=useRef(null);const timer=useRef(null);const noStore=useRef(false);
  const migrBud=(b)=>{if(!b)return b;const o={...b};if('Figli e scuola' in o){o['Scuola']=o['Scuola']??o['Figli e scuola'];o['Figli']=o['Figli']??120;delete o['Figli e scuola']}if('Figli, libri e svago' in o){o['Figli']=o['Figli, libri e svago'];delete o['Figli, libri e svago']}return o};
  const recat=(d)=>({...d,tx:(d.tx||[]).map(t=>{const n=norm(t.desc);const u=String(t.desc||'').toUpperCase();let c=null;for(const r of d.rules||[])if(n.includes(r.k)){c=r.cat;break}
    if(!c)for(const [k,ks] of DEFAULT_RULES)if(ks.some(x=>u.includes(x))){c=k;break}
    if(!c&&CATMAP[t.cat])c=CATMAP[t.cat];if(!c&&/^Figli/.test(t.cat))c=t.cat==='Figli e scuola'?swCat(t.cat,t.desc):'Figli';if(t.cat===CC&&Math.abs(t.amount)<20)return {...t,cat:'Banca e commissioni'};
    if(t.box==='famiglia'&&t.amount>0&&!t.who&&!t.ord){const m=DEMO.famiglia.find(r=>r.date===t.date&&r.amount===t.amount&&r.who);if(m)return {...t,who:m.who,note:m.note}}
    if(t.src==='Demo'&&t.amount===-181.05&&t.date==='2026-11-24'&&t.desc==='Bonifico In Uscita')return {...t,desc:'CONDOMINIO',cat:'Condominio'};return c&&c!==t.cat?{...t,cat:c}:t}),sw:(d.sw||[]).map(x=>swFix(x,d.rules)),set:{...d.set,bud:migrBud(d.set&&d.set.bud)}});
  const merge=(d)=>recat({...EMPTY,...d,set:{...EMPTY.set,...(d&&d.set)}});
  /* --- cloud --- */
  const srv=useRef(new Map()),since=useRef(null),dirty=useRef(0),pushT=useRef(null),chain=useRef(Promise.resolve()),latest=useRef(EMPTY),ready=useRef(false),uidRef=useRef('');
  const [sync,setSync]=useState('ok');const [cuser,setCuser]=useState('');
  const saveCache=()=>{try{localStorage.setItem('gf_cache_'+uidRef.current,JSON.stringify([...srv.current]))}catch(e){}};
  const pushNow=async()=>{
    if(!ready.current)return true;
    const cur=flatten(latest.current);const up=[];
    cur.forEach((v,k)=>{const o=srv.current.get(k);if(!o||stable(o)!==stable(v)){const [kind,id]=splitKey(k);up.push({kind,id,data:v,deleted:false})}});
    srv.current.forEach((v,k)=>{if(!cur.has(k)){const [kind,id]=splitKey(k);up.push({kind,id,data:{},deleted:true})}});
    if(!up.length)return true;
    setSync('busy');
    try{for(let i=0;i<up.length;i+=400){const ch=up.slice(i,i+400);const {error}=await sb.from('items').upsert(ch,{onConflict:'kind,id'});if(error)throw error;
      ch.forEach(r=>{const k=r.kind+'|'+r.id;if(r.deleted)srv.current.delete(k);else srv.current.set(k,r.data)})}}
    catch(e){setSync(navigator.onLine?'err':'off');return false}
    saveCache();setSync('ok');return true};
  const pullNow=async(full)=>{
    const start=dirty.current;let from=0;const rows=[];
    try{for(;;){let q=sb.from('items').select('kind,id,data,deleted,updated_at').order('updated_at').order('kind').order('id');
        if(since.current&&!full)q=q.gte('updated_at',since.current);
        const {data:r,error}=await q.range(from,from+999);if(error)throw error;rows.push(...r);if(r.length<1000)break;from+=1000}}
    catch(e){setSync(navigator.onLine?'err':'off');return false}
    if(dirty.current!==start)return false;
    const m=srv.current;rows.forEach(r=>{const k=r.kind+'|'+r.id;if(r.deleted)m.delete(k);else m.set(k,r.data);if(!since.current||r.updated_at>since.current)since.current=r.updated_at});
    const d=merge(unflatten(m));srv.current=flatten(d);latest.current=d;ready.current=true;setDataRaw(d);setVault(JSON.stringify(d));saveCache();setSync('ok');return true};
  const syncNow=useCallback(()=>{chain.current=chain.current.then(async()=>{if(!(await pushNow()))return;await pullNow(false)}).catch(()=>setSync('err'));return chain.current},[]);
  const startCloud=async(email)=>{
    const {data:{session}}=await sb.auth.getSession();uidRef.current=(session&&session.user.id)||email;setCuser(email);
    try{const c=localStorage.getItem('gf_cache_'+uidRef.current);if(c){srv.current=new Map(JSON.parse(c));const d=merge(unflatten(srv.current));srv.current=flatten(d);latest.current=d;setDataRaw(d);setVault(JSON.stringify(d));ready.current=true}}catch(e){}
    setPhase('open');
    chain.current=chain.current.then(()=>pullNow(true));};
  const logout=async()=>{try{await sb.auth.signOut()}catch(e){}try{localStorage.removeItem('gf_cache_'+uidRef.current)}catch(e){}srv.current=new Map();since.current=null;ready.current=false;latest.current=EMPTY;setDataRaw(EMPTY);setCuser('');setPhase('login')};
  useEffect(()=>{
    if(CLOUD){sb.auth.getSession().then(({data:{session}})=>{if(session)startCloud(session.user.email);else setPhase('login')});return}
    if(!USE_PASSWORD){
      let d=EMPTY;let skip=false;try{const raw=localStorage.getItem('gf_plain');if(raw)d=merge(JSON.parse(raw));skip=localStorage.getItem('gf_reset')==='1'}catch(e){noStore.current=true}
      if(!d.tx.length&&!d.sw.length&&!skip&&HAS_DEMO){d=loadDemo(d);try{localStorage.setItem('gf_plain',JSON.stringify(d))}catch(e){}}
      setDataRaw(d);setVault(JSON.stringify(d));setPhase('open');return;
    }
    const v=Store.get();setPhase(v?'unlock':'create');if(!v){try{localStorage.setItem('t','1');localStorage.removeItem('t')}catch(e){noStore.current=true}}
  },[]);
  useEffect(()=>{if(!CLOUD||phase!=='open')return;
    const f=()=>{if(document.visibilityState==='visible')syncNow()};
    document.addEventListener('visibilitychange',f);window.addEventListener('online',f);const iv=setInterval(f,90000);
    return()=>{document.removeEventListener('visibilitychange',f);window.removeEventListener('online',f);clearInterval(iv)}},[phase]);
  const persist=useCallback((d)=>{clearTimeout(timer.current);
    if(CLOUD){latest.current=d;dirty.current++;timer.current=setTimeout(()=>{setVault(JSON.stringify(d));chain.current=chain.current.then(pushNow).catch(()=>setSync('err'))},500);return}
    timer.current=setTimeout(async()=>{
    if(!USE_PASSWORD){const j=JSON.stringify(d);setVault(j);try{localStorage.setItem('gf_plain',j)}catch(e){}return}
    if(!keyRef.current)return;const s=await seal(d,keyRef.current,saltRef.current);setVault(s);Store.put(s)},300)},[]);
  const setData=useCallback((d)=>{setDataRaw(d);persist(d)},[persist]);
  async function submit(pw){
    setBusy(true);setErr('');
    try{
      if(phase==='create'){
        const salt=crypto.getRandomValues(new Uint8Array(16));keyRef.current=await deriveKey(pw,salt);saltRef.current=salt;
        const s=await seal(EMPTY,keyRef.current,salt);setVault(s);Store.put(s);setDataRaw(EMPTY);setPhase('open');
      }else{
        const r=await unseal(Store.get(),pw);keyRef.current=r.key;saltRef.current=r.salt;setVault(Store.get());
        setDataRaw(merge(r.data));setPhase('open');
      }
    }catch(e){setErr(phase==='unlock'?'Password sbagliata.':'Non riesco a creare la cassaforte su questo browser.')}
    setBusy(false);
  }
  function reset(){try{localStorage.setItem('gf_reset','1');localStorage.removeItem('gf_plain')}catch(e){}Store.clear();keyRef.current=null;setDataRaw(EMPTY);setVault(USE_PASSWORD?'':JSON.stringify(EMPTY));setPhase(USE_PASSWORD?'create':'open')}
  if(phase==='boot')return null;
  if(phase==='login')return html`<${Login} onDone=${startCloud}/>`;
  if(phase!=='open')return html`<${Lock} mode=${phase} onSubmit=${submit} err=${err} busy=${busy} noStore=${noStore.current}/>`;
  return html`<${CloudCtx.Provider} value=${{cloud:CLOUD,user:cuser,sync,syncNow,logout}}><${Shell} data=${data} setData=${setData} vault=${vault} onReset=${reset}/><//>`;
}
try{if('serviceWorker' in navigator&&location.protocol.startsWith('http')&&!/claude/.test(location.hostname))navigator.serviceWorker.register('sw.js')}catch(e){}
ReactDOM.createRoot(document.getElementById('root')).render(html`<${App}/>`);
