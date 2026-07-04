/**
 * 音声読み上げモジュール
 * - Web Speech API (SpeechSynthesis) で日本語音声読み上げ
 * - キュー管理（複数スポットの順次読み上げ）
 * - 一時停止・再開・スキップ機能
 */

export class SpeechPlayer {
  constructor() {
    this.synth = window.speechSynthesis;
    this.queue = [];
    this.currentUtterance = null;
    this.isPlaying = false;
    this.isPaused = false;
    this.rate = 1.0;
    this.volume = 1.0;
    this.listeners = [];
    this._japaneseVoice = null;
    this._loadVoices();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this._loadVoices();
    }
  }

  _loadVoices() {
    const voices = this.synth.getVoices();
    this._japaneseVoice =
      voices.find((v) => v.lang === 'ja-JP' && v.localService) ||
      voices.find((v) => v.lang === 'ja-JP') ||
      voices.find((v) => v.lang.startsWith('ja')) ||
      null;
    if (this._japaneseVoice) {
      console.log('日本語音声:', this._japaneseVoice.name);
    }
  }

  enqueue(spotName, text, spot = null) {
    if (this.queue.some((q) => q.spotName === spotName)) return;
    if (this.currentUtterance && this.currentUtterance._spotName === spotName) return;
    this.queue.push({ spotName, text, spot });
    this._notify('queue-updated', { queue: this.getQueue() });
    if (!this.isPlaying) {
      this._playNext();
    }
  }

  _playNext() {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      this.currentUtterance = null;
      this._notify('finished', {});
      return;
    }
    const item = this.queue.shift();
    this._speak(item);
  }

  _speak(item) {
    const chunks = this._splitText(item.text, 150);
    this._speakChunks(chunks, 0, item);
  }

  _speakChunks(chunks, index, item) {
    if (index >= chunks.length) {
      this._notify('spot-complete', { spotName: item.spotName, spot: item.spot });
      this._playNext();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunks[index]);
    utterance.lang = 'ja-JP';
    utterance.rate = this.rate;
    utterance.volume = this.volume;
    utterance._spotName = item.spotName;
    if (this._japaneseVoice) {
      utterance.voice = this._japaneseVoice;
    }
    this.currentUtterance = utterance;
    this.isPlaying = true;
    this.isPaused = false;
    if (index === 0) {
      this._notify('start', { spotName: item.spotName, text: item.text, spot: item.spot });
    }
    
    let isFinished = false;
    let watchdog = null;

    const onComplete = () => {
      if (isFinished) return;
      isFinished = true;
      if (watchdog) clearTimeout(watchdog);
      this._speakChunks(chunks, index + 1, item);
    };

    utterance.onend = () => {
      onComplete();
    };
    
    utterance.onerror = (e) => {
      if (e.error !== 'interrupted' && e.error !== 'canceled') {
        console.error('音声読み上げエラー:', e.error);
      }
      onComplete();
    };
    
    this.synth.speak(utterance);

    // Chrome/Androidのonendが発火しないバグ対策
    // 読上速度も加味した想定時間（1文字約400ms / rate）+ 余裕5秒
    const expectedMs = (chunks[index].length * 400 / this.rate) + 5000;
    watchdog = setTimeout(() => {
      if (!isFinished && !this.isPaused) {
        console.warn('音声終了イベントが検知できないため、強制的に次へ進みます');
        this.synth.cancel();
        onComplete();
      }
    }, expectedMs);
  }

  _splitText(text, maxLen) {
    const chunks = [];
    let remaining = text;
    while (remaining.length > 0) {
      if (remaining.length <= maxLen) {
        chunks.push(remaining);
        break;
      }
      let cutPos = -1;
      for (let i = Math.min(remaining.length - 1, maxLen); i >= 0; i--) {
        if ('。．.！？!?、'.includes(remaining[i])) {
          cutPos = i + 1;
          break;
        }
      }
      if (cutPos <= 0) cutPos = maxLen;
      chunks.push(remaining.substring(0, cutPos));
      remaining = remaining.substring(cutPos);
    }
    return chunks;
  }

  pause() {
    if (this.isPlaying && !this.isPaused) {
      this.synth.pause();
      this.isPaused = true;
      this._notify('paused', {});
    }
  }

  resume() {
    if (this.isPaused) {
      this.synth.resume();
      this.isPaused = false;
      this._notify('resumed', {});
    }
  }

  skip() {
    this.synth.cancel();
    this.isPaused = false;
    this._playNext();
  }

  stop() {
    this.synth.cancel();
    this.queue = [];
    this.isPlaying = false;
    this.isPaused = false;
    this.currentUtterance = null;
    this._notify('stopped', {});
    this._notify('queue-updated', { queue: [] });
  }

  setRate(rate) { this.rate = Math.max(0.5, Math.min(2.0, rate)); }
  setVolume(vol) { this.volume = Math.max(0, Math.min(1, vol)); }

  getQueue() {
    return this.queue.map((q) => ({ spotName: q.spotName, spot: q.spot }));
  }

  on(event, callback) { this.listeners.push({ event, callback }); }

  _notify(event, data) {
    this.listeners.filter((l) => l.event === event).forEach((l) => l.callback(data));
  }
}
