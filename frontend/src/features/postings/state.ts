import type { Posting } from './api';

export interface PostingsState {
  postings: Posting[];
  loading: boolean;
  error: string | null;
  filters: { status: string; source: string; q: string };
  selected: Set<string>;
}

export type PostingsIntent =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS'; postings: Posting[] }
  | { type: 'LOAD_FAILURE'; error: string }
  | { type: 'SET_FILTER'; key: keyof PostingsState['filters']; value: string }
  | { type: 'TOGGLE_SELECTED'; id: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'POSTING_UPDATED'; posting: Posting };

export const initialPostingsState: PostingsState = {
  postings: [],
  loading: false,
  error: null,
  filters: { status: '', source: '', q: '' },
  selected: new Set()
};

export function postingsReducer(state: PostingsState, intent: PostingsIntent): PostingsState {
  switch (intent.type) {
    case 'LOAD_START':
      return { ...state, loading: true, error: null };
    case 'LOAD_SUCCESS':
      return { ...state, loading: false, postings: intent.postings };
    case 'LOAD_FAILURE':
      return { ...state, loading: false, error: intent.error };
    case 'SET_FILTER':
      return { ...state, filters: { ...state.filters, [intent.key]: intent.value } };
    case 'TOGGLE_SELECTED': {
      const next = new Set(state.selected);
      if (next.has(intent.id)) next.delete(intent.id);
      else next.add(intent.id);
      return { ...state, selected: next };
    }
    case 'CLEAR_SELECTION':
      return { ...state, selected: new Set() };
    case 'POSTING_UPDATED':
      return { ...state, postings: state.postings.map((p) => (p.id === intent.posting.id ? intent.posting : p)) };
    default:
      return state;
  }
}
