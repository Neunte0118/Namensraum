import type { GroupItem } from '../types/namensraum';

export interface FlatGroupNode {
  group: GroupItem;
  depth: number;
  hasChildren: boolean;
  pathNames: string[];
  pathLabel: string; // e.g. "会社 / 開発部 / フロントエンド"
  ancestorIds: string[]; // ordered from immediate parent up to root
}

/** Build a lookup map of group ID -> GroupItem */
export function buildGroupMap(groups: GroupItem[]): Map<string, GroupItem> {
  return new Map(groups.map((g) => [g.id, g]));
}

/** Build children map: parentId (or '__root__') -> sorted GroupItem[] */
const ROOT_KEY = '__root__';

export function buildChildrenMap(groups: GroupItem[]): Map<string, GroupItem[]> {
  const validIds = new Set(groups.map((g) => g.id));
  const map = new Map<string, GroupItem[]>();

  for (const group of groups) {
    const parentKey =
      group.parentId && group.parentId !== group.id && validIds.has(group.parentId)
        ? group.parentId
        : ROOT_KEY;
    const list = map.get(parentKey) ?? [];
    list.push(group);
    map.set(parentKey, list);
  }

  for (const list of map.values()) {
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
  }

  return map;
}

/** Return ancestor IDs from immediate parent up to root (cycle-safe) */
export function getAncestorIds(groupId: string, groupMap: Map<string, GroupItem>): string[] {
  const ancestors: string[] = [];
  const visited = new Set<string>([groupId]);
  let current = groupMap.get(groupId);

  while (current?.parentId) {
    const pid = current.parentId;
    if (visited.has(pid)) break;
    const parent = groupMap.get(pid);
    if (!parent) break;
    visited.add(pid);
    ancestors.push(pid);
    current = parent;
  }

  return ancestors;
}

/** Return all descendant IDs of a group (cycle-safe) */
export function getDescendantIds(
  groupId: string,
  childrenMap: Map<string, GroupItem[]>
): string[] {
  const result: string[] = [];
  const visited = new Set<string>([groupId]);
  const stack = [...(childrenMap.get(groupId) ?? [])];

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (visited.has(node.id)) continue;
    visited.add(node.id);
    result.push(node.id);
    const kids = childrenMap.get(node.id);
    if (kids) {
      for (const kid of kids) {
        stack.push(kid);
      }
    }
  }

  return result;
}

/** Return the path of GroupItems from root down to the target group */
export function getGroupPath(groupId: string, groupMap: Map<string, GroupItem>): GroupItem[] {
  const group = groupMap.get(groupId);
  if (!group) return [];
  const ancestors = getAncestorIds(groupId, groupMap)
    .map((id) => groupMap.get(id)!)
    .reverse();
  return [...ancestors, group];
}

/** Return human-readable hierarchical path string like "開発部 / フロントエンド班" */
export function getGroupPathLabel(
  groupId: string,
  groupMap: Map<string, GroupItem>,
  separator = ' / '
): string {
  return getGroupPath(groupId, groupMap)
    .map((g) => g.name)
    .join(separator);
}

/**
 * Given directly assigned group IDs, return all effective group IDs
 * including automatically inherited ancestor groups.
 */
export function getEffectiveGroupIds(
  directGroupIds: string[],
  groupMap: Map<string, GroupItem>
): Set<string> {
  const effective = new Set<string>();
  for (const gid of directGroupIds) {
    if (!groupMap.has(gid)) continue;
    effective.add(gid);
    for (const ancId of getAncestorIds(gid, groupMap)) {
      effective.add(ancId);
    }
  }
  return effective;
}

/**
 * Given directly assigned group IDs, return IDs that are ONLY inherited
 * via a selected descendant group (not directly assigned themselves).
 */
export function getInheritedOnlyGroupIds(
  directGroupIds: string[],
  groupMap: Map<string, GroupItem>
): Set<string> {
  const direct = new Set(directGroupIds.filter((id) => groupMap.has(id)));
  const inherited = new Set<string>();
  for (const gid of direct) {
    for (const ancId of getAncestorIds(gid, groupMap)) {
      if (!direct.has(ancId)) {
        inherited.add(ancId);
      }
    }
  }
  return inherited;
}

/**
 * Return the minimal display group IDs for a person:
 * drops any directly assigned group that is already an ancestor of another assigned group,
 * because displaying the descendant's full path (e.g. "開発部 / フロントエンド") already conveys it.
 */
export function getLeafDisplayGroupIds(
  directGroupIds: string[],
  groupMap: Map<string, GroupItem>
): string[] {
  const valid = Array.from(new Set(directGroupIds.filter((id) => groupMap.has(id))));
  const coveredAncestors = new Set<string>();
  for (const gid of valid) {
    for (const ancId of getAncestorIds(gid, groupMap)) {
      coveredAncestors.add(ancId);
    }
  }
  return valid.filter((gid) => !coveredAncestors.has(gid));
}

/** Flatten the hierarchy in pre-order traversal (safe against any cycles in imported data) */
export function flattenGroupTree(groups: GroupItem[]): FlatGroupNode[] {
  const groupMap = buildGroupMap(groups);
  const childrenMap = buildChildrenMap(groups);
  const result: FlatGroupNode[] = [];
  const visited = new Set<string>();

  const visit = (group: GroupItem, depth: number) => {
    if (visited.has(group.id)) return;
    visited.add(group.id);
    const children = childrenMap.get(group.id) ?? [];
    const path = getGroupPath(group.id, groupMap);
    const pathNames = path.map((g) => g.name);
    result.push({
      group,
      depth,
      hasChildren: children.length > 0,
      pathNames,
      pathLabel: pathNames.join(' / '),
      ancestorIds: getAncestorIds(group.id, groupMap),
    });
    for (const child of children) {
      visit(child, depth + 1);
    }
  };

  for (const root of childrenMap.get(ROOT_KEY) ?? []) {
    visit(root, 0);
  }

  // Fallback for any disconnected cycle nodes in malformed imports
  for (const group of groups) {
    if (!visited.has(group.id)) {
      visit(group, 0);
    }
  }

  return result;
}

/** Check whether setting `groupId.parentId = nextParentId` would create a cycle */
export function wouldCreateCycle(
  groupId: string,
  nextParentId: string | null,
  groups: GroupItem[]
): boolean {
  if (!nextParentId) return false;
  if (nextParentId === groupId) return true;
  const childrenMap = buildChildrenMap(groups);
  const descendants = new Set(getDescendantIds(groupId, childrenMap));
  return descendants.has(nextParentId);
}

/**
 * Normalize parentId links across a group array so that:
 * - missing/dangling/self parents become null
 * - cycles are cleanly broken by setting the back-edge parentId to null
 */
export function sanitizeGroupHierarchy(groups: GroupItem[]): GroupItem[] {
  const validIds = new Set(groups.map((g) => g.id));
  const map = new Map<string, GroupItem>(
    groups.map((g) => {
      const parentId =
        g.parentId && g.parentId !== g.id && validIds.has(g.parentId) ? g.parentId : null;
      return [g.id, { ...g, parentId }];
    })
  );

  for (const g of map.values()) {
    if (!g.parentId) continue;
    const seen = new Set<string>([g.id]);
    let currId: string | null = g.parentId;
    while (currId) {
      if (seen.has(currId)) {
        // Cycle detected: break edge at g
        g.parentId = null;
        break;
      }
      seen.add(currId);
      currId = map.get(currId)?.parentId ?? null;
    }
  }

  return Array.from(map.values());
}
