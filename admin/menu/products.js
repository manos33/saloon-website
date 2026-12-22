const chosen=new Set();
function editablePrice(item) {
  const options=item.variants?.length?item.variants:[item];
  return options.map((v,i)=>`<button class="edit-price" title="Edit price" onclick="editPrice(this,'${item.id}',${i})">${esc(getLabel(v.label))} €${Number(v.price).toFixed(2)}</button>`).join('');
}
function editPrice(button,id,index) {
  const item=getRow('item',id);
  LiveEditor.follow('menu',item);
  const old=Number(item.variants?.[index]?.price??item.price);
  const input=document.createElement('input');
  input.type='number'; input.step='.01'; input.min=0; input.max=999999; input.required=true;
  input.className='input inline-price';
  input.setAttribute('aria-label','Price for '+getLabel(item.name));
  input.value=old.toFixed(2);
  input.dataset.priceIndex=index;
  input.dataset.productId=id;
  let done=false;
  async function commit(cancel=false) {
    if (done) return;
    if (!cancel&&!input.checkValidity()) {input.reportValidity();input.focus();return;}
    done=true;
    const value=Number(input.value);
    if (cancel||value===old) {input.replaceWith(button);LiveEditor.changed();return;}
    input.disabled=true;
    try {
      await editDraft(doc=>{
        const product=doc.items.find(p=>p.id===id);
        if (product.variants?.length) product.variants[index].price=value;
        if (!index) product.price=value;
      });
      const updated=studio.doc.items.find(p=>p.id===id);
      Object.assign(item,structuredClone(updated));
      if (input.isConnected) input.parentElement.innerHTML=editablePrice(item);
      else renderItems();
      showToast('Price saved to draft');
    } catch(error) { input.disabled=false;done=false;alert(error.message); }
  }
  input.onkeydown=e=>{
    if (['Escape','Enter'].includes(e.key)) {e.preventDefault();commit(e.key==='Escape');}
  };
  input.onblur=()=>commit();
  button.replaceWith(input); input.focus(); input.select();
}
function sectionTools(sub) {
  const peers=state.subcategories.filter(s=>s.category_id===sub.category_id);
  const position=peers.indexOf(sub);
  const move=(step,label)=>{
    const target=peers[position+step];
    return `<button type="button" class="section-action" aria-label="${label}" title="${label}"
      ${target?`onclick="moveRow('sub','${sub.id}','sub','${target.id}',${step>0})"`:'disabled'}>
      <i class="fa-solid fa-chevron-${step>0?'down':'up'}"></i></button>`;
  };
  return `${dragGrip(sub)}<button type="button" class="section-name" onclick="openSubcategoryModal('${sub.id}')">
    <i class="fa-solid ${esc(sub.icon)}"></i> ${esc(getLabel(sub.name))} <i class="fa-solid fa-pen"></i></button>
    ${move(-1,'Move section up')}${move(1,'Move section down')}`;
}
function groupBox(cat,group,items,card) {
  const rows=group.items.filter(i=>items.includes(i));
  const sub=group.sub;
  return `<section class="product-section" data-kind="${sub?'sub':'cat'}" data-id="${sub?.id||cat.id}">
    <header>${sub?sectionTools(sub):'<h3>Unassigned</h3>'}<small>${rows.length}</small>
      <button class="btn btn-ghost btn-sm" onclick="addToSection('${sub?.id||''}')">＋ Product</button></header>
    ${rows.map(card).join('')||'<div class="drop-pad">Drop products here</div>'}</section>`;
}
function addToSection(id) {
  openItemModal();
  byId('itemSubcatId').value=id;
}
function chooseProduct(id,on) {
  if (on) chosen.add(id); else chosen.delete(id);
  updateSelected();
}
function updateSelected() {
  byId('selectedCount').textContent=chosen.size+' selected';
  byId('bulkActions').hidden=!chosen.size;
}
function renderBulkTools(items) {
  for (const id of chosen) if (!items.some(i=>i.id===id)) chosen.delete(id);
  byId('bulkTools').innerHTML=`<div class="tools">
    <button class="btn btn-ghost btn-sm" id="selectMatches">Select all ${items.length}</button>
    <button class="btn btn-ghost btn-sm" onclick="chosen.clear();renderItems()">Clear</button>
    <span id="selectedCount"></span></div>
    <div id="bulkActions" hidden><div class="tools">
      <select class="select" id="bulkDestination"><option value="">Move to…</option>
      ${state.categories.map(c=>`<optgroup label="${esc(getLabel(c.name))}">
        <option value="cat:${c.id}">${esc(getLabel(c.name))} · Unassigned</option>
        ${state.subcategories.filter(s=>s.category_id===c.id).map(s=>`<option value="sub:${s.id}">${esc(getLabel(s.name))}</option>`).join('')}</optgroup>`).join('')}</select>
      <button class="btn btn-olive btn-sm" onclick="bulkEdit('move')">Move</button>
      <button class="btn btn-ghost btn-sm" onclick="bulkEdit('duplicate')">Duplicate</button>
      <button class="btn btn-ghost btn-sm" onclick="bulkEdit('price')">Adjust prices</button></div></div>`;
  byId('selectMatches').onclick=()=>{items.forEach(i=>chosen.add(i.id));renderItems();};
  updateSelected();
}
async function bulkEdit(action) {
  if (!chosen.size) return;
  if (action==='move') {
    const [kind,id]=byId('bulkDestination').value.split(':');
    if (id) await moveRow('item',[...chosen][0],kind,id);
    return;
  }
  const raw=action==='price'?prompt('Enter +10%, -5%, +0.50 or -1.00. All sizes are included.')?.trim():'';
  if (action==='price'&&(!raw||!/^[-+]?\d+(\.\d{1,2})?%?$/.test(raw))) return;
  const adjust=p=>{
    const amount=parseFloat(raw);
    const n=Number(p)+(raw.endsWith('%')?Number(p)*amount/100:amount);
    if (n<0 || !Number.isFinite(n)) throw new Error('Invalid price. No products changed.');
    return Math.round((n+Number.EPSILON)*100)/100;
  };
  try {
    await editDraft(doc=>{
      for (const i of doc.items.filter(p=>chosen.has(p.id))) {
        if (action==='duplicate') doc.items.push({...structuredClone(i),id:crypto.randomUUID(),is_visible:false});
        else { i.price=adjust(i.price); for (const v of i.variants||[]) v.price=adjust(v.price); }
      }
    });
    chosen.clear();await loadAllData();showToast(action==='duplicate'?'Hidden copies created':'Draft prices updated');
  } catch(e) {alert(e.message);}
}
function servingHours(item) {
  return `<div class="lang-box"><label class="field-label">Serving hours · Athens time</label>
    <p>Leave both blank for all day. Overnight times are supported.</p>
    <div class="grid-2"><label>From<input class="input" type="time" id="availableFrom" value="${esc(item?.from||'')}"></label>
    <label>Until<input class="input" type="time" id="availableUntil" value="${esc(item?.until||'')}"></label></div>
    </div>`;
}
function productOptions(item) {
  return `<div class="lang-box"><label class="field-label">Dietary filters</label>
    ${Object.entries(MenuContent.diets).map(([id,name])=>`<label class="check-pill"><input class="diet-check" type="checkbox" value="${id}" ${(item?.diets||[]).includes(id)?'checked':''}>${name.en}</label>`).join('')}
    <label>Declared allergens · comma separated<input class="input" id="allergens" value="${esc((item?.allergens||[]).join(', '))}"></label>
    <small>Only mark claims verified by your kitchen. Missing information is never treated as allergen-free.</small></div>`;
}
function itemPreferences() {
  return {from:byId('availableFrom').value,until:byId('availableUntil').value,
    diets:[...document.querySelectorAll('.diet-check:checked')].map(e=>e.value),
    allergens:byId('allergens').value.split(',').map(s=>s.trim()).filter(Boolean)};
}
function pairingSizes(id,selected='') {
  return '<option value="">First size</option>'+(getRow('item',id)?.variants||[]).map(v=>{
    const name=MenuContent.label(v.label,'en');
    return `<option value="${esc(name)}" ${selected===name?'selected':''}>${esc(name)}</option>`;
  }).join('');
}
function renderPairings() {
  const options=state.categories.map(c=>`<optgroup label="${esc(getLabel(c.name))}">${state.items.filter(i=>i.category_id===c.id).map(i=>`<option value="${i.id}">${esc(getLabel(i.name))}</option>`).join('')}</optgroup>`).join('');
  const title=id=>esc(getLabel(getRow('item',id)?.name));
  byId('pairingEditor').innerHTML=`<div class="panel-header"><h2>Menu pairings</h2><button class="btn btn-ghost" onclick="editDiscoverCopy('pairings')">Edit labels</button></div><p>Choose the dish first, then its recommendation. Hidden and sold-out recommendations disappear automatically.</p>
    <form class="tools" id="pairingForm"><select required id="sourceItem" class="select"><option value="">Choose a product</option>${options}</select>
    <select required id="pairedItem" class="select"><option value="">Pairs with…</option>${options}</select>
    <select class="select" id="pairSize" aria-label="Suggested size" hidden></select>
    <button class="btn btn-olive">Add pairing</button>
      <details class="pairing-note"><summary>Why they pair · optional</summary>${buildLangInputs('new_reason',{},true,false)}</details></form>
    ${(studio.doc.pairings||[]).map((p,i)=>`<div class="item-row"><strong class="item-main">${title(p.source)} → ${title(p.target)} ${esc(p.size)}</strong><button class="btn btn-ghost" onclick="editPairingNote(${i})">Edit pairing</button>
      <button class="btn btn-ghost" onclick="pairingChange(${i})">Remove</button></div>`).join('')}`;
  byId('pairedItem').onchange=e=>{
    byId('pairSize').innerHTML=pairingSizes(e.target.value);
    byId('pairSize').hidden=byId('pairSize').options.length<2;
  };
  byId('pairingForm').onsubmit=e=>{e.preventDefault();pairingChange();};
}
async function pairingChange(index) {
  try {
    await editDraft(doc=>{
      doc.pairings ||= [];
      if (index!==undefined) { doc.pairings.splice(index,1); return; }
      const source=byId('sourceItem').value,target=byId('pairedItem').value;
      if (source===target || doc.pairings.some(p=>p.source===source&&p.target===target)) throw new Error('Choose a different pairing.');
      doc.pairings.push({source,target,size:byId('pairSize').value,reason:collectLangInputs('new_reason')});
    });
    renderPairings();showToast('Pairings saved to draft');
  } catch(e) {alert(e.message);}
}

function editPairingNote(index) {
  const pair=studio.doc.pairings[index];
  openModal('Edit pairing',`<form id="reasonForm">
    <label>Recommend with ${esc(getLabel(getRow('item',pair.source).name))}
      <select class="select" id="editPairTarget">${state.items.filter(i=>i.id!==pair.source&&
        !studio.doc.pairings.some(p=>p!==pair&&p.source===pair.source&&p.target===i.id)).map(i=>
          `<option value="${esc(i.id)}" ${i.id===pair.target?'selected':''}>${esc(getLabel(i.name))}</option>`).join('')}</select>
    </label>
    <label>Suggested size<select class="select" id="editPairSize">${pairingSizes(pair.target,pair.size)}</select></label>
    ${buildLangInputs('edit_reason',pair.reason||{},true,false)}
    <button class="btn btn-olive">Save pairing to draft</button></form>`);
  byId('editPairTarget').onchange=e=>{byId('editPairSize').innerHTML=pairingSizes(e.target.value);LiveEditor.changed();};
  LiveEditor.follow('menu',getRow('item',pair.source));
  byId('reasonForm').previewDraft=doc=>{
    doc.pairings[index].target=byId('editPairTarget').value;
    doc.pairings[index].reason=collectLangInputs('edit_reason');
    doc.pairings[index].size=byId('editPairSize').value;
  };
  byId('reasonForm').onsubmit=async e=>{
    e.preventDefault();
    try {
      const reason=collectLangInputs('edit_reason');
      await editDraft(doc=>{doc.pairings[index].target=byId('editPairTarget').value;doc.pairings[index].reason=reason;doc.pairings[index].size=byId("editPairSize").value;});
      closeModal();renderPairings();showToast('Pairing saved to draft');
    } catch (error) {alert(error.message);}
  };
}
