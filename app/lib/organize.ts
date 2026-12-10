export type Folder = {
  name: string;
  /** Id of the folder that contains this one (absent = top level) */
  parent?: string;
};

export type Organisation = {
  folders: Record<string, Folder>;
  /** Display order of the folders (siblings keep their relative order from this list) */
  folderOrder: string[];
  /** recipe id -> folder id (absent = not in a folder) */
  recipeFolder: Record<string, string>;
  /** Display order of recipes (ids not listed come after, in their default order) */
  recipeOrder: string[];
};

export const EMPTY_ORG: Organisation = {
  folders: {},
  folderOrder: [],
  recipeFolder: {},
  recipeOrder: [],
};

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Reads stored data defensively. */
export function cleanOrganisation(raw: unknown): Organisation {
  if (!isRec(raw)) return EMPTY_ORG;

  const folders: Record<string, Folder> = {};
  if (isRec(raw.folders)) {
    for (const [id, f] of Object.entries(raw.folders)) {
      if (isRec(f) && typeof f.name === "string") {
        folders[id] =
          typeof f.parent === "string" ? { name: f.name, parent: f.parent } : { name: f.name };
      }
    }
  }

  // A parent that doesn't exist, or a loop of parents, puts the folder back at the top level
  for (const id of Object.keys(folders)) {
    const p = folders[id].parent;
    if (p !== undefined && (!has(folders, p) || p === id)) delete folders[id].parent;
  }
  for (const id of Object.keys(folders)) {
    const seen = new Set([id]);
    let cur = folders[id].parent;
    while (cur !== undefined) {
      if (seen.has(cur)) {
        delete folders[id].parent;
        break;
      }
      seen.add(cur);
      cur = folders[cur].parent;
    }
  }

  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

  const recipeFolder: Record<string, string> = {};
  if (isRec(raw.recipeFolder)) {
    for (const [r, f] of Object.entries(raw.recipeFolder)) {
      if (typeof f === "string" && has(folders, f)) recipeFolder[r] = f;
    }
  }

  return {
    folders,
    folderOrder: strings(raw.folderOrder).filter((id) => has(folders, id)),
    recipeFolder,
    recipeOrder: strings(raw.recipeOrder),
  };
}

/* ---------- Reading ---------- */

export function sortByOrder(ids: string[], order: string[]): string[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return ids
    .map((id, i) => ({ id, k: pos.get(id) ?? order.length + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.id);
}

function allFolderIds(org: Organisation): string[] {
  return [
    ...org.folderOrder,
    ...Object.keys(org.folders).filter((id) => !org.folderOrder.includes(id)),
  ];
}

/** Folders directly inside `parent` (null = top level), in display order. */
export function childFolderIds(org: Organisation, parent: string | null): string[] {
  return allFolderIds(org).filter((id) => (org.folders[id].parent ?? null) === parent);
}

/** Every folder below `id`, at any depth. */
export function descendantIds(org: Organisation, id: string): string[] {
  const out: string[] = [];
  const walk = (p: string) => {
    for (const child of childFolderIds(org, p)) {
      out.push(child);
      walk(child);
    }
  };
  walk(id);
  return out;
}

/** All folders in tree order, with their depth (for lists with indentation). */
export function flattenFolders(
  org: Organisation,
  exclude?: Set<string>
): { id: string; name: string; depth: number }[] {
  const out: { id: string; name: string; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const id of childFolderIds(org, parent)) {
      if (exclude?.has(id)) continue; // also skips everything below it
      out.push({ id, name: org.folders[id].name, depth });
      walk(id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export type FolderNode = {
  id: string;
  name: string;
  /** Recipes directly in this folder */
  ids: string[];
  children: FolderNode[];
  /** Recipes in this folder and in all the folders below it */
  total: number;
};

export function buildTree(ids: string[], org: Organisation, keepEmptyFolders: boolean) {
  const ordered = sortByOrder(ids, org.recipeOrder);

  const build = (parent: string | null): FolderNode[] =>
    childFolderIds(org, parent)
      .map((id) => {
        const own = ordered.filter((r) => org.recipeFolder[r] === id);
        const children = build(id);
        return {
          id,
          name: org.folders[id].name,
          ids: own,
          children,
          total: own.length + children.reduce((sum, c) => sum + c.total, 0),
        };
      })
      .filter((n) => keepEmptyFolders || n.total > 0);

  const loose = ordered.filter((r) => !org.recipeFolder[r]);
  return { folders: build(null), loose };
}

/* ---------- Changing ---------- */

export function createFolder(
  org: Organisation,
  name: string,
  parent: string | null = null
): Organisation {
  const id = `folder-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const folder: Folder = parent && has(org.folders, parent) ? { name, parent } : { name };
  return {
    ...org,
    folders: { ...org.folders, [id]: folder },
    folderOrder: [...allFolderIds(org), id],
  };
}

export function renameFolder(org: Organisation, id: string, name: string): Organisation {
  if (!has(org.folders, id)) return org;
  return { ...org, folders: { ...org.folders, [id]: { ...org.folders[id], name } } };
}

/** What a deleted folder contained (recipes and folders) moves up one level. */
export function deleteFolder(org: Organisation, id: string): Organisation {
  if (!has(org.folders, id)) return org;
  const target = org.folders[id].parent;

  const folders: Record<string, Folder> = {};
  for (const [fid, f] of Object.entries(org.folders)) {
    if (fid === id) continue;
    if (f.parent === id) folders[fid] = target ? { name: f.name, parent: target } : { name: f.name };
    else folders[fid] = f;
  }

  const recipeFolder: Record<string, string> = {};
  for (const [r, f] of Object.entries(org.recipeFolder)) {
    if (f !== id) recipeFolder[r] = f;
    else if (target) recipeFolder[r] = target;
  }

  return {
    ...org,
    folders,
    folderOrder: org.folderOrder.filter((f) => f !== id),
    recipeFolder,
  };
}

export function moveToFolder(org: Organisation, recipeId: string, folderId: string | null): Organisation {
  const recipeFolder = { ...org.recipeFolder };
  if (folderId && has(org.folders, folderId)) recipeFolder[recipeId] = folderId;
  else delete recipeFolder[recipeId];
  return { ...org, recipeFolder };
}

/** Swaps a recipe with its neighbour among `siblings` (the ids shown together, in order). */
export function moveRecipe(
  org: Organisation,
  allIds: string[],
  id: string,
  siblings: string[],
  delta: -1 | 1
): Organisation {
  const i = siblings.indexOf(id);
  const other = siblings[i + delta];
  if (i < 0 || !other) return org;
  const full = sortByOrder(allIds, org.recipeOrder);
  const a = full.indexOf(id);
  const b = full.indexOf(other);
  [full[a], full[b]] = [full[b], full[a]];
  return { ...org, recipeOrder: full };
}

/** Moves a folder up or down among the folders next to it. */
export function moveFolder(org: Organisation, id: string, delta: -1 | 1): Organisation {
  if (!has(org.folders, id)) return org;
  const siblings = childFolderIds(org, org.folders[id].parent ?? null);
  const i = siblings.indexOf(id);
  const other = siblings[i + delta];
  if (i < 0 || !other) return org;
  const order = allFolderIds(org);
  const a = order.indexOf(id);
  const b = order.indexOf(other);
  [order[a], order[b]] = [order[b], order[a]];
  return { ...org, folderOrder: order };
}

/** Puts a folder inside another one (null = top level). Refused when it would loop. */
export function moveFolderTo(org: Organisation, id: string, parent: string | null): Organisation {
  if (!has(org.folders, id)) return org;
  if (parent !== null) {
    if (!has(org.folders, parent) || parent === id) return org;
    if (descendantIds(org, id).includes(parent)) return org;
  }
  const name = org.folders[id].name;
  return {
    ...org,
    folders: { ...org.folders, [id]: parent ? { name, parent } : { name } },
    folderOrder: [...allFolderIds(org).filter((f) => f !== id), id],
  };
}