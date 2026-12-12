import '@vitejs/plugin-react/preamble';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {initPwaSupport} from './lib/pwa';
import './index.css';

initPwaSupport();
createRoot(document.getElementById('root')!).render(<App />);
