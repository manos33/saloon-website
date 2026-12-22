// Visibility is stored in either collection settings or the presentation document.
const discoverFlags={happyPricing:'happy',specials:'specials',happy:'showHappyCard',events:'events',combos:'combos',
  cocktails:'show_cocktail_quiz',sunset:'show_sunset_timer',spotify:'show_spotify_card'};
const sectionAssets={coffee:['coffeeLogo','coffeeWord'],hookah:['hookahLogo','hookahLink'],photos:['photoImage']};
const sectionHints={
  happy:'Hiding this list keeps discounts active',specials:'Daily picks',events:'Events',combos:'Promotional cards',
  highlights:'Products & destinations',coffee:'Story & artwork',hookah:'Logo & Instagram',
  photos:'Image, packages & prices',sunset:'Monthly times',spotify:'Playlist link',
  cocktails:'Questions & recommendations',pairing:'Questions & recommendations'
};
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
  byId('discoverEditor').innerHTML=`<div class="panel-header"><h2>Page sections</h2>
    <button class="btn btn-ghost btn-sm" onclick="editDiscoverCopy('header')">Edit tab name</button></div>
    ${order.map((key,i)=>{
      const shown=sectionVisible(key),name=esc(Service.sections[key]);
      return `<div class="discover-row" data-section="${key}">
        <button class="grip" aria-label="Drag ${name} to reorder" title="Drag to reorder"><i class="fa-solid fa-grip-vertical"></i></button>
        <button class="section-edit" aria-label="Edit ${name}">
          <i class="fa-solid fa-${sectionIcons[key]}"></i>
          <strong>${name} <small>${!shown?'Hidden':sectionHints[key]||''}</small></strong></button>
        <label class="section-eye" title="Show or hide ${name}"><input type="checkbox" aria-label="Show ${name}" ${shown?'checked':''}><i class="fa-solid"></i></label>
        <details class="section-more"><summary aria-label="More actions for ${name}">•••</summary>
          <div>
          <button aria-label="Move ${name} up" ${!i?'disabled':''} onclick="changeDiscover('${key}',-1)">Move up</button>
          <button aria-label="Move ${name} down" ${i===order.length-1?'disabled':''} onclick="changeDiscover('${key}',1)">Move down</button></div>
        </details>
      </div>`;
    }).join('')}`;
}
byId('discoverEditor').addEventListener('click',event=>{
  const edit=event.target.closest('.section-edit');
  if(edit) showDiscoverSection(edit.closest('[data-section]').dataset.section);
});
byId('discoverEditor').addEventListener('change',event=>{
  if(event.target.matches('.section-eye input')) {
    changeDiscover(event.target.closest('[data-section]').dataset.section,0,event.target.checked);
  }
});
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
function openDiscoverTool(tool,section) {
  const back=byId('discoverBack');
  back.hidden=tool==='layout';
  byId('discoverHint').hidden=!back.hidden;
  for(const panel of byId('tab-discover').querySelectorAll('[data-discover-panel]')) {
    panel.hidden=panel.dataset.discoverPanel!==tool;
  }
  if(tool==='offers') {
    byId('discoverSchedules').dataset.selection=section;
    renderSchedules();
  }
  if(back.hidden) return;
  back.onclick=()=>{
    openDiscoverTool('layout');
    byId('discoverEditor').querySelector('[data-section="'+(section==='offers'?'happy':section)+'"] .section-edit')?.focus();
  };
  back.focus({preventScroll:true});
  byId('tab-discover').scrollIntoView?.({block:'start'});
}
function discoverTextKeys() {
  const keys=['header','pairings',...Object.keys(Service.sections)].flatMap(discoverKeys);
  return new Set(keys);
}
function showDiscoverSection(key) {
  const destination={events:'events',happy:'offers',specials:'offers',offers:'offers',combos:'combos'}[key];
  if(!destination) return editDiscoverCopy(key);
  openDiscoverTool(destination,key);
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
  if(key==='sunset') return `<details><summary>Sunset times by month</summary><p>Clear a time to use the seasonal default. Times follow the visitor’s local clock.</p>${months()}</details>`;
  if(key==='spotify') return `<label>Playlist URL${businessLink('discoverPlaylist','spotify_url',state.settings.spotify_url)}</label>`;
  if(sectionAssets[key]) return sectionAssets[key].map(link).join('');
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
