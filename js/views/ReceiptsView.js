import { ScanReceiptView } from './ScanReceiptView.js';
import { recordSubmission } from '../BookkeepingApi.js';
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
          <button class="btn btn-primary" id="upload-receipt-btn" data-t="api_add_receipt"></button>
        </div>
      </div>
      <table class="data-table">
        <thead><tr>
          <th data-t="col_date"></th>
          <th>Lieferant</th>
          <th>Kategorie</th>
          <th data-t="col_amount"></th>
          <th>MwSt</th>
          <th data-t="api_note"></th>
        </tr></thead>
        <tbody>
          ${receipts.map(r => `
            <tr>
              <td>${app.fmtDate(r.date)}</td>
              <td>${InputValidator.sanitize(r.vendor || r.desc || '—')}</td>
              <td>${InputValidator.sanitize(r.category || '—')}</td>
              <td>${app.fmt(r.amount)}</td>
              <td>${r.vatRate} %</td>
              <td>${InputValidator.sanitize(r.note || '—')}</td>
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
    const container = document.getElementById('view-container');
    this.scanner = new ScanReceiptView(this.app, container);
    this.scanner.render();
  }

  beforeLeave() {
    this.scanner?.dispose();
    this.scanner = null;
  }

  _openUpload() {
    const { app } = this;
    const submit = recordSubmission(app.api, 'receipts');
    app.modal.open({
      title: app.tr('api_add_receipt'),
      body: `
        <div class="form-grid">
          <label class="form-label">Lieferant</label>
          <input class="form-input" name="vendor" type="text" maxlength="200" required>
          <label class="form-label" data-t="col_date"></label>
          <input class="form-input" name="date" type="date" value="${new Date().toISOString().slice(0, 10)}" required>
          <label class="form-label">Bruttobetrag (€)</label>
          <input class="form-input" name="amount" type="number" min="0.01" max="9999999" step="0.01" required>
          <label class="form-label">MwSt</label>
          <select class="form-input" name="vatRate">
            <option value="19">19 %</option>
            <option value="7">7 %</option>
            <option value="0">0 %</option>
          </select>
        </div>`,
      submitLabel: app.tr('book'),
      onSubmit: () => submit({
        date: app.modal.val('date'),
        vendor: app.modal.val('vendor'),
        amount: Number(app.modal.val('amount')),
        vatRate: Number(app.modal.val('vatRate')),
        category: 'Sonstiges',
      }),
      onSuccess: () => {
        app.modal.close();
        app.toast.show(app.tr('api_receipt_saved'));
        app.navigate('receipts');
      },
      onError: error => app.toast.show(app.errorMessage(error), 'error'),
    });
  }
}
