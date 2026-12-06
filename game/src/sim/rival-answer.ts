import { RAIN_RADIUS, SIM_HZ } from "../config";
import { shiftBelief, witnesses } from "./belief";
import { fireCellIndex, igniteAt, inSanctuary } from "./fire";
import { lineOfSight, remember } from "./settler";
import { LAYOUT } from "./terrain";
import type { World } from "./types";

export type RivalChoice = "rain" | "sanctuary" | "firebreak";
export type RivalKind = "dry-field" | "granary-fire";
export type RivalOutcome = "blocked" | "struck" | "no-effect";
export type RivalAnswer = { choice: RivalChoice; kind: RivalKind; due: number; outcome: RivalOutcome | null; guardedByHand?: boolean };
export const RIVAL_WARNING = 18 * SIM_HZ;
export const RIVAL_FIELDS = {x: LAYOUT.field.x,z:LAYOUT.field.z};
export const RIVAL_STORES = {x:LAYOUT.granary.x,z:LAYOUT.granary.z};
export const RIVAL_BANDS = { "dry-field": RIVAL_FIELDS, "granary-fire": RIVAL_STORES } as const;

/** One retaliation per year. Its target comes from an actual intervention, not a dialogue choice. */
export function recordRivalChoice(world: World, choice: RivalChoice, x: number, z: number): void {
  const c=world.chapter;
  if (!c?.opened || c.rival!=="answered" || c.counterChoice || world.outcome?.ended) return;
  if (c.fireStarted || choice==="firebreak") { c.counterChoice=choice; c.counterOrigin={x,z}; }
}

export function stepRivalAnswer(world: World): void {
  const c=world.chapter;
  if (!c?.fireStarted || !c.counterChoice || c.rival!=="answered" || world.outcome?.ended || c.counter?.outcome) return;
  const away=c.island?.travel==="reach";
  if (!c.counter) {
    if (away) return;
    const kind=c.counterChoice==="rain" ? "dry-field" : "granary-fire";
    c.counter={choice:c.counterChoice,kind,due:world.tick+RIVAL_WARNING,outcome:null};
    const origin=c.counterOrigin ?? RIVAL_BANDS[kind];
    world.events.push({type:"rival_warning",kind,x:origin.x,z:origin.z});
    return;
  }
  if (away) {c.counter.due++;return;}
  const a=c.counter;
  if (world.tick<a.due) return;
  const {x,z}=RIVAL_BANDS[a.kind];
  const i=fireCellIndex(x,z);
  const shielded=i>=0 && inSanctuary(world,i);
  const freshRain=world.clouds.some(q=>!q.held && q.ttl>0 && Math.hypot(q.x-x,q.z-z)<RAIN_RADIUS);
  const wet=i>=0 && world.fire.wet[i]>0;
  if (shielded || freshRain || wet) { a.outcome="blocked"; a.guardedByHand=shielded||freshRain; }
  else if(a.kind==="granary-fire") {
    // The regular fire simulation, with non-player provenance. The granary loses real stores only while burning.
    a.outcome=igniteAt(world,x,z,2.4,false)>0 ? "struck" : "no-effect";
  } else {
    let dried=0;
    for(const p of world.plots) {
      if (p.dead || p.moisture<=0.02 || Math.hypot(p.x-x,p.z-z)>7) continue;
      p.moisture=Math.max(0,p.moisture-0.43);dried++;
    }
    a.outcome=dried ? "struck" : "no-effect";
  }
  for (const s of witnesses(world,x,z,15)) {
    if (s.state==="held" || s.state==="airborne" || !lineOfSight(s.x,s.z,x,z)) continue;
    if (a.outcome==="blocked" && a.guardedByHand) {
      remember(world,s,"blocked_rival",a.kind==="dry-field"?"the wheat field":"the granary",true,"grateful");
      shiftBelief(world,s,"you answered the violet omen",{g:7});
    } else if (a.outcome==="struck") {
      remember(world,s,"saw_rival_answer",a.kind==="dry-field"?"the wheat field":"the granary",false,"scared");
      shiftBelief(world,s,"the violet presence struck again",{f:5});
    }
  }
  world.events.push({type:"rival_answer",kind:a.kind,outcome:a.outcome,guardedByHand:!!a.guardedByHand});
}
