import type { GroupItem, PersonRecord } from '../types/namensraum';

const DB_NAME = 'namensraum-db';
const DB_VERSION = 1;
const RECORDS_STORE = 'records';
const GROUPS_STORE = 'groups';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RECORDS_STORE)) {
        db.createObjectStore(RECORDS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(GROUPS_STORE)) {
        db.createObjectStore(GROUPS_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB を開けませんでした'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('データベース処理に失敗しました'));
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('トランザクションに失敗しました'));
    tx.onabort = () => reject(tx.error ?? new Error('トランザクションが中断されました'));
  });
}

export async function loadAllData(): Promise<{ records: PersonRecord[]; groups: GroupItem[] }> {
  const db = await openDatabase();
  const tx = db.transaction([RECORDS_STORE, GROUPS_STORE], 'readonly');
  const [records, groups] = await Promise.all([
    requestToPromise(tx.objectStore(RECORDS_STORE).getAll() as IDBRequest<PersonRecord[]>),
    requestToPromise(tx.objectStore(GROUPS_STORE).getAll() as IDBRequest<GroupItem[]>),
  ]);
  db.close();
  const normalizedGroups: GroupItem[] = (groups ?? [])
    .map((g) => ({
      ...g,
      parentId: typeof g.parentId === 'string' && g.parentId ? g.parentId : null,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const normalizedRecords: PersonRecord[] = (records ?? []).map((r) => ({
    ...r,
    email: typeof r.email === 'string' ? r.email : '',
  }));
  return {
    records: normalizedRecords,
    groups: normalizedGroups,
  };
}

export async function saveRecord(record: PersonRecord, previousId?: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(RECORDS_STORE, 'readwrite');
  const store = tx.objectStore(RECORDS_STORE);
  if (previousId && previousId !== record.id) {
    store.delete(previousId);
  }
  store.put(record);
  await txComplete(tx);
  db.close();
}

export async function deleteRecord(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(RECORDS_STORE, 'readwrite');
  tx.objectStore(RECORDS_STORE).delete(id);
  await txComplete(tx);
  db.close();
}

export async function saveGroup(group: GroupItem): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(GROUPS_STORE, 'readwrite');
  tx.objectStore(GROUPS_STORE).put(group);
  await txComplete(tx);
  db.close();
}

export async function deleteGroupAndUnlink(
  groupId: string
): Promise<{ records: PersonRecord[]; groups: GroupItem[] }> {
  const db = await openDatabase();
  const tx = db.transaction([GROUPS_STORE, RECORDS_STORE], 'readwrite');
  const groupsStore = tx.objectStore(GROUPS_STORE);
  const recordsStore = tx.objectStore(RECORDS_STORE);

  const allGroups = await requestToPromise(
    groupsStore.getAll() as IDBRequest<GroupItem[]>
  );
  const target = allGroups.find((g) => g.id === groupId);
  const promotedParentId = target?.parentId ?? null;

  groupsStore.delete(groupId);

  const updatedGroups: GroupItem[] = allGroups
    .filter((g) => g.id !== groupId)
    .map((g) => {
      const normalizedParent =
        typeof g.parentId === 'string' && g.parentId ? g.parentId : null;
      if (normalizedParent === groupId) {
        const next: GroupItem = { ...g, parentId: promotedParentId };
        groupsStore.put(next);
        return next;
      }
      return { ...g, parentId: normalizedParent };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const allRecords = await requestToPromise(
    recordsStore.getAll() as IDBRequest<PersonRecord[]>
  );
  const updatedRecords = allRecords.map((rec) => {
    if (rec.groupIds.includes(groupId)) {
      const next: PersonRecord = {
        ...rec,
        groupIds: rec.groupIds.filter((id) => id !== groupId),
        updatedAt: new Date().toISOString(),
      };
      recordsStore.put(next);
      return next;
    }
    return rec;
  });

  await txComplete(tx);
  db.close();
  return { records: updatedRecords, groups: updatedGroups };
}

export async function replaceAllData(records: PersonRecord[], groups: GroupItem[]): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([RECORDS_STORE, GROUPS_STORE], 'readwrite');
  const recordsStore = tx.objectStore(RECORDS_STORE);
  const groupsStore = tx.objectStore(GROUPS_STORE);

  recordsStore.clear();
  groupsStore.clear();

  for (const g of groups) {
    groupsStore.put(g);
  }
  for (const r of records) {
    recordsStore.put(r);
  }

  await txComplete(tx);
  db.close();
}
