import { test } from "@playwright/test";
import { boot, expect, frames, hook, state, waitFor } from "./helpers";
type Point={x:number;y:number};

test("real timber deliveries wait for a living builder before a burned roof returns",async({page},info)=>{
 const errors:string[]=[];
 page.on("pageerror",e=>errors.push(e.message));
 await boot(page,"&chapter=1");
 await hook(page,"stepTicks",900);
 await hook(page,"setSettlerAi",false);
 const raw=await hook<string>(page,"exportSave");
 // Scenario setup only: start near a house, ready to burn, with distinct loose logs in reach.
 // The actual fire, timber physics, rebuilding AI, and restored render all run in the game.
 const save=JSON.parse(raw);
 const w=save.world;
 w.climate.enabled=false;
 const house=w.houses[1];
 const {x,z}=house;
 // Confine this fixture's fuel to the test roof so firefighters are not still evacuating
 // another active blaze at the point where this scenario asks for carpentry.
 const {cell,n}=w.fire;
 for(let j=0;j<w.fire.fuel.length;j++){
  const cx=(j%n+0.5)*cell-80, cz=(Math.floor(j/n)+0.5)*cell-80;
  if(Math.hypot(cx-x,cz-z)>4)w.fire.fuel[j]=0;
 }
 const builder=w.settlers.find((s:{job:string})=>s.job==="builder");
 Object.assign(builder,{x:x+8,z:z+5,state:"idle",stateTicks:0,task:null,path:[],carryRes:null,carrying:null});

 w.items=w.items.filter((i:{kind:string})=>i.kind!=="log");
 const logs:number[]=[];
 for(let i=0;i<5;i++){
  const id=w.nextId++;logs.push(id);
  w.items.push({id,kind:"log",state:"loose",p:[x-8+i*3.5,4,z+7.5],q:[0,0,0,1],v:[0,0,0],w:[0,0,0],restTicks:0,godTouched:false,claimedBy:null});
 }
 await hook(page,"importSave",JSON.stringify(save));
 await hook(page,"setCamera",{tx:x,tz:z+4,yaw:0,dist:34});
 await hook(page,"igniteAt",x,z,3);
 await hook(page,"stepTicks",620);
 await frames(page,3);
 await waitFor(page,"window.__parable.village().houses.find(h=>h.id===1).state==='ruin'",15000);
 const approach=await hook<Point>(page,"groundScreen",x,z+3.45);
 await page.mouse.click(approach.x,approach.y);
 await expect(page.locator(".chapter-voice")).toContainText("5 more logs");
 await page.screenshot({path:info.outputPath("01-charred-roof-stones.jpg"),type:"jpeg"});
 // Set down each piece at the marked apron, not inside the physics collider of the roof.
 for(const id of logs){
  const from=await hook<Point>(page,"itemScreen",id);
  await page.mouse.move(from.x,from.y);
  await page.mouse.down({button:"right"});
  expect((await state(page)).held?.id).toBe(id);
  await page.mouse.move(approach.x,approach.y,{steps:6});
  await page.waitForTimeout(350);
  await page.mouse.up({button:"right"});
  await hook(page,"stepTicks",25);
  await frames(page,2);
 }
 const check=await hook<{sites:{have:number;done:boolean;need:number}[]}>(page,"village");
 const supplied=check.sites.find(s=>s.need===5)!;
 expect(supplied.have).toBe(5);expect(supplied.done).toBe(false);
 await page.mouse.click(approach.x,approach.y);
 await expect(page.locator(".chapter-voice")).toContainText("A villager still needs");
 await hook(page,"setSettlerAi",true);
 await hook(page,"stepTicks",900);
 await frames(page,3);
 const restored=await hook<{houses:{id:number;state:string}[];sites:unknown[]}>(page,"village");
 expect(restored.houses.find(h=>h.id===1)?.state,JSON.stringify(restored.sites)).toBe("standing");
 await page.mouse.click(approach.x,approach.y);
 await expect(page.locator(".chapter-voice")).toHaveText("This roof was rebuilt after the fire.");
 await page.screenshot({path:info.outputPath("02-roof-rebuilt.jpg"),type:"jpeg"});
 expect(errors).toEqual([]);
});
