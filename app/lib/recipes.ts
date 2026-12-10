import raw from "../recipes.json";
import type { GlassId } from "./glasses";

/** "top": fills a quarter of the glass. "thin": a thin layer (sugar, zest...). */
export type StepMode = "top" | "thin";

export type Step =
  | {
      type: "ingredient";
      ingredient: string;
      /** A number. With the unit "%", the share of the glass's volume (0-100). */
      quantity?: number;
      unit?: string;
      /** Free text used instead of a number when there is no unit ("3-4 feuilles") */
      quantityText?: string;
      mode?: StepMode;
      /** An optional ingredient is shown with "(optionnel)" next to its name */
      optional?: boolean;
    }
  | { type: "action"; action: string };

/** A new amount for an ingredient of the recipe: a quantity (with its unit), a text, or a "top" / "thin" layer. */
export type QuantityChange = {
  quantity?: number;
  unit?: string;
  quantityText?: string;
  mode?: StepMode;
};

/**
 * A variant starts from the base recipe (or from its own `steps`, when given), then:
 *   1. `quantities`: changes the amount of some ingredients (keyed by ingredient id)
 *   2. `remove`: takes some ingredients out
 *   3. `replace`: swaps an ingredient for another one (keyed by the ingredient replaced)
 *   4. `add`: pours more steps (ingredients or actions) on top, at the end
 *   5. `order`: reorders the resulting list of steps (see applyOrder)
 * All the ids refer to the ingredients of the recipe the variant starts from.
 */
export type Variant = {
  name: string;
  /** Short text shown under the name when this variant is selected */
  description?: string;
  replace?: Record<string, string>;
  remove?: string[];
  quantities?: Record<string, QuantityChange>;
  add?: Step[];
  steps?: Step[];
  /**
   * New order of the steps once the changes above are applied: `order[n]` is the position,
   * in that list, of the step that should come n-th.
   */
  order?: number[];
};

export type Cocktail = {
  name: string;
  type?: "cocktail" | "shot";
  /** Shape of the glass. Defaults to a highball (a small glass for shots). */
  glass?: GlassId;
  /** Short text shown under the name */
  description?: string;
  /** Number of stars, between 0 and MAX_RATING */
  rating?: number;
  steps: Step[];
  variants?: Record<string, Variant>;
};

/* ---------- Ingredient categories ---------- */

/** Built-in category ids, or the id of a category created by the user. */
export type IngredientCategory = string;

export type Category = { label: string };

/** The categories that come with the app, in the order they are shown. */
export const INGREDIENT_CATEGORIES: { id: IngredientCategory; label: string }[] = [
  { id: "bitters", label: "Bitters" },
  { id: "alcohols", label: "Alcools" },
  { id: "liqueurs", label: "Liqueurs" },
  { id: "syrups", label: "Sirops" },
  { id: "softs", label: "Softs" },
  { id: "toppings", label: "Toppings" },
  { id: "solids", label: "Solides" },
  { id: "other", label: "Autres" },
];

/** Built-in categories followed by the ones the user created (the "other" one stays last). */
export function allCategories(
  custom?: Record<string, Category>,
  hidden: string[] = []
): { id: IngredientCategory; label: string }[] {
  const extra = Object.entries(custom ?? {}).map(([id, c]) => ({ id, label: c.label }));
  const visible = INGREDIENT_CATEGORIES.filter((c) => !hidden.includes(c.id));
  const base = visible.filter((c) => c.id !== "other");
  const other = visible.filter((c) => c.id === "other");
  return [...base, ...extra, ...other];
}

const FORBIDDEN_CATEGORY_IDS = new Set(["__proto__", "constructor", "prototype"]);

/** Keeps the valid category ids of a stored value (any non-empty text), without duplicates. */
export function normalizeCategories(raw: unknown): IngredientCategory[] {
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw.filter(
        (c): c is string => typeof c === "string" && c !== "" && !FORBIDDEN_CATEGORY_IDS.has(c)
      )
    ),
  ];
}

export type Ingredient = {
  name: string;
  color: string;
  /** Groups in the ingredient list (several allowed). Without any, a built-in default is used, then "other". */
  categories?: IngredientCategory[];
  /** Older single-category field: still read for data saved before `categories` existed */
  category?: IngredientCategory;
};

export type Recipes = {
  ingredients: Record<string, Ingredient>;
  cocktails: Record<string, Cocktail>;
  /** Categories created by the user (the built-in ones are not listed here) */
  categories?: Record<string, Category>;
  /** Ids of built-in categories the user deleted */
  hiddenCategories?: string[];
};

// TypeScript infers plain `string` for "type" in the JSON, so we assert the shape once here.
export const recipes = raw as unknown as Recipes;

const warned = new Set<string>();

const has = (obj: object, key: string) =>
  Object.prototype.hasOwnProperty.call(obj, key);

/** Categories of the ingredients that come with the app (used when none was chosen). */
const DEFAULT_CATEGORY: Record<string, IngredientCategory[]> = {
  alcohol: ["alcohols"],
  vodka: ["alcohols"],
  gin: ["alcohols"],
  whiskey: ["alcohols"],
  rhum: ["alcohols"],
  cognac: ["alcohols"],
  tequila: ["alcohols"],

  "triple sec": ["liqueurs"],
  limoncello: ["liqueurs"],
  amaretto: ["liqueurs"],
  "coffee liquor": ["liqueurs"],
  "blackberry liquor": ["liqueurs"],
  "peach liquor": ["liqueurs"],
  "whiskey cream": ["liqueurs"],

  "honey syrup": ["syrups"],
  "raspberry syrup": ["syrups"],
  ginger_beer: ["softs"],
  "sparkling water": ["softs"],
  "apple juice": ["softs"],
  "orange juice": ["softs"],
  "pineapple juice": ["softs"],
  "cranberry juice": ["softs"],
  "lime juice": ["softs"],

  sugar: ["toppings", "solids"],
  lime: ["toppings", "solids"],
  "mint leaves": ["toppings", "solids"],
  ice: ["solids"],

  angostura: ["bitters"],
  "rhubarb bitter": ["bitters"],

  "egg white": ["other"],
};

/** The categories of an ingredient: the ones chosen, else the built-in default, else ["other"]. */
export function categoriesOf(id: string, ingredient?: Ingredient): IngredientCategory[] {
  const chosen = normalizeCategories(ingredient?.categories);
  if (chosen.length > 0) return chosen;
  if (typeof ingredient?.category === "string" && ingredient.category) return [ingredient.category];
  return has(DEFAULT_CATEGORY, id) ? DEFAULT_CATEGORY[id] : ["other"];
}

/**
 * Puts `items` in the order given by `order` (positions in `items`). Tolerant on purpose:
 * unknown or repeated positions are ignored, and items the order doesn't mention (for
 * example a step added to the recipe after the variant was saved) go at the end.
 */
export function applyOrder<T>(items: T[], order?: number[]): T[] {
  if (!order || order.length === 0) return items;
  const seen = new Set<number>();
  const out: T[] = [];
  for (const i of order) {
    if (Number.isInteger(i) && i >= 0 && i < items.length && !seen.has(i)) {
      seen.add(i);
      out.push(items[i]);
    }
  }
  items.forEach((item, i) => {
    if (!seen.has(i)) out.push(item);
  });
  return out;
}

/**
 * Applies a variant (quantities / remove / replace / add / order, or a full steps override) on top
 * of the base cocktail. The description is the variant's own, or the recipe's when the
 * variant has none.
 */
export function resolveVariant(cocktail: Cocktail, variantId?: string) {
  // A recipe without a "steps" array (a typo such as "step") shouldn't crash the page
  const baseSteps = cocktail.steps ?? [];
  if (!cocktail.steps && !warned.has(cocktail.name)) {
    warned.add(cocktail.name);
    console.warn(`recipes.json: "${cocktail.name}" has no "steps" array (typo?)`);
  }

  const variant = variantId ? cocktail.variants?.[variantId] : undefined;
  if (!variant) {
    return { name: cocktail.name, steps: baseSteps, description: cocktail.description };
  }

  let steps = variant.steps ?? baseSteps;

  // 1. New quantities
  const quantities = variant.quantities;
  if (quantities) {
    steps = steps.map((s): Step => {
      if (s.type !== "ingredient" || !has(quantities, s.ingredient)) return s;
      const change = quantities[s.ingredient];
      // What the change doesn't touch is kept (the "optional" flag)
      const base = {
        type: "ingredient" as const,
        ingredient: s.ingredient,
        ...(s.optional ? { optional: true } : {}),
      };
      if (change.mode) return { ...base, mode: change.mode };
      if (change.quantityText !== undefined) {
        return { ...base, quantityText: change.quantityText };
      }
      if (change.quantity === undefined) return s;
      return change.unit
        ? { ...base, quantity: change.quantity, unit: change.unit }
        : { ...base, quantity: change.quantity };
    });
  }

  // 2. Removed ingredients
  if (variant.remove && variant.remove.length > 0) {
    const gone = new Set(variant.remove);
    steps = steps.filter((s) => !(s.type === "ingredient" && gone.has(s.ingredient)));
  }

  // 3. Replaced ingredients
  const replace = variant.replace;
  if (replace) {
    steps = steps.map((s) =>
      s.type === "ingredient" && replace[s.ingredient]
        ? { ...s, ingredient: replace[s.ingredient] }
        : s
    );
  }

  // 4. Steps added at the end
  if (variant.add) steps = [...steps, ...variant.add];

  // 5. New order of the whole list
  steps = applyOrder(steps, variant.order);

  return {
    name: variant.name,
    steps,
    description: variant.description || cocktail.description,
  };
}

/* ---------- Glass layout ---------- */

/** Height of a glass on a wide screen. On a given screen, every glass is the same height. */
export const GLASS_PX = 440;

export const MAX_RATING = 5;
export const MAX_DESCRIPTION = 140;
/** Longest free-text quantity ("3-4 feuilles") */
export const MAX_QUANTITY_TEXT = 40;

const TOP_SHARE = 0.25; // a "top with" layer takes this share of the glass
const THIN_SHARE = 0.04; // a "thin layer" takes this share (about 17 px on a wide screen)

const MIN_PX = 40; // smallest bar, so its label (and a note next to it) always fits
const DEFAULT_CL = 2; // weight of an ingredient that has no quantity

export type Bar = {
  key: string;
  name: string;
  color: string;
  quantity?: string;
  optional?: boolean;
  bottom: number;
  height: number;
};

export type Note = {
  key: string;
  text: string;
  bottom: number;
  /** "start" / "end" notes sit before the first or after the last bar, outside the liquid */
  placement: "start" | "middle" | "end";
};

export type GlassLayout = { height: number; bars: Bar[]; notes: Note[] };

/**
 * Splits the glass height between the bars in proportion to their quantities.
 * A bar that would end up thinner than MIN_PX gets MIN_PX, and the others share what is left.
 */
function proportionalHeights(weights: number[], glassHeight: number, minBar: number): number[] {
  const bars = weights.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
  const fixed = new Set<number>();

  for (;;) {
    const free = bars.filter((i) => !fixed.has(i));
    if (free.length === 0) break;
    const remaining = glassHeight - fixed.size * minBar;
    const totalWeight = free.reduce((sum, i) => sum + weights[i], 0);
    const tooThin = free.filter(
      (i) => (weights[i] / totalWeight) * remaining < minBar
    );
    if (tooThin.length === 0) break;
    tooThin.forEach((i) => fixed.add(i));
  }

  const free = bars.filter((i) => !fixed.has(i));
  const remaining = glassHeight - fixed.size * minBar;
  const totalWeight = free.reduce((sum, i) => sum + weights[i], 0);

  return weights.map((w, i) =>
    w <= 0 ? 0 : fixed.has(i) ? minBar : (w / totalWeight) * remaining
  );
}

/** "percent": a share of the glass given in %, like 30 % */
type Kind = "none" | "normal" | "percent" | StepMode;

/**
 * "top", "thin" and "percent" layers get a fixed share of the glass; the other layers split
 * what is left in proportion to their quantities.
 */
function barHeights(kinds: Kind[], weights: number[], glassHeight: number, minBar: number): number[] {
  const out = kinds.map(() => 0);
  const fixedIdx: number[] = [];
  const normalIdx: number[] = [];

  kinds.forEach((kind, i) => {
    if (kind === "top") {
      out[i] = TOP_SHARE * glassHeight;
      fixedIdx.push(i);
    } else if (kind === "thin") {
      out[i] = THIN_SHARE * glassHeight;
      fixedIdx.push(i);
    } else if (kind === "percent") {
      out[i] = Math.min(1, weights[i] / 100) * glassHeight;
      fixedIdx.push(i);
    } else if (kind === "normal") {
      normalIdx.push(i);
    }
  });

  // Percentages are exact: they only shrink if they add up to more than the whole glass
  const percentIdx = fixedIdx.filter((i) => kinds[i] === "percent");
  const shareIdx = fixedIdx.filter((i) => kinds[i] !== "percent"); // "top" / "thin"
  let percentTotal = percentIdx.reduce((sum, i) => sum + out[i], 0);
  if (percentTotal > glassHeight) {
    percentIdx.forEach((i) => (out[i] *= glassHeight / percentTotal));
    percentTotal = glassHeight;
  }
  const remaining = glassHeight - percentTotal;
  let shareTotal = shareIdx.reduce((sum, i) => sum + out[i], 0);

  if (normalIdx.length === 0) {
    // Only fixed layers. "top" / "thin" layers are stretched to fill what percentages leave
    // (the whole glass when there are none); a glass of percentages alone may stay partly empty.
    if (shareTotal > 0 && (percentIdx.length === 0 || shareTotal > remaining)) {
      shareIdx.forEach((i) => (out[i] *= remaining / shareTotal));
    }
    return out;
  }

  // Many "top" / "thin" layers must not squeeze the other ones out
  const room = Math.max(remaining - normalIdx.length * minBar, remaining * 0.2);
  if (shareTotal > room) {
    shareIdx.forEach((i) => (out[i] *= room / shareTotal));
    shareTotal = room;
  }

  // The remaining layers share the rest; their minimum height gives way when a
  // percentage needs the room
  const left = remaining - shareTotal;
  const shared = proportionalHeights(
    kinds.map((k, i) => (k === "normal" ? weights[i] : 0)),
    left,
    Math.min(minBar, left / normalIdx.length)
  );
  normalIdx.forEach((i) => (out[i] = shared[i]));
  return out;
}

/**
 * Steps are poured bottom to top, in order.
 * Ingredients become bars; actions become notes sitting on the boundary between two bars.
 */
export function buildLayout(
  steps: Step[],
  ingredients: Record<string, Ingredient>,
  glassHeight: number = GLASS_PX
): GlassLayout {
  // MIN_PX keeps labels readable, but never ask for more than the glass can hold
  const count = steps.filter((s) => s.type === "ingredient").length;
  const minBar = Math.min(MIN_PX, glassHeight / Math.max(count, 1));

  const heights = barHeights(
    steps.map((s): Kind =>
      s.type === "ingredient"
        ? (s.mode ?? (s.unit === "%" && s.quantity ? "percent" : "normal"))
        : "none"
    ),
    steps.map((s) => (s.type === "ingredient" ? s.quantity || DEFAULT_CL : 0)),
    glassHeight,
    minBar
  );

  const bars: Bar[] = [];
  const notes: Note[] = [];
  let offset = 0;

  steps.forEach((step, i) => {
    if (step.type === "ingredient") {
      const info = ingredients[step.ingredient];
      const height = heights[i];
      bars.push({
        key: `${i}-${step.ingredient}`,
        name: info?.name ?? step.ingredient,
        color: info?.color ?? "#888888",
        quantity:
          step.mode === "top"
            ? "à compléter"
            : step.mode === "thin"
              ? "fine couche"
              : step.quantityText
                ? step.quantityText
                : step.quantity
                  ? `${step.quantity}${step.unit ? ` ${step.unit}` : ""}`
                  : undefined,
        optional: step.optional || undefined,
        bottom: offset,
        height,
      });
      offset += height;
    } else {
      const last = notes[notes.length - 1];
      if (last && last.bottom === offset) {
        // Two actions in a row share the same boundary: merge their labels.
        last.text += `, ${step.action.toLowerCase()}`;
      } else {
        notes.push({
          key: `${i}-${step.action}`,
          text: step.action,
          bottom: offset,
          placement: "middle",
        });
      }
    }
  });

  notes.forEach((n) => {
    n.placement = n.bottom === 0 ? "start" : n.bottom === offset ? "end" : "middle";
  });

  return { height: offset, bars, notes };
}