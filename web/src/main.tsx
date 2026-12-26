import '@fontsource-variable/inter';
import '@fontsource/space-grotesk/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { listen } from './oops.ts';
import './style.css';

listen();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
