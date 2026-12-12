import { app } from './app.js';
import { getJwtKey } from './auth/jwt.js';

getJwtKey();
const port = Number(process.env.PORT ?? 3000);

app.listen(port, () => {
  console.log(`Listening on http://localhost:${port}`);
});
