# Parable: design readback after The First Harvest

**Baseline reviewed:** original Parable's November-derived browser edition, commit `6dccb9f` (not Parable Pro and not the Godot spike). **Design authority:** [July project design](https://github.com/westkitty/Parable/blob/6dccb9f/docs/PARABLE_PROJECT_DESIGN_AND_PLAN_2026-07-02.md) and the later [Godhood Contract](https://github.com/westkitty/Parable/blob/36707ec/docs/PARABLE_GODHOOD_CONTRACT_2026-09-17.md) / [held Fire and Water handoff](https://github.com/westkitty/Parable/blob/36707ec/docs/PARABLE_POST_PASS_FIRE_WATER_HANDOFF_2026-09-17.md). The newer interaction contract controls where the documents disagree.

| Goal | First Harvest baseline | What's still missing |
| --- | --- | --- |
| Be the Hand, not an RTS commander | Lift, place, throw, inscribe your mark, and move freely without a persistent HUD. The bell and harvest are actual objects. | A cold mouse/trackpad playthrough on the Mac is still the gate for precision, readable grip and unaided discovery. |
| Act on a living settlement | People haul, build, pray, feed themselves and have individual memories. Harvest food goes into the real store. Drought, smoke and hunger have consequences. | Recovery was less readable than damage. A fully stocked site could get stuck because the builder only looked for sites still short of wood. A separate divine fire could also falsely blame the Hand for the fire a chapter villager saw. |
| Find and learn miracles, not buy spells | Bell, shrine and contextual glyphs work. The opt-in Fire/Water study reserves worship and supports holding, cancellation and Fire upgrade. | The new casting grammar is not the production default; final glyph authority and the broader tier system aren't settled. |
| Be opposed by another god | The violet presence diverts the bell and starts one actual fire. Rain, shelter and a firebreak work differently. | The interruption is authored and brief. There is no sustained rival that visibly answers how the player governs, or competing settlement. |
| Make an island worth living in | The same saved valley survives a there-and-back trip, and the Far Reach affects the village economy. | This is one small valley, not an island campaign. Visual polish, natural wayfinding, physical device evidence and broader replay balance are still open. |

**Checkpoint: Ash & Timber.** Test the god-game loop where it matters most: a real fire ruins a home, the player places material, a villager finishes the work, and the repaired roof and the memory of loss coexist. A material donation isn't a magic reset. This is closer to the goal than adding another destination right now. Separate weather and Hand fire in the village witness routine. Keep the classic route, save format and ritual choices intact.

**After this:** play the bell, a fire response, and a repair without developer shortcuts on the Mac. Then tackle one local rival response that reacts to what the player did, before expanding to a second settlement. Decide the production Fire/Water glyphs with the newer contract in view; don't canonize the provisional binds by accident.

## Checkpoint after Ash & Timber: The Rival's Answer

The Black & White target is an embodied hand over a small, living place with another god to contend with; the project explicitly favors that first game's direct manipulation over RTS-style commands. Prior to this checkpoint, Parable passed the small-scale manipulation test in Chromium but behaved more like a series of arranged challenges when it came to opposition. The revised checkpoint adds a single legible reply: extinguish the first fire with Rain and the rival dries the wheat; use a functioning Sanctuary or cut the firebreak and the rival goes after the granary instead. You can see the violet sign, decide what to spend, and protect the target. The response comes from the first qualifying act, not a menu or hidden morality score. Saves retain the warning and the result. This is a one-response proof, not a general opponent or a territory campaign.

The next high-value human check is to play two approaches cold on a Mac. Can you feel the Hand's weight, work out what the violet presence wants without reading the guide, and see the villagers recover? Longer term, a rival should have something of its own to protect and give the player a real reason to care about the residents on both sides. Don't add a new map just to increase the count.

## Next checkpoint: The Second Hearth

The browser build is closest to the brief when the Hand does physical work and the villagers keep living with the result: deliver a bell, drop rain, haul a basket, leave timber for someone else to build with. It is furthest away when another god behaves only like a scheduled hazard. The Rival’s Answer reacts to the player, but it has never had anything to lose.

The original cottage now bears a violet cairn. Once the bell has been answered, a real fire close to that cottage makes the rival visibly turn toward it. If the flames persist, violet puts them out locally once that year. A player or a villager can get there first; no fire means no rescue or credit. Witnesses remember who acted, and the year’s account records the rival's help without awarding the Hand worship or changing global allegiance. A pending rescue survives saving, and no other cottage inherits the protection. This gives the rival a stake in the same landscape, not a new combat menu or another map.

What still separates Parable from its Black & White target: a human hasn't confirmed the weight and precision of the Hand on the Mac, the rival doesn't yet have recurring relationships or competing village allegiance, and the full miracle grammar remains provisional. For the next human pass, watch the same cottage with and without intervening: can you tell why violet moved and whose act changed the outcome without reading a guide?

## The Cottage Ember

**Readback against the goal.** Parable's bell, Rain, harvest and timber already make the Hand an actor in the world, not a cursor for orders. The weak point was that the rival's care for its own little patch was easier to prove in a test rig than to meet on a visit. On the previous build's fresh bell-and-Rain route at seed 7, the field fire burned out without ever waking the cottage cairn.

The cottage is now part of that route. A field fire still burning eight seconds after ignition can send one ember near the cottage. A laid firebreak, cool ground or Sanctuary can defeat the threat; so can a bucket or released Rain. A visible violet signal gives the player a short choice to act or let the other god help. Credit belongs to the actual rescuer. This builds one shared crisis on existing systems instead of an RTS command or another map. The event does not force conversion, change the original spell grammar or grant worship to the Hand for standing by.

What's missing for the full Black & White feel: residents forming lasting loyalties from what they see; a rival with recurring stakes beyond this chapter; and the weight and precision of the Hand under unaided human play. The next upgrade should give a named witness one later voluntary action influenced by the remembered rescue, without replacing village-level temple allegiance with a meter.

## The Witness's Walk

The Cottage Ember gives two gods a real stake in one house, but a short memory and an unchanged work schedule still make the villagers feel like spectators. This checkpoint gives the nearest direct witness one choice that the player can see later. A villager who saw violet stop the fire goes to its cairn. If released Rain stopped it instead, the witness goes to the Hand's painted wall. They go by foot when safe and after tending to urgent needs. Hover to see who helped and where the witness is going. This memory survives normal fleeting moods and save/load.

This is one person's response, not village conversion. They do not generate prayer power or advance the mural for this visit. No new map, global score or rewrite of the temple's formal allegiance role. The next meaningful question is whether repeated acts by either god can earn or lose a resident's trust without turning it into a meter. The player's unevaluated Mac Hand feel and the broader, player-paced rival remain real gaps.

## A Second Look

One grateful walk was a better signal than a meter, but treating the first rescuer as permanent still felt arbitrary. A named observer who has finished that first visit can now reconsider after seeing the other god deliver real help. The earlier deed remains part of their story. The actual Far Reach food delivery or a later successful cottage rescue can change where they choose to go next. No credit for merely carrying the basket or holding a cloud, no change if the named witness is absent, and no power or faction flip. This is competing actions, not a conversion rule. The temple still owns any future formal allegiance.

## Word Around the Village

Belief should travel through people, not a global meter. A villager who completed both walks can tell one nearby neighbour afterward. The listener can report that they heard it, not that they saw it. No rumour awards worship, changes the listener's allegiance, or travels when the speaker is working or in danger. This separates the first witness's decision from the spread of their account.

## Two Stones

After both visits the villager leaves two small readable tokens, so the choice can still be seen without catching the walk or reading a status panel. The wall and the cairn tell the same named story. They prove a person can be grateful to both gods while the village's formal allegiance stays undecided. The next larger step is a temple ceremony with a genuine collective consequence, not adding a village-wide score to this small encounter.

## Seeing for Themselves

The neighbour doesn't merely receive new dialogue. When safe and free, they walk to a reachable thank-you stone and inspect it. They can now say what they saw (the stone) and what they did not (the rescue). Nothing changes village faith or generates prayer power. This gives the story a second visible effect while keeping a villager's knowledge tied to where they have actually been. A later temple milestone can ask what would make this action consequential enough for the entire village, without inventing that approval here.

## The Temple Pledge

The existing chapter already does several things in the spirit of <i>Black &amp; White</i>: the Hand handles real objects, settlers see and remember particular deeds, and another god can earn gratitude. The gap was that none of that visibly redirected worship. The first proof is deliberately small. Two people walk to the western temple forecourt. The firsthand witness pledges; the listener attests that the pledge happened without claiming to have seen the original deeds. A ring or diamond appears over the temple stone, and the pledged person's future daily prayer takes a different route. There is no global conversion score, miracle-power award for agreeing, or control over the entire village.

This is one local temple story, not a finished god-war system. Multiple villages and contested temple ownership, actual creature learning, and natural mouse/trackpad acceptance remain open.
