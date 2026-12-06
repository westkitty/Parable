import { buildWalkable, makePathFinder } from "../src/nav/grid";
import { stepSettler } from "../src/sim/settler";
import { expect,it } from "vitest";
import { startChapter } from "../src/sim/chapter";
import { igniteAt } from "../src/sim/fire";
import { pairedThanks, stepHearthStory } from "../src/sim/hearth-witness";
import { deserialize,serialize } from "../src/sim/save";
import { describeDetail } from "../src/sim/settler";
import { createWorld } from "../src/sim/world";

const setup=()=>{
  const w=createWorld(7,"village"); startChapter(w);
  w.tick=1000;
  w.chapter!.hearthWitness={actor:"hand",settler:w.settlers[0].id,seenAt:600,visitedAt:800,
    revised:{from:"violet",firstSeenAt:100,firstVisitAt:300,deed:"harvest"}};
  for(const s of w.settlers) Object.assign(s,{x:-48,z:-48,state:"idle",task:null});
  Object.assign(w.settlers[0],{x:21,z:16});
  Object.assign(w.settlers[1],{x:23,z:16});
  return w;
};

it("tells one neighbour in person, keeps it as hearsay, and saves the receipt without repeat",()=>{
  const w=setup(),q=w.settlers[1],b=JSON.stringify(q.belief),p=w.power;
  stepHearthStory(w);
  expect(w.chapter!.hearthWitness!.telling).toEqual({listener:q.id,at:w.tick});
  expect(q.memories[0]).toMatchObject({kind:"heard_second_walk",causedByGod:false,about:w.settlers[0].id});
  expect(JSON.stringify(q.belief)).toBe(b);
  expect(w.power).toBe(p);
  const r=deserialize(serialize(w,{tx:0,tz:0,yaw:0,dist:20})).world;
  const listener=r.settlers[1];
  listener.memories=[];
  r.tick+=1000;
  stepHearthStory(r);
  expect(listener.memories).toEqual([]);
  expect(describeDetail(r,listener)).toContain("Did not witness both deeds");
});
it.each(["distance","fire","busy","unvisited"] as const)("won't tell the story through %s",caseName=>{
  const w=setup();
  if(caseName==="distance") w.settlers[1].x=35;
  if(caseName==="fire") igniteAt(w,21,16,1,false);
  if(caseName==="busy") w.settlers[0].state="eating";
  if(caseName==="unvisited") w.chapter!.hearthWitness!.visitedAt=null;
  stepHearthStory(w);
  expect(w.chapter!.hearthWitness!.telling).toBeUndefined();
});

it("paired thanks marks only two completed walks and survives a reload",()=>{
  const w=setup(), h=w.chapter!.hearthWitness!;
  expect(pairedThanks(w)).toBe(w.settlers[0].name);
  h.visitedAt=null;
  expect(pairedThanks(w)).toBeNull();
  h.visitedAt=801;
  const r=deserialize(serialize(w,{tx:0,tz:0,yaw:0,dist:20})).world;
  expect(pairedThanks(r)).toBe(w.settlers[0].name);
});

it("the listener walks to a real marker but inspection doesn't grant belief or worship",()=>{
  const w=setup(),q=w.settlers[1],b=JSON.stringify(q.belief),p=w.power;
  stepHearthStory(w);
  w.tick+=7*20;
  const path=makePathFinder(buildWalkable());
  for(let i=0;i<400 && !w.chapter!.hearthWitness!.telling!.inspected;i++){
    w.tick++;
    stepSettler(w,q,path);
  }
  expect(w.chapter!.hearthWitness!.telling!.inspected?.site).toBe("violet");
  expect(Math.hypot(q.x-20.3,q.z-9)).toBeLessThan(1.8);
  expect(describeDetail(w,q)).toContain("I saw the thank-you stone, not the rescue");
  expect(JSON.stringify(q.belief)).toBe(b);
  expect(w.power).toBe(p);
  expect(q.task).toBeNull();
});
