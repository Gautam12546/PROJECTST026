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
    <div className="my-3">
      <label className="text-xl text-black mx-2">{label}</label>
      <input
        type="file"
        accept="image/*"
        onChange={onChange}
        className="border-2 border-gray-500 px-4 py-[4px] w-full rounded-xl text-lg focus:outline-none bg-white"
      />
      {uploading && (
        <div className="mt-2">
          <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-zinc-800 h-2.5 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-sm text-black font-medium mt-1">
            Uploading image... {progress}%
          </p>
        </div>
      )}
      {uploadError && (
        <p className="text-sm font-semibold text-red-900 bg-red-100 rounded-lg px-3 py-1.5 mt-2">
          {uploadError}
        </p>
      )}
      {!uploading && previewUrl && (
        <div className="mt-2 flex items-center gap-3">
          <MenuImage
            src={previewUrl}
            alt="Preview"
            className="w-16 h-16 rounded-lg object-cover border border-gray-700"
          />
          <span className="text-sm text-black font-medium">
            {progress === 100 ? 'Upload complete' : 'Current image'}
          </span>
        </div>
      )}
    </div>
  );
}

export default ImageUploadField;
