import { test } from "@playwright/test";
import { boot, expect, frames, hook, ritual, state, waitFor, wavePts } from "./helpers";

type Point = { x: number; y: number };
type Snapshot = { bubbleDetail:string; houses:{state:string}[]; charge: {tier:number}|null;  handVisible: boolean; learned: string[]; heldCloud: number | null; shrine: {awakened:boolean}; chapter: {opened:boolean; hearers:number[]; rival:string; fireStarted:boolean; firstAid:string|null; hearthEmberResolved?:boolean; rivalHearth?:{due:number;savedAt:number|null}; hearthWitness?:{actor:string;settler:number;visitedAt:number|null}; island?: {symbol:string|null; painted:string|null; travel:string; crossings:number; ritualStudy:boolean}} };
const chapter = (page: Parameters<typeof boot>[0]) => hook<Snapshot>(page,"village");

for (const actor of ["violet", "Hand"] as const) {
test(`ordinary chapter: ${actor} answers the cottage ember after a fresh bell-and-Rain route`, async ({page}, info) => {
  const errors: string[] = [];
  page.on("pageerror", e=>errors.push(e.message));
  await boot(page, "&chapter=1");
  expect((await chapter(page)).handVisible).toBe(false);
  await hook(page,"stepTicks",900);
  await frames(page,3);
  const birth=await chapter(page);
  expect(birth.chapter.hearers).toHaveLength(4);
  expect(birth.handVisible).toBe(true);
  await page.screenshot({path:info.outputPath("01-hand-arrives.jpg"),type:"jpeg"});
  await hook(page,"setCamera",{tx:-44,tz:-43,yaw:0,dist:25});
  await frames(page,3);
  const bell=await hook<number>(page,"itemOfKind","bellstone");
  const place = async (x:number,z:number,id=bell) => {
    const p=await hook<Point>(page,"itemScreen",id);
    await page.mouse.move(p.x,p.y);
    await page.mouse.down({button:"right"});
    expect((await state(page)).held?.id).toBe(id);
    const a=await hook<Point>(page,"groundScreen",x,z);
    await page.mouse.move(a.x,a.y,{steps:6});
    await page.waitForTimeout(350);
    await page.mouse.up({button:"right"});
    expect((await state(page)).lastRelease.gentle).toBe(true);
    await hook(page,"stepTicks",45);
    await frames(page,2);
  };
  await place(-48,-48);
  expect((await chapter(page)).chapter.rival).toBe("diverted");
  expect((await chapter(page)).shrine.awakened).toBe(false);
  await page.screenshot({path:info.outputPath("02-bell-diverted.jpg"),type:"jpeg"});
  await place(-40,-49);
  expect((await chapter(page)).chapter.rival).toBe("answered");
  expect((await chapter(page)).shrine.awakened).toBe(true);
  const altar=await hook<Point>(page,"groundScreen",-40,-49);
  const rain = async (p:Point) => ritual(page,p.x+10,p.y+65,wavePts(p.x-100,p.y-22,208,74,5,12));
  await rain(altar);
  await waitFor(page,"window.__parable.village().learned.includes('rain')",20000);
  expect((await chapter(page)).heldCloud).toBeNull();
  await hook(page,"stepTicks",330);
  expect((await chapter(page)).chapter.fireStarted).toBe(true);
  await hook(page,"setCamera",{tx:15,tz:11,yaw:0,dist:27});
  await frames(page,3);
  const spot=await hook<Point>(page,"groundScreen",13,7);
  if (actor==="Hand") {
    // Have the cloud ready before the timed scene, then release only after the warning.
    await rain(spot);
    await waitFor(page,"window.__parable.village().heldCloud !== null",20000);
  }
  for (let i=0;i<22 && !(await chapter(page)).chapter.hearthEmberResolved;i++) await hook(page,"stepTicks",10);
  const warning=(await chapter(page)).chapter;
  expect(warning.hearthEmberResolved).toBe(true);
  expect(warning.rivalHearth?.savedAt).toBeNull();
  expect((await state(page)).settlerAi).toBe(true);
  await expect(page.locator(".chapter-voice")).toContainText("violet presence has turned toward");
  await page.screenshot({path:info.outputPath("04-cottage-warning.jpg"),type:"jpeg"});

  if (actor === "Hand") {
    await page.mouse.move(spot.x,spot.y);
    await frames(page,1);
    await page.mouse.click(spot.x,spot.y);
    await hook(page,"stepTicks",15);
    expect((await chapter(page)).chapter.firstAid).toBe("rain");
  }
  await hook(page,"stepTicks",120);
  const end=await chapter(page);
  expect(end.houses[0].state).toBe("standing");
  const cairn=await hook<Point>(page,"groundScreen",18.5,9);
  await page.mouse.click(cairn.x,cairn.y);
  if (actor === "violet") {
    expect(end.chapter.rivalHearth?.savedAt).toBeGreaterThan(0);
    await expect(page.locator(".chapter-voice")).toHaveText("The violet presence put out the fire here.");
  } else {
    expect(end.chapter.rivalHearth).toBeUndefined();
    await expect(page.locator(".chapter-voice")).toHaveText("A violet mark stands beside the near cottage.");
  }
  await page.screenshot({path:info.outputPath("05-cottage-outcome.jpg"),type:"jpeg"});
  const witness=end.chapter.hearthWitness!;
  expect(witness?.actor).toBe(actor.toLowerCase());
  expect(witness.visitedAt).toBeNull();
  const target=actor==="violet"?{x:20.3,z:9}:{x:2.6,z:20};
  const getVisitor=async()=> (await hook<{id:number;name:string;x:number;z:number;state:string;task:string}[]>(page,"settlers")).find(s=>s.id===witness.settler)!;
  await page.evaluate(({id})=>{
    const api=(window as any).__parable;
    for(let i=0;i<360;i++){
      const v=api.settlers().find((s:any)=>s.id===id);
      if(v?.task==="hearth_visit" && v.state==="praying") return;
      api.stepTicks(10);
    }
  },{id:witness.settler});
  const visitor=await getVisitor();
  expect(visitor.task).toBe("hearth_visit");
  expect(visitor.state).toBe("praying");
  expect(Math.hypot(visitor.x-target.x,visitor.z-target.z)).toBeLessThan(1.8);
  await hook(page,"setCamera",{tx:target.x,tz:target.z,yaw:0,dist:21});
  await frames(page,3);
  const screen=await hook<Point>(page,"settlerScreenOf",witness.settler);
  await page.mouse.move(screen.x,screen.y);
  await page.waitForTimeout(850);
  await frames(page,3);
  const detail=actor==="violet"?"Giving thanks at the violet cairn":"Giving thanks at the Hand’s painted wall";
  const account=(await hook<{id:number;detail:string}[]>(page,"describe")).find(s=>s.id===witness.settler);
  expect(account?.detail).toContain(detail.replace("’","'"));
  await page.screenshot({path:info.outputPath("06-gives-thanks.jpg"),type:"jpeg"});
  await hook(page,"stepTicks",61);
  expect((await chapter(page)).chapter.hearthWitness?.visitedAt).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
}
