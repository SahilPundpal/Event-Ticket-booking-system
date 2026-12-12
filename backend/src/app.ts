import express, { type ErrorRequestHandler } from 'express';
import { register } from './auth/registration.controller.js';

export const app = express();

app.post('/api/auth/register', express.json(), register);

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  // JSON parser errors can contain the original request body.
  const status = error?.status;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    res.status(status).json({ error: 'Invalid request body.' });
    return;
  }

  res.status(500).json({ error: 'Internal server error.' });
};

app.use(handleError);
