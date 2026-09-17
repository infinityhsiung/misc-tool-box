'use strict';

const CSV_FIELDS = ['timestamp', 'metric', 'value', 'unit', 'side', 'condition', 'device', 'note'];
const STORAGE_KEY = 'everyday_toolkit_body_metrics_v1';
const BUILTIN_METRICS = [
  { id: 'grip_strength', name: '握力', unit: 'kg', paired: true, condition: 'max', tone: 'green', mark: '握' },
  { id: 'chest_circumference', name: '胸围', unit: 'cm', condition: 'relaxed', tone: 'orange', mark: '胸' },
  { id: 'hip_circumference', name: '臀围', unit: 'cm', tone: 'blue', mark: '臀' },
  { id: 'neck_circumference', name: '颈围', unit: 'cm', tone: 'pink', mark: '颈' },
  { id: 'upper_arm_circumference', name: '上臂围', unit: 'cm', paired: true, condition: 'relaxed', tone: 'purple', mark: '臂' },
  { id: 'forearm_circumference', name: '前臂围', unit: 'cm', paired: true, tone: 'teal', mark: '前' },
  { id: 'thigh_circumference', name: '大腿围', unit: 'cm', paired: true, tone: 'orange', mark: '腿' },
  { id: 'calf_circumference', name: '小腿围', unit: 'cm', paired: true, tone: 'blue', mark: '小' }
];

function numericValue(text) {
  const value = String(text).trim().replace(/，/g, '.').replace(/,/g, '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
    throw new Error('请输入有效的非负数字，例如 32.5。');
  }
  return Number(value);
}

function validRecord(record) {
  if (!record || CSV_FIELDS.some(key => record[key] === undefined || record[key] === null)) return false;
  if (typeof record.value !== 'number' || !Number.isFinite(record.value) || record.value < 0) return false;
  if (CSV_FIELDS.filter(key => key !== 'value').some(key => typeof record[key] !== 'string')) return false;
  return !!record.metric.trim() && !!record.unit.trim() && ['', 'L', 'R'].includes(record.side) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(record.timestamp) &&
    Number.isFinite(Date.parse(record.timestamp));
}

function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  const finishField = () => { row.push(field); field = ''; closed = false; };
  const finishRow = () => { finishField(); if (row.some(value => value !== '')) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else field += char;
    } else if (char === ',') finishField();
    else if (char === '\r' || char === '\n') {
      finishRow();
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else if (char === '"' && field === '' && !closed) quoted = true;
    else {
      if (closed || char === '"') throw new Error('CSV 引号格式有误，尚未导入任何记录。');
      field += char;
    }
  }
  if (quoted) throw new Error('CSV 引号未闭合，尚未导入任何记录。');
  if (row.length || field || closed) finishRow();
  const header = (rows.shift() || []).map(value => value.trim());
  if (header.length !== CSV_FIELDS.length || new Set(header).size !== CSV_FIELDS.length || CSV_FIELDS.some(key => !header.includes(key))) {
    throw new Error('CSV 表头应包含 timestamp,metric,value,unit,side,condition,device,note。');
  }
  if (rows.length > 50000) throw new Error('每次最多导入 50,000 条记录，请拆分文件。');
  return rows.map((values, index) => {
    if (values.length !== header.length) throw new Error(`第 ${index + 2} 条 CSV 记录的列数不正确，未导入。`);
    const record = Object.fromEntries(header.map((key, column) => [key, values[column]]));
    try { record.value = numericValue(record.value); } catch { throw new Error(`第 ${index + 2} 条 CSV 记录的数值无效，未导入。`); }
    for (const key of ['timestamp', 'metric', 'unit', 'side']) record[key] = record[key].trim();
    if (!validRecord(record)) throw new Error(`第 ${index + 2} 条 CSV 记录无效。请检查带时区的时间、指标、单位和侧别（空 / L / R）。未导入。`);
    return record;
  });
}

function toCSV(records) {
  const escape = value => /[",\r\n]/.test(String(value)) ? '"' + String(value).replace(/"/g, '""') + '"' : String(value);
  return '\uFEFF' + CSV_FIELDS.join(',') + '\r\n' + records.map(record => CSV_FIELDS.map(key => escape(record[key])).join(',')).join('\r\n') + (records.length ? '\r\n' : '');
}

function recordSignature(record) {
  return JSON.stringify(CSV_FIELDS.map(key => key === 'timestamp' ? new Date(record[key]).toISOString() : record[key]));
}

// Pure CSV functions are also exercised by the repository's Node tests.
if (typeof module !== 'undefined' && module.exports) module.exports = { parseCSV, toCSV, numericValue, validRecord, recordSignature };
if (typeof document !== 'undefined') initializeBodyMetrics();

function initializeBodyMetrics() {
  const $ = id => document.getElementById(id);
  let state = { version: 1, records: [], custom: [] };
  let activeMetric = null, sideMode = 'both', lastBatch = [], toastTimer;
  const uuid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dateText = timestamp => dateFormatter.format(new Date(timestamp));
  const sortedRecords = () => state.records.slice().sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  function readState() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { version: 1, records: [], custom: [] };
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !Array.isArray(value.records) || !Array.isArray(value.custom) ||
      value.records.some(record => !validRecord(record) || typeof record.id !== 'string') ||
      value.custom.some(metric => !metric || typeof metric.id !== 'string' || typeof metric.name !== 'string' || typeof metric.unit !== 'string')) {
      throw new Error('Invalid stored data');
    }
    return value;
  }

  function storageError() {
    $('storage-error').textContent = '无法读取或写入本地数据。请检查浏览器存储权限或可用空间；本次操作未保存，原有数据未被覆盖。';
    $('storage-error').hidden = false;
  }

  function commit(change) {
    try {
      const next = readState();
      change(next);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      state = next;
      $('storage-error').hidden = true;
      render();
      return true;
    } catch { storageError(); return false; }
  }

  function allMetrics() {
    const metrics = [...BUILTIN_METRICS, ...state.custom];
    // Imported custom measurements remain available as quick-entry buttons.
    for (const record of state.records) {
      const found = metrics.find(metric => metric.id === record.metric && metric.unit === record.unit);
      if (!found) metrics.push({ id: record.metric, name: record.metric, unit: record.unit, paired: !!record.side, tone: 'teal', mark: '＋' });
      else if (record.side && !BUILTIN_METRICS.includes(found) && !state.custom.includes(found)) found.paired = true;
    }
    return metrics;
  }

  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function render() {
    const metrics = allMetrics();
    const fragment = document.createDocumentFragment();
    for (const metric of metrics) {
      const button = node('button', 'metric-button tone-' + (metric.tone || 'teal'));
      button.type = 'button';
      button.dataset.metric = metric.id;
      const mark = node('span', 'metric-mark', metric.mark || '＋');
      mark.setAttribute('aria-hidden', 'true');
      const copy = node('span', 'metric-copy');
      copy.append(node('strong', '', metric.name), node('small', '', metric.unit + (metric.paired ? ' · 左 / 右' : '')));
      button.append(mark, copy);
      button.addEventListener('click', () => openEntry(metric));
      fragment.append(button);
    }
    const add = node('button', 'metric-button add-metric', '＋ 自定义指标');
    add.type = 'button';
    add.id = 'add-metric';
    add.addEventListener('click', () => {
      $('custom-form').reset(); $('custom-error').textContent = '';
      $('custom-dialog').showModal(); $('custom-name').focus();
    });
    fragment.append(add);
    $('metric-grid').replaceChildren(fragment);
    $('record-count').textContent = state.records.length + ' 条';
    $('empty-state').hidden = state.records.length > 0;
    $('recent-hint').hidden = state.records.length <= 20;
    const recent = document.createDocumentFragment();
    for (const record of sortedRecords().slice(0, 20)) {
      const metric = metrics.find(metric => metric.id === record.metric && metric.unit === record.unit);
      const item = node('article', 'record');
      item.append(node('strong', '', (metric?.name || record.metric) + (record.side ? ' · ' + (record.side === 'L' ? '左' : '右') : '')));
      const reading = node('span', 'reading', String(record.value) + ' ');
      reading.append(node('small', '', record.unit)); item.append(reading);
      const time = node('time', '', dateText(record.timestamp)); time.dateTime = record.timestamp;
      item.append(time);
      const detail = [record.condition, record.device, record.note].filter(Boolean).join(' · ');
      if (detail) item.append(node('span', 'record-detail', detail));
      recent.append(item);
    }
    $('recent-list').replaceChildren(recent);
  }

  function previous(side) {
    const record = sortedRecords().find(record => record.metric === activeMetric.id && record.unit === activeMetric.unit && record.side === side);
    return record ? `上次 ${record.value} · ${dateText(record.timestamp)}` : '首次记录';
  }

  function updateSides() {
    const paired = !!activeMetric.paired;
    $('first-field').hidden = paired && sideMode === 'R';
    $('second-field').hidden = !paired || sideMode === 'L';
    $('first-label').textContent = paired ? '左侧' : '数值';
    $('first-previous').textContent = previous(paired ? 'L' : '');
    $('second-previous').textContent = paired ? previous('R') : '';
    $('value-first').enterKeyHint = paired && sideMode === 'both' ? 'next' : 'done';
    document.querySelectorAll('[data-side]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.side === sideMode)));
    updateAction();
  }

  function updateAction() {
    const needsRight = activeMetric?.paired && sideMode === 'both' && !$('value-second').value.trim();
    $('save-entry').textContent = needsRight ? '下一步 · 右侧 →' : (activeMetric?.paired && sideMode === 'both' ? '保存左右两侧' : '保存记录');
  }

  function openEntry(metric) {
    activeMetric = metric; sideMode = 'both';
    $('entry-form').reset(); $('entry-details').open = false;
    $('entry-error').textContent = '';
    $('entry-title').textContent = metric.name;
    $('entry-hint').textContent = metric.paired ? '左 → 右，一次保存。也可只记单侧。' : '输入本次测量值，时间自动记录。';
    $('condition').value = metric.condition || '';
    document.querySelectorAll('.value-unit').forEach(item => { item.textContent = metric.unit; });
    document.querySelectorAll('.value-field input').forEach(input => input.removeAttribute('aria-invalid'));
    $('side-controls').hidden = !metric.paired;
    updateSides();
    $('entry-dialog').showModal();
    // Keep focus inside the original tap handler so iOS can open the decimal keyboard.
    $('value-first').focus();
  }

  function closeEntry() {
    $('entry-dialog').close();
    const button = [...document.querySelectorAll('[data-metric]')].find(button => button.dataset.metric === activeMetric?.id);
    button?.focus({ preventScroll: true });
  }

  $('close-entry').addEventListener('click', closeEntry);
  $('close-custom').addEventListener('click', () => $('custom-dialog').close());
  document.querySelectorAll('[data-side]').forEach(button => button.addEventListener('click', () => {
    sideMode = button.dataset.side; $('entry-error').textContent = ''; updateSides();
    $(sideMode === 'R' ? 'value-second' : 'value-first').focus();
  }));
  for (const id of ['value-first', 'value-second']) $(id).addEventListener('input', () => {
    $(id).removeAttribute('aria-invalid'); $('entry-error').textContent = ''; updateAction();
  });

  function getValue(id) {
    try { return numericValue($(id).value); }
    catch (error) { $(id).setAttribute('aria-invalid', 'true'); $(id).focus(); throw error; }
  }

  $('entry-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const both = activeMetric.paired && sideMode === 'both';
      const readings = [];
      if (!activeMetric.paired || sideMode !== 'R') readings.push({ value: getValue('value-first'), side: activeMetric.paired ? 'L' : '' });
      if (both && !$('value-second').value.trim()) { $('value-second').focus(); $('save-entry').textContent = '保存左右两侧'; return; }
      if (activeMetric.paired && sideMode !== 'L') readings.push({ value: getValue('value-second'), side: 'R' });
      const timestamp = new Date().toISOString();
      const batch = readings.map(reading => ({ id: uuid(), timestamp, metric: activeMetric.id, ...reading, unit: activeMetric.unit, condition: $('condition').value.trim(), device: $('device').value.trim(), note: $('note').value.trim() }));
      if (!commit(next => next.records.push(...batch))) { $('entry-error').textContent = '保存失败，输入仍然保留。请检查浏览器存储后重试。'; return; }
      lastBatch = batch.map(record => record.id);
      closeEntry();
      clearTimeout(toastTimer);
      $('toast-text').textContent = `已保存${batch.length === 2 ? '左右两侧' : '记录'}`;
      $('undo-save').hidden = false; $('toast').hidden = false;
      toastTimer = setTimeout(() => { $('toast').hidden = true; }, 10000);
    } catch (error) { $('entry-error').textContent = error.message; }
  });

  $('undo-save').addEventListener('click', () => {
    if (commit(next => { next.records = next.records.filter(record => !lastBatch.includes(record.id)); })) {
      lastBatch = []; $('toast-text').textContent = '已撤销本次记录'; $('undo-save').hidden = true;
    }
  });

  $('custom-form').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('custom-name').value.trim(), id = $('custom-metric').value.trim(), unit = $('custom-unit').value.trim();
    if (!name || !unit || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(id)) {
      $('custom-error').textContent = '请填写名称、单位；标识以英文字母开头，仅使用字母、数字和下划线。'; return;
    }
    try { state = readState(); } catch { storageError(); return; }
    if (allMetrics().some(metric => metric.id === id)) { $('custom-error').textContent = '这个标识已存在，请直接使用已有指标，或换一个标识。'; return; }
    const metric = { id, name, unit, paired: $('custom-paired').checked, tone: 'teal', mark: '＋' };
    if (!commit(next => next.custom.push(metric))) { $('custom-error').textContent = '无法保存自定义指标，请检查浏览器存储后重试。'; return; }
    $('custom-dialog').close(); openEntry(metric);
  });

  $('export-csv').addEventListener('click', () => {
    try {
      state = readState();
      const blob = new Blob([toCSV(state.records)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = `body_metrics_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      $('data-feedback').textContent = `已生成包含 ${state.records.length} 条记录的 CSV，请保存下载文件。`;
    } catch { storageError(); $('data-feedback').textContent = '导出失败，未生成备份。'; }
  });
  $('import-csv').addEventListener('click', () => $('csv-file').click());
  $('csv-file').addEventListener('change', async () => {
    const file = $('csv-file').files[0];
    if (!file) return;
    $('import-csv').disabled = true;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('文件超过 5 MB，请拆分后导入。');
      const records = parseCSV(await file.text());
      let added = 0, skipped = 0;
      const success = commit(next => {
        const seen = new Set(next.records.map(recordSignature));
        for (const record of records) {
          const signature = recordSignature(record);
          if (seen.has(signature)) { skipped++; continue; }
          next.records.push({ ...record, id: uuid() }); seen.add(signature); added++;
        }
      });
      $('data-feedback').textContent = success ? `已导入 ${added} 条，跳过 ${skipped} 条重复记录。原有记录已保留。` : '导入失败，原有记录未改变。';
    } catch (error) { $('data-feedback').textContent = error.message; }
    finally { $('csv-file').value = ''; $('import-csv').disabled = false; }
  });

  function resizeViewport() {
    const viewport = window.visualViewport;
    document.documentElement.style.setProperty('--viewport-height', (viewport?.height || window.innerHeight) + 'px');
    document.documentElement.style.setProperty('--viewport-top', (viewport?.offsetTop || 0) + 'px');
  }
  window.visualViewport?.addEventListener('resize', resizeViewport);
  window.visualViewport?.addEventListener('scroll', resizeViewport);
  window.addEventListener('resize', resizeViewport);
  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    try { state = readState(); render(); } catch { storageError(); }
  });
  resizeViewport();
  try { state = readState(); } catch { storageError(); }
  render();
}
