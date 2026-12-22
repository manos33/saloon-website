// Shared by preview, guest rendering and the owner's schedule editor.
// Civil dates are in Athens. The weekday of an overnight offer is its starting day.
const Service=(()=>{
  const features={specials:"Today's specials",happy:'Happy Hour',spirits:'Expandable spirits',
    wine:'Wine cards',cocktail:'Cocktail profiles'};
  const spiritCopy={
    vodka:['Clean, crisp pours and flavoured vodkas.','Καθαρές γεύσεις και αρωματικές βότκες.'],
    gin:['Juniper, citrus and aromatic botanicals.','Άρκευθος, εσπεριδοειδή και αρωματικά βότανα.'],
    rum:['From light white rum to rich, aged blends.','Από λευκό ρούμι μέχρι πλούσια παλαιωμένα χαρμάνια.'],
    whiskey:['Discover Scotch, Irish whiskey and bourbon.','Σκωτσέζικο, ιρλανδέζικο ουίσκι και μπέρμπον.'],
    tequila:['Agave spirits, from bright blanco to aged añejo.','Αποστάγματα αγαύης, από blanco μέχρι παλαιωμένα añejo.'],
    aperitivo:['Bitters and vermouths to start the evening.','Απεριτίφ και βερμούτ για το ξεκίνημα της βραδιάς.'],
    liqueur:['Herbal, fruity and mellow after-dinner pours.','Βοτανικές και φρουτώδεις επιλογές για μετά το δείπνο.']
  };
  function introduction(sub) {
    const [en,el]=spiritCopy[sub?.slug?.replace('spirit-','')]||[];
    return sub?.introduction??{en,el};
  }
  function active(rule,now=MenuContent.localMinute()) {
    if (!rule.enabled) return false;
    let date=now.slice(0,10);
    if(rule.kind==='special') return date===rule.date;
    const time=now.slice(11);
    if(!rule.from||!rule.until||rule.from===rule.until) return false;
    if(rule.from<rule.until) {
      if(time<rule.from||time>=rule.until) return false;
    } else if(time<rule.until) {
      date=new Date(Date.parse(date+'T00:00Z')-86400000).toISOString().slice(0,10);
    } else if(time<rule.from) return false;
    return (!rule.start||date>=rule.start) && (!rule.end||date<=rule.end) &&
      rule.days.includes(new Date(date+'T00:00Z').getUTCDay());
  }
  function isGroup(rule,item) {
    return rule.categories?.includes(item.category_id) ||
      (item.subcategory_id && rule.subcategories?.includes(item.subcategory_id));
  }
  function matches(rule,item) {
    return rule.products?.includes(item.id) || isGroup(rule,item);
  }
  function schedule(data,now) {
    const discounts=new Map(),specials=new Set();
    for(const rule of data.offers||[]) {
      if(data.settings?.[rule.kind==='special'?'specials':'happy']===false || !active(rule,now)) continue;
      if(rule.kind==='special') {
        for(const id of rule.products||[]) specials.add(id);
        continue;
      }
      const ids=new Set(rule.products||[]);
      if(rule.categories?.length||rule.subcategories?.length) {
        for(const item of data.items) if(matches(rule,item)) ids.add(item.id);
      }
      for(const id of ids) {
        if(!discounts.has(id)) discounts.set(id,[]);
        discounts.get(id).push(rule);
      }
    }
    return {specials,discounts};
  }
  function priceFor(item,discounts) {
    const rules=discounts.get(item.id);
    if(!rules||item.is_sold_out) return item;
    function sale(v,index) {
      const cents=Math.round(Number(v.price)*100);
      let best=cents,winner;
      for(const rule of rules) {
        if(rule.size==='first'&&index!==0) continue;
        if(rule.size==='single'&&item.variants?.length) continue;
        if(rule.size?.startsWith('label:') && rule.size.slice(6)!==MenuContent.label(v.label,'en')) continue;
        const amount=Math.round(Number(rule.amount)*100);
        const price=rule.mode==='fixed'?amount:rule.mode==='off'?cents-amount:
          rule.percent>0&&rule.percent<100?Math.max(1,Math.round(cents*(100-rule.percent)/100)):NaN;
        if(price>0 && (price<best || (price===best && winner && !isGroup(winner,item) && isGroup(rule,item)))) {
          best=price;
          winner=rule;
        }
      }
      return best<cents?{...v,regularPrice:v.price,price:best/100,dealId:winner.id}:v;
    }
    if(!item.variants?.length) return sale(item,0);
    const variants=item.variants.map(sale);
    return {...item,variants,price:variants[0].price,regularPrice:variants[0].regularPrice};
  }
  const discounted=item=>(item.variants?.length?item.variants:[item]).some(v=>v.regularPrice);
  const sections={
    happy:'Happy Hour',specials:"Today's specials",events:'Upcoming',highlights:'Chef highlights',
    combos:'Combos & offers',cocktails:'Cocktail quiz',pairing:'Pairing quiz',
    experiences:'Experiences heading',coffee:'Coffee story',hookah:'Hookah',photos:'Polaroid',
    info:'Saloon Vibe heading',sunset:'Sunset timer',spotify:'Spotify'
  };
  function order(settings) {
    return [...new Set([...(settings.discoverOrder||[]),...Object.keys(sections)])]
      .filter(key=>Object.hasOwn(sections,key));
  }
  function profileType(item,category) {
    return item?.profile?.type??({d1:'cocktail',d2:'wine'}[category?.slug]||'plain');
  }
  return {features,active,schedule,priceFor,matches,discounted,sections,order,introduction,profileType};
})();
