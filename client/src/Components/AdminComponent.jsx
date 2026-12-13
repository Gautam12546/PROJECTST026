import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import All from '../assets/All.jpg';
import Plus from '../assets/Plus.png';
import { useSlowLoading } from '../utils/useSlowLoading';
import AdminFoodCard from './AdminFoodCard';
import CreateCategory from './CreateCategory';
import Createmenu from './Createmenu';
import FoodCategory from './FoodCategory';
import Model from './Model';
import OrdersManager from './OrdersManager';
import Qr_code from './Qr_code';
import SlowLoadingNotice from './SlowLoadingNotice';
import TableManager from './TableManager';

const AdminComponent = () => {
  const navigate = useNavigate();
  const [change, setChange] = useState(false);
  const [cookies, , removeCookie] = useCookies(['token']);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [showModel1, setShowModel1] = useState(false);
  const [showModel2, setShowModel2] = useState(false);
  const [showTableModal, setShowTableModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [activeTab, setActiveTab] = useState('menu');
  const [taxRateInput, setTaxRateInput] = useState('5');
  const [savingTax, setSavingTax] = useState(false);
  const [taxError, setTaxError] = useState('');
  const [loadingUser, setLoadingUser] = useState(true);
  const [userData, setUserData] = useState({});
  const [selectedCategory, setSelectedCategory] = useState('All');

  const isSlowLoading = useSlowLoading(loadingUser || savingTax, 5000);

  useEffect(() => {
    setLoadingUser(true);
    api
      .get('/getdata', authConfig(cookies.token))
      .then((response) => {
        setUserData(response.data.data || {});
        setTaxRateInput(String(response.data.data?.taxRate ?? 5));
      })
      .catch((err) => {
        console.log(err);
      })
      .finally(() => {
        setLoadingUser(false);
      });
  }, [change, cookies.token]);

  const handleTaxSubmit = (e) => {
    e.preventDefault();
    if (savingTax) return;

    const parsed = Number(taxRateInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      const msg = 'Tax rate must be between 0 and 100';
      setTaxError(msg);
      toast.error(msg);
      return;
    }

    setTaxError('');
    setSavingTax(true);
    api
      .put('/shop/tax-rate', { taxRate: parsed }, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setUserData(response.data.data);
        setShowTaxModal(false);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to update tax rate';
        setTaxError(msg);
        toast.error(msg);
        console.log(err);
      })
      .finally(() => {
        setSavingTax(false);
      });
  };

  const handleLogout = () => {
    removeCookie('token', { path: '/' });
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#101010] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#101010]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="h-8 w-8 rounded-xl bg-[#F9671F] text-[#101010] inline-flex items-center justify-center font-extrabold text-base shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              aria-label="Restro Home"
            >
              R
            </Link>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">
                {userData.shopName || 'Owner Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/kitchen"
              className="hidden sm:inline-flex items-center rounded-2xl bg-[#F9671F] px-4 py-2 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Kitchen Display
            </Link>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-expanded={isMenuOpen}
                aria-label="Dashboard menu"
                className="rounded-2xl border border-white/15 bg-[#1B1C1E] p-2.5 text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              >
                <svg
                  className="w-5 h-5"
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
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-white/15 bg-[#1B1C1E] shadow-2xl py-2 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModel(true);
                      setIsMenuOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Add Menu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowModel2(true);
                      setIsMenuOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Add Category
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowModel1(true);
                      setIsMenuOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Get QR Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTableModal(true);
                      setIsMenuOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Table QRs
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTaxError('');
                      setShowTaxModal(true);
                      setIsMenuOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Tax Rate ({userData.taxRate ?? 5}%)
                  </button>
                  <Link
                    to="/kitchen"
                    onClick={() => setIsMenuOpen(false)}
                    className="block w-full text-left px-4 py-2.5 text-sm font-medium text-[#F9671F] hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Kitchen Display
                  </Link>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-red-300 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5">
        <SlowLoadingNotice show={isSlowLoading} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-white/10 bg-[#1B1C1E] p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                activeTab === 'menu'
                  ? 'bg-[#F9671F] text-[#101010]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                activeTab === 'orders'
                  ? 'bg-[#F9671F] text-[#101010]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Orders
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowModel(true)}
              className="rounded-2xl bg-[#F9671F] px-4 py-2 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              + Add Menu
            </button>
            <button
              type="button"
              onClick={() => setShowModel2(true)}
              className="rounded-2xl border border-white/15 bg-[#1B1C1E] px-3.5 py-2 text-sm font-medium text-zinc-200 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              + Category
            </button>
            <button
              type="button"
              onClick={() => setShowTableModal(true)}
              className="rounded-2xl border border-white/15 bg-[#1B1C1E] px-3.5 py-2 text-sm font-medium text-zinc-200 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Table QRs
            </button>
            <button
              type="button"
              onClick={() => setShowModel1(true)}
              className="rounded-2xl border border-white/15 bg-[#1B1C1E] px-3.5 py-2 text-sm font-medium text-zinc-200 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Get QR
            </button>
            <button
              type="button"
              onClick={() => {
                setTaxError('');
                setShowTaxModal(true);
              }}
              className="rounded-2xl border border-white/15 bg-[#1B1C1E] px-3.5 py-2 text-sm font-medium text-zinc-200 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Tax {userData.taxRate ?? 5}%
            </button>
            <Link
              to="/kitchen"
              className="sm:hidden rounded-2xl border border-[#F9671F]/40 bg-[#F9671F]/15 px-3.5 py-2 text-sm font-semibold text-[#F9671F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Kitchen
            </Link>
          </div>
        </div>

        {activeTab === 'menu' ? (
          <>
            <div className="flex items-center gap-2.5 overflow-x-auto pb-3 border-b border-white/10">
              <FoodCategory
                pic={All}
                name="All"
                minus={false}
                selected={selectedCategory === 'All'}
                onClick={() => setSelectedCategory('All')}
              />
              {userData.category &&
                userData.category.slice().reverse().map((cat, index) => (
                  <FoodCategory
                    key={cat._id || index}
                    pic={cat.categoryImage}
                    name={cat.categoryName}
                    minus={true}
                    id={cat._id}
                    setChange={setChange}
                    selected={selectedCategory === cat.categoryName}
                    onClick={() => setSelectedCategory(cat.categoryName)}
                  />
                ))}
              <FoodCategory
                pic={Plus}
                name="Add"
                minus={false}
                onClick={() => setShowModel2(true)}
              />
            </div>

            <AdminFoodCard
              change={change}
              category={selectedCategory}
              setChange={setChange}
            />
          </>
        ) : (
          <OrdersManager />
        )}
      </main>

      {showModel && (
        <Model onClose={() => setShowModel(false)}>
          <Createmenu setShowModel={setShowModel} setChange={setChange} />
        </Model>
      )}

      {showModel1 && (
        <Model onClose={() => setShowModel1(false)}>
          <Qr_code setShowModel1={setShowModel1} />
        </Model>
      )}

      {showModel2 && (
        <Model onClose={() => setShowModel2(false)}>
          <CreateCategory setShowModel2={setShowModel2} setChange={setChange} />
        </Model>
      )}

      {showTableModal && (
        <Model onClose={() => setShowTableModal(false)} maxWidthClass="max-w-2xl">
          <TableManager setShowTableModal={setShowTableModal} />
        </Model>
      )}

      {showTaxModal && (
        <Model onClose={() => setShowTaxModal(false)}>
          <div className="p-6 text-zinc-100">
            <h2 className="text-xl font-bold text-white mb-1">Shop Tax Rate (%)</h2>
            <p className="text-sm text-zinc-400 mb-4">Applied to new table orders</p>
            <form onSubmit={handleTaxSubmit} className="flex flex-col gap-3">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={taxRateInput}
                onChange={(e) => setTaxRateInput(e.target.value)}
                className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              />
              {taxError && (
                <p
                  role="alert"
                  className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300"
                >
                  {taxError}
                </p>
              )}
              <SlowLoadingNotice show={isSlowLoading} />
              <div className="flex gap-2.5 mt-1">
                <button
                  type="submit"
                  disabled={savingTax}
                  className="flex-1 rounded-2xl bg-[#F9671F] px-4 py-2.5 text-sm font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  {savingTax ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTaxModal(false)}
                  className="flex-1 rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-sm font-semibold text-zinc-200 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </Model>
      )}
    </div>
  );
};

export default AdminComponent;
