
import crypto from 'crypto';
const hmac=async(k,m)=>crypto.createHmac('sha256',k).update(m).digest('hex');
(async()=>{
const html=await (await fetch('https://cinemaos.in/player/96677/1/1')).text();
const idx=html.indexOf('scrapeToken');
const st=html.slice(idx+11).match(/[A-Za-z0-9._]{20,}/)?.[0];
console.log('token', !!st, st?.slice(0,20));
for (const imdb of ['', 'tt2531336']) {
  const info='tmdbId:96677|imdbId:'+imdb+'|seasonId:1|episodeId:1';
  const s1=await hmac('a7f3b9c2e8d4f1a6b5c9e2d7f4a8b3c6e1d9f7a4b2c8e5d3f9a6b4c1e7d2f8a5',info);
  const secret=await hmac('d3f8a5b2c9e6d1f7a4b8c5e2d9f3a6b1c7e4d8f2a9b5c3e7d4f1a8b6c2e9d5f3',s1);
  const q=new URLSearchParams({type:'tv',tmdbId:'96677',imdbId:imdb,seasonId:'1',episodeId:'1',secret,_st:st,scraper:'vf'});
  const r=await fetch('https://cinemaos.in/api/relay/scrape?'+q,{headers:{'User-Agent':'Mozilla/5.0','Origin':'https://cinemaos.in','Referer':'https://cinemaos.in/player/96677/1/1'}});
  console.log('imdb',imdb||'(empty)','status',r.status,(await r.text()).slice(0,200));
}
})();
