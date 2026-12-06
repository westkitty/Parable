import { expect, it } from "vitest";
import { startChapter } from "../src/sim/chapter";
import { computeOutcome } from "../src/sim/economy";
import { extinguish, fireCellIndex, igniteAt } from "../src/sim/fire";
import { HEARTH_WARNING, RIVAL_HOME, stepRivalHearth } from "../src/sim/rival-hearth";
import { deserialize, serialize } from "../src/sim/save";
import { createWorld } from "../src/sim/world";

const { x, z } = RIVAL_HOME;
const scene = () => {
  const world = createWorld(7, "village");
  startChapter(world);
  Object.assign(world.chapter!, { opened: true, rival: "answered", fireStarted: true });
  return world;
};
const light = (w: ReturnType<typeof scene>) => {
  expect(igniteAt(w, x, z, 1, true)).toBeGreaterThan(0);
  stepRivalHearth(w);
};

it("acts once on real fire, remembers a pending rescue through save/load, and does not take the Hand's worship", () => {
  const w = scene();
  const near = w.settlers[0], far = w.settlers[1];
  near.x=x; near.z=z+1; far.x=-48; far.z=-48;
  Object.assign(w.settlers[2], {x,z,state:"held"});
  const other = w.houses[1];
  igniteAt(w, other.x, other.z, 1, false);
  const power = w.power, miracles = w.miraclesCast;
  light(w);
  expect(w.chapter!.rivalHearth).toEqual({ due:HEARTH_WARNING, savedAt:null });
  w.tick=HEARTH_WARNING-1;
  stepRivalHearth(w);
  expect(w.fire.burn[fireCellIndex(x,z)]).toBeGreaterThan(0);
  const r=deserialize(serialize(w,{tx:0,tz:0,yaw:0,dist:32})).world;
  r.tick++;
  stepRivalHearth(r);
  expect(r.fire.burn[fireCellIndex(x,z)]).toBe(0);
  expect(r.fire.burn[fireCellIndex(other.x,other.z)]).toBeGreaterThan(0);
  expect(r.power).toBe(power);
  expect(r.miraclesCast).toBe(miracles);
  expect(r.chapter!.counterChoice).toBeUndefined();
  expect(r.settlers[0].memories.find(m=>m.kind==="saw_rival_protect")?.causedByGod).toBe(false);
  expect(r.settlers.slice(1,3).every(s=>!s.memories.some(m=>m.kind==="saw_rival_protect"))).toBe(true);
  expect(computeOutcome(r,true).lines).toContain("The violet presence put out the fire at the near cottage.");
  r.fire.wet.fill(0);
  r.tick++;
  light(r);
  expect(r.fire.burn[fireCellIndex(x,z)]).toBeGreaterThan(0);
  expect(r.events.filter(e=>e.type==="rival_hearth_saved")).toHaveLength(1);
});

it("does not claim a rescue if somebody else puts out the fire before violet acts", () => {
  const w=scene();
  light(w);
  extinguish(w,x,z,7,0);
  w.tick=HEARTH_WARNING;
  stepRivalHearth(w);
  expect(w.chapter!.rivalHearth).toBeUndefined();
  expect(w.events.some(e=>e.type==="rival_hearth_saved")).toBe(false);
  light(w);
  expect(w.chapter!.rivalHearth?.due).toBe(HEARTH_WARNING*2);
});

it("leaves a ruin, an unopened chapter, and the classic village alone", () => {
  const worlds=[scene(),scene(),createWorld(7,"village")];
  worlds[0].houses[0].state="ruin";
  worlds[1].chapter!.rival="diverted";
  for(const w of worlds) {
    light(w);
    w.tick=HEARTH_WARNING;
    stepRivalHearth(w);
    expect(w.chapter?.rivalHearth).toBeUndefined();
    expect(w.fire.burn[fireCellIndex(x,z)]).toBeGreaterThan(0);
  }
});
