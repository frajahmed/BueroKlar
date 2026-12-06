import { InputValidator } from '../security/InputValidator.js';

export class PayrollView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const employees = app.state.get('employees') || [];
    return `
      <div class="view-header">
        <h2 data-t="payroll"></h2>
        <button class="btn btn-primary" id="calc-payroll-btn" data-t="create_payslip"></button>
      </div>
      <p class="view-sub" data-t="payroll_sub"></p>
      <p class="note-banner" data-t="payroll_info"></p>

      <div class="payroll-calc" id="payroll-calc">
        <h3 data-t="create_payslip_title"></h3>
        <div class="form-grid form-inline">
          <label class="form-label" data-t="employee"></label>
          <select class="form-input" id="pr-emp">
            ${employees.map(e => `<option value="${InputValidator.sanitize(e.id)}">${InputValidator.sanitize(e.firstName)} ${InputValidator.sanitize(e.lastName)}</option>`).join('')}
            ${!employees.length ? `<option disabled>—</option>` : ''}
          </select>
          <label class="form-label" data-t="gross"></label>
          <input class="form-input" id="pr-gross" type="number" value="3000" min="0" step="100">
          <label class="form-label" data-t="tip"></label>
          <input class="form-input" id="pr-tip" type="number" value="0" min="0">
        </div>
        <button class="btn btn-sage" id="pr-calc-btn" data-t="calc_payroll"></button>
        <div id="pr-result" class="payslip-preview hidden"></div>
      </div>`;
  }

  afterRender() {
    const { app } = this;
    document.getElementById('pr-calc-btn')?.addEventListener('click', () => {
      const employees = app.state.get('employees') || [];
      const empId = document.getElementById('pr-emp')?.value;
      const emp = employees.find(e => e.id === empId);
      if (!emp) return;

      const gross = parseFloat(document.getElementById('pr-gross').value);
      const tip = parseFloat(document.getElementById('pr-tip').value) || 0;
      const breakdown = emp.calcNet(gross, tip);

      const rows = [
        ['gross', breakdown.gross],
        ['wage_tax', -breakdown.wageTax],
        ['health_ins', -breakdown.health],
        ['pension', -breakdown.pension],
        ['unemployment', -breakdown.unemployment],
        ['care_ins', -breakdown.care],
      ];

      document.getElementById('pr-result').innerHTML = `
        <div class="payslip">
          <div class="payslip-header">
            <strong>${InputValidator.sanitize(emp.firstName)} ${InputValidator.sanitize(emp.lastName)}</strong>
            <span>${new Date().toLocaleString(app.i18n.lang, {month:'long', year:'numeric'})}</span>
          </div>
          ${rows.map(([key, val]) => `
            <div class="payslip-row">
              <span data-t="${key}"></span>
              <span class="${val < 0 ? 'neg' : ''}">${app.fmt(Math.abs(val))}</span>
            </div>`).join('')}
          ${tip > 0 ? `<div class="payslip-row"><span data-t="tip"></span><span>+${app.fmt(tip)}</span></div>` : ''}
          <div class="payslip-row payslip-net">
            <strong data-t="net_salary"></strong>
            <strong>${app.fmt(breakdown.net)}</strong>
          </div>
        </div>`;
      document.getElementById('pr-result').classList.remove('hidden');
      app.i18n.applyAll();
    });
  }
}
