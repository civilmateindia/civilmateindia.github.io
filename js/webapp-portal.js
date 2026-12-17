// ============================================================
// PORTAL MODULES (HEWP PDF EXTRACTOR, PDF TOOLS, HEWP QUEUE, ADD-ON, HSR LIB, DOCS, SUPPORT, ADMIN)
// ============================================================
let extParsedItems=[], extParsedResult=null, extDocType='Detailed Estimate';
function pdfNumParse(str){
 const s=String(str??'').replace(/[₹,\s]/g,'').trim();
 if(!s||!/^-?\d+(?:\.\d+)?$/.test(s)) return NaN;
 return parseFloat(s);
}
function cleanHewpCode(raw){
 return String(raw||'').trim().replace(/^(?:1|2)\.([A-Za-z]\w*)$/,'$1').replace(/[-–—:]+$/,'').trim();
}
function resolveDnitSubCode(baseCode, desc){
 const base=cleanHewpCode(baseCode);
 const d=String(desc||'').replace(/\s+/g,' ').trim();
 if(!base) return '';
 if(/^(?:1|2)$/.test(base)){
  const cm=d.match(/^([A-Z]{1,3}\d+)\.\s*/);
  if(cm) return cm[1];
 }
 if(!/^\d+\.\d+$/.test(base)) return base;
 const rejectPrev=/^(?:no|nos|sr|is|table|clause|cl|grade|floor|mix|type|class|part|sec|rs|fig|para|vol|page|code|size|dia|sl|art|ref)$/i;
 const cands=[];
 const re=/(?:^|[\s:.)])(\d{1,2})\.\s+(?=[A-Z0-9])/g;
 let m;
 while((m=re.exec(d))!==null){
  const num=m[1];
  if(num==='0'||+num<=0) continue;
  const numIdx=m.index+m[0].indexOf(num);
  const prevChar=numIdx>0?d[numIdx-1]:'';
  if(prevChar&&/[-/.:\d]/.test(prevChar)) continue;
  const before=d.slice(Math.max(0,numIdx-24),numIdx).trim();
  const prevWord=(before.match(/([A-Za-z]+)$/)||[])[1]||'';
  if(prevWord&&rejectPrev.test(prevWord)) continue;
  if(!cands.includes(num)) cands.push(num);
 }
 const hsrArr=(typeof HSR_DB!=='undefined'&&Array.isArray(HSR_DB))?HSR_DB:[];
 if(hsrArr.length){
  const pref=base+'.';
  const subMatches=hsrArr.filter(x=>String(x.item_no||x.code||'').trim().startsWith(pref));
  if(subMatches.length){
   const dWords=new Set(d.toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>=4));
   const scoreEntry=x=>{
    const xd=String(x.description||x.desc||'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>=4);
    let s=0; xd.forEach(w=>{if(dWords.has(w))s++;}); return s;
   };
   if(cands.length>=2){
    const deep=pref+cands.join('.');
    const dm=subMatches.find(x=>String(x.item_no||x.code||'').trim()===deep);
    if(dm) return String(dm.item_no||dm.code||'').trim();
   }
   let best=null, bestScore=-1;
   for(let ci=cands.length-1;ci>=0;ci--){
    const tryCode=pref+cands[ci];
    const hits=subMatches.filter(x=>String(x.item_no||x.code||'').trim()===tryCode);
    hits.forEach(h=>{const sc=scoreEntry(h);if(sc>bestScore){bestScore=sc;best=String(h.item_no||h.code||'').trim();}});
   }
   if(best) return best;
  } else {
   const exact=hsrArr.find(x=>String(x.item_no||x.code||'').trim()===base);
   if(exact) return base;
  }
 }
 return cands.length?(base+'.'+cands[cands.length-1]):base;
}
async function extractPdfPageRows(page,yTol=4.5){
 const tc=await page.getTextContent();
 const pts=tc.items.map(i=>({text:i.str,x:i.transform[4],y:i.transform[5],w:i.width||0})).filter(i=>i.text.trim().length>0);
 pts.sort((a,b)=>(b.y-a.y)||(a.x-b.x));
 const rows=[]; let r=[], cy=null;
 for(const pt of pts){
  if(cy===null||Math.abs(cy-pt.y)>yTol){if(r.length)rows.push(r);r=[pt];cy=pt.y;}
  else r.push(pt);
 }
 if(r.length) rows.push(r);
 rows.forEach(row=>row.sort((a,b)=>a.x-b.x));
 return {rows,pts,rawText:tc.items.map(i=>i.str).join(' ').replace(/\s+/g,' ').trim()};
}
function bucketRowByBounds(rowItems,bounds){
 const cols=new Array(bounds.length-1).fill('');
 for(const pt of rowItems){
  for(let i=0;i<bounds.length-1;i++){
   if(pt.x>=bounds[i]&&pt.x<bounds[i+1]){cols[i]=(cols[i]+' '+pt.text.trim()).trim();break;}
  }
 }
 return cols.map(c=>c.trim());
}
function calibrateHeaderBounds(rowItemsList,colPatterns,fallback,leftPads){
 const xs=new Array(colPatterns.length).fill(null);
 for(const row of rowItemsList){
  for(const pt of row){
   const t=pt.text.trim();
   for(let idx=0;idx<colPatterns.length;idx++){
    if(xs[idx]===null && colPatterns[idx].test(t)) xs[idx]=pt.x;
   }
  }
 }
 if(xs.some(v=>v===null)) return fallback;
 for(let i=1;i<xs.length;i++){if(xs[i]<=xs[i-1]+4) return fallback;}
 const bounds=[0];
 for(let i=1;i<xs.length;i++){
  const pad=Array.isArray(leftPads)&&leftPads[i]!==undefined?leftPads[i]:14;
  const b=pad<0?Math.min(xs[i]-6,xs[i-1]+Math.abs(pad)):Math.max(bounds[i-1]+4,xs[i]-pad);
  bounds.push(b);
 }
 bounds.push(Infinity);
 return bounds;
}
function ordSuffix(n){
 const k=+n; if(!k)return '';
 const m100=k%100; if(m100>=11&&m100<=13) return k+'th';
 return k+(k%10===1?'st':(k%10===2?'nd':(k%10===3?'rd':'th')));
}
async function parseHewpPdfBuffer(arrayBuffer, progressCb){
 if(!window.pdfjsLib) throw new Error('PDF.js library failed to load. Check internet connection.');
 const loadingTask=window.pdfjsLib.getDocument({data:arrayBuffer});
 const pdf=await loadingTask.promise, numPages=pdf.numPages;
 const p1=await pdf.getPage(1), p1Text=(await p1.getTextContent()).items.map(i=>i.str).join(' ').replace(/\s+/g,' ');
 p1.cleanup();
 let docType='Detailed BoQ from HEWP Live Tenders';
 if(/Approved\s+Variation\s+Number|Proposed\s+Variation\s+as\s+per\s+Site/i.test(p1Text)) docType='Approved Variation';
 else if(/\b(?:\d+\s+Running\s+Bill|Final\s+Bill)\b/i.test(p1Text) && /Division Name and Bill Number|Agency Name-HEWP ID|Since Previous|payab/i.test(p1Text)) docType='Running / Final Bill';
 else if(/DNIT\s+details|Abstract\s+Cost\s+of\s+DNIT|Rate\s+with\s+Premium\s+Amount/i.test(p1Text)) docType='DNIT Details';
 else if(/Detailed\s+Estimate/i.test(p1Text)) docType='Detailed Estimate';
 let res;
 if(docType==='Approved Variation') res=await parseHewpVariationPdf(pdf,numPages,progressCb,docType);
 else if(docType==='Running / Final Bill') res=await parseHewpRunningBill(pdf,numPages,progressCb,docType);
 else if(docType==='DNIT Details') res=await parseHewpDnit(pdf,numPages,progressCb,docType);
 else if(docType==='Detailed Estimate') res=await parseHewpDetailedEstimate(pdf,numPages,progressCb,docType);
 else res=await parseHewpDetailedBoQ(pdf,numPages,progressCb,docType);
 await loadingTask.destroy();
 return {documentType:docType, workName:res.workName||'', meta:res.meta||{}, items:res.items||[], billSummary:res.billSummary||null, varSummary:res.varSummary||null};
}
async function parseHewpDetailedBoQ(pdf,numPages,progressCb,docType){
 let workName='', comp='', subComp='', lastSeen='', curItem=null;
 const bounds=[0,60,115,370,440,Infinity], out=[];
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows}=await extractPdfPageRows(page,5);
  for(const rowItems of rows){
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||/\d{1,2}\/\d{2}\/\d{4}/.test(rowStr)||/\d{2}\.\d{2}\.\d{4}/.test(rowStr)) continue;
   if(rowStr.toUpperCase().startsWith('WORK NAME')){workName=rowStr.replace(/^WORK NAME\s*:\s*/i,'').trim();lastSeen='workname';continue;}
   if(rowStr.includes('Item description')||(rowStr.includes('Unit')&&rowStr.includes('Qty'))||rowStr.includes('Sr.')||rowStr==='No') continue;
   if(rowStr.startsWith('Component Name :')){comp=rowStr.replace('Component Name :','').trim();lastSeen='component';continue;}
   if(rowStr.startsWith('Sub-Component Name:')){subComp=rowStr.replace('Sub-Component Name:','').trim();lastSeen='subcomponent';continue;}
   const cols=bucketRowByBounds(rowItems,bounds);
   let [rawSr,type,desc,unit,totQty]=cols;
   const srM=rawSr.match(/^(\d+)(?:\s+(.*))?$/);
   let validSr=false, srNo='';
   if(srM){const rem=(srM[2]||'').trim();if((rem===''||rem==='HSR'||rem==='NS')&&(type||desc||unit||totQty)){validSr=true;srNo=srM[1];if(rem)type=(rem+' '+type).trim();}}
   if(type.includes('[')){const idx=type.indexOf('[');desc=(type.substring(idx)+' '+desc).trim();type=type.substring(0,idx).trim();}
   if(validSr){
    if(curItem) out.push(curItem);
    let itemNo='', rateType='', cleanDesc=desc;
    const dm=desc.match(/^\[(.*?)\]\s*\[(.*?)\]\s*(.*)/);
    if(dm){itemNo=cleanHewpCode(dm[1]);rateType=dm[2].trim();cleanDesc=dm[3].trim();}
    else if(/^NS/i.test(type)){itemNo='NS';rateType='NS Rate';cleanDesc=(type.replace(/^NS\s*/i,'')+' '+desc).trim();type='NS';}
    curItem={documentType:docType,workName,component:comp,subComponent:subComp,srNo:+srNo,type:type||'HSR',itemNo:itemNo||'NS',rateType,description:cleanDesc,unit,totalQty:totQty,qty:pdfNumParse(totQty)||0,rate:0,isNs:type==='NS'||itemNo==='NS',rateLocked:false,rateSource:'HEWP BoQ PDF',children:[]};
    lastSeen='item';
   } else if(lastSeen==='workname') workName+=' '+rowStr;
   else if(lastSeen==='component') comp+=' '+rowStr;
   else if(lastSeen==='subcomponent') subComp+=' '+rowStr;
   else if(lastSeen==='item'&&curItem){const ex=(rawSr+' '+type+' '+desc).trim();if(ex)curItem.description+=' '+ex;}
  }
  page.cleanup();
 }
 if(curItem) out.push(curItem);
 out.forEach(it=>{it.description=(it.description||'').replace(/\s+/g,' ').trim();it.code=it.itemNo||'NS';it.desc=it.description;});
 return {workName,items:out};
}
async function parseHewpDetailedEstimate(pdf,numPages,progressCb,docType){
 let workName='', comp='', subComp='', curParent=null, stop=false, inItemsTable=false, inChildBlock=false, pendingChildDesc='';
 const meta={};
 const out=[];
 let calPb=null, calCb=null;
 for(let pg=1;pg<=numPages&&!stop;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows,pts}=await extractPdfPageRows(page,4.5);
  if(!pts.length){page.cleanup();continue;}
  const maxX=pts.reduce((m,i)=>Math.max(m,i.x),0);
  let pB=calPb||(maxX>650?[0,55,95,435,515,585,660,740,Infinity]:[0,45,75,320,375,425,480,535,Infinity]);
  let cB=calCb||(maxX>650?[0,435,515,585,660,735,Infinity]:[0,320,375,425,475,525,Infinity]);
  let collectWorkLines=false;
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||rowStr==='Detailed Estimate'||/Development and Panchayat,\s*Haryana/i.test(rowStr)) continue;
   if(/Final Work Cost Abstract|Package-Wise Abstract Cost|Detailed Estimate Abstract Cost/i.test(rowStr)){stop=true;break;}
   if(/Disclaimer|by each user at each level|Dealing officials will be responsible|Haryana Engineering Works Portal|Harvana Engineering Works Portal/i.test(rowStr)) continue;
   if(/^\d{1,2}[\/-]\d{2}[\/-]\d{4}/.test(rowStr)||/Page \d+ of \d+/i.test(rowStr)) continue;
   if(pg===1 && !inItemsTable){
    const nm=rowStr.match(/^Name of Work\s*(?:-\{Code\})?\s*:\s*(.*)/i);
    if(nm){workName=nm[1].trim();collectWorkLines=true;continue;}
    if(collectWorkLines){
     if(/^(?:Estimate Cost|Technical Approval|Revised|Days in which|Location|Assembly|District|Work Category|Division|Circle|Item Type|Office Name)/i.test(rowStr)){collectWorkLines=false;}
     else{workName=(workName+' '+rowStr).trim();continue;}
    }
    const dv=rowStr.match(/^Division\s*:\s*(.*)/i); if(dv){meta.division=dv[1].trim();continue;}
    const cr=rowStr.match(/^Circle\s*:\s*(.*)/i); if(cr){meta.circle=cr[1].trim();continue;}
    const lc=rowStr.match(/^Location of Estimate\s*:?\s*(.*)/i); if(lc){meta.loc=lc[1].trim();continue;}
    const ds=rowStr.match(/^District\s*:\s*(.*)/i); if(ds){meta.district=ds[1].trim();continue;}
   }
   const wm=rowStr.match(/^(?:WORK NAME|Work Name)\s*:\s*(.*)/i); if(wm){workName=wm[1].trim();continue;}
   const cm=rowStr.match(/^(?:Main-Component|Main Component|Component Name)\s*[:\-]+\s*(.*)/i); if(cm){inItemsTable=true;comp=cm[1].trim();continue;}
   const sm=rowStr.match(/^(?:Sub-Component|Sub Component)\s*[:-]+\s*(.*)/i); if(sm){inItemsTable=true;subComp=sm[1].trim();continue;}
   if(/Category\/Description/i.test(rowStr) && /Unit/i.test(rowStr)){
    inItemsTable=true;
    const nextRow=rows[ri+1]||[];
    pB=calibrateHeaderBounds([rowItems,nextRow],[/^Sr\.?/i,/^Type$/i,/Category\/Description/i,/^Unit$/i,/^Quantity$/i,/^Unit/i,/^Total$/i],pB,[0,12,-24,14,14,14,12]);
    calPb=pB;
    continue;
   }
   if(/Description/i.test(rowStr) && /No\.\/Qty/i.test(rowStr) && /Total Qty/i.test(rowStr)){
    inItemsTable=true; inChildBlock=true; pendingChildDesc='';
    cB=calibrateHeaderBounds([rowItems],[/Description/i,/No\.\/Qty/i,/Length/i,/Breadth/i,/Depth/i,/Total/i],cB,[0,26,15,15,15,15]);
    calCb=cB;
    continue;
   }
   if(rowStr==='ITEMS'){inItemsTable=true;continue;}
   if(pg===1 && !inItemsTable) continue;
   if(/^(?:No\.|Amount|\(Rs\.?\))(?:\s+(?:No\.|Amount|\(Rs\.?\)))*$/i.test(rowStr)||/^(?:Sub-Component Total Amount|Component Total Amount|Grand Total)\b/i.test(rowStr)||/Total Amount\s*\(Rs\.?\)/i.test(rowStr)) continue;
   const f0=rowItems[0], t0=f0.text.trim();
   const srM=t0.match(/^(\d+)$/), mM=t0.match(/^(\d+)\s+(HSR|NS)$/), rsM=rowStr.match(/^(\d+)\s+(HSR|NS)\b/);
   if((srM||mM||rsM)&&f0.x<120){
    const srNo=srM?srM[1]:(mM?mM[1]:rsM[1]);
    let type=mM?mM[2]:(rsM?rsM[2]:''), desc='', unit='', qty='', rate='', amt='';
    for(let i=1;i<rowItems.length;i++){
     const it=rowItems[i];
     if(it.x<pB[2]) type=(type+' '+it.text).trim();
     else if(it.x<pB[3]) desc=(desc+' '+it.text).trim();
     else if(it.x<pB[4]) unit=(unit+' '+it.text).trim();
     else if(it.x<pB[5]) qty=(qty+' '+it.text).trim();
     else if(it.x<pB[6]) rate=(rate+' '+it.text).trim();
     else if(it.x<pB[7]) amt=(amt+' '+it.text).trim();
    }
    type=(/HSR/i.test(type)||/HSR/i.test(t0))?'HSR':((/NS/i.test(type)||/NS/i.test(t0))?'NS':'HSR');
    let itemNo=type==='NS'?'NS':'', rateType=type==='NS'?'NS Rate':'';
    if(type==='HSR'){
     const im=desc.match(/^(?:HSR Item\s*)?([A-Za-z0-9\._]+)\s*[-–—:]/i);
     if(im) itemNo=cleanHewpCode(im[1]);
    }
    const rNum=pdfNumParse(rate)||0, qNum=pdfNumParse(qty)||0;
    inChildBlock=false; pendingChildDesc='';
    curParent={documentType:docType,workName,component:comp||workName||'Imported Estimate',subComponent:subComp||comp||workName||'General',srNo:+srNo,type,itemNo,rateType,description:desc,unit:unit||'Unit',quantity:qty,rate:rNum,qty:qNum,amount:amt,isNs:type==='NS',rateLocked:true,rateSource:type==='NS'?'Finalised (Estimate NS)':'Finalised (Estimate PDF)',children:[]};
    out.push(curParent);
   } else if(curParent){
    if(!inChildBlock){
     const cols=bucketRowByBounds(rowItems,pB);
     if(cols[2]) curParent.description+=' '+cols[2];
     continue;
    }
    const cc=bucketRowByBounds(rowItems,cB);
    let [desc,noQty,len,br,dep,tQty]=cc;
    if(desc==='`') desc='';
    // Skip item total footer row where only Total Qty has a number and all dimensions are blank
    if(!desc&&!noQty&&!len&&!br&&!dep&&tQty) continue;
    if(desc&&!noQty&&!len&&!br&&!dep&&!tQty){
     if(pendingChildDesc) pendingChildDesc+=' '+desc;
     else if(curParent.children.length && /^=/.test(desc.trim())) curParent.children[curParent.children.length-1].description+=' '+desc;
     else pendingChildDesc=desc;
     continue;
    }
    if(!desc&&!noQty&&!len&&!br&&!dep) continue;
    const cl=v=>(v==='0.000'||v==='0.00'||v==='0')?'':v;
    let num=cl(noQty), direct='';
    if(noQty.includes('/')){const ps=noQty.split('/');num=cl(ps[0].trim());direct=cl(ps.slice(1).join('/').trim());if(!num&&direct)num='1';}
    const tqNum=pdfNumParse(tQty);
    const isNeg=!isNaN(tqNum)&&tqNum<0;
    const fullDesc=((pendingChildDesc?pendingChildDesc+' ':'')+desc).replace(/^\s*`\s*$/,'').replace(/\s+/g,' ').trim();
    pendingChildDesc='';
    curParent.children.push({description:fullDesc,no:num,qty:direct,length:cl(len),breadth:cl(br),depth:cl(dep),totalQty:cl(tQty),deduct:isNeg});
   }
  }
  page.cleanup();
 }
 const cleanWork=workName.replace(/\s*\[[A-Z0-9\/-]+\]\s*$/i,'').trim();
 out.forEach(it=>{
  if(it.type==='HSR'){
   if(!it.itemNo){const im=it.description.match(/^(?:HSR Item\s*)?([A-Za-z0-9\._]+)\s*[-–—:]/i);if(im)it.itemNo=cleanHewpCode(im[1]);}
   const rm=it.description.match(/HSR\s*Rate\s*\(\s*Rs\.?\s*\)\s*[\d\.,]+\s+([\s\S]*)/i);
   if(rm) it.rateType=rm[1].trim().replace(/\s+/g,' ');
   it.description=it.description.replace(/^(?:HSR Item\s*)?[A-Za-z0-9\._]+\s*[-–—:]\s*/i,'').replace(/\s*HSR\s*Rate\s*\(\s*Rs\.?\s*\)\s*[\d\.,]+\s+[\s\S]*$/i,'');
  }
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  it.code=it.itemNo||'NS'; it.desc=it.description;
  it.workName=cleanWork||it.workName;
 });
 return {workName:cleanWork,meta,items:out};
}
async function parseHewpDnit(pdf,numPages,progressCb,docType){
 let workName='', comp='', subComp='', section='NONE', curItem=null;
 const meta={}, out=[];
 let hsrBounds=[0,40,76,155,225,268,315,360,415,465,525,Infinity];
 let nsBounds=[0,42,108,355,410,465,525,Infinity];
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows}=await extractPdfPageRows(page,4.5);
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||/^DNIT\s+details(?:\s+Report)?$/i.test(rowStr)||/Development and Panchayat,\s*Haryana/i.test(rowStr)) continue;
   if(/Disclaimer|Page \d+ of \d+/i.test(rowStr)||/^\d{1,2}[\/-]\d{2}[\/-]\d{4}$/.test(rowStr)) continue;
   const nm=rowStr.match(/^(?:Name of Estimate|Name of DNIT|Name of Work|Work Name)\s*:?\s*(.*)/i);
   if(nm&&section==='NONE'){if(!workName)workName=nm[1].trim();continue;}
   if(!workName&&/^(?:Name of Estimate|Name of DNIT|Name of Work)\b/i.test(rowStr)){workName=rowStr.replace(/^(?:Name of Estimate|Name of DNIT|Name of Work)\s*:?\s*/i,'').trim();continue;}
   const et=rowStr.match(/^E-Tender ID\s*:?\s*(\S+)/i); if(et){meta.tenderId=et[1].trim();continue;}
   if(rowStr==='HSR ITEMS'){section='HSR';continue;}
   if(rowStr==='NS ITEMS'){if(curItem){out.push(curItem);curItem=null;}section='NS';continue;}
   if(/Rate with Premium/i.test(rowStr)&&(/HSR Item/i.test(rowStr)||/Rate Type/i.test(rowStr)||/Sr\.?/i.test(rowStr))){
    section='HSR';
    const hdrRows=rows.slice(ri,Math.min(rows.length,ri+4));
    hsrBounds=calibrateHeaderBounds(hdrRows,[/^Sr\.?$/i,/HSR\s*Item/i,/HSR\s*Description/i,/^Rate\s*Type$/i,/^Quantity$/i,/^Unit$/i,/^HSR\s*Rate$/i,/Applic/i,/Premium/i,/with/i,/Net/i],hsrBounds,[0,12,10,12,12,14,12,12,12,12,12]);
    continue;
   }
   if(/Category\/Description/i.test(rowStr)&&/Rate\s*\(Rs\.?\)/i.test(rowStr)&&section==='NS'){
    nsBounds=calibrateHeaderBounds([rowItems],[/^Sr\.?$/i,/^Type$/i,/Category\/Description/i,/^Unit$/i,/^Quantity$/i,/^Rate/i,/^Amount$/i],nsBounds);
    continue;
   }
   if(section==='NONE') continue;
   if(!/\d/.test(rowStr) && /^(?:HSR Description|No\.|Type|Amount\s*\(Rs\.?\)|Net Amount|\(Note\)|\(Inc\. Prem\.\)|%age|\(Rs\.\))/i.test(rowStr)) continue;
   const mcM=rowStr.match(/^Main\s*Component\s*[-–—:]\s*(.*)/i);
   if(mcM){
    const tailAmt=mcM[1].match(/\s+[\d,]+\.\d{2}$/);
    if(!tailAmt){if(curItem){out.push(curItem);curItem=null;}comp=mcM[1].trim();}
    continue;
   }
   const scM=rowStr.match(/^Sub\s*Component\s*[-–—:]\s*(.*)/i);
   if(scM){
    const tailAmt=scM[1].match(/\s+[\d,]+\.\d{2}$/);
    if(!tailAmt){if(curItem){out.push(curItem);curItem=null;}subComp=scM[1].trim();}
    continue;
   }
   if(/^Grand Total\b/i.test(rowStr)) continue;

   const f0=rowItems[0], t0=f0.text.trim();
   const srM=t0.match(/^(\d+)$/);
   if(srM && f0.x<hsrBounds[1]+8){
    if(curItem) out.push(curItem);
    if(section==='HSR'){
     let rawItemNo='', desc='';
     if(rowItems.length>=2 && rowItems[1].x<82 && /^[A-Za-z0-9._-]+$/.test(rowItems[1].text.trim())){
      rawItemNo=rowItems[1].text.trim();
      desc=rowItems.slice(2).map(p=>p.text.trim()).join(' ').trim();
     } else {
      const cols=bucketRowByBounds(rowItems,hsrBounds);
      const sp=cols[1].match(/^([A-Za-z0-9._-]+)(?:\s+([\s\S]*))?$/);
      rawItemNo=sp?sp[1]:cols[1];
      desc=[sp?.[2]||'',cols[2],cols[3],cols[4],cols[5],cols[6],cols[7],cols[8],cols[9],cols[10]].filter(Boolean).join(' ').trim();
     }
     const itemNo=cleanHewpCode(rawItemNo);
     const mcLbl=comp||workName||'DNIT Civil Works';
     curItem={documentType:docType,workName,component:mcLbl,subComponent:subComp||mcLbl,subWork:subComp||mcLbl,srNo:+srM[1],type:'HSR',itemNo:itemNo||'HSR',rateType:'Through Rate',description:desc,unit:'Unit',qty:0,rate:0,baseHsrRate:0,premPct:0,isNs:false,rateLocked:true,rateSource:'Finalised (DNIT)',children:[]};
    } else {
     const cols=bucketRowByBounds(rowItems,nsBounds);
     const nsType=cols[1]||'NS', desc=[cols[2],cols[3],cols[4],cols[5],cols[6]].filter(Boolean).join(' ').trim();
     const mcLbl=comp||workName||'DNIT Civil Works';
     curItem={documentType:docType,workName,component:mcLbl,subComponent:subComp||mcLbl,subWork:subComp||mcLbl,srNo:+srM[1],type:'NS',nsCategory:nsType,itemNo:'NS-'+srM[1],rateType:'NS Rate',description:desc,unit:'Each',qty:0,rate:0,isNs:true,rateLocked:true,rateSource:'Finalised (DNIT NS)',children:[]};
    }
    continue;
   }
   if(curItem && section==='HSR'){
    const toks=rowItems.map(pt=>pt.text.trim()).filter(Boolean);
    const tailNums=[]; let ti=toks.length-1;
    while(ti>=0 && tailNums.length<5){const v=pdfNumParse(toks[ti]); if(!isNaN(v)){tailNums.unshift(v);ti--;} else break;}
    let qVal=NaN, unitToks=[];
    if(tailNums.length===5){
     for(let j=ti;j>=0;j--){
      const qv=pdfNumParse(toks[j]);
      if(!isNaN(qv)){qVal=qv;unitToks=toks.slice(j+1,ti+1);ti=j-1;break;}
     }
    }
    if(tailNums.length===5 && !isNaN(qVal) && unitToks.length){
     curItem.rateType=toks.slice(0,ti+1).join(' ').trim()||'Through Rate';
     curItem.qty=qVal;
     curItem.unit=unitToks.join(' ').trim()||'Unit';
     curItem.baseHsrRate=tailNums[0];
     curItem.premPct=tailNums[2];
     curItem.rate=tailNums[3]>0?tailNums[3]:(tailNums[1]>0?tailNums[1]:tailNums[0]);
     curItem.amount=tailNums[4];
     out.push(curItem); curItem=null;
    } else {
     curItem.description+=' '+rowStr;
    }
   } else if(curItem && section==='NS'){
    const toks=rowItems.map(pt=>pt.text.trim()).filter(Boolean);
    const tailNums=[]; let ti=toks.length-1;
    while(ti>=0 && tailNums.length<3){const v=pdfNumParse(toks[ti]); if(!isNaN(v)){tailNums.unshift(v);ti--;} else break;}
    if(tailNums.length===3 && ti>=0){
     curItem.unit=toks.slice(0,ti+1).join(' ').trim()||'Each';
     curItem.qty=tailNums[0];
     curItem.rate=tailNums[1];
     curItem.amount=tailNums[2];
     out.push(curItem); curItem=null;
    } else {
     curItem.description+=' '+rowStr;
    }
   }
  }
  page.cleanup();
 }
 if(curItem) out.push(curItem);
 out.forEach(it=>{
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  if(!it.isNs){
   it.itemNo=resolveDnitSubCode(it.itemNo,it.description);
   it.rateType=(it.rateType||'Through Rate').replace(/\s+/g,' ').trim();
  } else {
   it.rateType='NS Rate';
  }
  it.code=it.itemNo||'NS'; it.desc=it.description; it.workName=workName;
 });
 return {workName,meta,items:out};
}
async function parseHewpVariationPdf(pdf,numPages,progressCb,docType){
 let workName='', curComp='', curSubComp='', curType='HSR', curItem=null, inTable=false, collectingAg=false;
 let pendingHeadGroups=[];
 const meta={varNo:'1'}, out=[], varSummary={prevTotal:0,propTotal:0,diffTotal:0};
 const vBounds=[0,41,232,288,348,408,470,526,580,650,720,Infinity];
 const flushCur=()=>{if(curItem){out.push(curItem);curItem=null;}};
 const applyPendingHeads=()=>{
  if(!pendingHeadGroups.length) return;
  const texts=pendingHeadGroups.map(g=>g.text.replace(/\s+/g,' ').trim()).filter(Boolean);
  if(texts.length>=3){
   curComp=texts[texts.length-2];
   curSubComp=texts[texts.length-1];
  } else if(texts.length===2){
   curComp=texts[0];
   curSubComp=texts[1];
  } else if(texts.length===1){
   const h=texts[0];
   if(!curComp) curComp=h;
   curSubComp=h;
  }
  pendingHeadGroups=[];
 };
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows}=await extractPdfPageRows(page,4.5);
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr) continue;
   if(rowItems.length===1 && rowItems[0].x>=455 && rowItems[0].x<=472 && /^\d+$/.test(rowStr)) continue;
   if(/^\d+\s+\d{1,2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}/.test(rowStr)) continue;
   const vnM=rowStr.match(/^Approved\s+Variation\s+Number\s*:\s*(.*)$/i);
   if(vnM){if(vnM[1].trim())meta.varNo=vnM[1].trim();continue;}
   if(/^(?:Estimate\s+Name\/|Component\/Sub|Component\/Item\s+Type|Type\/Item\s+Description|As\s+Per\s+Previous\s+Approval|Unit\s+Rate\s+Quantity)/i.test(rowStr)){
    inTable=true; collectingAg=false; continue;
   }
   if(pg===1 && !inTable){
    const agM=rowStr.match(/^Agreement Name\s+(.*)/i);
    if(agM){workName=agM[1].trim();collectingAg=true;continue;}
    if(collectingAg){
     if(/^(?:Allotment Number|Agreement Start Date|Approved Variation)/i.test(rowStr)) collectingAg=false;
     else{workName=(workName+' '+rowStr).trim();continue;}
    }
    const dp=rowStr.match(/^Department Name\s+(.*)/i); if(dp){meta.dept=dp[1].trim();continue;}
    const of=rowStr.match(/^Office Name\s+(.*)/i); if(of){meta.division=of[1].trim();continue;}
    const tn=rowStr.match(/^Tender Number\s+(\S+)/i); if(tn){meta.tenderId=tn[1].trim();continue;}
    const an=rowStr.match(/^Agency Name-HEWP ID\s+(.*)/i); if(an){meta.agency=an[1].trim();continue;}
    const al=rowStr.match(/^Allotment Number\s+(\S+)/i); if(al){meta.allotmentNo=al[1].trim();continue;}
    continue;
   }
   if(/^(?:Checked by JE|Sr\.?No\.?\s+Employee|Sr\.?N\s+Employee)/i.test(rowStr) || /^Employee Name$/i.test(rowStr)){flushCur();continue;}
   if(curItem===null && rowItems[0].x>=200 && /\[\w+\]/.test(rowStr)) continue;
   if(curItem===null && (/^(?:\d+\s+)?(?:BALWAN|DEVENDER|RANDHIR|RAJPAL|RAJAN)\b/i.test(rowStr) || /^o\.$/.test(rowStr))) continue;

   if(/^(HSR item|NS item)$/i.test(rowStr)){
    flushCur(); applyPendingHeads();
    curType=/^NS/i.test(rowStr)?'NS':'HSR';
    continue;
   }
   if(/^(?:HSR item Total|NS item Total|Sub Component Total|Component Total|Estimate Total|Grand Total)\b/i.test(rowStr)){
    flushCur(); pendingHeadGroups=[];
    continue;
   }

   const cols=bucketRowByBounds(rowItems,vBounds);
   const srM=cols[0].match(/^(\d+)$/);
   const pRate=pdfNumParse(cols[3]), pQty=pdfNumParse(cols[4]), propR=pdfNumParse(cols[6]), propQ=pdfNumParse(cols[7]);
   if(srM && (!isNaN(pRate)||!isNaN(propR)) && (!isNaN(pQty)||!isNaN(propQ))){
    flushCur(); applyPendingHeads();
    const isNs=(curType==='NS');
    let rawDesc=cols[1]||'', itemNo=isNs?('NS-'+srM[1]):'';
    if(!isNs){
     const bm=rawDesc.match(/^\[([^\]]+)\]\s*([\s\S]*)/);
     if(bm){itemNo=cleanHewpCode(bm[1]);rawDesc=bm[2].trim();}
    }
    const pr=+pRate||0, pq=+pQty||0, pa=pdfNumParse(cols[5])||(pr*pq);
    const rr=(!isNaN(propR)?propR:pr)||0, rq=+propQ||0, ra=pdfNumParse(cols[8])||(rr*rq);
    const da=!isNaN(pdfNumParse(cols[9]))?pdfNumParse(cols[9]):(ra-pa);
    curItem={documentType:docType,workName,component:curComp||'CIVIL WORKS',subComponent:curSubComp||curComp||'CIVIL WORKS',subWork:curSubComp||curComp||'CIVIL WORKS',srNo:+srM[1],type:isNs?'NS':'HSR',itemNo:itemNo||(isNs?'NS':'HSR'),rateType:isNs?'NS Rate':'',description:rawDesc,unit:cols[2]||'',rate:rr||pr,prevRate:pr,propRate:rr,prevQty:pq,qty:rq,propQty:rq,prevAmt:pa,amount:ra,propAmt:ra,diffAmt:da,remarks:cols[10]||'',isNs,rateLocked:true,rateSource:'Finalised (Approved Variation PDF)',children:[]};
    continue;
   }
   if(curItem){
    if(cols[1]) curItem.description=(curItem.description+' '+cols[1]).trim();
    if(cols[2] && isNaN(pdfNumParse(cols[2]))) curItem.unit=(curItem.unit+' '+cols[2]).trim();
    const rtTok=[cols[3],cols[6]].find(t=>t && isNaN(pdfNumParse(t)));
    if(!curItem.isNs && rtTok) curItem.rateType=(curItem.rateType+' '+rtTok).trim();
    if(cols[10]) curItem.remarks=(curItem.remarks+' '+cols[10]).trim();
   } else if(cols[1] && !cols[4] && !cols[5] && !cols[7] && !cols[8]){
    const hTxt=cols[1].replace(/\s+/g,' ').trim();
    const rowY=rowItems[0]?.y??0;
    const prevGrp=pendingHeadGroups[pendingHeadGroups.length-1];
    if(prevGrp && (prevGrp.yLast-rowY)>=0 && (prevGrp.yLast-rowY)<=12.5){
     prevGrp.text=(prevGrp.text+' '+hTxt).trim();
     prevGrp.yLast=rowY;
    } else if(hTxt){
     pendingHeadGroups.push({text:hTxt,yLast:rowY});
    }
   }
  }
  page.cleanup();
 }
 flushCur();
 out.forEach(it=>{
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  if(!it.isNs && !it.itemNo && /^\[([^\]]+)\]/.test(it.description)){
   const m=it.description.match(/^\[([^\]]+)\]\s*([\s\S]*)/);
   if(m){it.itemNo=cleanHewpCode(m[1]);it.description=m[2].trim();}
  }
  it.unit=(it.unit||'Unit').replace(/\s+/g,' ').trim();
  it.rateType=it.isNs?'NS Rate':((it.rateType||'Through Rate').replace(/\s+/g,' ').trim());
  it.remarks=(it.remarks||'').replace(/\s+/g,' ').trim();
  it.code=it.itemNo||'NS'; it.desc=it.description; it.workName=workName;
  varSummary.prevTotal+=+(it.prevAmt||0);
  varSummary.propTotal+=+(it.propAmt||0);
  varSummary.diffTotal+=+(it.diffAmt||0);
 });
 return {workName,meta,items:out,varSummary};
}
async function parseHewpRunningBill(pdf,numPages,progressCb,docType){
 let workName='', curWork='CIVIL WORKS', curSubWork='CIVIL WORKS', curItem=null;
 let inItemTable=false, inSummary=false, collectingWork=false;
 const meta={billType:'running',billTitle:'R.A. Bill'}, out=[];
 const billSummary={tenderPct:0,sdPct:5,itPct:1,lcPct:1,tdsGstPct:2,coopPct:0,prevSd:0,prevIt:0,prevLc:0,prevTds:0,prevCoop:0,escAmt:0,prevSecAdv:0,newSecAdv:0,alreadyPaid:0,secAdvRec:0,recAmt:0,ldAmt:0,grossAmt:0,totAmt:0,totalGrossAmt:0,taxDed:0,netPayable:0};
 const getPrevTaxNum=rItems=>{const tok=rItems.find(pt=>pt.x>=220&&pt.x<345&&!isNaN(pdfNumParse(pt.text)));return tok?pdfNumParse(tok.text):0;};
 let rbBounds=[0,44,217,263,312,363,417,472,506,Infinity];
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows}=await extractPdfPageRows(page,4.5);
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||/^All amount in Rs\.?$/i.test(rowStr)) continue;
   if(/^\d+\s+\d{1,2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}/.test(rowStr)||/^\d{1,2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}/.test(rowStr)||/^\d+$/.test(rowStr)) continue;
   const btM=rowStr.match(/^(\d+\s+Running\s+Bill|Final\s+Bill)\b/i);
   if(btM){
    const rawT=btM[1].trim();
    if(/final/i.test(rawT)){meta.billType='final';meta.billTitle='Final Bill';}
    else{const n=parseInt(rawT,10);meta.billType='running';meta.billTitle=`${ordSuffix(n)} R.A. Bill`;}
    continue;
   }
   if(pg===1 && !inItemTable){
    const wnM=rowStr.match(/^Work Name-\[Cost\(Rs\)\]\s*(.*)/i);
    if(wnM){workName=wnM[1].trim();collectingWork=true;continue;}
    if(collectingWork){
     if(/^(?:Allotment Number|Agreement Start Date|Approved by|Item\b)/i.test(rowStr)) collectingWork=false;
     else{workName=(workName+' '+rowStr).trim();continue;}
    }
    const agM=rowStr.match(/^Agency Name-HEWP ID(?:-GST No)?\s+(.*)/i); if(agM){meta.agency=agM[1].trim();continue;}
    const dvM=rowStr.match(/^Division Name and Bill Number\s+(.*)/i); if(dvM){meta.division=dvM[1].trim();continue;}
    const tdM=rowStr.match(/^Tender Number and Name\s+(\S+)/i); if(tdM){meta.tenderId=tdM[1].split('-')[0].trim();continue;}
    const mdM=rowStr.match(/Measurement Date:\s*(\d{2}\/\d{2}\/\d{4})/i); if(mdM){const [dd,mm,yy]=mdM[1].split('/');meta.date=`${yy}-${mm}-${dd}`;continue;}
   }
   if((/^Item\b/i.test(rowStr)&&/Description/i.test(rowStr)&&/Unit/i.test(rowStr)&&/Qty/i.test(rowStr))||/Item\s*Type/i.test(rowStr)){
    inItemTable=true; inSummary=false;
    const hdrRows=rows.slice(ri,Math.min(rows.length,ri+4));
    rbBounds=calibrateHeaderBounds(hdrRows,[/^Item|^Type$/i,/Description/i,/^Unit$/i,/^Qty$/i,/^Rate$/i,/Since/i,/^Amount$/i,/%/i,/Net/i],rbBounds,[0,-24,14,14,14,16,14,14,8]);
    continue;
   }
   if(/^(?:Type|Previous|payab|le)(?:\s+(?:Previous|payab|le))*$/i.test(rowStr)) continue;
   if(/^Sr\.?$/i.test(rowStr)||(/^Deduction$/i.test(rowStr)&&/Percentage of/i.test(rowStr))||/^Bill Number-Tender ID\b/i.test(rowStr)){
    if(curItem){out.push(curItem);curItem=null;}
    inSummary=true; continue;
   }
   if(/^Gross\s+Amount\b/i.test(rowStr)){if(curItem){out.push(curItem);curItem=null;}inSummary=true;}
   if(inSummary){
    if(/^(?:\d+\s+)?Security\b/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(pm)billSummary.sdPct=parseFloat(pm[1]);billSummary.prevSd=getPrevTaxNum(rowItems);continue;}
    if(/Taxes on Income|Income Tax/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(pm)billSummary.itPct=parseFloat(pm[1]);billSummary.prevIt=getPrevTaxNum(rowItems);continue;}
    if(/Labour\s*Cess/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(pm)billSummary.lcPct=parseFloat(pm[1]);billSummary.prevLc=getPrevTaxNum(rowItems);continue;}
    if(/TDS on GST/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(pm)billSummary.tdsGstPct=parseFloat(pm[1]);billSummary.prevTds=getPrevTaxNum(rowItems);continue;}
    if(/Co-?Op|Society/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(pm)billSummary.coopPct=parseFloat(pm[1]);billSummary.prevCoop=getPrevTaxNum(rowItems);continue;}
    const lastTok=rowItems[rowItems.length-1]?.text?.trim()||'', lastNum=pdfNumParse(lastTok);
    const tM=rowStr.match(/^@\s*(-?[\d.]+)\s*%\s*on\s*HSR/i);
    if(tM){billSummary.tenderPct=parseFloat(tM[1])||0;continue;}
    if(!isNaN(lastNum)){
     if(/^Gross\s+Amount\b/i.test(rowStr)) billSummary.grossAmt=lastNum;
     else if(/^Total\s+Gross\s+Amount\b/i.test(rowStr)) billSummary.totalGrossAmt=lastNum;
     else if(/^Total\b/i.test(rowStr)&&!/Bill|Tax/i.test(rowStr)) billSummary.totAmt=lastNum;
     else if(/^Escl?ation\s+Amount|^Escalation\s+Amount/i.test(rowStr)) billSummary.escAmt=lastNum;
     else if(/^Previous\s+Secure\s+Advance/i.test(rowStr)) billSummary.prevSecAdv=lastNum;
     else if(/^New\s+Secure\s+Advance/i.test(rowStr)) billSummary.newSecAdv=lastNum;
     else if(/^Already\s+Paid\s+Amount/i.test(rowStr)) billSummary.alreadyPaid=lastNum;
     else if(/^Tax\s+Deduction\b/i.test(rowStr)) billSummary.taxDed=lastNum;
     else if(/^Secure\s+Advance\s+Recover/i.test(rowStr)) billSummary.secAdvRec=lastNum;
     else if(/^Recovery\s+Amount/i.test(rowStr)) billSummary.recAmt=lastNum;
     else if(/^Liquidated\s+Damages/i.test(rowStr)) billSummary.ldAmt=lastNum;
     else if(/^Net\s+Payable\s+Amount/i.test(rowStr)) billSummary.netPayable=lastNum;
    }
    continue;
   }
   if(!inItemTable) continue;
   const wkM=rowStr.match(/^Work\s*:\s*(.*)/i); if(wkM){if(curItem){out.push(curItem);curItem=null;}curWork=wkM[1].trim();continue;}
   const swM=rowStr.match(/^Sub-Work\s*:\s*(.*)/i); if(swM){if(curItem){out.push(curItem);curItem=null;}curSubWork=swM[1].trim();continue;}
   if(/^(?:Sub-Work Amount|Work Amount|Total Bill Amount)\b/i.test(rowStr)){if(curItem){out.push(curItem);curItem=null;}continue;}
   const cols=bucketRowByBounds(rowItems,rbBounds);
   const colType=cols[0].trim();
   if(/^(HSR|NS)$/i.test(colType)){
    if(curItem) out.push(curItem);
    const isNs=/^NS$/i.test(colType);
    const q=pdfNumParse(cols[3])||0, r=pdfNumParse(cols[4])||0, sp=pdfNumParse(cols[5])||0, am=pdfNumParse(cols[6])||0;
    const pctPay=isNaN(pdfNumParse(cols[7]))?100:pdfNumParse(cols[7]);
    const net=pdfNumParse(cols[8])||0;
    curItem={documentType:docType,workName,component:curWork||'CIVIL WORKS',subComponent:curSubWork||'CIVIL WORKS',subWork:curSubWork||'',srNo:out.length+1,type:isNs?'NS':'HSR',itemNo:isNs?'NS':'',description:cols[1]||'',unit:cols[2]||'',qty:q,rate:r,sincePrevAmt:sp,amount:am,pctPayable:pctPay,netAmount:net,isNs,rateLocked:true,rateSource:'Finalised (HEWP Bill)',children:[]};
   } else if(curItem){
    if(cols[1]) curItem.description=(curItem.description+' '+cols[1]).trim();
    if(cols[2]) curItem.unit=(curItem.unit+' '+cols[2]).trim();
   }
  }
  page.cleanup();
 }
 if(curItem) out.push(curItem);
 const cleanWork=workName.replace(/\[[\d.,]+\]\s*$/,'').replace(/\s+/g,' ').trim();
 out.forEach(it=>{
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  it.unit=(it.unit||'Unit').replace(/\s+/g,' ').trim();
  if(!it.isNs){
   const cm=it.description.match(/^(\d+(?:\.[A-Za-z0-9]+)*|[A-Z]{1,3}\d+)\s+([\s\S]*)/);
   if(cm){
    it.itemNo=cleanHewpCode(cm[1]);
    let d=cm[2].trim();
    if(it.itemNo && d.toUpperCase().startsWith(it.itemNo.toUpperCase()+'.')) d=d.slice(it.itemNo.length+1).trim();
    it.description=d;
   }
  }
  it.code=it.itemNo||'NS'; it.desc=it.description; it.workName=cleanWork;
  if(!it.rateType) it.rateType=it.isNs?'NS Rate':'Through Rate';
 });
 return {workName:cleanWork,meta,items:out,billSummary};
}
function renderGroupedPdfPreviewRows(items, opts={}){
 const {isVar=false,isBill=false,qtyTwoDec=false}=opts;
 const colSpan=isVar?9:(isBill?8:7);
 const rows=[]; let lastGk='';
 (items||[]).forEach((it,i)=>{
  const mc=it.component||'', sc=it.subWork||it.subComponent||'';
  const gk=mc+'||'+sc;
  if((mc||sc) && gk!==lastGk){
   lastGk=gk;
   const lbl=mc && sc && sc!==mc?`${mc} › ${sc}`:(sc||mc);
   rows.push(`<tr style="background:#eff6ff;font-weight:700;color:#1e3a8a;"><td colspan="${colSpan}" style="padding:5px 8px;font-size:11px;border-left:3px solid var(--primary);"><span class="material-icons" style="font-size:13px;vertical-align:-2px;margin-right:4px;">layers</span>${esc(lbl)}</td></tr>`);
  }
  const rtType=it.isNs?'NS Rate':(it.rateType||'Through Rate');
  const diffCls=(it.diffAmt||0)>0.005?'color:var(--success);font-weight:700;':((it.diffAmt||0)<-0.005?'color:var(--danger);font-weight:700;':'color:var(--subtext);');
  const measNote=it.children?.length?`<div class="mu" style="font-size:10px;margin-top:2px;">${it.children.length} measurement row(s)</div>`:'';
  const qtyTxt=qtyTwoDec?f2(it.qty||0):f3(it.qty||0);
  rows.push(`<tr><td class="c mu">${i+1}</td><td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}" style="font-size:10.5px;">${esc(it.code||it.itemNo||'NS')}</span></td><td><div style="font-size:11.5px;white-space:normal;line-height:1.4;">${esc(it.desc||it.description||'')}</div>${measNote}</td><td>${esc(it.unit||'Unit')}</td><td><span class="pill pill-gray" style="font-size:10px;padding:2px 6px;white-space:nowrap;">${esc(rtType)}</span></td>${isVar?`<td class="r mono">${f3(it.prevQty||0)}</td><td class="r mono"><b>${f3(it.propQty??it.qty??0)}</b></td><td class="r mono"><b>₹${f2(it.rate||0)}</b></td><td class="r mono" style="${diffCls}">${(it.diffAmt||0)>=0?'+':''}₹${f2(it.diffAmt||0)}</td>`:`<td class="r mono">${qtyTxt}</td><td class="r mono"><b>₹${f2(it.rate||0)}</b></td>${isBill?`<td class="r mono">${it.pctPayable??100}%</td>`:''}`}</tr>`);
 });
 return rows.join('');
}
function renderExtPreview(){
 if(!extParsedItems.length){$('extParsedWrap').style.display='none';return;}
 $('extParsedWrap').style.display='block';
 $('extDocTypeBadge').textContent=extDocType;
 const isBill=extDocType==='Running / Final Bill', isVar=extDocType==='Approved Variation';
 $('extParsedCount').textContent=`${extParsedItems.length} item(s) extracted`;
 $('extParsedPreview').innerHTML=`<table class="std"><thead><tr><th style="width:42px;">#</th><th style="width:90px;">Code</th><th>Description</th><th style="width:62px;">Unit</th><th style="width:100px;">Rate Type</th>${isVar?'<th class="r" style="width:82px;">Prev Qty</th><th class="r" style="width:82px;">Prop. Qty</th><th class="r" style="width:86px;">Rate</th><th class="r" style="width:86px;">Diff Amt</th>':`<th class="r" style="width:80px;">Qty</th><th class="r" style="width:86px;">Rate</th>${isBill?'<th class="r" style="width:58px;">% Pay</th>':''}`}</tr></thead><tbody>${renderGroupedPdfPreviewRows(extParsedItems,{isVar,isBill,qtyTwoDec:false})}</tbody></table>`;
}
async function processExtPdfFile(file){
 if(!file)return;
 $('extProgressWrap').style.display='block';
 $('extProgressLbl').textContent=`Reading ${file.name}...`;
 $('extProgressPct').textContent='5%'; $('extProgressBar').style.width='5%';
 try{
  const buf=await file.arrayBuffer();
  const res=await parseHewpPdfBuffer(buf,(pg,tot,dt)=>{
   const pct=Math.round((pg/Math.max(1,tot))*100);
   $('extProgressLbl').textContent=`Parsing ${dt} — Page ${pg} of ${tot}`;
   $('extProgressPct').textContent=pct+'%'; $('extProgressBar').style.width=pct+'%';
  });
  extParsedResult=res;
  extParsedItems=res.items||[]; extDocType=res.documentType||'Detailed Estimate';
  $('extPkgName').value=res.workName||file.name.replace(/\.pdf$/i,'');
  $('extProgressWrap').style.display='none';
  renderExtPreview();
  toast(`Extracted ${extParsedItems.length} item(s) from ${file.name} (${extDocType})!`);
 }catch(err){
  $('extProgressWrap').style.display='none';
  toast('PDF Extraction failed: '+(err.message||'Invalid PDF'));
 }
}
$('extPdfDropzone')?.addEventListener('click',()=>$('extPdfFile')?.click());
$('extPdfDropzone')?.addEventListener('dragover',e=>{e.preventDefault();$('extPdfDropzone').classList.add('over');});
$('extPdfDropzone')?.addEventListener('dragleave',()=>$('extPdfDropzone').classList.remove('over'));
$('extPdfDropzone')?.addEventListener('drop',e=>{e.preventDefault();$('extPdfDropzone').classList.remove('over');const f=e.dataTransfer?.files?.[0];if(f)processExtPdfFile(f);});
$('extPdfFile')?.addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)processExtPdfFile(f);});
$('btnExtReset')?.addEventListener('click',()=>{extParsedItems=[];extParsedResult=null;$('extParsedWrap').style.display='none';$('extPkgName').value='';});
$('btnExtParseManual')?.addEventListener('click',()=>{
 const rows=parseBoqTextLines($('extRawText').value);
 if(!rows.length){toast('Paste at least one line first');return;}
 extParsedItems=rows; extParsedResult={documentType:'Manual BoQ Lines',workName:$('extPkgName').value||'',items:rows}; extDocType='Manual BoQ Lines'; renderExtPreview();
});
function parseBoqTextLines(raw){
 return String(raw||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{
  const parts=l.split('|').map(x=>x.trim());
  if(parts.length>=2){
   return {code:parts[0]||'NS',desc:parts[1]||l,unit:parts[2]||'Unit',qty:+(parts[3]||0)||0,rate:+(parts[4]||0)||0,isNs:/^ns/i.test(parts[0]||'')};
  }
  const m=l.match(/^(\d+(?:\.\d+)+)\s+(.+)$/);
  return m?{code:m[1],desc:m[2],unit:'Unit',qty:0,rate:0,isNs:false}:{code:'NS',desc:l,unit:'Unit',qty:0,rate:0,isNs:true};
 });
}
function ensureActiveProjectFromParsed(parsed,fallbackName){
 let p=curProj();
 if(!p){
  const m=parsed?.meta||{};
  const np={id:'proj_'+Date.now(),meta:{...PREFS,work:parsed?.workName||fallbackName||'Imported HEWP Work',loc:m.loc||'',tehsil:'',district:m.district||'',dept:m.division||PREFS.dept||'',circle:m.circle||'',division:m.division||'',subdiv:'',office:'',area:PREFS.area||'rural',date:m.date||new Date().toISOString().slice(0,10)},rce:{ext:{storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'},items:[],charges:defRceCharges()},estimate:{hsrCharges:defDeHsrCharges(),nsCharges:defDeNsCharges(),components:[]},bill:defBillState(false)};
  PROJECTS.unshift(np); ACTIVE_ID=np.id; p=np;
 }
 return p;
}
function importItemsIntoActiveEstimate(items,pkgName,opts={}){
 const p=ensureActiveProjectFromParsed({workName:pkgName},pkgName);
 if(opts.replace) p.estimate.components=[];
 items.forEach(x=>{
  const mcName=x.component||'1.0 Imported BoQ';
  const scName=x.subComponent||x.subWork||pkgName||'Extracted Items';
  let mc=p.estimate.components.find(c=>c.name.toLowerCase()===mcName.toLowerCase());
  if(!mc){mc={id:'mc_'+Date.now()+'_'+Math.random(),name:mcName,subs:[]};p.estimate.components.push(mc);}
  let sc=mc.subs.find(s=>s.name.toLowerCase()===scName.toLowerCase());
  if(!sc){sc={id:'sc_'+Date.now()+'_'+Math.random(),name:scName,items:[]};mc.subs.push(sc);}
  const rt=+(x.rate||0), isNs=!!(x.isNs||x.type==='NS'||/^ns$/i.test(x.code||x.itemNo||''));
  const rtName=isNs?'NS Rate':(x.rateType||'Through Rate');
  const measRows=Array.isArray(x.children)&&x.children.length
   ? x.children.map(ch=>({desc:ch.description||'',no:ch.no||1,l:ch.length||'',b:ch.breadth||'',h:ch.depth||'',direct:ch.qty||'',deduct:!!ch.deduct}))
   : (x.qty?[{desc:'Imported Qty',no:1,l:'',b:'',h:'',direct:+x.qty,deduct:(+x.qty)<0}]:[]);
  sc.items.push({id:'it_'+Date.now()+'_'+Math.random(),code:x.code||x.itemNo||'NS',source:x.rateSource||(isNs?'Finalised (PDF NS)':'HSR (PDF)'),isNs,rateLocked:x.rateLocked!==false,desc:x.desc||x.description||'',unit:x.unit||'Unit',rates:{[rtName]:rt},rateType:rtName,baseRate:rt,factor:1,premPct:0,rate:rt,unitSys:PREFS.deUnit||'metric',meas:measRows});
 });
 saveProjectsLocal(); renderAll(); switchView('estimate'); toast(`Imported ${items.length} item(s) into Detailed Estimate!`);
}
function normBillMatchKey(x){
 const c=String(x.code||x.itemNo||'').trim().toUpperCase();
 const d=String(x.desc||x.description||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,48);
 return `${c}|${d}`;
}
function findExistingDnitQty(p,x){
 const k=normBillMatchKey(x), cUp=String(x.code||x.itemNo||'').trim().toUpperCase();
 const dMatch=(p.dnit?.items||[]).find(di=>(normBillMatchKey(di)===k||(!x.isNs&&cUp&&cUp!=='NS'&&String(di.code||'').toUpperCase()===cUp)));
 if(dMatch){const dq=dnitRowQty(dMatch);if(dq>0)return dq;}
 for(const bl of (p.bills||[p.bill])){
  const m=(bl?.items||[]).find(bi=>(bi.dnitQty>0)&&(normBillMatchKey(bi)===k||(!x.isNs&&cUp&&cUp!=='NS'&&String(bi.code||'').toUpperCase()===cUp)));
  if(m) return +m.dnitQty||0;
 }
 for(const mc of (p.estimate?.components||[])){
  for(const sc of (mc.subs||[])){
   const m=(sc.items||[]).find(ei=>normBillMatchKey(ei)===k||(!x.isNs&&cUp&&cUp!=='NS'&&String(ei.code||'').toUpperCase()===cUp));
   if(m) return itemQty(m,null)||0;
  }
 }
 return 0;
}
function importParsedIntoBill(parsed,mode){
 const items=parsed?.items||[]; if(!items.length){toast('No items found to import');return;}
 const p=ensureActiveProjectFromParsed(parsed,parsed.workName||'Imported Bill');
 ensureBills(p);
 const meta=parsed.meta||{}, bs=parsed.billSummary||null;
 const toVarItem=x=>{
  const isNs=!!(x.isNs||x.type==='NS'||/^ns/i.test(x.code||x.itemNo||''));
  const pv=+(x.prevQty??x.qty??0), pr=+(x.propQty??x.qty??0);
  return {id:'vi_'+Date.now()+'_'+Math.random(),code:x.code||x.itemNo||'NS',isNs,desc:x.desc||x.description||'',unit:x.unit||'Unit',rate:+x.rate||0,rateType:isNs?'NS Rate':(x.rateType||'Through Rate'),rateLocked:true,rateSource:x.rateSource||`Finalised (${parsed.documentType||'Variation PDF'})`,prevQty:pv,propQty:pr,component:x.component||parsed.workName||'CIVIL WORKS',subWork:x.subWork||x.subComponent||x.component||'CIVIL WORKS',remarks:x.remarks||'',meas:[]};
 };
 if(mode==='var_new_tab'){
  const varNum=Math.max(p.variations.length+1,parseInt(meta.varNo||'0',10)||0);
  const nv=defVariationState(varNum);
  if(meta.varNo) nv.varNo=meta.varNo;
  nv.title=meta.varNo?`Variation ${meta.varNo}`:`Variation ${varNum}`;
  nv.allotmentNo=meta.allotmentNo||'';
  nv.tenderPct=+(p.dnit?.tenderPct||p.bill?.tenderPct||0);
  nv.items=items.map(toVarItem);
  p.variations.push(nv); p.activeVarIdx=p.variations.length-1; p.activeBillTab='variation';
  if(meta.tenderId&&!p.dnit.tenderId) p.dnit.tenderId=meta.tenderId;
  if(meta.agency&&!p.dnit.agency) p.dnit.agency=meta.agency;
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Imported ${nv.title} (${items.length} items) with Main/Sub-Components & Finalised Rates!`);
  return;
 }
 if(mode==='var_replace_active'){
  if(!p.variations.length) p.variations.push(defVariationState(1));
  const v=p.variations[p.activeVarIdx||0];
  v.items=items.map(toVarItem);
  if(meta.varNo){v.varNo=meta.varNo;v.title=`Variation ${meta.varNo}`;}
  if(meta.allotmentNo) v.allotmentNo=meta.allotmentNo;
  p.activeBillTab='variation';
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Replaced ${v.title} with ${items.length} variation items!`);
  return;
 }
 if(mode==='var_to_dnit'){
  const posItems=items.filter(x=>+(x.propQty??x.qty??0)>0);
  p.dnit.items=posItems.map(x=>{
   const isNs=!!(x.isNs||x.type==='NS'||/^ns/i.test(x.code||x.itemNo||''));
   return {id:'di_'+Date.now()+'_'+Math.random(),code:x.code||x.itemNo||'NS',isNs,desc:x.desc||x.description||'',unit:x.unit||'Unit',dnitQty:+(x.propQty??x.qty??0),rate:+x.rate||0,rateType:isNs?'NS Rate':(x.rateType||'Through Rate'),rateLocked:true,rateSource:x.rateSource||'Approved Variation PDF',component:x.component||parsed.workName||'CIVIL WORKS',subWork:x.subWork||x.subComponent||x.component||'CIVIL WORKS',meas:[]};
  });
  p.activeBillTab='dnit';
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Loaded ${posItems.length} non-zero revised items into DNIT Abstract!`);
  return;
 }
 const toBillItem=(x,{dnitQty=0,prevQty=0,presentQty=0})=>{
  const isNs=!!(x.isNs||x.type==='NS'||/^ns/i.test(x.code||x.itemNo||''));
  return {
   id:'bi_'+Date.now()+'_'+Math.random(),
   code:x.code||x.itemNo||'NS',
   isNs,
   desc:x.desc||x.description||'',
   unit:x.unit||'Unit',
   dnitQty:+dnitQty||0,
   prevQty:+prevQty||0,
   rate:+x.rate||0,
   rateType:isNs?'NS Rate':(x.rateType||'Through Rate'),
   rateLocked:true,
   rateSource:x.rateSource||`Finalised (${parsed.documentType||'PDF'})`,
   pctPayable:x.pctPayable??100,
   component:x.component||parsed.workName||'CIVIL WORKS',
   subWork:x.subWork||x.subComponent||x.component||'CIVIL WORKS',
   meas:presentQty?[{desc:'Imported Bill Qty',no:1,l:'',b:'',h:'',direct:+presentQty}]:[]
  };
 };
 if(mode==='bill_dnit_only'||mode==='bill_dnit_and_sync'){
  p.dnit.tenderId=meta.tenderId||p.dnit.tenderId||'';
  p.dnit.items=items.map(x=>{
   const isNs=!!(x.isNs||x.type==='NS'||/^ns/i.test(x.code||x.itemNo||''));
   return {
    id:'di_'+Date.now()+'_'+Math.random(),
    code:x.code||x.itemNo||'NS',
    isNs,
    desc:x.desc||x.description||'',
    unit:x.unit||'Unit',
    dnitQty:+x.qty||0,
    rate:+x.rate||0,
    rateType:isNs?'NS Rate':(x.rateType||'Through Rate'),
    rateLocked:true,
    rateSource:x.rateSource||`Finalised (${parsed.documentType||'PDF'})`,
    component:x.component||parsed.workName||'DNIT Civil Works',
    subWork:x.subWork||x.subComponent||x.component||'',
    meas:[]
   };
  });
  if(mode==='bill_dnit_and_sync'){
   syncDnitToActiveBill(false);
   switchView('bill');
   return;
  }
  p.activeBillTab='dnit';
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Loaded ${items.length} items into DNIT Abstract (Finalised PDF rates locked)!`);
  return;
 }
 if(mode==='bill_boq_merge'){
  let upd=0, added=0;
  items.forEach(x=>{
   const isNs=!!(x.isNs||x.type==='NS'||/^ns/i.test(x.code||x.itemNo||''));
   const k=normBillMatchKey(x), cUp=String(x.code||x.itemNo||'').trim().toUpperCase();
   const ex=p.bill.items.find(bi=>normBillMatchKey(bi)===k||(!x.isNs&&cUp&&cUp!=='NS'&&String(bi.code||'').toUpperCase()===cUp));
   if(ex){ex.dnitQty=+x.qty||0;ex.rate=+x.rate||0;ex.rateType=isNs?'NS Rate':(x.rateType||ex.rateType||'Through Rate');ex.rateLocked=true;ex.rateSource=`Finalised (${parsed.documentType||'PDF'})`;if(!ex.component&&x.component)ex.component=x.component;if(!ex.subWork&&(x.subWork||x.subComponent))ex.subWork=x.subWork||x.subComponent;upd++;}
   else{p.bill.items.push(toBillItem(x,{dnitQty:+x.qty||0,prevQty:0,presentQty:0}));added++;}
  });
  p.activeBillTab='bill';
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Smart-merged into active bill (${upd} updated, ${added} added) with Finalised PDF rates!`);
  return;
 }
 if(mode==='bill_boq_replace'){
  p.bill.items=items.map(x=>toBillItem(x,{dnitQty:+x.qty||0,prevQty:0,presentQty:0}));
  p.bill.rateLockedFrom=parsed.documentType||'HEWP PDF';
  p.activeBillTab='bill';
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Loaded ${items.length} items into Bill (DNIT Qty & Finalised PDF rates locked)!`);
  return;
 }
 if(mode==='bill_seed_next'){
  const raCount=p.bills.filter(x=>x.billType!=='final').length;
  const srcNum=parseInt((meta.billTitle||'').match(/^(\d+)/)?.[1]||'0',10)||0;
  const nextNo=Math.max(raCount+1,srcNum+1);
  const nb=defBillState(false);
  nb.billType='running';
  nb.title=`${ordSuffix(nextNo)} R.A. Bill`;
  nb.tenderPct=bs?(+bs.tenderPct||0):(p.bill.tenderPct||0);
  if(bs){nb.sdPct=bs.sdPct??5;nb.itPct=bs.itPct??1;nb.lcPct=bs.lcPct??1;nb.tdsGstPct=bs.tdsGstPct??2;nb.coopPct=bs.coopPct??0;}
  nb.alreadyPaid=0; nb.billMode='incremental';
  nb.items=items.map(x=>toBillItem(x,{dnitQty:findExistingDnitQty(p,x),prevQty:+x.qty||0,presentQty:0}));
  p.bills.push(nb); p.activeBillIdx=p.bills.length-1; p.bill=nb; p.activeBillTab='bill';
  saveProjectsLocal(); renderAll(); switchView('bill');
  toast(`Created ${nb.title} seeded with Prev Qty from ${meta.billTitle||'HEWP Bill'} & Finalised Rates!`);
  return;
 }
 // bill_exact_record
 const nb=defBillState(false);
 nb.billType=meta.billType||'running';
 nb.title=meta.billTitle||`${ordSuffix(p.bills.length+1)} R.A. Bill`;
 nb.date=meta.date||nb.date;
 nb.billMode='cumulative';
 if(bs){
  nb.tenderPct=bs.tenderPct??0; nb.sdPct=bs.sdPct??5; nb.itPct=bs.itPct??1; nb.lcPct=bs.lcPct??1; nb.tdsGstPct=bs.tdsGstPct??2; nb.coopPct=bs.coopPct??0;
  nb.prevSd=bs.prevSd||0; nb.prevIt=bs.prevIt||0; nb.prevLc=bs.prevLc||0; nb.prevTds=bs.prevTds||0; nb.prevCoop=bs.prevCoop||0;
  nb.escAmt=bs.escAmt||0; nb.prevSecAdv=bs.prevSecAdv||0; nb.newSecAdv=bs.newSecAdv||0;
  nb.alreadyPaid=bs.alreadyPaid||0; nb.secAdvRec=bs.secAdvRec||0; nb.recAmt=bs.recAmt||0; nb.ldAmt=bs.ldAmt||0;
 }
 nb.items=items.map(x=>toBillItem(x,{dnitQty:findExistingDnitQty(p,x),prevQty:0,presentQty:+x.qty||0}));
 if(p.bills.length===1 && !(p.bills[0].items||[]).length){p.bills[0]=nb;p.activeBillIdx=0;p.bill=nb;}
 else{p.bills.push(nb);p.activeBillIdx=p.bills.length-1;p.bill=nb;}
 p.activeBillTab='bill';
 saveProjectsLocal(); renderAll(); switchView('bill');
 toast(`Imported ${nb.title} (${items.length} items) with Finalised Agreement Rates!`);
}
let hpiContext=null;
function openHewpImportModal(parsed,targetStage){
 if(!parsed||!(parsed.items||[]).length){toast('No items extracted from PDF');return;}
 hpiContext={parsed,targetStage};
 const dt=parsed.documentType||'Detailed Estimate', items=parsed.items||[], bs=parsed.billSummary, vs=parsed.varSummary;
 const isVarPdf=(dt==='Approved Variation');
 $('hpiModalTitle').textContent=isVarPdf?'Import Approved Variation PDF':(targetStage==='bill'?'Import HEWP PDF into Running / Final Bill':'Import HEWP PDF into Detailed Estimate');
 $('hpiDocTypePill').textContent=dt;
 const nsCount=items.filter(x=>x.isNs).length, hsrCount=items.length-nsCount;
 $('hpiCountsPill').textContent=`${items.length} items (${hsrCount} HSR, ${nsCount} NS)`;
 $('hpiRateLockPill').style.display=targetStage==='bill'?'inline-flex':'none';
 $('hpiWorkName').textContent=parsed.workName||'HEWP PDF Import';
 const m=parsed.meta||{};
 $('hpiMetaLine').textContent=[m.varNo?`Variation #${m.varNo}`:'',m.billTitle,m.division,m.tenderId,m.agency,m.district].filter(Boolean).join(' • ')||'Parsed locally in browser';
 if(bs && targetStage==='bill'){
  $('hpiBillFinBadges').style.display='flex';
  $('hpiBillFinBadges').innerHTML=`<span class="pill pill-blue">Tender: ${bs.tenderPct}%</span><span class="pill pill-gray">Gross: ₹${f2(bs.totalGrossAmt||bs.grossAmt||0)}</span><span class="pill pill-green">Net Payable: ₹${f2(bs.netPayable||0)}</span>`;
 } else if(isVarPdf && vs){
  $('hpiBillFinBadges').style.display='flex';
  const df=+vs.diffTotal||0;
  $('hpiBillFinBadges').innerHTML=`<span class="pill pill-gray">Prev: ₹${f2(vs.prevTotal||0)}</span><span class="pill pill-blue">Proposed: ₹${f2(vs.propTotal||0)}</span><span class="pill ${df>=0?'pill-green':'pill-amber'}" style="${df<0?'background:var(--danger-bg);color:var(--danger);':''}">Diff: ${df>=0?'+':''}₹${f2(df)}</span>`;
 } else {
  $('hpiBillFinBadges').style.display='none';
 }
 let modes=[];
 if(targetStage==='estimate'){
  modes=[
   {id:'append',title:'Append to Current Estimate',desc:'Adds extracted components & items to your open Detailed Estimate.'},
   {id:'replace',title:'Replace Current Estimate',desc:'Clears existing estimate items and loads this PDF cleanly.'}
  ];
 } else if(isVarPdf){
  modes=[
   {id:'var_new_tab',title:`Create New Variation Tab (${m.varNo?'Variation '+m.varNo:'Site Variation'}) (Recommended)`,desc:'Imports Prev Approved Qty, Proposed Site Qty, Finalised Rates, Rate Type & Diff Amount into a dedicated Variation tab.'},
   {id:'var_replace_active',title:'Replace Active Variation Tab',desc:'Replaces items inside the currently open Variation tab with this Approved Variation PDF.'},
   {id:'var_to_dnit',title:'Load Revised Quantities into DNIT Abstract',desc:'Sets Proposed Qty as sanctioned DNIT Qty with Finalised PDF rates (omitting zero-qty items).'}
  ];
 } else if(dt==='Running / Final Bill'){
  modes=[
   {id:'bill_seed_next',title:`Create Next Bill Seeded from ${m.billTitle||'This Bill'} (Recommended)`,desc:'Sets Prev Qty = PDF Qty, Present Qty = 0 (ready for new measurements), Finalised Rates locked, Tender % & Taxes copied.'},
   {id:'bill_exact_record',title:`Import ${m.billTitle||'This Bill'} as Recorded Bill Tab`,desc:'Imports cumulative PDF Qty, % Payable, Finalised Rates, Tender %, Already Paid & Taxes to mirror the HEWP bill.'}
  ];
 } else {
  modes=[
   {id:'bill_dnit_and_sync',title:'Load into DNIT Abstract & Sync to Active Bill (Recommended)',desc:'Populates sanctioned DNIT Abstract with Qty & Finalised PDF rates, then syncs items into your active Bill.'},
   {id:'bill_dnit_only',title:'Load into DNIT Abstract Only',desc:'Stores BOQ items in the DNIT Abstract tab with Finalised PDF rates without modifying existing Bills.'},
   {id:'bill_boq_merge',title:'Smart-Merge DNIT Qty & Finalised Rates into Active Bill',desc:'Updates matching items by Code/Description and appends new items without wiping existing bill measurements.'}
  ];
 }
 $('hpiModeWrap').innerHTML=modes.map((md,i)=>`<label class="ck" style="display:flex;width:100%;align-items:flex-start;justify-content:flex-start;text-align:left;gap:10px;padding:9px 12px;background:#fff;"><input type="radio" name="hpiMode" value="${md.id}" ${i===0?'checked':''} style="margin-top:2px;flex-shrink:0;"><div style="flex:1;min-width:0;"><div style="font-weight:700;font-size:12.5px;color:#0f172a;line-height:1.3;">${esc(md.title)}</div><div class="mu" style="font-size:11.5px;line-height:1.35;margin-top:2px;">${esc(md.desc)}</div></div></label>`).join('');
 const isBillPdf=dt==='Running / Final Bill', dedCount=items.reduce((s,it)=>s+(it.children||[]).filter(c=>c.deduct).length,0);
 $('hpiFootHint').textContent=dedCount?`Detected ${dedCount} deduction measurement row(s) with negative Total Qty — automatically marked as Deduct (−).`:(targetStage==='bill'?'Rates & Rate Types are strictly locked to PDF values and will never use live HSR/NS database rates.':'Exact PDF unit rates, Rate Types & measurement rows preserved.');
 $('hpiPreviewWrap').innerHTML=`<table class="std"><thead><tr><th style="width:40px;">#</th><th style="width:88px;">Code</th><th>Description</th><th style="width:62px;">Unit</th><th style="width:98px;">Rate Type</th>${isVarPdf?'<th class="r" style="width:80px;">Prev Qty</th><th class="r" style="width:80px;">Prop. Qty</th><th class="r" style="width:84px;">Rate</th><th class="r" style="width:86px;">Diff Amt</th>':`<th class="r" style="width:80px;">Qty</th><th class="r" style="width:88px;">Final Rate</th>${isBillPdf?'<th class="r" style="width:56px;">% Pay</th>':''}`}</tr></thead><tbody>${renderGroupedPdfPreviewRows(items,{isVar:isVarPdf,isBill:isBillPdf,qtyTwoDec:false})}</tbody></table>`;
 $('hewpPdfImportModal').classList.add('open');
}
$('btnHpiConfirm')?.addEventListener('click',()=>{
 if(!hpiContext)return;
 const mode=document.querySelector('input[name="hpiMode"]:checked')?.value;
 const {parsed,targetStage}=hpiContext;
 $('hewpPdfImportModal').classList.remove('open');
 hpiContext=null;
 if(targetStage==='estimate') importItemsIntoActiveEstimate(parsed.items,parsed.workName||'HEWP PDF',{replace:mode==='replace'});
 else importParsedIntoBill(parsed,mode);
});
async function handleDirectPdfFile(file,targetStage){
 if(!file)return;
 toast(`Parsing ${file.name}...`);
 try{
  const buf=await file.arrayBuffer();
  const res=await parseHewpPdfBuffer(buf);
  openHewpImportModal(res,targetStage);
 }catch(err){toast('PDF Import failed: '+(err.message||'Invalid PDF'));}
}
$('btnEstImportPdf')?.addEventListener('click',()=>$('estPdfInput')?.click());
$('estPdfInput')?.addEventListener('change',e=>{const f=e.target.files?.[0];e.target.value='';if(f)handleDirectPdfFile(f,'estimate');});
$('btnBillImportPdf')?.addEventListener('click',()=>$('billPdfInput')?.click());
$('billPdfInput')?.addEventListener('change',e=>{const f=e.target.files?.[0];e.target.value='';if(f)handleDirectPdfFile(f,'bill');});
$('btnExtImportActive').onclick=()=>{
 const items=extParsedItems.length?extParsedItems:parseBoqTextLines($('extRawText')?.value||'');
 if(!items.length){toast('Upload a PDF or parse BoQ lines first');return;}
 importItemsIntoActiveEstimate(items,$('extPkgName').value.trim()||'PDF Extract');
};
$('btnExtImportBill')?.addEventListener('click',()=>{
 const items=extParsedItems.length?extParsedItems:parseBoqTextLines($('extRawText')?.value||'');
 if(!items.length){toast('Upload a PDF or parse BoQ lines first');return;}
 const parsed=extParsedResult?{...extParsedResult,items,workName:$('extPkgName').value.trim()||extParsedResult.workName}:{documentType:extDocType||'BoQ Extract',workName:$('extPkgName').value.trim()||'PDF Extract',items,meta:{},billSummary:null};
 openHewpImportModal(parsed,'bill');
});
$('btnExtStageCloud').onclick=async()=>{
 if(!sbClient||!sbSession?.user){toast('Sign in to save extracted packages to Cloud');return;}
 const items=extParsedItems.length?extParsedItems:parseBoqTextLines($('extRawText')?.value||'');
 if(!items.length){toast('No extracted items to save');return;}
 const name=$('extPkgName').value.trim()||'PDF BoQ Extract';
 try{
  const {error}=await sbClient.from('staged_imports').insert([{user_id:sbSession.user.id,user_email:sbSession.user.email,file_name:name,document_type:extDocType,items_count:items.length,payload:items}]);
  if(error) throw error;
  toast(`Saved "${name}" (${items.length} items) to Cloud for 15 days!`); loadStagedImports();
 }catch(e){toast('Cloud save failed: '+(e.message||'Error'));}
};
$('btnExtRefresh').onclick=()=>loadStagedImports();
window.loadStagedImports=async()=>{
 const el=$('extCloudList'); if(!el)return;
 if(!sbClient||!sbSession?.user){el.innerHTML=renderEmptyState({icon:'lock',title:'Sign In Required',subtitle:'Sign in to view your saved PDF extractions (15-day cloud retention).'});return;}
 el.innerHTML=renderSkeletonRows(2,'list');
 try{
  const {data,error}=await sbClient.from('staged_imports').select('*').eq('user_email',sbSession.user.email).order('created_at',{ascending:false}).limit(30);
  if(error) throw error;
  window._stagedImportsCache=data||[];
  el.innerHTML=(data&&data.length)?`<table class="std"><thead><tr><th>Package Name</th><th style="width:140px;">Type</th><th class="r" style="width:68px;">Items</th><th style="width:165px;">Extracted (IST)</th><th style="width:230px;">Actions</th></tr></thead><tbody>${data.map((r,idx)=>`<tr><td><b>${esc(r.file_name||r.title||'PDF Package')}</b></td><td><span class="pill pill-blue" style="font-size:10.5px;">${esc(r.document_type||'BoQ / Estimate')}</span></td><td class="r mono">${r.items_count||(Array.isArray(r.payload)?r.payload.length:0)}</td><td class="mu" style="font-size:11.5px;">${r.created_at?new Date(r.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</td><td style="white-space:nowrap;"><button class="btn btn-primary btn-sm" onclick="const d=window._stagedImportsCache[${idx}];importItemsIntoActiveEstimate(Array.isArray(d.payload)?d.payload:[],d.file_name);">→ Estimate</button> <button class="btn btn-soft btn-sm" onclick="const d=window._stagedImportsCache[${idx}];openHewpImportModal({documentType:d.document_type||'BoQ',workName:d.file_name||'PDF Extract',items:Array.isArray(d.payload)?d.payload:[],meta:{},billSummary:null},'bill');">→ Bill</button> <button class="btn btn-danger btn-sm" onclick="deleteStagedImport('${esc(r.id)}')">×</button></td></tr>`).join('')}</tbody></table>`:renderEmptyState({icon:'document_scanner',title:'No Saved PDF Extractions Yet',subtitle:'Upload any HEWP Detailed Estimate, DNIT, Running Bill or BoQ PDF above to parse items and save them to cloud for 15 days.'});
 }catch(_){el.innerHTML='<p class="mu">Could not load saved PDF extractions.</p>';}
};
window.deleteStagedImport=async id=>{if(!sbClient)return;try{await sbClient.from('staged_imports').delete().eq('id',id);loadStagedImports();toast('Removed saved extraction');}catch(_){}};

// Sidebar PDF Utilities (reuses ensurePdfLib + downloadBytes)
let sbPdfMergeItems=[];
$('sbPdfModeToggle').onclick=e=>{
 const b=e.target.closest('[data-spdf]'); if(!b)return;
 $('sbPdfModeToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 ['merge','split','extract'].forEach(m=>$('spdf-box-'+m).style.display=b.dataset.spdf===m?'block':'none');
};
function renderSbPdfMergeList(){
 $('sbPdfMergeList').innerHTML=sbPdfMergeItems.length?sbPdfMergeItems.map((it,i)=>`<tr>
  <td class="c">${i+1}</td><td>${esc(it.name)}</td><td class="r mono">${it.pages||'—'}</td><td class="r mono">${(it.bytes.byteLength/1024).toFixed(1)} KB</td>
  <td style="white-space:nowrap;">
   <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;" onclick="if(${i}>0){const t=sbPdfMergeItems[${i}];sbPdfMergeItems[${i}]=sbPdfMergeItems[${i}-1];sbPdfMergeItems[${i}-1]=t;renderSbPdfMergeList();}">↑</button>
   <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;" onclick="if(${i}<sbPdfMergeItems.length-1){const t=sbPdfMergeItems[${i}];sbPdfMergeItems[${i}]=sbPdfMergeItems[${i}+1];sbPdfMergeItems[${i}+1]=t;renderSbPdfMergeList();}">↓</button>
   <button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;" onclick="sbPdfMergeItems.splice(${i},1);renderSbPdfMergeList();">×</button>
  </td></tr>`).join(''):'<tr><td colspan="5" class="c mu">Select 2 or more PDF files to merge.</td></tr>';
}
$('sbPdfMergeFiles').onchange=async e=>{
 try{const {PDFDocument}=await ensurePdfLib();for(const f of [...e.target.files]){const buf=new Uint8Array(await f.arrayBuffer());const doc=await PDFDocument.load(buf);sbPdfMergeItems.push({name:f.name,bytes:buf,pages:doc.getPageCount()});}renderSbPdfMergeList();}
 catch(err){toast(err.message||'Invalid PDF');}
 e.target.value='';
};
$('btnSbPdfMergeClear').onclick=()=>{sbPdfMergeItems=[];renderSbPdfMergeList();};
$('btnSbPdfMergeRun').onclick=async()=>{
 if(sbPdfMergeItems.length<2){toast('Add at least 2 PDFs to merge');return;}
 try{const {PDFDocument}=await ensurePdfLib(), out=await PDFDocument.create();for(const it of sbPdfMergeItems){const src=await PDFDocument.load(it.bytes);(await out.copyPages(src,src.getPageIndices())).forEach(p=>out.addPage(p));}downloadBytes(await out.save(),'CivilMate_Merged.pdf');toast(`Merged ${sbPdfMergeItems.length} PDFs!`);}
 catch(err){toast(err.message||'Merge failed');}
};
$('sbPdfSplitFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const {PDFDocument}=await ensurePdfLib(),doc=await PDFDocument.load(await f.arrayBuffer());$('sbPdfSplitInfo').textContent=`${f.name} — ${doc.getPageCount()} pages`;}catch(_){$('sbPdfSplitInfo').textContent='Invalid PDF';}};
$('btnSbPdfSplitRun').onclick=async()=>{
 const f=$('sbPdfSplitFile').files[0]; if(!f){toast('Select a PDF first');return;}
 try{const {PDFDocument}=await ensurePdfLib(),src=await PDFDocument.load(await f.arrayBuffer()),total=src.getPageCount(),step=$('sbPdfSplitMode').value==='single'?1:Math.max(1,+$('sbPdfSplitN').value||2);let part=1;for(let s=0;s<total;s+=step){const out=await PDFDocument.create(),idxs=[];for(let j=s;j<Math.min(total,s+step);j++)idxs.push(j);(await out.copyPages(src,idxs)).forEach(p=>out.addPage(p));downloadBytes(await out.save(),`${f.name.replace(/\.pdf$/i,'')}_part${part++}.pdf`);}toast(`Split into ${part-1} PDF(s)!`);}catch(err){toast(err.message||'Split failed');}
};
$('sbPdfExtFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const {PDFDocument}=await ensurePdfLib(),doc=await PDFDocument.load(await f.arrayBuffer());$('sbPdfExtInfo').textContent=`${f.name} — ${doc.getPageCount()} pages`;}catch(_){$('sbPdfExtInfo').textContent='Invalid PDF';}};
$('btnSbPdfExtRun').onclick=async()=>{
 const f=$('sbPdfExtFile').files[0], raw=$('sbPdfExtRange').value.trim(); if(!f||!raw){toast('Select PDF & page range');return;}
 try{const {PDFDocument}=await ensurePdfLib(),src=await PDFDocument.load(await f.arrayBuffer()),total=src.getPageCount(),idxs=[];raw.split(',').forEach(part=>{const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)return;const a=Math.max(1,+m[1]),b=Math.min(total,+(m[2]||m[1]));for(let k=a;k<=b;k++)if(!idxs.includes(k-1))idxs.push(k-1);});if(!idxs.length){toast('No valid pages');return;}const out=await PDFDocument.create();(await out.copyPages(src,idxs)).forEach(p=>out.addPage(p));downloadBytes(await out.save(),`${f.name.replace(/\.pdf$/i,'')}_extracted.pdf`);toast(`Extracted ${idxs.length} page(s)!`);}catch(err){toast(err.message||'Extract failed');}
};

// HEWP Portal Upload Queue (Preview + Type + Generated/Valid Upto + Admin-Only Copy JSON)
function getHewpExportKind(r){
 const dt=String(r?.doc_type||r?.export_type||''), pl=r?.payload||{}, wn=String(r?.work_name||r?.title||'');
 if(/variation/i.test(dt)||/variation/i.test(wn)||(Array.isArray(pl)&&pl[0]?.variation_no!=null)) return {kind:'Variation',pillStyle:'background:#eef2ff;color:#4338ca;'};
 if(/final\s*bill/i.test(dt)) return {kind:'Final Bill',pillStyle:'',pillCls:'pill-amber'};
 if(/bill/i.test(dt)||pl.bill||pl.billType||/r\.a\.\s*bill|running\s*bill/i.test(wn)) return {kind:'Running Bill',pillStyle:'',pillCls:'pill-amber'};
 return {kind:'Detailed Estimate',pillStyle:'',pillCls:'pill-blue'};
}
function flattenHewpPayloadItems(pl){
 const out=[];
 if(Array.isArray(pl)){
  pl.forEach(entry=>{
   if(entry&&Array.isArray(entry.items)){
    entry.items.forEach(ch=>out.push({...ch,_mc:entry.main_comp||ch.main_comp||'',_sc:entry.sub_comp||ch.sub_comp||''}));
   } else if(entry){
    out.push({...entry,_mc:entry.main_comp||'',_sc:entry.sub_comp||''});
   }
  });
 } else if(pl&&Array.isArray(pl.items)){
  pl.items.forEach(ch=>out.push({...ch,_mc:ch.main_comp||'',_sc:ch.sub_comp||''}));
 } else if(pl&&Array.isArray(pl.components)){
  pl.components.forEach(mc=>(mc.subs||[]).forEach(sc=>(sc.items||[]).forEach(ch=>out.push({...ch,_mc:mc.name||'',_sc:sc.name||''}))));
 }
 return out;
}
window.refreshHewpBadge=async()=>{
 if(!sbClient||!sbSession?.user)return;
 try{const {count}=await sbClient.from('staged_exports').select('*',{count:'exact',head:true}).eq('user_email',sbSession.user.email);document.querySelectorAll('.nav-hewp-badge').forEach(el=>el.textContent=count||0);}catch(_){}
};
window.previewHewpExport=idx=>{
 const r=(window._hewpQueueCache||[])[idx]; if(!r)return;
 const pl=r.payload||{};
 const {kind}=getHewpExportKind(r);
 const isVar=(kind==='Variation');
 const genDt=r.created_at?new Date(r.created_at):null;
 const expDt=genDt?new Date(genDt.getTime()+3*86400000):null;
 $('hewpPrevTitle').textContent=r.work_name||r.title||'HEWP Upload Data';
 $('hewpPrevMeta').innerHTML=`Type: <b>${esc(kind)}</b> • Generated: <b>${genDt?genDt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</b> • Valid Upto: <b>${expDt?expDt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</b>`;
 const items=flattenHewpPayloadItems(pl);
 if(items.length){
  $('hewpPrevBody').innerHTML=`<table class="std"><thead><tr><th style="width:40px;">#</th><th style="width:94px;">Item No.</th><th style="width:96px;">Rate Type</th><th>Description</th><th style="width:62px;">Unit</th>${isVar?'<th class="r" style="width:82px;">Prev Qty</th><th class="r" style="width:82px;">Prop. Qty</th><th class="r" style="width:86px;">Diff Amt</th>':'<th class="r" style="width:76px;">Meas. Rows</th>'}</tr></thead><tbody>${items.map((it,i)=>{
   const rows=Array.isArray(it.child_rows)?it.child_rows:(Array.isArray(it.measurements)?it.measurements:(Array.isArray(it.meas)?it.meas:[]));
   const rtType=it.rate_type||it.rateType||(/ns/i.test(it.type||it.hsr_no||'')?'NS Rate':'Through Rate');
   const compTxt=[it._mc,it._sc].filter(Boolean).join(' › ');
   return `<tr><td class="c mu">${i+1}</td><td><span class="pill ${/ns/i.test(it.type||it.hsr_no||'')?'pill-amber':'pill-blue'}" style="font-size:10.5px;">${esc(it.hsr_no||it.item_no||it.code||it.itemNo||'NS')}</span></td><td><span class="pill pill-gray" style="font-size:10px;padding:2px 6px;">${esc(rtType)}</span></td><td style="font-size:12px;white-space:normal;line-height:1.4;">${esc(it.desc||it.description||'—')}${compTxt?`<div class="mu" style="font-size:10px;margin-top:2px;">${esc(compTxt)}</div>`:''}</td><td>${esc(it.unit||'—')}</td>${isVar?`<td class="r mono">${f3(it.prev_qty||0)}</td><td class="r mono"><b>${f3(it.proposed_qty||0)}</b></td><td class="r mono" style="${(it.diff_amount||0)>=0?'color:var(--success);':'color:var(--danger);'}font-weight:700;">${(it.diff_amount||0)>=0?'+':''}₹${f2(it.diff_amount||0)}</td>`:`<td class="r mono">${rows.length}</td>`}</tr>`;
  }).join('')}</tbody></table>`;
 } else {
  $('hewpPrevBody').innerHTML=`<div style="padding:14px;" class="mu">Structured HEWP package ready for 1-click upload via the HEWP Chrome Extension.</div>`;
 }
 $('hewpPreviewModal').classList.add('open');
};
window.loadHewpQueue=async()=>{
 const el=$('hewpQueueList'); if(!el)return;
 if(!sbClient||!sbSession?.user){el.innerHTML=renderEmptyState({icon:'lock',title:'Sign In Required',subtitle:'Sign in to view your HEWP Portal Upload Queue.'});return;}
 el.innerHTML=renderSkeletonRows(3,'list');
 const isAdmin=ADMIN_EMAILS.includes((sbSession.user.email||'').toLowerCase());
 try{
  const {data,error}=await sbClient.from('staged_exports').select('*').eq('user_email',sbSession.user.email).order('created_at',{ascending:false}).limit(40);
  if(error) throw error;
  window._hewpQueueCache=data||[];
  document.querySelectorAll('.nav-hewp-badge').forEach(el=>el.textContent=(data||[]).length);
  el.innerHTML=(data&&data.length)?`<div style="display:grid;gap:10px;">${data.map((r,idx)=>{
   const pl=r.payload||{};
   const {kind,pillCls,pillStyle}=getHewpExportKind(r);
   const genDt=r.created_at?new Date(r.created_at):null;
   const expDt=genDt?new Date(genDt.getTime()+3*86400000):null;
   const remMs=expDt?(expDt.getTime()-Date.now()):0;
   const expired=expDt && remMs<=0;
   const remTxt=expired?'Expired':(expDt?`${Math.floor(remMs/86400000)}d ${Math.floor((remMs%86400000)/3600000)}h left`:'');
   const flatItems=flattenHewpPayloadItems(pl);
   const cnt=r.items_count||flatItems.length||0;
   return `<div style="border:1px solid #e2e8f0;border-radius:11px;padding:13px 15px;background:#fff;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
    <div style="min-width:240px;flex:1;">
     <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
      <strong style="font-size:14px;color:#0f172a;line-height:1.35;">${esc(r.work_name||r.title||'HEWP Package')}</strong>
      <span class="pill ${pillCls||''}" style="font-size:10.5px;white-space:nowrap;${pillStyle||''}">${esc(kind)}</span>
      <span class="pill pill-gray" style="font-size:10.5px;white-space:nowrap;">${cnt} item${cnt===1?'':'s'}</span>
     </div>
     <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:11.5px;color:#64748b;">
      <span>Generated: <b style="color:#334155;">${genDt?genDt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</b></span>
      <span>Valid Upto: <b style="color:${expired?'var(--danger)':'var(--success)'};">${expDt?expDt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</b></span>
      ${remTxt?`<span class="pill ${expired?'pill-gray':'pill-green'}" style="font-size:10px;padding:2px 7px;${expired?'color:var(--danger);background:var(--danger-bg);':''}">${remTxt}</span>`:''}
     </div>
    </div>
    <div class="bar" style="gap:6px;flex-shrink:0;">
     <button type="button" class="btn btn-soft btn-sm" onclick="previewHewpExport(${idx})"><span class="material-icons" style="font-size:15px;">visibility</span> Preview</button>
     ${isAdmin?`<button type="button" class="btn btn-ghost btn-sm" onclick="navigator.clipboard?.writeText(JSON.stringify(window._hewpQueueCache[${idx}].payload||{},null,2));toast('Copied HEWP JSON!');"><span class="material-icons" style="font-size:14px;">content_copy</span> Copy JSON</button>`:''}
     <button type="button" class="btn btn-danger btn-sm" onclick="deleteHewpExport('${esc(r.id)}')" title="Delete"><span class="material-icons" style="font-size:15px;">delete_outline</span></button>
    </div>
   </div>`;
  }).join('')}</div>`:renderEmptyState({icon:'cloud_upload',title:'No HEWP Uploads Ready Yet',subtitle:'Use "Export HEWP" inside Detailed Estimate, Variations, or Running/Final Bills to prepare your work for 1-click upload via the HEWP Chrome Extension.',ctaLabel:'Go to Detailed Estimate',ctaOnclick:"switchView('estimate')"});
 }catch(_){el.innerHTML='<p class="mu">Could not load HEWP Upload Queue.</p>';}
};
$('btnHewpRefresh').onclick=()=>loadHewpQueue();
window.deleteHewpExport=async id=>{if(!sbClient)return;try{await sbClient.from('staged_exports').delete().eq('id',id);loadHewpQueue();toast('Removed HEWP upload package');}catch(_){}};

// Sheets Add-On & Extensions
window.renderIntegrations=()=>{
 const el=$('addonStatusBox'); if(!el)return;
 const email=sbSession?.user?.email, st=String(sbUserProfile?.status||'none').toLowerCase();
 const badge=st==='approved'?'pill-green':(st==='waitlisted'?'pill-amber':'pill-gray');
 const lbl=st==='approved'?'Approved (Active Seat)':(st==='waitlisted'?'Waitlisted (Pending Admin Approval)':(st==='opted_out'?'Opted Out':'Not Requested'));
 el.innerHTML=`<div><div style="font-weight:700;font-size:13.5px;">Status: <span class="pill ${badge}">${lbl}</span></div><div class="mu" style="margin-top:4px;">${email?`Account: <b>${esc(email)}</b>`:'Sign in to manage Google Sheets™ Add-On access.'}</div></div>
 <div class="bar">${email?(st==='approved'?`<button class="btn btn-danger btn-sm" onclick="updateAddonStatus('opted_out')">Opt Out</button>`:`<button class="btn btn-primary btn-sm" onclick="updateAddonStatus('waitlisted')">Request / Rejoin Waitlist</button>`):`<button class="btn btn-primary btn-sm" onclick="setAuthGateView('login')">Sign In</button>`}</div>`;
};
window.updateAddonStatus=async newSt=>{
 if(!sbClient||!sbSession?.user)return;
 try{
  await sbClient.from('user_profiles').update({status:newSt}).or(`id.eq.${sbSession.user.id},email.ilike.${sbSession.user.email}`);
  if(sbUserProfile) sbUserProfile.status=newSt;
  renderIntegrations(); toast(`Updated Add-On status to ${newSt.toUpperCase()}`);
 }catch(e){toast('Update failed: '+(e.message||'Error'));}
};

// HSR 2021, Resources (MCD/LCD) & NS Library View with Right-Hand Count Rail
let libMode='hsr', libSubFilter='all', libNsScope='all', libNsDist='', libNsBlock='', libNsBrand='';
$('dashGlobalSearch')?.addEventListener('keydown',e=>{
 if(e.key!=='Enter')return;
 e.preventDefault();
 $('libQuery').value=($('dashGlobalSearch').value||'').trim();
 switchView('hsr');
});
$('libDbToggle').onclick=e=>{
 const b=e.target.closest('[data-ldb]'); if(!b)return;
 libMode=b.dataset.ldb; libSubFilter='all'; libNsScope='all'; libNsDist=''; libNsBlock=''; libNsBrand='';
 $('libDbToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderLibView();
};
$('libNsFilters')?.addEventListener('click',e=>{
 const sc=e.target.closest('[data-lnsscope]');
 if(sc){libNsScope=sc.dataset.lnsscope;libSubFilter='all';renderLibView();return;}
 if(e.target.closest('#btnLibNsReset')){libNsScope='all';libNsDist='';libNsBlock='';libNsBrand='';libSubFilter='all';renderLibView();}
});
$('libNsFilters')?.addEventListener('change',e=>{
 if(e.target.id==='libNsDistSel'){libNsDist=e.target.value;libNsBlock='';libSubFilter='all';renderLibView();}
 else if(e.target.id==='libNsBlockSel'){libNsBlock=e.target.value;libSubFilter='all';renderLibView();}
 else if(e.target.id==='libNsBrandSel'){libNsBrand=e.target.value;libSubFilter='all';renderLibView();}
});
$('btnLibSearch').onclick=()=>{libSubFilter='all';renderLibView();};
$('libQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){libSubFilter='all';renderLibView();}});
window.addLibItemToActiveEstimate=async(code,source)=>{
 const p=curProj(); if(!p){toast('Select a Project Folder first');return;}
 if(!p.estimate.components.length) p.estimate.components.push({id:'mc_'+Date.now(),name:'Main Component',subs:[{id:'sc_'+Date.now(),name:'Sub-Component',items:[]}]});
 if(!p.estimate.components[0].subs.length) p.estimate.components[0].subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});
 const it=await quickLookupItem(code);
 if(!it||it==='OPEN_NS_PICKER'){toast('Could not resolve item rate');return;}
 if(source) it.source=source;
 p.estimate.components[0].subs[0].items.push(it);
 saveProjectsLocal(); renderAll();
 toast(`Added ${it.code} to "${p.estimate.components[0].name}"!`);
};
function renderLibRail(title, buckets, totalCnt){
 const rail=$('libSideRail'); if(!rail)return;
 const mkBtn=(k,lbl,cnt)=>`<button type="button" class="lib-rail-item ${libSubFilter===k?'on':''}" data-lrf="${esc(k)}"><span>${esc(lbl)}</span><span class="lib-rail-cnt">${cnt}</span></button>`;
 rail.innerHTML=`<div class="lib-rail-hdr">${esc(title)}</div>`+mkBtn('all','All Results',totalCnt)+buckets.map(b=>mkBtn(b.k,b.l,b.c)).join('');
 rail.onclick=e=>{const b=e.target.closest('[data-lrf]');if(!b)return;libSubFilter=b.dataset.lrf;renderLibView();};
}
window.renderLibView=async()=>{
 const el=$('libResultsWrap'), q=$('libQuery').value.trim(); if(!el)return;
 const hasProj=!!curProj();
 if($('libNsFilters')) $('libNsFilters').style.display=(libMode==='ns')?'flex':'none';
 el.innerHTML=renderSkeletonRows(5,'list');
 if(libMode==='res'){
  let allRes=window._resLibCache||[];
  if(!allRes.length){
   if(typeof window.ensureResCatalogLoaded==='function'){
    const list=await window.ensureResCatalogLoaded();
    allRes=(list||[]).map(r=>({type:r.kind||'Material',code:r.code||'',desc:r.name||'',unit:r.unit||'',rate:+r.rate||0,source:r.source||'HSR 2021'}));
    if(allRes.length) window._resLibCache=allRes;
   } else if(sbClient&&sbSession){
    try{
     const fetchTbl=typeof fetchAllSupabaseTableRows==='function'?fetchAllSupabaseTableRows:null;
     const [mRows,lRows]=fetchTbl
      ? await Promise.all([fetchTbl('mcd',1000,10),fetchTbl('lcd',1000,5)])
      : await Promise.all([sbClient.from('mcd').select('*').limit(5000).then(r=>r.data||[]),sbClient.from('lcd').select('*').limit(2000).then(r=>r.data||[])]);
     const normRow=(r,defType)=>{const code=String(r.Item_No||r.item_no||r.id||'').trim().toUpperCase();return code?{type:/^PM/i.test(code)?'Machinery':(/^(LB|JB)/i.test(code)?'Labour':defType),code,desc:r.Item_Description||r.description||r.name||'',unit:r.Unit||r.unit||'',rate:+(r.Rate||r.rate||0),source:r.Source||'HSR 2021'}:null;};
     allRes=[...(mRows||[]).map(r=>normRow(r,'Material')),...(lRows||[]).map(r=>normRow(r,'Labour'))].filter(Boolean);
     if(allRes.length) window._resLibCache=allRes;
    }catch(_){}
   }
  }
  const ql=q.toLowerCase();
  const qMatched=ql?allRes.filter(r=>(r.code+' '+r.desc+' '+r.unit+' '+r.type+' '+(r.source||'')).toLowerCase().includes(ql)):allRes;
  const matCnt=qMatched.filter(r=>r.type==='Material').length, labCnt=qMatched.filter(r=>r.type==='Labour').length, machCnt=qMatched.filter(r=>r.type==='Machinery').length;
  renderLibRail('Resource Subheads',[{k:'Material',l:'01 Material (Ch.2)',c:matCnt},{k:'Labour',l:'02 Labour (LB/JB)',c:labCnt},{k:'Machinery',l:'03 Machinery (PM)',c:machCnt}],qMatched.length);
  const shown=(libSubFilter==='all'?qMatched:qMatched.filter(r=>r.type===libSubFilter)).slice(0,80);
  const pillCls=t=>t==='Material'?'pill-blue':(t==='Labour'?'pill-green':'pill-amber');
  el.innerHTML=shown.length?`<table class="std"><thead><tr><th>Code</th><th>Category</th><th>Description</th><th>Unit</th><th class="r">Rate (₹)</th></tr></thead><tbody>${shown.map(r=>`<tr><td><b>${esc(r.code||'—')}</b>${getSourcePriority(r.source)>20210000?`<div><span class="pill pill-green" style="font-size:9px;padding:0 4px;">${esc(r.source)}</span></div>`:''}</td><td><span class="pill ${pillCls(r.type)}" style="font-size:10px;">${esc(r.type)}</span></td><td style="font-size:12px;">${esc(r.desc)}</td><td>${esc(r.unit)}</td><td class="r mono"><b>₹${f2(r.rate)}</b></td></tr>`).join('')}</tbody></table>`:renderEmptyState({icon:'inventory_2',title:'No Resources Found',subtitle:sbSession?'Try another keyword such as Cement, Steel, Mason (LB), or Excavator (PM).':'Sign in to load Cloud Haryana Chapter 1 & 2 resource databases.'});
  return;
 }
 window.deleteNsLibItem=code=>{
  const used=typeof findProjectsUsingNsCode==='function'?findProjectsUsingNsCode(code):[];
  if(used.length){toast(`Cannot delete ${code}: in use in ${used[0]}`);return;}
  if(typeof deleteLocalNsLib==='function') deleteLocalNsLib(code);
  renderLibView();
  toast(`Removed ${code} from NS Library`);
 };
 if(libMode==='ns'){
  const allRows=await searchNsDatabase(q);
  window._libNsRowsCache=allRows;
  const fBar=$('libNsFilters');
  if(fBar){
   const myEmail=(sbSession?.user?.email||'').toLowerCase();
   const cntAll=allRows.length;
   const cntMine=allRows.filter(x=>x.scope==='personal'||!x.fromCloud||(myEmail&&(x.createdBy||'').toLowerCase()===myEmail)).length;
   const cntCloud=allRows.filter(x=>!!x.fromCloud).length;
   const uniq=arr=>[...new Set(arr.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
   const dists=uniq(allRows.map(x=>x.district));
   const blocks=uniq(allRows.filter(x=>!libNsDist||(x.district||'').toLowerCase()===libNsDist.toLowerCase()).map(x=>x.block));
   const brands=uniq(allRows.map(x=>x.brand));
   const chip=(k,l,c)=>`<button type="button" class="f-chip ${libNsScope===k?'on':''}" data-lnsscope="${k}">${l} (${c})</button>`;
   const opts=(arr,cur,allLbl)=>`<option value="">${allLbl}</option>`+arr.map(v=>`<option value="${esc(v)}" ${v.toLowerCase()===cur.toLowerCase()?'selected':''}>${esc(v)}</option>`).join('');
   const hasActive=libNsScope!=='all'||libNsDist||libNsBlock||libNsBrand;
   fBar.innerHTML=`<div class="bar" style="gap:6px;flex-wrap:wrap;flex:1;">
    ${chip('all','All',cntAll)}${chip('mine','My Items',cntMine)}${chip('cloud','Cloud NS_DB',cntCloud)}
    <select data-native="1" id="libNsDistSel" style="width:auto;min-width:136px;padding:4px 8px;font-size:12px;">${opts(dists,libNsDist,'All Districts')}</select>
    <select data-native="1" id="libNsBlockSel" style="width:auto;min-width:142px;padding:4px 8px;font-size:12px;">${opts(blocks,libNsBlock,'All Blocks / Tehsils')}</select>
    <select data-native="1" id="libNsBrandSel" style="width:auto;min-width:128px;padding:4px 8px;font-size:12px;">${opts(brands,libNsBrand,'All Brands')}</select>
    ${hasActive?`<button type="button" class="btn btn-ghost btn-sm" id="btnLibNsReset" style="padding:3px 8px;font-size:11.5px;">Reset</button>`:''}
   </div>
   <button type="button" class="btn btn-primary btn-sm" onclick="openNsCreateModal(undefined,undefined)"><span class="material-icons" style="font-size:15px;">add_circle</span> Create NS Item</button>`;
  }
  const filteredRows=await searchNsDatabase(q,[],{scope:libNsScope,district:libNsDist,block:libNsBlock,brand:libNsBrand});
  const catCounts={}; filteredRows.forEach(r=>{const c=r.category||'Uncategorized';catCounts[c]=(catCounts[c]||0)+1;});
  const buckets=Object.entries(catCounts).map(([k,c])=>({k,l:k,c}));
  renderLibRail('NS Categories',buckets,filteredRows.length);
  const shown=libSubFilter==='all'?filteredRows:filteredRows.filter(r=>(r.category||'Uncategorized')===libSubFilter);
  el.innerHTML=shown.length?`<table class="std"><thead><tr><th>Code</th><th>Category / Location / Brand</th><th>Description</th><th>Unit</th><th class="r">Rate (₹)</th><th style="width:168px;"></th></tr></thead><tbody>${shown.map(r=>{const idx=allRows.indexOf(r);const used=typeof findProjectsUsingNsCode==='function'?findProjectsUsingNsCode(r.item_no):[];const isPersonal=r.scope==='personal'||!r.fromCloud;const srcBadge=isPersonal?`<span class="pill pill-green" style="font-size:9.5px;padding:0 5px;">Personal</span>`:`<span class="pill pill-blue" style="font-size:9.5px;padding:0 5px;">NS_DB</span>`;const metaPills=[r.district?`<span class="pill pill-gray" style="font-size:9.5px;padding:0 5px;">${esc(r.district)}</span>`:'',r.block?`<span class="pill pill-gray" style="font-size:9.5px;padding:0 5px;">${esc(r.block)}</span>`:'',r.brand?`<span class="pill pill-amber" style="font-size:9.5px;padding:0 5px;">${esc(r.brand)}</span>`:'',r.dept?`<span class="pill pill-gray" style="font-size:9.5px;padding:0 5px;">${esc(r.dept)}</span>`:''].filter(Boolean).join(' ');const delDisabled=used.length||!isPersonal;const delTitle=used.length?`In use in ${used[0]}`:(!isPersonal?'Shared Cloud NS_DB entry':'Delete from Personal NS Library');return `<tr><td><b>${esc(r.item_no)}</b></td><td class="mu" style="font-size:11.5px;line-height:1.45;"><div>${srcBadge} <b>${esc(r.category||'NS')}</b> • ${esc(r.source||'Local')}</div>${metaPills?`<div style="margin-top:3px;display:flex;gap:3px;flex-wrap:wrap;">${metaPills}</div>`:''}</td><td>${esc(r.description)}</td><td>${esc(r.unit)}</td><td class="r mono"><b>₹${f2(r.rate)}</b></td><td class="r" style="white-space:nowrap;"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="openNsCreateModal(undefined,undefined,window._libNsRowsCache[${idx}])">Edit / DAR</button>${hasProj?` <button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addLibItemToActiveEstimate('${esc(r.item_no)}')">+ Add</button>`:''} <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;font-size:11px;" ${delDisabled?`disabled title="${esc(delTitle)}"`:`title="${esc(delTitle)}"`} onclick="deleteNsLibItem('${esc(r.item_no)}')">×</button></td></tr>`;}).join('')}</tbody></table>`:renderEmptyState({icon:'add_box',title:'No Matching NS Items Found',subtitle:'Adjust your Scope / District / Block / Brand filters or create a new Personal or Shared NS item.',ctaLabel:'+ Create NS Item',ctaOnclick:'openNsCreateModal(undefined,undefined)'});
  return;
 }
 if(typeof loadHsrChapterMeta==='function') await loadHsrChapterMeta();
 let rows=[];
 if(sbClient){try{const{data}=await sbClient.rpc('search_hsr_public_v2',{p_query:q||'',p_chapters:null,p_sources:null,p_page:1});if(Array.isArray(data)&&data.length)rows=data;}catch(_){}}
 const chCounts={}; rows.forEach(r=>{const ch=(String(r.item_no||'').match(/^(\d+)\./)?.[1])||'Other';chCounts[ch]=(chCounts[ch]||0)+1;});
 const buckets=Object.keys(chCounts).sort((a,b)=>(+a||999)-(+b||999)).map(k=>{
  const m=typeof getHsrChapterMeta==='function'?getHsrChapterMeta(k):{name:`Chapter ${k}`};
  return {k,l:k==='Other'?'Other':`${k}. ${m.name}`,c:chCounts[k]};
 });
 renderLibRail('Chapters in Results',buckets,rows.length);
 const shown=(libSubFilter==='all'?rows:rows.filter(r=>((String(r.item_no||'').match(/^(\d+)\./)?.[1])||'Other')===libSubFilter)).slice(0,80);
 el.innerHTML=shown.length?`<table class="std"><thead><tr><th>Code</th><th>Source</th><th>Description</th><th>Unit</th><th class="r">Through/Rate</th>${hasProj?'<th style="width:74px;"></th>':''}</tr></thead><tbody>${shown.map(r=>`<tr><td><b>${esc(r.item_no)}</b></td><td class="mu">${esc(r.source||'HSR 2021')}</td><td style="font-size:12px;">${esc(r.description)}</td><td>${esc(r.unit)}</td><td class="r mono"><b>₹${f2(getHsrRate(r))}</b></td>${hasProj?`<td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="addLibItemToActiveEstimate('${esc(r.item_no)}','${esc(r.source||'HSR 2021')}')">+ Add</button></td>`:''}</tr>`).join('')}</tbody></table>`:renderEmptyState({icon:'menu_book',title:'No Matching HSR Items',subtitle:'Try searching by HSR code (e.g. 6.1.8) or keyword (e.g. Brick, Concrete, Plaster).'});
};

// PWD Documents Hub (Real doc_url / get_document_link + Preview + Filters)
let docsHubCache=[], docsHubCat='all', docPrevCurrentUrl='';
const getDocRawUrl=d=>String(d?.doc_url||d?.file_url||d?.url||'').trim();
const getDocSummary=d=>String(d?.summary||d?.description||'').trim();
function toEmbedPreviewUrl(url){
 const u=String(url||'').trim();
 const gd1=u.match(/drive\.google\.com\/file\/d\/([^\/?#]+)/i);
 if(gd1) return `https://drive.google.com/file/d/${gd1[1]}/preview`;
 const gd2=u.match(/drive\.google\.com\/open\?[^#]*\bid=([^&#]+)/i);
 if(gd2) return `https://drive.google.com/file/d/${gd2[1]}/preview`;
 if(/\.pdf(?:[?#]|$)/i.test(u) || /egazette|gov\.in|haryanapwd/i.test(u)){
  return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(u)}`;
 }
 return u;
}
async function resolvePwdDocUrl(docId){
 const hit=docsHubCache.find(x=>String(x.id)===String(docId))||(typeof admDocsCache!=='undefined'?admDocsCache.find(x=>String(x.id)===String(docId)):null);
 const direct=getDocRawUrl(hit);
 if(/^https?:\/\//i.test(direct)) return {url:direct,doc:hit};
 if(!sbClient) throw new Error('Supabase client unavailable.');
 const {data,error}=await sbClient.rpc('get_document_link',{p_doc_id:docId});
 if(error) throw error;
 const resolved=String(data||'').trim();
 if(!/^https?:\/\//i.test(resolved)) throw new Error('Document URL is unavailable for this entry.');
 if(hit) hit.doc_url=resolved;
 return {url:resolved,doc:hit};
}
window.openPwdDoc=async(docId,btnEl)=>{
 const hit=docsHubCache.find(x=>String(x.id)===String(docId))||(typeof admDocsCache!=='undefined'?admDocsCache.find(x=>String(x.id)===String(docId)):null);
 const direct=getDocRawUrl(hit);
 if(/^https?:\/\//i.test(direct)){
  window.open(direct,'_blank','noopener,noreferrer');
  return;
 }
 const old=btnEl?btnEl.innerHTML:'';
 if(btnEl){btnEl.disabled=true;btnEl.textContent='Opening...';}
 try{
  const {url}=await resolvePwdDocUrl(docId);
  window.open(url,'_blank','noopener,noreferrer');
 }catch(err){
  toast('Could not open document: '+(err.message||'Sign in or check link'));
 }finally{
  if(btnEl){btnEl.disabled=false;btnEl.innerHTML=old;}
 }
};
window.previewPwdDoc=async(docId,btnEl)=>{
 const old=btnEl?btnEl.innerHTML:'';
 if(btnEl){btnEl.disabled=true;btnEl.textContent='Loading...';}
 try{
  const {url,doc}=await resolvePwdDocUrl(docId);
  docPrevCurrentUrl=url;
  if($('docPrevTitle')) $('docPrevTitle').textContent=doc?.title||doc?.name||'Document Preview';
  const dt=doc?.issue_date?fmtDMY(String(doc.issue_date).slice(0,10)):(doc?.created_at?fmtDMY(String(doc.created_at).slice(0,10)):'');
  if($('docPrevMeta')) $('docPrevMeta').textContent=[doc?.category,doc?.department,doc?.reference_no?`Ref: ${doc.reference_no}`:'',dt].filter(Boolean).join(' • ');
  if($('btnDocPrevExt')) $('btnDocPrevExt').href=url;
  if($('docPrevFrame')) $('docPrevFrame').src=toEmbedPreviewUrl(url);
  $('docPreviewModal')?.classList.add('open');
 }catch(err){
  toast('Could not preview document: '+(err.message||'Sign in or check link'));
 }finally{
  if(btnEl){btnEl.disabled=false;btnEl.innerHTML=old;}
 }
};
window.copyPwdDocLink=async docId=>{
 try{
  const {url}=await resolvePwdDocUrl(docId);
  navigator.clipboard?.writeText(url);
  toast('Document link copied to clipboard!');
 }catch(err){
  toast('Could not copy link: '+(err.message||'Unavailable'));
 }
};
$('btnDocPrevCopy')?.addEventListener('click',()=>{
 if(!docPrevCurrentUrl)return;
 navigator.clipboard?.writeText(docPrevCurrentUrl);
 toast('Document link copied!');
});
document.querySelector('[data-close="docPreviewModal"]')?.addEventListener('click',()=>{
 if($('docPrevFrame')) $('docPrevFrame').src='about:blank';
});

function renderDocsHub(){
 const el=$('docsHubList'); if(!el)return;
 const q=($('docsSearch')?.value||'').trim().toLowerCase();
 const dept=$('docsDeptFilter')?.value||'all';
 const sort=$('docsSortSel')?.value||'newest';

 const catCounts=new Map();
 docsHubCache.forEach(d=>{const c=d.category||'Circular';catCounts.set(c,(catCounts.get(c)||0)+1);});
 const cats=[...catCounts.keys()].sort((a,b)=>a.localeCompare(b));
 if($('docsCatChips')){
  $('docsCatChips').innerHTML=[{k:'all',l:`All (${docsHubCache.length})`},...cats.map(c=>({k:c,l:`${c} (${catCounts.get(c)})`}))].map(x=>`<button type="button" class="f-chip ${docsHubCat===x.k?'on':''}" onclick="docsHubCat='${esc(x.k).replace(/'/g,"\\'")}';renderDocsHub();">${esc(x.l)}</button>`).join('');
 }
 if($('docsDeptFilter')){
  const depts=[...new Set(docsHubCache.map(d=>String(d.department||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const curD=$('docsDeptFilter').value||'all';
  $('docsDeptFilter').innerHTML=`<option value="all">All Departments</option>`+depts.map(dp=>`<option value="${esc(dp)}" ${dp===curD?'selected':''}>${esc(dp)}</option>`).join('');
 }

 const rows=docsHubCache.filter(d=>{
  if(docsHubCat!=='all' && (d.category||'Circular')!==docsHubCat) return false;
  if(dept!=='all' && String(d.department||'').trim()!==dept) return false;
  if(q){
   const hay=[d.title,d.name,d.category,d.department,d.reference_no,getDocSummary(d)].filter(Boolean).join(' ').toLowerCase();
   if(!hay.includes(q)) return false;
  }
  return true;
 }).sort((a,b)=>{
  if(sort==='title') return String(a.title||a.name||'').localeCompare(String(b.title||b.name||''));
  if(sort==='category') return String(a.category||'').localeCompare(String(b.category||''))||String(a.title||'').localeCompare(String(b.title||''));
  const da=new Date(a.issue_date||a.created_at||0).getTime(), db=new Date(b.issue_date||b.created_at||0).getTime();
  return db-da;
 });

 if($('docsCountPill')) $('docsCountPill').textContent=rows.length;
 el.innerHTML=rows.length?rows.map(d=>{
  const title=d.title||d.name||'Untitled Document';
  const cat=d.category||'Circular';
  const sum=getDocSummary(d);
  const dtRaw=d.issue_date||d.created_at||'';
  const dtTxt=dtRaw?fmtDMY(String(dtRaw).slice(0,10)):'—';
  const isRate=/schedule|hsr|rate/i.test(cat);
  const hasDirect=/^https?:\/\//i.test(getDocRawUrl(d));
  return `<div class="doc-card-v2">
   <div>
    <div class="doc-card-top">
     <div class="doc-card-ic ${isRate?'':'is-cir'}"><span class="material-icons" style="font-size:20px;">${isRate?'menu_book':'description'}</span></div>
     <div style="min-width:0; flex:1;">
      <div style="font-weight:700;font-size:13.5px;color:#0f172a;line-height:1.35;">${esc(title)}</div>
      <div class="doc-meta-chips">
       <span class="pill ${isRate?'pill-blue':'pill-amber'}" style="font-size:10px;padding:2px 7px;">${esc(cat)}</span>
       ${d.department?`<span class="pill pill-gray" style="font-size:10px;padding:2px 7px;">${esc(d.department)}</span>`:''}
       ${d.reference_no?`<span class="mu mono" style="font-size:11px;">Ref: ${esc(d.reference_no)}</span>`:''}
       <span class="mu" style="font-size:11px;">${d.issue_date?'Issued':'Added'} ${esc(dtTxt)}</span>
      </div>
     </div>
    </div>
    ${sum?`<div class="mu" style="font-size:11.5px;margin-top:8px;line-height:1.45;">${esc(sum)}</div>`:''}
   </div>
   <div class="doc-card-actions">
    <button type="button" class="btn btn-ghost btn-sm" onclick="copyPwdDocLink('${esc(d.id)}')" title="Copy document link"><span class="material-icons" style="font-size:14px;">link</span> Copy Link</button>
    <button type="button" class="btn btn-soft btn-sm" onclick="previewPwdDoc('${esc(d.id)}',this)" title="Preview inside CivilMate"><span class="material-icons" style="font-size:14px;">visibility</span> Preview</button>
    ${hasDirect
     ?`<a href="${esc(getDocRawUrl(d))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="text-decoration:none;"><span class="material-icons" style="font-size:14px;">open_in_new</span> Open</a>`
     :`<button type="button" class="btn btn-primary btn-sm" onclick="openPwdDoc('${esc(d.id)}',this)"><span class="material-icons" style="font-size:14px;">open_in_new</span> Open</button>`}
   </div>
  </div>`;
 }).join(''):'<div style="grid-column:1/-1;">'+renderEmptyState({icon:'folder_shared',title:'No Matching PWD Documents',subtitle:'Try clearing your search filter or switching categories.'})+'</div>';
}
window.loadDocsHub=async()=>{
 const el=$('docsHubList'); if(!el)return;
 const client=sbClient||(typeof getCivilMateClient==='function'?getCivilMateClient():null);
 if(!client){el.innerHTML='<p class="mu">Supabase client unavailable.</p>';return;}
 el.innerHTML=renderSkeletonRows(4,'list');
 try{
  let {data,error}=await client.from('civilmate_documents').select('*').order('created_at',{ascending:false}).limit(200);
  if(error || !Array.isArray(data) || !data.length){
   const rpcRes=await client.rpc('search_documents_public',{p_query:'',p_category:'',p_dept:'',p_page:1});
   if(!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length) data=rpcRes.data;
   else if(error) throw error;
  }
  docsHubCache=data||[];
  renderDocsHub();
 }catch(e){el.innerHTML=`<p class="mu">Could not load PWD Documents (${esc(e.message||'Error')}).</p>`;}
};
$('btnDocsRefresh').onclick=()=>loadDocsHub();
$('docsSearch').oninput=()=>renderDocsHub();
$('docsDeptFilter')?.addEventListener('change',()=>renderDocsHub());
$('docsSortSel')?.addEventListener('change',()=>renderDocsHub());

// Feedback & Support (Category Chips + Timeline Cards)
$('fbTypeChips')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-fbt]'); if(!b)return;
 $('fbTypeChips').querySelectorAll('.ob-chip').forEach(x=>x.classList.toggle('on',x===b));
 $('fbType').value=b.dataset.fbt||'bug';
});
$('btnFbSubmit').onclick=async()=>{
 if(!sbClient||!sbSession?.user){toast('Sign in to submit feedback');return;}
 const desc=$('fbDesc').value.trim(); if(!desc){toast('Enter feedback description');$('fbDesc').focus();return;}
 try{
  const {error}=await sbClient.from('beta_feedback').insert([{user_email:sbSession.user.email,feedback_type:$('fbType').value||'bug',description:desc,steps_to_reproduce:$('fbSteps').value.trim(),status:'new'}]);
  if(error) throw error;
  $('fbDesc').value=''; $('fbSteps').value=''; toast('Feedback submitted — thank you!'); loadUserFeedback();
 }catch(e){toast('Submit failed: '+(e.message||'Error'));}
};
window.loadUserFeedback=async()=>{
 const el=$('fbUserList'); if(!el)return;
 if(!sbClient||!sbSession?.user){el.innerHTML='<p class="mu">Sign in to view your submitted requests.</p>';return;}
 try{
  const {data,error}=await sbClient.from('beta_feedback').select('*').eq('user_email',sbSession.user.email).order('created_at',{ascending:false});
  if(error) throw error;
  const rows=data||[];
  if($('fbMyCountPill')) $('fbMyCountPill').textContent=rows.length;
  const stPill=s=>s==='resolved'||s==='closed'?'pill-green':(s==='in_progress'?'pill-blue':'pill-amber');
  el.innerHTML=rows.length?rows.map(f=>`<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;background:#fff;">
   <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;flex-wrap:wrap;">
    <div style="display:flex;align-items:center;gap:6px;">
     <span class="pill pill-blue" style="font-size:10.5px;text-transform:uppercase;">${esc(f.feedback_type||'general')}</span>
     <span class="pill ${stPill(f.status||'new')}" style="font-size:10.5px;text-transform:capitalize;">${esc(String(f.status||'new').replace('_',' '))}</span>
    </div>
    <span class="mu" style="font-size:11.5px;">${f.created_at?fmtDMY(f.created_at.slice(0,10)):'—'}</span>
   </div>
   <div style="font-size:13px;color:#0f172a;line-height:1.45;">${esc(f.description)}</div>
   ${f.steps_to_reproduce?`<div class="mu" style="font-size:11.5px;margin-top:4px;">${esc(f.steps_to_reproduce)}</div>`:''}
  </div>`).join(''):'<div style="text-align:center;padding:24px;color:var(--subtext);">No requests submitted yet.</div>';
 }catch(_){el.innerHTML='<p class="mu">Could not load feedback.</p>';}
};

// Admin Console (Users + Projects Abstract + Single-User Check + Docs + Feedback)
let admUsersCache=[], admDocsCache=[], admFbsCache=[], admProjStatsMap={}, admEditDocId=null, admDocCat='all', admFbFilter='all';
$('admTabBar').onclick=e=>{
 const b=e.target.closest('[data-atab]'); if(!b)return;
 $('admTabBar').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 ['users','docs','feedback','marketplace','aor'].forEach(t=>{const p=$('adm-pane-'+t);if(p)p.style.display=b.dataset.atab===t?'block':'none';});
 if($('admStatsGrid')) $('admStatsGrid').style.display=b.dataset.atab==='aor'?'none':'grid';
 if(b.dataset.atab==='marketplace'&&typeof loadAdmMarketplace==='function') loadAdmMarketplace();
 if(b.dataset.atab==='aor'&&typeof loadAdmAorStudio==='function') loadAdmAorStudio();
};
$('btnAdmRefresh').onclick=()=>loadAdminConsole();
$('admUserSearch').oninput=()=>renderAdmUsersTable();
$('admUserFilter').onchange=()=>renderAdmUsersTable();
$('admDocSearch')?.addEventListener('input',()=>renderAdmDocs());
$('admFbFilterToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-fbf]'); if(!b)return;
 admFbFilter=b.dataset.fbf;
 $('admFbFilterToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderAdmFeedback();
});
$('btnAdmCopyWhitelist').onclick=()=>{
 const emails=admUsersCache.filter(u=>u.status==='approved').map(u=>u.email).filter(Boolean);
 if(!emails.length){toast('No approved users to copy');return;}
 navigator.clipboard?.writeText(emails.join(', '));
 toast(`Copied ${emails.length} approved email(s)!`);
};
$('btnAdmBulkApproveSel').onclick=async()=>{
 if(!sbClient)return;
 const ids=[...document.querySelectorAll('.adm-u-ck:checked')].map(c=>c.value);
 if(!ids.length){toast('Select at least one user');return;}
 try{const{error}=await sbClient.from('user_profiles').update({status:'approved'}).in('id',ids);if(error)throw error;toast(`Approved ${ids.length} selected user(s)!`);loadAdminConsole();}
 catch(e){toast('Approve failed: '+(e.message||'Check RLS'));}
};
$('btnAdmBulkApprove').onclick=async()=>{
 if(!sbClient)return;
 try{const{error}=await sbClient.from('user_profiles').update({status:'approved'}).eq('status','waitlisted');if(error)throw error;toast('Approved all waitlisted users!');loadAdminConsole();}
 catch(e){toast('Bulk approve failed: '+(e.message||'Check RLS'));}
};
let pendingAdmBlockUser=null;
window.openAdmBlockModal=(id,email)=>{pendingAdmBlockUser={id,email};$('blockUserTarget').innerHTML=`Blocking <b>${esc(email)}</b> revokes WebApp + Sheets Add-On + HEWP Extension access.`;$('blockUserModal').classList.add('open');};
$('btnConfirmBlockUser').onclick=async()=>{
 if(!sbClient||!pendingAdmBlockUser)return;
 const reason=$('blockReasonInp').value.trim()||'Suspended by administrator';
 try{
  let {error}=await sbClient.from('user_profiles').update({status:'blocked',block_reason:reason}).eq('id',pendingAdmBlockUser.id);
  if(error && (error.code==='42703'||error.code==='PGRST204')) ({error}=await sbClient.from('user_profiles').update({status:'blocked'}).eq('id',pendingAdmBlockUser.id));
  if(error) throw error;
  $('blockUserModal').classList.remove('open');loadAdminConsole();toast('Blocked user access');
 }catch(e){toast('Block failed: '+(e.message||'Error'));}
};
window.setAdmAddonStatus=async(id,st)=>{
 if(!sbClient)return;
 try{
  let {error}=await sbClient.from('user_profiles').update({status:st,block_reason:''}).eq('id',id);
  if(error && (error.code==='42703'||error.code==='PGRST204')) ({error}=await sbClient.from('user_profiles').update({status:st}).eq('id',id));
  if(error) throw error;
  loadAdminConsole(); toast('Updated status to '+st.toUpperCase());
 }catch(e){toast('Update failed: '+(e.message||'Check RLS'));}
};
window.updateAdmFeedbackStatus=async(id,st)=>{
 if(!sbClient)return;
 try{
  const{error}=await sbClient.from('beta_feedback').update({status:st}).eq('id',id);
  if(error)throw error;
  const hit=admFbsCache.find(x=>String(x.id)===String(id)); if(hit) hit.status=st;
  renderAdmFeedback(); toast('Feedback updated to '+st);
 }catch(e){toast('Feedback update failed: '+(e.message||'Error'));}
};
$('btnAdmAddDoc').onclick=()=>{
 admEditDocId=null; $('admDocTitleHdr').textContent='Add PWD Document';
 $('admDocTitle').value=''; $('admDocCat').value='PWD Circulars';
 if($('admDocDept')) $('admDocDept').value='Haryana PWD (B&R)';
 if($('admDocRef')) $('admDocRef').value='';
 if($('admDocDate')) $('admDocDate').value='';
 $('admDocUrl').value=''; $('admDocDesc').value='';
 $('admDocModal').classList.add('open');
};
window.openAdmEditDoc=id=>{
 const d=admDocsCache.find(x=>String(x.id)===String(id)); if(!d)return;
 admEditDocId=d.id; $('admDocTitleHdr').textContent='Edit PWD Document';
 $('admDocTitle').value=d.title||d.name||'';
 $('admDocCat').value=d.category||'';
 if($('admDocDept')) $('admDocDept').value=d.department||'';
 if($('admDocRef')) $('admDocRef').value=d.reference_no||'';
 if($('admDocDate')) $('admDocDate').value=d.issue_date?String(d.issue_date).slice(0,10):'';
 $('admDocUrl').value=getDocRawUrl(d);
 $('admDocDesc').value=getDocSummary(d);
 $('admDocModal').classList.add('open');
};
$('btnAdmDocSave').onclick=async()=>{
 if(!sbClient)return;
 const title=$('admDocTitle').value.trim(), category=$('admDocCat').value.trim()||'PWD Circulars', doc_url=$('admDocUrl').value.trim(), summary=$('admDocDesc').value.trim();
 const department=$('admDocDept')?.value.trim()||'', reference_no=$('admDocRef')?.value.trim()||'', issue_date=$('admDocDate')?.value||null;
 if(!title||!/^https?:\/\//i.test(doc_url)){toast('Title and a valid https:// URL are required');return;}
 try{
  const payload={title,category,department,reference_no,issue_date,doc_url,summary};
  const {error}=admEditDocId?await sbClient.from('civilmate_documents').update(payload).eq('id',admEditDocId):await sbClient.from('civilmate_documents').insert([payload]);
  if(error) throw error;
  $('admDocModal').classList.remove('open'); toast('Document saved!'); loadAdminConsole();
 }catch(e){toast('Save failed: '+(e.message||'Check RLS'));}
};
window.deleteAdmDoc=async id=>{
 if(!sbClient||!confirm('Delete this document?'))return;
 try{const{error}=await sbClient.from('civilmate_documents').delete().eq('id',id);if(error)throw error;toast('Document deleted');loadAdminConsole();}
 catch(e){toast('Delete failed: '+(e.message||'Error'));}
};
function getAdmUserInfo(u){
 const rp=(u.rce_preferences&&typeof u.rce_preferences==='object')?u.rce_preferences:{};
 const dept=u.department||rp.dept||rp.department||u.organization||'';
 const phone=u.phone||u.phone_number||rp.phone||'';
 const desig=u.designation||rp.designation||'';
 const lastAct=rp._lastActive||u.updated_at||u.last_sign_in_at||u.created_at||'';
 const cutoff=Date.now()-7*86400000;
 const activeDevs=(Array.isArray(rp._devices)?rp._devices:[]).filter(d=>d&&new Date(d.lastSeen||0).getTime()>cutoff);
 return {dept,phone,desig,lastAct,devCount:activeDevs.length,rp};
}
function renderAdmUsersTable(){
 const q=($('admUserSearch')?.value||'').trim().toLowerCase(), flt=$('admUserFilter')?.value||'all';
 const rows=admUsersCache.filter(u=>{
  const st=String(u.status||'none').toLowerCase(), info=getAdmUserInfo(u);
  if(flt==='waitlisted'&&st!=='waitlisted')return false;
  if(flt==='approved'&&st!=='approved')return false;
  if(flt==='opted_out'&&st!=='opted_out'&&st!=='revoked')return false;
  if(flt==='blocked'&&st!=='blocked')return false;
  if(q && !(String(u.full_name||'')+' '+String(u.email||'')+' '+info.dept+' '+info.phone).toLowerCase().includes(q))return false;
  return true;
 });
 $('admUsersTableWrap').innerHTML=rows.length?`<table class="std"><thead><tr><th class="c" style="width:30px;"><input type="checkbox" onchange="document.querySelectorAll('.adm-u-ck').forEach(c=>c.checked=this.checked)"></th><th>Engineer</th><th>Dept / Phone</th><th>Projects (RCE • DE • Bills)</th><th>Last Active &amp; Usage</th><th>Level 1: Sheets Add-On</th><th>Level 2: All Access</th></tr></thead><tbody>${rows.map(u=>{
  const st=String(u.status||'none').toLowerCase(), isBlk=st==='blocked', info=getAdmUserInfo(u);
  const pill=st==='approved'?'pill-green':(st==='waitlisted'?'pill-amber':'pill-gray');
  const emKey=(u.email||'').toLowerCase();
  const ps=admProjStatsMap[u.id]||admProjStatsMap[emKey]||{total:0,rce:0,de:0,bill:0};
  const laStr=info.lastAct?new Date(info.lastAct).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
  const devBadge=info.devCount>=3?`<span class="pill" style="background:var(--danger-bg);color:var(--danger);font-size:10px;" title="3+ distinct devices active in last 7 days — possible shared account">⚠ Shared (${info.devCount} dev)</span>`:(info.devCount===2?`<span class="pill pill-amber" style="font-size:10px;">2 Devices</span>`:`<span class="pill pill-green" style="font-size:10px;">Single User</span>`);
  return `<tr style="${isBlk?'background:#fef2f2;':''}">
   <td class="c"><input type="checkbox" class="adm-u-ck" value="${esc(u.id)}" ${isBlk?'disabled':''}></td>
   <td><b>${esc(u.full_name||'—')}</b>${info.desig?` <span class="mu" style="font-size:11px;">(${esc(info.desig)})</span>`:''}<div class="mu" style="font-size:11px;">${esc(u.email)}</div></td>
   <td class="mu" style="font-size:11.5px;">${esc(info.dept||'—')}<br>${esc(info.phone||'—')}</td>
   <td style="white-space:nowrap;">
    <strong style="font-size:12.5px;color:#0f172a;">${ps.total} proj</strong>
    <div style="display:flex;gap:4px;margin-top:3px;">
     <span class="pill pill-blue" style="font-size:10px;padding:1px 6px;">RCE: ${ps.rce}</span>
     <span class="pill pill-green" style="font-size:10px;padding:1px 6px;">DE: ${ps.de}</span>
     <span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">Bill: ${ps.bill}</span>
    </div>
   </td>
   <td style="white-space:nowrap;"><div class="mu" style="font-size:11px;margin-bottom:3px;">${laStr}</div>${devBadge}</td>
   <td style="white-space:nowrap;"><span class="pill ${pill}">${esc(st)}</span> ${!isBlk?(st!=='approved'?`<button class="btn btn-soft btn-sm" onclick="setAdmAddonStatus('${esc(u.id)}','approved')">Approve</button>`:`<button class="btn btn-ghost btn-sm" onclick="setAdmAddonStatus('${esc(u.id)}','revoked')">Revoke</button>`):''}</td>
   <td style="white-space:nowrap;">${isBlk?`<button class="btn btn-soft btn-sm" onclick="setAdmAddonStatus('${esc(u.id)}','none')">Restore</button>`:`<button class="btn btn-danger btn-sm" onclick="openAdmBlockModal('${esc(u.id)}','${esc(u.email)}')">Block All</button>`}</td>
  </tr>`;
 }).join('')}</tbody></table>`:'<p class="mu">No matching users.</p>';
}
function renderAdmDocs(){
 const q=($('admDocSearch')?.value||'').trim().toLowerCase();
 const cats=[...new Set(admDocsCache.map(d=>d.category||'Circular').filter(Boolean))];
 if($('admDocCatChips')){
  $('admDocCatChips').innerHTML=[{k:'all',l:'All'},...cats.map(c=>({k:c,l:c}))].map(x=>`<button type="button" class="f-chip ${admDocCat===x.k?'on':''}" onclick="admDocCat='${esc(x.k).replace(/'/g,"\\'")}';renderAdmDocs();">${esc(x.l)}</button>`).join('');
 }
 const rows=admDocsCache.filter(d=>{
  if(admDocCat!=='all'&&(d.category||'Circular')!==admDocCat) return false;
  if(q&&!(String(d.title||d.name||'')+' '+String(d.category||'')+' '+String(d.department||'')+' '+String(d.reference_no||'')).toLowerCase().includes(q)) return false;
  return true;
 });
 $('admDocsTableWrap').innerHTML=rows.length?`<table class="std"><thead><tr><th>Document Title &amp; Ref</th><th style="width:155px;">Category</th><th style="width:105px;">Date</th><th class="r" style="width:185px;">Actions</th></tr></thead><tbody>${rows.map(d=>{
  const u=getDocRawUrl(d), dt=d.issue_date||d.created_at||'';
  return `<tr>
  <td><b>${esc(d.title||d.name)}</b>${(d.department||d.reference_no)?`<div class="mu" style="font-size:11px;">${[d.department,d.reference_no].filter(Boolean).map(esc).join(' • ')}</div>`:''}</td>
  <td><span class="pill pill-blue" style="white-space:nowrap;">${esc(d.category||'Circular')}</span></td>
  <td class="mu" style="font-size:11.5px;">${dt?fmtDMY(String(dt).slice(0,10)):'—'}</td>
  <td class="r" style="white-space:nowrap;">${/^https?:\/\//i.test(u)?`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm" style="text-decoration:none;">Open</a>`:`<button type="button" class="btn btn-ghost btn-sm" onclick="openPwdDoc('${esc(d.id)}',this)">Open</button>`} <button class="btn btn-soft btn-sm" onclick="openAdmEditDoc('${esc(d.id)}')">Edit</button> <button class="btn btn-danger btn-sm" onclick="deleteAdmDoc('${esc(d.id)}')">×</button></td>
 </tr>`;
 }).join('')}</tbody></table>`:'<p class="mu">No matching documents.</p>';
}
function renderAdmFeedback(){
 const rows=admFbsCache.filter(f=>admFbFilter==='all'||String(f.status||'new')===admFbFilter);
 if($('admFbCountLbl')) $('admFbCountLbl').textContent=`Showing ${rows.length} of ${admFbsCache.length} request(s)`;
 const stPill=s=>s==='resolved'||s==='closed'?'pill-green':(s==='in_progress'?'pill-blue':'pill-amber');
 $('admFbTableWrap').innerHTML=rows.length?rows.map(f=>`<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;background:#fff;display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;">
  <div style="flex:1;min-width:240px;">
   <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:5px;">
    <span class="pill pill-blue" style="font-size:10.5px;text-transform:uppercase;">${esc(f.feedback_type||'general')}</span>
    <span class="pill ${stPill(f.status||'new')}" style="font-size:10.5px;text-transform:capitalize;">${esc(String(f.status||'new').replace('_',' '))}</span>
    <strong style="font-size:12px;color:#334155;">${esc(f.user_email||'Unknown')}</strong>
    <span class="mu" style="font-size:11px;">• ${f.created_at?fmtDMY(f.created_at.slice(0,10)):'—'}</span>
   </div>
   <div style="font-size:13px;color:#0f172a;line-height:1.45;">${esc(f.description)}</div>
   ${f.steps_to_reproduce?`<div class="mu" style="font-size:11.5px;margin-top:4px;">Steps: ${esc(f.steps_to_reproduce)}</div>`:''}
  </div>
  <div style="width:136px;flex-shrink:0;">
   <select data-native="1" onchange="updateAdmFeedbackStatus('${esc(f.id)}',this.value)" style="padding:5px 8px;font-size:12px;border-radius:8px;">${['new','in_progress','resolved','closed'].map(s=>`<option value="${s}" ${(f.status||'new')===s?'selected':''}>${s.replace('_',' ')}</option>`).join('')}</select>
  </div>
 </div>`).join(''):'<p class="mu">No matching feedback requests.</p>';
}
window.loadAdminConsole=async()=>{
 if(!sbClient||!sbSession?.user||!ADMIN_EMAILS.includes(sbSession.user.email.toLowerCase()))return;
 try{
  const [{data:users,error:uErr},{data:docs},{data:fbs},{data:projs}]=await Promise.all([
   sbClient.from('user_profiles').select('*').order('created_at',{ascending:false}).limit(300),
   sbClient.from('civilmate_documents').select('*').order('created_at',{ascending:false}).limit(100),
   sbClient.from('beta_feedback').select('*').order('created_at',{ascending:false}).limit(100),
   sbClient.from('user_projects').select('id,user_id,user_email,data').limit(500)
  ]);
  if(uErr) toast('Users load error: '+uErr.message);
  admUsersCache=users||[]; admDocsCache=docs||[]; admFbsCache=fbs||[];
  admProjStatsMap={};
  const tallyProj=(key,p)=>{
   if(!key||!p)return;
   if(!admProjStatsMap[key]) admProjStatsMap[key]={total:0,rce:0,de:0,bill:0};
   admProjStatsMap[key].total++;
   if(p.rce?.items?.length) admProjStatsMap[key].rce++;
   if(p.estimate?.components?.some(mc=>(mc.subs||[]).some(sc=>(sc.items||[]).length))) admProjStatsMap[key].de++;
   if(p.bill?.items?.length||(Array.isArray(p.bills)&&p.bills.some(b=>b?.items?.length))) admProjStatsMap[key].bill++;
  };
  (projs||[]).forEach(r=>{
   const d=r.data||{};
   if(r.user_id) tallyProj(r.user_id,d);
   else if(r.user_email) tallyProj(r.user_email.toLowerCase(),d);
  });
  // Fallback: also count cloudProjects stored in rce_preferences if user has 0 rows in user_projects
  admUsersCache.forEach(u=>{
   if(!admProjStatsMap[u.id] && Array.isArray(u.rce_preferences?.cloudProjects)){
    u.rce_preferences.cloudProjects.forEach(p=>tallyProj(u.id,p));
   }
  });
  const app=admUsersCache.filter(u=>u.status==='approved').length, wl=admUsersCache.filter(u=>u.status==='waitlisted').length, blk=admUsersCache.filter(u=>u.status==='blocked').length;
  const sharedCnt=admUsersCache.filter(u=>getAdmUserInfo(u).devCount>=3).length;
  const card=(l,v,c,ic)=>`<div class="card" style="margin:0;padding:12px 14px;border-left:4px solid ${c};display:flex;align-items:center;justify-content:space-between;"><div><div class="mu" style="font-size:11px;font-weight:600;text-transform:uppercase;">${l}</div><div style="font-size:22px;font-weight:700;color:${c};margin-top:2px;">${v}</div></div><span class="material-icons" style="font-size:26px;color:${c};opacity:0.25;">${ic}</span></div>`;
  $('admStatsGrid').innerHTML=card('Total Users',admUsersCache.length,'var(--primary)','group')+card('Add-On Approved',app,'var(--success)','verified_user')+card('Waitlisted',wl,'var(--warning)','hourglass_top')+card('Shared Alerts',sharedCnt,'var(--danger)','devices');
  renderAdmUsersTable();
  renderAdmDocs();
  renderAdmFeedback();
  if(typeof loadAdmMarketplace==='function') loadAdmMarketplace();
  const activeTab=$('admTabBar')?.querySelector('button.on')?.dataset?.atab;
  if(activeTab==='aor'&&typeof loadAdmAorStudio==='function') loadAdmAorStudio(false);
 }catch(e){toast('Admin Console load failed: '+(e.message||'Error'));}
};

function renderAll(){saveProjectsLocal();renderProjects();renderRce();renderEstimate();renderBill();renderProfile();syncTopProfileUI();upgradeAllSelects();}
setAuthGateView('loading');
switchView(ACTIVE_VIEW);
initCloud();
