import { PLEDGE_STONE } from "./sim/temple-pledge";
import { THANKS_STONES, pairedThanks } from "./sim/hearth-witness";
import { BASKET_HALF_Y, GRANARY_RECEIVING, REACH_FREIGHT, chooseMark, crossReach, finishStudy, HOME_WAY, island, localCost, pourStudy, REACH, REACH_BASIN, REACH_SHRINE, REACH_WAY, reserveStudy, upgradeStudy, type GodMark, type HeldCharge } from "./sim/island";
import { startChapter, BREAK, CATCH, SECOND_ALTAR, CHAPTER_FIRE } from "./sim/chapter";
import { RIVAL_CAIRN, RIVAL_HOME } from "./sim/rival-hearth";
import { RIVAL_BANDS } from "./sim/rival-answer";
import { ChapterView } from "./render/chapter";
import * as THREE from "three";
import { CAM_MAX_DIST, HAND_CARRY_HEIGHT, HAND_HOVER_HEIGHT, HAND_HOVER_PICK_RADIUS, MIRACLE_COST, RITUAL_ARM_MS, SIM_DT, SIM_HZ, STUDY_MURAL_S, DAY_S } from "./config";
import { DebugOverlay, FrameStats } from "./debug/overlay";
import { Hand } from "./hand/hand";
import { Controller, type GameApi, type Grabbable } from "./input/controller";
import type { GestureResult, Miracle } from "./input/gesture";
import { buildWalkable, makePathFinder } from "./nav/grid";
import { readSave, writeSave } from "./persist/storage";
import { LOG_HALF_LENGTH, LOG_RADIUS, Physics } from "./physics/physics";
import { ItemViews, FireView, SettlerViews } from "./render/actors";
import { MIRACLE_NAME } from "./render/glyphs";
import { WorldMarks } from "./render/marks";
import { MiracleViews } from "./render/miracles";
import { VillageView } from "./render/village";
import { buildBuildings } from "./render/buildings";
import { CameraRig, DEFAULT_CAMERA } from "./render/camera";
import { buildEnvironment, followSun, updateHaze, type Water } from "./render/environment";
import { Particles } from "./render/particles";
import { TerrainView } from "./render/terrain";
import { Vegetation, windUniform } from "./render/vegetation";
import { burningCount, createFireGrid, igniteAt, nearestBurning, scorchedCount } from "./sim/fire";
import { computeOutcome } from "./sim/economy";
import { dropGolem, grabGolem, teachHaul, wakeGolem } from "./sim/golems";
import { castBeacon, castFertility, castHeal, castLightning, castStone, castWind } from "./sim/miracles";
import { beliefSummary, villageBelief } from "./sim/belief";
import { deserialize, hashWorld, serialize } from "./sim/save";
import { trees } from "./sim/scenery";
import { describeAll, describeDetail, describeSettler, grabSettler, releaseSettler } from "./sim/settler";
import { GLYPH_STONE_TRACE_RADIUS } from "./config";
import { canAfford, castRain, castSanctuary, dissolveFireball, fireballImpact, learn, spend, stepWorld } from "./sim/step";
import { LAYOUT, terrainHeight } from "./sim/terrain";
import type { Item, Settler, World } from "./sim/types";
import { addItem, createWorld, getItem, getSettler } from "./sim/world";
import { Cairns, fallenFromRecords } from "./render/cairns";
import { TempleChamber, type TabletAction, type TempleRecord } from "./temple/temple";

const params = new URLSearchParams(location.search);
const TEST = params.get("test") === "1";
const SEED = Number(params.get("seed") ?? 7) || 7;
// ?scenario=solo is the M1 sandbox (Ilse alone, free Fireball); the default is the M2-M4 village and its Dry Year.
const SCENARIO = params.get("scenario") === "solo" ? "solo" : "village";
const CHAPTER = SCENARIO === "village" && params.get("classic") !== "1" && (!TEST || params.get("chapter") === "1");
const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
const RECORDS_KEY = CHAPTER ? "parable.records.chapter-one" : "parable.records.v1";
const SAVE_KEY = CHAPTER ? "dry-year-chapter-one" : undefined;
const DAY_TICKS = DAY_S * SIM_HZ;

type TempleMode = "world" | "flying" | "fading-in" | "chamber" | "fading-out";

async function boot(): Promise<void> {
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  const fade = document.getElementById("fade") as HTMLDivElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // ?lowres=1 renders at half resolution: used only by the headless software-GPU test runs to keep them fast.
  const LOWRES = params.get("lowres") === "1";
  renderer.setPixelRatio(LOWRES ? 0.5 : Math.min(window.devicePixelRatio, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const rig = new CameraRig(window.innerWidth / window.innerHeight);
  const { sun, water } = buildEnvironment(scene, renderer) as { sun: THREE.DirectionalLight; water: Water };
  const terrain = new TerrainView();
  scene.add(terrain.mesh);

  const flames = new Particles(1800, THREE.AdditiveBlending, 0.12);
  const smoke = new Particles(900, THREE.NormalBlending, 0.25);
  const trace = new Particles(1400, THREE.AdditiveBlending, 0.05);
  scene.add(smoke.points, flames.points, trace.points);

  const [physics, vegetation, buildings, itemViews] = await Promise.all([
    Physics.create(),
    (async () => {
      const v = new Vegetation();
      await v.build();
      return v;
    })(),
    buildBuildings(),
    (async () => {
      const v = new ItemViews(flames);
      await v.init();
      return v;
    })(),
  ]);
  scene.add(vegetation.group, buildings.group, itemViews.group);
  const villageView = new VillageView();
  const miracles = new MiracleViews(scene);
  const settlerViews = new SettlerViews();
  scene.add(villageView.group, settlerViews.group);
  const marks = new WorldMarks();
  await marks.init();
  scene.add(marks.group);
  const cairns = new Cairns();
  scene.add(cairns.group);
  const cairnLabel = document.createElement("div");
  cairnLabel.className = "bubble";
  cairnLabel.id = "cairn";
  cairnLabel.style.display = "none";
  document.body.appendChild(cairnLabel);
  const fireView = new FireView(flames, smoke, scene);
  const chamber = new TempleChamber();
  await chamber.init(CHAPTER);

  const hand = new Hand();
  scene.add(hand.group);
  // Soft ring on the ground under the hand: where it will touch.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.95, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff1c9"), transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 2;
  scene.add(ring);

  const findPath = makePathFinder(buildWalkable());
  function makeWorld(): World {
    const w = createWorld(SEED, SCENARIO);
    if (CHAPTER) { startChapter(w); if (params.get("ritual") === "study") island(w)!.ritualStudy=true; }
    return w;
  }
  let world: World = makeWorld();
  const chapterView = CHAPTER ? new ChapterView(scene) : null;
  const chapterLabel = document.createElement("div");
  chapterLabel.className = "bubble chapter-voice";
  chapterLabel.hidden = true;
  document.body.appendChild(chapterLabel);
  let chapterSpeech: { text: string; x: number; y: number; z: number; end: number } | null = null;
  function chapterSays(text: string, x: number, z: number, seconds = 5, y = terrainHeight(x, z) + 2.8): void {
    chapterSpeech = { text, x, y, z, end: time + seconds };
  }
  await settlerViews.sync(world);
  await villageView.init(world);
  let baseFuel = createFireGrid(world.scenario === "village").fuel;
  const showVillage = () => {
    villageView.group.visible = world.scenario === "village";
    // The M1 cottage stays in both scenarios (it is house 0 of the village).
  };
  showVillage();
  cairns.set(world.scenario === "village" ? fallenFromRecords(loadRecords()) : []);

  let held: Grabbable | null = null;
  let settlerAi = true; // test hook can pause Ilse to isolate hand-control checks
  let lastReleasePoint: [number, number, number] | null = null;
  let templeMode: TempleMode = "world";
  let simAcc = 0;
  let hoverSettlerTime = 0;
  let lastGesture: GestureResult | null = null;
  let lastSimMs = 0;
  const frameStats = new FrameStats();
  const overlay = new DebugOverlay();
  const handTarget = new THREE.Vector3(0, 3, 0);
  const lastGround = new THREE.Vector3(DEFAULT_CAMERA.tx, 1, DEFAULT_CAMERA.tz);
  const log: string[] = [];
  const note = (s: string) => {
    log.push(`${world.tick}: ${s}`);
    if (log.length > 240) log.shift();
  };

  /** The settler the hand is over / holding; Ilse (the first settler) for the M1 hooks. */
  const settler = () => world.settlers[0];
  const settlerOf = (id: number): Settler | undefined => getSettler(world, id);
  const pickableSettler = (s: Settler) => s.alive && s.state !== "airborne" && s.state !== "dead";
  let heldCloud: number | null = null;
  let charge: HeldCharge | null = null;
  let travelling = false;
  let lastPour = -1;
  let teachGolemId: number | null = null;
  let taughtLog: {id:number;x:number;z:number} | null = null;
  function endCharge(commit: boolean): void {
    if (charge) { finishStudy(world, charge, commit); charge=null; }
  }
  function cancelCharge(): void {
    if (!charge) return;
    if (heldCloud!=null) {
      world.clouds=world.clouds.filter(c=>c.id!==heldCloud);
      heldCloud=null;
    }
    if (held?.kind==="item") {
      const it=getItem(world,held.id);
      if (it?.kind==="fireball") { dissolveFireball(it); physics.remove(it.id); held=null; hand.setPose("open"); }
    }
    endCharge(false);
  }
  let studyTime = 0;
  let endShown = false;
  const endCard = document.createElement("div");
  endCard.id = "endcard";
  endCard.style.display = "none";
  document.body.appendChild(endCard);
  const pickRadius = () => Math.max(HAND_HOVER_PICK_RADIUS, rig.dist * 0.03);
  const raycaster = new THREE.Raycaster();

  const game: GameApi = {
    rig,
    pick(ground, ray) {
      if (held) return null;
      raycaster.ray.copy(ray);
      raycaster.far = 400;
      // Exact hits on meshes win.
      const hits = raycaster.intersectObjects([settlerViews.group, ...itemViews.pickables(), ...marks.golemPickables()], true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o) {
          if (o.userData.golemId != null) {
            const gm = world.golems.find((x) => x.id === o!.userData.golemId);
            if (gm) return { kind: "golem", id: gm.id };
            break;
          }
          if (o.userData.settlerId != null) {
            const s = settlerOf(o.userData.settlerId as number);
            if (s && pickableSettler(s)) return { kind: "settler", id: s.id };
            break;
          }
          if (o.userData.itemId != null) {
            const it = getItem(world, o.userData.itemId as number);
            if (it && (it.kind === "log" || it.kind === "bellstone" || it.kind === "harvest-basket") && (it.state === "loose" || it.state === "carried")) return { kind: "item", id: it.id };
            break;
          }
          o = o.parent;
        }
      }
      if (!ground) return null;
      // Otherwise: nearest grabbable to the hand's touch point.
      let best: Grabbable | null = null;
      let bestD = pickRadius();
      for (const it of world.items) {
        if ((it.kind !== "log" && it.kind !== "bellstone" && it.kind !== "harvest-basket") || (it.state !== "loose" && it.state !== "carried")) continue;
        const d = Math.hypot(it.p[0] - ground.x, it.p[2] - ground.z);
        if (d < bestD) {
          bestD = d;
          best = { kind: "item", id: it.id };
        }
      }
      for (const gm of world.golems) {
        const d = Math.hypot(gm.x - ground.x, gm.z - ground.z);
        if (d < Math.max(2.2, pickRadius()) && d < bestD + 1) {
          bestD = d;
          best = { kind: "golem", id: gm.id };
        }
      }
      let bestS = Math.max(1.2, pickRadius() * 0.8);
      for (const s of world.settlers) {
        if (!pickableSettler(s)) continue;
        const ds = Math.hypot(s.x - ground.x, s.z - ground.z);
        if (ds < bestS && ds < bestD + 0.4) {
          bestS = ds;
          best = { kind: "settler", id: s.id };
        }
      }
      return best;
    },
    grab(g) {
      if (held) return false;
      if (g.kind === "item") {
        const it = getItem(world, g.id);
        if (!it) return false;
        for (const s of world.settlers) {
          if (s.carrying === it.id) {
            s.carrying = null;
            s.state = "idle";
            s.stateTicks = 0;
          }
          if (s.targetItem === it.id) s.targetItem = null;
        }
        if (teachGolemId !== null && it.kind === "log") taughtLog={id:it.id,x:it.p[0],z:it.p[2]};
        it.state = "held";
        if (it.kind === "harvest-basket") it.restTicks = 0;
        it.claimedBy = null;
        it.godTouched = true;
        physics.sync(world);
      } else if (g.kind === "golem") {
        const gm = world.golems.find((x) => x.id === g.id);
        if (!gm) return false;
        grabGolem(world, gm);
      } else {
        const s = settlerOf(g.id);
        if (!s || !pickableSettler(s)) return false;
        grabSettler(world, s);
      }
      held = g;
      hand.setPose("grip");
      note(`grab ${g.kind} ${g.id}`);
      return true;
    },
    release(v, gentle, ground, safe) {
      if (!held) return;
      const g = held;
      held = null;
      const gp = ground ?? lastGround;
      lastReleasePoint = [gp.x, gp.y, gp.z];
      if (g.kind === "golem") {
        // Golems are too heavy to throw: wherever the hand lets go, it is set down, and that place is its work.
        const gm = world.golems.find((x) => x.id === g.id);
        if (gm) {
          const job = dropGolem(world, gm, gp.x, gp.z);
          note(`golem ${gm.id} set down: ${gm.awake ? job : "dormant"}`);
        }
        hand.setPose("open");
        return;
      }
      if (g.kind === "settler") {
        const s = settlerOf(g.id);
        if (!s) return;
        if (gentle) releaseSettler(world, s, gp.x, Math.max(terrainHeight(gp.x, gp.z), 0), gp.z, [0, 0, 0], false);
        else releaseSettler(world, s, s.x, s.y, s.z, v, true);
        settlerViews.get(s.id)?.snap(s);
      } else {
        const it = getItem(world, g.id);
        if (!it) return;
        if (it.kind === "fireball" && (gentle || safe)) {
          dissolveFireball(it);
          endCharge(false);
          puff(it.p);
        } else if (gentle) {
          if (!safe && teachGolemId!==null && taughtLog?.id===it.id &&
              Math.hypot(gp.x-world.woodpile.x,gp.z-world.woodpile.z)<3.25 &&
              teachHaul(world,teachGolemId,taughtLog.x,taughtLog.z)) {
            chapterSays("The vessel learned where you found wood. It will repeat the haul when the store runs low.",gp.x,gp.z,7);
            teachGolemId=null;taughtLog=null;
          }
          it.state = "loose";
          // Rest height from the land under the log's centre and both ends, so it never starts buried on a slope.
          const ax = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(it.q[0], it.q[1], it.q[2], it.q[3]));
          ax.y = 0;
          if (ax.lengthSq() < 1e-6) ax.set(0, 0, 1);
          ax.normalize().multiplyScalar(LOG_HALF_LENGTH);
          const hs = [0, 1, -1].map((k) => Math.max(terrainHeight(gp.x + ax.x * k, gp.z + ax.z * k), 0));
          if (it.kind === "harvest-basket") {
            it.q = [0, 0, 0, 1];
            it.restTicks = 0;
            it.p = [gp.x, Math.max(terrainHeight(gp.x,gp.z),0) + BASKET_HALF_Y + 0.08, gp.z];
          } else it.p = [gp.x, Math.max(...hs) + (it.kind === "log" ? LOG_RADIUS : 0.5) + 0.02, gp.z];
          it.v = [0, 0, 0];
          it.w = [0, 0, 0];
          // Fresh dynamic body at the set-down point (no leftover kinematic motion).
          physics.remove(it.id);
          physics.sync(world);
          physics.place(it.id, it.p);
        } else {
          // Tier II is poured while the grip is held. Letting go refunds any unused charge.
          if (it.kind === "fireball" && charge?.tier === 2) {
            dissolveFireball(it);endCharge(false);hand.setPose("open");return;
          }
          if (it.kind === "fireball") endCharge(true);
          it.state = "loose";
          it.v = v;
          // Tumble about the horizontal axis across the throw (deterministic: no random spin).
          it.w = it.kind === "log" ? [v[2] * 0.35, 0.6, -v[0] * 0.35] : [0, 0, 0];
          // Leaves from where the hand is this instant (this event's touch point at carry height).
          it.p = [gp.x, gp.y + HAND_CARRY_HEIGHT + 0.35 - (it.kind === "log" ? 0.85 : 0.75), gp.z];
          physics.sync(world);
          physics.launch(it.id, it.p, it.v, it.w);
        }
      }
      hand.setPose("open");
      note(`release ${g.kind} ${gentle ? "gentle" : "throw"} v=${v.map((x) => x.toFixed(1)).join(",")}`);
    },
    holding: () => held,
    cast(kind, stroke) {
      // Open glyphs act where the stroke ended. The stroke can close inside an input event (the hand
      // pauses, then moves on) before this frame refreshes lastGround, so take the end from the stroke.
      const end = stroke[stroke.length - 1];
      if (end) lastGround.copy(end);
      return castMiracle(kind, stroke);
    },
    interact(_ray, ground) {
      if (heldCloud != null) {
        if (ground) lastGround.copy(ground);
        dropCloud();
        return true;
      }
      return interactWorld(ground);
    },
    blocked: () => templeMode !== "world" || travelling || world.chapter?.opened === false,
    ritualStudy: () => !!island(world)?.ritualStudy,
    traceHeld: () => charge !== null,
    resolveHeldGesture(r) {
      if (!charge) return false;
      if (r === "shake") { cancelCharge(); controller.ritual.disarm(); return true; }
      if (r.kind==="spiral" && upgradeStudy(world,charge)) {
        chapterSays("The flame flows now. Hold and move the right button to pour; release to stop.",lastGround.x,lastGround.z,6);
        return true;
      }
      return false;
    },
    cancelRitual: cancelCharge,

    chamberPointer(ndc, click) {
      if (templeMode !== "chamber") return;
      const a = chamber.pointer(ndc);
      if (click && a) void tablet(a);
    },
    onTrace(points, style) {
      if (!points.length) {
        trace.clear();
        return;
      }
      if (style === "drawing" || style === "drawing-armed") {
        // Only the newest segment: the glyph appears under the hand as it is drawn.
        const a = points[points.length - 2] ?? points[points.length - 1];
        const b = points[points.length - 1];
        const hot = style === "drawing-armed";
        for (let k = 0; k < 4; k += 1) {
          const p = a.clone().lerp(b, k / 4);
          trace.emit(p.x, p.y + 0.15, p.z, 0, 0.05, 0, hot ? 0.6 : 0.5, hot ? 1.2 : 0.7, 1.0, hot ? 0.55 : 0.85, hot ? 0.15 : 0.45, hot ? 0.5 : 0.35);
        }
        return;
      }
      const life = style === "armed" ? RITUAL_ARM_MS / 1000 : 1.4;
      const [r, g, b] = style === "armed" ? [1.0, 0.8, 0.3] : [0.9, 0.4, 0.1];
      for (let i = 1; i < points.length; i += 1) {
        for (let k = 0; k < 3; k += 1) {
          const p = points[i - 1].clone().lerp(points[i], k / 3);
          trace.emit(p.x, p.y + 0.2, p.z, 0, style === "cast" ? 1.5 : 0.05, 0, style === "cast" ? 0.9 : 0.8, life, r, g, b, style === "cast" ? 0.45 : 0.9);
        }
      }
    },
    onGesture(r) {
      lastGesture = r;
      note(`gesture ${r.kind}${r.kind === "spiral" ? (r.clockwise ? " cw" : " ccw") : ""}`);
    },
  };

  const controller = new Controller(canvas, game);

  function summonFireball(): boolean {
    if (held || templeMode !== "world") return false;
    const p = handTarget.clone().add(new THREE.Vector3(0, -0.9, 0));
    const it = addItem(world, "fireball", p.x, p.y, p.z);
    it.state = "held";
    it.godTouched = true;
    it.restTicks = 0;
    physics.sync(world);
    held = { kind: "item", id: it.id };
    hand.setPose("grip");
    note("fireball summoned");
    return true;
  }

  function interactWorld(ground: THREE.Vector3 | null): boolean {
    if (!ground) return false;
    const pledge = !held && island(world)?.travel !== "reach" ? world.chapter?.templePledge : undefined;
    if (pledge && Math.hypot(ground.x-PLEDGE_STONE.x,ground.z-PLEDGE_STONE.z)<1.45) {
      const witness = getSettler(world, pledge.witness)?.name ?? "A villager";
      const listener = getSettler(world, pledge.listener)?.name ?? "a neighbour";
      chapterSays(pledge.pledgedAt != null ?
        `${witness} pledged to ${pledge.side==="hand"?"the Hand":"violet"}. ${listener} bore witness to the pledge, not the deeds.` :
        pledge.cancelled ? "The pledge was not made. The temple bears no mark." :
        `${witness} has called ${listener} to the temple. The mark is still bare.`,PLEDGE_STONE.x,PLEDGE_STONE.z,8);
      return true;
    }
    const thanks = !held ? pairedThanks(world) : null;
    if (thanks) for(const key of ["violet","hand"] as const){
      const p=THANKS_STONES[key];
      if(Math.hypot(ground.x-p.x,ground.z-p.z)<0.95){
        chapterSays(`${thanks} left a stone at both places. Neither act was forgotten.`,p.x,p.z,6);
        return true;
      }
    }
    if (!held && world.chapter?.rival==="answered" && Math.hypot(ground.x-RIVAL_CAIRN.x,ground.z-RIVAL_CAIRN.z)<2.1) {
      const ward=world.chapter.rivalHearth;
      chapterSays(ward?.savedAt != null ? "The violet presence put out the fire here." :
        ward ? "Violet is gathering at this cottage. It sees the fire too." :
        "A violet mark stands beside the near cottage.",RIVAL_CAIRN.x,RIVAL_CAIRN.z,6);
      return true;
    }
    const counter=world.chapter?.counter;
    if(counter && counter.outcome===null) {
      const p=RIVAL_BANDS[counter.kind];
      if(Math.hypot(ground.x-p.x,ground.z-p.z)<4.8){
        chapterSays(counter.kind==="dry-field" ?
          "It saw your rain. The violet omen gathers over the wheat. Wet this ground or shelter it." :
          "It avoided your defense. The violet omen gathers over the food store. Wet this ground or shelter it.",p.x,p.z,8);
        return true;
      }
    }
    const a=island(world);
    if (a && world.chapter?.rival==="answered") {
      const gate=a.travel==="valley"?HOME_WAY:REACH_WAY;
      if (a.travel==="reach" && a.harvest && !a.harvest.valley &&
          Math.hypot(ground.x-REACH_FREIGHT.x,ground.z-REACH_FREIGHT.z)<2.1) {
        chapterSays("Set the basket here, let it settle, then cross at the amber waystone.",REACH_FREIGHT.x,REACH_FREIGHT.z,6);
        return true;
      }
      if (Math.hypot(ground.x-gate.x,ground.z-gate.z)<3.4) {
        controller.safeRelease();
        const toward=a.travel==="valley"?"reach":"valley";
        const cargoWasHere = a.harvest?.valley;
        if(crossReach(world,toward)) {
          travelling=true;
          const p=toward==="reach"?REACH:HOME_WAY;
          const done=()=>{ travelling=false; chapterSays(toward==="reach"?
            "The Far Reach. Build at the green ring, or follow the stepping stones to the dry garden.":
            a.harvest?.valley && !cargoWasHere ? "The basket came through. Set it on the receiving stones beside the granary cart." :
            a.harvest?.receivedAt === null && !a.harvest.valley ? "The basket stayed behind. Rest it on the amber freight stones before crossing." :
            "Back in the valley. What you changed in the Reach stays there.",p.x,p.z,7); };
          if(a.calmCamera) { rig.set({tx:p.x,tz:p.z,yaw:rig.yaw,dist:27});done(); }
          else rig.flyTo={target:new THREE.Vector3(p.x,0,p.z),dist:27,yaw:rig.yaw,t:0,dur:1.1,from:rig.state(),done};
        }
        return true;
      }
      if (a.travel==="reach" && Math.hypot(ground.x-REACH_BASIN.x,ground.z-REACH_BASIN.z)<4.8) {
        const beds=a.rainGarden?.filter(b=>b.bloomed).length ?? 0;
        const planted=a.rainGarden?.some(b=>b.plantedAt!==null && !b.bloomed);
        const line=beds===2 ? a.harvest?.receivedAt != null ? "The garden stays in bloom. Its harvest is already at the granary." :
          a.harvest?.valley ? "The harvest is waiting in the valley. Look beside the blue waystone." :
          "Carry the harvest basket to the amber freight stones by the waystone. Set it down before you cross." :
          planted ? "The seeds have taken. Give them a moment." :
          beds===1 ? "One bed is still dry. Set the cloud over the pale stones." :
          world.learned.includes("rain") ? "Set a Rain cloud over the basin between both beds." :
          "These seeds need rain. The bell cradle in the valley can teach you the glyph.";
        chapterSays(line,REACH_BASIN.x,REACH_BASIN.z,7);
        return true;
      }
      if (a.travel==="valley" && a.harvest?.valley && Math.hypot(ground.x-GRANARY_RECEIVING.x,ground.z-GRANARY_RECEIVING.z)<2.6) {
        chapterSays(a.harvest.receivedAt===null ? "Set the basket on these stones. The food will go into the granary." :
          "This is where the Far Reach harvest came in.",GRANARY_RECEIVING.x,GRANARY_RECEIVING.z,6);
        return true;
      }
      if(a.travel==="reach" && Math.hypot(ground.x-REACH_SHRINE.x,ground.z-REACH_SHRINE.z)<3.4) {
        chapterSays(a.shrineBuilt ? "Rain and Sanctuary cost less close to this shrine." : "Lay two logs here to raise the Reach shrine.",REACH_SHRINE.x,REACH_SHRINE.z,6);
        return true;
      }
    }
    if (world.chapter?.opened) {
      const repair = [...world.sites].reverse().find(s=>s.kind==="rebuild" &&
        Math.hypot(ground.x-s.x,ground.z-(s.z+3.45))<2.3);
      if (repair) {
        const left = repair.need-repair.have;
        const line = repair.done ? "This roof was rebuilt after the fire." :
          nearestBurning(world.fire,repair.x,repair.z,5) ? "Fire still has this ground. Put it out before anyone rebuilds." :
          left > 0 ? `Set down ${left} more ${left===1 ? "log" : "logs"} at the roof stones. The villagers will build.` :
          "All the timber is here. A villager still needs to put up the roof.";
        chapterSays(line,repair.x,repair.z+3.45,7);
        return true;
      }
    }
    if (a && !held) {
      const g=world.golems.find(g=>g.awake && Math.hypot(g.x-ground.x,g.z-ground.z)<2.8);
      if (g) {
        teachGolemId=g.id;taughtLog=null;
        chapterSays("Show the vessel a haul: take a log and set it down at the village woodpile.",g.x,g.z,8);
        return true;
      }
    }
    if (world.chapter?.opened && !world.chapter.breakBuilt && Math.hypot(ground.x - BREAK.x, ground.z - BREAK.z) < 3) {
      chapterSays("Set a log between the posts. This strip can be cleared before the fire reaches the cottages.", BREAK.x, BREAK.z, 7);
      return true;
    }
    if (world.chapter?.opened && Math.hypot(ground.x - SECOND_ALTAR.x, ground.z - SECOND_ALTAR.z) < 3) {
      if (world.chapter.rival === "answered") chapterSays("Spiral, then a sideways wave for rain or a ring for shelter. Drop a held cloud with a left click.", SECOND_ALTAR.x, SECOND_ALTAR.z, 8);
      else if (world.chapter.rival === "diverted") chapterSays("Seat the bell in this cradle, between the two taller stones.", SECOND_ALTAR.x, SECOND_ALTAR.z, 7);
      else return false;
      return true;
    }
    if (world.chapter?.rival === "waiting" && Math.hypot(ground.x - LAYOUT.shrine.x, ground.z - LAYOUT.shrine.z) < 3) {
      chapterSays("Bring the carved bell stone from the trail. Set it down with an easy release.", LAYOUT.shrine.x, LAYOUT.shrine.z, 7);
      return true;
    }
    if (ground.distanceTo(buildings.templeDoor) < 4.5 || Math.hypot(ground.x - LAYOUT.temple.x, ground.z - LAYOUT.temple.z) < 6) {
      enterTemple();
      return true;
    }
    return false;
  }

  /** A fizzle: the glyph was right but the god lacks the power (or the knowledge). */
  function fizzle(why: string): void {
    const p = handTarget;
    for (let i = 0; i < 18; i += 1) smoke.emit(p.x, p.y - 0.6, p.z, (Math.random() - 0.5) * 1.5, Math.random(), (Math.random() - 0.5) * 1.5, 0.8, 1.1, 0.6, 0.6, 0.65, 0.45, 1);
    note(`fizzle: ${why}`);
  }

  function nearShrine(): boolean {
    return world.shrine.awakened && Math.hypot(lastGround.x - LAYOUT.shrine.x, lastGround.z - LAYOUT.shrine.z) < 14;
  }

  function castMiracle(kind: Miracle, stroke: THREE.Vector3[] = []): boolean {
    // Closed glyphs (ring, square, triangle) act on what they encircle; the rest act under the hand.
    const at = lastGround.clone();
    if ((kind === "sanctuary" || kind === "stone" || kind === "golem") && stroke.length > 4) {
      at.set(0, 0, 0);
      for (const p of stroke) at.add(p);
      at.divideScalar(stroke.length);
    }
    if (templeMode !== "world" || world.outcome?.ended) return false;
    if (world.chapter?.opened === false) return false;
    if (world.chapter?.rival === "answered" && kind === "sanctuary" &&
        !world.learned.includes(kind) && Math.hypot(at.x - SECOND_ALTAR.x, at.z - SECOND_ALTAR.z) < 14) {
      learn(world, "sanctuary");
      chapterSays("A closed ring keeps fire outside. Draw it again to shelter a home.", SECOND_ALTAR.x, SECOND_ALTAR.z, 7);
      return true;
    }
    if (kind === "rain" && !world.learned.includes("rain") && nearShrine()) {
      // Tracing the shrine's glyph beside it teaches Rain.
      learn(world, "rain");
      note("learned rain at the shrine");
      if (world.chapter) {
        chapterSays("Rain is yours. A storm is building over the near field.", SECOND_ALTAR.x, SECOND_ALTAR.z, 8);
        return true;
      }
    }
    // Tracing a glyph beside the old-god stone that carries it (once the stone is awake) teaches it.
    const stone = world.glyphStones.find((g) => g.miracle === kind);
    if (stone && !world.learned.includes(kind) && stone.awake && Math.hypot(at.x - stone.x, at.z - stone.z) < GLYPH_STONE_TRACE_RADIUS) {
      learn(world, kind);
      note(`learned ${kind} at its glyph stone`);
    }
    if (!world.learned.includes(kind)) {
      fizzle(`${kind} not learned`);
      return false;
    }
    const study=island(world)?.ritualStudy && (kind==="rain" || kind==="fireball");
    const cost=localCost(world,kind,MIRACLE_COST[kind] ?? 0,at.x,at.z);
    if (!canAfford(world, kind,cost)) {
      fizzle(`${kind} needs ${cost} power, have ${Math.floor(world.power)}`);
      return false;
    }
    if (study && (kind==="fireball" || kind==="rain")) {
      if (charge || held || heldCloud!=null) return false;
      const reserved=reserveStudy(world,kind,at.x,at.z);
      if (!reserved) return false;
      if (kind==="fireball" && !summonFireball()) { finishStudy(world,reserved,false);return false; }
      if (kind==="rain") heldCloud=castRain(world,at.x,at.z);
      charge=reserved;lastPour=-1;
      return true;
    }
    if (kind === "fireball") {
      if (!summonFireball()) return false;
    } else if (kind === "rain") {
      if (held || heldCloud != null) return false;
      heldCloud = castRain(world, lastGround.x, lastGround.z);
      note("rain cloud summoned");
    } else if (kind === "sanctuary") {
      castSanctuary(world, at.x, at.z);
      note(`sanctuary at ${at.x.toFixed(0)},${at.z.toFixed(0)}`);
    } else if (kind === "heal") {
      const r = castHeal(world, at.x, at.z);
      sparkle(at.x, at.z, 7, [0.6, 1.4, 0.7]);
      note(`heal at ${at.x.toFixed(0)},${at.z.toFixed(0)}: ${r.healed.length} healed, ${r.regrown} cells green`);
    } else if (kind === "lightning") {
      const r = castLightning(world, at.x, at.z);
      note(`bolt at ${at.x.toFixed(0)},${at.z.toFixed(0)}: ${r.cells} cells, ${r.hurt.length} hurt, ${r.logs} logs`);
    } else if (kind === "fertility") {
      const r = castFertility(world, at.x, at.z);
      sparkle(at.x, at.z, 12, [0.9, 1.3, 0.3]);
      note(`fertility at ${at.x.toFixed(0)},${at.z.toFixed(0)}: ${r.plots} plots`);
    } else if (kind === "wind") {
      const n = stroke.length;
      const a = stroke[Math.floor(n * 0.75)] ?? at;
      const b = stroke[n - 1] ?? at;
      const dx = b.x - a.x || 1;
      const dz = b.z - a.z;
      castWind(world, at.x, at.z, dx, dz);
      note(`wind at ${at.x.toFixed(0)},${at.z.toFixed(0)} toward ${(Math.atan2(dx, dz) * 57.3).toFixed(0)}deg`);
    } else if (kind === "stone") {
      const r = castStone(world, at.x, at.z);
      note(`stone ring at ${at.x.toFixed(0)},${at.z.toFixed(0)}${r.toSite ? ` (+${r.toSite} to the site)` : ""}`);
    } else if (kind === "beacon") {
      castBeacon(world, at.x, at.z);
      note(`beacon at ${at.x.toFixed(0)},${at.z.toFixed(0)}`);
    } else if (kind === "golem") {
      const id = wakeGolem(world, at.x, at.z);
      if (id < 0) {
        fizzle("no dormant golem within reach");
        return false;
      }
      note(`golem ${id} woke`);
    }
    spend(world, kind,cost);
    return true;
  }

  /** Coloured motes rising over an area (Healing, Fertility). Procedural particles. */
  function sparkle(x: number, z: number, r: number, [cr, cg, cb]: [number, number, number]): void {
    for (let i = 0; i < 90; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      trace.emit(px, Math.max(terrainHeight(px, pz), 0) + 0.3, pz, 0, 1.2 + Math.random(), 0, 0.7, 1.8, cr, cg, cb, 0.8);
    }
  }

  function dropCloud(): void {
    const c = world.clouds.find((x) => x.id === heldCloud);
    if (c) {
      c.held = false;
      c.x = lastGround.x;
      c.z = lastGround.z;
      endCharge(true);
      note(`rain dropped at ${c.x.toFixed(0)},${c.z.toFixed(0)}`);
    }
    heldCloud = null;
  }

  function loadRecords(): TempleRecord[] {
    try {
      return JSON.parse(localStorage.getItem(RECORDS_KEY) ?? "[]") as TempleRecord[];
    } catch {
      return [];
    }
  }
  function addRecord(): void {
    const o = world.outcome;
    if (!o) return;
    const rs = loadRecords();
    const fallen = world.settlers.filter((s) => !s.alive).map((s) => ({ name: s.name, cause: s.causeOfDeath ?? "lost", x: Math.round(s.x * 10) / 10, z: Math.round(s.z * 10) / 10 }));
    rs.push({ survived: o.survived, alive: o.alive, dead: o.dead, housesStanding: o.housesStanding, belief: o.belief, day: o.day, fallen });
    localStorage.setItem(RECORDS_KEY, JSON.stringify(rs.slice(-20)));
  }
  function showEndCard(): void {
    const o = world.outcome!;
    endCard.innerHTML = "";
    const h = document.createElement("h1");
    h.textContent = o.title;
    endCard.appendChild(h);
    for (const line of o.lines) {
      const p = document.createElement("p");
      p.textContent = line;
      endCard.appendChild(p);
    }
    const b = document.createElement("button");
    b.id = "restart";
    b.textContent = "Begin a new year";
    b.addEventListener("click", () => restart());
    endCard.appendChild(b);
    endCard.style.display = "block";
    endCard.classList.toggle("lost", !o.survived);
  }
  function restart(): void {
    applyWorld(makeWorld());
    note("restarted");
  }

  function puff(p: [number, number, number]): void {
    for (let i = 0; i < 24; i += 1) {
      smoke.emit(p[0], p[1], p[2], (Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2, 1.2, 1.5, 0.9, 0.85, 0.8, 0.5, 1.5);
    }
  }

  // ---------------- temple ----------------
  function enterTemple(): void {
    if (templeMode !== "world") return;
    controller.safeRelease();
    templeMode = "flying";
    const t = LAYOUT.temple;
    const yaw = Math.atan2(t.doorX - t.x, t.doorZ - t.z);
    rig.flyTo = {
      target: new THREE.Vector3(t.doorX, 0, t.doorZ),
      dist: 7,
      yaw,
      t: 0,
      dur: TEST ? 0.5 : island(world)?.calmCamera ? 0.35 : 1.3,
      from: rig.state(),
      done: () => {
        fadeTo(1, () => {
          templeMode = "chamber";
          fadeTo(0, () => undefined);
        });
      },
    };
  }

  function exitTemple(): void {
    if (templeMode !== "chamber") return;
    templeMode = "fading-out";
    chamber.recordsOpen = false;
    fadeTo(1, () => {
      const t = LAYOUT.temple;
      const yaw = Math.atan2(t.doorX - t.x, t.doorZ - t.z);
      rig.set({ tx: t.doorX + Math.sin(yaw) * 4, tz: t.doorZ + Math.cos(yaw) * 4, yaw, dist: 26 });
      templeMode = "world";
      fadeTo(0, () => undefined);
    });
  }

  let fadeAnim: { from: number; to: number; t: number; dur: number; done: () => void } | null = null;
  let fadeValue = 1; // start black, fade in once ready
  function fadeTo(to: number, done: () => void): void {
    fadeAnim = { from: fadeValue, to, t: 0, dur: TEST ? 0.2 : 0.45, done };
  }

  async function doSave(): Promise<string> {
    controller.safeRelease();
    const text = serialize(world, rig.state());
    await writeSave(text, SAVE_KEY);
    note(`saved ${hashWorld(world)}`);
    return hashWorld(world);
  }
  async function doLoad(): Promise<boolean> {
    const text = await readSave(SAVE_KEY);
    if (!text) return false;
    const { world: w, camera } = deserialize(text);
    applyWorld(w);
    if (templeMode === "world") rig.set(camera);
    note(`loaded ${hashWorld(world)}`);
    return true;
  }
  function applyWorld(w: World): void {
    controller.safeRelease();
    held = null;
    heldCloud = null;
    world = w;
    travelling=false;teachGolemId=null;taughtLog=null;
    chapterSpeech = null;
    for (const c of world.clouds) c.held = false;
    baseFuel = createFireGrid(world.scenario === "village").fuel;
    showVillage();
    endShown = !!world.outcome?.ended;
    if (endShown) showEndCard();
    else endCard.style.display = "none";
    void settlerViews.sync(world);
    physics.clear();
    physics.sync(world);
    flames.clear();
    smoke.clear();
    trace.clear();
    for (const s of world.settlers) settlerViews.get(s.id)?.snap(s);
    simAcc = 0;
    cairns.set(world.scenario === "village" ? fallenFromRecords(loadRecords()) : []);
  }
  async function tablet(a: TabletAction): Promise<void> {
    if (a === "door") return exitTemple();
    const progress=island(world);
    if(a==="calm-camera" && progress){progress.calmCamera=!progress.calmCamera;return;}
    if(a==="ritual-study" && progress){ progress.ritualStudy=!progress.ritualStudy;return;}
    if (a.startsWith("mark-") && progress) { chooseMark(world,a.slice(5) as GodMark);return; }
    if (a === "records") {
      chamber.toggleRecords();
      return;
    }
    if (a === "beacon") {
      // The brazier teaches Beacon when the village's faith burns high.
      if (world.learned.includes("beacon")) return;
      if (world.scenario === "village" && world.power >= 90) {
        learn(world, "beacon");
        note(`learned ${MIRACLE_NAME.beacon} at the brazier`);
      } else note("the brazier burns too low to teach");
      return;
    }
    if (a === "golem") {
      if (world.learned.includes("golem")) return;
      if (world.golems.length > 0) {
        learn(world, "golem");
        note(`learned ${MIRACLE_NAME.golem} at the carved stele`);
      } else note("the stele is silent: no golem has stood in the ring");
      return;
    }
    if (a === "save") await doSave();
    else if (a === "load") await doLoad();
    else restart();
    exitTemple();
  }
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && templeMode === "chamber") exitTemple();
  });

  // ---------------- frame loop ----------------
  const clock = new THREE.Timer();
  let time = 0;
  function simTick(): void {
    const t0 = performance.now();
    stepWorld(world, findPath, { settlers: settlerAi });
    lastSimMs = performance.now() - t0;
    const nameOf = (id: number) => (settlerOf(id)?.name ?? `#${id}`).toLowerCase();
    for (const e of world.events) {
      if (e.type === "ignite") note(`ignite ${e.cells} cells`);
      else if (e.type === "stacked") note(`stacked -> ${e.count}`);
      else if (e.type === "settler_state") {
        if (world.scenario === "solo") note(`${nameOf(e.settler)} ${e.state}`);
      } else if (e.type === "cant_reach") note(`${nameOf(e.settler)} can't reach`);
      else if (e.type === "lightning") {
        miracles.strike(e.x, e.z);
        note(`lightning at ${e.x.toFixed(0)},${e.z.toFixed(0)}`);
      } else if (e.type === "felled") note(`${nameOf(e.settler)} felled a tree`);
      else if (e.type === "delivered") note(`${nameOf(e.settler)} delivered ${e.res} to ${e.to}`);
      else if (e.type === "site_done") {
        note(`house ${e.house} finished`);
        const site = world.sites.find(s=>s.id===e.site);
        if (world.chapter && site?.kind==="rebuild") chapterSays("The villagers put the roof back on.",site.x,site.z+3.45,7);
      }
      else if (e.type === "house_burned") {
        note(`house ${e.house} burned`);
        const house=world.houses.find(h=>h.id===e.house);
        if (world.chapter && house) chapterSays("The roof is gone. Lay timber by the two stones to help rebuild it.",house.x,house.z+3.45,7);
      }
      else if (e.type === "harvest") note(`harvest +${e.food}`);
      else if (e.type === "died") note(`${nameOf(e.settler)} died (${e.cause})`);
      else if (e.type === "learned") note(`learned ${e.miracle}`);
      else if (e.type === "chapter_telling") {
        const speaker = settlerOf(e.speaker);
        if (speaker) chapterSays(`${speaker.name}: ${e.count === 2 ? "I dreamed there was a Hand over the valley." : e.count === 3 ? "Tell it again. Let the others hear." : "If it hears us, leave the bell for it."}`, speaker.x, speaker.z, 2.15);
      } else if (e.type === "chapter_birth") {
        chapterSays("Ilse: There. Over the stones. Can you see it?", 10, 19, 5);
        sparkle(10, 19, 3, [1.2, 0.8, 0.35]);
      } else if (e.type === "chapter_bell_move") {
        const it = getItem(world, e.item);
        if (it) { physics.remove(it.id); physics.sync(world); if (it.state==="loose") physics.place(it.id,it.p); }
        if (e.rival) {
          chapterView?.onRival(time);
          chapterSays("Another presence has thrown the bell aside. The twin uprights still answer.", CATCH.x, CATCH.z, 8);
        }
      } else if (e.type==="temple_pledge_called") {
        if (island(world)?.travel !== "reach") chapterSays("Two villagers are due at the temple. The mark waits.",PLEDGE_STONE.x,PLEDGE_STONE.z,7);
      } else if (e.type==="temple_pledged") {
        if (island(world)?.travel !== "reach") chapterSays(e.side==="hand" ?
          "The temple takes the Hand’s ring." : "The temple takes the violet diamond.",PLEDGE_STONE.x,PLEDGE_STONE.z,7);
      } else if (e.type==="chapter_hearth_ember") {
        if (island(world)?.travel !== "reach") chapterSays("An ember reached the near cottage.",RIVAL_HOME.x,RIVAL_HOME.z,5);
      } else if (e.type==="rival_hearth_warning") {
        if (island(world)?.travel !== "reach") chapterSays("An ember reached the cottage. The violet presence has turned toward it.",RIVAL_HOME.x,RIVAL_HOME.z,5);
      } else if (e.type==="rival_hearth_saved") {
        sparkle(RIVAL_HOME.x,RIVAL_HOME.z,4,[0.64,0.43,0.95]);
        if (island(world)?.travel !== "reach") chapterSays("The violet presence put out the fire here.",RIVAL_HOME.x,RIVAL_HOME.z,7);
      } else if (e.type==="rival_warning") {
        chapterSays(e.kind==="dry-field" ?
          "It saw your rain. Look for violet over the wheat." :
          "It turned from your defenses. Violet is gathering at the food store.",e.x,e.z,8);
      } else if (e.type==="rival_answer") {
        const p=RIVAL_BANDS[e.kind];
        sparkle(p.x,p.z,3,[0.42,0.2,0.83]);
        chapterSays(e.outcome==="blocked" ? e.guardedByHand ? "The second strike broke against your protection." : "The wet ground swallowed the second strike." :
          e.outcome==="no-effect" ? "The violet answer found nothing it could take." :
          e.kind==="dry-field" ? "The rival drew water out of the wheat. Rain can still help it." :
          "The rival lit the food store. Douse it before the stores are lost.",p.x,p.z,8);
      } else if (e.type==="island_rival_spark") {
        miracles.strike(e.x,e.z);
        chapterSays(e.ignited ? "A violet spark struck the near field. The first fire is not yours." :
          "The rival's spark found no dry purchase.",e.x,e.z,6);
      } else if (e.type==="island_mark") {
        const painter=settlerOf(e.painter), m=LAYOUT.mural;
        chapterSays(`${painter?.name??"A villager"}: I have painted your mark on the wall.`,m.x,m.z,5);
      } else if (e.type==="island_freight") {
        physics.remove(e.item); physics.sync(world);
      } else if (e.type==="island_provisions") {
        chapterSays("The Far Reach harvest put six meals in the village store.",GRANARY_RECEIVING.x,GRANARY_RECEIVING.z,7);
        note(`Far Reach provisions +${e.food}`);
      } else if (e.type==="island_garden") {
        if (island(world)?.travel==="reach") chapterSays("The Far Reach is in flower.",REACH_BASIN.x,REACH_BASIN.z,5);
      } else if (e.type==="island_shrine") {
        chapterSays("The Reach shrine stands. Rain and Sanctuary cost less on this ground.",REACH_SHRINE.x,REACH_SHRINE.z,7);
      } else if (e.type === "chapter_spark_died") {
        chapterSays("The first spark found no dry purchase.", CHAPTER_FIRE.x, CHAPTER_FIRE.z, 5);
      } else if (e.type === "chapter_aid") {
        chapterSays(e.kind === "rain" ? "Rain is falling on the flames." : e.kind === "sanctuary" ?
          "The roof is sheltered. The fire outside still burns." : "The strip is bare. Fire can still go around it.",
          e.x, e.z, 5);
      } else if (e.type === "shrine_awake") {
        note("shrine awake");
        if (world.chapter) chapterSays("The cradle answers. Draw the spiral, then a sideways wave for rain or a ring for shelter.", SECOND_ALTAR.x, SECOND_ALTAR.z, 8);
      }
      else if (e.type === "stone_awake") note(`${e.miracle} stone awake`);
      else if (e.type === "golem_formed") note(`golem ${e.golem} formed in the ring`);
      else if (e.type === "golem_woke") note(`golem ${e.golem} awake`);
      else if (e.type === "golem_slept") note(`golem ${e.golem} slept (${e.why})`);
      else if (e.type === "golem_work") note(`golem ${e.golem} ${e.what}`);
      else if (e.type === "mural_done") note("mural finished");
      else if (e.type === "day") note(`day ${e.day} dryness ${e.dryness.toFixed(2)}`);
      else if (e.type === "doused") note(`${nameOf(e.settler)} doused ${e.cells}`);
      else if (e.type === "prayed") note(`${nameOf(e.settler)} prayed`);
      else if (e.type === "outcome") note(`outcome ${e.survived ? "survived" : "lost"}`);
    }
    world.events = [];
    for (const s of world.settlers) settlerViews.get(s.id)?.onTick(s);
  }

  function updateHeld(): void {
    if (!held) return;
    const yaw = rig.yaw + Math.PI;
    if (held.kind === "golem") {
      const gm = world.golems.find((x) => x.id === held!.id);
      if (gm) {
        gm.x = handTarget.x;
        gm.z = handTarget.z;
        gm.y = handTarget.y - 4.2;
      }
      return;
    }
    if (held.kind === "settler") {
      const s = settlerOf(held.id);
      if (!s) return;
      s.x = handTarget.x;
      s.z = handTarget.z;
      s.y = handTarget.y - 2.25;
      return;
    }
    const it = getItem(world, held.id);
    if (!it) return;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw + Math.PI / 2, 0));
    // Logs hang under the palm; a fireball sits cupped at the fingertips where the camera can see it.
    const reach = it.kind === "fireball" ? 2.1 * hand.group.scale.x : 0;
    const p: [number, number, number] = [
      handTarget.x - Math.sin(rig.yaw) * reach,
      handTarget.y - (it.kind === "log" ? 0.85 : it.kind === "bellstone" ? 0.9 : 0.7 * hand.group.scale.x),
      handTarget.z - Math.cos(rig.yaw) * reach,
    ];
    physics.setHeldTarget(it.id, p, [q.x, q.y, q.z, q.w]);
  }

  function checkFireballs(): void {
    for (const it of world.items) {
      if (it.kind !== "fireball" || it.state !== "loose") continue;
      const ground = terrainHeight(it.p[0], it.p[2]);
      const overWater = ground < 0.1;
      let hitTree = false;
      for (const t of trees()) {
        if (Math.abs(t.x - it.p[0]) < 1.6 && Math.abs(t.z - it.p[2]) < 1.6 && it.p[1] < t.y + t.scale * 1.2) {
          hitTree = true;
          break;
        }
      }
      const low = it.p[1] - Math.max(ground, 0) < 0.75;
      const slow = Math.hypot(...it.v) < 0.6 && it.restTicks > 2;
      const lost = Math.abs(it.p[0]) > 79 || Math.abs(it.p[2]) > 79;
      if (overWater && it.p[1] < 0.6) {
        dissolveFireball(it);
        puff(it.p);
        note("fireball quenched in water");
      } else if (low || hitTree || slow || lost) {
        const n = fireballImpact(world, it);
        for (let k = 0; k < 60; k += 1)
          flames.emit(it.p[0], it.p[1], it.p[2], (Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8, 1.4, 0.7, 1, 0.55, 0.15, 1, 0.5);
        note(`fireball impact ${n} cells`);
      }
    }
  }

  function resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    rig.camera.aspect = w / h;
    rig.camera.updateProjectionMatrix();
    chamber.resize(w / h);
    const ph = h * renderer.getPixelRatio();
    for (const p of [flames, smoke, trace]) p.setViewportHeight(ph, rig.camera.fov);
    miracles.setViewport(ph, rig.camera.fov);
  }
  window.addEventListener("resize", resize);
  resize();

  let physicsMs = 0;
  function frame(): void {
    const frameStart = performance.now();
    clock.update();
    const rawDt = clock.getDelta();
    const dt = Math.min(0.1, rawDt);
    time += dt;
    windUniform.value = time;

    if (fadeAnim) {
      fadeAnim.t += dt;
      const k = Math.min(1, fadeAnim.t / fadeAnim.dur);
      fadeValue = fadeAnim.from + (fadeAnim.to - fadeAnim.from) * k;
      if (k >= 1) {
        const d = fadeAnim.done;
        fadeAnim = null;
        d();
      }
    }
    fade.style.opacity = fadeValue.toFixed(3);
    fade.style.display = fadeValue > 0.001 ? "block" : "none";

    rig.update(dt);
    if (templeMode === "world" && !travelling) controller.refresh();
    if (charge?.tier===2 && controller.isRightHeld && templeMode==="world" && !travelling &&
        time-lastPour>0.25 && controller.ground) {
      const p=controller.ground;lastPour=time;
      if(pourStudy(world,charge,p.x,p.z)) sparkle(p.x,p.z,1.8,[1.7,0.52,0.15]);
      if(charge.paid===0) cancelCharge();
    }
    if (controller.ground) lastGround.copy(controller.ground);

    // Hand: follows this frame's touch point; lower to reach over a grabbable; higher when carrying.
    const hover = templeMode === "world" ? controller.hover : null;
    const lift = held ? HAND_CARRY_HEIGHT + (held.kind === "settler" ? 1.6 : held.kind === "golem" ? 3.4 : 0) : hover ? HAND_HOVER_HEIGHT * 0.75 : HAND_HOVER_HEIGHT;
    handTarget.set(lastGround.x, lastGround.y + lift + 0.35, lastGround.z);
    if (!held) hand.setPose(hover ? "reach" : "open");
    hand.setArmed(charge?.tier===2 || controller.armed() ? 1 : 0);
    // A held rain cloud rides with the hand.
    if (heldCloud != null) {
      const c = world.clouds.find((x) => x.id === heldCloud);
      if (c) {
        c.x = lastGround.x;
        c.z = lastGround.z;
      } else heldCloud = null;
    }
    // Studying the finished mural: hold the empty hand over it.
    if (world.scenario === "village" && templeMode === "world" && !held && world.mural.progress >= 1 && !world.learned.includes("sanctuary")) {
      const m = LAYOUT.mural;
      const near = Math.hypot(lastGround.x - m.x, lastGround.z - m.z) < m.len / 2 + 2.5;
      studyTime = near ? studyTime + dt : 0;
      if (studyTime >= STUDY_MURAL_S) {
        world.mural.read = true;
        learn(world, "sanctuary");
        note("learned sanctuary from the mural");
        studyTime = 0;
      }
    } else studyTime = 0;
    const handEase = 1 - Math.exp(-dt * 22);
    hand.group.position.lerp(handTarget, handEase);
    hand.group.rotation.set(0.32, rig.yaw + Math.PI, 0);
    // Hand scale grows when zoomed out so it stays readable (B&W style).
    hand.group.scale.setScalar(1.0 + (rig.dist / CAM_MAX_DIST) * 1.6);
    hand.update(dt);
    hand.group.visible = world.chapter?.opened !== false && (templeMode === "world" || templeMode === "flying");
    ring.position.set(lastGround.x, lastGround.y + 0.08, lastGround.z);
    const ringMat = ring.material as THREE.MeshBasicMaterial;
    ringMat.opacity = hover ? 0.75 : held ? 0.2 : 0.3;
    // The land remembers: the empty hand over a cairn names who fell there.
    const cairn = templeMode === "world" && !held && !hover ? cairns.near(lastGround.x, lastGround.z, 2.4) : null;
    if (cairn) {
      const p = cairn.top.clone().project(rig.camera);
      cairnLabel.style.left = `${((p.x + 1) / 2) * window.innerWidth}px`;
      cairnLabel.style.top = `${((1 - p.y) / 2) * window.innerHeight}px`;
      const text = `${cairn.fallen.name} lies here`;
      if (cairnLabel.dataset.who !== text) {
        cairnLabel.dataset.who = text;
        cairnLabel.innerHTML = "";
        const a = document.createElement("span");
        a.className = "line";
        a.textContent = text;
        const b = document.createElement("span");
        b.className = "detail";
        b.textContent = `${cairn.fallen.cause}, in year ${cairn.fallen.year}`;
        cairnLabel.append(a, b);
      }
      cairnLabel.style.display = "block";
    } else cairnLabel.style.display = "none";
    ring.scale.setScalar(hover ? 1.4 : 1 + rig.dist * 0.012);
    ring.visible = hand.group.visible;

    if (templeMode !== "chamber") {
      updateHeld();
      physics.sync(world);
      const p0 = performance.now();
      physics.step(dt);
      physicsMs = performance.now() - p0;
      physics.writeBack(world);
      checkFireballs();
      simAcc += dt;
      let n = 0;
      while (simAcc >= SIM_DT && n < 5) {
        simTick();
        simAcc -= SIM_DT;
        n += 1;
      }
      if (n === 5) simAcc = 0;
    }

    // Views.
    const s = settler();
    const alpha = Math.min(1, simAcc / SIM_DT);
    for (const st of world.settlers) settlerViews.get(st.id)?.update(st, alpha, dt, world.tick);
    itemViews.update(world, dt);
    fireView.update(world, dt);
    const village = world.scenario === "village";
    terrain.updateFire(world.fire, village ? world.climate.dryness : 0, village ? baseFuel : null);
    vegetation.updateFire(world.fire, dt, world.felled);
    if (village) villageView.update(world, dt);
    miracles.update(world, dt);
    marks.update(world, dt);
    chapterView?.update(world, time, STILL);
    const speech = chapterSpeech && chapterSpeech.end > time && templeMode === "world" ? chapterSpeech : null;
    const speechPoint = speech ? new THREE.Vector3(speech.x, speech.y, speech.z).project(rig.camera) : null;
    chapterLabel.hidden = !speechPoint || Math.abs(speechPoint.x) > 0.98 || Math.abs(speechPoint.y) > 0.95 || speechPoint.z > 1;
    if (speech && speechPoint && !chapterLabel.hidden) {
      chapterLabel.style.left = `${(speechPoint.x + 1) * 50}vw`;
      chapterLabel.style.top = `${(1 - speechPoint.y) * 50}vh`;
      if (chapterLabel.textContent !== speech.text) chapterLabel.textContent = speech.text;
    }
    buildings.woodpile.setCount(world.woodpile.count);
    water.update(time);
    flames.update(dt);
    smoke.update(dt);
    trace.update(dt);
    followSun(sun, rig.target, rig.dist);
    updateHaze(scene, village ? world.climate.dryness : 0, village ? Math.min(1, burningCount(world.fire) / 160) : 0, dt);

    // Inspect bubble: hover the empty hand over a villager for 0.6 s.
    const hoveredId = hover?.kind === "settler" && !held ? hover.id : null;
    if (hoveredId != null && hoveredId === hoverSettlerId) hoverSettlerTime += dt;
    else hoverSettlerTime = 0;
    hoverSettlerId = hoveredId;
    let bubble: string | null = null;
    let bubbleDetail = "";
    let bubbleId: number | null = null;
    if (templeMode === "world") {
      const cant = world.settlers.find((x) => world.tick < x.cantReachShownUntil);
      if (cant) {
        bubble = "I can't reach that.";
        bubbleId = cant.id;
      } else if (hoveredId != null && hoverSettlerTime >= 0.6) {
        const hs = settlerOf(hoveredId)!;
        bubble = describeSettler(world, hs);
        if (village) bubbleDetail = describeDetail(world, hs);
        bubbleId = hs.id;
      }
    }
    for (const [id, v] of settlerViews.views) v.showBubble(id === bubbleId ? bubble : null, rig.camera, window.innerWidth, window.innerHeight, bubbleDetail);
    currentBubble = bubble;
    currentBubbleDetail = bubbleDetail;
    // The hand glows warmer with more prayer power (village only).
    hand.setPower(village ? world.power / 100 : 1);
    const templePledge = world.chapter?.templePledge;
    if (templeMode === "chamber" || templeMode === "fading-in") chamber.setState({ pledge: templePledge?.pledgedAt != null ? templePledge.side : undefined, learned: world.learned, power: village ? world.power : 100, records: loadRecordsCached(), symbol:island(world)?.symbol, calmCamera:island(world)?.calmCamera, ritualStudy:island(world)?.ritualStudy });
    // The year's end: a card with what happened, saved to the temple records.
    if (world.outcome?.ended && !endShown) {
      endShown = true;
      addRecord();
      recordsCache = null;
      showEndCard();
      controller.safeRelease();
    }

    if (templeMode === "chamber" || templeMode === "fading-out") {
      chamber.update(dt);
      renderer.render(chamber.scene, chamber.camera);
    } else renderer.render(scene, rig.camera);

    overlay.update(dt, () => {
      const st = frameStats.summary(240);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return [
        `PARABLE ${world.scenario}  seed ${world.seed}  tick ${world.tick}  day ${world.climate.day} dry ${world.climate.dryness.toFixed(2)}  power ${Math.floor(world.power)}  (F3 to hide)`,
        `frame median ${st.median.toFixed(1)} ms  p95 ${st.p95.toFixed(1)} ms  ~${st.fps.toFixed(0)} fps`,
        `sim tick ${lastSimMs.toFixed(2)} ms  physics ${physics.lastStepMs.toFixed(2)} ms/step  heap ${mem ? (mem.usedJSHeapSize / 1048576).toFixed(0) + " MB" : "n/a"}`,
        `camera dist ${rig.dist.toFixed(1)} height ${rig.height().toFixed(1)}  mode ${controller.mode}  temple ${templeMode}`,
        `held ${held ? held.kind + " " + held.id : "-"}  hover ${hover ? hover.kind + " " + hover.id : "-"}  armed ${controller.armed()}`,
        `${s.name} ${s.state}  carrying ${s.carrying ?? "-"}  memories ${s.memories.length}  woodpile ${world.woodpile.count}  food ${world.granary.food}  alive ${world.settlers.filter((x) => x.alive).length}/${world.settlers.length}  belief ${village ? villageBelief(world) : "-"}`,
        `fire burning ${burningCount(world.fire)}  scorched ${scorchedCount(world.fire)}  hash ${hashWorld(world)}`,
        `last gesture ${lastGesture ? JSON.stringify(lastGesture) : "-"}`,
        ...log.slice(-8),
      ];
    });
    frameStats.push(performance.now() - frameStart + 0); // CPU time of this frame
    frameIntervals.push(rawDt * 1000);
    requestAnimationFrame(frame);
  }
  let currentBubble: string | null = null;
  let currentBubbleDetail = "";
  let hoverSettlerId: number | null = null;
  let recordsCache: TempleRecord[] | null = null;
  function loadRecordsCached(): TempleRecord[] {
    if (!recordsCache) recordsCache = loadRecords();
    return recordsCache;
  }
  const frameIntervals = new FrameStats();
  fadeTo(0, () => undefined);
  requestAnimationFrame(frame);
  void physicsMs;

  // ---------------- test hooks (?test=1 only) ----------------
  if (TEST) {
    const screenOf = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(rig.camera);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, visible: v.z < 1 };
    };
    const itemSummary = (it: Item) => ({ id: it.id, kind: it.kind, state: it.state, p: it.p.map((n) => +n.toFixed(3)), v: it.v.map((n) => +n.toFixed(3)) });
    (window as unknown as { __parable: unknown }).__parable = {
      ready: true,
      seed: SEED,
      state: () => {
        const s = settler();
        return {
          tick: world.tick,
          items: world.items.map(itemSummary),
          settler: { state: s.state, x: s.x, y: s.y, z: s.z, carrying: s.carrying, memories: s.memories, bruisedUntil: s.bruisedUntil },
          woodpile: world.woodpile.count,
          burning: burningCount(world.fire),
          scorched: scorchedCount(world.fire),
          camera: { ...rig.state(), height: rig.height(), y: rig.camera.position.y },
          held,
          hover: controller.hover,
          mode: controller.mode,
          armed: controller.armed(),
          templeMode,
          bubble: currentBubble,
          lastGesture,
          lastRelease: controller.lastRelease,
          lastReleasePoint,
          settlerAi,
          log: log.slice(),
        };
      },
      hash: () => hashWorld(world),
      stepTicks: (n: number) => {
        for (let i = 0; i < n; i += 1) {
          updateHeld();
          physics.sync(world);
          physics.step(SIM_DT);
          physics.writeBack(world);
          checkFireballs();
          simTick();
        }
        return world.tick;
      },
      screenOf,
      itemScreen: (id: number) => {
        const it = getItem(world, id);
        return it ? screenOf(it.p[0], it.p[1], it.p[2]) : null;
      },
      settlerScreen: () => {
        const s = settler();
        return screenOf(s.x, s.y + 1, s.z);
      },
      groundScreen: (x: number, z: number) => screenOf(x, Math.max(terrainHeight(x, z), 0), z),
      tabletScreen: (a: TabletAction) => {
        const v = chamber.tabletNdc(a);
        return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
      },
      templeDoorScreen: () => screenOf(buildings.templeDoor.x, buildings.templeDoor.y + 0.5, buildings.templeDoor.z),
      setCamera: (c: { tx: number; tz: number; yaw: number; dist: number }) => rig.set(c),
      placeItem: (id: number, x: number, z: number) => {
        const it = getItem(world, id);
        if (!it) return false;
        it.state = "loose";
        it.p = [x, Math.max(terrainHeight(x, z), 0) + 0.4, z];
        it.v = [0, 0, 0];
        physics.remove(id);
        physics.sync(world);
        physics.place(id, it.p, false);
        return true;
      },
      placeSettler: (x: number, z: number, id?: number) => {
        const s = id != null ? settlerOf(id)! : settler();
        s.x = x;
        s.z = z;
        s.y = terrainHeight(x, z);
        s.path = [];
        settlerViews.get(s.id)?.snap(s);
      },
      // ---- M2-M4 hooks ----
      village: () => ({
        scenario: world.scenario,
        day: world.climate.day,
        dayTick: world.climate.dayTick,
        dryness: world.climate.dryness,
        wind: world.climate.wind,
        lightningDone: world.climate.lightningDone,
        power: world.power,
        learned: world.learned.slice(),
        food: world.granary.food,
        woodpile: world.woodpile.count,
        houses: world.houses.map((h) => ({ id: h.id, state: h.state, x: h.x, z: h.z })),
        sites: world.sites.map((x) => ({ id: x.id, have: x.have, need: x.need, work: x.work, done: x.done })),
        felled: world.felled.length,
        clouds: world.clouds.map((c) => ({ id: c.id, x: c.x, z: c.z, held: c.held, ttl: c.ttl })),
        sanctuaries: world.sanctuaries.map((x) => ({ id: x.id, x: x.x, z: x.z, ttl: x.ttl })),
        shrine: { ...world.shrine },
        chapter: world.chapter ?? null,
        handVisible: hand.group.visible,
        mural: { ...world.mural },
        outcome: world.outcome,
        belief: world.scenario === "village" ? villageBelief(world) : 0,
        heldCloud,
        charge: charge ? {...charge} : null,
        endCardVisible: endCard.style.display !== "none",
        bubbleDetail: currentBubbleDetail,
        alive: world.settlers.filter((x) => x.alive).length,
        glyphStones: world.glyphStones.map((g) => ({ miracle: g.miracle, awake: g.awake })),
        beacon: world.beacon,
        gust: world.gust,
        stoneworks: world.stoneworks.length,
        golemForm: { ...world.golemForm },
        golems: world.golems.map((g) => ({ id: g.id, x: g.x, z: g.z, awake: g.awake, state: g.state, job: g.job, workDone: g.workDone, carryWater: g.carryWater, carrying: g.carrying })),
        plots: world.plots.map((p) => +p.growth.toFixed(2)),
      }),
      stoneScreen: (m: string) => {
        const p = marks.stonePoint(m);
        return p ? screenOf(p.x, p.y, p.z) : null;
      },
      golemScreen: (id: number) => {
        const g = world.golems.find((x) => x.id === id);
        return g ? screenOf(g.x, g.y + 2, g.z) : null;
      },
      hurt: (id: number, amount: number) => {
        const s = settlerOf(id);
        if (s) s.injury = Math.min(0.95, s.injury + amount);
      },
      treeNear: (x: number, z: number) => {
        let best: { x: number; z: number; i: number } | null = null;
        let bd = Infinity;
        trees().forEach((t, i) => {
          if (world.felled.includes(i)) return;
          const d = Math.hypot(t.x - x, t.z - z);
          if (d < bd) {
            bd = d;
            best = { x: t.x, z: t.z, i };
          }
        });
        return best;
      },
      addLog: (x: number, z: number) => {
        const it = addItem(world, "log", x, Math.max(terrainHeight(x, z), 0) + 0.4, z);
        physics.sync(world);
        physics.place(it.id, it.p, false);
        return it.id;
      },
      settlers: () =>
        world.settlers.map((x) => ({
          id: x.id,
          name: x.name,
          job: x.job,
          state: x.state,
          alive: x.alive,
          x: x.x,
          y: x.y,
          z: x.z,
          hunger: x.hunger,
          energy: x.energy,
          injury: x.injury,
          home: x.home,
          belief: x.belief,
          mood: beliefSummary(x),
          memories: x.memories.length,
          memoryKinds: x.memories.map((m) => m.kind),
          carryRes: x.carryRes, task: x.task?.kind ?? null,
        })),
      describe: () => describeAll(world),
      settlerScreenOf: (id: number) => {
        const x = settlerOf(id);
        return x ? screenOf(x.x, x.y + 1, x.z) : null;
      },
      setPower: (n: number) => {
        world.power = n;
      },
      learn: (m: string) => learn(world, m),
      castMiracle: (k: Miracle) => castMiracle(k),
      setDay: (day: number, frac = 0) => {
        world.climate.day = day;
        world.climate.dayTick = Math.floor(frac * DAY_TICKS);
      },
      setMuralProgress: (p: number) => {
        world.mural.progress = p;
      },
      shrineScreen: () => screenOf(villageView.shrinePoint.x, villageView.shrinePoint.y, villageView.shrinePoint.z),
      muralScreen: () => screenOf(villageView.muralPoint.x, villageView.muralPoint.y, villageView.muralPoint.z),
      itemOfKind: (k: string) => world.items.find((x) => x.kind === k)?.id ?? null,
      igniteAt: (x: number, z: number, r = 2.5) => igniteAt(world, x, z, r, false),
      records: () => loadRecords(),
      cairns: () => cairns.group.children.length,
      cairnScreen: (k: number) => {
        const c = cairns.group.children[k];
        if (!c) return null;
        const p = c.position.clone().project(rig.camera);
        return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight, wx: c.position.x, wz: c.position.z };
      },
      cairnLabel: () => (cairnLabel.style.display === "none" ? null : cairnLabel.textContent),
      clearRecords: () => localStorage.removeItem(RECORDS_KEY),
      templeLit: (m: string) => chamber.learnedLit(m),
      recordsOpen: () => chamber.recordsOpen,
      endOutcome: (survived: boolean) => {
        world.outcome = computeOutcome(world, survived);
        world.events.push({ type: "outcome", survived: world.outcome.survived });
      },
      setSettlerAi: (on: boolean) => {
        settlerAi = on;
      },
      setPixelRatio: (r: number) => {
        renderer.setPixelRatio(r);
        resize();
      },
      save: () => doSave(),
      load: () => doLoad(),
      restart: () => restart(),
      perf: () => ({ cpu: frameStats.summary(), interval: frameIntervals.summary(), physicsStepMs: physics.lastStepMs, simTickMs: lastSimMs }),
      resetPerf: () => {
        frameStats.reset();
        frameIntervals.reset();
      },
      exportSave: () => serialize(world, rig.state()),
      importSave: (text: string) => applyWorld(deserialize(text).world),
      overlayVisible: () => overlay.visible,
      three: { scene, renderer, rig, THREE },
    };
  }
}

boot().catch((e) => {
  console.error(e);
  const pre = document.createElement("pre");
  pre.id = "fatal";
  pre.textContent = `Parable failed to start: ${String(e)}`;
  document.body.appendChild(pre);
});
