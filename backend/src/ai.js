const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getDb, save } = require('./store');

// Resume text extraction ------------------------------------------------------

function extractResumeText() {
  const resume = getDb().resume;
  if (!resume || !resume.path || !fs.existsSync(resume.path)) return '';
  const ext = path.extname(resume.storedName || resume.filename || '').toLowerCase();
  try {
    if (ext === '.pdf') {
      const pdfParse = require('pdf-parse');
      const buf = fs.readFileSync(resume.path);
      return pdfParse(buf).then((data) => (data.text || '').slice(0, 8000)).catch(() => '');
    }
    if (ext === '.docx') {
      const mammoth = require('mammoth');
      return mammoth
        .extractRawText({ path: resume.path })
        .then((r) => (r.value || '').slice(0, 8000))
        .catch(() => '');
    }
  } catch (e) {
    console.error('[ai] resume text extraction failed', e.message);
  }
  return Promise.resolve('');
}

// Config helpers --------------------------------------------------------------

function aiConfig() {
  return getDb().settings.ai || { enabled: false, provider: 'groq', apiKey: '', model: '', baseUrl: '' };
}

function isConfigured() {
  const cfg = aiConfig();
  return cfg.enabled && !!cfg.apiKey;
}

const PROVIDER_META = {
  groq: { base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  google: { base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' },
  anthropic: { base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514' },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }
};

function resolveConfig() {
  const cfg = aiConfig();
  const meta = PROVIDER_META[cfg.provider] || PROVIDER_META.groq;
  return {
    provider: cfg.provider || 'groq',
    apiKey: cfg.apiKey || '',
    model: cfg.model || meta.model,
    baseUrl: (cfg.baseUrl || meta.base).replace(/\/+$/, '')
  };
}

function buildPrompt({ company, step, resumeText, stepNumber, totalSteps }) {
  const role = company.jobTitle || 'the internship';
  const companyName = company.name || 'your company';
  const highlights = resumeText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 40);
  const resumeSnippet = highlights.length ? highlights.join('\n') : '(no resume text available - keep it generic)';

  const isFollowUp = stepNumber > 1;
  const goal = isFollowUp
    ? `This is a follow-up (step ${stepNumber} of ${totalSteps}). Reference that you previously applied and politely nudge for a response.`
    : 'This is the first outreach email. Introduce yourself, connect your background to the specific role, and ask about next steps.';

  return `You write personalized, professional cold emails for software engineering internship applications. Write for the role the candidate is applying to, referencing specific details from the candidate's resume so the email feels tailored, never generic.

COMPANY: ${companyName}
ROLE: ${role}
LOCATION: ${company.location || 'not specified'}

CANDIDATE RESUME (verbatim excerpt):
${resumeSnippet}

CONTEXT: ${goal}
Keep the body under 130 words. Do not use placeholder tokens like {company} or {role}. Sign off with just "Best regards," and nothing after it (the app adds the signature). The resume is attached to the email, so say the resume is attached.

Respond with ONLY a valid JSON object in this exact shape:
{"subject": "...", "body": "..."}`;
}

// Provider calls --------------------------------------------------------------

async function callProvider(provider, model, apiKey, baseUrl, prompt) {
  if (provider === 'google') {
    const res = await fetch(
      `${baseUrl}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(45000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  if (provider === 'anthropic') {
    const res = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 700,
        system: 'You only respond with valid JSON.',
        messages: [{ role: 'user', content: prompt }]
      })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Anthropic ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    return data?.content?.map((c) => c.text || '').join('') || '';
  }

  // groq + openai-compatible share the OpenAI chat completions shape.
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      messages: [
        { role: 'system', content: 'You only respond with valid JSON.' },
        { role: 'user', content: prompt }
      ]
    })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`${provider} ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

function parseEmailOutput(text) {
  let json = (text || '').trim();
  const fence = json.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) json = fence[1].trim();
  const brace = json.indexOf('{');
  const endBrace = json.lastIndexOf('}');
  if (brace >= 0 && endBrace > brace) json = json.slice(brace, endBrace + 1);
  const parsed = JSON.parse(json);
  const subject = String(parsed.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  const body = String(parsed.body || '').trim().slice(0, 4000);
  if (!subject || !body) throw new Error('AI response missing subject or body');
  return { subject, body };
}

// Caching ---------------------------------------------------------------------

function cacheKey(company, stepId, resumeText) {
  const hash = crypto.createHash('sha1').update(resumeText || '').digest('hex').slice(0, 12);
  return `${company.id || company.name}:${stepId}:${hash}`;
}

function cacheGet(key) {
  const cache = getDb().aiCache || {};
  const entry = cache[key];
  if (!entry) return null;
  // Expire entries older than 7 days.
  if (Date.now() - (entry.at || 0) > 7 * 24 * 60 * 60 * 1000) return null;
  return entry;
}

function cacheSet(key, value) {
  const db = getDb();
  if (!db.aiCache) db.aiCache = {};
  db.aiCache[key] = { ...value, at: Date.now() };
  const keys = Object.keys(db.aiCache);
  if (keys.length > 400) {
    const oldest = keys.sort((a, b) => (db.aiCache[a].at || 0) - (db.aiCache[b].at || 0)).slice(0, keys.length - 400);
    for (const k of oldest) delete db.aiCache[k];
  }
}

// Public API ------------------------------------------------------------------

async function generateEmail({ company, step, resumeText, stepNumber = 1, totalSteps = 1 }) {
  const cfg = aiConfig();
  if (!cfg.enabled || !cfg.apiKey) return null;

  const stepId = (step && step.id) || 'step';
  const key = cacheKey(company, stepId, resumeText);
  const cached = cacheGet(key);
  if (cached && cached.subject && cached.body) return cached;

  const prompt = buildPrompt({ company, step, resumeText, stepNumber, totalSteps });
  try {
    const { provider, model, apiKey, baseUrl } = resolveConfig();
    const raw = await callProvider(provider, model, apiKey, baseUrl, prompt);
    const out = parseEmailOutput(raw);
    cacheSet(key, out);
    return out;
  } catch (e) {
    console.error('[ai] generation failed (falling back to template):', e.message);
    return null;
  }
}

// Verification of user-supplied config (used by the Settings "Test" button).
async function testConfig({ company, step, resumeText }) {
  const { provider, model, apiKey, baseUrl } = resolveConfig();
  if (!apiKey) throw new Error('No API key configured. Add your key in Settings first.');
  const prompt = buildPrompt({
    company: company || { name: 'Acme Corp', jobTitle: 'Software Engineering Intern' },
    step,
    resumeText: resumeText || '(no resume text - generic sample)',
    stepNumber: 1,
    totalSteps: 2
  });
  const raw = await callProvider(provider, model, apiKey, baseUrl, prompt);
  return parseEmailOutput(raw);
}

module.exports = { extractResumeText, generateEmail, testConfig, isConfigured, aiConfig };
