const Sim = require(require('path').resolve(process.argv[2] || require('path').join(__dirname, '..', 'js', 'sim.js')));
function run(model, speeds, label, secs = 25) {
  Sim.setModel(model); Sim.setSpeeds(speeds);
  const d = Sim.createDrone({ x: 0, y: 0, z: 0, heading: 0 }); d.mode = 'sport';
  const env = { wind: Sim.createWind({ speed: 0, gust: 0 }), obstacles: [], collisions: 'crash' };
  env.index = Sim.makeIndex([]); env.dynamic = [];
  let vmax = 0, alt = 0;
  for (let i = 0; i < 200 * secs; i++) {
    const t = i / 200;
    const inp = { thr: t < 3 ? 1 : 0, yaw: 0, pitch: t > 3 ? 1 : 0, roll: 0, csc: i === 0, takeoff: false };
    Sim.step(d, 1 / 200, inp, env);
    vmax = Math.max(vmax, Math.hypot(d.vel.x, d.vel.z)); alt = d.pos.y;
  }
  console.log(label.padEnd(28), 'vmax', vmax.toFixed(1), 'm/s  alt', alt.toFixed(1), 'm  TMAX', (Sim.TMAX / 9.81).toFixed(2) + 'g', 'estado', d.state);
}
run('mavic', {}, 'Mavic padrão (real 25)');
run('mini', {}, 'Mini padrão (real 18)');
run('mavic', { sport: { vH: 60 } }, 'Mavic Sport 60 m/s');
run('mini', { sport: { vH: 40, vUp: 25 } }, 'Mini Sport 40, subida 25');
