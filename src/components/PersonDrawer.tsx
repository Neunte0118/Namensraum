import { useEffect, useRef, useState } from 'react';
import {
  X,
  Copy,
  Check,
  RefreshCw,
  Upload,
  Trash2,
  Plus,
} from 'lucide-react';
import type { GroupItem, PersonRecord } from '../types/namensraum';
import { formatDateTime, generateNamensraumId } from '../utils/id';
import {
  buildGroupMap,
  flattenGroupTree,
  getInheritedOnlyGroupIds,
  getLeafDisplayGroupIds,
} from '../utils/groupTree';
import { PersonAvatar } from './PersonAvatar';
import { AvatarCropperModal } from './AvatarCropperModal';

interface PersonDrawerProps {
  mode: 'create' | 'edit';
  initialRecord: PersonRecord | null;
  existingIds: string[];
  groups: GroupItem[];
  onSave: (record: PersonRecord, previousId?: string) => void;
  onDelete?: (record: PersonRecord) => void;
  onCreateGroup: (name: string, parentId: string | null) => GroupItem;
  onClose: () => void;
  onCopyId: (id: string) => void;
}

const TREE_PAD_CLASSES = ['pl-3', 'pl-7', 'pl-11', 'pl-15', 'pl-19', 'pl-20'];

export function PersonDrawer({
  mode,
  initialRecord,
  existingIds,
  groups,
  onSave,
  onDelete,
  onCreateGroup,
  onClose,
  onCopyId,
}: PersonDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [recordId, setRecordId] = useState<string>(() =>
    mode === 'edit' && initialRecord ? initialRecord.id : generateNamensraumId(existingIds)
  );
  const [lastName, setLastName] = useState(initialRecord?.lastName ?? '');
  const [firstName, setFirstName] = useState(initialRecord?.firstName ?? '');
  const [lastNameKana, setLastNameKana] = useState(initialRecord?.lastNameKana ?? '');
  const [firstNameKana, setFirstNameKana] = useState(initialRecord?.firstNameKana ?? '');
  const [email, setEmail] = useState(initialRecord?.email ?? '');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(
    initialRecord?.photoDataUrl ?? null
  );
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>(
    initialRecord?.groupIds ?? []
  );
  const [memo, setMemo] = useState(initialRecord?.memo ?? '');
  const [error, setError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);

  const [quickGroupName, setQuickGroupName] = useState('');
  const [quickGroupParentId, setQuickGroupParentId] = useState<string | null>(null);
  const [showQuickGroup, setShowQuickGroup] = useState(false);

  const flatGroups = flattenGroupTree(groups);
  const groupMap = buildGroupMap(groups);
  const inheritedOnlyIds = getInheritedOnlyGroupIds(selectedGroupIds, groupMap);
  const leafPathsPreview = getLeafDisplayGroupIds(selectedGroupIds, groupMap)
    .map((gid) => {
      const node = flatGroups.find((n) => n.group.id === gid);
      return node?.pathLabel ?? groupMap.get(gid)?.name ?? '';
    })
    .filter(Boolean);

  // Sync when opening a different record
  useEffect(() => {
    setRecordId(
      mode === 'edit' && initialRecord ? initialRecord.id : generateNamensraumId(existingIds)
    );
    setLastName(initialRecord?.lastName ?? '');
    setFirstName(initialRecord?.firstName ?? '');
    setLastNameKana(initialRecord?.lastNameKana ?? '');
    setFirstNameKana(initialRecord?.firstNameKana ?? '');
    setEmail(initialRecord?.email ?? '');
    setPhotoDataUrl(initialRecord?.photoDataUrl ?? null);
    setSelectedGroupIds(initialRecord?.groupIds ?? []);
    setMemo(initialRecord?.memo ?? '');
    setError(null);
    setConfirmRegen(false);
    setCropSource(null);
    setShowQuickGroup(false);
    setQuickGroupName('');
    setQuickGroupParentId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, initialRecord?.id]);

  // Escape key closes drawer (unless cropper is open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cropSource) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cropSource, onClose]);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('画像ファイル（JPEG / PNG / WebP など）を選択してください。');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('ファイルサイズが大きすぎます（15MB以下を選択してください）。');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropSource(reader.result);
      }
    };
    reader.onerror = () => {
      setError('画像ファイルの読み込みに失敗しました。');
    };
    reader.readAsDataURL(file);
  };

  const handleCopy = () => {
    onCopyId(recordId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRegenerateId = () => {
    const taken = new Set(existingIds);
    taken.add(recordId);
    setRecordId(generateNamensraumId(taken));
    setConfirmRegen(false);
  };

  const toggleGroup = (groupId: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleQuickCreateGroup = () => {
    const trimmed = quickGroupName.trim();
    if (!trimmed) return;
    const created = onCreateGroup(trimmed, quickGroupParentId);
    setSelectedGroupIds((prev) => [...prev, created.id]);
    setQuickGroupName('');
    setQuickGroupParentId(null);
    setShowQuickGroup(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ln = lastName.trim();
    const fn = firstName.trim();
    const trimmedEmail = email.trim();
    if (!ln && !fn) {
      setError('姓または名のいずれかを入力してください。');
      return;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('メールアドレスの形式が正しくありません。');
      return;
    }

    const now = new Date().toISOString();
    const validGroupSet = new Set(groups.map((g) => g.id));

    const record: PersonRecord = {
      id: recordId,
      lastName: ln,
      firstName: fn,
      lastNameKana: lastNameKana.trim(),
      firstNameKana: firstNameKana.trim(),
      email: trimmedEmail,
      photoDataUrl,
      groupIds: selectedGroupIds.filter((id) => validGroupSet.has(id)),
      memo,
      createdAt: mode === 'edit' && initialRecord ? initialRecord.createdAt : now,
      updatedAt: now,
    };

    onSave(record, mode === 'edit' && initialRecord ? initialRecord.id : undefined);
  };

  return (
    <>
      <div className="fixed inset-0 z-40 flex justify-end">
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
          onClick={onClose}
          aria-hidden="true"
        />

        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-title"
          className="relative z-10 w-full max-w-lg h-full bg-white dark:bg-[#18161F] border-l border-[#E4E1EB] dark:border-[#282433] shadow-2xl flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 h-16 border-b border-[#ECE9F2] dark:border-[#262330] shrink-0">
            <h2 id="drawer-title" className="text-[16px] font-semibold text-[#1D1B22] dark:text-[#F2F0F7]">
              {mode === 'create' ? '新規登録' : 'レコードの編集'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#6B6678] dark:text-[#9892A8] hover:text-[#1D1B22] dark:hover:text-white hover:bg-[#F3F1F7] dark:hover:bg-[#24212D] transition-colors"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
            {/* Photo + ID top row */}
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              <div className="flex flex-col items-center gap-2 shrink-0">
                <PersonAvatar
                  photoDataUrl={photoDataUrl}
                  lastName={lastName}
                  firstName={firstName}
                  sizeClass="w-24 h-24"
                  roundedClass="rounded-xl"
                  textClass="text-2xl"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11.5px] font-medium text-[#59487E] dark:text-[#C5B7E3] bg-[#EFEBF5] dark:bg-[#262133] hover:bg-[#E4DDEE] dark:hover:bg-[#312B42] transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{photoDataUrl ? '変更' : '写真を選択'}</span>
                  </button>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl(null)}
                      className="p-1.5 rounded-md text-[#6B6678] dark:text-[#9892A8] hover:text-[#A64242] dark:hover:text-[#E58A8A] hover:bg-[#F5EBEB] dark:hover:bg-[#2E1E20] transition-colors"
                      title="写真を削除"
                      aria-label="写真を削除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 min-w-0 w-full space-y-2">
                <label className="block text-[12px] font-medium text-[#6B6678] dark:text-[#9892A8]">
                  識別子（ID）
                </label>
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#E4E1EB] dark:border-[#2C2836] bg-[#F8F7FB] dark:bg-[#131218]">
                  <code className="flex-1 min-w-0 truncate font-mono text-[13.5px] font-medium text-[#1D1B22] dark:text-[#F0EEF5] tabular-nums">
                    {recordId}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] font-medium text-[#59487E] dark:text-[#C5B7E3] hover:bg-[#EAE5F2] dark:hover:bg-[#262230] transition-colors shrink-0 whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'コピー済' : 'コピー'}</span>
                  </button>
                </div>

                {mode === 'create' ? (
                  <button
                    type="button"
                    onClick={handleRegenerateId}
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#6B6678] dark:text-[#9892A8] hover:text-[#59487E] dark:hover:text-[#C5B7E3] transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>別のIDを生成</span>
                  </button>
                ) : confirmRegen ? (
                  <div className="flex items-center gap-2 text-[12px] pt-0.5">
                    <span className="text-[#8C5A2B] dark:text-[#DFB384]">
                      IDを変更すると旧IDで参照できなくなります。
                    </span>
                    <button
                      type="button"
                      onClick={handleRegenerateId}
                      className="font-medium text-[#A64242] dark:text-[#E58A8A] hover:underline whitespace-nowrap"
                    >
                      再発行する
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRegen(false)}
                      className="text-[#6B6678] dark:text-[#9892A8] hover:underline whitespace-nowrap"
                    >
                      中止
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRegen(true)}
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#6B6678] dark:text-[#9892A8] hover:text-[#59487E] dark:hover:text-[#C5B7E3] transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>IDを再発行</span>
                  </button>
                )}

                {mode === 'edit' && initialRecord && (
                  <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#7D788A] dark:text-[#8E889F] font-mono tabular-nums">
                    <span>作成 {formatDateTime(initialRecord.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>更新 {formatDateTime(initialRecord.updatedAt)}</span>
                  </div>
                )}
              </div>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-lg border border-[#E6C3C3] dark:border-[#5C3131] bg-[#FCF4F4] dark:bg-[#29191B] text-[12.5px] text-[#9E3B3B] dark:text-[#EDA3A3]">
                {error}
              </div>
            )}

            {/* Name fields (Kanji + Kana) */}
            <fieldset className="space-y-4">
              <legend className="text-[12.5px] font-semibold text-[#3C3847] dark:text-[#CFC9DE]">
                氏名
              </legend>
              <div className="grid grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="lastName" className="block text-[12px] text-[#6B6678] dark:text-[#9892A8]">
                    姓（漢字）
                  </label>
                  <input
                    id="lastName"
                    type="text"
                    maxLength={50}
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="山田"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-white dark:bg-[#131218] text-[14px] text-[#1D1B22] dark:text-[#F2F0F7] placeholder:text-[#A49EB3] dark:placeholder:text-[#5F5A6E] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/20 focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="firstName" className="block text-[12px] text-[#6B6678] dark:text-[#9892A8]">
                    名（漢字）
                  </label>
                  <input
                    id="firstName"
                    type="text"
                    maxLength={50}
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="太郎"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-white dark:bg-[#131218] text-[14px] text-[#1D1B22] dark:text-[#F2F0F7] placeholder:text-[#A49EB3] dark:placeholder:text-[#5F5A6E] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/20 focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="lastNameKana" className="block text-[12px] text-[#6B6678] dark:text-[#9892A8]">
                    せい（ふりがな）
                  </label>
                  <input
                    id="lastNameKana"
                    type="text"
                    maxLength={80}
                    value={lastNameKana}
                    onChange={(e) => setLastNameKana(e.target.value)}
                    placeholder="やまだ"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-white dark:bg-[#131218] text-[14px] text-[#1D1B22] dark:text-[#F2F0F7] placeholder:text-[#A49EB3] dark:placeholder:text-[#5F5A6E] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/20 focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="firstNameKana" className="block text-[12px] text-[#6B6678] dark:text-[#9892A8]">
                    めい（ふりがな）
                  </label>
                  <input
                    id="firstNameKana"
                    type="text"
                    maxLength={80}
                    value={firstNameKana}
                    onChange={(e) => setFirstNameKana(e.target.value)}
                    placeholder="たろう"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-white dark:bg-[#131218] text-[14px] text-[#1D1B22] dark:text-[#F2F0F7] placeholder:text-[#A49EB3] dark:placeholder:text-[#5F5A6E] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/20 focus:outline-none transition-colors"
                  />
                </div>
              </div>
              <div className="space-y-1.5 pt-0.5">
                <label htmlFor="email" className="block text-[12px] text-[#6B6678] dark:text-[#9892A8]">
                  メールアドレス（任意）
                </label>
                <input
                  id="email"
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="taro.yamada@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-white dark:bg-[#131218] text-[13.5px] font-mono text-[#1D1B22] dark:text-[#F2F0F7] placeholder:font-sans placeholder:text-[#A49EB3] dark:placeholder:text-[#5F5A6E] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/20 focus:outline-none transition-colors"
                />
              </div>
            </fieldset>

            {/* Affiliations (Hierarchical Multiple Groups) */}
            <fieldset className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <legend className="text-[12.5px] font-semibold text-[#3C3847] dark:text-[#CFC9DE]">
                    所属グループ（複数選択可）
                  </legend>
                  <p className="text-[11px] text-[#7D788A] dark:text-[#8E889F] mt-0.5">
                    下位グループを選ぶと上位グループにも自動で属します
                  </p>
                </div>
                {!showQuickGroup && (
                  <button
                    type="button"
                    onClick={() => setShowQuickGroup(true)}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#59487E] dark:text-[#C5B7E3] hover:underline shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>新規作成</span>
                  </button>
                )}
              </div>

              {showQuickGroup && (
                <div className="p-3 rounded-lg border border-[#705E97]/50 bg-[#F9F8FC] dark:bg-[#14131A] space-y-2.5">
                  <input
                    type="text"
                    value={quickGroupName}
                    maxLength={60}
                    onChange={(e) => setQuickGroupName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickCreateGroup();
                      }
                      if (e.key === 'Escape') {
                        setShowQuickGroup(false);
                        setQuickGroupName('');
                        setQuickGroupParentId(null);
                      }
                    }}
                    placeholder="新しいグループ名を入力..."
                    autoFocus
                    className="w-full px-3 py-2 rounded-lg border border-[#DCD8E5] dark:border-[#322E3E] bg-white dark:bg-[#18161F] text-[13px] text-[#1D1B22] dark:text-[#F2F0F7] focus:border-[#705E97] focus:outline-none focus:ring-2 focus:ring-[#705E97]/20"
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={quickGroupParentId ?? ''}
                      onChange={(e) =>
                        setQuickGroupParentId(e.target.value ? e.target.value : null)
                      }
                      aria-label="上位グループ"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#DCD8E5] dark:border-[#322E3E] bg-white dark:bg-[#18161F] text-[12px] text-[#1D1B22] dark:text-[#F2F0F7] focus:border-[#705E97] focus:outline-none"
                    >
                      <option value="">上位グループなし（最上位）</option>
                      {flatGroups.map((node) => (
                        <option key={node.group.id} value={node.group.id}>
                          {node.pathLabel}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleQuickCreateGroup}
                      className="px-3 py-1.5 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] text-white text-xs font-medium whitespace-nowrap"
                    >
                      追加
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickGroup(false);
                        setQuickGroupName('');
                        setQuickGroupParentId(null);
                      }}
                      className="p-1.5 rounded-lg text-[#6B6678] hover:bg-[#ECE9F2] dark:hover:bg-[#24212D]"
                      aria-label="キャンセル"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {groups.length === 0 ? (
                <p className="text-[12.5px] text-[#7D788A] dark:text-[#8E889F] py-2">
                  まだグループがありません。「新規作成」または左メニューから作成できます。
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="rounded-lg border border-[#E3DFEC] dark:border-[#2C2836] bg-white dark:bg-[#131218] divide-y divide-[#F1EEF6] dark:divide-[#211E2A] max-h-60 overflow-y-auto">
                    {flatGroups.map(({ group, depth }) => {
                      const isDirect = selectedGroupIds.includes(group.id);
                      const isInheritedOnly = inheritedOnlyIds.has(group.id);
                      const padClass = TREE_PAD_CLASSES[Math.min(depth, TREE_PAD_CLASSES.length - 1)];

                      return (
                        <button
                          key={group.id}
                          type="button"
                          onClick={() => toggleGroup(group.id)}
                          aria-pressed={isDirect}
                          className={`w-full flex items-center justify-between gap-2 ${padClass} pr-3 py-2 text-left text-[13px] transition-colors ${
                            isDirect
                              ? 'bg-[#705E97]/10 dark:bg-[#705E97]/22 text-[#3F3160] dark:text-[#EAE3FA] font-medium'
                              : isInheritedOnly
                              ? 'bg-[#705E97]/5 dark:bg-[#705E97]/12 text-[#5B4D7D] dark:text-[#BEB1DB]'
                              : 'text-[#4D4858] dark:text-[#B4AEC2] hover:bg-[#F7F5FB] dark:hover:bg-[#1B1923]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                isDirect
                                  ? 'bg-[#705E97] border-[#705E97] text-white'
                                  : isInheritedOnly
                                  ? 'bg-[#705E97]/40 border-[#705E97]/60 text-white'
                                  : 'border-[#CBC6D6] dark:border-[#423D50]'
                              }`}
                            >
                              {(isDirect || isInheritedOnly) && (
                                <Check className="w-3 h-3" strokeWidth={2.5} />
                              )}
                            </span>
                            <span className="truncate">{group.name}</span>
                          </span>
                          {isInheritedOnly && (
                            <span className="text-[11px] text-[#7D6EA3] dark:text-[#A99AC9] shrink-0 whitespace-nowrap">
                              上位自動
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {leafPathsPreview.length > 0 && (
                    <p className="text-[11.5px] text-[#6B6678] dark:text-[#9892A8] leading-relaxed">
                      所属：{leafPathsPreview.join(' · ')}
                    </p>
                  )}
                </div>
              )}
            </fieldset>

            {/* Memo */}
            <div className="space-y-1.5">
              <label
                htmlFor="memo"
                className="block text-[12.5px] font-semibold text-[#3C3847] dark:text-[#CFC9DE]"
              >
                メモ
              </label>
              <textarea
                id="memo"
                rows={4}
                maxLength={5000}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="出会った経緯や役職、連絡時の注意点など..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDD9E6] dark:border-[#302C3C] bg-white dark:bg-[#131218] text-[13.5px] leading-relaxed text-[#1D1B22] dark:text-[#F2F0F7] placeholder:text-[#A49EB3] dark:placeholder:text-[#5F5A6E] focus:border-[#705E97] focus:ring-2 focus:ring-[#705E97]/20 focus:outline-none resize-y transition-colors"
              />
            </div>

            {/* Bottom sticky submit bar inside form */}
            <div className="pt-4 border-t border-[#ECE9F2] dark:border-[#262330] flex items-center justify-between gap-3">
              <div>
                {mode === 'edit' && initialRecord && onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(initialRecord)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#A64242] dark:text-[#E58A8A] hover:bg-[#F9EDED] dark:hover:bg-[#2E1B1D] transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>削除</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-[#555061] dark:text-[#BDB7CC] hover:bg-[#EFEBF5] dark:hover:bg-[#24212D] transition-colors whitespace-nowrap"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  {mode === 'create' ? '登録する' : '保存する'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {cropSource && (
        <AvatarCropperModal
          imageSrc={cropSource}
          onCancel={() => setCropSource(null)}
          onConfirm={(croppedUrl) => {
            setPhotoDataUrl(croppedUrl);
            setCropSource(null);
          }}
        />
      )}
    </>
  );
}
