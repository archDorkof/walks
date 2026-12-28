// My location button and grid references, shared by the planning map (/map) and the map on
// each walk page. Your location comes from the browser and is never sent anywhere.
const WalkLocate = (() => {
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

  // ---------- my location (the browser's GPS, kept up to date as you move) ----------
  // say(text): shows a message. walkBounds(): the walk's area, if the map is for one walk.
  // brief: leave the zone and latitude/longitude out of the message (they're in the dot's popup).
  function add(map, { say, walkBounds = () => null, brief = false }) {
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
      if (!('geolocation' in navigator)) { say('This browser can’t share your location.'); return; }
      watching = follow = firstFix = true;
      setLocateState();
      say('Finding your location…');
      map.locate({ watch: true, setView: false, enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    }
    function stopLocating() {
      map.stopLocate();
      watching = follow = false;
      if (here) { here.group.remove(); here = null; }
      setLocateState();
      say(brief ? '' : 'Stopped showing your location.');
    }
    const hereText = (ll, acc) => `You are here: ${brief ? `GR ${mga(ll.lat, ll.lng).gr}` : placeText(ll)} · within ${acc < 1000 ? `${Math.round(acc)} m` : `${(acc / 1000).toFixed(1)} km`}`;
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
        // If you're well away from the walk, show the walk and you together instead.
        const walk = walkBounds();
        if (walk && !walk.pad(1).contains(e.latlng)) { follow = false; map.fitBounds(L.latLngBounds(walk.getSouthWest(), walk.getNorthEast()).extend(e.latlng), { padding: [40, 40] }); }
        else map.setView(e.latlng, Math.max(map.getZoom(), acc > 2000 ? 12 : 15));
      } else if (follow && !map.getBounds().pad(-0.2).contains(e.latlng)) {
        map.panTo(e.latlng);
      }
      say(hereText(e.latlng, acc));
      setLocateState();
    });
    map.on('locationerror', e => {
      if (!watching) return;
      if (e.code === 1) { // permission denied: stop asking
        stopLocating();
        say('Location is blocked. Allow location for walks.mawt.info in your browser or phone settings, then try again.');
      } else if (!here) {
        say(e.code === 3 ? 'Still looking for your location… GPS can take a minute under trees or in gorges.' : 'Your location isn’t available right now. Check that location services are on.');
      }
    });
    // Dragging the map stops it following you (the dot keeps updating); tap the button to re-centre.
    map.on('dragstart', () => { if (watching && follow) { follow = false; setLocateState(); } });
  }

  return { mga, placeText, add };
})();
