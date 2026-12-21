// Source-only review aid for F02B.6. No DB connection or secrets required.
// Reports literal references (including SQL) as file:line, not source contents.
// Dynamic table names, wrappers, external clients and role provenance still
// require human review; this report is not proof that no consumers exist.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0')
  .filter(p=>/^(src\/|supabase\/functions\/|scripts\/|supabase\/migrations\/)/.test(p)&&/\.(?:[cm]?[jt]sx?|sql)$/.test(p));
let references=0;
for (const file of files) {
  const source=readFileSync(file,'utf8');
  const lines=source.split('\n');
  for (let i=0;i<lines.length;i++) {
    if (/\bpublic\.wallets\b|['"`]wallets['"`]/i.test(lines[i])) {
      console.log(file+':'+(i+1));
      references++;
    }
  }
}
if (!references) throw new Error('wallet consumer inventory unexpectedly empty');
console.log(JSON.stringify({filesScanned:files.length,literalReferences:references,completeConsumerReview:false}));
