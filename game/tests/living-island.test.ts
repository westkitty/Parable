import { expect,it } from "vitest";
import { Ritual, isDissolveShake, analyzeGesture } from "../src/input/gesture";
import { buildWalkable,makePathFinder } from "../src/nav/grid";
import { startChapter } from "../src/sim/chapter";
import { igniteAt, fireCellIndex } from "../src/sim/fire";
import { teachHaul, wakeGolem, stepGolems } from "../src/sim/golems";
import { chooseMark,crossReach,finishStudy,island,localCost,pourStudy,REACH_SHRINE,relayAftermath,reserveStudy,upgradeStudy } from "../src/sim/island";
import { deserialize,serialize } from "../src/sim/save";
import { remember } from "../src/sim/settler";
import { castRain, stepWorld } from "../src/sim/step";
import { LAYOUT, terrainHeight } from "../src/sim/terrain";
import { addItem,createWorld } from "../src/sim/world";
import { spiral,zigzag } from "./gestureCorpus";

const route=makePathFinder(buildWalkable());
const world=()=>{const w=createWorld(7,"village");startChapter(w);w.chapter!.opened=true;return w;};
const record=(w: ReturnType<typeof world>)=>deserialize(serialize(w,{tx:0,tz:0,yaw:0,dist:17})).world;
it("a villager paints the selected symbol as actual work; both states survive save",()=>{
 const w=world();
 expect(chooseMark(w,"sun")).toBe(true);
 expect(island(w)?.painted).toBeNull();
 for(let k=0;k<1900&&island(w)?.painted===null;k++)stepWorld(w,route);
 expect(island(w)?.painted).toBe("sun");
 expect(w.events.some(e=>e.type==="island_mark")).toBe(true);
 expect(island(record(w))?.painted).toBe("sun");
});
it("visiting the Far Reach preserves world scars and knowledge but not the Reach shrine discount at home",()=>{
 const w=world();w.chapter!.rival="answered";w.learned.push("rain");
 w.fire.scorched[4000]=1;
 expect(crossReach(w,"reach")).toBe(true);expect(crossReach(w,"reach")).toBe(false);
 for(const dx of [-1,1]){
  const x=REACH_SHRINE.x+dx,z=REACH_SHRINE.z;
  const l=addItem(w,"log",x,terrainHeight(x,z)+.5,z);l.godTouched=true;l.restTicks=20;
 }
 stepWorld(w,route,{settlers:false});
 expect(island(w)?.shrineBuilt).toBe(true);
 expect(localCost(w,"rain",30,REACH_SHRINE.x,REACH_SHRINE.z)).toBe(23);
 expect(crossReach(w,"valley")).toBe(true);
 const home=record(w);
 expect(home.learned).toContain("rain");
 expect(home.fire.scorched[4000]).toBe(1);
 expect(localCost(home,"rain",30,REACH_SHRINE.x,REACH_SHRINE.z)).toBe(30);
 expect(crossReach(home,"reach")).toBe(true);
 expect(localCost(home,"rain",30,REACH_SHRINE.x,REACH_SHRINE.z)).toBe(23);
});
it("study ritual allows either winding and holding an upgraded charge refunds only unused worship",()=>{
 const ritual=new Ritual(5600,false);
 expect(ritual.feed(analyzeGesture(spiral(8,false)),5000)).toBeNull();
 expect(ritual.feed(analyzeGesture(spiral(8,false)),5100,true)).toBe("armed");
 expect(ritual.feed(analyzeGesture(zigzag(9)),5300,true)).toBe("fireball");
 const w=world(); w.power=70;
 const f=reserveStudy(w,"fireball",0,0)!;
 expect(w.power).toBe(50);
 expect(upgradeStudy(w,f)).toBe(true);expect(upgradeStudy(w,f)).toBe(false);expect(w.power).toBe(38);
 expect(pourStudy(w,f,-8,-24)).toBe(true);
 finishStudy(w,f,false);expect(w.power).toBe(66);expect(w.miraclesCast).toBe(1);
 finishStudy(w,f,false);expect(w.power).toBe(66);
 const shake=Array.from({length:43},(_,i)=>({x:400+70*Math.sin(i*Math.PI/7),y:300+i*.08,t:i*13}));
 expect(isDissolveShake(shake)).toBe(true); expect(isDissolveShake(spiral(8,true))).toBe(false);
});
it("someone who only hears about the fire is not credited as an eyewitness",()=>{
 const w=world();w.tick=60;
 const [s,l]=w.settlers;s.x=0;s.z=20;l.x=1;l.z=20;
 const before={...l.belief};
 remember(w,s,"saw_fire","the wall",true,"scared");
 s.memories[0].tick-=22;
 relayAftermath(w);
 expect(l.memories.some(m=>m.kind==="heard_aftermath"&&m.about===s.id)).toBe(true);
 expect(l.memories.some(m=>m.kind==="saw_fire")).toBe(false);expect(l.belief).toEqual(before);
 const id=castRain(w,-8,-24);w.clouds.find(c=>c.id===id)!.held=false;
 igniteAt(w,-8,-24,2,false);
 for(let i=0;i<8;i++)stepWorld(w,route);
 expect(w.fire.burn[fireCellIndex(-8,-24)]).toBe(0);
});
it("a taught vessel uses four construction logs, hauls from its taught patch and waits with a full store",()=>{
 const w=world();
 const r=LAYOUT.golemForm;
 for(let i=0;i<4;i++){const l=addItem(w,"log",r.x+i*.27,1,r.z);l.restTicks=18;}
 stepGolems(w,route);
 expect(w.golems).toHaveLength(1);
 const g=w.golems[0];
 expect(wakeGolem(w,r.x,r.z)).toBe(g.id);
 const x=25,z=22,l=addItem(w,"log",x,2,z);
 l.restTicks=20;
 expect(teachHaul(w,g.id,x,z)).toBe(true);
 w.woodpile.count=6;
 for(let i=0;i<60;i++){w.tick++;stepGolems(w,route);}
 expect(l.state).toBe("loose");expect(g.carrying).toBeNull();
 w.woodpile.count=3;
 for(let i=0;i<1700&&g.workDone===0;i++){w.tick++;stepGolems(w,route);}
 expect(l.state).toBe("gone");expect(g.workDone).toBe(1);expect(w.woodpile.count).toBe(4);
 expect(w.miraclesCast).toBe(0);expect(w.power).toBeLessThan(70);
});
