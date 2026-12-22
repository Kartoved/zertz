import type { ComponentType } from 'react';
import type { Language } from '../store/uiStore';

export interface Theme {
  id: string;
  name: Record<Language, string>;
  // Annual local dates, inclusive. A season may span New Year's Day.
  season?: { from: string; to: string };
  logo?: string;
  darkLogo?: string;
  LobbyArt?: ComponentType;
  Effects?: ComponentType;
}

export const classic: Theme = {
  id: 'classic',
  name: { ru: 'Классическое', en: 'Classic', eo: 'Klasika' },
};

// A theme module imports its own scoped CSS. Keep heavy effects lazy.
export const themes = [
  classic,
  ...Object.values(import.meta.glob<Theme>('./*/theme.ts', { eager: true, import: 'default' })),
];

export function resolveTheme(choice: string, date: Date, available = themes): Theme {
  if (choice !== 'auto') return available.find(t => t.id === choice) ?? classic;
  const day = [date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  return available.find(({ season }) => {
    if (!season) return false;
    const { from, to } = season;
    return from <= to ? from <= day && day <= to : day >= from || day <= to;
  }) ?? classic;
}
