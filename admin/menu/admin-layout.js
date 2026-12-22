// Both editors use the same category, section and product sequence.
function categoryGroups(cat) {
  const subs=state.subcategories.filter(s=>s.category_id===cat.id);
  const items=state.items.filter(i=>i.category_id===cat.id);
  const groups=new Map([['',{sub:null,items:[]}],...subs.map(sub=>[sub.id,{sub,items:[]}])]);
  for (const item of items) (groups.get(item.subcategory_id)||groups.get('')).items.push(item);
  return [...groups.values()];
}

function dragGrip(row) {
  return `<button type="button" class="grip" aria-label="Move ${esc(getLabel(row.name))}" title="Drag or use ↑ and ↓"><i class="fa-solid fa-grip-vertical"></i></button>`;
}

function categoryRow(row,cat,count) {
  const sub=row!==cat;
  const selected=sub ? state.selectedSubcatId===row.id : state.selectedCatId===row.id;
  const name=esc(getLabel(row.name));
  return `<div class="cat-row ${selected?'active':''} ${row.is_visible?'':'hidden-item'}" ${sub?`data-kind="sub" data-id="${row.id}"`:''}>
    ${dragGrip(row)}
    <button class="cat-info" onclick="selectCategory('${cat.id}','${sub?row.id:'all'}')" title="${name}">
      <i class="fa-solid ${esc(row.icon)}"></i><span class="cat-name">${name}</span><small>${count}</small>
    </button>
    <button class="tree-action" aria-label="Edit ${name}" onclick="${sub?'openSubcategoryModal':'openCategoryModal'}('${row.id}')"><i class="fa-solid fa-pen"></i></button>
    <button class="tree-action" aria-label="${row.is_visible?'Hide':'Show'} ${name}" onclick="${sub?'toggleSubcatVisibility':'toggleCategoryVisibility'}('${row.id}',${!row.is_visible})"><i class="fa-solid ${row.is_visible?'fa-eye':'fa-eye-slash'}"></i></button>
  </div>`;
}
function renderCategories() {
  const filter=byId('catModeFilter').value;
  const jump=byId('jumpCategory');
  jump.replaceChildren();
  for(const category of state.categories) {
    if(filter!=='all' && filter!==category.mode) continue;
    jump.add(new Option(category.mode+' · '+getLabel(category.name),category.id,false,category.id===state.selectedCatId));
  }
  byId('categoriesList').innerHTML=['food','drinks'].map(mode=>{
    if (filter!=='all' && filter!==mode) return '';
    const cats=state.categories.filter(c=>c.mode===mode);
    if (!cats.length) return '';
    return `<h3 class="mode-heading">${mode}</h3>`+cats.map(cat=>{
      const groups=categoryGroups(cat);
      return `<section class="tree-box" data-kind="cat" data-id="${cat.id}">
        ${categoryRow(cat,cat,groups.reduce((n,g)=>n+g.items.length,0))}
        <div class="tree-children">
          ${groups.slice(1).map(g=>categoryRow(g.sub,cat,g.items.length)).join('')}
          <button class="tree-add" onclick="selectCategory('${cat.id}');openSubcategoryModal()">＋ Add subcategory</button>
        </div></section>`;
    }).join('');
  }).join('') || '<p>No categories in this view.</p>';
}
function selectCategory(id,sub='all') {
  chosen.clear();
  state.selectedCatId=id;
  state.selectedSubcatId=sub;
  LiveEditor.follow('menu');
  byId('itemSearchInput').value='';
  renderCategories();
  renderItems();
}
function filterCategories() {
  const filter=byId('catModeFilter').value;
  const list=state.categories.filter(c=>filter==='all'||c.mode===filter);
  if (!list.some(c=>c.id===state.selectedCatId)) selectCategory(list[0]?.id || null);
  else renderCategories();
}

const hierarchy={
  cat:{table:'menu_categories',rows:()=>state.categories,parent:r=>r.mode},
  sub:{table:'menu_subcategories',rows:()=>state.subcategories,parent:r=>r.category_id},
  item:{table:'menu_items',rows:()=>state.items,parent:r=>r.subcategory_id||r.category_id}
};
function getRow(kind,id) {
  return hierarchy[kind].rows().find(row=>row.id===id);
}

// Only touch order and placement columns. A price or translation edited elsewhere stays intact.
async function moveRow(kind,id,targetKind,targetId,after=false) {
  const {table,rows,parent}=hierarchy[kind];
  const row=getRow(kind,id), target=getRow(targetKind,targetId);
  if (!row || !target || row===target || moveRow.busy) return;
  if (kind==='cat' && (targetKind!=='cat' || row.mode!==target.mode)) return showToast('Reorder tabs within Food or Drinks.');
  const placement={};
  if (kind==='sub') placement.category_id=targetKind==='cat'?target.id:target.category_id;
  if (kind==='item') {
    placement.category_id=targetKind==='cat'?target.id:target.category_id;
    placement.subcategory_id=targetKind==='sub'?target.id:target.subcategory_id||null;
  }
  const group=parent({...row,...placement});
  const ids=kind==='item'&&chosen.has(id)?new Set(chosen):new Set([id]);
  if (targetKind===kind && ids.has(targetId)) return;
  const peers=rows().filter(r=>parent(r)===group && !ids.has(r.id));
  const index=kind===targetKind ? peers.indexOf(target)+Number(after) : peers.length;
  const moving=rows().filter(r=>ids.has(r.id));
  peers.splice(index,0,...moving);
  const menu=byId('tab-menu');
  moveRow.busy=true;
  menu.inert=true;
  showToast('Saving order…');
  try {
    await editDraft(doc=>{
      const records=new Map(doc[bucketNames[table]].map(r=>[r.id,r]));
      peers.forEach((peer,i)=>{
        const record=records.get(peer.id);
        record.sort_order=i+1;
        if (ids.has(peer.id)) Object.assign(record,placement);
      });
    });
    if (kind!=='cat') {
      const wasAll=state.selectedSubcatId==='all';
      state.selectedCatId=placement.category_id;
      state.selectedSubcatId=wasAll?'all':kind==='sub'?id:placement.subcategory_id||'all';
    }
    chosen.clear();
    await loadAllData();
    LiveEditor.follow('menu',kind==='item'?getRow('item',id):null);
    if (byId('retryMenu').hidden) showToast('Draft order saved');
  } catch (error) {
    await loadAllData();
    alert('The move did not finish. Check the refreshed order before retrying. '+error.message);
  } finally {
    menu.inert=false;
    moveRow.busy=false;
  }
}

const menuGrid=document.querySelector('.menu-grid');
menuGrid.addEventListener('keydown',async event=>{
  const grip=event.target.closest('.grip');
  if (!grip || !['ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const {kind,id}=grip.closest('[data-kind]').dataset;
  const {rows,parent}=hierarchy[kind];
  const row=getRow(kind,id);
  const peers=rows().filter(r=>parent(r)===parent(row));
  const sourceList=grip.closest('#itemsList')||menuGrid;
  const down=event.key==='ArrowDown';
  const next=peers[peers.indexOf(row)+(down?1:-1)];
  if (next) await moveRow(kind,id,kind,next.id,down);
  sourceList.querySelector(`[data-kind="${kind}"][data-id="${id}"] .grip`)?.focus();
});

// Pointer capture supports both touch and mouse without interfering with scrolling outside the grip.
function enableOrderDrag(container,describe) {
  container.addEventListener('pointerdown',event=>{
    const grip=event.target.closest('.grip');
    if (!grip || event.button!==0 || !event.isPrimary || moveRow.busy || studio.busy) return;
    const {source,title,locate,drop}=describe(grip);
    const ghost=document.createElement('div');
    ghost.className='drag-label';
    ghost.textContent=title;
    let hover,after,raf,x=event.clientX,y=event.clientY;
    grip.setPointerCapture(event.pointerId);
    function clearMark() { hover?.classList.remove('drop-before','drop-after','drop-inside'); }
    function mark() {
      clearMark();
      const candidate=locate(document.elementFromPoint(x,y));
      hover=candidate?.row;
      if(!hover || hover===source || !container.contains(hover)) { hover=null;return; }
      const rect=hover.getBoundingClientRect();
      after=y>rect.top+rect.height/2;
      hover.classList.add(candidate.inside?'drop-inside':after?'drop-after':'drop-before');
    }
    function scroll() {
      const step=y<90?-12:y>innerHeight-65?12:0;
      if (step) { window.scrollBy(0,step); mark(); }
      raf=requestAnimationFrame(scroll);
    }
    grip.onpointermove=e=>{
      x=e.clientX;y=e.clientY;
      if (!ghost.isConnected) {
        if (Math.hypot(x-event.clientX,y-event.clientY)<5) return;
        document.body.append(ghost);
        source.classList.add('moving');
        scroll();
      }
      ghost.style.transform=`translate(${x+12}px,${y+12}px)`;
      mark();
    };
    function finish(e) {
      cancelAnimationFrame(raf);
      clearMark();
      ghost.remove();
      source.classList.remove('moving');
      grip.onpointermove=grip.onpointerup=grip.onlostpointercapture=grip.onpointercancel=null;
      if (e.type==='pointerup' && hover) drop(hover,after);
    }
    grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish;
  });
}
enableOrderDrag(menuGrid,grip=>{
  const source=grip.closest('[data-kind]');
  const {kind,id}=source.dataset;
  return {
    source,
    title:kind==='item'&&chosen.has(id)&&chosen.size>1 ? chosen.size+' products' : getLabel(getRow(kind,id).name),
    locate(el) {
      const row=el?.closest(kind==='cat'?'.tree-box':kind==='sub'?'[data-kind=sub],[data-kind=cat]':'[data-kind]');
      if (!row || (kind!=='item' && row.closest('#itemsList') && row.dataset.kind!=='sub')) return;
      return {row,inside:kind!==row.dataset.kind};
    },
    drop:(row,after)=>moveRow(kind,id,row.dataset.kind,row.dataset.id,after)
  };
});

function sizePreview() {
  const dialog=byId('previewModal');
  let [width,height]=byId('deviceSize').value.split('x').map(Number);
  if (byId('rotateDevice').getAttribute('aria-pressed')==='true') [width,height]=[height,width];
  const toolHeight=dialog.querySelector('.device-tools').offsetHeight;
  const scale=Math.min(1,(innerWidth-62)/width,(innerHeight-toolHeight-102)/height);
  const stage=byId('deviceStage'),frame=stage.querySelector('iframe');
  stage.style.width=width*scale+'px';
  stage.style.height=height*scale+'px';
  frame.style.width=width+'px';
  frame.style.height=height+'px';
  frame.style.transform='scale('+scale+')';
  byId('deviceInfo').textContent=width+' × '+height+' CSS px · '+Math.round(scale*100)+'% zoom';
}
byId('deviceSize').onchange=sizePreview;
byId('rotateDevice').onclick=e=>{
  const btn=e.currentTarget;
  btn.setAttribute('aria-pressed',String(btn.getAttribute('aria-pressed')!=='true'));
  sizePreview();
};
window.addEventListener('resize',()=>{if (byId('previewModal').open) sizePreview();});

byId('manageCategories').onclick=event=>{
  const button=event.currentTarget;
  button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));
};

// The same grip and keyboard controls work in the other ordered lists.
function sortableList(container,collection,key) {
  async function move(source,target,after) {
    if(studio.busy) return;
    try {
      await editDraft(doc=>{
        const rows=doc[collection];
        const from=rows.findIndex(row=>row[key]===source.dataset.orderKey);
        const to=rows.findIndex(row=>row[key]===target.dataset.orderKey);
        if(from<0||to<0) throw Error('This list changed. Reopen it and try again.');
        const position=to+Number(after)-Number(from<to);
        if(position===from) return;
        const [row]=rows.splice(from,1);
        rows.splice(position,0,row);
        rows.forEach((value,i)=>value.sort_order=i+1);
      });
      await loadAllData();
      showToast('Order saved to draft');
    } catch(error) {alert(error.message);}
  }
  enableOrderDrag(container,grip=>{
    const source=grip.closest('[data-order-key]');
    return {source,title:grip.getAttribute('aria-label'),
      locate:el=>({row:el?.closest('[data-order-key]')}),
      drop:(target,after)=>move(source,target,after)};
  });
  container.addEventListener('keydown',async e=>{
    if(!e.target.matches('.grip')||!['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const source=e.target.closest('[data-order-key]');
    const after=e.key==='ArrowDown';
    const target=after?source.nextElementSibling:source.previousElementSibling;
    if(!target) return;
    await move(source,target,after);
    [...container.children].find(r=>r.dataset.orderKey===source.dataset.orderKey)?.querySelector('.grip').focus();
  });
}
sortableList(byId('discoverCombos'),'combos','id');
sortableList(byId('languagesList'),'languages','code');

// Solid glyphs and searchable aliases from Font Awesome Free 6.4.0
// © Fonticons, Inc. https://fontawesome.com/license/free
const solidIcons=[
  "0","1","2","3","4","5","6","7",
  "8","9","fill-drip","arrows-to-circle","chevron-circle-right|circle-chevron-right","at","trash-alt|trash-can","text-height",
  "user-times|user-xmark","stethoscope","comment-alt|message","info","compress-alt|down-left-and-up-right-to-center","explosion","file-alt|file-lines|file-text","wave-square",
  "ring","building-un","dice-three","calendar-alt|calendar-days","anchor-circle-check","building-circle-arrow-right","volleyball-ball|volleyball","arrows-up-to-line",
  "sort-desc|sort-down","circle-minus|minus-circle","door-open","right-from-bracket|sign-out-alt","atom","soap","heart-music-camera-bolt|icons","microphone-alt-slash|microphone-lines-slash",
  "bridge-circle-check","pump-medical","fingerprint","hand-point-right","magnifying-glass-location|search-location","forward-step|step-forward","face-smile-beam|smile-beam","flag-checkered",
  "football-ball|football","school-circle-exclamation","crop","angle-double-down|angles-down","users-rectangle","people-roof","people-line","beer-mug-empty|beer",
  "diagram-predecessor","arrow-up-long|long-arrow-up","burn|fire-flame-simple","male|person","laptop","file-csv","menorah","truck-plane",
  "record-vinyl","face-grin-stars|grin-stars","bong","pastafarianism|spaghetti-monster-flying","arrow-down-up-across-line","spoon|utensil-spoon","jar-wheat","envelopes-bulk|mail-bulk",
  "file-circle-exclamation","circle-h|hospital-symbol","pager","address-book|contact-book","strikethrough","k","landmark-flag","pencil-alt|pencil",
  "backward","caret-right","comments","file-clipboard|paste","code-pull-request","clipboard-list","truck-loading|truck-ramp-box","user-check",
  "vial-virus","sheet-plastic","blog","user-ninja","person-arrow-up-from-line","scroll-torah|torah","broom-ball|quidditch-broom-ball|quidditch","toggle-off",
  "archive|box-archive","person-drowning","arrow-down-9-1|sort-numeric-desc|sort-numeric-down-alt","face-grin-tongue-squint|grin-tongue-squint","spray-can","truck-monster","w","earth-africa|globe-africa",
  "rainbow","circle-notch","tablet-alt|tablet-screen-button","paw","cloud","trowel-bricks","face-flushed|flushed","hospital-user",
  "tent-arrow-left-right","gavel|legal","binoculars","microphone-slash","box-tissue","motorcycle","bell-concierge|concierge-bell","pen-ruler|pencil-ruler",
  "people-arrows-left-right|people-arrows","mars-and-venus-burst","caret-square-right|square-caret-right","cut|scissors","sun-plant-wilt","toilets-portable","hockey-puck","table",
  "magnifying-glass-arrow-right","digital-tachograph|tachograph-digital","users-slash","clover","mail-reply|reply","star-and-crescent","house-fire","minus-square|square-minus",
  "helicopter","compass","caret-square-down|square-caret-down","file-circle-question","laptop-code","swatchbook","prescription-bottle","bars|navicon",
  "people-group","hourglass-3|hourglass-end","heart-broken|heart-crack","external-link-square-alt|square-up-right","face-kiss-beam|kiss-beam","film","ruler-horizontal","people-robbery",
  "lightbulb","caret-left","circle-exclamation|exclamation-circle","school-circle-xmark","arrow-right-from-bracket|sign-out","chevron-circle-down|circle-chevron-down","unlock-alt|unlock-keyhole","cloud-showers-heavy",
  "headphones-alt|headphones-simple","sitemap","circle-dollar-to-slot|donate","memory","road-spikes","fire-burner","flag","hanukiah",
  "feather","volume-down|volume-low","comment-slash","cloud-sun-rain","compress","wheat-alt|wheat-awn","ankh","hands-holding-child",
  "asterisk","check-square|square-check","peseta-sign","header|heading","ghost","list-squares|list","phone-square-alt|square-phone-flip","cart-plus",
  "gamepad","circle-dot|dot-circle","dizzy|face-dizzy","egg","house-medical-circle-xmark","campground","folder-plus","futbol-ball|futbol|soccer-ball",
  "paint-brush|paintbrush","lock","gas-pump","hot-tub-person|hot-tub","map-location|map-marked","house-flood-water","tree","bridge-lock",
  "sack-dollar","edit|pen-to-square","car-side","share-alt|share-nodes","heart-circle-minus","hourglass-2|hourglass-half","microscope","sink",
  "bag-shopping|shopping-bag","arrow-down-z-a|sort-alpha-desc|sort-alpha-down-alt","mitten","person-rays","users","eye-slash","flask-vial","hand-paper|hand",
  "om","worm","house-circle-xmark","plug","chevron-up","hand-spock","stopwatch","face-kiss|kiss",
  "bridge-circle-xmark","face-grin-tongue|grin-tongue","chess-bishop","face-grin-wink|grin-wink","deaf|deafness|ear-deaf|hard-of-hearing","road-circle-check","dice-five","rss-square|square-rss",
  "land-mine-on","i-cursor","stamp","stairs","i","hryvnia-sign|hryvnia","pills","face-grin-wide|grin-alt",
  "tooth","v","bangladeshi-taka-sign","bicycle","rod-asclepius|rod-snake|staff-aesculapius|staff-snake","head-side-cough-slash","ambulance|truck-medical","wheat-awn-circle-exclamation",
  "snowman","mortar-pestle","road-barrier","school","igloo","joint","angle-right","horse",
  "q","g","notes-medical","temperature-2|temperature-half|thermometer-2|thermometer-half","dong-sign","capsules","poo-bolt|poo-storm","face-frown-open|frown-open",
  "hand-point-up","money-bill","bookmark","align-justify","umbrella-beach","helmet-un","bullseye","bacon",
  "hand-point-down","arrow-up-from-bracket","folder-blank|folder","file-medical-alt|file-waveform","radiation","chart-simple","mars-stroke","vial",
  "dashboard|gauge-med|gauge|tachometer-alt-average","magic-wand-sparkles|wand-magic-sparkles","e","pen-alt|pen-clip","bridge-circle-exclamation","user","school-circle-check","dumpster",
  "shuttle-van|van-shuttle","building-user","caret-square-left|square-caret-left","highlighter","key","bullhorn","globe","synagogue",
  "person-half-dress","road-bridge","location-arrow","c","tablet-button","building-lock","pizza-slice","money-bill-wave",
  "area-chart|chart-area","house-flag","person-circle-minus","ban|cancel","camera-rotate","air-freshener|spray-can-sparkles","star","repeat",
  "cross","box","venus-mars","arrow-pointer|mouse-pointer","expand-arrows-alt|maximize","charging-station","shapes|triangle-circle-square","random|shuffle",
  "person-running|running","mobile-retro","grip-lines-vertical","spider","hands-bound","file-invoice-dollar","plane-circle-exclamation","x-ray",
  "spell-check","slash","computer-mouse|mouse","arrow-right-to-bracket|sign-in","shop-slash|store-alt-slash","server","virus-covid-slash","shop-lock",
  "hourglass-1|hourglass-start","blender-phone","building-wheat","person-breastfeeding","right-to-bracket|sign-in-alt","venus","passport","heart-pulse|heartbeat",
  "people-carry-box|people-carry","temperature-high","microchip","crown","weight-hanging","xmarks-lines","file-prescription","weight-scale|weight",
  "user-friends|user-group","arrow-up-a-z|sort-alpha-up","chess-knight","face-laugh-squint|laugh-squint","wheelchair","arrow-circle-up|circle-arrow-up","toggle-on","person-walking|walking",
  "l","fire","bed-pulse|procedures","shuttle-space|space-shuttle","face-laugh|laugh","folder-open","heart-circle-plus","code-fork",
  "city","microphone-alt|microphone-lines","pepper-hot","unlock","colon-sign","headset","store-slash","road-circle-xmark",
  "user-minus","mars-stroke-up|mars-stroke-v","champagne-glasses|glass-cheers","clipboard","house-circle-exclamation","file-arrow-up|file-upload","wifi-3|wifi-strong|wifi","bath|bathtub",
  "underline","user-edit|user-pen","signature","stroopwafel","bold","anchor-lock","building-ngo","manat-sign",
  "not-equal","border-style|border-top-left","map-location-dot|map-marked-alt","jedi","poll|square-poll-vertical","mug-hot","battery-car|car-battery","gift",
  "dice-two","chess-queen","glasses","chess-board","building-circle-check","person-chalkboard","mars-stroke-h|mars-stroke-right","hand-back-fist|hand-rock",
  "caret-square-up|square-caret-up","cloud-showers-water","bar-chart|chart-bar","hands-bubbles|hands-wash","less-than-equal","train","eye-low-vision|low-vision","crow",
  "sailboat","window-restore","plus-square|square-plus","torii-gate","frog","bucket","image","microphone",
  "cow","caret-up","screwdriver","folder-closed","house-tsunami","square-nfi","arrow-up-from-ground-water","glass-martini-alt|martini-glass",
  "rotate-back|rotate-backward|rotate-left|undo-alt","columns|table-columns","lemon","head-side-mask","handshake","gem","dolly-box|dolly","smoking",
  "compress-arrows-alt|minimize","monument","snowplow","angle-double-right|angles-right","cannabis","circle-play|play-circle","tablets","ethernet",
  "eur|euro-sign|euro","chair","check-circle|circle-check","circle-stop|stop-circle","compass-drafting|drafting-compass","plate-wheat","icicles","person-shelter",
  "neuter","id-badge","marker","face-laugh-beam|laugh-beam","helicopter-symbol","universal-access","chevron-circle-up|circle-chevron-up","lari-sign",
  "volcano","person-walking-dashed-line-arrow-right","gbp|pound-sign|sterling-sign","viruses","square-person-confined","user-tie","arrow-down-long|long-arrow-down","tent-arrow-down-to-line",
  "certificate","mail-reply-all|reply-all","suitcase","person-skating|skating","filter-circle-dollar|funnel-dollar","camera-retro","arrow-circle-down|circle-arrow-down","arrow-right-to-file|file-import",
  "external-link-square|square-arrow-up-right","box-open","scroll","spa","location-pin-lock","pause","hill-avalanche","temperature-0|temperature-empty|thermometer-0|thermometer-empty",
  "bomb","registered","address-card|contact-card|vcard","balance-scale-right|scale-unbalanced-flip","subscript","diamond-turn-right|directions","burst","house-laptop|laptop-house",
  "face-tired|tired","money-bills","smog","crutch","cloud-arrow-up|cloud-upload-alt|cloud-upload","palette","arrows-turn-right","vest",
  "ferry","arrows-down-to-people","seedling|sprout","arrows-alt-h|left-right","boxes-packing","arrow-circle-left|circle-arrow-left","group-arrows-rotate","bowl-food",
  "candy-cane","arrow-down-wide-short|sort-amount-asc|sort-amount-down","cloud-bolt|thunderstorm","remove-format|text-slash","face-smile-wink|smile-wink","file-word","file-powerpoint","arrows-h|arrows-left-right",
  "house-lock","cloud-arrow-down|cloud-download-alt|cloud-download","children","blackboard|chalkboard","user-alt-slash|user-large-slash","envelope-open","handshake-alt-slash|handshake-simple-slash","mattress-pillow",
  "guarani-sign","arrows-rotate|refresh|sync","fire-extinguisher","cruzeiro-sign","greater-than-equal","shield-alt|shield-halved","atlas|book-atlas","virus",
  "envelope-circle-check","layer-group","arrows-to-dot","archway","heart-circle-check","house-chimney-crack|house-damage","file-archive|file-zipper","square",
  "glass-martini|martini-glass-empty","couch","cedi-sign","italic","church","comments-dollar","democrat","z",
  "person-skiing|skiing","road-lock","a","temperature-arrow-down|temperature-down","feather-alt|feather-pointed","p","snowflake","newspaper",
  "ad|rectangle-ad","arrow-circle-right|circle-arrow-right","filter-circle-xmark","locust","sort|unsorted","list-1-2|list-numeric|list-ol","person-dress-burst","money-check-alt|money-check-dollar",
  "vector-square","bread-slice","language","face-kiss-wink-heart|kiss-wink-heart","filter","question","file-signature","arrows-alt|up-down-left-right",
  "house-chimney-user","hand-holding-heart","puzzle-piece","money-check","star-half-alt|star-half-stroke","code","glass-whiskey|whiskey-glass","building-circle-exclamation",
  "magnifying-glass-chart","arrow-up-right-from-square|external-link","cubes-stacked","krw|won-sign|won","virus-covid","austral-sign","f","leaf",
  "road","cab|taxi","person-circle-plus","chart-pie|pie-chart","bolt-lightning","sack-xmark","file-excel","file-contract",
  "fish-fins","building-flag","face-grin-beam|grin-beam","object-ungroup","poop","location-pin|map-marker","kaaba","toilet-paper",
  "hard-hat|hat-hard|helmet-safety","eject","arrow-alt-circle-right|circle-right","plane-circle-check","face-rolling-eyes|meh-rolling-eyes","object-group","chart-line|line-chart","mask-ventilator",
  "arrow-right","map-signs|signs-post","cash-register","person-circle-question","h","tarp","screwdriver-wrench|tools","arrows-to-eye",
  "plug-circle-bolt","heart","mars-and-venus","home-user|house-user","dumpster-fire","house-crack","cocktail|martini-glass-citrus","face-surprise|surprise",
  "bottle-water","circle-pause|pause-circle","toilet-paper-slash","apple-alt|apple-whole","kitchen-set","r","temperature-1|temperature-quarter|thermometer-1|thermometer-quarter","cube",
  "bitcoin-sign","shield-dog","solar-panel","lock-open","elevator","money-bill-transfer","money-bill-trend-up","house-flood-water-circle-arrow-right",
  "poll-h|square-poll-horizontal","circle","backward-fast|fast-backward","recycle","user-astronaut","plane-slash","trademark","basketball-ball|basketball",
  "satellite-dish","arrow-alt-circle-up|circle-up","mobile-alt|mobile-screen-button","volume-high|volume-up","users-rays","wallet","clipboard-check","file-audio",
  "burger|hamburger","wrench","bugs","rupee-sign|rupee","file-image","circle-question|question-circle","plane-departure","handshake-slash",
  "book-bookmark","code-branch","hat-cowboy","bridge","phone-alt|phone-flip","truck-front","cat","anchor-circle-exclamation",
  "truck-field","route","clipboard-question","panorama","comment-medical","teeth-open","file-circle-minus","tags",
  "wine-glass","fast-forward|forward-fast","face-meh-blank|meh-blank","parking|square-parking","house-signal","bars-progress|tasks-alt","faucet-drip","cart-flatbed|dolly-flatbed",
  "ban-smoking|smoking-ban","terminal","mobile-button","house-medical-flag","basket-shopping|shopping-basket","tape","bus-alt|bus-simple","eye",
  "face-sad-cry|sad-cry","audio-description","person-military-to-person","file-shield","user-slash","pen","tower-observation","file-code",
  "signal-5|signal-perfect|signal","bus","heart-circle-xmark","home-lg|house-chimney","window-maximize","face-frown|frown","prescription","shop|store-alt",
  "floppy-disk|save","vihara","balance-scale-left|scale-unbalanced","sort-asc|sort-up","comment-dots|commenting","plant-wilt","diamond","face-grin-squint|grin-squint",
  "hand-holding-dollar|hand-holding-usd","bacterium","hand-pointer","drum-steelpan","hand-scissors","hands-praying|praying-hands","arrow-right-rotate|arrow-rotate-forward|arrow-rotate-right|redo","biohazard",
  "location-crosshairs|location","mars-double","child-dress","users-between-lines","lungs-virus","face-grin-tears|grin-tears","phone","calendar-times|calendar-xmark",
  "child-reaching","head-side-virus","user-cog|user-gear","arrow-up-1-9|sort-numeric-up","door-closed","shield-virus","dice-six","mosquito-net",
  "bridge-water","person-booth","text-width","hat-wizard","pen-fancy","digging|person-digging","trash","gauge-simple-med|gauge-simple|tachometer-average",
  "book-medical","poo","quote-right-alt|quote-right","shirt|t-shirt|tshirt","cubes","divide","tenge-sign|tenge","headphones",
  "hands-holding","hands-clapping","republican","arrow-left","person-circle-xmark","ruler","align-left","dice-d6",
  "restroom","j","users-viewfinder","file-video","external-link-alt|up-right-from-square","table-cells|th","file-pdf","bible|book-bible",
  "o","medkit|suitcase-medical","user-secret","otter","female|person-dress","comment-dollar","briefcase-clock|business-time","table-cells-large|th-large",
  "book-tanakh|tanakh","phone-volume|volume-control-phone","hat-cowboy-side","clipboard-user","child","lira-sign","satellite","plane-lock",
  "tag","comment","birthday-cake|cake-candles|cake","envelope","angle-double-up|angles-up","paperclip","arrow-right-to-city","ribbon",
  "lungs","arrow-up-9-1|sort-numeric-up-alt","litecoin-sign","border-none","circle-nodes","parachute-box","indent","truck-field-un",
  "hourglass-empty|hourglass","mountain","user-doctor|user-md","circle-info|info-circle","cloud-meatball","camera-alt|camera","square-virus","meteor",
  "car-on","sleigh","arrow-down-1-9|sort-numeric-asc|sort-numeric-down","hand-holding-droplet|hand-holding-water","water","calendar-check","braille","prescription-bottle-alt|prescription-bottle-medical",
  "landmark","truck","crosshairs","person-cane","tent","vest-patches","check-double","arrow-down-a-z|sort-alpha-asc|sort-alpha-down",
  "money-bill-wheat","cookie","arrow-left-rotate|arrow-rotate-back|arrow-rotate-backward|arrow-rotate-left|undo","hard-drive|hdd","face-grin-squint-tears|grin-squint-tears","dumbbell","list-alt|rectangle-list","tarp-droplet",
  "house-medical-circle-check","person-skiing-nordic|skiing-nordic","calendar-plus","plane-arrival","arrow-alt-circle-left|circle-left","subway|train-subway","chart-gantt","indian-rupee-sign|indian-rupee|inr",
  "crop-alt|crop-simple","money-bill-1|money-bill-alt","left-long|long-arrow-alt-left","dna","virus-slash","minus|subtract","chess","arrow-left-long|long-arrow-left",
  "plug-circle-check","street-view","franc-sign","volume-off","american-sign-language-interpreting|asl-interpreting|hands-american-sign-language-interpreting|hands-asl-interpreting","cog|gear","droplet-slash|tint-slash","mosque",
  "mosquito","star-of-david","person-military-rifle","cart-shopping|shopping-cart","vials","plug-circle-plus","place-of-worship","grip-vertical",
  "arrow-turn-up|level-up","u","square-root-alt|square-root-variable","clock-four|clock","backward-step|step-backward","pallet","faucet","baseball-bat-ball",
  "s","timeline","keyboard","caret-down","clinic-medical|house-chimney-medical","temperature-3|temperature-three-quarters|thermometer-3|thermometer-three-quarters","mobile-android-alt|mobile-screen","plane-up",
  "piggy-bank","battery-3|battery-half","mountain-city","coins","khanda","sliders-h|sliders","folder-tree","network-wired",
  "map-pin","hamsa","cent-sign","flask","person-pregnant","wand-sparkles","ellipsis-v|ellipsis-vertical","ticket",
  "power-off","long-arrow-alt-right|right-long","flag-usa","laptop-file","teletype|tty","diagram-next","person-rifle","house-medical-circle-exclamation",
  "closed-captioning","hiking|person-hiking","venus-double","images","calculator","people-pulling","n","cable-car|tram",
  "cloud-rain","building-circle-xmark","ship","arrows-down-to-line","download","face-grin|grin","backspace|delete-left","eye-dropper-empty|eye-dropper|eyedropper",
  "file-circle-check","forward","mobile-android|mobile-phone|mobile","face-meh|meh","align-center","book-dead|book-skull","drivers-license|id-card","dedent|outdent",
  "heart-circle-exclamation","home-alt|home-lg-alt|home|house","calendar-week","laptop-medical","b","file-medical","dice-one","kiwi-bird",
  "arrow-right-arrow-left|exchange","redo-alt|rotate-forward|rotate-right","cutlery|utensils","arrow-up-wide-short|sort-amount-up","mill-sign","bowl-rice","skull","broadcast-tower|tower-broadcast",
  "truck-pickup","long-arrow-alt-up|up-long","stop","code-merge","upload","hurricane","mound","toilet-portable",
  "compact-disc","file-arrow-down|file-download","caravan","shield-cat","bolt|zap","glass-water","oil-well","vault",
  "mars","toilet","plane-circle-xmark","cny|jpy|rmb|yen-sign|yen","rouble|rub|ruble-sign|ruble","sun","guitar","face-laugh-wink|laugh-wink",
  "horse-head","bore-hole","industry","arrow-alt-circle-down|circle-down","arrows-turn-to-dots","florin-sign","arrow-down-short-wide|sort-amount-desc|sort-amount-down-alt","less-than",
  "angle-down","car-tunnel","head-side-cough","grip-lines","thumbs-down","user-lock","arrow-right-long|long-arrow-right","anchor-circle-xmark",
  "ellipsis-h|ellipsis","chess-pawn","first-aid|kit-medical","person-through-window","toolbox","hands-holding-circle","bug","credit-card-alt|credit-card",
  "automobile|car","hand-holding-hand","book-open-reader|book-reader","mountain-sun","arrows-left-right-to-line","dice-d20","truck-droplet","file-circle-xmark",
  "temperature-arrow-up|temperature-up","medal","bed","h-square|square-h","podcast","temperature-4|temperature-full|thermometer-4|thermometer-full","bell","superscript",
  "plug-circle-xmark","star-of-life","phone-slash","paint-roller","hands-helping|handshake-angle","location-dot|map-marker-alt","file","greater-than",
  "person-swimming|swimmer","arrow-down","droplet|tint","eraser","earth-america|earth-americas|earth|globe-americas","person-burst","dove","battery-0|battery-empty",
  "socks","inbox","section","gauge-high|tachometer-alt-fast|tachometer-alt","envelope-open-text","hospital-alt|hospital-wide|hospital","wine-bottle","chess-rook",
  "bars-staggered|reorder|stream","dharmachakra","hotdog","blind|person-walking-with-cane","drum","ice-cream","heart-circle-bolt","fax",
  "paragraph","check-to-slot|vote-yea","star-half","boxes-alt|boxes-stacked|boxes","chain|link","assistive-listening-systems|ear-listen","tree-city","play",
  "font","rupiah-sign","magnifying-glass|search","ping-pong-paddle-ball|table-tennis-paddle-ball|table-tennis","diagnoses|person-dots-from-line","trash-can-arrow-up|trash-restore-alt","naira-sign","cart-arrow-down",
  "walkie-talkie","file-edit|file-pen","receipt","pen-square|pencil-square|square-pen","suitcase-rolling","person-circle-exclamation","chevron-down","battery-5|battery-full|battery",
  "skull-crossbones","code-compare","list-dots|list-ul","school-lock","tower-cell","down-long|long-arrow-alt-down","ranking-star","chess-king",
  "person-harassing","brazilian-real-sign","landmark-alt|landmark-dome","arrow-up","television|tv-alt|tv","shrimp","list-check|tasks","jug-detergent",
  "circle-user|user-circle","user-shield","wind","car-burst|car-crash","y","person-snowboarding|snowboarding","shipping-fast|truck-fast","fish",
  "user-graduate","adjust|circle-half-stroke","clapperboard","circle-radiation|radiation-alt","baseball-ball|baseball","jet-fighter-up","diagram-project|project-diagram","copy",
  "volume-mute|volume-times|volume-xmark","hand-sparkles","grip-horizontal|grip","share-from-square|share-square","child-combatant|child-rifle","gun","phone-square|square-phone","add|plus",
  "expand","computer","close|multiply|remove|times|xmark","arrows-up-down-left-right|arrows","chalkboard-teacher|chalkboard-user","peso-sign","building-shield","baby",
  "users-line","quote-left-alt|quote-left","tractor","trash-arrow-up|trash-restore","arrow-down-up-lock","lines-leaning","ruler-combined","copyright",
  "equals","blender","teeth","ils|shekel-sign|shekel|sheqel-sign|sheqel","map","rocket","photo-film|photo-video","folder-minus",
  "store","arrow-trend-up","plug-circle-minus","sign-hanging|sign","bezier-curve","bell-slash","tablet-android|tablet","school-flag",
  "fill","angle-up","drumstick-bite","holly-berry","chevron-left","bacteria","hand-lizard","notdef",
  "disease","briefcase-medical","genderless","chevron-right","retweet","car-alt|car-rear","pump-soap","video-slash",
  "battery-2|battery-quarter","radio","baby-carriage|carriage-baby","traffic-light","thermometer","vr-cardboard","hand-middle-finger","percent|percentage",
  "truck-moving","glass-water-droplet","display","face-smile|smile","thumb-tack|thumbtack","trophy","person-praying|pray","hammer",
  "hand-peace","rotate|sync-alt","spinner","robot","peace","cogs|gears","warehouse","arrow-up-right-dots",
  "splotch","face-grin-hearts|grin-hearts","dice-four","sim-card","transgender-alt|transgender","mercury","arrow-turn-down|level-down","person-falling-burst",
  "award","ticket-alt|ticket-simple","building","angle-double-left|angles-left","qrcode","clock-rotate-left|history","face-grin-beam-sweat|grin-beam-sweat","arrow-right-from-file|file-export",
  "shield-blank|shield","arrow-up-short-wide|sort-amount-up-alt","house-medical","golf-ball-tee|golf-ball","chevron-circle-left|circle-chevron-left","house-chimney-window","pen-nib","tent-arrow-turn-left",
  "tents","magic|wand-magic","dog","carrot","moon","wine-glass-alt|wine-glass-empty","cheese","yin-yang",
  "music","code-commit","temperature-low","biking|person-biking","broom","shield-heart","gopuram","earth-oceania|globe-oceania",
  "square-xmark|times-square|xmark-square","hashtag","expand-alt|up-right-and-down-left-from-center","oil-can","t","hippo","chart-column","infinity",
  "vial-circle-check","person-arrow-down-to-line","voicemail","fan","person-walking-luggage","arrows-alt-v|up-down","cloud-moon-rain","calendar",
  "trailer","bahai|haykal","sd-card","dragon","shoe-prints","circle-plus|plus-circle","face-grin-tongue-wink|grin-tongue-wink","hand-holding",
  "plug-circle-exclamation","chain-broken|chain-slash|link-slash|unlink","clone","person-walking-arrow-loop-left","arrow-up-z-a|sort-alpha-up-alt","fire-alt|fire-flame-curved","tornado","file-circle-plus",
  "book-quran|quran","anchor","border-all","angry|face-angry","cookie-bite","arrow-trend-down","feed|rss","draw-polygon",
  "balance-scale|scale-balanced","gauge-simple-high|tachometer-fast|tachometer","shower","desktop-alt|desktop","m","table-list|th-list","comment-sms|sms","book",
  "user-plus","check","battery-4|battery-three-quarters","house-circle-check","angle-left","diagram-successor","truck-arrow-right","arrows-split-up-and-left",
  "fist-raised|hand-fist","cloud-moon","briefcase","person-falling","image-portrait|portrait","user-tag","rug","earth-europe|globe-europe",
  "cart-flatbed-suitcase|luggage-cart","rectangle-times|rectangle-xmark|times-rectangle|window-close","baht-sign","book-open","book-journal-whills|journal-whills","handcuffs","exclamation-triangle|triangle-exclamation|warning","database",
  "arrow-turn-right|mail-forward|share","bottle-droplet","mask-face","hill-rockslide","exchange-alt|right-left","paper-plane","road-circle-exclamation","dungeon",
  "align-right","money-bill-1-wave|money-bill-wave-alt","life-ring","hands|sign-language|signing","calendar-day","ladder-water|swimming-pool|water-ladder","arrows-up-down|arrows-v","face-grimace|grimace",
  "wheelchair-alt|wheelchair-move","level-down-alt|turn-down","person-walking-arrow-right","envelope-square|square-envelope","dice","bowling-ball","brain","band-aid|bandage",
  "calendar-minus","circle-xmark|times-circle|xmark-circle","gifts","hotel","earth-asia|globe-asia","id-card-alt|id-card-clip","magnifying-glass-plus|search-plus","thumbs-up",
  "user-clock","allergies|hand-dots","file-invoice","window-minimize","coffee|mug-saucer","brush","mask","magnifying-glass-minus|search-minus",
  "ruler-vertical","user-alt|user-large","train-tram","user-nurse","syringe","cloud-sun","stopwatch-20","square-full",
  "magnet","jar","note-sticky|sticky-note","bug-slash","arrow-up-from-water-pump","bone","user-injured","face-sad-tear|sad-tear",
  "plane","tent-arrows-down","exclamation","arrows-spin","print","try|turkish-lira-sign|turkish-lira","dollar-sign|dollar|usd","x",
  "magnifying-glass-dollar|search-dollar","users-cog|users-gear","person-military-pointing","bank|building-columns|institution|museum|university","umbrella","trowel","d","stapler",
  "masks-theater|theater-masks","kip-sign","hand-point-left","handshake-alt|handshake-simple","fighter-jet|jet-fighter","share-alt-square|square-share-nodes","barcode","plus-minus",
  "video-camera|video","graduation-cap|mortar-board","hand-holding-medical","person-circle-check","level-up-alt|turn-up"
].map(group=>group.split('|'));

function iconOptions(selected,query='',limit=48) {
  const term=query.trim().toLowerCase().replace(/^fa-/,'').replace(/\s+/g,'-');
  const preferred=[selected,...ICON_CHOICES].map(name=>name.slice(3));
  const options=solidIcons.filter(names=>names.some(name=>name.includes(term))).map(names=>{
    const rank=preferred.findIndex(name=>names.includes(name));
    return {name:'fa-'+(rank<0?names[0]:preferred[rank]),rank:rank<0?Infinity:rank};
  }).sort((a,b)=>a.rank-b.rank);
  if (!options.length) return '<small>No icons found. Try a different word.</small>';
  return options.slice(0,limit).map(({name})=>{
    const label=name.slice(3).replaceAll('-',' ');
    return `<button type="button" class="icon-choice ${name===selected?'selected':''}" data-icon="${name}"
      title="${label}" aria-label="${label}" aria-pressed="${name===selected}"><i class="fa-solid ${name}"></i></button>`;
  }).join('')+(options.length>limit?`<button type="button" class="btn btn-ghost btn-sm" data-more="${limit+48}">Show more · ${options.length-limit} left</button>`:'');
}
function iconPicker(id,selected) {
  return `<div class="symbol-picker">
    <input type="hidden" id="${id}" value="${esc(selected)}">
    <div class="tools"><i class="fa-solid ${esc(selected)}"></i><input class="input" type="search" aria-label="Find an icon" placeholder="Search ${solidIcons.length.toLocaleString('en')} icons · wine, sun, fish…"></div>
    <div class="icon-picker-grid">${iconOptions(selected)}</div></div>`;
}
document.addEventListener('input',event=>{
  if (!event.target.matches('.symbol-picker input[type=search]')) return;
  const picker=event.target.closest('.symbol-picker');
  const grid=picker.querySelector('.icon-picker-grid');
  grid.innerHTML=iconOptions(picker.querySelector('[type=hidden]').value,event.target.value);
  grid.scrollTop=0;
});
document.addEventListener('click',event=>{
  const button=event.target.closest('.symbol-picker button');
  if (!button) return;
  const picker=button.closest('.symbol-picker');
  const field=picker.querySelector('[type=hidden]');
  if (button.dataset.more) {
    button.parentElement.innerHTML=iconOptions(field.value,picker.querySelector('[type=search]').value,Number(button.dataset.more));
    return;
  }
  field.value=button.dataset.icon;
  picker.querySelector('.tools i').className='fa-solid '+field.value;
  for(const option of picker.querySelectorAll('[data-icon]')) {
    const active=option===button;
    option.classList.toggle('selected',active);
    option.setAttribute('aria-pressed',String(active));
  }
  if (field.id==='subcatIcon') byId('subArtMode').value='icon';
  field.dispatchEvent(new Event('input',{bubbles:true}));
});
