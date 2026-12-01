export class Modal {
  constructor(i18n) {
    this.i18n = i18n;
    this.el = this._build();
    document.body.appendChild(this.el);
  }

  _build() {
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3 class="modal-title"></h3>
          <button class="modal-close" aria-label="Close">✕</button>
        </div>
        <div class="modal-body"></div>
        <div class="modal-footer">
          <button class="btn btn-ghost modal-cancel" data-t="cancel"></button>
          <button class="btn btn-primary modal-submit"></button>
        </div>
      </div>`;
    el.querySelector('.modal-close').onclick = () => this.close();
    el.querySelector('.modal-cancel').onclick = () => this.close();
    el.addEventListener('click', e => { if (e.target === el) this.close(); });
    return el;
  }

  open({ title, body, submitLabel, onSubmit }) {
    this.el.querySelector('.modal-title').textContent = title;
    this.el.querySelector('.modal-body').innerHTML = body;
    const submitBtn = this.el.querySelector('.modal-submit');
    submitBtn.textContent = submitLabel || this.i18n.tr('save');
    submitBtn.onclick = onSubmit;
    this.el.classList.add('open');
    this.i18n.applyAll();
    this.el.querySelector('input, select, textarea')?.focus();
  }

  close() { this.el.classList.remove('open'); }

  val(name) {
    const el = this.el.querySelector(`[name="${name}"]`);
    return el?.value?.trim() ?? '';
  }
}
