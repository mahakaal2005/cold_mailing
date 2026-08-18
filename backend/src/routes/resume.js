const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { getDb, save, UPLOAD_DIR } = require('../store');

const ALLOWED_MIME = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `resume_${Date.now()}_${safe}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      const ext = path.extname(file.originalname).toLowerCase();
      if (['.pdf', '.doc', '.docx'].includes(ext)) return cb(null, true);
      return cb(new Error('Only PDF or Word (.doc/.docx) resumes are allowed'));
    }
    cb(null, true);
  }
});

router.get('/', (req, res) => {
  res.json({ resume: getDb().resume });
});

router.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const db = getDb();
  if (db.resume && db.resume.path) {
    try {
      if (fs.existsSync(db.resume.path)) fs.unlinkSync(db.resume.path);
    } catch (e) {
      console.error('cleanup old resume failed', e.message);
    }
  }
  db.resume = {
    filename: req.file.originalname,
    storedName: req.file.filename,
    path: req.file.path,
    size: req.file.size,
    mime: req.file.mimetype,
    uploadedAt: new Date().toISOString()
  };
  await save();
  res.status(201).json({ resume: db.resume });
});

router.get('/download', (req, res) => {
  const db = getDb();
  if (!db.resume || !fs.existsSync(db.resume.path)) {
    return res.status(404).json({ error: 'No resume uploaded' });
  }
  res.download(db.resume.path, db.resume.filename);
});

const STORED_RE = /^resume_\d+_[A-Za-z0-9._-]+$/;

router.get('/download/:storedName', (req, res) => {
  const name = path.basename(req.params.storedName);
  if (!STORED_RE.test(name)) return res.status(400).json({ error: 'Invalid file name' });
  const file = path.join(UPLOAD_DIR, name);
  if (!file.startsWith(UPLOAD_DIR) || !fs.existsSync(file)) return res.status(404).json({ error: 'Not found' });
  res.download(file);
});

module.exports = router;
