// A single switch controls UI routing so a partially configured rollout cannot mix read/write paths.
import {hearingDatabaseEnabled} from '../prototypes/appliance-interview/db/config.mjs';
const required=['JIBUNDEN_PROPOSAL_HISTORY_INDEX','JIBUNDEN_PROPOSAL_CALCULATION','JIBUNDEN_PROPOSAL_UPDATE',
 'JIBUNDEN_PRIVATE_CREATION','JIBUNDEN_PROPOSAL_PAYMENT_WRITE','JIBUNDEN_CUSTOMER_MASTER'];
export function makeRuntimeConfigHandler(env=process.env){
 return (req,res)=>{
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Content-Type','application/javascript; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET')return res.status(405).end();
  const requested=env.VERCEL_ENV==='production'&&env.JIBUNDEN_PRIVATE_PROPOSALS==='enforce';
  let originOK=false;
  try{const o=new URL(env.JIBUNDEN_HEARING_ORIGIN);originOK=o.protocol==='https:'&&o.origin===env.JIBUNDEN_HEARING_ORIGIN&&o.host===req.headers.host;}catch{}
  const ready=requested&&originOK&&hearingDatabaseEnabled(env)&&required.every(k=>env[k]==='enforce');
  return res.status(200).send([
   'window.JibundenPrivateProposalIndex='+JSON.stringify(requested)+';',
   'window.JibundenPrivatePayment='+JSON.stringify(requested)+';',
   'window.JibundenPrivateOutput='+JSON.stringify(requested)+';',
   'window.JibundenPrivateRoutingReady='+JSON.stringify(ready)+';'
  ].join('\n'));
 };
}
export default makeRuntimeConfigHandler();
