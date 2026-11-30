import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Cloud } from './cloud/Cloud';
import { SyncedLibrary, SyncedProjectStore } from './cloud/SyncedLibrary';
import { createCloudClient } from './cloud/supabase';
import { LocalLibrary } from './store/LibraryStore';
import { LocalStore } from './store/LocalStore';
import { App } from './ui/App';
import './index.css';

// Whatever the cloud does, the views read and write the browser's own copy first.
const library = new SyncedLibrary(new LocalLibrary(window.localStorage));
const store = new SyncedProjectStore(new LocalStore(window.localStorage));
const db = createCloudClient();
const cloud = db ? new Cloud({ db, library, store, storage: window.localStorage }) : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} library={library} cloud={cloud} />
  </StrictMode>,
);
