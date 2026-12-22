const fs=require('fs');
const s=fs.readFileSync('C:/Users/bayua/.local/share/opencode/opencode.db','utf8');
for (const needle of ['From','from-qzknu','errornya','tidak bisa','error']){
  const hits=[...s.matchAll(new RegExp('.{0,140}'+needle+'.{0,140}','g'))].map(x=>x[0].replace(/[^ -~]/g,' '));
  console.log('=== '+needle+' ('+hits.length+') ===');
  console.log(hits.slice(-12).join('\n---\n'));
}
