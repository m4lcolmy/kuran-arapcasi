/* Öğrencinin ilerlemesi ve tekrar takvimi. Yalnız bu tarayıcıda durur (localStorage), hiçbir yere gönderilmez.
   kgo-ogren = { parca:{id:{adim,bitti}}, son:"en son açılan parça", cevap:[…son 500], tekrar:{konu:{ara,gun,sira}}, tekrarGun } */
window.Kayit=(function(){
'use strict';
const ANAHTAR='kgo-ogren', ARA=[1,3,7,14,30], EN_COK=4;
const tarih=(ek=0)=>{const d=new Date(); d.setDate(d.getDate()+ek); return [d.getFullYear(),d.getMonth()+1,d.getDate()].map((n,i)=>String(n).padStart(i?2:4,'0')).join('-');};
function oku(){ let k; try{k=JSON.parse(localStorage.getItem(ANAHTAR));}catch(e){} k=k||{}; k.parca=k.parca||{}; k.cevap=k.cevap||[]; k.tekrar=k.tekrar||{}; return k; }
function yaz(f){ const k=oku(), r=f(k); try{localStorage.setItem(ANAHTAR,JSON.stringify(k));}catch(e){} return r; }
return {
  oku,yaz,tarih,
  // parça bitince konu takvime girer; çıkışta yanlış yapılan konu ertesi güne döner
  parcaBitti(konular){ yaz(k=>{ for(const [konu,iyi] of Object.entries(konular)){ const t=k.tekrar[konu]; if(!t) k.tekrar[konu]={ara:0,gun:tarih(ARA[0]),sira:0}; else if(!iyi){ t.ara=0; t.gun=tarih(ARA[0]); } } }); },
  // tekrar cevabı: ilk denemede, yardımsız doğruysa ara uzar (1, 3, 7, 14, 30 gün), değilse yarın
  tekrarCevabi(konu,iyi){ yaz(k=>{ const t=k.tekrar[konu]=k.tekrar[konu]||{ara:0,sira:0}; t.ara=iyi?Math.min(t.ara+1,ARA.length-1):0; t.gun=tarih(ARA[t.ara]); }); },
  // her çağrıda konunun sıradaki sorusu: aynı soru hemen geri gelmez
  siradaki(konu,adet){ return yaz(k=>{ const t=k.tekrar[konu]=k.tekrar[konu]||{ara:0,gun:tarih(ARA[0]),sira:0}, s=(t.sira||0)%adet; t.sira=s+1; return s; }); },
  tekrarBitti(){ yaz(k=>{ k.tekrarGun=tarih(); }); },
  // bugün sorulacak konular, günde bir kez, en çok 4 soru; az konu varsa konu başına iki soru
  bugun(){
    const o=oku(), t=o.tekrar; if(o.tekrarGun===tarih()) return [];
    const k=Object.keys(t).filter(x=>t[x].gun<=tarih()).sort((a,b)=>t[a].gun<t[b].gun?-1:1).slice(0,EN_COK);
    return k.concat(k.slice(0,EN_COK-k.length));
  }
};
})();
