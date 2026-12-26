import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analyser } from '../src/analyser.ts';
import { App } from './App.tsx';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

// Created here and not in a component, so that the worker starts as early as possible, and once.
const analyser = new Analyser();

createRoot(root).render(
  <StrictMode>
    <App analyser={analyser} />
  </StrictMode>,
);
