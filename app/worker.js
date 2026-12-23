// Searches for the best arrangement without freezing the page.
import { designAll } from '../src/chain.js';

onmessage = ({ data: { source, options } }) => {
  try { postMessage({ designs: designAll(source, options) }); } catch (error) { postMessage({ error: { name: error.name, message: error.message } }); }
};
