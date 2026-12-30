// Sharing a drive by link, moving saved things to another device by QR code, and opening links others send.
import qrcode from 'qrcode-generator';
import { esc, toast } from '../lib/util.js';
import { driveLink, transferLink, QR_MAX } from '../lib/share.js';

/** Hand a link to the phone's share sheet, or copy it on a laptop. */
export async function sendLink(url, title) {
  if (navigator.share) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied – paste it into a message'); }
  catch { window.prompt('Copy this link:', url); }
}

function notHostedNote(app) {
  return app.hosted && location.protocol === 'https:' ? '' : '<div class="check-first">You\'re using the copy on this computer, so this link only works here. Share from the online version to send it to someone else.</div>';
}

/** Share one drive (from Plan or Saved). */
export async function shareDrive(app, drive) {
  if (!drive.start || !drive.lanes?.length) return toast('Add a start point and at least one lane first');
  const url = await driveLink(location.href, drive);
  if (!(app.hosted && location.protocol === 'https:')) toast('This link only works on this computer – share from the online version', 5000);
  sendLink(url, drive.name || 'GreenLanes drive');
}

function qrSvg(text) {
  const qr = qrcode(0, 'L');
  qr.addData(text, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: 'QR code to open on your phone' });
}

/** Settings → Move to your phone: QR code + send link for everything saved here. */
export function transferView(app) {
  return {
    id: 'transfer',
    title: 'Move to another device',
    async render(el) {
      const saved = app.store.list();
      const drives = app.drives.list();
      if (!saved.length && !drives.length) { el.innerHTML = '<p class="empty">Nothing saved on this device yet.</p>'; return; }
      el.innerHTML = '<p class="muted">Making your link…</p>';
      const url = await transferLink(location.href, saved, drives);
      const fits = url.length <= QR_MAX;
      el.innerHTML = `
        ${notHostedNote(app)}
        <p>${saved.length} saved lanes (with your notes) and ${drives.length} drives.</p>
        ${fits ? `<div class="qr">${qrSvg(url)}</div><p class="small">Scan this with your phone's camera. It opens GreenLanes and asks before adding anything.</p>`
          : '<p class="small">That\'s too much to fit in a QR code. Use <strong>Send link</strong> – email or message it to yourself and open it on the other device – or use the backup file in Settings.</p>'}
        <div class="row"><button type="button" class="btn" data-act="send">Send link</button></div>
        <p class="small muted mt">Nothing is uploaded anywhere: everything is inside the link itself. Anyone you give the link to can see these lanes and notes.</p>`;
      el.querySelector('[data-act=send]').addEventListener('click', () => sendLink(url, 'My GreenLanes'));
    },
  };
}

/** Someone opened a shared drive link. */
export function incomingDriveView(app, drive) {
  return {
    id: 'incoming',
    title: 'Shared drive',
    render(el) {
      el.innerHTML = `
        <h3>${esc(drive.name)}</h3>
        <p>${drive.lanes.length} lanes · about ${Math.round(drive.budget / 6) / 10} h planned · starts at ${esc(drive.start.label || 'the start point')}</p>
        <div class="check-first">Legal status is worked out again on this device, using your vehicle size and today's date – it may differ from what the sender saw. Check signs on the day.</div>
        <div class="row mt">
          <button type="button" class="btn" data-act="open">Open in Plan</button>
          <button type="button" class="btn-secondary" data-act="save">Save to my drives</button>
        </div>`;
      el.addEventListener('click', (e) => {
        const a = e.target.closest('[data-act]')?.dataset.act;
        if (a === 'open') app.loadSharedDrive(drive);
        if (a === 'save') {
          const s = app.drives.save(drive);
          toast(s.ok ? 'Saved to your drives' : s.error || 'Couldn\'t save the drive');
          app.emit('saved-changed');
        }
      });
    },
  };
}

/** Someone opened a transfer link (their own lanes/drives from another device). */
export function incomingTransferView(app, { saved, drives }) {
  return {
    id: 'incoming',
    title: 'Add to this device',
    render(el) {
      const already = saved.filter((s) => app.store.has(s.lane.id)).length;
      el.innerHTML = `
        <p>This link holds <strong>${saved.length} saved lanes</strong> and <strong>${drives.length} drives</strong>.</p>
        ${already ? `<p class="small">${already} of those lanes are already saved here – their notes will be replaced by the ones in the link.</p>` : ''}
        <div class="row mt"><button type="button" class="btn" data-act="add">Add them</button><button type="button" class="btn-secondary" data-act="no">No thanks</button></div>`;
      el.addEventListener('click', (e) => {
        const a = e.target.closest('[data-act]')?.dataset.act;
        if (a === 'no') return app.panel.close();
        if (a !== 'add') return;
        let n = 0, d = 0;
        for (const { lane, meta } of saved) if (app.store.save(lane, meta).item) n++;
        for (const dr of drives) if (app.drives.save(dr).item) d++;
        toast(`Added ${n} lanes and ${d} drives`);
        app.emit('saved-changed');
        app.openView('saved');
      });
    },
  };
}
