// Parts & workshops: vehicle-specific off-road parts from specialist brands, and businesses near you.
import { esc } from '../lib/util.js';
import { getCatalogue, vehicleById, suppliersFor, productsFor, wadingDepthMm, workshopsQuery, parseWorkshops } from '../lib/parts.js';
import { overpassJson } from '../lib/overpass.js';

const KIND_LABEL = { snorkel: 'Snorkels', lift: 'Lift kits & tyres', winch: 'Winches & recovery', protection: 'Protection', parts: 'Parts', lighting: 'Lighting', camping: 'Camping & roof tents', engine: 'Engine', tyres: 'Tyres' };

/**
 * @param needs optional [{kind, why}] from a lane or drive – shows parts for those first.
 * @param title optional heading context, e.g. the lane name
 */
export function partsView(app, needs = [], context = '') {
  return {
    id: 'parts',
    title: 'Parts & workshops',
    render(el) {
      const s = app.state.settings;
      const cat = getCatalogue();
      const v = vehicleById(s.vehicleId);
      const wading = wadingDepthMm(s);
      const kinds = needs.map((n) => n.kind);
      const products = v ? productsFor(v.id).sort((a, b) => kinds.includes(b.kind) - kinds.includes(a.kind)) : [];
      const suppliers = suppliersFor(v?.make);
      el.innerHTML = `
        ${v ? `<p><strong>${esc(v.make)} ${esc(v.model)}</strong>${wading ? ` · wading depth ${wading} mm${s.vehicleWadingMm ? ' (yours)' : ''}` : ' · wading depth not set'}</p>`
          : '<div class="check-first">Choose your vehicle in Settings to see parts that fit it.</div><button type="button" class="btn-secondary" data-act="settings">Choose my vehicle</button>'}
        ${needs.length ? `<h3>${context ? `For ${esc(context)}` : 'For this drive'}</h3><ul class="small">${needs.map((n) => `<li><strong>${esc(KIND_LABEL[n.kind] || n.kind)}:</strong> ${esc(n.why)}</li>`).join('')}</ul>` : ''}
        ${products.length ? `<h3>Parts for your ${esc(v.model)}</h3>${products.map((p) => `
          <a class="part-item${kinds.includes(p.kind) ? ' needed' : ''}" href="${esc(p.url)}" target="_blank" rel="noopener nofollow">
            <span class="chip">${esc(KIND_LABEL[p.kind] || p.kind)}</span><span>${esc(p.name)}</span></a>`).join('')}` : ''}
        <h3>${v && v.make !== 'Other' ? `${esc(v.make)} specialists` : 'All-makes specialists'}</h3>
        ${suppliers.map((x) => `
          <a class="part-item" href="${esc(x.url)}" target="_blank" rel="noopener nofollow">
            <span><strong>${esc(x.name)}</strong><span class="small muted">${esc(x.about)}</span><span class="small">${x.kinds.map((k) => esc(KIND_LABEL[k] || k)).join(' · ')}</span></span></a>`).join('') || '<p class="empty">No specialists listed for this make yet.</p>'}
        <h3>Workshops near you</h3>
        <p class="small">4x4 garages, parts shops and fabrication / welding businesses within about 40 km of the middle of the map.</p>
        <button type="button" class="btn-secondary" data-act="near">Find workshops near here</button>
        <div data-near></div>
        <p class="small muted mt">Links go to the suppliers' own sites – they aren't adverts and we don't earn from them. Always check a part fits your exact vehicle, and that fitting it is legal and declared to your insurer. Workshop listings come from OpenStreetMap and aren't checked by us. Catalogue updated ${esc(cat.updated || '')}.</p>`;
      el.querySelector('[data-act=settings]')?.addEventListener('click', () => app.openView('settings'));
      el.querySelector('[data-act=near]').addEventListener('click', async (e) => {
        const box = el.querySelector('[data-near]');
        const c = app.map.map.getCenter();
        e.target.disabled = true;
        box.innerHTML = '<p class="muted small">Searching…</p>';
        const r = await overpassJson(workshopsQuery(c.lat, c.lng, 40));
        e.target.disabled = false;
        if (!r.json) { box.innerHTML = `<p class="small">${esc(r.message)}</p>`; return; }
        const list = parseWorkshops(r.json, { lat: c.lat, lon: c.lng }).slice(0, 40);
        box.innerHTML = list.length ? list.map((w) => `
          <div class="part-item">
            <span><strong>${esc(w.name)}</strong> <span class="chip">${esc(w.kind)}</span>
            <span class="small muted">${w.town ? esc(w.town) + ' · ' : ''}${w.km} km away</span>
            <span class="small">${w.website ? `<a href="${esc(w.website)}" target="_blank" rel="noopener nofollow">website</a> · ` : ''}${w.phone ? `<a href="tel:${esc(w.phone.replace(/[^\d+]/g, ''))}">${esc(w.phone)}</a> · ` : ''}<button type="button" class="linklike" data-go="${w.lat},${w.lon}">show on map</button></span></span>
          </div>`).join('') : '<p class="empty">Nothing listed on OpenStreetMap near here – try moving the map.</p>';
      });
      el.addEventListener('click', (e) => {
        const g = e.target.closest('[data-go]');
        if (!g) return;
        const [lat, lon] = g.dataset.go.split(',').map(Number);
        app.map.map.flyTo({ center: [lon, lat], zoom: 14 });
      });
    },
  };
}
