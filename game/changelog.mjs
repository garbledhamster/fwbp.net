// One entry and one screenshot at a time. No archive requests during game startup.
export function attachChangelog(trigger) {
  const reader = document.createElement('dialog');
  reader.className = 'fishing-frame game-log';
  reader.setAttribute('aria-labelledby', 'game-log-title');
  reader.innerHTML = `
    <header><h2 id="game-log-title">Changelog</h2>
      <button type="button" autofocus>Close</button>
    </header>
    <p role="status">Loading history…</p>
    <article tabindex="0" aria-label="Build notes" hidden>
      <button type="button" class="log-photo" aria-label="Enlarge screenshot" aria-haspopup="dialog">
        <img alt="" width="960" height="540">
      </button>
      <p class="log-missing" hidden>Screenshot unavailable</p>
      <div aria-live="polite" aria-atomic="true">
        <p class="log-date"></p>
        <h3></h3>
        <ul></ul>
      </div>
    </article>
    <nav aria-label="Browse builds" hidden>
      <button type="button">Newer</button>
      <select aria-label="Build"></select>
      <button type="button">Older</button>
    </nav>`;
  const viewer = document.createElement('dialog');
  viewer.className = 'log-viewer';
  viewer.setAttribute('aria-label', 'Screenshot');
  viewer.innerHTML = `
    <div tabindex="0" aria-label="Screenshot detail"><img alt=""></div>
    <div><button type="button" aria-pressed="false">Zoom</button>
      <button type="button" autofocus>Back</button></div>`;
  const [zoom, back] = viewer.querySelectorAll('button');
  const detail = viewer.firstElementChild;
  const status = reader.querySelector('[role=status]');
  const article = reader.querySelector('article');
  const nav = reader.querySelector('nav');
  const [close, photo, newer, older] = reader.querySelectorAll('button');
  const image = photo.querySelector('img');
  const missing = reader.querySelector('.log-missing');
  const select = nav.querySelector('select');
  const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  let entries;
  let loading = false;

  function display(index) {
    const entry = entries[index];
    select.selectedIndex = index;
    const active = document.activeElement;
    newer.disabled = index === 0;
    older.disabled = index === entries.length - 1;
    if ((active === newer && newer.disabled) || (active === older && older.disabled)) select.focus();
    const label = entry.build === 'preview' ? 'Preview' : entry.build;
    reader.querySelector('.log-date').textContent = label + ' · ' + dateFormat.format(new Date(entry.date));
    reader.querySelector('h3').textContent = entry.title;
    reader.querySelector('ul').replaceChildren(...entry.notes.map(note => {
      const item = document.createElement('li');
      item.textContent = note;
      return item;
    }));
    missing.hidden = true;
    photo.hidden = false;
    // A slow download must never leave the previous build visible under new notes.
    photo.disabled = true;
    image.style.visibility = 'hidden';
    image.alt = entry.alt;
    image.src = new URL('../assets/fishing/changelog/' + entry.build + '.webp', import.meta.url);
    article.scrollTop = 0;
  }

  trigger.addEventListener('click', async () => {
    if (!reader.isConnected) document.body.append(reader, viewer);
    reader.showModal();
    if (entries || loading) return;
    loading = true;
    status.textContent = 'Loading history…';
    try {
      const response = await fetch(new URL('./changelog.json?v=v102', import.meta.url));
      if (!response.ok) throw new Error('Archive unavailable');
      const data = await response.json();
      // Dates are the publication commits. Several builds can share a day.
      const groups = new Map();
      for (const { build, date } of data) {
        if (!groups.has(date)) {
          const group = document.createElement('optgroup');
          group.label = dateFormat.format(new Date(date));
          groups.set(date, group);
        }
        groups.get(date).append(new Option(build === 'preview' ? 'Preview' : build, build));
      }
      select.replaceChildren(...groups.values());
      entries = data;
      status.hidden = true;
      article.hidden = nav.hidden = false;
      display(0);
    } catch {
      status.textContent = 'History unavailable. Close and reopen to try again.';
    } finally {
      loading = false;
    }
  });
  close.onclick = () => reader.close();
  newer.onclick = () => display(select.selectedIndex - 1);
  older.onclick = () => display(select.selectedIndex + 1);
  select.onchange = () => display(select.selectedIndex);
  image.onload = () => {
    photo.disabled = false;
    image.style.visibility = '';
  };
  image.onerror = () => {
    photo.hidden = true;
    missing.hidden = false;
  };
  photo.onclick = () => {
    const full = viewer.querySelector('img');
    full.alt = image.alt;
    full.src = image.src;
    detail.classList.remove('zoomed');
    zoom.setAttribute('aria-pressed', 'false');
    viewer.showModal();
  };
  zoom.onclick = () => {
    const enlarged = detail.classList.toggle('zoomed');
    zoom.setAttribute('aria-pressed', String(enlarged));
    if (enlarged) {
      detail.scrollLeft = (detail.scrollWidth - detail.clientWidth) / 2;
      detail.scrollTop = (detail.scrollHeight - detail.clientHeight) / 2;
      detail.focus();
    }
  };
  back.onclick = () => viewer.close();
  viewer.onclose = () => photo.focus({ preventScroll: true });
  reader.onclose = () => trigger.focus({ preventScroll: true });
}
