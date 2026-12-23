// じぶん電気ツール ⇄ スプレッドシート連携（Upsert / 一覧取得）
//
// 列は「1行目のヘッダー名」で対応付けます（列順がズレても正しい列へ書き込み）。
// 必要な列が無ければ右端に自動追加します。
//
// 合言葉（任意）: スクリプトプロパティ API_TOKEN を設定すると、
//   POST は body.token、GET は ?token= が一致しない限り拒否します。
//   （プロジェクトの設定 → スクリプト プロパティ → API_TOKEN）
//
// CORS: GASは ContentService の応答に Access-Control-Allow-Origin: * を自動付与する
//   （独自ヘッダーは設定不可）。条件は「実行ユーザー=自分 / アクセス=全員」で公開し、
//   doGet・doPost が必ず JSON を返すこと。関数が無い・例外で HTML エラーページになると
//   ヘッダーが付かずブラウザでは CORS エラー（Failed to fetch）になる。
//   フロントは Content-Type: text/plain で送りプリフライト（OPTIONS）を回避している。
//   デプロイ確認: <URL>?action=ping → {"ok":true,"version":"…"} が返れば正常

const VERSION = '2026-12-22-usage-id';

const SHEET_NAME = '';           // 空なら先頭シート
const TZ = 'Asia/Tokyo';
const COLUMNS = [
  'id', 'updated_at', 'author', 'proposal_name', 'customer_name', 'category',
  'monthly_bill', 'monthly_usage', 'json_data', 'aiClosingComment'
];
const NUMBER_COLUMNS = ['monthly_bill', 'monthly_usage'];

// 使用者ログ（保存のたびに1行追記する別シート）
const LOG_SHEET_NAME = '使用者ログ';
const LOG_HEADER = ['タイムスタンプ', '使用者', '取得元', '操作内容', '提案名', '顧客名', '区分', 'id', '行番号'];
const USAGE_ID_COLUMN = '使用者ID';
const GUEST_USER = 'ゲストユーザー';

function _sheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return (SHEET_NAME && ss.getSheetByName(SHEET_NAME)) || ss.getSheets()[0];
}

// 使用者の特定: Googleアカウント → 画面の担当者名 → ゲストユーザー
// ※ ウェブアプリを「自分として実行・全員アクセス可」で公開している場合、
//    getActiveUser() は同一Workspaceドメイン外だと空文字になるためフォールバック必須
function _resolveUser(data) {
  let email = '';
  try { email = Session.getActiveUser().getEmail() || ''; } catch (err) { email = ''; }
  if (email) return { user: email, source: 'Googleアカウント' };
  const author = String((data && data.author) || '').trim();
  if (author && author !== GUEST_USER) return { user: author, source: '画面の担当者名' };
  return { user: GUEST_USER, source: 'フォールバック' };
}

function _logSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(LOG_SHEET_NAME);
  if (!sh) {
    // 末尾に追加（先頭シート＝メインデータの位置を崩さない）
    sh = ss.insertSheet(LOG_SHEET_NAME, ss.getSheets().length);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, LOG_HEADER.length).setValues([LOG_HEADER]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// ログ追記の失敗はメイン保存を失敗扱いにしない
function _verifiedUsageId(data) {
  const a = data && data.usageAudit;
  const id = String(data && data.id || '');
  const secret = PropertiesService.getScriptProperties().getProperty('JIBUNDEN_HEARING_LOG_SECRET') || '';
  if (!a || secret.length < 32 || !/^7[0-9]{15}$/.test(id) ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(String(a.usageId || '')) ||
      !/^[0-9]{13}$/.test(String(a.time || '')) || Math.abs(Date.now() - Number(a.time)) > 120000 ||
      !/^[0-9a-f]{64}$/.test(String(a.signature || ''))) return '';
  const msg = ['jibunden-staff-v1', id, a.usageId, a.time].join('\n');
  const expected = Utilities.computeHmacSha256Signature(msg, secret, Utilities.Charset.UTF_8)
    .map(v => (v & 255).toString(16).padStart(2,'0')).join('');
  let difference = 0;
  for (let i = 0; i < 64; i++) difference |= expected.charCodeAt(i) ^ a.signature.charCodeAt(i);
  return difference === 0 ? a.usageId : '';
}

function _appendLog(who, operation, data, row, verifiedUsageId) {
  try {
    const log = _logSheet();
    const width = Math.max(log.getLastColumn(), LOG_HEADER.length);
    const header = log.getRange(1, 1, 1, width).getValues()[0].map(value => String(value).trim());
    const findColumn = name => header.indexOf(name) === header.lastIndexOf(name) ? header.indexOf(name) : -1;
    // Columns may be reordered; every existing record and subsequent write stays under its field name.
    const indexes = LOG_HEADER.map(name => name === 'id' && header.includes('提案ID') ? findColumn('提案ID') : findColumn(name));
    if (indexes.some(col => col < 0)) return false;
    const legacyValues = [
      _nowJst(), _safeText(who.user), who.source, _safeText(operation),
      _safeText(data.proposal_name), _safeText(data.customer_name), _safeText(data.category),
      "'" + String(data.id), row
    ];
    const cells = Array(width).fill('');
    if (verifiedUsageId) {
      let col = findColumn(USAGE_ID_COLUMN);
      if (col < 0) {
        if (header.includes(USAGE_ID_COLUMN)) return false;
        col = width;
        log.getRange(1, col + 1).setValue(USAGE_ID_COLUMN).setFontWeight('bold');
      }
      cells[col] = verifiedUsageId;
      legacyValues[2] = 'Google本人確認（社内DB）';
    }
    indexes.forEach((col,i) => { cells[col]=legacyValues[i]; });
    log.appendRow(cells);
    return true;
  } catch (err) {
    console.error('使用者ログ追記失敗: ' + err);
    return false;
  }
}

function _tokenOk(token) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN') || '';
  return !expected || String(token || '') === expected;
}

function _nowJst() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
}

// 1行目ヘッダー → { 列名: 列番号(1始まり) }。不足列は右端に追加
function _headerMap(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const header = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
  const map = {};
  header.forEach((h, i) => { if (h) map[h] = i + 1; });
  // Main ledger header aliases; public/browser payload retains the existing wire key.
  const idColumns = header.map((h,i) => ['id','proposal_id','提案ID'].includes(h) ? i + 1 : 0).filter(Boolean);
  if (idColumns.length > 1) throw new Error('Duplicate proposal ID column');
  if (idColumns.length === 1) map.id = idColumns[0];
  let next = header.filter(h => h).length ? lastCol + 1 : 1;
  COLUMNS.forEach(c => {
    if (!map[c]) { sheet.getRange(1, next).setValue(c); map[c] = next++; }
  });
  return map;
}

// シート内で重複しない数値ID（ミリ秒ベース）
function _newId(sheet, map, lastRow) {
  const used = lastRow >= 2
    ? sheet.getRange(2, map.id, lastRow - 1, 1).getValues().map(r => String(r[0]))
    : [];
  let id = Date.now();
  while (used.indexOf(String(id)) !== -1) id++;
  return String(id);
}

function _toNumber(v) {
  const n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
  return isFinite(n) ? n : 0;
}

// 数式インジェクション対策（= + - @ で始まる文字列は文字列として保存）
function _safeText(v) {
  const s = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function _admitsProtectedBridge(data) {
  if (!data || !['verifiedProposalIndex','verifiedProposalCalculation','verifiedPaymentPlanUpdate','verifiedProposalUpdate','verifiedPrivateProposalCreate'].includes(data.action)
    || typeof data.time!=='string' || !/^[0-9]{13}$/.test(data.time) || Math.abs(Date.now()-Number(data.time))>120000
    || typeof data.bridgeProof!=='string' || !/^[a-f0-9]{64}$/.test(data.bridgeProof)) return false;
  const secret=PropertiesService.getScriptProperties().getProperty('JIBUNDEN_HEARING_LOG_SECRET')||'';
  if(secret.length<32)return false;
  const expected=_proposalHexHmac(secret,['jibunden-bridge-admission-v1',data.action,data.time].join('\n'));
  let diff=0;
  for(let i=0;i<64;i++) diff|=expected.charCodeAt(i)^data.bridgeProof.charCodeAt(i);
  return diff===0;
}
function doPost(e) {
  let data;
  try {
    const raw=(e&&e.postData&&e.postData.contents)||'{}';
    if(_canonicalProtectedOnly()&&raw.length>125000)return _json({ok:false,error:'unauthorized'});
    data=JSON.parse(raw);
  }catch{return _json({ok:false,error:'invalid'});}
  // Do not let unsigned traffic take the same lock as the working legacy deployment.
  if(_canonicalProtectedOnly()&&!_admitsProtectedBridge(data))return _json({ok:false,error:'unauthorized'});
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (data.action === 'verifiedProposalIndex') return _proposalIndexForTool(data);
    if (data.action === 'verifiedProposalCalculation') return _proposalCalculationForTool(data);
    if (data.action === 'verifiedPaymentPlanUpdate') return _verifiedPaymentPlanUpdate(data);
    if (data.action === 'verifiedProposalUpdate') return _verifiedProposalUpdate(data);
    if (data.action === 'verifiedPrivateProposalCreate') return _verifiedPrivateProposalCreate(data);
    // Legacy usage signatures attest an ID only, not a complete authorized write.
    // In canonical protected mode, only the action-specific handlers above can write.
    if (_canonicalProtectedOnly()) return _json({ok:false,status:'error',error:'authenticated proposal save required'});
    if (!_tokenOk(data.token)) return _json({ ok: false, status: 'error', error: 'unauthorized' });
    if (PropertiesService.getScriptProperties().getProperty('JIBUNDEN_LOCK_RAW_WRITES') === 'enforce' && !_verifiedUsageId(data))
      return _json({ok:false,status:'error',error:'authenticated proposal save required'});

    if (!data.id) return _json({ ok: false, status: 'error', error: 'id required' });

    const verifiedUsageId = _verifiedUsageId(data);
    if (data.usageAudit != null && !verifiedUsageId)
      return _json({ ok: false, status: 'error', error: 'unverified audit' });
    const who = _resolveUser(data);
    // 使用者が特定できない（ゲスト）保存は拒否：データもログも書き込まない
    if (who.user === GUEST_USER) return _json({ ok: false, status: 'error', error: 'user required' });
    const sheet = _sheet();
    if (sheet.getName() === LOG_SHEET_NAME) throw new Error('メインデータシートが見つかりません');
    const map = _headerMap(sheet);
    const width = Math.max(sheet.getLastColumn(), ...Object.values(map));

    // id で既存行を検索
    const lastRow = sheet.getLastRow();
    let target = -1;
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, map.id, lastRow - 1, 1).getValues();
      const idx = ids.findIndex(r => String(r[0]) === String(data.id));
      if (idx !== -1) target = idx + 2;
    }
    let action = target === -1 ? 'inserted' : 'updated';

    // 上書き保護：既存行の作成者が保存者と異なる場合は上書きせず、新しいIDで新規行として追加
    const requester = String(data.author || '').trim() || who.user;
    if (action === 'updated') {
      const owner = String(sheet.getRange(target, map.author).getValue() || '').replace(/^'/, '').trim();
      if (owner && owner !== requester) {
        if (verifiedUsageId) return _json({ ok: false, status: 'error', error: 'registered ID conflict' });
        data.id = _newId(sheet, map, lastRow);
        target = -1;
        action = 'forked';
      }
    }
    if (target === -1) target = lastRow + 1;

    // 既存行を読み、管理列だけ上書き（他の手入力列は保持）
    const row = action === 'updated'
      ? sheet.getRange(target, 1, 1, width).getValues()[0]
      : new Array(width).fill('');
    COLUMNS.forEach(c => {
      let v = data[c];
      if (c === 'id') v = String(data.id);
      else if (c === 'author') v = _safeText(requester); // 未入力なら使用者で補完
      else if (c === 'updated_at') v = _nowJst();           // サーバー側でJST確定
      else if (NUMBER_COLUMNS.indexOf(c) !== -1) v = _toNumber(v);
      else v = _safeText(v);
      row[map[c] - 1] = v;
    });

    // id はテキスト書式（13桁の数値丸め・指数表記を防止）
    sheet.getRange(target, map.id).setNumberFormat('@');
    sheet.getRange(target, 1, 1, width).setValues([row]);

    const opLabel = { inserted: '新規保存', updated: '上書き保存', forked: '新規保存（他担当者データから分岐）' }[action]
      + (data.operation ? '（' + data.operation + '）' : '');
    const logged = _appendLog(who, opLabel, data, target, verifiedUsageId);
    return _json({ ok: true, status: 'success', action: action, id: String(data.id), row: target, user: who.user, logged: logged });
  } catch (err) {
    return _json({ ok: false, status: 'error', error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 全行を JSON で返す（他端末からの一覧読込用）
// ?action=whoami のときは現在の使用者だけを返す（画面ヘッダー表示用）
// New property is read only by the new canonical deployment; never edit old versions.
function _canonicalProtectedOnly() {
  return PropertiesService.getScriptProperties().getProperty('JIBUNDEN_CANONICAL_PROTECTED_ONLY') === 'enforce';
}

function doGet(e) {
  if (_canonicalProtectedOnly()) return _json({ok:false,error:'unauthorized'});
  try {
    const p = (e && e.parameter) || {};
    if (!_tokenOk(p.token)) {
      return _json({ ok: false, status: 'error', error: 'unauthorized' });
    }
    if (p.action === 'ping') {
      return _json({ ok: true, status: 'success', version: VERSION, sheet: _sheet().getName() });
    }
    if (_canonicalProtectedOnly()) return _json({ok:false,status:'error',error:'authenticated proposal history required'});
    if (p.action === 'whoami') {
      const who = _resolveUser({ author: p.author });
      return _json({ ok: true, status: 'success', user: who.user, source: who.source });
    }
    if (_rawHistoryGuard()) return _json({ok:false,status:'error',error:'authenticated proposal history required'});
    const sheet = _sheet();
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return _json({ ok: true, status: 'success', rows: [] });

    const map = _headerMap(sheet);
    const width = sheet.getLastColumn();
    const values = sheet.getRange(2, 1, lastRow - 1, width).getValues();
    const rows = values
      .filter(r => String(r[map.id - 1]).trim() !== '')
      .map(r => {
        const o = {};
        COLUMNS.forEach(c => {
          const v = r[map[c] - 1];
          o[c] = v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : v;
        });
        o.id = String(o.id);
        return o;
      });
    return _json({ ok: true, status: 'success', rows: rows });
  } catch (err) {
    return _json({ ok: false, status: 'error', error: String(err) });
  }
}

function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function _rawHistoryGuard() {
  return PropertiesService.getScriptProperties().getProperty('JIBUNDEN_LOCK_RAW_HISTORY') === 'enforce';
}

function _proposalIndexForTool(data) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('JIBUNDEN_HEARING_LOG_SECRET') || '';
  const t = String(data.time || '');
  const signature = String(data.signature || '');
  if (secret.length < 32 || !/^[0-9]{13}$/.test(t) || Math.abs(Date.now()-Number(t))>90000 || !/^[0-9a-f]{64}$/.test(signature))
    return _json({ok:false,status:'error',error:'unauthorized'});
  const expected = Utilities.computeHmacSha256Signature('jibunden-proposal-index-v1\n'+t,secret,Utilities.Charset.UTF_8)
    .map(v=>(v & 255).toString(16).padStart(2,'0')).join('');
  let difference=0;
  for(let i=0;i<64;i++) difference |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if(difference!==0)return _json({ok:false,status:'error',error:'unauthorized'});
  const sheet = _sheet();
  const lastRow = sheet.getLastRow();
  if(lastRow<2)return _json({ok:true,rows:[]});
  const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(x=>x.trim());
  const pick=names=>{
    const hits=headers.flatMap((header,index)=>names.includes(header)?[index+1]:[]);
    if(hits.length!==1)throw new Error('invalid proposal index columns');
    return sheet.getRange(2,hits[0],lastRow-1,1).getDisplayValues().map(row=>row[0]);
  };
  const ids=pick(['id','proposal_id','提案ID']), dates=pick(['updated_at']), cats=pick(['category']);
  const allowed=['pv','pv_battery','solar_only','battery','repower'];
  const rows=ids.flatMap((id,i)=>/^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id))?
   [{id,updatedAt:/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(dates[i])?dates[i]:null,
     category:allowed.includes(cats[i])?cats[i]:null}]:[]);
  return _json({ok:true,rows});
}


// This response is for the authenticated server bridge, never a browser.
// Restrict reads to the exact authorized record; its public projection is server-side.
function _proposalCalculationForTool(data) {
  const secret = PropertiesService.getScriptProperties().getProperty('JIBUNDEN_HEARING_LOG_SECRET') || '';
  const id = data.id;
  const t = data.time;
  const signature = data.signature;
  if (typeof id!=='string'||!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id))||
      typeof t!=='string'||!/^[0-9]{13}$/.test(t)||Math.abs(Date.now()-Number(t))>90000||
      typeof signature!=='string'||!/^[0-9a-f]{64}$/.test(signature)||secret.length<32)
    return _json({ok:false,error:'unauthorized'});
  const expected = Utilities.computeHmacSha256Signature(['jibunden-proposal-calculation-v1',id,t].join('\n'),
    secret,Utilities.Charset.UTF_8).map(v=>(v&255).toString(16).padStart(2,'0')).join('');
  let diff=0;
  for(let i=0;i<64;i++) diff |= expected.charCodeAt(i)^signature.charCodeAt(i);
  if(diff) return _json({ok:false,error:'unauthorized'});
  const sheet=_sheet();
  const lastRow=sheet.getLastRow();
  if(lastRow<2)return _json({ok:false,error:'not_available'});
  const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(x=>x.trim());
  const header=names=>headers.flatMap((h,i)=>names.includes(h)?[i+1]:[]);
  const idColumn=header(['id','proposal_id','提案ID']);
  const jsonColumn=header(['json_data']);
  if(idColumn.length!==1||jsonColumn.length!==1)return _json({ok:false,error:'not_available'});
  const ids=sheet.getRange(2,idColumn[0],lastRow-1,1).getDisplayValues();
  const matches=ids.flatMap((cell,i)=>cell[0]===id?[i+2]:[]);
  if(matches.length!==1)return _json({ok:false,error:'not_available'});
  const raw=sheet.getRange(matches[0],jsonColumn[0],1,1).getValue();
  if(typeof raw!=='string'||raw.length>100000||
      sheet.getRange(matches[0],idColumn[0],1,1).getDisplayValue()!==id)
    return _json({ok:false,error:'not_available'});
  return _json({ok:true,id,json_data:raw,revision:_paymentPlanRevision(secret,id,raw)});
}

function _proposalHexHmac(secret,value) {
  return Utilities.computeHmacSha256Signature(value,secret,Utilities.Charset.UTF_8)
    .map(v=>(v&255).toString(16).padStart(2,'0')).join('');
}
function _paymentPlanRevision(secret,id,raw) {
  return _proposalHexHmac(secret,JSON.stringify(['payment-plan-revision-v1',id,raw]));
}
function _verifiedPaymentPlanUpdate(data) {
  const properties=PropertiesService.getScriptProperties();
  if(properties.getProperty('JIBUNDEN_PROPOSAL_PAYMENT_WRITE')!=='enforce')
    return _json({ok:false,error:'disabled'});
  const secret=properties.getProperty('JIBUNDEN_HEARING_LOG_SECRET')||'';
  const {id,time,revision,paymentJson,signature}=data;
  const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
  if(secret.length<32||typeof id!=='string'||!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id))||
     typeof time!=='string'||!/^[0-9]{13}$/.test(time)||Math.abs(Date.now()-Number(time))>90000||
     !hex(signature)||!hex(revision)||typeof paymentJson!=='string'||paymentJson.length>12000)
    return _json({ok:false,error:'unauthorized'});
  const expected=_proposalHexHmac(secret,JSON.stringify(['verified-payment-plan-update-v1',id,time,revision,paymentJson]));
  let diff=0;
  for(let i=0;i<64;i++)diff|=signature.charCodeAt(i)^expected.charCodeAt(i);
  if(diff)return _json({ok:false,error:'unauthorized'});
  let plan;
  try{plan=JSON.parse(paymentJson);}catch(_){return _json({ok:false,error:'invalid_plan'});}
  if(!plan||typeof plan!=='object'||Array.isArray(plan)||plan.version!==1)
    return _json({ok:false,error:'invalid_plan'});
  const sheet=_sheet(),n=sheet.getLastRow();
  if(n<2)return _json({ok:false,error:'not_available'});
  const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(x=>x.trim());
  const columns=names=>headers.flatMap((x,i)=>names.includes(x)?[i+1]:[]);
  const ids=columns(['id','proposal_id','提案ID']),jsons=columns(['json_data']);
  if(ids.length!==1||jsons.length!==1)return _json({ok:false,error:'not_available'});
  const matches=sheet.getRange(2,ids[0],n-1,1).getDisplayValues().flatMap((r,i)=>r[0]===id?[i+2]:[]);
  if(matches.length!==1)return _json({ok:false,error:'not_available'});
  const row=matches[0],cell=sheet.getRange(row,jsons[0],1,1),raw=cell.getValue();
  if(typeof raw!=='string'||raw.length>100000||cell.getFormula()||
     sheet.getRange(row,ids[0],1,1).getDisplayValue()!==id)return _json({ok:false,error:'not_available'});
  if(_paymentPlanRevision(secret,id,raw)!==revision)return _json({ok:false,error:'conflict'});
  let before;
  try{before=JSON.parse(raw);}catch(_){return _json({ok:false,error:'not_available'});}
  if(!before||typeof before!=='object'||Array.isArray(before)||
     (before.id!==undefined&&String(before.id)!==id))return _json({ok:false,error:'not_available'});
  const next=JSON.stringify({...before,paymentPlan:plan});
  if(next.length>49000)return _json({ok:false,error:'too_large'});
  if(cell.getValue()!==raw)return _json({ok:false,error:'conflict'});
  if(next!==raw){
    cell.setValue(next);
    SpreadsheetApp.flush();
    if(cell.getValue()!==next)return _json({ok:false,error:'verification_failed'});
  }
  return _json({ok:true,id,revision:_paymentPlanRevision(secret,id,next)});
}

function _verifiedProposalUpdate(data) {
  const properties=PropertiesService.getScriptProperties();
  if(properties.getProperty('JIBUNDEN_PROPOSAL_UPDATE')!=='enforce')
    return _json({ok:false,error:'disabled'});
  const secret=properties.getProperty('JIBUNDEN_HEARING_LOG_SECRET')||'';
  const {id,time,revision,patchJson,signature}=data;
  const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
  if(secret.length<32||typeof id!=='string'||!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id))||
     typeof time!=='string'||!/^[0-9]{13}$/.test(time)||Math.abs(Date.now()-Number(time))>90000||
     !hex(signature)||!hex(revision)||typeof patchJson!=='string'||patchJson.length>12000)
    return _json({ok:false,error:'unauthorized'});
  const expected=_proposalHexHmac(secret,JSON.stringify(['verified-proposal-update-v1',id,time,revision,patchJson]));
  let diff=0;
  for(let i=0;i<64;i++)diff|=signature.charCodeAt(i)^expected.charCodeAt(i);
  if(diff)return _json({ok:false,error:'unauthorized'});
  let plan;
  try{plan=JSON.parse(patchJson);}catch(_){return _json({ok:false,error:'invalid_plan'});}
  if(!plan||typeof plan!=='object'||Array.isArray(plan)||!Object.keys(plan).length||
     Object.keys(plan).some(k=>['id','cn','customerName','customer_name','address','author','paymentPlan','paymentOptions','__proto__','constructor','prototype'].includes(k)))
    return _json({ok:false,error:'invalid_plan'});
  const sheet=_sheet(),n=sheet.getLastRow();
  if(n<2)return _json({ok:false,error:'not_available'});
  const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(x=>x.trim());
  const columns=names=>headers.flatMap((x,i)=>names.includes(x)?[i+1]:[]);
  const ids=columns(['id','proposal_id','提案ID']),jsons=columns(['json_data']);
  if(ids.length!==1||jsons.length!==1)return _json({ok:false,error:'not_available'});
  const matches=sheet.getRange(2,ids[0],n-1,1).getDisplayValues().flatMap((r,i)=>r[0]===id?[i+2]:[]);
  if(matches.length!==1)return _json({ok:false,error:'not_available'});
  const row=matches[0],cell=sheet.getRange(row,jsons[0],1,1),raw=cell.getValue();
  if(typeof raw!=='string'||raw.length>100000||cell.getFormula()||
     sheet.getRange(row,ids[0],1,1).getDisplayValue()!==id)return _json({ok:false,error:'not_available'});
  if(_paymentPlanRevision(secret,id,raw)!==revision)return _json({ok:false,error:'conflict'});
  let before;
  try{before=JSON.parse(raw);}catch(_){return _json({ok:false,error:'not_available'});}
  if(!before||typeof before!=='object'||Array.isArray(before)||
     (before.id!==undefined&&String(before.id)!==id))return _json({ok:false,error:'not_available'});
  const next=JSON.stringify({...before,...plan});
  if(next.length>49000)return _json({ok:false,error:'too_large'});
  if(cell.getValue()!==raw)return _json({ok:false,error:'conflict'});
  if(next!==raw){
    cell.setValue(next);
    SpreadsheetApp.flush();
    if(cell.getValue()!==next)return _json({ok:false,error:'verification_failed'});
  }
  return _json({ok:true,id,revision:_paymentPlanRevision(secret,id,next)});
}

function _verifiedPrivateProposalCreate(data) {
  const properties=PropertiesService.getScriptProperties();
  if(properties.getProperty('JIBUNDEN_PRIVATE_CREATION')!=='enforce')return _json({ok:false,error:'disabled'});
  const secret=properties.getProperty('JIBUNDEN_HEARING_LOG_SECRET')||'';
  const {id,time,usageId,record,signature}=data;
  if(secret.length<32||typeof id!=='string'||!/^7[0-9]{15}$/.test(id)||!Number.isSafeInteger(Number(id))||
     typeof usageId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(usageId)||
     typeof time!=='string'||!/^[0-9]{13}$/.test(time)||Math.abs(Date.now()-Number(time))>90000||
     typeof record!=='string'||record.length>12000||typeof signature!=='string'||!/^[0-9a-f]{64}$/.test(signature))
    return _json({ok:false,error:'unauthorized'});
  const expected=_proposalHexHmac(secret,JSON.stringify(['verified-private-proposal-create-v1',id,usageId,time,record]));
  let diff=0;
  for(let i=0;i<64;i++)diff|=signature.charCodeAt(i)^expected.charCodeAt(i);
  if(diff)return _json({ok:false,error:'unauthorized'});
  let parsed;
  try{parsed=JSON.parse(record);}catch(_){return _json({ok:false,error:'invalid_record'});}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||String(parsed.id)!==id||
     Object.keys(parsed).some(k=>['cn','customerName','customer_name','address','author','paymentPlan','paymentOptions','notes','__proto__','constructor','prototype'].includes(k)))
    return _json({ok:false,error:'invalid_record'});
  const sheet=_sheet(),width=sheet.getLastColumn(),n=sheet.getLastRow();
  if(n<1||width<1)return _json({ok:false,error:'not_available'});
  const find=(names,headers)=>{const found=headers.flatMap((v,i)=>names.includes(String(v).trim())?[i+1]:[]);return found.length===1?found[0]:0;};
  const headers=sheet.getRange(1,1,1,width).getDisplayValues()[0];
  const idCol=find(['id','提案ID','proposal_id'],headers),jsonCol=find(['json_data'],headers),authorCol=find(['author'],headers),
    nameCol=find(['proposal_name'],headers),atCol=find(['updated_at'],headers);
  if(!idCol||!jsonCol||!authorCol||!nameCol||!atCol)return _json({ok:false,error:'not_available'});
  const match=n<2?[]:sheet.getRange(2,idCol,n-1,1).getDisplayValues().flatMap((r,i)=>r[0]===id?[i+2]:[]);
  if(match.length>1)return _json({ok:false,error:'conflict'});
  const row=match[0]??n+1,author='使用者ID '+usageId,title='提案 '+id;
  const log=_logSheet(),ln=log.getLastRow(),lw=log.getLastColumn();
  if(ln<1||lw<1)return _json({ok:false,error:'not_available'});
  const lh=log.getRange(1,1,1,lw).getDisplayValues()[0];
  const lid=find(['id','提案ID'],lh),luid=find(['使用者ID'],lh),lop=find(['操作内容'],lh);
  if(!lid||!luid||!lop)return _json({ok:false,error:'not_available'});
  if(match.length===1){
    const rowCells=sheet.getRange(row,1,1,width).getValues()[0];
    if(rowCells[jsonCol-1]!==record||rowCells[authorCol-1]!==author)return _json({ok:false,error:'conflict'});
  }else{
    const rowCells=Array(width).fill('');
    rowCells[idCol-1]="'"+id;
    rowCells[jsonCol-1]=record;
    rowCells[authorCol-1]=author;
    rowCells[atCol-1]=_nowJst();
    rowCells[nameCol-1]=title;
    sheet.getRange(row,1,1,width).setValues([rowCells]);
    SpreadsheetApp.flush();
  }
  const read=sheet.getRange(row,1,1,width).getValues()[0];
  if(sheet.getRange(row,idCol,1,1).getDisplayValue()!==id||read[jsonCol-1]!==record||read[authorCol-1]!==author)
    return _json({ok:false,error:'verification_failed'});
  const op='認証済み新規提案';
  const auditCount=()=>{const total=log.getLastRow();if(total<2)return 0;
    const ids=log.getRange(2,lid,total-1,1).getDisplayValues();
    return ids.flatMap((r,i)=>r[0]===id?[i+2]:[]).filter(j=>
      log.getRange(j,luid,1,1).getDisplayValue()===usageId&&log.getRange(j,lop,1,1).getDisplayValue()===op).length;};
  if(auditCount()===0){
    if(!_appendLog({user:'社内ユーザー',source:'Google本人確認（社内DB）'},op,{id,proposal_name:title,customer_name:'',category:''},row,usageId))
      return _json({ok:false,error:'verification_failed'});
    SpreadsheetApp.flush();
  }
  if(auditCount()!==1)return _json({ok:false,error:'verification_failed'});
  return _json({ok:true,id,usageIdLogged:true});
}
