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

  function renderGlobalOverview(overview) {
    if (!overview) return;
    const m = overview.metrics || {};
    const companies = overview.companies || [];
    const tickets = overview.tickets || [];

    // Actualizar tarjetas de resumen global si existen en el DOM
    const elCompanies = document.getElementById('platformCompanies');
    const elActive = document.getElementById('platformActive');
    const elRevenue = document.getElementById('platformRevenue');
    const elPending = document.getElementById('platformPending');

    if (elCompanies) elCompanies.textContent = m.totalCompanies ?? companies.length;
    if (elActive) {
      const activeCount = companies.filter(c => c.subscriptionStatus === 'ACTIVE').length;
      elActive.textContent = activeCount;
    }
    if (elRevenue) elRevenue.textContent = moneyDOP(m.totalBalance ?? m.subscriptionRevenue ?? 0);
    if (elPending) elPending.textContent = m.openTickets ?? 0;

    // Renderizar tabla global de rentadoras en #platformContent
    const content = document.getElementById('platformContent');
    const countLabel = document.getElementById('platformCount');
    if (countLabel) countLabel.textContent = `${companies.length} rentadoras registradas`;

    if (content) {
      if (!companies.length) {
        content.innerHTML = '<p class="form-hint table-empty">Aún no hay rentadoras registradas en la plataforma.</p>';
      } else {
        content.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>Rentadora</th>
                <th>País</th>
                <th>Propietario</th>
                <th>Flota</th>
                <th>Plan</th>
                <th>Mensualidad</th>
                <th>Estado</th>
                <th>Vigente hasta</th>
              </tr>
            </thead>
            <tbody>
              ${companies.map(c => `
                <tr>
                  <td><strong>${c.name || '—'}</strong></td>
                  <td>${c.country || 'DO'}</td>
                  <td>${c.ownerEmail || c.email || '—'}</td>
                  <td>${c.vehicleCount ?? 0}</td>
                  <td>${c.planCode || 'Sin plan'}</td>
                  <td>${c.monthlyAmount ? moneyDOP(c.monthlyAmount) : '—'}</td>
                  <td><span class="commercial-chip">${c.subscriptionStatus || 'SIN PLAN'}</span></td>
                  <td>${c.paidThrough || '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }
    }

    // Renderizar tickets globales en #platformChanges
    const ticketsContainer = document.getElementById('platformChanges');
    if (ticketsContainer) {
      if (!tickets.length) {
        ticketsContainer.innerHTML = '<p class="form-hint">No hay tickets globales registrados.</p>';
      } else {
        ticketsContainer.innerHTML = tickets.map(t => `
          <article class="change-card">
            <div class="change-heading">
              <strong>${t.title}</strong>
              <span class="platform-status">${t.status}</span>
            </div>
            <p class="form-hint">${t.companyName} · ${t.category}</p>
            <p>${t.description}</p>
            ${t.quoteAmount != null ? `<p><strong>Cotización: ${moneyDOP(t.quoteAmount)}</strong></p>` : ''}
          </article>
        `).join('');
      }
    }
  }

  function enhanceCompanyDraftDialog() {
    const form = document.getElementById('companyDraftForm');
    if (!form || form.dataset.saasWired === 'true') return;
    form.dataset.saasWired = 'true';

    // Agregar campo de contraseña inicial si aún no existe en el formulario
    if (!form.elements.ownerPassword) {
      const passWrapper = document.createElement('label');
      passWrapper.className = 'field';
      passWrapper.style.cssText = 'display:block;margin-top:10px;';
      passWrapper.innerHTML = `
        <span>Contraseña inicial del propietario (mín. 8 caracteres)</span>
        <input type="password" name="ownerPassword" minlength="8" placeholder="Ej. Rental2026*" required />
      `;
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn && submitBtn.parentElement) {
        submitBtn.parentElement.insertBefore(passWrapper, submitBtn);
      } else {
        form.appendChild(passWrapper);
      }
    }

    // Capturar envío del formulario antes del listener de borrador para guardar directo en Neon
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

  function ensureWorkspaceSwitcher() {
    if (document.getElementById('saas-workspace-switcher')) return;
    const bar = document.createElement('div');
    bar.id = 'saas-workspace-switcher';
    bar.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:9999;display:flex;gap:8px;background:#0f172a;padding:8px 12px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,0.25);';
    bar.innerHTML = `
      <button type="button" id="btn-ws-platform" style="background:#117b70;color:#fff;border:none;padding:6px 12px;border-radius:999px;font-weight:600;cursor:pointer;font-size:12px;">Panel Dueño SaaS</button>
      <button type="button" id="btn-ws-new-company" style="background:#2563eb;color:#fff;border:none;padding:6px 12px;border-radius:999px;font-weight:600;cursor:pointer;font-size:12px;">+ Nueva Rentadora</button>
    `;
    document.body.appendChild(bar);

    document.getElementById('btn-ws-platform').onclick = async () => {
      if (typeof window.openWorkspacePresentation === 'function') {
        window.openWorkspacePresentation('platform');
      }
      await loadPlatformData();
    };

    document.getElementById('btn-ws-new-company').onclick = () => {
      if (typeof window.openWorkspacePresentation === 'function') {
        window.openWorkspacePresentation('platform');
      }
      const btnPrepare = document.getElementById('prepareCompany');
      if (btnPrepare) btnPrepare.click();
      enhanceCompanyDraftDialog();
    };
  }

  function hidePlatformElementsForRegularUsers() {
    window.__isPlatformAdmin = false;
    const switcher = document.getElementById('saas-workspace-switcher');
    if (switcher) switcher.remove();
    document.querySelectorAll('[data-view="platform"], [data-option-view="platform"]').forEach(el => {
      el.style.display = 'none';
    });
  }

  async function loadPlatformData() {
    try {
const [overview, commercial] = await Promise.all([
apiPlatform('/overview'),
apiPlatform('/commercial-requests')
]);
window.__platformOverview = overview;
renderGlobalOverview(overview);
if (typeof window.setCommercialRequestPresentation === 'function') {
window.setCommercialRequestPresentation(commercial.records || [], {
plans: commercial.plans || [],
onUpdate: async (id, payload) => {
const updated = await apiPlatform(/commercial-requests/$,{id}, {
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
}
}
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
ensureWorkspaceSwitcher();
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
