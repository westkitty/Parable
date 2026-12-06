import { expect, it } from "vitest";
import { buildWalkable, makePathFinder } from "../src/nav/grid";
import { chapterAid, startChapter } from "../src/sim/chapter";
import { computeOutcome } from "../src/sim/economy";
import { fireCellIndex, houseCells } from "../src/sim/fire";
import { island } from "../src/sim/island";
import { RIVAL_BANDS, RIVAL_WARNING, stepRivalAnswer } from "../src/sim/rival-answer";
import { deserialize, serialize } from "../src/sim/save";
import { castRain, castSanctuary, stepWorld } from "../src/sim/step";
import { createWorld } from "../src/sim/world";

const path=makePathFinder(buildWalkable());
const scene=()=>{
 const w=createWorld(7,"village"); startChapter(w);
 Object.assign(w.chapter!,{opened:true,rival:"answered",fireStarted:true});
 w.climate.enabled=false;
 return w;
};
const aim=(w:ReturnType<typeof scene>,kind:"rain"|"sanctuary"|"firebreak")=>{
 chapterAid(w,kind,9,-3,"a real defense");
 stepRivalAnswer(w);
 return w.chapter!.counter!;
};
const restore=(w:ReturnType<typeof scene>)=>deserialize(serialize(w,{tx:24,tz:10,yaw:0,dist:32})).world;

it("different first defenses lead to different precise targets; no raid is queued merely by loading an old save",()=>{
 const a=scene(),b=scene(),c=scene();
 a.chapter!.firstAid="rain";
 stepRivalAnswer(a);
 expect(a.chapter!.counter).toBeUndefined();
 expect(aim(a,"rain").kind).toBe("dry-field");
 expect(aim(b,"sanctuary").kind).toBe("granary-fire");
 expect(aim(c,"firebreak").kind).toBe("granary-fire");
 chapterAid(a,"sanctuary",9,-3,"a later defense");
 expect(a.chapter!.counter?.choice).toBe("rain");
 expect(a.events.filter(e=>e.type==="rival_warning")).toHaveLength(1);
});
it("warning persists across save and waits outside the valley; rain held in the Hand does not protect the ground",()=>{
 const w=scene(),q=aim(w,"rain"), p=RIVAL_BANDS[q.kind];
 expect(q.due).toBe(RIVAL_WARNING);
 w.tick=q.due-1;island(w)!.travel="reach";
 stepRivalAnswer(w);
 expect(q.due).toBe(RIVAL_WARNING+1);
 const r=restore(w), a=r.chapter!.counter!;
 island(r)!.travel="valley";
 castRain(r,p.x,p.z);
 for(const plot of r.plots) plot.moisture=0.72;
 r.tick=a.due;
 stepRivalAnswer(r);
 expect(a.outcome).toBe("struck");
 expect(r.plots.every(p=>Math.abs(p.moisture-0.29)<0.002)).toBe(true);
 stepRivalAnswer(r);
 expect(r.events.filter(e=>e.type==="rival_answer")).toHaveLength(1);
 expect(computeOutcome(r,true).lines).toContain("The violet presence dried the wheat field.");
});
it("a released cloud or an actual ward can stop the reply; a witness never blames the player for the rival",()=>{
 const w=scene(),a=aim(w,"rain"),p=RIVAL_BANDS[a.kind];
 const id=castRain(w,p.x,p.z);
 w.clouds.find(x=>x.id===id)!.held=false;
 w.tick=a.due;
 const near=w.settlers[0], far=w.settlers[1];near.x=p.x;near.z=p.z+2;far.x=-49;far.z=-49;
 stepRivalAnswer(w);
 expect(a.outcome).toBe("blocked");
 expect(near.memories.some(m=>m.kind==="blocked_rival")).toBe(true);
 expect(far.memories.some(m=>m.kind==="blocked_rival")).toBe(false);
 const x=scene(),b=aim(x,"sanctuary"),g=RIVAL_BANDS[b.kind];
 castSanctuary(x,g.x,g.z);x.tick=b.due;stepRivalAnswer(x);
 expect(b.outcome).toBe("blocked");
 expect(x.fire.burn[fireCellIndex(g.x,g.z)]).toBe(0);
});
it("unprotected granary ignition is real and feeds the ordinary food-loss simulation",()=>{
 const w=scene(),a=aim(w,"firebreak"),p=RIVAL_BANDS[a.kind];
 w.settlers[0].x=p.x;w.settlers[0].z=p.z+2;
 const food=w.granary.food;
 w.tick=a.due;
 stepRivalAnswer(w);
 expect(a.outcome).toBe("struck");
 const touched=houseCells(p.x,p.z).filter(i=>w.fire.burn[i]>0);
 expect(touched.length).toBeGreaterThan(0);
 expect(touched.every(i=>w.fire.cause[i]===0)).toBe(true);
 expect(w.settlers[0].memories.find(m=>m.kind==="saw_rival_answer")?.causedByGod).toBe(false);
 for(let i=0;i<45;i++)stepWorld(w,path,{settlers:false});
 expect(w.granary.food).toBeLessThan(food);
});
it("spells warn at the original intervention; wet ground alone does not claim player credit",()=>{
 const w=scene(),a=aim(w,"rain"),p=RIVAL_BANDS[a.kind];
 expect(w.events).toContainEqual({type:"rival_warning",kind:"dry-field",x:9,z:-3});
 w.settlers[0].x=p.x;w.settlers[0].z=p.z+2;
 w.fire.wet[fireCellIndex(p.x,p.z)]=30;
 w.tick=a.due;stepRivalAnswer(w);
 expect(a.outcome).toBe("blocked");
 expect(a.guardedByHand).toBe(false);
 expect(w.settlers[0].memories.some(m=>m.kind==="blocked_rival")).toBe(false);
});
