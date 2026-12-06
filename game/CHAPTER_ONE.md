# Parable · The Dry Year | Chapter One

The November Three.js and Rapier game is the base. The new route is the default; add `?classic=1` to play the unchanged November scenario structure, or `?scenario=solo` for the Hand sandbox. Chapter saves and year records have independent storage keys.

## Play the first route

1. Wait for Ilse and the other villagers to tell the dream at the hearth stones. The Hand appears once the story has passed through the gathering. Left-drag to pan, middle-drag to orbit, wheel to zoom.
2. Follow the stepping stones from the meadow toward the old bell shrine. Hold the right button to pick up the carved bell stone at the approach. Set it down gently on the first altar. Follow where it goes when another presence interrupts. Carry it to the second cradle between the two tall stones. A lost bell returns to the approach or the catch ring.
3. Trace the spiral and a sideways wave beside the newly visible blue inscription to learn Rain, without spending worship or casting while learning. Repeat the ritual to hold a cloud. Left-click over the fire to release it. The gold inscription teaches Sanctuary with a ring; repeat it around the house to shelter that area. These are November gesture bindings, not final production glyph decisions.
4. As another approach, carry a loose log to the paired posts above the cottages. This makes a strip of bare earth. It doesn't put out flames or make the valley fireproof: wind can carry embers around it. The wider ten-day Dry Year still runs in the background. Use the temple's tablets to save or restart.

## Checks and limits

- Unit tests cover the actual social relay, the two offerings and recovery, dropped as opposed to held rain, dry fuel removal, roof protection, local witnesses, save state, and throw sampling.
- The exact seeded armed-stroke corpus now reads 4/500 wanders as potential finishers, down from the November branch's documented 14/500. This is a synthetic regression metric, not a human gesture-success rate.
- Chapter browser test uses rendered Chrome input to carry and release both stone deliveries and trace and drop Rain. Camera placement and tick advancement use explicit test harness controls for repeatability. The birth, shrine state, cast and fire are actual simulation code. Other intervention strategies are separately tested as simulation behaviors.
- One shrine and one threatened stretch of the November valley are extended. No new island, production miracle semantics, Godot migration, or new third-party assets. Human Hand feel, natural discovery without directions, all-day balance, and physical MacBook performance are not accepted by automated results.

Development: from repository root, `npm --prefix game ci`, `npm --prefix game test`, `npm --prefix game run build`, then `npm --prefix game run preview`. Public Pages ships only the built chapter and asset notices. Local Chromium without Playwright's recording binary may use `PW_NO_VIDEO=1`.
