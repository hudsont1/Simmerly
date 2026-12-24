import { BLUEPRINT_LIMITS } from '../types';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_SOURCE_BYTES = 12 * 1024 * 1024; // 12 MB source upload cap
const TARGET_DATA_URL_LENGTH = 190_000; // Fits strictly under Firestore 200k limit

export function isSafeRecipeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (
    trimmed.length <= BLUEPRINT_LIMITS.imageUrlMaxLength &&
    (trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('/src/'))
  ) {
    return true;
  }
  if (
    trimmed.length <= BLUEPRINT_LIMITS.coverImageMaxLength &&
    /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image file. Try a PNG, JPG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

function renderResizedDataUrl(
  img: HTMLImageElement,
  maxEdge: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  // Fill white backing before JPEG conversion so transparent PNGs stay clean
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL(mimeType, quality);
}

/**
 * Validates and compresses a user-selected recipe photo into a compact WebP/JPEG data URL
 * so it displays immediately, works offline, and syncs cleanly with recipe records.
 */
export async function compressRecipeCoverImage(file: File): Promise<string> {
  const lowerType = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(lowerType)) {
    throw new Error('Please upload a JPG, PNG, WebP, or GIF image.');
  }
  if (file.size === 0 || file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image must be smaller than 12 MB.');
  }

  const img = await loadImageElement(file);

  const attempts: Array<{ maxEdge: number; quality: number; mime: 'image/webp' | 'image/jpeg' }> = [
    { maxEdge: 880, quality: 0.82, mime: 'image/webp' },
    { maxEdge: 800, quality: 0.72, mime: 'image/webp' },
    { maxEdge: 720, quality: 0.62, mime: 'image/webp' },
    { maxEdge: 720, quality: 0.74, mime: 'image/jpeg' },
    { maxEdge: 600, quality: 0.62, mime: 'image/jpeg' },
    { maxEdge: 480, quality: 0.52, mime: 'image/jpeg' },
  ];

  for (const attempt of attempts) {
    const dataUrl = renderResizedDataUrl(img, attempt.maxEdge, attempt.mime, attempt.quality);
    // Ensure output respects allowed MIME types and compact length target
    if (
      (dataUrl.startsWith('data:image/webp;base64,') ||
        dataUrl.startsWith('data:image/jpeg;base64,')) &&
      dataUrl.length <= TARGET_DATA_URL_LENGTH
    ) {
      return dataUrl;
    }
  }

  throw new Error('This photo is too detailed to compress safely. Try cropping it or using another image.');
}
