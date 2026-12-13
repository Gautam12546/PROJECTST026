import { api, authConfig } from '../api';
import React from 'react';
import { useCookies } from 'react-cookie';
import { FaMinus } from 'react-icons/fa';
import { toast } from 'react-toastify';
import MenuImage from './MenuImage';

const FoodCategory = ({ pic, name, onClick, minus, id, setChange}) => {
  const [cookies] = useCookies(['token']);
  
  const handleDelete = (itemId) => {
    api.delete(`/category/${itemId}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange(prevState => !prevState);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete category');
        console.log(err);
      });
  };

  return (
    <div className='relative flex flex-col items-center p-1 cursor-pointer'>
      <div className='relative'>
        <MenuImage className='h-16 w-16 rounded-full border-2 border-gray-300 object-cover' src={pic} alt={name || ''} onClick={onClick} />
      </div>
      {minus ? <FaMinus className='absolute top-0 right-0 text-black bg-gray-300 rounded-full p-1' size={16} onClick={()=>handleDelete(id)} /> : null}
      <p className='text-xl text-black'>{name}</p>
    </div>
  );
}

export default FoodCategory;
