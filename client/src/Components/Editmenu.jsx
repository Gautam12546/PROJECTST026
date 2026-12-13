import React, { useEffect, useState } from 'react';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useCloudinaryUpload } from '../utils/useCloudinaryUpload';
import { useSlowLoading } from '../utils/useSlowLoading';
import BackButton from './BackButton';
import ImageUploadField from './ImageUploadField';
import SlowLoadingNotice from './SlowLoadingNotice';

function Editmenu({ setShowModel2, itemId, setChange }) {
  const [itemname, setItemName] = useState('');
  const [price, setPrice] = useState('');
  const [categorys, setCategorys] = useState('');
  const [description, setDescription] = useState('');
  const [inStock, setInStock] = useState(true);
  const [loadingItem, setLoadingItem] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [cookies] = useCookies(['token']);
  const [userData, setUserData] = useState({});
  const isSlow = useSlowLoading(loadingItem || saving, 5000);

  const {
    fileUrl,
    setFileUrl,
    uploading,
    progress,
    uploadError,
    handleFileChange,
  } = useCloudinaryUpload(cookies.token, null);

  useEffect(() => {
    if (!cookies.token || !itemId) return;
    setLoadingItem(true);
    api
      .get('/itemdetail', authConfig(cookies.token, { params: { value: itemId } }))
      .then((response) => {
        setItemName(response.data.data.productName);
        setPrice(response.data.data.productPrice);
        setCategorys(response.data.data.productCategory);
        setDescription(response.data.data.description || '');
        setInStock(response.data.data.inStock !== false);
        setFileUrl(response.data.data.productImage || null);
      })
      .catch((err) => {
        setFormError(err.response?.data?.message || 'Failed to load item details');
        console.log(err);
      })
      .finally(() => {
        setLoadingItem(false);
      });
  }, [itemId, cookies.token, setFileUrl]);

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

  const handleEdit = (event) => {
    event.preventDefault();
    if (uploading || saving) return;

    setFormError('');
    setSaving(true);

    const formData = {
      itemname,
      price,
      categorys,
      file: fileUrl,
      description,
      inStock,
    };

    api
      .put(`/menu/${itemId}`, formData, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prevState) => !prevState);
        setShowModel2(false);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to update item';
        setFormError(msg);
        toast.error(msg);
        console.log(err);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  return (
    <div className="p-6 text-zinc-100">
      <div className="flex items-center gap-3 mb-5">
        <BackButton setShowModel={setShowModel2} destination="" />
        <h2 className="text-xl font-bold text-white">Edit Menu Item</h2>
      </div>

      {loadingItem ? (
        <div className="flex flex-col gap-3 py-6">
          <p className="text-sm text-zinc-400">Loading item details...</p>
          <SlowLoadingNotice show={isSlow} />
        </div>
      ) : (
        <form onSubmit={handleEdit} className="flex flex-col gap-3.5">
          <div>
            <label htmlFor="edit-item-name" className="block text-sm font-medium text-zinc-300 mb-1">
              Item Name
            </label>
            <input
              id="edit-item-name"
              type="text"
              value={itemname}
              onChange={(e) => setItemName(e.target.value)}
              className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              placeholder="Title"
            />
          </div>

          <div>
            <label htmlFor="edit-item-price" className="block text-sm font-medium text-zinc-300 mb-1">
              Item Price (₹)
            </label>
            <input
              id="edit-item-price"
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              placeholder="Price"
            />
          </div>

          <div>
            <label htmlFor="edit-item-category" className="block text-sm font-medium text-zinc-300 mb-1">
              Category
            </label>
            <select
              id="edit-item-category"
              className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              value={categorys}
              onChange={(e) => setCategorys(e.target.value)}
            >
              {userData.category &&
                userData.category.slice().reverse().map((cat, index) => (
                  <option key={cat._id || index} value={cat.categoryName}>
                    {cat.categoryName}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-item-desc" className="block text-sm font-medium text-zinc-300 mb-1">
              Description
            </label>
            <textarea
              id="edit-item-desc"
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
              id="edit-in-stock"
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
            disabled={uploading || saving || Boolean(uploadError)}
            className="mt-1 w-full rounded-2xl bg-[#F9671F] px-5 py-3 text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            {uploading ? 'Uploading...' : saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      )}
    </div>
  );
}

export default Editmenu;
