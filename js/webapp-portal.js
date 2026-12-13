// ============================================================
// PORTAL MODULES (HEWP PDF EXTRACTOR, PDF TOOLS, HEWP QUEUE, ADD-ON, HSR LIB, DOCS, SUPPORT, ADMIN)
// ============================================================
let extParsedItems=[], extDocType='Detailed Estimate';
async function parseHewpPdfBuffer(arrayBuffer, progressCb){
 if(!window.pdfjsLib) throw new Error('PDF.js library failed to load. Check internet connection.');
 const loadingTask=window.pdfjsLib.getDocument({data:arrayBuffer});
 const pdf=await loadingTask.promise, numPages=pdf.numPages;
 const p1=await pdf.getPage(1), p1Text=(await p1.getTextContent()).items.map(i=>i.str).join(' ');
 p1.cleanup();
 let docType='Detailed BoQ from HEWP Live Tenders';
 if(p1Text.includes('Detailed Estimate')) docType='Detailed Estimate';
 else if(p1Text.includes('DNIT details')||p1Text.includes('Abstract Cost of DNIT')) throw new Error('DNIT extraction is not supported. Please upload a Detailed Estimate or BoQ PDF.');
 const res=docType==='Detailed Estimate'
  ? await parseHewpDetailedEstimate(pdf,numPages,progressCb,docType)
  : await parseHewpDetailedBoQ(pdf,numPages,progressCb,docType);
 await loadingTask.destroy();
 return {documentType:docType, workName:res.workName, items:res.items};
}
async function parseHewpDetailedBoQ(pdf,numPages,progressCb,docType){
 let workName='', comp='', subComp='', lastSeen='', curItem=null;
 const bounds=[0,60,115,370,440,Infinity], out=[];
 for(let pg=1;pg<=numPages;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), tc=await page.getTextContent();
  const pts=tc.items.map(i=>({text:i.str,x:i.transform[4],y:i.transform[5]})).sort((a,b)=>b.y-a.y);
  const rows=[]; let r=[], cy=null;
  for(const pt of pts){if(cy===null||Math.abs(cy-pt.y)>5){if(r.length)rows.push(r);r=[pt];cy=pt.y;}else r.push(pt);}
  if(r.length) rows.push(r);
  for(const rowItems of rows){
   rowItems.sort((a,b)=>a.x-b.x);
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||/\d{1,2}\/\d{2}\/\d{4}/.test(rowStr)||/\d{2}\.\d{2}\.\d{4}/.test(rowStr)) continue;
   if(rowStr.toUpperCase().startsWith('WORK NAME')){workName=rowStr.replace(/^WORK NAME\s*:\s*/i,'').trim();lastSeen='workname';continue;}
   if(rowStr.includes('Item description')||(rowStr.includes('Unit')&&rowStr.includes('Qty'))||rowStr.includes('Sr.')||rowStr==='No') continue;
   if(rowStr.startsWith('Component Name :')){comp=rowStr.replace('Component Name :','').trim();lastSeen='component';continue;}
   if(rowStr.startsWith('Sub-Component Name:')){subComp=rowStr.replace('Sub-Component Name:','').trim();lastSeen='subcomponent';continue;}
   const cols=new Array(bounds.length-1).fill('');
   for(const pt of rowItems){for(let i=0;i<bounds.length-1;i++){if(pt.x>=bounds[i]&&pt.x<bounds[i+1]){cols[i]=(cols[i]+' '+pt.text).trim();break;}}}
   let [rawSr,type,desc,unit,totQty]=cols.map(s=>s.trim());
   const srM=rawSr.match(/^(\d+)(?:\s+(.*))?$/);
   let validSr=false, srNo='';
   if(srM){const rem=(srM[2]||'').trim();if((rem===''||rem==='HSR'||rem==='NS')&&(type||desc||unit||totQty)){validSr=true;srNo=srM[1];if(rem)type=(rem+' '+type).trim();}}
   if(type.includes('[')){const idx=type.indexOf('[');desc=(type.substring(idx)+' '+desc).trim();type=type.substring(0,idx).trim();}
   if(validSr){
    if(curItem) out.push(curItem);
    let itemNo='', rateType='', cleanDesc=desc;
    const dm=desc.match(/^\[(.*?)\]\s*\[(.*?)\]\s*(.*)/);
    if(dm){itemNo=dm[1].trim().replace(/^(1|2)\.([A-Za-z].*)$/,'$2');rateType=dm[2].trim();cleanDesc=dm[3].trim();}
    else if(/^NS/i.test(type)){itemNo='NS';rateType='NS';cleanDesc=(type.replace(/^NS\s*/i,'')+' '+desc).trim();type='NS';}
    curItem={documentType:docType,workName,component:comp,subComponent:subComp,srNo:+srNo,type:type||'HSR',itemNo:itemNo||'NS',rateType,description:cleanDesc,unit,totalQty:totQty,qty:parseFloat(String(totQty).replace(/,/g,''))||0,rate:0,isNs:type==='NS'||itemNo==='NS',children:[]};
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
 let workName='', comp='', subComp='', curParent=null, stop=false;
 const out=[];
 for(let pg=1;pg<=numPages&&!stop;pg++){
  if(progressCb) progressCb(pg,numPages,docType);
  const page=await pdf.getPage(pg), tc=await page.getTextContent();
  const pts=tc.items.map(i=>({text:i.str,x:i.transform[4],y:i.transform[5]})).filter(i=>i.text.trim().length>0);
  if(!pts.length){page.cleanup();continue;}
  pts.sort((a,b)=>b.y-a.y);
  const maxX=pts.reduce((m,i)=>Math.max(m,i.x),0);
  const pB=maxX>650?[0,60,100,450,550,620,700,Infinity]:[0,45,75,320,380,430,480,Infinity];
  const cB=maxX>650?[0,450,550,620,700,780,Infinity]:[0,320,380,430,480,530,Infinity];
  const rows=[]; let r=[], cy=null;
  for(const pt of pts){if(cy===null||Math.abs(cy-pt.y)>5){if(r.length)rows.push(r);r=[pt];cy=pt.y;}else r.push(pt);}
  if(r.length) rows.push(r);
  for(const rowItems of rows){
   rowItems.sort((a,b)=>a.x-b.x);
   const rowStr=rowItems.map(i=>i.text.trim()).join(' ').trim();
   if(!rowStr||rowStr==='Detailed Estimate'||rowStr.includes('Development and Panchayat,Haryana')) continue;
   if(rowStr.includes('Final Work Cost Abstract')||rowStr.includes('Package-Wise Abstract Cost')){stop=true;break;}
   if(rowStr.includes('Disclaimer')||rowStr.includes('Haryana Engineering Works Portal(HEWP)')) break;
   if(/\d{1,2}\/\d{2}\/\d{4}/.test(rowStr)||/Page \d+ of \d+/.test(rowStr)) continue;
   const wm=rowStr.match(/^(?:WORK NAME|Work Name|Name of Work)\s*:\s*(.*)/i); if(wm){workName=wm[1].trim();continue;}
   const cm=rowStr.match(/^(?:Main-Component|Main Component|Component Name)\s*[:-]+\s*(.*)/i); if(cm){comp=cm[1].trim();continue;}
   const sm=rowStr.match(/^(?:Sub-Component|Sub Component)\s*[:-]+\s*(.*)/i); if(sm){subComp=sm[1].trim();continue;}
   if(rowStr.includes('Sr.')||rowStr==='No.'||rowStr.includes('Category/Description')||rowStr.includes('No./Qty')||rowStr.includes('Total Amount')||rowStr.includes('Grand Total')||rowStr.includes('Sub-Component Total')||rowStr.includes('Component Total')||rowStr.includes('ITEMS')) continue;
   const f0=rowItems[0], t0=f0.text.trim();
   const srM=t0.match(/^(\d+)$/), mM=t0.match(/^(\d+)\s+(HSR|NS)$/), rsM=rowStr.match(/^(\d+)\s+(HSR|NS)\b/);
   if((srM||mM||rsM)&&f0.x<150){
    const srNo=srM?srM[1]:(mM?mM[1]:rsM[1]);
    let type=mM?mM[2]:(rsM?rsM[2]:''), desc='', unit='', qty='', rate='', amt='';
    for(let i=1;i<rowItems.length;i++){
     const it=rowItems[i];
     if(it.x<pB[2]) type=(type+' '+it.text).trim();
     else if(it.x<pB[3]) desc=(desc+' '+it.text).trim();
     else if(it.x<pB[4]) unit=(unit+' '+it.text).trim();
     else if(it.x<pB[5]) qty=(qty+' '+it.text).trim();
     else if(it.x<pB[6]) rate=(rate+' '+it.text).trim();
     else amt=(amt+' '+it.text).trim();
    }
    type=(/HSR/i.test(type)||/HSR/i.test(t0))?'HSR':((/NS/i.test(type)||/NS/i.test(t0))?'NS':'HSR');
    let itemNo=type==='NS'?'NS':'', rateType=type==='NS'?'NS':'';
    if(type==='HSR'){
     const im=desc.match(/^(?:HSR Item\s*)?([A-Za-z0-9\._]+)\s*[-–—:]/i);
     if(im) itemNo=im[1].trim().replace(/^(1|2)\.([A-Za-z].*)$/,'$2');
    }
    curParent={documentType:docType,workName,component:comp||workName||'Imported Estimate',subComponent:subComp||comp||workName||'General',srNo,type,itemNo,rateType,description:desc,unit,quantity:qty,rate:parseFloat(String(rate).replace(/,/g,''))||0,qty:parseFloat(String(qty).replace(/,/g,''))||0,amount:amt,isNs:type==='NS',children:[]};
    out.push(curParent);
   } else if(curParent){
    const cc=new Array(cB.length-1).fill('');
    for(const it of rowItems){for(let i=0;i<cB.length-1;i++){if(it.x>=cB[i]&&it.x<cB[i+1]){cc[i]=(cc[i]+' '+it.text).trim();break;}}}
    let [desc,noQty,len,br,dep,tQty]=cc.map(s=>s.trim());
    if(desc&&!noQty&&!len&&!br&&!dep&&!tQty){if(curParent.children.length)curParent.children[curParent.children.length-1].description+=' '+desc;else curParent.description+=' '+desc;continue;}
    if(!desc&&!noQty&&!len&&!br&&!dep) continue;
    const cl=v=>(v==='0.000'||v==='0.00'||v==='0')?'':v;
    let num=cl(noQty), direct='';
    if(noQty.includes('/')){const ps=noQty.split('/');num=cl(ps[0].trim());direct=cl(ps.slice(1).join('/').trim());}
    curParent.children.push({description:desc,no:num,qty:direct,length:cl(len),breadth:cl(br),depth:cl(dep),totalQty:cl(tQty)});
   }
  }
  page.cleanup();
 }
 out.forEach(it=>{
  if(it.type==='HSR'){
   if(!it.itemNo){const im=it.description.match(/^(?:HSR Item\s*)?([A-Za-z0-9\._]+)\s*[-–—:]/i);if(im)it.itemNo=im[1].trim().replace(/^(1|2)\.([A-Za-z].*)$/,'$2');}
   const rm=it.description.match(/HSR\s*Rate\s*\(\s*Rs\.?\s*\)\s*[\d\.,]+\s+([\s\S]*)/i);
   if(rm) it.rateType=rm[1].trim().replace(/\s+/g,' ');
   it.description=it.description.replace(/^(?:HSR Item\s*)?[A-Za-z0-9\._]+\s*[-–—:]\s*/i,'').replace(/\s*HSR\s*Rate\s*\(\s*Rs\.?\s*\)\s*[\d\.,]+\s+[\s\S]*$/i,'');
  }
  it.description=(it.description||'').replace(/\s+/g,' ').trim();
  it.code=it.itemNo||'NS'; it.desc=it.description;
 });
 return {workName,items:out};
}
function renderExtPreview(){
 if(!extParsedItems.length){$('extParsedWrap').style.display='none';return;}
 $('extParsedWrap').style.display='block';
 $('extDocTypeBadge').textContent=extDocType;
 $('extParsedCount').textContent=`${extParsedItems.length} item(s) extracted`;
 $('extParsedPreview').innerHTML=`<table class="std"><thead><tr><th style="width:42px;">#</th><th style="width:88px;">Code</th><th>Component / Description</th><th style="width:58px;">Unit</th><th class="r" style="width:80px;">Qty</th><th class="r" style="width:86px;">Rate</th></tr></thead><tbody>${extParsedItems.slice(0,120).map((it,i)=>`<tr><td class="c mu">${i+1}</td><td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}" style="font-size:10.5px;">${esc(it.code||it.itemNo||'NS')}</span></td><td><div style="font-size:12px;">${esc((it.desc||it.description||'').slice(0,130))}</div>${it.component?`<div class="mu" style="font-size:10.5px;">${esc(it.component)}${it.subComponent&&it.subComponent!==it.component?' › '+esc(it.subComponent):''}${it.children?.length?` • ${it.children.length} meas. rows`:''}</div>`:''}</td><td>${esc(it.unit||'Unit')}</td><td class="r mono">${f2(it.qty||0)}</td><td class="r mono">${it.rate?'₹'+f2(it.rate):'—'}</td></tr>`).join('')}</tbody></table>`;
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
  extParsedItems=res.items||[]; extDocType=res.documentType||'Detailed Estimate';
  $('extPkgName').value=res.workName||file.name.replace(/\.pdf$/i,'');
  $('extProgressWrap').style.display='none';
  renderExtPreview();
  toast(`Extracted ${extParsedItems.length} item(s) from ${file.name}!`);
 }catch(err){
  $('extProgressWrap').style.display='none';
  toast('PDF Extraction failed: '+(err.message||'Invalid PDF'));
 }
}
$('extPdfDropzone')?.addEventListener('click',()=>$('extPdfFile')?.click());
$('extPdfDropzone')?.addEventListener('dragover',e=>{e.preventDefault();$('extPdfDropzone').classList.add('over');});
$('extPdfDropzone')?.addEventListener('dragleave',()=>$('extPdfDropzone').classList.remove('over'));
$('extPdfDropzone')?.addEventListener('drop',e=>{e.preventDefault();$('extPdfDropzone').classList.remove('over');const f=e.dataTransfer?.files?.[0];if(f)processExtPdfFile(f);});
$('extPdfFile')?.addEventListener('change',e=>{const f=e.target.files[0];if(f)processExtPdfFile(f);e.target.value='';});
$('btnExtReset')?.addEventListener('click',()=>{extParsedItems=[];$('extParsedWrap').style.display='none';$('extPkgName').value='';});
$('btnExtParseManual')?.addEventListener('click',()=>{
 const rows=parseBoqTextLines($('extRawText').value);
 if(!rows.length){toast('Paste at least one line first');return;}
 extParsedItems=rows; extDocType='Manual BoQ Lines'; renderExtPreview();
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
function importItemsIntoActiveEstimate(items,pkgName){
 const p=curProj(); if(!p){toast('Create or select a Project first');return;}
 items.forEach(x=>{
  const mcName=x.component||'1.0 Imported BoQ';
  const scName=x.subComponent||pkgName||'Extracted Items';
  let mc=p.estimate.components.find(c=>c.name.toLowerCase()===mcName.toLowerCase());
  if(!mc){mc={id:'mc_'+Date.now()+'_'+Math.random(),name:mcName,subs:[]};p.estimate.components.push(mc);}
  let sc=mc.subs.find(s=>s.name.toLowerCase()===scName.toLowerCase());
  if(!sc){sc={id:'sc_'+Date.now()+'_'+Math.random(),name:scName,items:[]};mc.subs.push(sc);}
  const rt=+(x.rate||0), isNs=!!(x.isNs||x.type==='NS'||/^ns$/i.test(x.code||x.itemNo||''));
  const measRows=Array.isArray(x.children)&&x.children.length
   ? x.children.map(ch=>({desc:ch.description||'',no:ch.no||1,l:ch.length||'',b:ch.breadth||'',h:ch.depth||'',direct:ch.qty||''}))
   : (x.qty?[{desc:'Imported Qty',no:1,l:'',b:'',h:'',direct:+x.qty}]:[]);
  sc.items.push({id:'it_'+Date.now()+'_'+Math.random(),code:x.code||x.itemNo||'NS',source:isNs?'Local Market':'HSR 2021',isNs,desc:x.desc||x.description||'',unit:x.unit||'Unit',rates:{[isNs?'NS Rate':(x.rateType||'Through Rate')]:rt},rateType:isNs?'NS Rate':(x.rateType||'Through Rate'),baseRate:rt,factor:1,premPct:0,rate:rt,unitSys:PREFS.deUnit||'metric',meas:measRows});
 });
 renderAll(); switchView('estimate'); toast(`Imported ${items.length} item(s) into Detailed Estimate!`);
}
$('btnExtImportActive').onclick=()=>{
 const items=extParsedItems.length?extParsedItems:parseBoqTextLines($('extRawText')?.value||'');
 if(!items.length){toast('Upload a PDF or parse BoQ lines first');return;}
 importItemsIntoActiveEstimate(items,$('extPkgName').value.trim()||'PDF Extract');
};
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
  el.innerHTML=(data&&data.length)?`<table class="std"><thead><tr><th>Package Name</th><th style="width:140px;">Type</th><th class="r" style="width:68px;">Items</th><th style="width:165px;">Extracted (IST)</th><th style="width:180px;">Actions</th></tr></thead><tbody>${data.map((r,idx)=>`<tr><td><b>${esc(r.file_name||r.title||'PDF Package')}</b></td><td><span class="pill pill-blue" style="font-size:10.5px;">${esc(r.document_type||'BoQ / Estimate')}</span></td><td class="r mono">${r.items_count||(Array.isArray(r.payload)?r.payload.length:0)}</td><td class="mu" style="font-size:11.5px;">${r.created_at?new Date(r.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</td><td style="white-space:nowrap;"><button class="btn btn-primary btn-sm" onclick="const d=window._stagedImportsCache[${idx}];importItemsIntoActiveEstimate(Array.isArray(d.payload)?d.payload:[],d.file_name);">Import to Estimate</button> <button class="btn btn-danger btn-sm" onclick="deleteStagedImport('${esc(r.id)}')">×</button></td></tr>`).join('')}</tbody></table>`:renderEmptyState({icon:'document_scanner',title:'No Saved PDF Extractions Yet',subtitle:'Upload any HEWP BoQ or Detailed Estimate PDF above to parse items and save them to cloud for 15 days.'});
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
window.refreshHewpBadge=async()=>{
 if(!sbClient||!sbSession?.user)return;
 try{const {count}=await sbClient.from('staged_exports').select('*',{count:'exact',head:true}).eq('user_email',sbSession.user.email);if($('navHewpBadge'))$('navHewpBadge').textContent=count||0;}catch(_){}
};
window.previewHewpExport=idx=>{
 const r=(window._hewpQueueCache||[])[idx]; if(!r)return;
 const pl=r.payload||{};
 const isBill=!!(pl.bill||pl.billType||/bill/i.test(r.export_type||r.work_name||''));
 const genDt=r.created_at?new Date(r.created_at):null;
 const expDt=genDt?new Date(genDt.getTime()+3*86400000):null;
 $('hewpPrevTitle').textContent=r.work_name||r.title||'HEWP Upload Data';
 $('hewpPrevMeta').innerHTML=`Type: <b>${isBill?'Running / Final Bill':'Detailed Estimate'}</b> • Generated: <b>${genDt?genDt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</b> • Valid Upto: <b>${expDt?expDt.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</b>`;
 const items=Array.isArray(pl)?pl:(Array.isArray(pl.items)?pl.items:(Array.isArray(pl.components)?pl.components.flatMap(mc=>(mc.subs||[]).flatMap(sc=>sc.items||[])):[]));
 if(items.length){
  $('hewpPrevBody').innerHTML=`<table class="std"><thead><tr><th style="width:42px;">#</th><th style="width:92px;">Item No.</th><th>Description</th><th style="width:56px;">Unit</th><th class="r" style="width:76px;">Meas. Rows</th></tr></thead><tbody>${items.map((it,i)=>`<tr><td class="c mu">${i+1}</td><td><b>${esc(it.item_no||it.code||it.itemNo||'NS')}</b></td><td style="font-size:12px;">${esc((it.description||it.desc||'—').slice(0,140))}</td><td>${esc(it.unit||'—')}</td><td class="r mono">${Array.isArray(it.measurements)?it.measurements.length:(Array.isArray(it.meas)?it.meas.length:0)}</td></tr>`).join('')}</tbody></table>`;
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
  if($('navHewpBadge')) $('navHewpBadge').textContent=(data||[]).length;
  el.innerHTML=(data&&data.length)?`<div style="display:grid;gap:10px;">${data.map((r,idx)=>{
   const pl=r.payload||{};
   const isBill=!!(pl.bill||pl.billType||/bill/i.test(r.export_type||r.work_name||''));
   const genDt=r.created_at?new Date(r.created_at):null;
   const expDt=genDt?new Date(genDt.getTime()+3*86400000):null;
   const remMs=expDt?(expDt.getTime()-Date.now()):0;
   const expired=expDt && remMs<=0;
   const remTxt=expired?'Expired':(expDt?`${Math.floor(remMs/86400000)}d ${Math.floor((remMs%86400000)/3600000)}h left`:'');
   const cnt=r.items_count||(Array.isArray(pl)?pl.length:(Array.isArray(pl.items)?pl.items.length:0));
   return `<div style="border:1px solid #e2e8f0;border-radius:11px;padding:13px 15px;background:#fff;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
    <div style="min-width:240px;flex:1;">
     <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
      <strong style="font-size:14px;color:#0f172a;line-height:1.35;">${esc(r.work_name||r.title||'HEWP Package')}</strong>
      <span class="pill ${isBill?'pill-amber':'pill-blue'}" style="font-size:10.5px;white-space:nowrap;">${isBill?'Running / Final Bill':'Detailed Estimate'}</span>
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
  }).join('')}</div>`:renderEmptyState({icon:'cloud_upload',title:'No HEWP Uploads Ready Yet',subtitle:'Use "Export HEWP" inside Detailed Estimate to prepare your work for 1-click upload via the HEWP Chrome Extension.',ctaLabel:'Go to Detailed Estimate',ctaOnclick:"switchView('estimate')"});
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
let libMode='hsr', libSubFilter='all';
$('dashGlobalSearch')?.addEventListener('keydown',e=>{
 if(e.key!=='Enter')return;
 e.preventDefault();
 $('libQuery').value=($('dashGlobalSearch').value||'').trim();
 switchView('hsr');
});
$('libDbToggle').onclick=e=>{
 const b=e.target.closest('[data-ldb]'); if(!b)return;
 libMode=b.dataset.ldb; libSubFilter='all';
 $('libDbToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderLibView();
};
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
 el.innerHTML=renderSkeletonRows(5,'list');
 if(libMode==='res'){
  if(!window._resLibCache && sbClient&&sbSession){
   try{
    const [m,l]=await Promise.all([sbClient.from('mcd').select('*').limit(1500),sbClient.from('lcd').select('*').limit(1000)]);
    window._resLibCache=[
     ...(m.data||[]).map(r=>({type:'Material',code:r.Item_No||r.item_no||r.id||'',desc:r.Item_Description||r.description||r.name||'',unit:r.Unit||r.unit||'',rate:+(r.Rate||r.rate||0)})),
     ...(l.data||[]).map(r=>({type:'Labour/Mach.',code:r.Item_No||r.item_no||r.id||'',desc:r.Item_Description||r.description||r.name||'',unit:r.Unit||r.unit||'',rate:+(r.Rate||r.rate||0)}))
    ];
   }catch(_){}
  }
  const allRes=window._resLibCache||[];
  const ql=q.toLowerCase();
  const qMatched=ql?allRes.filter(r=>(r.code+' '+r.desc+' '+r.unit+' '+r.type).toLowerCase().includes(ql)):allRes;
  const matCnt=qMatched.filter(r=>r.type==='Material').length, labCnt=qMatched.filter(r=>r.type!=='Material').length;
  renderLibRail('Resource Subheads',[{k:'Material',l:'01 Material (MCD)',c:matCnt},{k:'Labour/Mach.',l:'02 Labour / Mach. (LCD)',c:labCnt}],qMatched.length);
  const shown=(libSubFilter==='all'?qMatched:qMatched.filter(r=>r.type===libSubFilter)).slice(0,80);
  el.innerHTML=shown.length?`<table class="std"><thead><tr><th>Code</th><th>Type</th><th>Description</th><th>Unit</th><th class="r">Rate (₹)</th></tr></thead><tbody>${shown.map(r=>`<tr><td><b>${esc(r.code||'—')}</b></td><td><span class="pill ${r.type==='Material'?'pill-blue':'pill-amber'}" style="font-size:10px;">${esc(r.type)}</span></td><td style="font-size:12px;">${esc(r.desc)}</td><td>${esc(r.unit)}</td><td class="r mono"><b>₹${f2(r.rate)}</b></td></tr>`).join('')}</tbody></table>`:renderEmptyState({icon:'inventory_2',title:'No Resources Found',subtitle:sbSession?'Try another keyword such as Cement, Steel, Mason, or Vibrator.':'Sign in to search live Cloud MCD & LCD resource databases.'});
  return;
 }
 window.deleteNsLibItem=code=>{
  const used=typeof findProjectsUsingNsCode==='function'?findProjectsUsingNsCode(code):[];
  if(used.length){toast(`Cannot delete ${code}: in use in ${used[0]}`);return;}
  const lib=getLocalNsLib().filter(x=>x.item_no!==code);
  localStorage.setItem('cm_ns_library',JSON.stringify(lib));
  renderLibView();
  toast(`Removed ${code} from NS Library`);
 };
 if(libMode==='ns'){
  const rows=await searchNsDatabase(q);
  window._libNsRowsCache=rows;
  const catCounts={}; rows.forEach(r=>{const c=r.category||'Uncategorized';catCounts[c]=(catCounts[c]||0)+1;});
  const buckets=Object.entries(catCounts).map(([k,c])=>({k,l:k,c}));
  renderLibRail('NS Categories',buckets,rows.length);
  const shown=libSubFilter==='all'?rows:rows.filter(r=>(r.category||'Uncategorized')===libSubFilter);
  el.innerHTML=shown.length?`<table class="std"><thead><tr><th>Code</th><th>Category / Source</th><th>Description</th><th>Unit</th><th class="r">Rate (₹)</th><th style="width:160px;"></th></tr></thead><tbody>${shown.map(r=>{const idx=rows.indexOf(r);const used=typeof findProjectsUsingNsCode==='function'?findProjectsUsingNsCode(r.item_no):[];return `<tr><td><b>${esc(r.item_no)}</b></td><td class="mu" style="font-size:11.5px;">${esc(r.category||'NS')} • ${esc(r.source||'Local')}</td><td>${esc(r.description)}</td><td>${esc(r.unit)}</td><td class="r mono"><b>₹${f2(r.rate)}</b></td><td class="r" style="white-space:nowrap;"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="openNsCreateModal(undefined,undefined,window._libNsRowsCache[${idx}])">Edit / DAR</button>${hasProj?` <button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addLibItemToActiveEstimate('${esc(r.item_no)}')">+ Add</button>`:''} <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;font-size:11px;" ${used.length?`disabled title="In use in ${esc(used[0])}"`:`title="Delete from NS Library"`} onclick="deleteNsLibItem('${esc(r.item_no)}')">×</button></td></tr>`;}).join('')}</tbody></table>`:renderEmptyState({icon:'add_box',title:'No NS Items Found',subtitle:'Create Non-Schedule items using the DAR Builder or Direct Rate mode.',ctaLabel:'+ Create NS Item',ctaOnclick:'openNsCreateModal(null,null)'});
  return;
 }
 let rows=[];
 if(sbClient){try{const{data}=await sbClient.rpc('search_hsr_public_v2',{p_query:q||'',p_chapters:null,p_sources:null,p_page:1});if(Array.isArray(data)&&data.length)rows=data;}catch(_){}}
 const chCounts={}; rows.forEach(r=>{const ch=(String(r.item_no||'').match(/^(\d+)\./)?.[1])||'Other';chCounts[ch]=(chCounts[ch]||0)+1;});
 const buckets=Object.keys(chCounts).sort((a,b)=>(+a||999)-(+b||999)).map(k=>({k,l:k==='Other'?'Other':`Chapter ${k}`,c:chCounts[k]}));
 renderLibRail('Chapters in Results',buckets,rows.length);
 const shown=(libSubFilter==='all'?rows:rows.filter(r=>((String(r.item_no||'').match(/^(\d+)\./)?.[1])||'Other')===libSubFilter)).slice(0,80);
 el.innerHTML=shown.length?`<table class="std"><thead><tr><th>Code</th><th>Source</th><th>Description</th><th>Unit</th><th class="r">Through/Rate</th>${hasProj?'<th style="width:74px;"></th>':''}</tr></thead><tbody>${shown.map(r=>`<tr><td><b>${esc(r.item_no)}</b></td><td class="mu">${esc(r.source||'HSR 2021')}</td><td style="font-size:12px;">${esc(r.description)}</td><td>${esc(r.unit)}</td><td class="r mono"><b>₹${f2(getHsrRate(r))}</b></td>${hasProj?`<td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="addLibItemToActiveEstimate('${esc(r.item_no)}','${esc(r.source||'HSR 2021')}')">+ Add</button></td>`:''}</tr>`).join('')}</tbody></table>`:renderEmptyState({icon:'menu_book',title:'No Matching HSR Items',subtitle:'Try searching by HSR code (e.g. 6.1.8) or keyword (e.g. Brick, Concrete, Plaster).'});
};

// PWD Documents Hub (Search + Category Filter Chips + Clean Document Cards)
let docsHubCache=[], docsHubCat='all';
function renderDocsHub(){
 const el=$('docsHubList'); if(!el)return;
 const q=($('docsSearch')?.value||'').trim().toLowerCase();
 const cats=[...new Set(docsHubCache.map(d=>d.category||'Circular').filter(Boolean))];
 if($('docsCatChips')){
  $('docsCatChips').innerHTML=[{k:'all',l:'All'},...cats.map(c=>({k:c,l:c}))].map(x=>`<button type="button" class="f-chip ${docsHubCat===x.k?'on':''}" onclick="docsHubCat='${esc(x.k).replace(/'/g,"\\'")}';renderDocsHub();">${esc(x.l)}</button>`).join('');
 }
 const rows=docsHubCache.filter(d=>{
  if(docsHubCat!=='all' && (d.category||'Circular')!==docsHubCat) return false;
  if(q && !(String(d.title||d.name||'')+' '+String(d.category||'')+' '+String(d.description||'')).toLowerCase().includes(q)) return false;
  return true;
 });
 if($('docsCountPill')) $('docsCountPill').textContent=rows.length;
 el.innerHTML=rows.length?rows.map(d=>`<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 14px;border:1px solid #e2e8f0;border-radius:10px;background:#fff;flex-wrap:wrap;">
  <div style="display:flex;align-items:center;gap:11px;min-width:220px;flex:1;">
   <div style="width:36px;height:36px;border-radius:9px;background:#eff6ff;color:var(--primary);display:flex;align-items:center;justify-content:center;flex-shrink:0;"><span class="material-icons" style="font-size:19px;">description</span></div>
   <div style="min-width:0;">
    <div style="font-weight:700;font-size:13.5px;color:#0f172a;line-height:1.35;">${esc(d.title||d.name)}</div>
    <div style="display:flex;align-items:center;gap:8px;margin-top:3px;flex-wrap:wrap;">
     <span class="pill pill-blue" style="font-size:10.5px;white-space:nowrap;">${esc(d.category||'Circular')}</span>
     <span class="mu" style="font-size:11.5px;">Added ${d.created_at?fmtDMY(d.created_at.slice(0,10)):'—'}</span>
    </div>
   </div>
  </div>
  <a href="${esc(d.file_url||d.url||'#')}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" style="text-decoration:none;white-space:nowrap;"><span class="material-icons" style="font-size:15px;">open_in_new</span> Open</a>
 </div>`).join(''):'<div style="text-align:center;padding:28px;color:var(--subtext);">No matching PWD documents found.</div>';
}
window.loadDocsHub=async()=>{
 const el=$('docsHubList'); if(!el)return;
 if(!sbClient){el.innerHTML='<p class="mu">Supabase client unavailable.</p>';return;}
 el.innerHTML=renderSkeletonRows(4,'list');
 try{
  const {data,error}=await sbClient.from('civilmate_documents').select('*').order('created_at',{ascending:false}).limit(100);
  if(error) throw error;
  docsHubCache=data||[]; renderDocsHub();
 }catch(_){el.innerHTML='<p class="mu">Could not load PWD Documents.</p>';}
};
$('btnDocsRefresh').onclick=()=>loadDocsHub();
$('docsSearch').oninput=()=>renderDocsHub();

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
 ['users','docs','feedback'].forEach(t=>{const p=$('adm-pane-'+t);if(p)p.style.display=b.dataset.atab===t?'block':'none';});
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
 $('admDocTitle').value=''; $('admDocCat').value='Circular'; $('admDocUrl').value=''; $('admDocDesc').value='';
 $('admDocModal').classList.add('open');
};
window.openAdmEditDoc=id=>{
 const d=admDocsCache.find(x=>String(x.id)===String(id)); if(!d)return;
 admEditDocId=d.id; $('admDocTitleHdr').textContent='Edit PWD Document';
 $('admDocTitle').value=d.title||d.name||''; $('admDocCat').value=d.category||''; $('admDocUrl').value=d.file_url||d.url||''; $('admDocDesc').value=d.description||'';
 $('admDocModal').classList.add('open');
};
$('btnAdmDocSave').onclick=async()=>{
 if(!sbClient)return;
 const title=$('admDocTitle').value.trim(), category=$('admDocCat').value.trim()||'Circular', file_url=$('admDocUrl').value.trim(), description=$('admDocDesc').value.trim();
 if(!title||!file_url){toast('Title and URL are required');return;}
 try{
  const payload={title,category,file_url,description};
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
  if(q&&!(String(d.title||d.name||'')+' '+String(d.category||'')).toLowerCase().includes(q)) return false;
  return true;
 });
 $('admDocsTableWrap').innerHTML=rows.length?`<table class="std"><thead><tr><th>Document Title</th><th style="width:150px;">Category</th><th style="width:105px;">Added</th><th class="r" style="width:165px;">Actions</th></tr></thead><tbody>${rows.map(d=>`<tr>
  <td><b>${esc(d.title||d.name)}</b></td>
  <td><span class="pill pill-blue" style="white-space:nowrap;">${esc(d.category||'Circular')}</span></td>
  <td class="mu" style="font-size:11.5px;">${d.created_at?fmtDMY(d.created_at.slice(0,10)):'—'}</td>
  <td class="r" style="white-space:nowrap;"><a href="${esc(d.file_url||d.url||'#')}" target="_blank" class="btn btn-ghost btn-sm" style="text-decoration:none;">Open</a> <button class="btn btn-soft btn-sm" onclick="openAdmEditDoc('${esc(d.id)}')">Edit</button> <button class="btn btn-danger btn-sm" onclick="deleteAdmDoc('${esc(d.id)}')">×</button></td>
 </tr>`).join('')}</tbody></table>`:'<p class="mu">No matching documents.</p>';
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
 }catch(e){toast('Admin Console load failed: '+(e.message||'Error'));}
};

function renderAll(){saveProjectsLocal();renderProjects();renderRce();renderEstimate();renderBill();renderProfile();syncTopProfileUI();upgradeAllSelects();}
setAuthGateView('loading');
switchView(ACTIVE_VIEW);
initCloud();
