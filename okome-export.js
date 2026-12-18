/* 社長案「お米篇」：既存試算を表示し、30分値がない比較を実績扱いしない。 */
(function (root) {
  'use strict';
  const G='20513C', D='173628', M='4D6457', P='ECF3ED', L='D5E2D9', A='F3D581', R='9B4329', W='FFFFFF';
  const num=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('ja-JP',{maximumFractionDigits:d}):'未確認';
  const yen=v=>num(Math.round(v))+'円', man=(v,d=1)=>num(v/10000,d)+'万円', kwh=v=>num(v)+' kWh';
  const percent=v=>v==null?'未確認':'約'+num(v,1)+'％';
  const delta=(v,what)=>!v?'同額':'約'+man(Math.abs(v))+'の'+what+(v>0?'減':'増');
  const canUse=(mode,c,m)=>root.JibundenOcha.canUse(mode,c,m)&&c.warrantyYears>0;
  let loaded;
  function assetData(base) {
    if(!loaded){
      const keys={cover:'okome/cover',house:'okome/house',warranty:'okome/warranty',bowl:'okome/bowl',logo:'ochapan/logo',azuma:'ochapan/azuma'};
      loaded=Promise.all(Object.entries(keys).map(async ([k,f])=>{
        const r=await fetch(new URL('assets/'+f+'.jpg',base)); if(!r.ok) throw Error('お米篇の画像を読み込めませんでした。');
        const blob=await r.blob(); return [k,await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=reject;rd.readAsDataURL(blob);})];
      })).then(Object.fromEntries).catch(e=>{loaded=undefined;throw e;});
    }
    return loaded;
  }
  function render(pres,{c,m,f,model=false,name='',beforePlan='',afterPlan='',note='',subsidyStatus='',saleNote=''},assets) {
    const who=model?'モデルケース':(name.trim()||'ご自宅'), years=c.warrantyYears, period=years+'年間';
    const n=(v)=>Number.isFinite(v)?v:0;
    const direct=n(c.directConsumptionKWh), stored=n(c.batteryConsumptionKWh);
    const roof=f.usage>0?100*f.generation/f.usage:null, purchased=Math.max(0,n(m.remainKWh));
    const okSub=f.subsidy>0&&!['none','unconfirmed','確認中','なし','対象外'].includes(String(subsidyStatus).trim());
    const grossGap=f.savingsWithout, monthly=c.monthlyElectricBill-m.remainBill;
    const earned=okSub?f.subsidy:0;
    const stdFooter='入力条件に基づく概算です。将来の実績を保証するものではありません。';
    const normalized=model?'':note.trim().replace(/\s+/g,' ');
    function wrap(s,width){const arr=Array.from(s),lines=[]; for(let i=0;i<arr.length;i+=width)lines.push(arr.slice(i,i+width).join(''));return lines;}
    let page=0;
    const unit=x=>x/54;
    function frame(title='',desc='',foot=stdFooter) {
      const sl=pres.addSlide(); page++; sl.background={color:'FDFCFA'};
      const box=(x,y,w,h,color)=>{if(w>0&&h>0)sl.addShape(pres.ShapeType.rect,{x:unit(x),y:unit(y),w:unit(w),h:unit(h),line:{transparency:100},fill:{color}});};
      const tx=(t,x,y,w,h,s=13,o={})=>{
        t=String(t);const width=Array.from(t).reduce((a,ch)=>a+(/^[\x20-\x7e]$/.test(ch)?.55:1),0);
        const fontSize=Math.min(s,(w-4)/(Math.max(1,width)*1.03));
        sl.addText(t,{x:unit(x),y:unit(y),w:unit(w),h:unit(h),fontFace:o.serif?'Yu Mincho':'Yu Gothic',fontSize,margin:0,wrap:false,align:o.align||'left',valign:'mid',color:o.color||D,bold:o.bold||o.serif,lang:'ja-JP'});
      };
      const img=(k,x,y,w,h)=>{if(assets[k])sl.addImage({data:assets[k],x:unit(x),y:unit(y),w:unit(w),h:unit(h)});};
      const band=(a,b='',y=299)=>{box(28,y,664,55,G);tx(a,41,y+3,638,25,16,{color:A,bold:true,align:'center'});if(b)tx(b,41,y+26,638,23,11,{color:W,align:'center'});};
      const card=(x,y,w,label,v,small='')=>{box(x,y,w,92,P);tx(label,x+12,y+5,w-24,21,12,{bold:true});tx(v,x+12,y+26,w-24,38,27,{serif:true,color:G});tx(small,x+12,y+65,w-24,18,10,{color:M});};
      const rows=(columns,data,y=98,rh=36)=>{
        const areas=columns.map((v,i)=>({name:v[0],w:v[1],x:29+columns.slice(0,i).reduce((a,b)=>a+b[1],0)}));
        box(29,y,662,26,G);
        areas.forEach(o=>tx(o.name,o.x+6,y,o.w-12,26,11,{color:W,bold:true}));
        data.forEach((r,i)=>{const q=y+26+i*rh;if(i%2===0)box(29,q,662,rh,P);box(29,q+rh,662,.65,L);
          r.forEach((t,j)=>{const a=areas[j];tx(t,a.x+6,q,a.w-12,rh,13,{bold:j===0||j===r.length-1,color:j===r.length-1?G:D});});});
      };
      if(title){
        img('logo',603,19,88,28);tx(title,29,12,552,44,25,{serif:true});
        tx(desc,30,56,660,26,13,{color:M});
        box(29,362,662,.75,L);img('azuma',30,370,86,28);
        tx(foot,128,368,model?467:526,29,9,{color:M});
        if(model)tx('モデルケース',599,368,67,28,9,{bold:true,align:'right'});
        tx(String(page).padStart(2,'0'),668,367,23,29,11,{align:'right'});
      }
      return {tx,box,img,band,card,rows};
    }
    {
      const p=frame();p.img('cover',117,4,486,322);
      p.img('logo',32,344,145,46);p.box(196,339,493,53,G);
      p.tx(who+'　太陽光発電と蓄電池のご提案',207,339,474,53,22,{serif:true,color:W,align:'center'});
    }
    {
      const p=frame(who+'の電気の使い方と料金プラン',[c.familyComposition,c.lifestyleNote].filter(Boolean).join('。')||'入力された年間使用量と料金条件を整理しました。');
      p.card(29,91,212,'月々の電気代（平均）',yen(c.monthlyElectricBill));
      p.card(254,91,212,'年間使用量',kwh(f.usage));
      p.card(479,91,212,'平均購入単価','約'+num(c.currentUnitPrice,1)+'円/kWh');
      p.rows([['比較する料金プラン',255],['入力内容・計算方法',407]],[['導入前',beforePlan||'入力プラン'],['導入後',afterPlan||'入力プラン']],206,33);
      p.tx(c.beforeBillLabel||'入力値をもとに試算。実績と推定値は区別します。',30,305,661,31,12,{color:M});
    }
    {
      const p=frame('このまま電気を買い続けたら','現在の電気の使い方が続く場合。後半の比較もこの基準を使います。');
      p.card(29,92,321,period+'の比較基準','約'+man(f.baseline),'現行ツールの導入前電気代');
      p.card(372,92,319,'月平均の比較基準',yen(c.monthlyElectricBill),c.beforeBillLabel||'入力条件から試算');
      p.rows([['期間',285],['買い続ける場合の電気代',377]],[['1年間',yen(m.annualBill)],[period,'約'+man(f.baseline)]],208,32);
      p.band(c.escalationRate?'電気代は年'+num(c.escalationRate,2)+'％上がると仮定':'電気代の年上昇は見込んでいません', '30分別の再計算ではなく、現行ツールの計算条件です。');
    }
    {
      const p=frame(who+'の「じぶん電気」プラン','昼は屋根でつくった電気を使い、余った分は蓄電池へ。');
      p.img('house',28,87,294,193);
      [['太陽光パネル',num(c.solarCapacityKW,2)+' kW'],['初年度の発電見込み',kwh(f.generation)],['蓄電池の容量',num(c.batteryCapacityKWh,2)+' kWh'],['機器の保証期間','契約前に確認']].forEach(([l,v],i)=>{const y=94+i*43;p.tx(l,345,y,185,31,13,{bold:true});p.tx(v,535,y,154,31,17,{align:'right',color:G,serif:true});p.box(345,y+34,343,.7,L);});
      p.band('設備・工事費（税込）　約'+man(f.gross),'補助金を差し引く前の金額。正式なお見積りでご確認ください。');
    }
    {
      const p=frame('電気は、買うよりつくるほうが安い？','単価の差がそのまま節約額になるわけではありません。');
      p.card(29,97,321,'電力会社から買うと','平均 約'+num(c.currentUnitPrice,1)+'円/kWh','導入前の入力条件による平均単価');
      p.card(371,97,320,'わが家でつくると',f.unitWithout==null?'未確認':'約'+num(f.unitWithout,1)+'円/kWh','売電分を含む総発電量あたりの設備・工事費');
      p.rows([['発電の前提',334],['見込み',328]],[['初年度',kwh(f.generation)],[period+'の総発電量',kwh(f.generation*years)]],205,32);
      p.band('設備・工事費 ÷ '+period+'の総発電量','現行ツールと同じく発電量が毎年一定とした単価。金利・点検・保証外費用は別です。');
    }
    {
      const p=frame('うちの電気、何割が「わが家産」になる？','屋根でつくれる量と、実際に家で使える量は違います。');
      p.card(29,92,319,'年間使用量に対する屋根の発電量',percent(roof),kwh(f.generation)+' ÷ '+kwh(f.usage));
      p.card(371,92,320,'使用する電気のうち、わが家産（自給率）',percent(f.useShare),kwh(f.self)+' ÷ '+kwh(f.usage));
      p.rows([['使う電気の内訳',280],['年間電力量',160],['参考',222]],[['太陽光を直接使う',kwh(direct),'発電のうち自宅で使う割合'],['蓄電池から使う',kwh(stored),'自家消費率 '+percent(f.generationShare)],['電力会社から買う',kwh(purchased),'現行ツールの推計']],193,24);
      p.band(monthly===0?'月々の電気代は同額です。':'月約'+yen(Math.abs(monthly))+'の'+(monthly>0?'削減':'増加')+'です。','月平均 '+yen(c.monthlyElectricBill)+' → 約'+yen(m.remainBill)+'。設備費と売電収入は次のページで比較。');
    }
    {
      const p=frame('電気代が下がると、家計の負担はどうなる？',period+'の電気代に設備費と売電収入を含めて比べます。');
      p.rows([['比較項目',266],['計算条件',229],['金額',167]],[['導入前の電気代','今のまま買い続ける',yen(f.baseline)],['導入後の電気代','電力会社へ支払う分',yen(f.electricityAfter)],['売電収入','試算した買取収入',yen(f.sellRevenue)],['設備・工事費','補助金なし',yen(f.gross)],['導入後の総支出','設備費＋電気代−売電収入',yen(f.totalWithout)]],95,33);
      p.band('導入前と比べると '+delta(grossGap,'負担'),'補助金なし・現金購入。月々の電気代の差とは別の比較です。');
    }
    {
      const p=frame('機器の保証と、停電への備え','どこまで保証され、停電時に何を使えるかを確かめます。');
      p.img('warranty',29,68,292,210);
      p.card(360,105,329,'機器の保証期間','契約前に確認','試算期間とは別。製品・出力・蓄電容量は保証書を確認');
      p.tx('修理時の工事費や出張費も、契約前に確認します。',360,224,329,36,13,{color:M});
      p.band('停電のとき、ご家族で何を使いたいですか？','使える回路・家電・時間は、蓄電残量や日照、設備出力により変わります。');
    }
    if(okSub){
      const p=frame(period+'の総支出は、補助金でどう変わる？','入力した補助金を受け取れた場合を参考として並べます。');
      p.rows([['条件',254],['設備・工事費の自己負担',205],['総支出',203]],[['買い続ける','―',man(f.baseline)],['補助金なし',man(f.gross),man(f.totalWithout)],['入力した補助金 '+man(earned),man(f.net),man(f.totalWith)]],97,46);
      p.band('補助金なし：'+delta(grossGap,'負担')+'　／　補助金あり：'+delta(f.savingsWith,'負担'),'補助金は対象機器、申請時期、交付条件を確認してからご案内します。');
    }
    {
      const p=frame('蓄電池は、どの大きさが合う？','今の案と、次に比較する条件を分けて表示します。');
      p.rows([['構成',210],['買う電気／年',172],['自給率',115],['位置づけ',165]],[['太陽光のみ','別途試算','―','比較候補'],[num(c.batteryCapacityKWh,2)+' kWh（今回案）',kwh(purchased),percent(f.useShare),'現行ツールの概算'],['別容量の蓄電池','別途試算','―','容量・価格確認後']],98,44);
      p.band('蓄電池の容量だけでなく、追加費用と削減額を比べます。','容量別の数値は同じ需要条件で別々に試算し、売電収入もそろえて比較します。');
    }
    {
      const p=frame('屋根に載せるパネルを増やすと？','容量を増やした場合は、家で使う量と売る量を分けて確認します。');
      p.rows([['条件',278],['発電量／年',182],['家で使う発電分／年',202]],[[num(c.solarCapacityKW,2)+' kW（今回案）',kwh(f.generation),kwh(f.self)],['増設案','別途試算','別途試算']],105,49);
      p.band('屋根に載る枚数、日影、パワコンの出力を確認。','増設の工事費と、買電削減・売電の増加を比べて判断します。');
    }
    {
      const p=frame('もうひとつの選択　お湯を昼に沸かしてみる','昼の発電でお湯を沸かすと、買う電気と余って売る電気が変わります。');
      p.card(29,105,320,'今回案の買う電気／年',kwh(purchased),'現行ツールの推計');
      p.card(371,105,320,'給湯の一部を昼へ','別途試算','30分ごとの使用量・給湯器の設定で確認');
      p.band('売る単価も含め、変えるならいつがよいかを確認。','給湯の時間帯変更による削減額は、現時点では掲載していません。');
    }
    {
      const p=frame(who+'の電気の'+percent(f.useShare)+'を「わが家産」に','昼につくった電気を、ご家族がそろう夜に。');
      p.img('bowl',46,71,209,209);
      p.tx('太陽光 '+num(c.solarCapacityKW,2)+' kW ＋ 蓄電池 '+num(c.batteryCapacityKWh,2)+' kWh',279,89,411,43,20,{serif:true,color:G});
      p.tx(period+'の家計：'+delta(grossGap,'負担')+'（補助金なし）',279,140,411,35,15,{bold:true});
      p.tx('電気の明細、使う時間帯、停電時に使いたい家電を一緒に確認します。',279,176,411,31,11,{color:M});
      if(normalized){p.box(279,214,411,75,P);wrap(normalized,42).slice(0,6).forEach((l,i)=>p.tx(l,290,217+i*11,388,11,8.8,{color:M}));}
      p.band('ご家族に合う容量を一緒に確かめましょう。','買電の時間帯や設置条件によって結果は変わります。');
    }
    {
      const p=frame(period+'の金額は、どう計算したの？','総支出＝設備・工事費＋電力会社に支払う電気代−余った電気の売電収入');
      p.rows([['区分',192],['この帳票の計算前提',470]],[['需要・発電','入力した使用量・発電量を使用。30分別の需給再計算は未反映。'],['蓄電池','入力された放電利用量を使用。容量別・給湯移行は別途試算。'],['電気料金','導入前・後とも選択した条件に基づく現行ツールの試算。'],['経年変化','料金上昇率 '+num(c.escalationRate||0,2)+'％／年。発電・蓄電容量の劣化調整は未反映。'],['売電',saleNote||'選択した売電前提で計算。売電収入 '+yen(f.sellRevenue)]],91,36);
      p.band('この帳票は「現行ツール試算版」です。','社長見本の30分値による試算とは計算方法が異なり、数値は一致するとは限りません。');
    }
    const extra=wrap(normalized,42).slice(6).join('');
    const overflow=wrap(extra,62);
    for(let i=0;i<overflow.length;i+=18){
      const p=frame('ご提案コメント（続き）','前ページの提案コメントの続きです。');
      overflow.slice(i,i+18).forEach((l,j)=>p.tx(l,43,83+j*14.5,632,13,9.7,{color:M}));
    }
    return pres;
  }
  root.JibundenOkome={canUse,assetData,render};
})(globalThis);
