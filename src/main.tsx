import '@vitejs/plugin-react/preamble';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {
  AppErrorBoundary,
  tryAutoReloadOnChunkError,
} from './components/feedback/AppErrorBoundary';
import {initPwaSupport} from './lib/pwa';
import {installGlobalDiagnosticHandlers} from './lib/diagnostics';
import './index.css';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  tryAutoReloadOnChunkError();
});

initPwaSupport();
installGlobalDiagnosticHandlers();
createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
