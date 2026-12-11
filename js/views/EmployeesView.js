import { recordSubmission } from '../BookkeepingApi.js';
import { InputValidator } from '../security/InputValidator.js';

export class EmployeesView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const employees = app.state.get('employees') || [];
    return `
      <div class="view-header">
        <h2 data-t="employees"></h2>
        <button class="btn btn-primary" id="add-emp-btn" data-t="add_emp"></button>
      </div>
      <p class="view-sub" data-t="emp_sub"></p>
      <div class="card-grid">
        ${employees.map(emp => {
          const fn = InputValidator.sanitize(emp.firstName);
          const ln = InputValidator.sanitize(emp.lastName);
          return `
          <div class="emp-card">
            <div class="emp-avatar">${InputValidator.sanitize(emp.firstName[0] || '?')}${InputValidator.sanitize(emp.lastName[0] || '?')}</div>
            <div class="emp-info">
              <strong>${fn} ${ln}</strong>
              <span>${emp.type ? InputValidator.sanitize(app.tr(emp.type)) : '—'}</span>
            </div>
            <div class="emp-gross">${app.fmt(emp.gross)}</div>
          </div>`;
        }).join('') || `<p class="empty-state">—</p>`}
      </div>`;
  }

  afterRender() {
    document.getElementById('add-emp-btn')?.addEventListener('click', () => this._openForm());
  }

  _openForm() {
    const { app } = this;
    const submit = recordSubmission(app.api, 'employees');
    app.modal.open({
      title: app.tr('add_emp_title'),
      body: `
        <div class="form-grid">
          <label class="form-label" data-t="first_name"></label>
          <input class="form-input" name="firstName" type="text" required maxlength="100">
          <label class="form-label" data-t="last_name"></label>
          <input class="form-input" name="lastName" type="text" required maxlength="100">
          <label class="form-label" data-t="emp_type"></label>
          <select class="form-input" name="type">
            <option value="fulltime" data-t="fulltime"></option>
            <option value="parttime" data-t="parttime"></option>
            <option value="minijob" data-t="minijob"></option>
          </select>
          <label class="form-label" data-t="tax_class"></label>
          <select class="form-input" name="taxClass">
            ${[1,2,3,4,5,6].map(n => `<option value="${n}">${n}</option>`).join('')}
          </select>
          <label class="form-label">Bruttolohn (€)</label>
          <input class="form-input" name="gross" type="number" min="0.01" max="999999" step="0.01" value="3000" required>
          <label class="form-label" data-t="start_date"></label>
          <input class="form-input" name="startDate" type="date" value="${new Date().toISOString().slice(0,10)}" required>
        </div>`,
      submitLabel: app.tr('create'),
      onSubmit: () => submit({
        firstName: app.modal.val('firstName'),
        lastName: app.modal.val('lastName'),
        type: app.modal.val('type'),
        taxClass: Number(app.modal.val('taxClass')),
        salaryGross: Number(app.modal.val('gross')),
        startDate: app.modal.val('startDate'),
      }),
      onSuccess: emp => {
        app.modal.close();
        app.toast.show(emp.fullName);
        app.navigate('employees');
      },
      onError: error => app.toast.show(app.errorMessage(error), 'error'),
    });
  }
}
