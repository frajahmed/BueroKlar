export class ReceiptsView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const receipts = app.state.get('receipts') || [];
    return `
      <div class="view-header">
        <h2 data-t="receipts"></h2>
        <button class="btn btn-primary" id="upload-receipt-btn" data-t="upload"></button>
      </div>
      <p class="note-banner" data-t="gobd_note"></p>
      <table class="data-table">
        <thead><tr>
          <th data-t="col_date"></th>
          <th data-t="col_desc"></th>
          <th data-t="col_amount"></th>
          <th data-t="col_receipt"></th>
          <th data-t="col_account"></th>
        </tr></thead>
        <tbody>
          ${receipts.map(r => `
            <tr>
              <td>${app.fmtDate(r.date)}</td>
              <td>${r.desc}</td>
              <td>${app.fmt(r.amount)}</td>
              <td><span class="file-chip">📎 ${r.filename || '—'}</span></td>
              <td>${r.account || '—'} <button class="btn btn-xs" data-t="confirm_all"></button></td>
            </tr>`).join('') || `<tr><td colspan="5" class="empty-state">—</td></tr>`}
        </tbody>
      </table>`;
  }

  afterRender() {
    document.getElementById('upload-receipt-btn')?.addEventListener('click', () => {
      this._openUpload();
    });
  }

  _openUpload() {
    const { app } = this;
    app.modal.open({
      title: app.tr('upload'),
      body: `
        <div class="form-grid">
          <label class="form-label" data-t="col_date"></label>
          <input class="form-input" name="date" type="date" value="${new Date().toISOString().slice(0,10)}">
          <label class="form-label" data-t="col_desc"></label>
          <input class="form-input" name="desc" type="text">
          <label class="form-label" data-t="col_amount"></label>
          <input class="form-input" name="amount" type="number" step="0.01">
        </div>`,
      submitLabel: app.tr('book'),
      onSubmit: () => {
        app.state.push('receipts', {
          date: app.modal.val('date'),
          desc: app.modal.val('desc'),
          amount: parseFloat(app.modal.val('amount')),
          account: 'KI: Bürobedarf',
          filename: 'beleg.pdf',
        });
        app.modal.close();
        app.navigate('receipts');
      }
    });
  }
}
