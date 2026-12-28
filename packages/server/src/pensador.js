// Roda as simulações dos bots fora do processo das salas, para uma sala não travar as outras.
import { parentPort } from 'node:worker_threads';
import { jogadaForte } from '../../shared/src/motor/ponte.js';

parentPort.on('message', ({ id, view, ms }) => {
  let action = null;
  try {
    action = jogadaForte(view, { ms });
  } catch (error) {
    console.error('Bot novo falhou:', error);
  }
  parentPort.postMessage({ id, action });
});
