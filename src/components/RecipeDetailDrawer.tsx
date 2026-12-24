import { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatMinutes } from '../lib/dates';
import { formatQuantity, scaleIngredientAmount } from '../lib/ingredients';
import { calculateRecipeNutrition } from '../lib/nutrition';
import {
  BLUEPRINT_LIMITS,
  DayKey,
  DAYS_OF_WEEK,
  GROCERY_CATEGORIES,
  MEAL_PERIODS,
  MealPeriod,
  Recipe,
} from '../types';
import { RecipeImage } from './RecipeImage';

interface RecipeDetailDrawerProps {
  recipe: Recipe | null;
  initialServings?: number;
  onClose: () => void;
  onToggleFavorite: (recipe: Recipe) => void;
  onEdit: (recipe: Recipe) => void;
  onDelete: (recipe: Recipe) => void;
  onSchedule: (recipe: Recipe, day: DayKey, mealPeriod: MealPeriod, servings: number) => void;
}

const SCALE_PRESETS = [
  { label: '½×', mult: 0.5 },
  { label: '1×', mult: 1 },
  { label: '2×', mult: 2 },
  { label: '3×', mult: 3 },
];

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function RecipeDetailDrawer({
  recipe,
  initialServings,
  onClose,
  onToggleFavorite,
  onEdit,
  onDelete,
  onSchedule,
}: RecipeDetailDrawerProps) {
  const [servings, setServings] = useState(4);
  const [scheduleDay, setScheduleDay] = useState<DayKey>('mon');
  const [schedulePeriod, setSchedulePeriod] = useState<MealPeriod>('dinner');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [scheduledToast, setScheduledToast] = useState(false);
  const [heroSrc, setHeroSrc] = useState('');
  const [showNutritionBreakdown, setShowNutritionBreakdown] = useState(false);

  useEffect(() => {
    if (!recipe) return;
    setServings(initialServings ?? recipe.baseServings);
    setSchedulePeriod(recipe.mealType === 'snack' ? 'lunch' : recipe.mealType);
    setConfirmDelete(false);
    setScheduledToast(false);
    setHeroSrc(recipe.imageUrl || recipe.galleryImages?.[0] || '');
    setShowNutritionBreakdown(false);
  }, [recipe, initialServings]);

  const nutrition = useMemo(
    () => (recipe ? calculateRecipeNutrition(recipe, servings) : null),
    [recipe, servings]
  );

  if (!recipe || !nutrition) return null;

  const totalTime = recipe.prepMinutes + recipe.cookMinutes;
  const scaleFactor = servings / recipe.baseServings;
  const categoryLabelMap = new Map(GROCERY_CATEGORIES.map((c) => [c.key, c.label]));
  const safeSource = safeExternalUrl(recipe.sourceUrl);
  const sourceDomain = safeSource ? new URL(safeSource).hostname.replace(/^www\./, '') : '';
  const gallery =
    recipe.galleryImages && recipe.galleryImages.length > 0
      ? Array.from(new Set([recipe.imageUrl, ...recipe.galleryImages].filter(Boolean)))
      : [];

  const adjustServings = (delta: number) => {
    setServings((prev) =>
      Math.max(BLUEPRINT_LIMITS.minServings, Math.min(BLUEPRINT_LIMITS.maxServings, prev + delta))
    );
  };

  const applyMultiplier = (mult: number) => {
    const scaled = Math.round(recipe.baseServings * mult);
    setServings(
      Math.max(BLUEPRINT_LIMITS.minServings, Math.min(BLUEPRINT_LIMITS.maxServings, scaled))
    );
  };

  const handleScheduleClick = () => {
    onSchedule(recipe, scheduleDay, schedulePeriod, servings);
    setScheduledToast(true);
    window.setTimeout(() => setScheduledToast(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#151A17]/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={recipe.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="relative w-full max-w-xl bg-white h-full overflow-y-auto border-l border-[#DFE4E1] flex flex-col">
        {/* Top Hero Image */}
        <div className="relative aspect-[16/9] w-full bg-[#EEF1EF] shrink-0 overflow-hidden">
          <RecipeImage src={heroSrc} alt={recipe.title} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipe details"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/95 text-[#151A17] hover:bg-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="absolute bottom-4 left-6 right-6 text-white">
            <p className="text-xs font-medium tracking-wide opacity-90 mb-1">
              {recipe.mealType.charAt(0).toUpperCase() + recipe.mealType.slice(1)}
              {totalTime > 0 ? ` · ${formatMinutes(totalTime)}` : ''}
              {` · Base ${recipe.baseServings} servings`}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold leading-tight text-balance">
              {recipe.title}
            </h2>
          </div>
        </div>

        {/* Extracted Meal Prep Gallery Strip */}
        {gallery.length > 1 && (
          <div className="flex items-center gap-2 px-6 py-3 border-b border-[#DFE4E1] overflow-x-auto bg-[#FAFBFB]">
            {gallery.map((imgUrl, idx) => (
              <button
                key={imgUrl}
                type="button"
                onClick={() => setHeroSrc(imgUrl)}
                className={`w-16 h-12 rounded-md overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                  heroSrc === imgUrl
                    ? 'border-[#1B5E42]'
                    : 'border-transparent opacity-75 hover:opacity-100'
                }`}
              >
                <RecipeImage
                  src={imgUrl}
                  alt={`${recipe.title} prep photo ${idx + 1}`}
                  iconSize="w-3.5 h-3.5"
                />
              </button>
            ))}
          </div>
        )}

        {/* Action Strip */}
        <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-b border-[#DFE4E1] bg-white">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onToggleFavorite(recipe)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                recipe.isFavorite
                  ? 'bg-[#EAF3EE] border-[#1B5E42] text-[#1B5E42]'
                  : 'bg-white border-[#DFE4E1] text-[#515B55] hover:text-[#151A17]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${recipe.isFavorite ? 'fill-[#1B5E42]' : ''}`} />
              {recipe.isFavorite ? 'Favorited' : 'Favorite'}
            </button>
            <button
              type="button"
              onClick={() => onEdit(recipe)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#DFE4E1] text-[#515B55] hover:text-[#151A17] hover:bg-[#F6F8F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
            {safeSource && (
              <a
                href={safeSource}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#515B55] hover:text-[#1B5E42] whitespace-nowrap"
              >
                {sourceDomain}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#991B1B] font-medium">Delete?</span>
              <button
                type="button"
                onClick={() => {
                  onDelete(recipe);
                  onClose();
                }}
                className="px-2.5 py-1 text-xs font-medium bg-[#B91C1C] text-white rounded-md hover:bg-[#991B1B] transition-colors cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2 py-1 text-xs text-[#515B55] hover:text-[#151A17] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete recipe"
              className="p-1.5 text-[#6E7872] hover:text-[#B91C1C] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 p-6 space-y-8">
          {recipe.description && (
            <p className="text-sm text-[#515B55] leading-relaxed">{recipe.description}</p>
          )}

          {recipe.tags.length > 0 && (
            <p className="text-xs text-[#6E7872] -mt-4">{recipe.tags.join('  ·  ')}</p>
          )}

          {/* Auto-Calculated Nutrition & Macros */}
          <section className="pb-6 border-b border-[#DFE4E1] space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#151A17]">Estimated Nutrition</h3>
              <span className="text-xs text-[#6E7872] tabular-nums">
                Per serving · Batch total {nutrition.totalBatch.calories.toLocaleString()} kcal
              </span>
            </div>

            <div className="grid grid-cols-4 border border-[#DFE4E1] rounded-lg divide-x divide-[#DFE4E1] bg-[#FAFBFB]">
              <div className="px-3 py-2.5 text-center">
                <p className="text-[11px] text-[#6E7872]">Calories</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#151A17]">
                  {nutrition.perServing.calories}
                </p>
              </div>
              <div className="px-3 py-2.5 text-center">
                <p className="text-[11px] text-[#6E7872]">Protein</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#1B5E42]">
                  {nutrition.perServing.protein}g
                </p>
              </div>
              <div className="px-3 py-2.5 text-center">
                <p className="text-[11px] text-[#6E7872]">Carbs</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#334155]">
                  {nutrition.perServing.carbs}g
                </p>
              </div>
              <div className="px-3 py-2.5 text-center">
                <p className="text-[11px] text-[#6E7872]">Fat</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#92400E]">
                  {nutrition.perServing.fat}g
                </p>
              </div>
            </div>

            {/* Macro Proportion Bar */}
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#EEF1EF]">
                <div
                  className="h-full bg-[#1B5E42]"
                  style={{ width: `${nutrition.macroPercentages.protein}%` }}
                />
                <div
                  className="h-full bg-[#475569]"
                  style={{ width: `${nutrition.macroPercentages.carbs}%` }}
                />
                <div
                  className="h-full bg-[#B45309]"
                  style={{ width: `${nutrition.macroPercentages.fat}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#6E7872] font-mono tabular-nums">
                <span>Protein {nutrition.macroPercentages.protein}%</span>
                <span>Carbs {nutrition.macroPercentages.carbs}%</span>
                <span>Fat {nutrition.macroPercentages.fat}%</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowNutritionBreakdown((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#515B55] hover:text-[#1B5E42] cursor-pointer"
            >
              {showNutritionBreakdown ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  Hide ingredient breakdown
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  View ingredient breakdown ({servings} srv batch)
                </>
              )}
            </button>

            {showNutritionBreakdown && (
              <div className="border-t border-[#EEF1EF] pt-2 max-h-56 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[#6E7872] border-b border-[#EEF1EF]">
                      <th className="py-1.5 font-medium">Ingredient</th>
                      <th className="py-1.5 font-medium text-right">kcal</th>
                      <th className="py-1.5 font-medium text-right">P</th>
                      <th className="py-1.5 font-medium text-right">C</th>
                      <th className="py-1.5 font-medium text-right">F</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1EF] font-mono tabular-nums">
                    {nutrition.breakdown.map((row, i) => (
                      <tr key={i} className="text-[#2D3530]">
                        <td className="py-1.5 pr-2 font-sans truncate max-w-[180px]">{row.name}</td>
                        <td className="py-1.5 text-right">{row.calories}</td>
                        <td className="py-1.5 text-right">{Math.round(row.protein)}g</td>
                        <td className="py-1.5 text-right">{Math.round(row.carbs)}g</td>
                        <td className="py-1.5 text-right">{Math.round(row.fat)}g</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Dynamic Serving Scaler */}
          <section className="pb-6 border-b border-[#DFE4E1]">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#151A17]">Scale Ingredients</h3>
                <p className="text-xs text-[#6E7872] tabular-nums">
                  {scaleFactor === 1
                    ? `Original recipe yield (${recipe.baseServings} servings)`
                    : `Scaled to ${Number(scaleFactor.toFixed(2))}× original recipe`}
                </p>
              </div>

              <div className="inline-flex items-center border border-[#DFE4E1] rounded-lg bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => adjustServings(-1)}
                  aria-label="Decrease servings"
                  className="px-3 py-2 text-[#515B55] hover:bg-[#F6F8F7] hover:text-[#151A17] transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-3 text-sm font-mono font-medium tabular-nums text-[#151A17] min-w-[6.25rem] text-center whitespace-nowrap">
                  {servings} {servings === 1 ? 'serving' : 'servings'}
                </span>
                <button
                  type="button"
                  onClick={() => adjustServings(1)}
                  aria-label="Increase servings"
                  className="px-3 py-2 text-[#515B55] hover:bg-[#F6F8F7] hover:text-[#151A17] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EEF1EF] rounded-lg w-fit mb-5">
              {SCALE_PRESETS.map((preset) => {
                const target = Math.max(1, Math.min(24, Math.round(recipe.baseServings * preset.mult)));
                const active = servings === target;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyMultiplier(preset.mult)}
                    className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#151A17] shadow-xs'
                        : 'text-[#515B55] hover:text-[#151A17]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <ul className="divide-y divide-[#EEF1EF]">
              {recipe.ingredients.map((ing, idx) => {
                const scaled = scaleIngredientAmount(ing.amount, recipe.baseServings, servings);
                const qtyText = formatQuantity(scaled, ing.unit);
                return (
                  <li key={idx} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                    <div>
                      <span className="text-[#151A17] font-medium">{ing.name}</span>
                      <span className="text-xs text-[#6E7872] ml-2">
                        {categoryLabelMap.get(ing.category)?.split(' ')[0] ?? ing.category}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-medium tabular-nums text-[#1B5E42] whitespace-nowrap shrink-0">
                      {qtyText || 'As needed'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Add to Calendar */}
          <section className="pb-6 border-b border-[#DFE4E1]">
            <h3 className="text-sm font-semibold text-[#151A17] mb-3">Add to This Week</h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scheduleDay}
                onChange={(e) => setScheduleDay(e.target.value as DayKey)}
                aria-label="Select day"
                className="px-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
              >
                {DAYS_OF_WEEK.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label}
                  </option>
                ))}
              </select>
              <select
                value={schedulePeriod}
                onChange={(e) => setSchedulePeriod(e.target.value as MealPeriod)}
                aria-label="Select meal period"
                className="px-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
              >
                {MEAL_PERIODS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleScheduleClick}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4" />
                {scheduledToast ? 'Added to calendar' : `Schedule (${servings} srv)`}
              </button>
            </div>
          </section>

          {/* Method / Instructions */}
          <section>
            <h3 className="text-sm font-semibold text-[#151A17] mb-4">Preparation Steps</h3>
            {recipe.instructions.length === 0 ? (
              <p className="text-sm text-[#6E7872]">
                No instructions added yet. Edit this recipe to add steps.
              </p>
            ) : (
              <ol className="space-y-4">
                {recipe.instructions.map((step, idx) => (
                  <li key={idx} className="flex gap-3.5 text-sm leading-relaxed text-[#2D3530]">
                    <span className="font-mono text-xs font-medium tabular-nums text-[#1B5E42] pt-0.5 shrink-0 w-5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
