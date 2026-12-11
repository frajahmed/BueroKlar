export class StbView {
  constructor(app) { this.app = app; }

  render() {
    return `
      <div class="view-header">
        <h2 data-t="stb_portal"></h2>
      </div>
      <p class="view-sub" data-t="api_stb_unavailable"></p>`;
  }
}
