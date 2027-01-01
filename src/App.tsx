import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  LayoutList,
  LayoutGrid,
  Copy,
  Check,
  Menu,
  Upload,
  X,
  ArrowUpDown,
} from 'lucide-react';
import type {
  FilterKey,
  GroupItem,
  ImportMode,
  ImportPreview,
  PersonRecord,
  SortOption,
  ViewMode,
} from './types/namensraum';
import {
  deleteGroupAndUnlink,
  deleteRecord,
  loadAllData,
  replaceAllData,
  saveGroup,
  saveRecord,
} from './utils/db';
import {
  formatDateShort,
  generateGroupId,
  toFullDisplayName,
  toFullKana,
} from './utils/id';
import { applyImport } from './utils/transfer';
import {
  buildChildrenMap,
  buildGroupMap,
  getEffectiveGroupIds,
  getGroupPath,
  getGroupPathLabel,
  getLeafDisplayGroupIds,
  wouldCreateCycle,
} from './utils/groupTree';
import { Sidebar } from './components/Sidebar';
import { PersonAvatar } from './components/PersonAvatar';
import { PersonDrawer } from './components/PersonDrawer';
import { TransferModal } from './components/TransferModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Toast, type ToastMessage } from './components/Toast';
import { OfflineIndicator } from './components/OfflineIndicator';
import { TextEditorView } from './components/TextEditorView';

type PendingConfirm =
  | { kind: 'delete-record'; record: PersonRecord }
  | { kind: 'delete-group'; group: GroupItem; affectedCount: number; childCount: number }
  | { kind: 'replace-import'; preview: ImportPreview };

const THEME_KEY = 'namensraum-theme';
const VIEW_KEY = 'namensraum-view';

export default function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [records, setRecords] = useState<PersonRecord[]>([]);
  const [groups, setGroups] = useState<GroupItem[]>([]);

  const [activeSection, setActiveSection] = useState<'directory' | 'editor'>('directory');
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('createdDesc');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      return saved === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [drawerState, setDrawerState] = useState<
    | { open: false }
    | { open: true; mode: 'create'; record: null }
    | { open: true; mode: 'edit'; record: PersonRecord }
  >({ open: false });
  const [transferModal, setTransferModal] = useState<{
    open: boolean;
    tab: 'export' | 'import';
  }>({ open: false, tab: 'export' });
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((text: string, tone: 'default' | 'error' = 'default') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Load initial data from IndexedDB
  useEffect(() => {
    let active = true;
    loadAllData()
      .then((data) => {
        if (!active) return;
        setRecords(data.records);
        setGroups(data.groups);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setStorageError(
          err instanceof Error
            ? err.message
            : 'ブラウザのデータベースを読み込めませんでした。'
        );
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keyboard shortcut: "/" to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (drawerState.open || transferModal.open || pendingConfirm) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerState.open, transferModal.open, pendingConfirm]);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleSetViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_KEY, mode);
    } catch {
      // ignore
    }
  };

  const handleCopyId = useCallback(
    async (id: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      try {
        await navigator.clipboard.writeText(id);
      } catch {
        // Fallback copy using temporary textarea
        const el = document.createElement('textarea');
        el.value = id;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedId(id);
      showToast(`IDをコピーしました`);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1600);
    },
    [showToast]
  );

  // Derived group maps & effective hierarchical counts
  const groupMap = useMemo(() => buildGroupMap(groups), [groups]);
  const childrenMap = useMemo(() => buildChildrenMap(groups), [groups]);

  const { groupCounts, ungroupedCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let ungrouped = 0;
    for (const rec of records) {
      const effectiveIds = getEffectiveGroupIds(rec.groupIds, groupMap);
      if (effectiveIds.size === 0) {
        ungrouped++;
      } else {
        for (const gid of effectiveIds) {
          counts.set(gid, (counts.get(gid) ?? 0) + 1);
        }
      }
    }
    return { groupCounts: counts, ungroupedCount: ungrouped };
  }, [records, groupMap]);

  // Filtered and sorted records (lower-level groups automatically match upper-level filters)
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = records.filter((rec) => {
      const effectiveIds = getEffectiveGroupIds(rec.groupIds, groupMap);
      if (activeFilter === 'ungrouped') {
        if (effectiveIds.size > 0) return false;
      } else if (activeFilter !== 'all') {
        if (!effectiveIds.has(activeFilter)) return false;
      }

      if (!q) return true;
      const effectiveGroupNamesText = Array.from(effectiveIds)
        .map((gid) => groupMap.get(gid)?.name ?? '')
        .join(' ');
      const haystack = [
        rec.id,
        rec.lastName,
        rec.firstName,
        `${rec.lastName}${rec.firstName}`,
        `${rec.lastName} ${rec.firstName}`,
        rec.lastNameKana,
        rec.firstNameKana,
        `${rec.lastNameKana}${rec.firstNameKana}`,
        `${rec.lastNameKana} ${rec.firstNameKana}`,
        rec.email ?? '',
        effectiveGroupNamesText,
        rec.memo,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    const sorted = [...list];
    const collator = new Intl.Collator('ja');
    sorted.sort((a, b) => {
      switch (sortOption) {
        case 'createdAsc':
          return a.createdAt.localeCompare(b.createdAt);
        case 'kanaAsc': {
          const ak = `${a.lastNameKana || a.lastName} ${a.firstNameKana || a.firstName}`;
          const bk = `${b.lastNameKana || b.lastName} ${b.firstNameKana || b.firstName}`;
          return collator.compare(ak, bk) || a.id.localeCompare(b.id);
        }
        case 'idAsc':
          return a.id.localeCompare(b.id);
        case 'createdDesc':
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });

    return sorted;
  }, [records, groupMap, activeFilter, searchQuery, sortOption]);

  const activeViewPath = useMemo(() => {
    if (activeFilter === 'all' || activeFilter === 'ungrouped') return [];
    return getGroupPath(activeFilter, groupMap);
  }, [activeFilter, groupMap]);

  const activeViewTitle = useMemo(() => {
    if (activeFilter === 'all') return 'すべて';
    if (activeFilter === 'ungrouped') return '所属なし';
    return groupMap.get(activeFilter)?.name ?? 'すべて';
  }, [activeFilter, groupMap]);

  // CRUD Handlers
  const handleSaveRecord = async (record: PersonRecord, previousId?: string) => {
    try {
      await saveRecord(record, previousId);
      setRecords((prev) => {
        const filtered = prev.filter((r) => r.id !== record.id && (!previousId || r.id !== previousId));
        return [record, ...filtered];
      });
      setDrawerState({ open: false });
      showToast(previousId ? 'レコードを更新しました' : '新しい人物を登録しました');
    } catch {
      showToast('保存に失敗しました', 'error');
    }
  };

  const executeDeleteRecord = async (record: PersonRecord) => {
    try {
      await deleteRecord(record.id);
      setRecords((prev) => prev.filter((r) => r.id !== record.id));
      setDrawerState({ open: false });
      showToast('レコードを削除しました');
    } catch {
      showToast('削除に失敗しました', 'error');
    }
  };

  const handleCreateGroup = (name: string, parentId: string | null = null): GroupItem => {
    const validParentId = parentId && groupMap.has(parentId) ? parentId : null;
    const group: GroupItem = {
      id: generateGroupId(),
      name: name.trim().slice(0, 60),
      parentId: validParentId,
      createdAt: new Date().toISOString(),
    };
    setGroups((prev) => [...prev, group]);
    saveGroup(group).catch(() => showToast('グループの保存に失敗しました', 'error'));
    showToast(`グループ「${group.name}」を追加しました`);
    return group;
  };

  const handleUpdateGroup = async (id: string, name: string, parentId: string | null) => {
    const existing = groups.find((g) => g.id === id);
    if (!existing) return;
    if (wouldCreateCycle(id, parentId, groups)) {
      showToast('下位グループを上位に設定することはできません', 'error');
      return;
    }
    const updated: GroupItem = {
      ...existing,
      name: name.trim().slice(0, 60),
      parentId: parentId && groupMap.has(parentId) ? parentId : null,
    };
    setGroups((prev) => prev.map((g) => (g.id === id ? updated : g)));
    try {
      await saveGroup(updated);
      showToast('グループを更新しました');
    } catch {
      showToast('グループの更新に失敗しました', 'error');
    }
  };

  const executeDeleteGroup = async (group: GroupItem) => {
    try {
      const { records: updatedRecords, groups: updatedGroups } = await deleteGroupAndUnlink(
        group.id
      );
      setGroups(updatedGroups);
      setRecords(updatedRecords);
      if (activeFilter === group.id) {
        setActiveFilter(group.parentId ?? 'all');
      }
      showToast(`グループ「${group.name}」を削除しました`);
    } catch {
      showToast('グループの削除に失敗しました', 'error');
    }
  };

  const executeImport = async (preview: ImportPreview, mode: ImportMode) => {
    try {
      const next = applyImport(preview, mode, records, groups);
      await replaceAllData(next.records, next.groups);
      setRecords(next.records);
      setGroups(next.groups);
      setTransferModal({ open: false, tab: 'export' });
      if (activeFilter !== 'all' && activeFilter !== 'ungrouped') {
        const stillExists = next.groups.some((g) => g.id === activeFilter);
        if (!stillExists) setActiveFilter('all');
      }
      showToast(
        mode === 'replace'
          ? `データを復元しました（${next.records.length}件）`
          : `インポートが完了しました（合計${next.records.length}件）`
      );
    } catch {
      showToast('インポートの保存に失敗しました', 'error');
    }
  };

  const handleImportRequest = (preview: ImportPreview, mode: ImportMode) => {
    if (mode === 'replace') {
      setPendingConfirm({ kind: 'replace-import', preview });
    } else {
      void executeImport(preview, mode);
    }
  };

  const existingIds = useMemo(() => records.map((r) => r.id), [records]);

  const formatGroupLabel = (groupIds: string[]): string => {
    return getLeafDisplayGroupIds(groupIds, groupMap)
      .map((gid) => getGroupPathLabel(gid, groupMap, ' / '))
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <div className="min-h-screen flex bg-[#F8F8FA] dark:bg-[#111015] text-[#1D1B22] dark:text-[#ECEAF2]">
      <Sidebar
        groups={groups}
        groupCounts={groupCounts}
        totalCount={records.length}
        ungroupedCount={ungroupedCount}
        activeSection={activeSection}
        activeFilter={activeFilter}
        onSelectFilter={(filter) => {
          setActiveSection('directory');
          setActiveFilter(filter);
        }}
        onSelectEditor={() => setActiveSection('editor')}
        onCreateGroup={(name, parentId) => {
          handleCreateGroup(name, parentId);
        }}
        onUpdateGroup={handleUpdateGroup}
        onDeleteGroup={(group) =>
          setPendingConfirm({
            kind: 'delete-group',
            group,
            affectedCount: records.filter((r) => r.groupIds.includes(group.id)).length,
            childCount: (childrenMap.get(group.id) ?? []).length,
          })
        }
        onOpenTransfer={() => setTransferModal({ open: true, tab: 'export' })}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 border-b border-[#E5E2EC] dark:border-[#23202C] bg-[#F8F8FA]/92 dark:bg-[#111015]/92 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#555061] dark:text-[#BDB7CC] hover:bg-[#ECE9F2] dark:hover:bg-[#1F1C26]"
              aria-label="メニューを開く"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5 min-w-0">
              {activeSection === 'editor' ? (
                <h1 className="text-[18px] font-semibold tracking-tight text-[#1D1B22] dark:text-[#F4F2F8] truncate">
                  テキスト置換
                </h1>
              ) : activeViewPath.length > 1 ? (
                <nav
                  aria-label="階層パス"
                  className="flex items-center gap-1.5 min-w-0 text-[16px] sm:text-[18px]"
                >
                  {activeViewPath.map((node, index) => {
                    const isLast = index === activeViewPath.length - 1;
                    return (
                      <span key={node.id} className="inline-flex items-center gap-1.5 min-w-0">
                        {index > 0 && (
                          <span
                            className="text-[#A8A2B8] dark:text-[#5B556B] text-[14px] shrink-0"
                            aria-hidden="true"
                          >
                            /
                          </span>
                        )}
                        {isLast ? (
                          <h1 className="font-semibold tracking-tight text-[#1D1B22] dark:text-[#F4F2F8] truncate">
                            {node.name}
                          </h1>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveFilter(node.id)}
                            className="font-medium text-[#6B6678] dark:text-[#9892A8] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] truncate transition-colors"
                          >
                            {node.name}
                          </button>
                        )}
                      </span>
                    );
                  })}
                </nav>
              ) : (
                <h1 className="text-[18px] font-semibold tracking-tight text-[#1D1B22] dark:text-[#F4F2F8] truncate">
                  {activeViewTitle}
                </h1>
              )}
            </div>
            {activeSection === 'directory' && (
              <span className="font-mono text-[12px] tabular-nums text-[#7C7689] dark:text-[#8E889F] shrink-0">
                {filteredRecords.length} 件
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDrawerState({ open: true, mode: 'create', record: null })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新規登録</span>
          </button>
        </header>

        {/* Workspace */}
        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1200px] w-full mx-auto space-y-5">
          {activeSection === 'editor' ? (
            <TextEditorView
              records={records}
              onNotify={showToast}
              onOpenCreatePerson={() =>
                setDrawerState({ open: true, mode: 'create', record: null })
              }
            />
          ) : (
            <>
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#857F94] dark:text-[#7E7890] pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="氏名・ふりがな・メール・ID・所属・メモで検索（ / ）"
                    className="w-full pl-10 pr-9 py-2.5 rounded-lg border border-[#E0DCE8] dark:border-[#2A2634] bg-white dark:bg-[#18161F] text-[13.5px] text-[#1D1B22] dark:text-[#F0EEF5] placeholder:text-[#9892A6] dark:placeholder:text-[#666078] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/18 focus:outline-none transition-colors"
                    aria-label="検索"
                  />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#857F94] hover:text-[#1D1B22] dark:hover:text-white"
                  aria-label="検索をクリア"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex items-center">
                <ArrowUpDown className="w-3.5 h-3.5 absolute left-3 text-[#7D788A] dark:text-[#8E889F] pointer-events-none" />
                <select
                  value={sortOption}
                  onChange={(e) => setSortOption(e.target.value as SortOption)}
                  aria-label="並び替え"
                  className="pl-8 pr-7 py-2.5 rounded-lg border border-[#E0DCE8] dark:border-[#2A2634] bg-white dark:bg-[#18161F] text-[12.5px] text-[#3C3847] dark:text-[#CFC9DE] focus:border-[#705E97] focus:outline-none cursor-pointer"
                >
                  <option value="createdDesc">作成日（新しい順）</option>
                  <option value="createdAsc">作成日（古い順）</option>
                  <option value="kanaAsc">ふりがな順</option>
                  <option value="idAsc">ID順</option>
                </select>
              </div>

              <div className="inline-flex p-1 rounded-lg border border-[#E0DCE8] dark:border-[#2A2634] bg-white dark:bg-[#18161F]">
                <button
                  type="button"
                  onClick={() => handleSetViewMode('list')}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#705E97]/15 dark:bg-[#705E97]/28 text-[#4B3B6E] dark:text-[#E2D9F6]'
                      : 'text-[#7C7689] dark:text-[#8E889F] hover:text-[#1D1B22] dark:hover:text-white'
                  }`}
                  title="リスト表示"
                  aria-label="リスト表示"
                  aria-pressed={viewMode === 'list'}
                >
                  <LayoutList className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSetViewMode('grid')}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#705E97]/15 dark:bg-[#705E97]/28 text-[#4B3B6E] dark:text-[#E2D9F6]'
                      : 'text-[#7C7689] dark:text-[#8E889F] hover:text-[#1D1B22] dark:hover:text-white'
                  }`}
                  title="グリッド表示"
                  aria-label="グリッド表示"
                  aria-pressed={viewMode === 'grid'}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {storageError && (
            <div className="p-4 rounded-xl border border-[#E6C3C3] dark:border-[#5C3131] bg-[#FCF4F4] dark:bg-[#29191B] text-sm text-[#9E3B3B] dark:text-[#EDA3A3]">
              {storageError}
            </div>
          )}

          {/* Content States */}
          {isLoading ? (
            <div className="rounded-xl border border-[#E5E2EC] dark:border-[#24212D] bg-white dark:bg-[#17161D] divide-y divide-[#EFEBF4] dark:divide-[#23202B]">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                  <div className="w-10 h-10 rounded-lg bg-[#ECE9F2] dark:bg-[#25222E] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-32 rounded bg-[#ECE9F2] dark:bg-[#25222E]" />
                    <div className="h-2.5 w-24 rounded bg-[#F2EFF6] dark:bg-[#1F1C26]" />
                  </div>
                  <div className="hidden sm:block h-3 w-36 rounded bg-[#ECE9F2] dark:bg-[#25222E]" />
                  <div className="hidden md:block h-3 w-20 rounded bg-[#F2EFF6] dark:bg-[#1F1C26]" />
                </div>
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] px-6 py-20 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#EFEBF5] dark:bg-[#242030] text-[#705E97] dark:text-[#B5A5D6] flex items-center justify-center mx-auto mb-4">
                <svg width="22" height="22" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M3 12.5V3.5L9.5 11.5M13 3.5V12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h2 className="text-[16px] font-semibold text-[#1D1B22] dark:text-[#F2F0F7]">
                まだ人物が登録されていません
              </h2>
              <p className="text-[13.5px] text-[#6B6678] dark:text-[#9892A8] mt-2 max-w-md mx-auto leading-relaxed">
                氏名を入力すると一意の識別子（<span className="font-mono text-[12.5px]">namensraum_xxxxxxxx</span>）を自動発行し、顔写真・所属グループ・メモとあわせて管理できます。
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrawerState({ open: true, mode: 'create', record: null })}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] text-white text-[13px] font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>最初の人物を登録</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTransferModal({ open: true, tab: 'import' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#DBD7E5] dark:border-[#342F42] bg-white dark:bg-[#1E1B26] hover:bg-[#F5F3F9] dark:hover:bg-[#272331] text-[#3C3847] dark:text-[#DED9EA] text-[13px] font-medium transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>JSONをインポート</span>
                </button>
              </div>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] px-6 py-16 text-center">
              <p className="text-[14px] font-medium text-[#1D1B22] dark:text-[#F2F0F7]">
                条件に一致するレコードがありません
              </p>
              <p className="text-[12.5px] text-[#6B6678] dark:text-[#9892A8] mt-1.5">
                検索キーワードや選択中のグループを変更してみてください。
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveFilter('all');
                }}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-medium text-[#59487E] dark:text-[#C5B7E3] bg-[#EFEBF5] dark:bg-[#262133] hover:bg-[#E4DDEE] dark:hover:bg-[#312B42] transition-colors"
              >
                絞り込みをリセット
              </button>
            </div>
          ) : viewMode === 'list' ? (
            <div className="rounded-xl border border-[#E4E1EB] dark:border-[#252230] bg-white dark:bg-[#17161D] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#ECE9F2] dark:border-[#24212E] text-[12px] font-medium text-[#757082] dark:text-[#8E889F]">
                      <th className="py-3 pl-5 pr-3">氏名</th>
                      <th className="py-3 px-3">ID</th>
                      <th className="py-3 px-3 hidden md:table-cell">所属</th>
                      <th className="py-3 pl-3 pr-5 text-right hidden sm:table-cell">作成日</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EDF5] dark:divide-[#211E2A]">
                    {filteredRecords.map((rec) => {
                      const fullName = toFullDisplayName(rec.lastName, rec.firstName);
                      const fullKana = toFullKana(rec.lastNameKana, rec.firstNameKana);
                      const groupLabel = formatGroupLabel(rec.groupIds);
                      const isCopied = copiedId === rec.id;

                      return (
                        <tr
                          key={rec.id}
                          onClick={() =>
                            setDrawerState({ open: true, mode: 'edit', record: rec })
                          }
                          className="group cursor-pointer hover:bg-[#F7F5FB] dark:hover:bg-[#1D1B25] transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <PersonAvatar
                                photoDataUrl={rec.photoDataUrl}
                                lastName={rec.lastName}
                                firstName={rec.firstName}
                                sizeClass="w-10 h-10"
                                roundedClass="rounded-lg"
                              />
                              <div className="min-w-0">
                                <div className="text-[14px] font-medium text-[#1D1B22] dark:text-[#F2F0F7] truncate">
                                  {fullName}
                                </div>
                                {fullKana && (
                                  <div className="text-[11.5px] text-[#7A7487] dark:text-[#8F89A0] truncate">
                                    {fullKana}
                                  </div>
                                )}
                                {rec.email && (
                                  <div className="font-mono text-[11px] text-[#7F798F] dark:text-[#8E889F] truncate">
                                    {rec.email}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="inline-flex items-center gap-1.5">
                              <code className="font-mono text-[12.5px] text-[#4B3B6E] dark:text-[#C5B7E3] tabular-nums whitespace-nowrap">
                                {rec.id}
                              </code>
                              <button
                                type="button"
                                onClick={(e) => void handleCopyId(rec.id, e)}
                                className="p-1 rounded text-[#8E889C] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] hover:bg-[#EAE5F2] dark:hover:bg-[#2B2736] transition-colors"
                                title="IDをコピー"
                                aria-label={`${rec.id}をコピー`}
                              >
                                {isCopied ? (
                                  <Check className="w-3.5 h-3.5 text-[#705E97] dark:text-[#B5A5D6]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3 hidden md:table-cell max-w-[260px]">
                            {groupLabel ? (
                              <span className="text-[12.5px] text-[#575264] dark:text-[#B0AAC0] line-clamp-1">
                                {groupLabel}
                              </span>
                            ) : (
                              <span className="text-[12px] text-[#ACA6B9] dark:text-[#5F596E]">—</span>
                            )}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right font-mono text-[12px] tabular-nums text-[#7C7689] dark:text-[#8E889F] hidden sm:table-cell whitespace-nowrap">
                            {formatDateShort(rec.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredRecords.map((rec) => {
                const fullName = toFullDisplayName(rec.lastName, rec.firstName);
                const fullKana = toFullKana(rec.lastNameKana, rec.firstNameKana);
                const groupLabel = formatGroupLabel(rec.groupIds);
                const isCopied = copiedId === rec.id;

                return (
                  <article
                    key={rec.id}
                    onClick={() =>
                      setDrawerState({ open: true, mode: 'edit', record: rec })
                    }
                    className="group cursor-pointer rounded-xl border border-[#E4E1EB] dark:border-[#262330] bg-white dark:bg-[#17161D] hover:border-[#705E97]/55 dark:hover:border-[#705E97]/65 p-4 flex flex-col gap-3.5 transition-colors"
                  >
                    <div className="flex items-start gap-3.5">
                      <PersonAvatar
                        photoDataUrl={rec.photoDataUrl}
                        lastName={rec.lastName}
                        firstName={rec.firstName}
                        sizeClass="w-14 h-14"
                        roundedClass="rounded-lg"
                        textClass="text-lg"
                      />
                      <div className="min-w-0 flex-1 pt-0.5">
                        <h3 className="text-[14.5px] font-semibold text-[#1D1B22] dark:text-[#F2F0F7] truncate">
                          {fullName}
                        </h3>
                        {fullKana && (
                          <p className="text-[11.5px] text-[#7A7487] dark:text-[#8F89A0] truncate mt-0.5">
                            {fullKana}
                          </p>
                        )}
                        <p className="font-mono text-[11px] tabular-nums text-[#8F899E] dark:text-[#7A748C] mt-1">
                          {formatDateShort(rec.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F6F4FA] dark:bg-[#121118]">
                      <code className="font-mono text-[12px] text-[#4B3B6E] dark:text-[#C5B7E3] tabular-nums truncate">
                        {rec.id}
                      </code>
                      <button
                        type="button"
                        onClick={(e) => void handleCopyId(rec.id, e)}
                        className="p-1 rounded text-[#857F94] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] shrink-0"
                        title="IDをコピー"
                        aria-label={`${rec.id}をコピー`}
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-[#705E97] dark:text-[#B5A5D6]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {rec.email && (
                      <div className="font-mono text-[11.5px] text-[#736D82] dark:text-[#9690A6] truncate">
                        {rec.email}
                      </div>
                    )}

                    <div className="text-[12px] text-[#666173] dark:text-[#9D97AD] truncate min-h-[18px]">
                      {groupLabel || '所属なし'}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
            </>
          )}
        </main>
      </div>

      {/* Create / Edit Drawer */}
      {drawerState.open && (
        <PersonDrawer
          mode={drawerState.mode}
          initialRecord={drawerState.record}
          existingIds={existingIds}
          groups={groups}
          onSave={handleSaveRecord}
          onDelete={(record) => setPendingConfirm({ kind: 'delete-record', record })}
          onCreateGroup={handleCreateGroup}
          onClose={() => setDrawerState({ open: false })}
          onCopyId={(id) => void handleCopyId(id)}
        />
      )}

      {/* Export / Import Modal */}
      {transferModal.open && (
        <TransferModal
          initialTab={transferModal.tab}
          records={records}
          groups={groups}
          onImportConfirm={handleImportRequest}
          onExportDone={(msg) => showToast(msg)}
          onClose={() => setTransferModal({ open: false, tab: 'export' })}
        />
      )}

      {/* Confirmations */}
      {pendingConfirm?.kind === 'delete-record' && (
        <ConfirmDialog
          title="レコードを削除しますか？"
          description={`「${toFullDisplayName(pendingConfirm.record.lastName, pendingConfirm.record.firstName)}（${pendingConfirm.record.id}）」を完全に削除します。この操作は取り消せません。`}
          confirmLabel="削除する"
          destructive
          onCancel={() => setPendingConfirm(null)}
          onConfirm={() => {
            const target = pendingConfirm.record;
            setPendingConfirm(null);
            void executeDeleteRecord(target);
          }}
        />
      )}

      {pendingConfirm?.kind === 'delete-group' && (
        <ConfirmDialog
          title="グループを削除しますか？"
          description={(() => {
            const parts: string[] = [`「${pendingConfirm.group.name}」を削除します。`];
            if (pendingConfirm.childCount > 0) {
              parts.push(
                `配下の ${pendingConfirm.childCount} 件の下位グループは上位階層へ自動的に繰り上げられます。`
              );
            }
            if (pendingConfirm.affectedCount > 0) {
              parts.push(
                `直接所属している ${pendingConfirm.affectedCount} 件の人物レコード自体は残りますが、このグループ紐付けは解除されます。`
              );
            }
            return parts.join('');
          })()}
          confirmLabel="削除する"
          destructive
          onCancel={() => setPendingConfirm(null)}
          onConfirm={() => {
            const target = pendingConfirm.group;
            setPendingConfirm(null);
            void executeDeleteGroup(target);
          }}
        />
      )}

      {pendingConfirm?.kind === 'replace-import' && (
        <ConfirmDialog
          title="現在のデータをすべて置き換えますか？"
          description={`現在の ${records.length} 件のレコードと ${groups.length} 件のグループが消去され、インポートファイルの内容（${pendingConfirm.preview.payload.records.length} 件）に置き換わります。`}
          confirmLabel="置き換えて復元"
          destructive
          onCancel={() => setPendingConfirm(null)}
          onConfirm={() => {
            const target = pendingConfirm.preview;
            setPendingConfirm(null);
            void executeImport(target, 'replace');
          }}
        />
      )}

      <OfflineIndicator />
      <Toast toast={toast} />
    </div>
  );
}
