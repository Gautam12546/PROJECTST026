import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { api } from './api';
import Auth from './Components/Auth';

const Home = lazy(() => import('./Components/home/Home'));
const Belowbx = lazy(() => import('./Components/Belowbx'));
const OrderConfirmation = lazy(() => import('./Components/OrderConfirmation'));
const AdminComponent = lazy(() => import('./Components/AdminComponent'));
const KitchenDisplay = lazy(() => import('./Components/KitchenDisplay'));

let hasPingedHealth = false;

function RouteFallback() {
  return (
    <div className="min-h-screen bg-[#101010] text-zinc-300 flex items-center justify-center p-6">
      <p className="text-sm font-medium">Loading...</p>
    </div>
  );
}

function App() {
  useEffect(() => {
    if (hasPingedHealth) return;
    hasPingedHealth = true;
    api.get('/health').catch(() => {});
  }, []);

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/home/:id" element={<Belowbx />} />
          <Route path="/t/:token" element={<Belowbx />} />
          <Route path="/order/:orderToken" element={<OrderConfirmation />} />
          <Route path="/admin" element={<Auth><AdminComponent /></Auth>} />
          <Route path="/kitchen" element={<Auth><KitchenDisplay /></Auth>} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
