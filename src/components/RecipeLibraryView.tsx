import { useMemo, useState } from 'react';
import { CalendarPlus, Plus, Search, Star } from 'lucide-react';
import { formatMinutes } from '../lib/dates';
import { calculateRecipeNutrition } from '../lib/nutrition';
import { DayKey, MealPeriod, MealType, Recipe } from '../types';
import { RecipeImage } from './RecipeImage';

interface RecipeLibraryViewProps {
  recipes: Recipe[];
  onOpenRecipe: (recipe: Recipe) => void;
  onToggleFavorite: (recipe: Recipe) => void;
  onQuickSchedule: (recipe: Recipe, day: DayKey, period: MealPeriod, servings: number) => void;
  onNewRecipe: () => void;
}

type LibraryFilter = 'all' | 'favorites' | MealType;
type SortOption = 'favorites' | 'time' | 'title';

export function RecipeLibraryView({
  recipes,
  onOpenRecipe,
  onToggleFavorite,
  onQuickSchedule,
  onNewRecipe,
}: RecipeLibraryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('favorites');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = recipes.filter((r) => {
      if (filter === 'favorites' && !r.isFavorite) return false;
      if (filter !== 'all' && filter !== 'favorites' && r.mealType !== filter) return false;
      if (q) {
        const hay = `${r.title} ${r.description} ${r.tags.join(' ')} ${r.ingredients
          .map((i) => i.name)
          .join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'favorites') {
        const favDiff = Number(b.isFavorite) - Number(a.isFavorite);
        if (favDiff !== 0) return favDiff;
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'time') {
        return a.prepMinutes + a.cookMinutes - (b.prepMinutes + b.cookMinutes);
      }
      return a.title.localeCompare(b.title);
    });

    return list;
  }, [recipes, query, filter, sortBy]);

  const handleQuickAdd = (recipe: Recipe) => {
    const period: MealPeriod = recipe.mealType === 'snack' ? 'lunch' : recipe.mealType;
    onQuickSchedule(recipe, 'mon', period, recipe.baseServings);
    setJustAddedId(recipe.id);
    window.setTimeout(() => setJustAddedId((curr) => (curr === recipe.id ? null : curr)), 1600);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#151A17] tracking-tight">
            Recipe Library
          </h1>
          <p className="text-sm text-[#515B55] mt-1">
            {recipes.length} saved {recipes.length === 1 ? 'recipe' : 'recipes'} · Click any dish to
            scale ingredients up or down by serving count.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-4 h-4 text-[#6E7872] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title or ingredient..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort recipes"
            className="px-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
          >
            <option value="favorites">Favorites first</option>
            <option value="time">Quickest first</option>
            <option value="title">Alphabetical</option>
          </select>
        </div>
      </div>

      {/* Segmented Interactive Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#EEF1EF] rounded-lg w-fit overflow-x-auto max-w-full">
        {(
          [
            { id: 'all', label: 'All Recipes' },
            { id: 'favorites', label: 'Favorites' },
            { id: 'breakfast', label: 'Breakfast' },
            { id: 'lunch', label: 'Lunch' },
            { id: 'dinner', label: 'Dinner' },
            { id: 'snack', label: 'Snack' },
          ] as { id: LibraryFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab.id
                ? 'bg-white text-[#151A17] shadow-xs'
                : 'text-[#515B55] hover:text-[#151A17]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-12 text-center space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#151A17]">No recipes here yet</h2>
          <p className="text-sm text-[#515B55] max-w-md mx-auto">
            {query || filter !== 'all'
              ? 'Try clearing your search or choosing another meal filter.'
              : 'Save your favorite go-to meals to scale servings and drag them onto your weekly calendar.'}
          </p>
          <button
            type="button"
            onClick={onNewRecipe}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Recipe
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((recipe) => {
            const totalTime = recipe.prepMinutes + recipe.cookMinutes;
            const macros = calculateRecipeNutrition(recipe, recipe.baseServings).perServing;
            return (
              <article
                key={recipe.id}
                className="group flex flex-col bg-white border border-[#DFE4E1] rounded-xl overflow-hidden hover:border-[#B8D3C6] transition-colors"
              >
                <div
                  onClick={() => onOpenRecipe(recipe)}
                  className="aspect-[4/3] w-full bg-[#EEF1EF] overflow-hidden cursor-pointer relative"
                >
                  <RecipeImage
                    src={recipe.imageUrl}
                    alt={recipe.title}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>

                <div className="flex-1 flex flex-col p-5">
                  {/* Quiet Unboxed Metadata (Zero Pills) */}
                  <p className="text-xs text-[#6E7872] tabular-nums mb-1.5">
                    <span>{recipe.mealType.charAt(0).toUpperCase() + recipe.mealType.slice(1)}</span>
                    {totalTime > 0 && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span>{formatMinutes(totalTime)}</span>
                      </>
                    )}
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span>{recipe.baseServings} srv</span>
                  </p>

                  <h2
                    onClick={() => onOpenRecipe(recipe)}
                    className="font-display text-xl font-semibold text-[#151A17] leading-snug cursor-pointer hover:text-[#1B5E42] transition-colors"
                  >
                    {recipe.title}
                  </h2>

                  {recipe.description && (
                    <p className="text-sm text-[#515B55] mt-2 line-clamp-2 leading-relaxed">
                      {recipe.description}
                    </p>
                  )}

                  {/* Auto-computed per-serving macros */}
                  <p className="text-[11px] font-mono tabular-nums text-[#515B55] mt-3">
                    <span className="text-[#151A17] font-medium">{macros.calories} kcal</span>
                    <span className="mx-1.5 text-[#C5CEC8]">·</span>
                    <span>{macros.protein}g P</span>
                    <span className="mx-1.5 text-[#C5CEC8]">·</span>
                    <span>{macros.carbs}g C</span>
                    <span className="mx-1.5 text-[#C5CEC8]">·</span>
                    <span>{macros.fat}g F</span>
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-4 mt-auto border-t border-[#EEF1EF]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenRecipe(recipe)}
                        className="text-xs font-medium text-[#1B5E42] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        View &amp; scale
                      </button>
                      <span className="text-[#DFE4E1]" aria-hidden="true">
                        |
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickAdd(recipe)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#515B55] hover:text-[#151A17] cursor-pointer whitespace-nowrap"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        {justAddedId === recipe.id ? 'Added to Mon' : 'Plan'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleFavorite(recipe)}
                      aria-label={recipe.isFavorite ? 'Remove favorite' : 'Favorite recipe'}
                      className="p-1.5 rounded-md text-[#6E7872] hover:bg-[#EAF3EE] hover:text-[#1B5E42] transition-colors cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          recipe.isFavorite ? 'fill-[#1B5E42] text-[#1B5E42]' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
