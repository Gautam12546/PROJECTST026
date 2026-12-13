import React from 'react';
import MenuImage from './MenuImage';

function ImageUploadField({
  label,
  uploading,
  progress,
  uploadError,
  previewUrl,
  onChange,
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-zinc-300 mb-1.5">{label}</label>
      <input
        type="file"
        accept="image/*"
        onChange={onChange}
        className="w-full rounded-2xl border border-white/15 bg-[#101010] px-3.5 py-2.5 text-sm text-zinc-200 file:mr-3 file:rounded-xl file:border-0 file:bg-[#F9671F] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#101010] hover:file:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
      />
      {uploading && (
        <div className="mt-2.5">
          <div className="w-full bg-[#101010] border border-white/10 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-[#F9671F] h-2.5 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-zinc-300 font-medium mt-1">
            Uploading image... {progress}%
          </p>
        </div>
      )}
      {uploadError && (
        <p
          role="alert"
          className="text-xs font-medium text-red-300 bg-red-500/10 border border-red-500/30 rounded-2xl px-3.5 py-2 mt-2"
        >
          {uploadError}
        </p>
      )}
      {!uploading && previewUrl && (
        <div className="mt-2.5 flex items-center gap-3">
          <MenuImage
            src={previewUrl}
            alt="Preview"
            className="w-14 h-14 rounded-2xl object-cover border border-white/15"
          />
          <span className="text-xs text-zinc-400 font-medium">
            {progress === 100 ? 'Upload complete' : 'Current image'}
          </span>
        </div>
      )}
    </div>
  );
}

export default ImageUploadField;
