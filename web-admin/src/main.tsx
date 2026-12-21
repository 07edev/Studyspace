import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './app/App';
import { Providers } from './app/Providers';
import { RealtimeSync } from './app/RealtimeSync';
import 'leaflet/dist/leaflet.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Providers>
        <RealtimeSync />
        <App />
      </Providers>
    </BrowserRouter>
  </StrictMode>,
);
