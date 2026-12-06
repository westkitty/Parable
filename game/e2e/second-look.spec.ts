import { test } from "@playwright/test";
import { boot, expect, frames, hook, state } from "./helpers";

test("same witness takes the alternate walk after a real basket delivery",async ({page},info)=>{
  await boot(page,"&chapter=1");
  await hook(page,"stepTicks",900);
  type XY={x:number;y:number};
  const chapter=()=>hook<any>(page,"village");
  // Checkpoint fixture: the first walk and the crossing already happened.
  // The Hand still has to deliver the actual basket; the game decides who sees it.
  const saved=JSON.parse(await hook<string>(page,"exportSave"));
  const w=saved.world, prior=w.tick;
  const person=w.settlers[0];
  const id=person.id;
  Object.assign(person,{x:27,z:16,state:"idle",task:null,path:[],energy:1,hunger:0});
  Object.assign(w.chapter,{rival:"answered",fireStarted:true,hearthWitness:{actor:"violet",settler:id,seenAt:prior-200,visitedAt:prior-100}});
  const bloom={watered:40,plantedAt:100,bloomed:true};
  Object.assign(w.chapter.island,{rainGarden:[bloom,bloom],travel:"valley"});
  await hook(page,"importSave",JSON.stringify(saved));
  await hook(page,"stepTicks",1);
  const basket=await hook<number>(page,"itemOfKind","harvest-basket");
  expect(basket).toBeGreaterThan(0);
  const carrying=JSON.parse(await hook<string>(page,"exportSave"));
  const item=carrying.world.items.find((q:any)=>q.id===basket);
  item.p=[26,item.p[1],14];item.v=[0,0,0];item.restTicks=10;
  carrying.world.chapter.island.harvest.valley=true;
  await hook(page,"importSave",JSON.stringify(carrying));
  await hook(page,"setCamera",{tx:27,tz:14,yaw:0,dist:25});
  await frames(page,5);
  expect((await chapter()).chapter.hearthWitness.actor).toBe("violet");
  const point=await hook<XY>(page,"itemScreen",basket);
  await page.mouse.move(point.x,point.y);
  await page.mouse.down({button:"right"});
  expect((await state(page)).held?.id).toBe(basket);
  const goal=await hook<XY>(page,"groundScreen",28.9,13.8);
  await page.mouse.move(goal.x,goal.y,{steps:6});
  await page.waitForTimeout(360);
  await page.mouse.up({button:"right"});
  await hook(page,"stepTicks",35);
  expect((await chapter()).chapter.hearthWitness).toMatchObject({actor:"hand",settler:id,revised:{from:"violet",deed:"harvest"}});
  await expect(page.locator(".chapter-voice")).toHaveText("The Far Reach harvest put six meals in the village store.");
  const walked=await page.evaluate(who=>{
    const api=(window as any).__parable;
    for(let i=0;i<350;i++){
      const s=api.settlers().find((q:any)=>q.id===who);
      if(s?.task==="hearth_visit"&&s.state==="praying") return {x:s.x,z:s.z};
      api.stepTicks(10);
    }
    return null;
  },id);
  expect(walked).not.toBeNull();
  expect(Math.hypot(walked!.x-2.6,walked!.z-20)).toBeLessThan(1.8);
  await hook(page,"setCamera",{tx:2.6,tz:20,yaw:0,dist:20});
  await frames(page,3);
  await page.screenshot({path:info.outputPath("the-second-walk.jpg"),type:"jpeg"});
  await hook(page,"stepTicks",65);
  expect((await chapter()).chapter.hearthWitness.visitedAt).toBeGreaterThan(0);
  const stone=await hook<XY>(page,"groundScreen",2.9,20.9);
  await page.mouse.click(stone.x,stone.y);
  await expect(page.locator(".chapter-voice")).toHaveText(`${person.name} left a stone at both places. Neither act was forgotten.`);
  await page.screenshot({path:info.outputPath("the-wall-stone.jpg"),type:"jpeg"});
  await hook(page,"setCamera",{tx:17.7,tz:10.35,yaw:0,dist:21});
  await frames(page,3);
  const cairn=await hook<XY>(page,"groundScreen",17.7,10.35);
  await page.mouse.click(cairn.x,cairn.y);
  await expect(page.locator(".chapter-voice")).toHaveText(`${person.name} left a stone at both places. Neither act was forgotten.`);
  await page.screenshot({path:info.outputPath("the-cairn-stone.jpg"),type:"jpeg"});
});
