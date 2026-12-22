
const crypto=require('crypto');
const H={'User-Agent':'Mozilla/5.0','Origin':'https://cinemaos.in','Referer':'https://cinemaos.in/'};
const hmac=(k,m)=>crypto.createHmac('sha256',k).update(m).digest('hex');
(async()=>{
const html=await (await fetch('https://cinemaos.in/player/96677/1/1',{headers:H})).text();
const st=html.match(/scrapeToken\\":\\"([^"\\]+)/)?.[1];
const info='tmdbId:96677|imdbId:tt2531336|seasonId:1|episodeId:1';
const secret=hmac('d3f8a5b2c9e6d1f7a4b8c5e2d9f3a6b1c7e4d8f2a9b5c3e7d4f1a8b6c2e9d5f3',hmac('a7f3b9c2e8d4f1a6b5c9e2d7f4a8b3c6e1d9f7a4b2c8e5d3f9a6b4c1e7d2f8a5',info));
const q=new URLSearchParams({type:'tv',tmdbId:'96677',imdbId:'tt2531336',seasonId:'1',episodeId:'1',t:'Lupin',ry:'2021',secret,_st:st,scraper:'vf'});
const j=await (await fetch('https://cinemaos.in/api/relay/scrape?'+q,{headers:H})).json();
const d=j.data;
const k=crypto.pbkdf2Sync('a1b2c3d4e4f6477658455678901477567890abcdef1234567890abcdef123456',Buffer.from(d.salt,'hex'),100000,32,'sha256');
for(const [label,tag] of [['real',Buffer.from(d.mao,'hex')],['zero',Buffer.alloc(16)]]){
 try{const dec=crypto.createDecipheriv('aes-256-gcm',k,Buffer.from(d.cin,'hex'));dec.setAuthTag(tag);console.log(label,'OK',Buffer.concat([dec.update(Buffer.from(d.encrypted,'hex')),dec.final()]).toString('utf8').slice(0,60));}
 catch(e){console.log(label,'ERR',e.message)}
}
const hex=(s)=>Uint8Array.from(s.match(/../g).map(x=>parseInt(x,16)));
const wc=crypto.webcrypto;
const key=await wc.subtle.importKey('raw',new TextEncoder().encode('a1b2c3d4e4f6477658455678901477567890abcdef1234567890abcdef123456'),{name:'PBKDF2'},false,['deriveKey']);
const aes=await wc.subtle.deriveKey({name:'PBKDF2',salt:hex(d.salt),iterations:100000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['decrypt']);
for(const [label,tag] of [['wc-real',hex(d.mao)],['wc-zero',new Uint8Array(16)]]){
 try{console.log(label,'OK',new TextDecoder().decode(await wc.subtle.decrypt({name:'AES-GCM',iv:hex(d.cin),tag},aes,hex(d.encrypted))).slice(0,60));}
 catch(e){console.log(label,'ERR',e.message)}
}
})();
