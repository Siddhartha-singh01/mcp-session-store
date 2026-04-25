import type { SessionStoreBackend, SessionStoreOptions } from './types.js';
import { EncryptedBackendWrapper } from './encryption.js';

export class SessionStore {
  public backend: SessionStoreBackend;
  public ttl: number;

  constructor(options: SessionStoreOptions) {
    this.ttl = options.ttl || 86400; // 24 hours default
    
    let backend = options.backend;
    
    if (options.encryption?.key) {
      backend = new EncryptedBackendWrapper(backend, options.encryption.key);
    }
    
    if (options.pubsub && !backend.subscribe) {
      throw new Error('Requested pubsub but backend does not support it');
    }
    
    if (options.locks && !backend.acquireLock) {
      throw new Error('Requested locks but backend does not support it');
    }

    this.backend = backend;
  }
}

export function createSessionStore(options: SessionStoreOptions): SessionStore {
  return new SessionStore(options);
}

export * from './types.js';
