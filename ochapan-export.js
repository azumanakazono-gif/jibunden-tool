/* お茶篇：数値は既存の計算から受け取る。ここでは表示・丸め・配置のみ。 */
(function (root) {
  'use strict';
  const K={green:'184837',jade:'0C7452',ink:'142D24',muted:'425F53',line:'BBD2C0',mint:'E9F3E9',white:'FDFDFC',gold:'FFD750',red:'C74728',bar:'A4CAA6'};
  const n=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('ja-JP',{maximumFractionDigits:d}):'未確認';
  const yen=v=>n(Math.round(v))+'円', man=(v,d=0)=>n(v/10000,d)+'万円', kwh=v=>n(v)+' kWh';
  const change=(v,kind='削減')=>{
    if(Math.round(v)===0)return ['同額','です。'];
    const amount=Math.abs(v)<10000?yen(Math.abs(v)):'約'+man(Math.abs(v));
    return [amount,v>0?'の'+kind+'です。':'の増加です。'];
  };
  const noteLines=(note,width)=>{
    const chars=Array.from(note);
    const result=[];
    while(chars.length){
      let end=Math.min(chars.length,width);
      if(end<chars.length && '、。）」！？'.includes(chars[end]))end++;
      result.push(chars.splice(0,end).join(''));
    }
    return result;
  };
  const canUse=(proposalMode,c,m)=>proposalMode==='pv_battery'&&c.solarCapacityKW>0&&c.batteryCapacityKWh>0&&!c.monthlyLoanPayment&&!!m;
  // Geometry in the reference PDF's point coordinates, converted at the renderer boundary.
  const art={
    cover:[0,0,720,328],logo:[601,19,90,30],azuma:[28,368,89,28],house:[23,92,317,209],
    seal:[226,136,50,51],warranty:[21,80,298,208],assurance:[328,79,49,47],cups:[18,82,303,203],value:[327,77,50,48],
  };
  let bundledAssets;
  function assetData(base) {
    if(!bundledAssets){
      bundledAssets=Promise.all(Object.keys(art).map(async key=>{
        const res=await fetch(new URL('assets/ochapan/'+key+'.jpg',base));
        if(!res.ok)throw Error('お茶篇の画像を読み込めませんでした。');
        const blob=await res.blob();
        const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});
        return [key,data];
      })).then(Object.fromEntries).catch(e=>{bundledAssets=undefined;throw e;});
    }
    return bundledAssets;
  }
  function render(pres,{c,m,f,model=false,name='',coverRecipient='',beforePlan='',afterPlan='',note='',subsidyStatus='',saleNote=''},images) {
    const normalizedNote=model?'':note.replace(/\s+/g,' ').trim();
    const expanded=Array.from(normalizedNote).length>120;
    const comments=noteLines(normalizedNote,expanded?60:40);
    const nameTag=model?'モデルケース':(name.trim()||'ご自宅');
    const years=c.warrantyYears, period=years+'年間', generation=kwh(f.generation), use=kwh(f.usage);
    const equipmentWarranty='20年保証'; // 表示の既定。費用・発電量に使う試算期間とは別。
    const hasSub=f.subsidy>0 && !['none','unconfirmed','確認中','なし','対象外'].includes(String(subsidyStatus).trim());
    const a=yen(c.monthlyElectricBill), b=yen(m.remainBill);
    const month=Math.round(c.monthlyElectricBill)-Math.round(m.remainBill);
    const monthFinal=month===0?'月々の電気代は同額':month>0?'月に約'+yen(month)+'減り':'月に約'+yen(-month)+'増え';
    const ratio=v=>v==null?'未確認':'約'+n(v)+'％';
    const ps=(text,color=K.ink,size)=>({text,color,size});
    const sz=v=>v/72;
    let index=0;
    function slide({logo=false,footer='',cover=false}={}){
      const sl=pres.addSlide(); index++;sl.background={color:K.white};
      const shape=(x,y,w,h,color)=>{if(w>0&&h>0)sl.addShape(pres.ShapeType.rect,{x:sz(x),y:sz(y),w:sz(w),h:sz(h),fill:{color},line:{transparency:100}});};
      const img=key=>{const [x,y,w,h]=art[key];sl.addImage({data:images[key],x:sz(x),y:sz(y),w:sz(w),h:sz(h)});};
      const tx=(parts,x,y,w,h,s=13,opts={})=>{
        const p=typeof parts==='string'?[ps(parts,opts.color||K.ink)]:parts;
        const weight=p.reduce((sum,r)=>sum+Array.from(r.text).reduce((a,ch)=>a+(/^[\x20-\x7e]$/.test(ch)?0.57:1),0)*(r.size||s),0);
        const shrink=Math.min(1,(w-(opts.min?13:5))/Math.max(1,weight*1.045));
        sl.addText(p.map(r=>({text:r.text,options:{color:r.color,fontSize:(r.size||s)*shrink}})),{
          x:sz(x),y:sz(y),w:sz(w),h:sz(h),margin:0,align:opts.align||'left',valign:'mid',wrap:false,
          fontFace:opts.min?'Yu Mincho':'Yu Gothic',lang:'ja-JP',bold:!!opts.bold||!!opts.min,fontSize:s,breakLine:false,
        });
      };
      const title=(parts)=>tx(parts,30,13,logo?553:658,39,25,{min:true});
      const desc=t=>tx(t,31,56,653,27,13,{color:K.muted});
      const rule=(x=30,y=362,w=660)=>shape(x,y,w,0.7,K.line);
      const band=(parts,y,h=43)=>{shape(30,y,660,h,K.green);tx(parts,44,y,632,h,15,{min:true,align:'center'});};
      if(logo)img('logo');
      if(!cover){rule();img('azuma');tx(footer,132,366,model?465:523,29,9,{color:K.muted});if(model)tx('モデルケース',602,367,63,28,9,{bold:true,align:'right'});tx(String(index).padStart(2,'0'),671,367,19,28,12,{min:true,align:'right'});}
      const table=(header,rows,y,cols,{rowH=32,last=false}={})=>{
        shape(30,y,660,28,K.green);
        const align=i=>i===cols.length-1?'right':'left';
        header.forEach((v,i)=>tx(v,cols[i][0],y,cols[i][1],28,11,{color:K.white,bold:true,align:align(i)}));
        rows.forEach((r,j)=>{
          const yy=y+28+j*rowH, end=last&&j===rows.length-1;
          if(end)shape(30,yy,660,rowH,K.mint);
          rule(30,yy+rowH,660);
          r.forEach((v,i)=>tx(v,cols[i][0],yy,cols[i][1],rowH,13,{align:align(i),bold:end||i>0&&i===cols.length-1,color:end?K.jade:K.ink}));
        });
      };
      return {sl,shape,img,tx,title,desc,rule,band,table};
    }
    const esc=c.escalationRate?'電気料金の年上昇率 '+n(c.escalationRate,2)+'％を反映。':'電気料金の年上昇率は見込んでいません。';
    const dMoney=change(f.savingsWithout), withMoney=change(f.savingsWith);
    const netMoney=hasSub?withMoney:dMoney;
    const netTotal=hasSub?f.totalWith:f.totalWithout;
    {
      const p=slide({cover:true});p.img('cover');p.shape(30,327,660,.7,K.line);
      p.sl.addImage({data:images.logo,x:sz(33),y:sz(339),w:sz(144),h:sz(48)});
      p.shape(198,334,492,60,K.green);
      p.tx((!model&&typeof coverRecipient==='string'&&coverRecipient.trim()?coverRecipient.trim():nameTag)+'　太陽光発電と蓄電池のご提案',205,335,478,58,22,{min:true,color:K.white,align:'center'});
    }
    {
      const p=slide({logo:true,footer:'買電単価は料金プラン・契約条件・使用量により変わります。'});
      p.title([ps(nameTag+'の'),ps('電気の使い方',K.jade),ps('と料金プラン')]);
      p.desc([c.familyComposition,c.lifestyleNote].filter(Boolean).join('。')||'毎月の電気代と年間使用量をもとに試算しました。');
      [['月々の電気代（平均）',a],['年間使用量',use],['平均購入単価',n(c.currentUnitPrice,1)+'円/kWh']].forEach(([label,value],i)=>{
        const x=[31,246,462][i];p.tx(label,x,91,211,24,12,{bold:true});p.tx(value,x,116,211,42,26,{min:true,color:K.jade});
      });
      p.table(['契約プラン','料金の計算条件','月々の電気代'],[
        ['現在　'+(beforePlan||'入力プラン'),c.beforeBillLabel||'入力値による試算',a],
        ['導入後　'+(afterPlan||'入力プラン'),'導入後も買う電気で試算','約'+b],
      ],169,[[39,201],[247,295],[556,123]]);
      p.tx('導入後は、太陽光と蓄電池でまかないきれない分を電力会社から購入します。',31,288,659,35,12,{color:K.muted});
    }
    {
      const p=slide({footer:esc});
      p.title([ps('今のまま'),ps('電気を買い続けたら',K.jade)]);p.desc('今の電気の使い方が続く場合の支払額を試算しました。');
      p.tx(period+'で',32,108,290,45,23,{min:true});
      p.tx([ps('約',K.jade,32),ps(man(f.baseline),K.jade,47)],30,154,310,75,42,{min:true});
      p.tx('年間電気代 '+yen(m.annualBill)+' をもとに試算',33,239,307,37,14);
      const totals=[['月平均',a],['1年間',yen(m.annualBill)],[period,yen(f.baseline)]];
      if(years>10){
        // Compare shorter periods using the same first-year bill and escalation already selected.
        const ten=Array.from({length:10},(_,i)=>m.annualBill*(1+(c.escalationRate||0)/100)**i).reduce((a,b)=>a+b,0);
        totals.splice(2,0,['10年間',yen(ten)]);
      }
      totals.forEach(([label,val],i)=>{
        const y=98+i*47;p.tx(label,355,y,160,35,14,{color:K.muted});p.tx(val,519,y,167,35,17,{bold:true,color:i===totals.length-1?K.jade:K.ink,align:'right'});if(i<totals.length-1)p.rule(355,y+42,331);
      });
      p.band([ps('年間使用量 '+use+'　　　平均購入単価 '+n(c.currentUnitPrice,1)+'円/kWh',K.white)],301,49);
    }
    {
      const p=slide({footer:'工事費と保証条件は、正式見積・契約書でご確認ください。'});
      p.title([ps(nameTag+'の「'),ps('じぶん電気',K.jade),ps('」プラン')]);p.desc('屋根でつくった電気を日中に使い、余った分は蓄電池にためて夜に使います。');
      p.img('house');[['太陽光パネル',n(c.solarCapacityKW,2)+' kW'],['年間発電量','約'+generation],['蓄電池の容量',n(c.batteryCapacityKWh,2)+' kWh'],['機器の保証期間',equipmentWarranty+(model?'（例）':'')]].forEach(([label,val],i)=>{
        const y=97+i*48;p.tx(label,359,y,162,38,14,{color:K.muted});p.tx(val,522,y,162,38,19,{bold:true,color:i===3?K.jade:K.ink,align:'right'});if(i<3)p.rule(359,y+43,325);
      });
      p.tx('※ 適用機器・保証条件は契約前に確認',359,284,325,16,10,{color:K.muted,align:'right'});
      p.band([ps(hasSub?'補助金を差し引く前の工事費（税込）　　':'工事費（税込）　　',K.white),ps('約'+man(f.gross,1),K.gold,24)],306,46);
    }
    {
      const p=slide({footer:'発電量が毎年同じと仮定。設備費と買う電気では、含まれる費用が異なります。'});
      p.title([ps('自宅でつくる電気、'),ps('1 kWhあたりの設備費',K.jade),ps('は？')]);
      p.desc('太陽光と蓄電池の工事費を、'+period+'に発電すると見込む電気の量で割ります。');
      p.band([ps('年間'+generation+' × '+years+'年 ＝ '+kwh(f.generation*years),K.white,21)],89,42);
      const col=(x,label,value,formula,col)=>{p.tx(label,x,145,316,33,16,{min:true,color:col});p.tx([ps('約',col,19),ps(n(value,1),col,38),ps('円/kWh',col,21)],x,184,306,49,24,{min:true});p.tx(formula,x,240,310,26,12,{color:K.muted});};
      col(44,hasSub?'補助金なし':'家でつくる電気の設備費',f.unitWithout,man(f.gross,1)+' ÷ '+kwh(f.generation*years),K.ink);
      col(366,hasSub?'補助金を受け取れた場合':'現在の平均購入単価',hasSub?f.unitWith:c.currentUnitPrice,hasSub?man(f.net,1)+' ÷ '+kwh(f.generation*years):'月々の電気代 ÷ 月平均使用量',K.jade);
      p.rule(30,278,660);
      p.tx(hasSub?'補助金が受け取れた場合の設備の自己負担は、約'+man(f.net,1)+'です。':'設備費を発電量で割ると、1 kWhあたり約'+n(f.unitWithout,1)+'円です。',31,283,658,30,13,{bold:true});
      p.tx('購入する電気の料金と売電収入は、次の総支出の比較に反映します。',31,319,658,28,12,{color:K.muted});
    }
    {
      const p=slide({logo:true,footer:'次のページでは、設備費と売電収入を合わせた総支出を比較します。'});
      p.title([ps('うちの電気、何割が「'),ps('わが家産',K.jade),ps('」になる？')]);
      p.desc(f.useShare==null?'使用量や発電量をご確認ください。':'年間に使う電気の'+ratio(f.useShare)+'を、ご自宅の太陽光でまかなえる見込みです。');
      [['使う電気のうち、家でつくる割合',f.useShare,use],['つくった電気のうち、家で使う割合',f.generationShare,generation]].forEach(([label,v,den],i)=>{
        const x=i?367:31,col=i?K.ink:K.jade;
        p.tx(label,x,94,330,28,15,{min:true});
        p.tx(v==null?'未確認':[ps('約',col,26),ps(n(v),col,51),ps('％',col,25)],x,122,194,74,38,{min:true,color:col});
        p.tx(kwh(f.self)+' ÷ 年間'+(i?'発電量':'使用量')+den,x,197,321,28,12,{color:K.muted});
      });
      if(f.useShare!=null)p.img('seal');
      p.rule(30,231,660);p.tx('ご家庭で使う'+kwh(f.self)+'のうち、日中に直接使う分が'+kwh(c.directConsumptionKWh)+'、蓄電池から使う分が'+kwh(c.batteryConsumptionKWh)+'です。',31,235,659,35,11,{color:K.muted});
      const front='月々の電気代は平均'+a+'から約'+b+'に。　';
      p.band(month===0?[ps(front+'月々の電気代は同額です。',K.white)]:[ps(front,K.white),ps('月約'+yen(Math.abs(month)),K.gold,19),ps(month>0?'の削減です。':'の増加です。',K.white)],275,44);
      const [e,t]=change(f.electricitySavings);
      p.tx('電気代だけを比べると、'+period+'で'+e+t,31,323,659,35,13,{bold:true,align:'center'});
    }
    {
      const p=slide({footer:f.sellRevenue?(saleNote||'売電収入は入力条件による試算です。'):esc});
      p.title([ps(hasSub?'補助金を使わない場合':'設備費と電気代を含めた',K.jade),ps((hasSub?'の':'')+period+'の総支出')]);
      // Keep the reference's statement: electricity + equipment − proceeds.
      p.desc('設備費と電力会社に支払う電気代を足し、余った電気を売って得る収入を差し引きます。');
      p.table(['費用の内訳','今のまま買う場合','じぶん電気'],[
        ['設備費','0円',man(f.gross,1)],['電気代','約'+man(f.baseline),'約'+man(f.electricityAfter)],
        ['売電収入の差し引き','0円',f.sellRevenue?'− 約'+man(f.sellRevenue,1):'0円'],
        [period+'の総支出','約'+man(f.baseline),'約'+man(f.totalWithout)],
      ],99,[[39,300],[352,124],[530,150]],{rowH:35,last:true});
      p.tx('導入後の電気代は、売電収入を差し引くと'+period+'で約'+man(f.electricityAfter-f.sellRevenue)+'です。',31,275,659,31,12,{color:K.muted});
      p.band([ps('今のまま買い続ける場合に比べて、'+period+'で',K.white),ps(dMoney[0],K.gold,20),ps(dMoney[1],K.white)],309);
    }
    {
      const p=slide({logo:true,footer:'保証の対象・条件と停電時に使える回路は、ご契約時にご確認ください。'});
      p.title([ps('機器の'),ps('保証',K.jade),ps('と、停電への備え')]);p.img('warranty');p.img('assurance');
      p.tx(model?years+'年保証の確認項目（例）':'機器保証の確認項目',386,81,300,47,21,{min:true});
      [['太陽光パネル','製品・出力・施工'],['パワーコンディショナー','機器保証の対象範囲'],['蓄電池','蓄電容量の保証条件']].forEach(([label,val],i)=>{
        const y=137+i*52;p.tx(label,333,y,206,42,14,{bold:true});p.tx(val,540,y,147,42,14,{bold:true,color:K.jade,align:'right'});if(i<2)p.rule(333,y+43,354);
      });
      p.band([ps('停電時は、対応する回路・蓄電池の残量・出力の範囲内で電気を使えます。',K.white)],296,54);
    }
    if(hasSub){
      const p=slide({logo:true,footer:'対象設備、申請条件、金額は正式な交付通知・契約条件でご確認ください。'});
      p.title([ps('補助金を受け取れた場合は'),ps('約'+man(f.subsidy,1),K.jade)]);
      p.desc('入力した補助金額を税込工事費から差し引いた場合の試算です。');
      p.table(['項目','条件','金額'],[['税込工事費','補助金を差し引く前',man(f.gross,1)],['補助金','試算に用いた金額',man(f.subsidy,1)],['設備費の自己負担','補助金を受け取れた場合',man(f.net,1)]],91,[[39,160],[213,340],[554,126]],{rowH:34,last:true});
      p.band([ps('税込工事費から補助金を引いた自己負担は、',K.white),ps(man(f.net,1),K.gold,23),ps('です。',K.white)],234,51);
      p.tx('補助金は確約ではありません。ご契約前に申請の時期と対象条件をご確認ください。',31,291,658,38,13,{color:K.red,bold:true});
      const q=slide({footer:esc+' 導入後の電気代・売電収入は両条件で同じです。'});
      q.title([ps(period+'の総支出は、'),ps('補助金',K.jade),ps('でどう変わる？')]);
      q.desc('補助金を反映しない場合と、受け取れた場合を同じ条件で比べます。');
      [[34,K.red,'今の電気代'],[172,K.green,'設備費の自己負担'],[350,K.bar,'導入後の電気代（売電差引）']].forEach(([x,col,label])=>{q.shape(x,98,11,11,col);q.tx(label,x+17,91,179,26,11);});
      const after=f.electricityAfter-f.sellRevenue, max=Math.max(1,f.baseline,f.gross+Math.max(0,after),f.net+Math.max(0,after));
      [['今のまま買い続ける',f.baseline,0,f.baseline,K.red],['じぶん電気　補助金なし',f.gross,Math.max(0,after),f.totalWithout,K.green],['じぶん電気　補助金あり',f.net,Math.max(0,after),f.totalWith,K.green]].forEach(([label,l,r,total,col],i)=>{
        const y=136+i*53;q.tx(label,31,y,147,33,13,{bold:true});
        if(after>=0){q.shape(184,y,365*l/max,31,col);q.shape(184+365*l/max,y,365*r/max,31,K.bar);}
        q.tx('約'+man(total),568,y,121,32,18,{min:true,color:i===2?K.jade:K.ink,align:'right'});
      });
      q.band(after>=0?[ps('現状との差　 補助金なし '+dMoney.join('')+'　 補助金あり ',K.white),ps(withMoney[0],K.gold,20),ps(withMoney[1],K.white)]:[ps('売電収入が導入後電気代を上回るため、右端の総支出額で比較します。',K.white)],298,52);
    }
    {
      const p=slide({logo:true,footer:'試算です。保証条件と停電時に使える回路は、ご契約時にご確認ください。'});
      p.title(f.useShare==null?[ps(nameTag+'のじぶん電気のご提案')]:[ps(nameTag+'の電気の'),ps(ratio(f.useShare),K.jade),ps('が「わが家産」に')]);
      if(expanded){
        p.sl.addImage({data:images.cups,x:sz(25),y:sz(82),w:sz(245),h:sz(164)});
      } else p.img('cups');
      if((hasSub?f.savingsWith:f.savingsWithout)>0)p.img('value');
      p.tx(hasSub?'補助金'+man(f.subsidy,1)+'を受け取る場合':period+'の総支出を比べると',381,80,308,45,15,{min:true});
      p.tx([ps(period+'で'),ps(netMoney[0],K.jade,34),ps(netMoney[1].replace(/です。$/,''))],327,125,362,56,20,{min:true});
      p.tx(period+'の総支出は約'+man(f.baseline)+'から約'+man(netTotal)+'へ。',331,expanded?172:181,358,32,14);
      p.rule(330,expanded?202:215,360);
      [['設備費の自己負担',man(hasSub?f.net:f.gross,1)],['月々の電気代',a+'から約'+b+'に']].forEach(([label,val],i)=>{
        const y=expanded?202+i*24:(comments.length===3?214:218)+i*(comments.length===3?29:31);p.tx(label,331,y,154,28,13,{color:K.muted});p.tx(val,477,y,212,28,15,{bold:true,align:'right'});
      });
      if(expanded){
        p.shape(30,255,660,53,K.mint);
        comments.slice(0,4).forEach((line,i)=>p.tx(line,44,258+i*11.5,632,11.5,9.7,{color:K.muted}));
      }else{
        const firstY=comments.length===1?276:comments.length===2?274:270;
        comments.forEach((line,i)=>p.tx(line,330,firstY+i*9.8,360,10,comments.length===1?10:8.7,{color:K.muted}));
      }
      p.band(month===0?[ps('月々の電気代は同額です。停電にも備えられます。',K.white)]:[ps('電気代は',K.white),ps(monthFinal,K.gold,19),ps('、停電にも備えられます。',K.white)],expanded?314:300,expanded?39:52);
    }
    for(let start=4;expanded&&start<comments.length;start+=18){
      const p=slide({logo:true,footer:'試算に基づくご提案です。'});
      p.title([ps('ご提案コメント',K.jade),ps('（続き）')]);
      comments.slice(start,start+18).forEach((line,i)=>p.tx(line,44,66+i*15,632,15,9.7,{color:K.muted}));
    }
    return pres;
  }
  root.JibundenOcha={canUse,render,assetData};
})(globalThis);
