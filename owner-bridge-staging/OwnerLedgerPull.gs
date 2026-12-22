// Owner-installed time trigger only. No web app or public Google endpoint.
// Copy alongside the signed-only ledger code of the same bound project.
function runOwnerLedgerWorker_() {
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('JIBUNDEN_OWNER_PULL_ENABLED') !== 'enforce') return;
  const token = properties.getProperty('JIBUNDEN_LEDGER_WORKER_TOKEN') || '';
  if (!/^[a-zA-Z0-9_-]{43,128}$/.test(token)) return;
  const expectedSheet = properties.getProperty('JIBUNDEN_OWNER_TRIAL_WORKBOOK_ID') || '';
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!expectedSheet || !spreadsheet || spreadsheet.getId() !== expectedSheet) return;
  const url = 'https://jibunden-tool.vercel.app/api/private-ledger-worker';
  function workerPost_(data) {
    const r = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(data),
      headers: {Authorization: 'Bearer ' + token}, followRedirects: false, muteHttpExceptions: true
    });
    if (r.getResponseCode() !== 200) return null;
    const response = r.getContentText();
    return response.length <= 125000 ? JSON.parse(response) : null;
  }
  // At most one operation per trigger invocation. The signed handler obtains
  // the same shared ScriptLock as the originally deployed web app.
  try {
    const claim = workerPost_({operation: 'claim'});
    const j = claim && claim.ok === true && claim.job;
    if (!j || !j.payload || j.payload.action !== 'verifiedProposalIndex' || !/^[0-9a-f-]{36}$/i.test(j.id || '') || !/^[0-9a-f-]{36}$/i.test(j.lease || '')) return;
    // Existing doPost checks admission/signature, exact action and ownership envelope.
    const handled = doPost({postData:{contents:JSON.stringify(j.payload)}});
    const resultRaw = handled.getContent();
    if (resultRaw.length > 100000) return;
    workerPost_({operation:'complete',id:j.id,lease:j.lease,result:JSON.parse(resultRaw)});
  } catch (_) {
    // Do not include customer data, credentials or signed request content in logs.
    console.warn('Private ledger worker could not verify completion');
  }
}
