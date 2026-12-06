import { test } from "@playwright/test";
import { boot, endStroke, expect, frames, hook, playback, pts2moves, spiralPts, waitFor, zigzagPts } from "./helpers";

test("the optional study uses a real reverse spiral, forms held Fire, upgrades and refunds on shake", async ({page}) => {
  await boot(page, "&chapter=1&ritual=study");
  await hook(page,"stepTicks",900);
  await frames(page,3);
  const cx=680,cy=410;
  await page.mouse.move(cx,cy);
  await playback(page,endStroke(pts2moves(spiralPts(cx,cy,18,95,-2.3,112))));
  await waitFor(page,"window.__parable.state().armed",20000);
  await playback(page,endStroke(pts2moves(zigzagPts(cx-45,cy-95,90,192,5,14)).map((e,i)=>i===0?{...e,dt:450}:e)));
  await waitFor(page,"window.__parable.village().charge?.family==='fireball'",16000);
  const held=await hook<{charge:{tier:number;paid:number};power:number}>(page,"village");
  expect(held.charge.paid).toBe(20);
  await playback(page,endStroke(pts2moves(spiralPts(cx,cy,18,95,2.3,112)).map((e,i)=>i===0?{...e,dt:450}:e)));
  await waitFor(page,"window.__parable.village().charge?.tier===2",16000);
  const upgraded=await hook<{charge:{tier:number;paid:number};power:number}>(page,"village");
  expect(upgraded.charge.paid).toBe(32);
  const shake=Array.from({length:43},(_,i)=>[cx+70*Math.sin(i*Math.PI/7),cy+i*.08] as [number,number]);
  await playback(page,endStroke(pts2moves(shake,13).map((e,i)=>i===0?{...e,dt:450}:e)));
  await waitFor(page,"window.__parable.village().charge===null",16000);
  const after=await hook<{power:number}>(page,"village");
  expect(after.power).toBeGreaterThanOrEqual(Math.min(100,upgraded.power+32)-0.001);
});
