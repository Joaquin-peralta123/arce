# Builds the Firebase web version of Arce from the Claude-artifact version.
import re, sys
SRC = "/home/claude/arce/index.html"
OUT = "/home/claude/arce-web/public/index.html"
s = open(SRC, encoding="utf-8").read()
def rep(o, n, c=1):
    global s
    k = s.count(o)
    if k != c: sys.exit(f"{k} matches (expected {c}) for: {o[:90]}")
    s = s.replace(o, n)
def cut(start, end):  # replace region [start, end) by marker
    global s
    a = s.index(start); b = s.index(end, a)
    return a, b

# ---------- head ----------
rep(re.search(r'<meta name="claude:search"[^>]*>\n', s).group(0), '')
rep('<link rel="apple-touch-icon" href="icon-180.png">', '<link rel="apple-touch-icon" href="icon-180.png">\n<link rel="manifest" href="manifest.webmanifest">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">')

# ---------- storage keyed per account ----------
rep('''    const raw = localStorage.getItem(LS_KEY);''', '''    if (!Cloud.uid) return;
    const raw = localStorage.getItem(lsKey());''')
rep('''function saveLocal() { try { localStorage.setItem(LS_KEY, JSON.stringify({ sessions: App.sessions, profile: App.profile })); } catch (e) { } }''',
    '''function saveLocal() { if (!Cloud.uid) return; try { localStorage.setItem(lsKey(), JSON.stringify({ sessions: App.sessions, profile: App.profile })); } catch (e) { } }''')

# ---------- Firebase layer replaces the Claude db sync + desktop install ----------
a, b = cut('const Cloud = { db: null, uid: null, timers: {}, chains: {}, first: true, loadTimer: null };', '/* ---------- Domain helpers ---------- */')
icon_line = re.search(r"const APP_ICON_SVG = .*\n", s[a:b]).group(0)
s = s[:a] + icon_line + open("/home/claude/arce-web/tools/firebase-layer.js", encoding="utf-8").read() + "\n" + s[b:]

# ---------- nav: Alumnos ----------
rep('''Rutinas</button>
    <button class="navbtn" data-act="go" data-r="ajustes">''', '''Rutinas</button>
    <button class="navbtn" data-act="go" data-r="alumnos"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.7 2.5 3 5.2"/></svg>Alumnos</button>
    <button class="navbtn" data-act="go" data-r="ajustes">''')
rep('''      <button class="btn small" id="installBtn" data-act="install" hidden>Instalar en el computador</button>\n''', '')
rep('''<div id="toast" role="status" aria-live="polite"></div>''', '''<div id="toast" role="status" aria-live="polite"></div>
<div class="auth" id="auth"><div class="auth-in"><p class="muted">Cargando…</p></div></div>''')

# ---------- router ----------
rep('''  const r = { hoy: renderHoy, calendario: renderCal, biblioteca: renderLib, progreso: renderProg, ajustes: renderSettings }[App.route] || renderHoy;
  view.innerHTML = r();''', '''  const r = { hoy: renderHoy, calendario: renderCal, biblioteca: renderLib, progreso: renderProg, alumnos: renderAlumnos, ajustes: renderSettings }[App.route] || renderHoy;
  view.innerHTML = coachBar() + (viewingOther() && App.route === "ajustes" ? coachSettings() : viewingOther() && App.route === "alumnos" ? coachSettings(true) : r());''')
rep('''App.route = ["hoy", "calendario", "biblioteca", "progreso", "ajustes"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "hoy";
render();
initCloud(); initDesktop();''', '''readInviteHash();
App.route = ["hoy", "calendario", "biblioteca", "progreso", "alumnos", "ajustes"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "hoy";
initFirebase();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => { });''')

# ---------- settings: account + coaches at the top, no desktop install ----------
rep('''  return `<div class="head"><div><h1>Ajustes</h1></div></div>
  <div class="grid g2">''', '''  return `<div class="head"><div><h1>Ajustes</h1></div></div>
  <div class="grid g2">
    ${accountPanel()}''')
rep('''      ${App.desktop ? `<button class="btn" data-act="install">Instalar como app en el computador</button>` : ""}\n''', '')
rep('''  install: async () => { if (!App.desktop) return; try { const r = await App.desktop.install.request(); if (r === "installed") toast("Instalando la app de escritorio"); } catch (e) { toast("No se pudo instalar desde aquí"); } }''',
    '''  ...AUTH_ACT''')

# ---------- export: real file download ----------
rep('''    try { const dl = window.claude && await window.claude.use("downloads"); if (dl) { await dl.save({ filename, data }); toast("Copia exportada"); return; } } catch (e) { if (e && e.code === "declined") return; }''',
    '''    try { const url = URL.createObjectURL(new Blob([data], { type: "application/json" })), a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); toast("Copia descargada"); return; } catch (e) { }''')
# wipe also must not erase another person's data from coach view
rep('''  wipe: () => askConfirm(''', '''  wipe: () => viewingOther() ? toast("Solo puedes borrar tus propios datos") : askConfirm(''')

# ---------- CSS ----------
rep('</style>\n</head>', open("/home/claude/arce-web/tools/web.css", encoding="utf-8").read() + '</style>\n</head>', 1)
# Firebase SDK before the app script
rep('''<div class="auth" id="auth">''', '''<script src="fb.js"></script>\n<div class="auth" id="auth">''')
open(OUT, "w", encoding="utf-8").write(s)
print("built", len(s))
