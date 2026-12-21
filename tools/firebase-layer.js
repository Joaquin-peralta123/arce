/* ---------- Firebase: accounts, data and coaching ---------- */
const FBCFG = {
  apiKey: "AIzaSyBmWL824sWMYeDVTgzszIDfJiZU-m9cHzU",
  authDomain: "arce-app-206f9.firebaseapp.com",
  projectId: "arce-app-206f9",
  storageBucket: "arce-app-206f9.firebasestorage.app",
  messagingSenderId: "636676199590",
  appId: "1:636676199590:web:75d0c8f11134838fb31067"
};
// On Firebase Hosting, sign in through the same site (Safari blocks the cross-site helper)
if (/\.(web\.app|firebaseapp\.com)$/.test(location.hostname)) FBCFG.authDomain = location.hostname;

const Cloud = { db: null, auth: null, me: null, uid: null, timers: {}, chains: {}, unsub: [], unsubMine: [], myProfile: null, meDoc: null, view: null, athletes: [], coaches: [], invites: [], stats: {}, statsBusy: {} };
const Auth = { mode: "in", consent: false, name: "", msg: "", busy: false, pendingCode: null };
const viewingOther = () => !!(Cloud.me && Cloud.uid && Cloud.uid !== Cloud.me.uid);
const COACH_FIELDS = ["phases", "restDays"]; // what a coach may change in an athlete's profile
const lsKey = () => LS_KEY + ":" + Cloud.uid;
const myName = () => (Cloud.meDoc && Cloud.meDoc.name) || (Cloud.me && (Cloud.me.name || (Cloud.me.email || "").split("@")[0])) || "Entrenador";
const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase() || "?";

function setSync(s, text) {
  App.sync = s;
  const el = $("#sync"); if (!el) return;
  el.dataset.s = s;
  el.querySelector("span").textContent = text || { local: "Guardado en este dispositivo", cloud: "Sincronizado en tu cuenta", wait: "Sincronizando…", error: "Sin conexión; se guarda al volver" }[s];
}
function fbErr(err) {
  const c = err && err.code;
  if (c === "permission-denied") { setSync("error", "Sin permiso para estos datos"); if (viewingOther()) { toast("Ya no tienes acceso a este alumno"); exitView(); } }
  else setSync("error");
}
function scheduleWrite(docId, getData) {
  saveLocal();
  if (!Cloud.db || !Cloud.uid) return;
  const uid = Cloud.uid, key = uid + "/" + docId;
  clearTimeout(Cloud.timers[key]);
  Cloud.timers[key] = setTimeout(() => {
    delete Cloud.timers[key];
    const F = FB, db = Cloud.db, data = getData();
    let op;
    if (docId === "profile") {
      const ref = F.doc(db, "users", uid);
      if (uid !== Cloud.me.uid) { // coach: only the block plan, plus the coach's own templates
        const patch = {}; COACH_FIELDS.forEach(k => { patch["profile." + k] = clone(data[k] || {}); });
        const mine = F.doc(db, "users", Cloud.me.uid);
        op = () => Promise.all([F.updateDoc(ref, patch), F.updateDoc(mine, { "profile.templates": clone(data.templates || []) })]);
        if (Cloud.myProfile) Cloud.myProfile.templates = clone(data.templates || []);
      } else op = () => F.updateDoc(ref, { profile: clone(data) }).catch(e => e && e.code === "not-found" ? F.setDoc(ref, { profile: clone(data) }, { merge: true }) : Promise.reject(e));
    } else {
      const ref = F.doc(db, "users", uid, "sessions", docId);
      op = () => data ? F.setDoc(ref, clone(data)) : F.deleteDoc(ref);
    }
    setSync("wait");
    Cloud.chains[key] = (Cloud.chains[key] || Promise.resolve()).then(op)
      .then(() => { if (!Object.keys(Cloud.timers).length) setSync("cloud"); })
      .catch(err => { if (err && err.code === "permission-denied") { toast("No tienes permiso para guardar ese cambio"); setSync("error", "Cambio no guardado"); } else setSync("error"); });
  }, 450);
}
function putSession(s) { App.sessions[s.id] = s; scheduleWrite(s.id, () => App.sessions[s.id] || null); }
function delSession(id) { delete App.sessions[id]; scheduleWrite(id, () => null); }
function saveProfile() { scheduleWrite("profile", () => App.profile); applyTheme(); }

// In an athlete's view, the coach keeps their own templates and look
function overlayMine() {
  const m = Cloud.myProfile || {};
  App.profile.templates = clone(m.templates || []);
  ["theme", "themeV2"].forEach(k => { if (m[k] != null) App.profile[k] = m[k]; });
}
function listen(uid, name) {
  Cloud.unsub.forEach(f => { try { f(); } catch (e) { } }); Cloud.unsub = [];
  const F = FB, db = Cloud.db, other = uid !== Cloud.me.uid;
  Cloud.uid = uid; Cloud.view = other ? { uid, name: name || "Alumno" } : null;
  App.sessions = {}; App.profile = defaultProfile(); loadLocal(); if (other) overlayMine();
  applyTheme(); render(); setSync("wait");
  Cloud.unsub.push(F.onSnapshot(F.collection(db, "users", uid, "sessions"), snap => {
    if (Cloud.uid !== uid) return;
    const sessions = {}; snap.docs.forEach(d => { sessions[d.id] = d.data(); });
    Object.keys(Cloud.timers).forEach(k => { const [u, id] = k.split("/"); if (u !== uid || id === "profile") return; if (App.sessions[id]) sessions[id] = App.sessions[id]; else delete sessions[id]; });
    if (typeof Live !== "undefined" && Live.s && sessions[Live.s.id]) sessions[Live.s.id] = Live.s;
    App.sessions = sessions; saveLocal(); if (!snap.metadata.fromCache && !Object.keys(Cloud.timers).length) setSync("cloud");
    render();
  }, fbErr));
  Cloud.unsub.push(F.onSnapshot(F.doc(db, "users", uid), snap => {
    if (Cloud.uid !== uid) return;
    const d = snap.data() || {};
    if (!Cloud.timers[uid + "/profile"]) App.profile = { ...defaultProfile(), ...clone(d.profile || {}) };
    if (other) { overlayMine(); Cloud.view.name = d.name || Cloud.view.name; }
    saveLocal(); applyTheme(); render();
  }, fbErr));
}
function startMine() {
  Cloud.unsubMine.forEach(f => { try { f(); } catch (e) { } }); Cloud.unsubMine = [];
  const F = FB, db = Cloud.db, me = Cloud.me.uid, rr = () => { if (["alumnos", "ajustes"].includes(App.route) || viewingOther()) render(); };
  Cloud.unsubMine.push(F.onSnapshot(F.doc(db, "users", me), snap => { const d = snap.data() || {}; Cloud.meDoc = d; Cloud.myProfile = clone(d.profile || {}); if (viewingOther()) { overlayMine(); applyTheme(); } rr(); }, () => { }));
  Cloud.unsubMine.push(F.onSnapshot(F.collection(db, "users", me, "athletes"), snap => { Cloud.athletes = snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name))); rr(); }, () => { }));
  Cloud.unsubMine.push(F.onSnapshot(F.collection(db, "users", me, "coaches"), snap => { Cloud.coaches = snap.docs.map(d => ({ uid: d.id, ...d.data() })); rr(); }, () => { }));
  Cloud.unsubMine.push(F.onSnapshot(F.query(F.collection(db, "invites"), F.where("coachUid", "==", me)), snap => { Cloud.invites = snap.docs.map(d => ({ code: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); rr(); }, () => { }));
}

/* ----- sign-in ----- */
async function initFirebase() {
  if (!window.FB) { Auth.msg = "No se pudo cargar la app. Revisa tu conexión y vuelve a abrirla."; showAuth(); return; }
  const F = FB, app = F.initializeApp(FBCFG);
  Cloud.auth = F.getAuth(app);
  try { Cloud.db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch (e) { Cloud.db = F.initializeFirestore(app, { localCache: F.memoryLocalCache() }); }
  F.getRedirectResult(Cloud.auth).catch(e => { Auth.msg = authErr(e); showAuth(); });
  F.onAuthStateChanged(Cloud.auth, user => { if (user) onSignedIn(user); else onSignedOut(); });
}
async function onSignedIn(user) {
  const F = FB, ref = F.doc(Cloud.db, "users", user.uid);
  Cloud.me = { uid: user.uid, email: user.email || "", name: user.displayName || Auth.name || "" };
  let snap = null; try { snap = await F.getDoc(ref); } catch (e) { snap = null; }
  if (snap && !snap.exists()) {
    if (!Auth.consent) { Auth.mode = "consent"; showAuth(); return; }
    const name = (Auth.name || user.displayName || (user.email || "").split("@")[0]).trim();
    try { await F.setDoc(ref, { name, email: user.email || "", createdAt: Date.now(), consentAt: Date.now(), profile: clone(defaultProfile()) }); }
    catch (e) { Auth.msg = "No se pudo crear tu cuenta. Revisa tu conexión e inténtalo de nuevo."; Auth.mode = "in"; showAuth(); return; }
  }
  Auth.busy = false; Auth.msg = ""; hideAuth();
  startMine(); listen(user.uid);
  if (Auth.pendingCode) { const c = Auth.pendingCode; Auth.pendingCode = null; setTimeout(() => redeem(c), 600); }
}
function onSignedOut() {
  [...Cloud.unsub, ...Cloud.unsubMine].forEach(f => { try { f(); } catch (e) { } }); Cloud.unsub = []; Cloud.unsubMine = [];
  Cloud.me = null; Cloud.uid = null; Cloud.view = null; Cloud.athletes = []; Cloud.coaches = []; Cloud.invites = []; Cloud.stats = {};
  App.sessions = {}; App.profile = defaultProfile(); applyTheme();
  Auth.mode = "in"; Auth.consent = false; Auth.name = "";
  Auth.busy = false; showAuth(); view.innerHTML = "";
}
function authErr(e) {
  const c = (e && e.code) || "";
  return ({ "auth/invalid-credential": "Correo o contraseña incorrectos.", "auth/wrong-password": "Correo o contraseña incorrectos.", "auth/user-not-found": "No hay una cuenta con ese correo. Usa «Crear cuenta».",
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo. Entra desde «Entrar».", "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.", "auth/invalid-email": "Ese correo no es válido.",
    "auth/missing-password": "Escribe tu contraseña.", "auth/network-request-failed": "Sin conexión a internet.", "auth/too-many-requests": "Demasiados intentos. Espera unos minutos.",
    "auth/popup-closed-by-user": "", "auth/cancelled-popup-request": "", "auth/unauthorized-domain": "Este sitio aún no está autorizado para iniciar sesión con Google." })[c] ?? `No se pudo iniciar sesión (${c || "error"}).`;
}
function showAuth() {
  const el = $("#auth"), keep = { e: ($("#auEmail") || {}).value, p: ($("#auPass") || {}).value, n: ($("#auName") || {}).value };
  el.hidden = false; document.body.classList.add("authing");
  const up = Auth.mode === "up", consent = Auth.mode === "consent";
  const logo = `<svg width="64" height="64" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="23" fill="#0B0D10"/>${APP_ICON_INNER}</svg>`;
  const consentTxt = `Acepto que Arce guarde mis entrenamientos, medidas y peso para mostrarme mi progreso, y que solo los vean los entrenadores que yo vincule. Puedo desvincularlos o borrar mis datos cuando quiera.`;
  el.innerHTML = `<div class="auth-in">
    <div class="auth-brand">${logo}<div><b>arce<span style="color:var(--primary)">.</span></b><small>Apunta · Revisa · Corrige · Evoluciona</small></div></div>
    ${consent ? `<h1 class="auth-h">Un paso más</h1><p class="sub" style="margin:0">Es la primera vez que entras con ${esc((Cloud.auth && Cloud.auth.currentUser && Cloud.auth.currentUser.email) || "esta cuenta")}.</p>
      <label class="auth-ck"><input type="checkbox" id="auConsent"> <span>${consentTxt}</span></label>
      <button class="btn pri" data-act="au-consent">Crear mi cuenta</button><button class="btn ghost" data-act="au-out">Salir</button>` : `
    <div class="seg" role="group" aria-label="Acceso"><button data-act="au-mode" data-v="in" aria-pressed="${!up}">Entrar</button><button data-act="au-mode" data-v="up" aria-pressed="${up}">Crear cuenta</button></div>
    <form id="auForm" class="stack" novalidate>
      ${up ? `<label class="f">Tu nombre<input class="in" id="auName" autocomplete="name" value="${esc(Auth.name)}" placeholder="Como te verán tus entrenadores y alumnos"></label>` : ""}
      <label class="f">Correo<input class="in" id="auEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="off"></label>
      <label class="f">Contraseña<input class="in" id="auPass" type="password" autocomplete="${up ? "new-password" : "current-password"}" placeholder="${up ? "Mínimo 6 caracteres" : ""}"></label>
      ${up ? `<label class="auth-ck"><input type="checkbox" id="auConsent" ${Auth.consent ? "checked" : ""}> <span>${consentTxt}</span></label>` : ""}
      <button class="btn pri" type="submit" ${Auth.busy ? "disabled" : ""}>${Auth.busy ? "Un momento…" : up ? "Crear cuenta" : "Entrar"}</button>
    </form>
    <div class="auth-or"><span>o</span></div>
    <button class="btn" data-act="au-google" ${Auth.busy ? "disabled" : ""}>Continuar con Google</button>
    ${up ? "" : `<button class="linkbtn" data-act="au-forgot">¿Olvidaste tu contraseña?</button>`}
    ${Auth.pendingCode ? `<p class="auth-note">Tienes una invitación de entrenador (código <b>${esc(Auth.pendingCode)}</b>). Entra o crea tu cuenta y se aplicará sola.</p>` : ""}`}
    <p class="auth-msg" role="alert">${esc(Auth.msg)}</p>
  </div>`;
  if (keep.e && $("#auEmail")) $("#auEmail").value = keep.e;
  if (keep.p && $("#auPass")) $("#auPass").value = keep.p;
  if (keep.n && $("#auName")) $("#auName").value = keep.n;
  const f = $("#auForm"); if (f) f.addEventListener("submit", e => { e.preventDefault(); authSubmit(); });
}
function hideAuth() { const el = $("#auth"); el.hidden = true; el.innerHTML = ""; document.body.classList.remove("authing"); }
async function authSubmit() {
  const F = FB, up = Auth.mode === "up", email = ($("#auEmail").value || "").trim(), pass = $("#auPass").value || "";
  if (up) { Auth.name = ($("#auName").value || "").trim(); Auth.consent = $("#auConsent").checked;
    if (!Auth.name) { Auth.msg = "Escribe tu nombre."; showAuth(); return; }
    if (!Auth.consent) { Auth.msg = "Para crear tu cuenta, acepta cómo se usan tus datos."; showAuth(); return; } }
  Auth.busy = true; Auth.msg = ""; showAuth();
  try {
    if (up) { const cr = await F.createUserWithEmailAndPassword(Cloud.auth, email, pass); try { await F.updateProfile(cr.user, { displayName: Auth.name }); } catch (e) { } }
    else await F.signInWithEmailAndPassword(Cloud.auth, email, pass);
  } catch (e) { Auth.busy = false; Auth.msg = authErr(e); showAuth(); }
}
async function authGoogle() {
  const F = FB, prov = new F.GoogleAuthProvider();
  if (Auth.mode === "up") { const c = $("#auConsent"); Auth.consent = !!(c && c.checked); const n = $("#auName"); Auth.name = n ? n.value.trim() : ""; }
  Auth.msg = ""; Auth.busy = true; showAuth();
  const standalone = window.navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  try { if (standalone) await F.signInWithRedirect(Cloud.auth, prov); else await F.signInWithPopup(Cloud.auth, prov); }
  catch (e) {
    if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"].includes(e && e.code)) { try { await F.signInWithRedirect(Cloud.auth, prov); return; } catch (e2) { e = e2; } }
    Auth.busy = false; Auth.msg = authErr(e); showAuth();
  }
}
const AUTH_ACT = {
  "au-mode": a => { Auth.mode = a.dataset.v; Auth.msg = ""; showAuth(); },
  "au-google": () => authGoogle(),
  "au-forgot": async () => { const email = (($("#auEmail") || {}).value || "").trim(); if (!email) { Auth.msg = "Escribe tu correo arriba y vuelve a tocar «¿Olvidaste tu contraseña?»."; showAuth(); return; }
    try { await FB.sendPasswordResetEmail(Cloud.auth, email); Auth.msg = "Te enviamos un correo para crear una contraseña nueva. Revisa también spam."; } catch (e) { Auth.msg = authErr(e); } showAuth(); },
  "au-consent": () => { if (!$("#auConsent").checked) { Auth.msg = "Para continuar, acepta cómo se usan tus datos."; showAuth(); return; } Auth.consent = true; Auth.mode = "in"; const u = Cloud.auth.currentUser; if (u) onSignedIn(u); },
  "au-out": () => { Auth.mode = "in"; Auth.consent = false; FB.signOut(Cloud.auth); },
  "ac-out": () => askConfirm("Cerrar sesión", "Tus datos quedan guardados en tu cuenta. Para volver, entra con el mismo correo.", "Cerrar sesión", () => { if (typeof Live !== "undefined" && Live.s) { toast("Termina o cierra el entrenamiento en curso primero"); return; } Auth.mode = "in"; Auth.consent = false; FB.signOut(Cloud.auth); }),
  "ac-name": async () => { const n = ($("#acName").value || "").trim(); if (!n) return; try { await FB.updateDoc(FB.doc(Cloud.db, "users", Cloud.me.uid), { name: n }); toast("Nombre guardado"); } catch (e) { toast("No se pudo guardar el nombre"); } },
  "ac-redeem": () => { const c = ($("#acCode").value || "").trim(); if (c) redeem(c); else toast("Escribe el código que te dio tu entrenador"); },
  "co-unlink": a => { const c = Cloud.coaches.find(x => x.uid === a.dataset.uid); if (!c) return;
    askConfirm("Desvincular entrenador", `${c.name || "Tu entrenador"} dejará de ver tus entrenamientos y de planificar en tu calendario. Las sesiones que ya te planificó se mantienen.`, "Desvincular", async () => {
      const F = FB, b = F.writeBatch(Cloud.db); b.delete(F.doc(Cloud.db, "users", Cloud.me.uid, "coaches", c.uid)); b.delete(F.doc(Cloud.db, "users", c.uid, "athletes", Cloud.me.uid));
      try { await b.commit(); toast("Entrenador desvinculado"); } catch (e) { toast("No se pudo desvincular"); } }); },
  "ath-invite": () => openInvite(),
  "ath-newcode": async () => { await newInvite(); openInvite(); },
  "ath-delcode": a => askConfirm("Desactivar código", `El código ${a.dataset.code} dejará de funcionar. Tus alumnos actuales siguen vinculados.`, "Desactivar", async () => {
      try { await FB.deleteDoc(FB.doc(Cloud.db, "invites", a.dataset.code)); toast("Código desactivado"); } catch (e) { toast("No se pudo desactivar"); } }),
  "ath-view": a => { const at = Cloud.athletes.find(x => x.uid === a.dataset.uid); if (!at) return; if (typeof Live !== "undefined" && Live.s) { toast("Termina el entrenamiento en curso primero"); return; } listen(at.uid, at.name); go("calendario"); toast(`Viendo a ${at.name || "tu alumno"}`); },
  "ath-exit": () => exitView(),
  "ath-remove": a => { const at = Cloud.athletes.find(x => x.uid === a.dataset.uid); if (!at) return;
    askConfirm("Quitar alumno", `Dejarás de ver los entrenamientos de ${at.name || "este alumno"}. Sus datos y las sesiones que le planificaste se quedan en su cuenta.`, "Quitar", async () => {
      const F = FB, b = F.writeBatch(Cloud.db); b.delete(F.doc(Cloud.db, "users", Cloud.me.uid, "athletes", at.uid)); b.delete(F.doc(Cloud.db, "users", at.uid, "coaches", Cloud.me.uid));
      try { await b.commit(); if (Cloud.uid === at.uid) exitView(); toast("Alumno quitado"); } catch (e) { toast("No se pudo quitar"); } }); },
  "inv-copy": async () => { const t = inviteText(App.inviteCode); let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch (e) { } toast(ok ? "Invitación copiada" : "No se pudo copiar"); },
  "inv-share": async () => { try { await navigator.share({ text: inviteText(App.inviteCode) }); } catch (e) { } }
};
function exitView() { if (!Cloud.me) return; listen(Cloud.me.uid); go("alumnos"); }

/* ----- invitations ----- */
function readInviteHash() {
  const m = location.hash.match(/codigo=([A-Za-z0-9]{4,12})/);
  if (!m) return false;
  Auth.pendingCode = m[1].toUpperCase(); history.replaceState(null, "", location.pathname + location.search + "#hoy");
  return true;
}
addEventListener("hashchange", () => { if (!readInviteHash()) return;
  if (Cloud.me) { const c = Auth.pendingCode; Auth.pendingCode = null; redeem(c); } else showAuth(); });
const inviteLink = code => `${location.origin}${location.pathname}#codigo=${code}`;
const inviteText = code => `Te invito a entrenar conmigo en Arce: ahí te planifico las rutinas y sigo tu progreso.\n\n1. Abre este enlace y crea tu cuenta (es gratis): ${inviteLink(code)}\n2. Si te lo pide, usa el código *${code}*`;
async function newInvite() {
  const F = FB, AL = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let t = 0; t < 5; t++) {
    const code = Array.from({ length: 6 }, () => AL[Math.floor(Math.random() * AL.length)]).join("");
    try { await F.setDoc(F.doc(Cloud.db, "invites", code), { coachUid: Cloud.me.uid, coachName: myName(), createdAt: Date.now() }); return code; }
    catch (e) { if (!(e && e.code === "permission-denied")) { toast("No se pudo crear el código. Revisa tu conexión."); return null; } }
  }
  return null;
}
async function openInvite() {
  let code = Cloud.invites[0] && Cloud.invites[0].code;
  if (!code) { code = await newInvite(); if (!code) return; }
  App.inviteCode = code;
  const canNative = !!navigator.share, txt = inviteText(code);
  sheet.innerHTML = `<div class="sheet-in" role="dialog" aria-modal="true" aria-label="Invitar alumno"><div class="sheet-h"><h2 style="flex:1">Invitar alumno</h2><button class="iconbtn" data-act="ed-close" aria-label="Cerrar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="sheet-b">
      <p class="sub" style="margin:0">Envíale este enlace. Al crear su cuenta queda vinculado contigo y podrás ver su calendario y progreso, y planificarle sesiones.</p>
      <div class="invcode" aria-label="Código de invitación">${esc(code)}</div>
      <textarea class="in shtxt" readonly rows="6" aria-label="Texto de la invitación">${esc(txt)}</textarea>
      <p class="muted" style="font-size:13px;margin:0">El mismo código sirve para varios alumnos. Puedes desactivarlo en Alumnos cuando quieras.</p>
    </div>
    <div class="sheet-f">${canNative ? `<button class="btn pri" data-act="inv-share">Compartir…</button>` : ""}
      <a class="btn${canNative ? "" : " pri"}" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">WhatsApp</a>
      <button class="btn" data-act="inv-copy">Copiar</button></div></div>`;
  sheet.hidden = false; document.body.style.overflow = "hidden";
}
async function redeem(raw) {
  if (!Cloud.me) { Auth.pendingCode = raw; return; }
  const F = FB, code = String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  let inv = null; try { const snap = await F.getDoc(F.doc(Cloud.db, "invites", code)); inv = snap.exists() ? snap.data() : null; } catch (e) { toast("No se pudo revisar el código. Revisa tu conexión."); return; }
  if (!inv) { toast("Ese código no existe o fue desactivado"); return; }
  if (inv.coachUid === Cloud.me.uid) { toast("Ese es tu propio código de entrenador"); return; }
  if (Cloud.coaches.some(c => c.uid === inv.coachUid)) { toast(`${inv.coachName || "Ese entrenador"} ya es tu entrenador`); return; }
  askConfirm(`Entrenar con ${inv.coachName || "este entrenador"}`, `${inv.coachName || "Tu entrenador"} podrá ver tus entrenamientos, medidas y progreso, y planificar sesiones y bloques en tu calendario. Tus ajustes siguen siendo solo tuyos, y puedes desvincularlo cuando quieras en Ajustes.`, "Aceptar", async () => {
    const b = F.writeBatch(Cloud.db), now = Date.now();
    b.set(F.doc(Cloud.db, "users", Cloud.me.uid, "coaches", inv.coachUid), { name: inv.coachName || "Entrenador", since: now, code });
    b.set(F.doc(Cloud.db, "users", inv.coachUid, "athletes", Cloud.me.uid), { name: myName(), email: Cloud.me.email || "", since: now, code });
    try { await b.commit(); toast(`Listo: ${inv.coachName || "tu entrenador"} ya puede acompañarte`); const c = $("#acCode"); if (c) c.value = ""; } catch (e) { toast("No se pudo vincular. Pide un código nuevo a tu entrenador."); }
  });
}

/* ----- coach pages ----- */
function coachBar() {
  if (!viewingOther()) return "";
  return `<div class="coachbar" role="status"><span class="avatar sm">${esc(initials(Cloud.view.name))}</span><span>Estás viendo a <b>${esc(Cloud.view.name)}</b> como entrenador</span><button class="btn small" data-act="ath-exit">Volver a mi cuenta</button></div>`;
}
function coachSettings(alumnos) {
  return `<div class="head"><div><h1>${alumnos ? "Alumnos" : "Ajustes"}</h1></div></div>
  <section class="panel stack" style="max-width:560px"><p style="margin:0">${alumnos ? `Estás dentro de la cuenta de <b>${esc(Cloud.view.name)}</b>.` : `Los ajustes son de <b>${esc(Cloud.view.name)}</b> y solo los cambia esa persona.`} Como entrenador puedes planificar sus sesiones en Calendario, marcar sus fases y días de descanso, y ver su Progreso.</p>
  <button class="btn pri" data-act="ath-exit" style="align-self:flex-start">Volver a mi cuenta</button></section>`;
}
async function loadStats(uid) {
  if (Cloud.statsBusy[uid]) return; Cloud.statsBusy[uid] = true;
  try {
    const F = FB, ws = weekStart(today()), from = addDays(ws, -27);
    const snap = await F.getDocs(F.query(F.collection(Cloud.db, "users", uid, "sessions"), F.where("date", ">=", from)));
    const ss = snap.docs.map(d => d.data()).filter(s => s.status !== "skipped");
    const wk = ss.filter(s => s.date >= ws && s.date <= addDays(ws, 6) && !s.optional), wDone = wk.filter(s => s.status === "done").length;
    const last = ss.filter(s => s.status === "done").sort((a, b) => b.date.localeCompare(a.date))[0];
    const missed = ss.filter(s => s.status === "planned" && s.date < today() && !s.optional).length;
    const nextP = ss.filter(s => s.status === "planned" && s.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0];
    Cloud.stats[uid] = { wk: wk.length, wDone, last, missed, nextP };
  } catch (e) { Cloud.stats[uid] = { err: true }; }
  Cloud.statsBusy[uid] = false; if (App.route === "alumnos" && !viewingOther()) render();
}
function renderAlumnos() {
  const list = Cloud.athletes;
  list.forEach(a => { if (!Cloud.stats[a.uid] && !Cloud.statsBusy[a.uid]) loadStats(a.uid); });
  const card = a => { const st = Cloud.stats[a.uid];
    const info = !st ? `<p class="muted" style="margin:0">Cargando…</p>` : st.err ? `<p class="muted" style="margin:0">No se pudo cargar su resumen.</p>` : `
      <div class="ath-kpis"><div><b>${st.wDone}<span class="muted"> de ${st.wk}</span></b><small>Sesiones esta semana</small></div><div><b>${st.missed}</b><small>Sin registrar (4 sem)</small></div></div>
      <p class="muted" style="margin:0;font-size:14px">${st.last ? `Última: ${esc(st.last.title || SPORTS[st.last.sport] || "Sesión")}, ${esc(fmtShort(st.last.date))}` : "Aún no registra entrenamientos"}${st.nextP ? ` · Próxima: ${esc(fmtShort(st.nextP.date))}` : " · Sin sesiones planificadas"}</p>`;
    return `<section class="panel stack ath"><div class="row" style="gap:12px;align-items:center"><span class="avatar">${esc(initials(a.name))}</span><div style="flex:1;min-width:0"><h3 style="margin:0">${esc(a.name || "Alumno")}</h3><div class="muted" style="font-size:13px;overflow:hidden;text-overflow:ellipsis">${esc(a.email || "")}</div></div></div>
      ${info}
      <div class="row"><button class="btn pri" data-act="ath-view" data-uid="${esc(a.uid)}">Ver y planificar</button><span class="spacer"></span><button class="btn ghost small" data-act="ath-remove" data-uid="${esc(a.uid)}">Quitar</button></div></section>`; };
  return `<div class="head"><div><h1>Alumnos</h1><p class="sub">Planifica y sigue a las personas que entrenas.</p></div><button class="btn pri" data-act="ath-invite">Invitar alumno</button></div>
  ${list.length ? `<div class="grid g2">${list.map(card).join("")}</div>` : `<section class="panel stack" style="max-width:640px"><h3 style="margin:0">Aún no tienes alumnos</h3>
    <ol class="steps-ol"><li>Toca <b>Invitar alumno</b> y envíale el enlace por WhatsApp.</li><li>Tu alumno crea su cuenta gratis desde ese enlace y acepta.</li><li>Aparece aquí: entras con <b>Ver y planificar</b> y usas el calendario, las rutinas y la progresión como en tu propia cuenta.</li></ol>
    <button class="btn pri" data-act="ath-invite" style="align-self:flex-start">Invitar alumno</button></section>`}
  ${Cloud.invites.length ? `<section class="panel stack" style="margin-top:16px;max-width:640px"><h3 style="margin:0">Tus códigos de invitación</h3>
    ${Cloud.invites.map(i => `<div class="row"><b class="invmini">${esc(i.code)}</b><span class="muted" style="font-size:13px;flex:1">Creado el ${esc(fmtShort(new Date(i.createdAt || Date.now()).toISOString().slice(0, 10)))}</span><button class="btn small ghost" data-act="ath-delcode" data-code="${esc(i.code)}">Desactivar</button></div>`).join("")}
    <button class="btn small" data-act="ath-newcode" style="align-self:flex-start">Crear otro código</button></section>` : ""}`;
}
function accountPanel() {
  if (!Cloud.me) return "";
  const cs = Cloud.coaches;
  return `<section class="panel stack"><h3>Tu cuenta</h3>
    <div class="row" style="gap:12px;align-items:center"><span class="avatar">${esc(initials(myName()))}</span><div style="min-width:0"><b>${esc(myName())}</b><div class="muted" style="font-size:13px;overflow:hidden;text-overflow:ellipsis">${esc(Cloud.me.email)}</div></div></div>
    <div class="row" style="align-items:flex-end"><label class="f" style="flex:1">Tu nombre<input class="in" id="acName" value="${esc(myName())}" autocomplete="name"></label><button class="btn" data-act="ac-name">Guardar</button></div>
    <h3 style="margin-top:6px">Mis entrenadores</h3>
    ${cs.length ? cs.map(c => `<div class="row" style="align-items:center"><span class="avatar sm">${esc(initials(c.name))}</span><span style="flex:1;min-width:0">${esc(c.name || "Entrenador")}<span class="muted" style="font-size:13px"> · desde ${esc(fmtShort(new Date(c.since || Date.now()).toISOString().slice(0, 10)))}</span></span><button class="btn small ghost" data-act="co-unlink" data-uid="${esc(c.uid)}">Desvincular</button></div>`).join("") : `<p class="muted" style="margin:0;font-size:14px">No tienes entrenadores vinculados. Si alguien te entrena, pídele su código.</p>`}
    <div class="row" style="align-items:flex-end"><label class="f" style="flex:1">Código de un entrenador<input class="in" id="acCode" placeholder="Ej: K7M2QX" autocapitalize="characters" autocomplete="off"></label><button class="btn" data-act="ac-redeem">Vincular</button></div>
    <button class="btn ghost" data-act="ac-out" style="align-self:flex-start">Cerrar sesión</button></section>`;
}
// Icon artwork (same as the app icon), used on the sign-in screen
const APP_ICON_INNER = APP_ICON_SVG.replace(/^.*?<g[^>]*>/, "").replace(/<\/g><\/svg>$/, "");
