// Wypożyczalnia Hufca: wersja z kontami. Logowanie mailem i hasłem (Firebase Authentication),
// role z listy maili (kolekcja roles), wspólna baza Firestore.
// Hasła nie trafiają do bazy ani do kodu aplikacji: przechowuje je Firebase Authentication jako skróty (scrypt).
import { initializeApp } from "./vendor/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, updateProfile, signOut, reload, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "./vendor/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, query, where, orderBy, limit, onSnapshot, getDoc, getDocFromCache, getDocs, setDoc, updateDoc, deleteDoc, deleteField, FieldPath, disableNetwork, enableNetwork } from "./vendor/firebase-firestore.js";
import CFG from "./config.js";

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
const gate = () => document.getElementById("inw-gate");
const card = () => document.getElementById("inw-card");
const nowISO = () => new Date().toISOString();
// 13.12: hasła co najmniej 15 znaków (NIST SP 800-63B-4, 2025: tyle przy logowaniu samym hasłem), bez wymuszania cyfr i znaków
// specjalnych. Obecne konta ustawiają nowe hasło przy następnym wejściu (users/<uid>.pwMin zapisuje, jakie minimum spełnia hasło).
// To samo minimum ustaw w konsoli Firebase: Authentication → Settings → Password policy (tryb „Notify”).
const MIN_PASS = 15;
const pwLen = p => [...String(p || "")].length;
const SEQS = ["0123456789", "1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", "zaq12wsxcde34rfvbgt5", "1qaz2wsx3edc4rfv5tgb", "abcdefghij"];
function pwProblem(pw, email){
  const p = String(pw || ""), low = p.toLowerCase(), n = pwLen(p);
  if (n < MIN_PASS) return `Hasło musi mieć co najmniej ${MIN_PASS} znaków (teraz ${n}). Najłatwiej ułożyć je z kilku słów, np. „zielony namiot nad jeziorem”.`;
  if (new Set([...low]).size < 5) return "To hasło łatwo zgadnąć (powtarzają się te same znaki). Ułóż je z kilku słów.";
  const local = String(email || "").toLowerCase().split("@")[0];
  if (local.length >= 4 && low.replace(/[^a-z0-9ąćęłńóśźż]/g, "").includes(local.replace(/[^a-z0-9ąćęłńóśźż]/g, ""))) return "Hasło nie może zawierać Twojego adresu e-mail.";
  // ciągi klawiszy i cyfr (także ich fragmenty od 4 znaków, np. „12345678”, „qwerty”) nie liczą się do długości
  let rest = low;
  for (const q0 of SEQS) for (const q of [q0, [...q0].reverse().join("")]) for (let n = q.length; n >= 4; n--) for (let i = 0; i + n <= q.length; i++) rest = rest.split(q.slice(i, i + n)).join("");
  if (pwLen(rest) < 8) return "Hasło składa się głównie z ciągu klawiszy lub cyfr, łatwo je zgadnąć. Ułóż je z kilku słów.";
  return "";
}
const pwOkKey = uid => "inwh-pwok:" + uid;

/* ---------- ochrona danych osobowych (13.12) ----------
   Wzór jak w dokumentach ZHP: współadministratorami są ZHP i chorągiew, a inspektor ochrony danych ZHP odpowiada pod rodo@zhp.pl.
   Treść warto potwierdzić z chorągwią lub inspektorem. Zmiany wpisuj tutaj (jedno miejsce dla całej aplikacji). */
const PRIV = {
  admins:["Związek Harcerstwa Polskiego, ul. Marii Konopnickiej 6, 00-491 Warszawa, sekretariat@zhp.pl",
          "Związek Harcerstwa Polskiego Chorągiew Dolnośląska, ul. Nowa 6, 50-082 Wrocław"],
  unit:"Karkonoski Hufiec ZHP",
  iod:"rodo@zhp.pl"
};
function privHTML(){
  const li = a => `<ul>${a.map(x => `<li>${x}</li>`).join("")}</ul>`;
  return `<div class="priv-txt">
  <p><b>Kto odpowiada za dane.</b> Współadministratorami danych są:</p>${li(PRIV.admins.map(esc))}
  <p>Wypożyczalnię prowadzi ${esc(PRIV.unit)}. W sprawach danych osobowych możesz pisać do inspektora ochrony danych: <a href="mailto:${esc(PRIV.iod)}">${esc(PRIV.iod)}</a>.</p>
  <p><b>Jakie dane zbieramy.</b></p>${li([
    "konto: imię i nazwisko, e-mail, rola w aplikacji i data ostatniego wejścia; hasło przechowuje Firebase (Google) wyłącznie jako zaszyfrowany skrót, nikt z hufca go nie widzi,",
    "wnioski i wypożyczenia: osoba odpowiedzialna, e-mail, jednostka, rzeczy, terminy, cel i uwagi,",
    "historia: kto i kiedy wykonał daną czynność w aplikacji."])}
  <p>Nie zbieramy numerów telefonów. W uwagach i opisach nie wpisuj danych innych osób.</p>
  <p><b>Po co.</b> Do prowadzenia wypożyczalni sprzętu hufca: spisu, wypożyczeń, zwrotów i rozliczenia sprzętu. Podstawą jest prawnie uzasadniony interes administratora, czyli dbałość o mienie ZHP (art. 6 ust. 1 lit. f RODO).</p>
  <p><b>Kto widzi dane.</b> Tylko osoby z kontem w aplikacji, w zakresie swojej roli (drużynowy widzi wyłącznie swoje wnioski). Technicznie dane przetwarza w imieniu administratora Google (Firebase: logowanie i baza danych). Baza danych stoi w Warszawie, a dane logowania mogą być przetwarzane także poza Europejskim Obszarem Gospodarczym, na podstawie standardowych klauzul umownych i programu EU–US Data Privacy Framework. Stronę udostępnia GitHub (GitHub Pages), który nie przechowuje danych z aplikacji.</p>
  <p><b>Jak długo.</b> Dane konta do jego usunięcia albo zakończenia korzystania z aplikacji. Wnioski, wypożyczenia i historia przez czas potrzebny do rozliczenia sprzętu, według zasad ustalonych przez komendę hufca.</p>
  <p><b>Twoje prawa.</b> Możesz żądać dostępu do swoich danych, ich sprostowania, usunięcia lub ograniczenia przetwarzania oraz wnieść sprzeciw. Możesz też złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).</p>
  <p><b>Czy muszę podać dane.</b> Nie, ale bez nich nie da się założyć konta ani wypożyczyć sprzętu. Dane nie służą do profilowania ani do decyzji podejmowanych automatycznie.</p>
  <p><b>Pamięć urządzenia.</b> Aplikacja zapisuje w przeglądarce ostatnio użyty e-mail, szkic wniosku, koszyk, ustawienia i kopię danych do pracy bez internetu. Nie używa plików cookie do śledzenia ani reklam. Na wspólnym komputerze wyloguj się po pracy.</p>
  </div>`;
}
const privDetails = label => `<details class="priv"><summary>${esc(label || "Ochrona danych osobowych")}</summary>${privHTML()}</details>`;
window.INW_PRIV_DETAILS = privDetails;
window.INW_PRIVACY = () => { if (typeof openSheet === "function") openSheet("Ochrona danych osobowych", `<div class="f">${privHTML()}</div>`, null, {noFocus:true}); };

if (!CFG || !CFG.apiKey || String(CFG.apiKey).includes("WSTAW")){
  document.addEventListener("DOMContentLoaded", () => showCard(`<h1>Wypożyczalnia Hufca</h1><p class="err">Strona nie ma jeszcze ustawień bazy (plik config.js).</p>`));
  throw new Error("Brak konfiguracji Firebase");
}
const app = initializeApp(CFG);
const auth = getAuth(app);
auth.languageCode = "pl";
let fs;
try { fs = initializeFirestore(app, {ignoreUndefinedProperties:true, localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})}); }
catch (_){ fs = initializeFirestore(app, {ignoreUndefinedProperties:true}); }

/* ---------- praca bez zasięgu ----------
   Firestore zapisuje zmianę od razu w pamięci telefonu i wysyła ją na serwer, gdy wróci zasięg.
   Nie czekamy więc w nieskończoność na potwierdzenie serwera: bez sieci zapis uznajemy za przyjęty
   po chwili, a pasek u góry pokazuje, ile zmian czeka na wysłanie. */
let pendingN = 0, slowHit = false;
const netBar = () => { let b = document.getElementById("inw-net"); if (!b && document.body){ b = document.createElement("div"); b.id = "inw-net"; b.className = "inw-net"; b.setAttribute("role", "status"); b.hidden = true; document.body.appendChild(b); } return b; };
function netUI(){
  const b = netBar(); if (!b) return;
  const off = !navigator.onLine || netTest;
  const waiting = pendingN > 0 && (off || slowHit);
  const show = h => { document.body.classList.toggle("has-net", h); document.body.style.setProperty("--net-h", h ? (b.offsetHeight + 10) + "px" : "0px"); };
  if (!off && !waiting){ b.hidden = true; show(false); return; }
  b.hidden = false; b.classList.toggle("off", off);
  requestAnimationFrame(() => show(true));
  b.textContent = off ? `Bez internetu: widzisz ostatnio wczytane dane.${pendingN ? ` Zmiany do wysłania: ${pendingN}. Wyślą się same, gdy wróci zasięg.` : " Zmiany zapiszą się w telefonie i wyślą, gdy wróci zasięg."}` : `Wysyłam zmiany (${pendingN})…`;
}
addEventListener("online", netUI); addEventListener("offline", netUI);
function W(p){
  pendingN++; netUI();
  p.then(() => {}, e => { console.warn("zapis", e); if (typeof window.toast === "function") window.toast("Jednej zmiany nie udało się zapisać na serwerze (" + ((e && e.code) || "błąd") + "). Sprawdź ją jeszcze raz.", "err"); })
   .finally(() => { pendingN--; if (!pendingN) slowHit = false; netUI(); });
  const off = !navigator.onLine || netTest;
  return Promise.race([p, new Promise(res => setTimeout(() => { slowHit = true; netUI(); res(); }, off ? 400 : 10000))]);
}
// test pracy offline: ?offline-test w adresie albo INW_NET_TEST.off()/on() w konsoli
let netTest = false;
window.INW_NET_TEST = {off:async () => { netTest = true; await disableNetwork(fs); netUI(); return "offline"; }, on:async () => { netTest = false; await enableNetwork(fs); netUI(); return "online"; }, pending:() => pendingN};
if (new URLSearchParams(location.search).has("offline-test")){ netTest = true; disableNetwork(fs).catch(() => {}); }

/* ---------- wersja testowa (10.12) ----------
   Adres z ?test: te same konta i role (kolekcje roles, access, users), ale osobne dane: każda inna kolekcja
   dostaje przedrostek test_ (test_items, test_loans…). Prawdziwa wersja (bez ?test) nigdy nie dotyka test_. */
const TEST = new URLSearchParams(location.search).has("test");
const SHARED = new Set(["roles", "access", "users"]);
const P = path => { if (!TEST) return path; const [c, ...rest] = String(path).split("/"); return (SHARED.has(c) || c.startsWith("test_") ? c : "test_" + c) + (rest.length ? "/" + rest.join("/") : ""); };
window.INW_TEST = TEST;
if (TEST){
  const mark = () => {
    if (document.getElementById("inw-test")) return;
    document.body.classList.add("is-test");
    const b = document.createElement("div"); b.id = "inw-test"; b.className = "inw-test";
    b.innerHTML = `WERSJA TESTOWA · dane nie są prawdziwe · <a href="${location.pathname}">przejdź do prawdziwej</a>`;
    document.body.prepend(b);
    if (!/^TEST/.test(document.title)) document.title = "TEST · " + document.title;
  };
  if (document.body) mark(); else document.addEventListener("DOMContentLoaded", mark);
}

/* ---------- baza: to samo API co w Claude ---------- */
function mapErr(e){
  const raw = String((e && e.code) || "unavailable").replace(/^(firestore|auth)\//, "").replace(/-/g, "_");
  const code = ["not_found", "permission_denied", "failed_precondition", "out_of_range"].includes(raw) ? "invalid_argument" : raw === "deadline_exceeded" ? "unavailable" : raw;
  const o = new Error((e && e.message) || code); o.code = code; o.raw = raw; return o;
}
const guard = async fn => { try { return await fn(); } catch (e){ throw mapErr(e); } };
const wDoc = s => ({id:s.id, exists:s.exists(), data:() => (s.exists() ? s.data() : undefined), metadata:s.metadata});
const wQDoc = d => ({id:d.id, exists:true, data:() => d.data(), metadata:d.metadata});
const wQuery = q => ({docs:q.docs.map(wQDoc), size:q.size, empty:q.empty, metadata:q.metadata, docChanges:() => q.docChanges().map(c => ({type:c.type, oldIndex:c.oldIndex, newIndex:c.newIndex, doc:wQDoc(c.doc)}))});
const isPlain = v => v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function flat(o, pre, out){
  for (const [k, v] of Object.entries(o)){
    if (v === undefined) continue;
    if (isPlain(v) && Object.keys(v).length) flat(v, [...pre, k], out);
    else out.push(new FieldPath(...pre, k), v);
  }
  return out;
}
function mkQuery(path, cons){
  const q = () => query(collection(fs, P(path)), ...cons);
  return {
    where:(f, op, v) => mkQuery(path, [...cons, where(f, op, v)]),
    orderBy:(f, dir) => mkQuery(path, [...cons, orderBy(f, dir || "asc")]),
    limit:n => mkQuery(path, [...cons, limit(n)]),
    get:() => guard(async () => wQuery(await getDocs(q()))),
    onSnapshot:(next, err) => onSnapshot(q(), s => next(wQuery(s)), e => { const m = mapErr(e); if (err) err(m); else console.warn(path, m); })
  };
}
function mkColl(path){
  return Object.assign(mkQuery(path, []), {
    path,
    doc:id => mkDoc(id ? `${path}/${id}` : doc(collection(fs, P(path))).path),
    add:async data => { const r = mkDoc(doc(collection(fs, P(path))).path); await r.set(data); return r; }
  });
}
function mkDoc(path){
  const ref = doc(fs, P(path));
  return {
    id:ref.id, path,
    get:() => guard(async () => wDoc(await getDoc(ref))),
    set:(data, opt) => guard(() => W(opt ? setDoc(ref, data, opt) : setDoc(ref, data))),
    update:data => guard(async () => { const a = flat(data || {}, [], []); if (a.length) await W(updateDoc(ref, ...a)); }),
    delete:() => guard(() => W(deleteDoc(ref))),
    onSnapshot:(next, err) => onSnapshot(ref, s => next(wDoc(s)), e => { const m = mapErr(e); if (err) err(m); else console.warn(path, m); }),
    collection:sub => mkColl(`${path}/${sub}`)
  };
}
const db = {doc:mkDoc, collection:mkColl};

/* ---------- konto ---------- */
let U = null, ACC = null;
const names = new Map();
const user = {
  me:async () => ({id:U.uid, name:ACC.name}),
  id:async () => U.uid,
  can:async () => ACC.role === "admin" || ACC.role === "biuro",
  canEdit:async () => ACC.role === "admin",
  isOwner:async () => false,
  profiles:async ids => {
    const out = {};
    if (!(ACC.role === "admin" || ACC.role === "biuro")) return out;
    await Promise.all(ids.map(async id => {
      if (!names.has(id)){ try { const s = await getDoc(doc(fs, "users", id)); names.set(id, s.exists() ? s.data() : null); } catch (_){ names.set(id, null); } }
      const p = names.get(id); if (p && p.name) out[id] = {name:p.name};
    }));
    return out;
  }
};

/* ---------- zdjęcia ----------
   13.12: listy pokazują małe miniatury (osobny dokument blobs/<id>_t, kilka kB) zamiast pełnych zdjęć (do ~250 kB każde),
   więc rząd przedmiotów wczytuje się od razu. Zdjęcie raz pobrane bierzemy potem z pamięci telefonu (zdjęcia się nie zmieniają:
   nowe zdjęcie = nowy identyfikator). Po wczytaniu podmieniamy wszystkie obrazki z tym zdjęciem, także te dorysowane w międzyczasie. */
const blobs = new Map(), inflight = new Map();
const TH = "_t", TH_MAX = 160;
const toDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
const staffNow = () => !!ACC && (ACC.role === "admin" || ACC.role === "biuro");
async function readBlob(key){
  if (blobs.has(key)) return blobs.get(key);
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const ref = doc(fs, P("blobs"), key);
    let s = null;
    try { s = await getDocFromCache(ref); } catch (_){ s = null; }
    if (!s || !s.exists()) s = await getDoc(ref);
    const d = s.exists() ? String((s.data() || {}).d || "") : "";
    blobs.set(key, d);
    return d;
  })();
  inflight.set(key, p);
  try { return await p; } finally { inflight.delete(key); }
}
// miniatura z obrazka (Blob albo data URL): najdłuższy bok 160 px, JPEG
async function shrink(src){
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height; if (!w || !h) return "";
    const s = Math.min(1, TH_MAX / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  } finally { if (typeof src !== "string") URL.revokeObjectURL(url); }
}
// stare zdjęcia nie mają miniatury: biuro/admin dorabia ją przy pierwszym wyświetleniu (po dwie naraz)
const thQueue = [], thDone = new Set(); let thRunning = 0;
function makeThumbLater(id, full){
  if (!staffNow() || thDone.has(id)) return; thDone.add(id); thQueue.push([id, full]); pumpThumbs();
}
function pumpThumbs(){
  while (thRunning < 2 && thQueue.length){
    const [id, full] = thQueue.shift(); thRunning++;
    shrink(full).then(t => { if (!t) return; blobs.set(id + TH, t); return setDoc(doc(fs, P("blobs"), id + TH), {d:t, at:nowISO(), by:U ? U.uid : ""}); })
      .catch(e => console.warn("miniatura", id, e)).finally(() => { thRunning--; pumpThumbs(); });
  }
}
async function thumbOf(id){
  let t = ""; try { t = await readBlob(id + TH); } catch (_){}
  if (t) return t;
  const full = await readBlob(id);
  if (full) makeThumbLater(id, full);
  return full;
}
const assets = {
  upload:async b => {
    const d = await toDataURL(b);
    if (d.length > 900000) throw Object.assign(new Error("Zdjęcie jest za duże."), {code:"invalid_argument"});
    const r = doc(collection(fs, P("blobs")));
    await guard(() => W(setDoc(r, {d, at:nowISO(), by:U ? U.uid : ""})));
    blobs.set(r.id, d);
    try { const t = await shrink(b); if (t){ blobs.set(r.id + TH, t); thDone.add(r.id); W(setDoc(doc(fs, P("blobs"), r.id + TH), {d:t, at:nowISO(), by:U ? U.uid : ""})); } } catch (e){ console.warn("miniatura", e); }
    return {id:r.id};
  },
  delete:async id => { blobs.delete(id); blobs.delete(id + TH); for (const k of [id, id + TH]){ try { await deleteDoc(doc(fs, P("blobs"), k)); } catch (_){} } }
};
// small = miniatura do listy (gdy jej nie ma w pamięci, pełne zdjęcie, jeśli już jest)
window.INW_BLOB = (id, small) => (small ? blobs.get(id + TH) || blobs.get(id) : blobs.get(id)) || "";
const isSmall = img => img.classList.contains("thumb");
function setSrc(id, small, d){
  document.querySelectorAll("img[data-blob]").forEach(img => {
    if (img.dataset.blob !== id || isSmall(img) !== small) return;
    if (d){ if (img.getAttribute("src") !== d) img.src = d; img.classList.remove("no-blob"); }
    else if (!img.getAttribute("src")) img.classList.add("no-blob");
  });
}
async function fillImg(img){
  const id = img.dataset.blob; if (!id) return;
  const small = isSmall(img);
  if (img.getAttribute("src") && !(small && !blobs.get(id + TH))) return;
  let d = "";
  try { d = small ? await thumbOf(id) : await readBlob(id); } catch (e){ console.warn("zdjęcie", id, e); return; }
  setSrc(id, small, d);
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes){ if (n.nodeType !== 1) continue; if (n.matches && n.matches("img[data-blob]")) fillImg(n); if (n.querySelectorAll) n.querySelectorAll("img[data-blob]").forEach(fillImg); } })
  .observe(document.documentElement, {childList:true, subtree:true});

/* ---------- pliki ---------- */
const standalone = () => window.navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
// okno „Udostępnij” tylko na telefonie i tablecie; na komputerze (także w zainstalowanej aplikacji) plik po prostu się pobiera
const mobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const downloads = {
  save:async ({filename, data, type}) => {
    const b = data instanceof Blob ? data : new Blob([data], {type:type || "text/plain;charset=utf-8"});
    if (standalone() && mobile() && navigator.canShare){
      try { const f = new File([b], filename || "plik", {type:b.type || "application/octet-stream"}); if (navigator.canShare({files:[f]})){ await navigator.share({files:[f], title:filename}); return; } }
      catch (e){ if (e && e.name === "AbortError") return; }
    }
    const u = URL.createObjectURL(b), a = document.createElement("a");
    a.href = u; a.download = filename || "plik"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  }
};

/* ---------- ekrany logowania ---------- */
function showCard(html){
  const g = gate(), c = card(); if (!g || !c) return;
  g.hidden = false; document.body.classList.add("gated");
  c.innerHTML = html;
  const f = c.querySelector("input:not([type=hidden])"); if (f && !("ontouchstart" in window)) setTimeout(() => f.focus(), 30);
}
function hideCard(){ const g = gate(); if (g) g.hidden = true; document.body.classList.remove("gated"); }
const head = `<div class="inw-mark" aria-hidden="true"></div><h1>Wypożyczalnia Hufca</h1>`;
const msg = (t, err) => { const m = card() && card().querySelector(".inw-msg"); if (m){ m.textContent = t || ""; m.classList.toggle("err", !!err); } };
const busy = (on, label) => { const b = card() && card().querySelector("button[type=submit]"); if (b){ b.disabled = on; if (label) b.dataset.l = b.dataset.l || b.textContent; b.textContent = on && label ? label : (b.dataset.l || b.textContent); } };
function authErr(e, ctx){
  const c = String((e && e.code) || "");
  if (c.includes("password-does-not-meet") && ctx === "login") return `Twoje hasło jest krótsze, niż wymagają nowe zasady (co najmniej ${MIN_PASS} znaków). Ustaw nowe przez „Nie pamiętam hasła”.`;
  if (c.includes("requires-recent-login")) return "Dla bezpieczeństwa wpisz jeszcze raz obecne hasło.";
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return "Zły e-mail albo hasło.";
  if (c.includes("email-already-in-use")) return "Konto z tym mailem już istnieje. Zaloguj się albo użyj „Nie pamiętam hasła”.";
  if (c.includes("weak-password") || c.includes("password-does-not-meet")) return `Hasło jest za krótkie. Użyj co najmniej ${MIN_PASS} znaków (najlepiej kilku słów).`;
  if (c.includes("invalid-email")) return "Sprawdź adres e-mail.";
  if (c.includes("too-many-requests")) return "Za dużo prób. Odczekaj kilka minut i spróbuj ponownie.";
  if (c.includes("network-request-failed")) return "Brak połączenia z internetem.";
  if (c.includes("unauthorized-continue-uri") || c.includes("unauthorized-domain")) return "Ta strona nie jest dopuszczona w ustawieniach Firebase (Autoryzowane domeny).";
  if (c.includes("operation-not-allowed")) return "Logowanie mailem i hasłem nie jest włączone w Firebase.";
  return `Coś poszło nie tak (${c || "błąd"}). Spróbuj ponownie.`;
}
const pwField = (id, label, hint, ac) => `<div class="field"><label for="${id}">${label}</label><div class="pw"><input id="${id}" type="password" autocomplete="${ac}"${ac === "new-password" ? ` minlength="${MIN_PASS}"` : ""} required><button type="button" class="pw-eye" data-pw="${id}" aria-label="Pokaż hasło">pokaż</button></div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
const lastEmail = () => { try { return localStorage.getItem("inwh-email") || ""; } catch (_){ return ""; } };

function screenLogin(note){
  showCard(`${head}<p>Zaloguj się mailem i hasłem.</p>${note ? `<p class="inw-ok">${esc(note)}</p>` : ""}
  <form id="f-login" class="inw-f" novalidate>
    <div class="field"><label for="l-mail">E-mail</label><input id="l-mail" type="email" autocomplete="username" inputmode="email" required value="${esc(lastEmail())}" placeholder="imie.nazwisko@zhp.net.pl"></div>
    ${pwField("l-pass", "Hasło", "", "current-password")}
    <p class="inw-msg" role="alert"></p>
    <button type="submit" class="btn btn-primary">Zaloguj się</button>
  </form>
  <div class="inw-links"><button type="button" class="lnk" data-go="register">Pierwszy raz? Załóż konto</button><button type="button" class="lnk" data-go="reset">Nie pamiętam hasła</button></div>
  <div class="inw-privbox">${privDetails()}</div>`);
  $("#f-login").addEventListener("submit", async e => {
    e.preventDefault();
    const em = $("#l-mail").value.trim(), pw = $("#l-pass").value;
    if (!em || !pw){ msg("Wpisz e-mail i hasło.", true); return; }
    busy(true, "Loguję…"); msg("");
    try { localStorage.setItem("inwh-email", em); } catch (_){}
    typedPw = {pw, email:em.toLowerCase()};
    try { await signInWithEmailAndPassword(auth, em, pw); }
    catch (err){ typedPw = null; busy(false); msg(authErr(err, "login"), true); }
  });
}
function screenRegister(){
  showCard(`${head}<p>Załóż konto swoim mailem (najlepiej ZHP). Dostęp nada Ci admin hufca.</p>
  <form id="f-reg" class="inw-f" novalidate>
    <div class="field"><label for="r-name">Imię i nazwisko</label><input id="r-name" autocomplete="name" maxlength="60" required></div>
    <div class="field"><label for="r-mail">E-mail</label><input id="r-mail" type="email" autocomplete="username" inputmode="email" required value="${esc(lastEmail())}" placeholder="imie.nazwisko@zhp.net.pl"></div>
    ${pwField("r-pass", "Hasło", `Co najmniej ${MIN_PASS} znaków. Najłatwiej kilka słów, np. „zielony namiot nad jeziorem”. Nie używaj hasła do poczty ZHP.`, "new-password")}
    <div class="hint inw-privbox">Zakładając konto, podajesz imię i nazwisko oraz e-mail. ${privDetails()}</div>
    <p class="inw-msg" role="alert"></p>
    <button type="submit" class="btn btn-primary">Załóż konto</button>
  </form>
  <div class="inw-links"><button type="button" class="lnk" data-go="login">Mam już konto, zaloguj</button></div>`);
  $("#f-reg").addEventListener("submit", async e => {
    e.preventDefault();
    const nm = $("#r-name").value.trim().replace(/\s+/g, " "), em = $("#r-mail").value.trim(), pw = $("#r-pass").value;
    if (nm.length < 3){ msg("Wpisz imię i nazwisko.", true); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){ msg("Sprawdź adres e-mail.", true); return; }
    const pp = pwProblem(pw, em); if (pp){ msg(pp, true); return; }
    busy(true, "Zakładam konto…"); msg("");
    try { localStorage.setItem("inwh-email", em); } catch (_){}
    try {
      pendingName = nm;
      const cred = await createUserWithEmailAndPassword(auth, em, pw);
      try { localStorage.setItem(pwOkKey(cred.user.uid), String(MIN_PASS)); } catch (_){}
      await updateProfile(cred.user, {displayName:nm});
      await sendEmailVerification(cred.user, {url:location.origin + location.pathname});
      screenVerify(cred.user, true);
    } catch (err){ pendingName = ""; busy(false); msg(authErr(err), true); }
  });
}
function screenReset(){
  showCard(`${head}<p>Wyślemy Ci link do ustawienia nowego hasła.</p>
  <form id="f-reset" class="inw-f" novalidate>
    <div class="field"><label for="p-mail">E-mail</label><input id="p-mail" type="email" autocomplete="username" inputmode="email" required value="${esc(lastEmail())}"></div>
    <p class="inw-msg" role="alert"></p>
    <button type="submit" class="btn btn-primary">Wyślij link</button>
  </form>
  <div class="inw-links"><button type="button" class="lnk" data-go="login">Wróć do logowania</button></div>`);
  $("#f-reset").addEventListener("submit", async e => {
    e.preventDefault();
    const em = $("#p-mail").value.trim(); if (!em){ msg("Wpisz e-mail.", true); return; }
    busy(true, "Wysyłam…");
    try { await sendPasswordResetEmail(auth, em, {url:location.origin + location.pathname}); screenLogin(`Jeśli konto z adresem ${em} istnieje, wysłaliśmy na nie link. Sprawdź też folder Spam.`); }
    catch (err){ busy(false); msg(authErr(err), true); }
  });
}
let pendingName = "";
let typedPw = null, pwKnownOK = false; // hasło wpisane przy logowaniu w tej karcie (tylko w pamięci, do sprawdzenia długości i ponownego uwierzytelnienia)
const markPw = u => { try { localStorage.setItem(pwOkKey(u.uid), String(MIN_PASS)); } catch (_){} setDoc(doc(fs, "users", u.uid), {pwMin:MIN_PASS, pwAt:nowISO()}, {merge:true}).catch(() => {}); };
// Czy hasło spełnia obecne minimum? Wpisane przy logowaniu sprawdzamy od razu, a przy zapamiętanym logowaniu patrzymy na users/<uid>.pwMin.
async function passOK(u){
  const em = u.email.toLowerCase();
  if (typedPw && typedPw.email === em){ if (pwLen(typedPw.pw) >= MIN_PASS){ typedPw = null; pwKnownOK = true; try { localStorage.setItem(pwOkKey(u.uid), String(MIN_PASS)); } catch (_){} return true; } return false; }
  let loc = 0; try { loc = +localStorage.getItem(pwOkKey(u.uid)) || 0; } catch (_){}
  if (loc >= MIN_PASS){ pwKnownOK = true; return true; }
  try {
    const sn = await getDoc(doc(fs, "users", u.uid));
    if (sn.exists() && (+sn.data().pwMin || 0) >= MIN_PASS){ try { localStorage.setItem(pwOkKey(u.uid), String(MIN_PASS)); } catch (_){} return true; }
    if (sn.metadata && sn.metadata.fromCache) return true; // bez zasięgu nie blokujemy pracy
  } catch (_){ return true; }
  return false;
}
async function changePass(cur, nw, nw2){
  const u = auth.currentUser; if (!u) return "Zaloguj się ponownie.";
  if (!cur) return "Wpisz obecne hasło.";
  const pp = pwProblem(nw, u.email); if (pp) return pp;
  if (nw !== nw2) return "Nowe hasła się różnią. Wpisz je jeszcze raz.";
  if (nw === cur) return "Nowe hasło musi być inne niż obecne.";
  try {
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, cur));
    await updatePassword(u, nw);
  } catch (e){ const c = String((e && e.code) || ""); return /invalid-credential|wrong-password|invalid-login/.test(c) ? "Obecne hasło się nie zgadza." : authErr(e); }
  typedPw = null; markPw(u);
  return "";
}
const newPassFields = pre => `${pwField(pre + "-new", "Nowe hasło", `Co najmniej ${MIN_PASS} znaków. Najłatwiej kilka słów, np. „zielony namiot nad jeziorem”. Wielkie litery, cyfry i znaki nie są wymagane.`, "new-password")}${pwField(pre + "-new2", "Powtórz nowe hasło", "", "new-password")}`;
function screenNewPass(u){
  const known = typedPw && typedPw.email === u.email.toLowerCase();
  showCard(`${head}<p class="inw-big">Ustaw nowe, dłuższe hasło</p>
  <p>Hasła w Wypożyczalni mają teraz co najmniej ${MIN_PASS} znaków. Zmieniasz je raz, potem logujesz się nowym.</p>
  <form id="f-np" class="inw-f" novalidate>
    ${known ? "" : pwField("np-cur", "Obecne hasło", "", "current-password")}
    ${newPassFields("np")}
    <p class="inw-msg" role="alert"></p>
    <button type="submit" class="btn btn-primary">Zapisz nowe hasło</button>
  </form>
  <div class="inw-links">${known ? "" : `<button type="button" class="lnk" id="np-forgot">Nie pamiętam obecnego hasła</button>`}<button type="button" class="lnk" id="np-out">Wyloguj</button></div>`);
  $("#f-np").addEventListener("submit", async e => {
    e.preventDefault(); busy(true, "Zapisuję…"); msg("");
    const cur = known ? typedPw.pw : $("#np-cur").value;
    const err = await changePass(cur, $("#np-new").value, $("#np-new2").value);
    if (err){ busy(false); msg(err, true); return; }
    enter(u);
  });
  const fg = $("#np-forgot");
  if (fg) fg.onclick = async () => { try { await sendPasswordResetEmail(auth, u.email, {url:location.origin + location.pathname}); msg(`Wysłaliśmy link na ${u.email}. Ustaw przez niego nowe hasło (co najmniej ${MIN_PASS} znaków), a potem zaloguj się ponownie.`); } catch (err){ msg(authErr(err), true); } };
  $("#np-out").onclick = () => signOut(auth);
}
function screenVerify(u, fresh){
  showCard(`${head}<p class="inw-big">Potwierdź adres e-mail</p>
  <p>${fresh ? "Konto założone. " : ""}Wysłaliśmy link na <b>${esc(u.email)}</b>. Kliknij go (sprawdź też folder Spam), a potem wróć tutaj.</p>
  <p class="inw-msg" role="alert"></p>
  <div class="inw-col"><button type="button" class="btn btn-primary" id="v-done">Już potwierdziłem</button><button type="button" class="btn" id="v-again">Wyślij link jeszcze raz</button><button type="button" class="lnk" id="v-out">Wyloguj</button></div>`);
  $("#v-done").onclick = async () => {
    msg("Sprawdzam…");
    try { await reload(u); } catch (_){}
    if (auth.currentUser && auth.currentUser.emailVerified){ await auth.currentUser.getIdToken(true); enter(auth.currentUser); }
    else msg("Adres nie jest jeszcze potwierdzony. Kliknij link w mailu i spróbuj ponownie.", true);
  };
  $("#v-again").onclick = async () => { try { await sendEmailVerification(u, {url:location.origin + location.pathname}); msg("Wysłano ponownie. Sprawdź skrzynkę i folder Spam."); } catch (err){ msg(authErr(err), true); } };
  $("#v-out").onclick = () => signOut(auth);
}
function screenNoAccess(u, req){
  showCard(`${head}<p class="inw-big">Nie masz jeszcze dostępu</p>
  <p>Konto <b>${esc(u.email)}</b> działa, ale nie ma go na liście osób z dostępem.</p>
  ${req ? `<p class="inw-ok">Prośba o dostęp wysłana ${esc(new Date(req.at).toLocaleDateString("pl-PL"))}. Gdy admin ją zatwierdzi, ta strona sama się odświeży.</p>`
        : `<form id="f-acc" class="inw-f" novalidate><div class="field"><label for="a-unit">Jednostka lub funkcja <span class="opt">(pomoże adminowi)</span></label><input id="a-unit" maxlength="80" placeholder="np. drużynowa 25 DH Przygoda"></div><p class="inw-msg" role="alert"></p><button type="submit" class="btn btn-primary">Poproś o dostęp</button></form>`}
  <div class="inw-links"><button type="button" class="lnk" id="n-out">Wyloguj</button></div>`);
  const f = $("#f-acc");
  if (f) f.addEventListener("submit", async e => {
    e.preventDefault(); busy(true, "Wysyłam…");
    try { const r = {uid:u.uid, email:u.email.toLowerCase(), name:u.displayName || "", unit:$("#a-unit").value.trim(), at:nowISO()}; await setDoc(doc(fs, "access", u.uid), r); screenNoAccess(u, r); }
    catch (err){ busy(false); msg("Nie udało się wysłać prośby. Spróbuj ponownie.", true); }
  });
  $("#n-out").onclick = () => signOut(auth);
}
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g && gate() && gate().contains(g)){ ({login:screenLogin, register:screenRegister, reset:screenReset})[g.dataset.go](); return; }
  const eye = e.target.closest("[data-pw]"); if (eye){ const i = document.getElementById(eye.dataset.pw); if (i){ const show = i.type === "password"; i.type = show ? "text" : "password"; eye.textContent = show ? "ukryj" : "pokaż"; eye.setAttribute("aria-label", show ? "Ukryj hasło" : "Pokaż hasło"); } }
});

/* ---------- rola z listy maili ---------- */
let roleUnsub = null, started = false;
const roleKey = em => "inwh-role:" + em;
const cachedRole = em => { try { return JSON.parse(localStorage.getItem(roleKey(em)) || "null"); } catch (_){ return null; } };
const keepRole = (em, d) => { try { if (d && d.role) localStorage.setItem(roleKey(em), JSON.stringify({role:d.role, name:d.name || ""})); else localStorage.removeItem(roleKey(em)); } catch (_){} };
async function roleOf(u){
  const em = u.email.toLowerCase(), ref = doc(fs, "roles", em);
  let s = null, failed = false; try { s = await getDoc(ref); } catch (_){ failed = true; }
  if (s && s.exists()){ keepRole(em, s.data()); return s.data(); }
  // bez zasięgu: ostatnio sprawdzona rola z tego telefonu
  if (failed || (s && s.metadata && s.metadata.fromCache)){ const c = cachedRole(em); if (c) return c; if (failed || !navigator.onLine || netTest) return {offline:true}; }
  // 13.12: rolę (także admina) nadaje wyłącznie admin w zakładce „Użytkownicy”; samonadawanie wyłączone w regułach
  keepRole(em, null);
  return null;
}
async function enter(u){
  showCard(`${head}<p>Sprawdzam dostęp…</p>`);
  try { const t = await u.getIdTokenResult(); if (!t.claims.email_verified) await u.getIdToken(true); } catch (_){}
  const r = await roleOf(u);
  const em = u.email.toLowerCase();
  if (r && r.offline){
    showCard(`${head}<p>Brak internetu. Pierwsze wejście na tym telefonie musi być z zasięgiem, potem aplikacja działa też bez niego.</p><p class="inw-msg"></p>`);
    addEventListener("online", () => enter(u), {once:true});
    return;
  }
  if (!r || !["admin", "biuro", "druzynowy"].includes(r.role)){
    let req = null; try { const s = await getDoc(doc(fs, "access", u.uid)); req = s.exists() ? s.data() : null; } catch (_){}
    screenNoAccess(u, req);
    if (roleUnsub) roleUnsub();
    roleUnsub = onSnapshot(doc(fs, "roles", em), s => { if (s.exists()) location.reload(); }, () => {});
    return;
  }
  if (!(await passOK(u))){ screenNewPass(u); return; }
  ACC = {uid:u.uid, email:em, name:u.displayName || r.name || em.split("@")[0], role:r.role};
  window.INW_ACCOUNT = ACC;
  document.body.classList.add("role-" + r.role);
  setDoc(doc(fs, "users", u.uid), {name:ACC.name, email:em, seen:nowISO(), role:r.role, ...(pwKnownOK ? {pwMin:MIN_PASS} : {})}, {merge:true}).catch(() => {});
  if (roleUnsub) roleUnsub();
  let first = true;
  roleUnsub = onSnapshot(doc(fs, "roles", em), s => { if (first){ first = false; return; } if (s.metadata && s.metadata.fromCache) return; const d = s.exists() ? s.data() : null; keepRole(em, d); if (!d || d.role !== ACC.role) location.reload(); }, () => location.reload());
  hideCard();
  const ab = document.getElementById("acct-btn");
  if (ab){ ab.hidden = false; ab.textContent = ACC.name.split(/\s+/).map(w => w[0] || "").join("").slice(0, 2).toUpperCase() || "?"; ab.title = ACC.name; }
  if (!started){ started = true; window.__inwResolve({db, user, assets, downloads}); }
  netUI();
}
onAuthStateChanged(auth, async u => {
  if (!u){ typedPw = null; pwKnownOK = false; if (started) location.reload(); else screenLogin(); return; }
  U = u;
  if (u.displayName == null && pendingName){ try { await updateProfile(u, {displayName:pendingName}); } catch (_){} }
  if (!u.emailVerified){ try { await reload(u); } catch (_){} }
  if (!auth.currentUser || !auth.currentUser.emailVerified){ if (!pendingName) screenVerify(u, false); return; }
  enter(auth.currentUser);
});

/* ---------- konto: menu ---------- */
const ROLE_LBL = {admin:"admin", biuro:"biuro hufca", druzynowy:"drużynowy / instruktor"};
window.INW_ACCT = () => {
  if (!ACC || typeof openSheet !== "function") return;
  openSheet("Konto", `<div class="f">
    <div><p class="sheet-lead">${esc(ACC.name)}</p><p class="meta">${esc(ACC.email)} · rola: ${esc(ROLE_LBL[ACC.role] || ACC.role)}</p></div>
    <p class="hint">Hasło trzyma Firebase (Google) w postaci zaszyfrowanego skrótu. Nikt z hufca go nie widzi, także admin. <button type="button" class="lnk" data-act="inw-priv">Ochrona danych osobowych</button></p>
    ${window.INW_INSTALL_HTML ? window.INW_INSTALL_HTML() : ""}
    <div class="form-actions"><button type="button" class="btn" data-act="inw-pass">Zmień hasło</button><span class="spacer"></span><button type="button" class="btn btn-primary" data-act="inw-signout">Wyloguj</button></div>
  </div>`, null, {noFocus:true});
};
window.INW_PASS = () => {
  if (!ACC || typeof openSheet !== "function") return;
  openSheet("Zmień hasło", `<form class="f inw-f" novalidate>
    ${pwField("cp-cur", "Obecne hasło", "", "current-password")}
    ${newPassFields("cp")}
    <p class="inw-msg" role="alert"></p>
    <div class="form-actions"><button type="button" class="btn btn-ghost" id="cp-mail">Nie pamiętam hasła</button><span class="spacer"></span><button type="submit" class="btn btn-primary">Zapisz nowe hasło</button></div>
  </form>`, w => {
    const f = w.querySelector("form"), m = w.querySelector(".inw-msg"), say = (t, err) => { m.textContent = t || ""; m.classList.toggle("err", !!err); };
    f.addEventListener("submit", async e => {
      e.preventDefault(); const sb = f.querySelector("button[type=submit]"); sb.disabled = true; say("Zapisuję…");
      const err = await changePass(f.querySelector("#cp-cur").value, f.querySelector("#cp-new").value, f.querySelector("#cp-new2").value);
      sb.disabled = false;
      if (err){ say(err, true); return; }
      if (typeof closeSheet === "function") closeSheet();
      if (typeof toast === "function") toast("Zapisano nowe hasło.");
    });
    w.querySelector("#cp-mail").onclick = async () => {
      try { await sendPasswordResetEmail(auth, ACC.email, {url:location.origin + location.pathname}); say(`Wysłaliśmy link do ustawienia nowego hasła na ${ACC.email}.`); }
      catch (e){ say(authErr(e), true); }
    };
  }, {noFocus:true});
};
window.INW_SIGNOUT = async () => { try { await signOut(auth); } finally { location.reload(); } };
window.INW_DB = {fs, doc, setDoc, deleteDoc, getDoc, deleteField};
