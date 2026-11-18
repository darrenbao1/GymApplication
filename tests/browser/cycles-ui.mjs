import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

export async function runCycleBrowserTests({base,origin,cookie,api,sql,userId}) {
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==="win32"?"msedge":undefined),headless:true});
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:"Asia/Singapore"});
    const split=cookie.indexOf("=");
    await context.addCookies([{name:cookie.slice(0,split),value:cookie.slice(split+1),url:base,httpOnly:true,sameSite:"Lax"}]);
    const page=await context.newPage(), errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const lift={key:"ui-push",exerciseId:"bench",unit:"kg",kind:"resistance",step:2.5,sets:1,reps:8,load:20,rest:0};
    await api(cookie,{action:"save-plan",planId:null,expectedActiveId:null,expectedVersion:null,name:"Flexible split",timeZone:"Asia/Singapore",days:[{type:"Push",exercises:[lift]},{type:"Rest",exercises:[]},{type:"Legs",exercises:[{...lift,key:"ui-leg"}]},{type:"Upper",exercises:[{...lift,key:"ui-upper"}]}]});
    await page.goto(`${base}/workout`);
    const card=page.getByTestId("next-workout");
    await card.getByRole("heading",{name:"Push",exact:true}).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.fonts.check('500 14px "Inter Variable"')&&getComputedStyle(document.body).fontFamily.includes("Inter Variable")),"Real Inter font loads");
    await page.getByRole("button",{name:"Change",exact:true}).click();
    await page.getByRole("button",{name:"Start Day 4 Upper",exact:true}).click();
    await page.getByRole("button",{name:"Complete Barbell bench press set 1",exact:true}).click();
    await page.getByRole("button",{name:"Finish workout",exact:true}).click();
    await page.getByRole("heading",{name:"Workout saved",exact:true}).waitFor();
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await card.getByRole("heading",{name:"Push",exact:true}).waitFor();
    await card.getByRole("button",{name:"Skip this workout",exact:true}).click();
    await page.getByLabel("Reason (optional)",{exact:true}).fill("Sick");
    await page.getByRole("button",{name:"Skip workout",exact:true}).click();
    await card.getByRole("heading",{name:"Legs",exact:true}).waitFor();
    await page.reload();
    await card.getByRole("heading",{name:"Legs",exact:true}).waitFor();
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Cycle card fits ${width}`);
      await page.getByRole("button",{name:"Change",exact:true}).click();
      await page.getByRole("dialog").getByText("Skipped · Sick",{exact:true}).waitFor();
      const box=await page.getByRole("dialog").boundingBox();
      assert(Math.abs(box.x+box.width/2-width/2)<2,"Cycle picker is centered");
      assert(await page.getByRole("button",{name:"Start Day 4 Upper",exact:true}).isDisabled(),"Already completed day is clearly disabled");
      await page.screenshot({path:`.runtime/test-results/cycle-change-${width}.png`,fullPage:true});
      await page.getByRole("button",{name:"Close",exact:true}).click();
    }
    await page.getByRole("button",{name:"Next cycle",exact:true}).click();
    await page.getByRole("button",{name:"Start next cycle",exact:true}).click();
    await page.getByText("Cycle 2 · Week 1",{exact:true}).waitFor();
    await card.getByRole("heading",{name:"Push",exact:true}).waitFor();
    await page.goto(`${base}/history`);
    await page.getByTestId("session-count").waitFor();
    assert.equal(await page.getByTestId("session-count").textContent(),"1","Skipped workouts do not inflate session count");
    await page.getByText("Cycles & skipped days",{exact:true}).click();
    await page.getByText(/Skipped · Sick/).waitFor();
    await page.getByText(/Skipped · Next cycle/).waitFor();
    sql(`UPDATE "LoggedWorkout" SET "startedAt"=NOW()-INTERVAL '40 days',"completedAt"=NOW()-INTERVAL '40 days' WHERE "userId"='${userId}'`);
    await page.reload();
    for (const [range,count] of [["7","0"],["30","0"],["365","1"],["all","1"]]) {
      await page.getByRole("combobox",{name:"Session range",exact:true}).selectOption(range);
      assert.equal(await page.getByTestId("session-count").textContent(),count);
    }
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:".runtime/test-results/cycle-history-390.png",fullPage:true});
    assert.equal(errors.length,0,errors.join("\n"));
    assert.equal(base,origin);
    console.log("PASS: cycle UI suggestions, early session, skip reason persistence, next cycle, session ranges, responsive picker and Inter font.");
  } finally {await browser.close();}
}
