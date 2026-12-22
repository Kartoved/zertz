import { lazy } from 'react';
import type { Theme } from '../registry';
import logo from './logo.svg';
import './styles.css';

export default {
  id: 'new-year',
  name: { ru: 'Новый год', en: 'New Year', eo: 'Novjaro' },
  season: { from: '12-15', to: '01-14' },
  logo,
  LobbyArt: lazy(() => import('./Landscape')),
  Effects: lazy(() => import('./Snow')),
} satisfies Theme;
