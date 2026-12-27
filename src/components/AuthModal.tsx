import { type FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { PublicUser } from '../shared/cricket.ts';

type AuthMode = 'login' | 'signup' | 'claim';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  canClaimAdmin: boolean;
  onAuthenticated: (token: string, user: PublicUser) => void;
  initialMode?: AuthMode;
}

export function AuthModal({
  open,
  onClose,
  canClaimAdmin,
  onAuthenticated,
  initialMode = 'login',
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint =
        mode === 'signup'
          ? '/api/auth/signup'
          : mode === 'claim'
            ? '/api/auth/admin-claim'
            : '/api/auth/login';

      const payload =
        mode === 'login' ? { email, password } : { email, password, name };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { token?: string; user?: PublicUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Authentication failed. Please check your details.');
        return;
      }
      onAuthenticated(data.token, data.user);
      setPassword('');
      onClose();
    } catch {
      setError('Could not reach the server. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#E2E8E4]">
        <div className="w-10 h-1.5 bg-[#D4DDD8] rounded-full mx-auto mb-4 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="text-xl font-semibold text-[#0F1B16]">
              {mode === 'login'
                ? 'Sign in to Krikbuzz Live'
                : mode === 'signup'
                  ? 'Create fan account'
                  : 'Claim first-run admin account'}
            </h2>
            <p className="mt-1 text-sm text-[#4E6158]">
              {mode === 'claim'
                ? 'One-time setup while ADMIN_EMAIL and ADMIN_PASSWORD are unset.'
                : 'Predict overs, climb the leaderboard, and join live match chat.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#4E6158] hover:bg-[#F6F8F7] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 flex items-center gap-1 p-1 bg-[#F1F4F2] rounded-lg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => { setMode('login'); setError(null); }}
            className={`flex-1 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-white text-[#0F1B16] shadow-xs' : 'text-[#4E6158] hover:text-[#0F1B16]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => { setMode('signup'); setError(null); }}
            className={`flex-1 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'signup' ? 'bg-white text-[#0F1B16] shadow-xs' : 'text-[#4E6158] hover:text-[#0F1B16]'
            }`}
          >
            Sign Up
          </button>
          {canClaimAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'claim'}
              onClick={() => { setMode('claim'); setError(null); }}
              className={`flex-1 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'claim' ? 'bg-white text-[#0F1B16] shadow-xs' : 'text-[#4E6158] hover:text-[#0F1B16]'
              }`}
            >
              Admin Setup
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {mode !== 'login' && (
            <div>
              <label htmlFor="auth-name" className="block text-sm font-medium text-[#0F1B16]">
                Display name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'claim' ? 'Match Admin' : 'Priya Sharma'}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D4DDD8] bg-white px-3.5 text-sm text-[#0F1B16] placeholder:text-[#7B8C84] focus:border-[#0B6B46] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-[#0F1B16]">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D4DDD8] bg-white px-3.5 text-sm text-[#0F1B16] placeholder:text-[#7B8C84] focus:border-[#0B6B46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-[#0F1B16]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D4DDD8] bg-white px-3.5 text-sm text-[#0F1B16] placeholder:text-[#7B8C84] focus:border-[#0B6B46] focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-[#FDF2F2] border border-[#F5C6C8] px-3.5 py-2.5 text-sm text-[#9B1C22]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-lg bg-[#0B6B46] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#09593a] disabled:opacity-60 transition-colors"
          >
            {loading
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                  ? 'Create Fan Account'
                  : 'Create Admin Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
