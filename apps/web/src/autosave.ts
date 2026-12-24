import { type Project, parseProject } from './project';

/** The design that was last open. In IndexedDB, because outlines and fonts are too large for localStorage. */
const [DATABASE, STORE, KEY] = ['jinka-studio', 'project', 'current'];

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const done = <R>(request: IDBRequest<R>) =>
    new Promise<R>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const database = await done(opening);
  try {
    return await done(action(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

export const saveCurrent = (project: Project) => run('readwrite', (store) => store.put(project, KEY));

export async function loadCurrent(): Promise<Project | null> {
  const saved: unknown = await run('readonly', (store) => store.get(KEY));
  return saved === undefined ? null : parseProject(saved);
}
