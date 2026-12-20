(() => {
  "use strict";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyDpDbITYocBy12nyNgNpIVbgyqmvh_0k8M",
    authDomain: "himachal-trip.firebaseapp.com",
    projectId: "himachal-trip",
    storageBucket: "himachal-trip.firebasestorage.app",
    messagingSenderId: "898938155447",
    appId: "1:898938155447:web:28d97699301b2300d97832",
  };

  const urlTrip = new URLSearchParams(location.search).get("trip");
  const TRIP_ID = (urlTrip && urlTrip.trim()) || "himachal-2026";

  /* ---------------- State ---------------- */
  const STORAGE_KEY = "tally.v1";

  const PACK_CATEGORIES = [
    "Clothes", "Essentials", "Electronics", "Toiletries",
    "Eatables", "Documents", "Medicines", "Other",
  ];

  const SEED_PACKING = {
    Clothes: [
      "6-7 pairs of clothes", "Fleece/normal jacket", "Thermal innerwear (upper & lower)",
      "Thick winter jacket", "Warm sweaters", "Comfortable pants",
    ],
    Essentials: [
      "Waterproof/sports shoes", "Warm woollen socks (4-5 pairs)", "UV sunglasses",
      "Woollen cap/beanie", "Scarf & woollen gloves", "Crocs/slippers (wearable with socks)",
    ],
    Electronics: ["Power bank", "Mobile charger"],
    Toiletries: ["Cold cream/lip balm", "Moisturizer", "Sunscreen SPF 50+", "Personal toiletries"],
    Eatables: ["Train food", "Glucose & energy bars", "Dry fruits & snacks", "Mint & chocolates"],
    Documents: ["Train tickets", "ID card (govt ID)", "Passport size photo", "DL / PAN Card"],
    Medicines: [
      "Personal medicines", "Warmee packets", "Nilgiri oil", "Glucose powder",
      "Diamox (AMS)", "ORS/energy drink", "Motion sickness tabs", "Pain killer",
      "Balm", "Nasal drops", "Paracetamol", "Insect repellant", "Bhimsen Kapoor",
    ],
    Other: [
      "Newspapers", "Polythene/cloth bags", "Water bottles", "Rope/clothesline",
      "LED torch/headlamp", "Thermos flask", "Portable speakers", "Zip-lock bags",
      "Travel pillow", "Small day backpack",
    ],
  };

  function seedChecklist() {
    const items = [];
    let i = 1;
    PACK_CATEGORIES.forEach((cat) => {
      (SEED_PACKING[cat] || []).forEach((name) => {
        items.push({ id: `s-${i++}`, name, category: cat, packed: {} });
      });
    });
    return items;
  }

  function defaultState() {
    return { people: [], expenses: [], nextId: 1, checklist: seedChecklist(), notes: {} };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return defaultState();
      const checklist = Array.isArray(parsed.checklist) && parsed.checklist.length > 0
        ? parsed.checklist
        : seedChecklist();
      const notes = parsed.notes && typeof parsed.notes === "object" && !Array.isArray(parsed.notes)
        ? parsed.notes
        : {};
      return {
        people: Array.isArray(parsed.people) ? parsed.people : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        nextId: typeof parsed.nextId === "number" ? parsed.nextId : 1,
        checklist,
        notes,
      };
      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), { includeMetadataChanges: true }, (snap) => {
        if (!snap.exists()) {
          if (state.notes && Object.keys(state.notes).length > 0 && !snap.metadata.fromCache) {
            fs.setDoc(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), state.notes, { merge: true }).catch(() => {});
          }
          return;
        }
        state.notes = Object.assign({}, state.notes, snap.data());
        saveState();
        renderVault();
      });

      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "live"), { includeMetadataChanges: true }, (snap) => {
        if (snap.exists()) {
          applyLiveState(snap.data());
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "albums"), (snap) => {
        if (snap.empty && !snap.metadata.fromCache) {
          photoState.albums.forEach((a) => sync.saveAlbum(a));
          return;
        }
        if (!snap.empty) {
          const remoteAlbums = snap.docs.map((d) => d.data()).filter((a) => a && a.name);
          const merged = new Map(photoState.albums.map((a) => [a.name, a]));
          remoteAlbums.forEach((a) => merged.set(a.name, a));
          photoState.albums = [...merged.values()];
          idbPutAll("albums", photoState.albums);
          renderPhotos();
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "photos"), (snap) => {
        if (snap.empty && photoState.photos.length > 0 && !snap.metadata.fromCache) {
          photoState.photos.forEach((p) => sync.savePhoto(p));
          return;
        }
        const remote = snap.docs.map((d) => d.data()).filter((p) => p && p.id && p.dataUrl);
        photoState.photos = remote.sort((a, b) => b.createdAt - a.createdAt);
        idbSyncPhotos(photoState.photos);
        renderPhotos();
      });
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let state = loadState();

  /* ---------------- Helpers ---------------- */
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function formatMoney(n) {
    const v = Math.abs(round2(n));
    const hasPaise = Math.round(v * 100) % 100 !== 0;
    const formatted = new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: hasPaise ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(v);
    return "₹" + formatted;
  }

  function formatDateTime(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleString("en-IN", {
      day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
    });
  }

  function toLocalInputValue(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function equalShares(amount, names) {
    const n = names.length;
    const shares = {};
    if (n === 0) return shares;
    const base = Math.floor((amount / n) * 100) / 100;
    names.forEach((nm) => { shares[nm] = base; });
    let remainderCents = Math.round((amount - base * n) * 100);
    let idx = 0;
    while (remainderCents > 0 && idx < 10000) {
      const nm = names[idx % n];
      shares[nm] = round2(shares[nm] + 0.01);
      remainderCents--; idx++;
    }
    return shares;
  }

  /* ---------------- Balances ---------------- */
  function computeBalances() {
    const bal = {};
    state.people.forEach((p) => { bal[p] = 0; });
    state.expenses.forEach((e) => {
      if (!(e.paidBy in bal)) bal[e.paidBy] = 0;
      bal[e.paidBy] = round2(bal[e.paidBy] + e.amount);
      Object.entries(e.shares || {}).forEach(([name, share]) => {
        if (!(name in bal)) bal[name] = 0;
        bal[name] = round2(bal[name] - share);
      });
    });
    return bal;
  }

  function simplifyDebts(bal) {
    const EPS = 0.01;
    const creditors = [], debtors = [];
    Object.entries(bal).forEach(([name, amt]) => {
      if (amt > EPS) creditors.push({ name, amt });
      else if (amt < -EPS) debtors.push({ name, amt: -amt });
    });
    creditors.sort((a, b) => b.amt - a.amt);
    debtors.sort((a, b) => b.amt - a.amt);
    const txns = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const d = debtors[i], c = creditors[j];
      const amt = Math.min(d.amt, c.amt);
      if (amt > EPS) txns.push({ from: d.name, to: c.name, amount: round2(amt) });
      d.amt = round2(d.amt - amt);
      c.amt = round2(c.amt - amt);
      if (d.amt <= EPS) i++;
      if (c.amt <= EPS) j++;
    }
    return txns;
  }

  /* ---------------- Rendering ---------------- */
  function renderPeople() {
    const list = document.getElementById("people-list");
    if (state.people.length === 0) {
      list.innerHTML = `<div class="empty-state"><strong>No one yet</strong>Add names above to start splitting bills.</div>`;
      return;
    }
    list.innerHTML = state.people.map((name) => `
      <li class="chip-row">
        <span class="chip-name">${escapeHtml(name)}</span>
        <button class="chip-remove" data-remove-person="${escapeHtml(name)}" aria-label="Remove ${escapeHtml(name)}">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </li>`).join("");
  }

  function renderExpenses() {
    const list = document.getElementById("expenses-list");
    document.getElementById("expense-count").textContent = state.expenses.length;
    if (state.expenses.length === 0) {
      list.innerHTML = `<div class="empty-state"><strong>No expenses yet</strong>Tap the + button to add your first bill.</div>`;
      return;
    }
    const sorted = [...state.expenses].sort((a, b) => b.id - a.id);
    list.innerHTML = sorted.map((e) => {
      const tags = (e.participants || []).map((p) =>
        `<span class="tag">${escapeHtml(p)} · ${formatMoney((e.shares || {})[p] || 0)}</span>`).join("");
      return `
      <button class="receipt-row ${e.isSettlement ? "is-settled" : ""}" data-edit-id="${e.id}" type="button">
        <span class="receipt-serial">#${e.id}</span>
        <span class="receipt-body">
          <span class="receipt-top">
            <span class="receipt-title">${escapeHtml(e.title)}</span>
            <span class="receipt-amount">${formatMoney(e.amount)}</span>
          </span>
          <span class="receipt-meta">${formatDateTime(e.createdAt)} · paid by ${escapeHtml(e.paidBy)}</span>
          <span class="receipt-split">${tags}</span>
        </span>
      </button>`;
    }).join("");
  }

  function renderBalances() {
    const bal = computeBalances();
    const txns = simplifyDebts(bal);
    const ledgerEl = document.getElementById("balances-list");
    const subEl = document.getElementById("balances-sub");

    if (state.people.length === 0 && state.expenses.length === 0) {
      ledgerEl.innerHTML = `<div class="empty-state"><strong>Nothing to settle yet</strong>Add people and log an expense to see who owes whom.</div>`;
      subEl.textContent = "Settle-up suggestions, simplified to the fewest transfers.";
    } else if (txns.length === 0) {
      ledgerEl.innerHTML = `<div class="empty-state"><strong>All settled up</strong>Nobody owes anybody right now.</div>`;
      subEl.textContent = "Settle-up suggestions, simplified to the fewest transfers.";
    } else {
      subEl.textContent = `${txns.length} transfer${txns.length > 1 ? "s" : ""} settles everything.`;
      ledgerEl.innerHTML = txns.map((t) => `
        <div class="ledger-row">
          <span class="ledger-names">
            <b>${escapeHtml(t.from)}</b>
            <span class="ledger-arrow">owes</span>
            <b>${escapeHtml(t.to)}</b>
          </span>
          <span class="ledger-amount">${formatMoney(t.amount)}</span>
          <button type="button" class="btn-mini" data-settle-from="${escapeHtml(t.from)}" data-settle-to="${escapeHtml(t.to)}" data-settle-amt="${t.amount}">Mark paid</button>
        </div>`).join("");
    }

    const settled = state.expenses.filter((e) => e.isSettlement).sort((a, b) => b.id - a.id);
    const settledWrap = document.getElementById("settled-wrap");
    const settledList = document.getElementById("settled-list");
    if (settledWrap && settledList) {
      settledWrap.hidden = settled.length === 0;
      settledList.innerHTML = settled.map((e) => `
        <div class="ledger-row is-settled">
          <span class="ledger-names">
            <b>${escapeHtml(e.paidBy)}</b>
            <span class="ledger-arrow">paid</span>
            <b>${escapeHtml((e.participants || [])[0] || "")}</b>
          </span>
          <span class="ledger-amount">${formatMoney(e.amount)}</span>
          <button type="button" class="btn-mini" data-undo-settle="${e.id}">Undo</button>
        </div>`).join("");
    }

    const netEl = document.getElementById("networth-list");
    const names = state.people.length ? state.people : Object.keys(bal);
    if (names.length === 0) {
      netEl.innerHTML = "";
    } else {
      netEl.innerHTML = names.map((name) => {
        const amt = bal[name] || 0;
        let cls = "is-even", label = "settled up";
        if (amt > 0.01) { cls = "is-credit"; label = `gets back ${formatMoney(amt)}`; }
        else if (amt < -0.01) { cls = "is-debit"; label = `owes ${formatMoney(amt)}`; }
        return `
        <div class="networth-row ${cls}">
          <span class="networth-name">${escapeHtml(name)}</span>
          <span class="networth-amt">${label}</span>
        </div>`;
      }).join("");
    }
  }

  function renderAll() {
    renderPeople();
    renderExpenses();
    renderBalances();
    renderChecklist();
    renderVault();
  }

  document.getElementById("balances-list").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-settle-from]");
    if (!btn) return;
    const from = btn.dataset.settleFrom;
    const to = btn.dataset.settleTo;
    const amt = round2(parseFloat(btn.dataset.settleAmt));
    if (!from || !to || !amt) return;
    const ex = {
      id: state.nextId++,
      title: `Settled: ${from} → ${to}`,
      amount: amt,
      createdAt: new Date().toISOString(),
      paidBy: from,
      participants: [to],
      splitType: "custom",
      shares: { [to]: amt },
      isSettlement: true,
    };
    state.expenses.push(ex);
    saveState();
    sync.saveExpense(ex);
    renderAll();
    if (simplifyDebts(computeBalances()).length === 0) {
      launchConfetti();
      showToast("All settled up! 🎉");
    } else {
      showToast(`Marked ${from} → ${to} paid`);
    }
  });

  document.getElementById("settled-list").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-undo-settle]");
    if (!btn) return;
    const id = Number(btn.dataset.undoSettle);
    state.expenses = state.expenses.filter((e) => e.id !== id);
    saveState();
    sync.deleteExpense(id);
    renderAll();
    showToast("Settlement undone");
  });

  /* ---------------- Navigation ---------------- */
  function switchView(target) {
    document.querySelectorAll(".view").forEach((v) => { v.hidden = v.dataset.view !== target; });
    document.querySelectorAll(".tab-btn").forEach((b) => { b.classList.toggle("is-active", b.dataset.target === target); });
    document.getElementById("btn-add-expense").hidden = (target === "checklist" || target === "itinerary" || target === "photos");
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.target));
  });

  /* ---------------- People form ---------------- */
  document.getElementById("form-add-person").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const input = document.getElementById("input-person-name");
    const name = input.value.trim();
    if (!name) return;
    const exists = state.people.some((p) => p.toLowerCase() === name.toLowerCase());
    if (exists) { showToast("That name's already in the list"); return; }
    state.people.push(name);
    saveState();
    sync.addPerson(name);
    input.value = "";
    renderPeople();
    renderBalances();
    renderChecklist();
    showToast(`${name} added`);
  });

  document.getElementById("people-list").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-remove-person]");
    if (!btn) return;
    const name = btn.dataset.removePerson;
    const used = state.expenses.some((e) => e.paidBy === name || (e.participants || []).includes(name));
    if (used) { showToast(`Can't remove ${name} — used in an expense`); return; }
    if (!confirm(`Remove ${name}?`)) return;
    state.people = state.people.filter((p) => p !== name);
    saveState();
    sync.removePerson(name);
    renderPeople();
    renderBalances();
    renderChecklist();
  });

  /* ---------------- Expense sheet ---------------- */
  const sheetBackdrop = document.getElementById("sheet-backdrop");
  const form = document.getElementById("form-expense");
  let splitMode = "equal";

  function openExpenseSheet(editId = null) {
    if (state.people.length < 2) {
      showToast("Add at least two people first");
      switchView("people");
      return;
    }
    document.getElementById("form-error").hidden = true;
    const editing = editId != null ? state.expenses.find((e) => e.id === editId) : null;

    document.getElementById("sheet-title").textContent = editing ? "Edit expense" : "Add expense";
    document.getElementById("expense-id").value = editing ? editing.id : "";
    document.getElementById("expense-title").value = editing ? editing.title : "";
    document.getElementById("expense-amount").value = editing ? editing.amount : "";
    document.getElementById("expense-when").value = editing ? toLocalInputValue(new Date(editing.createdAt)) : toLocalInputValue(new Date());
    document.getElementById("btn-delete-expense").hidden = !editing;

    const paidSel = document.getElementById("expense-paidby");
    paidSel.innerHTML = state.people.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
    paidSel.value = editing ? editing.paidBy : state.people[0];

    const activeParticipants = editing ? editing.participants : [...state.people];
    const partList = document.getElementById("expense-participants");
    partList.innerHTML = state.people.map((p, i) => `
      <li class="check-item">
        <input type="checkbox" id="part-${i}" value="${escapeHtml(p)}" ${activeParticipants.includes(p) ? "checked" : ""}>
        <label for="part-${i}">${escapeHtml(p)}</label>
      </li>`).join("");

    splitMode = editing ? editing.splitType : "equal";
    document.querySelectorAll("#split-mode .seg-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.mode === splitMode));
    document.getElementById("custom-shares").hidden = splitMode !== "custom";

    renderCustomShares(editing ? editing.shares : null);

    sheetBackdrop.hidden = false;
  }

  function closeExpenseSheet() { sheetBackdrop.hidden = true; }

  function selectedParticipants() {
    return [...document.querySelectorAll('#expense-participants input:checked')].map((i) => i.value);
  }

  function renderCustomShares(existingShares) {
    const amount = parseFloat(document.getElementById("expense-amount").value) || 0;
    const participants = selectedParticipants();
    const sharesList = document.getElementById("shares-list");
    if (splitMode !== "custom") { sharesList.innerHTML = ""; return; }

    const base = existingShares && participants.every((p) => p in existingShares)
      ? existingShares
      : equalShares(amount, participants);

    sharesList.innerHTML = participants.map((p, i) => `
      <li class="share-row">
        <span>${escapeHtml(p)}</span>
        <span class="amount-input">
          <span class="currency">₹</span>
          <input type="number" class="share-input" data-share-for="${escapeHtml(p)}" id="share-${i}" min="0" step="0.01" value="${base[p] ?? 0}">
        </span>
      </li>`).join("");

    updateRemaining();
  }

  function updateRemaining() {
    const amount = round2(parseFloat(document.getElementById("expense-amount").value) || 0);
    const inputs = [...document.querySelectorAll(".share-input")];
    const sum = round2(inputs.reduce((s, i) => s + (parseFloat(i.value) || 0), 0));
    const remaining = round2(amount - sum);
    const el = document.getElementById("shares-remaining");
    if (Math.abs(remaining) < 0.01) {
      el.textContent = "Fully split";
      el.classList.remove("is-off");
    } else {
      el.textContent = `${formatMoney(Math.abs(remaining))} ${remaining > 0 ? "unassigned" : "over-assigned"}`;
      el.classList.add("is-off");
    }
  }

  document.getElementById("btn-add-expense").addEventListener("click", () => openExpenseSheet());
  document.getElementById("btn-close-sheet").addEventListener("click", closeExpenseSheet);
  sheetBackdrop.addEventListener("click", (ev) => { if (ev.target === sheetBackdrop) closeExpenseSheet(); });

  document.getElementById("expenses-list").addEventListener("click", (ev) => {
    const row = ev.target.closest("[data-edit-id]");
    if (!row) return;
    openExpenseSheet(Number(row.dataset.editId));
  });

  document.getElementById("expense-amount").addEventListener("input", () => renderCustomShares());
  document.getElementById("expense-participants").addEventListener("change", () => renderCustomShares());
  document.getElementById("shares-list").addEventListener("input", (ev) => {
    if (ev.target.classList.contains("share-input")) updateRemaining();
  });

  document.querySelectorAll("#split-mode .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      splitMode = btn.dataset.mode;
      document.querySelectorAll("#split-mode .seg-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      document.getElementById("custom-shares").hidden = splitMode !== "custom";
      renderCustomShares();
    });
  });

  function showFormError(msg) {
    const el = document.getElementById("form-error");
    el.textContent = msg; el.hidden = false;
  }

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    document.getElementById("form-error").hidden = true;

    const title = document.getElementById("expense-title").value.trim();
    const amount = round2(parseFloat(document.getElementById("expense-amount").value));
    const when = document.getElementById("expense-when").value;
    const paidBy = document.getElementById("expense-paidby").value;
    const participants = selectedParticipants();

    if (!title) return showFormError("Give this expense a title.");
    if (!amount || amount <= 0) return showFormError("Enter an amount greater than zero.");
    if (!when) return showFormError("Pick a date and time.");
    if (participants.length === 0) return showFormError("Select at least one person to split between.");

    let shares;
    if (splitMode === "equal") {
      shares = equalShares(amount, participants);
    } else {
      shares = {};
      participants.forEach((p) => {
        const input = document.querySelector(`.share-input[data-share-for="${CSS.escape(p)}"]`);
        shares[p] = round2(parseFloat(input.value) || 0);
      });
      const sum = round2(Object.values(shares).reduce((a, b) => a + b, 0));
      if (Math.abs(sum - amount) > 0.01) {
        return showFormError(`Shares add up to ${formatMoney(sum)}, not ${formatMoney(amount)}. Adjust them to match.`);
      }
    }

    const isoDate = new Date(when).toISOString();
    const editId = document.getElementById("expense-id").value;

    if (editId) {
      const ex = state.expenses.find((e) => e.id === Number(editId));
      Object.assign(ex, { title, amount, createdAt: isoDate, paidBy, participants, splitType: splitMode, shares });
      sync.saveExpense(ex);
      showToast("Expense updated");
    } else {
      const ex = {
        id: state.nextId++,
        title, amount, createdAt: isoDate, paidBy, participants, splitType: splitMode, shares,
      };
      state.expenses.push(ex);
      sync.saveExpense(ex);
      showToast("Expense saved");
    }

    saveState();
    renderAll();
    closeExpenseSheet();
  });

  document.getElementById("btn-delete-expense").addEventListener("click", () => {
    const editId = Number(document.getElementById("expense-id").value);
    if (!editId) return;
    if (!confirm("Delete this expense?")) return;
    state.expenses = state.expenses.filter((e) => e.id !== editId);
    saveState();
    sync.deleteExpense(editId);
    renderAll();
    closeExpenseSheet();
    showToast("Expense deleted");
  });

  /* ---------------- Settings sheet ---------------- */
  const settingsBackdrop = document.getElementById("settings-backdrop");
  document.getElementById("btn-settings").addEventListener("click", () => { settingsBackdrop.hidden = false; });
  document.getElementById("btn-close-settings").addEventListener("click", () => { settingsBackdrop.hidden = true; });
  settingsBackdrop.addEventListener("click", (ev) => { if (ev.target === settingsBackdrop) settingsBackdrop.hidden = true; });

  document.getElementById("trip-room-label").textContent = TRIP_ID;
  document.getElementById("btn-share-trip").addEventListener("click", async () => {
    const shareUrl = `${location.origin}${location.pathname}?trip=${encodeURIComponent(TRIP_ID)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Invite link copied");
      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), { includeMetadataChanges: true }, (snap) => {
        if (!snap.exists()) {
          if (state.notes && Object.keys(state.notes).length > 0 && !snap.metadata.fromCache) {
            fs.setDoc(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), state.notes, { merge: true }).catch(() => {});
          }
          return;
        }
        state.notes = Object.assign({}, state.notes, snap.data());
        saveState();
        renderVault();
      });

      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "live"), { includeMetadataChanges: true }, (snap) => {
        if (snap.exists()) {
          applyLiveState(snap.data());
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "albums"), (snap) => {
        if (snap.empty && !snap.metadata.fromCache) {
          photoState.albums.forEach((a) => sync.saveAlbum(a));
          return;
        }
        if (!snap.empty) {
          const remoteAlbums = snap.docs.map((d) => d.data()).filter((a) => a && a.name);
          const merged = new Map(photoState.albums.map((a) => [a.name, a]));
          remoteAlbums.forEach((a) => merged.set(a.name, a));
          photoState.albums = [...merged.values()];
          idbPutAll("albums", photoState.albums);
          renderPhotos();
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "photos"), (snap) => {
        if (snap.empty && photoState.photos.length > 0 && !snap.metadata.fromCache) {
          photoState.photos.forEach((p) => sync.savePhoto(p));
          return;
        }
        const remote = snap.docs.map((d) => d.data()).filter((p) => p && p.id && p.dataUrl);
        photoState.photos = remote.sort((a, b) => b.createdAt - a.createdAt);
        idbSyncPhotos(photoState.photos);
        renderPhotos();
      });
    } catch {
      prompt("Copy and share this trip link:", shareUrl);
    }
  });

  document.getElementById("btn-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url; a.download = `hangman-backup-${stamp}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    showToast("Backup downloaded");
  });

  document.getElementById("file-import").addEventListener("change", (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.people) || !Array.isArray(parsed.expenses)) throw new Error("bad shape");
        state = {
          people: parsed.people,
          expenses: parsed.expenses,
          nextId: typeof parsed.nextId === "number" ? parsed.nextId : (Math.max(0, ...parsed.expenses.map((e) => e.id || 0)) + 1),
          checklist: Array.isArray(parsed.checklist) && parsed.checklist.length > 0 ? parsed.checklist : seedChecklist(),
          notes: parsed.notes && typeof parsed.notes === "object" && !Array.isArray(parsed.notes) ? parsed.notes : {},
        };
        saveState();
        renderAll();
        settingsBackdrop.hidden = true;
        showToast("Backup restored");
        fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), { includeMetadataChanges: true }, (snap) => {
        if (!snap.exists()) {
          if (state.notes && Object.keys(state.notes).length > 0 && !snap.metadata.fromCache) {
            fs.setDoc(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), state.notes, { merge: true }).catch(() => {});
          }
          return;
        }
        state.notes = Object.assign({}, state.notes, snap.data());
        saveState();
        renderVault();
      });

      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "live"), { includeMetadataChanges: true }, (snap) => {
        if (snap.exists()) {
          applyLiveState(snap.data());
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "albums"), (snap) => {
        if (snap.empty && !snap.metadata.fromCache) {
          photoState.albums.forEach((a) => sync.saveAlbum(a));
          return;
        }
        if (!snap.empty) {
          const remoteAlbums = snap.docs.map((d) => d.data()).filter((a) => a && a.name);
          const merged = new Map(photoState.albums.map((a) => [a.name, a]));
          remoteAlbums.forEach((a) => merged.set(a.name, a));
          photoState.albums = [...merged.values()];
          idbPutAll("albums", photoState.albums);
          renderPhotos();
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "photos"), (snap) => {
        if (snap.empty && photoState.photos.length > 0 && !snap.metadata.fromCache) {
          photoState.photos.forEach((p) => sync.savePhoto(p));
          return;
        }
        const remote = snap.docs.map((d) => d.data()).filter((p) => p && p.id && p.dataUrl);
        photoState.photos = remote.sort((a, b) => b.createdAt - a.createdAt);
        idbSyncPhotos(photoState.photos);
        renderPhotos();
      });
    } catch {
        showToast("That file doesn't look like a Hangman backup");
      }
      ev.target.value = "";
    };
    reader.readAsText(file);
  });

  document.getElementById("btn-clear-all").addEventListener("click", () => {
    if (!confirm("Clear all people and expenses? This can't be undone.")) return;
    state = defaultState();
    saveState();
    renderAll();
    settingsBackdrop.hidden = true;
    showToast("All data cleared");
  });

  /* ---------------- Keyboard ---------------- */
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (!sheetBackdrop.hidden) closeExpenseSheet();
    if (!settingsBackdrop.hidden) settingsBackdrop.hidden = true;
  });

  /* ---------------- Checklist ---------------- */
  function renderChecklist() {
    const container = document.getElementById("checklist-container");
    if (!container) return;
    const prevWrap = container.querySelector(".matrix-wrap");
    const scrollLeft = prevWrap ? prevWrap.scrollLeft : 0;

    const people = state.people;
    const colSpan = 1 + people.length;
    const headerCells = people.map((p) => `<th title="${escapeHtml(p)}">${escapeHtml(p)}</th>`).join("");

    const rows = [];
    PACK_CATEGORIES.forEach((cat) => {
      const items = state.checklist.filter((it) => it.category === cat);
      if (items.length === 0) return;
      rows.push(`<tr class="matrix-cat-row"><td colspan="${colSpan}">${escapeHtml(cat)}</td></tr>`);
      items.forEach((item) => {
        const checks = people.map((p) => {
          const checked = !!(item.packed && item.packed[p]);
          return `<td><label class="matrix-check-label" aria-label="${escapeHtml(item.name)} for ${escapeHtml(p)}"><input type="checkbox" data-item-id="${escapeHtml(item.id)}" data-person="${escapeHtml(p)}" ${checked ? "checked" : ""}></label></td>`;
        }).join("");
        rows.push(`
          <tr>
            <td>
              <div class="matrix-item-cell">
                <span class="matrix-item-name">${escapeHtml(item.name)}</span>
                <button type="button" class="matrix-del" data-del-item="${escapeHtml(item.id)}" aria-label="Delete ${escapeHtml(item.name)}">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                </button>
              </div>
            </td>
            ${checks}
          </tr>`);
      });
    });

    const hint = people.length === 0
      ? `<p class="matrix-hint">Add people in the People tab to see per-person checkboxes here.</p>`
      : "";

    container.innerHTML = `
      <div class="matrix-wrap">
        <table class="matrix-table">
          <thead><tr><th>Item</th>${headerCells}</tr></thead>
          <tbody>${rows.join("")}</tbody>
        </table>
      </div>${hint}`;

    const newWrap = container.querySelector(".matrix-wrap");
    if (newWrap && scrollLeft) newWrap.scrollLeft = scrollLeft;
  }

  document.getElementById("form-add-item").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const input = document.getElementById("input-item-name");
    const cat = document.getElementById("input-item-cat").value;
    const name = input.value.trim();
    if (!name) return;
    const item = { id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, category: cat, packed: {} };
    state.checklist.push(item);
    saveState();
    sync.addChecklistItem(item);
    input.value = "";
    renderChecklist();
    showToast(`Added "${name}"`);
  });

  document.getElementById("checklist-container").addEventListener("change", (ev) => {
    const cb = ev.target;
    if (!cb.matches("input[data-item-id]")) return;
    const item = state.checklist.find((it) => it.id === cb.dataset.itemId);
    if (!item) return;
    if (!item.packed) item.packed = {};
    item.packed[cb.dataset.person] = cb.checked;
    saveState();
    sync.toggleChecklist(item.id, cb.dataset.person, cb.checked);
  });

  document.getElementById("checklist-container").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-del-item]");
    if (!btn) return;
    const item = state.checklist.find((it) => String(it.id) === btn.dataset.delItem);
    if (!item) return;
    if (!confirm(`Remove "${item.name}"?`)) return;
    state.checklist = state.checklist.filter((it) => String(it.id) !== String(item.id));
    saveState();
    sync.deleteChecklistItem(item.id);
    renderChecklist();
  });

  /* ---------------- Itinerary ---------------- */
  const ITINERARY = [
    {
      day: "D1 · Dec 24", meals: "No meals",
      route: "Mumbai Central → Paschim Express (12925)",
      plan: "Board Paschim Express from Mumbai Central. Overnight train journey north.",
      img: "https://images.unsplash.com/photo-1474487548417-781cb71495f3?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Stock train snacks & water at Bandra/Borivali", tag: "Keep", meta: "₹200–400 · Pantry / station", desc: "Keep dry fruits, ORS, and warm layers handy for AC coach chill." },
      ],
    },
    {
      day: "D2 · Dec 25", meals: "D",
      route: "Ambala / Chandigarh → Jibhi",
      plan: "Morning pickup from Ambala/Chandigarh and scenic mountain drive into Tirthan/Jibhi valley.",
      img: "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Pandoh Dam & Aut Tunnel stop", tag: "Keep", meta: "Free · On NH-154 route", desc: "Quick chai & Beas river photo halt right before turning into Banjar/Jibhi." },
      ],
    },
    {
      day: "D3 · Dec 26", meals: "B, D",
      route: "Jalori Pass, 360° Viewpoint & Jibhi",
      plan: "Jalori Pass & 360° Viewpoint trek (4x4 extra if snow), Jibhi Waterfall, cafe-hopping.",
      img: "https://images.unsplash.com/photo-1589182373726-e4f658ab50f0?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "4x4 Taxi from Jibhi/Shoja to Jalori Pass", tag: "Optional", meta: "₹1,500–2,500 / cab · After 11 AM in snow", desc: "Mandatory if black ice/snow blocks 2WD vehicles past Shoja." },
        { name: "Serolsar Lake Trek (5 km each way from Jalori)", tag: "Optional", meta: "Free · 3–4 hrs round trip", desc: "Frozen alpine lake through oak forest; pick this or 360° Raghupur Fort trek, not both in short Dec daylight." },
        { name: "Mini Thailand (Kulhi Katandi) near Jibhi", tag: "Keep", meta: "Free · 10 min walk from Jibhi", desc: "Emerald river gorge & boulders right by the village—great golden-hour photo spot." },
      ],
    },
    {
      day: "D4 · Dec 27", meals: "B, D",
      route: "Jibhi → Kullu → Manali",
      plan: "Drive Jibhi → Kullu (optional rafting) → Manali. Evening at Vashisht Temple & Mall Road.",
      img: "https://images.unsplash.com/photo-1597074866923-dc0589150358?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Kullu Beas River Rafting (Pirdi/Babeli)", tag: "Optional", meta: "₹500–1,000 pp (₹3,000–5,500/raft) · 9 AM–4 PM", desc: "Short 4 km or long 10–14 km stretch; freezing in Dec, wet-suit rental extra." },
        { name: "Old Manali Cafes vs. Vashisht Temple", tag: "Skip for Better", meta: "Free entry · Cafes ₹400–800 pp", desc: "Skip crowded Vashisht if short on time; spend the evening at Old Manali riverside cafes." },
      ],
    },
    {
      day: "D5 · Dec 28", meals: "D",
      route: "Solang Valley & Manali Local",
      plan: "Solang Valley (optional paragliding/zorbing), Hadimba Temple, Tibetan Monastery, Van Vihar, Mall Road.",
      img: "https://images.unsplash.com/photo-1605649487212-47bdab064df7?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Atal Tunnel & Sissu Detour (Lahaul)", tag: "Skip for Better", meta: "No tunnel toll · Cut-off ~4 PM in winter", desc: "Skip Solang zorbing/Van Vihar crowds to drive through Atal Tunnel (9 km) for dramatic snow views in Sissu (4x4 required if heavy snow)." },
        { name: "Solang Paragliding / Ropeway", tag: "Optional", meta: "Paragliding ₹1,500–2,000 · Ropeway ₹500–1,000 · 8 AM–6 PM", desc: "Short 2–10 min flight; save bigger budget for Bir Billing on D7." },
      ],
    },
    {
      day: "D6 · Dec 29", meals: "B, D",
      route: "Manali → Bir",
      plan: "Scenic drive from Manali to Bir. Unwind in Bir market & Tibetan cafes.",
      img: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Bir Landing Site Sunset (Chougan)", tag: "Keep", meta: "Free · 4:30–5:30 PM", desc: "Best golden-hour view in Bir watching final gliders land with Kangra valley behind." },
      ],
    },
    {
      day: "D7 · Dec 30", meals: "B, D",
      route: "Bir Billing → Overnight to Amritsar",
      plan: "Bir Billing paragliding, Chokling Monastery, Bir Market → overnight drive to Amritsar.",
      img: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Bir Billing Tandem Paragliding", tag: "Keep", meta: "₹3,000 pp (incl. GoPro & Billing jeep) · 7 AM–4 PM", desc: "15–20 min flight from 8,020 ft; far better value and airtime than Solang." },
        { name: "Sherab Ling / Chokling Monastery", tag: "Keep", meta: "Free · Morning/Afternoon", desc: "Peaceful Tibetan architecture & butter-tea cafes before the night drive." },
      ],
    },
    {
      day: "D8 · Dec 31", meals: "B, D",
      route: "Amritsar · Border & NYE",
      plan: "Amritsar breakfast, Attari-Wagah Border, Jallianwala Bagh, New Year Party.",
      img: "https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Attari-Wagah Border Ceremony", tag: "Keep", meta: "Free · Reach by 3:00 PM (4:15 PM winter start)", desc: "Carry Govt Photo ID; leave power banks & large backpacks behind at security." },
        { name: "Partition Museum (Town Hall)", tag: "Optional", meta: "₹10 Indian / ₹250 Foreign · 10 AM–6 PM (Closed Mon)", desc: "Right next to Jallianwala Bagh (Dec 31 is Thu—open!). Powerful 60–90 min stop." },
      ],
    },
    {
      day: "D9 · Jan 1", meals: "B",
      route: "Amritsar → Golden Temple Mail (12904)",
      plan: "Golden Temple darshan, local shopping → board 6:50 PM Golden Temple Mail (12904) to Mumbai.",
      img: "https://images.unsplash.com/photo-1514222134-b57cbb8ce073?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Golden Temple & Langar", tag: "Keep", meta: "Free · Open 24/7", desc: "Cover head (scarves free at gate), deposit shoes, visit early morning to beat Jan 1 crowd." },
        { name: "Jallianwala Bagh (if missed on D8)", tag: "Keep", meta: "Free · 7 AM–6 PM (Winter)", desc: "Steps from Golden Temple; easy morning loop with Heritage Street." },
      ],
    },
    {
      day: "D10 · Jan 2", meals: "No meals",
      route: "Arrive Mumbai Central (~11:50 PM)",
      plan: "Full day on train relaxing & settling trip expenses in Hangman. Reach Mumbai Central ~11:50 PM.",
      img: "https://images.unsplash.com/photo-1529253355930-ddbe423a2ac7?auto=format&fit=crop&w=900&q=75",
      alts: [
        { name: "Settle up in Hangman Balances tab", tag: "Keep", meta: "Free · Offline-ready", desc: "Review simplified transfers before everyone heads home from Mumbai Central." },
      ],
    },
  ];

  function badgeClass(tag) {
    if (tag === "Keep") return "badge--keep";
    if (tag === "Skip for Better") return "badge--skip";
    return "badge--opt";
  }

  function renderItinerary() {
    const list = document.getElementById("itinerary-list");
    if (!list) return;
    list.innerHTML = ITINERARY.map((d, idx) => `
      <article class="itin-card" data-day-idx="${idx}">
        <div class="itin-media">
          <img src="${d.img}" alt="${escapeHtml(d.route)}" loading="lazy" onerror="this.style.display='none'">
          <div class="itin-media-scrim">
            <span class="itin-day">${escapeHtml(d.day)}</span>
            <span class="itin-meals">${escapeHtml(d.meals)}</span>
          </div>
        </div>
        <div class="itin-body">
          <h2 class="itin-route">${escapeHtml(d.route)}</h2>
          <p class="itin-plan">${escapeHtml(d.plan)}</p>
          <details class="itin-alts">
            <summary>Better Alternatives &amp; Prices (${d.alts.length})</summary>
            <div class="alt-list">
              ${d.alts.map((a) => `
                <div class="alt-item">
                  <div class="alt-top">
                    <span class="alt-name">${escapeHtml(a.name)}</span>
                    <span class="alt-badge ${badgeClass(a.tag)}">${escapeHtml(a.tag)}</span>
                  </div>
                  <div class="alt-meta">${escapeHtml(a.meta)}</div>
                  <p class="alt-desc">${escapeHtml(a.desc)}</p>
                </div>`).join("")}
            </div>
          </details>
        </div>
      </article>`).join("");
  }

  /* ---------------- Trip Vault ---------------- */
  function renderVault() {
    const vault = document.getElementById("trip-vault");
    if (!vault) return;
    const notes = state.notes || {};
    vault.querySelectorAll("[data-vault]").forEach((el) => {
      if (document.activeElement === el) return;
      el.value = notes[el.dataset.vault] || "";
    });
    const status = document.getElementById("vault-status");
    if (status && notes.updatedAt) {
      status.textContent = `Updated ${formatDateTime(notes.updatedAt)}`;
    }
  }

  let vaultTimer;
  document.getElementById("trip-vault").addEventListener("input", (ev) => {
    const el = ev.target.closest("[data-vault]");
    if (!el) return;
    const key = el.dataset.vault;
    const val = el.value;
    if (!state.notes || typeof state.notes !== "object") state.notes = {};
    state.notes[key] = val;
    state.notes.updatedAt = Date.now();
    saveState();
    const status = document.getElementById("vault-status");
    if (status) status.textContent = navigator.onLine ? "Syncing…" : "Saved offline";
    clearTimeout(vaultTimer);
    vaultTimer = setTimeout(() => sync.saveVaultField(key, val), 350);
  });

  /* ---------------- Cloud Sync (Firestore Offline-First) ---------------- */
  const sync = {
    enabled: false,
    db: null,
    fs: null,
    docId: (s) => encodeURIComponent(String(s).trim().toLowerCase()),
    addPerson(name) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "people", this.docId(name)), { name }).catch(() => {});
    },
    removePerson(name) {
      if (!this.enabled) return;
      const { doc, deleteDoc } = this.fs;
      deleteDoc(doc(this.db, "trips", TRIP_ID, "people", this.docId(name))).catch(() => {});
    },
    saveExpense(ex) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "expenses", String(ex.id)), ex).catch(() => {});
    },
    deleteExpense(id) {
      if (!this.enabled) return;
      const { doc, deleteDoc } = this.fs;
      deleteDoc(doc(this.db, "trips", TRIP_ID, "expenses", String(id))).catch(() => {});
    },
    addChecklistItem(item) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "checklist", item.id), item).catch(() => {});
    },
    toggleChecklist(itemId, person, checked) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "checklist", itemId), { packed: { [person]: checked } }, { merge: true }).catch(() => {});
    },
    deleteChecklistItem(itemId) {
      if (!this.enabled) return;
      const { doc, deleteDoc } = this.fs;
      deleteDoc(doc(this.db, "trips", TRIP_ID, "checklist", itemId)).catch(() => {});
    },
    saveVaultField(key, val) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "meta", "vault"), { [key]: val, updatedAt: Date.now() }, { merge: true }).catch(() => {});
    },
    saveLive(live) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "meta", "live"), live, { merge: true }).catch(() => {});
    },
    savePhoto(photo) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "photos", photo.id), photo).catch(() => {});
    },
    deletePhoto(id) {
      if (!this.enabled) return;
      const { doc, deleteDoc } = this.fs;
      deleteDoc(doc(this.db, "trips", TRIP_ID, "photos", id)).catch(() => {});
    },
    saveAlbum(album) {
      if (!this.enabled) return;
      const { doc, setDoc } = this.fs;
      setDoc(doc(this.db, "trips", TRIP_ID, "albums", this.docId(album.name)), album).catch(() => {});
    },
  };

  function updateSyncPill(mode) {
    const pill = document.getElementById("sync-pill");
    if (!pill) return;
    pill.classList.remove("is-online", "is-offline");
    if (mode === "online") {
      pill.textContent = "Synced";
      pill.classList.add("is-online");
    } else if (mode === "offline") {
      pill.textContent = "Offline";
      pill.classList.add("is-offline");
    } else {
      pill.textContent = "Local";
    }
  }

  async function initCloudSync() {
    if (!FIREBASE_CONFIG.apiKey || FIREBASE_CONFIG.apiKey.startsWith("PASTE_")) {
      updateSyncPill("local");
      return;
    }
    updateSyncPill(navigator.onLine ? "online" : "offline");
    window.addEventListener("online", () => updateSyncPill("online"));
    window.addEventListener("offline", () => updateSyncPill("offline"));

    try {
      const [{ initializeApp }, fs] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js"),
      ]);
      const app = initializeApp(FIREBASE_CONFIG);
      let db;
      try {
        db = fs.initializeFirestore(app, {
          localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
        });
        fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), { includeMetadataChanges: true }, (snap) => {
        if (!snap.exists()) {
          if (state.notes && Object.keys(state.notes).length > 0 && !snap.metadata.fromCache) {
            fs.setDoc(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), state.notes, { merge: true }).catch(() => {});
          }
          return;
        }
        state.notes = Object.assign({}, state.notes, snap.data());
        saveState();
        renderVault();
      });

      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "live"), { includeMetadataChanges: true }, (snap) => {
        if (snap.exists()) {
          applyLiveState(snap.data());
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "albums"), (snap) => {
        if (snap.empty && !snap.metadata.fromCache) {
          photoState.albums.forEach((a) => sync.saveAlbum(a));
          return;
        }
        if (!snap.empty) {
          const remoteAlbums = snap.docs.map((d) => d.data()).filter((a) => a && a.name);
          const merged = new Map(photoState.albums.map((a) => [a.name, a]));
          remoteAlbums.forEach((a) => merged.set(a.name, a));
          photoState.albums = [...merged.values()];
          idbPutAll("albums", photoState.albums);
          renderPhotos();
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "photos"), (snap) => {
        if (snap.empty && photoState.photos.length > 0 && !snap.metadata.fromCache) {
          photoState.photos.forEach((p) => sync.savePhoto(p));
          return;
        }
        const remote = snap.docs.map((d) => d.data()).filter((p) => p && p.id && p.dataUrl);
        photoState.photos = remote.sort((a, b) => b.createdAt - a.createdAt);
        idbSyncPhotos(photoState.photos);
        renderPhotos();
      });
    } catch {
        db = fs.getFirestore(app);
      }

      sync.db = db;
      sync.fs = fs;
      sync.enabled = true;

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "people"), { includeMetadataChanges: true }, (snap) => {
        if (snap.empty && state.people.length > 0 && !snap.metadata.fromCache) {
          state.people.forEach((p) => sync.addPerson(p));
          return;
        }
        state.people = snap.docs.map((d) => d.data().name).filter(Boolean).sort((a, b) => a.localeCompare(b));
        saveState();
        renderAll();
        updateSyncPill(navigator.onLine && !snap.metadata.hasPendingWrites ? "online" : "offline");
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "expenses"), { includeMetadataChanges: true }, (snap) => {
        if (snap.empty && state.expenses.length > 0 && !snap.metadata.fromCache) {
          state.expenses.forEach((ex) => sync.saveExpense(ex));
          return;
        }
        const list = snap.docs.map((d) => d.data()).filter((e) => e && e.id != null);
        const maxId = list.reduce((m, e) => Math.max(m, Number(e.id) || 0), 0);
        state.expenses = list;
        state.nextId = Math.max(state.nextId, maxId + 1);
        saveState();
        renderAll();
      });

      let seededRemote = false;
      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "checklist"), { includeMetadataChanges: true }, (snap) => {
        if (snap.empty && !seededRemote && !snap.metadata.fromCache) {
          seededRemote = true;
          const base = state.checklist.length > 0 ? state.checklist : seedChecklist();
          base.forEach((item) => sync.addChecklistItem(item));
          return;
        }
        if (!snap.empty) {
          const items = snap.docs.map((d) => d.data()).filter((it) => it && it.id);
          items.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
          state.checklist = items;
          saveState();
          renderChecklist();
        }
      });
      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), { includeMetadataChanges: true }, (snap) => {
        if (!snap.exists()) {
          if (state.notes && Object.keys(state.notes).length > 0 && !snap.metadata.fromCache) {
            fs.setDoc(fs.doc(db, "trips", TRIP_ID, "meta", "vault"), state.notes, { merge: true }).catch(() => {});
          }
          return;
        }
        state.notes = Object.assign({}, state.notes, snap.data());
        saveState();
        renderVault();
      });

      fs.onSnapshot(fs.doc(db, "trips", TRIP_ID, "meta", "live"), { includeMetadataChanges: true }, (snap) => {
        if (snap.exists()) {
          applyLiveState(snap.data());
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "albums"), (snap) => {
        if (snap.empty && !snap.metadata.fromCache) {
          photoState.albums.forEach((a) => sync.saveAlbum(a));
          return;
        }
        if (!snap.empty) {
          const remoteAlbums = snap.docs.map((d) => d.data()).filter((a) => a && a.name);
          const merged = new Map(photoState.albums.map((a) => [a.name, a]));
          remoteAlbums.forEach((a) => merged.set(a.name, a));
          photoState.albums = [...merged.values()];
          idbPutAll("albums", photoState.albums);
          renderPhotos();
        }
      });

      fs.onSnapshot(fs.collection(db, "trips", TRIP_ID, "photos"), (snap) => {
        if (snap.empty && photoState.photos.length > 0 && !snap.metadata.fromCache) {
          photoState.photos.forEach((p) => sync.savePhoto(p));
          return;
        }
        const remote = snap.docs.map((d) => d.data()).filter((p) => p && p.id && p.dataUrl);
        photoState.photos = remote.sort((a, b) => b.createdAt - a.createdAt);
        idbSyncPhotos(photoState.photos);
        renderPhotos();
      });
    } catch {
      updateSyncPill("offline");
    }
  }

  /* ---------------- FX: Snowfall, Confetti & Altitude ---------------- */
  const fxCanvas = document.getElementById("fx-canvas");
  const fxCtx = fxCanvas ? fxCanvas.getContext("2d") : null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ALT_MODES = [
    { label: "Jibhi · 1,600m", short: "❄️ 1.6km", count: 32, speed: 0.75, alt: "mid" },
    { label: "Jalori Pass · 3,120m", short: "❄️ 3.1km", count: 68, speed: 1.35, alt: "high" },
    { label: "Mumbai · 14m", short: "❄️ 14m", count: 10, speed: 0.45, alt: "low" },
    { label: "Snow Off", short: "❄️ Off", count: 0, speed: 0, alt: "off" },
  ];
  let altIdx = Number(localStorage.getItem("hangman.alt") || 0) % ALT_MODES.length;
  let flakes = [];
  let confetti = [];
  let fxRaf = null;

  function resizeFx() {
    if (!fxCanvas) return;
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
  }

  function syncFlakes() {
    const mode = ALT_MODES[altIdx];
    const target = reducedMotion ? 0 : mode.count;
    while (flakes.length < target) {
      flakes.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: 1.2 + Math.random() * 2.4,
        d: Math.random() * Math.PI * 2,
        o: 0.25 + Math.random() * 0.45,
      });
    }
    if (flakes.length > target) flakes.length = target;
    document.body.dataset.alt = mode.alt;
    const btn = document.getElementById("btn-altitude");
    if (btn) btn.textContent = mode.short;
  }

  function launchConfetti() {
    if (reducedMotion || !fxCtx) return;
    const colors = ["#2DD4BF", "#F59E0B", "#FB7185", "#60A5FA", "#A78BFA"];
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = 0; i < 85; i++) {
      confetti.push({
        x: w * 0.5 + (Math.random() - 0.5) * 140,
        y: h * 0.45,
        vx: (Math.random() - 0.5) * 12,
        vy: -5 - Math.random() * 9,
        size: 5 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 1,
      });
    }
    startFxLoop();
  }

  function tickFx() {
    if (!fxCtx) return;
    const w = fxCanvas.width, h = fxCanvas.height;
    fxCtx.clearRect(0, 0, w, h);
    const mode = ALT_MODES[altIdx];

    if (!reducedMotion && flakes.length > 0) {
      for (const f of flakes) {
        f.y += mode.speed * (0.6 + f.r * 0.25);
        f.x += Math.sin(f.d += 0.015) * 0.45;
        if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
        if (f.x > w + 6) f.x = -6;
        if (f.x < -6) f.x = w + 6;
        fxCtx.fillStyle = `rgba(255,255,255,${f.o})`;
        fxCtx.beginPath();
        fxCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        fxCtx.fill();
      }
    }

    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.x += c.vx;
      c.y += c.vy;
      c.vy += 0.28;
      c.vx *= 0.985;
      c.rot += c.vr;
      c.life -= 0.011;
      if (c.life <= 0 || c.y > h + 20) { confetti.splice(i, 1); continue; }
      fxCtx.save();
      fxCtx.globalAlpha = Math.max(0, c.life);
      fxCtx.translate(c.x, c.y);
      fxCtx.rotate(c.rot);
      fxCtx.fillStyle = c.color;
      fxCtx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size * 0.55);
      fxCtx.restore();
    }

    if (flakes.length > 0 || confetti.length > 0) {
      fxRaf = requestAnimationFrame(tickFx);
    } else {
      fxRaf = null;
    }
  }

  function startFxLoop() {
    if (!fxRaf && (flakes.length > 0 || confetti.length > 0)) {
      fxRaf = requestAnimationFrame(tickFx);
    }
  }

  if (fxCanvas) {
    resizeFx();
    window.addEventListener("resize", resizeFx);
    syncFlakes();
    startFxLoop();
    document.getElementById("btn-altitude")?.addEventListener("click", () => {
      altIdx = (altIdx + 1) % ALT_MODES.length;
      localStorage.setItem("hangman.alt", String(altIdx));
      syncFlakes();
      startFxLoop();
      showToast(`Altitude: ${ALT_MODES[altIdx].label}`);
    });
  }

  /* ---------------- Interactive SVG Route Tracker & Live GPS ---------------- */
  const ROUTE_STOPS = [
    { code: "BOM", name: "Mumbai", label: "Mumbai · Dec 24 (D1)", t: 0, dayIdx: 0, lat: 19.076, lon: 72.8777 },
    { code: "UMB", name: "Ambala", label: "Ambala · Dec 25 (D2)", t: 0.17, dayIdx: 1, lat: 30.3782, lon: 76.7767 },
    { code: "JBH", name: "Jibhi", label: "Jibhi · Dec 25–26 (D3)", t: 0.34, dayIdx: 2, lat: 31.6346, lon: 77.3452 },
    { code: "MNL", name: "Manali", label: "Manali · Dec 27–28 (D4–5)", t: 0.52, dayIdx: 3, lat: 32.2432, lon: 77.1892 },
    { code: "BIR", name: "Bir", label: "Bir · Dec 29–30 (D6–7)", t: 0.69, dayIdx: 5, lat: 32.0445, lon: 76.7235 },
    { code: "ASR", name: "Amritsar", label: "Amritsar · Dec 31–Jan 1 (D8–9)", t: 0.85, dayIdx: 7, lat: 31.634, lon: 74.8723 },
    { code: "BOM", name: "Mumbai", label: "Mumbai · Jan 2 (D10)", t: 1, dayIdx: 9, lat: 19.076, lon: 72.8777 },
  ];

  let routeSelectStop = null;

  function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findNearestStop(lat, lon) {
    const isReturn = new Date() >= new Date("2027-01-01T00:00:00");
    let bestIdx = 0;
    let bestDist = Infinity;
    ROUTE_STOPS.forEach((s, idx) => {
      if (idx === 0 && isReturn) return;
      if (idx === 6 && !isReturn) return;
      const d = haversineKm(lat, lon, s.lat, s.lon);
      if (d < bestDist) { bestDist = d; bestIdx = idx; }
    });
    const stop = ROUTE_STOPS[bestIdx];
    const km = Math.round(bestDist);
    return {
      stopIdx: bestIdx,
      place: km <= 25 ? `Near ${stop.name} (${km} km)` : `${km} km from ${stop.name}`,
    };
  }

  function applyLiveState(live) {
    if (!live || typeof live !== "object") return;
    try { localStorage.setItem("hangman.live", JSON.stringify(live)); } catch {}
    const bar = document.getElementById("route-live-bar");
    const altBtn = document.getElementById("btn-altitude");

    const altText = live.altitude != null ? `${Math.round(live.altitude).toLocaleString("en-IN")}m` : "";
    const tempText = live.temp != null ? `${Math.round(live.temp)}°C` : "";
    const timeText = live.updatedAt ? formatDateTime(live.updatedAt) : "";
    const parts = [live.place, altText, tempText, timeText].filter(Boolean);

    if (bar && parts.length > 0) {
      bar.innerHTML = `<span class="live-dot" aria-hidden="true"></span><span>${escapeHtml(parts.join(" · "))}</span>`;
    }
    if (altBtn && (altText || tempText)) {
      altBtn.textContent = `🏔️ ${[altText, tempText].filter(Boolean).join(" · ")}`;
    }
    if (typeof live.altitude === "number") {
      altIdx = live.altitude >= 2500 ? 1 : live.altitude >= 1000 ? 0 : 2;
      syncFlakes();
      if (altBtn && (altText || tempText)) {
        altBtn.textContent = `🏔️ ${[altText, tempText].filter(Boolean).join(" · ")}`;
      }
      startFxLoop();
    }
    if (typeof live.stopIdx === "number" && routeSelectStop) {
      routeSelectStop(live.stopIdx, false);
    }
  }

  async function publishGpsFix(pos) {
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    const nearest = findNearestStop(lat, lon);
    let altitude = pos.coords.altitude != null ? Math.round(pos.coords.altitude) : null;
    let temp = null;

    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m&elevation=nan`);
      if (res.ok) {
        const data = await res.json();
        if (typeof data.elevation === "number") altitude = Math.round(data.elevation);
        if (data.current && typeof data.current.temperature_2m === "number") temp = Math.round(data.current.temperature_2m * 10) / 10;
      }
    } catch {}

    const live = {
      lat: Math.round(lat * 10000) / 10000,
      lon: Math.round(lon * 10000) / 10000,
      altitude,
      temp,
      place: nearest.place,
      stopIdx: nearest.stopIdx,
      updatedAt: Date.now(),
    };
    applyLiveState(live);
    sync.saveLive(live);
  }

  let gpsWatchId = null;
  let lastGpsPush = 0;

  function initLiveGpsButton() {
    const btn = document.getElementById("btn-live-gps");
    if (!btn) return;
    btn.addEventListener("click", () => {
      if (!("geolocation" in navigator)) {
        showToast("GPS not supported on this device");
        return;
      }
      if (gpsWatchId != null) {
        navigator.geolocation.clearWatch(gpsWatchId);
        gpsWatchId = null;
        btn.classList.remove("is-live");
        btn.textContent = "📍 Go Live";
        showToast("Live GPS paused");
        return;
      }
      btn.classList.add("is-live");
      btn.textContent = "📍 Live ON";
      showToast("Sharing live altitude, temp & route");
      lastGpsPush = 0;
      gpsWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const now = Date.now();
          if (now - lastGpsPush < 45000) return;
          lastGpsPush = now;
          publishGpsFix(pos);
        },
        () => {
          showToast("Allow location access to share live altitude");
          navigator.geolocation.clearWatch(gpsWatchId);
          gpsWatchId = null;
          btn.classList.remove("is-live");
          btn.textContent = "📍 Go Live";
        },
        { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 }
      );
    });
  }

  function initRouteTracker() {
    const path = document.getElementById("route-path-active");
    const stopsG = document.getElementById("route-stops");
    const marker = document.getElementById("route-marker");
    const labelEl = document.getElementById("route-active-label");
    if (!path || !stopsG || !marker) return;

    const totalLen = path.getTotalLength();
    path.style.strokeDasharray = String(totalLen);
    path.style.strokeDashoffset = String(totalLen);
    path.style.transition = "stroke-dashoffset 0.5s cubic-bezier(0.22, 1, 0.36, 1)";

    const pts = ROUTE_STOPS.map((s) => ({ ...s, pt: path.getPointAtLength(s.t * totalLen) }));
    stopsG.innerHTML = pts.map((s, i) => `
      <g class="route-stop" data-stop-idx="${i}" role="button" tabindex="0" aria-label="${escapeHtml(s.label)}">
        <circle cx="${s.pt.x.toFixed(1)}" cy="${s.pt.y.toFixed(1)}" r="10" fill="transparent"/>
        <circle cx="${s.pt.x.toFixed(1)}" cy="${s.pt.y.toFixed(1)}" r="3.5" fill="var(--surface)" stroke="var(--ink-soft)" stroke-width="1.8"/>
        <text x="${s.pt.x.toFixed(1)}" y="${(s.pt.y + 15).toFixed(1)}">${s.code}</text>
      </g>`).join("");

    function selectStop(i, scrollToDay = false) {
      const s = pts[i];
      if (!s) return;
      marker.setAttribute("cx", s.pt.x.toFixed(1));
      marker.setAttribute("cy", s.pt.y.toFixed(1));
      path.style.strokeDashoffset = String(totalLen * (1 - s.t));
      if (labelEl) labelEl.textContent = s.label;
      stopsG.querySelectorAll(".route-stop").forEach((g, idx) => g.classList.toggle("is-current", idx === i));
      if (scrollToDay) {
        const card = document.querySelector(`.itin-card[data-day-idx="${s.dayIdx}"]`);
        if (card) {
          document.querySelectorAll(".itin-card.is-highlighted").forEach((c) => c.classList.remove("is-highlighted"));
          card.classList.add("is-highlighted");
          card.scrollIntoView({ behavior: "smooth", block: "center" });
          setTimeout(() => card.classList.remove("is-highlighted"), 2000);
        }
      }
    }

    routeSelectStop = selectStop;
    stopsG.addEventListener("click", (ev) => {
      const g = ev.target.closest("[data-stop-idx]");
      if (g) selectStop(Number(g.dataset.stopIdx), true);
    });
    selectStop(0, false);

    try {
      const cachedLive = JSON.parse(localStorage.getItem("hangman.live") || "null");
      if (cachedLive) applyLiveState(cachedLive);
    } catch {}
    initLiveGpsButton();
  }

  /* ---------------- 3D Tilt & Gyroscope Cards ---------------- */
  function initTiltCards() {
    if (reducedMotion) return;
    const viewPort = document.querySelector(".view-port");
    if (!viewPort) return;

    viewPort.addEventListener("pointermove", (ev) => {
      const card = ev.target.closest(".itin-card, .vault-card");
      if (!card || ev.pointerType === "touch") return;
      const r = card.getBoundingClientRect();
      const dx = (ev.clientX - r.left) / r.width - 0.5;
      const dy = (ev.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(800px) rotateX(${(-dy * 5).toFixed(2)}deg) rotateY(${(dx * 5).toFixed(2)}deg)`;
    });

    viewPort.addEventListener("pointerout", (ev) => {
      const card = ev.target.closest(".itin-card, .vault-card");
      if (card && !card.contains(ev.relatedTarget)) card.style.transform = "";
    });

    if ("DeviceOrientationEvent" in window) {
      let lastTilt = 0;
      window.addEventListener("deviceorientation", (ev) => {
        const now = performance.now();
        if (now - lastTilt < 60 || ev.beta == null || ev.gamma == null) return;
        lastTilt = now;
        const rx = Math.max(-3, Math.min(3, (ev.beta - 45) * 0.08));
        const ry = Math.max(-3, Math.min(3, ev.gamma * 0.08));
        document.querySelectorAll("#view-itinerary:not([hidden]) .itin-card").forEach((card) => {
          card.style.transform = `perspective(800px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
        });
      }, { passive: true });
    }
  }

  /* ---------------- Photos & Albums (IndexedDB + Firestore) ---------------- */
  const DEFAULT_ALBUMS = ["Jibhi", "Manali", "Bir", "Amritsar"].map((name, i) => ({ name, createdAt: i + 1 }));
  const photoState = {
    albums: [...DEFAULT_ALBUMS],
    photos: [],
    activeAlbum: "All",
    openId: null,
  };
  let photoDbPromise = null;

  function openPhotoDb() {
    if (photoDbPromise) return photoDbPromise;
    photoDbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("no idb"));
      const req = indexedDB.open("hangman-photos", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
        if (!db.objectStoreNames.contains("albums")) db.createObjectStore("albums", { keyPath: "name" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return photoDbPromise;
  }

  async function idbGetAll(storeName) {
    try {
      const db = await openPhotoDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  async function idbPut(storeName, item) {
    try {
      const db = await openPhotoDb();
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(item);
    } catch {}
  }

  async function idbPutAll(storeName, items) {
    try {
      const db = await openPhotoDb();
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      items.forEach((it) => store.put(it));
    } catch {}
  }

  async function idbDelete(storeName, key) {
    try {
      const db = await openPhotoDb();
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(key);
    } catch {}
  }

  async function idbSyncPhotos(items) {
    try {
      const db = await openPhotoDb();
      const tx = db.transaction("photos", "readwrite");
      const store = tx.objectStore("photos");
      store.clear();
      items.forEach((it) => store.put(it));
    } catch {}
  }

  function compressPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxSide = 900;
        let w = img.width, h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
          else { w = Math.round((w * maxSide) / h); h = maxSide; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.68));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
      img.src = url;
    });
  }

  function renderPhotos() {
    const bar = document.getElementById("album-bar");
    const grid = document.getElementById("photo-grid");
    if (!bar || !grid) return;

    const albumNames = ["All", ...photoState.albums.map((a) => a.name)];
    bar.innerHTML = albumNames.map((nm) => `
      <button type="button" class="album-pill ${photoState.activeAlbum === nm ? "is-active" : ""}" data-album="${escapeHtml(nm)}">${escapeHtml(nm)}</button>
    `).join("") + `<button type="button" class="album-pill album-pill--add" id="btn-add-album">+ Album</button>`;

    const filtered = photoState.activeAlbum === "All"
      ? photoState.photos
      : photoState.photos.filter((p) => p.album === photoState.activeAlbum);

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><strong>No photos yet</strong>Use Camera or Upload above to add trip memories.</div>`;
      return;
    }

    grid.innerHTML = filtered.map((p) => `
      <button type="button" class="photo-tile" data-photo-id="${escapeHtml(p.id)}">
        <img src="${p.dataUrl}" alt="${escapeHtml(p.album || "Trip photo")}" loading="lazy">
        <span class="photo-tile-tag">${escapeHtml(p.album || "General")}</span>
      </button>`).join("");
  }

  async function handlePhotoFiles(fileList) {
    const files = [...(fileList || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    const album = photoState.activeAlbum === "All" ? "General" : photoState.activeAlbum;
    showToast(`Saving ${files.length} photo${files.length > 1 ? "s" : ""}…`);
    for (const f of files) {
      try {
        const dataUrl = await compressPhoto(f);
        const photo = {
          id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          album,
          dataUrl,
          createdAt: Date.now(),
        };
        photoState.photos.unshift(photo);
        await idbPut("photos", photo);
        sync.savePhoto(photo);
      } catch {}
    }
    renderPhotos();
    showToast("Photo saved");
  }

  async function initPhotos() {
    const [savedAlbums, savedPhotos] = await Promise.all([idbGetAll("albums"), idbGetAll("photos")]);
    if (savedAlbums.length > 0) {
      photoState.albums = savedAlbums;
    } else {
      await idbPutAll("albums", photoState.albums);
    }
    photoState.photos = savedPhotos.sort((a, b) => b.createdAt - a.createdAt);
    renderPhotos();

    document.getElementById("input-photo-camera")?.addEventListener("change", (ev) => {
      handlePhotoFiles(ev.target.files);
      ev.target.value = "";
    });
    document.getElementById("input-photo-upload")?.addEventListener("change", (ev) => {
      handlePhotoFiles(ev.target.files);
      ev.target.value = "";
    });

    document.getElementById("album-bar")?.addEventListener("click", async (ev) => {
      if (ev.target.id === "btn-add-album") {
        const name = (prompt("New album name (e.g. Bonfire, Train):") || "").trim();
        if (!name) return;
        if (photoState.albums.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
          showToast("Album already exists");
          return;
        }
        const album = { name, createdAt: Date.now() };
        photoState.albums.push(album);
        photoState.activeAlbum = name;
        await idbPut("albums", album);
        sync.saveAlbum(album);
        renderPhotos();
        return;
      }
      const pill = ev.target.closest("[data-album]");
      if (!pill) return;
      photoState.activeAlbum = pill.dataset.album;
      renderPhotos();
    });

    const lightbox = document.getElementById("photo-lightbox");
    document.getElementById("photo-grid")?.addEventListener("click", (ev) => {
      const tile = ev.target.closest("[data-photo-id]");
      if (!tile || !lightbox) return;
      const p = photoState.photos.find((x) => x.id === tile.dataset.photoId);
      if (!p) return;
      photoState.openId = p.id;
      document.getElementById("lightbox-img").src = p.dataUrl;
      document.getElementById("lightbox-meta").textContent = `${p.album || "General"} · ${formatDateTime(p.createdAt)}`;
      document.getElementById("lightbox-download").href = p.dataUrl;
      lightbox.hidden = false;
    });

    document.getElementById("btn-close-lightbox")?.addEventListener("click", () => {
      if (lightbox) lightbox.hidden = true;
    });
    lightbox?.addEventListener("click", (ev) => {
      if (ev.target === lightbox) lightbox.hidden = true;
    });
    document.getElementById("btn-delete-photo")?.addEventListener("click", async () => {
      if (!photoState.openId || !confirm("Delete this photo?")) return;
      const id = photoState.openId;
      photoState.photos = photoState.photos.filter((p) => p.id !== id);
      await idbDelete("photos", id);
      sync.deletePhoto(id);
      if (lightbox) lightbox.hidden = true;
      renderPhotos();
      showToast("Photo deleted");
    });
  }

  /* ---------------- Init ---------------- */
  switchView("itinerary");
  renderAll();
  renderItinerary();
  initRouteTracker();
  initTiltCards();
  initPhotos();
  initCloudSync();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();
