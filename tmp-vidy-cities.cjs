const fs=require('fs');
const H={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36","Origin":"https://www.vidy.st","Referer":"https://www.vidy.st/","Accept":"*/*","Accept-Language":"en-US,en;q=0.9","Sec-Fetch-Site":"cross-site","Sec-Fetch-Mode":"cors","Sec-Fetch-Dest":"empty"};
const src=fs.readFileSync('C:/Users/bayua/AppData/Local/Temp/opencode/nuvio-worker/worker.js','utf8');
const code=src.slice(src.indexOf('const VIDY_L'), src.indexOf('function vidyProxyUrl'));
const {vidyDecrypt}=new Function(code+'\nreturn {vidyDecrypt};')();
(async()=>{
const seed=(await (await fetch('https://api.wecollege.net/seed?mediaId=96677',{headers:H})).json()).seed;
const cities=['miami','boise','seattle','atlanta','phoenix','portland','austin','dallas','chicago','nashville','vegas','reno','oakland','denver','boston','munich','berlin','paris','delhi','cancun','houston','orlando','tampa','nONE'];
const results=[];
for(const city of cities){
  const q={title:'Lupin',mediaType:'tv',year:2021,totalSeasons:3,episodeId:'1',seasonId:'1',tmdbId:'96677',imdbId:'tt2531336',b35ebba4:'',seed};
  const url='https://api.wecollege.net/'+city+'/sources?'+new URLSearchParams(q);
  try{
    const r=await fetch(url,{headers:H});
    const t=await r.text();
    if(!r.ok){results.push(city+' '+r.status);continue;}
    const d=JSON.parse(vidyDecrypt(t,seed,'96677'));
    results.push(city+' '+JSON.stringify((d.sources||[]).map(s=>({quality:s.quality,url:s.url}))));
  }catch(e){results.push(city+' ERR '+e.message.slice(0,60));}
}
console.log(results.join('\n'));
})();
