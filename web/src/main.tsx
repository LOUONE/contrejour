import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './trial.css';
import { Screen } from './screen/Screen.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

createRoot(root).render(
  <StrictMode>
    <Screen />
  </StrictMode>,
);
