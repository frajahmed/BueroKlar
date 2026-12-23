import { I18n } from './I18n.js';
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
import { ApiClient, ApiError } from './api.js';
import { DataService } from './DataService.js';

export class App {
  constructor() {
    this.i18n = new I18n();
    this.state = new State();
    this.modal = new Modal(this.i18n);
    this.toast = new Toast();
    this.api = new ApiClient();
    this.data = new DataService(this, this.api);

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

  boot() {
    this.i18n.applyAll();
    this._setupAuth();
  }

  async _setupAuth() {
    if (this.api.refreshToken) {
      const user = await this.api.restore().catch(() => null);
      if (user) {
        await this._enterApp(user);
        return;
      }
      this.api.clearSession();
    }

    this._setupAuthTabs();
    this._setupSocialButtons();
    this._setupAuthForm();
  }

  async _enterApp(user) {
    this.state.initTenant(user.tenantId);
    this.state.set('user', user);
    localStorage.setItem('bk_session', JSON.stringify({ user }));
    await this.data.loadAll();
    this._showApp();
  }

  _backToAuth(message) {
    document.getElementById('step-role').style.display = 'none';
    document.getElementById('step-branch').style.display = 'none';
    document.getElementById('step-auth').style.display = '';
    const errBox = document.getElementById('auth-err');
    if (errBox) errBox.textContent = message;
  }

  _authErrorMessage(err) {
    if (err instanceof ApiError) {
      return err.status === 401 ? this.tr('invalid_credentials') : err.message;
    }
    return 'Server nicht erreichbar. Bitte später erneut versuchen.';
  }

  _setupAuthTabs() {
    const tabLogin = document.getElementById('tab-login');
    const tabReg = document.getElementById('tab-register');
    const sub = document.getElementById('auth-sub');
    const fieldName = document.getElementById('field-name');
    const fieldConfirm = document.getElementById('field-confirm');
    const submitBtn = document.getElementById('auth-submit-btn');
    const forgotLink = document.getElementById('forgot-link');
    const switchLabel = document.getElementById('switch-label');
    const switchLink = document.getElementById('switch-link');

    const setMode = (mode) => {
      const isLogin = mode === 'login';
      tabLogin.classList.toggle('on', isLogin);
      tabReg.classList.toggle('on', !isLogin);
      fieldName.style.display = isLogin ? 'none' : '';
      fieldConfirm.style.display = isLogin ? 'none' : '';
      forgotLink.style.display = isLogin ? '' : 'none';
      sub.setAttribute('data-t', isLogin ? 'login_sub' : 'register_sub');
      submitBtn.setAttribute('data-t', isLogin ? 'login_btn' : 'register_btn');
      switchLabel.setAttribute('data-t', isLogin ? 'no_account' : 'have_account');
      switchLink.setAttribute('data-t', isLogin ? 'sign_up' : 'sign_in');
      this.i18n.applyAll();
    };

    tabLogin.addEventListener('click', () => setMode('login'));
    tabReg.addEventListener('click', () => setMode('register'));
    document.getElementById('switch-link').addEventListener('click', () => {
      setMode(tabLogin.classList.contains('on') ? 'register' : 'login');
    });
  }

  _setupSocialButtons() {
    const notAvailable = () => this.toast.show('Login über Google/Apple ist noch nicht verfügbar.', 'warn');
    document.getElementById('google-btn').addEventListener('click', notAvailable);
    document.getElementById('apple-btn').addEventListener('click', notAvailable);
  }

  _setupAuthForm() {
    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const email = form.email.value;
      const password = form.password.value;
      const errBox = document.getElementById('auth-err');
      errBox.textContent = '';
      const isRegister = document.getElementById('tab-register').classList.contains('on');

      if (isRegister) {
        const name = form.name?.value || email.split('@')[0];
        if (password !== form.confirm?.value) {
          errBox.textContent = this.tr('passwords_no_match');
          return;
        }
        this._showRoleStep({ name, email, password });
        return;
      }

      const submitBtn = document.getElementById('auth-submit-btn');
      submitBtn.disabled = true;
      try {
        const user = await this.api.login(email, password);
        await this._enterApp(user);
      } catch (err) {
        errBox.textContent = this._authErrorMessage(err);
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  _showRoleStep(partial) {
    document.getElementById('step-auth').style.display = 'none';
    document.getElementById('step-role').style.display = '';
    this.i18n.applyAll();

    this._partial = partial;

    document.querySelectorAll('.role-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        document.querySelectorAll('.role-opt').forEach(o => o.classList.remove('on'));
        opt.classList.add('on');
        this._selectedRole = opt.dataset.role;
        document.getElementById('role-next-btn').disabled = false;
      });
    });

    document.getElementById('role-next-btn').addEventListener('click', () => {
      if (!this._selectedRole) return;
      if (this._selectedRole === 'inhaber') {
        this._showBranchStep();
      } else {
        this._completeRegistration(this._selectedRole, null);
      }
    });
  }

  _showBranchStep() {
    document.getElementById('step-role').style.display = 'none';
    document.getElementById('step-branch').style.display = '';
    this.i18n.applyAll();

    document.querySelectorAll('.branch-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        document.querySelectorAll('.branch-opt').forEach(o => o.classList.remove('on'));
        opt.classList.add('on');
        this._selectedBranch = opt.dataset.branch;
        document.getElementById('branch-next-btn').disabled = false;
      });
    });

    document.getElementById('branch-next-btn').addEventListener('click', () => {
      if (!this._selectedBranch) return;
      this._completeRegistration(this._selectedRole, this._selectedBranch);
    });
  }

  async _completeRegistration(role, branch) {
    const { name, email, password } = this._partial;
    const btn = document.getElementById(branch ? 'branch-next-btn' : 'role-next-btn');
    if (btn) btn.disabled = true;
    try {
      const user = await this.api.register({ email, password, name, role, branch: branch || undefined });
      await this._enterApp(user);
    } catch (err) {
      this._backToAuth(this._authErrorMessage(err));
    }
  }

  _showApp() {
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('app-screen').classList.add('on');
    this._bindNav();
    this._bindLangSwitcher();
    this._bindLogout();
    this._updateUserInfo();
    this.navigate('dashboard');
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

    // Build lang options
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
    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      await this.api.logout().catch(() => {});
      localStorage.removeItem('bk_session');
      location.reload();
    });
  }

  navigate(viewKey) {
    const view = this.views[viewKey];
    if (!view) return;

    const role = this.state.get('user')?.role;
    const stbBlocked = ['dashboard', 'invoices', 'employees', 'payroll', 'kasse', 'roles'];
    if (role === 'stb' && stbBlocked.includes(viewKey)) return;

    document.querySelectorAll('[data-view]').forEach(l => {
      l.classList.toggle('on', l.dataset.view === viewKey);
    });

    const container = document.getElementById('view-container');
    container.innerHTML = view.render();
    view.afterRender?.();
    this.i18n.applyAll();
    this.state.set('view', viewKey);
  }

  renderCurrent() { this.navigate(this.state.get('view') || 'dashboard'); }

  tr(key) { return this.i18n.tr(key); }
  fmt(n) { return new Intl.NumberFormat(this.i18n.lang, { style: 'currency', currency: 'EUR' }).format(n); }
  fmtDate(d) { return new Intl.DateTimeFormat(this.i18n.lang).format(new Date(d)); }
}
