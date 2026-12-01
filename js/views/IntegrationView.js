export class IntegrationView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const integrations = [
      { id: 'datev', name: 'DATEV', icon: '📊', desc: app.tr('datev_desc'), connected: false },
      { id: 'elster', name: 'ELSTER', icon: '🏛', desc: app.tr('elster_desc'), connected: true },
    ];
    return `
      <div class="view-header">
        <h2>Integrationen</h2>
      </div>
      <p class="view-sub" data-t="int_sub"></p>
      <p class="note-banner" data-t="int_info"></p>
      <div class="int-grid">
        ${integrations.map(int => `
          <div class="int-card">
            <div class="int-icon">${int.icon}</div>
            <div class="int-body">
              <strong>${int.name}</strong>
              <span>${int.desc}</span>
            </div>
            <button class="btn ${int.connected ? 'btn-sage' : 'btn-primary'}">
              ${int.connected ? '✓ Verbunden' : app.tr('continue')}
            </button>
          </div>`).join('')}
      </div>
      <h3 data-t="transfer_log"></h3>
      <table class="data-table">
        <thead><tr>
          <th data-t="col_date"></th>
          <th></th>
          <th></th>
        </tr></thead>
        <tbody>
          <tr><td>${app.fmtDate(new Date())}</td><td>ELSTER UStVA</td><td><span class="status-badge status-paid" data-t="confirmed"></span></td></tr>
          <tr><td>${app.fmtDate(new Date(Date.now()-86400000*3))}</td><td>DATEV Export</td><td><span class="status-badge status-open" data-t="transferred"></span></td></tr>
        </tbody>
      </table>`;
  }
}
