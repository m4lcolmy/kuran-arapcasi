/* Öğrencinin ilerlemesi ve tekrar takvimi. Yalnız bu tarayıcıda durur (localStorage), hiçbir yere gönderilmez.
   kgo-ogren = { surum:1, parca:{id:{adim,ekran,konular,bitti}}, son:"en son açılan parça", cevap:[…son 500], tekrar:{konu:{ara,gun,sira}}, tekrarGun }
   KURAL: yayımlanmış bir parça id'si ya da konu adı değiştirilmez; öğrencilerin kaydı onlara bağlıdır.
   Değişmesi şartsa eski ad → yeni ad ESKI tablosuna yazılır. Yeni konu adları ders ön ekiyle başlar: d7-cekim. */
window.Kayit=(function(){
'use strict';
const ANAHTAR='kgo-ogren', ARA=[1,3,7,14,30], EN_COK=8;
const ESKI={parca:{},konu:{}};
const tarih=(ek=0)=>{const d=new Date(); d.setDate(d.getDate()+ek); return [d.getFullYear(),d.getMonth()+1,d.getDate()].map((n,i)=>String(n).padStart(i?2:4,'0')).join('-');};
const gunFarki=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const nesne=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
function oku(){
  let ham=null, k=null; try{ ham=localStorage.getItem(ANAHTAR); k=JSON.parse(ham); }catch(e){}
  // okunamayan kayıt silinmez, kenara konur
  if(ham&&k!==nesne(k)){ try{ if(!localStorage.getItem(ANAHTAR+'-bozuk')) localStorage.setItem(ANAHTAR+'-bozuk',ham); }catch(e){} }
  k=nesne(k); k.surum=1; k.cevap=Array.isArray(k.cevap)?k.cevap:[];
  const temiz=(o,esle)=>{ const y={}; for(const [ad,x] of Object.entries(nesne(o))) if(x===nesne(x)){ const yeni=esle[ad]||ad; if(!y[yeni]||yeni===ad) y[yeni]=x; } return y; };
  k.parca=temiz(k.parca,ESKI.parca); k.tekrar=temiz(k.tekrar,ESKI.konu); if(ESKI.parca[k.son]) k.son=ESKI.parca[k.son];
  for(const t of Object.values(k.tekrar)){
    t.ara=Math.min(Math.max(Math.trunc(t.ara)||0,0),ARA.length-1);
    // telefonun saati yanlışken yazılmış uzak tarih konuyu yıllarca saklamasın
    if(!/^\d{4}-\d\d-\d\d$/.test(t.gun)||t.gun>tarih(ARA[ARA.length-1])) t.gun=tarih();
  }
  return k;
}
function yaz(f){ const k=oku(), r=f(k); try{localStorage.setItem(ANAHTAR,JSON.stringify(k));}catch(e){} return r; }
// günü gelmiş konular; gecerli = tekrar bankasındaki konu adları, bankada olmayan konu sıraya girmez.
// Aralığına göre en çok gecikmiş olan öndedir: 1 günlük konu, aynı gecikmedeki 30 günlük konudan önce gelir.
function gelenler(gecerli){
  const t=oku().tekrar, b=tarih(), oran=x=>(gunFarki(t[x].gun,b)+1)/ARA[t[x].ara];
  return Object.keys(t).filter(x=>gecerli.includes(x)&&t[x].gun<=b).sort((x,y)=>oran(y)-oran(x));
}
return {
  oku,yaz,tarih,
  // parça bitince konu takvime girer; çıkışta yanlış yapılan konu ertesi güne döner
  parcaBitti(konular){ yaz(k=>{ for(const [konu,iyi] of Object.entries(konular)){ const t=k.tekrar[konu]; if(!t) k.tekrar[konu]={ara:0,gun:tarih(ARA[0]),sira:0}; else if(!iyi){ t.ara=0; t.gun=tarih(ARA[0]); } } }); },
  // tekrar cevabı: ilk denemede, yardımsız doğruysa ara uzar (1, 3, 7, 14, 30 gün), değilse yarın.
  // Geç gelen öğrencide gerçekten geçen gün sayılır: 10 gün sonra bilen 3 güne değil 14 güne geçer.
  tekrarCevabi(konu,iyi){ yaz(k=>{
    const t=k.tekrar[konu]=k.tekrar[konu]||{ara:0,gun:tarih(),sira:0}, gecen=ARA[t.ara]+Math.max(0,gunFarki(t.gun,tarih())), i=ARA.findIndex(x=>x>gecen);
    t.ara=!iyi?0:i<0?ARA.length-1:i; t.gun=tarih(ARA[t.ara]);
  }); },
  // her çağrıda konunun sıradaki sorusu: aynı soru hemen geri gelmez
  siradaki(konu,adet){ return yaz(k=>{ const t=k.tekrar[konu]=k.tekrar[konu]||{ara:0,gun:tarih(ARA[0]),sira:0}, s=(t.sira||0)%adet; t.sira=s+1; return s; }); },
  tekrarBitti(){ yaz(k=>{ k.tekrarGun=tarih(); }); },
  // sıradaki tekrar: en çok 8 soru, az konu varsa konu başına iki soru. Kalanlar bekleyen() ile sayılır.
  bugun(gecerli){ const k=gelenler(gecerli).slice(0,EN_COK); return k.concat(k.slice(0,EN_COK-k.length)); },
  bekleyen(gecerli){ return gelenler(gecerli).length; }
};
})();
