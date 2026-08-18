import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { EmailBatch } from '../types';

interface SourceAgg {
  total: number;
  replied: number;
  sent: number;
}

interface Stats {
  total: number;
  remote: number;
  byStatus: Record<string, number>;
  bySource: Record<string, SourceAgg>;
  sent: number;
  replied: number;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [log, setLog] = useState<EmailBatch[]>([]);

  useEffect(() => {
    api.getStats().then(setStats).catch(() => {});
    api.getEmailStatus().then((r) => setLog(r.log)).catch(() => {});
  }, []);

  const replyRate = stats && stats.sent > 0 ? Math.round((stats.replied / stats.sent) * 100) : 0;

  return (
    <div>
      <h1 className="page-title">Dashboard</h1>
      <p className="page-sub">
        Cold-email pipeline for Android developer internships, with auto-discovered remote companies.
      </p>

      <div className="grid grid-4">
        <div className="card">
          <div className="stat-label">Companies</div>
          <div className="stat-value">{stats?.total ?? '–'}</div>
        </div>
        <div className="card">
          <div className="stat-label">Remote</div>
          <div className="stat-value">{stats?.remote ?? '–'}</div>
        </div>
        <div className="card">
          <div className="stat-label">Emails sent</div>
          <div className="stat-value">{stats?.sent ?? '–'}</div>
        </div>
        <div className="card">
          <div className="stat-label">Replies / rate</div>
          <div className="stat-value">
            {stats?.replied ?? '–'} <small>({replyRate}%)</small>
          </div>
        </div>
      </div>

      {stats && Object.keys(stats.bySource).length > 0 && (
        <div className="card" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>Companies by source</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            {Object.entries(stats.bySource)
              .sort((a, b) => b[1].total - a[1].total)
              .map(([src, agg]) => (
                <div key={src} style={{ minWidth: 130 }}>
                  <div className="tag">{src}</div>
                  <div className="stat-value" style={{ fontSize: 20 }}>
                    {agg.total}
                  </div>
                  <div className="tag" style={{ color: 'var(--text-dim)' }}>
                    {agg.sent} sent · {agg.replied} replied
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="grid grid-2" style={{ marginTop: 18 }}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Pipeline</h3>
          {stats && Object.keys(stats.byStatus).length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {Object.entries(stats.byStatus)
                .sort((a, b) => b[1] - a[1])
                .map(([status, count]) => {
                  const pct = stats.total ? Math.round((count / stats.total) * 100) : 0;
                  return (
                    <div key={status}>
                      <div className="row">
                        <span className={`badge badge-${status}`}>{status}</span>
                        <span style={{ marginLeft: 'auto', color: 'var(--text-dim)' }}>{count}</span>
                      </div>
                      <div className="progress-bar" style={{ marginTop: 6 }}>
                        <div style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : (
            <div className="empty">
              <p>No companies yet.</p>
              <Link to="/discovery" className="btn">
                Run Discovery
              </Link>
            </div>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Recent send batches</h3>
          {log.length === 0 ? (
            <div className="empty">
              <p>No campaigns sent yet.</p>
              <Link to="/email" className="btn">
                Compose email
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {log.slice(0, 6).map((b) => (
                <div key={b.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{b.dryRun ? 'Dry run' : 'Live send'}</strong> - {b.total} recipients
                    <div className="tag mono">{new Date(b.startedAt).toLocaleString()}</div>
                  </div>
                  <div>
                    <span className="tag" style={{ color: 'var(--green)' }}>{b.sent} ok</span>
                    {b.failed > 0 && <span className="tag" style={{ color: 'var(--red)' }}>{b.failed} failed</span>}
                    <span className={`tag ${b.status}`}>{b.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
