// 職安健常識問答 study page: search and browse the same bank as the quiz, with the answers marked.
// Reads window.SAFETY_BANK plus the chapters imported in the quiz. Never writes to localStorage.
(function () {
  "use strict";

  var LETTERS = ["A", "B", "C"];
  var BATCH = 40;          // cards added to the page at a time
  var WAIT = 120;          // ms of quiet typing before the list is filtered

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  // ---------- data ----------
  var root = document.getElementById("app");
  var bank = window.SAFETY_BANK && Array.isArray(window.SAFETY_BANK.questions) && Array.isArray(window.SAFETY_BANK.chapters) ? window.SAFETY_BANK : null;

  // merge() saves the chapters back when it has to repair their numbers. This page only reads, so
  // setItem does nothing while merge() runs; the quiz makes the same repair when it next opens.
  function mergeCustom() {
    if (!bank || !window.SAFETY_CUSTOM || !window.XLSX) return;
    var proto = window.Storage && window.Storage.prototype, setItem = proto && proto.setItem;
    try {
      if (proto) proto.setItem = function () {};
      window.SAFETY_CUSTOM.merge(bank);
    } catch (e) { /* the built in bank still works */ }
    finally { if (proto) proto.setItem = setItem; }
  }
  mergeCustom();

  var chNames = {};
  if (bank) bank.chapters.forEach(function (c) { chNames[c.n] = c.name; });
  function sourceOf(q) { return q.s || (q.p ? "手冊 p." + q.p : "自訂題目"); }

  // One lower case text per question. Fields are split by a line break, which no search term can contain.
  var index = !bank ? [] : bank.questions.map(function (q) {
    return {
      q: q, id: q.id.toLowerCase(), page: q.s || !q.p ? "" : "p." + q.p,
      text: [q.q].concat(q.o, chNames[q.ch] || "", q.s || (q.p ? "手冊" : "自訂題目")).join("\n").toLowerCase()
    };
  });

  // ---------- state ----------
  var query = "", chapter = 0, showAns = true;   // chapter 0 is 全部章節
  var hits = index, shown = 0, timer = null;

  // ---------- search ----------
  function termsOf(s) { return s.trim().split(/\s+/).filter(Boolean); }
  // Numbers match whole: "10.6" is question 10.6 and not 10.60, "10." is all of chapter 10.
  function refHit(ref, t) { return ref === t || (t.length > 1 && t !== "p." && t.slice(-1) === "." && ref.indexOf(t) === 0); }
  function matches(x, terms) {
    return terms.every(function (t) { return x.text.indexOf(t) >= 0 || refHit(x.id, t) || refHit(x.page, t); });
  }
  // Split the raw text first and escape every piece, so a term can never cut an entity in half.
  function marker() {
    var terms = termsOf(query).sort(function (a, b) { return b.length - a.length; });
    if (!terms.length) return esc;
    var re = new RegExp("(" + terms.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")", "gi");
    return function (s) {
      return String(s).split(re).map(function (p, i) { return i % 2 ? "<mark>" + esc(p) + "</mark>" : esc(p); }).join("");
    };
  }

  // ---------- view ----------
  function viewNoBank() {
    return '<div class="page"><div class="center-msg">未能載入題庫。請確認 data/bank.js 與 study.html 放在一起，然後重新載入。</div></div>';
  }

  function viewShell() {
    return '<header class="st-wrap st-head"><div><h1>職安健常識問答</h1><div class="xs muted">研讀 Study · 手冊 ' + esc(bank.edition) + "</div></div>" +
      '<a href="index.html">測驗 Quiz</a></header>' +
      '<div class="st-bar"><div class="st-wrap st-tools">' +
      '<input id="st-q" class="st-field" type="search" placeholder="搜尋題目、選項、題號或來源" aria-label="搜尋" autocomplete="off" autocapitalize="off" spellcheck="false">' +
      '<select id="st-ch" class="st-field" aria-label="章節" autocomplete="off"><option value="0">全部章節 (' + bank.chapters.length + " 章)</option>" +
      bank.chapters.map(function (c) {
        return '<option value="' + esc(c.n) + '">' + esc(c.n) + ". " + esc(c.name) + " (" + esc(c.count) + ")</option>";
      }).join("") + "</select>" +
      '<div class="st-row"><span id="st-count" class="xs muted" role="status"></span>' +
      '<button id="st-ans" data-act="answers" class="toggle"></button>' +
      '<button data-act="clear" class="btn-reset">清除</button></div>' +
      "</div></div>" +
      '<main class="st-wrap st-main"><div id="st-list"></div><button id="st-more" data-act="more" class="btn-dark"></button></main>';
  }

  function cardHtml(q, mark) {
    return '<article class="st-card"><div class="q-meta"><span class="chip">' + esc(q.ch) + ". " + esc(chNames[q.ch] || "") + "</span>" +
      (q.custom ? '<span class="badge">自訂</span>' : "") + "<span>" + esc(q.id) + " · " + esc(sourceOf(q)) + "</span></div>" +
      '<h2 class="st-text">' + mark(q.q) + "</h2><ul>" +
      q.o.map(function (o, i) {
        return '<li class="st-opt' + (i === q.a ? " right" : "") + '"><span class="dot">' + LETTERS[i] + '</span><span class="txt">' + mark(o) + "</span>" +
          (i === q.a ? '<span class="tag">✓ 答案</span>' : "") + "</li>";
      }).join("") + "</ul></article>";
  }

  function emptyHtml() {
    var s = query.trim();
    return '<div class="r-empty">' + (s ? "找不到符合「" + esc(s) + "」的題目" + (chapter ? "，可試試全部章節" : "") : "這個章節沒有題目") +
      '<button data-act="clear" class="pill">清除</button></div>';
  }

  // ---------- drawing ----------
  function el(id) { return document.getElementById(id); }

  function more() {
    var mark = marker(), next = hits.slice(shown, shown + BATCH);
    el("st-list").insertAdjacentHTML("beforeend", next.map(function (x) { return cardHtml(x.q, mark); }).join(""));
    shown += next.length;
    el("st-more").hidden = shown >= hits.length;
    el("st-more").textContent = "顯示更多 · 尚有 " + (hits.length - shown) + " 題";
  }

  // A new query or chapter starts again from the first batch, with the list back under the toolbar.
  function apply() {
    clearTimeout(timer);
    query = el("st-q").value; chapter = +el("st-ch").value;
    var terms = termsOf(query.toLowerCase());
    hits = index.filter(function (x) { return (!chapter || x.q.ch === chapter) && matches(x, terms); });
    shown = 0;
    el("st-list").innerHTML = hits.length ? "" : emptyHtml();
    el("st-count").textContent = "顯示 " + hits.length + " / " + index.length + " 題";
    more();
    var top = root.querySelector(".st-head").offsetHeight;
    if (window.pageYOffset > top) window.scrollTo(0, top);
  }

  function drawAnswers() {
    el("st-list").classList.toggle("answers", showAns);
    el("st-ans").classList.toggle("on", showAns);
    el("st-ans").setAttribute("aria-pressed", showAns);
    el("st-ans").textContent = (showAns ? "✓ " : "") + "顯示答案";
  }

  // ---------- events ----------
  var actions = {
    answers: function () { showAns = !showAns; drawAnswers(); },
    clear: function () { el("st-q").value = ""; el("st-ch").value = "0"; apply(); },
    more: more
  };

  if (!bank) { root.innerHTML = viewNoBank(); return; }
  root.innerHTML = viewShell();
  drawAnswers();
  apply();

  root.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (b) actions[b.dataset.act](b);
  });
  // half typed IME text is not a query yet; compositionend filters once the characters are chosen
  function typed() { clearTimeout(timer); timer = setTimeout(apply, WAIT); }
  el("st-q").addEventListener("input", function (e) { if (!e.isComposing) typed(); });
  el("st-q").addEventListener("compositionend", typed);
  el("st-ch").addEventListener("change", apply);

  // keyboard: / jumps to the search box, Esc inside it clears the text
  window.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    var box = el("st-q"), inBox = document.activeElement === box;
    if (e.key === "/" && !inBox) { box.focus(); box.select(); e.preventDefault(); }
    else if (e.key === "Escape" && inBox) { box.value = ""; apply(); e.preventDefault(); }
  });
})();
