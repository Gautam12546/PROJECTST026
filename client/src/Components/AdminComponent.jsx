import React, { useEffect, useState } from 'react';
import FoodCategory from './FoodCategory';
import AdminFoodCard from './AdminFoodCard';
import { Link, useNavigate } from 'react-router-dom';
import Model from './Model';
import Createmenu from './Createmenu';
import All from '../assets/All.jpg';
import Plus from '../assets/Plus.png';
import Qr_code from './Qr_code';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import CreateCategory from './CreateCategory';
import TableManager from './TableManager';
import OrdersManager from './OrdersManager';


const AdminComponent = () => {
  const navigate = useNavigate();
  const [change, setChange] = useState(false);
  const [cookies, setCookie, removeCookie] = useCookies(['token']);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [showModel1, setShowModel1] = useState(false);
  const [showModel2, setShowModel2] = useState(false);
  const [showTableModal, setShowTableModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [activeTab, setActiveTab] = useState('menu');
  const [taxRateInput, setTaxRateInput] = useState('5');
  const [userData, setUserData] = useState({});
  const [selectedCategory, setSelectedCategory] = useState('All');
  useEffect(() => {
    api.get('/getdata', authConfig(cookies.token))
      .then((response) => {
        setUserData(response.data.data);
        setTaxRateInput(String(response.data.data?.taxRate ?? 5));
      })
      .catch((err) => {
        console.log(err);
      });
  }, [change, cookies.token]);
  const toggleMenu = () => {
    setIsMenuOpen(!isMenuOpen);
  };

  const hanldeClick = () => {
    setShowModel(true);
  }
  const handleClose = () => {
    setShowModel(false);
  }

  const hanldeClick1 = () => {
    setShowModel1(true);
  }
  const handleClose1 = () => {
    setShowModel1(false);
  }

  const hanldeClick2 = () => {
    setShowModel2(true);
  }
  const handleClose2 = () => {
    setShowModel2(false);
  }

  

  const model = <Model onClose={handleClose}>

    <Createmenu setShowModel={setShowModel} setChange={setChange} />

  </Model>

  const model1 = <Model onClose={handleClose1}>

    <Qr_code setShowModel1={setShowModel1} />

  </Model>


const model2 = <Model onClose={handleClose2}>

<CreateCategory setShowModel2={setShowModel2} setChange={setChange} />

</Model>

  const tableModal = (
    <Model onClose={() => setShowTableModal(false)}>
      <TableManager setShowTableModal={setShowTableModal} />
    </Model>
  );

  const handleTaxSubmit = (e) => {
    e.preventDefault();
    const parsed = Number(taxRateInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      toast.error('Tax rate must be between 0 and 100');
      return;
    }

    api
      .put('/shop/tax-rate', { taxRate: parsed }, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setUserData(response.data.data);
        setShowTaxModal(false);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to update tax rate');
        console.log(err);
      });
  };

  const taxModal = (
    <Model onClose={() => setShowTaxModal(false)}>
      <div className="bg-white rounded-xl p-5 mx-auto w-[90%] shadow-lg">
        <h2 className="text-xl font-bold text-black mb-3">Shop Tax Rate (%)</h2>
        <form onSubmit={handleTaxSubmit} className="flex flex-col gap-3">
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxRateInput}
            onChange={(e) => setTaxRateInput(e.target.value)}
            className="border-2 border-gray-300 rounded-lg px-3 py-2 text-black text-lg focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 py-2 bg-orange-500 text-white rounded-lg font-semibold"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setShowTaxModal(false)}
              className="flex-1 py-2 bg-gray-200 text-black rounded-lg font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </Model>
  );

  const handleLogout = () => {
    removeCookie('token', { path: '/' });
    navigate('/');
  };

  const handleCategoryClick = (category) => {
    setSelectedCategory(category);
  };

  return (
    <>
      <div className="flex items-center justify-between bg-orange-500 text-white p-3 mb-2">
        
       
          <div className="flex items-center">
            <img
              src="https://images.pexels.com/photos/5560518/pexels-photo-5560518.jpeg?auto=compress&cs=tinysrgb&w=1260&h=750&dpr=1" // Replace with your logo URL
              alt="Account Logo"
              className="w-12 h-12 mr-2 rounded-full"
            />

          </div>
        

        <span className="font-semibold text-2xl italic text-black">{userData.shopName
        }</span>
        
        <div className="relative">

          <button onClick={toggleMenu} className="focus:outline-none text-black">
            <svg
              className="w-9 h-9"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>

          
          {isMenuOpen && (
            <div className="absolute right-[-12px] mt-4 w-48 bg-gray-100 border rounded shadow-lg z-10">
              <ul className='flex flex-col items-center'>
                <li className="py-2 px-4 hover:bg-gray-200 cursor-pointer text-black text-lg font-semibold" onClick={() => {
                  hanldeClick()
                  toggleMenu()
                }}>
                  Add Menu
                </li>
                <li className="py-2 px-4 hover:bg-gray-200 cursor-pointer text-black text-lg font-semibold" onClick={() => {
                  hanldeClick1()
                  toggleMenu()
                }}>
                  Get Qr-Code
                </li>
                <li className="py-2 px-4 hover:bg-gray-200 cursor-pointer text-black text-lg font-semibold" onClick={() => {
                  setShowTableModal(true)
                  toggleMenu()
                }}>
                  Table QRs
                </li>
                <li className="py-2 px-4 hover:bg-gray-200 cursor-pointer text-black text-lg font-semibold" onClick={() => {
                  setShowTaxModal(true)
                  toggleMenu()
                }}>
                  Tax Rate ({userData.taxRate ?? 5}%)
                </li>
                <li className="py-2 px-4 hover:bg-gray-200 cursor-pointer text-black text-lg font-semibold">
                  <Link to="/kitchen" onClick={toggleMenu} className="block w-full text-center">
                    Kitchen Display
                  </Link>
                </li>
                <li className="py-2 px-4 hover:bg-gray-200 cursor-pointer text-black text-lg font-semibold" onClick={handleLogout}>
                  Logout
                </li>
               
              </ul>
            </div>
          )}

        </div>
      </div>
      <div className="flex justify-center gap-3 px-4 mb-3">
        <button
          type="button"
          onClick={() => setActiveTab('menu')}
          className={`px-5 py-2 rounded-full font-semibold ${
            activeTab === 'menu' ? 'bg-orange-500 text-white' : 'bg-gray-200 text-black'
          }`}
        >
          Menu
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`px-5 py-2 rounded-full font-semibold ${
            activeTab === 'orders' ? 'bg-orange-500 text-white' : 'bg-gray-200 text-black'
          }`}
        >
          Orders
        </button>
        <Link
          to="/kitchen"
          className="px-5 py-2 rounded-full font-semibold bg-black text-white"
        >
          Kitchen Display
        </Link>
      </div>

      {activeTab === 'menu' ? (
        <>
          <div className="grid grid-cols-4 gap-4 flex-wrap">
            <FoodCategory pic={All} name='All' minus={false} onClick={() => handleCategoryClick('All')} />
            {userData.category && userData.category.slice().reverse().map((category, index) => (
              <FoodCategory key={index} pic={category.categoryImage} name={category.categoryName} minus={true} id={category._id} setChange={setChange} onClick={() => handleCategoryClick(category.categoryName)} />
            ))}
            <FoodCategory pic={Plus} name='Add' minus={false} onClick={() => {hanldeClick2()}}/>
          </div>
          <hr />

          <AdminFoodCard change={change} category={selectedCategory} setChange={setChange}/>
        </>
      ) : (
        <OrdersManager />
      )}
      {showModel && model}
      {showModel1 && model1}
      {showModel2 && model2}
      {showTableModal && tableModal}
      {showTaxModal && taxModal}
    </>
  );
};

export default AdminComponent;
