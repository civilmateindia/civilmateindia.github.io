// ============================================================
// ADD-ON TOOLS: CIVILMATE ENGINEERING SUITE + EI ANNEXURE
// ============================================================
let tsUnit='metric', tsFromMeas=false, tsQueue=[], tsHasExisting=false, ftStepCount=2;
let tsScopeKind='estimate', tsScopeKey='estimate', tsEditRowIdx=-1;
const DEFAULT_IS_SP_6=[
 {Category:'ISMB (Beams)',Designation:'ISMB 100',Weight:11.5},{Category:'ISMB (Beams)',Designation:'ISMB 150',Weight:15.0},
 {Category:'ISMB (Beams)',Designation:'ISMB 200',Weight:25.4},{Category:'ISMB (Beams)',Designation:'ISMB 250',Weight:37.3},
 {Category:'ISMB (Beams)',Designation:'ISMB 300',Weight:46.1},{Category:'ISMB (Beams)',Designation:'ISMB 400',Weight:61.6},
 {Category:'ISMC (Channels)',Designation:'ISMC 75',Weight:7.14},{Category:'ISMC (Channels)',Designation:'ISMC 100',Weight:9.56},
 {Category:'ISMC (Channels)',Designation:'ISMC 150',Weight:16.8},{Category:'ISMC (Channels)',Designation:'ISMC 200',Weight:22.3},
 {Category:'ISA (Angles)',Designation:'ISA 50x50x6',Weight:4.5},{Category:'ISA (Angles)',Designation:'ISA 65x65x6',Weight:5.8},
 {Category:'ISA (Angles)',Designation:'ISA 75x75x8',Weight:8.9},{Category:'ISA (Angles)',Designation:'ISA 100x100x10',Weight:14.9}
];
let STRUCT_DB=[...DEFAULT_IS_SP_6], structLoaded=false;
async function initStructDB(){
 if(structLoaded)return;
 if(sbClient){
  try{
   const {data,error}=await sbClient.from('IS_SP_6').select('*').limit(400);
   if(!error&&Array.isArray(data)&&data.length){
    const mapped=data.map(r=>({Category:r.Category||r.category||'IS_SP_6',Designation:r.Designation||r.designation||r.name,Weight:+(r.Weight||r.unit_weight||r.weight||0)})).filter(x=>x.Designation&&x.Weight>0);
    if(mapped.length) STRUCT_DB=mapped;
   }
  }catch(_){}
 }
 structLoaded=true;
 const cats=[...new Set(STRUCT_DB.map(x=>x.Category))];
 $('stCat').innerHTML=cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');
 syncSearchableSelect($('stCat'));
 populateStructProfiles();
}
function populateStructProfiles(){
 const c=$('stCat').value, rows=STRUCT_DB.filter(x=>x.Category===c);
 $('stProfile').innerHTML=rows.map(x=>`<option value="${x.Weight}">${esc(x.Designation)} (${x.Weight} kg/m)</option>`).join('');
 syncSearchableSelect($('stProfile'));
 updateStructPreview();
}
function resolveTsCoordItem(p, coord){
 if(!p||!coord) return null;
 const s=String(coord);
 if(s.startsWith('dnit:')) return p.dnit?.items?.[+s.slice(5)]||null;
 if(s.startsWith('var:')) return p.variations?.[p.activeVarIdx||0]?.items?.[+s.slice(4)]||null;
 if(s.startsWith('bill:')) return p.bill?.items?.[+s.slice(5)]||null;
 const raw=s.startsWith('est:')?s.slice(4):s;
 const [mi,si,ii]=raw.split(',').map(Number);
 return p.estimate?.components?.[mi]?.subs?.[si]?.items?.[ii]||null;
}
window.resolveTsCoordItem=resolveTsCoordItem;
function getTsActiveTargetItem(coordOverride){
 if(tsFromMeas) return typeof getMmTargetItem==='function'?getMmTargetItem():null;
 const coord=coordOverride||$('tsTargetItem')?.value||'';
 if(!coord) return null;
 return resolveTsCoordItem(curProj(),coord);
}
function getTsCoordLabel(coord){
 const it=getTsActiveTargetItem(coord);
 if(!it) return 'Active Item';
 return `${it.isNs?'NS':(it.code||'Item')} (${it.unit||'—'})`;
}
function updateStructPreview(){
 const isImp=tsUnit==='imperial', tgt=getTsActiveTargetItem(), uLbl=tgt?steelUnitLabel(tgt.unit):'kg';
 if($('stStdBox').style.display!=='none'){
  const w=+$('stProfile').value||0, l=(+$('stStdLen').value||0)*(isImp?FT:1), nos=Math.max(1,+$('stStdNos').value||1);
  const kg=w*l*nos;
  $('stPreview').textContent=l>0?`${w.toFixed(3)} kg/m → ${kg.toFixed(3)} kg | ${(kg*0.01).toFixed(3)} Qtl | ${(kg*0.001).toFixed(4)} MT (Target: ${uLbl})`:`Unit Wt: ${w.toFixed(3)} kg/m (Target: ${uLbl})`;
 } else {
  const L=(+$('stCusL').value||0)*(isImp?FT:1), W=(+$('stCusW').value||0)*(isImp?FT:1), T=(+$('stCusT').value||0)/1000, den=+$('stCusDen').value||7850, nos=Math.max(1,+$('stCusNos').value||1);
  const kg=L*W*T*den*nos;
  $('stPreview').textContent=`${kg.toFixed(3)} kg | ${(kg*0.01).toFixed(3)} Qtl | ${(kg*0.001).toFixed(4)} MT (Target: ${uLbl})`;
 }
}
function normalizeQuickBbsEntries(rows){
 const out=[];
 (rows||[]).forEach(e=>{
  if(!e||e.tsMeta?.tool!=='bbs')return;
  const pm=e.tsMeta.params||{}, isImp=e.tsMeta.unit==='imperial';
  const dia=+pm.dia||12, cut=+pm.cut||0, cutLenM=isImp?cut*FT:cut/1000;
  if(dia<=0||cutLenM<=0)return;
  const mem=Math.max(1,+pm.memNo||1), bars=Math.max(1,Math.abs(+e.no||1));
  const bpm=+(bars/mem).toFixed(2).replace(/\.?0+$/,'');
  const totLenM=bars*cutLenM, uw=(dia*dia)/162.2, wtKg=totLenM*uw;
  out.push({mark:'',member:String(pm.name||'Member').trim()||'Member',role:pm.role||'Bars',dia,mem,bpm,cutLenM,bars,totLenM,uw,wtKg});
 });
 return out;
}
function buildMemberDiaMatrixHtml(entries){
 if(!entries.length)return '';
 const dias=[...new Set(entries.map(x=>x.dia))].sort((a,b)=>a-b);
 const memMap=new Map();
 entries.forEach(x=>{
  if(!memMap.has(x.member)){const byDia={};dias.forEach(d=>byDia[d]=0);memMap.set(x.member,{byDia,tot:0});}
  const m=memMap.get(x.member);
  m.byDia[x.dia]=(m.byDia[x.dia]||0)+x.wtKg;
  m.tot+=x.wtKg;
 });
 const colTots={}; dias.forEach(d=>colTots[d]=0); let grand=0;
 let idx=1;
 const bodyRows=[];
 memMap.forEach((m,name)=>{
  dias.forEach(d=>colTots[d]+=m.byDia[d]||0);
  grand+=m.tot;
  bodyRows.push(`<tr><td class="c">${idx++}</td><td><b>${esc(name)}</b></td>${dias.map(d=>`<td class="r mono">${m.byDia[d]?f2(m.byDia[d]):'—'}</td>`).join('')}<td class="r mono"><b>${f2(m.tot)}</b></td><td class="r mono">${(m.tot/1000).toFixed(3)}</td></tr>`);
 });
 return `<table class="std">
  <thead><tr><th style="width:36px;">S.No</th><th>Member / Location</th>${dias.map(d=>`<th class="r">${d}mm Ø (kg)</th>`).join('')}<th class="r">Total (kg)</th><th class="r">Total (MT)</th></tr></thead>
  <tbody>${bodyRows.join('')}
   <tr class="tot"><td colspan="2">GRAND TOTAL</td>${dias.map(d=>`<td class="r mono">${f2(colTots[d])}</td>`).join('')}<td class="r mono">${f2(grand)}</td><td class="r mono">${(grand/1000).toFixed(3)}</td></tr>
  </tbody>
 </table>`;
}
function buildDiaSummaryTableHtml(entries, wastagePct=0){
 if(!entries.length)return '';
 const diaMap=new Map(); let netLen=0, netKg=0;
 entries.forEach(x=>{
  if(!diaMap.has(x.dia)) diaMap.set(x.dia,{dia:x.dia,uw:x.uw||((x.dia*x.dia)/162.2),len:0,wt:0});
  const d=diaMap.get(x.dia); d.len+=x.totLenM; d.wt+=x.wtKg;
  netLen+=x.totLenM; netKg+=x.wtKg;
 });
 const dias=[...diaMap.keys()].sort((a,b)=>a-b);
 const rows=dias.map(k=>{
  const d=diaMap.get(k), share=netKg>0?((d.wt/netKg)*100).toFixed(1):'0.0';
  return `<tr><td class="c mono">${d.dia} mm</td><td class="r mono">${d.len.toFixed(2)}</td><td class="r mono">${d.uw.toFixed(3)}</td><td class="r mono"><b>${f2(d.wt)}</b></td><td class="r mono">${(d.wt/100).toFixed(3)}</td><td class="r mono">${(d.wt/1000).toFixed(3)}</td><td class="r mono">${share}%</td></tr>`;
 }).join('');
 const grossKg=netKg*(1+(+wastagePct||0)/100);
 return `<table class="std" style="max-width:760px;">
  <thead><tr><th class="c">Bar Dia</th><th class="r">Total Length (m)</th><th class="r">Unit Wt (kg/m)</th><th class="r">Net Weight (kg)</th><th class="r">Net Weight (Qtl)</th><th class="r">Net Weight (MT)</th><th class="r">% Share</th></tr></thead>
  <tbody>${rows}
   <tr class="tot"><td colspan="3">Net Steel Weight (${netLen.toFixed(2)} m)</td><td class="r mono">${f2(netKg)} kg</td><td class="r mono">${(netKg/100).toFixed(3)} Qtl</td><td class="r mono">${(netKg/1000).toFixed(3)} MT</td><td class="r">100%</td></tr>
   ${wastagePct>0?`<tr style="background:var(--primary-soft);font-weight:700;"><td colspan="3">Gross Steel (incl. ${(+wastagePct).toFixed(1)}% rolling &amp; wastage)</td><td class="r mono">${f2(grossKg)} kg</td><td class="r mono">${(grossKg/100).toFixed(3)} Qtl</td><td class="r mono">${(grossKg/1000).toFixed(3)} MT</td><td class="r">—</td></tr>`:''}
  </tbody>
 </table>`;
}
function buildFullBbsReportHtml(entries, wastagePct=0){
 if(!entries.length)return '';
 const barRows=entries.map((r,idx)=>{
  const svg=typeof window.getBbsShapeSvg==='function'?window.getBbsShapeSvg(r.role):'';
  return `<tr>
  <td class="c">${idx+1}</td><td>${esc(r.mark||'—')}</td><td>${esc(r.member)}</td><td class="c" style="padding:2px 4px;">${svg}</td><td>${esc(r.role||'—')}</td>
  <td class="c mono">${r.dia} mm</td><td class="r mono">${r.mem}</td><td class="r mono">${r.bpm}</td>
  <td class="r mono">${(+r.cutLenM||0).toFixed(2)}</td><td class="r mono">${r.bars}</td>
  <td class="r mono">${(+r.totLenM||0).toFixed(2)}</td><td class="r mono">${(+r.uw||0).toFixed(3)}</td>
  <td class="r mono"><b>${f2(r.wtKg)}</b></td>
 </tr>`;
 }).join('');
 return `<table class="std" style="margin-bottom:14px;">
  <thead><tr><th style="width:36px;">S.No</th><th style="width:50px;">Mark</th><th>Member / Location</th><th class="c" style="width:58px;">Shape</th><th style="width:94px;">Role / Type</th><th class="c" style="width:52px;">Dia</th><th class="r" style="width:44px;">Mem</th><th class="r" style="width:44px;">No/M</th><th class="r" style="width:58px;">Cut (m)</th><th class="r" style="width:52px;">Bars</th><th class="r" style="width:64px;">Len (m)</th><th class="r" style="width:58px;">kg/m</th><th class="r" style="width:76px;">Wt (kg)</th></tr></thead>
  <tbody>${barRows}</tbody>
 </table>
 <h4 style="margin:12px 0 6px;font-size:12.5px;color:var(--text);">Member-wise × Diameter-wise Steel Summary</h4>
 <div style="margin-bottom:14px;">${buildMemberDiaMatrixHtml(entries)}</div>
 <h4 style="margin:12px 0 6px;font-size:12.5px;color:var(--text);">Diameter-wise Steel Consumption Abstract</h4>
 ${buildDiaSummaryTableHtml(entries,wastagePct)}`;
}
window.buildMemberDiaMatrixHtml=buildMemberDiaMatrixHtml;
window.buildDiaSummaryTableHtml=buildDiaSummaryTableHtml;
window.buildFullBbsReportHtml=buildFullBbsReportHtml;
function pushTsQueue(desc,no,qty,tsMeta=null,targetCoord=''){tsQueue.push({desc,no:+no||1,qty:+(+qty).toFixed(4),tsMeta,targetCoord:targetCoord||''});renderTsQueue();}
function renderTsQueue(){
 $('tsQueueCount').textContent=tsQueue.length;
 $('tsInsertAllBtn').disabled=!tsQueue.length&&!tsHasExisting;
 $('tsInsertAllBtn').innerHTML=`<span class="material-icons" style="font-size:15px;">publish</span> ${tsEditRowIdx>=0?'Update Row':(tsHasExisting?'Update Batch':'Insert Batch')}`;
 $('tsQueueBody').innerHTML=tsQueue.map((e,i)=>{
  const coord=tsFromMeas?'':(e.targetCoord||$('tsTargetItem')?.value||'');
  const tgtBadge=tsFromMeas?'<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;">Active Item</span>':`<span class="pill pill-blue" style="font-size:10px;padding:1px 6px;max-width:124px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;" title="${esc(getTsCoordLabel(coord))}">${esc(getTsCoordLabel(coord))}</span>`;
  return `<tr><td class="c">${i+1}</td><td>${tgtBadge}</td><td>${esc(e.desc)}</td><td class="r mono">${f3(e.no)}</td><td class="r mono">${(+e.qty||0).toFixed(4).replace(/\.?0+$/,'')}</td><td class="r mono"><b>${f3(e.no*e.qty)}</b></td><td style="white-space:nowrap;">${e.tsMeta?`<button type="button" class="btn btn-soft btn-sm" style="padding:1px 5px;margin-right:3px;" title="Load into Calculator to Edit" onclick="editTsQueueRow(${i})"><span class="material-icons" style="font-size:13px;">edit</span></button>`:''}<button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;" onclick="tsQueue.splice(${i},1);renderTsQueue();">×</button></td></tr>`;
 }).join('')||'<tr><td colspan="7" class="c mu">No entries queued yet.</td></tr>';
}
function switchTsTab(tool){
 const tgtTool=(tool==='bbs'||tool==='lumpsum')?'earth':tool;
 const b=document.querySelector(`#tsNav [data-tstool="${tgtTool}"]`);
 if(b){$('tsNav').querySelectorAll('button').forEach(x=>{x.classList.toggle('btn-primary',x===b);x.classList.toggle('btn-ghost',x!==b);});}
 document.querySelectorAll('.ts-pane').forEach(p=>p.style.display=p.id==='ts-pane-'+tgtTool?'block':'none');
 if($('tsQueueWrap')) $('tsQueueWrap').style.display='block';
 if(tgtTool==='earth') updateEarthPreview();
 else if(tgtTool==='footing') updateFootingPreview();
 else if(tgtTool==='struct') updateStructPreview();
 else if(tgtTool==='road') renderRoadUI();
}
function loadTsMetaToForm(meta){
 if(!meta||!meta.tool)return;
 if(meta.tool==='bbs'||meta.tool==='lumpsum'){
  $('toolsSuiteModal')?.classList.remove('open');
  toast('Steel Reinforcement BBS has moved to Steel & BBS Studio');
  if(typeof window.openBbsForScope==='function') window.openBbsForScope('estimate');
  return;
 }
 if(meta.unit){tsUnit=meta.unit;syncTsUnitLabels();}
 switchTsTab(meta.tool);
 const p=meta.params||{};
 if(meta.tool==='earth'){
  $('ewName').value=p.name||'';$('ewMode').value=p.mode??1;$('ewNos').value=p.nos??1;$('ewShape').value=p.shape||'rect';
  $('ewRectBox').style.display=$('ewShape').value==='rect'?'block':'none';$('ewTrapBox').style.display=$('ewShape').value==='trap'?'block':'none';
  $('ewWs').checked=!!p.ws;$('ewDepthAllow').checked=!!p.depthAllow;
  $('ewRL').value=p.rL??'';$('ewRW').value=p.rW??'';$('ewRD').value=p.rD??'';
  $('ewTLt').value=p.tLt??'';$('ewTWt').value=p.tWt??'';$('ewTLb').value=p.tLb??'';$('ewTWb').value=p.tWb??'';$('ewTD').value=p.tD??'';
  updateEarthPreview();
 } else if(meta.tool==='footing'){
  $('ftName').value=p.name||'';$('ftMat').value=p.mat||'RCC';$('ftPlan').value=p.plan||'rect';$('ftElev').value=p.elev||'flat';
  $('ftNos').value=p.nos??1; if(p.stepCount)ftStepCount=p.stepCount;
  renderFootingUI();
  Object.entries(p.dims||{}).forEach(([k,v])=>{const el=document.getElementById(k);if(el)el.value=v;});
  updateFootingPreview();
 } else if(meta.tool==='pipe'){
  $('pipeName').value=p.name||'';$('pipeType').value=p.type||'RCC_NP3';
  const ds=PIPE_DATA[$('pipeType').value]||[];$('pipeDia').innerHTML=ds.map(d=>`<option value="${d.id}">${d.id} mm</option>`).join('');
  if(p.dia)$('pipeDia').value=p.dia;
  renderPipeSpecs();
  $('pipeLen').value=p.len??'';$('pipeDepth').value=p.depth??'';$('pipeNos').value=p.nos??1;
 } else if(meta.tool==='struct'){
  const m=p.mode||'std';
  $('stModeToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.stmode===m));
  $('stStdBox').style.display=m==='std'?'grid':'none';$('stCusBox').style.display=m==='cus'?'grid':'none';
  if(m==='std'){
   $('stStdName').value=p.name||'';if(p.cat)$('stCat').value=p.cat;syncSearchableSelect($('stCat'));populateStructProfiles();
   if(p.profileVal){$('stProfile').value=p.profileVal;syncSearchableSelect($('stProfile'));}
   $('stStdLen').value=p.len??'';$('stStdNos').value=p.nos??1;
  } else {
   $('stCusName').value=p.name||'';$('stCusType').value=p.cusType||'Plate';$('stCusDen').value=p.cusDen??7850;
   $('stCusL').value=p.cusL??'';$('stCusW').value=p.cusW??'';$('stCusT').value=p.cusT??'';$('stCusNos').value=p.nos??1;
  }
  updateStructPreview();
 } else if(meta.tool==='road'){
  if($('rdPreset')) $('rdPreset').value=p.preset||'ipb';
  if($('rdName')) $('rdName').value=p.name||'';
  if($('rdLen')) $('rdLen').value=p.len??'';
  if($('rdW')) $('rdW').value=p.w??'';
  if($('rdNos')) $('rdNos').value=p.nos??1;
  if($('rdIpbExcD')) $('rdIpbExcD').value=p.ipbExcD??200;
  if($('rdSandT')) $('rdSandT').value=p.sandT??50;
  if($('rdIpbT')) $('rdIpbT').value=p.ipbT??60;
  if($('rdKerbOn')) $('rdKerbOn').checked=p.kerbOn!==false;
  if($('rdKerbW')) $('rdKerbW').value=p.kerbW??150;
  if($('rdKerbH')) $('rdKerbH').value=p.kerbH??250;
  if($('rdCcExcD')) $('rdCcExcD').value=p.ccExcD??250;
  if($('rdPccT')) $('rdPccT').value=p.pccT??100;
  if($('rdCcT')) $('rdCcT').value=p.ccT??150;
  if($('rdShuttOn')) $('rdShuttOn').checked=p.shuttOn!==false;
  if($('rdGsbT')) $('rdGsbT').value=p.gsbT??200;
  if($('rdWmmT')) $('rdWmmT').value=p.wmmT??250;
  if($('rdDbmT')) $('rdDbmT').value=p.dbmT??50;
  if($('rdBcT')) $('rdBcT').value=p.bcT??30;
  renderRoadUI();
 }
}
window.editTsQueueRow=i=>{
 const row=tsQueue[i]; if(!row||!row.tsMeta)return;
 loadTsMetaToForm(row.tsMeta);
 tsQueue.splice(i,1); renderTsQueue();
 toast('Loaded row into calculator — edit and re-queue!');
};
function loadItemIntoToolsSuite(measList){
 const existing=(measList||[]).filter(m=>m.tsMeta);
 tsHasExisting=existing.length>0;
 tsQueue=existing.map(m=>({desc:m.desc,no:m.no,qty:m.direct,tsMeta:JSON.parse(JSON.stringify(m.tsMeta)),targetCoord:''}));
 renderTsQueue();
 if(existing.length){loadTsMetaToForm(existing[0].tsMeta);toast(`Reloaded ${existing.length} Eng. Suite row(s) for editing`);}
}
function syncTsUnitLabels(){
 const isImp=tsUnit==='imperial';
 $('tsUnitToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.tsunit===tsUnit));
 $('lblEwRL').textContent=isImp?'Base Length (ft)':'Base Length (m)'; $('lblEwRW').textContent=isImp?'Base Width (ft)':'Base Width (m)'; $('lblEwRD').textContent=isImp?'Depth (ft)':'Depth (m)';
 $('lblPipeLen').textContent=isImp?'Length (ft)':'Length (m)'; $('lblPipeDepth').textContent=isImp?'Depth (ft)':'Depth (m)';
 if($('lblRdLen')) $('lblRdLen').textContent=isImp?'Length (ft)':'Length (m)';
 if($('lblRdW')) $('lblRdW').textContent=isImp?'Width (ft)':'Width (m)';
 renderFootingUI(); updateStructPreview(); updateEarthPreview(); renderRoadUI();
}
function updateEarthPreview(){
 if(!$('ewSvgBox')||!$('ewLivePreview'))return;
 const isImp=tsUnit==='imperial', sh=$('ewShape').value, mode=+$('ewMode').value||1, nos=Math.max(1,+$('ewNos').value||1), toM=v=>isImp?v*FT:v;
 let vol=0;
 if(sh==='rect'){
  const L=toM(+$('ewRL').value||0), W=toM(+$('ewRW').value||0), D=toM(+$('ewRD').value||0);
  const hasWs=$('ewWs').checked, hasDa=$('ewDepthAllow').checked;
  let eL=L, eW=W;
  if(L>0&&W>0&&D>0){
   if(hasWs){eL+=1.2;eW+=1.2;}
   if(hasDa&&D>1){const ex=(D-1)*0.1;eL+=ex;eW+=ex;}
   vol=eL*eW*D*nos*mode;
  }
  const slope=hasDa?18:0;
  $('ewSvgBox').innerHTML=`<svg viewBox="0 0 340 120" style="max-height:118px;width:100%;">
   <polygon points="${50-slope},22 ${290+slope},22 290,98 50,98" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="5,3"/>
   <rect x="92" y="72" width="156" height="26" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/>
   <text x="170" y="14" font-size="10" fill="#64748b" text-anchor="middle" font-weight="700">${hasWs?'IS 1200 WORKING SPACE (+0.6m / SIDE)':'NEAT TRENCH SECTION'}</text>
   <text x="170" y="89" font-size="10.5" fill="#0b57d0" text-anchor="middle" font-weight="700">${L>0&&W>0?`Base ${(L).toFixed(2)}×${(W).toFixed(2)}m → Eff ${(eL).toFixed(2)}×${(eW).toFixed(2)}m`:'Foundation / Bedding'}</text>
   <text x="22" y="64" font-size="10" fill="#475569" text-anchor="middle" font-weight="600">D=${D>0?D.toFixed(2)+'m':'—'}</text>
  </svg>`;
 } else {
  const Lt=toM(+$('ewTLt').value||0), Wt=toM(+$('ewTWt').value||0), Lb=toM(+$('ewTLb').value||0), Wb=toM(+$('ewTWb').value||0), D=toM(+$('ewTD').value||0);
  if(Lt>0&&Wt>0&&D>0) vol=(D/6)*(Lt*Wt+Lb*Wb+4*((Lt+Lb)/2)*((Wt+Wb)/2))*nos*mode;
  $('ewSvgBox').innerHTML=`<svg viewBox="0 0 340 120" style="max-height:118px;width:100%;">
   <polygon points="40,24 300,24 250,96 90,96" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/>
   <text x="170" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="700">PRISMOIDAL TRAPEZOIDAL SECTION</text>
   <text x="170" y="42" font-size="10.5" fill="#0b57d0" text-anchor="middle" font-weight="600">Top: ${Lt>0?Lt.toFixed(2):'—'} × ${Wt>0?Wt.toFixed(2):'—'} m</text>
   <text x="170" y="86" font-size="10.5" fill="#0b57d0" text-anchor="middle" font-weight="600">Bot: ${Lb>0?Lb.toFixed(2):'—'} × ${Wb>0?Wb.toFixed(2):'—'} m</text>
   <text x="315" y="64" font-size="10" fill="#475569" text-anchor="middle" font-weight="600">D=${D>0?D.toFixed(2)+'m':'—'}</text>
  </svg>`;
 }
 $('ewLivePreview').textContent=`Vol: ${vol.toFixed(3)} m³${nos>1?` (${nos} nos)`:''}`;
}
const FT_SVGS={
 rect_flat:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><rect x="30" y="30" width="100" height="100" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="80" y="85" font-size="12" fill="#0b57d0" text-anchor="middle">L × W</text><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="190" y="90" width="140" height="40" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="115" font-size="12" fill="#0b57d0" text-anchor="middle">Depth</text></svg>`,
 circ_flat:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><circle cx="80" cy="80" r="50" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="80" y="85" font-size="14" fill="#0b57d0" text-anchor="middle">Ø</text><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="210" y="70" width="100" height="60" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="105" font-size="12" fill="#0b57d0" text-anchor="middle">Depth</text></svg>`,
 trap_flat:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><polygon points="40,30 120,30 140,130 20,130" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="200" y="90" width="120" height="40" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`,
 rect_stepped:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><rect x="20" y="20" width="120" height="120" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><rect x="40" y="40" width="80" height="80" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="180" y="100" width="160" height="30" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><rect x="210" y="70" width="100" height="30" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`,
 circ_stepped:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><circle cx="80" cy="80" r="60" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><circle cx="80" cy="80" r="35" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="200" y="100" width="120" height="30" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><rect x="225" y="60" width="70" height="40" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`,
 trap_stepped:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><polygon points="30,20 130,20 150,140 10,140" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><polygon points="50,40 110,40 120,110 40,110" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="190" y="100" width="140" height="30" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><rect x="220" y="65" width="80" height="35" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`,
 rect_sloped:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><rect x="20" y="20" width="120" height="120" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><rect x="50" y="50" width="60" height="60" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><line x1="20" y1="20" x2="50" y2="50" stroke="#0b57d0" stroke-width="1.5"/><line x1="140" y1="20" x2="110" y2="50" stroke="#0b57d0" stroke-width="1.5"/><line x1="20" y1="140" x2="50" y2="110" stroke="#0b57d0" stroke-width="1.5"/><line x1="140" y1="140" x2="110" y2="110" stroke="#0b57d0" stroke-width="1.5"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="180" y="100" width="160" height="30" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><path d="M 180 100 L 220 50 L 300 50 L 340 100 Z" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`,
 circ_sloped:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><circle cx="80" cy="80" r="60" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><circle cx="80" cy="80" r="30" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="190" y="100" width="140" height="30" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><path d="M 190 100 L 230 40 L 290 40 L 330 100 Z" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`,
 trap_sloped:`<svg viewBox="0 0 350 140" style="max-height:112px;width:100%;"><text x="80" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">PLAN</text><polygon points="20,20 140,20 150,140 10,140" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><polygon points="60,50 100,50 110,100 50,100" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><line x1="20" y1="20" x2="60" y2="50" stroke="#0b57d0" stroke-width="1.5"/><line x1="140" y1="20" x2="100" y2="50" stroke="#0b57d0" stroke-width="1.5"/><line x1="10" y1="140" x2="50" y2="100" stroke="#0b57d0" stroke-width="1.5"/><line x1="150" y1="140" x2="110" y2="100" stroke="#0b57d0" stroke-width="1.5"/><text x="260" y="15" font-size="10" fill="#64748b" text-anchor="middle" font-weight="bold">ELEVATION</text><rect x="180" y="100" width="160" height="30" fill="#ffffff" stroke="#0b57d0" stroke-width="2"/><path d="M 180 100 L 230 45 L 290 45 L 340 100 Z" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/></svg>`
};
function updateFootingPreview(){
 if(!$('ftLivePreview'))return;
 const plan=$('ftPlan').value, elev=$('ftElev').value, nos=Math.max(1,+$('ftNos')?.value||1), toM=v=>tsUnit==='imperial'?v*FT:v, fv=id=>+(document.getElementById(id)?.value||0);
 let vol=0, shutt=0;
 if(elev==='flat'){
  const a=fv(plan==='circ'?'ft-dia':(plan==='trap'?'ft-w1':'ft-l')), b=fv(plan==='trap'?'ft-w2':'ft-w'), c=fv('ft-l'), d=fv('ft-d');
  if(d>0){vol=ftArea(plan,toM(a),toM(b),toM(c))*toM(d); shutt=ftPerim(plan,toM(a),toM(b),toM(c))*toM(d);}
 } else if(elev==='sloped'){
  const ba=fv(plan==='circ'?'ft-b-dia':(plan==='trap'?'ft-b-w1':'ft-b-l')), bb=fv(plan==='trap'?'ft-b-w2':'ft-b-w'), bc=fv('ft-b-l'), bd=fv('ft-b-d');
  const ta=fv(plan==='circ'?'ft-t-dia':(plan==='trap'?'ft-t-w1':'ft-t-l')), tb=fv(plan==='trap'?'ft-t-w2':'ft-t-w'), tc=fv('ft-t-l'), td=fv('ft-t-d');
  const Ab=ftArea(plan,toM(ba),toM(bb),toM(bc)), At=ftArea(plan,toM(ta),toM(tb),toM(tc));
  vol=Ab*toM(bd)+(toM(td)/3)*(Ab+At+Math.sqrt(Math.max(0,Ab*At)));
  shutt=ftPerim(plan,toM(ba),toM(bb),toM(bc))*toM(bd)+ftSlopedArea(plan,toM(ba),toM(bb),toM(bc),toM(ta),toM(tb),toM(tc),toM(td));
 } else {
  for(let i=1;i<=ftStepCount;i++){
   const a=fv(plan==='circ'?`ft-s${i}-dia`:(plan==='trap'?`ft-s${i}-w1`:`ft-s${i}-l`)), b=fv(plan==='trap'?`ft-s${i}-w2`:`ft-s${i}-w`), c=fv(`ft-s${i}-l`), d=fv(`ft-s${i}-d`);
   if(d>0){vol+=ftArea(plan,toM(a),toM(b),toM(c))*toM(d); shutt+=ftPerim(plan,toM(a),toM(b),toM(c))*toM(d);}
  }
 }
 $('ftLivePreview').textContent=`Vol: ${(vol*nos).toFixed(3)} m³ | Shutt: ${(shutt*nos).toFixed(3)} m²`;
}
function renderFootingUI(){
 const plan=$('ftPlan').value, elev=$('ftElev').value, u=tsUnit==='imperial'?'ft':'m';
 const oldState={}; $('ftDimsWrap').querySelectorAll('input').forEach(el=>{if(el.id)oldState[el.id]=el.value;});
 if($('ftSvgBox')) $('ftSvgBox').innerHTML=FT_SVGS[`${plan}_${elev}`]||'';
 const fld=(id,lbl)=>`<label class="fld">${lbl} (${u})<input type="number" step="any" id="${id}" placeholder="0.00"></label>`;
 let html='';
 if(elev==='flat'){
  html=`<div class="grid" style="grid-template-columns:repeat(4,1fr);gap:8px;">${plan==='rect'?fld('ft-l','Length')+fld('ft-w','Width')+fld('ft-d','Depth'):plan==='circ'?fld('ft-dia','Diameter Ø')+fld('ft-d','Depth'):fld('ft-w1','Top W1')+fld('ft-w2','Bot W2')+fld('ft-l','Length')+fld('ft-d','Depth')}</div>`;
 } else if(elev==='sloped'){
  html=`<div class="mu" style="font-weight:700;margin-bottom:4px;">Base Pad</div><div class="grid" style="grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px;">${plan==='rect'?fld('ft-b-l','Base L')+fld('ft-b-w','Base W')+fld('ft-b-d','Base D'):plan==='circ'?fld('ft-b-dia','Base Ø')+fld('ft-b-d','Base D'):fld('ft-b-w1','W1')+fld('ft-b-w2','W2')+fld('ft-b-l','L')+fld('ft-b-d','D')}</div>
  <div class="mu" style="font-weight:700;margin-bottom:4px;">Sloped Top (Frustum)</div><div class="grid" style="grid-template-columns:repeat(4,1fr);gap:8px;">${plan==='rect'?fld('ft-t-l','Top L')+fld('ft-t-w','Top W')+fld('ft-t-d','Slope D'):plan==='circ'?fld('ft-t-dia','Top Ø')+fld('ft-t-d','Slope D'):fld('ft-t-w1','Top W1')+fld('ft-t-w2','Top W2')+fld('ft-t-l','Top L')+fld('ft-t-d','Slope D')}</div>`;
 } else {
  for(let i=1;i<=ftStepCount;i++) html+=`<div class="mu" style="font-weight:700;margin:4px 0;">Step ${i}</div><div class="grid" style="grid-template-columns:repeat(4,1fr);gap:8px;">${plan==='rect'?fld(`ft-s${i}-l`,'L')+fld(`ft-s${i}-w`,'W')+fld(`ft-s${i}-d`,'D'):plan==='circ'?fld(`ft-s${i}-dia`,'Ø')+fld(`ft-s${i}-d`,'D'):fld(`ft-s${i}-w1`,'W1')+fld(`ft-s${i}-w2`,'W2')+fld(`ft-s${i}-l`,'L')+fld(`ft-s${i}-d`,'D')}</div>`;
  html+=`<div class="bar" style="margin-top:6px;"><button type="button" class="btn btn-ghost btn-sm" onclick="if(ftStepCount<10){ftStepCount++;renderFootingUI();}">+ Step</button>${ftStepCount>1?`<button type="button" class="btn btn-ghost btn-sm" onclick="ftStepCount--;renderFootingUI();">- Step</button>`:''}</div>`;
 }
 $('ftDimsWrap').innerHTML=html;
 $('ftDimsWrap').querySelectorAll('input').forEach(el=>{if(oldState[el.id]!==undefined)el.value=oldState[el.id]; el.oninput=updateFootingPreview;});
 updateFootingPreview();
}
function ftArea(p,a,b,c){return p==='rect'?a*b:(p==='circ'?Math.PI*Math.pow(a/2,2):((a+b)/2)*c);}
function ftPerim(p,a,b,c){return p==='rect'?2*(a+b):(p==='circ'?Math.PI*a:(a+b+2*Math.sqrt(c*c+Math.pow(Math.abs(a-b)/2,2))));}
function ftSlopedArea(p,ba,bb,bc,ta,tb,tc,d){
 if(p==='rect') return (ba+ta)*Math.sqrt(d*d+Math.pow((bb-tb)/2,2))+(bb+tb)*Math.sqrt(d*d+Math.pow((ba-ta)/2,2));
 if(p==='circ') return Math.PI*((ba+ta)/2)*Math.sqrt(d*d+Math.pow((ba-ta)/2,2));
 return ((ftPerim('trap',ba,bb,bc)+ftPerim('trap',ta,tb,tc))/2)*Math.sqrt(d*d+Math.pow((bc-tc)/2,2));
}
function addFootingEntry(mode){
 const nm=$('ftName').value||'Footing', mat=$('ftMat').value, plan=$('ftPlan').value, elev=$('ftElev').value, nos=Math.max(1,+$('ftNos').value||1), toM=v=>tsUnit==='imperial'?v*FT:v, fv=id=>+(document.getElementById(id)?.value||0);
 const suf=mode==='vol'?'[Vol in m³]':'[Shuttering in m²]', title=`${nm} (${plan} ${mode==='vol'?mat:'Formwork'})`;
 const dims={}; $('ftDimsWrap').querySelectorAll('input').forEach(el=>{if(el.id&&el.value!=='')dims[el.id]=el.value;});
 const meta={tool:'footing',unit:tsUnit,params:{name:nm,mat,plan,elev,nos,stepCount:ftStepCount,dims}};
 const tgt=tsFromMeas?'':(mode==='vol'?($('ftVolTarget')?.value||$('tsTargetItem')?.value||''):($('ftShuttTarget')?.value||$('tsTargetItem')?.value||''));
 if(elev==='flat'){
  const a=fv(plan==='circ'?'ft-dia':(plan==='trap'?'ft-w1':'ft-l')), b=fv(plan==='trap'?'ft-w2':'ft-w'), c=fv('ft-l'), d=fv('ft-d');
  if(d<=0){toast('Enter footing dimensions');return;}
  const res=mode==='vol'?ftArea(plan,toM(a),toM(b),toM(c))*toM(d):ftPerim(plan,toM(a),toM(b),toM(c))*toM(d);
  if(res>0) pushTsQueue(`${title} - Flat ${suf}`,nos,res,meta,tgt);
 } else if(elev==='sloped'){
  const ba=fv(plan==='circ'?'ft-b-dia':(plan==='trap'?'ft-b-w1':'ft-b-l')), bb=fv(plan==='trap'?'ft-b-w2':'ft-b-w'), bc=fv('ft-b-l'), bd=fv('ft-b-d');
  const ta=fv(plan==='circ'?'ft-t-dia':(plan==='trap'?'ft-t-w1':'ft-t-l')), tb=fv(plan==='trap'?'ft-t-w2':'ft-t-w'), tc=fv('ft-t-l'), td=fv('ft-t-d');
  const Ab=ftArea(plan,toM(ba),toM(bb),toM(bc)), At=ftArea(plan,toM(ta),toM(tb),toM(tc));
  if(mode==='vol'){
   if(Ab*toM(bd)>0) pushTsQueue(`${title} - Base Pad ${suf}`,nos,Ab*toM(bd),meta,tgt);
   const vf=(toM(td)/3)*(Ab+At+Math.sqrt(Math.max(0,Ab*At))); if(vf>0) pushTsQueue(`${title} - Sloped Frustum ${suf}`,nos,vf,meta,tgt);
  } else {
   const s1=ftPerim(plan,toM(ba),toM(bb),toM(bc))*toM(bd), s2=ftSlopedArea(plan,toM(ba),toM(bb),toM(bc),toM(ta),toM(tb),toM(tc),toM(td));
   if(s1>0) pushTsQueue(`${title} - Base Shuttering ${suf}`,nos,s1,meta,tgt);
   if(s2>0) pushTsQueue(`${title} - Sloped Shuttering ${suf}`,nos,s2,meta,tgt);
  }
 } else {
  for(let i=1;i<=ftStepCount;i++){
   const a=fv(plan==='circ'?`ft-s${i}-dia`:(plan==='trap'?`ft-s${i}-w1`:`ft-s${i}-l`)), b=fv(plan==='trap'?`ft-s${i}-w2`:`ft-s${i}-w`), c=fv(`ft-s${i}-l`), d=fv(`ft-s${i}-d`);
   const res=mode==='vol'?ftArea(plan,toM(a),toM(b),toM(c))*toM(d):ftPerim(plan,toM(a),toM(b),toM(c))*toM(d);
   if(res>0) pushTsQueue(`${title} - Step ${i} ${suf}`,nos,res,meta,tgt);
  }
 }
}
const PIPE_DATA={
 RCC_NP3:[{id:200,od:260,b:460,h:100,h1:65,c:750},{id:250,od:310,b:510,h:100,h1:78,c:800},{id:300,od:400,b:600,h:100,h1:100,c:900},{id:450,od:580,b:780,h:113,h1:145,c:1080},{id:600,od:750,b:950,h:150,h1:188,c:1350},{id:900,od:1100,b:1375,h:225,h1:275,c:1700},{id:1200,od:1450,b:1813,h:300,h1:363,c:2050}],
 DWC_G091:[{id:200,od:238,b:438,h:100,h1:60,c:750},{id:250,od:296,b:496,h:100,h1:74,c:800},{id:300,od:358,b:558,h:100,h1:90,c:860}]
};
function initPipeTool(){
 $('pipeSvgBox').innerHTML='<svg viewBox="0 0 400 200" style="width:100%;height:100%;"><path d="M 60 20 L 60 180 L 340 180 L 340 20" fill="none" stroke="#747775" stroke-width="2" stroke-dasharray="6,4"/><rect x="100" y="110" width="200" height="70" fill="#e8f0fe" stroke="#0b57d0" stroke-width="2"/><circle cx="200" cy="110" r="50" fill="#fff" stroke="#1f1f1f" stroke-width="3"/><circle cx="200" cy="110" r="40" fill="#fdfcff" stroke="#5f6368" stroke-width="1.5" stroke-dasharray="4,2"/><text x="200" y="25" font-size="12" fill="#0b57d0" text-anchor="middle" font-weight="bold">C (Trench Width)</text><text x="200" y="185" font-size="11" fill="#0b57d0" text-anchor="middle" font-weight="bold">B (Concrete Bed)</text><text x="200" y="114" font-size="12" fill="#1f1f1f" text-anchor="middle" font-weight="bold">ID (D)</text></svg>';
 const ds=PIPE_DATA[$('pipeType').value]||[];
 $('pipeDia').innerHTML=ds.map(d=>`<option value="${d.id}">${d.id} mm</option>`).join('');
 renderPipeSpecs();
}
function renderPipeSpecs(){
 const spec=(PIPE_DATA[$('pipeType').value]||[]).find(d=>d.id===+$('pipeDia').value); if(!spec)return;
 $('pipeSpecs').innerHTML=`<b>Ø${spec.id}mm</b> | OD: ${spec.od}mm<br>Trench C: ${spec.c}mm | Bed B: ${spec.b}mm | H: ${spec.h}mm | H1: ${spec.h1}mm`;
}
function calcPipeSubArea(OD,H1){const R=OD/2;if(H1>=OD)return Math.PI*R*R;if(H1<=0)return 0;const d=Math.abs(R-H1),th=2*Math.acos(d/R),seg=0.5*R*R*(th-Math.sin(th));return H1>R?(Math.PI*R*R-seg):seg;}
window.addPipeEntry=action=>{
 const isImp=tsUnit==='imperial', nm=$('pipeName').value||'Pipe Line', tId=$('pipeType').value, dia=+$('pipeDia').value, spec=(PIPE_DATA[tId]||[]).find(d=>d.id===dia);
 const L=(+$('pipeLen').value||0)*(isImp?FT:1), D=(+$('pipeDepth').value||0)*(isImp?FT:1), nos=Math.max(1,+$('pipeNos').value||1);
 if(!spec||L<=0){toast('Enter Laying Length');return;}
 if((action==='excavation'||action==='all')&&D<=0){toast('Enter Avg Trench Depth for Excavation');return;}
 const base=`${nm} (${tId}, Ø${dia}mm)`;
 const meta={tool:'pipe',unit:tsUnit,params:{name:nm,type:tId,dia,len:+$('pipeLen').value||0,depth:+$('pipeDepth').value||0,nos}};
 const tExc=tsFromMeas?'':($('pipeExcTarget')?.value||$('tsTargetItem')?.value||'');
 const tPcc=tsFromMeas?'':($('pipePccTarget')?.value||$('tsTargetItem')?.value||'');
 const tLay=tsFromMeas?'':($('pipeLayTarget')?.value||$('tsTargetItem')?.value||'');
 if(action==='excavation'||action==='all') pushTsQueue(`${base} - Trench Excavation (L:${L.toFixed(2)}m, W:${(spec.c/1000).toFixed(3)}m, D:${D.toFixed(3)}m)`,nos,L*(spec.c/1000)*D,meta,tExc);
 if(action==='pcc'||action==='all'){const gross=(spec.b/1000)*((spec.h+spec.h1)/1000), ded=calcPipeSubArea(spec.od,spec.h1)/1e6; pushTsQueue(`${base} - PCC Bedding net of pipe segment`,nos,L*(gross-ded),meta,tPcc);}
 if(action==='pipe'||action==='all') pushTsQueue(`${base} - Supplying & Laying [m]`,nos,L,meta,tLay);
};
function pickBestTargetCoord(list, regex, fallback){
 const found=list.find(o=>regex.test(o.txt));
 return found?found.val:(fallback||'');
}
function openToolsSuite(fromMeas, scopeKeyArg, initialTool){
 tsFromMeas=!!fromMeas;
 tsEditRowIdx=-1;
 const p=curProj(); if(!p)return;
 if(tsFromMeas && typeof mmTarget!=='undefined' && mmTarget){
  const k=mmTarget.kind||'est';
  if(k==='dnit'){tsScopeKind='dnit';tsScopeKey='dnit';}
  else if(k==='var'){tsScopeKind='var';tsScopeKey='var_'+(p.variations?.[p.activeVarIdx||0]?.id||((p.activeVarIdx||0)+1));}
  else if(k==='bill'){tsScopeKind='bill';tsScopeKey='bill_'+(p.bill?.id||((p.activeBillIdx||0)+1));}
  else{tsScopeKind='estimate';tsScopeKey='estimate';}
 } else if((scopeKeyArg&&String(scopeKeyArg).startsWith('bill_'))||(typeof ACTIVE_VIEW!=='undefined'&&ACTIVE_VIEW==='bill')){
  const tab=p.activeBillTab||'bill';
  if(tab==='dnit'){tsScopeKind='dnit';tsScopeKey='dnit';}
  else if(tab==='variation'){tsScopeKind='var';tsScopeKey='var_'+(p.variations?.[p.activeVarIdx||0]?.id||((p.activeVarIdx||0)+1));}
  else{tsScopeKind='bill';tsScopeKey='bill_'+(p.bill?.id||((p.activeBillIdx||0)+1));}
 } else {
  tsScopeKind='estimate';tsScopeKey='estimate';
 }
 $('tsTargetWrap').style.display=tsFromMeas?'none':'flex';
 if($('ftTargetsRow')) $('ftTargetsRow').style.display=tsFromMeas?'none':'grid';
 if($('pipeTargetsRow')) $('pipeTargetsRow').style.display=tsFromMeas?'none':'grid';
 if($('rdTargetsRow')) $('rdTargetsRow').style.display=tsFromMeas?'none':'grid';
 if(!tsFromMeas){
  let sr=1; const opts=[], list=[];
  if(tsScopeKind==='dnit'){
   (p.dnit?.items||[]).forEach((it,ii)=>{
    const val=`dnit:${ii}`, txt=`#${sr++} | ${it.isNs?'NS':it.code} — ${(it.desc||'').slice(0,38)} (${it.unit||''})`;
    opts.push(`<option value="${val}">${esc(txt)}</option>`); list.push({val,txt});
   });
  } else if(tsScopeKind==='var'){
   (p.variations?.[p.activeVarIdx||0]?.items||[]).forEach((it,ii)=>{
    const val=`var:${ii}`, txt=`#${sr++} | ${it.isNs?'NS':it.code} — ${(it.desc||'').slice(0,38)} (${it.unit||''})`;
    opts.push(`<option value="${val}">${esc(txt)}</option>`); list.push({val,txt});
   });
  } else if(tsScopeKind==='bill'){
   (p.bill?.items||[]).forEach((it,ii)=>{
    const val=`bill:${ii}`, txt=`#${sr++} | ${it.isNs?'NS':it.code} — ${(it.desc||'').slice(0,38)} (${it.unit||''})`;
    opts.push(`<option value="${val}">${esc(txt)}</option>`); list.push({val,txt});
   });
  } else {
   p.estimate.components.forEach((mc,mi)=>mc.subs.forEach((sc,si)=>sc.items.forEach((it,ii)=>{
    const val=`est:${mi},${si},${ii}`, txt=`#${sr++} | ${it.isNs?'NS':it.code} — ${(it.desc||'').slice(0,38)} (${it.unit||''})`;
    opts.push(`<option value="${val}">${esc(txt)}</option>`);
    list.push({val,txt});
   })));
  }
  const optsHtml=opts.join('')||'<option value="">Add an item first</option>';
  $('tsTargetItem').innerHTML=optsHtml;
  const defVal=$('tsTargetItem').value||'';
  if($('ftVolTarget')){$('ftVolTarget').innerHTML=optsHtml; $('ftVolTarget').value=pickBestTargetCoord(list,/rcc|pcc|concrete|brick/i,defVal);}
  if($('ftShuttTarget')){$('ftShuttTarget').innerHTML=optsHtml; $('ftShuttTarget').value=pickBestTargetCoord(list,/shutt|formwork|centering/i,defVal);}
  if($('pipeExcTarget')){$('pipeExcTarget').innerHTML=optsHtml; $('pipeExcTarget').value=pickBestTargetCoord(list,/excav|earth/i,defVal);}
  if($('pipePccTarget')){$('pipePccTarget').innerHTML=optsHtml; $('pipePccTarget').value=pickBestTargetCoord(list,/pcc|bed|concrete/i,defVal);}
  if($('pipeLayTarget')){$('pipeLayTarget').innerHTML=optsHtml; $('pipeLayTarget').value=pickBestTargetCoord(list,/pipe|laying|drain/i,defVal);}
  if($('rdExcTarget')){$('rdExcTarget').innerHTML=optsHtml; $('rdExcTarget').value=pickBestTargetCoord(list,/excav|earth|subgrade/i,defVal);}
  if($('rdBaseTarget')){$('rdBaseTarget').innerHTML=optsHtml; $('rdBaseTarget').value=pickBestTargetCoord(list,/sand|pcc|gsb|wmm|granul|bed/i,defVal);}
  if($('rdSurfTarget')){$('rdSurfTarget').innerHTML=optsHtml; $('rdSurfTarget').value=pickBestTargetCoord(list,/paver|ipb|interlock|cc\s*road|bitum|dbm|bc|concrete/i,defVal);}
  if($('rdEdgeTarget')){$('rdEdgeTarget').innerHTML=optsHtml; $('rdEdgeTarget').value=pickBestTargetCoord(list,/kerb|edging|shutt|formwork/i,defVal);}
 }
 initStructDB(); initPipeTool(); renderRoadUI(); syncTsUnitLabels();
 if(tsFromMeas){ loadItemIntoToolsSuite(mmRows); }
 else { const v=$('tsTargetItem').value; if(v){loadItemIntoToolsSuite(resolveTsCoordItem(p,v)?.meas);} else {tsHasExisting=false;tsQueue=[];renderTsQueue();} }
 if(initialTool && ['earth','footing','pipe','struct','road'].includes(initialTool)) switchTsTab(initialTool);
 else if(!tsHasExisting||tsQueue.every(r=>r.tsMeta?.tool==='bbs'||r.tsMeta?.tool==='lumpsum')) switchTsTab('earth');
 $('toolsSuiteModal').classList.add('open');
}
window.openToolsSuite=openToolsSuite;
window.loadTsMetaToForm=loadTsMetaToForm;
window.openToolsSuiteForRow=function(rowIdx){
 const p=curProj(), row=(typeof mmRows!=='undefined'?mmRows?.[rowIdx]:null);
 if(!p||!row) return;
 const meta=row.tsMeta||(row.toolLink?.params?{tool:row.toolLink.tool,unit:row.toolLink.unit||'metric',params:JSON.parse(JSON.stringify(row.toolLink.params))}:null);
 if(!meta||!meta.tool){toast('No saved calculator parameters on this row');return;}
 tsFromMeas=true;
 tsEditRowIdx=rowIdx;
 tsHasExisting=true;
 tsQueue=[];
 const k=(typeof mmTarget!=='undefined'&&mmTarget?.kind)||'est';
 if(k==='dnit'){tsScopeKind='dnit';tsScopeKey='dnit';}
 else if(k==='var'){tsScopeKind='var';tsScopeKey='var_'+(p.variations?.[p.activeVarIdx||0]?.id||((p.activeVarIdx||0)+1));}
 else if(k==='bill'){tsScopeKind='bill';tsScopeKey='bill_'+(p.bill?.id||((p.activeBillIdx||0)+1));}
 else{tsScopeKind='estimate';tsScopeKey='estimate';}
 $('tsTargetWrap').style.display='none';
 if($('ftTargetsRow')) $('ftTargetsRow').style.display='none';
 if($('pipeTargetsRow')) $('pipeTargetsRow').style.display='none';
 if($('rdTargetsRow')) $('rdTargetsRow').style.display='none';
 initStructDB(); initPipeTool(); renderRoadUI(); syncTsUnitLabels();
 renderTsQueue();
 loadTsMetaToForm(meta);
 $('toolsSuiteModal').classList.add('open');
 toast(`Editing row #${rowIdx+1} — adjust values, click Add to Queue, then Update Row`);
};
$('tsTargetItem').onchange=()=>{
 const p=curProj(), v=$('tsTargetItem').value;
 if(p&&v){loadItemIntoToolsSuite(resolveTsCoordItem(p,v)?.meas);}
 updateStructPreview();
};
$('btnToolSuite').onclick=()=>openToolsSuite(false);
$('btnMmTools').onclick=()=>openToolsSuite(true);
$('tsNav').onclick=e=>{
 const b=e.target.closest('[data-tstool]'); if(!b)return;
 switchTsTab(b.dataset.tstool);
};
// Client-side pdf-lib helper (shared by Sidebar PDF Utilities)
async function ensurePdfLib(){
 if(window.PDFLib) return window.PDFLib;
 if($('pdfLibStatus')) $('pdfLibStatus').textContent='Loading pdf-lib...';
 await new Promise((res,rej)=>{
  const s=document.createElement('script');
  s.src='https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js';
  s.onload=res; s.onerror=()=>rej(new Error('Failed to load pdf-lib (check network)'));
  document.head.appendChild(s);
 });
 if($('pdfLibStatus')) $('pdfLibStatus').textContent='100% Client-Side (pdf-lib)';
 return window.PDFLib;
}
function downloadBytes(bytes, filename){
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 a.href=url; a.download=filename; a.click();
 setTimeout(()=>URL.revokeObjectURL(url),10000);
}
$('tsUnitToggle').onclick=e=>{const b=e.target.closest('[data-tsunit]');if(b){tsUnit=b.dataset.tsunit;syncTsUnitLabels();}};
$('ewShape').onchange=()=>{$('ewRectBox').style.display=$('ewShape').value==='rect'?'block':'none';$('ewTrapBox').style.display=$('ewShape').value==='trap'?'block':'none';updateEarthPreview();};
['ewMode','ewNos','ewWs','ewDepthAllow','ewRL','ewRW','ewRD','ewTLt','ewTWt','ewTLb','ewTWb','ewTD'].forEach(id=>{const el=$(id);if(el){el.oninput=updateEarthPreview;el.onchange=updateEarthPreview;}});
$('ts-pane-earth').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('btnAddEarth').click();}});
$('btnAddEarth').onclick=()=>{
 const isImp=tsUnit==='imperial', nm=$('ewName').value||'Earthwork', mode=+$('ewMode').value||1, nos=Math.max(1,+$('ewNos').value||1), sh=$('ewShape').value, toM=v=>isImp?v*FT:v;
 let vol=0, desc='';
 const meta={tool:'earth',unit:tsUnit,params:{name:nm,mode,nos,shape:sh,ws:$('ewWs').checked,depthAllow:$('ewDepthAllow').checked,rL:$('ewRL').value,rW:$('ewRW').value,rD:$('ewRD').value,tLt:$('ewTLt').value,tWt:$('ewTWt').value,tLb:$('ewTLb').value,tWb:$('ewTWb').value,tD:$('ewTD').value}};
 if(sh==='rect'){
  const L=toM(+$('ewRL').value||0), W=toM(+$('ewRW').value||0), D=toM(+$('ewRD').value||0);
  if(L<=0||W<=0||D<=0){toast('Valid Length, Width & Depth required');return;}
  let eL=L, eW=W; const notes=[];
  if($('ewWs').checked){eL+=1.2;eW+=1.2;notes.push('+0.6m WS');}
  if($('ewDepthAllow').checked&&D>1){const ex=(D-1)*0.1;eL+=ex;eW+=ex;notes.push('+Slope');}
  vol=eL*eW*D; desc=`${nm} - ${mode===1?'Excavation':'Backfill'} ${notes.length?`[${notes.join(',')}] `:''}(Eff:${eL.toFixed(2)}×${eW.toFixed(2)}×${D.toFixed(2)}m)`;
 } else {
  const Lt=toM(+$('ewTLt').value||0), Wt=toM(+$('ewTWt').value||0), Lb=toM(+$('ewTLb').value||0), Wb=toM(+$('ewTWb').value||0), D=toM(+$('ewTD').value||0);
  if(Lt<=0||Wt<=0||D<=0){toast('Valid Top dims & Depth required');return;}
  vol=(D/6)*(Lt*Wt+Lb*Wb+4*((Lt+Lb)/2)*((Wt+Wb)/2));
  desc=`${nm} - Trapezoidal ${mode===1?'Excavation':'Backfill'} [Prismoidal Vol]`;
 }
 pushTsQueue(desc,nos*mode,vol,meta,tsFromMeas?'':($('tsTargetItem')?.value||''));
};
['ftPlan','ftElev'].forEach(id=>$(id).onchange=renderFootingUI);
if($('ftNos')) $('ftNos').oninput=updateFootingPreview;
$('btnFtVol').onclick=()=>addFootingEntry('vol');
$('btnFtShutt').onclick=()=>addFootingEntry('shutt');
$('pipeType').onchange=()=>{const ds=PIPE_DATA[$('pipeType').value]||[];$('pipeDia').innerHTML=ds.map(d=>`<option value="${d.id}">${d.id} mm</option>`).join('');renderPipeSpecs();};
$('pipeDia').onchange=renderPipeSpecs;
function renderRoadUI(){
 const pr=$('rdPreset')?.value||'ipb';
 if($('rdBoxIpb')) $('rdBoxIpb').style.display=pr==='ipb'?'grid':'none';
 if($('rdBoxCc')) $('rdBoxCc').style.display=pr==='cc'?'grid':'none';
 if($('rdBoxFlex')) $('rdBoxFlex').style.display=pr==='flex'?'grid':'none';
 updateRoadPreview();
}
function updateRoadPreview(){
 const svgBox=$('rdSvgBox'), prev=$('rdPreview'); if(!svgBox||!prev) return;
 const pr=$('rdPreset')?.value||'ipb';
 const isImp=tsUnit==='imperial', L=(+$('rdLen')?.value||0)*(isImp?FT:1), W=(+$('rdW')?.value||0)*(isImp?FT:1), nos=Math.max(1,+$('rdNos')?.value||1);
 const area=L*W*nos;
 let layers=[], summary='';
 if(pr==='ipb'){
  const excD=+$('rdIpbExcD')?.value||200, sandT=+$('rdSandT')?.value||50, ipbT=+$('rdIpbT')?.value||60;
  const kerbOn=!!$('rdKerbOn')?.checked, kw=+$('rdKerbW')?.value||150, kh=+$('rdKerbH')?.value||250;
  layers=[
   {lbl:`IPB ${ipbT}mm`,h:26,col:'var(--primary)',op:0.26},
   {lbl:`Sand ${sandT}mm`,h:20,col:'#d97706',op:0.28},
   {lbl:`Subgrade ${excD}mm`,h:36,col:'#64748b',op:0.22}
  ];
  summary=L>0&&W>0?`IPB Area: ${area.toFixed(2)} sqm · Sand: ${(area*sandT/1000).toFixed(2)} cum · Excav: ${(area*excD/1000).toFixed(2)} cum${kerbOn?` · Kerb: ${(2*L*nos).toFixed(1)} rmt (${(2*L*nos*(kw/1000)*(kh/1000)).toFixed(2)} cum)`:''}`:'IPB Street: Subgrade + Sand Cushion + Paver Block + Kerb';
 } else if(pr==='cc'){
  const excD=+$('rdCcExcD')?.value||250, pccT=+$('rdPccT')?.value||100, ccT=+$('rdCcT')?.value||150;
  const shOn=!!$('rdShuttOn')?.checked;
  layers=[
   {lbl:`CC Slab ${ccT}mm`,h:32,col:'var(--primary)',op:0.28},
   {lbl:`Lean PCC ${pccT}mm`,h:24,col:'#0f766e',op:0.25},
   {lbl:`Subgrade ${excD}mm`,h:30,col:'#64748b',op:0.22}
  ];
  summary=L>0&&W>0?`CC Vol: ${(area*ccT/1000).toFixed(2)} cum · PCC: ${(area*pccT/1000).toFixed(2)} cum · Excav: ${(area*excD/1000).toFixed(2)} cum${shOn?` · Shutt: ${(2*L*nos*(ccT/1000)).toFixed(2)} sqm`:''}`:'CC Street: Subgrade + Lean PCC Bed + CC Slab + Shuttering';
 } else {
  const gsb=+$('rdGsbT')?.value||200, wmm=+$('rdWmmT')?.value||250, dbm=+$('rdDbmT')?.value||50, bc=+$('rdBcT')?.value||30;
  const totT=gsb+wmm+dbm+bc;
  layers=[
   {lbl:`BC ${bc}mm`,h:14,col:'#1e293b',op:0.55},
   {lbl:`DBM ${dbm}mm`,h:18,col:'#334155',op:0.42},
   {lbl:`WMM ${wmm}mm`,h:28,col:'#0369a1',op:0.24},
   {lbl:`GSB ${gsb}mm`,h:26,col:'#d97706',op:0.24}
  ];
  summary=L>0&&W>0?`Total Crust: ${totT}mm · Area: ${area.toFixed(2)} sqm · GSB: ${(area*gsb/1000).toFixed(2)} cum · WMM: ${(area*wmm/1000).toFixed(2)} cum`:'Flexible Road: GSB + WMM + DBM + BC';
 }
 prev.textContent=summary;
 let y=26;
 const rects=layers.map(l=>{
  const r=`<rect x="44" y="${y}" width="212" height="${l.h}" fill="${l.col}" fill-opacity="${l.op}" stroke="var(--border-strong)" stroke-width="1.2"/><text x="150" y="${y+l.h/2+4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--text)">${l.lbl}</text>`;
  y+=l.h; return r;
 }).join('');
 const kerbSvg=(pr==='ipb'&&$('rdKerbOn')?.checked)?`<rect x="30" y="20" width="14" height="52" fill="var(--primary)" fill-opacity="0.35" stroke="var(--primary)" stroke-width="1.2"/><rect x="256" y="20" width="14" height="52" fill="var(--primary)" fill-opacity="0.35" stroke="var(--primary)" stroke-width="1.2"/>`:'';
 svgBox.innerHTML=`<svg viewBox="0 0 300 132" style="width:100%;height:auto;max-height:150px;"><text x="150" y="14" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--primary)">W = ${W>0?W.toFixed(2)+' m':'Road Width'}</text>${rects}${kerbSvg}<text x="150" y="${Math.min(126,y+15)}" text-anchor="middle" font-size="10" fill="var(--subtext)">${pr.toUpperCase()} Cross-Section (L = ${L>0?L.toFixed(2)+' m':'—'})</text></svg>`;
}
window.addRoadEntry=action=>{
 const pr=$('rdPreset')?.value||'ipb', isImp=tsUnit==='imperial', nm=($('rdName')?.value||'Road').trim()||'Road';
 const L=(+$('rdLen')?.value||0)*(isImp?FT:1), W=(+$('rdW')?.value||0)*(isImp?FT:1), nos=Math.max(1,+$('rdNos')?.value||1);
 if(L<=0||W<=0){toast('Enter valid Street Length & Width');return;}
 const params={
  preset:pr,name:nm,len:$('rdLen').value,w:$('rdW').value,nos,
  ipbExcD:+$('rdIpbExcD')?.value||200,sandT:+$('rdSandT')?.value||50,ipbT:+$('rdIpbT')?.value||60,
  kerbOn:!!$('rdKerbOn')?.checked,kerbW:+$('rdKerbW')?.value||150,kerbH:+$('rdKerbH')?.value||250,
  ccExcD:+$('rdCcExcD')?.value||250,pccT:+$('rdPccT')?.value||100,ccT:+$('rdCcT')?.value||150,shuttOn:!!$('rdShuttOn')?.checked,
  gsbT:+$('rdGsbT')?.value||200,wmmT:+$('rdWmmT')?.value||250,dbmT:+$('rdDbmT')?.value||50,bcT:+$('rdBcT')?.value||30
 };
 const meta={tool:'road',unit:tsUnit,params};
 const tExc=tsFromMeas?'':($('rdExcTarget')?.value||$('tsTargetItem')?.value||'');
 const tBase=tsFromMeas?'':($('rdBaseTarget')?.value||$('tsTargetItem')?.value||'');
 const tSurf=tsFromMeas?'':($('rdSurfTarget')?.value||$('tsTargetItem')?.value||'');
 const tEdge=tsFromMeas?'':($('rdEdgeTarget')?.value||$('tsTargetItem')?.value||'');
 const area=L*W;
 if(pr==='ipb'){
  if(action==='subgrade'||action==='all') pushTsQueue(`${nm} [IPB] — Subgrade Excavation (${L.toFixed(2)}×${W.toFixed(2)}×${(params.ipbExcD/1000).toFixed(3)}m)`,nos,area*(params.ipbExcD/1000),meta,tExc);
  if(action==='base'||action==='all') pushTsQueue(`${nm} [IPB] — Sand Cushion ${params.sandT}mm (${L.toFixed(2)}×${W.toFixed(2)}m)`,nos,area*(params.sandT/1000),meta,tBase);
  if(action==='surface'||action==='all') pushTsQueue(`${nm} [IPB] — ${params.ipbT}mm Interlocking Paver Block (sqm)`,nos,area,meta,tSurf);
  if((action==='edge'||action==='all')&&params.kerbOn) pushTsQueue(`${nm} [IPB] — Kerb Edging Both Sides (rmt)`,nos*2,L,meta,tEdge);
 } else if(pr==='cc'){
  if(action==='subgrade'||action==='all') pushTsQueue(`${nm} [CC] — Subgrade Excavation (${(params.ccExcD/1000).toFixed(3)}m)`,nos,area*(params.ccExcD/1000),meta,tExc);
  if(action==='base'||action==='all') pushTsQueue(`${nm} [CC] — Lean PCC Bed ${params.pccT}mm`,nos,area*(params.pccT/1000),meta,tBase);
  if(action==='surface'||action==='all') pushTsQueue(`${nm} [CC] — CC Pavement Slab ${params.ccT}mm`,nos,area*(params.ccT/1000),meta,tSurf);
  if((action==='edge'||action==='all')&&params.shuttOn) pushTsQueue(`${nm} [CC] — Side Shuttering Both Sides (sqm)`,nos*2,L*(params.ccT/1000),meta,tEdge);
 } else {
  const totExc=(params.gsbT+params.wmmT+params.dbmT+params.bcT)/1000;
  if(action==='subgrade'||action==='all') pushTsQueue(`${nm} [Flex] — Box Cutting / Subgrade (${(totExc*1000).toFixed(0)}mm)`,nos,area*totExc,meta,tExc);
  if(action==='base'||action==='all'){
   pushTsQueue(`${nm} [Flex] — GSB Layer ${params.gsbT}mm (cum)`,nos,area*(params.gsbT/1000),meta,tBase);
   pushTsQueue(`${nm} [Flex] — WMM Layer ${params.wmmT}mm (cum)`,nos,area*(params.wmmT/1000),meta,tBase);
  }
  if(action==='surface'||action==='all'){
   pushTsQueue(`${nm} [Flex] — DBM ${params.dbmT}mm (sqm)`,nos,area,meta,tSurf);
   pushTsQueue(`${nm} [Flex] — BC Wearing Coat ${params.bcT}mm (sqm)`,nos,area,meta,tSurf);
  }
 }
};
$('rdPreset')?.addEventListener('change',renderRoadUI);
['rdName','rdLen','rdW','rdNos','rdIpbExcD','rdSandT','rdIpbT','rdKerbOn','rdKerbW','rdKerbH','rdCcExcD','rdPccT','rdCcT','rdShuttOn','rdGsbT','rdWmmT','rdDbmT','rdBcT'].forEach(id=>{const el=$(id);if(el){el.oninput=updateRoadPreview;el.onchange=updateRoadPreview;}});
$('stModeToggle').onclick=e=>{const b=e.target.closest('[data-stmode]');if(!b)return;$('stModeToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));$('stStdBox').style.display=b.dataset.stmode==='std'?'grid':'none';$('stCusBox').style.display=b.dataset.stmode==='cus'?'grid':'none';updateStructPreview();};
$('stCat').onchange=populateStructProfiles; $('stProfile').onchange=updateStructPreview;
['stStdLen','stStdNos','stCusL','stCusW','stCusT','stCusDen','stCusNos'].forEach(id=>{if($(id))$(id).oninput=updateStructPreview;});
$('stStdBox').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('btnAddStructStd').click();}});
$('stCusBox').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('btnAddStructCus').click();}});
$('btnAddStructStd').onclick=()=>{
 const nm=$('stStdName').value||'Steel', des=$('stProfile').options[$('stProfile').selectedIndex]?.textContent||'', w=+$('stProfile').value||0, l=(+$('stStdLen').value||0)*(tsUnit==='imperial'?FT:1), nos=Math.max(1,+$('stStdNos').value||1);
 if(w<=0||l<=0){toast('Select section & length');return;}
 const tgt=getTsActiveTargetItem(), fac=steelUnitFactor(tgt?.unit), uLbl=steelUnitLabel(tgt?.unit);
 pushTsQueue(`${nm} - ${des} (L=${l.toFixed(2)}m${fac!==1?` → ${uLbl}`:''})`,nos,w*l*fac,{tool:'struct',unit:tsUnit,params:{mode:'std',name:nm,cat:$('stCat').value,profileVal:$('stProfile').value,len:$('stStdLen').value,nos}},tsFromMeas?'':($('tsTargetItem')?.value||''));
};
$('btnAddStructCus').onclick=()=>{
 const isImp=tsUnit==='imperial', nm=$('stCusName').value||'Plate', tp=$('stCusType').value, L=(+$('stCusL').value||0)*(isImp?FT:1), W=(+$('stCusW').value||0)*(isImp?FT:1), T=(+$('stCusT').value||0)/1000, den=+$('stCusDen').value||7850, nos=Math.max(1,+$('stCusNos').value||1);
 if(L<=0||W<=0||T<=0){toast('Valid Plate L, W & Thickness required');return;}
 const tgt=getTsActiveTargetItem(), fac=steelUnitFactor(tgt?.unit), uLbl=steelUnitLabel(tgt?.unit);
 pushTsQueue(`${nm} - ${tp} (${L.toFixed(2)}×${W.toFixed(2)}m, ${+$('stCusT').value}mm${fac!==1?` → ${uLbl}`:''})`,nos,L*W*T*den*fac,{tool:'struct',unit:tsUnit,params:{mode:'cus',name:nm,cusType:tp,cusDen:den,cusL:$('stCusL').value,cusW:$('stCusW').value,cusT:$('stCusT').value,nos}},tsFromMeas?'':($('tsTargetItem')?.value||''));
};
$('tsClearBtn').onclick=()=>{tsQueue=[];renderTsQueue();};
$('tsInsertAllBtn').onclick=()=>{
 if(!tsQueue.length&&!tsHasExisting)return;
 const mkRow=e=>{
  const row={desc:e.desc,no:e.no,l:'',b:'',h:'',direct:e.qty,tsMeta:e.tsMeta||null};
  if(e.tsMeta?.tool&&typeof window.buildToolLink==='function'){
   const tl=window.buildToolLink({tool:e.tsMeta.tool,scopeKey:tsScopeKey||'estimate',sourceId:'',sourceLabel:(e.tsMeta.params?.name||e.tsMeta.tool),unit:e.tsMeta.unit||tsUnit,params:e.tsMeta.params||null});
   if(tl) row.toolLink=tl;
  }
  return row;
 };
 if(tsFromMeas && tsEditRowIdx>=0){
  if(!tsQueue.length){toast('Click Add to Queue first to replace this row');return;}
  const newRows=tsQueue.map(mkRow);
  const idx=Math.min(tsEditRowIdx,Math.max(0,mmRows.length-1));
  mmRows.splice(idx,1,...newRows);
  tsEditRowIdx=-1; tsQueue=[]; tsHasExisting=false; $('toolsSuiteModal').classList.remove('open');
  renderMeasRows(); autoSaveMeas(); toast(`Updated calculator row (${newRows.length} row${newRows.length>1?'s':''})!`);
  return;
 }
 if(tsFromMeas){
  const newRows=tsQueue.map(mkRow);
  const kept=mmRows.slice(0,-1).filter(m=>!m.tsMeta);
  mmRows=[...kept,...newRows,{desc:'',no:1,l:'',b:'',h:'',direct:''}];
  tsQueue=[]; tsHasExisting=false; $('toolsSuiteModal').classList.remove('open');
  renderMeasRows(); autoSaveMeas(); toast(`Updated ${newRows.length} Eng. Suite row(s)!`);
  return;
 }
 const p=curProj(), primCoord=$('tsTargetItem')?.value||'';
 if(!p||!primCoord){toast('No target item selected');return;}
 const grouped={};
 tsQueue.forEach(e=>{
  const c=e.targetCoord||primCoord;
  if(!grouped[c]) grouped[c]=[];
  grouped[c].push(mkRow(e));
 });
 if(tsHasExisting&&!grouped[primCoord]) grouped[primCoord]=[];
 let touched=0, totalAdded=0;
 Object.entries(grouped).forEach(([coord,rows])=>{
  const it=resolveTsCoordItem(p,coord);
  if(!it)return;
  const toolsInBatch=new Set(rows.map(r=>r.tsMeta?.tool||r.toolLink?.tool).filter(Boolean));
  const kept=(it.meas||[]).filter(m=>{
   const mt=m.tsMeta?.tool||m.toolLink?.tool;
   if(coord===primCoord&&tsHasExisting&&m.tsMeta) return false;
   if(mt&&toolsInBatch.has(mt)) return false;
   return true;
  });
  it.meas=kept.concat(rows);
  if(coord.startsWith('dnit:')&&it.meas.length) it.dnitQty=itemQty(it,null);
  else if(coord.startsWith('var:')&&it.meas.length) it.propQty=itemQty(it,null);
  else if(coord.startsWith('bill:')&&typeof maybeAutoSyncDraftVariation==='function') maybeAutoSyncDraftVariation(p,p.bill);
  touched++; totalAdded+=rows.length;
 });
 tsQueue=[]; tsHasExisting=false; $('toolsSuiteModal').classList.remove('open');
 saveProjectsLocal(); renderAll();
 toast(`Inserted ${totalAdded} Eng. Suite row(s) across ${touched} item(s)!`);
};

// Steel Unit Normalization + Full BBS Studio Iframe Bridge
function steelUnitFactor(u){
 const s=(u||'').toLowerCase().trim();
 if(s==='mt'||s.includes('tonne')||s==='t'||s==='m.t.'||s==='m.t') return 0.001;
 if(s.includes('qtl')||s.includes('quintal')) return 0.01;
 return 1;
}
function steelUnitLabel(u){
 const f=steelUnitFactor(u);
 return f===0.001?'MT':(f===0.01?'Qtl':'kg');
}
window.steelUnitFactor=steelUnitFactor;
window.steelUnitLabel=steelUnitLabel;
window.openBbsForScope=function(scopeKey){
 const p=curProj(); if(!p)return;
 p.estimate.activeBbsScope=scopeKey||'estimate';
 saveProjectsLocal();
 switchView('bbs');
};
if($('btnToolBbs')) $('btnToolBbs').onclick=()=>window.openBbsForScope('estimate');

// Unified 3-Tier Steel & BBS Workspace (1. Lumpsum kg/Cum | 2. Basic BBS & Stirrups | 3. Blended Advanced CAD)
let bbUnit='metric';
window.getBbsScopes=function(p){
 if(!p)return [{key:'estimate',label:'Detailed Estimate',kind:'estimate',billIdx:-1}];
 const out=[{key:'estimate',label:'Detailed Estimate',kind:'estimate',billIdx:-1}];
 const bills=typeof ensureBills==='function'?(ensureBills(p),p.bills):(Array.isArray(p.bills)&&p.bills.length?p.bills:(p.bill?[p.bill]:[]));
 bills.forEach((bl,bi)=>{
  if(!bl)return;
  if(!bl.id) bl.id='b_'+(bi+1);
  const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
  out.push({key:'bill_'+bl.id,label:lbl,kind:'bill',billIdx:bi,billObj:bl});
 });
 return out;
};
window.getActiveBbsScope=function(p){
 const scopes=getBbsScopes(p);
 const key=p?.estimate?.activeBbsScope||'estimate';
 return scopes.find(s=>s.key===key)||scopes[0];
};
window.getBbsStore=function(p){
 const sc=getActiveBbsScope(p);
 if(sc.kind==='bill' && sc.billObj){
  sc.billObj.bbs=sc.billObj.bbs||{steelMode:'basic',steelTargetId:'',steelSyncMode:'dia',steelIncludeWastage:false,steelLumpsum:[],steelBasic:[],bbsStudio:{}};
  return sc.billObj.bbs;
 }
 return p.estimate;
};
window.getBbsScopeItems=function(p){
 if(!p)return [];
 const sc=getActiveBbsScope(p);
 if(sc.kind==='bill' && sc.billObj){
  return (sc.billObj.items||[]).map((bi,idx)=>{
   if(!bi.id) bi.id='bi_'+(idx+1);
   return {id:bi.id,sr:idx+1,code:bi.isNs?'NS':(bi.code||''),desc:bi.desc||'',unit:bi.unit||'',ref:bi,qty:itemQty(bi,null)};
  });
 }
 const e=calcEst(p), out=[]; let sr=1;
 (p.estimate.components||[]).forEach(mc=>(mc.subs||[]).forEach(sc2=>(sc2.items||[]).forEach(it=>{
  out.push({id:it.id,sr:sr++,code:it.isNs?'NS':(it.code||''),desc:it.desc||'',unit:it.unit||'',ref:it,qty:itemQty(it,e.qMap)});
 })));
 return out;
};
function getConcQtyForLsRow(p, row){
 if(row.concItemId){
  const items=getBbsScopeItems(p);
  const found=items.find(x=>x.id===row.concItemId);
  if(found) return {qty:found.qty, label:`#${found.code} — ${found.desc.slice(0,36)} (${found.unit||''})`};
 }
 return {qty:+row.concQty||0, label:'Manual Cum'};
}
function switchBbsMode(mode){
 const p=curProj(); if(!p)return;
 getBbsStore(p).steelMode=mode;
 saveProjectsLocal();
 renderBbsWorkspace();
 if(typeof window.replaceNavHistory==='function') window.replaceNavHistory();
}
window.switchBbsMode=switchBbsMode;
function getActiveBbsTargetItem(p){
 const store=getBbsStore(p);
 const id=$('bbsWsTarget')?.value||store?.steelTargetId||'';
 if(!p||!id) return null;
 return getBbsScopeItems(p).find(x=>x.id===id)?.ref||null;
}
function updateBbsWsUnitBadge(){
 const p=curProj(), tgt=getActiveBbsTargetItem(p), badge=$('bbsWsUnit');
 if(!badge)return;
 if(!tgt){badge.textContent='Unit: kg';return;}
 const lbl=steelUnitLabel(tgt.unit), fac=steelUnitFactor(tgt.unit);
 badge.textContent=`${tgt.unit||lbl}${fac!==1?` (×${fac})`:''}`;
}
function renderBbsLumpsumPane(p){
 const store=getBbsStore(p);
 store.steelLumpsum=store.steelLumpsum||[];
 const items=getBbsScopeItems(p), concOpts=['<option value="">-- Manual Concrete Qty --</option>'];
 items.forEach(it=>{
  concOpts.push(`<option value="${esc(it.id)}">${esc(`#${it.sr} | ${it.code} (${it.qty.toFixed(2)} ${it.unit||''}) — ${it.desc.slice(0,36)}`)}</option>`);
 });
 if($('bbsLsConcItem')){
  const prev=$('bbsLsConcItem').value;
  $('bbsLsConcItem').innerHTML=concOpts.join('');
  if(prev && items.some(x=>x.id===prev)) $('bbsLsConcItem').value=prev;
 }
 const rows=store.steelLumpsum;
 let totKg=0;
 $('bbsLsBody').innerHTML=rows.map((r,i)=>{
  const src=getConcQtyForLsRow(p,r), wtKg=src.qty*(+r.rateKgPerCum||0);
  totKg+=wtKg;
  return `<tr>
   <td class="c">${i+1}</td>
   <td><b>${esc(r.member||'RCC Member')}</b></td>
   <td class="mu" style="font-size:11.5px;">${esc(src.label)}</td>
   <td class="r mono">${r.concItemId?f3(src.qty):`<input type="number" step="any" data-lsidx="${i}" data-lsf="concQty" value="${r.concQty}" style="width:76px;text-align:right;padding:2px 5px;font-size:12px;">`}</td>
   <td class="r mono"><input type="number" step="any" data-lsidx="${i}" data-lsf="rateKgPerCum" value="${r.rateKgPerCum}" style="width:76px;text-align:right;padding:2px 5px;font-size:12px;"></td>
   <td class="r mono"><b>${f2(wtKg)}</b></td>
   <td class="r mono">${(wtKg/1000).toFixed(3)}</td>
   <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="getBbsStore(curProj()).steelLumpsum.splice(${i},1);saveProjectsLocal();renderBbsWorkspace();">×</button></td>
  </tr>`;
 }).join('')||'<tr><td colspan="8" class="c mu">No lumpsum reinforcement entries yet. Pick a preset or link a Concrete item above.</td></tr>';
 if($('bbsLsFoot')){
  $('bbsLsFoot').innerHTML=rows.length?`<tr class="tot"><td colspan="5">GRAND TOTAL (LUMPSUM)</td><td class="r mono">${f2(totKg)} kg</td><td class="r mono">${(totKg/1000).toFixed(3)} MT</td><td></td></tr>`:'';
 }
 if($('bbsLsGrandPill')) $('bbsLsGrandPill').textContent=`Total: ${f2(totKg)} kg (${(totKg/1000).toFixed(3)} MT)`;
}
function _calcCanonicalStirrupHook(dia, hookMult, isCircular){
 const h135=2*Math.max(10*dia,75);
 const h90=2*(9*dia);
 if(isCircular) return hookMult===10?(h135-6*dia):(h90-4*dia);
 return hookMult===10?(h135-12*dia):(h90-10*dia);
}
function calcBasicStirrup(){
 const isImp=bbUnit==='imperial', tp=$('bsType')?.value||'2leg', dia=+$('bsDia')?.value||8;
 const toMM=v=>isImp?v*304.8:v;
 const b=toMM(+$('bsB')?.value||0), d=toMM(+$('bsD')?.value||0), cov=+$('bsCov')?.value||25;
 const hookMult=+$('bsHook')?.value||10, span=toMM(+$('bsSpan')?.value||0), space=(+$('bsSpace')?.value||150)*(isImp?25.4:1);
 const mem=Math.max(1,+$('bsMem')?.value||1);
 let cutMM=0, bpm=1, roleLbl='Stirrups';
 if(tp==='2leg'){
  const a=Math.max(0,b-2*cov), h=Math.max(0,d-2*cov);
  cutMM=Math.max(0, 2*(a+h) + _calcCanonicalStirrupHook(dia,hookMult,false));
  bpm=span>0&&space>0?(Math.ceil(Number((span/space).toFixed(4)))+1):1;
  roleLbl=`2-Leg Stirrup @${$('bsSpace')?.value||150}${isImp?'"':'mm'}`;
 } else if(tp==='4leg'){
  const a=Math.max(0,b-2*cov), h=Math.max(0,d-2*cov);
  cutMM=Math.max(0, 2*(a+h) + 2*((a/3)+h) + 2*_calcCanonicalStirrupHook(dia,hookMult,false));
  bpm=span>0&&space>0?(Math.ceil(Number((span/space).toFixed(4)))+1):1;
  roleLbl=`4-Leg / Tie @${$('bsSpace')?.value||150}${isImp?'"':'mm'}`;
 } else if(tp==='circ'){
  const coreD=Math.max(0,b-2*cov);
  cutMM=Math.max(0, Math.PI*coreD + _calcCanonicalStirrupHook(dia,hookMult,true));
  bpm=span>0&&space>0?(Math.ceil(Number((span/space).toFixed(4)))+1):1;
  roleLbl=`Circular Ring @${$('bsSpace')?.value||150}${isImp?'"':'mm'}`;
 } else {
  const coreD=Math.max(0,b-2*cov), pitch=Math.max(25,space), turns=span>0?(Math.ceil(span/pitch)+2):1;
  cutMM=Math.max(0, turns*Math.sqrt(Math.pow(Math.PI*coreD,2)+pitch*pitch) + _calcCanonicalStirrupHook(dia,hookMult,true));
  bpm=1;
  roleLbl=`Helical (${turns} turns @${$('bsSpace')?.value||150}${isImp?'"':'mm'})`;
 }
 const cutLenM=cutMM/1000, uw=(dia*dia)/162.2, bars=mem*bpm, totLenM=bars*cutLenM, wtKg=totLenM*uw;
 return {tp,dia,mem,bpm,bars,cutLenM,totLenM,uw,wtKg,roleLbl};
}
function updateBasicBbsPreviews(){
 if($('bbPreview')){
  const isImp=bbUnit==='imperial', dia=+$('bbDia')?.value||12, uw=(dia*dia)/162.2, cut=+$('bbLen')?.value||0;
  const cutM=isImp?cut*FT:cut/1000, mem=Math.max(1,+$('bbMem')?.value||1), man=+$('bbBpm')?.value||0;
  const spanMM=isImp?(+$('bbSpan')?.value||0)*304.8:(+$('bbSpan')?.value||0), spaceMM=isImp?(+$('bbSpace')?.value||0)*25.4:(+$('bbSpace')?.value||0);
  const bpm=man>0?man:(spanMM>0&&spaceMM>0?Math.ceil(Number((spanMM/spaceMM).toFixed(4)))+1:1);
  const kg=cutM*uw*mem*bpm;
  $('bbPreview').textContent=cut>0?`${dia}mm Ø (${uw.toFixed(3)} kg/m) • ${mem*bpm} bars (${(cutM*mem*bpm).toFixed(2)}m) → ${kg.toFixed(2)} kg`:`${dia}mm Ø = ${uw.toFixed(3)} kg/m`;
 }
 if($('bsPreview')){
  const st=calcBasicStirrup();
  $('bsPreview').textContent=st.cutLenM>0?`Cut Len: ${st.cutLenM.toFixed(3)} m • ${st.bars} bar(s) • Total: ${st.wtKg.toFixed(2)} kg`:'Enter dimensions to preview';
 }
}
function syncBasicBbsUnitLabels(){
 const isImp=bbUnit==='imperial';
 $('bbsBasicUnitToggle')?.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.bunit===bbUnit));
 if($('lblBbLen')) $('lblBbLen').textContent=isImp?'Cut Len (ft)':'Cut Len (mm)';
 if($('lblBbSpan')) $('lblBbSpan').textContent=isImp?'Span (ft)':'Span (mm)';
 if($('lblBbSpace')) $('lblBbSpace').textContent=isImp?'C/C (in)':'C/C (mm)';
 const tp=$('bsType')?.value||'2leg';
 if($('lblBsB')) $('lblBsB').textContent=(tp==='circ'||tp==='helical')?(isImp?'Col Ø (ft)':'Col Ø (mm)'):(isImp?'Width b (ft)':'Width b (mm)');
 if($('lblBsD')) $('lblBsD').textContent=isImp?'Depth d (ft)':'Depth d (mm)';
 if($('bsD')?.closest('.fld')) $('bsD').closest('.fld').style.display=(tp==='circ'||tp==='helical')?'none':'flex';
 if($('lblBsSpan')) $('lblBsSpan').textContent=(tp==='helical')?(isImp?'Height H (ft)':'Height H (mm)'):(isImp?'Span (ft)':'Span (mm)');
 if($('lblBsSpace')) $('lblBsSpace').textContent=(tp==='helical')?(isImp?'Pitch (in)':'Pitch (mm)'):(isImp?'C/C (in)':'C/C (mm)');
 updateBasicBbsPreviews();
}
function renderBbsBasicPane(p){
 const store=getBbsStore(p);
 store.steelBasic=store.steelBasic||[];
 const rows=store.steelBasic;
 const wastePct=store.steelIncludeWastage?3:0;
 let totKg=0;
 rows.forEach(r=>totKg+=(+r.wtKg||0));
 $('bbsBasicTableBody').innerHTML=rows.map((r,i)=>`<tr>
  <td class="c">${i+1}</td>
  <td><b>${esc(r.member)}</b></td>
  <td class="mu" style="font-size:11.5px;">${esc(r.role)}</td>
  <td class="c mono">${r.dia} mm</td>
  <td class="r mono">${r.mem}</td>
  <td class="r mono">${r.bpm}</td>
  <td class="r mono">${(+r.cutLenM||0).toFixed(3)}</td>
  <td class="r mono"><b>${r.bars}</b></td>
  <td class="r mono">${(+r.totLenM||0).toFixed(2)}</td>
  <td class="r mono"><b>${f2(r.wtKg)}</b></td>
  <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="getBbsStore(curProj()).steelBasic.splice(${i},1);saveProjectsLocal();renderBbsWorkspace();">×</button></td>
 </tr>`).join('')||'<tr><td colspan="11" class="c mu">No Basic BBS entries yet. Add Straight Bars or Stirrups/Ties/Helical above.</td></tr>';
 if($('bbsBasicGrandPill')) $('bbsBasicGrandPill').textContent=`${f2(totKg)} kg (${(totKg/1000).toFixed(3)} MT)`;
 if($('btnBbsBasicClear')) $('btnBbsBasicClear').style.display=rows.length?'inline-flex':'none';
 const normEntries=rows.map(r=>({mark:'',member:r.member,role:r.role,dia:+r.dia,mem:+r.mem,bpm:+r.bpm,cutLenM:+r.cutLenM,bars:+r.bars,totLenM:+r.totLenM,uw:+r.uw,wtKg:+r.wtKg}));
 if($('bbsBasicMatrixWrap')) $('bbsBasicMatrixWrap').innerHTML=normEntries.length?buildMemberDiaMatrixHtml(normEntries):'<div class="mu" style="padding:10px;font-size:12px;">Add bar rows to view Member × Diameter summary.</div>';
 if($('bbsBasicDiaWrap')) $('bbsBasicDiaWrap').innerHTML=normEntries.length?buildDiaSummaryTableHtml(normEntries,wastePct):'<div class="mu" style="padding:10px;font-size:12px;">Add bar rows to view Diameter-wise abstract.</div>';
 syncBasicBbsUnitLabels();
}
function renderBbsWorkspace(){
 const p=curProj(); if(!p)return;
 const scopes=getBbsScopes(p), activeSc=getActiveBbsScope(p);
 p.estimate.activeBbsScope=activeSc.key;
 if($('bbsWsScope')){
  $('bbsWsScope').innerHTML=scopes.map(s=>`<option value="${esc(s.key)}">${esc(s.label)}</option>`).join('');
  $('bbsWsScope').value=activeSc.key;
 }
 if($('btnBbsWsSync')) $('btnBbsWsSync').innerHTML=`<span class="material-icons" style="font-size:15px;">sync</span> Sync to ${esc(activeSc.kind==='bill'?activeSc.label:'Estimate')}`;
 if($('bbsWsBackLbl')) $('bbsWsBackLbl').textContent=activeSc.kind==='bill'?activeSc.label:'Estimate';
 if($('topStageLbl') && ACTIVE_VIEW==='bbs') $('topStageLbl').textContent=`${activeSc.label} › Steel & BBS`;
 if(typeof syncSidebarContext==='function' && ACTIVE_VIEW==='bbs') syncSidebarContext('bbs');

 const store=getBbsStore(p);
 store.steelMode=store.steelMode||'basic';
 store.steelSyncMode=store.steelSyncMode||'dia';
 const items=getBbsScopeItems(p);
 if($('bbsWsTarget')){
  $('bbsWsTarget').innerHTML=`<option value="">-- Select ${esc(activeSc.kind==='bill'?activeSc.label:'Estimate')} Item --</option>`+items.map(it=>`<option value="${esc(it.id)}">${esc(`#${it.sr} | ${it.code} — ${it.desc.slice(0,52)} (${it.unit})`)}</option>`).join('');
  let tid=store.steelTargetId||store.bbsStudio?.targetItemId||'';
  if(!tid||!items.some(x=>x.id===tid)){
   const auto=items.find(it=>/steel|reinforce|tmt|tor|fe\s*500|bar|bbs/i.test(it.desc));
   if(auto) tid=auto.id;
  }
  $('bbsWsTarget').value=tid;
  store.steelTargetId=tid;
 }
 if($('bbsWsSyncMode')) $('bbsWsSyncMode').value=store.steelSyncMode;
 if($('bbsWsWastage')) $('bbsWsWastage').checked=!!store.steelIncludeWastage;
 updateBbsWsUnitBadge();

 const mode=store.steelMode;
 $('bbsModeTabs')?.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.bbsmode===mode));
 if($('bbs-pane-lumpsum')) $('bbs-pane-lumpsum').style.display=mode==='lumpsum'?'block':'none';
 if($('bbs-pane-basic')) $('bbs-pane-basic').style.display=mode==='basic'?'block':'none';
 if($('bbs-pane-advanced')) $('bbs-pane-advanced').style.display=mode==='advanced'?'block':'none';
 if($('bbsWsSyncMode')) $('bbsWsSyncMode').style.display=mode==='lumpsum'?'none':'';

 if(mode==='lumpsum') renderBbsLumpsumPane(p);
 else if(mode==='basic') renderBbsBasicPane(p);
 else pushProjectToBbsFrame();
}

// Unified #view-bbs Event Bindings
$('bbsWsScope')?.addEventListener('change',()=>{
 const p=curProj(); if(!p)return;
 p.estimate.activeBbsScope=$('bbsWsScope').value||'estimate';
 saveProjectsLocal(); renderBbsWorkspace();
 if(typeof window.replaceNavHistory==='function') window.replaceNavHistory();
});
$('btnBbsWsBack')?.addEventListener('click',()=>{
 const p=curProj(); if(!p){switchView('projects');return;}
 const sc=getActiveBbsScope(p);
 if(sc.kind==='bill' && sc.billObj){
  p.activeBillIdx=sc.billIdx; p.bill=sc.billObj;
  switchView('bill');
 } else {
  switchView('estimate');
 }
});
$('bbsModeTabs')?.addEventListener('click',e=>{const b=e.target.closest('[data-bbsmode]');if(b)switchBbsMode(b.dataset.bbsmode);});
$('bbsWsTarget')?.addEventListener('change',()=>{const p=curProj();if(!p)return;getBbsStore(p).steelTargetId=$('bbsWsTarget').value;updateBbsWsUnitBadge();saveProjectsLocal();});
$('bbsWsSyncMode')?.addEventListener('change',()=>{const p=curProj();if(!p)return;getBbsStore(p).steelSyncMode=$('bbsWsSyncMode').value;saveProjectsLocal();});
$('bbsWsWastage')?.addEventListener('change',()=>{const p=curProj();if(!p)return;const store=getBbsStore(p);store.steelIncludeWastage=$('bbsWsWastage').checked;saveProjectsLocal();if(store.steelMode==='basic')renderBbsBasicPane(p);});

// Mode 1: Lumpsum listeners
$('bbsLsPresets')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-lsrate]'); if(!b)return;
 if($('bbsLsRate')) $('bbsLsRate').value=b.dataset.lsrate;
 if($('bbsLsMember') && (!$('bbsLsMember').value||$('bbsLsPresets').querySelector(`[data-lsname="${$('bbsLsMember').value}"]`))) $('bbsLsMember').value=b.dataset.lsname||'RCC Member';
 if(+$('bbsLsQty')?.value>0) $('btnBbsLsAdd')?.click();
 else $('bbsLsQty')?.focus();
});
$('bbsLsConcItem')?.addEventListener('change',()=>{
 const p=curProj(), id=$('bbsLsConcItem').value; if(!p||!id)return;
 const src=getConcQtyForLsRow(p,{concItemId:id,concQty:0});
 if($('bbsLsQty')) $('bbsLsQty').value=src.qty.toFixed(3);
 if($('bbsLsMember')&&!$('bbsLsMember').value.trim()) $('bbsLsMember').value=src.label.replace(/^#\d+\s*\|\s*/,'').slice(0,42);
});
$('btnBbsLsAdd')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const store=getBbsStore(p), concItemId=$('bbsLsConcItem')?.value||'';
 const src=getConcQtyForLsRow(p,{concItemId,concQty:+$('bbsLsQty')?.value||0});
 const rate=+$('bbsLsRate')?.value||0;
 if(src.qty<=0||rate<=0){toast('Enter Concrete Qty (> 0) and Rate (kg/Cum)');return;}
 const member=($('bbsLsMember')?.value||'RCC Member').trim();
 store.steelLumpsum=store.steelLumpsum||[];
 store.steelLumpsum.push({id:'ls_'+Date.now(),member,concItemId,concQty:src.qty,rateKgPerCum:rate});
 if($('bbsLsMember')) $('bbsLsMember').value='';
 if($('bbsLsConcItem')) $('bbsLsConcItem').value='';
 if($('bbsLsQty')) $('bbsLsQty').value='';
 saveProjectsLocal(); renderBbsLumpsumPane(p);
});
$('bbsLsBody')?.addEventListener('input',e=>{
 const idx=e.target.dataset.lsidx, f=e.target.dataset.lsf, p=curProj();
 if(idx===undefined||!f||!p)return;
 const store=getBbsStore(p), row=store.steelLumpsum?.[+idx]; if(!row)return;
 row[f]=+e.target.value||0;
 saveProjectsLocal();
 const tr=e.target.closest('tr');
 if(tr){
  const src=getConcQtyForLsRow(p,row), wt=src.qty*(+row.rateKgPerCum||0);
  tr.children[5].innerHTML=`<b>${f2(wt)}</b>`;
  tr.children[6].textContent=(wt/1000).toFixed(3);
 }
 let totKg=0; (store.steelLumpsum||[]).forEach(r=>{totKg+=getConcQtyForLsRow(p,r).qty*(+r.rateKgPerCum||0);});
 if($('bbsLsGrandPill')) $('bbsLsGrandPill').textContent=`Total: ${f2(totKg)} kg (${(totKg/1000).toFixed(3)} MT)`;
 if($('bbsLsFoot')&&store.steelLumpsum.length) $('bbsLsFoot').innerHTML=`<tr class="tot"><td colspan="5">GRAND TOTAL (LUMPSUM)</td><td class="r mono">${f2(totKg)} kg</td><td class="r mono">${(totKg/1000).toFixed(3)} MT</td><td></td></tr>`;
});

// Mode 2: Basic BBS & Stirrups listeners
$('bbsBasicKindTabs')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-bkind]'); if(!b)return;
 $('bbsBasicKindTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 if($('bbsBasicBarForm')) $('bbsBasicBarForm').style.display=b.dataset.bkind==='bar'?'block':'none';
 if($('bbsBasicStirForm')) $('bbsBasicStirForm').style.display=b.dataset.bkind==='stirrup'?'block':'none';
 updateBasicBbsPreviews();
});
$('bbsBasicUnitToggle')?.addEventListener('click',e=>{const b=e.target.closest('[data-bunit]');if(b){bbUnit=b.dataset.bunit;syncBasicBbsUnitLabels();}});
['bbMem','bbDia','bbLen','bbBpm','bbSpan','bbSpace'].forEach(id=>{if($(id))$(id).oninput=updateBasicBbsPreviews;});
['bsType','bsMem','bsDia','bsB','bsD','bsCov','bsHook','bsSpan','bsSpace'].forEach(id=>{if($(id)){$(id).oninput=syncBasicBbsUnitLabels;$(id).onchange=syncBasicBbsUnitLabels;}});
$('bbsBasicBarForm')?.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('btnBbAddBar')?.click();}});
$('bbsBasicStirForm')?.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('btnBbAddStir')?.click();}});
$('btnBbAddBar')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const store=getBbsStore(p), isImp=bbUnit==='imperial', member=($('bbName')?.value||'Member').trim()||'Member', mem=Math.max(1,+$('bbMem')?.value||1), role=$('bbRole')?.value||'Main Bars', dia=+$('bbDia')?.value||12;
 const cut=+$('bbLen')?.value||0, cutLenM=isImp?cut*FT:cut/1000, man=+$('bbBpm')?.value||0;
 if(cutLenM<=0){toast('Enter Cut Length');$('bbLen')?.focus();return;}
 const spanMM=isImp?(+$('bbSpan')?.value||0)*304.8:(+$('bbSpan')?.value||0), spaceMM=isImp?(+$('bbSpace')?.value||0)*25.4:(+$('bbSpace')?.value||0);
 let bpm=man, roleStr=role;
 if(bpm<=0){if(spanMM>0&&spaceMM>0){bpm=Math.ceil(Number((spanMM/spaceMM).toFixed(4)))+1;roleStr+=` @${$('bbSpace').value}${isImp?'"':'mm'}`;}else bpm=1;}
 const bars=mem*bpm, totLenM=bars*cutLenM, uw=(dia*dia)/162.2, wtKg=totLenM*uw;
 store.steelBasic=store.steelBasic||[];
 store._basicPromoted=false;
 store.steelBasic.push({id:'bb_'+Date.now(),member,role:roleStr,dia,mem,bpm,cutLenM,bars,totLenM,uw,wtKg});
 if($('bbLen')) $('bbLen').value='';
 saveProjectsLocal(); renderBbsBasicPane(p);
});
$('btnBbAddStir')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const store=getBbsStore(p), member=($('bsName')?.value||'Member').trim()||'Member', st=calcBasicStirrup();
 if(st.cutLenM<=0){toast('Enter valid stirrup / helical dimensions');return;}
 store.steelBasic=store.steelBasic||[];
 store._basicPromoted=false;
 store.steelBasic.push({id:'bs_'+Date.now(),member,role:st.roleLbl,dia:st.dia,mem:st.mem,bpm:st.bpm,cutLenM:st.cutLenM,bars:st.bars,totLenM:st.totLenM,uw:st.uw,wtKg:st.wtKg});
 saveProjectsLocal(); renderBbsBasicPane(p);
});
$('btnBbsBasicClear')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const store=getBbsStore(p); store.steelBasic=[]; store._basicPromoted=false; saveProjectsLocal(); renderBbsBasicPane(p);
});
let _pendingBbsImportRows=null, _bbsFrameReady=false;
function ensureBbsFrameLoaded(){
 const fr=$('bbsStudioFrame'); if(!fr) return false;
 if(!fr.getAttribute('src') && fr.dataset.src){
  _bbsFrameReady=false;
  fr.src=fr.dataset.src;
  return false;
 }
 return _bbsFrameReady;
}
$('btnBbsPromoteAdv')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const store=getBbsStore(p);
 if(!(store.steelBasic||[]).length){toast('Add at least 1 Basic BBS row first');return;}
 const mapped=store.steelBasic.map((r,i)=>({mark:'B'+(i+1),loc:r.member,shape:'Straight',dia:+r.dia||12,mem:+r.mem||1,bpm:+r.bpm||1,cutLen:+((+r.cutLenM||1).toFixed(2))}));
 store._basicPromoted=true;
 store.steelMode='advanced';
 _pendingBbsImportRows=mapped;
 saveProjectsLocal(); renderBbsWorkspace();
 if(ensureBbsFrameLoaded()){
  const rowsToSend=_pendingBbsImportRows; _pendingBbsImportRows=null;
  setTimeout(()=>{$('bbsStudioFrame')?.contentWindow?.postMessage({type:'CM_BBS_IMPORT_BASIC',rows:rowsToSend},typeof window.cmTargetOrigin==='function'?window.cmTargetOrigin():'*');},180);
 }
});

// Mode 3: Advanced CAD sub-tab bar
$('bbsAdvSubTabs')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-advpage]'); if(!b)return;
 $('bbsAdvSubTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 $('bbsStudioFrame')?.contentWindow?.postMessage({type:'CM_BBS_PAGE',page:b.dataset.advpage},typeof window.cmTargetOrigin==='function'?window.cmTargetOrigin():'*');
});

// Unified Sync to Estimate & Print
$('btnBbsWsSync')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const sc=getActiveBbsScope(p), store=getBbsStore(p);
 const tid=$('bbsWsTarget')?.value||store.steelTargetId||'';
 if(!tid){toast(`Select a Target ${sc.kind==='bill'?sc.label:'Estimate'} Item first`);return;}
 const mode=store.steelMode||'basic';
 const syncMode=$('bbsWsSyncMode')?.value||'dia';
 const incWaste=!!$('bbsWsWastage')?.checked;
 if(mode==='advanced'){
  if(ensureBbsFrameLoaded()){
   $('bbsStudioFrame')?.contentWindow?.postMessage({type:'CM_BBS_TRIGGER_SYNC',targetItemId:tid,syncMode,includeWastage:incWaste},typeof window.cmTargetOrigin==='function'?window.cmTargetOrigin():'*');
  } else {
   toast('Loading BBS Studio — please try Sync again once ready');
  }
  return;
 }
 const targetIt=getActiveBbsTargetItem(p);
 if(!targetIt){toast('Target item not found');return;}
 const fac=steelUnitFactor(targetIt.unit), uLbl=steelUnitLabel(targetIt.unit);
 const toolId=mode==='lumpsum'?'bbs-lumpsum':'bbs-basic';
 const liveH=typeof window.computeLiveToolHash==='function'?window.computeLiveToolHash(p,sc.key,toolId,tid):null;
 const srcHash=liveH||(typeof window.computeToolSourceHash==='function'?window.computeToolSourceHash({tool:toolId,scopeKey:sc.key,syncMode,incWaste,rows:mode==='lumpsum'?(store.steelLumpsum||[]):(store.steelBasic||[])}):'');
 const mkBbsLink=()=>typeof window.buildToolLink==='function'?window.buildToolLink({tool:toolId,scopeKey:sc.key,sourceId:tid,sourceLabel:toolId==='bbs-lumpsum'?'Steel LS':'Basic BBS',sourceHash:srcHash}):null;
 const newRows=[];
 if(mode==='lumpsum'){
  const lsRows=store.steelLumpsum||[];
  if(!lsRows.length){toast('Add at least 1 Lumpsum row first');return;}
  lsRows.forEach(r=>{
   const src=getConcQtyForLsRow(p,r), wtKg=src.qty*(+r.rateKgPerCum||0);
   const qtyOut=+((wtKg*fac).toFixed(4));
   const tl=mkBbsLink();
   if(qtyOut>0) newRows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[Steel Lumpsum] ${r.member} (${f3(src.qty)} Cum × ${r.rateKgPerCum} kg/Cum)`,no:1,l:'',b:'',h:'',direct:qtyOut});
  });
 } else {
  const bRows=store.steelBasic||[];
  if(!bRows.length){toast('Add at least 1 Basic BBS row first');return;}
  const wMult=incWaste?1.03:1, wTxt=incWaste?' +3% waste':'';
  if(syncMode==='rows'){
   bRows.forEach(r=>{
    const wt=+((+r.wtKg||0)*wMult*fac).toFixed(4);
    const tl=mkBbsLink();
    if(wt>0) newRows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] ${r.member} (${r.role}) — ${r.dia}mm Ø (${r.bars} bars × ${(+r.cutLenM||0).toFixed(2)}m${wTxt})`,no:1,l:'',b:'',h:'',direct:wt});
   });
  } else if(syncMode==='member'){
   const mMap=new Map();
   bRows.forEach(r=>{mMap.set(r.member,(mMap.get(r.member)||0)+(+r.wtKg||0));});
   mMap.forEach((kg,mem)=>{
    const wt=+((kg*wMult*fac).toFixed(4));
    const tl=mkBbsLink();
    if(wt>0) newRows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] ${mem} — Total Steel${wTxt}`,no:1,l:'',b:'',h:'',direct:wt});
   });
  } else {
   const dMap=new Map();
   bRows.forEach(r=>{
    if(!dMap.has(r.dia)) dMap.set(r.dia,{dia:r.dia,uw:r.uw,len:0,wt:0});
    const d=dMap.get(r.dia); d.len+=(+r.totLenM||0); d.wt+=(+r.wtKg||0);
   });
   [...dMap.values()].sort((a,b)=>a.dia-b.dia).forEach(d=>{
    const wt=+((d.wt*wMult*fac).toFixed(4));
    const tl=mkBbsLink();
    if(wt>0) newRows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] ${d.dia}mm Ø TMT Bars (${d.len.toFixed(2)} m @ ${d.uw.toFixed(3)} kg/m${wTxt})`,no:1,l:'',b:'',h:'',direct:wt});
   });
  }
 }
 // Per-target idempotent sync (does NOT wipe BBS rows linked to other items)
 targetIt.meas=(targetIt.meas||[]).filter(m=>!(m.bbsLinked||m.toolLink?.tool==='bbs-lumpsum'||m.toolLink?.tool==='bbs-basic'||m.toolLink?.tool==='bbs-studio')).concat(newRows);
 saveProjectsLocal(); renderAll();
 toast(`Synced ${newRows.length} steel row(s) (${uLbl}) to ${sc.label}!`);
});
$('btnBbsWsPrint')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const sc=getActiveBbsScope(p), store=getBbsStore(p), mode=store.steelMode||'basic';
 if(mode==='lumpsum'){
  const ls=store.steelLumpsum||[];
  if(!ls.length){toast('Add Lumpsum rows before printing');return;}
  let tot=0;
  const body=ls.map((r,i)=>{const s=getConcQtyForLsRow(p,r),wt=s.qty*(+r.rateKgPerCum||0);tot+=wt;return `<tr><td class="c">${i+1}</td><td><b>${esc(r.member)}</b></td><td>${esc(s.label)}</td><td class="r mono">${f3(s.qty)}</td><td class="r mono">${r.rateKgPerCum}</td><td class="r mono"><b>${f2(wt)}</b></td><td class="r mono">${(wt/1000).toFixed(3)}</td></tr>`;}).join('');
  printDocument(`Reinforcement Steel Estimate (${sc.label})`,`<table class="std"><thead><tr><th>S.No</th><th>Member / Element</th><th>Concrete Source</th><th class="r">Qty (Cum)</th><th class="r">Rate (kg/m³)</th><th class="r">Steel (kg)</th><th class="r">Steel (MT)</th></tr></thead><tbody>${body}<tr class="tot"><td colspan="5">GRAND TOTAL</td><td class="r mono">${f2(tot)} kg</td><td class="r mono">${(tot/1000).toFixed(3)} MT</td></tr></tbody></table>`,'landscape');
 } else if(mode==='basic'){
  const bRows=store.steelBasic||[];
  if(!bRows.length){toast('Add Basic BBS rows before printing');return;}
  const norm=bRows.map(r=>({mark:'',member:r.member,role:r.role,dia:+r.dia,mem:+r.mem,bpm:+r.bpm,cutLenM:+r.cutLenM,bars:+r.bars,totLenM:+r.totLenM,uw:+r.uw,wtKg:+r.wtKg}));
  printDocument(`Bar Bending Schedule — ${sc.label}`, buildFullBbsReportHtml(norm, store.steelIncludeWastage?3:0), 'landscape');
 } else {
  const studioRows=store.bbsStudio?.rows||[];
  const norm=studioRows.map(r=>{const dia=+r.dia||12,uw=+r.uw||((dia*dia)/162.2),totLenM=+r.totLen||((+r.totBars||0)*(+r.cutLen||0));return {mark:r.mark||'',member:String(r.loc||r.mark||'BBS Studio').trim(),role:r.shape||'',dia,mem:+r.mem||1,bpm:+r.bpm||1,cutLenM:+r.cutLen||0,bars:+r.totBars||0,totLenM,uw,wtKg:+r.totWt||(totLenM*uw)};});
  const html=norm.length?buildFullBbsReportHtml(norm, +store.bbsStudio?.wastagePct||0):(sc.kind==='estimate'?buildBbsAnnexureHtml(p):'');
  if(!html){toast('Add BBS Studio rows before printing');return;}
  printDocument(`IS 2502 Bar Bending Schedule — ${sc.label}`, html, 'landscape');
 }
});

function pushProjectToBbsFrame(){
 const fr=$('bbsStudioFrame'), p=curProj();
 if(!fr||!p)return;
 if(!ensureBbsFrameLoaded()||!fr.contentWindow)return;
 const sc=getActiveBbsScope(p), store=getBbsStore(p);
 const items=getBbsScopeItems(p).map(x=>({id:x.id,sr:x.sr,code:x.code,desc:x.desc.slice(0,75),unit:x.unit}));
 const curTheme=document.documentElement.dataset.theme||'light';
 const targetOrg=typeof window.cmTargetOrigin==='function'?window.cmTargetOrigin():'*';
 fr.contentWindow.postMessage({
  type:'CM_BBS_INIT',
  projectId:p.id,
  theme:curTheme,
  scopeKey:sc.key,
  scopeLabel:sc.label,
  projectMeta:p.meta||{},
  prefs:{sig1d:PREFS?.sig1d||'',sig2d:PREFS?.sig2d||'',sig3d:PREFS?.sig3d||''},
  estimateItems:items,
  bbsData:{...(store.bbsStudio||{}), targetItemId:store.steelTargetId||store.bbsStudio?.targetItemId||'', syncMode:store.steelSyncMode||store.bbsStudio?.syncMode||'dia', includeWastage:!!(store.steelIncludeWastage||store.bbsStudio?.includeWastage)}
 },targetOrg);
 try{fr.contentWindow.postMessage({type:'CM_THEME',theme:curTheme},targetOrg);}catch(_){}
}
window.addEventListener('message',e=>{
 const expectedOrigin=window.location.origin;
 if(expectedOrigin&&expectedOrigin!=='null'&&e.origin!==expectedOrigin)return;
 const msg=e.data; if(!msg||typeof msg!=='object'||!String(msg.type||'').startsWith('CM_BBS_'))return;
 const fr=$('bbsStudioFrame');
 if(!fr||!fr.contentWindow||e.source!==fr.contentWindow)return;
 const p=curProj();
 if(msg.type==='CM_BBS_READY'){
  _bbsFrameReady=true;
  pushProjectToBbsFrame();
  if(_pendingBbsImportRows&&_pendingBbsImportRows.length){
   const rowsToSend=_pendingBbsImportRows; _pendingBbsImportRows=null;
   setTimeout(()=>{fr.contentWindow?.postMessage({type:'CM_BBS_IMPORT_BASIC',rows:rowsToSend},typeof window.cmTargetOrigin==='function'?window.cmTargetOrigin():'*');},120);
  }
 } else if(msg.type==='CM_BBS_BACK'){
  $('btnBbsWsBack')?.click();
 } else if(msg.type==='CM_BBS_SAVE'&&p){
  const targetProj=msg.projectId?PROJECTS.find(x=>x.id===msg.projectId):p;
  if(!targetProj)return;
  const activeSc=getActiveBbsScope(targetProj);
  if(msg.scopeKey && msg.scopeKey!==activeSc.key && typeof window.getBbsStoreForKey==='function'){
   const valid=getBbsScopes(targetProj).some(s=>s.key===msg.scopeKey);
   if(!valid)return;
   window.getBbsStoreForKey(targetProj,msg.scopeKey).store.bbsStudio=msg.data||{};
  } else {
   getBbsStore(targetProj).bbsStudio=msg.data||{};
  }
  saveProjectsLocal();
 } else if(msg.type==='CM_BBS_SYNC'&&p){
  const targetProj=msg.projectId?PROJECTS.find(x=>x.id===msg.projectId):p;
  if(!targetProj)return;
  const sc=getActiveBbsScope(targetProj);
  if(msg.scopeKey && msg.scopeKey!==sc.key){toast('BBS sync ignored (project/scope changed)');return;}
  const store=getBbsStore(targetProj), data=msg.data||{};
  store.bbsStudio=data;
  store.steelTargetId=data.targetItemId||store.steelTargetId;
  const items=getBbsScopeItems(targetProj);
  const targetEntry=items.find(x=>x.id===data.targetItemId);
  if(!targetEntry){saveProjectsLocal();toast(`Target ${sc.label} item not found`);return;}
  const targetIt=targetEntry.ref;
  // Per-target idempotent sync (preserves BBS rows linked to other items)
  targetIt.meas=(targetIt.meas||[]).filter(m=>!(m.bbsLinked||m.toolLink?.tool==='bbs-lumpsum'||m.toolLink?.tool==='bbs-basic'||m.toolLink?.tool==='bbs-studio'));
  const fac=steelUnitFactor(targetIt.unit), uLbl=steelUnitLabel(targetIt.unit);
  const wPct=+data.wastagePct||0, wMult=data.includeWastage?(1+(wPct/100)):1;
  const liveH=typeof window.computeLiveToolHash==='function'?window.computeLiveToolHash(targetProj,sc.key,'bbs-studio',data.targetItemId||''):null;
  const srcHash=liveH||(typeof window.computeToolSourceHash==='function'?window.computeToolSourceHash({tool:'bbs-studio',scopeKey:sc.key,syncMode:data.syncMode,includeWastage:!!data.includeWastage,wastagePct:wPct,rows:data.rows||[]}):'');
  const mkAdvLink=()=>typeof window.buildToolLink==='function'?window.buildToolLink({tool:'bbs-studio',scopeKey:sc.key,sourceId:data.targetItemId||'',sourceLabel:'BBS Studio',sourceHash:srcHash}):null;
  const rows=[];
  if(data.syncMode==='rows'){
   (data.rows||[]).forEach(r=>{
    const wt=+((+r.totWt||0)*wMult*fac).toFixed(4);
    if(wt<=0)return;
    const tl=mkAdvLink();
    rows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] ${r.mark?r.mark+': ':''}${r.loc||'Bar'} — ${r.dia}mm Ø (${r.totBars} bars × ${(+r.cutLen||0).toFixed(2)}m${data.includeWastage?' +'+wPct+'% waste':''})`,no:1,l:'',b:'',h:'',direct:wt});
   });
  } else if(data.syncMode==='member'){
   const mMap=new Map();
   (data.rows||[]).forEach(r=>{const k=(r.loc||r.mark||'Member').trim()||'Member';mMap.set(k,(mMap.get(k)||0)+(+r.totWt||0));});
   mMap.forEach((kg,mem)=>{
    const wt=+((kg*wMult*fac).toFixed(4));
    const tl=mkAdvLink();
    if(wt>0) rows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] ${mem} — Total Steel${data.includeWastage?' +'+wPct+'% waste':''}`,no:1,l:'',b:'',h:'',direct:wt});
   });
  } else if(data.syncMode==='total'){
   const rawKg=data.includeWastage?(+data.grossWt||(+data.totWt||0)*wMult):(+data.totWt||0);
   const wt=+((rawKg*fac).toFixed(4));
   const tl=mkAdvLink();
   if(wt>0) rows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] Total Reinforcement Steel (${(data.rows||[]).length} marks${data.includeWastage?', incl. '+wPct+'% waste':''})`,no:1,l:'',b:'',h:'',direct:wt});
  } else {
   (data.diaSummary||[]).forEach(d=>{
    const wt=+((+d.wt||0)*wMult*fac).toFixed(4);
    if(wt<=0)return;
    const tl=mkAdvLink();
    rows.push({bbsLinked:true,...(tl?{toolLink:tl}:{}),desc:`[BBS] ${d.dia}mm Ø TMT Bars (${(+d.len||0).toFixed(2)} m @ ${(+d.uw||0).toFixed(3)} kg/m${data.includeWastage?' +'+wPct+'% waste':''})`,no:1,l:'',b:'',h:'',direct:wt});
   });
  }
  targetIt.meas=(targetIt.meas||[]).concat(rows);
  saveProjectsLocal(); renderAll();
  toast(`Synced ${rows.length} BBS row(s) (${uLbl}) to ${sc.label}!`);
 }
});
window.getBbsStoreForKey=function(p, scopeKey='estimate'){
 if(!p)return {store:{},kind:'estimate',billObj:null};
 const scopes=getBbsScopes(p);
 const sc=scopes.find(s=>s.key===scopeKey)||scopes[0];
 if(sc && sc.kind==='bill' && sc.billObj){
  sc.billObj.bbs=sc.billObj.bbs||{steelMode:'basic',steelTargetId:'',steelSyncMode:'dia',steelIncludeWastage:false,steelLumpsum:[],steelBasic:[],bbsStudio:{}};
  return {store:sc.billObj.bbs,kind:'bill',billObj:sc.billObj,label:sc.label};
 }
 return {store:p.estimate||{},kind:'estimate',billObj:null,label:'Detailed Estimate'};
};
function collectProjectBbsEntries(p, scopeKey='estimate'){
 const entries=[];
 const {store,kind,billObj}=window.getBbsStoreForKey(p,scopeKey);
 const studioRows=store?.bbsStudio?.rows||[];
 if(!(store?._basicPromoted && studioRows.length)){
  (store?.steelBasic||[]).forEach(r=>{
   entries.push({mark:'',member:r.member,role:r.role||'',dia:+r.dia||12,mem:+r.mem||1,bpm:+r.bpm||1,cutLenM:+r.cutLenM||0,bars:+r.bars||0,totLenM:+r.totLenM||0,uw:+r.uw||((+r.dia||12)**2/162.2),wtKg:+r.wtKg||0});
  });
 }
 studioRows.forEach(r=>{
  const dia=+r.dia||12, uw=+r.uw||((dia*dia)/162.2), totLenM=+r.totLen||((+r.totBars||0)*(+r.cutLen||0));
  entries.push({mark:r.mark||'',member:String(r.loc||r.mark||'BBS Studio').trim(),role:r.shape||'',dia,mem:+r.mem||1,bpm:+r.bpm||1,cutLenM:+r.cutLen||0,bars:+r.totBars||0,totLenM,uw,wtKg:+r.totWt||(totLenM*uw)});
 });
 const qRows=[];
 if(kind==='bill' && billObj){
  (billObj.items||[]).forEach(it=>(it.meas||[]).forEach(m=>{if(m.tsMeta?.tool==='bbs')qRows.push(m);}));
 } else {
  (p?.estimate?.components||[]).forEach(mc=>(mc.subs||[]).forEach(sc=>(sc.items||[]).forEach(it=>(it.meas||[]).forEach(m=>{if(m.tsMeta?.tool==='bbs')qRows.push(m);}))));
 }
 return entries.concat(normalizeQuickBbsEntries(qRows));
}
function hasBbsAnnexureData(p, scopeKey='estimate'){
 const {store}=window.getBbsStoreForKey(p,scopeKey);
 return collectProjectBbsEntries(p,scopeKey).length>0 || (store?.steelLumpsum?.length>0);
}
function buildBbsAnnexureHtml(p, scopeKey='estimate'){
 const {store,kind,billObj}=window.getBbsStoreForKey(p,scopeKey);
 const lsRows=store?.steelLumpsum||[];
 const eObj=(kind==='estimate'&&p)?calcEst(p):null;
 const scopeItems=(kind==='bill'&&billObj)
  ?(billObj.items||[]).map((bi,idx)=>({id:bi.id||('bi_'+(idx+1)),code:bi.isNs?'NS':(bi.code||''),desc:bi.desc||'',unit:bi.unit||'',qty:itemQty(bi,null)}))
  :[];
 const resolveLsConc=r=>{
  if(r.concItemId && kind==='bill'){
   const hit=scopeItems.find(x=>x.id===r.concItemId);
   if(hit) return {qty:hit.qty,label:`#${hit.code} — ${hit.desc.slice(0,36)} (${hit.unit||''})`};
  }
  return getConcQtyForLsRow(p,r);
 };
 let lsHtml='';
 if(lsRows.length){
  let lsKg=0;
  const trs=lsRows.map((r,i)=>{const s=resolveLsConc(r),wt=s.qty*(+r.rateKgPerCum||0);lsKg+=wt;return `<tr><td class="c">${i+1}</td><td><b>${esc(r.member)}</b></td><td>${esc(s.label)}</td><td class="r mono">${f3(s.qty)}</td><td class="r mono">${r.rateKgPerCum}</td><td class="r mono"><b>${f2(wt)}</b></td><td class="r mono">${(wt/1000).toFixed(3)}</td></tr>`;}).join('');
  lsHtml=`<h4 style="margin:6px 0;font-size:12.5px;color:var(--text);">Reinforcement Steel Lumpsum Summary (kg / Cum)</h4><table class="std" style="margin-bottom:14px;"><thead><tr><th style="width:36px;">S.No</th><th>Member / Element</th><th>Concrete Source</th><th class="r">Qty (Cum)</th><th class="r">Rate (kg/m³)</th><th class="r">Steel (kg)</th><th class="r">Steel (MT)</th></tr></thead><tbody>${trs}<tr class="tot"><td colspan="5">Lumpsum Sub-Total</td><td class="r mono">${f2(lsKg)} kg</td><td class="r mono">${(lsKg/1000).toFixed(3)} MT</td></tr></tbody></table>`;
 }
 const entries=collectProjectBbsEntries(p,scopeKey);
 if(!entries.length && !lsHtml) return '';
 const wastePct=store?.bbsStudio?.rows?.length?(+store.bbsStudio.wastagePct||0):(store?.steelIncludeWastage?3:0);
 return lsHtml + (entries.length?buildFullBbsReportHtml(entries, wastePct):'');
}
window.collectProjectBbsEntries=collectProjectBbsEntries;
window.hasBbsAnnexureData=hasBbsAnnexureData;
window.buildBbsAnnexureHtml=buildBbsAnnexureHtml;

// Electrical Installation (EI) Annexure Matrix (Sticky 50+ Fixtures, Fixture Manager, Searchable Comboboxes & Print Options)
let eiQlColIdx=-1, eiColSearchQ='', eiColFilterMode='all', eiPrintOrientMode='landscape';
function ensureEiState(p){
 if(!p.estimate.eiAnnexure){
  p.estimate.eiAnnexure={cols:[],matrix:[]};
 }
 return p.estimate.eiAnnexure;
}
function hasEiAnnexureData(p){
 const ei=p?.estimate?.eiAnnexure; if(!ei||!ei.cols?.length||!ei.matrix?.length) return false;
 return ei.matrix.some(loc=>(loc.rows||[]).some(rw=>ei.cols.some(c=>(+(rw.vals?.[c.id]||0))!==0)));
}
function buildEiAnnexureHtml(p, opts={}){
 const ei=ensureEiState(p);
 const omitZero=opts.omitZero!==false;
 const secAbstract=opts.secAbstract!==false;
 const secMatrix=opts.secMatrix!==false;
 const secLoc=!!opts.secLoc;
 const secItem=!!opts.secItem;
 const itemMap={}; let srMap=1;
 (p.estimate.components||[]).forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{itemMap[it.id]={...it,_sr:srMap++};})));
 const colTotals={}; ei.cols.forEach(c=>colTotals[c.id]=0);
 ei.matrix.forEach(loc=>(loc.rows||[]).forEach(rw=>ei.cols.forEach(c=>{colTotals[c.id]+=+(rw.vals[c.id]||0);})));
 const activeCols=omitZero?ei.cols.filter(c=>colTotals[c.id]!==0):ei.cols;
 const colsToUse=activeCols.length?activeCols:ei.cols;
 const parts=[];

 // 1. Abstract of Fixtures
 if(secAbstract){
  const absRows=colsToUse.map((c,i)=>{
   const lnk=c.linkItemId?itemMap[c.linkItemId]:null;
   return `<tr><td class="c">${i+1}</td><td><b>${esc(c.name)}</b></td><td>${lnk?esc(`#${lnk._sr} ${lnk.isNs?'NS':lnk.code}`):'—'}</td><td class="r mono"><b>${colTotals[c.id]}</b></td></tr>`;
  }).join('');
  const gTot=colsToUse.reduce((s,c)=>s+colTotals[c.id],0);
  parts.push(`<h4 style="margin:8px 0 6px;color:var(--primary);">Abstract of Fixtures</h4><table class="std"><thead><tr><th style="width:44px;">S.No</th><th>Fixture Name</th><th style="width:130px;">Linked Item</th><th class="r" style="width:100px;">Total Qty</th></tr></thead><tbody>${absRows}</tbody><tfoot><tr class="gt"><td colspan="3">Grand Total Fixtures</td><td class="r mono">${gTot}</td></tr></tfoot></table>`);
 }

 // 2. Location x Fixture Matrix Schedule
 if(secMatrix){
  const rows=[]; let rNo=1;
  ei.matrix.forEach((loc,li)=>{
   const locTot=loc.rows.reduce((s,rw)=>s+colsToUse.reduce((rs,c)=>rs+(+(rw.vals[c.id]||0)),0),0);
   if(omitZero && locTot===0) return;
   rows.push(`<tr class="tot"><td class="c">L${li+1}</td><td colspan="${colsToUse.length+2}"><b>${esc(loc.name)}</b></td></tr>`);
   loc.rows.forEach(rw=>{
    let rt=0;
    const cs=colsToUse.map(c=>{const v=+(rw.vals[c.id]||0);rt+=v;return `<td class="r mono">${v||0}</td>`;}).join('');
    if(omitZero && rt===0) return;
    rows.push(`<tr><td class="c">${rNo++}</td><td>${esc(rw.desc)}</td>${cs}<td class="r mono"><b>${rt}</b></td></tr>`);
   });
  });
  const grand=colsToUse.reduce((s,c)=>s+colTotals[c.id],0);
  const hdrs=colsToUse.map(c=>{
   const lnk=c.linkItemId?itemMap[c.linkItemId]:null;
   const sub=lnk?`<div style="font-size:8.5px;font-weight:500;color:var(--primary);">${esc(lnk.isNs?'NS':lnk.code)}</div>`:'';
   return `<th class="r">${esc(c.name)}${sub}</th>`;
  }).join('');
  parts.push(`<h4 style="margin:12px 0 6px;color:var(--primary);">Location-Wise Fixture Matrix</h4><table class="std"><thead><tr><th style="width:42px;">S.No</th><th>Location / Room</th>${hdrs}<th class="r" style="width:66px;">Total</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="'+(colsToUse.length+3)+'" class="c">No non-zero entries</td></tr>'}</tbody><tfoot><tr class="gt"><td colspan="2">Grand Total</td>${colsToUse.map(c=>`<td class="r mono">${colTotals[c.id]}</td>`).join('')}<td class="r mono">${grand}</td></tr></tfoot></table>`);
 }

 // 3. Location-Wise Abstract
 if(secLoc){
  const lRows=ei.matrix.map((loc,li)=>{
   const lt=loc.rows.reduce((s,rw)=>s+colsToUse.reduce((rs,c)=>rs+(+(rw.vals[c.id]||0)),0),0);
   if(omitZero && lt===0) return '';
   const breakdown=colsToUse.map(c=>{
    const ct=loc.rows.reduce((s,rw)=>s+(+(rw.vals[c.id]||0)),0);
    return ct?`${c.name}: ${ct}`:'';
   }).filter(Boolean).join(', ');
   return `<tr><td class="c">${li+1}</td><td><b>${esc(loc.name)}</b></td><td>${esc(breakdown||'—')}</td><td class="r mono"><b>${lt}</b></td></tr>`;
  }).filter(Boolean).join('');
  parts.push(`<h4 style="margin:12px 0 6px;color:var(--primary);">Location-Wise Abstract</h4><table class="std"><thead><tr><th style="width:42px;">S.No</th><th style="width:180px;">Location / Floor</th><th>Fixtures Breakdown</th><th class="r" style="width:90px;">Total Nos.</th></tr></thead><tbody>${lRows||'<tr><td colspan="4" class="c">No data</td></tr>'}</tbody></table>`);
 }

 // 4. Item-Wise Abstract
 if(secItem){
  const byItem={};
  colsToUse.forEach(c=>{
   const k=c.linkItemId||'__unlinked__';
   if(!byItem[k]) byItem[k]={lnk:c.linkItemId?itemMap[c.linkItemId]:null,cols:[],tot:0};
   byItem[k].cols.push(`${c.name} (${colTotals[c.id]})`);
   byItem[k].tot+=colTotals[c.id];
  });
  const iRows=Object.values(byItem).map((g,idx)=>`<tr><td class="c">${idx+1}</td><td><b>${g.lnk?esc(`#${g.lnk._sr} ${g.lnk.isNs?'NS':g.lnk.code}`):'Unlinked Fixtures'}</b></td><td>${esc(g.cols.join(', '))}</td><td class="r mono"><b>${g.tot}</b></td></tr>`).join('');
  parts.push(`<h4 style="margin:12px 0 6px;color:var(--primary);">Item-Wise Abstract</h4><table class="std"><thead><tr><th style="width:42px;">S.No</th><th style="width:140px;">Estimate Item</th><th>Included Fixtures</th><th class="r" style="width:90px;">Total Qty</th></tr></thead><tbody>${iRows}</tbody></table>`);
 }
 return parts.join('');
}
window.hasEiAnnexureData=hasEiAnnexureData;
window.buildEiAnnexureHtml=buildEiAnnexureHtml;

// Searchable Combobox (with New Entry Allowed) for EI Quick-Link Main/Sub Components
function bindEiSearchCombo(inpId, menuId, getOptionsFn){
 const inp=$(inpId), menu=$(menuId); if(!inp||!menu)return;
 const render=()=>{
  const q=(inp.value||'').trim(), ql=q.toLowerCase();
  const opts=[...new Set(getOptionsFn().filter(Boolean))];
  const hits=opts.filter(o=>!ql||o.toLowerCase().includes(ql));
  const exact=opts.some(o=>o.toLowerCase()===ql);
  const html=hits.map(o=>`<div class="ei-cb-opt" data-cbval="${esc(o)}">${esc(o)}</div>`);
  if(q && !exact) html.push(`<div class="ei-cb-opt ei-cb-new" data-cbval="${esc(q)}">+ Create new "${esc(q)}"</div>`);
  menu.innerHTML=html.join('')||'<div class="mu" style="padding:6px 8px;">Type a new name...</div>';
  menu.classList.add('open');
  menu.querySelectorAll('.ei-cb-opt').forEach(el=>el.onmousedown=ev=>{
   ev.preventDefault(); inp.value=el.dataset.cbval; menu.classList.remove('open');
   if(inpId==='eiQlMainComp'){const sInp=$('eiQlSubComp');if(sInp)sInp.focus();}
  });
 };
 inp.onfocus=render; inp.oninput=render;
 inp.onblur=()=>setTimeout(()=>menu.classList.remove('open'),140);
}
bindEiSearchCombo('eiQlMainComp','eiQlMainMenu',()=>(curProj()?.estimate?.components||[]).map(mc=>mc.name));
bindEiSearchCombo('eiQlSubComp','eiQlSubMenu',()=>{
 const comps=curProj()?.estimate?.components||[];
 const curMc=($('eiQlMainComp')?.value||'').trim().toLowerCase();
 const matchMc=comps.find(mc=>mc.name.toLowerCase()===curMc);
 if(matchMc) return matchMc.subs.map(sc=>sc.name);
 const all=[]; comps.forEach(mc=>mc.subs.forEach(sc=>all.push(sc.name)));
 return all;
});

let _eiQlSearchTimer=null;
function setEiQlPreview(item){
 const prev=$('eiQlRatePreview'); if(!prev) return;
 if(!item){
  prev.textContent='Type an HSR code, keyword (e.g. "wiring", "23.5"), or "NS" to search the HSR & NS Library.';
  return;
 }
 const rNum=item.isNs?(+item.rate||0):(typeof getHsrRate==='function'?getHsrRate(item):(+String(item.through_rate||item.rate||0).replace(/,/g,'')||0));
 const fac=item.isNs?1:(+(item.factor_instr??1)||1);
 const finalR=Math.round(rNum*fac);
 prev.innerHTML=`<span style="color:var(--primary);font-weight:700;">${esc(item.isNs?'NS':'HSR '+item.item_no)}</span> (${esc(item.source||'HSR')}) &bull; <b>₹${f2(finalR)}</b>/${esc(item.unit||'Each')}${fac!==1?` (Base ₹${f2(rNum)} × ${fac})`:''} — ${esc(String(item.description||'').slice(0,95))}`;
}
function sortEiHsrHits(list, q){
 const ql=(q||'').trim().toLowerCase();
 return [...list].sort((a,b)=>{
  const ca=String(a.item_no||'').toLowerCase(), cb=String(b.item_no||'').toLowerCase();
  const sa=ca===ql?3:(ca.startsWith(ql)?2:(ca.includes(ql)?1:0));
  const sb=cb===ql?3:(cb.startsWith(ql)?2:(cb.includes(ql)?1:0));
  if(sa!==sb) return sb-sa;
  return ca.localeCompare(cb,undefined,{numeric:true});
 });
}
async function renderEiQlCodeSuggest(forceOpen=false){
 const inp=$('eiQlCode'), menu=$('eiQlCodeMenu'); if(!inp||!menu) return;
 const q=(inp.value||'').trim(), ql=q.toLowerCase();
 if(!q && !forceOpen){menu.classList.remove('open');return;}
 const nsAll=typeof getAllNsItems==='function'?getAllNsItems():[];
 const nsHits=nsAll.filter(x=>!ql||ql==='ns'||`${x.item_no||''} ${x.description||''} ${x.category||''}`.toLowerCase().includes(ql)).slice(0,8);
 let hsrHits=[];
 if(q && sbClient && !/^ns\b/i.test(q)){
  try{
   const chaps=/^(23|24|25|38)\b/.test(q)?[q.slice(0,2)]:['23','24','25','38'];
   let res=await sbClient.rpc('search_hsr_public_v2',{p_query:q,p_chapters:chaps,p_sources:null,p_page:1});
   if((!res?.data||!res.data.length)&&!/^(23|24|25|38)\b/.test(q)){
    res=await sbClient.rpc('search_hsr_public_v2',{p_query:q,p_chapters:null,p_sources:null,p_page:1});
   }
   hsrHits=sortEiHsrHits(Array.isArray(res?.data)?res.data:[],q).slice(0,12);
  }catch(_){}
 }
 const items=[];
 hsrHits.forEach((h,i)=>{
  const rt=typeof getHsrRate==='function'?getHsrRate(h):(+String(h.through_rate||h.rate||0).replace(/,/g,'')||0);
  items.push(`<div class="ei-cb-opt" data-pick-kind="hsr" data-pick-idx="${i}"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;"><span><b>HSR ${esc(h.item_no)}</b> <span class="pill pill-gray" style="font-size:10px;padding:1px 5px;">${esc(h.source||'HSR')}</span></span><span class="mono" style="font-weight:700;color:var(--primary);">₹${f2(rt)}/${esc(h.unit||'Each')}</span></div><div class="mu" style="font-size:11px;white-space:normal;line-height:1.3;margin-top:2px;">${esc(String(h.description||'').slice(0,115))}</div></div>`);
 });
 nsHits.forEach((n,i)=>{
  items.push(`<div class="ei-cb-opt" data-pick-kind="ns" data-pick-idx="${i}"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;"><span><b>${esc(n.item_no)}</b> <span class="pill pill-blue" style="font-size:10px;padding:1px 5px;">NS</span></span><span class="mono" style="font-weight:700;color:var(--primary);">₹${f2(+n.rate||0)}/${esc(n.unit||'Each')}</span></div><div class="mu" style="font-size:11px;white-space:normal;line-height:1.3;margin-top:2px;">${esc(String(n.description||'').slice(0,115))}</div></div>`);
 });
 items.push(`<div class="ei-cb-opt ei-cb-new" data-pick-kind="create_ns">+ Create New NS Item in NS Library (DAR / Direct Rate)...</div>`);
 menu.innerHTML=items.join('');
 menu.classList.add('open');
 menu.querySelectorAll('.ei-cb-opt').forEach(el=>el.onmousedown=ev=>{
  ev.preventDefault();
  const kind=el.dataset.pickKind;
  if(kind==='create_ns'){
   menu.classList.remove('open');
   if(typeof openNsCreateModal==='function'){
    const colName=curProj()?.estimate?.eiAnnexure?.cols?.[eiQlColIdx]?.name||'';
    openNsCreateModal(null,null,{description:colName?`Supplying and fixing ${colName}`:'',category:'Electrical',unit:'Each'},createdNs=>{
     if(!createdNs) return;
     inp.value=createdNs.item_no||'NS';
     inp._pickedItem={...createdNs,isNs:true};
     setEiQlPreview(inp._pickedItem);
     $('eiQlNsExtra').style.display='none';
    });
   }
   return;
  }
  const picked=kind==='hsr'?hsrHits[+el.dataset.pickIdx]:{...nsHits[+el.dataset.pickIdx],isNs:true};
  if(!picked) return;
  inp.value=picked.item_no;
  inp._pickedItem=picked;
  $('eiQlNsExtra').style.display='none';
  setEiQlPreview(picked);
  menu.classList.remove('open');
 });
}
function openEiQuickLink(ci){
 const p=curProj(), ei=ensureEiState(p);
 eiQlColIdx=ci;
 const col=ei.cols[ci]; if(!col)return;
 $('eiQlColName').textContent=`"${col.name}"`;
 $('eiQlCode').value='';
 $('eiQlCode')._pickedItem=null;
 setEiQlPreview(null);
 $('eiQlNsDesc').value=`Supplying and fixing ${col.name}`;
 $('eiQlNsUnit').value='Each'; $('eiQlNsRate').value='0';
 $('eiQlNsExtra').style.display='none';
 const comps=p.estimate.components||[];
 const eiMc=comps.find(mc=>/elect|e\.i\./i.test(mc.name));
 $('eiQlMainComp').value=eiMc?eiMc.name:(comps[0]?.name||'Electrical Installation Works');
 $('eiQlSubComp').value=eiMc?.subs?.[0]?.name||'Internal Wiring & Fixtures';
 $('eiQuickLinkPanel').style.display='block';
 setTimeout(()=>{$('eiQlCode').focus();renderEiQlCodeSuggest(true);},30);
}
$('eiQlCode')?.addEventListener('input',e=>{
 const inp=e.target, v=(inp.value||'').trim().toUpperCase();
 inp._pickedItem=null;
 setEiQlPreview(null);
 $('eiQlNsExtra').style.display=(v==='NS'||v.startsWith('NS-'))?'grid':'none';
 clearTimeout(_eiQlSearchTimer);
 _eiQlSearchTimer=setTimeout(()=>renderEiQlCodeSuggest(false),220);
});
$('eiQlCode')?.addEventListener('focus',()=>{if(!$('eiQlCodeMenu')?.classList.contains('open')) renderEiQlCodeSuggest(true);});
$('eiQlCode')?.addEventListener('blur',()=>setTimeout(()=>$('eiQlCodeMenu')?.classList.remove('open'),180));
$('btnEiQlCreate')?.addEventListener('click',async()=>{
 const p=curProj(), ei=ensureEiState(p);
 const col=ei.cols[eiQlColIdx]; if(!col)return;
 const rawCode=$('eiQlCode').value.trim();
 const picked=$('eiQlCode')._pickedItem;
 const mcName=$('eiQlMainComp').value.trim()||'Electrical Installation Works';
 const scName=$('eiQlSubComp').value.trim()||'Internal Wiring & Fixtures';
 if(!rawCode && !picked){toast('Search & select an HSR/NS item, or type "NS"');$('eiQlCode').focus();return;}
 let newItem=null;
 if(picked && !picked.isNs){
  const rates=typeof extractHsrRates==='function'?extractHsrRates(picked):{Rate:+(String(picked.through_rate||picked.rate||0).replace(/,/g,''))||0};
  const tmp={code:picked.item_no,rates,isNs:false};
  const rtType=typeof pickDefaultRateType==='function'?pickDefaultRateType(tmp):(Object.keys(rates)[0]||'Through Rate');
  const br=rates[rtType]??(typeof getHsrRate==='function'?getHsrRate(picked):0);
  const fac=+(picked.factor_instr??1)||1, prm=+(picked.premium_pct??0)||0;
  const fr=Math.round(br*fac*(1+prm/100));
  newItem={id:'it_'+Date.now()+'_'+Math.random(),code:picked.item_no,source:picked.source||'HSR 2021',isNs:false,desc:picked.description||'',unit:picked.unit||'Each',rates,rateType:rtType,baseRate:br,factor:fac,premPct:prm,rate:fr,unitSys:PREFS.deUnit||'metric',meas:[]};
 } else if(picked && picked.isNs){
  const rt=+picked.rate||0;
  newItem={id:'it_'+Date.now()+'_'+Math.random(),code:picked.item_no,source:picked.source||'NS Library',isNs:true,desc:picked.description||col.name,unit:picked.unit||'Each',rates:{'NS Rate':rt},rateType:'NS Rate',baseRate:rt,factor:1,premPct:0,rate:rt,date:picked.date||new Date().toISOString().slice(0,10),unitSys:PREFS.deUnit||'metric',meas:[]};
 } else if(/^NS\b/i.test(rawCode)){
  const desc=$('eiQlNsDesc').value.trim()||col.name, unit=$('eiQlNsUnit').value.trim()||'Each', rate=+$('eiQlNsRate').value||0;
  const nsCode=rawCode.toUpperCase()==='NS'?getNextNsCode():rawCode.toUpperCase();
  newItem={id:'it_'+Date.now()+'_'+Math.random(),code:nsCode,source:'NS Rate',isNs:true,desc,unit,rates:{'NS Rate':rate},rateType:'NS Rate',baseRate:rate,factor:1,premPct:0,rate,date:new Date().toISOString().slice(0,10),unitSys:PREFS.deUnit||'metric',meas:[]};
  saveLocalNsLib({item_no:nsCode,category:'Electrical',description:desc,unit,rate,date:newItem.date,source:'EI Annexure',isNs:true});
 } else {
  const hit=await quickLookupItem(rawCode);
  if(!hit||hit==='OPEN_NS_PICKER'){toast(`Item "${rawCode}" not found — pick from search list or type "NS"`);return;}
  newItem=hit;
 }
 let mc=p.estimate.components.find(x=>x.name.toLowerCase()===mcName.toLowerCase());
 if(!mc){mc={id:'mc_'+Date.now(),name:mcName,subs:[]};p.estimate.components.push(mc);}
 let sc=mc.subs.find(x=>x.name.toLowerCase()===scName.toLowerCase());
 if(!sc){sc={id:'sc_'+Date.now(),name:scName,items:[]};mc.subs.push(sc);}
 sc.items.push(newItem);
 col.linkItemId=newItem.id;
 $('eiQuickLinkPanel').style.display='none';
 renderAll(); renderEiMatrix();
 toast(`Created ${newItem.code} in "${mc.name} › ${sc.name}" and linked to "${col.name}"!`);
});

function renderEiFixManager(){
 const p=curProj(); if(!p)return;
 const ei=ensureEiState(p);
 const itemOpts=[]; let sr=1;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{itemOpts.push({id:it.id,label:`#${sr++} ${it.isNs?'NS':it.code}`});})));
 $('eiFixManagerList').innerHTML=ei.cols.map((c,ci)=>`<div style="display:grid;gap:5px;background:var(--surface);border:1px solid ${c.linkItemId?'var(--primary-border)':'var(--border)'};border-radius:8px;padding:6px 8px;">
  <div style="display:flex;align-items:center;gap:4px;">
   <span class="mu mono" style="font-size:10.5px;min-width:20px;">${ci+1}.</span>
   <input value="${esc(c.name)}" onchange="curProj().estimate.eiAnnexure.cols[${ci}].name=this.value;renderEiMatrix();" style="flex:1;padding:2px 5px;font-size:11.5px;font-weight:600;border-color:transparent;background:transparent;">
   <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;" onclick="if(${ci}>0){const a=curProj().estimate.eiAnnexure.cols;[a[${ci}],a[${ci}-1]]=[a[${ci}-1],a[${ci}]];renderEiMatrix();renderEiFixManager();}" title="Move left">←</button>
   <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;" onclick="const a=curProj().estimate.eiAnnexure.cols;if(${ci}<a.length-1){[a[${ci}],a[${ci}+1]]=[a[${ci}+1],a[${ci}]];renderEiMatrix();renderEiFixManager();}" title="Move right">→</button>
   <button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;" onclick="curProj().estimate.eiAnnexure.cols.splice(${ci},1);renderEiMatrix();renderEiFixManager();">×</button>
  </div>
  <select data-native="1" onchange="if(this.value==='__NEW__'){this.value=curProj().estimate.eiAnnexure.cols[${ci}].linkItemId||'';openEiQuickLink(${ci});}else{curProj().estimate.eiAnnexure.cols[${ci}].linkItemId=this.value;renderEiMatrix();renderEiFixManager();}" style="font-size:11px;padding:3px 6px;border-radius:6px;background:${c.linkItemId?'var(--primary-soft)':'var(--surface-2)'};border-color:${c.linkItemId?'var(--primary-border)':'var(--border)'};">
   <option value="">-- Link Estimate Item --</option>
   <option value="__NEW__">+ Create &amp; Link New...</option>
   ${itemOpts.map(o=>`<option value="${o.id}" ${o.id===c.linkItemId?'selected':''}>${esc(o.label)}</option>`).join('')}
  </select>
 </div>`).join('');
}
$('eiLoadPresetBtn')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const ei=ensureEiState(p);
 const presets=['Light / Fan Point','6A Socket Point','16A Power Plug','20A Split AC Point','2x2 LED Panel','LED Batten 20W','BLDC Ceiling Fan','Exhaust Fan','GI Pipe Earthing'];
 let addedCols=0;
 presets.forEach(nm=>{
  if(!ei.cols.some(c=>c.name.trim().toLowerCase()===nm.toLowerCase())){
   ei.cols.push({id:'ec_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),name:nm,linkItemId:''});
   addedCols++;
  }
 });
 if(!ei.matrix.length){
  ei.matrix.push({id:'el_'+Date.now(),name:'Ground Floor',rows:[{id:'er_'+Date.now(),desc:'Room 1',vals:{}}]});
 }
 eiColSearchQ=''; if($('eiColSearch'))$('eiColSearch').value='';
 eiColFilterMode='all';
 $('eiColFilterToggle')?.querySelectorAll('button').forEach((x,idx)=>x.classList.toggle('on',idx===0));
 renderEiMatrix();
 toast(addedCols?`Loaded ${addedCols} Haryana E.I. fixture column(s)!`:'Standard Haryana E.I. columns already present');
});
$('eiManageFixturesBtn')?.addEventListener('click',()=>{
 const pan=$('eiFixManagerPanel');
 const show=pan.style.display==='none';
 pan.style.display=show?'block':'none';
 if(show) renderEiFixManager();
});
$('btnEiBulkFixAdd')?.addEventListener('click',()=>{
 const raw=($('eiBulkFixInp')?.value||'').trim(); if(!raw)return;
 const ei=ensureEiState(curProj());
 raw.split(',').map(s=>s.trim()).filter(Boolean).forEach(nm=>ei.cols.push({id:'ec_'+Date.now()+'_'+Math.random(),name:nm,linkItemId:''}));
 $('eiBulkFixInp').value=''; renderEiMatrix(); renderEiFixManager();
});
$('eiColSearch')?.addEventListener('input',e=>{eiColSearchQ=e.target.value;renderEiMatrix();});
$('eiColFilterToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-eif]'); if(!b)return;
 eiColFilterMode=b.dataset.eif;
 $('eiColFilterToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 renderEiMatrix();
});

function renderEiMatrix(focusSel=''){
 const p=curProj(); if(!p)return;
 const ei=ensureEiState(p);
 if($('eiFixCount')) $('eiFixCount').textContent=ei.cols.length;
 const itemOpts=[]; let sr=1;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{
  itemOpts.push({id:it.id,label:`#${sr++} ${it.isNs?'NS':it.code}`});
 })));
 const colTotals={}; ei.cols.forEach(c=>colTotals[c.id]=0);
 ei.matrix.forEach(loc=>loc.rows.forEach(rw=>ei.cols.forEach(c=>{colTotals[c.id]+=+(rw.vals[c.id]||0);})));
 const q=(eiColSearchQ||'').trim().toLowerCase();
 const visCols=ei.cols.map((c,ci)=>({c,ci})).filter(({c})=>{
  if(q && !c.name.toLowerCase().includes(q)) return false;
  if(eiColFilterMode==='linked' && !c.linkItemId) return false;
  if(eiColFilterMode==='nonzero' && !colTotals[c.id]) return false;
  return true;
 });
 const hdrCols=visCols.map(({c,ci})=>`<th style="min-width:132px;"><div style="display:flex;align-items:center;gap:4px;"><input data-eicol="${ci}" value="${esc(c.name)}" placeholder="Fixture name" style="font-weight:700;font-size:11.5px;padding:3px 6px;"><button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;" onclick="const ei=curProj().estimate.eiAnnexure;ei.cols.splice(${ci},1);renderEiMatrix();" title="Remove column">×</button></div></th>`).join('');
 const linkCols=visCols.map(({c,ci})=>`<th><select data-eicollink="${ci}" data-native="1" style="font-size:11px;padding:3px 5px;border-radius:6px;background:${c.linkItemId?'var(--primary-soft)':'var(--surface)'};border-color:${c.linkItemId?'var(--primary-border)':'var(--border)'};"><option value="">-- Link Item --</option><option value="__NEW__">+ Create &amp; Link New...</option>${itemOpts.map(o=>`<option value="${o.id}" ${o.id===c.linkItemId?'selected':''}>${esc(o.label)}</option>`).join('')}</select></th>`).join('');
 const bodyRows=[]; let rNo=1;
 ei.matrix.forEach((loc,li)=>{
  bodyRows.push(`<tr class="tot"><td class="c ei-st1">L${li+1}</td><td class="ei-st2"><input data-eiloc="${li}" value="${esc(loc.name)}" placeholder="Floor / Location name" style="font-weight:700;padding:3px 6px;background:var(--surface);"></td><td colspan="${visCols.length+1}" style="background:var(--surface-2);text-align:right;"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 7px;" onclick="curProj().estimate.eiAnnexure.matrix.splice(${li},1);renderEiMatrix();" title="Delete Location">× Delete Location</button></td></tr>`);
  loc.rows.forEach((rw,ri)=>{
   let rowTot=0;
   ei.cols.forEach(c=>{rowTot+=+(rw.vals[c.id]||0);});
   const cells=visCols.map(({c},vci)=>{const v=+(rw.vals[c.id]||0);return `<td><input type="number" step="1" data-eival="${li},${ri},${c.id}" data-eipos="${li},${ri},${vci}" value="${v||''}" placeholder="0" style="text-align:right;font-family:'Roboto Mono',monospace;padding:4px 6px;"></td>`;}).join('');
   bodyRows.push(`<tr><td class="c mu ei-st1">${rNo++}</td><td class="ei-st2"><input data-eirowdesc="${li},${ri}" value="${esc(rw.desc)}" placeholder="Room / Sub-location" style="padding:4px 6px;"></td>${cells}<td class="r mono" style="white-space:nowrap;"><b data-eirowtot="${li},${ri}">${rowTot}</b> <button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;margin-left:4px;" onclick="curProj().estimate.eiAnnexure.matrix[${li}].rows.splice(${ri},1);renderEiMatrix();" title="Remove row">×</button></td></tr>`);
  });
  bodyRows.push(`<tr style="background:var(--surface);"><td class="c mu ei-st1">+</td><td class="ei-st2"><input data-eiaddroom="${li}" placeholder="+ Add room in ${esc(loc.name)} (Enter)..." style="padding:4px 7px;font-size:11.5px;border-style:dashed;background:transparent;"></td><td colspan="${visCols.length+1}"></td></tr>`);
 });
 bodyRows.push(`<tr style="background:var(--surface-2);"><td class="c mu ei-st1">L+</td><td class="ei-st2"><input data-eiaddloc="1" placeholder="+ New Floor / Location (Enter)..." style="padding:5px 7px;font-size:11.5px;font-weight:600;border-style:dashed;background:var(--surface);"></td><td colspan="${visCols.length+1}"></td></tr>`);
 const grandTot=Object.values(colTotals).reduce((a,b)=>a+b,0);
 $('eiMatrixWrap').innerHTML=`<table class="std est-tbl ei-tbl"><thead><tr><th rowspan="2" class="ei-st1">S.No</th><th rowspan="2" class="ei-st2">Location / Room</th>${hdrCols}<th rowspan="2" class="r" style="width:76px;">Row Tot</th></tr><tr>${linkCols}</tr></thead><tbody>${bodyRows.join('')}</tbody><tfoot><tr class="gt"><td class="ei-st1"></td><td class="ei-st2">Grand Total (${ei.cols.length} fixtures)</td>${visCols.map(({c})=>`<td class="r mono" data-eicoltot="${esc(c.id)}">${colTotals[c.id]}</td>`).join('')}<td class="r mono" id="eiGrandTotCell">${grandTot}</td></tr></tfoot></table>`;
 if(focusSel){const el=$('eiMatrixWrap').querySelector(focusSel);if(el){el.focus();if(el.select)el.select();}}
}
function updateEiTotalsInPlace(){
 const p=curProj(); if(!p) return;
 const ei=ensureEiState(p);
 const colTotals={}; ei.cols.forEach(c=>colTotals[c.id]=0);
 let grandTot=0;
 ei.matrix.forEach((loc,li)=>loc.rows.forEach((rw,ri)=>{
  let rowTot=0;
  ei.cols.forEach(c=>{const v=+(rw.vals[c.id]||0);rowTot+=v;colTotals[c.id]+=v;});
  grandTot+=rowTot;
  const rtEl=$('eiMatrixWrap')?.querySelector(`[data-eirowtot="${li},${ri}"]`);
  if(rtEl) rtEl.textContent=rowTot;
 }));
 ei.cols.forEach(c=>{
  const ctEl=$('eiMatrixWrap')?.querySelector(`[data-eicoltot="${CSS.escape(c.id)}"]`);
  if(ctEl) ctEl.textContent=colTotals[c.id];
 });
 if($('eiGrandTotCell')) $('eiGrandTotCell').textContent=grandTot;
}
$('btnToolEi').onclick=()=>{$('eiQuickLinkPanel').style.display='none';$('eiFixManagerPanel').style.display='none';renderEiMatrix();$('eiModal').classList.add('open');};
$('eiAddLoc').onclick=()=>{const ei=ensureEiState(curProj());const li=ei.matrix.length;ei.matrix.push({id:'el_'+Date.now(),name:`Floor / Zone ${li+1}`,rows:[{id:'er_'+Date.now(),desc:'Room 1',vals:{}}]});renderEiMatrix(`[data-eiloc="${li}"]`);};
$('eiAddCol').onclick=()=>{const ei=ensureEiState(curProj());const ci=ei.cols.length;ei.cols.push({id:'ec_'+Date.now(),name:`Fixture ${ci+1}`,linkItemId:''});eiColSearchQ='';if($('eiColSearch'))$('eiColSearch').value='';eiColFilterMode='all';renderEiMatrix(`[data-eicol="${ci}"]`);};
$('eiMatrixWrap').oninput=e=>{
 const t=e.target, ei=ensureEiState(curProj());
 if(t.dataset.eicol!==undefined) ei.cols[+t.dataset.eicol].name=t.value;
 else if(t.dataset.eiloc!==undefined) ei.matrix[+t.dataset.eiloc].name=t.value;
 else if(t.dataset.eirowdesc!==undefined){const[li,ri]=t.dataset.eirowdesc.split(',').map(Number);ei.matrix[li].rows[ri].desc=t.value;}
 else if(t.dataset.eival!==undefined){const[li,ri,cid]=t.dataset.eival.split(',');ei.matrix[+li].rows[+ri].vals[cid]=t.value===''?'':+t.value;updateEiTotalsInPlace();}
};
$('eiMatrixWrap').onchange=e=>{
 const t=e.target, ei=ensureEiState(curProj());
 if(t.dataset.eicollink!==undefined){
  const ci=+t.dataset.eicollink;
  if(t.value==='__NEW__'){t.value=ei.cols[ci].linkItemId||'';openEiQuickLink(ci);return;}
  ei.cols[ci].linkItemId=t.value;
  renderEiMatrix();
 } else if(t.dataset.eival!==undefined){
  updateEiTotalsInPlace();
  if(eiColFilterMode==='nonzero') renderEiMatrix();
 }
};
$('eiMatrixWrap').addEventListener('keydown',e=>{
 if(e.key!=='Enter')return;
 const t=e.target, ei=ensureEiState(curProj());
 if(t.dataset.eiaddroom!==undefined){
  e.preventDefault(); const li=+t.dataset.eiaddroom, nm=t.value.trim(); if(!nm)return;
  const ri=ei.matrix[li].rows.length;
  ei.matrix[li].rows.push({id:'er_'+Date.now(),desc:nm,vals:{}});
  renderEiMatrix(`[data-eipos="${li},${ri},0"]`);
 } else if(t.dataset.eiaddloc!==undefined){
  e.preventDefault(); const nm=t.value.trim(); if(!nm)return;
  const li=ei.matrix.length;
  ei.matrix.push({id:'el_'+Date.now(),name:nm,rows:[{id:'er_'+Date.now(),desc:'Room 1',vals:{}}]});
  renderEiMatrix(`[data-eirowdesc="${li},0"]`);
 } else if(t.dataset.eipos!==undefined){
  e.preventDefault();
  const [li,ri,ci]=t.dataset.eipos.split(',').map(Number);
  const nextSameLoc=$('eiMatrixWrap').querySelector(`[data-eipos="${li},${ri+1},${ci}"]`);
  if(nextSameLoc){nextSameLoc.focus();nextSameLoc.select();}
  else{const addInp=$('eiMatrixWrap').querySelector(`[data-eiaddroom="${li}"]`);if(addInp)addInp.focus();}
 }
});
$('eiSyncBtn').onclick=()=>{
 const p=curProj(), ei=ensureEiState(p); let synced=0;
 const isEiRow=m=>!!(m&&(m.eiSync||m.eiLinked||m.toolLink?.tool==='ei-matrix'));
 // First clear stale EI rows across ALL Estimate items so relinked/unlinked/deleted columns leave zero orphans
 (p.estimate.components||[]).forEach(mc=>(mc.subs||[]).forEach(sc=>(sc.items||[]).forEach(it=>{
  it.meas=(it.meas||[]).filter(m=>!isEiRow(m));
 })));
 ei.cols.forEach(c=>{
  if(!c.linkItemId)return;
  let target=null;
  p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{if(it.id===c.linkItemId)target=it;})));
  if(!target)return;
  const rows=[];
  const liveH=typeof window.computeLiveToolHash==='function'?window.computeLiveToolHash(p,'estimate','ei-matrix',c.id):null;
  const srcHash=liveH||(typeof window.computeToolSourceHash==='function'?window.computeToolSourceHash({tool:'ei-matrix',colId:c.id,name:c.name,vals:ei.matrix.map(loc=>(loc.rows||[]).map(rw=>+(rw.vals?.[c.id]||0)))}):'');
  ei.matrix.forEach(loc=>loc.rows.forEach(rw=>{
   const v=+(rw.vals[c.id]||0);
   if(v!==0){
    const tl=typeof window.buildToolLink==='function'?window.buildToolLink({tool:'ei-matrix',scopeKey:'estimate',sourceId:c.id,sourceLabel:c.name||'EI Matrix',sourceHash:srcHash}):null;
    rows.push({desc:`${loc.name} — ${rw.desc} (${c.name})`,no:v,l:'',b:'',h:'',direct:1,eiSync:true,...(tl?{toolLink:tl}:{})});
   }
  }));
  target.meas=(target.meas||[]).concat(rows);
  synced++;
 });
 if(!synced){saveProjectsLocal();renderAll();toast('Cleared stale EI rows — link at least one fixture column to sync');return;}
 $('eiModal').classList.remove('open'); saveProjectsLocal(); renderAll(); toast(`Synced ${synced} EI fixture column(s) to Detailed Estimate!`);
};
$('eiPrintBtn').onclick=()=>{$('eiPrintModal').classList.add('open');};
$('eiPrintOrient')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-orient]'); if(!b)return;
 eiPrintOrientMode=b.dataset.orient;
 $('eiPrintOrient').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
});
$('btnEiPrintRun')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const opts={
  omitZero:$('eiPrtOmitZero').checked,
  secAbstract:$('eiPrtSecAbstract').checked,
  secMatrix:$('eiPrtSecMatrix').checked,
  secLoc:$('eiPrtSecLoc').checked,
  secItem:$('eiPrtSecItem').checked
 };
 if(!opts.secAbstract&&!opts.secMatrix&&!opts.secLoc&&!opts.secItem){toast('Select at least one section to print');return;}
 $('eiPrintModal').classList.remove('open');
 printDocument('Electrical Installation (EI) Annexure', buildEiAnnexureHtml(p, opts), eiPrintOrientMode);
});
