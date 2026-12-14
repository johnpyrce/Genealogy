const $ = id => document.getElementById(id);
const file = name => new URL(name, import.meta.url);
const dom = (tag, text, style) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (style) el.className = style;
  return el;
};
function button(label, click, style) {
  const b = dom('button', label, style);
  b.addEventListener('click', click);
  return b;
}
async function read(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error(url + ': ' + r.status);
  return r.text();
}
const split = s => s?.split(/\s+/).filter(Boolean) || [];
const label = name => name.replaceAll('_',' ');
const profiles = new Map();
function parse(text) {
  const chapters = [];
  let current;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('@ ')) {
      const [name,title,intro,portrait] = line.slice(2).split('|').map(x=>x.trim());
      profiles.set(name,{title,intro,portrait});
    } else if (line.startsWith('#')) {
      const chapter = line.startsWith('# ');
      const [date, a, b, images, stamp] = line.replace(/^#+ /,'').split('|').map(s => s.trim());
      current = {date, title: chapter ? b : a, people: chapter ? [] : split(b),
        stamp: chapter ? a : stamp, images: split(images), paragraphs: [], notes: [], events: []};
      if (chapter) chapters.push(current);
      else chapters.at(-1).events.push(current);
    } else if (line.startsWith('> ')) current.notes.push(line.slice(2));
    else current.paragraphs.push(line);
  }
  return chapters;
}
function catalog(text) {
  const [header,...rows] = text.trim().split(/\r?\n/);
  const fields = header.split('\t');
  const groups = new Map();
  for (const row of rows) {
    const cells = row.split('\t');
    const data = Object.fromEntries(fields.map((k,i) => [k,cells[i]]));
    if (!groups.has(data.group)) groups.set(data.group,{...data,people:split(data.people),versions:[]});
    groups.get(data.group).versions.push(data);
  }
  return groups;
}
let article;
function research(names) {
  const details = dom('details', '', 'research');
  details.append(dom('summary','Explore the evidence'));
  details.addEventListener('toggle', async () => {
    if (!details.open || details.children.length > 1) return;
    const text = dom('div','Loading…');
    details.append(text);
    try {
      article ??= read('/america/').then(html => new DOMParser().parseFromString(html,'text/html'));
      const headings = [...(await article).querySelectorAll('article h2')];
      text.replaceChildren();
      for (const prefix of names) {
        let node = headings.find(h => h.textContent.startsWith(prefix));
        if (!node) throw Error(prefix);
        do {
          text.append(node.cloneNode(true));
          node = node.nextElementSibling;
        } while (node && !node.matches('h2,nav,footer,script'));
      }
      text.querySelectorAll('a[href^="#"]').forEach(a => a.setAttribute('href','/america/'+a.getAttribute('href')));
    } catch {
      const a = dom('a','Read this research in the original article');
      a.href = '/america/';
      text.replaceChildren(a);
    }
  });
  return details;
}
const dialog = document.querySelector('dialog');
let gallery, index;
function show(items, i, version=0) {
  gallery = items;
  index = (i+items.length)%items.length;
  const group = items[index], item = group.versions[version];
  $('position').textContent = [group.date === 'undated' ? 'Date uncertain' : group.date, item.album,
    (index+1)+' of '+items.length].join('   ·   ');
  $('image').replaceChildren();
  if (item.preview) {
    const img = new Image();
    img.src = item.preview.startsWith('/') ? item.preview : file('images/'+item.preview);
    img.alt = item.caption;
    $('image').append(img);
  }
  $('caption').textContent = item.caption;
  $('tags').replaceChildren(...group.people.map(name => button('Follow '+label(name), () => {
    dialog.close();
    follow(name);
  })));
  $('versions').replaceChildren();
  if (group.versions.length > 1) {
    group.versions.forEach((v,j) => {
      const b = button(v.album+' · '+(j+1),()=>show(items,index,j));
      b.title = v.caption;
      b.setAttribute('aria-pressed',j===version);
      $('versions').append(b);
    });
  }
  $('original').href = item.source;
  $('original').textContent = item.type.includes('video') ? 'Watch film ↗' : 'Open in archive ↗';
  $('next').disabled = $('prev').disabled = items.length===1;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
$('prev').onclick = () => show(gallery,index-1);
$('next').onclick = () => show(gallery,index+1);
$('close').onclick = () => dialog.close();
dialog.onkeydown = e => {
  if (e.key==='ArrowRight') $('next').click();
  if (e.key==='ArrowLeft') $('prev').click();
};
dialog.onclick = e => {
  const r = dialog.getBoundingClientRect();
  if (e.target===dialog && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) dialog.close();
};
function photos(items, isChapter) {
  const box = dom('div','','album');
  const strip = dom('div','','strip');
  const limit = isChapter ? 3 : 2;
  function makeTile(item,i) {
    const tile = button('',()=>show(items,i),'tile');
    tile.setAttribute('aria-label',item.caption);
    tile.title=item.caption;
    if (item.preview) {
      const img = new Image();
      img.loading = 'lazy';
      img.alt = item.caption;
      img.src = item.preview.startsWith('/') ? item.preview : file('images/'+item.preview);
      tile.append(img);
    } else tile.append(dom('span', item.caption));
    if (item.type.includes('video')) tile.append(dom('b','▶ Film'));
    return tile;
  }
  const head = items.slice(0,limit);
  head.forEach((item,i)=>strip.append(makeTile(item,i)));
  box.append(strip,dom('p', head.map(i=>i.caption).join(' · ') + (head[0].date.endsWith('s') ? ' · Exact years unknown' : ''),'caption'));
  if (items.length>limit) {
    const grid = dom('div','','grid');
    grid.hidden = true;
    const more = button('View all '+items.length,()=>{
      grid.hidden=!grid.hidden;
      if (!grid.childElementCount) items.slice(limit).forEach((item,i)=>grid.append(makeTile(item,i+limit)));
      more.setAttribute('aria-expanded',!grid.hidden);
      more.textContent=grid.hidden ? 'View all '+items.length : 'Show fewer';
    },'more');
    more.setAttribute('aria-expanded','false');
    box.append(more,grid);
  }
  return box;
}
let savedSections, chapters, groups, selected='', savedY=0;
function entry(data,chapter=false) {
  const row = dom(chapter?'header':'article','',chapter?'opener':'event');
  const copy = dom('div','','copy');
  if (!chapter) {
    row.id='year-'+data.date;
    row.append(dom('time',data.date));
  }
  if (data.stamp) copy.append(dom('div',data.stamp,'eyebrow'));
  copy.append(dom(chapter?'h2':'h3', data.title));
  for (const line of data.paragraphs) copy.append(dom('p',line));
  if (data.notes.length) copy.append(research(data.notes));
  row.append(copy);
  if (data.items.length) row.append(photos(data.items,chapter));
  else row.classList.add('text-only');
  return row;
}
function render() {
  $('chapters').replaceChildren();
  $('jump').replaceChildren();
  $('person').value = selected;
  $('toggle').textContent = selected ? 'Whole family' : 'Follow Stanley';
  $('status').textContent = selected ? 'Following '+label(selected)+' · Stories and identified archive items' : '';
  const profile = profiles.get(selected);
  if (profile) {
    const intro = dom('div','','profile');
    const words = dom('div');
    words.append(dom('h2',profile.title),dom('p',profile.intro));
    intro.append(words);
    const portrait = groups.get(profile.portrait);
    if (portrait) {
      const img=new Image();
      img.src=file('images/'+portrait.preview);
      img.alt=portrait.caption;
      intro.append(img);
    }
    $('status').append(intro);
  }
  for (const chapter of chapters) {
    const events=chapter.events.filter(e=>!selected || e.people.includes(selected) || e.items.some(item=>item.people.includes(selected)));
    const filtered = data => ({...data, items: data.items.filter(i=>!selected || i.people.includes(selected))});
    const top = filtered(chapter);
    if (selected && !events.length && !top.items.length) continue;
    const section = dom('section');
    section.id = 'chapter-'+chapter.date;
    $('jump').add(new Option(chapter.date,section.id));
    section.append(entry(top,true));
    for (const e of events) section.append(entry(filtered(e)));
    $('chapters').append(section);
  }
}
function follow(name) {
  if (!selected && name) {
    savedY=scrollY;
    savedSections=[...$('chapters').children];
  }
  selected=name;
  render();
  if (!name && savedSections) {
    $('chapters').replaceChildren(...savedSections);
    savedSections=null;
  }
  window.scrollTo({top:name ? 0 : savedY, behavior:'instant'});
  sync();
}
$('person').onchange = e=>follow(e.target.value);
$('toggle').onclick = ()=>follow(selected?'':'Stanley');
$('jump').onchange = e=>$(e.target.value)?.scrollIntoView({behavior:'instant'});
function sync() {
  const top = document.querySelector('.tools').getBoundingClientRect().bottom+24;
  const sections = [...$('chapters').children];
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
  const active = atEnd && scrollY ? sections.at(-1) : sections.filter(s=>s.getBoundingClientRect().top<=top).at(-1) || sections[0];
  if (active) $('jump').value=active.id;
}
async function start() {
  const [story,media] = await Promise.all(['stories.md','photos.tsv'].map(name=>read(file(name))));
  chapters=parse(story);
  groups=catalog(media);
  const people = new Set(['Sophie','Joseph','Stanley','Betty','Charlie','Ted','Bobbie','Bruce']);
  const remaining = new Set(groups.values());
  for (const chapter of chapters) {
    for (const data of [chapter,...chapter.events]) {
      const pinned=data.images.map(k=>groups.get(k));
      if (pinned.some(i=>!i)) throw Error('Unknown photo at '+data.date);
      data.items = [...new Set([...pinned,...[...remaining].filter(i=>i.date===data.date.toLowerCase())])];
      data.items.forEach(i=>remaining.delete(i));
      data.people.forEach(p=>people.add(p));
    }
  }
  if (remaining.size) throw Error('Missing year for '+[...remaining].map(i=>i.id));
  for (const item of groups.values()) item.people.forEach(name=>people.add(name));
  $('person').add(new Option('Whole family',''));
  people.forEach(name=>$('person').add(new Option(label(name),name)));
  render();
  const resize = ()=> {
    const header = document.querySelector('.site-header').offsetHeight;
    document.documentElement.style.setProperty('--header-height',header+'px');
    document.documentElement.style.scrollPaddingTop=(header+document.querySelector('.tools').offsetHeight+10)+'px';
  };
  resize();
  window.addEventListener('resize',resize);
  window.addEventListener('scroll',sync,{passive:true});
  $(location.hash.slice(1))?.scrollIntoView({behavior:'instant'});
  sync();
}
start().catch(err=>{
  $('status').textContent='The timeline could not load. Please open the original story.';
  console.error(err);
});
