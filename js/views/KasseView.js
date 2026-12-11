import { InputValidator } from '../security/InputValidator.js';

export class KasseView {
  constructor(app) { this.app = app; }

  render() {
    const { app } = this;
    const products = app.state.get('kasseItems') || this._defaultProducts();
    const cart = app.state.get('kasseCart') || [];
    const total = cart.reduce((s, i) => s + i.price * i.qty, 0);

    return `
      <div class="view-header">
        <h2 data-t="cash_register"></h2>
        <span class="badge badge-sage" data-t="tse_sub"></span>
      </div>
      <div class="kasse-layout">
        <div class="kasse-products">
          <h3 data-t="products"></h3>
          <div class="product-grid">
            ${products.map(p => `
              <button class="product-btn" data-price="${p.price}" data-name="${InputValidator.sanitize(p.name)}">
                <span>${InputValidator.sanitize(p.name)}</span>
                <span class="product-price">${app.fmt(p.price)}</span>
              </button>`).join('')}
          </div>
        </div>
        <div class="kasse-cart">
          <h3 data-t="receipt"></h3>
          <div class="cart-items" id="cart-items">
            ${cart.length ? cart.map(i => `
              <div class="cart-row">
                <span>${InputValidator.sanitize(i.name)}</span>
                <span>×${i.qty}</span>
                <span>${app.fmt(i.price * i.qty)}</span>
              </div>`).join('') : `<p class="empty-state" data-t="tap_items"></p>`}
          </div>
          <div class="cart-total">
            <span data-t="total"></span>
            <strong id="cart-total">${app.fmt(total)}</strong>
          </div>
          <div class="cart-actions">
            <button class="btn btn-ghost" id="clear-cart-btn" data-t="cancel"></button>
            <button class="btn btn-primary" id="pay-btn" data-t="pay"></button>
          </div>
        </div>
      </div>`;
  }

  _defaultProducts() {
    return [
      { name: 'Haarschnitt', price: 25 },
      { name: 'Färben', price: 60 },
      { name: 'Kaffee', price: 3.5 },
      { name: 'Espresso', price: 2.5 },
    ];
  }

  afterRender() {
    const { app } = this;
    document.querySelectorAll('.product-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cart = [...(app.state.get('kasseCart') || [])];
        const name = btn.dataset.name;
        const price = parseFloat(btn.dataset.price);
        const existing = cart.find(i => i.name === name);
        if (existing) existing.qty++;
        else cart.push({ name, price, qty: 1 });
        app.state.set('kasseCart', cart);
        app.navigate('kasse');
      });
    });

    document.getElementById('clear-cart-btn')?.addEventListener('click', () => {
      app.state.set('kasseCart', []);
      app.navigate('kasse');
    });

    document.getElementById('pay-btn')?.addEventListener('click', () => {
      const cart = app.state.get('kasseCart') || [];
      if (!cart.length) return;
      const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
      app.state.push('receipts', {
        date: new Date().toISOString().slice(0, 10),
        desc: cart.map(i => `${i.name}×${i.qty}`).join(', '),
        amount: total,
        account: 'Kasse',
        filename: `bon-${Date.now()}.pdf`,
      });
      app.state.set('kasseCart', []);
      app.toast.show(app.fmt(total));
      app.navigate('kasse');
    });
  }
}
