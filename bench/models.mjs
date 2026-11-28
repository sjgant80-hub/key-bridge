// models.mjs — the models of the run and the pairs, as CLAIMS.md registers them. All on this laptop; nothing downloaded.
const ROOT = process.env.KB_MODELS || 'C:/Users/sjgan/.si-didy/slm/models';
export const MODELS = {
  'llama-3.2-1b': { dir: `${ROOT}/Llama-3.2-1B-Instruct`, licence: 'Llama 3.2 Community License', made: 'Meta' },
  'qwen-2.5-0.5b': { dir: `${ROOT}/Qwen2.5-0.5B-Instruct`, licence: 'Apache-2.0', made: 'Qwen team, Alibaba' },
  'qwen-2.5-0.5b-legal': { dir: `${ROOT}/legal-reader-merged`, licence: 'Apache-2.0 (the base model)', made: 'Qwen2.5 0.5B with a LoRA made on this laptop for slm-suite, merged in' },
};
export const PAIRS = [
  { donor: 'llama-3.2-1b', recipient: 'qwen-2.5-0.5b', family: 'independent' },
  { donor: 'qwen-2.5-0.5b', recipient: 'llama-3.2-1b', family: 'independent' },
  { donor: 'qwen-2.5-0.5b', recipient: 'qwen-2.5-0.5b-legal', family: 'same' },
  { donor: 'qwen-2.5-0.5b-legal', recipient: 'qwen-2.5-0.5b', family: 'same' },
];
