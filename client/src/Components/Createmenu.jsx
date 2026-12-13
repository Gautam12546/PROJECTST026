import React, { useEffect, useState } from 'react';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useCloudinaryUpload } from '../utils/useCloudinaryUpload';
import { useSlowLoading } from '../utils/useSlowLoading';
import BackButton from './BackButton';
import ImageUploadField from './ImageUploadField';
import SlowLoadingNotice from './SlowLoadingNotice';

function Createmenu({ setShowModel, setChange }) {
  const [cookies] = useCookies(['token']);
  const [itemname, setItemName] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [inStock, setInStock] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [userData, setUserData] = useState({});
  const isSlow = useSlowLoading(saving, 5000);

  const {
    fileUrl,
    uploading,
    progress,
    uploadError,
    handleFileChange,
  } = useCloudinaryUpload(cookies.token, null);

  useEffect(() => {
    if (cookies.token) {
      api
        .get('/getdata', authConfig(cookies.token))
        .then((response) => {
          setUserData(response.data.data);
        })
        .catch((err) => {
          console.log(err);
        });
    }
  }, [cookies.token]);

  function handlemenu(event) {
    event.preventDefault();
    if (uploading || saving) return;

    setFormError('');
    setSaving(true);

    const formData = {
      itemname,
      price,
      category,
      file: fileUrl,
      description,
      inStock,
    };

    api
      .post('/addmenu', formData, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prevState) => !prevState);
        setShowModel(false);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to add item';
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
        <BackButton setShowModel={setShowModel} destination="" />
        <h2 className="text-xl font-bold text-white">Add Menu Item</h2>
      </div>

      <form onSubmit={handlemenu} className="flex flex-col gap-3.5">
        <div>
          <label htmlFor="create-item-name" className="block text-sm font-medium text-zinc-300 mb-1">
            Item Name
          </label>
          <input
            id="create-item-name"
            type="text"
            value={itemname}
            onChange={(e) => setItemName(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            placeholder="Dish title"
          />
        </div>

        <div>
          <label htmlFor="create-item-price" className="block text-sm font-medium text-zinc-300 mb-1">
            Item Price (₹)
          </label>
          <input
            id="create-item-price"
            type="number"
            min="0"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            placeholder="0"
          />
        </div>

        <div>
          <label htmlFor="create-item-category" className="block text-sm font-medium text-zinc-300 mb-1">
            Category
          </label>
          <select
            id="create-item-category"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="" disabled>
              Select category
            </option>
            {userData.category &&
              userData.category.slice().reverse().map((cat, index) => (
                <option key={cat._id || index} value={cat.categoryName}>
                  {cat.categoryName}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label htmlFor="create-item-desc" className="block text-sm font-medium text-zinc-300 mb-1">
            Description
          </label>
          <textarea
            id="create-item-desc"
            value={description}
            maxLength={300}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            placeholder="Short description (optional)"
            rows={2}
          />
        </div>

        <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#101010] px-4 py-2.5 cursor-pointer">
          <input
            id="create-in-stock"
            type="checkbox"
            checked={inStock}
            onChange={(e) => setInStock(e.target.checked)}
            className="h-4 w-4 accent-[#F9671F]"
          />
          <span className="text-sm font-medium text-zinc-200">
            In Stock (available to order)
          </span>
        </label>

        <ImageUploadField
          label="Item Image"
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
          {uploading ? 'Uploading...' : saving ? 'Saving...' : 'Add Item'}
        </button>
      </form>
    </div>
  );
}

export default Createmenu;
