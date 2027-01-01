import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Users,
  FolderOpen,
  Folder,
  FolderPlus,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  ArrowLeftRight,
  Moon,
  Sun,
  ChevronDown,
  ChevronRight,
  FileText,
} from 'lucide-react';
import type { FilterKey, GroupItem } from '../types/namensraum';
import { flattenGroupTree, wouldCreateCycle } from '../utils/groupTree';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  groups: GroupItem[];
  groupCounts: Map<string, number>;
  totalCount: number;
  ungroupedCount: number;
  activeSection: 'directory' | 'editor';
  activeFilter: FilterKey;
  onSelectFilter: (filter: FilterKey) => void;
  onSelectEditor: () => void;
  onCreateGroup: (name: string, parentId: string | null) => void;
  onUpdateGroup: (id: string, name: string, parentId: string | null) => void;
  onDeleteGroup: (group: GroupItem) => void;
  onOpenTransfer: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const INDENT_CLASSES = ['pl-1.5', 'pl-5', 'pl-8', 'pl-11', 'pl-14', 'pl-16'];

export function Sidebar({
  groups,
  groupCounts,
  totalCount,
  ungroupedCount,
  activeSection,
  activeFilter,
  onSelectFilter,
  onSelectEditor,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onOpenTransfer,
  isDark,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [addingParentId, setAddingParentId] = useState<string | null | undefined>(undefined);
  const [newGroupName, setNewGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingParentId, setEditingParentId] = useState<string | null>(null);

  const addInputRef = useRef<HTMLInputElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  const flatNodes = useMemo(() => flattenGroupTree(groups), [groups]);

  // Filter out descendants of collapsed nodes
  const visibleNodes = useMemo(() => {
    if (collapsedIds.size === 0) return flatNodes;
    return flatNodes.filter(
      (node) => !node.ancestorIds.some((ancId) => collapsedIds.has(ancId))
    );
  }, [flatNodes, collapsedIds]);

  useEffect(() => {
    if (addingParentId !== undefined) addInputRef.current?.focus();
  }, [addingParentId]);

  useEffect(() => {
    if (editingGroupId) editInputRef.current?.focus();
  }, [editingGroupId]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openAddGroup = (parentId: string | null) => {
    setEditingGroupId(null);
    if (parentId) {
      setCollapsedIds((prev) => {
        if (!prev.has(parentId)) return prev;
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
    setAddingParentId(parentId);
    setNewGroupName('');
  };

  const submitNewGroup = () => {
    const trimmed = newGroupName.trim();
    if (!trimmed || addingParentId === undefined) {
      setAddingParentId(undefined);
      setNewGroupName('');
      return;
    }
    onCreateGroup(trimmed, addingParentId);
    setNewGroupName('');
    setAddingParentId(undefined);
  };

  const startEditing = (group: GroupItem) => {
    setAddingParentId(undefined);
    setEditingGroupId(group.id);
    setEditingName(group.name);
    setEditingParentId(group.parentId ?? null);
  };

  const submitEdit = () => {
    if (!editingGroupId) return;
    const trimmed = editingName.trim();
    if (trimmed) {
      onUpdateGroup(editingGroupId, trimmed, editingParentId);
    }
    setEditingGroupId(null);
    setEditingName('');
    setEditingParentId(null);
  };

  const selectAndClose = (filter: FilterKey) => {
    onSelectFilter(filter);
    onCloseMobile();
  };

  const renderAddInput = (depth: number) => {
    const indentClass = INDENT_CLASSES[Math.min(depth, INDENT_CLASSES.length - 1)];
    return (
      <div className={`${indentClass} pr-1 py-0.5`}>
        <div className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#1D1B25] border border-[#705E97]/60">
          <input
            ref={addInputRef}
            type="text"
            value={newGroupName}
            maxLength={60}
            placeholder={addingParentId ? 'サブグループ名...' : 'グループ名...'}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitNewGroup();
              if (e.key === 'Escape') {
                setAddingParentId(undefined);
                setNewGroupName('');
              }
            }}
            className="flex-1 min-w-0 bg-transparent text-[13px] text-[#1D1B22] dark:text-[#F2F0F7] placeholder:text-[#938DA2] focus:outline-none px-1"
            aria-label="新しいグループ名"
          />
          <button
            type="button"
            onClick={submitNewGroup}
            className="p-1 text-[#705E97] dark:text-[#B5A5D6] hover:bg-[#EFEBF5] dark:hover:bg-[#2A2635] rounded"
            aria-label="追加"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingParentId(undefined);
              setNewGroupName('');
            }}
            className="p-1 text-[#6B6678] hover:bg-[#EFEBF5] dark:hover:bg-[#2A2635] rounded"
            aria-label="キャンセル"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const content = (
    <div className="flex flex-col h-full bg-[#F3F2F6] dark:bg-[#15141A] border-r border-[#E4E1EB] dark:border-[#24212D] select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 h-16 shrink-0">
        <button
          type="button"
          onClick={() => selectAndClose('all')}
          className="flex items-center gap-2.5 text-left focus:outline-none"
        >
          <span className="w-7 h-7 rounded-md bg-[#705E97] text-white flex items-center justify-center shrink-0">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M3 12.5V3.5L9.5 11.5M13 3.5V12.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="text-[16px] font-semibold tracking-tight text-[#1D1B22] dark:text-[#F2F0F7] whitespace-nowrap">
            Namensraum
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-[#6B6678] hover:text-[#1D1B22] dark:text-[#9892A8] dark:hover:text-white"
          aria-label="メニューを閉じる"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-6">
        <nav aria-label="表示フィルタ" className="space-y-0.5">
          <button
            type="button"
            onClick={() => selectAndClose('all')}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-colors ${
              activeSection === 'directory' && activeFilter === 'all'
                ? 'bg-[#705E97]/14 dark:bg-[#705E97]/24 text-[#4B3B6E] dark:text-[#DFD5F5] font-medium'
                : 'text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Users className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">すべて</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums opacity-70">{totalCount}</span>
          </button>

          <button
            type="button"
            onClick={() => selectAndClose('ungrouped')}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-colors ${
              activeSection === 'directory' && activeFilter === 'ungrouped'
                ? 'bg-[#705E97]/14 dark:bg-[#705E97]/24 text-[#4B3B6E] dark:text-[#DFD5F5] font-medium'
                : 'text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FolderOpen className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">所属なし</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums opacity-70">{ungroupedCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectEditor();
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-colors ${
              activeSection === 'editor'
                ? 'bg-[#705E97]/14 dark:bg-[#705E97]/24 text-[#4B3B6E] dark:text-[#DFD5F5] font-medium'
                : 'text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">テキスト置換</span>
            </span>
          </button>
        </nav>

        {/* Hierarchical Custom Groups */}
        <div>
          <div className="flex items-center justify-between px-3 mb-2">
            <span className="text-[12px] font-medium text-[#6B6678] dark:text-[#8F89A0]">
              所属グループ
            </span>
            <button
              type="button"
              onClick={() => openAddGroup(null)}
              className="p-1 rounded-md text-[#6B6678] dark:text-[#8F89A0] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] hover:bg-[#E9E6F0] dark:hover:bg-[#23202B] transition-colors"
              title="最上位グループを追加"
              aria-label="最上位グループを追加"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {visibleNodes.map((node) => {
              const { group, depth, hasChildren } = node;
              const isEditing = editingGroupId === group.id;
              const isActive = activeSection === 'directory' && activeFilter === group.id;
              const isCollapsed = collapsedIds.has(group.id);
              const count = groupCounts.get(group.id) ?? 0;
              const indentClass = INDENT_CLASSES[Math.min(depth, INDENT_CLASSES.length - 1)];

              if (isEditing) {
                const candidateParents = flatNodes.filter(
                  (cand) => !wouldCreateCycle(group.id, cand.group.id, groups)
                );
                return (
                  <div
                    key={group.id}
                    className="p-2.5 rounded-lg bg-white dark:bg-[#1D1B25] border border-[#705E97]/60 space-y-2 my-1"
                  >
                    <input
                      ref={editInputRef}
                      type="text"
                      value={editingName}
                      maxLength={60}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitEdit();
                        if (e.key === 'Escape') setEditingGroupId(null);
                      }}
                      className="w-full px-2 py-1.5 rounded border border-[#E2DFEA] dark:border-[#322E3E] bg-[#FAF9FC] dark:bg-[#14131A] text-[12.5px] text-[#1D1B22] dark:text-[#F2F0F7] focus:border-[#705E97] focus:outline-none"
                      aria-label="グループ名を変更"
                    />
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#7A7487] dark:text-[#8F89A0]">
                        上位グループ
                      </label>
                      <select
                        value={editingParentId ?? ''}
                        onChange={(e) =>
                          setEditingParentId(e.target.value ? e.target.value : null)
                        }
                        className="w-full px-2 py-1.5 rounded border border-[#E2DFEA] dark:border-[#322E3E] bg-[#FAF9FC] dark:bg-[#14131A] text-[12px] text-[#1D1B22] dark:text-[#F2F0F7] focus:border-[#705E97] focus:outline-none"
                      >
                        <option value="">なし（最上位）</option>
                        {candidateParents.map((cand) => (
                          <option key={cand.group.id} value={cand.group.id}>
                            {cand.pathLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setEditingGroupId(null)}
                        className="px-2 py-1 rounded text-[11.5px] text-[#6B6678] dark:text-[#9892A8] hover:bg-[#EFEBF5] dark:hover:bg-[#2A2635]"
                      >
                        中止
                      </button>
                      <button
                        type="button"
                        onClick={submitEdit}
                        className="px-2.5 py-1 rounded text-[11.5px] font-medium bg-[#705E97] hover:bg-[#5F4E84] text-white"
                      >
                        保存
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={group.id}>
                  <div
                    className={`group flex items-center justify-between gap-0.5 rounded-lg transition-colors ${indentClass} pr-1.5 ${
                      isActive
                        ? 'bg-[#705E97]/14 dark:bg-[#705E97]/24 text-[#4B3B6E] dark:text-[#DFD5F5]'
                        : 'text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => (hasChildren ? toggleCollapse(group.id) : undefined)}
                      className={`w-5 h-5 flex items-center justify-center rounded shrink-0 transition-colors ${
                        hasChildren
                          ? 'text-[#7C7689] dark:text-[#8E889F] hover:bg-black/5 dark:hover:bg-white/10'
                          : 'invisible pointer-events-none'
                      }`}
                      aria-label={isCollapsed ? '下位グループを展開' : '下位グループを折りたたむ'}
                      tabIndex={hasChildren ? 0 : -1}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => selectAndClose(group.id)}
                      className={`flex-1 flex items-center gap-2 min-w-0 py-1.5 pr-1 text-left text-[13px] ${
                        isActive ? 'font-medium' : ''
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{group.name}</span>
                    </button>

                    <div className="flex items-center shrink-0">
                      <span className="font-mono text-[11px] tabular-nums opacity-70 px-1 group-hover:hidden">
                        {count}
                      </span>
                      <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openAddGroup(group.id)}
                          className="p-1 rounded text-[#6B6678] dark:text-[#9892A8] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] hover:bg-black/5 dark:hover:bg-white/10"
                          title="下位グループを追加"
                          aria-label={`${group.name}の下位グループを追加`}
                        >
                          <FolderPlus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditing(group)}
                          className="p-1 rounded text-[#6B6678] dark:text-[#9892A8] hover:text-[#1D1B22] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10"
                          title="編集（名前・上位グループ）"
                          aria-label={`${group.name}を編集`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGroup(group)}
                          className="p-1 rounded text-[#6B6678] dark:text-[#9892A8] hover:text-[#A64242] dark:hover:text-[#E58A8A] hover:bg-black/5 dark:hover:bg-white/10"
                          title="グループを削除"
                          aria-label={`${group.name}を削除`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {addingParentId === group.id && renderAddInput(depth + 1)}
                </div>
              );
            })}

            {addingParentId === null && renderAddInput(0)}

            {groups.length === 0 && addingParentId === undefined && (
              <button
                type="button"
                onClick={() => openAddGroup(null)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[12.5px] text-[#6B6678] dark:text-[#8F89A0] hover:text-[#4B3B6E] dark:hover:text-[#DFD5F5] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>最初のグループを作成</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-[#E4E1EB] dark:border-[#24212D] space-y-1 shrink-0">
        <PWAInstallButton />

        <button
          type="button"
          onClick={() => {
            onOpenTransfer();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26] transition-colors"
        >
          <ArrowLeftRight className="w-4 h-4 shrink-0 opacity-80" />
          <span className="truncate">インポート / エクスポート</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#E9E6F0] dark:hover:bg-[#1E1C26] transition-colors"
        >
          {isDark ? (
            <Sun className="w-4 h-4 shrink-0 opacity-80" />
          ) : (
            <Moon className="w-4 h-4 shrink-0 opacity-80" />
          )}
          <span className="truncate">{isDark ? 'ライトモードに切替' : 'ダークモードに切替'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-68 shrink-0 h-screen sticky top-0">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-76 max-w-[85vw] h-full shadow-2xl">{content}</aside>
        </div>
      )}
    </>
  );
}
