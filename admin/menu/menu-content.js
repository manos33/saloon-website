// Shared by the editor and menu. Copy keys are stable even when cards move.
const MenuContent = (() => {
  const configKey = 'menu_presentation_v1';
  const codes = ['el','en','de','fr','it'];
  const blocks = {
    experiences:'Experiences heading', highlights:'Chef highlights', pairing:'Winter pairing quiz',
    coffee:'Coffee story', hookah:'Hookah', photos:'Polaroid', info:'Information heading',
    share:'QR sharing', reviews:'Review button', sound:'Ambient audio', welcome:'Welcome screen',
    tour:'Guided tour', legend:'Food legend', chefChoice:'Chef’s Choice star & legend', splash:'Opening animation', creditLine:'Footer credit'
  };
  const assets = {
    photoImage:'Polaroid image',logo:'Custom logo image', favicon:'Browser icon', qr:'QR image', coffeeLogo:'Coffee logo', coffeeWord:'Coffee wordmark mask',
    hookahLogo:'Hookah logo', music:'Music file', waves:'Ambient track',
    website:'Website', facebook:'Facebook', review:'Review link', hookahLink:'Hookah link',
    credit:'Designer link'
  };
  const assetLocations = {
    website:['.mfooter-social a:nth-child(3)','href'], facebook:['.mfooter-social a:nth-child(2)','href'],
    instagram_url:['.mfooter-social a:nth-child(1)','href'], spotify_url:['[data-block="spotify"] a','href'],
    review:['.review-btn-premium','href'], hookahLink:['[data-block="hookah"] a','href'],
    credit:['.credit-link','href'], favicon:['link[rel="icon"],link[rel="apple-touch-icon"]','href'],
    qr:['img[alt*="QR"]','src'],coffeeLogo:['img[alt*="Vescovi"]','src'],
    coffeeWord:['[data-coffee-word]','data-coffee-word'],
    photoImage:['[data-block="photos"] img','src'],hookahLogo:['[data-block="hookah"] img','src'],music:['#ambient-music','src'],waves:['#ambient-waves','src']
  };
  const sunsets=['17:25','17:55','18:25','19:45','20:10','20:25','20:25','19:55','19:15','18:30','17:10','17:10'];
  // A section move can arrive before its products are updated. The section owns their placement.
  function alignSections(items,subs) {
    const parents=new Map(subs.map(s=>[s.id,s.category_id]));
    for (const item of items) if (parents.has(item.subcategory_id)) item.category_id=parents.get(item.subcategory_id);
  }
  // Older catalogues had no per-section display preference. Apply this default
  // once, so subsequent moves and explicit dropdown choices always win.
  function prepareSections(doc) {
    const rows=doc?.subcategories;
    const greek=rows?.find(s=>s.slug==='spirit-greek' && s.layout==='spirits');
    if (!greek || 'dropdown' in greek) return;
    greek.dropdown=false;
    greek.sort_order=1;
    positionSection(rows,greek);
    rows.sort((a,b)=>a.sort_order-b.sort_order);
  }
  function positionSection(rows,section) {
    const peers=rows.filter(s=>s.category_id===section.category_id && s.id!==section.id)
      .sort((a,b)=>a.sort_order-b.sort_order);
    peers.splice(Math.max(0,section.sort_order-1),0,section);
    peers.forEach((s,i)=>s.sort_order=i+1);
  }

  // Localize the original wine import. Edited translations take precedence.
  const wineGreek={
    'Kyr Yianni Estate':'Κτήμα Κυρ-Γιάννη','Mparafakas Estate':'Κτήμα Μπαραφάκα',
    'Skevofilakas Winery':'Οινοποιείο Σκευοφύλακα','Avantis Estate':'Κτήμα Αβαντίς',
    'Petra Marinou Estate':'Κτήμα Πέτρα Μαρίνου','Hatziemmanouil Winery':'Οινοποιείο Χατζηεμμανουήλ',
    'Gerovassiliou Estate':'Κτήμα Γεροβασιλείου','Biblia Chora Estate':'Κτήμα Βιβλία Χώρα',
    'Karamolegos Winery':'Οινοποιείο Καραμολέγκου',
    Naoussa:'Νάουσα',Nemea:'Νεμέα',Kos:'Κως','Arma Viotias':'Άρμα Βοιωτίας',
    Achinos:'Αχινός',Epanomi:'Επανομή',Kavala:'Καβάλα',Santorini:'Σαντορίνη',
    Malagouzia:'Μαλαγουζιά',Assyrtiko:'Ασύρτικο',Limnio:'Λημνιό',Aidani:'Αηδάνι',Athiri:'Αθήρι',
    Syrah:'Σιρά',Merlot:'Μερλό',Chardonnay:'Σαρντονέ','Cab. Sauvignon':'Καμπερνέ Σοβινιόν','Sauvignon Blanc':'Σοβινιόν Μπλαν'
  };
  const sweetnessLabels={
    Dry:{el:'Ξηρός',fr:'Sec',de:'Trocken',it:'Secco'},
    'Demi-sec':{el:'Ημίξηρος',fr:'Demi-sec',de:'Halbtrocken',it:'Abboccato'},
    'Semi-sweet':{el:'Ημίγλυκος',fr:'Demi-doux',de:'Lieblich',it:'Amabile'}
  };
  function wineValues(key,value) {
    if (!value || typeof value!=='string') return value||{};
    if (key==='sweetness') return {en:value,...sweetnessLabels[value]};
    const names={en:value,el:value.split(' · ').map(n=>Object.hasOwn(wineGreek,n)?wineGreek[n]:n).join(' · ')};
    if (key==='producer' && / (Estate|Winery)$/.test(value)) {
      const estate=value.endsWith(' Estate');
      const name=value.slice(0,-7);
      names.de=(estate?'Weingut ':'Kellerei ')+name;
      names.fr=(estate?'Domaine ':'Cave ')+name;
      names.it=(estate?'Tenuta ':'Cantina ')+name;
    }
    if (key==='origin' && value==='Santorini') names.fr='Santorin';
    if (key==='origin' && value==='Nemea') names.fr='Némée';
    return names;
  }
  const palette = ['accent','br','olive','sand','dark-sand','cream','dark','muted','sub','champagne','wine'];
  const diets={
    vegetarian:{en:'Vegetarian',el:'Χορτοφαγικό',de:'Vegetarisch',fr:'Végétarien',it:'Vegetariano'},
    vegan:{en:'Vegan',el:'Vegan',de:'Vegan',fr:'Végan',it:'Vegano'},
    glutenfree:{en:'Gluten-free',el:'Χωρίς γλουτένη',de:'Glutenfrei',fr:'Sans gluten',it:'Senza glutine'},
    alcoholfree:{en:'Alcohol-free',el:'Χωρίς αλκοόλ',de:'Alkoholfrei',fr:'Sans alcool',it:'Analcolico'},
    spicy:{en:'Spicy',el:'Πικάντικο',de:'Scharf',fr:'Épicé',it:'Piccante'}
  };
  const eventIcons={music:'fa-music',dining:'fa-utensils',games:'fa-dice',tournament:'fa-trophy',special:'fa-star'};
  // Store local date/time strings, so an Athens night keeps its wall time across devices.
  const venueTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Athens',year:'numeric',
    month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function localMinute(date=new Date()) {
    const parts=Object.fromEntries(venueTime.formatToParts(date).map(p=>[p.type,p.value]));
    return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
  }
  // Resolve the owner's local clock setting in Kos, including a change of
  // UTC offset or monthly schedule between this evening and tomorrow.
  function nextSunset(now,settings={}) {
    const today=localMinute(now).slice(0,10);
    for (const tomorrow of [false,true]) {
      const day=new Date(Date.parse(today)+(tomorrow?86400000:0));
      const month=day.getUTCMonth();
      const value=settings['sunset'+month];
      const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)?value:sunsets[month];
      const wall=Date.parse(day.toISOString().slice(0,10)+'T'+time+'Z');
      let instant=wall;
      for (let i=0;i<2;i++) instant+=wall-Date.parse(localMinute(new Date(instant))+'Z');
      if (instant>=now.getTime()) return {time,tomorrow,instant};
    }
  }
  function eventState(event,now=localMinute()) {
    if (!event.is_visible) return 'Hidden';
    if (event.showFrom && now<event.showFrom) return 'Scheduled';
    if (event.end ? now>=event.end : now.slice(0,10)>event.start.slice(0,10)) return 'Ended';
    return now>=event.start?'In progress':'Upcoming';
  }
  const strings = {
    favourite:{en:'Saloon Favourite',el:'Αγαπημένο του Saloon',de:'Saloon Favorit',fr:'Coup de cœur Saloon',it:'Preferito del Saloon'},
    saved_items:{en:'Saved here',el:'Αποθηκευμένα',de:'Gespeichert',fr:'Enregistrés',it:'Salvati'},
    save_item:{en:'Save on this device',el:'Αποθήκευση στη συσκευή',de:'Auf diesem Gerät speichern',fr:'Enregistrer ici',it:'Salva sul dispositivo'},
    unsave_item:{en:'Remove from saved',el:'Αφαίρεση',de:'Entfernen',fr:'Retirer',it:'Rimuovi'},
    food_filters:{en:'Filters',el:'Φίλτρα',de:'Filter',fr:'Filtres',it:'Filtri'},
    compact_view:{en:'Compact',el:'Σύνοψη',de:'Kompakt',fr:'Compact',it:'Compatto'},
    standard_view:{en:'Standard',el:'Αναλυτικά',de:'Standard',fr:'Standard',it:'Standard'},
    menu_guide:{en:'Show me around',el:'Ξενάγηση',de:'Rundgang',fr:'Visite guidée',it:'Guida'},
    today:{en:"Today's specials",el:'Προτάσεις ημέρας',de:'Tagesangebote',fr:'Suggestions du jour',it:'Specialità del giorno'},
    happy:{en:'Happy Hour'},
    firstPrice:{en:'First option only',el:'Μόνο η πρώτη επιλογή',de:'Nur erste Option',fr:'Première option uniquement',it:'Solo la prima opzione'},
    singlePrice:{en:'Single-price items only',el:'Μόνο είδη με μία τιμή',de:'Nur Artikel mit einem Preis',fr:'Articles à prix unique',it:'Solo prodotti a prezzo unico'},
    winery:{en:'Winery',el:'Οινοποιείο',fr:'Producteur',de:'Erzeuger',it:'Produttore'},
    origin:{en:'Origin',el:'Προέλευση',fr:'Origine',de:'Herkunft',it:'Origine'},
    grape:{en:'Grape',el:'Ποικιλία',fr:'Cépage',de:'Rebsorte',it:'Vitigno'},
    sweetness:{en:'Sweetness',el:'Γλυκύτητα',fr:'Douceur',de:'Süße',it:'Dolcezza'},
    sourness:{en:'Sourness',el:'Οξύτητα',fr:'Acidité',de:'Säure',it:'Acidità'},
    strength:{en:'Strength',el:'Ένταση',fr:'Intensité',de:'Stärke',it:'Intensità'},
    flavour:{en:'Flavour',el:'Γεύση',fr:'Saveur',de:'Geschmack',it:'Gusto'},
    foodMatch:{en:'Enjoy with',el:'Συνοδεύστε με',fr:'À déguster avec',de:'Passt zu',it:'Da gustare con'},
    events_heading:{en:'Upcoming',el:'Προσεχώς',de:'Demnächst',fr:'À venir',it:'In programma'},
    event_now:{en:'Happening now',el:'Σε εξέλιξη',de:'Jetzt live',fr:'En ce moment',it:'In corso'},
    pairing_why:{en:'Why they pair',el:'Γιατί ταιριάζουν',de:'Warum es passt',fr:'Pourquoi cet accord',it:'Perché si abbinano'},
    close_details:{en:'Close',el:'Κλείσιμο',de:'Schließen',fr:'Fermer',it:'Chiudi'},
    pairing_caption:{en:'Pairs well with',el:'Ταιριάζει με',de:'Passt zu',fr:'À savourer avec',it:'Da abbinare a'},
    allergens_caption:{en:'Allergens',el:'Αλλεργιογόνα',de:'Allergene',fr:'Allergènes',it:'Allergeni'},
    filter_empty:{en:'No products match these filters.',el:'Δεν υπάρχουν προϊόντα με αυτά τα φίλτρα.'},
    search_placeholder:{en:'Search menu...',el:'Αναζήτηση μενού...'},
    discover_tab_label:{en:'Discover',el:'Ανακαλύψτε',de:'Entdecken',fr:'Découvrir',it:'Scopri'}, combos_heading:{en:'Combos & Offers',el:'Combos & Προσφορές'},
    sold_out_label:{en:'Sold Out',el:'Εξαντλήθηκε'}, extras_label:{en:'Extras',el:'Επιπλέον Επιλογές'},
    chef_legend:{en:"Chef's Choice",el:'Επιλογή Σεφ',de:'Empfehlung des Chefs',fr:'Choix du Chef',it:'Scelta dello Chef'},
    badge_best:{en:'★ Best Seller'}, badge_new:{en:'New'}, badge_spicy:{en:'🌶 Spicy'},
    page_title:{en:document.title}, credit_name:{en:'@manos33__'},
    empty_search:{en:'No results for “{query}”',el:'Δεν βρέθηκε “{query}”'},
    tour_modes:{
      en:'Find specials and events in Discover, browse dishes in Food, or explore the bar in Drinks.',
      el:'Πατήστε «Ανακαλύψτε» για προσφορές και εκδηλώσεις. Δείτε τα πιάτα στο Φαγητό και τις προτάσεις του μπαρ στα Ποτά.',
      de:'Unter Entdecken findest du Angebote und Events. Wähle Speisen für unsere Gerichte oder Getränke für die Barkarte.',
      fr:'Découvrez les offres et événements dans Découvrir, les plats dans Cuisine et la carte du bar dans Boissons.',
      it:'In Scopri trovi offerte ed eventi. Scegli Cucina per i piatti o Bevande per le proposte del bar.'
    },
    tour_tabs:{
      en:'Swipe this row left or right to see more drinks. Tap a category to open it.',
      el:'Σύρετε τη σειρά αριστερά ή δεξιά για περισσότερα ποτά. Πατήστε μια κατηγορία για να την ανοίξετε.',
      de:'Wische hier nach links oder rechts für weitere Getränke. Tippe auf eine Kategorie, um sie zu öffnen.',
      fr:'Faites glisser cette barre pour voir plus de boissons. Touchez une catégorie pour l’ouvrir.',
      it:'Scorri la barra a destra o a sinistra per vedere altre bevande. Tocca una categoria per aprirla.'
    },
    cocktail_loading:{en:'Shaking your cocktail...'}, cocktail_matches:{en:'Your Top Matches'},
    pairing_loading:{en:'Finding your pairing...'}, pairing_matches:{en:'Your Top Winter Pairings'},
    quiz_restart:{en:'Start Over'}, pairing_view:{en:'View Menu'},
    quiz_empty:{en:'No matches available right now.',el:'Δεν υπάρχουν διαθέσιμες προτάσεις.'}
  };
  const quizGroups = {cocktail:[quizQuestions,cocktailsList], pairing:[winterQuizQuestions,winterDrinkCatalog]};
  function quizRows() {
    const rows = {};
    for (const [type,[questions,results]] of Object.entries(quizGroups)) {
      questions.forEach((q,i) => {
        const key = type+'_question_'+(i+1);
        for (const entry of [q,...q.options]) {
          entry.copyKey = entry === q ? key : key+'_'+entry.id;
          rows[entry.copyKey] = Object.fromEntries(codes.map(c=>[c,entry[c]]));
        }
      });
      results.forEach((item,i) => {
        item.copyKey = type+'_result_'+(item.id || i+1);
        for (const field of ['name','tag',type==='pairing'?'desc':'ingredients','price']) {
          const values = {};
          for (const code of codes) {
            const suffix = code[0].toUpperCase()+code.slice(1);
            const value = item[field+suffix] || item[field];
            if (value) values[code] = String(value);
          }
          rows[item.copyKey+'_'+field] = values;
        }
      });
    }
    return rows;
  }
  Object.assign(strings,quizRows());

  function bindings(doc) {
    return Array.from(doc.querySelectorAll('[data-copy]'), node => {
      const [section,key] = node.dataset.copy.split('/');
      const translated = node.hasAttribute('lang-el');
      const nodes = translated ? [...node.parentElement.children].filter(n => codes.some(c=>n.hasAttribute('lang-'+c))) : [node];
      const translations = {};
      for (const n of nodes) {
        const code = codes.find(c=>n.hasAttribute('lang-'+c)) || 'en';
        translations[code] = n.textContent.replace(/\s+/g,' ').trim();
      }
      return {section,key,nodes,translations,translated};
    });
  }
  function defaults(doc) {
    const rows = new Map();
    for (const {section,key,translations} of bindings(doc)) rows.set(key,{section,key,translations});
    for (const [key,translations] of Object.entries(strings)) {
      rows.set(key,{key,section:key.split('_')[0],translations:key==='page_title'?{en:doc.title}:translations});
    }
    return rows;
  }
  function label(map,code) {
    return map?.[code] || map?.en || map?.el || Object.values(map || {}).find(Boolean) || '';
  }
  // Match the exact placeholder labels and prices in the original SQL import.
  // Never reinterpret a size or price entered by the restaurant.
  const small={en:'Small',el:'Μικρή',de:'Klein',fr:'Petite',it:'Piccola'};
  const large={en:'Large',el:'Μεγάλη',de:'Groß',fr:'Grande',it:'Grande'};
  const volume=(label,ml)=>Object.fromEntries(Object.entries(label).map(([k,v])=>[k,v+' · '+ml+' ml']));
  const water=[{en:'0.5 L'},{en:'1 L'}];
  const importedOptions=new Map([
    ['Mythos Draught',[[300,300,300],[volume(small,300),volume(large,500)],[4.5,5.5]]],
    ['White / Rosé / Red',[[4,0.5,9],[{en:'Glass',el:'Ποτήρι',de:'Glas',fr:'Verre',it:'Calice'},...water],[4,9,15]]],
    ['Alfa Draught',[[4,5],[small,large]]],
    ['Still Water',[[0.5,2],water]],
    ['Sparkling Water',[[3.5,5],water]],
    ['Tea',[[3,3.5],[{en:'Hot',el:'Ζεστό',de:'Heiß',fr:'Chaud',it:'Caldo'},
      {en:'Lipton Ice Tea · Peach / Lemon',el:'Lipton Ice Tea · Ροδάκινο / Λεμόνι',de:'Eistee · Pfirsich / Zitrone',fr:'Thé glacé · Pêche / Citron',it:'Tè freddo · Pesca / Limone'}]]],
    ['Fresh Juice',[[5,6],[{en:'Orange',el:'Πορτοκάλι',de:'Orange',fr:'Orange',it:'Arancia'},
      {en:'Mixed',el:'Ανάμεικτος',de:'Gemischt',fr:'Mélangé',it:'Misto'}]]]
  ]);
  function normalizeVariants(item) {
    const original=importedOptions.get(item.name?.en);
    if(original) {
      const [prices,labels,corrected=prices]=original;
      if(item.price===prices[0]&&item.variants?.length===prices.length&&item.variants.every((v,i)=>
        v.price===prices[i] && !v.icon && Object.keys(v.label||{}).length===2 &&
        v.label.en===(i?'Large / Option '+(i+1):'Regular / Option 1') &&
        v.label.el===(i?'Μεγάλο / Επιλογή '+(i+1):'Κανονικό / 1η επιλογή'))) {
        item.price=corrected[0];
        item.variants=labels.map((label,i)=>({label:{...label},price:corrected[i]}));
      }
      return;
    }
    // Migrate only generic two-option imports with explicit Single / Double descriptions.
    if (item.variants?.length!==2 || !/^single\s*[·/|]\s*double$/i.test(item.description?.en || '')) return;
    if (!/^(glass \/ regular|regular \/ option 1)$/i.test(item.variants[0].label?.en || '') ||
        !/^(bottle \/ large|large \/ option 2)$/i.test(item.variants[1].label?.en || '')) return;
    item.variants.forEach((v,i) => {
      v.label = i ? {en:'Double',el:'Διπλός',de:'Doppelt',fr:'Double',it:'Doppio'}
                  : {en:'Single',el:'Μονός',de:'Einfach',fr:'Simple',it:'Singolo'};
    });
  }
  async function rows(client,table,sort='sort_order') {
    const data = [];
    // Count prevents silently publishing a truncated menu under a low API row limit.
    for (;;) {
      const result = await client.from(table).select('*',{count:'exact'}).order(sort)
        .order(table==='languages'?'code':table==='site_texts'?'key':'id').range(data.length,data.length+499);
      if (result.error) return result;
      data.push(...result.data);
      if (data.length >= result.count || result.count == null) return {data};
      if (!result.data.length) return {error:{message:'Incomplete '+table+' response'}};
    }
  }
  return {prepareSections,positionSection,wineValues,eventIcons,localMinute,nextSunset,eventState,diets,configKey,blocks,assets,assetLocations,sunsets,alignSections,palette,strings,bindings,defaults,label,normalizeVariants,rows,quizGroups};
})();
