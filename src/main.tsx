import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './studio.css';
import { migrateSettings } from './lib/storage';

migrateSettings();

createRoot(document.getElementById('root')!).render(<App />);
