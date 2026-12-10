"use client";

import { useEffect, useMemo, useState } from "react";
import {
  categoriesOf,
  resolveVariant,
  type Category,
  type Cocktail,
  type Ingredient,
} from "../lib/recipes";
import type { WishItem } from "../lib/customRecipes";
import { useCategories } from "../lib/categories";
import { copyText } from "../lib/fileTransfer";
import { useBackHandler } from "../lib/backStack";
import Dialog from "./Dialog";
import IngredientManager from "./IngredientManager";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

const field =
  "w-full rounded-lg border border-white/15 bg-[#171717] px-3 py-2.5 text-base text-neutral-100 placeholder:text-neutral-600 focus:border-white/50 focus:outline-none";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type MyBarTab = "pantry" | "make" | "buy" | "ingredients";
const TABS: [MyBarTab, string][] = [
  ["pantry", "Stock"],
  ["make", "Faisable"],
  ["buy", "À acheter"],
  ["ingredients", "Ingrédients"],
];

/** Ids of the ingredients a recipe (or one of its variants) really needs: optional ones are ignored. */
function needOf(cocktail: Cocktail, variantId?: string): string[] {
  const { steps } = resolveVariant(cocktail, variantId);
  const ids = new Set<string>();
  for (const s of steps) {
    if (s.type === "ingredient" && !s.optional) ids.add(s.ingredient);
  }
  return [...ids];
}

function Swatch({ color }: { color?: string }) {
  return (
    <span
      className="h-5 w-5 shrink-0 rounded-full border border-white/30"
      style={{ backgroundColor: color ?? "#888888" }}
      aria-hidden="true"
    />
  );
}

/* ---------- Tab 1: pantry ---------- */

/** Dialog to pick several ingredients to put in the pantry, with search and category filters. */
function AddToPantry({
  ingredients,
  owned,
  onAdd,
  onClose,
}: {
  ingredients: Record<string, Ingredient>;
  owned: Set<string>;
  onAdd: (ids: string[]) => void;
  onClose: () => void;
}) {
  const categories = useCategories();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);

  const list = Object.entries(ingredients)
    .filter(
      ([id, ing]) =>
        !owned.has(id) &&
        norm(ing.name).includes(norm(query)) &&
        (active.length === 0 || categoriesOf(id, ing).some((c) => active.includes(c)))
    )
    .sort((a, b) => a[1].name.localeCompare(b[1].name, "fr"));

  const toggle = (id: string) =>
    setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const toggleCategory = (c: string) =>
    setActive((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));

  return (
    <Dialog label="Ajouter au stock" onClose={onClose}>
      <p className="px-3 pb-2 pt-2 text-base">Ajouter au stock</p>

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Chercher un ingrédient…"
        aria-label="Chercher un ingrédient"
        className={`${field} mb-3`}
      />

      <div role="group" aria-label="Filtrer par catégorie" className="flex flex-wrap gap-1.5 pb-3">
        {categories.map((c) => {
          const on = active.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggleCategory(c.id)}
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
        {active.length > 0 && (
          <button
            type="button"
            onClick={() => setActive([])}
            className={`px-2 py-1 text-xs text-neutral-400 hover:text-neutral-200 ${focusRing}`}
          >
            Effacer
          </button>
        )}
      </div>

      <ul className="mb-3 max-h-[38dvh] overflow-y-auto overscroll-contain rounded-lg border border-white/10">
        {list.map(([id, ing]) => (
          <li key={id} className="border-b border-white/5 last:border-b-0">
            <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                checked={picked.includes(id)}
                onChange={() => toggle(id)}
                className="h-5 w-5 shrink-0 accent-white"
              />
              <Swatch color={ing.color} />
              <span className="min-w-0 flex-1 truncate text-base">{ing.name}</span>
            </label>
          </li>
        ))}
        {list.length === 0 && (
          <li className="px-3 py-3 text-sm text-neutral-500">Aucun ingrédient à ajouter.</li>
        )}
      </ul>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onClose}
          className={`rounded-lg border border-white/25 px-4 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
        >
          Annuler
        </button>
        <button
          type="button"
          disabled={picked.length === 0}
          onClick={() => onAdd(picked)}
          className={`rounded-lg bg-white px-4 py-3 text-base font-medium text-neutral-900 hover:bg-neutral-200 disabled:opacity-40 ${focusRing}`}
        >
          Ajouter{picked.length > 0 ? ` (${picked.length})` : ""}
        </button>
      </div>
    </Dialog>
  );
}

function PantryTab({
  ingredients,
  pantry,
  onChange,
}: {
  ingredients: Record<string, Ingredient>;
  pantry: string[];
  onChange: (next: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);

  const owned = pantry.filter((id) => ingredients[id]);
  const cards = [...owned].sort((a, b) =>
    ingredients[a].name.localeCompare(ingredients[b].name, "fr")
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-neutral-500">
        {cards.length} ingrédient{cards.length > 1 ? "s" : ""} en stock.
      </p>

      {cards.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2">
          {cards.map((id) => (
            <li
              key={id}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 py-1.5 pl-3 pr-1"
            >
              <Swatch color={ingredients[id].color} />
              <span className="min-w-0 flex-1 truncate text-base">{ingredients[id].name}</span>
              <button
                type="button"
                onClick={() => onChange(pantry.filter((x) => x !== id))}
                aria-label={`Retirer ${ingredients[id].name} du stock`}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-red-400 ${focusRing}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 py-6 text-center text-neutral-500">Votre stock est vide.</p>
      )}

      <button
        type="button"
        onClick={() => setAdding(true)}
        className={`rounded-lg border border-dashed border-white/30 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
      >
        ＋ Ajouter des ingrédients
      </button>

      {adding && (
        <AddToPantry
          ingredients={ingredients}
          owned={new Set(pantry)}
          onAdd={(ids) => {
            onChange([...new Set([...pantry, ...ids])]);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

/* ---------- Tab 2: what can I make ---------- */

type Candidate = {
  id: string;
  variantId?: string;
  name: string;
  subtitle?: string;
  missing: string[];
};

function MakeTab({
  ingredients,
  cocktails,
  pantry,
  onOpen,
}: {
  ingredients: Record<string, Ingredient>;
  cocktails: Record<string, Cocktail>;
  pantry: string[];
  onOpen: (id: string, variantId?: string) => void;
}) {
  const { ready, almost } = useMemo(() => {
    const owned = new Set(pantry);
    const ready: Candidate[] = [];
    const almost: Candidate[] = [];

    for (const [id, cocktail] of Object.entries(cocktails)) {
      // The base recipe or the variant that needs the fewest extra ingredients (base wins ties)
      let best: Candidate | null = null;
      for (const variantId of [undefined, ...Object.keys(cocktail.variants ?? {})]) {
        const missing = needOf(cocktail, variantId).filter((i) => !owned.has(i));
        if (best && missing.length >= best.missing.length) continue;
        best = {
          id,
          variantId,
          name: variantId ? cocktail.variants![variantId].name : cocktail.name,
          subtitle: variantId ? `Variante de ${cocktail.name}` : undefined,
          missing,
        };
      }
      if (!best) continue;
      if (best.missing.length === 0) ready.push(best);
      else if (best.missing.length === 1) almost.push(best);
    }

    const byName = (a: Candidate, b: Candidate) => a.name.localeCompare(b.name, "fr");
    return { ready: ready.sort(byName), almost: almost.sort(byName) };
  }, [cocktails, pantry]);

  const nameOf = (id: string) => ingredients[id]?.name ?? id;

  const row = (c: Candidate, grey: boolean) => (
    <li key={`${c.id}-${c.variantId ?? "base"}`}>
      <button
        type="button"
        onClick={() => onOpen(c.id, c.variantId)}
        className={`w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-left transition-colors hover:bg-white/10 ${focusRing} ${
          grey ? "opacity-50" : ""
        }`}
      >
        <span className="block text-base">{c.name}</span>
        {c.subtitle && <span className="block text-xs text-neutral-500">{c.subtitle}</span>}
        {grey && (
          <span className="block text-sm text-neutral-400">
            Il manque : {nameOf(c.missing[0])}
          </span>
        )}
      </button>
    </li>
  );

  if (pantry.length === 0) {
    return (
      <p className="px-2 py-6 text-center text-neutral-500">
        Ajoutez d’abord des ingrédients dans l’onglet Stock.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="px-1 text-sm font-medium text-neutral-400">
          Prêtes <span className="text-neutral-600">{ready.length}</span>
        </h3>
        {ready.length > 0 ? (
          <ul className="flex flex-col gap-2">{ready.map((c) => row(c, false))}</ul>
        ) : (
          <p className="px-1 text-sm text-neutral-500">Rien de faisable pour l’instant.</p>
        )}
      </section>

      {almost.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="px-1 text-sm font-medium text-neutral-400">
            Avec un ingrédient de plus <span className="text-neutral-600">{almost.length}</span>
          </h3>
          <ul className="flex flex-col gap-2">{almost.map((c) => row(c, true))}</ul>
        </section>
      )}
    </div>
  );
}

/* ---------- Tab 3: what do I need ---------- */

function RecipePicker({
  cocktails,
  wishlist,
  onChange,
  onClose,
}: {
  cocktails: Record<string, Cocktail>;
  wishlist: WishItem[];
  onChange: (next: WishItem[]) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const chosen = new Set(wishlist.map((w) => w.id));

  const list = Object.entries(cocktails)
    .filter(([, c]) => norm(c.name).includes(norm(query)))
    .sort((a, b) => a[1].name.localeCompare(b[1].name, "fr"));

  const toggle = (id: string) =>
    onChange(chosen.has(id) ? wishlist.filter((w) => w.id !== id) : [...wishlist, { id }]);

  return (
    <Dialog label="Choisir des recettes" onClose={onClose}>
      <p className="px-3 pb-2 pt-2 text-base">Choisir des recettes</p>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Chercher une recette…"
        aria-label="Chercher une recette"
        className={`${field} mb-3`}
      />
      <ul className="mb-3 max-h-[45dvh] overflow-y-auto overscroll-contain rounded-lg border border-white/10">
        {list.map(([id, c]) => (
          <li key={id} className="border-b border-white/5 last:border-b-0">
            <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                checked={chosen.has(id)}
                onChange={() => toggle(id)}
                className="h-5 w-5 shrink-0 accent-white"
              />
              <span className="min-w-0 flex-1 truncate text-base">{c.name}</span>
            </label>
          </li>
        ))}
        {list.length === 0 && (
          <li className="px-3 py-3 text-sm text-neutral-500">Aucune recette.</li>
        )}
      </ul>
      <button
        type="button"
        onClick={onClose}
        className={`w-full rounded-lg bg-white px-4 py-3 text-base font-medium text-neutral-900 hover:bg-neutral-200 ${focusRing}`}
      >
        OK
      </button>
    </Dialog>
  );
}

function BuyTab({
  ingredients,
  cocktails,
  pantry,
  wishlist,
  onWishlist,
  onPantry,
}: {
  ingredients: Record<string, Ingredient>;
  cocktails: Record<string, Cocktail>;
  pantry: string[];
  wishlist: WishItem[];
  onWishlist: (next: WishItem[]) => void;
  onPantry: (next: string[]) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const nameOf = (id: string) => ingredients[id]?.name ?? id;
  const wished = wishlist.filter((w) => cocktails[w.id]);

  // Missing ingredient -> names of the recipes that need it
  const missing = useMemo(() => {
    const owned = new Set(pantry);
    const map = new Map<string, string[]>();
    for (const w of wishlist) {
      const cocktail = cocktails[w.id];
      if (!cocktail) continue;
      const variantId = w.variant && cocktail.variants?.[w.variant] ? w.variant : undefined;
      const label = variantId ? cocktail.variants![variantId].name : cocktail.name;
      for (const id of needOf(cocktail, variantId)) {
        if (owned.has(id)) continue;
        map.set(id, [...(map.get(id) ?? []), label]);
      }
    }
    return [...map.entries()].sort((a, b) =>
      (ingredients[a[0]]?.name ?? a[0]).localeCompare(ingredients[b[0]]?.name ?? b[0], "fr")
    );
  }, [wishlist, cocktails, pantry, ingredients]);

  const setVariant = (id: string, variant: string) =>
    onWishlist(wishlist.map((w) => (w.id === id ? (variant ? { id, variant } : { id }) : w)));

  async function copy() {
    const text = missing.map(([id]) => `- ${nameOf(id)}`).join("\n");
    setStatus((await copyText(text)) ? "Liste copiée." : "Copie impossible.");
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="px-1 text-sm font-medium text-neutral-400">Je veux préparer</h3>

        {wished.map((w) => {
          const cocktail = cocktails[w.id];
          const variants = Object.entries(cocktail.variants ?? {});
          return (
            <div
              key={w.id}
              className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-2.5"
            >
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate px-1 text-base">{cocktail.name}</span>
                <button
                  type="button"
                  onClick={() => onWishlist(wishlist.filter((x) => x.id !== w.id))}
                  aria-label={`Retirer ${cocktail.name}`}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-red-400 ${focusRing}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              {variants.length > 0 && (
                <select
                  value={w.variant && cocktail.variants?.[w.variant] ? w.variant : ""}
                  onChange={(e) => setVariant(w.id, e.target.value)}
                  aria-label={`Variante de ${cocktail.name}`}
                  className={`${field} [color-scheme:dark]`}
                >
                  <option value="">{cocktail.name} (base)</option>
                  {variants.map(([vid, v]) => (
                    <option key={vid} value={vid}>
                      {v.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setPicking(true)}
          className={`rounded-lg border border-dashed border-white/30 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
        >
          ＋ Choisir des recettes
        </button>
      </section>

      {wished.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="px-1 text-sm font-medium text-neutral-400">
            À acheter <span className="text-neutral-600">{missing.length}</span>
          </h3>

          {missing.length === 0 ? (
            <p className="px-1 text-sm text-neutral-500">
              Vous avez déjà tout ce qu’il faut.
            </p>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {missing.map(([id, names]) => (
                  <li
                    key={id}
                    className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2.5 pl-3"
                  >
                    <Swatch color={ingredients[id]?.color} />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-base">{nameOf(id)}</span>
                      <span className="block truncate text-xs text-neutral-500">
                        {names.join(", ")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPantry([...new Set([...pantry, id])])}
                      className={`shrink-0 rounded-lg border border-white/25 px-3 py-2 text-sm text-neutral-200 hover:bg-white/5 ${focusRing}`}
                    >
                      Acheté
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={copy}
                className={`rounded-lg border border-white/25 py-3 text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
              >
                Copier la liste
              </button>
              {status && (
                <p role="status" className="px-1 text-sm text-neutral-400">
                  {status}
                </p>
              )}
            </>
          )}
        </section>
      )}

      {picking && (
        <RecipePicker
          cocktails={cocktails}
          wishlist={wishlist}
          onChange={onWishlist}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

/* ---------- Page ---------- */

export default function MyBar({
  initialTab = "pantry",
  ingredients,
  cocktails,
  pantry,
  wishlist,
  customCategories,
  hiddenCategoryCount,
  canRestoreIngredients,
  onPantry,
  onWishlist,
  onSaveIngredient,
  onDeleteIngredient,
  onRestoreIngredients,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onRestoreCategories,
  onOpen,
  onClose,
}: {
  initialTab?: MyBarTab;
  ingredients: Record<string, Ingredient>;
  cocktails: Record<string, Cocktail>;
  pantry: string[];
  wishlist: WishItem[];
  customCategories: Record<string, Category>;
  hiddenCategoryCount: number;
  canRestoreIngredients: boolean;
  onPantry: (next: string[]) => void;
  onWishlist: (next: WishItem[]) => void;
  /** id = null creates a new ingredient */
  onSaveIngredient: (id: string | null, ingredient: Ingredient) => void;
  onDeleteIngredient: (id: string) => void;
  onRestoreIngredients: () => void;
  onAddCategory: (label: string) => void;
  onRenameCategory: (id: string, label: string) => void;
  onDeleteCategory: (id: string) => void;
  onRestoreCategories: () => void;
  /** Opens a recipe (and optionally one of its variants) and closes this page */
  onOpen: (id: string, variantId?: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<MyBarTab>(initialTab);

  useBackHandler(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#171717] text-neutral-100">
      <header className="shrink-0 border-b border-white/10 bg-[#1f1f1f] px-4 pb-3 pt-[max(env(safe-area-inset-top),2.25rem)]">
        <h2 className="text-center font-medium">Mon bar</h2>
        <div
          role="tablist"
          aria-label="Mon bar"
          className="mx-auto mt-3 grid max-w-xl grid-cols-4 gap-1.5"
        >
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`truncate rounded-lg border px-0.5 py-2 text-[13px] transition-colors ${focusRing} ${
                tab === id
                  ? "border-white bg-white text-neutral-900"
                  : "border-white/25 text-neutral-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div role="tabpanel" className="mx-auto max-w-xl px-4 py-5">
          {tab === "pantry" && (
            <PantryTab ingredients={ingredients} pantry={pantry} onChange={onPantry} />
          )}
          {tab === "make" && (
            <MakeTab
              ingredients={ingredients}
              cocktails={cocktails}
              pantry={pantry}
              onOpen={onOpen}
            />
          )}
          {tab === "buy" && (
            <BuyTab
              ingredients={ingredients}
              cocktails={cocktails}
              pantry={pantry}
              wishlist={wishlist}
              onWishlist={onWishlist}
              onPantry={onPantry}
            />
          )}
          {tab === "ingredients" && (
            <IngredientManager
              ingredients={ingredients}
              cocktails={cocktails}
              customCategories={customCategories}
              hiddenCategoryCount={hiddenCategoryCount}
              canRestore={canRestoreIngredients}
              onSave={onSaveIngredient}
              onDelete={onDeleteIngredient}
              onRestore={onRestoreIngredients}
              onAddCategory={onAddCategory}
              onRenameCategory={onRenameCategory}
              onDeleteCategory={onDeleteCategory}
              onRestoreCategories={onRestoreCategories}
            />
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-white/10 bg-[#1f1f1f] px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="mx-auto max-w-xl">
          <button
            type="button"
            onClick={onClose}
            className={`w-full rounded-lg border border-white/25 px-4 py-3 text-center text-base text-neutral-200 hover:bg-white/5 ${focusRing}`}
          >
            Fermer
          </button>
        </div>
      </footer>
    </div>
  );
}