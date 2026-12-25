// Центрируем карту на Клинском районе
const map = L.map('map', {
  zoomControl: true
}).setView([56.39, 36.70], 11);

// Слои: Схема и Спутник
const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const satLayer = L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  {
    maxZoom: 18,
    attribution: 'Tiles &copy; Esri'
  }
);

L.control.layers({ 'Схема': osmLayer, 'Спутник': satLayer }).addTo(map);

const markersLayer = L.layerGroup().addTo(map);
const markerById = new Map();

let allSpots = [];
let filteredSpots = [];
let activeSpotId = null;
let userCoords = null;
let userCircle = null;

const state = {
  query: '',
  status: 'all',
  water: 'all',
  onlyPhoto: false
};

const STORAGE_KEY = 'klin_fishing_local_v1';
const THEME_KEY = 'klin_fishing_theme_v1';
const CAMERA_KEY = 'klin_fishing_camera_v1';

function loadJson(key, fallback = {}) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Игнорируем ошибки квоты / приватного режима
  }
}

let localNotes = loadJson(STORAGE_KEY, {});

// --- Тема (auto / dark / light) ---
const THEME_ORDER = ['auto', 'dark', 'light'];
const THEME_LABELS = { auto: 'Авто', dark: 'Тёмная', light: 'Светлая' };
let currentTheme = THEME_ORDER.includes(localStorage.getItem(THEME_KEY))
  ? localStorage.getItem(THEME_KEY)
  : 'auto';

const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme(theme) {
  currentTheme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
  const resolved = theme === 'auto' ? (mediaQuery.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  const btn = document.getElementById('themeBtn');
  if (btn) btn.textContent = `Тема: ${THEME_LABELS[theme]}`;
}

applyTheme(currentTheme);
mediaQuery.addEventListener('change', () => {
  if (currentTheme === 'auto') applyTheme('auto');
});

// --- Камера: поворот (компас) и 2D/3D наклон ---
const mapViewport = document.getElementById('mapViewport');
const compassBtn = document.getElementById('compassBtn');
const compassDegEl = document.getElementById('compassDeg');
const mode3dBtn = document.getElementById('mode3dBtn');

const savedCamera = loadJson(CAMERA_KEY, { bearing: 0, is3D: false });
let bearing = Number.isFinite(savedCamera.bearing) ? ((savedCamera.bearing % 360) + 360) % 360 : 0;
let is3D = Boolean(savedCamera.is3D);

function applyCamera(persist = true) {
  const rad = (bearing * Math.PI) / 180;
  const tiltDeg = is3D ? 36 : 0;
  const tiltRad = (tiltDeg * Math.PI) / 180;

  const rotScale = Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad));
  const tiltScale = is3D ? 1 / Math.cos(tiltRad) : 1;
  const scale = Math.max(1.08, Math.min(1.65, rotScale * 0.78 * tiltScale));

  mapViewport.style.setProperty('--map-bearing', `${bearing.toFixed(1)}deg`);
  mapViewport.style.setProperty('--map-tilt', `${tiltDeg}deg`);
  mapViewport.style.setProperty('--map-scale', is3D || Math.abs(bearing) > 0.5 ? scale.toFixed(3) : '1');
  mapViewport.classList.toggle('mode-3d', is3D);

  mode3dBtn.classList.toggle('active', is3D);
  mode3dBtn.textContent = is3D ? '2D' : '3D';
  compassDegEl.textContent = `${Math.round(bearing)}°`;

  if (persist) saveJson(CAMERA_KEY, { bearing, is3D });
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}

applyCamera(false);

mode3dBtn.addEventListener('click', () => {
  is3D = !is3D;
  applyCamera(true);
});

let compassDragActive = false;
let compassMoved = false;
let compassStartX = 0;
let compassStartBearing = 0;

compassBtn.addEventListener('pointerdown', e => {
  compassDragActive = true;
  compassMoved = false;
  compassStartX = e.clientX;
  compassStartBearing = bearing;
  compassBtn.setPointerCapture(e.pointerId);
  mapViewport.classList.add('rotating');
});

compassBtn.addEventListener('pointermove', e => {
  if (!compassDragActive) return;
  const dx = e.clientX - compassStartX;
  if (Math.abs(dx) > 4) compassMoved = true;
  bearing = (((compassStartBearing + dx * 0.8) % 360) + 360) % 360;
  applyCamera(false);
});

function finishCompassDrag() {
  if (!compassDragActive) return;
  compassDragActive = false;
  mapViewport.classList.remove('rotating');
  saveJson(CAMERA_KEY, { bearing, is3D });
}

compassBtn.addEventListener('pointerup', () => {
  const wasClick = !compassMoved;
  finishCompassDrag();
  if (wasClick) {
    bearing = 0;
    applyCamera(true);
  }
});
compassBtn.addEventListener('pointercancel', finishCompassDrag);

// --- Лайтбокс для фото ---
const lightbox = document.getElementById('photoLightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxClose = document.getElementById('lightboxClose');

function openLightbox(src, alt = '') {
  if (!src) return;
  lightboxImg.src = src;
  lightboxImg.alt = alt;
  lightbox.classList.add('open');
  lightbox.setAttribute('aria-hidden', 'false');
}

function closeLightbox() {
  lightbox.classList.remove('open');
  lightbox.setAttribute('aria-hidden', 'true');
  lightboxImg.src = '';
}

lightboxClose.addEventListener('click', closeLightbox);
lightbox.addEventListener('click', e => {
  if (e.target === lightbox) closeLightbox();
});

// --- Утилиты ---
function normalize(str = '') {
  return String(str).trim().toLowerCase().replaceAll('ё', 'е');
}

function getStatusStyle(status = '') {
  const s = normalize(status);
  if (s === 'топ') return { color: '#10b981', badgeClass: 'badge-top', label: 'ТОП' };
  if (s === 'средне') return { color: '#3b82f6', badgeClass: 'badge-mid', label: 'Средне' };
  if (s === 'слабо') return { color: '#f97316', badgeClass: 'badge-low', label: 'Слабо' };
  return { color: '#64748b', badgeClass: 'badge-scout', label: status || 'Разведка' };
}

function escapeHtml(val = '') {
  return String(val)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeUrl(url, fallback) {
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {}
  return fallback;
}

function toEmbeddablePhotoUrl(url) {
  const safe = safeUrl(url, '');
  if (!safe) return '';
  const match = safe.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(match[1])}&sz=w1200`;
  }
  return safe;
}

function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function createDotIcon(color, isActive, isVisited) {
  const cls = ['dot-marker'];
  if (isActive) cls.push('active');
  if (isVisited) cls.push('visited');
  return L.divIcon({
    className: '',
    html: `<div class="${cls.join(' ')}" style="background:${color}"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
}

function matchesWaterFilter(spotWater = '', filterWater = 'all') {
  if (filterWater === 'all') return true;
  const w = normalize(spotWater);
  if (filterWater === 'Река') return w.includes('рек');
  if (filterWater === 'Пруд') return w.includes('пруд');
  if (filterWater === 'Карьер') return w.includes('карьер');
  if (filterWater === 'Озеро') return w.includes('озер');
  return true;
}

function renderSpots() {
  markersLayer.clearLayers();
  markerById.clear();

  const q = normalize(state.query);
  const statusTarget = normalize(state.status);

  filteredSpots = allSpots.filter(spot => {
    const spotStatus = normalize(spot.status);
    const okStatus = state.status === 'all' || spotStatus === statusTarget;
    const okWater = matchesWaterFilter(spot.water_type, state.water);
    const okPhoto = !state.onlyPhoto || Boolean(spot.photo);

    const haystack = normalize(
      `${spot.name || ''} ${spot.fish || ''} ${spot.water_type || ''} ${spot.tackle || ''} ${spot.bait || ''} ${spot.notes || ''}`
    );
    const okQuery = !q || haystack.includes(q);
    return okStatus && okWater && okPhoto && okQuery;
  });

  filteredSpots.forEach(spot => {
    if (spot.lat == null || spot.lng == null) return;
    const { color } = getStatusStyle(spot.status);
    const isVisited = Boolean(localNotes[spot.id]?.visited);
    const isActive = spot.id === activeSpotId;

    const marker = L.marker([spot.lat, spot.lng], {
      icon: createDotIcon(color, isActive, isVisited),
      zIndexOffset: isActive ? 500 : 0
    }).addTo(markersLayer);

    marker.on('click', () => openSpot(spot.id, true));
    markerById.set(spot.id, marker);
  });

  document.getElementById('countBadge').textContent = `${filteredSpots.length} / ${allSpots.length}`;
  const hasFilters = state.query || state.status !== 'all' || state.water !== 'all' || state.onlyPhoto;
  document.getElementById('resetBtn').classList.toggle('hidden', !hasFilters);

  renderStrip();
}

function renderStrip() {
  const strip = document.getElementById('spotsStrip');
  if (!filteredSpots.length) {
    strip.innerHTML = `<div class="mini-card" style="cursor:default"><div class="mini-name">Ничего не найдено</div><div class="mini-sub">Попробуй сбросить фильтры</div></div>`;
    return;
  }

  strip.innerHTML = filteredSpots
    .map(spot => {
      const { color, label } = getStatusStyle(spot.status);
      const isActive = spot.id === activeSpotId;
      const dist =
        userCoords && spot.lat != null && spot.lng != null
          ? `${distanceKm(userCoords.lat, userCoords.lng, spot.lat, spot.lng).toFixed(1)} км`
          : spot.water_type || '';
      const visitedMark = localNotes[spot.id]?.visited ? '✓ ' : '';

      return `
        <div class="mini-card ${isActive ? 'active' : ''}" data-id="${escapeHtml(spot.id)}">
          <div class="mini-top">
            <span class="mini-status" style="color:${color}">${escapeHtml(label)}</span>
            <span class="mini-sub">${escapeHtml(dist)}${spot.photo ? ' · 📷' : ''}</span>
          </div>
          <div class="mini-name">${visitedMark}${escapeHtml(spot.name)}</div>
          <div class="mini-sub">${escapeHtml(spot.fish || 'Рыба не указана')}</div>
        </div>
      `;
    })
    .join('');

  strip.querySelectorAll('.mini-card[data-id]').forEach(card => {
    card.addEventListener('click', () => {
      if (stripDragged) return;
      const id = Number(card.dataset.id);
      openSpot(id, true);
    });
  });
}

function openSpot(id, fly = false) {
  const spot = allSpots.find(s => s.id === id);
  if (!spot) return;

  activeSpotId = id;
  renderSpots();

  if (fly && spot.lat != null && spot.lng != null) {
    map.flyTo([spot.lat, spot.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
  }

  const { badgeClass, label } = getStatusStyle(spot.status);
  const distText =
    userCoords && spot.lat != null && spot.lng != null
      ? `${distanceKm(userCoords.lat, userCoords.lng, spot.lat, spot.lng).toFixed(1)} км`
      : null;

  document.getElementById('drawerTitle').textContent = spot.name;
  document.getElementById('drawerMeta').innerHTML = `
    <span class="badge ${badgeClass}">${escapeHtml(label)}</span>
    ${spot.water_type ? `<span class="badge badge-muted">${escapeHtml(spot.water_type)}</span>` : ''}
    ${distText ? `<span class="badge badge-muted">~${escapeHtml(distText)}</span>` : ''}
  `;

  const fallbackYandex = `https://yandex.ru/maps/?pt=${spot.lng},${spot.lat}&z=16&l=map`;
  const yandexUrl = safeUrl(spot.yandex, fallbackYandex);
  const photoUrl = spot.photo ? safeUrl(spot.photo, '') : '';
  const embedPhotoUrl = toEmbeddablePhotoUrl(spot.photo);
  const saved = localNotes[spot.id] || { visited: false, note: '' };

  const infoItems = [
    ['Рыба', spot.fish],
    ['Лучшее время', spot.best_time],
    ['Глубина и рельеф', spot.depth_relief],
    ['Снасти', spot.tackle],
    ['Наживки и приманки', spot.bait],
    ['Сезон', spot.season],
    ['Заметки', spot.notes]
  ]
    .filter(([, val]) => val && String(val).trim())
    .map(
      ([lbl, val]) => `
        <div class="info-item">
          <div class="info-label">${escapeHtml(lbl)}</div>
          <div class="info-val">${escapeHtml(val)}</div>
        </div>
      `
    )
    .join('');

  document.getElementById('drawerBody').innerHTML = `
    ${photoUrl ? `
      <div class="spot-photo-wrap" id="spotPhotoWrap">
        <img
          class="spot-photo-img"
          src="${escapeHtml(embedPhotoUrl)}"
          alt="${escapeHtml(spot.name)}"
          loading="lazy"
          referrerpolicy="no-referrer"
        />
        <div class="spot-photo-fallback">
          <span>Не удалось загрузить превью с диска</span>
          <a class="action-btn photo" href="${escapeHtml(photoUrl)}" target="_blank" rel="noopener noreferrer">Открыть на Диске ↗</a>
        </div>
      </div>
    ` : ''}

    <div class="actions-row">
      <a class="action-btn primary ${photoUrl ? '' : 'full'}" href="${escapeHtml(yandexUrl)}" target="_blank" rel="noopener noreferrer">Яндекс Карты ↗</a>
      ${photoUrl ? `<a class="action-btn photo" href="${escapeHtml(photoUrl)}" target="_blank" rel="noopener noreferrer">Фото в вкладке ↗</a>` : ''}
    </div>

    <div class="coords-box">
      <span class="coords-text">${escapeHtml(spot.lat)}, ${escapeHtml(spot.lng)}</span>
      <button class="icon-btn" id="copyCoordsBtn" type="button">Копировать</button>
    </div>

    <div class="info-grid">${infoItems}</div>

    <div class="local-box">
      <label class="visited-toggle">
        <input type="checkbox" id="visitedCheck" ${saved.visited ? 'checked' : ''} />
        <span>Был на этой точке (сохраняется в браузере)</span>
      </label>
      <textarea class="local-note" id="localNoteInput" placeholder="Личная заметка: что сработало, глубина, уровень воды…">${escapeHtml(saved.note || '')}</textarea>
    </div>
  `;

  const photoImg = document.querySelector('#spotPhotoWrap .spot-photo-img');
  if (photoImg) {
    photoImg.addEventListener('error', () => {
      document.getElementById('spotPhotoWrap')?.classList.add('is-error');
    });
    photoImg.addEventListener('click', () => openLightbox(embedPhotoUrl, spot.name));
  }

  document.getElementById('copyCoordsBtn').addEventListener('click', async e => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(`${spot.lat}, ${spot.lng}`);
      btn.textContent = 'Скопировано';
      setTimeout(() => (btn.textContent = 'Копировать'), 1400);
    } catch {
      btn.textContent = 'Не вышло';
    }
  });

  document.getElementById('visitedCheck').addEventListener('change', e => {
    localNotes[spot.id] = { ...(localNotes[spot.id] || {}), visited: e.target.checked };
    saveJson(STORAGE_KEY, localNotes);
    renderSpots();
  });

  document.getElementById('localNoteInput').addEventListener('input', e => {
    localNotes[spot.id] = { ...(localNotes[spot.id] || {}), note: e.target.value };
    saveJson(STORAGE_KEY, localNotes);
  });

  const drawer = document.getElementById('spotDrawer');
  drawer.classList.toggle('has-photo', Boolean(photoUrl));
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
}

function closeDrawer() {
  activeSpotId = null;
  const drawer = document.getElementById('spotDrawer');
  drawer.classList.remove('open', 'has-photo');
  drawer.setAttribute('aria-hidden', 'true');
  renderSpots();
}

function fitAll() {
  const pts = (filteredSpots.length ? filteredSpots : allSpots).filter(s => s.lat != null && s.lng != null);
  if (!pts.length) return;
  const bounds = L.latLngBounds(pts.map(s => [s.lat, s.lng]));
  map.fitBounds(bounds, { padding: [70, 70], maxZoom: 13 });
}

document.getElementById('themeBtn').addEventListener('click', () => {
  const next = THEME_ORDER[(THEME_ORDER.indexOf(currentTheme) + 1) % THEME_ORDER.length];
  applyTheme(next);
});

document.getElementById('searchInput').addEventListener('input', e => {
  state.query = e.target.value;
  renderSpots();
});

document.getElementById('resetBtn').addEventListener('click', () => {
  state.query = '';
  state.status = 'all';
  state.water = 'all';
  state.onlyPhoto = false;
  document.getElementById('searchInput').value = '';
  document.querySelectorAll('#chipsRow .chip').forEach(ch => {
    ch.classList.toggle('active', ch.dataset.filter === 'status' && ch.dataset.value === 'all');
  });
  renderSpots();
});

document.querySelectorAll('#chipsRow .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const type = chip.dataset.filter;
    const val = chip.dataset.value;

    if (type === 'status') {
      state.status = val;
      document.querySelectorAll('.chip[data-filter="status"]').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
    } else if (type === 'water') {
      if (state.water === val) {
        state.water = 'all';
        chip.classList.remove('active');
      } else {
        state.water = val;
        document.querySelectorAll('.chip[data-filter="water"]').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
      }
    } else if (type === 'photo') {
      state.onlyPhoto = !state.onlyPhoto;
      chip.classList.toggle('active', state.onlyPhoto);
    }
    renderSpots();
  });
});

document.getElementById('drawerClose').addEventListener('click', closeDrawer);
document.getElementById('fitBtn').addEventListener('click', fitAll);

document.getElementById('stripToggle').addEventListener('click', e => {
  const wrap = document.getElementById('stripWrap');
  const fabStack = document.getElementById('fabStack');
  const collapsed = wrap.classList.toggle('collapsed');
  fabStack.classList.toggle('strip-collapsed', collapsed);
  e.currentTarget.textContent = collapsed ? '▸ Список точек' : '▾ Список точек';
});

const stripEl = document.getElementById('spotsStrip');
document.getElementById('stripPrev').addEventListener('click', () => {
  stripEl.scrollBy({ left: -440, behavior: 'smooth' });
});
document.getElementById('stripNext').addEventListener('click', () => {
  stripEl.scrollBy({ left: 440, behavior: 'smooth' });
});

let isDraggingStrip = false;
let stripDragged = false;
let dragStartX = 0;
let dragStartScroll = 0;

stripEl.addEventListener('mousedown', e => {
  isDraggingStrip = true;
  stripDragged = false;
  dragStartX = e.pageX;
  dragStartScroll = stripEl.scrollLeft;
});
window.addEventListener('mouseup', () => {
  isDraggingStrip = false;
  setTimeout(() => { stripDragged = false; }, 0);
});
stripEl.addEventListener('mousemove', e => {
  if (!isDraggingStrip) return;
  const delta = e.pageX - dragStartX;
  if (Math.abs(delta) > 5) {
    e.preventDefault();
    stripDragged = true;
  }
  stripEl.scrollLeft = dragStartScroll - delta * 1.2;
});

document.getElementById('locateBtn').addEventListener('click', () => {
  if (!navigator.geolocation) {
    alert('Геолокация не поддерживается браузером');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      const { latitude, longitude } = pos.coords;
      userCoords = { lat: latitude, lng: longitude };
      if (userCircle) map.removeLayer(userCircle);
      userCircle = L.circleMarker([latitude, longitude], {
        radius: 8,
        color: '#fff',
        weight: 2,
        fillColor: '#0ea5e9',
        fillOpacity: 1
      }).addTo(map).bindPopup('Вы здесь').openPopup();
      map.flyTo([latitude, longitude], 13, { duration: 0.7 });
      renderSpots();
    },
    () => alert('Не удалось определить местоположение')
  );
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (lightbox.classList.contains('open')) {
      closeLightbox();
    } else if (activeSpotId !== null) {
      closeDrawer();
    }
  }
});

fetch('spots.json')
  .then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })
  .then(spots => {
    allSpots = Array.isArray(spots) ? spots : [];
    renderSpots();
    fitAll();
  })
  .catch(err => {
    console.error('Ошибка загрузки spots.json:', err);
    alert('Не удалось загрузить spots.json');
  });
