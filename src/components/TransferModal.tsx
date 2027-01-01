import { useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  FileJson,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  Terminal,
  Copy,
  Check,
} from 'lucide-react';
import type {
  GroupItem,
  ImportMode,
  ImportPreview,
  PersonRecord,
} from '../types/namensraum';
import { exportAsCsv, exportAsJson, parseImportFile } from '../utils/transfer';

interface TransferModalProps {
  initialTab?: 'export' | 'import';
  records: PersonRecord[];
  groups: GroupItem[];
  onImportConfirm: (preview: ImportPreview, mode: ImportMode) => void;
  onExportDone: (label: string) => void;
  onClose: () => void;
}

export function TransferModal({
  initialTab = 'export',
  records,
  groups,
  onImportConfirm,
  onExportDone,
  onClose,
}: TransferModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'export' | 'import'>(initialTab);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge-skip');
  const [showCliHelp, setShowCliHelp] = useState(false);
  const [cliCopied, setCliCopied] = useState(false);

  const cliExample =
    'npm run cli -- add --last 山田 --first 太郎 --last-kana やまだ --first-kana たろう --email yamada@example.com --group "開発部/フロントエンド"';

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliExample);
    } catch {
      const el = document.createElement('textarea');
      el.value = cliExample;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCliCopied(true);
    setTimeout(() => setCliCopied(false), 1800);
  };

  const processFile = async (file: File) => {
    setImportError(null);
    setPreview(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const result = parseImportFile(text, records, groups);
      setPreview(result);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'ファイルの読み込みに失敗しました。'
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleExportJson = () => {
    exportAsJson(records, groups);
    onExportDone('JSONバックアップを出力しました');
  };

  const handleExportCsv = () => {
    exportAsCsv(records, groups);
    onExportDone('CSVファイルを出力しました');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E4E1EB] dark:border-[#2C2836] bg-white dark:bg-[#191720] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECE9F2] dark:border-[#262330]">
          <h3 id="transfer-title" className="text-[15px] font-semibold text-[#1D1B22] dark:text-[#F2F0F7]">
            インポート / エクスポート
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B6678] dark:text-[#9892A8] hover:text-[#1D1B22] dark:hover:text-white hover:bg-[#F3F1F7] dark:hover:bg-[#24212D] transition-colors"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="px-5 pt-4">
          <div className="inline-flex p-1 rounded-lg bg-[#F1EFF5] dark:bg-[#131218] w-full">
            <button
              type="button"
              onClick={() => setTab('export')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'export'
                  ? 'bg-white dark:bg-[#25222E] text-[#1D1B22] dark:text-[#F2F0F7] shadow-sm'
                  : 'text-[#6B6678] dark:text-[#9892A8] hover:text-[#1D1B22] dark:hover:text-white'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>エクスポート</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'import'
                  ? 'bg-white dark:bg-[#25222E] text-[#1D1B22] dark:text-[#F2F0F7] shadow-sm'
                  : 'text-[#6B6678] dark:text-[#9892A8] hover:text-[#1D1B22] dark:hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>インポート</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5">
          {tab === 'export' ? (
            <div className="space-y-4">
              <p className="text-[12.5px] text-[#6B6678] dark:text-[#9892A8]">
                現在の登録データ：<span className="font-mono tabular-nums font-medium text-[#1D1B22] dark:text-[#ECEAF2]">{records.length}</span> 件の人物 ·{' '}
                <span className="font-mono tabular-nums font-medium text-[#1D1B22] dark:text-[#ECEAF2]">{groups.length}</span> 件のグループ
              </p>

              <div className="space-y-3">
                <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-[#E6E2EE] dark:border-[#2C2836] bg-[#FAF9FC] dark:bg-[#141319]">
                  <div className="flex items-start gap-3 min-w-0">
                    <FileJson className="w-5 h-5 text-[#705E97] dark:text-[#B5A5D6] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-[#1D1B22] dark:text-[#F2F0F7]">
                        JSONバックアップ
                      </p>
                      <p className="text-[12px] text-[#6B6678] dark:text-[#9892A8] mt-0.5 leading-relaxed">
                        顔写真・所属グループ・メモ・IDをすべて含む完全バックアップ。別端末への移行や復元に使えます。
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="px-3.5 py-2 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    ダウンロード
                  </button>
                </div>

                <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-[#E6E2EE] dark:border-[#2C2836] bg-[#FAF9FC] dark:bg-[#141319]">
                  <div className="flex items-start gap-3 min-w-0">
                    <FileSpreadsheet className="w-5 h-5 text-[#5D576B] dark:text-[#A9A2B8] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-[#1D1B22] dark:text-[#F2F0F7]">
                        CSVファイル（Excel対応）
                      </p>
                      <p className="text-[12px] text-[#6B6678] dark:text-[#9892A8] mt-0.5 leading-relaxed">
                        一覧表や印刷用のテキストデータ（UTF-8 BOM付）。顔写真データは含まれません。
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-3.5 py-2 rounded-lg border border-[#D4CFE0] dark:border-[#393446] bg-white dark:bg-[#211E2A] hover:bg-[#F3F1F7] dark:hover:bg-[#2B2736] text-[#1D1B22] dark:text-[#F2F0F7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    ダウンロード
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border border-dashed px-5 py-7 text-center cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-[#705E97] bg-[#705E97]/8'
                    : 'border-[#CFC9DC] dark:border-[#3A3548] hover:border-[#705E97] bg-[#FAF9FC] dark:bg-[#141319]'
                }`}
              >
                <Upload className="w-5 h-5 mx-auto text-[#705E97] dark:text-[#B5A5D6] mb-2" />
                <p className="text-[13px] font-medium text-[#1D1B22] dark:text-[#F2F0F7]">
                  {fileName ? fileName : 'JSONバックアップファイルを選択またはドロップ'}
                </p>
                <p className="text-[11.5px] text-[#7D788A] dark:text-[#8E889F] mt-1">
                  Namensraum形式の .json ファイルに対応
                </p>
              </div>

              {importError && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg border border-[#E6C3C3] dark:border-[#5C3131] bg-[#FCF4F4] dark:bg-[#29191B] text-[12.5px] text-[#9E3B3B] dark:text-[#EDA3A3]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {preview && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg border border-[#DDD9E6] dark:border-[#2E2A3A] bg-[#F8F7FB] dark:bg-[#141319] space-y-1.5 text-[12.5px]">
                    <div className="flex items-center gap-1.5 font-medium text-[#4B3B6E] dark:text-[#C8BBE6]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>読み込み内容を確認しました</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1 text-[#555061] dark:text-[#B4AEC2] tabular-nums">
                      <span>新規レコード：{preview.newRecordsCount} 件</span>
                      <span>重複ID：{preview.duplicateRecordsCount} 件</span>
                      <span>新規グループ：{preview.newGroupsCount} 件</span>
                      <span>既存グループ：{preview.existingGroupsCount} 件</span>
                    </div>
                    {preview.skippedInvalidRecords > 0 && (
                      <p className="text-[11.5px] text-[#8C5A2B] dark:text-[#DFB384] pt-1">
                        ※ 形式不正のため {preview.skippedInvalidRecords} 件をスキップしました
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[12px] font-medium text-[#555061] dark:text-[#B4AEC2]">
                      取り込み方法
                    </p>
                    {(
                      [
                        {
                          value: 'merge-skip',
                          title: '追加のみ（重複IDはスキップ）',
                          desc: '既存データを保持したまま、新しいIDのみ追加します。',
                        },
                        {
                          value: 'merge-overwrite',
                          title: '統合（重複IDは上書き）',
                          desc: '同じIDがある場合は、ファイルの内容で更新します。',
                        },
                        {
                          value: 'replace',
                          title: 'すべて置き換え',
                          desc: '現在の全データを消去し、ファイルの内容に復元します。',
                        },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.value}
                        className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                          importMode === opt.value
                            ? 'border-[#705E97] bg-[#705E97]/8 dark:bg-[#705E97]/18'
                            : 'border-[#E5E1ED] dark:border-[#2C2836] hover:border-[#C7BFD6] dark:hover:border-[#3F3A4D]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="importMode"
                          value={opt.value}
                          checked={importMode === opt.value}
                          onChange={() => setImportMode(opt.value)}
                          className="mt-0.5 accent-[#705E97]"
                        />
                        <div>
                          <div className="text-[12.5px] font-medium text-[#1D1B22] dark:text-[#F2F0F7]">
                            {opt.title}
                          </div>
                          <div className="text-[11.5px] text-[#6B6678] dark:text-[#9892A8]">
                            {opt.desc}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-lg text-xs font-medium text-[#555061] dark:text-[#BDB7CC] hover:bg-[#EFEBF5] dark:hover:bg-[#24212D] transition-colors"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={() => onImportConfirm(preview, importMode)}
                      className={`px-4 py-2 rounded-lg text-xs font-medium text-white transition-colors ${
                        importMode === 'replace'
                          ? 'bg-[#A64242] hover:bg-[#8E3636]'
                          : 'bg-[#705E97] hover:bg-[#5F4E84]'
                      }`}
                    >
                      インポートを実行
                    </button>
                  </div>
                </div>
              )}
              {!preview && (
                <div className="pt-1 border-t border-[#ECE9F2] dark:border-[#262330]">
                  <button
                    type="button"
                    onClick={() => setShowCliHelp((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#6B6678] dark:text-[#9892A8] hover:text-[#59487E] dark:hover:text-[#C5B7E3] transition-colors"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>CLIからJSONに追加する手順</span>
                  </button>
                  {showCliHelp && (
                    <div className="mt-2.5 p-3 rounded-lg border border-[#E4E1EB] dark:border-[#2C2836] bg-[#FAF9FC] dark:bg-[#131218] space-y-2">
                      <p className="text-[11.5px] leading-relaxed text-[#6B6678] dark:text-[#9892A8]">
                        リポジトリの CLI で <code className="font-mono">namensraum_backup.json</code> にレコードを追加し、この画面から取り込めます（<code className="font-mono">/</code> 区切りで階層グループも自動作成されます）。
                      </p>
                      <div className="flex items-start gap-2 p-2 rounded bg-[#F1EFF6] dark:bg-[#1C1A24]">
                        <code className="flex-1 min-w-0 font-mono text-[11px] text-[#3C3352] dark:text-[#D9D0ED] break-all">
                          {cliExample}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyCli()}
                          className="p-1 rounded text-[#6B6678] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] shrink-0"
                          title="コマンドをコピー"
                          aria-label="コマンドをコピー"
                        >
                          {cliCopied ? (
                            <Check className="w-3.5 h-3.5 text-[#705E97] dark:text-[#B5A5D6]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
