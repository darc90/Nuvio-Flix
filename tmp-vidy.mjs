
const H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36','Origin':'https://www.vidy.st','Referer':'https://www.vidy.st/','Accept':'*/*','Accept-Language':'en-US,en;q=0.9','Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'cors','Sec-Fetch-Dest':'empty'};
(async()=>{
for (const city of ['miami','newyork','london','tokyo']) {
  const r=await fetch('https://api.wecollege.net/seed?mediaId=96677',{headers:H});
  console.log(city,'seed',r.status);
  if(!r.ok) continue;
  const {seed}=await r.json();
  const r2=await fetch('https://api.wecollege.net/'+city+'/sources?mediaType=tv&tmdbId=96677&seasonId=1&episodeId=1&seed='+encodeURIComponent(seed),{headers:H});
  console.log(city,'sources',r2.status,(await r2.text()).slice(0,120));
}
})();
