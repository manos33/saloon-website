const quizQuestions = [
  {
    en: "What taste are you in the mood for?",
    el: "Για τι είδους γεύση έχετε όρεξη;",
    de: "Worauf haben Sie Geschmack?",
    fr: "De quelle saveur avez-vous envie ?",
    it: "Che tipo di gusto hai voglia di provare?",
    options: [
      { id: "sweet", en: "Sweet", el: "Γλυκιά", de: "Süß", fr: "Sucré", it: "Dolce" },
      { id: "sour", en: "Sour & citrusy", el: "Ξινή & κιτρώδης", de: "Sauer & zitrisch", fr: "Acide & acidulé", it: "Aspro e agrumato" },
      { id: "bitter", en: "Bitter & dry", el: "Πικρή & ξηρή", de: "Bitter & trocken", fr: "Amer & sec", it: "Amaro e secco" }
    ]
  },
  {
    en: "How strong do you want it?",
    el: "Πόσο δυνατό το θέλετε;",
    de: "Wie stark soll es sein?",
    fr: "Quelle intensité préférez-vous ?",
    it: "Quanto lo desideri forte?",
    options: [
      { id: "light", en: "Light & refreshing", el: "Ελαφρύ & δροσιστικό", de: "Leicht & erfrischend", fr: "Léger & rafraîchissant", it: "Leggero e rinfrescante" },
      { id: "medium", en: "Medium", el: "Μέτριο", de: "Mittel", fr: "Moyen", it: "Medio" },
      { id: "strong", en: "Strong & bold", el: "Δυνατό & έντονο", de: "Stark & charaktervoll", fr: "Fort & corsé", it: "Forte e intenso" }
    ]
  },
  {
    en: "Any spirit you prefer to avoid?",
    el: "Ποιο ποτό προτιμάτε να αποφύγετε;",
    de: "Gibt es eine Spirituose, die Sie vermeiden möchten?",
    fr: "Un alcool que vous préférez éviter ?",
    it: "C'è qualche superalcolico che preferisci evitare?",
    options: [
      { id: "vodka", en: "Vodka", el: "Βότκα", de: "Wodka", fr: "Vodka", it: "Vodka" },
      { id: "rum", en: "Rum", el: "Ρούμι", de: "Rum", fr: "Rhum", it: "Rum" },
      { id: "gin", en: "Gin", el: "Τζιν", de: "Gin", fr: "Gin", it: "Gin" },
      { id: "tequila", en: "Tequila", el: "Τεκίλα", de: "Tequila", fr: "Tequila", it: "Tequila" },
      { id: "none", en: "None", el: "Κανένα", de: "Keine", fr: "Aucun", it: "Nessuno" }
    ]
  }
];

const cocktailsList = [
  { id: 'behind_her_eyes', name: 'Behind Her Eyes', taste: ['sweet'], strength: ['strong', 'medium'], spirit: ['rum'], tagEn: 'Sweet & Tropical', tagEl: 'Γλυκό & Τροπικό', tagDe: 'Süß & Tropisch', tagFr: 'Doux & Tropical', tagIt: 'Dolce e tropicale', price: '12.00', ingredientsEn: 'Black Rum • Lime • Pineapple Juice • Passion Fruit Puree • Orgeat Syrup • Angostura Bitters', ingredientsEl: 'Μαύρο Ρούμι • Λάιμ • Χυμός Ανανά • Πουρές Φρούτων Πάθους • Σιρόπι Πικραμύγδαλο • Angostura Bitters', ingredientsDe: 'Schwarzer Rum • Limette • Ananassaft • Passionsfruchtpüree • Mandelsirup • Angostura Bitter', ingredientsFr: 'Rhum brun • Lime • Jus d\'ananas • Purée de fruits de la passion • Sirop d\'orgeat • Angostura Bitters', ingredientsIt: 'Rum scuro • Lime • Succo d\'ananas • Purea di frutto della passione • Sciroppo d\'orzata • Angostura Bitters' },
  { id: 'truth_or_dare', name: 'Truth or Dare', taste: ['bitter', 'sour', 'both'], strength: ['light', 'medium'], spirit: ['tequila'], tagEn: 'Bittersweet & Citrusy', tagEl: 'Γλυκόπικρο & Κιτρώδες', tagDe: 'Bittersüß & Zitrusartig', tagFr: 'Doux-amer & Acidulé', tagIt: 'Dolceamaro e agrumato', price: '10.00', ingredientsEn: 'Tequila Blanco • Aperol • Agave • Lime • Grapefruit Bitters • Pink Grapefruit Soda', ingredientsEl: 'Τεκίλα Λευκή • Aperol • Αγαύη • Λάιμ • Grapefruit Bitters • Ροζ Σόδα Grapefruit', ingredientsDe: 'Tequila Blanco • Aperol • Agavendicksaft • Limette • Grapefruit Bitter • Pink Grapefruit Soda', ingredientsFr: 'Tequila Blanco • Aperol • Agave • Lime • Bitters de pamplemousse • Soda au pamplemousse rose', ingredientsIt: 'Tequila Blanco • Aperol • Agave • Lime • Grapefruit Bitters • Soda al pompelmo rosa' },
  { id: 'white_ohara', name: "White O'Hara", taste: ['sweet', 'both'], strength: ['light'], spirit: ['gin'], tagEn: 'Floral & Light', tagEl: 'Ανθικό & Ελαφρύ', tagDe: 'Blumig & Leicht', tagFr: 'Floral & Léger', tagIt: 'Floreale e leggero', price: '10.00', ingredientsEn: 'Gin • Lime • Rose • Mandarin • Bergamot Bitters', ingredientsEl: 'Τζιν • Λάιμ • Τριαντάφυλλο • Μανταρίνι • Bitters Περγαμόντο', ingredientsDe: 'Gin • Limette • Rose • Mandarine • Bergamotte Bitter', ingredientsFr: 'Gin • Lime • Rose • Mandarine • Bitters de bergamote', ingredientsIt: 'Gin • Lime • Rosa • Mandarino • Bergamot Bitters' },
  { id: 'netflix_n_chill', name: "Netflix N' Chill", taste: ['sweet'], strength: ['medium', 'strong'], spirit: ['vodka'], tagEn: 'Sweet & Creamy', tagEl: 'Γλυκό & Κρεμώδες', tagDe: 'Süß & Cremig', tagFr: 'Doux & Crémeux', tagIt: 'Dolce e cremoso', price: '11.00', ingredientsEn: 'Vodka • Salted Caramel • Popcorn • Pineapple', ingredientsEl: 'Βότκα • Αλατισμένη Καραμέλα • Ποπκόρν • Ανανάς', ingredientsDe: 'Wodka • Salziges Karamell • Popcorn • Ananas', ingredientsFr: 'Vodka • Caramel salé • Popcorn • Ananas', ingredientsIt: 'Vodka • Caramello salato • Popcorn • Ananas' },
  { id: 'new_zealand', name: 'New Zealand', taste: ['both', 'sour'], strength: ['medium'], spirit: ['gin'], tagEn: 'Fresh & Botanical', tagEl: 'Δροσερό & Βοτανικό', tagDe: 'Frisch & Kräuterig', tagFr: 'Frais & Herbacé', tagIt: 'Fresco e botanico', price: '11.00', ingredientsEn: 'Gin • Kiwi • Cucumber • Lavender • Lime • Egg White • Celery Bitters', ingredientsEl: 'Τζιν • Ακτινίδιο • Αγγούρι • Λεβάντα • Λάιμ • Ασπράδι Αυγού • Bitters Σέλινο', ingredientsDe: 'Gin • Kiwi • Gurke • Lavendel • Limette • Eiweiß • Sellerie Bitter', ingredientsFr: 'Gin • Kiwi • Concombre • Lavande • Lime • Blanc d\'œuf • Bitters de céleri', ingredientsIt: 'Gin • Kiwi • Cetriolo • Lavanda • Lime • Albume • Celery Bitters' },
  { id: 'light_it_up', name: 'Light It Up', taste: ['sweet', 'both'], strength: ['strong'], spirit: ['whiskey'], tagEn: 'Rich & Smoky', tagEl: 'Πλούσιο & Καπνιστό', tagDe: 'Kräftig & Rauchig', tagFr: 'Riche & Fumé', tagIt: 'Ricco e affumicato', price: '11.00', ingredientsEn: 'Bourbon Whiskey • Fresh Peach • Tia Maria • Vanilla Syrup', ingredientsEl: 'Ουίσκι Bourbon • Φρέσκο Ροδάκινο • Tia Maria • Σιρόπι Βανίλια', ingredientsDe: 'Bourbon Whiskey • Frischer Pfirsich • Tia Maria • Vanillesirup', ingredientsFr: 'Bourbon Whiskey • Pêche fraîche • Tia Maria • Sirop de vanille', ingredientsIt: 'Bourbon Whiskey • Pesca fresca • Tia Maria • Sciroppo di vaniglia' },
  { id: 'feels_like_summer', name: 'Feels Like Summer', taste: ['sweet'], strength: ['light', 'medium'], spirit: ['gin'], tagEn: 'Light & Fruity', tagEl: 'Ελαφρύ & Φρουτώδες', tagDe: 'Leicht & Fruchtig', tagFr: 'Léger & Fruité', tagIt: 'Leggero e fruttato', price: '11.00', ingredientsEn: 'Gin • Watermelon • Lime • Agave • Honey', ingredientsEl: 'Τζιν • Καρπούζι • Λάιμ • Αγαύη • Μέλι', ingredientsDe: 'Gin • Wassermelone • Limette • Agavendicksaft • Honig', ingredientsFr: 'Gin • Pastèque • Lime • Agave • Miel', ingredientsIt: 'Gin • Anguria • Lime • Agave • Miele' },
  { id: '50_shades_of_green', name: '50 Shades of Green', taste: ['both', 'bitter'], strength: ['light', 'medium'], spirit: ['any', 'vodka', 'rum', 'gin', 'tequila', 'whiskey'], tagEn: 'Fresh & Balanced', tagEl: 'Δροσερό & Ισορροπημένο', tagDe: 'Frisch & Ausgewogen', tagFr: 'Frais & Équilibré', tagIt: 'Fresco e bilanciato', price: '10.00', ingredientsEn: 'Midori • Aperol • Lime • Sugar • Orange Bitters', ingredientsEl: 'Midori • Aperol • Λάιμ • Ζάχαρη • Bitters Πορτοκάλι', ingredientsDe: 'Midori • Aperol • Limette • Zucker • Orangen Bitter', ingredientsFr: 'Midori • Aperol • Lime • Sucre • Bitters d\'orange', ingredientsIt: 'Midori • Aperol • Lime • Zucchero • Orange Bitters' },
  { id: 'bite_my_cookie', name: 'Bite My Cookie', taste: ['sweet'], strength: ['strong', 'medium'], spirit: ['rum'], tagEn: 'Sweet & Dessert', tagEl: 'Γλυκό & Επιδόρπιο', tagDe: 'Süß & Dessertartig', tagFr: 'Doux & Gourmand', tagIt: 'Dolce e dessert', price: '12.00', ingredientsEn: 'Dark Rum • Tia Maria • Salted Caramel • Choco Cookie • Espresso • Choco Bitters', ingredientsEl: 'Μαύρο Ρούμι • Tia Maria • Αλατισμένη Καραμέλα • Μπισκότο Σοκολάτας • Espresso • Bitters Σοκολάτας', ingredientsDe: 'Dunkler Rum • Tia Maria • Salziges Karamell • Schokokeks • Espresso • Schoko Bitter', ingredientsFr: 'Rhum brun • Tia Maria • Caramel salé • Cookie au chocolat • Espresso • Bitters de chocolat', ingredientsIt: 'Rum scuro • Tia Maria • Caramello salato • Biscotto al cioccolato • Espresso • Choco Bitters' },
  { id: 'teddy_bear', name: 'Teddy Bear', taste: ['sweet'], strength: ['light', 'medium'], spirit: ['vodka'], tagEn: 'Sweet & Velvety', tagEl: 'Γλυκό & Βελούδινο', tagDe: 'Süß & Samtig', tagFr: 'Doux & Velouté', tagIt: 'Dolce e vellutato', price: '11.00', ingredientsEn: 'Vodka • Chambord • Lime • Cranberry • Bubblegum • Egg White', ingredientsEl: 'Βότκα • Chambord • Λάιμ • Cranberry • Τσιχλόφουσκα • Ασπράδι Αυγού', ingredientsDe: 'Wodka • Chambord • Limette • Cranberry • Kaugummi • Eiweiß', ingredientsFr: 'Vodka • Chambord • Lime • Canneberge • Bubblegum • Blanc d\'œuf', ingredientsIt: 'Vodka • Chambord • Lime • Mirtillo rosso • Bubblegum • Albume' },
  { id: 'mastiha_ri', name: 'Mastiha-Ri', taste: ['sweet', 'both'], strength: ['medium'], spirit: ['vodka'], tagEn: 'Aromatic & Fresh', tagEl: 'Αρωματικό & Δροσερό', tagDe: 'Aromatisch & Frisch', tagFr: 'Aromatique & Frais', tagIt: 'Aromatico e fresco', price: '11.00', ingredientsEn: 'Vodka • Masticha • Lime • Coconut • Falernum • Mint', ingredientsEl: 'Βότκα • Μαστίχα • Λάιμ • Καρύδα • Falernum • Δυόσμος', ingredientsDe: 'Wodka • Mastiha • Limette • Kokosnuss • Falernum • Minze', ingredientsFr: 'Vodka • Mastiha • Lime • Noix de coco • Falernum • Menthe', ingredientsIt: 'Vodka • Mastiha • Lime • Cocco • Falernum • Menta' },
  { id: 'spicy_gentleman', name: 'Spicy Gentleman', taste: ['both', 'sour'], strength: ['medium', 'strong'], spirit: ['tequila'], tagEn: 'Spicy & Exotic', tagEl: 'Πικάντικο & Εξωτικό', tagDe: 'Pikant & Exotisch', tagFr: 'Épicé & Exotique', tagIt: 'Speziato ed esotico', price: '11.00', ingredientsEn: 'Tequila Blanco • Lime • Italicus • Pineapple • Passion Fruit • Chili • Tabasco', ingredientsEl: 'Τεκίλα Λευκή • Λάιμ • Italicus • Ανανάς • Φρούτα του Πάθους • Τσίλι • Tabasco', ingredientsDe: 'Tequila Blanco • Limette • Italicus • Ananas • Passionsfrucht • Chili • Tabasco', ingredientsFr: 'Tequila Blanco • Lime • Italicus • Ananas • Fruits de la passion • Piment • Tabasco', ingredientsIt: 'Tequila Blanco • Lime • Italicus • Ananas • Frutto della passione • Peperoncino • Tabasco' }
];

const winterQuizQuestions = [
  {
    el: "Τι διάθεση έχετε σήμερα;",
    en: "What kind of vibe are you in the mood for?",
    de: "Worauf haben Sie heute Lust?",
    fr: "De quoi avez-vous envie aujourd'hui ?",
    it: "Che atmosfera preferisci oggi?",
    options: [
      { id: "wine", el: "Εκλεκτό κρασί για την παρέα", en: "Fine Greek wine", de: "Erlesener griechischer Wein", fr: "Un bon vin grec", it: "Vino greco selezionato" },
      { id: "warm", el: "Ζεστό & βελούδινο ρόφημα καφέ", en: "Warm & cozy coffee", de: "Warmer & gemütlicher Kaffee", fr: "Un café chaud et réconfortant", it: "Un caffè caldo e avvolgente" },
      { id: "sparkling", el: "Αφρώδες ή πιο γλυκό ποτήρι", en: "Sparkling or semi-sweet", de: "Prickelnd oder lieblich", fr: "Pétillant ou doux", it: "Frizzante o amabile" }
    ]
  },
  {
    el: "Τι γευστικό προφίλ προτιμάτε;",
    en: "Which flavor profile sounds best?",
    de: "Welches Geschmacksprofil gefällt Ihnen?",
    fr: "Quel profil de saveur préférez-vous ?",
    it: "Quale profilo di gusto preferisci?",
    options: [
      { id: "rich", el: "Πλούσιο & έντονο", en: "Rich & full-bodied", de: "Kräftig & vollmundig", fr: "Riche & corsé", it: "Ricco e corposo" },
      { id: "crisp", el: "Αρωματικό & ισορροπημένο", en: "Aromatic & balanced", de: "Aromatisch & ausgewogen", fr: "Aromatique & équilibré", it: "Aromatico ed equilibrato" },
      { id: "sweet", el: "Γλυκό & απαλό", en: "Sweet & velvety", de: "Süß & samtig", fr: "Doux & velouté", it: "Dolce e vellutato" }
    ]
  },
  {
    el: "Με τι θα το συνδυάσετε;",
    en: "What are you pairing it with?",
    de: "Womit möchten Sie es kombinieren?",
    fr: "Avec quoi l'accompagnez-vous ?",
    it: "Con cosa lo abbini?",
    options: [
      { id: "grill", el: "Κρεατικά σχάρας & Burgers", en: "Grill dishes & Burgers", de: "Grillgerichte & Burger", fr: "Grillades & Burgers", it: "Grigliate & Burger" },
      { id: "pasta", el: "Ζυμαρικά, πίτσα ή σαλάτα", en: "Pasta, pizza or salad", de: "Pasta, Pizza oder Salat", fr: "Pâtes, pizza ou salade", it: "Pasta, pizza o insalata" },
      { id: "dessert", el: "Μόνο του ή με γλυκό", en: "On its own or with dessert", de: "Pur oder zum Dessert", fr: "Seul ou avec un dessert", it: "Da solo o con un dolce" }
    ]
  }
];

const winterDrinkCatalog = [
  {
    catId: 'd2',
    name: 'Κτήμα Γεροβασιλείου · Ερυθρός',
    nameEn: 'Gerovassiliou Estate · Red',
    nameDe: 'Weingut Gerovassiliou · Rot',
    nameFr: 'Domaine Gerovassiliou · Rouge',
    nameIt: 'Tenuta Gerovassiliou · Rosso',
    vibe: ['wine'],
    profile: ['rich'],
    pairing: ['grill', 'pasta'],
    tagEl: 'Syrah · Merlot · Λημνιό',
    tagEn: 'Syrah · Merlot · Limnio',
    tagDe: 'Syrah · Merlot · Limnio',
    tagFr: 'Syrah · Merlot · Limnio',
    tagIt: 'Syrah · Merlot · Limnio',
    price: '33.00',
    descEl: 'Βελούδινο ερυθρό από την Επανομή — ιδανικό με Tomahawk, μπιφτέκια σχάρας & Truffle Burger.',
    descEn: 'Velvety red from Epanomi — ideal with Tomahawk steak, grilled patties & Truffle Burger.',
    descDe: 'Samtiger Rotwein aus Epanomi — ideal zu Tomahawk, Grillgerichten & Truffle Burger.',
    descFr: 'Rouge velouté d\'Epanomi — idéal avec Tomahawk, grillades et Truffle Burger.',
    descIt: 'Rosso vellutato di Epanomi — ideale con Tomahawk, grigliate e Truffle Burger.'
  },
  {
    catId: 'd2',
    name: 'Κτήμα Κυρ Γιάννη · Παράγκα Ερυθρό',
    nameEn: 'Kyr Yianni Estate · Paraga Red',
    nameDe: 'Weingut Kyr Yianni · Paraga Rot',
    nameFr: 'Domaine Kyr Yianni · Paraga Rouge',
    nameIt: 'Tenuta Kyr Yianni · Paraga Rosso',
    vibe: ['wine'],
    profile: ['rich', 'crisp'],
    pairing: ['grill', 'pasta'],
    tagEl: 'Ξηρό Ερυθρό · Νάουσα (Ποτήρι / Φιάλη)',
    tagEn: 'Dry Red · Naoussa (Glass / Bottle)',
    tagDe: 'Trockener Rotwein · Naoussa (Glas / Flasche)',
    tagFr: 'Rouge Sec · Naoussa (Verre / Bouteille)',
    tagIt: 'Rosso Secco · Naoussa (Calice / Bottiglia)',
    price: '6.00 | 24.00',
    descEl: 'Ζουμερό και ισορροπημένο ερυθρό από τη Νάουσα, ταιριάζει υπέροχα με πίτσες, μπολονέζ & σουβλάκι.',
    descEn: 'Vibrant and balanced red from Naoussa, great with pizzas, bolognese & souvlaki.',
    descDe: 'Lebendiger Rotwein aus Naoussa, perfekt zu Pizza, Bolognese & Souvlaki.',
    descFr: 'Rouge équilibré de Naoussa, parfait avec pizzas, bolognaise & souvlaki.',
    descIt: 'Rosso equilibrato di Naoussa, ottimo con pizze, bolognese e souvlaki.'
  },
  {
    catId: 'd2',
    name: 'Οινοποιείο Σκευοφύλακα · Καρυδιές',
    nameEn: 'Skevofilakas Winery · Karydies',
    nameDe: 'Weingut Skevofilakas · Karydies',
    nameFr: 'Domaine Skevofilakas · Karydies',
    nameIt: 'Cantina Skevofilakas · Karydies',
    vibe: ['wine'],
    profile: ['crisp'],
    pairing: ['pasta', 'grill'],
    tagEl: 'Ασύρτικο · Κως (Ποτήρι / Φιάλη)',
    tagEn: 'Assyrtiko · Kos (Glass / Bottle)',
    tagDe: 'Assyrtiko · Kos (Glas / Flasche)',
    tagFr: 'Assyrtiko · Kos (Verre / Bouteille)',
    tagIt: 'Assyrtiko · Kos (Calice / Bottiglia)',
    price: '6.00 | 24.00',
    descEl: 'Τοπικό Ασύρτικο Κω με τραγανή οξύτητα — υπέροχο με γαρίδες σαγανάκι, γαριδομακαρονάδα & σαλάτες.',
    descEn: 'Local Kos Assyrtiko with crisp minerality — pairs beautifully with shrimp dishes & salads.',
    descDe: 'Lokaler Assyrtiko aus Kos — herrlich zu Garnelengerichten & frischen Salaten.',
    descFr: 'Assyrtiko local de Kos — idéal avec nos plats de crevettes et salades.',
    descIt: 'Assyrtiko locale di Kos — perfetto con piatti di gamberi e insalate.'
  },
  {
    catId: 'd2',
    name: 'Κτήμα Μπαραφάκα · Τρεις Μάγισσες',
    nameEn: 'Mparafakas Estate · Treis Magisses',
    nameDe: 'Weingut Mparafakas · Treis Magisses',
    nameFr: 'Domaine Mparafakas · Treis Magisses',
    nameIt: 'Tenuta Mparafakas · Treis Magisses',
    vibe: ['sparkling', 'wine'],
    profile: ['sweet', 'crisp'],
    pairing: ['dessert', 'pasta'],
    tagEl: 'Ημίγλυκο Ροζέ · Νεμέα (Ποτήρι / Φιάλη)',
    tagEn: 'Semi-Sweet Rosé · Nemea (Glass / Bottle)',
    tagDe: 'Lieblicher Rosé · Nemea (Glas / Flasche)',
    tagFr: 'Rosé Moelleux · Nemea (Verre / Bouteille)',
    tagIt: 'Rosé Semidolce · Nemea (Calice / Bottiglia)',
    price: '6.00 | 26.00',
    descEl: 'Αρωματικό ημίγλυκο ροζέ με φρουτώδεις νότες, ιδανικό για χαλαρή παρέα ή με γλυκά.',
    descEn: 'Aromatic semi-sweet rosé with soft fruit notes, perfect on its own or with desserts.',
    descDe: 'Aromatischer lieblicher Rosé mit Fruchtnoten, ideal pur oder zum Dessert.',
    descFr: 'Rosé moelleux aromatique aux notes fruitées, idéal seul ou avec un dessert.',
    descIt: 'Rosé semidolce aromatico e fruttato, perfetto da solo o con i dolci.'
  },
  {
    catId: 'd2',
    name: 'Prosecco Λευκό / Μοσχάτο Ροζέ',
    nameEn: 'Prosecco White / Moschato Rosé',
    nameDe: 'Prosecco Weiß / Moschato Rosé',
    nameFr: 'Prosecco Blanc / Moscato Rosé',
    nameIt: 'Prosecco Bianco / Moscato Rosa',
    vibe: ['sparkling'],
    profile: ['crisp', 'sweet'],
    pairing: ['dessert', 'pasta'],
    tagEl: 'Αφρώδες Κρασί (Ποτήρι / Φιάλη)',
    tagEn: 'Sparkling Wine (Glass / Bottle)',
    tagDe: 'Schaumwein (Glas / Flasche)',
    tagFr: 'Vin Mousseux (Verre / Bouteille)',
    tagIt: 'Spumante (Calice / Bottiglia)',
    price: '6.00 | 20.00',
    descEl: 'Κομψές φυσαλίδες για ξεχωριστές χειμωνιάτικες στιγμές με την παρέα.',
    descEn: 'Crisp, festive bubbles for cozy celebrations or lighter bites.',
    descDe: 'Feine Perlage für besondere Wintermomente und leichte Gerichte.',
    descFr: 'Bulles fines et festives pour vos soirées d\'hiver.',
    descIt: 'Bollicine eleganti per brindare alle sere d\'inverno.'
  },
  {
    catId: 'd5',
    name: 'Ιρλανδέζικος Καφές (Irish Coffee)',
    nameEn: 'Irish Coffee',
    nameDe: 'Irish Coffee',
    nameFr: 'Café Irlandais',
    nameIt: 'Caffè Irlandese',
    vibe: ['warm'],
    profile: ['rich', 'sweet'],
    pairing: ['dessert'],
    tagEl: 'Ζεστό Signature Ρόφημα',
    tagEn: 'Warm Signature Coffee',
    tagDe: 'Warmer Signature-Kaffee',
    tagFr: 'Café Chaud Signature',
    tagIt: 'Caffè Caldo Signature',
    price: '6.00',
    descEl: 'Ο απόλυτος χειμωνιάτικος καφές που ζεσταίνει αμέσως, ιδανικός μετά το φαγητό.',
    descEn: 'The ultimate winter warmer — rich coffee with a smooth, comforting finish.',
    descDe: 'Der ultimative Winterwärmer — aromatischer Kaffee mit wohltuendem Finish.',
    descFr: 'Le grand classique chaleureux de l\'hiver, idéal après le repas.',
    descIt: 'Il classico caffè caldo invernale, perfetto per scaldare la serata.'
  },
  {
    catId: 'd5',
    name: 'Mochaccino Vescovi',
    nameEn: 'Vescovi Mochaccino',
    nameDe: 'Vescovi Mochaccino',
    nameFr: 'Mochaccino Vescovi',
    nameIt: 'Mochaccino Vescovi',
    vibe: ['warm'],
    profile: ['sweet', 'rich'],
    pairing: ['dessert'],
    tagEl: '100% Arabica & Σοκολάτα',
    tagEn: '100% Arabica & Chocolate',
    tagDe: '100% Arabica & Schokolade',
    tagFr: '100% Arabica & Chocolat',
    tagIt: '100% Arabica & Cioccolato',
    price: '5.00',
    descEl: 'Πλούσιος ιταλικός Vescovi espresso συνδυασμένος με βελούδινη σοκολάτα.',
    descEn: 'Rich Italian Vescovi espresso blended with velvety chocolate.',
    descDe: 'Kräftiger italienischer Vescovi-Espresso mit samtiger Schokolade.',
    descFr: 'Espresso italien Vescovi 100% Arabica marié au chocolat velouté.',
    descIt: 'Ricco espresso italiano Vescovi unito a vellutato cioccolato.'
  },
  {
    catId: 'd5',
    name: 'Vescovi Καπουτσίνο / Λάτε Ζεστό',
    nameEn: 'Vescovi Cappuccino / Hot Latte',
    nameDe: 'Vescovi Cappuccino / Warmer Latte',
    nameFr: 'Cappuccino / Latte Chaud Vescovi',
    nameIt: 'Cappuccino / Latte Caldo Vescovi',
    vibe: ['warm'],
    profile: ['crisp', 'rich'],
    pairing: ['dessert'],
    tagEl: 'Ιταλικός Εσπρέσσο Grani d\'Oro',
    tagEn: 'Italian Espresso Grani d\'Oro',
    tagDe: 'Italienischer Espresso Grani d\'Oro',
    tagFr: 'Espresso Italien Grani d\'Oro',
    tagIt: 'Espresso Italiano Grani d\'Oro',
    price: '3.50 | 4.00',
    descEl: 'Κρεμώδες αφρόγαλα και 100% Arabica Vescovi — δοκιμάστε με σιρόπι βανίλιας ή φουντουκιού (+0.50€).',
    descEn: 'Silky steamed milk & 100% Arabica Vescovi — try adding vanilla or hazelnut syrup (+0.50€).',
    descDe: 'Cremiger Milchschaum & 100% Arabica Vescovi — auch mit Vanille- oder Haselnusssirup (+0.50€).',
    descFr: 'Mousse onctueuse & 100% Arabica Vescovi — essayez avec sirop vanille ou noisette (+0.50€).',
    descIt: 'Latte cremoso & 100% Arabica Vescovi — ottimo con sciroppo alla vaniglia o nocciola (+0.50€).'
  }
];
