(() => {
  let lastToken = null;
  let globalInitialized = false;

  function findJwtToken() {
    const allValues = [
      ...Object.values(localStorage),
      ...Object.values(sessionStorage)
    ];
    for (const val of allValues) {
      if (typeof val !== 'string') continue;
      const match = val.match(/eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/);
      if (match) return match[0];
    }
    return null;
  }

  function decodeJwtPayload(token) {
    try {
      const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(base64));
    } catch {
      return null;
    }
  }

  async function apiPlatform(path, options = {}) {
    const token = findJwtToken();
    const res = await fetch(`/api/v1/platform${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!res.ok) {
      throw new Error(data?.message || data?.detail || `Error ${res.status} en ${path}`);
    }
    return data;
  }

  function moneyDOP(amount) {
    try {
      return new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP' }).format(Number(amount || 0));
    } catch {
      return `RD$ ${amount || 0}`;
    }
  }

  function goToDashboardSection(section) {
    if (section === 'revenue') {
      if (typeof showCommercialSection === 'function') showCommercialSection('finance');
      updateFinanceCompanies();
      loadFinanceLedger();
      return;
    }
    const companySection = ['companies','due','active'].includes(section);
    if (typeof showCommercialSection === 'function') showCommercialSection(companySection ? 'companies' : section);
    if (companySection) {
      document.getElementById('platformSearch').value = '';
      document.getElementById('platformFilter').value = section === 'due' ? 'DUE' : section === 'active' ? 'ACTIVE' : '';
      renderGlobalCompanies(window.__platformOverview);
    }
    if (section === 'tickets') {
      ['platformTicketSearch','platformTicketFilter','platformTicketCategory'].forEach(id => {
        document.getElementById(id).value = '';
      });
      renderGlobalTickets(window.__platformOverview);
    }
  }

  function dashboardButton(title, subtitle, section, tone = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dashboard-list-item ' + tone;
    button.dataset.dashboardPlatformGo = section;
    const copy = document.createElement('span');
    const strong = document.createElement('strong');
    const small = document.createElement('small');
    strong.textContent = title;
    small.textContent = subtitle;
    copy.append(strong, small);
    const arrow = document.createElement('span');
    arrow.className = 'dashboard-list-arrow';
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    button.append(copy, arrow);
    return button;
  }

  const financeMethodNames = { CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', OTHER: 'Otro' };
  const financeForm = document.getElementById('financePaymentForm');
  const financeFilters = document.getElementById('financeFilters');
  const financeDialog = document.getElementById('financePaymentDialog');
  const financeElement = id => document.getElementById(id);
  let financePage = 0, financeLoadVersion = 0, financeAttempt = null;
  const financeSize = 25;

  function financeToday() {
    const parts = new Intl.DateTimeFormat('en', {timeZone:'America/Santo_Domingo', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
    const get = type => parts.find(part => part.type === type).value;
    return get('year') + '-' + get('month') + '-' + get('day');
  }

  function financePaymentKey() {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function financeDateOffset(date, days) {
    const value = new Date(date + 'T12:00:00Z');
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }

  function financeDateLabel(date) {
    if (!date) return '—';
    return new Intl.DateTimeFormat('es-DO', {day:'2-digit', month:'short', year:'numeric', timeZone:'UTC'})
      .format(new Date(date + 'T12:00:00Z'));
  }

  function updateFinanceCompanies() {
    const companies = window.__platformOverview?.companies || [];
    const filter = financeFilters.elements.companyId;
    const selected = filter.value;
    filter.replaceChildren(new Option('Todas', ''));
    companies.forEach(c => filter.add(new Option(c.name, c.id)));
    filter.value = selected;
    const select = financeForm.elements.companyId;
    const chosen = select.value;
    select.replaceChildren(new Option('Selecciona una rentadora', ''));
    companies.forEach(c => select.add(new Option(c.name, c.id)));
    select.value = chosen;
    financeElement('financeNoCompanies').classList.toggle('hidden', companies.length > 0);
    updateFinanceSelection();
  }

  function updateFinanceSelection() {
    const company = (window.__platformOverview?.companies || []).find(c => c.id === financeForm.elements.companyId.value);
    const ready = company && ['ACTIVE', 'TRIAL'].includes(company.subscriptionStatus);
    financeElement('financePlanSetup').classList.toggle('hidden', !company || Boolean(ready));
    financeElement('financeSave').disabled = !ready;
    const plans = financeElement('financePlanCode');
    const selected = plans.value;
    plans.replaceChildren(new Option('Selecciona un plan', ''));
    (window.__platformPlans || []).forEach(plan => plans.add(new Option(plan.name + ' · ' + moneyDOP(plan.monthlyAmount), plan.code)));
    plans.value = selected;
    financeElement('financeConfigurePlan').disabled = !plans.value;
  }

  async function loadFinanceLedger() {
    const version = ++financeLoadVersion;
    const params = new URLSearchParams(new FormData(financeFilters));
    for (const [key, value] of [...params]) if (!value) params.delete(key);
    params.set('page', financePage);
    params.set('size', financeSize);
    const message = financeElement('financeMessage');
    message.textContent = 'Cargando pagos…';
    financeElement('financePrev').disabled = true;
    financeElement('financeNext').disabled = true;
    try {
      const ledger = await apiPlatform('/finance/payments?' + params);
      if (version !== financeLoadVersion) return;
      financeElement('financeTotal').textContent = moneyDOP(ledger.totalAmount);
      financeElement('financeCount').textContent = Number(ledger.paymentCount).toLocaleString('es-DO');
      const methods = financeElement('financeMethods');
      methods.replaceChildren();
      (ledger.byMethod || []).forEach(item => {
        const tag = document.createElement('span');
        tag.textContent = (financeMethodNames[item.method] || item.method) + ' · ' + moneyDOP(item.amount);
        methods.append(tag);
      });
      const rows = financeElement('financeRows');
      rows.replaceChildren();
      (ledger.payments || []).forEach(payment => {
        const row = document.createElement('tr');
        [financeDateLabel(payment.paidOn), payment.companyName, moneyDOP(payment.amount),
          financeMethodNames[payment.method] || payment.method, financeDateLabel(payment.coversThrough), payment.note || '—']
          .forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); });
        rows.append(row);
      });
      const pages = Math.max(1, Math.ceil(ledger.paymentCount / financeSize));
      financeElement('financePage').textContent = 'Página ' + (financePage + 1) + ' de ' + pages;
      financeElement('financePrev').disabled = financePage === 0;
      financeElement('financeNext').disabled = financePage + 1 >= pages;
      message.textContent = ledger.paymentCount ? '' : 'No hay pagos en este período con los filtros seleccionados.';
    } catch (error) {
      if (version !== financeLoadVersion) return;
      message.textContent = 'No se pudieron cargar los pagos. ' + error.message;
      financeElement('financeRows').replaceChildren();
      financeElement('financeTotal').textContent = '—';
      financeElement('financeCount').textContent = '—';
      financeElement('financeMethods').replaceChildren();
      financeElement('financePage').textContent = '';
    }
  }

  if (financeForm && financeFilters && financeDialog) {
    const today = financeToday();
    const first = today.slice(0, 7) + '-01';
    const nextMonth = new Date(first + 'T12:00:00Z');
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    financeFilters.elements.from.value = first;
    financeFilters.elements.until.value = financeDateOffset(nextMonth.toISOString().slice(0, 10), -1);
    document.querySelectorAll('[data-commercial-go="finance"]').forEach(button => button.addEventListener('click', () => {
      updateFinanceCompanies();
      loadFinanceLedger();
    }));
    financeFilters.addEventListener('submit', event => {
      event.preventDefault();
      financePage = 0;
      loadFinanceLedger();
    });
    financeElement('financePrev').addEventListener('click', () => { if (financePage > 0) { financePage--; loadFinanceLedger(); } });
    financeElement('financeNext').addEventListener('click', () => { financePage++; loadFinanceLedger(); });
    financeElement('financeNewPayment').addEventListener('click', () => {
      updateFinanceCompanies();
      financeForm.reset();
      financeForm.elements.paidOn.value = financeToday();
      financeForm.elements.paidOn.max = financeToday();
      financeForm.elements.coversThrough.value = financeDateOffset(financeToday(), 30);
      financeForm.elements.coversThrough.min = financeToday();
      financeElement('financeFormError').classList.add('hidden');
      updateFinanceSelection();
      financeDialog.showModal();
    });
    financeElement('financePlanCode').addEventListener('change', event => {
      financeElement('financeConfigurePlan').disabled = !event.target.value;
    });
    financeElement('financeConfigurePlan').addEventListener('click', async () => {
      const companyId = financeForm.elements.companyId.value;
      const planCode = financeElement('financePlanCode').value;
      if (!companyId || !planCode) return;
      const button = financeElement('financeConfigurePlan');
      const errorBox = financeElement('financeFormError');
      button.disabled = true;
      errorBox.classList.add('hidden');
      try {
        await apiPlatform('/finance/companies/' + encodeURIComponent(companyId) + '/initial-plan', {
          method:'PUT', body:JSON.stringify({planCode})
        });
        await loadPlatformData();
        updateFinanceCompanies();
        const company = (window.__platformOverview?.companies || []).find(c => c.id === companyId);
        if (company) {
          financeForm.elements.amount.value = company.monthlyAmount;
          financeForm.elements.coversThrough.value = financeDateOffset(financeToday(), 30);
        }
      } catch (error) {
        errorBox.textContent = 'No se pudo configurar el plan. ' + error.message;
        errorBox.classList.remove('hidden');
      } finally { button.disabled = !financeElement('financePlanCode').value; }
    });
    financeForm.elements.companyId.addEventListener('change', () => {
      updateFinanceSelection();
      const company = (window.__platformOverview?.companies || []).find(c => c.id === financeForm.elements.companyId.value);
      if (company) {
        const base = company.paidThrough && company.paidThrough > financeToday() ? company.paidThrough : financeToday();
        financeForm.elements.coversThrough.value = financeDateOffset(base, 30);
        if (company.monthlyAmount != null) financeForm.elements.amount.value = company.monthlyAmount;
      }
    });
    financeForm.elements.paidOn.addEventListener('change', () => {
      financeForm.elements.coversThrough.min = financeForm.elements.paidOn.value;
    });
    ['financeClose', 'financeCancel'].forEach(id => financeElement(id).addEventListener('click', () => financeDialog.close()));
    financeForm.addEventListener('submit', async event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(financeForm));
      const companyId = fields.companyId;
      delete fields.companyId;
      fields.amount = Number(fields.amount);
      const signature = JSON.stringify([companyId, fields]);
      if (!financeAttempt || financeAttempt.signature !== signature) financeAttempt = {signature, key: financePaymentKey()};
      const save = financeElement('financeSave');
      const errorBox = financeElement('financeFormError');
      save.disabled = true;
      errorBox.classList.add('hidden');
      try {
        await apiPlatform('/finance/companies/' + encodeURIComponent(companyId) + '/payments', {
          method:'POST', headers:{'Idempotency-Key':financeAttempt.key}, body:JSON.stringify(fields)
        });
        financeAttempt = null;
        financeDialog.close();
        if (typeof showToast === 'function') showToast('Pago registrado.');
        await loadPlatformData();
        updateFinanceCompanies();
        await loadFinanceLedger();
      } catch (error) {
        errorBox.textContent = 'No se pudo confirmar el registro. ' + error.message + ' Puedes reintentar el mismo pago.';
        errorBox.classList.remove('hidden');
      } finally { save.disabled = false; }
    });
  }

  function renderDashboard(overview, commercial) {
    const months = Array.isArray(overview.monthlyRevenue) ? overview.monthlyRevenue : [];
    const chart = document.getElementById('platformRevenueChart');
    const revenue = document.getElementById('platformRevenue');
    if (revenue) revenue.textContent = months.length ? moneyDOP(months[months.length - 1].amount) : '—';
    if (chart) {
      chart.replaceChildren();
      if (!months.length) {
        chart.textContent = 'No se pudo consultar el historial mensual.';
      } else {
        const max = Math.max(...months.map(m => Number(m.amount) || 0));
        const bars = document.createElement('div');
        bars.className = 'revenue-bars';
        months.forEach(m => {
          const amount = Number(m.amount) || 0;
          const label = new Intl.DateTimeFormat('es-DO', {month:'short', year:'2-digit'}).format(new Date(m.month + 'T12:00:00'));
          const column = document.createElement('div');
          column.className = 'revenue-column';
          column.title = label + ' · ' + moneyDOP(amount);
          column.setAttribute('aria-label', column.title);
          const value = document.createElement('span');
          value.className = 'revenue-value';
          value.textContent = amount ? new Intl.NumberFormat('es-DO', {notation:'compact', maximumFractionDigits:1}).format(amount) : '0';
          const track = document.createElement('div');
          track.className = 'revenue-track';
          const bar = document.createElement('div');
          bar.className = 'revenue-bar';
          bar.style.height = (max ? amount / max * 100 : 0) + '%';
          track.append(bar);
          const caption = document.createElement('span');
          caption.className = 'revenue-month';
          caption.textContent = label;
          column.append(value, track, caption);
          bars.append(column);
        });
        chart.append(bars);
        if (!max) {
          const empty = document.createElement('p');
          empty.className = 'form-hint';
          empty.textContent = 'Aún no hay pagos de suscripción en este período.';
          chart.append(empty);
        }
      }
    }

    const companies = overview.companies || [];
    const tickets = overview.tickets || [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today); cutoff.setDate(cutoff.getDate() + 7); cutoff.setHours(23, 59, 59, 999);
    const due = companies.filter(c => {
      if (c.subscriptionStatus !== 'ACTIVE' || !c.paidThrough) return false;
      const date = new Date(c.paidThrough + 'T12:00:00');
      return date >= today && date <= cutoff;
    }).length;
    const openTickets = tickets.filter(t => !['COMPLETED','DECLINED'].includes(t.status)).length;
    const pendingPayments = (commercial.records || []).filter(r => r.status === 'AWAITING_PAYMENT').length;
    const dueLabel = document.getElementById('platformDue');
    if (dueLabel) dueLabel.textContent = due;
    const attention = document.getElementById('platformAttention');
    if (attention) {
      attention.replaceChildren();
      if (due) attention.append(dashboardButton(due + ' por vencer', 'Suscripciones en los próximos 7 días', 'due', 'attention-amber'));
      if (pendingPayments) attention.append(dashboardButton(pendingPayments + ' pagos pendientes', 'Solicitudes comerciales', 'requests', 'attention-blue'));
      if (openTickets) attention.append(dashboardButton(openTickets + ' tickets pendientes', 'Revisar seguimiento', 'tickets', 'attention-violet'));
      if (!attention.children.length) attention.textContent = 'No hay pendientes para mostrar.';
    }
    const activity = document.getElementById('platformActivity');
    if (activity) {
      activity.replaceChildren();
      const labels = {COMPANY:'Rentadoras', REQUEST:'Solicitudes', PAYMENT:'Pago', TICKET:'Ticket'};
      const destinations = {COMPANY:'companies', REQUEST:'requests', PAYMENT:'companies', TICKET:'tickets'};
      (overview.recentActivity || []).forEach(item => {
        const detail = [labels[item.kind] || item.kind, item.detail,
          item.amount != null ? moneyDOP(item.amount) : '', item.occurredAt ? formatDateTime(item.occurredAt) : ''].filter(Boolean).join(' · ');
        activity.append(dashboardButton(item.title || 'Actividad', detail, destinations[item.kind] || 'summary'));
      });
      if (!activity.children.length) activity.textContent = 'No hay actividad reciente para mostrar.';
    }
  }

  document.getElementById('view-platform')?.addEventListener('click', event => {
    const button = event.target.closest('[data-dashboard-platform-go]');
    if (button) goToDashboardSection(button.dataset.dashboardPlatformGo);
  });

  function renderGlobalOverview(overview) {
    if (!overview) return;
    const m = overview.metrics || {};
    const companies = overview.companies || [];
    const tickets = overview.tickets || [];

    const elCompanies = document.getElementById('platformCompanies');
    const elActive = document.getElementById('platformActive');
    const elRevenue = document.getElementById('platformRevenue');
    const elPending = document.getElementById('platformPending');

    if (elCompanies) elCompanies.textContent = m.totalCompanies ?? companies.length;
    if (elActive) {
      elActive.textContent = companies.filter(c => c.subscriptionStatus === 'ACTIVE').length;
    }
    if (elRevenue) elRevenue.textContent = moneyDOP(m.totalBalance ?? m.subscriptionRevenue ?? 0);
    if (elPending) elPending.textContent = m.openTickets ?? 0;

    renderGlobalCompanies(overview);
    renderGlobalTickets(overview);
  }

  function companyStatus(company) {
    if (!company.subscriptionStatus) return 'NONE';
    if (company.subscriptionStatus !== 'ACTIVE' || !company.paidThrough) return company.subscriptionStatus;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const end = new Date(company.paidThrough + 'T12:00:00');
    const cutoff = new Date(today); cutoff.setDate(cutoff.getDate() + 7); cutoff.setHours(23, 59, 59, 999);
    return end < today ? 'OVERDUE' : end <= cutoff ? 'DUE' : 'ACTIVE';
  }

  function renderGlobalCompanies(overview) {
    const content = document.getElementById('platformContent');
    if (!content || !overview) return;
    const query = (document.getElementById('platformSearch')?.value || '').trim().toLowerCase();
    const filter = document.getElementById('platformFilter')?.value || '';
    const all = overview.companies || [];
    const companies = all.filter(c => {
      const status = companyStatus(c);
      return (!filter || filter === status || (filter === 'ACTIVE' && status === 'DUE')) &&
        [c.name, c.planCode, c.ownerEmail].some(value => String(value || '').toLowerCase().includes(query));
    });
    const labels = {ACTIVE:'Activa', DUE:'Por vencer', OVERDUE:'Vencida', TRIAL:'En prueba',
      PAUSED:'Pausada', CANCELLED:'Cancelada', NONE:'Sin plan'};
    const count = document.getElementById('platformCount');
    if (count) count.textContent = companies.length + ' de ' + all.length + ' rentadoras';
    if (!companies.length) {
      content.innerHTML = '<p class="form-hint table-empty">No hay rentadoras para este filtro.</p>';
      return;
    }
    content.innerHTML = '<table class="data-table"><thead><tr><th>Rentadora</th><th>País</th><th>Propietario</th><th>Flota</th><th>Plan</th><th>Mensualidad</th><th>Estado</th><th>Vigente hasta</th></tr></thead><tbody>' +
      companies.map(c => '<tr><td><strong>' + escapeHtml(c.name || '—') + '</strong></td><td>' + escapeHtml(c.country || '—') +
        '</td><td>' + escapeHtml(c.ownerEmail || c.email || '—') + '</td><td>' + (c.vehicleCount ?? 0) +
        '</td><td>' + escapeHtml(c.planCode || 'Sin plan') + '</td><td>' +
        (c.monthlyAmount != null ? moneyDOP(c.monthlyAmount) : '—') + '</td><td><span class="commercial-chip">' +
        escapeHtml(labels[companyStatus(c)] || c.subscriptionStatus || 'Sin plan') + '</span></td><td>' +
        escapeHtml(c.paidThrough || '—') + '</td></tr>').join('') + '</tbody></table>';
  }

  function renderGlobalTickets(overview) {
    const container = document.getElementById('platformChanges');
    if (!container || !overview) return;
    const query = (document.getElementById('platformTicketSearch')?.value || '').trim().toLowerCase();
    const status = document.getElementById('platformTicketFilter')?.value || '';
    const category = document.getElementById('platformTicketCategory')?.value || '';
    const all = overview.tickets || [];
    const tickets = all.filter(t => (!status || t.status === status) && (!category || t.category === category) &&
      [t.title, t.companyName, t.description].some(value => String(value || '').toLowerCase().includes(query)));
    const breakdown = document.getElementById('ticketBreakdown');
    if (breakdown) {
      breakdown.replaceChildren();
      [['BUG','Errores'], ['SUGGESTION','Mejoras'], ['FEATURE','Funciones']].forEach(([key, label]) => {
        const chip = document.createElement('span');
        chip.className = 'commercial-chip';
        chip.textContent = label + ' · ' + all.filter(t => t.category === key).length;
        breakdown.append(chip);
      });
    }
    container.innerHTML = tickets.length ? tickets.map(t =>
      '<article class="change-card"><div class="change-heading"><strong>' + escapeHtml(t.title) +
      '</strong><span class="platform-status">' + escapeHtml(changeLabels[t.status] || t.status) +
      '</span></div><p class="form-hint">' + escapeHtml(t.companyName) + ' · ' +
      escapeHtml(ticketCategories[t.category] || t.category) + '</p><p>' + escapeHtml(t.description) + '</p>' +
      (t.quoteAmount != null ? '<p><strong>Cotización: ' + moneyDOP(t.quoteAmount) + '</strong></p>' : '') +
      '</article>').join('') : '<p class="form-hint table-empty">No hay tickets para este filtro.</p>';
  }

  ['platformSearch','platformFilter','platformTicketSearch','platformTicketFilter','platformTicketCategory'].forEach(id => {
    const element = document.getElementById(id);
    if (!element) return;
    const refresh = event => {
      if (!window.__platformOverview) return;
      event.stopImmediatePropagation();
      if (id === 'platformSearch' || id === 'platformFilter') renderGlobalCompanies(window.__platformOverview);
      else renderGlobalTickets(window.__platformOverview);
    };
    element.addEventListener('input', refresh, true);
    element.addEventListener('change', refresh, true);
  });

  function enhanceCompanyDraftDialog() {
    const form = document.getElementById('companyDraftForm');
    if (!form || form.dataset.saasWired === 'true') return;
    form.dataset.saasWired = 'true';

    if (!form.elements.ownerPassword) {
      const passWrapper = document.createElement('label');
      passWrapper.className = 'field';
      passWrapper.style.cssText = 'display:block;margin-top:10px;';
      passWrapper.innerHTML = `
        <span>Contraseña inicial del propietario (mín. 8 caracteres)</span>
        <input type="password" name="ownerPassword" minlength="8" placeholder="Ej. Rental2026*" required />
      `;
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn) {
        submitBtn.textContent = 'Crear rentadora en Neon';
        if (submitBtn.parentElement) {
          submitBtn.parentElement.insertBefore(passWrapper, submitBtn);
        } else {
          form.appendChild(passWrapper);
        }
      } else {
        form.appendChild(passWrapper);
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();

      const data = new FormData(form);
      const statusEl = document.getElementById('companyDraftStatus');
      const submitBtn = form.querySelector('[type="submit"]');

      const payload = {
        companyName: String(data.get('companyName') || '').trim(),
        country: String(data.get('country') || 'DO').trim().toUpperCase(),
        ownerFullName: String(data.get('contactName') || '').trim(),
        ownerEmail: String(data.get('contactEmail') || '').trim(),
        ownerPassword: String(data.get('ownerPassword') || '').trim(),
        planCode: String(data.get('planCode') || '').trim() || null,
        paidThrough: String(data.get('paidThrough') || '').trim() || null
      };

      if (submitBtn) submitBtn.disabled = true;
      if (statusEl) statusEl.textContent = 'Creando rentadora y credenciales en Neon…';

      try {
        const created = await apiPlatform('/companies', {
          method: 'POST',
          body: JSON.stringify(payload)
        });

        const resultBox = document.getElementById('companyDraftText');
        if (resultBox) {
          resultBox.value = [
            'Rentadora creada en Rental',
            'Rentadora: ' + created.name,
            'País: ' + created.country,
            'Propietario: ' + payload.ownerFullName,
            'Correo de acceso: ' + created.ownerEmail,
            'Contraseña temporal: ' + payload.ownerPassword,
            'Plan: ' + (created.planCode || 'Sin plan'),
            'Vigente hasta: ' + (created.paidThrough || 'Por definir')
          ].join('\n');
        }
        ['companyDraftResult', 'copyCompanyDraft'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.classList.remove('hidden');
        });
        if (statusEl) statusEl.textContent = '¡Rentadora registrada y activa en Neon!';
        await loadPlatformData();
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message || 'No se pudo crear la rentadora.';
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    }, true);
  }

  function hidePlatformElementsForRegularUsers() {
    window.__isPlatformAdmin = false;
    document.querySelectorAll('[data-view="platform"], [data-option-view="platform"]').forEach(el => {
      el.style.display = 'none';
    });
  }

  let platformLoadPromise = null;
  function loadPlatformData() {
    if (!platformLoadPromise) {
      platformLoadPromise = fetchPlatformData().finally(() => { platformLoadPromise = null; });
    }
    return platformLoadPromise;
  }

  async function fetchPlatformData() {
    try {
      const [overview, commercial] = await Promise.all([
        apiPlatform('/overview'),
        apiPlatform('/commercial-requests')
      ]);

      window.__platformOverview = overview;
      window.__platformPlans = commercial.plans || [];
      updateFinanceCompanies();
      renderGlobalOverview(overview);
      renderDashboard(overview, commercial);

      const plansContainer = document.getElementById('commercialPlans');
      if (plansContainer && Array.isArray(commercial.plans)) {
        plansContainer.innerHTML = commercial.plans.map(plan => `
          <article class="commercial-plan">
            <strong>${plan.name}</strong>
            <div class="commercial-price">${moneyDOP(plan.monthlyAmount)} <small>/ mes</small></div>
            <p>Flota sugerida hasta ${plan.suggestedVehicles} vehículos</p>
          </article>
        `).join('');
      }

      if (typeof window.setCommercialRequestPresentation === 'function') {
        window.setCommercialRequestPresentation(commercial.records || [], {
          plans: commercial.plans || [],
          onUpdate: async (id, payload) => {
            const updated = await apiPlatform(`/commercial-requests/${id}`, {
              method: 'PUT',
              body: JSON.stringify(payload)
            });
            await loadPlatformData();
            return updated;
          }
        });
      }
    } catch (err) {
      console.error('Error cargando datos globales:', err);
      ['platformRevenueChart','platformAttention','platformActivity'].forEach(id => {
        const element = document.getElementById(id);
        if (element) element.textContent = 'No se pudieron cargar los datos. Intenta recargar la plataforma.';
      });
    }
  }
  window.loadPlatformDashboard = loadPlatformData;

  function evaluateSession() {
    const token = findJwtToken();
    if (!token) {
      lastToken = null;
      globalInitialized = false;
      hidePlatformElementsForRegularUsers();
      return;
    }

    const appScreen = document.getElementById('appScreen');
    const isVisible = appScreen && !appScreen.classList.contains('hidden');
    if (!isVisible) return;

    if (token === lastToken && globalInitialized) return;
    lastToken = token;

    const payload = decodeJwtPayload(token);
const isAdmin = Boolean(payload && payload.isPlatformAdmin === true);
window.__isPlatformAdmin = isAdmin;
if (isAdmin) {
globalInitialized = true;
enhanceCompanyDraftDialog();
setTimeout(async () => {
if (typeof window.openWorkspacePresentation === 'function') {
window.openWorkspacePresentation('platform');
}
await loadPlatformData();
}, 300);
} else {
globalInitialized = true;
hidePlatformElementsForRegularUsers();
if (typeof window.openWorkspacePresentation === 'function') {
window.openWorkspacePresentation('company');
}
}
}
window.addEventListener('DOMContentLoaded', () => {
evaluateSession();
enhanceCompanyDraftDialog();
});
setInterval(evaluateSession, 800);
})();
