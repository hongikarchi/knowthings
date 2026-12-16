import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../tokens/tokens.css';
import { KeeperApp } from './KeeperApp';

// The entry of keeper.html, as src/main.tsx is of index.html.
const root = document.getElementById('root');
if (!root) throw new Error('keeper.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <KeeperApp />
  </StrictMode>,
);
