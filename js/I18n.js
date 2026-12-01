import { T, LANGS } from '../i18n/translations.js';

export class I18n {
  constructor() {
    this.lang = localStorage.getItem('bk_lang') || 'de';
  }

  tr(key) {
    return (T[this.lang]?.[key]) ?? T.de[key] ?? key;
  }

  setLang(lang) {
    if (!T[lang]) return;
    this.lang = lang;
    localStorage.setItem('bk_lang', lang);
    document.documentElement.dir = LANGS[lang].dir;
    document.documentElement.lang = lang;
    this.applyAll();
  }

  applyAll() {
    document.querySelectorAll('[data-t]').forEach(el => {
      const val = this.tr(el.dataset.t);
      if (val) el.textContent = val;
    });
    document.querySelectorAll('[data-t-ph]').forEach(el => {
      const val = this.tr(el.dataset.tPh);
      if (val) el.placeholder = val;
    });
  }

  getLangs() { return LANGS; }
  getCurrent() { return { code: this.lang, ...LANGS[this.lang] }; }
}
