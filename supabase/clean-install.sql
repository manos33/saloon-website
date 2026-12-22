-- Fresh databases only. Existing Saloon projects use the individual migrations.
begin;
do $guard$
begin
  if to_regnamespace('saloon') is not null or exists (
    select from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p','v','m','f')
    and c.relname in ('languages','menu_items','menu_categories','menu_subcategories','site_texts',
      'site_settings','discover_combos','quiz_questions','reservations','reservation_staff','reservation_emails','reservation_limits')
  ) or exists(select from storage.buckets where id='menu-images') then
    raise exception 'Existing Saloon data found. Do not reset. Use the upgrade instructions.';
  end if;
end $guard$;

-- supabase_setup.sql
-- ============================================================================
-- SALOON BEACHBAR & RESTAURANT — SUPABASE CMS SETUP & SEED SCRIPT
-- Project: https://sxurflrazvrjvuswlavs.supabase.co
-- Run this once in Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. LANGUAGES TABLE (EN & EL are mandatory; others can be added/hidden/removed)
CREATE TABLE IF NOT EXISTS public.languages (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  native_name TEXT NOT NULL,
  flag TEXT DEFAULT '',
  is_mandatory BOOLEAN NOT NULL DEFAULT false,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Prevent deleting or hiding mandatory languages (el, en)
CREATE OR REPLACE FUNCTION public.protect_mandatory_languages()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.is_mandatory THEN
    RAISE EXCEPTION 'Cannot delete mandatory language: %', OLD.code;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_mandatory AND NEW.is_visible = false THEN
    RAISE EXCEPTION 'Cannot hide mandatory language: %', OLD.code;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_mandatory_languages ON public.languages;
CREATE TRIGGER trg_protect_mandatory_languages
  BEFORE UPDATE OR DELETE ON public.languages
  FOR EACH ROW EXECUTE FUNCTION public.protect_mandatory_languages();

-- 2. SITE SETTINGS (Global toggles, theme, season, Wi-Fi, socials)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  default_mode TEXT NOT NULL DEFAULT 'food' CHECK (default_mode IN ('food', 'drinks')),
  default_theme TEXT NOT NULL DEFAULT 'auto' CHECK (default_theme IN ('auto', 'light', 'dark')),
  show_snow BOOLEAN NOT NULL DEFAULT true,
  show_winter_badge BOOLEAN NOT NULL DEFAULT true,
  show_announce_bar BOOLEAN NOT NULL DEFAULT true,
  announce_target TEXT NOT NULL DEFAULT 's0',
  show_food_section BOOLEAN NOT NULL DEFAULT true,
  show_drinks_section BOOLEAN NOT NULL DEFAULT true,
  show_cocktail_quiz BOOLEAN NOT NULL DEFAULT true,
  show_sunset_timer BOOLEAN NOT NULL DEFAULT true,
  show_spotify_card BOOLEAN NOT NULL DEFAULT true,
  wifi_name TEXT DEFAULT 'Saloon_Guest',
  wifi_password TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  instagram_url TEXT DEFAULT 'https://www.instagram.com/saloon_beachbar/',
  maps_url TEXT DEFAULT '',
  spotify_url TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. SITE TEXTS (Every editable sentence on the website, multilingual JSONB)
CREATE TABLE IF NOT EXISTS public.site_texts (
  key TEXT PRIMARY KEY,
  section TEXT NOT NULL DEFAULT 'general',
  description TEXT NOT NULL DEFAULT '',
  translations JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 4. MENU CATEGORIES
CREATE TABLE IF NOT EXISTS public.menu_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('food', 'drinks')),
  icon TEXT NOT NULL DEFAULT 'fa-utensils',
  name JSONB NOT NULL DEFAULT '{}'::jsonb,
  subtitle JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. MENU ITEMS
CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.menu_categories(id) ON DELETE CASCADE,
  name JSONB NOT NULL DEFAULT '{}'::jsonb,
  description JSONB NOT NULL DEFAULT '{}'::jsonb,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  variants JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_url TEXT,
  badges TEXT[] NOT NULL DEFAULT '{}'::text[],
  allergens TEXT[] NOT NULL DEFAULT '{}'::text[],
  is_visible BOOLEAN NOT NULL DEFAULT true,
  is_sold_out BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. DISCOVER COMBOS & SPOTLIGHTS
CREATE TABLE IF NOT EXISTS public.discover_combos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_type TEXT NOT NULL DEFAULT 'combo' CHECK (card_type IN ('combo', 'spotlight', 'promo')),
  title JSONB NOT NULL DEFAULT '{}'::jsonb,
  subtitle JSONB NOT NULL DEFAULT '{}'::jsonb,
  description JSONB NOT NULL DEFAULT '{}'::jsonb,
  badge JSONB NOT NULL DEFAULT '{}'::jsonb,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  original_price NUMERIC(10,2),
  image_url TEXT,
  linked_item_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  target_category_slug TEXT,
  accent_style TEXT NOT NULL DEFAULT 'default' CHECK (accent_style IN ('default', 'ice', 'warm', 'dark')),
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. COCKTAIL QUIZ QUESTIONS
CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question JSONB NOT NULL DEFAULT '{}'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- ============================================================================
-- ROW LEVEL SECURITY (Public Read, Authenticated Admin Write)
-- ============================================================================
ALTER TABLE public.languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_texts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discover_combos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['languages','site_settings','site_texts','menu_categories','menu_items','discover_combos','quiz_questions']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public read %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Public read %I" ON public.%I FOR SELECT USING (true)', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS "Auth insert %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Auth insert %I" ON public.%I FOR INSERT TO authenticated WITH CHECK (true)', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS "Auth update %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Auth update %I" ON public.%I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS "Auth delete %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Auth delete %I" ON public.%I FOR DELETE TO authenticated USING (true)', tbl, tbl);
  END LOOP;
END $$;

-- Storage bucket & policies for optional menu-images
INSERT INTO storage.buckets (id, name, public)
VALUES ('menu-images', 'menu-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read menu-images" ON storage.objects;
CREATE POLICY "Public read menu-images" ON storage.objects
  FOR SELECT USING (bucket_id = 'menu-images');

DROP POLICY IF EXISTS "Auth write menu-images" ON storage.objects;
CREATE POLICY "Auth write menu-images" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'menu-images');

DROP POLICY IF EXISTS "Auth update menu-images" ON storage.objects;
CREATE POLICY "Auth update menu-images" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'menu-images');

DROP POLICY IF EXISTS "Auth delete menu-images" ON storage.objects;
CREATE POLICY "Auth delete menu-images" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'menu-images');

-- ============================================================================
-- SEED DATA: LANGUAGES
-- ============================================================================
INSERT INTO public.languages (code, label, native_name, flag, is_mandatory, is_visible, sort_order) VALUES
  ('el', 'EL', 'Ελληνικά', '🇬🇷', true, true, 1),
  ('en', 'EN', 'English', '🇬🇧', true, true, 2),
  ('de', 'DE', 'Deutsch', '🇩🇪', false, true, 3),
  ('fr', 'FR', 'Français', '🇫🇷', false, true, 4),
  ('it', 'IT', 'Italiano', '🇮🇹', false, true, 5)
ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- SEED DATA: SITE SETTINGS
-- ============================================================================
INSERT INTO public.site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- SEED DATA: SITE TEXTS (Editable sentences across the site)
-- ============================================================================
INSERT INTO public.site_texts (key, section, description, translations) VALUES
  ('splash_welcome', 'header', 'Splash screen welcome text', '{"el":"Welcome to","en":"Welcome to","de":"Willkommen im","fr":"Bienvenue au","it":"Benvenuti al"}'::jsonb),
  ('edition_badge', 'header', 'Seasonal edition badge (e.g. Winter Edition / Summer Edition)', '{"el":"Winter Edition","en":"Winter Edition","de":"Winter Edition","fr":"Édition Hiver","it":"Edizione Inverno"}'::jsonb),
  ('header_sub', 'header', 'Header subtitle below logo', '{"el":"Beachbar · Restaurant","en":"Beachbar · Restaurant","de":"Beachbar · Restaurant","fr":"Beachbar · Restaurant","it":"Beachbar · Restaurant"}'::jsonb),
  ('header_food_title', 'header', 'Food menu title in header', '{"el":"Μενού Φαγητού","en":"Food Menu","de":"Speisekarte","fr":"Menu Cuisine","it":"Menu Cucina"}'::jsonb),
  ('header_drinks_title', 'header', 'Drinks menu title in header', '{"el":"Μενού Ποτών","en":"Drinks Menu","de":"Getränkekarte","fr":"Menu Boissons","it":"Menu Bevande"}'::jsonb),
  ('header_byline', 'header', 'Byline below menu title', '{"el":"από την οικογένεια Saloon","en":"by The Saloon Family","de":"von der Saloon Familie","fr":"par la famille Saloon","it":"dalla famiglia Saloon"}'::jsonb),
  ('mode_food', 'header', 'Food toggle button label', '{"el":"Φαγητό","en":"Food","de":"Speisen","fr":"Cuisine","it":"Cucina"}'::jsonb),
  ('mode_drinks', 'header', 'Drinks toggle button label', '{"el":"Ποτά","en":"Drinks","de":"Getränke","fr":"Boissons","it":"Bevande"}'::jsonb),
  ('search_placeholder', 'header', 'Search bar placeholder', '{"el":"Αναζήτηση πιάτου ή ποτού...","en":"Search food or drinks...","de":"Suche nach Speisen oder Getränken...","fr":"Rechercher un plat ou une boisson...","it":"Cerca cibo o bevande..."}'::jsonb),
  ('announce_slide_1', 'banner', 'Top announcement bar slide 1', '{"el":"Ζεσταθείτε με το νέο μας Χειμερινό Μενού — Grill, Πίτσες & Ζυμαρικά!","en":"Warm up with our new Winter Menu — Grill, Pizzas & Pasta!","de":"Wärmen Sie sich mit unserem neuen Wintermenü — Grill, Pizza & Pasta!","fr":"Réchauffez-vous avec notre nouveau Menu d''Hiver!","it":"Riscaldati con il nostro nuovo Menu Invernale!"}'::jsonb),
  ('announce_slide_2', 'banner', 'Top announcement bar slide 2', '{"el":"Εκλεκτά ελληνικά κρασιά & ιταλικός εσπρέσο Vescovi","en":"Fine Greek wines & Italian Vescovi espresso for cozy winter evenings","de":"Erlesene griechische Weine & italienischer Vescovi Espresso","fr":"Vins grecs raffinés & espresso italien Vescovi","it":"Vini greci pregiati ed espresso italiano Vescovi"}'::jsonb),
  ('discover_tab_label', 'discover', 'Discover navigation tab label', '{"el":"Ανακαλύψτε","en":"Discover","de":"Entdecken","fr":"Découvrir","it":"Scopri"}'::jsonb),
  ('discover_title', 'discover', 'Discover section main heading', '{"el":"Ανακαλύψτε","en":"Discover","de":"Entdecken","fr":"Découvrir","it":"Scopri"}'::jsonb),
  ('discover_subtitle', 'discover', 'Discover section subtitle', '{"el":"Προτάσεις, Combos & Highlights","en":"Specials, Combos & Highlights","de":"Specials, Combos & Highlights","fr":"Spécialités, Combos & Temps forts","it":"Specialità, Combo & Highlights"}'::jsonb),
  ('combos_heading', 'discover', 'Combos section heading inside Discover', '{"el":"Combos & Προσφορές","en":"Combos & Offers","de":"Combos & Angebote","fr":"Combos & Offres","it":"Combo & Offerte"}'::jsonb),
  ('menu_tab_label', 'menu', 'Food Menu navigation tab label', '{"el":"Μενού","en":"Menu","de":"Menü","fr":"Menu","it":"Menu"}'::jsonb),
  ('menu_title', 'menu', 'Food Menu section heading', '{"el":"Μενού","en":"Menu","de":"Menü","fr":"Menu","it":"Menu"}'::jsonb),
  ('menu_subtitle', 'menu', 'Food Menu section subtitle', '{"el":"Όλη μέρα","en":"All Day Menu","de":"All-Day-Menü","fr":"Menu Toute la Journée","it":"Menu Tutto il Giorno"}'::jsonb),
  ('sold_out_label', 'menu', 'Badge text when an item is sold out', '{"el":"Εξαντλήθηκε","en":"Sold Out","de":"Ausverkauft","fr":"Épuisé","it":"Esaurito"}'::jsonb),
  ('quiz_title', 'quiz', 'Cocktail Quiz card title', '{"el":"Βρες το Cocktail σου","en":"Find Your Cocktail","de":"Finde deinen Cocktail","fr":"Trouvez votre Cocktail","it":"Trova il tuo Cocktail"}'::jsonb),
  ('quiz_subtitle', 'quiz', 'Cocktail Quiz card subtitle', '{"el":"3 γρήγορες ερωτήσεις για να ανακαλύψεις το signature cocktail σου.","en":"3 quick questions to discover your signature cocktail.","de":"3 kurze Fragen zu deinem Signature-Cocktail.","fr":"3 questions rapides pour découvrir votre cocktail signature.","it":"3 rapide domande per scoprire il tuo cocktail."}'::jsonb),
  ('footer_hours', 'footer', 'Opening hours in footer', '{"el":"Καθημερινά 09:00 – 01:00","en":"Daily 09:00 – 01:00","de":"Täglich 09:00 – 01:00","fr":"Tous les jours 09:00 – 01:00","it":"Tutti i giorni 09:00 – 01:00"}'::jsonb),
  ('footer_tagline', 'footer', 'Footer bottom tagline', '{"el":"Μαστιχάρι, Κως · Με αγάπη από την οικογένεια Saloon","en":"Mastichari, Kos · Crafted with love by The Saloon Family","de":"Mastichari, Kos · Mit Liebe von der Saloon Familie","fr":"Mastichari, Kos · Fait avec amour par la famille Saloon","it":"Mastichari, Kos · Creato con amore dalla famiglia Saloon"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ============================================================================
-- SEED DATA: STARTER DISCOVER COMBOS
-- ============================================================================
INSERT INTO public.discover_combos (card_type, title, subtitle, description, badge, price, original_price, accent_style, is_visible, sort_order) VALUES
  (
    'combo',
    '{"el":"Saloon Burger & Beer Combo","en":"Saloon Burger & Beer Combo","de":"Saloon Burger & Bier Combo","fr":"Combo Burger Saloon & Bière","it":"Combo Saloon Burger & Birra"}'::jsonb,
    '{"el":"Χειροποίητο Burger + Παγωμένη Μπύρα","en":"Artisan Burger + Ice Cold Draft Beer","de":"Hausgemachter Burger + Kühles Bier","fr":"Burger Artisanal + Bière Fraîche","it":"Burger Artigianale + Birra Ghiacciata"}'::jsonb,
    '{"el":"Απολαύστε το αγαπημένο μας Saloon Burger με τραγανές πατάτες και μια παγωμένη βαρελίσια μπύρα 400ml.","en":"Enjoy our signature Saloon Burger with crispy fries and an ice-cold 400ml draft beer.","de":"Genießen Sie unseren Signature Saloon Burger mit knusprigen Pommes und einem 400ml Fassbier.","fr":"Savourez notre Saloon Burger avec frites croustillantes et une bière pression 400ml.","it":"Gusta il nostro Saloon Burger con patatine croccanti e una birra alla spina da 400ml."}'::jsonb,
    '{"el":"Combo Προσφορά","en":"Combo Deal","de":"Combo-Angebot","fr":"Offre Combo","it":"Offerta Combo"}'::jsonb,
    14.50,
    17.50,
    'warm',
    true,
    1
  ),
  (
    'combo',
    '{"el":"Pizza & Wine Night for 2","en":"Pizza & Wine Night for 2","de":"Pizza & Wein Abend für 2","fr":"Soirée Pizza & Vin pour 2","it":"Serata Pizza & Vino per 2"}'::jsonb,
    '{"el":"1 Πίτσα επιλογής + 2 Ποτήρια Κρασί","en":"1 Signature Pizza + 2 Glasses of Wine","de":"1 Signature Pizza + 2 Gläser Wein","fr":"1 Pizza Signature + 2 Verres de Vin","it":"1 Pizza Signature + 2 Calici di Vino"}'::jsonb,
    '{"el":"Ιδανικό για δύο: επιλέξτε οποιαδήποτε πίτσα από το μενού μας και συνοδεύστε την με 2 ποτήρια ελληνικό κρασί.","en":"Perfect for two: choose any pizza from our menu paired with 2 glasses of fine Greek wine.","de":"Perfekt für zwei: Wählen Sie eine Pizza Ihrer Wahl mit 2 Gläsern griechischem Wein.","fr":"Idéal pour deux : choisissez une pizza de notre menu avec 2 verres de vin grec.","it":"Perfetto per due: scegli una pizza dal nostro menu con 2 calici di vino greco."}'::jsonb,
    '{"el":"Για Δύο","en":"For Two","de":"Für Zwei","fr":"Pour Deux","it":"Per Due"}'::jsonb,
    21.00,
    25.00,
    'warm',
    true,
    2
  );

-- ============================================================================
-- SEED DATA: MENU CATEGORIES & ITEMS (16 categories)
-- ============================================================================
DO $$
DECLARE
  cat_uuid UUID;
BEGIN
  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-appetizers', 'food', 'fa-utensils', '{"el":"Ορεκτικά","en":"Appetizers","de":"Vorspeisen","fr":"Entrées","it":"Antipasti"}'::jsonb, true, 1)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σκορδόψωμο","en":"Garlic Bread","de":"Knoblauchbrot","fr":"Pain à l''Ail","it":"Pane all''Aglio"}'::jsonb, '{}'::jsonb, 4.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σκορδόψωμο με τυρί","en":"Garlic Bread with Cheese","de":"Knoblauchbrot mit Käse","fr":"Pain à l''Ail au Fromage","it":"Pane all''Aglio con Formaggio"}'::jsonb, '{}'::jsonb, 5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τζατζίκι","en":"Tzatziki","de":"Tzatziki","fr":"Tzatziki","it":"Tzatziki"}'::jsonb, '{}'::jsonb, 5.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κολοκυθάκια τηγανητά","en":"Fried Zucchini","de":"Gebratene Zucchini","fr":"Courgettes Frites","it":"Zucchine Fritte"}'::jsonb, '{}'::jsonb, 5.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μελιτζάνες τηγανητές","en":"Fried Eggplant","de":"Gebratene Auberginen","fr":"Aubergines Frites","it":"Melanzane Fritte"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τυροκαυτερή","en":"Spicy Cheese Dip (Tyrokafteri)","de":"Würziger Käsedip (Tyrokafteri)","fr":"Crème de Fromage Épicée (Tyrokafteri)","it":"Crema di Formaggio Piccante (Tyrokafteri)"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V','SPICY']::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τυρί σαγανάκι","en":"Cheese Saganaki","de":"Käse-Saganaki","fr":"Fromage Saganaki","it":"Formaggio Saganaki"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κολοκυθοκεφτέδες","en":"Zucchini Balls","de":"Zucchinipuffer","fr":"Beignets de Courgettes","it":"Polpette di Zucchine"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μανιτάρια σωτέ","en":"Sautéed Mushrooms","de":"Sautierte Pilze","fr":"Champignons Sautés","it":"Funghi Saltati"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 9);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μανιτάρια αλά κρεμ","en":"Mushrooms à la Crème","de":"Pilze à la Crème","fr":"Champignons à la Crème","it":"Funghi alla Panna"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 10);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φέτα μελιστάλαχτη","en":"Crispy Feta with Honey","de":"Knuspriger Feta mit Honig","fr":"Feta Croustillante au Miel","it":"Feta Croccante al Miele"}'::jsonb, '{}'::jsonb, 7.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 11);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γαρίδες σαγανάκι","en":"Shrimp Saganaki","de":"Garnelen-Saganaki","fr":"Crevettes Saganaki","it":"Gamberi Saganaki"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 12);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Καβουρδιστό","en":"Traditional Pan-Seared Pork (Kavourdisto)","de":"Traditionell gebratenes Schweinefleisch (Kavourdisto)","fr":"Porc Saisi à la Poêle (Kavourdisto)","it":"Maiale Saltato Tradizionale (Kavourdisto)"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 13);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λουκάνικο χωριάτικο","en":"Village Sausage","de":"Bauernsalami / Dorf-Wurst","fr":"Saucisse Villageoise","it":"Salsiccia Rustica"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 14);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λουκάνικο γεμιστό","en":"Stuffed Sausage","de":"Gefüllte Wurst","fr":"Saucisse Farcie","it":"Salsiccia Farcita"}'::jsonb, '{}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 15);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-salads', 'food', 'fa-leaf', '{"el":"Σαλάτες","en":"Salads","de":"Salate","fr":"Salades","it":"Insalate"}'::jsonb, true, 2)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Χωριάτικη","en":"Greek Salad","de":"Griechischer Bauernsalat","fr":"Salade Grecque","it":"Insalata Greca"}'::jsonb, '{}'::jsonb, 8.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Καίσαρα","en":"Caesar Salad","de":"Caesar Salat","fr":"Salade César","it":"Insalata Caesar"}'::jsonb, '{}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λάχανο – καρότο","en":"Cabbage & Carrot Salad","de":"Kraut-Karotten-Salat","fr":"Salade Chou & Carottes","it":"Insalata Cavolo e Carote"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μαρούλι – κρεμμύδι","en":"Lettuce & Onion Salad","de":"Kopfsalat mit Zwiebeln","fr":"Salade Laitue & Oignons","it":"Insalata Lattuga e Cipolla"}'::jsonb, '{}'::jsonb, 5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 4);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-pasta', 'food', 'fa-bowl-food', '{"el":"Ζυμαρικά","en":"Pasta","de":"Pasta","fr":"Pâtes","it":"Pasta"}'::jsonb, true, 3)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μπολονέζ","en":"Bolognese","de":"Bolognese","fr":"Bolognaise","it":"Bolognese"}'::jsonb, '{}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ναπολιτάνα","en":"Napolitana","de":"Napolitana","fr":"Napolitaine","it":"Napoletana"}'::jsonb, '{}'::jsonb, 7.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Καρμπονάρα","en":"Carbonara","de":"Carbonara","fr":"Carbonara","it":"Carbonara"}'::jsonb, '{}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γαριδομακαρονάδα","en":"Shrimp Pasta","de":"Garnelen-Pasta","fr":"Pâtes aux Crevettes","it":"Pasta ai Gamberi"}'::jsonb, '{}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-pizzas', 'food', 'fa-pizza-slice', '{"el":"Πίτσες","en":"Pizzas","de":"Pizzas","fr":"Pizzas","it":"Pizze"}'::jsonb, true, 4)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μαργαρίτα","en":"Margherita","de":"Margherita","fr":"Margherita","it":"Margherita"}'::jsonb, '{"el":"Σάλτσα ντομάτας, τυρί, βασιλικός","en":"Tomato sauce, cheese, basil","de":"Tomatensauce, Käse, Basilikum","fr":"Sauce tomate, fromage, basilic","it":"Salsa di pomodoro, formaggio, basilico"}'::jsonb, 9.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σπέσιαλ","en":"Special","de":"Spezial","fr":"Spéciale","it":"Speciale"}'::jsonb, '{"el":"Σάλτσα ντομάτας, πιπεριά, μανιτάρια, μπέικον, ζαμπόν, πεπερόνι, τυρί","en":"Tomato sauce, bell pepper, mushrooms, bacon, ham, pepperoni, cheese","de":"Tomatensauce, Paprika, Pilze, Speck, Schinken, Pepperoni, Käse","fr":"Sauce tomate, poivron, champignons, bacon, jambon, pepperoni, fromage","it":"Salsa di pomodoro, peperone, funghi, bacon, prosciutto, salame piccante, formaggio"}'::jsonb, 13, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κοτόπουλο BBQ","en":"BBQ Chicken","de":"BBQ-Hähnchen","fr":"Poulet BBQ","it":"Pollo BBQ"}'::jsonb, '{"el":"Σάλτσα ντομάτας, τυρί, μπέικον, κοτόπουλο, BBQ σως","en":"Tomato sauce, cheese, bacon, chicken, BBQ sauce","de":"Tomatensauce, Käse, Speck, Hähnchen, BBQ-Sauce","fr":"Sauce tomate, fromage, bacon, poulet, sauce BBQ","it":"Salsa di pomodoro, formaggio, bacon, pollo, salsa BBQ"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Χωριάτικη","en":"Greek Style","de":"Griechische Art","fr":"Grecque","it":"Greca"}'::jsonb, '{"el":"Σάλτσα ντομάτας, τυρί, πιπεριά, ντομάτα, κρεμμύδι, ελιές","en":"Tomato sauce, cheese, bell pepper, tomato, onion, olives","de":"Tomatensauce, Käse, Paprika, Tomate, Zwiebel, Oliven","fr":"Sauce tomate, fromage, poivron, tomate, oignon, olives","it":"Salsa di pomodoro, formaggio, peperone, pomodoro, cipolla, olive"}'::jsonb, 12.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Πεπερόνι","en":"Pepperoni","de":"Pepperoni","fr":"Pepperoni","it":"Pepperoni"}'::jsonb, '{"el":"Σάλτσα ντομάτας, τυρί, πεπερόνι","en":"Tomato sauce, cheese, pepperoni","de":"Tomatensauce, Käse, Pepperoni","fr":"Sauce tomate, fromage, pepperoni","it":"Salsa di pomodoro, formaggio, salame piccante"}'::jsonb, 11, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-mains', 'food', 'fa-fire-burner', '{"el":"Κυρίως Πιάτα","en":"Main Courses","de":"Hauptgerichte","fr":"Plats","it":"Secondi"}'::jsonb, true, 5)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κοτόπουλο φιλέτο σχάρας","en":"Grilled Chicken Fillet","de":"Gegrilltes Hähnchenfilet","fr":"Filet de Poulet Grillé","it":"Filetto di Pollo alla Griglia"}'::jsonb, '{}'::jsonb, 11, '[]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κοτόπουλο σουβλάκι","en":"Chicken Souvlaki","de":"Hähnchen-Souvlaki","fr":"Souvlaki de Poulet","it":"Souvlaki di Pollo"}'::jsonb, '{}'::jsonb, 13, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Χοιρινό σουβλάκι","en":"Pork Souvlaki","de":"Schweinefleisch-Souvlaki","fr":"Souvlaki de Porc","it":"Souvlaki di Maiale"}'::jsonb, '{}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Tomahawk GRILL","en":"Tomahawk GRILL","de":"Tomahawk GRILL","fr":"Tomahawk GRILL","it":"Tomahawk GRILL"}'::jsonb, '{}'::jsonb, 18, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Πανσέτα","en":"Grilled Pork Belly (Panseta)","de":"Gegrillter Schweinebauch (Panseta)","fr":"Poitrine de Porc Grillée (Panseta)","it":"Pancetta alla Griglia (Panseta)"}'::jsonb, '{}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μπιφτέκια σχάρας","en":"Grilled Beef Patties","de":"Gegrillte Rinderfrikadellen","fr":"Steaks Hachés Grillés","it":"Hamburger di Manzo alla Griglia"}'::jsonb, '{}'::jsonb, 13, '[]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Mix grill για 2 άτομα ΓΙΑ 2","en":"Mix Grill for 2 FOR 2","de":"Mix Grill für 2 Personen FÜR 2","fr":"Mix Grill pour 2 POUR 2","it":"Grigliata Mista per 2 PER 2"}'::jsonb, '{}'::jsonb, 28, '[]'::jsonb, NULL, '{}'::text[], true, false, 7);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-psomakia', 'food', 'fa-bread-slice', '{"el":"Ψωμάκια","en":"Grill Sandwiches","de":"Grillbrötchen","fr":"Petits Pains","it":"Panini"}'::jsonb, true, 6)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σουβλάκι κοτόπουλο","en":"Chicken Souvlaki","de":"Hähnchen-Souvlaki","fr":"Souvlaki de Poulet","it":"Souvlaki di Pollo"}'::jsonb, '{}'::jsonb, 5.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σουβλάκι χοιρινό","en":"Pork Souvlaki","de":"Schweine-Souvlaki","fr":"Souvlaki de Porc","it":"Souvlaki di Maiale"}'::jsonb, '{}'::jsonb, 5.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Πανσέτα","en":"Pork Belly (Panseta)","de":"Schweinebauch (Panseta)","fr":"Poitrine de Porc (Panseta)","it":"Pancetta (Panseta)"}'::jsonb, '{}'::jsonb, 5.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μπιφτέκι","en":"Beef Patty","de":"Rinderfrikadelle","fr":"Steak Haché","it":"Hamburger di Manzo"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κεμπάπ","en":"Kebab","de":"Kebab","fr":"Kebab","it":"Kebab"}'::jsonb, '{}'::jsonb, 6.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-burgers', 'food', 'fa-burger', '{"el":"Burgers","en":"Burgers","de":"Burgers","fr":"Burgers","it":"Burgers"}'::jsonb, true, 7)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Classic Burger CLASSIC","en":"Classic Burger CLASSIC","de":"Classic Burger CLASSIC","fr":"Classic Burger CLASSIC","it":"Classic Burger CLASSIC"}'::jsonb, '{"el":"Μπιφτέκι, διπλό τσένταρ, iceberg, ντομάτα, πίκλες, σως","en":"Beef patty, double cheddar, iceberg lettuce, tomato, pickles, sauce","de":"Rinderpatty, doppelter Cheddar, Iceberg-Salat, Tomate, Gewürzgurken, Sauce","fr":"Steak haché, double cheddar, laitue iceberg, tomate, pickles, sauce","it":"Hamburger di manzo, doppio cheddar, iceberg, pomodoro, cetriolini, salsa"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Special Burger SPECIAL","en":"Special Burger SPECIAL","de":"Special Burger SPECIAL","fr":"Special Burger SPECIAL","it":"Special Burger SPECIAL"}'::jsonb, '{"el":"Μπιφτέκι, διπλό τσένταρ, αυγό, μπέικον, καραμελωμένα κρεμμύδια, iceberg, ντομάτα και σως","en":"Beef patty, double cheddar, egg, bacon, caramelized onions, iceberg lettuce, tomato & sauce","de":"Rinderpatty, doppelter Cheddar, Ei, Speck, karamellisierte Zwiebeln, Iceberg-Salat, Tomate & Sauce","fr":"Steak haché, double cheddar, œuf, bacon, oignons caramélisés, iceberg, tomate & sauce","it":"Hamburger di manzo, doppio cheddar, uovo, bacon, cipolle caramellate, iceberg, pomodoro e salsa"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Chicken Burger CHICKEN","en":"Chicken Burger CHICKEN","de":"Chicken Burger CHICKEN","fr":"Chicken Burger CHICKEN","it":"Chicken Burger CHICKEN"}'::jsonb, '{"el":"Παναρισμένο φιλέτο κοτόπουλο, iceberg, τσένταρ, μπέικον, μαγιονέζα, sweet chili sauce","en":"Crispy breaded chicken fillet, iceberg lettuce, cheddar, bacon, mayonnaise, sweet chili sauce","de":"Paniertes Hähnchenfilet, Iceberg-Salat, Cheddar, Speck, Mayonnaise, Sweet-Chili-Sauce","fr":"Filet de poulet pané, iceberg, cheddar, bacon, mayonnaise, sauce sweet chili","it":"Filetto di pollo impanato, iceberg, cheddar, bacon, maionese, salsa sweet chili"}'::jsonb, 9.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Truffle Burger TRUFFLE","en":"Truffle Burger TRUFFLE","de":"Truffle Burger TRUFFLE","fr":"Truffle Burger TRUFFLE","it":"Truffle Burger TRUFFLE"}'::jsonb, '{"el":"Μπιφτέκι, καπνιστό τυρί, μπέικον, μαγιονέζα τρούφας, φιλαδέλφεια","en":"Beef patty, smoked cheese, bacon, truffle mayonnaise, Philadelphia cream cheese","de":"Rinderpatty, geräucherter Käse, Speck, Trüffel-Mayonnaise, Philadelphia-Frischkäse","fr":"Steak haché, fromage fumé, bacon, mayonnaise à la truffe, fromage frais Philadelphia","it":"Hamburger di manzo, formaggio affumicato, bacon, maionese al tartufo, Philadelphia"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('cat-desserts', 'food', 'fa-cake-candles', '{"el":"Γλυκά","en":"Desserts","de":"Desserts","fr":"Desserts","it":"Dolci"}'::jsonb, true, 8)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μπανόφι","en":"Banoffee","de":"Banoffee","fr":"Banoffee","it":"Banoffee"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μιλφέιγ","en":"Millefeuille","de":"Mille-feuille","fr":"Mille-feuille","it":"Millefoglie"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τσιζκέικ","en":"Cheesecake","de":"Cheesecake","fr":"Cheesecake","it":"Cheesecake"}'::jsonb, '{}'::jsonb, 6.5, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γλυκό καλτσόνε","en":"Sweet Calzone","de":"Süße Calzone","fr":"Calzone Sucrée","it":"Calzone Dolce"}'::jsonb, '{"el":"Με μπανάνα, μπισκότο, σοκολάτα","en":"With banana, biscuit, chocolate","de":"Mit Banane, Keks, Schokolade","fr":"Avec banane, biscuit, chocolat","it":"Con banana, biscotto, cioccolato"}'::jsonb, 9, '[]'::jsonb, NULL, ARRAY['V']::text[], true, false, 4);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d1', 'drinks', 'fa-cocktail', '{"el":"Cocktails","en":"Cocktails","de":"Cocktails","fr":"Cocktails","it":"Cocktails"}'::jsonb, false, 1)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Mojito","en":"Mojito"}'::jsonb, '{"el":"Κλασική κουβανέζικη απόλαυση με φρέσκο δυόσμο και λάιμ","en":"Classic Cuban delight with fresh mint and lime","de":"Klassischer kubanischer Genuss mit frischer Minze und Limette","fr":"Délice cubain classique avec menthe fraîche et citron vert","it":"Classico delizioso cubano con menta fresca e lime"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Pina Colada","en":"Pina Colada"}'::jsonb, '{"el":"Κρεμώδης καρύδα και γλυκός ανανάς","en":"Creamy coconut and sweet pineapple","de":"Cremige Kokosnuss und süße Ananas","fr":"Noix de coco crémeuse et ananas doux","it":"Cocco cremoso e ananas dolce"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Daiquiri","en":"Daiquiri"}'::jsonb, '{"el":"Δροσερό ρούμι και φρέσκο λάιμ","en":"Refreshing rum and fresh lime","de":"Erfrischender Rum und frische Limette","fr":"Rhum rafraîchissant et citron vert frais","it":"Rum rinfrescante e lime fresco"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Margarita","en":"Margarita"}'::jsonb, '{"el":"Premium τεκίλα, triple sec και φρέσκος χυμός λάιμ","en":"Premium tequila, triple sec, and fresh lime juice","de":"Premium-Tequila, Triple Sec und frischer Limettensaft","fr":"Tequila premium, triple sec et jus de citron vert frais","it":"Tequila premium, triple sec e succo di lime fresco"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Negroni","en":"Negroni"}'::jsonb, '{"el":"Τέλεια ισορροπία τζιν, Campari και γλυκού βερμούτ","en":"Perfect balance of gin, Campari, and sweet vermouth","de":"Perfekte Balance aus Gin, Campari und süßem Wermut","fr":"Équilibre parfait entre gin, Campari et vermouth rouge","it":"Equilibrio perfetto di gin, Campari e vermut rosso"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Pornstar Martini","en":"Pornstar Martini"}'::jsonb, '{"el":"Αισθησιακό κοκτέιλ βανίλιας και passion fruit","en":"Sensational vanilla and passion fruit cocktail","de":"Sensationeller Vanille- und Passionsfrucht-Cocktail","fr":"Cocktail sensationnel à la vanille et aux fruits de la passion","it":"Sensazionale cocktail alla vaniglia e frutto della passione"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Espresso Martini","en":"Espresso Martini"}'::jsonb, '{"el":"Πλούσιος καφές εσπρέσσο, βότκα και λικέρ καφέ","en":"Rich espresso coffee, vodka, and coffee liqueur","de":"Reichhaltiger Espresso, Wodka und Kaffeelikör","fr":"Café expresso riche, vodka et liqueur de café","it":"Ricco caffè espresso, vodka e liquore al caffè"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Whiskey Sour","en":"Whiskey Sour"}'::jsonb, '{"el":"Απαλό bourbon, χυμός λεμονιού και σιρόπι","en":"Smooth bourbon, lemon juice, and simple syrup","de":"Milder Bourbon, Zitronensaft und Zuckersirup","fr":"Bourbon doux, jus de citron et sirop de sucre","it":"Morbido bourbon, succo di limone e sciroppo di zucchero"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Vodka Sour","en":"Vodka Sour"}'::jsonb, '{"el":"Καθαρή βότκα, χυμός λεμονιού και σιρόπι","en":"Crisp vodka, lemon juice, and simple syrup","de":"Klarer Wodka, Zitronensaft und Zuckersirup","fr":"Vodka fraîche, jus de citron et sirop de sucre","it":"Fresca vodka, succo di limone e sciroppo di zucchero"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 9);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Amaretto Sour","en":"Amaretto Sour"}'::jsonb, '{"el":"Γλυκό amaretto, φρέσκο λεμόνι και μία νότα γλυκύτητας","en":"Sweet amaretto, fresh lemon, and a touch of sweetness","de":"Süßer Amaretto, frische Zitrone und eine Note von Süße","fr":"Amaretto doux, citron frais et une note de douceur","it":"Dolce amaretto, limone fresco e una nota di dolcezza"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 10);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Aperol Spritz","en":"Aperol Spritz"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 11);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Anna''s Aperol Spritz","en":"Anna''s Aperol Spritz"}'::jsonb, '{"el":"Η πιο γλυκιά εκδοχή του κλασικού αγαπημένου!","en":"A sweeter twist on the classic favorite!","de":"Eine süßere Variante des beliebten Klassikers!","fr":"Une version plus douce du grand classique !","it":"Una versione più dolce del classico preferito!"}'::jsonb, 8.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 12);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Hugo Spritz","en":"Hugo Spritz"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 13);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Campari Spritz","en":"Campari Spritz"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 14);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Limoncello Spritz","en":"Limoncello Spritz"}'::jsonb, '{}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 15);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Feels like a SOBER summer","en":"Feels like a SOBER summer"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 16);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Behind Her Smile","en":"Behind Her Smile"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 17);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Virgin Mojito","en":"Virgin Mojito"}'::jsonb, '{"el":"Η απόλυτη δροσερή εμπειρία του κλασικού Mojito, χωρίς αλκοόλ, με φρέσκο δυόσμο, σόδα και λάιμ","en":"The ultimate refreshing classic Mojito experience, alcohol-free, with fresh mint, soda, and lime","de":"Das ultimative erfrischende klassische Mojito-Erlebnis, alkoholfrei, mit frischer Minze, Soda und Limette","fr":"L''expérience rafraîchissante ultime du Mojito classique, sans alcool, avec menthe fraîche, soda et citron vert","it":"L''esperienza rinfrescante definitiva del classico Mojito, analcolico, con menta fresca, soda e lime"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 18);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Tropical Punch","en":"Tropical Punch"}'::jsonb, '{"el":"Ένας εξωτικός συνδυασμός από τροπικούς χυμούς και φρούτα, γεμάτος ζωντάνια και γλυκύτητα","en":"An exotic blend of tropical juices and fruits, full of vitality and sweetness","de":"Eine exotische Mischung aus tropischen Säften und Früchten, voller Vitalität und Süße","fr":"Un mélange exotique de jus et de fruits tropicaux, plein de vitalité et de douceur","it":"Una miscela esotica di succhi tropicali e frutta, piena di vitalità e dolcezza"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 19);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d2-white', 'drinks', 'fa-wine-glass', '{"el":"Λευκά Κρασιά","en":"White Wines","de":"Weißweine","fr":"Vins Blancs","it":"Vini Bianchi"}'::jsonb, true, 2)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Παράγκα","en":"Paraga","de":"Paraga","fr":"Paraga","it":"Paraga"}'::jsonb, '{"el":"Μαλαγουζιά","en":"Malagouzia","de":"Malagouzia","fr":"Malagouzia","it":"Malagouzia"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":24}]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Νεράιδες","en":"Neraides","de":"Neraides","fr":"Neraides","it":"Neraides"}'::jsonb, '{"el":"Ημίγλυκο Λευκό","en":"Semi-Sweet White","de":"Lieblicher Weißwein","fr":"Blanc Moelleux","it":"Bianco Semidolce"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":24}]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Καρυδιές","en":"Karydies","de":"Karydies","fr":"Karydies","it":"Karydies"}'::jsonb, '{"el":"Ασύρτικο","en":"Assyrtiko","de":"Assyrtiko","fr":"Assyrtiko","it":"Assyrtiko"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":24}]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σαμαρόπετρα","en":"Samaropetra","de":"Samaropetra","fr":"Samaropetra","it":"Samaropetra"}'::jsonb, '{"el":"Ναούσα","en":"Naoussa","de":"Naoussa","fr":"Naoussa","it":"Naoussa"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":29}]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Πλαγίως","en":"Plagios","de":"Plagios","fr":"Plagios","it":"Plagios"}'::jsonb, '{"el":"Καβάλα","en":"Kavala","de":"Kavala","fr":"Kavala","it":"Kavala"}'::jsonb, 40, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":40}]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λευκός","en":"Estate White","de":"Estate Weiß","fr":"Estate Blanc","it":"Estate Bianco"}'::jsonb, '{"el":"Μαλαγουζιά / Ασύρτικο","en":"Malagouzia - Assyrtiko","de":"Malagouzia - Assyrtiko","fr":"Malagouzia - Assyrtiko","it":"Malagouzia - Assyrtiko"}'::jsonb, 27, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":27}]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λευκός","en":"Estate White","de":"Estate Weiß","fr":"Estate Blanc","it":"Estate Bianco"}'::jsonb, '{"el":"Μαλαγουζιά","en":"Malagouzia","de":"Malagouzia","fr":"Malagouzia","it":"Malagouzia"}'::jsonb, 30, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":30}]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σαντορίνη","en":"Santorini","de":"Santorini","fr":"Santorini","it":"Santorini"}'::jsonb, '{"el":"Ασύρτικο / Αηδάνι / Αθήρι","en":"Assyrtiko - Aidani - Athiri","de":"Assyrtiko - Aidani - Athiri","fr":"Assyrtiko - Aidani - Athiri","it":"Assyrtiko - Aidani - Athiri"}'::jsonb, 48, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":48}]'::jsonb, NULL, '{}'::text[], true, false, 8);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d2-rose', 'drinks', 'fa-wine-glass', '{"el":"Ροζέ Κρασιά","en":"Rosé Wines","de":"Roséweine","fr":"Vins Rosés","it":"Vini Rosati"}'::jsonb, true, 3)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Παράγκα","en":"Paraga","de":"Paraga","fr":"Paraga","it":"Paraga"}'::jsonb, '{"el":"Ημίξηρο Ροζέ","en":"Demi-Sec Rosé","de":"Halbtrockener Rosé","fr":"Rosé Demi-Sec","it":"Rosé Semisecco"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":24}]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τρεις Μάγισσες","en":"Treis Magisses","de":"Treis Magisses","fr":"Treis Magisses","it":"Treis Magisses"}'::jsonb, '{"el":"Ημίγλυκο Ροζέ","en":"Semi-Sweet Rosé","de":"Lieblicher Rosé","fr":"Rosé Moelleux","it":"Rosé Semidolce"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":26}]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Lango Mello","en":"Lango Mello"}'::jsonb, '{"el":"Ημίγλυκο Ροζέ","en":"Semi-Sweet Rosé","de":"Lieblicher Rosé","fr":"Rosé Moelleux","it":"Rosé Semidolce"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":29}]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Idylle","en":"Idylle"}'::jsonb, '{"el":"Ξηρό Ροζέ","en":"Dry Rosé","de":"Trockener Rosé","fr":"Rosé Sec","it":"Rosé Secco"}'::jsonb, 40, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":40}]'::jsonb, NULL, '{}'::text[], true, false, 4);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d2-red', 'drinks', 'fa-wine-bottle', '{"el":"Ερυθρά Κρασιά","en":"Red Wines","de":"Rotweine","fr":"Vins Rouges","it":"Vini Rossi"}'::jsonb, true, 4)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Παράγκα","en":"Paraga","de":"Paraga","fr":"Paraga","it":"Paraga"}'::jsonb, '{"el":"Ξηρό Ερυθρό","en":"Dry Red","de":"Trockener Rotwein","fr":"Rouge Sec","it":"Rosso Secco"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":24}]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Νεράιδες","en":"Neraides","de":"Neraides","fr":"Neraides","it":"Neraides"}'::jsonb, '{"el":"Ημίγλυκο Ερυθρό","en":"Semi-Sweet Red","de":"Lieblicher Rotwein","fr":"Rouge Moelleux","it":"Rosso Semidolce"}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":24}]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ερυθρός","en":"Estate Red","de":"Gutswein Rot","fr":"Estate Rouge","it":"Estate Rosso"}'::jsonb, '{"el":"Άρμα Βοιωτίας","en":"Arma Viotias","de":"Arma Viotias","fr":"Arma Viotias","it":"Arma Viotias"}'::jsonb, 33, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":33}]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ερυθρός","en":"Estate Red","de":"Gutswein Rot","fr":"Estate Rouge","it":"Estate Rosso"}'::jsonb, '{"el":"Κως","en":"Kos","de":"Kos","fr":"Kos","it":"Kos"}'::jsonb, 26, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":26}]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ερυθρός","en":"Estate Red","de":"Gutswein Rot","fr":"Estate Rouge","it":"Estate Rosso"}'::jsonb, '{"el":"Λημνιό","en":"Limnio","de":"Limnio","fr":"Limnio","it":"Limnio"}'::jsonb, 33, '[{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":33}]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Prosecco Λευκό","en":"Prosecco White","de":"Prosecco Weiß","fr":"Prosecco Blanc","it":"Prosecco Bianco"}'::jsonb, '{}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":20}]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Prosecco Rose Gold","en":"Prosecco Rose Gold","de":"Prosecco Rose Gold","fr":"Prosecco Rose Gold","it":"Prosecco Rose Gold"}'::jsonb, '{}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6}]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μοσχάτο Ροζέ","en":"Moschato Rose","de":"Moschato Rosé","fr":"Moscato Rosé","it":"Moscato Rosa"}'::jsonb, '{}'::jsonb, 6, '[{"label":{"el":"Ποτήρι","en":"Glass","de":"Glas","fr":"Verre","it":"Calice"},"icon":"fa-wine-glass","price":6},{"label":{"el":"Μπουκάλι","en":"Bottle","de":"Flasche","fr":"Bouteille","it":"Bottiglia"},"icon":"fa-wine-bottle","price":27}]'::jsonb, NULL, '{}'::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λευκό / Ροζέ / Ερυθρό","en":"White / Rosé / Red","de":"Weiß / Rosé / Rot","fr":"Blanc / Rosé / Rouge","it":"Bianco / Rosé / Rosso"}'::jsonb, '{}'::jsonb, 4, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":4},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":0.5},{"label":{"el":"Μεγάλο / Επιλογή 3","en":"Large / Option 3"},"price":9}]'::jsonb, NULL, '{}'::text[], true, false, 9);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d3', 'drinks', 'fa-beer-mug-empty', '{"el":"Μπύρες & Μηλίτες","en":"Beers & Ciders","de":"Biere & Ciders","fr":"Bières & Cidres","it":"Birre & Sidri"}'::jsonb, true, 5)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Mythos Draught","en":"Mythos Draught"}'::jsonb, '{"el":"Μικρή (300ml)","en":"Small (300ml)","de":"Klein (300ml)","fr":"Petite (300ml)","it":"Piccola (300ml)"}'::jsonb, 300, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":300},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":300},{"label":{"el":"Μεγάλο / Επιλογή 3","en":"Large / Option 3"},"price":300}]'::jsonb, NULL, ARRAY['BEST_SELLER']::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Alfa Draught","en":"Alfa Draught"}'::jsonb, '{"el":"Μικρή · Μεγάλη","en":"Small · Large","de":"Klein · Groß","fr":"Petite · Grande","it":"Piccola · Grande"}'::jsonb, 4, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":4},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":5}]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Kirki Pale Ale","en":"Kirki Pale Ale"}'::jsonb, '{"el":"Γλυκόπικρη, αρωματική απόλαυση","en":"Sweet-bitter, aromatic delight"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Kirki Niki Amber Lager","en":"Kirki Niki Amber Lager"}'::jsonb, '{"el":"Κεχριμπαρένια, γεμάτη γεύση","en":"Amber, full-bodied taste"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Kirki Pikri IPA","en":"Kirki Pikri IPA"}'::jsonb, '{"el":"Τροπικά φρούτα, πικρή αρμονία","en":"Tropical fruits, bitter harmony"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Kirki Pikri Forbidden IPA","en":"Kirki Pikri Forbidden IPA"}'::jsonb, '{"el":"Φρουτώδης, τολμηρά πικρή","en":"Fruity, boldly bitter"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Kirki Rhapsody Θ Brut Lager (750ml)","en":"Kirki Rhapsody Θ Brut Lager (750ml)"}'::jsonb, '{"el":"Ξηρή, δροσιστική, μακρά επίγευση","en":"Dry, refreshing, long finish"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Amstel","en":"Amstel"}'::jsonb, '{"el":"Απλή","en":"Regular","de":"Normal","fr":"Classique","it":"Classica"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Fix","en":"Fix"}'::jsonb, '{"el":"Απλή","en":"Regular","de":"Normal","fr":"Classique","it":"Classica"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 9);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Erdinger","en":"Erdinger"}'::jsonb, '{"el":"Weissbier","en":"Weissbier","de":"Weißbier","fr":"Blanche","it":"Weissbier"}'::jsonb, 6.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 10);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Corona","en":"Corona"}'::jsonb, '{"el":"Extra Lager","en":"Extra Lager","de":"Extra Lager","fr":"Extra Lager","it":"Extra Lager"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 11);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Alfa","en":"Alfa"}'::jsonb, '{"el":"Ελληνική Lager","en":"Greek Lager","de":"Griechisches Lager","fr":"Lager Grecque","it":"Lager Greca"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 12);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μάμος","en":"Mamos","de":"Mamos","fr":"Mamos","it":"Mamos"}'::jsonb, '{"el":"Traditional Lager","en":"Traditional Lager","de":"Traditionelles Lager","fr":"Lager Traditionnelle","it":"Lager Tradizionale"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 13);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Μηλοκλέφτης","en":"Milokleftis","de":"Milokleftis","fr":"Milokleftis","it":"Milokleftis"}'::jsonb, '{"el":"Μήλο","en":"Apple","de":"Apfel","fr":"Pomme","it":"Mela"}'::jsonb, 4.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 14);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Strongbow","en":"Strongbow"}'::jsonb, '{"el":"Μήλο","en":"Apple","de":"Apfel","fr":"Pomme","it":"Mela"}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 15);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Red Bull","en":"Red Bull"}'::jsonb, '{"el":"Energy","en":"Energy"}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 16);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d4', 'drinks', 'fa-glass-water', '{"el":"Spirits","en":"Spirits","de":"Spirituosen","fr":"Spiritueux","it":"Distillati"}'::jsonb, true, 6)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Smirnoff Red","en":"Smirnoff Red"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Stolichnaya","en":"Stolichnaya"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Absolut","en":"Absolut"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Russian Standard","en":"Russian Standard"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Smirnoff North","en":"Smirnoff North"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ursus Roter","en":"Ursus Roter"}'::jsonb, '{"el":"Βότκα με Μύρτιλα","en":"Blue Berries Vodka","de":"Heidelbeer-Wodka","fr":"Vodka aux Myrtilles","it":"Vodka ai Mirtilli"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Belvedere","en":"Belvedere"}'::jsonb, '{"el":"Πολωνική Βότκα Σίκαλης","en":"Polish Rye Vodka","de":"Polnischer Roggen-Wodka","fr":"Vodka Polonaise de Seigle","it":"Vodka Polacca di Segale"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Grey Goose","en":"Grey Goose"}'::jsonb, '{"el":"Premium Γαλλική Βότκα από σταφύλι","en":"Premium French Vodka from grapes","de":"Premium französischer Wodka aus Trauben","fr":"Vodka Française Premium à base de raisin","it":"Vodka Francese Premium da uve"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ciroc","en":"Ciroc"}'::jsonb, '{"el":"Premium Βότκα από σταφύλι, 5 φορές αποσταγμένη","en":"Premium Vodka from grapes 5 times distilled","de":"Premium-Wodka aus Trauben, 5-fach destilliert","fr":"Vodka Premium à base de raisin distillée 5 fois","it":"Vodka Premium da uve distillata 5 volte"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 9);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Crystal Head","en":"Crystal Head"}'::jsonb, '{}'::jsonb, 11, '[]'::jsonb, NULL, '{}'::text[], true, false, 10);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Bombay Saphire","en":"Bombay Saphire"}'::jsonb, '{"el":"London Dry Gin (Σφένδαμος - Κολίανδρος)","en":"London Dry Gin (Maple - Coriander)","de":"London Dry Gin (Ahorn - Koriander)","fr":"London Dry Gin (Érable - Coriandre)","it":"London Dry Gin (Acero - Coriandolo)"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 11);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Gordon''s","en":"Gordon''s"}'::jsonb, '{"el":"London Dry Gin","en":"London Dry Gin","de":"London Dry Gin","fr":"London Dry Gin","it":"London Dry Gin"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 12);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Gordon''s Pink","en":"Gordon''s Pink"}'::jsonb, '{"el":"London Premium Pink Gin","en":"London Premium Pink Gin","de":"London Premium Pink Gin","fr":"Pink Gin Premium de Londres","it":"Pink Gin Premium di Londra"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 13);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Beefeater","en":"Beefeater"}'::jsonb, '{"el":"London Dry Gin","en":"London Dry Gin","de":"London Dry Gin","fr":"London Dry Gin","it":"London Dry Gin"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 14);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Tanqueray","en":"Tanqueray"}'::jsonb, '{"el":"London Dry Gin","en":"London Dry Gin","de":"London Dry Gin","fr":"London Dry Gin","it":"London Dry Gin"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 15);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Tanqueray No10","en":"Tanqueray No10"}'::jsonb, '{"el":"London Dry Gin Premium (Γκρέιπφρουτ, Χαμομήλι, Λάιμ)","en":"London Dry Gin Premium (Grapefruit, Chamomile, Lime)","de":"London Dry Gin Premium (Grapefruit, Kamille, Limette)","fr":"London Dry Gin Premium (Pamplemousse, Camomille, Citron Vert)","it":"London Dry Gin Premium (Pompelmo, Camomilla, Lime)"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 16);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Monkey 47","en":"Monkey 47"}'::jsonb, '{"el":"Γερμανικό Gin 47 Αρωματικά Βότανα 47% vol","en":"German Gin 47 Aromatic Herbs 47 vol","de":"Deutscher Gin 47 Kräuter 47% vol","fr":"Gin Allemand aux 47 Herbes Aromatiques 47% vol","it":"Gin Tedesco con 47 Erbe Aromatiche 47% vol"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 17);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Hendrick''s","en":"Hendrick''s"}'::jsonb, '{"el":"Σκωτσέζικο Gin (Αγγούρι, Ροδοπέταλα)","en":"Scottish Gin (Cucumber, Rose petals)","de":"Schottischer Gin (Gurke, Rosenblätter)","fr":"Gin Écossais (Concombre, Pétales de Rose)","it":"Gin Scozzese (Cetriolo, Petali di Rosa)"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 18);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"G-Vine","en":"G-Vine"}'::jsonb, '{"el":"Γαλλικό Gin-Cognac (Ugni Blanc Σταφύλια, Τζίντζερ, Καρδάμωμο)","en":"French Gin-Cognac (Ugni Blanc Grapes, Ginger, Cardamon)","de":"Französischer Gin-Cognac (Ugni Blanc Trauben, Ingwer, Kardamom)","fr":"Gin-Cognac Français (Raisins Ugni Blanc, Gingembre, Cardamome)","it":"Gin-Cognac Francese (Uva Ugni Blanc, Zenzero, Cardamomo)"}'::jsonb, 11, '[]'::jsonb, NULL, '{}'::text[], true, false, 19);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Roku","en":"Roku"}'::jsonb, '{"el":"Ιαπωνικό (Yuzu, Τσάι Sencha, Άνθος Sakura, Πιπέρι San Sho)","en":"Japanese (Yuzu, Sencha Tea, Sakura Flower, San Sho Pepper)","de":"Japanischer Gin (Yuzu, Sencha-Tee, Sakura-Blüte, Sansho-Pfeffer)","fr":"Japonais (Yuzu, Thé Sencha, Fleur de Sakura, Poivre Sansho)","it":"Giapponese (Yuzu, Tè Sencha, Fiore di Sakura, Pepe Sansho)"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 20);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Opihr","en":"Opihr"}'::jsonb, '{"el":"London Spiced Gin (Κόκκοι Πιπεριού, Μαύρο Πιπέρι, Κολίανδρος)","en":"London Spiced Gin (Cubed Berries, Black Pepper, Coriander)","de":"London Spiced Gin (Kubeben-Pfeffer, Schwarzer Pfeffer, Koriander)","fr":"Gin Épicé de Londres (Poivre à Queue, Poivre Noir, Coriandre)","it":"Gin Speziato di Londra (Pepe con Gambo, Pepe Nero, Coriandolo)"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 21);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Artesano White","en":"Artesano White"}'::jsonb, '{"el":"Μπαρμπάντος","en":"Barbados","de":"Barbados","fr":"Barbade","it":"Barbados"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 22);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Artesano Dark Aged","en":"Artesano Dark Aged"}'::jsonb, '{"el":"Τζαμάικα","en":"Jamaican","de":"Jamaika","fr":"Jamaïcain","it":"Giamaicano"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 23);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Bacardi Blanco","en":"Bacardi Blanco"}'::jsonb, '{"el":"Κούβα, Σαντιάγο","en":"Cuban, Santiago","de":"Kuba, Santiago","fr":"Cubain, Santiago","it":"Cubano, Santiago"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 24);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Havana 3 Anos","en":"Havana 3 Anos"}'::jsonb, '{"el":"Κούβα","en":"Cuban","de":"Kuba","fr":"Cubain","it":"Cubano"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 25);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Havana Reserva","en":"Havana Reserva"}'::jsonb, '{"el":"Κούβα","en":"Cuban","de":"Kuba","fr":"Cubain","it":"Cubano"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 26);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Havana 7 Anos","en":"Havana 7 Anos"}'::jsonb, '{"el":"Κούβα","en":"Cuban","de":"Kuba","fr":"Cubain","it":"Cubano"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 27);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Plantation","en":"Plantation"}'::jsonb, '{"el":"Καραϊβική","en":"Carribean","de":"Karibik","fr":"Caraïbes","it":"Caraibico"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 28);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Plantation Pineapple","en":"Plantation Pineapple"}'::jsonb, '{"el":"Καραϊβική","en":"Carribean","de":"Karibik","fr":"Caraïbes","it":"Caraibico"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 29);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Plantation O.F.T.D","en":"Plantation O.F.T.D"}'::jsonb, '{"el":"Καραϊβική","en":"Carribean","de":"Karibik","fr":"Caraïbes","it":"Caraibico"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 30);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Plantation Doubled Aged","en":"Plantation Doubled Aged"}'::jsonb, '{}'::jsonb, 14, '[]'::jsonb, NULL, '{}'::text[], true, false, 31);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Captain Morgan","en":"Captain Morgan"}'::jsonb, '{"el":"Τζαμάικα","en":"Jamaican","de":"Jamaika","fr":"Jamaïcain","it":"Giamaicano"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 32);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Diplomatico Reserva","en":"Diplomatico Reserva"}'::jsonb, '{"el":"Βενεζουέλα","en":"Venezuelan","de":"Venezuela","fr":"Vénézuélien","it":"Venezuelano"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 33);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Matusalem Reserva","en":"Matusalem Reserva"}'::jsonb, '{"el":"Κούβα","en":"Cuban","de":"Kuba","fr":"Cubain","it":"Cubano"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 34);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"El Dorado 12 Years","en":"El Dorado 12 Years"}'::jsonb, '{"el":"Γουιάνα","en":"Guyana","de":"Guyana","fr":"Guyane","it":"Guyana"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 35);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Appleton Estate 12 Years","en":"Appleton Estate 12 Years"}'::jsonb, '{"el":"Τζαμάικα","en":"Jamaican","de":"Jamaika","fr":"Jamaïcain","it":"Giamaicano"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 36);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Don Pappa","en":"Don Pappa"}'::jsonb, '{"el":"Φιλιππίνες","en":"Phillipines","de":"Philippinen","fr":"Philippines","it":"Filippine"}'::jsonb, 15, '[]'::jsonb, NULL, '{}'::text[], true, false, 37);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Sailor Jerry Spiced","en":"Sailor Jerry Spiced"}'::jsonb, '{"el":"Καραϊβική","en":"Carribean","de":"Karibik","fr":"Caraïbes","it":"Caraibico"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 38);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Dictador 12 Years","en":"Dictador 12 Years"}'::jsonb, '{"el":"Κολομβία","en":"Columbia","de":"Kolumbien","fr":"Colombie","it":"Colombia"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 39);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Johnnie Walker Red","en":"Johnnie Walker Red"}'::jsonb, '{"el":"Σκωτία","en":"Scotland","de":"Schottland","fr":"Écosse","it":"Scozia"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 40);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Johnnie Walker Black 12","en":"Johnnie Walker Black 12"}'::jsonb, '{}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 41);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Haig","en":"Haig"}'::jsonb, '{"el":"Blended Scotch","en":"Blended Scotch","de":"Blended Scotch","fr":"Blended Scotch","it":"Blended Scotch"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 42);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ballantine''s","en":"Ballantine''s"}'::jsonb, '{"el":"Blended Scotch","en":"Blended Scotch","de":"Blended Scotch","fr":"Blended Scotch","it":"Blended Scotch"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 43);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Dewars","en":"Dewars"}'::jsonb, '{"el":"Blended Scotch","en":"Blended Scotch","de":"Blended Scotch","fr":"Blended Scotch","it":"Blended Scotch"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 44);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Famous Grouse","en":"Famous Grouse"}'::jsonb, '{"el":"Σκωτσέζικο","en":"Scotch","de":"Schottisch","fr":"Scotch","it":"Scotch"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 45);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Cutty Sark","en":"Cutty Sark"}'::jsonb, '{"el":"Blended Scotch","en":"Blended Scotch","de":"Blended Scotch","fr":"Blended Scotch","it":"Blended Scotch"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 46);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Jameson","en":"Jameson"}'::jsonb, '{"el":"Blended Irish","en":"Blended Irish","de":"Blended Irisch","fr":"Irish Blend","it":"Blended Irish"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 47);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Buffalo Trace","en":"Buffalo Trace"}'::jsonb, '{"el":"Bourbon Κεντάκι","en":"Kentucky Bourbon","de":"Kentucky Bourbon","fr":"Bourbon du Kentucky","it":"Bourbon del Kentucky"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 48);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Four Roses","en":"Four Roses"}'::jsonb, '{"el":"Bourbon Κεντάκι","en":"Kentucky Bourbon","de":"Kentucky Bourbon","fr":"Bourbon du Kentucky","it":"Bourbon del Kentucky"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 49);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Jack Daniel''s","en":"Jack Daniel''s"}'::jsonb, '{"el":"Τενεσί","en":"Tennessee","de":"Tennessee","fr":"Tennessee","it":"Tennessee"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 50);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Southern Comfort","en":"Southern Comfort"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 51);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Lagavulin 16 Years","en":"Lagavulin 16 Years"}'::jsonb, '{}'::jsonb, 15, '[]'::jsonb, NULL, '{}'::text[], true, false, 52);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Dimple Gold 15 Years","en":"Dimple Gold 15 Years"}'::jsonb, '{"el":"Blended Scotch Whiskey","en":"Blended Scotch Whiskey","de":"Blended Scotch Whiskey","fr":"Blended Scotch Whisky","it":"Blended Scotch Whisky"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 53);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Glenfiddich 12 Years","en":"Glenfiddich 12 Years"}'::jsonb, '{"el":"Malt Whiskey Σκωτίας","en":"Malt Whiskey Scotland","de":"Malt Whiskey Schottland","fr":"Malt Whisky Écosse","it":"Malt Whisky Scozia"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 54);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Cardhu 12 Years","en":"Cardhu 12 Years"}'::jsonb, '{"el":"Malt Whiskey Σκωτίας","en":"Malt Whiskey Scotland","de":"Malt Whiskey Schottland","fr":"Malt Whisky Écosse","it":"Malt Whisky Scozia"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 55);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Chivas 12 Years","en":"Chivas 12 Years"}'::jsonb, '{"el":"Blended Scotch Whiskey","en":"Blended Scotch Whiskey","de":"Blended Scotch Whiskey","fr":"Blended Scotch Whisky","it":"Blended Scotch Whisky"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 56);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Bushmill''s","en":"Bushmill''s"}'::jsonb, '{"el":"Ιρλανδέζικο Ουίσκι","en":"Irish Whiskey","de":"Irischer Whiskey","fr":"Whiskey Irlandais","it":"Whiskey Irlandese"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 57);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Jose Cuervo Blanco","en":"Jose Cuervo Blanco"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 58);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Jose Cuervo Reposado","en":"Jose Cuervo Reposado"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 59);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"El Patron Premium Blanco","en":"El Patron Premium Blanco"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 60);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"El Patron Anejo","en":"El Patron Anejo"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 14, '[]'::jsonb, NULL, '{}'::text[], true, false, 61);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Olmega Fusion Dark Chocolate","en":"Olmega Fusion Dark Chocolate"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 62);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ocho Blanco","en":"Ocho Blanco"}'::jsonb, '{"el":"Μεξικό, Παραγωγή","en":"Mexico, Hecho","de":"Mexiko, Hergestellt","fr":"Mexique, Produit","it":"Messico, Prodotto"}'::jsonb, 9, '[]'::jsonb, NULL, '{}'::text[], true, false, 63);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Don Ramon Joven","en":"Don Ramon Joven"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 64);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"San Cosmo","en":"San Cosmo"}'::jsonb, '{"el":"Μεξικό","en":"Mexico","de":"Mexiko","fr":"Mexique","it":"Messico"}'::jsonb, 10, '[]'::jsonb, NULL, '{}'::text[], true, false, 65);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Carpano Antica Formula","en":"Carpano Antica Formula"}'::jsonb, '{"el":"Από το Τορίνο","en":"Di Torino","de":"Aus Turin","fr":"De Turin","it":"Di Torino"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 66);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Martini Bianco","en":"Martini Bianco"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 67);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Martini Rosso","en":"Martini Rosso"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 68);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Martini Dry","en":"Martini Dry"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 69);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ottos Athens Vermouth","en":"Ottos Athens Vermouth"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 70);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Gozio Amaretto","en":"Gozio Amaretto"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 71);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Campari Bitter","en":"Campari Bitter"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 72);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Fernet Branca","en":"Fernet Branca"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 73);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Disaronno","en":"Disaronno"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 74);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Aperol Aperitivo","en":"Aperol Aperitivo"}'::jsonb, '{}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 75);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Amaro Montenegro","en":"Amaro Montenegro"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 76);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Italicus","en":"Italicus"}'::jsonb, '{"el":"Ροζόλιο Περγαμόντο","en":"Rosolio Di Bergamotto","de":"Rosolio Di Bergamotto","fr":"Rosolio de Bergamote","it":"Rosolio di Bergamotto"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 77);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Cointreau","en":"Cointreau"}'::jsonb, '{"el":"Triple Sec","en":"Triple Sec","de":"Triple Sec","fr":"Triple Sec","it":"Triple Sec"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 78);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Batida De Coco","en":"Batida De Coco"}'::jsonb, '{"el":"Mangaroca","en":"Mangaroca","de":"Mangaroca","fr":"Mangaroca","it":"Mangaroca"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 79);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Skinos","en":"Skinos"}'::jsonb, '{"el":"Λικέρ Μαστίχας","en":"Mastic Liquer","de":"Mastix-Likör","fr":"Liqueur de Mastic","it":"Liquore al Mastice"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 80);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Passoa","en":"Passoa"}'::jsonb, '{"el":"Λικέρ Φρούτων του Πάθους","en":"Passion Fruit Liquer","de":"Passionsfrucht-Likör","fr":"Liqueur de Fruits de la Passion","it":"Liquore al Frutto della Passione"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 81);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Malibu","en":"Malibu"}'::jsonb, '{"el":"Λικέρ Καρύδας","en":"Coconut Liquer","de":"Kokosnuss-Likör","fr":"Liqueur de Noix de Coco","it":"Liquore al Cocco"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 82);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Tia Maria","en":"Tia Maria"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 83);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Bailey''s","en":"Bailey''s"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 84);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Drambuie","en":"Drambuie"}'::jsonb, '{}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 85);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Apple Sourz","en":"Apple Sourz"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 86);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Pisang Ambon","en":"Pisang Ambon"}'::jsonb, '{"el":"Λικέρ Μπανάνας","en":"Banana Liquer","de":"Bananen-Likör","fr":"Liqueur de Banane","it":"Liquore alla Banana"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 87);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Sambuca Black","en":"Sambuca Black"}'::jsonb, '{"el":"Μαύρο Λικέρ Γλυκάνισου","en":"Liquer Anise Black","de":"Schwarzer Anislikör","fr":"Liqueur d''Anis Noir","it":"Liquore all''Anice Nero"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 88);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Sambuca Blanco","en":"Sambuca Blanco"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 89);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Limoncello","en":"Limoncello"}'::jsonb, '{}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 90);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Frangelico","en":"Frangelico"}'::jsonb, '{"el":"Λικέρ Φουντουκιού","en":"Hazelnut Liquer","de":"Haselnuss-Likör","fr":"Liqueur de Noisette","it":"Liquore alla Nocciola"}'::jsonb, 7, '[]'::jsonb, NULL, '{}'::text[], true, false, 91);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Jagermeister","en":"Jagermeister"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 92);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Metaxa 3","en":"Metaxa 3"}'::jsonb, '{"el":"Ελληνικό Μπράντι","en":"Greek Brandy","de":"Griechischer Brandy","fr":"Brandy Grec","it":"Brandy Greco"}'::jsonb, 4, '[]'::jsonb, NULL, '{}'::text[], true, false, 93);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Metaxa 5","en":"Metaxa 5"}'::jsonb, '{"el":"Ελληνικό Μπράντι","en":"Greek Brandy","de":"Griechischer Brandy","fr":"Brandy Grec","it":"Brandy Greco"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 94);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Metaxa 7","en":"Metaxa 7"}'::jsonb, '{"el":"Ελληνικό Μπράντι","en":"Greek Brandy","de":"Griechischer Brandy","fr":"Brandy Grec","it":"Brandy Greco"}'::jsonb, 8, '[]'::jsonb, NULL, '{}'::text[], true, false, 95);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Hennessy","en":"Hennessy"}'::jsonb, '{"el":"Γαλλικό Κονιάκ","en":"French Cognac","de":"Französischer Weinbrand","fr":"Cognac Français","it":"Cognac Francese"}'::jsonb, 12, '[]'::jsonb, NULL, '{}'::text[], true, false, 96);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d5', 'drinks', 'fa-mug-saucer', '{"el":"Καφές","en":"Coffee","de":"Kaffee","fr":"Café","it":"Caffè"}'::jsonb, true, 7)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ελληνικός","en":"Greek Coffee","de":"Griechischer Kaffee","fr":"Café Grec","it":"Caffè Greco"}'::jsonb, '{"el":"Μονός · Διπλός","en":"Single · Double","de":"Einfach · Doppelt","fr":"Simple · Double","it":"Singolo · Doppio"}'::jsonb, 2.5, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":2.5},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":3}]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φίλτρου","en":"Filter Coffee","de":"Filterkaffee","fr":"Café Filtre","it":"Caffè Filtro"}'::jsonb, '{}'::jsonb, 4, '[]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φραπέ / Νες","en":"Frappe / Nescafe","de":"Frappé / Nescafé","fr":"Frappé / Nescafé","it":"Frappé / Nescafé"}'::jsonb, '{}'::jsonb, 3, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φραπέ Παγωτό","en":"Frappe Ice Cream","de":"Frappé Eis","fr":"Frappé Glacé","it":"Frappé con Gelato"}'::jsonb, '{}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φραπέ με Baileys","en":"Frappe with Baileys","de":"Frappé mit Baileys","fr":"Frappé au Baileys","it":"Frappé con Baileys"}'::jsonb, '{}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Εσπρέσσο","en":"Espresso","de":"Espresso","fr":"Espresso","it":"Espresso"}'::jsonb, '{"el":"Μονός · Διπλός","en":"Single · Double","de":"Einfach · Doppelt","fr":"Simple · Double","it":"Singolo · Doppio"}'::jsonb, 2.5, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":2.5},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":3}]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Affogato","en":"Affogato","de":"Affogato","fr":"Affogato","it":"Affogato"}'::jsonb, '{"el":"Παγωτό βανίλια, διπλό espresso","en":"Vanilla ice cream, double espresso","de":"Vanilleeis, doppelter Espresso","fr":"Glace vanille, double espresso","it":"Gelato alla vaniglia, doppio espresso"}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Mochaccino","en":"Mochaccino","de":"Mochaccino","fr":"Mochaccino","it":"Mochaccino"}'::jsonb, '{"el":"Ο σοκολατένιος","en":"The chocolate coffee","de":"Der Schokoladenkaffee","fr":"Le café chocolaté","it":"Il caffè al cioccolato"}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Καπουτσίνο","en":"Cappuccino","de":"Cappuccino","fr":"Cappuccino","it":"Cappuccino"}'::jsonb, '{"el":"Μονός · Διπλός","en":"Single · Double","de":"Einfach · Doppelt","fr":"Simple · Double","it":"Singolo · Doppio"}'::jsonb, 3.5, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":3.5},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":4}]'::jsonb, NULL, '{}'::text[], true, false, 9);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φρέντο Εσπρέσσο","en":"Freddo Espresso","fr":"Freddo Espresso","it":"Freddo Espresso"}'::jsonb, '{}'::jsonb, 3.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 10);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φρέντο Καπουτσίνο","en":"Freddo Cappuccino","de":"Freddo Cappuccino","fr":"Freddo Cappuccino","it":"Freddo Cappuccino"}'::jsonb, '{}'::jsonb, 4, '[]'::jsonb, NULL, '{}'::text[], true, false, 11);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Λάτε","en":"Latte","de":"Latte","fr":"Latte","it":"Latte"}'::jsonb, '{"el":"Ζεστό · Κρύο","en":"Hot · Iced","de":"Warm · Kalt","fr":"Chaud · Glacé","it":"Caldo · Freddo"}'::jsonb, 4, '[]'::jsonb, NULL, '{}'::text[], true, false, 12);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ιρλανδέζικος","en":"Irish Coffee","de":"Irish Coffee","fr":"Café Irlandais","it":"Caffè Irlandese"}'::jsonb, '{}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 13);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Αμερικάνο","en":"Americano","de":"Americano","fr":"Americano","it":"Americano"}'::jsonb, '{}'::jsonb, 3, '[]'::jsonb, NULL, '{}'::text[], true, false, 14);
  END IF;

  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d6', 'drinks', 'fa-glass-water', '{"el":"Ροφήματα/Χυμοί","en":"Beverages","de":"Erfrischungsgetränke","fr":"Boissons & Jus","it":"Bevande e Succhi"}'::jsonb, true, 8)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
  RETURNING id INTO cat_uuid;

  IF NOT EXISTS (SELECT 1 FROM public.menu_items WHERE category_id = cat_uuid) THEN
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τσάι","en":"Tea","de":"Tee","fr":"Thé","it":"Tè"}'::jsonb, '{"el":"Ζεστό","en":"Hot","de":"Heiß","fr":"Chaud","it":"Caldo"}'::jsonb, 3, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":3},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":3.5}]'::jsonb, NULL, '{}'::text[], true, false, 1);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φρέσκος Χυμός","en":"Fresh Juice","de":"Frischer Saft","fr":"Jus de Fruits Frais","it":"Spremuta Fresca"}'::jsonb, '{"el":"Πορτοκάλι","en":"Orange","de":"Orange","fr":"Orange","it":"Arancia"}'::jsonb, 5, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":5},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":6}]'::jsonb, NULL, '{}'::text[], true, false, 2);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Χυμοί","en":"Juice Drinks","de":"Fruchtsäfte","fr":"Jus de Fruits","it":"Succhi di Frutta"}'::jsonb, '{"el":"Πορτοκάλι · Cranberry · Ανανάς · Μήλο · Βύσσινο","en":"Orange · Cranberry · Pineapple · Apple · Sourcherry","de":"Orange · Cranberry · Ananas · Apfel · Sauerkirsche","fr":"Orange · Canneberge · Ananas · Pomme · Griotte","it":"Arancia · Mirtillo Rosso · Ananas · Mela · Amarena"}'::jsonb, 3.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 3);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Milkshake","en":"Milkshake"}'::jsonb, '{"el":"Βανίλια · Σοκολάτα · Φράουλα · Φυστίκι · Μπανάνα","en":"Vanilla · Chocolate · Strawberry · Pistachio · Banana","de":"Vanille · Schokolade · Erdbeere · Pistazie · Banane","fr":"Vanille · Chocolat · Fraise · Pistache · Banane","it":"Vaniglia · Cioccolato · Fragola · Pistacchio · Banana"}'::jsonb, 5.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 4);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γρανίτες","en":"Granitas","de":"Granitas","fr":"Granités","it":"Granite"}'::jsonb, '{"el":"Μπλούμπερι · Μάνγκο · Φράουλα","en":"Blueberry · Mango · Strawberry","de":"Blaubeere · Mango · Erdbeere","fr":"Myrtille · Mangue · Fraise","it":"Mirtillo · Mango · Fragola"}'::jsonb, 5, '[]'::jsonb, NULL, '{}'::text[], true, false, 5);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γλυκιά Απόλαυση","en":"Sweet Delight","de":"Süßer Genuss","fr":"Délice Sucré","it":"Dolce Delizia"}'::jsonb, '{"el":"Ροδάκινο · Φράουλα · Μπανάνα · Βατόμουρο · Κακάο","en":"Peach · Strawberry · Banana · Blackberry · Cocoa","de":"Pfirsich · Erdbeere · Banane · Brombeere · Kakao","fr":"Pêche · Fraise · Banane · Mûre · Cacao","it":"Pesca · Fragola · Banana · Mora · Cacao"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 6);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Αποτοξίνωση & Λάμψη","en":"Detox & Glow","de":"Detox & Ausstrahlung","fr":"Détox & Éclat","it":"Disintossicante"}'::jsonb, '{"el":"Ανανάς · Μάνγκο · Πιπερόριζα · Lime · Κουρκουμάς","en":"Pineapple · Mango · Ginger · Lime · Turmeric","de":"Ananas · Mango · Ingwer · Limette · Kurkuma","fr":"Ananas · Mangue · Gingembre · Citron Vert · Curcuma","it":"Ananas · Mango · Zenzero · Lime · Curcuma"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 7);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ενέργεια & Superfood","en":"Energy & Superfood","de":"Superfood & Energie","fr":"Super-aliment & Énergie","it":"Superfood & Energia"}'::jsonb, '{"el":"Αβοκάντο · Αχλάδι · Πράσινο Μήλο · Σπανάκι · Σπιρουλίνα","en":"Avocado · Pear · Green Apple · Spinach · Spirulina","de":"Avocado · Birne · Grüner Apfel · Spinat · Spirulina","fr":"Avocat · Poire · Pomme Verte · Épinards · Spiruline","it":"Avocado · Pera · Mela Verde · Spinaci · Spirulina"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 8);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Fitness & Ίνες","en":"Fitness & Fiber","de":"Fitness & Ballaststoffe","fr":"Fitness & Fibres","it":"Fitness & Fibre"}'::jsonb, '{"el":"Ακτινίδιο · Δαμάσκηνο · Μήλο · Κανέλα · Σπόροι Chia","en":"Kiwi · Plum · Apple · Cinnamon · Chia Seed","de":"Kiwi · Pflaume · Apfel · Zimt · Chiasamen","fr":"Kiwi · Prune · Pomme · Cannelle · Graines de Chia","it":"Kiwi · Prugna · Mela · Cannella · Semi di Chia"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 9);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Απόλυτη Ενυδάτωση","en":"Ultra Hydration","de":"Hydratation","fr":"Hydratation Élevée","it":"Idratazione Profonda"}'::jsonb, '{"el":"Πεπόνι · Φράουλα · Δυόσμος","en":"Melon · Strawberry · Spearmint","de":"Melone · Erdbeere · Grüne Minze","fr":"Melon · Fraise · Menthe Verte","it":"Melone · Fragola · Menta Verde"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 10);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Τροπική Αύρα","en":"Tropical Vibe","de":"Tropische Vibes","fr":"Ambiance Tropique","it":"Vibrazioni Tropicali"}'::jsonb, '{"el":"Παπάγια · Βερίκοκο · Βανίλια · Μπανάνα","en":"Papaya · Apricot · Vanilla · Banana","de":"Papaya · Aprikose · Vanille · Banane","fr":"Papaye · Abricot · Vanille · Banane","it":"Papaya · Albicocca · Vaniglia · Banana"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 11);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Αντιοξειδωτικό","en":"Antioxidant Boost","de":"Antioxidantien-Boost","fr":"Antioxydant Boost","it":"Antiossidante Boost"}'::jsonb, '{"el":"Φρούτα του Δάσους · Πράσινο Μήλο · Μύρτιλο","en":"Forest Fruit · Green Apple · Blueberry","de":"Waldfrüchte · Grüner Apfel · Blaubeere","fr":"Fruits des Bois · Pomme Verte · Myrtille","it":"Frutti di Bosco · Mela Verde · Mirtillo"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 12);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φρέσκα Βότανα","en":"Fresh & Herbal","de":"Frisch & Kräuter","fr":"Frais & Herbes","it":"Fresco & Erbaceo"}'::jsonb, '{"el":"Φράουλα · Ροδάκινο · Πλατύφυλλος Βασιλικός","en":"Strawberry · Peach · Broadleaf Basil","de":"Erdbeere · Pfirsich · Breitblättriges Basilikum","fr":"Fraise · Pêche · Basilic à Grandes Feuilles","it":"Fragola · Pesca · Basilico a Foglie Larghe"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 13);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Υψηλή Πρωτεΐνη","en":"High Protein","de":"Proteintraum","fr":"Riche en Protéines","it":"Proteico"}'::jsonb, '{"el":"Φυστικοβούτυρο · Αβοκάντο · Μπανάνα · Γκρανόλα Ολικής Άλεσης με Μέλι","en":"Peanut Butter · Avocado · Banana · Wholemeal Granola with Honey","de":"Erdnussbutter · Avocado · Banane · Vollkorn-Granola mit Honig","fr":"Beurre de Cacahuète · Avocat · Banane · Granola Complet au Miel","it":"Burro di Arachidi · Avocado · Banana · Granola Integrale con Miele"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 14);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γεύση Γλυκού","en":"Dessert Style","de":"Dessert-Stil","fr":"Façon Dessert","it":"Stile Dessert"}'::jsonb, '{"el":"Μαύρο Φραγκοστάφυλο · Μπανάνα · Lime · Μπισκότο","en":"Black Currant · Banana · Lime · Biscuit","de":"Schwarze Johannisbeere · Banane · Limette · Keks","fr":"Cassis · Banane · Citron Vert · Biscuit","it":"Ribes Nero · Banana · Lime · Biscotto"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 15);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Γλυκιά Αμαρτία","en":"Cheat Day Sweet","de":"Kleine Sünde","fr":"Péché Mignon","it":"Peccato di Gola"}'::jsonb, '{"el":"Μπανάνα · Φράουλα · Λευκή Σοκολάτα · Μπισκότο Κακάο","en":"Banana · Strawberry · White Chocolate · Cocoa Biscuit","de":"Banane · Erdbeere · Weiße Schokolade · Kakaokeks","fr":"Banane · Fraise · Chocolat Blanc · Biscuit au Cacao","it":"Banana · Fragola · Cioccolato Bianco · Biscotto al Cacao"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 16);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Κρεμώδης Απόλαυση","en":"Creamy Delight","de":"Cremiger Genuss","fr":"Délice Crémeux","it":"Delizia Cremosa"}'::jsonb, '{"el":"Μπισκότο · Μπανάνα · Καραμέλα","en":"Biscuit · Banana · Caramel","de":"Keks · Banane · Karamell","fr":"Biscuit · Banane · Caramel","it":"Biscotto · Banana · Caramello"}'::jsonb, 6, '[]'::jsonb, NULL, '{}'::text[], true, false, 17);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Αναψυκτικά","en":"Soft Drinks","de":"Erfrischungsgetränke","fr":"Boissons Gazeuses","it":"Bibite"}'::jsonb, '{"el":"Coca-Cola (Κανονική · Zero) · Fanta (Πορτοκαλάδα · Λεμονάδα) · Sprite · Soda Water · Tonic Water · Bitter Lemon · Ginger Beer","en":"Coca-Cola (Regular · Zero) · Fanta (Orange · Lemonade) · Sprite · Soda Water · Tonic Water · Bitter Lemon","de":"Coca-Cola (Normal · Zero) · Fanta (Orange · Zitrone) · Sprite · Soda Water · Tonic Water · Bitter Lemon","fr":"Coca-Cola (Classique · Zero) · Fanta (Orange · Limonade) · Sprite · Soda · Tonic · Bitter Lemon","it":"Coca-Cola (Classica · Zero) · Fanta (Arancia · Limonata) · Sprite · Soda · Acqua Tonica · Bitter Lemon"}'::jsonb, 3.2, '[]'::jsonb, 'cocacola.png', '{}'::text[], true, false, 18);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Σόδα Ροζ Γκρέιπφρουτ","en":"Pink Grapefruit Soda","de":"Rosa Grapefruitsoda","fr":"Soda au Pamplemousse Rose","it":"Soda al Pompelmo Rosa"}'::jsonb, '{}'::jsonb, 3.5, '[]'::jsonb, NULL, '{}'::text[], true, false, 19);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Φυσικό Μεταλλικό Νερό","en":"Still Water","de":"Stilles Wasser","fr":"Eau Minérale Naturelle","it":"Acqua Minerale Naturale"}'::jsonb, '{"el":"0.5L · 1.0L","en":"0.5L · 1.0L"}'::jsonb, 0.5, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":0.5},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":2}]'::jsonb, NULL, '{}'::text[], true, false, 20);
    INSERT INTO public.menu_items (category_id, name, description, price, variants, image_url, badges, is_visible, is_sold_out, sort_order) VALUES (cat_uuid, '{"el":"Ανθρακούχο Νερό","en":"Sparkling Water","de":"Sprudelwasser","fr":"Eau Pétillante","it":"Acqua Frizzante"}'::jsonb, '{"el":"0.5L · 1.0L","en":"0.5L · 1.0L"}'::jsonb, 3.5, '[{"label":{"el":"Κανονικό / 1η επιλογή","en":"Regular / Option 1"},"price":3.5},{"label":{"el":"Μεγάλο / Επιλογή 2","en":"Large / Option 2"},"price":5}]'::jsonb, NULL, '{}'::text[], true, false, 21);
  END IF;

END $$;

-- supabase_update_v2.sql
-- ============================================================================
-- SALOON BEACHBAR — V2 MIGRATION (Public Photo Bucket + Subcategories + Extras)
-- Run this in Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Ensure menu-images Storage bucket is PUBLIC so uploaded photos load on the website
UPDATE storage.buckets SET public = true WHERE id = 'menu-images';

-- 2. Add Category-level Extras (e.g. Main Courses: Add Sauce +2.00)
ALTER TABLE public.menu_categories
  ADD COLUMN IF NOT EXISTS extras JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Add Product-level Subcategory (e.g. Smoothies inside Beverages) and Extras/Flavors
ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS subcategory JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS extras JSONB NOT NULL DEFAULT '[]'::jsonb;


-- supabase_migrate_v3.sql
-- ============================================================================
-- SALOON BEACHBAR — V3 MIGRATION
-- Hierarchy: Category (= Tab) -> Subcategory (= Section inside Tab) -> Product
-- Run this in Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Create menu_subcategories table
CREATE TABLE IF NOT EXISTS public.menu_subcategories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.menu_categories(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'fa-utensils',
  name JSONB NOT NULL DEFAULT '{}'::jsonb,
  extras JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(category_id, slug)
);

ALTER TABLE public.menu_subcategories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read menu_subcategories" ON public.menu_subcategories;
CREATE POLICY "Public read menu_subcategories" ON public.menu_subcategories FOR SELECT USING (true);
DROP POLICY IF EXISTS "Auth insert menu_subcategories" ON public.menu_subcategories;
CREATE POLICY "Auth insert menu_subcategories" ON public.menu_subcategories FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Auth update menu_subcategories" ON public.menu_subcategories;
CREATE POLICY "Auth update menu_subcategories" ON public.menu_subcategories FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Auth delete menu_subcategories" ON public.menu_subcategories;
CREATE POLICY "Auth delete menu_subcategories" ON public.menu_subcategories FOR DELETE TO authenticated USING (true);

-- 2. Add subcategory_id to menu_items
ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS subcategory_id UUID REFERENCES public.menu_subcategories(id) ON DELETE SET NULL;

-- 3. Ensure menu-images bucket is public
UPDATE storage.buckets SET public = true WHERE id = 'menu-images';

-- 4. Migrate existing 8 Food categories into 1 "Menu" Category (s_temp) + 8 Subcategories
--    and migrate 3 Wine categories into 1 "Wine List" Category (d2) + 3 Subcategories
DO $$
DECLARE
  food_tab_id UUID;
  wine_tab_id UUID;
  old_cat RECORD;
  new_sub_id UUID;
BEGIN
  -- Ensure Food "Menu" tab exists
  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('s_temp', 'food', 'fa-utensils', '{"el":"Μενού","en":"Menu","de":"Menü","fr":"Menu","it":"Menu"}'::jsonb, true, 1)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO food_tab_id;

  FOR old_cat IN
    SELECT * FROM public.menu_categories
    WHERE mode = 'food' AND slug <> 's_temp'
    ORDER BY sort_order
  LOOP
    INSERT INTO public.menu_subcategories (category_id, slug, icon, name, extras, is_visible, sort_order)
    VALUES (food_tab_id, old_cat.slug, old_cat.icon, old_cat.name, COALESCE(old_cat.extras, '[]'::jsonb), old_cat.is_visible, old_cat.sort_order)
    ON CONFLICT (category_id, slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO new_sub_id;

    UPDATE public.menu_items
    SET category_id = food_tab_id, subcategory_id = new_sub_id
    WHERE category_id = old_cat.id;

    DELETE FROM public.menu_categories WHERE id = old_cat.id;
  END LOOP;

  -- Ensure Drinks "Wine List" tab (d2) exists
  INSERT INTO public.menu_categories (slug, mode, icon, name, is_visible, sort_order)
  VALUES ('d2', 'drinks', 'fa-wine-bottle', '{"el":"Λίστα Κρασιών","en":"Wine List","de":"Weinkarte","fr":"Carte des Vins","it":"Carta dei Vini"}'::jsonb, true, 2)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO wine_tab_id;

  FOR old_cat IN
    SELECT * FROM public.menu_categories
    WHERE slug IN ('d2-white', 'd2-rose', 'd2-red')
    ORDER BY sort_order
  LOOP
    INSERT INTO public.menu_subcategories (category_id, slug, icon, name, extras, is_visible, sort_order)
    VALUES (wine_tab_id, old_cat.slug, old_cat.icon, old_cat.name, COALESCE(old_cat.extras, '[]'::jsonb), old_cat.is_visible, old_cat.sort_order)
    ON CONFLICT (category_id, slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO new_sub_id;

    UPDATE public.menu_items
    SET category_id = wine_tab_id, subcategory_id = new_sub_id
    WHERE category_id = old_cat.id;

    DELETE FROM public.menu_categories WHERE id = old_cat.id;
  END LOOP;
END $$;


-- supabase_studio_v4.sql
-- Run once after V3 with a database administrator, then assign the first owner
-- by Auth UUID as described in MENU-ADMIN.md. No account is automatically trusted.

create schema if not exists saloon;
revoke all on schema saloon from public, anon, authenticated;
create table if not exists saloon.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check(role in ('owner','colleague'))
);
create table if not exists saloon.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check(length(trim(name)) between 1 and 64),
  draft jsonb not null, published jsonb, revision int not null default 1,
  active_from timestamptz, updated timestamptz not null default now()
);
create table if not exists saloon.history (
  id bigint generated always as identity primary key,
  collection uuid not null references saloon.collections,
  snapshot jsonb not null, note text not null, created timestamptz not null default now(),
  author uuid default auth.uid()
);
create table if not exists saloon.metrics (
  collection uuid references saloon.collections, hour timestamptz not null,
  kind text not null, label text not null, hits bigint not null default 0,
  primary key(collection,hour,kind,label)
);

-- Preserve the existing menu exactly once, including any custom translations.
do $$
declare initial jsonb; first_id uuid;
begin
  if not exists(select from saloon.collections) then
    select jsonb_build_object(
      'languages',(select jsonb_agg(l order by sort_order,code) from public.languages l),
      'settings',(select to_jsonb(s) from public.site_settings s where id=1),
      'texts',coalesce((select jsonb_agg(t order by key) from public.site_texts t),'[]'),
      'categories',coalesce((select jsonb_agg(c order by sort_order,id) from public.menu_categories c),'[]'),
      'subcategories',coalesce((select jsonb_agg(s order by sort_order,id) from public.menu_subcategories s),'[]'),
      'items',coalesce((select jsonb_agg(i order by sort_order,id) from public.menu_items i),'[]'),
      'combos',coalesce((select jsonb_agg(c order by sort_order,id) from public.discover_combos c),'[]')
    ) into initial;
    if initial->>'settings' is null or initial->>'languages' is null then raise exception 'Missing V3 settings or languages'; end if;
    insert into saloon.collections(name,draft,published,active_from)
      values('Winter',initial,initial,now()) returning id into first_id;
    insert into saloon.history(collection,snapshot,note) values(first_id,initial,'Original V3 menu');
  end if;
end $$;

-- Existing tables remain intact as a backup. The V4 app writes via restricted functions only.
revoke insert,update,delete,truncate on public.languages,public.site_settings,public.site_texts,
  public.menu_categories,public.menu_subcategories,public.menu_items,public.discover_combos from public,anon,authenticated;
do $$
begin
  if to_regclass('public.quiz_questions') is not null then
    revoke insert,update,delete,truncate on public.quiz_questions from public,anon,authenticated;
  end if;
end $$;

create or replace function public.saloon_role() returns text
language sql stable security definer set search_path='' as $$
 select role from saloon.staff where user_id=auth.uid()
$$;
create or replace function saloon.active_id() returns uuid
language sql stable set search_path='' as $$
 select id from saloon.collections where active_from<=now() and published is not null
 order by active_from desc, id limit 1
$$;
create or replace function public.saloon_live() returns jsonb
language sql stable security definer set search_path='' as $$
 select published || jsonb_build_object('collectionId',id) from saloon.collections where id=saloon.active_id()
$$;

-- Staff can only change a boolean on an existing live product.
create or replace function public.saloon_stock(menu_id uuid, product_id text, sold boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m saloon.collections; pos int; dpos int;
begin
  if coalesce(public.saloon_role(),'') not in ('owner','colleague') or sold is null then raise exception 'Staff access required'; end if;
  select * into m from saloon.collections where id=menu_id and id=saloon.active_id() for update;
  select ord-1 into pos from jsonb_array_elements(m.published->'items') with ordinality it(v,ord) where v->>'id'=product_id;
  if pos is null then raise exception 'Live product changed. Refresh first.'; end if;
  select ord-1 into dpos from jsonb_array_elements(m.draft->'items') with ordinality it(v,ord) where v->>'id'=product_id;
  if dpos is not null then m.draft=jsonb_set(m.draft,array['items',dpos::text,'is_sold_out'],to_jsonb(sold)); end if;
  update saloon.collections set draft=m.draft, revision=revision+1, updated=now(),
    published=jsonb_set(m.published,array['items',pos::text,'is_sold_out'],to_jsonb(sold)) where id=m.id;
end $$;

create or replace function public.saloon_studio(action text, menu_id uuid default null,
  expected int default null, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare m saloon.collections; selected uuid; doc jsonb; activation timestamptz; member uuid;
begin
  if public.saloon_role() is distinct from 'owner' then raise exception 'Owner access required'; end if;
  selected=coalesce(menu_id,saloon.active_id());
  select * into strict m from saloon.collections where id=selected for update;
  if action='staff' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'email',u.email,'role',s.role,'self',s.user_id=auth.uid()))
      from saloon.staff s join auth.users u on u.id=s.user_id),'[]');
  elsif action='access' then
    member=(payload->>'id')::uuid;
    if member=auth.uid() then raise exception 'You cannot change your own role'; end if;
    if payload->>'role'='remove' then delete from saloon.staff where user_id=member;
    else insert into saloon.staff values(member,payload->>'role') on conflict(user_id) do update set role=excluded.role; end if;
    return '{}';
  elsif action='metrics' then
    return coalesce((select jsonb_agg(r) from (select kind,label,sum(hits) as hits
      from saloon.metrics where collection=selected and hour >=
        (date_trunc('day',now() at time zone 'Europe/Athens') - (least(366,greatest(1,(payload->>'days')::int))-1)*interval '1 day') at time zone 'Europe/Athens'
        group by kind,label order by sum(hits) desc) r),'[]');
  elsif action<>'read' then
    if expected is distinct from m.revision then raise exception 'This menu changed elsewhere. Reload before editing again.'; end if;
    case action
    when 'copy' then
      doc=m.draft;
      if payload->>'empty'='true' then doc=doc||'{"categories":[],"subcategories":[],"items":[],"combos":[],"pairings":[],"events":[],"offers":[]}'::jsonb; end if;
      insert into saloon.collections(name,draft) values(trim(payload->>'name'),doc) returning id into selected;
    when 'rename' then update saloon.collections set name=trim(payload->>'name') where id=selected;
    when 'save' then
      doc=payload->'draft';
      if not coalesce(doc ?& array['items','categories','subcategories','languages','combos','texts','settings'],false)
        or not exists(select from jsonb_array_elements(doc->'languages') l where l->>'is_visible'='true')
        or (doc#>>'{settings,show_drinks_section}'='false' and doc#>>'{settings,show_food_section}'='false')
        then raise exception 'Incomplete menu'; end if;
      update saloon.collections set draft=doc where id=selected;
    when 'restore' then
      select snapshot into strict doc from saloon.history where collection=selected and id=(payload->>'id')::bigint;
      update saloon.collections set draft=doc where id=selected;
    when 'discard' then
      if m.published is null then raise exception 'No publication to restore'; end if;
      update saloon.collections set draft=m.published where id=selected;
    when 'publish' then
      insert into saloon.history(collection,snapshot,note) values(selected,m.draft,left(coalesce(payload->>'note','Published'),140));
      update saloon.collections set published=draft where id=selected;
    when 'activate','schedule' then
      if m.published is null then raise exception 'Publish a version first'; end if;
      activation=now();
      if action='schedule' then
        activation=(payload->>'at')::timestamp at time zone 'Europe/Athens';
        if selected=saloon.active_id() or activation is null or activation<=now() then raise exception 'Choose an inactive collection and a future time'; end if;
      end if;
      update saloon.collections set active_from=activation where id=selected;
    when 'cancel' then update saloon.collections set active_from=null where id=selected and active_from>now();
    else raise exception 'Unknown menu operation';
    end case;
    update saloon.collections set updated=now(),revision=revision+1 where id=selected;
  end if;
  return jsonb_build_object(
    'collections',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'revision',revision,
       'live',id=saloon.active_id(),'scheduled',case when active_from>now() then active_from end,
       'published',published is not null,'dirty',published is distinct from draft,'count',jsonb_array_length(draft->'items'),
       'updated',updated) order by name) from saloon.collections),
    'selected',selected,'published',(select published from saloon.collections where id=selected),
    'draft',(select draft from saloon.collections where id=selected),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note',note,'created',created) order by id desc)
      from saloon.history where collection=selected),'[]'));
end $$;

-- Only pre-defined event types and bounded labels are accepted. No raw search strings or visitor IDs.
create or replace function public.saloon_count(menu_id uuid, events jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare doc jsonb; e jsonb; k text; v text;
begin
  if menu_id is distinct from saloon.active_id() or jsonb_array_length(events)>40 then return; end if;
  select published into doc from saloon.collections where id=menu_id;
  if doc#>>'{settings,analytics}' is distinct from 'true' then return; end if;
  for e in select value from jsonb_array_elements(events) loop
    k=e->>'kind'; v=e->>'label';
    if not coalesce(case
      when k='item' then exists(select from jsonb_array_elements(doc->'items') i where i->>'id'=v)
      when k='category' then v='s0' or exists(select from jsonb_array_elements(doc->'categories') c where c->>'slug'=v)
      when k='language' then exists(select from jsonb_array_elements(doc->'languages') l where l->>'code'=v)
      when k in ('search','no_results') then v in ('vegan','vegetarian','gluten free','pizza','wine','burger','coffee','beer','cocktail','other')
      when k='area' then v in ('beach','bar','restaurant','direct')
      when k='quiz' then v in ('cocktail start','cocktail finish','pairing start','pairing finish')
      when k='activity' then v in ('visit','session','active minute')
      else false end,false) then continue; end if;
    insert into saloon.metrics values(menu_id,date_trunc('hour',now()),k,v,1)
      on conflict(collection,hour,kind,label) do update set hits=saloon.metrics.hits+1;
    if k='activity' and v='visit' then
      insert into saloon.metrics values(menu_id,date_trunc('hour',now()),'hour',to_char(now() at time zone 'Europe/Athens','HH24:00'),1)
        on conflict(collection,hour,kind,label) do update set hits=saloon.metrics.hits+1;
    end if;
  end loop;
end $$;

revoke all on function public.saloon_studio(text,uuid,int,jsonb),public.saloon_stock(uuid,text,boolean),
 public.saloon_role(), public.saloon_count(uuid,jsonb), public.saloon_live() from public,anon,authenticated;
grant execute on function public.saloon_studio(text,uuid,int,jsonb),public.saloon_stock(uuid,text,boolean),
 public.saloon_role() to authenticated;
grant execute on function public.saloon_count(uuid,jsonb),public.saloon_live() to anon,authenticated;

drop policy if exists "Auth write menu-images" on storage.objects;
drop policy if exists "Auth insert menu-images" on storage.objects;
drop policy if exists "Auth update menu-images" on storage.objects;
drop policy if exists "Auth delete menu-images" on storage.objects;
create policy "Auth insert menu-images" on storage.objects for insert to authenticated
  with check(bucket_id='menu-images' and public.saloon_role()='owner');
create policy "Auth update menu-images" on storage.objects for update to authenticated
  using(bucket_id='menu-images' and public.saloon_role()='owner') with check(bucket_id='menu-images' and public.saloon_role()='owner');
create policy "Auth delete menu-images" on storage.objects for delete to authenticated
  using(bucket_id='menu-images' and public.saloon_role()='owner');
notify pgrst,'reload schema';



-- supabase_catalog_v5.sql
-- After supabase_studio_v4.sql. Only drafts change. Review the prices before publishing.

do $$
declare
  groups jsonb := $groups$
[
  {"name":{"el":"Βότκα","en":"Vodka","de":"Vodka","fr":"Vodka","it":"Vodka"},"slug":"spirit-vodka","parent":"d4","layout":"spirits","icon":"fa-martini-glass","sort_order":1,"members":["smirnoff red","stolichnaya","absolut","russian standard","smirnoff north","ursus roter","belvedere","grey goose","ciroc","crystal head"]},
  {"name":{"el":"Τζιν","en":"Gin","de":"Gin","fr":"Gin","it":"Gin"},"slug":"spirit-gin","parent":"d4","layout":"spirits","icon":"fa-leaf","sort_order":2,"members":["bombay saphire","gordon's","gordon's pink","beefeater","tanqueray","tanqueray no10","monkey 47","hendrick's","g-vine","roku","opihr"]},
  {"name":{"el":"Ρούμι","en":"Rum","de":"Rum","fr":"Rhum","it":"Rum"},"slug":"spirit-rum","parent":"d4","layout":"spirits","icon":"fa-anchor","sort_order":3,"members":["artesano white","artesano dark aged","bacardi blanco","havana 3 anos","havana reserva","havana 7 anos","plantation","plantation pineapple","plantation o.f.t.d","plantation doubled aged","captain morgan","diplomatico reserva","matusalem reserva","el dorado 12 years","appleton estate 12 years","don pappa","sailor jerry spiced","dictador 12 years"]},
  {"name":{"el":"Ουίσκι","en":"Whiskey","de":"Whiskey","fr":"Whisky","it":"Whiskey"},"slug":"spirit-whiskey","parent":"d4","layout":"spirits","icon":"fa-whiskey-glass","sort_order":4,"members":["johnnie walker red","johnnie walker black 12","haig","ballantine's","dewars","famous grouse","cutty sark","jameson","buffalo trace","four roses","jack daniel's","southern comfort","lagavulin 16 years","dimple gold 15 years","glenfiddich 12 years","cardhu 12 years","chivas 12 years","bushmill's"]},
  {"name":{"el":"Τεκίλα & Μεζκάλ","en":"Tequila & Mezcal","de":"Tequila & Mezkal","fr":"Tequila & Mezcal","it":"Tequila & Mezcal"},"slug":"spirit-tequila","parent":"d4","layout":"spirits","icon":"fa-sun","sort_order":5,"members":["jose cuervo blanco","jose cuervo reposado","el patron premium blanco","el patron anejo","olmega fusion dark chocolate","ocho blanco","don ramon joven","san cosmo"]},
  {"name":{"el":"Απεριτίβο & Βερμούτ","en":"Aperitivo & Vermouth","de":"Aperitivo & Vermouth","fr":"Apéritif & Vermouth","it":"Aperitivo & Vermouth"},"slug":"spirit-aperitivo","parent":"d4","layout":"spirits","icon":"fa-wine-glass","sort_order":6,"members":["carpano antica formula","martini bianco","martini rosso","martini dry","ottos athens vermouth","gozio amaretto","campari bitter","fernet branca","disaronno","aperol aperitivo","amaro montenegro"]},
  {"name":{"el":"Λικέρ & Μπράντι","en":"Liqueurs & Brandy","de":"Likör & Brandy","fr":"Liqueurs & Brandy","it":"Liquori & Brandy"},"slug":"spirit-liqueur","parent":"d4","layout":"spirits","icon":"fa-wine-bottle","sort_order":7,"members":["italicus","cointreau","batida de coco","skinos","passoa","malibu","tia maria","bailey's","drambuie","apple sourz","pisang ambon","sambuca black","sambuca blanco","limoncello","frangelico","jagermeister","metaxa 3","metaxa 5","metaxa 7","hennessy"]},
  {"name":{"en":"Smoothies","el":"Smoothies","de":"Smoothies","fr":"Smoothies","it":"Smoothies"},"parent":"d6","layout":"smoothies","icon":"fa-blender","slug":"beverage-smoothies","sort_order":1,"members":["sweet delight","detox & glow","energy & superfood","fitness & fiber","ultra hydration","tropical vibe","antioxidant boost","fresh & herbal","high protein","dessert style","cheat day sweet","creamy delight"]},
  {"name":{"en":"Signature Cocktails","el":"Signature Cocktails","fr":"Cocktails signatures","it":"Cocktail signature","de":"Signature Cocktails"},"parent":"d1","layout":"signature","icon":"fa-star","slug":"cocktail-signature","sort_order":1},
  {"name":{"en":"Classics","el":"Κλασικά","fr":"Classiques","it":"Classici","de":"Klassiker"},"parent":"d1","layout":"list","icon":"fa-martini-glass-citrus","slug":"cocktail-classics","sort_order":2}
]
$groups$;
  signatures jsonb := $cards$
[
  {"name":{"en":"BEHIND HER EYES","el":"BEHIND HER EYES"},"description":{"el":"Μαύρο Ρούμι • Λάιμ • Χυμός Ανανά • Πουρές Φρούτων Πάθους • Σιρόπι Πικραμύγδαλο • Angostura Bitters","en":"Black Rum • Lime • Pineapple Juice • Passion Fruit Puree • Orgeat Syrup • Angostura Bitters","de":"Schwarzer Rum • Limette • Ananassaft • Passionsfruchtpüree • Orgeat-Sirup • Angostura Bitters","fr":"Rhum Brun • Lime • Jus d'Ananas • Purée de Fruits de la Passion • Sirop d'Orgeat • Angostura Bitters","it":"Rum Scuro • Lime • Succo d'Ananas • Purea di Frutto della Passione • Sciroppo d'Orzata • Angostura Bitters"},"taste":{"el":"ΓΛΥΚΟ & ΤΡΟΠΙΚΟ","en":"SWEET & TROPICAL","de":"SÜß & TROPISCH","fr":"DOUX & TROPICAL","it":"DOLCE & TROPICALE"},"icon_url":"behind_her_eyes.png","image_url":"spotlight_behind_her_eyes.png","price":12,"sort_order":1},
  {"name":{"en":"TRUTH OR DARE","el":"TRUTH OR DARE"},"description":{"el":"Τεκίλα Λευκή • Aperol • Αγαύη • Λάιμ • Grapefruit Bitters • Ροζ Σόδα Grapefruit","en":"Tequila Blanco • Aperol • Agave • Lime • Grapefruit Bitters • Pink Grapefruit Soda","de":"Tequila Blanco • Aperol • Agave • Limette • Grapefruit Bitters • Rosa Grapefruitsoda","fr":"Tequila Blanco • Aperol • Agave • Lime • Grapefruit Bitters • Soda de Pamplemousse Rose","it":"Tequila Blanco • Aperol • Agave • Lime • Grapefruit Bitters • Soda al Pompelmo Rosa"},"taste":{"el":"ΓΛΥΚΟΠΙΚΡΟ & ΚΙΤΡΩΔΕΣ","en":"BITTERSWEET & CITRUSY","de":"SÜß-BITTER & ZITRUSIG","fr":"AMER-DOUX & CITRONNÉ","it":"AMARO-DOLCE & AGRUMATO"},"icon_url":"truth_or_dare.png","price":10,"sort_order":2},
  {"name":{"en":"WHITE O'HARA","el":"WHITE O'HARA"},"description":{"el":"Τζιν • Λάιμ • Τριαντάφυλλο • Μανταρίνι • Bitters Περγαμόντο","en":"Gin • Lime • Rose • Mandarin • Bergamot Bitters","de":"Gin • Limette • Rose • Mandarine • Bergamot Bitters","fr":"Gin • Lime • Rose • Mandarine • Bergamot Bitters","it":"Gin • Lime • Rosa • Mandarino • Bergamot Bitters"},"taste":{"el":"ΑΝΘΙΚΟ & ΕΛΑΦΡΥ","en":"FLORAL & LIGHT","de":"BLUMIG & LEICHT","fr":"FLORAL & LÉGER","it":"FLOREALE & LEGGERO"},"icon_url":"white_ohara.png","price":10,"sort_order":3},
  {"name":{"en":"NETFLIX N' CHILL","el":"NETFLIX N' CHILL"},"description":{"el":"Βότκα • Αλατισμένη Καραμέλα • Ποπκόρν • Ανανάς","en":"Vodka • Salted Caramel • Popcorn • Pineapple","de":"Wodka • Gesalzenes Karamell • Popcorn • Ananas","fr":"Vodka • Caramel Salé • Popcorn • Ananas","it":"Vodka • Caramello Salato • Popcorn • Ananas"},"taste":{"el":"ΓΛΥΚΟ & ΚΡΕΜΩΔΕΣ","en":"SWEET & CREAMY","de":"SÜß & CREMIG","fr":"DOUX & CRÉMEUX","it":"DOLCE & CREMOSO"},"icon_url":"netflix_n_chill.png","price":11,"sort_order":4},
  {"name":{"en":"NEW ZEALAND","el":"NEW ZEALAND"},"description":{"el":"Τζιν • Ακτινίδιο • Αγγούρι • Λεβάντα • Λάιμ • Ασπράδι Αυγού • Bitters Σέλινο","en":"Gin • Kiwi • Cucumber • Lavender • Lime • Egg White • Celery Bitters","de":"Gin • Kiwi • Gurke • Lavendel • Limette • Eiweiß • Sellerie Bitters","fr":"Gin • Kiwi • Concombre • Lavande • Lime • Blanc d'Œuf • Céleri Bitters","it":"Gin • Kiwi • Cetriolo • Lavanda • Lime • Albume • Celery Bitters"},"taste":{"el":"ΔΡΟΣΕΡΟ & ΒΟΤΑΝΙΚΟ","en":"FRESH & BOTANICAL","de":"FRISCH & BOTANISCH","fr":"FRAIS & BOTANIQUE","it":"FRESCO & BOTANICO"},"icon_url":"new_zealand.png","price":11,"sort_order":5},
  {"name":{"en":"LIGHT IT UP","el":"LIGHT IT UP"},"description":{"el":"Ουίσκι Bourbon • Φρέσκο Ροδάκινο • Tia Maria • Σιρόπι Βανίλια","en":"Bourbon Whiskey • Fresh Peach • Tia Maria • Vanilla Syrup","de":"Bourbon Whiskey • Frischer Pfirsich • Tia Maria • Vanillesirup","fr":"Whiskey Bourbon • Pêche Fraîche • Tia Maria • Sirop de Vanille","it":"Bourbon Whiskey • Pesca Fresca • Tia Maria • Sciroppo di Vaniglia"},"taste":{"el":"ΠΛΟΥΣΙΟ & ΚΑΠΝΙΣΤΟ","en":"RICH & SMOKY","de":"REICH & RAUCHIG","fr":"RICHE & FUMÉ","it":"RICCO & AFFUMICATO"},"icon_url":"light_it_up.png","price":11,"sort_order":6},
  {"name":{"en":"FEELS LIKE SUMMER","el":"FEELS LIKE SUMMER"},"description":{"el":"Τζιν • Καρπούζι • Λάιμ • Αγαύη • Μέλι","en":"Gin • Watermelon • Lime • Agave • Honey","de":"Gin • Wassermelone • Limette • Agave • Honig","fr":"Gin • Pastèque • Lime • Agave • Miel","it":"Gin • Anguria • Lime • Agave • Miele"},"taste":{"el":"ΕΛΑΦΡΥ & ΦΡΟΥΤΩΔΕΣ","en":"LIGHT & FRUITY","de":"LEICHT & FRUCHTIG","fr":"LÉGER & FRUITÉ","it":"LEGGERO & FRUTTATO"},"icon_url":"feels_like_summer.png","price":11,"sort_order":7},
  {"name":{"en":"BITE MY COOKIE","el":"BITE MY COOKIE"},"description":{"el":"Μαύρο Ρούμι • Tia Maria • Αλατισμένη Καραμέλα • Μπισκότο Σοκολάτας • Espresso • Bitters Σοκολάτας","en":"Dark Rum • Tia Maria • Salted Caramel • Choco Cookie • Espresso • Choco Bitters","de":"Schwarzer Rum • Tia Maria • Gesalzenes Karamell • Schokoladenkeks • Espresso • Schokoladen Bitters","fr":"Rhum Brun • Tia Maria • Caramel Salé • Cookie au Chocolat • Espresso • Bitters au Chocolat","it":"Rum Scuro • Tia Maria • Caramello Salato • Biscotto al Cioccolato • Espresso • Choco Bitters"},"taste":{"el":"ΓΛΥΚΟ & ΕΠΙΔΟΡΠΙΟ","en":"SWEET DESSERT","de":"SÜß & DESSERT","fr":"DOUX DESSERT","it":"DOLCE DESSERT"},"icon_url":"bite_my_cookie.png","price":12,"sort_order":8},
  {"name":{"en":"TEDDY BEAR","el":"TEDDY BEAR"},"description":{"el":"Βότκα • Chambord • Λάιμ • Cranberry • Τσιχλόφουσκα • Ασπράδι Αυγού","en":"Vodka • Chambord • Lime • Cranberry • Bubblegum • Egg White","de":"Wodka • Chambord • Limette • Cranberry • Kaugummi • Eiweiß","fr":"Vodka • Chambord • Lime • Canneberge • Bubblegum • Blanc d'Œuf","it":"Vodka • Chambord • Lime • Mirtillo Rosso • Bubblegum • Albume"},"taste":{"el":"ΓΛΥΚΟ & ΒΕΛΟΥΔΙΝΟ","en":"SWEET & VELVETY","de":"SÜß & SAMTIG","fr":"DOUX & VELOUTÉ","it":"DOLCE & VELLUTATO"},"icon_url":"teddy_bear.png","price":11,"sort_order":9},
  {"name":{"en":"MASTIHA-RI","el":"MASTIHA-RI"},"description":{"el":"Βότκα • Μαστίχα • Λάιμ • Καρύδα • Falernum • Δυόσμος","en":"Vodka • Masticha • Lime • Coconut • Falernum • Mint","de":"Wodka • Mastix • Limette • Kokos • Falernum • Minze","fr":"Vodka • Mastiha • Lime • Noix de Coco • Falernum • Menthe","it":"Vodka • Mastiha • Lime • Cocco • Falernum • Menta"},"taste":{"el":"ΑΡΩΜΑΤΙΚΟ & ΔΡΟΣΕΡΟ","en":"AROMATIC & REFRESHING","de":"AROMATISCH & ERFRISCHEND","fr":"AROMATIQUE & RAFRAÎCHISSANT","it":"AROMATICO & RINFRESCANTE"},"icon_url":"mastiha-ri.png","price":11,"sort_order":10},
  {"name":{"en":"SPICY GENTLEMAN","el":"SPICY GENTLEMAN"},"description":{"el":"Τεκίλα Λευκή • Λάιμ • Italicus • Ανανάς • Φρούτα του Πάθους • Τσίλι • Tabasco","en":"Tequila Blanco • Lime • Italicus • Pineapple • Passion Fruit • Chili • Tabasco","de":"Tequila Blanco • Limette • Italicus • Ananas • Passionsfrucht • Chili • Tabasco","fr":"Tequila Blanco • Lime • Italicus • Ananas • Fruits de la Passion • Chili • Tabasco","it":"Tequila Blanco • Lime • Italicus • Ananas • Frutto della Passione • Peperoncino • Tabasco"},"taste":{"el":"ΠΙΚΑΝΤΙΚΟ & ΕΞΩΤΙΚΟ","en":"SPICY & EXOTIC","de":"WÜΡΖΙΓ & EXOTISCH","fr":"ÉPICÉ & EXOTIQUE","it":"SPEZIATO & ESOTICO"},"icon_url":"spicy_gentleman.png","price":11,"sort_order":11}
]
$cards$;
  m saloon.collections;
  doc jsonb; spec jsonb; section jsonb; parent jsonb; drink jsonb;
  sections jsonb; products jsonb;
  existing jsonb; target text; parent_id text; drink_name text;
begin
  for m in select * from saloon.collections for update loop
    doc := m.draft;
    if doc->>'catalog_version' = '5' then continue; end if;
    sections := doc->'subcategories';
    products := doc->'items';
    for spec in select value from jsonb_array_elements(groups) loop
      select c into parent from jsonb_array_elements(doc->'categories') c
        where c->>'mode'='drinks' and c->>'slug'=spec->>'parent';
      if parent is null then continue; end if;
      parent_id := parent->>'id';
      select s into section from jsonb_array_elements(sections) s
        where s->>'category_id'=parent_id and (s->>'slug'=spec->>'slug'
          or lower(trim(s#>>'{name,en}'))=lower(spec#>>'{name,en}'))
        limit 1;
      if section is null then
        target := gen_random_uuid()::text;
        section := (spec-'members'-'parent') || jsonb_build_object(
          'id',target,'category_id',parent_id,'is_visible',true,'extras','[]'::jsonb);
        sections := sections || jsonb_build_array(section);
      else
        target := section->>'id';
        select jsonb_agg(case when s->>'id'=target then jsonb_build_object('layout',spec->>'layout')||s else s end order by n)
          into sections from jsonb_array_elements(sections) with ordinality t(s,n);
      end if;
      if spec->>'layout'='signature' then
        for drink in select value from jsonb_array_elements(signatures) loop
          drink_name := lower(drink#>>'{name,en}');
          select i into existing from jsonb_array_elements(products) i
            where i->>'category_id'=parent_id and lower(trim(i#>>'{name,en}'))=drink_name limit 1;
          if existing is null then
            products := products || jsonb_build_array(drink || jsonb_build_object(
              'id',gen_random_uuid(),'category_id',parent_id,'subcategory_id',target,
              'is_visible',true,'is_sold_out',false));
          else
            select jsonb_agg(case when i->>'id'=existing->>'id' then
              drink || jsonb_strip_nulls(i) || jsonb_build_object('subcategory_id',coalesce(i->>'subcategory_id',target))
              else i end order by n) into products
              from jsonb_array_elements(products) with ordinality t(i,n);
          end if;
        end loop;
      else
        select coalesce(jsonb_agg(case when i->>'category_id'=parent_id and i->>'subcategory_id' is null
          and (spec->>'slug'='cocktail-classics' or (spec->'members') ? lower(trim(i#>>'{name,en}')))
          then i || jsonb_build_object('subcategory_id',target) else i end order by n),'[]')
          into products from jsonb_array_elements(products) with ordinality t(i,n);
      end if;
    end loop;
    if sections is distinct from doc->'subcategories' or products is distinct from doc->'items' then
      select jsonb_agg(s order by (s->>'sort_order')::int,n) into sections
        from jsonb_array_elements(sections) with ordinality t(s,n);
      -- The original winter seed hides d1. Enable the requested tab in the draft only.
      doc := jsonb_set(doc,'{categories}',(select jsonb_agg(case when c->>'slug'='d1' and c->>'mode'='drinks'
        then c || '{"is_visible":true}'::jsonb else c end order by n)
        from jsonb_array_elements(doc->'categories') with ordinality t(c,n)));
      update saloon.collections set draft=doc || jsonb_build_object('catalog_version',5,
        'items',products,'subcategories',sections),revision=revision+1,updated=now() where id=m.id;
    end if;
  end loop;
end $$;
notify pgrst,'reload schema';



-- supabase_service_v6.sql
-- After V4 and V5. Enrich only matching draft wine records using the original menu.
-- Existing profile fields, prices, publication history and live menus are preserved.

do $$
declare m saloon.collections; revised jsonb;
begin
  for m in select * from saloon.collections for update loop
    with wine(product,detail,producer,origin,grape,sweetness) as (values
      ('Paraga','Malagouzia','Kyr Yianni Estate','Naoussa','Malagouzia',null),
      ('Neraides','Semi-Sweet White','Mparafakas Estate','Nemea',null,'Semi-sweet'),
      ('Karydies','Assyrtiko','Skevofilakas Winery','Kos','Assyrtiko',null),
      ('Samaropetra','Naoussa','Kyr Yianni Estate','Naoussa','Sauvignon Blanc',null),
      ('Plagios','Kavala','Biblia Chora Estate','Kavala','Chardonnay',null),
      ('Estate White','Malagouzia - Assyrtiko','Hatziemmanouil Winery','Kos','Malagouzia · Assyrtiko',null),
      ('Estate White','Malagouzia','Gerovassiliou Estate','Epanomi','Malagouzia',null),
      ('Santorini','Assyrtiko - Aidani - Athiri','Karamolegos Winery','Santorini','Assyrtiko · Aidani · Athiri',null),
      ('Paraga','Demi-Sec Rosé','Kyr Yianni Estate','Naoussa',null,'Demi-sec'),
      ('Treis Magisses','Semi-Sweet Rosé','Mparafakas Estate','Nemea',null,'Semi-sweet'),
      ('Lango Mello','Semi-Sweet Rosé','Petra Marinou Estate','Kos',null,'Semi-sweet'),
      ('Idylle','Dry Rosé','La Tour Melas','Achinos',null,'Dry'),
      ('Paraga','Dry Red','Kyr Yianni Estate','Naoussa',null,'Dry'),
      ('Neraides','Semi-Sweet Red','Mparafakas Estate','Nemea',null,'Semi-sweet'),
      ('Estate Red','Arma Viotias','Avantis Estate','Arma Viotias','Syrah',null),
      ('Estate Red','Kos','Hatziemmanouil Winery','Kos','Cab. Sauvignon · Syrah',null),
      ('Estate Red','Limnio','Gerovassiliou Estate','Epanomi','Syrah · Merlot · Limnio',null)
    )
    select coalesce(jsonb_agg(case when product is null then i else i || jsonb_build_object(
      'profile',jsonb_strip_nulls(jsonb_build_object('type','wine','producer',producer,'origin',origin,
        'grape',grape,'sweetness',sweetness,'importedDetail',detail))) end order by n),'[]')
    into revised from jsonb_array_elements(m.draft->'items') with ordinality t(i,n)
    left join wine on product=i#>>'{name,en}' and detail=i#>>'{description,en}' and not (i ? 'profile')
      and exists(select from jsonb_array_elements(m.draft->'categories') c
                 where c->>'slug'='d2' and c->>'id'=i->>'category_id');
    if revised is distinct from m.draft->'items' then
      update saloon.collections set draft=jsonb_set(draft,'{items}',revised),revision=revision+1,updated=now()
      where id=m.id;
    end if;
  end loop;
end $$;

create or replace function public.saloon_count(menu_id uuid, events jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare doc jsonb; e jsonb; k text; v text;
begin
  if menu_id is distinct from saloon.active_id() or jsonb_array_length(events)>40 then return; end if;
  select published into doc from saloon.collections where id=menu_id;
  if doc#>>'{settings,analytics}' is distinct from 'true' then return; end if;
  for e in select value from jsonb_array_elements(events) loop
    k=e->>'kind'; v=e->>'label';
    if not coalesce(case
      when k in ('item','deal','gallery','special','pair') then exists(select from jsonb_array_elements(doc->'items') i where i->>'id'=v)
      when k='category' then v='s0' or exists(select from jsonb_array_elements(doc->'categories') c where c->>'slug'=v)
      when k='language' then exists(select from jsonb_array_elements(doc->'languages') l where l->>'code'=v)
      when k in ('search','no_results') then v in ('vegan','vegetarian','gluten free','pizza','wine','burger','coffee','beer','cocktail','other')
      when k='area' then v in ('beach','bar','restaurant','direct')
      when k='quiz' then v in ('cocktail start','cocktail finish','pairing start','pairing finish')
      when k='activity' then v in ('visit','session','active minute')
      else false end,false) then continue; end if;
    insert into saloon.metrics values(menu_id,date_trunc('hour',now()),k,v,1)
      on conflict(collection,hour,kind,label) do update set hits=saloon.metrics.hits+1;
    if k='activity' and v='visit' then
      insert into saloon.metrics values(menu_id,date_trunc('hour',now()),'hour',to_char(now() at time zone 'Europe/Athens','HH24:00'),1)
        on conflict(collection,hour,kind,label) do update set hits=saloon.metrics.hits+1;
    end if;
  end loop;
end $$;

notify pgrst,'reload schema';



-- supabase_analytics_v7.sql
-- Optional after V6 for menu saves and exact product searches. Existing V7 installations already include these counters.

-- Preserve V6 counters. New counters accept only a known product ID.
create or replace function public.saloon_count(menu_id uuid, events jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare doc jsonb; e jsonb; k text; v text;
begin
  if menu_id is distinct from saloon.active_id() or jsonb_array_length(events)>40 then return; end if;
  select published into doc from saloon.collections where id=menu_id;
  if doc#>>'{settings,analytics}' is distinct from 'true' then return; end if;
  for e in select value from jsonb_array_elements(events) loop
    k=e->>'kind'; v=e->>'label';
    if not coalesce(case
      when k in ('item','deal','gallery','special','pair','save','search_item') then exists(select from jsonb_array_elements(doc->'items') i where i->>'id'=v)
      when k='category' then v='s0' or exists(select from jsonb_array_elements(doc->'categories') c where c->>'slug'=v)
      when k='language' then exists(select from jsonb_array_elements(doc->'languages') l where l->>'code'=v)
      when k in ('search','no_results') then v in ('vegan','vegetarian','gluten free','pizza','wine','burger','coffee','beer','cocktail','other')
      when k='area' then v in ('beach','bar','restaurant','direct')
      when k='quiz' then v in ('cocktail start','cocktail finish','pairing start','pairing finish')
      when k='activity' then v in ('visit','session','active minute')
      else false end,false) then continue; end if;
    insert into saloon.metrics values(menu_id,date_trunc('hour',now()),k,v,1)
      on conflict(collection,hour,kind,label) do update set hits=saloon.metrics.hits+1;
    if k='activity' and v='visit' then
      insert into saloon.metrics values(menu_id,date_trunc('hour',now()),'hour',to_char(now() at time zone 'Europe/Athens','HH24:00'),1)
        on conflict(collection,hour,kind,label) do update set hits=saloon.metrics.hits+1;
    end if;
  end loop;
end $$;

notify pgrst,'reload schema';



-- reservations
-- Run once in the existing Saloon Supabase project. No changes to menu tables.

create table public.reservation_staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
-- Revoking either permission immediately removes booking access.
create view public.reservation_operators as
  select s.user_id from saloon.staff s join public.reservation_staff r using (user_id)
  where s.role='owner';
revoke all on public.reservation_operators from public, anon, authenticated;
grant select on public.reservation_operators to service_role;

create table public.reservations (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  service_date date not null check (extract(month from service_date) between 4 and 10),
  slot text not null check (slot ~ '^(00|0[89]|1[0-9]|2[0-3]):00$'),
  kind text not null check (kind in ('Table','Sunbeds')),
  guests text not null check (guests in ('1','2','3','4','5','6+')),
  guest_name text not null,
  email text not null,
  phone text not null,
  notes text not null,
  lang text not null check (lang in ('en','el')),
  status text not null default 'pending'
    check (status in ('pending','confirmed','rejected','cancelled','completed','no_show')),
  follow_up text not null default 'none' check (follow_up in ('none','approved','skipped')),
  handled_by uuid,
  check (follow_up = 'none' or status = 'completed')
);
create index reservations_inbox on public.reservations(status,created_at desc);
create index reservations_day on public.reservations(service_date);
create index reservations_email on public.reservations(email,created_at desc);

-- The booking and its outbound mail are committed together.
create table public.reservation_emails (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  event text not null check (event in ('staff','received','confirmed','rejected','thank_you','cancelled')),
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  next_attempt timestamptz not null default now(),
  accepted_at timestamptz,
  provider_id text unique,
  delivery text check (delivery in ('delivered','delivery_delayed','bounced','failed','complained','suppressed')),
  delivery_at timestamptz,
  unique (reservation_id,event)
);
create index reservation_emails_ready on public.reservation_emails(next_attempt) where accepted_at is null;
create table public.reservation_limits (
  source text primary key,
  started_at timestamptz not null,
  requests integer not null
);

alter table public.reservation_staff enable row level security;
alter table public.reservations enable row level security;
alter table public.reservation_emails enable row level security;
alter table public.reservation_limits enable row level security;
revoke all on public.reservations, public.reservation_emails, public.reservation_staff, public.reservation_limits
  from public, anon, authenticated;
grant select,insert,update,delete on public.reservations, public.reservation_emails, public.reservation_staff, public.reservation_limits
  to service_role;

create function public.request_reservation(booking jsonb, source_hash text)
returns text language plpgsql set search_path = '' as $$
declare
  request_id uuid := (booking->>'id')::uuid;
  address text := booking->>'email';
  attempts integer;
begin
  -- Same browser retry after a timeout must not create another booking or email.
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  if exists(select from public.reservations where id=request_id) then return 'saved'; end if;
  delete from public.reservation_limits where started_at < now() - interval '1 hour';
  insert into public.reservation_limits as limits values (source_hash,now(),1)
    on conflict(source) do update set requests=limits.requests+1
    returning requests into attempts;
  if attempts > 15 then return 'limited'; end if;
  perform pg_advisory_xact_lock(hashtextextended(address, 1));
  -- A second press after a page reload can have a different request ID.
  if exists (select from public.reservations where email=address
      and service_date=(booking->>'date')::date and slot=booking->>'time'
      and kind=booking->>'reservationType' and guests=booking->>'guests'
      and guest_name=booking->>'name' and phone=booking->>'phone' and notes=booking->>'message'
      and status in ('pending','confirmed') and created_at > now()-interval '10 minutes')
    then return 'saved'; end if;
  if (select count(*) from public.reservations where email=address and created_at > now()-interval '1 hour') >= 3
    then return 'limited'; end if;

  insert into public.reservations
    (id,service_date,slot,kind,guests,guest_name,email,phone,notes,lang)
    values(request_id,(booking->>'date')::date,booking->>'time',booking->>'reservationType',
      booking->>'guests',booking->>'name',address,booking->>'phone',booking->>'message',booking->>'lang');
  insert into public.reservation_emails (reservation_id,event) values (request_id,'staff'),(request_id,'received');
  return 'saved';
end $$;

create function public.change_reservation(booking_id uuid, decision text, staff_id uuid)
returns text language plpgsql set search_path = '' as $$
declare
  booking public.reservations;
  arrival timestamptz;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then return 'forbidden'; end if;
  select * into booking from public.reservations where id=booking_id for update;
  if not found then return 'missing'; end if;
  arrival := ((booking.service_date + case when booking.slot='00:00' then 1 else 0 end)
              + booking.slot::time) at time zone 'Europe/Athens';

  if booking.status='pending' and decision in ('confirmed','rejected') then
    update public.reservations set status=decision where id=booking_id;
  elsif booking.status='confirmed' and decision in ('completed','no_show','cancelled') then
    if decision <> 'cancelled' and arrival > now() then return 'early'; end if;
    update public.reservations set status=decision where id=booking_id;
  elsif booking.status='completed' and booking.follow_up='none' and decision in ('thank_you','skip') then
    update public.reservations set follow_up=case when decision='thank_you' then 'approved' else 'skipped' end
      where id=booking_id;
  else
    return 'conflict';
  end if;
  update public.reservations set updated_at=now(),handled_by=staff_id where id=booking_id;
  if decision in ('confirmed','rejected','thank_you','cancelled') then
    insert into public.reservation_emails(reservation_id,event) values(booking_id,decision);
  end if;
  return 'saved';
end $$;

-- Return only one page. Pass customer details in the POST body, never the URL.
create function public.reservation_page(staff_id uuid, state_filter text, day_filter date, term text, page_number integer)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at desc,b.id desc),'[]'::jsonb)
  from (
    select r.*, coalesce((select jsonb_agg(jsonb_build_object(
      'event',e.event,'created_at',e.created_at,'accepted_at',e.accepted_at,
      'delivery',e.delivery,'attempts',e.attempts,'next_attempt',e.next_attempt) order by e.created_at,e.event)
      from public.reservation_emails e where e.reservation_id=r.id),'[]'::jsonb) reservation_emails
    from public.reservations r
    where exists(select from public.reservation_operators where user_id=staff_id)
      and (state_filter is null or r.status=state_filter)
      and (day_filter is null or r.service_date=day_filter)
      and (term='' or strpos(lower(r.guest_name),lower(term))>0 or strpos(lower(r.email),lower(term))>0
        or (term ~ '^[+0-9 ().-]+$' and term ~ '[0-9]' and
          strpos(regexp_replace(r.phone,'[^0-9]','','g'),regexp_replace(term,'[^0-9]','','g'))>0))
    order by r.created_at desc,r.id desc limit 31 offset greatest(0,least(page_number,10000))*30
  ) b;
$$;
revoke all on function public.reservation_page(uuid,text,date,text,integer) from public,anon,authenticated;
grant execute on function public.reservation_page(uuid,text,date,text,integer) to service_role;

-- A signed provider event can arrive before the send response is recorded.
create function public.record_reservation_delivery(message_id text, outcome text, event_time timestamptz)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.reservation_emails set delivery=outcome, delivery_at=event_time
    where provider_id=message_id and (delivery_at is null or delivery_at<event_time);
  return found or exists(select from public.reservation_emails where provider_id=message_id);
end $$;
revoke all on function public.record_reservation_delivery(text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_reservation_delivery(text,text,timestamptz) to service_role;

-- Lease the next jobs. Retried requests use the same provider idempotency key.
create function public.claim_reservation_mail(booking_id uuid default null)
returns table (job_id uuid, event_name text, booking jsonb)
language sql set search_path = '' as $$
  with ready as (
    select e.id from public.reservation_emails e
    join public.reservations r on r.id=e.reservation_id
    where (booking_id is null or e.reservation_id=booking_id)
      and e.accepted_at is null and e.attempts < 9 and e.next_attempt <= now()
      and e.created_at > now() - interval '23 hours'
      and (e.event not in ('received','staff') or r.status='pending')
      and (e.event <> 'confirmed' or r.status='confirmed')
    order by e.created_at, e.event
    limit 4 for update of e skip locked
  ), leased as (
    update public.reservation_emails e
    set attempts=attempts+1, next_attempt=now()+make_interval(mins=>least(180,2<<attempts))
    from ready where ready.id=e.id returning e.*
  )
  select l.id,l.event,to_jsonb(r) from leased l join public.reservations r on r.id=l.reservation_id;
$$;

revoke all on function public.request_reservation(jsonb,text), public.change_reservation(uuid,text,uuid),
  public.claim_reservation_mail(uuid) from public, anon, authenticated;
grant execute on function public.request_reservation(jsonb,text), public.change_reservation(uuid,text,uuid),
  public.claim_reservation_mail(uuid) to service_role;


-- After the menu migrations. Combined installations use the two dashboard migrations in order.

alter table saloon.staff drop constraint if exists staff_role_check;
alter table saloon.staff add constraint staff_role_check check(role in ('owner','colleague','reservations'));
create table if not exists saloon.activity (
  id bigint generated always as identity primary key,
  created timestamptz not null default clock_timestamp(),
  actor uuid, area text not null, summary text not null
);
revoke all on saloon.activity from public,anon,authenticated;

-- Describe changes without copying guest details, settings values or entire drafts to the log.
create or replace function saloon.draft_summary(previous jsonb, next_doc jsonb)
returns text language plpgsql set search_path='' as $$
declare part text; changes text[]:='{}'; descriptions text;
begin
  foreach part in array array['items','categories','subcategories','combos','events','offers','languages','texts','pairings','settings'] loop
    if previous->part is not distinct from next_doc->part then continue; end if;
    descriptions:=null;
    if part in ('items','categories','subcategories','combos','events','texts','languages') then
      with old_rows as (select v,coalesce(v->>'id',v->>'key',v->>'code') k from jsonb_array_elements(previous->part) v),
           new_rows as (select v,coalesce(v->>'id',v->>'key',v->>'code') k from jsonb_array_elements(next_doc->part) v)
      select string_agg(label,', ') into descriptions from (
        select (case when a.v is null then '+ ' when b.v is null then '− ' else '' end) ||
          coalesce(coalesce(b.v,a.v)#>>'{name,en}',coalesce(b.v,a.v)#>>'{title,en}',coalesce(b.k,a.k)) ||
          (case when a.v->>'price' is distinct from b.v->>'price' and a.v is not null and b.v is not null
            then ' '||coalesce(a.v->>'price','—')||' → '||coalesce(b.v->>'price','—') else '' end) label
        from old_rows a full join new_rows b using(k) where a.v is distinct from b.v limit 8
      ) changed;
    elsif part='settings' then
      select string_agg(k,', ') into descriptions from jsonb_object_keys(next_doc->part) k
        where k<>'updated_at' and previous->part->k is distinct from next_doc->part->k;
    end if;
    changes:=array_append(changes,part||coalesce(' · '||descriptions,''));
  end loop;
  return left('Draft · '||array_to_string(changes,' / '),1200);
end $$;

-- Staff can only change a boolean on an existing live product.
create or replace function public.saloon_stock(menu_id uuid, product_id text, sold boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m saloon.collections; pos int; dpos int;
begin
  if coalesce(public.saloon_role(),'') not in ('owner','colleague') or sold is null then raise exception 'Staff access required'; end if;
  select * into m from saloon.collections where id=menu_id and id=saloon.active_id() for update;
  select ord-1 into pos from jsonb_array_elements(m.published->'items') with ordinality it(v,ord) where v->>'id'=product_id;
  if pos is null then raise exception 'Live product changed. Refresh first.'; end if;
  select ord-1 into dpos from jsonb_array_elements(m.draft->'items') with ordinality it(v,ord) where v->>'id'=product_id;
  if dpos is not null then m.draft=jsonb_set(m.draft,array['items',dpos::text,'is_sold_out'],to_jsonb(sold)); end if;
  update saloon.collections set draft=m.draft, revision=revision+1, updated=now(),
    published=jsonb_set(m.published,array['items',pos::text,'is_sold_out'],to_jsonb(sold)) where id=m.id;
  insert into saloon.activity(actor,area,summary) values(auth.uid(),m.name,
    (case when sold then 'Sold out · ' else 'Available · ' end)||coalesce(m.published->'items'->pos->'name'->>'en',product_id));
end $$;

create or replace function public.saloon_studio(action text, menu_id uuid default null,
  expected int default null, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare m saloon.collections; selected uuid; doc jsonb; activation timestamptz; member uuid;
begin
  if public.saloon_role() is distinct from 'owner' then raise exception 'Owner access required'; end if;
  selected=coalesce(menu_id,saloon.active_id());
  select * into strict m from saloon.collections where id=selected for update;
  if action='activity' then
    return coalesce((select jsonb_agg(entry) from (select created,area,summary,coalesce(u.email,a.actor::text,'System') actor
      from saloon.activity a left join auth.users u on u.id=a.actor order by a.id desc limit 100) entry),'[]');
  elsif action='staff' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'email',u.email,'role',s.role,'self',s.user_id=auth.uid()))
      from saloon.staff s join auth.users u on u.id=s.user_id),'[]');
  elsif action='access' then
    member=(payload->>'id')::uuid;
    if member=auth.uid() then raise exception 'You cannot change your own role'; end if;
    if payload->>'role'='remove' then delete from saloon.staff where user_id=member;
    else insert into saloon.staff values(member,payload->>'role') on conflict(user_id) do update set role=excluded.role; end if;
    insert into saloon.activity(actor,area,summary) values(auth.uid(),'Staff access',(payload->>'role')||' · '||
      coalesce((select email from auth.users where id=member),member::text));
    return '{}';
  elsif action='metrics' then
    return coalesce((select jsonb_agg(r) from (select kind,label,sum(hits) as hits
      from saloon.metrics where collection=selected and hour >=
        (date_trunc('day',now() at time zone 'Europe/Athens') - (least(366,greatest(1,(payload->>'days')::int))-1)*interval '1 day') at time zone 'Europe/Athens'
        group by kind,label order by sum(hits) desc) r),'[]');
  elsif action<>'read' then
    if expected is distinct from m.revision then raise exception 'This menu changed elsewhere. Reload before editing again.'; end if;
    case action
    when 'copy' then
      doc=m.draft;
      if payload->>'empty'='true' then doc=doc||'{"categories":[],"subcategories":[],"items":[],"combos":[],"pairings":[],"events":[],"offers":[]}'::jsonb; end if;
      insert into saloon.collections(name,draft) values(trim(payload->>'name'),doc) returning id into selected;
    when 'rename' then update saloon.collections set name=trim(payload->>'name') where id=selected;
    when 'save' then
      doc=payload->'draft';
      if not coalesce(doc ?& array['items','categories','subcategories','languages','combos','texts','settings'],false)
        or not exists(select from jsonb_array_elements(doc->'languages') l where l->>'is_visible'='true')
        or (doc#>>'{settings,show_drinks_section}'='false' and doc#>>'{settings,show_food_section}'='false')
        then raise exception 'Incomplete menu'; end if;
      update saloon.collections set draft=doc where id=selected;
    when 'restore' then
      select snapshot into strict doc from saloon.history where collection=selected and id=(payload->>'id')::bigint;
      -- A snapshot contains historical stock. Preserve today's availability by product ID.
      if m.published is not null then
        doc=jsonb_set(doc,'{items}',coalesce((
          select jsonb_agg(case when p.item is null then r.item else
            jsonb_set(r.item,'{is_sold_out}',coalesce(p.item->'is_sold_out','false')) end order by r.ord)
          from jsonb_array_elements(doc->'items') with ordinality r(item,ord)
          left join jsonb_array_elements(m.published->'items') p(item) on p.item->>'id'=r.item->>'id'
        ),'[]'));
      end if;
      update saloon.collections set draft=doc where id=selected;
    when 'discard' then
      if m.published is null then raise exception 'No publication to restore'; end if;
      update saloon.collections set draft=m.published where id=selected;
    when 'publish' then
      insert into saloon.history(collection,snapshot,note) values(selected,m.draft,left(coalesce(payload->>'note','Published'),140));
      update saloon.collections set published=draft where id=selected;
    when 'activate','schedule' then
      if m.published is null then raise exception 'Publish a version first'; end if;
      activation=now();
      if action='schedule' then
        activation=(payload->>'at')::timestamp at time zone 'Europe/Athens';
        if selected=saloon.active_id() or activation is null or activation<=now() then raise exception 'Choose an inactive collection and a future time'; end if;
      end if;
      update saloon.collections set active_from=activation where id=selected;
    when 'cancel' then update saloon.collections set active_from=null where id=selected and active_from>now();
    else raise exception 'Unknown menu operation';
    end case;
    insert into saloon.activity(actor,area,summary) values(auth.uid(),m.name,
      case action when 'save' then saloon.draft_summary(m.draft,doc)
        when 'publish' then 'Published · '||left(coalesce(payload->>'note','Menu update'),140)
        when 'restore' then 'Restored version #'||(payload->>'id')||' to draft'
        when 'schedule' then 'Scheduled for '||(payload->>'at')
        when 'copy' then 'Created '||(payload->>'name')
        when 'rename' then 'Renamed to '||(payload->>'name')
        else initcap(action) end);
    update saloon.collections set updated=now(),revision=revision+1 where id=selected;
  end if;
  return jsonb_build_object(
    'collections',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'revision',revision,
       'live',id=saloon.active_id(),'scheduled',case when active_from>now() then active_from end,
       'published',published is not null,'dirty',published is distinct from draft,'count',jsonb_array_length(draft->'items'),
       'updated',updated) order by name) from saloon.collections),
    'selected',selected,'published',(select published from saloon.collections where id=selected),
    'draft',(select draft from saloon.collections where id=selected),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',id,'note',note,'created',created) order by id desc)
      from saloon.history where collection=selected),'[]'));
end $$;



-- Run after 202612220001_admin.sql and the original reservations migration.

create or replace view public.reservation_operators as
  select s.user_id from saloon.staff s
  where s.role='reservations' or (s.role='owner' and exists(
    select from public.reservation_staff a where a.user_id=s.user_id));

alter table public.reservations add column if not exists source text not null default 'Website'
  check(source in ('Website','Phone','Walk-in'));
alter table public.reservations drop constraint if exists reservations_guests_check;
alter table public.reservations add constraint reservations_guests_check
  check(guests='6+' or guests ~ '^[1-9][0-9]{0,2}$');
-- Public requests retain the April–October season and whole-hour slots.
alter table public.reservations drop constraint if exists reservations_service_date_check;
alter table public.reservations drop constraint if exists reservations_slot_check;
alter table public.reservations add constraint reservations_slot_check
  check(slot ~ '^(00|0[89]|1[0-9]|2[0-3]):00$');
alter table public.reservations add constraint reservations_service_date_check
  check(source<>'Website' or extract(month from service_date) between 4 and 10);

create table if not exists saloon.booking_limits(
  singleton boolean primary key default true check(singleton),
  tables integer check(tables between 0 and 9999),
  sunbeds integer check(sunbeds between 0 and 9999),
  basis text not null default 'hour' check(basis in ('hour','day'))
);
insert into saloon.booking_limits default values on conflict do nothing;
revoke all on saloon.booking_limits from public,anon,authenticated;

create or replace function saloon.arrival(d date, t text) returns timestamptz language sql stable set search_path='' as $$
  select ((d + case when t='00:00' then 1 else 0 end) + t::time) at time zone 'Europe/Athens'
$$;
-- Serialize changes to commitments, including simultaneous confirmations and reschedules.
create or replace function saloon.room_for(b public.reservations) returns text
language plpgsql set search_path='' as $$
declare limits saloon.booking_limits; cap int; booked int; approximate boolean;
begin
  select * into strict limits from saloon.booking_limits for update;
  cap:=case b.kind when 'Table' then limits.tables else limits.sunbeds end;
  if cap is null then return 'saved'; end if;
  if b.guests='6+' then return 'exact'; end if;
  select coalesce(sum(replace(r.guests,'+','')::int),0),bool_or(r.guests='6+') into booked,approximate from public.reservations r
    where r.service_date=b.service_date and r.kind=b.kind and r.id<>b.id
      and (limits.basis='day' or r.slot=b.slot) and r.status in ('confirmed','completed');
  if approximate then return 'unknown'; end if;
  if booked+b.guests::int>cap then return 'capacity'; end if;
  return 'saved';
end $$;

create or replace function public.reservation_calendar(staff_id uuid, month_start date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Europe/Athens')::date;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then raise exception 'Booking access required'; end if;
  return jsonb_build_object('today',today,'now',now(),
    'manager',exists(select from saloon.staff where user_id=staff_id and role='owner'),
    'limits',(select to_jsonb(l)-'singleton' from saloon.booking_limits l),
    'slots',coalesce((select jsonb_agg(s order by s.day,s.kind,s.slot) from (
      select service_date as day,slot,kind,count(*) filter(where status='pending') as pending,
        count(*) filter(where status<>'pending') as bookings,
        coalesce(sum(replace(guests,'+','')::int) filter(where status<>'pending'),0) as guests,
        bool_or(guests='6+' and status<>'pending') as approximate
      from public.reservations where status in ('pending','confirmed','completed')
       and (service_date=today or (service_date>=month_start and service_date<month_start+interval '1 month'))
      group by service_date,slot,kind
    ) s),'[]'));
end $$;

create or replace function public.change_reservation(booking_id uuid, decision text, staff_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare b public.reservations; due timestamptz; result text;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then return 'forbidden'; end if;
  select * into b from public.reservations where id=booking_id for update;
  if not found then return 'missing'; end if;
  due:=saloon.arrival(b.service_date,b.slot);
  if b.status='pending' and decision in ('confirmed','rejected') then
    if decision='confirmed' then
      if due<=clock_timestamp() then return 'expired'; end if;
      result:=saloon.room_for(b);
      if result<>'saved' then return result; end if;
    end if;
    update public.reservations set status=decision where id=booking_id;
  elsif b.status='confirmed' and decision in ('completed','no_show','cancelled') then
    if decision<>'cancelled' and due>now() then return 'early'; end if;
    update public.reservations set status=decision where id=booking_id;
  elsif b.status='completed' and b.follow_up='none' and decision in ('thank_you','skip') then
    if decision='thank_you' and b.source<>'Website' then return 'conflict'; end if;
    update public.reservations set follow_up=case when decision='thank_you' then 'approved' else 'skipped' end where id=booking_id;
  else return 'conflict';
  end if;
  update public.reservations set updated_at=clock_timestamp(),handled_by=staff_id where id=booking_id;
  if b.source='Website' and decision in ('confirmed','rejected','thank_you','cancelled') then
    insert into public.reservation_emails(reservation_id,event) values(booking_id,decision);
  end if;
  insert into saloon.activity(actor,area,summary) values(staff_id,'Reservations',initcap(replace(decision,'_',' '))||' · #'||upper(left(booking_id::text,8)));
  return 'saved';
end $$;

create or replace function public.manage_booking(staff_id uuid, operation text, fields jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare b public.reservations; prior public.reservations; result text; moment timestamptz;
begin
  if not exists(select from public.reservation_operators where user_id=staff_id) then return 'forbidden'; end if;
  if operation='limits' then
    if not exists(select from saloon.staff where user_id=staff_id and role='owner') then return 'forbidden'; end if;
    update saloon.booking_limits set tables=(fields->>'tables')::int,sunbeds=(fields->>'sunbeds')::int,basis=fields->>'basis';
    insert into saloon.activity(actor,area,summary) values(staff_id,'Reservations',
      'Capacity per '||(fields->>'basis')||' · Tables '||coalesce(fields->>'tables','unset')||' · Sunbeds '||coalesce(fields->>'sunbeds','unset'));
    return 'saved';
  end if;
  b.id:=(fields->>'id')::uuid;
  if operation<>'create' then
    select * into prior from public.reservations where id=b.id for update;
    if not found then return 'missing'; end if;
    if fields ? 'version' and prior.updated_at is distinct from (fields->>'version')::timestamptz then return 'conflict'; end if;
    if operation<>'edit' then return public.change_reservation(b.id,operation,staff_id); end if;
    if prior.status not in ('confirmed','pending') then return 'conflict'; end if;
    b:=prior;
  else
    b.source:=fields->>'source';
    if b.source not in ('Phone','Walk-in') then return 'invalid'; end if;
    b.status:='confirmed';
  end if;
  b.service_date:=(fields->>'date')::date;
  b.slot:=fields->>'time';
  b.kind:=fields->>'kind';
  b.guests:=fields->>'guests';
  b.guest_name:=fields->>'name';
  b.notes:=fields->>'notes';
  b.phone:=fields->>'phone';
  b.email:=fields->>'email';
  b.lang:=fields->>'lang';
  if b.source='Website' and (b.email='' or b.phone='' or extract(month from b.service_date) not between 4 and 10) then return 'invalid'; end if;
  moment:=saloon.arrival(b.service_date,b.slot);
  if (operation='create' or prior.service_date<>b.service_date or prior.slot<>b.slot)
    and moment<=now() and not (b.source='Walk-in' and moment>now()-interval '1 hour') then return 'expired'; end if;
  if b.status='confirmed' and (operation='create' or (prior.service_date,prior.slot,prior.kind,prior.guests)
    is distinct from (b.service_date,b.slot,b.kind,b.guests)) then
    result:=saloon.room_for(b);
    if result<>'saved' then return result; end if;
  end if;
  if operation='create' then
    insert into public.reservations(id,source,service_date,slot,kind,guests,guest_name,notes,phone,email,lang,status,handled_by)
      values(b.id,b.source,b.service_date,b.slot,b.kind,b.guests,b.guest_name,b.notes,b.phone,b.email,b.lang,b.status,staff_id)
      on conflict (id) do nothing;
    if not found then return 'conflict'; end if;
  else
    update public.reservations set service_date=b.service_date,slot=b.slot,kind=b.kind,guests=b.guests,
      guest_name=b.guest_name,notes=b.notes,phone=b.phone,email=b.email,lang=b.lang,handled_by=staff_id,updated_at=clock_timestamp()
      where id=b.id;
  end if;
  insert into saloon.activity(actor,area,summary) values(staff_id,'Reservations',
    initcap(operation)||' · #'||upper(left(b.id::text,8))||' · '||b.kind||' · '||b.service_date||' '||b.slot||' · '||b.guests||' guests');
  return 'saved';
end $$;

revoke all on function public.manage_booking(uuid,text,jsonb),public.reservation_calendar(uuid,date) from public,anon,authenticated;
grant execute on function public.manage_booking(uuid,text,jsonb),public.reservation_calendar(uuid,date) to service_role;
create or replace function public.claim_reservation_mail(booking_id uuid default null)
returns table (job_id uuid, event_name text, booking jsonb)
language sql set search_path = '' as $$
  with ready as (
    select e.id from public.reservation_emails e
    join public.reservations r on r.id=e.reservation_id
    where (booking_id is null or e.reservation_id=booking_id)
      and e.accepted_at is null and e.attempts < 9 and e.next_attempt <= now()
      and e.created_at > now() - interval '23 hours'
      and (e.event not in ('received','staff') or r.status='pending')
      and (e.event <> 'confirmed' or r.status='confirmed')
      and (e.event not in ('received','staff','confirmed') or ((r.service_date + case when r.slot='00:00' then 1 else 0 end) + r.slot::time) at time zone 'Europe/Athens' > now())
    order by e.created_at, e.event
    limit 4 for update of e skip locked
  ), leased as (
    update public.reservation_emails e
    set attempts=attempts+1, next_attempt=now()+make_interval(mins=>least(180,2<<attempts))
    from ready where ready.id=e.id returning e.*
  )
  select l.id,l.event,to_jsonb(r) from leased l join public.reservations r on r.id=l.reservation_id;
$$;


commit;
