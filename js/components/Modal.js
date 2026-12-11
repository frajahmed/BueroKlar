export class Modal {
  constructor(i18n) {
    this.i18n = i18n;
    this.el = document.getElementById('modal-bg');
    this.el.querySelector('.modal-close').onclick = () => this.close();
    this.el.querySelector('.modal-cancel').onclick = () => this.close();
    this.el.addEventListener('click', e => { if (e.target === this.el) this.close(); });
  }

  open({ title, body, submitLabel, onSubmit, onSuccess, onError }) {
    this.el.querySelector('.modal-title').textContent = title;
    this.el.querySelector('.modal-body').innerHTML = body;
    const submitBtn = this.el.querySelector('.modal-submit');
    submitBtn.disabled = false;
    submitBtn.textContent = submitLabel || this.i18n.tr('save');
    const submit = async () => {
      for (const field of this.el.querySelectorAll('input, select, textarea')) {
        if (!field.reportValidity()) return;
      }
      submitBtn.disabled = true;
      try {
        const result = await onSubmit();
        if (submitBtn.onclick === submit) onSuccess?.(result);
      } catch (error) {
        if (submitBtn.onclick === submit && onError) onError(error);
        else if (!onError) throw error;
      } finally {
        if (submitBtn.onclick === submit) submitBtn.disabled = false;
      }
    };
    submitBtn.onclick = submit;
    this.el.classList.add('on');
    this.i18n.applyAll();
    this.el.querySelector('input, select, textarea')?.focus();
  }

  close() {
    this.el.classList.remove('on');
    this.el.querySelector('.modal-submit').onclick = null;
    this.el.querySelector('.modal-body').replaceChildren();
  }

  val(name) {
    const el = this.el.querySelector(`[name="${name}"]`);
    return el?.value?.trim() ?? '';
  }
}
