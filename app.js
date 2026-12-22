// Центрируем карту на Клинском районе
const map = L.map('map').setView([56.39, 36.70], 11);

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

function normalizeStatus(status = '') {
  return String(status).trim().toLowerCase().replaceAll('ё', 'е');
}

function getStatusStyle(status = '') {
  const s = normalizeStatus(status);
  if (s === 'топ') return { color: '#16a34a', badgeClass: 'badge-top' };
  if (s === 'средне') return { color: '#2563eb', badgeClass: 'badge-mid' };
  if (s === 'слабо') return { color: '#ea580c', badgeClass: 'badge-low' };
  return { color: '#64748b', badgeClass: 'badge-scout' };
}
function createDotIcon(color) {
  return L.divIcon({
    className: '',
    html: `<div class="dot-marker" style="background:${color}"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10]
  });
}

const filtered = allSpots.filter(spot => {
    const spotStatus = normalizeStatus(spot.status);
    const selectedStatus = normalizeStatus(statusFilter);
    const matchesStatus = statusFilter === 'all' || spotStatus === selectedStatus;
    const text = `${spot.name || ''} ${spot.fish || ''} ${spot.water_type || ''} ${spot.notes || ''}`.toLowerCase();
    const matchesQuery = !query || text.includes(query);
    return matchesStatus && matchesQuery;
  });

  markersLayer.clearLayers();

  const filtered = allSpots.filter(spot => {
    const matchesStatus = statusFilter === 'all' || (spot.status || '') === statusFilter;
    const text = `${spot.name || ''} ${spot.fish || ''} ${spot.water_type || ''} ${spot.notes || ''}`.toLowerCase();
    const matchesQuery = !query || text.includes(query);
    return matchesStatus && matchesQuery;
  });

  filtered.forEach(spot => {
    if (spot.lat == null || spot.lng == null) return;

    const { color, badgeClass } = getStatusStyle(spot.status);
    const marker = L.marker([spot.lat, spot.lng], { icon: createDotIcon(color) }).addTo(markersLayer);

    const statusBadge = spot.status ? `<span class="badge ${badgeClass}">${spot.status}</span>` : '';
    const waterLine = spot.water_type ? `<p><b>Водоём:</b> ${spot.water_type}</p>` : '';
    const fishLine = spot.fish ? `<p><b>Рыба:</b> ${spot.fish}</p>` : '';
    const timeLine = spot.best_time ? `<p><b>Клёв:</b> ${spot.best_time}</p>` : '';
    const tackleLine = spot.tackle ? `<p><b>Снасти:</b> ${spot.tackle}</p>` : '';
    const baitLine = spot.bait ? `<p><b>Наживки:</b> ${spot.bait}</p>` : '';
    const seasonLine = spot.season ? `<p><b>Сезон:</b> ${spot.season}</p>` : '';
    const notesLine = spot.notes ? `<p><b>Заметки:</b> ${spot.notes}</p>` : '';

    const yandexUrl = spot.yandex || `https://yandex.ru/maps/?pt=${spot.lng},${spot.lat}&z=16&l=map`;
    const yandexBtn = `<a href="${yandexUrl}" target="_blank">Яндекс Карты</a>`;
    const photoBtn = spot.photo ? `<a href="${spot.photo}" target="_blank" class="photo-btn">Фото места</a>` : '';

    const popupHtml = `
      <div class="popup-card">
        <h3>${spot.name}</h3>
        ${statusBadge}
        ${waterLine}
        ${fishLine}
        ${timeLine}
        ${tackleLine}
        ${baitLine}
        ${seasonLine}
        ${notesLine}
        <p style="color:#64748b;font-size:11px;margin-top:4px">${spot.lat}, ${spot.lng}</p>
        <div class="popup-links">
          ${yandexBtn}
          ${photoBtn}
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml);
  });

  document.getElementById('countBadge').textContent = `${filtered.length} точек`;
}

// Загружаем точки из spots.json
fetch('spots.json')
  .then(r => r.json())
  .then(spots => {
    allSpots = spots;
    renderSpots();
  })
  .catch(err => {
    console.error('Ошибка загрузки spots.json:', err);
    alert('Не удалось загрузить spots.json');
  });

document.getElementById('searchInput').addEventListener('input', renderSpots);
document.getElementById('statusFilter').addEventListener('change', renderSpots);

// Кнопка «Где я»
let userCircle = null;
document.getElementById('locateBtn').addEventListener('click', () => {
  if (!navigator.geolocation) {
    alert('Геолокация не поддерживается браузером');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      const { latitude, longitude } = pos.coords;
      if (userCircle) map.removeLayer(userCircle);
      userCircle = L.circleMarker([latitude, longitude], {
        radius: 8,
        color: '#fff',
        weight: 2,
        fillColor: '#0ea5e9',
        fillOpacity: 1
      }).addTo(map).bindPopup('Вы здесь').openPopup();
      map.setView([latitude, longitude], 14);
    },
    () => alert('Не удалось определить местоположение')
  );
});
