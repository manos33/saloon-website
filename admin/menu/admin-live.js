// The guest document stays independent. Only its same-origin preview receives draft data.
const LiveEditor=(()=>{
  const dock=byId('liveDock'),frame=byId('phoneFrame'),glass=byId('phoneGlass');
  const lang=byId('phoneLang'),hint=byId('phoneHint'),compare=byId('phoneCompare');
  let ready=false,editing=true,before=false,theme=null,collectionId,focusOn,renderTimer;
  let saveTimer,writing,revision=0,session=0;
  const modal=()=>document.querySelector('#modalBackdrop.open form');
  const pending=()=>appearanceDirty||settingsDirty||textDrafts.size>0;
  function notice(message) {
    const status=byId('draftProgress');
    if(status) status.textContent=message;
  }
  function queue() {
    if(studio.role!=='owner') return;
    revision++;
    clearTimeout(saveTimer);
    notice('Unsaved edits');
    const publish=byId('studioBar').querySelector('[onclick="reviewPublication()"]');
    if(publish) publish.disabled=false;
    changed();
    saveTimer=setTimeout(save,1100);
  }
  // Save complete page forms in a single undoable revision. Dialogs keep their explicit Save/Cancel boundary.
  async function save() {
    clearTimeout(saveTimer);
    if(writing) return writing;
    if(studio.role!=='owner'||!pending()) return true;
    if(studio.busy) {saveTimer=setTimeout(save,400);return false;}
    const token=session,n=revision;
    const appearance=appearanceDirty?collectPresentation():null;
    const settings=settingsDirty?collectSettings():null;
    const rows=[];
    for(const [key,translations] of textDrafts) {
      const row=state.texts.find(t=>t.key===key);
      const clean=Object.fromEntries(Object.entries(translations).map(([k,v])=>[k,String(v).trim()]).filter(([,v])=>v));
      if(!getLabel(clean)&&key!=='footer_hours') {notice('Check wording');return false;}
      rows.push({key,section:row.section,description:row.description,translations:clean});
    }
    if(appearance&&byId('presentationForm').querySelector(':invalid')) {notice('Check design fields');return false;}
    if(settings) {
      if((!settings.show_food_section&&!settings.show_drinks_section)||byId('settingsFormWrap').querySelector(':invalid')) {
        notice('Check settings');return false;
      }
      if(!settings['show_'+settings.default_mode+'_section']) settings.default_mode=settings.show_food_section?'food':'drinks';
    }
    notice('Saving draft…');
    writing=editDraft(doc=>{
      if(settings) Object.assign(doc.settings,settings);
      if(appearance) {
        const previous=doc.texts.find(t=>t.key===MenuContent.configKey)?.translations;
        setDiscoverText(doc,MenuContent.configKey,{...previous,...appearance});
      }
      for(const row of rows) {
        setDiscoverText(doc,row.key,row.translations);
        Object.assign(doc.texts.find(t=>t.key===row.key),row);
      }
    }).then(()=>{
      if(token!==session) return false;
      if(settings) state.settings={...state.settings,...settings};
      if(appearance) state.presentation={...state.presentation,...appearance};
      for(const row of rows) Object.assign(state.texts.find(t=>t.key===row.key),row,{published:true});
      if(revision!==n) {
        clearTimeout(saveTimer);
        saveTimer=setTimeout(save,750);
        notice('Unsaved edits');
        return false;
      }
      textDrafts.clear();
      appearanceDirty=settingsDirty=false;
      renderDiscoverEditor();
      if(byId("translationReview").open) renderTranslationReview();
      notice('Draft saved');
      return true;
    }).catch(error=>{
      if(token===session) {
        notice('Not saved · Retry');
        showToast('Draft not saved. '+error.message);
      }
      return false;
    }).finally(()=>{writing=null;});
    return writing;
  }
  function updateControls() {
    const view=before||!editing;
    byId('phoneTitle').textContent=before?'Published':'Draft';
    compare.disabled=!studio.published;
    compare.textContent=before?'After':'Before';
    compare.setAttribute('aria-pressed',String(before));
    byId('phoneEdit').setAttribute('aria-pressed',String(!view));
    byId('phoneBrowse').setAttribute('aria-pressed',String(view));
    hint.textContent=before?'Last publication for this collection':view?'Browse as a guest':'Tap to edit · Drop a product photo';
    if(ready) frame.contentDocument.body.classList.toggle('studio-edit',!view);
  }
  function size() {
    const area=glass.parentElement;
    const scale=Math.min(1,(area.clientWidth-14)/390,(area.clientHeight-14)/844);
    if(scale<=0) return;
    glass.style.width=390*scale+'px';
    glass.style.height=844*scale+'px';
    frame.style.transform='scale('+scale+')';
  }
  function expand(open) {
    dock.classList.toggle('enlarged',open);
    const button=byId('phoneExpand');
    button.title=open?'Back to editor':'Expand preview';
    button.setAttribute('aria-label',button.title);
    button.firstElementChild.className='fa-solid '+(open?'fa-xmark':'fa-expand');
    size();
    if(open) button.focus();
  }
  function follow(tab,product) {
    const cat=state.categories.find(c=>c.id===(product?.category_id||state.selectedCatId));
    if(tab==='discover') focusOn={id:'s0'};
    if(tab==='menu'&&cat) focusOn={mode:cat.mode,id:cat.slug,product:product?.id,
      sub:!product&&state.subcategories.find(s=>s.id===state.selectedSubcatId)?.slug};
    changed();
  }
  function refresh() {
    if(studio.role!=='owner'||!studio.doc) return;
    if(collectionId!==studio.selected) {
      before=false;
      collectionId=studio.selected;
      focusOn={id:'s0'};
    }
    dock.hidden=byId('phoneFloat').hidden=false;
    if(!frame.hasAttribute('src')) frame.src='index.html?preview=1';
    changed();
  }
  function stop() {
    session++;
    clearTimeout(saveTimer);
    clearTimeout(renderTimer);
    ready=false;
    before=false;
    editing=true;
    theme=collectionId=focusOn=null;
    dock.hidden=byId('phoneFloat').hidden=true;
    expand(false);
    frame.removeAttribute('src');
  }
  function changed() {
    clearTimeout(renderTimer);
    if(studio.role==='owner'&&ready) renderTimer=setTimeout(draw,120);
  }
  function snapshot() {
    const doc=structuredClone(before?studio.published:studio.doc);
    const form=modal();
    if(!before) {
      if(settingsDirty) Object.assign(doc.settings,collectSettings());
      if(appearanceDirty) setDiscoverText(doc,MenuContent.configKey,{
        ...state.presentation,...collectPresentation()
      });
      for(const [key,values] of textDrafts) setDiscoverText(doc,key,{...values});
      const rename=document.querySelector('.inline-rename-input');
      if(rename?.value.trim()) {
        const product=doc.items.find(r=>r.id===rename.dataset.productId);
        if(product) {
          if(!product.name.el||product.name.el===product.name.en) product.name.el=rename.value.trim();
          product.name.en=rename.value.trim();
        }
      }
      const input=document.querySelector('.inline-price[data-product-id]');
      if(input?.value&&input.validity.valid) {
        const row=doc.items.find(i=>i.id===input.dataset.productId);
        const index=Number(input.dataset.priceIndex);
        if(row?.variants?.[index]) row.variants[index].price=input.valueAsNumber;
        if(row&&!index) row.price=input.valueAsNumber;
      }
      if(!form&&byId('sourceItem')?.value&&byId('pairedItem')?.value) {
        const source=byId('sourceItem').value,target=byId('pairedItem').value;
        if(source!==target) (doc.pairings??=[]).push({source,target,size:byId('pairSize').value,reason:collectLangInputs('new_reason')});
      }
      form?.previewDraft?.(doc);
    }
    const cfg=doc.texts.find(t=>t.key===MenuContent.configKey)?.translations;
    setDiscoverText(doc,MenuContent.configKey,{...cfg,splash:false,tour:false,welcome:false});
    if(theme) doc.settings.default_theme=theme;
    return doc;
  }
  function draw() {
    if(!ready||!studio.doc||studio.role!=='owner') return;
    if(before&&!studio.published) before=false;
    const doc=snapshot();
    const options=doc.languages.filter(l=>l.is_visible);
    const selected=lang.value||'en';
    lang.replaceChildren(...options.map(l=>new Option(l.code.toUpperCase(),l.code)));
    if(options.some(l=>l.code===selected)) lang.value=selected;
    updateControls();
    if(!doc.settings.show_food_section&&!doc.settings.show_drinks_section) {
      hint.textContent='Enable Food or Drinks to preview.';return;
    }
    if(!before&&modal()?.id==='eventForm') hint.textContent='Only announced, current or future events appear';
    if(!before&&modal()?.id==='offerForm') hint.textContent='Preview only · Selected offer simulated now';
    const win=frame.contentWindow;
    if(focusOn) {
      win.initialMenu={mode:focusOn.mode,id:focusOn.id};
      const search=frame.contentDocument.getElementById('searchInput');
      if(search) search.value='';
    }
    win.postMessage({type:'preview-menu',data:doc},location.origin);
    size();
  }

  function reveal(el) {
    if(!el) return;
    for(let d=el.closest('details');d;d=d.parentElement.closest('details')) d.open=true;
    el.scrollIntoView?.({block:'center'});
    el.focus({preventScroll:true});
  }
  function design(key) {
    goToWorkspace('appearance');
    reveal(byId('presentationForm').querySelector('[data-setting="'+key+'"]'));
  }
  function wording(key) {
    if(!state.texts.some(t=>t.key===key)) return;
    goToWorkspace('texts');
    byId('textSection').value='';
    byId('textSearchInput').value=key;
    renderTexts();
    const fields=[...byId('textsList').querySelectorAll('textarea')].filter(el=>el.dataset.textKey===key);
    reveal(fields.find(el=>el.dataset.lang===lang.value)||fields[0]);
  }
  function upload(inputId,file) {
    const input=byId(inputId);
    if(!input||input.disabled) return;
    const transfer=new DataTransfer();
    transfer.items.add(file);
    input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function editProduct(id,target,file) {
    const item=getRow('item',id);
    if(!item) return;
    if(modal()?.dataset.product!==id) openItemModal(id);
    productPanel(0);
    if(file||target.closest('img')) {
      reveal(byId('itemImg'));
      if(file) upload('itemImgFile',file);
    } else if(target.closest('.wine-profile')) {
      productPanel(1);
      const key=target.closest('[data-wine]')?.dataset.wine||'producer';
      const fields=[...byId('wineFields').querySelectorAll('[data-lang-prefix="wine_'+key+'"]')];
      reveal(fields.find(el=>el.dataset.lang===lang.value)||fields[0]);
    } else if(target.closest('.item-price')) {
      if(item.variants?.length) {
        productPanel(1);
        const pill=target.closest('.cms-var-pill');
        const index=pill?[...pill.parentNode.children].indexOf(pill):0;
        reveal(byId('variantsBuilderList').querySelectorAll('input[type=number]')[index]);
      } else reveal(byId('itemPrice'));
    } else {
      const prefix=target.closest('.item-desc')?'item_desc':'item_name';
      const fields=[...byId('itemForm').querySelectorAll('[data-lang-prefix="'+prefix+'"]')];
      reveal(fields.find(el=>el.dataset.lang===lang.value)||fields[0]);
    }
  }
  function intercept(event,file) {
    if(!editing||before||studio.role!=='owner') return;
    const target=event.target;
    const nav=target.closest('.nav-btn');
    if(!file&&nav&&!modal()) {
      const slug=frame.contentWindow.tabId(nav);
      const cat=state.categories.find(c=>c.slug===slug);
      if(cat) {
        if(nav.classList.contains('active')) {
          event.preventDefault();
          event.stopImmediatePropagation();
          expand(false);
          return openCategoryModal(cat.id);
        }
        goToWorkspace('menu');
        byId('catModeFilter').value='all';
        selectCategory(cat.id);
      }
    }
    // Keep the summary itself available to open and close a collection.
    const dropdownTitle=target.closest('.spirit-library summary .spirit-acc-title');
    if(!file&&!dropdownTitle&&target.closest('.mode-btn,.nav-btn,.food-jump-pill,#languagePicker,.search-wrap-container,.menu-preferences,summary,.expand-product')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const item=target.closest('[data-product]');
    const pair=target.closest('[data-pair]');
    const block=target.closest('[data-block]')?.dataset.block;
    const copy=target.closest('[data-copy]')?.dataset.copy.split('/').pop();
    if(file&&!item&&!target.closest('.cms-combo-card,.event-card')) {
      hint.textContent='Drop an image on a product, combo or event.';return;
    }
    if(modal()&&(!item||pair||modal().dataset.product!==item.dataset.product)) {
      dismissEditor();
      if(modal()) return;
    }
    expand(false);
    if(pair&&item) {
      const index=(studio.doc.pairings||[]).findIndex(p=>p.source===item.dataset.product&&p.target===pair.dataset.pair);
      if(index!==-1) return editPairingNote(index);
    }
    if(item) return editProduct(item.dataset.product,target,file);
    if(target.closest('.mh-logo,.mfooter-logo')) return design('logo');
    if(target.closest('[data-mode=discover],#discoverModeLabel')) return wording('discover_tab_label');
    const card=target.closest('.cms-combo-card');
    if(card) {
      const index=[...frame.contentDocument.querySelectorAll('.cms-combo-card')].indexOf(card);
      openComboModal(state.combos.filter(c=>c.is_visible)[index]?.id);
      if(file) upload('comboImgFile',file);
      return;
    }
    const eventCard=target.closest('.event-card');
    if(eventCard) {
      const index=[...frame.contentDocument.querySelectorAll('.event-card')].indexOf(eventCard);
      const events=studio.doc.events||[];
      const row=events.filter(e=>['Upcoming','In progress'].includes(MenuContent.eventState(e)))[index];
      if(row) {
        openEvent(events.indexOf(row));
        if(file) upload('eventFile',file);
        return;
      }
    }
    const section=target.closest('#happyHour,#todaySpecials,#discoverEvents,#cms-discover-combos');
    if(section) {
      const key={happyHour:'happy',todaySpecials:'specials',discoverEvents:'events','cms-discover-combos':'combos'}[section.id];
      if(target.closest('.cat-label')) return editDiscoverCopy(key,true);
      if(key==='happy'||key==='specials') {
        const button=target.closest('.special-card');
        const product=button?.dataset.detail;
        const slug=button?.dataset.dealTarget;
        const group=[...state.categories,...state.subcategories].find(g=>g.slug===slug);
        const matches=(studio.doc.offers||[]).filter(rule=>rule.kind===(key==='happy'?'happy':'special')
          &&Service.active(rule)&&((product&&rule.products?.includes(product))||
          (group&&(rule.categories?.includes(group.id)||rule.subcategories?.includes(group.id)))));
        if(matches.length===1) return openSchedule(matches[0].kind,matches[0].id);
      }
      return goToWorkspace('discover',key);
    }
    const row=dropdownTitle?.closest('details')||target.closest('.cat-label[id]');
    const sub=row&&state.subcategories.find(s=>s.slug===row.id);
    if(sub) return openSubcategoryModal(sub.id);
    if(copy) return wording(copy);
    if(block==='share') return design('qr');
    if(block==='reviews') return design('review');
    if(block&&Service.sections[block]) return editDiscoverCopy(block);
    if(target.closest('#s0 .cat-label')) return editDiscoverCopy('header',true);
    if(target.closest('.mfooter')) return goToWorkspace('settings');
    design((frame.contentDocument.body.classList.contains('theme-dark')?'night_':'')+'cream');
  }
  function onRendered(event) {
    if(event.origin!==location.origin||event.source!==window||event.data?.type!=='preview-menu'||!ready) return;
    const win=frame.contentWindow,doc=frame.contentDocument;
    if(lang.value&&doc.body.dataset.lang!==lang.value) win.changeLanguage(lang.value);
    const night=doc.body.classList.contains('theme-dark');
    byId('phoneTheme').firstElementChild.className='fa-solid '+(night?'fa-sun':'fa-moon');
    const focus=focusOn;
    focusOn=null;
    if(!focus) return;
    const row=focus.product?[...doc.querySelectorAll('[data-product]')].find(el=>el.dataset.product===focus.product):
      focus.sub?doc.getElementById(focus.sub):null;
    if(row?.closest('details')) row.closest('details').open=true;
    if(row) win.scrollTo(0,Math.max(0,win.scrollY+row.getBoundingClientRect().top-135));
    else win.scrollTo(0,0);
    if(focus.product&&!row) hint.textContent='Product hidden or outside serving hours';
  }
  frame.onload=()=>{
    if(!frame.hasAttribute('src')||studio.role!=='owner') return;
    const doc=frame.contentDocument;
    if(!doc?.getElementById('menuLoading')) {
      ready=false;
      hint.textContent='Reload the phone to return to the menu.';
      return;
    }
    ready=true;
    const style=doc.createElement('style');
    style.textContent='.studio-edit :is([data-product],.cms-combo-card,.event-card,.special-card,[data-copy],[data-pair],.cat-label,.spirit-acc-title,.mh-logo):hover{cursor:pointer;outline:2px solid var(--accent);outline-offset:3px;border-radius:10px}';
    doc.head.append(style);
    doc.addEventListener('click',e=>intercept(e),true);
    doc.addEventListener('dragover',e=>{if(editing&&!before) e.preventDefault();});
    doc.addEventListener('drop',e=>{
      e.preventDefault();
      const file=e.dataTransfer.files[0];
      if(file?.type.startsWith('image/')) intercept(e,file);
    });
    doc.addEventListener('keydown',e=>{if(e.key==='Escape') expand(false);});
    doc.addEventListener('click',e=>{
      const code=e.target.closest('.lang-segment-btn')?.dataset.code;
      if(code) lang.value=code;
    },true);
    frame.contentWindow.addEventListener('message',onRendered);
    draw();
  };
  byId('phoneEdit').onclick=()=>{editing=true;before=false;draw();};
  byId('phoneBrowse').onclick=()=>{editing=false;updateControls();};
  compare.onclick=()=>{before=!before;draw();};
  lang.onchange=()=>{if(ready) frame.contentWindow.changeLanguage(lang.value);};
  byId('phoneTheme').onclick=()=>{
    if(!ready) return;
    theme=frame.contentDocument.body.classList.contains('theme-dark')?'light':'dark';
    draw();
  };
  byId('phoneRefresh').onclick=()=>{ready=false;frame.src='index.html?preview=1';};
  byId('phoneFloat').onclick=()=>expand(true);
  byId('phoneExpand').onclick=()=>expand(!dock.classList.contains('enlarged'));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&dock.classList.contains('enlarged')) {
      e.stopImmediatePropagation();expand(false);
    }
  },true);
  window.addEventListener('resize',size);
  if(window.ResizeObserver) new ResizeObserver(size).observe(glass.parentElement);
  document.addEventListener('input',event=>{
    if(studio.switching && event.target.closest('.workspace-shell,#modalBody')) event.stopImmediatePropagation();
  },true);
  document.addEventListener('input',e=>{
    if(e.target.closest('#presentationForm,#settingsFormWrap,#textsList')) queue();
    else if(e.target.id==='sourceItem') follow('menu',getRow('item',e.target.value));
    else if(e.target.closest('#modalBody,.inline-price,.inline-rename-input,#pairingForm')) changed();
  });
  document.addEventListener('click',e=>{
    const row=e.target.closest('[data-order-key]');
    if(row&&e.target.closest('.item-main')) {
      if(row.closest('#languagesList')) openLanguageModal(row.dataset.orderKey);
      else openComboModal(row.dataset.orderKey);
    }
    if(e.target.closest('#modalBody button')) changed();
  });
  window.addEventListener('beforeunload',event=>{
    if(modal()&&byId('modalBackdrop').dataset.dirty) {event.preventDefault();event.returnValue='';}
  });
  return {stop,refresh,follow,changed,queue,save,pending,snapshot,design,get writing(){return writing;}};
})();

function simplifyProduct(form,item,duplicate) {
  const panel=form.querySelector('[data-product-panel]');
  const names=form.querySelector('[data-lang-prefix=item_name]').closest('.lang-box');
  const descriptions=form.querySelector('[data-lang-prefix=item_desc]').closest('.lang-box');
  const translations=document.createElement('details');
  translations.className='product-translations';
  translations.innerHTML='<summary>Translations</summary>';
  for(const [group,label] of [[names,'Product name'],[descriptions,'Description & ingredients']]) {
    const rows=[...group.children];
    const main=rows.find(row=>row.querySelector('[data-lang="en"]'))||rows[0];
    if(rows.length>1) {
      const title=document.createElement('h4');
      title.textContent=label;
      const more=document.createElement('div');
      more.className='lang-box';
      more.append(...rows.filter(row=>row!==main));
      translations.append(title,more);
    }
    group.classList.add('main-language');
  }

  const title=names.previousElementSibling;
  panel.prepend(title,names);
  const image=byId('itemImg').closest('.grid-2');
  image.classList.add('product-photo');
  const options=state.items.filter(i=>duplicate||i.id!==item?.id&&
    !studio.doc.pairings?.some(p=>p.source===item?.id&&p.target===i.id));
  const tools=document.createElement('div');
  tools.className='product-shortcuts';
  tools.innerHTML=`<button type="button" class="btn btn-ghost" data-add="size">+ Size</button>
    <button type="button" class="btn btn-ghost" data-add="allergens">Allergens</button>
    <button type="button" class="btn btn-ghost" data-add="pair">+ Pairing</button>
    <label hidden>Recommend with this product
      <select class="select" id="itemPair"><option value="">No new pairing</option>
      ${options.map(i=>`<option value="${esc(i.id)}">${esc(getLabel(i.name))}</option>`).join('')}</select>
    </label>`;
  tools.onclick=e=>{
    const action=e.target.dataset.add;
    if(action==='pair') {
      tools.querySelector('label').hidden=false;
      byId('itemPair').focus();
    }
    if(action==='size') {
      productPanel(1);
      addVariantRow();
      byId('variantsBuilderList').lastElementChild.querySelector('input')?.focus();
      byId('modalBackdrop').dataset.dirty='yes';
    }
    if(action==='allergens') {productPanel(1);byId('allergens').focus();}
  };
  panel.append(tools);
  const flags=byId('itemFavourite').parentElement;
  const stock=byId('itemSoldOut').parentElement;
  stock.classList.add('check-pill');
  flags.after(stock);
  const visible=byId('itemVisible').parentElement;
  visible.classList.add('check-pill');
  stock.after(visible);
  if(translations.childElementCount>1) panel.append(translations);
}
