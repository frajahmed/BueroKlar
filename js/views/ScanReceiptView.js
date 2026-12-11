import { api } from '../api.js';
import { tr } from '../i18n.js';
import { InputValidator } from '../security/InputValidator.js';

export class ScanReceiptView {
  constructor(container, onSaved) {
    this.container = container;
    this.onSaved = onSaved;   // Callback nach erfolgreichem Speichern
    this.stream = null;
    this.capturedBlob = null;
    this.extracted = null;
  }

  render() {
    this.container.innerHTML = `
      <div class="scan-wrapper">
        <div class="scan-header">
          <button class="btn btn-outline btn-sm" id="scan-back">← Zurück</button>
          <h2 class="scan-title">Beleg scannen</h2>
        </div>

        <div class="scan-steps">
          <!-- Schritt 1: Quelle wählen -->
          <div id="step-source" class="scan-step">
            <p class="scan-hint">Wähle, wie du den Beleg erfassen möchtest:</p>
            <div class="scan-source-buttons">
              <button class="btn btn-dark" id="btn-camera">
                <span>📷</span> Kamera öffnen
              </button>
              <button class="btn btn-outline" id="btn-upload">
                <span>📁</span> Bild hochladen
              </button>
              <input type="file" id="file-input" accept="image/*" style="display:none">
            </div>
          </div>

          <!-- Schritt 2: Kamera-Vorschau -->
          <div id="step-camera" class="scan-step" style="display:none">
            <div class="camera-frame">
              <video id="camera-video" autoplay playsinline muted></video>
              <div class="camera-overlay">
                <div class="camera-guide">Beleg zentrieren</div>
              </div>
            </div>
            <div class="scan-actions">
              <button class="btn btn-outline btn-sm" id="btn-cancel-camera">Abbrechen</button>
              <button class="btn btn-dark" id="btn-capture">Foto aufnehmen</button>
            </div>
          </div>

          <!-- Schritt 3: Bildvorschau + KI-Analyse -->
          <div id="step-preview" class="scan-step" style="display:none">
            <div class="preview-layout">
              <div class="preview-image-wrap">
                <img id="preview-img" alt="Belegvorschau">
                <button class="btn btn-outline btn-sm" id="btn-retake" style="margin-top:8px">Neu aufnehmen</button>
              </div>
              <div class="preview-analysis">
                <div id="analysis-loading" class="analysis-loading">
                  <div class="spinner"></div>
                  <span>KI analysiert den Beleg…</span>
                </div>
                <div id="analysis-form" style="display:none">
                  <div class="confidence-badge" id="confidence-badge"></div>
                  <div class="form-group">
                    <label>Lieferant</label>
                    <input type="text" id="f-vendor" maxlength="200">
                  </div>
                  <div class="form-group">
                    <label>Kategorie</label>
                    <select id="f-category">
                      <option>Bürobedarf</option>
                      <option>Bewirtung</option>
                      <option>Reise</option>
                      <option>Software</option>
                      <option>Marketing</option>
                      <option>Sonstiges</option>
                    </select>
                  </div>
                  <div class="form-row">
                    <div class="form-group">
                      <label>Bruttobetrag (€)</label>
                      <input type="number" id="f-amount" step="0.01" min="0" max="9999999">
                    </div>
                    <div class="form-group">
                      <label>MwSt</label>
                      <select id="f-vat">
                        <option value="19">19 %</option>
                        <option value="7">7 %</option>
                        <option value="0">0 %</option>
                      </select>
                    </div>
                  </div>
                  <div class="form-group">
                    <label>Datum</label>
                    <input type="date" id="f-date">
                  </div>
                  <div class="form-group">
                    <label>Notiz</label>
                    <input type="text" id="f-note" maxlength="500">
                  </div>
                  <div id="analysis-error" class="scan-error" style="display:none"></div>
                  <div class="scan-actions">
                    <button class="btn btn-outline btn-sm" id="btn-retake2">Neu aufnehmen</button>
                    <button class="btn btn-sage" id="btn-save">Beleg speichern</button>
                  </div>
                </div>
                <div id="analysis-fail" class="scan-error" style="display:none">
                  Analyse fehlgeschlagen. Bitte erneut versuchen.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  bindEvents() {
    this.container.querySelector('#scan-back').onclick = () => {
      this.cleanup();
      this.onSaved(null);   // null = zurück ohne zu speichern
    };

    this.container.querySelector('#btn-camera').onclick = () => this.startCamera();
    this.container.querySelector('#btn-upload').onclick = () => {
      this.container.querySelector('#file-input').click();
    };
    this.container.querySelector('#file-input').onchange = (e) => {
      const file = e.target.files[0];
      if (file) this.handleFile(file);
    };
  }

  showStep(id) {
    ['step-source', 'step-camera', 'step-preview'].forEach(s => {
      this.container.querySelector(`#${s}`).style.display = s === id ? '' : 'none';
    });
  }

  async startCamera() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      const video = this.container.querySelector('#camera-video');
      video.srcObject = this.stream;
      this.showStep('step-camera');

      this.container.querySelector('#btn-capture').onclick = () => this.capture(video);
      this.container.querySelector('#btn-cancel-camera').onclick = () => {
        this.stopCamera();
        this.showStep('step-source');
      };
    } catch {
      alert('Kamerazugriff verweigert. Bitte Berechtigung erteilen oder Bild hochladen.');
    }
  }

  capture(video) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    this.stopCamera();
    canvas.toBlob(blob => this.handleFile(blob, 'image/jpeg'), 'image/jpeg', 0.92);
  }

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
  }

  handleFile(file, overrideMime) {
    const mimeType = overrideMime || file.type;
    this.capturedBlob = file;

    const url = URL.createObjectURL(file);
    this.container.querySelector('#preview-img').src = url;
    this.showStep('step-preview');
    this.container.querySelector('#analysis-loading').style.display = 'flex';
    this.container.querySelector('#analysis-form').style.display = 'none';
    this.container.querySelector('#analysis-fail').style.display = 'none';

    this.container.querySelector('#btn-retake').onclick = () => this.reset();

    const reader = new FileReader();
    reader.onload = async (e) => {
      // base64 ohne Data-URL-Präfix
      const base64 = e.target.result.split(',')[1];
      await this.analyze(base64, mimeType);
    };
    reader.readAsDataURL(file);
  }

  async analyze(imageData, mimeType) {
    const result = await api.post('/api/scan', { imageData, mimeType }).catch(() => null);

    this.container.querySelector('#analysis-loading').style.display = 'none';

    if (!result?.extracted) {
      this.container.querySelector('#analysis-fail').style.display = 'block';
      return;
    }

    const e = result.extracted;
    this.extracted = e;

    this.fillForm(e);
    this.container.querySelector('#analysis-form').style.display = 'block';

    // Confidence-Hinweis
    const badge = this.container.querySelector('#confidence-badge');
    if (e.confidence === 'low') {
      badge.textContent = '⚠ Bitte alle Felder prüfen — Lesbarkeit war gering';
      badge.className = 'confidence-badge warn';
    } else if (e.confidence === 'medium') {
      badge.textContent = '~ Einige Felder bitte prüfen';
      badge.className = 'confidence-badge medium';
    } else {
      badge.textContent = '✓ Automatisch erkannt — bitte kurz prüfen';
      badge.className = 'confidence-badge ok';
    }

    this.container.querySelector('#btn-retake2').onclick = () => this.reset();
    this.container.querySelector('#btn-save').onclick = () => this.save();
  }

  fillForm(e) {
    this.container.querySelector('#f-vendor').value = e.vendor ?? '';
    const catSel = this.container.querySelector('#f-category');
    if (e.category) {
      [...catSel.options].forEach(o => { o.selected = o.text === e.category; });
      if (![...catSel.options].some(o => o.selected)) catSel.value = 'Sonstiges';
    }
    this.container.querySelector('#f-amount').value = e.amount ?? '';
    this.container.querySelector('#f-vat').value = e.vatRate ?? 19;
    this.container.querySelector('#f-date').value = e.date ?? '';
    this.container.querySelector('#f-note').value = e.note ?? '';
  }

  async save() {
    const errBox = this.container.querySelector('#analysis-error');
    errBox.style.display = 'none';

    const payload = {
      vendor:   InputValidator.sanitize(this.container.querySelector('#f-vendor').value.trim()),
      category: this.container.querySelector('#f-category').value,
      amount:   parseFloat(this.container.querySelector('#f-amount').value),
      vatRate:  parseInt(this.container.querySelector('#f-vat').value, 10),
      date:     this.container.querySelector('#f-date').value || undefined,
      note:     InputValidator.sanitize(this.container.querySelector('#f-note').value.trim()) || undefined,
    };

    if (!payload.vendor || isNaN(payload.amount) || payload.amount <= 0) {
      errBox.textContent = 'Lieferant und Betrag sind erforderlich.';
      errBox.style.display = 'block';
      return;
    }

    const saveBtn = this.container.querySelector('#btn-save');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Speichert…';

    const saved = await api.post('/api/receipts', payload).catch(() => null);

    if (!saved) {
      errBox.textContent = 'Speichern fehlgeschlagen. Bitte erneut versuchen.';
      errBox.style.display = 'block';
      saveBtn.disabled = false;
      saveBtn.textContent = 'Beleg speichern';
      return;
    }

    this.cleanup();
    this.onSaved(saved);
  }

  reset() {
    this.capturedBlob = null;
    this.extracted = null;
    this.showStep('step-source');
  }

  cleanup() {
    this.stopCamera();
  }
}
