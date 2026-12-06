import {workbook} from './xlsx.mjs';

const periodLength = 1911;
const firstYear = 2000;
const lastYear = 2200;
const lifecycleStatus = {
  active: '進行中',
  closed: '已結案',
  removed: '已移除・保留歷史',
  historical: '歷史案件',
};

export function parseAnnualYear(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{2,4}$/.test(text)) return null;
  const number = Number(text);
  const year = number < 1000 ? number + periodLength : number;
  return year >= firstYear && year <= lastYear ? year : null;
}

export function annualYearLabel(year) {
  return `${year - periodLength} 年度（${year}）`;
}

export function projectYearStatus(project) {
  return lifecycleStatus[project.year_state] || (project.active === false ? '歷史案件' : '年度狀態待核對');
}

const validMinutes = value => Number.isSafeInteger(value) && value >= 0;

function sumMinutes(current, increment) {
  return validMinutes(increment) ? (current ?? 0) + increment : current;
}

// Each basis stays independently queryable. Imported work already in a monthly
// snapshot is part of that snapshot, not an additional source balance.
export function annualProjectRows(projects, live, report) {
  const rows = new Map();
  function get(id, fallback = {}) {
    if (!id) return null;
    if (!rows.has(id)) {
      rows.set(id, {
        id, code: fallback.legacy_code || '', name: fallback.name || '既有專案',
        status: projectYearStatus(fallback), start: fallback.started_on || '', end: fallback.closed_on || '',
        liveMinutes: null, liveEntries: 0, missing: 0, approvedMinutes: null, legacyMinutes: null,
        overlapping: 0, historicalMinutes: null, historicalEffectiveMinutes: null, historicalVersion: '', sourceNames: [],
      });
    }
    return rows.get(id);
  }
  for (const project of projects) {
    const row = get(project.project_id, project);
    if (row && project.historical_basis === 'original-source') {
      if (validMinutes(project.historical_minutes)) row.historicalMinutes = project.historical_minutes;
      row.sourceNames = Array.isArray(project.historical_source_names)
        ? project.historical_source_names.filter(name => typeof name === 'string') : [];
      if (validMinutes(project.historical_effective_minutes)) {
        row.historicalEffectiveMinutes = project.historical_effective_minutes;
      }
      if (typeof project.historical_version === 'string' || Number.isSafeInteger(project.historical_version)) {
        row.historicalVersion = String(project.historical_version);
      }
    }
  }
  if (Array.isArray(live?.rows)) {
    for (const entry of live.rows) {
      const row = get(entry.projectId, {name: entry.projectName});
      if (!row) continue;
      row.liveMinutes = sumMinutes(row.liveMinutes, entry.actualMinutes);
      row.missing += validMinutes(entry.missing) ? entry.missing : 0;
      row.liveEntries += validMinutes(entry.entryCount) ? entry.entryCount : 1;
    }
  }
  for (const approval of report?.rows || []) {
    const row = get(approval.entry.project_id, {name: approval.projectName, legacy_code: approval.legacyCode});
    if (!row) continue;
    if (!row.code && approval.legacyCode) row.code = approval.legacyCode;
    row.approvedMinutes = sumMinutes(row.approvedMinutes, approval.entry.actual_minutes);
  }
  for (const balance of report?.balances || []) {
    const row = get(balance.projectId, {name: balance.projectName, legacy_code: balance.legacyCode});
    if (!row) continue;
    if (!row.code && balance.legacyCode) row.code = balance.legacyCode;
    if (balance.overlap) row.overlapping++;
    else row.legacyMinutes = sumMinutes(row.legacyMinutes, balance.minutes);
  }
  return [...rows.values()].sort((a, b) => a.code.localeCompare(b.code, 'zh-TW', {numeric: true})
    || a.name.localeCompare(b.name, 'zh-TW') || a.id.localeCompare(b.id));
}

export function annualProjectData(rows, {liveAvailable, queried = true}) {
  function actual(row) {
    if (!queried) return '尚未查詢';
    if (!liveAvailable) return '無即時來源';
    if (row.liveMinutes !== null) return row.liveMinutes / 60;
    if (row.missing) return '待補實際';
    return row.liveEntries ? '無可計入的實際' : '尚無填報';
  }
  function result(minutes) {
    if (!queried) return '尚未查詢';
    return minutes === null ? '—' : minutes / 60;
  }
  return {
    headings: ['案號', '專案名稱', '年度狀態', '即時實際（h）', '核定實際（h）', '已採用舊結算（h）', '原始年度來源（h）', '歷史更正後（h）', '待補筆數', '重疊待核對'],
    rows: rows.map(row => [
      row.code || '—', row.name, row.status, actual(row), result(row.approvedMinutes),
      result(row.legacyMinutes), row.historicalMinutes === null ? '—' : row.historicalMinutes / 60,
      row.historicalEffectiveMinutes === null ? '—' : row.historicalEffectiveMinutes / 60,
      queried && liveAvailable ? row.missing : '—', queried ? row.overlapping : '—',
    ]),
  };
}

export function annualProjectWorkbook(rows, criteria, coverage) {
  const data = annualProjectData(rows, coverage);
  const sources = rows.filter(row => row.sourceNames.length).map(row => [
    row.code, row.name, row.sourceNames.join('、'), row.historicalVersion || '—',
  ]);
  return workbook([
    ['年度專案總表', [data.headings, ...data.rows]],
    ['資料依據', [
      ['項目', '說明'],
      ['年度', annualYearLabel(criteria.year)],
      ['查閱範圍', criteria.scope],
      ['指定專案', criteria.projectId || '全部授權案件'],
      ['名冊涵蓋', coverage.rosterAvailable ? '年度案件名冊與已授權來源' : '僅列本年度至少有一筆來源的專案'],
      ['即時實際', coverage.liveAvailable ? '工作日期在本年度的已填實際；含可能已核定的紀錄' : '無即時來源'],
      ['核定實際', '有效月結快照'],
      ['已採用舊結算', '獨立的已匯入結算；仍重疊的項目另列待核對'],
      ['原始年度來源', '已建立對應的原始年度來源，保留原表口徑'],
      ['歷史更正後', '套用指定原始來源的已確認更正版本；和原始年度來源分開呈現'],
      ['加總規則', '各工時欄代表不同來源，請依所需口徑使用單一欄位。'],
    ]],
    ['歷史來源對照', [['案號', '專案名稱', '來源名稱', '更正版本'], ...sources]],
  ]);
}
