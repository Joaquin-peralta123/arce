const fs = require('fs');
const MOCK = fs.readFileSync('/home/claude/arce-web/test/mockfb.js', 'utf8');
const URL = 'file:///home/claude/arce-web/public/index.html';
async function prep(p) { await p.route(/fonts\./, r => r.abort()); await p.route(/fb\.js$/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK })); }
async function signUp(p, name, email, pass = 'secreto123') {
  await p.waitForSelector('#auth:not([hidden]) [data-act="au-mode"]');
  await p.click('[data-act="au-mode"][data-v="up"]');
  await p.fill('#auName', name); await p.fill('#auEmail', email); await p.fill('#auPass', pass); await p.check('#auConsent');
  await p.click('#auForm button[type="submit"]');
  await p.waitForSelector('#auth', { state: 'hidden' });
}
async function signIn(p, email, pass = 'secreto123') {
  await p.waitForSelector('#auth:not([hidden]) #auEmail');
  await p.fill('#auEmail', email); await p.fill('#auPass', pass); await p.click('#auForm button[type="submit"]');
  await p.waitForSelector('#auth', { state: 'hidden' });
}
async function signOut(p) { await p.evaluate(() => FB.signOut(Cloud.auth)); await p.waitForSelector('#auth:not([hidden]) #auEmail'); }
module.exports = { prep, signUp, signIn, signOut, URL, MOCK };
