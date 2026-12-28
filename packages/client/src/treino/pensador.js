// Roda as simulações fora da tela, para o jogo não travar.
import { Engine } from '@canastra/shared/src/motor/motor.js';
const G = Engine();
onmessage = ({ data }) => postMessage({ id: data.id, r: G.think(data.g, data.P, data.o) });
