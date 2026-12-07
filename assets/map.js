// Planning map (/map): a full-screen NSW topo map with every walk's route,
// a grid reference readout, a "plan a route" tool and a GPX viewer.
// build.mjs writes the list of walks into <script id="walk-data">.
(() => {
  const WALKS = JSON.parse(document.getElementById('walk-data').textContent);
  const $ = s => document.querySelector(s);
  const h = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  // ---------- base maps ----------
  const attribution = '&copy; <a href="https://www.spatial.nsw.gov.au" target="_blank" rel="noopener">Spatial Services NSW</a>';
  const nsw = name => L.tileLayer(`https://maps.six.nsw.gov.au/arcgis/rest/services/public/${name}/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: name === 'NSW_Topo_Map' ? 16 : 19, maxZoom: 18, attribution });
  const bases = { 'Topo map': nsw('NSW_Topo_Map'), 'Aerial photos': nsw('NSW_Imagery') };
  const map = L.map('map', { zoomControl: false, layers: [bases['Topo map']] });
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.layers(bases, null, { position: 'topright' }).addTo(map);
  L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);

  // ---------- my location (the browser's GPS, kept up to date as you move) ----------
  // Tap once: asks for your location, centres on it and follows you as you walk.
  // Drag the map and it stops following; tap again to re-centre. Tap while following to turn it off.
  let here = null, watching = false, follow = false, firstFix = false, locateBtn;
  const Locate = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const b = locateBtn = L.DomUtil.create('button', 'locate-btn leaflet-bar');
      b.type = 'button'; b.title = 'Show my location'; b.setAttribute('aria-label', 'Show my location'); b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg>';
      L.DomEvent.on(b, 'click', e => {
        L.DomEvent.stop(e);
        if (!watching) startLocating();
        else if (here && !follow) { follow = true; map.setView(here.dot.getLatLng(), Math.max(map.getZoom(), 15)); setLocateState(); }
        else stopLocating();
      });
      return b;
    }
  });
  new Locate().addTo(map);
  function setLocateState() {
    locateBtn.classList.toggle('active', watching && !!here);
    locateBtn.classList.toggle('searching', watching && !here);
    locateBtn.classList.toggle('following', watching && follow);
    locateBtn.setAttribute('aria-pressed', String(watching));
    locateBtn.title = !watching ? 'Show my location' : follow ? 'Stop showing my location' : 'Centre on my location';
    locateBtn.setAttribute('aria-label', locateBtn.title);
  }
  function startLocating() {
    if (!('geolocation' in navigator)) { setReadout('This browser can’t share your location.'); return; }
    watching = follow = firstFix = true;
    setLocateState();
    setReadout('Finding your location…');
    map.locate({ watch: true, setView: false, enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }
  function stopLocating() {
    map.stopLocate();
    watching = follow = false;
    if (here) { here.group.remove(); here = null; }
    setLocateState();
    setReadout('Stopped showing your location.');
  }
  const hereText = (ll, acc) => `You are here: ${placeText(ll)} · within ${acc < 1000 ? `${Math.round(acc)} m` : `${(acc / 1000).toFixed(1)} km`}`;
  map.on('locationfound', e => {
    if (!watching) return;
    const acc = Math.max(e.accuracy || 0, 1);
    if (!here) {
      const ring = L.circle(e.latlng, { radius: acc, color: '#1f6fb2', weight: 1, fillColor: '#1f6fb2', fillOpacity: .12, interactive: false });
      const dot = L.marker(e.latlng, { icon: L.divIcon({ className: 'here-dot', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false, zIndexOffset: 1000, title: 'You are here' });
      dot.on('click', ev => {
        L.DomEvent.stopPropagation(ev);
        const ll = dot.getLatLng();
        L.popup({ className: 'walk-pop', offset: [0, -6] }).setLatLng(ll)
          .setContent(`<span class="area">You are here</span><strong>GR ${mga(ll.lat, ll.lng).gr}</strong><span>${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}</span><span>Within about ${Math.round(ring.getRadius())} m</span>`).openOn(map);
      });
      here = { ring, dot, group: L.featureGroup([ring, dot]).addTo(map) };
    } else {
      here.ring.setLatLng(e.latlng).setRadius(acc);
      here.dot.setLatLng(e.latlng);
    }
    if (firstFix) {
      firstFix = false;
      // Centre on you, close enough in to read the map, without zooming out if you were already further in.
      map.setView(e.latlng, Math.max(map.getZoom(), acc > 2000 ? 12 : 15));
    } else if (follow && !map.getBounds().pad(-0.2).contains(e.latlng)) {
      map.panTo(e.latlng);
    }
    setReadout(hereText(e.latlng, acc));
    setLocateState();
  });
  map.on('locationerror', e => {
    if (!watching) return;
    if (e.code === 1) { // permission denied: stop asking
      stopLocating();
      setReadout('Location is blocked. Allow location for walks.mawt.info in your browser or phone settings, then try again.');
    } else if (!here) {
      setReadout(e.code === 3 ? 'Still looking for your location… GPS can take a minute under trees or in gorges.' : 'Your location isn’t available right now. Check that location services are on.');
    }
  });
  // Dragging the map stops it following you (the dot keeps updating); tap the button to re-centre.
  map.on('dragstart', () => { if (watching && follow) { follow = false; setLocateState(); } });

  // ---------- grid references (MGA2020, zone 55 west of 150°E, 56 east) ----------
  function mga(lat, lon) {
    const zone = lon < 150 ? 55 : 56, lon0 = zone * 6 - 183;
    const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
    const r = Math.PI / 180, p = lat * r, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
    const N = a / Math.sqrt(1 - e2 * s * s), T = t * t, C = ep2 * c * c, A = c * (lon - lon0) * r;
    const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p
      - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
      + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p)
      - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
    const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
    const No = k0 * (M + N * t * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24
      + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720)) + 10000000;
    const gr = v => String(Math.floor(v / 100) % 1000).padStart(3, '0');
    return { zone, E: Math.round(E), N: Math.round(No), gr: `${gr(E)} ${gr(No)}` };
  }
  const placeText = ll => {
    const g = mga(ll.lat, ll.lng);
    return `GR ${g.gr} · MGA zone ${g.zone} · ${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`;
  };
  const readout = $('#readout');
  const setReadout = t => { readout.textContent = t; };
  map.on('mousemove', e => setReadout(placeText(e.latlng)));

  // ---------- GPX ----------
  const parseGpx = text => new DOMParser().parseFromString(text, 'application/xml');
  const pts = el => [...el.querySelectorAll('trkpt, rtept')].map(p => [+p.getAttribute('lat'), +p.getAttribute('lon')]);
  const ownColour = el => { const c = (el.closest('trk')?.querySelector('color')?.textContent || '').trim().replace('#', ''); return /^[0-9a-f]{6}$/i.test(c) ? '#' + c : null; };
  // Every track or route segment in a GPX, with its own colour if it has one.
  const gpxLines = xml => [...xml.querySelectorAll('trkseg, rte')].map(s => ({ pts: pts(s), colour: ownColour(s) })).filter(s => s.pts.length > 1);
  // A line with a white edge, so it shows up on the busy topo map.
  const routeLine = (latlngs, colour, dash) => L.featureGroup([
    L.polyline(latlngs, { color: '#fff', weight: 8, opacity: .85 }),
    L.polyline(latlngs, { color: colour, weight: 4.5, opacity: 1, dashArray: dash })
  ]);

  // ---------- the walks ----------
  const list = $('#walk-list'), layers = {}, hidden = new Set(store.get('map-hidden') || []);
  let planning = false;
  const saveHidden = () => store.set('map-hidden', [...hidden]);

  WALKS.forEach(w => {
    const li = document.createElement('li');
    li.innerHTML = `<label><input type="checkbox"${hidden.has(w.slug) ? '' : ' checked'}><span class="swatch" style="--c:${w.colour}"></span><span class="name">${h(w.title)}</span></label>
      <button type="button" class="zoom" title="Zoom to ${h(w.title)}" aria-label="Zoom to ${h(w.title)}"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></button>`;
    list.append(li);
    w.li = li;
  });

  const shown = () => WALKS.filter(w => layers[w.slug] && !hidden.has(w.slug)).map(w => layers[w.slug]);
  // Leaves room for the panel, so routes aren't hidden behind it.
  const fitTo = groups => {
    if (!groups.length) return;
    const p = document.getElementById('panel'), side = !p.classList.contains('closed') && innerWidth > 700 ? p.offsetWidth + 24 : 0;
    map.fitBounds(L.featureGroup(groups).getBounds(), { paddingTopLeft: [40 + side, side ? 40 : p.offsetHeight + 24], paddingBottomRight: [60, 50], maxZoom: 15 });
  };

  const loaded = Promise.all(WALKS.map(async w => {
    try {
      const xml = parseGpx(await (await fetch(w.gpx)).text());
      const lines = gpxLines(xml);
      if (!lines.length) return;
      const g = L.featureGroup(lines.map(l => routeLine(l.pts, l.colour || w.colour)));
      L.circleMarker(lines[0].pts[0], { radius: 6, color: '#fff', weight: 2, fillColor: w.colour, fillOpacity: 1 }).addTo(g);
      g.bindTooltip(w.title, { sticky: true, className: 'map-label' });
      g.on('click', e => {
        if (planning) return; // the map adds a point to the planned route instead
        L.DomEvent.stopPropagation(e);
        L.popup({ className: 'walk-pop' }).setLatLng(e.latlng).setContent(
          `<span class="area">${h(w.area)}</span><strong>${h(w.title)}</strong>${w.km ? `<span>${w.km} km route</span>` : ''}<a href="/${w.slug}">Read the walk &rarr;</a>`
        ).openOn(map);
      });
      layers[w.slug] = g;
      if (!hidden.has(w.slug)) g.addTo(map);
    } catch { w.li.classList.add('missing'); }
  }));

  WALKS.forEach(w => {
    w.li.querySelector('input').addEventListener('change', e => {
      const g = layers[w.slug];
      if (e.target.checked) { hidden.delete(w.slug); g && g.addTo(map); }
      else { hidden.add(w.slug); g && g.remove(); }
      saveHidden(); syncAll();
    });
    w.li.querySelector('.zoom').addEventListener('click', () => {
      const g = layers[w.slug]; if (!g) return;
      if (hidden.has(w.slug)) { w.li.querySelector('input').checked = true; hidden.delete(w.slug); g.addTo(map); saveHidden(); syncAll(); }
      fitTo([g]); if (matchMedia('(max-width: 700px)').matches) setOpen(false);
    });
  });
  const all = $('#show-all');
  const syncAll = () => { all.checked = hidden.size === 0; all.indeterminate = hidden.size > 0 && hidden.size < WALKS.length; };
  all.addEventListener('change', () => {
    WALKS.forEach(w => {
      w.li.querySelector('input').checked = all.checked;
      const g = layers[w.slug];
      if (all.checked) { hidden.delete(w.slug); g && g.addTo(map); } else { hidden.add(w.slug); g && g.remove(); }
    });
    saveHidden(); syncAll();
  });
  syncAll();
  $('#fit-all').addEventListener('click', () => fitTo(shown().length ? shown() : Object.values(layers)));

  // ---------- places (content/places.json) ----------
  // Each place has its own tick box, like the walks, plus "Show all".
  const PLACES = JSON.parse(document.getElementById('place-data')?.textContent || '[]');
  const placeList = $('#place-list'), showPlaces = $('#show-places');
  // Places hidden in this browser, by name. (Before each place had its own box, one setting hid them all.)
  const hiddenPlaces = new Set(store.get('map-places-hidden-list') || (store.get('map-places-hidden') === true ? PLACES.map(p => p.name) : []));
  const savePlaces = () => store.set('map-places-hidden-list', [...hiddenPlaces]);
  const syncPlaces = () => {
    if (!showPlaces) return;
    showPlaces.checked = hiddenPlaces.size === 0;
    showPlaces.indeterminate = hiddenPlaces.size > 0 && hiddenPlaces.size < PLACES.length;
  };
  const setPlace = (p, show) => {
    show ? (hiddenPlaces.delete(p.name), p.marker.addTo(map)) : (hiddenPlaces.add(p.name), p.marker.remove());
    if (p.box) p.box.checked = show;
  };
  PLACES.forEach(p => {
    const ll = L.latLng(p.lat, p.lon);
    p.marker = L.marker(ll, { icon: L.divIcon({ className: 'place-pin', html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9] }), title: p.name })
      .bindTooltip(p.name, { permanent: true, direction: 'right', offset: [8, 0], className: 'map-label place-label' });
    p.marker.on('click', e => {
      if (planning) { plan.push(e.latlng); drawPlan(); return; }
      L.popup({ className: 'walk-pop', offset: [0, -6] }).setLatLng(ll).setContent(
        `<span class="area">Place</span><strong>${h(p.name)}</strong>${p.note ? `<span>${h(p.note)}</span>` : ''}<span>GR ${mga(p.lat, p.lon).gr} · ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span>`
      ).openOn(map);
    });
    if (!hiddenPlaces.has(p.name)) p.marker.addTo(map);
    if (placeList) {
      const li = document.createElement('li');
      li.innerHTML = `<label><input type="checkbox"${hiddenPlaces.has(p.name) ? '' : ' checked'}><span class="swatch place-swatch"></span><span class="name">${h(p.name)}</span></label><button type="button" class="zoom" title="Zoom to ${h(p.name)}" aria-label="Zoom to ${h(p.name)}"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></button>`;
      p.box = li.querySelector('input');
      p.box.addEventListener('change', () => { setPlace(p, p.box.checked); savePlaces(); syncPlaces(); });
      li.querySelector('.zoom').addEventListener('click', () => {
        if (hiddenPlaces.has(p.name)) { setPlace(p, true); savePlaces(); syncPlaces(); }
        map.setView(ll, Math.max(map.getZoom(), 14));
        if (matchMedia('(max-width: 700px)').matches) setOpen(false);
      });
      placeList.append(li);
    }
  });
  if (showPlaces) showPlaces.addEventListener('change', () => { PLACES.forEach(p => setPlace(p, showPlaces.checked)); savePlaces(); syncPlaces(); });
  syncPlaces();

  // Start where the address says (#zoom/lat/lon), else showing every walk.
  const hash = /^#(\d+)\/(-?[\d.]+)\/(-?[\d.]+)$/.exec(location.hash);
  if (hash) map.setView([+hash[2], +hash[3]], +hash[1]);
  else map.setView([-33.0, 149.9], 9);
  loaded.then(() => { if (!hash) fitTo(Object.values(layers)); });
  map.on('moveend', () => {
    const c = map.getCenter();
    history.replaceState(null, '', `#${map.getZoom()}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}`);
  });

  // ---------- plan a route ----------
  const PLAN_COLOUR = '#1f6fb2';
  let plan = (store.get('map-plan') || []).map(p => L.latLng(p));
  const planLayer = L.featureGroup().addTo(map);
  const planBtn = $('#plan-btn'), planDist = $('#plan-dist');
  const km = () => plan.reduce((d, p, i) => i ? d + map.distance(plan[i - 1], p) : 0, 0) / 1000;
  function drawPlan() {
    planLayer.clearLayers();
    if (plan.length > 1) routeLine(plan, PLAN_COLOUR, '8 6').addTo(planLayer);
    plan.forEach((p, i) => {
      const m = L.circleMarker(p, { radius: i === 0 ? 6 : 4.5, color: '#fff', weight: 2, fillColor: PLAN_COLOUR, fillOpacity: 1 }).addTo(planLayer);
      if (i === plan.length - 1 && plan.length > 1) m.bindTooltip(`${km().toFixed(2)} km`, { permanent: true, direction: 'right', offset: [6, 0], className: 'map-label plan-label' });
    });
    planDist.textContent = `${km().toFixed(2)} km`;
    $('#plan-undo').disabled = $('#plan-clear').disabled = !plan.length;
    $('#plan-gpx').disabled = plan.length < 2;
    store.set('map-plan', plan.map(p => [+p.lat.toFixed(6), +p.lng.toFixed(6)]));
  }
  function setPlanning(on) {
    planning = on;
    planBtn.setAttribute('aria-pressed', on);
    planBtn.textContent = on ? 'Stop drawing' : (plan.length ? 'Keep drawing' : 'Start drawing');
    map.getContainer().classList.toggle('planning', on);
    if (on) { map.closePopup(); setReadout('Click or tap the map to add points to your route.'); if (matchMedia('(max-width: 700px)').matches) setOpen(false); }
  }
  planBtn.addEventListener('click', () => setPlanning(!planning));
  $('#plan-undo').addEventListener('click', () => { plan.pop(); drawPlan(); });
  $('#plan-clear').addEventListener('click', () => { plan = []; drawPlan(); setPlanning(false); });
  $('#plan-gpx').addEventListener('click', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="walks.mawt.info" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Planned route</name><trkseg>
${plan.map(p => `    <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}"/>`).join('\n')}
  </trkseg></trk>
</gpx>
`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
    a.download = 'planned-route.gpx';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  drawPlan(); setPlanning(false);

  // Clicking the map: adds a point while drawing, otherwise shows the grid reference there.
  map.on('click', e => {
    if (planning) { plan.push(e.latlng); drawPlan(); return; }
    setReadout(placeText(e.latlng));
    L.popup({ className: 'walk-pop' }).setLatLng(e.latlng)
      .setContent(`<strong>GR ${mga(e.latlng.lat, e.latlng.lng).gr}</strong><span>${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}</span>`).openOn(map);
  });

  // ---------- open a GPX file from this device (nothing is uploaded) ----------
  const mine = $('#my-files');
  $('#gpx-file').addEventListener('change', async e => {
    for (const file of e.target.files) {
      const lines = gpxLines(parseGpx(await file.text()));
      const li = document.createElement('li');
      if (!lines.length) { li.innerHTML = `<span class="name">${file.name.replace(/</g, '&lt;')}: no route found</span>`; mine.append(li); continue; }
      const g = L.featureGroup(lines.map(l => routeLine(l.pts, l.colour || '#7b3fa0'))).addTo(map);
      g.bindTooltip(file.name, { sticky: true, className: 'map-label' });
      li.innerHTML = `<span class="swatch" style="--c:${lines[0].colour || '#7b3fa0'}"></span><span class="name"></span><button type="button" class="zoom" aria-label="Remove">&times;</button>`;
      li.querySelector('.name').textContent = file.name;
      li.querySelector('.zoom').addEventListener('click', () => { g.remove(); li.remove(); });
      mine.append(li);
      fitTo([g]);
    }
    e.target.value = '';
  });

  // ---------- panel (folds away on phones) ----------
  const panel = $('#panel'), toggle = $('#panel-toggle');
  function setOpen(open) {
    panel.classList.toggle('closed', !open);
    toggle.setAttribute('aria-expanded', open);
    toggle.textContent = open ? 'Hide' : 'Walks & tools';
  }
  toggle.addEventListener('click', () => setOpen(panel.classList.contains('closed')));
  setOpen(!matchMedia('(max-width: 700px)').matches);
})();
