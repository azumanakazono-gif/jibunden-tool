import {readFile} from 'node:fs/promises';

export async function renderOwnerProjection(){
 const source=await readFile(new URL('../privacy-staging/proposal-calculation.mjs',import.meta.url),'utf8');
 if(/^import\s/m.test(source))throw Error('Owner projection must be standalone');
 const local=source.replace(/^export (?=const projectPaymentPlan|function projectCalculationRecord)/gm,'');
 if(/^export\s/m.test(local))throw Error('Unexpected owner projection export');
 return '// Generated from the audited proposal calculation projection; do not edit by hand.\n'+
   'function _projectOwnerProposalCalculation_(input, id) {\n'+local+'\nreturn projectCalculationRecord(input, id);\n}\n';
}
if(process.argv[1] && import.meta.url === new URL('file://'+process.argv[1]).href)
 process.stdout.write(await renderOwnerProjection());
