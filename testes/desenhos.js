// De onde vêm os desenhos (draw calls) de um quadro, no modo celular. uso: node desenhos.js <qual> <x> <z>
const puppeteer = require('puppeteer-core');
(async () => {
  const [qual, X, Z, MAPA] = [process.argv[2] || 'leve', +(process.argv[3] || 0), +(process.argv[4] || 380), process.argv[5] || 'city'];
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage(); await p.setViewport({ width: 895, height: 393 });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.evaluate((q, MAPA) => { localStorage.setItem('simdrone.phone', '1'); localStorage.setItem('simdrone.settings', JSON.stringify({ quality: q, map: MAPA })); }, qual, MAPA);
  await p.reload({ timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 240000 });
  const r = await p.evaluate(async (X, Z) => {
    __sim.start('free');
    const R = __sim.renderer, by = {}, ex = {}; let fr = 0;
    const why = (o) => {
      const m = o.material;
      if (o.isSprite) return 'sprite';
      if (o.isLine || o.isLineSegments) return 'linha';
      if (o.isPoints) return 'pontos';
      if (o.userData.noBatch && Batch.batches && [...Batch.batches].some((bb) => bb.mesh === o)) return 'lote';
      if (o.userData.chunkPiece) return 'pedaço de malha grande';
      if (Lod.groups.some((g) => g.far === o || g.near === o)) return 'árvores';
      if (o.isInstancedMesh) return 'repetidos (' + (o.instanceMatrix.usage === 35048 ? 'mexem' : 'fixos') + ')';
      if (o.isSkinnedMesh) return 'animado';
      if (Array.isArray(m)) return 'solta: vários materiais';
      if (m.transparent) return 'solta: transparente';
      if (o.userData.noBatch) return 'solta: noBatch';
      if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return 'solta: onBeforeRender';
      const g = o.geometry, t = g.attributes.position ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
      if (t > 4000) return 'solta: grande (>4000 tri)';
      if (o.userData.batched === null) return 'solta: saiu do lote';
      let mv = false; for (let q = o; q; q = q.parent) if (q.matrixAutoUpdate && q !== __sim.scene) mv = true;
      return 'solta: outra' + (o.matrixAutoUpdate ? ' (mexe?)' : '');
    };
    const orig = R.renderBufferDirect.bind(R); let on = false;
    R.renderBufferDirect = function (camera, scene, geo, mat, obj, group) {
      if (on) {
        const k = why(obj); by[k] = (by[k] || 0) + 1;
        if (k.startsWith('solta') || k === 'sprite') { let r = obj; while (r.parent && r.parent !== __sim.scene) r = r.parent; const n = (obj.name || r.name || '') + ' ' + obj.material.type + ' @' + Math.round(r.position.x) + ',' + Math.round(r.position.z); (ex[k] = ex[k] || {})[n] = ((ex[k] || {})[n] || 0) + 1; }
      }
      return orig(camera, scene, geo, mat, obj, group);
    };
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const raf = () => new Promise((res) => requestAnimationFrame(res));
    for (let k = 0; k < 8; k++) { // 8 ângulos fixos em volta do lugar, a 70 m e 40 m de altura
      const a = k * Math.PI / 4; __sim.cam([X + Math.cos(a) * 70, 40, Z + Math.sin(a) * 70], [X, 4, Z]);
      await wait(700); await raf(); on = true; await raf(); on = false; fr++;
    }
    R.renderBufferDirect = orig; __sim.cam(null);
    const per = (v) => +(v / fr).toFixed(1);
    const out = {}; Object.entries(by).sort((x, y) => y[1] - x[1]).forEach(([k, v]) => { out[k] = per(v); });
    const exs = {}; Object.entries(ex).forEach(([k, m]) => { exs[k] = Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([n, v]) => n + ' ×' + per(v)); });
    return { quadros: fr, total: per(Object.values(by).reduce((s, v) => s + v, 0)), por_tipo: out, exemplos: exs };
  }, X, Z);
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
