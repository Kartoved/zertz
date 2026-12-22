import { useI18n } from '../i18n';
import { useUIStore } from '../store/uiStore';
import { themes } from './registry';
import { useTheme } from './ThemeProvider';

export function ThemeSettings() {
  const { t, language } = useI18n();
  const { themeChoice, setThemeChoice, themeEffects, toggleThemeEffects } = useUIStore();
  const current = useTheme();
  return (
    <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-200">
      <label className="block font-medium">
        {t.appearance}
        <select value={themeChoice} onChange={e => setThemeChoice(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 px-2 py-2 font-normal">
          <option value="auto">{t.themeAuto}</option>
          {themes.map(theme => <option key={theme.id} value={theme.id}>{theme.name[language]}</option>)}
        </select>
      </label>
      {themeChoice === 'auto' && (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t.themeCurrent} {current.name[language]}</p>
      )}
      <label className="mt-3 flex items-center justify-between gap-2 cursor-pointer">
        {t.themeEffects}
        <input type="checkbox" checked={themeEffects} onChange={toggleThemeEffects} className="w-4 h-4 accent-indigo-600" />
      </label>
    </div>
  );
}
