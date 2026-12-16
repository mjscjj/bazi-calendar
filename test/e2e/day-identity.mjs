// Guest-only: verify fixed birth identity against changing days and the engine's actual relationship.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [base,out]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
try {
 for(const [label,width,height] of [['desktop',1280,960],['mobile',390,844],['small',320,740]]) {
  const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
  await context.route('**/api/events',r=>r.fulfill({json:{ok:true}}));
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);await page.waitForSelector('#birthForm');
  await page.evaluate(async()=>{const m=await import('./js/onboard.js');await m.startReveal({date:'1992-03-14'},{quick:true});});
  await page.click('#toToday');await page.waitForSelector('.day-relationship');
  const initial=await page.locator('[data-role=birth-nature]').innerText();
  const initialDay=await page.locator('[data-role=calendar-nature] b').innerText();
  const selectedDay=async()=>page.evaluate(async()=>{const m=await import('./js/core.js');const date=document.querySelector('#week .on').dataset.d;const day=m.S.today.strip.days.find(x=>x.date===date).day;return {ssG:day.ssG,why:day.why.length,raw:day.breakdown.base+day.why.reduce((s,w)=>s+w.v,0),breakdown:day.breakdown,score:day.score,relation:m.S.C.dailyRelationshipSummaries[day.ssG].title,dayName:m.byGz(day.gz).name,birthName:m.you().name,matchesDayMaster:m.shishen(m.S.today.chart.dm,day.gz[0])===day.ssG};});
  const validate=async()=>{
   const e=await selectedDay();
   assert(e.matchesDayMaster);assert.equal(await page.locator('[data-role=birth-nature] b').innerText(),e.birthName);assert.equal(await page.locator('[data-role=calendar-nature] b').innerText(),e.dayName);assert.equal(await page.locator('.day-relationship h2').innerText(),e.relation);
   assert.equal(await page.locator('[data-role=birth-nature]').innerText(),initial);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
   await page.waitForFunction(()=>[...document.querySelectorAll('#daycard img')].every(i=>i.complete&&i.naturalWidth>0));
  };
  await validate();await page.locator('#daycard').screenshot({path:`${out}/${label}-identity.png`});
  const other=await page.locator('#week button:not(.on)').first().getAttribute('data-d');await page.click(`#week [data-d="${other}"]`);await validate();
  assert.notEqual(await page.locator('[data-role=calendar-nature] b').innerText(),initialDay);
  assert(!(await page.locator('[data-role=calendar-nature] small').innerText()).includes('Today'));
  // Why: (1) the day's stem as a Ten God of your Day Master, with the ten-relationship table folded; (2) the score build-up
  await page.click('.why-btn');assert(await page.locator('.why').isVisible());
  const focusedInSheet=()=>page.evaluate(()=>document.querySelector('#sheet').contains(document.activeElement));
  assert(await focusedInSheet(), 'the closed relationship table must not leave focus behind the sheet');
  await page.keyboard.press('Tab');
  assert(await focusedInSheet());
  await page.keyboard.press('Shift+Tab');
  assert(await focusedInSheet());
  const e=await selectedDay();
  assert(!(await page.locator('.tg-table').isVisible()));
  await page.click('.tg-map>summary');assert(await page.locator('.tg-table').isVisible());
  assert.equal(await page.locator('.tg-row').count(),5);assert.equal(await page.locator('.tg-row.is-day').count(),1);
  assert.equal(await page.locator('.map-role').count(),10);assert.equal(await page.locator('.map-role.is-current').count(),1);
  assert.equal(await page.locator('.map-role.is-current').getAttribute('data-role-key'),e.ssG);
  const scoreText=await page.locator('.ledger-row.total').innerText();
  const buttons=await page.locator('.map-role').evaluateAll(nodes=>nodes.map(n=>({stem:n.dataset.mapStem,key:n.dataset.roleKey})));
  for(const button of buttons){
   await page.click(`[data-map-stem="${button.stem}"]`);
   assert.equal(await page.locator('#selected-role').getAttribute('data-selected-role'),button.key);
   assert.equal(await page.locator('.map-role[aria-pressed=true]').count(),1);
   assert.equal(await page.locator('.ledger-row.total').innerText(),scoreText);
  }
  if(await page.locator('.return-day-role').count())await page.click('.return-day-role');
  assert.equal(await page.locator('.map-role[aria-pressed=true]').getAttribute('data-role-key'),e.ssG);
  assert.equal(await page.locator('[data-adjustment]').count(),e.why);assert.equal(e.raw,e.breakdown.raw);assert.equal(e.breakdown.final,e.score);
  assert(scoreText.includes(String(e.score)));
  // grouped build-up: every rule sits in one named group and the group subtotals add up to the raw score
  const groups=await page.locator('.ledger-group>summary>b').allInnerTexts();
  assert.equal(groups.reduce((n,t)=>n+Number(t.replace('−','-')),0),e.raw-e.breakdown.base);
  assert(!(await page.locator('.ledger-group>summary').allInnerTexts()).some(t=>t.startsWith('Other')));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.addStyleTag({content:'.tabs{visibility:hidden!important}'});
  await page.locator('.reading-explainer').screenshot({path:`${out}/${label}-why.png`});
  await page.keyboard.press('Escape');
  assert(await page.locator('.why-btn').evaluate(b=>document.activeElement===b));
  await page.click('.band');await page.waitForSelector('#dial');await page.click('#sheet .x');
  await page.click('#shareDay');await page.waitForSelector('.shot');await page.click('#sheet .x');
  await page.evaluate(()=>localStorage.setItem('sixty.theme','"dark"'));await page.reload();await page.waitForSelector('.day-relationship');await validate();
  await page.locator('#daycard').screenshot({path:`${out}/${label}-dark.png`});assert.deepEqual(errors,[]);
  console.log(label+': fixed identity, real day-master relationship, changing calendar, Why (ten roles + score build-up), hours, share and dark mode passed');await context.close();
 }
} finally {await browser.close();}
