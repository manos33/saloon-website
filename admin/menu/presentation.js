// Keep the existing markup and styling. Only substitute published values.
const applyPresentation = (() => {
  const bindings = MenuContent.bindings(document);
  const original = new WeakMap();
  const remember = el => {
    if (!original.has(el)) original.set(el,el.cloneNode(true));
    return original.get(el);
  };
  const all = selector=>[...document.querySelectorAll(selector)];
  const one = selector=>document.querySelector(selector);
  function visible(el,show) {
    if (el) el.classList.toggle('cms-hidden',!show);
  }
  function asset(selector,attr,url) {
    for (const el of all(selector)) {
      const fallback = remember(el).getAttribute(attr);
      const value = /^https?:\/\//i.test(url) ? url : fallback;
      if (value && value!==el.getAttribute(attr)) el.setAttribute(attr,value);
    }
  }
  function replaceText(node,text) {
    const source = remember(node);
    if (text===source.textContent.replace(/\s+/g,' ').trim()) {
      if (node.innerHTML!==source.innerHTML) node.replaceChildren(...source.cloneNode(true).childNodes);
      return;
    }
    const before = source.firstElementChild?.matches('i') && source.firstChild===source.firstElementChild;
    const icon = source.querySelector('i')?.cloneNode(true);
    node.textContent = text;
    if (icon) before ? node.prepend(icon) : node.append(' ',icon);
  }
  function renderCopy(mode) {
    const lang = document.body.dataset.lang;
    one('#languageCode').textContent=lang.toUpperCase();
    one('#discoverModeLabel').textContent=MenuContent.label(window.menuTexts.discover_tab_label||
      {el:'Ανακαλύψτε',en:'Discover',de:'Entdecken',fr:'Découvrir',it:'Scopri'},lang);
    syncDensity();
    GuestMenu.syncSaved();
    for (const button of all('.lang-segment-btn')) button.setAttribute('aria-pressed',String(button.dataset.code===lang));
    for (const binding of bindings) {
      const {key,translations,nodes,translated} = binding;
      const values = window.menuTexts[key] || translations;
      const text = MenuContent.label(values,lang);
      if (!translated) replaceText(nodes[0],text);
      else {
        const node = nodes.find(n=>n.hasAttribute('lang-'+lang)) || nodes[0];
        nodes.forEach(n=>n.classList.toggle('cms-current',n===node));
        replaceText(node,text);
      }
    }
    for (const slide of all('[data-extra-slide]')) {
      slide.querySelector('span').textContent=MenuContent.label(window.presentation.slides[Number(slide.dataset.extraSlide)],lang);
    }
    document.title = customCopy('page_title',MenuContent.strings.page_title.en);
    const credit = one('.credit-link');
    if (credit) replaceText(credit,customCopy('credit_name','@manos33__'));
    const settings = window.menuSettings;
    const details = one('#business-details');
    details.replaceChildren();
    function line(text,url) {
      if (!text) return;
      const entry = document.createElement(url?'a':'div');
      if (url) entry.href=url;
      entry.textContent = text;
      details.append(entry);
    }
    if (settings.phone) line(settings.phone,'tel:'+settings.phone.replace(/[^\d+]/g,''));
    if (/^https?:\/\//i.test(settings.maps_url)) line('Google Maps',settings.maps_url);
    if (window.presentation.wifi && settings.wifi_name) line('Wi-Fi · '+settings.wifi_name+' '+(settings.wifi_password || ''));
    const coffee=one('#s0 [data-block="coffee"]');
    const host=one('[data-coffee-copy]');
    if (coffee && host) {
      host.replaceChildren(coffee.cloneNode(true));
    }
    GuestMenu.renderEvents();
    updateSearchPlaceholder(lang);
  }

  return function(data) {
    const s = window.menuSettings = data.settings || {};
    const texts = window.menuTexts = Object.fromEntries(data.texts.map(t=>[t.key,t.translations]));
    const config = window.presentation = texts[MenuContent.configKey] || {};
    window.refreshHeader = renderCopy;
    updateSunsetTimers();
    visible(one('#splash-screen'),config.splash!==false);
    if (config.splash===false && config.welcome!==false) checkAndRunTour();
    visible(one('.credit-link').parentElement,config.creditLine!==false);
    all('[data-extra-slide]').forEach(n=>n.remove());
    all('.announce-slides > div').forEach((el,i)=>{
      el.classList.toggle('announce-slide',config['banner'+i]!==false);
      visible(el,config['banner'+i]!==false);
      el.classList.remove('active');
    });
    (config.slides || []).forEach((slide,i)=>{
      const el=document.createElement('div');
      el.dataset.extraSlide=i;
      el.className='announce-slide';
      el.innerHTML='<i class="fa-solid fa-bullhorn"></i> <span></span>';
      one('.announce-slides').append(el);
    });
    one('.announce-slide')?.classList.add('active');
    startBannerRotation();
    for (const el of all('[data-block]')) {
      const key = el.dataset.block;
      const show = {sunset:s.show_sunset_timer,spotify:s.show_spotify_card,
        cocktails:s.show_cocktail_quiz,pairing:config.pairing===true}[key] ?? config[key] ?? true;
      visible(el,show);
      if (key==='pairing' || key==='cocktails') el.style.display = show?'':'none';
    }
    for (const [selector,show] of [
      ['#winter-snow-layer,#snow-toggle',s.show_snow],
      ['.winter-edition-badge,.splash-winter-sub',s.show_winter_badge===true],
      ['#announceBanner',s.show_announce_bar===true && !!one('.announce-slide')],['#ambient-toggle',config.sound],
      ['[data-mode=food],.welcome-btn:nth-child(2)',s.show_food_section],
      ['[data-mode=drinks],.welcome-btn:first-child',s.show_drinks_section]
    ]) all(selector).forEach(el=>visible(el,show!==false));
    if (config.welcome===false && one('#welcome-modal.active')) {
      one('#welcome-modal').classList.remove('active');
      document.body.style.overflow='';
    }
    if (config.sound===false && one('#ambient-toggle.playing')) toggleAmbientSound();
    if (!menuStorage.getItem('saloon_theme')) {
      if (s.default_theme==='auto') detectAndApplyTheme();
      else if (s.default_theme) {
        document.body.classList.toggle('theme-dark',s.default_theme==='dark');
        one('#theme-toggle i').className = s.default_theme==='dark'?'fa-solid fa-sun':'fa-solid fa-moon';
      }
    }
    for (const [key,[selector,attr]] of Object.entries(MenuContent.assetLocations)) {
      asset(selector,attr,key.endsWith('_url')?s[key]:config[key]);
    }
    for(const el of all('[data-coffee-word]')) {
      const mask='url('+JSON.stringify(el.dataset.coffeeWord)+')';
      el.style.maskImage=mask;
      el.style.webkitMaskImage=mask;
    }
    for (const el of all('.mh-logo,.splash-logo,.mfooter-logo,.welcome-logo-svg')) {
      const old = remember(el);
      if (/^https?:\/\//i.test(config.logo)) {
        const img = new Image();
        img.src=config.logo;
        img.alt=document.title;
        img.style.cssText='max-width:100%;max-height:2em;object-fit:contain';
        img.onerror=()=>el.replaceChildren(...old.cloneNode(true).childNodes);
        el.replaceChildren(img);
      } else if (el.querySelector('img')) el.replaceChildren(...old.cloneNode(true).childNodes);
    }
    let colors=one('#published-colors');
    if (!colors) {
      colors=document.createElement('style');
      colors.id='published-colors';
      document.head.append(colors);
    }
    const rules=prefix=>MenuContent.palette.map(name=>{
      const hex=config[prefix+name];
      return /^#[a-f0-9]{6}$/i.test(hex)?'--'+name+':'+hex+';':'';
    }).join('');
    colors.textContent='body{'+rules('')+'}body.theme-dark{'+rules(config.separatePalettes?'night_':'')+'}';
    updateBrowserColor();
    document.body.style.fontFamily = ['Jost','Literata','Noto Sans'].includes(config.font)?config.font:'';

    const activeCats = data.categories.filter(c=>c.is_visible && s['show_'+c.mode+'_section']!==false);
    const activeSubs = data.subcategories.filter(sub=>sub.is_visible && activeCats.some(c=>c.id===sub.category_id)
      && data.items.some(i=>i.is_visible && i.category_id===sub.category_id && i.subcategory_id===sub.id));
    const targets = new Set(['s0',...[...activeCats,...activeSubs].map(c=>c.slug)]);
    const available = new Map(data.items.filter(p=>p.is_visible && !p.is_sold_out &&
      (p.subcategory_id ? activeSubs.some(sub=>sub.id===p.subcategory_id) : activeCats.some(c=>c.id===p.category_id))).map(p=>[p.id,p]));
    window.unavailableResults = new Set();
    window.resultTargets = {};
    for (const [,results] of Object.values(MenuContent.quizGroups)) {
      for (const result of results) {
        const key = result.copyKey;
        const id = config[key];
        if (!id) continue;
        const product = available.get(id);
        if (!product) { window.unavailableResults.add(key); continue; }
        texts[key+'_name'] = product.name;
        texts[key+'_price'] = {en:(product.variants?.length?product.variants:[product]).map(v=>Number(v.price).toFixed(2)).join(' / ')};
        if (Object.keys(product.description || {}).length) texts[key+(result.catId?'_desc':'_ingredients')]=product.description;
        window.resultTargets[key]=(activeSubs.find(c=>c.id===product.subcategory_id) || activeCats.find(c=>c.id===product.category_id)).slug;
      }
    }
    all('.wh-tile,.wh-cta').forEach((el,i)=>{
      const key = 'tile'+(i+1);
      const product = available.get(config[key+'Product']);
      const parent = product?.subcategory_id ? activeSubs.find(c=>c.id===product.subcategory_id) : activeCats.find(c=>c.id===product?.category_id);
      const target = config[key+'Product'] ? parent?.slug : config[key+'Target'] || remember(el).getAttribute('onclick')?.split("'")[1];
      visible(el,config[key]!==false && targets.has(target));
      el.onclick=()=>visitMenu(target);
      if (!product || !parent) return;
      texts[key+'_name'] = product.name;
      texts[key+'_price'] = {en:(product.variants?.length?product.variants:[product]).map(v=>Number(v.price).toFixed(2)+'€').join(' / ')};
    });
    const picks=one('[data-block="highlights"]');
    visible(picks,config.highlights!==false && !!picks.querySelector('.wh-tile:not(.cms-hidden)'));
    renderCopy(menuStorage.getItem('saloon_mode') || s.default_mode || 'food');
  };
})();
