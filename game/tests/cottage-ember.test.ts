import { expect, it } from "vitest";
import { CHAPTER_FIRE, HEARTH_EMBER, HEARTH_EMBER_DELAY, startChapter, stepChapterValley } from "../src/sim/chapter";
import { extinguish, nearestBurning } from "../src/sim/fire";
import { deserialize, serialize } from "../src/sim/save";
import { createWorld } from "../src/sim/world";

const setup = () => {
  const world=createWorld(7,"village");
  startChapter(world);
  Object.assign(world.chapter!,{opened:true,rival:"answered",fireDue:20});
  world.tick=20;
  stepChapterValley(world);
  expect(world.chapter!.fieldSparkIgnited).toBe(true);
  expect(nearestBurning(world.fire,CHAPTER_FIRE.x,CHAPTER_FIRE.z,3.5)).not.toBeNull();
  return world;
};

it("sends one non-Hand ember after the original spark; reload doesn't duplicate it", () => {
  const w=setup();
  w.tick+=HEARTH_EMBER_DELAY-1;
  stepChapterValley(w);
  expect(w.chapter!.rivalHearth).toBeUndefined();
  const r=deserialize(serialize(w,{tx:0,tz:0,yaw:0,dist:32})).world;
  r.tick++;
  stepChapterValley(r);
  const ember=nearestBurning(r.fire,HEARTH_EMBER.x,HEARTH_EMBER.z,1.6);
  expect(ember).not.toBeNull();
  expect(r.fire.cause[ember!.idx]).toBe(0);
  expect(r.events.some(e=>e.type==="chapter_hearth_ember")).toBe(true);
  expect(r.chapter!.rivalHearth?.savedAt).toBeNull();
  r.tick++;
  stepChapterValley(r);
  expect(r.events.filter(e=>e.type==="chapter_hearth_ember")).toHaveLength(1);
});

it.each(["quench","firebreak","wet","shelter","legacy"] as const)("doesn't invent or retry a cottage fire after %s", (scenario) => {
  const w=setup();
  if (scenario==="quench") extinguish(w,CHAPTER_FIRE.x,CHAPTER_FIRE.z,5,0);
  if (scenario==="firebreak") w.chapter!.breakBuilt=true;
  if (scenario==="wet") extinguish(w,HEARTH_EMBER.x,HEARTH_EMBER.z,4,200);
  if (scenario==="shelter") w.sanctuaries.push({id:1000,...HEARTH_EMBER,r:4,ttl:200});
  if (scenario==="legacy") delete w.chapter!.fieldSparkIgnited;
  w.tick+=HEARTH_EMBER_DELAY;
  stepChapterValley(w);
  expect(nearestBurning(w.fire,HEARTH_EMBER.x,HEARTH_EMBER.z,2)).toBeNull();
  expect(w.chapter!.rivalHearth).toBeUndefined();
  expect(w.chapter!.hearthEmberResolved).toBe(true);
  w.tick++;
  stepChapterValley(w);
  expect(w.events.some(e=>e.type==="chapter_hearth_ember")).toBe(false);
});
