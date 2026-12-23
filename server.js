import { createDetector } from './src/detector.js';
import { createApp } from './src/app.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? 'localhost';

const detector = await createDetector();
const { httpServer, io } = createApp(detector);

httpServer.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Le port ${port} est déjà utilisé. Choisis-en un autre : PORT=3001 npm start`
      : error,
  );
  process.exit(1);
});

httpServer.listen(port, host, () => {
  console.info(`Le serveur est lancé sur http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => io.close(() => process.exit(0)));
}
