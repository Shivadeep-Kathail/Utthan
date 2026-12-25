import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { applySavedTheme } from '@/utils/theme';
import { Components } from './components';

applySavedTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Components />
  </StrictMode>,
);
