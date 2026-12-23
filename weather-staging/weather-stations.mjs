export const stations=Object.freeze({'82182':'福岡','82306':'久留米','82317':'黒木'});
// Use only the installation address already authorized for this operator;
// keep this local. Unlisted municipalities and incomplete addresses stay unset.
export function stationFromInstallationAddress(value){
 if(typeof value!=='string'||value.length>300)return '';
 const address=value.normalize('NFKC').replace(/^\s*(?:〒?\s*\d{3}-?\d{4}\s*)?/u,'');
 return /^福岡県\s*福岡市/u.test(address)?'82182':
  /^福岡県\s*久留米市/u.test(address)?'82306':
  /^福岡県\s*八女市\s*黒木町/u.test(address)?'82317':'';
}
