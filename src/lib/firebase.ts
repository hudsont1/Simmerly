import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { buildStarterMealSlots, buildStarterRecipes } from '../data/starterRecipes';
import { isSafeRecipeImageUrl } from './images';
import {
  BLUEPRINT_LIMITS,
  CustomGroceryItem,
  DayKey,
  GroceryCategory,
  Ingredient,
  MealPeriod,
  MealSlot,
  PantryItem,
  Recipe,
} from '../types';

const app = initializeApp(firebaseConfig);
// Pass explicit firestoreDatabaseId per provisioned Enterprise database config
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`.slice(0, BLUEPRINT_LIMITS.idMaxLength);
}

function sanitizeString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeIngredients(list: Ingredient[]): Ingredient[] {
  return list
    .filter((i) => i.name.trim().length > 0)
    .slice(0, BLUEPRINT_LIMITS.maxIngredients)
    .map((i) => ({
      name: sanitizeString(i.name, 80),
      amount: clampNumber(Number(i.amount) || 0, 0, 10000),
      unit: sanitizeString(i.unit || '', BLUEPRINT_LIMITS.unitMaxLength),
      category: i.category,
    }));
}

function sanitizeRecipePayload(recipe: Recipe, ownerId: string) {
  const safeGallery = (recipe.galleryImages || [])
    .map((u) => sanitizeString(u, BLUEPRINT_LIMITS.imageUrlMaxLength))
    .filter((u) => u.startsWith('http://') || u.startsWith('https://') || u.startsWith('/src/'))
    .slice(0, BLUEPRINT_LIMITS.maxGalleryImages);
  const safeSource = sanitizeString(recipe.sourceUrl || '', BLUEPRINT_LIMITS.imageUrlMaxLength);

  const base: Record<string, unknown> = {
    id: sanitizeString(recipe.id, BLUEPRINT_LIMITS.idMaxLength),
    ownerId,
    title: sanitizeString(recipe.title, BLUEPRINT_LIMITS.titleMaxLength) || 'Untitled Recipe',
    description: sanitizeString(recipe.description, BLUEPRINT_LIMITS.descriptionMaxLength),
    mealType: recipe.mealType,
    prepMinutes: Math.round(clampNumber(recipe.prepMinutes, 0, BLUEPRINT_LIMITS.maxMinutes)),
    cookMinutes: Math.round(clampNumber(recipe.cookMinutes, 0, BLUEPRINT_LIMITS.maxMinutes)),
    baseServings: Math.round(
      clampNumber(recipe.baseServings, BLUEPRINT_LIMITS.minServings, BLUEPRINT_LIMITS.maxServings)
    ),
    imageUrl: (() => {
      const candidate = sanitizeString(recipe.imageUrl, BLUEPRINT_LIMITS.coverImageMaxLength);
      return isSafeRecipeImageUrl(candidate) ? candidate : '';
    })(),
    tags: recipe.tags
      .map((t) => sanitizeString(t, BLUEPRINT_LIMITS.tagMaxLength))
      .filter(Boolean)
      .slice(0, BLUEPRINT_LIMITS.maxTags),
    ingredients: sanitizeIngredients(recipe.ingredients),
    instructions: recipe.instructions
      .map((s) => sanitizeString(s, BLUEPRINT_LIMITS.instructionMaxLength))
      .filter(Boolean)
      .slice(0, BLUEPRINT_LIMITS.maxInstructions),
    isFavorite: Boolean(recipe.isFavorite),
  };

  if (safeGallery.length > 0) {
    base.galleryImages = safeGallery;
  }
  if (safeSource.startsWith('http://') || safeSource.startsWith('https://')) {
    base.sourceUrl = safeSource;
  }

  return base;
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
}): Promise<{ seededStarter: boolean }> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: user.uid,
        displayName: sanitizeString(user.displayName || 'Home Cook', 80),
        seededStarter: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        payload.photoURL = sanitizeString(user.photoURL, 500);
      }
      await setDoc(ref, payload);
      return { seededStarter: false };
    }
    const data = snap.data();
    return { seededStarter: Boolean(data.seededStarter) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedStarterDataForUser(ownerId: string, weekKey: string): Promise<void> {
  const userRef = doc(db, 'users', ownerId);
  try {
    const batch = writeBatch(db);
    const starterRecipes = buildStarterRecipes(ownerId);
    const starterSlots = buildStarterMealSlots(ownerId, weekKey);

    for (const recipe of starterRecipes) {
      const clean = sanitizeRecipePayload(recipe, ownerId);
      const ref = doc(db, 'users', ownerId, 'recipes', String(clean.id));
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const slot of starterSlots) {
      const ref = doc(db, 'users', ownerId, 'mealSlots', slot.id);
      batch.set(ref, {
        id: slot.id,
        ownerId,
        weekKey: slot.weekKey,
        day: slot.day,
        mealPeriod: slot.mealPeriod,
        recipeId: slot.recipeId,
        servings: slot.servings,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(userRef, {
      seededStarter: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${ownerId}/recipes`);
  }
}

export async function fetchUserRecipes(ownerId: string): Promise<Recipe[]> {
  const path = `users/${ownerId}/recipes`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        title: String(data.title),
        description: String(data.description || ''),
        mealType: data.mealType,
        prepMinutes: Number(data.prepMinutes || 0),
        cookMinutes: Number(data.cookMinutes || 0),
        baseServings: Number(data.baseServings || 4),
        imageUrl: String(data.imageUrl || ''),
        galleryImages: Array.isArray(data.galleryImages)
          ? data.galleryImages.map(String)
          : undefined,
        sourceUrl: data.sourceUrl ? String(data.sourceUrl) : undefined,
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        ingredients: Array.isArray(data.ingredients) ? (data.ingredients as Ingredient[]) : [],
        instructions: Array.isArray(data.instructions) ? data.instructions.map(String) : [],
        isFavorite: Boolean(data.isFavorite),
      } as Recipe;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createRecipeDoc(ownerId: string, recipe: Recipe): Promise<void> {
  const clean = sanitizeRecipePayload(recipe, ownerId);
  const path = `users/${ownerId}/recipes/${String(clean.id)}`;
  try {
    await setDoc(doc(db, path), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRecipeDoc(ownerId: string, recipe: Recipe): Promise<void> {
  const clean = sanitizeRecipePayload(recipe, ownerId);
  const path = `users/${ownerId}/recipes/${String(clean.id)}`;
  try {
    const updatePayload: Record<string, unknown> = {
      title: clean.title,
      description: clean.description,
      mealType: clean.mealType,
      prepMinutes: clean.prepMinutes,
      cookMinutes: clean.cookMinutes,
      baseServings: clean.baseServings,
      imageUrl: clean.imageUrl,
      tags: clean.tags,
      ingredients: clean.ingredients,
      instructions: clean.instructions,
      isFavorite: clean.isFavorite,
      updatedAt: serverTimestamp(),
    };
    if ('galleryImages' in clean) updatePayload.galleryImages = clean.galleryImages;
    if ('sourceUrl' in clean) updatePayload.sourceUrl = clean.sourceUrl;
    await updateDoc(doc(db, path), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleRecipeFavoriteDoc(
  ownerId: string,
  recipeId: string,
  isFavorite: boolean
): Promise<void> {
  const path = `users/${ownerId}/recipes/${recipeId}`;
  try {
    await updateDoc(doc(db, path), {
      isFavorite,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRecipeAndSlotsDoc(
  ownerId: string,
  recipeId: string,
  relatedSlotIds: string[]
): Promise<void> {
  const path = `users/${ownerId}/recipes/${recipeId}`;
  try {
    const batch = writeBatch(db);
    for (const slotId of relatedSlotIds) {
      batch.delete(doc(db, 'users', ownerId, 'mealSlots', slotId));
    }
    batch.delete(doc(db, 'users', ownerId, 'recipes', recipeId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchWeekMealSlots(ownerId: string, weekKey: string): Promise<MealSlot[]> {
  const path = `users/${ownerId}/mealSlots`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      where('weekKey', '==', weekKey),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        weekKey: String(data.weekKey),
        day: data.day as DayKey,
        mealPeriod: data.mealPeriod as MealPeriod,
        recipeId: String(data.recipeId),
        servings: Number(data.servings || 1),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createMealSlotDoc(ownerId: string, slot: MealSlot): Promise<void> {
  const path = `users/${ownerId}/mealSlots/${slot.id}`;
  try {
    await setDoc(doc(db, path), {
      id: slot.id,
      ownerId,
      weekKey: slot.weekKey,
      day: slot.day,
      mealPeriod: slot.mealPeriod,
      recipeId: slot.recipeId,
      servings: Math.round(
        clampNumber(slot.servings, BLUEPRINT_LIMITS.minServings, BLUEPRINT_LIMITS.maxServings)
      ),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMealSlotServingsDoc(
  ownerId: string,
  slotId: string,
  servings: number
): Promise<void> {
  const path = `users/${ownerId}/mealSlots/${slotId}`;
  try {
    await updateDoc(doc(db, path), {
      servings: Math.round(
        clampNumber(servings, BLUEPRINT_LIMITS.minServings, BLUEPRINT_LIMITS.maxServings)
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveMealSlotDoc(
  ownerId: string,
  slotId: string,
  day: DayKey,
  mealPeriod: MealPeriod
): Promise<void> {
  const path = `users/${ownerId}/mealSlots/${slotId}`;
  try {
    await updateDoc(doc(db, path), {
      day,
      mealPeriod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMealSlotDoc(ownerId: string, slotId: string): Promise<void> {
  const path = `users/${ownerId}/mealSlots/${slotId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearWeekMealSlotsDoc(ownerId: string, slotIds: string[]): Promise<void> {
  const path = `users/${ownerId}/mealSlots`;
  try {
    const batch = writeBatch(db);
    for (const id of slotIds) {
      batch.delete(doc(db, path, id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchWeekCheckedState(
  ownerId: string,
  weekKey: string
): Promise<Record<string, boolean>> {
  const path = `users/${ownerId}/groceryChecked`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      where('weekKey', '==', weekKey),
      limit(250)
    );
    const snap = await getDocs(q);
    const map: Record<string, boolean> = {};
    for (const d of snap.docs) {
      const data = d.data();
      map[String(data.id)] = Boolean(data.checked);
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setGroceryCheckedDoc(
  ownerId: string,
  weekKey: string,
  itemKey: string,
  checked: boolean
): Promise<void> {
  const safeKey = itemKey.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, BLUEPRINT_LIMITS.idMaxLength);
  const path = `users/${ownerId}/groceryChecked/${safeKey}`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: safeKey,
        ownerId,
        weekKey,
        checked,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        checked,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCustomGroceries(
  ownerId: string,
  weekKey: string
): Promise<CustomGroceryItem[]> {
  const path = `users/${ownerId}/customGroceries`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      where('weekKey', '==', weekKey),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        weekKey: String(data.weekKey),
        name: String(data.name),
        amount: Number(data.amount || 0),
        unit: String(data.unit || ''),
        category: data.category as GroceryCategory,
        checked: Boolean(data.checked),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCustomGroceryDoc(
  ownerId: string,
  item: CustomGroceryItem
): Promise<void> {
  const path = `users/${ownerId}/customGroceries/${item.id}`;
  try {
    await setDoc(doc(db, path), {
      id: item.id,
      ownerId,
      weekKey: item.weekKey,
      name: sanitizeString(item.name, BLUEPRINT_LIMITS.customNameMaxLength),
      amount: clampNumber(item.amount, 0, BLUEPRINT_LIMITS.maxCustomAmount),
      unit: sanitizeString(item.unit, BLUEPRINT_LIMITS.unitMaxLength),
      category: item.category,
      checked: Boolean(item.checked),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCustomGroceryDoc(
  ownerId: string,
  itemId: string,
  checked: boolean
): Promise<void> {
  const path = `users/${ownerId}/customGroceries/${itemId}`;
  try {
    await updateDoc(doc(db, path), {
      checked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomGroceryDoc(ownerId: string, itemId: string): Promise<void> {
  const path = `users/${ownerId}/customGroceries/${itemId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPantryItems(ownerId: string): Promise<PantryItem[]> {
  const path = `users/${ownerId}/pantryItems`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        name: String(data.name),
        amount: Number(data.amount || 0),
        unit: String(data.unit || ''),
        category: data.category as GroceryCategory,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPantryItemDoc(ownerId: string, item: PantryItem): Promise<void> {
  const path = `users/${ownerId}/pantryItems/${item.id}`;
  try {
    await setDoc(doc(db, path), {
      id: item.id,
      ownerId,
      name: sanitizeString(item.name, BLUEPRINT_LIMITS.customNameMaxLength),
      amount: clampNumber(item.amount, 0, BLUEPRINT_LIMITS.maxPantryAmount),
      unit: sanitizeString(item.unit, BLUEPRINT_LIMITS.unitMaxLength),
      category: item.category,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePantryItemAmountDoc(
  ownerId: string,
  itemId: string,
  amount: number
): Promise<void> {
  const path = `users/${ownerId}/pantryItems/${itemId}`;
  try {
    await updateDoc(doc(db, path), {
      amount: clampNumber(amount, 0, BLUEPRINT_LIMITS.maxPantryAmount),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePantryItemDoc(ownerId: string, itemId: string): Promise<void> {
  const path = `users/${ownerId}/pantryItems/${itemId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
