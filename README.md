# Saloon Beach Bar

English and Greek website for Saloon Beach Bar & Restaurant in Mastichari, Kos.

Open `index.html` for a visual preview. The reservation flow requires the [Netlify and Supabase setup](FORM-SETUP.md). The combined staff dashboard is at `/admin/` on the main domain. Menu editing uses the same Supabase project as the guest site. The same-origin preview and shared editor files in admin/menu come from the SaloonMenu2.0 - Copy production build, excluding admin.html. Keep those files in sync when changing guest assets or shared editor code. The combined admin entry point is admin/index.html.

Deploy this repository through Netlify with the included `netlify.toml`. The build runs `node build.mjs`, publishes `dist/`, and packages the functions separately. A static upload alone will not process bookings. Preserve filename casing, including `images/hero.JPG`.

## Editing the site

- Edit English text in `index.html`. The corresponding Greek text is in `data-el`, `data-alt` and `data-label` attributes. Dynamic messages live in `scripts.js`.
- The slideshow, gallery and Instagram strip use local WebP copies. The number in each filename is the width in pixels. Keep the originals for future exports. When replacing an image, check its `src`, `srcset` and `data-full` references. The social preview uses the original `hero.JPG`.
- The sunset display uses the venue's map coordinates, the date in Europe/Athens and [US Naval Observatory solar equations](https://aa.usno.navy.mil/faq/sun_approx). It shows the estimated local sunset for today, including after sunset. It works offline and refreshes when the date in Kos changes.
- The menu, map, phone number, social profiles and email are links in `index.html`.
- Keep the hours and season in sync with [the reservation form](FORM-SETUP.md).
- Cormorant Garamond and DM Sans are served locally. Both license files are in `fonts/`.

## Browser checks

Check the navigation at phone and desktop widths. Change the language and theme, reload, then open a gallery image. Try the arrow keys and Escape. Check menu and directions links and use a test endpoint for the reservation flow.

For local database and email integration tests, run `npm install --prefix tests` followed by `node --test tests/*.test.cjs` with Node 22 or later. These use an in-memory PostgreSQL database and simulate Supabase HTTP and Resend. The provider outage test intentionally logs two failed attempts.
