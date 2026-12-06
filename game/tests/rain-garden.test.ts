import { expect, it } from "vitest";
import { buildWalkable, makePathFinder } from "../src/nav/grid";
import { startChapter } from "../src/sim/chapter";
import { crossReach, island, REACH_BASIN, REACH_BEDS, REACH_GROW_TICKS, REACH_SOAK_TICKS } from "../src/sim/island";
import { deserialize, serialize } from "../src/sim/save";
import { castRain, stepWorld } from "../src/sim/step";
import { createWorld } from "../src/sim/world";

const path = makePathFinder(buildWalkable());
const make = () => {
  const w = createWorld(7, "village");
  startChapter(w);
  w.chapter!.opened = true;
  w.chapter!.rival = "answered";
  return w;
};
const advance = (w: ReturnType<typeof make>, n: number) => {
  for (let i=0;i<n;i++) stepWorld(w,path,{settlers:false});
};
const cloud = (w: ReturnType<typeof make>, x:number, z:number) => {
  const id=castRain(w,x,z);
  return w.clouds.find(c=>c.id===id)!;
};
const center = REACH_BASIN;

it("does not initialize the garden before the first crossing, or bloom from a held or distant cloud", () => {
  const w=make();
  cloud(w,center.x,center.z);
  advance(w,REACH_SOAK_TICKS);
  expect(island(w)?.rainGarden).toBeUndefined();
  expect(crossReach(w,"reach")).toBe(true);
  cloud(w,center.x,center.z-12).held=false;
  advance(w,REACH_SOAK_TICKS+REACH_GROW_TICKS);
  expect(island(w)?.rainGarden?.map(b=>[b.watered,b.bloomed])).toEqual([[0,false],[0,false]]);
});
it("waters only covered beds and a cloud centered in the basin can reach both",() => {
  const w=make();
  crossReach(w,"reach");
  const [left]=REACH_BEDS;
  cloud(w,left.x-4,left.z).held=false;
  advance(w,REACH_SOAK_TICKS+REACH_GROW_TICKS);
  expect(island(w)?.rainGarden?.map(b=>b.bloomed)).toEqual([true,false]);
  expect(w.events.some(e=>e.type==="island_garden")).toBe(false);
  cloud(w,center.x,center.z).held=false;
  advance(w,REACH_SOAK_TICKS+REACH_GROW_TICKS);
  expect(island(w)?.rainGarden?.map(b=>b.bloomed)).toEqual([true,true]);
  advance(w,REACH_GROW_TICKS);
  expect(w.events.filter(e=>e.type==="island_garden")).toHaveLength(1);
});
it("an old save can start the garden; partial growth survives a save and completes off-camera",() => {
  const w=make();
  crossReach(w,"reach");
  delete island(w)!.rainGarden;
  cloud(w,center.x,center.z).held=false;
  advance(w,REACH_SOAK_TICKS);
  expect(island(w)?.rainGarden?.every(b=>b.plantedAt!==null && !b.bloomed)).toBe(true);
  expect(crossReach(w,"valley")).toBe(true);
  const {world:saved}=deserialize(serialize(w,{tx:26,tz:-19,yaw:0,dist:24}));
  expect(island(saved)?.travel).toBe("valley");
  advance(saved,REACH_GROW_TICKS);
  expect(crossReach(saved,"reach")).toBe(true);
  expect(island(saved)?.rainGarden?.every(b=>b.bloomed)).toBe(true);
  expect(saved.events.filter(e=>e.type==="island_garden")).toHaveLength(1);
  const readback=deserialize(serialize(saved,{tx:49,tz:-36.5,yaw:0,dist:24})).world;
  advance(readback,REACH_GROW_TICKS);
  expect(readback.events.some(e=>e.type==="island_garden")).toBe(false);
});
