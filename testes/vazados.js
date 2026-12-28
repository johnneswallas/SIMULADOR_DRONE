// Voa (com a física de verdade, a 3 m/s) por dentro dos prédios e casas abertos e da pista de skate
// e conta as batidas. uso: node vazados.js
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR: ' + e.message));
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 }); // espera a tela de carregamento
  const res = await p.evaluate(() => {
    const d = __sim.drone, env = __sim.env, G = Hollow.groups;
    const by = (w) => G.find((g) => g.where.startsWith(w));
    const atr = by('Prédio (átrio)'), sk = __sim.world.park.skatePark.bowl;
    const routes = {
      'túnel': [[85, 0, -70], [85, 2.2, -70], [115, 2.2, -70]],
      'corredor em L': [[130, 0, -176], [130, 2.2, -176], [130, 2.2, -190], [145, 2.2, -190]],
      'chaminé': [[55, 0, -220], [55, 2, -220], [71.5, 2, -220], [71.5, 10, -220], [85, 10, -220]],
      'átrio': [[204, 0, -100], [204, 2.2, -100], [190, 2.2, -100], [190, atr.cps[1].y + 2, -100]],
      'andar aberto': [[145, 0, -134.5], [145, 11.6, -134.5], [165, 11.6, -134.5], [165.5, 11.6, -125.5], [176, 11.6, -125.5]],
      'casa térrea': [[87.1, 0, 53], [87.1, 1.2, 53], [87.1, 1.2, 70]],
      'casa de 2 andares (bairro)': [[158.8, 0, 136], [158.8, 1.2, 136], [158.8, 1.2, 126.2], [158.8, 4.6, 126.2], [156.6, 4.6, 126.2], [156.6, 4.6, 120]],
      ...Object.fromEntries(G.filter((g) => g.where.startsWith('Casa')).map((g, i) => { // cada casa aberta: entra pela frente, sai pelo fundo
        const [a, c] = g.cps, dir = c.z > a.z ? 1 : -1, pts = [[a.x, 0, a.z - dir * 5], [a.x, 1.2, a.z - dir * 5], [a.x, 1.2, a.z + dir * 2]];
        if (c.y > 3) pts.push([a.x, 1.2, c.z - dir * 1.5], [a.x, c.y, c.z - dir * 1.5], [c.x, c.y, c.z - dir * 1.5], [c.x, c.y, c.z + dir * 4]);
        else pts.push([c.x, 1.2, c.z + dir * 4]);
        return [g.where + ' #' + i, pts];
      })),
      'bowl (desce e pousa no fundo)': [[sk.x + 9, 0, sk.z - 9], [sk.x + 9, 5, sk.z - 9], [sk.x, 5, sk.z], [sk.x, 0.3, sk.z]],
    };
    const out = {};
    const DT = 1 / 200;
    for (const [name, pts] of Object.entries(routes)) {
      const [sx, , sz] = pts[0];
      Sim.resetDrone(d, { x: sx, y: Sim.groundY(env.obstacles, sx, sz, 0.5), z: sz, heading: 0 });
      d.events.length = 0;
      let wp = 1, t = 0, hits = [], start = true;
      while (t < 90 && wp < pts.length) {
        const [tx, ty, tz] = pts[wp];
        const dx = tx - d.pos.x, dy = ty - d.pos.y, dz = tz - d.pos.z, dh = Math.hypot(dx, dz);
        const M = Sim.MODES[d.mode], v = Math.min(3, dh * 1.2), vy = Math.max(-2, Math.min(2, dy * 1.5));
        const fx = Math.sin(d.heading), fz = -Math.cos(d.heading), rx = Math.cos(d.heading), rz = Math.sin(d.heading);
        const vx = dh > 1e-3 ? dx / dh * v : 0, vz = dh > 1e-3 ? dz / dh * v : 0;
        const inp = { pitch: Math.max(-1, Math.min(1, (vx * fx + vz * fz) / M.vH)), roll: Math.max(-1, Math.min(1, (vx * rx + vz * rz) / M.vH)),
          thr: Math.max(-1, Math.min(1, vy / (vy > 0 ? M.vUp : M.vDown || M.vUp))), yaw: 0, csc: start, takeoff: false };
        start = false;
        if (t < 0.6) inp.thr = 1;
        Sim.step(d, DT, inp, env);
        for (const e of d.events) if (e.type === 'collision' || e.type === 'crash') hits.push(e.msg + ' @' + d.pos.x.toFixed(1) + ',' + d.pos.y.toFixed(1) + ',' + d.pos.z.toFixed(1));
        d.events.length = 0;
        if (d.state === 'crashed') break;
        if (Math.hypot(dx, dy, dz) < 0.35 || (wp === pts.length - 1 && name.startsWith('bowl') && d.state === 'landed')) wp++;
        t += DT;
      }
      out[name] = { chegou: wp >= pts.length, estado: d.state, tempo: t.toFixed(1), batidas: hits.slice(0, 4), fim: [d.pos.x, d.pos.y, d.pos.z].map((v) => v.toFixed(1)).join(',') };
    }
    return out;
  });
  for (const [k, v] of Object.entries(res)) console.log(k.padEnd(30), JSON.stringify(v));
  await b.close();
})();
