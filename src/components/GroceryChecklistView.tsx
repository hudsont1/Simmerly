import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Home,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatWeekRangeLabel } from '../lib/dates';
import { formatGroceryListPlainText } from '../lib/ingredients';
import {
  BLUEPRINT_LIMITS,
  COMMON_UNITS,
  CompiledGroceryItem,
  GROCERY_CATEGORIES,
  GroceryCategory,
} from '../types';

interface GroceryChecklistViewProps {
  weekKey: string;
  items: CompiledGroceryItem[];
  plannedMealsCount: number;
  onToggleItem: (item: CompiledGroceryItem) => void;
  onAddCustomItem: (name: string, amount: number, unit: string, category: GroceryCategory) => void;
  onDeleteCustomItem: (customItemId: string) => void;
  onMoveToPantry: (item: CompiledGroceryItem) => void;
  onClearChecked: () => void;
  onGoToPlanner: () => void;
  onGoToPantry: () => void;
}

export function GroceryChecklistView({
  weekKey,
  items,
  plannedMealsCount,
  onToggleItem,
  onAddCustomItem,
  onDeleteCustomItem,
  onMoveToPantry,
  onClearChecked,
  onGoToPlanner,
  onGoToPantry,
}: GroceryChecklistViewProps) {
  const [hideChecked, setHideChecked] = useState(false);
  const [showPantryCovered, setShowPantryCovered] = useState(true);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState<string>('1');
  const [unit, setUnit] = useState('');
  const [category, setCategory] = useState<GroceryCategory>('produce');

  const weekLabel = useMemo(() => formatWeekRangeLabel(weekKey), [weekKey]);

  const activeItems = useMemo(() => items.filter((i) => !i.coveredByPantry), [items]);
  const pantryCoveredItems = useMemo(() => items.filter((i) => i.coveredByPantry), [items]);
  const partiallyDeductedCount = useMemo(
    () => activeItems.filter((i) => Boolean(i.pantryDeductedDisplay)).length,
    [activeItems]
  );

  const totalCount = activeItems.length;
  const checkedCount = activeItems.filter((i) => i.checked).length;
  const progressPct = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

  const groupedCategories = useMemo(() => {
    const visible = hideChecked ? activeItems.filter((i) => !i.checked) : activeItems;
    return GROCERY_CATEGORIES.map((cat) => ({
      ...cat,
      items: visible.filter((i) => i.category === cat.key),
    })).filter((g) => g.items.length > 0);
  }, [activeItems, hideChecked]);

  const handleCopyList = async () => {
    const text = formatGroceryListPlainText(weekLabel, items);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const numericAmount = Math.max(0, Math.min(BLUEPRINT_LIMITS.maxCustomAmount, Number(amount) || 0));
    onAddCustomItem(clean.slice(0, BLUEPRINT_LIMITS.customNameMaxLength), numericAmount, unit, category);
    setName('');
    setAmount('1');
    setUnit('');
  };

  return (
    <div className="space-y-6 print-container">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#6E7872] tabular-nums mb-1">
            {weekLabel} · Compiled from {plannedMealsCount} scheduled{' '}
            {plannedMealsCount === 1 ? 'meal' : 'meals'}
            {pantryCoveredItems.length > 0 || partiallyDeductedCount > 0
              ? ` · ${pantryCoveredItems.length} covered by pantry`
              : ''}
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#151A17] tracking-tight">
            Grocery Checklist
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap no-print">
          <button
            type="button"
            onClick={onGoToPantry}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#DFE4E1] text-[#515B55] hover:border-[#1B5E42] hover:text-[#1B5E42] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            Manage Pantry
          </button>
          <button
            type="button"
            onClick={() => setHideChecked((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#DFE4E1] text-[#515B55] hover:text-[#151A17] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {hideChecked ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {hideChecked ? 'Show Checked' : 'Hide Checked'}
          </button>
          <button
            type="button"
            onClick={handleCopyList}
            disabled={activeItems.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#DFE4E1] text-[#515B55] hover:text-[#151A17] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#1B5E42]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy List'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={activeItems.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#DFE4E1] text-[#515B55] hover:text-[#151A17] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Progress & Reset Bar */}
      <div className="bg-white border border-[#DFE4E1] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-4 mb-2">
            <span className="text-sm font-medium text-[#151A17]">Shopping progress</span>
            <span className="text-xs font-mono tabular-nums text-[#515B55]">
              {checkedCount} of {totalCount} to buy gathered ({progressPct}%)
            </span>
          </div>
          <div className="h-2 w-full bg-[#EEF1EF] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1B5E42] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {checkedCount > 0 && (
          <button
            type="button"
            onClick={onClearChecked}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#515B55] hover:text-[#151A17] border border-[#DFE4E1] rounded-lg hover:bg-[#F6F8F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Uncheck all
          </button>
        )}
      </div>

      {/* Manual Extra Item Form */}
      <form
        onSubmit={handleAddSubmit}
        className="bg-white border border-[#DFE4E1] rounded-xl p-4 grid grid-cols-12 gap-2.5 items-center no-print"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={BLUEPRINT_LIMITS.customNameMaxLength}
          placeholder="Add an extra item (e.g., Coffee beans, parchment paper)..."
          className="col-span-12 md:col-span-5 px-3.5 py-2 text-sm bg-[#F6F8F7] border border-transparent focus:border-[#1B5E42] focus:bg-white rounded-lg focus:outline-none transition-colors"
        />
        <input
          type="number"
          step="0.25"
          min={0}
          max={BLUEPRINT_LIMITS.maxCustomAmount}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-label="Quantity"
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
          aria-label="Aisle category"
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
          aria-label="Add item"
        >
          <Plus className="w-4 h-4" />
          <span className="md:hidden">Add item</span>
        </button>
      </form>

      {/* Active Shopping List */}
      {items.length === 0 ? (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-12 text-center space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#151A17]">
            Your grocery list is empty
          </h2>
          <p className="text-sm text-[#515B55] max-w-md mx-auto">
            Drag meals onto your 7-day calendar and every scaled ingredient will compile here
            automatically, subtracting anything already stocked in your pantry.
          </p>
          <button
            type="button"
            onClick={onGoToPlanner}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors cursor-pointer"
          >
            Go to Meal Plan
          </button>
        </div>
      ) : activeItems.length === 0 ? (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-10 text-center space-y-2">
          <h2 className="font-display text-xl font-semibold text-[#151A17]">
            Everything is covered by your pantry
          </h2>
          <p className="text-sm text-[#515B55]">
            All {pantryCoveredItems.length} ingredients needed this week are already logged at home.
          </p>
        </div>
      ) : groupedCategories.length === 0 ? (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-10 text-center space-y-2">
          <h2 className="font-display text-xl font-semibold text-[#151A17]">Everything gathered</h2>
          <p className="text-sm text-[#515B55]">
            All items remaining to buy on this week&apos;s list are checked off.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#DFE4E1] rounded-xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-10">
          {groupedCategories.map((group) => (
            <section key={group.key}>
              <div className="flex items-baseline justify-between pb-2.5 border-b border-[#151A17]/15 mb-1">
                <h2 className="font-display text-lg font-semibold text-[#151A17]">{group.label}</h2>
                <span className="text-xs font-mono tabular-nums text-[#6E7872]">
                  {group.items.filter((i) => !i.checked).length} left
                </span>
              </div>

              <ul className="divide-y divide-[#EEF1EF]">
                {group.items.map((item) => {
                  const sourceText =
                    item.sources.length > 0 && !item.isCustom
                      ? item.sources
                          .map((s) => `${s.recipeTitle} (${s.servings})`)
                          .join(' · ')
                      : item.isCustom
                      ? 'Added manually'
                      : '';

                  return (
                    <li
                      key={item.key}
                      className="group flex items-start gap-3 py-3 transition-opacity"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleItem(item)}
                        aria-label={`Mark ${item.name} as ${item.checked ? 'needed' : 'gathered'}`}
                        aria-pressed={item.checked}
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          item.checked
                            ? 'bg-[#1B5E42] border-[#1B5E42] text-white'
                            : 'bg-white border-[#B9C3BD] hover:border-[#1B5E42]'
                        }`}
                      >
                        {item.checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>

                      <div
                        onClick={() => onToggleItem(item)}
                        className="flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="flex items-baseline justify-between gap-4">
                          <span
                            className={`text-sm font-medium leading-snug ${
                              item.checked ? 'line-through text-[#8D9791]' : 'text-[#151A17]'
                            }`}
                          >
                            {item.name}
                          </span>
                          {item.displayAmount && (
                            <span
                              className={`text-xs font-mono font-medium tabular-nums whitespace-nowrap shrink-0 ${
                                item.checked ? 'text-[#8D9791] line-through' : 'text-[#1B5E42]'
                              }`}
                            >
                              {item.displayAmount}
                            </span>
                          )}
                        </div>
                        {item.pantryDeductedDisplay && !item.checked && (
                          <p className="text-[11px] text-[#1B5E42] mt-0.5 tabular-nums">
                            Need {item.grossDisplayAmount} · {item.pantryDeductedDisplay} subtracted from pantry
                          </p>
                        )}
                        {sourceText && (
                          <p
                            className={`text-[11px] mt-0.5 truncate ${
                              item.checked ? 'text-[#A6AEA9]' : 'text-[#6E7872]'
                            }`}
                            title={sourceText}
                          >
                            {sourceText}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0 no-print">
                        {!item.isCustom && (
                          <button
                            type="button"
                            onClick={() => onMoveToPantry(item)}
                            title="Already have at home (move to pantry)"
                            aria-label={`Move ${item.name} to pantry`}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-[#6E7872] hover:text-[#1B5E42] transition-opacity cursor-pointer"
                          >
                            <Home className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {item.isCustom && item.customItemId && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomItem(item.customItemId!)}
                            aria-label={`Remove ${item.name}`}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-[#6E7872] hover:text-[#B91C1C] transition-opacity cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Automatically Subtracted Pantry Section */}
      {pantryCoveredItems.length > 0 && (
        <div className="bg-white border border-[#DFE4E1] rounded-xl overflow-hidden no-print">
          <button
            type="button"
            onClick={() => setShowPantryCovered((prev) => !prev)}
            className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-[#FAFBFB] transition-colors cursor-pointer"
          >
            <div>
              <h2 className="text-sm font-semibold text-[#151A17]">
                Subtracted from Pantry ({pantryCoveredItems.length})
              </h2>
              <p className="text-xs text-[#6E7872]">
                These ingredients are already fully covered by your home pantry inventory.
              </p>
            </div>
            {showPantryCovered ? (
              <ChevronUp className="w-4 h-4 text-[#515B55]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#515B55]" />
            )}
          </button>

          {showPantryCovered && (
            <div className="px-6 pb-5 border-t border-[#EEF1EF] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-2 pt-4">
              {pantryCoveredItems.map((item) => (
                <div
                  key={item.key}
                  className="flex items-baseline justify-between gap-2 text-xs py-1 text-[#515B55]"
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono tabular-nums text-[#1B5E42] whitespace-nowrap shrink-0">
                    {item.grossDisplayAmount} stocked
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
