import { useEffect, useMemo, useState } from 'react';
import {
  Replace,
  Undo2,
  Copy,
  Check,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { PersonRecord } from '../types/namensraum';
import { toFullDisplayName } from '../utils/id';
import {
  applyNameReplacements,
  findNameMatches,
  formatReplacementId,
  resolveMatchId,
  type MatchKind,
  type ReplaceOptions,
} from '../utils/nameReplacer';

interface TextEditorViewProps {
  records: PersonRecord[];
  onNotify: (text: string, tone?: 'default' | 'error') => void;
  onOpenCreatePerson: () => void;
}

const DRAFT_KEY = 'namensraum-editor-draft';

const KIND_LABELS: Record<MatchKind, string> = {
  full: 'フルネーム',
  last: '姓',
  first: '名',
  kana: 'ふりがな',
};

export function TextEditorView({
  records,
  onNotify,
  onOpenCreatePerson,
}: TextEditorViewProps) {
  const [text, setText] = useState<string>(() => {
    try {
      return localStorage.getItem(DRAFT_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [previewMode, setPreviewMode] = useState<'diff' | 'result'>('diff');
  const [options, setOptions] = useState<ReplaceOptions>({
    includeFullName: true,
    includeLastName: true,
    includeFirstName: true,
    includeKana: false,
    wrapBraces: false,
  });
  // Map of occurrence key (`start:end`) -> chosen person ID (or '' to skip)
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  // Persist editor draft locally
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, text);
    } catch {
      // ignore storage errors
    }
  }, [text]);

  const matches = useMemo(
    () => findNameMatches(text, records, options),
    [text, records, options]
  );

  // Reset per-occurrence manual selections when text or options change
  useEffect(() => {
    setSelections({});
  }, [text, options.includeFullName, options.includeLastName, options.includeFirstName, options.includeKana]);

  const ambiguousMatches = useMemo(
    () => matches.filter((m) => m.candidates.length > 1),
    [matches]
  );

  const previewSummary = useMemo(
    () => applyNameReplacements(text, matches, selections, options.wrapBraces),
    [text, matches, selections, options.wrapBraces]
  );

  const uniqueMatchedMap = useMemo(() => {
    const map = new Map<
      string,
      { matchedText: string; kind: MatchKind; targetId: string | null; count: number; ambiguous: boolean }
    >();
    for (const m of matches) {
      const targetId = resolveMatchId(m, selections);
      const bucketKey = `${m.matchedText}|${targetId ?? 'ambiguous'}`;
      const existing = map.get(bucketKey);
      if (existing) {
        existing.count++;
      } else {
        map.set(bucketKey, {
          matchedText: m.matchedText,
          kind: m.kind,
          targetId,
          count: 1,
          ambiguous: m.candidates.length > 1 && !targetId,
        });
      }
    }
    return Array.from(map.values());
  }, [matches, selections]);

  const handleApplyReplace = () => {
    if (previewSummary.replacedCount === 0) return;
    setUndoStack((prev) => [...prev.slice(-19), text]);
    setText(previewSummary.result);
    setSelections({});
    if (previewSummary.skippedAmbiguousCount > 0) {
      onNotify(
        `${previewSummary.replacedCount}件を置換しました（重複候補 ${previewSummary.skippedAmbiguousCount}件は保持）`
      );
    } else {
      onNotify(`${previewSummary.replacedCount}件の氏名をIDに置換しました`);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setText(previous);
    onNotify('置換前の文章に戻しました');
  };

  const handleCopy = async (content: string) => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      const el = document.createElement('textarea');
      el.value = content;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    onNotify('テキストをコピーしました');
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleClear = () => {
    if (!text) return;
    setUndoStack((prev) => [...prev.slice(-19), text]);
    setText('');
    setSelections({});
  };

  const lineCount = text ? text.split('\n').length : 0;

  const renderDiffNodes = () => {
    if (!text) {
      return (
        <p className="text-[13.5px] text-[#9A94A8] dark:text-[#666078] select-none">
          左側のエディタに文章を入力すると、検出された氏名と置換先のIDがここに表示されます。
        </p>
      );
    }

    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    for (const m of matches) {
      if (m.start > cursor) {
        nodes.push(
          <span key={`t-${cursor}`}>{text.slice(cursor, m.start)}</span>
        );
      }

      const chosenId = resolveMatchId(m, selections);
      if (chosenId) {
        const displayId = formatReplacementId(chosenId, options.wrapBraces);
        nodes.push(
          <mark
            key={m.key}
            title={`${KIND_LABELS[m.kind]}一致 → ${displayId}`}
            className="rounded px-1 py-0.5 bg-[#705E97]/16 dark:bg-[#705E97]/32 text-[#3F3160] dark:text-[#EAE3FA] font-normal"
          >
            <span className="line-through opacity-55 mr-1">{m.matchedText}</span>
            <code className="font-mono text-[12px] font-medium text-[#54427A] dark:text-[#D5C9F0]">
              {displayId}
            </code>
          </mark>
        );
      } else {
        nodes.push(
          <mark
            key={m.key}
            title="複数の人物が該当するため、下の候補欄から選択してください"
            className="rounded px-1 py-0.5 bg-[#D4943A]/18 dark:bg-[#D4943A]/28 text-[#7C5013] dark:text-[#F0CA8E] font-medium"
          >
            {m.matchedText}
          </mark>
        );
      }

      cursor = m.end;
    }

    if (cursor < text.length) {
      nodes.push(<span key={`t-end`}>{text.slice(cursor)}</span>);
    }

    return nodes;
  };

  return (
    <div className="space-y-5">
      {/* Options & Actions Toolbar */}
      <div className="rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          {(
            [
              { key: 'includeFullName', label: 'フルネーム' },
              { key: 'includeLastName', label: '姓（氏）のみ' },
              { key: 'includeFirstName', label: '名のみ' },
              { key: 'includeKana', label: 'ふりがなも含める' },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="inline-flex items-center gap-2 text-[13px] text-[#3C3847] dark:text-[#CFC9DE] cursor-pointer select-none whitespace-nowrap"
            >
              <input
                type="checkbox"
                checked={options[item.key]}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, [item.key]: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-[#705E97] cursor-pointer"
              />
              <span>{item.label}</span>
            </label>
          ))}

          <select
            value={options.wrapBraces ? 'braces' : 'plain'}
            onChange={(e) =>
              setOptions((prev) => ({
                ...prev,
                wrapBraces: e.target.value === 'braces',
              }))
            }
            aria-label="出力ID形式"
            className="px-2.5 py-1.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-[#FAF9FC] dark:bg-[#131218] font-mono text-[12px] text-[#3C3847] dark:text-[#CFC9DE] focus:border-[#705E97] focus:outline-none cursor-pointer"
          >
            <option value="plain">namensraum_xxxxxxxx</option>
            <option value="braces">{'{namensraum_xxxxxxxx}'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DBD7E5] dark:border-[#332E40] bg-white dark:bg-[#1E1B26] hover:bg-[#F4F2F8] dark:hover:bg-[#272331] text-[12.5px] font-medium text-[#4D4858] dark:text-[#CFC9DE] transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>元に戻す</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleApplyReplace}
            disabled={previewSummary.replacedCount === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[12.5px] font-medium transition-colors whitespace-nowrap"
          >
            <Replace className="w-3.5 h-3.5" />
            <span>IDに一括置換（{previewSummary.replacedCount}）</span>
          </button>
        </div>
      </div>

      {records.length === 0 && (
        <div className="rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#5C5768] dark:text-[#A8A2B8]">
          <span>
            まだ人物が登録されていないため、置換対象の氏名が検出されません。
          </span>
          <button
            type="button"
            onClick={onOpenCreatePerson}
            className="px-3.5 py-1.5 rounded-lg bg-[#EFEBF5] dark:bg-[#262133] hover:bg-[#E4DDEE] dark:hover:bg-[#312B42] text-[#59487E] dark:text-[#C8BBE6] text-xs font-medium whitespace-nowrap transition-colors"
          >
            人物を登録する
          </button>
        </div>
      )}

      {/* Main Split Editor / Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Left: Input Editor */}
        <section className="flex flex-col rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] overflow-hidden min-h-[380px]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#ECE9F2] dark:border-[#24212E]">
            <h2 className="text-[13px] font-semibold text-[#2E2A38] dark:text-[#EAE6F3]">
              テキスト入力
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopy(text)}
                disabled={!text}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium text-[#5C5768] dark:text-[#ABA5BB] hover:bg-[#F3F1F7] dark:hover:bg-[#24212D] disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#705E97] dark:text-[#B5A5D6]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>コピー</span>
              </button>
              <button
                type="button"
                onClick={handleClear}
                disabled={!text}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] text-[#6B6678] dark:text-[#9892A8] hover:text-[#A64242] dark:hover:text-[#E58A8A] hover:bg-[#F9EDED] dark:hover:bg-[#2E1B1D] disabled:opacity-40 transition-colors"
                title="クリア"
                aria-label="クリア"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="議事録やメモをここに入力・貼り付けしてください。&#10;例：明日の会議には山田太郎さんと、佐藤さん、花子さんが参加します。"
            className="flex-1 w-full p-4 bg-transparent text-[14px] leading-[1.85] text-[#1D1B22] dark:text-[#F0EEF5] placeholder:text-[#A29CB0] dark:placeholder:text-[#5F596E] focus:outline-none resize-none min-h-[300px]"
            aria-label="置換対象の文章"
          />

          <div className="px-4 py-2.5 border-t border-[#ECE9F2] dark:border-[#24212E] flex items-center justify-between text-[11.5px] font-mono tabular-nums text-[#7E788C] dark:text-[#8E889F]">
            <span>
              {text.length} 文字 · {lineCount} 行
            </span>
            <span>検出 {matches.length} 件</span>
          </div>
        </section>

        {/* Right: Preview */}
        <section className="flex flex-col rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] overflow-hidden min-h-[380px]">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#ECE9F2] dark:border-[#24212E]">
            <div className="inline-flex p-0.5 rounded-lg bg-[#F1EFF5] dark:bg-[#121118]">
              <button
                type="button"
                onClick={() => setPreviewMode('diff')}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors whitespace-nowrap ${
                  previewMode === 'diff'
                    ? 'bg-white dark:bg-[#25222E] text-[#1D1B22] dark:text-[#F2F0F7] shadow-sm'
                    : 'text-[#6B6678] dark:text-[#9892A8]'
                }`}
              >
                差分ハイライト
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('result')}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors whitespace-nowrap ${
                  previewMode === 'result'
                    ? 'bg-white dark:bg-[#25222E] text-[#1D1B22] dark:text-[#F2F0F7] shadow-sm'
                    : 'text-[#6B6678] dark:text-[#9892A8]'
                }`}
              >
                置換後プレビュー
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy(previewSummary.result)}
              disabled={!text}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium text-[#59487E] dark:text-[#C8BBE6] hover:bg-[#EFEBF5] dark:hover:bg-[#262133] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>置換後をコピー</span>
            </button>
          </div>

          <div className="flex-1 p-4 text-[14px] leading-[1.85] text-[#1D1B22] dark:text-[#F0EEF5] whitespace-pre-wrap break-words overflow-y-auto min-h-[300px]">
            {previewMode === 'diff' ? (
              renderDiffNodes()
            ) : text ? (
              previewSummary.result
            ) : (
              <p className="text-[13.5px] text-[#9A94A8] dark:text-[#666078] select-none">
                IDに置き換えられた後の文章がここに表示されます。
              </p>
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-[#ECE9F2] dark:border-[#24212E] flex items-center justify-between text-[11.5px] font-mono tabular-nums text-[#7E788C] dark:text-[#8E889F]">
            <span>置換対象 {previewSummary.replacedCount} 件</span>
            {ambiguousMatches.length > 0 && (
              <span className="text-[#9E681E] dark:text-[#E8BC78]">
                要確認 {ambiguousMatches.length} 件
              </span>
            )}
          </div>
        </section>
      </div>

      {/* Ambiguous Matches Resolver */}
      {ambiguousMatches.length > 0 && (
        <section className="rounded-xl border border-[#E6D0AC] dark:border-[#5D4826] bg-[#FCF7EE] dark:bg-[#221B11] p-4 space-y-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#7A5116] dark:text-[#EFC989]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>複数の人物に一致する氏名があります（対象を選択してください）</span>
          </div>
          <div className="divide-y divide-[#EFE0C5] dark:divide-[#3A2E1B]">
            {ambiguousMatches.map((m) => {
              const ctxStart = Math.max(0, m.start - 10);
              const ctxEnd = Math.min(text.length, m.end + 10);
              const before = text.slice(ctxStart, m.start).replace(/\n/g, ' ');
              const after = text.slice(m.end, ctxEnd).replace(/\n/g, ' ');
              const currentValue = selections[m.key] ?? '';

              return (
                <div
                  key={m.key}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="text-[12.5px] text-[#5C4725] dark:text-[#D5BC94] min-w-0 truncate">
                    <span className="opacity-65">{ctxStart > 0 ? '…' : ''}{before}</span>
                    <span className="font-semibold underline decoration-[#C58A2F] px-0.5 text-[#3D2B0E] dark:text-[#FCE3B4]">
                      {m.matchedText}
                    </span>
                    <span className="opacity-65">{after}{ctxEnd < text.length ? '…' : ''}</span>
                  </div>
                  <select
                    value={currentValue}
                    onChange={(e) =>
                      setSelections((prev) => ({ ...prev, [m.key]: e.target.value }))
                    }
                    aria-label={`${m.matchedText} の置換対象`}
                    className="sm:w-64 px-2.5 py-1.5 rounded-lg border border-[#D8C097] dark:border-[#624E2D] bg-white dark:bg-[#19150E] text-[12.5px] text-[#1D1B22] dark:text-[#F2F0F7] focus:border-[#705E97] focus:outline-none shrink-0"
                  >
                    <option value="">置換しない（そのまま残す）</option>
                    {m.candidates.map((cand) => (
                      <option key={cand.id} value={cand.id}>
                        {toFullDisplayName(cand.lastName, cand.firstName)}（{cand.id}）
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Compact Matched Summary */}
      {uniqueMatchedMap.length > 0 && (
        <section className="rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] px-5 py-4 space-y-2.5">
          <h3 className="text-[12.5px] font-semibold text-[#3C3847] dark:text-[#CFC9DE]">
            検出された氏名と置換先
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-2 text-[12.5px]">
            {uniqueMatchedMap.map((entry) => (
              <div
                key={`${entry.matchedText}|${entry.targetId ?? 'amb'}`}
                className="flex items-center justify-between gap-2 py-1 border-b border-[#F2EFF7] dark:border-[#221F2B] min-w-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-medium text-[#1D1B22] dark:text-[#F0EEF5] truncate">
                    {entry.matchedText}
                  </span>
                  <span className="text-[11px] text-[#857F94] dark:text-[#7E7890] shrink-0">
                    {KIND_LABELS[entry.kind]} · {entry.count}
                  </span>
                </div>
                {entry.targetId ? (
                  <code className="font-mono text-[11.5px] text-[#4B3B6E] dark:text-[#C5B7E3] tabular-nums shrink-0">
                    {formatReplacementId(entry.targetId, options.wrapBraces)}
                  </code>
                ) : (
                  <span className="text-[11.5px] text-[#9E681E] dark:text-[#E8BC78] shrink-0">
                    候補未選択
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
