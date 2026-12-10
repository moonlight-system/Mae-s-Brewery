"use client";

import { useEffect, useState } from "react";
import {
  MAX_DESCRIPTION,
  MAX_QUANTITY_TEXT,
  MAX_RATING,
  applyOrder,
  type Cocktail,
  type Ingredient,
  type IngredientCategory,
  type QuantityChange,
  type Step,
  type StepMode,
  type Variant,
} from "../lib/recipes";
import ColorPicker from "./ColorPicker";
import IngredientPicker, { CategoryField, NEW_INGREDIENT } from "./IngredientPicker";
import { useBackHandler } from "../lib/backStack";
import GlassPicker from "./GlassPicker";
import { defaultGlass, type GlassId } from "../lib/glasses";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

const field =
  "w-full rounded-lg border border-white/15 bg-[#171717] px-3 py-2.5 text-base text-neutral-100 [color-scheme:dark] placeholder:text-neutral-600 focus:border-white/50 focus:outline-none";

const smallLabel = "text-xs font-medium uppercase tracking-wide text-neutral-400";

const NEW = NEW_INGREDIENT; // value of an ingredient choice for "create a new ingredient"
const STEP_REF = "step:"; // "from" value for an ingredient that is created in this same form
const BASE_KEY = "b:"; // key of a step of the base recipe, in a variant's order
const ADDED_KEY = "a:"; // key of a step added by the variant, in its order
// "" = no unit: then the quantity can be a number or any text ("3-4 feuilles")
const UNITS = ["cl", "ml", "g", "%", ""];
const MODES = [
  ["quantity", "Quantité"],
  ["top", "Compléter"],
  ["thin", "Fine couche"],
] as const;
const ACTION_SUGGESTIONS = [
  "Écraser",
  "Secouer",
  "Mélanger",
  "Filtrer",
  "Enflammer",
  "Brûler",
];

const has = (obj: object, key: string) =>
  Object.prototype.hasOwnProperty.call(obj, key);

/* ---------- Form state ---------- */

/** An ingredient choice: an existing one, or a new one to create (name + color + categories). */
type IngredientRef = {
  ingredient: string; // ingredient id, NEW, or "" when nothing is chosen yet
  newName: string;
  newColor: string;
  newCategories: IngredientCategory[];
};

/** An amount, kept as strings so the inputs can be edited freely. */
type Amount = {
  /** "quantity" = an amount, "top" = fills a quarter of the glass, "thin" = a thin layer */
  mode: "quantity" | "top" | "thin";
  /** A number, or free text when there is no unit */
  quantity: string;
  unit: string;
};

/** One step of the form. */
type Draft = IngredientRef &
  Amount & {
    uid: string;
    kind: "ingredient" | "action";
    action: string;
    /** Shown with "(optionnel)" next to the ingredient's name */
    optional: boolean;
  };

/** "Replace `from` with `ingredient`" in a variant. */
type Replacement = IngredientRef & {
  uid: string;
  from: string; // ingredient id of the recipe, or STEP_REF + uid of a step with a new ingredient
};

/** "Take `from` out" in a variant. */
type Removal = {
  uid: string;
  from: string;
};

/** "Change the amount of `from`" in a variant. */
type QuantityEdit = Amount & {
  uid: string;
  from: string;
};

type VariantDraft = {
  uid: string;
  id?: string; // kept when editing an existing variant
  name: string;
  description: string;
  replacements: Replacement[];
  removals: Removal[];
  changes: QuantityEdit[];
  added: Draft[]; // steps added at the end of the recipe
  /** Step keys (BASE_KEY / ADDED_KEY + uid) in the order wanted; empty = natural order */
  order: string[];
  /** Order of a variant that redefines all the steps: kept as it is, not editable here */
  storedOrder?: number[];
  stepsOverride?: Step[]; // a variant that redefines all the steps: kept, not editable here
};

let uidCounter = 0;
const nextUid = () => `item-${++uidCounter}`;

const blankRef = (): IngredientRef => ({
  ingredient: "",
  newName: "",
  newColor: "#cccccc",
  newCategories: ["other"],
});

const blankAmount = (): Amount => ({ mode: "quantity", quantity: "", unit: "cl" });

function blank(kind: Draft["kind"]): Draft {
  return {
    uid: nextUid(),
    kind,
    ...blankRef(),
    ...blankAmount(),
    action: "",
    optional: false,
  };
}

/** The text and unit shown in the form for a saved quantity (a number or a text). */
function amountFields(a: { quantity?: number; quantityText?: string; unit?: string }) {
  const hasQuantity = a.quantity !== undefined || a.quantityText !== undefined;
  return {
    quantity: a.quantityText ?? (a.quantity !== undefined ? String(a.quantity) : ""),
    unit: a.unit ?? (hasQuantity ? "" : "cl"),
  };
}

function toDrafts(steps: Step[]): Draft[] {
  return steps.map((s) =>
    s.type === "action"
      ? { ...blank("action"), action: s.action }
      : {
          ...blank("ingredient"),
          ingredient: s.ingredient,
          mode: s.mode ?? "quantity",
          ...amountFields(s),
          optional: s.optional ?? false,
        }
  );
}

function toVariantDrafts(
  variants: Record<string, Variant>,
  baseDrafts: Draft[]
): VariantDraft[] {
  return Object.entries(variants).map(([id, v]) => {
    const added = toDrafts(v.add ?? []);

    // A stored order is a list of positions; the form keeps it as stable step keys
    let order: string[] = [];
    if (v.order && v.order.length > 0 && !v.steps) {
      const gone = new Set(v.remove ?? []);
      const keys = [
        ...baseDrafts
          .filter((d) => !(d.kind === "ingredient" && gone.has(d.ingredient)))
          .map((d) => BASE_KEY + d.uid),
        ...added.map((d) => ADDED_KEY + d.uid),
      ];
      order = applyOrder(keys, v.order);
    }

    return {
      uid: nextUid(),
      id,
      name: v.name,
      description: v.description ?? "",
      replacements: Object.entries(v.replace ?? {}).map(([from, to]) => ({
        uid: nextUid(),
        from,
        ...blankRef(),
        ingredient: to,
      })),
      removals: (v.remove ?? []).map((from) => ({ uid: nextUid(), from })),
      changes: Object.entries(v.quantities ?? {}).map(([from, c]) => ({
        uid: nextUid(),
        from,
        mode: c.mode ?? "quantity",
        ...amountFields(c),
      })),
      added,
      order,
      storedOrder: v.steps ? v.order : undefined,
      stepsOverride: v.steps,
    };
  });
}

/* ---------- Turning the form into a recipe ---------- */

class FormError extends Error {}

type BuildContext = {
  stamp: string;
  created: number;
  newIngredients: Record<string, Ingredient>;
  stepIds: Map<string, string>; // step uid -> the ingredient id that step ended up with
};

/** The id of the chosen ingredient. A new ingredient gets its id (and is registered) here. */
function resolveIngredient(ref: IngredientRef, ctx: BuildContext, label: string): string {
  if (!ref.ingredient) throw new FormError(`${label} : choisissez un ingrédient.`);
  if (ref.ingredient !== NEW) return ref.ingredient;

  const name = ref.newName.trim();
  if (!name) throw new FormError(`${label} : donnez un nom au nouvel ingrédient.`);
  const id = `custom-${ctx.stamp}-${ctx.created++}`;
  ctx.newIngredients[id] = { name, color: ref.newColor, categories: ref.newCategories };
  return id;
}

/** The id of the recipe ingredient that a variant changes (replaces, removes, re-doses). */
function resolveFrom(
  from: string,
  label: string,
  ctx: BuildContext,
  baseIds: Set<string>,
  ingredients: Record<string, Ingredient>
): string {
  if (!from) throw new FormError(`${label} : choisissez l’ingrédient concerné.`);
  if (from.startsWith(STEP_REF)) {
    const id = ctx.stepIds.get(from.slice(STEP_REF.length));
    if (!id) throw new FormError(`${label} : l’ingrédient concerné n’existe plus.`);
    return id;
  }
  if (!baseIds.has(from)) {
    throw new FormError(
      `${label} : « ${ingredients[from]?.name ?? from} » n’est plus dans la recette.`
    );
  }
  return from;
}

/**
 * Reads an amount: a layer mode, a quantity with its unit (a "%" is a share of the glass),
 * a free text (no unit), or nothing (no quantity given).
 */
function parseAmount(
  a: Amount,
  label: string
): { mode?: StepMode; quantity?: number; quantityText?: string; unit?: string } {
  if (a.mode !== "quantity") return { mode: a.mode };

  const raw = a.quantity.trim();
  if (!raw) {
    if (a.unit === "%") throw new FormError(`${label} : indiquez le pourcentage.`);
    return {};
  }

  const numeric = raw.replace(",", ".");
  const isNumber = /^\d+(\.\d+)?$/.test(numeric);

  if (!a.unit) {
    if (!isNumber) return { quantityText: raw.slice(0, MAX_QUANTITY_TEXT) };
    const n = Number(numeric);
    if (n <= 0) throw new FormError(`${label} : quantité invalide.`);
    return { quantity: n };
  }

  const quantity = Number(numeric);
  if (!isNumber || !Number.isFinite(quantity) || quantity <= 0) {
    throw new FormError(
      `${label} : quantité invalide (du texte n’est possible que sans unité).`
    );
  }
  if (a.unit === "%" && quantity > 100) {
    throw new FormError(`${label} : le pourcentage doit être entre 0 et 100.`);
  }
  return { quantity, unit: a.unit };
}

/** A built step, with the uid of the form step it comes from. */
type Built = { uid: string; step: Step };

function buildSteps(
  drafts: Draft[],
  ctx: BuildContext,
  labelOf: (index: number) => string
): Built[] {
  const built: Built[] = [];

  drafts.forEach((d, i) => {
    const label = labelOf(i);

    if (d.kind === "action") {
      const action = d.action.trim();
      if (action) built.push({ uid: d.uid, step: { type: "action", action } });
      return;
    }

    const ingredientId = resolveIngredient(d, ctx, label);
    ctx.stepIds.set(d.uid, ingredientId);

    built.push({
      uid: d.uid,
      step: {
        type: "ingredient",
        ingredient: ingredientId,
        ...parseAmount(d, label),
        ...(d.optional ? { optional: true } : {}),
      },
    });
  });

  return built;
}

/* ---------- Small pieces ---------- */

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

function IconButton({
  label,
  path,
  onClick,
  disabled,
}: {
  label: string;
  path: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 disabled:opacity-25 disabled:hover:bg-transparent ${focusRing}`}
    >
      <Icon path={path} />
    </button>
  );
}

/**
 * A button that looks like the old dropdown. It opens the grouped ingredient list;
 * "new ingredient" (name + color + categories) is offered at the bottom of that list.
 */
function IngredientSelect({
  value,
  onChange,
  ingredients,
  sorted,
  label,
}: {
  value: IngredientRef;
  onChange: (changes: Partial<IngredientRef>) => void;
  ingredients: Record<string, Ingredient>;
  sorted: [string, Ingredient][];
  label: string;
}) {
  const [open, setOpen] = useState(false);

  const swatch =
    value.ingredient === NEW ? value.newColor : ingredients[value.ingredient]?.color;
  const current =
    value.ingredient === NEW
      ? value.newName.trim() || "Nouvel ingrédient"
      : value.ingredient
        ? (ingredients[value.ingredient]?.name ?? value.ingredient)
        : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span
          className="h-6 w-6 shrink-0 rounded-full border border-white/30"
          style={{ backgroundColor: swatch ?? "transparent" }}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={label}
          aria-haspopup="dialog"
          className={`${field} flex min-w-0 items-center justify-between gap-2 text-left ${focusRing}`}
        >
          <span className={`min-w-0 truncate ${current ? "" : "text-neutral-600"}`}>
            {current ?? "Choisir un ingrédient…"}
          </span>
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4 shrink-0 text-neutral-400"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>

      {value.ingredient === NEW && (
        <>
          <div className="flex items-center gap-2">
            <input
              value={value.newName}
              onChange={(e) => onChange({ newName: e.target.value })}
              placeholder="Nom du nouvel ingrédient"
              aria-label="Nom du nouvel ingrédient"
              className={field}
            />
            <ColorPicker
              value={value.newColor}
              onChange={(color) => onChange({ newColor: color })}
              label="Couleur du nouvel ingrédient"
            />
          </div>
          <CategoryField
            value={value.newCategories}
            onChange={(categories) => onChange({ newCategories: categories })}
          />
        </>
      )}

      {open && (
        <IngredientPicker
          sorted={sorted}
          value={value.ingredient}
          onSelect={(id) => {
            onChange({ ingredient: id });
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** Dropdown of the ingredients of the recipe, for a variant that replaces, removes or re-doses one. */
function FromSelect({
  value,
  onChange,
  fromOptions,
  ingredients,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  fromOptions: { value: string; label: string }[];
  ingredients: Record<string, Ingredient>;
  label: string;
}) {
  const stale = value !== "" && !fromOptions.some((o) => o.value === value);
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={field}
    >
      <option value="" disabled>
        Choisir…
      </option>
      {fromOptions.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      {stale && (
        <option value={value}>
          {ingredients[value]?.name ?? value} (n’est plus dans la recette)
        </option>
      )}
    </select>
  );
}

/** Quantity / "Compléter" / "Fine couche" picker, with the quantity and unit fields. */
function AmountFields({
  value,
  onChange,
  quantityPlaceholder,
}: {
  value: Amount;
  onChange: (changes: Partial<Amount>) => void;
  quantityPlaceholder?: string;
}) {
  const noUnit = value.unit === "";
  const placeholder =
    value.unit === "%"
      ? "Pourcentage du verre"
      : noUnit
        ? (quantityPlaceholder ?? "Quantité ou texte (ex. 3-4 feuilles)")
        : (quantityPlaceholder ?? "Quantité (optionnel)");

  return (
    <>
      <div role="group" aria-label="Mode de dosage" className="grid grid-cols-3 gap-1.5">
        {MODES.map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            aria-pressed={value.mode === mode}
            onClick={() => onChange({ mode })}
            className={`rounded-lg border px-1 py-2 text-sm transition-colors ${focusRing} ${
              value.mode === mode
                ? "border-white bg-white text-neutral-900"
                : "border-white/25 text-neutral-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {value.mode === "quantity" ? (
        <>
          <div className="flex items-center gap-2">
            <input
              value={value.quantity}
              onChange={(e) => onChange({ quantity: e.target.value })}
              inputMode={noUnit ? "text" : "decimal"}
              maxLength={noUnit ? MAX_QUANTITY_TEXT : 10}
              placeholder={placeholder}
              aria-label="Quantité"
              className={field}
            />
            <select
              value={value.unit}
              onChange={(e) => onChange({ unit: e.target.value })}
              aria-label="Unité"
              className={`${field} !w-28 shrink-0`}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u || "(aucune)"}
                </option>
              ))}
            </select>
          </div>
          {value.unit === "%" && (
            <p className="text-xs text-neutral-500">
              Cet ingrédient prend ce pourcentage du volume du verre, les autres se partagent le reste.
            </p>
          )}
          {noUnit && (
            <p className="text-xs text-neutral-500">
              Sans unité : un nombre, ou un texte libre qui s’affiche tel quel.
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-neutral-500">
          {value.mode === "top"
            ? "Complète le verre : prend un quart du volume, le reste est réduit en proportion."
            : "Une fine couche (sucre, zeste…), sans quantité."}
        </p>
      )}
    </>
  );
}

/** The list of steps (ingredients and actions) with reordering. Used for the recipe and for variants. */
function StepsEditor({
  drafts,
  onChange,
  ingredients,
  sorted,
  knownActions,
  nested,
}: {
  drafts: Draft[];
  onChange: (drafts: Draft[]) => void;
  ingredients: Record<string, Ingredient>;
  sorted: [string, Ingredient][];
  knownActions: string[];
  nested?: boolean;
}) {
  const patch = (uid: string, changes: Partial<Draft>) =>
    onChange(drafts.map((d) => (d.uid === uid ? { ...d, ...changes } : d)));

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= drafts.length) return;
    const next = [...drafts];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const remove = (uid: string) => onChange(drafts.filter((d) => d.uid !== uid));
  const add = (kind: Draft["kind"]) => onChange([...drafts, blank(kind)]);

  return (
    <div className="flex flex-col gap-2">
      {drafts.length > 0 && (
        <ol className="flex flex-col gap-3">
          {drafts.map((d, i) => (
            <li
              key={d.uid}
              className={`rounded-xl border border-white/10 p-3 ${
                nested ? "bg-black/20" : "bg-white/5"
              }`}
            >
              <div className="mb-2 flex items-center gap-1">
                <span className="w-6 text-center text-xs text-neutral-500">{i + 1}</span>
                <span className={`flex-1 ${smallLabel}`}>
                  {d.kind === "ingredient" ? "Ingrédient" : "Action"}
                </span>
                <IconButton
                  label="Monter l’étape"
                  path="M6 15l6-6 6 6"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                />
                <IconButton
                  label="Descendre l’étape"
                  path="M6 9l6 6 6-6"
                  onClick={() => move(i, 1)}
                  disabled={i === drafts.length - 1}
                />
                <IconButton
                  label="Supprimer l’étape"
                  path="M6 6l12 12M18 6L6 18"
                  onClick={() => remove(d.uid)}
                />
              </div>

              {d.kind === "action" ? (
                <div className="flex flex-col gap-2">
                  <input
                    value={d.action}
                    onChange={(e) => patch(d.uid, { action: e.target.value })}
                    placeholder="Ex. Secouer"
                    aria-label="Action"
                    className={field}
                  />
                  {/* Own suggestion chips: the native <datalist> popup gets stuck on Android */}
                  {(() => {
                    const typed = d.action.trim().toLowerCase();
                    const shown = knownActions.filter(
                      (a) =>
                        a.toLowerCase() !== typed && a.toLowerCase().includes(typed)
                    );
                    return shown.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {shown.map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => patch(d.uid, { action: a })}
                            className={`rounded-full border border-white/25 px-3 py-1.5 text-sm text-neutral-300 hover:border-white/50 ${focusRing}`}
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                    ) : null;
                  })()}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <IngredientSelect
                    value={d}
                    onChange={(changes) => patch(d.uid, changes)}
                    ingredients={ingredients}
                    sorted={sorted}
                    label="Ingrédient"
                  />
                  <AmountFields value={d} onChange={(changes) => patch(d.uid, changes)} />
                  <label className="flex cursor-pointer items-center gap-3 px-1 py-1 text-sm text-neutral-300">
                    <input
                      type="checkbox"
                      checked={d.optional}
                      onChange={(e) => patch(d.uid, { optional: e.target.checked })}
                      className="h-5 w-5 shrink-0 accent-white"
                    />
                    Ingrédient optionnel
                  </label>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => add("ingredient")}
          className={`rounded-lg border border-dashed border-white/30 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
        >
          ＋ Ingrédient
        </button>
        <button
          type="button"
          onClick={() => add("action")}
          className={`rounded-lg border border-dashed border-white/30 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
        >
          ＋ Action
        </button>
      </div>
    </div>
  );
}

/* ---------- Order of the steps of a variant ---------- */

type PreviewEntry = { key: string; kind: "ingredient" | "action"; label: string };

function amountText(a: Amount): string {
  if (a.mode === "top") return "à compléter";
  if (a.mode === "thin") return "fine couche";
  const q = a.quantity.trim();
  return q ? `${q}${a.unit ? ` ${a.unit}` : ""}` : "";
}

function ingredientName(ref: IngredientRef, ingredients: Record<string, Ingredient>): string {
  if (ref.ingredient === NEW) return ref.newName.trim() || "Nouvel ingrédient";
  return ingredients[ref.ingredient]?.name ?? ref.ingredient;
}

/**
 * The steps of a variant as they will be poured, before any reordering: the steps of the
 * recipe with the variant's removals, replacements and new quantities, then its added steps.
 */
function previewSteps(
  baseDrafts: Draft[],
  v: VariantDraft,
  ingredients: Record<string, Ingredient>
): PreviewEntry[] {
  const entries: PreviewEntry[] = [];

  for (const d of baseDrafts) {
    const key = BASE_KEY + d.uid;
    if (d.kind === "action") {
      if (d.action.trim()) entries.push({ key, kind: "action", label: d.action.trim() });
      continue;
    }
    if (!d.ingredient) continue;

    const from = d.ingredient === NEW ? STEP_REF + d.uid : d.ingredient;
    if (v.removals.some((r) => r.from === from)) continue;

    const replacement = v.replacements.find((r) => r.from === from && r.ingredient);
    const change = v.changes.find((c) => c.from === from);
    const name = ingredientName(replacement ?? d, ingredients);
    const amount = amountText(change ?? d);
    entries.push({ key, kind: "ingredient", label: amount ? `${name} · ${amount}` : name });
  }

  for (const d of v.added) {
    const key = ADDED_KEY + d.uid;
    if (d.kind === "action") {
      if (d.action.trim()) entries.push({ key, kind: "action", label: d.action.trim() });
    } else if (d.ingredient) {
      const name = ingredientName(d, ingredients);
      const amount = amountText(d);
      entries.push({ key, kind: "ingredient", label: amount ? `${name} · ${amount}` : name });
    }
  }

  return entries;
}

/** Entries in the wanted order; the ones the order doesn't mention go at the end. */
function sortByKeys<T extends { key: string }>(items: T[], order: string[]): T[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const placed = new Set<string>();
  const out: T[] = [];
  for (const key of order) {
    const item = byKey.get(key);
    if (item && !placed.has(key)) {
      placed.add(key);
      out.push(item);
    }
  }
  for (const item of items) if (!placed.has(item.key)) out.push(item);
  return out;
}

/**
 * One variant: a name, a description, and any mix of changed quantities, removed
 * ingredients, replaced ingredients, steps added at the end, and a new order of the steps.
 */
function VariantCard({
  index,
  draft,
  baseDrafts,
  onChange,
  onRemove,
  fromOptions,
  ingredients,
  sorted,
  knownActions,
}: {
  index: number;
  draft: VariantDraft;
  /** The steps of the base recipe, which the variant starts from */
  baseDrafts: Draft[];
  onChange: (changes: Partial<VariantDraft>) => void;
  onRemove: () => void;
  fromOptions: { value: string; label: string }[];
  ingredients: Record<string, Ingredient>;
  sorted: [string, Ingredient][];
  knownActions: string[];
}) {
  const patchReplacement = (uid: string, changes: Partial<Replacement>) =>
    onChange({
      replacements: draft.replacements.map((r) =>
        r.uid === uid ? { ...r, ...changes } : r
      ),
    });

  const patchRemoval = (uid: string, changes: Partial<Removal>) =>
    onChange({
      removals: draft.removals.map((r) => (r.uid === uid ? { ...r, ...changes } : r)),
    });

  const patchChange = (uid: string, changes: Partial<QuantityEdit>) =>
    onChange({
      changes: draft.changes.map((c) => (c.uid === uid ? { ...c, ...changes } : c)),
    });

  const dashedButton = `rounded-lg border border-dashed border-white/30 py-3 text-base text-neutral-200 hover:bg-white/5 disabled:opacity-40 ${focusRing}`;

  // The steps in the order they will be poured, and how to move one of them
  const shown = sortByKeys(previewSteps(baseDrafts, draft, ingredients), draft.order);
  const moveStep = (i: number, delta: -1 | 1) => {
    const target = i + delta;
    if (target < 0 || target >= shown.length) return;
    const keys = shown.map((e) => e.key);
    [keys[i], keys[target]] = [keys[target], keys[i]];
    onChange({ order: keys });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/5 p-3">
      <div className="flex items-center gap-1">
        <span className={`flex-1 pl-1 ${smallLabel}`}>Variante {index + 1}</span>
        <IconButton
          label={`Supprimer la variante ${index + 1}`}
          path="M6 6l12 12M18 6L6 18"
          onClick={onRemove}
        />
      </div>

      <input
        value={draft.name}
        onChange={(e) => onChange({ name: e.target.value })}
        placeholder="Nom de la variante (ex. Moscow Mule)"
        aria-label="Nom de la variante"
        className={field}
      />

      <textarea
        value={draft.description}
        onChange={(e) => onChange({ description: e.target.value })}
        maxLength={MAX_DESCRIPTION}
        rows={2}
        placeholder="Description de la variante (optionnel)"
        aria-label="Description de la variante"
        className={`${field} resize-none`}
      />

      {/* Changed quantities */}
      <div className="flex flex-col gap-2">
        <span className="text-sm text-neutral-400">Quantités modifiées</span>

        {draft.changes.map((c) => (
          <div
            key={c.uid}
            className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-2.5"
          >
            <div className="flex items-center gap-2">
              <FromSelect
                value={c.from}
                onChange={(from) => patchChange(c.uid, { from })}
                fromOptions={fromOptions}
                ingredients={ingredients}
                label="Ingrédient dont la quantité change"
              />
              <IconButton
                label="Supprimer le changement de quantité"
                path="M6 6l12 12M18 6L6 18"
                onClick={() =>
                  onChange({ changes: draft.changes.filter((x) => x.uid !== c.uid) })
                }
              />
            </div>
            <AmountFields
              value={c}
              onChange={(changes) => patchChange(c.uid, changes)}
              quantityPlaceholder={c.unit ? "Nouvelle quantité" : "Nouvelle quantité ou texte"}
            />
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            onChange({
              changes: [...draft.changes, { uid: nextUid(), from: "", ...blankAmount() }],
            })
          }
          disabled={fromOptions.length === 0}
          className={dashedButton}
        >
          ＋ Quantité
        </button>
      </div>

      {/* Removed ingredients */}
      <div className="flex flex-col gap-2">
        <span className="text-sm text-neutral-400">Ingrédients retirés</span>

        {draft.removals.map((r) => (
          <div key={r.uid} className="flex items-center gap-2">
            <FromSelect
              value={r.from}
              onChange={(from) => patchRemoval(r.uid, { from })}
              fromOptions={fromOptions}
              ingredients={ingredients}
              label="Ingrédient à retirer"
            />
            <IconButton
              label="Supprimer le retrait"
              path="M6 6l12 12M18 6L6 18"
              onClick={() =>
                onChange({ removals: draft.removals.filter((x) => x.uid !== r.uid) })
              }
            />
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            onChange({ removals: [...draft.removals, { uid: nextUid(), from: "" }] })
          }
          disabled={fromOptions.length === 0}
          className={dashedButton}
        >
          ＋ Retrait
        </button>
      </div>

      {/* Replaced ingredients */}
      <div className="flex flex-col gap-2">
        <span className="text-sm text-neutral-400">Ingrédients remplacés</span>

        {draft.replacements.map((r) => (
          <div
            key={r.uid}
            className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-2.5"
          >
            <div className="flex items-center gap-2">
              <span className={`w-14 shrink-0 ${smallLabel}`}>Retirer</span>
              <FromSelect
                value={r.from}
                onChange={(from) => patchReplacement(r.uid, { from })}
                fromOptions={fromOptions}
                ingredients={ingredients}
                label="Ingrédient à remplacer"
              />
              <IconButton
                label="Supprimer le remplacement"
                path="M6 6l12 12M18 6L6 18"
                onClick={() =>
                  onChange({
                    replacements: draft.replacements.filter((x) => x.uid !== r.uid),
                  })
                }
              />
            </div>
            <div className="flex items-start gap-2">
              <span className={`mt-3 w-14 shrink-0 ${smallLabel}`}>Mettre</span>
              <div className="min-w-0 flex-1">
                <IngredientSelect
                  value={r}
                  onChange={(changes) => patchReplacement(r.uid, changes)}
                  ingredients={ingredients}
                  sorted={sorted}
                  label="Ingrédient de remplacement"
                />
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            onChange({
              replacements: [
                ...draft.replacements,
                { uid: nextUid(), from: "", ...blankRef() },
              ],
            })
          }
          disabled={fromOptions.length === 0}
          className={dashedButton}
        >
          ＋ Remplacement
        </button>
        {fromOptions.length === 0 && (
          <p className="text-xs text-neutral-500">
            Ajoutez d’abord des ingrédients à la recette.
          </p>
        )}
      </div>

      {/* Added steps */}
      <div className="flex flex-col gap-2">
        <div>
          <span className="text-sm text-neutral-400">Ingrédients et actions ajoutés</span>
          <p className="text-xs text-neutral-600">
            Versés à la fin, par-dessus la recette de base.
          </p>
        </div>
        <StepsEditor
          drafts={draft.added}
          onChange={(added) => onChange({ added })}
          ingredients={ingredients}
          sorted={sorted}
          knownActions={knownActions}
          nested
        />
      </div>

      {/* Order of the steps */}
      {!draft.stepsOverride && shown.length > 1 && (
        <div className="flex flex-col gap-2">
          <div>
            <span className="text-sm text-neutral-400">Ordre des étapes</span>
            <p className="text-xs text-neutral-600">
              La première ligne est versée en premier (bas du verre). Cela ne change pas
              la recette de base.
            </p>
          </div>
          <ol className="flex flex-col gap-1.5">
            {shown.map((e, i) => (
              <li
                key={e.key}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/20 pl-3"
              >
                <span className="w-5 shrink-0 text-xs text-neutral-500">{i + 1}</span>
                <span
                  className={`min-w-0 flex-1 truncate text-sm ${
                    e.kind === "action" ? "italic text-neutral-400" : "text-neutral-100"
                  }`}
                >
                  {e.label}
                </span>
                <IconButton
                  label={`Monter « ${e.label} »`}
                  path="M6 15l6-6 6 6"
                  onClick={() => moveStep(i, -1)}
                  disabled={i === 0}
                />
                <IconButton
                  label={`Descendre « ${e.label} »`}
                  path="M6 9l6 6 6-6"
                  onClick={() => moveStep(i, 1)}
                  disabled={i === shown.length - 1}
                />
              </li>
            ))}
          </ol>
          {draft.order.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({ order: [] })}
              className={`rounded-md py-2 text-sm text-neutral-400 hover:text-neutral-200 ${focusRing}`}
            >
              Rétablir l’ordre d’origine
            </button>
          )}
        </div>
      )}

      {draft.stepsOverride && (
        <p className="text-xs text-neutral-500">
          Cette variante redéfinit aussi toutes les étapes de la recette (non modifiable ici).
        </p>
      )}
    </div>
  );
}

/* ---------- The editor ---------- */

export default function RecipeEditor({
  initial,
  ingredients,
  actions = [],
  onSave,
  onCancel,
}: {
  initial?: Cocktail;
  ingredients: Record<string, Ingredient>;
  /** Actions already used in existing recipes, offered as suggestions */
  actions?: string[];
  onSave: (
    cocktail: Cocktail,
    newIngredients: Record<string, Ingredient>
  ) => void;
  onCancel: () => void;
}) {
  // Defaults + actions from existing recipes, without duplicates (case-insensitive)
  const knownActions = [
    ...new Map(
      [...ACTION_SUGGESTIONS, ...actions].map((a) => [a.toLowerCase(), a])
    ).values(),
  ];

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [rating, setRating] = useState(
    initial?.rating !== undefined ? String(initial.rating) : ""
  );
  const [type, setType] = useState<"cocktail" | "shot">(
    initial?.type === "shot" ? "shot" : "cocktail"
  );
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    initial?.steps?.length ? toDrafts(initial.steps) : [blank("ingredient")]
  );
  const [variants, setVariants] = useState<VariantDraft[]>(() =>
    initial?.variants ? toVariantDrafts(initial.variants, drafts) : []
  );
  const [error, setError] = useState<string | null>(null);

  const [glass, setGlass] = useState<GlassId>(
    initial?.glass ?? defaultGlass(initial?.type)
  );

  // Keep the two in step: a shot glass means a shot, and the other way round
  function pickType(t: "cocktail" | "shot") {
    setType(t);
    if (t === "shot" && glass === "highball") setGlass("shot");
    if (t === "cocktail" && glass === "shot") setGlass("highball");
  }
  function pickGlass(g: GlassId) {
    setGlass(g);
    if (g === "shot") setType("shot");
    else if (type === "shot") setType("cocktail");
  }

  useBackHandler(true, onCancel);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const sorted = Object.entries(ingredients).sort((a, b) =>
    a[1].name.localeCompare(b[1].name, "fr")
  );

  // The ingredients of the recipe, which a variant can replace, remove or re-dose
  const fromOptions: { value: string; label: string }[] = [];
  {
    const seen = new Set<string>();
    for (const d of drafts) {
      if (d.kind !== "ingredient" || !d.ingredient) continue;
      if (d.ingredient === NEW) {
        fromOptions.push({
          value: STEP_REF + d.uid,
          label: d.newName.trim() || "Nouvel ingrédient",
        });
      } else if (!seen.has(d.ingredient)) {
        seen.add(d.ingredient);
        fromOptions.push({
          value: d.ingredient,
          label: ingredients[d.ingredient]?.name ?? d.ingredient,
        });
      }
    }
  }

  function patchVariant(uid: string, changes: Partial<VariantDraft>) {
    setVariants((list) => list.map((v) => (v.uid === uid ? { ...v, ...changes } : v)));
  }

  function save() {
    try {
      const trimmedName = name.trim();
      if (!trimmedName) throw new FormError("Donnez un nom à la recette.");

      let ratingValue: number | undefined;
      const rawRating = rating.trim().replace(",", ".");
      if (rawRating) {
        const n = Number(rawRating);
        if (!Number.isFinite(n) || n < 0 || n > MAX_RATING) {
          throw new FormError(`La note doit être un nombre entre 0 et ${MAX_RATING}.`);
        }
        ratingValue = n;
      }

      const ctx: BuildContext = {
        stamp: Date.now().toString(36),
        created: 0,
        newIngredients: {},
        stepIds: new Map(),
      };

      const builtBase = buildSteps(drafts, ctx, (i) => `Étape ${i + 1}`);
      const steps = builtBase.map((b) => b.step);
      if (!steps.some((s) => s.type === "ingredient")) {
        throw new FormError("Ajoutez au moins un ingrédient.");
      }
      const baseIds = new Set(
        steps.flatMap((s) => (s.type === "ingredient" ? [s.ingredient] : []))
      );

      const variantsOut: Record<string, Variant> = {};
      variants.forEach((v, k) => {
        const where = `Variante ${k + 1}`;
        const variantName = v.name.trim();
        if (!variantName) throw new FormError(`${where} : donnez-lui un nom.`);
        const named = `${where} (« ${variantName} »)`;

        const replace: Record<string, string> = {};
        v.replacements.forEach((r, j) => {
          const label = `${named}, remplacement ${j + 1}`;
          const fromId = resolveFrom(r.from, label, ctx, baseIds, ingredients);
          if (has(replace, fromId)) {
            throw new FormError(`${label} : cet ingrédient est déjà remplacé.`);
          }
          replace[fromId] = resolveIngredient(r, ctx, label);
        });

        const remove: string[] = [];
        v.removals.forEach((r, j) => {
          const label = `${named}, retrait ${j + 1}`;
          const fromId = resolveFrom(r.from, label, ctx, baseIds, ingredients);
          if (remove.includes(fromId)) {
            throw new FormError(`${label} : cet ingrédient est déjà retiré.`);
          }
          if (has(replace, fromId)) {
            throw new FormError(`${label} : cet ingrédient est déjà remplacé.`);
          }
          remove.push(fromId);
        });

        const quantities: Record<string, QuantityChange> = {};
        v.changes.forEach((c, j) => {
          const label = `${named}, quantité ${j + 1}`;
          const fromId = resolveFrom(c.from, label, ctx, baseIds, ingredients);
          if (has(quantities, fromId)) {
            throw new FormError(`${label} : la quantité de cet ingrédient est déjà modifiée.`);
          }
          if (remove.includes(fromId)) {
            throw new FormError(`${label} : cet ingrédient est retiré.`);
          }
          const amount = parseAmount(c, label);
          if (
            amount.quantity === undefined &&
            amount.quantityText === undefined &&
            amount.mode === undefined
          ) {
            throw new FormError(`${label} : indiquez la nouvelle quantité.`);
          }
          quantities[fromId] = amount;
        });

        const builtAdd = buildSteps(v.added, ctx, (i) => `${named}, étape ${i + 1}`);
        const add = builtAdd.map((b) => b.step);

        // Order: turned from step keys into positions in the list the variant produces
        // (the recipe's steps minus the removed ones, then the added ones)
        let order: number[] | undefined;
        if (v.stepsOverride) {
          order = v.storedOrder; // such a variant is kept as it is
        } else {
          const gone = new Set(remove);
          const natural = [
            ...builtBase
              .filter((b) => !(b.step.type === "ingredient" && gone.has(b.step.ingredient)))
              .map((b) => BASE_KEY + b.uid),
            ...builtAdd.map((b) => ADDED_KEY + b.uid),
          ];
          const wanted = [...new Set([...v.order.filter((k) => natural.includes(k)), ...natural])];
          const positions = wanted.map((k) => natural.indexOf(k));
          if (positions.some((p, n) => p !== n)) order = positions;
        }

        const variant: Variant = { name: variantName };
        const variantDescription = v.description.trim();
        if (variantDescription) variant.description = variantDescription;
        if (Object.keys(replace).length > 0) variant.replace = replace;
        if (remove.length > 0) variant.remove = remove;
        if (Object.keys(quantities).length > 0) variant.quantities = quantities;
        if (add.length > 0) variant.add = add;
        if (v.stepsOverride) variant.steps = v.stepsOverride;
        if (order && order.length > 0) variant.order = order;
        if (
          !variant.replace &&
          !variant.remove &&
          !variant.quantities &&
          !variant.add &&
          !variant.steps &&
          !variant.order
        ) {
          throw new FormError(`${named} : ajoutez au moins une modification.`);
        }

        variantsOut[v.id ?? `variant-${ctx.stamp}-${k}`] = variant;
      });

      setError(null);
      onSave(
        {
          ...initial, // keeps anything this form doesn't edit
          name: trimmedName,
          description: description.trim() || undefined,
          rating: ratingValue,
          type,
          glass: glass === defaultGlass(type) ? undefined : glass,
          steps,
          variants: Object.keys(variantsOut).length > 0 ? variantsOut : undefined,
        },
        ctx.newIngredients
      );
    } catch (e) {
      if (e instanceof FormError) setError(e.message);
      else throw e;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#171717] text-neutral-100">
      <header className="shrink-0 border-b border-white/10 bg-[#1f1f1f] px-4 pb-3 pt-[max(env(safe-area-inset-top),2.25rem)]">
        <h2 className="text-center font-medium">
          {initial ? "Modifier la recette" : "Nouvelle recette"}
        </h2>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-neutral-400">Nom</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Mojito"
              className={field}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-neutral-400">
              Description <span className="text-neutral-600">(optionnel)</span>
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={MAX_DESCRIPTION}
              rows={2}
              placeholder="Description"
              className={`${field} resize-none`}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-neutral-400">
              Note sur {MAX_RATING} <span className="text-neutral-600">(optionnel)</span>
            </span>
            <div className="flex items-center gap-2">
              <input
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                inputMode="decimal"
                placeholder="Ex. 4.5"
                className={`${field} !w-28`}
              />
              <span className="text-xl text-amber-300" aria-hidden="true">
                ★
              </span>
            </div>
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-neutral-400">Type</span>
            <div className="grid grid-cols-2 gap-2">
              {(["cocktail", "shot"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={type === t}
                  onClick={() => pickType(t)}
                  className={`rounded-lg border py-2.5 text-base transition-colors ${focusRing} ${
                    type === t
                      ? "border-white bg-white text-neutral-900"
                      : "border-white/25 text-neutral-300"
                  }`}
                >
                  {t === "cocktail" ? "Cocktail" : "Shot"}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-neutral-400">Verre</span>
            <GlassPicker value={glass} onChange={pickGlass} />
          </div>

          <div className="flex flex-col gap-2">
            <div>
              <span className="text-sm text-neutral-400">Étapes</span>
              <p className="text-xs text-neutral-600">
                Elles sont versées dans l’ordre, de bas en haut du verre.
              </p>
            </div>
            <StepsEditor
              drafts={drafts}
              onChange={setDrafts}
              ingredients={ingredients}
              sorted={sorted}
              knownActions={knownActions}
            />
          </div>

          <div className="flex flex-col gap-3">
            <div>
              <span className="text-sm text-neutral-400">Variantes</span>
              <p className="text-xs text-neutral-600">
                Une variante reprend la recette en modifiant des quantités, en retirant ou
                en remplaçant des ingrédients, et/ou en ajoutant des étapes à la fin.
              </p>
            </div>

            {variants.map((v, k) => (
              <VariantCard
                key={v.uid}
                index={k}
                draft={v}
                baseDrafts={drafts}
                onChange={(changes) => patchVariant(v.uid, changes)}
                onRemove={() => setVariants((list) => list.filter((x) => x.uid !== v.uid))}
                fromOptions={fromOptions}
                ingredients={ingredients}
                sorted={sorted}
                knownActions={knownActions}
              />
            ))}

            <button
              type="button"
              onClick={() =>
                setVariants((list) => [
                  ...list,
                  {
                    uid: nextUid(),
                    name: "",
                    description: "",
                    replacements: [],
                    removals: [],
                    changes: [],
                    added: [],
                    order: [],
                  },
                ])
              }
              className={`rounded-lg border border-dashed border-white/30 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
            >
              ＋ Ajouter une variante
            </button>
          </div>
        </div>
      </div>

      <footer className="shrink-0 border-t border-white/10 bg-[#1f1f1f] px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        {error && (
          <p role="alert" className="mx-auto mb-2 max-w-xl text-sm text-red-400">
            {error}
          </p>
        )}
        <div className="mx-auto grid max-w-xl grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`rounded-lg border border-white/25 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={save}
            className={`rounded-lg bg-white py-3 text-base font-medium text-neutral-900 hover:bg-neutral-200 ${focusRing}`}
          >
            Enregistrer
          </button>
        </div>
      </footer>
    </div>
  );
}