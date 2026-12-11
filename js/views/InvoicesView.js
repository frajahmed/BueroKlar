import { recordSubmission } from '../BookkeepingApi.js';
import { InputValidator } from '../security/InputValidator.js';

export class InvoicesView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const invoices = app.state.get('invoices') || [];
    return `
      <div class="view-header">
        <h2 data-t="invoices"></h2>
        <button class="btn btn-primary" id="new-inv-btn" data-t="new_inv"></button>
      </div>
      <div class="filter-bar">
        ${['all','paid','open','overdue'].map(s => `
          <button class="filter-btn ${s==='all'?'active':''}" data-filter="${s}" data-t="${s==='all'?'all':s}"></button>`).join('')}
        <input class="search-input" type="search" data-t-ph="search" id="inv-search">
      </div>
      <table class="data-table" id="inv-table">
        <thead><tr>
          <th data-t="col_nr"></th>
          <th data-t="col_customer"></th>
          <th data-t="col_date"></th>
          <th data-t="col_amount"></th>
          <th></th>
        </tr></thead>
        <tbody>
          ${invoices.length ? invoices.map(inv => `
            <tr data-status="${inv.status}">
              <td>${InputValidator.sanitize(inv.nr || inv.id)}</td>
              <td>${InputValidator.sanitize(inv.customer)}</td>
              <td>${app.fmtDate(inv.date)}</td>
              <td>${app.fmt(inv.gross)}</td>
              <td><span class="status-badge status-${inv.status}" data-t="${inv.status}"></span></td>
            </tr>`).join('') : `<tr><td colspan="5" class="empty-state" data-t="all"></td></tr>`}
        </tbody>
      </table>`;
  }

  afterRender() {
    const { app } = this;
    document.getElementById('new-inv-btn')?.addEventListener('click', () => this._openForm());

    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const filter = btn.dataset.filter;
        document.querySelectorAll('#inv-table tbody tr').forEach(row => {
          row.style.display = filter === 'all' || row.dataset.status === filter ? '' : 'none';
        });
      });
    });

    document.getElementById('inv-search')?.addEventListener('input', e => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('#inv-table tbody tr').forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });
  }

  _openForm() {
    const { app } = this;
    const submit = recordSubmission(app.api, 'invoices');
    app.modal.open({
      title: app.tr('new_inv_title'),
      body: `
        <div class="form-grid">
          <label class="form-label" data-t="customer"></label>
          <input class="form-input" name="customer" type="text" required maxlength="200">
          <label class="form-label" data-t="service"></label>
          <input class="form-input" name="service" type="text" required maxlength="500">
          <label class="form-label" data-t="net_amount"></label>
          <input class="form-input" name="net" type="number" min="0.01" max="9999999" step="0.01" required>
          <label class="form-label" data-t="vat"></label>
          <select class="form-input" name="vatRate">
            <option value="19">19%</option>
            <option value="7">7%</option>
            <option value="0">0%</option>
          </select>
          <label class="form-label" data-t="payment_days"></label>
          <input class="form-input" name="paymentDays" type="number" value="14" min="0" max="365" required>
        </div>`,
      submitLabel: app.tr('create'),
      onSubmit: () => submit({
        customer: app.modal.val('customer'),
        service: app.modal.val('service'),
        net: Number(app.modal.val('net')),
        vatRate: Number(app.modal.val('vatRate')),
        paymentDays: Number(app.modal.val('paymentDays')),
      }),
      onSuccess: inv => {
        app.modal.close();
        app.toast.show(`${app.tr('new_inv')} ${inv.nr}`);
        app.navigate('invoices');
      },
      onError: error => app.toast.show(app.errorMessage(error), 'error'),
    });
  }
}
