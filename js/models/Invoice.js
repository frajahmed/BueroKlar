export class Invoice {
  constructor({ customer, service, net, vatRate = 19, paymentDays = 14, date }) {
    this.id = `RE-${Date.now()}`;
    this.nr = null; // set by App when saving
    this.customer = customer;
    this.service = service;
    this.net = parseFloat(net);
    this.vatRate = vatRate;
    this.vat = +(this.net * vatRate / 100).toFixed(2);
    this.gross = +(this.net + this.vat).toFixed(2);
    this.paymentDays = paymentDays;
    this.date = date || new Date().toISOString().slice(0, 10);
    this.dueDate = this._addDays(this.date, paymentDays);
    this.status = 'open'; // open | paid | overdue
  }

  _addDays(dateStr, days) {
    const d = new Date(dateStr);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  markPaid() { this.status = 'paid'; return this; }

  get isOverdue() {
    return this.status === 'open' && new Date(this.dueDate) < new Date();
  }
}
