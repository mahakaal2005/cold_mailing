import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../api';
import { Company, CompanyStatus, VerifyResult } from '../types';
import { useToast, errMsg } from '../toast';
import { safeUrl, timeAgo } from '../util';

const STATUSES: CompanyStatus[] = ['new', 'queued', 'sent', 'opened', 'replied', 'rejected', 'skipped'];

const HEADER_MAP: Record<string, keyof Company> = {
  'company name': 'name',
  company: 'name',
  name: 'name',
  organization: 'name',
  organisation: 'name',
  website: 'website',
  url: 'website',
  'careers url': 'careersUrl',
  careers: 'careersUrl',
  'careers page': 'careersUrl',
  'contact email': 'email',
  email: 'email',
  'hr email': 'email',
  'recruiter email': 'email',
  'contact name': 'contactName',
  recruiter: 'contactName',
  name1: 'contactName',
  location: 'location',
  city: 'location',
  remote: 'remote',
  'is remote': 'remote',
  notes: 'notes',
  note: 'notes',
  'job title': 'jobTitle',
  'role': 'jobTitle',
  position: 'jobTitle',
  status: 'status',
  source: 'source',
  domain: 'domain',
  'job url': 'jobUrl',
  'posting url': 'jobUrl',
  'email step': 'emailStep'
};

function normalizeRow(raw: Record<string, unknown>): Partial<Company> {
  const out: Partial<Company> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = HEADER_MAP[k.trim().toLowerCase().replace(/\s+/g, ' ')];
    if (!key) continue;
    const val = String(v ?? '').trim();
    if (!val) continue;
    if (key === 'remote') {
      out.remote = /^(yes|true|1|y|remote|on)$/i.test(val);
    } else if (key === 'status') {
      if (STATUSES.includes(val as CompanyStatus)) out.status = val as CompanyStatus;
    } else if (key === 'emailStep') {
      out.emailStep = Math.max(0, Number(val) || 0);
    } else {
      (out as Record<string, unknown>)[key] = val;
    }
  }
  return out;
}

export default function Companies() {
  const { toast } = useToast();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [remoteFilter, setRemoteFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Company | 'new' | null>(null);
  const [importPreview, setImportPreview] = useState<Partial<Company>[] | null>(null);
  const [verifyResults, setVerifyResults] = useState<Record<string, VerifyResult>>({});
  const [verifying, setVerifying] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => {
    setLoading(true);
    const params: Record<string, string> = {};
    if (q) params.q = q;
    if (statusFilter) params.status = statusFilter;
    if (remoteFilter) params.remote = remoteFilter;
    api
      .getCompanies(params)
      .then((r) => {
        setCompanies(r.companies);
        setSelected(new Set());
      })
      .catch((e) => toast(errMsg(e), 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, [q, statusFilter, remoteFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => {
    return {
      withEmail: companies.filter((c) => c.email).length,
      remote: companies.filter((c) => c.remote).length,
      replied: companies.filter((c) => c.status === 'replied').length
    };
  }, [companies]);

  const toggle = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const toggleAll = () => {
    setSelected((s) => (s.size === companies.length ? new Set() : new Set(companies.map((c) => c.id))));
  };

  const handleFile = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
      const normalized = rows.map(normalizeRow).filter((r) => r.name);
      if (normalized.length === 0) {
        toast('No valid rows found. Expected a "Company Name" column.', 'error');
        return;
      }
      setImportPreview(normalized);
    } catch (e) {
      toast('Failed to parse file: ' + errMsg(e), 'error');
    }
  };

  const confirmImport = async () => {
    if (!importPreview) return;
    try {
      const r = await api.importCompanies(importPreview);
      toast(`Imported ${r.imported} companies${r.skipped ? ` (${r.skipped} duplicates skipped)` : ''}`, 'success');
      setImportPreview(null);
      load();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const exportExcel = () => {
    const rows = companies.map((c) => ({
      'Company Name': c.name,
      Domain: c.domain || '',
      Website: c.website || '',
      'Careers URL': c.careersUrl || '',
      'Contact Email': c.email || '',
      'Contact Name': c.contactName || '',
      Location: c.location || '',
      Remote: c.remote ? 'yes' : 'no',
      Status: c.status,
      Source: c.source || '',
      'Job Title': c.jobTitle || '',
      'Job URL': c.jobUrl || '',
      'Email Step': c.emailStep || 0,
      Notes: c.notes || ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Companies');
    XLSX.writeFile(wb, 'internship-companies.xlsx');
  };

  const bulkStatus = async (status: CompanyStatus) => {
    const ids = [...selected];
    let ok = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        await api.updateCompany(id, { status });
        ok++;
      } catch {
        failed++;
      }
    }
    toast(`${ok} of ${ids.length} updated${failed ? `, ${failed} failed` : ''}`, failed ? 'error' : 'success');
    load();
  };

  const bulkDelete = async () => {
    if (!window.confirm(`Delete ${selected.size} companies?`)) return;
    let ok = 0;
    let failed = 0;
    for (const id of selected) {
      try {
        await api.deleteCompany(id);
        ok++;
      } catch {
        failed++;
      }
    }
    toast(`Deleted ${ok}${failed ? `, ${failed} failed` : ''}`, failed ? 'error' : 'success');
    load();
  };

  const verifySelected = async () => {
    const emails = companies.filter((c) => selected.has(c.id) && c.email).map((c) => c.email as string);
    if (emails.length === 0) return toast('No selected companies with an email', 'error');
    setVerifying(true);
    try {
      const r = await api.verifyEmails(emails);
      const map: Record<string, VerifyResult> = {};
      for (const vr of r.results) map[vr.email] = vr;
      setVerifyResults((prev) => ({ ...prev, ...map }));
      const bad = r.results.filter((x) => !x.ok);
      toast(`Verified ${r.results.length} emails; ${bad.length} look undeliverable`, bad.length ? 'error' : 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setVerifying(false);
    }
  };

  const saveCompany = async (c: Partial<Company>) => {
    if (!c.name) {
      toast('Company name is required', 'error');
      return;
    }
    try {
      if (editing === 'new') await api.createCompany(c);
      else if (editing) await api.updateCompany(editing.id, c);
      toast('Saved', 'success');
      setEditing(null);
      load();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 className="page-title" style={{ margin: 0 }}>
          Companies
        </h1>
        <span className="spacer" />
        <button className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
          Import Excel
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          hidden
          onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
        />
        <button className="btn btn-secondary" onClick={exportExcel}>
          Export
        </button>
        <button className="btn" onClick={() => setEditing('new')}>
          + Add company
        </button>
      </div>
      <p className="page-sub">
        {companies.length} shown · {stats.withEmail} with email · {stats.remote} remote · {stats.replied} replied
      </p>

      <div className="row" style={{ marginBottom: 14 }}>
        <input className="input" placeholder="Search name, title, location..." value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
        <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ maxWidth: 140 }}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select" value={remoteFilter} onChange={(e) => setRemoteFilter(e.target.value)} style={{ maxWidth: 130 }}>
          <option value="">All locations</option>
          <option value="true">Remote only</option>
          <option value="false">On-site</option>
        </select>
        <span className="spacer" />
        {selected.size > 0 && (
          <>
            <button className="btn btn-secondary btn-sm" onClick={verifySelected} disabled={verifying}>
              {verifying ? 'Verifying...' : 'Verify emails'}
            </button>
            <select
              className="select"
              style={{ maxWidth: 150 }}
              onChange={(e) => {
                if (e.target.value) bulkStatus(e.target.value as CompanyStatus);
                e.target.value = '';
              }}
              defaultValue=""
            >
              <option value="">Set status...</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button className="btn btn-danger" onClick={bulkDelete}>
              Delete {selected.size}
            </button>
          </>
        )}
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 32 }}>
                <input type="checkbox" checked={selected.size === companies.length && companies.length > 0} onChange={toggleAll} />
              </th>
              <th>Company</th>
              <th>Job / Role</th>
              <th>Email</th>
              <th>Location</th>
              <th>Status</th>
              <th>Source</th>
              <th style={{ width: 90 }}></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 30, color: 'var(--text-dim)' }}>
                  Loading...
                </td>
              </tr>
            ) : companies.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--text-dim)' }}>
                  No companies. Import an Excel sheet or run Discovery.
                </td>
              </tr>
            ) : (
              companies.map((c) => {
                const vr = verifyResults[c.email || ''];
                return (
                  <tr key={c.id}>
                    <td>
                      <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                    </td>
                    <td>
                      <strong>{c.name}</strong>
                      {c.domain && <div className="mono" style={{ color: 'var(--text-dim)' }}>{c.domain}</div>}
                      {c.ats && <span className="tag" style={{ color: 'var(--accent-2)' }}>{c.ats}</span>}
                    </td>
                    <td>
                      {c.jobTitle && <div>{c.jobTitle}</div>}
                      {safeUrl(c.careersUrl) && (
                        <a href={safeUrl(c.careersUrl)} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-2)', fontSize: 12 }}>
                          posting
                        </a>
                      )}
                    </td>
                    <td>
                      {c.email ? (
                        <div>
                          <a href={`mailto:${c.email}`} style={{ color: 'var(--text)' }}>{c.email}</a>
                          {vr && (
                            <div className="tag" style={{ color: vr.ok ? 'var(--green)' : 'var(--red)', display: 'inline-block', marginLeft: 4 }}>
                              {vr.ok ? (vr.kickbox || 'mx ok') : 'undeliverable'}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--red)' }}>no email</span>
                      )}
                      {(c.guessedEmails || []).map((e) => (
                        <div key={e} className="mono" style={{ color: 'var(--amber)', fontSize: 11 }} title="MX-guessed - verify before sending">
                          {e} <span className="tag">guess</span>
                        </div>
                      ))}
                      {c.lastEmailAt && <div className="tag">last email {timeAgo(c.lastEmailAt)}</div>}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {c.remote && <span className="tag" style={{ color: 'var(--green)' }}>remote</span>}
                      {c.location}
                    </td>
                    <td>
                      <span className={`badge badge-${c.status || 'new'}`}>{c.status || 'new'}</span>
                      {c.emailStep ? <div className="tag">step {c.emailStep}</div> : null}
                    </td>
                    <td>
                      <span className="tag">{c.source || 'manual'}</span>
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing(c)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <CompanyModal company={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSave={saveCompany} />
      )}

      {importPreview && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 720 }}>
            <h3>Import preview - {importPreview.length} companies</h3>
            <div className="card" style={{ padding: 0, maxHeight: 320, overflowY: 'auto', marginBottom: 14 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Location</th>
                    <th>Remote</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.slice(0, 100).map((r, i) => (
                    <tr key={i}>
                      <td>{r.name}</td>
                      <td>{r.email || '–'}</td>
                      <td>{r.location || '–'}</td>
                      <td>{r.remote ? 'yes' : 'no'}</td>
                      <td>{r.status || 'new'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setImportPreview(null)}>
                Cancel
              </button>
              <button className="btn btn-success" onClick={confirmImport}>
                Import {importPreview.length}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CompanyModal({
  company,
  onClose,
  onSave
}: {
  company: Company | null;
  onClose: () => void;
  onSave: (c: Partial<Company>) => void;
}) {
  const [form, setForm] = useState<Partial<Company>>(
    company || {
      name: '',
      remote: false,
      status: 'new',
      source: 'manual'
    }
  );
  const set = (k: keyof Company, v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="modal-overlay">
      <div className="modal">
        <h3>{company ? `Edit ${company.name}` : 'Add company'}</h3>
        <div className="field">
          <label>Company name *</label>
          <input className="input" value={form.name || ''} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="grid grid-2">
          <div className="field">
            <label>Domain</label>
            <input className="input" value={form.domain || ''} onChange={(e) => set('domain', e.target.value)} placeholder="acme.com" />
          </div>
          <div className="field">
            <label>Website</label>
            <input className="input" value={form.website || ''} onChange={(e) => set('website', e.target.value)} placeholder="https://..." />
          </div>
        </div>
        <div className="grid grid-2">
          <div className="field">
            <label>Careers / posting URL</label>
            <input className="input" value={form.careersUrl || ''} onChange={(e) => set('careersUrl', e.target.value)} />
          </div>
          <div className="field">
            <label>Job title</label>
            <input className="input" value={form.jobTitle || ''} onChange={(e) => set('jobTitle', e.target.value)} />
          </div>
        </div>
        <div className="grid grid-2">
          <div className="field">
            <label>Contact email</label>
            <input className="input" value={form.email || ''} onChange={(e) => set('email', e.target.value)} />
          </div>
          <div className="field">
            <label>Contact name</label>
            <input className="input" value={form.contactName || ''} onChange={(e) => set('contactName', e.target.value)} />
          </div>
        </div>
        <div className="grid grid-2">
          <div className="field">
            <label>Location</label>
            <input className="input" value={form.location || ''} onChange={(e) => set('location', e.target.value)} />
          </div>
          <div className="field">
            <label>Source</label>
            <input className="input" value={form.source || ''} onChange={(e) => set('source', e.target.value)} />
          </div>
        </div>
        <div className="row">
          <label className="checkbox-label">
            <input type="checkbox" checked={!!form.remote} onChange={(e) => set('remote', e.target.checked)} />
            Remote role
          </label>
          <label className="checkbox-label" style={{ marginLeft: 16 }}>
            Status
            <select className="select" style={{ width: 130 }} value={form.status || 'new'} onChange={(e) => set('status', e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field">
          <label>Notes</label>
          <textarea className="textarea" rows={3} value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} />
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" onClick={() => onSave(form)}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
