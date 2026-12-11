import { InputValidator } from '../security/InputValidator.js';

import { Contract } from '../models/Contract.js';

export class ContractsView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const contracts = app.state.get('contracts') || [];
    return `
      <div class="view-header">
        <h2 data-t="contracts"></h2>
        <button class="btn btn-primary" id="new-contract-btn" data-t="new_contract"></button>
      </div>
      <p class="view-sub" data-t="contract_sub"></p>
      ${contracts.filter(c => {
        const days = Math.ceil((new Date(c.end) - new Date()) / 86400000);
        return days <= 30;
      }).map(c => `
        <div class="alert alert-warn">
          <span data-t="contract_warn"></span>${InputValidator.sanitize(c.partner)}
          <button class="btn btn-xs btn-sage" data-t="extend"></button>
        </div>`).join('')}
      <table class="data-table">
        <thead><tr>
          <th data-t="partner"></th>
          <th data-t="contract_type"></th>
          <th data-t="start"></th>
          <th data-t="end"></th>
          <th data-t="monthly_val"></th>
        </tr></thead>
        <tbody>
          ${contracts.map(c => `
            <tr class="${Math.ceil((new Date(c.end)-new Date())/86400000)<=30?'row-warn':''}">
              <td>${InputValidator.sanitize(c.partner)}</td>
              <td>${InputValidator.sanitize(c.type)}</td>
              <td>${app.fmtDate(c.start)}</td>
              <td>${app.fmtDate(c.end)}</td>
              <td>${app.fmt(c.monthlyValue)}</td>
            </tr>`).join('') || `<tr><td colspan="5" class="empty-state">—</td></tr>`}
        </tbody>
      </table>`;
  }

  afterRender() {
    const { app } = this;
    document.getElementById('new-contract-btn')?.addEventListener('click', () => {
      app.modal.open({
        title: app.tr('new_contract_title'),
        body: `
          <div class="form-grid">
            <label class="form-label" data-t="partner"></label>
            <input class="form-input" name="partner" type="text">
            <label class="form-label" data-t="contract_type"></label>
            <input class="form-input" name="type" type="text">
            <label class="form-label" data-t="start"></label>
            <input class="form-input" name="start" type="date">
            <label class="form-label" data-t="end"></label>
            <input class="form-input" name="end" type="date">
            <label class="form-label" data-t="monthly_val"></label>
            <input class="form-input" name="monthlyValue" type="number" min="0" step="0.01">
            <label class="form-label" data-t="notice"></label>
            <input class="form-input" name="notice" type="text">
          </div>`,
        submitLabel: app.tr('create'),
        onSubmit: () => {
          const c = new Contract({
            partner: app.modal.val('partner'),
            type: app.modal.val('type'),
            start: app.modal.val('start'),
            end: app.modal.val('end'),
            monthlyValue: app.modal.val('monthlyValue'),
            notice: app.modal.val('notice'),
          });
          app.state.push('contracts', c);
          app.modal.close();
          app.navigate('contracts');
        }
      });
    });
  }
}
