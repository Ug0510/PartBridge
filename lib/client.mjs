export function createGraphClient() {
  let worker;
  let sequence = 0;
  const pending = new Map();

  function failAll(error) {
    worker?.terminate();
    worker = undefined;
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    pending.clear();
  }

  function ensureWorker() {
    if (worker) return worker;
    const instance = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
    worker = instance;
    instance.addEventListener('error', () => {
      if (worker === instance) failAll(new Error('PartBridge could not load the repair catalog.'));
    });
    instance.addEventListener('message', ({ data }) => {
      const request = pending.get(data.id);
      if (worker !== instance || !request) return;
      if (data.failed) {
        failAll(new Error('PartBridge could not check that repair. Please try again.'));
        return;
      }
      pending.delete(data.id);
      clearTimeout(request.timer);
      request.resolve(data.result);
    });
    return worker;
  }

  function request(action, input) {
    return new Promise((resolve, reject) => {
      const instance = ensureWorker();
      const id = ++sequence;
      const timer = setTimeout(() => {
        failAll(new Error('The repair lookup timed out. Please try again.'));
      }, 25000);
      pending.set(id, { resolve, reject, timer });
      try {
        instance.postMessage({ id, action, input });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  }

  return {
    lookup: input => request('lookup', input),
    coverage: () => request('coverage'),
  };
}
