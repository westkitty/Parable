import { expect, it } from "vitest";
import { startChapter } from "../src/sim/chapter";
import { computeOutcome } from "../src/sim/economy";
import { BASKET_HALF_Y, crossReach, GRANARY_RECEIVING, island, REACH_BASKET, REACH_FREIGHT, REACH_PROVISIONS, stepReachHarvest, VALLEY_FREIGHT } from "../src/sim/island";
import { deserialize, serialize } from "../src/sim/save";
import { terrainHeight } from "../src/sim/terrain";
import { createWorld } from "../src/sim/world";

const setup = () => {
  const w=createWorld(7,"village");
  startChapter(w);
  w.chapter!.opened=true;
  w.chapter!.rival="answered";
  crossReach(w,"reach");
  return w;
};
const bloom = () => ({watered:40,plantedAt:100,bloomed:true});
const saved = (w: ReturnType<typeof setup>) => deserialize(serialize(w,{tx:30,tz:14,yaw:0,dist:24})).world;
const set = (b: ReturnType<typeof setup>["items"][number],p:{x:number;z:number}) => {
  b.state="loose";b.godTouched=true;b.restTicks=20;b.p=[p.x,terrainHeight(p.x,p.z)+BASKET_HALF_Y,p.z];
};

it("old saves receive exactly one physical basket only after both beds bloom", () => {
  const w=setup();
  island(w)!.rainGarden=[bloom(),{...bloom(),bloomed:false}];
  stepReachHarvest(w);
  expect(island(w)?.harvest).toBeUndefined();
  island(w)!.rainGarden![1].bloomed=true;
  stepReachHarvest(w);
  const h=island(w)!.harvest!;
  expect(w.items.find(b=>b.id===h.item)?.p.at(0)).toBe(REACH_BASKET.x);
  const r=saved(w);
  stepReachHarvest(r);
  expect(r.items.filter(i=>i.kind==="harvest-basket")).toHaveLength(1);
  expect(island(r)?.harvest?.item).toBe(h.item);
});

it("only rested freight crosses; only a second physical delivery feeds the village, once", () => {
  const w=setup();
  island(w)!.rainGarden=[bloom(),bloom()];
  stepReachHarvest(w);
  const id=island(w)!.harvest!.item;
  const b=w.items.find(i=>i.id===id)!;
  set(b,REACH_FREIGHT);b.restTicks=0;
  crossReach(w,"valley");
  expect(island(w)?.harvest?.valley).toBe(false);
  crossReach(w,"reach");
  set(b,REACH_FREIGHT);
  crossReach(w,"valley");
  expect(b.id).toBe(id);
  expect(b.p[0]).toBe(VALLEY_FREIGHT.x);
  expect(b.godTouched).toBe(false);
  const r=saved(w), food=r.granary.food;
  const same=r.items.find(i=>i.id===id)!;
  const [near,far]=r.settlers;
  [near.x,near.z]=[GRANARY_RECEIVING.x,GRANARY_RECEIVING.z];
  [far.x,far.z]=[0,-30];
  stepReachHarvest(r);
  expect(r.granary.food).toBe(food);
  set(same,GRANARY_RECEIVING);same.state="held";
  stepReachHarvest(r);
  expect(r.granary.food).toBe(food);
  same.state="loose";
  stepReachHarvest(r);stepReachHarvest(r);
  expect(r.granary.food).toBe(food+REACH_PROVISIONS);
  expect(same.state).toBe("gone");
  expect(near.memories.some(m=>m.kind==="saw_reach_gift")).toBe(true);
  expect(far.memories.some(m=>m.kind==="saw_reach_gift")).toBe(false);
  expect(computeOutcome(r,true).lines.join(" ")).toContain("Far Reach harvest");
  const after=saved(r);
  stepReachHarvest(after);
  expect(after.granary.food).toBe(food+REACH_PROVISIONS);
  expect(after.items.filter(i=>i.kind==="harvest-basket")).toHaveLength(1);
});

it("a lost basket returns on the current bank without repeating the harvest", () => {
  const w=setup();
  island(w)!.rainGarden=[bloom(),bloom()];
  stepReachHarvest(w);
  const b=w.items.find(i=>i.kind==="harvest-basket")!;
  b.p=[-100,-4,-100];stepReachHarvest(w);
  expect(b.p[0]).toBe(REACH_BASKET.x);
  set(b,REACH_FREIGHT);crossReach(w,"valley");
  b.p=[-100,-4,-100];stepReachHarvest(w);
  expect(b.p[0]).toBe(VALLEY_FREIGHT.x);
  expect(w.items.filter(i=>i.kind==="harvest-basket")).toHaveLength(1);
});

it.each(["present","absent","held","first visit pending"] as const)("a real food delivery can change only its original witness’s choice: %s",mode=>{
  const w=setup();
  island(w)!.rainGarden=[bloom(),bloom()];
  stepReachHarvest(w);
  const b=w.items.find(i=>i.id===island(w)!.harvest!.item)!;
  set(b,REACH_FREIGHT);
  crossReach(w,"valley");
  const [one,other]=w.settlers;
  w.tick=200;
  [other.x,other.z]=[GRANARY_RECEIVING.x,GRANARY_RECEIVING.z+2];
  [one.x,one.z]=mode==="absent"?[-48,-48]:[GRANARY_RECEIVING.x,GRANARY_RECEIVING.z+2];
  if(mode==="held") one.state="held";
  w.chapter!.hearthWitness={actor:"violet",settler:one.id,seenAt:10,visitedAt:mode==="first visit pending"?null:100};
  stepReachHarvest(w); // no new attribution just because a basket crossed
  expect(w.chapter!.hearthWitness.actor).toBe("violet");
  set(b,GRANARY_RECEIVING);
  const n=w.granary.food;
  stepReachHarvest(w);
  expect(w.granary.food).toBe(n+6);
  const after=saved(w);
  const h=after.chapter!.hearthWitness!;
  expect(h.settler).toBe(one.id);
  expect(h.actor).toBe(mode==="present"?"hand":"violet");
  if(mode==="present"){
    expect(h.revised).toEqual({from:"violet",firstSeenAt:10,firstVisitAt:100,deed:"harvest"});
    expect(h.visitedAt).toBeNull();
  }else expect(h.revised).toBeUndefined();
});
