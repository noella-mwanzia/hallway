'use client';

import { useEffect, useState } from 'react';

/** Light / dark / system. Remembered in localStorage. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  useEffect(() => {
    const saved = localStorage.getItem('hallway-theme');
    if (saved === 'light' || saved === 'dark') setTheme(saved);
  }, []);
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('hallway-theme', theme);
  }, [theme]);
  return (
    <label className="theme-toggle">
      <select
        aria-label="Theme"
        value={theme}
        onChange={(e) => setTheme(e.target.value as typeof theme)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
