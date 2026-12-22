// Profile data stays on the product. Offers refer to product IDs, never a copy of the price.
function profileFields(item,categoryId) {
  const profile=item?.profile||{};
  const type=Service.profileType(item,state.categories.find(c=>c.id===categoryId));
  return `<details class="lang-box" ${type!=='plain'?'open':''}><summary>Product profile</summary>
    <select aria-label="Profile type" class="select" id="profileType" onchange="showProfileFields()">
      ${Object.entries({plain:'Standard',wine:'Wine',cocktail:'Cocktail'}).map(([v,label])=>`<option value="${v}" ${type===v?'selected':''}>${label}</option>`).join('')}
    </select>
    <div id="wineFields" ${type==='wine'?'':'hidden'}>
      ${['producer','origin','grape','sweetness'].map(key=>`
        <details><summary>${MenuContent.strings[key==='producer'?'winery':key].en} · ${esc(MenuContent.label(MenuContent.wineValues(key,profile[key]),'en')||'Add')}</summary>
          ${buildLangInputs('wine_'+key,MenuContent.wineValues(key,profile[key]),false,false)}
        </details>`).join('')}
      <p>Tasting notes</p>${buildLangInputs('wine_notes',profile.notes||{},true,false)}
      <p>Food recommendations</p>${buildLangInputs('wine_food',profile.food||{},false,false)}
      <small>Link to individual dishes under Menu → Pairings.</small>
    </div>
    <div id="cocktailFields" ${type==='cocktail'?'':'hidden'}>
      <p>Rate from 1 to 5. Leave unknown values blank. Strength is a sensory rating.</p>
      <div class="tools">${['sweetness','sourness','strength'].map(key=>`<label class="profile-field">${key}
        <select class="select" id="rate-${key}">${[0,1,2,3,4,5].map(n=>`<option value="${n}" ${profile.ratings?.[key]===n?'selected':''}>${n||'Off'}</option>`).join('')}</select></label>`).join('')}</div>
      <small>Set the taste label under Cocktail flavour below.</small>
    </div></details>`;
}
function showProfileFields() {
  byId('itemIconUrl').closest('details').hidden=byId('profileType').value!=='cocktail';
  for (const kind of ['wine','cocktail']) byId(kind+'Fields').hidden=byId('profileType').value!==kind;
}
function collectProfile(item) {
  const profile={...item?.profile,type:byId('profileType').value,notes:collectLangInputs('wine_notes'),food:collectLangInputs('wine_food'),ratings:{}};
  for (const key of ['producer','origin','grape','sweetness']) profile[key]=collectLangInputs('wine_'+key);
  for (const key of ['sweetness','sourness','strength']) profile.ratings[key]=Number(byId('rate-'+key).value);
  return {profile};
}

function dealTitle(r) {
  const euros='€'+Number(r.amount).toFixed(2);
  return r.mode==='fixed'?euros+' each':r.mode==='off'?euros+' off':Number(r.percent)+'% off';
}
function offerTargets(rule) {
  const parts=[];
  for(const key of ['categories','subcategories','products']) {
    const rows=key==='products'?state.items:state[key];
    for(const id of rule[key]||[]) {
      const row=rows.find(item=>item.id===id);
      parts.push((key==='products'?'':'All · ')+(getLabel(row?.name)||'Missing selection'));
    }
  }
  return parts.map(esc).join(' · ');
}
const week=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function renderSchedules() {
  const now=MenuContent.localMinute();
  const rules=studio.doc.offers||[];
  const schedules=byId('discoverSchedules');
  const selection=schedules.dataset.selection;
  const kinds=selection==='specials'?['special']:selection==='happy'?['happy']:['special','happy'];
  const cards=kinds.map(kind=>{
      const special=kind==='special';
      const disabled=studio.doc.settings[special?'specials':'happy']===false;
      const rows=rules.filter(r=>r.kind===kind);
      return `<section class="card schedule" data-schedule="${kind}"><h2>${special?"Today's specials":"Happy Hour"}</h2>
      ${sectionVisible(special?'specials':'happy')?'':'<p>Hidden on Discover. Use the eye in All sections to show it.</p>'}
      <p>${special?'Feature selected products for one day. Products on an active deal appear only in Happy Hour.':'Choose products or entire groups. Overlapping deals use the lowest price and never stack.'}</p>
      <div class="tools">
        <button class="btn btn-olive" onclick="openSchedule('${kind}')">＋ ${special?'Choose specials':'Add Happy Hour'}</button>
        <button class="btn btn-ghost" onclick="editDiscoverCopy('${special?'specials':'happy'}')">Edit wording</button>
      </div>
      ${rows.map(r=>`<article>
        <small>${disabled?'Feature off':!r.enabled?'Paused':Service.active(r,now)?'Active in draft':(special?r.date:r.end)<now.slice(0,10)?'Ended':'Scheduled'}</small>
        <h3>${special?esc(r.date):esc(r.from+' – '+r.until)+' · '+esc(dealTitle(r))}</h3>
        ${special?'':`<p>${r.days.map(d=>week[d]).join(' · ')} ${esc([r.start,r.end].filter(Boolean).join(' → '))}</p>`}
        <p>${offerTargets(r)}</p>
        <button class="btn btn-ghost" onclick="openSchedule('${kind}','${r.id}')">Edit selection</button>
      </article>`).join('')}</section>`;
    }).join('');
  byId('discoverPricing').innerHTML=`<h2>Discount pricing</h2>
    <p>Athens time · ${now.replace('T',' · ')} · Hiding the list leaves discounted prices active.</p>
    <div class="tools"><label class="check-pill"><input type="checkbox" ${state.settings.happy===false?'':'checked'} onchange="changeDiscover('happyPricing',0,this.checked)"> Enable Happy Hour pricing</label></div>`;
  byId('discoverPricing').hidden=selection==='specials';
  schedules.classList.toggle('grid-2',kinds.length>1);
  schedules.innerHTML=cards;
}
function openSchedule(kind,id) {
  const rule=studio.doc.offers?.find(r=>r.id===id);
  const special=kind==='special';
  const date=MenuContent.localMinute().slice(0,10);
  const field=(title,key,type,value='',required=false)=>`<label>${title}
    <input class="input" id="offer-${key}" type="${type}" ${required?'required':''} value="${esc(rule?.[key]??value)}"></label>`;
  const modes={percent:'Percentage off',fixed:'Set a price (€)',off:'Euros off'};
  const sizes={all:'All prices and sizes',first:'First price only',single:'Products without sizes'};
  for(const item of state.items) for(const v of item.variants||[]) {
    const label=MenuContent.label(v.label,'en');
    if(label) sizes['label:'+label]=label+' only';
  }
  if(rule?.size&&!sizes[rule.size]) sizes[rule.size]='Missing size · '+rule.size.slice(6);
  const options=(values,current)=>Object.entries(values).map(([v,label])=>`<option value="${esc(v)}" ${current===v?'selected':''}>${esc(label)}</option>`).join('');
  const target=(key,row,name,note='')=>`<label class="offer-target">
    <input type="checkbox" name="${key}" value="${esc(row.id)}" ${rule?.[key]?.includes(row.id)?'checked':''}>
    <span>${esc(name)} <small>${esc(note)}</small></span></label>`;
  openModal(special?"Today's specials":"Happy Hour",`<form id="offerForm">
    <h3 class="offer-step">1 · What goes on offer?</h3>
    ${special?'':'<small>Groups automatically include new products. Search only filters this list.</small>'}
    <input class="input" type="search" placeholder="Find a product or category" aria-label="Search selection" id="offerSearch">
    <div class="offer-products">${state.categories.map(c=>{
      const name=getLabel(c.name);
      const groups=state.subcategories.filter(s=>s.category_id===c.id);
      const items=state.items.filter(i=>i.category_id===c.id);
      return `<section data-name="${esc(name)}">
        ${special?`<strong>${esc(name)}</strong>`:target('categories',c,'All '+name,c.mode)}
        ${[null,...groups].map(sub=>{
          const rows=items.filter(i=>(i.subcategory_id||null)===(sub?.id||null));
          if(!rows.length&&(!sub||special)) return '';
          const label=sub?getLabel(sub.name):'';
          return `<div data-group="${esc(label)}">
            ${sub?(special?`<strong>${esc(label)}</strong>`:target('subcategories',sub,'All '+label)):''}
            ${rows.map(i=>target('products',i,getLabel(i.name),'€'+Number(i.price).toFixed(2)+(i.is_visible?'':' · Hidden'))).join('')}
          </div>`;
        }).join('')}</section>`;
    }).join('')}</div>
    ${special?field('2 · Feature on','date','date',date,true):`
      <h3 class="offer-step">2 · How much?</h3><div class="grid-2">
        <label>Pricing<select class="select" id="offer-mode">${options(modes,rule?.mode)}</select></label>
        <label id="percentField">Percentage off<input class="input" type="number" min="1" max="99" required id="offer-percent" value="${Number(rule?.percent||20)}"></label>
        <label id="amountField">Amount (€)<input class="input" type="number" min="0.01" step="0.01" required id="offer-amount" value="${esc(rule?.amount??'')}"></label>
      </div>
      <label>Apply to<select class="select" id="offer-size">${options(sizes,rule?.size)}</select></label>
      <details class="offer-time" open><summary>3 · When? · Athens time</summary>
      <div class="grid-2">${field('From','from','time','17:00',true)}${field('Until','until','time','19:00',true)}
      ${field('First day · optional','start','date')}${field('Last day · optional','end','date')}</div>
      <div class="weekdays">${[1,2,3,4,5,6,0].map(d=>`<label><input type="checkbox" name="weekday" value="${d}" ${!rule||rule.days.includes(d)?'checked':''}> ${week[d]}</label>`).join('')}</div>
      <small>Overnight offers follow the day they start.</small></details>`}
    <div id="offerSummary"></div>
    <label><input type="checkbox" id="offerEnabled" ${rule?.enabled===false?'':'checked'}> Enabled</label>
    <div class="tools form-actions"><button class="btn btn-olive">Save to draft</button>
    ${rule?'<button type="button" id="removeOffer" class="btn btn-danger">Remove</button>':''}</div></form>`);
  const form=byId('offerForm');
  const values=name=>[...form.querySelectorAll('[name="'+name+'"]:checked')].map(el=>el.value);
  function selection() {
    const products=values('products');
    if(special) return {products};
    const mode=byId('offer-mode').value;
    return {products,categories:values('categories'),subcategories:values('subcategories'),mode,
      size:byId('offer-size').value,...(mode==='percent'?{percent:Number(byId('offer-percent').value)}:{amount:Number(byId('offer-amount').value)})};
  }
  form.previewDraft=doc=>{
    const now=MenuContent.localMinute();
    // Only the isolated copy sees this schedule. Ignore competing promotions to show the chosen deal.
    const hour=now.slice(11);
    const minute=(Number(hour.slice(0,2))*60+Number(hour.slice(3))+60)%1440;
    const until=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
    doc.offers=[{kind,...selection(),id:'current',enabled:true,date:now.slice(0,10),from:hour,until,days:[0,1,2,3,4,5,6]}];
    doc.settings[special?'specials':'happy']=true;
    if(!special) doc.settings.showHappyCard=true;
  };
  LiveEditor.follow('discover');
  function preview() {
    const selected=selection();
    const matches=state.items.filter(i=>Service.matches(selected,i));
    const box=byId('offerSummary');
    if(special) {box.textContent=matches.length+' selected';return;}
    const percent=selected.mode==='percent';
    byId('percentField').hidden=byId('offer-percent').disabled=!percent;
    byId('amountField').hidden=byId('offer-amount').disabled=percent;
    const rows=[];
    for(const i of matches) {
      const item=Service.priceFor({...i,is_sold_out:false},new Map([[i.id,[selected]]]));
      for(const size of item.variants?.length?item.variants:[item]) {
        if(size.regularPrice) rows.push(`<div>${esc(getLabel(item.name))} ${esc(getLabel(size.label))} <b>€${Number(size.regularPrice).toFixed(2)} → €${size.price.toFixed(2)}</b></div>`);
      }
    }
    const expanded=box.querySelector('details')?.open;
    box.innerHTML=`<details ${expanded?'open':''}><summary>${matches.length} products selected · ${rows.length} prices reduced</summary>${rows.join('')}</details>
      <small>Only lower, positive prices apply. Sold-out items stay full price.</small>`;
    return rows.length;
  }
  form.oninput=e=>{
    if(e.target.id==='offerSearch') return;
    if(e.target.id==='offer-mode') byId('offer-size').value=e.target.value==='fixed'?'first':'all';
    preview();
  };
  preview();
  byId('offerSearch').oninput=e=>{
    const term=e.target.value.trim().toLowerCase();
    for(const section of form.querySelectorAll('.offer-products section')) {
      for(const group of section.querySelectorAll('[data-group]')) {
        const name=section.dataset.name+' '+group.dataset.group;
        for(const row of group.querySelectorAll('label')) row.hidden=!(name+' '+row.textContent).toLowerCase().includes(term);
        group.hidden=!group.querySelector('label:not([hidden])');
      }
      section.hidden=!section.querySelector('[data-group]:not([hidden])')&&!section.dataset.name.toLowerCase().includes(term);
    }
  };
  async function save(next) {
    try {
      await editDraft(doc=>{
        doc.offers=(doc.offers||[]).filter(r=>r.id!==id);
        if(next) doc.offers.push(next);
      });
      renderSchedules();closeModal();showToast('Schedule saved to draft');
    } catch(error) {alert(error.message);}
  }
  if(rule) byId('removeOffer').onclick=()=>{if(confirm('Remove this schedule from the draft?'))return save(null);};
  byId('offerForm').onsubmit=e=>{
    e.preventDefault();
    const next={kind,...selection(),id:id||crypto.randomUUID(),enabled:byId('offerEnabled').checked};
    if(!next.products.length&&!next.categories?.length&&!next.subcategories?.length) return alert('Choose a product or group.');
    if(special) next.date=byId('offer-date').value;
    else {
      for(const key of ['from','until','start','end']) next[key]=byId('offer-'+key).value;
      next.days=values('weekday').map(Number);
      if(!preview()&&next.enabled) return alert('No prices would be reduced. Check the selected sizes and amount.');
      if(!next.days.length||next.from===next.until||(next.end&&next.start>next.end)) return alert('Check the weekdays, time range and dates.');
    }
    return save(next);
  };
}
function publishChecks(doc) {
  const warnings=brokenCombos(doc).map(card=>esc(getLabel(card.title))+' · Destination is missing, hidden or empty. Edit this card in Discover before publishing.');
  const visible=doc.items.filter(i=>listedProduct(doc,i));
  if(!visible.some(i=>servingNow(i)&&!i.is_sold_out)) warnings.push('No products are available right now. Check serving hours and stock.');
  const changed=doc.items.filter(i=>studio.published?.items.some(p=>p.id===i.id && !!p.is_sold_out!==!!i.is_sold_out));
  if(changed.length) warnings.push('Publishing changes availability for '+changed.map(i=>esc(getLabel(i.name))).join(', ')+'.');
  for(const item of doc.items.filter(i=>i.is_visible)) {
    const name=esc(getLabel(item.name)||'Untitled product');
    if((item.variants?.length?item.variants:[item]).some(v=>!Number.isFinite(Number(v.price))||Number(v.price)<1)) warnings.push(name+' · Review price below €1 or missing');
    const missing=doc.languages.filter(l=>l.is_visible&&l.is_mandatory&&!item.name?.[l.code]);
    if(missing.length) warnings.push(name+' · Missing name in '+missing.map(l=>esc(l.code)).join(', '));
  }
  for(const offer of doc.offers||[]) if(offer.enabled&&!doc.items.some(i=>Service.matches(offer,i)&&listedProduct(doc,i)&&!i.is_sold_out))
    warnings.push('A schedule has no available products.');
  return warnings.length?`<details class="publish-checks" open><summary>${warnings.length} details to review</summary>${warnings.map(w=>`<p>${w}</p>`).join('')}</details>`:'';
}
