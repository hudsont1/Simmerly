import {
  CompiledGroceryItem,
  CompiledQuantity,
  CustomGroceryItem,
  GROCERY_CATEGORIES,
  GroceryCategory,
  GrocerySource,
  MealSlot,
  PantryItem,
  Recipe,
} from '../types';

const UNIT_ALIASES: Record<string, string> = {
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  cup: 'cup',
  cups: 'cup',
  oz: 'oz',
  ounce: 'oz',
  ounces: 'oz',
  lb: 'lb',
  lbs: 'lb',
  pound: 'lb',
  pounds: 'lb',
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  l: 'l',
  liter: 'l',
  liters: 'l',
  clove: 'clove',
  cloves: 'clove',
  can: 'can',
  cans: 'can',
  fillet: 'fillet',
  fillets: 'fillet',
  slice: 'slice',
  slices: 'slice',
  piece: 'piece',
  pieces: 'piece',
  bunch: 'bunch',
  bunches: 'bunch',
  head: 'head',
  heads: 'head',
  jar: 'jar',
  jars: 'jar',
  package: 'pkg',
  pkg: 'pkg',
  sprig: 'sprig',
  sprigs: 'sprig',
  pinch: 'pinch',
};

type UnitFamily = 'volume_us' | 'weight_us' | 'weight_metric' | 'volume_metric';

interface UnitMeta {
  family: UnitFamily;
  toBase: number;
}

const UNIT_CONVERSIONS: Record<string, UnitMeta> = {
  tsp: { family: 'volume_us', toBase: 1 },
  tbsp: { family: 'volume_us', toBase: 3 },
  cup: { family: 'volume_us', toBase: 48 },
  oz: { family: 'weight_us', toBase: 1 },
  lb: { family: 'weight_us', toBase: 16 },
  g: { family: 'weight_metric', toBase: 1 },
  kg: { family: 'weight_metric', toBase: 1000 },
  ml: { family: 'volume_metric', toBase: 1 },
  l: { family: 'volume_metric', toBase: 1000 },
};

const PLURAL_UNIT_LABELS: Record<string, [string, string]> = {
  cup: ['cup', 'cups'],
  clove: ['clove', 'cloves'],
  can: ['can', 'cans'],
  fillet: ['fillet', 'fillets'],
  slice: ['slice', 'slices'],
  piece: ['piece', 'pieces'],
  bunch: ['bunch', 'bunches'],
  head: ['head', 'heads'],
  jar: ['jar', 'jars'],
  sprig: ['sprig', 'sprigs'],
  pinch: ['pinch', 'pinches'],
};

const FRACTION_MAP: { val: number; str: string }[] = [
  { val: 0.125, str: '⅛' },
  { val: 0.25, str: '¼' },
  { val: 1 / 3, str: '⅓' },
  { val: 0.375, str: '⅜' },
  { val: 0.5, str: '½' },
  { val: 5 / 8, str: '⅝' },
  { val: 2 / 3, str: '⅔' },
  { val: 0.75, str: '¾' },
  { val: 7 / 8, str: '⅞' },
];

export function normalizeUnit(raw: string): string {
  const clean = raw.trim().toLowerCase().replace(/\.$/, '');
  return UNIT_ALIASES[clean] ?? clean;
}

export function normalizeIngredientName(raw: string): string {
  let clean = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  // Gentle singularization for common pantry/produce names so items merge reliably
  const words = clean.split(' ');
  const last = words[words.length - 1];
  if (last && last.length > 3) {
    if (last === 'tomatoes') words[words.length - 1] = 'tomato';
    else if (last === 'potatoes') words[words.length - 1] = 'potato';
    else if (last === 'berries') words[words.length - 1] = 'berry';
    else if (last === 'blueberries') words[words.length - 1] = 'blueberry';
    else if (last === 'raspberries') words[words.length - 1] = 'raspberry';
    else if (last === 'scallions') words[words.length - 1] = 'scallion';
    else if (last === 'carrots') words[words.length - 1] = 'carrot';
    else if (last === 'eggs') words[words.length - 1] = 'egg';
    else if (last === 'lemons') words[words.length - 1] = 'lemon';
    else if (last === 'limes') words[words.length - 1] = 'lime';
    else if (last === 'onions') words[words.length - 1] = 'onion';
    else if (last === 'peppers') words[words.length - 1] = 'pepper';
    else if (last === 'cloves') words[words.length - 1] = 'clove';
    else if (last === 'olives') words[words.length - 1] = 'olive';
  }
  clean = words.join(' ');
  return clean;
}

export function makeGroceryItemKey(weekKey: string, normalizedName: string): string {
  const slug = normalizedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `wk-${weekKey}_${slug || 'item'}`;
}

export function formatAmountNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  const roundedWhole = Math.round(value);
  if (Math.abs(value - roundedWhole) < 0.03) {
    return String(roundedWhole);
  }

  const whole = Math.floor(value);
  const remainder = value - whole;

  for (const frac of FRACTION_MAP) {
    if (Math.abs(remainder - frac.val) < 0.045) {
      return whole > 0 ? `${whole} ${frac.str}` : frac.str;
    }
  }

  if (value >= 10) {
    return String(Math.round(value));
  }
  return value.toFixed(1).replace(/\.0$/, '');
}

export function formatUnitLabel(amount: number, unit: string): string {
  if (!unit) return '';
  const normalized = normalizeUnit(unit);
  const pair = PLURAL_UNIT_LABELS[normalized];
  if (pair) {
    return amount > 1.05 ? pair[1] : pair[0];
  }
  return normalized;
}

export function formatQuantity(amount: number, unit: string): string {
  const numStr = formatAmountNumber(amount);
  const unitStr = formatUnitLabel(amount, unit);
  if (!numStr) return unitStr;
  if (!unitStr) return numStr;
  return `${numStr} ${unitStr}`;
}

export function scaleIngredientAmount(
  amount: number,
  baseServings: number,
  targetServings: number
): number {
  if (baseServings <= 0 || amount <= 0) return amount;
  return amount * (targetServings / baseServings);
}

/**
 * Promote base family quantities to the cleanest human-readable culinary unit.
 */
function pickDisplayUnit(family: UnitFamily, baseAmount: number): CompiledQuantity {
  switch (family) {
    case 'volume_us': {
      if (baseAmount >= 12) return { amount: baseAmount / 48, unit: 'cup' };
      if (baseAmount >= 3) return { amount: baseAmount / 3, unit: 'tbsp' };
      return { amount: baseAmount, unit: 'tsp' };
    }
    case 'weight_us': {
      if (baseAmount >= 16) return { amount: baseAmount / 16, unit: 'lb' };
      return { amount: baseAmount, unit: 'oz' };
    }
    case 'weight_metric': {
      if (baseAmount >= 1000) return { amount: baseAmount / 1000, unit: 'kg' };
      return { amount: baseAmount, unit: 'g' };
    }
    case 'volume_metric': {
      if (baseAmount >= 1000) return { amount: baseAmount / 1000, unit: 'l' };
      return { amount: baseAmount, unit: 'ml' };
    }
  }
}

function mergeQuantities(entries: CompiledQuantity[]): CompiledQuantity[] {
  const familyTotals = new Map<UnitFamily, number>();
  const rawTotals = new Map<string, number>();

  for (const entry of entries) {
    if (entry.amount <= 0) continue;
    const normUnit = normalizeUnit(entry.unit);
    const meta = UNIT_CONVERSIONS[normUnit];
    if (meta) {
      familyTotals.set(meta.family, (familyTotals.get(meta.family) ?? 0) + entry.amount * meta.toBase);
    } else {
      rawTotals.set(normUnit, (rawTotals.get(normUnit) ?? 0) + entry.amount);
    }
  }

  const merged: CompiledQuantity[] = [];
  for (const [family, total] of familyTotals.entries()) {
    merged.push(pickDisplayUnit(family, total));
  }
  for (const [unit, amount] of rawTotals.entries()) {
    merged.push({ amount, unit });
  }
  return merged;
}

function titleCase(str: string): string {
  return str.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function subtractPantryFromQuantities(
  needed: CompiledQuantity[],
  pantryMatches: PantryItem[]
): {
  remaining: CompiledQuantity[];
  deducted: CompiledQuantity[];
  covered: boolean;
} {
  if (pantryMatches.length === 0 || needed.length === 0) {
    return { remaining: needed, deducted: [], covered: false };
  }

  // Build mutable pantry pools by family or normalized unit
  const pantryFamilyPool = new Map<UnitFamily, number>();
  const pantryRawPool = new Map<string, number>();

  for (const item of pantryMatches) {
    if (item.amount <= 0) continue;
    const normUnit = normalizeUnit(item.unit);
    const meta = UNIT_CONVERSIONS[normUnit];
    if (meta) {
      pantryFamilyPool.set(
        meta.family,
        (pantryFamilyPool.get(meta.family) ?? 0) + item.amount * meta.toBase
      );
    } else {
      pantryRawPool.set(normUnit, (pantryRawPool.get(normUnit) ?? 0) + item.amount);
    }
  }

  const remaining: CompiledQuantity[] = [];
  const deducted: CompiledQuantity[] = [];

  for (const entry of needed) {
    const normUnit = normalizeUnit(entry.unit);
    const meta = UNIT_CONVERSIONS[normUnit];

    if (meta) {
      const needBase = entry.amount * meta.toBase;
      const haveBase = pantryFamilyPool.get(meta.family) ?? 0;
      const usedBase = Math.min(needBase, haveBase);
      if (usedBase > 0) {
        pantryFamilyPool.set(meta.family, haveBase - usedBase);
        deducted.push(pickDisplayUnit(meta.family, usedBase));
      }
      const leftBase = needBase - usedBase;
      if (leftBase > 0.05) {
        remaining.push(pickDisplayUnit(meta.family, leftBase));
      }
    } else {
      const haveRaw = pantryRawPool.get(normUnit) ?? 0;
      const usedRaw = Math.min(entry.amount, haveRaw);
      if (usedRaw > 0) {
        pantryRawPool.set(normUnit, haveRaw - usedRaw);
        deducted.push({ amount: usedRaw, unit: normUnit });
      }
      const leftRaw = entry.amount - usedRaw;
      if (leftRaw > 0.05) {
        remaining.push({ amount: leftRaw, unit: normUnit });
      }
    }
  }

  return {
    remaining,
    deducted,
    covered: remaining.length === 0 && deducted.length > 0,
  };
}

/**
 * Compiles all meal slots for a week (plus custom manual items) into a deduplicated,
 * unit-merged, aisle-categorized grocery checklist with automatic pantry subtraction.
 */
export function compileGroceryList(params: {
  weekKey: string;
  slots: MealSlot[];
  recipes: Recipe[];
  checkedMap: Record<string, boolean>;
  customItems: CustomGroceryItem[];
  pantryItems?: PantryItem[];
}): CompiledGroceryItem[] {
  const { weekKey, slots, recipes, checkedMap, customItems, pantryItems = [] } = params;
  const recipeById = new Map(recipes.map((r) => [r.id, r]));

  const pantryByNormName = new Map<string, PantryItem[]>();
  for (const p of pantryItems) {
    if (!p.name.trim() || p.amount <= 0) continue;
    const key = normalizeIngredientName(p.name);
    const list = pantryByNormName.get(key);
    if (list) list.push(p);
    else pantryByNormName.set(key, [p]);
  }

  interface Bucket {
    displayName: string;
    category: GroceryCategory;
    quantities: CompiledQuantity[];
    sources: GrocerySource[];
  }

  const buckets = new Map<string, Bucket>();

  for (const slot of slots) {
    const recipe = recipeById.get(slot.recipeId);
    if (!recipe) continue;

    for (const ing of recipe.ingredients) {
      const cleanName = ing.name.trim();
      if (!cleanName) continue;
      const normName = normalizeIngredientName(cleanName);
      const scaledAmount = scaleIngredientAmount(ing.amount, recipe.baseServings, slot.servings);
      const normUnit = normalizeUnit(ing.unit);

      let bucket = buckets.get(normName);
      if (!bucket) {
        bucket = {
          displayName: titleCase(cleanName),
          category: ing.category,
          quantities: [],
          sources: [],
        };
        buckets.set(normName, bucket);
      }

      bucket.quantities.push({ amount: scaledAmount, unit: normUnit });
      bucket.sources.push({
        recipeTitle: recipe.title,
        servings: slot.servings,
        amount: scaledAmount,
        unit: normUnit,
      });
    }
  }

  const categoryOrder = new Map(GROCERY_CATEGORIES.map((c) => [c.key, c.order]));

  const compiled: CompiledGroceryItem[] = [];
  for (const [normName, bucket] of buckets.entries()) {
    const key = makeGroceryItemKey(weekKey, normName);
    const mergedGross = mergeQuantities(bucket.quantities);
    const grossDisplayAmount =
      mergedGross.length > 0
        ? mergedGross.map((q) => formatQuantity(q.amount, q.unit)).join(' + ')
        : 'As needed';

    const pantryMatches = pantryByNormName.get(normName) || [];
    const { remaining, deducted, covered } = subtractPantryFromQuantities(
      mergedGross,
      pantryMatches
    );

    const pantryDeductedDisplay =
      deducted.length > 0
        ? deducted.map((q) => formatQuantity(q.amount, q.unit)).join(' + ')
        : '';

    const displayAmount = covered
      ? 'In pantry'
      : remaining.length > 0
      ? remaining.map((q) => formatQuantity(q.amount, q.unit)).join(' + ')
      : grossDisplayAmount;

    compiled.push({
      key,
      name: bucket.displayName,
      category: bucket.category,
      quantities: remaining,
      displayAmount,
      grossDisplayAmount,
      pantryDeductedDisplay,
      coveredByPantry: covered,
      sources: bucket.sources,
      checked: Boolean(checkedMap[key]),
      isCustom: false,
    });
  }

  for (const item of customItems) {
    const displayAmount =
      item.amount > 0 ? formatQuantity(item.amount, item.unit) : item.unit ? item.unit : '';
    compiled.push({
      key: `custom-${item.id}`,
      name: item.name,
      category: item.category,
      quantities: item.amount > 0 ? [{ amount: item.amount, unit: item.unit }] : [],
      displayAmount,
      grossDisplayAmount: displayAmount,
      pantryDeductedDisplay: '',
      coveredByPantry: false,
      sources: [{ recipeTitle: 'Added manually', servings: 0, amount: item.amount, unit: item.unit }],
      checked: item.checked,
      isCustom: true,
      customItemId: item.id,
    });
  }

  compiled.sort((a, b) => {
    const catDiff = (categoryOrder.get(a.category) ?? 99) - (categoryOrder.get(b.category) ?? 99);
    if (catDiff !== 0) return catDiff;
    return a.name.localeCompare(b.name);
  });

  return compiled;
}

export function formatGroceryListPlainText(
  weekLabel: string,
  items: CompiledGroceryItem[]
): string {
  const activeItems = items.filter((i) => !i.coveredByPantry);
  const lines: string[] = [`Simmerly Grocery List — ${weekLabel}`, ''];
  for (const cat of GROCERY_CATEGORIES) {
    const group = activeItems.filter((i) => i.category === cat.key);
    if (group.length === 0) continue;
    lines.push(cat.label.toUpperCase());
    for (const item of group) {
      const box = item.checked ? '[x]' : '[ ]';
      const qty = item.displayAmount ? ` — ${item.displayAmount}` : '';
      lines.push(`${box} ${item.name}${qty}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}
