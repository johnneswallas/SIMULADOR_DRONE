// Teste das missões (node testes/missoes.js): pulverização em faixas e fotos da inspeção
const path = require('path');
global.window = global; global.self = global;
global.THREE = require(path.join(__dirname, '..', 'js', 'three.min.js'));
global.Sim = require(path.join(__dirname, '..', 'js', 'sim.js'));
require(path.join(__dirname, '..', 'js', 'missions.js'));
const M = window.Missions, F = M.FIELD;
M.init({ add() {} }, {});
// 1) pulverização: faixas de 9 m a 3 m de altura e 6 m/s, com o tanque infinito
M.start('spray'); M.step(0.01, { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, airborne: false });
const d = { pos: { x: 0, y: 3.4, z: 0 }, vel: { x: 0, z: 6 }, spray: true, load: 40, state: 'flying', airborne: true };
let t = 0, msg = null;
for (let x = F.x0 + 4; x < F.x1 && !msg; x += 8.5) {
  for (let z = F.z0 - 3; z < F.z1 + 3 && !msg; z += 6 * 0.05) { d.pos.x = x; d.pos.z = z; const r = M.step(0.05, d); t += 0.05; if (r && r.big) msg = r.msg; }
}
console.log('pulverização: cobertura', Math.round(M.coverage() * 100) + '%', '|', M.panel(d).replace(/<[^>]+>/g, ''), '|', msg || 'sem fim');
// 2) inspeção: foto a 7 m de cada ponto, de frente e centralizada
M.start('inspect'); M.step(0.01, { pos: { x: 0, y: 0, z: 0 }, airborne: false });
for (const p of M.POINTS) {
  const dr = { pos: { x: p.x, y: p.y - 0.28, z: p.z + 7 + 0.2 }, heading: 0 };
  const r = M.photo({ drone: dr, gimbal: 0, aspect: 16 / 9 });
  console.log('foto', p.label, '→', r && r.msg);
}
// foto longe e fora do centro
M.start('inspect'); const p0 = M.POINTS[0];
console.log('longe:', M.photo({ drone: { pos: { x: p0.x, y: p0.y, z: p0.z + 20 }, heading: 0 }, gimbal: 0, aspect: 1.7 }).msg);
console.log('de lado:', M.photo({ drone: { pos: { x: p0.x + 4, y: p0.y, z: p0.z + 6 }, heading: 0 }, gimbal: 0, aspect: 1.7 }).msg);
