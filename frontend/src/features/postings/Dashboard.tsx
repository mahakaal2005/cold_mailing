import { useEffect, useMemo, useReducer } from 'react';
import { postingsApi, type Posting } from './api';
import { postingsReducer, initialPostingsState } from './state';

export default function Dashboard() {
  const [state, dispatch] = useReducer(postingsReducer, initialPostingsState);

  useEffect(() => {
    dispatch({ type: 'LOAD_START' });
    postingsApi
      .list()
      .then((res) => dispatch({ type: 'LOAD_SUCCESS', postings: res.postings }))
      .catch((e: Error) => dispatch({ type: 'LOAD_FAILURE', error: e.message }));
  }, []);

  const filtered = useMemo(() => {
    return state.postings.filter((p) => {
      if (state.filters.status && p.status !== state.filters.status) return false;
      if (state.filters.source && p.source !== state.filters.source) return false;
      if (state.filters.q) {
        const q = state.filters.q.toLowerCase();
        if (!p.title.toLowerCase().includes(q) && !p.companyName.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [state.postings, state.filters]);

  async function toggleApplied(posting: Posting) {
    const next = posting.status === 'applied' ? 'new' : 'applied';
    const res = await postingsApi.setStatus(posting.id, next);
    dispatch({ type: 'POSTING_UPDATED', posting: res.posting });
  }

  async function coldEmailSelected(dryRun: boolean) {
    const ids = [...state.selected];
    if (ids.length === 0) return;
    const result = await postingsApi.bulkSend(ids, dryRun);
    dispatch({ type: 'LOAD_START' });
    const res = await postingsApi.list();
    dispatch({ type: 'LOAD_SUCCESS', postings: res.postings });
    dispatch({ type: 'CLEAR_SELECTION' });
    alert(`Sent ${result.sent}, capped ${result.capped}, skipped (no email) ${result.skippedNoEmail}`);
  }

  return (
    <div className="postings-dashboard">
      <div className="filterbar">
        <input
          placeholder="Search title / company"
          value={state.filters.q}
          onChange={(e) => dispatch({ type: 'SET_FILTER', key: 'q', value: e.target.value })}
        />
        <select value={state.filters.status} onChange={(e) => dispatch({ type: 'SET_FILTER', key: 'status', value: e.target.value })}>
          <option value="">Status: any</option>
          <option value="new">new</option>
          <option value="applied">applied</option>
          <option value="emailed">emailed</option>
        </select>
        <button onClick={() => postingsApi.runDiscovery()}>Run discovery now</button>
      </div>

      <div className="row">
        <span>{state.selected.size} selected</span>
        <button disabled={state.selected.size === 0} onClick={() => coldEmailSelected(false)}>
          Cold email selected ({state.selected.size})
        </button>
      </div>

      {state.error && <div className="error">{state.error}</div>}

      <table>
        <thead>
          <tr>
            <th></th>
            <th>Posting</th>
            <th>Source</th>
            <th>Applied</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((p) => (
            <tr key={p.id}>
              <td>
                <input type="checkbox" checked={state.selected.has(p.id)} onChange={() => dispatch({ type: 'TOGGLE_SELECTED', id: p.id })} />
              </td>
              <td>
                <strong>{p.title}</strong>
                <div>{p.companyName}</div>
              </td>
              <td>{p.source}</td>
              <td>
                <button onClick={() => toggleApplied(p)}>{p.status === 'applied' ? 'applied ✓' : 'mark applied'}</button>
              </td>
              <td>{p.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
