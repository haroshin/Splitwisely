import 'dotenv/config';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  await connectDB();
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Splitwisely API listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Splitwisely server:', err);
  process.exit(1);
});

