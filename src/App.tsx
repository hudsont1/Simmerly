/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { BookOpen, LogIn, LogOut, Plus } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GroceryChecklistView } from './components/GroceryChecklistView';
import { PantryView } from './components/PantryView';
import { PlannerView } from './components/PlannerView';
import { RecipeDetailDrawer } from './components/RecipeDetailDrawer';
import { RecipeFormModal } from './components/RecipeFormModal';
import { RecipeLibraryView } from './components/RecipeLibraryView';
import {
  buildStarterMealSlots,
  buildStarterPantryItems,
  buildStarterRecipes,
} from './data/starterRecipes';
import { getWeekKey } from './lib/dates';
import {
  auth,
  clearWeekMealSlotsDoc,
  createCustomGroceryDoc,
  createMealSlotDoc,
  createPantryItemDoc,
  createRecipeDoc,
  createSafeId,
  deleteCustomGroceryDoc,
  deleteMealSlotDoc,
  deletePantryItemDoc,
  deleteRecipeAndSlotsDoc,
  ensureUserProfile,
  fetchCustomGroceries,
  fetchPantryItems,
  fetchUserRecipes,
  fetchWeekCheckedState,
  fetchWeekMealSlots,
  googleProvider,
  moveMealSlotDoc,
  seedStarterDataForUser,
  setGroceryCheckedDoc,
  toggleCustomGroceryDoc,
  toggleRecipeFavoriteDoc,
  updateMealSlotServingsDoc,
  updatePantryItemAmountDoc,
  updateRecipeDoc,
} from './lib/firebase';
import { compileGroceryList, normalizeIngredientName } from './lib/ingredients';
import {
  AppView,
  CompiledGroceryItem,
  CustomGroceryItem,
  DayKey,
  DAYS_OF_WEEK,
  GroceryCategory,
  MealPeriod,
  MealSlot,
  PantryItem,
  Recipe,
} from './types';

const GUEST_STORAGE_KEY = 'mise_guest_workspace_v1';

interface GuestState {
  recipes: Recipe[];
  slotsByWeek: Record<string, MealSlot[]>;
  checkedByWeek: Record<string, Record<string, boolean>>;
  customByWeek: Record<string, CustomGroceryItem[]>;
  pantryItems: PantryItem[];
}

function loadInitialGuestState(defaultWeekKey: string): GuestState {
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GuestState;
      if (Array.isArray(parsed.recipes) && parsed.recipes.length > 0) {
        return {
          recipes: parsed.recipes,
          slotsByWeek: parsed.slotsByWeek || {},
          checkedByWeek: parsed.checkedByWeek || {},
          customByWeek: parsed.customByWeek || {},
          pantryItems: Array.isArray(parsed.pantryItems)
            ? parsed.pantryItems
            : buildStarterPantryItems('guest'),
        };
      }
    }
  } catch {
    // Fallback to starter seed
  }
  return {
    recipes: buildStarterRecipes('guest'),
    slotsByWeek: {
      [defaultWeekKey]: buildStarterMealSlots('guest', defaultWeekKey),
    },
    checkedByWeek: {},
    customByWeek: {},
    pantryItems: buildStarterPantryItems('guest'),
  };
}

function MiseApp() {
  const initialWeekKey = useMemo(() => getWeekKey(new Date()), []);
  const [view, setView] = useState<AppView>('planner');
  const [weekKey, setWeekKey] = useState<string>(initialWeekKey);

  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [starterSeeded, setStarterSeeded] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Guest fallback state (persisted to localStorage)
  const [guestState, setGuestState] = useState<GuestState>(() =>
    loadInitialGuestState(initialWeekKey)
  );

  // Cloud state
  const [cloudRecipes, setCloudRecipes] = useState<Recipe[]>([]);
  const [cloudSlots, setCloudSlots] = useState<MealSlot[]>([]);
  const [cloudChecked, setCloudChecked] = useState<Record<string, boolean>>({});
  const [cloudCustom, setCloudCustom] = useState<CustomGroceryItem[]>([]);
  const [cloudPantry, setCloudPantry] = useState<PantryItem[]>([]);

  // UI Overlays
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null);
  const [activeRecipeServings, setActiveRecipeServings] = useState<number | undefined>(undefined);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  // Persist guest workspace
  useEffect(() => {
    if (user) return;
    try {
      window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(guestState));
    } catch {
      // Ignore storage quota errors
    }
  }, [guestState, user]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load user's profile and recipes when signed in
  const loadCloudData = useCallback(
    async (uid: string, targetWeek: string) => {
      setCloudLoading(true);
      try {
        const [recipesRes, slotsRes, checkedRes, customRes, pantryRes] = await Promise.all([
          fetchUserRecipes(uid),
          fetchWeekMealSlots(uid, targetWeek),
          fetchWeekCheckedState(uid, targetWeek),
          fetchCustomGroceries(uid, targetWeek),
          fetchPantryItems(uid),
        ]);
        setCloudRecipes(recipesRes);
        setCloudSlots(slotsRes);
        setCloudChecked(checkedRes);
        setCloudCustom(customRes);
        setCloudPantry(pantryRes);
      } finally {
        setCloudLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    (async () => {
      const profile = await ensureUserProfile({
        uid: user.uid,
        displayName: user.displayName,
        photoURL: user.photoURL,
      });
      if (cancelled) return;
      setStarterSeeded(profile.seededStarter);
      await loadCloudData(user.uid, weekKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, weekKey, loadCloudData]);

  // Unified data selectors
  const recipes = user ? cloudRecipes : guestState.recipes;
  const slots = user ? cloudSlots : guestState.slotsByWeek[weekKey] || [];
  const checkedMap = user ? cloudChecked : guestState.checkedByWeek[weekKey] || {};
  const customItems = user ? cloudCustom : guestState.customByWeek[weekKey] || [];
  const pantryItems = user ? cloudPantry : guestState.pantryItems;

  const activeRecipe = useMemo(
    () => recipes.find((r) => r.id === activeRecipeId) || null,
    [recipes, activeRecipeId]
  );

  const compiledGrocery = useMemo(
    () =>
      compileGroceryList({
        weekKey,
        slots,
        recipes,
        checkedMap,
        customItems,
        pantryItems,
      }),
    [weekKey, slots, recipes, checkedMap, customItems, pantryItems]
  );

  const groceryToBuy = useMemo(
    () => compiledGrocery.filter((i) => !i.coveredByPantry),
    [compiledGrocery]
  );

  const groceryRemaining = useMemo(
    () => groceryToBuy.filter((i) => !i.checked).length,
    [groceryToBuy]
  );

  // Auth Actions
  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in was interrupted. Please try again.');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setCloudRecipes([]);
    setCloudSlots([]);
    setCloudChecked({});
    setCloudCustom([]);
    setCloudPantry([]);
    showToast('Signed out');
  };

  const handleLoadStarterSet = async () => {
    if (!user || seeding) return;
    setSeeding(true);
    try {
      await seedStarterDataForUser(user.uid, weekKey);
      setStarterSeeded(true);
      await loadCloudData(user.uid, weekKey);
      showToast('Loaded 6 starter recipes');
    } finally {
      setSeeding(false);
    }
  };

  // Recipe CRUD
  const handleSaveRecipe = async (recipe: Recipe, isEditing: boolean) => {
    if (user) {
      if (isEditing) {
        await updateRecipeDoc(user.uid, recipe);
        setCloudRecipes((prev) => prev.map((r) => (r.id === recipe.id ? recipe : r)));
        showToast('Recipe updated');
      } else {
        await createRecipeDoc(user.uid, recipe);
        setCloudRecipes((prev) => [...prev, recipe]);
        showToast('Recipe saved');
      }
    } else {
      setGuestState((prev) => ({
        ...prev,
        recipes: isEditing
          ? prev.recipes.map((r) => (r.id === recipe.id ? recipe : r))
          : [...prev.recipes, recipe],
      }));
      showToast(isEditing ? 'Recipe updated' : 'Recipe saved');
    }
  };

  const handleToggleFavorite = async (recipe: Recipe) => {
    const nextFav = !recipe.isFavorite;
    if (user) {
      setCloudRecipes((prev) =>
        prev.map((r) => (r.id === recipe.id ? { ...r, isFavorite: nextFav } : r))
      );
      await toggleRecipeFavoriteDoc(user.uid, recipe.id, nextFav);
    } else {
      setGuestState((prev) => ({
        ...prev,
        recipes: prev.recipes.map((r) => (r.id === recipe.id ? { ...r, isFavorite: nextFav } : r)),
      }));
    }
  };

  const handleDeleteRecipe = async (recipe: Recipe) => {
    if (user) {
      const allRelated = cloudSlots.filter((s) => s.recipeId === recipe.id).map((s) => s.id);
      await deleteRecipeAndSlotsDoc(user.uid, recipe.id, allRelated);
      setCloudRecipes((prev) => prev.filter((r) => r.id !== recipe.id));
      setCloudSlots((prev) => prev.filter((s) => s.recipeId !== recipe.id));
    } else {
      setGuestState((prev) => {
        const nextSlotsByWeek: Record<string, MealSlot[]> = {};
        for (const [wk, list] of Object.entries(prev.slotsByWeek)) {
          nextSlotsByWeek[wk] = list.filter((s) => s.recipeId !== recipe.id);
        }
        return {
          ...prev,
          recipes: prev.recipes.filter((r) => r.id !== recipe.id),
          slotsByWeek: nextSlotsByWeek,
        };
      });
    }
    showToast('Recipe deleted');
  };

  // Meal Slot Actions
  const handleAddSlot = async (
    day: DayKey,
    mealPeriod: MealPeriod,
    recipeId: string,
    servings: number
  ) => {
    const newSlot: MealSlot = {
      id: createSafeId('slot'),
      ownerId: user?.uid || 'guest',
      weekKey,
      day,
      mealPeriod,
      recipeId,
      servings,
    };

    if (user) {
      setCloudSlots((prev) => [...prev, newSlot]);
      await createMealSlotDoc(user.uid, newSlot);
    } else {
      setGuestState((prev) => ({
        ...prev,
        slotsByWeek: {
          ...prev.slotsByWeek,
          [weekKey]: [...(prev.slotsByWeek[weekKey] || []), newSlot],
        },
      }));
    }
    const dayLabel = DAYS_OF_WEEK.find((d) => d.key === day)?.short || day;
    showToast(`Added to ${dayLabel} ${mealPeriod}`);
  };

  const handleMoveSlot = async (slotId: string, day: DayKey, mealPeriod: MealPeriod) => {
    const existing = slots.find((s) => s.id === slotId);
    if (!existing || (existing.day === day && existing.mealPeriod === mealPeriod)) return;

    if (user) {
      setCloudSlots((prev) =>
        prev.map((s) => (s.id === slotId ? { ...s, day, mealPeriod } : s))
      );
      await moveMealSlotDoc(user.uid, slotId, day, mealPeriod);
    } else {
      setGuestState((prev) => ({
        ...prev,
        slotsByWeek: {
          ...prev.slotsByWeek,
          [weekKey]: (prev.slotsByWeek[weekKey] || []).map((s) =>
            s.id === slotId ? { ...s, day, mealPeriod } : s
          ),
        },
      }));
    }
  };

  const handleUpdateSlotServings = async (slotId: string, servings: number) => {
    if (user) {
      setCloudSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, servings } : s)));
      await updateMealSlotServingsDoc(user.uid, slotId, servings);
    } else {
      setGuestState((prev) => ({
        ...prev,
        slotsByWeek: {
          ...prev.slotsByWeek,
          [weekKey]: (prev.slotsByWeek[weekKey] || []).map((s) =>
            s.id === slotId ? { ...s, servings } : s
          ),
        },
      }));
    }
  };

  const handleRemoveSlot = async (slotId: string) => {
    if (user) {
      setCloudSlots((prev) => prev.filter((s) => s.id !== slotId));
      await deleteMealSlotDoc(user.uid, slotId);
    } else {
      setGuestState((prev) => ({
        ...prev,
        slotsByWeek: {
          ...prev.slotsByWeek,
          [weekKey]: (prev.slotsByWeek[weekKey] || []).filter((s) => s.id !== slotId),
        },
      }));
    }
  };

  const handleDuplicateSlot = (slot: MealSlot) => {
    const idx = DAYS_OF_WEEK.findIndex((d) => d.key === slot.day);
    const nextDay = DAYS_OF_WEEK[(idx + 1) % DAYS_OF_WEEK.length].key;
    void handleAddSlot(nextDay, slot.mealPeriod, slot.recipeId, slot.servings);
  };

  const handleClearWeek = async () => {
    if (user) {
      const ids = cloudSlots.map((s) => s.id);
      setCloudSlots([]);
      if (ids.length > 0) await clearWeekMealSlotsDoc(user.uid, ids);
    } else {
      setGuestState((prev) => ({
        ...prev,
        slotsByWeek: {
          ...prev.slotsByWeek,
          [weekKey]: [],
        },
      }));
    }
    showToast('Week cleared');
  };

  // Grocery Checklist Actions
  const handleToggleGroceryItem = async (item: CompiledGroceryItem) => {
    const nextChecked = !item.checked;
    if (item.isCustom && item.customItemId) {
      if (user) {
        setCloudCustom((prev) =>
          prev.map((c) => (c.id === item.customItemId ? { ...c, checked: nextChecked } : c))
        );
        await toggleCustomGroceryDoc(user.uid, item.customItemId, nextChecked);
      } else {
        setGuestState((prev) => ({
          ...prev,
          customByWeek: {
            ...prev.customByWeek,
            [weekKey]: (prev.customByWeek[weekKey] || []).map((c) =>
              c.id === item.customItemId ? { ...c, checked: nextChecked } : c
            ),
          },
        }));
      }
      return;
    }

    if (user) {
      setCloudChecked((prev) => ({ ...prev, [item.key]: nextChecked }));
      await setGroceryCheckedDoc(user.uid, weekKey, item.key, nextChecked);
    } else {
      setGuestState((prev) => ({
        ...prev,
        checkedByWeek: {
          ...prev.checkedByWeek,
          [weekKey]: {
            ...(prev.checkedByWeek[weekKey] || {}),
            [item.key]: nextChecked,
          },
        },
      }));
    }
  };

  const handleAddCustomGrocery = async (
    name: string,
    amount: number,
    unit: string,
    category: GroceryCategory
  ) => {
    const item: CustomGroceryItem = {
      id: createSafeId('item'),
      ownerId: user?.uid || 'guest',
      weekKey,
      name,
      amount,
      unit,
      category,
      checked: false,
    };

    if (user) {
      setCloudCustom((prev) => [...prev, item]);
      await createCustomGroceryDoc(user.uid, item);
    } else {
      setGuestState((prev) => ({
        ...prev,
        customByWeek: {
          ...prev.customByWeek,
          [weekKey]: [...(prev.customByWeek[weekKey] || []), item],
        },
      }));
    }
    showToast(`Added ${name}`);
  };

  // Pantry Inventory Actions
  const handleAddPantryItem = async (
    name: string,
    amount: number,
    unit: string,
    category: GroceryCategory
  ) => {
    const norm = normalizeIngredientName(name);
    const existing = pantryItems.find(
      (p) => normalizeIngredientName(p.name) === norm && p.unit.toLowerCase() === unit.toLowerCase()
    );
    if (existing) {
      await handleUpdatePantryAmount(existing.id, existing.amount + amount);
      showToast(`Updated ${name} in pantry`);
      return;
    }

    const item: PantryItem = {
      id: createSafeId('pantry'),
      ownerId: user?.uid || 'guest',
      name,
      amount,
      unit,
      category,
    };

    if (user) {
      setCloudPantry((prev) => [...prev, item]);
      await createPantryItemDoc(user.uid, item);
    } else {
      setGuestState((prev) => ({
        ...prev,
        pantryItems: [...prev.pantryItems, item],
      }));
    }
    showToast(`Saved ${name} to pantry`);
  };

  const handleUpdatePantryAmount = async (itemId: string, amount: number) => {
    if (user) {
      setCloudPantry((prev) => prev.map((p) => (p.id === itemId ? { ...p, amount } : p)));
      await updatePantryItemAmountDoc(user.uid, itemId, amount);
    } else {
      setGuestState((prev) => ({
        ...prev,
        pantryItems: prev.pantryItems.map((p) => (p.id === itemId ? { ...p, amount } : p)),
      }));
    }
  };

  const handleDeletePantryItem = async (itemId: string) => {
    if (user) {
      setCloudPantry((prev) => prev.filter((p) => p.id !== itemId));
      await deletePantryItemDoc(user.uid, itemId);
    } else {
      setGuestState((prev) => ({
        ...prev,
        pantryItems: prev.pantryItems.filter((p) => p.id !== itemId),
      }));
    }
    showToast('Removed from pantry');
  };

  const handleMoveGroceryToPantry = async (item: CompiledGroceryItem) => {
    const qty = item.quantities[0];
    await handleAddPantryItem(
      item.name,
      qty ? Math.max(0.25, Math.round(qty.amount * 100) / 100) : 1,
      qty ? qty.unit : '',
      item.category
    );
  };

  const handleDeleteCustomGrocery = async (customItemId: string) => {
    if (user) {
      setCloudCustom((prev) => prev.filter((c) => c.id !== customItemId));
      await deleteCustomGroceryDoc(user.uid, customItemId);
    } else {
      setGuestState((prev) => ({
        ...prev,
        customByWeek: {
          ...prev.customByWeek,
          [weekKey]: (prev.customByWeek[weekKey] || []).filter((c) => c.id !== customItemId),
        },
      }));
    }
  };

  const handleClearChecked = async () => {
    const checkedItems = compiledGrocery.filter((i) => i.checked);
    if (user) {
      const nextCheckedMap = { ...cloudChecked };
      const customIds: string[] = [];
      for (const item of checkedItems) {
        if (item.isCustom && item.customItemId) {
          customIds.push(item.customItemId);
        } else {
          nextCheckedMap[item.key] = false;
        }
      }
      setCloudChecked(nextCheckedMap);
      setCloudCustom((prev) =>
        prev.map((c) => (customIds.includes(c.id) ? { ...c, checked: false } : c))
      );
      await Promise.all(
        checkedItems.map((item) =>
          item.isCustom && item.customItemId
            ? toggleCustomGroceryDoc(user.uid, item.customItemId, false)
            : setGroceryCheckedDoc(user.uid, weekKey, item.key, false)
        )
      );
    } else {
      setGuestState((prev) => ({
        ...prev,
        checkedByWeek: { ...prev.checkedByWeek, [weekKey]: {} },
        customByWeek: {
          ...prev.customByWeek,
          [weekKey]: (prev.customByWeek[weekKey] || []).map((c) => ({ ...c, checked: false })),
        },
      }));
    }
  };

  const openNewRecipeModal = () => {
    setEditingRecipe(null);
    setFormOpen(true);
  };

  const openEditRecipeModal = (recipe: Recipe) => {
    setActiveRecipeId(null);
    setEditingRecipe(recipe);
    setFormOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8F7] text-[#151A17]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#DFE4E1]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element wordmark */}
          <button
            type="button"
            onClick={() => setView('planner')}
            className="font-display text-2xl font-semibold tracking-tight text-[#151A17] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Simmerly
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="flex items-center gap-5 sm:gap-8 text-sm font-medium overflow-x-auto">
            {(
              [
                { id: 'planner', label: 'Meal Plan' },
                { id: 'recipes', label: 'Recipes' },
                { id: 'pantry', label: 'Pantry' },
                { id: 'grocery', label: 'Grocery List' },
              ] as { id: AppView; label: string }[]
            ).map((nav) => {
              const isActive = view === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setView(nav.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#1B5E42] text-[#151A17]'
                      : 'border-transparent text-[#515B55] hover:text-[#151A17]'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={openNewRecipeModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Recipe
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Quiet Account / Sync Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFE4E1] no-print">
          <div className="text-xs text-[#515B55]">
            {user ? (
              <span>
                Signed in as <strong className="font-medium text-[#151A17]">{user.displayName || user.email}</strong>
                {cloudLoading ? ' · Loading...' : ' · Synced to cloud'}
              </span>
            ) : (
              <span>
                Preview mode · Saved locally in this browser. Sign in to sync recipes across devices.
              </span>
            )}
            {authError && <span className="ml-3 text-[#991B1B] font-medium">{authError}</span>}
          </div>

          <div className="flex items-center gap-2.5">
            {user && !starterSeeded && cloudRecipes.length === 0 && (
              <button
                type="button"
                onClick={handleLoadStarterSet}
                disabled={seeding}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#EAF3EE] text-[#1B5E42] rounded-md hover:bg-[#d9ebe1] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {seeding ? 'Loading...' : 'Load Starter Recipes'}
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#515B55] hover:text-[#151A17] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#DFE4E1] text-[#151A17] rounded-md hover:border-[#1B5E42] hover:text-[#1B5E42] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in with Google
              </button>
            )}
          </div>
        </div>

        {/* Active View */}
        {view === 'planner' && (
          <PlannerView
            weekKey={weekKey}
            onChangeWeek={setWeekKey}
            recipes={recipes}
            slots={slots}
            groceryCount={groceryToBuy.length}
            groceryRemaining={groceryRemaining}
            onOpenRecipe={(r, srv) => {
              setActiveRecipeId(r.id);
              setActiveRecipeServings(srv);
            }}
            onToggleFavorite={handleToggleFavorite}
            onAddSlot={handleAddSlot}
            onMoveSlot={handleMoveSlot}
            onUpdateSlotServings={handleUpdateSlotServings}
            onRemoveSlot={handleRemoveSlot}
            onClearWeek={handleClearWeek}
            onOpenGrocery={() => setView('grocery')}
            onNewRecipe={openNewRecipeModal}
            onDuplicateSlot={handleDuplicateSlot}
          />
        )}

        {view === 'recipes' && (
          <RecipeLibraryView
            recipes={recipes}
            onOpenRecipe={(r) => {
              setActiveRecipeId(r.id);
              setActiveRecipeServings(undefined);
            }}
            onToggleFavorite={handleToggleFavorite}
            onQuickSchedule={(recipe, day, period, servings) =>
              void handleAddSlot(day, period, recipe.id, servings)
            }
            onNewRecipe={openNewRecipeModal}
          />
        )}

        {view === 'pantry' && (
          <PantryView
            pantryItems={pantryItems}
            onAddPantryItem={(n, a, u, c) => void handleAddPantryItem(n, a, u, c)}
            onUpdatePantryAmount={(id, amt) => void handleUpdatePantryAmount(id, amt)}
            onDeletePantryItem={(id) => void handleDeletePantryItem(id)}
          />
        )}

        {view === 'grocery' && (
          <GroceryChecklistView
            weekKey={weekKey}
            items={compiledGrocery}
            plannedMealsCount={slots.length}
            onToggleItem={(item) => void handleToggleGroceryItem(item)}
            onAddCustomItem={(n, a, u, c) => void handleAddCustomGrocery(n, a, u, c)}
            onDeleteCustomItem={(id) => void handleDeleteCustomGrocery(id)}
            onMoveToPantry={(item) => void handleMoveGroceryToPantry(item)}
            onClearChecked={() => void handleClearChecked()}
            onGoToPlanner={() => setView('planner')}
            onGoToPantry={() => setView('pantry')}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 border-t border-[#DFE4E1] mt-10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E7872] no-print">
        <span className="font-display text-sm text-[#151A17]">Simmerly</span>
        <span>Weekly meal prep, dynamic serving scaling, and categorized grocery lists.</span>
      </footer>

      {/* Recipe Detail Drawer (Scaling + Scheduling) */}
      <RecipeDetailDrawer
        recipe={activeRecipe}
        initialServings={activeRecipeServings}
        onClose={() => setActiveRecipeId(null)}
        onToggleFavorite={(r) => void handleToggleFavorite(r)}
        onEdit={openEditRecipeModal}
        onDelete={(r) => void handleDeleteRecipe(r)}
        onSchedule={(r, d, p, s) => void handleAddSlot(d, p, r.id, s)}
      />

      {/* Add / Edit Recipe Modal */}
      <RecipeFormModal
        isOpen={formOpen}
        initialRecipe={editingRecipe}
        ownerId={user?.uid || 'guest'}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveRecipe}
      />

      {/* Transient Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium bg-[#151A17] text-white rounded-lg shadow-md no-print"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MiseApp />
    </ErrorBoundary>
  );
}
