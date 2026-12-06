import { SIM_HZ } from "../config";
import { witnesses } from "./belief";
import { nearestBurning } from "./fire";
import { lineOfSight } from "./settler";
import { LAYOUT } from "./terrain";
import type { Settler, World } from "./types";

export const RIVAL_HOME = LAYOUT.houses[0];
export const RIVAL_CAIRN = { x: RIVAL_HOME.x + 4.5, z: RIVAL_HOME.z - 3 };
export const HEARTH_WARD_RADIUS = 7;
export const HEARTH_VISIT_DELAY = 8 * SIM_HZ;

export type HearthWitness = { actor: "hand" | "violet"; settler: number; seenAt: number; visitedAt: number | null };

export function witnessHearthRescue(world: World, actor: HearthWitness["actor"], x: number, z: number): void {
  const c = world.chapter;
  const house = world.houses.find(h => h.x === RIVAL_HOME.x && h.z === RIVAL_HOME.z);
  if (!c?.rivalHearth || c.hearthWitness || world.outcome?.ended || !house || house.state === "ruin" ||
      nearestBurning(world.fire, RIVAL_HOME.x, RIVAL_HOME.z, HEARTH_WARD_RADIUS)) return;
  // A personal response, not a poll. One actual observer, never hearsay or the carried/dropped.
  const near = witnesses(world, x, z, 14)
    .filter(s => s.state !== "held" && s.state !== "airborne" && lineOfSight(s.x, s.z, x, z))
    .sort((a,b) => Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z) || a.id-b.id)[0];
  if (near) c.hearthWitness = { actor, settler: near.id, seenAt: world.tick, visitedAt: null };
}

export function hearthWitnessOf(world: World, s: Settler): HearthWitness | undefined {
  const w = world.chapter?.hearthWitness;
  return w?.settler === s.id ? w : undefined;
}
