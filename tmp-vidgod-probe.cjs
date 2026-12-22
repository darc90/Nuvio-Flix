
const crypto=require('crypto');const fs=require('fs');
const PRIMARY='a7f3b9c2e8d4f1a6b5c9e2d7f4a8b3c6e1d9f7a4b2c8e5d3f9a6b4c1e7d2f8a5';
const SECONDARY='d3f8a5b2c9e6d1f7a4b8c5e2d9f3a6b1c7e4d8f2a9b5c3e7d4f1a8b6c2e9d5f3';
const H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Origin':'https://cinemaos.in','Referer':'https://cinemaos.in/player/96677/1/1','Accept':'application/json'};
const hmac=(k,m)=>crypto.createHmac('sha256',k).update(m).digest('hex');
const decrypt=(d)=>{const key=crypto.pbkdf2Sync('a1b2c3d4e4f6477658455678901477567890abcdef1234567890abcdef123456',Buffer.from(d.salt,'hex'),100000,32,'sha256');const dec=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(d.cin,'hex'));dec.setAuthTag(Buffer.from(d.mao,'hex'));return JSON.parse(Buffer.concat([dec.update(Buffer.from(d.encrypted,'hex')),dec.final()]).toString('utf8'));};
(async()=>{
const html=await (await fetch('https://cinemaos.in/player/96677/1/1',{headers:H})).text();
const st=html.match(/scrapeToken\\":\\"([^"\\]+)/)?.[1];
console.log('token',st);
const info='tmdbId:96677|imdbId:tt2531336|seasonId:1|episodeId:1';
const secret=hmac(SECONDARY,hmac(PRIMARY,info));
const out=[];
for(const id of ['mb2','f8','pk','ntm','lm','z2','hx','q4','vn','vf']){
 const q=new URLSearchParams({type:'tv',tmdbId:'96677',imdbId:'tt2531336',seasonId:'1',episodeId:'1',t:'Lupin',ry:'2021',secret,_st:st,scraper:id});
 try{
  const r=await fetch('https://cinemaos.in/api/relay/scrape?'+q,{headers:H});
  const t=await r.text();
  if(!r.ok){console.log(id,r.status);continue;}
  const j=JSON.parse(t);console.log('  keys',Object.keys(j),j.data?Object.keys(j.data):'',j.data?.version);const d=j.data?decrypt(j.data):j;
  const srcs=Object.values(d.sources||{});
  console.log(id,'sources',srcs.length,srcs.map(s=>s.server+'|'+s.type+'|'+s.quality+'|'+new URL(s.url).host).join(' ; ').slice(0,300));
  for(const s of srcs) out.push({scraper:id,server:s.server,type:s.type,quality:s.quality,qualities:s.qualities,url:s.url});
 }catch(e){console.log(id,'ERR',e.message)}
}
fs.writeFileSync('C:/Users/bayua/AppData/Local/Temp/opencode/nuvio-worker/tmp-vidgod-sources.json',JSON.stringify(out,null,2));
})();
