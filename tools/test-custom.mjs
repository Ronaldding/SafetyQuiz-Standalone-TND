// Tests for custom.js: template, row parser, merging and storage. No dependencies, no DOM.
// Usage: node tools/test-custom.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
globalThis.XLSX = require("../vendor/xlsx.full.min.js");

// localStorage stand-in: mode "ok", "full" (writes throw) or "blocked" (everything throws)
const KEY = "safety_quiz_tnd_custom";
const disk = { mode: "ok", data: {} };
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem(k) { if (disk.mode === "blocked") throw new Error("blocked"); return k in disk.data ? disk.data[k] : null; },
  setItem(k, v) { if (disk.mode !== "ok") throw new Error("QuotaExceededError"); disk.data[k] = String(v); }
} });

// a fresh copy of the module is what a page reload gives
function boot(value, mode) {
  disk.mode = mode || "ok";
  if (value !== undefined) { disk.data = {}; if (value !== null) disk.data[KEY] = value; }
  delete require.cache[require.resolve("../custom.js")];
  const C = require("../custom.js");
  const bank = {
    chapters: [{ n: 1, name: "體力處理操作", count: 1 }, { n: 22, name: "意外摘要", count: 1 }],
    questions: [{ id: "1.1", ch: 1, q: "甲", o: ["a", "b", "c"], a: 0, p: 8 }, { id: "22.1", ch: 22, q: "乙", o: ["a", "b", "c"], a: 1, p: 0, s: "x" }]
  };
  return { C, bank, top: C.merge(bank) };
}
const HEAD = ["章節名稱", "題目", "選項A", "選項B", "選項C", "正確答案", "來源", "備註"];
const row = (ch, q, ans = "A", o = ["甲", "乙", "丙"]) => [ch, q, ...o, ans, "", ""];
function book(rows, sheet = "題目") {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet);
  return XLSX.write(wb, { bookType: "xlsx", type: "array" });
}
const customOf = bank => bank.chapters.filter(c => c.custom).map(c => [c.n, c.name, c.count]);
const idsOf = bank => bank.questions.filter(q => q.custom).map(q => q.id);

const tests = {
  async "template parses: 2 chapters, 4 questions"() {
    const { C } = boot(null);
    const buf = await C.templateBlob().arrayBuffer();
    const wb = XLSX.read(buf);
    assert.deepEqual(wb.SheetNames, ["題目", "說明"]);
    assert.deepEqual(XLSX.utils.sheet_to_json(wb.Sheets["題目"], { header: 1 })[0], HEAD);
    const r = C.parseWorkbook(buf, "t.xlsx");
    assert.deepEqual(r.chapters.map(c => c.questions.length), [2, 2]);
    assert.deepEqual([r.accepted, r.skipped, r.errors], [4, 0, []]);
    // the samples use B, the number 2, option text and C
    assert.deepEqual(r.chapters.flatMap(c => c.questions.map(q => q.a)), [1, 1, 1, 2]);
    assert.ok(r.chapters.every(c => c.questions.every(q => q.s && q.note)));
  },
  "answers: B, b, 2, number 2 and option text map to index 1"() {
    const { C } = boot(null);
    const r = C.parseWorkbook(book([HEAD, row("章", "q1", "B"), row("章", "q2", " b "), row("章", "q3", "2"), row("章", "q4", 2), row("章", "q5", "乙")]), "a.xlsx");
    assert.deepEqual(r.chapters[0].questions.map(q => q.a), [1, 1, 1, 1, 1]);
    assert.equal(r.skipped, 0);
  },
  "answers: unknown or two-way answers are skipped, never guessed"() {
    const { C } = boot(null);
    const r = C.parseRows([HEAD, row("章", "q1", "D"), row("章", "q2", "2", ["2", "3", "4"]), row("章", "q3", "B", ["2", "3", "4"]), row("章", "q4", "2", ["1", "2", "3"])]);
    assert.deepEqual(r.errors.map(e => e.row), [2, 3]);
    assert.deepEqual(r.chapters[0].questions.map(q => q.a), [1, 1]);
  },
  "missing option is skipped with its row number and reason"() {
    const { C } = boot(null);
    const r = C.parseWorkbook(book([HEAD, row("章", "q1"), [], ["  "], row("章", "q2", "A", ["甲", "  ", "丙"]), [null, null, null, null, null, null, null, "只有備註"]]), "a.xlsx");
    assert.deepEqual([r.accepted, r.skipped], [1, 2]);
    assert.deepEqual(r.errors[0], { row: 5, reason: "欠缺選項B" });
    assert.equal(r.errors[1].row, 6);
  },
  "row numbers stay right when the sheet starts lower down"() {
    const { C } = boot(null);
    const r = C.parseWorkbook(book([[], [], HEAD, row("章", "q1"), row("", "q2")]), "a.xlsx");
    assert.deepEqual(r.errors, [{ row: 5, reason: "欠缺章節名稱" }]);
  },
  "duplicate row is skipped"() {
    const { C } = boot(null);
    const r = C.parseWorkbook(book([HEAD, row("章", "q1"), row("章", " q1 ")]), "a.xlsx");
    assert.deepEqual([r.accepted, r.skipped, r.errors], [1, 1, [{ row: 3, reason: "重複題目" }]]);
  },
  "header aliases, any order, any case; .xls too"() {
    const { C } = boot(null);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["ANSWER", "Option A", "b", " 選項 C ", "Question", "Chapter", "頁數"], ["c", "x", "y", "z", "問", "章", 12]]), "Sheet1");
    const r = C.parseWorkbook(XLSX.write(wb, { bookType: "biff8", type: "array" }), "a.xls");
    assert.deepEqual(r.chapters, [{ name: "章", questions: [{ q: "問", o: ["x", "y", "z"], a: 2, s: "12", note: "", row: 2 }] }]);
  },
  "unusable files give a reason instead of throwing"() {
    const { C } = boot(null);
    for (const buf of [book([["foo", "bar"], [1, 2]]), book([[]]), new TextEncoder().encode("PK\u0003\u0004 broken").buffer, new ArrayBuffer(0), null]) {
      const r = C.parseWorkbook(buf, "bad.xlsx");
      assert.equal(r.accepted, 0); assert.equal(r.errors.length, 1); assert.ok(r.errors[0].reason);
    }
  },
  "two files sharing a chapter name merge into one, deduplicated"() {
    const { C, bank } = boot(null);
    const a = C.parseWorkbook(book([HEAD, row("共用", "q1"), row("共用", "q2"), row("獨有", "q9")]), "a.xlsx");
    const b = C.parseWorkbook(book([HEAD, row("共用", "q2"), row("共用", "q3")]), "b.xlsx");
    const preview = C.plan([a, b]);
    assert.deepEqual(preview.files.map(f => [f.accepted, f.skipped]), [[3, 0], [1, 1]]);
    assert.deepEqual(preview.files[1].errors, [{ row: 2, reason: "重複題目" }]);
    assert.ok(C.commit([a, b]).saved);
    assert.equal(C.merge(bank), 24);
    assert.deepEqual(customOf(bank), [[23, "共用", 3], [24, "獨有", 1]]);
    assert.deepEqual(idsOf(bank), ["c1.1", "c1.2", "c1.3", "c2.1"]);
    // importing the same file again adds nothing
    assert.equal(C.commit([a]).accepted, 0);
  },
  "merge is idempotent; numbers and ids survive reload and removal"() {
    let { C, bank } = boot(null);
    const file = (n, ...rows) => Object.assign(C.parseRows([HEAD, ...rows]), { name: n });
    C.commit([file("a", row("甲章", "q1")), file("b", row("乙章", "q1"), row("乙章", "q2"))]);
    C.merge(bank); C.merge(bank);
    assert.deepEqual(customOf(bank), [[23, "甲章", 1], [24, "乙章", 2]]);
    assert.equal(bank.questions.length, 5);
    const at = JSON.parse(disk.data[KEY]).sets[0].at;
    ({ C, bank } = boot());
    assert.deepEqual(customOf(bank), [[23, "甲章", 1], [24, "乙章", 2]]);
    C.remove(at); C.merge(bank);
    assert.deepEqual(customOf(bank), [[24, "乙章", 2]]);
    ({ C, bank } = boot());
    assert.deepEqual(customOf(bank), [[24, "乙章", 2]]);
    assert.deepEqual(idsOf(bank), ["c2.1", "c2.2"]);
    assert.deepEqual(bank.questions.slice(0, 2).map(q => q.id), ["1.1", "22.1"]);
  },
  "empty, corrupted, full and blocked localStorage all leave the bank usable"() {
    const bad = ["", "{oops", "null", "7", "[]", '{"sets":5}', '{"sets":[null,{"chapters":[null,{"name":"x","questions":[null,{"q":"q","o":["a"],"a":0}]}]}]}',
      '{"v":1,"sets":[{"name":"x","at":"?","chapters":[{"name":"__proto__","n":1,"k":"z","questions":[{"id":"1.1","q":"ok","o":["a","b","c"],"a":0}]}]}]}'];
    for (const v of [null, ...bad]) {
      const { bank, top } = boot(v), kept = v === bad.at(-1);
      assert.equal(top, kept ? 23 : 22);
      assert.deepEqual(customOf(bank), kept ? [[23, "__proto__", 1]] : []);
      if (kept) assert.deepEqual(idsOf(bank), ["c1.1"]);
    }
    for (const mode of ["full", "blocked"]) {
      const { C, bank } = boot(null, mode);
      const p = C.commit([Object.assign(C.parseRows([HEAD, row("章", "q1")]), { name: "a" })]);
      assert.equal(p.saved, false);
      C.merge(bank);
      assert.deepEqual(customOf(bank), [[23, "章", 1]]);   // usable until the page is reloaded
    }
  },
  "user text is escaped in the tab"() {
    const { C, bank } = boot(null), x = '<img src=x onerror="1">';
    C.commit([Object.assign(C.parseRows([HEAD, row(x, "q1")]), { name: x })]); C.merge(bank);
    assert.ok(!C.panelHtml().includes("<img"));
    assert.ok(C.panelHtml().includes("&lt;img"));
  }
};

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  try { await fn(); console.log("PASS  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n" + e.message); }
}
console.log(failed ? failed + " FAILED" : "PASS  all " + Object.keys(tests).length + " tests");
process.exit(failed ? 1 : 0);
