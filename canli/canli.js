/* Kur'an Arapçası · canlı sınıf katmanı
   Hoca paneli (hoca/), katıl sayfası (katil/), ders desteleri ve sınav (sinav/) bu dosyayı ortak kullanır.

   Sınıf anahtarı: hoca panelini ilk açan bilgisayarda kendiliğinden oluşan bir ECDSA P-256 anahtar çifti.
   Gizli yarısı tarayıcının IndexedDB'sinde, dışa aktarılamaz biçimde (extractable:false) durur: metin olarak hiçbir
   yerde görünmez, kopyalanamaz, hiçbir dosyaya yazılmaz.
   Sınıf kodu: açık yarının SHA-256 özetinin ilk 16 karakteri. Kare kodda yalnız bu kod bulunur.
   Her imzalı mesaj açık yarıyı da taşır; telefon önce açık yarının sınıf koduna uyduğunu, sonra imzayı denetler.
   Böylece kare kodu gösteren bilgisayardan başkası sınıfı yönetemez.

   Konular (kgo-KOD/…):  mod     hangi sayfa canlı (ders / sınav / ders bitti); imzalı, sunucuda saklanır
                         dersN   destenin slayt konumu; imzalı, saklanır
                         sinavN/ sınav motorunun konuları
                         var     telefonların "buradayım" sinyali (imzasız, saklanmaz; yalnız sayı için)
   Aktarım: iki herkese açık MQTT sunucusu (hesap yok, kendi sunucumuz yok). */
(function(){
'use strict';
const BASE=new URL('../',document.currentScript.src).href;     // site kökü: canli/ klasörünün bir üstü
const BROKERS=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt'];
const FRESH=6*3600e3;                                         // bundan eski "canlı" bilgisi geçmiş sayılır
const enc=new TextEncoder(), dec=new TextDecoder();
const ALG={name:'ECDSA',namedCurve:'P-256'}, SIG={name:'ECDSA',hash:'SHA-256'};
const subtle=window.crypto&&crypto.subtle;
const destek=!!(subtle&&window.WebSocket);

const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))), unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const b64url=b=>b64(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const rnd=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>(b%36).toString(36)).join('');

// ?profil=x: aynı tarayıcıda birden çok öğrenciyi denemek için ayrı kayıt alanı (sınavdakiyle aynı kural)
const PROF=(new URLSearchParams(location.search).get('profil')||'').replace(/[^\w-]/g,'');
const PK=k=>PROF?k+'@'+PROF:k;
const store={get(k){try{return JSON.parse(localStorage.getItem(PK(k)));}catch(e){return null;}},
             set(k,v){try{v==null?localStorage.removeItem(PK(k)):localStorage.setItem(PK(k),JSON.stringify(v));}catch(e){}}};

// ------------------------------------------------------------------ MQTT 3.1.1 / WebSocket
function mqttLink(url,onMsg,onState){
  const subs=new Set();
  let ws=null, up=false, ping=0, wait=1000, buf=new Uint8Array(0), stop=false, timer=0;
  const str=s=>{const b=enc.encode(s); return [b.length>>8,b.length&255,...b];};
  const pkt=(h,body)=>{let n=body.length; const len=[]; do{let d=n%128; n=Math.floor(n/128); if(n) d|=128; len.push(d);}while(n); const o=new Uint8Array(1+len.length+body.length); o[0]=h; o.set(len,1); o.set(body,1+len.length); return o;};
  const sendSub=t=>ws.send(pkt(0x82,[0,1,...str(t),0]));
  function open(){
    clearTimeout(timer); if(stop) return;
    try{ ws=new WebSocket(url,'mqtt'); }catch(e){ retry(); return; }
    ws.binaryType='arraybuffer'; buf=new Uint8Array(0);
    ws.onopen=()=>ws.send(pkt(0x10,[...str('MQTT'),4,2,0,60,...str('kgo'+rnd(10))]));
    ws.onmessage=e=>{const b=new Uint8Array(e.data), n=new Uint8Array(buf.length+b.length); n.set(buf); n.set(b,buf.length); buf=n; parse();};
    ws.onclose=()=>{ clearInterval(ping); if(up){ up=false; onState(false); } retry(); };
    ws.onerror=()=>{};
  }
  function retry(){ if(stop) return; clearTimeout(timer); timer=setTimeout(open,wait); wait=Math.min(wait*2,15000); }
  function parse(){
    while(buf.length>=2){
      let k=1, len=0, m=1, d;
      do{ if(k>=buf.length) return; d=buf[k++]; len+=(d&127)*m; m*=128; }while(d&128);
      if(buf.length<k+len) return;
      const h=buf[0], body=buf.subarray(k,k+len); buf=buf.slice(k+len);
      if(h>>4===2){
        if(body[1]!==0){ ws.close(); return; }
        up=true; wait=1000; subs.forEach(sendSub);
        ping=setInterval(()=>{ if(ws.readyState===1) ws.send(new Uint8Array([0xC0,0])); },30000);
        onState(true);
      } else if(h>>4===3){
        const tl=(body[0]<<8)|body[1]; let p=2+tl; if((h>>1)&3) p+=2;
        onMsg(dec.decode(body.subarray(2,2+tl)), dec.decode(body.subarray(p)), !!(h&1));
      }
    }
  }
  open();
  return {
    get up(){ return up; },
    sub(t){ subs.add(t); if(up) sendSub(t); },
    pub(t,s,retain){ if(!up) return false; ws.send(pkt(0x30|(retain?1:0),[...str(t),...enc.encode(s)])); return true; },
    wake(){ if(!up && !stop){ wait=1000; if(!ws || ws.readyState>1) open(); } }
  };
}
// iki sunucuya birden bağlan; aynı mesaj iki kez gelebilir, alan taraf zaman damgasıyla ayıklar
function baglan(topics,onMsg,onState){
  const links=BROKERS.map(u=>mqttLink(u,onMsg,up=>onState&&onState(up)));
  topics.forEach(t=>links.forEach(l=>l.sub(t)));
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) links.forEach(l=>l.wake()); });
  return {
    get up(){ return links.some(l=>l.up); },
    sub(t){ links.forEach(l=>l.sub(t)); },
    pub(t,s,retain){ links.forEach(l=>l.pub(t,s,retain)); }
  };
}

// ------------------------------------------------------------------ sınıf anahtarı (yalnız hoca bilgisayarında)
function idb(){
  return new Promise((res,rej)=>{
    if(!window.indexedDB) return rej(new Error('idb yok'));
    const r=indexedDB.open('kuran-arapcasi',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('anahtar');
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
  });
}
async function idbDo(mode,f){
  const db=await idb();
  return new Promise((res,rej)=>{ const tx=db.transaction('anahtar',mode), q=f(tx.objectStore('anahtar'));
    tx.oncomplete=()=>res(q&&q.result); tx.onerror=()=>rej(tx.error); });
}
async function kodu(pub){ return b64url(await subtle.digest('SHA-256',enc.encode(pub))).slice(0,16); }
let mine;            // undefined: henüz bakılmadı · null: bu cihazda anahtar yok
async function anahtar(olustur){
  if(mine===undefined){ try{ mine=(await idbDo('readonly',s=>s.get('hoca')))||null; }catch(e){ mine=null; } }
  if(!mine&&olustur) return yeniAnahtar();
  return mine;
}
async function yeniAnahtar(){
  const kp=await subtle.generateKey(ALG,false,['sign','verify']);      // gizli yarı dışa aktarılamaz
  const j=await subtle.exportKey('jwk',kp.publicKey);                   // açık yarı her zaman aktarılabilir
  const pub=j.x+'.'+j.y, rec={priv:kp.privateKey,pub,fp:await kodu(pub),t:Date.now()};
  await idbDo('readwrite',s=>s.put(rec,'hoca'));
  try{ navigator.storage&&navigator.storage.persist&&navigator.storage.persist(); }catch(e){}   // tarayıcı temizliğinde silinmesin
  mine={...rec,yeni:true};
  return mine;
}
async function imzala(key,obj){
  const d=JSON.stringify(obj);
  return JSON.stringify({d,g:b64(await subtle.sign(SIG,key.priv,enc.encode(d))),k:key.pub});
}
// imzalı mesajı aç: açık yarı sınıf koduna uymuyorsa ya da imza tutmuyorsa null
const vk={};
async function coz(m,fp){
  let o,d; try{ o=JSON.parse(m); d=JSON.parse(o.d); }catch(e){ return null; }
  if(!o||typeof o.k!=='string'||typeof o.g!=='string'||!d||typeof d!=='object') return null;
  const ck=fp+'|'+o.k;
  if(!(ck in vk)){
    const [x,y]=o.k.split('.');
    vk[ck]=(x&&y&&await kodu(o.k)===fp)?await subtle.importKey('jwk',{kty:'EC',crv:'P-256',x,y,ext:true},ALG,false,['verify']).catch(()=>null):null;
  }
  if(!vk[ck]) return null;
  return await subtle.verify(SIG,vk[ck],unb64(o.g),enc.encode(o.d)).catch(()=>false)?d:null;
}

// ------------------------------------------------------------------ adresler
const KOD=/^[\w-]{16}$/;
function hashSinif(){ const m=/[#&]sinif=([\w-]{16})(?=&|$)/.exec(location.hash); return m?m[1]:null; }
const katilLink=fp=>BASE+'katil/#'+fp;
const panelLink=()=>BASE+'hoca/';
const canli=m=>!!m&&Date.now()-m.t<FRESH;
// canlı olan sayfanın adresi (öğrenci telefonu buraya geçer); ?profil korunur
function hedef(m,fp){
  const pq=PROF?'profil='+PROF:'';
  let u;
  if(m.v==='ders'&&/^[\w-]+\.html$/.test(m.dosya||'')) u=BASE+m.dosya+(pq?'?'+pq:'');
  else if(m.v==='sinav'&&/^[\w-]+$/.test(m.id||'')) u=BASE+'sinav/?'+m.id+(pq?'&'+pq:'');
  else u=BASE+'katil/'+(pq?'?'+pq:'');
  return u+'#sinif='+fp;
}
let listeP=null;
const liste=()=>listeP||(listeP=fetch(BASE+'dersler.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null));
// bir dersten sonra açılacak sınav: dersi kapsayan en yeni sınav
function dersSinavi(L,lesson){
  if(!L) return null;
  const d=L.dersler.find(x=>x.id===lesson); if(!d) return null;
  return L.sinavlar.filter(s=>s.kapsam&&s.kapsam[0]<=d.no&&d.no<=s.kapsam[1]).pop()||null;
}
// telefonun kimliği: sınavdaki takma adla aynı kayıt
function ben(){ let me=store.get('kgs-ben'); if(!me||!me.id){ me={id:rnd(10),n:(me&&me.n)||''}; store.set('kgs-ben',me); } return me; }

// ------------------------------------------------------------------ sınıf odası
// fp: sınıf kodu · key: hoca anahtarı (yalnız hoca sayfalarında) · konular/mesaj: sayfanın kendi konuları
function sinif(fp,o){
  o=o||{};
  const P='kgo-'+fp, T_MOD=P+'/mod', T_VAR=P+'/var';
  let mod=null, modT=0, myMod=null, myModMsg=null, lastFix=0, lastRaw=null;
  const cbs=[], seen={}, stateCbs=[];
  const conn=baglan([T_MOD,T_VAR,...(o.konular||[])],async(t,m,ret)=>{
    if(t===T_MOD){
      const d=await coz(m,fp);
      // imzası tutmayan biri sunucudaki son durumu ezdiyse hocanın sayfası doğrusunu hemen yeniden gönderir
      if(!d){ const fix=myModMsg||(o.key&&lastRaw); if(fix&&Date.now()-lastFix>5000){ lastFix=Date.now(); conn.pub(T_MOD,fix,true); } return; }
      if(d.t>modT){ modT=d.t; mod=d; lastRaw=m; cbs.forEach(f=>f(d,ret)); }
      return;
    }
    if(t===T_VAR){ try{ const v=JSON.parse(m); if(v&&typeof v.p==='string'&&v.p.length<=24) seen[v.p]=Date.now(); }catch(e){} return; }
    o.mesaj&&o.mesaj(t,m,ret);
  },up=>{ if(up){ sendMod(); beatNow(); } stateCbs.forEach(f=>f(up)); o.durum&&o.durum(up); });

  function sendMod(){ if(myModMsg) conn.pub(T_MOD,myModMsg,true); }
  // hocanın sayfası açıkken birkaç dakikada bir yeniden gönder (sunucuda kaybolan saklı mesaj yenilenir).
  // Görünmeyen sekme göndermez: arka planda kalan eski bir sayfa yeni durumu ezmesin.
  setInterval(()=>{ if(myModMsg&&!document.hidden) sendMod(); },120000);

  let beatId=null;
  const beatNow=()=>{ if(beatId&&!document.hidden) conn.pub(T_VAR,JSON.stringify({p:beatId})); };
  return {
    fp, P,
    get up(){ return conn.up; },
    sub:t=>conn.sub(t), pub:(t,s,r)=>conn.pub(t,s,r),
    get mod(){ return mod; },
    onMod(f){ cbs.push(f); if(mod) f(mod,true); },
    onState(f){ stateCbs.push(f); },
    async modYayinla(m){
      if(!o.key) return;
      myMod={...m,t:Date.now()}; mod=myMod; modT=myMod.t;
      myModMsg=lastRaw=await imzala(o.key,myMod); sendMod();
      cbs.forEach(f=>f(mod,false));
    },
    // telefon: 20 sn'de bir "buradayım"
    beat(id){ beatId=id; beatNow(); setInterval(beatNow,20000); document.addEventListener('visibilitychange',beatNow); },
    // hoca: son 50 sn'de sinyal veren telefon sayısı
    sayi(){ const now=Date.now(); return Object.values(seen).filter(t=>now-t<50000).length; }
  };
}

// ------------------------------------------------------------------ deste katmanı
// Desteler kendi slayt koduna yalnız şunu ekler:  live=Canli.deste({lesson:'ders7',setPos});  ve konum değişince live.moved(i,step,uzaktan)
// Hoca bilgisayarı (sınıf anahtarı olan): Q canlıyı başlatır, kare kodu ve "Sınava geç / Dersi bitir" düğmelerini gösterir.
// Hoca panelinden #sinif=KOD ile açılınca canlı kendiliğinden başlar.
// Telefon (#sinif=KOD ile, katıl sayfasından gelir): hocanın slaytını izler; hoca sınava geçince telefon da geçer.
function deste(o){
  let here={i:0,step:0}, impl=null;
  const api={
    moved(k,st,fromP){ here={i:k,step:st}; if(impl) impl.moved(k,st,fromP); },
    pick(k,v){ return !!(impl&&impl.pick(k,v)); }        // alıştırma şıkkına tıklandı: canlı derste true döner (deste kartı kendisi açmaz)
  };
  if(!destek) return api;
  (async()=>{
    const pill=document.getElementById('live'), panel=document.getElementById('livepanel');
    if(!pill||!panel) return;
    const pillTxt=pill.querySelector('span');
    const hfp=hashSinif();
    let key=null; try{ key=await anahtar(false); }catch(e){}
    const host=!!key&&(!hfp||key.fp===hfp);
    const fp=hfp||(host?key.fp:null);
    if(!fp) return;                                   // sınıfsız açılmış deste: canlı takip yok, deste kendi başına çalışır
    const dosya=decodeURIComponent(location.pathname.split('/').pop()||'');
    const topic='kgo-'+fp+'/'+o.lesson;
    let on=false, follow=true, last=null, lastT=0, q=Promise.resolve();
    const fresh=d=>d&&d.on&&Date.now()-d.t<FRESH;
    // alıştırmalar: hoca kartı açınca durum (açık kartlar, şık sayıları) imzalı ve saklı gider; telefonların oyları imzasız gelir
    const quiz=o.quizCards||{}, T_Q=topic+'/alistirma', T_V=topic+'/oy';
    const room=sinif(fp,{key:host?key:null,konular:host?[topic,T_Q,T_V]:[topic,T_Q],mesaj:hear,durum:up=>{ if(up&&host&&on) push(); if(up&&!host) resend(); paint(); }});

    function paint(){
      const up=room.up;
      pill.className='live'+(up?' up':'')+(host?' host':'')+(on?' on':'');
      if(host){
        pill.hidden=false;
        pillTxt.textContent=on?'Canlı':'Canlı başlat';
        pill.title=on?(up?'Canlı yayında: kare kod ve düğmeler (Q)':'Bağlantı bekleniyor…'):'Öğrencilerin telefonları bu ekranı takip etsin (Q)';
      } else if(fresh(last)){
        pill.hidden=false;
        if(follow){ pillTxt.textContent='Canlı'; pill.title='Hocanın ekranını takip ediyorsunuz. Serbest gezinmek için dokunun.'; }
        else { pill.classList.add('back'); pillTxt.textContent='Hocaya dön · '+(last.s+1); pill.title='Hocanın şu anki slaytına dön'; }
      } else pill.hidden=true;
    }
    async function send(){
      const d={s:here.i,f:here.step,t:Date.now(),on:on?1:0};
      lastT=d.t; room.pub(topic,await imzala(key,d),true);
    }
    const push=()=>{ q=q.then(send).catch(()=>{}); };
    async function hear(t,m){
      if(t===T_Q) return qHear(m);
      if(t===T_V) return host&&onVote(m);
      if(t!==topic) return;
      const d=await coz(m,fp);
      if(!d||!(d.t>lastT)) return;
      lastT=d.t; last=d;
      if(host){ if(on&&fresh(d)) o.setPos(d.s,d.f); }          // aynı sınıfın başka sekmesi
      else if(fresh(d)){ if(follow) o.setPos(d.s,d.f); }
      else follow=true;                                       // ders bitti: sonraki canlı ders takip kipinde başlar
      paint();
    }

    // ----- hoca düğmeleri (kare kod panelinin altına)
    const card=panel.querySelector('.lp-card'), btns=panel.querySelector('.lp-btns');
    let say=document.getElementById('lp-say');
    if(!say){ say=document.createElement('p'); say.id='lp-say'; say.className='small'; say.style.margin='0';
      const ln=document.getElementById('lp-link'); ln.parentNode.insertBefore(say,ln.nextSibling); }
    btns.innerHTML='<button class="primary" id="lp-close" type="button">Derse dön (Q)</button>'+
      '<button id="lp-sinav" type="button" hidden></button>'+
      '<button id="lp-end" type="button" title="Telefonlarda bu dersin PDF notu açılır">Dersi bitir</button>'+
      '<button id="lp-panel" type="button">Hoca paneli</button>';
    let sinav=null;
    liste().then(L=>{ sinav=dersSinavi(L,o.lesson); const b=document.getElementById('lp-sinav');
      if(sinav&&host){ b.hidden=false; b.textContent='Sınava geç · '+sinav.baslik; } });
    let qrDone=false, sayT=0;
    function showPanel(open){
      panel.hidden=!open; clearInterval(sayT);
      if(!open){ pill.focus(); return; }
      const link=katilLink(fp);
      document.getElementById('lp-link').textContent=link.replace(/^https?:\/\//,'');
      const sayP=()=>{ const n=room.sayi(); say.textContent=n?n+' telefon bağlı':'Kodu okutan telefonlar burada sayılır.'; };
      sayP(); sayT=setInterval(sayP,4000);
      document.getElementById('lp-close').focus();
      if(qrDone) return; qrDone=true;
      qrCiz(document.getElementById('lp-qr'),link,2);
    }
    function setHash(){ if(!hashSinif()) try{ history.replaceState(null,'',location.pathname+location.search+'#sinif='+fp); }catch(e){} }
    function start(show){
      on=true; setHash(); push(); paint();
      room.modYayinla({v:'ders',id:o.lesson,dosya});
      store.set('kgs-son-ders',o.lesson);
      if(show) showPanel(true);
    }
    function end(){ on=false; push(); room.modYayinla({v:'son',id:o.lesson}); paint(); showPanel(false); }

    pill.addEventListener('click',()=>{
      if(host){ on?showPanel(true):start(true); return; }
      follow=!follow; if(follow&&last) o.setPos(last.s,last.f); paint();
    });
    document.getElementById('lp-close').addEventListener('click',()=>showPanel(false));
    document.getElementById('lp-end').addEventListener('click',()=>{ if(confirm('Ders bitsin mi? Telefonlarda bu dersin PDF notu açılır.')) end(); });
    document.getElementById('lp-panel').addEventListener('click',()=>{ location.href=panelLink(); });
    document.getElementById('lp-sinav').addEventListener('click',async()=>{
      if(!sinav) return;
      const m={v:'sinav',id:sinav.id};
      await room.modYayinla(m);
      location.href=hedef(m,fp);
    });
    document.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||!host) return;
      if(e.target.closest&&e.target.closest('input,textarea')) return;
      if(e.key==='q'||e.key==='Q'){ e.preventDefault(); if(!on) start(true); else showPanel(panel.hidden); }
      else if(e.key==='Escape'&&!panel.hidden) showPanel(false);
    });

    if(!host){
      // telefon: hoca başka bir sayfaya geçince (sınav, başka ders, ders bitti) oraya git
      room.onMod(m=>{ if(canli(m)&&!(m.v==='ders'&&m.id===o.lesson)) location.replace(hedef(m,fp)); });
      room.beat(ben().id);
    } else if(hfp){
      start(here.i===0);                              // panelden açıldı: canlı kendiliğinden; ilk slaytta kare kod da açılır
    }
    // ----- alıştırmalar
    const st=document.createElement('style');
    st.textContent='.opt.is-picked{border-color:var(--cobalt);box-shadow:inset 0 0 0 1px var(--cobalt);color:var(--cobalt);background:var(--surface)}'+
      '.opt .oy{display:block;margin-top:.35rem;font:700 .8rem/1 var(--f-body);color:var(--muted);font-variant-numeric:tabular-nums}'+
      '.opt.is-right .oy{color:var(--ok)} .opt.is-wrong .oy{color:var(--bad)}'+
      '.q .oyn{font:500 .85rem/1.3 var(--f-body);color:var(--muted);text-align:center} .q .oyn b{color:var(--ink);font-variant-numeric:tabular-nums}';
    document.head.appendChild(st);
    const me=ben(), VK='kgs-oy-'+fp+'-'+o.lesson;
    let mine=store.get(VK); if(!mine||!mine.v||Date.now()-mine.t>FRESH) mine={t:Date.now(),v:{}};   // telefonun kendi oyları
    let qs={t:0,c:{}}, lastQ=0, qPubT=0, qq=Promise.resolve(), qReady=false;     // qs.c[kart]={a: hocanın açtığı şık, n:{şık:sayı}}
    const votes={};                                                  // hoca: votes[kart][telefon]=şık (kart açılana dek)
    const tally=k=>{ const n={}; Object.values(votes[k]||{}).forEach(v=>{ n[v]=(n[v]||0)+1; }); return n; };
    function badge(k,html){
      const c=quiz[k]; let b=c.q.querySelector('.oyn');
      if(!html){ if(b) b.remove(); return; }
      if(!b){ b=document.createElement('div'); b.className='oyn'; c.q.insertBefore(b,c.why); }
      b.innerHTML=html;
    }
    // açılmış kart: her şıkkın altında kaç kişi seçti, kartın altında doğru sayısı
    function paintCounts(k,n){
      const c=quiz[k], total=Object.values(n||{}).reduce((a,b)=>a+b,0);
      if(!total) return badge(k,'');
      let ok=0;
      c.o.querySelectorAll('.opt').forEach(b=>{
        const x=n[b.dataset.v]||0; if(b.classList.contains('is-right')) ok=x;
        let s=b.querySelector('.oy'); if(!s){ s=document.createElement('small'); s.className='oy'; b.appendChild(s); }
        s.textContent=x;
      });
      badge(k,'Doğru: <b>'+ok+' / '+total+'</b>');
    }
    function markMine(k){ const c=quiz[k], v=mine.v[k]; c.o.querySelectorAll('.opt').forEach(b=>b.classList.toggle('is-picked',b.dataset.v===v)); }
    // hoca: durumu gönder (açılışta hemen, oy gelince biraz bekleyip toplu)
    // hoca sayfası açılınca önce sunucudaki saklı durumu bekler (en çok 5 sn): erken bir oy yüzünden açık kartlar silinmesin
    setTimeout(()=>{ qReady=true; },5000);
    async function qSend(){
      qPubT=0;
      if(!qReady){ qPub(false); return; }
      const k={}; Object.keys(votes).forEach(x=>{ if(!qs.c[x]) k[x]=Object.keys(votes[x]).length; });
      const d={t:Date.now(),c:qs.c,k}; qs.t=lastQ=d.t;
      room.pub(T_Q,await imzala(key,d),true);
    }
    const qPub=now=>{ if(now){ clearTimeout(qPubT); qPubT=0; qq=qq.then(qSend).catch(()=>{}); } else if(!qPubT) qPubT=setTimeout(()=>{ qq=qq.then(qSend).catch(()=>{}); },800); };
    function onVote(m){
      let v; try{ v=JSON.parse(m); }catch(e){ return; }
      if(!on||!v||typeof v.p!=='string'||v.p.length>24||typeof v.k!=='string'||!quiz[v.k]||typeof v.v!=='string'||v.v.length>8) return;
      if(quiz[v.k].shown||qs.c[v.k]||!document.getElementById(v.k+'-'+v.v)) return;
      const box=votes[v.k]=votes[v.k]||{};
      if(box[v.p]===v.v) return;
      if(!(v.p in box)&&Object.keys(box).length>=300) return;
      box[v.p]=v.v;
      const n=Object.keys(box).length; badge(v.k,'<b>'+n+'</b> cevap');
      qPub(false);
    }
    async function qHear(m){
      const d=await coz(m,fp);
      if(!d||!d.c||!(d.t>lastQ)||Date.now()-d.t>FRESH) return;
      lastQ=d.t;
      if(host){ if(!on||qReady) return; qReady=true; qs.c={...d.c,...qs.c}; }   // hoca sayfayı yeniledi: açılmış kartlar geri gelir
      Object.keys(d.c).forEach(k=>{
        const c=quiz[k], r=d.c[k]; if(!c||!r) return;
        if(!c.shown) c.reveal(host?r.a:(mine.v[k]!=null?mine.v[k]:null));
        paintCounts(k,r.n||{});
      });
    }
    const liveNow=()=>fresh(last);
    function sendVote(k){ room.pub(T_V,JSON.stringify({p:me.id,k,v:mine.v[k]})); }
    // telefon: açılmamış kartlardaki oylar ara ara yeniden gider (hoca sayfayı yenilemiş olabilir)
    function resend(){ if(!liveNow()) return; Object.keys(mine.v).forEach(k=>{ if(quiz[k]&&!quiz[k].shown) sendVote(k); }); }
    if(!host){
      Object.keys(mine.v).forEach(k=>{ if(quiz[k]) markMine(k); });
      setInterval(resend,10000);
    }
    function pick(k,v){
      const c=quiz[k]; if(!c) return false;
      if(host){
        if(!on) return false;
        c.reveal(v);
        qs.c[k]={a:v,n:tally(k)}; paintCounts(k,qs.c[k].n); qPub(true);
        return true;
      }
      if(!liveNow()) return false;                    // canlı ders yokken alıştırma eskisi gibi tek başına çalışır
      if(c.shown) return true;
      mine.v[k]=v; mine.t=Date.now(); store.set(VK,mine);
      markMine(k); sendVote(k);
      badge(k,'Cevabın gitti. Hoca açınca sonuç görünür.');
      return true;
    }

    paint();
    impl={
      moved(k,st,fromP){
        if(host){ if(on) push(); }
        else if(!fromP&&follow&&fresh(last)){ follow=false; paint(); }
      },
      pick
    };
  })();
  return api;
}

// ------------------------------------------------------------------ kare kod (qrcode-generator, gerekince yüklenir)
function qrCiz(box,text,margin){
  if(!box) return;
  const draw=()=>{ try{ const qr=qrcode(0,'M'); qr.addData(text); qr.make();
    box.innerHTML=qr.createSvgTag({cellSize:4,margin:margin==null?1:margin,scalable:true}).replace(/fill="black"/g,'fill="currentColor"'); }catch(e){} };
  if(window.qrcode) return draw();
  let sc=document.getElementById('qrlib');
  if(!sc){ sc=document.createElement('script'); sc.id='qrlib'; sc.src='https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; document.head.appendChild(sc); }
  sc.addEventListener('load',draw);
}

window.Canli={destek,BASE,FRESH,KOD,store,rnd,anahtar,yeniAnahtar,imzala,coz,hashSinif,katilLink,panelLink,canli,hedef,liste,dersSinavi,ben,sinif,deste,qrCiz,baglan};
})();
