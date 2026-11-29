import { useCallback, useRef, useState } from 'react';
import { clone, type Project } from '../core/model';

interface DocState {
  present: Project;
  past: Project[];
  future: Project[];
  dirty: boolean;
}

export type DocSnapshot = DocState;

export interface DocApi {
  snapshot: () => DocSnapshot;
  load: (s: DocSnapshot) => void;
  project: Project;
  past: Project[];
  future: Project[];
  dirty: boolean;
  update: (mutator: (draft: Project) => void, history?: boolean) => void;
  replace: (project: Project, history?: boolean) => void;
  pushHistory: (snapshot: Project) => void;
  undo: () => void;
  redo: () => void;
  markSaved: () => void;
  reset: (project: Project) => void;
}

const LIMIT = 120;

export function useDocument(initial: Project): DocApi {
  const [state, setState] = useState<DocState>({ present: initial, past: [], future: [], dirty: false });
  const stateRef = useRef(state);
  stateRef.current = state;
  const snapshot = useCallback(() => stateRef.current, []);
  const load = useCallback((s: DocState) => setState(s), []);

  const update = useCallback((mutator: (draft: Project) => void, history = true) => {
    setState((s) => {
      const next = clone(s.present);
      mutator(next);
      next.updatedAt = new Date().toISOString();
      return {
        present: next,
        past: history ? [...s.past, s.present].slice(-LIMIT) : s.past,
        future: history ? [] : s.future,
        dirty: true,
      };
    });
  }, []);

  const replace = useCallback((project: Project, history = true) => {
    setState((s) => ({
      present: project,
      past: history ? [...s.past, s.present].slice(-LIMIT) : s.past,
      future: history ? [] : s.future,
      dirty: true,
    }));
  }, []);

  const pushHistory = useCallback((snapshot: Project) => {
    setState((s) => ({ ...s, past: [...s.past, snapshot].slice(-LIMIT), future: [] }));
  }, []);

  const undo = useCallback(() => {
    setState((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return { present: prev, past: s.past.slice(0, -1), future: [s.present, ...s.future].slice(0, LIMIT), dirty: true };
    });
  }, []);

  const redo = useCallback(() => {
    setState((s) => {
      if (!s.future.length) return s;
      const next = s.future[0];
      return { present: next, past: [...s.past, s.present].slice(-LIMIT), future: s.future.slice(1), dirty: true };
    });
  }, []);

  const markSaved = useCallback(() => setState((s) => ({ ...s, dirty: false })), []);

  const reset = useCallback((project: Project) => {
    setState({ present: project, past: [], future: [], dirty: false });
  }, []);

  return {
    snapshot,
    load,
    project: state.present,
    past: state.past,
    future: state.future,
    dirty: state.dirty,
    update,
    replace,
    pushHistory,
    undo,
    redo,
    markSaved,
    reset,
  };
}
