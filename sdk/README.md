# HiBeam client

`hibeam-client.mjs` is the one REST client for scripts and apps that automate a
HiBeam server, such as the APP1 setup and the APP2 monthly import. It uses only
the HTTP API and imports nothing from `Web/`.

It logs in once, keeps the `sid` cookie, and retries a request once on a 401.

Env vars (or `mcp/.env`): `HIBEAM_BASE_URL` (default `http://localhost:8000`),
`HIBEAM_USERNAME`, `HIBEAM_PASSWORD`.

```js
import { CreateClient } from '../../sdk/hibeam-client.mjs';

const tmpClient = CreateClient();
const tmpBoards = await tmpClient.get('/api/dashboards');
await tmpClient.patch('/api/dashboards/1', { name: 'Ops' });
const { baseUrl, cookie } = await tmpClient.session(); // to open a board in a browser
```
