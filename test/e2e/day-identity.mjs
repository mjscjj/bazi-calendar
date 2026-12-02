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
  const validate=async()=>{
   const expected=await page.evaluate(async()=>{const m=await import('./js/core.js');const selected=document.querySelector('#week .on').dataset.d;const day=m.S.today.strip.days.find(x=>x.date===selected).day;const birth=m.you();return {relation:m.S.C.dailyRelationshipSummaries[day.ssG].title,dayFamily:`${m.stemOf(m.byGz(day.gz)).polarity} ${m.elOf(m.byGz(day.gz))}`,birthFamily:`${m.stemOf(birth).polarity} ${m.elOf(birth)}`,matchesDayMaster:m.stemOf(birth).cn===m.S.today.chart.dm};});
   assert(expected.matchesDayMaster);assert.equal(await page.locator('[data-role=birth-nature] b').innerText(),expected.birthFamily);assert.equal(await page.locator('[data-role=calendar-nature] b').innerText(),expected.dayFamily);assert.equal(await page.locator('.day-relationship h2').innerText(),expected.relation);
   assert.equal(await page.locator('[data-role=birth-nature]').innerText(),initial);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
   await page.waitForFunction(()=>[...document.querySelectorAll('#daycard img')].every(i=>i.complete&&i.naturalWidth>0));
  };
  await validate();await page.locator('#daycard').screenshot({path:`${out}/${label}-identity.png`});
  await page.click('.why-btn');await page.locator('.five-map').screenshot({path:`${out}/${label}-relation-map.png`});await page.click('.why-btn');
  const other=await page.locator('#week button:not(.on)').first().getAttribute('data-d');await page.click(`#week [data-d="${other}"]`);await validate();
  assert.notEqual(await page.locator('[data-role=calendar-nature] b').innerText(),initialDay);
  assert(!(await page.locator('[data-role=calendar-nature] .day-role').innerText()).includes('Today'));
  await page.click('.why-btn');assert(await page.locator('.why').isVisible());
  assert.equal(await page.locator('.five-node').count(),5);
  const role=await page.evaluate(async()=>{const {S}=await import('./js/core.js');const date=document.querySelector('#week .on').dataset.d;return S.today.strip.days.find(x=>x.date===date).day.ssG;});
  assert.equal(await page.locator('.current-role').getAttribute('data-current-role'),role);
  await page.click('.role-atlas>summary');assert.equal(await page.locator('.role-option').count(),10);assert.equal(await page.locator('.role-option.is-current').count(),1);assert.equal(await page.locator('.role-option.is-current').getAttribute('data-role-key'),role);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('.role-atlas').screenshot({path:`${out}/${label}-roles.png`});await page.click('.role-atlas>summary');
  await page.check('.show-cycles');assert(await page.locator('.all-cycles').isVisible());
  const ledger=await page.evaluate(async()=>{const {S}=await import('./js/core.js');const date=document.querySelector('#week .on').dataset.d;const d=S.today.strip.days.find(x=>x.date===date).day;return {rows:d.why.length,raw:d.breakdown.base+d.why.reduce((s,w)=>s+w.v,0),breakdown:d.breakdown,score:d.score};});
  assert.equal(await page.locator('[data-adjustment]').count(),ledger.rows);assert.equal(ledger.raw,ledger.breakdown.raw);assert.equal(ledger.breakdown.final,ledger.score);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.uncheck('.show-cycles');await page.addStyleTag({content:'.tabs{visibility:hidden!important}'});
  await page.locator('.reading-explainer').screenshot({path:`${out}/${label}-why.png`});
  await page.click('.why-btn');
  await page.click('.band');await page.waitForSelector('#dial');await page.click('#sheet .x');
  await page.click('#shareDay');await page.waitForSelector('.shot');await page.click('#sheet .x');
  await page.evaluate(()=>localStorage.setItem('sixty.theme','"dark"'));await page.reload();await page.waitForSelector('.day-relationship');await validate();
  await page.locator('#daycard').screenshot({path:`${out}/${label}-dark.png`});assert.deepEqual(errors,[]);
  console.log(label+': fixed identity, real day-master relationship, changing calendar, labels, layout, Why, hours, share and dark mode passed');await context.close();
 }
} finally {await browser.close();}
