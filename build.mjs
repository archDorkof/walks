// Builds the static site from content/*.json into dist/.
// Run: node build.mjs   (Vercel runs this automatically on every push)
// No dependencies needed.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(ROOT, 'dist');
// The live address, used for canonical links, social previews, sitemap.xml and robots.txt.
const SITE_URL = 'https://walks.mawt.info';
const abs = (p = '') => /^https?:\/\//.test(p) ? p : SITE_URL + (p.startsWith('/') ? p : '/' + p);

// ---------- helpers ----------
const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Inline formatting after escaping: **bold**, *italic*, [text](url)
const inline = (s = '') =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g, (_, t, u) =>
      `<a href="${u}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);

// Blank lines become new paragraphs
const paras = (s = '') =>
  String(s).trim().split(/\n\s*\n/).filter(Boolean).map(p => `<p>${inline(p.trim())}</p>`).join('\n        ');

const ICONS = {
  compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9"/>',
  warning: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12" y2="17"/>',
  water: '<path d="M12 2.7s-6 6.6-6 11.3a6 6 0 0 0 12 0c0-4.7-6-11.3-6-11.3z"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.4L2.9 16.4a2 2 0 0 1 2.8-2.8L7 15"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  fire: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.3.3 1.6 1.4 2.8 2.5 2.8z"/>',
  car: '<path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><line x1="5" y1="12" x2="19" y2="12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  gate: '<rect x="3" y="4" width="18" height="16" rx="1"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="16" x2="21" y2="16"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/>',
  info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="8"/>'
};
const icon = name => `<svg viewBox="0 0 24 24">${ICONS[name] || ICONS.info}</svg>`;

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Overpass:wght@400;600;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">`;

const REVEAL_JS = `const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));`;

// Favicon and home-screen icons (assets/icons/), linked on every page.
const FAVICONS = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/assets/icons/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png">
<link rel="manifest" href="/assets/icons/site.webmanifest">
<meta name="theme-color" content="#c4672d">`;

// Vercel Web Analytics (cookieless visitor counts), on every page.
// Turn it on in the Vercel dashboard: project > Analytics > Enable.
const ANALYTICS = `<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
<script defer src="/_vercel/insights/script.js"></script>`;

// ---------- search engines and social previews ----------
const SITE_NAME = 'Bushwalks around Mudgee';
// schema.org structured data, so Google understands what each page is about.
// "<" is escaped so text can never close the script tag.
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
// Open Graph and Twitter tags for link previews on Facebook, Messenger, WhatsApp, X etc.
const socialTags = ({ type, url, title, description, image, imageAlt }) => `<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="en_AU">
<meta property="og:type" content="${type}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${image ? `<meta property="og:image" content="${esc(abs(image))}">
${imageAlt ? `<meta property="og:image:alt" content="${esc(imageAlt)}">\n` : ''}<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}`;
// The walk's start point (first point of its GPX route), for the place's map location.
function gpxStart(gpx) {
  const file = gpx && path.join(ROOT, gpx.replace(/^\//, ''));
  if (!file || !fs.existsSync(file)) return null;
  const m = /<(?:trkpt|rtept)\b[^>]*?lat="([^"]+)"[^>]*?lon="([^"]+)"/.exec(fs.readFileSync(file, 'utf8'));
  return m ? { lat: +(+m[1]).toFixed(5), lon: +(+m[2]).toFixed(5) } : null;
}
// ---------- smaller photos for small screens ----------
// tools/resize_photos.py writes resized/<slug>/<name>-<width>.jpg for each photo in media/.
// Where those copies exist, photos get a srcset so phones download a smaller file.
// A photo with no copies (e.g. just uploaded in Pages CMS) still shows at full size.
const RESIZED_WIDTHS = [480, 800, 1200]; // keep in step with WIDTHS in tools/resize_photos.py
// Pixel width of a JPEG, read from its header (after EXIF rotation, as browsers show it).
function jpegWidth(file) {
  const b = fs.readFileSync(file);
  let i = 2, rotated = false;
  while (i + 9 < b.length && b[i] === 0xff) {
    const marker = b[i + 1], len = b.readUInt16BE(i + 2);
    if (marker === 0xe1 && b.toString('latin1', i + 4, i + 8) === 'Exif') {
      const t = i + 10, le = b.toString('latin1', t, t + 2) === 'II';
      const u16 = o => le ? b.readUInt16LE(o) : b.readUInt16BE(o);
      const u32 = o => le ? b.readUInt32LE(o) : b.readUInt32BE(o);
      const ifd = t + u32(t + 4);
      for (let n = 0, c = u16(ifd); n < c; n++) {
        const e = ifd + 2 + n * 12;
        if (u16(e) === 0x0112) rotated = u16(e + 8) >= 5; // orientation 5–8 = turned 90°
      }
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return rotated ? b.readUInt16BE(i + 5) : b.readUInt16BE(i + 7);
    i += 2 + len;
  }
  return null;
}
const srcsetCache = new Map();
function srcset(src, sizes) {
  if (!src || !/^\/media\/.+\.jpe?g$/i.test(src)) return '';
  if (!srcsetCache.has(src)) {
    const file = path.join(ROOT, src);
    const base = src.replace(/^\/media\//, '/resized/').replace(/\.jpe?g$/i, '');
    const copies = RESIZED_WIDTHS.filter(w => fs.existsSync(path.join(ROOT, `${base}-${w}.jpg`)));
    const full = copies.length && fs.existsSync(file) ? jpegWidth(file) : null;
    srcsetCache.set(src, full ? [...copies.map(w => `${base}-${w}.jpg ${w}w`), `${src} ${full}w`].join(', ') : '');
  }
  const set = srcsetCache.get(src);
  return set ? ` srcset="${esc(set)}" sizes="${sizes}"` : '';
}
// How wide each kind of photo is shown, so the browser can pick a copy before the page lays out.
// The big photos at the top of each page and in the band fill most of the screen, cropped,
// so on a phone they're shown wider than the screen; they always use the full-size photo.
const SIZES = {
  stop: '(max-width: 900px) calc(100vw - 5rem), 760px',
  card: '(max-width: 720px) calc(100vw - 2.5rem), 400px'
};

const walkUrl = w => `${SITE_URL}/${w.slug}`;
function walkLd(w) {
  const start = gpxStart(w.map && w.map.gpx);
  const images = [w.hero_image, ...(w.stops || []).map(s => s.image)].filter(Boolean).map(abs);
  return jsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: w.title, item: walkUrl(w) }
        ]
      },
      {
        '@type': 'TouristAttraction',
        '@id': `${walkUrl(w)}#walk`,
        name: w.title,
        description: w.description || w.lede,
        url: walkUrl(w),
        image: [...new Set(images)],
        ...(start ? { geo: { '@type': 'GeoCoordinates', latitude: start.lat, longitude: start.lon } } : {}),
        containedInPlace: { '@type': 'Place', name: w.area ? `${w.area}, NSW` : 'Mudgee region, NSW' },
        touristType: 'Bushwalkers'
      }
    ]
  });
}

// ---------- route map ----------
// With a GPX file: an interactive NSW topo map with Hide route, Full screen map, PDF and GPX buttons.
// Without one: the static map image. Either way, download links for the files.
// Name and colour of each of the GPX's <trk> elements, in order (for per-track buttons).
// A track's colour comes from a gpx_style <color> (hex, as CalTopo writes it), if it has one.
function gpxTracks(gpx) {
  const file = path.join(ROOT, gpx.replace(/^\//, ''));
  if (!fs.existsSync(file)) return [];
  return [...fs.readFileSync(file, 'utf8').matchAll(/<trk\b[\s\S]*?<\/trk>/g)].map(t => ({
    name: ((/<name>([^<]*)<\/name>/.exec(t[0]) || [])[1] || '').trim(),
    colour: ((/<color>\s*#?([0-9a-fA-F]{6})\s*<\/color>/.exec(t[0]) || [])[1] || '')
  }));
}

function mapPanel(m) {
  if (!m || !(m.image || m.gpx)) return '';
  // With track_buttons, each named track in the GPX gets its own show/hide button
  // instead of the single Hide route button.
  const tracks = m.gpx && m.track_buttons ? gpxTracks(m.gpx) : [];
  // With one_track too, the buttons show one track at a time, starting with the first
  // (for routes that share the same tracks, where one would cover another).
  const one = tracks.length > 1 && m.one_track;
  const routeBtns = tracks.length > 1
    ? tracks.map((t, i) => `<button type="button" class="gpx route-btn track-btn" data-track="${i}" aria-pressed="${!one || i === 0}"${t.colour ? ` style="--track:#${t.colour}"` : ''}>${esc(t.name || `Track ${i + 1}`)}</button>`).join('\n        ')
    : '<button type="button" class="gpx route-btn" aria-pressed="true">Hide route</button>';
  // One PDF button. With a route toggle, it follows the toggle: the route PDF while the
  // route is shown, the blank PDF while it's hidden.
  const pdf = m.pdf || m.pdf_blank;
  const pdfBtn = pdf ? `<a class="gpx alt pdf-btn" href="${esc(pdf)}" download
          data-route="${esc(m.pdf || m.pdf_blank)}" data-blank="${esc(m.pdf_blank || m.pdf)}">Download PDF map</a>` : '';
  if (m.gpx) return `<aside class="map-panel reveal">
      <div class="topo-wrap">
        <div class="topo" data-gpx="${esc(m.gpx)}"${one ? ' data-one-track' : ''} role="region" aria-label="${esc(m.alt || 'Interactive topographic map of the route')}"></div>
        ${m.caption ? `<p class="map-caption">${esc(m.caption)}</p>` : ''}
      </div>
      <div class="downloads">
        ${routeBtns}
        <button type="button" class="gpx alt full-btn">Full screen map</button>
        ${m.image ? `<button type="button" class="gpx alt" data-full="${esc(m.image)}" data-alt="${esc(m.alt)}">View larger map</button>` : ''}
        ${pdfBtn}
        ${m.hide_gpx_download ? '' : `<a class="gpx alt" href="${esc(m.gpx)}" download>Download GPX</a>`}
      </div>
    </aside>`;
  return `<aside class="map-panel reveal">
      <figure data-full="${esc(m.image)}">
        <img src="${esc(m.image)}" alt="${esc(m.alt)}">
        ${m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}
      </figure>
      <div class="downloads">
        ${pdfBtn || `<a class="gpx alt" href="${esc(m.image)}" download>Download map</a>`}
      </div>
    </aside>`;
}

const LEAFLET_CSS = '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">';
const LEAFLET_JS = '<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>';

// NSW Spatial Services topographic basemap (CC BY 4.0) + the GPX route in ochre.
const TOPO_JS = `// Full screen: the map panel (map and route buttons) fills the screen, from the button under the
  // map or the one in its corner. iPhones can't make part of a page full screen, so there it
  // fills the browser window instead. Returns a function that fits the map to the walk's bounds.
  function fullScreen(map, el, panel) {
    const btn = panel.querySelector('.full-btn');
    const corner = L.DomUtil.create('button', 'full-corner leaflet-bar');
    corner.type = 'button';
    const Corner = L.Control.extend({ options: { position: 'topright' }, onAdd: () => { L.DomEvent.disableClickPropagation(corner); return corner; } });
    new Corner().addTo(map);
    let full = false, home = null, before = null, scrollY = 0, place = null;
    const fitHome = () => map.fitBounds(home.bounds, { padding: [24, 24], animate: false });
    const label = () => {
      btn.textContent = full ? 'Exit full screen' : 'Full screen map';
      corner.title = full ? 'Exit full screen' : 'Full screen map';
      corner.setAttribute('aria-label', corner.title);
      corner.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
        (full ? 'M6 6l12 12M18 6L6 18' : 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5') + '"/></svg>';
    };
    // The screen can change size in steps as it opens, so keep placing the map until it's touched.
    new ResizeObserver(() => { map.invalidateSize({ animate: false }); if (place) place(); }).observe(el);
    ['pointerdown', 'wheel', 'keydown'].forEach(e => el.addEventListener(e, () => { place = null; }, { capture: true, passive: true }));
    const set = on => {
      if (on === full) return;
      full = on;
      if (on) {
        const centre = map.getCenter(), zoom = map.getZoom(), area = map.getBounds();
        // Fit the whole walk, or the part being looked at if the map has been moved.
        const moved = !home || zoom !== home.zoom || !centre.equals(home.centre);
        before = { centre, zoom };
        place = moved ? () => map.fitBounds(area, { animate: false }) : fitHome;
        scrollY = window.scrollY;
      } else {
        const { centre, zoom } = before;
        place = () => map.setView(centre, zoom, { animate: false });
      }
      panel.classList.toggle('full', on);
      document.documentElement.classList.toggle('map-full', on);
      on ? map.scrollWheelZoom.enable() : map.scrollWheelZoom.disable();
      label();
      if (!on) window.scrollTo({ top: scrollY, behavior: 'instant' });
    };
    const toggle = () => {
      if (full) {
        if (document.fullscreenElement) document.exitFullscreen();
        else set(false);
      } else {
        set(true);
        panel.requestFullscreen?.().catch(() => {});
      }
    };
    btn.addEventListener('click', toggle);
    corner.addEventListener('click', toggle);
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) set(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && full && !document.fullscreenElement) set(false); });
    label();
    return bounds => { home = { bounds }; fitHome(); home.centre = map.getCenter(); home.zoom = map.getZoom(); };
  }
  document.querySelectorAll('.topo[data-gpx]').forEach(async el => {
    const map = L.map(el, { scrollWheelZoom: false });
    L.tileLayer('https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 16, maxZoom: 18,
      attribution: '&copy; <a href="https://www.spatial.nsw.gov.au" target="_blank" rel="noopener">Spatial Services NSW</a>'
    }).addTo(map);
    map.setView([-33.2, 150.1], 13);
    const panel = el.closest('.map-panel');
    const fitted = fullScreen(map, el, panel);
    // My location: the button in the corner and a short note at the bottom of the map.
    let walkArea = null;
    const note = L.DomUtil.create('div', 'here-note');
    note.setAttribute('role', 'status');
    const Note = L.Control.extend({ options: { position: 'bottomleft' }, onAdd: () => note });
    new Note().addTo(map);
    WalkLocate.add(map, { say: t => { note.textContent = t; }, walkBounds: () => walkArea, brief: true });
    const xml = new DOMParser().parseFromString(await (await fetch(el.dataset.gpx)).text(), 'application/xml');
    const pts = el => [...el.querySelectorAll('trkpt, rtept')].map(p => [+p.getAttribute('lat'), +p.getAttribute('lon')]);
    // A track's own colour (gpx_style <color>, e.g. from CalTopo), else ochre.
    const colourOf = el => { const c = (el.closest('trk')?.querySelector('color')?.textContent || '').trim().replace('#', ''); return /^[0-9a-f]{6}$/i.test(c) ? '#' + c : '#c4672d'; };
    const line = (l, c) => L.polyline(l, { color: c, weight: 5, opacity: .9 });
    const segs = [...xml.querySelectorAll('trkseg, rte')].map(s => [pts(s), colourOf(s)]).filter(([l]) => l.length > 1);
    const lines = segs.map(([l]) => l);
    const route = L.featureGroup(segs.map(([l, c]) => line(l, c)));
    // One layer per <trk>, for walks with a button per track.
    const tracks = [...xml.querySelectorAll('trk')].map(t => L.featureGroup([...t.querySelectorAll('trkseg')].map(pts).filter(l => l.length > 1).map(l => line(l, colourOf(t)))));
    const marks = L.featureGroup();
    // A waypoint's <type>label-nw</type> (w, nw, sw, e, ne, se) moves its label off the track; default is to the right.
    // A waypoint whose type also says "start" (e.g. <type>start label-se</type>) is the start marker.
    const labelPos = { w: ['left', [-4, 0]], nw: ['left', [14, -16]], sw: ['left', [14, 16]], e: ['right', [4, 0]], ne: ['right', [-14, -16]], se: ['right', [-14, 16]] };
    const wpts = [...xml.querySelectorAll('wpt')], startStyle = { radius: 7, color: '#fff', weight: 2, fillColor: '#7a3416', fillOpacity: 1 };
    if (lines.length && !wpts.some(w => /\\bstart\\b/.test(w.querySelector('type')?.textContent || '')))
      L.circleMarker(lines[0][0], startStyle).bindTooltip('Start', { permanent: true, direction: 'left', className: 'map-label' }).addTo(marks);
    wpts.forEach(w => {
      const type = w.querySelector('type')?.textContent || '', pos = (/label-(\\w+)/.exec(type) || [])[1];
      const [direction, offset] = labelPos[pos] || ['right', [0, 0]];
      L.circleMarker([+w.getAttribute('lat'), +w.getAttribute('lon')], /\\bstart\\b/.test(type) ? startStyle : { radius: 6, color: '#fff', weight: 2, fillColor: '#c4672d', fillOpacity: 1 })
        .bindTooltip(w.querySelector('name')?.textContent || '', { permanent: true, direction, offset, className: 'map-label' }).addTo(marks);
    });
    const pdf = panel.querySelector('.pdf-btn'), cap = panel.querySelector('.map-caption');
    const trackBtns = [...panel.querySelectorAll('.track-btn')];
    if (lines.length) { walkArea = L.featureGroup([route, marks]).getBounds(); fitted(walkArea); }
    const showing = show => {
      if (pdf) pdf.href = show ? pdf.dataset.route : pdf.dataset.blank;
      if (cap) cap.style.visibility = show ? '' : 'hidden';
    };
    if (trackBtns.length) {
      // A button per track: each shows or hides its own track. The markers stay.
      // With data-one-track, a button shows its own track and hides the others.
      const one = 'oneTrack' in el.dataset;
      tracks.forEach((t, i) => { if (!one || i === 0) t.addTo(map); }); marks.addTo(map);
      if (one) {
        trackBtns.forEach(b => b.addEventListener('click', () => {
          trackBtns.forEach(x => {
            const on = x === b, t = tracks[+x.dataset.track];
            if (t) on ? t.addTo(map) : t.remove();
            x.setAttribute('aria-pressed', on);
          });
        }));
        return;
      }
      trackBtns.forEach(b => b.addEventListener('click', () => {
        const show = b.getAttribute('aria-pressed') !== 'true', t = tracks[+b.dataset.track];
        if (t) show ? t.addTo(map) : t.remove();
        b.setAttribute('aria-pressed', show);
        showing(trackBtns.some(x => x.getAttribute('aria-pressed') === 'true'));
      }));
      return;
    }
    // "Hide route" removes the route, markers and labels, leaving the plain topo map.
    route.addTo(map); marks.addTo(map);
    const btn = panel.querySelector('.route-btn');
    btn.addEventListener('click', () => {
      const show = btn.getAttribute('aria-pressed') !== 'true';
      show ? (route.addTo(map), marks.addTo(map)) : (route.remove(), marks.remove());
      btn.setAttribute('aria-pressed', show);
      btn.textContent = show ? 'Hide route' : 'Show route';
      showing(show);
    });
  });`;

// Distance and climb from a GPX file, printed when the site builds (to fill in the quick facts).
function gpxStats(file) {
  const xml = fs.readFileSync(file, 'utf8');
  const segs = [...xml.matchAll(/<(trkseg|rte)\b[\s\S]*?<\/\1>/g)].map(m =>
    [...m[0].matchAll(/<(?:trkpt|rtept)\b([^>]*?)\/>|<(?:trkpt|rtept)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|rtept)>/g)].map(p => {
      const a = p[1] || p[2] || '';
      const ele = /<ele>([^<]+)<\/ele>/.exec(p[3] || '');
      return { lat: +/lat="([^"]+)"/.exec(a)[1], lon: +/lon="([^"]+)"/.exec(a)[1], ele: ele ? +ele[1] : null };
    }));
  const R = 6371000, rad = d => d * Math.PI / 180;
  let dist = 0, up = 0;
  for (const seg of segs) for (let i = 1; i < seg.length; i++) {
    const a = seg[i - 1], b = seg[i];
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    dist += 2 * R * Math.asin(Math.sqrt(h));
    if (a.ele != null && b.ele != null && b.ele > a.ele) up += b.ele - a.ele;
  }
  return { km: (dist / 1000).toFixed(1), climb: Math.round(up), hasEle: segs.some(s => s.some(p => p.ele != null)) };
}

// ---------- walk page ----------
function walkPage(w) {
  const gt = w.getting_there || {};
  const stops = (w.stops || []).map((s, i) => `
      <li class="stop${s.highlight ? ' highlight' : ''} reveal">
        <span class="dot">${i + 1}</span>
        ${s.kicker ? `<span class="kicker">${esc(s.kicker)}</span>` : ''}
        <h3>${esc(s.heading)}</h3>
        ${paras(s.text)}
        ${(s.pills || []).map(p => `<span class="stat-pill">${esc(p.label)} <b>${esc(p.value)}</b></span>`).join('\n        ')}
        ${s.image ? `<figure${s.image_tall ? ' class="tall"' : ''} data-full="${esc(s.image)}">
          <img src="${esc(s.image)}"${srcset(s.image, SIZES.stop)} alt="${esc(s.image_alt)}" loading="lazy">
          ${s.caption ? `<figcaption>${esc(s.caption)}</figcaption>` : ''}
        </figure>` : ''}
      </li>`).join('');

  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(w.title)} | ${SITE_NAME}</title>
<meta name="description" content="${esc(w.description)}">
<link rel="canonical" href="${esc(walkUrl(w))}">
${socialTags({ type: 'article', url: walkUrl(w), title: w.title, description: w.description, image: w.hero_image, imageAlt: w.hero_alt })}
${walkLd(w)}
${FAVICONS}
${ANALYTICS}
${FONTS}
${w.map && w.map.gpx ? LEAFLET_CSS : ''}
${w.map && w.map.gpx ? '<link rel="stylesheet" href="/assets/locate.css">' : ''}
<link rel="stylesheet" href="/assets/walk.css">
</head>
<body>

<header class="hero">
  <a class="back" href="/">&larr; All walks</a>
  <img src="${esc(w.hero_image)}" alt="${esc(w.hero_alt)}" fetchpriority="high">
  <div class="hero-inner">
    <span class="eyebrow">${esc(w.area)}</span>
    <h1>${esc(w.title)}</h1>
    <p class="lede">${inline(w.lede)}</p>
  </div>
  <div class="scroll-cue" aria-hidden="true"></div>
</header>

${(w.facts || []).length ? `<div class="facts reveal">
  ${w.facts.map(f => `<div class="fact"><div class="label">${esc(f.label)}</div><div class="value">${esc(f.value)}</div></div>`).join('\n  ')}
</div>` : ''}

${w.intro ? `<section>
  <p class="intro reveal">${inline(w.intro)}</p>
</section>` : ''}

<section id="getting-there">
  <div class="section-head reveal">
    <h2>Getting there</h2>
    ${gt.intro ? `<p>${inline(gt.intro)}</p>` : ''}
  </div>
  <div class="access">
    ${(gt.options || []).map(o => `<article class="card reveal">
      ${o.tag ? `<span class="tag">${esc(o.tag)}</span>` : ''}
      <h3>${esc(o.heading)}</h3>
      ${paras(o.text)}
    </article>`).join('\n    ')}
  </div>
  ${gt.note ? `<p class="note reveal">${inline(gt.note)}</p>` : ''}
</section>

<section id="the-walk">
  <div class="section-head reveal">
    <h2>The walk</h2>
    ${w.walk_intro ? `<p>${inline(w.walk_intro)}</p>` : ''}
  </div>

  <div class="route-wrap">
    <ol class="timeline">${stops}
    </ol>

    ${mapPanel(w.map)}
  </div>
</section>

${w.band && w.band.image ? `<div class="band reveal">
  <img src="${esc(w.band.image)}" alt="" aria-hidden="true" loading="lazy">
  ${w.band.quote ? `<blockquote>${esc(w.band.quote)}</blockquote>` : ''}
</div>` : ''}

<section id="before-you-go">
  <div class="section-head reveal">
    <h2>Before you go</h2>
  </div>
  <div class="tips">
    ${(w.tips || []).map(t => `<div class="tip reveal">
      <div class="icon">${icon(t.icon)}</div>
      <h3>${esc(t.heading)}</h3>
      ${paras(t.text)}
    </div>`).join('\n    ')}
  </div>
</section>

<footer>
  <div class="inner">
    <span>${esc(w.title)} · ${esc(w.area)}</span>
    <span><a href="/">&larr; All walks</a> · <a href="/map">Planning map</a> · <a href="/links">Useful links</a> · Check conditions: <a href="https://www.nationalparks.nsw.gov.au/alerts/alerts-list" target="_blank" rel="noopener">NSW National Parks alerts</a></span>
  </div>
</footer>

<div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Enlarged photo">
  <button aria-label="Close">&times;</button>
  <img alt="">
</div>

<script>
  ${REVEAL_JS}
  const lb = document.getElementById('lightbox');
  const lbImg = lb.querySelector('img');
  document.querySelectorAll('[data-full]').forEach(fig => {
    fig.addEventListener('click', () => {
      lbImg.src = fig.dataset.full;
      lbImg.alt = fig.dataset.alt || fig.querySelector('img')?.alt || '';
      lb.classList.add('open');
    });
  });
  const close = () => lb.classList.remove('open');
  lb.addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
</script>
${w.map && w.map.gpx ? `${LEAFLET_JS}
<script src="/assets/locate.js"></script>
<script>
  ${TOPO_JS}
</script>` : ''}
</body>
</html>
`;
}

// ---------- home page ----------
function homePage(site, walks, links) {
  const cards = walks.map(w => {
    const c = w.card || {};
    return `<a class="walk reveal" href="/${esc(w.slug)}">
      <div class="pic">
        <img src="${esc(c.image || w.hero_image)}"${srcset(c.image || w.hero_image, SIZES.card)} alt="${esc(c.image_alt || w.hero_alt)}" loading="lazy">
        ${c.area_tag ? `<span class="area">${esc(c.area_tag)}</span>` : ''}
      </div>
      <div class="body">
        <h3>${esc(w.title)}</h3>
        <p>${inline(c.blurb || w.lede)}</p>
        ${(c.tags || []).length ? `<div class="tags">${c.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        <span class="more">Read the walk</span>
      </div>
    </a>`;
  }).join('\n\n    ');

  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(site.site_name)} around Mudgee, NSW | mawt.info</title>
<meta name="description" content="${esc(site.meta_description)}">
<link rel="canonical" href="${SITE_URL}/">
${socialTags({ type: 'website', url: `${SITE_URL}/`, title: `${site.site_name} around Mudgee, NSW`, description: site.meta_description, image: site.hero_image, imageAlt: site.hero_alt })}
${jsonLd({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, name: SITE_NAME, url: `${SITE_URL}/`, inLanguage: 'en-AU', description: site.meta_description },
    {
      '@type': 'ItemList',
      name: site.walks_heading || 'The walks',
      itemListElement: walks.map((w, i) => ({ '@type': 'ListItem', position: i + 1, name: w.title, url: walkUrl(w) }))
    }
  ]
})}
${FAVICONS}
${ANALYTICS}
${FONTS}
<link rel="stylesheet" href="/assets/home.css">
</head>
<body>

<header class="hero">
  ${links ? '<a class="nav-link" href="/links">Useful links</a>' : ''}
  <img src="${esc(site.hero_image)}" alt="${esc(site.hero_alt)}" fetchpriority="high">
  <div class="hero-inner">
    <span class="eyebrow">${esc(site.eyebrow)}</span>
    <h1>${esc(site.title)}</h1>
    <p>${inline(site.lede)}</p>
  </div>
</header>

<section id="walks">
  <div class="section-head reveal">
    <h2>${esc(site.walks_heading)}</h2>
    <span>${walks.length} ${walks.length === 1 ? 'walk' : 'walks'} · <a class="map-link" href="/map">See them all on the map</a></span>
  </div>

  <div class="grid">
    ${cards}
    ${site.coming_soon ? `
    <div class="coming reveal">
      <div>
        <h3>More walks coming</h3>
        <p>New routes will be added here.</p>
      </div>
    </div>` : ''}
  </div>

  <div class="safety reveal">
    <div class="icon">${icon('warning')}</div>
    <div>
      <h3>${esc(site.safety_heading)}</h3>
      ${paras(site.safety_text)}
    </div>
  </div>
</section>

<footer>
  <div class="inner">
    <span>${esc(site.footer_left)}</span>
    <span>${links ? `<a href="/links">${esc(links.title)}</a> · ` : ''}${esc(site.footer_right)}</span>
  </div>
</footer>

<script>
  ${REVEAL_JS}
</script>
</body>
</html>
`;
}

// ---------- useful links page ----------
// content/links.json: groups of links, each with a name, address and a line about it.
function linksPage(lp) {
  const url = `${SITE_URL}/links`;
  const groups = (lp.groups || []).map(g => `<section class="link-group">
  <div class="section-head reveal">
    <h2>${esc(g.heading)}</h2>
    ${g.intro ? `<p>${inline(g.intro)}</p>` : ''}
  </div>
  <div class="link-grid">
    ${(g.links || []).filter(l => l.url).map(l => `<a class="link-card reveal" href="${esc(l.url)}" target="_blank" rel="noopener">
      <h3>${esc(l.name)}</h3>
      ${l.text ? `<p>${inline(l.text).replace(/<a [^>]*>|<\/a>/g, '')}</p>` : ''}
      <span class="host">${esc(l.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, ''))}</span>
    </a>`).join('\n    ')}
  </div>
</section>`).join('\n\n');

  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(lp.title)} | ${SITE_NAME}</title>
<meta name="description" content="${esc(lp.meta_description)}">
<link rel="canonical" href="${url}">
${socialTags({ type: 'website', url, title: `${lp.title} | ${SITE_NAME}`, description: lp.meta_description, image: lp.hero_image, imageAlt: lp.hero_alt })}
${jsonLd({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
    { '@type': 'ListItem', position: 2, name: lp.title, item: url }
  ]
})}
${FAVICONS}
${ANALYTICS}
${FONTS}
<link rel="stylesheet" href="/assets/home.css">
</head>
<body class="links-page">

<header class="hero short">
  <a class="nav-link left" href="/">&larr; All walks</a>
  ${lp.hero_image ? `<img src="${esc(lp.hero_image)}" alt="${esc(lp.hero_alt)}" fetchpriority="high">` : ''}
  <div class="hero-inner">
    <span class="eyebrow">${esc(lp.eyebrow)}</span>
    <h1>${esc(lp.title)}</h1>
    ${lp.lede ? `<p>${inline(lp.lede)}</p>` : ''}
  </div>
</header>

${groups}

<footer>
  <div class="inner">
    <span>${esc(lp.title)} · ${SITE_NAME}</span>
    <span><a href="/">&larr; All walks</a></span>
  </div>
</footer>

<script>
  ${REVEAL_JS}
</script>
</body>
</html>
`;
}

// ---------- planning map (/map) ----------
// A full-screen topo map with every published walk's route, for planning new walks.
// The page itself is the same for every build; assets/map.js does the work in the browser.
const MAP_COLOURS = ['#c4672d', '#1f7a8c', '#8e3b8a', '#2f7d32', '#b8264a', '#6b4f2a', '#d18a00', '#3b5bab'];
function mapPage(walks) {
  // Points of interest from content/places.json (name, lat, lon, optional note), marked on the map.
  const placesFile = path.join(ROOT, 'content/places.json');
  const places = (fs.existsSync(placesFile) ? readJSON(placesFile).places || [] : [])
    .filter(p => p && p.name && Number.isFinite(+p.lat) && Number.isFinite(+p.lon))
    .map(p => ({ name: String(p.name), note: String(p.note || ''), lat: +p.lat, lon: +p.lon }));
  const data = walks.filter(w => w.map && w.map.gpx && fs.existsSync(path.join(ROOT, w.map.gpx.replace(/^\//, ''))))
    .map((w, i) => ({
      slug: w.slug, title: w.title, area: w.area || '', gpx: w.map.gpx,
      km: gpxStats(path.join(ROOT, w.map.gpx.replace(/^\//, ''))).km,
      colour: MAP_COLOURS[i % MAP_COLOURS.length]
    }));
  const title = 'Planning map';
  const description = 'A full-screen NSW topographic map of the Mudgee region with every walk on this site, grid references and a tool for planning new routes.';
  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title} | ${SITE_NAME}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${SITE_URL}/map">
${socialTags({ type: 'website', url: `${SITE_URL}/map`, title: `${title} · ${SITE_NAME}`, description })}
${FAVICONS}
${ANALYTICS}
${FONTS}
${LEAFLET_CSS}
<link rel="stylesheet" href="/assets/locate.css">
<link rel="stylesheet" href="/assets/map.css">
</head>
<body>

<div id="map" role="region" aria-label="Topographic map of the Mudgee region showing every walk"></div>

<aside class="panel" id="panel">
  <div class="panel-head">
    <div class="titles">
      <a href="/">&larr; All walks</a>
      <h1>${title}</h1>
    </div>
    <button type="button" class="btn small" id="panel-toggle" aria-controls="panel-body" aria-expanded="true">Hide</button>
  </div>
  <div class="panel-body" id="panel-body">
    <p>Every walk on this site on the NSW topo map. Click a route for its walk, or anywhere else for the grid reference.</p>

    <h2>Walks <label class="all"><input type="checkbox" id="show-all" checked> Show all</label></h2>
    <ul class="list" id="walk-list"></ul>
    <div class="row"><button type="button" class="btn small" id="fit-all">Zoom to all walks</button></div>
${places.length ? `
    <h2>Places <label class="all"><input type="checkbox" id="show-places" checked> Show all</label></h2>
    <ul class="list" id="place-list"></ul>` : ''}

    <h2>Plan a route</h2>
    <p>Draw a line to measure a route. It's kept in this browser until you clear it.</p>
    <div class="row">
      <button type="button" class="btn" id="plan-btn" aria-pressed="false">Start drawing</button>
      <span id="plan-dist">0.00 km</span>
    </div>
    <div class="row">
      <button type="button" class="btn small" id="plan-undo">Undo point</button>
      <button type="button" class="btn small" id="plan-clear">Clear</button>
      <button type="button" class="btn small" id="plan-gpx">Download GPX</button>
    </div>

    <h2>Your GPX files</h2>
    <p>Show a route from your own device, such as a CalTopo export. It stays on your device.</p>
    <div class="row"><label class="btn small file-btn">Open a GPX file<input type="file" id="gpx-file" accept=".gpx,application/gpx+xml" multiple></label></div>
    <ul class="list" id="my-files"></ul>

    <p class="small-print">Switch to aerial photos with the layers button. The target button shows where you are and follows you as you walk (your location stays on your device). Grid references are MGA (zone 55 west of 150°&nbsp;E, zone 56 east), as on NSW topo maps. Planned distances are straight lines between points. Always carry a paper map and check <a href="https://www.nationalparks.nsw.gov.au/alerts/alerts-list" target="_blank" rel="noopener">NSW National Parks alerts</a>.</p>
  </div>
</aside>

<div class="readout" id="readout" aria-live="polite">Hover or tap the map for a grid reference</div>

<script id="walk-data" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script id="place-data" type="application/json">${JSON.stringify(places).replace(/</g, '\\u003c')}</script>
${LEAFLET_JS}
<script src="/assets/locate.js"></script>
<script src="/assets/map.js"></script>
</body>
</html>
`;
}

// ---------- build ----------
const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const slugify = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const site = readJSON(path.join(ROOT, 'content/site.json'));
const walkDir = path.join(ROOT, 'content/walks');
const walks = fs.readdirSync(walkDir)
  .filter(f => f.endsWith('.json'))
  .map(f => {
    const w = readJSON(path.join(walkDir, f));
    w.slug = slugify(w.slug || w.title || path.basename(f, '.json'));
    return w;
  })
  .filter(w => w.published !== false)
  .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.title.localeCompare(b.title));

for (const w of walks) {
  const dir = path.join(OUT, w.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), walkPage(w));
  console.log(`  built /${w.slug}/`);
  const gpx = w.map && w.map.gpx && path.join(ROOT, w.map.gpx.replace(/^\//, ''));
  if (gpx && fs.existsSync(gpx)) {
    const g = gpxStats(gpx);
    console.log(`    GPX route: ${g.km} km${g.hasEle ? `, ${g.climb} m total ascent` : ' (no elevation data)'}`);
  }
}
// The useful links page is optional: without content/links.json there's no page or links to it.
const linksFile = path.join(ROOT, 'content/links.json');
const links = fs.existsSync(linksFile) ? readJSON(linksFile) : null;
if (links) {
  fs.mkdirSync(path.join(OUT, 'links'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'links', 'index.html'), linksPage(links));
  console.log('  built /links/');
}
fs.writeFileSync(path.join(OUT, 'index.html'), homePage(site, walks, links));
console.log('  built / (home)');
fs.mkdirSync(path.join(OUT, 'map'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'map', 'index.html'), mapPage(walks));
console.log('  built /map/ (planning map)');

// sitemap.xml lists the home page, every published walk and the links page, so new walks are picked up
// by search engines automatically. robots.txt points to it.
const urls = [`${SITE_URL}/`, ...walks.map(w => `${SITE_URL}/${w.slug}`), ...(links ? [`${SITE_URL}/links`] : []), `${SITE_URL}/map`];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}
</urlset>
`);
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`);
console.log(`  built /sitemap.xml (${urls.length} pages) and /robots.txt`);

for (const d of ['assets', 'media', 'resized']) {
  if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(OUT, d), { recursive: true });
}
// Browsers also ask for /favicon.ico at the site root.
fs.copyFileSync(path.join(ROOT, 'assets/icons/favicon.ico'), path.join(OUT, 'favicon.ico'));
console.log(`Done: ${walks.length} walk(s) -> dist/`);
