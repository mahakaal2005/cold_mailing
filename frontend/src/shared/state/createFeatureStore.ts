import { useEffect, useState } from 'react';

export function createFeatureStore<State, Intent>(reducer: (state: State, intent: Intent) => State, initialState: State) {
  let state = initialState;
  const listeners = new Set<() => void>();

  function getState() {
    return state;
  }

  function dispatch(intent: Intent) {
    state = reducer(state, intent);
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return { getState, dispatch, subscribe };
}

export function useFeatureStore<State, Intent>(store: ReturnType<typeof createFeatureStore<State, Intent>>) {
  const [, forceRender] = useState(0);
  useEffect(() => store.subscribe(() => forceRender((n) => n + 1)), [store]);
  return [store.getState(), store.dispatch] as const;
}
