import { SIM_HZ } from "../config";
import { witnesses } from "./belief";
import { extinguish, nearestBurning } from "./fire";
import { lineOfSight, remember } from "./settler";
import { LAYOUT } from "./terrain";
import type { World } from "./types";

export const RIVAL_HOME = LAYOUT.houses[0];
export const RIVAL_CAIRN = { x: RIVAL_HOME.x + 4.5, z: RIVAL_HOME.z - 3 };
export const HEARTH_WARD_RADIUS = 7;
export const HEARTH_WARNING = 3 * SIM_HZ;

export type RivalHearth = { due: number; savedAt: number | null };

/** The rival has one place of its own to defend, even when the Hand does nothing. */
export function stepRivalHearth(world: World): void {
  const c = world.chapter;
  if (!c?.opened || c.rival !== "answered" || world.outcome?.ended || c.rivalHearth?.savedAt != null) return;
  const { x, z } = RIVAL_HOME;
  // This is the original cottage and not a zone-wide defense for any house.
  const house = world.houses.find(h => h.x === x && h.z === z);
  if (!house || house.state === "ruin" || !nearestBurning(world.fire, x, z, HEARTH_WARD_RADIUS)) {
    // No fake rescue when the Hand (or the villagers' buckets) reaches the fire first.
    delete c.rivalHearth;
    return;
  }
  if (!c.rivalHearth) {
    c.rivalHearth = { due: world.tick + HEARTH_WARNING, savedAt: null };
    world.events.push({ type: "rival_hearth_warning" });
    return;
  }
  if (world.tick < c.rivalHearth.due) return;
  // Local fire-grid effect; not player Rain, Sanctuary, or a paid miracle.
  const cells = extinguish(world, x, z, HEARTH_WARD_RADIUS, 7 * SIM_HZ);
  if (!cells) { delete c.rivalHearth; return; }
  c.rivalHearth.savedAt = world.tick;
  for (const s of witnesses(world, x, z, 14)) {
    if (s.state === "held" || s.state === "airborne" || !lineOfSight(s.x, s.z, x, z)) continue;
    remember(world, s, "saw_rival_protect", "the near cottage", false, "grateful");
  }
  world.events.push({ type: "rival_hearth_saved", cells });
}
