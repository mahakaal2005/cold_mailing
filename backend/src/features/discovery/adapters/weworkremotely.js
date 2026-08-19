const FEED_URL = 'https://weworkremotely.com/categories/remote-programming-jobs.rss';

function extractItems(xml) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml))) {
    const block = m[1];
    const title = ((block.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || block.match(/<title>(.*?)<\/title>/) || [, ''])[1] || '').trim();
    const link = ((block.match(/<link>(.*?)<\/link>/) || [, ''])[1] || '').trim();
    const pubDate = ((block.match(/<pubDate>(.*?)<\/pubDate>/) || [, ''])[1] || '').trim();
    items.push({ title, link, pubDate });
  }
  return items;
}

async function fetchPostings({ fetchImpl = fetch } = {}) {
  const res = await fetchImpl(FEED_URL, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`weworkremotely feed returned ${res.status}`);
  const xml = await res.text();
  return extractItems(xml).map((it) => {
    const parts = it.title.split(':');
    const companyName = parts.length > 1 ? parts[0].trim() : '';
    const title = parts.length > 1 ? parts.slice(1).join(':').trim() : it.title;
    return {
      companyName,
      title,
      listingUrl: it.link,
      applyUrl: it.link,
      postedAt: it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString(),
      remote: true,
      type: /intern/i.test(title) ? 'internship' : 'full-time'
    };
  });
}

const id = 'weworkremotely';
module.exports = { id, fetchPostings, extractItems };
