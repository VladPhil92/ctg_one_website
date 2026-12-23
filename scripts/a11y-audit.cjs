/*
 * Manual accessibility audit (not part of CI): runs axe-core on rendered pages.
 * Usage: npm run build && PORT=3100 npm start, then
 *   npm i --no-save axe-core && node scripts/a11y-audit.cjs / /about /contact
 */
const { chromium } = require('playwright');
const fs = require('fs'); const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
const pages = process.argv.slice(2);
(async()=>{ const b = await chromium.launch(); 
 for (const vp of [{n:'desktop',w:1280,h:900},{n:'mobile',w:390,h:844}]) {
  const ctx = await b.newContext({viewport:{width:vp.w,height:vp.h}}); const p = await ctx.newPage();
  for (const u of pages) { try { await p.goto('http://localhost:3100'+u,{waitUntil:'networkidle',timeout:30000}); await p.waitForTimeout(800);
    await p.evaluate(axeSrc); const r = await p.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']}));
    for (const v of r.violations) console.log(vp.n,u,v.impact,v.id,v.nodes.length,'|',v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' ; '));
    if(!r.violations.length) console.log(vp.n,u,'OK'); } catch(e){ console.log(vp.n,u,'ERR',e.message.slice(0,80)); } }
  await ctx.close(); }
 await b.close(); })();
