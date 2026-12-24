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
    state.companies = await api('/api/v1/auth/companies', {company:false});
    if (!state.companies.length) throw new Error('Tu cuenta todavía no tiene una empresa activa.');
    const savedCompany = sessionStorage.getItem('rental.company');
    state.companyId = state.companies.some(company => company.id === savedCompany) ? savedCompany :
      (state.companies.some(company => company.id === tokenResponse.companyId) ? tokenResponse.companyId : state.companies[0].id);
    sessionStorage.setItem('rental.company', state.companyId);
    $('#authScreen').classList.add('hidden'); $('#appScreen').classList.remove('hidden');
    $('#userLabel').textContent = state.email || 'Mi cuenta';
    $('#userAvatar').textContent = (state.email || 'U').charAt(0).toUpperCase();
    populateCompanies();
    await loadWorkspace();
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
  $('#reservationNavCount').textContent = confirmed.length;
  $('#todayLabel').textContent = new Intl.DateTimeFormat('es-DO', {weekday:'short', day:'numeric', month:'short'}).format(new Date());
  renderVehicles(); renderCustomers(); renderReservations(); renderRecentReservations();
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
  return '<div class="reservation-actions">' + action + history + labeled('Ver pagos','payments') + cancel + '</div>';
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
function reservationTable(rows) {
  if (!rows.length) return '<p class="form-hint table-empty">No hay reservas para mostrar.</p>';
  const customers = new Map(state.customers.map(item => [item.id, item]));
  const vehicles = new Map(state.vehicles.map(item => [item.id, item]));
  return '<table class="data-table"><thead><tr><th>Cliente</th><th>Vehículo</th><th>Recogida</th><th>Devolución</th><th>Total de renta</th><th>Saldo pendiente</th><th>Estado</th><th></th></tr></thead><tbody>' +
    rows.map(item => {
      const customer = customers.get(item.customerId), vehicle = vehicles.get(item.vehicleId);
      return '<tr><td><div class="primary-cell"><strong>' + escapeHtml(customer?.fullName || 'Cliente') +
        '</strong></div></td><td><div class="primary-cell"><strong>' +
        escapeHtml(vehicle ? vehicle.brand + ' ' + vehicle.model : 'Vehículo') + '</strong><small>' +
        escapeHtml(vehicle?.licensePlate || '') + '</small></div></td><td>' + formatDateTime(item.startsAt) +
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
  const activeRows = active.filter(item => (!filter || item.status === filter) && matches(item, query));
  const completedRows = completed.filter(item => matches(item, completedQuery));
  $('#reservationResultCount').textContent = activeRows.length + ' reservas';
  $('#completedResultCount').textContent = completedRows.length + ' reservas';
  $('#reservationNavCount').textContent = active.length;
  $('#completedNavCount').textContent = completed.length;
  $('#reservationsContent').innerHTML = reservationTable(activeRows);
  $('#completedContent').innerHTML = reservationTable(completedRows);
}
$('#showCancelled').addEventListener('click', () => {
  $('#cancelledContent').innerHTML = reservationTable(state.reservations.filter(item => item.status === 'CANCELLED'));
  openDialog('#cancelledDialog');
});
function renderRecentReservations() {
  const rows = [...state.reservations].sort((a,b) => new Date(a.startsAt)-new Date(b.startsAt)).slice(0,5);
  const customerById=new Map(state.customers.map(item=>[item.id,item])); const vehicleById=new Map(state.vehicles.map(item=>[item.id,item]));
  $('#recentReservations').innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>Cliente</th><th>Vehículo</th><th>Periodo</th><th>Total</th><th>Estado</th></tr></thead><tbody>${rows.map(item=>`<tr><td><div class="primary-cell"><strong>${escapeHtml(customerById.get(item.customerId)?.fullName || 'Cliente')}</strong></div></td><td>${escapeHtml(vehicleById.get(item.vehicleId)?.brand || '')} ${escapeHtml(vehicleById.get(item.vehicleId)?.model || '')}</td><td>${formatDate(item.startsAt)} – ${formatDate(item.endsAt)}</td><td>${money(item.totalAmount,item.currency)}</td><td>${statusPill(item.status)}</td></tr>`).join('')}</tbody></table>` : emptyState('▦','Sin reservas todavía','Cuando registres una reserva, la verás aquí.');
}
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
  if (view === 'platform' && !state.companies.some(company => ['OWNER','ADMIN'].includes(company.role))) return;
  $$('.view').forEach(item => item.classList.toggle('active',item.id===`view-${view}`));
  $$('.nav-item').forEach(item => item.classList.toggle('active',item.dataset.view===view));
  updateBreadcrumb();
  if (view === 'settings') appearanceFields(state.appearance);
  if (view === 'reports') loadReport();
  if (view === 'platform') loadPlatform();
}
function updateBreadcrumb() {
  $('#breadcrumbPage').textContent = $('.nav-item.active')?.dataset.label || 'Resumen';
}
let platformRows = new Map();
let platformRequest = 0;
const subscriptionLabels = {TRIAL:'Prueba', ACTIVE:'Activa', PAUSED:'Pausada', CANCELLED:'Cancelada'};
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
  const month = localDate(new Date()).slice(0,7);
  const revenue = rows.reduce((sum, row) => sum + (row.overview?.payments || [])
    .filter(payment => payment.paidOn.startsWith(month)).reduce((total, payment) => total + Number(payment.amount), 0), 0);
  $('#platformCompanies').textContent = rows.length;
  $('#platformActive').textContent = rows.filter(row => row.overview?.subscription?.status === 'ACTIVE' && !row.overview.subscription.overdue).length;
  $('#platformRevenue').textContent = money(revenue, 'DOP');
  $('#platformContent').innerHTML = rows.length ? '<table class="data-table"><thead><tr><th>Rentadora</th><th>Flota activa</th><th>Plan</th><th>Mensualidad</th><th>Estado</th><th>Vigente hasta</th><th></th></tr></thead><tbody>' +
    rows.map(({company, overview, error}) => {
      const sub = overview?.subscription;
      const plan = overview?.plans.find(item => item.code === sub?.planCode);
      const status = sub ? (sub.overdue ? 'Vencida' : subscriptionLabels[sub.status]) : 'Sin configurar';
      return '<tr><td><div class="company-identity"><span class="company-logo-thumb" data-logo-company="' +
        escapeHtml(company.id) + '" data-logo-fallback="' + escapeHtml(company.name.charAt(0).toUpperCase()) + '">' +
        escapeHtml(company.name.charAt(0).toUpperCase()) + '</span><strong>' + escapeHtml(company.name) +
        '</strong></div></td><td>' + (overview?.vehicleCount ?? '—') +
        '</td><td>' + escapeHtml(plan?.name || '—') + '</td><td>' + (sub ? money(sub.monthlyAmount,'DOP') : '—') +
        '</td><td>' + (error ? 'No disponible' : escapeHtml(status)) + '</td><td>' + (sub ? formatDate(sub.paidThrough + 'T12:00:00') : '—') +
        '</td><td>' + (error ? '' : '<button class="text-button" type="button" data-subscription="' + escapeHtml(company.id) + '">Gestionar</button>') + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="form-hint table-empty">No hay empresas administradas.</p>';
  rows.forEach(async ({company}) => {
    refreshLogoElements(company.id);
    try {
      const appearance = await api('/api/v1/companies/' + company.id + '/appearance', {company:false});
      await fetchCompanyLogo(company.id, appearance.hasLogo);
    } catch { /* Keep the company initial when the logo is unavailable. */ }
  });
}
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
  const covered = new Date((sub?.paidThrough || localDate(new Date())) + 'T12:00:00');
  if (covered < new Date()) covered.setTime(Date.now());
  covered.setMonth(covered.getMonth() + 1);
  payment.elements.coversThrough.value = localDate(covered);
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
$('#platformContent').addEventListener('click', event => {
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

function openHandover(id, kind) {
  const reservation = state.reservations.find(item => item.id === id);
  if (!reservation) return;
  const vehicle = state.vehicles.find(item => item.id === reservation.vehicleId);
  const form = $('#handoverForm');
  form.reset();
  form.dataset.id = id;
  form.dataset.kind = kind;
  const returning = kind === 'return';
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
}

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
  setFormError('#handoverError');
  try {
    await api('/api/v1/reservations/' + form.dataset.id + '/' + kind, {method:'POST', body:{
      mileage: Number(form.elements.mileage.value), fuelPercent: Number(form.elements.fuelPercent.value),
      notes: form.elements.notes.value.trim() || null
    }});
    closeDialog('#handoverDialog');
    showToast(kind === 'return' ? 'Devolución registrada.' : 'Entrega registrada.');
    await loadWorkspace();
  } catch (error) { setFormError('#handoverError', error.message); }
  finally { button.disabled = false; }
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

$$('.nav-item').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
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
$('#companySelect').addEventListener('change',async event=>{state.companyId=event.target.value;sessionStorage.setItem('rental.company',state.companyId);populateCompanies();await loadWorkspace();if($('#view-reports').classList.contains('active')) loadReport();});
$('#logoutButton').addEventListener('click',()=>logout());

async function initialize() {
  setAuthMode('login');
  if (state.token) {
    try {
      state.companies=await api('/api/v1/auth/companies',{company:false});
      if (!state.companies.length) throw new Error('Sin empresa activa');
      const saved=state.companies.some(item=>item.id===state.companyId)?state.companyId:state.companies[0].id;
      state.companyId=saved;sessionStorage.setItem('rental.company',saved);
      $('#authScreen').classList.add('hidden');$('#appScreen').classList.remove('hidden');
      $('#userLabel').textContent=state.email||'Mi cuenta';$('#userAvatar').textContent=(state.email||'U').charAt(0).toUpperCase();
      populateCompanies();await loadWorkspace();
    } catch { logout(false); }
  } else showAuth();
}
applyPersonalTheme();
initialize();
