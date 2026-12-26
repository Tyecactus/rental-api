const state = {
  token: sessionStorage.getItem('rental.token') || '',
  email: sessionStorage.getItem('rental.email') || '',
  companyId: sessionStorage.getItem('rental.company') || '',
  companies: [], role: '', vehicles: [], customers: [], reservations: [], appearance: '#117b70',
  authMode: 'login', toastTimer: null
};
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const logoUrls = new Map(), logoLoads = new Map(), logoVersions = new Map();
let pendingLogoFile = null, pendingLogoUrl = null, logoSelection = 0, currentHasLogo = false;

function setLogoElement(element, companyId, fallback) {
  element.dataset.logoCompany = companyId;
  element.dataset.logoFallback = fallback;
  if (element.id === 'logoPreview' && pendingLogoUrl) {
    const image = document.createElement('img'); image.src = pendingLogoUrl; image.alt = '';
    element.replaceChildren(image); return;
  }
  const url = logoUrls.get(companyId);
  if (url) {
    const image = document.createElement('img'); image.src = url; image.alt = '';
    element.replaceChildren(image);
  } else element.textContent = fallback;
}
function refreshLogoElements(companyId) {
  $$('[data-logo-company]').filter(element => element.dataset.logoCompany === companyId)
    .forEach(element => setLogoElement(element, companyId, element.dataset.logoFallback));
}
function invalidateLogo(companyId) {
  logoVersions.set(companyId, (logoVersions.get(companyId) || 0) + 1);
  if (logoUrls.has(companyId)) URL.revokeObjectURL(logoUrls.get(companyId));
  logoUrls.delete(companyId); logoLoads.delete(companyId);
  refreshLogoElements(companyId);
}
async function fetchCompanyLogo(companyId, hasLogo) {
  if (!hasLogo) { invalidateLogo(companyId); return; }
  if (logoUrls.has(companyId)) { refreshLogoElements(companyId); return; }
  if (logoLoads.has(companyId)) return logoLoads.get(companyId);
  const version = logoVersions.get(companyId) || 0;
  const load = (async () => {
    const response = await fetch('/api/v1/companies/' + companyId + '/appearance/logo', {
      headers:{Authorization:'Bearer ' + state.token}
    });
    if (!response.ok) throw new Error('No se pudo cargar el logo.');
    const blob = await response.blob();
    if ((logoVersions.get(companyId) || 0) !== version) return;
    logoUrls.set(companyId, URL.createObjectURL(blob));
    refreshLogoElements(companyId);
  })();
  logoLoads.set(companyId, load);
  try { await load; } finally { if (logoLoads.get(companyId) === load) logoLoads.delete(companyId); }
}
function resetLogoSelection() {
  logoSelection++;
  if (pendingLogoUrl) URL.revokeObjectURL(pendingLogoUrl);
  pendingLogoFile = null; pendingLogoUrl = null;
  $('#logoFile').value = ''; $('#logoCamera').value = '';
  $('#saveLogo').disabled = true;
  setFormError('#logoError');
}
function showLogoEditor(companyId, hasLogo) {
  currentHasLogo = hasLogo;
  const name = state.companies.find(company => company.id === companyId)?.name || 'R';
  setLogoElement($('#logoPreview'), companyId, name.charAt(0).toUpperCase());
  $('#removeLogo').classList.toggle('hidden', !hasLogo);
}
async function prepareLogo(file) {
  if (!file) return;
  const selection = ++logoSelection, companyId = state.companyId;
  setFormError('#logoError');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value =>
      value ? resolve(value) : reject(new Error('No se pudo preparar la imagen.')), 'image/png'));
    if (selection !== logoSelection || companyId !== state.companyId) return;
    if (pendingLogoUrl) URL.revokeObjectURL(pendingLogoUrl);
    pendingLogoFile = new File([blob], 'logo.png', {type:'image/png'});
    pendingLogoUrl = URL.createObjectURL(blob);
    setLogoElement($('#logoPreview'), companyId, 'R');
    $('#saveLogo').disabled = false;
  } catch {
    if (selection === logoSelection) setFormError('#logoError', 'No se pudo abrir esa imagen. Prueba con PNG o JPEG.');
  } finally { URL.revokeObjectURL(source); }
}
$('#chooseLogo').addEventListener('click', () => $('#logoFile').click());
$('#cameraLogo').addEventListener('click', () => $('#logoCamera').click());
['#logoFile','#logoCamera'].forEach(selector => $(selector).addEventListener('change', event => {
  prepareLogo(event.target.files[0]); event.target.value = '';
}));
$('#logoForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!pendingLogoFile) return;
  const companyId = state.companyId, button = $('#saveLogo'), body = new FormData();
  body.append('file', pendingLogoFile);
  button.disabled = true; setFormError('#logoError');
  try {
    await api('/api/v1/companies/' + companyId + '/appearance/logo', {method:'POST', body});
    invalidateLogo(companyId);
    if (companyId === state.companyId) { resetLogoSelection(); showLogoEditor(companyId, true); }
    await fetchCompanyLogo(companyId, true);
    showToast('Logo guardado.');
  } catch (error) { setFormError('#logoError', error.message); button.disabled = !pendingLogoFile; }
});
$('#removeLogo').addEventListener('click', async () => {
  if (!currentHasLogo || !confirm('¿Quitar el logo de esta empresa?')) return;
  const companyId = state.companyId;
  try {
    await api('/api/v1/companies/' + companyId + '/appearance/logo', {method:'DELETE'});
    invalidateLogo(companyId);
    if (companyId === state.companyId) { resetLogoSelection(); showLogoEditor(companyId, false); }
    showToast('Logo eliminado.');
  } catch (error) { setFormError('#logoError', error.message); }
});

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (state.token && options.auth !== false) headers.set('Authorization', `Bearer ${state.token}`);
  if (state.companyId && options.company !== false) headers.set('X-Company-Id', state.companyId);
  let body = options.body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  const response = await fetch(path, {...options, headers, body});
  if (response.status === 204) return null;
  const text = await response.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!response.ok) {
    if (response.status === 401 && state.token && options.auth !== false) logout(false);
    const detail = data?.details;
    const message = typeof detail === 'string' ? detail : data?.message || `No se pudo completar la solicitud (${response.status})`;
    throw new Error(message);
  }
  return data;
}

function setAuthMode(mode) {
  state.authMode = mode;
  const registering = mode === 'register';
  $('#loginForm').classList.toggle('hidden', registering);
  $('#registerForm').classList.toggle('hidden', !registering);
  $('#authEyebrow').textContent = registering ? 'COMIENZA CON RENTAL' : 'BIENVENIDO DE VUELTA';
  $('#authTitle').textContent = registering ? 'Crea tu cuenta' : 'Inicia sesión';
  $('#authSubtitle').textContent = registering ? 'Configura tu empresa en unos pasos.' : 'Ingresa a tu espacio de trabajo.';
  $('#authSwitchText').textContent = registering ? '¿Ya tienes una cuenta?' : '¿Primera vez aquí?';
  $('#authSwitch').textContent = registering ? 'Iniciar sesión' : 'Crear una cuenta';
  $('#authError').classList.add('hidden');
}

function showAuth(message = '') {
  $('#authScreen').classList.remove('hidden');
  $('#appScreen').classList.add('hidden');
  if (message) { $('#authError').textContent = message; $('#authError').classList.remove('hidden'); }
}

function logout(showMessage = true) {
  [...new Set([...logoUrls.keys(), ...logoLoads.keys()])].forEach(invalidateLogo);
  resetLogoSelection();
  state.token = ''; state.companyId = ''; state.companies = []; state.role = '';
  sessionStorage.removeItem('rental.token'); sessionStorage.removeItem('rental.company'); sessionStorage.removeItem('rental.email');
  $('#companySelect').innerHTML = '';
  state.appearance = '#117b70'; applyTheme(state.appearance);
  personalTheme = 'system'; applyPersonalTheme();
  if (showMessage) showToast('Sesión cerrada.'); else showAuth('Tu sesión venció. Inicia sesión de nuevo.');
  if (showMessage) showAuth();
}

async function enterApp(tokenResponse, email) {
  state.token = tokenResponse.accessToken;
  state.email = email || '';
  sessionStorage.setItem('rental.token', state.token);
  sessionStorage.setItem('rental.email', state.email);
  try {
    let isPlatformAdmin = false;
    try {
      const payload = JSON.parse(atob(state.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      isPlatformAdmin = Boolean(payload && payload.isPlatformAdmin === true);
    } catch {}
    window.__isPlatformAdmin = isPlatformAdmin;

    state.companies = await api('/api/v1/auth/companies', {company:false});
    if (!state.companies.length && !isPlatformAdmin) {
      throw new Error('Tu cuenta todavía no tiene una empresa activa.');
    }

    $('#authScreen').classList.add('hidden');
    $('#appScreen').classList.remove('hidden');
    $('#userLabel').textContent = state.email || 'Mi cuenta';
    $('#userAvatar').textContent = (state.email || 'U').charAt(0).toUpperCase();

    if (isPlatformAdmin && !state.companies.length) {
      state.companyId = '';
      sessionStorage.removeItem('rental.company');
      openWorkspacePresentation('platform');
      return;
    }

    const savedCompany = sessionStorage.getItem('rental.company');
    state.companyId = state.companies.some(company => company.id === savedCompany) ? savedCompany :
      (state.companies.some(company => company.id === tokenResponse.companyId) ? tokenResponse.companyId : state.companies[0].id);
    sessionStorage.setItem('rental.company', state.companyId);
    populateCompanies();
    await loadWorkspace();
    if (isPlatformAdmin) {
      openWorkspacePresentation('platform');
    } else {
      openWorkspacePresentation('company');
    }
  } catch (error) {
    state.token = '';
    sessionStorage.removeItem('rental.token');
    showAuth(error.message);
  }
}


function populateCompanies() {
  loadPersonalTheme();
  $('#companySelect').innerHTML = state.companies.map(company =>
    `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('');
  $('#companySelect').value = state.companyId;
  const selected = state.companies.find(company => company.id === state.companyId);
  state.role = selected?.role || '';
  $('#companyBrandName').textContent = selected?.name || 'Rental';
  resetLogoSelection();
  setLogoElement($('#companyBrandMark'), state.companyId, (selected?.name || 'R').charAt(0).toUpperCase());
  showLogoEditor(state.companyId, false);
  $('#roleLabel').textContent = state.role === 'OWNER' ? 'Propietario' : state.role === 'ADMIN' ? 'Administrador' : 'Empleado';
  $$('.manager-only').forEach(element => element.classList.toggle('hidden', !['OWNER','ADMIN'].includes(state.role)));
  $$('.owner-only').forEach(element => element.classList.toggle('hidden', state.role !== 'OWNER'));
  const managesCompanies = state.companies.some(company => ['OWNER','ADMIN'].includes(company.role));
  $$('.platform-only').forEach(element => element.classList.toggle('hidden', !managesCompanies));
  if (!managesCompanies && $('#view-platform').classList.contains('active')) showView('home');
  if (!['OWNER','ADMIN'].includes(state.role) && $('#view-changes').classList.contains('active')) showView('home');
  if (state.role !== 'OWNER' && $('#view-settings').classList.contains('active')) showView('home');
  loadAppearance();
}

async function loadWorkspace() {
  updateBreadcrumb();
  try {
    const [vehicles, customers, reservations] = await Promise.all([
      api('/api/v1/vehicles'), api('/api/v1/customers'), api('/api/v1/reservations')
    ]);
    state.vehicles = vehicles; state.customers = customers; state.reservations = reservations;
    renderAll();
  } catch (error) { showToast(error.message, true); }
}

function colorChannels(hex) {
  return [1,3,5].map(index => parseInt(hex.slice(index,index+2),16));
}
function colorHex(channels) {
  return '#' + channels.map(value => Math.round(value).toString(16).padStart(2,'0')).join('');
}
function luminance(channels) {
  const [r,g,b] = channels.map(value => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126*r + 0.7152*g + 0.0722*b;
}
function applyTheme(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
  const channels = colorChannels(hex);
  let accent = [...channels];
  const dark = document.documentElement.dataset.theme === 'dark';
  if (dark) {
    const surface = luminance([29,41,45]);
    while ((luminance(accent) + 0.05) / (surface + 0.05) < 4.5) {
      accent = accent.map(value => Math.ceil(value + (255 - value) * 0.08));
    }
  } else {
    while (1.05 / (luminance(accent) + 0.05) < 4.5) accent = accent.map(value => Math.floor(value * 0.94));
  }
  const root = document.documentElement.style;
  root.setProperty('--brand', hex);
  root.setProperty('--on-brand', luminance(channels) >= 0.179 ? '#000000' : '#ffffff');
  root.setProperty('--teal', colorHex(accent));
  root.setProperty('--teal-dark', colorHex(accent.map(value => Math.floor(value * 0.85))));
  root.setProperty('--teal-soft', colorHex(channels.map((value, index) =>
    dark ? value * 0.22 + [29,41,45][index] * 0.78 : value * 0.12 + 255 * 0.88)));
}
const deviceTheme = window.matchMedia('(prefers-color-scheme: dark)');
let personalTheme = 'system';
function applyPersonalTheme() {
  const dark = personalTheme === 'dark' || (personalTheme === 'system' && deviceTheme.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  applyTheme(state.appearance);
}
function loadPersonalTheme() {
  const key = 'rental.theme.' + (state.email || '').toLowerCase();
  personalTheme = state.email ? (localStorage.getItem(key) || 'system') : 'system';
  if (!['system','light','dark'].includes(personalTheme)) personalTheme = 'system';
  $('#themeMode').value = personalTheme;
  applyPersonalTheme();
}
$('#themeMode').addEventListener('change', event => {
  personalTheme = event.target.value;
  if (state.email) localStorage.setItem('rental.theme.' + state.email.toLowerCase(), personalTheme);
  applyPersonalTheme();
});
deviceTheme.addEventListener('change', () => { if (personalTheme === 'system') applyPersonalTheme(); });
function appearanceFields(hex) {
  $('#brandColorPicker').value = hex;
  $('#brandColorText').value = hex;
  $('#themePreviewMark').style.background = hex;
  $('#themePreviewMark').style.color = luminance(colorChannels(hex)) >= 0.179 ? '#000000' : '#ffffff';
  $('#themePreviewMark').textContent = (state.companies.find(item => item.id === state.companyId)?.name || 'R').charAt(0).toUpperCase();
}
async function loadAppearance() {
  const companyId = state.companyId;
  const logoVersion = logoVersions.get(companyId) || 0;
  state.appearance = '#117b70';
  applyTheme(state.appearance); appearanceFields(state.appearance);
  try {
    const result = await api('/api/v1/companies/' + companyId + '/appearance');
    if (companyId !== state.companyId) return;
    state.appearance = result.brandColor;
    applyTheme(state.appearance); appearanceFields(state.appearance);
    if ((logoVersions.get(companyId) || 0) === logoVersion) {
      showLogoEditor(companyId, result.hasLogo);
      await fetchCompanyLogo(companyId, result.hasLogo);
    }
  } catch (error) { if (companyId === state.companyId) showToast(error.message, true); }
}
$('#brandColorPicker').addEventListener('input', event => appearanceFields(event.target.value));
$('#brandColorText').addEventListener('input', event => {
  if (/^#[0-9a-f]{6}$/i.test(event.target.value)) appearanceFields(event.target.value);
});
$$('[data-theme-color]').forEach(button => button.addEventListener('click', () => appearanceFields(button.dataset.themeColor)));
$('#resetAppearance').addEventListener('click', () => appearanceFields('#117b70'));
$('#appearanceForm').addEventListener('submit', async event => {
  event.preventDefault();
  const companyId = state.companyId, button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true; setFormError('#appearanceError');
  try {
    const result = await api('/api/v1/companies/' + companyId + '/appearance', {
      method:'PUT', body:{brandColor:$('#brandColorText').value}
    });
    if (companyId === state.companyId) {
      state.appearance = result.brandColor; applyTheme(state.appearance); appearanceFields(state.appearance);
      showToast('Color de empresa guardado.');
    }
  } catch (error) { setFormError('#appearanceError', error.message); }
  finally { button.disabled = false; }
});
$('#settingsShortcut').addEventListener('click', () => showView('settings'));
$('#platformShortcut').addEventListener('click', () => showView('platform'));
$('#returnToCompany').addEventListener('click', () => showView('home'));
$('#companyBrand').addEventListener('click', event => { event.preventDefault(); showView('home'); });

function renderAll() {
  const activeVehicles = state.vehicles.filter(item => item.operationalStatus === 'ACTIVE');
  const activeCustomers = state.customers.filter(item => item.status === 'ACTIVE');
  const confirmed = state.reservations.filter(item => item.status === 'CONFIRMED');
  $('#statVehicles').textContent = activeVehicles.length;
  $('#statCustomers').textContent = activeCustomers.length;
  $('#statReservations').textContent = confirmed.length;
  $('#vehicleNavCount').textContent = state.vehicles.length;
  $('#customerNavCount').textContent = activeCustomers.length;
  $('#reservationNavCount').textContent = state.reservations.filter(item => ['CONFIRMED','IN_PROGRESS'].includes(item.status)).length;
  $('#todayLabel').textContent = new Intl.DateTimeFormat('es-DO', {weekday:'short', day:'numeric', month:'short'}).format(new Date());
  renderVehicles(); renderCustomers(); renderReservations(); renderRecentReservations(); renderOperationsDashboard();
}
function renderOperationsDashboard() {
  const now = new Date(), days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12);
    const key = localDate(date);
    days.push({date, count:state.reservations.filter(r => r.status !== 'CANCELLED' && localDate(new Date(r.startsAt)) === key).length});
  }
  const total = days.reduce((sum, day) => sum + day.count, 0);
  $('#bookingWeekTotal').textContent = total;
  const max = Math.max(4, Math.ceil(Math.max(...days.map(day => day.count)) / 4) * 4);
  const points = days.map((day, i) => [i * 100, 180 - day.count / max * 180]);
  const line = points.map(([x,y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ');
  const ticks = [1, .75, .5, .25, 0].map(f => Math.round(max * f));
  const labels = days.map(day => new Intl.DateTimeFormat('es-DO', {weekday:'short'}).format(day.date).replace('.', ''));
  $('#bookingChart').innerHTML = '<div class="chart-axis">' + ticks.map(t => '<span>' + t + '</span>').join('') +
    '</div><div class="chart-plot"><svg viewBox="0 0 600 180" preserveAspectRatio="none" role="img" aria-label="' +
    escapeHtml(days.map((day,i) => labels[i] + ': ' + day.count).join(', ')) + '">' +
    '<defs><linearGradient id="bookingFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="var(--teal)" stop-opacity=".30"/><stop offset="100%" stop-color="var(--teal)" stop-opacity=".02"/></linearGradient></defs>' +
    [0,45,90,135,180].map(y => '<line x1="0" x2="600" y1="' + y + '" y2="' + y + '" class="chart-grid-line"/>').join('') +
    '<path d="' + line + ' L600 180 L0 180 Z" fill="url(#bookingFill)"/><path d="' + line + '" class="chart-line"/></svg>' +
    '<div class="chart-labels">' + labels.map(label => '<span>' + escapeHtml(label) + '</span>').join('') + '</div></div>';

  const active = state.reservations.filter(r => ['CONFIRMED','IN_PROGRESS'].includes(r.status));
  const overdue = active.filter(r => r.status === 'IN_PROGRESS' && new Date(r.endsAt) < now).length;
  const due = active.filter(r => r.status === 'IN_PROGRESS' && new Date(r.endsAt) >= now && new Date(r.endsAt) - now <= 86400000).length;
  const unpaid = active.filter(r => Number(r.balance) > 0).length;
  const alert = (title, detail, count, kind, tone) => '<button type="button" class="dashboard-alert ' + tone +
    '" data-dashboard-filter="' + kind + '"><span class="alert-mark"></span><span><strong>' + title +
    '</strong><small>' + detail + '</small></span><b>' + count + '</b></button>';
  $('#dashboardAlerts').innerHTML = alert('Devoluciones atrasadas','Alquileres fuera de plazo',overdue,'OVERDUE','alert-urgent') +
    alert('Devoluciones próximas','En las próximas 24 horas',due,'DUE','alert-soon') +
    alert('Saldo pendiente','Reservas con balance por cobrar',unpaid,'BALANCE','alert-balance');

  const vehicles = state.vehicles.filter(v => v.operationalStatus === 'ACTIVE');
  const rentedIds = new Set(active.filter(r => r.status === 'IN_PROGRESS').map(r => r.vehicleId));
  const rented = vehicles.filter(v => rentedIds.has(v.id)).length, available = vehicles.length - rented;
  const percent = vehicles.length ? rented / vehicles.length * 100 : 0;
  $('#dashboardFleet').innerHTML = '<div class="fleet-bar" role="img" aria-label="' + available + ' disponibles, ' + rented + ' en alquiler"><span style="width:' +
    percent + '%"></span></div><div class="fleet-legend"><span><i class="fleet-dot available"></i>Disponibles <b>' + available +
    '</b></span><span><i class="fleet-dot rented"></i>En alquiler <b>' + rented + '</b></span></div>';

  const movements = active.map(r => ({reservation:r, date:new Date(r.status === 'IN_PROGRESS' ? r.endsAt : r.startsAt),
    label:r.status === 'IN_PROGRESS' ? 'Devolución' : 'Entrega'}))
    .filter(m => m.date >= now).sort((a,b) => a.date - b.date).slice(0,5);
  $('#dashboardUpcoming').innerHTML = movements.length ? movements.map(({reservation:r,date,label}) => {
    const customer = state.customers.find(c => c.id === r.customerId);
    const vehicle = state.vehicles.find(v => v.id === r.vehicleId);
    return '<button type="button" class="movement-row" data-dashboard-reservation="' + escapeHtml(r.id) + '"><span class="movement-date">' +
      escapeHtml(new Intl.DateTimeFormat('es-DO',{day:'2-digit',month:'short'}).format(date)) + '</span><span><strong>' +
      escapeHtml(customer?.fullName || 'Cliente') + '</strong><small>' + escapeHtml(label + ' · ' + (vehicle ? vehicle.brand + ' ' + vehicle.model : 'Vehículo')) +
      '</small></span><span class="movement-arrow">→</span></button>';
  }).join('') : '<p class="dashboard-empty">No hay movimientos próximos registrados.</p>';
}

function emptyState(icon, title, description, actionLabel = '', action = '') {
  return `<div class="empty-state"><span class="empty-icon">${icon}</span><h3>${title}</h3><p>${description}</p>${actionLabel ? `<button class="button button-primary" data-action="${action}">＋ ${actionLabel}</button>` : ''}</div>`;
}
function statusPill(status) {
  const active = status === 'ACTIVE' || status === 'CONFIRMED';
  const labels = {ACTIVE:'Activo', INACTIVE:'Inactivo', CONFIRMED:'Confirmada', CANCELLED:'Cancelada', IN_PROGRESS:'En curso', COMPLETED:'Completada'};
  const label = labels[status] || status;
  return `<span class="status-pill status-${status.toLowerCase()}"><i class="pill-dot"></i>${label}</span>`;
}
function actionButton(label, icon, id, kind, danger = false) {
  return `<button class="icon-button ${danger ? 'danger' : ''}" type="button" data-${kind}="${escapeHtml(id)}" aria-label="${label}" title="${label}">${icon}</button>`;
}
function reservationActions(item) {
  const id = escapeHtml(item.id);
  const action = item.status === 'CONFIRMED' ? '<button type="button" class="text-button" data-handover="pickup" data-id="' + id + '">Entregar vehículo</button>'
    : item.status === 'IN_PROGRESS' ? '<button type="button" class="text-button" data-handover="return" data-id="' + id + '">Registrar devolución</button>' : '';
  const labeled = (label, kind, danger = false) => '<button type="button" class="reservation-action' + (danger ? ' danger' : '') +
    '" data-' + kind + '="' + id + '">' + label + '</button>';
  const history = ['IN_PROGRESS','COMPLETED'].includes(item.status) ? labeled('Ver entrega y devolución','handover-history') : '';
  const cancel = item.status === 'CONFIRMED' && ['OWNER','ADMIN'].includes(state.role)
    ? labeled('Cancelar reserva','cancel-reservation',true) : '';
  const remove = item.status === 'COMPLETED' && ['OWNER','ADMIN'].includes(state.role)
    ? labeled('Eliminar reserva','remove-reservation',true) : '';
  return '<div class="reservation-actions">' + action + history + labeled('Ver pagos','payments') + cancel + remove + '</div>';
}
function renderVehicles() {
  const query = ($('#vehicleSearch')?.value || '').trim().toLowerCase();
  const rows = state.vehicles.filter(vehicle => `${vehicle.brand} ${vehicle.model} ${vehicle.licensePlate} ${vehicle.year}`.toLowerCase().includes(query));
  $('#vehicleResultCount').textContent = `${rows.length} ${rows.length === 1 ? 'vehículo' : 'vehículos'}`;
  const content = $('#vehiclesContent');
  if (!rows.length) { content.innerHTML = emptyState('▣', query ? 'No encontramos vehículos' : 'Aún no hay vehículos', query ? 'Prueba con otra búsqueda.' : 'Agrega el primer vehículo de tu flota.', state.role === 'EMPLOYEE' ? '' : 'Agregar vehículo', 'new-vehicle'); return; }
  content.innerHTML = `<section class="panel list-panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Vehículo</th><th>Placa</th><th>Millaje</th><th>Tarifa diaria</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map(vehicle => `<tr><td><div class="primary-cell"><strong>${escapeHtml(vehicle.brand)} ${escapeHtml(vehicle.model)}</strong><small>${escapeHtml(vehicle.year)} · ${escapeHtml(vehicle.color || 'Sin color')}</small></div></td><td><span class="badge-code">${escapeHtml(vehicle.licensePlate)}</span></td><td>${Number(vehicle.mileage).toLocaleString('es-DO')} ${vehicle.mileageUnit === 'KM' ? 'km' : 'mi'}</td><td>${money(vehicle.dailyRate, vehicle.currency)} <small>/ día</small></td><td>${statusPill(vehicle.operationalStatus)}</td><td><div class="table-actions">${['OWNER','ADMIN'].includes(state.role) && vehicle.operationalStatus === 'ACTIVE' ? actionButton('Editar','✎',vehicle.id,'edit-vehicle') + actionButton('Desactivar','⌫',vehicle.id,'deactivate-vehicle',true) : ''}</div></td></tr>`).join('')}</tbody></table></div></section>`;
}
function renderCustomers() {
  const query = ($('#customerSearch')?.value || '').trim().toLowerCase();
  const rows = state.customers.filter(customer => `${customer.fullName} ${customer.email || ''} ${customer.phone || ''}`.toLowerCase().includes(query));
  $('#customerResultCount').textContent = `${rows.length} ${rows.length === 1 ? 'cliente' : 'clientes'}`;
  const content = $('#customersContent');
  if (!rows.length) { content.innerHTML = emptyState('♙', query ? 'No encontramos clientes' : 'Aún no hay clientes', query ? 'Prueba con otro nombre, correo o teléfono.' : 'Registra un cliente para comenzar a crear reservas.', 'Registrar cliente', 'new-customer'); return; }
  content.innerHTML = `<table class="data-table"><thead><tr><th>Cliente</th><th>Contacto</th><th>Licencia</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map(customer => `<tr><td><div class="primary-cell"><strong>${escapeHtml(customer.fullName)}</strong><small>Registrado ${formatDate(customer.createdAt)}</small></div></td><td><div class="primary-cell"><strong>${escapeHtml(customer.email || '—')}</strong><small>${escapeHtml(customer.phone || 'Sin teléfono')}</small></div></td><td>${customer.driverLicenseNumber ? `<div class="primary-cell"><strong>${escapeHtml(customer.driverLicenseNumber)}</strong><small>${escapeHtml(customer.driverLicenseCountry || '')}${customer.driverLicenseExpiresOn ? ' · vence '+formatDate(customer.driverLicenseExpiresOn) : ''}</small></div>` : '—'}</td><td>${statusPill(customer.status)}</td><td><div class="table-actions">${customer.status === 'ACTIVE' ? actionButton('Editar','✎',customer.id,'edit-customer') : ''}${['OWNER','ADMIN'].includes(state.role) && customer.status === 'ACTIVE' ? actionButton('Desactivar','⌫',customer.id,'deactivate-customer',true) : ''}</div></td></tr>`).join('')}</tbody></table>`;
}
function reservationTable(rows, showMedia = false) {
  if (!rows.length) return '<p class="form-hint table-empty">No hay reservas para mostrar.</p>';
  const customers = new Map(state.customers.map(item => [item.id, item]));
  const vehicles = new Map(state.vehicles.map(item => [item.id, item]));
  return '<table class="data-table"><thead><tr><th>Cliente</th><th>Vehículo</th>' + (showMedia ? '<th>Fotos de entrega</th>' : '') + '<th>Recogida</th><th>Devolución</th><th>Total de renta</th><th>Saldo pendiente</th><th>Estado</th><th></th></tr></thead><tbody>' +
    rows.map(item => {
      const customer = customers.get(item.customerId), vehicle = vehicles.get(item.vehicleId);
      return '<tr><td><div class="primary-cell"><strong>' + escapeHtml(customer?.fullName || 'Cliente') +
        '</strong></div></td><td><div class="primary-cell"><strong>' +
        escapeHtml(vehicle ? vehicle.brand + ' ' + vehicle.model : 'Vehículo') + '</strong><small>' +
        escapeHtml(vehicle?.licensePlate || '') + '</small></div></td>' + (showMedia ? '<td><div class="reservation-photos" data-reservation-photos="' + escapeHtml(item.id) + '">' + (item.pickedUpAt ? 'Cargando…' : 'Al entregar') + '</div></td>' : '') + '<td>' + formatDateTime(item.startsAt) +
        '</td><td><div class="primary-cell"><strong>' + formatDateTime(item.endsAt) + '</strong><span class="duration-badge">' +
        item.rentalDays + (item.rentalDays === 1 ? ' día' : ' días') + '</span></div></td><td><strong>' + money(item.totalAmount,item.currency) +
        '</strong><small> ' + escapeHtml(item.currency) + '</small></td><td><strong>' + money(item.balance,item.currency) +
        '</strong><small> ' + escapeHtml(item.currency) + '</small></td><td>' + statusPill(item.status) +
        '</td><td>' + reservationActions(item) + '</td></tr>';
    }).join('') + '</tbody></table>';
}
function renderReservations() {
  const customers = new Map(state.customers.map(item => [item.id, item]));
  const vehicles = new Map(state.vehicles.map(item => [item.id, item]));
  const matches = (item, query) => {
    const customer = customers.get(item.customerId), vehicle = vehicles.get(item.vehicleId);
    return ((customer?.fullName || '') + ' ' + (vehicle?.brand || '') + ' ' +
      (vehicle?.model || '') + ' ' + (vehicle?.licensePlate || '')).toLowerCase().includes(query);
  };
  const query = $('#reservationSearch').value.trim().toLowerCase(), filter = $('#reservationStatusFilter').value;
  const completedQuery = $('#completedSearch').value.trim().toLowerCase();
  const active = state.reservations.filter(item => ['CONFIRMED','IN_PROGRESS'].includes(item.status));
  const completed = state.reservations.filter(item => item.status === 'COMPLETED');
  const now = new Date();
  const matchesStatus = item => {
    if (filter === 'BALANCE') return Number(item.balance) > 0;
    if (filter === 'OVERDUE') return item.status === 'IN_PROGRESS' && new Date(item.endsAt) < now;
    if (filter === 'DUE') return item.status === 'IN_PROGRESS' && new Date(item.endsAt) >= now && new Date(item.endsAt) - now <= 86400000;
    return !filter || item.status === filter;
  };
  const activeRows = active.filter(item => matchesStatus(item) && matches(item, query));
  const completedRows = completed.filter(item => matches(item, completedQuery));
  $('#reservationResultCount').textContent = activeRows.length + ' reservas';
  $('#completedResultCount').textContent = completedRows.length + ' reservas';
  $('#reservationNavCount').textContent = active.length;
  $('#completedNavCount').textContent = completed.length;
  $('#reservationsContent').innerHTML = reservationTable(activeRows, true);
  hydrateReservationPhotos();
  $('#completedContent').innerHTML = reservationTable(completedRows);
}
let reservationPhotoObserver;
const reservationPhotoUrls = new Set();
let reservationPhotoVersion = 0;
function hydrateReservationPhotos() {
  const version = ++reservationPhotoVersion;
  reservationPhotoObserver?.disconnect();
  reservationPhotoUrls.forEach(url => URL.revokeObjectURL(url));
  reservationPhotoUrls.clear();
  const load = async element => {
    const id = element.dataset.reservationPhotos;
    if (!state.reservations.find(item => item.id === id)?.pickedUpAt) return;
    try {
      const items = await api('/api/v1/reservations/' + id + '/media');
      const photos = items.filter(item => item.kind === 'PICKUP' && item.contentType.startsWith('image/'));
      if (version !== reservationPhotoVersion || !element.isConnected) return;
      element.replaceChildren();
      if (!photos.length) { element.textContent = 'Sin fotos'; return; }
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'reservation-photo-button';
      button.dataset.handoverHistory = id;
      button.setAttribute('aria-label', 'Ver fotos de entrega');
      element.append(button);
      await Promise.all(photos.slice(0, 3).map(async photo => {
        const response = await fetch('/api/v1/reservations/' + id + '/media/' + photo.id, {
          headers:{Authorization:'Bearer ' + state.token, 'X-Company-Id':state.companyId}
        });
        if (!response.ok) return;
        const blob = await response.blob();
        if (version !== reservationPhotoVersion || !element.isConnected) return;
        const url = URL.createObjectURL(blob); reservationPhotoUrls.add(url);
        const image = document.createElement('img'); image.src = url; image.alt = 'Foto de entrega';
        button.append(image);
      }));
      if (photos.length > 3) button.append(document.createTextNode('+' + (photos.length - 3)));
    } catch {
      if (version === reservationPhotoVersion && element.isConnected) element.textContent = 'No disponible';
    }
  };
  const elements = $$('[data-reservation-photos]', $('#reservationsContent'));
  if ('IntersectionObserver' in window) {
    reservationPhotoObserver = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { reservationPhotoObserver.unobserve(entry.target); load(entry.target); }
    }), {rootMargin:'150px'});
    elements.forEach(element => reservationPhotoObserver.observe(element));
  } else elements.forEach(load);
}
$('#showCancelled').addEventListener('click', () => {
  $('#cancelledContent').innerHTML = reservationTable(state.reservations.filter(item => item.status === 'CANCELLED'));
  openDialog('#cancelledDialog');
});
async function loadArchivedReservations() {
  const content = $('#archivedContent');
  content.textContent = 'Cargando…';
  try {
    const rows = await api('/api/v1/reservations/archived');
    content.innerHTML = rows.length ? rows.map(item => {
      const customer = state.customers.find(c => c.id === item.customerId);
      const vehicle = state.vehicles.find(v => v.id === item.vehicleId);
      return '<div class="media-row"><span><strong>' + escapeHtml(customer?.fullName || 'Cliente') + '</strong> · ' +
        escapeHtml(vehicle ? vehicle.brand + ' ' + vehicle.model : 'Vehículo') + ' · ' + formatDate(item.startsAt) +
        '</span><button type="button" class="text-button" data-restore-reservation="' + escapeHtml(item.id) + '">Restaurar</button></div>';
    }).join('') : '<p class="form-hint">No hay reservas eliminadas de la lista.</p>';
  } catch (error) { content.textContent = error.message; }
}
$('#showArchived').addEventListener('click', () => {
  openDialog('#archivedDialog'); loadArchivedReservations();
});
$('#archivedContent').addEventListener('click', async event => {
  const button = event.target.closest('[data-restore-reservation]');
  if (!button) return;
  button.disabled = true;
  try {
    await api('/api/v1/reservations/' + button.dataset.restoreReservation + '/restore', {method:'POST'});
    showToast('Reserva restaurada.'); await loadWorkspace(); await loadArchivedReservations();
  } catch (error) { showToast(error.message, true); button.disabled = false; }
});
function renderRecentReservations() {
  const rows = [...state.reservations].sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt)).slice(0,5);
  const customerById=new Map(state.customers.map(item=>[item.id,item])); const vehicleById=new Map(state.vehicles.map(item=>[item.id,item]));
  $('#recentReservations').innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>Cliente</th><th>Vehículo</th><th>Periodo</th><th>Total</th><th>Estado</th></tr></thead><tbody>${rows.map(item=>`<tr><td><div class="primary-cell"><strong>${escapeHtml(customerById.get(item.customerId)?.fullName || 'Cliente')}</strong></div></td><td>${escapeHtml(vehicleById.get(item.vehicleId)?.brand || '')} ${escapeHtml(vehicleById.get(item.vehicleId)?.model || '')}</td><td>${formatDate(item.startsAt)} – ${formatDate(item.endsAt)}</td><td>${money(item.totalAmount,item.currency)}</td><td>${statusPill(item.status)}</td></tr>`).join('')}</tbody></table>` : emptyState('▦','Sin reservas todavía','Cuando registres una reserva, la verás aquí.');
}
$('#view-home').addEventListener('click', event => {
  const alert = event.target.closest('[data-dashboard-filter]');
  const movement = event.target.closest('[data-dashboard-reservation]');
  if (!alert && !movement) return;
  showView('reservations');
  $('#reservationSearch').value = '';
  if (alert) $('#reservationStatusFilter').value = alert.dataset.dashboardFilter;
  else {
    const reservation = state.reservations.find(item => item.id === movement.dataset.dashboardReservation);
    if (!reservation) return;
    $('#reservationStatusFilter').value = reservation.status;
    const customer = state.customers.find(item => item.id === reservation.customerId);
    $('#reservationSearch').value = customer?.fullName || '';
  }
  renderReservations();
});
function money(amount, currency = 'USD') { try { return new Intl.NumberFormat('es-DO',{style:'currency',currency}).format(Number(amount)); } catch { return `${amount} ${currency}`; } }
function formatDate(value) { if (!value) return '—'; const date = new Date(value); return Number.isNaN(date.valueOf()) ? '—' : new Intl.DateTimeFormat('es-DO',{day:'numeric',month:'short',year:'numeric'}).format(date); }
function formatDateTime(value) { if (!value) return '—'; const date = new Date(value); return Number.isNaN(date.valueOf()) ? '—' : new Intl.DateTimeFormat('es-DO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(date); }
function showToast(message, error = false) { const toast=$('#toast'); toast.textContent=message; toast.classList.toggle('error',error); toast.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer=setTimeout(()=>toast.classList.remove('show'),3400); }
function setFormError(id,message='') { const target=$(id); target.textContent=message; target.classList.toggle('hidden',!message); }
function openDialog(id) { $(id).showModal(); }
function closeDialog(id) { $(id).close(); }
function selectedOption(form,name) { return form.elements.namedItem(name).value; }

function showView(view) {
  if (view === 'settings' && state.role !== 'OWNER') return;
  if (view === 'changes' && !['OWNER','ADMIN'].includes(state.role)) return;
  if (view === 'platform' && !window.__isPlatformAdmin && !state.companies.some(company => ['OWNER','ADMIN'].includes(company.role))) return;
  $('#appScreen').classList.toggle('platform-workspace', view === 'platform');
  $$('.view').forEach(item => item.classList.toggle('active',item.id===`view-${view}`));
  $$('.nav-item').forEach(item => item.classList.toggle('active',item.dataset.view===view ||
    (item.id === 'optionsNav' && ['changes','platform','settings'].includes(view))));
  if (view === 'reservations') selectReservationTab('active');
  updateBreadcrumb();
  if (view === 'settings') appearanceFields(state.appearance);
  if (view === 'reports') loadReport();
  if (view === 'platform') (window.loadPlatformDashboard || loadPlatform)();
  if (view === 'changes') loadChanges();
}

// Entrada de presentación para seleccionar el espacio inicial.
// Recibe "platform" o "company" y reutiliza la navegación existente.
function openWorkspacePresentation(workspace) {
  if (workspace === 'platform') {
    showView('platform');
    if ($('#view-platform').classList.contains('active')) showCommercialSection('summary');
  } else if (workspace === 'company') {
    showView('home');
  }
}
function updateBreadcrumb() {
  const labels = {changes:'Tickets', platform:'Gestión comercial', settings:'Ajustes'};
  const activeView = $('.view.active')?.id.replace('view-', '');
  $('#breadcrumbPage').textContent = labels[activeView] || $('.nav-item.active')?.dataset.label || 'Resumen';
}
function selectReservationTab(tab) {
  const completed = tab === 'completed';
  $('#activeReservationsPanel').classList.toggle('hidden', completed);
  $('#completedReservationsPanel').classList.toggle('hidden', !completed);
  $$('[data-reservation-tab]').forEach(button => {
    const selected = button.dataset.reservationTab === tab;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-selected', String(selected));
  });
}
$$('[data-reservation-tab]').forEach(button => button.addEventListener('click', () => selectReservationTab(button.dataset.reservationTab)));
$('#optionsNav').addEventListener('click', () => openDialog('#optionsDialog'));
$$('[data-option-view]').forEach(button => button.addEventListener('click', () => {
  closeDialog('#optionsDialog'); showView(button.dataset.optionView);
}));
$('#optionsLogout').addEventListener('click', () => { closeDialog('#optionsDialog'); logout(); });
$$('[data-dashboard-view]').forEach(button => button.addEventListener('click', () => {
  const view = button.dataset.dashboardView;
  showView(view);
  if (view === 'reservations') {
    $('#reservationSearch').value = '';
    $('#reservationStatusFilter').value = 'CONFIRMED';
    renderReservations();
  }
}));
let platformRows = new Map();
let platformTickets = [];
let platformRequest = 0;
const commercialStatusLabels = {
  REQUESTED:'Nueva', CONTACTED:'Contactada', AWAITING_PAYMENT:'Pendiente de pago',
  PAYMENT_CONFIRMED:'Pago confirmado', ACTIVE:'Activa', PAUSED:'Pausada'
};
let commercialPresentation = {records:null, plans:[], onUpdate:null};
let selectedCommercialRequest = null;
$('#prepareCompany').addEventListener('click', () => {
  const form = $('#companyDraftForm'), plan = $('#companyDraftPlan');
  form.reset();
  plan.replaceChildren(new Option('Sin plan', ''));
  commercialPresentation.plans.forEach(item => plan.add(new Option(item.name, item.code)));
  ['#companyDraftResult','#copyCompanyDraft'].forEach(id => $(id).classList.add('hidden'));
  $('#companyDraftStatus').textContent = '';
  openDialog('#companyDraftDialog');
});
$('#closeCompanyDraft').addEventListener('click', () => closeDialog('#companyDraftDialog'));
$('#companyDraftPlan').addEventListener('change', event => {
  const date = event.target.form.elements.paidThrough;
  if (event.target.value && !date.value) {
    const end = new Date(); end.setDate(end.getDate() + 30);
    date.value = localDate(end);
  }
});
$('#companyDraftForm').addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const plan = commercialPresentation.plans.find(item => item.code === data.get('planCode'));
  $('#companyDraftText').value = [
    'Ficha comercial de rentadora',
    'Rentadora: ' + data.get('companyName').trim(),
    'País: ' + data.get('country').trim().toUpperCase(),
    'Contacto: ' + data.get('contactName').trim(),
    'Correo de contacto: ' + data.get('contactEmail').trim(),
    'Plan: ' + (plan?.name || 'Sin plan'),
    'Vigente hasta: ' + (data.get('paidThrough') || 'Por definir')
  ].join('\n');
  ['#companyDraftResult','#copyCompanyDraft'].forEach(id => $(id).classList.remove('hidden'));
  $('#companyDraftStatus').textContent = 'Ficha preparada. Aún no se ha registrado en Rental.';
});
$('#copyCompanyDraft').addEventListener('click', async () => {
  const field = $('#companyDraftText');
  try {
    await navigator.clipboard.writeText(field.value);
    $('#companyDraftStatus').textContent = 'Ficha copiada.';
  } catch {
    field.focus(); field.select();
    $('#companyDraftStatus').textContent = 'Texto seleccionado. Cópialo para compartirlo.';
  }
});

// Recibe los registros y la operación de guardado desde la integración de la aplicación.
function setCommercialRequestPresentation(records, {plans = [], onUpdate = null} = {}) {
  commercialPresentation = {
    records:Array.isArray(records) ? records.slice() : null,
    plans:Array.isArray(plans) ? plans.slice() : [],
    onUpdate:typeof onUpdate === 'function' ? onUpdate : null
  };
  renderCommercialRequestPresentation();
}
window.openWorkspacePresentation = openWorkspacePresentation;
window.setCommercialRequestPresentation = setCommercialRequestPresentation;
window.__originalLoadPlatform = typeof loadPlatform === 'function' ? loadPlatform : null;

function renderCommercialRequestPresentation() {
  const {records, plans} = commercialPresentation;
  const notice = $('#commercialRequestNotice'), rows = $('#commercialRequestRows');
  if (!records) {
    notice.textContent = 'La consulta de solicitudes reales aún no está conectada a esta pantalla.';
    rows.replaceChildren();
    return;
  }
  const query = $('#commercialRequestSearch').value.trim().toLowerCase();
  const status = $('#commercialRequestFilter').value;
  const filtered = records.filter(item => (!status || item.status === status) &&
    [item.companyName, item.contactName, item.phone, item.email].some(value => String(value || '').toLowerCase().includes(query)));
  notice.textContent = filtered.length + ' de ' + records.length + ' solicitudes';
  rows.innerHTML = filtered.length ? '<table class="data-table"><thead><tr><th>Rentadora</th><th>Contacto</th><th>Plan</th><th>Etapa</th><th>Vigente hasta</th><th></th></tr></thead><tbody>' +
    filtered.map(item => {
      const plan = plans.find(plan => plan.code === item.planCode);
      return '<tr><td><strong>' + escapeHtml(item.companyName) + '</strong></td><td>' + escapeHtml(item.contactName) +
        '<br><small>' + escapeHtml(item.phone) + ' · ' + escapeHtml(item.email) + '</small></td><td>' +
        escapeHtml(plan?.name || item.planCode || 'Por definir') + '</td><td><span class="commercial-chip">' +
        escapeHtml(commercialStatusLabels[item.status] || item.status) + '</span></td><td>' +
        (item.paidThrough ? formatDate(item.paidThrough + 'T12:00:00') : '—') +
        '</td><td><button class="text-button" type="button" data-commercial-request="' + escapeHtml(item.id) + '">Ver ficha</button></td></tr>';
    }).join('') + '</tbody></table>' : '<p class="form-hint commercial-empty">No hay solicitudes para mostrar.</p>';
}
$('#commercialRequestSearch').addEventListener('input', renderCommercialRequestPresentation);
$('#commercialRequestFilter').addEventListener('change', renderCommercialRequestPresentation);
$('#commercialRequestRows').addEventListener('click', event => {
  const button = event.target.closest('[data-commercial-request]');
  if (!button) return;
  const item = commercialPresentation.records?.find(row => String(row.id) === button.dataset.commercialRequest);
  if (!item) return;
  selectedCommercialRequest = item.id;
  $('#commercialRequestTitle').textContent = item.companyName;
  $('#commercialRequestContact').textContent = [item.contactName, item.phone, item.email].filter(Boolean).join(' · ');
  const form = $('#commercialRequestForm'), plan = $('#commercialRequestPlan');
  plan.replaceChildren(new Option('Por definir', ''));
  commercialPresentation.plans.forEach(p => plan.add(new Option(p.name, p.code)));
  if (item.planCode && ![...plan.options].some(option => option.value === item.planCode)) {
    plan.add(new Option(item.planCode, item.planCode));
  }
  ['status','planCode','amountReceived','paidOn','paidThrough','note'].forEach(key => {
    form.elements[key].value = item[key] ?? '';
    form.elements[key].disabled = !commercialPresentation.onUpdate;
  });
  $('#saveCommercialRequest').classList.toggle('hidden', !commercialPresentation.onUpdate);
  $('#commercialRequestError').textContent = '';
  openDialog('#commercialRequestDialog');
});
$('#closeCommercialRequest').addEventListener('click', () => closeDialog('#commercialRequestDialog'));
$('#commercialRequestForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!commercialPresentation.onUpdate || selectedCommercialRequest == null) return;
  const data = Object.fromEntries(new FormData(event.currentTarget).entries());
  const update = {status:data.status, planCode:data.planCode || null,
    amountReceived:data.amountReceived ? Number(data.amountReceived) : null,
    paidOn:data.paidOn || null, paidThrough:data.paidThrough || null, note:data.note || null};
  const button = $('#saveCommercialRequest');
  button.disabled = true;
  $('#commercialRequestError').textContent = '';
  try {
    const saved = await commercialPresentation.onUpdate(selectedCommercialRequest, update);
    if (!saved || String(saved.id) !== String(selectedCommercialRequest)) throw new Error('No se recibió la solicitud actualizada.');
    commercialPresentation.records = commercialPresentation.records.map(row => String(row.id) === String(saved.id) ? saved : row);
    closeDialog('#commercialRequestDialog');
    selectedCommercialRequest = null;
    renderCommercialRequestPresentation();
    showToast('Seguimiento guardado.');
  } catch (error) {
    $('#commercialRequestError').textContent = error.message || 'No se pudo guardar el seguimiento.';
  } finally {
    button.disabled = false;
  }
});
renderCommercialRequestPresentation();
function showCommercialSection(section) {
  $$('[data-commercial-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.commercialPanel !== section));
  $$('.commercial-nav [data-commercial-go]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.commercialGo === section)));
}
$$('[data-commercial-go]').forEach(button =>
  button.addEventListener('click', () => showCommercialSection(button.dataset.commercialGo)));
function renderCommercialPlans(rows) {
  const plans = rows.find(row => row.overview?.plans?.length)?.overview.plans || [];
  $('#commercialPlans').innerHTML = plans.length ? plans.map(plan =>
    '<article class="commercial-plan"><strong>' + escapeHtml(plan.name) + '</strong><div class="commercial-price">' +
    money(plan.monthlyAmount, 'DOP') + ' <small>/ mes</small></div><p>Flota sugerida hasta ' +
    escapeHtml(plan.suggestedVehicles) + ' vehículos</p></article>').join('') :
    '<p class="form-hint">No hay planes disponibles en esta consulta.</p>';
}
async function loadPlatform() {
  const request = ++platformRequest;
  const companies = state.companies.filter(company => ['OWNER','ADMIN'].includes(company.role));
  $('#platformContent').textContent = 'Consultando empresas…';
  const results = await Promise.allSettled(companies.map(async company => ({
    company, overview:await api('/api/v1/companies/' + company.id + '/subscription', {company:false})
  })));
  if (request !== platformRequest) return;
  platformRows = new Map();
  results.forEach((result, index) => {
    const row = result.status === 'fulfilled' ? result.value : {company:companies[index], error:true};
    platformRows.set(row.company.id, row);
  });
  const rows = [...platformRows.values()];
  renderCommercialPlans(rows);
  const month = localDate(new Date()).slice(0,7);
  const revenue = rows.reduce((sum, row) => sum + (row.overview?.payments || [])
    .filter(payment => payment.paidOn.startsWith(month)).reduce((total, payment) => total + Number(payment.amount), 0), 0);
  $('#platformCompanies').textContent = rows.length;
  $('#platformActive').textContent = rows.filter(row => row.overview?.subscription?.status === 'ACTIVE' && !row.overview.subscription.overdue).length;
  $('#platformRevenue').textContent = money(revenue, 'DOP');
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + 7);
  $('#platformDue').textContent = rows.filter(row => {
    const sub = row.overview?.subscription;
    return sub?.status === 'ACTIVE' && !sub.overdue && sub.paidThrough <= localDate(cutoff);
  }).length;
  renderPlatformRows();
  loadPlatformChanges(companies, request);
  rows.forEach(async ({company}) => {
    refreshLogoElements(company.id);
    try {
      const appearance = await api('/api/v1/companies/' + company.id + '/appearance', {company:false});
      await fetchCompanyLogo(company.id, appearance.hasLogo);
    } catch { /* Keep the company initial when the logo is unavailable. */ }
  });
}
function platformRowStatus(row) {
  const sub = row.overview?.subscription;
  if (row.error) return 'ERROR';
  if (!sub) return 'NONE';
  if (sub.overdue) return 'OVERDUE';
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + 7);
  if (sub.status === 'ACTIVE' && sub.paidThrough <= localDate(cutoff)) return 'DUE';
  return sub.status;
}
function renderPlatformRows() {
  const all = [...platformRows.values()];
  const query = $('#platformSearch').value.trim().toLowerCase(), filter = $('#platformFilter').value;
  const labels = {...subscriptionLabels, DUE:'Por vencer', OVERDUE:'Vencida', NONE:'Sin configurar', ERROR:'No disponible'};
  const rows = all.filter(row => {
    const status = platformRowStatus(row);
    const plan = row.overview?.plans.find(item => item.code === row.overview?.subscription?.planCode);
    return (row.company.name + ' ' + (plan?.name || '')).toLowerCase().includes(query) &&
      (!filter || status === filter || (filter === 'ACTIVE' && status === 'DUE'));
  });
  $('#platformContent').innerHTML = rows.length ? '<table class="data-table"><thead><tr><th>Rentadora</th><th>Flota activa</th><th>Plan</th><th>Mensualidad</th><th>Estado</th><th>Vigente hasta</th><th>Último pago</th><th></th></tr></thead><tbody>' +
    rows.map(row => {
      const {company, overview, error} = row, sub = overview?.subscription;
      const plan = overview?.plans.find(item => item.code === sub?.planCode);
      const status = platformRowStatus(row), last = overview?.payments[0];
      return '<tr><td><div class="company-identity"><span class="company-logo-thumb" data-logo-company="' +
        escapeHtml(company.id) + '" data-logo-fallback="' + escapeHtml(company.name.charAt(0).toUpperCase()) + '">' +
        escapeHtml(company.name.charAt(0).toUpperCase()) + '</span><strong>' + escapeHtml(company.name) +
        '</strong></div></td><td>' + (overview?.vehicleCount ?? '—') +
        '</td><td>' + escapeHtml(plan?.name || '—') + '</td><td>' + (sub ? money(sub.monthlyAmount,'DOP') : '—') +
        '</td><td><span class="platform-status platform-status-' + status + '">' + escapeHtml(labels[status] || status) +
        '</span></td><td>' + (sub ? formatDate(sub.paidThrough + 'T12:00:00') : '—') +
        '</td><td>' + (last ? formatDate(last.paidOn + 'T12:00:00') + ' · ' + money(last.amount,'DOP') : '—') +
        '</td><td>' + (error ? '' : '<button class="text-button" type="button" data-company-overview="' + escapeHtml(company.id) + '">Ver ficha</button>') + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="form-hint table-empty">No hay rentadoras para mostrar.</p>';
  $('#platformCount').textContent = rows.length + ' de ' + all.length + ' rentadoras';
  rows.forEach(row => refreshLogoElements(row.company.id));
}
$('#platformSearch').addEventListener('input', renderPlatformRows);
$('#platformFilter').addEventListener('change', renderPlatformRows);
const changeLabels = {REQUESTED:'Recibido', IN_REVIEW:'En revisión', QUOTED:'Cotizado', APPROVED:'Aprobado', DECLINED:'Rechazado', COMPLETED:'Completado'};
const ticketCategories = {BUG:'Error', SUGGESTION:'Mejora', FEATURE:'Nueva función'};
let changesVersion = 0;
function changeCard(item, companyName = '') {
  const events = item.events.map(event => '<li>' + escapeHtml(changeLabels[event.status] || event.status) + ' · ' +
    formatDateTime(event.createdAt) + (event.note ? ' · ' + escapeHtml(event.note) : '') + '</li>').join('');
  const quote = item.quoteAmount != null ? '<p><strong>Cotización ' + money(item.quoteAmount,'DOP') + '</strong></p>' : '';
  return '<article class="change-card"><div class="change-heading"><strong>' + escapeHtml(item.title) +
    '</strong><span class="platform-status">' + escapeHtml(changeLabels[item.status] || item.status) + '</span></div>' +
    '<p class="form-hint">' + escapeHtml(ticketCategories[item.category] || 'Mejora') + '</p>' +
    (companyName ? '<p class="form-hint">' + escapeHtml(companyName) + '</p>' : '') +
    '<p>' + escapeHtml(item.description) + '</p>' + quote +
    (item.quoteNotes ? '<p>' + escapeHtml(item.quoteNotes) + '</p>' : '') +
    '<details><summary>Historial</summary><ul>' + events + '</ul></details>' +
    (!companyName && item.status === 'QUOTED' ? '<div class="media-actions"><button type="button" class="button button-primary" data-change-decision="' + item.id +
      '" data-approved="true">Aprobar</button><button type="button" class="button button-quiet" data-change-decision="' + item.id +
      '" data-approved="false">Rechazar</button></div>' : '') + '</article>';
}
async function loadChanges() {
  const version = ++changesVersion, companyId = state.companyId;
  $('#changeContent').textContent = 'Cargando solicitudes…';
  try {
    const items = await api('/api/v1/companies/' + companyId + '/change-requests', {company:false});
    if (version !== changesVersion || companyId !== state.companyId) return;
    $('#changeContent').innerHTML = items.length ? items.map(item => changeCard(item)).join('') : '<p class="form-hint">Todavía no hay solicitudes.</p>';
  } catch (error) {
    if (version === changesVersion) $('#changeContent').textContent = error.message;
  }
}
async function loadPlatformChanges(companies, request) {
  $('#platformChanges').textContent = 'Consultando solicitudes…';
  $('#platformPending').textContent = '—';
  platformTickets = [];
  const results = await Promise.allSettled(companies.map(async company => ({
    company, items:await api('/api/v1/companies/' + company.id + '/change-requests', {company:false})
  })));
  if (request !== platformRequest) return;
  platformTickets = results.flatMap(result => result.status === 'fulfilled' ?
    result.value.items.map(item => ({item, company:result.value.company})) : [])
    .sort((a,b) => new Date(b.item.createdAt) - new Date(a.item.createdAt));
  const failed = results.some(result => result.status === 'rejected');
  $('#platformPending').textContent = platformTickets.filter(({item}) => ['REQUESTED','IN_REVIEW','QUOTED'].includes(item.status)).length + (failed ? ' *' : '');
  renderPlatformTickets(failed);
}
let platformTicketsPartial = false;
function renderPlatformTickets(partial = platformTicketsPartial) {
  platformTicketsPartial = partial;
  const query = $('#platformTicketSearch').value.trim().toLowerCase(), status = $('#platformTicketFilter').value;
  const category = $('#platformTicketCategory').value;
  $('#ticketBreakdown').innerHTML = Object.entries(ticketCategories).map(([key, label]) =>
    '<span class="commercial-chip">' + escapeHtml(label) + ' · ' +
    platformTickets.filter(({item}) => item.category === key).length + '</span>').join('');
  const rows = platformTickets.filter(({item, company}) =>
    (!status || item.status === status) && (!category || item.category === category) &&
    (item.title + ' ' + company.name + ' ' + item.description).toLowerCase().includes(query));
  $('#platformChanges').innerHTML = (rows.map(({item, company}) => changeCard(item, company.name)).join('') ||
    '<p class="form-hint">No hay tickets para mostrar.</p>') +
    (partial ? '<p class="form-hint">No se pudieron consultar algunas empresas.</p>' : '');
}
$('#platformTicketSearch').addEventListener('input', () => renderPlatformTickets());
$('#platformTicketCategory').addEventListener('change', () => renderPlatformTickets());
$('#platformTicketFilter').addEventListener('change', () => renderPlatformTickets());
async function openCompanyOverview(id) {
  const row = platformRows.get(id);
  if (!row?.overview) return;
  const {company, overview} = row, sub = overview.subscription;
  const plan = overview.plans.find(item => item.code === sub?.planCode);
  const last = overview.payments;
  const labels = {...subscriptionLabels, DUE:'Por vencer', OVERDUE:'Vencida', NONE:'Sin configurar', ERROR:'No disponible'};
  $('#companyOverviewTitle').textContent = company.name;
  $('#companyOverviewManage').dataset.companyId = id;
  $('#companyOverviewContent').innerHTML =
    '<section class="handover-entry"><h3>Actividad</h3><p>' + overview.vehicleCount + ' vehículos activos · ' +
    overview.reservationCount + ' reservas registradas</p></section>' +
    '<section class="handover-entry"><h3>Suscripción</h3><p>' + escapeHtml(labels[platformRowStatus(row)] || '—') +
    ' · ' + escapeHtml(plan?.name || 'Sin plan') + (sub ? ' · ' + money(sub.monthlyAmount,'DOP') + ' al mes' : '') +
    '</p><p>' + (sub ? 'Vigente hasta ' + formatDate(sub.paidThrough + 'T12:00:00') : 'Sin vigencia configurada') + '</p></section>' +
    '<section class="handover-entry"><h3>Historial de pagos</h3>' + (last.length ? last.map(payment =>
      '<p>' + formatDate(payment.paidOn + 'T12:00:00') + ' · ' + money(payment.amount,'DOP') +
      ' · cubre hasta ' + formatDate(payment.coversThrough + 'T12:00:00') + '</p>').join('') : '<p>Sin pagos registrados.</p>') +
    '</section><section class="handover-entry"><h3>Tickets</h3><div id="companyOverviewTickets">Consultando…</div></section>';
  openDialog('#companyOverviewDialog');
  try {
    const items = await api('/api/v1/companies/' + id + '/change-requests', {company:false});
    if (!$('#companyOverviewDialog').open || $('#companyOverviewManage').dataset.companyId !== id) return;
    $('#companyOverviewTickets').innerHTML = items.length ? items.map(item => changeCard(item, company.name)).join('') : '<p>Sin tickets registrados.</p>';
  } catch (error) {
    if ($('#companyOverviewDialog').open && $('#companyOverviewManage').dataset.companyId === id)
      $('#companyOverviewTickets').textContent = error.message;
  }
}
$('#companyOverviewManage').addEventListener('click', () => {
  const id = $('#companyOverviewManage').dataset.companyId;
  closeDialog('#companyOverviewDialog'); openSubscription(id);
});
$('#newChange').addEventListener('click', () => {
  $('#changeForm').reset(); setFormError('#changeError'); openDialog('#changeDialog');
});
$('#changeForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type="submit"]');
  button.disabled = true; setFormError('#changeError');
  try {
    await api('/api/v1/companies/' + state.companyId + '/change-requests', {method:'POST', company:false, body:{
      category:form.elements.category.value, title:form.elements.title.value.trim(), description:form.elements.description.value.trim()
    }});
    closeDialog('#changeDialog'); showToast('Ticket enviado.'); await loadChanges();
  } catch (error) { setFormError('#changeError', error.message); }
  finally { button.disabled = false; }
});
$('#changeContent').addEventListener('click', event => {
  const button = event.target.closest('[data-change-decision]');
  if (!button) return;
  const form = $('#decisionForm'); form.reset();
  form.dataset.id = button.dataset.changeDecision; form.dataset.approved = button.dataset.approved;
  $('#decisionTitle').textContent = button.dataset.approved === 'true' ? 'Aprobar cotización' : 'Rechazar cotización';
  $('#decisionSummary').textContent = 'Confirma tu decisión sobre las condiciones mostradas en la solicitud.';
  setFormError('#decisionError'); openDialog('#decisionDialog');
});
$('#decisionForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type="submit"]');
  button.disabled = true; setFormError('#decisionError');
  try {
    await api('/api/v1/companies/' + state.companyId + '/change-requests/' + form.dataset.id + '/decision', {
      method:'POST', company:false, body:{approved:form.dataset.approved === 'true', note:form.elements.note.value.trim() || null}
    });
    closeDialog('#decisionDialog'); showToast('Decisión guardada.'); await loadChanges();
  } catch (error) { setFormError('#decisionError', error.message); }
  finally { button.disabled = false; }
});
function openSubscription(id) {
  const row = platformRows.get(id);
  if (!row?.overview) return;
  const {company, overview} = row, sub = overview.subscription;
  const form = $('#subscriptionForm'), payment = $('#subscriptionPaymentForm');
  form.reset(); payment.reset();
  form.dataset.companyId = id;
  payment.dataset.companyId = id;
  $('#subscriptionTitle').textContent = company.name;
  form.elements.planCode.innerHTML = overview.plans.map(plan =>
    '<option value="' + escapeHtml(plan.code) + '">' + escapeHtml(plan.name) + ' · hasta ' + plan.suggestedVehicles + ' vehículos</option>').join('');
  if (sub) form.elements.planCode.value = sub.planCode;
  form.elements.monthlyAmount.value = sub?.monthlyAmount ?? overview.plans[0]?.monthlyAmount ?? '';
  form.elements.status.value = sub?.status || 'TRIAL';
  const next = new Date(); next.setDate(next.getDate() + 30);
  form.elements.paidThrough.value = sub?.paidThrough || localDate(next);
  payment.elements.amount.value = sub?.monthlyAmount || '';
  payment.elements.paidOn.value = localDate(new Date());
  payment.dataset.paidThrough = sub?.paidThrough || '';
  suggestSubscriptionCoverage(payment);
  $('#subscriptionPayments').classList.toggle('hidden', !sub);
  payment.classList.toggle('hidden', !sub || ['PAUSED','CANCELLED'].includes(sub.status));
  $('#subscriptionHistory').innerHTML = overview.payments.length ? overview.payments.map(item =>
    '<div class="handover-entry"><strong>' + money(item.amount,'DOP') + '</strong><p>' +
    formatDate(item.paidOn + 'T12:00:00') + ' · cubre hasta ' + formatDate(item.coversThrough + 'T12:00:00') +
    ' · ' + escapeHtml(methodLabels[item.method] || item.method) + (item.note ? ' · ' + escapeHtml(item.note) : '') + '</p></div>').join('')
    : '<p class="form-hint">Todavía no hay pagos registrados.</p>';
  setFormError('#subscriptionError'); setFormError('#subscriptionPaymentError');
  openDialog('#subscriptionDialog');
}
function suggestSubscriptionCoverage(form) {
  const paidOn = form.elements.paidOn.value;
  if (!paidOn) return;
  const base = form.dataset.paidThrough > paidOn ? form.dataset.paidThrough : paidOn;
  const [year, month, day] = base.split('-').map(Number);
  const lastDay = new Date(year, month + 1, 0).getDate();
  form.elements.coversThrough.value = localDate(new Date(year, month, Math.min(day, lastDay), 12));
}
$('#subscriptionPaymentForm').elements.paidOn.addEventListener('change', event => suggestSubscriptionCoverage(event.target.form));
$('#platformContent').addEventListener('click', event => {
  const overview = event.target.closest('[data-company-overview]');
  if (overview) { openCompanyOverview(overview.dataset.companyOverview); return; }
  const button = event.target.closest('[data-subscription]');
  if (button) openSubscription(button.dataset.subscription);
});
$('#subscriptionForm').elements.planCode.addEventListener('change', event => {
  const row = platformRows.get($('#subscriptionForm').dataset.companyId);
  const plan = row?.overview.plans.find(item => item.code === event.target.value);
  if (plan) $('#subscriptionForm').elements.monthlyAmount.value = plan.monthlyAmount;
});
$('#subscriptionForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type="submit"]');
  button.disabled = true; setFormError('#subscriptionError');
  try {
    await api('/api/v1/companies/' + form.dataset.companyId + '/subscription', {method:'PUT', company:false, body:{
      planCode:form.elements.planCode.value, monthlyAmount:Number(form.elements.monthlyAmount.value),
      status:form.elements.status.value, paidThrough:form.elements.paidThrough.value
    }});
    closeDialog('#subscriptionDialog'); showToast('Suscripción guardada.'); await loadPlatform();
  } catch (error) { setFormError('#subscriptionError', error.message); }
  finally { button.disabled = false; }
});
$('#subscriptionPaymentForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type="submit"]');
  button.disabled = true; setFormError('#subscriptionPaymentError');
  try {
    await api('/api/v1/companies/' + form.dataset.companyId + '/subscription/payments', {method:'POST', company:false, body:{
      amount:Number(form.elements.amount.value), paidOn:form.elements.paidOn.value,
      coversThrough:form.elements.coversThrough.value, method:form.elements.method.value, note:form.elements.note.value.trim() || null
    }});
    closeDialog('#subscriptionDialog'); showToast('Pago de suscripción registrado.'); await loadPlatform();
  } catch (error) { setFormError('#subscriptionPaymentError', error.message); }
  finally { button.disabled = false; }
});
function openVehicle(vehicle = null) {
  if (!['OWNER','ADMIN'].includes(state.role)) return;
  const form=$('#vehicleForm'); form.reset(); setFormError('#vehicleFormError');
  $('#vehicleDialogTitle').textContent=vehicle ? 'Editar vehículo' : 'Agregar vehículo';
  form.elements.id.value=vehicle?.id || '';
  if (vehicle) for (const key of ['brand','model','year','licensePlate','vin','color','mileage','mileageUnit','transmission','fuelType','dailyRate','currency']) form.elements[key].value=vehicle[key] ?? '';
  openDialog('#vehicleDialog');
}
function openCustomer(customer = null) {
  const form=$('#customerForm'); form.reset(); setFormError('#customerFormError');
  $('#customerDialogTitle').textContent=customer ? 'Editar cliente' : 'Registrar cliente';
  form.elements.id.value=customer?.id || '';
  if (customer) for (const key of ['fullName','email','phone','driverLicenseNumber','driverLicenseCountry','driverLicenseExpiresOn']) form.elements[key].value=customer[key] || '';
  openDialog('#customerDialog');
}
function toDateTimeLocal(date) { const local=new Date(date.getTime()-date.getTimezoneOffset()*60000); return local.toISOString().slice(0,16); }
function openReservation() {
  const customers=state.customers.filter(item=>item.status==='ACTIVE'); const vehicles=state.vehicles.filter(item=>item.operationalStatus==='ACTIVE');
  if (!vehicles.length) { showToast('No hay vehículos activos disponibles.',true); showView('vehicles'); return; }
  const form=$('#reservationForm'); form.reset(); setFormError('#reservationFormError');
  populateReservationCustomers(customers);
  form.elements.vehicleId.innerHTML=vehicles.map(item=>`<option value="${escapeHtml(item.id)}">${escapeHtml(item.brand)} ${escapeHtml(item.model)} · ${escapeHtml(item.licensePlate)} · ${money(item.dailyRate,item.currency)}/día</option>`).join('');
  const start=new Date(); start.setDate(start.getDate()+1); start.setHours(10,0,0,0);
  form.elements.startsAt.value=toDateTimeLocal(start);
  form.elements.endsAt.value=toDateTimeLocal(new Date(start.getTime() + 86400000));
  updateReservationPreview();
  openDialog('#reservationDialog');
}
function reservationPeriod() {
  const form = $('#reservationForm'), start = new Date(form.elements.startsAt.value), end = new Date(form.elements.endsAt.value);
  if (!(end > start)) return null;
  return {start, end, days:Math.max(1, Math.ceil((end - start) / 86400000))};
}
function updateReservationPreview() {
  const form = $('#reservationForm'), period = reservationPeriod();
  const vehicle = state.vehicles.find(item => item.id === form.elements.vehicleId.value);
  if (!period || !vehicle) {
    $('#reservationPreview').innerHTML = '';
    $('#reservationReturnPreview').textContent = 'Selecciona el vehículo y un periodo válido.';
    return;
  }
  const total = Math.round(Number(vehicle.dailyRate) * 100) * period.days / 100;
  $('#reservationPreview').innerHTML = [['Total de renta', total], ['Saldo pendiente', total]].map(([label, amount]) =>
    '<div><small>' + label + '</small><strong>' + money(amount, vehicle.currency) + '</strong></div>').join('');
  $('#reservationReturnPreview').textContent = period.days + (period.days === 1 ? ' día de renta' : ' días de renta');
}
$('#reservationForm').addEventListener('input', updateReservationPreview);
$('#reservationForm').addEventListener('change', updateReservationPreview);
function populateReservationCustomers(customers, selectedId = '') {
  const select = $('#reservationForm').elements.customerId;
  select.innerHTML = '<option value="">Selecciona un cliente</option>' + customers.map(item =>
    '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.fullName) + '</option>').join('');
  if (selectedId) select.value = selectedId;
}
$('#createReservationCustomer').addEventListener('click', () => openCustomer());

let handoverFiles = [];
function renderHandoverSelection() {
  $('#handoverSelected').innerHTML = handoverFiles.map((file, index) =>
    '<div class="media-row"><span>' + escapeHtml(file.name) + '</span><button type="button" class="text-button" data-remove-selection="' + index + '">Quitar</button></div>').join('');
}
function updateHandoverEvidence() {
  const returning = $('#handoverForm').dataset.kind === 'return';
  $('#handoverEvidenceFields').classList.toggle('hidden', returning && !$('#returnDifference').checked);
}
$('#returnDifference').addEventListener('change', () => {
  if (!$('#returnDifference').checked) { handoverFiles = []; renderHandoverSelection(); }
  updateHandoverEvidence();
});
[['#handoverChoose','#handoverFiles'],['#handoverCamera','#handoverPhoto'],['#handoverVideo','#handoverVideoFile']].forEach(([button, input]) => {
  $(button).addEventListener('click', () => $(input).click());
  $(input).addEventListener('change', event => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.some(file => file.size > 25 * 1024 * 1024)) {
      setFormError('#handoverError', 'Cada archivo debe pesar hasta 25 MB.'); return;
    }
    setFormError('#handoverError');
    handoverFiles.push(...files);
    renderHandoverSelection();
  });
});
$('#handoverSelected').addEventListener('click', event => {
  const remove = event.target.closest('[data-remove-selection]');
  if (remove) { handoverFiles.splice(Number(remove.dataset.removeSelection), 1); renderHandoverSelection(); }
});

function openHandover(id, kind) {
  const reservation = state.reservations.find(item => item.id === id);
  if (!reservation) return;
  const vehicle = state.vehicles.find(item => item.id === reservation.vehicleId);
  const form = $('#handoverForm');
  form.reset();
  form.dataset.id = id;
  form.dataset.kind = kind;
  delete form.dataset.savedId;
  $$('input, textarea, button', form).forEach(element => { element.disabled = false; });
  handoverFiles = [];
  renderHandoverSelection();
  $('#returnDifference').checked = false;
  const returning = kind === 'return';
  $('#returnDifferenceLabel').classList.toggle('hidden', !returning);
  $('#handoverEvidenceTitle').textContent = returning ? 'Evidencia de daños o diferencias' : 'Fotos de entrega';
  $('#handoverEvidenceHint').textContent = returning ? 'Añade fotos o videos de las diferencias encontradas.' : 'Selecciona fotos o videos antes de registrar la entrega. Hasta 25 MB por archivo.';
  updateHandoverEvidence();
  $('#handoverTitle').textContent = returning ? 'Devolver vehículo' : 'Entregar vehículo';
  $('#handoverSubmit').textContent = returning ? 'Registrar devolución' : 'Registrar entrega';
  $('#handoverDescription').textContent = (vehicle ? vehicle.brand + ' ' + vehicle.model + ' · ' + vehicle.licensePlate : 'Vehículo') +
    ' · ' + (vehicle?.mileageUnit === 'KM' ? 'kilómetros' : 'millas');
  form.elements.mileage.value = returning ? reservation.pickupMileage : vehicle?.mileage ?? '';
  form.elements.mileage.min = returning ? (reservation.pickupMileage ?? 0) : (vehicle?.mileage ?? 0);
  form.elements.fuelPercent.value = returning ? reservation.pickupFuelPercent : '';
  setFormError('#handoverError');
  openDialog('#handoverDialog');
}

let mediaViewVersion = 0;
const mediaPreviewUrls = new Map();
function clearMediaPreviews() {
  mediaViewVersion++;
  mediaPreviewUrls.forEach(url => URL.revokeObjectURL(url));
  mediaPreviewUrls.clear();
}
$('#handoverHistoryDialog').addEventListener('close', clearMediaPreviews);

function openHandoverHistory(id) {
  const reservation = state.reservations.find(item => item.id === id);
  if (!reservation) return;
  const vehicle = state.vehicles.find(item => item.id === reservation.vehicleId);
  const unit = vehicle?.mileageUnit === 'KM' ? 'km' : 'mi';
  const entry = (title, date, mileage, fuel, notes) => date
    ? '<section class="handover-entry"><h3>' + title + '</h3><p>' + formatDateTime(date) +
      ' · ' + escapeHtml(mileage) + ' ' + unit + ' · Combustible ' + escapeHtml(fuel) + '%</p><p>' +
      escapeHtml(notes || 'Sin observaciones') + '</p></section>' : '';
  $('#handoverHistory').innerHTML = entry('Entrega', reservation.pickedUpAt, reservation.pickupMileage,
    reservation.pickupFuelPercent, reservation.pickupNotes) +
    entry('Devolución', reservation.returnedAt, reservation.returnMileage, reservation.returnFuelPercent, reservation.returnNotes);
  openDialog('#handoverHistoryDialog');
  loadHandoverMedia(reservation);
}

function mediaSection(kind, items) {
  const title = kind === 'PICKUP' ? 'Fotos y videos de entrega' : 'Evidencia de daños o diferencias en devolución';
  const rows = items.filter(item => item.kind === kind).map(item =>
    '<div class="media-row"><span>' + escapeHtml(item.fileName) + ' · ' +
    (item.fileSize / 1048576).toFixed(1) + ' MB</span><div>' +
    '<button type="button" class="text-button" data-media-view="' + item.id + '">Ver</button>' +
    (['OWNER','ADMIN'].includes(state.role) ? '<button type="button" class="text-button" data-media-delete="' + item.id + '">Eliminar</button>' : '') +
    '</div><div class="media-preview" id="media-' + item.id + '"></div></div>').join('');
  return '<section class="handover-entry media-section"><h3>' + title + '</h3>' +
    (rows || '<p class="form-hint">Todavía no hay archivos.</p>') +
    '<div class="media-actions"><button type="button" class="button button-quiet" data-media-pick="' + kind + '">Elegir archivos</button>' +
    '<button type="button" class="button button-quiet" data-media-camera="' + kind + '">Tomar foto</button>' +
    '<button type="button" class="button button-quiet" data-media-video="' + kind + '">Grabar video</button></div>' +
    '<input class="hidden" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" data-media-input="' + kind + '">' +
    '<input class="hidden" type="file" accept="image/*" capture="environment" data-media-photo-input="' + kind + '">' +
    '<input class="hidden" type="file" accept="video/*" capture="environment" data-media-video-input="' + kind + '">' +
    '</section>';
}

async function loadHandoverMedia(reservation) {
  clearMediaPreviews();
  const version = mediaViewVersion, container = $('#handoverMedia');
  container.dataset.reservation = reservation.id;
  container.innerHTML = '<p class="form-hint">Cargando archivos…</p>';
  try {
    const items = await api('/api/v1/reservations/' + reservation.id + '/media');
    if (version !== mediaViewVersion) return;
    container.innerHTML = mediaSection('PICKUP', items) +
      (reservation.returnedAt ? (items.some(item => item.kind === 'RETURN') ? mediaSection('RETURN', items) :
        '<button type="button" class="button button-quiet" data-show-return-evidence>Agregar evidencia de daños o diferencias</button>') : '') +
      '<p class="form-hint">JPG, PNG, WebP, MP4, MOV o WebM. Hasta 25 MB por archivo.</p>';
  } catch (error) {
    if (version === mediaViewVersion) container.textContent = error.message;
  }
}

$('#handoverMedia').addEventListener('click', async event => {
  const container = $('#handoverMedia'), reservationId = container.dataset.reservation;
  const returnEvidence = event.target.closest('[data-show-return-evidence]');
  if (returnEvidence) {
    if (confirm('¿Se detectaron daños o diferencias respecto a la entrega?')) {
      returnEvidence.outerHTML = mediaSection('RETURN', []);
    }
    return;
  }
  const pick = event.target.closest('[data-media-pick], [data-media-camera], [data-media-video]');
  if (pick) {
    const key = pick.dataset.mediaPick ? 'media-input' : pick.dataset.mediaCamera ? 'media-photo-input' : 'media-video-input';
    const kind = pick.dataset.mediaPick || pick.dataset.mediaCamera || pick.dataset.mediaVideo;
    container.querySelector('[data-' + key + '="' + kind + '"]').click();
    return;
  }
  const remove = event.target.closest('[data-media-delete]');
  if (remove) {
    if (!confirm('¿Eliminar este archivo del historial?')) return;
    try {
      await api('/api/v1/reservations/' + reservationId + '/media/' + remove.dataset.mediaDelete, {method:'DELETE'});
      showToast('Archivo eliminado.');
      renderReservations();
      const reservation = state.reservations.find(item => item.id === reservationId);
      if (reservation && container.dataset.reservation === reservationId) await loadHandoverMedia(reservation);
    } catch (error) { showToast(error.message); }
    return;
  }
  const view = event.target.closest('[data-media-view]');
  if (!view) return;
  const id = view.dataset.mediaView, target = $('#media-' + id), version = mediaViewVersion;
  if (mediaPreviewUrls.has(id)) { target.replaceChildren(); URL.revokeObjectURL(mediaPreviewUrls.get(id)); mediaPreviewUrls.delete(id); return; }
  view.disabled = true;
  try {
    const response = await fetch('/api/v1/reservations/' + reservationId + '/media/' + id, {
      headers:{Authorization:'Bearer ' + state.token, 'X-Company-Id':state.companyId}
    });
    if (!response.ok) throw new Error('No se pudo abrir el archivo.');
    const blob = await response.blob();
    if (version !== mediaViewVersion) return;
    const url = URL.createObjectURL(blob);
    mediaPreviewUrls.set(id, url);
    const element = document.createElement(blob.type.startsWith('video/') ? 'video' : 'img');
    element.src = url;
    if (element.tagName === 'VIDEO') element.controls = true;
    else element.alt = 'Evidencia del vehículo';
    target.replaceChildren(element);
  } catch (error) { showToast(error.message); }
  finally { view.disabled = false; }
});

$('#handoverMedia').addEventListener('change', async event => {
  const input = event.target, kind = input.dataset.mediaInput || input.dataset.mediaPhotoInput || input.dataset.mediaVideoInput;
  if (!kind || !input.files.length) return;
  const container = $('#handoverMedia'), reservationId = container.dataset.reservation;
  const files = [...input.files];
  $$('button, input', container).forEach(element => { element.disabled = true; });
  let saved = 0;
  try {
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) throw new Error('Cada archivo debe pesar hasta 25 MB.');
      const body = new FormData();
      body.append('file', file);
      await api('/api/v1/reservations/' + reservationId + '/media?kind=' + kind, {method:'POST', body});
      saved++;
    }
    showToast(saved + ' archivo(s) guardado(s).');
  } catch (error) { showToast((saved ? saved + ' guardado(s). ' : '') + error.message); }
  finally {
    if (saved) renderReservations();
    const reservation = state.reservations.find(item => item.id === reservationId);
    if (reservation && container.dataset.reservation === reservationId && $('#handoverHistoryDialog').open) await loadHandoverMedia(reservation);
  }
});

const paymentLabels = {PAYMENT:'Pago', BOOKING_DEPOSIT:'Abono de reserva', PAYMENT_REFUND:'Reembolso',
  DEPOSIT:'Depósito de garantía', DEPOSIT_REFUND:'Devolución de garantía'};
const methodLabels = {CASH:'Efectivo', CARD:'Tarjeta', TRANSFER:'Transferencia', OTHER:'Otro'};
const planLabels = {WITH_DEPOSIT:'Reserva con depósito', PAY_ON_PICKUP:'Reserva rápida · paga al recibir',
  PAY_IN_FULL:'Reserva rápida · pago completo'};
let currentPaymentSummary = null;
function updatePlanFields() {
  const form = $('#paymentPlanForm'), deposit = form.elements.choice.value === 'DEPOSIT';
  const payLater = !deposit && form.elements.quick.value === 'PAY_ON_PICKUP';
  $('#quickPaymentChoice').classList.toggle('hidden', deposit);
  $('#bookingDepositField').classList.toggle('hidden', !deposit);
  $('#planMethodField').classList.toggle('hidden', payLater);
  form.elements.depositAmount.disabled = !deposit;
  form.elements.depositAmount.required = deposit;
  form.elements.method.disabled = payLater;
  $('#paymentPlanSubmit').textContent = deposit ? 'Registrar abono recibido' :
    payLater ? 'Guardar pago al recibir' : 'Registrar pago completo recibido';
  $('#paymentPlanHint').textContent = deposit ? 'El abono recibido se descuenta del total de la renta.' :
    payLater ? 'No se registra ningún cobro ahora.' : 'Confirma únicamente cuando hayas recibido el importe completo.';
}
function renderPaymentPlan(summary) {
  const form = $('#paymentPlanForm');
  $('#paymentPlanSection').classList.toggle('hidden', !summary.plan && !summary.canChoosePlan);
  $('#paymentPlanLabel').textContent = summary.plan ? planLabels[summary.plan] : 'Elige cómo se pagará esta renta.';
  form.classList.toggle('hidden', !summary.canChoosePlan);
  form.reset();
  if (summary.plan === 'PAY_ON_PICKUP') {
    form.elements.choice.value = 'QUICK';
    form.elements.quick.value = 'PAY_ON_PICKUP';
  }
  form.elements.depositAmount.max = String(summary.balance);
  setFormError('#paymentPlanError');
  updatePlanFields();
}
$('#paymentPlanForm').addEventListener('change', updatePlanFields);
$('#paymentPlanForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = $('#paymentPlanSubmit');
  const deposit = form.elements.choice.value === 'DEPOSIT';
  const plan = deposit ? 'WITH_DEPOSIT' : form.elements.quick.value;
  button.disabled = true;
  setFormError('#paymentPlanError');
  try {
    const summary = await api('/api/v1/reservations/' + $('#paymentForm').dataset.id + '/payments/plan', {
      method:'POST', body:{plan, depositAmount:deposit ? Number(form.elements.depositAmount.value) : null,
        method:plan === 'PAY_ON_PICKUP' ? null : form.elements.method.value}
    });
    renderPaymentSummary(summary);
    showToast('Modalidad de reserva guardada.');
    await loadWorkspace();
  } catch (error) { setFormError('#paymentPlanError', error.message); }
  finally { button.disabled = false; }
});
function renderPaymentSummary(summary) {
  currentPaymentSummary = summary;
  renderPaymentPlan(summary);
  $('#paymentSummary').innerHTML = [
    ['Total', summary.totalAmount], ['Pagado', summary.paidAmount],
    ['Saldo pendiente', summary.balance], ['Depósito retenido', summary.depositHeld]
  ].map(([label, value]) => '<div><small>' + label + '</small><strong>' + money(value, summary.currency) + '</strong></div>').join('');
  $('#paymentHistory').innerHTML = summary.entries.length ? '<h3>Movimientos</h3>' + summary.entries.map(entry =>
    '<section class="handover-entry"><strong>' + escapeHtml(paymentLabels[entry.type]) + ' · ' + money(entry.amount, summary.currency) +
    '</strong><p>' + formatDateTime(entry.createdAt) + ' · ' + escapeHtml(methodLabels[entry.method]) +
    (entry.note ? ' · ' + escapeHtml(entry.note) : '') + '</p><button class="text-button" type="button" data-receipt="' +
    escapeHtml(entry.id) + '">Imprimir comprobante</button></section>').join('') : '<p class="form-hint">Todavía no hay movimientos.</p>';
}
function printReceipt(id) {
  const entry = currentPaymentSummary?.entries.find(item => item.id === id);
  const reservation = state.reservations.find(item => item.id === $('#paymentForm').dataset.id);
  if (!entry || !reservation) return;
  const customer = state.customers.find(item => item.id === reservation.customerId);
  const vehicle = state.vehicles.find(item => item.id === reservation.vehicleId);
  const company = state.companies.find(item => item.id === state.companyId);
  $('#printReceipt').innerHTML = '<h1>Comprobante de movimiento</h1><h2>' + escapeHtml(company?.name || 'Rental') +
    '</h2><p>Referencia: ' + escapeHtml(entry.id) + '</p><p>Fecha: ' + formatDateTime(entry.createdAt) +
    '</p><p>Cliente: ' + escapeHtml(customer?.fullName || 'Cliente') + '</p><p>Vehículo: ' +
    escapeHtml(vehicle ? vehicle.brand + ' ' + vehicle.model + ' · ' + vehicle.licensePlate : 'Vehículo') +
    '</p><p>Movimiento: ' + escapeHtml(paymentLabels[entry.type]) + '</p><p>Método: ' +
    escapeHtml(methodLabels[entry.method]) + '</p><h2>' + money(entry.amount, currentPaymentSummary.currency) +
    '</h2><p>' + escapeHtml(entry.note || '') + '</p><p>Comprobante interno de registro.</p>';
  closeDialog('#paymentDialog');
  window.print();
}
let reportRequest = 0;
function localDate(date) {
  return date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
}
async function loadReport() {
  const from = $('#reportFrom'), until = $('#reportUntil');
  if (!from.value || !until.value) {
    const today = new Date();
    from.value = localDate(new Date(today.getFullYear(), today.getMonth(), 1));
    until.value = localDate(today);
  }
  const start = new Date(from.value + 'T00:00:00'), end = new Date(until.value + 'T00:00:00');
  end.setDate(end.getDate()+1);
  if (!(end > start) || (end-start) > 367*86400000) {
    $('#reportContent').textContent = 'Selecciona un periodo válido de hasta un año.';
    return;
  }
  const request = ++reportRequest;
  $('#reportContent').textContent = 'Consultando…';
  try {
    const params = new URLSearchParams({from:start.toISOString(), until:end.toISOString()});
    const report = await api('/api/v1/reports/operations?' + params);
    if (request !== reportRequest) return;
    $('#reportContent').innerHTML = report.currencies.length ?
      '<table class="data-table"><thead><tr><th>Moneda</th><th>Reservas</th><th>Canceladas</th><th>Completadas</th><th>Reservado</th><th>Pagos netos</th><th>Depósitos netos</th></tr></thead><tbody>' +
      report.currencies.map(row => '<tr><td>' + escapeHtml(row.currency) + '</td><td>' + row.reservations +
        '</td><td>' + row.cancelled + '</td><td>' + row.completed + '</td><td>' + money(row.bookedAmount,row.currency) +
        '</td><td>' + money(row.netPayments,row.currency) + '</td><td>' + money(row.netDeposits,row.currency) + '</td></tr>').join('') +
      '</tbody></table>' : '<p class="form-hint">No hay datos para este periodo.</p>';
  } catch (error) { if (request === reportRequest) $('#reportContent').textContent = error.message; }
}
$('#reportForm').addEventListener('submit', event => { event.preventDefault(); loadReport(); });
window.addEventListener('afterprint', () => { $('#printReceipt').innerHTML = ''; });
async function openPayments(id) {
  const reservation = state.reservations.find(item => item.id === id);
  if (!reservation) return;
  try {
    const summary = await api('/api/v1/reservations/' + id + '/payments');
    const form = $('#paymentForm');
    form.reset();
    form.dataset.id = id;
    form.classList.toggle('hidden', reservation.status === 'CANCELLED');
    setFormError('#paymentError');
    renderPaymentSummary(summary);
    openDialog('#paymentDialog');
  } catch (error) { showToast(error.message, true); }
}
$('#paymentForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type="submit"]');
  button.disabled = true;
  setFormError('#paymentError');
  try {
    const summary = await api('/api/v1/reservations/' + form.dataset.id + '/payments', {method:'POST', body:{
      type: form.elements.type.value, method: form.elements.method.value,
      amount: Number(form.elements.amount.value), note: form.elements.note.value.trim() || null
    }});
    form.reset();
    renderPaymentSummary(summary);
    showToast('Movimiento registrado.');
    await loadWorkspace();
  } catch (error) { setFormError('#paymentError', error.message); }
  finally { button.disabled = false; }
});

$('#handoverForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('[type="submit"]');
  const kind = form.dataset.kind;
  button.disabled = true;
  $$('#handoverEvidence button, #handoverEvidence input').forEach(element => { element.disabled = true; });
  setFormError('#handoverError');
  try {
    if (!form.dataset.savedId) {
      const updated = await api('/api/v1/reservations/' + form.dataset.id + '/' + kind, {method:'POST', body:{
        mileage: Number(form.elements.mileage.value), fuelPercent: Number(form.elements.fuelPercent.value),
        notes: form.elements.notes.value.trim() || null
      }});
      form.dataset.savedId = updated.id;
      $$('[name="mileage"], [name="fuelPercent"], [name="notes"], #returnDifference', form).forEach(field => { field.disabled = true; });
    }
    while (handoverFiles.length) {
      button.textContent = 'Guardando archivos…';
      const body = new FormData();
      body.append('file', handoverFiles[0]);
      await api('/api/v1/reservations/' + form.dataset.savedId + '/media?kind=' + (kind === 'return' ? 'RETURN' : 'PICKUP'), {method:'POST', body});
      handoverFiles.shift();
      renderHandoverSelection();
    }
    const savedId = form.dataset.savedId;
    closeDialog('#handoverDialog');
    showToast(kind === 'return' ? 'Devolución registrada.' : 'Entrega registrada.');
    await loadWorkspace();
    if (state.reservations.some(item => item.id === savedId)) openHandoverHistory(savedId);
  } catch (error) {
    if (form.dataset.savedId) {
      button.textContent = 'Reintentar archivos';
      setFormError('#handoverError', 'La operación ya se registró. Quedan archivos por guardar. ' + error.message);
      await loadWorkspace();
    } else setFormError('#handoverError', error.message);
  } finally {
    button.disabled = false;
    $$('#handoverEvidence button, #handoverEvidence input').forEach(element => { element.disabled = !!form.dataset.savedId && element.id === 'returnDifference'; });
  }
});

$('#authSwitch').addEventListener('click',()=>setAuthMode(state.authMode==='login'?'register':'login'));
$('#loginForm').addEventListener('submit',async event=>{
  event.preventDefault(); const form=event.currentTarget; const values=Object.fromEntries(new FormData(form));
  const button=form.querySelector('[type="submit"]'); button.disabled=true; button.textContent='Ingresando…'; setFormError('#authError');
  try { const response=await api('/api/v1/auth/login',{method:'POST',body:values,auth:false,company:false}); await enterApp(response,values.email); }
  catch(error) { setFormError('#authError',error.message); }
  finally { button.disabled=false; button.innerHTML='Iniciar sesión <span aria-hidden="true">→</span>'; }
});
$('#registerForm').addEventListener('submit',async event=>{
  event.preventDefault(); const form=event.currentTarget; const values=Object.fromEntries(new FormData(form)); values.country=values.country.trim().toUpperCase();
  const button=form.querySelector('[type="submit"]'); button.disabled=true; button.textContent='Creando cuenta…'; setFormError('#authError');
  try { const response=await api('/api/v1/auth/register',{method:'POST',body:values,auth:false,company:false}); await enterApp(response,values.email); }
  catch(error) { setFormError('#authError',error.message); }
  finally { button.disabled=false; button.innerHTML='Crear cuenta <span aria-hidden="true">→</span>'; }
});

$$('.nav-item[data-view]').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
$$('[data-view-link]').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.viewLink)));
document.body.addEventListener('click',async event=>{
  const receipt=event.target.closest('[data-receipt]'); if(receipt){printReceipt(receipt.dataset.receipt);return;}
  const payments=event.target.closest('[data-payments]'); if(payments){await openPayments(payments.dataset.payments);return;}
  const handover=event.target.closest('[data-handover]'); if(handover){openHandover(handover.dataset.id,handover.dataset.handover);return;}
  const history=event.target.closest('[data-handover-history]'); if(history){openHandoverHistory(history.dataset.handoverHistory);return;}
  const action=event.target.closest('[data-action]');
  if (action) { const value=action.dataset.action; if(value==='new-vehicle') openVehicle(); if(value==='new-customer') openCustomer(); if(value==='new-reservation') openReservation(); return; }
  const close=event.target.closest('[data-close]'); if(close){closeDialog(`#${close.dataset.close}`);return;}
  const editVehicle=event.target.closest('[data-edit-vehicle]'); if(editVehicle){openVehicle(state.vehicles.find(item=>item.id===editVehicle.dataset.editVehicle));return;}
  const editCustomer=event.target.closest('[data-edit-customer]'); if(editCustomer){openCustomer(state.customers.find(item=>item.id===editCustomer.dataset.editCustomer));return;}
  const deactivateVehicle=event.target.closest('[data-deactivate-vehicle]'); if(deactivateVehicle){if(confirm('¿Desactivar este vehículo? No aparecerá como disponible para nuevas reservas.')) try{await api(`/api/v1/vehicles/${deactivateVehicle.dataset.deactivateVehicle}`,{method:'DELETE'});showToast('Vehículo desactivado.');await loadWorkspace();}catch(error){showToast(error.message,true);}return;}
  const deactivateCustomer=event.target.closest('[data-deactivate-customer]'); if(deactivateCustomer){if(confirm('¿Desactivar este cliente? Su historial se conservará.')) try{await api(`/api/v1/customers/${deactivateCustomer.dataset.deactivateCustomer}`,{method:'DELETE'});showToast('Cliente desactivado.');await loadWorkspace();}catch(error){showToast(error.message,true);}return;}
  const cancelReservation=event.target.closest('[data-cancel-reservation]'); if(cancelReservation){if(confirm('¿Cancelar esta reserva? El horario del vehículo quedará disponible.')) try{await api(`/api/v1/reservations/${cancelReservation.dataset.cancelReservation}/cancel`,{method:'POST'});showToast('Reserva cancelada.');await loadWorkspace();}catch(error){showToast(error.message,true);} }
  const removeReservation = event.target.closest('[data-remove-reservation]');
  if (removeReservation && confirm('¿Eliminar esta reserva de la lista? Sus pagos y evidencias se conservarán y podrás restaurarla.')) {
    try {
      await api('/api/v1/reservations/' + removeReservation.dataset.removeReservation, {method:'DELETE'});
      showToast('Reserva eliminada de la lista.'); await loadWorkspace();
    } catch (error) { showToast(error.message, true); }
  }
});

$('#vehicleForm').addEventListener('submit',async event=>{
  event.preventDefault(); const form=event.currentTarget; const id=form.elements.id.value;
  const payload={companyId:state.companyId,brand:form.elements.brand.value.trim(),model:form.elements.model.value.trim(),year:Number(form.elements.year.value),licensePlate:form.elements.licensePlate.value.trim().toUpperCase(),vin:form.elements.vin.value.trim().toUpperCase(),color:form.elements.color.value.trim()||null,mileage:Number(form.elements.mileage.value),mileageUnit:form.elements.mileageUnit.value,transmission:form.elements.transmission.value,fuelType:form.elements.fuelType.value,dailyRate:Number(form.elements.dailyRate.value),currency:form.elements.currency.value};
  const button=form.querySelector('[type="submit"]');button.disabled=true;setFormError('#vehicleFormError');
  try{await api(id?`/api/v1/vehicles/${id}`:'/api/v1/vehicles',{method:id?'PUT':'POST',body:payload});closeDialog('#vehicleDialog');showToast(id?'Vehículo actualizado.':'Vehículo agregado.');await loadWorkspace();}
  catch(error){setFormError('#vehicleFormError',error.message);}
  finally{button.disabled=false;}
});
$('#customerForm').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;const id=form.elements.id.value;
  const payload={fullName:form.elements.fullName.value.trim(),email:form.elements.email.value.trim()||null,phone:form.elements.phone.value.trim()||null,driverLicenseNumber:form.elements.driverLicenseNumber.value.trim()||null,driverLicenseCountry:form.elements.driverLicenseCountry.value.trim().toUpperCase()||null,driverLicenseExpiresOn:form.elements.driverLicenseExpiresOn.value||null};
  const button=form.querySelector('[type="submit"]');button.disabled=true;setFormError('#customerFormError');
  try{
    const customer=await api(id?`/api/v1/customers/${id}`:'/api/v1/customers',{method:id?'PUT':'POST',body:payload});
    closeDialog('#customerDialog');showToast(id?'Cliente actualizado.':'Cliente registrado.');
    await loadWorkspace();
    if (!id && $('#reservationDialog').open) {
      const customers=state.customers.filter(item=>item.status==='ACTIVE');
      if (!customers.some(item=>item.id===customer.id)) customers.push(customer);
      populateReservationCustomers(customers,customer.id);
    }
  }
  catch(error){setFormError('#customerFormError',error.message);}
  finally{button.disabled=false;}
});
$('#reservationForm').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;const period=reservationPeriod();
  if(!period){setFormError('#reservationFormError','La devolución debe ser posterior a la recogida.');return;}
  const payload={customerId:form.elements.customerId.value,vehicleId:form.elements.vehicleId.value,startsAt:period.start.toISOString(),endsAt:period.end.toISOString(),note:form.elements.note.value.trim()||null};
  const button=form.querySelector('[type="submit"]');button.disabled=true;setFormError('#reservationFormError');
  try{const reservation=await api('/api/v1/reservations',{method:'POST',body:payload});closeDialog('#reservationDialog');showToast(`Reserva confirmada por ${money(reservation.totalAmount,reservation.currency)}.`);await loadWorkspace();showView('reservations');}
  catch(error){setFormError('#reservationFormError',error.message);}
  finally{button.disabled=false;}
});

$('#vehicleSearch').addEventListener('input',renderVehicles);
$('#customerSearch').addEventListener('input',renderCustomers);
$('#reservationSearch').addEventListener('input',renderReservations);
$('#reservationStatusFilter').addEventListener('change',renderReservations);
$('#completedSearch').addEventListener('input',renderReservations);
$('#companySelect').addEventListener('change',async event=>{state.companyId=event.target.value;sessionStorage.setItem('rental.company',state.companyId);populateCompanies();await loadWorkspace();if($('#view-reports').classList.contains('active')) loadReport();if($('#view-changes').classList.contains('active')) loadChanges();});
$('#logoutButton').addEventListener('click',()=>logout());
$('#mobileLogout').addEventListener('click',()=>logout());

$('#requestAccessButton').addEventListener('click', () => {
  $('#requestAccessForm').reset();
  $('#requestAccessStatus').textContent = '';
  openDialog('#requestAccessDialog');
});
$('#closeRequestAccess').addEventListener('click', () => closeDialog('#requestAccessDialog'));
$('#requestAccessForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, data = new FormData(form);
  const button = form.querySelector('[type="submit"]');
  const status = $('#requestAccessStatus');
  const plan = {Inicial:'INICIAL', Crecimiento:'CRECIMIENTO'}[data.get('plan')] || null;
  button.disabled = true;
  status.textContent = 'Enviando solicitud…';
  try {
    const response = await fetch('/api/v1/commercial-requests', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({companyName:data.get('company'), contactName:data.get('contact'),
        phone:data.get('phone'), email:data.get('email'), planCode:plan})
    });
    if (!response.ok) throw new Error('No se pudo enviar la solicitud. Inténtalo de nuevo más tarde.');
    form.reset();
    status.textContent = 'Solicitud enviada. Rental se pondrá en contacto contigo.';
  } catch (error) {
    status.textContent = error.message || 'No se pudo enviar la solicitud.';
  } finally {
    button.disabled = false;
  }
});

async function initialize() {
  setAuthMode('login');
  if (state.token) {
    try {
      let isPlatformAdmin = false;
      try {
        const payload = JSON.parse(atob(state.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        isPlatformAdmin = Boolean(payload && payload.isPlatformAdmin === true);
      } catch {}
      window.__isPlatformAdmin = isPlatformAdmin;

      state.companies = await api('/api/v1/auth/companies', {company:false});
      if (!state.companies.length && !isPlatformAdmin) throw new Error('Sin empresa activa');

      $('#authScreen').classList.add('hidden');
      $('#appScreen').classList.remove('hidden');
      $('#userLabel').textContent = state.email || 'Mi cuenta';
      $('#userAvatar').textContent = (state.email || 'U').charAt(0).toUpperCase();

      if (isPlatformAdmin && !state.companies.length) {
        state.companyId = '';
        sessionStorage.removeItem('rental.company');
        openWorkspacePresentation('platform');
        return;
      }

      const saved = state.companies.some(item => item.id === state.companyId) ? state.companyId : state.companies[0].id;
      state.companyId = saved;
      sessionStorage.setItem('rental.company', saved);
      populateCompanies();
      await loadWorkspace();
      if (isPlatformAdmin) openWorkspacePresentation('platform');
    } catch { logout(false); }
  } else showAuth();
}
applyPersonalTheme();
initialize();
// === CONEXIÓN PANEL EXCLUSIVO DUEÑO SAAS ===
(function initSaasOwnerPanel() {
  let wired = false;
  let lastOverview = null;
  let lastPlans = [];

  async function apiPlatform(path, options = {}) {
    const res = await fetch('/api/v1/platform' + path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + state.token,
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok) throw new Error(data?.message || data?.detail || 'Error ' + res.status);
    return data;
  }

  function ensureSaasModals() {
    if (!$('#saasEditCompanyDialog')) {
      const dlg = document.createElement('dialog');
      dlg.id = 'saasEditCompanyDialog';
      dlg.className = 'dialog';
      dlg.innerHTML = '<form id="saasEditCompanyForm" class="dialog-body">' +
        '<div class="dialog-header"><h2>Editar rentadora</h2><button type="button" class="icon-button" id="closeSaasEditCompany">✕</button></div>' +
        '<input type="hidden" name="id">' +
        '<label class="field"><span>Nombre de la rentadora</span><input name="name" required></label>' +
        '<label class="field"><span>País (2 letras)</span><input name="country" maxlength="2" required></label>' +
        '<label class="field"><span>Correo de contacto</span><input type="email" name="email"></label>' +
        '<label class="field"><span>Plan</span><select name="planCode" id="saasEditPlanSelect"></select></label>' +
        '<label class="field"><span>Estado suscripción</span><select name="subscriptionStatus">' +
        '<option value="ACTIVE">Activa (ACTIVE)</option><option value="TRIAL">Prueba (TRIAL)</option>' +
        '<option value="PAUSED">Pausada (PAUSED)</option><option value="CANCELLED">Cancelada (CANCELLED)</option>' +
        '</select></label>' +
        '<label class="field"><span>Vigente hasta</span><input type="date" name="paidThrough"></label>' +
        '<p id="saasEditCompanyError" class="form-error hidden"></p>' +
        '<div class="dialog-actions"><button type="submit" class="button button-primary">Guardar cambios</button></div></form>';
      document.body.appendChild(dlg);

      $('#closeSaasEditCompany').onclick = () => dlg.close();
      $('#saasEditCompanyForm').onsubmit = async e => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('[type="submit"]');
        const errEl = $('#saasEditCompanyError');
        errEl.classList.add('hidden');
        btn.disabled = true;
        try {
          const data = new FormData(form);
          await apiPlatform('/companies/' + data.get('id'), {
            method: 'PUT',
            body: JSON.stringify({
              name: data.get('name'),
              country: data.get('country'),
              email: data.get('email'),
              planCode: data.get('planCode') || null,
              subscriptionStatus: data.get('subscriptionStatus'),
              paidThrough: data.get('paidThrough') || null
            })
          });
          dlg.close();
          showToast('Rentadora actualizada.');
          await refreshSaasData();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
        }
      };
    }

    if (!$('#saasPlanDialog')) {
      const dlg = document.createElement('dialog');
      dlg.id = 'saasPlanDialog';
      dlg.className = 'dialog';
      dlg.innerHTML = '<form id="saasPlanForm" class="dialog-body">' +
        '<div class="dialog-header"><h2>Crear o editar plan</h2><button type="button" class="icon-button" id="closeSaasPlan">✕</button></div>' +
        '<label class="field"><span>Código único (ej. PRO, EMPRESARIAL)</span><input name="code" placeholder="PRO" required></label>' +
        '<label class="field"><span>Nombre visible</span><input name="name" placeholder="Plan Pro" required></label>' +
        '<label class="field"><span>Mensualidad (RD$)</span><input type="number" step="0.01" min="1" name="monthlyAmount" placeholder="8900" required></label>' +
        '<label class="field"><span>Flota sugerida (vehículos)</span><input type="number" min="1" name="suggestedVehicles" placeholder="100" required></label>' +
        '<p id="saasPlanError" class="form-error hidden"></p>' +
        '<div class="dialog-actions"><button type="submit" class="button button-primary">Guardar plan</button></div></form>';
      document.body.appendChild(dlg);

      $('#closeSaasPlan').onclick = () => dlg.close();
      $('#saasPlanForm').onsubmit = async e => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('[type="submit"]');
        const errEl = $('#saasPlanError');
        errEl.classList.add('hidden');
        btn.disabled = true;
        try {
          const data = new FormData(form);
          await apiPlatform('/plans', {
            method: 'POST',
            body: JSON.stringify({
              code: data.get('code'),
              name: data.get('name'),
              monthlyAmount: Number(data.get('monthlyAmount')),
              suggestedVehicles: Number(data.get('suggestedVehicles'))
            })
          });
          dlg.close();
          showToast('Plan guardado en Neon.');
          await refreshSaasData();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
        }
      };
    }
  }

  function openEditCompany(companyId) {
    ensureSaasModals();
    const list = lastOverview && Array.isArray(lastOverview.companies) ? lastOverview.companies : [];
    const company = list.find(c => String(c.id) === String(companyId));
    if (!company) return;
    const form = $('#saasEditCompanyForm');
    form.reset();
    form.elements.id.value = company.id;
    form.elements.name.value = company.name || '';
    form.elements.country.value = company.country || 'DO';
    form.elements.email.value = company.email || company.ownerEmail || '';

    const planSel = $('#saasEditPlanSelect');
    planSel.replaceChildren(new Option('Sin plan', ''));
    lastPlans.forEach(p => planSel.add(new Option(p.name + ' (' + money(p.monthlyAmount, 'DOP') + ')', p.code)));
    planSel.value = company.planCode || '';

    form.elements.subscriptionStatus.value = company.subscriptionStatus || 'ACTIVE';
    form.elements.paidThrough.value = company.paidThrough || '';
    $('#saasEditCompanyError').classList.add('hidden');
    $('#saasEditCompanyDialog').showModal();
  }

  async function deleteSaasCompany(companyId) {
    const list = lastOverview && Array.isArray(lastOverview.companies) ? lastOverview.companies : [];
    const company = list.find(c => String(c.id) === String(companyId));
    if (!company) return;
    if (!confirm('¿Seguro que deseas eliminar la rentadora "' + company.name + '"?')) return;
    try {
      await apiPlatform('/companies/' + companyId, { method: 'DELETE' });
      showToast('Rentadora eliminada.');
      await refreshSaasData();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderGlobalOverview(overview) {
    if (!overview) return;
    lastOverview = overview;
    const m = overview.metrics || {};
    const companies = Array.isArray(overview.companies) ? overview.companies : [];
    const tickets = Array.isArray(overview.tickets) ? overview.tickets : [];

    if ($('#platformCompanies')) $('#platformCompanies').textContent = m.totalCompanies ?? companies.length;
    if ($('#platformActive')) $('#platformActive').textContent = companies.filter(c => c.subscriptionStatus === 'ACTIVE').length;
    if ($('#platformRevenue')) $('#platformRevenue').textContent = money(m.totalBalance ?? m.subscriptionRevenue ?? 0, 'DOP');
    if ($('#platformPending')) $('#platformPending').textContent = m.openTickets ?? 0;

    if ($('#platformCount')) $('#platformCount').textContent = companies.length + ' rentadoras registradas';
    if ($('#platformContent')) {
      $('#platformContent').innerHTML = companies.length ?
        '<table class="data-table"><thead><tr><th>Rentadora</th><th>País</th><th>Propietario</th><th>Flota</th><th>Plan</th><th>Mensualidad</th><th>Estado</th><th>Vigente hasta</th><th>Acciones</th></tr></thead><tbody>' +
        companies.map(c => '<tr><td><strong>' + escapeHtml(c.name) + '</strong></td>' +
          '<td>' + escapeHtml(c.country || 'DO') + '</td>' +
          '<td>' + escapeHtml(c.ownerEmail || c.email || '—') + '</td>' +
          '<td>' + (c.vehicleCount ?? 0) + '</td>' +
          '<td>' + escapeHtml(c.planCode || 'Sin plan') + '</td>' +
          '<td>' + (c.monthlyAmount ? money(c.monthlyAmount, 'DOP') : '—') + '</td>' +
          '<td><span class="commercial-chip">' + escapeHtml(c.subscriptionStatus || 'SIN PLAN') + '</span></td>' +
          '<td>' + escapeHtml(c.paidThrough || '—') + '</td>' +
          '<td><div class="table-actions">' +
          '<button type="button" class="text-button" data-saas-edit-company="' + escapeHtml(c.id) + '">Editar</button>' +
          '<button type="button" class="text-button" style="color:#dc2626;" data-saas-delete-company="' + escapeHtml(c.id) + '">Eliminar</button>' +
          '</div></td></tr>').join('') +
        '</tbody></table>' : '<p class="form-hint table-empty">Aún no hay rentadoras registradas en la plataforma.</p>';

      $$('[data-saas-edit-company]', $('#platformContent')).forEach(btn => {
        btn.onclick = () => openEditCompany(btn.dataset.saasEditCompany);
      });
      $$('[data-saas-delete-company]', $('#platformContent')).forEach(btn => {
        btn.onclick = () => deleteSaasCompany(btn.dataset.saasDeleteCompany);
      });
    }

    if ($('#platformChanges')) {
$('#platformChanges').innerHTML = tickets.length ? tickets.map(t =>
'' + escapeHtml(t.title) + '' + escapeHtml(t.status) + '' +
'' + escapeHtml(t.companyName) + ' · ' + escapeHtml(t.category) + '' +
'' + escapeHtml(t.description) + '' +
(t.quoteAmount != null ? 'Cotización: ' + money(t.quoteAmount, 'DOP') + '' : '') +
'').join('') : 'No hay tickets globales registrados.';
}
}
async function refreshSaasData() {
if (!window.__isPlatformAdmin || !state.token) return;
try {
const [overview, commercial] = await Promise.all([
apiPlatform('/overview'),
apiPlatform('/commercial-requests')
]);
lastPlans = Array.isArray(commercial.plans) ? commercial.plans : [];
renderGlobalOverview(overview);
      if ($('#commercialPlans')) {
        const plansHtml = lastPlans.map(plan =>
          '<article class="commercial-plan">' +
          '<strong>' + escapeHtml(plan.name) + ' <small>(' + escapeHtml(plan.code) + ')</small></strong>' +
          '<div class="commercial-price">' + money(plan.monthlyAmount, 'DOP') + ' <small>/ mes</small></div>' +
          '<p>Flota sugerida hasta ' + escapeHtml(plan.suggestedVehicles) + ' vehículos</p>' +
          '<button type="button" class="text-button" data-saas-edit-plan="' + escapeHtml(plan.code) + '">Editar plan</button>' +
          '</article>'
        ).join('');

        $('#commercialPlans').innerHTML = plansHtml +
          '<article class="commercial-plan" style="display:flex;justify-content:center;align-items:center;border:1px dashed var(--teal);">' +
          '<button type="button" class="button button-primary" id="btnNewSaasPlan">＋ Nuevo Plan</button>' +
          '</article>';

const btnNew = $('#btnNewSaasPlan');
if (btnNew) {
btnNew.onclick = () => {
ensureSaasModals();
const f = $('#saasPlanForm');
f.reset();
f.elements.code.readOnly = false;
$('#saasPlanError').classList.add('hidden');
$('#saasPlanDialog').showModal();
};
}
$$('[data-saas-edit-plan]', $('#commercialPlans')).forEach(btn => {
btn.onclick = () => {
ensureSaasModals();
const plan = lastPlans.find(p => p.code === btn.dataset.saasEditPlan);
if (!plan) return;
const f = $('#saasPlanForm');
f.reset();
f.elements.code.value = plan.code;
f.elements.code.readOnly = true;
f.elements.name.value = plan.name;
f.elements.monthlyAmount.value = plan.monthlyAmount;
f.elements.suggestedVehicles.value = plan.suggestedVehicles;
$('#saasPlanError').classList.add('hidden');
$('#saasPlanDialog').showModal();
};
});
}
setCommercialRequestPresentation(commercial.records || [], {
plans: lastPlans,
onUpdate: async (id, payload) => {
const updated = await apiPlatform('/commercial-requests/' + id, {
method: 'PUT',
body: JSON.stringify(payload)
});
await refreshSaasData();
return updated;
}
});
} catch (err) {
console.error('Error cargando datos globales:', err);
}
}
  function wireCompanyForm() {
    if (wired) return;
    const form = $('#companyDraftForm');
    if (!form) return;
    wired = true;

    if (!form.elements.ownerPassword) {
      const label = document.createElement('label');
      label.className = 'field';
      label.innerHTML = '<span>Contraseña inicial del propietario (mín. 8 caracteres)</span>' +
        '<input type="password" name="ownerPassword" minlength="8" placeholder="Ej. Rental2026*" required>';
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn) {
        submitBtn.textContent = 'Crear rentadora en Neon';
        submitBtn.parentElement.insertBefore(label, submitBtn);
      } else {
        form.appendChild(label);
      }
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const data = new FormData(form);
      const statusEl = $('#companyDraftStatus');
      const btn = form.querySelector('[type="submit"]');
      const payload = {
        companyName: String(data.get('companyName') || '').trim(),
        country: String(data.get('country') || 'DO').trim().toUpperCase(),
        ownerFullName: String(data.get('contactName') || '').trim(),
        ownerEmail: String(data.get('contactEmail') || '').trim(),
        ownerPassword: String(data.get('ownerPassword') || '').trim(),
        planCode: String(data.get('planCode') || '').trim() || null,
        paidThrough: String(data.get('paidThrough') || '').trim() || null
      };

      if (btn) btn.disabled = true;
      if (statusEl) statusEl.textContent = 'Creando rentadora y credenciales en Neon…';
      try {
        const created = await apiPlatform('/companies', { method: 'POST', body: JSON.stringify(payload) });
        $('#companyDraftText').value = [
          'Rentadora creada en Rental',
          'Rentadora: ' + created.name,
          'País: ' + created.country,
          'Propietario: ' + payload.ownerFullName,
          'Correo de acceso: ' + created.ownerEmail,
          'Contraseña temporal: ' + payload.ownerPassword,
          'Plan: ' + (created.planCode || 'Sin plan'),
          'Vigente hasta: ' + (created.paidThrough || 'Por definir')
        ].join('\n');
        ['#companyDraftResult', '#copyCompanyDraft'].forEach(id => $(id).classList.remove('hidden'));
        if (statusEl) statusEl.textContent = '¡Rentadora registrada y activa en Neon!';
        showToast('Rentadora creada correctamente.');
        await refreshSaasData();
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message || 'No se pudo crear la rentadora.';
      } finally {
        if (btn) btn.disabled = false;
      }
    }, true);
  }

wireCompanyForm();
setInterval(() => {
if (window.__isPlatformAdmin && state.token && !$('#appScreen').classList.contains('hidden')) {
wireCompanyForm();
if (!window.__saasLoadedOnce) {
window.__saasLoadedOnce = true;
refreshSaasData();
}
} else {
window.__saasLoadedOnce = false;
}
}, 600);
})();
