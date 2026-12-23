// A single switch controls UI routing so a partially configured rollout cannot mix read/write paths.
import {DB_NAME,DB_ROLE,hearingDatabaseEnabled} from '../prototypes/appliance-interview/db/config.mjs';
import {confirmedPrivateProposalCohort} from './proposal-cohort.js';
const required=['JIBUNDEN_PROPOSAL_HISTORY_INDEX','JIBUNDEN_PROPOSAL_CALCULATION','JIBUNDEN_PROPOSAL_UPDATE',
 'JIBUNDEN_PRIVATE_CREATION','JIBUNDEN_PROPOSAL_PAYMENT_WRITE','JIBUNDEN_CUSTOMER_MASTER'];
// Do not display an apparently usable authenticated path for incomplete deployment settings.
function connectionsConfigured(env){
 // Owner-pull index trial is not sufficient to enable the new UI.
 if(env.JIBUNDEN_LEDGER_TRANSPORT==='owner-pull')return false;
 try{
  const sheet=new URL(env.JIBUNDEN_HEARING_PROPOSAL_SHEET_URL), db=new URL(env.JIBUNDEN_HEARING_DATABASE_URL);
  return sheet.origin==='https://script.google.com' && !sheet.search && !sheet.hash && !sheet.username && !sheet.password &&
   /^\/macros\/s\/[\w-]+\/exec$/.test(sheet.pathname) &&
   db.protocol==='postgresql:' && db.pathname==='/'+DB_NAME && decodeURIComponent(db.username)===DB_ROLE &&
   !!db.password && db.hostname===env.JIBUNDEN_HEARING_DATABASE_HOST && /^[a-z0-9.-]+\.(aws|azure)\.neon\.tech$/i.test(db.hostname) &&
   ['', '5432'].includes(db.port) &&
   [env.JIBUNDEN_HEARING_LOG_SECRET,env.JIBUNDEN_HEARING_SESSION_SECRET].every(s=>typeof s==='string'&&s.length>=32);
 }catch{return false}
}
export function makeRuntimeConfigHandler(env=process.env,checkCohort=confirmedPrivateProposalCohort){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Content-Type','application/javascript; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET')return res.status(405).end();
  const requested=await checkCohort(req,env);
  let originOK=false;
  try{const o=new URL(env.JIBUNDEN_HEARING_ORIGIN);originOK=o.protocol==='https:'&&o.origin===env.JIBUNDEN_HEARING_ORIGIN&&o.host===req.headers.host;}catch{}
  const ready=requested&&originOK&&hearingDatabaseEnabled(env)&&required.every(k=>env[k]==='enforce')&&connectionsConfigured(env);
  return res.status(200).send([
   'window.JibundenPrivateProposalIndex='+JSON.stringify(requested)+';',
   'window.JibundenPrivatePayment='+JSON.stringify(requested)+';',
   'window.JibundenPrivateOutput='+JSON.stringify(requested)+';',
   'window.JibundenPrivateRoutingReady='+JSON.stringify(ready)+';'
  ].join('\n'));
 };
}
export default makeRuntimeConfigHandler();
