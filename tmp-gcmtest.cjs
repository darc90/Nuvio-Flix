
const c=require('crypto');const wc=c.webcrypto;
(async()=>{
const k=c.randomBytes(32);const iv=c.randomBytes(16);const pt=Buffer.from('hello world');
const key=await wc.subtle.importKey('raw',k,{name:'AES-GCM'},false,['encrypt','decrypt']);
const enc=await wc.subtle.encrypt({name:'AES-GCM',iv},key,pt);
console.log('wc enc len',enc.byteLength,'pt',new TextDecoder().decode(await wc.subtle.decrypt({name:'AES-GCM',iv},key,enc)));
const e=c.createCipheriv('aes-256-gcm',k,iv);const ct=Buffer.concat([e.update(pt),e.final()]);const tag=e.getAuthTag();
console.log('node enc hex',Buffer.concat([ct,tag]).toString('hex'));
console.log('wc   enc hex',Buffer.from(enc).toString('hex'));
})();

console.log('node decrypt wc',Buffer.concat([((()=>{const d=c.createDecipheriv('aes-256-gcm',k,iv);d.setAuthTag(enc.slice(-16));return d.update(Buffer.from(enc.slice(0,-16)));})()),Buffer.alloc(0)]).toString());