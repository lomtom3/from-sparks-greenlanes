// Write a public journal post about a drive: text, photos and the route, saved as one file for web/posts/.
import { esc, toast } from '../lib/util.js';
import { download } from './lane-view.js';
import { encode, packDrive } from '../lib/share.js';
import { slugify, POST_VERSION } from '../lib/journal.js';

async function toJpeg(file, max, q) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}

/** drive: {name, start, laneIds, lanes, budget}; result: built drive (for stats) */
export function postView(app, drive, result) {
  let photos = []; // {src, thumb, caption}
  return {
    id: 'post',
    title: 'Write a journal post',
    render(el) {
      const today = new Date().toISOString().slice(0, 10);
      el.innerHTML = `
        <p class="small">Turn this drive into a public post for the GreenLanes journal. Anyone can read it and open the route – it's re-checked on their device.</p>
        <div class="check-first">Only publish lanes you've driven legally. Don't include anything private (home address, number plates, people who haven't agreed).</div>
        <form data-post>
          <div class="field"><label>Title</label><input name="title" required maxlength="120" value="${esc(drive.name || '')}" placeholder="Frosty Sunday on the Ridgeway"></div>
          <div class="report-grid">
            <div class="field"><label>Date driven</label><input type="date" name="date" value="${today}" max="${today}"></div>
            <div class="field"><label>Area</label><input name="area" maxlength="80" placeholder="Salisbury Plain"></div>
          </div>
          <div class="field"><label>Vehicle</label><input name="vehicle" maxlength="80" placeholder="VW Touareg 7P on AT tyres"></div>
          <div class="field"><label>Write-up</label><textarea name="body" rows="10" placeholder="How it went, conditions, highlights, anything to watch for.&#10;&#10;Blank line = new paragraph. ## at the start = heading. **bold**."></textarea></div>
          <div class="post-photos" data-photos></div>
          <div class="row">
            <label class="btn-secondary">📷 Add photos<input type="file" accept="image/*" multiple hidden data-photo-input></label>
            <button class="btn" type="submit">Download post file</button>
          </div>
          <p class="small muted mt">This saves one file. To publish it, put it in the project's <code>web/posts</code> folder (or send it to Claude) and push to GitHub.</p>
        </form>`;
      const photosEl = el.querySelector('[data-photos]');
      const draw = () => {
        photosEl.innerHTML = photos.map((p, i) => `<figure><img src="${p.thumb}" alt=""><input class="caption" data-cap="${i}" placeholder="Caption" value="${esc(p.caption)}"><button type="button" data-del="${i}" aria-label="Remove photo">×</button></figure>`).join('');
      };
      el.querySelector('[data-photo-input]').addEventListener('change', async (e) => {
        for (const f of [...e.target.files].slice(0, 12 - photos.length)) {
          try { photos.push({ src: await toJpeg(f, 1400, 0.78), thumb: await toJpeg(f, 480, 0.7), caption: '' }); } catch { toast('Couldn\'t read that photo'); }
        }
        e.target.value = '';
        draw();
      });
      photosEl.addEventListener('input', (e) => { const i = e.target.dataset.cap; if (i !== undefined) photos[+i].caption = e.target.value; });
      photosEl.addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { photos.splice(+b.dataset.del, 1); draw(); } });
      el.querySelector('form[data-post]').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const title = String(f.get('title') || '').trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(f.get('date')) ? f.get('date') : today;
        if (!title) return toast('Give the post a title');
        const slug = slugify(title, date);
        const post = {
          v: POST_VERSION, slug, title, date,
          area: String(f.get('area') || ''), vehicle: String(f.get('vehicle') || ''), body: String(f.get('body') || ''),
          photos: photos.map(({ src, caption }) => ({ src, caption })), thumb: photos[0]?.thumb || '',
          route: await encode(packDrive({ ...drive, name: title })),
          stats: result ? { lanes: drive.lanes.length, laneKm: Math.round(result.laneKm * 10) / 10, hours: Math.round(result.totalMinutes / 6) / 10 } : null,
        };
        download(`${slug}.json`, JSON.stringify(post), 'application/json');
        toast('Post file saved – put it in web/posts and push to publish');
      });
    },
  };
}
