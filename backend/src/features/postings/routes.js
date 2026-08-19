const router = require('express').Router();
const store = require('./store');

router.get('/', (req, res) => {
  const { status, source, q } = req.query;
  res.json({ postings: store.list({ status, source, q }) });
});

router.patch('/:id', async (req, res) => {
  try {
    const posting = store.setStatus(req.params.id, req.body.status);
    await store.persist();
    res.json({ posting });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
