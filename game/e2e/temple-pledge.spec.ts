import { test } from "@playwright/test";
import { boot, expect, frames, hook, state } from "./helpers";

test("a temple mark requires both people and can be read and reloaded",async ({page},info)=>{
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await boot(page,"&chapter=1");
  await hook(page,"stepTicks",900);
  const saved=JSON.parse(await hook<string>(page,"exportSave")),w=saved.world,t=w.tick;
  const [witness,listener]=w.settlers;
  Object.assign(witness,{x:21,z:14,state:"idle",task:null,path:[],hunger:0,energy:1});
  Object.assign(listener,{x:23,z:15,state:"idle",task:null,path:[],hunger:0,energy:1});
  Object.assign(w.chapter,{opened:true,rival:"answered",fireStarted:true,hearthWitness:{
    actor:"hand",settler:witness.id,seenAt:t-700,visitedAt:t-400,
    revised:{from:"violet",firstSeenAt:t-850,firstVisitAt:t-750,deed:"harvest"},
    telling:{listener:listener.id,at:t-250,inspected:{site:"violet",at:t-85}},
  }});
  await hook(page,"importSave",JSON.stringify(saved));
  await hook(page,"setCamera",{tx:27,tz:-35,yaw:0,dist:19});
  const snapshot=()=>hook<any>(page,"village");
  await hook(page,"stepTicks",4);
  expect((await snapshot()).chapter.templePledge?.pledgedAt).toBeUndefined();
  const clickMark=async ()=>{
    await frames(page,4);
    const p=await hook<{x:number;y:number}>(page,"groundScreen",27,-35);
    await page.mouse.click(p.x,p.y);
  };
  await clickMark();
  await expect(page.locator(".chapter-voice")).toHaveText(`${witness.name} has called ${listener.name} to the temple. The mark is still bare.`);
  const attendance=await page.evaluate(ids=>{
    const api=(window as any).__parable;
    const history=[];
    for(let j=0;j<18 && api.village().chapter.templePledge?.pledgedAt==null;j++){
      api.stepTicks(100);
      const w=JSON.parse(api.exportSave()).world;
      history.push(w.settlers.filter((s:any)=>ids.includes(s.id)).map((s:any)=>[s.x,s.z,s.state,s.task?.kind,s.stateTicks,s.hunger,s.energy]));
    }
    return history;
  },[witness.id,listener.id]);
  await info.attach("attendance.json",{body:JSON.stringify(attendance),contentType:"application/json"});
  expect((await snapshot()).chapter.templePledge).toMatchObject({side:"hand",witness:witness.id,listener:listener.id,pledgedAt:expect.any(Number)});
  await clickMark();
  const inscription=`${witness.name} pledged to the Hand. ${listener.name} bore witness to the pledge, not the deeds.`;
  await expect(page.locator(".chapter-voice")).toHaveText(inscription);
  await page.screenshot({path:info.outputPath("temple-pledge.jpg"),type:"jpeg"});
  const after=await hook<string>(page,"exportSave");
  await page.reload();
  await page.waitForFunction(()=> (window as any).__parable?.ready===true);
  await hook(page,"importSave",after);
  await hook(page,"setCamera",{tx:27,tz:-35,yaw:0,dist:19});
  await clickMark();
  await expect(page.locator(".chapter-voice")).toHaveText(inscription);
  expect((await state(page)).templeMode).toBe("world");
  await hook(page,"setCamera",{tx:31,tz:-30,yaw:0,dist:20});
  await frames(page,5);
  const door=await hook<{x:number;y:number}>(page,"templeDoorScreen");
  await page.mouse.click(door.x,door.y);
  await expect.poll(async ()=>(await state(page)).templeMode,{timeout:35000}).toBe("chamber");
  const lectern=await hook<{x:number;y:number}>(page,"tabletScreen","records");
  await page.mouse.click(lectern.x,lectern.y);
  await expect.poll(()=>hook<boolean>(page,"recordsOpen")).toBe(true);
  await page.waitForTimeout(1500);
  await page.screenshot({path:info.outputPath("temple-ledger.jpg"),type:"jpeg"});
  expect(errors).toEqual([]);
});
