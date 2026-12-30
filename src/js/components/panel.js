// One panel for everything: a side panel on a laptop, a bottom sheet on a phone.
export function createPanel(app) {
  const root = document.getElementById('panel');
  const title = document.getElementById('panel-title');
  let body = document.getElementById('panel-body');
  const back = document.getElementById('panel-back');
  const stack = [];
  let current = null;

  function show(view) {
    if (current && current !== view) current.onClose?.(); // let the old view unsubscribe (e.g. live GPS updates)
    current = view;
    title.textContent = view.title;
    // A fresh element each time, so click handlers from earlier renders can't linger and act on stale data.
    const fresh = body.cloneNode(false);
    body.replaceWith(fresh);
    body = fresh;
    view.render(body);
    body.scrollTop = 0;
    back.classList.toggle('hidden', stack.length === 0);
    root.classList.remove('hidden');
    if (!app.state.pickingStart) root.classList.remove('peek');
    document.body.classList.add('panel-open');
    document.querySelectorAll('#top-actions [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view.id));
  }

  const panel = {
    /** view: {id, title, render(el), onClose?} */
    open(view, { push = false } = {}) {
      if (push && current) stack.push(current); else stack.length = 0;
      show(view);
    },
    refresh() {
      if (!current) return;
      // Don't redraw while you're typing in the panel (it would close the phone keyboard).
      const a = document.activeElement;
      if (a && body.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'range') return;
      const y = body.scrollTop; show(current); body.scrollTop = y;
    },
    close() {
      current?.onClose?.();
      current = null; stack.length = 0;
      root.classList.add('hidden');
      document.body.classList.remove('panel-open');
      document.querySelectorAll('#top-actions [data-view]').forEach((b) => b.classList.remove('active'));
      app.emit('panel-closed');
    },
    get view() { return current; },
    peek() { root.classList.add('peek'); root.classList.remove('full'); },
  };
  back.addEventListener('click', () => { if (stack.length) show(stack.pop()); back.classList.toggle('hidden', stack.length === 0); });
  document.getElementById('panel-close').addEventListener('click', () => panel.close());
  document.getElementById('sheet-handle').addEventListener('click', () => {
    if (root.classList.contains('peek')) root.classList.remove('peek');
    else root.classList.toggle('full');
  });
  return panel;
}
