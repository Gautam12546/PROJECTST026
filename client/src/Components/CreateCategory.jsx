import React, { useState } from 'react';
import BackButton from './BackButton';
import { useCookies } from 'react-cookie';
import { api, authConfig } from '../api';
import { toast } from 'react-toastify';
import { useCloudinaryUpload } from '../utils/useCloudinaryUpload';
import ImageUploadField from './ImageUploadField';

function CreateCategory({ setShowModel2, setChange }) {
  const [itemname, setItemName] = useState('');
  const [saving, setSaving] = useState(false);
  const [cookies] = useCookies(['token']);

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

    const formData = {
      itemname,
      file: fileUrl,
    };

    setSaving(true);
    api
      .post('/addcategory', formData, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prevState) => !prevState);
        setShowModel2(false);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to add category');
        console.log(err);
      })
      .finally(() => {
        setSaving(false);
      });
  }

  return (
    <div className="flex flex-col rounded-xl w-[90%] p-4 my-10 mx-auto bg-orange-500 opacity-90">
      <div className="flex items-center">
        <BackButton setShowModel={setShowModel2} destination='/admin' />
        <h1 className="text-xl font-semibold mx-4">Add New Category</h1>
      </div>
      <form onSubmit={handlesubmit}>
        <div className="my-3">
          <label className="text-xl text-black mx-2">Category Name</label>
          <input
            type="text"
            value={itemname}
            onChange={(e) => setItemName(e.target.value)}
            className="border-2 border-gray-500 px-4 py-[4px] w-full rounded-xl text-lg focus:outline-none"
            placeholder="Title"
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

        <button
          type="submit"
          disabled={uploading || saving || Boolean(uploadError) || !fileUrl}
          className='p-2 bg-zinc-600 w-full my-5 rounded-2xl text-xl font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed'
        >
          {uploading ? 'Uploading...' : saving ? 'Saving...' : 'Add Category'}
        </button>
      </form>
    </div>
  );
}

export default CreateCategory;
