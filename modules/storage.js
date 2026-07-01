/**
 * 解説済みスポット管理モジュール（PWA版）
 * - localStorage で解説済みスポットを記録
 * - 設定の保存・読み込み（地図切替・カテゴリフィルター・案内間隔など拡張）
 */

const STORAGE_KEY = 'tourist_narrated_spots';
const SETTINGS_KEY = 'tourist_app_settings_v2';

export class SpotStorage {
  constructor() {
    this.narratedSpots = this._load();
  }

  /**
   * スポットを解説済みとして記録
   */
  markNarrated(spotId, spotName) {
    this.narratedSpots[spotId] = {
      name: spotName,
      timestamp: Date.now(),
    };
    this._save();
  }

  /**
   * スポットが解説済みかチェック
   */
  isNarrated(spotId) {
    return !!this.narratedSpots[spotId];
  }

  /**
   * 解説済み履歴をクリア
   */
  clearHistory() {
    this.narratedSpots = {};
    this._save();
  }

  /**
   * 解説済みスポット数を取得
   */
  getNarratedCount() {
    return Object.keys(this.narratedSpots).length;
  }

  /**
   * 解説済みスポット一覧を取得
   */
  getNarratedList() {
    return Object.entries(this.narratedSpots)
      .map(([id, data]) => ({
        id,
        name: data.name,
        timestamp: data.timestamp,
      }))
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  // --- 設定の保存・読み込み ---

  /**
   * 設定を保存
   */
  saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
      console.error('設定保存エラー:', e);
    }
  }

  /**
   * 設定を読み込み
   */
  loadSettings() {
    try {
      const data = localStorage.getItem(SETTINGS_KEY);
      if (data) {
        const saved = JSON.parse(data);
        // デフォルト値とマージ（新しい設定項目が追加された場合に対応）
        return { ...this._defaultSettings(), ...saved };
      }
      return this._defaultSettings();
    } catch (e) {
      return this._defaultSettings();
    }
  }

  /**
   * デフォルト設定
   */
  _defaultSettings() {
    return {
      // --- 既存設定 ---
      radius: 5,              // 検索半径 km
      speechRate: 1.0,        // 読み上げ速度
      minSpeed: 0,            // 最低速度 km/h（0=停止中も検索）
      directionFilter: true,  // 進行方向フィルタ
      autoPlay: true,         // 自動再生

      // --- 新規設定: 地図 ---
      mapStyle: 'cartodb_dark',  // 'gsi' | 'osm' | 'cartodb_dark'

      // --- 新規設定: ランドマーク調整 ---
      announcementInterval: 2,   // 最低案内間隔（分）
      maxQueueSize: 3,           // 一度にキューに追加する最大件数
      importanceFilter: false,   // 有名スポットのみ（Wikipedia記事必須）

      // --- 新規設定: カテゴリフィルター ---
      categoryFilters: {
        shrine: true,     // 神社・寺院
        castle: true,     // 城・史跡
        mountain: true,   // 山・自然
        water: true,      // 水辺
        tourism: true,    // 観光施設
        museum: true,     // 博物館・美術館
      },
    };
  }

  /**
   * localStorageから読み込み
   */
  _load() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }

  /**
   * localStorageに保存
   */
  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.narratedSpots));
    } catch (e) {
      console.error('ストレージ保存エラー:', e);
    }
  }
}
