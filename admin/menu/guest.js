// Runtime presentation for published menus and isolated owner previews.
const GuestMenu=(()=>{
  let source,render,clock,signature,client,collection,observer,searchDelay;
  const filters=new Set(), events=[],seen=new Set(),viewTimers=new Map();
  let displayed=new Map(), deals=new Set();
  function serving(item,now) {
    if (!item.from || !item.until) return true;
    return item.from<item.until ? now>=item.from && now<item.until : now>=item.from || now<item.until;
  }
  function tags(item) {
    const values=new Set(item.diets||[]);
    if (item.badges?.includes('V')) values.add('vegetarian');
    if (item.badges?.includes('SPICY')) values.add('spicy');
    return values;
  }
  function refresh(force=false) {
    if (!source) return;
    const now=MenuContent.localMinute();
    const open=source.items.filter(i=>serving(i,now.slice(11)));
    const {specials,discounts}=Service.schedule(source,now);
    const key=JSON.stringify([open.map(i=>i.id),[...specials],[...discounts]]);
    if (!force && key===signature) return;
    signature=key;
    const food=new Set(source.categories.filter(c=>c.mode==='food').map(c=>c.id));
    const items=open.filter(i=>!food.has(i.category_id)||[...filters].every(tag=>tags(i).has(tag))).map(i=>Service.priceFor(i,discounts));
    const data={...source,items,specials};
    displayed=new Map(items.map(item=>[item.id,item]));
    deals=new Set(items.filter(Service.discounted).map(i=>i.id));
    if (sheet.open) sheet.close();
    render(data);
    syncSaved();
    renderEvents();
    syncFilters();
    observeProducts();
  }
  function browsingFood() {
    return menuStorage.getItem('saloon_mode')==='food' && menuStorage.getItem('saloon_category')!=='s0';
  }
  function syncFilters() {
    const bar=document.getElementById('dietFilters');
    if (!source||!bar) return;
    if (!browsingFood()) {
      bar.replaceChildren();
      // Category rendering can pass through Discover before restoring the selected tab.
      if (filters.size) queueMicrotask(()=>{
        if (filters.size&&!browsingFood()) { filters.clear(); refresh(true); }
      });
      return;
    }
    const lang=document.body.dataset.lang;
    const mode=menuStorage.getItem('saloon_mode');
    const ids=new Set(source.categories.filter(c=>c.mode===mode&&c.is_visible).map(c=>c.id));
    const subs=new Set(source.subcategories.filter(s=>s.is_visible).map(s=>s.id));
    const available=new Set(source.items.filter(i=>i.is_visible&&ids.has(i.category_id)&&(!i.subcategory_id||subs.has(i.subcategory_id))).flatMap(i=>[...tags(i)]));
    const panel=element('details','food-filter-panel');
    panel.open=!!bar.querySelector('details[open]');
    const summary=element('summary');
    const icon=element('i','fa-solid fa-sliders');
    icon.setAttribute('aria-hidden','true');
    summary.append(icon,copyText('food_filters')+(filters.size?' ('+filters.size+')':''));
    const options=element('div','food-filter-options');
    panel.append(summary,options);
    for (const [k,v] of Object.entries(MenuContent.diets)) {
      if (!available.has(k)&&!filters.has(k)) continue;
      const btn=document.createElement('button');
      btn.textContent=MenuContent.label(v,lang);
      btn.setAttribute('aria-pressed',String(filters.has(k)));
      btn.onclick=()=>{
        if (filters.has(k)) filters.delete(k); else filters.add(k);
        refresh(true);
        bar.querySelector('[data-diet="'+k+'"]')?.focus({preventScroll:true});
      };
      btn.dataset.diet=k;
      options.append(btn);
    }
    bar.replaceChildren(...(options.childElementCount?[panel]:[]));
  }
  function element(tag,className,text) {
    const node=document.createElement(tag);
    if (className) node.className=className;
    if (text) node.textContent=text;
    return node;
  }
  function artwork(url,className) {
    const image=element('img',className);
    image.alt='';
    image.onerror=()=>image.remove();
    image.src=url;
    return image;
  }
  const sheet=document.getElementById('pairingSheet');
  sheet.addEventListener('click',event=>{
    if (event.target===sheet || event.target.closest('.sheet-close')) sheet.close();
  });
  const saved=new Set();
  const savedKey=()=>'saloon_saved_'+(collection||'preview');
  const copyText=key=>MenuContent.label(window.menuTexts[key]||MenuContent.strings[key],document.body.dataset.lang);
  const savedButton=document.getElementById('openSaved');
  function savedProducts() {
    return [...saved].map(id=>displayed.get(id)).filter(item=>item&&item.is_visible&&
      source.categories.some(c=>c.id===item.category_id&&c.is_visible&&source.settings['show_'+c.mode+'_section']!==false)&&
      (!item.subcategory_id||source.subcategories.some(s=>s.id===item.subcategory_id&&s.is_visible)));
  }
  function syncSaved() {
    if(!source) return;
    const count=savedProducts().length;
    savedButton.hidden=!count;
    savedButton.querySelector('span').textContent=count;
    savedButton.setAttribute('aria-label',copyText('saved_items')+' · '+count);
    document.querySelectorAll('.save-product').forEach(button=>{
      const id=button.closest('[data-product]').dataset.product;
      const active=saved.has(id);
      button.setAttribute('aria-pressed',String(active));
      button.setAttribute('aria-label',copyText(active?'unsave_item':'save_item')+' · '+MenuContent.label(displayed.get(id)?.name,document.body.dataset.lang));
      button.firstElementChild.className=(active?'fa-solid':'fa-regular')+' fa-heart';
    });
  }
  function toggleSave(id) {
    if(!saved.delete(id)) {saved.add(id);count('save',id,true);}
    try { menuStorage.setItem(savedKey(),JSON.stringify([...saved])); } catch {}
    syncSaved();
  }
  function showSaved() {
    const products=savedProducts();
    if(!products.length) return sheet.close();
    const card=element('article','pairing-body');
    const close=element('button','sheet-close','×');
    close.setAttribute('aria-label',copyText('close_details'));
    const title=element('h2','',copyText('saved_items'));
    title.id='pairingName';
    card.append(close,title);
    for(const item of products) {
      const row=element('div','saved-row');
      const name=element('strong','',MenuContent.label(item.name,document.body.dataset.lang));
      const info=element('span');
      info.append(name);
      const sizes=item.variants?.length?item.variants:[item];
      info.append(element('small','',item.is_sold_out?copyText('sold_out_label')||'Sold out':
        sizes.map(v=>[MenuContent.label(v.label,document.body.dataset.lang),'€'+Number(v.price).toFixed(2)].filter(Boolean).join(' ')).join(' · ')));
      const remove=element('button','','×');
      remove.setAttribute('aria-label',copyText('unsave_item')+' · '+name.textContent);
      remove.onclick=()=>{toggleSave(item.id);showSaved();};
      row.append(info,remove);
      card.append(row);
    }
    sheet.replaceChildren(card);
    if(!sheet.open) sheet.showModal();
  }
  savedButton.onclick=showSaved;
  function openPairing(button) {
    const from=button.closest('[data-product]')?.dataset.product;
    const id=button.dataset.pair||button.dataset.detail;
    const pair=source.pairings?.find(p=>p.source===from && p.target===id);
    const item=displayed.get(id);
    if (!item || (button.dataset.pair && (!pair || item.is_sold_out))) return;
    const type=button.dataset.pair?'pair':button.dataset.special==='happy'?'deal':'special';
    count(type,id,true);
    const label=values=>MenuContent.label(values,document.body.dataset.lang);
    const copy=key=>label(window.menuTexts[key]||MenuContent.strings[key]);
    const card=element('article','pairing-body');
    const close=element('button','sheet-close','×');
    close.setAttribute('aria-label',copy('close_details'));
    close.autofocus=true;
    card.append(close);
    if (item.image_url) card.append(artwork(item.image_url,'sheet-photo'));
    else if (item.icon_url) card.append(artwork(item.icon_url,'sheet-icon'));
    else card.append(element('i','fa-solid fa-wine-glass sheet-icon'));
    const title=element('h2','',label(item.name));
    title.id='pairingName';
    card.append(element('small','sheet-label',copy(type==='pair'?'pairing_caption':type==='deal'?'happy':'today')));
    card.append(title);
    if (label(item.description)) card.append(element('p','',label(item.description)));
    const prices=element('div','sheet-prices');
    for (const option of item.variants?.length?item.variants:[item]) {
      const row=element('span','',label(option.label));
      if(option.regularPrice) row.append(element('del','','€'+Number(option.regularPrice).toFixed(2)));
      row.append(element('b','','€'+Number(option.price).toFixed(2)));
      prices.append(row);
    }
    card.append(prices);
    if (item.allergens?.length) card.append(element('p','allergen-line',copy('allergens_caption')+' · '+item.allergens.join(', ')));
    if (label(pair?.reason)) {
      const note=element('div','sheet-reason');
      note.append(element('strong','',copy('pairing_why')),element('p','',label(pair.reason)));
      card.append(note);
    }
    sheet.replaceChildren(card);
    sheet.showModal();
    sheet.scrollTop=0;
  }
  function renderEvents() {
    const list=document.getElementById('discoverEvents');
    if (!list || !source) return;
    const now=MenuContent.localMinute();
    const lang=document.body.dataset.lang;
    const label=values=>MenuContent.label(values,lang);
    const copy=key=>label(window.menuTexts[key]||MenuContent.strings[key]);
    const active=(source.settings?.events===false?[]:source.events||[]).filter(event=>['Upcoming','In progress'].includes(MenuContent.eventState(event,now)));
    const key=JSON.stringify([lang,active.map(event=>[event.id,event.start<=now])]);
    if (list.dataset.snapshot===key) return;
    list.dataset.snapshot=key;
    list.replaceChildren();
    list.hidden=!active.length;
    if (!active.length) return;
    const month=new Intl.DateTimeFormat(lang,{month:'short',timeZone:'UTC'});
    const weekday=new Intl.DateTimeFormat(lang,{weekday:'long',timeZone:'UTC'});
    const heading=element('h2','cat-label');
    const icon=element('span','cat-icon-wrap');
    icon.setAttribute('aria-hidden','true');
    icon.append(element('i','fa-regular fa-calendar-days'));
    heading.append(icon,element('span','',copy('events_heading')));
    list.append(heading);
    const grid=element('div','events-grid');
    list.append(grid);
    for(const event of active) {
      const card=element('article','event-card');
      const date=element('time','event-date');
      const day=new Date(event.start.slice(0,10)+'T12:00Z');
      date.dateTime=event.start;
      date.append(element('span','',month.format(day)),element('b','',event.start.slice(8,10)));
      const body=element('div','event-copy');
      const meta=element('div','event-meta');
      const symbol=element('i','fa-solid '+(MenuContent.eventIcons[event.type]||'fa-star'));
      symbol.setAttribute('aria-hidden','true');
      const live=!event.allDay && event.start<=now;
      card.classList.toggle('event-live',live);
      meta.append(symbol,element('span','',live?copy('event_now'):weekday.format(day)));
      if (!event.allDay) {
        const hours=event.start.slice(11,16)+(event.end?' – '+event.end.slice(11,16):'');
        meta.append(element('span','event-hours',hours));
      }
      body.append(meta, element('h3','',label(event.title)));
      if (label(event.description)) body.append(element('p','',label(event.description)));
      if (event.image_url) {
        const photo=artwork(event.image_url,'event-photo');
        photo.loading='lazy';
        card.append(photo);
      }
      card.append(date,body);
      grid.append(card);
    }
  }
  document.addEventListener('click',e=>{
    const heart=e.target.closest('.save-product');
    if(heart) return toggleSave(heart.closest('[data-product]').dataset.product);
    const tab=e.target.closest('.nav-btn');
    if (tab) count('category',tabId(tab),true);
    const button=e.target.closest('[data-pair],[data-detail]');
    if (button) openPairing(button);
  });
  function flush() {
    if (!client||!events.length) return;
    const batch=events.splice(0,40);
    Promise.resolve(client.rpc('saloon_count',{menu_id:collection,events:batch})).catch(()=>{});
  }
  function count(kind,label,once=false) {
    if (!client||document.hidden) return;
    const key=kind+'|'+label;
    if (once&&seen.has(key)) return;
    if (once) seen.add(key);
    events.push({kind,label});
    if (events.length>=30) flush();
  }
  function cancelTimers() {
    viewTimers.forEach(timer=>clearTimeout(timer));
    viewTimers.clear();
  }
  function observeProducts() {
    observer?.disconnect();
    cancelTimers();
    if (!client||!window.IntersectionObserver) return;
    observer=new IntersectionObserver(entries=>{
      for (const e of entries) {
        clearTimeout(viewTimers.get(e.target));
        viewTimers.delete(e.target);
        if (e.intersectionRatio>=0.5) viewTimers.set(e.target,setTimeout(()=>{
          if (e.target.isConnected&&e.target.getClientRects().length) {
            const id=e.target.dataset.product;
            count('item',id,true);
            if(deals.has(id)&&!displayed.get(id)?.is_sold_out) count('deal',id,true);
          }
          viewTimers.delete(e.target);
        },2000));
      }
    },{threshold:0.5});
    document.querySelectorAll('[data-product]').forEach(el=>observer.observe(el));
  }
  function search(query,matches) {
    clearTimeout(searchDelay);
    if (!client||!query) return;
    searchDelay=setTimeout(()=>{
      const topics=['vegan','vegetarian','gluten free','pizza','wine','burger','coffee','beer','cocktail'];
      const topic=topics.find(t=>query.includes(t))||'other';
      count('search',topic);
      if(matches) {
        const ids=[...document.querySelectorAll('#search-results-container [data-product]')].map(el=>el.dataset.product);
        const exact=ids.filter(id=>Object.values(displayed.get(id)?.name||{}).some(name=>normalizeStr(name)===query));
        if(exact.length===1) count('search_item',exact[0]);
      }
      if (!matches) count('no_results',topic);
    },1000);
  }
  function load(data,draw,sb) {
    if (collection!==data.collectionId) {flush();filters.clear();seen.clear();}
    collection=data.collectionId;
    saved.clear();
    try { for(const id of JSON.parse(menuStorage.getItem(savedKey())||'[]')) saved.add(id); } catch {}
    // Normalize before scheduling so the before/after prices use the same units.
    MenuContent.prepareSections(data);
    data.items.forEach(MenuContent.normalizeVariants);
    source=data;render=draw;
    client=!isMenuPreview&&collection&&data.settings?.analytics===true&&navigator.doNotTrack!=='1'?sb:null;
    refresh(true);
    clearInterval(clock);
    const timed=data.offers?.length||data.items.some(i=>i.from&&i.until);
    if (timed || data.events?.length) clock=setInterval(()=>{
      if (timed) refresh();
      renderEvents();
    },15000);
    if (client&&!seen.has('activity|visit')) {
      count('activity','visit',true);
      if (!tourStorage.getItem('session_'+collection)) {
        count('activity','session');
        tourStorage.setItem('session_'+collection,'1');
      }
      const area=new URLSearchParams(location.search).get('area');
      count('area',['beach','bar','restaurant'].includes(area)?area:'direct');
      count('language',document.body.dataset.lang,true);
      count('category',menuStorage.getItem('saloon_category'),true);
      flush();
    }
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {cancelTimers();flush();}
    else {refresh();renderEvents();observeProducts();}
  });
  setInterval(flush,8000);
  setInterval(()=>count('activity','active minute'),60000);
  return {load,syncSaved,renderEvents,serving,syncFilters,count,observeProducts,search};
})();
