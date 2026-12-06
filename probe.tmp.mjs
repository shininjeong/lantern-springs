import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
const world = new RAPIER.World({x:0,y:-9.81,z:0});
world.createCollider(RAPIER.ColliderDesc.cuboid(200,0.5,200).setTranslation(0,-0.5,0).setFriction(1));
world.createCollider(RAPIER.ColliderDesc.cuboid(0.4,1,4).setTranslation(30,1,0)); // wall
const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,1,0).setCanSleep(false).setAngularDamping(1).setLinearDamping(0.15));
world.createCollider(RAPIER.ColliderDesc.cuboid(1.0,0.28,0.65).setDensity(55).setTranslation(-0.2,0.1,0), body);
world.createCollider(RAPIER.ColliderDesc.cuboid(0.7,0.05,0.55).setDensity(5).setTranslation(1.6,0.0,0), body);
world.createCollider(RAPIER.ColliderDesc.cuboid(0.5,0.05,0.4).setDensity(400).setTranslation(-0.2,-0.3,0), body);
console.log('mass', body.mass().toFixed(1));
const vc = world.createVehicleController(body);
const W=[[-0.3,-0.05,0.75,0.45],[-0.3,-0.05,-0.75,0.45],[1.75,-0.05,0.45,0.3],[1.75,-0.05,-0.45,0.3]];
for(const [x,y,z,r] of W){ vc.addWheel({x,y,z},{x:0,y:-1,z:0},{x:0,y:0,z:1},0.35,r); }
for(let i=0;i<4;i++){ vc.setWheelSuspensionStiffness(i,28); vc.setWheelFrictionSlip(i,2.0); vc.setWheelMaxSuspensionTravel(i,0.3); vc.setWheelSuspensionCompression(i,3.5); vc.setWheelSuspensionRelaxation(i,4.5); vc.setWheelSideFrictionStiffness(i,1.2)}
const dt=1/60;
function run(sec, eng, steer=0, brake=0){
  for(let t=0;t<sec*60;t++){
    const sp=vc.currentVehicleSpeed(); const f=eng*Math.max(0,1-Math.abs(sp)/8.5);
    for(let i=0;i<4;i++){vc.setWheelEngineForce(i,0); vc.setWheelBrake(i,brake);}
    const q=body.rotation(); const fx=1-2*(q.y*q.y+q.z*q.z), fy=2*(q.x*q.y+q.w*q.z), fz=2*(q.x*q.z-q.w*q.y);
    const c=body.worldCom(); body.applyImpulseAtPoint({x:fx*f*dt,y:0,z:fz*f*dt}, {x:c.x,y:c.y,z:c.z}, true);
    vc.setWheelSteering(2,steer); vc.setWheelSteering(3,steer);
    vc.updateVehicle(dt); world.timestep=dt; world.step();
  }
  const p=body.translation(), q=body.rotation(); const up=1-2*(q.x*q.x+q.z*q.z);
  console.log(`pos ${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)} spd ${vc.currentVehicleSpeed().toFixed(2)} up ${up.toFixed(2)} susp0 ${vc.wheelSuspensionLength(0)?.toFixed(2)} rot0 ${vc.wheelRotation(0)?.toFixed(1)}`);
}
run(1,0); run(2,700); run(2,700); run(1.5,700,0.4); run(1.5,700,-0.4); run(1,0,0,8); run(4,700,0); 
