// Load the actual menu template so unsaved copy starts with the existing design.
let template;
const originalValues={seconds:'4'};
MenuContent.sunsets.forEach((value,i)=>originalValues['sunset'+i]=value);

function readColors(css) {
  function palette(selector,prefix) {
    const source=css.match(selector)?.[1]||'';
    for (const [,name,hex] of source.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)) {
      originalValues[prefix+name]=hex;
    }
  }
  palette(/:root\s*\{([^}]+)\}/,'');
  palette(/body\.theme-dark\s*\{([^}]+)\}/,'night_');
  originalValues.font=css.match(/\bbody\s*\{[^}]*font-family:\s*['"]?([\w ]+)/)?.[1]||'Literata';
}

function overrideValue(el) {
  const value=el.value.trim();
  return value===el.dataset.original?'':value;
}
function defaultsNote(value,title='Default') {
  return `<small class="default-note">${title} · ${esc(value||'Built-in Saloon wordmark')}
    <button type="button" onclick="resetField(this)">Reset</button></small>`;
}
function resetField(btn) {
  const el=btn.closest('.default-field').querySelector('[data-original]');
  el.value=el.dataset.original;
  if(el.previousElementSibling?.type==='color') el.previousElementSibling.value=el.value;
  el.dispatchEvent(new Event('input',{bubbles:true}));
}
function businessLink(id,key,value) {
  const original=originalValues[key];
  return `<div class="default-field"><input class="input" type="url" id="${id}" data-original="${esc(original)}" value="${esc(value||original)}">
    ${defaultsNote(original)}</div>`;
}
// Same token order as MenuContent.palette. Sunset follows the deployed stylesheet.
const menuThemes={
  'Saloon Sunset':null,
  'Bohemian Sand':[
    '974b2b 49382e 596044 705443 e9dcc9 d4c2aa faf7f1 2d2721 604f41 ddbf8c 7f3941',
    'f6ad80 f7e8d2 d3d9ae e0bb90 35352a 535343 21221b fbf6ed d5c8b7 e4c59b f4aeb9'],
  'Aegean Dusk':[
    'a94323 192d3a 34586b 445f72 e8eef0 c2d2db faf8f3 152937 485966 e4c59e 80384e',
    'ffab7b fde1bf b3dbef e4c59e 213947 405b6b 11232e fdf8ef c4d5dc e4c59e f5b6c4'],
  'Saloon Signature':[
    'a24325 482522 2d1515 82442f f4e5d6 e0c6b0 fbf5ec 291514 674a41 f4d4b5 702e38',
    'f9a679 f4d4b5 f4d4b5 f4c59b 422522 65423b 2d1515 fbf5ec dcc3b6 f4d4b5 f9afba']
};
function themeColors(name,night) {
  const values=menuThemes[name]?.[Number(night)].split(' ');
  return Object.fromEntries(MenuContent.palette.map((key,i)=>[key,values?'#'+values[i]:originalValues[(night?'night_':'')+key]]));
}
function useSaloonPalette(name='Saloon Sunset') {
  for(const night of [false,true]) {
    for(const [key,color] of Object.entries(themeColors(name,night))) {
      const field=byId('presentationForm').querySelector('[data-setting="'+(night?'night_':'')+key+'"]');
      field.value=field.previousElementSibling.value=color;
      field.setCustomValidity('');
    }
  }
  appearanceDirty=true;
  LiveEditor.queue();
  showToast(name+' selected');
}

function colorField(key,title) {
  const original=originalValues[key];
  const cfg=state.presentation;
  const legacy=key.startsWith('night_') && !cfg.separatePalettes ? cfg[key.slice(6)]:'';
  const hex=cfg[key] || legacy || original;
  return `<div class="field-group default-field"><span>${esc(title)}</span>
    <div><input type="color" aria-label="Pick ${esc(title)} color" value="${esc(hex)}"
      oninput="this.nextElementSibling.value=this.value;this.nextElementSibling.setCustomValidity('')">
    <input class="input" aria-label="${esc(title)} hex" data-setting="${key}" value="${esc(hex)}" data-original="${esc(original)}"
      oninput="if(this.value.length===7)this.previousElementSibling.value=this.value"></div>
    ${defaultsNote(original)}</div>`;
}
let settingsDirty=false, appearanceDirty=false, quizDirty=false;
document.getElementById('quizEditor').oninput=()=>quizDirty=true;
document.getElementById('settingsFormWrap').addEventListener('input',()=>settingsDirty=true);
document.getElementById('presentationForm').addEventListener('input',()=>appearanceDirty=true);
window.addEventListener('beforeunload',event=>{
  if (settingsDirty || appearanceDirty || quizDirty || textDrafts.size || studio.busy) {
    event.preventDefault();
    event.returnValue='';
  }
});
const byId = id=>document.getElementById(id);
async function readTemplate() {
  if (!template) {
    const [response,stylesheet]=await Promise.all([fetch('index.html'),fetch('style.css')]);
    if (!stylesheet.ok) throw new Error('Could not load menu colors');
    readColors(await stylesheet.text());
    if (!response.ok) throw new Error('Could not load menu template');
    template = new DOMParser().parseFromString(await response.text(),'text/html');
    for (const [key,[selector,attr]] of Object.entries(MenuContent.assetLocations)) {
      const path=template.querySelector(selector)?.getAttribute(attr);
      if (path) originalValues[key]=new URL(path,document.baseURI).href;
    }
  }
  return MenuContent.defaults(template);
}

function targetOptions(value,empty='None') {
  const option = (slug,title)=>`<option value="${esc(slug)}" ${value===slug?'selected':''}>${esc(title)}</option>`;
  let html = empty ? option('',empty) : '';
  html += option('s0','Discover');
  for (const cat of state.categories) {
    const name=cat.mode+' / '+getLabel(cat.name);
    html += option(cat.slug,name);
    for (const sub of state.subcategories.filter(s=>s.category_id===cat.id))
      html += option(sub.slug,name+' / '+getLabel(sub.name));
  }
  return html;
}

function addBanner(values={}) {
  const box=document.createElement('div');
  box.className='lang-box';
  box.innerHTML=state.languages.map(l=>`<label class="lang-box-row">${esc(l.label)}
    <input class="input" data-slide-lang="${l.code}" value="${esc(values[l.code]||'')}"></label>`).join('')+
    '<button type="button" class="btn btn-ghost btn-sm">Remove slide</button>';
  box.querySelector('button').onclick=()=>{box.remove();appearanceDirty=true;LiveEditor.queue();};
  byId('extraBanners').append(box);
}

function quizSelectors(cfg,only) {
  return Object.entries(MenuContent.quizGroups).filter(([group])=>!only||only===group).map(([group,[,results]])=>
    `<details><summary>${esc(group)} recommendations</summary><div class="grid-2">${results.map(result=>{
      const key=result.copyKey;
      const selected=cfg[key] || '';
      const product=state.items.find(i=>i.id===selected);
      return `<label>${esc(result.nameEn || result.name)}
        <select class="select" data-setting="${key}" onfocus="populateRecommendations(this)">
          <option value="">Use quiz text</option>
          <option value="hidden" ${selected==='hidden'?'selected':''}>Hide result</option>
          ${selected && selected!=='hidden'?`<option value="${esc(selected)}" selected>${esc(getLabel(product?.name)||'Missing product')}</option>`:''}
        </select></label>`;
    }).join('')}</div></details>`
  ).join('');
}

function populateRecommendations(select) {
  if (select.dataset.ready) return;
  select.dataset.ready='true';
  const value=select.value;
  for (const product of state.items) {
    if (product.id!==value) select.add(new Option(getLabel(product.name),product.id));
  }
}

function presentationControls() {
  const cfg = state.presentation;
  const check = (key,title,initial=true)=>`<label class="choice"><input type="checkbox" data-setting="${esc(key)}" ${(cfg[key]??initial)?'checked':''}> ${esc(title)}</label>`;
  const field = (key,title,type='text',placeholder='')=>{
    const original=originalValues[key] || '';
    return `<div class="field-group default-field"><label>${esc(title)}
      <input class="input" type="${type}" data-setting="${key}" data-original="${esc(original)}"
        placeholder="${key==='logo'?'Built-in Saloon wordmark':placeholder}" value="${esc(cfg[key]||original)}"></label>
      ${defaultsNote(original)}</div>`;
  };
  const highlights=()=>`<div class="grid-2">${Array.from({length:5},(_,i)=>{
        const key='tile'+(i+1);
        const product = cfg[key+'Product'];
        const target = cfg[key+'Target'] || template.querySelectorAll('.wh-tile,.wh-cta')[i].getAttribute('onclick').split("'")[1];
        return `<div class="lang-box">${check(key,i===4?'Full menu button':'Highlight '+(i+1))}
          ${i===4?'':`<select class="select" data-setting="${key}Product"><option value="">Manual text and price</option>
            ${product && !state.items.some(p=>p.id===product)?`<option value="${esc(product)}" selected>Deleted product · hidden</option>`:''}
            ${state.items.map(p=>`<option value="${p.id}" ${p.id===product?'selected':''}>${esc(getLabel(p.name))} · ${Number(p.price).toFixed(2)}</option>`).join('')}</select>`}
          <label>Manual destination<select class="select" data-setting="${key}Target">${targetOptions(target,null)}</select></label></div>`;
      }).join('')}</div>`;
  const months=()=>`<div class="grid-2">${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').map((month,i)=>field('sunset'+i,month,'time')).join('')}</div>`;
  return {field,check,highlights,months};
}

function renderPresentation() {
  const cfg=state.presentation;
  const {field,check,highlights,months}=presentationControls();
  byId('presentationForm').innerHTML=`
    <details class="card">
        <summary class="card-title">Visible sections</summary>
        ${Object.entries(MenuContent.blocks).map(([k,v])=>check(k,v,k!=='pairing')).join('')}
        ${check('wifi','Display guest Wi-Fi in the footer',false)}
        <p>Only enter public guest details in Settings. Hiding them does not make the database values private.</p>
    </details>
      <details class="card" open>
        <summary class="card-title">Colors and type</summary>
        <div class="theme-options">${Object.keys(menuThemes).map(name=>{
          const colors=themeColors(name,false);
          return `<button type="button" class="btn btn-ghost" onclick="useSaloonPalette('${name}')">
          <span class="palette-sample" aria-hidden="true">${['olive','champagne','cream','accent','wine'].map(k=>
            `<i style="background:${colors[k]}"></i>`).join('')}</span>${name}</button>`;
        }).join('')}</div>
        <p>Changes save to your draft. Select Before on the phone to compare with the published design.</p>
        <details class="fine-colors"><summary>Customize individual colors</summary><div class="grid-2"><strong>Light theme</strong><strong>Dark theme</strong></div>
        ${MenuContent.palette.map(key=>{
          const name=({br:'headings',olive:'actions',sub:'subtitles','dark-sand':'borders',dark:'text',cream:'page',wine:'wine cards'})[key]||key;
          return `<div class="grid-2">${colorField(key,'Light '+name)}${colorField('night_'+key,'Dark '+name)}</div>`;
        }).join('')}
        </details><label>Body font<select class="select" data-setting="font"><option value="">Original · ${esc(originalValues.font)}</option>${['Jost','Literata','Noto Sans'].map(f=>`<option ${cfg.font===f?'selected':''}>${f}</option>`).join('')}</select></label>
    </details>
    <details class="card">
        <summary class="card-title">Media and links</summary>
      <p>Paste a public HTTPS address. Clear an override to restore the original.</p>
      <div class="grid-2">${Object.entries(MenuContent.assets).map(([key,title])=>field(key,title,'url','https://')).join('')}</div>
    </details>
    <details class="card">
        <summary class="card-title">Chef highlights</summary>
      <p>Link a product to use its current name, price and section. Hidden or sold-out products disappear here. Edit notes and manual prices in Discover.</p>
      ${highlights()}
    </details>
    <details class="card">
        <summary class="card-title">Announcement rotation</summary>
      <p>Extra slides use the same style and destination.</p>
      <button type="button" class="btn btn-ghost btn-sm" data-wording="banner">Edit announcement wording</button>
      ${[0,1,2].map(n=>check('banner'+n,'Show original slide '+(n+1))).join('')}
      ${field('seconds','Seconds per slide','number','4')}
      <div id="extraBanners"></div>
      <button type="button" class="btn btn-ghost" onclick="addBanner()">Add announcement</button>
    </details>
    <details class="card"><summary>Subcategory layouts</summary>
      <p>Check a section to use the original appetizers grid. Leave it unchecked for the standard product list.</p>
      ${state.subcategories.filter(sub=>!sub.layout).map(sub=>check('grid_'+sub.slug,getLabel(state.categories.find(c=>c.id===sub.category_id)?.name)+' / '+getLabel(sub.name),sub.slug==='cat-appetizers')).join('')}
    </details>
    <details class="card"><summary>Sunset times by month</summary>
      <p>Leave blank to use the seasonal defaults. Times use the visitor’s local clock.</p>
      ${months()}
    </details>
    <button class="btn btn-olive" type="submit">Save design</button>`;
  for (const values of state.presentation.slides || []) addBanner(values);
}

function renderQuizEditor() {
  byId('quizEditor').innerHTML=`
    <h2>Quiz recommendations</h2>
    <p>Choose a product to use its current name, description and price. Unavailable products drop out of the results. Use the quiz buttons above to edit wording.</p>
    ${quizSelectors(state.presentation)}
    <button class="btn btn-olive" type="submit">Save recommendations</button>`;
}

function quizSelections() {
  return Object.fromEntries([...byId('quizEditor').querySelectorAll('[data-setting]')]
    .map(el=>[el.dataset.setting,el.value]));
}
function collectPresentation() {
  const config = {separatePalettes:true,slides:[...byId('extraBanners').children].map(box=>
    Object.fromEntries([...box.querySelectorAll('input')].map(el=>[el.dataset.slideLang,el.value.trim()]))
  ).filter(values=>Object.values(values).some(Boolean))};
  for (const el of byId('presentationForm').querySelectorAll('[data-setting]')) {
    const key = el.dataset.setting;
    const value = el.type==='checkbox' ? el.checked : overrideValue(el);
    el.setCustomValidity('');
    if (key==='seconds' && value && (value<2 || value>300)) el.setCustomValidity('Choose 2 to 300 seconds');
    if (value && MenuContent.palette.includes(key.replace(/^night_/,'')) && !/^#[a-f0-9]{6}$/i.test(value)) el.setCustomValidity('Enter a color like #d67c5e');
    if (el.type==='url' && value && !/^https?:\/\//i.test(value)) el.setCustomValidity('Use a public web address');
    config[key] = value;
  }
  return config;
}
byId('presentationForm').addEventListener('invalid',e=>{
  const section=e.target.closest('details');
  if(section) section.open=true;
},true);
byId('presentationForm').oninput=e=>e.target.setCustomValidity('');
async function savePresentation(translations) {
  const {error}=await draftRow('site_texts','upsert',MenuContent.configKey,{key:MenuContent.configKey,section:'appearance',
    description:'Menu appearance',translations,updated_at:new Date().toISOString()});
  if (error) { alert(error.message);return false; }
  state.presentation=translations;
  return true;
}
byId('quizEditor').onsubmit=async e=>{
  e.preventDefault();
  if(studio.role==='owner'&&quizDirty) return LiveEditor.save();
  if (!await savePresentation({...state.presentation,...quizSelections()})) return;
  quizDirty=false;
  showToast('Recommendations saved to draft');
};
byId('presentationForm').onsubmit=async e=>{
  e.preventDefault();
  const config=collectPresentation();
  if(studio.role==='owner'&&appearanceDirty&&e.target.reportValidity()) return LiveEditor.save();
  if (!e.target.reportValidity() || !await savePresentation({...state.presentation,...config})) return;
  appearanceDirty=false;
  renderPresentation();
  renderDiscoverEditor();
  showToast('Design saved to draft');
};

function notifyMenu() {
  try { localStorage.setItem('saloon_menu_published',String(Date.now())); } catch {}
}

function optionLabels(collection,idx,row) {
  return `<div style="grid-column:span 2;display:grid;gap:4px">${state.languages.map(l=>
    `<input class="input" type="text" placeholder="${esc(l.label)} label" aria-label="${esc(l.label)} label" value="${esc(row.label?.[l.code]||'')}"
        oninput="state.${collection}[${idx}].label['${l.code}']=this.value">`).join('')}</div>`;
}

function previewMenu(discoverOnly=false) {
  const settings={...state.settings,...collectSettings()};
  if (!settings.show_food_section && !settings.show_drinks_section) return alert('Keep at least one menu enabled.');
  const config={...state.presentation,...collectPresentation(),...quizSelections()};
  if(discoverOnly) Object.assign(config,{splash:false,welcome:false,tour:false});
  if (!byId('presentationForm').checkValidity()) {
    if(byId('tab-discover').classList.contains('active')) openDiscoverTool('appearance');
    else document.querySelector('[data-tab="appearance"]').click();
    byId('presentationForm').reportValidity();
    return;
  }
  const dialog=byId('previewModal');
  const frame=dialog.querySelector('iframe');
  frame.onload=()=>{
    const texts=state.texts.filter(t=>t.published || textDrafts.has(t.key)).map(t=>({...t,translations:textDrafts.get(t.key)||t.translations}));
    texts.push({key:MenuContent.configKey,translations:config});
    frame.contentWindow.postMessage({type:'preview-menu',data:{
      categories:state.categories,subcategories:state.subcategories,combos:state.combos,
      items:state.items,languages:state.languages,pairings:studio.doc.pairings||[],events:studio.doc.events||[],offers:studio.doc.offers||[],
      texts,settings
    }},location.origin);
  };
  frame.src='index.html?preview=1';
  dialog.showModal();
  sizePreview();
  dialog.onclose=()=>{frame.onload=null;frame.src='about:blank';};
}
