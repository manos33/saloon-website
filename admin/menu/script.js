const isMenuPreview = window.parent!==window && new URLSearchParams(location.search).has('preview');
function preferences(storage) {
  if (!isMenuPreview) return storage;
  const values=new Map();
  return {getItem:key=>values.get(key) ?? null,setItem:(key,value)=>values.set(key,value)};
}
const menuStorage=preferences(localStorage);
const tourStorage=preferences(sessionStorage);
function detectAndApplyTheme() {
  var savedTheme = menuStorage.getItem('saloon_theme');
  var themeToggle = document.getElementById('theme-toggle');
  var icon = themeToggle ? themeToggle.querySelector('i') : null;

  if (savedTheme === 'dark') {
    document.body.classList.add('theme-dark');
    if (icon) icon.className = 'fa-solid fa-sun';
    return;
  } else if (savedTheme === 'light') {
    document.body.classList.remove('theme-dark');
    if (icon) icon.className = 'fa-solid fa-moon';
    return;
  }

  // Auto-dark detection: render a white box off-screen and see if browser inverts it
  var testDiv = document.createElement('div');
  testDiv.style.position = 'absolute';
  testDiv.style.left = '-9999px';
  testDiv.style.width = '1px';
  testDiv.style.height = '1px';
  testDiv.style.backgroundColor = '#ffffff';
  document.body.appendChild(testDiv);

  var computedBg = window.getComputedStyle(testDiv).backgroundColor;
  document.body.removeChild(testDiv);

  var isForced = computedBg !== 'rgb(255, 255, 255)' &&
    computedBg !== '#ffffff' &&
    computedBg !== 'white' &&
    computedBg !== 'rgba(0, 0, 0, 0)' &&
    computedBg !== 'transparent';

  if (isForced) {
    document.body.classList.add('theme-dark');
    if (icon) icon.className = 'fa-solid fa-sun';
  } else {
    document.body.classList.remove('theme-dark');
    if (icon) icon.className = 'fa-solid fa-moon';
  }
}

function updateBrowserColor() {
  const color=getComputedStyle(document.body).getPropertyValue('--cream').trim();
  if (color) document.querySelector('meta[name="theme-color"]').content=color;
}

function toggleTheme() {
  vibrate();
  var body = document.body;
  var isDark = body.classList.toggle('theme-dark');
  menuStorage.setItem('saloon_theme', isDark ? 'dark' : 'light');
  updateBrowserColor();

  var icon = document.querySelector('#theme-toggle i');
  if (icon) {
    icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
  }
}

// Run immediately since script is at the bottom of the body
detectAndApplyTheme();

function vibrate() {
  if (navigator.vibrate) navigator.vibrate(15);
}

// Read the actual buttons so saved tabs, swipe and direct links always agree.
function menuTabs(mode) {
  return [...document.querySelectorAll('.nav-btn-'+mode)].filter(b=>b.style.display!=='none');
}
function tabId(btn) {
  return btn?.dataset.tab || btn?.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
}
function findTab(mode,id) {
  return menuTabs(mode).find(btn=>tabId(btn)===id);
}
function visitMenu(id, preferredMode) {
  const mode = menuStorage.getItem('saloon_mode') || 'food';
  const node = document.getElementById(id);
  const section = node?.closest('.sec');
  const destination = section?.parentElement.id==='drinks-sections'?'drinks':'food';
  const targetMode = id==='s0' ? mode : section ? destination : preferredMode || mode;
  const btn = findTab(targetMode,section?.id || id);
  const modeBtn = document.querySelector('[data-mode='+targetMode+']');
  if (!btn || modeBtn.classList.contains('cms-hidden')) return false;
  if (targetMode!==mode) switchMode(targetMode,modeBtn);
  else clearSearch(false);
  showCategory(tabId(btn),btn,targetMode);
  if (node && node!==section) jumpToSectionPill(id, [...section.querySelectorAll('.food-jump-pill')].find(p=>p.dataset.cat===id));
  else window.scrollTo({top:0,behavior:'smooth'});
  return true;
}
function navigateToOffers(e) {
  if (!e.target.closest('.announce-dismiss')) visitMenu(window.menuSettings?.announce_target || 's0');
}
function customCopy(key,fallback) {
  return MenuContent.label(window.menuTexts?.[key],document.body.dataset.lang) || fallback;
}
function syncDensity() {
  const compact=menuStorage.getItem('saloon_density')==='compact';
  document.body.classList.toggle('compact-menu',compact);
  const toggle=document.getElementById('densityToggle');
  toggle.setAttribute('aria-pressed',String(compact));
  toggle.querySelector('i').className=compact?'fa-solid fa-table-cells-large':'fa-solid fa-list';
  const text=key=>customCopy(key,MenuContent.label(MenuContent.strings[key],document.body.dataset.lang));
  toggle.querySelector('span').textContent=text(compact?'standard_view':'compact_view');
  const guide=document.querySelector('.guide-choice');
  guide.textContent=text('menu_guide');
  guide.hidden=window.presentation?.tour===false || window.menuSettings?.show_food_section===false || window.menuSettings?.show_drinks_section===false;
}
function toggleDensity() {
  menuStorage.setItem('saloon_density',document.body.classList.contains('compact-menu')?'standard':'compact');
  syncDensity();
}
document.addEventListener('click',event=>{
  const button=event.target.closest('.density-expand');
  if(!button) return;
  const open=button.closest('[data-product]').classList.toggle('expanded-product');
  button.setAttribute('aria-expanded',String(open));
});
function availableResult(item) {
  return !window.unavailableResults?.has(item.copyKey);
}

function quizText(key,fallback) {
  const node = document.createElement('span');
  node.textContent = customCopy(key,fallback);
  return node.innerHTML;
}

function showCategory(id, btn, mode, direction = 'none') {
  vibrate();
  if (btn?.matches(':focus') || direction==='swipe-done') GuestMenu.count('category',id,true);
  var modeClass = mode === 'food' ? '.nav-btn-food' : '.nav-btn-drinks';
  var container = mode === 'food' ? document.getElementById('food-sections') : document.getElementById('drinks-sections');

  if (container) container.classList.add('sec-wrapper');

  var currentActive = container.querySelector('.sec.active');
  var target = document.getElementById(id);

  if (!btn || !target || !container.contains(target)) return;
  if (currentActive && currentActive.id === id && direction === 'none') {
    currentActive.style.display = 'block';
  } else if ((direction === 'next' || direction === 'prev') && currentActive && currentActive.id !== id) {
    currentActive.classList.remove('slide-out-left', 'slide-out-right', 'slide-in-left', 'slide-in-right');
    if (target) target.classList.remove('slide-out-left', 'slide-out-right', 'slide-in-left', 'slide-in-right');

    void currentActive.offsetWidth;
    if (target) void target.offsetWidth;

    if (direction === 'next') {
      currentActive.classList.add('slide-out-left');
      if (target) target.classList.add('slide-in-right');
    } else if (direction === 'prev') {
      currentActive.classList.add('slide-out-right');
      if (target) target.classList.add('slide-in-left');
    }

    var oldActive = currentActive;
    setTimeout(function () {
      oldActive.classList.remove('active', 'slide-out-left', 'slide-out-right');
      oldActive.style.display = 'none';
    }, 300);

    if (target) {
      target.style.display = 'block';
      target.classList.add('active');
      setTimeout(() => target.classList.remove('slide-in-left', 'slide-in-right'), 350);
    }
  } else {
    var secs = container.querySelectorAll('.sec');
    secs.forEach(function (s) {
      s.style.display = 'none';
      s.style.animation = '';
      s.classList.remove('active', 'slide-out-left', 'slide-out-right', 'slide-in-left', 'slide-in-right');
    });
    if (target) {
      target.style.display = 'block';
      target.classList.add('active');
      if (direction === 'swipe-done') {
        target.style.animation = 'none';
      } else if (direction === 'none') {
        // Allow stagger animation if directly tapped from top nav
        target.classList.remove('no-stagger');
      }
    }
  }

  const selectedMode=id==='s0'?'discover':mode;
  document.body.classList.toggle('view-discover',id==='s0');
  for(const button of document.querySelectorAll('.mode-btn')) {
    const active=button.dataset.mode===selectedMode;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  var btns = document.querySelectorAll(modeClass);
  btns.forEach(function (b) { b.classList.remove('active'); });
  btn.classList.add('active');

  var foodLegend = document.getElementById('food-legend');
  if (foodLegend) {
    foodLegend.style.display = (mode === 'food' && id !== 's0' && window.presentation?.legend!==false) ? 'flex' : 'none';
  }
  if (typeof updateFoodStickyOffset === 'function') {
    updateFoodStickyOffset();
  }

  // Removed window.scrollTo to preserve vertical scroll position per user request
  window.refreshHeader?.(mode);
  if (window.initialMenu) window.initialMenu = null;
  menuStorage.setItem('saloon_category', id);
  menuStorage.setItem('saloon_mode', mode);
  GuestMenu.syncFilters();
}

document.querySelector('.mode-toggle').addEventListener('click',event=>{
  const button=event.target.closest('button[data-mode]');
  if (!button) return;
  if (button.dataset.mode==='discover') visitMenu('s0');
  else switchMode(button.dataset.mode,button);
});

function sectionTab(mode) {
  const tabs=menuTabs(mode).filter(b=>tabId(b)!=='s0');
  return tabs.find(b=>b.classList.contains('active'))||tabs[0]||findTab(mode,'s0');
}

function switchMode(mode, btn) {
  vibrate();
  clearSearch(false);

  var modeBtns = document.querySelectorAll('.mode-btn');
  modeBtns.forEach(function (b) { b.classList.remove('active'); });
  btn.classList.add('active');

  var navFood = document.getElementById('nav-food');
  var navDrinks = document.getElementById('nav-drinks');
  var secFood = document.getElementById('food-sections');
  var secDrinks = document.getElementById('drinks-sections');
  var foodLegend = document.getElementById('food-legend');

  if (mode === 'drinks') {
    navFood.classList.add('hidden');
    secFood.style.display = 'none';
    navDrinks.classList.remove('hidden');
    secDrinks.style.display = 'block';

    var s0 = document.getElementById('s0');
    if (s0) secDrinks.insertBefore(s0, secDrinks.firstChild);

    if (foodLegend) foodLegend.style.display = 'none';

    const activeDrink=sectionTab('drinks');
    showCategory(tabId(activeDrink),activeDrink,'drinks');
  } else {
    navDrinks.classList.add('hidden');
    secDrinks.style.display = 'none';
    navFood.classList.remove('hidden');
    secFood.style.display = 'block';

    var s0 = document.getElementById('s0');
    if (s0) secFood.insertBefore(s0, secFood.firstChild);

    var activeFood = sectionTab('food');
    showCategory(tabId(activeFood) || 's0',activeFood || findTab('food','s0'),'food');
  }
}

function updateSearchPlaceholder(lang) {
  var placeholders = {
    el: 'Αναζήτηση μενού...',
    de: 'Menü durchsuchen...',
    fr: 'Rechercher...',
    it: 'Cerca...',
    en: 'Search menu...'
  };
  var text = customCopy('search_placeholder',placeholders[lang] || placeholders.en);
  var searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.placeholder = text;
    searchInput.setAttribute('aria-label', text);
  }
}

const languagePicker=document.getElementById('languagePicker');
document.addEventListener('click',event=>{
  if(!languagePicker.contains(event.target)) languagePicker.open=false;
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&languagePicker.open) {
    languagePicker.open=false;
    languagePicker.querySelector('summary').focus();
  }
});
function changeLanguage(newLang) {
  if(languagePicker.open) {
    languagePicker.open=false;
    languagePicker.querySelector('summary').focus();
  }
  vibrate();
  document.documentElement.lang = newLang;
  document.body.setAttribute('data-lang', newLang);
  updateSearchPlaceholder(newLang);
  window.refreshHeader?.(menuStorage.getItem('saloon_mode') || 'food');
  if (document.getElementById('searchInput').value) handleSearch();
  menuStorage.setItem('preferred_lang', newLang);
  GuestMenu.syncFilters();
  GuestMenu.count('language',newLang,true);
}

// Helper for accent/diacritic-insensitive matching (Greek & Latin accents normalization)
function normalizeStr(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Advanced Search Logic
function handleSearch() {
  var inputSearch = document.getElementById('searchInput');
  if (!inputSearch) return;
  var rawInput = inputSearch.value.trim();
  var input = normalizeStr(rawInput);
  var clearBtn = document.getElementById('searchClear');
  var currentMode = menuStorage.getItem('saloon_mode') || 'food';
  var container = currentMode === 'food' ? document.getElementById('food-sections') : document.getElementById('drinks-sections');
  var resContainer = document.getElementById('search-results-container');
  var navWrap = currentMode === 'food' ? document.getElementById('nav-food') : document.getElementById('nav-drinks');
  var currentLang = document.body.getAttribute('data-lang') || 'el';

  if (input.length > 0) {
    clearBtn.style.display = 'block';
    if (navWrap) navWrap.style.display = 'none';

    container.style.display = 'none';
    resContainer.style.display = 'block';
    resContainer.innerHTML = '';

    var elements = container.querySelectorAll('.item, .pinsa-item, .main-course-item, .burger-item, .ice-card, .platter-card, .sig-card, .promo-card, .happy-hour-card, .info-card');
    var matches = 0;

    elements.forEach(function (el) {
      var parentSec = el.closest('.sec');
      if (parentSec && parentSec.hasAttribute('data-hidden')) return;
      var textContent = el.textContent || el.innerText;
      if (el.hasAttribute('data-product')) textContent=Array.from(el.querySelectorAll('.item-title,.sig-card-name,.taste-tag,.product-profile,.item-desc,.item-price,.cms-item-extras,.allergen-line')).map(n=>n.textContent).join(' ');
      var catLabel = '';
      var fullCatText = '';
      var labels = parentSec.querySelectorAll('.cat-label, .sec-title, .spirit-acc-title');
      var bestLabel = parentSec.querySelector('.sec-title');
      for (var i = 0; i < labels.length; i++) {
        if (labels[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) {
          bestLabel = labels[i];
        }
      }

      if (bestLabel) {
        fullCatText = bestLabel.textContent;
        // Prefer displaying only the current language version
        var langNode = bestLabel.querySelector('[lang-' + currentLang + ']');
        if (langNode) {
          catLabel = langNode.textContent.trim();
        } else {
          catLabel = bestLabel.textContent.replace(/V =.*?$/, '').trim();
        }
      }

      // Enhanced keywords detection (e.g. Vegetarian)
      var isVegQuery = (input === 'veg' || input === 'vegetarian' || input === 'vegeterian' || input === 'χορτοφαγικο');
      var isVegItem = el.querySelector('.vbadge') !== null;

      var normText = normalizeStr(textContent);
      var normCatText = normalizeStr(fullCatText);

      // Match against item text OR category text OR vegetarian keyword
      if (normText.includes(input) || normCatText.includes(input) || (isVegQuery && isVegItem)) {
        matches++;

        var clone = el.cloneNode(true);

        // Highlight text nodes inside item
        var searchTargets = clone.querySelectorAll('.item-title, .item-desc, .ice-title, .ice-flavors, .ice-p, .platter-title, .platter-p, [lang-el], [lang-en]');
        if (searchTargets.length > 0) {
          searchTargets.forEach(t => highlightNode(t, input));
        } else {
          // Fallback
          highlightNode(clone, input);
        }

        var catDiv = document.createElement('div');
        catDiv.style.fontSize = '12.5px';
        catDiv.style.color = 'var(--sub)';
        catDiv.style.fontWeight = '600';
        catDiv.style.textTransform = 'uppercase';
        catDiv.style.marginTop = '4px';
        catDiv.style.letterSpacing = '1.5px';
        catDiv.innerText = "— " + catLabel + " —";

        // Also highlight category directly!
        if (normalizeStr(catLabel).includes(input)) {
          highlightNode(catDiv, input);
        }

        // Insert label dynamically based on card type
        if (clone.classList.contains('item') || clone.classList.contains('sig-card')) {
          var header = clone.querySelector('.item-header') || clone.querySelector('.sig-card-name');
          if (header) {
            if (clone.classList.contains('sig-card')) {
              header.parentNode.insertBefore(catDiv, header);
            } else {
              header.parentNode.insertBefore(catDiv, header.nextSibling);
            }
          } else {
            clone.insertBefore(catDiv, clone.firstChild);
          }
        } else {
          clone.insertBefore(catDiv, clone.firstChild);
        }

        clone.style.display = 'block';
        clone.style.opacity = '1';
        clone.style.transform = 'translateY(0)';
        clone.style.animation = 'none';

        resContainer.appendChild(clone);
      }
    });

    GuestMenu.search(input,matches);
    GuestMenu.observeProducts();
    if (matches === 0) {
      var noResText = '';
      if (currentLang === 'el') {
        var menuName = currentMode === 'food' ? 'Μενού Φαγητού' : 'Μενού Ποτών';
        noResText = 'Δεν βρέθηκε "' + rawInput + '" στο ' + menuName;
      } else if (currentLang === 'de') {
        var menuName = currentMode === 'food' ? 'Speisekarte' : 'Getränkekarte';
        noResText = 'Kein "' + rawInput + '" in der ' + menuName + ' gefunden';
      } else if (currentLang === 'fr') {
        var menuName = currentMode === 'food' ? 'Menu Cuisine' : 'Carte des Boissons';
        noResText = 'Aucun résultat pour "' + rawInput + '" dans le ' + menuName;
      } else if (currentLang === 'it') {
        var menuName = currentMode === 'food' ? 'Menu Cucina' : 'Carta delle Bevande';
        noResText = 'Nessun risultato per "' + rawInput + '" nel ' + menuName;
      } else {
        var menuName = currentMode === 'food' ? 'Food Menu' : 'Drinks Menu';
        noResText = 'No "' + rawInput + '" was found in the ' + menuName;
      }

      const empty = document.createElement('div');
      empty.style.cssText = 'text-align:center;padding:40px 20px;color:var(--muted);font-style:italic';
      empty.textContent = window.menuTexts?.empty_search ? customCopy('empty_search','').replaceAll('{query}',()=>rawInput) : noResText;
      resContainer.replaceChildren(empty);
    }

  } else {
    clearSearch(true);
  }
}

function highlightNode(node, query) {
  if (node.nodeType === 3) {
    var val = node.nodeValue;
    if (!val.trim()) return;
    var normVal = normalizeStr(val);
    var normQuery = normalizeStr(query);
    var index = normVal.indexOf(normQuery);
    if (index >= 0 && normQuery.length > 0) {
      var span = document.createElement('span');
      var before = val.substring(0, index);
      var match = val.substring(index, index + normQuery.length);
      var after = val.substring(index + normQuery.length);

      span.appendChild(document.createTextNode(before));
      var mark = document.createElement('mark');
      mark.className = 'highlight';
      mark.appendChild(document.createTextNode(match));
      span.appendChild(mark);

      var afterNode = document.createTextNode(after);
      span.appendChild(afterNode);

      node.parentNode.replaceChild(span, node);
      highlightNode(afterNode, query);
    }
  } else if (node.nodeType === 1 && node.childNodes && !/(script|style|mark)/i.test(node.tagName)) {
    // Must convert to array because we might be adding spanning nodes
    var children = Array.from(node.childNodes);
    for (var i = 0; i < children.length; i++) {
      highlightNode(children[i], query);
    }
  }
}

function clearSearch(restoreCategory = true) {
  GuestMenu.search('',0);
  var clearBtn = document.getElementById('searchClear');
  var inputEl = document.getElementById('searchInput');
  if (inputEl) inputEl.value = '';
  if (clearBtn) clearBtn.style.display = 'none';

  var resContainer = document.getElementById('search-results-container');
  if (resContainer) {
    resContainer.style.display = 'none';
    resContainer.innerHTML = '';
  }

  var currentMode = menuStorage.getItem('saloon_mode') || 'food';
  var container = currentMode === 'food' ? document.getElementById('food-sections') : document.getElementById('drinks-sections');
  if (!container) return;

  var navWrap = currentMode === 'food' ? document.getElementById('nav-food') : document.getElementById('nav-drinks');
  if (navWrap) navWrap.style.display = '';

  container.style.display = 'block';

  if (restoreCategory) {
    var savedCat = menuStorage.getItem('saloon_category') || 's0';
    var btnClass = currentMode === 'food' ? '.nav-btn-food' : '.nav-btn-drinks';
    var catBtn = findTab(currentMode,savedCat);
    if (catBtn) {
      showCategory(savedCat, catBtn, currentMode);
    }
  }
}

function initSplash() {
  var splash = document.getElementById('splash-screen');
  if (!splash) {
    if (typeof checkAndRunTour === 'function') checkAndRunTour();
    return;
  }
  if (tourStorage.getItem('saloon_splash_seen')) {
    splash.style.display = 'none';
    if (typeof checkAndRunTour === 'function') checkAndRunTour();
  } else {
    // Wait for fonts to be ready before showing splash content to avoid partial rendering
    var showContent = function () {
      var content = splash.querySelector('.splash-content');
      if (content) content.classList.add('ready');
    };

    if (document.fonts) {
      document.fonts.ready.then(showContent).catch(showContent);
      // Safety backup timeout
      setTimeout(showContent, 850);
    } else {
      showContent();
    }

    setTimeout(function () {
      splash.style.opacity = '0';
      setTimeout(() => {
        splash.style.display = 'none';
        tourStorage.setItem('saloon_splash_seen', 'true');
        if (typeof checkAndRunTour === 'function') checkAndRunTour();
      }, 320);
    }, 950);
  }
}


var touchStartX = 0;
var touchStartY = 0;
var touchCurrentX = 0;
var swipeActiveSec = null;
var swipePrevSec = null;
var swipeNextSec = null;
var isHorizontalSwipe = false;
var isSwipeLocked = false;
var swipeCategories = [];
var swipeCurrentIdx = -1;
var swipeNavWrap = null;
var swipeCurrentBtnTarget = 0;
var swipeNextBtnTarget = 0;
var swipePrevBtnTarget = 0;

function cleanUpSwipeStyles(tA, tP, tN) {
  if (tA) { tA.style.transform = ''; tA.style.transition = ''; tA.style.animation = 'none'; }
  if (tP) { tP.style.transform = ''; tP.style.transition = ''; tP.style.position = ''; tP.style.top = ''; tP.style.width = ''; tP.style.display = ''; tP.style.animation = 'none'; }
  if (tN) { tN.style.transform = ''; tN.style.transition = ''; tN.style.position = ''; tN.style.top = ''; tN.style.width = ''; tN.style.display = ''; tN.style.animation = 'none'; }
}

function resetSwipeGlobals() {
  swipeActiveSec = null;
  swipePrevSec = null;
  swipeNextSec = null;
  isHorizontalSwipe = false;
  swipeNavWrap = null;
}

document.addEventListener('touchstart', function (e) {
  if (isSwipeLocked || e.target.closest('.specials-grid,.food-jump-bar')) return;
  // Only allow swipe if the interaction starts inside the menu content areas
  if (!e.target.closest('#food-sections') && !e.target.closest('#drinks-sections')) return;

  // Specific exclusions (like modals) just in case they overlap
  if (e.target.closest('.chef-modal-content') || e.target.closest('.vescovi-modal-content')) return;
  var inputSearch = document.getElementById('searchInput');
  if (inputSearch && inputSearch.value.length > 0) return;

  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  touchCurrentX = 0;
  isHorizontalSwipe = false;

  var currentMode = menuStorage.getItem('saloon_mode') || 'food';
  swipeCategories = menuTabs(currentMode).map(tabId);
  var currentCat = menuStorage.getItem('saloon_category') || swipeCategories[0];
  swipeCurrentIdx = swipeCategories.indexOf(currentCat);
  swipeActiveSec = document.getElementById(currentCat);

  var prevCat = swipeCurrentIdx > 0 ? swipeCategories[swipeCurrentIdx - 1] : null;
  var nextCat = swipeCurrentIdx < swipeCategories.length - 1 ? swipeCategories[swipeCurrentIdx + 1] : null;

  swipePrevSec = prevCat ? document.getElementById(prevCat) : null;
  swipeNextSec = nextCat ? document.getElementById(nextCat) : null;

  swipeNavWrap = document.getElementById(currentMode === 'food' ? 'nav-food' : 'nav-drinks');
  if (swipeNavWrap) {
    var sBtnClass = currentMode === 'food' ? '.nav-btn-food' : '.nav-btn-drinks';
    var cBtn = findTab(currentMode,currentCat);
    var pBtn = findTab(currentMode,prevCat);
    var nBtn = findTab(currentMode,nextCat);

    var w2 = window.innerWidth / 2;
    if (cBtn) swipeCurrentBtnTarget = cBtn.offsetLeft - w2 + (cBtn.offsetWidth / 2);
    swipePrevBtnTarget = pBtn ? pBtn.offsetLeft - w2 + (pBtn.offsetWidth / 2) : swipeCurrentBtnTarget;
    swipeNextBtnTarget = nBtn ? nBtn.offsetLeft - w2 + (nBtn.offsetWidth / 2) : swipeCurrentBtnTarget;
  }

  if (swipeActiveSec) {
    swipeActiveSec.style.transition = 'none';
    swipeActiveSec.style.animation = 'none';
  }
  if (swipePrevSec) {
    swipePrevSec.style.display = 'block';
    swipePrevSec.style.position = 'absolute';
    swipePrevSec.style.top = '0';
    swipePrevSec.style.width = '100%';
    swipePrevSec.style.transition = 'none';
    swipePrevSec.style.animation = 'none';
    swipePrevSec.style.transform = 'translateX(-100%)';
  }
  if (swipeNextSec) {
    swipeNextSec.style.display = 'block';
    swipeNextSec.style.position = 'absolute';
    swipeNextSec.style.top = '0';
    swipeNextSec.style.width = '100%';
    swipeNextSec.style.transition = 'none';
    swipeNextSec.style.animation = 'none';
    swipeNextSec.style.transform = 'translateX(100%)';
  }
}, { passive: true });

document.addEventListener('touchmove', function (e) {
  if (!swipeActiveSec) return;

  var x = e.touches[0].clientX;
  var y = e.touches[0].clientY;
  var dx = x - touchStartX;
  var dy = y - touchStartY;

  if (!isHorizontalSwipe) {
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
      isHorizontalSwipe = true;
    } else if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
      cleanUpSwipeStyles(swipeActiveSec, swipePrevSec, swipeNextSec);
      resetSwipeGlobals();
      return;
    }
  }

  if (isHorizontalSwipe) {
    if (e.cancelable) e.preventDefault();

    touchCurrentX = dx;
    var w = window.innerWidth;

    // Rubber-band effect at limits
    if ((swipeCurrentIdx === 0 && dx > 0) || (swipeCurrentIdx === swipeCategories.length - 1 && dx < 0)) {
      dx = dx * 0.3;
    }

    swipeActiveSec.style.transform = 'translateX(' + dx + 'px)';
    if (swipePrevSec) swipePrevSec.style.transform = 'translateX(' + (dx - w) + 'px)';
    if (swipeNextSec) swipeNextSec.style.transform = 'translateX(' + (dx + w) + 'px)';

    if (swipeNavWrap) {
      var percentage = Math.abs(dx) / w;
      if (percentage > 1) percentage = 1;
      var scrollTrg = swipeCurrentBtnTarget;
      if (dx < 0 && swipeNextSec) {
        scrollTrg = swipeCurrentBtnTarget + percentage * (swipeNextBtnTarget - swipeCurrentBtnTarget);
      } else if (dx > 0 && swipePrevSec) {
        scrollTrg = swipeCurrentBtnTarget + percentage * (swipePrevBtnTarget - swipeCurrentBtnTarget);
      }
      swipeNavWrap.scrollLeft = scrollTrg;
    }
  }
}, { passive: false });

document.addEventListener('touchend', function (e) {
  if (!swipeActiveSec || !isHorizontalSwipe) {
    cleanUpSwipeStyles(swipeActiveSec, swipePrevSec, swipeNextSec);
    resetSwipeGlobals();
    return;
  }

  isSwipeLocked = true;

  var dx = touchCurrentX;
  var absDx = Math.abs(dx);
  var currentMode = menuStorage.getItem('saloon_mode') || 'food';
  var threshold = Math.min(window.innerWidth * 0.25, 90);

  var transitionStr = 'transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)';
  swipeActiveSec.style.transition = transitionStr;
  if (swipePrevSec) swipePrevSec.style.transition = transitionStr;
  if (swipeNextSec) swipeNextSec.style.transition = transitionStr;

  if (absDx > threshold) {
    var isNext = dx < 0;
    var nextIdx = swipeCurrentIdx + (isNext ? 1 : -1);

    if (nextIdx >= 0 && nextIdx < swipeCategories.length) {
      var nextCat = swipeCategories[nextIdx];
      var btnClass = currentMode === 'food' ? '.nav-btn-food' : '.nav-btn-drinks';
      var catBtn = findTab(currentMode,nextCat);

      if (catBtn) {
        // Complete the drag animation natively in JS
        swipeActiveSec.style.transform = isNext ? 'translateX(-100%)' : 'translateX(100%)';
        var incomingSec = isNext ? swipeNextSec : swipePrevSec;
        if (incomingSec) incomingSec.style.transform = 'translateX(0)';

        var tA = swipeActiveSec, tP = swipePrevSec, tN = swipeNextSec;
        setTimeout(function () {
          if (tA) tA.style.display = 'none'; // Prevent flicker before stripping inline transform
          cleanUpSwipeStyles(tA, tP, tN);
          showCategory(nextCat, catBtn, currentMode, 'swipe-done');
          catBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          setTimeout(function () { isSwipeLocked = false; }, 50);
        }, 300);

        resetSwipeGlobals();
        return;
      }
    }
  }

  // Snap back (revert)
  swipeActiveSec.style.transform = 'translateX(0)';
  if (swipePrevSec) swipePrevSec.style.transform = 'translateX(-100%)';
  if (swipeNextSec) swipeNextSec.style.transform = 'translateX(100%)';

  if (swipeNavWrap) {
    swipeNavWrap.scrollTo({ left: swipeCurrentBtnTarget, behavior: 'smooth' });
  }

  var tA = swipeActiveSec, tP = swipePrevSec, tN = swipeNextSec;
  setTimeout(function () {
    cleanUpSwipeStyles(tA, tP, tN);
    isSwipeLocked = false;
  }, 300);

  resetSwipeGlobals();
}, { passive: true });

function initWinterSnow() {
  var layer = document.getElementById('winter-snow-layer');
  var btn = document.getElementById('snow-toggle');
  if (!layer) return;

  var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saved = menuStorage.getItem('saloon_snow');
  var isEnabled = saved !== null ? saved === 'on' : !prefersReduced;

  if (!isEnabled) {
    document.body.classList.add('snow-off');
    if (btn) btn.classList.remove('active');
  } else {
    document.body.classList.remove('snow-off');
    if (btn) btn.classList.add('active');
  }

  if (layer.children.length > 0) return;

  var flakeCount = 16;
  for (var i = 0; i < flakeCount; i++) {
    var flake = document.createElement('span');
    var isDot = i % 2 === 1;
    flake.className = isDot ? 'winter-flake flake-dot' : 'winter-flake';

    var leftPct = ((i * 100 / flakeCount) + (Math.sin(i * 3.1) * 3 + 3)).toFixed(1);
    var fallDur = (11 + (i % 5) * 2.1).toFixed(1) + 's';
    var fallDelay = (-((i * 1.9) % 15)).toFixed(1) + 's';
    var swayX = ((i % 2 === 0 ? 1 : -1) * (12 + (i % 4) * 6)) + 'px';
    var opacity = (0.20 + (i % 4) * 0.03).toFixed(2);

    flake.style.left = leftPct + '%';
    flake.style.setProperty('--fall-dur', fallDur);
    flake.style.setProperty('--fall-delay', fallDelay);
    flake.style.setProperty('--sway-x', swayX);
    flake.style.setProperty('--flake-op', opacity);

    if (isDot) {
      var dotSize = (3 + (i % 3) * 1.4).toFixed(1) + 'px';
      flake.style.width = dotSize;
      flake.style.height = dotSize;
    } else {
      flake.textContent = '❄';
      flake.style.fontSize = (9 + (i % 3) * 2) + 'px';
    }

    layer.appendChild(flake);
  }
}

function toggleSnow() {
  vibrate();
  var isOff = document.body.classList.toggle('snow-off');
  var btn = document.getElementById('snow-toggle');
  if (btn) btn.classList.toggle('active', !isOff);
  menuStorage.setItem('saloon_snow', isOff ? 'off' : 'on');
}

let bannerTimer;
function startBannerRotation() {
  clearInterval(bannerTimer);
  var slides = document.querySelectorAll('.announce-slide');
  if (slides.length === 0) return;
  var current = 0;
  bannerTimer = setInterval(function () {
    slides[current].classList.remove('active');
    current = (current + 1) % slides.length;
    slides[current].classList.add('active');
  }, 1000*Math.max(2,Number(window.presentation?.seconds)||4));
}

document.addEventListener('DOMContentLoaded', function () {
  var savedLang = menuStorage.getItem('preferred_lang');
  if (!savedLang) {
    var browserLang = (navigator.language || navigator.userLanguage || 'el').toLowerCase();
    if (browserLang.startsWith('el')) savedLang = 'el';
    else if (browserLang.startsWith('de')) savedLang = 'de';
    else if (browserLang.startsWith('fr')) savedLang = 'fr';
    else if (browserLang.startsWith('it')) savedLang = 'it';
    else savedLang = 'en';
    menuStorage.setItem('preferred_lang', savedLang);
  }

  document.documentElement.lang = savedLang;
  document.body.setAttribute('data-lang', savedLang);
  updateSearchPlaceholder(savedLang);

  initSplash();
  initWinterSnow();
  initFoodJumpBar();
  startBannerRotation();

  // Start winter sunset countdown timer
  updateSunsetTimers();
  setInterval(updateSunsetTimers, 1000);

  var savedMode = menuStorage.getItem('saloon_mode') || 'food';
  var savedCat = menuStorage.getItem('saloon_category') || 's0';
  const initialMenu = {mode:menuStorage.getItem('saloon_mode'),id:savedCat};

  var modeBtns = document.querySelectorAll('.mode-btn');
  modeBtns.forEach(function (b) { b.classList.remove('active'); });
  var modeBtnSelector = savedMode === 'drinks' ? '[data-mode=drinks]' : '[data-mode=food]';
  var activeModeBtn = document.querySelector(modeBtnSelector);
  if (activeModeBtn) activeModeBtn.classList.add('active');

  var navFood = document.getElementById('nav-food');
  var secFood = document.getElementById('food-sections');
  var navDrinks = document.getElementById('nav-drinks');
  var secDrinks = document.getElementById('drinks-sections');
  var s0 = document.getElementById('s0');

  if (savedMode === 'drinks') {
    navFood.classList.add('hidden');
    secFood.style.display = 'none';
    navDrinks.classList.remove('hidden');
    secDrinks.style.display = 'block';
    if (s0) secDrinks.insertBefore(s0, secDrinks.firstChild);
  } else {
    navDrinks.classList.add('hidden');
    secDrinks.style.display = 'none';
    navFood.classList.remove('hidden');
    secFood.style.display = 'block';
    if (s0) secFood.insertBefore(s0, secFood.firstChild);
  }

  var catBtn = findTab(savedMode,savedCat);
  if (catBtn) {
    showCategory(savedCat, catBtn, savedMode);
  }

  window.initialMenu = initialMenu;

  // Back to Top visibility on scroll
  window.addEventListener('scroll', function () {
    var btt = document.getElementById('backToTop');
    if (btt) {
      if (window.scrollY > 500) {
        btt.classList.add('visible');
      } else {
        btt.classList.remove('visible');
      }
    }
  }, { passive: true });
});

/* =========================================
   AMBIENT SOUND TOGGLE
========================================= */
function toggleAmbientSound() {
  const waves = document.getElementById('ambient-waves');
  const music = document.getElementById('ambient-music');
  const btn = document.getElementById('ambient-toggle');

  if (!waves || !music || !btn) return;

  if (waves.paused) {
    // Set relative volumes (Waves slightly louder for immersion)
    waves.volume = 0.6;
    music.volume = 0.4;

    // Play both together
    Promise.all([waves.play(), music.play()]).then(() => {
      btn.classList.add('playing');
    }).catch(err => {
      console.log('Audio playback failed', err);
    });
  } else {
    waves.pause();
    music.pause();
    btn.classList.remove('playing');
  }
}

/* =========================================
   COCKTAIL QUIZ LOGIC
========================================= */

let currentQuizStep = 0;
let quizAnswers = {};
let cocktailTimer;

function openQuizModal() {
  clearTimeout(cocktailTimer);
  GuestMenu.count('quiz','cocktail start');
  currentQuizStep=0;
  quizAnswers={};
  const modal=document.getElementById('quiz-modal');
  modal.classList.add('active');
  document.body.style.overflow='hidden';
  renderQuizStep();
}

function closeQuizModal() {
  clearTimeout(cocktailTimer);
  document.getElementById('quiz-modal').classList.remove('active');
  document.body.style.overflow='';
  document.querySelector('.quiz-trigger-card')?.focus({preventScroll:true});
}

function updateProgressDots() {
  const progress=document.getElementById('quiz-progress');
  progress.hidden=currentQuizStep>=quizQuestions.length;
  progress.replaceChildren(...quizQuestions.map((_,i)=>{
    const step=document.createElement('span');
    step.className=i<=currentQuizStep?'complete':'';
    return step;
  }));
}

function renderQuizStep() {
  updateProgressDots();
  document.querySelector('#quiz-modal .quiz-content').scrollTop=0;
  const container = document.getElementById('quiz-step-container');
  const lang = document.body.getAttribute('data-lang') || 'el';
  container.innerHTML = '';

  if (currentQuizStep < quizQuestions.length) {
    const q = quizQuestions[currentQuizStep];
    const questionText = quizText(q.copyKey,q[lang] || q.en);

    container.innerHTML=`<div class="quiz-step active">
      <h3 class="quiz-question" tabindex="-1">${questionText}</h3>
      <div class="quiz-options"></div></div>`;
    const answers=container.querySelector('.quiz-options');
    for (const opt of q.options) {
      const button=document.createElement('button');
      button.type='button';
      button.className='quiz-option';
      button.dataset.id=opt.id;
      button.innerHTML=quizText(opt.copyKey,opt[lang] || opt.en);
      button.onclick=()=>selectQuizOption(opt.id,button);
      answers.append(button);
    }
    container.querySelector('h3').focus({preventScroll:true});
  } else {
    // Show loading
    let loadingText = 'Ετοιμάζουμε το αποτέλεσμα...';
    if (lang === 'en') loadingText = 'Shaking your cocktail...';
    else if (lang === 'de') loadingText = 'Ihr Cocktail wird geschüttelt...';
    else if (lang === 'fr') loadingText = 'Votre cocktail est en cours de préparation...';
    else if (lang === 'it') loadingText = 'Il tuo cocktail è in preparazione...';

    container.innerHTML = `
      <div class="quiz-loading" style="animation: fadeInStep 0.3s ease forwards;">
        <i class="fa-solid fa-cocktail quiz-loading-icon"></i>
        <div style="font-weight:600; color:var(--dark); margin-top: 15px;">${quizText('cocktail_loading',loadingText )}</div>
      </div>
    `;

    cocktailTimer=setTimeout(showQuizResult, 850);
  }
}

function selectQuizOption(value,el) {
  if (el.disabled) return;
  vibrate();
  for (const button of el.parentElement.children) button.disabled=true;
  el.classList.add('chosen');
  quizAnswers['step'+currentQuizStep]=value;
  cocktailTimer=setTimeout(()=>{
    currentQuizStep++;
    renderQuizStep();
  },200);
}

function showQuizResult() {
  GuestMenu.count('quiz','cocktail finish');
  const lang = document.body.getAttribute('data-lang') || 'el';
  const container = document.getElementById('quiz-step-container');

  const selectedTaste = quizAnswers.step0;
  const selectedStrength = quizAnswers.step1;
  const avoidedSpirit = quizAnswers.step2;

  // Filter out avoided spirit
  let filteredCocktails = cocktailsList.filter(availableResult);
  if (avoidedSpirit && avoidedSpirit !== 'none') {
    filteredCocktails = filteredCocktails.filter(cocktail => !cocktail.spirit.includes(avoidedSpirit));
  }

  // Scoring logic
  filteredCocktails.forEach(cocktail => {
    let score = 0;
    if (cocktail.taste.includes(selectedTaste)) score += 3;
    if (cocktail.strength.includes(selectedStrength)) score += 2;
    cocktail._score = score;
  });

  // Sort by score descending
  filteredCocktails.sort((a, b) => b._score - a._score);

  // Get Top 3
  const topMatches = filteredCocktails.slice(0, 3);

  let headerText = 'Τα Κορυφαία για Εσάς';
  if (lang === 'en') headerText = 'Your Top Matches';
  else if (lang === 'de') headerText = 'Ihre Top-Treffer';
  else if (lang === 'fr') headerText = 'Vos cocktails idéaux';
  else if (lang === 'it') headerText = 'I tuoi cocktail ideali';

  let btnText = 'Επανεκκίνηση';
  if (lang === 'en') btnText = 'Start Over';
  else if (lang === 'de') btnText = 'Neu starten';
  else if (lang === 'fr') btnText = 'Recommencer';
  else if (lang === 'it') btnText = 'Ricomincia';

  let html=`<h3 class="quiz-question" tabindex="-1">${quizText('cocktail_matches',headerText)}</h3>
    <div class="cocktail-matches">`;

  if (!topMatches.length) html += quizText('quiz_empty',MenuContent.strings.quiz_empty.en);
  topMatches.forEach((match, index) => {
    const langSuffix = lang.charAt(0).toUpperCase() + lang.slice(1);
    const tagName = match[`tag${langSuffix}`] || match.tagEl || match.tagEn;
    const ingredients = match[`ingredients${langSuffix}`] || match.ingredientsEl || match.ingredientsEn;

    html+=`<article class="cocktail-match">
      <div class="experience-kicker">${index===0?'<i class="fa-solid fa-star" aria-hidden="true"></i> ':''}${quizText(match.copyKey+'_tag',tagName)}</div>
      <h4>${quizText(match.copyKey+'_name',match.name)}
        <strong>€${quizText(match.copyKey+'_price',match.price)}</strong>
      </h4>
      <p>${quizText(match.copyKey+'_ingredients',ingredients)}</p>
    </article>`;
  });
  html+=`</div><button type="button" class="quiz-restart" onclick="openQuizModal()">
    <i class="fa-solid fa-rotate-left" aria-hidden="true"></i> ${quizText('quiz_restart',btnText)}
  </button>`;
  container.innerHTML=html;
  container.querySelector('h3').focus({preventScroll:true});
}

/* =========================================
   WINTER NAVIGATION & DRINK FINDER (OPTION A & B)
========================================= */
function jumpToFoodCategory(targetId) {
  visitMenu(targetId,'food');
}

function jumpToSectionPill(targetId, pillEl) {
  vibrate();
  updateFoodStickyOffset();
  var pills = document.querySelectorAll('.food-jump-pill');
  pills.forEach(function (p) { p.classList.remove('active'); });
  if (pillEl) {
    pillEl.classList.add('active');
    pillEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
  var target = document.getElementById(targetId);
  if (target) {
    if(target.closest('details'))target.closest('details').open=true;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function updateFoodStickyOffset() {
  var navFood = document.querySelector('.nav-wrap:not(.hidden)');
  if (navFood && navFood.offsetHeight > 0) {
    document.documentElement.style.setProperty('--nav-h', navFood.offsetHeight + 'px');
  }
}

function initFoodJumpBar() {
  updateFoodStickyOffset();
  window.addEventListener('resize', updateFoodStickyOffset);

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      const navFood = document.querySelector('.nav-wrap:not(.hidden)');
      const mode = menuStorage.getItem('saloon_mode') || 'food';
      const jumpBar = document.querySelector('#'+mode+'-sections .sec.active .food-jump-bar');
      if (!jumpBar) return;
      const catIds = Array.from(jumpBar.querySelectorAll('.food-jump-pill'),p=>p.dataset.cat);
      var offset = (navFood ? navFood.offsetHeight : 54) + (jumpBar ? jumpBar.offsetHeight : 52) + 24;

      var activeId = catIds[0];
      for (var i = 0; i < catIds.length; i++) {
        var el = document.getElementById(catIds[i]);
        if (el) {
          var top = el.getBoundingClientRect().top;
          if (top <= offset) {
            activeId = catIds[i];
          }
        }
      }

      var pills = jumpBar.querySelectorAll('.food-jump-pill');
      pills.forEach(function (p) {
        var isMatch = p.getAttribute('data-cat') === activeId;
        if (isMatch && !p.classList.contains('active')) {
          p.classList.add('active');
          if (jumpBar) {
            var left = p.offsetLeft - (jumpBar.clientWidth / 2) + (p.offsetWidth / 2);
            jumpBar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
          }
        } else if (!isMatch) {
          p.classList.remove('active');
        }
      });
      ticking = false;
    });
  }, { passive: true });
}

function jumpToDrinkCategory(catId) {
  vibrate();
  closeWinterQuiz();
  if (!visitMenu(catId,'drinks')) visitMenu('s0');
}

let currentWinterStep = 0;
let winterQuizAnswers = {};

function openWinterQuiz() {
  GuestMenu.count('quiz','pairing start');
  vibrate();
  currentWinterStep = 0;
  winterQuizAnswers = {};
  const progressContainer = document.getElementById('winter-quiz-progress');
  if (progressContainer) progressContainer.style.display = 'flex';
  updateWinterProgressDots();
  renderWinterQuizStep();
  document.getElementById('winter-quiz-modal').classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeWinterQuiz() {
  const modal = document.getElementById('winter-quiz-modal');
  if (modal) modal.classList.remove('active');
  document.body.style.overflow = '';
}

function updateWinterProgressDots() {
  for (let i = 0; i < 3; i++) {
    const dot = document.getElementById(`winter-dot-${i}`);
    if (dot) {
      if (i < currentWinterStep) {
        dot.style.background = 'var(--accent)';
        dot.style.opacity = '1';
      } else if (i === currentWinterStep) {
        dot.style.background = 'var(--br)';
        dot.style.opacity = '1';
      } else {
        dot.style.background = 'var(--muted)';
        dot.style.opacity = '0.5';
      }
    }
  }
}

function renderWinterQuizStep() {
  const container = document.getElementById('winter-quiz-step-container');
  const lang = document.body.getAttribute('data-lang') || 'el';
  container.innerHTML = '';

  if (currentWinterStep < winterQuizQuestions.length) {
    const q = winterQuizQuestions[currentWinterStep];
    const questionText = quizText(q.copyKey,q[lang] || q.en);

    let html = `<div class="quiz-step active" style="animation: fadeInStep 0.3s ease forwards;">
                  <div class="quiz-question">${questionText}</div>
                  <div class="quiz-options">`;

    q.options.forEach(opt => {
      const optText = quizText(opt.copyKey,opt[lang] || opt.en);
      html += `<div class="quiz-option" onclick="selectWinterQuizOption('${opt.id}', this)">${optText}</div>`;
    });

    html += `</div></div>`;
    container.innerHTML = html;
  } else {
    const progressContainer = document.getElementById('winter-quiz-progress');
    if (progressContainer) progressContainer.style.display = 'none';

    const loadingMap = {
      el: 'Ετοιμάζουμε την πρότασή μας...',
      en: 'Curating your winter pairing...',
      de: 'Ihre Winter-Empfehlung wird vorbereitet...',
      fr: 'Préparation de votre sélection d\'hiver...',
      it: 'Prepariamo il tuo abbinamento invernale...'
    };

    container.innerHTML = `
      <div class="quiz-loading" style="animation: fadeInStep 0.3s ease forwards;">
        <i class="fa-solid fa-wine-glass quiz-loading-icon"></i>
        <div style="font-weight:600; color:var(--dark); margin-top: 10px;">${quizText('pairing_loading',loadingMap[lang] || loadingMap.el )}</div>
      </div>
    `;
    setTimeout(showWinterQuizResult, 900);
  }
}

function selectWinterQuizOption(value, el) {
  vibrate();
  el.style.background = 'var(--accent)';
  el.style.color = 'var(--cream)';
  el.style.borderColor = 'var(--accent)';
  winterQuizAnswers[`step${currentWinterStep}`] = value;

  setTimeout(() => {
    currentWinterStep++;
    updateWinterProgressDots();
    renderWinterQuizStep();
  }, 180);
}

function showWinterQuizResult() {
  GuestMenu.count('quiz','pairing finish');
  const lang = document.body.getAttribute('data-lang') || 'el';
  const container = document.getElementById('winter-quiz-step-container');
  const suffix = lang.charAt(0).toUpperCase() + lang.slice(1);

  const scored = winterDrinkCatalog.filter(availableResult).map(item => {
    let score = 0;
    if (item.vibe.includes(winterQuizAnswers.step0)) score += 4;
    if (item.profile.includes(winterQuizAnswers.step1)) score += 3;
    if (item.pairing.includes(winterQuizAnswers.step2)) score += 2;
    return Object.assign({}, item, { _score: score });
  }).sort((a, b) => b._score - a._score).slice(0, 3);

  const headerMap = {
    el: 'Οι Κορυφαίες Χειμερινές Επιλογές σας',
    en: 'Your Top Winter Pairings',
    de: 'Ihre besten Winter-Empfehlungen',
    fr: 'Vos Meilleurs Accords d\'Hiver',
    it: 'I Tuoi Migliori Abbinamenti Invernali'
  };
  const viewMenuMap = {
    el: 'Δείτε στον Κατάλογο',
    en: 'View in Menu',
    de: 'Im Menü ansehen',
    fr: 'Voir au Menu',
    it: 'Vedi nel Menu'
  };
  const restartMap = {
    el: 'Νέα Αναζήτηση',
    en: 'Try Again',
    de: 'Neu starten',
    fr: 'Recommencer',
    it: 'Ricomincia'
  };

  let html = `<div style="animation: fadeInStep 0.45s ease forwards;">
    <div style="font-size: 15px; color: var(--muted); margin-bottom: 14px; text-align: center;">
      ${quizText('pairing_matches',headerMap[lang] || headerMap.el )}
    </div>
    <div style="display: flex; flex-direction: column; gap: 12px; max-height: 55vh; overflow-y: auto; padding-right: 2px;">`;

  if (!scored.length) html += quizText('quiz_empty',MenuContent.strings.quiz_empty.en);
  scored.forEach((item, index) => {
    const title = lang === 'el' ? item.name : (item['name' + suffix] || item.nameEn);
    const tag = item['tag' + suffix] || item.tagEl;
    const desc = item['desc' + suffix] || item.descEl;

    html += `
      <div style="border: 1px solid rgba(212, 169, 106, 0.35); border-radius: 14px; padding: 14px; background: rgba(212, 169, 106, 0.06); text-align: left; position: relative;">
        ${index === 0 ? `<div style="position: absolute; top: 10px; right: 10px; background: var(--accent); color: var(--cream); padding: 3px 8px; border-radius: 6px; font-size: 9.5px; font-weight: 700; letter-spacing: 1px;">#1 PICK</div>` : ''}
        <div style="font-size: 10px; font-weight: 700; color: var(--sub); letter-spacing: 1.2px; text-transform: uppercase; margin-bottom: 4px; padding-right: 60px;">${quizText(item.copyKey+'_tag',tag)}</div>
        <div style="font-family: 'Literata', serif; font-size: 17px; font-weight: 700; color: var(--dark); margin-bottom: 5px; display: flex; justify-content: space-between; align-items: baseline; gap: 8px;">
          <span>${quizText(item.copyKey+'_name',title)}</span>
          <span style="font-family: 'Jost', sans-serif; font-size: 15px; color: var(--accent); white-space: nowrap;">€${quizText(item.copyKey+'_price',item.price)}</span>
        </div>
        <div style="font-size: 12.5px; color: var(--muted); line-height: 1.4; margin-bottom: 8px;">${quizText(item.copyKey+'_desc',desc)}</div>
        <button data-target="${window.resultTargets?.[item.copyKey] || item.catId}" onclick="jumpToDrinkCategory(this.dataset.target)" style="background: transparent; border: 1px solid var(--accent); color: var(--accent); border-radius: 999px; padding: 4px 12px; font-size: 11px; font-weight: 700; cursor: pointer; font-family: 'Jost', sans-serif; letter-spacing: 0.6px; text-transform: uppercase;">
          ${quizText('pairing_view',viewMenuMap[lang] || viewMenuMap.el )} <i class="fa-solid fa-arrow-right" style="margin-left: 4px;"></i>
        </button>
      </div>
    `;
  });

  html += `</div>
    <button onclick="openWinterQuiz()" style="display:block; width:100%; margin-top:16px; padding:11px; background: transparent; border: 1.5px solid var(--accent); border-radius: 25px; color:var(--accent); font-weight:600; font-size:14px; cursor:pointer; text-transform: uppercase; letter-spacing: 1px;">
      ${quizText('quiz_restart',restartMap[lang] || restartMap.el )}
    </button>
  </div>`;

  container.innerHTML = html;
}

/* =========================================
   MODALS, SUNSET TIMER & GUIDED TOUR
========================================= */
function resetLangAnimations(container) {
  if (!container) return;
  var els = container.querySelectorAll('[lang-el], [lang-en]');
  els.forEach(function (el) {
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  });
}

function openGreekMapModal() {
  var modal = document.getElementById('greekMapModal');
  if (!modal) return;
  modal.style.display = 'flex';
  void modal.offsetWidth;
  modal.style.opacity = '1';
  document.body.style.overflow = 'hidden';
  resetLangAnimations(modal);
}

function closeGreekMapModal() {
  var modal = document.getElementById('greekMapModal');
  if (!modal) return;
  modal.style.opacity = '0';
  setTimeout(function () {
    modal.style.display = 'none';
    document.body.style.overflow = '';
  }, 300);
}

function openQrModal() {
  var modal = document.getElementById('qrModal');
  if (!modal) return;
  modal.style.display = 'flex';
  void modal.offsetWidth;
  modal.style.opacity = '1';
  document.body.style.overflow = 'hidden';
  resetLangAnimations(modal);
  modal.querySelector('button').focus({preventScroll:true});
}

function closeQrModal() {
  var modal = document.getElementById('qrModal');
  if (!modal) return;
  modal.style.opacity = '0';
  setTimeout(function () {
    if (modal.style.opacity!=='0') return;
    modal.style.display = 'none';
    document.body.style.overflow = '';
    document.querySelector('.share-menu-card')?.focus({preventScroll:true});
  }, 200);
}

function updateSunsetTimers(now=new Date()) {
  const next=MenuContent.nextSunset(now,window.presentation||{});
  const seconds=Math.ceil((next.instant-now.getTime())/1000);
  const countdown=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
    .map(n=>String(n).padStart(2,'0')).join(':');
  document.querySelectorAll('.sunset-card').forEach(card=>{
    const time=card.querySelector('.sunset-time');
    time.textContent=next.time;
    time.dateTime=new Date(next.instant).toISOString();
    const [today,tomorrow]=card.querySelectorAll('.sunset-day');
    today.hidden=next.tomorrow;
    tomorrow.hidden=!next.tomorrow;
    card.querySelector('.sunset-timer').textContent=countdown;
  });
}

let tourStep = 0;
let tourAutoDismissTimer = null;

function checkAndRunTour() {
  if (window.presentation?.welcome!==false && !tourStorage.getItem('saloon_tour_seen_session')) {
    var modal = document.getElementById('welcome-modal');
    if (modal) {
      modal.classList.add('active');
      document.body.style.overflow = 'hidden';
    }
  }
}

function endTour() {
  if (tourAutoDismissTimer) {
    clearTimeout(tourAutoDismissTimer);
    tourAutoDismissTimer = null;
  }
  tourStep = 0;
  var modeToggle = document.querySelector('.mode-toggle-wrap');
  var navFood = document.getElementById('nav-food');
  var navDrinks = document.getElementById('nav-drinks');

  if (modeToggle) modeToggle.classList.remove('tour-highlight');
  if (navFood) navFood.classList.remove('tour-highlight');
  if (navDrinks) navDrinks.classList.remove('tour-highlight');

  var overlay = document.getElementById('tour-overlay');
  var tooltip = document.getElementById('tour-tooltip');

  if (overlay) overlay.classList.remove('active');
  if (tooltip) tooltip.classList.remove('active');

  setTimeout(function () {
    if (overlay) overlay.style.display = 'none';
    if (tooltip) tooltip.style.display = 'none';
    document.body.style.overflow = '';
  }, 300);

  tourStorage.setItem('saloon_tour_seen_session', 'true');
  menuStorage.setItem('saloon_tour_seen', 'true');
}

function startTourFlow(selection,guide=false) {
  if (selection === 'drinks') {
    var drinksBtn = document.querySelector('[data-mode=drinks]');
    if (drinksBtn) switchMode('drinks', drinksBtn);
    const first = menuTabs('drinks')[1];
    if (first) showCategory(tabId(first),first,'drinks');
  } else if (selection === 'food') {
    var foodBtn = document.querySelector('[data-mode=food]');
    if (foodBtn) switchMode('food', foodBtn);
    const first = menuTabs('food')[1];
    if (first) showCategory(tabId(first),first,'food');
  } else if (selection === 'offers') {
    var currentMode = menuStorage.getItem('saloon_mode') || 'food';
    var modeBtn = currentMode === 'food' ? document.querySelector('[data-mode=food]') : document.querySelector('[data-mode=drinks]');
    if (modeBtn) switchMode(currentMode, modeBtn);
    var s0Btn = currentMode === 'food' ? document.querySelector('.nav-btn-food[onclick*="s0"]') : document.querySelector('.nav-btn-drinks[onclick*="s0"]');
    if (s0Btn) showCategory('s0', s0Btn, currentMode);
  }

  var modal = document.getElementById('welcome-modal');
  if (modal) modal.classList.remove('active');

  document.body.style.overflow = '';
  tourStorage.setItem('saloon_tour_seen_session', 'true');
  menuStorage.setItem('saloon_tour_seen', 'true');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  setTimeout(function () {
    if (!guide || window.presentation?.tour===false || window.menuSettings?.show_food_section===false || window.menuSettings?.show_drinks_section===false) return;
    tourStep = 1;
    var overlay = document.getElementById('tour-overlay');
    var tooltip = document.getElementById('tour-tooltip');
    if (!overlay || !tooltip) return;

    overlay.style.display = 'block';
    setTimeout(function () { overlay.classList.add('active'); }, 20);

    var modeToggle = document.querySelector('.mode-toggle-wrap');
    if (modeToggle) modeToggle.classList.add('tour-highlight');

    var badgeEl = document.getElementById('tour-step-badge');
    if (badgeEl) badgeEl.innerText = '1 / 2';

    var textEl = document.getElementById('tour-tooltip-text');
    if (textEl) textEl.textContent=customCopy('tour_modes',MenuContent.label(MenuContent.strings.tour_modes,document.body.dataset.lang));

    tooltip.style.display = 'block';
    positionTooltipForStep(1);
    setTimeout(function () { tooltip.classList.add('active'); }, 30);

    if (tourAutoDismissTimer) clearTimeout(tourAutoDismissTimer);
    tourAutoDismissTimer = setTimeout(function () {
      if (tourStep > 0) endTour();
    }, 12000);
  }, 300);
}

function positionTooltipForStep(step) {
  var tooltip = document.getElementById('tour-tooltip');
  if (!tooltip) return;

  var viewHeight = window.innerHeight;
  var tooltipHeight = tooltip.offsetHeight || 220;

  if (step === 1) {
    var modeToggle = document.querySelector('.mode-toggle-wrap');
    if (modeToggle) {
      var rect = modeToggle.getBoundingClientRect();
      var desiredTop = rect.bottom + 15;
      if (desiredTop + tooltipHeight + 20 <= viewHeight) {
        tooltip.style.top = Math.max(80, desiredTop) + 'px';
        tooltip.style.bottom = 'auto';
      } else {
        tooltip.style.top = 'auto';
        tooltip.style.bottom = '24px';
      }
    } else {
      tooltip.style.top = 'auto';
      tooltip.style.bottom = '24px';
    }
  } else if (step === 2) {
    var currentMode = menuStorage.getItem('saloon_mode') || 'food';
    var navWrap = currentMode === 'food' ? document.getElementById('nav-food') : document.getElementById('nav-drinks');
    if (navWrap) {
      var rect2 = navWrap.getBoundingClientRect();
      var desiredTop2 = rect2.bottom + 15;
      if (desiredTop2 + tooltipHeight + 20 <= viewHeight) {
        tooltip.style.top = Math.max(80, desiredTop2) + 'px';
        tooltip.style.bottom = 'auto';
      } else if (rect2.top - tooltipHeight - 15 >= 10) {
        tooltip.style.top = (rect2.top - tooltipHeight - 15) + 'px';
        tooltip.style.bottom = 'auto';
      } else {
        tooltip.style.top = 'auto';
        tooltip.style.bottom = '24px';
      }
    } else {
      tooltip.style.top = 'auto';
      tooltip.style.bottom = '24px';
    }
  }
}

function nextTourStep() {
  if (tourStep === 1) {
    tourStep = 2;
    var modeToggle = document.querySelector('.mode-toggle-wrap');
    if (modeToggle) modeToggle.classList.remove('tour-highlight');

    const drinks=document.querySelector('[data-mode=drinks]');
    if (!drinks || !sectionTab('drinks')) return endTour();
    switchMode('drinks',drinks);
    window.scrollTo({top:0,behavior:'instant'});
    var navWrap=document.getElementById('nav-drinks');
    if (navWrap) navWrap.classList.add('tour-highlight');

    var badgeEl = document.getElementById('tour-step-badge');
    if (badgeEl) badgeEl.innerText = '2 / 2';

    var textEl = document.getElementById('tour-tooltip-text');
    if (textEl) textEl.textContent=customCopy('tour_tabs',MenuContent.label(MenuContent.strings.tour_tabs,document.body.dataset.lang));

    positionTooltipForStep(2);

    if (tourAutoDismissTimer) clearTimeout(tourAutoDismissTimer);
    tourAutoDismissTimer = setTimeout(function () {
      if (tourStep > 0) endTour();
    }, 12000);
  } else if (tourStep === 2) {
    endTour();
  }
}

window.addEventListener('resize', function () {
  if (tourStep > 0) positionTooltipForStep(tourStep);
}, { passive: true });

window.addEventListener('scroll', function () {
  if (tourStep > 0) positionTooltipForStep(tourStep);
}, { passive: true });

document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  var mapModal = document.getElementById('greekMapModal');
  if (mapModal && mapModal.style.display === 'flex') closeGreekMapModal();
  var qrModal = document.getElementById('qrModal');
  if (qrModal && qrModal.style.display === 'flex') closeQrModal();
  var vescoviModal = document.getElementById('vescovi-modal');
  if (vescoviModal && vescoviModal.classList.contains('active')) {
    vescoviModal.classList.remove('active');
    document.body.style.overflow = '';
  }
  var winterQuiz = document.getElementById('winter-quiz-modal');
  if (winterQuiz && winterQuiz.classList.contains('active')) closeWinterQuiz();
  var cocktailQuiz = document.getElementById('quiz-modal');
  if (cocktailQuiz && cocktailQuiz.classList.contains('active')) closeQuizModal();
  if (tourStep > 0) endTour();
});
