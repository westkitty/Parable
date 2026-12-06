import type { TemplePledge } from "./temple-pledge";
import type { HearthWitness } from "./hearth-witness";
import { recordRivalChoice, stepRivalAnswer, type RivalAnswer, type RivalChoice } from "./rival-answer";
import { RIVAL_HOME, stepRivalHearth, type RivalHearth } from "./rival-hearth";
import type { IslandProgress } from "./island";
import { SIM_DT, SIM_HZ } from "../config";
import type { PathFn } from "../nav/grid";
import { markRivalSpark } from "./island";
import { shiftBelief, witnesses } from "./belief";
import { fireCellCenter, igniteAt, nearestBurning } from "./fire";
import { remember, setState } from "./settler";
import { LAYOUT, isWater, terrainHeight } from "./terrain";
import type { Item, World } from "./types";

export const HEARTH = { x: 10, z: 19 };
export const BREAK = { x: 12, z: 3 };
export const CATCH = { x: LAYOUT.shrine.x + 6, z: LAYOUT.shrine.z + 4 };
export const SECOND_ALTAR = { x: LAYOUT.shrine.x + 8, z: LAYOUT.shrine.z - 1 };
export const CHAPTER_FIRE = { x: 9, z: -3 };
// One authored spot ember from the active field fire, not a new rival attack.
export const HEARTH_EMBER = { x: RIVAL_HOME.x - 1, z: RIVAL_HOME.z - 5 };
export const HEARTH_EMBER_DELAY = 8 * SIM_HZ;
const BELL_START = { x: -40, z: -35 };
const RELAY = [0, 1, 2, 3];

export interface Chapter {
  opened: boolean;
  island?: IslandProgress;
  bellFlight?: { item: number; began: number };
  hearers: number[];
  relayedAt: number;
  rival: "waiting" | "diverted" | "answered";
  fireDue: number;
  fireStarted: boolean;
  fieldSparkIgnited?: boolean;
  hearthEmberResolved?: boolean;
  breakBuilt: boolean;
  firstAid: string | null;
  counterChoice?: RivalChoice;
  counterOrigin?: {x:number;z:number};
  counter?: RivalAnswer;
  rivalHearth?: RivalHearth;
  hearthWitness?: HearthWitness;
  templePledge?: TemplePledge;
}

export function startChapter(world: World): void {
  world.chapter = { opened: false, hearers: [world.settlers[0].id], relayedAt: 0,
    rival: "waiting", fireDue: -1, fireStarted: false, breakBuilt: false, firstAid: null };
  const bell = world.items.find(i => i.kind === "bellstone");
  if (bell) bell.p = [BELL_START.x, terrainHeight(BELL_START.x, BELL_START.z) + 0.6, BELL_START.z];
}

/** An authored gathering, but the telling itself needs a live speaker and a nearby listener. */
export function stepOpening(world: World, findPath: PathFn): Set<number> {
  const c = world.chapter, occupied = new Set<number>();
  if (!c || c.opened) return occupied;
  const group = RELAY.map(i => world.settlers[i]).filter(s => s?.alive);
  for (let i = 0; i < group.length; i++) {
    const s = group[i];
    if (s.state === "held" || s.state === "airborne") continue;
    occupied.add(s.id);
    const angle = i * Math.PI * 0.5;
    const x = HEARTH.x + Math.cos(angle) * 1.5, z = HEARTH.z + Math.sin(angle) * 1.5;
    if (Math.hypot(x - s.x, z - s.z) < 0.55) {
      s.heading = Math.atan2(HEARTH.x - s.x, HEARTH.z - s.z);
      setState(world, s, "idle"); continue;
    }
    if (!s.path.length && world.tick % 10 === 1) s.path = findPath(s.x, s.z, x, z) ?? [];
    if (!s.path.length) continue;
    const [a, b] = s.path[0];
    const dx = a - s.x, dz = b - s.z, d = Math.hypot(dx, dz);
    if (d <= 0.22) s.path.shift();
    else {
      const step = Math.min(d, 1.8 * SIM_DT);
      s.x += dx / d * step; s.z += dz / d * step; s.y = terrainHeight(s.x, s.z);
      s.heading = Math.atan2(dx, dz);
      setState(world, s, "walking");
    }
  }
  if (world.tick - c.relayedAt >= 2.2 * SIM_HZ) {
    const speaker = group.find(s => c.hearers.at(-1) === s.id) ?? group.find(s => c.hearers.includes(s.id));
    if (speaker) {
      const listener = group.find(s => !c.hearers.includes(s.id) && occupied.has(s.id) &&
        Math.hypot(s.x - speaker.x, s.z - speaker.z) < 4.3 &&
        Math.hypot(s.x - HEARTH.x, s.z - HEARTH.z) < 3);
      if (listener) {
        c.hearers.push(listener.id); c.relayedAt = world.tick;
        remember(world, listener, "heard_dream", "the hearth stones", false, "awed", speaker.id);
        world.events.push({ type: "chapter_telling", speaker: speaker.id, count: c.hearers.length });
      }
    }
  }
  // Recovery for an invalid/isolated path: release the authored gathering; never claim unobserved tellings.
  if ((c.hearers.length >= 4 && world.tick - c.relayedAt >= 2.3 * SIM_HZ) || world.tick > 48 * SIM_HZ) {
    c.opened = true;
    for (const s of group) { s.path = []; s.task = null; }
    world.events.push({ type: "chapter_birth" });
  }
  return occupied;
}

function at(item: Item, x: number, z: number, radius: number): boolean {
  const ground = terrainHeight(x, z);
  return item.state === "loose" && item.godTouched && item.restTicks >= 8 &&
    item.p[1] <= ground + 1.8 && Math.hypot(item.p[0] - x, item.p[2] - z) < radius;
}

function moveBell(world: World, item: Item, x: number, z: number, rival: boolean): void {
  item.p = [x, terrainHeight(x, z) + 0.65, z];
  item.v = [0, 0, 0]; item.w = [0, 0, 0]; item.restTicks = 0;
  // Requires a second actual delivery, independent of the original placement.
  item.godTouched = false;
  world.events.push({ type: "chapter_bell_move", item: item.id, rival });
}

export function chapterShrine(world: World): void {
  const c = world.chapter;
  if (!c?.opened || c.rival === "answered") return;
  const stone = world.items.find(i => i.kind === "bellstone");
  if (!stone) return;
  if (c.bellFlight) {
    const u = Math.min(1,(world.tick - c.bellFlight.began)/22);
    const x = LAYOUT.shrine.x+(CATCH.x-LAYOUT.shrine.x)*u;
    const z = LAYOUT.shrine.z+(CATCH.z-LAYOUT.shrine.z)*u;
    stone.p = [x,terrainHeight(x,z)+0.65+Math.sin(u*Math.PI)*2.35,z];
    if (u >= 1) { delete c.bellFlight; stone.state="loose"; moveBell(world,stone,CATCH.x,CATCH.z,false); }
    return;
  }
  if (stone.state === "loose" && (stone.p[1] < -1.5 || (isWater(stone.p[0], stone.p[2]) && stone.restTicks > 25) ||
      Math.max(Math.abs(stone.p[0]), Math.abs(stone.p[2])) > 75)) {
    const target = c.rival === "waiting" ? BELL_START : CATCH;
    moveBell(world, stone, target.x, target.z, false);
    return;
  }
  if (c.rival === "waiting" && at(stone, LAYOUT.shrine.x, LAYOUT.shrine.z, 2.4)) {
    c.rival = "diverted";
    c.bellFlight = {item: stone.id, began: world.tick};
    stone.state = "stacked"; // leaves Rapier while the authored rival impulse is shown
    stone.godTouched = false;
    stone.v = [0,0,0]; stone.w = [0,0,0];
    world.events.push({type:"chapter_bell_move",item:stone.id,rival:true});
    return;
  }
  if (c.rival === "diverted" && at(stone, SECOND_ALTAR.x, SECOND_ALTAR.z, 2.25)) {
    c.rival = "answered";
    stone.state = "stacked";
    stone.p = [SECOND_ALTAR.x, terrainHeight(SECOND_ALTAR.x, SECOND_ALTAR.z) + 0.95, SECOND_ALTAR.z];
    stone.v = [0, 0, 0]; stone.w = [0, 0, 0];
    world.shrine.awakened = true;
    world.shrine.glyphShownTick = world.tick;
    world.events.push({ type: "shrine_awake" });
  }
}

/** One real delivery clears a fixed strip of fuel; a fire outside the strip can still spread. */
export function stepChapterValley(world: World): void {
  const c = world.chapter;
  if (!c?.opened) return;
  if (!c.breakBuilt) {
    const log = world.items.find(i => i.kind === "log" && at(i, BREAK.x, BREAK.z, 2.35));
    if (log) {
      log.state = "stacked"; log.p = [BREAK.x, terrainHeight(BREAK.x, BREAK.z) + 0.42, BREAK.z];
      log.v = [0, 0, 0]; log.w = [0, 0, 0];
      c.breakBuilt = true;
      for (let i = 0; i < world.fire.fuel.length; i++) {
        const [x, z] = fireCellCenter(i);
        // Cross the meadow between the first fire and the near cottages.
        if (Math.abs(z - BREAK.z) < 2.05 && Math.abs(x - BREAK.x) < 11) world.fire.fuel[i] = 0;
      }
      chapterAid(world, "firebreak", BREAK.x, BREAK.z, "you opened a strip of bare earth");
    }
  }
  if (!c.fireStarted && c.fireDue >= 0 && world.tick >= c.fireDue) {
    c.fireStarted = true;
    const { x, z } = CHAPTER_FIRE;
    // Rain or a ward laid ahead of the spark may stop it: ignition honors both.
    c.fieldSparkIgnited = markRivalSpark(world,x,z);
  }
  if (c.fireStarted && (world.tick % 20) === 0) {
    const threat = world.sanctuaries.find(s => nearestBurning(world.fire, s.x, s.z, s.r + 4) &&
      world.houses.some(h => h.state === "standing" && Math.hypot(h.x - s.x, h.z - s.z) < s.r - 2));
    if (threat) chapterAid(world, "sanctuary", threat.x, threat.z, "you sheltered a house beside the fire");
  }
  // Only the original, still-burning field spark can feed this one ember. Existing
  // firebreaks and wet/sheltered ground retain their preventive value.
  if (!c.hearthEmberResolved && c.fireStarted && c.fireDue >= 0 && world.tick >= c.fireDue + HEARTH_EMBER_DELAY) {
    c.hearthEmberResolved = true;
    const fire = nearestBurning(world.fire, CHAPTER_FIRE.x, CHAPTER_FIRE.z, 3.5);
    if (c.fieldSparkIgnited && c.rival === "answered" && world.tick === c.fireDue + HEARTH_EMBER_DELAY && !world.outcome?.ended && !c.breakBuilt &&
        c.rivalHearth?.savedAt == null && fire && world.fire.cause[fire.idx] === 0 &&
        world.houses.some(h => h.x === RIVAL_HOME.x && h.z === RIVAL_HOME.z && h.state !== "ruin")) {
      const cells = igniteAt(world, HEARTH_EMBER.x, HEARTH_EMBER.z, 1, false);
      if (cells) world.events.push({type:"chapter_hearth_ember"});
    }
  }
  stepRivalAnswer(world);
  stepRivalHearth(world);
}

export function chapterAid(world: World, kind: "rain" | "firebreak" | "sanctuary", x: number, z: number, reason: string): void {
  const c = world.chapter;
  if (!c?.opened) return;
  recordRivalChoice(world,kind,x,z);
  const nearby = witnesses(world, x, z, 19);
  const memory = kind === "rain" ? "saw_rain_quench" : kind === "firebreak" ? "saw_firebreak" : "saw_house_warded";
  const fresh = nearby.filter(s => !s.memories.some(m => m.kind === memory));
  for (const s of fresh) {
    remember(world, s, memory, "the near valley", true, "grateful");
    shiftBelief(world, s, reason, { g: 8 });
  }
  if (!c.firstAid) { c.firstAid = kind; world.events.push({ type: "chapter_aid", kind, x, z }); }
}
