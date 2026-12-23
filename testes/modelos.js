const path=require('path'); global.window=global;
const Sim=require(path.join(__dirname, '..', 'js', 'sim.js'));
for (const mdl of ['mini','avata','m350','agras']) {
  Sim.setModel(mdl); Sim.setSpeeds({});
  for (const load of mdl==='agras'?[40,0]:[0]) {
    const d=Sim.createDrone({x:0,y:0,z:0,heading:0}); d.mode='sport'; d.load=load;
    const env={wind:Sim.createWind({speed:0,gust:0}),obstacles:[],index:Sim.makeIndex([]),dynamic:[],battery:{capS:Sim.MODELS[mdl].flightMin*60,low:20}};
    const st=(n,inp)=>{for(let i=0;i<n;i++)Sim.step(d,1/200,Object.assign({thr:0,yaw:0,pitch:0,roll:0},inp),env);};
    st(1,{takeoff:true}); st(1200,{thr:1}); const alt=d.pos.y; const b0=d.batt;
    st(200*20,{pitch:1}); const v=Math.hypot(d.vel.x,d.vel.z);
    let t=0; while(Math.hypot(d.vel.x,d.vel.z)>0.5&&t<4000){st(1,{});t++;}
    console.log(mdl.padEnd(6),'carga',String(load).padStart(2),'kg  MR',Sim.MR.toFixed(2),' sobe 6s:',alt.toFixed(1),'m  vel',v.toFixed(1),'m/s  freia em',(t/200).toFixed(1),'s  bateria/min',((b0-d.batt)/20*60).toFixed(1),'%  raio',Sim.RADIUS);
  }
}
