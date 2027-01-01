export interface GroupItem {
  id: string;
  name: string;
  parentId: string | null; // Parent group ID for hierarchy (null = top-level)
  createdAt: string; // ISO 8601
}

export interface PersonRecord {
  id: string; // Format: namensraum_XXXXXXXX (8 lowercase a-z0-9 chars)
  lastName: string; // 姓（漢字）
  firstName: string; // 名（漢字）
  lastNameKana: string; // せい（ふりがな）
  firstNameKana: string; // めい（ふりがな）
  email: string; // メールアドレス（任意）
  photoDataUrl: string | null; // Square cropped JPEG Data URL
  groupIds: string[]; // Affiliation group IDs (multiple allowed)
  memo: string;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface BackupPayload {
  app: 'Namensraum';
  version: 1;
  exportedAt: string;
  groups: GroupItem[];
  records: PersonRecord[];
}

export type SortOption = 'createdDesc' | 'createdAsc' | 'kanaAsc' | 'idAsc';
export type ViewMode = 'list' | 'grid';
export type FilterKey = 'all' | 'ungrouped' | string;
export type ImportMode = 'merge-skip' | 'merge-overwrite' | 'replace';

export interface ImportPreview {
  payload: BackupPayload;
  newRecordsCount: number;
  duplicateRecordsCount: number;
  skippedInvalidRecords: number;
  newGroupsCount: number;
  existingGroupsCount: number;
}
