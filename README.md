# Safety Quiz 職安健常識問答 (Standalone TND)

An offline multiple-choice practice app for the 職安健常識問答 handbook (2026 edition): 22 chapters, 1767 questions, plain HTML, CSS and JavaScript.

## Open it

- Double click `index.html` to take a quiz, or `study.html` to search and browse the question bank.
- No build step, no server, no network. Everything works offline from `file://`.
- Step by step guide with screenshots (Traditional Chinese): [docs/GUIDE.md](docs/GUIDE.md)

The quiz asks for a passcode on the first visit in each browser. The passcode is not published here: ask whoever gave you the folder. It is a front end gate, not real security. The study page has no gate.

## Features

**Quiz (`index.html`)**
- Pick chapters, 10 / 20 / 50 / 100 or all questions, practice mode (instant answer) or exam mode (review at the end).
- Countdown: off, per question, or whole paper. Shuffle questions, shuffle options, auto next, wrong-answer only.
- Keyboard: A/B/C or 1/2/3 to answer, Enter or right arrow for next, left arrow to go back in exam mode.
- Saves your settings, a wrong-answer book and the last 50 results in `localStorage`.
- Result screen with per chapter breakdown, review list, redo wrong questions, repeat with the same settings, and a line listing the settings used.

**Custom chapters (`custom.js`)**
- In the chapter sheet, the 自訂章節 tab downloads an XLSX template (built in the browser), and imports `.xlsx` / `.xls` files, several at once.
- A preview shows accepted and skipped rows per file, with the reason for each skipped row.
- Imported chapters are numbered from 23, the same chapter name across files merges into one chapter, duplicate question text is skipped, and each file can be removed later.
- Imported sets are kept in the browser (`localStorage`, key `safety_quiz_tnd_custom`) and carry a 自訂 badge. To fix an imported question, remove the file and import it again.

**Study page (`study.html`)**
- Search question text, options, chapter name, original question number and source label. Several words are AND.
- Chapter filter, live counter, 顯示答案 toggle, 清除, 40 cards per batch with 顯示更多. Custom chapters are included.
- Read only: it writes nothing to `localStorage`.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `app.js`, `style.css` | The quiz |
| `study.html`, `study.js`, `study.css` | The study page |
| `custom.js` | Custom chapters: template, import, storage |
| `vendor/xlsx.full.min.js` | SheetJS CE 0.20.3, vendored for offline use (about 950 KB) |
| `data/bank.js` | The question bank, loaded as `window.SAFETY_BANK` |
| `source/` | Source files used to rebuild `data/bank.js` |
| `build-bank.js`, `build-extra.js` | Bank build scripts |
| `tools/` | Tests and the XLSX export script |
| `SafetyQuiz-QuestionBank-2026-TND.xlsx` | The built in bank in the import template layout (備註 holds the original handbook number, e.g. 1.1, 10.6). It can be imported back through 自訂章節 |
| `docs/` | User guide and screenshots |

## Tools

Node.js is needed only for these. The pages themselves need nothing.

| Command | Purpose |
| --- | --- |
| `node tools/test-custom.mjs` | Runs 12 tests for `custom.js`, no dependencies |
| `node tools/export-bank-xlsx.mjs` | Regenerates the XLSX export of the bank |
| `node build-bank.js path/to/safety-quiz-2026.json` | Rebuilds `data/bank.js` from the bank JSON |
| `node build-extra.js source/bank-2026-original.js` | Merges chapters 21 and 22 and writes `data/bank.js` |

## Data format

Chapters 1 to 20 come from the 職業安全健康局 handbook (October 2026). Chapters 21 and 22 are written questions.

```js
window.SAFETY_BANK = {
  edition, source, checked,
  chapters:  [{ n, name, count }],
  questions: [{ id, ch, q, o: [3 options], a, p, s?, k? }]
};
// a: 0 based index of the correct option    p: handbook page
// s: source label (chapters 21 and 22)      k: keep the option order when shuffling
```

## Limits

- Saved progress is tied to the browser and the file location. Moving the folder or opening it in another browser starts fresh.
- If `localStorage` is blocked or full, the quiz still works, but settings, results and imported chapters are lost on reload.
- The passcode is a front end gate. Anyone who can read the files can find it.
