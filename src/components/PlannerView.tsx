import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Minus,
  Plus,
  Search,
  ShoppingBasket,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatWeekRangeLabel, getWeekDates, getWeekKey } from '../lib/dates';
import { calculateRecipeNutrition } from '../lib/nutrition';
import {
  BLUEPRINT_LIMITS,
  DayKey,
  DAYS_OF_WEEK,
  DragPayload,
  MEAL_PERIODS,
  MealPeriod,
  MealSlot,
  NutritionTotals,
  Recipe,
} from '../types';
import { RecipeImage } from './RecipeImage';

interface PlannerViewProps {
  weekKey: string;
  onChangeWeek: (newWeekKey: string) => void;
  recipes: Recipe[];
  slots: MealSlot[];
  groceryCount: number;
  groceryRemaining: number;
  onOpenRecipe: (recipe: Recipe, servings?: number) => void;
  onToggleFavorite: (recipe: Recipe) => void;
  onAddSlot: (day: DayKey, mealPeriod: MealPeriod, recipeId: string, servings: number) => void;
  onMoveSlot: (slotId: string, day: DayKey, mealPeriod: MealPeriod) => void;
  onUpdateSlotServings: (slotId: string, servings: number) => void;
  onRemoveSlot: (slotId: string) => void;
  onClearWeek: () => void;
  onOpenGrocery: () => void;
  onNewRecipe: () => void;
  onDuplicateSlot: (slot: MealSlot) => void;
}

type TrayFilter = 'all' | 'favorites' | 'breakfast' | 'lunch' | 'dinner';

const DRAG_MIME = 'application/x-mise-drag';

export function PlannerView({
  weekKey,
  onChangeWeek,
  recipes,
  slots,
  groceryCount,
  groceryRemaining,
  onOpenRecipe,
  onToggleFavorite,
  onAddSlot,
  onMoveSlot,
  onUpdateSlotServings,
  onRemoveSlot,
  onClearWeek,
  onOpenGrocery,
  onNewRecipe,
  onDuplicateSlot,
}: PlannerViewProps) {
  const [trayQuery, setTrayQuery] = useState('');
  const [trayFilter, setTrayFilter] = useState<TrayFilter>('all');
  const [activeDrag, setActiveDrag] = useState<DragPayload | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);
  const [pickerCell, setPickerCell] = useState<{ day: DayKey; period: MealPeriod } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const currentWeekKey = useMemo(() => getWeekKey(new Date()), []);
  const weekDates = useMemo(() => getWeekDates(weekKey), [weekKey]);
  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = trayQuery.trim().toLowerCase();
    return recipes
      .filter((r) => {
        if (trayFilter === 'favorites' && !r.isFavorite) return false;
        if (trayFilter !== 'all' && trayFilter !== 'favorites' && r.mealType !== trayFilter) {
          return false;
        }
        if (q) {
          const hay = `${r.title} ${r.tags.join(' ')} ${r.description}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || a.title.localeCompare(b.title));
  }, [recipes, trayFilter, trayQuery]);

  // Precompute per-serving nutrition for each recipe
  const recipeNutritionById = useMemo(() => {
    const map = new Map<string, NutritionTotals>();
    for (const r of recipes) {
      map.set(r.id, calculateRecipeNutrition(r, r.baseServings).perServing);
    }
    return map;
  }, [recipes]);

  // Sum per-serving calories & macros per day column
  const dailyTotalsByDay = useMemo(() => {
    const map = new Map<DayKey, NutritionTotals>();
    for (const d of DAYS_OF_WEEK) {
      map.set(d.key, { calories: 0, protein: 0, carbs: 0, fat: 0 });
    }
    for (const s of slots) {
      const m = recipeNutritionById.get(s.recipeId);
      if (!m) continue;
      const cur = map.get(s.day);
      if (!cur) continue;
      cur.calories += m.calories;
      cur.protein += m.protein;
      cur.carbs += m.carbs;
      cur.fat += m.fat;
    }
    return map;
  }, [slots, recipeNutritionById]);

  // Summary metrics
  const stats = useMemo(() => {
    let totalServings = 0;
    let activeDaysCount = 0;
    let totalDailyCalSum = 0;
    for (const s of slots) {
      totalServings += s.servings;
    }
    for (const d of DAYS_OF_WEEK) {
      const t = dailyTotalsByDay.get(d.key);
      if (t && t.calories > 0) {
        activeDaysCount++;
        totalDailyCalSum += t.calories;
      }
    }
    return {
      mealsPlanned: slots.length,
      totalServings,
      avgDailyCalories: activeDaysCount > 0 ? Math.round(totalDailyCalSum / activeDaysCount) : 0,
    };
  }, [slots, dailyTotalsByDay]);

  const slotsByCell = useMemo(() => {
    const map = new Map<string, MealSlot[]>();
    for (const s of slots) {
      const key = `${s.day}:${s.mealPeriod}`;
      const existing = map.get(key);
      if (existing) existing.push(s);
      else map.set(key, [s]);
    }
    return map;
  }, [slots]);

  const handleDragStartRecipe = (e: React.DragEvent, recipe: Recipe) => {
    const payload: DragPayload = {
      kind: 'recipe',
      recipeId: recipe.id,
      servings: recipe.baseServings,
    };
    setActiveDrag(payload);
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', recipe.title);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDragStartSlot = (e: React.DragEvent, slot: MealSlot) => {
    const payload: DragPayload = {
      kind: 'slot',
      recipeId: slot.recipeId,
      slotId: slot.id,
      servings: slot.servings,
    };
    setActiveDrag(payload);
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', recipeById.get(slot.recipeId)?.title || 'Meal');
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setActiveDrag(null);
    setHoverTarget(null);
  };

  const handleDragOverCell = (e: React.DragEvent, cellKey: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = activeDrag?.kind === 'slot' ? 'move' : 'copy';
    if (hoverTarget !== cellKey) {
      setHoverTarget(cellKey);
    }
  };

  const handleDropOnCell = (e: React.DragEvent, day: DayKey, period: MealPeriod) => {
    e.preventDefault();
    setHoverTarget(null);

    let payload: DragPayload | null = activeDrag;
    if (!payload) {
      try {
        const raw = e.dataTransfer.getData(DRAG_MIME);
        if (raw) payload = JSON.parse(raw) as DragPayload;
      } catch {
        payload = null;
      }
    }
    setActiveDrag(null);
    if (!payload) return;

    if (payload.kind === 'slot' && payload.slotId) {
      onMoveSlot(payload.slotId, day, period);
    } else if (payload.kind === 'recipe') {
      const recipe = recipeById.get(payload.recipeId);
      onAddSlot(day, period, payload.recipeId, payload.servings || recipe?.baseServings || 4);
    }
  };

  const shiftWeek = (delta: number) => {
    const parts = weekKey.split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, (parts[2] || 1) + delta * 7);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    onChangeWeek(`${y}-${m}-${day}`);
  };

  const quickAddRecipeToNextSlot = (recipe: Recipe) => {
    const targetPeriod: MealPeriod = recipe.mealType === 'snack' ? 'lunch' : recipe.mealType;
    const freeDay =
      DAYS_OF_WEEK.find((d) => !slotsByCell.has(`${d.key}:${targetPeriod}`))?.key || 'mon';
    onAddSlot(freeDay, targetPeriod, recipe.id, recipe.baseServings);
  };

  return (
    <div className="space-y-6">
      {/* Week Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center border border-[#DFE4E1] bg-white rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              aria-label="Previous week"
              className="p-2 text-[#515B55] hover:bg-[#F6F8F7] hover:text-[#151A17] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3.5 text-sm font-medium text-[#151A17] tabular-nums whitespace-nowrap">
              {formatWeekRangeLabel(weekKey)}
            </span>
            <button
              type="button"
              onClick={() => shiftWeek(1)}
              aria-label="Next week"
              className="p-2 text-[#515B55] hover:bg-[#F6F8F7] hover:text-[#151A17] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {weekKey !== currentWeekKey && (
            <button
              type="button"
              onClick={() => onChangeWeek(currentWeekKey)}
              className="px-3 py-1.5 text-xs font-medium text-[#1B5E42] hover:bg-[#EAF3EE] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {slots.length > 0 && (
            confirmClear ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                <span className="text-xs text-[#991B1B] font-medium">Clear week?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearWeek();
                    setConfirmClear(false);
                  }}
                  className="text-xs font-semibold text-[#991B1B] underline cursor-pointer"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs text-[#515B55] cursor-pointer"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-3 py-2 text-xs font-medium text-[#515B55] hover:text-[#B91C1C] transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear Week
              </button>
            )
          )}
          <button
            type="button"
            onClick={onOpenGrocery}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-[#DFE4E1] text-[#151A17] rounded-lg hover:border-[#1B5E42] hover:text-[#1B5E42] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBasket className="w-4 h-4" />
            <span>
              Grocery List
              {groceryCount > 0 && (
                <span className="ml-1.5 font-mono tabular-nums text-[#1B5E42]">
                  {groceryRemaining}/{groceryCount}
                </span>
              )}
            </span>
          </button>
        </div>
      </div>

      {/* Compact 4-Column Metric Strip (Single-level hairline grid, zero pills) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#DFE4E1] bg-white rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#DFE4E1]">
        <div className="px-5 py-3.5">
          <p className="text-xs text-[#6E7872]">Meals planned</p>
          <p className="text-xl font-semibold text-[#151A17] font-mono tabular-nums mt-0.5">
            {stats.mealsPlanned}
          </p>
        </div>
        <div className="px-5 py-3.5 border-l lg:border-l-0 border-[#DFE4E1]">
          <p className="text-xs text-[#6E7872]">Total servings</p>
          <p className="text-xl font-semibold text-[#151A17] font-mono tabular-nums mt-0.5">
            {stats.totalServings}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-[#6E7872]">Avg daily kcal (per srv)</p>
          <p className="text-xl font-semibold text-[#151A17] font-mono tabular-nums mt-0.5">
            {stats.avgDailyCalories > 0 ? `${stats.avgDailyCalories.toLocaleString()}` : '0'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenGrocery}
          className="px-5 py-3.5 text-left border-l lg:border-l-0 border-[#DFE4E1] hover:bg-[#F6F8F7] transition-colors cursor-pointer rounded-br-xl lg:rounded-r-xl"
        >
          <p className="text-xs text-[#6E7872]">Items to buy</p>
          <p className="text-xl font-semibold text-[#1B5E42] font-mono tabular-nums mt-0.5">
            {groceryCount}
          </p>
        </button>
      </div>

      {/* Main Split Workspace: Draggable Recipe Tray + 7-Day Calendar */}
      <div className="flex flex-col xl:flex-row gap-6 items-start">
        {/* Draggable Recipe Tray */}
        <aside className="w-full xl:w-[292px] shrink-0 bg-white border border-[#DFE4E1] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#DFE4E1] space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-[#151A17]">Recipe Tray</h2>
              <span className="text-xs text-[#6E7872] font-mono tabular-nums">
                Drag to plan
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#6E7872] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={trayQuery}
                onChange={(e) => setTrayQuery(e.target.value)}
                placeholder="Search recipes..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F6F8F7] border border-transparent focus:border-[#1B5E42] focus:bg-white rounded-lg text-[#151A17] focus:outline-none transition-colors"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EEF1EF] rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'favorites', label: 'Saved' },
                  { id: 'breakfast', label: 'Bfast' },
                  { id: 'lunch', label: 'Lunch' },
                  { id: 'dinner', label: 'Dinner' },
                ] as { id: TrayFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTrayFilter(tab.id)}
                  className={`flex-1 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    trayFilter === tab.id
                      ? 'bg-white text-[#151A17] shadow-xs'
                      : 'text-[#515B55] hover:text-[#151A17]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#EEF1EF] max-h-[640px] overflow-y-auto">
            {filteredRecipes.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm text-[#515B55]">No matching recipes found.</p>
                <button
                  type="button"
                  onClick={onNewRecipe}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B5E42] bg-[#EAF3EE] rounded-md hover:bg-[#d9ebe1] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Recipe
                </button>
              </div>
            ) : (
              filteredRecipes.map((recipe) => {
                const total = recipe.prepMinutes + recipe.cookMinutes;
                return (
                  <div
                    key={recipe.id}
                    draggable
                    onDragStart={(e) => handleDragStartRecipe(e, recipe)}
                    onDragEnd={handleDragEnd}
                    className="group flex items-center gap-2.5 p-3 bg-white hover:bg-[#F6F8F7] transition-colors cursor-grab active:cursor-grabbing select-none"
                  >
                    <GripVertical
                      className="w-4 h-4 text-[#B6BFB9] group-hover:text-[#6E7872] shrink-0"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() => onOpenRecipe(recipe)}
                      className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[#EEF1EF] cursor-pointer"
                      aria-label={`View ${recipe.title}`}
                    >
                      <RecipeImage src={recipe.imageUrl} alt={recipe.title} iconSize="w-4 h-4" />
                    </button>
                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => onOpenRecipe(recipe)}
                    >
                      <p className="text-sm font-medium text-[#151A17] truncate leading-snug">
                        {recipe.title}
                      </p>
                      <p className="text-[11px] text-[#6E7872] font-mono tabular-nums mt-0.5 truncate">
                        {recipe.baseServings}s
                        {recipeNutritionById.get(recipe.id)
                          ? ` · ${recipeNutritionById.get(recipe.id)!.calories} kcal`
                          : ''}
                        {total > 0 ? ` · ${total}m` : ''}
                      </p>
                    </div>
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(recipe)}
                        aria-label={recipe.isFavorite ? 'Remove favorite' : 'Favorite recipe'}
                        className="p-1 text-[#6E7872] hover:text-[#1B5E42] cursor-pointer"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            recipe.isFavorite ? 'fill-[#1B5E42] text-[#1B5E42]' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => quickAddRecipeToNextSlot(recipe)}
                        title="Add to next open day"
                        aria-label={`Add ${recipe.title} to calendar`}
                        className="p-1 rounded text-[#515B55] hover:bg-[#EAF3EE] hover:text-[#1B5E42] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* 7-Day Drag-and-Drop Calendar */}
        <div className="flex-1 min-w-0 w-full bg-white border border-[#DFE4E1] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[880px]">
              {/* Day Column Headers */}
              <div className="grid grid-cols-[80px_repeat(7,minmax(0,1fr))] border-b border-[#DFE4E1] bg-[#FAFBFB]">
                <div className="p-3" />
                {weekDates.map((d) => (
                  <div
                    key={d.key}
                    className={`px-2.5 py-3 border-l border-[#DFE4E1] text-center ${
                      d.isToday ? 'bg-[#EAF3EE]/60' : ''
                    }`}
                  >
                    <p
                      className={`text-[11px] font-medium ${
                        d.isToday ? 'text-[#1B5E42]' : 'text-[#6E7872]'
                      }`}
                    >
                      {d.short}
                    </p>
                    <p
                      className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                        d.isToday ? 'text-[#1B5E42]' : 'text-[#151A17]'
                      }`}
                    >
                      {d.dateNum}
                    </p>
                  </div>
                ))}
              </div>

              {/* Meal Period Rows */}
              {MEAL_PERIODS.map((period, rowIdx) => (
                <div
                  key={period.key}
                  className={`grid grid-cols-[80px_repeat(7,minmax(0,1fr))] ${
                    rowIdx > 0 ? 'border-t border-[#DFE4E1]' : ''
                  }`}
                >
                  <div className="p-3 flex items-start justify-end pr-3 pt-4 text-xs font-medium text-[#515B55] bg-[#FAFBFB]">
                    {period.label}
                  </div>

                  {weekDates.map((day) => {
                    const cellKey = `${day.key}:${period.key}`;
                    const cellSlots = slotsByCell.get(cellKey) || [];
                    const isOver = hoverTarget === cellKey;

                    return (
                      <div
                        key={cellKey}
                        onDragOver={(e) => handleDragOverCell(e, cellKey)}
                        onDragLeave={() => {
                          if (hoverTarget === cellKey) setHoverTarget(null);
                        }}
                        onDrop={(e) => handleDropOnCell(e, day.key, period.key)}
                        className={`group/cell min-h-[154px] border-l border-[#DFE4E1] p-1.5 flex flex-col gap-1.5 transition-colors ${
                          isOver
                            ? 'bg-[#EAF3EE] outline-2 outline-dashed -outline-offset-2 outline-[#1B5E42]'
                            : day.isToday
                            ? 'bg-[#F8FBF9]'
                            : 'bg-white'
                        }`}
                      >
                        {cellSlots.map((slot) => {
                          const recipe = recipeById.get(slot.recipeId);
                          if (!recipe) return null;
                          const isScaled = slot.servings !== recipe.baseServings;

                          return (
                            <div
                              key={slot.id}
                              draggable
                              onDragStart={(e) => handleDragStartSlot(e, slot)}
                              onDragEnd={handleDragEnd}
                              className="group/card flex flex-col rounded-lg border border-[#DFE4E1] bg-white hover:border-[#B8D3C6] overflow-hidden cursor-grab active:cursor-grabbing transition-colors"
                            >
                              <div
                                onClick={() => onOpenRecipe(recipe, slot.servings)}
                                className="relative h-14 w-full bg-[#EEF1EF] cursor-pointer overflow-hidden"
                              >
                                <RecipeImage
                                  src={recipe.imageUrl}
                                  alt={recipe.title}
                                  iconSize="w-4 h-4"
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveSlot(slot.id);
                                  }}
                                  aria-label={`Remove ${recipe.title}`}
                                  className="opacity-0 group-hover/card:opacity-100 focus:opacity-100 absolute top-1 right-1 p-1 rounded bg-white/95 text-[#515B55] hover:text-[#B91C1C] transition-opacity cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>

                              <div className="p-2 space-y-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenRecipe(recipe, slot.servings)}
                                  className="text-left text-[12px] font-medium text-[#151A17] leading-tight line-clamp-2 hover:text-[#1B5E42] cursor-pointer w-full"
                                >
                                  {recipe.title}
                                </button>
                                {recipeNutritionById.get(recipe.id) && (
                                  <p className="text-[10px] font-mono tabular-nums text-[#6E7872]">
                                    {recipeNutritionById.get(recipe.id)!.calories} kcal ·{' '}
                                    {recipeNutritionById.get(recipe.id)!.protein}g P
                                  </p>
                                )}

                                {/* Inline Dynamic Serving Scaler */}
                                <div className="flex items-center justify-between gap-1 pt-0.5">
                                  <div className="inline-flex items-center border border-[#DFE4E1] rounded bg-[#FAFBFB]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateSlotServings(
                                          slot.id,
                                          Math.max(BLUEPRINT_LIMITS.minServings, slot.servings - 1)
                                        )
                                      }
                                      aria-label="Decrease meal servings"
                                      className="p-1 text-[#515B55] hover:text-[#151A17] cursor-pointer"
                                    >
                                      <Minus className="w-2.5 h-2.5" />
                                    </button>
                                    <span
                                      className={`px-1 text-[10px] font-mono tabular-nums font-medium ${
                                        isScaled ? 'text-[#1B5E42]' : 'text-[#515B55]'
                                      }`}
                                      title={
                                        isScaled
                                          ? `Scaled from base ${recipe.baseServings} servings`
                                          : 'Base serving count'
                                      }
                                    >
                                      {slot.servings}s
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateSlotServings(
                                          slot.id,
                                          Math.min(BLUEPRINT_LIMITS.maxServings, slot.servings + 1)
                                        )
                                      }
                                      aria-label="Increase meal servings"
                                      className="p-1 text-[#515B55] hover:text-[#151A17] cursor-pointer"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                    </button>
                                  </div>

                                  <div className="flex items-center">
                                    <button
                                      type="button"
                                      onClick={() => onDuplicateSlot(slot)}
                                      title="Copy to next day"
                                      aria-label="Copy to next day"
                                      className="opacity-0 group-hover/card:opacity-100 focus:opacity-100 p-1 text-[#6E7872] hover:text-[#1B5E42] transition-opacity cursor-pointer"
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRemoveSlot(slot.id)}
                                      title="Remove meal"
                                      aria-label="Remove meal"
                                      className="sm:hidden p-1 text-[#6E7872] hover:text-[#B91C1C] cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => setPickerCell({ day: day.key, period: period.key })}
                          className={`mt-auto w-full py-1.5 rounded-md text-[11px] font-medium transition-all flex items-center justify-center gap-1 cursor-pointer ${
                            cellSlots.length === 0
                              ? 'flex-1 text-[#9AA49E] opacity-0 group-hover/cell:opacity-100 focus:opacity-100 hover:bg-[#F6F8F7] hover:text-[#1B5E42]'
                              : 'text-[#6E7872] opacity-0 group-hover/cell:opacity-100 focus:opacity-100 hover:bg-[#F6F8F7] hover:text-[#1B5E42]'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                          <span>{cellSlots.length === 0 ? 'Add meal' : 'Add'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}

              {/* Daily Nutrition Totals Row */}
              <div className="grid grid-cols-[80px_repeat(7,minmax(0,1fr))] border-t border-[#DFE4E1] bg-[#FAFBFB]">
                <div className="px-2.5 py-3 flex flex-col items-end justify-center text-right">
                  <span className="text-[11px] font-semibold text-[#151A17] leading-tight">
                    Daily Totals
                  </span>
                  <span className="text-[10px] text-[#6E7872] leading-tight">per serving</span>
                </div>
                {weekDates.map((day) => {
                  const totals = dailyTotalsByDay.get(day.key) || {
                    calories: 0,
                    protein: 0,
                    carbs: 0,
                    fat: 0,
                  };
                  const hasMeals = totals.calories > 0;
                  return (
                    <div
                      key={`total-${day.key}`}
                      className={`px-2 py-2.5 border-l border-[#DFE4E1] text-center font-mono tabular-nums ${
                        day.isToday ? 'bg-[#EAF3EE]/50' : ''
                      }`}
                    >
                      {hasMeals ? (
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-[#151A17]">
                            {totals.calories.toLocaleString()} kcal
                          </p>
                          <p className="text-[10px] text-[#515B55] leading-snug">
                            <span className="text-[#1B5E42] font-medium">{totals.protein}P</span>
                            <span className="mx-1 text-[#C5CEC8]">·</span>
                            <span>{totals.carbs}C</span>
                            <span className="mx-1 text-[#C5CEC8]">·</span>
                            <span className="text-[#92400E]">{totals.fat}F</span>
                          </p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#B6BFB9]">—</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Meal Picker Modal (for touch / click-to-assign) */}
      {pickerCell && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#151A17]/35 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerCell(null);
          }}
        >
          <div className="bg-white border border-[#DFE4E1] rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#DFE4E1]">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#151A17]">
                  Add to {DAYS_OF_WEEK.find((d) => d.key === pickerCell.day)?.label}{' '}
                  {MEAL_PERIODS.find((p) => p.key === pickerCell.period)?.label}
                </h3>
                <p className="text-xs text-[#6E7872]">Choose a recipe from your library.</p>
              </div>
              <button
                type="button"
                onClick={() => setPickerCell(null)}
                aria-label="Close picker"
                className="p-1.5 text-[#515B55] hover:bg-[#EEF1EF] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[#EEF1EF]">
              {recipes.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-sm text-[#515B55]">Your recipe library is empty.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerCell(null);
                      onNewRecipe();
                    }}
                    className="px-4 py-2 text-xs font-medium bg-[#1B5E42] text-white rounded-lg cursor-pointer"
                  >
                    Create First Recipe
                  </button>
                </div>
              ) : (
                recipes.map((recipe) => (
                  <button
                    key={recipe.id}
                    type="button"
                    onClick={() => {
                      onAddSlot(pickerCell.day, pickerCell.period, recipe.id, recipe.baseServings);
                      setPickerCell(null);
                    }}
                    className="w-full flex items-center gap-3 p-3.5 text-left hover:bg-[#F6F8F7] transition-colors cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-[#EEF1EF]">
                      <RecipeImage src={recipe.imageUrl} alt={recipe.title} iconSize="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#151A17] truncate">{recipe.title}</p>
                      <p className="text-xs text-[#6E7872] tabular-nums">
                        {recipe.mealType.charAt(0).toUpperCase() + recipe.mealType.slice(1)} ·{' '}
                        {recipe.baseServings} servings
                      </p>
                    </div>
                    <Plus className="w-4 h-4 text-[#1B5E42] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
