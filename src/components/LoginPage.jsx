import React, { useState } from 'react';
import { Building2, Mail, Lock, ArrowRight, CheckCircle2, ShieldCheck, Sun, Moon } from 'lucide-react';
import {
  normalizeAllowedDomains,
  isEmailAllowedByCompanyDomains,
  isPersonalEmailDomain
} from '../services/googleSheetsApi';

export default function LoginPage({ onLogin, users, roles, sheetConfig, branding = {}, theme = 'light', onToggleTheme }) {
  const [email, setEmail] = useState('admin@mircommerce.com');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState('');

  const allowedDomains = normalizeAllowedDomains(sheetConfig?.allowedDomains || ['mir-mosaic.com']);
  const enforceWhitelist = sheetConfig?.enforceDomainWhitelist !== false;

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    const normalizedEmail = email.trim().toLowerCase();

    if (enforceWhitelist && isPersonalEmailDomain(normalizedEmail)) {
      setError('Personal email domains (e.g. @gmail.com) are blocked. Please sign in with your company domain email.');
      return;
    }

    const user = users.find(u => u.email.toLowerCase() === normalizedEmail);
    const hasCompanyAdmin = users.some(
      u => u.role === 'admin' && isEmailAllowedByCompanyDomains(u.email, allowedDomains)
    );
    const isBootstrapAdmin = normalizedEmail === 'admin@mircommerce.com' && !hasCompanyAdmin;

    if (enforceWhitelist && !isBootstrapAdmin && !isEmailAllowedByCompanyDomains(normalizedEmail, allowedDomains)) {
      setError(
        `Access restricted to authorized company domains: ${allowedDomains.map(d => `@${d}`).join(', ')}.`
      );
      return;
    }

    if (user) {
      const expectedPassword = user.password || 'password123';
      if (password !== expectedPassword) {
        setError('Incorrect password for this account. Please check your password or ask your Admin.');
        return;
      }
      onLogin(user);
    } else {
      setError('User email not registered in Team Permissions yet. Ask your Admin to add your company email or choose a profile below.');
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-slate-50 font-sans text-slate-900">
      {/* Left Clean Panel */}
      <div className="hidden lg:flex w-5/12 flex-col justify-between bg-slate-900 p-12 text-white">
        <div className="flex items-center gap-3">
          {branding?.companyLogo ? (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-700 bg-white p-1.5">
              <img
                src={branding.companyLogo}
                alt={branding.companyName || 'Company Logo'}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Building2 className="h-5 w-5" />
            </div>
          )}
          <div>
            <div className="text-base font-bold tracking-tight">{branding?.companyName || 'MIR Revenue Operations'}</div>
            <div className="text-xs text-slate-400">{branding?.companySubtitle || 'E-Commerce & Cloud SQL ERP'}</div>
          </div>
        </div>

        <div className="space-y-5 max-w-md">
          <h1 className="text-3xl font-bold tracking-tight leading-snug">
            Modular order-to-margin operations across 13+ US portals.
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Built step-by-step with your exact workflows: SKU Master validation, Order Booking variance flags, Fulfillment, Tracking, Returns, Claims, Reconciliation, and Google Sheets sync.
          </p>

          <div className="space-y-2.5 pt-2 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>SKU Master price & status variance detection</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Admin CRUD checkboxes per module & user</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Enterprise Service Account Google Sheet sync (no personal Gmail)</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-indigo-400 shrink-0" />
              <span>Authorized domains: {allowedDomains.map(d => `@${d}`).join(' • ')}</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500">
          Phase 1 Active • SKU Master & Order Booking
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="relative flex w-full lg:w-7/12 flex-col justify-center px-6 py-12 sm:px-16">
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="absolute right-6 top-6 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-indigo-600" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        )}
        <div className="mx-auto w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-xs">
          {branding?.companyLogo && (
            <div className="mb-4 flex items-center gap-2.5 lg:hidden">
              <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
                <img src={branding.companyLogo} alt="Company Logo" className="h-full w-full object-contain" />
              </div>
              <span className="text-sm font-bold text-slate-900">{branding.companyName || 'MIR Operations'}</span>
            </div>
          )}
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Sign in to workspace</h2>
            <p className="mt-1 text-xs text-slate-500">
              Enter your company email or select a team role below to preview permissions.
            </p>
            <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              <span>Allowed domains: {allowedDomains.map(d => `@${d}`).join(', ')}</span>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
            >
              <span>Sign In</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              Quick Role Access (Testing)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onLogin(u)}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors"
                >
                  <img src={u.avatar} alt={u.name} className="h-7 w-7 rounded-full object-cover" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 truncate">{u.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">{roles[u.role]?.name || u.role}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
