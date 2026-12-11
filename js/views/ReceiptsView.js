import { ScanReceiptView } from './ScanReceiptView.js';
import { InputValidator } from '../security/InputValidator.js';

export class ReceiptsView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const receipts = app.state.get('receipts') || [];
    return `
      <div class="view-header">
        <h2 data-t="receipts"></h2>
        <div style="display:flex;gap:8px">
          <button class="btn btn-outline btn-sm" id="btn-scan-receipt">📷 Scannen</button>
          <button class="btn btn-primary" id="upload-receipt-btn" data-t="upload"></button>
        </div>
      </div>
      <p class="note-banner" data-t="gobd_note"></p>
      <table class="data-table">
        <thead><tr>
          <th data-t="col_date"></th>
          <th>Lieferant</th>
          <th>Kategorie</th>
          <th data-t="col_amount"></th>
          <th>MwSt</th>
          <th data-t="col_receipt"></th>
        </tr></thead>
        <tbody>
          ${receipts.map(r => `
            <tr>
              <td>${app.fmtDate(r.date)}</td>
              <td>${InputValidator.sanitize(r.vendor || r.desc || '—')}</td>
              <td>${InputValidator.sanitize(r.category || '—')}</td>
              <td>${app.fmt(r.amount)}</td>
              <td>${r.vat_rate ?? r.vatRate ?? '—'} %</td>
              <td><span class="file-chip">📎 ${InputValidator.sanitize(r.filename || '—')}</span></td>
            </tr>`).join('') || `<tr><td colspan="6" class="empty-state">Noch keine Belege — jetzt scannen!</td></tr>`}
        </tbody>
      </table>`;
  }

  afterRender() {
    document.getElementById('btn-scan-receipt')?.addEventListener('click', () => {
      this._openScanner();
    });

    document.getElementById('upload-receipt-btn')?.addEventListener('click', () => {
      this._openUpload();
    });
  }

  _openScanner() {
    const { app } = this;
    // Scanner-View übernimmt den kompletten Container
    const container = document.querySelector('#main-content') || document.querySelector('.main');
    if (!container) return;

    const scanner = new ScanReceiptView(container, (saved) => {
      if (saved) {
        // Gespeicherter Beleg in State aufnehmen und View neu rendern
        const receipts = app.state.get('receipts') || [];
        app.state.set('receipts', [saved, ...receipts]);
      }
      // Zurück zur Belege-Übersicht
      app.navigate('receipts');
    });

    scanner.render();
  }

  _openUpload() {
    const { app } = this;
    app.modal.open({
      title: app.tr('upload'),
      body: `
        <div class="form-grid">
          <label class="form-label">Lieferant</label>
          <input class="form-input" name="vendor" type="text" maxlength="200">
          <label class="form-label" data-t="col_date"></label>
          <input class="form-input" name="date" type="date" value="${new Date().toISOString().slice(0, 10)}">
          <label class="form-label">Bruttobetrag (€)</label>
          <input class="form-input" name="amount" type="number" step="0.01">
          <label class="form-label">MwSt</label>
          <select class="form-input" name="vatRate">
            <option value="19">19 %</option>
            <option value="7">7 %</option>
            <option value="0">0 %</option>
          </select>
        </div>`,
      submitLabel: app.tr('book'),
      onSubmit: () => {
        app.state.push('receipts', {
          date: app.modal.val('date'),
          vendor: app.modal.val('vendor'),
          amount: parseFloat(app.modal.val('amount')),
          vatRate: parseInt(app.modal.val('vatRate'), 10),
          category: 'Sonstiges',
        });
        app.modal.close();
        app.navigate('receipts');
      },
    });
  }
}
