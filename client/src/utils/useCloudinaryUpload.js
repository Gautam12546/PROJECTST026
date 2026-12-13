import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { uploadImageToCloudinary, validateImageFile } from './cloudinaryUpload';

export function useCloudinaryUpload(token, initialUrl = null) {
  const [fileUrl, setFileUrl] = useState(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');

  const uploadIdRef = useRef(0);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleFileChange = async (e) => {
    const selectedFile = e.target.files?.[0];
    const currentUploadId = ++uploadIdRef.current;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (!selectedFile) {
      setUploading(false);
      setProgress(0);
      setUploadError('');
      return;
    }

    const validationError = validateImageFile(selectedFile);
    if (validationError) {
      setUploading(false);
      setProgress(0);
      setUploadError(validationError);
      toast.error(validationError);
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setUploading(true);
    setProgress(0);
    setUploadError('');

    try {
      const secureUrl = await uploadImageToCloudinary(selectedFile, token, {
        signal: controller.signal,
        onProgress: (pct) => {
          if (currentUploadId === uploadIdRef.current) {
            setProgress(pct);
          }
        },
      });

      if (currentUploadId !== uploadIdRef.current) {
        return;
      }

      setFileUrl(secureUrl);
      setProgress(100);
      setUploading(false);
    } catch (err) {
      if (
        currentUploadId !== uploadIdRef.current ||
        err?.name === 'CanceledError' ||
        err?.code === 'ERR_CANCELED'
      ) {
        return;
      }

      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Image upload failed. Please try again.';
      setUploadError(message);
      setProgress(0);
      setUploading(false);
      toast.error(message);
    }
  };

  return {
    fileUrl,
    setFileUrl,
    uploading,
    progress,
    uploadError,
    handleFileChange,
  };
}
