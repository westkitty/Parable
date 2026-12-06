import { expect, it } from "vitest";
import { estimateThrow } from "../src/input/throw";
import { BREAK, CATCH, CHAPTER_FIRE, SECOND_ALTAR, chapterShrine, startChapter, stepChapterValley } from "../src/sim/chapter";
import { SIM_HZ } from "../src/config";
import { fireCellIndex, igniteAt } from "../src/sim/fire";
import { LAYOUT, terrainHeight } from "../src/sim/terrain";
import { addItem, createWorld } from "../src/sim/world";
import { castRain, castSanctuary, learn, stepWorld } from "../src/sim/step";
import { deserialize, serialize } from "../src/sim/save";
import { buildWalkable, makePathFinder } from "../src/nav/grid";
import type { Item } from "../src/sim/types";

const route = makePathFinder(buildWalkable());
const chapter = () => { const w = createWorld(7, "village"); startChapter(w); return w; };
const place = (item: Item, x: number, z: number) => {
  item.p = [x, terrainHeight(x, z) + 0.55, z]; item.state = "loose"; item.godTouched = true; item.restTicks = 11;
};
it("forms the Hand after three nearby tellings without freezing procedural village work", () => {
  const w = chapter();
  for (let i=0; i<47*SIM_HZ && !w.chapter?.opened; i++) stepWorld(w, route);
  expect(w.chapter?.opened).toBe(true);
  expect(w.events.filter(e => e.type === "chapter_telling")).toHaveLength(3);
  expect(w.events.filter(e => e.type === "chapter_birth")).toHaveLength(1);
  expect(w.settlers.filter(s=>s.memories.some(m=>m.kind==="heard_dream" && m.about != null))).toHaveLength(3);
});
it("the bell needs two settled deliveries, and the rival interruption preserves a real recoverable item", () => {
  const w = chapter(); w.chapter!.opened = true;
  const bell = w.items.find(i=>i.kind==="bellstone")!;
  place(bell, LAYOUT.shrine.x, LAYOUT.shrine.z); bell.restTicks = 2;
  chapterShrine(w); expect(w.chapter?.rival).toBe("waiting");
  bell.restTicks = 9; chapterShrine(w);
  expect(w.chapter?.rival).toBe("diverted"); expect(w.shrine.awakened).toBe(false);
  w.tick += 11; chapterShrine(w); expect(bell.p[1]).toBeGreaterThan(terrainHeight(bell.p[0],bell.p[2])+2);
  expect(bell.state).toBe("stacked");
  w.tick += 11; chapterShrine(w); expect(bell.p[0]).toBe(CATCH.x);expect(bell.state).toBe("loose");
  expect(w.events).toContainEqual({type:"chapter_bell_move",item:bell.id,rival:true});
  place(bell, SECOND_ALTAR.x, SECOND_ALTAR.z); chapterShrine(w);
  expect(w.chapter?.rival).toBe("answered"); expect(w.shrine.awakened).toBe(true);
  expect(bell.state).toBe("stacked"); expect(w.learned).not.toContain("rain");
  expect(learn(w,"rain")).toBe(true); expect(learn(w,"rain")).toBe(false);
  const save=deserialize(serialize(w,{tx:0,tz:0,yaw:0,dist:18})); expect(save.world.chapter?.rival).toBe("answered");
});
it("lost bell returns loose; the chapter fire is real, and only dropped rain extinguishes it", () => {
  const w = chapter(); w.chapter!.opened = true;
  const b=w.items.find(i=>i.kind==="bellstone")!; b.p[1]=-3; chapterShrine(w); expect(b.p[1]).toBeGreaterThan(0);
  expect(b.state).toBe("loose");
  w.chapter!.fireDue=1; stepWorld(w,route); expect(w.chapter?.fireStarted).toBe(true);
  const i=fireCellIndex(CHAPTER_FIRE.x,CHAPTER_FIRE.z);
  expect(w.fire.burn[i]).toBeGreaterThan(0); expect(w.fire.cause[i]).toBe(0);
  const index = castRain(w,CHAPTER_FIRE.x,CHAPTER_FIRE.z); const cloud=w.clouds.find(c=>c.id===index)!;
  for(let t=0;t<4;t++)stepWorld(w,route);
  expect(w.fire.burn[i]).toBeGreaterThan(0);
  cloud.held=false; for(let t=0;t<4;t++)stepWorld(w,route);
  expect(w.fire.burn[i]).toBe(0); expect(w.fire.wet[i]).toBeGreaterThan(0);
  expect(w.chapter?.firstAid).toBe("rain");
});
it("a delivered log removes fuel only across the prepared strip and credits nearby observers", () => {
  const w = chapter();w.chapter!.opened=true;
  const near=w.settlers[0], distant=w.settlers[1]; near.x=BREAK.x;near.z=BREAK.z+7;distant.x=-42;distant.z=-42;
  const i=fireCellIndex(BREAK.x-4,BREAK.z), outside=fireCellIndex(CHAPTER_FIRE.x,CHAPTER_FIRE.z);
  w.fire.fuel[i]=0.5; const other=w.fire.fuel[outside];
  const l=addItem(w,"log",BREAK.x,terrainHeight(BREAK.x,BREAK.z)+0.4,BREAK.z); place(l,BREAK.x,BREAK.z); stepChapterValley(w);
  expect(w.chapter?.breakBuilt).toBe(true);expect(l.state).toBe("stacked");
  expect(w.fire.fuel[i]).toBe(0);expect(w.fire.fuel[outside]).toBe(other);
  expect(near.memories.some(m=>m.kind==="saw_firebreak")).toBe(true);expect(distant.memories.some(m=>m.kind==="saw_firebreak")).toBe(false);
});
it("a Sanctuary protects the roof, not the whole valley, and is remembered when threatened", () => {
  const w=chapter(); w.chapter!.opened=true;w.chapter!.fireStarted=true;w.tick=20;
  const h=w.houses[0]; castSanctuary(w,h.x,h.z);
  expect(igniteAt(w,h.x,h.z,2,false)).toBe(0);
  w.fire.fuel[fireCellIndex(h.x+10,h.z)]=1;
  expect(igniteAt(w,h.x+10,h.z,1.3,false)).toBeGreaterThan(0);
  stepChapterValley(w);expect(w.chapter?.firstAid).toBe("sanctuary");
});
it("a stopped or stale carry never throws; a deliberate motion keeps direction and strength", () => {
  const fling=[{x:0,z:0,t:0},{x:2,z:1,t:38},{x:3,z:1.5,t:75}];
  expect(estimateThrow(fling,76).speed).toBeGreaterThan(15);
  expect(estimateThrow(fling,76).v[0]).toBeGreaterThan(0);
  expect(estimateThrow([...fling,{x:3,z:1.5,t:345}],345).speed).toBe(0);
  expect(estimateThrow(fling,300).speed).toBe(0);
  expect(estimateThrow([{x:0,z:0,t:40},{x:.025,z:-.01,t:56}],56).speed).toBe(0);
});
