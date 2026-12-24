import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ClipboardPaste,
  ExternalLink,
  FileText,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PRESET_RECIPE_IMAGES } from '../data/starterRecipes';
import { compressRecipeCoverImage, isSafeRecipeImageUrl } from '../lib/images';
import { formatQuantity } from '../lib/ingredients';
import {
  BLUEPRINT_LIMITS,
  COMMON_UNITS,
  ExtractedRecipePayload,
  GROCERY_CATEGORIES,
  GroceryCategory,
  Ingredient,
  MealType,
  Recipe,
} from '../types';
import { RecipeImage } from './RecipeImage';

interface RecipeFormModalProps {
  isOpen: boolean;
  initialRecipe?: Recipe | null;
  ownerId: string;
  onClose: () => void;
  onSave: (recipe: Recipe, isEditing: boolean) => Promise<void> | void;
}

const EMPTY_INGREDIENT: Ingredient = {
  name: '',
  amount: 1,
  unit: 'cup',
  category: 'produce',
};

export function RecipeFormModal({
  isOpen,
  initialRecipe,
  ownerId,
  onClose,
  onSave,
}: RecipeFormModalProps) {
  const [mode, setMode] = useState<'manual' | 'import'>('manual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mealType, setMealType] = useState<MealType>('dinner');
  const [prepMinutes, setPrepMinutes] = useState(15);
  const [cookMinutes, setCookMinutes] = useState(20);
  const [baseServings, setBaseServings] = useState(4);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadedCoverUrl, setUploadedCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverUploadError, setCoverUploadError] = useState('');
  const [coverDragActive, setCoverDragActive] = useState(false);
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [sourceUrl, setSourceUrl] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [ingredients, setIngredients] = useState<Ingredient[]>([{ ...EMPTY_INGREDIENT }]);
  const [instructions, setInstructions] = useState<string[]>(['']);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Import-from-website state
  const [importSourceMode, setImportSourceMode] = useState<'url' | 'pdf' | 'paste'>('url');
  const [importUrl, setImportUrl] = useState('');
  const [pastedRecipeText, setPastedRecipeText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importBlocked, setImportBlocked] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedRecipePayload | null>(null);
  const [selectedExtractedImage, setSelectedExtractedImage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setImportSourceMode('url');
    setImportUrl('');
    setPastedRecipeText('');
    setSelectedFile(null);
    setDragActive(false);
    setImportError('');
    setImportBlocked(false);
    setExtracted(null);
    setSelectedExtractedImage('');
    setUploadingCover(false);
    setCoverUploadError('');
    setCoverDragActive(false);
    if (initialRecipe) {
      setMode('manual');
      setTitle(initialRecipe.title);
      setDescription(initialRecipe.description);
      setMealType(initialRecipe.mealType);
      setPrepMinutes(initialRecipe.prepMinutes);
      setCookMinutes(initialRecipe.cookMinutes);
      setBaseServings(initialRecipe.baseServings);
      setImageUrl(initialRecipe.imageUrl);
      setUploadedCoverUrl(
        initialRecipe.imageUrl && initialRecipe.imageUrl.startsWith('data:image/')
          ? initialRecipe.imageUrl
          : ''
      );
      setGalleryImages(initialRecipe.galleryImages || []);
      setSourceUrl(initialRecipe.sourceUrl || '');
      setTagsInput(initialRecipe.tags.join(', '));
      setIsFavorite(initialRecipe.isFavorite);
      setIngredients(
        initialRecipe.ingredients.length > 0
          ? initialRecipe.ingredients.map((i) => ({ ...i }))
          : [{ ...EMPTY_INGREDIENT }]
      );
      setInstructions(initialRecipe.instructions.length > 0 ? [...initialRecipe.instructions] : ['']);
    } else {
      setMode('manual');
      setTitle('');
      setDescription('');
      setMealType('dinner');
      setPrepMinutes(15);
      setCookMinutes(20);
      setBaseServings(4);
      setImageUrl('');
      setUploadedCoverUrl('');
      setGalleryImages([]);
      setSourceUrl('');
      setTagsInput('');
      setIsFavorite(false);
      setIngredients([{ ...EMPTY_INGREDIENT }]);
      setInstructions(['']);
    }
    setError('');
    setSubmitting(false);
  }, [isOpen, initialRecipe]);

  if (!isOpen) return null;

  const handleExtractFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = importUrl.trim();
    if (!trimmed) {
      setImportError('Paste a recipe URL to get started.');
      return;
    }
    setImportError('');
    setImportBlocked(false);
    setExtracted(null);
    setImporting(true);
    try {
      const res = await fetch('/api/extract-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data?.error || 'Could not extract a recipe from that link.');
        setImportBlocked(Boolean(data?.blocked));
        return;
      }
      const payload = data as ExtractedRecipePayload;
      setExtracted(payload);
      setSelectedExtractedImage(payload.imageUrl || payload.galleryImages[0] || '');
    } catch {
      setImportError('Network error while contacting the recipe extractor.');
    } finally {
      setImporting(false);
    }
  };

  const handleParsePastedText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pastedRecipeText.trim();
    if (trimmed.length < 30) {
      setImportError('Paste the recipe ingredients and steps to import it.');
      return;
    }
    setImportError('');
    setImportBlocked(false);
    setExtracted(null);
    setImporting(true);
    try {
      const res = await fetch('/api/parse-recipe-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          sourceUrl: importUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data?.error || 'Could not parse the pasted recipe text.');
        return;
      }
      const payload = data as ExtractedRecipePayload;
      setExtracted(payload);
      setSelectedExtractedImage(payload.imageUrl || payload.galleryImages[0] || '');
    } catch {
      setImportError('Network error while parsing the recipe text.');
    } finally {
      setImporting(false);
    }
  };

  const ALLOWED_UPLOAD_TYPES = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
  ]);

  const handleSelectScanFile = (file: File | null) => {
    if (!file) return;
    const normalizedType = file.type.toLowerCase();
    const isPdfByExt = file.name.toLowerCase().endsWith('.pdf');
    const resolvedType = normalizedType || (isPdfByExt ? 'application/pdf' : '');
    if (!ALLOWED_UPLOAD_TYPES.has(resolvedType)) {
      setImportError('Please select a PDF, PNG, JPG, or WebP file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImportError('File must be smaller than 10 MB.');
      return;
    }
    setImportError('');
    setImportBlocked(false);
    setExtracted(null);
    setSelectedFile(file);
  };

  const handleScanPdfFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setImportError('Choose a saved recipe PDF or photo first.');
      return;
    }
    setImportError('');
    setImportBlocked(false);
    setExtracted(null);
    setImporting(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected file.'));
        reader.readAsDataURL(selectedFile);
      });
      const resolvedMime =
        selectedFile.type.toLowerCase() ||
        (selectedFile.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
      const res = await fetch('/api/extract-recipe-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: resolvedMime,
          data: dataUrl,
          sourceUrl: importUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data?.error || 'Could not scan a recipe from that file.');
        return;
      }
      const payload = data as ExtractedRecipePayload;
      setExtracted(payload);
      setSelectedExtractedImage(payload.imageUrl || payload.galleryImages[0] || '');
    } catch {
      setImportError('Network error while scanning the PDF or image.');
    } finally {
      setImporting(false);
    }
  };

  const applyExtractedToForm = (data: ExtractedRecipePayload, coverUrl: string) => {
    setTitle(data.title);
    setDescription(data.description);
    setMealType(data.mealType);
    setPrepMinutes(data.prepMinutes);
    setCookMinutes(data.cookMinutes);
    setBaseServings(data.baseServings);
    setImageUrl(coverUrl);
    setGalleryImages(data.galleryImages);
    setSourceUrl(data.sourceUrl);
    setTagsInput(data.tags.join(', '));
    setIngredients(
      data.ingredients.length > 0 ? data.ingredients.map((i) => ({ ...i })) : [{ ...EMPTY_INGREDIENT }]
    );
    setInstructions(data.instructions.length > 0 ? [...data.instructions] : ['']);
    setMode('manual');
    setError('');
  };

  const handleSaveExtractedDirectly = async () => {
    if (!extracted) return;
    const recipeId = `recipe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const payload: Recipe = {
      id: recipeId,
      ownerId,
      title: extracted.title.slice(0, BLUEPRINT_LIMITS.titleMaxLength),
      description: extracted.description.slice(0, BLUEPRINT_LIMITS.descriptionMaxLength),
      mealType: extracted.mealType,
      prepMinutes: extracted.prepMinutes,
      cookMinutes: extracted.cookMinutes,
      baseServings: extracted.baseServings,
      imageUrl: selectedExtractedImage || extracted.imageUrl || '',
      galleryImages: extracted.galleryImages.slice(0, BLUEPRINT_LIMITS.maxGalleryImages),
      sourceUrl: extracted.sourceUrl,
      tags: extracted.tags.slice(0, BLUEPRINT_LIMITS.maxTags),
      ingredients: extracted.ingredients.slice(0, BLUEPRINT_LIMITS.maxIngredients),
      instructions: extracted.instructions.slice(0, BLUEPRINT_LIMITS.maxInstructions),
      isFavorite: false,
    };
    try {
      setSubmitting(true);
      await onSave(payload, false);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to save imported recipe.');
      setSubmitting(false);
    }
  };

  const handleUpdateIngredient = (index: number, patch: Partial<Ingredient>) => {
    setIngredients((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const handleAddIngredient = () => {
    if (ingredients.length >= BLUEPRINT_LIMITS.maxIngredients) return;
    setIngredients((prev) => [...prev, { name: '', amount: 1, unit: '', category: 'produce' }]);
  };

  const handleRemoveIngredient = (index: number) => {
    setIngredients((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleUpdateStep = (index: number, value: string) => {
    setInstructions((prev) => prev.map((step, idx) => (idx === index ? value : step)));
  };

  const handleAddStep = () => {
    if (instructions.length >= BLUEPRINT_LIMITS.maxInstructions) return;
    setInstructions((prev) => [...prev, '']);
  };

  const handleRemoveStep = (index: number) => {
    setInstructions((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleUploadCoverPhoto = async (file: File | null) => {
    if (!file) return;
    setCoverUploadError('');
    setUploadingCover(true);
    try {
      const dataUrl = await compressRecipeCoverImage(file);
      setUploadedCoverUrl(dataUrl);
      setImageUrl(dataUrl);
    } catch (err) {
      setCoverUploadError(err instanceof Error ? err.message : 'Could not process that image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a recipe title.');
      return;
    }

    const cleanIngredients = ingredients
      .map((i) => ({
        name: i.name.trim(),
        amount: Math.max(0, Number(i.amount) || 0),
        unit: i.unit.trim().slice(0, BLUEPRINT_LIMITS.unitMaxLength),
        category: i.category,
      }))
      .filter((i) => i.name.length > 0)
      .slice(0, BLUEPRINT_LIMITS.maxIngredients);

    if (cleanIngredients.length === 0) {
      setError('Add at least one ingredient so it can scale and compile to your grocery list.');
      return;
    }

    const cleanInstructions = instructions
      .map((s) => s.trim().slice(0, BLUEPRINT_LIMITS.instructionMaxLength))
      .filter(Boolean)
      .slice(0, BLUEPRINT_LIMITS.maxInstructions);

    const cleanTags = tagsInput
      .split(',')
      .map((t) => t.trim().slice(0, BLUEPRINT_LIMITS.tagMaxLength))
      .filter(Boolean)
      .slice(0, BLUEPRINT_LIMITS.maxTags);

    const recipeId =
      initialRecipe?.id || `recipe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    const trimmedImage = imageUrl.trim();
    const safeCover = isSafeRecipeImageUrl(trimmedImage)
      ? trimmedImage.slice(0, BLUEPRINT_LIMITS.coverImageMaxLength)
      : '';

    const payload: Recipe = {
      id: recipeId,
      ownerId,
      title: cleanTitle.slice(0, BLUEPRINT_LIMITS.titleMaxLength),
      description: description.trim().slice(0, BLUEPRINT_LIMITS.descriptionMaxLength),
      mealType,
      prepMinutes: Math.max(0, Math.min(BLUEPRINT_LIMITS.maxMinutes, Math.round(prepMinutes) || 0)),
      cookMinutes: Math.max(0, Math.min(BLUEPRINT_LIMITS.maxMinutes, Math.round(cookMinutes) || 0)),
      baseServings: Math.max(
        BLUEPRINT_LIMITS.minServings,
        Math.min(BLUEPRINT_LIMITS.maxServings, Math.round(baseServings) || 4)
      ),
      imageUrl: safeCover,
      galleryImages:
        galleryImages.length > 0 ? galleryImages.slice(0, BLUEPRINT_LIMITS.maxGalleryImages) : undefined,
      sourceUrl: sourceUrl.trim() || undefined,
      tags: cleanTags,
      ingredients: cleanIngredients,
      instructions: cleanInstructions,
      isFavorite,
    };

    try {
      setSubmitting(true);
      await onSave(payload, Boolean(initialRecipe));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recipe.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#151A17]/40 backdrop-blur-[2px] overflow-y-auto p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipe-form-title"
    >
      <div className="bg-white border border-[#DFE4E1] rounded-2xl w-full max-w-3xl my-auto overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#DFE4E1] space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 id="recipe-form-title" className="font-display text-2xl font-semibold text-[#151A17]">
                {initialRecipe ? 'Edit Recipe' : 'New Recipe'}
              </h2>
              <p className="text-xs text-[#515B55] mt-0.5">
                {mode === 'import'
                  ? 'Paste a recipe link to extract only meal prep images, ingredients, and steps — no ads.'
                  : 'Define base serving amounts once — Mise scales ingredients and calculates macros automatically.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-lg text-[#515B55] hover:bg-[#EEF1EF] hover:text-[#151A17] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {!initialRecipe && (
            <div className="flex items-center gap-1 p-1 bg-[#EEF1EF] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'manual'
                    ? 'bg-white text-[#151A17] shadow-xs'
                    : 'text-[#515B55] hover:text-[#151A17]'
                }`}
              >
                Manual Entry
              </button>
              <button
                type="button"
                onClick={() => setMode('import')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'import'
                    ? 'bg-white text-[#151A17] shadow-xs'
                    : 'text-[#515B55] hover:text-[#151A17]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Import from Website
              </button>
            </div>
          )}
        </div>

        {mode === 'import' ? (
          <div className="p-6 space-y-6 max-h-[76vh] overflow-y-auto">
            {/* Import Source Switcher */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-[#DFE4E1] pb-3">
              <button
                type="button"
                onClick={() => {
                  setImportSourceMode('url');
                  setImportError('');
                  setImportBlocked(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  importSourceMode === 'url'
                    ? 'bg-[#EAF3EE] text-[#1B5E42]'
                    : 'text-[#515B55] hover:bg-[#F3F5F4] hover:text-[#151A17]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Website Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportSourceMode('pdf');
                  setImportError('');
                  setImportBlocked(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  importSourceMode === 'pdf'
                    ? 'bg-[#EAF3EE] text-[#1B5E42]'
                    : 'text-[#515B55] hover:bg-[#F3F5F4] hover:text-[#151A17]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Scan PDF / Photo
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportSourceMode('paste');
                  setImportError('');
                  setImportBlocked(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  importSourceMode === 'paste'
                    ? 'bg-[#EAF3EE] text-[#1B5E42]'
                    : 'text-[#515B55] hover:bg-[#F3F5F4] hover:text-[#151A17]'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste Text
              </button>
            </div>

            {importSourceMode === 'url' ? (
              <form onSubmit={handleExtractFromUrl} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Globe className="w-4 h-4 text-[#6E7872] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://www.example.com/recipes/roasted-chicken"
                    required
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#F6F8F7] border border-[#DFE4E1] focus:border-[#1B5E42] focus:bg-white rounded-lg text-[#151A17] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={importing}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {importing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Extracting...
                    </>
                  ) : (
                    'Extract Recipe'
                  )}
                </button>
              </form>
            ) : importSourceMode === 'pdf' ? (
              <form onSubmit={handleScanPdfFile} className="space-y-4">
                <div className="rounded-xl bg-[#FAFBFB] border border-[#DFE4E1] px-4 py-3 text-xs text-[#515B55] leading-relaxed">
                  <span className="font-medium text-[#151A17]">Works on restricted sites:</span>{' '}
                  open the recipe in your browser, press <span className="font-mono text-[11px] bg-white border border-[#DFE4E1] rounded px-1 py-0.5">Ctrl+P</span> / <span className="font-mono text-[11px] bg-white border border-[#DFE4E1] rounded px-1 py-0.5">⌘+P</span>, choose <span className="font-medium text-[#151A17]">Save as PDF</span>, and upload it below (or drop a screenshot/photo of a cookbook page).
                </div>

                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    handleSelectScanFile(file);
                  }}
                  className={`flex flex-col items-center justify-center gap-2 px-6 py-8 border-2 border-dashed rounded-xl text-center transition-colors cursor-pointer ${
                    dragActive
                      ? 'border-[#1B5E42] bg-[#EAF3EE]/60'
                      : selectedFile
                        ? 'border-[#1B5E42]/60 bg-[#F3F8F5]'
                        : 'border-[#CBD4CE] bg-[#FAFBFB] hover:border-[#1B5E42]/60'
                  }`}
                >
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      handleSelectScanFile(file);
                    }}
                    className="sr-only"
                  />
                  {selectedFile ? (
                    <>
                      <FileText className="w-7 h-7 text-[#1B5E42]" />
                      <p className="text-sm font-medium text-[#151A17] truncate max-w-full">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-[#6E7872]">
                        {(selectedFile.size / 1024).toFixed(0)} KB · Click to choose a different file
                      </p>
                    </>
                  ) : (
                    <>
                      <Upload className="w-7 h-7 text-[#6E7872]" />
                      <p className="text-sm font-medium text-[#151A17]">
                        Drop your recipe PDF or photo here
                      </p>
                      <p className="text-xs text-[#6E7872]">
                        PDF, PNG, JPG, or WebP · up to 10 MB
                      </p>
                    </>
                  )}
                </label>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[#6E7872] truncate">
                    {importUrl.trim() ? `Linking source: ${importUrl.trim()}` : 'Scans quantities, servings, and clean steps with zero ads.'}
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFile(null);
                          setImportError('');
                        }}
                        className="px-3 py-2 text-xs font-medium text-[#515B55] hover:text-[#151A17] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={importing || !selectedFile}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {importing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Scanning...
                        </>
                      ) : selectedFile?.name.toLowerCase().endsWith('.pdf') || selectedFile?.type === 'application/pdf' ? (
                        'Scan PDF'
                      ) : (
                        'Scan Recipe'
                      )}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleParsePastedText} className="space-y-3">
                <label className="block text-xs font-medium text-[#515B55]">
                  Paste copied recipe text (ingredients &amp; steps)
                </label>
                <textarea
                  value={pastedRecipeText}
                  onChange={(e) => setPastedRecipeText(e.target.value)}
                  rows={6}
                  maxLength={24000}
                  placeholder="Copy and paste the recipe title, ingredients list, and preparation steps from the website..."
                  required
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F6F8F7] border border-[#DFE4E1] focus:border-[#1B5E42] focus:bg-white rounded-lg text-[#151A17] focus:outline-none resize-y"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[#6E7872] truncate">
                    {importUrl.trim() ? `Linking source: ${importUrl.trim()}` : 'Tip: include quantities and servings for automatic scaling.'}
                  </span>
                  <button
                    type="submit"
                    disabled={importing}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {importing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Parsing...
                      </>
                    ) : (
                      'Parse Recipe Text'
                    )}
                  </button>
                </div>
              </form>
            )}

            {importError && (
              <div className="flex flex-col gap-3 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
                {importBlocked && importSourceMode === 'url' && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => {
                        setImportSourceMode('pdf');
                        setImportError('');
                        setImportBlocked(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#FECACA] text-[#991B1B] rounded-md hover:bg-[#FEE2E2] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Upload PDF / Photo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImportSourceMode('paste');
                        setImportError('');
                        setImportBlocked(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#FECACA] text-[#991B1B] rounded-md hover:bg-[#FEE2E2] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Paste text instead
                    </button>
                  </div>
                )}
              </div>
            )}

            {importing && (
              <div className="py-10 text-center space-y-2 border border-dashed border-[#DFE4E1] rounded-xl bg-[#FAFBFB]">
                <Loader2 className="w-6 h-6 animate-spin text-[#1B5E42] mx-auto" />
                <p className="text-sm font-medium text-[#151A17]">
                  {importSourceMode === 'url'
                    ? 'Reading page and removing ads...'
                    : importSourceMode === 'pdf'
                      ? 'Scanning recipe PDF for ingredients and steps...'
                      : 'Structuring ingredients and steps...'}
                </p>
                <p className="text-xs text-[#6E7872]">
                  {importSourceMode === 'url'
                    ? 'Extracting meal prep photos, clean ingredient quantities, and steps.'
                    : 'Organizing quantities, grocery categories, and numbered instructions.'}
                </p>
              </div>
            )}

            {extracted && !importing && (
              <div className="space-y-6 border-t border-[#DFE4E1] pt-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#6E7872] flex items-center gap-1.5 mb-1">
                      <span>Ad-free preview from {extracted.sourceDomain}</span>
                      <span>·</span>
                      <span>{extracted.baseServings} servings</span>
                      {(extracted.prepMinutes > 0 || extracted.cookMinutes > 0) && (
                        <>
                          <span>·</span>
                          <span>{extracted.prepMinutes + extracted.cookMinutes} min</span>
                        </>
                      )}
                    </p>
                    <h3 className="font-display text-2xl font-semibold text-[#151A17]">
                      {extracted.title}
                    </h3>
                  </div>
                  {extracted.sourceUrl && (
                    <a
                      href={extracted.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#515B55] hover:text-[#1B5E42]"
                    >
                      Original page
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {/* Extracted Meal Prep Images Gallery */}
                {extracted.galleryImages.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#515B55]">
                      Extracted meal prep photos ({extracted.galleryImages.length}) — click to pick cover photo
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {extracted.galleryImages.map((imgUrl, idx) => (
                        <button
                          key={imgUrl}
                          type="button"
                          onClick={() => setSelectedExtractedImage(imgUrl)}
                          className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                            selectedExtractedImage === imgUrl
                              ? 'border-[#1B5E42] ring-2 ring-[#1B5E42]/20'
                              : 'border-transparent opacity-80 hover:opacity-100'
                          }`}
                        >
                          <RecipeImage
                            src={imgUrl}
                            alt={`${extracted.title} prep photo ${idx + 1}`}
                            iconSize="w-4 h-4"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
                  {/* Extracted Ingredients */}
                  <div className="md:col-span-2">
                    <h4 className="text-sm font-semibold text-[#151A17] pb-2 border-b border-[#DFE4E1] mb-2">
                      Ingredients ({extracted.ingredients.length})
                    </h4>
                    <ul className="divide-y divide-[#EEF1EF] text-sm">
                      {extracted.ingredients.map((ing, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-2 py-1.5">
                          <span className="text-[#151A17]">{ing.name}</span>
                          <span className="font-mono text-xs tabular-nums text-[#1B5E42] whitespace-nowrap shrink-0">
                            {formatQuantity(ing.amount, ing.unit)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Extracted Steps */}
                  <div className="md:col-span-3">
                    <h4 className="text-sm font-semibold text-[#151A17] pb-2 border-b border-[#DFE4E1] mb-2">
                      Steps ({extracted.instructions.length})
                    </h4>
                    <ol className="space-y-2.5">
                      {extracted.instructions.map((step, idx) => (
                        <li key={idx} className="flex gap-2.5 text-sm leading-relaxed text-[#2D3530]">
                          <span className="font-mono text-xs text-[#1B5E42] pt-0.5 shrink-0 w-5">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#DFE4E1]">
                  <button
                    type="button"
                    onClick={() => applyExtractedToForm(extracted, selectedExtractedImage)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-white border border-[#DFE4E1] text-[#151A17] rounded-lg hover:border-[#1B5E42] hover:text-[#1B5E42] transition-colors cursor-pointer"
                  >
                    Review &amp; Edit First
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSaveExtractedDirectly}
                    className="px-5 py-2 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Saving...' : 'Save Recipe Now'}
                  </button>
                </div>
              </div>
            )}

            {!extracted && !importing && !importError && (
              <div className="rounded-xl bg-[#FAFBFB] border border-[#DFE4E1] p-5 text-xs text-[#515B55] space-y-1.5">
                <p className="font-medium text-[#151A17]">What gets extracted</p>
                <p>Only the meal and prep photos, clean ingredient quantities (structured for scaling and pantry subtraction), and numbered preparation steps — no popups, ads, or long blog stories.</p>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-7 max-h-[76vh] overflow-y-auto">
            {error && (
              <div className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3">
                {error}
              </div>
            )}

            {/* Core Details */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="flex-1 w-full">
                  <label className="block text-xs font-medium text-[#515B55] mb-1.5">
                    Recipe Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.titleMaxLength}
                    placeholder="e.g., Crispy Tofu Peanut Bowls"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsFavorite((prev) => !prev)}
                  className={`sm:mt-6 inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isFavorite
                      ? 'bg-[#EAF3EE] border-[#1B5E42] text-[#1B5E42]'
                      : 'bg-white border-[#DFE4E1] text-[#515B55] hover:text-[#151A17]'
                  }`}
                >
                  <Star className={`w-4 h-4 ${isFavorite ? 'fill-[#1B5E42]' : ''}`} />
                  Favorite
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#515B55] mb-1.5">
                  Short Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.descriptionMaxLength}
                  rows={2}
                  placeholder="A brief note on flavors, texture, or why you love prepping this..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none resize-none"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#515B55] mb-1.5">Meal Type</label>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value as MealType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                    <option value="snack">Snack</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#515B55] mb-1.5">
                    Base Servings
                  </label>
                  <input
                    type="number"
                    min={BLUEPRINT_LIMITS.minServings}
                    max={BLUEPRINT_LIMITS.maxServings}
                    value={baseServings}
                    onChange={(e) => setBaseServings(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#515B55] mb-1.5">
                    Prep (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={BLUEPRINT_LIMITS.maxMinutes}
                    value={prepMinutes}
                    onChange={(e) => setPrepMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#515B55] mb-1.5">
                    Cook (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={BLUEPRINT_LIMITS.maxMinutes}
                    value={cookMinutes}
                    onChange={(e) => setCookMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#515B55] mb-1.5">
                  Notes / Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Weeknight, High Protein, Freezer Friendly"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg text-[#151A17] focus:border-[#1B5E42] focus:outline-none"
                />
              </div>

              {/* Cover Photo Upload & Selector */}
              <div className="space-y-3">
                <label className="block text-xs font-medium text-[#515B55]">
                  Cover Photo (optional)
                </label>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setCoverDragActive(true);
                  }}
                  onDragLeave={() => setCoverDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setCoverDragActive(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    void handleUploadCoverPhoto(file);
                  }}
                  className={`flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3 rounded-xl border transition-colors ${
                    coverDragActive
                      ? 'border-[#1B5E42] bg-[#EAF3EE]/60 border-dashed'
                      : 'border-[#DFE4E1] bg-[#FAFBFB]'
                  }`}
                >
                  <div className="w-28 aspect-[4/3] rounded-lg overflow-hidden bg-[#EEF1EF] border border-[#DFE4E1] shrink-0">
                    {uploadingCover ? (
                      <div className="w-full h-full flex items-center justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-[#1B5E42]" />
                      </div>
                    ) : (
                      <RecipeImage
                        src={imageUrl}
                        alt={title.trim() || 'Recipe preview'}
                        iconSize="w-5 h-5"
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#DFE4E1] text-[#151A17] rounded-lg hover:border-[#1B5E42] hover:text-[#1B5E42] transition-colors cursor-pointer whitespace-nowrap">
                        <ImagePlus className="w-3.5 h-3.5" />
                        {uploadingCover
                          ? 'Processing...'
                          : imageUrl
                            ? 'Replace Photo'
                            : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          disabled={uploadingCover}
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            e.target.value = '';
                            void handleUploadCoverPhoto(file);
                          }}
                          className="sr-only"
                        />
                      </label>
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setImageUrl('');
                            setCoverUploadError('');
                          }}
                          className="px-3 py-2 text-xs font-medium text-[#515B55] hover:text-[#B91C1C] transition-colors cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[#6E7872]">
                      Drop an image here or upload a JPG, PNG, WebP, or GIF. Photos are automatically resized for fast saving.
                    </p>
                    {coverUploadError && (
                      <p className="text-xs text-[#991B1B] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {coverUploadError}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className={`aspect-[4/3] rounded-lg border text-[11px] font-medium transition-colors flex items-center justify-center cursor-pointer ${
                      !imageUrl
                        ? 'border-[#1B5E42] bg-[#EAF3EE] text-[#1B5E42]'
                        : 'border-[#DFE4E1] bg-[#F6F8F7] text-[#515B55] hover:border-[#1B5E42]/50'
                    }`}
                  >
                    None
                  </button>
                  {uploadedCoverUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl(uploadedCoverUrl)}
                      title="Uploaded photo"
                      className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        imageUrl === uploadedCoverUrl
                          ? 'border-[#1B5E42] ring-2 ring-[#1B5E42]/20'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                    >
                      <RecipeImage
                        src={uploadedCoverUrl}
                        alt="Uploaded cover"
                        iconSize="w-4 h-4"
                      />
                    </button>
                  )}
                  {galleryImages.map((gUrl, idx) => (
                    <button
                      key={`ext-${idx}`}
                      type="button"
                      onClick={() => setImageUrl(gUrl)}
                      className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        imageUrl === gUrl
                          ? 'border-[#1B5E42] ring-2 ring-[#1B5E42]/20'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                    >
                      <RecipeImage src={gUrl} alt={`Extracted photo ${idx + 1}`} iconSize="w-4 h-4" />
                    </button>
                  ))}
                  {PRESET_RECIPE_IMAGES.map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setImageUrl(img.url)}
                      title={img.label}
                      className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        imageUrl === img.url
                          ? 'border-[#1B5E42] ring-2 ring-[#1B5E42]/20'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                    >
                      <RecipeImage src={img.url} alt={img.label} iconSize="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Ingredients */}
            <div className="pt-5 border-t border-[#DFE4E1]">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#151A17]">
                    Ingredients for {baseServings} {baseServings === 1 ? 'serving' : 'servings'}
                  </h3>
                  <p className="text-xs text-[#6E7872]">
                    Calories, macros, and grocery aisle categories calculate automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddIngredient}
                  disabled={ingredients.length >= BLUEPRINT_LIMITS.maxIngredients}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B5E42] bg-[#EAF3EE] rounded-md hover:bg-[#d9ebe1] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add ingredient
                </button>
              </div>

              <div className="space-y-2">
                {ingredients.map((ing, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={ing.name}
                      onChange={(e) => handleUpdateIngredient(idx, { name: e.target.value })}
                      placeholder="Ingredient name"
                      className="col-span-12 sm:col-span-5 px-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none"
                    />
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      value={ing.amount}
                      onChange={(e) => handleUpdateIngredient(idx, { amount: Number(e.target.value) })}
                      placeholder="Qty"
                      aria-label="Quantity"
                      className="col-span-3 sm:col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none"
                    />
                    <select
                      value={ing.unit}
                      onChange={(e) => handleUpdateIngredient(idx, { unit: e.target.value })}
                      aria-label="Unit"
                      className="col-span-4 sm:col-span-2 px-2 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none"
                    >
                      {COMMON_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u || 'count'}
                        </option>
                      ))}
                      {ing.unit && !COMMON_UNITS.includes(ing.unit) && (
                        <option value={ing.unit}>{ing.unit}</option>
                      )}
                    </select>
                    <select
                      value={ing.category}
                      onChange={(e) =>
                        handleUpdateIngredient(idx, { category: e.target.value as GroceryCategory })
                      }
                      aria-label="Category"
                      className="col-span-4 sm:col-span-2 px-2 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none"
                    >
                      {GROCERY_CATEGORIES.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label.split(' ')[0]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveIngredient(idx)}
                      aria-label="Remove ingredient"
                      className="col-span-1 flex items-center justify-center p-2 text-[#6E7872] hover:text-[#B91C1C] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Preparation Steps */}
            <div className="pt-5 border-t border-[#DFE4E1]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#151A17]">Preparation Steps</h3>
                <button
                  type="button"
                  onClick={handleAddStep}
                  disabled={instructions.length >= BLUEPRINT_LIMITS.maxInstructions}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B5E42] bg-[#EAF3EE] rounded-md hover:bg-[#d9ebe1] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add step
                </button>
              </div>
              <div className="space-y-2.5">
                {instructions.map((step, idx) => (
                  <div key={idx} className="flex items-start gap-2.5">
                    <span className="w-6 text-right text-xs font-mono tabular-nums text-[#6E7872] pt-2.5 shrink-0">
                      {idx + 1}.
                    </span>
                    <textarea
                      rows={2}
                      value={step}
                      onChange={(e) => handleUpdateStep(idx, e.target.value)}
                      placeholder={`Describe step ${idx + 1}...`}
                      className="flex-1 px-3 py-2 text-sm bg-white border border-[#DFE4E1] rounded-lg focus:border-[#1B5E42] focus:outline-none resize-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(idx)}
                      aria-label="Remove step"
                      className="p-2 mt-1 text-[#6E7872] hover:text-[#B91C1C] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#DFE4E1]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#515B55] hover:text-[#151A17] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-medium bg-[#1B5E42] text-white rounded-lg hover:bg-[#144732] transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Saving...' : initialRecipe ? 'Save Changes' : 'Save Recipe'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
