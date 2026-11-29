import React, { useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Hand,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export type AppRoute =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'upload'
  | 'library'
  | 'lecture'
  | 'gesture'
  | 'text-to-sign'
  | 'settings'
  | 'about';

interface LayoutProps {
  route?: AppRoute;
  currentRoute?: AppRoute;
  onNavigate: (route: AppRoute, param?: string) => void;
  pageTitle?: string;
  breadcrumb?: string;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'gesture', label: 'Live ISL Camera', icon: Camera },
  { route: 'text-to-sign', label: 'Text to Hand Sign', icon: Hand },
  { route: 'library', label: 'Lecture Library', icon: BookOpen },
  { route: 'upload', label: 'Upload Lecture', icon: Upload },
  { route: 'settings', label: 'Accessibility Settings', icon: Settings },
  { route: 'about', label: 'About & Impact', icon: Info },
];

export function Layout({
  route: routeProp,
  currentRoute,
  onNavigate,
  pageTitle,
  breadcrumb,
  children,
}: LayoutProps) {
  const route = routeProp ?? currentRoute ?? 'dashboard';
  const resolvedTitle = pageTitle ?? breadcrumb;
  const { user, signOut, settings } = useApp();
  const [collapsed, setCollapsed] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (target: AppRoute) => {
    setMobileOpen(false);
    onNavigate(target);
  };

  return (
    <div className="min-h-screen bg-[#08090C] text-[#F5F5F7] flex flex-col lg:flex-row">
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden lg:flex flex-col shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#101116] border-r border-white/10 transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => handleNav('landing')}
            className="flex items-center gap-2 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#648BFF] rounded-lg p-1"
            aria-label="SignBridge Home"
          >
            {collapsed ? (
              <img
                src={`${import.meta.env.BASE_URL}signbridge-logo.jpg`}
                alt="SignBridge"
                className="w-8 h-8 object-cover object-left rounded-lg shrink-0"
              />
            ) : (
              <img
                src={`${import.meta.env.BASE_URL}signbridge-logo.jpg`}
                alt="SignBridge"
                className="h-8 w-auto object-contain rounded-md"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.06] transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.route || (item.route === 'library' && route === 'lecture');
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all relative ${
                  active
                    ? 'bg-[#648BFF]/15 text-[#F5F5F7] border border-[#648BFF]/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.04] border border-transparent'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                {active && !collapsed && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#648BFF]"
                  />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#648BFF]' : 'text-[#A1A1AA]'
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          {!collapsed && (
            <div className="px-3 py-2 rounded-xl bg-[#15171E] border border-white/10 text-xs">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span>Contrast</span>
                <span className="text-[#F5F5F7] font-medium">
                  {settings.highContrast ? 'High' : 'Dark Studio'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#A1A1AA] mt-1">
                <span>Text Scale</span>
                <span className="text-[#F5F5F7] font-medium capitalize">{settings.textSize}</span>
              </div>
            </div>
          )}

          {user ? (
            <div className={`flex items-center gap-2 ${collapsed ? 'justify-center' : 'px-1'}`}>
              {!collapsed && (
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-[#F5F5F7] truncate">{user.name}</p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">{user.role}</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="p-2 rounded-lg text-[#A1A1AA] hover:text-red-300 hover:bg-red-500/10 transition-colors"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium bg-white/[0.04] hover:bg-white/[0.08] text-[#F5F5F7] border border-white/10 transition-colors ${
                collapsed ? 'justify-center px-2' : ''
              }`}
              title={collapsed ? 'Sign In' : undefined}
            >
              <LogIn className="w-4 h-4 text-[#648BFF] shrink-0" />
              {!collapsed && <span>Sign In</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Header & Drawer */}
      <header className="lg:hidden sticky top-0 z-40 h-14 px-4 flex items-center justify-between bg-[#08090C]/90 backdrop-blur-xl border-b border-white/10">
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="flex items-center gap-2"
          aria-label="SignBridge Home"
        >
          <img
            src={`${import.meta.env.BASE_URL}signbridge-logo.jpg`}
            alt="SignBridge"
            className="h-7 w-auto object-contain rounded-md"
          />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleNav('gesture')}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#648BFF]/15 text-[#9DB5FF] border border-[#648BFF]/30"
          >
            Live ISL
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.06]"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-[#101116] border-r border-white/10 p-4 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="font-display font-semibold text-base text-[#F5F5F7]">
                Navigation
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F7]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNav(item.route)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                      active
                        ? 'bg-[#648BFF]/15 text-[#F5F5F7] border border-[#648BFF]/30'
                        : 'text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[#648BFF]' : 'text-[#A1A1AA]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-white/10">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium bg-red-500/10 text-red-300 border border-red-500/25"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out ({user.name})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNav('auth')}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium sb-btn-primary"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="hidden lg:flex h-16 px-8 items-center justify-between border-b border-white/10 bg-[#08090C]/80 backdrop-blur-md sticky top-0 z-30">
          <div className="flex items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => handleNav('landing')}
              className="text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            >
              SignBridge
            </button>
            <span className="text-white/20">/</span>
            <span className="font-medium text-[#F5F5F7]">
              {resolvedTitle || NAV_ITEMS.find((n) => n.route === route)?.label || 'Workspace'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleNav('text-to-sign')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F7] bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 transition-colors"
            >
              Text to Hand Sign
            </button>
            <button
              type="button"
              onClick={() => handleNav('gesture')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#648BFF]/15 text-[#9DB5FF] hover:bg-[#648BFF]/25 border border-[#648BFF]/30 transition-colors flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" />
              Live ISL Camera
            </button>
          </div>
        </div>

        <main id="main-content" className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
