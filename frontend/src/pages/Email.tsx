import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Company, EmailBatch, SequenceStep } from '../types';
import { useToast, errMsg } from '../toast';

const PLACEHOLDERS = ['company', 'first_name', 'contact_name', 'role', 'location', 'domain', 'website', 'year', 'date'];

const TERMINAL = ['replied', 'rejected', 'skipped'];

export default function EmailPage() {
  const { toast } = useToast();
  const [sequences, setSequences] = useState<SequenceStep[]>([
    { id: 'step1', delayDays: 0, subject: '', body: '' }
  ]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const [previewCompany, setPreviewCompany] = useState<Company | null>(null);
  const [attachResume, setAttachResume] = useState(true);
  const [dryRun, setDryRun] = useState(true);
  const [delayMs, setDelayMs] = useState(15000);
  const [dailyCap, setDailyCap] = useState(40);
  const [stepFilter, setStepFilter] = useState('next');
  const [sending, setSending] = useState(false);
  const [useAi, setUseAi] = useState(false);
  const [log, setLog] = useState<EmailBatch[]>([]);
  const [testTo, setTestTo] = useState('');
  const [resumeName, setResumeName] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const focusRef = useRef<'subject' | 'body'>('body');

  const load = async () => {
    const [settings, comps, logs] = await Promise.all([api.getSettings(), api.getCompanies(), api.getEmailStatus()]);
    setSequences(settings.sequences);
    setResumeName(settings.resume?.filename || null);
    setDryRun(settings.settings.sending.dryRun);
    setDelayMs(settings.settings.sending.delayMs);
    setDailyCap(settings.settings.sending.dailyCap);
    setCompanies(comps.companies);
    setLog(logs.log);
  };

  useEffect(() => {
    load().catch((e) => toast(errMsg(e), 'error'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const refreshLog = () => api.getEmailStatus().then((r) => setLog(r.log)).catch(() => {});

  const stepEligible = (c: Company): number | null => {
    if (!c.email || TERMINAL.includes(c.status)) return null;
    const next = c.emailStep || 0;
    if (next >= sequences.length) return null;
    if (stepFilter === 'all') return next;
    if (stepFilter === 'step1') return 0;
    if (next === 0) return 0;
    // follow-up only: step>=1, must be past the delay window
    const prevDelay = sequences[next - 1]?.delayDays || 0;
    if (!c.lastEmailAt) return next;
    const due = new Date(c.lastEmailAt);
    due.setDate(due.getDate() + prevDelay);
    return due.getTime() <= Date.now() ? next : null;
  };

  const eligible = companies
    .map((c) => ({ c, step: stepEligible(c) }))
    .filter((x): x is { c: Company; step: number } => x.step !== null);

  const selectedCompanies = companies.filter((c) => selected.has(c.id));

  const toggleAll = () => {
    setSelected((s) => (s.size === eligible.length ? new Set() : new Set(eligible.map((x) => x.c.id))));
  };

  const renderPreview = (company?: Company) => {
    const sample = company || selectedCompanies[0] || companies[0] || ({} as Company);
    const step = sequences[Math.min(sample.emailStep || 0, sequences.length - 1)] || sequences[0];
    api
      .post<{ subject: string; body: string }>('/emails/render', {
        company: sample,
        subject: step.subject,
        body: step.body,
        useAi
      })
      .then((r) => {
        setPreview(r);
        setPreviewCompany(sample);
      })
      .catch(() => {});
  };

  const insertPlaceholder = (p: string) => {
    const target = focusRef.current === 'subject' ? 'subject' : 'body';
    setSequences((seq) => {
      const stepIdx = Math.min((previewCompany?.emailStep || 0), seq.length - 1);
      return seq.map((s, i) =>
        i === stepIdx ? { ...s, [target]: s[target] + '{' + p + '}' } : s
      );
    });
  };

  const send = async () => {
    if (selected.size === 0) return toast('Select at least one company', 'error');
    if (dryRun === false) {
      const ok = window.confirm(
        `This will send REAL emails to ${selected.size} companies from your SMTP account with your resume attached. Continue?`
      );
      if (!ok) return;
    }
    setSending(true);
    try {
      await api.sendEmails({
        companyIds: [...selected],
        attachResume,
        dryRun,
        delayMs,
        stepIndex: stepFilter === 'step1' ? 0 : stepFilter === 'all' || stepFilter === 'next' ? undefined : undefined
      });
      toast(dryRun ? 'Dry run queued - no emails actually sent' : 'Send started', 'success');
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(refreshLog, 2500);
      setTimeout(() => {
        if (pollRef.current) clearInterval(pollRef.current);
        setSending(false);
        load();
      }, 90000);
    } catch (e) {
      toast(errMsg(e), 'error');
      setSending(false);
    }
  };

  const sendTest = async () => {
    if (!testTo) return toast('Enter a test recipient', 'error');
    const step = sequences[0];
    try {
      await api.testEmail({ to: testTo, subject: step.subject, body: step.body });
      toast('Test email sent', 'success');
    } catch (e) {
      toast('Test failed: ' + errMsg(e), 'error');
    }
  };

  const runningBatch = log.find((b) => b.status === 'running');
  const emailedToday = log
    .filter((b) => !b.dryRun)
    .reduce((n, b) => n + b.items.filter((i) => i.status === 'sent').length, 0);

  return (
    <div>
      <h1 className="page-title">Email campaign</h1>
      <p className="page-sub">
        Compose a multi-step cold-email sequence, pick recipients from your pipeline, and dry-run or send with your
        resume attached. Follow-ups are sent automatically once the delay window passes.
      </p>

      <div className="alert">
        Cold-email responsibly: only target companies with real internship postings, use your real identity, and keep
        the sending cap below your SMTP provider's limits. Start with a dry run.
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Sequence</h3>
          <div className="row" style={{ marginBottom: 10, gap: 6 }}>
            {PLACEHOLDERS.map((p) => (
              <button key={p} className="btn btn-ghost btn-sm mono" onClick={() => insertPlaceholder(p)}>
                {'{' + p + '}'}
              </button>
            ))}
          </div>
          {sequences.map((step, i) => (
            <div key={step.id || i} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 12 }}>
              <div className="row" style={{ marginBottom: 8 }}>
                <strong>Step {i + 1}</strong>
                <label className="checkbox-label" style={{ marginLeft: 12 }}>
                  Follow-up after
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={step.delayDays}
                    onChange={(e) => updateStep(i, 'delayDays', Number(e.target.value))}
                    style={{ width: 70, marginLeft: 6 }}
                  />
                  days
                </label>
                {sequences.length > 1 && (
                  <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => removeStep(i)}>
                    Remove
                  </button>
                )}
              </div>
              <div className="field">
                <input
                  className="input"
                  value={step.subject}
                  placeholder={`Step ${i + 1} subject`}
                  onFocus={() => (focusRef.current = 'subject')}
                  onChange={(e) => updateStep(i, 'subject', e.target.value)}
                />
              </div>
              <textarea
                className="textarea"
                rows={step.id === 'step1' ? 10 : 5}
                value={step.body}
                placeholder={`Step ${i + 1} body`}
                onFocus={() => (focusRef.current = 'body')}
                onChange={(e) => updateStep(i, 'body', e.target.value)}
              />
            </div>
          ))}
          <div className="row">
            <button className="btn btn-secondary btn-sm" onClick={addStep}>
              + Add follow-up step
            </button>
            <button className="btn btn-secondary btn-sm" onClick={saveSequence}>
              Save sequence
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => renderPreview()}>
              Preview
            </button>
            <span className="spacer" />
            <button className="btn btn-sm" onClick={send} disabled={sending}>
              {sending ? 'Working...' : dryRun ? 'Dry run' : 'Send to selected'}
            </button>
          </div>
          {resumeName ? (
            <p className="tag" style={{ marginTop: 10, color: 'var(--green)' }}>
              Attached resume: {resumeName}
            </p>
          ) : (
            <p className="tag" style={{ marginTop: 10, color: 'var(--amber)' }}>
              No resume uploaded - attach one in Settings.
            </p>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Recipients ({eligible.length} eligible)</h3>
          <div className="row" style={{ marginBottom: 10 }}>
            <label className="checkbox-label">
              <input type="checkbox" checked={selected.size === eligible.length && eligible.length > 0} onChange={toggleAll} />
              Select all
            </label>
            <select className="select" style={{ maxWidth: 180, marginLeft: 10 }} value={stepFilter} onChange={(e) => { setStepFilter(e.target.value); setSelected(new Set()); }}>
              <option value="next">Next step due</option>
              <option value="all">All pending steps</option>
              <option value="step1">Step 1 (never emailed)</option>
            </select>
            <span className="tag">{selected.size} selected</span>
          </div>
          <div className="card" style={{ padding: 0, maxHeight: 300, overflowY: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 30 }}></th>
                  <th>Company</th>
                  <th>Next step</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map(({ c, step }) => (
                  <tr key={c.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.has(c.id)}
                        onChange={() =>
                          setSelected((s) => {
                            const n = new Set(s);
                            if (n.has(c.id)) n.delete(c.id);
                            else n.add(c.id);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td>
                      <strong>{c.name}</strong>
                      {c.jobTitle && <div className="tag">{c.jobTitle}</div>}
                    </td>
                    <td>
                      <span className="tag" style={{ color: 'var(--accent-2)' }}>step {step + 1}</span>
                      {c.guessedEmails?.length ? (
                        <span className="tag" style={{ color: 'var(--amber)' }} title="MX-guessed email - verify first">guess</span>
                      ) : null}
                    </td>
                    <td>
                      <span className={`badge badge-${c.status}`}>{c.status}</span>
                    </td>
                  </tr>
                ))}
                {eligible.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-dim)', padding: 24 }}>
                      No eligible companies for this filter. Add companies with emails first, or pick "All pending steps".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <label className="checkbox-label">
              <input type="checkbox" checked={attachResume} onChange={(e) => setAttachResume(e.target.checked)} />
              Attach resume
            </label>
            <label className="checkbox-label">
              <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
              Dry run
            </label>
            <label className="checkbox-label" title="Emails are AI-written from your resume (enabled in Settings). Actual sends use it automatically when configured.">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
              AI personalize
            </label>
            <label>
              Delay (ms)
              <input className="input" type="number" min={500} value={delayMs} onChange={(e) => setDelayMs(Number(e.target.value))} style={{ width: 90, marginLeft: 6 }} />
            </label>
          </div>
          <p className="tag" style={{ marginTop: 10 }}>
            Daily cap: {dailyCap} · sent today (live): {emailedToday}
          </p>

          <div className="field" style={{ marginTop: 14 }}>
            <label>Send a test to your own address</label>
            <div className="row">
              <input className="input" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@gmail.com" style={{ maxWidth: 260 }} />
              <button className="btn btn-secondary btn-sm" onClick={sendTest}>
                Send test
              </button>
            </div>
          </div>
        </div>
      </div>

      {preview && (
        <div className="card" style={{ marginTop: 18 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Preview {previewCompany?.name ? `for ${previewCompany.name}` : ''}</h3>
            <span className="spacer" />
            <button className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>
              Close
            </button>
          </div>
          <div className="tag" style={{ marginBottom: 8 }}>Subject: {preview.subject}</div>
          <pre className="email-preview">{preview.body}</pre>
        </div>
      )}

      <div className="card" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Send history</h3>
        {runningBatch && (
          <div style={{ marginBottom: 14 }}>
            <div className="row" style={{ marginBottom: 6 }}>
              <strong>Batch running...</strong>
              <span className="tag">{runningBatch.sent} ok / {runningBatch.failed} failed / {runningBatch.total}</span>
            </div>
            <div className="progress-bar">
              <div style={{ width: `${Math.round((runningBatch.sent / runningBatch.total) * 100)}%` }} />
            </div>
          </div>
        )}
        {log.length === 0 ? (
          <p className="empty">No sends yet.</p>
        ) : (
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {log.map((b) => (
              <div key={b.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{b.dryRun ? 'Dry run' : 'Live send'}</strong> · {b.total} recipients ·{' '}
                    <span className="mono">{new Date(b.startedAt).toLocaleString()}</span>
                  </div>
                  <span className={`badge badge-${b.status === 'done' ? 'replied' : b.status === 'error' ? 'rejected' : 'queued'}`}>
                    {b.status}
                  </span>
                </div>
                {b.error && <div className="mono" style={{ color: 'var(--red)' }}>{b.error}</div>}
                {b.items.slice(0, 8).map((it, i) => (
                  <div key={i} className="mono" style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>
                    {it.status === 'failed' ? '✕' : it.status === 'dry-run' ? '·' : '✓'} {it.companyName} → {it.to}
                    {it.step ? ` (step ${it.step})` : ''}
                    {it.error ? ` (${it.error})` : ''}
                  </div>
                ))}
                {b.items.length > 8 && <div className="tag">+{b.items.length - 8} more</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  function updateStep(i: number, key: keyof SequenceStep, value: string | number) {
    setSequences((seq) => seq.map((s, idx) => (idx === i ? { ...s, [key]: value } : s)));
  }
  function addStep() {
    setSequences((seq) => [
      ...seq,
      {
        id: `step${seq.length + 1}`,
        delayDays: seq[seq.length - 1]?.delayDays || 5,
        subject: 'Re: Internship Application - Android Developer at {company}',
        body: `Hi {contact_name} or the {company} hiring team,\n\nI sent a note last week about the {role} at {company}. I wanted to follow up in case it slipped through - I'm a native Android developer (Kotlin, Jetpack Compose, MVVM) with apps on the Play Store.\n\nMy resume is attached. Happy to hop on a quick call whenever is convenient.\n\nThanks,\n[Your Name]`
      }
    ]);
  }
  function removeStep(i: number) {
    setSequences((seq) => seq.filter((_, idx) => idx !== i));
  }
  async function saveSequence() {
    try {
      const r = await api.saveSequences(sequences);
      setSequences(r.sequences);
      toast('Sequence saved', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  }
}
