import { fileURLToPath } from 'node:url';
import { createApp } from './src/app.js';
import { createDetector } from './src/detector.js';
import { openPeople } from './src/people.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? 'localhost';
const peopleFile = process.env.PEOPLE_FILE
  ?? fileURLToPath(new URL('./data/people.json', import.meta.url));

const people = await openPeople(peopleFile);
const detector = await createDetector();
const { httpServer, io } = createApp(detector, people);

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
