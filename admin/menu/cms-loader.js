/**
 * SALOON BEACHBAR — DYNAMIC SUPABASE CMS LOADER (V4)
 * Hierarchy: Category (= Tab) -> Subcategory (= Section inside Tab) -> Product
 */
(function () {
  const SUPABASE_URL = 'https://sxurflrazvrjvuswlavs.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN4dXJmbHJhenZyanZ1c3dsYXZzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1MzkzNzksImV4cCI6MjExMzExNTM3OX0.lQKh0ZYtjTG65igERBEibtQSBC5VJA9AWb6qJ5L-gxM';

  const sb = !isMenuPreview && window.supabase?.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const CACHE_KEY = 'saloon_cms_cache_v4';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderMultilangSpans(jsonObj, languages) {
    if (!jsonObj) return '';
    const fallback = jsonObj.en || jsonObj.el || Object.values(jsonObj)[0] || '';
    return languages.map(l => {
      const txt = jsonObj[l.code] || fallback;
      return `<span lang-${esc(l.code)}>${esc(txt)}</span>`;
    }).join('');
  }

  function injectDynamicLanguageCSS(languages) {
    let styleEl = document.getElementById('cms-lang-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'cms-lang-style';
      document.head.appendChild(styleEl);
    }
    const allCodes = languages.map(l => l.code);
    const visible = languages.filter(l => l.is_visible);
    const count = Math.max(1, visible.length);

    const hideAll = allCodes.map(c => `[lang-${c}] { display: none; }`).join('\n');
    const showActive = allCodes.map(c => `body[data-lang="${c}"] [lang-${c}] { display: inline; }`).join('\n');

    const sliderWidth = `.lang-segmented-control { width: ${Math.max(160, count * 54)}px; }\n.lang-slider { width: calc((100% - 6px) / ${count}); }`;
    const sliderTransforms = visible.map((l, idx) =>
      `body[data-lang="${l.code}"] .lang-slider { transform: translateX(${idx * 100}%); }\n` +
      `body[data-lang="${l.code}"] .lang-segment-btn[data-code="${l.code}"] { color: #fff; }`
    ).join('\n');

    styleEl.textContent = `${hideAll}\n${showActive}\n${sliderWidth}\n${sliderTransforms}`;
  }

  function renderLanguageSwitchers(languages) {
    const visibleLangs = languages.filter(l => l.is_visible);
    if (visibleLangs.length === 0) return;

    let currentLang = document.body.getAttribute('data-lang') || 'el';
    if (!visibleLangs.some(l => l.code === currentLang)) {
      currentLang = visibleLangs[0].code;
      document.body.setAttribute('data-lang', currentLang);
    }

    document.documentElement.lang = currentLang;
    for (const ctrl of document.querySelectorAll('.lang-segmented-control')) {
      ctrl.classList.toggle('cms-many-languages',visibleLangs.length>5);
      ctrl.innerHTML = '<div class="lang-slider"></div>';
      for (const lang of visibleLangs) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.code = lang.code;
        button.className = 'lang-segment-btn';
        button.onclick=()=>changeLanguage(lang.code);
        button.textContent = (lang.flag || '')+' '+lang.label;
        ctrl.append(button);
      }
    }
  }

  function renderBadges(badges, isSoldOut, textsMap, languages) {
    let html = '';
    if (badges && badges.length) {
      badges.forEach(b => {
        if (b === 'V') html += ` <span class="vbadge">V</span>`;
        else if (b === 'CHEF') {
          if (window.presentation?.chefChoice===false) return;
          const label=textsMap.chef_legend?.translations || MenuContent.strings.chef_legend;
          html+=` <span class="chef-star" data-block="chefChoice"><i class="fa-solid fa-star" aria-hidden="true"></i><span class="visually-hidden">${renderMultilangSpans(label,languages)}</span></span>`;
        }
        else if (b === 'BEST_SELLER') html += ` <span class="cms-badge cms-badge-best">${renderMultilangSpans(textsMap.badge_best?.translations || MenuContent.strings.badge_best,languages)}</span>`;
        else if (b === 'SPICY') html += ` <span class="cms-badge cms-badge-spicy">${renderMultilangSpans(textsMap.badge_spicy?.translations || MenuContent.strings.badge_spicy,languages)}</span>`;
        else if (b === 'NEW') html += ` <span class="cms-badge cms-badge-new">${renderMultilangSpans(textsMap.badge_new?.translations || MenuContent.strings.badge_new,languages)}</span>`;
        else html += ` <span class="cms-badge">${esc(b)}</span>`;
      });
    }
    if (isSoldOut) {
      const soldTranslations = textsMap['sold_out_label']?.translations || { el: 'Εξαντλήθηκε', en: 'Sold Out' };
      html += ` <span class="cms-badge cms-badge-soldout">${renderMultilangSpans(soldTranslations, languages)}</span>`;
    }
    return html;
  }

  let recommended=new Map(),types=new Map();
  function price(option,currency='') {
    const regular=option.regularPrice?`<del>${currency}${Number(option.regularPrice).toFixed(2)}</del> `:'';
    return regular+currency+Number(option.price).toFixed(2);
  }
  function productProfile(item,languages) {
    const type=types.get(item.id),profile=item.profile||{};
    const spans=values=>renderMultilangSpans(values,languages);
    const caption=key=>spans(window.menuTexts[key]||MenuContent.strings[key]);
    if(type==='wine') {
      const values=key=>MenuContent.wineValues(key,profile[key]);
      const producer=values('producer');
      const fields=['origin','grape','sweetness'].filter(k=>MenuContent.label(values(k),'en')).map(k=>
        `<div data-wine="${k}"><dt>${caption(k)}</dt><dd>${spans(values(k))}</dd></div>`).join('');
      if(!fields&&!MenuContent.label(producer,'en')&&!MenuContent.label(profile.notes,'en')&&!MenuContent.label(profile.food,'en')) return '';
      return `<div class="product-profile wine-profile">
        ${MenuContent.label(producer,'en')?`<small>${caption('winery')} · ${spans(producer)}</small>`:''}
        ${fields?`<dl>${fields}</dl>`:''}
        ${MenuContent.label(profile.notes,'en')?`<p data-wine="notes">${spans(profile.notes)}</p>`:''}
        ${MenuContent.label(profile.food,'en')?`<p data-wine="food" class="wine-food"><i class="fa-solid fa-utensils"></i> <b>${caption('foodMatch')}</b> · ${spans(profile.food)}</p>`:''}</div>`;
    }
    if(type!=='cocktail') return '';
    const ratings=['sweetness','sourness','strength'].map(k=>{
      const n=Number(profile.ratings?.[k]);
      return n>0&&n<=5?`<div><span>${caption(k)}</span><span class="rating" role="img" aria-label="${n}/5">${Array.from({length:5},(_,i)=>`<i class="${i<n?'filled':''}"></i>`).join('')}</span></div>`:'';
    }).join('');
    return ratings?`<div class="product-profile cocktail-scale">${ratings}</div>`:'';
  }
  function spiritArt(s) {
    if(s.art) return `<img alt="" class="spirit-art" src="${esc(s.art)}" onerror="this.remove()">`;
    const forms={
      vodka:'M24 9h12v22l6 10v40q0 4-4 4H22q-4 0-4-4V41l6-10Z',
      gin:'M24 9h12v18q15 4 15 21v29q0 7-7 7H16q-7 0-7-7V48q0-17 15-21Z',
      whiskey:'M22 9h16v16l12 10v46l-4 4H14l-4-4V35l12-10Z',
      rum:'M23 9h14v18Q59 35 45 83H15Q1 35 23 27Z',
      tequila:'M24 9h12v22L53 50L43 84H17L7 50l17-19Z',
      aperitivo:'M24 9h12v20q10 6 10 14v41H14V43q0-8 10-14Z',
      liqueur:'M23 9h14v23Q67 65 40 84H20Q-7 65 23 32Z'
    };
    return `<svg class="spirit-art" aria-hidden="true" viewBox="0 0 80 96" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
      <circle cx="40" cy="49" r="36" fill="currentColor" opacity=".09" stroke="none"/>
      <path d="${forms[s.slug.replace('spirit-','')]||forms.gin}"/><path d="M24 16h12M21 47h18v22H21zM24 63h12M25 79h10"/>
      <circle cx="30" cy="55" r="4" fill="currentColor"/><path d="M47 55h29L62 70v14m-7 0h14M52 60h19M64 37v11m-5-5h10"/>
    </svg>`;
  }
  function renderDiscover(data,available) {
    const page=document.getElementById('s0');
    const blocks={events:document.getElementById('discoverEvents'),combos:document.getElementById('cms-discover-combos')};
    blocks.combos.hidden=data.settings.combos===false || !blocks.combos.children.length;
    const spans=values=>renderMultilangSpans(values,data.languages);
    function collection(id,heading,cards) {
      const box=document.getElementById(id)||document.createElement('section');
      box.id=id;
      box.hidden=!cards.length;
      box.innerHTML=cards.length?`<h2 class="cat-label"><span class="cat-icon-wrap" aria-hidden="true"><i class="fa-regular ${heading==='happy'?'fa-clock':'fa-star'}"></i></span><span>${spans(window.menuTexts[heading]||MenuContent.strings[heading])}</span></h2>
        <div class="specials-grid">${cards.join('')}</div>`:'';
      return box;
    }
    function dealHours(rule) {
      return rule?.from && rule?.until
        ? `<span class="deal-hours"><i class="fa-regular fa-clock" aria-hidden="true"></i>${esc(rule.from)} – ${esc(rule.until)}</span>` : '';
    }
    function productCard(item,heading,size,rule) {
      const img=item.image_url||item.icon_url;
      return `<button type="button" class="special-card" data-special="${heading}" data-detail="${esc(item.id)}">
        <span class="special-art" aria-hidden="true">
          ${img?`<img class="${item.image_url?'':'special-icon'}" loading="lazy" alt="" src="${esc(img)}" onerror="this.remove()">`:''}
          <i class="fa-solid ${rule?'fa-martini-glass-citrus':'fa-star'}"></i>
        </span>
        <span class="special-copy"><strong>${spans(item.name)}</strong>
          ${size.label?`<small>${spans(size.label)}</small>`:''}${dealHours(rule)}
        </span>
        <b>${price(size,'€')}</b><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`;
    }
    // A scheduled special returns automatically once its discounted price expires.
    const specials=[...data.specials].map(id=>available.get(id)).filter(i=>i&&!Service.discounted(i));
    blocks.specials=collection('todaySpecials','today',specials.map(i=>productCard(i,'today',i.variants?.[0]||i)));

    const rules=new Map((data.offers||[]).map(r=>[r.id,r]));
    const groups=new Map(),products=[];
    for(const item of available.values()) {
      let individual;
      for(const size of item.variants?.length?item.variants:[item]) {
        if(!size.regularPrice) continue;
        const rule=rules.get(size.dealId);
        if(!rule) continue;
        const group=rule.categories?.includes(item.category_id)
          ?data.categories.find(c=>c.id===item.category_id)
          :rule.subcategories?.includes(item.subcategory_id)&&data.subcategories.find(s=>s.id===item.subcategory_id);
        if(!group) {individual??=size;continue;}
        const amount=Number(rule.amount).toFixed(2).replace(/\.00$/,'');
        const badge=rule.mode==='fixed'?'€'+amount:rule.mode==='off'?'−€'+amount:'−'+Number(rule.percent)+'%';
        const hint=rule.size==='first'?(window.menuTexts.firstPrice||MenuContent.strings.firstPrice):rule.size==='single'?(window.menuTexts.singlePrice||MenuContent.strings.singlePrice):
          rule.size?.startsWith('label:')?size.label:null;
        const key=JSON.stringify([group.slug,rule.size,badge]);
        if(groups.has(key)) continue;
        groups.set(key,`<button type="button" class="special-card group-deal" data-deal-target="${esc(group.slug)}">
          <span class="special-art" aria-hidden="true"><i class="fa-solid ${esc(group.icon||'fa-tag')}"></i></span>
          <span class="special-copy"><strong>${spans(group.name)}</strong>
            ${hint?`<small>${spans(hint)}</small>`:''}${dealHours(rule)}
          </span>
          <b>${badge}</b><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`);
      }
      if(individual) products.push(productCard(item,'happy',individual,rules.get(individual.dealId)));
    }
    blocks.happy=collection('happyHour','happy',[...groups.values(),...products]);
    blocks.happy.querySelectorAll('[data-deal-target]').forEach(button=>{
      button.onclick=()=>visitMenu(button.dataset.dealTarget);
    });
    blocks.happy.hidden ||= data.settings.showHappyCard===false;
    // Headings with no enabled experiences should not leave a blank section.
    for(const [heading,children] of Object.entries({experiences:['coffee','hookah','photos'],info:['sunset','spotify']})) {
      page.querySelector('[data-block="'+heading+'"]').hidden=children.every(key=>
        page.querySelector('[data-block="'+key+'"]').classList.contains('cms-hidden'));
    }
    for(const key of Service.order(data.settings)) {
      const el=blocks[key]||page.querySelector('[data-block="'+key+'"]');
      if(el) page.append(el);
    }
  }
  function renderItemCard(item, languages, textsMap, layout) {
    const featured=item.favourite&&!item.is_sold_out;
    const badge=featured?` <span class="cms-badge house-pick">✦ ${renderMultilangSpans(window.menuTexts.favourite||MenuContent.strings.favourite,languages)}</span>`:'';
    const badgesHtml = badge+renderBadges(featured?item.badges?.filter(b=>b!=='BEST_SELLER'):item.badges, item.is_sold_out, textsMap, languages);
    const save=item.is_sold_out?'':'<button type="button" class="save-product"><i aria-hidden="true"></i></button>';
    const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;

    let priceHtml = '';
    if (hasVariants) {
      priceHtml = `<div class="item-price cms-variants-price" data-count="${item.variants.length}">` +
        item.variants.map(v => {
          const iconHtml = v.icon ? `<i class="fa-solid ${esc(v.icon)}" style="color:var(--accent); margin-right:4px;"></i>` : '';
          return `<span class="cms-var-pill"><span class="option-name">${iconHtml}${renderMultilangSpans(v.label, languages)}</span><strong>${price(v)}</strong></span>`;
        }).join(' ') +
        `</div>`;
    } else {
      priceHtml = `<div class="item-price">${price(item)}</div>`;
    }

    const repeatedWineDetail=types.get(item.id)==='wine'&&item.profile?.importedDetail &&
      Object.values(item.description||{}).every(v=>!v||v===item.profile.importedDetail) && (item.profile.grape||item.profile.origin||item.profile.sweetness);
    // Only suppress a size caption when all provided translations repeat the options.
    const normalizeSize=s=>s.replace(/(\d)\.0(?=L)/g,'$1').replace(/[\s·()]/g,'');
    const redundantSize=hasVariants && item.variants.length>1 &&
      ['Small (300ml)','Small · Large','Single · Double','Hot','Orange','0.5L · 1.0L'].includes(item.description?.en) &&
      Object.entries(item.description).every(([lang,description])=>{
        if(!description) return true;
        const labels=item.variants.map(v=>normalizeSize(MenuContent.label(v.label,lang)));
        const caption=normalizeSize(description);
        return caption===labels[0] || caption===labels.join('');
      });
    const descHtml = (!redundantSize && !repeatedWineDetail && item.description && Object.keys(item.description).length > 0)
      ? `<div class="item-desc">${renderMultilangSpans(item.description, languages)}</div>`
      : '';

    const extrasList = Array.isArray(item.extras) ? item.extras : [];
    const extrasHtml = extrasList.length > 0
      ? `<div class="cms-item-extras">${extrasList.map(ex => {
          const fee = Number(ex.price || 0);
          return `<span class="cms-extra-pill">${renderMultilangSpans(ex.label, languages)}${fee > 0 ? ` <strong>+€${fee.toFixed(2)}</strong>` : ''}</span>`;
        }).join('')}</div>`
      : '';

    const type=types.get(item.id);
    const discounted=(hasVariants?item.variants:[item]).some(v=>v.regularPrice);
    const profileHtml=productProfile(item,languages);
    const expand=(item.image_url||layout==='signature'||descHtml||profileHtml||MenuContent.label(item.taste,'en')||recommended.get(item.id)?.length)
      ?`<button type="button" class="density-expand" aria-expanded="false">
        <i class="fa-solid fa-chevron-down" aria-hidden="true"></i><span class="sr-product">${renderMultilangSpans(item.name,languages)}</span>
      </button>`:'';
    const details=`
            ${discounted?`<span class="sale-label"><i class="fa-regular fa-clock"></i> ${renderMultilangSpans(window.menuTexts.happy||MenuContent.strings.happy,languages)}</span>`:''}
            ${type==='cocktail'&&layout!=='signature'&&MenuContent.label(item.taste,'en')?`<span class="taste-tag">${renderMultilangSpans(item.taste,languages)}</span>`:''}
            ${profileHtml}

            ${extrasHtml}
            ${item.allergens?.length?`<div class="allergen-line">${renderMultilangSpans(textsMap.allergens_caption?.translations||MenuContent.strings.allergens_caption,languages)} · ${esc(item.allergens.join(', '))}</div>`:''}
            ${(recommended.get(item.id)||[]).map(({p,pair})=>{
              const size=p.variants?.find(v=>MenuContent.label(v.label,'en')===pair.size)||p.variants?.[0]||p;
              return `<button class="pairing-link" data-pair="${esc(p.id)}">
              <i class="fa-solid fa-wine-glass"></i><span><small>${renderMultilangSpans(textsMap.pairing_caption?.translations||MenuContent.strings.pairing_caption,languages)}</small>
              <strong>${renderMultilangSpans(p.name,languages)}${size.label?' · '+renderMultilangSpans(size.label,languages):''}</strong>
              ${MenuContent.label(pair.reason,'en')?`<span class="pairing-reason">${renderMultilangSpans(pair.reason,languages)}</span>`:''}</span>
              <b>${price(size,'€')}</b><i class="fa-solid fa-angle-right"></i></button>`;
            }).join('')}`;
    if (layout==='signature') {
      return `<article data-product="${esc(item.id)}" class="sig-card ${item.is_sold_out?'cms-sold-out':''}">
        ${item.image_url?`<img class="sig-card-img" loading="lazy" decoding="async" src="${esc(item.image_url)}" alt="" onerror="this.remove()">`:''}
        <div class="sig-card-body">
          ${expand}
          <header class="sig-heading">
            <span class="sig-illustration" aria-hidden="true">
              ${!item.image_url&&item.icon_url?`<img class="sig-icon" loading="lazy" src="${esc(item.icon_url)}" alt="" onerror="this.remove()">`:''}
              <i class="fa-solid fa-martini-glass-citrus"></i>
            </span>
            <div class="sig-label">
              ${MenuContent.label(item.taste,'en')?`<div class="taste-tag">${renderMultilangSpans(item.taste,languages)}</div>`:''}
              <h3 class="sig-card-name">${renderMultilangSpans(item.name,languages)}${badgesHtml}</h3>
            </div>
            ${save}
          </header>
          ${descHtml}
          ${details}
          <div class="sig-price">${priceHtml}</div>
        </div>
      </article>`;
    }
    // No loading="lazy" so mobile browsers load images immediately inside hidden/switched tabs
    const imgHtml = item.image_url
      ? `<img decoding="async" src="${esc(item.image_url)}" alt="" class="cms-item-thumb" onerror="this.style.display='none'">`
      : '';

    return `
      <div data-product="${esc(item.id)}" class="item ${type==='wine'?'wine-card':type==='cocktail'?'classic-cocktail':''} ${item.is_sold_out ? 'cms-sold-out' : ''}">
        <div class="cms-item-row-wrap">
          ${imgHtml}
          <div class="product-main" style="flex:1; min-width:0;">
            ${expand}
            <div class="item-header">
              <div class="item-title">${renderMultilangSpans(item.name, languages)}${badgesHtml}${save}</div>
              ${priceHtml}
            </div>
            ${descHtml}
            ${details}
          </div>
        </div>
      </div>
    `;
  }

  function renderExtrasBox(extras, languages) {
    if (!Array.isArray(extras) || extras.length === 0) return '';
    return `
      <div class="cms-cat-extras-box">
        <span class="cms-cat-extras-title"><i class="fa-solid fa-plus-circle"></i> ${renderMultilangSpans(window.menuTexts.extras_label || MenuContent.strings.extras_label, languages)}:</span>
        <div class="cms-cat-extras-pills">
          ${extras.map(ex => {
            const fee = Number(ex.price || 0);
            return `<span class="cms-extra-pill">${renderMultilangSpans(ex.label, languages)}${fee > 0 ? ` <strong>+€${fee.toFixed(2)}</strong>` : ''}</span>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  function buildCategoryInnerHTML(cat, subcats, items, languages, textsMap) {
    const catSubs = subcats.filter(s => s.category_id === cat.id && s.is_visible && items.some(i=>i.is_visible && i.category_id===cat.id && i.subcategory_id===s.id));
    const catItems = items.filter(i => i.category_id === cat.id && i.is_visible);

    let html = `
      <div class="sec-title">${renderMultilangSpans(cat.name, languages)}</div>
      ${cat.subtitle && Object.keys(cat.subtitle).length ? `<div class="sec-en">${renderMultilangSpans(cat.subtitle, languages)}</div>` : ''}
      <div class="sec-divider"></div>
      ${cat.slug==='d5'?'<div data-coffee-copy></div>':''}
      ${renderExtrasBox(cat.extras, languages)}
    `;

    if (!catItems.some(i=>!i.subcategory_id || catSubs.some(s=>s.id===i.subcategory_id))) {
      html+='<p class="filter-empty">'+renderMultilangSpans(textsMap.filter_empty?.translations||MenuContent.strings.filter_empty,languages)+'</p>';
    }
    // Sticky Quick Subcategory Jump Bar if there are 2+ subcategories
    if (catSubs.length >= 2) {
      html += `<div class="food-jump-bar">` + catSubs.map((s, idx) => `
        <a href="#${esc(s.slug)}" class="food-jump-pill ${idx === 0 ? 'active' : ''}" data-cat="${esc(s.slug)}"
           onclick="jumpToSectionPill('${esc(s.slug)}', this); return false;">
          <i class="fa-solid ${esc(s.icon)}"></i>
          ${renderMultilangSpans(s.name, languages)}
        </a>
      `).join('') + `</div>`;
    }

    // Items without a subcategory (top of tab)
    const ungrouped = catItems.filter(i => !i.subcategory_id);
    if (ungrouped.length > 0) {
      html += `<div class="cms-items-list">${ungrouped.map(i => renderItemCard(i, languages, textsMap)).join('')}</div>`;
    }

    // Items grouped by Subcategory
    catSubs.forEach(s => {
      const subItems = catItems.filter(i => i.subcategory_id === s.id);
      if (subItems.length === 0) return;
      const layout=s.layout || ((window.presentation['grid_'+s.slug] ?? s.slug==='cat-appetizers')?'grid':'list');
      const listClass={signature:'signature-list',spirits:'cms-items-list',smoothies:'cms-items-list',grid:'appetizers-grid'}[layout]||'cms-items-list';
      const spirits=layout==='spirits';
      if(s.dropdown ?? (spirits && window.menuSettings.spirits!==false)) {
        const useArt=spirits && !s.useIcon;
        html+=`<details class="spirit-library" id="${esc(s.slug)}">
          <summary>${useArt?spiritArt(s):`<span class="section-symbol"><i class="fa-solid ${esc(s.icon)}"></i></span>`}<span class="spirit-acc-title">${renderMultilangSpans(s.name,languages)}
          ${spirits?`<small>${renderMultilangSpans(Service.introduction(s),languages)}</small>`:''}</span>
          <span class="spirit-count">${subItems.length}</span><i class="fa-solid fa-chevron-down"></i></summary>
          ${renderExtrasBox(s.extras,languages)}
          <div class="${listClass}">${subItems.map(i=>renderItemCard(i,languages,textsMap,layout)).join('')}</div>
        </details>`;
        return;
      }
      const framed=['spirits','smoothies'].includes(layout);
      html += `
        ${framed?`<section class="drink-group ${layout}">`:''}
        <div class="cat-label" id="${esc(s.slug)}" style="scroll-margin-top: 124px;">
          <div class="cat-icon-wrap"><i class="fa-solid ${esc(s.icon)}"></i></div>
          <span>${renderMultilangSpans(s.name, languages)}</span>
          ${layout==='smoothies'?'<img class="smoothies-logo" alt="Frudose" src="frudoseLogo.webp">':''}
        </div>
        ${renderExtrasBox(s.extras, languages)}
        <div class="${listClass}">
          ${subItems.map(i => renderItemCard(i, languages, textsMap, layout)).join('')}
        </div>
        ${framed?'</section>':''}
      `;
    });

    return html;
  }

  function renderModeTabsAndSections(mode, navSelector, sectionsId, categories, subcats, items, languages, textsMap) {
    const navInner = document.querySelector(`#nav-${mode} .nav-inner`);
    const sectionsWrap = document.getElementById(sectionsId);
    if (!navInner || !sectionsWrap) return;

    const prevActive = sectionsWrap.querySelector('.sec.active');
    const prevActiveId = prevActive?.id || 's0';
    const modeCats = categories.filter(c => c.mode === mode && c.is_visible);
    const discoverLabel = textsMap['discover_tab_label']?.translations || { el: 'Ανακαλύψτε', en: 'Discover' };
    const btnClass = mode === 'food' ? 'nav-btn-food' : 'nav-btn-drinks';

    navInner.innerHTML = `
      <button class="nav-btn ${btnClass} offers-tab ${prevActiveId === 's0' ? 'active' : ''}" onclick="showCategory('s0', this, '${mode}')">
        <i class="fa-solid fa-compass" style="margin-right:5px;"></i>${renderMultilangSpans(discoverLabel, languages)}
      </button>
    ` + modeCats.map(c => `
      <button class="nav-btn ${btnClass} ${prevActiveId === c.slug ? 'active' : ''}" onclick="showCategory('${esc(c.slug)}', this, '${mode}')">
        <i class="fa-solid ${esc(c.icon)}" style="margin-right:5px;opacity:0.8;"></i>${renderMultilangSpans(c.name, languages)}
      </button>
    `).join('');

    Array.from(sectionsWrap.children).forEach(child => {
      if (child.id !== 's0') child.remove();
    });

    modeCats.forEach(c => {
      const isCurrent = prevActiveId === c.slug;
      const secDiv = document.createElement('div');
      secDiv.className = `sec${isCurrent ? ' active' : ''}`;
      secDiv.id = c.slug;
      secDiv.style.display = isCurrent ? 'block' : 'none';
      secDiv.innerHTML = buildCategoryInnerHTML(c, subcats, items, languages, textsMap);
      sectionsWrap.appendChild(secDiv);
    });

  }

  function offerPrice(combo) {
    if (combo.price==null) return '';
    const cents=Math.round(Number(combo.price)*100);
    const original=Math.round(Number(combo.original_price)*100);
    const discount=original>cents;
    return `<div class="cms-combo-price-row">
      <strong class="cms-combo-price">€${(cents/100).toFixed(2)}</strong>
      ${discount?`<del class="cms-combo-orig">€${(original/100).toFixed(2)}</del>
        <span class="cms-combo-saving">−€${((original-cents)/100).toFixed(2)}</span>`:''}
    </div>`;
  }

  function renderDiscoverCombos(combos, languages, textsMap) {
    const s0 = document.getElementById('s0');
    if (!s0) return;
    const visibleCombos = combos.filter(c => c.is_visible);

    let container = document.getElementById('cms-discover-combos');
    if (!container) {
      container = document.createElement('div');
      container.id = 'cms-discover-combos';
      const divider = s0.querySelector('.sec-divider');
      if (divider && divider.nextSibling) {
        s0.insertBefore(container, divider.nextSibling);
      } else {
        s0.appendChild(container);
      }
    }

    const events=document.createElement('section');
    events.id='discoverEvents';
    document.getElementById(events.id)?.remove();
    container.before(events);

    if (visibleCombos.length === 0) {
      container.innerHTML = '';
      return;
    }

    const heading = textsMap['combos_heading']?.translations || { el: 'Combos & Προσφορές', en: 'Combos & Offers' };
    container.innerHTML = `
      <h2 class="cat-label">
        <span class="cat-icon-wrap" aria-hidden="true"><i class="fa-solid fa-fire"></i></span>
        <span>${renderMultilangSpans(heading, languages)}</span>
      </h2>
      <div class="cms-combo-grid">
        ${visibleCombos.map(c => `
          <article class="cms-combo-card cms-style-${esc(c.accent_style || 'warm')}"
               ${c.target_category_slug ? `data-target="${esc(c.target_category_slug)}"` : ''}>
            ${c.image_url ? `<img decoding="async" loading="lazy" src="${esc(c.image_url)}" class="cms-combo-img" alt="" onerror="this.remove()">` : ''}
            <div class="cms-combo-body">
              ${MenuContent.label(c.badge,'en') ? `<span class="cms-combo-badge">
                <i class="fa-solid ${c.card_type==='spotlight'?'fa-star':c.card_type==='promo'?'fa-tag':'fa-utensils'}" aria-hidden="true"></i>
                ${renderMultilangSpans(c.badge, languages)}</span>` : ''}
              <h3 class="cms-combo-title">${renderMultilangSpans(c.title, languages)}</h3>
              ${c.subtitle && Object.keys(c.subtitle).length ? `<div class="cms-combo-sub">${renderMultilangSpans(c.subtitle, languages)}</div>` : ''}
              ${c.description && Object.keys(c.description).length ? `<p class="cms-combo-desc">${renderMultilangSpans(c.description, languages)}</p>` : ''}
            </div>
            ${offerPrice(c)}
          </article>
        `).join('')}
      </div>
    `;
  }

  let lastSnapshot,liveReady=false;
  let loading = false;
  function applyAllCMSData(data) {
    if (!data.languages.some(l=>l.is_visible) || data.languages.some(l=>!/^[a-z]{2,3}(-[a-z]{2})?$/.test(l.code)))
      throw new Error('Invalid language configuration');
    const slugs = new Set(['s0']);
    for (const row of [...data.categories,...data.subcategories]) {
      if (!/^[a-zA-Z0-9_-]+$/.test(row.slug) || slugs.has(row.slug)) throw new Error('Invalid or duplicate menu ID');
      slugs.add(row.slug);
    }
    const settings = data.settings || {};
    const enabled = mode=>settings['show_'+mode+'_section']!==false;
    if (!enabled('food') && !enabled('drinks')) throw new Error('No enabled mode');
    const current = window.initialMenu || {mode:menuStorage.getItem('saloon_mode'),id:menuStorage.getItem('saloon_category')};
    const mode = [current.mode,settings.default_mode,'food','drinks'].find(m=>['food','drinks'].includes(m) && enabled(m));
    const query = document.getElementById('searchInput').value;
    const textsMap = Object.fromEntries(data.texts.map(t=>[t.key,t]));
    MenuContent.alignSections(data.items,data.subcategories);
    injectDynamicLanguageCSS(data.languages);
    renderLanguageSwitchers(data.languages);
    recommended=new Map();
    const categories=new Map(data.categories.map(c=>[c.id,c]));
    types=new Map(data.items.map(item=>{
      const type=Service.profileType(item,categories.get(item.category_id));
      return [item.id,data.settings[type]===false?'plain':type];
    }));
    const available=new Map(data.items.filter(i=>i.is_visible&&!i.is_sold_out &&
      data.categories.some(c=>c.id===i.category_id&&c.is_visible&&enabled(c.mode)) &&
      (!i.subcategory_id||data.subcategories.some(s=>s.id===i.subcategory_id&&s.is_visible))).map(i=>[i.id,i]));
    for (const pair of data.pairings||[]) {
      const {source,target}=pair;
      if (!available.has(source)||!available.has(target)) continue;
      if (!recommended.has(source)) recommended.set(source,[]);
      recommended.get(source).push({p:available.get(target),pair});
    }
    const expanded=[...document.querySelectorAll('details.spirit-library[open]')].map(el=>el.id);
    applyPresentation(data);
    renderDiscoverCombos(data.combos,data.languages,textsMap);
    renderDiscover(data,available);
    for (const m of ['food','drinks']) {
      renderModeTabsAndSections(m,'.nav-btn-'+m,m+'-sections',data.categories,data.subcategories,data.items,data.languages,textsMap);
    }
    for(const id of expanded) {
      const group=document.getElementById(id);
      if(group) group.open=true;
    }
    document.querySelectorAll('.cms-combo-card[data-target]').forEach(card=>{
      const node=document.getElementById(card.dataset.target);
      const section=node?.closest('.sec');
      const targetMode=section?.parentElement.id==='drinks-sections'?'drinks':'food';
      if (section && (section.id==='s0' || enabled(targetMode))) {
        card.setAttribute('role','link');
        card.tabIndex=0;
        card.onclick=()=>visitMenu(card.dataset.target);
        card.onkeydown=event=>{
          if (event.key==='Enter') { event.preventDefault(); card.click(); }
        };
      }
    });
    const target = findTab(mode,current.id) || findTab(mode,'s0');
    switchMode(mode,document.querySelector('[data-mode='+mode+']'));
    showCategory(tabId(target),target,mode);
    if (query) {
      document.getElementById('searchInput').value=query;
      handleSearch();
    }
    window.initialMenu = null;
    document.body.classList.remove('menu-loading');
  }

  async function loadCMS() {
    if (loading || !sb) return;
    loading = true;
    try {
      const response=await sb.rpc('saloon_live');
      let fresh=response.data;
      // During the one-time V3 rollout only, the RPC may not yet be installed.
      if (response.error?.code==='PGRST202' && !lastSnapshot?.includes('"collectionId"')) {
        const rows = table=>MenuContent.rows(sb,table);
        const results = await Promise.all([
          rows('languages'),sb.from('site_settings').select('*').eq('id',1).single(),
          MenuContent.rows(sb,'site_texts','key'),rows('menu_categories'),
          rows('menu_subcategories'),rows('menu_items'),rows('discover_combos')
        ]);
        for (const result of results) if (result.error) throw result.error;
        const [languages,settings,texts,categories,subcategories,items,combos] = results.map(r=>r.data);
        fresh = {languages,settings,texts,categories,subcategories,items,combos};
      } else if (response.error || !fresh) throw response.error||new Error('No active menu');
      const snapshot = JSON.stringify(fresh);
      if (snapshot===lastSnapshot && liveReady) return;
      GuestMenu.load(fresh,applyAllCMSData,sb);
      lastSnapshot=snapshot;
      liveReady=true;
      try { menuStorage.setItem(CACHE_KEY,snapshot); } catch (e) { console.warn('Menu cache unavailable',e); }
    } catch (err) {
      offerRetry();
      console.warn('Keeping the last complete menu',err);
    } finally { loading=false; }
  }

  function offerRetry() {
    if (!document.body.classList.contains('menu-loading')) return;
    document.querySelector('#menuLoading p').textContent='The menu is unavailable. Please try again or ask our team.';
    document.querySelector('#menuLoading button').hidden=false;
  }
  function start() {
    setTimeout(offerRetry,10000);
    if (isMenuPreview) {
      window.addEventListener('message',e=>{
        if (e.origin===location.origin && e.source===parent && e.data?.type==='preview-menu') GuestMenu.load(e.data.data,applyAllCMSData,null);
      });
      return;
    }
    try {
      const cached=menuStorage.getItem(CACHE_KEY);
      if (cached) {
        GuestMenu.load(JSON.parse(cached),applyAllCMSData,null);
        lastSnapshot=cached;
      }
    } catch (err) { console.warn('Ignoring invalid menu cache',err); }
    if (!sb) offerRetry();
    loadCMS();
    window.addEventListener('online',loadCMS);
    document.addEventListener('visibilitychange',()=>{ if (!document.hidden) loadCMS(); });
    window.addEventListener('storage',e=>{ if (e.key==='saloon_menu_published') loadCMS(); });
    setInterval(()=>{ if (!document.hidden) loadCMS(); },30000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
