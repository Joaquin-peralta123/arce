const { chromium, devices } = require('/opt/npm-tools/node_modules/playwright');
const { prep, signUp, signIn, signOut, URL } = require('./helper');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 15 Pro'] }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await prep(p); await p.goto(URL);
  const log = (...a) => console.log(...a);
  await p.waitForSelector('#auth:not([hidden])'); await p.screenshot({ path: 'test/w1-login.png' });
  // validation messages
  await p.click('[data-act="au-mode"][data-v="up"]'); await p.fill('#auName', 'Ana Coach'); await p.fill('#auEmail', 'ana@x.cl'); await p.fill('#auPass', 'secreto123'); await p.click('#auForm button[type="submit"]');
  log('no consent msg:', await p.textContent('.auth-msg'));
  await p.screenshot({ path: 'test/w2-signup.png' });
  await p.check('#auConsent'); await p.click('#auForm button[type="submit"]'); await p.waitForSelector('#auth', { state: 'hidden' });
  log('coach doc:', await p.evaluate(() => { const d = FB.__store.docs['users/' + Cloud.me.uid]; return d && d.name + ' consent=' + !!d.consentAt; }));
  // coach invites
  await p.evaluate(() => go('alumnos')); await p.waitForTimeout(100);
  log('alumnos empty:', (await p.textContent('main h3')));
  await p.click('main [data-act="ath-invite"]'); await p.waitForSelector('.invcode');
  const code = (await p.textContent('.invcode')).trim(); log('code:', code, '| text ok:', (await p.inputValue('#sheet textarea')).includes('#codigo=' + code));
  await p.screenshot({ path: 'test/w3-invite.png' });
  await p.click('[data-act="ed-close"]');
  await signOut(p);
  // athlete opens the link
  await p.goto('about:blank'); await p.goto(URL + '#codigo=' + code); await p.waitForSelector('#auth:not([hidden])');
  log('invite note:', await p.textContent('.auth-note').catch(() => 'NONE'));
  await signUp(p, 'Beto Alumno', 'beto@x.cl');
  await p.waitForSelector('#sheet:not([hidden]) [data-act="confirm-ok"]', { timeout: 4000 });
  log('confirm:', (await p.textContent('#sheet h2')));
  await p.click('[data-act="confirm-ok"]'); await p.waitForTimeout(150);
  log('toast:', await p.textContent('#toast'));
  log('links:', await p.evaluate(() => Object.keys(FB.__store.docs).filter(k => /coaches|athletes/.test(k)).join(' , ')));
  // athlete trains: load the program and finish a session
  await p.evaluate(() => { loadProgram('tp4', weekStart(today()), 2, 0, false); });
  await p.waitForTimeout(800);
  const sid = await p.evaluate(() => { const s = allSessions().filter(x => isStrength(x)).sort((a, b) => a.date.localeCompare(b.date))[0]; const d = clone(s); d.status = 'done'; d.actualMin = 60; d.actualRPE = 8;
    d.exercises.forEach(ex => ex.sets.forEach(st => { st.done = true; st.aReps = num(st.reps); st.aWeight = num(st.weight) || 40; st.aRPE = 8; })); putSession(d); return d.id; });
  await p.waitForTimeout(700);
  log('athlete sessions in cloud:', await p.evaluate(() => Object.keys(FB.__store.docs).filter(k => k.startsWith('users/' + Cloud.me.uid + '/sessions/')).length));
  await p.evaluate(() => go('ajustes')); await p.waitForTimeout(100);
  log('athlete coaches panel:', (await p.$eval('main section.panel', e => e.innerText.replace(/\s+/g, ' '))).slice(0, 200));
  await p.screenshot({ path: 'test/w4-athlete-settings.png', fullPage: false });
  await signOut(p);
  // coach sees athlete
  await signIn(p, 'ana@x.cl'); await p.evaluate(() => go('alumnos')); await p.waitForTimeout(400);
  log('athlete card:', (await p.$eval('main section.ath', e => e.innerText.replace(/\s+/g, ' '))).slice(0, 220));
  await p.screenshot({ path: 'test/w5-alumnos.png' });
  await p.click('main [data-act="ath-view"]'); await p.waitForTimeout(400);
  log('coachbar:', await p.textContent('.coachbar'));
  log('coach sees sessions:', await p.evaluate(() => Object.keys(App.sessions).length), 'route', await p.evaluate(() => App.route));
  await p.screenshot({ path: 'test/w6-coachview.png' });
  // coach plans: phases + repeat week + edit a session
  const before = await p.evaluate(() => window.__writes.length);
  await p.evaluate(() => { const ws = weekStart(today()); App.profile.phases[ws] = 'Construcción'; App.profile.restDays = { ...(App.profile.restDays || {}), [addDays(ws, 6)]: true }; saveProfile(); });
  await p.waitForTimeout(700);
  await p.evaluate(() => { const s = allSessions().find(x => x.status === 'planned' && isStrength(x)); const d = clone(s); d.notes = 'Nota del coach'; putSession(d); });
  await p.waitForTimeout(700);
  log('coach writes:', await p.evaluate(b => window.__writes.slice(b).join(' | '), before));
  log('athlete phases saved:', await p.evaluate(() => JSON.stringify(FB.__store.docs['users/' + Cloud.uid].profile.phases)));
  // coach tries a forbidden profile change (unit) -> app should not send it
  await p.evaluate(() => { App.profile.unit = 'lb'; saveProfile(); }); await p.waitForTimeout(700);
  log('athlete unit still:', await p.evaluate(() => FB.__store.docs['users/' + Cloud.uid].profile.unit), '| denied writes:', await p.evaluate(() => window.__writes.filter(w => w.startsWith('DENIED')).length));
  await p.evaluate(() => go('ajustes')); await p.waitForTimeout(100);
  log('coach in ajustes:', (await p.textContent('main section.panel')).replace(/\s+/g, ' ').slice(0, 90));
  await p.click('main .coachbar [data-act="ath-exit"]'); await p.waitForTimeout(300);
  log('back:', await p.evaluate(() => [App.route, viewingOther()].join(',')));
  await signOut(p);
  // athlete unlinks; coach loses access
  await signIn(p, 'beto@x.cl'); await p.evaluate(() => go('ajustes')); await p.waitForTimeout(300);
  log('athlete sees coach note in session:', await p.evaluate(() => allSessions().some(s => s.notes === 'Nota del coach')));
  await p.click('[data-act="co-unlink"]'); await p.click('[data-act="confirm-ok"]'); await p.waitForTimeout(200);
  log('links after unlink:', await p.evaluate(() => Object.keys(FB.__store.docs).filter(k => /coaches|athletes/.test(k)).length));
  await signOut(p); await signIn(p, 'ana@x.cl'); await p.evaluate(() => go('alumnos')); await p.waitForTimeout(300);
  log('coach list now:', await p.$$eval('main section.ath', e => e.length));
  // Google first sign-in asks consent
  await signOut(p); await p.evaluate(() => { window.__googleUser = { email: 'caro@gmail.com', name: 'Caro G' }; });
  await p.click('[data-act="au-google"]'); await p.waitForSelector('[data-act="au-consent"]');
  log('consent screen:', (await p.textContent('.auth-h')));
  await p.click('[data-act="au-consent"]'); log('consent required msg:', await p.textContent('.auth-msg'));
  await p.check('#auConsent'); await p.click('[data-act="au-consent"]'); await p.waitForSelector('#auth', { state: 'hidden' });
  log('google user doc:', await p.evaluate(() => { const d = FB.__store.docs['users/' + Cloud.me.uid]; return d && d.name; }));
  // wrong password message
  await signOut(p); await p.fill('#auEmail', 'ana@x.cl'); await p.fill('#auPass', 'malmal'); await p.click('#auForm button[type="submit"]'); await p.waitForTimeout(100);
  log('bad pass:', await p.textContent('.auth-msg'));
  log('errors', errs); await b.close();
})();
