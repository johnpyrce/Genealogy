const $ = id => document.getElementById(id);
const file = name => new URL(name, import.meta.url);
// The browser cannot restore the scroll position until the asynchronous timeline exists.
history.scrollRestoration = 'manual';

const panels = () => [...document.querySelectorAll('main details')];
const photos = () => [...document.querySelectorAll('a[data-gallery-photo]')];
let timelineReady = false;

function saveView(push = false) {
  if (!timelineReady) return;
  const state = {
    ...history.state,
    timelineView: {
      scrollY: window.scrollY,
      openPanels: panels().map(panel => panel.open),
      mapOpen: dialog.open && dialog.classList.contains('map-view'),
      photo: dialog.open && gallery ? photos().indexOf(gallery[index]) : -1,
    },
  };
  if (push === true) history.pushState(state, '');
  else history.replaceState(state, '');
}

function restoreView() {
  const view = history.state?.timelineView;
  if (!view) return false;
  panels().forEach((panel, index) => { panel.open = !!view.openPanels[index]; });
  const selected = photos()[view.photo];
  if (view.mapOpen) openMap(document.querySelector('.map-link'));
  else if (selected) openGallery(selected);
  else if (dialog.open) dialog.close();
  window.scrollTo({top: view.scrollY, behavior: 'instant'});
  return true;
}

document.addEventListener('click', event => {
  if (event.target.closest('a[href]')) saveView();
});
window.addEventListener('pagehide', () => saveView());
window.addEventListener('popstate', () => {
  if (timelineReady) restoreView();
});
window.addEventListener('pageshow', event => {
  if (event.persisted && timelineReady) restoreView();
});

const dom = (tag, text, style) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (style) el.className = style;
  return el;
};
async function read(url) {
  url.search = new URL(import.meta.url).search;
  const r = await fetch(url);
  if (!r.ok) throw Error(url + ': ' + r.status);
  return r.text();
}
function paragraph(line) {
  const element = dom('p');
  let offset = 0;
  for (const match of line.matchAll(/\[([^\]]+)\]\((\/[a-z0-9][a-z0-9/_.%-]*)\)/gi)) {
    element.append(line.slice(offset, match.index));
    const link = dom('a', match[1]);
    link.href = match[2];
    element.append(link);
    offset = match.index + match[0].length;
  }
  element.append(line.slice(offset));
  return element;
}
function parse(text) {
  const chapters = [];
  let current;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const chapter = line.startsWith('# ');
      const [date, a, b, stamp, key = date] = line.replace(/^#+ /,'').split('|').map(s => s.trim());
      current = {date, key, title: chapter ? b : a,
        stamp: chapter ? a : stamp, paragraphs: [], notes: [], events: []};
      if (chapter) chapters.push(current);
      else chapters.at(-1).events.push(current);
    } else if (line.startsWith('> ')) current.notes.push(line.slice(2));
    else current.paragraphs.push(line);
  }
  return chapters;
}
function research(keys) {
  const details = dom('details', '', 'research');
  details.append(dom('summary','Explore the evidence'));
  const content = dom('div');
  for (const key of keys) content.append($('evidence-'+key).content.cloneNode(true));
  details.append(content);
  return details;
}
const dialog = document.querySelector('dialog');
let gallery, index;
function show(items, i) {
  gallery = items;
  index = (i+items.length)%items.length;
  const link = items[index];
  $('position').textContent = (index+1)+' of '+items.length;
  $('next').disabled = $('prev').disabled = items.length===1;
  $('original').textContent = link.origin === location.origin ? 'Open document page' : 'Open in family archive';
  displayImage(link);
}
function openMap(link) {
  gallery = null;
  $('original').textContent = 'Open full-size map';
  displayImage(link);
}
function displayImage(link) {
  dialog.classList.toggle('map-view', link.matches('.map-link'));
  const caption = link.querySelector('span').textContent;
  const img = new Image();
  img.src = link.querySelector('img').src;
  img.alt = caption;
  $('image').replaceChildren(img);
  $('caption').textContent = caption;
  $('original').href = link.href;
  $('original').target = link.origin === location.origin ? '_self' : '_blank';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function openGallery(link) {
  const items = [...link.closest('.timeline-media').querySelectorAll('a[data-gallery-photo]')];
  show(items, items.indexOf(link));
}
$('chapters').addEventListener('click', event => {
  const link = event.target.closest('a[data-gallery-photo], .map-link');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  saveView();
  if (link.matches('.map-link')) openMap(link);
  else openGallery(link);
  saveView(true);
});
function stepPhoto(offset) {
  show(gallery,index+offset);
  saveView();
}
$('prev').onclick = () => stepPhoto(-1);
$('next').onclick = () => stepPhoto(1);
$('close').onclick = () => history.back();
dialog.oncancel = event => {
  event.preventDefault();
  history.back();
};
dialog.onkeydown = e => {
  if (!gallery) return;
  if (e.key==='ArrowRight') $('next').click();
  if (e.key==='ArrowLeft') $('prev').click();
};
dialog.onclick = e => {
  const r = dialog.getBoundingClientRect();
  if (e.target===dialog && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) history.back();
};
function entry(data,chapter=false) {
  const row = dom(chapter?'header':'article','',chapter?'opener':'event');
  const copy = dom('div','','copy');
  if (!chapter) {
    row.id='year-'+data.key;
    row.append(dom('time',data.date));
  }
  if (data.stamp) copy.append(dom('div',data.stamp,'eyebrow'));
  copy.append(dom(chapter?'h2':'h3', data.title));
  for (const line of data.paragraphs) copy.append(paragraph(line));
  if (data.notes.length) copy.append(research(data.notes));
  row.append(copy);
  const featured = $('featured-documents-'+data.key);
  if (data.notes.includes('arrival')) {
    const map = dom('img');
    map.className = 'journey-map';
    map.alt = 'Sophie and Stanley’s journey from Muszyna to Chicago, 1912, via Bremen, the English Channel and New York.';
    map.width = 1500;
    map.height = 790;
    map.src = file('journey-map.svg');
    const media = dom('div', '', 'timeline-media');
    const link = dom('a', '', 'map-link');
    link.href = map.src;
    link.append(map, dom('span', 'Sophie and Stanley’s journey from Muszyna to Chicago, 1912'));
    media.append(link);
    if (featured) {
      const tray = featured.content.querySelector('details').cloneNode(true);
      media.append(tray);
    }
    row.append(media);
  }
  else if (featured) row.append(featured.content.cloneNode(true));
  else row.classList.add('text-only');
  return row;
}
function render(chapters) {
  for (const chapter of chapters) {
    const section = dom('section');
    section.id = 'chapter-'+chapter.date;
    section.append(entry(chapter,true));
    for (const event of chapter.events) section.append(entry(event));
    $('chapters').append(section);
  }
  $('status').textContent = '';
}
async function start() {
  render(parse(await read(file('stories.md'))));
  const resize = ()=> {
    const header = document.querySelector('.site-header').offsetHeight;
    document.documentElement.style.scrollPaddingTop=(header+10)+'px';
  };
  resize();
  window.addEventListener('resize',resize);
  timelineReady = true;
  if (!restoreView()) $(location.hash.slice(1))?.scrollIntoView({behavior:'instant'});
}
start().catch(err=>{
  $('status').textContent='The timeline could not load. Please open the original story.';
  console.error(err);
});
