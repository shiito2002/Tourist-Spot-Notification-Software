/**
 * スポット検索モジュール（PWA版）
 * - Overpass API (OpenStreetMap) で周辺の観光スポットを検索
 * - Wikipedia Geosearch API をフォールバックとして使用
 * - 3つのOverpassサーバーにフェイルオーバー
 * - カテゴリ分類フィールドを付加（フィルタリング用）
 */

const OVERPASS_SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const WIKI_GEOSEARCH_API = 'https://ja.wikipedia.org/w/api.php';

export class SpotSearcher {
  constructor() {
    this.lastSearchTime = 0;
    this.lastSearchLat = null;
    this.lastSearchLon = null;
    this.cooldownMs = 30000;
    this.minMoveDistance = 500;
    this.cachedSpots = [];
    this.currentServerIndex = 0;
  }

  async search(lat, lon, radiusKm = 5, force = false) {
    const now = Date.now();
    if (!force && now - this.lastSearchTime < this.cooldownMs) {
      return this.cachedSpots;
    }
    if (
      !force &&
      this.lastSearchLat !== null &&
      this._distance(lat, lon, this.lastSearchLat, this.lastSearchLon) < this.minMoveDistance
    ) {
      return this.cachedSpots;
    }
    this.lastSearchTime = now;
    this.lastSearchLat = lat;
    this.lastSearchLon = lon;

    const [overpassSpots, wikiSpots] = await Promise.all([
      this._searchOverpass(lat, lon, radiusKm).catch((err) => {
        console.warn('Overpass検索失敗:', err.message);
        return [];
      }),
      this._searchWikiGeosearch(lat, lon, radiusKm).catch((err) => {
        console.warn('Wikipedia Geosearch失敗:', err.message);
        return [];
      }),
    ]);

    const merged = this._mergeSpots(overpassSpots, wikiSpots, lat, lon);
    this.cachedSpots = merged;
    console.log(`スポット検索完了: Overpass ${overpassSpots.length}件, Wikipedia ${wikiSpots.length}件, 合計 ${merged.length}件`);
    return merged;
  }

  async _searchOverpass(lat, lon, radiusKm) {
    const radiusM = radiusKm * 1000;
    const query = `
[out:json][timeout:15];
(
  node["tourism"~"attraction|museum|viewpoint|zoo|theme_park|aquarium|gallery"](around:${radiusM},${lat},${lon});
  way["tourism"~"attraction|museum|viewpoint|zoo|theme_park|aquarium|gallery"](around:${radiusM},${lat},${lon});
  node["historic"~"castle|monument|memorial|ruins|archaeological_site"](around:${radiusM},${lat},${lon});
  way["historic"~"castle|monument|memorial|ruins|archaeological_site"](around:${radiusM},${lat},${lon});
  node["natural"="peak"]["name"](around:${radiusM},${lat},${lon});
  node["amenity"="place_of_worship"]["name"](around:${radiusM},${lat},${lon});
  way["amenity"="place_of_worship"]["name"](around:${radiusM},${lat},${lon});
  way["leisure"="park"]["name"](around:${radiusM},${lat},${lon});
  node["natural"~"water|hot_spring"]["name"](around:${radiusM},${lat},${lon});
  way["natural"="water"]["name"](around:${radiusM},${lat},${lon});
  node["waterway"="waterfall"]["name"](around:${radiusM},${lat},${lon});
);
out center tags;
`;

    for (let i = 0; i < OVERPASS_SERVERS.length; i++) {
      const serverIndex = (this.currentServerIndex + i) % OVERPASS_SERVERS.length;
      const server = OVERPASS_SERVERS[serverIndex];
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const response = await fetch(server, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        this.currentServerIndex = serverIndex;
        return this._parseOverpassResults(data.elements, lat, lon);
      } catch (error) {
        console.warn(`Overpass [${server}] 失敗:`, error.message);
        continue;
      }
    }
    return [];
  }

  async _searchWikiGeosearch(lat, lon, radiusKm) {
    const radiusM = Math.min(radiusKm * 1000, 10000);
    const params = new URLSearchParams({
      action: 'query', format: 'json', generator: 'geosearch',
      prop: 'coordinates|pageprops',
      ggscoord: `${lat}|${lon}`, ggsradius: String(radiusM), ggslimit: '20', origin: '*',
    });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(`${WIKI_GEOSEARCH_API}?${params}`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!response.ok) throw new Error(`Wikipedia API HTTP ${response.status}`);
    const data = await response.json();
    if (!data.query || !data.query.pages) return [];
    const spots = [];
    for (const page of Object.values(data.query.pages)) {
      const coords = page.coordinates && page.coordinates[0];
      if (!coords) continue;
      const distance = this._distance(lat, lon, coords.lat, coords.lon) / 1000;
      spots.push({
        id: `wiki_${page.pageid}`,
        name: page.title,
        nameEn: '',
        lat: coords.lat,
        lon: coords.lon,
        distance: Math.round(distance * 10) / 10,
        type: 'wikipedia',
        typeLabel: '名所',
        icon: '📖',
        tags: {},
        wikipedia: `ja:${page.title}`,
        wikidata: page.pageprops?.wikibase_item || '',
        description: '',
        elevation: null,
        source: 'wikipedia',
        category: 'tourism',  // Wikipediaスポットはデフォルトで観光施設
      });
    }
    return spots.sort((a, b) => a.distance - b.distance);
  }

  _mergeSpots(overpassSpots, wikiSpots, myLat, myLon) {
    const merged = new Map();
    for (const spot of overpassSpots) {
      const key = this._spotKey(spot.name, spot.lat, spot.lon);
      merged.set(key, spot);
    }
    for (const spot of wikiSpots) {
      const key = this._spotKey(spot.name, spot.lat, spot.lon);
      let isDuplicate = false;
      for (const [existKey, existSpot] of merged) {
        if (
          existSpot.name.includes(spot.name) ||
          spot.name.includes(existSpot.name) ||
          this._distance(spot.lat, spot.lon, existSpot.lat, existSpot.lon) < 200
        ) {
          if (!existSpot.wikipedia && spot.wikipedia) {
            existSpot.wikipedia = spot.wikipedia;
          }
          isDuplicate = true;
          break;
        }
      }
      if (!isDuplicate) {
        merged.set(key, spot);
      }
    }
    return Array.from(merged.values()).sort((a, b) => a.distance - b.distance);
  }

  _spotKey(name, lat, lon) {
    return `${name}_${Math.round(lat * 100)}_${Math.round(lon * 100)}`;
  }

  _parseOverpassResults(elements, myLat, myLon) {
    if (!elements) return [];
    const spotsMap = new Map();
    for (const el of elements) {
      const tags = el.tags || {};
      const name = tags.name || tags['name:ja'];
      if (!name) continue;
      const lat = el.lat || (el.center && el.center.lat);
      const lon = el.lon || (el.center && el.center.lon);
      if (!lat || !lon) continue;
      const key = this._spotKey(name, lat, lon);
      if (spotsMap.has(key)) continue;
      const distance = this._distance(myLat, myLon, lat, lon) / 1000;
      const spot = {
        id: `${el.type}_${el.id}`,
        name: name,
        nameEn: tags['name:en'] || '',
        lat: lat,
        lon: lon,
        distance: Math.round(distance * 10) / 10,
        type: this._categorize(tags),
        typeLabel: this._getTypeLabel(tags),
        icon: this._getIcon(tags),
        tags: tags,
        wikipedia: tags.wikipedia || tags['wikipedia:ja'] || '',
        wikidata: tags.wikidata || '',
        description: tags.description || tags['description:ja'] || '',
        elevation: tags.ele ? `${tags.ele}m` : null,
        source: 'overpass',
        category: this._getCategoryFilter(tags),  // フィルタリング用カテゴリ
      };
      spotsMap.set(key, spot);
    }
    return Array.from(spotsMap.values()).sort((a, b) => a.distance - b.distance);
  }

  /**
   * フィルタリング用のカテゴリキーを返す
   * categoryFilters のキーと対応: shrine, castle, mountain, water, tourism, museum
   */
  _getCategoryFilter(tags) {
    if (tags.amenity === 'place_of_worship') return 'shrine';
    if (tags.historic) return 'castle';
    if (tags.natural === 'peak' || tags.leisure === 'park') return 'mountain';
    if (tags.natural === 'water' || tags.natural === 'hot_spring' || tags.waterway) return 'water';
    if (tags.tourism === 'museum' || tags.tourism === 'gallery' || tags.tourism === 'viewpoint') return 'museum';
    if (tags.tourism) return 'tourism';
    return 'tourism'; // デフォルト
  }

  _categorize(tags) {
    if (tags.tourism) return 'tourism';
    if (tags.historic) return 'historic';
    if (tags.natural === 'peak') return 'mountain';
    if (tags.natural === 'water' || tags.waterway) return 'water';
    if (tags.natural === 'hot_spring' || tags.natural === 'spring') return 'spring';
    if (tags.amenity === 'place_of_worship') return 'temple';
    if (tags.leisure === 'park') return 'park';
    return 'other';
  }

  _getTypeLabel(tags) {
    if (tags.tourism === 'museum') return '博物館';
    if (tags.tourism === 'viewpoint') return '展望台';
    if (tags.tourism === 'attraction') return '観光地';
    if (tags.tourism === 'zoo') return '動物園';
    if (tags.tourism === 'aquarium') return '水族館';
    if (tags.tourism === 'theme_park') return 'テーマパーク';
    if (tags.tourism === 'gallery') return '美術館';
    if (tags.historic === 'castle') return '城';
    if (tags.historic === 'monument') return '記念碑';
    if (tags.historic === 'memorial') return '記念館';
    if (tags.historic === 'ruins') return '遺跡';
    if (tags.natural === 'peak') return '山';
    if (tags.natural === 'water') return '湖・池';
    if (tags.natural === 'hot_spring') return '温泉';
    if (tags.waterway === 'waterfall') return '滝';
    if (tags.amenity === 'place_of_worship') {
      if (tags.religion === 'shinto') return '神社';
      if (tags.religion === 'buddhism') return '寺院';
      return '神社・寺院';
    }
    if (tags.leisure === 'park') return '公園';
    return '名所';
  }

  _getIcon(tags) {
    if (tags.tourism === 'museum' || tags.tourism === 'gallery') return '🏛️';
    if (tags.tourism === 'viewpoint') return '🔭';
    if (tags.tourism === 'attraction') return '⭐';
    if (tags.tourism === 'zoo') return '🦁';
    if (tags.tourism === 'aquarium') return '🐠';
    if (tags.tourism === 'theme_park') return '🎢';
    if (tags.historic === 'castle') return '🏯';
    if (tags.historic) return '🏛️';
    if (tags.natural === 'peak') return '⛰️';
    if (tags.natural === 'water') return '💧';
    if (tags.natural === 'hot_spring') return '♨️';
    if (tags.waterway === 'waterfall') return '💦';
    if (tags.amenity === 'place_of_worship') {
      if (tags.religion === 'shinto') return '⛩️';
      return '🛕';
    }
    if (tags.leisure === 'park') return '🌳';
    return '📍';
  }

  _distance(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
