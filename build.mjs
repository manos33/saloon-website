import { cpSync, mkdirSync, readFileSync, existsSync } from 'node:fs';

// Keep the same-origin phone editor and the reservation endpoint on one project.
const project = readFileSync('server/reservations.mjs','utf8').match(/https:\/\/[a-z0-9]+\.supabase\.co/)[0];
for (const file of ['admin/index.html','admin/menu/cms-loader.js']) {
  if (!readFileSync(file,'utf8').includes(project)) throw Error('Supabase project mismatch in '+file);
}
for (const file of ['index.html','admin-live.js','admin-live.css','studio.js','style.css']) {
  if (!existsSync('admin/menu/'+file)) throw Error('Missing admin dependency '+file);
}

mkdirSync('dist', { recursive:true });
for (const name of ['admin','fonts','images','index.html','scripts.js','styles.css']) {
  cpSync(name, 'dist/' + name, {recursive:true});
}
