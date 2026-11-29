import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './skin-studio.css';
import { applySkin } from './lib/skin';
import { load, DEFAULT_SETTINGS } from './lib/storage';

applySkin(load('settings', DEFAULT_SETTINGS).skin);

createRoot(document.getElementById('root')!).render(<App />);
