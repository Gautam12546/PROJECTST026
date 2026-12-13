import React, { useEffect, useState } from 'react';
import BackButton from './BackButton';
import { api, authConfig } from '../api';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { useCloudinaryUpload } from '../utils/useCloudinaryUpload';
import ImageUploadField from './ImageUploadField';

function Createmenu({ setShowModel, setChange }) {
  const [cookies] = useCookies(['token']);
  const [itemname, setItemName] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [inStock, setInStock] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userData, setUserData] = useState({});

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

    const formData = {
      itemname,
      price,
      category,
      file: fileUrl,
      description,
      inStock,
    };

    setSaving(true);
    api
      .post('/addmenu', formData, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prevState) => !prevState);
        setShowModel(false);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to add item');
        console.log(err);
      })
      .finally(() => {
        setSaving(false);
      });
  }

  return (
    <div>
      <div className="flex flex-col rounded-xl w-[90%] p-4 my-10 mx-auto bg-orange-500 opacity-90">
        <div className="flex items-center">
          <BackButton setShowModel={setShowModel} destination='/admin' />
          <h1 className="text-xl font-semibold mx-4">Add Menu Item</h1>
        </div>
        <form onSubmit={handlemenu}>
          <div className="my-3">
            <label className="text-xl text-black mx-2">Item Name</label>
            <input
              type="text"
              value={itemname}
              onChange={(e) => setItemName(e.target.value)}
              className="border-2 border-gray-500 px-4 py-[4px] w-full rounded-xl text-lg focus:outline-none"
              placeholder="Title"
            />
          </div>

          <div className="my-3">
            <label className="text-xl text-black mx-2">Item Price</label>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="border-2 border-gray-500 px-4 py-[4px] w-full rounded-xl text-lg focus:outline-none"
              placeholder="Price"
            />
          </div>

          <div className="my-3">
            <label className="text-xl text-black mx-2">Category</label>
            <select
              className="category-select border-2 border-gray-500 px-4 py-[4px] w-full rounded-xl text-lg focus:outline-none"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="" disabled>Select category</option>
              {userData.category &&
                userData.category.slice().reverse().map((cat, index) => (
                  <option key={index} value={cat.categoryName}>
                    {cat.categoryName}
                  </option>
                ))}
            </select>
          </div>

          <div className="my-3">
            <label className="text-xl text-black mx-2">Description</label>
            <textarea
              value={description}
              maxLength={300}
              onChange={(e) => setDescription(e.target.value)}
              className="border-2 border-gray-500 px-4 py-[4px] w-full rounded-xl text-base focus:outline-none"
              placeholder="Short description (optional)"
              rows={2}
            />
          </div>

          <div className="my-3 flex items-center gap-3 mx-2">
            <input
              id="create-in-stock"
              type="checkbox"
              checked={inStock}
              onChange={(e) => setInStock(e.target.checked)}
              className="w-5 h-5"
            />
            <label htmlFor="create-in-stock" className="text-lg text-black font-medium">
              In Stock (available to order)
            </label>
          </div>

          <ImageUploadField
            label="Item Image"
            uploading={uploading}
            progress={progress}
            uploadError={uploadError}
            previewUrl={fileUrl}
            onChange={handleFileChange}
          />

          <button
            type="submit"
            disabled={uploading || saving || Boolean(uploadError) || !fileUrl}
            className='p-2 bg-zinc-600 w-full my-5 rounded-2xl text-xl font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed'
          >
            {uploading ? 'Uploading...' : saving ? 'Saving...' : 'Add Item'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default Createmenu;
