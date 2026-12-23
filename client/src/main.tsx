import '@fontsource-variable/geologica/full.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { trackViewport } from './viewport.ts';

trackViewport();
createRoot(document.getElementById('root')!).render(<App />);
