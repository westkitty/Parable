import { RAIN_RADIUS, SIM_HZ } from "../config";
import type { Miracle } from "../input/gesture";
import { shiftBelief, witnesses } from "./belief";
import { fireCellIndex, igniteAt } from "./fire";
import { remember } from "./settler";
import { LAYOUT } from "./terrain";
import type { World } from "./types";
import { addItem } from "./world";
import { terrainHeight } from "./terrain";

export const MARKS = ["reed", "sun", "fork"] as const;
export type GodMark = typeof MARKS[number];
export const MARK_LABEL: Record<GodMark, string> = { reed: "The Reed", sun: "The Sun", fork: "The Fork" };
export const HOME_WAY = { x: 26, z: -19 };
export const REACH = { x: 50, z: -48 };
export const REACH_WAY = { x: 52.5, z: -49 };
export const REACH_SHRINE = { x: 47.5, z: -45 };
// The beds straddle a shared catchment: one well-placed cloud can water both.
export const REACH_BEDS = [{ x: 46.5, z: -36.5 }, { x: 51.5, z: -36.5 }] as const;
export const REACH_BASIN = { x: 49, z: -36.5 };
export const REACH_SOAK_TICKS = SIM_HZ * 2;
export const REACH_GROW_TICKS = SIM_HZ * 6;
export interface RainBed { watered: number; plantedAt: number | null; bloomed: boolean }

export const EXPERIMENT_COST = { fireball: 20, rain: 30, upgrade: 12 } as const;

export interface IslandProgress {
  symbol: GodMark | null;
  painted: GodMark | null;
  painter: number | null;
  chosenAt: number;
  travel: "valley" | "reach";
  crossings: number;
  shrineBuilt: boolean;
  ritualStudy: boolean;
  calmCamera: boolean;
  fear: number;
  recovery: number;
  intervention: number;
  rainGarden?: [RainBed, RainBed];
}

export function island(world: World): IslandProgress | null {
  if (!world.chapter) return null;
  return world.chapter.island ??= { symbol: null, painted: null, painter: null, chosenAt: -1,
    travel: "valley", crossings: 0, shrineBuilt: false, ritualStudy: false, calmCamera: false,
    fear: 0, recovery: 0, intervention: -1 };
}

export function chooseMark(world: World, mark: GodMark): boolean {
  const a = island(world);
  if (!a || a.symbol === mark) return false;
  a.symbol = mark;
  a.chosenAt = world.tick;
  const wall = LAYOUT.mural;
  const painter = world.settlers.filter(s => s.alive && s.state !== "held" && s.state !== "airborne")
    .sort((s,t) => Math.hypot(s.x-wall.x,s.z-wall.z)-Math.hypot(t.x-wall.x,t.z-wall.z))[0];
  a.painter = painter?.id ?? null;
  return true;
}

/** Existing village painting work is the only thing that inscribes a selected symbol. */
export function paintChosenMark(world: World, painter: number): void {
  const a = island(world);
  if (!a?.symbol || a.painted === a.symbol) return;
  a.painted = a.symbol;
  a.painter = painter;
  world.events.push({ type: "island_mark", painter });
}

export function crossReach(world: World, toward: "valley" | "reach"): boolean {
  const a = island(world);
  if (!a || world.chapter?.rival !== "answered" || a.travel === toward) return false;
  a.travel = toward;
  if (a.crossings === 0 && toward === "reach") {
    for (const [dx,dz] of [[-5,2],[3,4]]) {
      const x=REACH_SHRINE.x+dx, z=REACH_SHRINE.z+dz;
      addItem(world,"log",x,terrainHeight(x,z)+0.55,z);
    }
  }
  a.crossings++;
  return true;
}

export function buildReachShrine(world: World): boolean {
  const a = island(world);
  if (!a || a.travel !== "reach" || a.shrineBuilt) return false;
  const logs = world.items.filter(i => i.kind === "log" && i.state === "loose" && i.godTouched &&
    i.restTicks >= 8 && Math.hypot(i.p[0] - REACH_SHRINE.x, i.p[2] - REACH_SHRINE.z) <= 2.6);
  if (logs.length < 2) return false;
  for (const log of logs.slice(0,2)) { log.state = "gone"; log.claimedBy = null; }
  a.shrineBuilt = true;
  world.events.push({ type:"island_shrine" });
  return true;
}

/** Local planting progresses in the shared world even when the Hand returns to the valley. */
export function stepReachGarden(world: World): void {
  const a = world.chapter?.island;
  if (!a || a.crossings === 0 || world.chapter?.rival !== "answered") return;
  const fresh = (): RainBed => ({ watered: 0, plantedAt: null, bloomed: false });
  const garden = a.rainGarden ??= [fresh(), fresh()];
  for (const [i, p] of REACH_BEDS.entries()) {
    const bed = garden[i];
    if (bed.bloomed) continue;
    if (bed.plantedAt !== null) {
      if (world.tick - bed.plantedAt < REACH_GROW_TICKS) continue;
      bed.bloomed = true;
      if (garden.every(b => b.bloomed)) world.events.push({ type: "island_garden" });
      continue;
    }
    const wet = world.clouds.some(c => !c.held && c.ttl > 0 && Math.hypot(c.x-p.x, c.z-p.z) < RAIN_RADIUS);
    if (wet && ++bed.watered >= REACH_SOAK_TICKS) bed.plantedAt = world.tick;
  }
}

export function localCost(world: World, kind: Miracle, base: number, x: number, z: number): number {
  const a = island(world);
  return a?.shrineBuilt && a.travel === "reach" && (kind === "rain" || kind === "sanctuary") &&
    Math.hypot(x-REACH_SHRINE.x,z-REACH_SHRINE.z) <= 15 ? Math.ceil(base * 0.75) : base;
}

export type HeldCharge = { family: "fireball" | "rain"; paid: number; tier: 1 | 2; used?: boolean };
export function reserveStudy(world: World, family: HeldCharge["family"], x: number, z: number): HeldCharge | null {
  const paid = localCost(world, family, EXPERIMENT_COST[family], x, z);
  if (!world.learned.includes(family) || world.power < paid) return null;
  world.power -= paid;
  return { family, paid, tier: 1 };
}
export function upgradeStudy(world: World, charge: HeldCharge): boolean {
  if (charge.family !== "fireball" || charge.tier !== 1 || world.power < EXPERIMENT_COST.upgrade) return false;
  charge.tier = 2;
  charge.paid += EXPERIMENT_COST.upgrade;
  world.power -= EXPERIMENT_COST.upgrade;
  return true;
}
export function finishStudy(world: World, charge: HeldCharge, commit: boolean): void {
  if (!charge.paid) return;
  if (commit) { if (!charge.used) world.miraclesCast++; }
  else world.power = Math.min(100, world.power + charge.paid);
  charge.paid = 0;
}

export function pourStudy(world: World, charge: HeldCharge, x: number, z: number): boolean {
  if (charge.family !== "fireball" || charge.tier !== 2 || charge.paid < 4) return false;
  if (igniteAt(world,x,z,2.1,true) === 0) return false;
  if (!charge.used) world.miraclesCast++;
  charge.used = true;
  charge.paid -= 4;
  return true;
}

/** Definite witnesses and reports are distinct, even if both eventually hear the same story. */
export function relayAftermath(world: World): void {
  const a = island(world);
  if (!a || world.tick % (SIM_HZ * 3) !== 0) return;
  for (const speaker of world.settlers) {
    if (!speaker.alive || speaker.state === "flee" || speaker.state === "held") continue;
    const event = speaker.memories.find(m => m.causedByGod && world.tick - m.tick > SIM_HZ &&
      ["saw_rain_quench","saw_house_warded","saw_firebreak","saw_fire"].includes(m.kind) &&
      world.tick-m.tick < SIM_HZ * 90);
    if (!event) continue;
    const listener = witnesses(world,speaker.x,speaker.z,3.8).find(s => s.id !== speaker.id &&
      s.state !== "flee" && s.state !== "held" && !s.memories.some(m => m.kind === event.kind || m.kind === "heard_aftermath" && m.about === speaker.id));
    if (!listener) continue;
    remember(world,listener,"heard_aftermath",event.place,true,event.feeling,speaker.id);
    // Hearsay can be discussed; direct belief attribution remains with the people who saw the act.
    return;
  }
}

export function markRivalSpark(world: World, x: number, z: number): void {
  const a = island(world);
  if (!a || a.intervention !== -1) return;
  a.intervention = world.tick;
  if (fireCellIndex(x,z) < 0) return;
  const n=igniteAt(world,x,z,2.8,false);
  for (const s of witnesses(world,x,z,17)) if (n) shiftBelief(world,s,"a violet spark struck from the old ridge",{f:2});
  world.events.push({type:"island_rival_spark",x,z,ignited:n>0});
}
