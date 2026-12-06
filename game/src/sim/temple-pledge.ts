import { SIM_HZ } from "../config";
import { nearestBurning } from "./fire";
import type { Settler, World } from "./types";

// The temple's western forecourt, outside the doorway, collider and Far Reach gate.
export const PLEDGE_STONE = { x: 27, z: -35 };
const FOOTINGS = [{ x: 25, z: -35 }, { x: 27, z: -33 }] as const;

export interface TemplePledge {
  witness: number;
  listener: number;
  side: "hand" | "violet";
  calledAt: number;
  pledgedAt?: number;
  cancelled?: boolean;
}

export function pledgeOf(world: World, s: Settler): TemplePledge | undefined {
  const p = world.chapter?.templePledge;
  return p?.pledgedAt != null && p.witness === s.id ? p : undefined;
}

export function pledgeFooting(world: World, s: Settler) {
  const p = world.chapter?.templePledge;
  if (!p || p.cancelled || p.pledgedAt != null || world.outcome?.ended ||
      world.chapter?.island?.travel === "reach" || nearestBurning(world.fire, PLEDGE_STONE.x, PLEDGE_STONE.z, 8)) return;
  return s.id === p.witness ? FOOTINGS[0] : s.id === p.listener ? FOOTINGS[1] : undefined;
}

/** A firsthand witness can make a pledge; a neighbour corroborates the record, not the deity. */
export function stepTemplePledge(world: World): void {
  const c = world.chapter;
  const w = c?.hearthWitness, telling = w?.telling;
  if (!c || world.outcome?.ended || c.island?.travel === "reach") return;
  if (!c.templePledge) {
    if (!w?.revised || w.visitedAt == null || !telling?.inspected ||
        world.tick < telling.inspected.at + 4 * SIM_HZ || w.settler === telling.listener ||
        w.visitedAt >= telling.at || telling.at > telling.inspected.at) return;
    const witness = world.settlers.find(s => s.id === w.settler && s.alive);
    const listener = world.settlers.find(s => s.id === telling.listener && s.alive);
    if (!witness || !listener) return;
    c.templePledge = { witness: witness.id, listener: listener.id, side: w.actor, calledAt: world.tick };
    world.events.push({type:"temple_pledge_called"});
    return;
  }
  const p = c.templePledge;
  if (p.pledgedAt != null || p.cancelled) return;
  const participants = [p.witness,p.listener].map(id => world.settlers.find(s => s.id === id));
  if (participants.some(s => !s?.alive)) { p.cancelled = true; return; }
  if (!participants.every(s => {
    if (!s || s.task?.kind !== "temple_pledge" || s.state !== "praying" || s.stateTicks < 3 * SIM_HZ) return false;
    const spot = pledgeFooting(world,s);
    return spot && Math.hypot(s.x-spot.x,s.z-spot.z) < 1.9;
  })) return;
  p.pledgedAt = world.tick;
  world.events.push({type:"temple_pledged", side:p.side});
}
