// User imported chapters (自訂章節): XLSX template, import, storage and the tab inside the chapter sheet.
// Exposed as window.SAFETY_CUSTOM and used by app.js. Needs vendor/xlsx.full.min.js (SheetJS CE).
// Everything stays in this browser: nothing is uploaded and nothing is fetched.
(function (root) {
  "use strict";

  var KEY = "safety_quiz_tnd_custom";
  var SHEET = "題目", GUIDE = "說明";
  var HEADERS = ["章節名稱", "題目", "選項A", "選項B", "選項C", "正確答案", "來源", "備註"];
  var FIELDS = ["ch", "q", "a", "b", "c", "ans", "s", "note"];   // same order as HEADERS
  var REQUIRED = 6;                                             // the first six columns must be filled
  var ALIAS = {
    ch: ["章節名稱", "章節", "chapter"], q: ["題目", "問題", "question"],
    a: ["選項a", "a", "optiona"], b: ["選項b", "b", "optionb"], c: ["選項c", "c", "optionc"],
    ans: ["正確答案", "答案", "answer"], s: ["來源", "頁數", "source"], note: ["備註", "note"]
  };
  var NO_SOURCE = "自訂題目";
  // options that refer to each other ("以上皆是", "A和B") must keep their printed order, like q.k in the built in bank
  var LINKED = /^(以上|上述|兩者|兩項|三者|三項|全部).*(是|皆|均|都|非|不|可|一樣|同樣)|[ABC]\s*[及和與同或]\s*[ABC]|^(all|none|both) of the above/i;

  // ---------- storage, always wrapped so a blocked or full localStorage never breaks the page ----------
  function load(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function isText(v) { return typeof v === "string" && v.trim() !== ""; }
  function isNum(v) { return typeof v === "number" && v % 1 === 0 && v > 0 && v < 1e6; }
  function firstFree(used, from) { while (used[from]) from++; return from; }

  // ---------- the saved sets ----------
  var builtIn = [];        // built in chapter numbers, learned from merge()
  var store = { v: 1, sets: [] };
  var unsaved = false;     // the last write failed, so memory is newer than localStorage

  // Keep only what is well formed, so a corrupted value can never reach the quiz.
  function readStore() {
    var raw = load(KEY, null), used = {};
    var sets = raw && Array.isArray(raw.sets) ? raw.sets : [];
    return { v: 1, sets: sets.map(function (s) {
      if (!s || !Array.isArray(s.chapters)) return null;
      var at = firstFree(used, typeof s.at === "number" && s.at > 0 && s.at < 8e15 ? Math.floor(s.at) : 1);
      used[at] = 1;
      return { name: isText(s.name) ? s.name : "未命名", at: at, chapters: s.chapters.map(function (c) {
        if (!c || !isText(c.name) || !Array.isArray(c.questions)) return null;
        return { name: c.name, n: c.n, k: c.k, questions: c.questions.map(function (q) {
          if (!q || !isText(q.q) || !Array.isArray(q.o) || q.o.length !== 3 || !q.o.every(isText) || [0, 1, 2].indexOf(q.a) < 0) return null;
          return { id: String(q.id), q: q.q, o: q.o.slice(), a: q.a, s: isText(q.s) ? q.s : "", note: isText(q.note) ? q.note : "" };
        }).filter(Boolean) };
      }).filter(function (c) { return c && c.questions.length; }) };
    }).filter(function (s) { return s && s.chapters.length; }) };
  }
  // Another tab may have changed the saved sets, so every change starts from the latest copy.
  function refresh() { if (!unsaved) store = readStore(); }
  function writeStore() { unsaved = !save(KEY, store); return !unsaved; }

  // One entry per custom chapter name. n is the chapter number on screen, k the custom ordinal in ids ("c3.7").
  // Stored numbers and ids win; only missing or clashing ones are assigned again.
  function register() {
    var reg = { names: {}, list: [], usedN: {}, usedK: {}, changed: false }, chapters = [];
    builtIn.forEach(function (n) { reg.usedN[n] = 1; });
    reg.first = Math.max.apply(null, [0].concat(builtIn)) + 1;
    store.sets.forEach(function (s) { chapters = chapters.concat(s.chapters); });

    chapters.forEach(function (c) {
      var e = reg.names["$" + c.name] || addEntry(reg, c.name);
      if (!e.n && isNum(c.n) && c.n >= reg.first && !reg.usedN[c.n]) { e.n = c.n; reg.usedN[c.n] = 1; }
      if (!e.k && isNum(c.k) && !reg.usedK[c.k]) { e.k = c.k; reg.usedK[c.k] = 1; }
    });
    reg.list.forEach(function (e) { numberEntry(reg, e); });

    chapters.forEach(function (c) {
      var e = reg.names["$" + c.name];
      if (c.n !== e.n || c.k !== e.k) { c.n = e.n; c.k = e.k; reg.changed = true; }
      c.questions.forEach(function (q) {
        var i = +q.id.split(".")[1];
        if (isNum(i) && q.id === "c" + e.k + "." + i && !e.ids[i]) { e.ids[i] = 1; e.last = Math.max(e.last, i); } else q.id = "";
        e.seen["$" + q.q] = 1;
        e.questions.push(q);
      });
    });
    reg.list.forEach(function (e) {
      e.questions.forEach(function (q) { if (!q.id) { q.id = "c" + e.k + "." + (++e.last); reg.changed = true; } });
    });
    return reg;
  }
  function addEntry(reg, name) {
    var e = { name: name, n: 0, k: 0, ids: {}, last: 0, seen: {}, questions: [] };
    reg.names["$" + name] = e; reg.list.push(e);
    return e;
  }
  function numberEntry(reg, e) {
    if (!e.n) { e.n = firstFree(reg.usedN, reg.first); reg.usedN[e.n] = 1; }
    if (!e.k) { e.k = firstFree(reg.usedK, 1); reg.usedK[e.k] = 1; }
  }

  // Put the saved custom chapters after the built in ones. Safe to call again after every change.
  function merge(bank) {
    var chapters = bank.chapters.filter(function (c) { return !c.custom; });
    var questions = bank.questions.filter(function (q) { return !q.custom; });
    builtIn = chapters.map(function (c) { return c.n; });
    refresh();
    var reg = register();
    if (reg.changed) writeStore();
    reg.list.sort(function (a, b) { return a.n - b.n; }).forEach(function (e) {
      chapters.push({ n: e.n, name: e.name, count: e.questions.length, custom: true });
      e.questions.forEach(function (q) {
        var x = { id: q.id, ch: e.n, q: q.q, o: q.o, a: q.a, p: 0, s: q.s || NO_SOURCE, custom: true };
        if (q.o.some(function (o) { return LINKED.test(o); })) x.k = 1;
        questions.push(x);
      });
    });
    bank.chapters = chapters; bank.questions = questions;
    return Math.max.apply(null, [0].concat(chapters.map(function (c) { return c.n; })));
  }

  // ---------- reading a workbook ----------
  function headerKey(s) { return String(s).toLowerCase().replace(/\s+/g, ""); }
  function findColumns(row) {
    var cols = {};
    row.forEach(function (cell, i) {
      var k = headerKey(cell);
      FIELDS.forEach(function (f) { if (cols[f] === undefined && ALIAS[f].indexOf(k) >= 0) cols[f] = i; });
    });
    return cols;
  }
  function missingColumns(cols) {
    return HEADERS.slice(0, REQUIRED).filter(function (_, i) { return cols[FIELDS[i]] === undefined; });
  }

  // 0 to 2, or -1 when nothing matches, or -2 when the answer can be read in two ways
  // (options "2", "3", "4" with the answer "2": the second option, or the option that says 2?)
  function answerIndex(ans, o) {
    var pos = ["A", "B", "C"].indexOf(ans.toUpperCase());
    if (pos < 0) pos = ["1", "2", "3"].indexOf(ans);
    var hits = [0, 1, 2].filter(function (i) { return o[i] === ans; });
    if (pos < 0) return hits.length === 1 ? hits[0] : hits.length ? -2 : -1;
    return hits.length && hits.indexOf(pos) < 0 ? -2 : pos;
  }

  // Pure: rows[i] is spreadsheet row i + 1, each an array of cell texts. No DOM and no SheetJS needed.
  function parseRows(rows) {
    var out = { chapters: [], accepted: 0, skipped: 0, errors: [] }, byName = {}, seen = {}, cols = null;
    function skip(i, reason) { out.skipped++; out.errors.push({ row: i + 1, reason: reason }); }
    for (var i = 0; i < rows.length; i++) {
      var row = Array.from(rows[i] || [], function (c) { return c == null ? "" : String(c).trim(); });
      if (!row.some(Boolean)) continue;
      if (!cols) {
        cols = findColumns(row);
        var lost = missingColumns(cols);
        if (lost.length) { out.errors.push({ row: i + 1, reason: "標題列欠缺" + lost.join("、") + "，請使用範本的標題" }); return out; }
        continue;
      }
      var v = {};
      FIELDS.forEach(function (f) { v[f] = cols[f] === undefined ? "" : row[cols[f]] || ""; });
      var empty = HEADERS.slice(0, REQUIRED).filter(function (_, j) { return !v[FIELDS[j]]; });
      if (empty.length) { skip(i, "欠缺" + empty.join("、")); continue; }
      var o = [v.a, v.b, v.c], a = answerIndex(v.ans, o);
      if (a === -1) { skip(i, "正確答案「" + v.ans + "」不是 A/B/C、1/2/3 或選項文字"); continue; }
      if (a === -2) { skip(i, "正確答案「" + v.ans + "」可指兩個選項，請改用另一種寫法"); continue; }
      if (seen["$" + v.q]) { skip(i, "重複題目"); continue; }
      seen["$" + v.q] = 1;
      var c = byName["$" + v.ch];
      if (!c) { c = byName["$" + v.ch] = { name: v.ch, questions: [] }; out.chapters.push(c); }
      c.questions.push({ q: v.q, o: o, a: a, s: v.s, note: v.note, row: i + 1 });
      out.accepted++;
    }
    if (!cols) out.errors.push({ row: 0, reason: "工作表沒有內容" });
    return out;
  }

  // The text Excel shows ("50%", "2 米"), not the raw number behind it. Formula errors count as empty.
  function cellText(c) { return !c || c.t === "e" ? "" : c.w != null ? c.w : c.v == null ? "" : String(c.v); }
  function sheetRows(ws) {
    return Array.from(ws["!data"] || [], function (row) { return Array.from(row || [], cellText); });
  }

  function parseWorkbook(arrayBuffer, fileName) {
    var out;
    try {
      var wb = root.XLSX.read(new Uint8Array(arrayBuffer), { type: "array", dense: true });
      var name = wb.SheetNames.indexOf(SHEET) >= 0 ? SHEET : wb.SheetNames.find(function (n) {
        var head = sheetRows(wb.Sheets[n]).find(function (r) { return r.some(isText); });
        return head && !missingColumns(findColumns(head)).length;
      });
      out = name ? parseRows(sheetRows(wb.Sheets[name]))
        : { chapters: [], accepted: 0, skipped: 0, errors: [{ row: 0, reason: "找不到「" + SHEET + "」工作表" }] };
    } catch (e) {
      out = { chapters: [], accepted: 0, skipped: 0, errors: [{ row: 0, reason: "無法讀取檔案，請確認是沒有密碼的 Excel 檔" }] };
    }
    out.name = fileName || "未命名";
    return out;
  }

  // ---------- import ----------
  // What an import would do, worked out against the saved chapters and the other files in the same batch.
  function plan(files) {
    var reg = register(), p = { sets: [], files: [], chapters: [], accepted: 0 }, touched = {};
    files.forEach(function (f) {
      var errors = f.errors.slice(), dup = 0, chapters = [];
      f.chapters.forEach(function (c) {
        var e = reg.names["$" + c.name];
        var fresh = c.questions.filter(function (q) {
          if (!e || !e.seen["$" + q.q]) return true;
          dup++; errors.push({ row: q.row, reason: "重複題目" });
          return false;
        });
        if (!fresh.length) return;
        if (!e) e = addEntry(reg, c.name);
        var isNew = !e.n; numberEntry(reg, e);
        var t = touched["$" + c.name];
        if (!t) { t = touched["$" + c.name] = { n: e.n, name: c.name, count: 0, isNew: isNew }; p.chapters.push(t); }
        t.count += fresh.length;
        chapters.push({ name: c.name, n: e.n, k: e.k, questions: fresh.map(function (q) {
          e.seen["$" + q.q] = 1;
          return { id: "c" + e.k + "." + (++e.last), q: q.q, o: q.o, a: q.a, s: q.s, note: q.note };
        }) });
      });
      errors.sort(function (a, b) { return a.row - b.row; });
      p.files.push({ name: f.name, accepted: f.accepted - dup, skipped: f.skipped + dup, errors: errors });
      p.accepted += f.accepted - dup;
      if (chapters.length) p.sets.push({ name: f.name, at: 0, chapters: chapters });
    });
    p.chapters.sort(function (a, b) { return a.n - b.n; });
    return p;
  }

  // One saved set per file. Returns the plan that was carried out plus whether the browser kept it.
  function commit(files) {
    refresh();
    var p = plan(files), used = {}, now = Date.now();
    store.sets.forEach(function (s) { used[s.at] = 1; });
    p.sets.forEach(function (s) { s.at = firstFree(used, now); used[s.at] = 1; store.sets.push(s); });
    p.saved = writeStore();
    return p;
  }
  function remove(at) {
    refresh();
    store.sets = store.sets.filter(function (s) { return s.at !== at; });
    return writeStore();
  }

  // ---------- template ----------
  function templateBlob() {
    var X = root.XLSX, wb = X.utils.book_new();
    var rows = X.utils.aoa_to_sheet([
      HEADERS,
      ["高空工作（示例）", "在建築地盤，工人可能從多少高度或以上墮下時，便須採取防墮措施？", "1 米", "2 米", "3 米", "B", "建築地盤（安全）規例", "答案用英文字母"],
      ["高空工作（示例）", "斜放直梯時，梯腳與牆的距離和梯子高度的比例，哪一項最合適？", "1 比 1", "1 比 4", "1 比 10", 2, "梯具安全工作守則", "答案用數字，2 即選項B"],
      ["密閉空間（示例）", "下列哪類人士才可進入密閉空間工作？", "任何工人", "核准工人", "工地訪客", "核准工人", "工廠及工業經營（密閉空間）規例", "答案用選項文字"],
      ["密閉空間（示例）", "工人進入密閉空間前，應先完成哪一項？", "關掉外面的照明", "先派一人進內視察", "危險評估及空氣測試", "C", "工廠及工業經營（密閉空間）規例", "示例題目，匯入前可刪除"]
    ]);
    rows["!cols"] = [20, 58, 24, 24, 24, 16, 32, 26].map(function (w) { return { wch: w }; });
    var guide = X.utils.aoa_to_sheet([
      ["項目", "說明"],
      ["使用方法", "在「題目」工作表每行填一題，儲存為 .xlsx，再到「章節 Chapters」的「自訂章節」匯入。請保留第一行標題。"],
      ["章節名稱", "必填。名稱決定題目歸入哪一章，同名即同一章。每行都要填，不要合併儲存格。"],
      ["題目", "必填。同一檔案或同一自訂章節內的重複題目會略過。"],
      ["選項A、選項B、選項C", "必填。每題三個選項，全部都要填。"],
      ["正確答案", "必填。可填 A、B、C，或 1、2、3，或與其中一個選項完全相同的文字。"],
      ["來源", "選填。例如頁數或文件名稱，會在題目上方顯示。"],
      ["備註", "選填。只供自己參考，不會在測驗中顯示。"],
      ["多個章節", "一個檔案可以有多個章節，也可以一次選多個檔案匯入。"],
      ["更新題目", "要修改已匯入的題目，請先移除舊檔案，再匯入新檔案。"],
      ["保存位置", "匯入的章節只保存在這部裝置的這個瀏覽器，清除瀏覽器資料後便要重新匯入。"]
    ]);
    guide["!cols"] = [{ wch: 24 }, { wch: 100 }];
    X.utils.book_append_sheet(wb, rows, SHEET);
    X.utils.book_append_sheet(wb, guide, GUIDE);
    return new Blob([X.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  // ---------- the tab inside the chapter sheet ----------
  var pending = null;      // parsed files waiting for 匯入
  var notice = null;       // { ok, text } after an import or a removal
  var NOT_SAVED = "瀏覽器未能儲存這次更改，重新載入後便會失效。";

  function tabsHtml(tab) {
    return '<div class="seg cx-tabs">' + [["builtin", "內建章節"], ["custom", "自訂章節"]].map(function (t) {
      return '<button data-act="sheet-tab" data-v="' + t[0] + '" class="' + (tab === t[0] ? "on" : "") + '">' + t[1] + "</button>";
    }).join("") + "</div>";
  }

  function fileHtml(f) {
    var h = '<div class="cx-item"><div class="nm">' + esc(f.name) + '</div><div class="sub">可匯入 ' + f.accepted + " 題 · 略過 " + f.skipped + " 行</div>";
    var rows = f.errors.map(function (e) { return "<li>" + (e.row ? "第 " + e.row + " 行：" : "") + esc(e.reason) + "</li>"; }).join("");
    // a file level problem (no header, unreadable) is shown openly, skipped rows stay folded
    if (f.errors.length && !f.skipped) h += '<ul class="cx-err">' + rows + "</ul>";
    else if (f.errors.length) h += "<details><summary>查看略過的行</summary><ul>" + rows + "</ul></details>";
    return h + "</div>";
  }

  function previewHtml() {
    var p = plan(pending);
    var h = '<div class="field-label">匯入預覽</div>' + p.files.map(fileHtml).join("");
    if (p.chapters.length) {
      h += '<div class="cx-item">' + p.chapters.map(function (c) {
        return '<div class="cx-ch"><span class="name">' + c.n + ". " + esc(c.name) + '</span><span class="cnt">' + (c.isNew ? "" : "加入現有章節 · ") + c.count + " 題</span></div>";
      }).join("") + "</div>";
    }
    return h + '<div class="row"><button data-act="cx-cancel" class="toggle">取消</button>' +
      '<button data-act="cx-import" class="toggle on"' + (p.accepted ? "" : " disabled") + ">匯入 " + p.accepted + " 題</button></div>";
  }

  function setHtml(s) {
    var d = new Date(s.at), p2 = function (v) { return String(v).padStart(2, "0"); }, total = 0;
    s.chapters.forEach(function (c) { total += c.questions.length; });
    return '<div class="cx-item cx-set"><div><div class="nm">' + esc(s.name) + '</div><div class="sub">' +
      s.chapters.map(function (c) { return c.n + ". " + esc(c.name); }).join("、") + '</div><div class="sub">' + total + " 題 · " +
      d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) +
      '</div></div><button data-act="cx-remove" data-v="' + s.at + '" class="pill">移除</button></div>';
  }

  function panelHtml() {
    var h = '<div class="cx-panel" data-keep="custom">' +
      '<div class="xs muted">下載範本，填好題目後選擇檔案匯入，可一次選多個。匯入的章節只保存在這個瀏覽器。</div>' +
      '<div class="row"><button data-act="cx-template" class="toggle">下載範本</button>' +
      '<label class="toggle cx-pick">選擇檔案<input id="sq-files" type="file" accept=".xlsx,.xls" multiple></label></div>';
    if (notice) h += '<div class="feedback ' + (notice.ok ? "ok" : "bad") + '">' + esc(notice.text) + "</div>";
    if (pending) h += previewHtml();
    h += '<div class="field-label">已匯入的檔案</div>';
    h += store.sets.length ? store.sets.map(setHtml).join("") : '<div class="r-empty">未有自訂章節</div>';
    return h + "</div>";
  }

  // Click handlers for the action table in app.js. host.render() redraws; host.changed(chapters, ids)
  // is called after the saved sets change, with the chapter numbers and question ids just imported.
  function actions(host) {
    return {
      "cx-template": function () {
        var url = URL.createObjectURL(templateBlob()), a = document.createElement("a");
        a.href = url; a.download = "職安健問答_自訂章節範本.xlsx";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      },
      "cx-cancel": function () { pending = null; host.render(); },
      "cx-import": function () {
        if (!pending) return;
        var p = commit(pending), ids = [];
        p.sets.forEach(function (s) { s.chapters.forEach(function (c) { c.questions.forEach(function (q) { ids.push(q.id); }); }); });
        pending = null;
        notice = { ok: p.saved, text: "已匯入 " + p.accepted + " 題，共 " + p.chapters.length + " 章。" + (p.saved ? "" : NOT_SAVED) };
        host.changed(p.chapters.map(function (c) { return c.n; }), ids);
      },
      "cx-remove": function (el) {
        var at = +el.dataset.v, s = store.sets.find(function (x) { return x.at === at; });
        if (!s || !confirm("移除「" + s.name + "」及其題目？")) return;
        var saved = remove(at);
        notice = { ok: saved, text: "已移除「" + s.name + "」。" + (saved ? "" : NOT_SAVED) };
        host.changed([], []);
      }
    };
  }

  // Change handler for the file picker: read every chosen file, then show the preview.
  function pickFiles(input, host) {
    var files = Array.from(input.files || []), left = files.length, out = [];
    if (!left) return;
    files.forEach(function (f, i) {
      var r = new FileReader();
      r.onloadend = function () {
        out[i] = parseWorkbook(r.result, f.name);   // a failed read gives null, reported as unreadable
        if (--left) return;
        pending = out; notice = null; host.render();
      };
      r.readAsArrayBuffer(f);
    });
  }

  var api = {
    merge: merge, parseRows: parseRows, parseWorkbook: parseWorkbook, templateBlob: templateBlob,
    plan: plan, commit: commit, remove: remove,
    tabsHtml: tabsHtml, panelHtml: panelHtml, actions: actions, pickFiles: pickFiles
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SAFETY_CUSTOM = api;
})(typeof window !== "undefined" ? window : globalThis);
