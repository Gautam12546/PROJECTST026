import React, { useState } from 'react';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useCloudinaryUpload } from '../utils/useCloudinaryUpload';
import { useSlowLoading } from '../utils/useSlowLoading';
import BackButton from './BackButton';
import ImageUploadField from './ImageUploadField';
import SlowLoadingNotice from './SlowLoadingNotice';

function CreateCategory({ setShowModel2, setChange }) {
  const [itemname, setItemName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [cookies] = useCookies(['token']);
  const isSlow = useSlowLoading(saving, 5000);

  const {
    fileUrl,
    uploading,
    progress,
    uploadError,
    handleFileChange,
  } = useCloudinaryUpload(cookies.token, null);

  function handlesubmit(event) {
    event.preventDefault();
    if (uploading || saving) return;

    if (!itemname.trim()) {
      const msg = 'Category name is required.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setFormError('');
    setSaving(true);
    api
      .post('/addcategory', { itemname: itemname.trim(), file: fileUrl }, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prevState) => !prevState);
        setShowModel2(false);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to add category';
        setFormError(msg);
        toast.error(msg);
        console.log(err);
      })
      .finally(() => {
        setSaving(false);
      });
  }

  return (
    <div className="p-6 text-zinc-100">
      <div className="flex items-center gap-3 mb-5">
        <BackButton setShowModel={setShowModel2} destination="" />
        <h2 className="text-xl font-bold text-white">Add Category</h2>
      </div>

      <form onSubmit={handlesubmit} className="flex flex-col gap-4">
        <div>
          <label htmlFor="cat-name" className="block text-sm font-medium text-zinc-300 mb-1.5">
            Category Name
          </label>
          <input
            id="cat-name"
            type="text"
            value={itemname}
            onChange={(e) => setItemName(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            placeholder="e.g. Starters"
          />
        </div>

        <ImageUploadField
          label="Category Image"
          uploading={uploading}
          progress={progress}
          uploadError={uploadError}
          previewUrl={fileUrl}
          onChange={handleFileChange}
        />

        {formError && (
          <p
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
          >
            {formError}
          </p>
        )}

        <SlowLoadingNotice show={isSlow} />

        <button
          type="submit"
          disabled={uploading || saving || Boolean(uploadError) || !fileUrl}
          className="mt-1 w-full rounded-2xl bg-[#F9671F] px-5 py-3 text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        >
          {uploading ? 'Uploading...' : saving ? 'Saving...' : 'Add Category'}
        </button>
      </form>
    </div>
  );
}

export default CreateCategory;
