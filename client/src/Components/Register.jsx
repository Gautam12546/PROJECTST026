import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../api';
import BackButton from './BackButton';
import SlowLoadingNotice from './SlowLoadingNotice';
import { useSlowLoading } from '../utils/useSlowLoading';

const Register = ({ setShowModel1, onSwitchToLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [number, setNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const isSlow = useSlowLoading(submitting, 5000);

  const handleSaveShop = (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!email.trim() || !password || !shopName.trim() || !number.trim()) {
      const msg = 'Please complete all fields to register your shop.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setErrorMessage('');
    setSuccessMessage('');
    setSubmitting(true);

    api
      .post('/register', {
        email: email.trim(),
        password,
        shopName: shopName.trim(),
        number: number.trim(),
      })
      .then((response) => {
        const message = response.data.message || 'Check your email to verify your account.';
        if (message.toLowerCase().includes('exist')) {
          setErrorMessage(message);
          toast.error(message);
        } else {
          setSuccessMessage(message);
          toast.success(message);
        }
      })
      .catch((error) => {
        const msg = error.response?.data?.message || 'Registration failed. Please try again.';
        setErrorMessage(msg);
        toast.error(msg);
      })
      .finally(() => {
        setSubmitting(false);
      });
  };

  return (
    <div className="p-6 sm:p-8 text-zinc-100">
      <div className="flex items-center gap-3 mb-6">
        <BackButton setShowModel={setShowModel1} destination="" />
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Create Your Shop</h2>
          <p className="text-sm text-zinc-400">Set up your digital menu and table QR codes</p>
        </div>
      </div>

      <form className="flex flex-col gap-3.5" onSubmit={handleSaveShop}>
        <div>
          <label htmlFor="reg-email" className="block text-sm font-medium text-zinc-300 mb-1">
            Email Address
          </label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            placeholder="owner@example.com"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-sm font-medium text-zinc-300 mb-1">
            Password
          </label>
          <input
            id="reg-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Create a password"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="reg-shopname" className="block text-sm font-medium text-zinc-300 mb-1">
            Shop Name
          </label>
          <input
            id="reg-shopname"
            name="shopname"
            type="text"
            placeholder="Your restaurant name"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="reg-number" className="block text-sm font-medium text-zinc-300 mb-1">
            Contact Number
          </label>
          <input
            id="reg-number"
            name="number"
            type="text"
            autoComplete="tel"
            placeholder="Phone number"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
          >
            {errorMessage}
          </p>
        )}

        {successMessage && (
          <p
            role="status"
            className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300"
          >
            {successMessage}
          </p>
        )}

        <SlowLoadingNotice show={isSlow} />

        <button
          type="submit"
          disabled={submitting}
          className="mt-1 w-full rounded-2xl bg-[#F9671F] px-5 py-3 text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1B1C1E]"
        >
          {submitting ? 'Creating shop...' : 'Register'}
        </button>
      </form>

      {onSwitchToLogin && (
        <p className="mt-5 text-center text-sm text-zinc-400">
          Already verified?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="font-semibold text-[#F9671F] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] rounded"
          >
            Log in
          </button>
        </p>
      )}
    </div>
  );
};

export default Register;
