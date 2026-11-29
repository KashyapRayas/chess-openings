import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './studio.css';
import { migrateSettings } from './lib/storage';

migrateSettings();

// 100vw includes a classic (non-overlay) scrollbar, which made the board wider than the page
// and let it scroll sideways. Size from the real page width instead, and track scrollbar changes.
const root = document.documentElement;
let vw = 0;
const setVw = () => { if (root.clientWidth !== vw) root.style.setProperty('--vw', (vw = root.clientWidth) + 'px'); };
setVw();
new ResizeObserver(setVw).observe(document.body);
window.addEventListener('resize', setVw);

createRoot(document.getElementById('root')!).render(<App />);
