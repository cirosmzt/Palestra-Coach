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
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCyg0YlTRTESSy6uA74Tb02dyS27AMxdyY",
  authDomain: "full-body-coach.firebaseapp.com",
  projectId: "full-body-coach",
  storageBucket: "full-body-coach.firebasestorage.app",
  messagingSenderId: "165460639494",
  appId: "1:165460639494:web:bb603c6f9ae957c52b2887"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

function collectFbcLocal() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("fbc_")) out[k] = localStorage.getItem(k);
  }
  return out;
}

function applyFbcCloudIfMissing(cloudObj) {
  if (!cloudObj || typeof cloudObj !== "object") return;
  Object.entries(cloudObj).forEach(([k, v]) => {
    if (k.startsWith("fbc_") && typeof v === "string" && localStorage.getItem(k) === null) {
      localStorage.setItem(k, v);
    }
  });
}

function mountBar() {
  if (document.getElementById("fbcCloudBar")) return;
  const bar = document.createElement("div");
  bar.id = "fbcCloudBar";
  bar.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:9999;background:#1a1f27;border:1px solid #35b879;border-radius:12px;padding:10px 12px;font-size:12px;color:#edf2f7;max-width:300px;box-shadow:0 8px 24px rgba(0,0,0,.45)";
  bar.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
      <div id="fbcCloudStatus" style="color:#8ee4b8;font-weight:700">Cloud v.30.1: locale</div>
      <button type="button" id="fbcToggleBar" style="border:1px solid #46515f;background:#252c36;color:#edf2f7;border-radius:6px;padding:2px 6px;font-size:11px;cursor:pointer">_</button>
    </div>
    <div id="fbcCloudBody">
      <div id="fbcAuthForm" style="display:flex;flex-direction:column;gap:5px">
        <input id="fbcEmail" type="email" autocomplete="username" placeholder="Email" style="padding:6px 8px;border-radius:7px;border:1px solid #424c5b;background:#11161d;color:#edf2f7">
        <input id="fbcPass" type="password" autocomplete="current-password" placeholder="Password" style="padding:6px 8px;border-radius:7px;border:1px solid #424c5b;background:#11161d;color:#edf2f7">
        <div style="display:flex;gap:6px">
          <button type="button" id="fbcLoginBtn" style="flex:1;padding:6px 8px;border:0;border-radius:7px;background:#35b879;color:#101318;font-weight:800;cursor:pointer">Accedi</button>
          <button type="button" id="fbcSyncBtn" style="padding:6px 8px;border:1px solid #46515f;border-radius:7px;background:#252c36;color:#edf2f7;cursor:pointer">Sync</button>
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

  const statusEl = document.getElementById("fbcCloudStatus");
  const formEl = document.getElementById("fbcAuthForm");
  const logoutBtn = document.getElementById("fbcLogoutBtn");

  async function syncNow(user) {
    if (!user) return;
    statusEl.textContent = "Cloud v.30.1: sync...";
    try {
      const ref = doc(db, "users", user.uid, "state", "current");
      const snap = await getDoc(ref);
      const local = collectFbcLocal();

      if (snap.exists()) {
        const cloud = snap.data()?.fbc || {};
        applyFbcCloudIfMissing(cloud);
        const merged = { ...cloud, ...collectFbcLocal() };
        await setDoc(ref, { fbc: merged, updatedAt: serverTimestamp() }, { merge: true });
      } else if (Object.keys(local).length > 0) {
        await setDoc(ref, { fbc: local, updatedAt: serverTimestamp() }, { merge: true });
      }
      if (typeof window.__fbcRender === "function") window.__fbcRender();
      statusEl.textContent = "Cloud v.30.1: sincronizzato";
    } catch (e) {
      statusEl.textContent = "Errore sync: " + (e?.code || "rete");
    }
  }

  document.getElementById("fbcLoginBtn").addEventListener("click", async () => {
    const email = document.getElementById("fbcEmail").value.trim();
    const pass = document.getElementById("fbcPass").value;
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (e) {
      statusEl.textContent = "Errore: " + (e?.code || "credenziali");
    }
  });

  document.getElementById("fbcSyncBtn").addEventListener("click", async () => {
    if (!auth.currentUser) {
      statusEl.textContent = "Accedi prima con email e password";
      return;
    }
    await syncNow(auth.currentUser);
  });

  logoutBtn.addEventListener("click", () => signOut(auth));

  onAuthStateChanged(auth, async (user) => {
    if (user) {
      formEl.style.display = "none";
      logoutBtn.style.display = "inline-block";
      await syncNow(user);
    } else {
      formEl.style.display = "flex";
      logoutBtn.style.display = "none";
      statusEl.textContent = "Cloud v.30.1: accedi per sync";
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountBar);
} else {
  mountBar();
}
