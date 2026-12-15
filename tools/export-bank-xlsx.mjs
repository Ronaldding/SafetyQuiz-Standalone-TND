// Export the built in question bank to the XLSX shape that custom.js imports.
// Columns: 章節名稱 | 題目 | 選項A | 選項B | 選項C | 正確答案 | 來源 | 備註
// 備註 holds the original question number from the handbook, e.g. 1.1, 10.6.
// Run: node tools/export-bank-xlsx.mjs [outfile]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const XLSX = require(path.join(root, "vendor", "xlsx.full.min.js"));

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "data", "bank.js"), "utf8"), sandbox);
const bank = sandbox.window.SAFETY_BANK;

const HEADER = ["章節名稱", "題目", "選項A", "選項B", "選項C", "正確答案", "來源", "備註"];
const LETTER = ["A", "B", "C"];
const rows = [HEADER];

let n = 0;
for (const ch of bank.chapters) {
  for (const q of bank.questions) {
    if (q.ch !== ch.n) continue;
    const source = q.p ? "手冊 p." + q.p : q.s || "";
    rows.push([ch.name, q.q, q.o[0], q.o[1], q.o[2], LETTER[q.a], source, q.id]);
    n++;
  }
}

const wb = XLSX.utils.book_new();
const ws = XLSX.utils.aoa_to_sheet(rows);
ws["!cols"] = [20, 58, 24, 24, 24, 16, 32, 26].map((w) => ({ wch: w }));

const guide = [
  ["項目", "說明"],
  ["這個檔案", "由 data/bank.js 匯出，共 " + n + " 題，格式與「下載範本」相同，可直接在「自訂章節」匯入。"],
  ["備註", "題目的原書編號，例如 1.1、10.6，對應手冊章節內的題號。"],
  ["來源", "手冊頁數（p. 之後為頁碼）；第21、22章為自訂來源文件。"],
  ["匯入後", "題號會由程式重新編排為 c1.1 之類，原書編號保留在匯入預覽的來源欄，不會顯示於測驗。"],
];
const gs = XLSX.utils.aoa_to_sheet(guide);
gs["!cols"] = [{ wch: 14 }, { wch: 100 }];

XLSX.utils.book_append_sheet(wb, ws, "題目");
XLSX.utils.book_append_sheet(wb, gs, "說明");

const out = process.argv[2] || path.join(root, "SafetyQuiz-QuestionBank-2026-TND.xlsx");
fs.writeFileSync(out, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
console.log("wrote", out, "rows", n);

// How many answers would round trip as ambiguous (single letter options equal to the answer letter)
let amb = 0;
for (const q of bank.questions) {
  const ans = LETTER[q.a];
  const hits = [0, 1, 2].filter((i) => q.o[i] === ans);
  if (hits.length && !hits.includes(q.a)) amb++;
}
console.log("answers ambiguous on re-import:", amb);
