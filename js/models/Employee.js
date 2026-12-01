// Brutto→Netto rates are fixed statutory rates (2026 DE)
const RATES = {
  health: 0.073,       // employee share
  pension: 0.093,
  unemployment: 0.013,
  care: 0.019,
};

// Tax-class-I lump: simplified ELStAM approximation for previews only
const WAGE_TAX_FACTOR = { 1: 0.15, 2: 0.15, 3: 0.07, 4: 0.15, 5: 0.25, 6: 0.30 };

export class Employee {
  constructor({ firstName, lastName, type, taxClass, gross, startDate }) {
    this.id = `MA-${Date.now()}`;
    this.firstName = firstName;
    this.lastName = lastName;
    this.type = type;         // fulltime | parttime | minijob
    this.taxClass = taxClass;
    this.gross = parseFloat(gross);
    this.startDate = startDate;
  }

  get fullName() { return `${this.firstName} ${this.lastName}`; }

  calcNet(gross = this.gross, tip = 0) {
    if (this.type === 'minijob') {
      // Minijob: no wage tax, no employee SV contributions
      return { gross, wageTax: 0, health: 0, pension: 0, unemployment: 0, care: 0, net: gross + tip };
    }
    const wageTax = +(gross * (WAGE_TAX_FACTOR[this.taxClass] || 0.15)).toFixed(2);
    const health = +(gross * RATES.health).toFixed(2);
    const pension = +(gross * RATES.pension).toFixed(2);
    const unemployment = +(gross * RATES.unemployment).toFixed(2);
    const care = +(gross * RATES.care).toFixed(2);
    const net = +(gross - wageTax - health - pension - unemployment - care + tip).toFixed(2);
    return { gross, wageTax, health, pension, unemployment, care, tip, net };
  }
}
