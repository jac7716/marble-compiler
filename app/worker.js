// Searches for the best arrangement without freezing the page.
import { design } from '../src/compile.js';

onmessage = ({ data: { source, marble } }) => {
  try { postMessage({ diagram: design(source, { marble }) }); } catch (error) { postMessage({ error: { name: error.name, message: error.message } }); }
};
