"use client";

import { useState } from "react";
import {
  INGREDIENT_CATEGORIES,
  categoryOf,
  type Ingredient,
  type IngredientCategory,
} from "../lib/recipes";
import Dialog from "./Dialog";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

/** Value passed to `onSelect` when the person wants to create a new ingredient. */
export const NEW_INGREDIENT = "__new__";

const labelOf = (id: IngredientCategory) =>
  INGREDIENT_CATEGORIES.find((c) => c.id === id)?.label ?? id;

/** Pick exactly one category (used when creating or editing an ingredient). */
export function CategoryField({
  value,
  onChange,
}: {
  value: IngredientCategory;
  onChange: (category: IngredientCategory) => void;
}) {
  return (
    <div role="group" aria-label="Catégorie" className="flex flex-wrap gap-1.5">
      {INGREDIENT_CATEGORIES.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={value === c.id}
          onClick={() => onChange(c.id)}
          className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${focusRing} ${
            value === c.id
              ? "border-white bg-white text-neutral-900"
              : "border-white/25 text-neutral-300 hover:border-white/50"
          }`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/**
 * List of ingredients to choose from. The buttons at the top work like a multiselect:
 * tap a category to show only that one, tap several to show all of them, tap again to
 * remove one. With nothing selected, every ingredient is shown.
 */
export default function IngredientPicker({
  sorted,
  value,
  onSelect,
  onClose,
}: {
  /** Ingredients sorted by name */
  sorted: [string, Ingredient][];
  /** Currently chosen ingredient id (or NEW_INGREDIENT, or "") */
  value: string;
  /** Called with an ingredient id, or NEW_INGREDIENT. The caller closes the picker. */
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const [active, setActive] = useState<IngredientCategory[]>([]);

  const toggle = (c: IngredientCategory) =>
    setActive((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  const shown =
    active.length === 0
      ? sorted
      : sorted.filter(([id, ing]) => active.includes(categoryOf(id, ing)));

  return (
    <Dialog label="Choisir un ingrédient" onClose={onClose}>
      <p className="px-3 pb-2 pt-2 text-base">Choisir un ingrédient</p>

      <div role="group" aria-label="Catégories" className="flex flex-wrap gap-1.5 px-1 pb-3">
        {INGREDIENT_CATEGORIES.map((c) => {
          const on = active.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(c.id)}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${focusRing} ${
                on
                  ? "border-white bg-white text-neutral-900"
                  : "border-white/25 text-neutral-300 hover:border-white/50"
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      <ul className="mb-2 max-h-[42dvh] overflow-y-auto overscroll-contain rounded-lg border border-white/10">
        {shown.map(([id, ing]) => (
          <li key={id} className="border-b border-white/5 last:border-b-0">
            <button
              type="button"
              aria-pressed={value === id}
              onClick={() => onSelect(id)}
              className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-base transition-colors ${focusRing} ${
                value === id ? "bg-white/10 text-white" : "text-neutral-200 hover:bg-white/5"
              }`}
            >
              <span
                className="h-5 w-5 shrink-0 rounded-full border border-white/30"
                style={{ backgroundColor: ing.color }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate">{ing.name}</span>
              {active.length !== 1 && (
                <span className="shrink-0 text-xs text-neutral-500">
                  {labelOf(categoryOf(id, ing))}
                </span>
              )}
            </button>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-3 py-3 text-sm text-neutral-500">Aucun ingrédient dans ce filtre.</li>
        )}
      </ul>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => onSelect(NEW_INGREDIENT)}
          className={`w-full rounded-lg border border-dashed border-white/30 px-4 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
        >
          ＋ Nouvel ingrédient…
        </button>
        <button
          type="button"
          onClick={onClose}
          className={`w-full rounded-lg border border-white/25 px-4 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
        >
          Annuler
        </button>
      </div>
    </Dialog>
  );
}