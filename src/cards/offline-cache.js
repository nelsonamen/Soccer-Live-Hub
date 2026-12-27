// Simple localStorage-based cache for sensor data
// Allows cards to display last-known state when integration is offline

const CACHE_KEY_PREFIX = 'soccer_live_hub_cache_';
const CACHE_SCHEMA_VERSION = 4;
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours
const _lastWritten = new Map(); // scoped entity key -> last payload and write time
const MAX_LAST_WRITTEN = 50;
const MAX_CACHE_ENTRIES = 50;

// A mixed team entity has a separate latest edition per competition. Keep
// the unfiltered feed separate even when its competition_code is the same.
function cacheId(entityId, config) {
  const slug = config?.league_slug;
  return slug ? entityId + '::' + slug : entityId;
}

function contextConflicts(data, expected) {
  const normalize = value => String(value ?? '').trim().toLowerCase();
  const fields = source => [
    source.config_entry_id, source.competition_id ?? source.league_id,
    source.league_slug ?? source.competition_code, source.league_name,
    source.season_id ?? source.season_year, source.season,
    source.season_start, source.season_end, source.team_id, source.team_name,
  ].map(normalize);
  const actual = fields(data);
  return fields(expected).some((value, i) => value && actual[i] && value !== actual[i]);
}

export class OfflineCache {
  static _cacheKeys() {
    return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter(key => key?.startsWith(CACHE_KEY_PREFIX));
  }

  static _prune() {
    try {
      const now = Date.now();
      const valid = [];
      for (const key of this._cacheKeys()) {
        try {
          const cached = JSON.parse(localStorage.getItem(key));
          if (cached?.schema !== CACHE_SCHEMA_VERSION || !Number.isFinite(cached?.timestamp) || now - cached.timestamp >= CACHE_DURATION) {
            localStorage.removeItem(key);
            _lastWritten.delete(key.slice(CACHE_KEY_PREFIX.length));
            continue;
          }
          valid.push({ key, timestamp: cached.timestamp });
        } catch (_error) {
          localStorage.removeItem(key);
          _lastWritten.delete(key.slice(CACHE_KEY_PREFIX.length));
        }
      }
      valid
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(MAX_CACHE_ENTRIES)
        .forEach(({ key }) => {
          localStorage.removeItem(key);
          _lastWritten.delete(key.slice(CACHE_KEY_PREFIX.length));
        });
    } catch (e) {
      console.debug('Failed to prune cache:', e);
    }
  }

  static set(entityId, data, config = null) {
    try {
      entityId = cacheId(entityId, config ?? data);
      const json = JSON.stringify(data);
      const previous = _lastWritten.get(entityId);
      const timestamp = Date.now();
      if (previous?.json === json && timestamp - previous.timestamp < CACHE_DURATION / 2) return;
      if (_lastWritten.size >= MAX_LAST_WRITTEN) {
        _lastWritten.delete(_lastWritten.keys().next().value);
      }
      const payload = { schema: CACHE_SCHEMA_VERSION, timestamp, data };
      localStorage.setItem(CACHE_KEY_PREFIX + entityId, JSON.stringify(payload));
      _lastWritten.set(entityId, {json, timestamp});
      // Score updates replace an existing key and need no full storage scan.
      if (!previous) this._prune();
    } catch (e) {
      console.debug('Failed to cache:', e);
    }
  }

  static get(entityId, expectedContext = null, config = null) {
    try {
      entityId = cacheId(entityId, config);
      const cached = localStorage.getItem(CACHE_KEY_PREFIX + entityId);
      if (!cached) return null;

      const { schema, timestamp, data } = JSON.parse(cached);
      if (schema !== CACHE_SCHEMA_VERSION || !Number.isFinite(timestamp) || !data) {
        this.clear(entityId);
        return null;
      }
      if (expectedContext && contextConflicts(data, expectedContext)) {
        this.clear(entityId);
        return null;
      }
      // Another card can still legitimately use this entity with different filters.
      if (config && contextConflicts(data, config)) return null;
      const age = Date.now() - timestamp;

      // Return cache if still valid
      if (age < CACHE_DURATION) {
        return { data, age, isCached: true };
      }

      // Expired - remove it
      this.clear(entityId);
      return null;
    } catch (e) {
      console.debug('Failed to read cache:', e);
      return null;
    }
  }

  static clear(entityId, config = null) {
    try {
      entityId = cacheId(entityId, config);
      localStorage.removeItem(CACHE_KEY_PREFIX + entityId);
      _lastWritten.delete(entityId);
    } catch (e) {
      console.debug('Failed to clear cache:', e);
    }
  }

  static clearAll() {
    try {
      this._cacheKeys().forEach(key => localStorage.removeItem(key));
      _lastWritten.clear();
    } catch (e) {
      console.debug('Failed to clear all cache:', e);
    }
  }

  static getAge(entityId, config = null) {
    try {
      entityId = cacheId(entityId, config);
      const cached = localStorage.getItem(CACHE_KEY_PREFIX + entityId);
      if (!cached) return null;
      const { timestamp } = JSON.parse(cached);
      const ageMs = Date.now() - timestamp;
      const ageMin = Math.floor(ageMs / 60000);
      if (ageMin < 60) return `${ageMin}m ago`;
      const ageH = Math.floor(ageMin / 60);
      if (ageH < 24) return `${ageH}h ago`;
      const ageD = Math.floor(ageH / 24);
      return `${ageD}d ago`;
    } catch (e) {
      return null;
    }
  }
}

// Usage in a card:
// export class ExampleCard extends LitElement {
//   render() {
//     const stateObj = this.hass.states[this._config.entity];
//
//     if (!stateObj || stateObj.state === 'unavailable') {
//       // Try cached data
//       const cached = OfflineCache.get(this._config.entity);
//       if (cached) {
//         return html`
//           <div class="offline-notice">
//             📡 Offline — showing cached data from ${cached.age}
//           </div>
//           ${this._renderWithData(cached.data)}
//         `;
//       }
//       return renderCardError('📡', 'Sensor unavailable', '...');
//     }
//
//     // Cache the live data
//     OfflineCache.set(this._config.entity, stateObj.attributes);
//     return this._renderWithData(stateObj.attributes);
//   }
// }
