import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { NotificationProvider } from './contexts/NotificationContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';
import ProtectedRoute from './components/ProtectedRoute';
import './App.css';

const INSTALL_PROMPT_DISMISSED_KEY = 'pwa_install_prompt_dismissed_at';
const INSTALL_PROMPT_INSTALLED_KEY = 'pwa_install_prompt_installed';
const VISIT_COUNT_KEY = 'pwa_visit_count';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const InstallPrompt: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(INSTALL_PROMPT_INSTALLED_KEY) === 'true') {
      return;
    }

    const visitCount = parseInt(localStorage.getItem(VISIT_COUNT_KEY) || '0', 10) + 1;
    localStorage.setItem(VISIT_COUNT_KEY, String(visitCount));

    const dismissedAt = localStorage.getItem(INSTALL_PROMPT_DISMISSED_KEY);
    const canShowAfterDismiss =
      !dismissedAt || Date.now() - parseInt(dismissedAt, 10) >= DISMISS_DURATION_MS;

    if (visitCount >= 2 && canShowAfterDismiss) {
      setVisible(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      localStorage.setItem(INSTALL_PROMPT_INSTALLED_KEY, 'true');
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    localStorage.setItem(INSTALL_PROMPT_DISMISSED_KEY, String(Date.now()));
    setVisible(false);
    setShowInstructions(false);
  };

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        localStorage.setItem(INSTALL_PROMPT_INSTALLED_KEY, 'true');
        setVisible(false);
      }
      setDeferredPrompt(null);
    } else {
      setShowInstructions(true);
    }
  };

  if (!visible) {
    return null;
  }

  return (
    <div className="install-prompt" role="dialog" aria-label="Install app prompt">
      <div className="install-prompt-content">
        <p>Install this app to your home screen for quick access.</p>
        {showInstructions ? (
          <div className="install-instructions">
            <p><strong>Chrome / Android:</strong> Tap the menu (⋮) and select "Add to Home screen".</p>
            <p><strong>Safari / iOS:</strong> Tap the Share icon and select "Add to Home Screen".</p>
            <p><strong>Desktop Chrome:</strong> Click the install icon in the address bar or menu.</p>
          </div>
        ) : null}
        <div className="install-prompt-actions">
          <button type="button" onClick={handleInstall}>
            {deferredPrompt ? 'Install' : 'How to install'}
          </button>
          <button type="button" onClick={handleDismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <NotificationProvider>
          <Router>
            <div className="app">
              <Navbar />
              <main className="main-content">
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <Settings />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </main>
              <Footer />
              <InstallPrompt />
            </div>
          </Router>
        </NotificationProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
