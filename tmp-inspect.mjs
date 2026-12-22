
const html = await (await fetch('https://cinemaos.in/player/96677/1/1')).text();
const srcs = [...html.matchAll(/src="([^"]+\.js)"/g)].map(m => m[1]);
console.log('chunks', srcs.length);
for (const s of srcs) {
  if (s.includes('player') || s.includes('app/')) {
    try {
      const js = await (await fetch('https://cinemaos.in' + s)).text();
      const i = js.indexOf('relay');
      if (i > -1) {
        console.log('FOUND in', s);
        console.log(js.slice(Math.max(0, i - 1500), i + 1500));
        break;
      }
    } catch (e) {}
  }
}
console.log('done');
