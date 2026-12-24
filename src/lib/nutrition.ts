import { Ingredient, IngredientNutrition, NutritionTotals, Recipe } from '../types';
import { normalizeIngredientName, normalizeUnit, scaleIngredientAmount } from './ingredients';

/**
 * USDA-grounded nutrition density entries per 100 grams, plus typical unit gram weights.
 */
interface NutritionEntry {
  aliases: string[];
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  gramsPerCup?: number;
  gramsPerTbsp?: number;
  gramsPerTsp?: number;
  gramsPerPiece?: number;
  gramsPerCan?: number;
  gramsPerBunch?: number;
  gramsPerSlice?: number;
  gramsPerFillet?: number;
  gramsPerClove?: number;
}

const NUTRITION_DB: NutritionEntry[] = [
  // Proteins & Seafood
  { aliases: ['salmon', 'salmon fillet', 'atlantic salmon'], kcalPer100g: 208, proteinPer100g: 20.4, carbsPer100g: 0, fatPer100g: 13.4, gramsPerFillet: 150, gramsPerPiece: 150 },
  { aliases: ['chicken breast', 'chicken', 'grilled chicken', 'chicken tender'], kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6, gramsPerPiece: 175, gramsPerCup: 140 },
  { aliases: ['chicken thigh'], kcalPer100g: 209, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 10.9, gramsPerPiece: 115 },
  { aliases: ['ground turkey', 'turkey'], kcalPer100g: 170, proteinPer100g: 22, carbsPer100g: 0, fatPer100g: 9 },
  { aliases: ['ground beef', 'beef', 'steak'], kcalPer100g: 217, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 12 },
  { aliases: ['shrimp', 'prawn'], kcalPer100g: 99, proteinPer100g: 24, carbsPer100g: 0.2, fatPer100g: 0.3, gramsPerCup: 145 },
  { aliases: ['tofu', 'extra-firm tofu', 'firm tofu', 'silken tofu'], kcalPer100g: 144, proteinPer100g: 17.3, carbsPer100g: 2.8, fatPer100g: 8.7, gramsPerCup: 250, gramsPerPiece: 350 },
  { aliases: ['tempeh'], kcalPer100g: 192, proteinPer100g: 20.3, carbsPer100g: 7.6, fatPer100g: 10.8 },
  { aliases: ['tuna', 'canned tuna'], kcalPer100g: 116, proteinPer100g: 25.5, carbsPer100g: 0, fatPer100g: 0.8, gramsPerCan: 142 },
  { aliases: ['pork', 'pork tenderloin', 'bacon'], kcalPer100g: 242, proteinPer100g: 27, carbsPer100g: 0, fatPer100g: 14, gramsPerSlice: 28 },
  { aliases: ['edamame', 'shelled edamame'], kcalPer100g: 121, proteinPer100g: 11.9, carbsPer100g: 8.9, fatPer100g: 5.2, gramsPerCup: 155 },
  { aliases: ['chickpea', 'garbanzo'], kcalPer100g: 164, proteinPer100g: 8.9, carbsPer100g: 27.4, fatPer100g: 2.6, gramsPerCup: 164, gramsPerCan: 240 },
  { aliases: ['black bean', 'kidney bean', 'cannellini bean', 'lentil'], kcalPer100g: 127, proteinPer100g: 8.7, carbsPer100g: 22.8, fatPer100g: 0.5, gramsPerCup: 180, gramsPerCan: 240 },
  { aliases: ['cod', 'white fish', 'tilapia', 'halibut'], kcalPer100g: 105, proteinPer100g: 23, carbsPer100g: 0, fatPer100g: 0.9, gramsPerFillet: 150 },

  // Dairy & Eggs
  { aliases: ['egg', 'eggs', 'large egg'], kcalPer100g: 155, proteinPer100g: 12.6, carbsPer100g: 1.1, fatPer100g: 10.6, gramsPerPiece: 50 },
  { aliases: ['egg white'], kcalPer100g: 52, proteinPer100g: 10.9, carbsPer100g: 0.7, fatPer100g: 0.2, gramsPerPiece: 33 },
  { aliases: ['feta cheese', 'feta'], kcalPer100g: 264, proteinPer100g: 14.2, carbsPer100g: 4.1, fatPer100g: 21.3, gramsPerCup: 150 },
  { aliases: ['greek yogurt', 'yogurt'], kcalPer100g: 97, proteinPer100g: 9, carbsPer100g: 3.6, fatPer100g: 5, gramsPerCup: 245, gramsPerTbsp: 15 },
  { aliases: ['milk', 'whole milk', 'almond milk', 'oat milk'], kcalPer100g: 49, proteinPer100g: 3.3, carbsPer100g: 4.8, fatPer100g: 1.9, gramsPerCup: 244, gramsPerTbsp: 15 },
  { aliases: ['butter', 'unsalted butter', 'salted butter'], kcalPer100g: 717, proteinPer100g: 0.9, carbsPer100g: 0.1, fatPer100g: 81.1, gramsPerTbsp: 14, gramsPerTsp: 5, gramsPerCup: 227 },
  { aliases: ['parmesan', 'cheddar', 'mozzarella', 'cheese'], kcalPer100g: 380, proteinPer100g: 25, carbsPer100g: 2.5, fatPer100g: 30, gramsPerCup: 100, gramsPerTbsp: 6 },
  { aliases: ['cream cheese', 'ricotta'], kcalPer100g: 240, proteinPer100g: 8, carbsPer100g: 4, fatPer100g: 21, gramsPerCup: 230, gramsPerTbsp: 14 },
  { aliases: ['heavy cream', 'sour cream'], kcalPer100g: 292, proteinPer100g: 2.8, carbsPer100g: 3.2, fatPer100g: 30, gramsPerCup: 235, gramsPerTbsp: 15 },
  { aliases: ['hummus'], kcalPer100g: 166, proteinPer100g: 7.9, carbsPer100g: 14.3, fatPer100g: 9.6, gramsPerCup: 246, gramsPerTbsp: 15 },

  // Grains & Bakery
  { aliases: ['quinoa'], kcalPer100g: 368, proteinPer100g: 14.1, carbsPer100g: 64.2, fatPer100g: 6.1, gramsPerCup: 170 },
  { aliases: ['jasmine rice', 'white rice', 'basmati rice', 'brown rice', 'rice'], kcalPer100g: 365, proteinPer100g: 7.1, carbsPer100g: 79.9, fatPer100g: 0.7, gramsPerCup: 185 },
  { aliases: ['rolled oats', 'oats', 'oatmeal'], kcalPer100g: 389, proteinPer100g: 16.9, carbsPer100g: 66.3, fatPer100g: 6.9, gramsPerCup: 81 },
  { aliases: ['soba noodles', 'soba'], kcalPer100g: 336, proteinPer100g: 14.4, carbsPer100g: 71.1, fatPer100g: 0.7, gramsPerCup: 114 },
  { aliases: ['pasta', 'spaghetti', 'penne', 'noodles', 'ramen', 'udon'], kcalPer100g: 357, proteinPer100g: 12.5, carbsPer100g: 71.2, fatPer100g: 1.5, gramsPerCup: 100 },
  { aliases: ['sourdough bread', 'sourdough', 'bread', 'toast', 'baguette'], kcalPer100g: 274, proteinPer100g: 10.7, carbsPer100g: 51.9, fatPer100g: 2.3, gramsPerSlice: 38, gramsPerPiece: 45 },
  { aliases: ['tortilla', 'wrap', 'pita'], kcalPer100g: 300, proteinPer100g: 8, carbsPer100g: 50, fatPer100g: 7, gramsPerPiece: 50 },
  { aliases: ['flour', 'all-purpose flour', 'whole wheat flour'], kcalPer100g: 364, proteinPer100g: 10.3, carbsPer100g: 76.3, fatPer100g: 1, gramsPerCup: 120, gramsPerTbsp: 8 },
  { aliases: ['couscous', 'farro', 'barley'], kcalPer100g: 376, proteinPer100g: 12.8, carbsPer100g: 77.4, fatPer100g: 0.6, gramsPerCup: 173 },

  // Produce
  { aliases: ['asparagus'], kcalPer100g: 20, proteinPer100g: 2.2, carbsPer100g: 3.9, fatPer100g: 0.1, gramsPerBunch: 320, gramsPerCup: 134, gramsPerPiece: 16 },
  { aliases: ['baby potato', 'potato', 'yukon potato', 'russet potato'], kcalPer100g: 77, proteinPer100g: 2, carbsPer100g: 17.5, fatPer100g: 0.1, gramsPerPiece: 170, gramsPerCup: 150 },
  { aliases: ['sweet potato', 'yam'], kcalPer100g: 86, proteinPer100g: 1.6, carbsPer100g: 20.1, fatPer100g: 0.1, gramsPerPiece: 150, gramsPerCup: 133 },
  { aliases: ['lemon'], kcalPer100g: 29, proteinPer100g: 1.1, carbsPer100g: 9.3, fatPer100g: 0.3, gramsPerPiece: 65, gramsPerTbsp: 15 },
  { aliases: ['lime'], kcalPer100g: 30, proteinPer100g: 0.7, carbsPer100g: 10.5, fatPer100g: 0.2, gramsPerPiece: 60, gramsPerTbsp: 15 },
  { aliases: ['garlic'], kcalPer100g: 149, proteinPer100g: 6.4, carbsPer100g: 33.1, fatPer100g: 0.5, gramsPerClove: 3, gramsPerTbsp: 9, gramsPerTsp: 3 },
  { aliases: ['english cucumber', 'cucumber'], kcalPer100g: 15, proteinPer100g: 0.7, carbsPer100g: 3.6, fatPer100g: 0.1, gramsPerPiece: 300, gramsPerCup: 119 },
  { aliases: ['cherry tomato', 'tomato'], kcalPer100g: 18, proteinPer100g: 0.9, carbsPer100g: 3.9, fatPer100g: 0.2, gramsPerCup: 150, gramsPerPiece: 125 },
  { aliases: ['red bell pepper', 'bell pepper', 'green bell pepper', 'yellow bell pepper'], kcalPer100g: 31, proteinPer100g: 1, carbsPer100g: 6, fatPer100g: 0.3, gramsPerPiece: 120, gramsPerCup: 149 },
  { aliases: ['sugar snap pea', 'snap pea', 'snow pea', 'pea'], kcalPer100g: 42, proteinPer100g: 2.8, carbsPer100g: 7.6, fatPer100g: 0.2, gramsPerCup: 98 },
  { aliases: ['blueberry', 'fresh blueberry'], kcalPer100g: 57, proteinPer100g: 0.7, carbsPer100g: 14.5, fatPer100g: 0.3, gramsPerCup: 148 },
  { aliases: ['raspberry', 'fresh raspberry'], kcalPer100g: 52, proteinPer100g: 1.2, carbsPer100g: 11.9, fatPer100g: 0.7, gramsPerCup: 123 },
  { aliases: ['strawberry', 'berry', 'blackberry'], kcalPer100g: 32, proteinPer100g: 0.7, carbsPer100g: 7.7, fatPer100g: 0.3, gramsPerCup: 144 },
  { aliases: ['banana'], kcalPer100g: 89, proteinPer100g: 1.1, carbsPer100g: 22.8, fatPer100g: 0.3, gramsPerPiece: 118 },
  { aliases: ['apple'], kcalPer100g: 52, proteinPer100g: 0.3, carbsPer100g: 13.8, fatPer100g: 0.2, gramsPerPiece: 182 },
  { aliases: ['avocado'], kcalPer100g: 160, proteinPer100g: 2, carbsPer100g: 8.5, fatPer100g: 14.7, gramsPerPiece: 150, gramsPerCup: 150 },
  { aliases: ['yellow onion', 'red onion', 'onion', 'shallot'], kcalPer100g: 40, proteinPer100g: 1.1, carbsPer100g: 9.3, fatPer100g: 0.1, gramsPerPiece: 130, gramsPerCup: 160 },
  { aliases: ['carrot'], kcalPer100g: 41, proteinPer100g: 0.9, carbsPer100g: 9.6, fatPer100g: 0.2, gramsPerPiece: 61, gramsPerCup: 128 },
  { aliases: ['purple cabbage', 'red cabbage', 'cabbage'], kcalPer100g: 31, proteinPer100g: 1.4, carbsPer100g: 7.4, fatPer100g: 0.2, gramsPerCup: 89 },
  { aliases: ['scallion', 'green onion'], kcalPer100g: 32, proteinPer100g: 1.8, carbsPer100g: 7.3, fatPer100g: 0.2, gramsPerPiece: 15, gramsPerCup: 100, gramsPerBunch: 100 },
  { aliases: ['spinach', 'kale', 'arugula', 'lettuce', 'mixed greens'], kcalPer100g: 23, proteinPer100g: 2.9, carbsPer100g: 3.6, fatPer100g: 0.4, gramsPerCup: 35, gramsPerBunch: 200 },
  { aliases: ['broccoli', 'cauliflower'], kcalPer100g: 34, proteinPer100g: 2.8, carbsPer100g: 6.6, fatPer100g: 0.4, gramsPerCup: 91, gramsPerPiece: 300 },
  { aliases: ['zucchini', 'squash'], kcalPer100g: 17, proteinPer100g: 1.2, carbsPer100g: 3.1, fatPer100g: 0.3, gramsPerPiece: 196, gramsPerCup: 124 },
  { aliases: ['mushroom', 'cremini', 'shiitake'], kcalPer100g: 22, proteinPer100g: 3.1, carbsPer100g: 3.3, fatPer100g: 0.3, gramsPerCup: 70 },
  { aliases: ['corn'], kcalPer100g: 86, proteinPer100g: 3.2, carbsPer100g: 19, fatPer100g: 1.2, gramsPerCup: 154 },
  { aliases: ['ginger'], kcalPer100g: 80, proteinPer100g: 1.8, carbsPer100g: 17.8, fatPer100g: 0.8, gramsPerTbsp: 6, gramsPerTsp: 2 },
  { aliases: ['celery'], kcalPer100g: 14, proteinPer100g: 0.7, carbsPer100g: 3, fatPer100g: 0.2, gramsPerPiece: 40, gramsPerCup: 101 },

  // Pantry, Oils & Nuts
  { aliases: ['olive oil', 'extra virgin olive oil', 'avocado oil', 'vegetable oil', 'canola oil', 'oil'], kcalPer100g: 884, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, gramsPerTbsp: 13.5, gramsPerTsp: 4.5, gramsPerCup: 216 },
  { aliases: ['sesame oil'], kcalPer100g: 884, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, gramsPerTbsp: 13.6, gramsPerTsp: 4.5 },
  { aliases: ['coconut milk'], kcalPer100g: 197, proteinPer100g: 2, carbsPer100g: 2.8, fatPer100g: 21.3, gramsPerCan: 400, gramsPerCup: 240, gramsPerTbsp: 15 },
  { aliases: ['kalamata olive', 'olive'], kcalPer100g: 145, proteinPer100g: 1, carbsPer100g: 3.8, fatPer100g: 15.3, gramsPerCup: 135, gramsPerTbsp: 8.5, gramsPerPiece: 4 },
  { aliases: ['green curry paste', 'curry paste', 'red curry paste'], kcalPer100g: 120, proteinPer100g: 3, carbsPer100g: 16, fatPer100g: 5, gramsPerTbsp: 16, gramsPerTsp: 5.3 },
  { aliases: ['chia seed', 'flaxseed'], kcalPer100g: 486, proteinPer100g: 16.5, carbsPer100g: 42.1, fatPer100g: 30.7, gramsPerTbsp: 12, gramsPerTsp: 4, gramsPerCup: 168 },
  { aliases: ['maple syrup', 'honey'], kcalPer100g: 260, proteinPer100g: 0, carbsPer100g: 67, fatPer100g: 0, gramsPerTbsp: 20, gramsPerTsp: 7, gramsPerCup: 315 },
  { aliases: ['sugar', 'brown sugar'], kcalPer100g: 387, proteinPer100g: 0, carbsPer100g: 100, fatPer100g: 0, gramsPerTbsp: 12.5, gramsPerTsp: 4, gramsPerCup: 200 },
  { aliases: ['sliced almond', 'almond', 'walnut', 'cashew', 'peanut', 'pecan'], kcalPer100g: 579, proteinPer100g: 21.2, carbsPer100g: 21.6, fatPer100g: 49.9, gramsPerCup: 92, gramsPerTbsp: 6 },
  { aliases: ['peanut butter', 'almond butter', 'tahini'], kcalPer100g: 588, proteinPer100g: 25, carbsPer100g: 20, fatPer100g: 50, gramsPerTbsp: 16, gramsPerCup: 250 },
  { aliases: ['crushed tomato', 'diced tomato', 'tomato sauce', 'marinara'], kcalPer100g: 32, proteinPer100g: 1.6, carbsPer100g: 7.3, fatPer100g: 0.3, gramsPerCan: 410, gramsPerCup: 245, gramsPerTbsp: 15 },
  { aliases: ['tomato paste'], kcalPer100g: 82, proteinPer100g: 4.3, carbsPer100g: 18.9, fatPer100g: 0.5, gramsPerTbsp: 16, gramsPerTsp: 5.5 },
  { aliases: ['white miso paste', 'miso paste', 'miso'], kcalPer100g: 199, proteinPer100g: 11.7, carbsPer100g: 26.5, fatPer100g: 6, gramsPerTbsp: 17, gramsPerTsp: 6 },
  { aliases: ['rice vinegar', 'vinegar', 'balsamic vinegar'], kcalPer100g: 18, proteinPer100g: 0, carbsPer100g: 0.5, fatPer100g: 0, gramsPerTbsp: 15, gramsPerTsp: 5 },
  { aliases: ['soy sauce', 'tamari'], kcalPer100g: 53, proteinPer100g: 8.1, carbsPer100g: 4.9, fatPer100g: 0.6, gramsPerTbsp: 16, gramsPerTsp: 5 },
  { aliases: ['broth', 'chicken broth', 'vegetable broth', 'stock'], kcalPer100g: 12, proteinPer100g: 1.5, carbsPer100g: 1, fatPer100g: 0.2, gramsPerCup: 240, gramsPerCan: 411 },

  // Herbs, Seeds & Spices
  { aliases: ['sesame seed'], kcalPer100g: 573, proteinPer100g: 17.7, carbsPer100g: 23.4, fatPer100g: 49.7, gramsPerTbsp: 9, gramsPerTsp: 3, gramsPerCup: 144 },
  { aliases: ['fresh parsley', 'parsley', 'cilantro', 'fresh cilantro', 'basil', 'dill', 'mint', 'thyme', 'rosemary'], kcalPer100g: 36, proteinPer100g: 3, carbsPer100g: 6.3, fatPer100g: 0.8, gramsPerCup: 35, gramsPerTbsp: 4, gramsPerTsp: 1.5, gramsPerBunch: 60 },
  { aliases: ['dried oregano', 'oregano', 'smoked paprika', 'paprika', 'ground cumin', 'cumin', 'turmeric', 'chili powder', 'cinnamon', 'black pepper', 'garlic powder', 'onion powder'], kcalPer100g: 280, proteinPer100g: 11, carbsPer100g: 55, fatPer100g: 8, gramsPerTbsp: 7, gramsPerTsp: 2.3 },
  { aliases: ['salt', 'sea salt', 'kosher salt', 'water'], kcalPer100g: 0, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0, gramsPerTbsp: 18, gramsPerTsp: 6, gramsPerCup: 236 },
];

const ADJECTIVES_REGEX =
  /\b(fresh|dried|extra-firm|extra virgin|unsalted|salted|shelled|crumbled|sliced|minced|chopped|diced|baby|large|small|medium|raw|cooked|ripe|organic|lean|boneless|skinless|low-sodium|packed|finely|roughly|toasted|ground|whole|shredded|julienned|crushed)\b/g;

function cleanMatchName(raw: string): string {
  return normalizeIngredientName(raw)
    .replace(ADJECTIVES_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findNutritionEntry(ingredientName: string): NutritionEntry | null {
  const norm = normalizeIngredientName(ingredientName);
  const stripped = cleanMatchName(ingredientName);

  // 1. Exact alias match
  for (const entry of NUTRITION_DB) {
    if (entry.aliases.some((a) => a === norm || a === stripped)) {
      return entry;
    }
  }

  // 2. Substring match preferring longer alias matches
  let best: { entry: NutritionEntry; score: number } | null = null;
  for (const entry of NUTRITION_DB) {
    for (const alias of entry.aliases) {
      if (norm.includes(alias) || stripped.includes(alias)) {
        const score = alias.length;
        if (!best || score > best.score) {
          best = { entry, score };
        }
      }
    }
  }
  return best ? best.entry : null;
}

function estimateGrams(entry: NutritionEntry, amount: number, unit: string): number {
  if (amount <= 0) return 0;
  const u = normalizeUnit(unit);
  switch (u) {
    case 'g':
      return amount;
    case 'kg':
      return amount * 1000;
    case 'oz':
      return amount * 28.35;
    case 'lb':
      return amount * 453.6;
    case 'ml':
      return amount;
    case 'l':
      return amount * 1000;
    case 'cup':
      return amount * (entry.gramsPerCup ?? 160);
    case 'tbsp':
      return amount * (entry.gramsPerTbsp ?? 15);
    case 'tsp':
      return amount * (entry.gramsPerTsp ?? 5);
    case 'clove':
      return amount * (entry.gramsPerClove ?? 3);
    case 'can':
      return amount * (entry.gramsPerCan ?? 400);
    case 'bunch':
      return amount * (entry.gramsPerBunch ?? 150);
    case 'slice':
      return amount * (entry.gramsPerSlice ?? 35);
    case 'fillet':
      return amount * (entry.gramsPerFillet ?? 150);
    case 'piece':
    case '':
      return amount * (entry.gramsPerPiece ?? 100);
    case 'sprig':
      return amount * 2;
    case 'pinch':
      return amount * 0.5;
    default:
      return amount * (entry.gramsPerPiece ?? 60);
  }
}

function categoryFallbackPer100g(category: Ingredient['category']): {
  kcal: number;
  p: number;
  c: number;
  f: number;
} {
  switch (category) {
    case 'produce':
      return { kcal: 35, p: 1.5, c: 7, f: 0.2 };
    case 'protein':
      return { kcal: 170, p: 24, c: 1, f: 7 };
    case 'dairy':
      return { kcal: 180, p: 10, c: 5, f: 13 };
    case 'grains':
      return { kcal: 340, p: 11, c: 68, f: 2 };
    case 'pantry':
      return { kcal: 140, p: 2, c: 14, f: 8 };
    case 'spices':
      return { kcal: 240, p: 8, c: 45, f: 6 };
    default:
      return { kcal: 50, p: 1, c: 8, f: 1 };
  }
}

export function calculateIngredientNutrition(
  ingredient: Ingredient,
  baseServings: number,
  targetServings: number
): IngredientNutrition {
  const scaledAmount = scaleIngredientAmount(ingredient.amount, baseServings, targetServings);
  const entry = findNutritionEntry(ingredient.name);

  if (entry) {
    const grams = estimateGrams(entry, scaledAmount, ingredient.unit);
    const factor = grams / 100;
    return {
      name: ingredient.name,
      amount: scaledAmount,
      unit: ingredient.unit,
      calories: Math.round(entry.kcalPer100g * factor),
      protein: Math.round(entry.proteinPer100g * factor * 10) / 10,
      carbs: Math.round(entry.carbsPer100g * factor * 10) / 10,
      fat: Math.round(entry.fatPer100g * factor * 10) / 10,
      matched: true,
    };
  }

  // Gentle category-based fallback so custom ingredients still produce sensible totals
  const fb = categoryFallbackPer100g(ingredient.category);
  const grams = estimateGrams(
    {
      aliases: [],
      kcalPer100g: fb.kcal,
      proteinPer100g: fb.p,
      carbsPer100g: fb.c,
      fatPer100g: fb.f,
    },
    scaledAmount,
    ingredient.unit
  );
  const factor = Math.min(grams, 1000) / 100;
  return {
    name: ingredient.name,
    amount: scaledAmount,
    unit: ingredient.unit,
    calories: Math.round(fb.kcal * factor),
    protein: Math.round(fb.p * factor * 10) / 10,
    carbs: Math.round(fb.c * factor * 10) / 10,
    fat: Math.round(fb.f * factor * 10) / 10,
    matched: false,
  };
}

export interface RecipeNutritionSummary {
  perServing: NutritionTotals;
  totalBatch: NutritionTotals;
  breakdown: IngredientNutrition[];
  macroPercentages: { protein: number; carbs: number; fat: number };
}

export function calculateRecipeNutrition(
  recipe: Recipe,
  targetServings: number = recipe.baseServings
): RecipeNutritionSummary {
  const safeServings = Math.max(1, targetServings);
  const breakdown = recipe.ingredients.map((ing) =>
    calculateIngredientNutrition(ing, recipe.baseServings, safeServings)
  );

  const totalBatch: NutritionTotals = breakdown.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  totalBatch.calories = Math.round(totalBatch.calories);
  totalBatch.protein = Math.round(totalBatch.protein);
  totalBatch.carbs = Math.round(totalBatch.carbs);
  totalBatch.fat = Math.round(totalBatch.fat);

  const perServing: NutritionTotals = {
    calories: Math.round(totalBatch.calories / safeServings),
    protein: Math.round(totalBatch.protein / safeServings),
    carbs: Math.round(totalBatch.carbs / safeServings),
    fat: Math.round(totalBatch.fat / safeServings),
  };

  const pCal = perServing.protein * 4;
  const cCal = perServing.carbs * 4;
  const fCal = perServing.fat * 9;
  const macroCalSum = pCal + cCal + fCal || 1;

  const proteinPct = Math.round((pCal / macroCalSum) * 100);
  const carbsPct = Math.round((cCal / macroCalSum) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  return {
    perServing,
    totalBatch,
    breakdown,
    macroPercentages: {
      protein: proteinPct,
      carbs: carbsPct,
      fat: fatPct,
    },
  };
}
