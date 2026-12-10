import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installGlobalErrorHandlers } from './utils/errorLog.ts';
import { initI18n, readSavedLanguageFromStorage, resolveLanguage } from './utils/i18n.ts';
import './index.css';

installGlobalErrorHandlers();

const mountApp = () => {
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
};

const initialLanguage = readSavedLanguageFromStorage();
if (resolveLanguage(initialLanguage) === 'ru') {
  void initI18n(initialLanguage);
  mountApp();
} else {
  void initI18n(initialLanguage).finally(mountApp);
}

