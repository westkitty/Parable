import { expect, it } from "vitest";
import { buildWalkable, makePathFinder } from "../src/nav/grid";
import { startChapter } from "../src/sim/chapter";
import { computeOutcome } from "../src/sim/economy";
import { fireCellIndex, houseCells } from "../src/sim/fire";
import { deserialize, serialize } from "../src/sim/save";
import { stepWorld } from "../src/sim/step";
import { villageFireResponse } from "../src/sim/tasks";
import { terrainHeight } from "../src/sim/terrain";
import { addItem, createWorld } from "../src/sim/world";

const path=makePathFinder(buildWalkable());
const setup=()=>{
 const w=createWorld(7,"village");startChapter(w);w.chapter!.opened=true;w.climate.enabled=false;
 return w;
};
it("stocked repair needs actual builder labor, then restores the roof and preserves the loss",()=>{
 const w=setup(),h=w.houses[1];
 h.state="burning";
 for(const i of houseCells(h.x,h.z)){w.fire.scorched[i]=1;w.fire.cause[i]=1;}
 const family=w.settlers.find(s=>s.home===h.id)!;
 stepWorld(w,path,{settlers:false});
 expect(h.state).toBe("ruin");
 expect(family.memories.some(m=>m.kind==="home_burned"&&m.causedByGod)).toBe(true);
 const site=w.sites.find(s=>s.house===h.id)!;
 const x=h.x,z=h.z+3.4,heat=fireCellIndex(x,z);
 w.fire.burn[heat]=40;
 for(let i=0;i<site.need;i++)addItem(w,"log",x,terrainHeight(x,z)+0.35,z);
 stepWorld(w,path,{settlers:false});
 expect(site.have).toBe(0);
 w.fire.burn.fill(0);
 stepWorld(w,path,{settlers:false});
 expect(site.have).toBe(site.need);
 expect(h.state).toBe("ruin");
 w.woodpile.count=0;
 const restored=deserialize(serialize(w,{tx:x,tz:z,yaw:0,dist:24})).world;
 let seenWork=false;
 for(let i=0;i<1600&&!restored.sites.find(s=>s.id===site.id)!.done;i++){
  stepWorld(restored,path);
  if(restored.settlers.some(s=>s.task?.ref===site.id&&s.state==="building"))seenWork=true;
 }
 expect(seenWork).toBe(true);
 expect(restored.houses.find(q=>q.id===h.id)?.state).toBe("standing");
 expect(restored.settlers.find(s=>s.id===family.id)?.memories.some(m=>m.kind==="home_burned")).toBe(true);
 expect(computeOutcome(restored,true).lines).toContain("Villagers rebuilt 1 home after the fire.");
 expect(houseCells(h.x,h.z).every(i=>restored.fire.cause[i]===0)).toBe(true);
});
it("a villager does not blame the Hand for weather after a separate cast in the chapter",()=>{
 const w=setup(),s=w.settlers[0];
 s.x=7;s.z=14;
 w.tick=(4-s.id%4)%4+400;w.godFireUntil=w.tick+1;
 const i=fireCellIndex(8,14);
 w.fire.burn[i]=40;w.fire.cause[i]=0;
 villageFireResponse(w,s,path);
 expect(s.memories.find(m=>m.kind==="saw_fire")?.causedByGod).toBe(false);
 const other=setup(),t=other.settlers[0];t.x=7;t.z=14;other.tick=w.tick;
 other.fire.burn[i]=40;other.fire.cause[i]=1;
 villageFireResponse(other,t,path);
 expect(t.memories.find(m=>m.kind==="saw_fire")?.causedByGod).toBe(true);
});
