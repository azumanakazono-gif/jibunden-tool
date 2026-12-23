import {makePrivateLedgerWorker} from '../owner-bridge-staging/private-ledger-worker.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
const privateLedgerWorker=makePrivateLedgerWorker({pool:getInterviewPool});
import f0 from '../server/customer-master.js';
import f1 from '../server/interview-register-proposal.js';
import f2 from '../server/interview-staff-master.js';
import f3 from '../server/proposal-calculation.js';
import f4 from '../server/proposal-create.js';
import f5 from '../server/proposal-history-index.js';
import f6 from '../server/proposal-payment.js';
import f7 from '../server/proposal-runtime.js';
import f8 from '../server/proposal-update.js';
import {confirmedPrivateProposalCohort} from '../server/proposal-cohort.js';
const actions=new Map([['customer-master',f0],['interview-register-proposal',f1],['interview-staff-master',f2],['proposal-calculation',f3],['proposal-create',f4],['proposal-history-index',f5],['proposal-payment',f6],['proposal-runtime',f7],['proposal-update',f8]]);
export default async function handler(req,res){
 const name=req.query?.__jibRoute;
 if(name==='private-ledger-worker'&&process.env.JIBUNDEN_OWNER_INDEX_TRIAL==='enforce')return privateLedgerWorker(req,res);
 const action=typeof name==='string'?actions.get(name):null;
 if(!action||(name!=='proposal-runtime'&&!await confirmedPrivateProposalCohort(req))){res.setHeader('Cache-Control','private, no-store');return res.status(404).json({ok:false});}
 return action(req,res);
}
