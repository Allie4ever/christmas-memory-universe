import {
  defaults, fadeVolume, listProjects, loadAlbum, maxPhotos, newAlbum, packAlbum, preparePhoto, sanitizeSettings, saveAlbum,
  unpackAlbum, validAudio, validateImageBlob
} from './album.js';
import { drawPolaroid, paintOpening, sampleArt } from './art.js';
import { mountScene } from './scene.js';
import { createGestures } from './gestures.js';
import { offlineGift } from './offline.js';

const byId = id => document.getElementById(id);
const listen = (id, name, handler) => byId(id).addEventListener(name, handler);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const opening = byId('opening'), photoModal = byId('photo-modal'), editor = byId('editor');
const letterModal = byId('letter-modal'), importModal = byId('import-modal'), audio = byId('audio');
const query = new URLSearchParams(location.search);
const projectKey = /^[a-f0-9-]{36}$/.test(query.get('project')) ? query.get('project') : 'current';
const embedded = document.getElementById('gift-snapshot');
const offline = query.has('offline');
const standalone = document.documentElement.hasAttribute('data-standalone');
const mediaUrls = new Map();
let album = newAlbum();
let viewGift = Boolean(embedded) || query.has('gift') || offline;
let openingState = 'closed', openingTimer, focusIndex = -1, focusClosing = false, spread = false;
let storageRevision = 0, writeQueue = Promise.resolve(), busy = false, sceneUpdatePending = false, toastTimer;
let audioUrl, audioAnimation = 0, audioRevision = 0, wantsPlayback = false;
const scene = mountScene(byId('stage'), () => album.settings, focusPhoto);
const gestures = createGestures(byId('camera'), byId('camera-state'), {
  transform(value) { if (!photoModal.open && !letterModal.open && !editor.open) transform(value); },
  turn(amount) { if (!photoModal.open && !letterModal.open && !editor.open) scene.turn(amount); },
  pinch() {
    if (photoModal.open) closePhoto();
    else if (!letterModal.open && !editor.open) focusPhoto(scene.nearestPhoto());
  }
});

function setGift(value, historyMode = 'replaceState') {
  value = Boolean(embedded) || value;
  viewGift = value;
  if (embedded) byId('gift-import').hidden = true;
  byId('edit').hidden = value;
  const url = new URL(location.href);
  if (value) url.searchParams.set('gift', '');
  else url.searchParams.delete('gift');
  if (!offline && standalone && location.protocol === 'file:') history[historyMode]({ gift: value }, '');
  else if (!offline) history[historyMode]({ gift: value }, '', url);
}

function updateSettings() {
  const settings = album.settings;
  document.title = settings.name || defaults.name;
  byId('album-name').textContent = settings.name || defaults.name;
  byId('envelope-to').textContent = settings.envelopeTo.replaceAll('{name}', settings.recipient);
  byId('envelope-note').textContent = settings.envelopeNote;
  byId('opening-message').textContent = settings.welcome.replaceAll('{name}', settings.recipient);
  byId('dedication').textContent = settings.dedication.replaceAll('{name}', settings.recipient);
  byId('letter-content').textContent = settings.ending.replaceAll('{name}', settings.recipient);
  byId('last-letter').hidden = !settings.endingEnabled || !settings.ending;
  byId('volume').value = byId('gift-volume').value = settings.volume;
  const [main, ...rest] = settings.greeting.replaceAll('{name}', settings.recipient).split('\n');
  const heading = byId('greeting');
  heading.textContent = main;
  if (rest.length) {
    const flourish = document.createElement('em');
    flourish.textContent = rest.join(' ');
    heading.append(flourish);
  }
  byId('focused-card').dataset.frame = settings.frame;
  if (!audio.paused) audio.volume = settings.volume;
}

function status(message) { byId('editor-status').textContent = message; }

function toast(message) {
  const element = byId('toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 4500);
}

function persist(value = album) {
  if (embedded) return Promise.resolve();
  const revision = ++storageRevision;
  const snapshot = value ? {
    settings: { ...value.settings },
    photos: value.photos.map(photo => ({ ...photo })),
    audio: value.audio
  } : null;
  const write = writeQueue.then(() => saveAlbum(snapshot, projectKey));
  writeQueue = write.catch(() => {});
  write.then(() => {
    if (revision === storageRevision && editor.open && !busy) status('Saved in this browser.');
  }, error => {
    if (revision !== storageRevision) return;
    const message = error?.name === 'QuotaExceededError'
      ? 'Browser storage is full. Export this album before closing the page.'
      : 'The browser could not save this album. Export it before closing the page.';
    status(message);
    toast(message);
  });
  return write;
}

function urlFor(photo, thumb = false) {
  if (photo.sample !== undefined) return sampleArt(photo.sample);
  const blob = thumb ? photo.thumb : photo.image;
  if (!mediaUrls.has(blob)) mediaUrls.set(blob, URL.createObjectURL(blob));
  return mediaUrls.get(blob);
}

function updatePhotos() {
  const retained = new Set(album.photos.flatMap(photo => [photo.thumb, photo.image]));
  for (const [blob, url] of mediaUrls) {
    if (retained.has(blob)) continue;
    URL.revokeObjectURL(url);
    mediaUrls.delete(blob);
  }
  scene.setPhotos(album.photos, urlFor, album.settings.frame);
  byId('browse').disabled = !album.photos.length;
  byId('clear-examples').hidden = !album.photos.some(photo => photo.sample !== undefined);
}

function schedulePhotos() {
  if (sceneUpdatePending) return;
  sceneUpdatePending = true;
  requestAnimationFrame(() => {
    sceneUpdatePending = false;
    updatePhotos();
  });
}

function configureAudio() {
  audioRevision++;
  wantsPlayback = false;
  cancelAnimationFrame(audioAnimation);
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = album.audio ? URL.createObjectURL(album.audio) : undefined;
  if (audioUrl) audio.src = audioUrl;
  byId('music-controls').hidden = !audioUrl;
  audio.muted = false;
  syncMute();
  musicLabel();
}

function musicLabel() {
  const label = !wantsPlayback ? 'Play music' : 'Pause music';
  byId('music-play').setAttribute('aria-label', label);
  byId('music-play').title = label;
  byId('music-play').textContent = label;
}

function fadeAudio(target, finish = () => {}) {
  cancelAnimationFrame(audioAnimation);
  const start = performance.now(), initial = audio.volume;
  function step(now) {
    const elapsed = now - start;
    audio.volume = fadeVolume(initial, target, elapsed);
    if (elapsed < 520) audioAnimation = requestAnimationFrame(step);
    else finish();
  }
  audioAnimation = requestAnimationFrame(step);
}

async function playMusic(reportFailure = false) {
  if (!audioUrl || wantsPlayback) return;
  const revision = ++audioRevision;
  wantsPlayback = true;
  musicLabel();
  cancelAnimationFrame(audioAnimation);
  if (audio.paused) audio.volume = 0;
  try {
    await audio.play();
    if (revision === audioRevision) fadeAudio(album.settings.volume);
  } catch {
    if (revision !== audioRevision) return;
    wantsPlayback = false;
    musicLabel();
    if (reportFailure) toast('This browser could not play the selected audio file.');
  }
}

for (const name of ['play', 'pause']) audio.addEventListener(name, musicLabel);
listen('music-play', 'click', () => {
  if (!wantsPlayback) return playMusic(true);
  audioRevision++;
  wantsPlayback = false;
  musicLabel();
  fadeAudio(0, () => audio.pause());
});
function syncMute() {
  byId('music-mute').textContent = audio.muted ? 'Unmute' : 'Mute';
  byId('music-mute').setAttribute('aria-pressed', String(audio.muted));
}
function toggleMute() {
  audio.muted = !audio.muted;
  syncMute();
}
listen('music-mute', 'click', toggleMute);
listen('gift-volume', 'input', event => {
  cancelAnimationFrame(audioAnimation);
  if (!wantsPlayback) audio.pause();
  album.settings.volume = audio.volume = Number(event.target.value);
  byId('volume').value = audio.volume;
  persist();
});

function openEnvelope() {
  if (openingState !== 'closed') return;
  openingState = 'opening';
  opening.classList.add('opening');
  playMusic();
  scene.show(true);
  openingTimer = setTimeout(() => {
    openingState = 'open';
    opening.classList.add('exit');
    opening.inert = true;
    byId('experience').inert = false;
    byId('transform').focus({ preventScroll: true });
    byId('transform').blur();
  }, reduced ? 120 : 1580);
}

function returnToEnvelope() {
  clearTimeout(openingTimer);
  closePhoto(true);
  if (letterModal.open) letterModal.close();
  transform(false);
  stopCamera();
  openingState = 'closed';
  opening.classList.remove('exit', 'opening');
  opening.inert = false;
  byId('experience').inert = true;
  scene.show(false);
}

function transform(value) {
  spread = value;
  scene.transform(value);
  byId('transform').firstChild.textContent = value ? 'Gather the tree ' : 'Explore memories ';
  byId('transform').setAttribute('aria-pressed', String(value));
}

function fillPhoto(index) {
  const photo = album.photos[index];
  focusIndex = index;
  byId('focused-image').src = urlFor(photo);
  byId('focused-image').alt = photo.title || 'Memory photo ' + (index + 1);
  byId('photo-title').textContent = photo.title || 'Untitled memory';
  byId('photo-date').textContent = photo.date;
  byId('photo-story').textContent = photo.story;
  byId('photo-index').textContent = (index + 1) + ' / ' + album.photos.length;
  byId('next').disabled = byId('previous').disabled = album.photos.length < 2;
}

function photoTransform(index) {
  const projection = scene.projections(index);
  if (!projection) return 'translateY(18px) scale(.86)';
  const box = byId('focused-card').getBoundingClientRect();
  return 'translate(' + (projection.x - box.x - box.width / 2) + 'px,' +
    (projection.y - box.y - box.height / 2) + 'px) rotate(' + projection.angle + 'rad) scale(' +
    Math.min(1, projection.w / Math.max(1, box.width)) + ')';
}

function focusPhoto(index) {
  if (index < 0 || !album.photos[index] || photoModal.open || editor.open || letterModal.open || openingState !== 'open') return;
  fillPhoto(index);
  photoModal.showModal();
  scene.pause(true);
  if (!reduced) byId('focused-card').animate([
    { transform: photoTransform(index), opacity: .45 }, { transform: 'none', opacity: 1 }
  ], { duration: 510, easing: 'cubic-bezier(.18,.74,.29,1)' });
}

function closePhoto(immediately = false) {
  if (!photoModal.open) return;
  if (immediately || reduced) {
    photoModal.close();
    focusClosing = false;
    scene.pause(false);
    return;
  }
  if (focusClosing) return;
  focusClosing = true;
  const animation = byId('focused-card').animate([
    { transform: 'none', opacity: 1 }, { transform: photoTransform(focusIndex), opacity: .06 }
  ], { duration: 365, easing: 'cubic-bezier(.4,0,.46,1)', fill: 'forwards' });
  animation.finished.then(() => {
    if (focusClosing) photoModal.close();
    animation.cancel();
    focusClosing = false;
    scene.pause(false);
  }, () => { focusClosing = false; scene.pause(false); });
}

function changePhoto(delta) {
  if (focusClosing || album.photos.length < 2) return;
  fillPhoto((focusIndex + delta + album.photos.length) % album.photos.length);
  if (!reduced) byId('focused-card').animate([
    { transform: 'translateX(' + (delta * 25) + 'px)', opacity: .25 }, { transform: 'none', opacity: 1 }
  ], { duration: 220, easing: 'ease-out' });
}

function stopCamera() {
  gestures.stop();
  byId('camera-panel').hidden = true;
  byId('camera').hidden = true;
  byId('camera-toggle').setAttribute('aria-pressed', 'false');
  byId('camera-preview').textContent = 'Show preview';
}

function openEditor() {
  if (viewGift || editor.open) return;
  renderEditor();
  editor.show();
  byId('editor-close').focus();
}

function closeEditor() {
  editor.close();
  byId('edit').focus();
}

function field(parent, options) {
  const { label, value, type = 'text', choices, min, max, step, maxLength, update } = options;
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement(choices ? 'select' : type === 'textarea' ? 'textarea' : 'input');
  if (choices) for (const [optionValue, text] of choices) input.add(new Option(text, optionValue));
  else if (type === 'textarea') input.rows = 3;
  else input.type = type;
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  if (step !== undefined) input.step = step;
  if (maxLength) input.maxLength = maxLength;
  if (type === 'checkbox') input.checked = value;
  else input.value = value;
  input.addEventListener('input', () => update(
    type === 'checkbox' ? input.checked : type === 'range' ? Number(input.value) : input.value
  ));
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}

function action(parent, label, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'plain';
  button.textContent = label;
  button.addEventListener('click', handler);
  parent.append(button);
  return button;
}

function renderEditor() {
  const texts = byId('text-settings'), visuals = byId('visual-settings');
  texts.replaceChildren();
  visuals.replaceChildren();
  status('');
  function setting(parent, key, label, type, options) {
    field(parent, {
      label, type, value: album.settings[key], ...options,
      update(value) {
        album.settings[key] = value;
        album.settings = sanitizeSettings(album.settings);
        updateSettings();
        if (key === 'frame') schedulePhotos();
        persist();
      }
    });
  }
  setting(texts, 'name', 'Album title', 'text', { maxLength: 120 });
  setting(texts, 'recipient', 'Friend’s name', 'text', { maxLength: 120 });
  setting(texts, 'envelopeTo', 'Envelope address · {name} adds their name', 'text', { maxLength: 120 });
  setting(texts, 'envelopeNote', 'Note below the envelope', 'text', { maxLength: 200 });
  setting(texts, 'welcome', 'Message inside the envelope', 'textarea', { maxLength: 280 });
  setting(texts, 'greeting', 'Main greeting', 'textarea', { maxLength: 160 });
  setting(texts, 'dedication', 'Dedication', 'textarea', { maxLength: 420 });
  setting(texts, 'endingEnabled', ' Show the final letter', 'checkbox');
  setting(texts, 'ending', 'Final letter', 'textarea', { maxLength: 5000 });
  setting(visuals, 'treeColor', 'Tree lights', 'color');
  setting(visuals, 'particleColor', 'Floating stars', 'color');
  setting(visuals, 'frame', 'Polaroid frames', 'select', { choices: [['cream', 'Cream'], ['rose', 'Rose'], ['gold', 'Gold']] });
  setting(visuals, 'speed', 'Animation speed', 'range', { min: .45, max: 1.75, step: .05 });
  setting(visuals, 'density', 'Star density', 'range', { min: .32, max: 1.35, step: .03 });
  setting(visuals, 'snow', ' Falling snow', 'checkbox');
  renderPhotoList();
}

function renderPhotoList(openId) {
  const list = byId('photo-list');
  const scrollTop = editor.scrollTop;
  list.replaceChildren();
  for (const [index, photo] of album.photos.entries()) {
    const row = document.createElement('details');
    row.className = 'photo-edit';
    row.open = photo.id === openId;
    const sum = document.createElement('summary');
    const image = new Image();
    image.loading = 'lazy';
    image.alt = '';
    image.src = urlFor(photo, true);
    const title = document.createElement('span');
    title.textContent = photo.title || 'Photo ' + (index + 1);
    sum.append(image, title);
    row.append(sum);
    const fields = document.createElement('div');
    fields.className = 'fields';
    row.append(fields);
    const positionPreview = document.createElement('canvas');
    positionPreview.className = 'crop-preview';
    positionPreview.setAttribute('aria-label', 'Polaroid crop preview');
    const previewImage = new Image();
    function preview() {
      if (!row.open) return;
      drawPolaroid(positionPreview, previewImage, photo, album.settings.frame);
    }
    previewImage.onload = preview;
    function activatePreview() { if (row.open && !previewImage.src) previewImage.src = image.src; }
    row.addEventListener('toggle', activatePreview);
    activatePreview();
    fields.append(positionPreview);
    function photoField(key, label, type, options) {
      field(fields, {
        label, type, value: photo[key], ...options,
        update(value) {
          photo[key] = value;
          if (key === 'title') title.textContent = value || 'Photo ' + (index + 1);
          if (key !== 'story' && key !== 'date') { schedulePhotos(); preview(); }
          persist();
        }
      });
    }
    photoField('title', 'Photo title', 'text', { maxLength: 150 });
    photoField('date', 'Date', 'date');
    photoField('story', 'Memory', 'textarea', { maxLength: 2000 });
    photoField('cropX', 'Crop horizontal position', 'range', { min: 0, max: 100, step: 1 });
    photoField('cropY', 'Crop vertical position', 'range', { min: 0, max: 100, step: 1 });
    photoField('cropZoom', 'Crop zoom', 'range', { min: 1, max: 2.5, step: .05 });
    const replace = field(fields, { label: 'Replace photo', type: 'file', value: '', update: () => {} });
    replace.accept = 'image/*';
    replace.addEventListener('change', () => replacePhoto(photo, replace.files[0]));
    const actions = document.createElement('div');
    actions.className = 'editor-actions';
    fields.append(actions);
    action(actions, 'Move earlier', () => movePhoto(photo.id, -1)).disabled = index === 0;
    action(actions, 'Move later', () => movePhoto(photo.id, 1)).disabled = index === album.photos.length - 1;
    action(actions, 'Delete photo', () => {
      album.photos = album.photos.filter(item => item.id !== photo.id);
      updatePhotos();
      renderPhotoList();
      persist();
    }).classList.add('danger');
    list.append(row);
  }
  if (!album.photos.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Add photos to decorate the tree.';
    list.append(empty);
  }
  editor.scrollTop = scrollTop;
}

function movePhoto(id, delta) {
  const index = album.photos.findIndex(photo => photo.id === id);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= album.photos.length) return;
  [album.photos[index], album.photos[next]] = [album.photos[next], album.photos[index]];
  updatePhotos();
  renderPhotoList(id);
  persist();
}

async function replacePhoto(photo, file) {
  if (!file || busy) return;
  busy = true;
  status('Preparing replacement photo…');
  try {
    const prepared = await preparePhoto(file);
    const index = album.photos.findIndex(current => current.id === photo.id);
    if (index < 0) return;
    const { sample, ...details } = photo;
    album.photos[index] = { ...details, image: prepared.image, thumb: prepared.thumb, width: prepared.width, height: prepared.height, cropX: 50, cropY: 50, cropZoom: 1 };
    updatePhotos();
    renderPhotoList(photo.id);
    await persist();
    status('Photo replaced.');
  } catch (error) {
    status(error.message);
  } finally {
    busy = false;
  }
}

async function addPhotos(files) {
  if (busy || !files.length) return;
  const selected = [...files].slice(0, maxPhotos - album.photos.length);
  if (!selected.length) return status('This album already has 100 photos.');
  busy = true;
  scene.show(false);
  const photos = [], failures = [];
  try {
    for (const file of selected) {
      status('Preparing photo ' + (photos.length + failures.length + 1) + ' / ' + selected.length);
      try { photos.push(await preparePhoto(file)); }
      catch (error) { failures.push(error.message); }
    }
    album.photos.push(...photos);
    updatePhotos();
    renderPhotoList();
    await persist();
    status('Added ' + photos.length + ' photo(s).' +
      (files.length > selected.length ? ' The album holds up to 100 photos.' : '') +
      (failures.length ? ' Skipped ' + failures.length + '. ' + failures[0] : ''));
  } catch {
    status('Photos are ready to export, but this browser could not save them.');
  } finally {
    busy = false;
    scene.show(openingState === 'open');
  }
}

function startImport() {
  if (editor.open) editor.close();
  byId('album-file').value = '';
  byId('import-status').textContent = '';
  byId('import-progress').hidden = true;
  if (!importModal.open) importModal.showModal();
}

async function verifyImportedPhoto(photo) {
  await validateImageBlob(photo.image);
  await validateImageBlob(photo.thumb);
}

async function importFile(file) {
  if (!file || busy) return;
  busy = true;
  const progress = byId('import-progress'), result = byId('import-status');
  progress.hidden = false;
  progress.value = 0;
  result.textContent = 'Checking album…';
  try {
    const next = await unpackAlbum(file, value => { progress.value = value; }, verifyImportedPhoto);
    try {
      await persist(next);
    } catch (error) {
      if (!standalone) throw error;
    }
    album = next;
    progress.value = 100;
    updateSettings();
    updatePhotos();
    configureAudio();
    setGift(true, 'pushState');
    importModal.close();
    returnToEnvelope();
    toast('Album imported. Open the envelope to begin.');
  } catch (error) {
    result.textContent = 'Import failed. ' + (error?.message || 'The browser could not read this album.');
  } finally {
    busy = false;
    byId('album-file').value = '';
  }
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 25000);
}

async function exportPersonalGift() {
  if (busy) return;
  busy = true;
  try {
    const snapshot = packAlbum(album);
    status('Preparing your personal gift…');
    const response = await fetch('./gift-runtime.html');
    if (!response.ok) throw new Error('Gift template unavailable. Reopen the online studio and retry.');
    const template = await response.text();
    if (!template.includes('data-standalone')) throw new Error('The gift template could not be loaded.');
    const reader = new FileReader();
    const data = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(snapshot);
    });
    const html = template.replace('</head>', () => '<script type="application/octet-stream" id="gift-snapshot">' + data + '</script></head>');
    download(new Blob([html], { type: 'text/html' }), 'Personal-Gift.html');
    status('Gift ready. Send the HTML privately. Its media can be extracted.');
  } catch (error) { status(error.message); }
  finally { busy = false; }
}

async function exportFile(asZip) {
  if (busy) return;
  busy = true;
  try {
    const file = packAlbum(album);
    if (asZip) download(await offlineGift(file, status), 'Christmas-Memory-Gift.zip');
    else download(file, 'Christmas-Memories.memoryalbum');
    status('Export ready. Send the file directly to your friend.');
  } catch (error) { status(error.message); }
  finally { busy = false; }
}

listen('open', 'click', openEnvelope);
listen('seal', 'click', openEnvelope);
listen('home', 'click', returnToEnvelope);
listen('transform', 'click', () => transform(!spread));
listen('browse', 'click', () => focusPhoto(scene.nearestPhoto()));
listen('photo-close', 'click', () => closePhoto());
photoModal.addEventListener('cancel', event => { event.preventDefault(); closePhoto(); });
photoModal.addEventListener('click', event => { if (event.target === photoModal) closePhoto(); });
listen('previous', 'click', () => changePhoto(-1));
listen('next', 'click', () => changePhoto(1));
listen('last-letter', 'click', () => letterModal.showModal());
listen('letter-close', 'click', () => letterModal.close());
listen('camera-toggle', 'click', () => {
  if (!byId('camera-panel').hidden) return stopCamera();
  byId('camera-panel').hidden = false;
  byId('camera-toggle').setAttribute('aria-pressed', 'true');
  gestures.start();
});
listen('camera-stop', 'click', stopCamera);
listen('camera-preview', 'click', () => {
  const video = byId('camera');
  video.hidden = !video.hidden;
  byId('camera-preview').textContent = video.hidden ? 'Show preview' : 'Hide preview';
});
listen('edit', 'click', openEditor);
async function refreshProjects() {
  const select = byId('project-list');
  const projects = await listProjects();
  if (!projects.some(p => p.key === 'current')) projects.push({key: 'current', name: 'Original album'});
  select.replaceChildren(...projects.map(p => new Option(p.name, p.key, false, p.key === projectKey)));
}

async function openProject(key) {
  const url = new URL(location.href);
  url.searchParams.set('project', key);
  url.searchParams.set('studio', '1');
  location.assign(url);
}

listen('projects', 'toggle', async () => {
  if (byId('projects').open) {
    try { await refreshProjects(); } catch { status('Projects could not be loaded.'); }
  }
});
listen('project-open', 'click', async () => {
  if (busy) return;
  try { await persist(); await openProject(byId('project-list').value); }
  catch { status('Save failed. Your current project is still open.'); }
});
listen('project-delete', 'click', async () => {
  const option = byId('project-list').selectedOptions[0];
  if (busy || !option) return;
  const key = option.value;
  const fallback = key === 'current' ? ' The original album will return to its sample state.' : '';
  if (!confirm('Permanently delete “' + option.text + '” and its saved content from this browser?' + fallback)) return;
  busy = true;
  try {
    await writeQueue;
    await saveAlbum(null, key);
    if (key === projectKey) {
      const next = (await listProjects())[0];
      await openProject(next?.key || 'current');
    } else {
      await refreshProjects();
      status('Project deleted.');
    }
  } catch { status('Could not finish deleting the project. Reopen the list to check its status.'); }
  finally { busy = false; }
});
listen('project-new', 'click', async () => {
  if (busy) return;
  const name = prompt('Name your new gift project')?.trim();
  if (!name) return;
  busy = true;
  try {
    await persist();
    const key = crypto.randomUUID();
    const draft = newAlbum();
    draft.settings.name = name;
    await saveAlbum(draft, key, true);
    await openProject(key);
  } catch { status('The new project could not be opened.'); }
  finally { busy = false; }
});
listen('editor-close', 'click', closeEditor);
listen('photo-files', 'change', event => {
  addPhotos(event.target.files);
  event.target.value = '';
});
listen('clear-examples', 'click', () => {
  album.photos = album.photos.filter(photo => photo.sample === undefined);
  updatePhotos();
  renderPhotoList();
  persist();
});
listen('music-file', 'change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!validAudio(file)) return status('Choose a supported audio file under 30 MB.');
  album.audio = file;
  configureAudio();
  persist();
});
listen('music-remove', 'click', () => {
  album.audio = null;
  configureAudio();
  persist();
});
listen('volume', 'input', event => {
  cancelAnimationFrame(audioAnimation);
  if (!wantsPlayback) audio.pause();
  album.settings.volume = Number(event.target.value);
  audio.volume = album.settings.volume;
  byId('gift-volume').value = audio.volume;
  persist();
});
listen('gift-mode', 'click', () => {
  closeEditor();
  setGift(true, 'pushState');
  returnToEnvelope();
});
listen('reset', 'click', async () => {
  if (busy || !confirm('Delete this album from the browser and restore the sample album?')) return;
  try {
    await persist(null);
    album = newAlbum();
    updateSettings();
    updatePhotos();
    configureAudio();
    renderEditor();
    status('Local album deleted.');
  } catch { status('The browser could not delete this album.'); }
});
listen('gift-import', 'click', startImport);
listen('editor-import', 'click', startImport);
listen('import-close', 'click', () => { if (!busy) importModal.close(); });
importModal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
listen('album-file', 'change', event => importFile(event.target.files[0]));
listen('personal-export', 'click', exportPersonalGift);
byId('personal-export').hidden = standalone;
listen('export', 'click', () => exportFile(false));
listen('offline-export', 'click', () => exportFile(true));

const dropzone = byId('dropzone');
dropzone.addEventListener('dragover', event => { event.preventDefault(); dropzone.classList.add('over'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('over'));
dropzone.addEventListener('drop', event => {
  event.preventDefault();
  dropzone.classList.remove('over');
  addPhotos(event.dataTransfer.files);
});
window.addEventListener('popstate', event => setGift(event.state?.gift ?? (new URLSearchParams(location.search).has('gift') || offline)));
window.addEventListener('pagehide', stopCamera);
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat ||
      event.target.closest('input,textarea,select,button,[contenteditable]')) return;
  if (photoModal.open) {
    if (event.key === 'ArrowLeft') changePhoto(-1);
    if (event.key === 'ArrowRight') changePhoto(1);
    return;
  }
  if (openingState !== 'open' || editor.open || importModal.open || letterModal.open) return;
  const keys = {
    ' ': () => transform(!spread),
    ArrowLeft: () => scene.turn(-.28),
    ArrowRight: () => scene.turn(.28),
    '+': () => scene.zoom(.12),
    '-': () => scene.zoom(-.12),
    Enter: () => focusPhoto(scene.nearestPhoto()),
    m: toggleMute
  };
  if (keys[event.key]) {
    event.preventDefault();
    keys[event.key]();
  }
});

paintOpening(byId('opening-stars'), () => openingState !== 'open');
byId('camera-toggle').hidden = offline || standalone;
byId('offline-export').hidden = standalone;
if ('ontouchstart' in window) byId('hint').textContent = 'Swipe to turn · Two fingers to zoom';
setGift(viewGift);
updateSettings();
updatePhotos();
try {
  if (embedded) {
    const raw = atob(embedded.textContent);
    album = await unpackAlbum(new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))]), undefined, verifyImportedPhoto);
    embedded.remove();
  } else if (offline) {
    const response = await fetch('./gift.memoryalbum');
    if (!response.ok) throw new Error('The gift album file is missing.');
    album = await unpackAlbum(await response.blob(), undefined, verifyImportedPhoto);
  } else {
    album = await loadAlbum(projectKey) || album;
  }
  updateSettings();
  updatePhotos();
  configureAudio();
} catch {
  toast(offline ? 'The offline gift could not be opened. Check the extracted files.' :
    'The browser could not restore an album. Any edits can still be exported.');
}

if (!embedded && !viewGift && query.has('studio')) {
  openingState = 'open';
  opening.classList.add('exit');
  opening.inert = true;
  byId('experience').inert = false;
  scene.show(true);
  openEditor();
}
