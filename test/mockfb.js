// In-memory stand-in for the Firebase SDK, for local tests only (never shipped).
// Mirrors firestore.rules so the app gets the same permission errors it would get live.
(function () {
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem("__fbstore") || "null"); } catch (e) { }
  const S = window.__FBSTORE = saved || { docs: {}, users: {}, seq: 1, cur: null };
  const persist = () => { try { sessionStorage.setItem("__fbstore", JSON.stringify(S)); } catch (e) { } };
  const J = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const err = (code, msg) => Object.assign(new Error(msg || code), { code });
  const auth = { currentUser: S.cur ? (Object.values(S.users).find(r => r.user.uid === S.cur) || {}).user || null : null, cbs: [] };
  const listeners = new Set();
  const segs = p => p.split("/");
  const parent = p => segs(p).slice(0, -1).join("/");

  // ---- rules ----
  const me = () => auth.currentUser && auth.currentUser.uid;
  const isCoachOf = uid => !!(me() && S.docs[`users/${uid}/coaches/${me()}`]);
  function canRead(path) {
    const s = segs(path);
    if (s[0] === "users") {
      const uid = s[1];
      if (s.length === 2 || s[2] === "sessions") return me() === uid || isCoachOf(uid);
      if (s[2] === "coaches" || s[2] === "athletes") return me() === uid || (s[3] && s[3] !== "x" ? me() === s[3] : false);
    }
    if (s[0] === "invites") return !!me();
    return false;
  }
  function canWrite(path, oldD, newD) {
    const s = segs(path), u = me();
    if (!u) return false;
    if (s[0] === "users") {
      const uid = s[1];
      if (s.length === 2) {
        if (!oldD || !newD) return u === uid;
        if (u === uid) return true;
        if (!isCoachOf(uid)) return false;
        const changedTop = Object.keys({ ...oldD, ...newD }).filter(k => JSON.stringify(oldD[k]) !== JSON.stringify(newD[k]));
        if (changedTop.some(k => k !== "profile")) return false;
        const op = oldD.profile || {}, np = newD.profile || {};
        return Object.keys({ ...op, ...np }).filter(k => JSON.stringify(op[k]) !== JSON.stringify(np[k])).every(k => ["phases", "restDays"].includes(k));
      }
      if (s[2] === "sessions") return u === uid || isCoachOf(uid);
      if (s[2] === "coaches") { if (!newD) return u === uid || u === s[3]; return !oldD && u === uid && s[3] !== uid; }
      if (s[2] === "athletes") { if (!newD) return u === uid || u === s[3];
        if (oldD || u !== s[3] || s[3] === uid || typeof newD.code !== "string") return false;
        const inv = S.docs["invites/" + newD.code]; return !!inv && inv.coachUid === uid; }
    }
    if (s[0] === "invites") { if (!newD) return !!oldD && oldD.coachUid === u; if (oldD) return false; return newD.coachUid === u; }
    return false;
  }

  // ---- refs ----
  const doc = (db, ...p) => ({ kind: "doc", path: p.join("/"), id: p[p.length - 1] });
  const collection = (db, ...p) => ({ kind: "col", path: p.join("/") });
  const where = (f, op, v) => ({ f, op, v });
  const query = (c, ...w) => ({ kind: "query", path: c.path, w });
  const match = (q, path, d) => parent(path) === q.path && (q.w || []).every(c => c.op === "==" ? d[c.f] === c.v : c.op === ">=" ? d[c.f] >= c.v : c.op === "<=" ? d[c.f] <= c.v : true);
  const dsnap = path => { const d = S.docs[path]; return { id: segs(path).pop(), exists: () => !!d, data: () => J(d), metadata: { fromCache: false } }; };
  const qsnap = q => { const docs = Object.keys(S.docs).filter(p => match(q, p, S.docs[p])).sort().map(p => ({ id: segs(p).pop(), data: () => J(S.docs[p]) })); return { docs, empty: !docs.length, metadata: { fromCache: false } }; };
  const readable = ref => ref.kind === "doc" ? canRead(ref.path) : (ref.path.startsWith("invites") ? (ref.w || []).some(c => c.f === "coachUid" && c.v === me()) : canRead(ref.path + "/x"));
  function fire(l) { if (!readable(l.ref)) { listeners.delete(l); if (l.err) l.err(err("permission-denied")); return; } l.cb(l.ref.kind === "doc" ? dsnap(l.ref.path) : qsnap(l.ref)); }
  function notify() { [...listeners].forEach(l => { try { fire(l); } catch (e) { console.error(e); } }); }
  const tick = () => new Promise(r => setTimeout(r, 5));
  window.__writes = [];
  function applyWrite(path, newD) {
    const oldD = S.docs[path] || null;
    if (!canWrite(path, oldD, newD)) { window.__writes.push("DENIED " + path); throw err("permission-denied", "write denied: " + path); }
    window.__writes.push((newD ? "W " : "D ") + path);
    if (newD) S.docs[path] = J(newD); else delete S.docs[path];
    persist();
  }
  function setPath(obj, dotted, val) { const ks = dotted.split("."); let o = obj; ks.slice(0, -1).forEach(k => { if (typeof o[k] !== "object" || o[k] === null) o[k] = {}; o = o[k]; }); o[ks[ks.length - 1]] = val; }
  function merged(path, patch, isUpdate) {
    const cur = S.docs[path]; if (isUpdate && !cur) throw err("not-found", "no doc " + path);
    const nd = J(cur || {}); Object.keys(patch).forEach(k => setPath(nd, k, J(patch[k]))); return nd;
  }
  async function getDoc(ref) { await tick(); if (!canRead(ref.path)) throw err("permission-denied"); return dsnap(ref.path); }
  async function getDocs(q) { await tick(); if (!readable(q)) throw err("permission-denied"); return qsnap(q); }
  async function setDoc(ref, data, opt) { await tick(); applyWrite(ref.path, opt && opt.merge ? merged(ref.path, data, false) : data); notify(); }
  async function updateDoc(ref, patch) { await tick(); applyWrite(ref.path, merged(ref.path, patch, true)); notify(); }
  async function deleteDoc(ref) { await tick(); applyWrite(ref.path, null); notify(); }
  function writeBatch() { const ops = []; return { set: (r, d) => ops.push([r.path, d]), delete: r => ops.push([r.path, null]), update: (r, p) => ops.push([r.path, () => merged(r.path, p, true)]),
    commit: async () => { await tick(); const backup = J(S.docs); try { ops.forEach(([p, d]) => applyWrite(p, typeof d === "function" ? d() : d)); } catch (e) { S.docs = backup; throw e; } notify(); } }; }
  function onSnapshot(ref, cb, errCb) { const l = { ref, cb, err: errCb }; listeners.add(l); setTimeout(() => { if (listeners.has(l)) fire(l); }, 5); return () => listeners.delete(l); }

  // ---- auth ----
  const emit = () => { S.cur = auth.currentUser ? auth.currentUser.uid : null; persist(); setTimeout(() => auth.cbs.forEach(f => f(auth.currentUser)), 5); };
  const mkUser = (email, name) => ({ uid: "u" + (S.seq++) + "_" + email.split("@")[0].replace(/\W/g, ""), email, displayName: name || null });
  async function createUserWithEmailAndPassword(a, email, pass) { await tick(); if (!/@/.test(email)) throw err("auth/invalid-email"); if ((pass || "").length < 6) throw err("auth/weak-password"); if (S.users[email]) throw err("auth/email-already-in-use");
    const u = mkUser(email); S.users[email] = { pass, user: u }; auth.currentUser = u; emit(); return { user: u }; }
  async function signInWithEmailAndPassword(a, email, pass) { await tick(); const r = S.users[email]; if (!r || r.pass !== pass) throw err("auth/invalid-credential"); auth.currentUser = r.user; emit(); return { user: r.user }; }
  async function signInWithPopup() { await tick(); const g = window.__googleUser || { email: "google.user@gmail.com", name: "Google User" }; let r = S.users[g.email]; if (!r) r = S.users[g.email] = { pass: null, user: mkUser(g.email, g.name) }; auth.currentUser = r.user; emit(); return { user: r.user }; }
  async function signOut() { await tick(); auth.currentUser = null; emit(); }
  window.FB = {
    initializeApp: () => ({}), getAuth: () => auth, onAuthStateChanged: (a, cb) => { auth.cbs.push(cb); setTimeout(() => cb(auth.currentUser), 5); return () => { }; },
    signInWithEmailAndPassword, createUserWithEmailAndPassword, signInWithPopup, signInWithRedirect: signInWithPopup, getRedirectResult: async () => null,
    GoogleAuthProvider: function () { }, signOut, sendPasswordResetEmail: async () => { }, updateProfile: async (u, p) => { Object.assign(u, p); },
    browserLocalPersistence: {}, setPersistence: async () => { },
    initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}), memoryLocalCache: () => ({}),
    doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, query, where, orderBy: () => ({}), limit: () => ({}), serverTimestamp: () => Date.now(), deleteField: () => null,
    __store: S, __auth: auth
  };
})();
