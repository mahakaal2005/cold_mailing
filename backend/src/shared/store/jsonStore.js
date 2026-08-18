const fs = require('fs');
const path = require('path');

function createJsonStore({ getFile, defaultData }) {
  let data = null;
  let writeQueue = Promise.resolve();

  function ensureDir(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }

  function load() {
    const file = getFile();
    ensureDir(file);
    if (fs.existsSync(file)) {
      try {
        data = { ...defaultData(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
      } catch (e) {
        console.error(`[jsonStore] ${file} is corrupted:`, e.message);
        const backup = `${file}.corrupt-${Date.now()}`;
        try {
          fs.renameSync(file, backup);
        } catch (e2) {
          console.error('[jsonStore] could not back up corrupted file', e2.message);
        }
        data = defaultData();
      }
    } else {
      data = defaultData();
    }
    return data;
  }

  function persist() {
    writeQueue = writeQueue.then(
      () =>
        new Promise((resolve) => {
          try {
            const file = getFile();
            ensureDir(file);
            const tmp = `${file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
            fs.renameSync(tmp, file);
          } catch (e) {
            console.error('[jsonStore] persist failed', e.message);
          }
          resolve();
        })
    );
    return writeQueue;
  }

  function getData() {
    return data;
  }

  return { load, persist, getData };
}

module.exports = { createJsonStore };
