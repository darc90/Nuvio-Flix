
const html = await (await fetch('https://cinemaos.in/player/96677/1/1')).text();
const srcs = [...html.matchAll(/src="([^"]+\.js)"/g)].map(m => m[1]);
for (const s of srcs) {
  try {
    const js = await (await fetch('https://cinemaos.in' + s)).text();
    for (const key of ['_st', 'relay', 'scrape?']) {
      const i = js.indexOf(key);
      if (i > -1) {
        console.log('KEY', key, 'IN', s);
        console.log(js.slice(Math.max(0, i - 800), i + 800));
        console.log('---');
      }
    }
  } catch (e) {}
}
console.log('done');
