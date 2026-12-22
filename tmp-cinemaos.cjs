const crypto=require('crypto');
const hmac=async(k,m)=>crypto.createHmac('sha256',k).update(m).digest('hex');
(async()=>{
const html=await (await fetch('https://cinemaos.in/player/96677/1/1')).text();
const st=html.match(/scrapeToken\\":\\"([^"]+)/)?.[1];
console.log('token',!!st, st?.slice(0,40));
console.log('relay occurrences:', (html.match(/relay\/scrape/g)||[]).length);
const i=html.indexOf('relay/scrape');
console.log('context:', html.slice(Math.max(0,i-1500), i+1500).replace(/\n/g,' ').slice(0,3000));
})();
