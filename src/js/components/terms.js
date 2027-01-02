// Terms of use: shown on first visit and must be accepted before the map is used. Also readable from Settings.
import { esc } from '../lib/util.js';

export const TERMS_VERSION = '2026-12-31';
const KEY = 'greenlanes:terms';

export const TERMS_HTML = `
  <p><strong>Please read before using GreenLanes.</strong> By ticking the box you agree to these terms.</p>
  <ol>
    <li><strong>Information only, not legal advice.</strong> Lane status (green, amber, red) is worked out automatically from council rights-of-way data, OpenStreetMap and lists of Traffic Regulation Orders (TROs). These sources can be incomplete, out of date or wrong. GreenLanes is not the official Definitive Map or List of Streets.</li>
    <li><strong>You are responsible for checking a lane is legal and open</strong> before you drive it: check the council's Definitive Map or List of Streets, current and seasonal TROs, and the signs on site. Signs and the council's records always take priority over this app.</li>
    <li><strong>You are responsible for your vehicle and your driving.</strong> Your vehicle must be road legal (taxed, MOT'd and insured) and driven within the law, the Highway Code and your own ability.</li>
    <li><strong>Conditions and safety.</strong> Difficulty, "vehicle needed", widths, fords and weather are estimates. Never enter water you can't see the bottom of or judge the depth and flow of. Flood warnings, weather forecasts and ford depths can change quickly. If in doubt, turn back.</li>
    <li><strong>Respect the lanes and other users.</strong> Give way to walkers, horse riders and cyclists, stay on the lane, and avoid soft lanes in wet weather – damage leads to closures.</li>
    <li><strong>Shared routes, links and reports are not checked.</strong> Anything someone else sends you or publishes is their opinion on the day; it is re-checked against the data on your device but may still be wrong.</li>
    <li><strong>Limits of responsibility.</strong> As far as the law allows, From Sparks is not liable for any fine, prosecution, damage to vehicles or property, injury, or other loss arising from using this app or relying on its information. Nothing in these terms limits liability that cannot be limited by law.</li>
    <li><strong>Stay on the lane.</strong> Driving a motor vehicle off the legal line of a byway or road, or on a footpath, bridleway or restricted byway, is an offence (Road Traffic Act 1988 s.34). A snorkel or other modification does not make deeper water safe.</li>
    <li><strong>Your data and privacy.</strong> GreenLanes has no accounts and keeps no database of users: lanes, notes, drives, reports and photos you save stay in this browser on this device. To work, the app sends the area of the map you're looking at (and, when you use them, your start point or location) to these services: OpenStreetMap / Overpass (lanes), OpenFreeMap and OpenTopoMap (maps), Nominatim (place search), OSRM (road routing), Open-Meteo (weather), the Environment Agency (flood warnings), and YouTube (video thumbnails). Directions buttons open Google Maps or Waze, which have their own privacy policies. Share links contain the route and any notes you include – anyone with the link can see them. Recording a drive uses your device's location only while recording.</li>
    <li><strong>Supplier links.</strong> Parts suppliers and workshops are listed to help you; we are not paid for them and don't endorse them. Workshop listings come from OpenStreetMap and are unchecked. Always check a part fits and that modifications are legal and declared to your insurer.</li>
    <li><strong>Who runs GreenLanes.</strong> GreenLanes is run by From Sparks. Questions or corrections: open an issue at github.com/lomtom3/from-sparks-greenlanes.</li>
    <li>These terms may change; you'll be asked to accept again if they do. They are governed by the law of England and Wales.</li>
  </ol>`;

export function termsAccepted(storage = window.localStorage) {
  try { return storage.getItem(KEY) === TERMS_VERSION; } catch { return false; }
}

/** Shows the terms over the whole app until accepted. Resolves once accepted. */
export function requireTerms(storage = window.localStorage) {
  if (termsAccepted(storage)) return Promise.resolve();
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'terms-gate';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'terms-title');
    wrap.innerHTML = `
      <div class="terms-box">
        <h2 id="terms-title">Terms of use</h2>
        <div class="terms-text">${TERMS_HTML}</div>
        <label class="check"><input type="checkbox" data-agree> I have read and accept these terms, and I'll check every lane is legal and safe before driving it.</label>
        <button type="button" class="btn" data-enter disabled>Enter GreenLanes</button>
        <p class="small muted">Version ${esc(TERMS_VERSION)}</p>
      </div>`;
    document.body.appendChild(wrap);
    const box = wrap.querySelector('[data-agree]');
    const go = wrap.querySelector('[data-enter]');
    box.addEventListener('change', () => { go.disabled = !box.checked; });
    go.addEventListener('click', () => {
      try { storage.setItem(KEY, TERMS_VERSION); } catch { /* private mode: ask again next time */ }
      wrap.remove();
      resolve();
    });
    box.focus();
  });
}

export function termsView() {
  return { id: 'terms', title: 'Terms of use', render(el) { el.innerHTML = `<div class="terms-text">${TERMS_HTML}</div><p class="small muted">Version ${esc(TERMS_VERSION)}</p>`; } };
}
