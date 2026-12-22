// A revision covers the entire collection, including stock edits from another session.
const studio={doc:null,collections:[],selected:null,undo:[],redo:[],busy:false,role:null};
const bucketNames={menu_categories:'categories',menu_subcategories:'subcategories',menu_items:'items',
  discover_combos:'combos',site_texts:'texts',languages:'languages',site_settings:'settings'};
const collection=(id=studio.selected)=>studio.collections.find(m=>m.id===id);
const timestamp=value=>new Date(value).toLocaleString('en-GB',{timeZone:'Europe/Athens',dateStyle:'medium',timeStyle:'short'});
async function remote(name,args={}) {
  const {data,error}=await sb.rpc('saloon_'+name,args);
  if (error) throw new Error(error.code==='PGRST202'?'Menu Studio needs the V4 database setup.':error.message);
  return data;
}
function request(action,payload={},id=studio.selected) {
  return remote('studio',{action,menu_id:id,expected:collection(id)?.revision??null,payload});
}
function acceptStudio(data) {
  studio.doc=data.draft;
  MenuContent.prepareSections(studio.doc);
  studio.published=data.published;
  studio.selected=data.selected;
  studio.collections=data.collections;
  studio.history=data.history;
  renderStudio();
  LiveEditor.changed();
}
async function readCollection(id=null) {
  const data=await request('read',{},id);
  studio.undo=[]; studio.redo=[];
  acceptStudio(data);
}
async function startStudio() {
  studio.role=await remote('role');
  if (!['owner','colleague','reservations'].includes(studio.role)) throw new Error('This Supabase account has no staff role yet.');
  byId('adminApp').classList.toggle('stock-only',studio.role==='colleague');
  const bookingsOnly=studio.role==='reservations';
  byId('adminApp').classList.toggle('bookings-only',bookingsOnly);
  if (bookingsOnly) {
    if(!byId('tab-reservations')) throw new Error('Use the combined staff dashboard for reservations.');
    document.querySelector('.topbar-badge').textContent='Reservations';
    goToWorkspace('reservations');
  } else if (studio.role==='owner') {
    await readCollection();
    await loadAllData();
  } else {
    byId('stockPanel').hidden=false;
    await renderStock();
    document.querySelector('.topbar-badge').textContent='Colleague';
  }
  byId('adminApp').style.display='block';
}
function canLeaveDraft() {
  if (studio.busy) return false;
  return !(appearanceDirty||settingsDirty||textDrafts.size) || confirm('Leave without saving open form changes? Saved draft edits will remain.');
}
function checkForms() {
  if (!appearanceDirty && !settingsDirty && !textDrafts.size) return true;
  alert('Save pending edits in '+[appearanceDirty?'Settings → Design':'',settingsDirty?'Settings':'',textDrafts.size?'Settings → Wording':''].filter(Boolean).join(', ')+' first.');
  return false;
}
async function saveDraft(next,direction='edit') {
  if (studio.busy) throw new Error('A save is already in progress. Try again.');
  const previous=studio.doc;
  if (JSON.stringify(previous)===JSON.stringify(next)) return;
  studio.busy=true;
  try {
    const data=await request('save',{draft:next});
    if(!studio.doc||studio.selected!==data.selected) return;
    if (direction==='undo') { studio.redo.push(previous); studio.undo.pop(); }
    else {
      studio.undo.push(previous);
      if (studio.undo.length>30) studio.undo.shift();
      if (direction==='redo') studio.redo.pop();
      else studio.redo=[];
    }
    acceptStudio(data);
  } finally { studio.busy=false; }
}
async function editDraft(change) {
  if(LiveEditor.writing) await LiveEditor.writing;
  const next=structuredClone(studio.doc);
  next.items.forEach(MenuContent.normalizeVariants);
  change(next);
  MenuContent.alignSections(next.items,next.subcategories);
  for (const key of ['categories','subcategories','items','languages','combos'])
    next[key].sort((a,b)=>(a.sort_order||0)-(b.sort_order||0));
  await saveDraft(next);
}
async function draftRow(table,action,id,values={},pair=null) {
  try {
    let saved;
    await editDraft(doc=>{
      const key=bucketNames[table];
      if (key==='settings') { Object.assign(doc.settings,values); saved=doc.settings; return; }
      const rows=doc[key];
      const field=key==='texts'?'key':key==='languages'?'code':'id';
      const index=rows.findIndex(r=>r[field]===(id??values[field]));
      if (action==='insert' && index>=0) throw new Error('This entry already exists.');
      if (index<0 && !['insert','upsert'].includes(action)) throw new Error('Entry no longer exists.');
      if (key==='languages' && rows[index]?.is_mandatory && (action==='delete'||values.is_visible===false))
        throw new Error('This language is mandatory.');
      if (action==='delete') {
        const [removed]=rows.splice(index,1);
        if(key==='categories'||key==='subcategories') cleanDestinations(doc,removed,key);
        if (key==='categories') {
          doc.subcategories=doc.subcategories.filter(s=>s.category_id!==id);
          doc.items=doc.items.filter(i=>i.category_id!==id);
        }
        if (key==='subcategories') for (const product of doc.items) if (product.subcategory_id===id) product.subcategory_id=null;
        const ids=new Set(doc.items.map(i=>i.id));
        for(const offer of doc.offers||[]) {
          offer.products=(offer.products||[]).filter(id=>ids.has(id));
          if(!offer.products.length&&!offer.categories?.length&&!offer.subcategories?.length) offer.enabled=false;
        }
        if (doc.pairings) doc.pairings=doc.pairings.filter(p=>ids.has(p.source)&&ids.has(p.target));
        return;
      }
      if (index>=0) saved=Object.assign(rows[index],values);
      else {
        saved={...(field==='id'?{id:crypto.randomUUID()}:{}),...(key==='texts'?{}:{is_visible:true}),...values};
        rows.push(saved);
      }
      if(key==='subcategories' && values.sort_order!=null) MenuContent.positionSection(rows,saved);
      if(key==='items'&&pair&&pair!==saved.id&&doc.items.some(i=>i.id===pair)) {
        doc.pairings ||= [];
        if(!doc.pairings.some(p=>p.source===saved.id&&p.target===pair)) doc.pairings.push({source:saved.id,target:pair,reason:{}});
      }
    });
    return {data:saved};
  } catch(error) { return {error}; }
}

function renderStudio() {
  const m=collection();
  if (!m) return;
  byId('studioBar').innerHTML=`<select aria-label="Editing collection" class="select" onchange="studioAction('read',this.value)">
    ${studio.collections.map(c=>`<option value="${c.id}" ${m.id===c.id?'selected':''}>${esc(c.name)} ${c.live?'· Live':''}</option>`).join('')}</select>
    <span class="draft-state ${m.dirty?'pending':''}">${m.dirty?'Unpublished changes':'Up to date'}</span>
    <button type="button" class="save-state" id="draftProgress" aria-live="polite" onclick="LiveEditor.save()">${LiveEditor.pending()?'Unsaved edits':'Draft saved'}</button>
    <button class="btn btn-ghost btn-sm" onclick="studioAction('undo')" ${studio.undo.length?'':'disabled'}>↶ Undo</button>
    <button class="btn btn-ghost btn-sm" onclick="studioAction('redo')" ${studio.redo.length?'':'disabled'}>↷ Redo</button>
    <button class="btn btn-ghost btn-sm" onclick="previewMenu()">Preview</button>
    <button class="btn btn-olive" onclick="reviewPublication()" ${m.dirty||LiveEditor.pending()?'':'disabled'}>Publish</button>`;
  if (byId('tab-dashboard').classList.contains('active')) renderDashboard();
  byId('tab-seasons').innerHTML=`<div class="panel-header"><div><h1 class="panel-title">Menu collections</h1>
    <p class="panel-sub">Each season keeps its own menu, prices, pairings and appearance. One QR code always opens the live collection.</p></div>
    <button class="btn btn-primary" onclick="newCollection()">＋ New collection</button></div>
    <div class="grid-2">${studio.collections.map(c=>`<article class="card season-card">
      <small>${c.live?'● LIVE':c.scheduled?'Scheduled · '+timestamp(c.scheduled):c.published?'Inactive':'Draft only'}</small>
      <h2>${esc(c.name)}</h2><p>${c.count} products in draft ${c.dirty?' · Unpublished edits':''}</p>
      <div class="tools">
        <button class="btn btn-ghost" onclick="studioAction('read','${c.id}')">Edit</button>
        <button class="btn btn-ghost" onclick="newCollection('${c.id}')">Duplicate</button>
        <button class="btn btn-ghost" onclick="studioAction('rename','${c.id}')">Rename</button>
        ${!c.live&&c.published?`<button class="btn btn-olive" onclick="studioAction('activate','${c.id}')">Activate published menu</button>
        <button class="btn btn-ghost" onclick="studioAction('${c.scheduled?'cancel':'schedule'}','${c.id}')">${c.scheduled?'Cancel schedule':'Schedule'}</button>`:''}
      </div></article>`).join('')}</div>`;
  byId('tab-history').innerHTML=`<div class="panel-header"><h1 class="panel-title">${esc(m.name)} · Version history</h1>
    ${m.published&&m.dirty?'<button class="btn btn-ghost" onclick="studioAction(\'discard\')">Discard draft changes</button>':''}</div>
    <details class="card" id="staffActivity"><summary>Staff activity · All collections</summary><div id="activityRows"></div></details>
    <p class="panel-sub">Times in Athens. Restore a publication to your draft, preview it, then publish when ready.</p>
    ${studio.history.map(h=>`<div class="item-row"><strong>#${h.id}</strong><div class="item-main">${esc(h.note)}<br><small>${timestamp(h.created)}</small></div>
      <button class="btn btn-ghost" onclick="studioAction('restore',undefined,{id:${h.id}})">Restore to draft</button></div>`).join('')||'<p>No published versions yet.</p>'}`;
  if(byId('tab-history').classList.contains('active')) loadActivity();
}
function newCollection(id=studio.selected) {
  const source=collection(id);
  openModal('New menu collection',`<form id="collectionForm">
    <label>Collection name<input class="input" required maxlength="64" id="seasonName" placeholder="Summer 2027"></label>
    <label>Start with<select class="select" id="seasonStart"><option value="copy">Copy ${esc(source.name)} including products</option>
      <option value="empty">Empty menu with the same design and languages</option></select></label>
    <button class="btn btn-olive">Create draft</button></form>`);
  byId('collectionForm').onsubmit=e=>{
    e.preventDefault();
    studioAction('copy',id,{name:byId('seasonName').value.trim(),empty:byId('seasonStart').value==='empty'});
  };
}
async function reviewPublication() {
  if (LiveEditor.pending() && !await LiveEditor.save()) return;
  if (studio.busy || !checkForms()) return;
  const m=collection();
  const before=studio.published||{};
  const labels={categories:'Categories',subcategories:'Subcategories',items:'Products',combos:'Combos',
    offers:'Specials & Happy Hour',pairings:'Pairings',events:'Events',texts:'Text, appearance or quiz',settings:'Site settings',languages:'Languages'};
  const changes=Object.entries(labels).filter(([key])=>
    JSON.stringify(before[key]??[])!==JSON.stringify(studio.doc[key]??[]));
  openModal('Publish '+m.name,`<form id="publishForm">
    ${publishChecks(studio.doc)}
    ${publicationDetails(before,studio.doc)}
    <p>${m.live?'This version will be visible to customers.':m.scheduled?'This version will go live on '+timestamp(m.scheduled)+' in Athens.':'The live menu stays the same until you activate this collection.'}</p>
    <div class="tools">${changes.map(([,label])=>`<span class="badge-pill">${label}</span>`).join('')}</div>
    <label>Version note<input id="publishNote" class="input" placeholder="Menu update" maxlength="140"></label>
    <div class="tools"><button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
    <button class="btn btn-olive">Publish ${esc(m.name)}</button></div></form>`);
  byId('publishForm').onsubmit=e=>{
    e.preventDefault();
    return studioAction('publish',m.id,{note:byId('publishNote').value.trim()||'Menu update'});
  };
}
async function studioAction(action,id=studio.selected,payload={}) {
  if (LiveEditor.pending() && !await LiveEditor.save()) {renderStudio();return;}
  if (studio.busy || !checkForms()) {renderStudio();return;}
  const m=collection(id);
  if (action==='publish') {
    const doc=studio.doc;
    if(payload.note && brokenCombos(doc).length) return alert('Fix or hide the linked cards listed in the review before publishing.');
    const enabled=doc.categories.filter(c=>c.is_visible && doc.settings['show_'+c.mode+'_section']!==false);
    if (!doc.items.some(i=>i.is_visible && enabled.some(c=>c.id===i.category_id) &&
        (!i.subcategory_id || doc.subcategories.some(s=>s.id===i.subcategory_id && s.is_visible)))) {
      return alert('Add a visible product in an enabled category before publishing.');
    }
    if (!payload.note) return reviewPublication();
  }
  if (action==='rename') {
    payload.name=prompt('Collection name',m.name)?.trim();
    if (!payload.name) return;
  }
  if (action==='schedule'&&!payload.at) {
    openModal('Schedule activation',`<form id="scheduleForm"><label>${esc(m.name)} · Athens time
      <input class="input" id="scheduleTime" type="datetime-local" required></label>
      <button class="btn btn-olive">Schedule published version</button></form>`);
    byId('scheduleForm').onsubmit=e=>{e.preventDefault();studioAction('schedule',id,{at:byId('scheduleTime').value});};
    return;
  }
  if (['discard','restore'].includes(action)&&!confirm('Replace the saved draft? The live menu will stay unchanged.')) return;
  if (action==='activate'&&!confirm(`Make the published version of ${m.name} live now? Unpublished edits stay in draft.`)) return;
  const switching=!['undo','redo','publish'].includes(action);
  const controls=[document.querySelector('.workspace-shell'),byId('studioBar'),byId('modalBody')];
  if(switching) {
    studio.switching=true;
    for(const element of controls) element.inert=true;
  }
  try {
    if (['undo','redo'].includes(action)) {
      if (!studio[action].length) return;
      await saveDraft(studio[action].at(-1),action);
    } else {
      studio.busy=true;
      const previous=studio.doc;
      const data=await request(action,payload,id);
      if (['restore','discard'].includes(action)) {studio.undo.push(previous);studio.redo=[];}
      if (data.selected!==studio.selected || ['read','publish'].includes(action)) {
        studio.undo=[]; studio.redo=[]; chosen.clear();
        state.selectedCatId=null;
        byId('catModeFilter').value='all';
        byId('itemSearchInput').value='';
      }
      acceptStudio(data);
      if (['publish','activate'].includes(action)) notifyMenu();
    }
    closeModal();
    await loadAllData();
    if (['read','copy','restore'].includes(action)) document.querySelector('[data-tab="menu"]').click();
    const panel=document.querySelector('[data-tab].active')?.dataset.tab;
    if(['insights','history','stock'].includes(panel)) loadStudioPanel(panel);
    showToast(action==='publish'?'Version published':action==='activate'?'Live menu switched':'Workspace updated');
  } catch(error) { alert(error.message); renderStudio(); }
  finally {
    studio.busy=false;
    if(switching) {
      studio.switching=false;
      for(const element of controls) element.inert=false;
    }
  }
}

async function renderStock() {
  const live=await remote('live');
  const box=byId(studio.role==='owner'?'tab-stock':'stockPanel');
  box.innerHTML=`<div class="panel-header"><div><h1 class="panel-title">Live availability</h1>
    <p class="panel-sub">Changes go directly to the live menu. No publication needed.</p></div>
    <button class="btn btn-ghost" onclick="loadStudioPanel('stock')">Refresh</button></div>
    <input class="input" type="search" placeholder="Find a product" id="stockSearch">
    <div id="stockList"></div>`;
  const draw=()=>{
    const q=box.querySelector('#stockSearch').value.toLowerCase();
    box.querySelector('#stockList').innerHTML=live.categories.filter(c=>c.is_visible).map(c=>{
      const items=live.items.filter(i=>i.category_id===c.id && listedProduct(live,i) && JSON.stringify(i.name).toLowerCase().includes(q));
      if (!items.length) return '';
      return `<h3 class="mode-heading">${esc(getLabel(c.name))}</h3>`+items.map(i=>`<div class="item-row"><strong class="item-main">${esc(getLabel(i.name))}</strong>
        <span>${i.is_sold_out?'Sold out':servingNow(i)?'Available':'Outside serving hours'}</span><button class="btn ${i.is_sold_out?'btn-olive':'btn-ghost'}" data-stock="${i.id}">${i.is_sold_out?'Make available':'Mark sold out'}</button></div>`).join('');
    }).join('') || '<p class="card">No matching products on the live menu.</p>';
  };
  box.querySelector('#stockSearch').oninput=draw;
  box.querySelector('#stockList').onclick=async e=>{
    const button=e.target.closest('[data-stock]');
    if (!button) return;
    const product=live.items.find(i=>i.id===button.dataset.stock);
    if(studio.busy || (LiveEditor.pending() && !await LiveEditor.save())) return;
    if(studio.busy || !button.isConnected) return;
    const owner=studio.role==='owner';
    const lock=[document.querySelector('.workspace-shell'),byId('studioBar')];
    if(owner) {
      studio.busy=studio.switching=true;
      for(const element of lock) element.inert=true;
    }
    button.disabled=true;
    try {
      await remote('stock',{menu_id:live.collectionId,product_id:product.id,sold:!product.is_sold_out});
      product.is_sold_out=!product.is_sold_out;
      notifyMenu(); draw();
      if (studio.role==='owner' && studio.selected===live.collectionId) { await readCollection(studio.selected);await loadAllData(); }
    } catch(error) {alert(error.message);button.disabled=false;}
    finally {
      if(owner) {
        studio.busy=studio.switching=false;
        for(const element of lock) element.inert=false;
      }
    }
  };
  draw();
}
async function loadStudioPanel(panel,days=1) {
  try {
    if (panel==='dashboard' && studio.doc) renderDashboard();
    if (panel==='stock') await renderStock();
    if (panel==='history') await loadActivity();
    if (panel==='team') {
      const team=await request('staff');
      if(studio.role!=='owner') return;
      byId('tab-team').innerHTML=`<h1 class="panel-title">Staff access</h1><p class="panel-sub">Create accounts in Supabase Auth. Owners control all menus. Colleagues can only update live availability. ${byId('tab-reservations')?'Reservations staff can manage bookings only. Owners need separate booking access. Assigning a role replaces the current role.':''}</p>
        <form class="tools card" id="staffForm"><input class="input" placeholder="Supabase Auth user UUID" aria-label="Auth user UUID" required id="staffId">
        <select class="select" id="staffRole"><option value="colleague">Colleague</option>${byId('tab-reservations')?'<option value="reservations">Reservations only</option>':''}<option value="owner">Owner</option></select>
        <button class="btn btn-olive">Assign role</button></form>
        ${team.map(u=>`<div class="item-row"><span class="item-main">${esc(u.email||u.id)}</span>${esc(u.role)}
        ${u.self?'You':`<button class="btn btn-ghost" onclick="setAccess('${u.id}','remove')">Remove access</button>`}</div>`).join('')}`;
      byId('staffForm').onsubmit=e=>{e.preventDefault();setAccess(byId('staffId').value.trim(),byId('staffRole').value);};
    }
    if (panel==='insights') await showMenuAnalytics(days);
  } catch(error) {alert(error.message);}
}
async function setAccess(id,role) {
  if (!confirm(`${role==='remove'?'Remove access for':'Assign '+role+' access to'} ${id}?`)) return;
  try {await request('access',{id,role});await loadStudioPanel('team');} catch(error){alert(error.message);}
}

// Fetch only when the owner opens Analytics. One period controls the whole view.
async function showMenuAnalytics(days) {
  if(studio.role!=='owner') return;
  const panel=byId('tab-insights'),id=studio.selected;
  panel.innerHTML=`<div class="panel-header"><div>
    <h1 class="panel-title">${esc(collection().name)} · Analytics</h1>
    <p class="panel-sub">Guest activity · Athens time</p></div>
    <select aria-label="Analytics period" class="select" style="width:auto">
      ${[1,7,30,90,365].map(n=>`<option value="${n}" ${n===days?'selected':''}>${n===1?'Today':n+' days'}</option>`).join('')}
    </select></div>
    ${studio.published?.settings?.analytics?'':'<p class="card">Counting is off. Enable anonymous usage counts in Settings and publish to collect new activity.</p>'}
    <div aria-live="polite">Loading guest activity…</div>`;
  const body=panel.querySelector('[aria-live]');
  panel.querySelector('select').onchange=e=>loadStudioPanel('insights',Number(e.target.value));
  let rows;
  try {
    rows=await request('metrics',{days},id);
  } catch {
    body.textContent='Activity unavailable. Select another period or reopen Analytics to retry.';
    return;
  }
  if(!body.isConnected||id!==studio.selected||studio.role!=='owner') return;
  if(!rows.length) {
    body.textContent='No activity in this period.';
    return;
  }
  const doc=studio.published||studio.doc;
  const names=new Map(doc.items.map(i=>[i.id,getLabel(i.name)]));
  const groups={
    activity:'Visits & engagement',category:'Categories',item:'Products viewed for 2s',
    save:'Products saved',search_item:'Exact product searches',search:'Search topics',no_results:'No matches',
    special:'Specials opened',pair:'Recommended products opened',deal:'Happy Hour products viewed for 2s',
    language:'Languages',hour:'Visits by hour',area:'QR areas',quiz:'Quiz activity'
  };
  function label({kind,label:key}) {
    if(kind==='language') return doc.languages.find(l=>l.code===key)?.label||key;
    if(kind==='category') return key==='s0'?'Discover':getLabel(doc.categories.find(c=>c.slug===key)?.name)||key;
    if(['item','special','pair','deal','search_item','save'].includes(kind)) return names.get(key)||'Removed product';
    return key;
  }
  const hits=(kind,key)=>Number(rows.find(r=>r.kind===kind&&r.label===key)?.hits||0);
  // Supabase orders each period by descending hits.
  const top=(title,kind)=>{
    const row=rows.find(r=>r.kind===kind);
    return [title,row?label(row):'—',row?.hits];
  };
  const summary=[
    ['Menu visits',hits('activity','visit')],top('Top category','category'),top('Most viewed','item'),
    top('Most saved','save'),top('Most searched · exact','search_item'),top('Busiest hour','hour'),
    top('Top language','language'),['Unsuccessful searches',rows.reduce((n,r)=>n+(r.kind==='no_results'?Number(r.hits):0),0)]
  ];
  const hourly=Array.from({length:24},(_,i)=>hits('hour',String(i).padStart(2,'0')+':00'));
  const max=Math.max(1,...hourly);
  body.innerHTML=`<div class="activity-summary">
    <dl>${summary.map(([title,value,count])=>`<div><dt>${title}</dt><dd>${esc(value)}${count?` <small>· ${Number(count)}</small>`:''}</dd></div>`).join('')}</dl>
    <div class="activity-chart" aria-hidden="true">${hourly.map((v,i)=>`<i title="${i}:00 · ${v}" style="height:${100*v/max}%"></i>`).join('')}</div>
    <div class="activity-axis" aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
    </div>
    ${Object.entries(groups).map(([kind,title])=>{
      const data=rows.filter(r=>r.kind===kind);
      if(!data.length) return '';
      return `<details class="activity-detail"><summary>${title}</summary>
        ${data.slice(0,kind==='hour'?24:20).map(r=>`<div class="stat"><span>${esc(label(r))}</span><strong>${Number(r.hits)}</strong>
        <meter aria-label="${esc(label(r))}" value="${Number(r.hits)}" max="${Number(data[0].hits)}"></meter></div>`).join('')}</details>`;
    }).join('')}`;
}
