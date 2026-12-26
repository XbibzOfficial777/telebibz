'use strict';

/**
 * Execute independent updates concurrently while keeping a session key ordered.
 * Both active work and the waiting queue are bounded: a flood must fail fast
 * (so webhook callers can return 503 and Telegram can retry) instead of
 * growing memory without limit.
 */
class UpdateQueueFullError extends Error {
  constructor(maxPendingUpdates) {
    super(`TeleBibz: antrean update penuh (maks ${maxPendingUpdates} menunggu)`);
    this.name = 'UpdateQueueFullError';
    this.code = 'TELEBIBZ_UPDATE_QUEUE_FULL';
    this.maxPendingUpdates = maxPendingUpdates;
  }
}

class UpdateProcessor {
  constructor(maxConcurrentUpdates = 256, maxPendingUpdates = 4096) {
    this.maxConcurrentUpdates = maxConcurrentUpdates;
    this.maxPendingUpdates = maxPendingUpdates;
    this.active = 0;
    this.pendingCount = 0;
    this.ready = [];
    this.queuedByKey = new Map();
    this.activeKeys = new Set();
  }

  canAccept() {
    return this.pendingCount < this.maxPendingUpdates;
  }

  process(key, handler) {
    if (!this.canAccept()) return Promise.reject(new UpdateQueueFullError(this.maxPendingUpdates));
    return new Promise((resolve, reject) => {
      const task = { key: normalizeKey(key), handler, resolve, reject };
      this.pendingCount++;
      if (task.key !== undefined && this.activeKeys.has(task.key)) {
        const queue = this.queuedByKey.get(task.key) || [];
        queue.push(task);
        this.queuedByKey.set(task.key, queue);
      } else {
        this.ready.push(task);
      }
      this._drain();
    });
  }

  _drain() {
    while (this.active < this.maxConcurrentUpdates && this.ready.length) {
      const task = this.ready.shift();
      this.pendingCount--;
      if (task.key !== undefined) this.activeKeys.add(task.key);
      this.active++;

      Promise.resolve()
        .then(task.handler)
        .then(
          (value) => task.resolve(value),
          (error) => task.reject(error),
        )
        .then(() => {
          this.active--;
          if (task.key !== undefined) {
            this.activeKeys.delete(task.key);
            const queue = this.queuedByKey.get(task.key);
            if (queue && queue.length) {
              this.ready.push(queue.shift());
              if (!queue.length) this.queuedByKey.delete(task.key);
            }
          }
          this._drain();
        });
    }
  }
}

function normalizeKey(key) {
  if (key === undefined) return undefined;
  if (key === null) return 'null:null';
  const type = typeof key;
  if (!['string', 'number', 'bigint', 'boolean'].includes(type)) return undefined;
  return `${type}:${String(key)}`;
}

module.exports = { UpdateProcessor, UpdateQueueFullError };
