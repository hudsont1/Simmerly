import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import { formatQuantity, normalizeIngredientName } from '../lib/ingredients';
import {
  BLUEPRINT_LIMITS,
  COMMON_UNITS,
  GROCERY_CATEGORIES,
  GroceryCategory,
  PantryItem,
} from '../types';

interface PantryViewProps {
  pantryItems: PantryItem[];
  onAddPantryItem: (name: string, amount: number, unit: string, category: GroceryCategory) => void;
  onUpdatePantryAmount: (itemId: string, amount: number) => void;
  onDeletePantryItem: (itemId: string) => void;
}

const COMMON_STAPLES: { name: string; amount: number; unit: string; category: GroceryCategory }[] = [
  { name: 'Olive oil', amount: 16, unit: 'tbsp', category: 'pantry' },
  { name: 'Garlic', amount: 8, unit: 'cloves', category: 'produce' },
  { name: 'Unsalted butter', amount: 8, unit: 'tbsp', category: 'dairy' },
  { name: 'Eggs', amount: 12, unit: 'pieces', category: 'dairy' },
  { name: 'Jasmine rice', amount: 4, unit: 'cups', category: 'grains' },
  { name: 'Rolled oats', amount: 4, unit: 'cups', category: 'grains' },
  { name: 'Quinoa', amount: 3, unit: 'cups', category: 'grains' },
  { name: 'Soy sauce', amount: 10, unit: 'tbsp', category: 'pantry' },
  { name: 'Honey', amount: 8, unit: 'tbsp', category: 'pantry' },
  { name: 'Dried oregano', amount: 6, unit: 'tsp', category: 'spices' },
  { name: 'Ground cumin', amount: 6, unit: 'tsp', category: 'spices' },
  { name: 'Smoked paprika', amount: 6, unit: 'tsp', category: 'spices' },
];

export function PantryView({
  pantryItems,
  onAddPantryItem,
  onUpdatePantryAmount,
  onDeletePantryItem,
}: PantryViewProps) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState<string>('1');
  const [unit, setUnit] = useState('cup');
  const [category, setCategory] = useState<GroceryCategory>('pantry');
  const [query, setQuery] = useState('');

  const stockedNormalized = useMemo(
    () => new Set(pantryItems.map((p) => normalizeIngredientName(p.name))),
    [pantryItems]
  );

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = pantryItems.filter((item) => {
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    });
    return GROCERY_CATEGORIES.map((cat) => ({
      ...cat,
      items: filtered
        .filter((i) => i.category === cat.key)
        .sort((a, b) => a.name.localeCompare(b.name)),
    })).filter((g) => g.items.length > 0);
  }, [pantryItems, query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const numeric = Math.max(0.25, Math.min(BLUEPRINT_LIMITS.maxPantryAmount, Number(amount) || 1));
    onAddPantryItem(clean.slice(0, BLUEPRINT_LIMITS.customNameMaxLength), numeric, unit, category);
    setName('');
    setAmount('1');
  };

  const stepAmount = (unitValue: string): number => {
    const u = unitValue.trim().toLowerCase();
    if (u === 'g' || u === 'ml') return 50;
    if (u === 'tbsp' || u === 'tsp' || u === 'cloves' || u === 'clove') return 1;
    if (u === 'lb' || u === 'kg' || u === 'l') return 0.5;
    return 1;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#151A17] tracking-tight">
            Pantry Inventory
          </h1>
          <p className="text-sm text-[#515B55] mt-1">
            {pantryItems.length} stocked {pantryItems.length === 1 ? 'item' : 'items'} at home ·
            Quantities here are automatically subtracted from your weekly grocery list.
          </p>
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-[#6E7872] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter pantry..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none"
          />
        </div>
      </div>

      {/* Add Pantry Item Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#DFE4E1] rounded-xl p-4 grid grid-cols-12 gap-2.5 items-center"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={BLUEPRINT_LIMITS.customNameMaxLength}
          placeholder="Log an ingredient you already have (e.g., Olive oil, Brown rice)..."
          className="col-span-12 md:col-span-5 px-3.5 py-2 text-sm bg-[#F6F8F7] border border-transparent focus:border-[#1B5E42] focus:bg-white rounded-lg focus:outline-none transition-colors"
        />
        <input
          type="number"
          step="0.25"
          min={0}
          max={BLUEPRINT_LIMITS.maxPantryAmount}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-label="Quantity in stock"
          placeholder="Qty"
          className="col-span-3 md:col-span-2 px-3 py-2 text-sm font-mono tabular-nums bg-[#F6F8F7] border border-transparent focus:border-[#1B5E42] focus:bg-white rounded-lg focus:outline-none"
        />
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          aria-label="Unit"
          className="col-span-4 md:col-span-2 px-2.5 py-2 text-sm bg-[#F6F8F7] border border-transparent focus:border-[#1B5E42] focus:bg-white rounded-lg focus:outline-none"
        >
          {COMMON_UNITS.map((u) => (
            <option key={u} value={u}>
              {u || 'count'}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as GroceryCategory)}
          aria-label="Category"
          className="col-span-5 md:col-span-2 px-2.5 py-2 text-sm bg-[#F6F8F7] border border-transparent focus:border-[#1B5E42] focus:bg-white rounded-lg focus:outline-none"
        >
          {GROCERY_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="col-span-12 md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors cursor-pointer"
          aria-label="Add to pantry"
        >
          <Plus className="w-4 h-4" />
          <span className="md:hidden">Add</span>
        </button>
      </form>

      {/* Quick-add Kitchen Staples */}
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-[#6E7872]">Quick-add common staples</p>
        <div className="flex flex-wrap gap-2">
          {COMMON_STAPLES.filter((s) => !stockedNormalized.has(normalizeIngredientName(s.name))).map(
            (staple) => (
              <button
                key={staple.name}
                type="button"
                onClick={() =>
                  onAddPantryItem(staple.name, staple.amount, staple.unit, staple.category)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#DFE4E1] text-[#515B55] hover:border-[#1B5E42] hover:text-[#1B5E42] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>{staple.name}</span>
                <span className="text-[11px] font-mono tabular-nums text-[#6E7872]">
                  {formatQuantity(staple.amount, staple.unit)}
                </span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Categorized Stock List */}
      {grouped.length === 0 ? (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-12 text-center space-y-2">
          <h2 className="font-display text-xl font-semibold text-[#151A17]">
            {query ? 'No matching pantry items' : 'Your pantry is empty'}
          </h2>
          <p className="text-sm text-[#515B55] max-w-md mx-auto">
            {query
              ? 'Try another search term.'
              : 'Log ingredients you already have at home above so Simmerly automatically deducts them from your shopping list.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-10">
          {grouped.map((group) => (
            <section key={group.key}>
              <div className="flex items-baseline justify-between pb-2.5 border-b border-[#151A17]/15 mb-1">
                <h2 className="font-display text-lg font-semibold text-[#151A17]">{group.label}</h2>
                <span className="text-xs font-mono tabular-nums text-[#6E7872]">
                  {group.items.length} stocked
                </span>
              </div>

              <ul className="divide-y divide-[#EEF1EF]">
                {group.items.map((item) => {
                  const delta = stepAmount(item.unit);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-4 py-3"
                    >
                      <span className="text-sm font-medium text-[#151A17] truncate">
                        {item.name}
                      </span>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-[#DFE4E1] rounded-lg bg-[#FAFBFB] overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePantryAmount(
                                item.id,
                                Math.max(0, Math.round((item.amount - delta) * 100) / 100)
                              )
                            }
                            aria-label={`Decrease ${item.name}`}
                            className="p-1.5 text-[#515B55] hover:bg-[#EEF1EF] hover:text-[#151A17] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-mono font-medium tabular-nums text-[#151A17] min-w-[4.5rem] text-center whitespace-nowrap">
                            {formatQuantity(item.amount, item.unit) || '0'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePantryAmount(
                                item.id,
                                Math.min(
                                  BLUEPRINT_LIMITS.maxPantryAmount,
                                  Math.round((item.amount + delta) * 100) / 100
                                )
                              )
                            }
                            aria-label={`Increase ${item.name}`}
                            className="p-1.5 text-[#515B55] hover:bg-[#EEF1EF] hover:text-[#151A17] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeletePantryItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1.5 text-[#6E7872] hover:text-[#B91C1C] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
