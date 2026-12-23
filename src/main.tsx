import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { PrivacyAmountsProvider } from './components/PrivacyAmounts';
import { browserLocks } from './lib/fullRestoreStorage';
import { registerOfflineWorker } from './lib/offlineMode';
import { recoverProfileOnStart } from './lib/profileSwitch';
import './styles.css';

function start() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode><PrivacyAmountsProvider><App /></PrivacyAmountsProvider></React.StrictMode>,
  );
}

// MW-329b: a profile switch that a closed tab left halfway is finished or undone before anything reads the records.
let storage: Storage | undefined;
try { storage = globalThis.localStorage; } catch { storage = undefined; }
if (storage) void recoverProfileOnStart(storage, browserLocks()).finally(start);
else start();

registerOfflineWorker();
