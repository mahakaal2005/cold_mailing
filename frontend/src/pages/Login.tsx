import { useState } from 'react';
import { api, setToken } from '../api';

export default function Login() {
  const [token, setTok] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.login(token.trim());
      setToken(token.trim());
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg)'
      }}
    >
      <form onSubmit={submit} className="card" style={{ width: 380 }}>
        <div className="logo" style={{ padding: '0 0 18px', fontSize: 22 }}>
          Intern<span>Radar</span>
        </div>
        <p style={{ color: 'var(--text-dim)', marginTop: 0 }}>
          This app is protected by an access token so no one else can send emails from your account. Enter the token
          printed in the backend console (it's also saved in <span className="mono">backend/data/auth.token</span>).
        </p>
        <div className="field">
          <label>Access token</label>
          <input className="input" type="password" value={token} onChange={(e) => setTok(e.target.value)} autoFocus />
        </div>
        {error && <p className="tag" style={{ color: 'var(--red)' }}>{error}</p>}
        <button className="btn" style={{ width: '100%' }} disabled={busy || !token.trim()}>
          {busy ? 'Checking...' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}
