// writes examples/sha256/*.lctext (small) and build/sha256/*.lctext (big); npm run sha:text
import { mkdirSync, writeFileSync } from 'node:fs';
import { blockText, bitcoinText, roundText, scheduleText } from './sha256-text';

mkdirSync('examples/sha256', { recursive: true });
mkdirSync('build/sha256', { recursive: true });
const out = (p: string, text: string) => { writeFileSync(p, text); console.log(p, text.split('\n').length - 1, 'lines'); };
out('examples/sha256/round.lctext', roundText());
out('examples/sha256/schedule-step.lctext', scheduleText());
out('build/sha256/block.lctext', blockText());
// the genesis block header (without the nonce, 76 bytes)
const genesis = '0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d';
out('build/sha256/bitcoin-genesis.lctext', bitcoinText([...Buffer.from(genesis, 'hex')], 8));
