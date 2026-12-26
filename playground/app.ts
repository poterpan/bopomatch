// BopoMatch Playground：搜尋試玩 + 打字測試。由 scripts/build-playground.mjs 打包成單一 HTML。
import { readingsOf } from '../src/dictionary.ts';
import { match, search, type Range, type SearchResult } from '../src/index.ts';
import { keysToZhuyin } from '../src/keyboard.ts';
import { normalizeText } from '../src/normalize.ts';

interface Group {
  id: string;
  label: string;
  items: string[];
}
interface Dataset {
  name: string;
  groups: Group[];
}
interface Entry {
  text: string;
  group: string;
}
interface TestRecord {
  target: string;
  group: string;
  typed: string;
  /** 依序按下的鍵（含 Backspace），用來分析修正行為。 */
  keys: string[];
  /** 是否偵測到中文輸入法組字。 */
  composed: boolean;
  /** 對目標的匹配種類；null 表示沒命中。 */
  kind: string | null;
  /** 目標在整份詞彙搜尋結果中的名次（從 1 起算）；0 表示不在結果中。 */
  rank: number;
  /** 搜尋結果總筆數。 */
  total: number;
  /** 目標每個字的可能鍵位。 */
  expected: string[];
  ms: number;
}

declare global {
  interface Window {
    __DATASETS__: Dataset[];
  }
}

const STORAGE_KEY = 'bopomatch-playground-records';
const KIND_LABEL: Record<string, string> = {
  literal: '原文',
  phonetic: '注音',
  partial: '未完成',
  corrected: '重排修正',
  homophone: '同音字',
};

const datasets = window.__DATASETS__;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

let dataset = datasets[datasets.length - 1] as Dataset;
let activeGroups = new Set(dataset.groups.map((g) => g.id));
let entries: Entry[] = [];

function rebuildEntries() {
  const seen = new Set<string>();
  entries = [];
  for (const g of dataset.groups) {
    if (!activeGroups.has(g.id)) continue;
    for (const text of g.items) {
      if (seen.has(text)) continue;
      seen.add(text);
      entries.push({ text, group: g.label });
    }
  }
}

function highlight(text: string, ranges: readonly Range[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const [start, end] of ranges) {
    if (start > pos) frag.append(text.slice(pos, start));
    frag.append(el('mark', '', text.slice(start, end)));
    pos = end;
  }
  if (pos < text.length) frag.append(text.slice(pos));
  return frag;
}

/** 把輸入解讀成注音，方便對照自己按了什麼。 */
function interpret(typed: string): string {
  return keysToZhuyin(normalizeText(typed));
}

/** 目標每個字的可能鍵位，例如「行」→ `c;6|vu/6|…`。 */
function expectedKeys(target: string): string[] {
  return [...target].map((ch) => {
    const readings = readingsOf(ch);
    if (!readings) return ch;
    return [...new Set(readings.map((r) => r.base + (r.tone || '␣')))].join('|');
  });
}

// ---------- 資料集與分類 ----------
function renderDatasetControls() {
  const select = $<HTMLSelectElement>('dataset');
  select.replaceChildren(
    ...datasets.map((d, i) => {
      const option = el('option', '', d.name) as HTMLOptionElement;
      option.value = String(i);
      option.selected = d === dataset;
      return option;
    }),
  );
  const chips = $('groups');
  chips.replaceChildren(
    ...dataset.groups.map((g) => {
      const chip = el('button', activeGroups.has(g.id) ? 'chip on' : 'chip', `${g.label} ${g.items.length}`);
      chip.addEventListener('click', () => {
        if (activeGroups.has(g.id)) activeGroups.delete(g.id);
        else activeGroups.add(g.id);
        refreshAll();
      });
      return chip;
    }),
  );
}

function refreshAll() {
  rebuildEntries();
  renderDatasetControls();
  runSearch();
  nextTarget();
}

// ---------- 搜尋 ----------
function runSearch() {
  const query = $<HTMLInputElement>('query').value;
  const mode = $<HTMLSelectElement>('mode').value as 'fallback' | 'always' | 'off';
  const started = performance.now();
  const results = search(entries, query, { keys: ['text'], phonetic: mode });
  const ms = performance.now() - started;
  $('status').textContent = query.trim()
    ? `${results.length} 筆 · ${ms.toFixed(2)} ms · 解讀：${interpret(query)}`
    : `共 ${entries.length} 筆詞彙。切到英文輸入法，照平常打注音的方式輸入試試。`;
  const list = $('results');
  list.replaceChildren(
    ...results.slice(0, 100).map((r: SearchResult<Entry>) => {
      const row = el('li');
      const text = el('span', 'text');
      text.append(highlight(r.item.text, r.matches[0]?.ranges ?? []));
      row.append(text, el('span', 'group', r.item.group));
      if (query.trim()) row.append(el('span', `kind ${r.kind}`, KIND_LABEL[r.kind]));
      return row;
    }),
  );
}

// ---------- 打字測試 ----------
let records: TestRecord[] = [];
let queue: Entry[] = [];
let target: Entry | undefined;
let keyLog: string[] = [];
let composed = false;

function loadRecords() {
  try {
    records = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as TestRecord[];
  } catch {
    records = [];
  }
}
function saveRecords() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // 無法寫入 localStorage 時仍可匯出
  }
}

function refillQueue() {
  // 只出 2–8 個字、全部是中文的詞；各分類輪流出題
  const pools = dataset.groups
    .filter((g) => activeGroups.has(g.id))
    .map((g) =>
      g.items
        .filter((t) => /^\p{Script=Han}{2,8}$/u.test(t))
        .map((text) => ({ text, group: g.label }))
        .sort(() => Math.random() - 0.5),
    )
    .filter((pool) => pool.length > 0);
  queue = [];
  const done = new Set(records.map((r) => r.target));
  for (let i = 0; queue.length < 400 && pools.some((pool) => i < pool.length); i++) {
    for (const pool of pools) {
      const entry = pool[i];
      if (entry && !done.has(entry.text)) queue.push(entry);
    }
  }
}

function nextTarget() {
  if (queue.length === 0) refillQueue();
  target = queue.shift();
  keyLog = [];
  composed = false;
  $('target').textContent = target ? target.text : '（這些分類沒有可出題的詞）';
  $('target-group').textContent = target ? target.group : '';
  $('hint').textContent = target ? expectedKeys(target.text).map(keysToZhuyin).join(' ') : '';
  $<HTMLInputElement>('typing').value = '';
}

function submitTyping() {
  const input = $<HTMLInputElement>('typing');
  const typed = input.value;
  if (!target || !typed.trim()) return;
  const started = performance.now();
  const m = match(target.text, typed);
  const results = search(entries, typed, { keys: ['text'] });
  const ms = performance.now() - started;
  const rank = results.findIndex((r) => r.item.text === target?.text) + 1;
  records.push({
    target: target.text,
    group: target.group,
    typed,
    keys: keyLog,
    composed,
    kind: m ? m.kind : null,
    rank,
    total: results.length,
    expected: expectedKeys(target.text),
    ms: Math.round(ms * 100) / 100,
  });
  saveRecords();
  renderRecords();
  nextTarget();
  input.focus();
}

function renderRecords() {
  const hit = records.filter((r) => r.kind && r.kind !== 'corrected' && r.rank > 0).length;
  const corrected = records.filter((r) => r.kind === 'corrected').length;
  const missed = records.filter((r) => !r.kind || r.rank === 0).length;
  $('summary').textContent = `已測 ${records.length} 題：直接命中 ${hit}、重排後命中 ${corrected}、沒找到 ${missed}`;
  const body = $('log');
  body.replaceChildren(
    ...records
      .slice()
      .reverse()
      .slice(0, 200)
      .map((r) => {
        const row = el('tr', !r.kind || r.rank === 0 ? 'miss' : r.kind);
        const typedCell = el('td');
        typedCell.append(el('code', '', r.typed), el('div', 'sub', interpret(r.typed)));
        const resultCell = el('td');
        resultCell.append(
          el('span', `kind ${r.kind ?? 'miss'}`, r.kind ? KIND_LABEL[r.kind] : '沒命中'),
          el('div', 'sub', r.rank > 0 ? `第 ${r.rank} 名／共 ${r.total} 筆` : `不在 ${r.total} 筆結果中`),
        );
        const expectedCell = el('td');
        expectedCell.append(el('code', '', r.expected.join(' ')));
        row.append(el('td', '', r.target), typedCell, resultCell, expectedCell);
        return row;
      }),
  );
}

function exportRecords() {
  const payload = {
    tool: 'bopomatch-playground',
    exportedAt: new Date().toISOString(),
    platform: navigator.platform,
    dataset: dataset.name,
    records,
  };
  const json = JSON.stringify(payload, null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  link.download = `bopomatch-typing-test-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---------- 啟動 ----------
function switchTab(name: string) {
  for (const tab of ['search', 'typing-test']) {
    $(`tab-${tab}`).classList.toggle('on', tab === name);
    $(`panel-${tab}`).hidden = tab !== name;
  }
  (name === 'search' ? $('query') : $('typing')).focus();
}

function init() {
  loadRecords();
  rebuildEntries();
  renderDatasetControls();
  renderRecords();

  $('dataset').addEventListener('change', (e) => {
    dataset = datasets[Number((e.target as HTMLSelectElement).value)] as Dataset;
    activeGroups = new Set(dataset.groups.map((g) => g.id));
    queue = [];
    refreshAll();
  });
  $('query').addEventListener('input', runSearch);
  $('mode').addEventListener('change', runSearch);
  $('tab-search').addEventListener('click', () => switchTab('search'));
  $('tab-typing-test').addEventListener('click', () => switchTab('typing-test'));

  const typing = $<HTMLInputElement>('typing');
  typing.addEventListener('compositionstart', () => {
    composed = true;
  });
  typing.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      submitTyping();
    } else if (e.key === 'Escape') {
      nextTarget();
    } else if (e.key.length === 1 || e.key === 'Backspace') {
      keyLog.push(e.key);
    }
  });
  $('skip').addEventListener('click', () => {
    nextTarget();
    typing.focus();
  });
  $('show-hint').addEventListener('change', (e) => {
    $('hint').hidden = !(e.target as HTMLInputElement).checked;
  });
  $('export').addEventListener('click', exportRecords);
  $('clear').addEventListener('click', () => {
    if (records.length === 0 || confirm(`清除 ${records.length} 筆測試紀錄？`)) {
      records = [];
      saveRecords();
      renderRecords();
      queue = [];
      nextTarget();
    }
  });

  runSearch();
  nextTarget();
  switchTab(location.hash === '#typing-test' ? 'typing-test' : 'search');

  // 自我檢查：以 #selftest 開啟時模擬操作，把結果寫進頁面，供無頭瀏覽器驗證
  if (location.hash === '#selftest') {
    const query = $<HTMLInputElement>('query');
    query.value = 'dk ru4';
    runSearch();
    const firstResult = $('results').firstElementChild?.textContent ?? '';
    const status = $('status').textContent;
    const before = records.length;
    const asked = target?.text ?? '';
    typing.value = asked;
    submitTyping();
    const last = records[records.length - 1];
    records = records.slice(0, before);
    saveRecords();
    const out = el('pre');
    out.id = 'selftest';
    out.textContent = JSON.stringify({
      entries: entries.length,
      status,
      firstResult,
      asked,
      recorded: last ? { target: last.target, kind: last.kind, rank: last.rank } : null,
      logRows: $('log').children.length,
    });
    document.body.append(out);
  }
}

init();
