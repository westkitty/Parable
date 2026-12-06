import { expect, it } from "vitest";
import { SIM_HZ } from "../src/config";
import { startChapter } from "../src/sim/chapter";
import { stepEconomy } from "../src/sim/economy";
import { igniteAt } from "../src/sim/fire";
import { HEARTH_VISIT_DELAY, RIVAL_CAIRN, RIVAL_HOME } from "../src/sim/hearth-witness";
import { HEARTH_WARNING, stepRivalHearth } from "../src/sim/rival-hearth";
import { deserialize, serialize } from "../src/sim/save";
import { describeDetail, remember, stepSettler } from "../src/sim/settler";
import { castRain } from "../src/sim/step";
import { LAYOUT } from "../src/sim/terrain";
import { createWorld } from "../src/sim/world";
import { buildWalkable, makePathFinder } from "../src/nav/grid";

const path=makePathFinder(buildWalkable());
const make=(byGod=false)=>{
  const w=createWorld(7,"village");
  startChapter(w);
  Object.assign(w.chapter!,{opened:true,rival:"answered"});
  const [near,held,air]=w.settlers;
  for(const s of w.settlers) Object.assign(s,{x:-48,z:-48});
  Object.assign(near,{x:RIVAL_HOME.x+3,z:RIVAL_HOME.z,state:"idle"});
  Object.assign(held,{x:RIVAL_HOME.x,z:RIVAL_HOME.z,state:"held"});
  Object.assign(air,{x:RIVAL_HOME.x,z:RIVAL_HOME.z,state:"airborne"});
  expect(igniteAt(w,RIVAL_HOME.x,RIVAL_HOME.z,1,byGod)).toBeGreaterThan(0);
  stepRivalHearth(w);
  return w;
};

it.each(["violet","hand"] as const)("%s earns a firsthand, durable visit, not automatic worship", actor=>{
  const w=make();
  if(actor==="hand"){
    castRain(w,RIVAL_HOME.x,RIVAL_HOME.z);
    const c=w.clouds.at(-1)!;
    stepEconomy(w);
    expect(w.chapter!.hearthWitness).toBeUndefined(); // holding isn't helping
    c.held=false;
    stepEconomy(w);
    stepRivalHearth(w);
    expect(w.chapter!.rivalHearth).toBeUndefined();
  }else{
    w.tick+=HEARTH_WARNING;
    stepRivalHearth(w);
  }
  expect(w.chapter!.hearthWitness).toMatchObject({actor,settler:w.settlers[0].id,visitedAt:null});
  w.tick+=Math.max(HEARTH_VISIT_DELAY,100*SIM_HZ);
  for(let i=0;i<10;i++) remember(w,w.settlers[0],"went_hungry","the granary",false,"hungry");
  const camera={tx:0,tz:0,yaw:0,dist:20};
  const r=deserialize(serialize(w,camera)).world, s=r.settlers[0];
  const p=actor==="violet"?RIVAL_CAIRN:LAYOUT.mural;
  const balance=r.power, mural=r.mural.progress;
  for(let i=0;i<500 && r.chapter!.hearthWitness!.visitedAt===null;i++){
    r.tick++; stepSettler(r,s,path);
  }
  expect(r.chapter!.hearthWitness!.visitedAt).toBeGreaterThan(w.tick);
  expect(Math.hypot(s.x-(p.x+(actor==="violet"?1.8:2.6)),s.z-p.z)).toBeLessThan(1.5);
  expect(describeDetail(r,s)).toContain("Gave thanks");
  expect(deserialize(serialize(r,camera)).world.chapter!.hearthWitness!.visitedAt).toBe(r.chapter!.hearthWitness!.visitedAt);
  expect(r.power).toBe(balance);
  expect(r.mural.progress).toBe(mural);
  expect(s.task).toBeNull();
});

it("does not reward the Hand for extinguishing its own fire, or create a witness at a distance",()=>{
  const w=make(true);
  castRain(w,RIVAL_HOME.x,RIVAL_HOME.z);
  w.clouds.at(-1)!.held=false;
  stepEconomy(w);
  expect(w.chapter!.hearthWitness).toBeUndefined();
  const r=make();
  Object.assign(r.settlers[0],{x:-48,z:-48});
  r.tick+=HEARTH_WARNING;
  stepRivalHearth(r);
  expect(r.chapter!.rivalHearth?.savedAt).not.toBeNull();
  expect(r.chapter!.hearthWitness).toBeUndefined();
});

it("changes a finished Hand witness’s destination only after a later real violet rescue",()=>{
  const w=make();
  const one=w.settlers[0];
  w.chapter!.hearthWitness={actor:"hand",settler:one.id,seenAt:0,visitedAt:1};
  w.tick=HEARTH_WARNING;
  stepRivalHearth(w);
  expect(w.chapter!.hearthWitness).toEqual({actor:"violet",settler:one.id,seenAt:HEARTH_WARNING,visitedAt:null,
    revised:{from:"hand",firstSeenAt:0,firstVisitAt:1,deed:"rescue"}});
});
