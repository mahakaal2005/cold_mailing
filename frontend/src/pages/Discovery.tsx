import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { DiscoveredCompany, SourceStatus } from '../types';
import { useToast, errMsg } from '../toast';
import { safeUrl, timeAgo } from '../util';

export default function Discovery() {
  const { toast } = useToast();
  const [sources, setSources] = useState<SourceStatus[]>([]);
  const [query, setQuery] = useState('Android Developer Internship');
  const [remoteOnly, setRemoteOnly] = useState(true);
  const [maxResults, setMaxResults] = useState(30);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [results, setResults] = useState<DiscoveredCompany[]>([]);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number>>({});
  const [added, setAdded] = useState<Set<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api.getSources().then((r) => {
      setSources(r.sources);
      setSelectedSources(r.sources.filter((s) => s.configured || !s.needsKey).map((s) => s.id));
    });
  }, []);

  const run = async () => {
    setRunning(true);
    setCancelled(false);
    setResults([]);
    abortRef.current = new AbortController();
    const timer = setTimeout(() => abortRef.current?.abort(), 220000);
    try {
      const r = await api.discover(
        {
          query,
          sources: selectedSources,
          remoteOnly,
          maxResults,
          resolveEmail: true,
          enrichAts: true
        },
        220000
      );
      setResults(r.companies);
      setSourceCounts(r.sourceCounts);
      toast(`Found ${r.total} companies from ${r.sourcesUsed.join(', ') || 'sources'}`, 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      clearTimeout(timer);
      setRunning(false);
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
    setCancelled(true);
    setRunning(false);
  };

  const payloadFor = (c: DiscoveredCompany) => ({
    name: c.name,
    domain: c.domain,
    website: c.website,
    careersUrl: c.careersUrl,
    email: c.suggestedEmails?.[0] || '',
    suggestedEmails: c.suggestedEmails,
    guessedEmails: c.guessedEmails,
    location: c.location,
    remote: c.remote,
    source: c.source,
    jobTitle: c.jobTitle,
    jobUrl: c.jobUrl,
    jobDescription: c.jobDescription,
    status: 'new'
  } as const);

  const addOne = async (c: DiscoveredCompany) => {
    try {
      await api.createCompany(payloadFor(c));
      setAdded((s) => new Set(s).add(c.name.toLowerCase()));
      toast(`Added ${c.name}${c.suggestedEmails?.[0] ? ' with verified email' : c.guessedEmails?.[0] ? ' (guessed email - please verify)' : ''}`, 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const addAll = async () => {
    let ok = 0;
    let dup = 0;
    for (const c of results) {
      try {
        await api.createCompany(payloadFor(c));
        ok++;
        setAdded((s) => new Set(s).add(c.name.toLowerCase()));
      } catch (e) {
        if (String((e as Error).message).includes('already exists')) dup++;
      }
    }
    toast(`Added ${ok} companies${dup ? `, ${dup} duplicates skipped` : ''}`, 'success');
  };

  return (
    <div>
      <h1 className="page-title">Discovery</h1>
      <p className="page-sub">
        Automatically research companies with recent Android internship postings across job boards, ATS systems
        (Greenhouse/Lever/Ashby), HN hiring threads, and the deep web. Remote-first.
      </p>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row" style={{ marginBottom: 12 }}>
          <input
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search query"
            style={{ maxWidth: 360 }}
          />
          <input
            className="input"
            type="number"
            min={1}
            max={100}
            value={maxResults}
            onChange={(e) => setMaxResults(Number(e.target.value))}
            style={{ maxWidth: 100 }}
            title="Max results (1-100)"
          />
          {running ? (
            <button className="btn btn-danger" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <button className="btn" onClick={run}>
              Run research
            </button>
          )}
          <label className="checkbox-label">
            <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} />
            Remote only
          </label>
        </div>

        <label style={{ marginBottom: 6 }}>Sources</label>
        <div className="row">
          {sources.map((s) => (
            <label key={s.id} className="checkbox-label">
              <input
                type="checkbox"
                checked={selectedSources.includes(s.id)}
                disabled={s.needsKey && !s.configured}
                onChange={(e) =>
                  setSelectedSources((prev) =>
                    e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)
                  )
                }
              />
              {s.label}
              {s.needsKey && !s.configured && <span className="tag" style={{ color: 'var(--amber)' }}>needs key</span>}
            </label>
          ))}
        </div>
      </div>

      {results.length > 0 && (
        <div className="row" style={{ marginBottom: 12 }}>
          <strong>{results.length} results</strong>
          <span className="spacer" />
          <button className="btn btn-success btn-sm" onClick={addAll}>
            Add all to pipeline
          </button>
        </div>
      )}

      {running ? (
        <div className="card">
          <div className="progress-bar">
            <div style={{ width: '100%' }} />
          </div>
          <p style={{ color: 'var(--text-dim)' }}>
            Searching job boards, ATS systems, and deep web; resolving contact emails...
          </p>
          {cancelled && <p style={{ color: 'var(--amber)' }}>Cancelling...</p>}
        </div>
      ) : results.length === 0 ? (
        <div className="card empty">
          <h3>No results yet</h3>
          <p>
            Pick sources (the free ones work without keys) and hit "Run research". Deep-web coverage via Google Jobs
            (SerpAPI) and Tavily needs API keys in Settings. Android/mobile roles are scarce on free boards at any
            given moment, so try broader queries or add keys.
          </p>
          {Object.keys(sourceCounts).length > 0 && (
            <p style={{ color: 'var(--text-dim)', fontSize: 12 }}>
              Source hits: {Object.entries(sourceCounts).map(([s, n]) => `${s}: ${n}`).join(' · ')}
              {remoteOnly && ' (remote filter may have dropped on-site hits)'}
            </p>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Location</th>
                <th>Source</th>
                <th>Emails</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {results.map((c, i) => (
                <tr key={i}>
                  <td>
                    <strong>{c.name}</strong>
                    {c.domain && <div className="mono" style={{ color: 'var(--text-dim)' }}>{c.domain}</div>}
                    {c.ats && (
                      <span className="tag" style={{ color: 'var(--accent-2)' }} title="Real posting found via this ATS">
                        {c.ats} ✓
                      </span>
                    )}
                  </td>
                  <td>
                    {c.jobTitle}
                    {c.postedAt && <div className="tag">{timeAgo(c.postedAt)}</div>}
                    {safeUrl(c.jobUrl) && (
                      <div>
                        <a href={safeUrl(c.jobUrl)} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-2)', fontSize: 12 }}>
                          view posting
                        </a>
                      </div>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {c.remote && <span className="tag" style={{ color: 'var(--green)' }}>remote</span>}
                    {c.intern && <span className="tag" style={{ color: 'var(--amber)' }}>intern</span>}
                    {c.location}
                  </td>
                  <td>
                    <span className="tag">{c.source}</span>
                  </td>
                  <td className="mono" style={{ fontSize: 12, maxWidth: 240 }}>
                    {(c.suggestedEmails || []).map((e) => (
                      <div key={e} style={{ color: 'var(--green)' }}>{e}</div>
                    ))}
                    {(c.guessedEmails || []).map((e) => (
                      <div key={e} style={{ color: 'var(--amber)' }} title="MX-guessed address - verify before sending">
                        {e} <span className="tag">guess</span>
                      </div>
                    ))}
                    {!c.suggestedEmails?.length && !c.guessedEmails?.length && '–'}
                  </td>
                  <td>
                    {added.has(c.name.toLowerCase()) ? (
                      <span className="tag" style={{ color: 'var(--green)' }}>added</span>
                    ) : (
                      <button className="btn btn-sm" onClick={() => addOne(c)}>
                        Add
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
