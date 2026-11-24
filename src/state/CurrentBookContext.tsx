import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getDb } from '../db/db';
import { getBook } from '../db/repos/books';
import { getCurrentBookId, setCurrentBookId as persistCurrentBookId } from '../db/repos/settings';

type CurrentBookContextValue = {
  /** Active book id, or null when none is selected / it no longer exists. */
  bookId: string | null;
  /** False until the initial `currentBookId` has been read from disk. */
  ready: boolean;
  /** Switch the active book (persists `currentBookId`). Pass null to clear. */
  selectBook: (id: string | null) => Promise<void>;
  /** Re-read `currentBookId` from disk (e.g. after import). */
  refresh: () => Promise<void>;
};

const CurrentBookContext = createContext<CurrentBookContextValue | null>(null);

export function CurrentBookProvider({ children }: { children: ReactNode }) {
  const [bookId, setBookId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const db = await getDb();
    const stored = await getCurrentBookId(db);
    if (stored) {
      const book = await getBook(db, stored);
      if (book) {
        setBookId(book.id);
        setReady(true);
        return;
      }
      // Stored id points to a deleted book — clean up.
      await persistCurrentBookId(db, null);
    }
    setBookId(null);
    setReady(true);
  }, []);

  useEffect(() => {
    refresh().catch(error => {
      console.log('[Moxia] current book load failed', error);
      setReady(true);
    });
  }, [refresh]);

  const selectBook = useCallback(async (id: string | null) => {
    const db = await getDb();
    await persistCurrentBookId(db, id);
    setBookId(id);
  }, []);

  const value = useMemo<CurrentBookContextValue>(
    () => ({ bookId, ready, selectBook, refresh }),
    [bookId, ready, selectBook, refresh],
  );

  return <CurrentBookContext.Provider value={value}>{children}</CurrentBookContext.Provider>;
}

export function useCurrentBook(): CurrentBookContextValue {
  const ctx = useContext(CurrentBookContext);
  if (!ctx) {
    throw new Error('useCurrentBook must be used within CurrentBookProvider');
  }
  return ctx;
}
