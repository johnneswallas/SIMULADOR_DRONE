// Teste da física do FPV (node testes/fpv.js)
const path = require('path');
global.window = global; global.self = global;
global.THREE = require(path.join(__dirname, '..', 'js', 'three.min.js'));
global.Sim = require(path.join(__dirname, '..', 'js', 'sim.js'));
global.NavEnv = { lineOfSight: () => 1 };
require(path.join(__dirname, '..', 'js', 'fpv.js'));
const F = window.Fpv;
function make(cfg) {
  F.configure(Object.assign({ fpvCenter: 140, fpvRate: 520, fpvExpo: 0.45, fpvTilt: 30, fpvFov: 100, fpvLoad: 'warhead', fpvBatt: 'liion', fpvLink: 'radio', fpvThr: 'direct', fpvMode: 'acro' }, cfg));
  const d = Sim.createDrone({ x: 0, y: 0, z: 0, heading: 0 }); F.reset(d);
  const env = { wind: Sim.createWind({ speed: 0, gust: 0 }), obstacles: [], index: Sim.makeIndex([]), dynamic: [], pilot: { x: 0, y: 1.7, z: 0 } };
  return { d, env };
}
const run = (d, env, secs, inp) => { for (let i = 0; i < secs * 200; i++) F.step(d, 1 / 200, Object.assign({ thr: -1, yaw: 0, pitch: 0, roll: 0 }, typeof inp === 'function' ? inp(i / 200, d) : inp), env); };
// 1) arma e paira (acelerador no ponto de pairar)
let { d, env } = make({});
F.step(d, 1 / 200, { thr: -1, yaw: 0, pitch: 0, roll: 0, takeoff: true }, env);
const hv = F.hoverThr(d);
run(d, env, 3, { thr: hv * 2 - 1 + 0.25 }); run(d, env, 6, () => ({ thr: F.hoverThr(d) * 2 - 1 }));
console.log('massa', F.mass().toFixed(2), 'kg  pairar', (F.hoverThr(d) * 100).toFixed(0) + '%  corrente', d.amps.toFixed(1), 'A  altura', d.pos.y.toFixed(1), 'm  vs', d.vel.y.toFixed(2), 'm/s  tensão', d.vbat.toFixed(1), 'V');
const minHover = 8000 / 1000 / d.amps * 60 * 0.8;
console.log('  tempo pairando estimado (80% da bateria):', minHover.toFixed(1), 'min');
// 2) velocidade máxima: inclina ~55° (ACRO: gira e para) e acelerador no máximo segurando altura
function topSpeed(load) {
  const o = make({ fpvLoad: load }); const d = o.d, env = o.env;
  F.step(d, 1 / 200, { thr: -1, yaw: 0, pitch: 0, roll: 0, takeoff: true }, env);
  run(d, env, 3, { thr: 0.5 });
  let maxV = 0;
  run(d, env, 25, (t, dd) => {
    const E = new THREE.Euler().setFromQuaternion(dd.q, 'YXZ');
    const want = -Math.min(1.05, 0.2 + t * 0.6) * (dd.vel.y < -1 ? 0.8 : 1); // inclinação para frente (alivia se estiver caindo)
    const pitch = Math.max(-1, Math.min(1, -(want - E.x) * 2.5));
    const thr = 1;
    maxV = Math.max(maxV, Math.hypot(dd.vel.x, dd.vel.z));
    return { thr, pitch };
  });
  return { v: maxV, d };
}
for (const L of ['warhead', 'none']) { const r = topSpeed(L); console.log('velocidade máx.', L.padEnd(8), (r.v * 3.6).toFixed(0), 'km/h  (', r.v.toFixed(1), 'm/s )  alt', r.d.pos.y.toFixed(0), 'm  corrente', r.d.amps.toFixed(0), 'A  tensão', r.d.vbat.toFixed(1), 'V'); }
// 3) flip: roll no máximo
({ d, env } = make({ fpvLoad: 'none' }));
F.step(d, 1 / 200, { thr: -1, yaw: 0, pitch: 0, roll: 0, takeoff: true }, env);
run(d, env, 2, { thr: 0.3 });
let ang = 0, t360 = null;
for (let i = 0; i < 400; i++) { F.step(d, 1 / 200, { thr: 0, yaw: 0, pitch: 0, roll: 1 }, env); ang += Math.abs(d.w.z) / 200; if (ang >= 2 * Math.PI && t360 == null) t360 = i / 200; }
console.log('flip 360° com roll no máximo em', t360 && t360.toFixed(2), 's  (taxa máx', (Math.abs(d.w.z) * 180 / Math.PI).toFixed(0), '°/s)');
// 4) acelerador no máximo: sag
({ d, env } = make({ fpvBatt: 'lipo' }));
F.step(d, 1 / 200, { thr: -1, yaw: 0, pitch: 0, roll: 0, takeoff: true }, env);
run(d, env, 1.5, { thr: 1 });
console.log('LiPo no máximo: corrente', d.amps.toFixed(0), 'A  tensão', d.vbat.toFixed(1), 'V (', (d.vbat / 6).toFixed(2), 'V/célula)  subida', d.vel.y.toFixed(1), 'm/s  g', d.accel.toFixed(1));
// 5) impacto com ogiva
({ d, env } = make({}));
const hits = []; env.war = { impact: (p, v) => { hits.push(v); return 'Acertou o compartimento do motor: TANQUE DESTRUÍDO'; } };
const box = { type: 'box', minX: -2, maxX: 2, minY: 0, maxY: 2, minZ: -30, maxZ: -26, label: 'tanque' }; Sim.addBounds(box);
env.obstacles = [box]; env.index = Sim.makeIndex([box]);
F.step(d, 1 / 200, { thr: -1, yaw: 0, pitch: 0, roll: 0, takeoff: true }, env);
run(d, env, 1, { thr: 0.1 });
run(d, env, 6, (t, dd) => { const E = new THREE.Euler().setFromQuaternion(dd.q, 'YXZ'); return { thr: Math.max(-1, Math.min(1, 0.4 - dd.vel.y * 0.3 + (1.2 - dd.pos.y) * 0.3)), pitch: Math.max(-1, Math.min(1, -(-0.6 - E.x) * 2.5)) }; });
console.log('ataque:', d.state, '|', d.events.filter((e) => e.type === 'crash').map((e) => e.msg).join(' '), '| impacto a', hits.length ? (Math.hypot(hits[0].x, hits[0].y, hits[0].z) * 3.6).toFixed(0) + ' km/h' : '-');
