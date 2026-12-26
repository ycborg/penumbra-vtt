import React from 'react';
import './index.css';
import ReactDOM from 'react-dom/client';
import { Root } from './hub/Root';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
