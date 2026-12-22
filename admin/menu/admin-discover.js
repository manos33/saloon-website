// Use the original appearance and site flags so both editors stay in sync.
const discoverFlags={happyPricing:'happy',specials:'specials',happy:'showHappyCard',events:'events',combos:'combos',
  cocktails:'show_cocktail_quiz',sunset:'show_sunset_timer',spotify:'show_spotify_card'};
const quizSection={cocktails:'cocktail',pairing:'pairing'};
function discoverKeys(key) {
  const keys={pairings:['pairing_caption','pairing_why','close_details','allergens_caption'],header:['discover_tab_label','discover_title','discover_subtitle'],specials:['today'],
    happy:['happy','firstPrice','singlePrice'],events:['events_heading','event_now'],combos:['combos_heading']};
  if(keys[key]) return keys[key];
  const copy=[...template.querySelectorAll('#s0 [data-block="'+key+'"] [data-copy]')]
    .map(el=>el.dataset.copy.split('/')[1]).filter(k=>state.texts.some(row=>row.key===k));
  if(key==='coffee') copy.push(...state.texts.filter(t=>t.section==='coffee').map(t=>t.key));
  if(key==='cocktails') copy.push('cocktail_modal');
  if(quizSection[key]) {
    const prefix=quizSection[key]+'_';
    copy.push(...Object.keys(MenuContent.strings).filter(k=>k.startsWith(prefix)&&k!=='pairing_caption'&&k!=='pairing_why'),
      'quiz_empty','quiz_restart');
  }
  return [...new Set(copy)];
}
const sectionIcons={happy:'clock',specials:'star',events:'calendar-days',highlights:'utensils',combos:'fire',
  cocktails:'martini-glass',pairing:'wine-glass',experiences:'heading',coffee:'mug-hot',hookah:'cloud',
  photos:'camera',info:'heading',sunset:'sun',spotify:'music'};
function sectionVisible(key) {
  const flag=discoverFlags[key];
  return flag?state.settings[flag]!==false:(state.presentation[key]??key!=='pairing');
}
function renderDiscoverEditor() {
  const order=Service.order(state.settings);
  const counts={
    happy:(studio.doc.offers||[]).filter(r=>r.kind==='happy').length,
    specials:(studio.doc.offers||[]).filter(r=>r.kind==='special').length,
    events:studio.doc.events?.length||0,combos:state.combos.length
  };
  byId('discoverEditor').innerHTML=`<div class="panel-header"><h2>Page layout</h2>
    <button class="btn btn-primary" onclick="openSectionLibrary()">＋ Add section</button></div>
    <p>Drag the grip to reorder. Hiding Happy Hour keeps the prices active.</p>
    ${order.map((key,i)=>{
      const shown=sectionVisible(key),name=esc(Service.sections[key]);
      return `<div class="discover-row" data-section="${key}">
        <button class="grip" aria-label="Drag ${name} to reorder" title="Drag to reorder"><i class="fa-solid fa-grip-vertical"></i></button>
        <button class="section-edit" onclick="showDiscoverSection('${key}')" aria-label="Edit ${name}">
          <i class="fa-solid fa-${sectionIcons[key]}"></i>
          <strong>${name} <small>${!shown?'Hidden':counts[key]===0?'Add content':counts[key]??''}</small></strong></button>
        <label class="section-eye" title="Show or hide ${name}"><input type="checkbox" aria-label="Show ${name}" ${shown?'checked':''} onchange="changeDiscover('${key}',0,this.checked)"><i class="fa-solid"></i></label>
        <details class="section-more"><summary aria-label="More actions for ${name}">•••</summary>
          <div><button onclick="editDiscoverCopy('${key}',true)">Edit wording</button>
          <button aria-label="Move ${name} up" ${!i?'disabled':''} onclick="changeDiscover('${key}',-1)">Move up</button>
          <button aria-label="Move ${name} down" ${i===order.length-1?'disabled':''} onclick="changeDiscover('${key}',1)">Move down</button></div>
        </details>
      </div>`;
    }).join('')}
    <button class="btn btn-ghost btn-sm" onclick="editDiscoverCopy('header')">Tab name &amp; wording</button>`;
}
function openSectionLibrary() {
  openModal('Add to Discover',`<p>Show a hidden section or open an existing one to add content.</p>
    <div class="section-library">${Service.order(state.settings).map(key=>`<button data-add-section="${key}">
      <i class="fa-solid fa-${sectionIcons[key]}"></i>${esc(Service.sections[key])}
      <small>${sectionVisible(key)?'Edit':'＋ Show'}</small></button>`).join('')}</div>`);
  document.querySelector('.section-library').onclick=async e=>{
    const key=e.target.closest('button')?.dataset.addSection;
    if(!key) return;
    closeModal();
    if(!sectionVisible(key)) await changeDiscover(key,0,true);
    if(!sectionVisible(key)) return;
    showDiscoverSection(key);
    if(key==='events') openEvent();
    if(key==='combos') openComboModal();
    if(key==='specials'||key==='happy') openSchedule(key==='happy'?'happy':'special');
  };
}
document.addEventListener('click',e=>{
  for(const menu of document.querySelectorAll('.section-more[open]')) if(!menu.querySelector('summary').contains(e.target)) menu.open=false;
});
function setDiscoverText(doc,key,translations) {
  let row=doc.texts.find(t=>t.key===key);
  if(!row) {
    row={key,section:key===MenuContent.configKey?'appearance':'discover'};
    doc.texts.push(row);
  }
  row.translations=translations;
}
async function changeDiscover(key,step,visible) {
  if(LiveEditor.pending()&&studio.role==='owner') await LiveEditor.save();
  if(!checkForms()||studio.busy) {
    renderSchedules();
    return renderDiscoverEditor();
  }
  try {
    await editDraft(doc=>{
      if(step) {
        const order=Service.order(doc.settings);
        const index=order.indexOf(key);
        order.splice(index,1);
        order.splice(index+step,0,key);
        doc.settings.discoverOrder=order;
      } else if(discoverFlags[key]) doc.settings[discoverFlags[key]]=visible;
      else setDiscoverText(doc,MenuContent.configKey,{...state.presentation,[key]:visible});
    });
    await loadAllData();
    showToast('Discover saved to draft');
  } catch(error) {renderSchedules();renderDiscoverEditor();alert(error.message);}
}
// A shared form has only one live set of controls, event handlers and unsaved values.
// Return it to its original tab whenever the owner leaves this workspace.
const discoverTools=byId('discoverTools');
const sharedBody=byId('discoverSharedBody');
const sharedTools=new Set(['texts','languages','appearance','settings']);
let discoverTool='layout';
let mountedTool=null;
const sentenceFilters={main:{area:'',query:''},discover:{area:'@discover',query:''}};
function swapTextFilter(toDiscover) {
  const area=byId('textSection'),search=byId('textSearchInput');
  sentenceFilters[toDiscover?'main':'discover']={area:area.value,query:search.value};
  const next=sentenceFilters[toDiscover?'discover':'main'];
  area.value=next.area;
  search.value=next.query;
  renderTexts();
}
function syncDiscoverTools(active) {
  const next=active&&sharedTools.has(discoverTool)?discoverTool:null;
  if(mountedTool!==next) {
    if(mountedTool==='texts') swapTextFilter(false);
    if(mountedTool) byId('tab-'+mountedTool).append(...sharedBody.childNodes);
    if(next) sharedBody.append(...byId('tab-'+next).childNodes);
    if(next==='texts') swapTextFilter(true);
    mountedTool=next;
  }
  if(!active) return;
  byId('discoverMore').open=!!next;
  for(const button of discoverTools.querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(button.dataset.tool===discoverTool));
  }
  for(const panel of byId('tab-discover').querySelectorAll('[data-discover-panel]')) {
    panel.hidden=panel.dataset.discoverPanel!==(next?'shared':discoverTool);
  }
  if(discoverTool==='offers') renderSchedules();
}
function openDiscoverTool(key) {
  discoverTool=key;
  LiveEditor.follow("discover");
  syncDiscoverTools(true);
}
discoverTools.addEventListener('click',event=>{
  const button=event.target.closest('button[data-tool]');
  if(button) openDiscoverTool(button.dataset.tool);
});
function discoverTextKeys() {
  const keys=['header','pairings',...Object.keys(Service.sections)].flatMap(discoverKeys);
  return new Set(keys);
}
function showDiscoverSection(key) {
  const destination={events:'events',happy:'offers',specials:'offers',combos:'combos'}[key];
  if(!destination) return editDiscoverCopy(key);
  openDiscoverTool(destination);
  const target=key==='happy'||key==='specials'
    ?byId('discoverSchedules').querySelector('[data-schedule="'+(key==='happy'?'happy':'special')+'"]')
    :discoverTools;
  target?.scrollIntoView?.({block:'nearest'});
}
enableOrderDrag(byId('discoverEditor'),grip=>{
  const source=grip.closest('[data-section]');
  const key=source.dataset.section;
  return {
    source,title:Service.sections[key],
    locate:el=>({row:el?.closest('.discover-row')}),
    drop(target,after) {
      const order=Service.order(state.settings);
      const from=order.indexOf(key),to=order.indexOf(target.dataset.section);
      const step=to+Number(after)-Number(from<to)-from;
      if(step) return changeDiscover(key,step);
    }
  };
});
byId('discoverEditor').addEventListener('keydown',async e=>{
  if(!e.target.closest('.grip')||!['ArrowDown','ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  const key=e.target.closest('[data-section]').dataset.section;
  const order=Service.order(state.settings),step=e.key==='ArrowDown'?1:-1;
  if(!order[order.indexOf(key)+step]) return;
  await changeDiscover(key,step);
  byId('discoverEditor').querySelector('[data-section="'+key+'"] .grip')?.focus();
});

function discoverControls(key) {
  const {field,highlights,months}=presentationControls();
  const link=k=>field(k,MenuContent.assets[k],'url','https://');
  if(key==='highlights') return `<p>Link a product for its current price and destination, or edit the manual text below.</p>${highlights()}`;
  if(key==='sunset') return `<details><summary>Sunset times by month</summary>${months()}</details>`;
  if(key==='spotify') return `<label>Playlist URL${businessLink('discoverPlaylist','spotify_url',state.settings.spotify_url)}</label>`;
  if(key==='photos') return link('photoImage');
  if(key==='coffee') return link('coffeeLogo')+link('coffeeWord');
  if(key==='hookah') return link('hookahLogo')+link('hookahLink');
  if(quizSection[key]) return `<p>Link results to products or edit the questions, answers and default result text below.</p>${quizSelectors(state.presentation,quizSection[key])}`;
  return '';
}
async function editDiscoverCopy(key,wordingOnly=false) {
  if(LiveEditor.pending()&&studio.role==='owner') await LiveEditor.save();
  if(!checkForms()) return;
  const rows=discoverKeys(key).map(k=>state.texts.find(t=>t.key===k)).filter(Boolean);
  openModal(key==='pairings'?'Pairing labels':Service.sections[key]||'Discover heading',`<form id="discoverText">
    ${wordingOnly?'':discoverControls(key)}
    ${rows.length>8?'<input type="search" class="input" placeholder="Find text or a translation" aria-label="Find text or a translation">':''}
    ${rows.map((row,i)=>`<details data-wording ${i===0?'open':''}><summary>${esc(row.key.replaceAll('_',' '))}</summary>
      ${buildLangInputs('discover_'+row.key,row.translations,getLabel(row.translations).length>65,false)}</details>`).join('')}
    <div class="form-actions"><button class="btn btn-olive">Save to draft</button></div></form>`);
  const form=byId('discoverText');
  form.previewDraft=doc=>{
    const config={...state.presentation};
    for(const field of form.querySelectorAll('[data-setting]')) {
      config[field.dataset.setting]=field.type==='checkbox'?field.checked:field.hasAttribute('data-original')?overrideValue(field):field.value;
    }
    setDiscoverText(doc,MenuContent.configKey,config);
    if(byId('discoverPlaylist')) doc.settings.spotify_url=overrideValue(byId('discoverPlaylist'));
    for(const row of rows) setDiscoverText(doc,row.key,collectLangInputs('discover_'+row.key));
  };
  const search=form.querySelector('input[type=search]');
  if(search) search.oninput=()=>{
    const term=search.value.toLowerCase().trim();
    for(const entry of form.querySelectorAll('[data-wording]')) {
      const words=[entry.textContent,...[...entry.querySelectorAll('input,textarea')].map(el=>el.value)];
      entry.hidden=!words.some(v=>v.toLowerCase().includes(term));
    }
  };
  byId('discoverText').onsubmit=async e=>{
    e.preventDefault();
    try {
      const controls=[...form.querySelectorAll('[data-setting]')];
      const config={...state.presentation};
      for(const field of controls) {
        const value=field.type==='checkbox'?field.checked:field.hasAttribute('data-original')?overrideValue(field):field.value;
        if(field.type==='url'&&value&&!/^https?:\/\//i.test(value)) throw Error('Use an HTTP or HTTPS address.');
        config[field.dataset.setting]=value;
      }
      await editDraft(doc=>{
        if(controls.length) setDiscoverText(doc,MenuContent.configKey,config);
        if(key==='spotify'&&byId('discoverPlaylist')) doc.settings.spotify_url=overrideValue(byId('discoverPlaylist'));
        for(const row of rows) {
          const values={...row.translations};
          for(const l of state.languages) delete values[l.code];
          Object.assign(values,collectLangInputs('discover_'+row.key));
          if(state.languages.every(l=>(row.translations[l.code]||'')===(values[l.code]||''))) continue;
          if(!getLabel(values)) throw Error('Add at least one translation for '+row.key.replaceAll('_',' '));
          setDiscoverText(doc,row.key,values);
        }
      });
      closeModal();
      await loadAllData();
      showToast('Discover saved to draft');
    } catch(error) {alert(error.message);}
  };
}
