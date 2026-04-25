export interface SessionState {
  id: string;
  data: Record<string, any>;
  expiresAt?: number; // Unix timestamp in seconds
}

export interface SessionStoreBackend {
  /** Get session state by ID */
  get(id: string): Promise<SessionState | null>;
  
  /** Create or update session state */
  set(id: string, state: SessionState, ttlSeconds?: number): Promise<void>;
  
  /** Delete a session */
  delete(id: string): Promise<void>;
  
  /** Update expiry for a session */
  expire(id: string, ttlSeconds: number): Promise<void>;
  
  /** Subscribe to events for this session ID */
  subscribe?(id: string, handler: (event: any) => void): Promise<() => void>;
  
  /** Publish an event to all subscribers of this session ID */
  publish?(id: string, event: any): Promise<void>;
  
  /** Distributed lock: Returns true if acquired, false if already locked */
  acquireLock?(id: string, lockKey: string, ttlSeconds: number): Promise<boolean>;
  
  /** Distributed lock: Release */
  releaseLock?(id: string, lockKey: string): Promise<void>;
}

export interface SessionStoreOptions {
  backend: SessionStoreBackend;
  ttl?: number; // Default TTL in seconds
  encryption?: {
    key: string; // 32-byte hex or base64 key
  };
  pubsub?: boolean;
  locks?: boolean;
}
