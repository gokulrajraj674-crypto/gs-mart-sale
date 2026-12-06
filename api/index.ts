import 'dotenv/config';
import express from 'express';
import { createApiRouter } from '../server/routes.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

app.use('/api', createApiRouter());

export default app;