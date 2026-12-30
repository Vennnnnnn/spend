"use strict";

// ==============================
// Utilities
// ==============================

const $ = (s) => document.querySelector(s);

const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );

const money = (n) => "RM " + (n / 100).toFixed(2);
const uid = () => crypto.randomUUID();

const day = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const stamp = (t) =>
  new Date(t).toLocaleString("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
  });

const sorted = (a) => [...a].sort((a, b) => b.ts - a.ts);

// ==============================
// Initial data
// ==============================

const initial = () => ({
  version: 1,
  categories: ["Food", "Petrol", "Toll", "Parking", "Groceries", "Shopping", "Others"].map((name, i) => ({
    id: i === 1 ? "petrol" : uid(),
    name,
    archived: false,
  })),
  payments: ["TnG", "Cash", "Credit Card", "Debit Card", "DuitNow"].map((name, i) => ({
    id: i === 0 ? "tng" : uid(),
    name,
    archived: false,
  })),
  expenses: [],
  balances: [],
});

let db, data;
let tab = "record";
let mode = "expense";
let view = "spending";
let period = "month";
let selectedDay = day(Date.now());
let selectedMonth = selectedDay.slice(0, 7);
let edit = null;
let cat = "";
let pay = "";
let amount = "";
let mileage = "";
let expenseNote = "";

// ==============================
// IndexedDB
// ==============================

function openDB() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("spend-local", 1);

    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains("state")) {
        r.result.createObjectStore("state");
      }
    };

    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function read() {
  return new Promise((resolve, reject) => {
    const r = db.transaction("state").objectStore("state").get("data");

    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function persist(next) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state", "readwrite");

    tx.objectStore("state").put(next, "data");

    tx.oncomplete = () => {
      data = next;
      resolve();
    };

    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function change(fn) {
  const next = JSON.parse(JSON.stringify(data));
  fn(next);
  await persist(next);
}

function notice(s) {
  if ($("#notice")) $("#notice").textContent = s;
}

function reset() {
  edit = null;
  amount = "";
  mileage = "";
  expenseNote = "";
}

function capture() {
  if ($("#amount")) amount = $("#amount").value;
  if ($("#mileage")) mileage = $("#mileage").value;
  if ($("#expenseNote")) expenseNote = $("#expenseNote").value;
}

// ==============================
// Appearance
// ==============================

const palettes = {
  light: [
    ["Green", "#356953"],
    ["Blue", "#315f9d"],
    ["Purple", "#76519a"],
    ["Rose", "#a34765"],
    ["Amber", "#87591d"],
  ],
  dark: [
    ["Mint", "#83c9ab"],
    ["Sky", "#8bbcf9"],
    ["Lavender", "#c4a6f5"],
    ["Pink", "#f2a2b9"],
    ["Gold", "#e9bc76"],
  ],
};

function appearance() {
  const a = data?.appearance || {};

  return {
    theme: a.theme === "dark" ? "dark" : "light",
    light: Number.isInteger(a.light) && a.light >= 0 && a.light < 5 ? a.light : 0,
    dark: Number.isInteger(a.dark) && a.dark >= 0 && a.dark < 5 ? a.dark : 0,
  };
}

function applyAppearance() {
  const a = appearance();
  const root = document.documentElement;

  root.dataset.theme = a.theme;

  root.style.setProperty("--accent", palettes[a.theme][a[a.theme]][1]);

  const meta = $('meta[name="theme-color"]');

  if (meta) {
    meta.content = a.theme === "dark" ? "#151a1e" : "#f8f9f7";
  }
}

// ==============================
// Reusable UI components
// ==============================

function optionName(type, id) {
  return data[type].find((x) => x.id === id)?.name || "Unknown";
}

function chips(type, chosen) {
  return `
        <div class="chips">
            ${data[type]
              .filter((x) => !x.archived || (x.id === chosen && edit))
              .map(
                (x) => `
                    <button
                        type="button"
                        data-action="choose"
                        data-type="${type}"
                        data-id="${esc(x.id)}"
                        class="${chosen === x.id ? "active" : ""}">
                        ${esc(x.name)}
                    </button>
                `,
              )
              .join("")}
        </div>
    `;
}

function seg(items, current, action) {
  return `
        <div class="seg">
            ${items
              .map(
                ([id, label]) => `
                <button
                    type="button"
                    data-action="${action}"
                    data-id="${id}"
                    class="${current === id ? "active" : ""}">
                    ${label}
                </button>
            `,
              )
              .join("")}
        </div>
    `;
}

function expenseRow(r, full = false) {
  return `
        <div class="row">
            <div class="grow">
                <strong>
                    ${esc(optionName("categories", r.cat))}
                </strong>
                • ${esc(optionName("payments", r.pay))}
                ${
                  r.note
                    ? ` • 
                    ${esc(r.note)}
                `
                    : ""
                }

                ${
                  full
                    ? `
                    <div class="sub">
                        ${esc(stamp(r.ts))}
                        ${r.mileage != null ? " · " + esc(r.mileage.toLocaleString()) + " km" : ""}
                    </div>
                `
                    : ""
                }
            </div>

            <span class="money">${money(r.cents)}</span>

            ${
              full
                ? `
                <div class="actions">
                    <button
                        data-action="edit-expense"
                        data-id="${r.id}">
                        Edit
                    </button>

                    <button
                        class="danger"
                        data-action="delete-expense"
                        data-id="${r.id}">
                        ×
                    </button>
                </div>
            `
                : ""
            }
        </div>
    `;
}

// ==============================
// Tab 1: Record
// ==============================

function record() {
  const last = sorted(data.balances)[0];

  const lastPetrol = sorted(data.expenses.filter((r) => r.cat === "petrol"))[0];

  return `
        ${seg(
          [
            ["expense", "Expense"],
            ["balance", "TNG Balance"],
          ],
          mode,
          "mode",
        )}

        <form id="recordForm">

            ${
              mode === "balance"
                ? `
                <div class="panel">
                    <small>LAST RECORDED BALANCE</small>

                    <div class="big">
                        ${last ? money(last.cents) : "—"}
                    </div>

                    <small>
                        ${last ? esc(stamp(last.ts)) : "No balance recorded yet"}
                    </small>
                </div>
            `
                : ""
            }

            <label for="amount">
                ${mode === "expense" ? "Amount (RM)" : "Current TNG balance (RM)"}
            </label>

            <input
                class="amount"
                id="amount"
type="text"
inputmode="numeric"
autocomplete="off"
maxlength="12"
                required
                placeholder="0.00"
                value="${esc(amount)}">

            ${
              mode === "expense"
                ? `

                <label>Category</label>
                ${chips("categories", cat)}

                ${
                  cat === "petrol"
                    ? `
                    <label for="mileage">Odometer (km)</label>

                    <input
                        id="mileage"
                        type="number"
                        inputmode="numeric"
                        min="0"
                        max="99999999"
                        step="1"
                        required
                        value="${esc(mileage)}"
                        placeholder="Current mileage">

                    ${
                      lastPetrol
                        ? `
                        <div class="sub">
                            Last recorded:
                            ${lastPetrol.mileage} km
                        </div>
                    `
                        : ""
                    }
                `
                    : ""
                }

                <label>Paid with</label>
                ${chips("payments", pay)}

                <label for="expenseNote">Note (optional)</label>
                <input
                    id="expenseNote"
                    type="text"
                    maxlength="250"
                    placeholder="Add a note..."
                    value="${esc(expenseNote)}">

            `
                : `
                <div class="sub">
                    Enter the actual balance shown
                    in your TNG app.
                </div>
            `
            }

            <button class="primary" type="submit">
                ${edit ? "Update" : "Save"}
                ${mode === "expense" ? "expense" : "balance"}
            </button>
        </form>

        <p class="center muted">
            ${edit ? "Original date and time retained" : "Date and time recorded automatically"}
        </p>

        ${edit ? '<button data-action="cancel">Cancel edit</button>' : ""}

        <hr class="divider">

        <h3>Recent expenses</h3>

        ${
          sorted(data.expenses)
            .slice(0, 5)
            .map((r) => expenseRow(r))
            .join("") || '<p class="muted">No expenses yet.</p>'
        }
    `;
}

// ==============================
// Tab 2: Dashboard
// ==============================

const colors = ["#639887", "#dba85c", "#7b9abf", "#b49ac8", "#d48989", "#80b1b7", "#9ca3af", "#c2a27c"];

function dashboard() {
  const top = seg(
    [
      ["spending", "Spending"],
      ["balance", "TNG Balance"],
    ],
    view,
    "view",
  );

  if (view === "balance") {
    const a = sorted(data.balances);

    return (
      top +
      `
            <div class="panel">
                <small>LATEST RECORDED BALANCE</small>

                <div class="big">
                    ${a.length ? money(a[0].cents) : "—"}
                </div>

                <small>
                    ${a.length ? esc(stamp(a[0].ts)) : ""}
                </small>
            </div>

            <h3>Balance history</h3>

            ${
              a
                .map((r, i) => {
                  const p = a[i + 1];

                  const spent = p ? data.expenses.filter((x) => x.pay === "tng" && x.ts > p.ts && x.ts <= r.ts).reduce((s, x) => s + x.cents, 0) : 0;

                  return `
                    <div class="row">
                        <div class="grow">
                            ${esc(stamp(r.ts))}

                            ${
                              p
                                ? `
                                <div class="sub">
                                    Change: ${money(r.cents - p.cents)}
                                </div>
                            `
                                : ""
                            }
                        </div>

                        <span class="money">
                            ${money(r.cents)}
                        </span>

                        <div class="actions">
                            <button
                                data-action="edit-balance"
                                data-id="${r.id}">
                                Edit
                            </button>

                            <button
                                class="danger"
                                data-action="delete-balance"
                                data-id="${r.id}">
                                ×
                            </button>
                        </div>
                    </div>

                    ${
                      p
                        ? `
                        <details>
                            <summary>Reconciliation</summary>

                            <div class="panel sub">
                                Recorded TNG expenses:
                                ${money(spent)}
                                <br>

                                Unreconciled change:
                                ${money(r.cents - p.cents + spent)}
                                <br>

                                May include top-ups, refunds
                                or missing expenses.
                            </div>
                        </details>
                    `
                        : ""
                    }
                `;
                })
                .join("") || '<p class="muted">No balances yet.</p>'
            }
        `
    );
  }

  const a = sorted(data.expenses.filter((r) => (period === "day" ? day(r.ts) === selectedDay : day(r.ts).slice(0, 7) === selectedMonth)));

  const total = a.reduce((s, r) => s + r.cents, 0);

  const groups = data.categories
    .map((c, i) => ({
      name: c.name,
      cents: a.filter((r) => r.cat === c.id).reduce((s, r) => s + r.cents, 0),
      color: colors[i % colors.length],
    }))
    .filter((x) => x.cents > 0)
    .sort((a, b) => b.cents - a.cents);

  let offset = 0;

  const gradient = groups
    .map((g) => {
      const start = offset;
      offset += (g.cents / total) * 100;
      return `${g.color} ${start}% ${offset}%`;
    })
    .join(",");

  return (
    top +
    seg(
      [
        ["day", "Day"],
        ["month", "Month"],
      ],
      period,
      "period",
    ) +
    `

        <div class="datebar">
            <button data-action="prev">‹</button>

            <input
                aria-label="Selected period"
                id="periodDate"
                type="${period === "day" ? "date" : "month"}"
                value="${period === "day" ? selectedDay : selectedMonth}">

            <button data-action="next">›</button>
        </div>

        <div class="chart"
            style="background:${total ? "conic-gradient(" + gradient + ")" : "#e2e8e2"}">

            <div class="hole">
                <small>Total spent</small>
                <strong>${money(total)}</strong>
                <small>${a.length} transactions</small>
            </div>
        </div>

        ${groups
          .map(
            (g) => `
            <div class="row">
                <span class="grow">
                    <i class="dot"
                        style="background:${g.color}">
                    </i>

                    ${esc(g.name)}
                </span>

                <small>
                    ${Math.round((g.cents / total) * 100)}%
                </small>

                <span class="money">
                    ${money(g.cents)}
                </span>
            </div>
        `,
          )
          .join("")}

        <h3>Transactions</h3>

        ${a.map((r) => expenseRow(r, true)).join("") || '<p class="muted">No expenses in this period.</p>'}
    `
  );
}

// ==============================
// Tab 3: Settings
// ==============================

const expanded = new Set(["appearance", "categories", "payments"]);

function section(id, title, body) {
  return `
        <details
            class="setting-section"
            data-section="${id}"
            ${expanded.has(id) ? "open" : ""}>

            <summary>
                ${title}
                <span class="chevron"
                    aria-hidden="true">⌄</span>
            </summary>

            <div class="section-body">
                ${body}
            </div>
        </details>
    `;
}

function used(type, id) {
  return ["petrol", "tng"].includes(id) || data.expenses.some((r) => r[type === "categories" ? "cat" : "pay"] === id);
}

function settings() {
  const a = appearance();

  const appearanceSection = section(
    "appearance",
    "Appearance",
    `
            <label>Theme</label>

            ${seg(
              [
                ["light", "Light"],
                ["dark", "Dark"],
              ],
              a.theme,
              "theme",
            )}

            <label>
                Button colour ·
                ${a.theme === "light" ? "Light" : "Dark"} mode
            </label>

            <div class="swatches">
                ${palettes[a.theme]
                  .map(
                    ([n, c], i) => `
                    <button
                        type="button"
                        class="swatch
                            ${a[a.theme] === i ? "selected" : ""}"
                        style="--swatch:${c}"
                        data-action="accent"
                        data-id="${i}"
                        aria-label="${n}"
                        aria-pressed="${a[a.theme] === i}">

                        <span>
                            ${a[a.theme] === i ? "✓" : ""}
                        </span>

                        <small>${n}</small>
                    </button>
                `,
                  )
                  .join("")}
            </div>

            <p class="muted">
                Each theme remembers its own colour.
            </p>
        `,
  );

  const optionSections = [
    ["categories", "Categories"],
    ["payments", "Payment methods"],
  ]
    .map(([type, title]) =>
      section(
        type,
        title,
        `
        <p class="muted">
            Switch off to hide from new records.
            Swipe left on unused items to delete.
        </p>

        ${data[type]
          .map(
            (x) => `
            <div class="swipe-row
                ${used(type, x.id) ? "protected" : ""}">

                ${
                  used(type, x.id)
                    ? ""
                    : `
                    <button
                        class="delete-reveal"
                        data-action="remove-option"
                        data-type="${type}"
                        data-id="${x.id}"
                        aria-label="Delete ${esc(x.name)}">
                        Delete
                    </button>
                `
                }

                <div class="row setting-row"
                    data-swipe="${used(type, x.id) ? "no" : "yes"}">

                    <span class="grow
                        ${x.archived ? "inactive-name" : ""}">
                        ${esc(x.name)}
                    </span>

                    <div class="actions">

                        <button
                            data-action="rename"
                            data-type="${type}"
                            data-id="${x.id}">
                            Edit
                        </button>

                        <button
                            class="switch"
                            role="switch"
                            aria-checked="${!x.archived}"
                            aria-label="${esc(x.name)} active"
                            data-action="archive"
                            data-type="${type}"
                            data-id="${x.id}">
                            <span></span>
                        </button>
                    </div>
                </div>
            </div>
        `,
          )
          .join("")}

        <form class="inline" data-add="${type}">
            <input
                required
                maxlength="40"
                placeholder="New ${type === "categories" ? "category" : "payment method"}">

            <button type="submit">＋ Add</button>
        </form>
    `,
      ),
    )
    .join("");

  const backupSection = section(
    "backup",
    "Data &amp; backup",
    `
                <button class="backup" data-action="refresh-app">
                ↻ Refresh app
            </button>

            <p class="muted">
                Load the latest version without deleting saved records.
            </p>

            <button class="backup" data-action="xlsx">
                Export Excel (.xlsx)
            </button>

            <button class="backup" data-action="csv">
                Export expenses (.csv)
            </button>

            <button class="backup" data-action="balance-csv">
                Export TNG balances (.csv)
            </button>

            <button class="backup" data-action="json">
                Export full backup (.json)
            </button>

            <button class="backup" data-action="restore">
                Restore backup (.json)
            </button>

            <input
                id="restoreFile"
                type="file"
                accept=".json,application/json"
                hidden>

            <p class="muted">
                Records stay on this device.
                Export a backup regularly.
                Restoring replaces current data.
            </p>

            <button class="backup" data-action="storage">
                Request persistent storage
            </button>
        `,
  );

  const aboutSection = section(
    "about",
    "About",
    `
        <p class="muted">
            A free, minimalist expense tracker.
            Feel free to use it! No login required.
            All data is stored locally on your device.
        </p>
    `,
  );

  return "<h2>Settings</h2>" + appearanceSection + optionSections + backupSection + aboutSection;
}

// ==============================
// Collapsible settings
// ==============================

document.addEventListener(
  "toggle",
  (e) => {
    if (e.target.matches?.("details[data-section]")) {
      const k = e.target.dataset.section;

      if (e.target.open) expanded.add(k);
      else expanded.delete(k);
    }
  },
  true,
);

// ==============================
// Swipe to delete
// ==============================

let swipe = null;

document.addEventListener("pointerdown", (e) => {
  const row = e.target.closest('.setting-row[data-swipe="yes"]');

  if (!row || e.target.closest("button,input")) return;

  swipe = {
    row,
    x: e.clientX,
    y: e.clientY,
    id: e.pointerId,
  };
});

document.addEventListener("pointerup", (e) => {
  if (!swipe || swipe.id !== e.pointerId) return;

  const {row, x, y} = swipe;
  swipe = null;

  const dx = e.clientX - x;
  const dy = e.clientY - y;

  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    row.parentElement.classList.toggle("revealed", dx < 0);
  }
});

document.addEventListener("pointercancel", () => {
  swipe = null;
});

// ==============================
// Render app
// ==============================

function render() {
  if (!data) return;

  applyAppearance();

  const active = (type, id) => data[type].some((x) => x.id === id && (!x.archived || edit));

  if (!active("categories", cat)) {
    cat = data.categories.find((x) => !x.archived)?.id || "";
  }

  if (!active("payments", pay)) {
    pay = data.payments.find((x) => !x.archived)?.id || "";
  }

  $("#screen").innerHTML = tab === "record" ? record() : tab === "dashboard" ? dashboard() : settings();

  document.querySelectorAll("nav button").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
}

// ==============================
// Data exports
// ==============================

function download(blob, file) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = u;
  a.download = file;

  document.body.append(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

function tables() {
  return {
    Expenses: [
      ["Date", "Time", "Amount (RM)", "Category", "Payment Method", "Mileage (km)", "Note"],

      ...sorted(data.expenses).map((r) => [day(r.ts), new Date(r.ts).toLocaleTimeString("en-GB"), r.cents / 100, optionName("categories", r.cat), optionName("payments", r.pay), r.mileage ?? "", r.note ?? ""]),
    ],

    "TNG Balance": [["Date", "Time", "Balance (RM)"], ...sorted(data.balances).map((r) => [day(r.ts), new Date(r.ts).toLocaleTimeString("en-GB"), r.cents / 100])],

    Categories: [["Name", "Active"], ...data.categories.map((x) => [x.name, x.archived ? "No" : "Yes"])],

    "Payment Methods": [["Name", "Active"], ...data.payments.map((x) => [x.name, x.archived ? "No" : "Yes"])],
  };
}

function csv(rows) {
  return (
    "\ufeff" +
    rows
      .map((r) =>
        r
          .map((v) => {
            const safe = typeof v === "string" && /^[=+\-@\t\r\n]/.test(v) ? "'" + v : v;

            return '"' + String(safe).replace(/"/g, '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}

// ==============================
// Excel export
// No external library required
// ==============================

function xlsx(t) {
  const enc = new TextEncoder();

  const xml = (s) =>
    String(s)
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&apos;",
          })[c],
      );

  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

  const names = Object.keys(t);
  const files = {};

  files["[Content_Types].xml"] =
    head +
    `
        <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Default Extension="rels"
                ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
            <Default Extension="xml"
                ContentType="application/xml"/>
            <Override PartName="/xl/workbook.xml"
                ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
            ${names
              .map(
                (_, i) => `
                <Override
                    PartName="/xl/worksheets/sheet${i + 1}.xml"
                    ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
            `,
              )
              .join("")}
        </Types>
    `;

  files["_rels/.rels"] =
    head +
    `
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship
                Id="rId1"
                Type="${rel}/officeDocument"
                Target="xl/workbook.xml"/>
        </Relationships>
    `;

  files["xl/workbook.xml"] =
    head +
    `
        <workbook xmlns="${ns}" xmlns:r="${rel}">
            <sheets>
                ${names
                  .map(
                    (n, i) => `
                    <sheet
                        name="${xml(n)}"
                        sheetId="${i + 1}"
                        r:id="rId${i + 1}"/>
                `,
                  )
                  .join("")}
            </sheets>
        </workbook>
    `;

  files["xl/_rels/workbook.xml.rels"] =
    head +
    `
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            ${names
              .map(
                (_, i) => `
                <Relationship
                    Id="rId${i + 1}"
                    Type="${rel}/worksheet"
                    Target="worksheets/sheet${i + 1}.xml"/>
            `,
              )
              .join("")}
        </Relationships>
    `;

  names.forEach((n, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      head +
      `
            <worksheet xmlns="${ns}">
                <sheetData>
                    ${t[n]
                      .map(
                        (row, j) => `
                        <row r="${j + 1}">
                            ${row
                              .map((v, k) => {
                                const ref = String.fromCharCode(65 + k) + (j + 1);

                                return typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
                              })
                              .join("")}
                        </row>
                    `,
                      )
                      .join("")}
                </sheetData>
            </worksheet>
        `;
  });

  const parts = [];
  const central = [];
  let offset = 0;

  function crc(bytes) {
    let c = 0xffffffff;

    for (const b of bytes) {
      c ^= b;

      for (let i = 0; i < 8; i++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }

    return (c ^ 0xffffffff) >>> 0;
  }

  function pack(size, fields) {
    const a = new Uint8Array(size);
    const v = new DataView(a.buffer);

    for (const [o, n, l] of fields) {
      if (l === 2) v.setUint16(o, n, true);
      else v.setUint32(o, n, true);
    }

    return a;
  }

  for (const [path, body] of Object.entries(files)) {
    const n = enc.encode(path);
    const b = enc.encode(body);
    const c = crc(b);

    const local = pack(30, [
      [0, 0x04034b50, 4],
      [4, 20, 2],
      [14, c, 4],
      [18, b.length, 4],
      [22, b.length, 4],
      [26, n.length, 2],
    ]);

    const cen = pack(46, [
      [0, 0x02014b50, 4],
      [4, 20, 2],
      [6, 20, 2],
      [16, c, 4],
      [20, b.length, 4],
      [24, b.length, 4],
      [28, n.length, 2],
      [42, offset, 4],
    ]);

    parts.push(local, n, b);
    central.push(cen, n);

    offset += local.length + n.length + b.length;
  }

  const len = central.reduce((s, b) => s + b.length, 0);
  const count = Object.keys(files).length;

  return new Blob(
    [
      ...parts,
      ...central,
      pack(22, [
        [0, 0x06054b50, 4],
        [8, count, 2],
        [10, count, 2],
        [12, len, 4],
        [16, offset, 4],
      ]),
    ],
    {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  );
}

// ==============================
// Validate imported backup
// ==============================

function validate(d) {
  if (!d || d.version !== 1) {
    throw Error("Unsupported backup version");
  }

  const keys = ["categories", "payments", "expenses", "balances"];

  for (const k of keys) {
    if (!Array.isArray(d[k])) {
      throw Error("Invalid backup");
    }

    const ids = new Set();

    for (const r of d[k]) {
      if (!r || typeof r.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(r.id) || ids.has(r.id)) {
        throw Error("Invalid record ID");
      }

      ids.add(r.id);

      if (k === "categories" || k === "payments") {
        if (typeof r.name !== "string" || !r.name.trim() || r.name.length > 40 || typeof r.archived !== "boolean") {
          throw Error("Invalid name");
        }
      } else if (!Number.isSafeInteger(r.cents) || r.cents < 0 || !Number.isFinite(r.ts) || !Number.isFinite(new Date(r.ts).getTime())) {
        throw Error("Invalid amount or date");
      }
    }
  }

  if (!d.categories.some((x) => x.id === "petrol") || !d.payments.some((x) => x.id === "tng")) {
    throw Error("Missing required category or payment");
  }

  for (const r of d.expenses) {
    if (r.cents <= 0 || !d.categories.some((x) => x.id === r.cat) || !d.payments.some((x) => x.id === r.pay) || (r.cat === "petrol" && (!Number.isSafeInteger(r.mileage) || r.mileage < 0)) || (r.mileage != null && (!Number.isSafeInteger(r.mileage) || r.mileage < 0))) {
      throw Error("Invalid expense");
    }
  }

  return d;
}

// ==============================
// Event handling
// ==============================

async function refreshApp() {
  if (!navigator.onLine) {
    alert("Connect to the internet first.");
    return;
  }

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();

      if (registration) {
        await registration.update();
      }
    }

    const url = new URL(window.location.href);
    url.searchParams.set("refresh", Date.now());

    window.location.replace(url.href);
  } catch (error) {
    alert("Unable to refresh. Please try again.");
  }
}

let busy = false;

async function task(fn) {
  if (busy || !data) return;

  busy = true;

  try {
    await fn();
  } catch (e) {
    notice("Could not complete: " + e.message);
  } finally {
    busy = false;
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");

  if (!b || !data) return;

  if (b.dataset.tab) {
    if (busy) return;

    capture();
    tab = b.dataset.tab;
    reset();
    notice("");
    render();
    return;
  }

  const {action: a, id, type} = b.dataset;

  if (!a) return;

  task(async () => {
    capture();
    notice("");

    if (a === "choose") {
      if (type === "categories") cat = id;
      else pay = id;
    } else if (a === "mode") {
      mode = id;
      reset();
    } else if (a === "view") {
      view = id;
    } else if (a === "period") {
      period = id;
    } else if (a === "cancel") {
      reset();
    } else if (a === "prev" || a === "next") {
      const n = a === "prev" ? -1 : 1;

      if (period === "day") {
        const d = new Date(selectedDay + "T12:00:00");

        d.setDate(d.getDate() + n);
        selectedDay = day(d);
      } else {
        const d = new Date(selectedMonth + "-01T12:00:00");

        d.setMonth(d.getMonth() + n);
        selectedMonth = day(d).slice(0, 7);
      }
    } else if (a === "edit-expense" || a === "edit-balance") {
      mode = a === "edit-expense" ? "expense" : "balance";

      const r = data[mode === "expense" ? "expenses" : "balances"].find((x) => x.id === id);

      if (!r) return;

      edit = r.id;
      amount = (r.cents / 100).toFixed(2);

      if (mode === "expense") {
        cat = r.cat;
        pay = r.pay;
        mileage = r.mileage ?? "";
        expenseNote = r.note ?? "";
      }

      tab = "record";
    } else if (a === "delete-expense" || a === "delete-balance") {
      if (!confirm("Delete this record permanently?")) {
        return;
      }

      await change((d) => {
        const k = a === "delete-expense" ? "expenses" : "balances";

        d[k] = d[k].filter((x) => x.id !== id);
      });
    } else if (a === "rename") {
      const item = data[type].find((x) => x.id === id);

      const n = prompt("Name", item.name)?.trim();

      if (!n) return;

      if (n.length > 40 || data[type].some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) {
        throw Error("Use a unique name up to 40 characters");
      }

      await change((d) => {
        d[type].find((x) => x.id === id).name = n;
      });
    } else if (a === "archive") {
      await change((d) => {
        const x = d[type].find((x) => x.id === id);
        x.archived = !x.archived;
      });
    } else if (a === "theme") {
      await change((d) => {
        d.appearance = {
          ...appearance(),
          theme: id,
        };
      });
    } else if (a === "accent") {
      await change((d) => {
        const p = appearance();

        d.appearance = {
          ...p,
          [p.theme]: Number(id),
        };
      });
    } else if (a === "reveal-option") {
      b.closest(".swipe-row").classList.toggle("revealed");

      return;
    } else if (a === "remove-option") {
      if (used(type, id)) {
        throw Error("This item is required or used in a record");
      }

      if (!confirm("Delete this unused item?")) return;

      await change((d) => {
        d[type] = d[type].filter((x) => x.id !== id);
      });
    } else if (a === "refresh-app") {
      await refreshApp();
      return;
    } else if (a === "json") {
      download(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}), `spend-backup-${day(Date.now())}.json`);
    } else if (a === "xlsx") {
      download(xlsx(tables()), `spend-${day(Date.now())}.xlsx`);
    } else if (a === "csv" || a === "balance-csv") {
      const rows = tables()[a === "csv" ? "Expenses" : "TNG Balance"];

      download(new Blob([csv(rows)], {type: "text/csv;charset=utf-8"}), `spend-${a}-${day(Date.now())}.csv`);
    } else if (a === "restore") {
      $("#restoreFile").click();
      return;
    } else if (a === "storage") {
      const ok = await navigator.storage?.persist?.();

      notice(ok ? "Persistent storage granted. Backups are still recommended." : "Persistent storage not granted. Keep regular backups.");
    }

    render();
  });
});

// ==============================
// Form submission
// ==============================

document.addEventListener("submit", (e) => {
  e.preventDefault();

  task(async () => {
    if (e.target.id === "recordForm") {
      capture();

      const cents = Math.round(Number(amount) * 100);

      if (amount === "" || !Number.isSafeInteger(cents) || cents < 0 || (mode === "expense" && (!cents || !cat || !pay))) {
        throw Error("Enter a valid amount, category and payment");
      }

      if (mode === "expense" && cat === "petrol" && (mileage === "" || !Number.isSafeInteger(Number(mileage)) || Number(mileage) < 0)) {
        throw Error("Enter a valid mileage");
      }

      const k = mode === "expense" ? "expenses" : "balances";

      const prev = data[k].find((x) => x.id === edit);

      const r = {
        id: prev?.id || uid(),
        ts: prev?.ts ?? Date.now(),
        cents,
      };

      if (mode === "expense") {
        Object.assign(r, {
          cat,
          pay,
          note: expenseNote.trim(),
          mileage: cat === "petrol" ? Number(mileage) : null,
        });
      }

      await change((d) => {
        d[k] = prev ? d[k].map((x) => (x.id === edit ? r : x)) : [...d[k], r];
      });

      reset();
      notice("Record saved");
      render();
    } else if (e.target.dataset.add) {
      const k = e.target.dataset.add;

      const n = e.target.querySelector("input").value.trim();

      if (!n || n.length > 40 || data[k].some((x) => x.name.toLowerCase() === n.toLowerCase())) {
        throw Error("Enter a unique name up to 40 characters");
      }

      await change((d) => {
        d[k].push({
          id: uid(),
          name: n,
          archived: false,
        });
      });

      render();
    }
  });
});

document.addEventListener('input', e => {
      if (e.target.id !== 'amount') return;

          const digits = e.target.value.replace(/\D/g, '');

              const cents = Number(digits);

                  e.target.value = (cents / 100).toFixed(2);

                      amount = e.target.value;
                      });
                      
// ==============================
// Date selection and restore
// ==============================

document.addEventListener("change", (e) => {
  if (e.target.id === "periodDate" && e.target.value) {
    if (period === "day") {
      selectedDay = e.target.value;
    } else {
      selectedMonth = e.target.value;
    }

    render();
  }

  if (e.target.id === "restoreFile" && e.target.files[0]) {
    task(async () => {
      const f = e.target.files[0];

      if (f.size > 25 * 1024 * 1024) {
        throw Error("Backup too large");
      }

      const d = validate(JSON.parse(await f.text()));

      if (confirm("Replace all current records and settings with this backup?")) {
        await persist(d);
        reset();
        notice("Backup restored");
        render();
      } else {
        e.target.value = "";
      }
    });
  }
});

// ==============================
// Initialise app
// ==============================

(async () => {
  try {
    db = await openDB();
    data = await read();

    if (!data) {
      await persist(initial());
    }

    render();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("./sw.js", {
          updateViaCache: "none",
        })
        .catch(() => {
          notice("Offline installation unavailable; local data still works.");
        });
    }
  } catch (e) {
    if ($("#screen")) {
      $("#screen").textContent = "Local storage unavailable. Open this app in a regular browser over HTTPS or localhost.";
    }

    notice(e.message);
    console.error(e);
  }
})();

document.addEventListener("input", e => {
      if (e.target.id !== "amount") return;

          const digits = e.target.value.replace(/\D/g, "");

              e.target.value = (Number(digits) / 100).toFixed(2);

                  amount = e.target.value;
                  });
})