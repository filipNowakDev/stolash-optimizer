import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Cloud } from './cloud/Cloud';
import { shareToken } from './cloud/share';
import { SharedLoader } from './cloud/SharedLoader';
import { SyncedLibrary, SyncedProjectStore } from './cloud/SyncedLibrary';
import { createCloudClient } from './cloud/supabase';
import { LocalLibrary } from './store/LibraryStore';
import { LocalStore } from './store/LocalStore';
import { App } from './ui/App';
import './index.css';

const db = createCloudClient();
const token = shareToken(window.location.hash);
const root = createRoot(document.getElementById('root')!);

if (token) {
  // A read-only link: no account, and nothing of this browser's own work is read or changed.
  root.render(
    <StrictMode>
      <SharedLoader token={token} db={db} store={new LocalStore(window.localStorage)} />
    </StrictMode>,
  );
} else {
  // Whatever the cloud does, the views read and write the browser's own copy first.
  const library = new SyncedLibrary(new LocalLibrary(window.localStorage));
  const store = new SyncedProjectStore(new LocalStore(window.localStorage));
  const cloud = db ? new Cloud({ db, library, store, storage: window.localStorage }) : undefined;
  root.render(
    <StrictMode>
      <App store={store} library={library} cloud={cloud} />
    </StrictMode>,
  );
}
