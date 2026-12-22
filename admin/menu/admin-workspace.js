// The same forms are shared by the sidebar, dashboard and Discover shortcuts.
const workspaceParent={insights:'dashboard',stock:'menu',texts:'settings',languages:'settings',team:'settings',history:'seasons'};
function syncWorkspace(tab) {
  const area=workspaceParent[tab]||tab;
  for(const button of document.querySelectorAll('[data-area]')) {
    if(button.dataset.area===area) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  const nav=document.querySelector('.workspace-tabs');
  let visible=0;
  for(const button of nav.children) {
    const key=button.dataset.tab;
    button.hidden=(workspaceParent[key]||key)!==area;
    if(!button.hidden) visible++;
    button.setAttribute('aria-pressed',String(tab===key));
  }
  nav.hidden=visible<2;
  closeStudioSearch();
}
function goToWorkspace(tab,tool) {
  document.querySelector('[data-tab="'+tab+'"]').click();
  if(tool) openDiscoverTool(tool);
  window.scrollTo(0,0);
}
document.querySelector('.workspace-shell').addEventListener('click',event=>{
  const wording=event.target.closest('[data-wording]');
  if(wording) {
    if(byId('tab-discover').classList.contains('active')) openDiscoverTool('texts');
    else goToWorkspace('texts');
    byId('textSection').value=wording.dataset.wording;
    byId('textSearchInput').value='';
    renderTexts();
    byId('textSection').scrollIntoView?.({block:'center'});
    return;
  }
  const button=event.target.closest('[data-area],[data-go]');
  if(button) goToWorkspace(button.dataset.area||button.dataset.go,button.dataset.destination);
});

function renderDashboard() {
  const m=collection(),doc=studio.doc,now=MenuContent.localMinute();
  const active=(doc.offers||[]).filter(rule=>doc.settings[rule.kind==='special'?'specials':'happy']!==false && Service.active(rule,now));
  const events=(doc.events||[]).filter(event=>['Upcoming','In progress','Scheduled'].includes(MenuContent.eventState(event,now)))
    .sort((a,b)=>a.start.localeCompare(b.start));
  const live=studio.collections.find(c=>c.live);
  const card=(title,tab,tool,lines,empty)=>`<article class="card">
    <button data-go="${tab}" data-destination="${tool}" class="dashboard-link">${title} <i class="fa-solid fa-arrow-right"></i></button>
    ${lines.slice(0,3).map(line=>`<p>${esc(line)}</p>`).join('')||`<p>${empty}</p>`}
    ${lines.length>3?`<small>+ ${lines.length-3} more</small>`:''}</article>`;
  byId('tab-dashboard').innerHTML=`
    <div class="panel-header"><div><h1 class="panel-title">${esc(m.name)} menu</h1>
      <p class="panel-sub">${live?'Guests see the published '+esc(live.name)+' menu.':'No menu is live yet.'}</p></div>
      ${live?'<button class="btn btn-ghost" data-go="stock">Update live availability</button>':''}</div>
    <div class="card dashboard-draft">
      <div><h2>${doc.categories.length} categories · ${doc.items.length} products</h2>
      <p>Last updated ${timestamp(m.updated)} · Athens</p></div>
      <button class="btn btn-olive" data-go="menu">Edit menu</button>
    </div>
    <div class="grid-2">
      ${card('Active offers in draft','discover','offers',active.map(r=>r.kind==='special'?
        "Today's specials · "+r.products.length+' selected':'Happy Hour · '+dealTitle(r)+' · '+r.from+' – '+r.until),'No offers running right now.')}
      ${card('Upcoming in draft','discover','events',events.map(e=>getLabel(e.title)+' · '+(e.allDay?e.start.slice(0,10):e.start.replace('T',' · '))),'No upcoming events.')}
    </div>
`;
}

const studioFind=byId('studioFind'),studioResults=byId('studioResults');
function closeStudioSearch() {
  studioResults.hidden=true;
  studioResults.replaceChildren();
  studioFind.value='';
}
function searchWorkspace() {
  const clean=value=>String(value||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[-_]/g,' ');
  const query=clean(studioFind.value.trim());
  if(!query||!studio.doc) return closeStudioSearch();
  const matches=[];
  function add(title,area,run,keywords='') {
    if(!title) return;
    const name=clean(title);
    const index=name.indexOf(query);
    if(index<0&&!clean(keywords).includes(query)) return;
    matches.push({title,area,run,rank:name===query?0:index===0?1:index>0?2:3});
  }
  for(const item of state.items) {
    add(getLabel(item.name),'Product',()=>openItemModal(item.id),Object.values(item.name).join(' '));
  }
  for(const row of [...state.categories,...state.subcategories]) {
    add(getLabel(row.name),row.category_id?'Subcategory':'Category',()=>{
      goToWorkspace('menu');
      byId('catModeFilter').value='all';
      selectCategory(row.category_id||row.id,row.category_id?row.id:'all');
      byId('selectedCatTitle').scrollIntoView?.({block:'center'});
    },Object.values(row.name).join(' '));
  }
  for(const button of document.querySelectorAll('.workspace-tabs button,[data-area]')) {
    if(['appearance','discover'].includes(button.dataset.tab)) continue;
    add(button.textContent.trim(),'Workspace',()=>goToWorkspace(button.dataset.tab||button.dataset.area));
  }
  for(const button of discoverTools.querySelectorAll('[data-tool]')) {
    add(button.textContent,'Discover',()=>goToWorkspace('discover',button.dataset.tool),
      ({offers:'discounts promotions',events:'events',combos:'recommendations'})[button.dataset.tool]||'');
  }
  for(const field of document.querySelectorAll('#settingsFormWrap [id],#presentationForm [data-setting]')) {
    const key=field.dataset.setting||field.id;
    const label=field.closest('.switch')?.parentElement||field.closest('.field-group,label');
    const title=label?.querySelector('.field-label')?.textContent||label?.querySelector('label,span')?.textContent.trim()||
      label?.firstChild?.textContent?.trim()||label?.textContent.trim();
    const design=!!field.dataset.setting;
    add(title?.slice(0,65)||key,design?'Design':'Settings',()=>{
      goToWorkspace(design?'appearance':'settings');
      const details=field.closest('details');
      if(details) details.open=true;
      field.focus({preventScroll:true});
      (label||field).scrollIntoView?.({block:'center'});
    },key);
  }
  for(const row of state.texts) {
    add(row.description,'Wording',()=>{
      goToWorkspace('texts');
      byId('textSection').value='';
      byId('textSearchInput').value=row.key;
      renderTexts();
      byId('textsList').querySelector('textarea')?.focus();
    },row.key+' '+Object.values(row.translations||{}).join(' '));
  }
  studioResults.hidden=false;
  studioResults.replaceChildren();
  if(!matches.length) studioResults.textContent='No matches';
  for(const match of matches.sort((a,b)=>a.rank-b.rank).slice(0,12)) {
    const button=document.createElement('button');
    button.innerHTML=`<small>${esc(match.area)}</small>${esc(match.title)}`;
    button.onclick=()=>{closeStudioSearch();match.run();};
    studioResults.append(button);
  }
}
studioFind.addEventListener('input',searchWorkspace);
byId('workspaceSearch').addEventListener('keydown',event=>{
  if(event.key==='Escape') {closeStudioSearch();studioFind.focus();}
  if(event.key==='Enter'&&event.target===studioFind) studioResults.querySelector('button')?.click();
  if(['ArrowDown','ArrowUp'].includes(event.key)) {
    event.preventDefault();
    const options=[studioFind,...studioResults.querySelectorAll('button')];
    const index=options.indexOf(event.target)+(event.key==='ArrowDown'?1:-1);
    options[(index+options.length)%options.length].focus();
  }
});
document.addEventListener('click',event=>{
  if(!studioResults.hidden&&!event.target.closest('#workspaceSearch')) closeStudioSearch();
});
syncWorkspace('dashboard');
