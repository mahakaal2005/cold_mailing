const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const MAX_LOG_BATCHES = 100;

const DEFAULT_SETTINGS = {
  smtp: {
    host: '',
    port: 587,
    secure: false,
    user: '',
    pass: '',
    fromName: '',
    fromEmail: ''
  },
  search: {
    serpApiKey: '',
    tavilyKey: '',
    hunterKey: '',
    kickboxKey: '',
    firecrawlApiKey: '',
    remoteOnly: true,
    maxResults: 30
  },
  sending: {
    delayMs: 15000,
    dryRun: true,
    dailyCap: 45
  },
  ai: {
    enabled: false,
    provider: 'groq',
    apiKey: '',
    model: '',
    baseUrl: ''
  }
};

const DEFAULT_BODY_1 = `Hi {contact_name} or the {company} hiring team,

I'm writing to express my interest in the {role} at {company}. I'm a computer science student focused on native Android development, and I've built and shipped several Kotlin apps.

I came across {company} through your recent posting for {role}. I'm especially interested in {company} because your work aligns with my focus on building clean, performant Android applications.

A few highlights of my background:
- Native Android development with Kotlin, Jetpack Compose, MVVM, and Material Design
- Apps published on the Google Play Store
- Experience with REST APIs, Room, Coroutines/Flow, and Firebase

I've attached my resume for your consideration and would love to discuss how I can contribute to {company}. Even if the current {role} is filled, I'd appreciate being considered for future Android internship openings.

Thank you for your time.

Best regards,
[Your Name]
[Phone] | [Email] | [LinkedIn] | [Portfolio/GitHub]`;

const DEFAULT_BODY_2 = `Hi {contact_name} or the {company} hiring team,

I sent a note last week about the {role} at {company}. I wanted to follow up in case it slipped through - I'm a native Android developer (Kotlin, Jetpack Compose, MVVM) with apps on the Play Store, and I'd love the chance to contribute as an intern.

My resume is attached in case it's useful. Happy to hop on a quick call whenever is convenient.

Thanks for your time,
[Your Name]`;

const DEFAULT_SEQUENCES = [
  { id: 'step1', delayDays: 0, subject: 'Internship Application: Android Developer (Native) at {company}', body: DEFAULT_BODY_1 },
  { id: 'step2', delayDays: 5, subject: 'Re: Internship Application - Android Developer at {company}', body: DEFAULT_BODY_2 }
];

function defaultDb() {
  return {
    companies: [],
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    sequences: JSON.parse(JSON.stringify(DEFAULT_SEQUENCES)),
    emailLog: [],
    resume: null,
    aiCache: {}
  };
}

let db = null;
let writeQueue = Promise.resolve();

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function load() {
  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      db = { ...defaultDb(), ...parsed };
      db.settings = {
        smtp: { ...DEFAULT_SETTINGS.smtp, ...(parsed.settings && parsed.settings.smtp) },
        search: { ...DEFAULT_SETTINGS.search, ...(parsed.settings && parsed.settings.search) },
        sending: { ...DEFAULT_SETTINGS.sending, ...(parsed.settings && parsed.settings.sending) },
        ai: { ...DEFAULT_SETTINGS.ai, ...(parsed.settings && parsed.settings.ai) }
      };
      db.sequences = normalizeSequences(parsed.sequences || (parsed.emailTemplates ? legacySequences(parsed.emailTemplates) : null));
    } catch (e) {
      console.error('[store] db.json is corrupted:', e.message);
      const backup = `${DB_FILE}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(DB_FILE, backup);
        console.error(`[store] moved corrupted file to ${backup}`);
      } catch (e2) {
        console.error('[store] could not back up corrupted file', e2.message);
      }
      db = defaultDb();
    }
  } else {
    db = defaultDb();
  }
  db.emailLog = Array.isArray(db.emailLog) ? db.emailLog : [];
  if (db.emailLog.length > MAX_LOG_BATCHES) {
    db.emailLog = db.emailLog.slice(-MAX_LOG_BATCHES);
  }
  db.companies = Array.isArray(db.companies) ? db.companies : [];
  return db;
}

function normalizeSequences(seq) {
  if (!Array.isArray(seq) || seq.length === 0) return JSON.parse(JSON.stringify(DEFAULT_SEQUENCES));
  return seq.map((s, i) => ({
    id: s.id || `step${i + 1}`,
    delayDays: Number(s.delayDays) || 0,
    subject: typeof s.subject === 'string' ? s.subject : '',
    body: typeof s.body === 'string' ? s.body : ''
  }));
}

function legacySequences(emailTemplates) {
  return [
    {
      id: 'step1',
      delayDays: 0,
      subject: emailTemplates.subject || DEFAULT_SEQUENCES[0].subject,
      body: emailTemplates.body || DEFAULT_SEQUENCES[0].body
    }
  ];
}

function persist() {
  writeQueue = writeQueue.then(
    () =>
      new Promise((resolve) => {
        try {
          ensureDirs();
          const tmp = DB_FILE + '.tmp';
          fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
          fs.renameSync(tmp, DB_FILE);
        } catch (e) {
          console.error('[store] persist failed', e.message);
        }
        resolve();
      })
  );
  return writeQueue;
}

function save() {
  return persist();
}

function getDb() {
  return db;
}

module.exports = { load, save, getDb, DATA_DIR, UPLOAD_DIR, DEFAULT_SETTINGS, DEFAULT_SEQUENCES, MAX_LOG_BATCHES };
