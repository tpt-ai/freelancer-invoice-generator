var BUY_URL = "https://tpt12.gumroad.com/l/freelancer-invoice-generator";

(function () {
  var $ = function (id) { return document.getElementById(id); };
  ["buyTop", "buyModal"].forEach(function (id) { $(id).href = BUY_URL; });

  var MAX_QTY = 1e6, MAX_RATE = 1e9;
  var CURRENCIES = ["USD", "EUR", "GBP", "NZD", "AUD", "CAD", "CHF", "SEK", "INR"];
  CURRENCIES.forEach(function (c) { var o = document.createElement("option"); o.value = o.textContent = c; $("currency").appendChild(o); });

  // ---------- number handling ----------
  // Returns a finite number or null (empty/invalid). Accepts "1,234.50" and "12,5" style input.
  function parseNum(s) {
    s = String(s === undefined || s === null ? "" : s).trim().replace(/\s/g, "");
    if (s === "") return null;
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
    else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  function cents(x) { return Math.round((x + Number.EPSILON * Math.sign(x)) * 100); } // half away from zero on decimal input
  function roundHalfAway(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }

  // Pure calculation. items: [{desc, qty, rate}] as raw strings. All money in integer cents.
  function calc(items, taxStr, discStr, discType) {
    var errors = [], lines = [];
    items.forEach(function (it, i) {
      var q = parseNum(it.qty), r = parseNum(it.rate), e = {};
      var empty = !String(it.desc).trim() && q === null && r === null;
      if (q === null) q = empty ? 0 : (String(it.qty).trim() === "" ? 1 : q);
      if (!empty) {
        if (Number.isNaN(q)) e.qty = "Qty must be a number";
        else if (Math.abs(q) > MAX_QTY) e.qty = "Qty too large";
        if (Number.isNaN(r)) e.rate = "Rate must be a number";
        else if (r !== null && Math.abs(r) > MAX_RATE) e.rate = "Rate too large";
      }
      var okQ = !e.qty && q !== null && !Number.isNaN(q), okR = !e.rate && r !== null && !Number.isNaN(r);
      var amount = okQ && okR ? roundHalfAway(q * r * 100) : 0;
      lines.push({ desc: it.desc, qty: okQ ? q : null, rate: okR ? r : null, amount: amount, err: e, empty: empty });
    });
    var sub = lines.reduce(function (s, l) { return s + l.amount; }, 0);

    var tax = parseNum(taxStr), disc = parseNum(discStr), taxErr = null, discErr = null;
    if (tax === null) tax = 0;
    if (Number.isNaN(tax)) { taxErr = "Tax must be a number"; tax = 0; }
    else if (tax < 0 || tax > 100) { taxErr = "Tax must be between 0 and 100"; tax = 0; }
    if (disc === null) disc = 0;
    if (Number.isNaN(disc)) { discErr = "Discount must be a number"; disc = 0; }
    else if (disc < 0) { discErr = "Discount cannot be negative"; disc = 0; }
    else if (discType === "pct" && disc > 100) { discErr = "Discount % cannot exceed 100"; disc = 0; }

    var discount = 0;
    if (sub > 0) discount = discType === "pct" ? roundHalfAway(sub * disc / 100) : Math.min(roundHalfAway(disc * 100), sub);
    else if (disc > 0 && !discErr) discErr = "Discount applies only when the subtotal is positive";
    var taxable = sub - discount;
    var taxAmt = roundHalfAway(taxable * tax / 100);
    return { lines: lines, subtotal: sub, discount: discount, taxable: taxable, tax: taxAmt, total: taxable + taxAmt, taxPct: tax, discPct: disc, taxErr: taxErr, discErr: discErr };
  }

  function money(c, cur) {
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(c / 100); }
    catch (e) { return cur + " " + (c / 100).toFixed(2); }
  }
  function plainNum(n) { return n === null ? "" : String(Math.round(n * 1e6) / 1e6); }

  // ---------- form ----------
  function addItem(desc, qty, rate) {
    var row = document.createElement("div"); row.className = "li";
    var d = document.createElement("input"), q = document.createElement("input"), r = document.createElement("input"), x = document.createElement("button");
    d.placeholder = "Description"; d.maxLength = 200; d.value = desc || "";
    q.placeholder = "1"; q.inputMode = "decimal"; q.value = qty === undefined ? "1" : qty;
    r.placeholder = "0.00"; r.inputMode = "decimal"; r.value = rate === undefined ? "" : rate;
    x.textContent = "✕"; x.title = "Remove line"; x.type = "button";
    x.onclick = function () { row.remove(); if (!$("items").children.length) addItem(); render(); };
    [d, q, r].forEach(function (el) { el.oninput = render; });
    row.appendChild(d); row.appendChild(q); row.appendChild(r); row.appendChild(x);
    $("items").appendChild(row);
    return row;
  }
  function readItems() {
    return Array.prototype.map.call($("items").children, function (row) {
      var i = row.querySelectorAll("input");
      return { desc: i[0].value, qty: i[1].value, rate: i[2].value };
    });
  }

  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function showDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
    var p = s.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function td(txt, cls) { var t = document.createElement("td"); t.textContent = txt; if (cls) t.className = cls; return t; }
  function totalRow(label, val, cls) {
    var d = document.createElement("div"); if (cls) d.className = cls;
    var a = document.createElement("span"), b = document.createElement("span"); a.textContent = label; b.textContent = val;
    d.appendChild(a); d.appendChild(b); return d;
  }

  var last = null;
  function render() {
    var cur = $("currency").value;
    var res = calc(readItems(), $("tax").value, $("disc").value, $("discType").value);
    last = res;
    // field errors
    var rows = $("items").children;
    res.lines.forEach(function (l, i) {
      var inp = rows[i].querySelectorAll("input");
      inp[1].classList.toggle("bad", !!l.err.qty); inp[1].title = l.err.qty || "";
      inp[2].classList.toggle("bad", !!l.err.rate); inp[2].title = l.err.rate || "";
    });
    $("tax").classList.toggle("bad", !!res.taxErr); $("disc").classList.toggle("bad", !!res.discErr);
    var ce = [res.taxErr, res.discErr].concat(res.lines.map(function (l, i) { return l.err.qty ? "Line " + (i + 1) + ": " + l.err.qty : l.err.rate ? "Line " + (i + 1) + ": " + l.err.rate : null; })).filter(Boolean);
    $("calcErr").hidden = !ce.length; $("calcErr").textContent = ce.join(" · ");
    var dt = $("date").value, du = $("due").value;
    $("dateErr").hidden = !(dt && du && du < dt);
    $("dateErr").textContent = "Due date is before the invoice date.";

    // preview (plain text only)
    $("pNumber").textContent = $("number").value.trim() ? "# " + $("number").value.trim() : "";
    $("pDate").textContent = showDate(dt) || "—"; $("pDue").textContent = showDate(du) || "—";
    $("pFrom").textContent = [$("fromName").value.trim(), $("fromEmail").value.trim(), $("fromAddr").value.trim()].filter(Boolean).join("\n") || "Your details";
    $("pTo").textContent = [$("toName").value.trim(), $("toEmail").value.trim(), $("toAddr").value.trim()].filter(Boolean).join("\n") || "Client details";
    var tb = $("pLines"); tb.textContent = "";
    res.lines.forEach(function (l) {
      if (l.empty) return;
      var tr = document.createElement("tr");
      tr.appendChild(td(l.desc.trim() || "—"));
      tr.appendChild(td(l.qty === null ? "" : plainNum(l.qty), "r"));
      tr.appendChild(td(l.rate === null ? "" : money(cents(l.rate), cur), "r"));
      tr.appendChild(td(money(l.amount, cur), "r"));
      tb.appendChild(tr);
    });
    var T = $("pTotals"); T.textContent = "";
    T.appendChild(totalRow("Subtotal", money(res.subtotal, cur)));
    if (res.discount) T.appendChild(totalRow("Discount" + ($("discType").value === "pct" ? " (" + plainNum(res.discPct) + "%)" : ""), "−" + money(res.discount, cur)));
    if (res.taxPct) T.appendChild(totalRow("Tax (" + plainNum(res.taxPct) + "%)", money(res.tax, cur)));
    T.appendChild(totalRow("Total", money(res.total, cur), "grand"));
    var n = $("notes").value.trim();
    $("pNotesWrap").hidden = !n; $("pNotes").textContent = n;
  }

  // init
  var today = new Date(), dueD = new Date(today.getTime()); dueD.setDate(dueD.getDate() + 14);
  $("date").value = iso(today); $("due").value = iso(dueD);
  addItem("Web design", "10", "75");
  ["fromName", "fromEmail", "fromAddr", "toName", "toEmail", "toAddr", "number", "currency", "date", "due", "tax", "disc", "discType", "notes"]
    .forEach(function (id) { $(id).oninput = $(id).onchange = render; });
  $("addItem").onclick = function () { addItem().querySelector("input").focus(); render(); };
  $("print").onclick = function () { window.print(); };

  var TEXTS = {
    "Templates": "Choose from professional invoice layouts. Included in the full version.",
    "Add your logo": "Put your own logo on your invoices. Included in the full version.",
    "Download PDF": "Download your invoice as a clean PDF without the demo watermark. Included in the full version.",
    "Invoice history": "Keep and re-open your past invoices. Included in the full version."
  };
  document.querySelectorAll("button.locked").forEach(function (b) {
    b.onclick = function () {
      $("mTitle").textContent = b.dataset.feature + " – full version";
      $("mText").textContent = TEXTS[b.dataset.feature];
      $("modal").hidden = false;
    };
  });
  $("mClose").onclick = function () { $("modal").hidden = true; };

  window.Inv = { calc: calc, parseNum: parseNum };
  render();
})();
