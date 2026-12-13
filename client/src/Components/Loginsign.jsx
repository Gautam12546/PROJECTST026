import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api } from '../api';
import BackButton from './BackButton';
import SlowLoadingNotice from './SlowLoadingNotice';
import { useSlowLoading } from '../utils/useSlowLoading';

const Loginsign = ({ setShowModel, onSwitchToRegister }) => {
  const [, setCookie] = useCookies(['token']);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const isSlow = useSlowLoading(submitting, 5000);
  const navigate = useNavigate();

  const handleLogin = (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!email.trim() || !password) {
      const msg = 'Please enter your email and password.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setErrorMessage('');
    setSubmitting(true);

    api
      .post('/login', { email: email.trim(), password })
      .then((response) => {
        const token = response.data.token;
        if (token) {
          setCookie('token', token, { path: '/' });
          toast.success(response.data.message);
          setShowModel?.(false);
          navigate('/admin');
        } else {
          const msg = response.data.message || 'Invalid login credentials.';
          setErrorMessage(msg);
          toast.error(msg);
        }
      })
      .catch((error) => {
        const msg = error.response?.data?.message || 'Unable to sign in. Please try again.';
        setErrorMessage(msg);
        toast.error(msg);
      })
      .finally(() => {
        setSubmitting(false);
      });
  };

  return (
    <div className="p-6 sm:p-8 text-zinc-100">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <BackButton setShowModel={setShowModel} destination="" />
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">Owner Login</h2>
            <p className="text-sm text-zinc-400">Access your menu, tables, and kitchen display</p>
          </div>
        </div>
      </div>

      <form className="flex flex-col gap-4" onSubmit={handleLogin}>
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium text-zinc-300 mb-1.5">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="owner@example.com"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-3 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            onChange={(e) => setEmail(e.target.value)}
            value={email}
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-sm font-medium text-zinc-300 mb-1.5">
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            className="w-full rounded-2xl border border-white/15 bg-[#101010] px-4 py-3 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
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

        <SlowLoadingNotice show={isSlow} />

        <button
          type="submit"
          disabled={submitting}
          className="mt-1 w-full rounded-2xl bg-[#F9671F] px-5 py-3 text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1B1C1E]"
        >
          {submitting ? 'Signing in...' : 'Log In'}
        </button>
      </form>

      {onSwitchToRegister && (
        <p className="mt-5 text-center text-sm text-zinc-400">
          New restaurant?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="font-semibold text-[#F9671F] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] rounded"
          >
            Create your shop
          </button>
        </p>
      )}
    </div>
  );
};

export default Loginsign;
