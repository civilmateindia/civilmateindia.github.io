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
 const rejectPrev=/^(?:no|nos|sr|is|table|clause|cl|grade|floor|mix|type|class|part|sec|rs|fig|para|vol|page|code|size|dia|sl|art|ref|thick|width|depth|height|length)$/i;
 const rejectNext=/^(?:sq\.?\s*mm|sqmm|mm|cm|kg|amp|volt|watt|mtr|metre|meter|cum|sqm|litre|ltr|kva|kw|hp)\b/i;
 const cands=[];
 const re=/(?:^|[\s:.)])(\d{1,2}(?:\.\d{1,2}){0,2})\.\s+(?=[A-Z0-9])/g;
 let m;
 while((m=re.exec(d))!==null){
  const num=m[1];
  const segs=num.split('.');
  if(segs.some(s=>s==='0'||+s<=0)) continue;
  const numIdx=m.index+m[0].indexOf(num);
  const prevChar=numIdx>0?d[numIdx-1]:'';
  if(prevChar&&/[-/.:\d]/.test(prevChar)) continue;
  const before=d.slice(Math.max(0,numIdx-24),numIdx).trim();
  const prevWord=(before.match(/([A-Za-z]+)$/)||[])[1]||'';
  if(prevWord&&rejectPrev.test(prevWord)) continue;
  const after=d.slice(numIdx+num.length+1).trim();
  if(after&&rejectNext.test(after)) continue;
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
   const tryCodes=[];
   if(cands.length>=2){
    const flatSegs=cands.filter(c=>!c.includes('.'));
    if(flatSegs.length>=2) tryCodes.push(pref+flatSegs.join('.'));
   }
   for(let ci=cands.length-1;ci>=0;ci--) tryCodes.push(pref+cands[ci]);
   let best=null, bestScore=-1;
   for(const tryCode of tryCodes){
    const hits=subMatches.filter(x=>String(x.item_no||x.code||'').trim()===tryCode);
    hits.forEach(h=>{const sc=scoreEntry(h);if(sc>bestScore){bestScore=sc;best=String(h.item_no||h.code||'').trim();}});
   }
   if(best) return best;
  } else {
   const exact=hsrArr.find(x=>String(x.item_no||x.code||'').trim()===base);
   if(exact) return base;
  }
 }
 const multiCands=cands.filter(c=>c.includes('.'));
 if(multiCands.length) return base+'.'+multiCands[multiCands.length-1];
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
 if(!window.pdfjsLib) throw new Error('PDF reader could not load. Check your internet connection.');
 const loadingTask=window.pdfjsLib.getDocument({data:arrayBuffer});
 const pdf=await loadingTask.promise, numPages=pdf.numPages;
 const p1=await pdf.getPage(1), p1Text=(await p1.getTextContent()).items.map(i=>i.str).join(' ').replace(/\s+/g,' ');
 p1.cleanup();
 let docType='Detailed BoQ from HEWP Live Tenders';
 if(/GST\s+Reimbursement\s+Bill/i.test(p1Text)) docType='GST Reimbursement Bill';
 else if(/Approved\s+Variation\s+Number|Proposed\s+Variation\s+as\s+per\s+Site/i.test(p1Text)) docType='Approved Variation';
 else if(/\b(?:\d+\s+Running\s+Bill|Final\s+Bill)\b/i.test(p1Text) && /Division Name and Bill Number|Agency Name-HEWP ID|Since Previous|payab/i.test(p1Text)) docType='Running / Final Bill';
 else if(/DNIT\s+details|Abstract\s+Cost\s+of\s+DNIT|Rate\s+with\s+Premium\s+Amount/i.test(p1Text)) docType='DNIT Details';
 else if(/Detailed\s+Estimate/i.test(p1Text)) docType='Detailed Estimate';
 let res;
 if(docType==='GST Reimbursement Bill') res=await parseHewpGstBill(pdf,numPages,progressCb,docType);
 else if(docType==='Approved Variation') res=await parseHewpVariationPdf(pdf,numPages,progressCb,docType);
 else if(docType==='Running / Final Bill') res=await parseHewpRunningBill(pdf,numPages,progressCb,docType);
 else if(docType==='DNIT Details') res=await parseHewpDnit(pdf,numPages,progressCb,docType);
 else if(docType==='Detailed Estimate') res=await parseHewpDetailedEstimate(pdf,numPages,progressCb,docType);
 else res=await parseHewpDetailedBoQ(pdf,numPages,progressCb,docType);
 await loadingTask.destroy();
 return {documentType:docType, workName:res.workName||'', meta:res.meta||{}, items:res.items||[], billSummary:res.billSummary||null, varSummary:res.varSummary||null, estSummary:res.estSummary||null, dnitSummary:res.dnitSummary||null, gstSummary:res.gstSummary||null};
}
async function parseHewpGstBill(pdf,numPages,progressCb,docType){
 if(progressCb) progressCb(1,numPages,docType);
 const page=await pdf.getPage(1), {rows}=await extractPdfPageRows(page,4.5);
 page.cleanup();
 let workName='', collectingWork=false;
 const meta={}, gstSummary={billRef:'',billAmt:0,passedGstAmt:0,gstPct:18};
 for(const rowItems of rows){
  const s=rowItems.map(i=>i.text.trim()).join(' ').trim();
  if(!s) continue;
  const dv=s.match(/^Division Name\s+(.*)/i); if(dv){meta.division=dv[1].replace(/\s*\[[^\]]*\]\s*/g,' ').trim();continue;}
  const br=s.match(/^Bill Reference Number\s+(.*)/i); if(br){gstSummary.billRef=br[1].trim();meta.billRef=gstSummary.billRef;continue;}
  const ag=s.match(/^Agency Name-HEWP ID\s+(.*)/i); if(ag){meta.agency=ag[1].trim();continue;}
  const td=s.match(/^Tender Number and Name\s+(\S+)/i); if(td){meta.tenderId=td[1].replace(/[-–—]+$/,'').trim();continue;}
  const wn=s.match(/^Work Name\s+(.*)/i); if(wn){workName=wn[1].trim();collectingWork=true;continue;}
  if(collectingWork){
   if(/^(?:Allotment Number|Agreement|GST Bill|GST Number|Sr\.)/i.test(s)) collectingWork=false;
   else{workName=(workName+' '+s).trim();continue;}
  }
  const tot=s.match(/^Total\s+([\d,]+(?:\.\d+)?)/i); if(tot){gstSummary.billAmt=pdfNumParse(tot[1])||0;continue;}
  const ps=s.match(/Passed Amount\s*(?:\(\s*([\d.]+)\s*%\s*GST[^)]*\))?\s*:\s*([\d,]+(?:\.\d+)?)/i);
  if(ps){if(ps[1])gstSummary.gstPct=parseFloat(ps[1])||18;gstSummary.passedGstAmt=pdfNumParse(ps[2])||0;}
 }
 workName=workName.replace(/\s*\[[^\]]*\]\s*$/,'').replace(/\s+/g,' ').trim();
 return {workName,meta,items:[],gstSummary};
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
function reconcilePdfChildDims(ch, itemUnit){
 const pdfQ=pdfNumParse(ch.totalQty);
 if(isNaN(pdfQ)) return;
 const noV=ch.no!==''&&ch.no!=null?pdfNumParse(ch.no):1;
 const nv=isNaN(noV)?1:noV;
 const keys=['length','breadth','depth'];
 const orig=keys.map(k=>{
  const v=ch[k]!==''&&ch[k]!=null?pdfNumParse(ch[k]):NaN;
  return isNaN(v)?null:v;
 });
 const activeIdxs=orig.map((v,i)=>v!==null?i:-1).filter(i=>i>=0);
 if(!activeIdxs.length) return;
 const dirV=ch.qty!==''&&ch.qty!=null?pdfNumParse(ch.qty):NaN;
 const dv=isNaN(dirV)?1:dirV;
 const div=(typeof getItemUnitDivisor==='function'?getItemUnitDivisor(itemUnit):1)||1;
 const calc=vals=>{
  let q=nv*dv;
  vals.forEach(v=>{if(v!==null)q*=v;});
  if(div>1) q/=div;
  if(ch.deduct&&q>0) q=-q;
  return q;
 };
 const curErr=Math.abs(calc(orig)-pdfQ);
 if(curErr<=0.001) return;
 const FT_M=0.3048;
 const candsByIdx=activeIdxs.map(i=>{
  const d=orig[i];
  const opts=[d];
  const addOpt=v=>{
   if(!Number.isFinite(v)||v<=0||Math.abs(v-d)>0.0006) return;
   if(!opts.some(x=>Math.abs(x-v)<1e-6)) opts.push(v);
  };
  addOpt(Math.round((d/FT_M)*100)/100*FT_M);
  addOpt(Math.round((d/FT_M)*24)/24*FT_M);
  return opts;
 });
 let bestVals=orig.slice(), bestErr=curErr;
 const cur=orig.slice();
 const dfs=depth=>{
  if(depth===activeIdxs.length){
   const err=Math.abs(calc(cur)-pdfQ);
   if(err<bestErr-1e-6){bestErr=err;bestVals=cur.slice();}
   return;
  }
  const idx=activeIdxs[depth];
  for(const cand of candsByIdx[depth]){
   cur[idx]=cand;
   dfs(depth+1);
  }
 };
 dfs(0);
 if(bestErr<curErr && bestErr<=0.002){
  activeIdxs.forEach(i=>{
   if(Math.abs(bestVals[i]-orig[i])>1e-6) ch[keys[i]]=bestVals[i].toFixed(4);
  });
 }
}
async function parseHewpDetailedEstimate(pdf,numPages,progressCb,docType){
 let workName='', page1WorkName='', comp='', subComp='', curParent=null, inAbstract=false, inItemsTable=false, inChildBlock=false, pendingChildDesc='';
 let collectCircle=false, collectCompMode=null, inPageWorkHdr=false, absSection='';
 const meta={}, estSummary={hsrAmt:0,nsAmt:0,permAmt:0,chargesAmt:0,grandTotal:0,chargesPct:0};
 const out=[];
 let calPb=null, calCb=null;
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows,pts}=await extractPdfPageRows(page,4.5);
  if(!pts.length){page.cleanup();continue;}
  const maxX=pts.reduce((m,i)=>Math.max(m,i.x),0);
  let pB=calPb||(maxX>650?[0,55,95,435,515,585,660,740,Infinity]:[0,45,75,320,375,425,480,535,Infinity]);
  let cB=calCb||(maxX>650?[0,435,515,585,660,735,Infinity]:[0,320,375,425,475,525,Infinity]);
  let collectWorkLines=false;
  inPageWorkHdr=false;
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||rowStr==='Detailed Estimate') continue;
   if(/Disclaimer|by each user at each level|Dealing officials will be responsible|Haryana Engineering Works Portal|Harvana Engineering Works Portal/i.test(rowStr)) continue;
   if(/^\d{1,2}[\/-]\d{2}[\/-]\d{4}/.test(rowStr)||/Page \d+ of \d+/i.test(rowStr)) continue;
   if(/Development and Panchayat,\s*Haryana/i.test(rowStr)){
    if(!meta.dept) meta.dept=rowStr.replace(/,\s*/g,', ').trim();
    continue;
   }
   if(pg===1 && !inItemsTable && !meta.dept && ri<=2 && !/Office Name|Division|Circle|Name of Work/i.test(rowStr)){
    meta.dept=rowStr.replace(/,\s*/g,', ').trim();
    continue;
   }
   if(/Final Work Cost Abstract/i.test(rowStr)){inAbstract=true;absSection='final';collectCompMode=null;inPageWorkHdr=false;continue;}
   if(/Detailed Estimate Abstract Cost/i.test(rowStr)){inAbstract=true;absSection='detailed';collectCompMode=null;inPageWorkHdr=false;continue;}
   if(/Package-Wise Abstract Cost/i.test(rowStr)){inAbstract=true;absSection='pkg';collectCompMode=null;inPageWorkHdr=false;continue;}
   if(inAbstract){
    const nums=rowItems.map(pt=>pdfNumParse(pt.text)).filter(v=>!isNaN(v));
    if(absSection==='final' && /^Grand Total\b/i.test(rowStr) && nums.length>=3){
     if(!estSummary.hsrAmt&&!estSummary.nsAmt) estSummary.hsrAmt=nums[nums.length-3];
     if(!estSummary.chargesAmt) estSummary.chargesAmt=nums[nums.length-2];
     if(!estSummary.grandTotal) estSummary.grandTotal=nums[nums.length-1];
    } else if(absSection==='detailed' && /^1\.?\s+/.test(rowStr) && nums.length>=5){
     const rowNums=nums.slice(-5);
     estSummary.hsrAmt=rowNums[0];
     estSummary.nsAmt=rowNums[1];
     estSummary.permAmt=rowNums[2];
     estSummary.chargesAmt=rowNums[3];
     estSummary.grandTotal=rowNums[4];
    }
    continue;
   }
   if(pg===1 && !inItemsTable){
    const nm=rowStr.match(/^Name of Work\s*(?:-\s*\{Code\})?\s*:\s*(.*)/i);
    if(nm){collectCircle=false;page1WorkName=nm[1].trim();workName=page1WorkName;collectWorkLines=true;continue;}
    if(collectWorkLines){
     if(/^(?:Estimate Cost|Technical Approval|Revised|Days in which|Location|Assembly|District|Work Category|Division|Circle|Item Type|Office Name)/i.test(rowStr)){collectWorkLines=false;}
     else{page1WorkName=(page1WorkName+' '+rowStr).trim();workName=page1WorkName;continue;}
    }
    const dv=rowStr.match(/^Division\s*:\s*(.*)/i);
    if(dv){collectCircle=false;meta.division=dv[1].replace(/\s*\[[^\]]*\]\s*/g,' ').trim();continue;}
    const cr=rowStr.match(/^Circle\s*:\s*(.*)/i);
    if(cr){meta.circle=cr[1].trim();collectCircle=true;continue;}
    if(collectCircle){
     if(/^(?:Name of Work|Estimate Cost|Technical Approval|Revised|Days in which|Location|Assembly|District|Work Category|Division|Item Type|Office Name|\[)/i.test(rowStr)){
      collectCircle=false;
      if(/^\[[^\]]+\]$/.test(rowStr)) continue;
     } else {
      meta.circle=(meta.circle+' '+rowStr).replace(/\s*\[[^\]]*\]\s*/g,' ').replace(/\s+/g,' ').trim();
      continue;
     }
    }
    const lc=rowStr.match(/^Location of Estimate\s*:?\s*(.*)/i); if(lc){meta.loc=lc[1].trim();continue;}
    const ds=rowStr.match(/^District\s*:\s*(.*)/i); if(ds){meta.district=ds[1].trim();continue;}
   }
   if(pg>1 && !inItemsTable){
    // Wait until page header finishes
   }
   const wm=rowStr.match(/^(?:WORK NAME|Work Name)\s*:\s*(.*)/i);
   if(wm){
    if(!page1WorkName) workName=wm[1].trim();
    inPageWorkHdr=true; collectCompMode=null; continue;
   }
   if(inPageWorkHdr){
    if(rowStr==='ITEMS'||/Category\/Description/i.test(rowStr)||/^(?:Main-Component|Main Component|Component Name|Sub-Component|Sub Component)\b/i.test(rowStr)){
     inPageWorkHdr=false;
    } else {
     if(!page1WorkName) workName=(workName+' '+rowStr).trim();
     continue;
    }
   }
   const cm=rowStr.match(/^(?:Main-Component|Main Component|Component Name)\s*[:\-]+\s*(.*)/i);
   if(cm){inItemsTable=true;inChildBlock=false;pendingChildDesc='';comp=cm[1].trim();collectCompMode='main';continue;}
   const sm=rowStr.match(/^(?:Sub-Component|Sub Component)\s*[:-]+\s*(.*)/i);
   if(sm){inItemsTable=true;inChildBlock=false;pendingChildDesc='';subComp=sm[1].trim();collectCompMode='sub';continue;}
   if(/Category\/Description/i.test(rowStr) && /Unit/i.test(rowStr)){
    inItemsTable=true; collectCompMode=null;
    const nextRow=rows[ri+1]||[];
    pB=calibrateHeaderBounds([rowItems,nextRow],[/^Sr\.?/i,/^Type$/i,/Category\/Description/i,/^Unit$/i,/^Quantity$/i,/^Unit/i,/^Total$/i],pB,[0,12,-24,14,14,14,12]);
    calPb=pB;
    continue;
   }
   if(/Description/i.test(rowStr) && /No\.\/Qty/i.test(rowStr) && /Total Qty/i.test(rowStr)){
    inItemsTable=true; inChildBlock=true; pendingChildDesc=''; collectCompMode=null;
    cB=calibrateHeaderBounds([rowItems],[/Description/i,/No\.\/Qty/i,/Length/i,/Breadth/i,/Depth/i,/Total/i],cB,[0,26,15,15,15,15]);
    calCb=cB;
    continue;
   }
   if(rowStr==='ITEMS'){inItemsTable=true;collectCompMode=null;continue;}
   if(pg===1 && !inItemsTable) continue;
   if(/^(?:No\.|Amount|\(Rs\.?\))(?:\s+(?:No\.|Amount|\(Rs\.?\)))*$/i.test(rowStr)||/^(?:Sub-Component Total Amount|Component Total Amount|Grand Total)\b/i.test(rowStr)||/Total Amount\s*\(Rs\.?\)/i.test(rowStr)){collectCompMode=null;continue;}
   const f0=rowItems[0], t0=f0.text.trim();
   const srM=t0.match(/^(\d+)$/), mM=t0.match(/^(\d+)\s+(HSR|NS)$/), rsM=rowStr.match(/^(\d+)\s+(HSR|NS)\b/);
   const srColMax=Math.max(44,(pB[1]||45)-2);
   const hasTypeTok=/^(?:\d+)\s+(?:HSR|NS)\b/i.test(rowStr)||rowItems.some(it=>it.x>=srColMax-2&&it.x<(pB[2]||95)+12&&/^(?:HSR|NS)$/i.test(it.text.trim()));
   if((srM||mM||rsM)&&f0.x<srColMax&&hasTypeTok){
    collectCompMode=null;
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
    curParent={documentType:docType,workName:page1WorkName||workName,component:comp||page1WorkName||workName||'Imported Estimate',subComponent:subComp||comp||page1WorkName||workName||'General',srNo:+srNo,type,itemNo,rateType,description:desc,unit:unit||'Unit',unitSys:'metric',quantity:qty,rate:rNum,qty:qNum,amount:amt,isNs:type==='NS',rateLocked:true,rateSource:type==='NS'?'Finalised (Estimate NS)':'Finalised (Estimate PDF)',children:[]};
    out.push(curParent);
   } else if(collectCompMode==='main'){
    comp=(comp+' '+rowStr).trim();
   } else if(collectCompMode==='sub'){
    subComp=(subComp+' '+rowStr).trim();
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
 if(meta.circle) meta.circle=meta.circle.replace(/\s*\[[^\]]*\]\s*/g,' ').replace(/\s*,\s*/g,', ').replace(/\s+/g,' ').trim();
 const cleanWork=(page1WorkName||workName).replace(/\s*\[[A-Z0-9\/-]+\]\s*$/i,'').replace(/\s+/g,' ').trim();
 out.forEach(it=>{
  if(it.type==='HSR'){
   if(!it.itemNo){const im=it.description.match(/^(?:HSR Item\s*)?([A-Za-z0-9\._]+)\s*[-–—:]/i);if(im)it.itemNo=cleanHewpCode(im[1]);}
   const rm=it.description.match(/HSR\s*Rate\s*\(\s*Rs\.?\s*\)\s*[\d\.,]+\s+([\s\S]*)/i);
   if(rm) it.rateType=rm[1].trim().replace(/\s+/g,' ');
   it.description=it.description.replace(/^(?:HSR Item\s*)?[A-Za-z0-9\._]+\s*[-–—:]\s*/i,'').replace(/\s*HSR\s*Rate\s*\(\s*Rs\.?\s*\)\s*[\d\.,]+\s+[\s\S]*$/i,'');
  }
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  it.code=it.itemNo||'NS'; it.desc=it.description;
  it.unitSys='metric';
  it.workName=cleanWork||it.workName;
  (it.children||[]).forEach(ch=>reconcilePdfChildDims(ch,it.unit));
 });
 const itemsBase=(+estSummary.hsrAmt||0)+(+estSummary.nsAmt||0);
 estSummary.chargesPct=itemsBase>0?Math.round(((+estSummary.chargesAmt||0)/itemsBase)*10000)/100:0;
 const hasSummary=estSummary.grandTotal>0||estSummary.hsrAmt>0||estSummary.nsAmt>0;
 return {workName:cleanWork,meta,items:out,estSummary:hasSummary?estSummary:null};
}
async function parseHewpDnit(pdf,numPages,progressCb,docType){
 let workName='', comp='', subComp='', section='NONE', curItem=null, collectEstName=false, inAbstract=false, collectDiv=false;
 const meta={}, dnitSummary={hsrAmt:0,nsAmt:0,grandTotal:0}, out=[];
 let hsrBounds=[0,40,76,155,225,268,315,360,415,465,525,Infinity];
 let nsBounds=[0,42,108,355,410,465,525,Infinity];
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows}=await extractPdfPageRows(page,4.5);
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||/^DNIT\s+details(?:\s+Report)?$/i.test(rowStr)) continue;
   if(/Disclaimer|Page \d+ of \d+/i.test(rowStr)||/^\d{1,2}[\/-]\d{2}[\/-]\d{4}$/.test(rowStr)) continue;
   if(pg===1 && section==='NONE' && !inAbstract){
    if(!meta.dept && /(?:Department|Panchayat|PWD|Board|Corporation|Nigam|Authority),?\s*Haryana/i.test(rowStr)){
     meta.dept=rowStr.replace(/,\s*/g,', ').trim(); collectDiv=true; continue;
    }
    const dcM=rowStr.match(/DNIT\s*Cost\s*\(\s*Rs\.?\s*\)\s*[:-]+\s*([\d,]+(?:\.\d+)?)/i);
    if(dcM){collectDiv=false;if(!dnitSummary.grandTotal)dnitSummary.grandTotal=pdfNumParse(dcM[1])||0;continue;}
    const et=rowStr.match(/^E-Tender ID\s*:?\s*(\S+)/i);
    if(et){collectDiv=false;meta.tenderId=et[1].trim();continue;}
    const nm=rowStr.match(/^(?:Name of Estimate|Name of DNIT|Name of Work|Work Name)\s*:?\s*(.*)/i);
    if(nm){collectDiv=false;if(!workName)workName=nm[1].trim();collectEstName=true;continue;}
    if(/Abstract\s+Cost\s+of\s+DNIT/i.test(rowStr)){collectEstName=false;collectDiv=false;inAbstract=true;continue;}
    if(collectEstName){
     if(/^(?:HSR ITEMS|NS ITEMS|Sr\.\s*No\.|E-Tender ID)/i.test(rowStr)) collectEstName=false;
     else{workName=(workName+' '+rowStr).replace(/\s+/g,' ').trim();continue;}
    }
    if(collectDiv && !/^(?:HSR ITEMS|NS ITEMS|Sr\.)/i.test(rowStr)){
     meta.division=((meta.division?meta.division+' ':'')+rowStr).replace(/\s*\[[^\]]*\]\s*/g,' ').replace(/\s+/g,' ').trim();
     continue;
    }
   }
   if(inAbstract){
    if(rowStr==='HSR ITEMS'){inAbstract=false;section='HSR';continue;}
    const amtTok=pdfNumParse(rowItems[rowItems.length-1]?.text);
    if(!isNaN(amtTok)){
     if(/HSR\s+Items/i.test(rowStr)) dnitSummary.hsrAmt+=amtTok;
     else if(/NS\s+Items/i.test(rowStr)) dnitSummary.nsAmt+=amtTok;
     else if(/^Total\b/i.test(rowStr)) dnitSummary.grandTotal=amtTok;
    }
    continue;
   }
   const et=rowStr.match(/^E-Tender ID\s*:?\s*(\S+)/i); if(et){meta.tenderId=et[1].trim();continue;}
   if(rowStr==='HSR ITEMS'){collectEstName=false;collectDiv=false;section='HSR';continue;}
   if(rowStr==='NS ITEMS'){if(curItem){out.push(curItem);curItem=null;}section='NS';continue;}
   if(/Rate with Premium/i.test(rowStr)&&(/HSR Item/i.test(rowStr)||/Rate Type/i.test(rowStr)||/Sr\.?/i.test(rowStr))){
    section='HSR';
    const hdrRows=rows.slice(ri,Math.min(rows.length,ri+4));
    hsrBounds=calibrateHeaderBounds(hdrRows,[/^Sr\.?$/i,/HSR\s*Item/i,/HSR\s*Description/i,/^Rate\s*Type$/i,/^Quantity$/i,/^Unit$/i,/^HSR\s*Rate$/i,/Applic/i,/Premium/i,/with/i,/Net/i],hsrBounds,[0,12,10,12,12,14,12,12,12,12,12]);
    continue;
   }
   if(/Category\/Description/i.test(rowStr)&&/Rate\s*\(Rs\.?\)/i.test(rowStr)&&section==='NS'){
    nsBounds=calibrateHeaderBounds([rowItems],[/^Sr\.?$/i,/^Type$/i,/Category\/Description/i,/^Unit$/i,/^Quantity$/i,/^Rate/i,/^Amount$/i],nsBounds,[0,6,10,12,12,12,12]);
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
     const nsType=(cols[1]||'NS').replace(/^\d+\s+/,'').trim()||'NS', desc=[cols[2],cols[3],cols[4],cols[5],cols[6]].filter(Boolean).join(' ').trim();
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
 workName=workName.replace(/\s+/g,' ').trim();
 out.forEach(it=>{
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  if(!it.isNs){
   it.itemNo=resolveDnitSubCode(it.itemNo,it.description);
   it.rateType=(it.rateType||'Through Rate').replace(/\s+/g,' ').trim();
  } else {
   it.rateType='NS Rate';
   if(it.nsCategory) it.nsCategory=it.nsCategory.replace(/^\d+\s+/,'').trim()||'NS';
  }
  // Recover exact 3-decimal estimate qty when HEWP prints qty rounded to 2 decimals
  if(it.rate>0 && Number.isFinite(it.amount)){
   const printedQ=+it.qty||0, curErr=Math.abs(printedQ*it.rate-it.amount);
   if(curErr>0.05){
    const impliedQ=Math.round((it.amount/it.rate)*1000)/1000;
    const impErr=Math.abs(impliedQ*it.rate-it.amount);
    if(Math.abs(impliedQ-printedQ)<=0.0055 && impErr<=0.05 && impErr<curErr) it.qty=impliedQ;
   }
  }
  it.code=it.itemNo||'NS'; it.desc=it.description; it.workName=workName;
 });
 const hasDnitSum=dnitSummary.grandTotal>0||dnitSummary.hsrAmt!==0||dnitSummary.nsAmt!==0;
 if(hasDnitSum && !dnitSummary.grandTotal) dnitSummary.grandTotal=Math.round((dnitSummary.hsrAmt+dnitSummary.nsAmt)*100)/100;
 return {workName,meta,items:out,dnitSummary:hasDnitSum?dnitSummary:null};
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
 let inItemTable=false, inSummary=false, collectingWork=false, collectingDiv=false, collectingComp=null;
 const meta={billType:'running',billTitle:'R.A. Bill'}, out=[];
 const billSummary={tenderPct:0,sdPct:5,itPct:1,lcPct:1,tdsGstPct:2,coopPct:0,prevSd:0,prevIt:0,prevLc:0,prevTds:0,prevCoop:0,escAmt:0,prevSecAdv:0,newSecAdv:0,alreadyPaid:0,secAdvRec:0,recAmt:0,ldAmt:0,grossAmt:0,totAmt:0,totalGrossAmt:0,taxDed:0,netPayable:0};
 const getPrevTaxNum=rItems=>{const tok=rItems.find(pt=>pt.x>=220&&pt.x<345&&!isNaN(pdfNumParse(pt.text)));return tok?pdfNumParse(tok.text):0;};
 const hasTaxVals=(rItems,pm)=>!!(pm||rItems.some(pt=>pt.x>=220&&!isNaN(pdfNumParse(pt.text))));
 let rbBounds=[0,44,217,255,312,363,417,472,506,Infinity];
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), {rows}=await extractPdfPageRows(page,4.5);
  for(let ri=0;ri<rows.length;ri++){
   const rowItems=rows[ri];
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||/^All amount in Rs\.?$/i.test(rowStr)) continue;
   if(/^\d+\s+\d{1,2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}/.test(rowStr)||/^\d{1,2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}/.test(rowStr)||/^\d+$/.test(rowStr)) continue;
   const btM=rowStr.match(/^(\d+\s+(?:and|&)\s+Final\s+Bill|\d+\s+Running\s+Bill|Final\s+Bill)\b/i);
   if(btM){
    const rawT=btM[1].trim();
    if(/^\d+\s+(?:and|&)\s+Final/i.test(rawT)){const n=parseInt(rawT,10);meta.billType='final';meta.billTitle=`${ordSuffix(n)} & Final Bill`;}
    else if(/final/i.test(rawT)){meta.billType='final';meta.billTitle='Final Bill';}
    else{const n=parseInt(rawT,10);meta.billType='running';meta.billTitle=`${ordSuffix(n)} R.A. Bill`;}
    continue;
   }
   if(pg===1 && !inItemTable){
    const wnM=rowStr.match(/^Work Name-\[Cost\(Rs\)\]\s*(.*)/i);
    if(wnM){collectingDiv=false;workName=wnM[1].trim();collectingWork=true;continue;}
    if(collectingWork){
     if(/^(?:Allotment Number|Agreement Start Date|Approved by|Item\b)/i.test(rowStr)) collectingWork=false;
     else{workName=(workName+' '+rowStr).trim();continue;}
    }
    const dvM=rowStr.match(/^Division Name and Bill Number\s+(.*)/i);
    if(dvM){meta.division=dvM[1].replace(/\s*\[[^\]]*\]\s*/g,' ').replace(/\s*-\s*(?:\d+(?:\s+(?:and|&)\s+Final\s+Bill)?)?\s*$/i,'').trim();collectingDiv=true;continue;}
    if(collectingDiv){
     if(/^(?:Bill Final Date|Agency Name|Tender Number|Work Name|Allotment Number|Agreement|Approved by|Item\b)/i.test(rowStr)) collectingDiv=false;
     else{
      const cleanedCont=rowStr.replace(/\s*\[[^\]]*\]\s*/g,' ').replace(/\b(?:\d+\s+)?(?:and|&)\s+Final\s+Bill\b/gi,'').replace(/\b(?:\d+\s+)?(?:Running|Final)\s+Bill\b/gi,'').replace(/\s*-\s*\d*\s*$/,'').trim();
      if(cleanedCont) meta.division=(meta.division+' '+cleanedCont).replace(/\s+/g,' ').trim();
      continue;
     }
    }
    const agM=rowStr.match(/^Agency Name-HEWP ID(?:-GST No)?\s+(.*)/i); if(agM){meta.agency=agM[1].trim();continue;}
    const tdM=rowStr.match(/^Tender Number and Name\s+(\S+)/i); if(tdM){meta.tenderId=tdM[1].split('-')[0].trim();continue;}
    const mdM=rowStr.match(/Measurement Date\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
    if(mdM){const [dd,mm,yy]=mdM[1].split('/');meta.date=`${yy}-${mm}-${dd}`;}
    const bfdM=rowStr.match(/^Bill Final Date\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i);
    if(bfdM && !meta.date){const [dd,mm,yy]=bfdM[1].split('/');meta.date=`${yy}-${mm}-${dd}`;continue;}
    if(mdM) continue;
   }
   if((/^Item\b/i.test(rowStr)&&/Description/i.test(rowStr)&&/Unit/i.test(rowStr)&&/Qty/i.test(rowStr))||/Item\s*Type/i.test(rowStr)){
    inItemTable=true; inSummary=false; collectingComp=null;
    const hdrRows=rows.slice(ri,Math.min(rows.length,ri+4));
    rbBounds=calibrateHeaderBounds(hdrRows,[/^Item|^Type$/i,/Description/i,/^Unit$/i,/^Qty$/i,/^Rate$/i,/Since/i,/^Amount$/i,/%/i,/Net/i],rbBounds,[0,-24,14,22,14,16,14,14,8]);
    continue;
   }
   if(/^(?:Type|Previous|payab|le)(?:\s+(?:Previous|payab|le))*$/i.test(rowStr)) continue;
   if(/^Sr\.?$/i.test(rowStr)||(/^Deduction$/i.test(rowStr)&&/Percentage of/i.test(rowStr))||/^Bill Number-Tender ID\b/i.test(rowStr)){
    if(curItem){out.push(curItem);curItem=null;}
    inSummary=true; collectingComp=null; continue;
   }
   if(/^Gross\s+Amount\b/i.test(rowStr)){if(curItem){out.push(curItem);curItem=null;}inSummary=true;collectingComp=null;}
   if(inSummary){
    if(/^(?:\d+\s+)?Security\b/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(hasTaxVals(rowItems,pm)){if(pm)billSummary.sdPct=parseFloat(pm[1]);billSummary.prevSd=getPrevTaxNum(rowItems);}continue;}
    if(/Taxes on Income|Income Tax/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(hasTaxVals(rowItems,pm)){if(pm)billSummary.itPct=parseFloat(pm[1]);billSummary.prevIt=getPrevTaxNum(rowItems);}continue;}
    if(/Labour\s*Cess/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(hasTaxVals(rowItems,pm)){if(pm)billSummary.lcPct=parseFloat(pm[1]);billSummary.prevLc=getPrevTaxNum(rowItems);}continue;}
    if(/TDS on GST/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(hasTaxVals(rowItems,pm)){if(pm)billSummary.tdsGstPct=parseFloat(pm[1]);billSummary.prevTds=getPrevTaxNum(rowItems);}continue;}
    if(/Co-?Op|Society/i.test(rowStr)){const pm=rowStr.match(/([\d.]+)\s*%/);if(hasTaxVals(rowItems,pm)){if(pm)billSummary.coopPct=parseFloat(pm[1]);billSummary.prevCoop=getPrevTaxNum(rowItems);}continue;}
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
   const wkM=rowStr.match(/^Work\s*:\s*(.*)/i); if(wkM){if(curItem){out.push(curItem);curItem=null;}curWork=wkM[1].trim();collectingComp='work';continue;}
   const swM=rowStr.match(/^Sub-Work\s*:\s*(.*)/i); if(swM){if(curItem){out.push(curItem);curItem=null;}curSubWork=swM[1].trim();collectingComp='subwork';continue;}
   if(/^(?:Sub-Work Amount|Work Amount|Total Bill Amount)\b/i.test(rowStr)){if(curItem){out.push(curItem);curItem=null;}collectingComp=null;continue;}
   const cols=bucketRowByBounds(rowItems,rbBounds);
   const colType=cols[0].trim();
   if(/^(HSR|NS)$/i.test(colType)){
    collectingComp=null;
    if(curItem) out.push(curItem);
    const isNs=/^NS$/i.test(colType);
    let unitCol=cols[2]||'', qtyCol=cols[3]||'';
    if(!qtyCol && unitCol){
     const um=unitCol.match(/^(.*?)\s+(-?[\d,]+(?:\.\d+)?)$/);
     if(um){unitCol=um[1].trim();qtyCol=um[2].trim();}
    }
    const q=pdfNumParse(qtyCol)||0, r=pdfNumParse(cols[4])||0, sp=pdfNumParse(cols[5])||0, am=pdfNumParse(cols[6])||0;
    const pctPay=isNaN(pdfNumParse(cols[7]))?100:pdfNumParse(cols[7]);
    const net=pdfNumParse(cols[8])||0;
    curItem={documentType:docType,workName,component:curWork||'CIVIL WORKS',subComponent:curSubWork||'CIVIL WORKS',subWork:curSubWork||'',srNo:out.length+1,type:isNs?'NS':'HSR',itemNo:isNs?'NS':'',description:cols[1]||'',unit:unitCol,qty:q,rate:r,sincePrevAmt:sp,amount:am,pctPayable:pctPay,netAmount:net,isNs,rateLocked:true,rateSource:'Finalised (HEWP Bill)',children:[]};
   } else if(curItem){
    if(cols[1]) curItem.description=(curItem.description+' '+cols[1]).trim();
    if(cols[2]) curItem.unit=(curItem.unit+' '+cols[2]).trim();
   } else if(collectingComp==='work'){
    curWork=(curWork+' '+rowStr).replace(/\s+/g,' ').trim();
   } else if(collectingComp==='subwork'){
    curSubWork=(curSubWork+' '+rowStr).replace(/\s+/g,' ').trim();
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
  if(extDocType==='GST Reimbursement Bill'){
   const gs=res.gstSummary||{};
   toast(`GST Reimbursement Bill detected (${gs.billRef||res.meta?.tenderId||'Claim'}${gs.passedGstAmt?` — Passed GST: ₹${f2(gs.passedGstAmt)}`:''}). Not an item-wise DNIT or Running Bill.`);
  } else {
   toast(`Extracted ${extParsedItems.length} item(s) from ${file.name} (${extDocType})!`);
  }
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
 const p=ensureActiveProjectFromParsed({workName:pkgName,meta:opts.meta},pkgName);
 if(opts.meta && typeof opts.meta==='object'){
  p.meta=p.meta||{};
  ['dept','circle','division','loc','district'].forEach(k=>{
   if(opts.meta[k] && (!p.meta[k] || opts.replace)) p.meta[k]=opts.meta[k];
  });
  if(opts.replace && pkgName && (!p.meta.work || /imported|new project/i.test(p.meta.work))) p.meta.work=pkgName;
 }
 if(opts.replace) p.estimate.components=[];
 items.forEach(x=>{
  const mcName=x.component||'1.0 Imported BoQ';
  const scName=x.subComponent||x.subWork||pkgName||'Extracted Items';
  let mc=p.estimate.components.find(c=>c.name.toLowerCase()===mcName.toLowerCase());
  if(!mc){mc={id:'mc_'+Date.now()+'_'+Math.random(),name:mcName,subs:[]};p.estimate.components.push(mc);}
  let sc=mc.subs.find(s=>s.name.toLowerCase()===scName.toLowerCase());
  if(!sc){sc={id:'sc_'+Date.now()+'_'+Math.random(),name:scName,items:[]};mc.subs.push(sc);}
  const rt=+(x.rate||0), isNs=!!(x.isNs||x.type==='NS'||/^ns$/i.test(x.code||x.itemNo||''));
  const cleanC=typeof cleanHewpCode==='function'?cleanHewpCode(x.code||x.itemNo||''):String(x.code||x.itemNo||'').trim().toUpperCase();
  const hsrMatch=(!isNs&&typeof HSR_DB!=='undefined'&&Array.isArray(HSR_DB))
   ?HSR_DB.find(h=>(typeof cleanHewpCode==='function'?cleanHewpCode(h.code||h.item_no||''):String(h.code||h.item_no||'').trim().toUpperCase())===cleanC)
   :null;
  const rawSrc=String(x.source||'').trim();
  const isPdfLikeSrc=/^(?:Finalised\s*\(|HSR\s*\(PDF\))/i.test(rawSrc);
  const cleanSrc=isNs?'NS Rate':(hsrMatch?.source||(rawSrc&&!isPdfLikeSrc?rawSrc:'HSR 2021'));
  const rtName=typeof normalizeHewpRateType==='function'
   ?normalizeHewpRateType(x.rateType,isNs,x.code||x.itemNo)
   :(isNs?'NS Rate':(x.rateType||'Through Rate'));
  const pdfOrigin=x.documentType||'Estimate PDF';
  const measRows=Array.isArray(x.children)&&x.children.length
   ? x.children.map(ch=>({desc:ch.description||'',no:ch.no||1,l:ch.length||'',b:ch.breadth||'',h:ch.depth||'',direct:ch.qty||'',deduct:!!ch.deduct}))
   : (x.qty?[{desc:'Imported Qty',no:1,l:'',b:'',h:'',direct:+x.qty,deduct:(+x.qty)<0}]:[]);
  sc.items.push({id:'it_'+Date.now()+'_'+Math.random(),code:x.code||x.itemNo||'NS',source:cleanSrc,importedFrom:pdfOrigin,isNs,rateLocked:x.rateLocked!==false,desc:x.desc||x.description||'',unit:x.unit||'Unit',rates:{[rtName]:rt},rateType:rtName,baseRate:rt,factor:1,premPct:0,rate:rt,unitSys:x.unitSys||'metric',meas:measRows});
 });
 if(opts.syncCharges && opts.estSummary){
  p.estimate.hsrCharges=Array.isArray(p.estimate.hsrCharges)?p.estimate.hsrCharges:defDeHsrCharges();
  const pct=+(opts.estSummary.chargesPct||0);
  p.estimate.hsrCharges.forEach(ch=>{ch.on=false;});
  if(pct>0.01){
   let cRow=p.estimate.hsrCharges.find(ch=>ch.id==='cont'||/conting/i.test(ch.name||''));
   if(cRow){cRow.on=true;cRow.mode='pct';cRow.pct=pct;cRow.op='+';cRow.autoRunning=false;cRow.expr='A1';}
   else p.estimate.hsrCharges.push({id:'pdf_ch',on:true,name:'Charges (PDF)',op:'+',mode:'pct',pct,expr:'A1',autoRunning:false});
  }
 }
 saveProjectsLocal(); renderAll(); switchView('estimate'); toast(`Imported ${items.length} item(s) into Detailed Estimate!`);
}
function normBillMatchKey(x){
 const c=String(x.code||x.itemNo||'').trim().toUpperCase();
 const d=String(x.desc||x.description||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,48);
 return `${c}|${d}`;
}
function findExistingDnitQty(p,x){
 const matchFn=window.findMatchingItem;
 const dItems=p.dnit?.items||[];
 const dMatch=matchFn?matchFn(dItems,x):dItems.find(di=>normBillMatchKey(di)===normBillMatchKey(x));
 if(dMatch){const dq=dnitRowQty(dMatch);if(Math.abs(dq)>1e-9)return dq;}
 for(const bl of (p.bills||[p.bill])){
  const bItems=bl?.items||[];
  const m=matchFn?matchFn(bItems,x):bItems.find(bi=>normBillMatchKey(bi)===normBillMatchKey(x));
  if(m && Math.abs(+m.dnitQty||0)>1e-9) return +m.dnitQty||0;
 }
 const estQMap=(typeof calcEst==='function'&&p)?calcEst(p).qMap:null;
 for(const mc of (p.estimate?.components||[])){
  for(const sc of (mc.subs||[])){
   const sItems=(sc.items||[]).map(ei=>({...ei,component:ei.component||mc.name||'',subWork:ei.subWork||sc.name||''}));
   const m=matchFn?matchFn(sItems,x):sItems.find(ei=>normBillMatchKey(ei)===normBillMatchKey(x));
   if(m) return itemQty(m,estQMap)||0;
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
  const srcCounts=window.buildCodeCountMap?window.buildCodeCountMap(items):null;
  items.forEach(x=>{
   const isNs=!!(x.isNs||x.type==='NS'||/^ns/i.test(x.code||x.itemNo||''));
   const srcObj={...x,isNs,code:x.code||x.itemNo||'NS',desc:x.desc||x.description||'',rateType:isNs?'NS Rate':(x.rateType||'Through Rate'),subWork:x.subWork||x.subComponent||x.component||''};
   const ex=window.findMatchingItem?window.findMatchingItem(p.bill.items,srcObj,{srcCodeCounts:srcCounts}):p.bill.items.find(bi=>normBillMatchKey(bi)===normBillMatchKey(srcObj));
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
 if(parsed?.documentType==='GST Reimbursement Bill'){
  const gs=parsed.gstSummary||{};
  toast(`GST Reimbursement Bill detected (${gs.billRef||parsed.meta?.tenderId||'Claim'}${gs.passedGstAmt?` — Passed GST: ₹${f2(gs.passedGstAmt)}`:''}). This is a GST claim summary, not an item-wise DNIT or Bill.`);
  return;
 }
 if(!parsed||!(parsed.items||[]).length){toast('No items extracted from PDF');return;}
 hpiContext={parsed,targetStage};
 const dt=parsed.documentType||'Detailed Estimate', items=parsed.items||[], bs=parsed.billSummary, vs=parsed.varSummary, es=parsed.estSummary, ds=parsed.dnitSummary;
 const isVarPdf=(dt==='Approved Variation');
 $('hpiModalTitle').textContent=isVarPdf?'Import Approved Variation PDF':(targetStage==='bill'?'Import HEWP PDF into Running / Final Bill':'Import HEWP PDF into Detailed Estimate');
 $('hpiDocTypePill').textContent=dt;
 const nsCount=items.filter(x=>x.isNs).length, hsrCount=items.length-nsCount;
 $('hpiCountsPill').textContent=`${items.length} items (${hsrCount} HSR, ${nsCount} NS)`;
 $('hpiRateLockPill').style.display=targetStage==='bill'?'inline-flex':'none';
 $('hpiWorkName').textContent=parsed.workName||'HEWP PDF Import';
 const m=parsed.meta||{};
 $('hpiMetaLine').textContent=[m.varNo?`Variation #${m.varNo}`:'',m.billTitle,m.division,m.circle,m.tenderId,m.agency,m.loc,m.district].filter(Boolean).join(' • ')||'Parsed locally in browser';
 if(bs && targetStage==='bill'){
  $('hpiBillFinBadges').style.display='flex';
  $('hpiBillFinBadges').innerHTML=`<span class="pill pill-blue">Tender: ${bs.tenderPct}%</span><span class="pill pill-gray">Gross: ₹${f2(bs.totalGrossAmt||bs.grossAmt||0)}</span><span class="pill pill-green">Net Payable: ₹${f2(bs.netPayable||0)}</span>`;
 } else if(isVarPdf && vs){
  $('hpiBillFinBadges').style.display='flex';
  const df=+vs.diffTotal||0;
  $('hpiBillFinBadges').innerHTML=`<span class="pill pill-gray">Prev: ₹${f2(vs.prevTotal||0)}</span><span class="pill pill-blue">Proposed: ₹${f2(vs.propTotal||0)}</span><span class="pill ${df>=0?'pill-green':'pill-amber'}" style="${df<0?'background:var(--danger-bg);color:var(--danger);':''}">Diff: ${df>=0?'+':''}₹${f2(df)}</span>`;
 } else if(dt==='DNIT Details' && ds){
  $('hpiBillFinBadges').style.display='flex';
  const nsPill=ds.nsAmt?`<span class="pill ${ds.nsAmt<0?'pill-amber':'pill-gray'}" style="${ds.nsAmt<0?'background:var(--danger-bg);color:var(--danger);':''}">NS: ${ds.nsAmt<0?'−':''}₹${f2(Math.abs(ds.nsAmt))}</span>`:'';
  $('hpiBillFinBadges').innerHTML=`<span class="pill pill-gray">HSR: ₹${f2(ds.hsrAmt||0)}</span>${nsPill}<span class="pill pill-blue">Official DNIT Cost: ₹${f2(ds.grandTotal||0)}</span>`;
 } else if(es && targetStage==='estimate'){
  $('hpiBillFinBadges').style.display='flex';
  const itTot=(+es.hsrAmt||0)+(+es.nsAmt||0), chPct=+(es.chargesPct||0);
  const chLbl=es.chargesAmt>0?`Charges: ₹${f2(es.chargesAmt)} (${chPct}%)`:'Charges: ₹0';
  $('hpiBillFinBadges').innerHTML=`<span class="pill pill-gray">Items: ₹${f2(itTot)}</span><span class="pill pill-amber">${chLbl}</span><span class="pill pill-blue">PDF Grand Total: ₹${f2(es.grandTotal||itTot)}</span>`;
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
 const syncChargeChk=(targetStage==='estimate'&&es)?`<label class="ck" style="display:flex;width:100%;align-items:center;justify-content:flex-start;gap:8px;padding:7px 12px;background:#f8fafc;margin-top:2px;"><input type="checkbox" id="hpiSyncCharges" checked><span style="font-size:12px;font-weight:600;color:#334155;">Sync Estimate Charges from PDF (${es.chargesAmt>0?`${es.chargesPct}% — ₹${f2(es.chargesAmt)}`:'0% — turn off default charges'})</span></label>`:'';
 $('hpiModeWrap').innerHTML=modes.map((md,i)=>`<label class="ck" style="display:flex;width:100%;align-items:flex-start;justify-content:flex-start;text-align:left;gap:10px;padding:9px 12px;background:#fff;"><input type="radio" name="hpiMode" value="${md.id}" ${i===0?'checked':''} style="margin-top:2px;flex-shrink:0;"><div style="flex:1;min-width:0;"><div style="font-weight:700;font-size:12.5px;color:#0f172a;line-height:1.3;">${esc(md.title)}</div><div class="mu" style="font-size:11.5px;line-height:1.35;margin-top:2px;">${esc(md.desc)}</div></div></label>`).join('')+syncChargeChk;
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
 if(targetStage==='estimate') importItemsIntoActiveEstimate(parsed.items,parsed.workName||'HEWP PDF',{replace:mode==='replace',meta:parsed.meta,estSummary:parsed.estSummary,syncCharges:!!$('hpiSyncCharges')?.checked});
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
 importItemsIntoActiveEstimate(items,$('extPkgName').value.trim()||'PDF Extract',{meta:extParsedResult?.meta,estSummary:extParsedResult?.estSummary});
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
 try{const {count}=await sbClient.from('staged_exports').select('*',{count:'exact',head:true}).eq('user_email',sbSession.user.email);window._hewpQueueCount=count||0;document.querySelectorAll('.nav-hewp-badge').forEach(el=>el.textContent=count||0);if(typeof window.renderTopNotifications==='function')window.renderTopNotifications();}catch(_){}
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

// CivilMate Extensions & Approved Google Sheets Add-On
window.renderIntegrations=()=>{
 const approved=typeof window.isSheetsAddonApproved==='function'?window.isSheetsAddonApproved():(String(sbUserProfile?.status||'').toLowerCase()==='approved');
 const sheetsCard=$('intSheetsCard'), statusCard=$('intAddonStatusCard'), el=$('addonStatusBox');
 if(sheetsCard) sheetsCard.style.display=approved?'flex':'none';
 if(statusCard) statusCard.style.display=approved?'block':'none';
 const intTitle=approved?'Sheets Add-On & Extensions':'CivilMate Extensions for HEWP';
 if($('ddIntegrationsLbl')) $('ddIntegrationsLbl').textContent=approved?'Extensions & Sheets Add-On':'CivilMate Extensions for HEWP';
 if(typeof ACTIVE_VIEW!=='undefined'&&ACTIVE_VIEW==='integrations'&&$('topTitle')) $('topTitle').textContent=intTitle;
 if(!approved||!el)return;
 const email=sbSession?.user?.email;
 el.innerHTML=`<div><div style="font-weight:700;font-size:13.5px;">Status: <span class="pill pill-green">Approved (Active Seat)</span></div><div class="mu" style="margin-top:4px;">${email?`Account: <b>${esc(email)}</b>`:''}</div></div>
 <div class="bar">${email?`<button class="btn btn-danger btn-sm" onclick="updateAddonStatus('opted_out')">Opt Out</button>`:''}</div>`;
};
window.updateAddonStatus=async newSt=>{
 if(!sbClient||!sbSession?.user)return;
 try{
  await sbClient.from('user_profiles').update({status:newSt}).eq('id',sbSession.user.id);
  if(sbUserProfile) sbUserProfile.status=newSt;
  renderIntegrations(); toast(`Updated Add-On status to ${newSt.toUpperCase()}`);
 }catch(e){toast('Update failed: '+(e.message||'Error'));}
};

// Google Sheets Add-On Setup Guide Modal
(function initSheetsSetupGuide(){
 window.openSheetsSetupGuide=()=>{
  $('sheetsSetupModal')?.classList.add('open');
 };
 $('btnOpenSheetsGuide')?.addEventListener('click',()=>window.openSheetsSetupGuide());
})();

// HSR 2021 & NS Library View (Aligned with Add HSR Modal + Chapter Count Rail)
let libMode='hsr', libSubFilter='all', libNsScope='all', libNsDept='', libNsDist='', libNsBlock='', libNsBrand='', _libNsLastFocusId='', _libLastQuery='';
window._libRawResults=[]; window._libVersionsMap={}; window._libList=[];
window.runGlobalLibrarySearch=()=>{
 closeTopGlobalSearch();
 if(typeof setMobTopSearchOpen==='function') setMobTopSearchOpen(false);
 else $('topGlobalSearchWrap')?.classList.remove('mob-open');
 $('libQuery').value=($('dashGlobalSearch')?.value||'').trim();
 libSubFilter='all';
 if($('libChapFilter')){ $('libChapFilter').value=''; $('libChapFilter')._ssSync?.(); }
 switchView('hsr');
};

// Live Intelligent Top-Bar Global Search (HSR 2021 + NS Library + Local Resources)
let _tgsDrop=null, _tgsTimer=null, _tgsKbIdx=-1, _tgsItems=[], _tgsLastQ='', _tgsLastWinW=window.innerWidth;
function closeTopGlobalSearch(){
 if(_tgsDrop) _tgsDrop.style.display='none';
 _tgsKbIdx=-1;
}
window.closeTopGlobalSearch=closeTopGlobalSearch;
function ensureTopGlobalDrop(){
 if(_tgsDrop) return _tgsDrop;
 _tgsDrop=document.createElement('div');
 _tgsDrop.id='topGlobalSearchDrop';
 _tgsDrop.className='tgs-drop cm-protected';
 _tgsDrop.setAttribute('role','listbox');
 _tgsDrop.setAttribute('aria-label','Live Search Results');
 _tgsDrop.style.display='none';
 document.body.appendChild(_tgsDrop);
 document.addEventListener('click',e=>{
  if(!e.target.closest('#topGlobalSearchWrap')&&!e.target.closest('#topGlobalSearchDrop')) closeTopGlobalSearch();
 });
 $('workspaceScroll')?.addEventListener('scroll',closeTopGlobalSearch,{passive:true});
 const handleTgsResize=()=>{
  const curW=window.innerWidth;
  if(Math.abs(curW-_tgsLastWinW)>=20){
   _tgsLastWinW=curW;
   closeTopGlobalSearch();
   return;
  }
  // Height-only resize (e.g. mobile soft keyboard opening): keep dropdown open and reposition!
  if(_tgsDrop&&_tgsDrop.style.display==='flex') posTopGlobalDrop();
 };
 window.addEventListener('resize',handleTgsResize);
 window.visualViewport?.addEventListener('resize',handleTgsResize);
 _tgsDrop.addEventListener('click',e=>{
  const peek=e.target.closest('[data-tgspeek]');
  if(peek){
   e.stopPropagation();
   const idx=+peek.dataset.tgspeek;
   const it=_tgsItems[idx];
   if(!it) return;
   closeTopGlobalSearch();
   if(typeof setMobTopSearchOpen==='function') setMobTopSearchOpen(false);
   const rawObj=it.raw||{item_no:it.code,chapter:it.chapter,source:it.source,description:it.desc,unit:it.unit,rate:it.rate,isNs:it.isNs,through_rate:it.baseRate};
   window.openHsrInspect?.(-1,'lib',rawObj);
   return;
  }
  const openAll=e.target.closest('#tgsOpenAllBtn');
  if(openAll){ window.runGlobalLibrarySearch(); return; }
  const row=e.target.closest('[data-tgsidx]');
  if(!row) return;
  const idx=+row.dataset.tgsidx;
  const it=_tgsItems[idx];
  if(!it) return;
  executeTopGlobalPick(it);
 });
 return _tgsDrop;
}
function posTopGlobalDrop(){
 const inp=$('dashGlobalSearch'), wrap=$('topGlobalSearchWrap'), dd=ensureTopGlobalDrop();
 if(!inp||!wrap) return;
 const r=(wrap.getBoundingClientRect().width>40?wrap:inp).getBoundingClientRect();
 const w=Math.min(540,window.innerWidth-16);
 const left=Math.max(8,Math.min(r.right-w,window.innerWidth-w-8));
 const topPos=r.bottom+6;
 const vh=(window.visualViewport&&window.visualViewport.height)||window.innerHeight;
 const availH=Math.max(180,Math.min(vh-topPos-12,440));
 dd.style.width=w+'px';
 dd.style.left=left+'px';
 dd.style.top=topPos+'px';
 dd.style.maxHeight=availH+'px';
 dd.style.display='flex';
}
function tgsHighlight(text, q, extraTerms=null){
 const safe=esc(String(text||''));
 const rawToks=Array.isArray(extraTerms)&&extraTerms.length?extraTerms:String(q||'').toLowerCase().split(/[\s,;]+/).map(t=>t.trim()).filter(t=>t.length>=2);
 if(!rawToks.length) return safe;
 const uniq=[...new Set(rawToks.filter(t=>t&&t.length>=2))].sort((a,b)=>b.length-a.length);
 if(!uniq.length) return safe;
 const pat=new RegExp('('+uniq.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi');
 return safe.replace(pat,'<mark class="tgs-hl">$1</mark>');
}
function tgsScoreItem(item, q){
 const ql=q.toLowerCase().trim();
 const code=String(item.code||'').toLowerCase();
 const desc=String(item.desc||'').toLowerCase();
 let sc=0;
 if(code&&code===ql) sc+=120;
 else if(code&&code.startsWith(ql)) sc+=65;
 else if(code&&code.includes(ql)) sc+=35;
 const toks=ql.split(/[\s,;]+/).filter(Boolean);
 let hits=0;
 toks.forEach(t=>{ if(code.includes(t)||desc.includes(t)){ hits++; sc+=12; } });
 if(toks.length>1&&hits===toks.length) sc+=40;
 if(desc.includes(ql)) sc+=20;
 return sc;
}
function getTgsInsertContext(){
 const p=typeof curProj==='function'?curProj():null;
 if(!p) return null;
 if(ACTIVE_VIEW==='estimate'){
  const comps=p.estimate?.components||[];
  let mi=0, si=0;
  if(typeof estNavSel==='object'&&estNavSel){
   if(estNavSel.mode==='sc'&&comps[estNavSel.mi]?.subs?.[estNavSel.si]){ mi=estNavSel.mi; si=estNavSel.si; }
   else if(estNavSel.mode==='mc'&&comps[estNavSel.mi]?.subs?.length){ mi=estNavSel.mi; si=comps[mi].subs.length-1; }
   else if(comps.length){ mi=comps.length-1; si=Math.max(0,(comps[mi].subs?.length||1)-1); }
  }
  const subName=comps[mi]?.subs?.[si]?.name||'Sub-Component';
  return {mode:'estimate',mi,si,label:comps.length?subName:'New Component'};
 }
 if(ACTIVE_VIEW==='bill'){
  const tab=p.activeBillTab||'bill';
  const lbl=tab==='dnit'?'DNIT Abstract':(tab==='variation'?(p.variations?.[p.activeVarIdx||0]?.title||'Variation'):(p.bill?.title||'Active Bill'));
  return {mode:'bill',tab,label:lbl};
 }
 return null;
}
function executeTopGlobalPick(it){
 if(!it) return;
 if(it.kind==='resource'){
  closeTopGlobalSearch();
  if(typeof setMobTopSearchOpen==='function') setMobTopSearchOpen(false);
  else $('topGlobalSearchWrap')?.classList.remove('mob-open');
  libMode='local';
  switchView('hsr');
  if(typeof syncLibDbUI==='function') syncLibDbUI();
  if(typeof window.openLocalRatesSearch==='function') window.openLocalRatesSearch(it.code||it.desc||'');
  toast(`Opened Local Rate: ${it.code}`);
  return;
 }
 const ctx=getTgsInsertContext();
 if(ctx?.mode==='estimate'){
  const p=curProj(); if(!p) return;
  if(!p.estimate.components.length){
   p.estimate.components.push({id:'mc_'+Date.now(),name:'General Building Work',subs:[{id:'sc_'+(Date.now()+1),name:'Sub-Component',items:[]}]});
  }
  const mi=Math.min(ctx.mi,p.estimate.components.length-1);
  const mc=p.estimate.components[mi];
  if(!mc.subs.length) mc.subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});
  const si=Math.min(ctx.si,mc.subs.length-1);
  const newIt={id:'it_'+Date.now()+'_'+Math.random(),code:it.code,source:it.source||'HSR 2021',isNs:!!it.isNs,desc:it.desc,unit:it.unit,rates:it.rates||{'NS Rate':+it.rate||0},rateType:it.rateType||(it.isNs?'NS Rate':'Through Rate'),baseRate:+(it.baseRate??it.rate??0),factor:+(it.factor??1),premPct:+(it.premPct??0),rate:+(it.rate||0),date:it.date||'',unitSys:PREFS.deUnit||'metric',meas:[]};
  mc.subs[si].items.push(newIt);
  if(!newIt.isNs&&typeof fetchItemBreakup==='function') fetchItemBreakup(newIt);
  closeTopGlobalSearch();
  if($('dashGlobalSearch')) $('dashGlobalSearch').value='';
  $('topGlobalSearchWrap')?.classList.remove('has-val');
  if(typeof setMobTopSearchOpen==='function') setMobTopSearchOpen(false);
  else $('topGlobalSearchWrap')?.classList.remove('mob-open');
  saveProjectsLocal(); renderAll();
  toast(`Added ${newIt.code} to ${mc.subs[si].name}`);
  return;
 }
 if(ctx?.mode==='bill'){
  const p=curProj(); if(!p) return;
  const arr=ctx.tab==='dnit'?p.dnit.items:(ctx.tab==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
  const tgt=typeof getBillDefaultTarget==='function'?getBillDefaultTarget(p,arr):{mc:'General Work',sc:'General'};
  const newRow={id:(ctx.tab==='dnit'?'di_':(ctx.tab==='variation'?'vi_':'bi_'))+Date.now()+'_'+Math.random(),code:it.code||'NS',isNs:!!it.isNs,desc:it.desc,unit:it.unit,dnitQty:0,prevQty:0,propQty:0,rate:+(it.rate||0),rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),rateLocked:false,rateSource:it.source||'HSR 2021',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[]};
  if(arr) arr.push(newRow);
  closeTopGlobalSearch();
  if($('dashGlobalSearch')) $('dashGlobalSearch').value='';
  $('topGlobalSearchWrap')?.classList.remove('has-val');
  if(typeof setMobTopSearchOpen==='function') setMobTopSearchOpen(false);
  else $('topGlobalSearchWrap')?.classList.remove('mob-open');
  saveProjectsLocal(); renderAll();
  toast(`Added ${newRow.code} to ${ctx.label}`);
  return;
 }
 // Otherwise open in Rate Library with exact item query
 if($('dashGlobalSearch')) $('dashGlobalSearch').value=it.code||it.desc||'';
 libMode=it.isNs?'ns':'hsr';
 window.runGlobalLibrarySearch();
}
function syncTgsKbHighlight(){
 if(!_tgsDrop) return;
 _tgsDrop.querySelectorAll('.tgs-row').forEach(el=>{
  const on=+el.dataset.tgsidx===_tgsKbIdx;
  el.classList.toggle('is-kb',on);
  el.setAttribute('aria-selected',on?'true':'false');
  if(on) el.scrollIntoView({block:'nearest'});
 });
}
async function runTopGlobalLiveSearch(q){
 const dd=ensureTopGlobalDrop();
 _tgsLastQ=q;
 posTopGlobalDrop();
 dd.innerHTML='<div class="tgs-state"><span class="material-icons tgs-spin">progress_activity</span> Searching HSR 2021, NS &amp; Local Rates...</div>';
 const analysis=window.CM_SEARCH?window.CM_SEARCH.analyzeQuery(q):null;
 const [nsMatches,hsrPayload]=await Promise.all([
  typeof searchNsDatabase==='function'?searchNsDatabase(q).catch(()=>[]):Promise.resolve([]),
  window.CM_SEARCH&&sbClient
   ? window.CM_SEARCH.searchHsrSmart(sbClient,{query:q,page:1,pageSize:20,maxPages:2}).catch(()=>({rows:[]}))
   : (sbClient?Promise.resolve(sbClient.rpc('search_hsr_public_v2',{p_query:q,p_chapters:null,p_sources:null,p_page:1})).then(r=>({rows:r.data||[]})).catch(()=>({rows:[]})):Promise.resolve({rows:[]}))
 ]);
 if(_tgsLastQ!==q) return; // stale response guard
 const ctx=getTgsInsertContext();
 const hsrRes=Array.isArray(hsrPayload?.rows)?hsrPayload.rows:[];
 const seenCodes=new Set();
 const hsrItems=(hsrRes||[]).filter(x=>{
  const k=String(x?.item_no||'').trim();
  if(!k||seenCodes.has(k)) return false;
  seenCodes.add(k); return true;
 }).map(x=>{
  const rates=extractHsrRates(x), tmp={code:x.item_no,rates,isNs:false};
  const rt=pickDefaultRateType(tmp), br=rates[rt]??getHsrRate(x), fac=parseHsrNum(x.factor_instr)||1, prm=parseHsrNum(x.premium_pct)||0;
  return {kind:'hsr',code:x.item_no,chapter:x.chapter,source:x.source||'HSR 2021',isNs:false,desc:x.description||'',unit:x.unit||'Unit',rates,rateType:rt,baseRate:br,factor:fac,premPct:prm,rate:calcFinalRate({baseRate:br,factor:fac,premPct:prm}),raw:x};
 }).sort((a,b)=>window.CM_SEARCH?window.CM_SEARCH.compareHsrSmart({...a,item_no:a.code},{...b,item_no:b.code},analysis):tgsScoreItem(b,q)-tgsScoreItem(a,q)).slice(0,8);
 const nsItems=(nsMatches||[]).map(x=>({
  kind:'ns',code:x.item_no||'NS',source:x.source||'NS Rate',isNs:true,desc:x.description||'',unit:x.unit||'Unit',rates:{'NS Rate':+x.rate||0},rateType:'NS Rate',baseRate:+x.rate||0,factor:1,premPct:0,rate:+x.rate||0,date:x.date||'',raw:x
 })).sort((a,b)=>tgsScoreItem(b,q)-tgsScoreItem(a,q)).slice(0,4);
 // Local resource matches (if catalog loaded)
 const ql=q.toLowerCase();
 const lrSrc=Array.isArray(window.LR_RES_CATALOG)&&window.LR_RES_CATALOG.length?window.LR_RES_CATALOG:(Array.isArray(window.HSR_RES_LIST)?window.HSR_RES_LIST:[]);
 const resItems=lrSrc.filter(r=>r&&(String(r.code||'').toLowerCase().includes(ql)||String(r.name||r.desc||'').toLowerCase().includes(ql))).slice(0,3).map(r=>({
  kind:'resource',code:r.code||'',source:r.category||'Resource',isNs:false,desc:r.name||r.desc||'',unit:r.unit||'',rate:+(r.hsrRate||r.rate||0)
 }));
 _tgsItems=[...hsrItems,...nsItems,...resItems];
 _tgsKbIdx=_tgsItems.length?0:-1;
 if(!_tgsItems.length){
  dd.innerHTML=`<div class="tgs-state">No quick matches for "<b>${esc(q)}</b>".</div><div class="tgs-foot"><span>Try a shorter keyword or item code</span><button type="button" class="btn btn-soft btn-sm" id="tgsOpenAllBtn">Search Full Library</button></div>`;
  return;
 }
 const hlTerms=analysis?.allHighlightTerms||null;
 let runningIdx=0;
 const renderSec=(title,list,badgeCls)=>{
  if(!list.length) return '';
  return `<div class="tgs-sec-hdr">${esc(title)} <span>${list.length}</span></div>`+list.map(it=>{
   const i=runningIdx++;
   const actHtml=it.kind==='resource'
    ?`<span class="tgs-act-chip">Local</span>`
    :(ctx?`<span class="tgs-add-btn">+ Add</span>`:`<span class="tgs-act-chip">Open</span>`);
   const peekBtn=it.kind!=='resource'
    ?`<button type="button" class="tgs-peek-btn" data-tgspeek="${i}" title="Quick Inspect: Full spec &amp; breakup" aria-label="Quick Inspect ${esc(it.code)}"><span class="material-icons">visibility</span></button>`
    :'';
   const snip=window.CM_SEARCH?window.CM_SEARCH.formatSmartSnippet(it.desc,analysis,148):((it.desc||'').slice(0,135)+(it.desc&&it.desc.length>135?'…':''));
   return `<div role="option" tabindex="-1" aria-selected="${i===_tgsKbIdx?'true':'false'}" class="tgs-row ${i===_tgsKbIdx?'is-kb':''}" data-tgsidx="${i}">
    <div class="tgs-row-main">
     <div class="tgs-row-top">
      <span class="pill ${badgeCls}" style="font-size:10px;padding:1px 6px;">${tgsHighlight(it.code,q,hlTerms)}</span>
      <span class="mu" style="font-size:10px;">${esc(it.source)}</span>
      ${ctx&&it.kind!=='resource'?`<span class="tgs-ctx-hint">→ ${esc(ctx.label.slice(0,22))}</span>`:''}
     </div>
     <div class="tgs-row-desc">${tgsHighlight(snip,q,hlTerms)}</div>
    </div>
    <div class="tgs-row-right">
     <div class="mono tgs-rate">₹${f2(it.rate)}</div>
     <div class="mu" style="font-size:10px;">/${esc(it.unit||'unit')}</div>
     <div class="tgs-act-row">${peekBtn}${actHtml}</div>
    </div>
   </div>`;
  }).join('');
 };
 dd.innerHTML=`<div class="tgs-scroll">${renderSec('HSR 2021',hsrItems,'pill-blue')}${renderSec('NS Library',nsItems,'pill-amber')}${renderSec('Local / Market Resources',resItems,'pill-green')}</div>
 <div class="tgs-foot">
  <span class="tgs-foot-hint">↑↓ navigate · Enter ${ctx?'add':'open'} · 👁 peek · Shift+Enter library</span>
  <button type="button" class="btn btn-soft btn-sm" id="tgsOpenAllBtn">Open All in Library</button>
 </div>`;
}
$('dashGlobalSearch')?.addEventListener('input',e=>{
 const raw=String(e.target.value||'');
 const q=raw.trim();
 $('topGlobalSearchWrap')?.classList.toggle('has-val',raw.length>0);
 clearTimeout(_tgsTimer);
 if(!q||(q.length<2&&!/^[0-9]/.test(q))){ closeTopGlobalSearch(); return; }
 _tgsTimer=setTimeout(()=>runTopGlobalLiveSearch(q),180);
});
$('dashGlobalSearch')?.addEventListener('focus',()=>{
 const q=String($('dashGlobalSearch')?.value||'').trim();
 if(q.length>=2||/^[0-9]/.test(q)) runTopGlobalLiveSearch(q);
});
$('topGlobalSearchForm')?.addEventListener('submit',e=>{
 e.preventDefault();
 if(_tgsDrop&&_tgsDrop.style.display==='flex'&&_tgsKbIdx>=0&&_tgsItems[_tgsKbIdx]){
  executeTopGlobalPick(_tgsItems[_tgsKbIdx]);
  return;
 }
 window.runGlobalLibrarySearch();
});
$('dashGlobalSearch')?.addEventListener('keydown',e=>{
 const isOpen=_tgsDrop&&_tgsDrop.style.display==='flex';
 if(e.key==='ArrowDown'&&isOpen&&_tgsItems.length){
  e.preventDefault();
  _tgsKbIdx=(_tgsKbIdx+1)%_tgsItems.length;
  syncTgsKbHighlight();
  return;
 }
 if(e.key==='ArrowUp'&&isOpen&&_tgsItems.length){
  e.preventDefault();
  _tgsKbIdx=(_tgsKbIdx-1+_tgsItems.length)%_tgsItems.length;
  syncTgsKbHighlight();
  return;
 }
 if(e.key==='Escape'&&isOpen){
  e.preventDefault();
  e.stopPropagation();
  closeTopGlobalSearch();
  return;
 }
 const isEnt=typeof isEnterEvent==='function'?isEnterEvent(e):(e.key==='Enter'||e.keyCode===13||e.which===13);
 if(!isEnt)return;
 e.preventDefault();
 if(e.shiftKey){ window.runGlobalLibrarySearch(); return; }
 if(isOpen&&_tgsKbIdx>=0&&_tgsItems[_tgsKbIdx]){
  executeTopGlobalPick(_tgsItems[_tgsKbIdx]);
  return;
 }
 window.runGlobalLibrarySearch();
});
function syncLibDbUI(){
 if(libMode!=='ns'&&libMode!=='local') libMode='hsr';
 $('libDbToggle')?.querySelectorAll('button').forEach(x=>{const on=x.dataset.ldb===libMode;x.classList.toggle('on',on);x.setAttribute('aria-selected',on?'true':'false');});
 if($('libDensityToggle')) $('libDensityToggle').style.display=libMode==='local'?'none':'';
 if($('libStdPane')) $('libStdPane').style.display=libMode==='local'?'none':'';
 if($('libLocalPane')) $('libLocalPane').style.display=libMode==='local'?'block':'none';
 const chapEl=$('libChapFilter');
 if(chapEl){
  if(chapEl._ssWrap) chapEl._ssWrap.style.display=libMode==='hsr'?'':'none';
  else chapEl.style.display=libMode==='hsr'?'':'none';
 }
 if($('libNsFilters')) $('libNsFilters').style.display=libMode==='ns'?'flex':'none';
 if($('libQuery')) $('libQuery').placeholder=libMode==='hsr'
  ?'Search code (e.g. 4.14.1) or specs (e.g. 12mm plaster 1:4, M25 concrete)...'
  :'Search NS items, district, block, brand (space-separated keywords)...';
}
window.getLibMode=()=>libMode;
window.setLibMode=m=>{libMode=(m==='ns'?'ns':(m==='local'?'local':'hsr'));libSubFilter='all';syncLibDbUI();if(libMode==='local'&&typeof window.loadLocalRatesTab==='function')window.loadLocalRatesTab();};
if($('libChapFilter') && typeof upgradeSearchableSelect==='function'){
 if(typeof refreshHsrChapSelectOptions==='function') refreshHsrChapSelectOptions(null,$('libChapFilter'));
 upgradeSearchableSelect($('libChapFilter'));
}
syncLibDbUI();
$('libChapFilter')?.addEventListener('change',()=>{
 const ch=$('libChapFilter').value;
 libSubFilter=ch||'all';
 if(libMode==='hsr' && window._libRawResults.length && _libLastQuery){
  renderLibView({skipFetch:true});
  return;
 }
 renderLibView();
});
$('libDbToggle').onclick=e=>{
 const b=e.target.closest('[data-ldb]'); if(!b)return;
 libMode=b.dataset.ldb==='ns'?'ns':(b.dataset.ldb==='local'?'local':'hsr');
 libSubFilter='all'; libNsScope='all'; libNsDept=''; libNsDist=''; libNsBlock=''; libNsBrand='';
 if($('libChapFilter')){ $('libChapFilter').value=''; $('libChapFilter')._ssSync?.(); }
 syncLibDbUI();
 if(libMode==='local'){
  if(typeof window.loadLocalRatesTab==='function') window.loadLocalRatesTab();
 } else {
  renderLibView();
 }
 if(typeof window.replaceNavHistory==='function') window.replaceNavHistory();
};
$('libNsFilters')?.addEventListener('click',e=>{
 const sc=e.target.closest('[data-lnsscope]');
 if(sc){libNsScope=sc.dataset.lnsscope;libSubFilter='all';renderLibView();return;}
 if(e.target.closest('#btnLibNsReset')){libNsScope='all';libNsDept='';libNsDist='';libNsBlock='';libNsBrand='';libSubFilter='all';renderLibView();}
});
$('libNsFilters')?.addEventListener('change',e=>{
 const id=e.target.id;
 if(id==='libNsDeptSel'){libNsDept=e.target.value;libNsDist='';libNsBlock='';libSubFilter='all';}
 else if(id==='libNsDistSel'){libNsDist=e.target.value;libNsBlock='';libSubFilter='all';}
 else if(id==='libNsBlockSel'){libNsBlock=e.target.value;libSubFilter='all';}
 else if(id==='libNsBrandSel'){libNsBrand=e.target.value;libSubFilter='all';}
 else return;
 _libNsLastFocusId=id;
 renderLibView();
});
let _libPage=1, _libPageMeta=null, _libQueryTimer=null;
$('btnLibSearch').onclick=()=>{libSubFilter=$('libChapFilter')?.value||'all';renderLibView();};
$('libQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();libSubFilter=$('libChapFilter')?.value||'all';renderLibView();}});
$('libQuery').addEventListener('input',()=>{
 clearTimeout(_libQueryTimer);
 _libQueryTimer=setTimeout(()=>{
  if(ACTIVE_VIEW==='hsr'&&libMode!=='local'){ libSubFilter=$('libChapFilter')?.value||'all'; renderLibView(); }
 },320);
});
let libTray=[];
const isInLibTray=r=>libTray.some(x=>x.item_no===r.item_no&&(x.source||'')===(r.source||''));
window.isInLibTray=isInLibTray;
window.toggleLibTrayItem=r=>{
 if(!r) return;
 if(isInLibTray(r)) libTray=libTray.filter(x=>!(x.item_no===r.item_no&&(x.source||'')===(r.source||'')));
 else libTray.push(r);
 renderLibTray();
 renderLibView({skipFetch:true});
};
$('btnLibCompare')?.addEventListener('click',()=>window.openHsrCompare?.(libTray,'lib'));
function renderLibTray(){
 const p=curProj(), hasProj=!!p, hasItems=libTray.length>0;
 if($('libTrayCount')) $('libTrayCount').textContent=libTray.length;
 if($('libTrayBox')) $('libTrayBox').classList.toggle('has-items',hasItems);
 if($('libTrayHint')) $('libTrayHint').style.display=hasItems?'none':'';
 if($('btnClearLibTray')) $('btnClearLibTray').style.display=hasItems?'':'none';
 if($('btnLibCompare')) $('btnLibCompare').style.display=(libTray.length>=2&&libTray.length<=4)?'inline-flex':'none';
 if($('libCmpCnt')) $('libCmpCnt').textContent=libTray.length;
 const badge=$('libTrayProjBadge');
 if(badge){
  badge.className=`pill ${hasProj?'pill-blue':'pill-gray'}`;
  badge.innerHTML=hasProj
   ? `<span class="material-icons" style="font-size:13px;vertical-align:-2px;margin-right:3px;">folder</span>${esc(p.meta?.work||'Untitled Project')}`
   : 'No Project Selected';
 }
 const tgtWrap=$('libTrayTargetWrap');
 if(tgtWrap) tgtWrap.style.display=hasProj?'inline-flex':'none';
 const tgtSel=$('libAddTarget'), subSel=$('libEstSubTarget'), subWrap=$('libEstSubTargetWrap');
 if(hasProj && tgtSel && subSel){
  if(typeof upgradeSearchableSelect==='function') upgradeSearchableSelect(tgtSel);
  if(typeof syncSearchableSelect==='function') syncSearchableSelect(tgtSel);
  const tgt=tgtSel.value||'estimate';
  const comps=p.estimate?.components||[];
  const subOpts=[];
  comps.forEach((mc,mi)=>(mc.subs||[]).forEach((sc,si)=>subOpts.push({v:`${mi}:${si}`,l:`${mc.name||'Main'} › ${sc.name||'Sub'}`})));
  if(tgt==='estimate' && subOpts.length>1){
   const prevSub=subSel.value;
   subSel.innerHTML=subOpts.map(o=>`<option value="${o.v}">${esc(o.l)}</option>`).join('');
   if(subOpts.some(o=>o.v===prevSub)) subSel.value=prevSub;
   if(typeof upgradeSearchableSelect==='function') upgradeSearchableSelect(subSel);
   if(typeof syncSearchableSelect==='function') syncSearchableSelect(subSel);
   if(subWrap) subWrap.style.display='';
   else (subSel._ssWrap||subSel).style.display='';
  }else{
   if(subWrap) subWrap.style.display='none';
   else (subSel._ssWrap||subSel).style.display='none';
  }
 }
 if($('btnAddLibTrayToProj')) $('btnAddLibTrayToProj').disabled=!hasProj||!hasItems;
 const trayEl=$('libTray');
 if(trayEl){
  trayEl.style.display=hasItems?'flex':'none';
  trayEl.innerHTML=hasItems?libTray.map((r,i)=>`<div class="lib-tray-chip" title="${esc(r.description||'')}">
   <b>${esc(r.item_no)}</b>
   <button type="button" class="lib-tray-chip-x" title="Remove from selection" onclick="window.removeLibTrayAt(${i})">×</button>
  </div>`).join(''):'';
 }
}
window.renderLibTray=renderLibTray;
window.removeLibTrayAt=i=>{
 libTray.splice(i,1);
 renderLibTray();
 renderLibView({skipFetch:true});
};
$('btnClearLibTray')?.addEventListener('click',()=>{
 libTray=[];
 renderLibTray();
 renderLibView({skipFetch:true});
});
$('libAddTarget')?.addEventListener('change',()=>renderLibTray());
$('btnAddLibTrayToProj')?.addEventListener('click',()=>{
 const p=curProj();
 if(!p){toast('Select or open a Project first');return;}
 if(!libTray.length){toast('Select at least one row to add');return;}
 const tgt=$('libAddTarget')?.value||'estimate';
 const [miStr,siStr]=($('libEstSubTarget')?.value||'0:0').split(':');
 const mi=parseInt(miStr,10)||0, si=parseInt(siStr,10)||0;
 let added=0;
 libTray.forEach(r=>{
  if(typeof appendCatalogItemToProject==='function' && appendCatalogItemToProject(r,tgt,p,{mi,si})) added++;
 });
 const tgtLbl=tgt==='dnit'?'DNIT':(tgt==='bill'?'Bill':'Detailed Estimate');
 libTray=[];
 saveProjectsLocal();
 renderAll();
 renderLibTray();
 renderLibView({skipFetch:true});
 toast(`Added ${added} item(s) to ${tgtLbl} of "${p.meta?.work||'Untitled Project'}"!`);
});
$('libResultsWrap')?.addEventListener('click',e=>{
 if(e.target.closest('button')||e.target.closest('.hsr-grp-row')) return;
 const tr=e.target.closest('.hsr-pick-row'); if(!tr) return;
 const idx=+tr.dataset.hi, r=(window._libList||[])[idx]; if(!r) return;
 if(isInLibTray(r)){
  libTray=libTray.filter(x=>!(x.item_no===r.item_no&&(x.source||'')===(r.source||'')));
  tr.classList.remove('is-selected');
 }else{
  libTray.push(r);
  tr.classList.add('is-selected');
 }
 renderLibTray();
});
function renderLibRail(title, buckets, totalCnt){
 const rail=$('libSideRail'); if(!rail)return;
 const mkBtn=(k,lbl,cnt)=>`<button type="button" class="lib-rail-item ${libSubFilter===k?'on':''}" data-lrf="${esc(k)}"><span>${esc(lbl)}</span><span class="lib-rail-cnt">${cnt}</span></button>`;
 rail.innerHTML=`<div class="lib-rail-hdr">${esc(title)}</div>`+mkBtn('all','All Results',totalCnt)+buckets.map(b=>mkBtn(b.k,b.l,b.c)).join('');
 rail.onclick=e=>{
  const b=e.target.closest('[data-lrf]'); if(!b)return;
  libSubFilter=b.dataset.lrf;
  if(libMode==='hsr' && $('libChapFilter')){
   $('libChapFilter').value=(libSubFilter==='all'||libSubFilter==='Other')?'':libSubFilter;
   $('libChapFilter')._ssSync?.();
  }
  renderLibView({skipFetch:true});
 };
}
window.deleteNsLibItem=code=>{
 const used=typeof findProjectsUsingNsCode==='function'?findProjectsUsingNsCode(code):[];
 if(used.length){toast(`Cannot delete ${code}: in use in ${used[0]}`);return;}
 if(typeof deleteLocalNsLib==='function') deleteLocalNsLib(code);
 libTray=libTray.filter(x=>x.item_no!==code);
 renderLibView();
 toast(`Removed ${code} from NS Library`);
};
window.renderLibView=async(opts={})=>{
 const el=$('libResultsWrap'), q=($('libQuery')?.value||'').trim(); if(!el)return;
 const terms=typeof parseHsrSearchTerms==='function'?parseHsrSearchTerms(q):(q?[q]:[]);
 syncLibDbUI();
 renderLibTray();
 if(!opts.skipFetch) el.innerHTML=renderSkeletonRows(5,'list');
 if(libMode==='ns'){
  const allRows=opts.skipFetch&&window._libNsRowsCache?window._libNsRowsCache:await searchNsDatabase(q,terms);
  window._libNsRowsCache=allRows;
  const fBar=$('libNsFilters');
  if(fBar && typeof buildNsFiltersBar==='function'){
   const focusId=_libNsLastFocusId; _libNsLastFocusId='';
   buildNsFiltersBar(fBar,allRows,{scope:libNsScope,dept:libNsDept,district:libNsDist,block:libNsBlock,brand:libNsBrand},{
    scopeAttr:'data-lnsscope',
    ids:{dept:'libNsDeptSel',dist:'libNsDistSel',block:'libNsBlockSel',brand:'libNsBrandSel',reset:'btnLibNsReset'},
    extraHtml:'<button type="button" class="btn btn-primary btn-sm" onclick="openNsCreateModal(undefined,undefined)"><span class="material-icons" style="font-size:15px;">add_circle</span> Create NS Item</button>',
    focusId
   });
  }
  const filteredRows=await searchNsDatabase(q,terms,{scope:libNsScope,dept:libNsDept,district:libNsDist,block:libNsBlock,brand:libNsBrand});
  const catCounts={}; filteredRows.forEach(r=>{const c=r.category||'Uncategorized';catCounts[c]=(catCounts[c]||0)+1;});
  const buckets=Object.entries(catCounts).map(([k,c])=>({k,l:k,c}));
  renderLibRail('NS Categories',buckets,filteredRows.length);
  const shown=libSubFilter==='all'?filteredRows:filteredRows.filter(r=>(r.category||'Uncategorized')===libSubFilter);
  const {sorted,versionsMap,sibMap}=buildHsrDisplayGroups(shown,false);
  window._libVersionsMap=versionsMap; window._libList=sorted;
  el.innerHTML=sorted.length
   ? renderHsrNsTableHtml({
      sorted,isNsMode:true,terms,versionsMap,sibMap,mapScope:'lib',
      rowClass:'hsr-pick-row',isSelectedFn:isInLibTray,
      extraTdFn:r=>{
       const idx=allRows.indexOf(r);
       const used=typeof findProjectsUsingNsCode==='function'?findProjectsUsingNsCode(r.item_no):[];
       const isPersonal=r.scope==='personal'||!r.fromCloud;
       const delDisabled=used.length||!isPersonal;
       const delTitle=used.length?`In use in ${used[0]}`:(!isPersonal?'Shared NS Library entry':'Delete from Personal NS Library');
       return `<button type="button" class="hsr-act-ic" title="Edit NS Item" aria-label="Edit NS Item" onclick="event.stopPropagation();openNsCreateModal(undefined,undefined,window._libNsRowsCache[${idx}])"><span class="material-icons">edit</span></button><button type="button" class="hsr-act-ic" style="color:var(--danger);" ${delDisabled?`disabled title="${esc(delTitle)}"`:`title="${esc(delTitle)}"`} onclick="event.stopPropagation();deleteNsLibItem('${esc(r.item_no)}')"><span class="material-icons">close</span></button>`;
      }
     })
   : renderEmptyState({icon:'add_box',title:'No Matching NS Items Found',subtitle:'Adjust your Department / District / Block / Brand filters or create a new Personal or Shared NS item.',ctaLabel:'+ Create NS Item',ctaOnclick:'openNsCreateModal(undefined,undefined)'});
  window.updateHsrPagBar?.('libPagBar',null,0,'window.loadMoreLib');
  return;
 }
 if(typeof loadHsrChapterMeta==='function') await loadHsrChapterMeta();
 const ch=$('libChapFilter')?.value||'';
 if(!opts.skipFetch){
  _libLastQuery=q;
  _libPage=opts.appendPage?(_libPage+1):1;
  let rows=[];
  if(typeof fetchHsrSearchRows==='function'){
   try{ rows=await fetchHsrSearchRows(q,ch,terms,{page:_libPage,pageSize:35}); }catch(_){}
  }
  _libPageMeta=rows._meta||null;
  if(opts.appendPage){
   const seen=new Set((window._libRawResults||[]).map(r=>r.item_no+'|'+(r.source||'')));
   rows.forEach(r=>{const k=r.item_no+'|'+(r.source||'');if(!seen.has(k)){seen.add(k);window._libRawResults.push(r);}});
  } else {
   window._libRawResults=rows;
   if(typeof refreshHsrChapSelectOptions==='function') refreshHsrChapSelectOptions(rows.length?rows:null,$('libChapFilter'));
  }
 }
 const rawSorted=typeof sortHsrList==='function'?sortHsrList(window._libRawResults||[],terms[0]||q):(window._libRawResults||[]);
 const allGrouped=buildHsrDisplayGroups(rawSorted,true);
 const chCounts={};
 allGrouped.sorted.forEach(r=>{const c=(String(r.item_no||'').match(/^(\d+)\./)?.[1])||'Other';chCounts[c]=(chCounts[c]||0)+1;});
 const buckets=Object.keys(chCounts).sort((a,b)=>(+a||999)-(+b||999)).map(k=>{
  const m=typeof getHsrChapterMeta==='function'?getHsrChapterMeta(k):{name:`Chapter ${k}`};
  return {k,l:k==='Other'?'Other':`${k}. ${m.name}`,c:chCounts[k]};
 });
 renderLibRail('Chapters in Results',buckets,allGrouped.sorted.length);
 const activeChap=libSubFilter!=='all'?libSubFilter:ch;
 const filteredSorted=activeChap
  ? allGrouped.sorted.filter(r=>((String(r.item_no||'').match(/^(\d+)\./)?.[1])||String(r.chapter||'Other'))===activeChap)
  : allGrouped.sorted;
 const shown=filteredSorted;
 const disp=buildHsrDisplayGroups(shown,true);
 window._libVersionsMap=allGrouped.versionsMap;
 window._libList=shown;
 const paintHsr=()=>{
  el.innerHTML=shown.length
   ? renderHsrNsTableHtml({
      sorted:shown,isNsMode:false,terms,versionsMap:allGrouped.versionsMap,sibMap:disp.sibMap,parentPrefixes:disp.parentPrefixes,mapScope:'lib',
      rowClass:'hsr-pick-row',isSelectedFn:isInLibTray
     })
   : renderEmptyState({icon:'menu_book',title:'No Matching HSR Items',subtitle:'Pick a Chapter or search by HSR code (e.g. 4.14.1) or specs (e.g. 12mm plaster 1:4, M25 concrete).'});
  window.updateHsrPagBar?.('libPagBar',_libPageMeta,shown.length,'window.loadMoreLib');
 };
 paintHsr();
 if(!opts.skipFetch && shown.length && typeof hydrateHsrSearchRates==='function'){
  await hydrateHsrSearchRates(shown);
  paintHsr();
 }
};
window.loadMoreLib=()=>{
 if(!_libPageMeta?.hasMore) return;
 window.renderLibView({appendPage:true});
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
 if(!sbClient) throw new Error('Unable to connect. Please check your internet and refresh.');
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
function isAllowlistedEmbedUrl(url){
 try{
  const h=new URL(String(url||'')).hostname.toLowerCase();
  return h==='drive.google.com'||h==='docs.google.com'||/\.gov\.in$/i.test(h)||/\.nic\.in$/i.test(h);
 }catch(_){return false;}
}
window.previewPwdDoc=async(docId,btnEl)=>{
 const old=btnEl?btnEl.innerHTML:'';
 if(btnEl){btnEl.disabled=true;btnEl.textContent='Loading...';}
 try{
  const {url,doc}=await resolvePwdDocUrl(docId);
  const safeUrl=safeHttpUrl(url);
  if(!safeUrl) throw new Error('Invalid document URL.');
  if(!isAllowlistedEmbedUrl(safeUrl)){
   window.open(safeUrl,'_blank','noopener,noreferrer');
   toast('Opened external link safely in a new tab');
   return;
  }
  docPrevCurrentUrl=safeUrl;
  if($('docPrevTitle')) $('docPrevTitle').textContent=doc?.title||doc?.name||'Document Preview';
  const dt=doc?.issue_date?fmtDMY(String(doc.issue_date).slice(0,10)):(doc?.created_at?fmtDMY(String(doc.created_at).slice(0,10)):'');
  if($('docPrevMeta')) $('docPrevMeta').textContent=[doc?.category,doc?.department,doc?.reference_no?`Ref: ${doc.reference_no}`:'',dt].filter(Boolean).join(' • ');
  if($('btnDocPrevExt')) $('btnDocPrevExt').href=safeUrl;
  if($('docPrevFrame')){
   if(typeof window.setIframeSrcNoHistory==='function') window.setIframeSrcNoHistory($('docPrevFrame'),toEmbedPreviewUrl(safeUrl),true);
   else $('docPrevFrame').src=toEmbedPreviewUrl(safeUrl);
  }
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
 if($('docPrevFrame')){
  if(typeof window.setIframeSrcNoHistory==='function') window.setIframeSrcNoHistory($('docPrevFrame'),'about:blank',true);
  else $('docPrevFrame').src='about:blank';
 }
});

let DOCS_VIEW_MODE=localStorage.getItem('cm_docs_view_mode')||'tiles';
let docsReportTargetId=null;
const getDocSource=d=>String(d?.source_type||'official').toLowerCase()==='community'?'community':'official';
const getDocStatus=d=>String(d?.status||'active').toLowerCase();
const getDocCatCls=cat=>/drawing|plan|design/i.test(cat)?'is-drg':(/schedule|hsr|rate/i.test(cat)?'is-rate':'is-cir');
const isMissingDocRpcErr=err=>{
 const c=String(err?.code||''), m=String(err?.message||'');
 return c==='42883'||c==='PGRST202'||c==='42703'||c==='42P01'||/does not exist|could not find the function|column/i.test(m);
};
function fmtDocDate(raw){
 if(!raw) return '—';
 const s=String(raw).slice(0,10);
 const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(m){
  const dt=new Date(+m[1],+m[2]-1,+m[3]);
  if(!isNaN(dt.getTime())) return dt.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
 }
 return fmtDMY(s)||'—';
}
function getDocCreatorAccess(d){
 const uid=sbSession?.user?.id||'';
 const isMine=getDocSource(d)==='community'&&!!uid&&String(d.submitted_by_uid||'')===String(uid);
 const st=getDocStatus(d);
 const isLocked=isMine&&(st==='under_review'||st==='flagged_hidden'||st==='removed'||(+d.report_count||0)>0);
 return {isMine,isLocked,canModify:isMine&&!isLocked};
}
function renderDocCardHtml(d){
 const title=d.title||d.name||'Untitled Document';
 const cat=d.category||'Circular';
 const src=getDocSource(d);
 const st=getDocStatus(d);
 const sum=getDocSummary(d);
 const dtTxt=fmtDocDate(d.issue_date||d.created_at||'');
 const grp=String(d.doc_group||'').trim();
 const dist=String(d.district||'').trim();
 const byName=String(d.submitted_by_name||'').trim();
 const metaParts=[d.reference_no,d.department,dist,src==='community'&&byName?`Shared by ${byName}`:''].filter(Boolean).map(x=>esc(x));
 const metaLine=metaParts.join(' • ');
 const srcBadge=src==='official'
  ?`<span class="doc-src-pill is-off" title="Verified Official Reference"><span class="material-icons">verified</span>Official</span>`
  :`<span class="doc-src-pill is-comm" title="Community-shared link"><span class="material-icons">groups</span>Community</span>`;
 const access=getDocCreatorAccess(d);
 const reviewBadge=st==='under_review'
  ?`<span class="pill pill-amber" style="font-size:9.5px;padding:1px 6px;display:inline-flex;align-items:center;gap:2px;" title="${access.isMine?'Locked while under Admin review — edit &amp; delete disabled':'Reported — under Admin review'}"><span class="material-icons" style="font-size:10.5px;">${access.isMine?'lock':'hourglass_top'}</span>${access.isMine?'Locked (Review)':'Under Review'}</span>`:'';
 const safeId=esc(d.id);
 const creatorBtns=access.isMine
  ?(access.canModify
    ?`<button type="button" class="doc-ref-ic-btn" onclick="openDocEditModal('${safeId}')" title="Edit your shared document" aria-label="Edit Document"><span class="material-icons">edit</span></button><button type="button" class="doc-ref-ic-btn is-flag" onclick="deleteMyCommunityDoc('${safeId}')" title="Delete your shared document" aria-label="Delete Document"><span class="material-icons">delete_outline</span></button>`
    :`<button type="button" class="doc-ref-ic-btn is-locked" disabled title="Locked — cannot edit while under admin review" aria-label="Edit locked"><span class="material-icons">lock</span></button>`)
  :'';
 return `<article class="doc-ref-card" role="button" tabindex="0" onclick="openPwdDoc('${safeId}',this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openPwdDoc('${safeId}',this);}">
  <div class="doc-ref-body">
   <div class="doc-ref-top">
    <div class="doc-ref-badges">
     <span class="doc-ref-cat ${getDocCatCls(cat)}">${esc(cat)}</span>
     ${srcBadge}
     ${reviewBadge}
    </div>
    <div class="doc-ref-right">
     <span class="doc-ref-date mono">${esc(dtTxt)}</span>
     <div class="doc-ref-acts" onclick="event.stopPropagation();">
      ${creatorBtns}
      <button type="button" class="doc-ref-ic-btn" onclick="copyPwdDocLink('${safeId}')" title="Copy document link" aria-label="Copy Link"><span class="material-icons">link</span></button>
      ${access.isMine?'':`<button type="button" class="doc-ref-ic-btn is-flag" onclick="openDocReportModal('${safeId}')" title="Report broken, outdated or unsafe link" aria-label="Report"><span class="material-icons">flag</span></button>`}
     </div>
    </div>
   </div>
   <h3 class="doc-ref-title"><span>${esc(title)}</span><span class="material-icons doc-ref-ext-ic" aria-hidden="true">open_in_new</span></h3>
   ${grp?`<div class="doc-grp-pill" title="Drawing Set / Collection"><span class="material-icons">folder_special</span><span>${esc(grp)}</span></div>`:''}
   ${metaLine?`<div class="doc-ref-meta">${metaLine}</div>`:''}
   ${sum?`<p class="doc-ref-desc">${esc(sum)}</p>`:''}
  </div>
 </article>`;
}
function syncDocGroupDatalist(){
 const dl=$('docGroupList'); if(!dl) return;
 const defaults=['PHC Building Standard Drawings','Anganwadi Centre Drawings','School Building Drawings','Community Centre / Chaupal Drawings','HSR 2021 & Amendments','Plinth Area Rate Circulars'];
 const fromDocs=docsHubCache.map(d=>String(d.doc_group||'').trim()).filter(Boolean);
 const uniq=[...new Set([...fromDocs,...defaults])];
 dl.innerHTML=uniq.map(g=>`<option value="${esc(g)}">`).join('');
}
$('docsViewToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('button[data-dview]'); if(!b) return;
 DOCS_VIEW_MODE=['tiles','grouped','table'].includes(b.dataset.dview)?b.dataset.dview:'tiles';
 try{localStorage.setItem('cm_docs_view_mode',DOCS_VIEW_MODE);}catch(_){}
 renderDocsHub();
});
function renderDocsHub(){
 const el=$('docsHubList'); if(!el)return;
 const q=($('docsSearch')?.value||'').trim().toLowerCase();
 const srcFlt=$('docsSourceFilter')?.value||'all';
 const dept=$('docsDeptFilter')?.value||'all';
 const sort=$('docsSortSel')?.value||'newest';
 $('docsViewToggle')?.querySelectorAll('button[data-dview]').forEach(b=>b.classList.toggle('on',b.dataset.dview===DOCS_VIEW_MODE));

 // Hide auto-hidden / removed docs from the public hub
 const visibleBase=docsHubCache.filter(d=>{
  const st=getDocStatus(d);
  return st!=='flagged_hidden' && st!=='removed';
 });
 syncDocGroupDatalist();

 const catCounts=new Map();
 visibleBase.forEach(d=>{const c=d.category||'Circular';catCounts.set(c,(catCounts.get(c)||0)+1);});
 const cats=[...catCounts.keys()].sort((a,b)=>a.localeCompare(b));
 if($('docsCatChips')){
  $('docsCatChips').innerHTML=[{k:'all',l:`All (${visibleBase.length})`},...cats.map(c=>({k:c,l:`${c} (${catCounts.get(c)})`}))].map(x=>`<button type="button" class="f-chip ${docsHubCat===x.k?'on':''}" onclick="docsHubCat='${escJsAttr(x.k)}';renderDocsHub();">${esc(x.l)}</button>`).join('');
 }
 if($('docsSourceFilter')){
  if(typeof upgradeSearchableSelect==='function') upgradeSearchableSelect($('docsSourceFilter'));
  if(typeof syncSearchableSelect==='function') syncSearchableSelect($('docsSourceFilter'));
 }
 if($('docsDeptFilter')){
  const depts=[...new Set(visibleBase.map(d=>String(d.department||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const curD=$('docsDeptFilter').value||'all';
  $('docsDeptFilter').innerHTML=`<option value="all">All Departments</option>`+depts.map(dp=>`<option value="${esc(dp)}" ${dp===curD?'selected':''}>${esc(dp)}</option>`).join('');
  if(typeof upgradeSearchableSelect==='function') upgradeSearchableSelect($('docsDeptFilter'));
  if(typeof syncSearchableSelect==='function') syncSearchableSelect($('docsDeptFilter'));
 }
 if($('docsSortSel')){
  if(typeof upgradeSearchableSelect==='function') upgradeSearchableSelect($('docsSortSel'));
  if(typeof syncSearchableSelect==='function') syncSearchableSelect($('docsSortSel'));
 }

 const rows=visibleBase.filter(d=>{
  if(srcFlt!=='all' && getDocSource(d)!==srcFlt) return false;
  if(docsHubCat!=='all' && (d.category||'Circular')!==docsHubCat) return false;
  if(dept!=='all' && String(d.department||'').trim()!==dept) return false;
  if(q){
   const hay=[d.title,d.name,d.category,d.doc_group,d.department,d.district,d.reference_no,d.submitted_by_name,getDocSummary(d)].filter(Boolean).join(' ').toLowerCase();
   if(!hay.includes(q)) return false;
  }
  return true;
 }).sort((a,b)=>{
  if(sort==='title') return String(a.title||a.name||'').localeCompare(String(b.title||b.name||''));
  if(sort==='category') return String(a.category||'').localeCompare(String(b.category||''))||String(a.title||'').localeCompare(String(b.title||''));
  if(sort==='group') return String(a.doc_group||a.category||'').localeCompare(String(b.doc_group||b.category||''))||String(a.title||'').localeCompare(String(b.title||''));
  const da=new Date(a.issue_date||a.created_at||0).getTime(), db=new Date(b.issue_date||b.created_at||0).getTime();
  return db-da;
 });

 if($('docsCountPill')) $('docsCountPill').textContent=`${rows.length} doc${rows.length===1?'':'s'}`;
 if(!rows.length){
  el.className='docs-grid';
  el.innerHTML='<div style="grid-column:1/-1;">'+renderEmptyState({icon:'folder_shared',title:'No Matching Documents',subtitle:'Try clearing your filters, or click "+ Share Link" to contribute a useful drawing set or circular.',ctaLabel:'Share Document Link',ctaOnclick:'openDocShareModal()'})+'</div>';
  return;
 }
 if(DOCS_VIEW_MODE==='grouped'){
  el.className='docs-group-stack';
  const buckets=new Map();
  rows.forEach(d=>{
   const gKey=String(d.doc_group||'').trim()||`General • ${d.category||'Circular'}`;
   if(!buckets.has(gKey)) buckets.set(gKey,[]);
   buckets.get(gKey).push(d);
  });
  const sortedGroups=[...buckets.entries()].sort((a,b)=>{
   const aGen=a[0].startsWith('General • '), bGen=b[0].startsWith('General • ');
   if(aGen!==bGen) return aGen?1:-1;
   return a[0].localeCompare(b[0]);
  });
  el.innerHTML=sortedGroups.map(([gName,items])=>`<details open class="docs-group-box">
   <summary class="docs-group-hdr">
    <span style="display:inline-flex;align-items:center;gap:7px;"><span class="material-icons" style="font-size:18px;color:var(--primary);">${gName.startsWith('General • ')?'folder':'folder_special'}</span>${esc(gName)}</span>
    <span class="pill pill-gray mono" style="font-size:10.5px;">${items.length} item${items.length===1?'':'s'}</span>
   </summary>
   <div class="docs-group-body"><div class="docs-grid">${items.map(renderDocCardHtml).join('')}</div></div>
  </details>`).join('');
  return;
 }
 if(DOCS_VIEW_MODE==='table'){
  el.className='docs-tbl-wrap';
  el.innerHTML=`<table class="std docs-tbl">
   <thead><tr><th>Document &amp; Set</th><th style="width:136px;">Category</th><th style="width:100px;">Source</th><th style="width:140px;">Dept / District</th><th style="width:102px;">Issued</th><th class="r" style="width:112px;">Actions</th></tr></thead>
   <tbody>${rows.map(d=>{
    const title=d.title||d.name||'Untitled Document';
    const cat=d.category||'Circular';
    const src=getDocSource(d);
    const grp=String(d.doc_group||'').trim();
    const dtTxt=fmtDocDate(d.issue_date||d.created_at||'');
    const safeId=esc(d.id);
    const access=getDocCreatorAccess(d);
    const tblCreatorBtns=access.isMine
     ?(access.canModify
       ?`<button type="button" class="doc-ref-ic-btn" onclick="openDocEditModal('${safeId}')" title="Edit your document"><span class="material-icons">edit</span></button><button type="button" class="doc-ref-ic-btn is-flag" onclick="deleteMyCommunityDoc('${safeId}')" title="Delete your document"><span class="material-icons">delete_outline</span></button>`
       :`<button type="button" class="doc-ref-ic-btn is-locked" disabled title="Locked — under admin review"><span class="material-icons">lock</span></button>`)
     :'';
    return `<tr style="cursor:pointer;" onclick="openPwdDoc('${safeId}',this)">
     <td>
      <div class="doc-tbl-title">${esc(title)}</div>
      <div class="doc-tbl-sum">${[grp?`Set: ${grp}`:'',d.reference_no,src==='community'&&d.submitted_by_name?`By ${d.submitted_by_name}`:''].filter(Boolean).map(esc).join(' • ')||esc(getDocSummary(d))}</div>
     </td>
     <td><span class="doc-ref-cat ${getDocCatCls(cat)}">${esc(cat)}</span></td>
     <td>${src==='official'?'<span class="doc-src-pill is-off">Official</span>':'<span class="doc-src-pill is-comm">Community</span>'}${access.isLocked?'<div><span class="pill pill-amber" style="font-size:9px;padding:1px 5px;margin-top:2px;">Locked</span></div>':''}</td>
     <td class="mu" style="font-size:11.5px;">${[d.department,d.district].filter(Boolean).map(esc).join(' • ')||'—'}</td>
     <td class="mu mono" style="font-size:11px;white-space:nowrap;">${esc(dtTxt)}</td>
     <td class="r" style="white-space:nowrap;" onclick="event.stopPropagation();">
      <div class="doc-tbl-acts">
       ${tblCreatorBtns}
       <button type="button" class="doc-ref-ic-btn" onclick="copyPwdDocLink('${safeId}')" title="Copy Link"><span class="material-icons">link</span></button>
       ${access.isMine?'':`<button type="button" class="doc-ref-ic-btn is-flag" onclick="openDocReportModal('${safeId}')" title="Report"><span class="material-icons">flag</span></button>`}
      </div>
     </td>
    </tr>`;
   }).join('')}</tbody>
  </table>`;
  return;
 }
 el.className='docs-grid';
 el.innerHTML=rows.map(renderDocCardHtml).join('');
}

// Reusable Searchable Creatable Combobox for Share Document Modal (Category, Group, Dept)
const DOC_CUSTOM_LS_PREFIX='cm_doc_custom_';
const DOC_CAT_DEFAULTS=['Standard Drawings','PWD Circulars','Schedule of Rates','HEWP Guidelines','IS Codes','Forms & Formats','Tender & Specs'];
const DOC_DEPT_DEFAULTS=['Haryana PWD (B&R)','Development and Panchayat, Haryana','PHED Haryana','Irrigation & WRD Haryana','ULB / Municipal','HSVP / HSAMB','PWD (Electrical Wing)','Architecture Dept., Haryana'];
const DOC_GROUP_DEFAULTS=['PHC Building Standard Drawings','Anganwadi Centre Drawings','School Building Drawings','Community Centre / Chaupal Drawings','HSR 2021 & Amendments','Plinth Area Rate Circulars'];
const loadDocCustomList=k=>{try{const a=JSON.parse(localStorage.getItem(DOC_CUSTOM_LS_PREFIX+k)||'[]');return Array.isArray(a)?a:[];}catch(_){return [];}};
const saveDocCustomItem=(k,val)=>{
 const v=String(val||'').trim(); if(!v) return;
 const list=loadDocCustomList(k);
 if(!list.some(x=>x.toLowerCase()===v.toLowerCase())){list.push(v);try{localStorage.setItem(DOC_CUSTOM_LS_PREFIX+k,JSON.stringify(list));}catch(_){}}
};
function getDocComboOptions(kind){
 const seen=new Set(), out=[];
 const push=x=>{const v=String(x||'').trim();if(!v)return;const kl=v.toLowerCase();if(seen.has(kl))return;seen.add(kl);out.push(v);};
 if(kind==='cat'){
  DOC_CAT_DEFAULTS.forEach(push);
  docsHubCache.forEach(d=>push(d.category));
 } else if(kind==='dept'){
  DOC_DEPT_DEFAULTS.forEach(push);
  docsHubCache.forEach(d=>push(d.department));
 } else if(kind==='group'){
  docsHubCache.forEach(d=>push(d.doc_group));
  DOC_GROUP_DEFAULTS.forEach(push);
 }
 loadDocCustomList(kind).forEach(push);
 return out;
}
let _docComboInp=null, _docComboOpts=[], _docComboKb=0;
function getDocComboDrop(){
 let el=document.getElementById('docComboDrop');
 if(!el){
  el=document.createElement('div');
  el.id='docComboDrop';
  el.className='lr-unit-drop';
  el.style.zIndex='1250';
  el.style.display='none';
  document.body.appendChild(el);
  el.addEventListener('mousedown',e=>{
   const b=e.target.closest('[data-dcopt]'); if(!b||!_docComboInp) return;
   e.preventDefault();
   applyDocComboChoice(b.dataset.dcopt,b.dataset.dccreate==='1');
  });
 }
 return el;
}
function hideDocComboDrop(){const el=document.getElementById('docComboDrop');if(el)el.style.display='none';_docComboInp=null;_docComboOpts=[];}
function posDocComboDrop(inp,drop){
 const r=inp.getBoundingClientRect();
 const sb=window.innerHeight-r.bottom-10;
 const up=sb<150&&r.top>sb;
 drop.style.minWidth=`${Math.max(190,Math.round(r.width))}px`;
 drop.style.left=`${Math.min(window.innerWidth-Math.max(200,r.width)-8,Math.max(8,Math.round(r.left)))}px`;
 if(up){drop.style.top='auto';drop.style.bottom=`${Math.round(window.innerHeight-r.top+4)}px`;drop.style.maxHeight=`${Math.max(100,Math.min(220,r.top-14))}px`;}
 else{drop.style.bottom='auto';drop.style.top=`${Math.round(r.bottom+4)}px`;drop.style.maxHeight=`${Math.max(100,Math.min(220,sb))}px`;}
}
function renderDocComboDrop(inp){
 _docComboInp=inp;
 const kind=inp.dataset.docCombo;
 const raw=String(inp.value||'').trim(), q=raw.toLowerCase();
 const all=getDocComboOptions(kind);
 const matched=q?all.filter(x=>x.toLowerCase().includes(q)):all;
 const exact=raw&&all.some(x=>x.toLowerCase()===q);
 const opts=[];
 if(raw&&!exact) opts.push({val:raw,create:true});
 matched.forEach(x=>opts.push({val:x,create:false}));
 _docComboOpts=opts; _docComboKb=opts.length?0:-1;
 const drop=getDocComboDrop();
 drop.innerHTML=opts.length?opts.map((o,i)=>o.create
  ?`<button type="button" class="lr-unit-opt is-create${i===_docComboKb?' is-active':''}" data-dcopt="${esc(o.val)}" data-dccreate="1">+ Add new "${esc(o.val)}"</button>`
  :`<button type="button" class="lr-unit-opt${i===_docComboKb?' is-active':''}" data-dcopt="${esc(o.val)}" data-dccreate="0"><span>${esc(o.val)}</span>${o.val.toLowerCase()===q?'<span class="material-icons" style="font-size:14px;">check</span>':''}</button>`
 ).join(''):'<div class="mu" style="padding:8px 10px;font-size:11.5px;">Type to create new entry</div>';
 posDocComboDrop(inp,drop);
 drop.style.display='block';
}
function applyDocComboChoice(val,isCreate){
 if(!_docComboInp) return;
 const v=String(val||'').trim(), kind=_docComboInp.dataset.docCombo;
 if(v){if(isCreate)saveDocCustomItem(kind,v);_docComboInp.value=v;}
 hideDocComboDrop();
}
(function initDocComboListeners(){
 if(window._docComboBound) return; window._docComboBound=true;
 document.addEventListener('focusin',e=>{const i=e.target.closest?.('input[data-doc-combo]');if(i)renderDocComboDrop(i);});
 document.addEventListener('click',e=>{
  const i=e.target.closest?.('input[data-doc-combo]'); if(i){renderDocComboDrop(i);return;}
  const d=document.getElementById('docComboDrop'); if(d&&d.style.display!=='none'&&!d.contains(e.target))hideDocComboDrop();
 });
 document.addEventListener('input',e=>{const i=e.target.closest?.('input[data-doc-combo]');if(i)renderDocComboDrop(i);});
 document.addEventListener('keydown',e=>{
  if(!_docComboInp||e.target!==_docComboInp) return;
  const d=document.getElementById('docComboDrop'); if(!d||d.style.display==='none') return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   if(!_docComboOpts.length) return; e.preventDefault();
   _docComboKb=e.key==='ArrowDown'?(_docComboKb+1)%_docComboOpts.length:(_docComboKb<=0?_docComboOpts.length-1:_docComboKb-1);
   d.querySelectorAll('[data-dcopt]').forEach((b,i)=>{b.classList.toggle('is-active',i===_docComboKb);if(i===_docComboKb)b.scrollIntoView({block:'nearest'});});
  } else if(e.key==='Enter'){
   if(_docComboKb>=0&&_docComboOpts[_docComboKb]){e.preventDefault();const o=_docComboOpts[_docComboKb];applyDocComboChoice(o.val,o.create);}
  } else if(e.key==='Escape') hideDocComboDrop();
 });
})();

let dsShareMode='single';
let dsGroupRows=[{title:'',url:'',ref:''},{title:'',url:'',ref:''}];
function renderDsGroupRows(){
 const body=$('dsMultiLinksBody'); if(!body) return;
 body.innerHTML=dsGroupRows.map((row,i)=>`<tr>
  <td class="c mono mu">${i+1}</td>
  <td><input data-dsri="${i}" data-dsrf="title" value="${esc(row.title)}" placeholder="${i===0?'e.g. Ground Floor Arch. Plan':'e.g. Foundation / Structural Plan'}" style="padding:4px 7px;font-size:11.5px;"></td>
  <td><input data-dsri="${i}" data-dsrf="url" type="url" value="${esc(row.url)}" placeholder="https://drive.google.com/..." style="padding:4px 7px;font-size:11.5px;"></td>
  <td><input data-dsri="${i}" data-dsrf="ref" value="${esc(row.ref)}" placeholder="A-0${i+1}" style="padding:4px 7px;font-size:11.5px;"></td>
  <td class="c"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;color:var(--danger);" onclick="window._dsRemoveLinkRow(${i})" title="Remove row">×</button></td>
 </tr>`).join('');
}
window._dsRemoveLinkRow=idx=>{
 if(dsGroupRows.length<=1){dsGroupRows=[{title:'',url:'',ref:''}];}
 else dsGroupRows.splice(idx,1);
 renderDsGroupRows();
};
$('dsMultiLinksBody')?.addEventListener('input',e=>{
 const i=e.target.dataset?.dsri, f=e.target.dataset?.dsrf;
 if(i!==undefined&&f&&dsGroupRows[+i]) dsGroupRows[+i][f]=e.target.value;
});
$('dsMultiLinksBody')?.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.dataset?.dsrf==='ref'&&+e.target.dataset.dsri===dsGroupRows.length-1){
  e.preventDefault();
  dsGroupRows.push({title:'',url:'',ref:''});
  renderDsGroupRows();
  setTimeout(()=>{const inps=$('dsMultiLinksBody')?.querySelectorAll(`input[data-dsri="${dsGroupRows.length-1}"][data-dsrf="title"]`);inps?.[0]?.focus();},20);
 }
});
$('btnDsAddLinkRow')?.addEventListener('click',()=>{dsGroupRows.push({title:'',url:'',ref:''});renderDsGroupRows();});

function setDsShareMode(mode){
 dsShareMode=mode==='group'?'group':'single';
 $('dsModeToggle')?.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.dsmode===dsShareMode));
 if($('dsSingleWrap')) $('dsSingleWrap').style.display=dsShareMode==='single'?'grid':'none';
 if($('dsMultiLinksWrap')) $('dsMultiLinksWrap').style.display=dsShareMode==='group'?'block':'none';
 if($('dsGroupLbl')) $('dsGroupLbl').textContent=dsShareMode==='group'?'Group / Drawing Set Name *':'Group / Drawing Set (opt.)';
 if($('btnDocShareSaveLbl')) $('btnDocShareSaveLbl').textContent=dsShareMode==='group'?'Share Document Group':'Share Document';
 if(dsShareMode==='group') renderDsGroupRows();
}
$('dsModeToggle')?.addEventListener('click',e=>{const b=e.target.closest('[data-dsmode]');if(b)setDsShareMode(b.dataset.dsmode);});

function populateDsDistrictSelect(curVal){
 const sel=$('dsDistrict'); if(!sel) return;
 const list=Array.isArray(window.HARYANA_25_REGIONS)&&window.HARYANA_25_REGIONS.length
  ?window.HARYANA_25_REGIONS
  :['Ambala','Bhiwani','Chandigarh','Charkhi Dadri','Delhi','Faridabad','Fatehabad','Gurugram','Hansi','Hisar','Jhajjar','Jind','Kaithal','Karnal','Kurukshetra','Mahendragarh','Nuh','Palwal','Panchkula','Panipat','Rewari','Rohtak','Sirsa','Sonipat','Yamunanagar'];
 if(sel.dataset.dsPop!=='1'){
  sel.innerHTML=`<option value="">All Haryana / State-wide</option>`+list.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');
  sel.dataset.dsPop='1';
 }
 sel.value=curVal||'';
 if(typeof upgradeSearchableSelect==='function') upgradeSearchableSelect(sel);
 if(typeof syncSearchableSelect==='function') syncSearchableSelect(sel);
}
function syncDsAttrPreview(){
 const pr=typeof PREFS==='object'&&PREFS?PREFS:{};
 const name=(sbSession?.user?.user_metadata?.full_name||pr.name||'').trim();
 const show=!!$('dsShowName')?.checked && !!name;
 const av=$('dsAttrAv'), pv=$('dsAttrPreview');
 if(av){
  if(show){
   const parts=name.split(/\s+/).filter(Boolean);
   av.textContent=(parts.length>1?(parts[0][0]+parts[parts.length-1][0]):name.slice(0,2)).toUpperCase();
   av.classList.remove('is-anon');
  } else {
   av.textContent='?';
   av.classList.add('is-anon');
  }
 }
 if(pv) pv.textContent=show?`Shared by ${name}`:(name?'Shared Anonymously (your name stays hidden)':'Shared Anonymously');
}
$('dsShowName')?.addEventListener('change',syncDsAttrPreview);

let _dsEditDocId=null;
window.openDocShareModal=()=>{
 if(!sbSession?.user){toast('Sign in to share a document with the community');return;}
 _dsEditDocId=null;
 if($('dsModalIcon')) $('dsModalIcon').textContent='add_link';
 if($('dsModalTitle')) $('dsModalTitle').textContent='Share Document with Community';
 if($('btnDocShareSaveLbl')) $('btnDocShareSaveLbl').textContent='Share Document';
 if($('dsModeBar')) $('dsModeBar').style.display='flex';
 const pr=typeof PREFS==='object'&&PREFS?PREFS:{};
 const name=(sbSession.user.user_metadata?.full_name||pr.name||'').trim();
 if($('dsTitle')) $('dsTitle').value='';
 if($('dsCat')) $('dsCat').value='Standard Drawings';
 if($('dsGroup')) $('dsGroup').value='';
 if($('dsUrl')) $('dsUrl').value='';
 if($('dsDept')) $('dsDept').value=pr.dept||'Haryana PWD (B&R)';
 populateDsDistrictSelect(pr.district||'');
 if($('dsRef')) $('dsRef').value='';
 if($('dsDate')) $('dsDate').value='';
 if($('dsDesc')) $('dsDesc').value='';
 if($('dsShowName')) $('dsShowName').checked=!!name;
 dsGroupRows=[{title:'',url:'',ref:''},{title:'',url:'',ref:''}];
 setDsShareMode('single');
 syncDsAttrPreview();
 if($('docShareSqlNotice')) $('docShareSqlNotice').style.display='none';
 syncDocGroupDatalist();
 $('docShareModal')?.classList.add('open');
};
window.openDocEditModal=docId=>{
 const d=docsHubCache.find(x=>String(x.id)===String(docId)); if(!d) return;
 const access=getDocCreatorAccess(d);
 if(!access.isMine){toast('Only the creator can edit this document');return;}
 if(access.isLocked){toast('This document is under admin review and cannot be edited right now.');return;}
 _dsEditDocId=String(d.id);
 if($('dsModalIcon')) $('dsModalIcon').textContent='edit';
 if($('dsModalTitle')) $('dsModalTitle').textContent='Edit Shared Document';
 if($('btnDocShareSaveLbl')) $('btnDocShareSaveLbl').textContent='Save Changes';
 if($('dsModeBar')) $('dsModeBar').style.display='none';
 setDsShareMode('single');
 if($('dsTitle')) $('dsTitle').value=d.title||d.name||'';
 if($('dsCat')) $('dsCat').value=d.category||'Standard Drawings';
 if($('dsGroup')) $('dsGroup').value=d.doc_group||'';
 if($('dsUrl')) $('dsUrl').value=getDocRawUrl(d);
 if($('dsDept')) $('dsDept').value=d.department||'';
 populateDsDistrictSelect(d.district||'');
 if($('dsRef')) $('dsRef').value=d.reference_no||'';
 if($('dsDate')) $('dsDate').value=d.issue_date?String(d.issue_date).slice(0,10):'';
 if($('dsDesc')) $('dsDesc').value=getDocSummary(d);
 if($('dsShowName')) $('dsShowName').checked=!!String(d.submitted_by_name||'').trim();
 syncDsAttrPreview();
 if($('docShareSqlNotice')) $('docShareSqlNotice').style.display='none';
 syncDocGroupDatalist();
 $('docShareModal')?.classList.add('open');
};
window.deleteMyCommunityDoc=async docId=>{
 const d=docsHubCache.find(x=>String(x.id)===String(docId)); if(!d) return;
 const access=getDocCreatorAccess(d);
 if(!access.isMine){toast('Only the creator can delete this document');return;}
 if(access.isLocked){toast('This document is under admin review and cannot be deleted until review is completed.');return;}
 if(!confirm(`Permanently delete "${d.title||d.name||'this document'}" from PWD Documents Hub?`)) return;
 try{
  const {error}=await sbClient.rpc('delete_community_document',{p_doc_id:String(d.id)});
  if(error){
   if(isMissingDocRpcErr(error)){ toast(window.isCurrentUserAdmin?.()?'Run updated supabase_community_documents.sql to enable creator delete':'This feature is temporarily unavailable — please contact CivilMate Admin.'); return; }
   throw error;
  }
  toast('Shared document deleted');
  loadDocsHub();
 }catch(err){ toast('Delete failed: '+(err.message||'Error')); }
};
$('btnDocsShare')?.addEventListener('click',()=>openDocShareModal());
$('btnDocCopySql')?.addEventListener('click',async()=>{
 try{const r=await fetch('supabase_community_documents.sql');await navigator.clipboard.writeText(await r.text());toast('Copied supabase_community_documents.sql!');}
 catch(_){toast('Open supabase_community_documents.sql in repo root to copy');}
});
$('btnDocShareSave')?.addEventListener('click',async()=>{
 if(!sbClient||!sbSession?.user){toast('Sign in required');return;}
 const category=($('dsCat')?.value||'Standard Drawings').trim();
 const docGroup=($('dsGroup')?.value||'').trim();
 const department=($('dsDept')?.value||'').trim();
 const district=($('dsDistrict')?.value||'').trim();
 const issueDate=$('dsDate')?.value||null;
 const summary=($('dsDesc')?.value||'').trim();
 const pr=typeof PREFS==='object'&&PREFS?PREFS:{};
 const contribName=$('dsShowName')?.checked?(sbSession.user.user_metadata?.full_name||pr.name||'').trim():'';

 let items=[];
 if(dsShareMode==='group'){
  if(!docGroup){toast('Enter a Group / Drawing Set Name');$('dsGroup')?.focus();return;}
  items=dsGroupRows.map(r=>({title:String(r.title||'').trim(),url:String(r.url||'').trim(),ref:String(r.ref||'').trim()})).filter(r=>r.title||r.url);
  if(!items.length){toast('Add at least one document title and https:// link');return;}
  for(let i=0;i<items.length;i++){
   if(!items[i].title){toast(`Row ${i+1}: Title is required`);return;}
   if(!/^https:\/\/[^\s]+$/i.test(items[i].url)){toast(`Row ${i+1}: Valid https:// link is required`);return;}
  }
 } else {
  const title=($('dsTitle')?.value||'').trim();
  const url=($('dsUrl')?.value||'').trim();
  if(!title){toast('Enter a Document Title');$('dsTitle')?.focus();return;}
  if(!/^https:\/\/[^\s]+$/i.test(url)){toast('Please enter a valid https:// document link');$('dsUrl')?.focus();return;}
  items=[{title,url,ref:($('dsRef')?.value||'').trim()}];
 }

 saveDocCustomItem('cat',category);
 if(docGroup) saveDocCustomItem('group',docGroup);
 if(department) saveDocCustomItem('dept',department);

 const btn=$('btnDocShareSave'), old=btn.innerHTML;
 btn.disabled=true; btn.textContent=items.length>1?`Sharing ${items.length}...`:'Sharing...';
 try{
  if(_dsEditDocId){
   const it=items[0];
   const {error}=await sbClient.rpc('update_community_document',{
    p_doc_id:_dsEditDocId,
    p_title:it.title, p_category:category, p_doc_group:docGroup,
    p_department:department, p_district:district,
    p_reference_no:it.ref, p_issue_date:issueDate, p_doc_url:it.url,
    p_summary:summary, p_contributor_name:contribName
   });
   if(error){
    if(isMissingDocRpcErr(error)){
     if($('docShareSqlNotice')) $('docShareSqlNotice').style.display=window.isCurrentUserAdmin?.()?'flex':'none';
     toast(window.isCurrentUserAdmin?.()?'Run updated supabase_community_documents.sql to enable creator editing':'This feature is temporarily unavailable — please contact CivilMate Admin.');
     return;
    }
    throw error;
   }
   _dsEditDocId=null;
   $('docShareModal')?.classList.remove('open');
   toast('Shared document updated!');
   loadDocsHub();
   return;
  }
  for(const it of items){
   const {error}=await sbClient.rpc('submit_community_document',{
    p_title:it.title, p_category:category, p_doc_group:docGroup,
    p_department:department, p_district:district, p_area_type:pr.area||'',
    p_reference_no:it.ref, p_issue_date:issueDate, p_doc_url:it.url,
    p_summary:summary, p_contributor_name:contribName
   });
   if(error){
    if(isMissingDocRpcErr(error)){
     if($('docShareSqlNotice')) $('docShareSqlNotice').style.display=window.isCurrentUserAdmin?.()?'flex':'none';
     toast(window.isCurrentUserAdmin?.()?'Run supabase_community_documents.sql once to enable community sharing':'This feature is temporarily unavailable — please contact CivilMate Admin.');
     return;
    }
    throw error;
   }
  }
  $('docShareModal')?.classList.remove('open');
  toast(items.length>1?`Shared ${items.length} documents in "${docGroup}"!`:'Document shared with the CivilMate community!');
  loadDocsHub();
 }catch(err){
  toast((_dsEditDocId?'Update failed: ':'Share failed: ')+(err.message||'Error'));
 }finally{
  btn.disabled=false; btn.innerHTML=old;
 }
});

window.openDocReportModal=docId=>{
 const d=docsHubCache.find(x=>String(x.id)===String(docId)); if(!d) return;
 if(!sbSession?.user){toast('Sign in to report a document');return;}
 docsReportTargetId=String(d.id);
 const src=getDocSource(d);
 if($('drTargetMeta')) $('drTargetMeta').innerHTML=`<strong>${esc(d.title||d.name||'Document')}</strong><div class="mu" style="font-size:11px;margin-top:2px;">${src==='official'?'Official · CivilMate (reports notify Admin, never auto-hidden)':'Community Shared (auto-hides on 1 serious or 3 normal reports)'}</div>`;
 if($('drDetails')) $('drDetails').value='';
 const first=$('drReasonList')?.querySelector('input[type=radio]'); if(first) first.checked=true;
 $('docReportModal')?.classList.add('open');
};
$('btnDocReportSubmit')?.addEventListener('click',async()=>{
 if(!sbClient||!docsReportTargetId) return;
 const picked=$('drReasonList')?.querySelector('input[type=radio]:checked');
 const reason=picked?.value||'Broken or unreachable link';
 const isSerious=picked?.dataset?.serious==='1';
 const details=($('drDetails')?.value||'').trim();
 const btn=$('btnDocReportSubmit'), old=btn.textContent;
 btn.disabled=true; btn.textContent='Submitting...';
 try{
  const {data,error}=await sbClient.rpc('report_pwd_document',{
   p_doc_id:docsReportTargetId, p_reason:reason, p_is_serious:isSerious, p_details:details
  });
  if(error){
   if(isMissingDocRpcErr(error)){
    toast(window.isCurrentUserAdmin?.()?'Run supabase_community_documents.sql once to enable reporting':'This feature is temporarily unavailable — please contact CivilMate Admin.');
    return;
   }
   throw error;
  }
  $('docReportModal')?.classList.remove('open');
  const idx=docsHubCache.findIndex(x=>String(x.id)===docsReportTargetId);
  if(idx>=0&&data){
   docsHubCache[idx].status=data.status||docsHubCache[idx].status;
   docsHubCache[idx].report_count=data.report_count??docsHubCache[idx].report_count;
   docsHubCache[idx].serious_report_count=data.serious_report_count??docsHubCache[idx].serious_report_count;
  }
  renderDocsHub();
  toast(data?.auto_hidden?'Report submitted — community document auto-hidden for Admin review':'Thank you — report recorded for Admin review');
 }catch(err){
  toast('Report failed: '+(err.message||'Error'));
 }finally{
  btn.disabled=false; btn.textContent=old;
 }
});
window.loadDocsHub=async()=>{
 const el=$('docsHubList'); if(!el)return;
 const client=sbClient||(typeof getCivilMateClient==='function'?getCivilMateClient():null);
 if(!client){el.innerHTML='<p class="mu">Unable to connect. Please check your internet and refresh.</p>';return;}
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
$('docsSourceFilter')?.addEventListener('change',()=>renderDocsHub());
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

// Admin Command Center (Overview + Users 360° + Docs Moderation + Feedback Triage + Marketplace + HSR Factors)
let admUsersCache=[], admDocsCache=[], admFbsCache=[], admProjStatsMap={}, admUserProjectsMap={}, admDocReportsMap={}, admEditDocId=null, admDocCat='all', admDocViewMode='table', admFbFilter='all', admInspectorUid='';
const ADM_FB_NOTES_LS='cm_adm_fb_notes';
function loadAdmFbNotesLocal(){try{return JSON.parse(localStorage.getItem(ADM_FB_NOTES_LS)||'{}')||{};}catch(_){return {};}}
function saveAdmFbNotesLocal(m){try{localStorage.setItem(ADM_FB_NOTES_LS,JSON.stringify(m||{}));}catch(_){}}
function admRelTime(iso){
 if(!iso) return '—';
 const ms=Date.now()-new Date(iso).getTime();
 if(!Number.isFinite(ms)||ms<0) return 'just now';
 const m=Math.floor(ms/60000);
 if(m<2) return 'just now';
 if(m<60) return `${m}m ago`;
 const h=Math.floor(m/60);
 if(h<24) return `${h}h ago`;
 const d=Math.floor(h/24);
 if(d<30) return `${d}d ago`;
 return fmtDMY(String(iso).slice(0,10));
}
function admFmtCompactRs(n){
 const v=Math.abs(+n||0);
 if(v>=1e7) return `₹${(v/1e7).toFixed(2)} Cr`;
 if(v>=1e5) return `₹${(v/1e5).toFixed(2)} L`;
 if(v>=1e3) return `₹${(v/1e3).toFixed(1)}k`;
 return `₹${Math.round(v)}`;
}
window.switchAdminTab=(tab, opts={})=>{
 const valid=['overview','users','docs','feedback','marketplace','factors','security'];
 const tgt=valid.includes(tab)?tab:'overview';
 const bar=$('admTabBar');
 if(bar){
  bar.querySelectorAll('button').forEach(x=>{const on=x.dataset.atab===tgt;x.classList.toggle('on',on);x.setAttribute('aria-selected',on?'true':'false');});
 }
 valid.forEach(t=>{const p=$('adm-pane-'+t);if(p)p.style.display=tgt===t?'block':'none';});
 if($('admStatsGrid')) $('admStatsGrid').style.display=tgt==='factors'?'none':'grid';
 if(opts.userFilter!==undefined&&$('admUserFilter')){ $('admUserFilter').value=opts.userFilter; renderAdmUsersTable(); }
 if(opts.docFilter!==undefined){
  admDocStatusFilter=opts.docFilter;
  $('admDocStatusFilter')?.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.dsf===admDocStatusFilter));
  renderAdmDocs();
 }
 if(opts.fbFilter!==undefined){
  admFbFilter=opts.fbFilter;
  $('admFbFilterToggle')?.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.fbf===admFbFilter));
  renderAdmFeedback();
 }
 if(opts.mpFilter!==undefined){
  const btn=$('admMpFilterToggle')?.querySelector(`[data-ampf="${opts.mpFilter}"]`);
  if(btn) btn.click();
 }
 if(tgt==='marketplace'&&typeof loadAdmMarketplace==='function') loadAdmMarketplace();
 if(tgt==='factors'&&typeof loadAdmFactorsTab==='function') loadAdmFactorsTab();
 if(tgt==='security'&&typeof window.loadAdmSecurityTab==='function') window.loadAdmSecurityTab();
 if(tgt==='overview') renderAdmOverview();
 if(typeof window.replaceNavHistory==='function') window.replaceNavHistory();
};
$('admTabBar').onclick=e=>{
 const b=e.target.closest('[data-atab]'); if(!b)return;
 window.switchAdminTab(b.dataset.atab);
};
$('btnAdmRefresh').onclick=()=>loadAdminConsole();
$('admUserSearch').oninput=()=>renderAdmUsersTable();
$('admUserFilter').onchange=()=>renderAdmUsersTable();
$('admUserSort')?.addEventListener('change',()=>renderAdmUsersTable());
$('admDocSearch')?.addEventListener('input',()=>renderAdmDocs());
$('admDocGroupToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-dgv]'); if(!b) return;
 admDocViewMode=b.dataset.dgv||'table';
 $('admDocGroupToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderAdmDocs();
});
$('admFbFilterToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-fbf]'); if(!b)return;
 admFbFilter=b.dataset.fbf;
 $('admFbFilterToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderAdmFeedback();
});
$('admFbSearch')?.addEventListener('input',()=>renderAdmFeedback());
$('admFbTypeFilter')?.addEventListener('change',()=>renderAdmFeedback());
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
 catch(e){toast('Approve failed: '+(e.message||'Check admin permissions'));}
};
$('btnAdmBulkApprove').onclick=async()=>{
 if(!sbClient)return;
 try{const{error}=await sbClient.from('user_profiles').update({status:'approved'}).eq('status','waitlisted');if(error)throw error;toast('Approved all waitlisted users!');loadAdminConsole();}
 catch(e){toast('Bulk approve failed: '+(e.message||'Check admin permissions'));}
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
  $('blockUserModal').classList.remove('open');await loadAdminConsole();if(admInspectorUid===pendingAdmBlockUser.id)openAdmUserInspector(admInspectorUid);toast('Blocked user access');
 }catch(e){toast('Block failed: '+(e.message||'Error'));}
};
window.setAdmAddonStatus=async(id,st)=>{
 if(!sbClient)return;
 try{
  let {error}=await sbClient.from('user_profiles').update({status:st,block_reason:''}).eq('id',id);
  if(error && (error.code==='42703'||error.code==='PGRST204')) ({error}=await sbClient.from('user_profiles').update({status:st}).eq('id',id));
  if(error) throw error;
  await loadAdminConsole();
  if(admInspectorUid===id) openAdmUserInspector(id);
  toast('Updated status to '+st.toUpperCase());
 }catch(e){toast('Update failed: '+(e.message||'Check admin permissions'));}
};
window.updateAdmFeedbackStatus=async(id,st)=>{
 if(!sbClient)return;
 try{
  const{error}=await sbClient.from('beta_feedback').update({status:st}).eq('id',id);
  if(error)throw error;
  const hit=admFbsCache.find(x=>String(x.id)===String(id)); if(hit) hit.status=st;
  renderAdmFeedback(); renderAdmOverview(); toast('Feedback updated to '+st.replace('_',' '));
 }catch(e){toast('Feedback update failed: '+(e.message||'Error'));}
};
window.saveAdmFeedbackNote=async id=>{
 const inp=document.getElementById('admFbNote_'+id);
 if(!inp) return;
 const note=inp.value.trim();
 const localNotes=loadAdmFbNotesLocal();
 localNotes[String(id)]=note;
 saveAdmFbNotesLocal(localNotes);
 const hit=admFbsCache.find(x=>String(x.id)===String(id));
 if(hit) hit.admin_note=note;
 if(sbClient){
  try{
   const {error}=await sbClient.from('beta_feedback').update({admin_note:note}).eq('id',id);
   if(error && !(error.code==='42703'||error.code==='PGRST204'||/column/i.test(String(error.message||'')))) throw error;
   toast(error?'Resolution note saved locally':'Resolution note saved!');
   return;
  }catch(_){}
 }
 toast('Resolution note saved');
};
let admDocStatusFilter='all';
$('admDocStatusFilter')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-dsf]'); if(!b) return;
 admDocStatusFilter=b.dataset.dsf||'all';
 $('admDocStatusFilter').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderAdmDocs();
});
window.moderateAdmDoc=async(id,action)=>{
 if(!sbClient) return;
 if(action==='remove'&&!confirm('Permanently delete this document and its reports?')) return;
 try{
  const {error}=await sbClient.rpc('admin_moderate_document',{p_doc_id:String(id),p_action:action});
  if(error) throw error;
  toast(action==='approve_official'?'Promoted to Official CivilMate doc!':(action==='restore'?'Document restored & reports cleared':(action==='remove'?'Document deleted':'Document hidden')));
  loadAdminConsole();
 }catch(e){toast('Moderation failed: '+(e.message||'Run supabase_community_documents.sql'));}
};
$('btnAdmAddDoc').onclick=()=>{
 admEditDocId=null; $('admDocTitleHdr').textContent='Add PWD Document';
 $('admDocTitle').value=''; $('admDocCat').value='PWD Circulars';
 if($('admDocGroup')) $('admDocGroup').value='';
 if($('admDocDept')) $('admDocDept').value='Haryana PWD (B&R)';
 if($('admDocDistrict')) $('admDocDistrict').value='';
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
 if($('admDocGroup')) $('admDocGroup').value=d.doc_group||'';
 if($('admDocDept')) $('admDocDept').value=d.department||'';
 if($('admDocDistrict')) $('admDocDistrict').value=d.district||'';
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
 const doc_group=$('admDocGroup')?.value.trim()||'', district=$('admDocDistrict')?.value.trim()||'';
 if(!title||!/^https?:\/\//i.test(doc_url)){toast('Title and a valid https:// URL are required');return;}
 try{
  const core={title,category,department,reference_no,issue_date,doc_url,summary};
  const payload={...core,doc_group,district};
  let res=admEditDocId?await sbClient.from('civilmate_documents').update(payload).eq('id',admEditDocId):await sbClient.from('civilmate_documents').insert([payload]);
  if(res.error && /column|schema cache/i.test(String(res.error.message||''))){
   res=admEditDocId?await sbClient.from('civilmate_documents').update(core).eq('id',admEditDocId):await sbClient.from('civilmate_documents').insert([core]);
  }
  if(res.error) throw res.error;
  $('admDocModal').classList.remove('open'); toast('Document saved!'); loadAdminConsole();
 }catch(e){toast('Save failed: '+(e.message||'Check admin permissions'));}
};
window.deleteAdmDoc=async id=>{
 if(!sbClient||!confirm('Delete this document?'))return;
 try{const{error}=await sbClient.from('civilmate_documents').delete().eq('id',id);if(error)throw error;toast('Document deleted');loadAdminConsole();}
 catch(e){toast('Delete failed: '+(e.message||'Error'));}
};
function getAdmUserInfo(u){
 const rp=(u.rce_preferences&&typeof u.rce_preferences==='object')?u.rce_preferences:{};
 const dept=u.department||rp.dept||rp.department||u.organization||'';
 const district=u.district||rp.district||'';
 const block=u.block||rp.block||rp.tehsil||'';
 const office=u.office||rp.office||'';
 const phone=u.phone||u.phone_number||rp.phone||'';
 const desig=u.designation||rp.designation||'';
 const lastAct=rp._lastActive||u.updated_at||u.last_sign_in_at||u.created_at||'';
 const cutoff=Date.now()-7*86400000;
 const allDevs=Array.isArray(rp._devices)?rp._devices.filter(Boolean):[];
 const activeDevs=allDevs.filter(d=>new Date(d.lastSeen||0).getTime()>cutoff);
 return {dept,district,block,office,phone,desig,lastAct,devCount:activeDevs.length,activeDevs,allDevs,rp};
}
function getAdmUserProjStats(u){
 const emKey=(u?.email||'').toLowerCase();
 return admProjStatsMap[u?.id]||admProjStatsMap[emKey]||{total:0,rce:0,de:0,bill:0,portfolioRs:0};
}
window.closeAdmUserInspector=()=>{
 admInspectorUid='';
 if($('admUserDrawerBg')) $('admUserDrawerBg').style.display='none';
};
$('admUserDrawerBg')?.addEventListener('click',e=>{
 if(e.target===$('admUserDrawerBg')) window.closeAdmUserInspector();
});
window.openAdmUserInspector=key=>{
 const k=String(key||'').trim(); if(!k) return;
 const kl=k.toLowerCase();
 const u=admUsersCache.find(x=>String(x.id)===k||String(x.email||'').toLowerCase()===kl);
 const bg=$('admUserDrawerBg'), drw=$('admUserDrawer');
 if(!bg||!drw) return;
 if(!u){ toast('Engineer profile not found in loaded users'); return; }
 admInspectorUid=u.id;
 const info=getAdmUserInfo(u), ps=getAdmUserProjStats(u);
 const st=String(u.status||'none').toLowerCase(), isBlk=st==='blocked';
 const pill=st==='approved'?'pill-green':(st==='waitlisted'?'pill-amber':(isBlk?'pill-red':'pill-gray'));
 const init=String(u.full_name||u.email||'CE').split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase();
 const projs=admUserProjectsMap[u.id]||admUserProjectsMap[(u.email||'').toLowerCase()]||[];
 const mpItems=(typeof window.getAdmMpCache==='function'?window.getAdmMpCache():[]).filter(m=>String(m.user_id||'')===String(u.id)||String(m.user_email||'').toLowerCase()===(u.email||'').toLowerCase());
 const myDocs=admDocsCache.filter(d=>String(d.submitted_by_uid||'')===String(u.id));
 const myFbs=admFbsCache.filter(f=>String(f.user_email||'').toLowerCase()===(u.email||'').toLowerCase());
 const totMpImp=mpItems.reduce((s,m)=>s+(+m.imports_count||0),0);
 const devList=info.allDevs.slice().sort((a,b)=>new Date(b.lastSeen||0)-new Date(a.lastSeen||0));
 drw.innerHTML=`
  <div class="adm-drw-hdr">
   <div style="display:flex;align-items:center;gap:11px;min-width:0;">
    <div class="adm-drw-av">${esc(init)}</div>
    <div style="min-width:0;">
     <h3 id="admDrwName" style="margin:0;font-size:15.5px;color:var(--text);line-height:1.25;">${esc(u.full_name||'Unnamed Engineer')}</h3>
     <div class="mu" style="font-size:11.5px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;">${esc(u.email||'—')}</div>
     <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px;">
      <span class="pill ${pill}" style="font-size:10px;text-transform:capitalize;">${esc(st)}</span>
      ${info.desig?`<span class="pill pill-blue" style="font-size:10px;">${esc(info.desig)}</span>`:''}
      ${info.devCount>=3?`<span class="pill pill-red" style="font-size:10px;">⚠ ${info.devCount} active devices</span>`:''}
     </div>
    </div>
   </div>
   <button type="button" class="btn btn-ghost btn-sm" onclick="closeAdmUserInspector()" aria-label="Close Inspector" style="padding:4px 7px;"><span class="material-icons" style="font-size:18px;">close</span></button>
  </div>
  <div class="adm-drw-body">
   <div class="adm-drw-sec">
    <div class="adm-drw-sec-lbl"><span>Access Controls</span><span class="mu mono" style="text-transform:none;">ID: ${esc(String(u.id).slice(0,8))}…</span></div>
    <div class="bar" style="gap:7px;flex-wrap:wrap;">
     ${!isBlk?(st!=='approved'?`<button type="button" class="btn btn-primary btn-sm" onclick="setAdmAddonStatus('${escJsAttr(u.id)}','approved')"><span class="material-icons" style="font-size:14px;">verified_user</span> Approve Sheets Add-On</button>`:`<button type="button" class="btn btn-ghost btn-sm" onclick="setAdmAddonStatus('${escJsAttr(u.id)}','revoked')">Revoke Sheets Seat</button>`):''}
     ${isBlk?`<button type="button" class="btn btn-soft btn-sm" onclick="setAdmAddonStatus('${escJsAttr(u.id)}','none')">Restore Account</button>`:`<button type="button" class="btn btn-danger btn-sm" onclick="openAdmBlockModal('${escJsAttr(u.id)}','${escJsAttr(u.email||'')}')">Block All Access</button>`}
    </div>
    ${isBlk&&u.block_reason?`<div class="mu" style="font-size:11px;margin-top:7px;color:var(--danger);">Reason: ${esc(u.block_reason)}</div>`:''}
   </div>

   <div class="adm-drw-sec">
    <div class="adm-drw-sec-lbl"><span>Engineer Profile</span></div>
    <div class="adm-drw-kv">
     <div><small>Department</small>${esc(info.dept||'—')}</div>
     <div><small>District / Block</small>${esc([info.district,info.block].filter(Boolean).join(' · ')||'—')}</div>
     <div><small>Office</small>${esc(info.office||'—')}</div>
     <div><small>Phone</small>${esc(info.phone||'—')}</div>
     <div><small>Joined</small>${u.created_at?fmtDMY(String(u.created_at).slice(0,10)):'—'}</div>
     <div><small>Last Active</small>${info.lastAct?admRelTime(info.lastAct):'—'}</div>
    </div>
   </div>

   <div class="adm-drw-sec">
    <div class="adm-drw-sec-lbl"><span>Active Devices (7-Day Security)</span><span class="pill ${info.devCount>=3?'pill-red':(info.devCount===2?'pill-amber':'pill-green')}" style="font-size:9.5px;padding:1px 6px;">${info.devCount} active / ${devList.length} total</span></div>
    ${devList.length?devList.slice(0,8).map(d=>`<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px dashed var(--border);font-size:11.5px;"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(d.label||d.ua||'Browser Device')}</span><span class="mu mono" style="flex-shrink:0;font-size:10.5px;">${admRelTime(d.lastSeen)}</span></div>`).join(''):'<div class="mu" style="font-size:11.5px;">No device telemetry logged yet.</div>'}
   </div>

   <div class="adm-drw-sec">
    <div class="adm-drw-sec-lbl"><span>Projects Portfolio (${ps.total})</span><span class="mono" style="color:var(--primary);text-transform:none;">${admFmtCompactRs(ps.portfolioRs||0)}</span></div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
     <span class="pill pill-blue" style="font-size:10px;">RCE: ${ps.rce}</span>
     <span class="pill pill-green" style="font-size:10px;">DE: ${ps.de}</span>
     <span class="pill pill-amber" style="font-size:10px;">Bill: ${ps.bill}</span>
    </div>
    ${projs.length?projs.slice(0,18).map(pr=>`<div class="adm-drw-proj">
     <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
      <strong style="font-size:12px;line-height:1.3;">${esc(pr.work||'Untitled Work')}</strong>
      <span class="mu mono" style="font-size:10px;white-space:nowrap;">${pr.updatedAt?admRelTime(pr.updatedAt):''}</span>
     </div>
     <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px;font-size:10px;">
      ${pr.hasRce?`<span class="pill pill-blue" style="font-size:9.5px;padding:1px 6px;">RCE ${admFmtCompactRs(pr.rceAmt)}</span>`:''}
      ${pr.hasDe?`<span class="pill pill-green" style="font-size:9.5px;padding:1px 6px;">DE ${admFmtCompactRs(pr.deAmt)}</span>`:''}
      ${pr.hasBill?`<span class="pill pill-amber" style="font-size:9.5px;padding:1px 6px;">Bill ${admFmtCompactRs(pr.billAmt)}</span>`:''}
      ${(!pr.hasRce&&!pr.hasDe&&!pr.hasBill)?'<span class="mu">Empty draft</span>':''}
     </div>
    </div>`).join('')+(projs.length>18?`<div class="mu" style="font-size:11px;margin-top:5px;">+ ${projs.length-18} more project(s)</div>`:''):'<div class="mu" style="font-size:11.5px;">No cloud projects synced yet.</div>'}
   </div>

   <div class="adm-drw-sec">
    <div class="adm-drw-sec-lbl"><span>Community &amp; Feedback Footprint</span></div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;text-align:center;">
     <div style="padding:7px;border-radius:8px;background:var(--surface);border:1px solid var(--border);"><strong class="mono" style="font-size:16px;color:var(--primary);">${myDocs.length}</strong><div class="mu" style="font-size:10px;">Docs Shared</div></div>
     <div style="padding:7px;border-radius:8px;background:var(--surface);border:1px solid var(--border);"><strong class="mono" style="font-size:16px;color:var(--success);">${mpItems.length}</strong><div class="mu" style="font-size:10px;">Listings (${totMpImp} imp)</div></div>
     <div style="padding:7px;border-radius:8px;background:var(--surface);border:1px solid var(--border);"><strong class="mono" style="font-size:16px;color:var(--warning);">${myFbs.length}</strong><div class="mu" style="font-size:10px;">Feedback</div></div>
    </div>
   </div>
  </div>`;
 bg.style.display='flex';
};
window.renderAdmOverview=()=>{
 const qEl=$('admOverviewQueue'), pEl=$('admOverviewPulse'), sEl=$('admStatsGrid');
 if(!sEl) return;
 const cutoff7=Date.now()-7*86400000;
 const active7=admUsersCache.filter(u=>new Date(getAdmUserInfo(u).lastAct||0).getTime()>cutoff7).length;
 const app=admUsersCache.filter(u=>u.status==='approved').length;
 const wl=admUsersCache.filter(u=>u.status==='waitlisted').length;
 const sharedUsers=admUsersCache.filter(u=>getAdmUserInfo(u).devCount>=3);
 const totProj=Object.values(admProjStatsMap).reduce((s,x)=>s+(x.total||0),0);
 const totRce=Object.values(admProjStatsMap).reduce((s,x)=>s+(x.rce||0),0);
 const totDe=Object.values(admProjStatsMap).reduce((s,x)=>s+(x.de||0),0);
 const totBill=Object.values(admProjStatsMap).reduce((s,x)=>s+(x.bill||0),0);
 const totPortfolio=Object.values(admProjStatsMap).reduce((s,x)=>s+(x.portfolioRs||0),0);
 const flaggedDocs=admDocsCache.filter(d=>getDocStatus(d)==='flagged_hidden'||getDocStatus(d)==='under_review'||(+d.report_count||0)>0);
 const mpList=typeof window.getAdmMpCache==='function'?window.getAdmMpCache():[];
 const flaggedMp=mpList.filter(m=>m.status==='flagged'||(+m.spam_reports_count||0)>0);
 const openFbs=admFbsCache.filter(f=>['new','in_progress'].includes(String(f.status||'new')));
 const modTotal=flaggedDocs.length+flaggedMp.length+openFbs.length;
 const facSum=typeof window.getAdmFactorsSummary==='function'?window.getAdmFactorsSummary():{total:0,evaluated:0,pending:0,pct:0,topPending:[]};

 const kpi=(lbl,val,sub,col,ic,onClick)=>`<button type="button" class="adm-kpi-card" style="border-top-color:${col};" onclick="${onClick}">
  <div class="adm-kpi-top"><span class="adm-kpi-lbl">${lbl}</span><span class="material-icons" style="font-size:16px;color:${col};opacity:0.7;">${ic}</span></div>
  <div class="adm-kpi-val" style="color:${col};">${val}</div>
  <div class="adm-kpi-sub">${sub}</div>
 </button>`;
 sEl.innerHTML=
  kpi('Total Engineers',admUsersCache.length,`${active7} active last 7d`,'var(--primary)','group',"switchAdminTab('users',{userFilter:'all'})")+
  kpi('Sheets Add-On',app,wl?`${wl} waitlisted`:'0 waitlisted','var(--success)','verified_user',wl?"switchAdminTab('users',{userFilter:'waitlisted'})":"switchAdminTab('users',{userFilter:'approved'})")+
  kpi('Active Projects',totProj,`RCE ${totRce} · DE ${totDe} · Bill ${totBill}`,'#0284c7','folder_open',"switchAdminTab('users',{userFilter:'all'})")+
  kpi('Open Alerts',modTotal,`${flaggedDocs.length} doc · ${flaggedMp.length} mp · ${openFbs.length} fb`,modTotal?'var(--warning)':'var(--success)','notifications_active',flaggedDocs.length?"switchAdminTab('docs',{docFilter:'flagged'})":(flaggedMp.length?"switchAdminTab('marketplace',{mpFilter:'flagged'})":"switchAdminTab('feedback',{fbFilter:'new'})"))+
  kpi('Shared Alerts',sharedUsers.length,'3+ devices in 7d',sharedUsers.length?'var(--danger)':'var(--success)','devices',"switchAdminTab('users',{userFilter:'shared'})")+
  kpi('HSR Coverage',facSum.total?`${facSum.pct}%`:'—',facSum.total?`${facSum.evaluated}/${facSum.total} evaluated`:'Open to scan','var(--primary)','science',"switchAdminTab('factors')");

 const setBadge=(id,cnt)=>{const el=$(id);if(!el)return;el.textContent=cnt;el.style.display=cnt>0?'inline-flex':'none';};
 setBadge('admTabBadgeUsers',wl+sharedUsers.length);
 setBadge('admTabBadgeDocs',flaggedDocs.length);
 setBadge('admTabBadgeFb',openFbs.length);
 setBadge('admTabBadgeMp',flaggedMp.length);
 setBadge('admTabBadgeFac',facSum.pending>0?facSum.pending:0);

 if(!qEl||!pEl) return;
 const actions=[];
 if(flaggedDocs.length){
  actions.push({cls:'is-critical',badge:'CRITICAL',bCls:'pill-red',title:`${flaggedDocs.length} Flagged / Reported Document${flaggedDocs.length===1?'':'s'}`,desc:flaggedDocs.slice(0,2).map(d=>esc(d.title||d.name)).join(' · '),btn:`<button type="button" class="btn btn-danger btn-sm" onclick="switchAdminTab('docs',{docFilter:'flagged'})">Review Flagged →</button>`});
 }
 if(sharedUsers.length){
  actions.push({cls:'is-critical',badge:'SECURITY',bCls:'pill-red',title:`${sharedUsers.length} Shared-Account Alert${sharedUsers.length===1?'':'s'} (3+ devices)`,desc:sharedUsers.slice(0,3).map(u=>esc(u.full_name||u.email)).join(', '),btn:`<button type="button" class="btn btn-soft btn-sm" onclick="openAdmUserInspector('${escJsAttr(sharedUsers[0].id)}')">Inspect →</button>`});
 }
 if(flaggedMp.length){
  actions.push({cls:'is-high',badge:'HIGH',bCls:'pill-amber',title:`${flaggedMp.length} Flagged Marketplace Listing${flaggedMp.length===1?'':'s'}`,desc:flaggedMp.slice(0,2).map(m=>esc(m.title)).join(' · '),btn:`<button type="button" class="btn btn-soft btn-sm" onclick="switchAdminTab('marketplace',{mpFilter:'flagged'})">Moderate →</button>`});
 }
 if(openFbs.length){
  const newest=openFbs[0];
  actions.push({cls:'is-high',badge:'TRIAGE',bCls:'pill-amber',title:`${openFbs.length} Open Feedback / Bug Ticket${openFbs.length===1?'':'s'}`,desc:`Latest: "${esc(String(newest.description||'').slice(0,95))}${String(newest.description||'').length>95?'…':''}"`,btn:`<button type="button" class="btn btn-soft btn-sm" onclick="switchAdminTab('feedback',{fbFilter:'new'})">Open Triage →</button>`});
 }
 if(wl>0){
  actions.push({cls:'is-medium',badge:'ACCESS',bCls:'pill-blue',title:`${wl} Engineer${wl===1?'':'s'} Waitlisted for Sheets Add-On`,desc:'Review requests or bulk-approve the entire waitlist in one click.',btn:`<button type="button" class="btn btn-primary btn-sm" onclick="switchAdminTab('users',{userFilter:'waitlisted'})">Review Waitlist →</button>`});
 }
 if(facSum.topPending&&facSum.topPending.length){
  const chips=facSum.topPending.slice(0,3).map(r=>`<button type="button" class="btn btn-ghost btn-sm mono" style="padding:2px 7px;font-size:10.5px;" onclick="switchAdminTab('factors');setTimeout(()=>window.openFacEvaluator?.('${escJsAttr(r.hsr_item_code)}'),120);">${esc(r.hsr_item_code)} (${r.total_uses||0})</button>`).join('');
  actions.push({cls:'is-normal',badge:'FACTORS',bCls:'pill-gray',title:`${facSum.pending} Pending HSR Resource Factors`,desc:`Top demanded codes across projects &amp; marketplace:`,btn:`<div class="bar" style="gap:4px;flex-wrap:wrap;">${chips}</div>`});
 }
 if($('admOvQueueCount')) $('admOvQueueCount').textContent=actions.length?`${actions.length} item${actions.length===1?'':'s'} needing attention`:'All clear';
 qEl.innerHTML=actions.length
  ?actions.map(a=>`<div class="adm-act-item ${a.cls}"><div class="adm-act-body"><div class="adm-act-title"><span class="pill ${a.bCls}" style="font-size:9.5px;padding:1px 6px;">${a.badge}</span><span>${a.title}</span></div><div class="adm-act-desc">${a.desc}</div></div><div style="flex-shrink:0;">${a.btn}</div></div>`).join('')
  :`<div class="adm-act-item" style="border-left-color:var(--success);"><div class="adm-act-body"><div class="adm-act-title"><span class="material-icons" style="color:var(--success);font-size:18px;">verified</span> All Clear — Zero Urgent Moderation Items</div><div class="adm-act-desc">All community documents, marketplace listings, feedback tickets, and waitlists are caught up.</div></div></div>`;

 const stageDenom=Math.max(1,totRce,totDe,totBill,totProj);
 const stageRow=(l,cnt,col)=>`<div class="adm-stage-row"><div class="adm-stage-meta"><span>${l}</span><strong class="mono">${cnt} proj</strong></div><div class="adm-stage-track"><div class="adm-stage-fill" style="width:${Math.round((cnt/stageDenom)*100)}%;background:${col};"></div></div></div>`;
 const feed=[];
 admUsersCache.slice(0,4).forEach(u=>feed.push({ts:u.created_at||'',ic:'person_add',txt:`<b>${esc(u.full_name||u.email)}</b> joined`,sub:esc(u.status||'waitlisted')}));
 admFbsCache.slice(0,3).forEach(f=>feed.push({ts:f.created_at||'',ic:'bug_report',txt:`<b>${esc(f.feedback_type||'feedback')}</b> from ${esc(f.user_email||'user')}`,sub:esc(String(f.description||'').slice(0,55))}));
 admDocsCache.filter(d=>getDocSource(d)==='community').slice(0,3).forEach(d=>feed.push({ts:d.created_at||'',ic:'description',txt:`Shared <b>${esc(d.title||d.name)}</b>`,sub:esc(d.category||'Document')}));
 mpList.slice(0,3).forEach(m=>feed.push({ts:m.created_at||'',ic:'storefront',txt:`Listed <b>${esc(m.title)}</b>`,sub:esc(m.author_name||'Marketplace')}));
 feed.sort((a,b)=>new Date(b.ts||0)-new Date(a.ts||0));
 pEl.innerHTML=`
  <div class="adm-pulse-card">
   <div class="adm-sec-hdr"><span class="adm-sec-title"><span class="material-icons" style="font-size:16px;color:var(--primary);">bar_chart</span> Stage Activity Breakdown</span><span class="mono mu" style="font-size:11px;">${admFmtCompactRs(totPortfolio)}</span></div>
   ${stageRow('Rough Cost (PAR)',totRce,'#3b82f6')}
   ${stageRow('Detailed Estimate',totDe,'#10b981')}
   ${stageRow('Running / Final Bills',totBill,'#f59e0b')}
  </div>
  <div class="adm-pulse-card">
   <div class="adm-sec-hdr"><span class="adm-sec-title"><span class="material-icons" style="font-size:16px;color:var(--success);">science</span> HSR Factor Coverage</span><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="switchAdminTab('factors')">Open →</button></div>
   <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px;"><span><strong>${facSum.evaluated}</strong> / ${facSum.total} evaluated</span><strong class="mono" style="color:var(--success);">${facSum.pct}%</strong></div>
   <div class="fac-hero-bar"><div class="fac-hero-fill" style="width:${Math.max(facSum.pct,facSum.evaluated?2:0)}%;"></div></div>
  </div>
  <div class="adm-pulse-card">
   <div class="adm-sec-hdr"><span class="adm-sec-title"><span class="material-icons" style="font-size:16px;color:var(--primary);">history</span> Recent Platform Activity</span></div>
   <div class="adm-feed-list">${feed.slice(0,6).map(x=>`<div class="adm-feed-item"><span class="adm-feed-ic"><span class="material-icons">${x.ic}</span></span><div style="min-width:0;flex:1;"><div style="line-height:1.3;">${x.txt}</div><div class="mu" style="font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${x.sub}</div></div><span class="mu mono" style="font-size:10px;white-space:nowrap;">${admRelTime(x.ts)}</span></div>`).join('')||'<div class="mu" style="font-size:11.5px;">No recent activity yet.</div>'}</div>
  </div>`;
};
function renderAdmUsersTable(){
 const q=($('admUserSearch')?.value||'').trim().toLowerCase(), flt=$('admUserFilter')?.value||'all', sort=$('admUserSort')?.value||'active';
 const rows=admUsersCache.filter(u=>{
  const st=String(u.status||'none').toLowerCase(), info=getAdmUserInfo(u);
  if(flt==='waitlisted'&&st!=='waitlisted')return false;
  if(flt==='approved'&&st!=='approved')return false;
  if(flt==='shared'&&info.devCount<3)return false;
  if(flt==='opted_out'&&st!=='opted_out'&&st!=='revoked')return false;
  if(flt==='blocked'&&st!=='blocked')return false;
  if(q && !(String(u.full_name||'')+' '+String(u.email||'')+' '+info.dept+' '+info.district+' '+info.phone).toLowerCase().includes(q))return false;
  return true;
 }).sort((a,b)=>{
  if(sort==='projects') return (getAdmUserProjStats(b).total||0)-(getAdmUserProjStats(a).total||0);
  if(sort==='newest') return new Date(b.created_at||0)-new Date(a.created_at||0);
  if(sort==='name') return String(a.full_name||a.email||'').localeCompare(String(b.full_name||b.email||''));
  return new Date(getAdmUserInfo(b).lastAct||0)-new Date(getAdmUserInfo(a).lastAct||0);
 });
 $('admUsersTableWrap').innerHTML=rows.length?`<table class="std"><thead><tr><th class="c" style="width:30px;"><input type="checkbox" onchange="document.querySelectorAll('.adm-u-ck').forEach(c=>c.checked=this.checked)"></th><th>Engineer</th><th>Dept / Location</th><th>Projects (RCE · DE · Bill)</th><th>Last Active &amp; Devices</th><th>Level 1: Sheets</th><th>Actions</th></tr></thead><tbody>${rows.map(u=>{
  const st=String(u.status||'none').toLowerCase(), isBlk=st==='blocked', info=getAdmUserInfo(u);
  const pill=st==='approved'?'pill-green':(st==='waitlisted'?'pill-amber':(isBlk?'pill-red':'pill-gray'));
  const ps=getAdmUserProjStats(u);
  const laStr=info.lastAct?admRelTime(info.lastAct):'—';
  const devBadge=info.devCount>=3?`<span class="pill pill-red" style="font-size:10px;" title="3+ distinct devices active in last 7 days">⚠ Shared (${info.devCount})</span>`:(info.devCount===2?`<span class="pill pill-amber" style="font-size:10px;">2 Devices</span>`:`<span class="pill pill-green" style="font-size:10px;">Single User</span>`);
  const deptLoc=[info.dept,info.district].filter(Boolean).join(' · ')||'—';
  return `<tr style="${isBlk?'background:var(--danger-bg);':''}">
   <td class="c"><input type="checkbox" class="adm-u-ck" value="${esc(u.id)}" ${isBlk?'disabled':''}></td>
   <td><button type="button" class="adm-user-btn" onclick="openAdmUserInspector('${escJsAttr(u.id)}')"><b>${esc(u.full_name||'—')}</b>${info.desig?` <span class="mu" style="font-size:11px;">(${esc(info.desig)})</span>`:''}</button><div class="mu" style="font-size:11px;">${esc(u.email)}</div></td>
   <td class="mu" style="font-size:11.5px;">${esc(deptLoc)}<br>${esc(info.phone||'—')}</td>
   <td style="white-space:nowrap;">
    <strong style="font-size:12.5px;color:var(--text);">${ps.total} proj</strong>${ps.portfolioRs?` <span class="mu mono" style="font-size:10px;">· ${admFmtCompactRs(ps.portfolioRs)}</span>`:''}
    <div style="display:flex;gap:4px;margin-top:3px;">
     <span class="pill pill-blue" style="font-size:10px;padding:1px 6px;">RCE: ${ps.rce}</span>
     <span class="pill pill-green" style="font-size:10px;padding:1px 6px;">DE: ${ps.de}</span>
     <span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">Bill: ${ps.bill}</span>
    </div>
   </td>
   <td style="white-space:nowrap;"><div class="mu" style="font-size:11px;margin-bottom:3px;">${laStr}</div>${devBadge}</td>
   <td style="white-space:nowrap;"><span class="pill ${pill}">${esc(st)}</span> ${!isBlk?(st!=='approved'?`<button class="btn btn-soft btn-sm" onclick="setAdmAddonStatus('${escJsAttr(u.id)}','approved')">Approve</button>`:`<button class="btn btn-ghost btn-sm" onclick="setAdmAddonStatus('${escJsAttr(u.id)}','revoked')">Revoke</button>`):''}</td>
   <td style="white-space:nowrap;">
    <button type="button" class="btn btn-soft btn-sm" onclick="openAdmUserInspector('${escJsAttr(u.id)}')" title="Open 360° Engineer Inspector"><span class="material-icons" style="font-size:14px;">person_search</span> Inspect</button>
    ${isBlk?`<button class="btn btn-soft btn-sm" onclick="setAdmAddonStatus('${escJsAttr(u.id)}','none')">Restore</button>`:`<button class="btn btn-danger btn-sm" data-uid="${esc(u.id)}" data-uemail="${esc(u.email)}" onclick="openAdmBlockModal(this.dataset.uid,this.dataset.uemail)">Block</button>`}
   </td>
  </tr>`;
 }).join('')}</tbody></table>`:'<p class="mu">No matching users.</p>';
}
function renderAdmDocs(){
 const q=($('admDocSearch')?.value||'').trim().toLowerCase();
 const offCnt=admDocsCache.filter(d=>getDocSource(d)==='official').length;
 const commCnt=admDocsCache.length-offCnt;
 const flaggedCnt=admDocsCache.filter(d=>getDocStatus(d)==='flagged_hidden'||getDocStatus(d)==='under_review'||(+d.report_count||0)>0).length;
 if($('admDocFlagCnt')){ $('admDocFlagCnt').textContent=flaggedCnt; $('admDocFlagCnt').style.display=flaggedCnt?'inline-flex':'none'; }
 if($('admDocsSummary')){
  $('admDocsSummary').innerHTML=
   `<span class="adm-mini-stat">Total <strong>${admDocsCache.length}</strong></span>`+
   `<span class="adm-mini-stat">Official <strong style="color:var(--success);">${offCnt}</strong></span>`+
   `<span class="adm-mini-stat">Community <strong style="color:var(--primary);">${commCnt}</strong></span>`+
   `<span class="adm-mini-stat">Flagged <strong style="color:${flaggedCnt?'var(--danger)':'inherit'};">${flaggedCnt}</strong></span>`;
 }
 const cats=[...new Set(admDocsCache.map(d=>d.category||'Circular').filter(Boolean))];
 if($('admDocCatChips')){
  $('admDocCatChips').innerHTML=[{k:'all',l:'All'},...cats.map(c=>({k:c,l:c}))].map(x=>`<button type="button" class="f-chip ${admDocCat===x.k?'on':''}" onclick="admDocCat='${escJsAttr(x.k)}';renderAdmDocs();">${esc(x.l)}</button>`).join('');
 }
 const rows=admDocsCache.filter(d=>{
  const src=getDocSource(d), st=getDocStatus(d), rc=+d.report_count||0;
  if(admDocStatusFilter==='flagged' && st!=='flagged_hidden' && st!=='under_review' && rc===0) return false;
  if(admDocStatusFilter==='community' && src!=='community') return false;
  if(admDocStatusFilter==='official' && src!=='official') return false;
  if(admDocCat!=='all'&&(d.category||'Circular')!==admDocCat) return false;
  if(q&&!(String(d.title||d.name||'')+' '+String(d.category||'')+' '+String(d.doc_group||'')+' '+String(d.department||'')+' '+String(d.district||'')+' '+String(d.reference_no||'')).toLowerCase().includes(q)) return false;
  return true;
 });
 const renderRow=d=>{
  const u=getDocRawUrl(d), dt=d.issue_date||d.created_at||'', src=getDocSource(d), st=getDocStatus(d), rc=+d.report_count||0, sr=+d.serious_report_count||0;
  const subParts=[d.doc_group?`Set: ${d.doc_group}`:'',d.department,d.district,d.reference_no,src==='community'&&d.submitted_by_name?`By ${d.submitted_by_name}`:''].filter(Boolean).map(esc).join(' • ');
  const reps=admDocReportsMap[String(d.id)]||[];
  const statusPill=st==='flagged_hidden'?`<span class="pill pill-red" style="font-size:9.5px;padding:1px 5px;margin-top:2px;">Hidden (${sr?`${sr} serious`:`${rc} rep.`})</span>`:(rc>0?`<span class="pill pill-amber" style="font-size:9.5px;padding:1px 5px;margin-top:2px;">${rc} report${rc===1?'':'s'} · Locked</span>`:'');
  const repBox=(rc>0||reps.length)?`<div class="adm-doc-rep-box"><strong>Under Review (${rc||reps.length})</strong> — locked for creator${reps.length?' · '+reps.slice(0,3).map(r=>`${esc(r.reason)}${r.is_serious?' [SERIOUS]':''}${r.details?`: ${esc(String(r.details).slice(0,55))}`:''}`).join(' | '):''}</div>`:'';
  return `<tr>
  <td><b>${esc(d.title||d.name)}</b>${subParts?`<div class="mu" style="font-size:11px;">${subParts}</div>`:''}${repBox}</td>
  <td><span class="doc-ref-cat ${getDocCatCls(d.category||'Circular')}" style="white-space:nowrap;">${esc(d.category||'Circular')}</span></td>
  <td><div>${src==='official'?'<span class="doc-src-pill is-off">Official</span>':'<span class="doc-src-pill is-comm">Community</span>'}</div>${statusPill}</td>
  <td class="mu mono" style="font-size:11px;">${dt?fmtDMY(String(dt).slice(0,10)):'—'}</td>
  <td class="r" style="white-space:nowrap;">
   ${src==='community'?`<button type="button" class="btn btn-soft btn-sm" onclick="moderateAdmDoc('${esc(d.id)}','approve_official')" title="Promote to Official CivilMate doc">Official</button> `:''}
   ${(st==='flagged_hidden'||st==='under_review'||rc>0)?`<button type="button" class="btn btn-ghost btn-sm" onclick="moderateAdmDoc('${esc(d.id)}','restore')" title="Dismiss reports &amp; restore">Restore</button> `:''}
   ${/^https?:\/\//i.test(u)?`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm" style="text-decoration:none;">Open</a>`:`<button type="button" class="btn btn-ghost btn-sm" onclick="openPwdDoc('${esc(d.id)}',this)">Open</button>`}
   <button class="btn btn-soft btn-sm" onclick="openAdmEditDoc('${esc(d.id)}')">Edit</button>
   <button class="btn btn-danger btn-sm" onclick="deleteAdmDoc('${esc(d.id)}')">×</button>
  </td>
 </tr>`;
 };
 if(!rows.length){ $('admDocsTableWrap').innerHTML='<p class="mu">No matching documents.</p>'; return; }
 if(admDocViewMode==='grouped'){
  const buckets=new Map();
  rows.forEach(d=>{
   const g=String(d.doc_group||'').trim()||`General • ${d.category||'Circular'}`;
   if(!buckets.has(g)) buckets.set(g,[]);
   buckets.get(g).push(d);
  });
  $('admDocsTableWrap').innerHTML=[...buckets.entries()].map(([gName,items])=>`<details open class="docs-group-box" style="margin-bottom:8px;">
   <summary class="docs-group-hdr"><span style="display:inline-flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:17px;color:var(--primary);">folder_special</span>${esc(gName)}</span><span class="pill pill-gray mono" style="font-size:10px;">${items.length}</span></summary>
   <div style="overflow-x:auto;"><table class="std"><tbody>${items.map(renderRow).join('')}</tbody></table></div>
  </details>`).join('');
  return;
 }
 $('admDocsTableWrap').innerHTML=`<table class="std"><thead><tr><th>Document Title &amp; Set</th><th style="width:140px;">Category</th><th style="width:142px;">Source / Status</th><th style="width:100px;">Date</th><th class="r" style="width:240px;">Actions</th></tr></thead><tbody>${rows.map(renderRow).join('')}</tbody></table>`;
}
function renderAdmFeedback(){
 const q=($('admFbSearch')?.value||'').trim().toLowerCase();
 const typeF=$('admFbTypeFilter')?.value||'all';
 const localNotes=loadAdmFbNotesLocal();
 const newCnt=admFbsCache.filter(f=>(f.status||'new')==='new').length;
 const progCnt=admFbsCache.filter(f=>f.status==='in_progress').length;
 const resCnt=admFbsCache.filter(f=>f.status==='resolved'||f.status==='closed').length;
 const bugCnt=admFbsCache.filter(f=>String(f.feedback_type||'').toLowerCase()==='bug').length;
 if($('admFbSummary')){
  $('admFbSummary').innerHTML=
   `<span class="adm-mini-stat">Total <strong>${admFbsCache.length}</strong></span>`+
   `<span class="adm-mini-stat">New <strong style="color:var(--warning);">${newCnt}</strong></span>`+
   `<span class="adm-mini-stat">In Progress <strong style="color:var(--primary);">${progCnt}</strong></span>`+
   `<span class="adm-mini-stat">Resolved <strong style="color:var(--success);">${resCnt}</strong></span>`+
   `<span class="adm-mini-stat">Bugs <strong style="color:${bugCnt?'var(--danger)':'inherit'};">${bugCnt}</strong></span>`;
 }
 const rows=admFbsCache.filter(f=>{
  const st=String(f.status||'new');
  if(admFbFilter!=='all'&&st!==admFbFilter&&!(admFbFilter==='resolved'&&st==='closed')) return false;
  if(typeF!=='all'&&String(f.feedback_type||'general').toLowerCase()!==typeF) return false;
  if(q&&!`${f.description||''} ${f.steps_to_reproduce||''} ${f.user_email||''} ${f.feedback_type||''}`.toLowerCase().includes(q)) return false;
  return true;
 });
 if($('admFbCountLbl')) $('admFbCountLbl').textContent=`Showing ${rows.length} of ${admFbsCache.length} request(s)`;
 const stPill=s=>s==='resolved'||s==='closed'?'pill-green':(s==='in_progress'?'pill-blue':'pill-amber');
 $('admFbTableWrap').innerHTML=rows.length?rows.map(f=>{
  const st=String(f.status||'new');
  const ageDays=f.created_at?Math.max(0,Math.floor((Date.now()-new Date(f.created_at).getTime())/86400000)):0;
  const overdue=st==='new'&&ageDays>=7;
  const noteVal=f.admin_note??localNotes[String(f.id)]??'';
  const tpCls=String(f.feedback_type||'').toLowerCase()==='bug'?'pill-red':'pill-blue';
  return `<div class="adm-fb-card ${overdue?'is-overdue':''}">
   <div class="adm-fb-top">
    <div style="flex:1;min-width:240px;">
     <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px;">
      <span class="pill ${tpCls}" style="font-size:10px;text-transform:uppercase;">${esc(f.feedback_type||'general')}</span>
      <span class="pill ${stPill(st)}" style="font-size:10px;text-transform:capitalize;">${esc(st.replace('_',' '))}</span>
      <span class="pill ${overdue?'pill-red':'pill-gray'}" style="font-size:9.5px;padding:1px 6px;">${overdue?`Overdue · ${ageDays}d`:admRelTime(f.created_at)}</span>
      <button type="button" class="adm-user-btn" onclick="openAdmUserInspector('${escJsAttr(f.user_email||'')}')"><b style="font-size:11.8px;">${esc(f.user_email||'Unknown')}</b></button>
      <span class="mu mono" style="font-size:10.5px;">• ${f.created_at?fmtDMY(f.created_at.slice(0,10)):'—'}</span>
     </div>
     <div style="font-size:13px;color:var(--text);line-height:1.48;">${esc(f.description)}</div>
     ${f.steps_to_reproduce?`<div class="adm-fb-steps"><strong>Steps:</strong> ${esc(f.steps_to_reproduce)}</div>`:''}
    </div>
    <div style="width:138px;flex-shrink:0;">
     <select data-native="1" onchange="updateAdmFeedbackStatus('${esc(f.id)}',this.value)" style="padding:5px 8px;font-size:12px;border-radius:8px;width:100%;">${['new','in_progress','resolved','closed'].map(s=>`<option value="${s}" ${st===s?'selected':''}>${s.replace('_',' ')}</option>`).join('')}</select>
    </div>
   </div>
   <div class="adm-fb-note-bar">
    <textarea id="admFbNote_${esc(f.id)}" placeholder="Admin resolution note (internal triage log)..." rows="1">${esc(noteVal)}</textarea>
    <button type="button" class="btn btn-soft btn-sm" onclick="saveAdmFeedbackNote('${escJsAttr(f.id)}')"><span class="material-icons" style="font-size:14px;">save</span> Save Note</button>
   </div>
  </div>`;
 }).join(''):'<p class="mu">No matching feedback requests.</p>';
}
window.loadAdminConsole=async()=>{
 if(!sbClient||!sbSession?.user||!ADMIN_EMAILS.includes(sbSession.user.email.toLowerCase()))return;
 try{
  const safeQ=p=>Promise.resolve(p).then(r=>r,()=>({data:[]}));
  const [uRes,dRes,drRes,fRes,pRes,rceRes,estRes,billRes]=await Promise.all([
   sbClient.from('user_profiles').select('*').order('created_at',{ascending:false}).limit(300),
   sbClient.from('civilmate_documents').select('*').order('created_at',{ascending:false}).limit(200),
   safeQ(sbClient.from('civilmate_document_reports').select('doc_id,reason,is_serious,details,created_at').order('created_at',{ascending:false}).limit(300)),
   sbClient.from('beta_feedback').select('*').order('created_at',{ascending:false}).limit(200),
   sbClient.from('user_projects').select('id,user_id,user_email,work_name,updated_at,data').limit(600),
   safeQ(sbClient.from('project_rce').select('project_id,user_id,grand_total,updated_at').limit(600)),
   safeQ(sbClient.from('project_estimates').select('project_id,user_id,grand_total,updated_at').limit(600)),
   safeQ(sbClient.from('project_bills').select('project_id,user_id,net_total,updated_at').limit(600))
  ]);
  if(uRes.error) toast('Users load error: '+uRes.error.message);
  admUsersCache=uRes.data||[]; admDocsCache=dRes.data||[]; admFbsCache=fRes.data||[];
  admDocReportsMap={};
  (drRes?.data||[]).forEach(r=>{
   const k=String(r.doc_id||''); if(!k)return;
   if(!admDocReportsMap[k]) admDocReportsMap[k]=[];
   admDocReportsMap[k].push(r);
  });
  window._admUsersCache=admUsersCache; window._admFbsCache=admFbsCache;
  if(typeof window.renderTopNotifications==='function') window.renderTopNotifications();

  // Map normalized stage totals keyed by user_id|project_id
  const rceIdx={}, estIdx={}, billIdx={};
  (rceRes?.data||[]).forEach(r=>{ rceIdx[`${r.user_id}|${r.project_id}`]=r; });
  (estRes?.data||[]).forEach(r=>{ estIdx[`${r.user_id}|${r.project_id}`]=r; });
  (billRes?.data||[]).forEach(r=>{ billIdx[`${r.user_id}|${r.project_id}`]=r; });

  admProjStatsMap={}; admUserProjectsMap={};
  const pushProj=(key,entry)=>{
   if(!key||!entry) return;
   if(!admProjStatsMap[key]) admProjStatsMap[key]={total:0,rce:0,de:0,bill:0,portfolioRs:0};
   if(!admUserProjectsMap[key]) admUserProjectsMap[key]=[];
   admProjStatsMap[key].total++;
   if(entry.hasRce) admProjStatsMap[key].rce++;
   if(entry.hasDe) admProjStatsMap[key].de++;
   if(entry.hasBill) admProjStatsMap[key].bill++;
   admProjStatsMap[key].portfolioRs+=Math.max(entry.rceAmt||0,entry.deAmt||0,entry.billAmt||0);
   admUserProjectsMap[key].push(entry);
  };
  (pRes?.data||[]).forEach(r=>{
   const d=r.data||{}, uid=r.user_id||'', pk=`${uid}|${r.id}`;
   const nr=rceIdx[pk], ne=estIdx[pk], nb=billIdx[pk];
   const rceAmt=+(nr?.grand_total||0), deAmt=+(ne?.grand_total||0), billAmt=+(nb?.net_total||0);
   const hasRce=Boolean(rceAmt>0||d.rce?.items?.length||d.rce?.buildings?.length);
   const hasDe=Boolean(deAmt>0||d.estimate?.components?.some(mc=>(mc.subs||[]).some(sc=>(sc.items||[]).length)));
   const hasBill=Boolean(billAmt>0||d.bill?.items?.length||(Array.isArray(d.bills)&&d.bills.some(b=>b?.items?.length)));
   const entry={id:r.id,work:r.work_name||d.meta?.work||'Untitled Work',updatedAt:r.updated_at||ne?.updated_at||nr?.updated_at||nb?.updated_at||'',rceAmt,deAmt,billAmt,hasRce,hasDe,hasBill};
   if(uid) pushProj(uid,entry);
   else if(r.user_email) pushProj(r.user_email.toLowerCase(),entry);
  });
  admUsersCache.forEach(u=>{
   if(!admProjStatsMap[u.id]&&Array.isArray(u.rce_preferences?.cloudProjects)){
    u.rce_preferences.cloudProjects.forEach(p=>pushProj(u.id,{
     id:p.id,work:p.meta?.work||'Untitled Work',updatedAt:p.updatedAt||p.meta?.date||'',
     rceAmt:0,deAmt:0,billAmt:0,
     hasRce:Boolean(p.rce?.items?.length||p.rce?.buildings?.length),
     hasDe:Boolean(p.estimate?.components?.some(mc=>(mc.subs||[]).some(sc=>(sc.items||[]).length))),
     hasBill:Boolean(p.bill?.items?.length||(Array.isArray(p.bills)&&p.bills.some(b=>b?.items?.length)))
    }));
   }
  });
  Object.values(admUserProjectsMap).forEach(arr=>arr.sort((a,b)=>new Date(b.updatedAt||0)-new Date(a.updatedAt||0)));
  if($('admLastSyncLbl')) $('admLastSyncLbl').textContent=`Updated ${new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}`;

  renderAdmUsersTable();
  renderAdmDocs();
  renderAdmFeedback();
  renderAdmOverview();
  if(typeof loadAdmMarketplace==='function') loadAdmMarketplace();
  if(typeof window.ensureAdmFactorsSummary==='function') window.ensureAdmFactorsSummary().then(()=>renderAdmOverview()).catch(()=>{});
  const activeTab=$('admTabBar')?.querySelector('button.on')?.dataset?.atab;
  if(activeTab==='factors'&&typeof loadAdmFactorsTab==='function') loadAdmFactorsTab();
  if(activeTab==='security'&&typeof window.loadAdmSecurityTab==='function') window.loadAdmSecurityTab();
 }catch(e){toast('Admin Console load failed: '+(e.message||'Error'));}
};

// Phase 4: Admin Security Shield & Forensic Watermark Decoder
window.loadAdmSecurityTab=async()=>{
 const notice=$('admSecSqlNotice'), wrap=$('admSecEventsWrap'), badge=$('admTabBadgeSec');
 if(!sbClient||!window.isCurrentUserAdmin?.()) return;
 try{
  const {data,error}=await sbClient.rpc('admin_get_security_events',{p_limit:80});
  if(error){
   const msg=String(error.message||'');
   if(error.code==='PGRST202'||error.code==='42883'||/could not find|does not exist/i.test(msg)){
    if(notice) notice.style.display='flex';
    if(wrap) wrap.innerHTML='<div class="mu" style="font-size:12px;padding:10px 0;">Pending setup: run <code>supabase_anti_theft_p4.sql</code> in Supabase SQL Editor to activate live server-side rate limiting &amp; security audit logs.</div>';
    return;
   }
   throw error;
  }
  if(notice) notice.style.display='none';
  const st=data?.stats||{};
  if($('secKpiAlerts')) $('secKpiAlerts').textContent=+(st.alerts_24h||0);
  if($('secKpiRates')) $('secKpiRates').textContent=+(st.rate_limits_24h||0);
  if($('secKpiBots')) $('secKpiBots').textContent=+(st.bot_signals_24h||0);
  if($('secKpiCopies')) $('secKpiCopies').textContent=+(st.copy_bursts_24h||0);
  if(badge){
   const hi=+(st.rate_limits_24h||0)+ +(st.bot_signals_24h||0);
   badge.style.display=hi>0?'inline-flex':'none';
   badge.textContent=hi;
  }
  const evs=Array.isArray(data?.events)?data.events:[];
  if(!wrap) return;
  if(!evs.length){
   wrap.innerHTML='<div class="mu" style="font-size:12px;padding:12px 0;">All quiet — zero suspicious scraping, rate-limit, or copy-burst events recorded yet.</div>';
   return;
  }
  wrap.innerHTML=`<table class="std est-tbl"><thead><tr><th>Time</th><th>Severity</th><th>Event</th><th>User / Actor</th><th>Endpoint</th><th>Details</th></tr></thead><tbody>`+
   evs.map(ev=>{
    const dt=ev.created_at?new Date(ev.created_at).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
    const sev=esc(ev.severity||'warn');
    const det=esc(JSON.stringify(ev.details||{}).slice(0,110));
    return `<tr>
     <td class="mono" style="white-space:nowrap;font-size:11px;">${dt}</td>
     <td><span class="sec-sev ${sev}">${sev}</span></td>
     <td class="mono" style="font-size:11px;font-weight:700;">${esc(ev.event_type||'')}</td>
     <td style="font-size:11.5px;">${esc(ev.user_email||ev.actor_key||'anon')}</td>
     <td class="mono" style="font-size:11px;">${esc(ev.endpoint||'—')}</td>
     <td class="mu mono" style="font-size:10.5px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${det}">${det}</td>
    </tr>`;
   }).join('')+`</tbody></table>`;
 }catch(e){
  if(wrap) wrap.innerHTML=`<div class="mu" style="font-size:12px;padding:10px 0;">Could not load security events: ${esc(e.message||'Error')}</div>`;
 }
};
$('btnAdmSecRefresh')?.addEventListener('click',()=>window.loadAdmSecurityTab?.());
$('btnAdmSecCopySql')?.addEventListener('click',()=>{
 navigator.clipboard?.writeText('supabase_anti_theft_p4.sql').then(()=>toast('Copied filename: supabase_anti_theft_p4.sql')).catch(()=>toast('Run supabase_anti_theft_p4.sql in Supabase SQL Editor'));
});
function renderWmDecodeResult(res){
 const out=$('admWmOut'); if(!out) return;
 out.style.display='block';
 if(!res?.found){
  out.className='adm-wm-out is-miss';
  out.innerHTML='<strong>No CivilMate forensic watermark found</strong> in this pasted text. (Tip: plain typed text or OCR screenshots lose zero-width characters; copy-pasted text keeps them.)';
  return;
 }
 out.className='adm-wm-out is-hit';
 const matchedUser=Array.isArray(admUsersCache)?admUsersCache.find(u=>window.CM_GUARD?.fnv1aHex(`${u.id||''}|${String(u.email||'').toLowerCase()}`)===res.userHash):null;
 out.innerHTML=`<div style="font-weight:800;margin-bottom:4px;">✓ Forensic Watermark Decoded</div>
  <div class="mono" style="font-size:11.5px;">User Hash: <b>${esc(res.userHash)}</b> · Email Hint: <b>${esc(res.emailHint)}***</b> · Copy Date: <b>${esc(res.decodedDate)}</b></div>
  ${matchedUser?`<div style="margin-top:4px;"><strong>Matched Account:</strong> ${esc(matchedUser.full_name||'')} (${esc(matchedUser.email||'')})</div>`:''}`;
}
$('btnAdmWmDecode')?.addEventListener('click',()=>{
 const txt=$('admWmInput')?.value||'';
 if(!txt.trim()){ toast('Paste suspected copied text first'); return; }
 renderWmDecodeResult(window.CM_GUARD?.decodeWatermark(txt));
});
$('btnAdmWmTest')?.addEventListener('click',()=>{
 if(!window.CM_GUARD) return;
 const sample=window.CM_GUARD.watermarkText('6.1.1: Providing and laying in position cement concrete 1:1.5:3 (cum — ₹4,451.00)',{email:sbSession?.user?.email||'engineer@example.com',id:sbSession?.user?.id||'test-uid'});
 if($('admWmInput')) $('admWmInput').value=sample;
 renderWmDecodeResult(window.CM_GUARD.decodeWatermark(sample));
 toast('Generated & decoded a live watermarked sample!');
});

function renderAll(opts){if(!opts||opts.save!==false)saveProjectsLocal();renderProjects();if(typeof renderProjInfoView==='function'&&ACTIVE_VIEW==='projinfo')renderProjInfoView();renderRce();renderEstimate();renderBill();renderProfile();syncTopProfileUI();if(typeof renderLibTray==='function')renderLibTray();upgradeAllSelects();if(typeof syncUndoRedoUI==='function')syncUndoRedoUI();}
setAuthGateView('loading');
initCloud();
