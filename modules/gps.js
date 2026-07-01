/**
 * GPS追跡モジュール
 * - watchPosition() で連続GPS追跡
 * - 進行方向（ベアリング）の計算
 * - 速度検出（ドライブモード判定）
 */

export class GPSTracker {
  constructor() {
    this.watchId = null;
    this.positions = []; // 直近の位置履歴（最大10件）
    this.currentPosition = null;
    this.bearing = null; // 進行方向（度: 0=北, 90=東, 180=南, 270=西）
    this.speed = 0; // km/h
    this.listeners = [];
    this.isTracking = false;
  }

  async start() {
    if (this.isTracking) return;
    if (!navigator.geolocation) {
      throw new Error('このブラウザはGPS（位置情報）に対応していません。');
    }
    try {
      const permission = await navigator.permissions.query({ name: 'geolocation' });
      if (permission.state === 'denied') {
        throw new Error('位置情報の使用が拒否されています。ブラウザの設定から許可してください。');
      }
    } catch (e) { /* permissions API がない場合はそのまま進む */ }

    return new Promise((resolve, reject) => {
      this.watchId = navigator.geolocation.watchPosition(
        (position) => {
          this._onPositionUpdate(position);
          if (!this.isTracking) {
            this.isTracking = true;
            resolve();
          }
        },
        (error) => {
          const messages = {
            1: '位置情報の使用が許可されていません。',
            2: '位置情報を取得できませんでした。',
            3: '位置情報の取得がタイムアウトしました。',
          };
          const msg = messages[error.code] || '位置情報エラーが発生しました。';
          if (!this.isTracking) {
            reject(new Error(msg));
          }
          this._notify('error', { message: msg, code: error.code });
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 3000,
        }
      );
    });
  }

  stop() {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.isTracking = false;
  }

  _onPositionUpdate(position) {
    const newPos = {
      lat: position.coords.latitude,
      lon: position.coords.longitude,
      accuracy: position.coords.accuracy,
      altitude: position.coords.altitude,
      speed: position.coords.speed,
      heading: position.coords.heading,
      timestamp: position.timestamp,
    };
    this.positions.push(newPos);
    if (this.positions.length > 10) {
      this.positions.shift();
    }
    const prevPos = this.currentPosition;
    this.currentPosition = newPos;
    if (prevPos) {
      const distance = this._haversineDistance(prevPos.lat, prevPos.lon, newPos.lat, newPos.lon);
      const timeDiff = (newPos.timestamp - prevPos.timestamp) / 1000;
      if (newPos.speed !== null && newPos.speed >= 0) {
        this.speed = newPos.speed * 3.6;
      } else if (timeDiff > 0) {
        this.speed = (distance / timeDiff) * 3.6;
      }
      if (distance > 10) {
        if (newPos.heading !== null && !isNaN(newPos.heading)) {
          this.bearing = newPos.heading;
        } else {
          this.bearing = this._calculateBearing(prevPos.lat, prevPos.lon, newPos.lat, newPos.lon);
        }
      }
    }
    this._notify('update', {
      position: newPos,
      bearing: this.bearing,
      speed: this.speed,
    });
  }

  _haversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = this._toRad(lat2 - lat1);
    const dLon = this._toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(this._toRad(lat1)) * Math.cos(this._toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  _calculateBearing(lat1, lon1, lat2, lon2) {
    const dLon = this._toRad(lon2 - lon1);
    const y = Math.sin(dLon) * Math.cos(this._toRad(lat2));
    const x =
      Math.cos(this._toRad(lat1)) * Math.sin(this._toRad(lat2)) -
      Math.sin(this._toRad(lat1)) * Math.cos(this._toRad(lat2)) * Math.cos(dLon);
    let bearing = Math.atan2(y, x);
    bearing = this._toDeg(bearing);
    return (bearing + 360) % 360;
  }

  distanceTo(lat, lon) {
    if (!this.currentPosition) return Infinity;
    return this._haversineDistance(this.currentPosition.lat, this.currentPosition.lon, lat, lon) / 1000;
  }

  isInDirection(spotLat, spotLon, angleRange = 60) {
    if (this.bearing === null || !this.currentPosition) return true;
    const spotBearing = this._calculateBearing(
      this.currentPosition.lat, this.currentPosition.lon, spotLat, spotLon
    );
    let diff = Math.abs(spotBearing - this.bearing);
    if (diff > 180) diff = 360 - diff;
    return diff <= angleRange;
  }

  on(event, callback) {
    this.listeners.push({ event, callback });
  }

  _notify(event, data) {
    this.listeners
      .filter((l) => l.event === event)
      .forEach((l) => l.callback(data));
  }

  _toRad(deg) { return (deg * Math.PI) / 180; }
  _toDeg(rad) { return (rad * 180) / Math.PI; }
}
