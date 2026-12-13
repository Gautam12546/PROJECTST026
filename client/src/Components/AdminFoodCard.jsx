import React, { useEffect } from 'react';
import { FaRegStar, FaTrash } from "react-icons/fa";
import { useCookies } from 'react-cookie';
import { api, authConfig } from '../api';
import { useState } from 'react';
import { MdOutlineModeEditOutline } from "react-icons/md";
import Model from './Model';
import Editmenu from './Editmenu';
import { toast } from 'react-toastify';
import MenuImage from './MenuImage';

function AdminFoodCard({ change, category,setChange }) {
  const [cookies] = useCookies(['token']);
  const [menuitem, setMenuItem] = useState([]);
  const [showModel2, setShowModel2] = useState(false);
  const [itemId , setItemId] = useState('');

  useEffect(() => {
    api.get('/menu', authConfig(cookies.token))
    .then((response) => {
      setMenuItem(response.data.data);
    })
    .catch((err) => {
      console.log(err);
    });
  }, [cookies.token, change]);
  
  const filteredItems = category === 'All' ? menuitem : menuitem.filter(item => item.productCategory === category);


  const handleDelete = (itemId) => {
    api.delete(`/menu/${itemId}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setMenuItem(menuitem.filter(item => item._id !== itemId));
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete item');
        console.log(err);
      });
  };

  const hanldeClick2 = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setShowModel2(true);
  }
  const handleClose2 = () => {
    setShowModel2(false);
  }

  const model2 = <Model onClose={handleClose2}>

<Editmenu setShowModel2={setShowModel2} itemId={itemId} setChange={setChange} />

</Model>

  return (
    <div>
      {filteredItems.slice().reverse().map((item, index) => (
        <div key={index} className='flex flex-col my-3 justify-center items-center'>
          <MenuImage className='w-[90%] rounded-lg' src={item.productImage} alt={item.productName} />
          <div className='flex flex-col justify-between w-full'>
            <div className='w-[90%] mx-5'>
              <div className='flex items-center justify-between'>
                <div className='flex items-center gap-2'>
                  <p className='text-xl mx-2 my-1'>{item.productName}</p>
                  {item.inStock === false && (
                    <span className='px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-700 rounded-full'>
                      Sold Out
                    </span>
                  )}
                </div>
                <div className='flex items-center'>
                  <MdOutlineModeEditOutline className='text-black cursor-pointer mx-2 text-xl font-semibold' onClick={() => {
                    setItemId(item._id);
                    hanldeClick2();
                  }
                  } />
                  <FaTrash className='text-black cursor-pointer mx-2 text-xl font-semibold' onClick={() => handleDelete(item._id)} />
                </div>
              </div>
            </div>
            {item.description && (
              <div className='w-[90%] mx-5'>
                <p className='text-sm text-gray-600 mx-2 mb-1'>{item.description}</p>
              </div>
            )}
            <div className='flex items-center justify-between mx-5'>
              <div>
                <p className='text-xl mx-2 my-1'>₹ {item.productPrice}</p>
              </div>
              {[...Array(5)].map((_, i) => (
                <div key={i} className='text-2xl mx-2 '>
                  <FaRegStar />
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
      {showModel2 && model2}
    </div>
    
  );
}

export default AdminFoodCard;
