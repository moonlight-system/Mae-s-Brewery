"use client";

import { useState } from "react";
import { flattenFolders, type Organisation } from "../lib/organize";
import Dialog from "./Dialog";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
const button = `w-full rounded-lg px-4 py-3 text-center text-base ${focusRing}`;
const primary = `${button} bg-white font-medium text-neutral-900 hover:bg-neutral-200 disabled:opacity-40`;
const secondary = `${button} border border-white/25 text-neutral-200 hover:bg-white/5`;
const field =
  "w-full rounded-lg border border-white/15 bg-[#171717] px-3 py-2.5 text-base text-neutral-100 placeholder:text-neutral-600 focus:border-white/50 focus:outline-none";

export type FolderDialogState =
  /** parent = the folder to create it in (null = top level) */
  | { kind: "create"; parent: string | null }
  | { kind: "rename"; id: string }
  | { kind: "delete"; id: string }
  | { kind: "move"; recipeId: string }
  | { kind: "moveFolder"; id: string }
  | null;

function NameDialog({
  title,
  initial,
  onSubmit,
  onClose,
}: {
  title: string;
  initial: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const ok = name.trim().length > 0;
  return (
    <Dialog label={title} onClose={onClose}>
      <p className="px-3 pb-3 pt-2 text-base">{title}</p>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && ok) onSubmit(name.trim());
        }}
        placeholder="Nom du dossier"
        aria-label="Nom du dossier"
        className={field}
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className={secondary}>
          Annuler
        </button>
        <button type="button" disabled={!ok} onClick={() => onSubmit(name.trim())} className={primary}>
          OK
        </button>
      </div>
    </Dialog>
  );
}

export default function FolderDialogs({
  state,
  org,
  recipeName,
  onClose,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onMoveFolder,
}: {
  state: FolderDialogState;
  org: Organisation;
  /** Name of the recipe being moved */
  recipeName?: string;
  onClose: () => void;
  onCreate: (name: string, parent: string | null) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onMove: (recipeId: string, folderId: string | null) => void;
  onMoveFolder: (id: string, parent: string | null) => void;
}) {
  if (!state) return null;

  const row = (active: boolean) =>
    `flex w-full items-center justify-between rounded-lg px-4 py-3 text-left text-base ${focusRing} ${
      active ? "bg-white/10 text-white" : "text-neutral-200 hover:bg-white/5"
    }`;
  const indent = (depth: number) => ({ paddingLeft: `${1 + depth * 1.25}rem` });

  if (state.kind === "create") {
    const parent = state.parent ? org.folders[state.parent] : undefined;
    return (
      <NameDialog
        title={parent ? `Nouveau dossier dans « ${parent.name} »` : "Nouveau dossier"}
        initial=""
        onSubmit={(name) => onCreate(name, parent ? state.parent : null)}
        onClose={onClose}
      />
    );
  }

  if (state.kind === "rename") {
    const folder = org.folders[state.id];
    if (!folder) return null;
    return (
      <NameDialog
        key={state.id}
        title="Renommer le dossier"
        initial={folder.name}
        onSubmit={(name) => onRename(state.id, name)}
        onClose={onClose}
      />
    );
  }

  if (state.kind === "delete") {
    const folder = org.folders[state.id];
    if (!folder) return null;
    return (
      <Dialog label="Supprimer le dossier" onClose={onClose}>
        <p className="px-3 pb-1 pt-2 text-base">Supprimer «&nbsp;{folder.name}&nbsp;» ?</p>
        <p className="px-3 pb-3 text-sm text-neutral-400">
          Son contenu (recettes et sous-dossiers) n’est pas supprimé : il remonte d’un niveau.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className={secondary}>
            Annuler
          </button>
          <button
            type="button"
            onClick={() => onDelete(state.id)}
            className={`${button} bg-red-500 font-medium text-white hover:bg-red-400`}
          >
            Supprimer
          </button>
        </div>
      </Dialog>
    );
  }

  if (state.kind === "moveFolder") {
    const folder = org.folders[state.id];
    if (!folder) return null;
    const current = folder.parent ?? null;
    // A folder can't go inside itself or inside one of its own sub-folders
    const options = flattenFolders(org, new Set([state.id]));
    return (
      <Dialog label="Déplacer le dossier" onClose={onClose}>
        <p className="truncate px-3 pb-2 pt-2 text-sm text-neutral-400">
          Déplacer «&nbsp;{folder.name}&nbsp;» dans…
        </p>
        <div className="max-h-[55dvh] overflow-y-auto overscroll-contain">
          <button type="button" onClick={() => onMoveFolder(state.id, null)} className={row(current === null)}>
            Aucun (niveau principal) {current === null && "✓"}
          </button>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onMoveFolder(state.id, o.id)}
              className={row(current === o.id)}
              style={indent(o.depth)}
            >
              <span className="truncate">{o.name}</span>
              {current === o.id && "✓"}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className={`${secondary} mt-2`}>
          Annuler
        </button>
      </Dialog>
    );
  }

  // move a recipe
  const current = org.recipeFolder[state.recipeId] ?? null;
  const options = flattenFolders(org);

  return (
    <Dialog label="Déplacer vers un dossier" onClose={onClose}>
      <p className="truncate px-3 pb-2 pt-2 text-sm text-neutral-400">
        Déplacer «&nbsp;{recipeName}&nbsp;»
      </p>
      <div className="max-h-[55dvh] overflow-y-auto overscroll-contain">
        <button type="button" onClick={() => onMove(state.recipeId, null)} className={row(current === null)}>
          Aucun dossier {current === null && "✓"}
        </button>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => onMove(state.recipeId, o.id)}
            className={row(current === o.id)}
            style={indent(o.depth)}
          >
            <span className="truncate">{o.name}</span>
            {current === o.id && "✓"}
          </button>
        ))}
        {options.length === 0 && (
          <p className="px-4 py-2 text-sm text-neutral-500">
            Créez d’abord un dossier avec « Nouveau dossier ».
          </p>
        )}
      </div>
      <button type="button" onClick={onClose} className={`${secondary} mt-2`}>
        Annuler
      </button>
    </Dialog>
  );
}