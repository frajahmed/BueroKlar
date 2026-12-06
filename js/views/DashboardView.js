import { InputValidator } from '../security/InputValidator.js';

export class DashboardView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const invoices = app.state.get('invoices') || [];
    const totalIn = invoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.gross, 0);
    const receipts = app.state.get('receipts') || [];
    const totalEx = receipts.reduce((s, r) => s + (r.amount || 0), 0);

    return `
      <div class="view-header">
        <h2>${app.tr('dashboard') || 'Dashboard'}</h2>
        <span class="badge badge-sage" data-t="compliant"></span>
      </div>

      <div class="kpi-row">
        <div class="kpi-card">
          <span class="kpi-label" data-t="income"></span>
          <span class="kpi-value kpi-green">${app.fmt(totalIn)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label" data-t="expenses"></span>
          <span class="kpi-value kpi-red">${app.fmt(totalEx)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Ergebnis</span>
          <span class="kpi-value ${totalIn - totalEx >= 0 ? 'kpi-green' : 'kpi-red'}">${app.fmt(totalIn - totalEx)}</span>
        </div>
      </div>

      <div class="dash-grid">
        <div class="dash-card">
          <h3 data-t="tax_check"></h3>
          <ul class="checklist">
            ${['ch1','ch2','ch3','ch4'].map((k,i) => `
              <li class="check-item ${i < 2 ? 'done' : 'warn'}">
                <span class="check-icon">${i < 2 ? '✓' : '⚠'}</span>
                <span data-t="${k}"></span>
              </li>`).join('')}
          </ul>
        </div>

        <div class="dash-card">
          <h3 data-t="recent_inv"></h3>
          <div class="mini-table">
            ${invoices.slice(-5).reverse().map(inv => `
              <div class="mini-row">
                <span>${InputValidator.sanitize(inv.customer)}</span>
                <span class="status-badge status-${inv.status}" data-t="${inv.status}"></span>
                <span>${app.fmt(inv.gross)}</span>
              </div>`).join('') || '<p class="empty-state">—</p>'}
          </div>
        </div>

        <div class="dash-card">
          <h3 data-t="contract_deadlines"></h3>
          ${(app.state.get('contracts') || []).filter(c => c.isExpiringSoon || new Date(c.end) - new Date() <= 30*86400000).map(c => `
            <div class="deadline-row">
              <span>${InputValidator.sanitize(c.partner)}</span>
              <span class="deadline-date">
                <span data-t="deadline"></span> ${app.fmtDate(c.end)}
              </span>
              <button class="btn btn-xs btn-sage" data-t="extend"></button>
            </div>`).join('') || '<p class="empty-state">—</p>'}
        </div>
      </div>`;
  }
}
