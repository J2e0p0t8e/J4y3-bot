/**
 * Cache mémoire léger avec expiration automatique (TTL).
 *
 * Remplace l'ancien `Set` global qui reposait sur des `setTimeout` manuels
 * dispersés dans le code (source de fuites et de timers orphelins). Ici,
 * chaque clé porte sa propre date d'expiration et est purgée paresseusement
 * à la lecture, plus un balayage périodique borné.
 */
export class TTLCache {
  /**
   * @param {number} defaultTtlMs Durée de vie par défaut d'une entrée.
   * @param {number} maxSize Nombre maximal d'entrées (éviction FIFO au-delà).
   */
  constructor(defaultTtlMs = 60000, maxSize = 5000) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxSize = maxSize;
    this.store = new Map(); // key -> expiresAt (ms epoch)

    // Balayage périodique pour éviter d'accumuler des clés expirées jamais relues.
    this.sweepTimer = setInterval(() => this.sweep(), Math.max(30000, defaultTtlMs));
    if (typeof this.sweepTimer.unref === "function") this.sweepTimer.unref();
  }

  has(key) {
    if (key == null) return false;
    const expiresAt = this.store.get(key);
    if (expiresAt === undefined) return false;
    if (expiresAt <= Date.now()) {
      this.store.delete(key);
      return false;
    }
    return true;
  }

  add(key, ttlMs = this.defaultTtlMs) {
    if (key == null) return;
    if (this.store.size >= this.maxSize) {
      // Éviction de la plus ancienne entrée insérée (FIFO).
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, Date.now() + ttlMs);
  }

  delete(key) {
    this.store.delete(key);
  }

  sweep() {
    const now = Date.now();
    for (const [key, expiresAt] of this.store) {
      if (expiresAt <= now) this.store.delete(key);
    }
  }
}

// Cache global partagé pour la déduplication des messages / mediaKeys.
export const globalCache = new TTLCache(60000, 10000);
