/* 社長案「お米篇」：既存試算を表示し、30分値がない比較を実績扱いしない。 */
(function (root) {
  'use strict';
  const G='154935', J='007A52', D='16352B', M='425F50', P='ECF3ED', L='B9CFC1', A='F3D581', R='9B4329', W='FFFFFF';
  const num=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('ja-JP',{maximumFractionDigits:d}):'未確認';
  const yen=v=>num(Math.round(v))+'円', man=(v,d=1)=>num(v/10000,d)+'万円', kwh=v=>num(v)+' kWh';
  const percent=v=>v==null?'未確認':'約'+num(v,1)+'％';
  const delta=(v,what)=>!v?'同額':'約'+man(Math.abs(v))+'の'+what+(v>0?'減':'増');
  const canUse=(mode,c,m)=>root.JibundenOcha.canUse(mode,c,m)&&c.warrantyYears>0;
  let loaded;
  function assetData(base) {
    if(!loaded){
      const keys={cover:'okome/cover',house:'okome/house',warranty:'okome/warranty',bowl:'okome/bowl',stamp:'okome/stamp',selfStamp:'okome/self-stamp',warrantyStamp:'okome/warranty-stamp',logo:'ochapan/logo',azuma:'ochapan/azuma'};
      loaded=Promise.all(Object.entries(keys).map(async ([k,f])=>{
        const r=await fetch(new URL('assets/'+f+'.jpg',base)); if(!r.ok) throw Error('お米篇の画像を読み込めませんでした。');
        const blob=await r.blob(); return [k,await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=reject;rd.readAsDataURL(blob);})];
      })).then(Object.fromEntries).catch(e=>{loaded=undefined;throw e;});
    }
    return loaded;
  }
  function render(pres,{c,m,f,model=false,name='',coverRecipient='',beforePlan='',afterPlan='',note='',subsidyStatus='',saleNote='',tariff=null},assets) {
    const who=model?'モデルケース':(name.trim()||'ご自宅'), years=c.warrantyYears, period=years+'年間';
    const warranty='20年保証'+(model?'（例）':'');
    const pastLabel=c.beforeBillLabel||'入力条件による概算';
    const annualBill=nAnnual(c.monthlyElectricBill), usage=f.usage;
    const renewable=0.995;
    // お米篇の設備費単価だけ、初年度を1年目として年0.5%の発電量低下を反映。
    // 本体の総支出、売電収入、保証年数の計算は変更しない。
    const lifetime=f.generation*(1-Math.pow(renewable,years))/(1-renewable);
    const ownRate=lifetime>0&&Number.isFinite(f.gross)?f.gross/lifetime:null;
    const fmtRate=v=>Number.isFinite(v)?v.toLocaleString('ja-JP',{minimumFractionDigits:1,maximumFractionDigits:1})+'円/kWh':'未確認';
    const formatNote='発電量が毎年0.5％ずつ減ると仮定。補助金なしの試算です。金利、点検費、修理・交換費は含めていません。';
    function nAnnual(v){return Number.isFinite(v)?v*12:NaN;}
    const measured=pastLabel==='請求実績（12か月）';
    const avg=usage>0&&annualBill>0?annualBill/usage:null;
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
    const unit=x=>x/72;
    function frame(title='',desc='',foot=stdFooter) {
      const sl=pres.addSlide(); page++; sl.background={color:'FDFDFC'};
      const box=(x,y,w,h,color)=>{if(w>0&&h>0)sl.addShape(pres.ShapeType.rect,{x:unit(x),y:unit(y),w:unit(w),h:unit(h),line:{transparency:100},fill:{color}});};
      const tx=(t,x,y,w,h,s=13,o={})=>{
        const runs=Array.isArray(t)?t:[{text:String(t),options:{color:o.color||D}}];
        const width=Array.from(runs.map(r=>r.text).join('')).reduce((a,ch)=>a+(/^[\x20-\x7e]$/.test(ch)?.55:1),0);
        const fontSize=Math.min(s,(w-4)/(Math.max(1,width)*1.03));
        sl.addText(Array.isArray(t)?runs:runs[0].text,{x:unit(x),y:unit(y),w:unit(w),h:unit(h),fontFace:o.serif?'Noto Serif CJK JP':'Noto Sans CJK JP',fontSize,margin:0,wrap:false,align:o.align||'left',valign:'mid',color:o.color||D,bold:!!(o.bold||o.serif),lang:'ja-JP'});
      };
      const stamp=(x,y,d,label)=>{
        for(const inset of [0,7]){
          sl.addShape('ellipse',{x:unit(x+inset),y:unit(y+inset),w:unit(d-2*inset),h:unit(d-2*inset),line:{color:'F3DDD6',width:inset?1.5:5},fill:{color:W,transparency:100}});
        }
        if(label)tx(label,x,y+d*.27,d,d*.46,38,{color:'F3DDD6',align:'center',serif:true});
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
        const split=Array.isArray(title)?title:(typeof title==='string'&&/[、？]/.test(title)?title.replace(/^(.*?、)(.+)$/,'$1|$2').split('|'):[title]);
        const titleRuns=split.map((t,i)=>({text:t,options:{color:i===1?J:D}}));
        img('logo',603,19,88,28);tx(titleRuns,30,15.5,560,42,23,{serif:true});
        tx(desc,31,59,660,24,13,{color:M});
        box(30,361,660,.7,L);img('azuma',30,369,86,29);
        tx(foot,131,370,model?467:530,25,9.6,{color:M});
        if(model)tx('モデルケース',599,370,67,25,9,{bold:true,align:'right'});
        tx(String(page).padStart(2,'0'),665,369,25,26,13,{align:'right',serif:true,color:G});
      }
      return {tx,box,img,band,card,rows,stamp};
    }
    {
      const p=frame();p.img('cover',117.39,4,485.22,322);
      p.box(30,327,660,.7,L);
      p.img('logo',32,345,145,46);p.box(178,342,512,50,G);
      p.tx((!model&&typeof coverRecipient==='string'&&coverRecipient.trim()?coverRecipient.trim():who)+'　太陽光発電と蓄電池のご提案',189,342,490,50,22,{serif:true,color:W,align:'center'});
    }
    {
      const p=frame([who+'の電気の使い方と','料金プラン'],[c.familyComposition,c.lifestyleNote].filter(Boolean).join('。')||'電気の使い方と、導入前・導入後の料金プランを整理しました。',pastLabel+'に基づく表示です。実績が不足する場合、年間値は換算した目安です。');
      [['月々の電気代（平均）',yen(c.monthlyElectricBill)],['年間使用量',kwh(usage)],['平均購入単価',avg==null?'未確認':'約'+fmtRate(avg)]].forEach(([l,v],i)=>{
        const x=31+i*219;p.tx(l,x,90,208,22,12,{bold:true});p.tx(v,x,112,208,33,24,{serif:true,color:J});
      });
      const tariffRows=tariff?.rows?.length?tariff.rows.map(([window,rate])=>[beforePlan||'導入前',window,rate]):[[beforePlan||'未選択','導入前','—'],[afterPlan||'未選択','導入後','—']];
      p.rows([['電気料金プラン',290],['時間帯／比較区分',152],['買う電気の単価',220]],tariffRows,159,28);
      p.tx((measured?'年間の請求額':'年間の電気代（換算）')+' '+yen(annualBill)+' ÷ '+kwh(usage)+' ＝ 平均 '+fmtRate(avg),31,254,655,23,12,{color:M});
      if(tariff?.rows?.length)p.tx('導入後のプラン：'+(afterPlan||'未選択')+'。時間帯別はツールの設定単価で、基本料金を含みません。',31,282,655,23,12,{color:M});
      p.tx('時間帯・契約電力や単価の適用条件は、電気の明細でご確認ください。',31,310,655,23,12,{color:M});
    }
    {
      const p=frame(['このまま電気を','買い続けたら'],(measured?'過去12か月と同じ電気代':'現在の電気代の目安')+'が続くとしたら、'+period+'でいくらになるでしょうか。','導入前後の比較には、現在のツールに入力された料金条件を使用しています。');
      p.tx(period+'で',31,105,295,40,22,{serif:true,color:G});
      p.tx('約'+man(annualBill*years,0),31,151,290,85,47,{serif:true,color:J});
      p.tx(yen(annualBill)+' × '+years+'年分',31,239,292,30,15,{color:M});
      const baseRows=[['月平均',yen(c.monthlyElectricBill)],[measured?'1年間の実績':'1年間（換算）',yen(annualBill)],...years>10?[['10年間',yen(annualBill*10)]]:[],[period,yen(annualBill*years)]];
      baseRows.forEach(([l,v],i)=>{const y=97+i*44;p.tx(l,346,y,130,37,14,{color:M});p.tx(v,478,y,211,37,17,{serif:true,color:J,align:'right'});p.box(346,y+39,343,.7,L);});
      p.band('導入効果の比較基準：'+period+'で約'+man(f.baseline,1),c.escalationRate?'電気代は年'+num(c.escalationRate,2)+'％上がると仮定して試算。':'電気代の年上昇は見込まず、同じ料金条件で比較。');
    }
    {
      const p=frame(who+'の「じぶん電気」プラン','昼は屋根でつくった電気を使い、余った分は蓄電池へ。');
      p.img('house',28,87,294,193);
      [['太陽光パネル',num(c.solarCapacityKW,2)+' kW'],['初年度の発電見込み',kwh(f.generation)],['蓄電池の容量',num(c.batteryCapacityKWh,2)+' kWh'],['機器の保証期間',warranty]].forEach(([l,v],i)=>{const y=94+i*43;p.tx(l,345,y,185,31,13,{bold:true});p.tx(v,535,y,154,31,17,{align:'right',color:G,serif:true});p.box(345,y+34,343,.7,L);});
      p.tx('※ 適用機器・保証条件は契約前に確認',345,263,344,23,10,{align:'right',color:M});
      p.band('設備・工事費（税込）　約'+man(f.gross),'補助金を差し引く前の金額。正式なお見積りでご確認ください。');
    }
    {
      const p=frame(['電気は、','買うよりつくるほうが安い？'],(model?'このモデルケース':who==='ご自宅'?who:who.replace(/邸$/,'')+'のお宅')+'で、電気を1 kWh買う場合と、屋根で1 kWhつくる場合を比べてみましょう。',formatNote);
      p.box(30,95,660,41,G);
      p.tx('初年度の発電量 '+kwh(f.generation)+'　　'+period+'の予測発電量 約'+kwh(lifetime),38,96,644,35,15.3,{serif:true,color:W,align:'center'});
      p.box(356,154,.7,110,L);
      const roundedOwn=ownRate==null?null:Math.round(ownRate*10)/10;
      const base=Number.isFinite(tariff?.lowest)&&tariff.lowest>0?{value:tariff.lowest,label:tariff.lowestLabel||'時間帯別の最低購入単価',digits:2}:avg==null?null:{value:Math.round(avg*10)/10,label:'平均購入単価',digits:1};
      if(base&&roundedOwn!=null&&roundedOwn<base.value){if(assets.stamp)p.img('stamp',495,143,130,130);else p.stamp(497,145,126,'お得');}
      p.tx('電力会社から買うと',34,153,310,27,15,{bold:true,color:G});
      p.tx('わが家でつくると',381,153,309,27,15,{bold:true,color:G});
      p.tx(avg==null?'平均単価は未確認':'平均 約'+fmtRate(avg),34,184,306,45,28,{serif:true});
      p.tx(ownRate==null?'未確認':'約'+fmtRate(ownRate),379,175,308,55,33.5,{serif:true,color:J});
      p.tx(yen(annualBill)+' ÷ '+kwh(usage),35,230,307,22,12.6,{color:M});
      p.tx(man(f.gross,2)+' ÷ '+kwh(lifetime),381,230,308,22,12.6,{color:M});
      p.tx(measured?'過去12か月の実績。基本料金を含みます。':pastLabel+'をもとにした年間換算です。',35,250,306,21,11.3,{color:M});
      p.tx('売る分も含む総発電量あたりの設備・工事費です。',381,250,309,21,11.3,{color:M});
      p.box(30,281,660,.7,L);
      const comparison=base&&roundedOwn!=null
        ? 'わが家でつくる電気の設備費は、'+base.label+base.value.toFixed(base.digits)+'円'+(roundedOwn<base.value?'を下回ります。':roundedOwn>base.value?'を上回ります。':'と同水準です。')
        : '費用と発電量を確認してから、購入単価と比較します。';
      p.tx(comparison,30,286,660,29,14.7,{serif:true,color:J,align:'center'});
      p.tx('単価の差がそのまま節約額になるわけではありません。家計への効果は、家で使う量と売る量で変わります。',30,318,660,25,11.6,{align:'center'});
    }
    {
      const p=frame(['うちの電気、何割が「','わが家産','」になる？'],'', '初年度の試算です。端数処理により内訳と合計が異なる場合があります。');
      if(assets.selfStamp)p.img('selfStamp',60,75,187,187);else p.stamp(60,100,154,'');
      p.tx(who+'の電気自給率',31,105,211,34,13,{align:'center',bold:true,color:G});
      p.tx(percent(f.useShare),31,137,211,69,46,{align:'center',serif:true,color:J});
      p.tx(kwh(f.self)+' ÷ '+kwh(usage),31,207,211,28,13,{align:'center',color:M});
      p.tx('年間使用量に対する発電量：'+percent(roof),31,252,228,22,10,{align:'center',color:M});
      p.tx('年間使用量 '+kwh(usage)+' の内訳',267,72,422,25,16,{serif:true,color:G});
      const total=direct+stored+purchased;
      let pos=267;
      [[direct,'直接','EDB745',D],[stored,'蓄電池',J,W],[purchased,'購入','284D67',W]].forEach(([v,l,fill,color])=>{
        const w=total>0?422*v/total:0;
        if(w>0){p.box(pos,103,w,24,fill);if(w>29)p.tx(l+' '+num(v/total*100)+'％',pos,103,w,24,10.5,{align:'center',color,bold:true});}pos+=w;
      });
      [['太陽光をそのまま使う',direct],['蓄電池から取り出して使う',stored],['電力会社から買う',purchased]].forEach(([l,v],i)=>{
        const y=134+i*31;p.tx(l,268,y,280,26,13,{bold:true});p.tx(kwh(v),541,y,146,26,14,{align:'right',color:J,bold:true});p.box(268,y+27,420,.7,L);
      });
      p.tx('発電した'+kwh(f.generation)+'のうち、'+percent(f.generationShare)+'を家で使います。',268,239,419,25,12,{color:J,bold:true});
      p.band('初年度の月々の電気代は、平均約'+yen(c.monthlyElectricBill)+'から約'+yen(m.remainBill)+'へ',monthly===0?'月々の電気代は同額です。':'月平均で約'+yen(Math.abs(monthly))+(monthly>0?'下がる':'上がる')+'見込みです。設備費と売電収入は次のページで加えます。');
    }
    {
      const p=frame('電気代が下がると、家計の負担はどうなる？',period+'で減る電気代に、余った電気を売る収入を足し、太陽光と蓄電池の費用を引きます。','補助金なし・現金購入の試算です。金利、点検費、保証外の修理・交換費は含みません。');
      const saving=f.baseline-f.electricityAfter;
      const signed=v=>(v<0?'−':v>0?'＋':'')+yen(Math.abs(v));
      p.rows([[period+'の家計の変化',218],['計算の内訳',279],['金額の目安',165]],[
        ['電気料金が減る分',yen(f.baseline)+' から '+yen(f.electricityAfter)+'へ',signed(saving)],
        ['余った電気の売電収入','買取単価と売電量に基づく試算',signed(f.sellRevenue)],
        ['設備・工事費','太陽光と蓄電池、設置工事を含む',signed(-f.gross)],
        [period+'の収支差額',delta(grossGap,'負担'),signed(grossGap)]],97,36);
      p.band('電気代の削減と売電収入を合わせて約'+man(saving+f.sellRevenue)+'です。',period+'の負担は、買い続ける場合が約'+man(f.baseline)+'、設置する場合が約'+man(f.totalWithout)+'です。');
    }
    {
      const p=frame(['機器の','20年保証','と、停電への備え'],'','保証の内容は機器・プランにより異なります。停電時に使える家電や時間は、出力・蓄電残量・日照で変わります。');
      p.img('warranty',30,70,290,209);
      if(assets.warrantyStamp)p.img('warrantyStamp',404,59,222,222);else p.stamp(468,66,157,'');
      p.tx('太陽光パネル・パワコン・蓄電池',339,75,350,28,15,{bold:true,align:'center',color:G});
      p.tx(warranty,339,105,350,64,39,{serif:true,align:'center',color:J});
      p.tx('どこまで保証がつくのでしょうか？',339,174,350,28,14,{bold:true});
      p.tx('パネル出力や蓄電池容量の保証基準に加え、',339,206,350,23,12,{color:M});
      p.tx('修理時の工事費や出張費も、ご契約前に確認します。',339,232,350,23,12,{color:M});
      p.band('停電のとき、ご家族で何を使いたいですか？','冷蔵庫や照明など、ご希望に合わせて使える回路と時間の目安を確認します。');
    }
    if(okSub){
      const running=f.electricityAfter-f.sellRevenue;
      const p=frame(period+'の総支出は、補助金でどう変わる？','設置後の電気代'+yen(f.electricityAfter)+'から売電収入'+yen(f.sellRevenue)+'を差し引きます。','入力した補助金の参考比較です。対象機器、申請条件、金額は正式な通知等でご確認ください。');
      if(running>=0){
        const mx=Math.max(f.baseline,f.totalWithout,f.totalWith,1);
        [['買い続けた場合の電気代',R],['設備・工事費の自己負担',G],['設置後の電気代 − 売電収入','A4CAA6']].forEach(([l,k],i)=>{p.box(30+i*200,94,9,9,k);p.tx(l,43+i*200,88,i===2?248:185,22,10,{bold:true});});
        [['買い続ける',[[f.baseline,R]],f.baseline],['補助金なし',[[f.gross,G],[running,'A4CAA6']],f.totalWithout],['入力した補助金で',[[f.net,G],[running,'A4CAA6']],f.totalWith]].forEach(([l,segments,total],i)=>{
          const y=127+i*50;let pos=157;p.tx(l,30,y,121,29,12,{bold:true});
          segments.forEach(([v,color])=>{const w=Math.max(0,v)/mx*422;if(w>0){p.box(pos,y,w,29,color);if(w>42)p.tx(man(v),pos,y,w,29,11,{align:'center',bold:true,color:color===R||color===G?W:D});pos+=w;}});
          p.tx(man(total),600,y,89,29,15,{align:'right',serif:true});
        });
      }else{
        p.rows([['条件',254],['設備・工事費の自己負担',205],['総支出',203]],[['買い続ける','―',man(f.baseline)],['補助金なし',man(f.gross),man(f.totalWithout)],['入力した補助金 '+man(earned),man(f.net),man(f.totalWith)]],97,46);
      }
      p.band('補助金なし：'+delta(grossGap,'負担')+'　／　補助金あり：'+delta(f.savingsWith,'負担'),'補助金を差し引く前後の設備負担と、売電収入を反映した比較です。');
    }
    {
      const p=frame('蓄電池は、どの大きさが合う？','今の案と、次に比較する条件を分けて表示します。');
      p.rows([['蓄電池',138],['家で使う発電分／年',151],['買う電気／年',132],['自家消費率',117],['自給率',124]],[[num(c.batteryCapacityKWh,2)+' kWh（今回案）',kwh(f.self),kwh(purchased),percent(f.generationShare),percent(f.useShare)],['別の容量','別途試算','別途試算','―','―']],95,43);
      p.tx('別容量の数値は、同じ需要・料金条件で試算した後に比較します。',31,240,655,26,12,{color:M});
      p.band('蓄電池の容量だけでなく、追加費用と削減額を比べます。','容量別の数値は同じ需要条件で別々に試算し、売電収入もそろえて比較します。');
    }
    {
      const p=frame('屋根に載せるパネルを増やすと？','容量を増やした場合は、家で使う量と売る量を分けて確認します。');
      p.rows([['太陽光',142],['発電量／年',121],['家で使う発電分／年',158],['売電量／年',114],['自給率',127]],[[num(c.solarCapacityKW,2)+' kW（今回案）',kwh(f.generation),kwh(f.self),Number.isFinite(f.sold)&&f.sold>=0?kwh(f.sold):'別途確認',percent(f.useShare)],['増設案','別途試算','別途試算','別途試算','―']],95,43);
      p.tx('屋根に載る枚数と設置条件を確認してから、同じ条件で各容量を試算します。',31,240,655,26,12,{color:M});
      p.band('屋根に載る枚数、日影、パワコンの出力を確認。','増設の工事費と、買電削減・売電の増加を比べて判断します。');
    }
    {
      const p=frame('もうひとつの選択　お湯を昼に沸かしてみる','昼の発電でお湯を沸かすと、買う電気と余って売る電気が変わります。');
      p.tx('年間に買う電気',31,93,311,29,16,{serif:true,color:G});
      p.tx('売電収入を差し引いた家計の負担',369,93,321,29,16,{serif:true,color:G});
      p.tx('現在',31,137,67,28,13,{bold:true});p.box(104,139,150,22,'284D67');
      p.tx(kwh(purchased),249,137,92,28,12,{align:'right',bold:true});
      p.tx('半分を昼へ',31,177,97,28,13,{bold:true});p.tx('別途試算',148,177,185,28,14,{color:M});
      p.tx('給湯の使用時刻・売電期間・単価を確認します。',369,137,320,28,12,{color:M});
      p.tx('費用への影響は、30分ごとの条件をそろえて比較します。',369,177,320,28,12,{color:M});
      p.band('売る単価も含め、変えるならいつがよいかを確認。','給湯の時間帯変更による削減額は、現時点では掲載していません。');
    }
    {
      const p=frame(who+'の電気の'+percent(f.useShare)+'を「わが家産」に','昼につくった電気を、ご家族がそろう夜に。');
      p.img('bowl',60,57,219,219);
      p.tx('太陽光 '+num(c.solarCapacityKW,2)+' kW ＋ 蓄電池 '+num(c.batteryCapacityKWh,2)+' kWh',279,89,411,43,20,{serif:true,color:G});
      p.tx(ownRate==null?'設備費の単価は要確認':'わが家でつくる電気の設備費は、1 kWhあたり約'+fmtRate(ownRate).replace('/kWh','')+'。',279,140,411,35,14,{bold:true});
      p.tx(period+'の家計：'+delta(grossGap,'負担')+'（補助金なし）',279,176,411,31,12,{color:M});
      if(normalized){p.box(279,214,411,75,P);wrap(normalized,42).slice(0,6).forEach((l,i)=>p.tx(l,290,217+i*11,388,11,8.8,{color:M}));}
      p.band('30分ごとの使用実績と明細で、ご家族に合う容量を一緒に確かめましょう。','株式会社アズマ');
    }
    {
      const p=frame(period+'の金額は、どう計算したの？','総支出＝設備・工事費＋電力会社に支払う電気代−余った電気の売電収入');
      const assumptions=[
        ['電気の使い方と発電量',['年間使用量 '+kwh(usage)+'、初年度発電量 '+kwh(f.generation)+'を使用。','帳票出力時の30分別の需給再計算は未反映。']],
        ['蓄電池と経年変化',['蓄電池 '+num(c.batteryCapacityKWh,2)+' kWh。入力された放電利用量を使用。','設備費の単価にのみ、発電量の年0.5％低下を反映。']],
        ['電気を買う料金',[beforePlan+' → '+afterPlan,'選択した料金条件で試算。料金上昇率 '+num(c.escalationRate||0,2)+'％／年。']],
        ['余った電気を売る料金',[saleNote||'選択した売電条件を使用。','売電収入 '+yen(f.sellRevenue)+'。買取条件は契約内容をご確認ください。']],
      ];
      assumptions.forEach(([l,vals],i)=>{const y=90+i*50;
        p.tx(l,31,y,175,44,12,{bold:true}); vals.forEach((v,j)=>p.tx(v,207,y+2+j*21,478,20,11,{color:M}));
        p.box(30,y+46,660,.7,L);
      });
      p.tx('初年度の発電量が続く場合は '+fmtRate(f.unitWithout)+'。発電量の低下を見込むと '+fmtRate(ownRate)+'です。',31,298,657,25,12,{color:J,bold:true});
      p.tx('設備費単価と総支出の比較で用いる前提は異なります。容量・給湯を変更する場合は再試算が必要です。',31,327,657,24,11,{color:M});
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
