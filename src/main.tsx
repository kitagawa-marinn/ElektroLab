import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// label 3D digambar di kanvas, jadi tunggu font siap dulu
void document.fonts.load('600 64px "Barlow Semi Condensed"').finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
