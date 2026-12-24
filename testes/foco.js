// Teste dos modos de foco (node testes/foco.js): alvo andando em linha reta e depois em curva
const path = require('path');
global.window = global; global.self = global;
global.THREE = require(path.join(__dirname, '..', 'js', 'three.min.js'));
global.Sim = require(path.join(__dirname, '..', 'js', 'sim.js'));
require(path.join(__dirname, '..', 'js', 'focus.js'));
const F = window.Focus;
function run(mode, secs) {
  Sim.setModel && Sim.setModel('mavic');
  const d = Sim.createDrone({ x: 0, y: 0, z: 20, heading: 0 }); d.mode = 'normal';
  const env = { wind: Sim.createWind({ speed: 3, gust: 20 }), obstacles: [], index: Sim.makeIndex([]), dynamic: [], collisions: 'crash', maxAlt: 120, rthAlt: 30 };
  const T = { type: 'frustum', x: 0, z: 0, y0: 0, y1: 1.75, r0: 0.3, r1: 0.25, label: 'pessoa' };
  env.dynamic.push(T);
  const N = { thr: 0, yaw: 0, pitch: 0, roll: 0 };
  Sim.step(d, 0.005, Object.assign({ takeoff: true }, N), env);
  for (let i = 0; i < 1600; i++) Sim.step(d, 0.005, N, env);           // decola e sobe ~1,2 m
  for (let i = 0; i < 600; i++) Sim.step(d, 0.005, Object.assign({}, N, { thr: 0.6 }), env);
  const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
  cam.position.set(d.pos.x, d.pos.y, d.pos.z); cam.lookAt(T.x, 1, T.z); cam.updateMatrixWorld();
  console.log(mode, 'marcou:', F.pick(d, cam, env.dynamic), '| drone em', d.pos.x.toFixed(1), d.pos.y.toFixed(1), d.pos.z.toFixed(1));
  while (F.mode() !== mode) F.nextMode();
  let maxErr = 0, sumD = 0, n = 0, t = 0;
  for (let f = 0; f < secs * 20; f++) {
    t += 0.05;
    const sp = 3, a = t > secs / 2 ? (t - secs / 2) * 0.15 : 0; // anda reto e depois faz curva
    T.x += Math.sin(a) * sp * 0.05; T.z -= Math.cos(a) * sp * 0.05;
    const r = F.control({ drone: d, ctl: N, dt: 0.05, vH: Sim.MODES.normal.vH, los: () => 1 });
    if (!r || !r.ctl) { console.log('  perdeu:', r && r.lost); break; }
    for (let i = 0; i < 10; i++) Sim.step(d, 0.005, r.ctl, env);
    const hd = Math.hypot(T.x - d.pos.x, T.z - d.pos.z), want = Math.atan2(T.x - d.pos.x, -(T.z - d.pos.z));
    let e = Math.abs(((want - d.heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (t > 3) { maxErr = Math.max(maxErr, e); sumD += hd; n++; }
  }
  console.log('  após', secs, 's: distância média', (sumD / n).toFixed(1), 'm, erro máx. do nariz', (maxErr * 57.3).toFixed(0) + '°, altura', d.pos.y.toFixed(1), 'm, estado', d.state);
  F.cancel();
}
run('track', 40); run('spot', 20); run('poi', 40);
