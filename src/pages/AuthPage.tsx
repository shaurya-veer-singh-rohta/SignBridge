import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Info, LogOut, User as UserIcon } from 'lucide-react';
import { api, getAuthToken } from '../api/client';
import { useApp } from '../context/AppContext';
import type { AppRoute } from '../components/Layout';
import type { User } from '../types';

interface AuthPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function AuthPage({ onNavigate }: AuthPageProps) {
  const { user, setSession, signOut, announce } = useApp();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<User['role']>(user?.role ?? 'student');
  const [institution, setInstitution] = useState(user?.institution ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        const res = await api.signUp({ name, email, password, role, institution });
        setSession(res.user, res.token);
        announce(`Signed up and signed in as ${res.user.name}.`);
        onNavigate('dashboard');
      } else {
        const res = await api.signIn({ email, password });
        setSession(res.user, res.token);
        announce(`Signed in as ${res.user.name}.`);
        onNavigate('dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await api.updateProfile({ name: name || user?.name || '', role, institution });
      setSession(res.user, getAuthToken());
      setSuccessMsg('Profile updated in local SQLite database.');
      announce('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
          {user ? 'User Profile & Account' : 'Sign In to SignBridge'}
        </h1>
        <p className="text-sm sb-text-secondary">
          Manage your educator or student profile for uploading lectures and saving classroom notes.
        </p>
      </div>

      {/* Honest Local Development Auth Disclosure */}
      <div
        className="p-4 rounded-xl border sb-border text-xs leading-relaxed flex items-start gap-3"
        style={{ backgroundColor: 'var(--sb-accent-soft)' }}
      >
        <Info className="w-4 h-4 text-[#648BFF] shrink-0 mt-0.5" aria-hidden />
        <div className="space-y-1">
          <p className="font-semibold text-[#F5F5F7]">
            Local Development Authentication Mode
          </p>
          <p className="text-[#A1A1AA]">
            Accounts are stored locally in SQLite with server-side salted scrypt password hashing
            and in-memory Bearer session tokens. This local mode is built for classroom prototypes
            and hackathon evaluation—connect an external identity provider (e.g. OIDC / Firebase
            Auth) before institutional production deployment.
          </p>
        </div>
      </div>

      {user ? (
        <div className="sb-surface border sb-border rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b sb-border">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-[#648BFF]/20 text-[#9DB5FF] flex items-center justify-center font-display font-bold">
                <UserIcon className="w-5 h-5" aria-hidden />
              </div>
              <div>
                <h2 className="font-display font-semibold text-lg">{user.name}</h2>
                <p className="text-xs sb-text-muted">
                  {user.email} · {user.role.replace('_', ' ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="px-4 py-2 rounded-lg border border-red-500/30 text-red-300 text-sm font-semibold hover:bg-red-500/15 inline-flex items-center gap-2 min-h-10"
            >
              <LogOut className="w-4 h-4" aria-hidden />
              Sign Out
            </button>
          </div>

          <form onSubmit={handleProfileSave} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="profile-name" className="block text-sm font-medium">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name || user.name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="profile-role" className="block text-sm font-medium">
                  Classroom Role
                </label>
                <select
                  id="profile-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as User['role'])}
                  className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                >
                  <option value="student">Student</option>
                  <option value="educator">Educator / Instructor</option>
                  <option value="accessibility_coordinator">Accessibility Coordinator</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-institution" className="block text-sm font-medium">
                  School or Institution
                </label>
                <input
                  id="profile-institution"
                  type="text"
                  maxLength={120}
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Optional institution name"
                  className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div role="status" className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="sb-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50 min-h-11"
              >
                {submitting ? 'Saving...' : 'Save Profile Changes'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="px-4 py-2.5 rounded-lg border sb-border text-sm font-medium hover:bg-white/[0.06] min-h-11"
              >
                Return to Dashboard
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="sb-surface border sb-border rounded-xl p-6 space-y-5">
          {/* Segmented Mode Switch */}
          <div className="flex items-center gap-1 p-1 rounded-lg sb-surface-muted border sb-border">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors min-h-10 ${
                mode === 'signin'
                  ? 'sb-surface shadow-sm text-[#F5F5F7]'
                  : 'sb-text-secondary hover:text-[#F5F5F7]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors min-h-10 ${
                mode === 'signup'
                  ? 'sb-surface shadow-sm text-[#F5F5F7]'
                  : 'sb-text-secondary hover:text-[#F5F5F7]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-sm font-medium">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Ananya Sharma"
                    className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="auth-role" className="block text-sm font-medium">
                      Role
                    </label>
                    <select
                      id="auth-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as User['role'])}
                      className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                    >
                      <option value="student">Student</option>
                      <option value="educator">Educator / Instructor</option>
                      <option value="accessibility_coordinator">Accessibility Coordinator</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="auth-institution" className="block text-sm font-medium">
                      Institution (Optional)
                    </label>
                    <input
                      id="auth-institution"
                      type="text"
                      maxLength={120}
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      placeholder="University or school name"
                      className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-sm font-medium">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@school.edu"
                className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-sm font-medium">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 rounded-lg border sb-border sb-surface text-sm min-h-11"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="sb-btn-primary px-6 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50 min-h-11"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Create Local Account'
                    : 'Sign In'}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-sm font-medium text-[#9DB5FF] hover:underline"
              >
                Continue to Workspace Without Signing In
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
