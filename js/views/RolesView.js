export class RolesView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const roles = [
      { key: 'role_inhaber', access: 'full_access', canSee: ['invoices','receipts','employees','payroll','kasse','contracts','stb','roles'] },
      { key: 'role_emp', access: 'limited', canSee: ['kasse','payroll'] },
      { key: 'role_stb', access: 'read_only', canSee: ['receipts','stb','integrations'] },
      { key: 'role_buch', access: 'limited', canSee: ['receipts','invoices','integrations'] },
    ];
    return `
      <div class="view-header">
        <h2 data-t="roles"></h2>
      </div>
      <p class="view-sub" data-t="roles_sub"></p>
      <div class="roles-grid">
        ${roles.map(r => `
          <div class="role-card">
            <h4 data-t="${r.key}"></h4>
            <span class="badge badge-${r.access === 'full_access' ? 'sage' : 'ink'}" data-t="${r.access}"></span>
            <ul class="perm-list">
              ${r.canSee.map(v => `<li>✓ <span data-t="${v}"></span></li>`).join('')}
            </ul>
          </div>`).join('')}
      </div>`;
  }
}
