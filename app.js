/**
 * 観光スポットお知らせアプリ — PWA版 メインアプリケーション
 *
 * オーケストレーションロジック:
 * 1. GPS追跡開始 → 位置更新ごとにスポット検索
 * 2. 進行方向・距離でスポットをフィルタ
 * 3. カテゴリ・重要度・件数でさらにフィルタ
 * 4. Wikipedia で解説取得 → 音声読み上げ
 *
 * 追加機能（PWA版）:
 * - 地図切替（国土地理院 / OpenStreetMap / CartoDB Dark）
 * - カテゴリ別ON/OFF
 * - 案内間隔・最大件数の調整
 * - 有名スポットのみフィルター
 * - PWAインストールプロンプト
 */

import { GPSTracker } from './modules/gps.js';
import { SpotSearcher } from './modules/spots.js';
import { WikiFetcher } from './modules/wiki.js';
import { SpeechPlayer } from './modules/speech.js';
import { SpotStorage } from './modules/storage.js';

/**
 * 地図タイルの定義
 */
const MAP_TILES = {
  gsi: {
    url: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>',
    options: { maxZoom: 18 },
    isLight: true,
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    options: { maxZoom: 19 },
    isLight: true,
  },
  cartodb_dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
    options: { subdomains: 'abcd', maxZoom: 19 },
    isLight: false,
  },
};

class TouristNaviApp {
  constructor() {
    // モジュール初期化
    this.gps = new GPSTracker();
    this.spots = new SpotSearcher();
    this.wiki = new WikiFetcher();
    this.speech = new SpeechPlayer();
    this.storage = new SpotStorage();

    // 状態
    this.isRunning = false;
    this.map = null;
    this.tileLayer = null;
    this.currentMarker = null;
    this.spotMarkers = [];
    this.directionLayer = null;
    this.settings = this.storage.loadSettings();
    this.wakeLock = null;
    this.lastSearchTime = 0;
    this.lastAnnouncementTime = 0;
    this.pendingSpots = new Map();
    this.deferredInstallPrompt = null;
    this.isFocussedOnSpot = false;
    this.isAnimatingMap = false;

    // DOM要素キャッシュ
    this.dom = {};
    this._cacheDom();

    // イベントバインド
    this._bindEvents();

    // 設定をUIに反映
    this._applySettingsToUI();

    // PWAインストールプロンプト
    this._setupInstallPrompt();
  }

  /**
   * DOM要素をキャッシュ
   */
  _cacheDom() {
    const ids = [
      'startScreen', 'startBtn', 'installBtn', 'appHeader', 'mapContainer', 'bottomPanel',
      'speedValue', 'statusIndicator', 'settingsBtn',
      'idleMessage', 'radiusDisplay',
      'nowPlaying', 'spotIcon', 'spotName', 'spotType', 'spotDistance',
      'spotDescription', 'speakingAnimation',
      'playPauseBtn', 'stopBtn', 'skipBtn',
      'queueSection', 'queueList',
      'settingsOverlay', 'settingsClose',
      'radiusSlider', 'radiusValue', 'rateSlider', 'rateValue',
      'minSpeedSlider', 'minSpeedValue',
      'intervalSlider', 'intervalValue',
      'maxQueueSlider', 'maxQueueValue',
      'directionToggle', 'autoPlayToggle', 'importanceToggle',
      'mapStyleSelector', 'categoryGrid',
      'clearHistoryBtn', 'historyCount',
      'spotDiscovered', 'discoveredText', 'toast',
    ];
    for (const id of ids) {
      this.dom[id] = document.getElementById(id);
    }
  }

  /**
   * イベントをバインド
   */
  _bindEvents() {
    // スタートボタン
    this.dom.startBtn.addEventListener('click', () => this.start());

    // 再生コントロール
    this.dom.playPauseBtn.addEventListener('click', () => this._togglePlayPause());
    this.dom.stopBtn.addEventListener('click', () => this._stopPlayback());
    this.dom.skipBtn.addEventListener('click', () => this._skip());

    // 設定
    this.dom.settingsBtn.addEventListener('click', () => this._openSettings());
    this.dom.settingsClose.addEventListener('click', () => this._closeSettings());
    this.dom.settingsOverlay.addEventListener('click', (e) => {
      if (e.target === this.dom.settingsOverlay) this._closeSettings();
    });

    // スライダー
    this.dom.radiusSlider.addEventListener('input', (e) => {
      this.settings.radius = parseInt(e.target.value);
      this.dom.radiusValue.textContent = `${this.settings.radius} km`;
      this.dom.radiusDisplay.textContent = this.settings.radius;
      this._saveSettings();
    });

    this.dom.rateSlider.addEventListener('input', (e) => {
      this.settings.speechRate = parseFloat(e.target.value);
      this.dom.rateValue.textContent = `${this.settings.speechRate.toFixed(1)}x`;
      this.speech.setRate(this.settings.speechRate);
      this._saveSettings();
    });

    this.dom.minSpeedSlider.addEventListener('input', (e) => {
      this.settings.minSpeed = parseInt(e.target.value);
      this.dom.minSpeedValue.textContent = `${this.settings.minSpeed} km/h`;
      this._saveSettings();
    });

    this.dom.intervalSlider.addEventListener('input', (e) => {
      this.settings.announcementInterval = parseInt(e.target.value);
      this.dom.intervalValue.textContent = `${this.settings.announcementInterval} 分`;
      this._saveSettings();
    });

    this.dom.maxQueueSlider.addEventListener('input', (e) => {
      this.settings.maxQueueSize = parseInt(e.target.value);
      this.dom.maxQueueValue.textContent = `${this.settings.maxQueueSize} 件`;
      this._saveSettings();
    });

    // トグル
    this.dom.directionToggle.addEventListener('click', () => {
      this.settings.directionFilter = !this.settings.directionFilter;
      this.dom.directionToggle.classList.toggle('active', this.settings.directionFilter);
      this._saveSettings();
    });

    this.dom.autoPlayToggle.addEventListener('click', () => {
      this.settings.autoPlay = !this.settings.autoPlay;
      this.dom.autoPlayToggle.classList.toggle('active', this.settings.autoPlay);
      this._saveSettings();
    });

    this.dom.importanceToggle.addEventListener('click', () => {
      this.settings.importanceFilter = !this.settings.importanceFilter;
      this.dom.importanceToggle.classList.toggle('active', this.settings.importanceFilter);
      this._saveSettings();
    });

    // 地図スタイルセレクター
    this.dom.mapStyleSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('.map-style-btn');
      if (!btn) return;
      const style = btn.dataset.style;
      if (style && MAP_TILES[style]) {
        this.settings.mapStyle = style;
        this._updateMapStyleUI();
        this._changeMapTile(style);
        this._saveSettings();
      }
    });

    // カテゴリフィルター
    this.dom.categoryGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.category-btn');
      if (!btn) return;
      const category = btn.dataset.category;
      if (category && this.settings.categoryFilters.hasOwnProperty(category)) {
        this.settings.categoryFilters[category] = !this.settings.categoryFilters[category];
        btn.classList.toggle('active', this.settings.categoryFilters[category]);
        this._saveSettings();
      }
    });

    // 履歴クリア
    this.dom.clearHistoryBtn.addEventListener('click', () => {
      this.storage.clearHistory();
      this._updateHistoryCount();
      this._showToast('解説履歴をクリアしました');
    });

    // GPS更新イベント
    this.gps.on('update', (data) => this._onGPSUpdate(data));
    this.gps.on('error', (data) => this._showToast(`GPS: ${data.message}`));

    // 音声イベント
    this.speech.on('start', (data) => this._onSpeechStart(data));
    this.speech.on('spot-complete', (data) => this._onSpeechComplete(data));
    this.speech.on('queue-updated', (data) => this._updateQueueUI(data.queue));
    this.speech.on('finished', () => this._onAllSpeechFinished());
    this.speech.on('paused', () => this._updatePlayPauseBtn(true));
    this.speech.on('resumed', () => this._updatePlayPauseBtn(false));

    // 画面復帰時にWake Lock再取得
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && this.isRunning) {
        await this._acquireWakeLock();
      }
    });
  }

  /**
   * PWAインストールプロンプトのセットアップ
   */
  _setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      // インストールボタンを表示
      this.dom.installBtn.classList.remove('hidden');
    });

    this.dom.installBtn.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      this.deferredInstallPrompt.prompt();
      const { outcome } = await this.deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        this._showToast('📲 アプリをインストールしました！');
      }
      this.deferredInstallPrompt = null;
      this.dom.installBtn.classList.add('hidden');
    });

    // すでにインストール済みの場合
    window.addEventListener('appinstalled', () => {
      this.dom.installBtn.classList.add('hidden');
      this.deferredInstallPrompt = null;
    });
  }

  /**
   * アプリ開始
   */
  async start() {
    try {
      this.dom.startBtn.innerHTML = '<span class="loading-spinner"></span><span>GPS接続中...</span>';
      this.dom.startBtn.disabled = true;

      // GPS追跡開始
      await this.gps.start();

      this.isRunning = true;

      // 画面切り替え
      this.dom.startScreen.classList.add('hidden');
      this.dom.appHeader.style.display = '';
      this.dom.mapContainer.style.display = '';
      this.dom.bottomPanel.style.display = '';

      // 地図初期化
      this._initMap();

      // Wake Lock取得（画面消灯防止）
      await this._acquireWakeLock();

      // 初期設定の反映
      this.speech.setRate(this.settings.speechRate);
      this._updateHistoryCount();

      this._showToast('🚗 ナビゲーション開始！');

      // 初回検索（速度に関係なく即座に実行）
      if (this.gps.currentPosition) {
        await this._searchAndNotify(this.gps.currentPosition.lat, this.gps.currentPosition.lon);
      }

    } catch (error) {
      this.dom.startBtn.innerHTML = '<span>▶</span><span>ナビを開始</span>';
      this.dom.startBtn.disabled = false;
      this._showToast(error.message);
    }
  }

  /**
   * 地図を初期化
   */
  _initMap() {
    if (this.map) return;

    const pos = this.gps.currentPosition;
    const lat = pos ? pos.lat : 35.6812;
    const lon = pos ? pos.lon : 139.7671;

    this.map = L.map('map', {
      zoomControl: true,
      attributionControl: true,
    }).setView([lat, lon], 13);

    // 設定に応じたタイルレイヤーを追加
    const tileConfig = MAP_TILES[this.settings.mapStyle] || MAP_TILES.cartodb_dark;
    this.tileLayer = L.tileLayer(tileConfig.url, {
      attribution: tileConfig.attribution,
      ...tileConfig.options,
    }).addTo(this.map);

    // 地図のテーマクラスを設定
    this._updateMapThemeClass(tileConfig.isLight);

    // 現在地マーカー
    const locationIcon = L.divIcon({
      className: 'current-location-marker',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    this.currentMarker = L.marker([lat, lon], { icon: locationIcon }).addTo(this.map);
  }

  /**
   * 地図タイルを変更
   */
  _changeMapTile(style) {
    if (!this.map || !this.tileLayer) return;

    const tileConfig = MAP_TILES[style];
    if (!tileConfig) return;

    // 既存タイルレイヤーを削除
    this.map.removeLayer(this.tileLayer);

    // 新しいタイルレイヤーを追加
    this.tileLayer = L.tileLayer(tileConfig.url, {
      attribution: tileConfig.attribution,
      ...tileConfig.options,
    }).addTo(this.map);

    // テーマクラスを更新
    this._updateMapThemeClass(tileConfig.isLight);
  }

  /**
   * 地図コンテナのテーマクラスを更新
   */
  _updateMapThemeClass(isLight) {
    const container = this.dom.mapContainer;
    if (isLight) {
      container.classList.remove('map-dark');
      container.classList.add('map-light');
    } else {
      container.classList.remove('map-light');
      container.classList.add('map-dark');
    }
  }

  /**
   * 地図スタイルUIを更新
   */
  _updateMapStyleUI() {
    const buttons = this.dom.mapStyleSelector.querySelectorAll('.map-style-btn');
    buttons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.style === this.settings.mapStyle);
    });
  }

  /**
   * GPS更新時の処理
   */
  async _onGPSUpdate(data) {
    const { position, bearing, speed } = data;

    // 速度表示更新
    this.dom.speedValue.textContent = Math.round(speed);

    // ステータスインジケーター更新
    const indicator = this.dom.statusIndicator;
    indicator.classList.remove('inactive', 'searching');
    if (speed >= this.settings.minSpeed) {
      indicator.classList.add(''); // green (default active)
    } else {
      indicator.classList.add('inactive');
    }

    // 地図更新
    if (this.map && this.currentMarker) {
      const latLng = [position.lat, position.lon];
      this.currentMarker.setLatLng(latLng);
      if (!this.isFocussedOnSpot && !this.isAnimatingMap) {
        this.map.panTo(latLng, { animate: true, duration: 0.5 });
      }
    }

    // スポット検索（条件: 初回 or 速度が設定値以上 or 設定速度0）
    const isFirstSearch = this.lastSearchTime === 0;
    const shouldSearch = isFirstSearch || speed >= this.settings.minSpeed || this.settings.minSpeed === 0;
    if (shouldSearch) {
      await this._searchAndNotify(position.lat, position.lon);
    }
  }

  /**
   * スポット検索→通知
   */
  async _searchAndNotify(lat, lon) {
    const now = Date.now();
    if (now - this.lastSearchTime < 15000) return; // 最短15秒間隔
    this.lastSearchTime = now;

    // 案内間隔チェック
    const intervalMs = this.settings.announcementInterval * 60 * 1000;
    const canAnnounce = (now - this.lastAnnouncementTime) >= intervalMs;

    // ステータスを「検索中」に
    this.dom.statusIndicator.classList.add('searching');

    try {
      const allSpots = await this.spots.search(lat, lon, this.settings.radius);

      // 未解説のスポットをフィルタ
      let newSpots = allSpots.filter((s) => !this.storage.isNarrated(s.id));

      // カテゴリフィルター
      newSpots = newSpots.filter((s) => {
        const category = s.category || 'tourism';
        return this.settings.categoryFilters[category] !== false;
      });

      // 進行方向フィルタ
      if (this.settings.directionFilter && this.gps.bearing !== null) {
        const directionSpots = newSpots.filter((s) => this.gps.isInDirection(s.lat, s.lon));
        if (directionSpots.length > 0) {
          newSpots = directionSpots;
        }
      }

      // 処理中のスポットを除外
      newSpots = newSpots.filter((s) => !this.pendingSpots.has(s.id));

      // 地図にマーカー追加
      this._updateSpotMarkers(allSpots);

      // 新しいスポットを音声キューに追加
      if (newSpots.length > 0 && this.settings.autoPlay && canAnnounce) {
        // 最大件数の制限
        const maxItems = this.settings.maxQueueSize || 3;
        const toNarrate = newSpots.slice(0, maxItems);

        for (const spot of toNarrate) {
          this.pendingSpots.set(spot.id, true);
          this._showDiscoveredNotification(spot);

          // Wikipedia解説を取得して音声キューに追加
          try {
            const summary = await this.wiki.getSummary(spot);

            // 重要度フィルター: Wikipedia記事がない場合スキップ
            if (this.settings.importanceFilter && !spot.wikipedia && this._isFallbackDescription(summary, spot)) {
              this.pendingSpots.delete(spot.id);
              continue;
            }

            this.speech.enqueue(spot.name, summary, spot);
            this.lastAnnouncementTime = Date.now();
          } catch (err) {
            console.error(`解説取得エラー (${spot.name}):`, err);
          } finally {
            this.pendingSpots.delete(spot.id);
          }
        }
      }
    } catch (error) {
      console.error('検索処理エラー:', error);
    } finally {
      this.dom.statusIndicator.classList.remove('searching');
    }
  }

  /**
   * フォールバック説明文かどうかを判定
   * （Wikipedia記事が見つからず自動生成された説明文）
   */
  _isFallbackDescription(summary, spot) {
    // フォールバック説明文は「{スポット名}は{typeLabel}です。」で始まる
    return summary.includes(`${spot.name}は${spot.typeLabel}です。`);
  }

  /**
   * 地図のスポットマーカーを更新
   */
  _updateSpotMarkers(spots) {
    // 既存マーカーをクリア
    this.spotMarkers.forEach((m) => m.remove());
    this.spotMarkers = [];

    if (!this.map) return;

    for (const spot of spots) {
      const isNarrated = this.storage.isNarrated(spot.id);
      const markerHtml = `<div style="
        font-size: 1.4rem; 
        text-align: center;
        filter: ${isNarrated ? 'grayscale(0.7) opacity(0.5)' : 'none'};
        text-shadow: 0 1px 3px rgba(0,0,0,0.8);
      ">${spot.icon}</div>`;

      const icon = L.divIcon({
        html: markerHtml,
        className: '',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

      const marker = L.marker([spot.lat, spot.lon], { icon })
        .bindPopup(`
          <div style="min-width:140px;">
            <strong>${spot.icon} ${spot.name}</strong><br>
            <small style="color:#94a3b8;">${spot.typeLabel} · ${spot.distance}km</small>
            ${spot.elevation ? `<br><small>🏔️ ${spot.elevation}</small>` : ''}
          </div>
        `)
        .addTo(this.map);

      this.spotMarkers.push(marker);
    }
  }

  /**
   * 「スポット発見」通知を表示
   */
  _showDiscoveredNotification(spot) {
    this.dom.discoveredText.textContent = `${spot.icon} ${spot.name} を発見！`;
    this.dom.spotDiscovered.classList.add('show');
    setTimeout(() => {
      this.dom.spotDiscovered.classList.remove('show');
    }, 3000);
  }

  /**
   * 音声読み上げ開始時
   */
  _onSpeechStart(data) {
    this.dom.idleMessage.classList.add('hidden');
    this.dom.nowPlaying.classList.remove('hidden');
    this.dom.spotIcon.textContent = data.spot ? data.spot.icon : '📍';
    this.dom.spotName.textContent = data.spotName;
    this.dom.spotType.textContent = data.spot ? data.spot.typeLabel : '名所';
    this.dom.spotDistance.textContent = data.spot ? `${data.spot.distance}km` : '';
    this.dom.spotDescription.textContent = data.text;
    this.dom.speakingAnimation.classList.remove('hidden');
    this._updatePlayPauseBtn(false);
    this.isFocussedOnSpot = true;

    // 地図をスポットに寄せる
    if (data.spot && this.map) {
      this.isAnimatingMap = true;
      this.map.flyTo([data.spot.lat, data.spot.lon], 14, { duration: 1 });
      setTimeout(() => { this.isAnimatingMap = false; }, 1200);
    }
  }

  /**
   * 音声読み上げ完了時（1スポット）
   */
  _onSpeechComplete(data) {
    this.storage.markNarrated(
      data.spot ? data.spot.id : data.spotName,
      data.spotName
    );
    this._updateHistoryCount();
  }

  /**
   * 全読み上げ完了時
   */
  _onAllSpeechFinished() {
    this.dom.speakingAnimation.classList.add('hidden');
    this.dom.nowPlaying.classList.add('hidden');
    this.dom.idleMessage.classList.remove('hidden');
    this.dom.queueSection.classList.add('hidden');
    this.isFocussedOnSpot = false;

    // 地図を現在地に戻す
    if (this.gps.currentPosition && this.map) {
      this.isAnimatingMap = true;
      this.map.flyTo(
        [this.gps.currentPosition.lat, this.gps.currentPosition.lon],
        13,
        { duration: 1 }
      );
      setTimeout(() => { this.isAnimatingMap = false; }, 1200);
    }
  }

  /**
   * キュー表示更新
   */
  _updateQueueUI(queue) {
    if (queue.length === 0) {
      this.dom.queueSection.classList.add('hidden');
      return;
    }

    this.dom.queueSection.classList.remove('hidden');
    this.dom.queueList.innerHTML = queue
      .map(
        (item) => `
      <li class="queue-item">
        <span class="queue-item-icon">${item.spot ? item.spot.icon : '📍'}</span>
        <span class="queue-item-name">${item.spotName}</span>
        <span class="queue-item-distance">${item.spot ? `${item.spot.distance}km` : ''}</span>
      </li>
    `
      )
      .join('');
  }

  /**
   * 再生/一時停止トグル
   */
  _togglePlayPause() {
    if (this.speech.isPaused) {
      this.speech.resume();
    } else if (this.speech.isPlaying) {
      this.speech.pause();
    }
  }

  /**
   * 再生停止
   */
  _stopPlayback() {
    this.speech.stop();
    this._onAllSpeechFinished();
  }

  /**
   * スキップ
   */
  _skip() {
    this.speech.skip();
  }

  /**
   * 再生/一時停止ボタンの表示更新
   */
  _updatePlayPauseBtn(isPaused) {
    this.dom.playPauseBtn.textContent = isPaused ? '▶' : '⏸';
    this.dom.playPauseBtn.setAttribute('aria-label', isPaused ? '再生' : '一時停止');
  }

  /**
   * 設定パネルを開く
   */
  _openSettings() {
    this.dom.settingsOverlay.classList.remove('hidden');
    this._updateHistoryCount();
  }

  /**
   * 設定パネルを閉じる
   */
  _closeSettings() {
    this.dom.settingsOverlay.classList.add('hidden');
  }

  /**
   * 設定をUIに反映
   */
  _applySettingsToUI() {
    this.dom.radiusSlider.value = this.settings.radius;
    this.dom.radiusValue.textContent = `${this.settings.radius} km`;
    this.dom.radiusDisplay.textContent = this.settings.radius;

    this.dom.rateSlider.value = this.settings.speechRate;
    this.dom.rateValue.textContent = `${this.settings.speechRate.toFixed(1)}x`;

    this.dom.minSpeedSlider.value = this.settings.minSpeed;
    this.dom.minSpeedValue.textContent = `${this.settings.minSpeed} km/h`;

    this.dom.intervalSlider.value = this.settings.announcementInterval;
    this.dom.intervalValue.textContent = `${this.settings.announcementInterval} 分`;

    this.dom.maxQueueSlider.value = this.settings.maxQueueSize;
    this.dom.maxQueueValue.textContent = `${this.settings.maxQueueSize} 件`;

    this.dom.directionToggle.classList.toggle('active', this.settings.directionFilter);
    this.dom.autoPlayToggle.classList.toggle('active', this.settings.autoPlay);
    this.dom.importanceToggle.classList.toggle('active', this.settings.importanceFilter);

    // 地図スタイル
    this._updateMapStyleUI();

    // カテゴリフィルター
    const categoryBtns = this.dom.categoryGrid.querySelectorAll('.category-btn');
    categoryBtns.forEach((btn) => {
      const category = btn.dataset.category;
      btn.classList.toggle('active', this.settings.categoryFilters[category] !== false);
    });
  }

  /**
   * 設定を保存
   */
  _saveSettings() {
    this.storage.saveSettings(this.settings);
  }

  /**
   * 解説済み件数を更新
   */
  _updateHistoryCount() {
    this.dom.historyCount.textContent = this.storage.getNarratedCount();
  }

  /**
   * Screen Wake Lock を取得（画面消灯防止）
   */
  async _acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => {
        this.wakeLock = null;
      });
    } catch (err) {
      console.log('Wake Lock 取得失敗:', err.message);
    }
  }

  /**
   * トースト通知を表示
   */
  _showToast(message, duration = 3000) {
    this.dom.toast.textContent = message;
    this.dom.toast.classList.add('show');
    setTimeout(() => {
      this.dom.toast.classList.remove('show');
    }, duration);
  }
}

// アプリ起動
document.addEventListener('DOMContentLoaded', () => {
  window.app = new TouristNaviApp();
});

// Service Worker 登録
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js');
      console.log('Service Worker 登録成功:', registration.scope);
    } catch (error) {
      console.log('Service Worker 登録失敗:', error);
    }
  });
}
