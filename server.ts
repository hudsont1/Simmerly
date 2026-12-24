import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import dns from 'node:dns/promises';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_HTML_BYTES = 3 * 1024 * 1024; // 3 MB cap
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

const ALLOWED_CATEGORIES = new Set([
  'produce',
  'protein',
  'dairy',
  'grains',
  'pantry',
  'spices',
  'other',
]);

const ALLOWED_MEAL_TYPES = new Set(['breakfast', 'lunch', 'dinner', 'snack']);

type ValidIngredient = {
  name: string;
  amount: number;
  unit: string;
  category: 'produce' | 'protein' | 'dairy' | 'grains' | 'pantry' | 'spices' | 'other';
};

type ExtractedRecipeResponse = {
  title: string;
  description: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  prepMinutes: number;
  cookMinutes: number;
  baseServings: number;
  imageUrl: string;
  galleryImages: string[];
  sourceUrl: string;
  sourceDomain: string;
  tags: string[];
  ingredients: ValidIngredient[];
  instructions: string[];
  extractionMethod: 'schema' | 'ai' | 'hybrid';
};

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower === '0:0:0:0:0:0:0:1') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('::ffff:')) {
      const v4 = lower.slice(7);
      if (net.isIPv4(v4)) return isPrivateOrBlockedIp(v4);
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid recipe URL starting with https://');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// recipe links are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not supported.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('That address cannot be fetched.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private or local network addresses cannot be fetched.');
    }
    return parsed;
  }

  let addresses: { address: string; family: number }[];
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('Could not resolve that website address. Please double-check the URL.');
  }

  if (!addresses.length || addresses.some((a) => isPrivateOrBlockedIp(a.address))) {
    throw new Error('That website address is not reachable.');
  }

  return parsed;
}

class FetchBlockedError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'FetchBlockedError';
    this.status = status;
  }
}

const BLOCKED_HTTP_STATUSES = new Set([401, 402, 403, 406, 429, 451]);

async function fetchHtmlSafely(startUrl: string): Promise<{ html: string; finalUrl: URL }> {
  let currentUrl = await assertSafePublicUrl(startUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let res: globalThis.Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Upgrade-Insecure-Requests': '1',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Sec-Fetch-User': '?1',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('The recipe website took too long to respond.');
      }
      throw new Error('Could not connect to that website. Please try another link.');
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('The website redirected too many times.');
      }
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicUrl(nextRaw);
      continue;
    }

    if (!res.ok) {
      if (BLOCKED_HTTP_STATUSES.has(res.status)) {
        throw new FetchBlockedError(
          res.status,
          'This website restricts automated reading. Print the page to PDF (Ctrl+P / ⌘+P → Save as PDF) and scan it here, or paste the recipe text.'
        );
      }
      throw new Error(`The website could not be loaded (HTTP ${res.status}).`);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      throw new Error('That link does not appear to be a web page.');
    }

    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error('The website returned an empty response.');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_HTML_BYTES) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }

    const html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    return { html, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects while loading the recipe page.');
}

function parseIsoDurationMinutes(raw: unknown): number {
  if (typeof raw !== 'string') return 0;
  const match = raw.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/i);
  if (!match) return 0;
  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0);
  const mins = Number(match[3] || 0);
  return Math.min(600, Math.max(0, days * 1440 + hours * 60 + mins));
}

function parseServingsNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.min(24, Math.max(1, Math.round(raw)));
  }
  const str = Array.isArray(raw) ? String(raw[0] || '') : String(raw || '');
  const match = str.match(/(\d+)/);
  if (!match) return 4;
  return Math.min(24, Math.max(1, Number(match[1])));
}

function cleanPlainText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isLikelyMealImage(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return false;
  if (lower.length > 500) return false;
  const skipTerms = [
    'logo',
    'avatar',
    'gravatar',
    'icon',
    'sprite',
    'pixel',
    'tracker',
    'analytics',
    'badge',
    'button',
    'pinterest',
    'facebook',
    'twitter',
    'instagram',
    'doubleclick',
    'adsense',
    'banner',
    '1x1',
    '.svg',
    '.gif',
  ];
  return !skipTerms.some((term) => lower.includes(term));
}

function resolveSafeImageUrl(raw: unknown, baseUrl: URL): string | null {
  if (!raw) return null;
  let candidate = '';
  if (typeof raw === 'string') candidate = raw;
  else if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.url === 'string') candidate = obj.url;
    else if (typeof obj.contentUrl === 'string') candidate = obj.contentUrl;
  }
  if (!candidate || candidate.startsWith('data:')) return null;
  try {
    const abs = new URL(candidate, baseUrl).toString();
    return isLikelyMealImage(abs) ? abs : null;
  } catch {
    return null;
  }
}

function collectImagesFromField(raw: unknown, baseUrl: URL, out: Set<string>) {
  if (!raw) return;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const resolved = resolveSafeImageUrl(item, baseUrl);
      if (resolved) out.add(resolved);
    }
  } else {
    const resolved = resolveSafeImageUrl(raw, baseUrl);
    if (resolved) out.add(resolved);
  }
}

function isRecipeSchemaNode(node: unknown): node is Record<string, unknown> {
  if (!node || typeof node !== 'object') return false;
  const typeField = (node as Record<string, unknown>)['@type'];
  if (typeof typeField === 'string') return typeField.toLowerCase() === 'recipe';
  if (Array.isArray(typeField)) {
    return typeField.some((t) => typeof t === 'string' && t.toLowerCase() === 'recipe');
  }
  return false;
}

function findRecipeJsonLd(html: string): Record<string, unknown> | null {
  const scriptRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const text = match[1]?.trim();
    if (!text) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }

    const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
    let visited = 0;
    while (queue.length > 0 && visited < 500) {
      visited++;
      const curr = queue.shift();
      if (!curr || typeof curr !== 'object') continue;
      if (isRecipeSchemaNode(curr)) return curr;
      const obj = curr as Record<string, unknown>;
      if (Array.isArray(obj['@graph'])) queue.push(...obj['@graph']);
      if (Array.isArray(obj.mainEntity)) queue.push(...obj.mainEntity);
      else if (obj.mainEntity) queue.push(obj.mainEntity);
    }
  }
  return null;
}

function extractInstructionsFromSchema(
  raw: unknown,
  baseUrl: URL,
  imageSet: Set<string>
): string[] {
  const steps: string[] = [];
  const visit = (node: unknown) => {
    if (!node) return;
    if (typeof node === 'string') {
      const cleaned = cleanPlainText(node, 600);
      if (cleaned) steps.push(cleaned);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      collectImagesFromField(obj.image, baseUrl, imageSet);
      if (typeof obj.text === 'string') {
        const cleaned = cleanPlainText(obj.text, 600);
        if (cleaned) steps.push(cleaned);
      } else if (Array.isArray(obj.itemListElement)) {
        visit(obj.itemListElement);
      } else if (typeof obj.name === 'string' && !obj.itemListElement) {
        const cleaned = cleanPlainText(obj.name, 600);
        if (cleaned) steps.push(cleaned);
      }
    }
  };
  visit(raw);
  return steps.slice(0, 25);
}

function guessCategoryFromName(name: string): ValidIngredient['category'] {
  const n = name.toLowerCase();
  if (/(chicken|beef|pork|salmon|tuna|shrimp|cod|turkey|tofu|tempeh|bacon|sausage|steak|fish)/.test(n)) {
    return 'protein';
  }
  if (/(milk|cheese|feta|parmesan|cheddar|butter|yogurt|cream|egg|ricotta|hummus)/.test(n)) {
    return 'dairy';
  }
  if (/(rice|quinoa|pasta|noodle|soba|oat|bread|flour|tortilla|pita|couscous|farro)/.test(n)) {
    return 'grains';
  }
  if (/(salt|pepper|cumin|paprika|oregano|thyme|basil|parsley|cilantro|rosemary|cinnamon|turmeric|curry powder|sesame seed|dill|mint)/.test(n)) {
    return 'spices';
  }
  if (/(oil|vinegar|soy sauce|tamari|honey|maple|sugar|broth|stock|coconut milk|miso|paste|olive|can|sauce|almond|walnut|peanut|chia)/.test(n)) {
    return 'pantry';
  }
  if (/(tomato|onion|garlic|lemon|lime|carrot|potato|lettuce|spinach|kale|broccoli|cabbage|cucumber|asparagus|pepper|berry|apple|banana|avocado|scallion|mushroom|zucchini|pea|ginger|celery)/.test(n)) {
    return 'produce';
  }
  return 'other';
}

function parseFractionToken(token: string): number {
  const unicodeMap: Record<string, number> = {
    '½': 0.5,
    '¼': 0.25,
    '¾': 0.75,
    '⅓': 1 / 3,
    '⅔': 2 / 3,
    '⅛': 0.125,
    '⅜': 0.375,
    '⅝': 0.625,
    '⅞': 0.875,
  };
  let s = token.trim();
  for (const [glyph, val] of Object.entries(unicodeMap)) {
    if (s === glyph) return val;
    if (s.endsWith(glyph)) {
      const whole = parseFloat(s.slice(0, -1)) || 0;
      return whole + val;
    }
  }
  if (s.includes('/')) {
    const [num, den] = s.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
  }
  const num = parseFloat(s);
  return Number.isFinite(num) ? num : 0;
}

function parseIngredientLineBasic(line: string): ValidIngredient | null {
  const cleaned = cleanPlainText(line, 180);
  if (!cleaned) return null;

  const knownUnits =
    /^(cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lb|lbs|pounds?|g|grams?|kg|ml|l|liters?|cloves?|cans?|bunch(?:es)?|slices?|fillets?|pieces?|sprigs?|pinch(?:es)?)\b\.?/i;

  let rest = cleaned;
  let amount = 0;

  // Match leading mixed number, fraction, or decimal
  const leadMatch = rest.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?\s*[½¼¾⅓⅔⅛⅜⅝⅞]|[½¼¾⅓⅔⅛⅜⅝⅞]|\d+(?:\.\d+)?)\s*/);
  if (leadMatch) {
    const numStr = leadMatch[1].trim();
    if (/^\d+\s+\d+\/\d+$/.test(numStr)) {
      const [w, f] = numStr.split(/\s+/);
      amount = Number(w) + parseFractionToken(f);
    } else {
      amount = parseFractionToken(numStr);
    }
    rest = rest.slice(leadMatch[0].length);
  }

  let unit = '';
  const unitMatch = rest.match(knownUnits);
  if (unitMatch) {
    unit = unitMatch[1].toLowerCase().replace(/\.$/, '');
    rest = rest.slice(unitMatch[0].length).trim();
  }

  rest = rest.replace(/^of\s+/i, '').trim();
  const shortName = rest.split(',')[0].trim().slice(0, 80) || cleaned.slice(0, 80);

  return {
    name: shortName,
    amount: amount > 0 ? Math.round(amount * 100) / 100 : 1,
    unit: unit.slice(0, 30),
    category: guessCategoryFromName(shortName),
  };
}

function sanitizeMealType(raw: unknown): ExtractedRecipeResponse['mealType'] {
  const lower = String(raw || '').toLowerCase();
  if (ALLOWED_MEAL_TYPES.has(lower)) return lower as ExtractedRecipeResponse['mealType'];
  if (lower.includes('break') || lower.includes('brunch') || lower.includes('oat')) return 'breakfast';
  if (lower.includes('lunch') || lower.includes('salad') || lower.includes('sandwich')) return 'lunch';
  if (lower.includes('snack') || lower.includes('appetizer') || lower.includes('dessert')) return 'snack';
  return 'dinner';
}

function sanitizeIngredientsArray(raw: unknown): ValidIngredient[] {
  if (!Array.isArray(raw)) return [];
  const out: ValidIngredient[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanPlainText(obj.name, 80);
    if (!name) continue;
    const amt = Number(obj.amount);
    const amount = Number.isFinite(amt) && amt >= 0 ? Math.min(10000, Math.round(amt * 100) / 100) : 1;
    const unit = cleanPlainText(obj.unit, 30).toLowerCase();
    const catRaw = String(obj.category || '').toLowerCase();
    const category = (ALLOWED_CATEGORIES.has(catRaw)
      ? catRaw
      : guessCategoryFromName(name)) as ValidIngredient['category'];
    out.push({ name, amount, unit, category });
    if (out.length >= 40) break;
  }
  return out;
}

async function parseIngredientsWithGemini(lines: string[]): Promise<ValidIngredient[] | null> {
  if (!ai || lines.length === 0) return null;
  const prompt = `Convert each recipe ingredient line into structured data with exact numeric amount, concise unit (like "cup", "tbsp", "tsp", "oz", "lb", "g", "cloves", "can", "pieces", or "" for count), clean ingredient name (without preparation notes like "finely chopped"), and grocery aisle category.

Ingredient lines:
${lines.slice(0, 40).map((l, i) => `${i + 1}. ${l}`).join('\n')}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                amount: { type: 'number' },
                unit: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['produce', 'protein', 'dairy', 'grains', 'pantry', 'spices', 'other'],
                },
              },
              required: ['name', 'amount', 'unit', 'category'],
            },
          },
        },
        required: ['ingredients'],
      },
    },
  });

  const jsonStr = interaction.output_text?.trim();
  if (!jsonStr) return null;
  const parsed = JSON.parse(jsonStr) as { ingredients?: unknown };
  const cleaned = sanitizeIngredientsArray(parsed.ingredients);
  return cleaned.length > 0 ? cleaned : null;
}

async function extractFullRecipeWithGemini(pageText: string): Promise<{
  title: string;
  description: string;
  mealType: ExtractedRecipeResponse['mealType'];
  prepMinutes: number;
  cookMinutes: number;
  baseServings: number;
  tags: string[];
  ingredients: ValidIngredient[];
  instructions: string[];
} | null> {
  if (!ai) return null;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Extract ONLY the recipe from this ad-stripped web page text. Ignore stories, blog banter, newsletter forms, ads, and comment sections. Return concise clean steps and structured ingredients with numeric quantities and grocery aisle categories.

Page text:
${pageText.slice(0, 18000)}`,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          mealType: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
          prepMinutes: { type: 'number' },
          cookMinutes: { type: 'number' },
          baseServings: { type: 'number' },
          tags: { type: 'array', items: { type: 'string' } },
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                amount: { type: 'number' },
                unit: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['produce', 'protein', 'dairy', 'grains', 'pantry', 'spices', 'other'],
                },
              },
              required: ['name', 'amount', 'unit', 'category'],
            },
          },
          instructions: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'ingredients', 'instructions'],
      },
    },
  });

  const jsonStr = interaction.output_text?.trim();
  if (!jsonStr) return null;
  const obj = JSON.parse(jsonStr) as Record<string, unknown>;
  const ingredients = sanitizeIngredientsArray(obj.ingredients);
  const instructions = Array.isArray(obj.instructions)
    ? obj.instructions.map((s) => cleanPlainText(s, 600)).filter(Boolean).slice(0, 25)
    : [];

  if (!cleanPlainText(obj.title, 100) || ingredients.length === 0) return null;

  return {
    title: cleanPlainText(obj.title, 100),
    description: cleanPlainText(obj.description, 320),
    mealType: sanitizeMealType(obj.mealType),
    prepMinutes: Math.min(600, Math.max(0, Math.round(Number(obj.prepMinutes) || 0))),
    cookMinutes: Math.min(600, Math.max(0, Math.round(Number(obj.cookMinutes) || 0))),
    baseServings: parseServingsNumber(obj.baseServings),
    tags: Array.isArray(obj.tags)
      ? obj.tags.map((t) => cleanPlainText(t, 32)).filter(Boolean).slice(0, 8)
      : [],
    ingredients,
    instructions,
  };
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB decoded cap
const ALLOWED_SCAN_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function matchesMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

const RECIPE_JSON_SCHEMA = {
  type: 'object' as const,
  properties: {
    title: { type: 'string' as const },
    description: { type: 'string' as const },
    mealType: { type: 'string' as const, enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    prepMinutes: { type: 'number' as const },
    cookMinutes: { type: 'number' as const },
    baseServings: { type: 'number' as const },
    tags: { type: 'array' as const, items: { type: 'string' as const } },
    ingredients: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          name: { type: 'string' as const },
          amount: { type: 'number' as const },
          unit: { type: 'string' as const },
          category: {
            type: 'string' as const,
            enum: ['produce', 'protein', 'dairy', 'grains', 'pantry', 'spices', 'other'],
          },
        },
        required: ['name', 'amount', 'unit', 'category'],
      },
    },
    instructions: { type: 'array' as const, items: { type: 'string' as const } },
  },
  required: ['title', 'ingredients', 'instructions'],
};

async function extractRecipeFromMediaWithGemini(
  base64Data: string,
  mimeType: string
): Promise<{
  title: string;
  description: string;
  mealType: ExtractedRecipeResponse['mealType'];
  prepMinutes: number;
  cookMinutes: number;
  baseServings: number;
  tags: string[];
  ingredients: ValidIngredient[];
  instructions: string[];
} | null> {
  if (!ai) return null;

  const isPdf = mimeType === 'application/pdf';
  const prompt =
    'Scan this printed recipe document or photo and extract ONLY the recipe details. Ignore ads, headers, footers, page numbers, website navigation, print timestamps, comments, and unrelated blog text. Convert every ingredient line into structured data with exact numeric amount, concise unit (like "cup", "tbsp", "tsp", "oz", "lb", "g", "cloves", "can", "pieces", or "" for count), clean ingredient name, and grocery aisle category. Preserve accurate serving count, prep/cook times, and clear numbered steps.';

  const mediaBlock = isPdf
    ? {
        type: 'document' as const,
        mime_type: mimeType,
        data: base64Data,
      }
    : {
        type: 'image' as const,
        mime_type: mimeType,
        data: base64Data,
      };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [mediaBlock, { type: 'text' as const, text: prompt }],
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: RECIPE_JSON_SCHEMA,
    },
  });

  const jsonStr = interaction.output_text?.trim();
  if (!jsonStr) return null;
  const obj = JSON.parse(jsonStr) as Record<string, unknown>;
  const ingredients = sanitizeIngredientsArray(obj.ingredients);
  const instructions = Array.isArray(obj.instructions)
    ? obj.instructions.map((s) => cleanPlainText(s, 600)).filter(Boolean).slice(0, 25)
    : [];

  if (!cleanPlainText(obj.title, 100) || ingredients.length === 0) return null;

  return {
    title: cleanPlainText(obj.title, 100),
    description: cleanPlainText(obj.description, 320),
    mealType: sanitizeMealType(obj.mealType),
    prepMinutes: Math.min(600, Math.max(0, Math.round(Number(obj.prepMinutes) || 0))),
    cookMinutes: Math.min(600, Math.max(0, Math.round(Number(obj.cookMinutes) || 0))),
    baseServings: parseServingsNumber(obj.baseServings),
    tags: Array.isArray(obj.tags)
      ? obj.tags.map((t) => cleanPlainText(t, 32)).filter(Boolean).slice(0, 8)
      : [],
    ingredients,
    instructions,
  };
}

function buildSearchHintFromUrl(safeUrl: URL): string {
  const domain = safeUrl.hostname.replace(/^www\./, '');
  const slugWords = safeUrl.pathname
    .split('/')
    .filter(Boolean)
    .pop()
    ?.replace(/\.(html?|php|aspx?)$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (slugWords && slugWords.length >= 3) {
    return `${slugWords} recipe ${domain}`;
  }
  return safeUrl.toString();
}

function looksLikeAccessRefusal(text: string): boolean {
  const lower = text.toLowerCase();
  const refusalPhrases = [
    'cannot access',
    'unable to access',
    'could not access',
    'cannot retrieve',
    'unable to retrieve',
    'blocked',
    'paywall',
    '403 forbidden',
    '402 payment',
    'access denied',
    'do not have access',
  ];
  return text.trim().length < 120 || refusalPhrases.some((p) => lower.includes(p));
}

async function fetchRecipeTextWithGeminiFallback(safeUrl: URL): Promise<string | null> {
  if (!ai) return null;

  // Step 1: Try url_context tool on the validated public URL
  try {
    const urlInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Read the recipe page at ${safeUrl.toString()} and transcribe ONLY the recipe details as plain text: title, short description, prep/cook time, servings, full list of ingredients with exact quantities and units, and numbered preparation steps. Ignore ads, popups, stories, and comments. Do not invent ingredients if you cannot read the page.`,
      tools: [{ type: 'url_context' }],
      store: false,
    });
    const text = urlInteraction.output_text?.trim() || '';
    if (text && !looksLikeAccessRefusal(text)) {
      return text;
    }
  } catch {
    // Proceed to search fallback cleanly
  }

  // Step 2: Try google_search grounding for the exact recipe page
  try {
    const hint = buildSearchHintFromUrl(safeUrl);
    const searchInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Find the exact published recipe from ${safeUrl.toString()} (search query hint: "${hint}"). Transcribe ONLY the real recipe title, brief description, servings, prep/cook time, complete ingredients with exact amounts/units, and numbered preparation steps. Only report details grounded in search results; if the full recipe cannot be verified, say "UNAVAILABLE".`,
      tools: [{ type: 'google_search' }],
      store: false,
    });
    const text = searchInteraction.output_text?.trim() || '';
    if (text && !text.includes('UNAVAILABLE') && !looksLikeAccessRefusal(text)) {
      return text;
    }
  } catch {
    // Fall through cleanly to null
  }

  return null;
}

function sanitizeOptionalSourceUrl(raw: unknown): { sourceUrl: string; sourceDomain: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { sourceUrl: '', sourceDomain: 'pasted text' };
  }
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { sourceUrl: '', sourceDomain: 'pasted text' };
    }
    return {
      sourceUrl: parsed.toString().slice(0, 500),
      sourceDomain: parsed.hostname.replace(/^www\./, ''),
    };
  } catch {
    return { sourceUrl: '', sourceDomain: 'pasted text' };
  }
}

function getHtmlAttr(tag: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const m = tag.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function stripAdsAndChrome(rawHtml: string): string {
  return rawHtml
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, ' ');
}

function extractHeadingTitle(cleanedHtml: string): string {
  const h1Match = cleanedHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) return cleanPlainText(h1Match[1], 100);
  const titleMatch = cleanedHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return titleMatch ? cleanPlainText(titleMatch[1], 100) : '';
}

function extractMainPlainText(cleanedHtml: string): string {
  const mainMatch =
    cleanedHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ||
    cleanedHtml.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    cleanedHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const slice = mainMatch ? mainMatch[1] : cleanedHtml;
  return cleanPlainText(slice, 18000);
}

function collectPrepImagesFromHtml(rawHtml: string, cleanedHtml: string, baseUrl: URL, imageSet: Set<string>) {
  // OpenGraph / Twitter hero photo first
  const metaRegex = /<meta\b[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(rawHtml)) !== null) {
    const tag = metaMatch[0];
    const prop = (getHtmlAttr(tag, 'property') || getHtmlAttr(tag, 'name')).toLowerCase();
    if (prop === 'og:image' || prop === 'twitter:image') {
      const resolved = resolveSafeImageUrl(getHtmlAttr(tag, 'content'), baseUrl);
      if (resolved) imageSet.add(resolved);
    }
  }

  // Clean article / recipe body photos
  const imgRegex = /<img\b[^>]*>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(cleanedHtml)) !== null && imageSet.size < 10) {
    const tag = imgMatch[0];
    const widthAttr = Number(getHtmlAttr(tag, 'width') || 0);
    const heightAttr = Number(getHtmlAttr(tag, 'height') || 0);
    if ((widthAttr > 0 && widthAttr < 180) || (heightAttr > 0 && heightAttr < 120)) continue;
    const src =
      getHtmlAttr(tag, 'data-lazy-src') ||
      getHtmlAttr(tag, 'data-src') ||
      getHtmlAttr(tag, 'src') ||
      '';
    const resolved = resolveSafeImageUrl(src, baseUrl);
    if (resolved) imageSet.add(resolved);
  }
}

async function startServer() {
  const app = express();
  const defaultJsonParser = express.json({ limit: '128kb' });
  const uploadJsonParser = express.json({ limit: '16mb' });

  app.use((req, res, next) => {
    if (req.path === '/api/extract-recipe-pdf') {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.post('/api/extract-recipe-pdf', async (req: Request, res: Response) => {
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
    const rawData = typeof req.body?.data === 'string' ? req.body.data.trim() : '';

    if (!ALLOWED_SCAN_MIME_TYPES.has(rawMime)) {
      res.status(400).json({
        error: 'Please upload a PDF, PNG, JPG, or WebP file of the recipe.',
      });
      return;
    }

    if (!rawData) {
      res.status(400).json({ error: 'The uploaded file appears to be empty.' });
      return;
    }

    if (!ai) {
      res.status(503).json({
        error: 'The recipe scanner is not configured right now.',
      });
      return;
    }

    // Strip optional data URL prefix
    const base64Clean = rawData.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(base64Clean)) {
      res.status(400).json({ error: 'Invalid file encoding.' });
      return;
    }

    const decoded = Buffer.from(base64Clean, 'base64');
    if (decoded.byteLength < 100 || decoded.byteLength > MAX_UPLOAD_BYTES) {
      res.status(400).json({
        error: 'File must be smaller than 10 MB.',
      });
      return;
    }

    if (!matchesMagicBytes(decoded, rawMime)) {
      res.status(400).json({
        error: 'The file content does not match a valid PDF or image.',
      });
      return;
    }

    try {
      const extracted = await extractRecipeFromMediaWithGemini(base64Clean, rawMime);
      if (!extracted) {
        res.status(422).json({
          error:
            'Could not find a readable recipe in that file. Try printing the recipe card clearly as a PDF or uploading a sharper screenshot.',
        });
        return;
      }

      const { sourceUrl, sourceDomain } = sanitizeOptionalSourceUrl(req.body?.sourceUrl);
      const fallbackLabel = rawMime === 'application/pdf' ? 'PDF scan' : 'image scan';
      const payload: ExtractedRecipeResponse = {
        ...extracted,
        imageUrl: '',
        galleryImages: [],
        sourceUrl,
        sourceDomain: sourceUrl ? sourceDomain : fallbackLabel,
        extractionMethod: 'ai',
      };
      res.json(payload);
    } catch {
      res.status(422).json({
        error: 'Unable to scan that PDF or image right now. Please try again.',
      });
    }
  });

  app.post('/api/parse-recipe-text', async (req: Request, res: Response) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (rawText.length < 30 || rawText.length > 24000) {
      res.status(400).json({
        error: 'Please paste a complete recipe (at least ingredients and steps).',
      });
      return;
    }

    if (!ai) {
      res.status(503).json({
        error: 'The recipe parser is not configured right now.',
      });
      return;
    }

    try {
      const extracted = await extractFullRecipeWithGemini(rawText);
      if (!extracted) {
        res.status(422).json({
          error: 'Could not identify a recipe in the pasted text. Make sure ingredients are included.',
        });
        return;
      }

      const { sourceUrl, sourceDomain } = sanitizeOptionalSourceUrl(req.body?.sourceUrl);
      const payload: ExtractedRecipeResponse = {
        ...extracted,
        imageUrl: '',
        galleryImages: [],
        sourceUrl,
        sourceDomain,
        extractionMethod: 'ai',
      };
      res.json(payload);
    } catch {
      res.status(422).json({
        error: 'Unable to parse the pasted recipe text right now. Please try again.',
      });
    }
  });

  app.post('/api/extract-recipe', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 500) {
      res.status(400).json({ error: 'Please provide a valid recipe website URL.' });
      return;
    }

    let safeUrl: URL;
    try {
      safeUrl = await assertSafePublicUrl(rawUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please provide a valid recipe URL.';
      res.status(400).json({ error: msg });
      return;
    }

    const fallbackDomain = safeUrl.hostname.replace(/^www\./, '');

    try {
      let html = '';
      let finalUrl = safeUrl;
      let directBlockedError: FetchBlockedError | null = null;

      try {
        const fetched = await fetchHtmlSafely(safeUrl.toString());
        html = fetched.html;
        finalUrl = fetched.finalUrl;
      } catch (fetchErr) {
        if (fetchErr instanceof FetchBlockedError) {
          directBlockedError = fetchErr;
        } else {
          throw fetchErr;
        }
      }

      if (html) {
        const sourceDomain = finalUrl.hostname.replace(/^www\./, '');
        const imageSet = new Set<string>();

        // 1. Check structured Recipe JSON-LD BEFORE stripping script tags
        const schemaNode = findRecipeJsonLd(html);

        // 2. Strip ads, trackers, scripts, nav, footer, aside, and forms
        const cleanedHtml = stripAdsAndChrome(html);

        // Collect clean meal/prep images from OpenGraph & stripped article body
        collectPrepImagesFromHtml(html, cleanedHtml, finalUrl, imageSet);

        if (schemaNode) {
          collectImagesFromField(schemaNode.image, finalUrl, imageSet);
          const title = cleanPlainText(schemaNode.name, 100) || extractHeadingTitle(cleanedHtml);
          const description = cleanPlainText(schemaNode.description, 320);
          const rawIngredients = Array.isArray(schemaNode.recipeIngredient)
            ? schemaNode.recipeIngredient.map((l) => cleanPlainText(l, 180)).filter(Boolean)
            : [];
          const instructions = extractInstructionsFromSchema(
            schemaNode.recipeInstructions,
            finalUrl,
            imageSet
          );
          const prepMinutes = parseIsoDurationMinutes(schemaNode.prepTime);
          const cookMinutes = parseIsoDurationMinutes(schemaNode.cookTime);
          const baseServings = parseServingsNumber(schemaNode.recipeYield);
          const mealType = sanitizeMealType(
            Array.isArray(schemaNode.recipeCategory)
              ? schemaNode.recipeCategory[0]
              : schemaNode.recipeCategory
          );

          const rawTags: string[] = [];
          if (typeof schemaNode.recipeCuisine === 'string') rawTags.push(schemaNode.recipeCuisine);
          if (typeof schemaNode.keywords === 'string') {
            rawTags.push(...schemaNode.keywords.split(',').map((k) => k.trim()));
          } else if (Array.isArray(schemaNode.keywords)) {
            rawTags.push(...schemaNode.keywords.map(String));
          }
          const tags = Array.from(
            new Set(rawTags.map((t) => cleanPlainText(t, 32)).filter(Boolean))
          ).slice(0, 6);

          let ingredients: ValidIngredient[] = [];
          let extractionMethod: ExtractedRecipeResponse['extractionMethod'] = 'schema';

          if (rawIngredients.length > 0 && ai) {
            try {
              const parsedByAi = await parseIngredientsWithGemini(rawIngredients);
              if (parsedByAi) {
                ingredients = parsedByAi;
                extractionMethod = 'hybrid';
              }
            } catch {
              // Fall back cleanly to deterministic line parser when JSON-LD already exists
            }
          }

          if (ingredients.length === 0) {
            ingredients = rawIngredients
              .map(parseIngredientLineBasic)
              .filter((i): i is ValidIngredient => Boolean(i))
              .slice(0, 40);
          }

          if (title && ingredients.length > 0) {
            const galleryImages = Array.from(imageSet).slice(0, 10);
            const payload: ExtractedRecipeResponse = {
              title,
              description,
              mealType,
              prepMinutes,
              cookMinutes,
              baseServings,
              imageUrl: galleryImages[0] || '',
              galleryImages,
              sourceUrl: finalUrl.toString().slice(0, 500),
              sourceDomain,
              tags,
              ingredients,
              instructions,
              extractionMethod,
            };
            res.json(payload);
            return;
          }
        }

        // 3. Fallback: Extract from stripped main article text via Gemini
        if (ai) {
          const mainText = extractMainPlainText(cleanedHtml);
          if (mainText.length >= 120) {
            const extracted = await extractFullRecipeWithGemini(mainText);
            if (extracted) {
              const galleryImages = Array.from(imageSet).slice(0, 10);
              const payload: ExtractedRecipeResponse = {
                ...extracted,
                imageUrl: galleryImages[0] || '',
                galleryImages,
                sourceUrl: finalUrl.toString().slice(0, 500),
                sourceDomain,
                extractionMethod: 'ai',
              };
              res.json(payload);
              return;
            }
          }
        }
      }

      // 4. Fallback for sites blocking direct requests (401/402/403/429) or JS-rendered pages
      if (ai) {
        const retrievedText = await fetchRecipeTextWithGeminiFallback(finalUrl);
        if (retrievedText) {
          const extracted = await extractFullRecipeWithGemini(retrievedText);
          if (extracted) {
            const payload: ExtractedRecipeResponse = {
              ...extracted,
              imageUrl: '',
              galleryImages: [],
              sourceUrl: finalUrl.toString().slice(0, 500),
              sourceDomain: finalUrl.hostname.replace(/^www\./, '') || fallbackDomain,
              extractionMethod: 'ai',
            };
            res.json(payload);
            return;
          }
        }
      }

      if (directBlockedError) {
        res.status(422).json({
          error: directBlockedError.message,
          blocked: true,
        });
        return;
      }

      if (!ai) {
        res.status(422).json({
          error:
            'This page does not include structured recipe data, and the recipe parser is not configured right now.',
        });
        return;
      }

      res.status(422).json({
        error:
          'Could not read a full recipe from that link. Try pasting the recipe text directly below.',
        blocked: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to extract recipe from that URL.';
      res.status(422).json({ error: msg, blocked: true });
    }
  });

  // Mount Vite middlewares in development, or serve built dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Simmerly server listening on http://localhost:${PORT}`);
  });
}

void startServer();
