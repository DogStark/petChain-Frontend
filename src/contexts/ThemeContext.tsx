'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'high-contrast';

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light');

  useEffect(() => {
    // Read from localStorage first, then fall back to system preference
    const stored = localStorage.getItem('petchain-theme') as Theme | null;
    if (stored && ['light', 'dark', 'high-contrast'].includes(stored)) {
      applyTheme(stored);
      setThemeState(stored);
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const prefersHighContrast = window.matchMedia('(prefers-contrast: more)').matches;
      const systemTheme: Theme = prefersHighContrast
        ? 'high-contrast'
        : prefersDark
          ? 'dark'
          : 'light';
      applyTheme(systemTheme);
      setThemeState(systemTheme);
    }
  }, []);

  useEffect(() => {
    // Listen for system preference changes (only if user hasn't overridden)
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      const stored = localStorage.getItem('petchain-theme');
      if (!stored) {
        const newTheme: Theme = e.matches ? 'dark' : 'light';
        applyTheme(newTheme);
        setThemeState(newTheme);
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const applyTheme = (t: Theme) => {
    document.documentElement.setAttribute('data-theme', t);
  };

  const setTheme = (t: Theme) => {
    localStorage.setItem('petchain-theme', t);
    applyTheme(t);
    setThemeState(t);
  };

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}

/** Recharts-ready colours for chart chrome (grid, axes, tooltips). Series colours stay fixed. */
export interface ChartThemeColors {
  grid: string;
  axis: string;
  tooltipBackground: string;
  tooltipText: string;
  tooltipShadow: string;
  cursor: string;
}

export const CHART_THEME_COLORS: Record<Theme, ChartThemeColors> = {
  light: {
    grid: '#f0f0f0',
    axis: '#9ca3af',
    tooltipBackground: '#ffffff',
    tooltipText: '#111827',
    tooltipShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
    cursor: 'rgba(0, 0, 0, 0.05)',
  },
  dark: {
    grid: '#334155',
    axis: '#94a3b8',
    tooltipBackground: '#1e293b',
    tooltipText: '#f1f5f9',
    tooltipShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.5)',
    cursor: 'rgba(255, 255, 255, 0.06)',
  },
  'high-contrast': {
    grid: '#444444',
    axis: '#ffffff',
    tooltipBackground: '#000000',
    tooltipText: '#ffffff',
    tooltipShadow: 'none',
    cursor: 'rgba(255, 255, 255, 0.15)',
  },
};

/** Returns theme-aware chart colours. Falls back to light outside a ThemeProvider. */
export function useChartTheme(): ChartThemeColors {
  const ctx = useContext(ThemeContext);
  return CHART_THEME_COLORS[ctx?.theme ?? 'light'];
}
