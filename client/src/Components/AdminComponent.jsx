import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCookies } from 'react-cookie';
import {
  MdCategory,
  MdClose,
  MdKitchen,
  MdLogout,
  MdPercent,
  MdQrCode2,
  MdReceiptLong,
  MdRestaurantMenu,
  MdSearch,
  MdTableBar,
  MdTune,
} from 'react-icons/md';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import All from '../assets/All.jpg';
import { useSlowLoading } from '../utils/useSlowLoading';
import AdminFoodCard from './AdminFoodCard';
import Createmenu from './Createmenu';
import FoodCategory from './FoodCategory';
import ManageCategoriesModal from './ManageCategoriesModal';
import Model from './Model';
import OrdersManager from './OrdersManager';
import Qr_code from './Qr_code';
import SlowLoadingNotice from './SlowLoadingNotice';
import TableManager from './TableManager';

const NAV_ITEMS = [
  { key: 'menu', label: 'Menu', icon: MdRestaurantMenu, type: 'tab' },
  { key: 'orders', label: 'Orders', icon: MdReceiptLong, type: 'tab' },
  { key: 'kitchen', label: 'Kitchen', icon: MdKitchen, type: 'link', to: '/kitchen' },
  { key: 'more', label: 'More', icon: MdTune, type: 'tab' },
];

const AdminComponent = () => {
  const navigate = useNavigate();
  const [change, setChange] = useState(false);
  const [cookies, , removeCookie] = useCookies(['token']);
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [showMenuQrModal, setShowMenuQrModal] = useState(false);
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [showTableModal, setShowTableModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [activeTab, setActiveTab] = useState('menu');
  const [searchQuery, setSearchQuery] = useState('');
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

  const moreActions = [
    {
      key: 'categories',
      title: 'Manage categories',
      subtitle: `${userData.category?.length || 0} categories`,
      icon: MdCategory,
      onClick: () => setShowCategoriesModal(true),
    },
    {
      key: 'tables',
      title: 'Table QRs',
      subtitle: 'Create & download per-table ordering QR codes',
      icon: MdTableBar,
      onClick: () => setShowTableModal(true),
    },
    {
      key: 'menu-qr',
      title: 'Menu QR (view only)',
      subtitle: 'Printable QR for view-only menu browsing',
      icon: MdQrCode2,
      onClick: () => setShowMenuQrModal(true),
    },
    {
      key: 'tax',
      title: 'Tax rate',
      subtitle: `Currently ${userData.taxRate ?? 5}% on new table orders`,
      icon: MdPercent,
      onClick: () => {
        setTaxError('');
        setShowTaxModal(true);
      },
    },
  ];

  const shopDisplayName = userData.shopName || 'Owner Dashboard';

  return (
    <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen border-r border-white/10 bg-[#1B1C1E] p-4">
        <div className="flex items-center gap-3 px-2 py-2 mb-6 min-w-0">
          <Link
            to="/"
            aria-label="Restro Home"
            className="h-9 w-9 rounded-xl bg-[#F9671F] text-[#101010] inline-flex items-center justify-center font-extrabold text-base shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            R
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold text-white truncate">{shopDisplayName}</h1>
            <p className="text-xs text-zinc-400 truncate">Dashboard</p>
          </div>
        </div>

        <nav aria-label="Dashboard navigation" className="flex flex-col gap-1.5 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.type === 'tab' && activeTab === item.key;

            if (item.type === 'link') {
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className="min-h-[44px] flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-white/5 hover:text-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  <Icon className="text-xl text-[#F9671F] shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`min-h-[44px] flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                  isActive
                    ? 'bg-[#F9671F] text-[#101010]'
                    : 'text-zinc-200 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon
                  className={`text-xl shrink-0 ${
                    isActive ? 'text-[#101010]' : 'text-zinc-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Compact Header */}
      <header className="md:hidden sticky top-0 z-30 border-b border-white/10 bg-[#101010]/90 backdrop-blur-md">
        <div className="px-4 h-14 flex items-center gap-3 min-w-0">
          <Link
            to="/"
            aria-label="Restro Home"
            className="h-8 w-8 rounded-xl bg-[#F9671F] text-[#101010] inline-flex items-center justify-center font-extrabold text-sm shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            R
          </Link>
          <h1 className="text-base font-bold text-white truncate min-w-0 flex-1">
            {shopDisplayName}
          </h1>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-28 md:pb-10 flex flex-col gap-5">
        <SlowLoadingNotice show={isSlowLoading} />

        {activeTab === 'menu' && (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl sm:text-2xl font-bold text-white truncate">Menu</h2>
                <p className="text-xs sm:text-sm text-zinc-400">
                  Manage dishes, prices, and stock availability
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddItemModal(true)}
                className="shrink-0 min-h-[44px] rounded-2xl bg-[#F9671F] px-4 sm:px-5 py-2.5 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              >
                Add item
              </button>
            </div>

            <div className="relative">
              <MdSearch
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xl text-zinc-400 pointer-events-none"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes..."
                aria-label="Search dishes"
                className="w-full min-h-[44px] rounded-2xl border border-white/15 bg-[#1B1C1E] pl-10 pr-11 py-2.5 text-sm sm:text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  <MdClose className="text-lg" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/10">
              <FoodCategory
                pic={All}
                name="All"
                selected={selectedCategory === 'All'}
                onClick={() => setSelectedCategory('All')}
              />
              {userData.category &&
                userData.category.slice().reverse().map((cat, index) => (
                  <FoodCategory
                    key={cat._id || index}
                    pic={cat.categoryImage}
                    name={cat.categoryName}
                    selected={selectedCategory === cat.categoryName}
                    onClick={() => setSelectedCategory(cat.categoryName)}
                  />
                ))}
            </div>

            <AdminFoodCard
              change={change}
              category={selectedCategory}
              searchQuery={searchQuery}
              setChange={setChange}
              onAddItem={() => setShowAddItemModal(true)}
              onClearFilters={() => {
                setSearchQuery('');
                setSelectedCategory('All');
              }}
            />
          </>
        )}

        {activeTab === 'orders' && (
          <>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">Orders</h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Track incoming table orders and update status
              </p>
            </div>
            <OrdersManager />
          </>
        )}

        {activeTab === 'more' && (
          <section className="flex flex-col gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">More</h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Categories, QR codes, tax settings, and account
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              {moreActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.key}
                    type="button"
                    onClick={action.onClick}
                    className="w-full min-h-[56px] rounded-2xl border border-white/10 bg-[#1B1C1E] px-4 py-3 flex items-center gap-3.5 text-left hover:border-white/25 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    <span className="h-10 w-10 rounded-xl bg-[#101010] border border-white/10 inline-flex items-center justify-center text-[#F9671F] shrink-0">
                      <Icon className="text-xl" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm sm:text-base font-semibold text-white truncate">
                        {action.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">{action.subtitle}</p>
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[56px] rounded-2xl border border-red-500/25 bg-[#1B1C1E] px-4 py-3 flex items-center gap-3.5 text-left hover:border-red-400/50 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              >
                <span className="h-10 w-10 rounded-xl bg-red-500/10 border border-red-500/25 inline-flex items-center justify-center text-red-300 shrink-0">
                  <MdLogout className="text-xl" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm sm:text-base font-semibold text-red-300">Logout</p>
                  <p className="text-xs text-zinc-400">Sign out of your owner session</p>
                </div>
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Mobile Fixed Bottom Tabs */}
      <nav
        aria-label="Dashboard tabs"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#1B1C1E]/95 backdrop-blur-md"
      >
        <div className="grid grid-cols-4 px-2 py-1.5 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.type === 'tab' && activeTab === item.key;

            if (item.type === 'link') {
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-zinc-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  <Icon className="text-xl text-[#F9671F]" />
                  <span className="text-[11px] font-semibold">{item.label}</span>
                </Link>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                  isActive
                    ? 'bg-[#F9671F] text-[#101010]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Icon className="text-xl" />
                <span className="text-[11px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {showAddItemModal && (
        <Model onClose={() => setShowAddItemModal(false)}>
          <Createmenu setShowModel={setShowAddItemModal} setChange={setChange} />
        </Model>
      )}

      {showMenuQrModal && (
        <Model onClose={() => setShowMenuQrModal(false)}>
          <Qr_code setShowModel1={setShowMenuQrModal} />
        </Model>
      )}

      {showCategoriesModal && (
        <Model onClose={() => setShowCategoriesModal(false)}>
          <ManageCategoriesModal
            categories={userData.category || []}
            setShowCategoriesModal={setShowCategoriesModal}
            setChange={setChange}
          />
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
                className="w-full min-h-[44px] rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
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
                  className="flex-1 min-h-[44px] rounded-2xl bg-[#F9671F] px-4 py-2.5 text-sm font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                >
                  {savingTax ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTaxModal(false)}
                  className="flex-1 min-h-[44px] rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-sm font-semibold text-zinc-200 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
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
