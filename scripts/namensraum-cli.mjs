#!/usr/bin/env node
/**
 * Namensraum CLI — 氏名データベース（JSONバックアップ）をターミナルから操作します。
 * 外部依存パッケージ不要（Node.js 標準モジュールのみ）。
 *
 * 使い方:
 *   node scripts/namensraum-cli.mjs add --last 山田 --first 太郎 --last-kana やまだ --first-kana たろう --email yamada@example.com --group "開発部/フロントエンド" --memo "メモ"
 *   node scripts/namensraum-cli.mjs add -i
 *   node scripts/namensraum-cli.mjs list
 *   node scripts/namensraum-cli.mjs groups
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const DEFAULT_FILE = 'namensraum_backup.json';
const ID_REGEX = /^namensraum_[a-z0-9]{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function printHelp() {
  console.log(`Namensraum CLI

使い方:
  node scripts/namensraum-cli.mjs <コマンド> [オプション]

コマンド:
  add       人物レコードを追加します（--last / --first 省略時は対話モード）
  list      登録済みの人物レコードを一覧表示します
  groups    所属グループを階層ツリーで表示します
  help      このヘルプを表示します

共通オプション:
  --file, -f <パス>      対象JSONファイル（既定: ./${DEFAULT_FILE}）
  --json                 結果をJSON形式で出力

add オプション:
  --last <姓>            姓（漢字）
  --first <名>           名（漢字）
  --last-kana <せい>     せい（ふりがな）
  --first-kana <めい>    めい（ふりがな）
  --email <メール>       メールアドレス（任意）
  --group <階層パス>     所属グループ（"/"区切りで階層指定可、複数指定可、未作成なら自動作成）
  --memo <メモ>          メモ
  --id <ID>              IDを直接指定（namensraum_XXXXXXXX）
  --interactive, -i      対話形式で入力

list オプション:
  --search <語句>        氏名・ふりがな・ID・メール・所属・メモで絞り込み
  --group <名前>         指定グループ（下位含む）で絞り込み

例:
  npm run cli -- add --last 佐藤 --first 花子 --last-kana さとう --first-kana はなこ --email hanako@example.com --group "会社/開発部"
  npm run cli -- list --group 開発部
`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {
    file: DEFAULT_FILE,
    groups: [],
    interactive: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      flags.help = true;
    } else if (arg === '--interactive' || arg === '-i') {
      flags.interactive = true;
    } else if (arg === '--json') {
      flags.json = true;
    } else if (arg === '--file' || arg === '-f') {
      flags.file = argv[++i] ?? DEFAULT_FILE;
    } else if (arg === '--last') {
      flags.last = argv[++i] ?? '';
    } else if (arg === '--first') {
      flags.first = argv[++i] ?? '';
    } else if (arg === '--last-kana') {
      flags.lastKana = argv[++i] ?? '';
    } else if (arg === '--first-kana') {
      flags.firstKana = argv[++i] ?? '';
    } else if (arg === '--email') {
      flags.email = argv[++i] ?? '';
    } else if (arg === '--group' || arg === '-g') {
      const val = argv[++i];
      if (val) flags.groups.push(val);
    } else if (arg === '--memo') {
      flags.memo = argv[++i] ?? '';
    } else if (arg === '--id') {
      flags.id = argv[++i] ?? '';
    } else if (arg === '--search' || arg === '-s') {
      flags.search = argv[++i] ?? '';
    } else if (!arg.startsWith('-')) {
      positionals.push(arg);
    } else {
      throw new Error(`不明なオプションです: ${arg}`);
    }
  }

  return { command: positionals[0] ?? 'help', flags };
}

function generateId(existingIds) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const hex = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toLowerCase();
    const candidate = `namensraum_${hex}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  throw new Error('一意なIDの生成に失敗しました');
}

function generateGroupId() {
  return `grp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function loadBackup(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    return {
      abs,
      exists: false,
      payload: {
        app: 'Namensraum',
        version: 1,
        exportedAt: new Date().toISOString(),
        groups: [],
        records: [],
      },
    };
  }
  const raw = fs.readFileSync(abs, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.records)) {
    throw new Error(`${abs} は有効な Namensraum JSON ファイルではありません。`);
  }
  const groups = Array.isArray(parsed.groups)
    ? parsed.groups.map((g) => ({
        ...g,
        parentId: typeof g.parentId === 'string' && g.parentId ? g.parentId : null,
      }))
    : [];
  const records = parsed.records.map((r) => ({
    ...r,
    email: typeof r.email === 'string' ? r.email : '',
    photoDataUrl: r.photoDataUrl ?? null,
    groupIds: Array.isArray(r.groupIds) ? r.groupIds : [],
    memo: typeof r.memo === 'string' ? r.memo : '',
  }));
  return {
    abs,
    exists: true,
    payload: {
      app: 'Namensraum',
      version: 1,
      exportedAt: parsed.exportedAt || new Date().toISOString(),
      groups,
      records,
    },
  };
}

function saveBackup(abs, payload) {
  const next = {
    ...payload,
    app: 'Namensraum',
    version: 1,
    exportedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
}

function ensureGroupPath(groups, pathStr) {
  const parts = pathStr
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  let parentId = null;
  let currentGroup = null;

  for (const part of parts) {
    let found = groups.find(
      (g) => (g.parentId ?? null) === parentId && g.name === part
    );
    if (!found) {
      found = {
        id: generateGroupId(),
        name: part.slice(0, 60),
        parentId,
        createdAt: new Date().toISOString(),
      };
      groups.push(found);
    }
    currentGroup = found;
    parentId = found.id;
  }

  return currentGroup;
}

function buildGroupMap(groups) {
  return new Map(groups.map((g) => [g.id, g]));
}

function getEffectiveGroupIds(directIds, groupMap) {
  const result = new Set();
  for (const id of directIds) {
    let curr = groupMap.get(id);
    const seen = new Set();
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      result.add(curr.id);
      curr = curr.parentId ? groupMap.get(curr.parentId) : null;
    }
  }
  return result;
}

function getGroupPathLabel(groupId, groupMap) {
  const names = [];
  let curr = groupMap.get(groupId);
  const seen = new Set();
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    names.unshift(curr.name);
    curr = curr.parentId ? groupMap.get(curr.parentId) : null;
  }
  return names.join('/');
}

async function promptInteractive(flags) {
  const rl = readline.createInterface({ input, output });
  try {
    const last = flags.last ?? (await rl.question('姓（漢字）: '));
    const first = flags.first ?? (await rl.question('名（漢字）: '));
    const lastKana = flags.lastKana ?? (await rl.question('せい（ふりがな・任意）: '));
    const firstKana = flags.firstKana ?? (await rl.question('めい（ふりがな・任意）: '));
    const email = flags.email ?? (await rl.question('メールアドレス（任意）: '));
    const groupLine =
      flags.groups.length > 0
        ? ''
        : await rl.question('所属（"/"区切りで階層、カンマで複数・任意）: ');
    const memo = flags.memo ?? (await rl.question('メモ（任意）: '));

    const groups = [...flags.groups];
    if (groupLine.trim()) {
      for (const item of groupLine.split(',')) {
        const trimmed = item.trim();
        if (trimmed) groups.push(trimmed);
      }
    }

    return {
      last: last.trim(),
      first: first.trim(),
      lastKana: lastKana.trim(),
      firstKana: firstKana.trim(),
      email: email.trim(),
      groups,
      memo: memo.trim(),
      id: flags.id?.trim() ?? '',
    };
  } finally {
    rl.close();
  }
}

async function cmdAdd(flags) {
  const { abs, payload } = loadBackup(flags.file);

  const shouldPrompt =
    flags.interactive || (!flags.last && !flags.first && input.isTTY);

  const data = shouldPrompt
    ? await promptInteractive(flags)
    : {
        last: (flags.last ?? '').trim(),
        first: (flags.first ?? '').trim(),
        lastKana: (flags.lastKana ?? '').trim(),
        firstKana: (flags.firstKana ?? '').trim(),
        email: (flags.email ?? '').trim(),
        groups: flags.groups,
        memo: (flags.memo ?? '').trim(),
        id: (flags.id ?? '').trim(),
      };

  if (!data.last && !data.first) {
    throw new Error('姓または名のいずれかを指定してください。');
  }
  if (data.email && !EMAIL_REGEX.test(data.email)) {
    throw new Error(`メールアドレスの形式が正しくありません: ${data.email}`);
  }

  const existingIds = new Set(payload.records.map((r) => r.id));
  let recordId;
  if (data.id) {
    const normalized = data.id.toLowerCase().replace(/^\{|\}$/g, '');
    if (!ID_REGEX.test(normalized)) {
      throw new Error(`ID形式が正しくありません（namensraum_XXXXXXXX）: ${data.id}`);
    }
    if (existingIds.has(normalized)) {
      throw new Error(`指定されたIDは既に存在します: ${normalized}`);
    }
    recordId = normalized;
  } else {
    recordId = generateId(existingIds);
  }

  const groupIds = [];
  for (const pathStr of data.groups) {
    const group = ensureGroupPath(payload.groups, pathStr);
    if (group && !groupIds.includes(group.id)) {
      groupIds.push(group.id);
    }
  }

  const now = new Date().toISOString();
  const record = {
    id: recordId,
    lastName: data.last.slice(0, 50),
    firstName: data.first.slice(0, 50),
    lastNameKana: data.lastKana.slice(0, 80),
    firstNameKana: data.firstKana.slice(0, 80),
    email: data.email.slice(0, 254),
    photoDataUrl: null,
    groupIds,
    memo: data.memo.slice(0, 5000),
    createdAt: now,
    updatedAt: now,
  };

  payload.records.push(record);
  saveBackup(abs, payload);

  if (flags.json) {
    console.log(JSON.stringify(record, null, 2));
  } else {
    const groupMap = buildGroupMap(payload.groups);
    const groupLabels = groupIds.map((id) => getGroupPathLabel(id, groupMap)).join(', ');
    console.log(`追加しました: ${record.id}  ${record.lastName} ${record.firstName}`);
    if (record.email) console.log(`  メール: ${record.email}`);
    if (groupLabels) console.log(`  所属:   ${groupLabels}`);
    console.log(`  保存先: ${abs}`);
  }
}

function cmdList(flags) {
  const { payload } = loadBackup(flags.file);
  const groupMap = buildGroupMap(payload.groups);
  const search = (flags.search ?? '').trim().toLowerCase();
  const groupFilter = (flags.groups[0] ?? '').trim().toLowerCase();

  const filtered = payload.records.filter((rec) => {
    const effectiveIds = getEffectiveGroupIds(rec.groupIds, groupMap);
    const effectiveNames = Array.from(effectiveIds).map(
      (id) => groupMap.get(id)?.name ?? ''
    );
    const effectivePaths = Array.from(effectiveIds).map((id) =>
      getGroupPathLabel(id, groupMap)
    );

    if (groupFilter) {
      const hit =
        effectiveNames.some((n) => n.toLowerCase() === groupFilter) ||
        effectivePaths.some((p) => p.toLowerCase().includes(groupFilter));
      if (!hit) return false;
    }

    if (search) {
      const haystack = [
        rec.id,
        rec.lastName,
        rec.firstName,
        `${rec.lastName}${rec.firstName}`,
        rec.lastNameKana,
        rec.firstNameKana,
        rec.email,
        effectiveNames.join(' '),
        rec.memo,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });

  if (flags.json) {
    console.log(JSON.stringify(filtered, null, 2));
    return;
  }

  if (filtered.length === 0) {
    console.log('該当するレコードはありません。');
    return;
  }

  for (const rec of filtered) {
    const name = [rec.lastName, rec.firstName].filter(Boolean).join(' ');
    const emailPart = rec.email ? ` <${rec.email}>` : '';
    const groupsPart = rec.groupIds
      .map((gid) => getGroupPathLabel(gid, groupMap))
      .filter(Boolean)
      .join(' · ');
    console.log(
      `${rec.id}  ${name}${emailPart}${groupsPart ? `  [${groupsPart}]` : ''}`
    );
  }
  console.log(`\n合計: ${filtered.length} 件`);
}

function cmdGroups(flags) {
  const { payload } = loadBackup(flags.file);
  const groupMap = buildGroupMap(payload.groups);
  const counts = new Map();
  for (const rec of payload.records) {
    for (const gid of getEffectiveGroupIds(rec.groupIds, groupMap)) {
      counts.set(gid, (counts.get(gid) ?? 0) + 1);
    }
  }

  if (flags.json) {
    console.log(
      JSON.stringify(
        payload.groups.map((g) => ({
          ...g,
          path: getGroupPathLabel(g.id, groupMap),
          effectiveCount: counts.get(g.id) ?? 0,
        })),
        null,
        2
      )
    );
    return;
  }

  if (payload.groups.length === 0) {
    console.log('グループは登録されていません。');
    return;
  }

  const childrenMap = new Map();
  for (const g of payload.groups) {
    const key = g.parentId && groupMap.has(g.parentId) ? g.parentId : '__root__';
    const arr = childrenMap.get(key) ?? [];
    arr.push(g);
    childrenMap.set(key, arr);
  }

  const visited = new Set();
  const printNode = (node, depth) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const indent = '  '.repeat(depth);
    console.log(`${indent}- ${node.name} (${counts.get(node.id) ?? 0})`);
    for (const child of childrenMap.get(node.id) ?? []) {
      printNode(child, depth + 1);
    }
  };

  for (const root of childrenMap.get('__root__') ?? []) {
    printNode(root, 0);
  }
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || command === 'help') {
    printHelp();
    return;
  }
  if (command === 'add') {
    await cmdAdd(flags);
  } else if (command === 'list') {
    cmdList(flags);
  } else if (command === 'groups') {
    cmdGroups(flags);
  } else {
    throw new Error(`不明なコマンドです: ${command}（help を確認してください）`);
  }
}

main().catch((err) => {
  console.error(`エラー: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
