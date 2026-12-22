import {createHmac} from 'node:crypto';
export function bridgeAdmission(secret,action,time){
 return createHmac('sha256',secret).update(['jibunden-bridge-admission-v1',action,time].join('\n')).digest('hex');
}
