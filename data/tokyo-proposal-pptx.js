/* Presentation only. Inputs come from the generic proposal and no benefit is inferred. */
function tokyoMoneyPart(values, total) {
  if (values.every(x=>String(x).trim()==='')) return null;
  const yen=values.map(x=>String(x).trim()===''?0:Math.round(Number(x)*10000));
  if (yen.some(x=>!Number.isSafeInteger(x)||x<0) || yen.reduce((a,b)=>a+b,0)!==total)
    throw new Error('太陽光・蓄電池・その他の内訳合計を、入力済みの補助金額と一致させてください。');
  return yen;
}

function tokyoSlide(pres,title,badge='') {
  const slide=pres.addSlide();
  slide.background={color:'FFFFFF'};
  const boxes={nav:'173D30',pale:'EAF5EF',green:'23654C',mint:'9CD7B9',orange:'D75413',ink:'183D30',muted:'52675D'};
  const box=(x,y,w,h,color)=>slide.addShape(pres.ShapeType.rect,{x,y,w,h,fill:{color},line:{color}});
  const txt=(v,x,y,w,h,opt={})=>slide.addText(v,{x,y,w,h,fontFace:'Meiryo',fontSize:12,color:boxes.ink,margin:0,fit:'shrink',valign:'middle',...opt});
  box(0,0,10,0.64,boxes.nav);
  txt(title,0.30,0,8.1,0.64,{fontSize:19,bold:true,color:'FFFFFF'});
  txt(badge||'じぶん電気',8.54,0,1.15,0.64,{fontSize:9,bold:true,align:'right',color:'FFFFFF'});
  return {slide,box,txt,...boxes};
}

function tokyoUnitSlide(pres,c,f,confirmed,fit) {
  const s=tokyoSlide(pres,'ご自宅でつくる電気1kWhあたりの設備費');
  const years=c.warrantyYears, kwh=fmt(f.generation*years);
  s.txt('工事費を '+years+'年間でつくる電気の量で割った目安です。',0.32,0.84,9.35,0.33);
  s.txt(years+'年間の想定発電量　年間 '+fmt(f.generation)+' kWh × '+years+'年 ＝ '+kwh+' kWh',0.32,1.35,9.3,0.34,{bold:true});
  const cards=[['補助金なし',f.unitWithout,pptxMan(f.gross,1)+' ÷ '+kwh+' kWh']];
  if(confirmed && f.subsidy>0) cards.push(['補助金あり（交付確定）',f.unitWith,pptxMan(f.net,1)+' ÷ '+kwh+' kWh']);
  else cards.push(['現在の買電単価（平均）',c.currentUnitPrice,'請求額 ÷ 電気使用量']);
  cards.forEach(([label,n,sub],i)=>{
    const x=0.32+i*4.72, color=i?'FFFFFF':s.ink;
    s.box(x,1.86,4.57,1.66,i?s.nav:s.pale);
    s.txt(label,x+0.17,1.99,4.17,0.29,{color,bold:true});
    s.txt(n===null?'算出不可':'約'+n.toFixed(1)+' 円/kWh',x+0.17,2.38,4.17,0.55,{color,bold:true,fontSize:26});
    s.txt(sub,x+0.17,3.04,4.17,0.26,{color,fontSize:10});
  });
  s.txt('買電の平均単価は '+c.currentUnitPrice.toFixed(1)+' 円/kWh。単価の差は、そのまま節約額ではありません。',0.32,3.82,9.3,0.42,{fontSize:11});
  s.txt('売電単価の想定　'+fit.label.replace(/\n/g,' ')+' '+fit.value+' '+fit.sub.replace(/\n/g,' ')+(fit.note?' ／ '+fit.note:''),0.32,4.57,9.3,0.52,{fontSize:9,color:s.muted});
}

function tokyoUsageSlide(pres,c,m,f) {
  const title=f.useShare===null?'家庭で使う電気と、自宅の発電量の比較':'ご家庭で使う電気の約'+f.useShare+'％を、自宅の発電でまかなえます';
  const s=tokyoSlide(pres,title,'試算');
  s.txt('年間使用量 '+fmt(f.usage)+' kWh と、この設備構成での試算です。',0.32,0.84,9.3,0.35);
  [['ご家庭で使う電気のうち',f.useShare,'を自宅の発電でまかなう','年間使用量',f.usage],
   ['太陽光でつくる電気のうち',f.generationShare,'をご家庭で使う','年間発電量',f.generation]].forEach(([label,pct,word,base,val],i)=>{
    const x=0.32+i*4.72;
    s.box(x,1.36,4.57,1.68,s.pale);
    s.txt(label,x+0.16,1.53,4.26,0.26,{bold:true});
    s.txt(pct===null?'要確認':'約'+pct+'％',x+0.16,1.86,1.65,0.57,{fontSize:i?23:28,bold:true,color:s.green});
    s.txt(word,x+1.77,1.99,2.63,0.32,{fontSize:10,bold:true});
    s.txt(fmt(f.self)+' kWh ÷ '+base+' '+fmt(val)+' kWh',x+0.16,2.62,4.25,0.25,{fontSize:10,color:s.muted});
  });
  const used='日中に直接使う分 '+fmt(c.directConsumptionKWh)+' kWh'+(c.batteryCapacityKWh>0?' ＋ 蓄電池から使う分 '+fmt(c.batteryConsumptionKWh)+' kWh':'');
  s.txt(used,0.34,3.18,9.25,0.32,{fontSize:10});
  s.box(0.32,3.65,9.3,1.19,s.nav);
  s.txt('電力会社に支払う毎月の電気代（平均）',0.48,3.76,8.8,0.27,{color:'FFFFFF',bold:true});
  s.txt('現在 '+fmt(c.monthlyElectricBill)+'円　　導入後 約'+fmt(m.remainBill)+'円',0.48,4.10,8.8,0.36,{color:'FFFFFF',bold:true,fontSize:18});
  s.txt(c.warrantyYears+'年間の電気代だけの差：'+pptxHouseholdDifference(f.electricitySavings),0.48,4.51,8.75,0.24,{color:'FFFFFF',fontSize:10});
  s.txt('設備費・売電収入は別ページの総支出に含めます。',0.32,5.04,9.2,0.24,{color:s.muted,fontSize:9});
}

function tokyoExpenseSlide(pres,c,f,status='none') {
  const included=status!=='none';
  const confirmed=status==='confirmed';
  const s=tokyoSlide(pres,
    !included?'補助金を使わない場合の '+c.warrantyYears+'年間の総支出':confirmed?'補助金を活用した '+c.warrantyYears+'年間の総支出':'参考：補助金を受け取れた場合の '+c.warrantyYears+'年間の総支出',
    included?(confirmed?'交付確定':'参考試算'):'試算');
  const electricity=f.electricityAfter-f.sellRevenue;
  const series=[['今のまま買い続ける',[f.baseline],f.baseline],['導入／補助金なし',[f.gross,electricity],f.totalWithout]];
  if(included) series.push([confirmed?'導入／補助金あり':'導入／補助金適用時（未確定）',[f.net,electricity],f.totalWith]);
  s.txt('現状の電気代　／　設備費の自己負担　／　導入後の電気代（売電差引後）',0.34,0.90,9.22,0.30,{fontSize:10});
  const cap=Math.max(1,...series.map(a=>a[1].reduce((acc,n)=>acc+Math.max(n,0),0)));
  series.forEach(([label,parts,total],i)=>{
    const y=1.40+i*(included?0.78:1.08);
    s.txt(label,0.34,y,2.30,0.41,{bold:true,fontSize:11});
    let x=2.70;
    parts.forEach((value,j)=>{
      const w=Math.max(0,value)/cap*5.13;
      if(w>0) s.box(x,y,w,0.41,i===0?s.orange:j===0?s.green:s.mint);
      x+=w;
    });
    s.txt('約'+pptxMan(total),8.00,y,1.53,0.41,{bold:true,fontSize:16,align:'right'});
  });
  const neg=electricity<0?'　※売電が導入後の電気代を上回るため、その相殺分は棒に出さず総支出額に反映。':'';
  s.txt('補助金なしの内訳：工事費 '+pptxMan(f.gross,1)+' ＋ 電気代 約'+pptxMan(f.electricityAfter)+' − 売電収入 約'+pptxMan(f.sellRevenue)+neg,0.34,3.59,9.26,0.45,{color:s.muted,fontSize:9.5});
  s.box(0.32,4.30,9.3,0.87,s.nav);
  const difference='補助金なし　'+pptxHouseholdDifference(f.savingsWithout);
  s.txt(included?difference+'　／　'+(confirmed?'交付確定':'受給できた場合')+'　'+pptxHouseholdDifference(f.savingsWith):'設備費と売電収入を含めると　'+difference,
    0.48,4.30,8.98,0.87,{color:'FFFFFF',bold:true,fontSize:16});
  s.txt('現金購入の試算です。端数処理により、表示した内訳と合計が一致しない場合があります。',0.32,5.29,9.28,0.22,{color:s.muted,fontSize:8});
}

function tokyoSubsidySlide(pres,c,f,status,parts,program='') {
  const confirmed=status==='confirmed';
  const s=tokyoSlide(pres,confirmed?'交付確定した補助金と実質負担':'参考：補助金を受け取れた場合の実質負担',confirmed?'交付確定':'参考試算');
  s.txt(program||'案件ごとに入力された補助金額で計算しています。',0.32,0.82,9.26,0.40);
  [0.32,5.03].forEach(x=>s.box(x,1.42,4.57,2.19,s.pale));
  s.txt(confirmed?'補助金（交付確定額）':'補助金（申請予定・審査中の見込み額）',0.50,1.55,4.16,0.30,{bold:true});
  const itemized=(parts||[]).map((n,i)=>n>0?['太陽光','蓄電池','その他'][i]+' '+pptxMan(n,2):'').filter(Boolean).join(' ／ ');
  s.txt(itemized||'内訳は交付関係書類・制度要領で確認',0.50,1.99,4.16,0.47,{fontSize:10,color:s.muted});
  s.txt('合計　'+pptxMan(f.subsidy,2),0.50,2.73,4.16,0.50,{fontSize:25,bold:true});
  s.txt('補助金を差し引いた設備費',5.21,1.55,4.16,0.30,{bold:true});
  s.txt(pptxMan(f.net,2),5.21,2.08,4.16,0.59,{fontSize:28,bold:true});
  s.txt('税込工事費 '+pptxMan(f.gross,1)+' − 補助金 '+pptxMan(f.subsidy,2),5.21,2.89,4.16,0.35,{fontSize:10});
  s.box(0.32,3.87,9.28,0.92,s.nav);
  s.txt(c.warrantyYears+'年間の総支出の差：補助金なし '+pptxHouseholdDifference(f.savingsWithout)+' ／ '+(confirmed?'交付確定':'受給できた場合')+' '+pptxHouseholdDifference(f.savingsWith),0.48,3.87,8.95,0.92,{fontSize:14,color:'FFFFFF',bold:true});
  s.txt(confirmed?'提出前に交付確定通知と照合してください。':'未確定のため参考です。対象設備・対象経費・併用・FIT/FIP・事前申請の条件を公式資料で確認してください。',0.32,5.02,9.25,0.36,{fontSize:9,color:s.muted});
}

function tokyoSummarySlide(pres,c,m,f,confirmed,name,pending) {
  const s=tokyoSlide(pres,(name?name+'　':'')+'「じぶん電気」ご提案まとめ');
  s.txt(f.useShare===null?'年間使用量に対する自家消費量は要確認です。':'ご家庭が使う電気の約'+f.useShare+'％を、自宅の発電でまかなえる見込みです。',0.32,0.84,9.24,0.36);
  s.txt(c.warrantyYears+'年間の総支出（設備費・売電収入を含む試算）',0.32,1.32,9.24,0.32,{bold:true});
  const totals=[
    ['今のまま買い続けると',f.baseline,'設備を導入しない場合'],
    ['じぶん電気を導入すると',confirmed?f.totalWith:f.totalWithout,confirmed?'設備費を含む・交付確定額を反映':'設備費を含む・補助金なし'],
  ];
  totals.forEach(([label,yen,detail],i)=>{
    const x=0.32+i*4.71, color=i?'FFFFFF':s.ink;
    s.box(x,1.75,4.57,1.45,i?s.nav:s.pale);
    s.txt(label,x+0.18,1.86,4.21,0.30,{color,bold:true,fontSize:14});
    s.txt('約'+pptxMan(yen),x+0.18,2.16,4.21,0.57,{color,bold:true,fontSize:29});
    s.txt(detail,x+0.18,2.77,4.21,0.25,{color,fontSize:10});
  });
  s.txt(c.warrantyYears+'年間で '+pptxHouseholdDifference(confirmed?f.savingsWith:f.savingsWithout),0.44,3.33,9.05,0.47,{fontSize:20,bold:true});
  if(pending){
    s.box(0.32,3.95,9.28,0.54,s.pale);
    s.txt('参考｜補助金を受け取れた場合（未確定）：総支出 約'+pptxMan(pending.totalWith)+' ／ '+pptxHouseholdDifference(pending.savingsWith),0.49,4.00,8.93,0.44,{fontSize:12,bold:true});
  }
  s.txt('月々の電気代：現在 '+fmt(c.monthlyElectricBill)+'円 → 導入後 約'+fmt(m.remainBill)+'円（試算）',0.32,4.70,9.24,0.29,{fontSize:11});
  s.txt('停電時に使える回路・機器・時間は、設備の出力や蓄電池の残量などで変わります。',0.32,5.10,9.24,0.25,{fontSize:9,color:s.muted});
}

function tokyoClosingSlide(pres,name,comment,estimateBasis) {
  const s=tokyoSlide(pres,(name?name+'　':'')+'ご提案コメント');
  s.box(0.32,1.05,9.28,3.63,s.pale);
  s.txt(comment,0.62,1.37,8.68,2.96,{fontSize:17,valign:'top'});
  s.txt(estimateBasis,0.32,5.06,9.24,0.29,{fontSize:9,color:s.muted});
}
