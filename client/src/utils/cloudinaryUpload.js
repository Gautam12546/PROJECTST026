import axios from 'axios';
import { api, authConfig } from '../api';

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export function validateImageFile(file) {
  if (!file) {
    return 'Please select an image file';
  }
  if (!file.type || !ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return 'Only JPG, PNG, WebP, or GIF images are allowed';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image must be 2 MB or smaller';
  }
  return null;
}

export async function uploadImageToCloudinary(file, token, { signal, onProgress } = {}) {
  const sigRes = await api.post('/upload/signature', {}, authConfig(token, { signal }));
  const { signature, timestamp, cloudName, apiKey, folder, allowedFormats } = sigRes.data;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('signature', signature);
  formData.append('folder', folder);
  formData.append('allowed_formats', allowedFormats);

  const uploadRes = await axios.post(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    formData,
    {
      signal,
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const pct = Math.min(
            99,
            Math.round((progressEvent.loaded * 100) / progressEvent.total)
          );
          onProgress(pct);
        }
      },
    }
  );

  return uploadRes.data.secure_url;
}
