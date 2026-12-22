
const crypto=require('crypto');
const primary='a7f3b9c2e8d4f1a6b5c9e2d7f4a8b3c6e1d9f7a4b2c8e5d3f9a6b4c1e7d2f8a5';
const secondary='d3f8a5b2c9e6d1f7a4b8c5e2d9f3a6b1c7e4d8f2a9b5c3e7d4f1a8b6c2e9d5f3';
const info='tmdbId:96677|imdbId:tt2531336|seasonId:1|episodeId:1';
const secret=crypto.createHmac('sha256',secondary).update(crypto.createHmac('sha256',primary).update(info).digest('hex')).digest('hex');

const decrypt=(d)=>{
  const key=crypto.pbkdf2Sync('a1b2c3d4e4f6477658455678901477567890abcdef1234567890abcdef123456', Buffer.from(d.salt,'hex'), 100000, 32, 'sha256');
  const dec=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(d.cin,'hex'));
  dec.setAuthTag(Buffer.from(d.mao,'hex'));
  const out=Buffer.concat([dec.update(Buffer.from(d.encrypted,'hex')),dec.final()]);
  return JSON.parse(out.toString('utf8'));
};
const H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Origin':'https://cinemaos.in','Referer':'https://cinemaos.in/player/96677/1/1','Accept':'application/json'};
(async()=>{
for(const id of ['mb2','f8','pk','ntm','lm','z2','hx','q4','vn','vf']){
 const q=new URLSearchParams({type:'tv',tmdbId:'96677',imdbId:'tt2531336',seasonId:'1',episodeId:'1',t:'Lupin',ry:'2021',secret,_st:"1798004374.ca9e604783655d9f24e6496a1285673f2a0d288361d4a484326fcd74206b3b0c",scraper:id});
 try{
  const r=await fetch('https://cinemaos.in/api/relay/scrape?'+q,{headers:H});
  const t=await r.text();
  console.log(id,r.status,'len',t.length);try{const j=JSON.parse(t);if(j.data){const d=decrypt(j.data);console.log('  SOURCES',JSON.stringify(d.sources||d).slice(0,700));}else console.log('  RAW',t.slice(0,120));}catch(e){console.log('  ERR',e.message)}
 }catch(e){console.log(id,'ERR',e.message)}
}
})();
