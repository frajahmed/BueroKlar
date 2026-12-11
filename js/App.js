import { I18n } from './I18n.js';
import { ApiClient } from './ApiClient.js';
import { loadRecords } from './BookkeepingApi.js';
import { State } from './State.js';
import { Modal } from './components/Modal.js';
import { Toast } from './components/Toast.js';
import { DashboardView } from './views/DashboardView.js';
import { InvoicesView } from './views/InvoicesView.js';
import { ReceiptsView } from './views/ReceiptsView.js';
import { EmployeesView } from './views/EmployeesView.js';
import { PayrollView } from './views/PayrollView.js';
import { KasseView } from './views/KasseView.js';
import { ContractsView } from './views/ContractsView.js';
import { StbView } from './views/StbView.js';
import { IntegrationView } from './views/IntegrationView.js';
import { RolesView } from './views/RolesView.js';
import { LANGS } from '../i18n/translations.js';

const homeByRole = { inhaber: 'dashboard', buch: 'dashboard', emp: 'receipts', stb: 'stb' };
const viewsByRole = { buch: ['dashboard', 'invoices', 'receipts'], emp: ['receipts'], stb: ['stb'] };
const resourcesByView = {
  dashboard: ['invoices', 'receipts'],
  invoices: ['invoices'], receipts: ['receipts'], employees: ['employees'], payroll: ['employees'],
};

export class App {
  constructor() {
    this.i18n = new I18n();
    this.state = new State();
    this._navigation = 0;
    this.api = new ApiClient({ onSessionExpired: () => this._showAuth(this.tr('api_session_expired')) });
    this.modal = new Modal(this.i18n);
    this.toast = new Toast();

    this.views = {
      dashboard: new DashboardView(this),
      invoices: new InvoicesView(this),
      receipts: new ReceiptsView(this),
      employees: new EmployeesView(this),
      payroll: new PayrollView(this),
      kasse: new KasseView(this),
      contracts: new ContractsView(this),
      stb: new StbView(this),
      integrations: new IntegrationView(this),
      roles: new RolesView(this),
    };
  }

  async boot() {
    this._setupAuthTabs();
    this._setupAuthForm();
    this._bindNav();
    this._bindLangSwitcher();
    this._bindLogout();
    this.i18n.applyAll();

    const submit = document.getElementById('auth-submit-btn');
    submit.disabled = true;
    try {
      const user = await this.api.restore();
      if (user) this._showApp(user);
    } catch (error) {
      this._authError(this.errorMessage(error));
    } finally {
      submit.disabled = false;
    }
  }

  _setupAuthTabs() {
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const form = document.getElementById('auth-form');

    const setMode = isLogin => {
      tabLogin.classList.toggle('on', isLogin);
      tabRegister.classList.toggle('on', !isLogin);
      for (const id of ['field-name', 'field-confirm', 'field-branch']) {
        document.getElementById(id).style.display = isLogin ? 'none' : '';
      }
      form.elements.namedItem('name').required = !isLogin;
      form.elements.confirm.required = !isLogin;
      form.elements.password.autocomplete = isLogin ? 'current-password' : 'new-password';
      form.elements.password.minLength = isLogin ? 1 : 8;
      document.getElementById('auth-sub').dataset.t = isLogin ? 'login_sub' : 'register_sub';
      document.getElementById('auth-submit-btn').dataset.t = isLogin ? 'login_btn' : 'register_btn';
      document.getElementById('switch-label').dataset.t = isLogin ? 'no_account' : 'have_account';
      document.getElementById('switch-link').dataset.t = isLogin ? 'sign_up' : 'sign_in';
      this._authError('');
      this.i18n.applyAll();
    };

    tabLogin.addEventListener('click', () => setMode(true));
    tabRegister.addEventListener('click', () => setMode(false));
    document.getElementById('switch-link').addEventListener('click', () => setMode(!tabLogin.classList.contains('on')));
  }

  _setupAuthForm() {
    const form = document.getElementById('auth-form');
    const submit = document.getElementById('auth-submit-btn');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      this._authError('');

      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      const registering = document.getElementById('tab-register').classList.contains('on');

      if (registering && password !== form.elements.confirm.value) {
        this._authError(this.tr('passwords_no_match'));
        return;
      }
      if (registering && (!/[A-Z]/.test(password) || !/[0-9]/.test(password))) {
        this._authError(this.tr('api_password_format'));
        return;
      }

      submit.disabled = true;
      try {
        const user = registering
          ? await this.api.register({
            email, password, role: 'inhaber',
            name: form.elements.namedItem('name').value.trim(),
            branch: form.elements.branch.value || undefined,
          })
          : await this.api.login({ email, password });
        form.reset();
        this._showApp(user);
      } catch (error) {
        const message = error.status === 401 ? this.tr('invalid_credentials') : undefined;
        this._authError(this.errorMessage(error, message));
      } finally {
        submit.disabled = false;
      }
    });
  }

  _authError(message) {
    document.getElementById('auth-err').textContent = message;
  }

  _showApp(user) {
    this.state.startSession(user);
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('app-screen').classList.add('on');
    document.querySelectorAll('[data-view]').forEach(link => {
      link.hidden = !this._canOpen(link.dataset.view);
    });
    this._updateUserInfo();
    this.navigate(homeByRole[user.role]);
  }

  _showAuth(message = '') {
    this._navigation++;
    this.views[this.state.get('view')]?.beforeLeave?.();
    this.state.startSession(null);
    this.modal.close();
    this.toast.container.replaceChildren();
    document.getElementById('view-container').replaceChildren();
    document.getElementById('app-screen').classList.remove('on');
    document.getElementById('auth-screen').style.display = '';
    this._authError(message);
  }

  _updateUserInfo() {
    const user = this.state.get('user');
    if (!user) return;
    const name = user.name || user.email || 'User';
    document.getElementById('sb-user-name').textContent = name;
    document.getElementById('sb-avatar').textContent = name[0].toUpperCase();
    const roleMap = { inhaber: 'Inhaber', emp: 'Mitarbeiter', stb: 'Steuerberater', buch: 'Buchhalter' };
    document.getElementById('sb-user-role').textContent = roleMap[user.role] || user.role;
  }

  _bindNav() {
    document.querySelectorAll('[data-view]').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        this.navigate(link.dataset.view);
      });
    });
  }

  _bindLangSwitcher() {
    const trigger = document.getElementById('lang-trigger');
    const menu = document.getElementById('lang-menu');
    if (!trigger || !menu) return;

    menu.innerHTML = Object.entries(LANGS).map(([code, info]) =>
      `<div class="lang-opt${code === this.i18n.lang ? ' on' : ''}" data-lang="${code}">${info.flag} ${info.name}</div>`
    ).join('');

    trigger.addEventListener('click', () => trigger.classList.toggle('open'));
    document.addEventListener('click', e => {
      if (!trigger.closest('.lang-switcher').contains(e.target)) {
        trigger.classList.remove('open');
        menu.classList.remove('open');
      }
    });

    menu.querySelectorAll('[data-lang]').forEach(opt => {
      opt.addEventListener('click', () => {
        const lang = opt.dataset.lang;
        this.i18n.setLang(lang);
        document.getElementById('lang-flag').textContent = LANGS[lang].flag;
        document.getElementById('lang-name').textContent = LANGS[lang].name;
        menu.querySelectorAll('[data-lang]').forEach(o => o.classList.toggle('on', o.dataset.lang === lang));
        trigger.classList.remove('open');
        this.renderCurrent();
      });
    });
  }

  _bindLogout() {
    const button = document.getElementById('logout-btn');
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await this.api.logout();
        this._showAuth();
      } catch (error) {
        this.toast.show(this.errorMessage(error), 'error');
      } finally {
        button.disabled = false;
      }
    });
  }

  _canOpen(viewKey) {
    const role = this.state.get('user')?.role;
    return Object.hasOwn(this.views, viewKey) &&
      (role === 'inhaber' || viewsByRole[role]?.includes(viewKey));
  }

  async navigate(viewKey) {
    if (!this._canOpen(viewKey)) return;
    this.views[this.state.get('view')]?.beforeLeave?.();
    this.modal.close();
    this.state.set('view', viewKey);
    document.querySelectorAll('[data-view]').forEach(link => {
      link.classList.toggle('on', link.dataset.view === viewKey);
    });

    const navigation = ++this._navigation;
    const isCurrent = () => navigation === this._navigation;
    const resources = resourcesByView[viewKey] ?? [];
    const container = document.getElementById('view-container');

    try {
      if (resources.length) {
        this._viewReady = false;
        container.textContent = this.tr('api_loading');
        const records = await Promise.all(resources.map(key => loadRecords(this.api, key, isCurrent)));
        if (!isCurrent()) return;
        resources.forEach((key, index) => this.state.set(key, records[index]));
      }
      this._viewReady = true;
      this.renderCurrent();
    } catch (error) {
      if (!isCurrent()) return;
      const message = document.createElement('p');
      message.textContent = this.errorMessage(error);
      const retry = document.createElement('button');
      retry.className = 'btn btn-outline';
      retry.textContent = this.tr('api_retry');
      retry.addEventListener('click', () => this.navigate(viewKey));
      container.replaceChildren(message, retry);
    }
  }

  renderCurrent() {
    if (!this._viewReady || this.views.receipts.scanner) return;
    const view = this.views[this.state.get('view')];
    if (!view) return;
    document.getElementById('view-container').innerHTML = view.render();
    view.afterRender?.();
    this.i18n.applyAll();
  }

  errorMessage(error, message) {
    const key = {
      0: 'api_offline',
      400: 'api_invalid',
      401: 'api_session_expired',
      403: 'api_forbidden',
      409: 'api_conflict',
      429: 'api_rate_limit',
    }[error.status] ?? 'api_error';
    const text = message ?? this.tr(key);
    return error.requestId ? `${text} (${this.tr('api_request_id')} ${error.requestId})` : text;
  }

  tr(key) { return this.i18n.tr(key); }
  fmt(n) { return new Intl.NumberFormat(this.i18n.lang, { style: 'currency', currency: 'EUR' }).format(n); }
  fmtDate(d) { return new Intl.DateTimeFormat(this.i18n.lang, { timeZone: 'UTC' }).format(new Date(d)); }
}
