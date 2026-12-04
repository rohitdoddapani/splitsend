import { adapter, configuration } from './testnet.mjs';

const settings = [
  'SPLIT_FACILITATOR', 'SPLIT_TREASURY', 'SPLIT_RECIPIENT',
  'SPLIT_TOKEN', 'SPLIT_FEE_PAYER', 'SPLIT_TESTNET_KEY_FILE',
];

try {
  const missing = settings.filter(name => !process.env[name]);
  if (missing.length) throw new Error('Set these variables locally: ' + missing.join(', '));

  const config = configuration(process.env);
  const quote = await adapter(config).terms(20, 'http://127.0.0.1:4173/tools/action-items');
  console.log('Testnet facilitator and token support the initial 0.20 quote.');
  console.log('Token:', quote.asset, 'Amount in smallest units:', quote.required.amount);
} catch (error) {
  console.error('Testnet check:', error.message);
  process.exitCode = 1;
}
