// Client-side image compression, multi-image batch screening, and duplicate hash check.
// Images are processed ephemerally and discarded after recognition by default.

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

export function validateImageFile(file) {
  if (!file) return 'No file selected.';
  if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase()) && !file.type.startsWith('image/')) {
    return `Unsupported file type (${file.type}). Select a JPG, PNG, or WebP meal photograph.`;
  }
  if (file.size > 15 * 1024 * 1024) {
    return 'Image exceeds 15 MB raw upload limit.';
  }
  return null;
}

/**
 * Compress an image file in-browser to JPEG (max dimension 1024px, < ~450 KB)
 * so uploads stay fast and storage/bandwidth costs remain minimal.
 */
export async function compressMealImage(file, maxDimension = 1024, quality = 0.78) {
  const err = validateImageFile(file);
  if (err) throw new Error(err);

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image format could not be decoded in this browser.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = compressedUrl.split(',')[1];
  const byteLength = Math.round((base64.length * 3) / 4);
  const fingerprint = await computeSimpleHash(`${file.name}:${file.size}:${width}x${height}:${base64.slice(0, 256)}`);

  // Release canvas immediately
  canvas.width = 0;
  canvas.height = 0;

  return {
    name: file.name,
    mimeType: 'image/jpeg',
    base64,
    previewUrl: compressedUrl,
    width,
    height,
    compressedBytes: byteLength,
    fingerprint
  };
}

async function computeSimpleHash(input) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return String(hash);
}

/**
 * Process a batch of user-selected images, flagging duplicates by fingerprint
 * and filename/heuristic hints for probable food photographs (Section 45).
 */
export async function preparePhotoBatch(fileList, alreadyProcessedFingerprints = new Set()) {
  const files = Array.from(fileList || []).slice(0, 8);
  const results = [];
  const seen = new Set(alreadyProcessedFingerprints);

  for (const file of files) {
    try {
      const compressed = await compressMealImage(file);
      const isDuplicate = seen.has(compressed.fingerprint);
      seen.add(compressed.fingerprint);
      const looksLikeNonFood = /screenshot|receipt|invoice|doc|scan/i.test(file.name);
      results.push({
        ...compressed,
        isDuplicate,
        probableFoodHint: !looksLikeNonFood,
        error: null
      });
    } catch (e) {
      results.push({
        name: file?.name || 'image',
        error: e?.message || 'Failed to prepare image',
        isDuplicate: false,
        probableFoodHint: false
      });
    }
  }
  return results;
}
