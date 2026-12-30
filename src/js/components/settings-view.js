// Settings: vehicle, lane speed, backups and data credits.
import { esc, toast } from '../lib/util.js';
import { download } from './lane-view.js';
import { transferView } from './share-view.js';
import { termsView } from './terms.js';

export function settingsView(app) {
  return {
    id: 'settings',
    title: 'Settings',
    render(el) {
      const s = app.state.settings;
      const m = app.officialMeta;
      el.innerHTML = `
        <h3>Your vehicle</h3>
        ${s.vehicleSet ? '' : '<div class="check-first">Enter your vehicle\'s real size – lanes that are too narrow, or have a lower height, length or weight limit, are then marked closed to you.</div>'}
        <form data-settings>
          <div class="field"><label>Width in metres, mirror to mirror</label><input type="number" step="0.01" min="1.2" max="3" name="vehicleWidth" value="${esc(s.vehicleWidth)}"></div>
          <div class="field"><label>Height in metres, including roof rack / tent</label><input type="number" step="0.01" min="1.2" max="4" name="vehicleHeight" value="${esc(s.vehicleHeight)}"></div>
          <div class="field"><label>Length in metres, including bumpers / tow bar</label><input type="number" step="0.01" min="2.5" max="8" name="vehicleLength" value="${esc(s.vehicleLength)}"></div>
          <div class="field"><label>Weight in tonnes, loaded</label><input type="number" step="0.1" min="0.5" max="7.5" name="vehicleWeight" value="${esc(s.vehicleWeight)}"></div>
          <button class="btn" type="submit">Save vehicle</button>
        </form>

        <h3>Move to your phone or another device</h3>
        <p class="small">Copies your saved lanes, notes and drives across with a QR code or a link – no account needed.</p>
        <div class="row"><button type="button" class="btn-secondary" data-act="transfer">Show QR code / send link</button></div>

        <h3>Backup</h3>
        <p class="small">Saved lanes and drives live in this browser. Export a backup file now and then and keep it in Google Drive.</p>
        <div class="row">
          <button type="button" class="btn-secondary" data-act="export">Export backup</button>
          <label class="btn-secondary">Import backup<input type="file" accept=".json" hidden data-import></label>
        </div>

        <h3>Council data</h3>
        ${m ? `<p class="small">${Object.keys(m.authorities).length} councils, downloaded ${esc(m.generated)}. Refresh monthly: in the project folder run <code>node data-pipeline/build-official.mjs</code>.</p>`
          : `<div class="check-first"><strong>Not installed yet</strong> – nothing can show green. In the project folder run <code>node data-pipeline/build-official.mjs</code>, then refresh this page.</div>`}
        <p class="small">Only lanes the council's data lists as a BOAT (with data under 2 years old and no TRO found) show green. Councils with no open data, and UCRs, stay amber – check them yourself.</p>
        <p class="small">TROs: ${app.troCount} entries from national park and council pages. A lane with no TRO listed is <strong>not</strong> proof it's open.</p>

        <h3>Terms</h3>
        <p class="small"><button type="button" class="btn-secondary" data-act="terms">Read the terms of use</button></p>

        <h3>Credits</h3>
        <p class="small muted">Lane data © OpenStreetMap contributors (ODbL). Council rights-of-way data under the Open Government Licence via rowmaps.com – see web/data/official/ATTRIBUTION.txt. Base maps: OpenFreeMap, OpenTopoMap. Routing: OSRM. Place search: Nominatim. Weather: Open-Meteo. Flood warnings: Environment Agency (contains public sector information licensed under the Open Government Licence).</p>`;
      el.querySelector('[data-settings]').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const clamp = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Number(v) || d));
        s.vehicleWidth = clamp(f.get('vehicleWidth'), 1.2, 3, 2);
        s.vehicleHeight = clamp(f.get('vehicleHeight'), 1.2, 4, 1.9);
        s.vehicleLength = clamp(f.get('vehicleLength'), 2.5, 8, 4.9);
        s.vehicleWeight = clamp(f.get('vehicleWeight'), 0.5, 7.5, 2.5);
        s.vehicleSet = true;
        app.saveSettings(); app.recompute(); toast('Settings saved');
      });
      el.querySelector('[data-act=terms]').addEventListener('click', () => app.panel.open(termsView(), { push: true }));
      el.querySelector('[data-act=transfer]').addEventListener('click', () => app.panel.open(transferView(app), { push: true }));
      el.querySelector('[data-act=export]').addEventListener('click', () => {
        const data = { app: 'fromsparks-greenlanes', version: 1, exportedAt: new Date().toISOString(), lanes: JSON.parse(app.store.exportJson()), drives: app.drives.exportAll() };
        download(`greenlanes-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
      });
      el.querySelector('[data-import]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const text = await file.text();
        let lanesText = text, drivesN = 0;
        try { const d = JSON.parse(text); if (d.lanes) { lanesText = JSON.stringify(d.lanes); drivesN = app.drives.importAll(d.drives); } } catch { /* handled below */ }
        const r = app.store.importJson(lanesText);
        toast(r.error && !drivesN ? r.error : `Imported ${r.imported} lanes and ${drivesN} drives`);
        app.emit('saved-changed');
      });
    },
  };
}
