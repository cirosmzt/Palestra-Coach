import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCyg0YlTRTESsy6uA74TbO2dyS27AMxdyY",
  authDomain: "full-body-coach.firebaseapp.com",
  projectId: "full-body-coach",
  storageBucket: "full-body-coach.firebasestorage.app",
  messagingSenderId: "165460639494",
  appId: "1:165460639494:web:bb603c6f9ae957c52b2887"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Ogni dato ha l'ora dell'ultima modifica: tra PC e telefono vince la piu recente.
const META = "fbcsync_meta_v2";
const BACKUP = "fbcsync_backup_v2";
// Restano su ogni singolo dispositivo: timer e indicatori interni.
const SELECTION = "fbc_last_selection_v1";
const isData = (k) => !!k && k.startsWith("fbc_") && !k.startsWith("fbc_restore_") &&
  k !== "fbc_active_timer_v1";

let meta = null;
try { meta = JSON.parse(localStorage.getItem(META)); } catch {}
const firstRun = !meta;
if (firstRun) {
  meta = {};
  const copy = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (isData(k)) {
      copy[k] = localStorage.getItem(k);
      meta[k] = { v: copy[k], t: 0 };
    }
  }
  try { localStorage.setItem(BACKUP, JSON.stringify(copy)); } catch {}
}
// Settimana e scheda aperte: alla prima volta non devono scavalcare il cloud.
if (!meta[SELECTION]) {
  const v = localStorage.getItem(SELECTION);
  if (v !== null) meta[SELECTION] = { v, t: 0 };
}
const saveMeta = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch {} };
saveMeta();

// Trova cosa e cambiato su questo dispositivo dall'ultimo controllo.
function scan() {
  const changed = {};
  const seen = new Set();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!isData(k)) continue;
    seen.add(k);
    const v = localStorage.getItem(k);
    if (!meta[k] || meta[k].v !== v) {
      meta[k] = changed[k] = { v, t: Math.max(Date.now(), (meta[k]?.t || 0) + 1) };
    }
  }
  for (const k in meta) {
    if (meta[k].v !== null && !seen.has(k)) {
      meta[k] = changed[k] = { v: null, t: Math.max(Date.now(), meta[k].t + 1) };
    }
  }
  if (Object.keys(changed).length) saveMeta();
  return changed;
}

let ref = null;
let unsubscribe = null;
let ready = false;
let needsRender = false;
let statusEl = null;
const setStatus = (t) => { if (statusEl) statusEl.textContent = t; };
const hhmm = () => new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

async function push(entries) {
  if (!ref || !Object.keys(entries).length) return;
  if (!navigator.onLine) setStatus("Senza rete: salvato qui");
  else setStatus("Salvo...");
  try {
    await setDoc(ref, { kv: entries, updatedAt: serverTimestamp() }, { merge: true });
    setStatus("Sincronizzato ✓ " + hhmm());
  } catch (e) {
    setStatus("Errore sync: " + (e?.code || "rete"));
  }
}

function reconcile(cloud) {
  scan();
  const toPush = {};
  for (const k of new Set([...Object.keys(meta), ...Object.keys(cloud)])) {
    if (!isData(k)) continue;
    const c = cloud[k];
    const l = meta[k];
    if (c && (!l || c.t > l.t || (c.t === l.t && c.v !== l.v))) {
      if (c.v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, c.v);
      if (!l || l.v !== c.v) needsRender = true;
      meta[k] = { v: c.v, t: c.t };
      if (k === SELECTION) showSelection(c.v);
    } else if (l && (!c || l.t > c.t)) {
      toPush[k] = l;
    }
  }
  saveMeta();
  ready = true;
  if (Object.keys(toPush).length) push(toPush);
  else setStatus("Sincronizzato ✓ " + hhmm());
  redraw();
}

function showSelection(raw) {
  try {
    const s = JSON.parse(raw);
    document.getElementById("week").value = s.week;
    document.getElementById("day").value = s.day;
    needsRender = true;
  } catch {}
}

// Ridisegna la scheda, ma non mentre stai scrivendo in una casella.
function redraw() {
  if (!needsRender) return;
  if (document.activeElement?.matches("input,textarea")) return;
  needsRender = false;
  const y = window.scrollY;
  window.__fbcRender?.();
  window.scrollTo(0, y);
}

function tick() {
  const changed = scan();
  if (ready) push(changed);
  redraw();
}
setInterval(tick, 1000);
document.addEventListener("visibilitychange", tick);
window.addEventListener("pagehide", tick);

function listen() {
  unsubscribe?.();
  ready = false;
  setStatus("Scarico i dati...");
  unsubscribe = onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    reconcile(snap.data()?.kv || {});
  }, (e) => setStatus("Errore sync: " + (e?.code || "rete")));
}

function mountBar() {
  if (document.getElementById("fbcCloudBar")) return;
  const bar = document.createElement("div");
  bar.id = "fbcCloudBar";
  bar.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:9999;background:#1a1f27;border:1px solid #35b879;border-radius:12px;padding:10px 12px;font-size:12px;color:#edf2f7;max-width:300px;box-shadow:0 8px 24px rgba(0,0,0,.45)";
  bar.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
      <div id="fbcCloudStatus" style="color:#8ee4b8;font-weight:700">Cloud v.31.1: locale</div>
      <button type="button" id="fbcToggleBar" style="border:1px solid #46515f;background:#252c36;color:#edf2f7;border-radius:6px;padding:2px 6px;font-size:11px;cursor:pointer">_</button>
    </div>
    <div id="fbcCloudBody">
      <div id="fbcAuthForm" style="display:flex;flex-direction:column;gap:5px">
        <input id="fbcEmail" type="email" autocomplete="username" placeholder="Email" style="padding:6px 8px;border-radius:7px;border:1px solid #424c5b;background:#11161d;color:#edf2f7">
        <input id="fbcPass" type="password" autocomplete="current-password" placeholder="Password" style="padding:6px 8px;border-radius:7px;border:1px solid #424c5b;background:#11161d;color:#edf2f7">
        <div style="display:flex;gap:6px">
          <button type="button" id="fbcLoginBtn" style="flex:1;padding:6px 8px;border:0;border-radius:7px;background:#35b879;color:#101318;font-weight:800;cursor:pointer">Accedi</button>
          <button type="button" id="fbcSyncBtn" style="padding:6px 8px;border:1px solid #46515f;border-radius:7px;background:#252c36;color:#edf2f7;cursor:pointer">Aggiorna</button>
        </div>
      </div>
      <button type="button" id="fbcLogoutBtn" style="display:none;margin-top:6px;padding:5px 8px;border:1px solid #46515f;border-radius:7px;background:#252c36;color:#edf2f7;cursor:pointer">Esci</button>
    </div>
  `;
  document.body.appendChild(bar);

  const toggleBtn = document.getElementById("fbcToggleBar");
  const bodyEl = document.getElementById("fbcCloudBody");
  toggleBtn.addEventListener("click", () => {
    const hidden = bodyEl.style.display === "none";
    bodyEl.style.display = hidden ? "block" : "none";
    toggleBtn.textContent = hidden ? "_" : "+";
  });

  statusEl = document.getElementById("fbcCloudStatus");
  const formEl = document.getElementById("fbcAuthForm");
  const logoutBtn = document.getElementById("fbcLogoutBtn");

  document.getElementById("fbcLoginBtn").addEventListener("click", async () => {
    const email = document.getElementById("fbcEmail").value.trim();
    const pass = document.getElementById("fbcPass").value;
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (e) {
      statusEl.textContent = "Errore: " + (e?.code || "credenziali");
    }
  });

  document.getElementById("fbcSyncBtn").addEventListener("click", () => {
    if (!auth.currentUser) {
      setStatus("Accedi prima con email e password");
      return;
    }
    listen();
  });

  logoutBtn.addEventListener("click", () => signOut(auth));

  const collapse = (yes) => {
    bodyEl.style.display = yes ? "none" : "block";
    toggleBtn.textContent = yes ? "+" : "_";
  };

  onAuthStateChanged(auth, (user) => {
    if (user) {
      formEl.style.display = "none";
      logoutBtn.style.display = "inline-block";
      collapse(true);
      ref = doc(db, "users", user.uid, "state", "current");
      listen();
    } else {
      unsubscribe?.();
      ref = null;
      ready = false;
      formEl.style.display = "flex";
      logoutBtn.style.display = "none";
      collapse(false);
      setStatus("Accedi per sincronizzare");
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountBar);
} else {
  mountBar();
}
