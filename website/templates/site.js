const button=document.querySelector('.menu-button');const nav=document.querySelector('.site-nav');if(button&&nav){button.addEventListener('click',()=>{const open=nav.classList.toggle('is-open');button.setAttribute('aria-expanded',String(open))});nav.addEventListener('click',()=>{nav.classList.remove('is-open');button.setAttribute('aria-expanded','false')})}

// Safari may keep wheel gestures on the outer page after the pointer enters an
// iframe. A non-passive outer listener also keeps that region on the event path.
const relationshipGraph=document.querySelector('iframe[src^="/tree/graph/app/genealogy_relationship_graph.html"]');
if(relationshipGraph){
  window.addEventListener('wheel',event=>{
    if(event.defaultPrevented||document.elementFromPoint(event.clientX,event.clientY)!==relationshipGraph)return;
    const bounds=relationshipGraph.getBoundingClientRect();
    const x=event.clientX-bounds.left-relationshipGraph.clientLeft;
    const y=event.clientY-bounds.top-relationshipGraph.clientTop;
    const graphDocument=relationshipGraph.contentDocument;
    const graph=graphDocument?.getElementById('cy');
    if(!graph||!graph.contains(graphDocument.elementFromPoint(x,y)))return;
    const forwarded=new relationshipGraph.contentWindow.WheelEvent('wheel',{
      bubbles:true,cancelable:true,clientX:x,clientY:y,
      deltaX:event.deltaX,deltaY:event.deltaY,deltaZ:event.deltaZ,deltaMode:event.deltaMode,
      ctrlKey:event.ctrlKey,shiftKey:event.shiftKey,altKey:event.altKey,metaKey:event.metaKey
    });
    graph.dispatchEvent(forwarded);
    if(forwarded.defaultPrevented){
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },{capture:true,passive:false});
}

const timelineReturn = document.querySelector('.photo-detail a[href="/america/timeline/"]');
if (timelineReturn && document.referrer && history.length > 1) {
  const source = new URL(document.referrer);
  if (source.origin === location.origin && source.pathname === timelineReturn.pathname) {
    timelineReturn.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.back();
    });
  }
}

const reunion = document.querySelector('.reunion');
if (reunion) {
  const filters = reunion.querySelector('.reunion-filters');
  const search = filters.querySelector('input');
  const status = filters.querySelector('select');
  const rows = [...reunion.querySelectorAll('tbody tr')];
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l');
  function filterGuests() {
    const term = normalize(search.value.trim()).replace(/^#/, '');
    let count = 0;
    for (const row of rows) {
      const matches = /^\d+$/.test(term) ? row.cells[0].textContent === term :
        normalize(row.cells[1].textContent + ' ' + row.cells[3].textContent).includes(term);
      row.hidden = !matches || !!status.value && row.dataset.match !== status.value;
      if (!row.hidden) count++;
    }
    filters.querySelector('output').textContent = count ? count + ' of 52' : 'No matches';
  }
  filters.hidden = false;
  filters.addEventListener('input', filterGuests);
  filterGuests();
  reunion.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor) return;
    const number = anchor.hash.split('-')[1];
    const row = document.getElementById('guest-' + number);
    if (row.hidden) {
      search.value = status.value = '';
      filterGuests();
    }
    reunion.querySelectorAll('.selected').forEach(item => item.classList.remove('selected'));
    row.classList.add('selected');
    document.getElementById('key-' + number).classList.add('selected');
  });
}
