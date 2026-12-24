export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type MealPeriod = 'breakfast' | 'lunch' | 'dinner';

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type GroceryCategory =
  | 'produce'
  | 'protein'
  | 'dairy'
  | 'grains'
  | 'pantry'
  | 'spices'
  | 'other';

export interface Ingredient {
  name: string;
  amount: number;
  unit: string;
  category: GroceryCategory;
}

export interface NutritionTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface IngredientNutrition extends NutritionTotals {
  name: string;
  amount: number;
  unit: string;
  matched: boolean;
}

export interface Recipe {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  mealType: MealType;
  prepMinutes: number;
  cookMinutes: number;
  baseServings: number;
  imageUrl: string;
  galleryImages?: string[];
  sourceUrl?: string;
  tags: string[];
  ingredients: Ingredient[];
  instructions: string[];
  isFavorite: boolean;
}

export interface ExtractedRecipePayload {
  title: string;
  description: string;
  mealType: MealType;
  prepMinutes: number;
  cookMinutes: number;
  baseServings: number;
  imageUrl: string;
  galleryImages: string[];
  sourceUrl: string;
  sourceDomain: string;
  tags: string[];
  ingredients: Ingredient[];
  instructions: string[];
  extractionMethod: 'schema' | 'ai' | 'hybrid';
}

export interface MealSlot {
  id: string;
  ownerId: string;
  weekKey: string;
  day: DayKey;
  mealPeriod: MealPeriod;
  recipeId: string;
  servings: number;
}

export interface PantryItem {
  id: string;
  ownerId: string;
  name: string;
  amount: number;
  unit: string;
  category: GroceryCategory;
}

export interface CustomGroceryItem {
  id: string;
  ownerId: string;
  weekKey: string;
  name: string;
  amount: number;
  unit: string;
  category: GroceryCategory;
  checked: boolean;
}

export interface CompiledQuantity {
  amount: number;
  unit: string;
}

export interface GrocerySource {
  recipeTitle: string;
  servings: number;
  amount: number;
  unit: string;
}

export interface CompiledGroceryItem {
  key: string;
  name: string;
  category: GroceryCategory;
  quantities: CompiledQuantity[];
  displayAmount: string;
  grossDisplayAmount: string;
  pantryDeductedDisplay: string;
  coveredByPantry: boolean;
  sources: GrocerySource[];
  checked: boolean;
  isCustom?: boolean;
  customItemId?: string;
}

export interface DragPayload {
  kind: 'recipe' | 'slot';
  recipeId: string;
  slotId?: string;
  servings: number;
}

export type AppView = 'planner' | 'recipes' | 'pantry' | 'grocery';

export const DAYS_OF_WEEK: { key: DayKey; label: string; short: string }[] = [
  { key: 'mon', label: 'Monday', short: 'Mon' },
  { key: 'tue', label: 'Tuesday', short: 'Tue' },
  { key: 'wed', label: 'Wednesday', short: 'Wed' },
  { key: 'thu', label: 'Thursday', short: 'Thu' },
  { key: 'fri', label: 'Friday', short: 'Fri' },
  { key: 'sat', label: 'Saturday', short: 'Sat' },
  { key: 'sun', label: 'Sunday', short: 'Sun' },
];

export const MEAL_PERIODS: { key: MealPeriod; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'dinner', label: 'Dinner' },
];

export const GROCERY_CATEGORIES: { key: GroceryCategory; label: string; order: number }[] = [
  { key: 'produce', label: 'Produce', order: 1 },
  { key: 'protein', label: 'Protein & Seafood', order: 2 },
  { key: 'dairy', label: 'Dairy & Eggs', order: 3 },
  { key: 'grains', label: 'Grains & Bakery', order: 4 },
  { key: 'pantry', label: 'Pantry & Oils', order: 5 },
  { key: 'spices', label: 'Herbs & Spices', order: 6 },
  { key: 'other', label: 'Household & Other', order: 7 },
];

export const COMMON_UNITS = [
  '',
  'g',
  'kg',
  'oz',
  'lb',
  'ml',
  'l',
  'tsp',
  'tbsp',
  'cup',
  'cups',
  'clove',
  'cloves',
  'can',
  'cans',
  'bunch',
  'slice',
  'slices',
  'fillet',
  'fillets',
  'piece',
  'pieces',
];

// Blueprint validation constants synced with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  idMaxLength: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  weekKeyPattern: /^\d{4}-\d{2}-\d{2}$/,
  titleMaxLength: 100,
  descriptionMaxLength: 320,
  imageUrlMaxLength: 500,
  coverImageMaxLength: 200000,
  maxGalleryImages: 12,
  tagMaxLength: 32,
  maxTags: 8,
  maxIngredients: 40,
  maxInstructions: 25,
  instructionMaxLength: 600,
  minServings: 1,
  maxServings: 24,
  maxMinutes: 600,
  customNameMaxLength: 80,
  unitMaxLength: 30,
  maxCustomAmount: 1000,
  maxPantryAmount: 10000,
} as const;
