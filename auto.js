// Wypożyczalnia Hufca: samochody i karty drogowe (22.12).
// Przejazdy leżą w dokumencie samochodu (items/<id>.trips.<idPrzejazdu>), więc nie potrzebują osobnych reguł w Firebase,
// widzi je tylko biuro i admin, a katalog drużynowych ich nie dostaje. Karta z wypożyczenia ma id „w_<id wypożyczenia>”:
// Karta = jeden wyjazd: daty (godziny opcjonalnie), a w środku odcinki „skąd – dokąd” ze stanem licznika, jak na papierowym wzorze hufca.
// po cofnięciu i ponownym zwrocie poprawia się ta sama karta, a nie powstaje druga.
(function(){
  const isCar = i => !!(i && i.car && i.car.on);
  const tripId = loan => "w_" + loan;
  const firstRow = t => (t.rows || [])[0] || {};
  const lastRow = t => (t.rows || [])[(t.rows || []).length - 1] || {};
  const startOf = t => `${t.d1 || ""} ${t.t1 || ""}`.trim();
  const kmOf = r => Math.max(0, (+r.km2 || 0) - (+r.km1 || 0));
  const kmSum = t => (t.rows || []).reduce((s, r) => s + kmOf(r), 0);
  const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  function tripsOf(i){
    const m = i && i.trips && typeof i.trips === "object" ? i.trips : {};
    return Object.entries(m).filter(([, t]) => t && Array.isArray(t.rows) && t.rows.length).map(([id, t]) => ({...t, id})).sort((a, b) => String(b.d1).localeCompare(String(a.d1)) || firstRow(b).km1 - firstRow(a).km1);
  }
  // stan licznika po przejeździe poprzedzającym podaną datę i licznik (bez nich: po ostatnim w ogóle)
  function kmBefore(i, skip, date, km){
    const p = tripsOf(i).find(t => t.id !== skip && (!date || t.d1 < date || (t.d1 === date && (km === "" || km == null || firstRow(t).km1 < +km))));
    return p ? lastRow(p).km2 : null;
  }
  // ostatni znany stan: z kart albo z samego zwrotu (gdy kartę odłożono na później)
  function lastKm(i){
    const v = [kmBefore(i), ...S.loans.filter(l => l.itemId === i.id && l.kmBack != null).map(l => +l.kmBack)].filter(x => x !== null);
    return v.length ? Math.max(...v) : null;
  }
  const loanPreset = (i, l) => ({driver:l.returnedBy || l.to || "", purpose:l.purpose || "", unit:unitTxt(l), d1:l.out ? ymdOf(new Date(l.out)) : todayYMD(), d2:l.back ? ymdOf(new Date(l.back)) : todayYMD(), rows:[{km1:l.kmOut ?? kmBefore(i, tripId(l.id), l.out ? ymdOf(new Date(l.out)) : "") ?? "", km2:l.kmBack ?? ""}]});

  /* ---------- pola przejazdu (zwrot i osobny formularz) ---------- */
  const MAX_ROWS = 24;
  // przy trasie wpisuje się tylko kilometry; stany licznika każdej trasy liczą się od licznika początkowego (pomysł z testów)
  function rowHTML(r){
    return `<div class="car-row">
      <div class="car-row-h"><b data-r="no"></b><button type="button" class="btn btn-sm btn-ghost btn-danger" data-r="rm">Usuń trasę</button></div>
      <div class="field" data-r="d-f" hidden><label>Data<input data-r="d" type="date" value="${esc(r.d || "")}"></label></div>
      <div class="car-leg"><div class="field"><label>Skąd – dokąd<input data-r="route" maxlength="120" placeholder="np. Jelenia Góra – Piechowice" value="${esc(r.route || "")}"></label></div>
      <div class="field"><label>Ile km<input data-r="km" type="number" inputmode="numeric" min="0" max="99999" value="${r.km != null ? esc(r.km) : r.km2 != null && r.km2 !== "" && r.km1 !== "" ? kmOf(r) : ""}"></label></div></div>
      <div class="field"><label>Inny kierowca tej trasy<input data-r="drv" maxlength="80" list="dl-car-people" autocomplete="off" placeholder="puste = kierowca z karty" value="${esc(r.drv || "")}"></label></div></div>`;
  }
  function countersHTML(t){
    const f = (k, lab, v) => `<div class="field"><label>${lab}<input data-c="${k}" type="number" inputmode="numeric" min="0" max="9999999" value="${esc(v ?? "")}"></label></div>`;
    return `<div class="car-cnt"><div class="grid2">${f("k1", "Licznik początkowy", t.k1 ?? firstRow(t).km1)}${f("k2", "Licznik końcowy", t.k2 ?? lastRow(t).km2)}</div><p class="hint" data-c="gap" aria-live="polite"></p></div>`;
  }
  function fieldsHTML(t){
    const f = (k, lab, type) => `<div class="field"><label>${lab}<input data-c="${k}" type="${type}" value="${esc(t[k] || "")}"></label></div>`;
    return `<div class="field"><label>Imię i nazwisko kierowcy<input data-c="driver" maxlength="80" list="dl-car-people" autocomplete="off" value="${esc(t.driver || "")}"></label></div>
      <div class="field"><label>Cel wyjazdu<input data-c="purpose" maxlength="160" placeholder="np. transport sprzętu na biwak" value="${esc(t.purpose || "")}"></label></div>
      <datalist id="dl-car-people">${peopleList().map(p => `<option value="${esc(p)}">`).join("")}</datalist>
      <div class="grid2">${f("d1", "Data wyjazdu", "date")}${f("t1", "Godzina (opcjonalnie)", "time")}${f("d2", "Data powrotu", "date")}${f("t2", "Godzina (opcjonalnie)", "time")}</div>
      <div class="car-rows">${t.rows.map(rowHTML).join("")}</div>
      <div><button type="button" class="btn btn-sm" data-c="add">${IC.plus}<span>Dodaj trasę</span></button></div>
      <p class="car-sum" data-c="sum" aria-live="polite"></p>
      <div class="car-ok" data-c="ok-f" hidden><label class="check"><input type="checkbox" data-c="ok"> <span data-c="ok-t"></span></label><p class="hint">Sprawdź w aucie. Jeśli licznik pokazuje co innego, popraw „Licznik końcowy”.</p></div>`;
  }
  const cval = (box, k) => box.querySelector(`[data-c="${k}"]`).value.trim();
  const val = (row, k) => row.querySelector(`[data-r="${k}"]`).value.trim();
  // różnica między sumą tras a licznikiem; null, gdy liczników jeszcze nie ma
  const diffTxtKm = d => d > 0 ? `Brakuje ${num(d)} km względem licznika.` : `O ${num(-d)} km za dużo względem licznika.`;
  // root: element z licznikami (przy zwrocie są poza częścią, którą można odłożyć na później)
  function mount(box, itemId, skip, root = box){
    const wrap = box.querySelector(".car-rows");
    const upd = () => {
      const rows = [...wrap.children], d1 = cval(box, "d1"), d2 = cval(box, "d2"), days = !!(d1 && d2 && d1 !== d2);
      // karta z kilku dni: data przy każdym przejeździe; pierwszy podpowiada dzień wyjazdu, dopóki ktoś go nie zmieni
      const f0 = rows[0].querySelector('[data-r="d"]'); if (!f0.value || f0.value === box.dataset.d1) f0.value = d1; box.dataset.d1 = d1;
      rows.forEach((row, n) => {
        row.querySelector('[data-r="no"]').textContent = rows.length > 1 ? `Trasa ${n + 1}` : "Trasa";
        row.querySelector('[data-r="rm"]').hidden = rows.length < 2;
        row.querySelector('[data-r="d-f"]').hidden = !days;
      });
      // licznik końcowy podpowiada się sam (początkowy + kilometry tras), dopóki ktoś go nie wpisze; wtedy trzeba potwierdzić, że zgadza się z autem
      const e2 = root.querySelector('[data-c="k2"]'), kms = rows.map(x => x.querySelector('[data-r="km"]')).filter(x => x.value !== "" && !x.dataset.auto);
      if ((!e2.value || e2.dataset.auto) && document.activeElement !== e2){
        e2.value = cval(root, "k1") !== "" && kms.length ? +cval(root, "k1") + kms.reduce((n, x) => n + +x.value, 0) : "";
        if (e2.value) e2.dataset.auto = "1"; else delete e2.dataset.auto;
      }
      const okF = box.querySelector('[data-c="ok-f"]'), ok = box.querySelector('[data-c="ok"]'), guess = e2.dataset.auto ? e2.value : "";
      if (okF.dataset.v !== guess){ okF.dataset.v = guess; ok.checked = false; }
      okF.hidden = !guess; if (guess) box.querySelector('[data-c="ok-t"]').textContent = `Tak, licznik w aucie pokazuje ${num(guess)} km`;
      const a = cval(root, "k1"), b = cval(root, "k2"), all = a !== "" && b !== "" && +b >= +a ? b - a : null;
      const gap = root.querySelector('[data-c="gap"]'), prev = kmBefore(S.items.get(itemId), skip, d1, a), off = a !== "" && prev !== null && +prev !== +a;
      gap.textContent = off ? `Uwaga: poprzednia karta kończy się na ${num(prev)} km.` : ""; gap.classList.toggle("t-warn", off);
      // jedna trasa: kilometry same z liczników, dopóki ktoś ich nie wpisze ręcznie
      const k0 = rows[0].querySelector('[data-r="km"]');
      if (rows.length === 1 && all !== null && !guess && (!k0.value || k0.dataset.auto) && document.activeElement !== k0){ k0.value = all; k0.dataset.auto = "1"; }
      const some = rows.some(x => val(x, "km") !== ""), sum = rows.reduce((n, x) => n + (+val(x, "km") || 0), 0), el = box.querySelector('[data-c="sum"]');
      el.textContent = !some ? "" : all === null || guess ? `Razem trasy: ${num(sum)} km.` : `Razem trasy: ${num(sum)} km, z licznika: ${num(all)} km. ${sum === all ? "Zgadza się." : diffTxtKm(all - sum)}`;
      el.className = "car-sum" + (some && all !== null && !guess ? (sum === all ? " t-ok" : " t-warn") : "");
      box.querySelector('[data-c="add"]').hidden = rows.length >= MAX_ROWS;
    };
    root.addEventListener("input", e => { if (e.target.dataset.r === "km" || e.target.dataset.c === "k2") delete e.target.dataset.auto; upd(); });
    root.querySelector('[data-c="k2"]').addEventListener("blur", upd);
    box.addEventListener("click", e => {
      if (e.target.closest('[data-c="add"]')){
        const l = wrap.lastElementChild, lk = l.querySelector('[data-r="km"]');
        delete lk.dataset.auto; // kilometry wcześniejszej trasy zostają, nigdy ich nie czyścimy
        wrap.insertAdjacentHTML("beforeend", rowHTML({route:(p => p.length > 1 ? p[p.length - 1].trim() + " – " : "")(val(l, "route").split(/\s[–-]\s/))}));
        upd();
        wrap.lastElementChild.querySelector('[data-r="route"]').focus();
      } else if (e.target.closest('[data-r="rm"]')){ e.target.closest(".car-row").remove(); upd(); }
    });
    { // jedna trasa z kilometrami wyliczonymi z liczników: po poprawieniu licznika przeliczą się same
      const k0 = wrap.querySelector('[data-r="km"]'), a = cval(root, "k1"), b = cval(root, "k2");
      if (wrap.children.length === 1 && !root.querySelector('[data-c="k2"]').dataset.auto && a !== "" && b !== "" && (k0.value === "" || +k0.value === b - a)) k0.dataset.auto = "1";
    }
    upd();
  }
  // zwraca dane albo null (i pokazuje, czego brakuje)
  function read(box, root = box){
    const fail = (el, msg) => { el.setAttribute("aria-invalid", "true"); el.focus(); el.addEventListener("input", () => el.removeAttribute("aria-invalid"), {once:true}); toast(msg, "err"); return null; };
    const drv = box.querySelector('[data-c="driver"]'); if (!drv.value.trim()) return fail(drv, "Podaj kierowcę.");
    const el = k => box.querySelector(`[data-c="${k}"]`), d1 = cval(box, "d1"), d2 = cval(box, "d2"), t1 = cval(box, "t1"), t2 = cval(box, "t2");
    if (!d1) return fail(el("d1"), "Podaj datę wyjazdu.");
    if (!d2) return fail(el("d2"), "Podaj datę powrotu.");
    if (d2 < d1) return fail(el("d2"), "Powrót nie może być przed wyjazdem.");
    if (d1 === d2 && t1 && t2 && t2 < t1) return fail(el("t2"), "Powrót nie może być przed wyjazdem.");
    const e1 = root.querySelector('[data-c="k1"]'), e2 = root.querySelector('[data-c="k2"]');
    if (!e1.value.trim()) return fail(e1, "Podaj licznik początkowy.");
    const k1 = clampInt(e1.value, 0, 9999999);
    let at = k1; const rows = [];
    for (const row of box.querySelectorAll(".car-row")){
      for (const [k, m] of [["route", "Wpisz trasę: skąd – dokąd."], ["km", "Podaj, ile km miała ta trasa."]]) if (!val(row, k)) return fail(row.querySelector(`[data-r="${k}"]`), m);
      const de = row.querySelector('[data-r="d"]'), d = d1 === d2 ? d1 : de.value, q = rows[rows.length - 1];
      if (!d) return fail(de, "Podaj datę tej trasy.");
      if (d < d1 || d > d2) return fail(de, "Data trasy musi być między wyjazdem a powrotem.");
      if (q && d < q.d) return fail(de, "Ta trasa jest wcześniej niż poprzednia. Wpisz je po kolei.");
      const x = {d, route:val(row, "route"), km1:at, km2:at + clampInt(val(row, "km"), 0, 99999), drv:val(row, "drv")};
      rows.push(x); at = x.km2;
    }
    if (!e2.value.trim()) return fail(e2, "Podaj licznik końcowy.");
    const k2 = clampInt(e2.value, 0, 9999999), ok = box.querySelector('[data-c="ok"]');
    if (k2 < k1) return fail(e2, "Licznik końcowy jest mniejszy niż początkowy.");
    if (e2.dataset.auto && !ok.checked) return fail(ok, `Sprawdź licznik w aucie i potwierdź: ${num(k2)} km.`);
    if (at !== k2){ const ks = box.querySelectorAll('[data-r="km"]'); return fail(ks[ks.length - 1], diffTxtKm(k2 - at)); }
    return {driver:drv.value.trim(), purpose:cval(box, "purpose"), d1, t1, d2, t2, rows};
  }
  async function save(itemId, id, data, isNew){
    const i = S.items.get(itemId), t = {...data, at:now(), by:S.me.id};
    await retry(() => S.db.doc("items/" + itemId).update({trips:{[id]:t}}));
    logEv("item", `${isNew ? "Karta drogowa" : "Poprawiono kartę drogową"}: ${i ? i.name : "samochód"}`, {item:itemId, loan:data.loan || "", unit:data.unit || "", d:`${data.driver} · ${data.rows.map(r => r.route).join("; ")} · licznik ${lastRow(data).km2} km · ${kmSum(data)} km`});
    if (i) i.trips = {...(i.trips || {}), [id]:t};
  }

  /* ---------- zdjęcia licznika (tylko samochód): przy wydaniu loans.kmPhotoOut, przy zwrocie loans.kmPhotoBack ---------- */
  const shotHTML = (id, url) => `<div class="photo-mini car-shot"><label class="btn btn-sm" for="${id}">${IC.camera}<span>${url ? "Zmień zdjęcie licznika" : "Zdjęcie licznika"}</span></label><input id="${id}" class="vh" type="file" accept="image/*" data-car-shot><img class="photo-prev sm" alt="Zdjęcie licznika"${url ? ` src="${url}"` : " hidden"}></div>`;
  function shotShow(inp, f){
    const box = inp.closest(".car-shot"), img = box.querySelector("img"), url = URL.createObjectURL(f);
    img.src = url; img.hidden = false; box.querySelector("label span").textContent = "Zmień zdjęcie licznika"; return url;
  }
  const upShot = async f => (await S.assets.upload(await compressImage(f), {type:"image/jpeg"})).id;
  function lendHTML(i, r, k, planMode){ 
    if (!isCar(i) || planMode) return "";
    const last = lastKm(i);
    return `<div class="field"><label for="ld-kmn-${k}">Przebieg przy wydaniu (km) <span class="opt">(opcjonalnie)</span></label><input id="ld-kmn-${k}" type="number" inputmode="numeric" min="0" max="9999999" data-car-km value="${esc(r.kmOut ?? "")}">${last !== null ? `<p class="hint">Ostatni zapisany stan licznika: ${num(last)} km.</p>` : ""}</div>${S.assets ? shotHTML(`ld-km-${k}`, r.kmUrl) : ""}`;
  }
  function lendMount(form, st){
    form.addEventListener("input", e => { if (!e.target.matches("[data-car-km]")) return; const r = st.rows[+e.target.closest(".lrow").dataset.k]; if (r) r.kmOut = e.target.value.trim(); });
    form.addEventListener("change", e => {
      const t = e.target; if (!t.matches("[data-car-shot]")) return;
      const r = st.rows[+t.closest(".lrow").dataset.k], f = t.files && t.files[0]; if (!r || !f) return;
      r.kmFile = f; r.kmPhoto = null; r.kmUrl = shotShow(t, f);
    });
  }
  const lendData = r => isCar(S.items.get(r.itemId)) ? {...(r.kmPhoto ? {kmPhotoOut:r.kmPhoto} : {}), ...(r.kmOut ? {kmOut:clampInt(r.kmOut, 0, 9999999)} : {})} : {};
  // wgrywa zdjęcia, zanim powstanie wypożyczenie; przy ponowieniu nie wgrywa drugi raz
  async function lendUpload(rows){ for (const r of rows) if (r.kmFile && !r.kmPhoto && isCar(S.items.get(r.itemId))) r.kmPhoto = await upShot(r.kmFile); }
  async function returnUpload(x){ if (x.r.kmFile && !x.r.kmPhoto && x.got > 0) x.r.kmPhoto = await upShot(x.r.kmFile); return x.got > 0 ? x.r.kmPhoto || (isCar(x.r.i) && (draftOf(reqOf(x.cur)) || {}).photo) || null : null; }
  const figs = list => list.filter(x => x[1]).map(([cap, id]) => `<figure class="car-fig"><figcaption class="flabel">${cap}</figcaption><img class="photo"${blobSrc(id)} data-blob="${esc(id)}" alt="${cap}"></figure>`).join("");
  const loanFigs = l => figs([["Licznik przy wydaniu", l && l.kmPhotoOut], ["Licznik przy zwrocie", l && l.kmPhotoBack]]);
  function shotsSheet(a, b){ openSheet("Zdjęcia licznika", `<div class="f">${figs([["Przy wydaniu", a], ["Przy zwrocie", b]])}</div>`, null, {noFocus:true}); }
  function loanBtn(l){ return l.kmPhotoOut || l.kmPhotoBack ? `<button type="button" class="btn" data-act="car-shots" data-a="${esc(l.kmPhotoOut || "")}" data-b="${esc(l.kmPhotoBack || "")}">${IC.image}<span>Zdjęcia licznika</span></button>` : ""; }

  /* ---------- zwrot ---------- */
  function returnHTML(i, l, k){
    if (!isCar(i)) return "";
    const old = tripsOf(i).find(t => t.id === tripId(l.id));
    const dr = old ? null : draftOf(reqOf(l)), t = old || withDraft(loanPreset(i, l), dr);
    return `<fieldset class="field fs car-ret" data-car="${k}"><legend class="flabel">Karta drogowa</legend>
      ${draftNote(l, dr)}
      ${figs([["Licznik przy wydaniu", l.kmPhotoOut], ["Licznik przy oddaniu (od kierowcy)", dr && dr.photo]])}
      ${countersHTML(t)}
      ${S.assets ? shotHTML(`rt-km-${k}`) : ""}
      <label class="check"><input type="checkbox" data-c="later"> uzupełnię później</label>
      <div class="car-f">${fieldsHTML(t)}</div></fieldset>`;
  }
  function returnMount(w, rs){
    rs.forEach((r, k) => {
      const box = w.querySelector(`[data-car="${k}"]`); if (!box) return;
      const inp = box.querySelector("[data-car-shot]");
      if (inp) inp.addEventListener("change", () => { const p = inp.files && inp.files[0]; if (p){ r.kmFile = p; r.kmPhoto = null; shotShow(inp, p); } });
      box.querySelectorAll('[data-c="k1"],[data-c="k2"]').forEach(x => x.addEventListener("input", () => { x.dataset.user = "1"; }));
      const f = box.querySelector(".car-f"); mount(f, r.i.id, tripId(r.l.id), box);
      box.querySelector('[data-c="later"]').addEventListener("change", e => { f.hidden = e.target.checked; });
    });
  }
  // undefined = nie dotyczy, null = popraw pola
  function returnRead(sec){
    const box = sec.querySelector("[data-car]"); if (!box || box.querySelector('[data-c="later"]').checked) return undefined;
    return read(box.querySelector(".car-f"), box);
  }
  // liczniki do wypożyczenia: {kmBack, kmOut}, puste gdy nic nie podano, albo false (popraw)
  function returnKm(sec){
    const box = sec.querySelector("[data-car]"); if (!box) return {};
    const e1 = box.querySelector('[data-c="k1"]'), e2 = box.querySelector('[data-c="k2"]'), n = e => e.value.trim() ? clampInt(e.value, 0, 9999999) : null, a = n(e1), b = e2.dataset.auto && !box.querySelector('[data-c="ok"]').checked ? null : n(e2);
    if (a !== null && b !== null && b < a){ e2.setAttribute("aria-invalid", "true"); e2.focus(); e2.addEventListener("input", () => e2.removeAttribute("aria-invalid"), {once:true}); toast("Licznik końcowy jest mniejszy niż początkowy.", "err"); return false; }
    return {...(b !== null ? {kmBack:b} : {}), ...(a !== null && e1.dataset.user ? {kmOut:a} : {})};
  }
  async function returnSave(l, data, shot){
    const i = S.items.get(l.itemId), id = tripId(l.id);
    await save(l.itemId, id, {...data, loan:l.id, unit:unitTxt(l), ph1:l.kmPhotoOut || null, ph2:shot || l.kmPhotoBack || null}, !(i && i.trips && i.trips[id]));
    return {item:l.itemId, id};
  }
  function savedSheet(list){
    if (!list.length) return;
    setTimeout(() => openSheet("Zwrot przyjęty", `<div class="f"><p class="lead">Karta drogowa jest zapisana przy samochodzie.</p>${list.map(x => `<button type="button" class="btn btn-big" data-act="car-pdf" data-id="${x.item}" data-trip="${esc(x.id)}">${IC.download}<span>Pobierz kartę drogową (PDF)</span></button>`).join("")}<div class="form-actions"><button type="button" class="btn btn-primary" data-act="close-sheet">Gotowe</button></div></div>`, null, {noFocus:true}), 0);
  }

  /* ---------- karta wypełniana przez drużynowego (22.12) ----------
     Biuro (synchronizacja wniosków) wpisuje do wniosku carInfo: auto, licznik przy wydaniu i czy karta jest już przyjęta.
     Drużynowy zapisuje tylko carDraft w swoim wniosku; do historii auta karta trafia dopiero, gdy biuro ją zatwierdzi. */
  const DRAFT_DAYS = 30; // tyle dni po zwrocie jeszcze przypominamy
  function reqInfo(loans){
    const l = loans.filter(x => isCar(S.items.get(x.itemId))).sort((a, b) => (b.open ? 1 : 0) - (a.open ? 1 : 0) || String(b.out || "").localeCompare(String(a.out || "")))[0];
    if (!l) return null;
    const i = S.items.get(l.itemId), old = !l.open && l.back && (Date.now() - new Date(l.back).getTime()) > DRAFT_DAYS * 864e5;
    return {itemId:l.itemId, loan:l.id, name:i.name, km:l.kmOut ?? null, d1:l.out ? ymdOf(new Date(l.out)) : "", returned:!l.open, d2:l.back ? ymdOf(new Date(l.back)) : "", k2:l.kmBack ?? null, closed:!!(tripsOf(i).some(t => t.id === tripId(l.id)) || old)};
  }
  const str = (v, n) => typeof v === "string" || typeof v === "number" ? String(v).slice(0, n) : "";
  function draftOf(r){
    const d = r && r.carDraft; if (!d || typeof d !== "object") return null;
    const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, MAX_ROWS).filter(x => x && typeof x === "object").map(x => ({d:str(x.d, 10), route:str(x.route, 120), km:str(x.km, 6), drv:str(x.drv, 80)}));
    return {driver:str(d.driver, 80), purpose:str(d.purpose, 160), d1:str(d.d1, 10), t1:str(d.t1, 5), d2:str(d.d2, 10), t2:str(d.t2, 5), k1:str(d.k1, 7), k2:str(d.k2, 7), photo:str(d.photo, 60), done:d.done === true, rows:rows.length ? rows : [{}]};
  }
  // biuro dostaje dane kierowcy; licznik końcowy zostaje do potwierdzenia przy aucie (podpowie się z tras)
  function withDraft(p, d){
    if (!d) return p;
    return {...p, driver:d.driver || p.driver, purpose:d.purpose || p.purpose, d1:d.d1 || p.d1, t1:d.t1, d2:d.d2 || p.d2, t2:d.t2, k1:d.k1 || firstRow(p).km1, k2:lastRow(p).km2 || "", rows:d.rows};
  }
  function draftReady(l){ const d = draftOf(reqOf(l)); return !!(d && d.done); }
  function draftNote(l, d){
    if (d) return `<p class="hint ${d.done ? "" : "t-warn"}">${d.done ? "Kartę wypełnił kierowca. Sprawdź ją i potwierdź licznik w aucie." : "Kierowca zaczął kartę, ale jej nie skończył. Możesz ją dokończyć albo zaznaczyć „uzupełnię później”, wtedy dalej będzie widział przypomnienie."}</p>`;
    const r = reqOf(l); return r && r.uid && l.open ? `<p class="hint">Kierowca jeszcze nie wypełnił karty. Jeśli zaznaczysz „uzupełnię później”, zrobi to sam w swoich wnioskach.</p>` : "";
  }
  // dopisek w mailu z przypomnieniem o zwrocie
  function mailLine(ls){ return ls.some(l => isCar(S.items.get(l.itemId)) && (reqOf(l) || {}).uid && !draftReady(l)) ? "\n\nPamiętaj też o karcie drogowej: wypełnisz ją w aplikacji, w zakładce „Moje wnioski”." : ""; }
  function pendingCards(){ return S.loans.filter(l => { const i = S.items.get(l.itemId); return isCar(i) && !l.open && !tripsOf(i).some(t => t.id === tripId(l.id)) && draftReady(l); }); }

  // --- strona drużynowego ---
  const druzOpen = r => !!(r && r.carInfo && !r.carInfo.closed && ["wydany", "czesciowo", "zwrocony"].includes(r.status));
  function druzTodo(){ return (S.myreq || []).filter(r => druzOpen(r) && !(draftOf(r) || {}).done); }
  function druzBanner(){
    return druzTodo().map(r => { const d = draftOf(r), c = r.carInfo;
      const n = d ? d.rows.filter(x => x.route || x.km).length : 0;
      const txt = d ? `Masz zaczętą kartę (${n} ${pl(n, "trasa", "trasy", "tras")}). ${c.returned ? "Auto już oddane, dokończ ją." : "Dopisuj kolejne trasy, a przed oddaniem auta ją zakończ."}` : c.returned ? "Auto już oddane, a karty jeszcze nie ma. Wypełnij ją teraz." : "Wpisuj trasy na bieżąco albo wypełnij kartę przed oddaniem auta.";
      return `<section class="car-todo${c.returned ? " late" : ""}" role="status"><div><b>Karta drogowa: ${esc(c.name)}</b><p>${esc(txt)}</p></div><button type="button" class="btn btn-primary" data-act="car-draft" data-id="${esc(r.id)}">${d ? "Dokończ kartę" : "Wypełnij kartę"}</button></section>`; }).join("");
  }
  // wiersz przy wniosku w „Moich wnioskach”
  function druzReq(r){
    if (!r.carInfo) return "";
    if (r.carInfo.closed) return draftOf(r) ? `<p class="meta">Karta drogowa przyjęta przez biuro.</p>` : "";
    if (!druzOpen(r)) return "";
    const d = draftOf(r);
    return `<p class="meta">${d && d.done ? `<span class="t-ok">Karta drogowa gotowa.</span> Biuro zatwierdzi ją ${r.carInfo.returned ? "i dopisze do auta" : "przy zwrocie auta"}.` : `<span class="t-warn">${d ? "Karta drogowa zaczęta." : "Karta drogowa do wypełnienia."}</span>`}</p><div class="actions"><button type="button" class="btn btn-sm${d && d.done ? "" : " btn-primary"}" data-act="car-draft" data-id="${esc(r.id)}">${d ? (d.done ? "Popraw kartę drogową" : "Dokończ kartę drogową") : "Wypełnij kartę drogową"}</button></div>`;
  }
  function draftForm(reqId){
    const r = (S.myreq || []).find(x => x.id === reqId); if (!druzOpen(r)){ toast("Biuro przyjęło już tę kartę."); return; }
    const c = r.carInfo, d = draftOf(r), st = {file:null, photo:d ? d.photo : ""};
    const t = d || {driver:r.resp || r.name || "", purpose:r.purpose || "", d1:c.d1 || todayYMD(), t1:"", d2:c.d2 || todayYMD(), t2:"", rows:[{}]};
    const k1 = t.k1 || (c.km ?? ""), k2 = t.k2 || (c.k2 ?? "");
    openSheet("Karta drogowa", `<form class="f" novalidate><p class="sheet-lead">${esc(c.name)}</p>
      <p class="hint">Możesz zapisać niedokończoną kartę i dopisywać trasy w trakcie wyjazdu. Gdy wszystko jest wpisane, kliknij „Karta gotowa”.</p>
      ${countersHTML({k1, k2, rows:t.rows})}
      ${fieldsHTML(t)}
      ${figs([["Licznik przy oddaniu", st.photo]])}
      ${S.assets ? shotHTML("cd-shot") : ""}
      <div class="form-actions"><button type="submit" class="btn" data-save="part">Zapisz, dokończę później</button><button type="submit" class="btn btn-primary" data-save="done">Karta gotowa</button></div></form>`, w => {
      const f = w.querySelector("form");
      // licznik końcowy wyliczony wcześniej z tras rośnie dalej z kolejnymi trasami (chyba że biuro wpisało go przy zwrocie)
      const kmAll = t.rows.reduce((n, x) => n + (+x.km || 0), 0);
      if (d && c.k2 == null && k1 !== "" && k2 !== "" && kmAll && +k2 === +k1 + kmAll) f.querySelector('[data-c="k2"]').dataset.auto = "1";
      mount(f, c.itemId, "");
      const inp = f.querySelector("[data-car-shot]");
      if (inp) inp.addEventListener("change", () => { const p = inp.files && inp.files[0]; if (p){ st.file = p; shotShow(inp, p); } });
      onSubmit(w, async sub => {
        const done = !sub || sub.dataset.save !== "part"; if (done && !read(f)) return false;
        if (st.file){ st.photo = await upShot(st.file); st.file = null; }
        const e2 = f.querySelector('[data-c="k2"]'), guess = e2.dataset.auto && !f.querySelector('[data-c="ok"]').checked;
        const one = cval(f, "d1") === cval(f, "d2");
        const doc = {driver:cval(f, "driver"), purpose:cval(f, "purpose"), d1:cval(f, "d1"), t1:cval(f, "t1"), d2:cval(f, "d2"), t2:cval(f, "t2"), k1:cval(f, "k1"), k2:guess ? "" : cval(f, "k2"), photo:st.photo || "", done, at:now(),
          rows:[...f.querySelectorAll(".car-row")].map(x => ({d:one ? cval(f, "d1") : val(x, "d"), route:val(x, "route"), km:x.querySelector('[data-r="km"]').dataset.auto && !done ? "" : val(x, "km"), drv:val(x, "drv")}))};
        await retry(() => S.db.doc("requests/" + reqId).update({carDraft:doc, updatedAt:now()}));
        toast(done ? "Karta gotowa. Biuro ją zatwierdzi." : "Zapisano. Przypomnę o dokończeniu."); scheduleRender(); return true;
      });
    }, {noFocus:true});
  }

  /* ---------- karta samochodu ---------- */
  function sectionHTML(i){
    if (!isCar(i)) return "";
    const ts = tripsOf(i), have = new Set(ts.map(t => t.id));
    const miss = S.loans.filter(l => l.itemId === i.id && !l.open && !have.has(tripId(l.id)));
    const btn = (act, id, label) => `<button type="button" class="btn btn-sm" data-act="${act}" data-id="${i.id}" data-trip="${esc(id)}">${label}</button>`;
    return `<section class="sec"><div class="sec-head"><h2 class="sec-title">Przejazdy i karty drogowe<span class="n">${ts.length}</span></h2>${S.canWrite ? `<button type="button" class="btn btn-sm" data-act="car-add" data-id="${i.id}">${IC.plus}<span>Dodaj przejazd</span></button>` : ""}</div>
      ${ts.length > 1 ? `<div class="actions"><button type="button" class="btn btn-sm" data-act="car-bulk" data-id="${i.id}">${IC.download}<span>Kilka kart w jednym PDF</span></button></div>` : ""}
      ${ts.length ? `<p class="meta">Ostatni stan licznika: <b>${num(lastRow(ts[0]).km2)} km</b></p>` : ""}
      ${miss.length || ts.length ? `<div class="list">${miss.map(l => `<div class="row car-line"><div class="row-main"><div class="row-title">${esc([l.to, unitTxt(l)].filter(Boolean).join(", ") || "Wypożyczenie")}</div><div class="row-sub">${esc(fmtDate(l.out))} → ${esc(fmtDate(l.back))} · <span class="t-warn">${draftReady(l) ? "karta od kierowcy czeka na zatwierdzenie" : "brak karty drogowej"}</span></div></div>${S.canWrite ? btn("car-fill", l.id, draftReady(l) ? "Sprawdź i zatwierdź" : "Uzupełnij") : ""}</div>`).join("")}
      ${ts.map(t => `<div class="row car-line"><div class="row-main"><div class="row-title">${esc(t.rows.map(r => r.route).join("; "))}</div><div class="row-sub ml">${esc([rangeTxt(t.d1, t.d2), t.driver, t.unit, `${num(kmSum(t))} km (${num(firstRow(t).km1)} → ${num(lastRow(t).km2)})`].filter(Boolean).join(" · "))}</div></div><div class="car-btns">${S.canWrite ? btn("car-edit", t.id, "Edytuj") : ""}${t.ph1 || t.ph2 ? `<button type="button" class="btn btn-sm" data-act="car-shots" data-a="${esc(t.ph1 || "")}" data-b="${esc(t.ph2 || "")}">Zdjęcia</button>` : ""}${btn("car-pdf", t.id, "Karta PDF")}</div></div>`).join("")}</div>` : `<p class="muted">Nie ma jeszcze żadnego przejazdu. Dopisze się przy zwrocie albo możesz go dodać ręcznie.</p>`}</section>`;
  }
  function form(itemId, id, loan){
    const i = S.items.get(itemId); if (!i) return;
    const old = id ? tripsOf(i).find(t => t.id === id) : null; if (id && !old) return;
    const t = old || (loan ? withDraft(loanPreset(i, loan), draftOf(reqOf(loan))) : {d1:todayYMD(), d2:todayYMD(), rows:[{km1:lastKm(i) ?? ""}]});
    const key = old ? old.id : loan ? tripId(loan.id) : "r_" + rid();
    const units = unitsList(), all = t.unit && !units.includes(t.unit) ? [...units, t.unit] : units;
    openSheet(old ? "Edytuj przejazd" : loan ? "Uzupełnij kartę drogową" : "Dodaj przejazd", `<form class="f" novalidate><p class="sheet-lead">${esc(i.name)}</p>${old ? figs([["Licznik przy wydaniu", old.ph1], ["Licznik przy zwrocie", old.ph2]]) : loanFigs(loan)}${loan ? draftNote(loan, draftOf(reqOf(loan))) : ""}
      <div class="field"><label for="car-unit">Jednostka <span class="opt">(opcjonalnie)</span></label><select id="car-unit"><option value="">— brak —</option>${all.map(u => `<option${u === t.unit ? " selected" : ""}>${esc(u)}</option>`).join("")}</select></div>
      ${countersHTML(t)}
      ${fieldsHTML(t)}
      <div class="form-actions">${old ? `<button type="button" class="btn btn-ghost btn-danger" data-act="car-del" data-id="${itemId}" data-trip="${esc(key)}">Usuń</button><span class="spacer"></span>` : ""}<button type="button" class="btn" data-act="close-sheet">Anuluj</button><button type="submit" class="btn btn-primary">Zapisz</button></div></form>`, w => {
      const f = w.querySelector("form"); mount(f, itemId, key);
      onSubmit(w, async () => {
        const d = read(f); if (!d) return false;
        await save(itemId, key, {...d, unit:w.querySelector("#car-unit").value, loan:old ? (old.loan || null) : loan ? loan.id : null, ph1:(old ? old.ph1 : loan && loan.kmPhotoOut) || null, ph2:(old ? old.ph2 : loan && loan.kmPhotoBack) || null}, !old);
        toast("Zapisano przejazd."); scheduleRender(); return true;
      });
    }, {noFocus:true});
  }
  function askDel(itemId, id){
    openSheet("Usunąć przejazd?", `<div class="f"><p class="lead">Przejazd i jego karta drogowa znikną z historii samochodu.</p><div class="form-actions"><button type="button" class="btn" data-act="close-sheet">Wróć</button><button type="button" class="btn btn-danger-solid" data-act="car-del-do" data-id="${itemId}" data-trip="${esc(id)}">Usuń przejazd</button></div></div>`, null, {noFocus:true});
  }
  async function del(itemId, id, b){
    const i = S.items.get(itemId), t = tripsOf(i).find(x => x.id === id); if (!t){ closeSheet(); return; }
    b.disabled = true;
    try {
      await retry(() => S.db.doc("items/" + itemId).update({trips:{[id]:null}}));
      logEv("item", `Usunięto przejazd: ${i.name}`, {item:itemId, d:`${startOf(t)} · ${t.driver} · ${t.rows.map(r => r.route).join("; ")} · ${firstRow(t).km1} → ${lastRow(t).km2} km`});
      if (i.trips) delete i.trips[id];
      closeSheet(); toast("Usunięto przejazd."); scheduleRender();
    } catch (e){ b.disabled = false; handleErr(e); }
  }

  /* ---------- wydruk: układ papierowej karty drogowej hufca ---------- */
  const dmy = v => String(v || "").split("-").reverse().join(".");
  const surname = n => String(n || "").trim().split(/\s+/).pop() || "";
  // jeden plik: każda karta na osobnej stronie, od najstarszej
  async function pdf(itemId, ids){
    const i = S.items.get(itemId), ts = i ? tripsOf(i).filter(x => ids.includes(x.id)).reverse() : []; if (!ts.length) return;
    if (!S.downloads){ toast("Pobieranie plików nie działa w tym widoku.", "err"); return; }
    toast(ts.length > 1 ? `Przygotowuję karty (${ts.length})…` : "Przygotowuję kartę…");
    try {
      await Promise.all([loadScript(JSPDF_URL), fontsReady()]);
      const W = 210, H = 297, k = 8, X = 18, TW = 174, cv = document.createElement("canvas"); cv.width = W * k; cv.height = H * k;
      const c = cv.getContext("2d");
      const doc = new window.jspdf.jsPDF({unit:"mm", format:"a4", orientation:"portrait", compress:true});
      const font = (sz, b) => { c.font = `${b ? 600 : 400} ${sz * k}px "IBM Plex Sans", Arial, sans-serif`; };
      const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1 * k, y1 * k); c.lineTo(x2 * k, y2 * k); c.stroke(); };
      // tekst mieści się w komórce: najpierw zawijanie, potem mniejsza czcionka
      const cell = (txt, x, y, w, h, o = {}) => {
        if (!o.open) c.strokeRect(x * k, y * k, w * k, h * k);
        if (txt === "" || txt == null) return;
        let sz = o.sz || 3.8, ls;
        for (;; sz -= 0.2){ font(sz, o.b); ls = String(txt).split("\n").flatMap(l => wrapText(c, l, (w - 3) * k, 9)); if (sz <= 2 || (ls.length * sz * 1.25 <= h - 0.6 && ls.every(l => c.measureText(l).width <= (w - 3) * k))) break; }
        c.textAlign = o.left ? "left" : "center";
        ls.forEach((l, n) => c.fillText(l, (o.left ? x + 1.5 : x + w / 2) * k, (y + h / 2 + (n - (ls.length - 1) / 2) * sz * 1.25) * k));
      };
      const when = (d, h) => dmy(d) + (h ? `, godz. ${h}` : "");
      for (const [pg, t] of ts.entries()){
      if (pg) doc.addPage("a4", "portrait");
      c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = c.strokeStyle = "#111"; c.lineWidth = 0.25 * k; c.textBaseline = "middle";
      let y = 16; const L = 68, D = 56, R = TW - L - D;
      cell("", X, y, L + D - 10, 22); cell("KARTA DROGOWA", X, y + 2, L + D - 10, 9, {open:1, sz:5.4}); cell(`z dnia: ${dmy(t.d2)}`, X, y + 12, L + D - 10, 7, {open:1, sz:4});
      cell("", X + L + D - 10, y, R + 10, 22); cell("Jednostka organizacyjna", X + L + D - 10, y + 1.5, R + 10, 6, {open:1, sz:3}); cell("ZHP Chorągiew Dolnośląska\nHufiec Karkonoski", X + L + D - 10, y + 8, R + 10, 12, {open:1, sz:3.6});
      y += 22;
      for (const [a, b] of [["NR REJESTRACYJNY", i.car.reg], ["MARKA I MODEL", i.car.model || i.name], ["IMIĘ I NAZWISKO KIEROWCY", t.driver], ["CEL WYJAZDU", t.purpose]]){ cell(a, X, y, L, 9.5, {b:1, sz:3.4}); cell(b, X + L, y, D + R, 9.5); y += 9.5; }
      cell("", X, y, L, 9); cell("DATA", X + L, y, D, 9, {b:1, sz:3.4}); cell("STAN LICZNIKA", X + L + D, y, R, 9, {b:1, sz:3.4}); y += 9;
      for (const [a, b, d] of [["WYJAZD", when(t.d1, t.t1), firstRow(t).km1], ["POWRÓT", when(t.d2, t.t2), lastRow(t).km2]]){ cell(a, X, y, L, 9.5, {b:1, sz:3.4}); cell(b, X + L, y, D, 9.5); cell(d, X + L + D, y, R, 9.5); y += 9.5; }
      cell("RAZEM PRZEBIEG W KM", X, y, L + D, 9.5, {b:1, sz:3.4}); cell(kmSum(t), X + L + D, y, R, 9.5, {b:1}); y += 9.5;
      cell("", X, y, TW, 13); cell("PODPIS KIEROWCY", X, y, L, 13, {open:1, b:1, sz:3.4}); y += 13 + 7;
      const days = t.d1 !== t.d2, cols = [["Lp.", 9], ...(days ? [["Data", 20]] : []), ["Nazwisko kierowcy", days ? 25 : 28], ["SKĄD – DOKĄD", days ? 42 : 57], ["Stan licznika przy wyjeździe", days ? 21 : 22], ["Stan licznika przy powrocie", days ? 21 : 22], ["Przebieg km", days ? 17 : 16], ["Podpis kierowcy", days ? 19 : 20]];
      let x = X; for (const [h, w] of cols){ cell(h, x, y, w, 12, {sz:3.1}); x += w; } y += 12;
      const n = Math.max(12, t.rows.length), rh = Math.min(9, (H - 14 - y) / n);
      for (let j = 0; j < n; j++){
        const q = t.rows[j]; x = X;
        const v = [`${j + 1}.`, ...(days ? [q ? dmy(q.d) : ""] : []), ...(q ? [surname(q.drv || t.driver), q.route, q.km1, q.km2, kmOf(q), ""] : ["", "", "", "", "", ""])];
        cols.forEach(([, w], m) => { cell(v[m], x, y + j * rh, w, rh, {sz:3.4, left:m === (days ? 3 : 2)}); x += w; });
      }
      // niewykorzystane wiersze przekreślone, tak jak robi się to na papierze
      if (t.rows.length < n){ c.lineWidth = 0.4 * k; const a = y + t.rows.length * rh, b = y + n * rh; line(X + 10, b - 1, X + TW - 1, a + 1); }
      doc.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, W, H, undefined, "FAST");
      }
      const a = ts[0], z = ts[ts.length - 1];
      await S.downloads.save({filename:ts.length > 1 ? `karty-drogowe-${a.d1}-do-${z.d2}.pdf` : `karta-drogowa-${a.d2}-${norm(surname(a.driver)).replace(/[^a-z0-9]+/g, "-")}.pdf`, data:doc.output("blob")});
    } catch (e){ if (!e || e.code !== "declined"){ console.error(e); toast("Nie udało się przygotować karty.", "err"); } }
  }

  const monthName = m => cap(new Intl.DateTimeFormat("pl-PL", {month:"long", year:"numeric"}).format(new Date(+m.slice(0, 4), +m.slice(5) - 1, 1)));
  function bulkSheet(itemId){
    const i = S.items.get(itemId), ts = tripsOf(i), months = [...new Set(ts.map(t => t.d2.slice(0, 7)))].sort().reverse();
    openSheet("Karty drogowe w jednym PDF", `<form class="f" novalidate><p class="hint">Każda karta będzie na osobnej stronie, od najstarszej.</p>
      <div class="field"><label for="car-m">Zaznacz karty</label><select id="car-m"><option value="*">Wszystkie</option>${months.map(m => `<option value="${m}">${esc(monthName(m))}</option>`).join("")}<option value="-">Żadne, wybiorę z listy</option></select></div>
      <div class="list">${ts.map(t => `<label class="row car-line car-pick"><input type="checkbox" value="${esc(t.id)}" data-m="${t.d2.slice(0, 7)}" checked><div class="row-main"><div class="row-title">${esc(rangeTxt(t.d1, t.d2))} · ${esc(t.driver)}</div><div class="row-sub">${esc(t.rows.map(r => r.route).join("; "))} · ${num(kmSum(t))} km</div></div></label>`).join("")}</div>
      <div class="form-actions"><button type="button" class="btn" data-act="close-sheet">Anuluj</button><button type="submit" class="btn btn-primary"></button></div></form>`, w => {
      const f = w.querySelector("form"), bx = [...f.querySelectorAll(".car-pick input")], sb = f.querySelector("[type=submit]");
      const upd = () => { const n = bx.filter(x => x.checked).length; sb.disabled = !n; sb.textContent = n ? `Pobierz PDF (${n} ${pl(n, "karta", "karty", "kart")})` : "Zaznacz karty"; };
      f.addEventListener("change", e => { if (e.target.id === "car-m") bx.forEach(x => { x.checked = e.target.value === "*" || x.dataset.m === e.target.value; }); upd(); });
      f.addEventListener("submit", async e => { e.preventDefault(); sb.disabled = true; await pdf(itemId, bx.filter(x => x.checked).map(x => x.value)); closeSheet(); });
      upd();
    }, {noFocus:true});
  }

  /* ---------- edycja przedmiotu ---------- */
  function itemHTML(i){
    const c = (i && i.car) || {};
    return `<label class="check"><input type="checkbox" id="f-car"${c.on ? " checked" : ""}> To samochód (karty drogowe)</label>
      <div class="grid2 stack" id="f-car-f"${c.on ? "" : " hidden"}><div class="field"><label for="f-car-model">Marka i model</label><input id="f-car-model" maxlength="80" value="${esc(c.model || "")}"></div><div class="field"><label for="f-car-reg">Nr rejestracyjny</label><input id="f-car-reg" maxlength="15" autocapitalize="characters" value="${esc(c.reg || "")}"></div></div>`;
  }
  function itemMount(w){ const c = w.querySelector("#f-car"); c.addEventListener("change", () => { w.querySelector("#f-car-f").hidden = !c.checked; }); }
  function itemRead(w, i){
    const on = w.querySelector("#f-car").checked; if (!on && !(i && i.car)) return {};
    return {car:{on, model:w.querySelector("#f-car-model").value.trim(), reg:w.querySelector("#f-car-reg").value.trim().toUpperCase()}};
  }
  function backupRows(){
    const out = [];
    for (const i of [...S.items.values(), ...S.archived.values()]) for (const t of tripsOf(i).reverse()) for (const r of t.rows) out.push([i.name, (i.car && i.car.reg) || "", t.d1, t.t1 || "", t.d2, t.t2 || "", r.d || "", r.route, t.purpose || "", r.drv || t.driver, t.unit || "", r.km1, r.km2, kmOf(r), t.loan ? "wypożyczenie" : "wpis ręczny"]);
    return out;
  }

  document.addEventListener("click", e => {
    const b = e.target.closest('[data-act^="car-"]'); if (!b) return;
    const id = b.dataset.id, trip = b.dataset.trip;
    switch (b.dataset.act){
      case "car-add": form(id); break;
      case "car-fill": { const l = findLoan(trip); if (l) form(id, null, l); break; }
      case "car-edit": form(id, trip); break;
      case "car-del": askDel(id, trip); break;
      case "car-del-do": del(id, trip, b); break;
      case "car-pdf": pdf(id, [trip]); break;
      case "car-draft": draftForm(id); break;
      case "car-shots": shotsSheet(b.dataset.a, b.dataset.b); break;
      case "car-bulk": bulkSheet(id); break;
    }
  });
  window.INW_CAR = {mailLine, reqInfo, pendingCards, druzBanner, druzTodo, druzReq, lendHTML, lendMount, lendData, lendUpload, returnUpload, loanBtn, returnHTML, returnMount, returnRead, returnKm, returnSave, savedSheet, sectionHTML, itemHTML, itemMount, itemRead, backupRows};
})();
