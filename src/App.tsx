import React, { useCallback, useEffect, useState } from 'react';
import { AppProvider } from './context/AppContext';
import { Layout, type AppRoute } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { UploadPage } from './pages/UploadPage';
import { LibraryPage } from './pages/LibraryPage';
import { LectureWorkspacePage } from './pages/LectureWorkspacePage';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage } from './pages/AboutPage';
import { GestureRecognitionPage } from './pages/GestureRecognitionPage';
import { TextToSignPage } from './pages/TextToSignPage';

interface RouteState {
  route: AppRoute;
  lectureId: string | null;
}

const BASE_PREFIX = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function stripBase(pathname: string): string {
  if (BASE_PREFIX && BASE_PREFIX !== '/' && pathname.startsWith(BASE_PREFIX)) {
    const stripped = pathname.slice(BASE_PREFIX.length);
    return stripped.startsWith('/') ? stripped : `/${stripped}`;
  }
  return pathname;
}

function withBase(appPath: string): string {
  if (!BASE_PREFIX || BASE_PREFIX === '/') return appPath;
  return `${BASE_PREFIX}${appPath === '/' ? '/' : appPath}`;
}

function parseLocation(): RouteState {
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    return { route: 'dashboard', lectureId: null };
  }

  const pathname = stripBase(window.location.pathname).replace(/\/+$/, '') || '/';
  if (pathname === '/') return { route: 'landing', lectureId: null };
  if (pathname === '/auth') return { route: 'auth', lectureId: null };
  if (pathname === '/dashboard') return { route: 'dashboard', lectureId: null };
  if (pathname === '/upload') return { route: 'upload', lectureId: null };
  if (pathname === '/library') return { route: 'library', lectureId: null };
  if (pathname === '/gesture') return { route: 'gesture', lectureId: null };
  if (pathname === '/text-to-sign') return { route: 'text-to-sign', lectureId: null };
  if (pathname === '/settings') return { route: 'settings', lectureId: null };
  if (pathname === '/about') return { route: 'about', lectureId: null };
  if (pathname.startsWith('/lecture/')) {
    const id = decodeURIComponent(pathname.slice('/lecture/'.length));
    if (id) return { route: 'lecture', lectureId: id };
  }
  return { route: 'landing', lectureId: null };
}

function routeToPath(route: AppRoute, lectureId?: string): string {
  switch (route) {
    case 'landing':
      return withBase('/');
    case 'auth':
      return withBase('/auth');
    case 'dashboard':
      return withBase('/dashboard');
    case 'upload':
      return withBase('/upload');
    case 'library':
      return withBase('/library');
    case 'gesture':
      return withBase('/gesture');
    case 'text-to-sign':
      return withBase('/text-to-sign');
    case 'settings':
      return withBase('/settings');
    case 'about':
      return withBase('/about');
    case 'lecture':
      return withBase(lectureId ? `/lecture/${encodeURIComponent(lectureId)}` : '/library');
  }
}

const BREADCRUMBS: Record<AppRoute, string> = {
  landing: 'Home',
  auth: 'Account & Profile',
  dashboard: 'Dashboard',
  upload: 'Upload Lecture',
  library: 'Lecture Library',
  gesture: 'Live ISL Hand Gesture Recognition',
  'text-to-sign': 'Text to Hand Sign Language',
  lecture: 'Lecture Accessibility Workspace',
  settings: 'Accessibility Settings',
  about: 'About & Impact',
};

function AppRouter() {
  const [state, setState] = useState<RouteState>(parseLocation);

  const navigate = useCallback((route: AppRoute, lectureId?: string) => {
    const targetPath = routeToPath(route, lectureId);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setState({
      route: route === 'lecture' && !lectureId ? 'library' : route,
      lectureId: lectureId ?? null,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setState(parseLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (state.route === 'landing') {
    return <LandingPage onNavigate={navigate} />;
  }

  return (
    <Layout
      currentRoute={state.route}
      breadcrumb={BREADCRUMBS[state.route]}
      onNavigate={navigate}
    >
      {state.route === 'auth' && <AuthPage onNavigate={navigate} />}
      {state.route === 'dashboard' && <DashboardPage onNavigate={navigate} />}
      {state.route === 'upload' && <UploadPage onNavigate={navigate} />}
      {state.route === 'library' && <LibraryPage onNavigate={navigate} />}
      {state.route === 'gesture' && <GestureRecognitionPage />}
      {state.route === 'text-to-sign' && <TextToSignPage />}
      {state.route === 'lecture' && state.lectureId && (
        <LectureWorkspacePage lectureId={state.lectureId} onNavigate={navigate} />
      )}
      {state.route === 'settings' && <SettingsPage />}
      {state.route === 'about' && <AboutPage onNavigate={navigate} />}
    </Layout>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
