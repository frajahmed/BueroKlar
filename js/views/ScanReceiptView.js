import { recognizeText } from '../scanner/ocr.js';
import { parseReceiptText } from '../scanner/receiptParser.js';
import { recordSubmission } from '../BookkeepingApi.js';

const CATEGORIES = ['Bürobedarf', 'Bewirtung', 'Reise', 'Software', 'Marketing', 'Sonstiges'];

const CONFIDENCE_HINTS = {
  high:   { css: 'ok',     text: '✓ Automatisch erkannt — bitte kurz prüfen' },
  medium: { css: 'medium', text: '~ Einige Felder bitte prüfen' },
  low:    { css: 'warn',   text: '⚠ Bitte alle Felder prüfen — Lesbarkeit war gering' },
};

export class ScanReceiptView {
  constructor(app, container) {
    this.app = app;
    this.container = container;
    this.stream = null;
    this.disposed = false;
    this.submit = recordSubmission(app.api, 'receipts');
  }

  render() {
    this.container.innerHTML = `
      <div class="scan-wrapper">
        <div class="scan-header">
          <button class="btn btn-outline btn-sm" id="scan-back">← Zurück</button>
          <h2 class="scan-title">Beleg scannen</h2>
        </div>

        <p class="scan-privacy">Die Texterkennung läuft komplett auf diesem Gerät. Das Foto wird nirgendwohin gesendet.</p>

        <div id="step-source" class="scan-step">
          <div class="scan-source-buttons">
            <button class="btn btn-dark" id="btn-camera">📷 Kamera öffnen</button>
            <button class="btn btn-outline" id="btn-upload">📁 Bild hochladen</button>
            <input type="file" id="file-input" accept="image/*" hidden>
          </div>
        </div>

        <div id="step-camera" class="scan-step" hidden>
          <div class="camera-frame">
            <video id="camera-video" autoplay playsinline muted></video>
            <div class="camera-overlay"><div class="camera-guide">Beleg im Bild zentrieren</div></div>
          </div>
          <div class="scan-actions">
            <button class="btn btn-outline btn-sm" id="btn-cancel-camera">Abbrechen</button>
            <button class="btn btn-dark" id="btn-capture">Foto aufnehmen</button>
          </div>
        </div>

        <div id="step-preview" class="scan-step" hidden>
          <div class="preview-layout">
            <div class="preview-image-wrap">
              <img id="preview-img" alt="Vorschau des Belegs">
            </div>
            <div class="preview-analysis">
              <div id="analysis-loading" class="analysis-loading">
                <div class="spinner"></div>
                <span id="analysis-status">Text wird erkannt…</span>
              </div>
              <div id="analysis-form" hidden>
                <div class="confidence-badge" id="confidence-badge"></div>
                <div class="form-group">
                  <label for="f-vendor">Lieferant</label>
                  <input type="text" id="f-vendor" maxlength="200">
                </div>
                <div class="form-group">
                  <label for="f-category">Kategorie</label>
                  <select id="f-category">
                    ${CATEGORIES.map(c => `<option>${c}</option>`).join('')}
                  </select>
                </div>
                <div class="form-row">
                  <div class="form-group">
                    <label for="f-amount">Bruttobetrag (€)</label>
                    <input type="number" id="f-amount" step="0.01" min="0.01" max="9999999" required>
                  </div>
                  <div class="form-group">
                    <label for="f-vat">MwSt</label>
                    <select id="f-vat">
                      <option value="19">19 %</option>
                      <option value="7">7 %</option>
                      <option value="0">0 %</option>
                    </select>
                  </div>
                </div>
                <div class="form-group">
                  <label for="f-date">Datum</label>
                  <input type="date" id="f-date">
                </div>
                <div class="form-group">
                  <label for="f-note">Notiz</label>
                  <input type="text" id="f-note" maxlength="500">
                </div>
                <div id="analysis-error" class="scan-error" hidden></div>
                <div class="scan-actions">
                  <button class="btn btn-outline btn-sm" id="btn-retake">Neu aufnehmen</button>
                  <button class="btn btn-sage" id="btn-save">Beleg speichern</button>
                </div>
              </div>
              <div id="analysis-fail" class="scan-error" hidden></div>
              <button class="btn btn-outline btn-sm" id="btn-retake-fail" hidden>Neu aufnehmen</button>
            </div>
          </div>
        </div>
      </div>`;

    this.bindEvents();
  }

  $(selector) { return this.container.querySelector(selector); }

  bindEvents() {
    this.$('#scan-back').onclick = () => this.close();
    this.$('#btn-camera').onclick = () => this.startCamera();
    this.$('#btn-upload').onclick = () => this.$('#file-input').click();
    this.$('#file-input').onchange = event => {
      const file = event.target.files[0];
      if (file) this.analyze(file);
    };
    this.$('#btn-retake').onclick = () => this.reset();
    this.$('#btn-retake-fail').onclick = () => this.reset();
    this.$('#btn-save').onclick = () => this.save();
  }

  showStep(stepId) {
    ['step-source', 'step-camera', 'step-preview'].forEach(id => {
      this.$(`#${id}`).hidden = id !== stepId;
    });
  }

  async startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (this.disposed) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
    } catch {
      if (!this.disposed) {
        this.app.toast.show('Kein Kamerazugriff. Bitte Berechtigung erteilen oder ein Bild hochladen.', 'error');
      }
      return;
    }

    const video = this.$('#camera-video');
    video.srcObject = this.stream;
    this.showStep('step-camera');

    this.$('#btn-capture').onclick = () => this.capture(video);
    this.$('#btn-cancel-camera').onclick = () => {
      this.stopCamera();
      this.showStep('step-source');
    };
  }

  capture(video) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    this.stopCamera();
    canvas.toBlob(blob => this.analyze(blob), 'image/jpeg', 0.92);
  }

  stopCamera() {
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
  }

  async analyze(imageBlob) {
    if (this.disposed || !imageBlob) return;
    this.revokePreview();
    this.previewUrl = URL.createObjectURL(imageBlob);
    this.$('#preview-img').src = this.previewUrl;
    this.showStep('step-preview');

    this.$('#analysis-loading').hidden = false;
    this.$('#analysis-form').hidden = true;
    this.$('#analysis-fail').hidden = true;
    this.$('#btn-retake-fail').hidden = true;

    try {
      const text = await recognizeText(imageBlob, progress => {
        if (!this.disposed) {
          this.$('#analysis-status').textContent = `Text wird erkannt… ${Math.round(progress * 100)} %`;
        }
      });
      if (this.disposed) return;
      this.fillForm(parseReceiptText(text));
      this.$('#analysis-form').hidden = false;
    } catch {
      if (this.disposed) return;
      this.$('#analysis-fail').textContent = 'Der Beleg konnte nicht gelesen werden. Bitte erneut aufnehmen oder die Felder manuell ausfüllen.';
      this.$('#analysis-fail').hidden = false;
      this.$('#analysis-form').hidden = false;
      this.$('#btn-retake-fail').hidden = false;
    } finally {
      if (!this.disposed) this.$('#analysis-loading').hidden = true;
    }
  }

  fillForm(parsed) {
    this.$('#f-vendor').value = parsed.vendor ?? '';
    this.$('#f-category').value = parsed.category;
    this.$('#f-amount').value = parsed.amount ?? '';
    this.$('#f-vat').value = String(parsed.vatRate);
    this.$('#f-date').value = parsed.date ?? '';
    this.$('#f-note').value = parsed.note ?? '';

    const hint = CONFIDENCE_HINTS[parsed.confidence];
    const badge = this.$('#confidence-badge');
    badge.textContent = hint.text;
    badge.className = `confidence-badge ${hint.css}`;
  }

  async save() {
    const button = this.$('#btn-save');
    const errorBox = this.$('#analysis-error');
    if (button.disabled) return;
    errorBox.hidden = true;
    const vendor = this.$('#f-vendor').value.trim();
    const amountField = this.$('#f-amount');
    if (!amountField.reportValidity()) return;

    if (!vendor) {
      errorBox.textContent = 'Bitte einen Lieferanten eingeben.';
      errorBox.hidden = false;
      return;
    }

    const receipt = {
      vendor,
      category: this.$('#f-category').value,
      amount: Number(amountField.value),
      vatRate: Number(this.$('#f-vat').value),
      date: this.$('#f-date').value || undefined,
      note: this.$('#f-note').value.trim() || undefined,
    };

    const retake = this.$('#btn-retake');
    button.disabled = true;
    retake.disabled = true;
    try {
      await this.submit(receipt);
      if (this.disposed) return;
      this.app.toast.show(this.app.tr('api_receipt_saved'));
      this.close();
    } catch (error) {
      if (!this.disposed) {
        errorBox.textContent = this.app.errorMessage(error);
        errorBox.hidden = false;
      }
    } finally {
      button.disabled = false;
      retake.disabled = false;
    }
  }

  reset() {
    this.revokePreview();
    this.showStep('step-source');
  }

  revokePreview() {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
  }

  dispose() {
    this.disposed = true;
    this.stopCamera();
    this.revokePreview();
  }

  close() {
    this.app.navigate('receipts');
  }
}
