import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useUIStore } from '../store/uiStore';
import { classic, resolveTheme } from './registry';

const ThemeContext = createContext(classic);
export const useTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const choice = useUIStore(s => s.themeChoice);
  const effects = useUIStore(s => s.themeEffects);
  const [today, setToday] = useState(() => new Date());
  const [reduceMotion, setReduceMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    let timer: number;
    function refresh() {
      const now = new Date();
      setToday(now);
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, tomorrow.getTime() - now.getTime());
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduceMotion(motion.matches);
    refresh();
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const theme = resolveTheme(choice, today);
  const animate = effects && !reduceMotion;
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset.theme = theme.id;
    dataset.themeEffects = animate ? 'on' : 'off';
    return () => {
      delete dataset.theme;
      delete dataset.themeEffects;
    };
  }, [theme, animate]);

  const Effects = theme.Effects;
  return (
    <ThemeContext.Provider value={theme}>
      {children}
      {animate && Effects && (
        <div aria-hidden="true" className="theme-effects fixed inset-0 overflow-hidden z-20 pointer-events-none">
          <Suspense fallback={null}><Effects /></Suspense>
        </div>
      )}
    </ThemeContext.Provider>
  );
}
