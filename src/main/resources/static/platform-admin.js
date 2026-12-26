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
    if (!res.ok) throw new Error(`Error ${res.status} en ${path}`);
    return res.json();
  }

  function ensureWorkspaceSwitcher() {
    if (document.getElementById('saas-workspace-switcher')) return;
    const bar = document.createElement('div');
    bar.id = 'saas-workspace-switcher';
    bar.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:9999;display:flex;gap:8px;background:#0f172a;padding:8px 12px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,0.25);';
    bar.innerHTML = `
      <button type="button" id="btn-ws-platform" style="background:#117b70;color:#fff;border:none;padding:6px 12px;border-radius:999px;font-weight:600;cursor:pointer;font-size:12px;">Panel Dueño SaaS</button>
      <button type="button" id="btn-ws-company" style="background:#334155;color:#fff;border:none;padding:6px 12px;border-radius:999px;font-weight:600;cursor:pointer;font-size:12px;">Vista Rentadora</button>
    `;
    document.body.appendChild(bar);

    document.getElementById('btn-ws-platform').onclick = async () => {
      if (typeof window.openWorkspacePresentation === 'function') {
        window.openWorkspacePresentation('platform');
      }
      await loadPlatformData();
    };
    document.getElementById('btn-ws-company').onclick = () => {
      if (typeof window.openWorkspacePresentation === 'function') {
        window.openWorkspacePresentation('company');
      }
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

      if (typeof window.setCommercialRequestPresentation === 'function') {
        window.setCommercialRequestPresentation(commercial.records || [], {
          plans: commercial.plans || [],
          onUpdate: async (id, payload) => {
            return await apiPlatform(`/commercial-requests/${id}`, {
              method: 'PUT',
              body: JSON.stringify(payload)
            });
          }
        });
      }

      document.dispatchEvent(new CustomEvent('platform:data-loaded', { detail: overview }));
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
      setTimeout(async () => {
        if (typeof window.openWorkspacePresentation === 'function') {
          window.openWorkspacePresentation('platform');
        }
        await loadPlatformData();
      }, 400);
    } else {
      globalInitialized = true;
      hidePlatformElementsForRegularUsers();
      if (typeof window.openWorkspacePresentation === 'function') {
        window.openWorkspacePresentation('company');
      }
    }
  }

  window.addEventListener('DOMContentLoaded', evaluateSession);
  setInterval(evaluateSession, 800);
})();
