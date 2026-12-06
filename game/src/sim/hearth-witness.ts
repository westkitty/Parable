import { SIM_HZ } from "../config";
import { witnesses } from "./belief";
import { nearestBurning } from "./fire";
import { lineOfSight, remember } from "./settler";
import { LAYOUT } from "./terrain";
import type { Settler, World } from "./types";

export const RIVAL_HOME = LAYOUT.houses[0];
export const RIVAL_CAIRN = { x: RIVAL_HOME.x + 4.5, z: RIVAL_HOME.z - 3 };
export const HEARTH_WARD_RADIUS = 7;
export const HEARTH_VISIT_DELAY = 8 * SIM_HZ;
export const THANKS_STONES = {
  violet: {x:RIVAL_CAIRN.x-0.8,z:RIVAL_CAIRN.z+1.35},
  hand: {x:LAYOUT.mural.x+2.9,z:LAYOUT.mural.z+0.9},
} as const;

export function pairedThanks(world: World): string | null {
  const w=world.chapter?.hearthWitness;
  if (!w?.revised || w.visitedAt==null) return null;
  return world.settlers.find(s=>s.id===w.settler)?.name ?? null;
}

type Actor = "hand" | "violet";
type Deed = "rescue" | "harvest";
export type HearthWitness = {
  actor: Actor; settler: number; seenAt: number; visitedAt: number | null;
  revised?: { from: Actor; firstSeenAt: number; firstVisitAt: number; deed: Deed };
  telling?: { listener: number; at: number; inspected?: { site: Actor; at: number } };
};

function canSee(s: Settler, x: number, z: number): boolean {
  return s.alive && s.state !== "held" && s.state !== "airborne" &&
    Math.hypot(s.x-x,s.z-z) <= 14 && lineOfSight(s.x,s.z,x,z);
}

function reconsider(world: World, actor: Actor, deed: Deed, x: number, z: number): void {
  const c = world.chapter, w = c?.hearthWitness;
  if (!c || !w || w.actor === actor || w.revised || w.visitedAt == null ||
      world.tick <= w.visitedAt || world.outcome?.ended) return;
  const s = world.settlers.find(s => s.id === w.settler);
  if (!s || !canSee(s,x,z)) return;
  c.hearthWitness = {actor,settler:w.settler,seenAt:world.tick,visitedAt:null,
    revised:{from:w.actor,firstSeenAt:w.seenAt,firstVisitAt:w.visitedAt,deed}};
}

export function witnessReachDelivery(world: World, x: number, z: number): void {
  reconsider(world,"hand","harvest",x,z);
}

export function witnessHearthRescue(world: World, actor: HearthWitness["actor"], x: number, z: number): void {
  const c = world.chapter;
  const house = world.houses.find(h => h.x === RIVAL_HOME.x && h.z === RIVAL_HOME.z);
  if (!c?.rivalHearth || world.outcome?.ended || !house || house.state === "ruin" ||
      nearestBurning(world.fire, RIVAL_HOME.x, RIVAL_HOME.z, HEARTH_WARD_RADIUS)) return;
  if (c.hearthWitness) return reconsider(world,actor,"rescue",x,z);
  // A personal response, not a poll. One actual observer, never hearsay or the carried/dropped.
  const near = witnesses(world, x, z, 14)
    .filter(s => canSee(s,x,z))
    .sort((a,b) => Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z) || a.id-b.id)[0];
  if (near) c.hearthWitness = { actor, settler: near.id, seenAt: world.tick, visitedAt: null };
}

export function hearthWitnessOf(world: World, s: Settler): HearthWitness | undefined {
  const w = world.chapter?.hearthWitness;
  return w?.settler === s.id ? w : undefined;
}

/** Someone can pass this story on, but overhearing it is not a firsthand act of faith. */
export function stepHearthStory(world: World): void {
  const w=world.chapter?.hearthWitness;
  if (!w?.revised || w.visitedAt==null || w.telling || world.outcome?.ended ||
      world.tick-w.visitedAt<5*SIM_HZ || world.tick%SIM_HZ!==0) return;
  const s=world.settlers.find(q=>q.id===w.settler);
  if (!s?.alive || s.state!=="idle" || s.task || nearestBurning(world.fire,s.x,s.z,8)) return;
  const eligible = (q:Settler) => q.id!==s.id &&
    ["idle","walking","returning","resting"].includes(q.state) &&
    lineOfSight(s.x,s.z,q.x,q.z) &&
    !q.memories.some(m=>(m.kind==="saw_rival_protect" || m.kind==="saw_rain_quench" || m.kind==="saw_reach_gift") && m.tick>=w.seenAt);
  const q=witnesses(world,s.x,s.z,4.2).filter(eligible)
    .sort((a,b)=>Math.hypot(a.x-s.x,a.z-s.z)-Math.hypot(b.x-s.x,b.z-s.z)||a.id-b.id)[0];
  if (!q) return;
  w.telling={listener:q.id,at:world.tick};
  remember(world,q,"heard_second_walk","the village",false,"calm",s.id);
}

export function pendingStoneVisit(world: World, s: Settler) {
  const telling=world.chapter?.hearthWitness?.telling;
  return telling?.listener===s.id && !telling.inspected && pairedThanks(world) &&
    world.tick>=telling.at+6*SIM_HZ ? telling : undefined;
}
