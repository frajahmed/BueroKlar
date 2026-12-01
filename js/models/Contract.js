export class Contract {
  constructor({ partner, type, start, end, monthlyValue, notice }) {
    this.id = `VT-${Date.now()}`;
    this.partner = partner;
    this.type = type;
    this.start = start;
    this.end = end;
    this.monthlyValue = parseFloat(monthlyValue);
    this.notice = notice; // e.g. "30 Tage"
  }

  daysUntilExpiry() {
    const diff = new Date(this.end) - new Date();
    return Math.ceil(diff / 86400000);
  }

  get isExpiringSoon() { return this.daysUntilExpiry() <= 30; }
}
