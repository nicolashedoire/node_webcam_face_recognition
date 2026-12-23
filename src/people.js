import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// Seuil conseillé par OpenCV pour SFace : au-dessus, il s'agit de la même personne.
const SAME_PERSON_THRESHOLD = 0.363;
const MAX_DESCRIPTORS = 12;
const MAX_NAME_LENGTH = 40;

/** Personnes connues, gardées dans un fichier local : un prénom et des empreintes, jamais de photo. */
export async function openPeople(file) {
  let people = await load(file);
  let writing = Promise.resolve();

  // Écrit à côté puis renomme, pour ne jamais laisser un fichier à moitié écrit.
  function save(next) {
    const task = writing.then(async () => {
      const updated = next(people);
      const temporary = `${file}.tmp`;
      await mkdir(dirname(file), { recursive: true });
      await writeFile(temporary, JSON.stringify(updated), { mode: 0o600 });
      await rename(temporary, file);
      people = updated;
    });
    writing = task.catch(() => {});
    return task;
  }

  return {
    names: () => people.map((person) => person.name),

    /** Ajoute une empreinte. Un prénom déjà connu est complété. */
    async add(rawName, descriptor) {
      const name = cleanName(rawName);
      await save((current) => {
        const known = current.find((person) => sameName(person.name, name));
        if (!known) return [...current, { name, descriptors: [descriptor] }];
        const descriptors = [...known.descriptors, descriptor].slice(-MAX_DESCRIPTORS);
        return current.map((person) => (person === known ? { ...known, descriptors } : person));
      });
    },

    remove: (name) => save((current) => current.filter((person) => person.name !== name)),

    clear: () => save(() => []),

    /** Renvoie le prénom de la personne la plus ressemblante, ou null si personne ne correspond. */
    identify(descriptor) {
      let best = { name: null, similarity: SAME_PERSON_THRESHOLD };
      for (const { name, descriptors } of people) {
        for (const known of descriptors) {
          const similarity = dot(known, descriptor);
          if (similarity >= best.similarity) best = { name, similarity };
        }
      }
      return best.name;
    },
  };
}

export class InvalidNameError extends Error {}

function cleanName(value) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new InvalidNameError('Indique un prénom.');
  if (name.length > MAX_NAME_LENGTH) {
    throw new InvalidNameError(`Le prénom est limité à ${MAX_NAME_LENGTH} caractères.`);
  }
  return name;
}

const sameName = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'accent' }) === 0;

const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);

async function load(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Error(`Le fichier ${file} est illisible : ${error.message}`, { cause: error });
  }
}
