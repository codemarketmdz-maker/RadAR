# RadAR
## Worker NUEVO (no toques el de la otra página)
1. Cloudflare → Workers & Pages → Create → Worker → nombre `radar-api` → Deploy.
2. Edit code → borrar todo → pegar `licencias/worker.js` → Deploy.
3. Storage & Databases → KV → Create namespace `radar-lic`.
4. Worker → Settings → Bindings → Add → KV namespace: variable `LIC`, namespace `radar-lic`.
5. Settings → Variables and Secrets: Secret `ADMIN_KEY` (tu contraseña), Secret `SECRET` (40+ caracteres al azar), Text `ALLOWED_ORIGIN` = `https://codemarketmdz-maker.github.io`.
6. Poné la URL del Worker en `config.js` → `proxy`.
7. Opcional (datos puntuales): Trigger Cron `*/5 * * * *`, Secret `GH_TOKEN`, variable `DISPATCH` = `[{"repo":"codemarketmdz-maker/RadAR","workflow":"datos.yml","ref":"main"}]`.

## GitHub
Repo NUEVO `RadAR`, subir todo (incluida la carpeta oculta `.github`), activar Pages.
Claves: abrir `admin.html`.
