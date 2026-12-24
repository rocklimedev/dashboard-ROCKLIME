const { Worker } = require('node:worker_threads');
let active = 0;
module.exports = async function generate(job) {
  if (active >= 2)
    throw Object.assign(new Error('PDF workers busy. Try again shortly.'), { status: 503 });
  const worker = new Worker(require.resolve('../../workers/documentPdfWorker'), {
    workerData: job,
  });
  active++;
  let timeout;
  try {
    return await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('PDF generation timed out')), 120000);
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', () => reject(new Error('PDF worker stopped')));
    });
  } finally {
    clearTimeout(timeout);
    active--;
    await worker.terminate();
  }
};
