/**
 * Wikipedia解説取得モジュール
 * - 日本語版WikipediaからスポットのSummaryを取得
 * - 300〜500字に要約
 */

const WIKI_API = 'https://ja.wikipedia.org/w/api.php';

export class WikiFetcher {
  constructor() {
    this.cache = new Map();
  }

  async getSummary(spot) {
    const cacheKey = spot.id;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }
    let summary = null;
    if (spot.wikipedia) {
      const title = this._extractTitleFromWikiTag(spot.wikipedia);
      if (title) {
        summary = await this._fetchExtract(title);
      }
    }
    if (!summary) {
      const title = await this._searchTitle(spot.name);
      if (title) {
        summary = await this._fetchExtract(title);
      }
    }
    if (!summary) {
      summary = this._generateFallbackDescription(spot);
    }
    summary = this._trimToLength(summary, 300, 500);
    if (!summary.startsWith(spot.name)) {
      summary = `${spot.name}。${summary}`;
    }
    this.cache.set(cacheKey, summary);
    return summary;
  }

  async _searchTitle(query) {
    try {
      const params = new URLSearchParams({
        action: 'opensearch', format: 'json', search: query, limit: '5', origin: '*',
      });
      const response = await fetch(`${WIKI_API}?${params}`);
      if (!response.ok) return null;
      const data = await response.json();
      if (data[1] && data[1].length > 0) {
        return this._findBestMatch(query, data[1]);
      }
      return null;
    } catch (error) {
      console.error('Wikipedia検索エラー:', error);
      return null;
    }
  }

  async _fetchExtract(title) {
    try {
      const params = new URLSearchParams({
        action: 'query', format: 'json', prop: 'extracts',
        exintro: '1', explaintext: '1', redirects: '1', titles: title, origin: '*',
      });
      const response = await fetch(`${WIKI_API}?${params}`);
      if (!response.ok) return null;
      const data = await response.json();
      const pages = data.query && data.query.pages;
      if (!pages) return null;
      const pageIds = Object.keys(pages);
      for (const id of pageIds) {
        if (id === '-1') continue;
        const extract = pages[id].extract;
        if (extract && extract.trim().length > 30) {
          return extract.trim();
        }
      }
      return null;
    } catch (error) {
      console.error('Wikipedia記事取得エラー:', error);
      return null;
    }
  }

  _extractTitleFromWikiTag(wikiTag) {
    if (!wikiTag) return null;
    if (wikiTag.startsWith('ja:')) return wikiTag.substring(3);
    if (wikiTag.includes(':')) {
      const parts = wikiTag.split(':');
      if (parts[0] === 'ja') return parts.slice(1).join(':');
      return parts.slice(1).join(':');
    }
    return wikiTag;
  }

  _findBestMatch(query, titles) {
    const exact = titles.find((t) => t === query);
    if (exact) return exact;
    const containing = titles.find((t) => t.includes(query));
    if (containing) return containing;
    return titles[0];
  }

  _trimToLength(text, minLen, maxLen) {
    if (!text) return '';
    text = text.replace(/\n+/g, '。').replace(/。+/g, '。');
    if (text.length <= maxLen) return text;
    let cutPos = -1;
    for (let i = maxLen; i >= minLen; i--) {
      if (text[i] === '。' || text[i] === '.' || text[i] === '！' || text[i] === '？') {
        cutPos = i + 1;
        break;
      }
    }
    if (cutPos === -1) {
      cutPos = maxLen;
      for (let i = maxLen; i < Math.min(text.length, maxLen + 50); i++) {
        if (text[i] === '。' || text[i] === '.' || text[i] === '、') {
          cutPos = i + 1;
          break;
        }
      }
    }
    return text.substring(0, cutPos);
  }

  _generateFallbackDescription(spot) {
    const parts = [];
    parts.push(`${spot.name}は${spot.typeLabel}です。`);
    if (spot.elevation) parts.push(`標高は${spot.elevation}です。`);
    if (spot.description) parts.push(spot.description);
    if (spot.distance) parts.push(`現在地から約${spot.distance}kmの場所にあります。`);
    return parts.join('');
  }
}
