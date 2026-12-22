// Wypożyczalnia Hufca: samochody i karty drogowe (22.12).
// Przejazdy leżą w dokumencie samochodu (items/<id>.trips.<idPrzejazdu>), więc nie potrzebują osobnych reguł w Firebase,
// widzi je tylko biuro i admin, a katalog drużynowych ich nie dostaje. Karta z wypożyczenia ma id „w_<id wypożyczenia>”:
// po cofnięciu i ponownym zwrocie poprawia się ta sama karta, a nie powstaje druga.
(function(){
  const isCar = i => !!(i && i.car && i.car.on);
  const tripId = loan => "w_" + loan;
  const firstRow = t => (t.rows || [])[0] || {};
  const lastRow = t => (t.rows || [])[(t.rows || []).length - 1] || {};
  const startOf = t => `${firstRow(t).d1 || ""} ${firstRow(t).t1 || ""}`;
  const kmOf = r => Math.max(0, (+r.km2 || 0) - (+r.km1 || 0));
  const kmSum = t => (t.rows || []).reduce((s, r) => s + kmOf(r), 0);
  const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  function tripsOf(i){
    const m = i && i.trips && typeof i.trips === "object" ? i.trips : {};
    return Object.entries(m).filter(([, t]) => t && Array.isArray(t.rows) && t.rows.length).map(([id, t]) => ({...t, id})).sort((a, b) => startOf(b).localeCompare(startOf(a)));
  }
  // stan licznika po ostatnim przejeździe przed podaną chwilą (bez niej: po ostatnim w ogóle)
  function kmBefore(i, skip, when){
    const p = tripsOf(i).find(t => t.id !== skip && (!when || startOf(t) < when));
    return p ? lastRow(p).km2 : null;
  }
  const loanRowPreset = (i, l) => ({d1:l.out ? ymdOf(new Date(l.out)) : todayYMD(), d2:l.back ? ymdOf(new Date(l.back)) : todayYMD(), km1:kmBefore(i, tripId(l.id)) ?? ""});

  /* ---------- pola przejazdu (zwrot i osobny formularz) ---------- */
  function rowHTML(r){
    const f = (k, lab, type, extra) => `<div class="field"><label>${lab}<input data-r="${k}" type="${type}" ${extra || ""} value="${esc(r[k] ?? "")}"></label></div>`;
    const km = 'inputmode="numeric" min="0" max="9999999"';
    return `<div class="car-row">
      <div class="car-row-h"><b data-r="no"></b><button type="button" class="btn btn-sm btn-ghost btn-danger" data-r="rm">Usuń odcinek</button></div>
      <div class="field"><label>Trasa<input data-r="route" maxlength="200" placeholder="np. Jelenia Góra – Karpacz – Jelenia Góra" value="${esc(r.route || "")}"></label></div>
      <div class="grid2">${f("d1", "Data wyjazdu", "date")}${f("t1", "Godzina wyjazdu", "time")}${f("d2", "Data powrotu", "date")}${f("t2", "Godzina powrotu", "time")}${f("km1", "Licznik przy wyjeździe", "number", km)}${f("km2", "Licznik po powrocie", "number", km)}</div>
      <p class="hint" data-r="info" aria-live="polite"></p></div>`;
  }
  function fieldsHTML(t){
    return `<div class="field"><label>Kierowca<input data-c="driver" maxlength="80" list="dl-car-people" autocomplete="off" value="${esc(t.driver || "")}"></label></div>
      <div class="field"><label>Cel wyjazdu<input data-c="purpose" maxlength="160" placeholder="np. transport sprzętu na biwak" value="${esc(t.purpose || "")}"></label></div>
      <datalist id="dl-car-people">${peopleList().map(p => `<option value="${esc(p)}">`).join("")}</datalist>
      <div class="car-rows">${t.rows.map(rowHTML).join("")}</div>
      <div><button type="button" class="btn btn-sm" data-c="add">${IC.plus}<span>Dodaj odcinek trasy</span></button></div>`;
  }
  const val = (row, k) => row.querySelector(`[data-r="${k}"]`).value.trim();
  function mount(box, itemId, skip){
    const wrap = box.querySelector(".car-rows");
    const upd = () => {
      const rows = [...wrap.children];
      rows.forEach((row, n) => {
        row.querySelector('[data-r="no"]').textContent = rows.length > 1 ? `Odcinek ${n + 1}` : "Przejazd";
        row.querySelector('[data-r="rm"]').hidden = rows.length < 2;
        const a = val(row, "km1"), b = val(row, "km2"), info = row.querySelector('[data-r="info"]');
        const prev = n ? val(rows[n - 1], "km2") : kmBefore(S.items.get(itemId), skip, `${val(row, "d1")} ${val(row, "t1") || "99"}`);
        const gap = a !== "" && prev !== null && prev !== "" && +prev !== +a;
        info.textContent = [a !== "" && b !== "" && +b >= +a ? `Przejechano ${num(b - a)} km.` : "", gap ? `Uwaga: poprzedni wpis kończy się na ${num(prev)} km.` : ""].filter(Boolean).join(" ");
        info.classList.toggle("t-warn", gap);
      });
    };
    box.addEventListener("input", upd);
    box.addEventListener("click", e => {
      if (e.target.closest('[data-c="add"]')){
        const l = wrap.lastElementChild;
        wrap.insertAdjacentHTML("beforeend", rowHTML({d1:val(l, "d2"), d2:val(l, "d2"), km1:val(l, "km2")})); upd();
        wrap.lastElementChild.querySelector('[data-r="route"]').focus();
      } else if (e.target.closest('[data-r="rm"]')){ e.target.closest(".car-row").remove(); upd(); }
    });
    upd();
  }
  // zwraca dane albo null (i pokazuje, czego brakuje)
  function read(box){
    const fail = (el, msg) => { el.setAttribute("aria-invalid", "true"); el.focus(); el.addEventListener("input", () => el.removeAttribute("aria-invalid"), {once:true}); toast(msg, "err"); return null; };
    const drv = box.querySelector('[data-c="driver"]'); if (!drv.value.trim()) return fail(drv, "Podaj kierowcę.");
    const rows = [];
    for (const row of box.querySelectorAll(".car-row")){
      for (const [k, m] of [["route", "Wpisz trasę."], ["d1", "Podaj datę wyjazdu."], ["t1", "Podaj godzinę wyjazdu."], ["d2", "Podaj datę powrotu."], ["t2", "Podaj godzinę powrotu."], ["km1", "Podaj stan licznika przy wyjeździe."], ["km2", "Podaj stan licznika po powrocie."]]) if (!val(row, k)) return fail(row.querySelector(`[data-r="${k}"]`), m);
      const r = {route:val(row, "route"), d1:val(row, "d1"), t1:val(row, "t1"), d2:val(row, "d2"), t2:val(row, "t2"), km1:clampInt(val(row, "km1"), 0, 9999999), km2:clampInt(val(row, "km2"), 0, 9999999)};
      if (`${r.d2} ${r.t2}` < `${r.d1} ${r.t1}`) return fail(row.querySelector('[data-r="t2"]'), "Powrót nie może być przed wyjazdem.");
      if (r.km2 < r.km1) return fail(row.querySelector('[data-r="km2"]'), "Licznik po powrocie jest mniejszy niż przy wyjeździe.");
      const p = rows[rows.length - 1];
      if (p && `${r.d1} ${r.t1}` < `${p.d2} ${p.t2}`) return fail(row.querySelector('[data-r="t1"]'), "Ten odcinek zaczyna się przed końcem poprzedniego.");
      rows.push(r);
    }
    return {driver:drv.value.trim(), purpose:box.querySelector('[data-c="purpose"]').value.trim(), rows};
  }
  async function save(itemId, id, data, isNew){
    const i = S.items.get(itemId), t = {...data, at:now(), by:S.me.id};
    await retry(() => S.db.doc("items/" + itemId).update({trips:{[id]:t}}));
    logEv("item", `${isNew ? "Karta drogowa" : "Poprawiono kartę drogową"}: ${i ? i.name : "samochód"}`, {item:itemId, loan:data.loan || "", unit:data.unit || "", d:`${data.driver} · ${data.rows.map(r => r.route).join("; ")} · licznik ${lastRow(data).km2} km · ${kmSum(data)} km`});
    if (i) i.trips = {...(i.trips || {}), [id]:t};
  }

  /* ---------- zwrot ---------- */
  function returnHTML(i, l, k){
    if (!isCar(i)) return "";
    const old = tripsOf(i).find(t => t.id === tripId(l.id));
    return `<fieldset class="field fs car-ret" data-car="${k}"><legend class="flabel">Karta drogowa</legend>
      <label class="check"><input type="checkbox" data-c="later"> uzupełnię później</label>
      <div class="car-f">${fieldsHTML(old || {driver:l.to || "", purpose:l.purpose || "", rows:[loanRowPreset(i, l)]})}</div></fieldset>`;
  }
  function returnMount(w, rs){
    rs.forEach((r, k) => {
      const box = w.querySelector(`[data-car="${k}"]`); if (!box) return;
      const f = box.querySelector(".car-f"); mount(f, r.i.id, tripId(r.l.id));
      box.querySelector('[data-c="later"]').addEventListener("change", e => { f.hidden = e.target.checked; });
    });
  }
  // undefined = nie dotyczy, null = popraw pola
  function returnRead(sec){
    const box = sec.querySelector("[data-car]"); if (!box || box.querySelector('[data-c="later"]').checked) return undefined;
    return read(box.querySelector(".car-f"));
  }
  async function returnSave(l, data){
    const i = S.items.get(l.itemId), id = tripId(l.id);
    await save(l.itemId, id, {...data, loan:l.id, unit:unitTxt(l)}, !(i && i.trips && i.trips[id]));
    return {item:l.itemId, id};
  }
  function savedSheet(list){
    if (!list.length) return;
    setTimeout(() => openSheet("Zwrot przyjęty", `<div class="f"><p class="lead">Karta drogowa jest zapisana przy samochodzie.</p>${list.map(x => `<button type="button" class="btn btn-big" data-act="car-pdf" data-id="${x.item}" data-trip="${esc(x.id)}">${IC.download}<span>Pobierz kartę drogową (PDF)</span></button>`).join("")}<div class="form-actions"><button type="button" class="btn btn-primary" data-act="close-sheet">Gotowe</button></div></div>`, null, {noFocus:true}), 0);
  }

  /* ---------- karta samochodu ---------- */
  function sectionHTML(i){
    if (!isCar(i)) return "";
    const ts = tripsOf(i), have = new Set(ts.map(t => t.id));
    const miss = S.loans.filter(l => l.itemId === i.id && !l.open && !have.has(tripId(l.id)));
    const btn = (act, id, label) => `<button type="button" class="btn btn-sm" data-act="${act}" data-id="${i.id}" data-trip="${esc(id)}">${label}</button>`;
    return `<section class="sec"><div class="sec-head"><h2 class="sec-title">Przejazdy i karty drogowe<span class="n">${ts.length}</span></h2>${S.canWrite ? `<button type="button" class="btn btn-sm" data-act="car-add" data-id="${i.id}">${IC.plus}<span>Dodaj przejazd</span></button>` : ""}</div>
      ${ts.length ? `<p class="meta">Ostatni stan licznika: <b>${num(lastRow(ts[0]).km2)} km</b></p>` : ""}
      ${miss.length || ts.length ? `<div class="list">${miss.map(l => `<div class="row car-line"><div class="row-main"><div class="row-title">${esc([l.to, unitTxt(l)].filter(Boolean).join(", ") || "Wypożyczenie")}</div><div class="row-sub">${esc(fmtDate(l.out))} → ${esc(fmtDate(l.back))} · <span class="t-warn">brak karty drogowej</span></div></div>${S.canWrite ? btn("car-fill", l.id, "Uzupełnij") : ""}</div>`).join("")}
      ${ts.map(t => `<div class="row car-line"><div class="row-main"><div class="row-title">${esc(t.rows.map(r => r.route).join("; "))}</div><div class="row-sub ml">${esc([rangeTxt(firstRow(t).d1, lastRow(t).d2), t.driver, t.unit, `${num(kmSum(t))} km (${num(firstRow(t).km1)} → ${num(lastRow(t).km2)})`].filter(Boolean).join(" · "))}</div></div><div class="car-btns">${S.canWrite ? btn("car-edit", t.id, "Edytuj") : ""}${btn("car-pdf", t.id, "Karta PDF")}</div></div>`).join("")}</div>` : `<p class="muted">Nie ma jeszcze żadnego przejazdu. Dopisze się przy zwrocie albo możesz go dodać ręcznie.</p>`}</section>`;
  }
  function form(itemId, id, loan){
    const i = S.items.get(itemId); if (!i) return;
    const old = id ? tripsOf(i).find(t => t.id === id) : null; if (id && !old) return;
    const t = old || (loan ? {driver:loan.returnedBy || loan.to || "", purpose:loan.purpose || "", unit:unitTxt(loan), rows:[loanRowPreset(i, loan)]} : {rows:[{d1:todayYMD(), d2:todayYMD(), km1:kmBefore(i) ?? ""}]});
    const key = old ? old.id : loan ? tripId(loan.id) : "r_" + rid();
    const units = unitsList(), all = t.unit && !units.includes(t.unit) ? [...units, t.unit] : units;
    openSheet(old ? "Edytuj przejazd" : loan ? "Uzupełnij kartę drogową" : "Dodaj przejazd", `<form class="f" novalidate><p class="sheet-lead">${esc(i.name)}</p>
      <div class="field"><label for="car-unit">Jednostka <span class="opt">(opcjonalnie)</span></label><select id="car-unit"><option value="">— brak —</option>${all.map(u => `<option${u === t.unit ? " selected" : ""}>${esc(u)}</option>`).join("")}</select></div>
      ${fieldsHTML(t)}
      <div class="form-actions">${old ? `<button type="button" class="btn btn-ghost btn-danger" data-act="car-del" data-id="${itemId}" data-trip="${esc(key)}">Usuń</button><span class="spacer"></span>` : ""}<button type="button" class="btn" data-act="close-sheet">Anuluj</button><button type="submit" class="btn btn-primary">Zapisz</button></div></form>`, w => {
      const f = w.querySelector("form"); mount(f, itemId, key);
      onSubmit(w, async () => {
        const d = read(f); if (!d) return false;
        await save(itemId, key, {...d, unit:w.querySelector("#car-unit").value, loan:old ? (old.loan || null) : loan ? loan.id : null}, !old);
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

  /* ---------- wydruk (układ roboczy, do dopasowania do wzoru hufca) ---------- */
  function pdf(itemId, id){
    const i = S.items.get(itemId), t = tripsOf(i).find(x => x.id === id); if (!t) return;
    tablePdf({title:"Karta drogowa", sub:"Karkonoski Hufiec ZHP", filename:`karta-drogowa-${firstRow(t).d1}.pdf`,
      meta:[["Samochód", i.car.model || i.name], ["Nr rejestracyjny", i.car.reg || ""], ["Kierowca", t.driver], ["Jednostka", t.unit || ""], ["Cel wyjazdu", t.purpose || ""], ["Razem", `${num(kmSum(t))} km`]],
      cols:[{h:"Trasa", w:44, bold:true}, {h:"Wyjazd", w:21}, {h:"Powrót", w:21}, {h:"Licznik start", w:19}, {h:"Licznik koniec", w:20}, {h:"Km", w:11}],
      rows:t.rows.map(r => ({cells:[r.route, `${r.d1} ${r.t1}`, `${r.d2} ${r.t2}`, num(r.km1), num(r.km2), num(kmOf(r))]})),
      sign:["Podpis kierowcy", "Podpis osoby zatwierdzającej"]});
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
    for (const i of [...S.items.values(), ...S.archived.values()]) for (const t of tripsOf(i).reverse()) for (const r of t.rows) out.push([i.name, (i.car && i.car.reg) || "", r.d1, r.t1, r.d2, r.t2, r.route, t.purpose || "", t.driver, t.unit || "", r.km1, r.km2, kmOf(r), t.loan ? "wypożyczenie" : "wpis ręczny"]);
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
      case "car-pdf": pdf(id, trip); break;
    }
  });
  window.INW_CAR = {returnHTML, returnMount, returnRead, returnSave, savedSheet, sectionHTML, itemHTML, itemMount, itemRead, backupRows};
})();
