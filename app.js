const map = L.map('map').setView([56.39, 36.70], 11);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

fetch('spots.json')
  .then(r => r.json())
  .then(spots => {
    spots.forEach(spot => {
      const photoBtn = spot.photo ? `<a href="${spot.photo}" target="_blank" class="photo-btn">Фото места</a>` : '';
      const yandexBtn = spot.yandex ? `<a href="${spot.yandex}" target="_blank">Яндекс Карты</a>` : '';
      const notesHtml = spot.notes ? `<p><b>Заметки:</b> ${spot.notes}</p>` : '';

      L.marker([spot.lat, spot.lng])
        .addTo(map)
        .bindPopup(`
          <div>
            <h3 style="margin:0 0 6px">${spot.name}</h3>
            <p style="margin:4px 0"><code>${spot.lat}, ${spot.lng}</code></p>
            ${notesHtml}
            <div class="popup-links">${yandexBtn}${photoBtn}</div>
          </div>
        `);
    });
  })
  .catch(() => alert('Не удалось загрузить spots.json'));