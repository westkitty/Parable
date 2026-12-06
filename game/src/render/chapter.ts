import { PLEDGE_STONE } from "../sim/temple-pledge";
import { THANKS_STONES, pairedThanks } from "../sim/hearth-witness";
import { GRANARY_RECEIVING, HOME_WAY, REACH_WAY, REACH_SHRINE, REACH_FREIGHT, VALLEY_FREIGHT } from "../sim/island";
import * as THREE from "three";
import { ReachGarden } from "./reach-garden";
import { RIVAL_CAIRN, RIVAL_HOME, HEARTH_WARD_RADIUS } from "../sim/rival-hearth";
import { RIVAL_BANDS, RIVAL_WARNING } from "../sim/rival-answer";
import { drawGesture } from "./glyphs";
import { BREAK, CATCH, HEARTH, SECOND_ALTAR, CHAPTER_FIRE } from "../sim/chapter";
import { LAYOUT, terrainHeight } from "../sim/terrain";
import type { World } from "../sim/types";

type Point = { x: number; z: number };
const stony = new THREE.MeshStandardMaterial({ color: "#77685e", roughness: 0.98 });
const cairn = new THREE.MeshStandardMaterial({ color: "#a99b80", roughness: 0.91 });
const copper = new THREE.MeshStandardMaterial({ color: "#887257", roughness: 0.48, metalness: 0.55 });
const cutEarth = new THREE.MeshStandardMaterial({ color: "#775136", roughness: 1 });

export class ChapterView {
  readonly group = new THREE.Group();
  private relay = this.ring(HEARTH, 2.65, "#f9c977");
  private offering = this.ring(LAYOUT.shrine, 2.15, "#e1b673");
  private answer = this.ring(SECOND_ALTAR, 1.95, "#a0e3ee");
  private catchRing = this.ring(CATCH, 1.35, "#ce9cff");
  private breakRing = this.ring(BREAK, 1.85, "#ffc685");
  private scar = new THREE.Group();
  private spark = this.ring(CHAPTER_FIRE, 3.4, "#ffc27c");
  private rival = new THREE.Group();
  private glyphs = new THREE.Group();
  private counterRing = this.ring(RIVAL_BANDS["dry-field"],4.1,"#bc7cff");
  private counterSign = new THREE.Group();
  private rivalCairn = new THREE.Group();
  private thanksStones = new THREE.Group();
  private pledgeMarker = new THREE.Group();
  private pledgeMark = new THREE.Group();
  private pledgeHand = new THREE.Mesh(new THREE.TorusGeometry(.37,.09,8,20),new THREE.MeshBasicMaterial({color:"#ffe0a2"}));
  private pledgeViolet = new THREE.Mesh(new THREE.OctahedronGeometry(.42),new THREE.MeshBasicMaterial({color:"#ceadff"}));
  private hearthSignal = new THREE.Group();
  private hearthWard = this.ring(RIVAL_HOME,HEARTH_WARD_RADIUS,"#d3abff");
  private rivalArrival = -12;
  private homeArch = this.ring(HOME_WAY,2.0,"#afd9f1");
  private reachArch = this.ring(REACH_WAY,2.0,"#f1c88b");
  private reachAltar = this.ring(REACH_SHRINE,2.15,"#95f1d4");
  private garden=new ReachGarden();
  private freight=this.ring(REACH_FREIGHT,1.53,"#f5cb85");
  private homeFreight=this.ring(VALLEY_FREIGHT,1.28,"#a4dfef");
  private receiving=this.ring(GRANARY_RECEIVING,1.57,"#f5cb85");
  private freightSlates=new THREE.Group();
  private waystones = new THREE.Group();
  private repairStones=[...LAYOUT.houses,LAYOUT.site].map(p=>{
    const group=new THREE.Group(), rock=new THREE.DodecahedronGeometry(0.63,0);
    const z=p.z+3.45;
    for (const offset of [-1,1]) {
      const m=new THREE.Mesh(rock,cairn);
      m.position.set(p.x+offset,terrainHeight(p.x+offset,z)+0.31,z);
      m.scale.set(0.65,0.72,0.9);
      group.add(m);
    }
    const ring=this.ring({x:p.x,z},1.34,"#ffd5a0");
    group.add(ring);
    group.visible=false;
    this.group.add(group);
    return {group,ring};
  });
  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.add(this.garden.group,this.freightSlates);
    const slab = new THREE.BoxGeometry(0.58,0.18,0.92);
    for (const p of [REACH_FREIGHT, VALLEY_FREIGHT, GRANARY_RECEIVING]) {
      for (const dx of [-1.43,1.43]) {
        const m = new THREE.Mesh(slab,cairn);
        m.position.set(p.x+dx,terrainHeight(p.x+dx,p.z)+0.04,p.z);
        m.rotation.y=dx*0.12;m.receiveShadow=true;
        this.freightSlates.add(m);
      }
    }
    const stone = new THREE.DodecahedronGeometry(1, 0);
    const buildStone = (p: Point, scale: [number, number, number], material = stony, offset = 0) => {
      const m = new THREE.Mesh(stone, material);
      m.position.set(p.x, terrainHeight(p.x, p.z) + offset, p.z);
      m.scale.set(...scale);
      m.rotation.y = (p.x * 0.63 + p.z * 0.91);
      m.receiveShadow = true;
      m.castShadow = true;
      this.group.add(m);
    };
    // Tangible shapes identify the hearth, offering route and two different altar silhouettes.
    for (let k = 0; k < 9; k++) {
      const a = k * (Math.PI * 2 / 9);
      buildStone({ x: HEARTH.x + Math.cos(a) * 2.65, z: HEARTH.z + Math.sin(a) * 2.65 }, [0.53, 0.42, 0.45], cairn, 0.1);
    }
    for (let j = 0; j < 22; j++) {
      const t = j / 21;
      const x = -12 - 36 * t + Math.sin(t * 4) * 2;
      const z = 12 - 59 * t;
      buildStone({ x, z }, [0.9, 0.20, 0.65], cairn, 0.02);
      if (j % 5 === 1) buildStone({ x: x + 2.1, z }, [0.44, 1.1, 0.47], stony, 0.6);
    }
    buildStone(SECOND_ALTAR, [1.45, 0.83, 1.2], stony, 0.22);
    buildStone(SECOND_ALTAR, [0.79, 0.19, 0.79], copper, 0.9);
    for (const dx of [-2.1, 2.1]) {
      buildStone({ x: SECOND_ALTAR.x + dx, z: SECOND_ALTAR.z - 0.8 }, [0.48, 1.8, 0.48], cairn, 1.0);
      buildStone({ x: BREAK.x + dx, z: BREAK.z }, [0.28, 0.85, 0.28], copper, 0.45);
    }
    for (const [i, glyph] of (["rain", "sanctuary"] as const).entries()) {
      const c = document.createElement("canvas"); c.width = c.height = 256;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#223742"; ctx.fillRect(0,0,256,256);
      ctx.translate(128,128); ctx.strokeStyle = i === 0 ? "#bbe9fa" : "#ffdfad";
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 10;
      drawGesture(ctx, glyph);
      const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
      sign.position.set(SECOND_ALTAR.x + (i === 0 ? -2.25 : 2.25),
        terrainHeight(SECOND_ALTAR.x, SECOND_ALTAR.z) + 1.9, SECOND_ALTAR.z + 0.65);
      this.glyphs.add(sign);
    }
    this.group.add(this.glyphs);
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    for (let i = -5; i <= 5; i++) {
      const x = BREAK.x + i * 2, z = BREAK.z;
      const m = new THREE.Mesh(g, cutEarth);
      m.scale.set(1.9, 1, 2.45);
      m.position.set(x, terrainHeight(x, z) + 0.105, z);
      m.receiveShadow = true;
      this.scar.add(m);
    }
    this.group.add(this.scar);
    const w = new THREE.IcosahedronGeometry(0.34, 0);
    for (let j = 0; j < 9; j++) {
      const m = new THREE.Mesh(w, new THREE.MeshBasicMaterial({ color: j % 2 ? "#bd92e8" : "#4a356b", transparent: true, opacity: 0.8 }));
      const a = j * 2.4;
      m.position.set(Math.cos(a) * (j / 5), (j % 4) * 0.45, Math.sin(a) * (j / 5));
      this.rival.add(m);
    }
    this.rival.position.set(CATCH.x, terrainHeight(CATCH.x, CATCH.z) + 1.6, CATCH.z);
    this.group.add(this.rival,this.waystones,this.counterSign);
    const votiveGeo=new THREE.CylinderGeometry(.29,.39,.24,7);
    for(const k of ["hand","violet"] as const){
      const p=THANKS_STONES[k];
      const token=new THREE.Mesh(votiveGeo,new THREE.MeshStandardMaterial({color:k==="hand"?"#dbbe7b":"#c5a1e6",roughness:.7}));
      token.position.set(p.x,terrainHeight(p.x,p.z)+.15,p.z);
      token.scale.set(1.4,1,1);
      token.receiveShadow=true;
      this.thanksStones.add(token);
    }
    this.group.add(this.thanksStones);
    const p = PLEDGE_STONE;
    this.pledgeMarker.position.set(p.x,terrainHeight(p.x,p.z),p.z);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(.67,.86,.31,6),cairn);
    plinth.position.y=.16;
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(.05,.075,2.65,6),copper);
    staff.position.y=1.42;
    const pennant = new THREE.Mesh(new THREE.BoxGeometry(1.1,.94,.08),new THREE.MeshStandardMaterial({color:"#303033",roughness:.93}));
    pennant.position.y = 2.27;
    this.pledgeMark.position.y = 2.27;
    this.pledgeHand.position.z=.1;
    this.pledgeViolet.scale.set(.82,1.16,.52);
    this.pledgeMark.add(this.pledgeHand,this.pledgeViolet);
    this.pledgeMarker.add(plinth,staff,pennant,this.pledgeMark);
    this.group.add(this.pledgeMarker);
    const shard=new THREE.OctahedronGeometry(0.44,0);
    const violet=new THREE.MeshBasicMaterial({color:"#c596ff"});
    const shadow=new THREE.MeshBasicMaterial({color:"#6a3c9e"});
    const marker = new THREE.Mesh(shard, violet);
    marker.scale.set(0.8, 1.65, 0.8);
    marker.position.y=1.1;
    const socket = new THREE.Mesh(stone, stony);
    socket.scale.set(0.65,0.5,0.65);
    socket.position.y=0.29;
    this.rivalCairn.position.set(RIVAL_CAIRN.x,terrainHeight(RIVAL_CAIRN.x,RIVAL_CAIRN.z),RIVAL_CAIRN.z);
    this.rivalCairn.add(socket,marker);
    this.group.add(this.rivalCairn);
    // Vertical landmark stays legible behind a roof at low camera angles.
    for (let i=0;i<3;i++) {
      const m=new THREE.Mesh(shard, i===1 ? violet : shadow);
      m.position.y=3.9+i*0.8;
      m.scale.setScalar(0.45+i*0.18);
      this.hearthSignal.add(m);
    }
    this.rivalCairn.add(this.hearthSignal);
    for(let i=0;i<5;i++){
      const a=i*Math.PI*0.4;
      const m=new THREE.Mesh(shard,i%2?violet:shadow);
      m.position.set(Math.cos(a)*1.5,0.36*Math.sin(i),Math.sin(a)*1.5);
      m.scale.set(0.63,2.3,0.63);
      m.rotation.z=0.2;
      this.counterSign.add(m);
    }
    const pillars=new THREE.DodecahedronGeometry(1,0);
    for(const p of [HOME_WAY,REACH_WAY,REACH_SHRINE]) for(const side of [-1,1]) {
      const m=new THREE.Mesh(pillars,p===HOME_WAY?cairn:stony);
      m.position.set(p.x+side*2,terrainHeight(p.x+side*2,p.z)+1.1,p.z);
      m.scale.set(0.63,2.1,0.77);m.rotation.z=side*0.13;m.castShadow=true;this.waystones.add(m);
    }
  }
  private ring(p: Point, r: number, color: string) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.13, r, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(p.x, terrainHeight(p.x, p.z) + 0.13, p.z);
    m.rotation.x = -Math.PI / 2;
    this.group.add(m);
    return m;
  }
  onRival(t: number): void { this.rivalArrival = t; }
  update(world: World, t: number, still: boolean): void {
    const c = world.chapter;
    this.group.visible = !!c;
    if (!c) return;
    this.relay.visible = !c.opened;
    const ways=c.rival==="answered";
    this.rivalCairn.visible=ways;
    this.thanksStones.visible=ways && !!pairedThanks(world);
    const pledge=c.templePledge;
    this.pledgeMarker.visible=ways && !!pledge;
    this.pledgeMark.visible=pledge?.pledgedAt!=null;
    this.pledgeHand.visible=pledge?.side==="hand";
    this.pledgeViolet.visible=pledge?.side==="violet";
    const hearth=c.rivalHearth;
    this.hearthSignal.visible=ways && hearth?.savedAt === null;
    this.hearthWard.visible=ways && !!hearth && (hearth.savedAt===null || world.tick-hearth.savedAt<40);
    this.hearthWard.material.opacity=hearth?.savedAt!=null ? 0.64 : still ? 0.83 : 0.68+0.13*Math.sin(t*3);
    this.homeArch.visible=ways;
    this.reachArch.visible=ways;
    this.reachAltar.visible=ways;
    this.reachAltar.material.opacity=c.island?.shrineBuilt?0.98:0.42;
    this.waystones.visible=ways;
    for(const [id,stones] of this.repairStones.entries()){
      const h=world.houses.find(h=>h.id===id);
      stones.group.visible=h?.state!=="burning" && world.sites.some(s=>s.house===id && s.kind==="rebuild");
      stones.ring.visible=h?.state==="ruin";
    }
    this.freightSlates.visible=!!c.island?.harvest;
    this.freight.visible=!!c.island?.harvest && !c.island.harvest.valley;
    this.homeFreight.visible=c.island?.harvest?.valley===true && c.island.harvest.receivedAt===null;
    this.receiving.visible=this.homeFreight.visible;
    this.garden.update(ways && (c.island?.crossings??0)>0,world.tick,c.island?.rainGarden);
    this.offering.visible = c.opened && c.rival === "waiting";
    this.catchRing.visible = c.rival === "diverted" && !c.bellFlight;
    this.answer.visible = c.rival !== "waiting";
    this.glyphs.visible = c.rival === "answered";
    this.breakRing.visible = c.opened && !c.breakBuilt;
    this.scar.visible = c.breakBuilt;
    this.spark.visible = c.fireDue >= 0 && !c.fireStarted;
    const answer=c.counter;
    const active=!!answer && !answer.outcome;
    this.counterRing.visible=this.counterSign.visible=active;
    if(answer && active){
      const {x,z}=RIVAL_BANDS[answer.kind],y=terrainHeight(x,z);
      const u=Math.min(1,Math.max(0,1-(answer.due-world.tick)/RIVAL_WARNING));
      this.counterRing.position.set(x,y+0.15,z);
      this.counterRing.material.opacity=still ? 0.9 : 0.6+0.24*Math.sin(t*2.8);
      this.counterSign.position.set(x,y+6-u*2,z);
      this.counterSign.rotation.y=still ? 0 : t*0.8;
    }
    this.rival.visible = t - this.rivalArrival < 3.6;
    this.rival.rotation.y = still ? 0 : t * 1.8;
    for (const m of [this.relay, this.offering, this.answer, this.breakRing, this.spark]) m.material.opacity = still ? 0.82 : 0.66 + Math.sin(t * 1.8) * 0.16;
  }
}
