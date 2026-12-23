/* Etkileşimli ders oynatıcısı. Bir parça = veri/<id>.json içindeki adımlar; her adımın türü aşağıdaki TUR tablosunda.
   Büyük kelimeler veri/kelimeler.json ve veri/cizim/<parça>.json'dan çizilir (araclar/ogren-kelime.py), ayetler veri/ayetler.json'dan gelir (araclar/ogren-ayet.py).
   ders.html?p=<id> bir parçayı, ders.html?tekrar o günün tekrar sorularını açar. */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const sahne=$('.sahne'), is=$('.is'), donut=$('.donut'), devam=$('.devam'), geri=$('.geri'), cik=$('.cik');
const AR=/[\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+)*/g;
// Arapçayı kendi yazı tipi ve yönüyle sarar; “el-şems” gibi tireli okunuşlar satır sonunda bölünmez
const ar=t=>t.replace(AR,m=>`<span class="ar" lang="ar">${m}</span>`).replace(/“[^”<>\s]*-[^”<>\s]*”/g,m=>`<span class="tek">${m}</span>`);
const el=(tag,cls,html)=>{const e=document.createElement(tag); if(cls) e.className=cls; if(html!=null) e.innerHTML=html; if(tag==='button') e.type='button'; return e;};
const ISARET={un:'ٌ',in:'ٍ',u:'ُ'}, ISARET_AD={un:'iki ötre',in:'iki esre',u:'tek ötre'};

let K, D, A, B, Z;                      // kelimeler, ders, ayetler, tekrar bankası, dizin
let no=0, tur=0;                        // adım numarası, ekran sayacı (eski zamanlayıcıları durdurur)
let ilerle=null;                        // ekran kendi içinde ilerliyorsa "Devam" bunu çalıştırır
let konular={}, ek=0;                   // bu oturumda sorulan konular (true = hepsi iyi), sona eklenen soru sayısı
const tekrar=new URLSearchParams(location.search).has('tekrar');
const karistir=l=>{ l=[...l]; for(let i=l.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [l[i],l[j]]=[l[j],l[i]]; } return l; };
const refYaz=r=>r.replace(/ \(\d\)$/,'');   // “Nûr, 35 (2)”: aynı ayetin kitaptaki ikinci parçası
const soruAl=konu=>{ const q=B[konu][Kayit.siradaki(konu,B[konu].length)]; return {tur:'sec',...q,konu,cikis:true,...(q.secenek&&{secenek:karistir(q.secenek)})}; };

// ------------------------------------------------------------------ büyük kelime
// ال Türkçede ayrı bir kelimeyle söylenmez ("o" ya da "bu" değildir); anlamın altında ne bildirdiği yazar
function anlam(o){ return !o.ad?'':o.bicim==='al'?`${o.ad}<small class="al">hangisi belli</small>`:`<span><b class="tn">bir</b> ${o.ad}</span><small>hangisi belli değil</small>`; }
function kelimeKur(o){
  const v=K.kelimeler[o.kelime], W=v.al.w, H=K.alt-K.ust;
  const kutu=el('div','kelime'), sozu=el('p','anlam');
  const g=(b,c)=>`<g class="b-${b}"><path d="${v[b].govde}"/>${['un','in','u'].map(s=>`<g class="p-son ${s==='u'?'':'tenvin'}" data-s="${s}"><path d="${v[b].son[s]}"/></g>`).join('')}</g>`;
  kutu.innerHTML=`<svg viewBox="0 ${K.ust} ${W} ${H}" role="img"><g class="kay">${g('sade')}${g('al')}<g class="p-bas"><path d="${v.al.bas}"/></g></g></svg>`;
  const svg=kutu.firstChild, kay=svg.querySelector('.kay'), bas=svg.querySelector('.p-bas');
  const api={kutu,sozu,v,W,
    goster(n){
      const al=n.bicim==='al';
      // iki biçimin sol ucu ortak: ال gelirken gövde yerinde kalır, kelime bütün olarak ortalanır
      kay.style.transform=`translateX(${al?0:(W-v.sade.w)/2}px)`;
      bas.classList.toggle('yok',!al);
      svg.querySelector('.b-al').style.display=al?'':'none';
      svg.querySelector('.b-sade').style.display=al?'none':'';
      svg.querySelectorAll('.p-son path').forEach(p=>p.classList.toggle('yok',p.parentNode.dataset.s!==n.son));
      sozu.innerHTML=anlam(n);
      svg.setAttribute('aria-label',(al?'ال takılı':'ال yok')+', sonunda '+(ISARET_AD[n.son]||'hareke yok')+(n.ad?': '+(al?'':'bir ')+n.ad:''));
    }};
  api.goster(o);
  return api;
}
// hazır çizim: veri dosyasındaki "cizim" yazımı (araclar/ogren-kelime.py'de açıklı)
function cizimKur(o){
  return el('div','kelime',cizimSvg(o.cizim));
}
// "ek" sınıfı kişi ekidir: harfler koyu kalır, arkasına leke konur
// dar: tabloda satırlar sık dursun diye üst ve alt boşluk kırpılır, taşan hareke yine görünür
function cizimSvg(kod,dar){
  const c=K.cizimler[kod], ust=dar?-660:K.ust, alt=dar?300:K.alt;
  return `<svg viewBox="0 ${ust} ${c.w} ${alt-ust}" role="img" aria-label="${c.metin}" lang="ar">${c.boya?`<path class="boya" d="${c.boya}"/>`:''}${Object.entries(c.parca).map(([p,d])=>`<path class="c-${p}" d="${d}"/>`).join('')}</svg>`;
}
// ar: terimin Arapçası, Türkçesinin karşısında durur
const anlamYaz=o=>o.ar?el('p','anlam terim',`<span>${o.anlam}</span>${ar(o.ar)}`):el('p','anlam',(o.anlam?`<span>${ar(o.anlam)}</span>`:'')+(o.alt?`<small>${ar(o.alt)}</small>`:''));
function sahneKur(o,etiket){
  sahne.replaceChildren(); sahne.classList.remove('kagit','renksiz');
  let k=null;
  if(o&&o.kelime){ k=kelimeKur(o); sahne.append(k.kutu,k.sozu); }
  else if(o&&o.cizim) sahne.append(cizimKur(o),anlamYaz(o));
  else if(o&&o.anlam){ sahne.append(anlamYaz(o)); return null; }
  else if(o&&o.cumle){ sahne.append(el('p','cumle',o.cumle)); return null; }
  if(etiket!==false) sahne.append(el('p','tur','Alıştırma örneği'));
  return k;
}

// ------------------------------------------------------------------ geri bildirim
// Arapça kelime ve anlamı, her çift kendi satırında
function satirlar(l){
  // satır bir terimi öğretiyorsa (ad) asıl bilgi odur: terim önde ve büyük, Arapça örnek karşısında
  if(l[0].ad) return el('dl','terimler',l.map(x=>`<div><dt>${x.ad}${x.tanim?`<small>${ar(x.tanim)}</small>`:''}</dt><dd>${x.cizim?cizimSvg(x.cizim):ar(x.yaz)}<span>${ar(x.anlam)}</span></dd></div>`).join(''));
  const d=el('dl','satirlar');
  for(const x of l) d.append(el('dt','',ar(x.yaz)),el('dd','',ar(x.anlam)+(x.etiket?`<small>${ar(x.etiket)}</small>`:'')));
  return d;
}
// çekim tablosu: {"baslik":[…], "satir":[[hücre…]…]}; hücre düz yazıdır ya da {"cizim","anlam"}
function tablo(t){
  const h=x=>typeof x==='string'?ar(x):(x.cizim?cizimSvg(x.cizim,true):'')+(x.anlam?`<span>${ar(x.anlam)}</span>`:'');
  return el('table','tablo'+(t.satir[0].length>3?' sik':'')+(t.satir[0][0].cizim?' ortali':''),(t.baslik?`<thead><tr>${t.baslik.map(x=>`<th scope="col">${x.ad?x.ad+ar(x.ar):ar(x)}</th>`).join('')}</tr></thead>`:'')+`<tbody>${t.satir.map(s=>`<tr>${s.map((x,i)=>i?`<td>${h(x)}</td>`:`<th scope="row">${h(x)}</th>`).join('')}</tr>`).join('')}</tbody>`);
}
function soruYaz(a){
  is.replaceChildren(el('h1','',ar(a.soru)));
  is.firstChild.tabIndex=-1;
  if(a.zamir) is.prepend(el('p','zamir',`${ar(a.zamir.yaz)}<small>${a.zamir.anlam}</small>`));   // sorulan kişi: Arapçası büyük, Türkçesi altında
  if(a.yonerge) is.append(el('p','yonerge',ar(a.yonerge)));
  if(a.ornekler) is.append(el('dl','ornekler',a.ornekler.map(x=>`<div><dt>${ar(x.yaz)}</dt><dd>${x.anlam}</dd></div>`).join('')));   // yan yana: alt alta dursa birinin esresi ötekinin üstünüyle karışır
}
// tur: dogru, az (doğru ama bitmedi), yanlis, ipucu, cevap. Renk tek başına söylemesin diye her birinin simgesi ve başlığı var
const SIMGE={dogru:'M5 12.5l4.5 4.5L19 7.5',yanlis:'M6.5 6.5l11 11M17.5 6.5l-11 11',ipucu:'M9 9.3a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.2-1.6 2.3M12 17.6v.1'}; SIMGE.az=SIMGE.cevap=SIMGE.dogru;
function bildir(tur,baslik,metin){
  donut.innerHTML=`<div class="bildirim ${tur}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12"/><path d="${SIMGE[tur]}"/></svg><p><strong>${baslik}</strong>${metin?`<span>${ar(metin)}</span>`:''}</p></div>`;
  gorunsun();
}
// uzun ekranda geri bildirim sabit düğmenin arkasında kalmasın
function gorunsun(){ requestAnimationFrame(()=>{ const f=donut.getBoundingClientRect().bottom-devam.getBoundingClientRect().top; if(f>0&&donut.firstChild) scrollBy({top:f+8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'}); }); }
function hazir(yazi){ devam.innerHTML=ar(yazi||'Devam'); devam.disabled=false; }
// bir sorunun gidişi: yanlışlar, ipucu, cevabı gösterme. coz() ekranı çözülmüş hâline getirir.
function gidis(a,coz){
  document.querySelectorAll('.yardim').forEach(y=>y.remove());
  let yanlis=0, ipucu=false, bitti=false;
  const y=el('div','yardim'), i=el('button','','İpucu'), c=el('button','','Cevabı göster');
  const kapat=(ornek,gosterildi)=>{
    bitti=true; y.remove(); hazir();
    if(!ornek) return;
    const konu=a.konu||D.konu, ilk=yanlis===0&&!gosterildi, iyi=ilk&&!ipucu;
    Kayit.yaz(k=>{ k.cevap.push({parca:D.id,konu,ornek,ilk,ipucu,gosterildi:!!gosterildi,gun:Kayit.tarih()}); k.cevap=k.cevap.slice(-500); });
    if(tekrar&&!a.ek&&(!(konu in konular)||!iyi)) Kayit.tekrarCevabi(konu,iyi);
    if(!a.ek){ konular[konu]=(konular[konu]!==false)&&iyi; if(!tekrar) Kayit.yaz(k=>{ (k.parca[D.id]=k.parca[D.id]||{}).konular=konular; }); }
    // yapılamayan konu, bitirmeden önce başka bir örnekle bir kez daha gelir
    if(!iyi&&!a.ek&&ek<3){ ek++; D.adimlar.push({...soruAl(konu),ek:true}); }
  };
  const g={
    get bitti(){return bitti;},
    yanlis(metin){ yanlis++; bildir('yanlis','Olmadı, tekrar dene',metin); },
    dogru(ornek){ bildir('dogru','Doğru',a.dogru); kapat(ornek); }};
  i.onclick=()=>{ ipucu=true; bildir('ipucu','İpucu',a.yardim); };
  c.onclick=()=>{ const o=coz(); bildir('cevap','Cevap',a.cevap||a.dogru); kapat(a.cikis&&o,true); devam.focus({preventScroll:true}); };
  y.append(i,c); donut.after(y);
  return g;
}
const isaretle=(b,ok,yazi)=>{ b.classList.remove('degil'); b.classList.add(ok?(yazi==='Cevap'?'cevap':'dogru'):'degil'); let d=b.querySelector('.durum'); if(!d) b.append(d=el('span','durum')); d.textContent=yazi||(ok?'✓ Doğru':'✗ Olmadı'); };

// ------------------------------------------------------------------ adım türleri
const TUR={
  // kavramı anlatır; "once" varsa öğrenci düğmeye basınca kelime o hâlden bu hâle iki adımda geçer:
  // önce ال gelir (tenvin hâlâ durur), sonra tenvin gider. Kendiliğinden oynamaz: göz metindeyken kaçırılır.
  anlat(a){
    if(a.sahne){
      sahneKur(a.sahne,!!a.sahne.cizim);
      if(a.metin) is.append(el('p','kural-metin',ar(a.metin)));
      if(a.tablo) is.append(tablo(a.tablo));
      if(a.satirlar) is.append(satirlar(a.satirlar));
      if(a.harfler) is.append(el('dl','harfler',a.harfler.map(h=>`<dt>${h.ad}</dt><dd lang="ar">${h.harf.split(' ').map(x=>`<span>${x}</span>`).join(' ')}</dd>`).join('')));
      hazir(); return;
    }
    const son={kelime:a.kelime,ad:a.ad,bicim:a.bicim,son:a.son}, k=sahneKur(a.once?{...son,...a.once}:son), bu=tur;
    is.append(el('p','kural-metin',ar(a.metin)));
    if(!a.once){ hazir(); return; }
    k.kutu.classList.add('agir');
    const b=el('button','tak',a.oynat); is.append(b);
    b.onclick=()=>{
      if(b.getAttribute('aria-disabled')==='true') return;
      b.setAttribute('aria-disabled','true');
      const sira=[[0,{...son,...a.once}],[b.dataset.izlendi?900:0,{...son,son:a.once.son,ad:''}],[1700,son]];
      let t=0;
      sira.forEach(([bekle,hal],i)=>setTimeout(()=>{
        if(bu!==tur) return;
        k.goster(hal);
        if(i===2){ b.dataset.izlendi=1; b.textContent='Tekrar göster'; b.removeAttribute('aria-disabled'); hazir(); }
      },t+=bekle));
    };
  },

  // anlamı değiştir, kelimenin değişmesini izle
  cevir(a){
    if(a.haller){
      const p=el('div','pano soz'), gor=new Set([0]); sahneKur(a.haller[0].sahne);
      a.haller.forEach((h,i)=>{
        const d=el('button','',ar(h.dugme)); d.setAttribute('aria-pressed',!i);
        d.onclick=()=>{ sahneKur(h.sahne); gor.add(i); [...p.children].forEach(x=>x.setAttribute('aria-pressed',x===d)); if(gor.size===a.haller.length) hazir(); };
        p.append(d);
      });
      is.append(p); return;
    }
    const n=b=>({kelime:a.kelime,ad:a.ad,bicim:b,son:b==='al'?'u':'un'}), k=sahneKur(n('sade'));
    const p=el('div','pano soz'), gor=new Set(['sade']);
    for(const b of ['sade','al']){
      const d=el('button','',b==='al'?a.ad:'<b class="tn">bir</b> '+a.ad); d.setAttribute('aria-pressed',b==='sade');
      d.onclick=()=>{ k.goster(n(b)); gor.add(b); [...p.children].forEach(x=>x.setAttribute('aria-pressed',x===d)); if(gor.size>1) hazir(); };
      p.append(d);
    }
    is.append(p);
  },

  // kelimenin başına, gövdesine, sonuna dokun
  dokun(a){
    const k=sahneKur({kelime:a.kelime,ad:a.ad,bicim:'al',son:'u'}), bulunan=new Set();
    k.kutu.classList.add('sade-renk');
    is.append(satirlar([a.once]));
    const bas=k.kutu.querySelector('.p-bas').getBBox(), son=k.kutu.querySelector('.b-al [data-s=u]').getBBox();
    const sonSag=Math.max(son.x+son.width+25,k.W*.24), basSol=bas.x-5, yuzde=x=>x/k.W*100;
    const yer={bas:[basSol,k.W+20],govde:[sonSag,basSol],son:[-20,sonSag]}, ad={bas:'Kelimenin başı',govde:'Kelimenin ortası',son:'Kelimenin sonu'};
    // vurgu dokunma alanını değil, değişen parçanın kendisini sarar
    const vurgula=y=>{
      const r=document.createElementNS('http://www.w3.org/2000/svg','path');
      r.setAttribute('class','boya'); r.setAttribute('d',k.v.al.boya[y]);
      k.kutu.querySelector('.kay').prepend(r); bulunan.add(y);
      k.kutu.classList.add('bulundu-'+y);
    };
    const s=gidis(a,()=>{ for(const y of ['bas','son']) if(!bulunan.has(y)) vurgula(y); });
    for(const y of ['bas','govde','son']){
      const b=el('button','bolge'); b.setAttribute('aria-label',ad[y]);
      b.style.left=yuzde(yer[y][0])+'%'; b.style.width=yuzde(yer[y][1]-yer[y][0])+'%';
      b.onclick=()=>{
        if(s.bitti||bulunan.has(y)) return;
        if(y==='govde'){ s.yanlis(a.govde); return; }
        vurgula(y);
        if(bulunan.size===2) s.dogru(); else bildir('az','Doğru. Bir yer daha var',a[y]);
      };
      k.kutu.append(b);
    }
  },

  // önce ال tak, sonra sonunu seç
  kur(a){
    const k=sahneKur({kelime:a.kelime,ad:a.ad,bicim:'sade',son:'un'}), dugme={};
    const t=el('button','tak',ar(a.tak)), p=el('div','pano son');
    // anlam yazısı, kelime tamamlanana kadar boş kalır
    const goster=e=>k.goster({kelime:a.kelime,bicim:'al',son:e,ad:e==='u'?a.ad:''});
    const tak=()=>{ t.remove(); is.querySelector('.yonerge').textContent=a.sonsoru; is.append(p); };
    const s=gidis(a,()=>{ if(t.isConnected) tak(); goster('u'); isaretle(dugme.u,true,'Cevap'); return a.kelime; });
    for(const e of ['un','in','u']){
      const b=dugme[e]=el('button','',`<span class="ar" lang="ar">${a.harf+ISARET[e]}</span>`); b.setAttribute('aria-label',ISARET_AD[e]);
      b.onclick=()=>{
        if(s.bitti) return;
        goster(e); isaretle(b,e==='u'); b.setAttribute('aria-label',ISARET_AD[e]+', '+(e==='u'?'doğru':'olmadı'));
        if(e==='u') s.dogru(a.cikis&&a.kelime); else s.yanlis(a.ipucu[e]);
      };
      p.append(b);
    }
    t.onclick=()=>{ goster('un'); tak(); donut.replaceChildren(); p.firstChild.focus({preventScroll:true}); };
    is.append(t);
  },

  // doğru şıkkı seç; seçilen kelime sahnede görünür
  sec(a){
    let k=sahneKur(a.sahne); const dogru=a.secenek.find(c=>c.dogru);
    if(!a.sahne) sahne.prepend(el('p','bos','Dokunduğun kelime burada büyür.'));
    const p=el('div','pano'+['uzun','soz','dortlu','gizli'].map(c=>a[c]?' '+c:'').join(''));
    const gor=c=>{
      if(!c.sahne||!(c.dogru||a.incele)) return;
      if(k&&c.sahne.kelime&&a.sahne&&a.sahne.kelime===c.sahne.kelime) k.goster(c.sahne); else k=sahneKur(c.sahne);
      if(c.sonra){ const w=k; setTimeout(()=>w.goster(c.sonra),1800); }   // ekran o sırada değişse de kelime son hâlini alır
    };
    const ac=()=>p.classList.remove('gizli');   // gizli: şıkların Türkçesi cevabı ele verir, cevaptan sonra görünür
    const g={...a}, s=gidis(g,()=>{
      ac(); if(a.kanit){ if(!yuva) kanitSor(); n.yer.forEach((_,i)=>bulunan.has(i)||goster(i)); }
      else { gor(dogru); isaretle(p.children[a.secenek.indexOf(dogru)],true,'Cevap'); }
      return dogru.yaz; });
    for(const c of a.secenek){
      const b=el('button','',(a.uzun?`<span>${ar(c.yaz)}</span>`:ar(c.yaz))+(c.alt?`<small>${c.alt}</small>`:''));
      b.onclick=()=>{
        if(s.bitti) return;
        gor(c); isaretle(b,!!c.dogru);
        if(!c.dogru) return s.yanlis(c.neden);
        ac(); if(a.kanit){ kanitSor(); bildir('az','Doğru. Şimdi yerini göster',a.kanit.gecis); is.querySelector('h1').focus({preventScroll:true}); } else s.dogru(a.cikis&&c.yaz);
      };
      p.append(b);
    }
    is.append(p);
    // kanit: cevaptan sonra öğrenci, bunu kelimenin neresinin söylediğine dokunur
    // {cizim: aranan yerleri [ek:…] ile işaretli yazım, yer:[{yaz,ad,bulundu}] sağdan sola, soru, yonerge, gecis, yardim, kok}
    const bulunan=new Set(), n=a.kanit; let kutu, yuva;
    function goster(i){
      const r=document.createElementNS('http://www.w3.org/2000/svg','path'); r.setAttribute('class','boya'); r.setAttribute('d',K.cizimler[n.cizim].yer[i].boya);
      kutu.querySelector('svg').prepend(r); bulunan.add(i); const y=yuva.children[i]; y.className='dolu'; y.innerHTML=ar(n.yer[i].yaz)+`<small>${n.yer[i].ad}</small>`;
      if(bulunan.size===n.yer.length&&dogru.sahne) sahneKur(dogru.sahne);
    }
    function kanitSor(){
      const c=K.cizimler[n.cizim], alan=c.yer.map((y,i)=>({i,sol:y.x[0]-20,sag:y.x[1]+20})).sort((x,y)=>x.sol-y.sol), l=[];
      g.yardim=n.yardim; soruYaz(n); yuva=el('ol','yuvalar',n.yer.map(()=>'<li>?</li>').join('')); is.append(yuva);
      sahneKur({cizim:n.cizim}); kutu=sahne.querySelector('.kelime'); kutu.querySelector('.boya').remove();
      // yan yana iki yerin sınırı ortadadır; uçtakiler dışa doğru genişler, aradaki harfler köktür
      alan.forEach((y,i)=>{ const s=alan[i+1]; if(s&&s.sol<y.sag) y.sag=s.sol=(y.sag+s.sol)/2; });
      if(alan[0].sol<150) alan[0].sol=-120; if(alan[alan.length-1].sag>c.w-150) alan[alan.length-1].sag=c.w+120;
      let x=-120; for(const y of alan){ if(y.sol-x>30) l.push({i:-1,sol:x,sag:y.sol}); l.push(y); x=y.sag; } if(c.w+120-x>30) l.push({i:-1,sol:x,sag:c.w+120});
      const dugme=l.reverse().map((y,j)=>{
        const b=el('button','bolge'); b.setAttribute('aria-label',`Kelimenin ${j+1}. yeri, sağdan`); b.style.left=y.sol/c.w*100+'%'; b.style.width=(y.sag-y.sol)/c.w*100+'%';
        b.onclick=()=>{
          if(s.bitti||bulunan.has(y.i)) return;
          dugme.forEach(z=>z.classList.remove('degil'));
          if(y.i<0){ b.classList.add('degil'); s.yanlis(n.kok); return; }
          goster(y.i); if(bulunan.size===n.yer.length) s.dogru(a.cikis&&dogru.yaz); else bildir('az','Doğru. Bir yer daha var',n.yer[y.i].bulundu);
        };
        kutu.append(b); return b;
      });
    }
  },

  // ayette kelimelere dokun. Ayet mushaftaki gibi renksiz gelir; kelime bulununca Arapçası ve mealdeki karşılığı
  // aynı renkle açılır, soru bitince bütün renkler görünür (.w1-.w9). Böylece kelime renkten değil yazılışından bulunur.
  ayet(a){
    sahne.replaceChildren(); sahne.classList.add('kagit','renksiz');
    const v=A[a.ref], hedef=a.hedef.map(h=>v.ayet.findIndex(x=>x[0]===h));
    const p=el('p','ar ayet'), bulunan=new Set(), dugme=[]; p.lang='ar';
    const m=el('p','meal','“'+v.meal.map(([t,w])=>w?`<span class="w${w}">${t}</span>`:t).join('')+'”');
    // birden çok kelime aranıyorsa her biri için bir yuva: bulunan, ayetteki sırasıyla (sağdan sola) yazılır
    const yuva=hedef.length>1?el('ol','yuvalar',hedef.map(()=>'<li>?</li>').join('')):null; if(yuva) is.append(yuva);
    const bul=i=>{
      if(!bulunan.has(i)&&yuva){ const y=yuva.children[[...hedef].sort((a,b)=>a-b).indexOf(i)]; y.className='dolu'; y.innerHTML=ar(v.ayet[i][0]); }
      bulunan.add(i); dugme[i].classList.add('dogru'); dugme[i].setAttribute('aria-pressed','true');
      sahne.querySelectorAll('.w'+v.ayet[i][1]).forEach(x=>x.classList.add('acik'));
      if(bulunan.size===hedef.length) sahne.classList.remove('renksiz');
    };
    const s=gidis(a,()=>{ dugme.forEach(x=>x.classList.remove('degil')); hedef.forEach(bul); return a.ref; });
    v.ayet.forEach(([t,w],i)=>{
      const b=el('button',w?'w'+w:'',t); dugme.push(b);
      b.onclick=()=>{
        if(s.bitti||bulunan.has(i)) return;
        dugme.forEach(x=>x.classList.remove('degil'));
        if(!hedef.includes(i)){ b.classList.add('degil'); s.yanlis(a.ipucu[t]||a.ipucu['*']); return; }
        bul(i);
        if(bulunan.size===hedef.length) s.dogru(a.cikis&&a.ref); else bildir('az',hedef.length-bulunan.size===1?'Doğru. Bir tane daha var':`Doğru. ${hedef.length-bulunan.size} tane daha var`,a.bulundu[t]);
      };
      p.append(b,' ');
    });
    sahne.append(p,m,el('p','ref',refYaz(a.ref)));
  },

  // mealdeki boşluğu doldur: işaretli Arapça kelime ne diyor? Ayet renksiz gelir, her boşluk dolunca o kelimenin rengi açılır
  // bosluk: [{w: ayetler.json'daki renk numarası, secenek, yardim, bulundu}]
  meal(a){
    sahne.replaceChildren(); sahne.classList.add('kagit','renksiz');
    const v=A[a.ref], g={...a}, l=a.bosluk, p=el('p','ar ayet',v.ayet.map(([t,w])=>`<span class="soz${w?' w'+w:''}">${t}</span>`).join(' ')); p.lang='ar';
    const m=el('p','meal','“'+v.meal.map(([t,w])=>l.some(b=>b.w===w)?`<span class="bosluk w${w}">?</span>`:w?`<span class="w${w}">${t}</span>`:t).join('')+'”');
    sahne.append(p,m,el('p','ref',refYaz(a.ref)));
    const yer=n=>[p.querySelectorAll('.w'+l[n].w),m.querySelector('.w'+l[n].w)], pano=el('div','pano soz'); let n=0; is.append(pano);
    const koy=()=>{
      const [k,b]=yer(n); b.textContent=v.meal.find(x=>x[1]===l[n].w)[0]; b.classList.remove('bosluk','soran'); b.classList.add('acik'); k.forEach(x=>{ x.classList.remove('soran'); x.classList.add('acik'); });
      n++; if(n<l.length) kur(); else { pano.remove(); sahne.classList.remove('renksiz'); }
    };
    const s=gidis(g,()=>{ while(n<l.length) koy(); return a.ref; });
    function kur(){
      const [k,b]=yer(n); [b,...k].forEach(x=>x.classList.add('soran')); g.yardim=l[n].yardim; pano.replaceChildren();
      for(const c of l[n].secenek){
        const d=el('button','',c.yaz);
        d.onclick=()=>{
          if(s.bitti) return;
          if(!c.dogru){ isaretle(d,false); s.yanlis(c.neden); return; }
          const ilk=l[n].bulundu; koy(); if(n===l.length) s.dogru(a.cikis&&a.ref); else bildir('az','Doğru. Bir boşluk daha var',ilk);
        };
        pano.append(d);
      }
    }
    kur();
  },

  // bitişik yazılmış kelimeyi parçalarına ayır, sonra her parçanın ne dediğini seç
  // harf: harekesiyle harfler; kes: kaçıncı harften sonra ayrılır; kok: kökün içinden kesilince; parca: [{secenek, yardim}] sağdan sola
  // secenek yerine yalnız "yaz" taşıyan parça sorulmaz: anlamı kelime ayrılınca kendiliğinden yazılır
  bol(a){
    sahne.replaceChildren(); sahne.classList.remove('kagit','renksiz');
    const h=a.harf, k=el('div','sozcuk ar',h.join('')), an=el('p','anlam'), g={...a}, kes=new Set(), l=a.parca; k.lang='ar'; sahne.append(k,an); let i=0, yuva=null;
    // ayrılan parça bitişik yazılışını korusun diye görünmez birleştirici alır; elif, dâl, râ, vâv soluna bitişmez
    const bitmez=/^[اأإآدذرزو]/, zwj='\u200D', yaz=(b,s)=>(b&&!bitmez.test(h[b-1])?zwj:'')+h.slice(b,s).join('')+(s<h.length&&!bitmez.test(h[s-1])?zwj:'');
    const serit=el('div','serit',h.map(x=>`<span class="ar" lang="ar">${x}</span>`).join('')), pano=el('div','pano soz');
    const ciz=()=>{ const s=[0,...[...kes].sort((x,y)=>x-y),h.length]; k.replaceChildren(...s.slice(1).map((y,j)=>el('span','parca',yaz(s[j],y)))); kes.forEach(x=>serit.children[x].classList.add('ayri')); };
    const doldur=j=>{ const y=yuva.children[j]; y.className='dolu'; y.innerHTML=`<span dir="ltr">${l[j].yaz||l[j].secenek.find(c=>c.dogru).yaz}</span>`; }, atla=()=>{ while(i<l.length&&!l[i].secenek) i++; };
    const koy=()=>{ doldur(i); i++; atla(); if(i<l.length) kur(); else { pano.remove(); is.querySelector('h1').innerHTML=a.soru; k.querySelectorAll('.soran').forEach(x=>x.classList.remove('soran')); an.innerHTML=a.anlam; } };
    const anlamSor=()=>{ serit.remove(); is.querySelector('.yonerge')?.remove(); yuva=el('ol','yuvalar',l.map(()=>'<li>?</li>').join('')); is.querySelector('h1').textContent='İşaretli parça ne diyor?'; is.append(yuva,pano); l.forEach((x,j)=>x.secenek||doldur(j)); atla(); kur(); };
    const s=gidis(g,()=>{ if(!yuva){ a.kes.forEach(x=>kes.add(x)); ciz(); anlamSor(); } while(i<l.length) koy(); return a.soru; });
    for(let n=1;n<h.length;n++){
      const b=el('button','kesim'); b.style.right=n/h.length*100+'%'; b.setAttribute('aria-label',`${n}. harften sonra ayır`);
      b.onclick=()=>{
        if(s.bitti) return;
        serit.querySelectorAll('.kesim').forEach(x=>x.classList.remove('degil'));
        if(!a.kes.includes(n)){ b.classList.add('degil'); s.yanlis(a.kok); return; }
        kes.add(n); ciz(); b.remove();
        if(kes.size<a.kes.length) bildir('az','Doğru. Bir yer daha var',a.bulundu[n]); else { anlamSor(); bildir('az','Doğru yerlerden ayırdın',l.filter(x=>x.secenek).length>1?'Şimdi her parçanın ne dediğini seç.':'Şimdi işaretli parçanın ne dediğini seç.'); }
      };
      serit.append(b);
    }
    function kur(){
      k.querySelectorAll('.parca').forEach((x,j)=>x.classList.toggle('soran',j===i)); g.yardim=l[i].yardim; pano.replaceChildren();
      for(const c of l[i].secenek){
        const d=el('button','',c.yaz);
        d.onclick=()=>{ if(s.bitti) return; if(!c.dogru){ isaretle(d,false); s.yanlis(c.neden); return; } koy(); if(i===l.length) s.dogru(a.cikis&&a.soru); else donut.replaceChildren(); };
        pano.append(d);
      }
    }
    is.append(serit);
  },

  // kelimeleri tek tek grubuna ayır; gizli: anlam ancak cevaptan sonra görünür
  ayir(a){
    const goster=i=>{
      const w=a.kelimeler[i], bas={cizim:w.cizim,anlam:a.gizli?'':w.anlam}, p=el('div',a.gruplar[0].alt?'pano':'pano soz'+(a.gruplar.length>3?' dortlu':''));
      sahneKur(bas); donut.replaceChildren(); devam.disabled=true; is.querySelector('.pano')?.remove();
      const kalan=a.kelimeler.length-1-i; let sayi=is.querySelector('.sayi'); if(!sayi) is.append(sayi=el('p','sayi'));
      sayi.textContent=`${i+1} / ${a.kelimeler.length}`;
      const bitir=()=>{ if(a.gizli||w.isaret) sahneKur({cizim:w.isaret||w.cizim,anlam:w.anlam});   // isaret: aynı kelime, cevabı söyleyen yeri lekeli ya da renkli
        ilerle=kalan?()=>goster(i+1):null; };
      const s=gidis({yardim:a.yardim,dogru:w.dogru,cikis:a.cikis,konu:w.konu||a.konu},()=>{ bitir(); isaretle(p.children[w.grup],true,'Cevap'); return w.cizim; });
      a.gruplar.forEach((g,n)=>{
        const b=el('button','',g.alt?ar(g.yaz)+`<small>${g.alt}</small>`:ar(g));
        b.onclick=()=>{
          if(s.bitti) return;
          isaretle(b,n===w.grup);
          if(n!==w.grup){ s.yanlis(w.neden); return; }
          bitir(); s.dogru(a.cikis&&w.cizim); if(kalan) devam.textContent='Sıradaki kelime';
        };
        p.append(b);
      });
      sayi.before(p);
    };
    goster(0);
  },

  // tabloyu doldur: sıradaki satırın fiilini aşağıdaki taşlardan seç; aynı taş iki satıra gelebilir. "hazir" satır baştan doludur, sorulmaz
  doldur(a){
    sahneKur(a.sahne,false);
    const t=tablo({baslik:a.baslik,satir:a.satirlar.map(s=>[...s.hucre,'?'])}), p=el('div','pano dortlu tas'), yer=[...t.tBodies[0].rows].map(r=>r.lastChild);
    // satırlar ve taşlar her seferinde karışık gelir: sırayla basarak dolmasın
    const sira=karistir(a.satirlar.map((_,i)=>i).filter(i=>!a.satirlar[i].hazir)); let n=0;
    a.satirlar.forEach((x,i)=>{ if(x.hazir){ yer[i].className='dolu'; yer[i].innerHTML=cizimSvg(x.cizim,true); } });
    const koy=()=>{ const y=yer[sira[n]]; y.className='dolu'; y.innerHTML=cizimSvg(a.satirlar[sira[n]].cizim,true); n++; if(n<sira.length) yer[sira[n]].className='sira'; };
    const s=gidis(a,()=>{ while(n<sira.length) koy(); p.hidden=true; });
    yer[sira[0]].className='sira';
    for(const i of karistir(a.taslar.map((_,i)=>i))){
      const b=el('button','',ar(a.taslar[i]));
      b.onclick=()=>{
        if(s.bitti) return;
        [...p.children].forEach(y=>y.classList.remove('degil'));
        const h=a.satirlar[sira[n]]; if(h.tas!==i){ b.classList.add('degil'); s.yanlis(h.neden); return; }
        koy(); if(n===sira.length){ p.hidden=true; s.dogru(); } else donut.replaceChildren();
      };
      p.append(b);
    }
    is.append(t,p);
  },

  // bir fiili basamak basamak başka bir çekime çevir: her doğru parça sahnedeki kelimeye işler, yuvada da yerini alır
  // basamak: {soru, secenek:[{yaz,dogru,neden}], yardim, sahne}; "yer" parçanın kelimedeki sırasıdır (sağdan), yazılmazsa basamağın sırası
  fiilkur(a){
    sahneKur(a.sahne);
    const g={...a}, l=a.basamak, yuva=el('ol','yuvalar',l.map(()=>'<li>?</li>').join('')), sor=el('h2','basamak'), p=el('div','pano'); let n=0;
    const koy=()=>{
      const y=yuva.children[l[n].yer??n]; y.className='dolu'; y.innerHTML=ar(l[n].secenek.find(c=>c.dogru).yaz);
      sahneKur(l[n].sahne); n++; if(n<l.length) kur(); else { sor.remove(); p.remove(); }
    };
    const s=gidis(g,()=>{ while(n<l.length) koy(); return a.soru; });
    function kur(){
      const b=l[n]; sor.innerHTML=ar(b.soru); g.yardim=b.yardim; p.replaceChildren();
      for(const c of b.secenek){
        const d=el('button','',ar(c.yaz));
        d.onclick=()=>{
          if(s.bitti) return;
          if(!c.dogru){ isaretle(d,false); s.yanlis(c.neden); return; }
          koy(); if(n===l.length) s.dogru(a.cikis&&a.soru); else { donut.replaceChildren(); p.firstChild.focus({preventScroll:true}); }
        };
        p.append(d);
      }
    }
    kur(); is.append(yuva,sor,p);
  },

  // kelimeleri sırayla dizip tamlama kur
  diz(a){
    const yuva=el('p','ar diz'), konan=[], p=el('div','pano dortlu'); yuva.lang='ar';
    const ciz=()=>{ yuva.innerHTML=a.sira.map((_,i)=>i in konan?`<span>${a.taslar[konan[i]]}</span>`:'<span class="bos-yuva" aria-label="boş yer"></span>').join(' '); };
    sahne.replaceChildren(yuva); ciz();
    const bitir=()=>sahneKur(a.sahne);
    const s=gidis(a,()=>{ a.sira.forEach(i=>isaretle(p.children[i],true,'Cevap')); bitir(); });
    a.taslar.forEach((t,i)=>{
      const b=el('button','',ar(t));
      b.onclick=()=>{
        const n=konan.length;
        if(s.bitti||konan.includes(i)) return;
        if(a.sira[n]!==i){ isaretle(b,false); s.yanlis(a.ipucu[n][i]||a.ipucu[n]['*']); return; }
        konan.push(i); ciz(); isaretle(b,true,n?'İkinci':'Birinci');
        if(konan.length===a.sira.length){ bitir(); s.dogru(); } else bildir('az','Doğru. Şimdi ikinci kelime','Arkasından hangi kelime gelir?');
      };
      p.append(b);
    });
    is.append(p);
  },

  // parça bir ayetle biter: öğrenilen yerler sağdan sola sırayla aydınlanır, meal istenince gelir
  son(a){
    if(a.ayet){
      const v=A[a.ayet.ref], p=el('p','ar ayet'), b=el('button','goster','Meali göster'); let i=0; p.lang='ar';
      p.innerHTML=v.ayet.map(([t])=>`<span class="soz${a.ayet.goster.includes(t)?` tani" style="--sira:${i++}`:''}">${t}</span>`).join(' ');
      const alt=el('div','alt-satir'); alt.append(el('p','ref',refYaz(a.ayet.ref)),b);
      b.onclick=()=>{ b.remove(); alt.before(el('p','meal','“'+v.meal.map(x=>x[0]).join('')+'”')); };
      sahne.replaceChildren(p,alt); sahne.classList.remove('kagit','renksiz');
    } else sahneKur(a.sahne,false);
    if(a.metin) is.append(el('p','yonerge',ar(a.metin)));
    if(a.tablo) is.append(tablo(a.tablo));
    if(a.satirlar) is.append(satirlar(a.satirlar));
    // sıradaki parça aynı dersten gelir; ders bitince öğrenci sonraki dersi kendi seçer
    const liste=ders?ders.parcalar.filter(p=>p.id):[], s=liste[liste.findIndex(x=>x.id===D.id)+1];
    const kalan=ders&&!s?ders.parcalar.filter(p=>!p.id).length:0;
    if(kalan) is.append(el('p','kalan',`Bu dersin ${kalan} parçası daha hazırlanıyor.`));
    const y=el('div','yardim');
    if(!tekrar){ const b=el('button','','Baştan çalış'); b.onclick=()=>location.reload(); y.append(b); }
    if(s) y.append(el('a','','Bütün parçalar')), y.lastChild.href=evi;
    if(tekrar&&Kayit.bekleyen(Object.keys(B))) y.append(el('a','','Tekrara devam et')), y.lastChild.href='ders.html?tekrar';
    donut.after(y);
    hazir(s?'Sıradaki: '+s.ad:'Bütün dersler');
    ilerle=()=>{ location.href=s?'ders.html?p='+s.id:'./'; };
  }
};

// ------------------------------------------------------------------ akış
// Geri dönülünce soru bırakıldığı hâliyle gelir: çözülen çözülmüş durur, yeniden sorulup yeniden kaydedilmez.
// Anlatım ekranları saklanmaz, baştan çizilir (animasyonu yarıda kalmasın).
const sakli=[]; let ileri=0;             // ileri: bu oturumda varılan en ileri ekran
function sakla(){
  const a=D.adimlar[no]; if(!tur||!a||a.tur==='anlat'||a.tur==='cevir') return;
  sakli[no]={sahne:[...sahne.childNodes],sinif:sahne.className,is:[...is.childNodes],donut:[...donut.childNodes],yardim:$('.yardim'),yazi:devam.innerHTML,kapali:devam.disabled,ilerle};
}
function geriKoy(s){
  sahne.replaceChildren(...s.sahne); sahne.className=s.sinif; is.replaceChildren(...s.is); donut.replaceChildren(...s.donut);
  if(s.yardim) donut.after(s.yardim);
  devam.innerHTML=s.yazi; devam.disabled=s.kapali; ilerle=s.ilerle;
}
function ac(n,odak){
  sakla(); no=n; tur++; ilerle=null;
  const bitti=n>=D.adimlar.length, a=bitti?{...D.son,tur:'son'}:D.adimlar[n];
  devam.disabled=true; devam.textContent='Devam'; donut.replaceChildren();
  donut.hidden=['anlat','cevir','son'].includes(a.tur);      // bu ekranlarda geri bildirim yok, yer kaplamasın
  $('.ders').classList.toggle('dar',!!a.dar); $('.ders').classList.toggle('sahnesiz',a.tur==='doldur'); $('.ders').classList.toggle('bitis',a.tur==='son'); $('.ders').classList.toggle('ayetli',!!a.ayet); $('.ders').classList.toggle('ferah',!!a.ayet&&!a.tablo&&A[a.ayet.ref].ayet.length<((a.satirlar||[]).length>2?4:8)); document.querySelectorAll('.yardim').forEach(y=>y.remove());
  geri.hidden=!n;
  if(bitti&&!tekrar) Kayit.parcaBitti(konular);
  if(bitti&&tekrar&&asil){
    Kayit.tekrarBitti(); const n=Kayit.bekleyen(Object.keys(B));
    if(n) Object.assign(a,{soru:`${asil} soruyu bitirdin.`,metin:`${n} konu daha bekliyor. Şimdi devam edebilir ya da yarına bırakabilirsin.`});
  }
  if(sakli[n]) geriKoy(sakli[n]);
  else { soruYaz(a); TUR[a.tur](a); if(n<ileri) hazir(); }   // daha önce geçilen ekran yolu kapatmaz
  const i=$('.ilerleme'); i.setAttribute('aria-valuemax',D.adimlar.length); i.setAttribute('aria-valuenow',n); i.firstChild.style.width=n/D.adimlar.length*100+'%';
  // geri dönüp bakmak, kalınan yeri geriye almaz
  if(!tekrar&&n>=ileri) Kayit.yaz(k=>{ k.son=D.id; const p=k.parca[D.id]=k.parca[D.id]||{}; p.adim=bitti?0:Math.min(n,asil-1); p.ekran=bitti?'':D.adimlar[p.adim].soru; if(bitti){ p.bitti=p.bitti||Kayit.tarih(); delete p.konular; } });
  ileri=Math.max(ileri,n);
  scrollTo(0,0);
  if(odak) is.querySelector('h1').focus({preventScroll:true});
}
devam.onclick=()=>{ const f=ilerle; ilerle=null; f?f():git(no+1); };
// her ekran tarayıcı geçmişine yazılır: telefonun ve tarayıcının geri tuşu da dersten çıkmaz, önceki ekrana döner
let derin=0;                            // geçmişte bu ekranın gerisinde kalan ders ekranı sayısı
function git(n){ derin++; history.pushState({no:n,derin},''); ac(n,true); }
geri.onclick=()=>{ if(derin) history.back(); else { history.replaceState({no:no-1,derin:0},''); ac(no-1,true); } };
addEventListener('popstate',e=>{
  const s=e.state; if(!D||!s) return;
  if(s.no>ileri){ history.back(); return; }   // “Baştan çalış”tan önceki ekranlar
  derin=s.derin; ac(s.no,true);
});

let ders=null, evi='./';                // parçanın dersi (dizinden) ve o dersin sayfası
let asil=0;                             // eklenen sorular hariç adım sayısı
const id=(new URLSearchParams(location.search).get('p')||'ders1-tur').replace(/[^\w-]/g,'');
const al=f=>fetch('veri/'+f+'.json',{cache:'no-cache'}).then(r=>{ if(!r.ok) throw r.status; return r.json(); });
Promise.all([al('kelimeler'),al('ayetler'),al('tekrar'),al('dizin'),tekrar?null:al(id),tekrar?null:al('cizim/'+id)]).then(async([k,a,b,z,d,c])=>{
  K=k; A=a; B=b; Z=z; K.cizimler=c||{};
  if(tekrar){
    const l=Kayit.bugun(Object.keys(B)); Object.assign(K.cizimler,...await Promise.all(l.map(x=>al('cizim/t-'+x))));
    D={id:'tekrar',adimlar:l.map(soruAl),son:{sahne:{anlam:'Bugünlük bu kadar'},soru:l.length?'Tekrarı bitirdin.':'Bugün tekrar yok.',metin:l.length?'Yapamadıkların yarın, yaptıkların birkaç gün sonra başka örneklerle gelir.':'Bir parça bitirdiğinde soruları ertesi gün buraya gelir.'}};
  } else { D=d; ders=Z.bolumler.flatMap(b=>b.dersler).find(x=>x.parcalar&&x.parcalar.some(p=>p.id===d.id)); if(ders) evi='./?ders='+ders.no; }
  cik.href=evi;
  // doğru şık hep aynı yerde durmasın: şıklar her açılışta karışır (dosyadaki sıra önemsizdir)
  if(!tekrar) for(const a of D.adimlar) for(const o of [a,...(a.bosluk||[]),...(a.basamak||[]),...(a.tur==='bol'?a.parca:[])]) if(o.secenek) o.secenek=karistir(o.secenek);
  asil=D.adimlar.length;
  $('.yer').innerHTML=tekrar?'Bugünkü tekrar':`${d.ders}, ${ar(d.baslik)}`;
  document.title=(tekrar?'Bugünkü tekrar':`${d.baslik} (${d.ders})`)+", Kur'an Arapçası";
  const p=!tekrar&&Kayit.oku().parca[D.id]; let n=p&&p.adim>0?Math.min(p.adim,asil-1):0;
  // kalınan ekran sorusundan bulunur: derse sonradan ekran eklenirse sıra numarası kayar
  if(n&&p.ekran){ const l=D.adimlar.map((a,i)=>a.soru===p.ekran?i:-1).filter(i=>i>=0).sort((x,y)=>Math.abs(x-n)-Math.abs(y-n)); if(l.length) n=l[0]; }
  if(n&&p.konular) konular={...p.konular};
  history.replaceState({no:n,derin:0},''); ileri=n; ac(n,false);
}).catch(e=>{ console.error(e); is.innerHTML=(e===404?'<h1>Bu ders burada değil.</h1><p class="yonerge">Adresi değişmiş olabilir.</p>':'<h1>Ders açılamadı.</h1><p class="yonerge">Bağlantını kontrol edip sayfayı yenile.</p>')+'<p class="yonerge"><a href="./">Bütün dersler</a></p>'; });
})();
