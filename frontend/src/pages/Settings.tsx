import { useEffect, useState } from 'react';
import { api } from '../api';
import { ResumeInfo, SequenceStep, Settings as SettingsType } from '../types';
import { useToast, errMsg } from '../toast';

export default function Settings() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [sequences, setSequences] = useState<SequenceStep[]>([{ id: 'step1', delayDays: 0, subject: '', body: '' }]);
  const [resume, setResume] = useState<ResumeInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [testOut, setTestOut] = useState<{ subject: string; body: string } | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((r) => {
        setSettings(r.settings);
        setSequences(r.sequences);
        setResume(r.resume);
      })
      .catch((e) => toast(errMsg(e), 'error'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await api.saveSettings(settings);
      toast('Settings saved', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveSequence = async () => {
    try {
      const r = await api.saveSequences(sequences);
      setSequences(r.sequences);
      toast('Sequence saved', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const set = (section: 'smtp' | 'search' | 'sending' | 'ai', key: string, value: unknown) =>
    setSettings((s) => {
      if (!s) return s;
      const sectionObj = s[section] as Record<string, unknown>;
      return { ...s, [section]: { ...sectionObj, [key]: value } } as SettingsType;
    });

  const uploadResume = async (file: File) => {
    try {
      const r = await api.uploadResume(file);
      setResume(r.resume);
      toast('Resume uploaded', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const updateStep = (i: number, key: keyof SequenceStep, value: string | number) =>
    setSequences((seq) => seq.map((s, idx) => (idx === i ? { ...s, [key]: value } : s)));
  const addStep = () =>
    setSequences((seq) => [
      ...seq,
      { id: `step${seq.length + 1}`, delayDays: 5, subject: '', body: '' }
    ]);
  const removeStep = (i: number) => setSequences((seq) => seq.filter((_, idx) => idx !== i));

  if (!settings) return <div className="empty">Loading...</div>;

  const pass = (has: boolean) => ({
    value: has ? '' : '',
    placeholder: has ? '******** (saved - leave blank to keep)' : ''
  });

  return (
    <div>
      <h1 className="page-title">Settings</h1>
      <p className="page-sub">SMTP credentials, search API keys, email sequence, resume, and sending defaults.</p>

      <div className="grid grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>SMTP (email sending)</h3>
          <div className="grid grid-2">
            <div className="field">
              <label>Host</label>
              <input className="input" value={settings.smtp.host} onChange={(e) => set('smtp', 'host', e.target.value)} placeholder="smtp.gmail.com" />
            </div>
            <div className="field">
              <label>Port</label>
              <input className="input" type="number" value={settings.smtp.port} onChange={(e) => set('smtp', 'port', Number(e.target.value))} />
            </div>
          </div>
          <div className="grid grid-2">
            <div className="field">
              <label>Username</label>
              <input className="input" value={settings.smtp.user} onChange={(e) => set('smtp', 'user', e.target.value)} />
            </div>
            <div className="field">
              <label>Password / app password</label>
              <input
                className="input"
                type="password"
                value={settings.smtp.pass}
                placeholder={settings.hasSmtpPass ? '******** (saved - leave blank to keep)' : ''}
                onChange={(e) => set('smtp', 'pass', e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-2">
            <div className="field">
              <label>From name</label>
              <input className="input" value={settings.smtp.fromName} onChange={(e) => set('smtp', 'fromName', e.target.value)} placeholder="Jane Doe" />
            </div>
            <div className="field">
              <label>From email</label>
              <input className="input" value={settings.smtp.fromEmail} onChange={(e) => set('smtp', 'fromEmail', e.target.value)} placeholder="you@gmail.com" />
            </div>
          </div>
          <label className="checkbox-label">
            <input type="checkbox" checked={settings.smtp.secure} onChange={(e) => set('smtp', 'secure', e.target.checked)} />
            Use SSL/TLS (465)
          </label>
          <p className="tag" style={{ marginTop: 10 }}>
            Tip: for Gmail, enable 2FA and use an app password.
          </p>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Resume (attached to emails)</h3>
          {resume ? (
            <div>
              <p>
                <strong>{resume.filename}</strong>
                <span className="tag">{(resume.size / 1024).toFixed(0)} KB</span>
              </p>
              <div className="row">
                <a className="btn btn-secondary btn-sm" href="/api/resume/download" download>
                  Download
                </a>
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  Replace
                  <input type="file" accept=".pdf,.docx,.doc" hidden onChange={(e) => e.target.files?.[0] && uploadResume(e.target.files[0])} />
                </label>
              </div>
            </div>
          ) : (
            <label className="btn" style={{ cursor: 'pointer' }}>
              Upload resume (PDF/DOCX)
              <input type="file" accept=".pdf,.docx,.doc" hidden onChange={(e) => e.target.files?.[0] && uploadResume(e.target.files[0])} />
            </label>
          )}
          <hr style={{ borderColor: 'var(--border)', margin: '20px 0' }} />
          <h3 style={{ marginTop: 0 }}>Sending defaults</h3>
          <div className="grid grid-2">
            <div className="field">
              <label>Delay between emails (ms)</label>
              <input className="input" type="number" min={500} value={settings.sending.delayMs} onChange={(e) => set('sending', 'delayMs', Number(e.target.value))} />
            </div>
            <div className="field">
              <label>Daily cap (live sends)</label>
              <input className="input" type="number" min={1} value={settings.sending.dailyCap} onChange={(e) => set('sending', 'dailyCap', Number(e.target.value))} />
            </div>
          </div>
          <label className="checkbox-label">
            <input type="checkbox" checked={settings.sending.dryRun} onChange={(e) => set('sending', 'dryRun', e.target.checked)} />
            Dry run by default (never send real emails)
          </label>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Discovery / deep-web research keys</h3>
          <p style={{ color: 'var(--text-dim)' }}>
            Remotive and Arbeitnow work for free. SerpAPI (Google Jobs) and Tavily unlock deep-web research. Hunter.io
            helps find contact emails, Kickbox verifies them. Keys stay in your backend.
          </p>
          <div className="field">
            <label>SerpAPI key (Google Jobs)</label>
            <input className="input" {...pass(!!settings.hasSerpApiKey)} onChange={(e) => set('search', 'serpApiKey', e.target.value)} placeholder={settings.hasSerpApiKey ? '******** (saved - leave blank to keep)' : 'serpapi_...'} />
          </div>
          <div className="field">
            <label>Tavily key</label>
            <input className="input" {...pass(!!settings.hasTavilyKey)} onChange={(e) => set('search', 'tavilyKey', e.target.value)} placeholder={settings.hasTavilyKey ? '******** (saved - leave blank to keep)' : 'tvly-...'} />
          </div>
          <div className="field">
            <label>Hunter.io key (email finder)</label>
            <input className="input" {...pass(!!settings.hasHunterKey)} onChange={(e) => set('search', 'hunterKey', e.target.value)} placeholder={settings.hasHunterKey ? '******** (saved - leave blank to keep)' : 'hunter_...'} />
          </div>
          <div className="field">
            <label>Kickbox key (email verification)</label>
            <input className="input" {...pass(!!settings.hasKickboxKey)} onChange={(e) => set('search', 'kickboxKey', e.target.value)} placeholder={settings.hasKickboxKey ? '******** (saved - leave blank to keep)' : 'kickbox_...'} />
          </div>
          <div className="grid grid-2">
            <label className="checkbox-label">
              <input type="checkbox" checked={settings.search.remoteOnly} onChange={(e) => set('search', 'remoteOnly', e.target.checked)} />
              Remote-first discovery
            </label>
            <div className="field">
              <label>Max results</label>
              <input className="input" type="number" value={settings.search.maxResults} onChange={(e) => set('search', 'maxResults', Number(e.target.value))} />
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>AI personalized emails</h3>
          <p style={{ color: 'var(--text-dim)' }}>
            Writes each email from your resume and the company's actual role, instead of a generic template. You provide
            your own LLM API key (Groq is free and fast). If AI fails or is disabled, emails fall back to the sequence
            template automatically.
          </p>
          <label className="checkbox-label">
            <input type="checkbox" checked={settings.ai.enabled} onChange={(e) => set('ai', 'enabled', e.target.checked)} />
            Enable AI personalization
          </label>
          <div className="field">
            <label>Provider</label>
            <select className="input" value={settings.ai.provider} onChange={(e) => set('ai', 'provider', e.target.value)}>
              <option value="groq">Groq (free tier, fast)</option>
              <option value="google">Google Gemini</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="openai">OpenAI-compatible (custom)</option>
            </select>
          </div>
          <div className="field">
            <label>API key</label>
            <input
              className="input"
              type="password"
              value={settings.ai.apiKey}
              onChange={(e) => set('ai', 'apiKey', e.target.value)}
              placeholder={settings.hasAiKey ? '******** (saved - leave blank to keep)' : 'gsk_..., sk-..., AIza...'}
            />
          </div>
          <div className="grid grid-2">
            <div className="field">
              <label>Model (blank = provider default)</label>
              <input className="input" value={settings.ai.model} onChange={(e) => set('ai', 'model', e.target.value)} placeholder="llama-3.3-70b-versatile / gemini-2.0-flash / claude / gpt-4o-mini" />
            </div>
            <div className="field">
              <label>Base URL (custom provider only)</label>
              <input className="input" value={settings.ai.baseUrl} onChange={(e) => set('ai', 'baseUrl', e.target.value)} placeholder="https://api.openai.com/v1" />
            </div>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                try {
                  setSaving(true);
                  await api.saveSettings(settings);
                  setSaving(false);
                  const r = await api.testAi();
                  toast('AI works! Sample generated.', 'success');
                  setTestOut(r);
                } catch (e) {
                  setSaving(false);
                  toast(errMsg(e), 'error');
                }
              }}
            >
              {saving ? 'Saving & testing...' : 'Save & Test AI'}
            </button>
            {testOut && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTestOut(null)}>
                Clear sample
              </button>
            )}
          </div>
          {testOut && (
            <div style={{ marginTop: 10, border: '1px solid var(--border)', borderRadius: 10, padding: 10, fontSize: 13 }}>
              <strong>{testOut.subject}</strong>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: '8px 0 0', color: 'var(--text-dim)' }}>{testOut.body}</pre>
            </div>
          )}
          <p className="tag" style={{ marginTop: 10 }}>
            Tip: try Groq's free llama-3.3-70b first. The key is stored server-side and never leaves your backend.
          </p>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Email sequence</h3>
          <p style={{ color: 'var(--text-dim)', marginBottom: 10 }}>
            Step 1 is the initial email; follow-ups are sent after the delay window once previous emails were sent.
          </p>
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
                  placeholder={`Step ${i + 1} subject - use {company}, {role}, {first_name}`}
                  onChange={(e) => updateStep(i, 'subject', e.target.value)}
                />
              </div>
              <textarea
                className="textarea"
                rows={i === 0 ? 8 : 5}
                value={step.body}
                placeholder={`Step ${i + 1} body`}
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
          </div>
        </div>
      </div>

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </div>
    </div>
  );
}
