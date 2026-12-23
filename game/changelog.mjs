// Only the selected screenshot is requested, and only after opening the reader.
export function screenshotsFor(entry) {
  return entry.screenshots?.length ? entry.screenshots : [{ file: entry.build + '.webp', alt: entry.alt, caption: '' }];
}
export function attachChangelog(trigger) {
  const reader = document.createElement('dialog');
  reader.className = 'fishing-frame game-log';
  reader.setAttribute('aria-labelledby', 'game-log-title');
  reader.innerHTML = `
    <header><h2 id="game-log-title">Changelog</h2>
      <span class="log-scroll-cue" aria-hidden="true" hidden>More ↓</span>
      <button type="button" autofocus>Close</button>
    </header>
    <p role="status">Loading history…</p>
    <article tabindex="0" aria-label="Build notes" hidden>
      <section class="log-gallery" aria-label="Build screenshots">
      <button type="button" class="log-photo" aria-label="Enlarge screenshot" aria-haspopup="dialog">
        <img alt="" width="960" height="540">
      </button>
      <p class="log-missing" hidden>Screenshot unavailable</p>
      <p class="log-caption" aria-live="polite"></p>
      <div class="log-picture-nav" aria-label="Browse screenshots" hidden>
        <button type="button" data-picture-previous aria-label="Previous screenshot">‹</button>
        <span class="log-picture-count" aria-live="polite"></span>
        <button type="button" data-picture-next aria-label="Next screenshot">›</button>
      </div>
      </section>
      <div class="log-notes" tabindex="0" aria-label="Version details" aria-live="polite" aria-atomic="true">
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
  const close = reader.querySelector('header button');
  const photo = reader.querySelector('.log-photo');
  const [newer, older] = nav.querySelectorAll('button');
  const previousPicture = reader.querySelector('[data-picture-previous]');
  const nextPicture = reader.querySelector('[data-picture-next]');
  const pictureNav = reader.querySelector('.log-picture-nav');
  const count = reader.querySelector('.log-picture-count');
  const caption = reader.querySelector('.log-caption');
  const notes = reader.querySelector('.log-notes');
  const scrollCue = reader.querySelector('.log-scroll-cue');
  const image = photo.querySelector('img');
  const missing = reader.querySelector('.log-missing');
  const select = nav.querySelector('select');
  const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  let entries;
  let loading = false;
  let pictures = [];
  let pictureIndex = 0;
  let requestId = 0;

  function updateScrollCue() {
    if (!reader.open || article.hidden) { scrollCue.hidden = true; return; }
    const hasMore = el => el.scrollHeight - el.clientHeight - el.scrollTop > 3;
    scrollCue.hidden = !(hasMore(article) || hasMore(notes));
  }
  const refreshCue = () => requestAnimationFrame(updateScrollCue);
  article.addEventListener('scroll', refreshCue, { passive: true });
  notes.addEventListener('scroll', refreshCue, { passive: true });
  window.addEventListener('resize', refreshCue, { passive: true });

  function displayPicture(index) {
    pictureIndex = index;
    const picture = pictures[index];
    const id = ++requestId;
    previousPicture.disabled = index === 0;
    nextPicture.disabled = index === pictures.length - 1;
    if (document.activeElement === previousPicture && previousPicture.disabled) nextPicture.focus();
    if (document.activeElement === nextPicture && nextPicture.disabled) previousPicture.focus();
    count.textContent = `${index + 1} / ${pictures.length}`;
    caption.textContent = picture.caption;
    pictureNav.hidden = pictures.length < 2;
    missing.hidden = true;
    photo.hidden = false;
    photo.disabled = true;
    image.style.visibility = 'hidden';
    image.removeAttribute('src');
    image.alt = picture.alt;
    const probe = new Image();
    probe.onload = () => {
      if (id !== requestId) return;
      image.src = probe.src;
      image.style.visibility = '';
      photo.disabled = false;
      refreshCue();
    };
    probe.onerror = () => {
      if (id !== requestId) return;
      photo.hidden = true;
      missing.hidden = false;
      refreshCue();
    };
    probe.src = new URL('../assets/fishing/changelog/' + picture.file, import.meta.url);
  }

  function display(index) {
    const entry = entries[index];
    select.selectedIndex = index;
    const active = document.activeElement;
    newer.disabled = index === 0;
    older.disabled = index === entries.length - 1;
    if ((active === newer && newer.disabled) || (active === older && older.disabled)) select.focus();
    const label = entry.build === 'preview' ? 'Preview' : entry.build;
    reader.querySelector('.log-date').textContent = label + (entry.build === 'preview' ? ' · Updated ' : ' · ') + dateFormat.format(new Date(entry.date));
    reader.querySelector('h3').textContent = entry.title;
    reader.querySelector('ul').replaceChildren(...entry.notes.map(note => {
      const item = document.createElement('li');
      item.textContent = note;
      return item;
    }));
    pictures = screenshotsFor(entry);
    displayPicture(0);
    article.scrollTo({ top: 0, behavior: 'instant' });
    notes.scrollTo({ top: 0, behavior: 'instant' });
    refreshCue();
  }

  trigger.addEventListener('click', async () => {
    if (!reader.isConnected) document.body.append(reader, viewer);
    reader.showModal();
    refreshCue();
    if (entries || loading) return;
    loading = true;
    status.textContent = 'Loading history…';
    try {
      const response = await fetch(new URL('./changelog.json?v=gallery-history-preview-179', import.meta.url));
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
  const showPicture = index => {
    displayPicture(index);
    article.scrollTo({ top: 0, behavior: 'instant' });
    notes.scrollTo({ top: 0, behavior: 'instant' });
    // At extreme zoom the reader itself scrolls. On an explicit picture
    // change, bring the photo back only when the gallery is outside the view.
    if (matchMedia('(max-width: 250px)').matches) {
      const viewport = reader.getBoundingClientRect();
      const picture = photo.getBoundingClientRect();
      const controls = pictureNav.getBoundingClientRect();
      if (picture.top < viewport.top || controls.bottom > viewport.bottom) {
        reader.scrollBy({ top: picture.top - viewport.top - 12, behavior: 'instant' });
      }
    }
    refreshCue();
  };
  previousPicture.onclick = () => showPicture(pictureIndex - 1);
  nextPicture.onclick = () => showPicture(pictureIndex + 1);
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
  viewer.onclose = () => {
    article.scrollTo({ top: 0, behavior: 'instant' });
    photo.focus({ preventScroll: true });
    refreshCue();
  };
  reader.onclose = () => trigger.focus({ preventScroll: true });
}
