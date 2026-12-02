import { VERSION } from '@vaulttidy/core';

const app = document.getElementById('app');
if (app) {
  app.innerHTML = `<main><h1>VaultTidy</h1><p>Core engine v${VERSION}</p></main>`;
}
