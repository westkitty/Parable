import { test } from "@playwright/test";
import { boot, expect, frames, hook } from "./helpers";

test("violet puts out a real cottage fire without the Hand, and the cairn tells you why", async ({page},info) => {
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await boot(page,"&chapter=1");
  await hook(page,"stepTicks",900);
  const saved=JSON.parse(await hook<string>(page,"exportSave"));
  // Set up the existing, post-bell chapter. No fixture performs the response.
  Object.assign(saved.world.chapter,{opened:true,rival:"answered",fireStarted:true});
  saved.world.climate.enabled=false;
  saved.world.fire.burn.fill(0);
  await hook(page,"importSave",JSON.stringify(saved));
  await hook(page,"setSettlerAi",false);
  await hook(page,"setCamera",{tx:15,tz:11,yaw:0,dist:25});
  await frames(page,3);
  expect(await hook<number>(page,"igniteAt",14,12,1)).toBeGreaterThan(0);
  await hook(page,"stepTicks",10);
  await expect(page.locator(".chapter-voice")).toContainText("violet presence has turned toward");
  await page.screenshot({path:info.outputPath("01-violet-turns.jpg"),type:"jpeg"});
  await hook(page,"stepTicks",110);
  const status=await hook<{chapter:{rivalHearth:{savedAt:number|null}},houses:{state:string}[]}>(page,"village");
  expect(status.chapter.rivalHearth.savedAt).not.toBeNull();
  expect(status.houses[0].state).toBe("standing");
  await expect(page.locator(".chapter-voice")).toContainText("put out the fire");
  const cairn=await hook<{x:number;y:number}>(page,"groundScreen",18.5,9);
  await page.mouse.click(cairn.x,cairn.y);
  await expect(page.locator(".chapter-voice")).toHaveText("The violet presence put out the fire here.");
  await page.screenshot({path:info.outputPath("02-the-cottage-stands.jpg"),type:"jpeg"});
  expect(errors).toEqual([]);
});
