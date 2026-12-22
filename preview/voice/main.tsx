import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/space-grotesk/700.css';
import '@fontsource-variable/inter';
import { Talk } from './Talk.tsx';
import './style.css';

createRoot(document.getElementById('root')!).render(<StrictMode><Talk /></StrictMode>);
