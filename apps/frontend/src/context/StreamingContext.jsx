import { createContext, useCallback, useContext, useReducer } from 'react';
import SHOWS from '../data/streamingShows.json';

const StreamingContext = createContext(null);
export const useStreaming = () => useContext(StreamingContext);

const INITIAL = {
  current: null,       // { title, url, service } | null
  floatMode: null,     // null | 'popped' | 'mini'
  locked: false,
  pickedService: null, // service id filter for prev/next
};

function reducer(state, action) {
  switch (action.type) {
    case 'OPEN':         return { ...state, current: action.show, locked: false };
    case 'CLOSE':        return { ...INITIAL };
    case 'FLOAT':        return { ...state, floatMode: action.mode };
    case 'LOCK':         return { ...state, locked: action.locked };
    case 'PICK_SERVICE': return { ...state, pickedService: action.id };
    default:             return state;
  }
}

export function StreamingProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  // The list prev/next walks — filtered by last-picked service if one is active.
  const matches = state.pickedService
    ? SHOWS.filter((s) => s.service === state.pickedService)
    : SHOWS;

  const openShow    = useCallback((show) => dispatch({ type: 'OPEN',  show }),           []);
  const closeShow   = useCallback(()     => dispatch({ type: 'CLOSE' }),                 []);
  const setFloat    = useCallback((mode) => dispatch({ type: 'FLOAT', mode }),           []);
  const setLocked   = useCallback((v)    => dispatch({ type: 'LOCK',  locked: v }),      []);
  const pickService = useCallback((id)   => dispatch({ type: 'PICK_SERVICE', id }),      []);

  const pickNext = useCallback(() => {
    if (!matches.length) return;
    if (!state.current) { openShow(matches[0]); return; }
    const idx = matches.findIndex((s) => s.url === state.current.url);
    openShow(matches[(idx + 1) % matches.length]);
  }, [matches, state.current, openShow]);

  const pickPrev = useCallback(() => {
    if (!matches.length) return;
    if (!state.current) { openShow(matches[matches.length - 1]); return; }
    const idx = matches.findIndex((s) => s.url === state.current.url);
    openShow(matches[(idx - 1 + matches.length) % matches.length]);
  }, [matches, state.current, openShow]);

  const pickRandom = useCallback((history = []) => {
    if (!matches.length) return;
    const unwatched = matches.filter((s) => !history.some((h) => h.url === s.url));
    const pool = unwatched.length ? unwatched : matches;
    openShow(pool[Math.floor(Math.random() * pool.length)]);
  }, [matches, openShow]);

  return (
    <StreamingContext.Provider value={{
      ...state, matches,
      openShow, closeShow, setFloat, setLocked, pickService,
      pickNext, pickPrev, pickRandom,
    }}>
      {children}
    </StreamingContext.Provider>
  );
}
