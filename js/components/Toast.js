export class Toast {
  constructor() {
    this.container = document.getElementById('toast-container');
    this.container.setAttribute('aria-live', 'polite');
  }

  show(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    this.container.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 250);
    }, 3000);
  }
}
