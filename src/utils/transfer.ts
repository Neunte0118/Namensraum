import type {
  BackupPayload,
  GroupItem,
  ImportMode,
  ImportPreview,
  PersonRecord,
} from '../types/namensraum';
import {
  formatDateTime,
  generateGroupId,
  isValidNamensraumId,
  normalizeNamensraumId,
} from './id';
import {
  buildGroupMap,
  getEffectiveGroupIds,
  getGroupPathLabel,
  getLeafDisplayGroupIds,
  sanitizeGroupHierarchy,
} from './groupTree';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatFilenameTimestamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}${m}${d}_${hh}${mm}`;
}

export function exportAsJson(records: PersonRecord[], groups: GroupItem[]): void {
  const payload: BackupPayload = {
    app: 'Namensraum',
    version: 1,
    exportedAt: new Date().toISOString(),
    groups,
    records,
  };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `namensraum_backup_${formatFilenameTimestamp()}.json`);
}

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\r\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function exportAsCsv(records: PersonRecord[], groups: GroupItem[]): void {
  const groupMap = buildGroupMap(groups);
  const header = [
    'id',
    '姓',
    '名',
    'せい',
    'めい',
    'メールアドレス',
    '所属（階層パス）',
    '所属（上位含むすべて）',
    '作成日',
    '更新日',
    'メモ',
  ];
  const rows = records.map((rec) => {
    const leafPaths = getLeafDisplayGroupIds(rec.groupIds, groupMap)
      .map((gid) => getGroupPathLabel(gid, groupMap, '/'))
      .filter(Boolean)
      .join('; ');
    const effectiveNames = Array.from(getEffectiveGroupIds(rec.groupIds, groupMap))
      .map((gid) => groupMap.get(gid)?.name)
      .filter((name): name is string => Boolean(name))
      .join('; ');
    return [
      rec.id,
      rec.lastName,
      rec.firstName,
      rec.lastNameKana,
      rec.firstNameKana,
      rec.email ?? '',
      leafPaths,
      effectiveNames,
      formatDateTime(rec.createdAt),
      formatDateTime(rec.updatedAt),
      rec.memo,
    ].map(escapeCsvCell);
  });

  // Prepend UTF-8 BOM for proper Japanese rendering in Excel
  const csvContent = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `namensraum_export_${formatFilenameTimestamp()}.csv`);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isSafeDataImageUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  if (
    value.startsWith('data:image/jpeg;base64,') ||
    value.startsWith('data:image/png;base64,') ||
    value.startsWith('data:image/webp;base64,')
  ) {
    return value;
  }
  return null;
}

export function parseImportFile(
  rawText: string,
  currentRecords: PersonRecord[],
  currentGroups: GroupItem[]
): ImportPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSONの形式が正しくありません。Namensraumから出力したファイルを選択してください。');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('インポートデータの構造を読み取れませんでした。');
  }

  const obj = parsed as Record<string, unknown>;
  const rawRecords = Array.isArray(obj.records) ? obj.records : null;
  const rawGroups = Array.isArray(obj.groups) ? obj.groups : [];

  if (!rawRecords) {
    throw new Error('ファイル内に「records」配列が見つかりません。');
  }

  const validGroups: GroupItem[] = [];
  const seenGroupIds = new Set<string>();
  const nowIso = new Date().toISOString();

  for (const item of rawGroups) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Record<string, unknown>;
    const name = asString(g.name).trim();
    if (!name) continue;
    const id = asString(g.id).trim() || generateGroupId();
    if (seenGroupIds.has(id)) continue;
    seenGroupIds.add(id);
    const rawParentId = asString(g.parentId).trim();
    const createdAt = asString(g.createdAt);
    validGroups.push({
      id,
      name: name.slice(0, 60),
      parentId: rawParentId && rawParentId !== id ? rawParentId : null,
      createdAt: createdAt && !Number.isNaN(new Date(createdAt).getTime()) ? createdAt : nowIso,
    });
  }

  const sanitizedGroups = sanitizeGroupHierarchy(validGroups);

  const validRecords: PersonRecord[] = [];
  const seenIds = new Set<string>();
  let skippedInvalidRecords = 0;

  for (const item of rawRecords) {
    if (!item || typeof item !== 'object') {
      skippedInvalidRecords++;
      continue;
    }
    const r = item as Record<string, unknown>;
    const normalizedId = normalizeNamensraumId(asString(r.id));
    if (!isValidNamensraumId(normalizedId) || seenIds.has(normalizedId)) {
      skippedInvalidRecords++;
      continue;
    }

    const lastName = asString(r.lastName).trim();
    const firstName = asString(r.firstName).trim();
    if (!lastName && !firstName) {
      skippedInvalidRecords++;
      continue;
    }

    seenIds.add(normalizedId);

    const createdAtRaw = asString(r.createdAt);
    const createdAt =
      createdAtRaw && !Number.isNaN(new Date(createdAtRaw).getTime()) ? createdAtRaw : nowIso;
    const updatedAtRaw = asString(r.updatedAt);
    const updatedAt =
      updatedAtRaw && !Number.isNaN(new Date(updatedAtRaw).getTime()) ? updatedAtRaw : createdAt;

    const groupIds = Array.isArray(r.groupIds)
      ? Array.from(new Set(r.groupIds.filter((gid): gid is string => typeof gid === 'string' && gid.trim().length > 0)))
      : [];

    validRecords.push({
      id: normalizedId,
      lastName: lastName.slice(0, 50),
      firstName: firstName.slice(0, 50),
      lastNameKana: asString(r.lastNameKana).trim().slice(0, 80),
      firstNameKana: asString(r.firstNameKana).trim().slice(0, 80),
      email: asString(r.email).trim().slice(0, 254),
      photoDataUrl: isSafeDataImageUrl(r.photoDataUrl),
      groupIds,
      memo: asString(r.memo).slice(0, 5000),
      createdAt,
      updatedAt,
    });
  }

  const currentRecordIds = new Set(currentRecords.map((r) => r.id));
  const currentGroupIds = new Set(currentGroups.map((g) => g.id));

  let duplicateRecordsCount = 0;
  let newRecordsCount = 0;
  for (const r of validRecords) {
    if (currentRecordIds.has(r.id)) {
      duplicateRecordsCount++;
    } else {
      newRecordsCount++;
    }
  }

  let existingGroupsCount = 0;
  let newGroupsCount = 0;
  for (const g of sanitizedGroups) {
    if (currentGroupIds.has(g.id)) {
      existingGroupsCount++;
    } else {
      newGroupsCount++;
    }
  }

  return {
    payload: {
      app: 'Namensraum',
      version: 1,
      exportedAt: asString(obj.exportedAt) || nowIso,
      groups: sanitizedGroups,
      records: validRecords,
    },
    newRecordsCount,
    duplicateRecordsCount,
    skippedInvalidRecords,
    newGroupsCount,
    existingGroupsCount,
  };
}

export function applyImport(
  preview: ImportPreview,
  mode: ImportMode,
  currentRecords: PersonRecord[],
  currentGroups: GroupItem[]
): { records: PersonRecord[]; groups: GroupItem[] } {
  const { payload } = preview;

  if (mode === 'replace') {
    const validGroupSet = new Set(payload.groups.map((g) => g.id));
    const cleanedRecords = payload.records.map((r) => ({
      ...r,
      groupIds: r.groupIds.filter((gid) => validGroupSet.has(gid)),
    }));
    return {
      groups: payload.groups,
      records: cleanedRecords,
    };
  }

  // Merge groups by ID (keep existing order, append new; overwrite name if merge-overwrite)
  const groupMap = new Map<string, GroupItem>(currentGroups.map((g) => [g.id, g]));
  for (const g of payload.groups) {
    if (!groupMap.has(g.id) || mode === 'merge-overwrite') {
      groupMap.set(g.id, g);
    }
  }
  const mergedGroups = sanitizeGroupHierarchy(
    Array.from(groupMap.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  );
  const validGroupSet = new Set(mergedGroups.map((g) => g.id));

  // Merge records by ID
  const recordMap = new Map<string, PersonRecord>(currentRecords.map((r) => [r.id, r]));
  for (const r of payload.records) {
    const normalized: PersonRecord = {
      ...r,
      groupIds: r.groupIds.filter((gid) => validGroupSet.has(gid)),
    };
    if (!recordMap.has(r.id) || mode === 'merge-overwrite') {
      recordMap.set(r.id, normalized);
    }
  }

  return {
    groups: mergedGroups,
    records: Array.from(recordMap.values()),
  };
}
