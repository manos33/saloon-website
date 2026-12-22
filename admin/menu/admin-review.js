// Use the same hierarchy and Athens clock as the guest menu.
function listedProduct(doc,item) {
  const cat=doc.categories.find(c=>c.id===item.category_id);
  return !!(item.is_visible && cat?.is_visible && doc.settings['show_'+cat.mode+'_section']!==false &&
    (!item.subcategory_id || doc.subcategories?.some(s=>s.id===item.subcategory_id && s.category_id===cat.id && s.is_visible)));
}
function servingNow(item,now=MenuContent.localMinute().slice(11)) {
  return !item.from || !item.until || (item.from<item.until
    ? now>=item.from && now<item.until : now>=item.from || now<item.until);
}
function brokenCombos(doc) {
  const destinations=new Set(['s0']);
  for(const item of doc.items.filter(i=>listedProduct(doc,i))) {
    destinations.add(doc.categories.find(c=>c.id===item.category_id).slug);
    if(item.subcategory_id) destinations.add(doc.subcategories.find(s=>s.id===item.subcategory_id).slug);
  }
  return doc.combos.filter(c=>c.is_visible && c.target_category_slug && !destinations.has(c.target_category_slug));
}
function cleanDestinations(doc,removed,key) {
  const children=key==='categories'?doc.subcategories.filter(s=>s.category_id===removed.id):[];
  const gone=[removed,...children];
  const targets=new Set(gone.map(row=>row.slug));
  for(const card of doc.combos) if(card.target_category_slug && targets.has(card.target_category_slug)) {
    card.is_visible=false;
    card.target_category_slug=null;
  }
  if(targets.has(doc.settings.announce_target)) doc.settings.announce_target='s0';
  for(const rule of doc.offers||[]) {
    for(const group of ['categories','subcategories']) {
      if(rule[group]) rule[group]=rule[group].filter(id=>!gone.some(r=>r.id===id));
    }
  }
}

// Compare stored prices, including options and extras, before applying timed promotions.
function publicationDetails(before,after) {
  const lines=[];
  const describe=row=>getLabel(row.name||row.title)||row.id;
  const amount=v=>v==null?'—':'€'+Number(v).toFixed(2);
  function prices(row) {
    if(!row) return '—';
    const parts=(row.variants?.length?row.variants:[row]).map(v=>[getLabel(v.label),amount(v.price)].filter(Boolean).join(' '));
    for(const extra of row.extras||[]) parts.push('+'+getLabel(extra.label)+' '+amount(extra.price));
    if(row.original_price!=null) parts.push('Original '+amount(row.original_price));
    return parts.join(' / ');
  }
  for(const section of ['items','combos','categories','subcategories']) {
    const old=new Map((before[section]||[]).map(row=>[row.id,row]));
    for(const row of after[section]) {
      const prev=old.get(row.id);
      old.delete(row.id);
      const fields=Object.keys({...prev,...row}).filter(k=>!['updated_at','created_at'].includes(k) &&
        JSON.stringify(prev?.[k])!==JSON.stringify(row[k]));
      if(prev&&!fields.length) continue;
      const changes=[];
      if(!prev) changes.push('Added');
      else if(describe(prev)!==describe(row)) changes.push('Previously '+describe(prev));
      if(prices(row)!==prices(prev)) changes.push((prev?prices(prev)+' → ':'')+prices(row));
      if(!!row.is_sold_out!==!!prev?.is_sold_out) changes.push(row.is_sold_out?'Sold out':'Back in stock');
      if(!row.is_visible||prev?.is_visible===false) changes.push(row.is_visible?'Shown':'Hidden');
      const other=fields.filter(k=>!['price','original_price','is_visible','is_sold_out'].includes(k));
      if(prev&&other.length) changes.push(other.map(k=>k.replaceAll('_',' ')).join(', '));
      lines.push([describe(row),changes.join(' · ')||'Updated']);
    }
    for(const row of old.values()) lines.push([describe(row),'Removed · '+prices(row)]);
  }
  return lines.length?`<details class="publish-checks" open><summary>Menu changes (${lines.length})</summary>
    <div class="review-lines">${lines.map(([title,note])=>`<div><strong>${esc(title)}</strong><span>${esc(note)}</span></div>`).join('')}</div></details>`:'';
}

function renderTranslationReview() {
  const select=byId('checkLanguage'),query=byId('checkQuery'),results=byId('translationResults');
  const current=select.value;
  select.replaceChildren(new Option('All visible languages',''));
  for(const l of state.languages.filter(l=>l.is_visible)) select.add(new Option(l.native_name||l.label,l.code,false,current===l.code));
  function draw() {
    const languages=state.languages.filter(l=>l.is_visible&&(!select.value||select.value===l.code));
    const term=query.value.trim().toLowerCase();
    const gaps=[];
    function check(label,fields,edit) {
      if(!label.toLowerCase().includes(term)) return;
      const missing=[];
      for(const [key,values] of Object.entries(fields)) {
        if(!values || typeof values!=='object' || !Object.values(values).some(v=>typeof v==='string'&&v.trim())) continue;
        const codes=languages.filter(l=>!String(values[l.code]||'').trim()).map(l=>l.code.toUpperCase());
        if(codes.length) missing.push(key+' · '+codes.join(', '));
      }
      if(missing.length) gaps.push({label,missing,edit});
    }
    for(const [group,open] of [['categories',openCategoryModal],['subcategories',openSubcategoryModal],['items',openItemModal],['combos',openComboModal]]) {
      for(const row of state[group]) {
        const {name,title,description,subtitle,taste,badge,introduction}=row;
        const fields={name,title,description,subtitle,taste,badge,introduction,...row.profile};
        for(const [i,v] of (row.variants||[]).entries()) fields['Size '+(i+1)]=v.label;
        for(const [i,v] of (row.extras||[]).entries()) fields['Extra '+(i+1)]=v.label;
        check(getLabel(name||title)||row.id,fields,()=>open(row.id));
      }
    }
    (studio.doc.events||[]).forEach((row,i)=>check(getLabel(row.title)||'Event',{title:row.title,description:row.description},()=>openEvent(i)));
    (studio.doc.pairings||[]).forEach((row,i)=>check('Pairing · '+getLabel(getRow('item',row.source)?.name),{reason:row.reason},()=>editPairingNote(i)));
    for(const row of state.texts) check(row.description||row.key,{wording:textDrafts.get(row.key)||row.translations},()=>{
      goToWorkspace('texts');
      byId('textSection').value='';
      byId('textSearchInput').value=row.key;
      renderTexts();
    });
    results.innerHTML='<p>'+gaps.length+(gaps.length===1?' entry':' entries')+' with missing translations</p>';
    for(const gap of gaps) {
      const button=document.createElement('button');
      button.className='translation-gap';
      button.innerHTML='<strong>'+esc(gap.label)+'</strong><span>'+esc(gap.missing.join(' / '))+'</span>';
      button.onclick=gap.edit;
      results.append(button);
    }
  }
  select.onchange=query.oninput=draw;
  byId('translationReview').ontoggle=event=>{if(event.currentTarget.open&&event.currentTarget.isConnected) draw();};
  if(byId('translationReview').open) draw();
}

async function loadActivity() {
  const box=byId('activityRows');
  if(!box||studio.role!=='owner') return;
  box.textContent='Loading activity…';
  try {
    const records=await request('activity');
    if(!Array.isArray(records)) throw Error('Unavailable');
    box.innerHTML=records.map(r=>`<div><small>${timestamp(r.created)} · ${esc(r.actor)}</small>
      <p><strong>${esc(r.area)}</strong> · ${esc(r.summary)}</p></div>`).join('')||'No activity recorded yet.';
  } catch {box.textContent='Staff activity is unavailable. Check the database upgrade.';}
}

let serviceTimer;
function stopServiceSummary() {clearTimeout(serviceTimer);}
async function updateServiceSummary() {
  stopServiceSummary();
  const box=byId('serviceSummary');
  if(!box||studio.role!=='owner'||!byId('tab-dashboard').classList.contains('active')) return;
  try {
    const live=await remote('live');
    if(!box.isConnected||studio.role!=='owner') return;
    const items=live.items.filter(i=>listedProduct(live,i));
    const out=items.filter(i=>i.is_sold_out);
    const now=MenuContent.localMinute();
    const offers=(live.offers||[]).filter(rule=>live.settings[rule.kind==='special'?'specials':'happy']!==false&&Service.active(rule,now)&&
      items.some(i=>!i.is_sold_out&&servingNow(i,now.slice(11))&&Service.matches(rule,i)));
    const stat=(label,count,lines,tab)=>`<article>${tab?`<button data-go="${tab}">${label} →</button>`:`<strong>${label}</strong>`}
      <b>${count}</b><small>${lines.map(esc).join(' · ')||'None'}</small></article>`;
    box.innerHTML=stat('Sold out',out.length,out.map(i=>getLabel(i.name)),'stock')+
      stat('Active offers',offers.length,offers.map(o=>o.kind==='special'?"Today's specials":dealTitle(o)+' until '+o.until));
  } catch {box.innerHTML='<article><button data-go="stock">Live availability →</button><small>Could not refresh the live menu.</small></article>';}
  if(box.isConnected&&studio.role==='owner') serviceTimer=setTimeout(updateServiceSummary,30000);
}
