import { createContext, useContext } from "react";
import { INGREDIENT_CATEGORIES } from "./recipes";

/** Every ingredient category (built-in and user-made), provided by CocktailExplorer. */
export const CategoriesContext = createContext<{ id: string; label: string }[]>(
  INGREDIENT_CATEGORIES
);

export const useCategories = () => useContext(CategoriesContext);