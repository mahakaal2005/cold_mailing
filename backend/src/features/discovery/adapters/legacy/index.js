const { searchRemotive } = require('./remotive');
const { searchHackerNews } = require('./hn');

const DEFAULT_QUERY = 'software engineer intern';

function wrap(id, searchFn) {
  return {
    id,
    async fetchPostings({ query = DEFAULT_QUERY, maxResults = 50 } = {}) {
      const found = await searchFn(query, { maxResults });
      return found.map((j) => ({
        companyName: j.name || j.company || '',
        title: j.title || j.jobTitle || '',
        applyUrl: j.jobUrl || j.website || '',
        listingUrl: j.jobUrl || j.website || '',
        location: j.location || '',
        remote: j.remote !== false,
        postedAt: j.postedAt,
        type: /intern/i.test(j.title || '') ? 'internship' : 'full-time'
      }));
    }
  };
}

const legacyAdapters = [wrap('remotive', searchRemotive), wrap('hn', searchHackerNews)];

module.exports = { legacyAdapters };
