export class StbView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    return `
      <div class="view-header">
        <h2 data-t="stb_portal"></h2>
        <button class="btn btn-primary" data-t="invite_stb"></button>
      </div>
      <p class="view-sub" data-t="stb_sub"></p>
      <div class="stb-layout">
        <div class="stb-info-card">
          <div class="stb-firm">
            <div class="firm-avatar">STB</div>
            <div>
              <strong data-t="connected_firm"></strong>
              <span>Mustermann Steuerberatung GmbH</span>
            </div>
          </div>
          <p class="stb-access-note" data-t="stb_access"></p>
          <p class="stb-note-small" data-t="stb_note"></p>
        </div>

        <div class="stb-approvals">
          <h3 data-t="approvals"></h3>
          ${['Oktober Buchungen', 'UStVA Q3', 'EÜR Entwurf'].map(item => `
            <div class="approval-row">
              <span>${item}</span>
              <div class="approval-actions">
                <button class="btn btn-xs btn-ghost" data-t="review"></button>
                <button class="btn btn-xs btn-sage" data-t="approve"></button>
              </div>
            </div>`).join('')}
        </div>

        <div class="stb-features">
          <div class="feature-card">
            <h4 data-t="annual_eur"></h4>
            <button class="btn btn-sage" data-t="prepare"></button>
          </div>
          <div class="feature-card">
            <h4 data-t="preaccounting"></h4>
            <span class="badge badge-sage" data-t="saves_time"></span>
          </div>
        </div>
      </div>`;
  }
}
