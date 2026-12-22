const workspaceParent={
  insights:'dashboard',pairings:'menu',stock:'menu',appearance:'settings',
  texts:'settings',languages:'settings',team:'settings',history:'seasons'
};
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
function goToWorkspace(tab,section) {
  document.querySelector('[data-tab="'+tab+'"]').click();
  window.scrollTo(0,0);
  if(section) showDiscoverSection(section);
}
document.querySelector('.workspace-shell').addEventListener('click',event=>{
  const wording=event.target.closest('[data-wording]');
  if(wording) {
    goToWorkspace('texts');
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
    </div>
    <div class="card today-summary"><h2>Live today · Athens</h2>
      <div class="service-metrics">
        ${byId('tab-reservations')?'<article id="todayBookings"><button data-go="reservations" id="openToday">Reservations →</button><b>…</b><small>Checking today’s arrivals</small></article>':''}
        <div id="serviceSummary"><article><button data-go="stock">Live availability →</button><small>Loading service details…</small></article></div>
      </div>
    </div>
    <div class="card dashboard-draft">
      <div><h2>${doc.categories.length} categories · ${doc.items.length} products</h2>
      <p>Last updated ${timestamp(m.updated)} · Athens</p></div>
      <button class="btn btn-olive" data-go="menu">Edit menu</button>
    </div>
    <div>
      ${card('Upcoming in draft','discover','events',events.map(e=>getLabel(e.title)+' · '+(e.allDay?e.start.slice(0,10):e.start.replace('T',' · '))),'No upcoming events.')}
    </div>
`;
  updateServiceSummary();
  if(typeof reservationInbox!=='undefined') reservationInbox.dashboard();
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
    const tab=button.dataset.tab||button.dataset.area;
    const area=button.hasAttribute('data-area');
    if(!area && document.querySelector('[data-area="'+tab+'"]')) continue;
    const label=button.innerText?.replace(/\s+/g," ").trim() || button.textContent.replace(/\s+/g,' ').trim();
    add(label,'Workspace',()=>goToWorkspace(tab),area?document.querySelector('[data-tab="'+tab+'"]').textContent:'');
  }
  for(const [key,name] of Object.entries(Service.sections)) {
    const aliases={happy:'happy hour pricing discounts promotions offers',specials:'today’s specials',events:'upcoming events',
      cocktails:'quizzes',pairing:'quizzes',photos:'polaroid',spotify:'spotify_url',sunset:'sunset times'};
    add(name,'Discover',()=>goToWorkspace('discover',key),[sectionHints[key],aliases[key],
      ...(sectionAssets[key]||[]).map(asset=>MenuContent.assets[asset])].join(' '));
  }
  for(const field of document.querySelectorAll('#settingsFormWrap [id],#presentationForm [data-setting]')) {
    const key=field.dataset.setting||field.id;
    const label=field.closest('.switch')?.parentElement||field.closest('.field-group,label');
    const title=label?.querySelector('.field-label')?.textContent||label?.querySelector('label,span')?.textContent.trim()||
      label?.firstChild?.textContent?.trim()||label?.textContent.trim();
    const design=!!field.dataset.setting;
    add(title?.slice(0,65)||key,design?'Design':'Settings',()=>{
      goToWorkspace(design?'appearance':'settings');
      for(let details=field.closest('details');details;details=details.parentElement.closest('details')) details.open=true;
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
