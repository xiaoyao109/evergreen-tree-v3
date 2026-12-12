import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';
const root=process.cwd();
const browser=await chromium.launch({executablePath:'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--ignore-gpu-blocklist','--use-gpu-rasterization','--use-angle=d3d11']});
const hideUI=`.masthead,.hint,.foot,.sound-cluster,.sound-cue,.settings,.star-key,.egg,.letter,.photo-viewer,.a11y-photos,.loading,.toast,.fallback{display:none!important}`;
async function capture(name,viewport,dpr,mobile,query,override=null){
 const ctx=await browser.newContext({viewport,deviceScaleFactor:dpr,isMobile:mobile,hasTouch:mobile,userAgent:mobile?'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36':undefined});
 const p=await ctx.newPage();
 await p.goto(`http://127.0.0.1:4173/${query}`,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__evergreen?.ready===true,null,{timeout:120000});
 await p.addStyleTag({content:hideUI});
 await p.waitForTimeout(1200);
 await p.evaluate(({override})=>{const a=window.__evergreen.app;a.cameraRig.autoRotate=false;if(override){const r=override.r;const th=0.22;const phi=14.2*Math.PI/180;a.cameraRig.setOverride(new a.camera.position.constructor(-0.7+Math.sin(th)*r*Math.cos(phi),4.55+Math.sin(phi)*r,Math.cos(th)*r*Math.cos(phi)),new a.camera.position.constructor(-0.7,4.55,0));}a.renderOnce?.();},{override});
 await p.waitForTimeout(1200);
 const file=path.join(root,'tmp',`${name}.png`);await p.locator('#scene').screenshot({path:file});
 await ctx.close();return file;
}
const desktop=await capture('poster-desktop-clean',{width:1600,height:900},1,false,'?quality=high&adaptive=0');
const mobile=await capture('poster-mobile-clean',{width:390,height:844},2,true,'?quality=low&adaptive=0');
const landscape=await capture('poster-landscape-clean',{width:844,height:390},2,true,'?quality=low&adaptive=0',{r:18.2});
await sharp(desktop).webp({quality:86,effort:6}).toFile(path.join(root,'public','loading-poster.webp'));
await sharp(mobile).webp({quality:88,effort:6}).toFile(path.join(root,'public','loading-poster-mobile.webp'));
await sharp(mobile).resize({width:780}).webp({quality:84,effort:6}).toFile(path.join(root,'public','fallback-scene.webp'));
await sharp(landscape).webp({quality:86,effort:6}).toFile(path.join(root,'public','loading-poster-landscape.webp'));
console.log('posters', {desktop,mobile,landscape});
await browser.close();
