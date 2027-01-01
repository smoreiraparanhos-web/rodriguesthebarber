# Barbearia em 3D do agendamento

É a mesma cena do cartão de fidelidade (repositório Fidelidade-barbearia, `src/lib/barbearia-3d`),
sem a plaquinha do QR. Aqui fica o código legível; o site usa o arquivo pronto `js/barbearia-3d.js`.

Mudou algo aqui? Gere o arquivo de novo e suba o `?v=` em `js/cena-agenda.js`:

```bash
cd tools/barbearia-3d
npm install --no-save three@0.170.0 esbuild
npx esbuild index.ts --bundle --minify --format=esm --target=es2020 --legal-comments=eof --outfile=../../js/barbearia-3d.js
```
