const { chromium, devices } = require('/opt/npm-tools/node_modules/playwright');
const { prep, signUp, URL } = require('./helper');
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [nm, opt] of [['m', { ...devices['iPhone SE'] }], ['d', { viewport: { width: 1440, height: 900 } }]]) {
    const ctx = await b.newContext(opt); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await prep(p); await p.goto(URL);
    const ov = async t => { const o = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); if (o) console.log('OVERFLOW', nm, t); };
    await p.waitForSelector('#auth:not([hidden])'); await ov('login'); await p.click('[data-act="au-mode"][data-v="up"]'); await ov('signup');
    await signUp(p, 'Ana María Rodríguez Fuentealba', 'ana.maria.rodriguez.fuentealba@correo-largo.cl');
    for (const r of ['hoy', 'alumnos', 'ajustes']) { await p.evaluate(r => go(r), r); await p.waitForTimeout(150); await ov(r); }
    await p.evaluate(() => go('ajustes')); await p.screenshot({ path: `ov-${nm}-ajustes.png` });
    await p.evaluate(() => go('alumnos')); await p.click('main [data-act="ath-invite"]'); await p.waitForSelector('.invcode'); await ov('invite'); await p.screenshot({ path: `ov-${nm}-invite.png` });
    await ctx.close();
  }
  console.log('errors', errs); await b.close();
})();
