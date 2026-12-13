export const IMAGE_PLACEHOLDER_SRC =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">` +
      `<rect width="400" height="300" fill="#e5e7eb"/>` +
      `<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#6b7280" font-family="sans-serif" font-size="20">Image Unavailable</text>` +
      `</svg>`
  );

export function getOptimizedImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname === 'res.cloudinary.com' &&
      parsed.pathname.includes('/image/upload/') &&
      !parsed.pathname.includes('/image/upload/f_auto')
    ) {
      parsed.pathname = parsed.pathname.replace(
        '/image/upload/',
        '/image/upload/f_auto,q_auto/'
      );
      return parsed.toString();
    }
  } catch {
    // Relative or bundled asset paths (e.g., Vite imports) are returned as-is
  }

  return trimmed;
}
