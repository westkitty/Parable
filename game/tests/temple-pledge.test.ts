import { expect, it } from "vitest";
import { SIM_HZ } from "../src/config";
import { buildWalkable, makePathFinder } from "../src/nav/grid";
import { startChapter } from "../src/sim/chapter";
import { igniteAt } from "../src/sim/fire";
import { serialize, deserialize } from "../src/sim/save";
import { stepSettler } from "../src/sim/settler";
import { PLEDGE_STONE, pledgeOf, stepTemplePledge } from "../src/sim/temple-pledge";
import { createWorld } from "../src/sim/world";

const camera = {tx:0,tz:0,yaw:0,dist:20};
const setup = (side:"hand"|"violet"="hand") => {
  const w=createWorld(7,"village"); startChapter(w);
  const [witness,listener] = w.settlers;
  w.tick=1000;
  Object.assign(w.chapter!,{opened:true,rival:"answered",hearthWitness:{
    actor:side,settler:witness.id,seenAt:510,visitedAt:650,
    revised:{from:side==="hand"?"violet":"hand",firstSeenAt:100,firstVisitAt:300,deed:"rescue"},
    telling:{listener:listener.id,at:700,inspected:{site:"violet",at:800}}
  }});
  Object.assign(witness,{x:21,z:14,state:"idle",task:null,hunger:0,energy:1});
  Object.assign(listener,{x:23,z:15,state:"idle",task:null,hunger:0,energy:1});
  return {w,witness,listener};
};

const walk = makePathFinder(buildWalkable());
it.each(["hand","violet"] as const)("walks both real paths before the %s pledge and saves the result",side=>{
  const {w,witness,listener}=setup(side), power=w.power;
  stepTemplePledge(w);
  expect(w.chapter?.templePledge?.pledgedAt).toBeUndefined();
  for(let j=0;j<1800 && !pledgeOf(w,witness);j++){
    w.tick++;
    stepSettler(w,witness,walk); stepSettler(w,listener,walk);
    stepTemplePledge(w);
  }
  expect(pledgeOf(w,witness)?.side).toBe(side);
  expect(pledgeOf(w,listener)).toBeUndefined();
  expect(Math.hypot(witness.x-25,witness.z+35)).toBeLessThan(1.9);
  expect(Math.hypot(listener.x-27,listener.z+33)).toBeLessThan(1.9);
  expect(w.power).toBe(power);
  const restored=deserialize(serialize(w,camera)).world;
  stepTemplePledge(restored);
  expect(pledgeOf(restored,restored.settlers[0])?.side).toBe(side);
  expect(restored.events).toEqual([]);
});

it("rumour won't call a ceremony; a fire or absent participant cannot complete one",()=>{
  const {w,witness,listener}=setup(), telling=w.chapter!.hearthWitness!.telling!;
  delete telling.inspected;
  stepTemplePledge(w);
  expect(w.chapter?.templePledge).toBeUndefined();
  telling.inspected={at:w.tick-100,site:"hand"};
  stepTemplePledge(w);
  for(const [i,s] of [witness,listener].entries())
    Object.assign(s,{x:i===0?25:27,z:i===0?-35:-33,task:{kind:"temple_pledge"},state:"praying",stateTicks:4*SIM_HZ});
  igniteAt(w,PLEDGE_STONE.x,PLEDGE_STONE.z,2,false);
  stepTemplePledge(w);
  expect(pledgeOf(w,witness)).toBeUndefined();
  listener.alive=false;
  stepTemplePledge(w);
  expect(w.chapter?.templePledge?.cancelled).toBe(true);
});

it.each(["hand","violet"] as const)("routes the pledged villager's normal next prayer to %s",side=>{
  const {w,witness,listener}=setup(side);
  w.power=17;
  w.climate.day=3;
  w.chapter!.templePledge={side,witness:witness.id,listener:listener.id,calledAt:850,pledgedAt:950};
  Object.assign(witness,{x:21,z:12,job:"farmer",lastPrayDay:2,piety:1});
  witness.belief.gratitude=100;
  witness.belief.fear=0;
  witness.belief.resentment=0;
  for(let i=0;i<2600 && witness.lastPrayDay<3;i++){
    w.tick++;
    stepSettler(w,witness,walk);
  }
  expect(witness.lastPrayDay).toBe(3);
  expect(w.power).toBe(side==="hand"?25:17);
  expect(Math.abs(witness.z-(side==="hand"?-35:9))).toBeLessThan(1.9);
  expect(listener.lastPrayDay).not.toBe(3);
  expect(w.mural.progress).toBe(0);
});
