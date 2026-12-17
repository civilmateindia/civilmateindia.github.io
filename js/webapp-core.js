// Strict Per-User State Isolation (never share PROJECTS across accounts on the same browser)
let LOADED_USER_ID=null;
let PROJECTS=[];
let ACTIVE_ID='';
let ACTIVE_VIEW=localStorage.getItem('cm_active_view')||'projects';
let LAST_OPENED=null;
let PROJ_VIEW_MODE=localStorage.getItem('cm_proj_view_mode')||'tiles';
let PROJ_SEARCH_Q='';
let PROJ_SORT_MODE='recent';
const uKey=(base,uid)=>`${base}_${uid||'anon'}`;
const curProj=()=>PROJECTS.find(p=>p.id===ACTIVE_ID)||PROJECTS[0]||null;
function resetUserWorkspaceState(){
 LOADED_USER_ID=null;
 PROJECTS=[];
 ACTIVE_ID='';
 LAST_OPENED=null;
 PREFS={...DEFAULT_PREFS};
 // Clear any legacy unscoped keys so they can never leak to another account
 ['cm_projects_v1','cm_projects_ts','cm_prefs','cm_active_proj'].forEach(k=>{try{localStorage.removeItem(k);}catch(_){}});
 if(typeof setGlobalSyncStatus==='function') setGlobalSyncStatus('offline','Sign in to sync');
}

// Navigation & Scroll-Shrink KPI
let LAST_PROJ_STAGE=localStorage.getItem('cm_proj_stage')||'rce';
const isProjectStageView=v=>(v==='rce'||v==='estimate'||v==='bill'||v==='bbs'||v==='studio'||v==='reports');
function openSidebarDrawer(){
 $('appSidebar')?.classList.add('drawer-open');
 $('sidebarBackdrop')?.classList.add('open');
}
function closeSidebarDrawer(){
 $('appSidebar')?.classList.remove('drawer-open');
 $('sidebarBackdrop')?.classList.remove('open');
}
function toggleSidebarDrawer(){
 if($('appSidebar')?.classList.contains('drawer-open')) closeSidebarDrawer();
 else openSidebarDrawer();
}
function getNavParentHighlight(v){
 const p=curProj();
 if(v==='bbs'){
  const sk=p?.estimate?.activeBbsScope||'estimate';
  return sk.startsWith('bill_')?'bill':'estimate';
 }
 if(v==='studio'){
  const sk=(typeof getActiveStudioScopeKey==='function'?getActiveStudioScopeKey():'')||p?.estimate?.activeStudioScope||'estimate';
  return sk.startsWith('bill_')?'bill':'estimate';
 }
 if(v==='reports'){
  const rs=typeof ACTIVE_REP_SCOPE==='string'?ACTIVE_REP_SCOPE:'estimate';
  if(rs==='rce') return 'rce';
  if(rs==='dnit'||rs.startsWith('bill_')||rs.startsWith('var_')) return 'bill';
  return 'estimate';
 }
 return v;
}
function syncSidebarContext(v){
 const cp=curProj(), isProj=isProjectStageView(v)&&!!cp, hlView=getNavParentHighlight(v);
 if($('navCtxGlobal')) $('navCtxGlobal').style.display=isProj?'none':'flex';
 if($('navCtxProject')) $('navCtxProject').style.display=isProj?'flex':'none';
 if($('mobNavGlobal')) $('mobNavGlobal').style.display=isProj?'none':'grid';
 if($('mobNavProject')) $('mobNavProject').style.display=isProj?'grid':'none';
 if($('navResumeProjBtn')) $('navResumeProjBtn').style.display=cp?'flex':'none';
 if($('navResumeProjSub')) $('navResumeProjSub').textContent=cp?(cp.meta?.work||'Project'):'Project';
 if($('sideCtxProjName')) $('sideCtxProjName').textContent=cp?(cp.meta?.work||'Active Project'):'Active Project';
 if($('sideCtxProjCard')) $('sideCtxProjCard').title=cp?`${cp.meta?.work||'Project'} — Click to edit details`:'';
 document.querySelectorAll('.nav-item, .nav-sub-item, .mob-nav-btn[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===hlView));
 document.querySelectorAll('#topProfileMenu [data-profview]').forEach(b=>b.classList.toggle('active',b.dataset.profview===v));
}
function switchView(v){
 if(v==='project'){
  if(!curProj()){toast('Create or select a Project Folder first');v='projects';}
  else v=LAST_PROJ_STAGE||'rce';
 }
 if(isProjectStageView(v)&&!curProj()){
  toast('Create or select a Project Folder first');v='projects';
 }
 if(!document.getElementById('view-'+v)) v='projects';
 ACTIVE_VIEW=v; localStorage.setItem('cm_active_view',v);
 if(isProjectStageView(v)){
  LAST_PROJ_STAGE=v;localStorage.setItem('cm_proj_stage',v);
  const cp=curProj();
  if(cp){
   LAST_OPENED={id:cp.id,stage:v,ts:Date.now()};
   if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_last_opened',sbSession.user.id),JSON.stringify(LAST_OPENED));}catch(_){}
  }
 }
 const isProjStage=isProjectStageView(v);
 document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+v));
 syncSidebarContext(v);
 closeSidebarDrawer();
 if($('projStageTabs')) $('projStageTabs').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.stage===v));
 const titles={
  projects:['dashboard','Dashboard & Projects'],
  rce:['account_tree','Project Workspace — Rough Cost (PAR)'],
  estimate:['account_tree','Project Workspace — Detailed Estimate'],
  bbs:['account_tree','Project Workspace — Steel BBS Studio'],
  studio:['bolt','Project Workspace — Engineering Studio'],
  bill:['account_tree','Project Workspace — Running / Final Bill'],
  reports:['assessment','Project Workspace — Reports & Analytics'],
  extractor:['document_scanner','PDF BoQ Extractor'],
  'pdf-tools':['picture_as_pdf','PDF Utilities (Merge / Split / Extract)'],
  hewp:['cloud_upload','HEWP Sync Queue'],
  integrations:['extension','Sheets Add-On & Extensions'],
  hsr:['menu_book','HSR 2021 & NS Library'],
  'ar-studio':['analytics','Analysed Rates (AR / DAR) Studio'],
  ratelib:['library_books','Local Rate Library'],
  marketplace:['storefront','Community Marketplace'],
  docs:['folder_shared','PWD Documents Hub'],
  letter:['edit_document','Official Letter & Memo Drafter'],
  profile:['manage_accounts','Profile & Office Defaults'],
  support:['rate_review','Feedback & Support'],
  admin:['admin_panel_settings','Admin Console']
 };
 const t=titles[v]||titles.projects;
 const stMeta=(v==='studio'&&typeof getActiveStudioMeta==='function')?getActiveStudioMeta():null;
 $('topIcon').textContent=stMeta?stMeta.icon:t[0]; $('topTitle').textContent=t[1];
 const showBc=isProjStage&&!!curProj();
 if($('topTitle')) $('topTitle').style.display=showBc?'none':'inline';
 if($('topProjCtx')) $('topProjCtx').style.display=showBc?'inline-flex':'none';
 if($('topStageLbl')) $('topStageLbl').textContent=v==='rce'?'Rough Cost (PAR)':(v==='bill'?'Running / Final Bill':(v==='bbs'?'Steel BBS Studio':(v==='studio'?(stMeta?.shortName||'Studio'):(v==='reports'?'Reports & Analytics':'Detailed Estimate'))));
 $('workspaceScroll').scrollTop=0;
 document.querySelectorAll('.kpi-bar').forEach(k=>k.classList.remove('scrolled'));
 if(v==='bbs'){if(typeof renderBbsWorkspace==='function')renderBbsWorkspace(); else if(typeof pushProjectToBbsFrame==='function')pushProjectToBbsFrame();}
 else if(v==='studio'&&typeof renderStudioHostView==='function') renderStudioHostView();
 else if(v==='reports'&&typeof renderReportsView==='function') renderReportsView();
 else if(v==='extractor'&&typeof loadStagedImports==='function') loadStagedImports();
 else if(v==='hewp'&&typeof loadHewpQueue==='function') loadHewpQueue();
 else if(v==='integrations'&&typeof renderIntegrations==='function') renderIntegrations();
 else if(v==='hsr'&&typeof renderLibView==='function') renderLibView();
 else if(v==='ar-studio'&&typeof loadArStudioView==='function') loadArStudioView();
 else if(v==='ratelib'&&typeof loadRateLibView==='function') loadRateLibView();
 else if(v==='marketplace'&&typeof loadMarketplaceView==='function') loadMarketplaceView();
 else if(v==='docs'&&typeof loadDocsHub==='function') loadDocsHub();
 else if(v==='letter'&&typeof loadLetterView==='function') loadLetterView();
 else if(v==='support'&&typeof loadUserFeedback==='function') loadUserFeedback();
 else if(v==='admin'&&typeof loadAdminConsole==='function') loadAdminConsole();
 renderAll();
}
$('workspaceScroll').addEventListener('scroll',()=>{
 const sc=$('workspaceScroll').scrollTop>24;
 document.querySelectorAll('.kpi-bar').forEach(k=>k.classList.toggle('scrolled',sc));
});
document.querySelectorAll('.nav-item[data-view], .nav-sub-item[data-view]').forEach(b=>b.onclick=()=>{
 switchView(b.dataset.view);
});
$('navProjMoreBtn')?.addEventListener('click',()=>{
 const list=$('navProjMoreList'), btn=$('navProjMoreBtn');
 if(!list||!btn)return;
 const isOpen=list.classList.toggle('open');
 btn.classList.toggle('expanded',isOpen);
});
$('sideCtxProjCard')?.addEventListener('click',()=>{
 closeSidebarDrawer();
 const cp=curProj();
 if(cp) openProjModal(cp.id);
});
$('btnSidebarToggle')?.addEventListener('click',e=>{e.stopPropagation();toggleSidebarDrawer();});
$('btnSidebarClose')?.addEventListener('click',closeSidebarDrawer);
$('sidebarBackdrop')?.addEventListener('click',closeSidebarDrawer);
$('mobBottomNav')?.addEventListener('click',e=>{
 const btn=e.target.closest('.mob-nav-btn'); if(!btn)return;
 if(btn.dataset.mobmenu){toggleSidebarDrawer();return;}
 if(btn.dataset.view) switchView(btn.dataset.view);
});
window.positionFloatingMenu=function(menuEl,anchorEl){
 if(!menuEl||!anchorEl) return;
 menuEl._anchorEl=anchorEl;
 if(window.innerWidth<=640){
  ['position','left','right','top','bottom','width','maxHeight','zIndex'].forEach(k=>{menuEl.style[k]='';});
  return;
 }
 const railW=window.innerWidth>960?64:(window.innerWidth>768?58:0);
 const minLeft=railW+12, maxRight=window.innerWidth-12;
 const prefW=menuEl.classList.contains('studio-menu')?368:340;
 const targetW=Math.min(prefW,Math.max(240,maxRight-minLeft));
 const ar=anchorEl.getBoundingClientRect();
 let left=ar.left;
 if(left+targetW>maxRight) left=maxRight-targetW;
 left=Math.max(minLeft,left);
 const gap=6, spaceBelow=window.innerHeight-ar.bottom-gap-12, spaceAbove=ar.top-gap-12;
 menuEl.style.position='fixed';
 menuEl.style.width=targetW+'px';
 menuEl.style.left=Math.round(left)+'px';
 menuEl.style.right='auto';
 menuEl.style.zIndex='260';
 const natH=Math.min(menuEl.scrollHeight||360,480);
 if(spaceBelow>=Math.min(260,natH)||spaceBelow>=spaceAbove){
  menuEl.style.top=Math.round(ar.bottom+gap)+'px';
  menuEl.style.bottom='auto';
  menuEl.style.maxHeight=Math.max(160,Math.floor(spaceBelow))+'px';
 } else {
  const useH=Math.min(natH,Math.max(160,spaceAbove));
  menuEl.style.top=Math.max(12,Math.round(ar.top-gap-useH))+'px';
  menuEl.style.bottom='auto';
  menuEl.style.maxHeight=Math.max(160,Math.floor(spaceAbove))+'px';
 }
};
function syncOpenFloatingMenus(){
 document.querySelectorAll('.studio-menu.open, .attn-menu.open').forEach(m=>{
  const a=m._anchorEl;
  if(!a||!document.body.contains(a)){m.classList.remove('open');return;}
  if(window.innerWidth<=640){window.positionFloatingMenu(m,a);return;}
  const ar=a.getBoundingClientRect();
  if(ar.bottom<0||ar.top>window.innerHeight){m.classList.remove('open');return;}
  window.positionFloatingMenu(m,a);
 });
}
window.addEventListener('resize',syncOpenFloatingMenus,{passive:true});
$('workspaceScroll')?.addEventListener('scroll',syncOpenFloatingMenus,{passive:true});

document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented) return;
 if($('authGateOverlay')?.classList.contains('open')) return;
 const openPopovers=document.querySelectorAll('.ss-menu.open, .studio-menu.open, .attn-menu.open, .qa-dropdown.open, #topProfileMenu.open');
 if(openPopovers.length){
  openPopovers.forEach(el=>el.classList.remove('open'));
  e.preventDefault();
  return;
 }
 const openModals=[...document.querySelectorAll('.modal-bg.open')].filter(m=>m.id!=='authGateOverlay');
 if(openModals.length){
  openModals[openModals.length-1].classList.remove('open');
  e.preventDefault();
  return;
 }
 if($('appSidebar')?.classList.contains('drawer-open')){
  closeSidebarDrawer();
  e.preventDefault();
  return;
 }
 const ae=document.activeElement;
 if(ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'||ae.isContentEditable)){
  ae.blur();
  e.preventDefault();
  return;
 }
 if(ACTIVE_VIEW==='reports'){e.preventDefault();$('btnRepBack')?.click();return;}
 if(ACTIVE_VIEW==='studio'){e.preventDefault();$('btnStudioBack')?.click();return;}
 if(ACTIVE_VIEW==='bbs'){e.preventDefault();$('btnBbsWsBack')?.click();return;}
 if(ACTIVE_VIEW&&ACTIVE_VIEW!=='projects'){e.preventDefault();switchView('projects');}
});
$('activeProjBadge').onclick=()=>{const cp=curProj();if(cp)openProjModal(cp.id);else switchView('projects');};

// Compact Currency & HEWP Rounding Helpers
const r2=v=>Math.round(((+v||0)+Number.EPSILON)*100)/100;
const r3=v=>Math.round(((+v||0)+Number.EPSILON)*1000)/1000;
const fmtCompactRs=n=>{
 const v=+n||0;
 if(v>=1e7) return `₹${(v/1e7).toFixed(2)} Cr`;
 if(v>=1e5) return `₹${(v/1e5).toFixed(2)} L`;
 return `₹${f2(v)}`;
};
function setKpiAmt(id, amt, prefix=''){
 const el=$(id); if(!el)return;
 const v=+amt||0;
 el.textContent=prefix+(Math.abs(v)>=1e7?fmtCompactRs(Math.abs(v)):('₹ '+f2(Math.abs(v))));
 el.title=`Exact: ${prefix}₹${f2(Math.abs(v))}`;
}
function renderEmptyState({icon='inbox',title='Nothing here yet',subtitle='',ctaLabel='',ctaOnclick='',secondaryLabel='',secondaryOnclick=''}){
 return `<div class="cm-empty">
  <div class="cm-empty-ic"><span class="material-icons">${icon}</span></div>
  <div style="font-weight:700;color:var(--text);font-size:14.5px;margin-bottom:4px;">${esc(title)}</div>
  ${subtitle?`<div class="mu" style="font-size:12.5px;max-width:440px;margin:0 auto 14px;line-height:1.45;">${esc(subtitle)}</div>`:''}
  ${(ctaLabel||secondaryLabel)?`<div class="bar" style="justify-content:center;gap:8px;margin-top:8px;">
   ${ctaLabel?`<button type="button" class="btn btn-primary btn-sm" onclick="${ctaOnclick}">${esc(ctaLabel)}</button>`:''}
   ${secondaryLabel?`<button type="button" class="btn btn-ghost btn-sm" onclick="${secondaryOnclick}">${esc(secondaryLabel)}</button>`:''}
  </div>`:''}
 </div>`;
}
function renderSkeletonRows(count=3, mode='list'){
 if(mode==='tiles'){
  return `<div class="proj-tiles-grid">${Array.from({length:count},()=>`<div class="cm-skel-card">
   <div class="cm-skel" style="height:16px;width:72%;"></div>
   <div class="cm-skel" style="height:11px;width:48%;"></div>
   <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:4px;">
    <div class="cm-skel" style="height:40px;"></div><div class="cm-skel" style="height:40px;"></div><div class="cm-skel" style="height:40px;"></div>
   </div>
  </div>`).join('')}</div>`;
 }
 return `<div style="display:grid;gap:10px;">${Array.from({length:count},()=>`<div class="cm-skel-row">
  <div style="flex:1;display:grid;gap:7px;">
   <div class="cm-skel" style="height:14px;width:54%;"></div>
   <div class="cm-skel" style="height:11px;width:34%;"></div>
  </div>
  <div class="cm-skel" style="height:28px;width:90px;"></div>
 </div>`).join('')}</div>`;
}
function getProjectIssues(p){
 const estZeroQty=[], estZeroRate=[], eiUnlinked=[];
 let estItemCount=0;
 const estCalc=p?calcEst(p):{qMap:{}};
 (p?.estimate?.components||[]).forEach(mc=>(mc?.subs||[]).forEach(sc=>(sc?.items||[]).forEach(it=>{
  estItemCount++;
  const q=itemQty(it,estCalc.qMap), r=calcFinalRate(it);
  if(Math.abs(q)<1e-9) estZeroQty.push({id:it.id,code:it.isNs?'NS':it.code,desc:it.desc});
  if(r<=0) estZeroRate.push({id:it.id,code:it.isNs?'NS':it.code,desc:it.desc});
 })));
 const ei=p?.estimate?.eiAnnexure;
 if(ei && Array.isArray(ei.cols) && Array.isArray(ei.matrix)){
  const colTot={}; ei.cols.forEach(c=>colTot[c.id]=0);
  ei.matrix.forEach(loc=>(loc.rows||[]).forEach(rw=>ei.cols.forEach(c=>{colTot[c.id]+=+(rw.vals?.[c.id]||0);})));
  ei.cols.forEach(c=>{if((colTot[c.id]||0)>0 && !c.linkItemId) eiUnlinked.push(c.name||'Fixture');});
 }
 let rceZeroItems=0, rceMissingEiQty=0, rceNoEiPkg=0, rceLbOver3=0;
 const rceItems=p?.rce?.items||[];
 const storeys=+(p?.rce?.ext?.storeys||1);
 rceItems.forEach(it=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  const rate=it.rate!==''&&it.rate!=null?+it.rate:c.r;
  const q=c.k==='ls'?((it.n!==''&&it.n!=null)?(+it.n||0):1):(+it.q||0);
  if(q<=0 || rate<=0) rceZeroItems++;
  if(c.k==='b'){
   if(it.cat==='lb' && storeys>3) rceLbOver3++;
   const pkg=PAR_EI_PKGS[it.pk];
   if(!pkg && !(it.customEl||[]).some(ce=>ce&&ce.on) && !c.noAll && it.cat!=='lb') rceNoEiPkg++;
   if(pkg && it.el){
    [...pkg.lines,...PAR_EI_CM].forEach(l=>{
     const e=it.el[l.c];
     if(e && e.on && ['A','B','K','T','H'].includes(l.b) && (!e.q || +e.q<=0)) rceMissingEiQty++;
    });
   }
  }
 });
 const bill=p?(Array.isArray(p.bills)&&p.bills.length?(p.bills[p.activeBillIdx||0]||p.bills[0]):p.bill):null;
 const billItems=bill?.items||[];
 let billZeroQty=0, billOverDnit=0;
 billItems.forEach(it=>{
  const pq=itemQty(it,null), vari=(+it.dnitQty||0)-(+it.prevQty||0)-pq;
  if(Math.abs(pq)<1e-9) billZeroQty++;
  if((+it.dnitQty||0)>0 && vari<0) billOverDnit++;
 });
 const estTotalCount=estZeroQty.length+estZeroRate.length+eiUnlinked.length;
 const rceTotalCount=rceZeroItems+rceMissingEiQty+rceNoEiPkg+rceLbOver3;
 const billTotalCount=billZeroQty+billOverDnit;
 return {
  estItemCount, estZeroQty, estZeroRate, eiUnlinked, estTotalCount,
  rceItemCount:rceItems.length, rceZeroItems, rceMissingEiQty, rceZeroAcd:rceMissingEiQty, rceNoEiPkg, rceLbOver3, rceTotalCount,
  billItemCount:billItems.length, billZeroQty, billOverDnit, billTotalCount,
  totalCount:estTotalCount+rceTotalCount+billTotalCount
 };
}
document.addEventListener('click',e=>{if(!e.target.closest('.attn-wrap'))document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));});
function openProjectStage(id,stage){
 ACTIVE_ID=id;
 if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_active_proj',sbSession.user.id),id);}catch(_){}
 switchView(stage||'project');
}
window.openProjectStage=openProjectStage;

// Animated Time-of-Day Parallax Hero Controller (Pointer + Scroll Depth)
let _dashParallaxBound=false;
function initDashHeroParallax(){
 if(_dashParallaxBound) return;
 const hero=$('dashHero'), ws=$('workspaceScroll');
 if(!hero) return;
 _dashParallaxBound=true;
 const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 if(reduce) return;
 let rafMove=0, px=0, py=0;
 hero.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch') return;
  const r=hero.getBoundingClientRect(); if(!r.width||!r.height) return;
  px=((e.clientX-r.left)/r.width-0.5)*2;
  py=((e.clientY-r.top)/r.height-0.5)*2;
  if(!rafMove){
   rafMove=requestAnimationFrame(()=>{
    rafMove=0;
    hero.style.setProperty('--px',px.toFixed(3));
    hero.style.setProperty('--py',py.toFixed(3));
   });
  }
 });
  hero.addEventListener('pointerleave',()=>{
   hero.style.setProperty('--px','0');
   hero.style.setProperty('--py','0');
  });
  const badge=$('dashTodBadge');
  if(badge){
   badge.style.cursor='pointer';
   badge.addEventListener('click',()=>{
    const order=['morning','afternoon','evening','night'];
    const cur=hero.getAttribute('data-tod')||'morning';
    const nxt=order[(order.indexOf(cur)+1)%order.length];
    window.setDashGreetingTheme(nxt);
   });
  }
  if(ws){
   let rafScroll=0;
   ws.addEventListener('scroll',()=>{
    if(!rafScroll){
     rafScroll=requestAnimationFrame(()=>{
      rafScroll=0;
      hero.style.setProperty('--sy',String(Math.min(120,ws.scrollTop||0)));
     });
    }
   },{passive:true});
  }
 }
window.setDashGreetingTheme=tod=>{
  const hero=$('dashHero'); if(!hero) return;
  const icons={morning:'wb_twilight',afternoon:'wb_sunny',evening:'nights_stay',night:'dark_mode'};
  const greets={morning:'Good morning',afternoon:'Good afternoon',evening:'Good evening',night:'Good night'};
  const tips={morning:'Morning Workspace — click to preview sky',afternoon:'Afternoon Workspace — click to preview sky',evening:'Evening Workspace — click to preview sky',night:'Night Shift Workspace — click to preview sky'};
  const t=icons[tod]?tod:'morning';
  hero.setAttribute('data-tod',t);
  if($('dashTodBadge')){
   $('dashTodBadge').innerHTML=`<span class="material-icons">${icons[t]}</span>`;
   $('dashTodBadge').title=tips[t];
  }
  if($('dashGreetTitle')){
   const nm=($('dashGreetTitle').textContent.split(',')[1]||' Engineer!').trim();
   $('dashGreetTitle').textContent=`${greets[t]}, ${nm}`;
  }
};

// Dashboard & Project Folders
function renderProjects(){
 $('projCount').textContent=PROJECTS.length;
 const cp=curProj();
 syncSidebarContext(ACTIVE_VIEW);
 if(cp){
  if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_active_proj',sbSession.user.id),cp.id);}catch(_){}
  $('activeProjBadge').textContent=cp.meta.work;
  $('activeProjBadge').title=`${cp.meta.work} (${fmtDMY(cp.meta.date)}) — Click to edit project details`;
 }
 const isProjSt=isProjectStageView(ACTIVE_VIEW)&&!!cp;
 if($('topTitle')) $('topTitle').style.display=isProjSt?'none':'inline';
 if($('topProjCtx')) $('topProjCtx').style.display=isProjSt?'inline-flex':'none';

 // 1. Animated Time-of-Day Greeting Banner + Parallax
 const hr=new Date().getHours();
 const tod=(hr>=5&&hr<12)?'morning':((hr>=12&&hr<17)?'afternoon':((hr>=17&&hr<21)?'evening':'night'));
 const greetMap={morning:'Good morning',afternoon:'Good afternoon',evening:'Good evening',night:'Good night'};
 const todIcons={morning:'wb_twilight',afternoon:'wb_sunny',evening:'nights_stay',night:'dark_mode'};
 const todTips={morning:'Morning Workspace',afternoon:'Afternoon Workspace',evening:'Evening Workspace',night:'Night Shift Workspace'};
 const uMeta=sbSession?.user?.user_metadata||{};
 const firstName=PREFS.firstName||(uMeta.full_name||uMeta.name||'').split(' ')[0]||(sbSession?.user?.email||'').split('@')[0]||'Engineer';
 if($('dashGreetTitle')) $('dashGreetTitle').textContent=`${greetMap[tod]}, ${firstName}!`;
 if($('dashHero')) $('dashHero').setAttribute('data-tod',tod);
 if($('dashTodBadge')){
  $('dashTodBadge').innerHTML=`<span class="material-icons">${todIcons[tod]}</span>`;
  $('dashTodBadge').title=todTips[tod];
 }
 if(typeof initDashHeroParallax==='function') initDashHeroParallax();
 const todayStr=new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'short',year:'numeric'});
 const subParts=[PREFS.designation,PREFS.dept,PREFS.office,todayStr].filter(Boolean);
 if($('dashGreetSub')) $('dashGreetSub').textContent=subParts.join(' • ');

 // 2. Compute totals for Summary KPIs + per-project metrics
 let sumRce=0, sumEst=0, sumBill=0;
 const enriched=PROJECTS.map((p,idx)=>{
  const rceAmt=calcRce(p).grand||0, estAmt=calcEst(p).grand||0, billAmt=calcBill(p).net||0;
  sumRce+=rceAmt; sumEst+=estAmt; sumBill+=billAmt;
  return {p,idx,rceAmt,estAmt,billAmt};
 });
 if($('dashKpiCount')) $('dashKpiCount').textContent=PROJECTS.length;
 if($('dashKpiRce')){$('dashKpiRce').textContent=fmtCompactRs(sumRce);$('dashKpiRce').title=`Exact: ₹${f2(sumRce)}`;}
 if($('dashKpiEst')){$('dashKpiEst').textContent=fmtCompactRs(sumEst);$('dashKpiEst').title=`Exact: ₹${f2(sumEst)}`;}
 if($('dashKpiBill')){$('dashKpiBill').textContent=fmtCompactRs(sumBill);$('dashKpiBill').title=`Exact: ₹${f2(sumBill)}`;}

 // 2.5 Needs Your Attention Triage Card
 const attnEl=$('dashAttnCard');
 if(attnEl){
  if(!PROJECTS.length){
   attnEl.style.display='none';
  } else {
   attnEl.style.display='block';
   const flagged=PROJECTS.map(p=>({p,iss:getProjectIssues(p)})).filter(x=>x.iss.totalCount>0);
   if(!flagged.length){
    attnEl.className='dash-attn-card is-clean';
    attnEl.innerHTML=`<div style="display:flex;align-items:center;gap:9px;font-size:12.5px;color:#166534;">
     <span class="material-icons" style="font-size:18px;color:#16a34a;">check_circle</span>
     <div><b>You're all caught up</b> <span style="opacity:0.88;">— No unmeasured items, ₹0 rates, or over-DNIT bill alerts across your projects.</span></div>
    </div>`;
   } else {
    attnEl.className='dash-attn-card';
    const rowsHtml=flagged.slice(0,4).map(({p,iss})=>{
     const badges=[];
     if(iss.estZeroQty.length) badges.push(`<span class="pill pill-amber" style="font-size:10.5px;">${iss.estZeroQty.length} unmeasured</span>`);
     if(iss.estZeroRate.length) badges.push(`<span class="pill pill-gray" style="font-size:10.5px;color:var(--danger);border-color:#fecaca;background:#fef2f2;">${iss.estZeroRate.length} ₹0 rate</span>`);
     if(iss.eiUnlinked.length) badges.push(`<span class="pill pill-blue" style="font-size:10.5px;">${iss.eiUnlinked.length} unlinked EI</span>`);
     if(iss.rceTotalCount) badges.push(`<span class="pill pill-amber" style="font-size:10.5px;">${iss.rceTotalCount} RCE alert${iss.rceTotalCount>1?'s':''}</span>`);
     if(iss.billOverDnit) badges.push(`<span class="pill pill-gray" style="font-size:10.5px;color:var(--danger);border-color:#fecaca;background:#fef2f2;">${iss.billOverDnit} over-DNIT</span>`);
     else if(iss.billZeroQty) badges.push(`<span class="pill pill-amber" style="font-size:10.5px;">${iss.billZeroQty} bill 0-qty</span>`);
     const fixStage=iss.estTotalCount?'estimate':(iss.rceTotalCount?'rce':'bill');
     return `<div class="dash-attn-row">
      <div style="min-width:180px;flex:1;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
       <strong style="font-size:13px;color:#0f172a;">${esc(p.meta.work)}</strong>
       <div class="bar" style="gap:5px;">${badges.join('')}</div>
      </div>
      <button type="button" class="btn btn-soft btn-sm" style="padding:4px 10px;font-size:11.5px;" onclick="if('${fixStage}'==='estimate'&&${iss.estZeroQty.length>0}){estZeroOnly=true;}openProjectStage('${p.id}','${fixStage}')">Review &amp; Fix →</button>
     </div>`;
    }).join('');
    attnEl.innerHTML=`<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
     <div style="display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:#92400e;">
      <span class="material-icons" style="font-size:17px;color:#d97706;">warning_amber</span>
      Needs your attention (${flagged.length} project${flagged.length===1?'':'s'})
     </div>
     ${flagged.length>4?`<span class="mu" style="font-size:11.5px;">+${flagged.length-4} more project(s)</span>`:''}
    </div>
    <div style="display:grid;gap:6px;">${rowsHtml}</div>`;
   }
  }
 }

 // 3. Pick Up Where You Left Off Card
 const resEl=$('dashResumeCard'), topRow=$('dashTopRow');
 if(resEl){
  const targetP=(LAST_OPENED&&PROJECTS.find(x=>x.id===LAST_OPENED.id))||cp;
  if(targetP){
   const stg=(LAST_OPENED&&LAST_OPENED.id===targetP.id&&LAST_OPENED.stage)||LAST_PROJ_STAGE||'estimate';
   const stgLbl=stg==='rce'?'Rough Cost (PAR)':(stg==='bill'?'Running / Final Bill':'Detailed Estimate');
   resEl.style.display='flex';
   if(topRow) topRow.style.gridTemplateColumns='';
   resEl.innerHTML=`<div style="min-width:0; flex:1;">
    <div style="display:inline-flex; align-items:center; gap:5px; font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:0.4px; color:var(--primary); margin-bottom:3px;"><span class="material-icons" style="font-size:13px;">history</span> Continue working</div>
    <div style="font-size:14px; font-weight:700; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${esc(targetP.meta.work)}">${esc(targetP.meta.work)}</div>
    <div class="mu" style="font-size:11.5px; margin-top:2px;">Last stage: ${stgLbl}</div>
   </div>
   <button type="button" class="btn btn-soft btn-sm" style="flex-shrink:0;" onclick="openProjectStage('${targetP.id}','${stg}')">Resume <span class="material-icons" style="font-size:15px;">arrow_forward</span></button>`;
  } else {
   resEl.style.display='none';
   if(topRow) topRow.style.gridTemplateColumns='1fr';
  }
 }

 // 4. Filter & Sort Projects
 const q=(PROJ_SEARCH_Q||'').trim().toLowerCase();
 let list=enriched.filter(({p})=>{
  if(!q) return true;
  const hay=[p.meta.work,p.meta.dept,p.meta.district,p.meta.loc,p.meta.tehsil,p.meta.area,fmtDMY(p.meta.date)].filter(Boolean).join(' ').toLowerCase();
  return hay.includes(q);
 });
 if(PROJ_SORT_MODE==='name') list.sort((a,b)=>(a.p.meta.work||'').localeCompare(b.p.meta.work||''));
 else if(PROJ_SORT_MODE==='value') list.sort((a,b)=>(b.estAmt+b.rceAmt)-(a.estAmt+a.rceAmt));

 // Sync view toggle button active states
 if($('projViewToggle')) $('projViewToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.pview===PROJ_VIEW_MODE));

 if(!PROJECTS.length){
  $('projectList').innerHTML=renderEmptyState({
   icon:'create_new_folder',
   title:'No Project Folders Yet',
   subtitle:'Create your first project folder to prepare Rough Cost Estimates (PAR), Detailed Estimates, and Running/Final Bills.',
   ctaLabel:'New Project Folder',
   ctaOnclick:"$('btnNewProjectModal').click()"
  });
  return;
 }
 if(!list.length){
  $('projectList').innerHTML=renderEmptyState({
   icon:'search_off',
   title:'No matching projects found',
   subtitle:'Try a different search keyword or clear the search filter.',
   secondaryLabel:'Clear Search',
   secondaryOnclick:"PROJ_SEARCH_Q='';$('projSearchInput').value='';renderProjects();"
  });
  return;
 }

 if(PROJ_VIEW_MODE==='table'){
  $('projectList').innerHTML=`<div style="overflow-x:auto;"><table class="std">
   <thead><tr><th>Name of Work</th><th style="width:120px;">Area / Date</th><th class="r" style="width:120px;">RCE (PAR)</th><th class="r" style="width:130px;">Estimate</th><th class="r" style="width:120px;">Bill</th><th class="r" style="width:105px;"></th></tr></thead>
   <tbody>${list.map(({p,rceAmt,estAmt,billAmt})=>`<tr style="${p.id===ACTIVE_ID?'background:#f8fbff;':''}">
    <td>
     <div style="font-weight:600; color:#0f172a; cursor:pointer; line-height:1.35;" onclick="openProjectStage('${p.id}','project')">${esc(p.meta.work)}</div>
     <div class="mu" style="font-size:11.5px; margin-top:2px;">${esc([p.meta.dept,p.meta.district,p.meta.loc].filter(Boolean).join(' • '))}</div>
    </td>
    <td class="mu" style="font-size:11.5px;">${p.meta.area==='urban'?'Urban':'Rural'} • ${fmtDMY(p.meta.date)}</td>
    <td class="r"><button type="button" class="btn btn-ghost btn-sm mono" style="padding:3px 7px; border-color:transparent; background:transparent; color:${rceAmt?'#0f172a':'#94a3b8'}; font-weight:${rceAmt?'700':'500'};" onclick="openProjectStage('${p.id}','rce')" title="Open RCE">${fmtCompactRs(rceAmt)}</button></td>
    <td class="r"><button type="button" class="btn btn-ghost btn-sm mono" style="padding:3px 7px; border-color:transparent; background:transparent; color:${estAmt?'var(--primary)':'#94a3b8'}; font-weight:${estAmt?'700':'500'};" onclick="openProjectStage('${p.id}','estimate')" title="Exact: ₹${f2(estAmt)}">${fmtCompactRs(estAmt)}</button></td>
    <td class="r"><button type="button" class="btn btn-ghost btn-sm mono" style="padding:3px 7px; border-color:transparent; background:transparent; color:${billAmt?'#137333':'#94a3b8'}; font-weight:${billAmt?'700':'500'};" onclick="openProjectStage('${p.id}','bill')" title="Open Bill">${fmtCompactRs(billAmt)}</button></td>
    <td class="r" style="white-space:nowrap;">
     <div class="proj-tile-actions">
      <button type="button" class="proj-icon-act" onclick="openProjModal('${p.id}')" title="Edit Details"><span class="material-icons" style="font-size:16px;">edit</span></button>
      <button type="button" class="proj-icon-act" onclick="backupProject('${p.id}')" title="Download Backup"><span class="material-icons" style="font-size:16px;">download</span></button>
      <button type="button" class="proj-icon-act del" onclick="if(confirm('Delete folder?')){deleteProjectFromCloud('${p.id}');PROJECTS=PROJECTS.filter(x=>x.id!=='${p.id}');ACTIVE_ID=PROJECTS[0]?.id||'';renderAll();}" title="Delete Project"><span class="material-icons" style="font-size:16px;">delete_outline</span></button>
     </div>
    </td>
   </tr>`).join('')}</tbody>
  </table></div>`;
 } else {
  $('projectList').innerHTML=`<div class="proj-tiles-grid">${list.map(({p,rceAmt,estAmt,billAmt})=>`<div class="proj-tile ${p.id===ACTIVE_ID?'active-folder':''}">
   <div>
    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
     <div style="font-size:14px; font-weight:600; color:#0f172a; cursor:pointer; line-height:1.35; flex:1;" onclick="openProjectStage('${p.id}','project')">${esc(p.meta.work)}</div>
     <div class="proj-tile-actions">
      <button type="button" class="proj-icon-act" onclick="openProjModal('${p.id}')" title="Edit Project Details"><span class="material-icons" style="font-size:16px;">edit</span></button>
      <button type="button" class="proj-icon-act" onclick="backupProject('${p.id}')" title="Download Backup"><span class="material-icons" style="font-size:16px;">download</span></button>
      <button type="button" class="proj-icon-act del" onclick="if(confirm('Delete folder?')){deleteProjectFromCloud('${p.id}');PROJECTS=PROJECTS.filter(x=>x.id!=='${p.id}');ACTIVE_ID=PROJECTS[0]?.id||'';renderAll();}" title="Delete Project"><span class="material-icons" style="font-size:16px;">delete_outline</span></button>
     </div>
    </div>
    <div class="mu" style="margin-top:4px; font-size:11.5px;">${esc([p.meta.dept,p.meta.district,p.meta.area==='urban'?'Urban':'Rural',fmtDMY(p.meta.date)].filter(Boolean).join(' • '))}</div>
   </div>
   <div class="proj-stage-strip">
    <button type="button" class="proj-stage-pill" onclick="openProjectStage('${p.id}','rce')"><span class="ps-lbl">RCE (PAR)</span><span class="ps-val ${rceAmt?'':'is-zero'}">${fmtCompactRs(rceAmt)}</span></button>
    <button type="button" class="proj-stage-pill" title="Exact: ₹${f2(estAmt)}" onclick="openProjectStage('${p.id}','estimate')"><span class="ps-lbl">Estimate</span><span class="ps-val ${estAmt?'':'is-zero'}">${fmtCompactRs(estAmt)}</span></button>
    <button type="button" class="proj-stage-pill" onclick="openProjectStage('${p.id}','bill')"><span class="ps-lbl">${p.bill.billType==='final'?'Final Bill':'R.A. Bill'}</span><span class="ps-val ${billAmt?'':'is-zero'}">${fmtCompactRs(billAmt)}</span></button>
   </div>
  </div>`).join('')}</div>`;
 }
}
$('projSearchInput')?.addEventListener('input',e=>{PROJ_SEARCH_Q=e.target.value;renderProjects();});
$('projSortSel')?.addEventListener('change',e=>{PROJ_SORT_MODE=e.target.value;renderProjects();});
$('projViewToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-pview]'); if(!b)return;
 PROJ_VIEW_MODE=b.dataset.pview;
 localStorage.setItem('cm_proj_view_mode',PROJ_VIEW_MODE);
 renderProjects();
});

// Dashboard Quick Actions: Create NS Item, Rate Library, Marketplace
$('btnDashCreateNs')?.addEventListener('click',()=>openNsCreateModal(null,null));

// Custom Rate Library Builder
let activeRateLibKey='';
function getRateLibraries(){
 const k=sbSession?.user?.id?uKey('cm_rate_libraries',sbSession.user.id):'cm_rate_libraries';
 try{return JSON.parse(localStorage.getItem(k)||'{}');}catch(_){return {};}
}
function saveRateLibraries(libs){
 const k=sbSession?.user?.id?uKey('cm_rate_libraries',sbSession.user.id):'cm_rate_libraries';
 try{localStorage.setItem(k,JSON.stringify(libs));}catch(_){}
 PREFS={...PREFS,rateLibraries:libs};
 if(sbClient&&sbSession?.user) sbClient.rpc('save_rce_preferences',{p_prefs:PREFS}).catch(()=>{});
}
function renderRateLibModal(){
 const libs=getRateLibraries(), keys=Object.keys(libs);
 if(!keys.length){
  activeRateLibKey='';
  $('rlLibList').innerHTML='<div class="mu" style="padding:8px 4px;font-size:11.5px;">No libraries yet. Click <b>+ New Library</b> to create one.</div>';
  $('rlActiveName').value=''; $('rlActiveName').disabled=true;
  $('rlItemsBody').innerHTML=`<tr><td colspan="5" style="padding:18px;">${renderEmptyState({icon:'library_books',title:'No Rate Libraries Yet',subtitle:'Create a regional market rate library to reuse rates across Resource Abstracts and estimates.',ctaLabel:'+ New Library',ctaOnclick:"$('btnRlNewLib').click()"})}</td></tr>`;
  return;
 }
 $('rlActiveName').disabled=false;
 if(!activeRateLibKey||!libs[activeRateLibKey]) activeRateLibKey=keys[0];
 $('rlLibList').innerHTML=keys.map(k=>`<button type="button" class="btn ${k===activeRateLibKey?'btn-primary':'btn-ghost'} btn-sm" style="justify-content:space-between; width:100%;" onclick="activeRateLibKey='${esc(k).replace(/'/g,"\\'")}';renderRateLibModal();"><span style="overflow:hidden;text-overflow:ellipsis;">${esc(k)}</span><span class="pill ${k===activeRateLibKey?'pill-blue':'pill-gray'}" style="padding:1px 6px;font-size:10px;">${(libs[k]||[]).length}</span></button>`).join('');
 $('rlActiveName').value=activeRateLibKey;
 const items=libs[activeRateLibKey]||[];
 $('rlItemsBody').innerHTML=items.length?items.map((it,idx)=>`<tr><td><b>${esc(it.code)}</b></td><td>${esc(it.desc)}</td><td>${esc(it.unit)}</td><td class="r mono">₹${f2(it.rate)}</td><td><button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="delRateLibItem(${idx})">×</button></td></tr>`).join(''):'<tr><td colspan="5" class="c mu">No items in this rate library yet. Add your first item above.</td></tr>';
}
window.delRateLibItem=idx=>{const libs=getRateLibraries();if(libs[activeRateLibKey]){libs[activeRateLibKey].splice(idx,1);saveRateLibraries(libs);renderRateLibModal();}};
$('btnDashRateLib')?.addEventListener('click',()=>switchView('ratelib'));
$('btnRlNewLib')?.addEventListener('click',()=>{
 const n=prompt('Enter new Rate Library name:','Division Market Rates 2026');
 if(!n||!n.trim())return;
 const libs=getRateLibraries();
 if(!libs[n.trim()]) libs[n.trim()]=[];
 activeRateLibKey=n.trim();
 saveRateLibraries(libs); renderRateLibModal(); toast(`Created library "${activeRateLibKey}"`);
});
$('rlActiveName')?.addEventListener('change',()=>{
 const nn=$('rlActiveName').value.trim(); if(!nn||nn===activeRateLibKey)return;
 const libs=getRateLibraries();
 libs[nn]=libs[activeRateLibKey]||[]; delete libs[activeRateLibKey];
 activeRateLibKey=nn; saveRateLibraries(libs); renderRateLibModal();
});
$('btnRlAddItem')?.addEventListener('click',()=>{
 const desc=$('rlItemDesc').value.trim(); if(!desc){toast('Enter item description');return;}
 const libs=getRateLibraries(), list=libs[activeRateLibKey]||[];
 const code=$('rlItemCode').value.trim()||`RL-${String(list.length+1).padStart(2,'0')}`;
 list.push({code,desc,unit:$('rlItemUnit').value.trim()||'Unit',rate:+$('rlItemRate').value||0});
 libs[activeRateLibKey]=list; saveRateLibraries(libs);
 $('rlItemCode').value=''; $('rlItemDesc').value=''; $('rlItemRate').value='';
 renderRateLibModal(); toast(`Added ${code} to ${activeRateLibKey}`);
});
$('btnRlExportJson')?.addEventListener('click',()=>{
 const libs=getRateLibraries(), items=libs[activeRateLibKey]||[];
 const pack={title:activeRateLibKey,category:'Custom Rate Library',exportedAt:new Date().toISOString(),items};
 const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}));
 a.download=activeRateLibKey.replace(/[^a-z0-9_-]/gi,'_')+'.cmlib.json'; a.click();
});
$('btnRlSaveToNs')?.addEventListener('click',()=>{
 const libs=getRateLibraries(), items=libs[activeRateLibKey]||[];
 if(!items.length){toast('Add items to this library first');return;}
 items.forEach(it=>saveLocalNsLib({item_no:it.code,category:activeRateLibKey,description:it.desc,unit:it.unit,rate:it.rate,date:new Date().toISOString().slice(0,10),source:activeRateLibKey,isNs:true}));
 toast(`Synced ${items.length} item(s) to your NS Library!`);
});
$('btnRlDeleteLib')?.addEventListener('click',()=>{
 if(!confirm(`Delete rate library "${activeRateLibKey}"?`))return;
 const libs=getRateLibraries(); delete libs[activeRateLibKey]; activeRateLibKey='';
 saveRateLibraries(libs); renderRateLibModal();
});

// CivilMate Community Marketplace trigger (implemented in js/webapp-marketplace.js)
$('btnDashMarketplace')?.addEventListener('click',()=>switchView('marketplace'));
// Encrypted Project Vault (.civilmate CMVT v2 — AES-256-GCM + PBKDF2-SHA256)
const CMVT_MAGIC=[0x43,0x4D,0x56,0x54], CMVT_VER=2, CMVT_HDR_LEN=34;
const CMVT_PEPPER=[67,77,86,84,45,118,50,58,58,67,105,118,105,108,77,97,116,101,73,110,100,105,97,58,58,72,97,114,121,97,110,97,80,87,68,58,58,50,48,50,54].map(c=>String.fromCharCode(c)).join('');
function sanitizeVaultData(val){
 return JSON.parse(JSON.stringify(val,(k,v)=>(k==='__proto__'||k==='constructor'||k==='prototype')?undefined:v));
}
async function sha256Hex(bytes){
 const h=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(h)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function deriveVaultKey(salt,flags,passphrase,accountEmail){
 const parts=[CMVT_PEPPER,'f='+flags];
 if(flags&2) parts.push('acct='+String(accountEmail||'').trim().toLowerCase());
 if(flags&1) parts.push('pw='+String(passphrase||''));
 const raw=new TextEncoder().encode(parts.join('|'));
 const baseKey=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},baseKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function encryptProjectVault(project,{passphrase='',accountLock=false,accountEmail=''}={}){
 if(!crypto?.subtle) throw new Error('Web Crypto API is unavailable in this browser context.');
 const acct=String(accountEmail||'').trim().toLowerCase();
 if(accountLock && !acct) throw new Error('Sign in required to lock a vault to your account.');
 const flags=(passphrase?1:0)|(accountLock?2:0);
 const cleanProj=sanitizeVaultData(project);
 const canonicalJson=JSON.stringify(cleanProj);
 const checksum=await sha256Hex(new TextEncoder().encode(canonicalJson));
 const envelope={v:CMVT_VER,app:'CivilMate-India',exportedAt:new Date().toISOString(),exportedBy:acct,checksum,project:cleanProj};
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const header=new Uint8Array(CMVT_HDR_LEN);
 header.set(CMVT_MAGIC,0); header[4]=CMVT_VER; header[5]=flags;
 header.set(salt,6); header.set(iv,22);
 const key=await deriveVaultKey(salt,flags,passphrase,acct);
 const plain=new TextEncoder().encode(JSON.stringify(envelope));
 const cipherBuf=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},key,plain);
 const cipher=new Uint8Array(cipherBuf);
 const out=new Uint8Array(CMVT_HDR_LEN+cipher.length);
 out.set(header,0); out.set(cipher,CMVT_HDR_LEN);
 return out;
}
function normalizeRestoredProject(raw){
 if(!raw||typeof raw!=='object'||!raw.meta||typeof raw.meta!=='object') throw new Error('INVALID_SCHEMA');
 const np=sanitizeVaultData(raw);
 np.id='proj_'+Date.now();
 np.meta={work:String(np.meta.work||'Restored Project'),...np.meta};
 np.rce=np.rce&&typeof np.rce==='object'?np.rce:{ext:{storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'},items:[],charges:defRceCharges()};
 if(!np.rce.ext) np.rce.ext={storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'};
 if(!Array.isArray(np.rce.items)) np.rce.items=[];
 if(!Array.isArray(np.rce.charges)) np.rce.charges=defRceCharges();
 np.estimate=np.estimate&&typeof np.estimate==='object'?np.estimate:{hsrCharges:defDeHsrCharges(),nsCharges:defDeNsCharges(),components:[]};
 if(!Array.isArray(np.estimate.components)) np.estimate.components=[];
 if(!np.estimate.hsrCharges) np.estimate.hsrCharges=defDeHsrCharges();
 if(!np.estimate.nsCharges) np.estimate.nsCharges=defDeNsCharges();
 np.bill=np.bill&&typeof np.bill==='object'?np.bill:defBillState(false);
 if(!Array.isArray(np.bill.items)) np.bill.items=[];
 np.dnit=np.dnit&&typeof np.dnit==='object'?{...defDnitState(),...np.dnit,items:Array.isArray(np.dnit.items)?np.dnit.items:[]}:defDnitState();
 np.variations=Array.isArray(np.variations)?np.variations.map((v,vi)=>({...defVariationState(vi+1),...v,items:Array.isArray(v?.items)?v.items:[]})):[];
 np.activeVarIdx=Math.max(0,Math.min(np.activeVarIdx||0,Math.max(0,np.variations.length-1)));
 if(np.activeBillTab!=='dnit'&&np.activeBillTab!=='variation'&&np.activeBillTab!=='bill') np.activeBillTab=(np.dnit.items.length||!np.bill.items.length)?'dnit':'bill';
 if(np.activeBillTab==='variation'&&!np.variations.length) np.activeBillTab='dnit';
 if(Array.isArray(np.bills)&&np.bills.length){
  np.bills=np.bills.map(b=>({...defBillState(false),...b,items:Array.isArray(b?.items)?b.items:[]}));
  const bi=Math.max(0,Math.min(np.activeBillIdx||0,np.bills.length-1));
  np.activeBillIdx=bi; np.bill=np.bills[bi];
 } else {
  np.bill={...defBillState(false),...np.bill};
  np.bills=[np.bill]; np.activeBillIdx=0;
 }
 return np;
}
async function decryptProjectVault(arrayBuffer,{passphrase='',accountEmail=''}={}){
 if(!crypto?.subtle) throw new Error('Web Crypto API is unavailable in this browser context.');
 const bytes=arrayBuffer instanceof Uint8Array?arrayBuffer:new Uint8Array(arrayBuffer||0);
 if(bytes.byteLength<CMVT_HDR_LEN+16) throw new Error('NOT_VAULT');
 for(let i=0;i<4;i++){if(bytes[i]!==CMVT_MAGIC[i]) throw new Error('NOT_VAULT');}
 if(bytes[4]!==CMVT_VER) throw new Error('NOT_VAULT');
 const flags=bytes[5], salt=bytes.slice(6,22), iv=bytes.slice(22,34), header=bytes.slice(0,CMVT_HDR_LEN), cipher=bytes.slice(CMVT_HDR_LEN);
 if((flags&1)&&!passphrase) throw new Error('NEED_PASS');
 const acct=String(accountEmail||'').trim().toLowerCase();
 if((flags&2)&&!acct) throw new Error('NEED_ACCOUNT');
 const key=await deriveVaultKey(salt,flags,passphrase,acct);
 let plainBuf;
 try{
  plainBuf=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:header},key,cipher);
 }catch(_){
  throw new Error((flags&1)?'BAD_PASS_OR_TAMPERED':((flags&2)?'WRONG_ACCOUNT_OR_TAMPERED':'TAMPERED'));
 }
 let env;
 try{env=JSON.parse(new TextDecoder().decode(plainBuf));}catch(_){throw new Error('TAMPERED');}
 if(!env||env.app!=='CivilMate-India'||!env.project||typeof env.project!=='object') throw new Error('TAMPERED');
 const expectedSum=await sha256Hex(new TextEncoder().encode(JSON.stringify(env.project)));
 if(env.checksum!==expectedSum) throw new Error('TAMPERED');
 return normalizeRestoredProject(env.project);
}
window.CivilMateVault={encryptProjectVault,decryptProjectVault};

let vaultExportProjId=null, pendingVaultImport=null;
window.backupProject=id=>{
 const p=PROJECTS.find(x=>x.id===id); if(!p)return;
 vaultExportProjId=id;
 $('veProjName').textContent=p.meta?.work||'Untitled Work';
 const email=sbSession?.user?.email||'';
 $('veAccountLock').checked=false;
 $('veAccountLock').disabled=!email;
 $('veAccountEmail').textContent=email?`Only ${email} can decrypt this vault file.`:'Sign in to enable account-bound locking.';
 $('veUsePass').checked=false;
 $('vePassWrap').style.display='none';
 $('vePass1').value=''; $('vePass2').value=''; $('veShowPass').checked=false;
 $('vePass1').type='password'; $('vePass2').type='password';
 $('veErr').style.display='none';
 $('vaultExportModal').classList.add('open');
};
$('veUsePass')?.addEventListener('change',e=>{
 $('vePassWrap').style.display=e.target.checked?'grid':'none';
 $('veErr').style.display='none';
 if(e.target.checked) setTimeout(()=>$('vePass1')?.focus(),30);
});
$('veShowPass')?.addEventListener('change',e=>{
 const tp=e.target.checked?'text':'password';
 $('vePass1').type=tp; $('vePass2').type=tp;
});
$('btnVeDownload')?.addEventListener('click',async()=>{
 const p=PROJECTS.find(x=>x.id===vaultExportProjId); if(!p)return;
 const errEl=$('veErr'), usePass=$('veUsePass').checked, acctLock=$('veAccountLock').checked;
 errEl.style.display='none';
 let pw='';
 if(usePass){
  pw=$('vePass1').value;
  if(pw.length<6){errEl.textContent='Passphrase must be at least 6 characters.';errEl.style.display='block';$('vePass1').focus();return;}
  if(pw!==$('vePass2').value){errEl.textContent='Passphrases do not match.';errEl.style.display='block';$('vePass2').focus();return;}
 }
 const btn=$('btnVeDownload'), oldHtml=btn.innerHTML;
 btn.disabled=true; btn.textContent='Encrypting...';
 try{
  const bin=await encryptProjectVault(p,{passphrase:pw,accountLock:acctLock,accountEmail:sbSession?.user?.email||''});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([bin],{type:'application/octet-stream'}));
  a.download=(p.meta?.work||'project').replace(/[^a-z0-9_-]/gi,'_')+'.civilmate';
  a.click();
  $('vaultExportModal').classList.remove('open');
  toast('Encrypted .civilmate vault downloaded!');
 }catch(err){
  errEl.textContent=err.message||'Encryption failed'; errEl.style.display='block';
 }finally{btn.disabled=false; btn.innerHTML=oldHtml;}
});
function describeVaultErr(err){
 const code=err?.message||'';
 if(code==='NOT_VAULT') return 'Invalid or unencrypted file. Only encrypted .civilmate vaults are supported.';
 if(code==='NEED_ACCOUNT') return 'This vault is locked to a CivilMate account. Sign in to decrypt.';
 if(code==='WRONG_ACCOUNT_OR_TAMPERED') return 'Cannot decrypt: file belongs to another CivilMate account or was tampered with.';
 if(code==='BAD_PASS_OR_TAMPERED') return 'Incorrect passphrase or tampered vault file.';
 if(code==='TAMPERED') return 'Tamper check failed! This .civilmate file appears corrupted or modified.';
 if(code==='INVALID_SCHEMA') return 'Vault decrypted, but project structure is invalid.';
 return 'Could not import vault file.';
}
function finalizeVaultRestore(p){
 PROJECTS.unshift(p); ACTIVE_ID=p.id;
 saveProjectsLocal(); renderAll();
 toast(`Encrypted vault restored: ${p.meta?.work||'Project'}`);
}
$('importBackupInput').onchange=async e=>{
 const f=e.target.files?.[0];
 e.target.value='';
 if(!f)return;
 let buf=null;
 try{
  buf=await f.arrayBuffer();
  const proj=await decryptProjectVault(buf,{accountEmail:sbSession?.user?.email||''});
  finalizeVaultRestore(proj);
 }catch(err){
  if(err?.message==='NEED_PASS'&&buf){
   pendingVaultImport={buf,name:f.name};
   $('vpFileName').textContent=`File: ${f.name}`;
   $('vpPassInput').value=''; $('vpErr').style.display='none';
   $('vaultPassModal').classList.add('open');
   setTimeout(()=>$('vpPassInput')?.focus(),40);
   return;
  }
  toast(describeVaultErr(err));
 }
};
$('vpForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 if(!pendingVaultImport)return;
 const pw=$('vpPassInput').value, errEl=$('vpErr');
 if(!pw){errEl.textContent='Enter the vault passphrase.';errEl.style.display='block';return;}
 errEl.style.display='none';
 const btn=$('btnVpUnlock'), oldHtml=btn.innerHTML;
 btn.disabled=true; btn.textContent='Decrypting...';
 try{
  const proj=await decryptProjectVault(pendingVaultImport.buf,{passphrase:pw,accountEmail:sbSession?.user?.email||''});
  pendingVaultImport=null;
  $('vaultPassModal').classList.remove('open');
  finalizeVaultRestore(proj);
 }catch(err){
  errEl.textContent=describeVaultErr(err); errEl.style.display='block';
  $('vpPassInput').select();
 }finally{btn.disabled=false; btn.innerHTML=oldHtml;}
});

let editProjId=null;
window.openProjModal=id=>{
 editProjId=id||null; const m=id?PROJECTS.find(x=>x.id===id).meta:{...PREFS,work:'',loc:'',tehsil:'',district:'',date:new Date().toISOString().slice(0,10)};
 ['work','area','date','loc','tehsil','district','dept','circle','division','subdiv','office'].forEach(k=>$('pm'+k[0].toUpperCase()+k.slice(1)).value=m[k]||'');
 $('pmOptDetails').open=false;
 $('projModal').classList.add('open');
 setTimeout(()=>{try{$('pmWork').focus();$('pmWork').select();}catch(_){}},30);
};
function saveProjModal(targetView){
 const meta={};['work','area','date','loc','tehsil','district','dept','circle','division','subdiv','office'].forEach(k=>meta[k]=$('pm'+k[0].toUpperCase()+k.slice(1)).value.trim());
 meta.work=meta.work||'Untitled Work';
 if(editProjId) PROJECTS.find(x=>x.id===editProjId).meta=meta;
 else{const np={id:'proj_'+Date.now(),meta,rce:{ext:{storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'},items:[],charges:defRceCharges()},estimate:{hsrCharges:defDeHsrCharges(),nsCharges:defDeNsCharges(),components:[]},dnit:defDnitState(),variations:[],activeVarIdx:0,bill:defBillState(),activeBillTab:'dnit'};PROJECTS.unshift(np);ACTIVE_ID=np.id;}
 $('projModal').classList.remove('open');
 if(targetView==='rce'){switchView('rce');toast('Project saved — ready for Rough Cost (PAR)!');}
 else if(targetView==='estimate'){switchView('estimate');toast('Project saved — ready to add items!');}
 else{renderAll();toast('Project folder saved!');}
}
$('btnNewProjectModal').onclick=()=>openProjModal(null);
$('pmSaveBtn').onclick=()=>saveProjModal(null);
$('pmSaveRceBtn').onclick=()=>saveProjModal('rce');
$('pmSaveOpenBtn').onclick=()=>saveProjModal('estimate');

// Shared Safe Formula Evaluator
function evalExpr(expr,vals){
 const clean=String(expr||'A').replace(/[^0-9A-Za-z+\-*/().\s]/g,'').trim()||'A';
 const rep=clean.replace(/\b(BLDG|A1|A2|[A-Z])\b/gi,m=>vals[m.toUpperCase()]!==undefined?`(${+vals[m.toUpperCase()]||0})`:'0');
 if(/[^0-9+\-*/().\s]/.test(rep))return 0;
 try{const v=Function('"use strict";return ('+rep+')')();return Number.isFinite(v)?v:0;}catch(_){return 0;}
}

// RCE Engine (Full Haryana PWD B&R PAR + GF/All-Floor Extras + E.I. + A/B/C Charges)
const upStep=x=>Math.ceil(+Number(x||0).toFixed(6));
function rceExtras(e){
 const gf=[],all=[];
 const storeys=+(e?.storeys||1), height=+(e?.height||3.6), depth=+(e?.depth||1.2), sbc=+(e?.sbc||0), fire=+(e?.fire||0);
 const storeyExtra=storeys>3?(storeys-3)*800:0;
 if(storeyExtra>0)gf.push([`>3 storeys excl. Mumty (${storeys-3}×800 GF)`,storeyExtra]);
 if(e?.raft)gf.push(['Raft foundation (GF)',4200]);
 if(e?.pile)gf.push(['Pile foundation (GF)',13000]);
 if(e?.sulph)gf.push(['Sulphate / chloride prone (GF)',300]);
 if(sbc>0)gf.push(['Low SBC <10 T/sqm (GF)',sbc]);
 if(depth>1.2){const st=upStep((depth-1.2)/0.3);gf.push([`Deeper foundation ${depth}m (${st}×0.3m @ ₹125 GF)`,st*125]);}
 if(fire>0)all.push(['Fire fighting system',fire]);
 if(height>3.6){const st=upStep((height-3.6)/0.3);all.push([`Floor height ${height}m (${st}×0.3m @ ₹300)`,st*300]);}
 if(e?.heavy)all.push(['Heavy load (700–1200 kg/sqm)',1800]);
 return{gf,all,storeyExtra,gfAdd:gf.reduce((s,x)=>s+x[1],0),allAdd:all.reduce((s,x)=>s+x[1],0)};
}
function calcRce(p){
 if(!p)return{R:[],T:[],sub:0,bldgCost:0,grand:0,taxInfo:[],vals:{A:0,BLDG:0},ex:{gfAdd:0,allAdd:0,storeyExtra:0,gf:[],all:[]},itemStats:[]};
 const ex=rceExtras(p.rce.ext), R=[], itemStats=[]; let sub=0, bldgCost=0;
 const phBaseMode=p.rce.ext?.phBase==='civil'?'civil':'base';
 p.rce.items.forEach((it,i)=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0], rate=it.rate!==''&&it.rate!=null?+it.rate:c.r, nm=it.d||c.n;
  if(c.k==='b'){
   const applyAll=it.applyAll!==undefined?!!it.applyAll:!c.noAll;
   const applyGf=it.applyGf!==undefined?!!it.applyGf:!c.noGf;
   const itemAllAdd=applyAll?ex.allAdd:0;
   const itemGfRate=applyGf?(it.cat==='lb'?Math.max(0,ex.gfAdd-ex.storeyExtra):ex.gfAdd):0;
   const q=it.u==='sft'?(+it.q||0)*SQFT:(+it.q||0), baseCiv=q*rate, r=rate+itemAllAdd, a=q*r;
   let gfQ=0;
   if(itemGfRate>0){
    if(it.gf!==''&&it.gf!=null&&+it.gf>=0) gfQ=it.u==='sft'?(+it.gf*SQFT):+it.gf;
    else if(applyGf) gfQ=(p.rce.ext.storeys||1)>1?q/(p.rce.ext.storeys||1):q;
   }
   const gfA=gfQ*itemGfRate, civ=a+gfA; sub+=civ;
   let itemEi=0, eiActiveCount=0;
   R.push({sr:i+1,d:nm+(it.u==='sft'?` [${it.q} sft]`:'')+(itemAllAdd?` (incl. all-floor extras ₹${itemAllAdd}/sqm)`:''),q,u:'Sqm.',r,a});
   if(gfA>0)R.push({sr:'',d:'Add GF-only foundation extras',q:gfQ,u:'Sqm.',r:itemGfRate,a:gfA});
   const pkg=PAR_EI_PKGS[it.pk];
   if(pkg&&it.el)[...pkg.lines,...PAR_EI_CM].forEach(l=>{const e=it.el[l.c];if(!e||!e.on)return;const er=e.r!==''&&e.r!=null?+e.r:l.r,eq=l.b==='S'?q:(e.q===''||e.q==null?(l.b==='N'?1:0):+e.q),ea=eq*er;sub+=ea;itemEi+=ea;eiActiveCount++;R.push({sr:'',d:'Add E.I.: '+l.l,q:eq,u:RCE_EI_U[l.b]||l.b,r:er,a:ea});});
   (it.customEl||[]).forEach(ce=>{if(!ce||!ce.on)return;const eq=+ce.q||0,er=+ce.r||0,ea=eq*er;sub+=ea;itemEi+=ea;eiActiveCount++;R.push({sr:'',d:'Add E.I.: '+(ce.l||'Custom E.I.'),q:eq,u:ce.u||'Nos.',r:er,a:ea});});
   const pi=it.phI!==''&&it.phI!=null?+it.phI:c.ph, pe=it.phE!==''&&it.phE!=null?+it.phE:(p.meta.area==='rural'?c.er:c.eu);
   let pha=0;
   if(pi+pe>0){
    const phBaseAmt=phBaseMode==='civil'?civ:baseCiv;
    pha=phBaseAmt*(pi+pe)/100; sub+=pha;
    R.push({sr:'',d:`Add P.H. (${pi}% Int + ${pe}% Ext on ${phBaseMode==='civil'?'civil cost':'base plinth'})`,q:'',u:'',r:'',a:pha});
   }
   bldgCost+=civ+itemEi+pha;
   itemStats[i]={civ,itemEi,pha,total:civ+itemEi+pha,eiActiveCount};
  } else if(c.k==='a'){
   const raw=(it.n!=null&&it.l!=null&&it.l!=='')?(+it.n||1)*(+it.l||0)*(+it.b||1):(+it.q||0);
   const s=it.u==='sft'?raw*SQFT:raw, a=s*rate; sub+=a;
   R.push({sr:i+1,d:nm+(it.u==='sft'?` [${f2(raw)} sft]`:''),q:s,u:'Sqm.',r:rate,a});
   itemStats[i]={total:a};
  } else if(c.k==='l'){
   const raw=(it.n!=null&&it.l!=null&&it.l!=='')?((+it.n||1)*(+it.l||0)-(+it.ded||0)):(+it.q||0);
   const m=it.u==='rft'?raw*FT:raw, a=m*rate; sub+=a;
   R.push({sr:i+1,d:nm+(it.u==='rft'?` [${f2(raw)} rft]`:''),q:m,u:'Rmt',r:rate,a});
   itemStats[i]={total:a};
  } else if(c.k==='ls'){
   const n=(it.n!==''&&it.n!=null)?(+it.n||0):1, a=n*rate; sub+=a;
   R.push({sr:i+1,d:nm,q:n,u:'L.S.',r:rate,a});
   itemStats[i]={total:a};
  } else {
   const q=(it.q!==''&&it.q!=null)?(+it.q||0):(+it.n||1)*(+it.l||1)*(+it.b||1)*(+it.h||1), a=q*rate; sub+=a;
   R.push({sr:i+1,d:nm,q,u:it.u||'unit',r:rate,a});
   itemStats[i]={total:a};
  }
 });
 const T=[]; let run=sub; T.push(['Sub-total (A)',sub]);
 const vals={A:sub,BLDG:bldgCost}; let code=66; const letters=['A'], taxInfo=[];
 (p.rce.charges||[]).forEach((ch,idx)=>{
  if(!ch.on){taxInfo[idx]={letter:'',amt:0,expr:''};return;}
  const letter=String.fromCharCode(code++), sign=ch.op==='-'?-1:1, verb=ch.op==='-'?'Less':'Add';
  if(ch.mode==='ls'){const amt=(+ch.pct||0)*sign;run+=amt;vals[letter]=amt;T.push([`${letter}. ${verb} ${ch.name} (Lump Sum)`,amt]);letters.push(letter);taxInfo[idx]={letter,amt,expr:'Lump Sum'};return;}
  const rawExpr=ch.autoRunning?letters.join(' + '):(ch.expr||'A'), baseAmt=evalExpr(rawExpr,vals), exprTxt=/[+\-*/]/.test(rawExpr)?`(${rawExpr})`:rawExpr;
  let pc=+ch.pct||0,mn=0,amt=0;
  if(ch.autoSlab&&(ch.pct===''||ch.pct==null)){
   [pc,mn]=baseAmt<=1e7?[1,0]:baseAmt<=5e7?[.75,1e5]:baseAmt<=2e8?[.5,3.75e5]:[.25,1e6];
   const useFl=ch.useSlabFloor!==false, pctAmt=baseAmt*pc/100, flHit=useFl&&mn>0&&pctAmt<mn;
   amt=(flHit?mn:pctAmt)*sign;
   const flTxt=flHit?` (PWD min floor ₹${f2(mn)})`:'';
   run+=amt;vals[letter]=amt;letters.push(letter);
   T.push([`${letter}. ${verb} ${ch.name} @ ${pc}% on ${exprTxt}${flTxt}`,amt]);
   taxInfo[idx]={letter,amt,expr:`${pc}% of ${exprTxt}${flHit?` → Min ₹${f2(mn)}`:''}`,pc,mn,floorHit:flHit};
   return;
  }
  amt=(baseAmt*pc/100)*sign;
  run+=amt;vals[letter]=amt;letters.push(letter);T.push([`${letter}. ${verb} ${ch.name} @ ${pc}% on ${exprTxt}`,amt]);taxInfo[idx]={letter,amt,expr:`${pc}% of ${exprTxt}`};
 });
 T.push([`Grand Total (${letters.join(' + ')})`,run,'gt']); T.push(['Say Rs.',f2(run/1e5)+' lakh','gt']);
 return{R,T,sub,bldgCost,grand:run,taxInfo,vals,ex,itemStats};
}
const RCE_EI_PRESETS=[
 {l:'Passenger Lift (8/10 Pass., up to 3 floors)',q:1,u:'Nos.',r:1400000},
 {l:'Fire Alarm System (Manual >15m)',q:1,u:'Nos.',r:300000},
 {l:'DG Set / Generator (15 kVA / General Office)',q:1,u:'Nos.',r:500000}
];
function getRceLiftExtraNeed(p, it){
 const storeys=+(p?.rce?.ext?.storeys||1);
 if(storeys<=3 || !it?.el) return {needed:0,current:0,liftQty:0};
 const liftCodes=['lift','lift2','bed'];
 let liftQty=0;
 liftCodes.forEach(c=>{const e=it.el[c];if(e&&e.on) liftQty+=(e.q===''||e.q==null)?1:(+e.q||0);});
 if(liftQty<=0) return {needed:0,current:0,liftQty:0};
 const needed=(storeys-3)*liftQty;
 const x=it.el.x_lfa;
 const current=(x&&x.on)?((x.q===''||x.q==null)?1:(+x.q||0)):0;
 return {needed,current,liftQty};
}
window.applyRceLiftExtra=(idx,qty)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 it.el=it.el||{};
 it.el.x_lfa={...(it.el.x_lfa||{}),on:true,q:qty};
 it.eiOpen=true;
 renderRce(); saveProjectsLocal(); renderProjects();
 toast(`Applied ${qty} lift extra floor-stop(s) @ ₹90,000!`);
};
window.moveRceItem=(idx,dir)=>{
 const p=curProj(); if(!p)return;
 const a=p.rce.items, ni=idx+dir;
 if(ni<0||ni>=a.length)return;
 [a[idx],a[ni]]=[a[ni],a[idx]];
 renderAll();
};
window.dupRceItem=idx=>{
 const p=curProj(); if(!p)return;
 const cp=JSON.parse(JSON.stringify(p.rce.items[idx]));
 p.rce.items.splice(idx+1,0,cp);
 renderAll(); toast('RCE item duplicated!');
};
window.quickAddRceStdCharge=kind=>{
 const p=curProj(); if(!p)return;
 p.rce.charges=p.rce.charges||[];
 const spec=kind==='land'
  ?{id:'land',on:true,name:'Landscaping',op:'+',mode:'pct',pct:1,autoRunning:false,expr:'BLDG'}
  :{id:'cons',on:true,name:'Consultancy Services',op:'+',mode:'pct',pct:1,autoRunning:false,expr:'BLDG'};
 const hit=p.rce.charges.find(ch=>ch.id===spec.id||new RegExp(spec.name,'i').test(ch.name||''));
 if(hit){hit.on=true;} else {p.rce.charges.unshift(spec);}
 renderAll(); toast(`Added ${spec.name} (1% of Building Cost)`);
};
window.toggleRceEl=(idx,c,field,val)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; it.el=it.el||{}; it.el[c]=it.el[c]||{};
 it.el[c][field]=val;
 if(field==='on'){
  it.eiOpen=true;
  renderRce(); saveProjectsLocal(); renderProjects();
 } else {
  updateRceComputedOnly();
 }
};
window.addRceCustomEl=(idx,presetIdx)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 it.customEl=it.customEl||[];
 const pr=presetIdx!=null?RCE_EI_PRESETS[presetIdx]:{l:'Custom E.I. Service',q:1,u:'Nos.',r:0};
 it.customEl.push({id:'cel_'+Date.now()+'_'+Math.random(),on:true,l:pr.l,q:pr.q,u:pr.u,r:pr.r});
 it.eiOpen=true;
 renderRce(); saveProjectsLocal(); renderProjects();
};
window.editRceCustomEl=(idx,ci,field,val)=>{
 const p=curProj(); if(!p)return;
 const ce=p.rce.items[idx]?.customEl?.[ci]; if(!ce)return;
 ce[field]=field==='on'?!!val:(field==='q'||field==='r'?(val===''?'':+val):val);
 updateRceComputedOnly();
};
window.delRceCustomEl=(idx,ci)=>{
 const p=curProj(); if(!p)return;
 p.rce.items[idx]?.customEl?.splice(ci,1);
 renderRce(); saveProjectsLocal(); renderProjects();
};
window.rceElBulk=(idx,mode)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx], pkg=PAR_EI_PKGS[it.pk]; if(!pkg)return;
 it.el=it.el||{};
 [...pkg.lines,...PAR_EI_CM].forEach(l=>{
  if(mode==='none') it.el[l.c]={on:false,q:'',r:''};
  else if(l.b==='S') it.el[l.c]={...(it.el[l.c]||{}),on:true};
 });
 it.eiOpen=true;
 renderRce(); saveProjectsLocal(); renderProjects();
};
function renderRceAttn(p){
 const w=$('rceAttnWrap'); if(!w||!p)return;
 const iss=getProjectIssues(p);
 if(!iss.rceItemCount){w.innerHTML='';return;}
 if(!iss.rceTotalCount){
  w.innerHTML='<span class="attn-pill ok" title="All RCE items have valid quantities, rates &amp; E.I. inputs"><span class="material-icons" style="font-size:14px;">check_circle</span> RCE Ready</span>';
  return;
 }
 const msgs=[];
 if(iss.rceZeroItems) msgs.push(`${iss.rceZeroItems} item(s) with 0 qty or ₹0 rate`);
 if(iss.rceMissingEiQty) msgs.push(`${iss.rceMissingEiQty} E.I. line(s) missing qty`);
 if(iss.rceNoEiPkg) msgs.push(`${iss.rceNoEiPkg} building(s) missing E.I. package`);
 if(iss.rceLbOver3) msgs.push(`${iss.rceLbOver3} load-bearing item(s) >3 storeys`);
 w.innerHTML=`<button type="button" class="attn-pill warn" onclick="$('rceItemsList').scrollIntoView({behavior:'smooth',block:'start'});toast('${esc(msgs.join(' • '))}');"><span class="material-icons" style="font-size:14px;">warning_amber</span> ${iss.rceTotalCount} alert${iss.rceTotalCount>1?'s':''}</button>`;
}
function syncRceGlobalMetaUI(p, r){
 const e=p.rce.ext||{};
 $('rceExSum').textContent=`All-floor: +₹${r.ex.allAdd}/sqm | GF-only: +₹${r.ex.gfAdd}/sqm GF`;
 if($('rceCondBadges')){
  const b=[];
  const st=+(e.storeys||1);
  if(st>1) b.push(`<span class="pill ${st>3?'pill-amber':'pill-blue'}" style="font-size:10.5px;">${st} Storeys${st>3?` (+₹${r.ex.storeyExtra} GF)`:''}</span>`);
  if(+e.fire) b.push(`<span class="pill pill-blue" style="font-size:10.5px;">Fire +₹${e.fire}</span>`);
  if((+e.height||3.6)>3.6) b.push(`<span class="pill pill-blue" style="font-size:10.5px;">Ht ${e.height}m</span>`);
  if((+e.depth||1.2)>1.2) b.push(`<span class="pill pill-blue" style="font-size:10.5px;">Depth ${e.depth}m</span>`);
  if(e.raft) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Raft +₹4200 GF</span>');
  if(e.pile) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Pile +₹13000 GF</span>');
  if(e.sulph) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Sulphate +₹300 GF</span>');
  if(+e.sbc>0) b.push(`<span class="pill pill-amber" style="font-size:10.5px;">Low SBC +₹${e.sbc} GF</span>`);
  if(e.heavy) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Heavy Load +₹1800</span>');
  $('rceCondBadges').innerHTML=b.length?b.join(''):'<span class="pill pill-gray" style="font-size:10.5px;">Normal Site (≤3 Storeys)</span>';
 }
 const warns=[];
 if((+e.storeys||1)>3 && (p.rce.items||[]).some(i=>i.cat==='lb')) warns.push('Load-bearing rate (Sr. 11) is valid up to 3 storeys only — switch to an RCC framed category for taller buildings.');
 if(e.raft&&e.pile) warns.push('Both Raft and Pile foundations are selected — normally only one foundation extra applies.');
 if((+e.storeys||1)>3 && !(+e.fire||0)) warns.push('Building exceeds 3 storeys: verify if Fire Fighting provision is required.');
 if((+e.depth||1.2)>1.2 && (e.raft||e.pile)) warns.push('Deeper foundation extra is active alongside Raft/Pile foundation.');
 (p.rce.items||[]).forEach((it,idx)=>{
  const le=getRceLiftExtraNeed(p,it);
  if(le.needed>le.current) warns.push(`Item #${idx+1}: Building has ${e.storeys} storeys with ${le.liftQty} lift(s) — add ${le.needed} extra floor-stop(s) @ ₹90,000 in E.I. drawer.`);
 });
 if($('rceWarn')){
  $('rceWarn').style.display=warns.length?'block':'none';
  $('rceWarn').innerHTML=warns.map(w=>`<div>⚠ ${esc(w)}</div>`).join('');
 }
}
function renderRceChargeQuickBar(p){
 const qb=$('rceChargeQuickBar'); if(!qb||!p)return;
 const charges=p.rce.charges||[];
 const hasLand=charges.some(c=>c.id==='land'||/landscap/i.test(c.name||''));
 const hasCons=charges.some(c=>c.id==='cons'||/consult/i.test(c.name||''));
 const btns=[];
 if(!hasLand) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('land')">+ Landscaping (1% BLDG)</button>`);
 if(!hasCons) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('cons')">+ Consultancy (1% BLDG)</button>`);
 qb.style.display=btns.length?'flex':'none';
 qb.innerHTML=btns.length?`<span class="mu" style="font-size:11.5px;">PWD Std. Extras (Sr. 16–17):</span>${btns.join('')}`:'';
}
function updateRceComputedOnly(){
 const p=curProj(); if(!p)return;
 const r=calcRce(p);
 setKpiAmt('rceKpiSub',r.sub);
 setKpiAmt('rceKpiGrand',r.grand);
 renderRceAttn(p);
 $('rceTaxRef').textContent=`(A: ₹${f2(r.sub)} • Building: ₹${f2(r.bldgCost)})`;
 syncRceGlobalMetaUI(p, r);
 (p.rce.items||[]).forEach((it,i)=>{
  const st=r.itemStats?.[i]; if(!st)return;
  const ce=document.querySelector(`[data-rcecost="${i}"]`);
  if(ce){
   ce.textContent=st.civ!==undefined?`Civil ₹${fmtCompactRs(st.civ).replace('₹','')} + PH ₹${fmtCompactRs(st.pha).replace('₹','')} + EI ₹${fmtCompactRs(st.itemEi).replace('₹','')} = ${fmtCompactRs(st.total)}`:fmtCompactRs(st.total);
   ce.title=`Exact Item Total: ₹${f2(st.total)}`;
  }
  const se=document.querySelector(`[data-rceeisum="${i}"]`);
  if(se) se.textContent=st.eiActiveCount?`${st.eiActiveCount} active • ₹${f2(st.itemEi)}`:'None selected';
 });
 $('rceTaxRows').innerHTML=renderChargeCards(p.rce.charges,r.taxInfo,'rce');
 renderRceChargeQuickBar(p);
 $('rceAbstractOut').innerHTML=`<table class="std"><thead><tr><th>S.No.</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>`+
  r.R.map(x=>`<tr><td>${x.sr}</td><td>${esc(x.d)}</td><td>${x.u}</td><td class="r mono">${x.q===''?'':f2(x.q)}</td><td class="r mono">${x.r===''?'':f2(x.r)}</td><td class="r mono">${f2(x.a)}</td></tr>`).join('')+
  r.T.map(t=>`<tr class="tot ${t[2]||''}"><td></td><td colspan="4">${esc(t[0])}</td><td class="r mono">${typeof t[1]==='number'?f2(t[1]):t[1]}</td></tr>`).join('')+'</tbody></table>';
 saveProjectsLocal();
 renderProjects();
}
function renderRce(){
 const p=curProj();if(!p)return;
 const r=calcRce(p);
 setKpiAmt('rceKpiSub',r.sub); setKpiAmt('rceKpiGrand',r.grand); renderRceAttn(p); $('rceTaxRef').textContent=`(A: ₹${f2(r.sub)} • Building: ₹${f2(r.bldgCost)})`;
 const e=p.rce.ext; $('rceStoreys').value=e.storeys;$('rceFire').value=String(e.fire??'0');syncSearchableSelect($('rceFire'));$('rceHeight').value=e.height;$('rceDepth').value=e.depth;$('rceSbc').value=e.sbc;if($('rcePhBase'))$('rcePhBase').value=e.phBase||'base';$('rceRaft').checked=e.raft;$('rcePile').checked=e.pile;$('rceSulph').checked=e.sulph;$('rceHeavy').checked=e.heavy;
 syncRceGlobalMetaUI(p, r);
 const civGrpMap=new Map(); PAR_CIVIL.forEach(x=>{if(!civGrpMap.has(x.g))civGrpMap.set(x.g,[]);civGrpMap.get(x.g).push(x);});
 const eiGrpMap=new Map(); Object.values(PAR_EI_PKGS).forEach(pk=>{if(!eiGrpMap.has(pk.g))eiGrpMap.set(pk.g,[]);eiGrpMap.get(pk.g).push(pk);});
 $('rceItemsList').innerHTML=p.rce.items.map((it,i)=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  const st=r.itemStats?.[i]||{total:0,civ:0,pha:0,itemEi:0,eiActiveCount:0};
  const catOpts=[...civGrpMap.entries()].map(([g,arr])=>`<optgroup label="${esc(g)}">${arr.map(x=>`<option value="${x.id}" ${x.id===it.cat?'selected':''}>${esc(x.n)} (₹${x.r}/${x.u})</option>`).join('')}</optgroup>`).join('');
  const eiOpts=[...eiGrpMap.entries()].map(([g,arr])=>`<optgroup label="${esc(g)}">${arr.map(pk=>`<option value="${pk.id}" ${pk.id===it.pk?'selected':''}>${esc(pk.n)}</option>`).join('')}</optgroup>`).join('');
  const pkg=PAR_EI_PKGS[it.pk], custEls=it.customEl||[];
  const liftExtra=getRceLiftExtraNeed(p, it);
  const customEiRows=custEls.map((ce,ci)=>`<tr><td class="c"><input type="checkbox" ${ce.on?'checked':''} onchange="editRceCustomEl(${i},${ci},'on',this.checked)"></td><td><input value="${esc(ce.l||'')}" oninput="editRceCustomEl(${i},${ci},'l',this.value)" style="padding:2px 5px;font-size:11px;"></td><td><input type="number" step="any" value="${esc(ce.q??1)}" oninput="editRceCustomEl(${i},${ci},'q',this.value)" style="padding:2px 5px;font-size:11px;"></td><td><input value="${esc(ce.u||'Nos.')}" oninput="editRceCustomEl(${i},${ci},'u',this.value)" style="padding:2px 5px;font-size:11px;"></td><td><div style="display:flex;gap:3px;align-items:center;"><input type="number" step="any" value="${esc(ce.r??0)}" oninput="editRceCustomEl(${i},${ci},'r',this.value)" style="padding:2px 5px;font-size:11px;text-align:right;"><button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;font-size:10.5px;" onclick="delRceCustomEl(${i},${ci})" title="Remove line">×</button></div></td></tr>`).join('');
  const eiRowsHtml=pkg?[...pkg.lines,...PAR_EI_CM].map(l=>{
   const elv=(it.el&&it.el[l.c])||{};
   const needQty=['A','B','K','T','H'].includes(l.b)&&elv.on&&(!elv.q||+elv.q<=0);
   const eiMeasCnt=(elv.meas||[]).length, eiHasMeas=eiMeasCnt>0;
   const hintMap={K:'KW',A:'Area (sqm)',B:'Beds',T:'TR',H:'HP',N:1};
   const qtyHtml=l.b==='S'
    ?'<span class="mu">plinth</span>'
    :(l.b==='A'
      ?`<div style="display:flex;align-items:center;gap:3px;"><button type="button" class="btn-icon ${eiHasMeas?'meas-on':''}" style="width:24px;height:24px;flex-shrink:0;" onclick="openMeasModal('rce_ei',${i},0,'${l.c}')" title="Measure ${esc(l.l)}"><span class="material-icons" style="font-size:13px;">straighten</span><span class="cnt-dot">${eiMeasCnt}</span></button><input type="number" step="any" value="${esc(elv.q??'')}" placeholder="Area" ${eiHasMeas?'readonly':''} oninput="toggleRceEl(${i},'${l.c}','q',this.value)" style="padding:2px 5px;font-size:11px;${eiHasMeas?'background:#eff6ff;color:var(--primary);font-weight:700;':(needQty?'border-color:#f59e0b;background:#fffbeb;':'')}"></div>`
      :`<input type="number" step="any" value="${esc(elv.q??'')}" placeholder="${hintMap[l.b]??'0'}" oninput="toggleRceEl(${i},'${l.c}','q',this.value)" style="padding:2px 5px;font-size:11px;${needQty?'border-color:#f59e0b;background:#fffbeb;':''}">`);
   return `<tr><td class="c"><input type="checkbox" ${elv.on?'checked':''} onchange="toggleRceEl(${i},'${l.c}','on',this.checked)"></td><td>${esc(l.l)}${needQty?` <span style="color:var(--warning);font-size:10px;font-weight:700;">(enter ${hintMap[l.b]||'qty'})</span>`:''}</td><td>${qtyHtml}</td><td>${RCE_EI_U[l.b]||l.b}</td><td><input type="number" step="any" value="${esc(elv.r??'')}" placeholder="${l.r}" oninput="toggleRceEl(${i},'${l.c}','r',this.value)" style="padding:2px 5px;font-size:11px;text-align:right;"></td></tr>`;
  }).join(''):'';
  const liftWarnBanner=liftExtra.needed>liftExtra.current?`<div style="margin-top:6px;padding:6px 10px;border-radius:6px;background:#fffbeb;border:1px solid #fde68a;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:#92400e;"><span><b>Lift >3 Floors:</b> ${e.storeys} storeys × ${liftExtra.liftQty} lift(s) = <b>${liftExtra.needed}</b> additional floor-stop(s) @ ₹90,000/stop.</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="applyRceLiftExtra(${i},${liftExtra.needed})">Apply +${liftExtra.needed} Stops</button></div>`:'';
  const elBlockHtml=c.k==='b'?`<details style="margin-top:8px; border-top:1px dashed var(--border); padding-top:6px;" ${it.eiOpen?'open':''} ontoggle="if(curProj()?.rce?.items[${i}])curProj().rce.items[${i}].eiOpen=this.open;"><summary style="cursor:pointer; font-size:12px; font-weight:600; color:var(--primary); display:flex; align-items:center; justify-content:space-between; gap:8px;"><span>Electrical (E.I.) Services ${pkg?`(${esc(pkg.n)})`:'(Custom / None)'}</span><span class="pill ${st.eiActiveCount?'pill-blue':'pill-gray'}" style="font-size:10.5px;font-weight:600;" data-rceeisum="${i}">${st.eiActiveCount?`${st.eiActiveCount} active • ₹${f2(st.itemEi)}`:'None selected'}</span></summary><div class="grid" style="margin-top:6px; grid-template-columns:1fr auto auto; align-items:end; gap:8px;"><label class="fld">E.I. Package<select data-rcei="${i}" data-rcef="pk"><option value="">None</option>${eiOpts}</select></label>${pkg?`<button type="button" class="btn btn-soft btn-sm" onclick="rceElBulk(${i},'std')">Tick all per-sqm</button><button type="button" class="btn btn-ghost btn-sm" onclick="rceElBulk(${i},'none')">Clear all</button>`:''}</div>${liftWarnBanner}${(pkg||custEls.length)?`<div style="max-height:220px; overflow-y:auto; margin-top:6px; border:1px solid var(--border); border-radius:6px; background:#fff;"><table class="std" style="font-size:11.5px;"><thead><tr><th style="width:28px;"></th><th>Service</th><th style="width:118px;">Qty</th><th style="width:58px;">Unit</th><th style="width:108px;">Rate (₹)</th></tr></thead><tbody>${eiRowsHtml}${customEiRows}</tbody></table></div>`:''}<div class="bar" style="margin-top:6px;gap:5px;"><span class="mu" style="font-size:11px;">Add E.I.:</span><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},0)">+ Lift</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},1)">+ Fire Alarm</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},2)">+ DG Set</button><button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},null)">+ Custom E.I. Line</button></div></details>`:'';
  const mLen=(it.meas||[]).length, hasMeas=mLen>0;
  const rceQtyHtml=(lbl,f)=>`<label class="fld">${lbl}<div style="display:flex;align-items:center;gap:4px;"><button type="button" class="btn-icon ${hasMeas?'meas-on':''}" style="width:28px;height:28px;flex-shrink:0;" onclick="openMeasModal('rce',0,0,${i})" title="Measure ${lbl}"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${mLen}</span></button><input type="number" step="any" data-rcei="${i}" data-rcef="${f}" value="${esc(it[f])}" ${hasMeas?'readonly style="background:#eff6ff;color:var(--primary);font-weight:700;"':''}></div></label>`;
  const unitOptsHtml=(c.k==='b'||c.k==='a')
   ?`<option value="sqm" ${it.u==='sqm'?'selected':''}>sqm</option><option value="sft" ${it.u==='sft'?'selected':''}>sft</option>`
   :(c.k==='l'
     ?`<option value="rmt" ${it.u==='rmt'?'selected':''}>rmt</option><option value="rft" ${it.u==='rft'?'selected':''}>rft</option>`
     :`<option value="unit" ${it.u==='unit'?'selected':''}>unit</option><option value="cum" ${it.u==='cum'?'selected':''}>cum</option><option value="sqm" ${it.u==='sqm'?'selected':''}>sqm</option><option value="rmt" ${it.u==='rmt'?'selected':''}>rmt</option>`);
  const applyAll=it.applyAll!==undefined?!!it.applyAll:!c.noAll;
  const applyGf=it.applyGf!==undefined?!!it.applyGf:!c.noGf;
  const gfPh=!applyGf?'0 (excl.)':((+e.storeys||1)>1?`auto (÷${e.storeys})`:'auto (= Area)');
  const dimFields=c.k==='b'
   ?`${rceQtyHtml('Area','q')}<label class="fld">GF Area (opt.)<input type="number" step="any" data-rcei="${i}" data-rcef="gf" value="${esc(it.gf)}" placeholder="${gfPh}"></label><label class="fld">Unit${hasMeas?' <span style="font-size:10px;color:var(--primary);">(sheet)</span>':''}<select data-rcei="${i}" data-rcef="u" ${hasMeas?'disabled title="Unit locked to metric from Measurement Sheet"':''}>${unitOptsHtml}</select></label><label class="fld">P.H. Int %<input type="number" step="0.1" data-rcei="${i}" data-rcef="phI" value="${esc(it.phI??'')}" placeholder="${c.ph}"></label><label class="fld">P.H. Ext %<input type="number" step="0.1" data-rcei="${i}" data-rcef="phE" value="${esc(it.phE??'')}" placeholder="${p.meta.area==='rural'?c.er:c.eu}"></label>`
   :(c.k==='ls'
     ?`<label class="fld">Nos.<input type="number" step="any" data-rcei="${i}" data-rcef="n" value="${esc(it.n??1)}"></label><label class="fld">Lump Sum Rate (₹)<input type="number" step="any" data-rcei="${i}" data-rcef="rate" value="${esc(it.rate??'')}" placeholder="0"></label>`
     :`${rceQtyHtml('Qty / L','q')}<label class="fld">Unit${hasMeas?' <span style="font-size:10px;color:var(--primary);">(sheet)</span>':''}<select data-rcei="${i}" data-rcef="u" ${hasMeas?'disabled title="Unit locked to metric from Measurement Sheet"':''}>${unitOptsHtml}</select></label>`);
  const costTxt=c.k==='b'?`Civil ₹${fmtCompactRs(st.civ).replace('₹','')} + PH ₹${fmtCompactRs(st.pha).replace('₹','')} + EI ₹${fmtCompactRs(st.itemEi).replace('₹','')} = ${fmtCompactRs(st.total)}`:fmtCompactRs(st.total);
  const scopeRowHtml=c.k==='b'?`<div class="bar" style="margin-top:6px;gap:10px;flex-wrap:wrap;justify-content:space-between;"><div class="bar" style="gap:8px;"><label class="ck" style="padding:2px 7px;font-size:11px;" title="Include All-Floor global extras (Fire fighting, Floor height, Heavy load)"><input type="checkbox" data-rcei="${i}" data-rcef="applyAll" ${applyAll?'checked':''}>Apply All-Floor Extras</label><label class="ck" style="padding:2px 7px;font-size:11px;" title="Include GF-only foundation extras (&gt;3 storeys, Raft, Pile, Sulphate, Depth, Low SBC)"><input type="checkbox" data-rcei="${i}" data-rcef="applyGf" ${applyGf?'checked':''}>Apply GF Extras</label></div>${it.cat==='lb'?'<span class="mu" style="font-size:11px;color:#b45309;">Load-bearing (Sr. 11, ≤3 storeys): enter P.H. Int/Ext % manually if plumbing applies.</span>':''}</div>`:'';
  return `<div class="card" style="padding:10px 12px; background:var(--surface-2); margin-bottom:8px;">
   <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
    <div style="display:flex;align-items:center;gap:7px;">
     <span class="sr-badge">#${i+1}</span>
     <span class="pill pill-blue" style="font-size:11px;" data-rcecost="${i}" title="Exact Item Total: ₹${f2(st.total)}">${costTxt}</span>
    </div>
    <div class="bar" style="gap:4px;">
     <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;" onclick="moveRceItem(${i},-1)" title="Move Up" ${i===0?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_upward</span></button>
     <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;" onclick="moveRceItem(${i},1)" title="Move Down" ${i===p.rce.items.length-1?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_downward</span></button>
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;" onclick="dupRceItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:14px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 8px;" onclick="curProj().rce.items.splice(${i},1);renderAll();">Delete</button>
    </div>
   </div>
   <div class="grid" style="grid-template-columns:2fr 1.5fr 110px; gap:8px; margin-bottom:8px;">
    <label class="fld">Category<select data-rcei="${i}" data-rcef="cat">${catOpts}</select></label>
    <label class="fld">Custom Description (opt.)<input data-rcei="${i}" data-rcef="d" value="${esc(it.d||'')}" placeholder="${esc(c.n)}"></label>
    ${c.k!=='ls'?`<label class="fld">Own Rate (₹)<input type="number" step="any" data-rcei="${i}" data-rcef="rate" value="${esc(it.rate??'')}" placeholder="${c.r}"></label>`:'<div></div>'}
   </div>
   <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(115px,1fr)); gap:8px;">${dimFields}</div>
   ${scopeRowHtml}
   ${elBlockHtml}
  </div>`;
 }).join('')||renderEmptyState({icon:'domain_add',title:'No Building or Site Items Yet',subtitle:'Add a Haryana PWD Plinth Area building, road, boundary wall, or pick a quick-add item below.',ctaLabel:'Add Building / Item',ctaOnclick:"$('btnRceAddItem').click()"});
 $('rceQuickBar').innerHTML='<span class="mu" style="font-size:11.5px;">Quick Add:</span>'+RCE_QUICK.map(q=>`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 8px;font-size:11.5px;" onclick="curProj().rce.items.push({cat:'ls',d:'${esc(q[0])}',n:1,q:1,u:'ls',rate:${q[1]},phI:'',phE:'',pk:'',eiOpen:false,el:{},customEl:[]});renderAll();">+ ${esc(q[0])}</button>`).join('');
 $('rceTaxRows').innerHTML=renderChargeCards(p.rce.charges,r.taxInfo,'rce');
 renderRceChargeQuickBar(p);
 $('rceAbstractOut').innerHTML=`<table class="std"><thead><tr><th>S.No.</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>`+
  r.R.map(x=>`<tr><td>${x.sr}</td><td>${esc(x.d)}</td><td>${x.u}</td><td class="r mono">${x.q===''?'':f2(x.q)}</td><td class="r mono">${x.r===''?'':f2(x.r)}</td><td class="r mono">${f2(x.a)}</td></tr>`).join('')+
  r.T.map(t=>`<tr class="tot ${t[2]||''}"><td></td><td colspan="4">${esc(t[0])}</td><td class="r mono">${typeof t[1]==='number'?f2(t[1]):t[1]}</td></tr>`).join('')+'</tbody></table>';
 upgradeAllSelects($('view-rce'));
}
$('btnRceAddItem').onclick=()=>{curProj().rce.items.push({cat:PAR_CIVIL[0].id,d:'',q:0,gf:'',n:1,u:'sqm',rate:'',phI:'',phE:'',pk:PAR_CIVIL[0].ei||'',eiOpen:false,el:{ei:{on:true,q:'',r:''}},customEl:[]});renderAll();};
$('btnRceAddTax').onclick=()=>openTaxModal('rce',-1);
$('btnRceRatesRef').onclick=()=>{renderRatesModal();$('ratesModal').classList.add('open');};
function printDocument(title, bodyHtml, orient='portrait', opts={}){
 const p=curProj(), m=p?.meta||{};
 const psz=opts.paperSize||PREFS.psz||'A4';
 const deptTxt=opts.dept!==undefined?opts.dept:(`${m.dept||'Haryana PWD (B&R)'}${m.division?' — '+m.division:''}`);
 const subTxt=opts.sub!==undefined?opts.sub:(`${m.work||'Estimate'}${m.loc?' • '+m.loc:''}${m.date?' • Date: '+fmtDMY(m.date):''}`);
 const hdr=`<div class="hdr"><h2>${esc(deptTxt)}</h2>${subTxt?`<div class="sub">${esc(subTxt)}</div>`:''}<h3>${esc(title)}</h3></div>`;
 const sigs=opts.hideSigs?'':`<div class="sigs"><div>${esc(PREFS.sig1d||'Junior Engineer')}</div><div>${esc(PREFS.sig2d||'Sub-Divisional Engineer')}</div><div>${esc(PREFS.sig3d||'Executive Engineer')}</div></div>`;
 const w=window.open('','_blank');
 if(w){
  w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title><style>
   @page{size:${psz} ${orient||'portrait'};margin:10mm;}
   body{font:9.5pt/1.38 "Roboto",Arial,sans-serif;color:#111;margin:0;padding:12px;}
   .hdr{text-align:center;border-bottom:2px solid #0b57d0;padding-bottom:8px;margin-bottom:10px;}
   .hdr h2{margin:0;font-size:13pt;text-transform:uppercase;}
   .hdr h3{margin:4px 0 0;font-size:11pt;color:#0b57d0;}
   .hdr .sub{font-size:8.5pt;color:#475569;margin-top:2px;}
   table{width:100%;border-collapse:collapse;font-size:8.6pt;margin-bottom:10px;}
   thead{display:table-header-group;} tr{page-break-inside:avoid;}
   th,td{border:1px solid #475569;padding:4px 6px;vertical-align:top;}
   th{background:#f1f5f9;font-weight:700;text-transform:uppercase;font-size:7.8pt;}
   .r{text-align:right}.c{text-align:center}.mono{font-family:"Roboto Mono",monospace;}
   .tot td{font-weight:700;background:#f1f5f9}.gt td{font-weight:700;background:#e8f0fe;color:#0b57d0;}
   .sub-tot td{font-weight:700;background:#f8fafc;color:#1e293b;}
   .pill{display:inline-block;padding:1px 5px;border-radius:4px;font-size:8pt;border:1px solid #cbd5e1;}
   .keep-together{page-break-inside:avoid;break-inside:avoid;}
   .sigs{display:flex;justify-content:space-between;margin-top:28px;font-size:9pt;font-weight:600;page-break-inside:avoid;}
   .sigs div{text-align:center;min-width:160px;border-top:1px solid #334155;padding-top:4px;}
   button{background:none;border:none;padding:0;font:inherit;color:inherit;}
   input{border:none;background:transparent;font:inherit;color:inherit;text-align:right;}
  </style></head><body>${hdr}${bodyHtml}${sigs}</body></html>`);
  w.document.close();
  setTimeout(()=>{try{w.focus();w.print();}catch(_){}},120);
  return;
 }
 $('printArea').innerHTML=`${hdr}${bodyHtml}${sigs}`;
 const oldTitle=document.title; document.title=title; window.print();
 setTimeout(()=>{document.title=oldTitle;},500);
}
function buildRceDocumentHtml(p, opts={}){
 const r=calcRce(p), m=p?.meta||{}, e=p?.rce?.ext||{};
 const incAbs=opts.incAbs!==false, incCond=opts.incCond!==false, incDoq=opts.incDoq!==false, incRules=!!opts.incRules;
 const parts=[];
 const offParts=[['Circle',m.circle],['Division',m.division],['Sub-Division',m.subdiv],['Office',m.office]].filter(x=>x[1]).map(x=>`<b>${x[0]}:</b> ${esc(x[1])}`);
 const siteParts=[['Location',m.loc],['Tehsil/Block',m.tehsil],['District',m.district],['Area',m.area==='urban'?'Urban':'Rural'],['Date',fmtDMY(m.date||'')]].filter(x=>x[1]).map(x=>`<b>${x[0]}:</b> ${esc(x[1])}`);
 if(offParts.length||siteParts.length){
  parts.push(`<div style="margin-bottom:8px;padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;font-size:8.5pt;line-height:1.45;">${offParts.length?`<div>${offParts.join(' • ')}</div>`:''}${siteParts.length?`<div>${siteParts.join(' • ')}</div>`:''}</div>`);
 }
 if(incCond){
  const condList=[...r.ex.all.map(x=>`${x[0]} (+₹${x[1]}/sqm All-floor)`),...r.ex.gf.map(x=>`${x[0]} (+₹${x[1]}/sqm GF)`)];
  parts.push(`<div style="margin:6px 0 10px;padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:8.5pt;"><b>Conditions Applied (${e.storeys||1} Storey${(e.storeys||1)>1?'s':''}, Floor Ht ${e.height||3.6}m, Depth ${e.depth||1.2}m, P.H. on ${e.phBase==='civil'?'Civil Cost':'Base Plinth'}):</b> ${condList.length?condList.map(esc).join(' • '):'Normal site conditions up to 3 storeys (no extra conditions applied).'}</div>`);
 }
 if(incAbs){
  const absTbl=`<table class="std"><thead><tr><th>S.No.</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>`+
   r.R.map(x=>`<tr><td class="c">${x.sr}</td><td>${esc(x.d)}</td><td class="c">${x.u}</td><td class="r mono">${x.q===''?'':f2(x.q)}</td><td class="r mono">${x.r===''?'':f2(x.r)}</td><td class="r mono">${f2(x.a)}</td></tr>`).join('')+
   r.T.map(t=>`<tr class="tot ${t[2]||''}"><td></td><td colspan="4">${esc(t[0])}</td><td class="r mono">${typeof t[1]==='number'?f2(t[1]):t[1]}</td></tr>`).join('')+'</tbody></table>';
  parts.push(absTbl);
  parts.push(`<div style="margin:8px 0;padding:8px 12px;border:1.5px solid #0b57d0;border-radius:6px;background:#eff6ff;display:flex;justify-content:space-between;font-weight:700;font-size:9.5pt;color:#0b57d0;"><span>GRAND TOTAL (ESTIMATED COST): ₹ ${f2(r.grand)}</span><span>SAY: ₹ ${f2(r.grand/1e5)} LAKH</span></div>`);
 }
 if(incDoq){
  const mRows=[];
  (p.rce.items||[]).forEach((it,idx)=>{
   const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
   if((it.meas||[]).length){
    mRows.push(`<tr style="background:#eef4ff;font-weight:600;"><td colspan="7">#${idx+1} ${esc(it.d||c.n)} (${esc(it.unitSys||'metric')})</td></tr>`);
    (it.meas||[]).forEach(rw=>mRows.push(`<tr><td>${esc(rw.desc||'—')}</td><td class="r mono">${fmtM3(rw.no)}</td><td class="r mono">${fmtM3(rw.l)}</td><td class="r mono">${fmtM3(rw.b)}</td><td class="r mono">${fmtM3(rw.h)}</td><td class="r mono">${fmtM3(rw.direct)}</td><td class="r mono"><b>${f3(rowMeasQty(rw,it.unitSys||'metric',null))}</b></td></tr>`));
   }
   const pkg=PAR_EI_PKGS[it.pk];
   if(pkg&&it.el){
    [...pkg.lines,...PAR_EI_CM].forEach(l=>{
     const ev=it.el[l.c];
     if(ev&&ev.on&&(ev.meas||[]).length){
      mRows.push(`<tr style="background:#f0fdf4;font-weight:600;"><td colspan="7">#${idx+1} E.I.: ${esc(l.l)} (${esc(ev.unitSys||'metric')})</td></tr>`);
      ev.meas.forEach(rw=>mRows.push(`<tr><td>${esc(rw.desc||'—')}</td><td class="r mono">${fmtM3(rw.no)}</td><td class="r mono">${fmtM3(rw.l)}</td><td class="r mono">${fmtM3(rw.b)}</td><td class="r mono">${fmtM3(rw.h)}</td><td class="r mono">${fmtM3(rw.direct)}</td><td class="r mono"><b>${f3(rowMeasQty(rw,ev.unitSys||'metric',null))}</b></td></tr>`));
     }
    });
   }
  });
  if(mRows.length){
   parts.push(`<h3 style="margin:12px 0 6px;font-size:10.5pt;color:#0b57d0;">RCE Detail of Measurements (DOQ)</h3><table class="std"><thead><tr><th>Description</th><th class="r">No.</th><th class="r">L</th><th class="r">B</th><th class="r">H</th><th class="r">Direct</th><th class="r">Net Metric Qty</th></tr></thead><tbody>${mRows.join('')}</tbody></table>`);
  }
 }
 const notes=(opts.notes||'').trim();
 if(notes){
  const nHtml=opts.notesMode==='para'
   ?notes.split(/\r?\n\s*\r?\n/).map(pr=>`<p style="margin:4px 0;font-size:8.8pt;">${esc(pr).replace(/\r?\n/g,'<br>')}</p>`).join('')
   :`<ol style="margin:4px 0;padding-left:18px;font-size:8.8pt;">${notes.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(l=>`<li>${esc(l)}</li>`).join('')}</ol>`;
  parts.push(`<div style="margin:10px 0;"><b style="font-size:9pt;">Note / Site-Specific Conditions:</b>${nHtml}</div>`);
 }
 if(incRules){
  parts.push(`<div style="margin:10px 0;"><b style="font-size:9pt;">Governing Civil Conditions (Memo No. 85806-85818/WI dt. 26.05.2021):</b><ol style="margin:4px 0 8px;padding-left:18px;font-size:8pt;line-height:1.45;">${PAR_CONDS.map(x=>`<li>${esc(x)}</li>`).join('')}</ol><b style="font-size:9pt;">Electrical (E.I.) Notes (Memo No. 97580-97594 dt. 11.06.2021):</b><ol style="margin:4px 0;padding-left:18px;font-size:8pt;line-height:1.45;">${PAR_EI_NOTES.map(x=>`<li>${esc(x)}</li>`).join('')}</ol></div>`);
 }
 parts.push(`<div style="margin-top:8px;padding:6px 9px;border-top:1px dashed #cbd5e1;font-size:8pt;color:#475569;"><div><b>Reference:</b> Haryana PWD (B&amp;R) Plinth Area Rates Memo No. 85806-85818/WI dt. 26.05.2021 (circulated vide 86808/WI dt. 27.05.2021) &amp; EIC (E,M&amp;H) Memo No. 97580-97594 dt. 11.06.2021.</div><div style="margin-top:3px;"><b>Disclaimer:</b> ${esc(PAR_DISCLAIMER)}</div></div>`);
 return parts.join('');
}
let rcePrtNotesMode='list';
$('rcePrtNotesMode')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-nmode]'); if(!b)return;
 rcePrtNotesMode=b.dataset.nmode;
 $('rcePrtNotesMode').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
});
$('btnRcePreview')?.addEventListener('click',()=>openReportsView('rce'));
$('btnRcePrint').onclick=()=>{
 const p=curProj(); if(!p)return;
 if($('rcePrtPaper')) $('rcePrtPaper').value=PREFS.psz||'A4';
 if($('rcePrtNotes')) $('rcePrtNotes').value=p.rce.printNotes||'';
 if($('rcePrintModal')){
  $('rcePrintModal').classList.add('open');
 } else {
  printDocument('Rough Cost Estimate (RCE)', buildRceDocumentHtml(p,{incRules:false}));
 }
};
$('btnRcePrintRun')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const notes=$('rcePrtNotes')?.value||'';
 p.rce.printNotes=notes;
 saveProjectsLocal();
 const body=buildRceDocumentHtml(p,{
  incAbs:$('rcePrtAbs')?$('rcePrtAbs').checked:true,
  incCond:$('rcePrtCond')?$('rcePrtCond').checked:true,
  incDoq:$('rcePrtDoq')?$('rcePrtDoq').checked:true,
  incRules:$('rcePrtRules')?$('rcePrtRules').checked:false,
  notes,
  notesMode:rcePrtNotesMode
 });
 const orient=$('rcePrtOrient')?.value||'portrait';
 const paperSize=$('rcePrtPaper')?.value||PREFS.psz||'A4';
 const hideSigs=$('rcePrtSigs')?!$('rcePrtSigs').checked:false;
 $('rcePrintModal').classList.remove('open');
 printDocument('Rough Cost Estimate (RCE)', body, orient, {paperSize,hideSigs});
});
$('btnRceCsv')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const r=calcRce(p), m=p.meta||{};
 const lines=[
  ['PROJECT METADATA'],
  ['Name of Work',m.work||''],
  ['Department / Division',`${m.dept||'Haryana PWD (B&R)'}${m.division?' - '+m.division:''}`],
  ['Location',`${m.loc||''}${m.district?', '+m.district:''}`,'Area Type',m.area||'rural','Date',fmtDMY(m.date||'')],
  ['Storeys',p.rce.ext?.storeys||1,'Floor Height (m)',p.rce.ext?.height||3.6,'Foundation Depth (m)',p.rce.ext?.depth||1.2],
  [],
  ['RCE ABSTRACT'],
  ['S.No.','Description','Unit','Qty','Rate (Rs.)','Amount (Rs.)']
 ];
 r.R.forEach(x=>lines.push([x.sr,x.d,x.u,x.q===''?'':f2(x.q),x.r===''?'':f2(x.r),f2(x.a)]));
 r.T.forEach(t=>lines.push(['',t[0],'','','',typeof t[1]==='number'?f2(t[1]):t[1]]));
 const doqRows=[];
 (p.rce.items||[]).forEach((it,idx)=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0], nm=it.d||c.n;
  (it.meas||[]).forEach(rw=>doqRows.push([`#${idx+1} ${nm}`,rw.desc||'',it.unitSys||'metric',rw.no??'',rw.l??'',rw.b??'',rw.h??'',rw.direct??'',f3(rowMeasQty(rw,it.unitSys||'metric',null))]));
  const pkg=PAR_EI_PKGS[it.pk];
  if(pkg&&it.el){
   [...pkg.lines,...PAR_EI_CM].forEach(l=>{
    const ev=it.el[l.c];
    if(ev&&ev.on&&(ev.meas||[]).length) ev.meas.forEach(rw=>doqRows.push([`#${idx+1} E.I.: ${l.l}`,rw.desc||'',ev.unitSys||'metric',rw.no??'',rw.l??'',rw.b??'',rw.h??'',rw.direct??'',f3(rowMeasQty(rw,ev.unitSys||'metric',null))]));
   });
  }
 });
 if(doqRows.length){
  lines.push([],['DETAIL OF MEASUREMENTS (DOQ)'],['Item','Description','Unit System','No.','L','B','H','Direct Qty','Net Metric Qty'],...doqRows);
 }
 const csv=lines.map(row=>row.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
 const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}));
 a.download=(p.meta.work||'RCE').replace(/[^a-z0-9_-]/gi,'_')+'_RCE_Complete.csv'; a.click();
 toast('Exported RCE Abstract + Metadata + DOQ to CSV!');
});
$('btnRceSaveTaxDef')?.addEventListener('click',async()=>{
 const p=curProj(); if(!p)return;
 PREFS={...PREFS,defRceCharges:JSON.parse(JSON.stringify(p.rce.charges||[]))};
 if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_prefs',sbSession.user.id),JSON.stringify(PREFS));}catch(_){}
 if(sbClient&&sbSession?.user){try{await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});}catch(_){}}
 toast('Saved RCE tax defaults for future projects!');
});

let rceRefTab='civil';
function renderRatesModal(){
 const q=($('ratesSearch').value||'').toLowerCase();
 const tabs=`<div class="seg-toggle" id="rceRefTabs" style="margin-bottom:10px;"><button type="button" class="${rceRefTab==='civil'?'on':''}" data-rreft="civil">Civil Plinth Area Rates</button><button type="button" class="${rceRefTab==='ei'?'on':''}" data-rreft="ei">Electrical (E.I.) Rates</button><button type="button" class="${rceRefTab==='cond'?'on':''}" data-rreft="cond">Governing Conditions (${PAR_CONDS.length+PAR_EI_NOTES.length})</button></div>`;
 let body='';
 if(rceRefTab==='civil'){
  const civFiltered=PAR_CIVIL.filter(c=>c.r>0&&(c.g+c.n).toLowerCase().includes(q));
  let curG='';
  const rows=civFiltered.map(c=>{
   const hdr=c.g!==curG?`<tr class="tot"><td colspan="4">${esc(curG=c.g)}</td></tr>`:'';
   return hdr+`<tr><td><b>${esc(c.n)}</b></td><td class="r mono">₹${f2(c.r).replace(/\.00$/,'')}/${c.u}</td><td class="c">${c.ph?c.ph+'%':'—'}</td><td class="c">${c.er||c.eu?`${c.er}% / ${c.eu}%`:'—'}</td></tr>`;
  }).join('');
  body=`<div class="mu" style="font-size:11.5px;margin-bottom:6px;">Haryana PWD (B&amp;R) Letter No. 85806-85818/WI dt. 26.05.2021</div><table class="std"><thead><tr><th>Description</th><th class="r">Civil Rate</th><th class="c">P.H. Int</th><th class="c">P.H. Ext (R/U)</th></tr></thead><tbody>${rows||'<tr><td colspan="4" class="c mu">No matching Civil rates.</td></tr>'}</tbody></table>`;
 } else if(rceRefTab==='ei'){
  const rows=[];
  Object.values(PAR_EI_PKGS).forEach(pk=>{
   pk.lines.forEach(l=>{if(!q||(pk.g+pk.n+l.l).toLowerCase().includes(q)) rows.push(`<tr><td><b>${esc(pk.n)}</b><div class="mu">${esc(pk.g)}</div></td><td>${esc(l.l)}</td><td class="r mono">₹${f2(l.r)}</td><td>${RCE_EI_U[l.b]||l.b}</td></tr>`);});
  });
  PAR_EI_CM.forEach(l=>{
   if(!q||('common add-ons note 8 ac vrv chiller basement ventilation lift '+l.l).toLowerCase().includes(q)){
    rows.push(`<tr style="background:#f8fafc;"><td><b>Common Add-Ons &amp; Note 8 AC</b><div class="mu">Any Building Category</div></td><td>${esc(l.l)}</td><td class="r mono">₹${f2(l.r)}</td><td>${RCE_EI_U[l.b]||l.b}</td></tr>`);
   }
  });
  body=`<div class="mu" style="font-size:11.5px;margin-bottom:6px;">Haryana PWD (B&amp;R) Electrical Wing Memo No. 97580-97594 dt. 11.06.2021</div><table class="std"><thead><tr><th>Package</th><th>Service</th><th class="r">Rate</th><th>Basis</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="4" class="c mu">No matching E.I. rates.</td></tr>'}</tbody></table>`;
 } else {
  const slabTbl=`<div style="margin-bottom:12px;"><div style="font-size:11.5px;font-weight:700;color:var(--primary);text-transform:uppercase;margin-bottom:6px;">Haryana PWD Official Contingency Slabs (Sr. 18)</div><table class="std"><thead><tr><th>Estimated Cost Slab</th><th class="r">Contingency %</th><th class="r">Minimum Amount</th></tr></thead><tbody><tr><td>Up to ₹1.00 Crore</td><td class="r mono">1.00%</td><td class="r mono">—</td></tr><tr><td>Above ₹1.00 Cr up to ₹5.00 Cr</td><td class="r mono">0.75%</td><td class="r mono">₹1,00,000</td></tr><tr><td>Above ₹5.00 Cr up to ₹20.00 Cr</td><td class="r mono">0.50%</td><td class="r mono">₹3,75,000</td></tr><tr><td>Above ₹20.00 Crore</td><td class="r mono">0.25%</td><td class="r mono">₹10,00,000</td></tr></tbody></table></div>`;
  const civConds=PAR_CONDS.filter(x=>!q||x.toLowerCase().includes(q)).map(x=>`<li style="margin-bottom:5px;">${esc(x)}</li>`).join('');
  const eiNotes=PAR_EI_NOTES.filter(x=>!q||x.toLowerCase().includes(q)).map(x=>`<li style="margin-bottom:5px;">${esc(x)}</li>`).join('');
  const discBox=`<div style="margin-top:12px;padding:9px 12px;border-radius:8px;background:#fffbeb;border:1px solid #fde68a;font-size:12px;color:#92400e;"><b>Official Disclaimer:</b> ${esc(PAR_DISCLAIMER)}</div>`;
  body=slabTbl
   +(civConds?`<div style="font-size:11.5px;font-weight:700;color:var(--primary);text-transform:uppercase;margin:8px 0 6px;">Civil Building Conditions (Memo No. 85806-85818/WI dt. 26.05.2021)</div><ul style="margin:0 0 12px;padding-left:18px;font-size:12.5px;line-height:1.5;list-style:disc;">${civConds}</ul>`:'')
   +(eiNotes?`<div style="font-size:11.5px;font-weight:700;color:#b45309;text-transform:uppercase;margin:8px 0 6px;">Electrical (E.I.) Notes (Memo No. 97580-97594 dt. 11.06.2021)</div><ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.5;list-style:disc;">${eiNotes}</ul>`:'')
   +discBox;
 }
 $('ratesBody').innerHTML=tabs+body;
 $('rceRefTabs').onclick=ev=>{const b=ev.target.closest('[data-rreft]');if(!b)return;rceRefTab=b.dataset.rreft;renderRatesModal();};
}
$('ratesSearch').oninput=renderRatesModal;

// Shared Charge Cards Renderer (for RCE & Detailed Estimate HSR/NS)
function getScopeList(p,sc){return sc==='rce'?p.rce.charges:(sc==='de_ns'?p.estimate.nsCharges:p.estimate.hsrCharges);}
function renderChargeCards(list,taxInfo,scope){
 return (list||[]).map((ch,idx)=>{
  const isLs=ch.mode==='ls', info=(taxInfo&&taxInfo[idx])||{letter:'',amt:0,expr:''};
  return `<div class="tax-card ${ch.on?'':'off'}"><div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
   <div style="display:flex; align-items:center; gap:8px;"><input type="checkbox" data-cscope="${scope}" data-cidx="${idx}" data-cf="on" ${ch.on?'checked':''}><span class="tax-letter">${info.letter||'Off'}</span><strong>${esc(ch.name)}</strong><span class="mu">(${ch.op==='-'?'Less':'Add'} • ${esc(info.expr||'Disabled')})</span></div>
   <div style="display:flex; align-items:center; gap:5px;"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;" onclick="moveCharge('${scope}',${idx},-1)" title="Move Up" ${idx===0?'disabled':''}>↑</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;" onclick="moveCharge('${scope}',${idx},1)" title="Move Down" ${idx===list.length-1?'disabled':''}>↓</button><button class="tax-pill" onclick="toggleChargeMode('${scope}',${idx})">${isLs?'₹ L.S.':'%'}</button><input type="number" step="0.01" data-cscope="${scope}" data-cidx="${idx}" data-cf="pct" value="${esc(ch.pct)}" placeholder="${isLs?'₹':'Auto/%'}" style="width:82px;"><strong style="color:var(--primary); min-width:86px; text-align:right;">₹${f2(info.amt)}</strong><button class="btn btn-soft btn-sm" onclick="openTaxModal('${scope}',${idx})">Edit</button><button class="btn btn-danger btn-sm" onclick="delCharge('${scope}',${idx})">×</button></div>
  </div></div>`;
 }).join('')||'<div class="mu" style="padding:4px 0;">No charges added in this section.</div>';
}
window.moveCharge=(sc,i,d)=>{const l=getScopeList(curProj(),sc), ni=i+d;if(!l||ni<0||ni>=l.length)return;[l[i],l[ni]]=[l[ni],l[i]];renderAll();};
window.toggleChargeMode=(sc,i)=>{const l=getScopeList(curProj(),sc);l[i].mode=l[i].mode==='ls'?'pct':'ls';renderAll();};
window.delCharge=(sc,i)=>{getScopeList(curProj(),sc).splice(i,1);renderAll();};

// Source Priority & Natural Item No. Sorting (Add-On Core_Estimator parity)
function getSourcePriority(src){
 const s=String(src||'').toUpperCase().trim();
 const ymd=s.match(/(?:AMEND|AMENDED|REV|CORR)[_\-\s./]*(20\d{2})[.\-_/\s]?(\d{2})[.\-_/\s]?(\d{2})/i)||s.match(/(20\d{2})[.\-_/\s](\d{2})[.\-_/\s](\d{2})/);
 if(ymd)return parseInt(ymd[1]+ymd[2]+ymd[3],10);
 const dmy=s.match(/(\d{2})[.\-_/](\d{2})[.\-_/](20\d{2})/);
 if(dmy)return parseInt(dmy[3]+dmy[2]+dmy[1],10);
 const yr=s.match(/\b(20\d{2})\b/);
 if(yr)return parseInt(yr[1]+'0000',10)+(s.includes('AMEND')?5000:0);
 if(s.includes('AMEND'))return 20219999;
 return 20210000;
}
function compareItemNo(a,b){
 const pa=String(a||'').trim().split('.'), pb=String(b||'').trim().split('.');
 for(let i=0;i<Math.max(pa.length,pb.length);i++){
  const sa=pa[i]||'', sb=pb[i]||'';
  if(sa===sb)continue;
  const ma=sa.match(/^(\d+)(.*)$/), mb=sb.match(/^(\d+)(.*)$/);
  if(ma&&mb){
   const na=parseInt(ma[1],10), nb=parseInt(mb[1],10);
   if(na!==nb)return na-nb;
   const cmp=ma[2].localeCompare(mb[2]);
   if(cmp!==0)return cmp;
  } else if(ma&&!mb)return -1;
  else if(!ma&&mb)return 1;
  else return sa.localeCompare(sb);
 }
 return 0;
}

// Detailed Estimate (TOC + Sr.No. + Diagonal Ruler + Rate Type + Final Rate + Separate HSR/NS Charges)
const HSR_RATE_KEYS=[
 ['Through Rate','through_rate','Through_Rate','through','Through','thru'],
 ['Rate','rate','Basic Rate','Basic_Rate','basic_rate'],
 ['Labour Rate','labour','labour_rate','Labour_Rate','Labour'],
 ['Material Rate','material','material_rate','Material_Rate','Material'],
 ['Machinery Rate','machinery','machinery_rate','Machinery_Rate','Machinery'],
 ['1km','km_1'],['2km','km_2'],['3km','km_3'],['4km','km_4'],['5km','km_5'],
 ['Beyond 5km up to 10km per KM','km_5_10','beyond_5_10km'],
 ['Beyond 10km up to 20km per KM','km_10_20','beyond_10_20km'],
 ['Beyond 20km per adl. KM','km_beyond_20','beyond_20km'],
 ['Cost of carriage including loading, unloading & stacking for first 50 metres','carriage_cost','carriage_50m'],
 ['Every additional lead of 50m or part thereof beyond1st 50 m up to 9 such additional lead','addl_lead_cost','carriage_add_50m']
];
const HSR_META_SKIP=new Set(['id','item_no','chapter','description','item_description','unit','source','date','factor_instr','factor_govt_instruction','premium_pct','page_no','sort_order','created_at','updated_at','scope','isns','is_ns','fromcloud','analysis','rates','rank','score','total_count','district','block','brand','dept','category']);
function parseHsrNum(v){
 if(typeof v==='number') return isFinite(v)?v:0;
 if(v==null||v==='') return 0;
 const s=String(v).replace(/[,₹\s]|rs\.?/gi,'').replace(/%$/,'').trim();
 if(!s||s==='-'||/^(?:nil|n\/?a)$/i.test(s)) return 0;
 const n=parseFloat(s);
 return isFinite(n)?n:0;
}
window.parseHsrNum=parseHsrNum;
function extractHsrRates(r){
 const m={}, seenKeys=new Set();
 if(!r||typeof r!=='object') return m;
 HSR_RATE_KEYS.forEach(keys=>{
  const lbl=keys[0];
  let chosen=0;
  for(const k of keys){
   seenKeys.add(k.toLowerCase());
   if(r[k]!==undefined && r[k]!==null && String(r[k]).trim()!==''){
    const val=parseHsrNum(r[k]);
    if(Math.abs(val)>1e-9){ chosen=val; break; }
   }
  }
  if(Math.abs(chosen)>1e-9) m[lbl]=chosen;
 });
 // Pick up any extra non-zero rate columns returned by DB/amendments not listed above
 Object.keys(r).forEach(k=>{
  const kl=k.toLowerCase();
  if(seenKeys.has(kl)||HSR_META_SKIP.has(kl)) return;
  const raw=r[k];
  if(raw==null||typeof raw==='object'||typeof raw==='boolean') return;
  if(!/(?:rate|km|lead|cost|amt|basic|wage|hire|carriage|through)/i.test(k)) return;
  const val=parseHsrNum(raw);
  if(Math.abs(val)>1e-9){
   const niceLbl=k.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
   if(m[niceLbl]===undefined && m[niceLbl+' Rate']===undefined) m[niceLbl]=val;
  }
 });
 const baseR=parseHsrNum(r.rate);
 if(!Object.keys(m).length && Math.abs(baseR)>1e-9) m['Rate']=baseR;
 return m;
}
function pickDefaultRateType(it){
 const r=it.rates||{}, code=String(it.code||'');
 if(it.isNs)return 'NS Rate';
 if(code.startsWith('3.1')&&r['1km']>0)return '1km';
 if(code.startsWith('3.2')&&r['Cost of carriage including loading, unloading & stacking for first 50 metres']>0)return 'Cost of carriage including loading, unloading & stacking for first 50 metres';
 if((['B','C','E','H','J','L','P','R'].some(p=>code.startsWith(p))||['3.3','3.4.1','3.4.2','3.4.3'].includes(code))&&r['Rate']>0)return 'Rate';
 for(const lbl of ['Through Rate','Rate','Labour Rate','Material Rate','Machinery Rate'])if(r[lbl]>0)return lbl;
 return Object.keys(r)[0]||'Through Rate';
}
function getItemRateType(it){return it.rateType||pickDefaultRateType(it);}
function getItemBaseRate(it){
 if(it.baseRate!==undefined&&it.baseRate!==''&&it.baseRate!=null)return +it.baseRate||0;
 const rt=getItemRateType(it);
 return +((it.rates&&it.rates[rt])??it.rate??0);
}
function calcFinalRate(it){return Math.round(getItemBaseRate(it)*(+(it.factor??1))*(1+(+(it.premPct??0))/100));}

const isDeductDesc=d=>/\b(deduct|deduction)\b/i.test(d||'');
function evalMeasNum(v){
 if(v===''||v==null) return '';
 if(typeof v==='number') return isFinite(v)?Math.round(v*1000)/1000:'';
 const s=String(v).trim().replace(/^=/,'');
 if(!s) return '';
 if(!/^[0-9+\-*/().\s]+$/.test(s)) return '';
 try{
  const res=Function('"use strict";return ('+s+')')();
  return (typeof res==='number'&&isFinite(res))?Math.round(res*1000)/1000:'';
 }catch(_){return '';}
}
function fmtM3(v){const n=evalMeasNum(v);return n===''?'':n.toFixed(3);}
function rawImpQty(m, qMap){
 if(m.linkId){
  const srcQ=(qMap&&qMap[m.linkId]!=null)?qMap[m.linkId]:(evalMeasNum(m.l)||0);
  const pct=(m.linkPct!==undefined&&m.linkPct!=='')?+m.linkPct:100;
  const bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
  let q=srcQ*(pct/100)*(bv!==''?bv:1)*(hv!==''?hv:1)*(dv!==''?dv:1);
  if((m.deduct||isDeductDesc(m.note||m.desc))&&q>0) q=-q;
  return q;
 }
 const nv=evalMeasNum(m.no), lv=evalMeasNum(m.l), bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
 const hasDirect=dv!=='', hasAnyDim=(lv!=='')||(bv!=='')||(hv!=='');
 if(!hasDirect && !hasAnyDim) return 0;
 let q=(nv!==''?nv:0)*(lv!==''?lv:1)*(bv!==''?bv:1)*(hv!==''?hv:1)*(hasDirect?dv:1);
 if((m.deduct||isDeductDesc(m.desc))&&q>0) q=-q;
 return q;
}
function rowMeasQty(m, unitSys, qMap){
 if(m.linkId){
  const srcQ=(qMap&&qMap[m.linkId]!=null)?qMap[m.linkId]:(evalMeasNum(m.l)||0);
  const pct=(m.linkPct!==undefined&&m.linkPct!=='')?+m.linkPct:100;
  const bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
  let q=srcQ*(pct/100)*(bv!==''?bv:1)*(hv!==''?hv:1)*(dv!==''?dv:1);
  if(unitSys==='imperial'){
   const dims=[bv!==''&&bv!==1,hv!==''&&hv!==1].filter(Boolean).length;
   if(dims>0) q = q * Math.pow(FT, dims);
  }
  if((m.deduct||isDeductDesc(m.note||m.desc)) && q>0) q=-q;
  return q;
 }
 const nv=evalMeasNum(m.no), lv=evalMeasNum(m.l), bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
 const hasDirect=dv!=='', hasAnyDim=(lv!=='')||(bv!=='')||(hv!=='');
 if(!hasDirect && !hasAnyDim) return 0;
 let q = (nv!==''?nv:0) * (lv!==''?lv:1) * (bv!==''?bv:1) * (hv!==''?hv:1) * (hasDirect?dv:1);
 if(unitSys==='imperial'){
  const dims=[lv!=='',bv!=='',hv!==''].filter(Boolean).length;
  if(dims>0) q = q * Math.pow(FT, dims);
 }
 if((m.deduct||isDeductDesc(m.desc)) && q>0) q=-q;
 return q;
}
function itemQty(it, estItemsMap){
 if(it.linkId && estItemsMap && estItemsMap[it.linkId]!=null) return r3(estItemsMap[it.linkId]);
 return r3((it.meas||[]).reduce((s,m)=>s+r3(rowMeasQty(m,it.unitSys||'metric',estItemsMap)),0));
}
function calcEstSection(baseAmt, baseKey, charges, rowsOut, labelPrefix){
 let run=r2(baseAmt), code=66;
 const vals={[baseKey]:run, A:run}, letters=[baseKey], taxInfo=[];
 (charges||[]).forEach((ch,idx)=>{
  if(!ch.on){taxInfo[idx]={letter:'',amt:0,expr:''};return;}
  const letter=String.fromCharCode(code++), sign=ch.op==='-'?-1:1, verb=ch.op==='-'?'Less':'Add';
  if(ch.mode==='ls'){
   const amt=r2((+ch.pct||0)*sign); run=r2(run+amt); vals[letter]=amt; letters.push(letter);
   rowsOut.push([`${labelPrefix}${letter}. ${verb} ${ch.name} (Lump Sum)`,amt]);
   taxInfo[idx]={letter,amt,expr:'Lump Sum'}; return;
  }
  const rawExpr=ch.autoRunning?letters.join(' + '):(ch.expr||baseKey), bAmt=evalExpr(rawExpr,vals), exprTxt=/[+\-*/]/.test(rawExpr)?`(${rawExpr})`:rawExpr;
  const pc=+ch.pct||0, amt=r2((bAmt*pc/100)*sign);
  run=r2(run+amt); vals[letter]=amt; letters.push(letter);
  rowsOut.push([`${labelPrefix}${letter}. ${verb} ${ch.name} @ ${pc}% on ${exprTxt}`,amt]);
  taxInfo[idx]={letter,amt,expr:`${pc}% of ${exprTxt}`};
 });
 return {total:run, taxInfo, vals, letters};
}
function calcEst(p){
 if(!p)return{hsr:0,ns:0,sub:0,hsrTotal:0,nsTotal:0,hsrRaw:0,nsRaw:0,grandRaw:0,grand:0,T:[],hsrTaxInfo:[],nsTaxInfo:[],hsrVals:{A1:0},nsVals:{A2:0},qMap:{}};
 if(!p.estimate.hsrCharges){p.estimate.hsrCharges=p.estimate.charges?p.estimate.charges.filter(c=>!(c.expr||'').includes('A2')):defDeHsrCharges();}
 if(!p.estimate.nsCharges){p.estimate.nsCharges=defDeNsCharges();}
 const qMap={};
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{ if(!it.linkId && !(it.meas||[]).some(m=>m.linkId)) qMap[it.id]=itemQty(it,null); })));
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{ if(qMap[it.id]==null) qMap[it.id]=itemQty(it,qMap); })));
 let hsr=0, ns=0;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{
  const qty=itemQty(it,qMap), amt=r2(qty*calcFinalRate(it));
  if(it.isNs)ns=r2(ns+amt); else hsr=r2(hsr+amt);
 })));
 const T=[];
 T.push(['HSR Items Amount (A1)',hsr]);
 const hSec=calcEstSection(hsr,'A1',p.estimate.hsrCharges,T,'HSR ');
 const hsrTotal=Math.round(hSec.total);
 T.push([`Total HSR Amount (${hSec.letters.join(' + ')})`,hsrTotal,'tot']);
 T.push(['NS Items Amount (A2)',ns]);
 const nSec=calcEstSection(ns,'A2',p.estimate.nsCharges,T,'NS ');
 const nsTotal=Math.round(nSec.total);
 T.push([`Total NS Amount (${nSec.letters.join(' + ')})`,nsTotal,'tot']);
 const grandRaw=r2(hSec.total+nSec.total), grand=Math.round(grandRaw);
 T.push(['Grand Total (HSR + NS)',grand,'gt']);
 return{hsr,ns,sub:r2(hsr+ns),hsrRaw:hSec.total,nsRaw:nSec.total,hsrTotal,nsTotal,grandRaw,grand,T,hsrTaxInfo:hSec.taxInfo,nsTaxInfo:nSec.taxInfo,hsrVals:hSec.vals,nsVals:nSec.vals,qMap};
}
let reCtx=null;
window.openRateEditModal=async(mi,si,ii)=>{
 reCtx={mi,si,ii}; const p=curProj(), it=p.estimate.components[mi].subs[si].items[ii];
 $('reItemLabel').textContent=`${it.code||'NS'} — ${it.desc.slice(0,70)}${it.desc.length>70?'...':''}`;
 if(!it.isNs && getItemBaseRate(it)===0 && sbClient){
  try{
   if(sbSession && ['Labour Rate','Material Rate','Machinery Rate'].includes(getItemRateType(it))){
    const{data}=await sbClient.rpc('get_hsr_item_breakup',{p_item_no:it.code,p_source:it.source||'HSR 2021'});
    const row=data&&data[0];
    if(row){it.rates=it.rates||{};if(+row.labour>0)it.rates['Labour Rate']=+row.labour;if(+row.material>0)it.rates['Material Rate']=+row.material;if(+row.machinery>0)it.rates['Machinery Rate']=+row.machinery;}
   } else {
    const{data}=await sbClient.rpc('search_hsr_public_v2',{p_query:it.code,p_chapters:null,p_sources:null,p_page:1});
    const hit=Array.isArray(data)&&data.find(x=>x.item_no===it.code);
    if(hit){it.rates={...(it.rates||{}),...extractHsrRates(hit)};if(hit.factor_instr!=null)it.factor=+hit.factor_instr||1;if(hit.premium_pct!=null)it.premPct=+hit.premium_pct||0;}
   }
   const rt=getItemRateType(it); if(it.rates&&it.rates[rt]!=null) it.baseRate=it.rates[rt];
  }catch(_){}
 }
 $('reBase').value=getItemBaseRate(it).toFixed(2);
 $('reFac').value=(+(it.factor??1)).toFixed(3);
 $('rePrem').value=Math.round(+(it.premPct??0));
 $('reFacWrap').style.display=it.isNs?'none':'flex';
 $('rePremWrap').style.display=it.isNs?'none':'flex';
 syncRePreview(); $('rateEditModal').classList.add('open');
 setTimeout(()=>$('reBase').focus(),50);
};
function syncRePreview(){
 const b=+$('reBase').value||0, f=+$('reFac').value||1, pr=+$('rePrem').value||0;
 const fin=Math.round(b*f*(1+pr/100));
 $('rePreview').textContent=`Final Rate: ₹${f2(fin)}`;
}
['reBase','reFac','rePrem'].forEach(id=>$(id).oninput=syncRePreview);
$('reSaveBtn').onclick=()=>{
 if(!reCtx)return;
 const p=curProj(), it=p.estimate.components[reCtx.mi].subs[reCtx.si].items[reCtx.ii];
 it.baseRate=+$('reBase').value||0;
 if(!it.isNs){it.factor=+$('reFac').value||1; it.premPct=Math.round(+$('rePrem').value||0);}
 it.rate=calcFinalRate(it);
 $('rateEditModal').classList.remove('open'); renderAll(); toast('Item rate updated!');
};
let estClipLines=true, estZeroOnly=false, pendingNewItemFocus=null;
function syncEstToolbarState(){
 $('estTree').classList.toggle('est-clip',estClipLines);
 if($('btnToggleDescLines')){
  $('btnToggleDescLines').classList.toggle('btn-primary',estClipLines);
  $('btnToggleDescLines').classList.toggle('btn-soft',!estClipLines);
  $('btnToggleDescLines').innerHTML=`<span class="material-icons" style="font-size:16px;">${estClipLines?'short_text':'wrap_text'}</span>`;
  $('btnToggleDescLines').title=estClipLines?'Single-line descriptions (click for multi-line)':'Multi-line descriptions (click for single-line)';
 }
 if($('btnEstZeroOnly')){
  $('btnEstZeroOnly').style.display=estZeroOnly?'inline-flex':'none';
  $('btnEstZeroOnly').className=estZeroOnly?'btn btn-primary btn-sm':'btn btn-ghost btn-sm';
 }
}
function renderEstAttn(p){
 const w=$('estAttnWrap'); if(!w||!p)return;
 const iss=getProjectIssues(p);
 if(!iss.estItemCount && !iss.eiUnlinked.length){w.innerHTML='';return;}
 if(!iss.estTotalCount){
  w.innerHTML='<span class="attn-pill ok" title="All items measured, rated &amp; EI fixtures linked"><span class="material-icons" style="font-size:14px;">check_circle</span> Estimate Ready</span>';
  return;
 }
 const rows=[];
 if(iss.estZeroQty.length){
  rows.push(`<div class="attn-row"><span><b>${iss.estZeroQty.length}</b> unmeasured item${iss.estZeroQty.length>1?'s':''} (0.000 qty)</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="estZeroOnly=!estZeroOnly;document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));renderEstimate();">${estZeroOnly?'Show All':'Filter 0-qty'}</button></div>`);
 }
 if(iss.estZeroRate.length){
  const firstId=iss.estZeroRate[0].id;
  rows.push(`<div class="attn-row"><span><b>${iss.estZeroRate.length}</b> item${iss.estZeroRate.length>1?'s':''} with ₹0 rate</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));jumpToItem('${esc(firstId)}');">Jump</button></div>`);
 }
 if(iss.eiUnlinked.length){
  rows.push(`<div class="attn-row"><span><b>${iss.eiUnlinked.length}</b> unlinked EI fixture${iss.eiUnlinked.length>1?'s':''}</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));$('btnToolEi').click();">Open EI</button></div>`);
 }
 w.innerHTML=`<button type="button" class="attn-pill warn" onclick="const m=this.nextElementSibling;const wOpen=!m.classList.contains('open');document.querySelectorAll('.studio-menu.open,.attn-menu.open').forEach(x=>x.classList.remove('open'));if(wOpen){m.classList.add('open');if(window.positionFloatingMenu)window.positionFloatingMenu(m,this);}"><span class="material-icons" style="font-size:14px;">warning_amber</span> ${iss.estTotalCount} need attention <span class="material-icons" style="font-size:14px;">expand_more</span></button><div class="attn-menu">${rows.join('')}</div>`;
}
function renderEstimate(){
 const prevActiveNewKey=document.activeElement?.dataset?.newitem;
 const prevActiveNewVal=prevActiveNewKey!==undefined?document.activeElement.value:null;
 const p=curProj();if(!p)return;
 const e=calcEst(p);
 setKpiAmt('estKpiHsr',e.hsr); setKpiAmt('estKpiNs',e.ns); setKpiAmt('estKpiGrand',e.grand);
 renderEstAttn(p);

 let tocSr=1;
 $('estTocBody').innerHTML=p.estimate.components.map((mc,mi)=>`<a href="#mc_${mi}" class="toc-mc" onclick="flashSection('mc_${mi}')">${esc(mc.name)}</a>`+mc.subs.map((sc,si)=>`<a href="#sc_${mi}_${si}" class="toc-sc" onclick="flashSection('sc_${mi}_${si}')">${esc(sc.name)}</a>`+sc.items.map(it=>`<a href="#sc_${mi}_${si}" class="toc-it" onclick="jumpToItem('${esc(it.id)}');return false;"><span class="toc-sr">#${tocSr++}</span><span class="toc-code">${esc(it.isNs?'NS':it.code)}</span></a>`).join('')).join('')).join('');

 let srNo=1;
 const itemMetaMap={}; let mSr=1;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{itemMetaMap[x.id]={sr:mSr++,code:x.isNs?'NS':x.code};})));
 const qFilter=($('estSearch')?.value||'').trim().toLowerCase(), compFilter=$('estCompFilter')?.value||'';
 if($('estCompFilter')){
  const prevC=$('estCompFilter').value;
  $('estCompFilter').innerHTML='<option value="">All Components</option>'+p.estimate.components.map((mc,mi)=>`<option value="${mi}">${esc(mc.name)}</option>`).join('');
  $('estCompFilter').value=prevC;
 }
 syncEstToolbarState();
 $('estTree').innerHTML=p.estimate.components.map((mc,mi)=>{
  if(compFilter!==''&&String(mi)!==compFilter){
   mc.subs.forEach(sc=>sc.items.forEach(()=>{srNo++;}));
   return '';
  }
  const mcSum=Math.round(mc.subs.reduce((ms,sc2)=>ms+sc2.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0),0));
  return `
  <div class="comp-card" id="mc_${mi}">
   <div class="comp-hdr">
    <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:180px;"><span class="material-icons" style="color:var(--primary);">layers</span><input value="${esc(mc.name)}" data-mci="${mi}" style="font-weight:700; max-width:360px;"></div>
    <div class="bar">
     <span class="comp-tot-pill mono" title="Component Total">₹${f2(mcSum)}</span>
     <button class="btn btn-ghost btn-sm" style="padding:3px 6px;" onclick="moveComp(${mi},-1)" title="Move Up" ${mi===0?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_upward</span></button>
     <button class="btn btn-ghost btn-sm" style="padding:3px 6px;" onclick="moveComp(${mi},1)" title="Move Down" ${mi===p.estimate.components.length-1?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_downward</span></button>
     <button class="btn btn-soft btn-sm" onclick="curProj().estimate.components[${mi}].subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});renderEstimate();">+ Sub-Component</button>
     <button class="btn btn-danger btn-sm" style="padding:3px 8px;" onclick="curProj().estimate.components.splice(${mi},1);renderAll();" title="Delete Main Component">×</button>
    </div>
   </div>
   ${mc.subs.map((sc,si)=>{
    const scSum=Math.round(sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
    const scSelHead=estSelectMode?`<th class="c" style="width:36px;"><input type="checkbox" class="est-sub-ck" data-subck="${mi},${si}" title="Select all in sub-component"></th>`:'';
    return `<div class="subcomp-card" id="sc_${mi}_${si}">
    <div class="subcomp-hdr">
     <div style="display:flex; align-items:center; gap:6px; flex:1; min-width:160px;"><span class="material-icons" style="font-size:16px;">subdirectory_arrow_right</span><input value="${esc(sc.name)}" data-mci="${mi}" data-sci="${si}" style="font-weight:600; max-width:320px;"></div>
     <div class="bar">
      <span class="subcomp-tot-pill mono" title="Sub-Component Total">₹${f2(scSum)}</span>
      <button class="btn btn-ghost btn-sm" style="padding:3px 6px;" onclick="moveSub(${mi},${si},-1)" title="Move Up" ${si===0?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_upward</span></button>
      <button class="btn btn-ghost btn-sm" style="padding:3px 6px;" onclick="moveSub(${mi},${si},1)" title="Move Down" ${si===mc.subs.length-1?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_downward</span></button>
      <button class="btn btn-soft btn-sm" style="padding:3px 7px;" onclick="dupSub(${mi},${si})" title="Duplicate Sub-Component"><span class="material-icons" style="font-size:14px;">content_copy</span></button>
      <button class="btn btn-danger btn-sm" onclick="curProj().estimate.components[${mi}].subs.splice(${si},1);renderAll();" title="Delete Sub-Component">×</button>
     </div>
    </div>
     <div style="overflow-x:auto; max-width:100%;"><table class="std est-tbl">
     <thead><tr>${scSelHead}<th style="width:52px;">S.No</th><th style="width:92px;">Item No.</th><th style="min-width:190px;">Description</th><th class="r" style="width:118px;">Total Qty.</th><th style="width:46px;">Unit</th><th class="r" style="width:136px;">Final Rate</th><th class="r" style="width:90px;">Amount</th><th style="width:54px;"></th></tr></thead>
     <tbody>${sc.items.map((it,ii)=>{
      const mySr=srNo++;
      const qty=itemQty(it,e.qMap);
      if(qFilter && !((it.code||'')+' '+(it.desc||'')).toLowerCase().includes(qFilter)) return '';
      if(estZeroOnly && Math.abs(qty)>=1e-9) return '';
      const rtType=getItemRateType(it), fRate=calcFinalRate(it), amt2=r2(qty*fRate), amt=Math.round(amt2);
      const availRtNames=HSR_RATE_KEYS.map(x=>x[0]).filter(k=>(it.rates&&+it.rates[k]>0)||k===rtType||(!it.isNs&&!it._breakupLoaded&&(it.rates&&+it.rates['Through Rate']>0)&&['Labour Rate','Material Rate','Machinery Rate'].includes(k)));
      const ms=it.meas||[], canQuickQty=ms.length===0||(ms.length===1&&!ms[0].linkId&&!ms[0].desc&&(+ms[0].no===1)&&ms[0].l===''&&ms[0].b===''&&ms[0].h===''&&ms[0].direct!=='');
      const isZero=Math.abs(qty)<1e-9, qtyCls=isZero?'qty-zero':(!canQuickQty?'qty-meas':''), rulerCls=(!canQuickQty&&!isZero)?'meas-on':'';
      const zeroDot=isZero?'<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#f59e0b;margin-left:3px;vertical-align:middle;" title="Unmeasured (0.000)"></span>':'';
      const rtCtrl=it.isNs
       ?`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">NS Rate</span>${it.date?`<span class="mu mono" style="font-size:10px;margin-left:4px;">${fmtDMY(it.date)}</span>`:''}`
       :`<select data-est="${mi},${si},${ii}" data-ef="rateType" style="width:128px;font-size:10.5px;">${availRtNames.map(k=>`<option value="${esc(k)}" ${k===rtType?'selected':''}>${esc(k)}</option>`).join('')}</select>`;
      const baseNum=getItemBaseRate(it), baseStr=f2(baseNum).replace(/\.00$/,'');
      const fac=+(it.factor??1), prem=+(it.premPct??0);
      const hasFac=Math.abs(fac-1)>1e-4, hasPrem=Math.abs(prem)>1e-4;
      const rateFormulaTxt=[baseStr,hasFac?`×${fac}`:'',hasPrem?`${prem>0?'+':'−'}${Math.abs(prem)}%`:''].filter(Boolean).join(' ');
      const rateTipTxt=it.isNs?`Base ₹${f2(baseNum)} • Click to edit rate`:`${rateFormulaTxt} = ₹${f2(fRate)} (Click to edit)`;
      const selCell=estSelectMode?`<td class="c"><input type="checkbox" class="est-item-ck" data-ick="${mi},${si},${ii}"></td>`:'';
      return `<tr class="est-single-row" data-itemid="${esc(it.id)}" data-dragloc="${mi},${si},${ii}">
       ${selCell}
       <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder row">drag_indicator</span><span class="sr-badge">#${mySr}</span>${zeroDot}</td>
       <td><input value="${esc(it.code||'NS')}" title="Edit Item No. & press Enter to lookup" data-itemcode="${mi},${si},${ii}" style="font-weight:700; color:${it.isNs?'var(--warning)':'var(--primary)'}; background:${it.isNs?'var(--warning-bg)':'var(--primary-soft)'}; border-color:${it.isNs?'#fde68a':'var(--primary-border)'}; text-align:center; padding:2px 4px;"><div class="mu" style="font-size:9.5px; text-align:center; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:90px;">${esc(it.isNs?(it.source||'NS Rate'):(it.source||'HSR 2021'))}</div></td>
       <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${esc(it.desc)}</span></td>
       <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;"><button class="btn-icon ${rulerCls}" style="width:26px;height:26px;" onclick="openMeasModal('est',${mi},${si},${ii})" title="Enter / Edit Measurements"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${ms.length}</span></button><input type="number" step="0.001" class="${qtyCls}" data-quickqty="${mi},${si},${ii}" value="${qty.toFixed(3)}" ${canQuickQty?'':'readonly'} title="${canQuickQty?'Type Qty directly or click Ruler for detailed measurements':'Controlled by Measurement Sheet — click Ruler to edit'}" style="width:76px; text-align:right; font-weight:700; font-family:'Roboto Mono',monospace;"></div></td>
       <td>${esc(it.unit)}</td>
       <td class="r">
        <div style="display:flex; align-items:center; justify-content:flex-end;">
         <button type="button" class="rate-amt-btn" onclick="openRateEditModal(${mi},${si},${ii})">
          ${!it.isNs&&(hasFac||hasPrem)?'<span class="rate-mod-dot"></span>':''}
          <span>₹${f2(fRate)}</span>
          <span class="material-icons rate-amt-edit-ic">edit</span>
          <span class="rate-float-tip mono">${esc(rateTipTxt)}</span>
         </button>
        </div>
        <div style="margin-top:3px; display:flex; justify-content:flex-end;">${rtCtrl}</div>
       </td>
       <td class="r mono" style="color:var(--primary);font-weight:700;" title="Exact: ₹${f2(amt2)}">₹${f2(amt)}</td>
       <td class="r" style="white-space:nowrap;">
        <button class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupItem(${mi},${si},${ii})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
        <button class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="curProj().estimate.components[${mi}].subs[${si}].items.splice(${ii},1);renderAll();">×</button>
       </td>
      </tr>`;
     }).join('')}
     <tr class="est-single-row">${estSelectMode?'<td></td>':''}<td class="mu c">+</td><td><input placeholder="Item No. / NS" data-newitem="${mi},${si}" title="Type HSR Item No. (e.g. 6.1.8) or NS and press Enter"></td><td colspan="6"><div class="qa-row-bar"><div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;"><div class="qa-search-wrap"><button type="button" class="btn btn-ghost btn-sm" style="border:none;padding:2px 4px;background:transparent;" data-qsearch-btn="${mi},${si}" title="Search HSR 2021 / NS by keyword &amp; add directly"><span class="material-icons" style="font-size:16px;color:var(--primary);">search</span></button><input class="qa-search-inp" data-qsearch-inp="${mi},${si}" placeholder="Search HSR / NS keyword..."></div><span class="mu" style="font-size:11.5px;">Type HSR Item No. or &quot;NS&quot; &amp; Enter, or search...</span></div><button type="button" class="btn btn-primary btn-sm" onclick="openHsrPicker(${mi},${si})">+ Add HSR / NS</button></div></td></tr>
     </tbody></table></div>
   </div>`;}).join('')}
  </div>`;
 }).join('')||renderEmptyState({icon:'playlist_add',title:'No Components in this Detailed Estimate Yet',subtitle:'Add a Main Component to start building your HSR 2021 & Non-Schedule item hierarchy.',ctaLabel:'Add Main Component',ctaOnclick:"$('btnAddMainComp').click()"});
 syncEstBulkBar();

 $('deHsrBasePill').textContent='A1: ₹'+f2(e.hsr);
 $('deNsBasePill').textContent='A2: ₹'+f2(e.ns);
 $('deHsrChargeRows').innerHTML=renderChargeCards(p.estimate.hsrCharges,e.hsrTaxInfo,'de_hsr');
 $('deNsChargeRows').innerHTML=renderChargeCards(p.estimate.nsCharges,e.nsTaxInfo,'de_ns');
 $('estAbstractOut').innerHTML=`<table class="std"><tbody>${e.T.map(t=>`<tr class="${t[2]||''}"><td>${esc(t[0])}</td><td class="r mono">₹ ${f2(t[1])}</td></tr>`).join('')}</tbody></table>`;
 document.querySelectorAll('select[data-ef="rateType"]').forEach(upgradeSearchableSelect);
 if(pendingNewItemFocus){
  const el=document.querySelector(`[data-newitem="${pendingNewItemFocus.mi},${pendingNewItemFocus.si}"]`);
  if(el){el.focus();el.scrollIntoView({block:'nearest'});}
 } else if(prevActiveNewKey!==undefined){
  const el=document.querySelector(`[data-newitem="${prevActiveNewKey}"]`);
  if(el){el.value=prevActiveNewVal||'';el.focus();}
 }
 renderEstUnitDivisor(p, e);
}
function updateEstDivOutput(p, e){
 const out=$('estDivOut'); if(!out||!p)return;
 const d=p.estimate.unitDivisor||{qty:'',unit:'sqm',desc:''};
 const q=+d.qty||0, u=d.unit||'sqm';
 if(q<=0){out.innerHTML='Enter Reference Qty (&gt; 0) to derive per-unit cost from Estimate Total.';return;}
 const perGrand=e.grand/q, perSub=e.sub/q;
 out.innerHTML=`<div>Grand Total / ${q} ${esc(u)} = <b style="color:var(--primary);font-size:13.5px;">₹${f2(perGrand)} / ${esc(u)}</b></div><div class="mu" style="font-size:11px;margin-top:2px;">Sub-Total only: ₹${f2(perSub)} / ${esc(u)}</div>`;
}
function renderEstUnitDivisor(p, e){
 if(!p||!$('estDivQty'))return;
 p.estimate.unitDivisor=p.estimate.unitDivisor||{qty:'',unit:'sqm',desc:''};
 const d=p.estimate.unitDivisor;
 if(document.activeElement!==$('estDivQty')) $('estDivQty').value=d.qty??'';
 if(document.activeElement!==$('estDivUnit')) $('estDivUnit').value=d.unit||'sqm';
 if(document.activeElement!==$('estDivDesc')) $('estDivDesc').value=d.desc||'';
 updateEstDivOutput(p, e);
}
['estDivQty','estDivUnit','estDivDesc'].forEach(id=>{
 const el=$(id); if(!el)return;
 const handler=()=>{
  const p=curProj(); if(!p)return;
  p.estimate.unitDivisor={qty:$('estDivQty').value,unit:$('estDivUnit').value||'sqm',desc:$('estDivDesc').value||''};
  updateEstDivOutput(p, calcEst(p));
  saveProjectsLocal();
 };
 el.oninput=handler; el.onchange=handler;
});
$('btnOpenUnitDiv')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 renderEstUnitDivisor(p,calcEst(p));
 $('unitDivModal')?.classList.add('open');
 setTimeout(()=>$('estDivQty')?.focus(),40);
});
$('btnPushRateToRce')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const e=calcEst(p), q=+$('estDivQty')?.value||0, u=$('estDivUnit')?.value||'sqm';
 if(q<=0){toast('Enter Reference Qty (> 0) first');$('estDivQty')?.focus();return;}
 if(e.grand<=0){toast('Detailed Estimate total must be > ₹0');return;}
 const rawRate=e.grand/q;
 const label=($('estDivDesc')?.value||'').trim()||`${p.meta?.work||'Estimate'} (Derived from Detailed Estimate)`;
 let newIt;
 if(u==='sqm'||u==='sft'){
  newIt={cat:'ca',d:label,q,u,rate:+(u==='sft'?(rawRate/SQFT):rawRate).toFixed(2)};
 } else if(u==='rmt'||u==='rft'){
  newIt={cat:'cl',d:label,q,u,rate:+(u==='rft'?(rawRate/FT):rawRate).toFixed(2)};
 } else {
  newIt={cat:'m',d:label,q,u:u==='nos'?'unit':u,rate:+rawRate.toFixed(2)};
 }
 p.rce.items.push(newIt);
 saveProjectsLocal(); renderAll();
 $('unitDivModal')?.classList.remove('open');
 toast(`Pushed derived rate (₹${f2(rawRate)}/${u}) to RCE!`);
 switchView('rce');
});
window.moveComp=(mi,d)=>{const a=curProj().estimate.components,ni=mi+d;if(ni<0||ni>=a.length)return;[a[mi],a[ni]]=[a[ni],a[mi]];renderAll();};
window.moveSub=(mi,si,d)=>{const a=curProj().estimate.components[mi].subs,ni=si+d;if(ni<0||ni>=a.length)return;[a[si],a[ni]]=[a[ni],a[si]];renderAll();};
window.moveItem=(mi,si,ii,d)=>{const a=curProj().estimate.components[mi].subs[si].items,ni=ii+d;if(ni<0||ni>=a.length)return;[a[ii],a[ni]]=[a[ni],a[ii]];renderAll();};
window.dupSub=(mi,si)=>{const a=curProj().estimate.components[mi].subs,cp=JSON.parse(JSON.stringify(a[si]));cp.id='sc_'+Date.now();cp.name+=' (Copy)';cp.items.forEach(x=>x.id='it_'+Date.now()+'_'+Math.random());a.splice(si+1,0,cp);renderAll();toast('Sub-Component duplicated!');};
window.dupItem=(mi,si,ii)=>{const a=curProj().estimate.components[mi].subs[si].items,cp=JSON.parse(JSON.stringify(a[ii]));cp.id='it_'+Date.now()+'_'+Math.random();a.splice(ii+1,0,cp);renderAll();toast('Item duplicated!');};
window.jumpToItem=id=>{const el=document.querySelector(`[data-itemid="${id}"]`);if(!el)return;el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.add('item-flash');setTimeout(()=>el.classList.remove('item-flash'),1400);};
function syncEstBulkBar(){
 const cks=[...document.querySelectorAll('.est-item-ck:checked')];
 $('estBulkBar').style.display=cks.length?'flex':'none';
 $('estBulkCount').textContent=`${cks.length} selected`;
}
$('estSearch').oninput=renderEstimate;
$('btnEstSearchToggle').onclick=()=>{
 const inp=$('estSearch');
 const open=inp.style.width==='220px';
 if(open&&!inp.value){inp.style.width='0';inp.style.opacity='0';inp.style.padding='0';}
 else{inp.style.width='220px';inp.style.opacity='1';inp.style.padding='3px 6px';inp.focus();}
};
$('estSearch').onblur=()=>{if(!$('estSearch').value){$('estSearch').style.width='0';$('estSearch').style.opacity='0';$('estSearch').style.padding='0';}};
$('btnEstFilterToggle').onclick=()=>{
 const sel=$('estCompFilter'), show=sel.style.display==='none';
 sel.style.display=show?'inline-block':'none';
 if(show) sel.focus();
};
$('estCompFilter').onchange=renderEstimate;
$('btnToggleDescLines').onclick=()=>{estClipLines=!estClipLines;syncEstToolbarState();};
$('btnEstZeroOnly')?.addEventListener('click',()=>{estZeroOnly=false;renderEstimate();});
let estSelectMode=false;
$('btnEstSelectToggle')?.addEventListener('click',()=>{
 estSelectMode=!estSelectMode;
 $('btnEstSelectToggle').className=estSelectMode?'btn btn-primary btn-sm':'btn btn-ghost btn-sm';
 renderEstimate();
});
// Smart Directional Row Reorder (Horizontal drag selects text; Vertical drag or Drag-Handle moves row)
function enableSmartRowReorder(containerEl, attrName, onReorder){
 if(!containerEl)return;
 let state=null;
 const clearMarkers=()=>{
  containerEl.querySelectorAll('tr.est-drag-over, tr.is-dragging').forEach(x=>x.classList.remove('est-drag-over','is-dragging'));
  document.body.classList.remove('cm-row-dragging');
 };
 containerEl.addEventListener('mousedown',e=>{
  if(e.button!==0)return;
  const tr=e.target.closest(`tr[${attrName}]`); if(!tr)return;
  const fromHandle=!!e.target.closest('.drag-handle');
  if(!fromHandle && e.target.closest('input,select,textarea,button,a,label,.ss-wrap,.rate-amt-btn')) return;
  state={srcTr:tr,srcKey:tr.getAttribute(attrName),startX:e.clientX,startY:e.clientY,active:fromHandle,disarmed:false,dstTr:null};
  if(fromHandle){
   e.preventDefault();
   tr.classList.add('is-dragging');
   document.body.classList.add('cm-row-dragging');
  }
 });
 document.addEventListener('mousemove',e=>{
  if(!state||state.disarmed)return;
  if(!state.active){
   const dx=Math.abs(e.clientX-state.startX), dy=Math.abs(e.clientY-state.startY);
   if(dx<6 && dy<6)return;
   if(dx>=dy){state.disarmed=true;state=null;return;} // Horizontal drag -> allow native text selection
   state.active=true;
   try{window.getSelection()?.removeAllRanges();}catch(_){}
   state.srcTr.classList.add('is-dragging');
   document.body.classList.add('cm-row-dragging');
  }
  const under=document.elementFromPoint(e.clientX,e.clientY)?.closest(`tr[${attrName}]`);
  containerEl.querySelectorAll('tr.est-drag-over').forEach(x=>x.classList.remove('est-drag-over'));
  if(under && under!==state.srcTr && containerEl.contains(under)){
   under.classList.add('est-drag-over');
   state.dstTr=under;
  } else {
   state.dstTr=null;
  }
 });
 document.addEventListener('mouseup',()=>{
  if(!state)return;
  const {active,srcKey,dstTr}=state;
  state=null;
  clearMarkers();
  if(active && dstTr){
   const dstKey=dstTr.getAttribute(attrName);
   if(dstKey && dstKey!==srcKey) onReorder(srcKey,dstKey);
  }
 });
}
enableSmartRowReorder($('estTree'),'data-dragloc',(srcKey,dstKey)=>{
 const [smi,ssi,sii]=srcKey.split(',').map(Number), [dmi,dsi,dii]=dstKey.split(',').map(Number);
 const p=curProj(); if(!p)return;
 if(smi===dmi&&ssi===dsi&&sii!==dii){
  const arr=p.estimate.components[smi].subs[ssi].items;
  const [moved]=arr.splice(sii,1);
  arr.splice(dii,0,moved);
  renderAll();
 } else if(p.estimate.components[dmi]?.subs[dsi] && p.estimate.components[smi]?.subs[ssi]){
  const [moved]=p.estimate.components[smi].subs[ssi].items.splice(sii,1);
  p.estimate.components[dmi].subs[dsi].items.splice(dii,0,moved);
  renderAll();
 }
});

// Expandable Inline Quick-Search inside Active Quick-Add Rows
let qaMenuEl=null, qaTargetCoord=null, qaTimer=null, qaResults=[];
function closeQaDropdown(){if(qaMenuEl){qaMenuEl.classList.remove('open');}}
function ensureQaDropdown(){
 if(qaMenuEl) return qaMenuEl;
 qaMenuEl=document.createElement('div');
 qaMenuEl.className='qa-dropdown';
 document.body.appendChild(qaMenuEl);
 document.addEventListener('click',e=>{
  if(!e.target.closest('.qa-search-wrap')&&!e.target.closest('.qa-dropdown')) closeQaDropdown();
 });
 $('workspaceScroll')?.addEventListener('scroll',closeQaDropdown,{passive:true});
 return qaMenuEl;
}
async function runInlineQaSearch(inp){
 const q=inp.value.trim(), dd=ensureQaDropdown();
 if(!q){dd.classList.remove('open');return;}
 const rect=inp.getBoundingClientRect();
 dd.style.left=Math.min(rect.left,Math.max(8,window.innerWidth-360))+'px';
 if(rect.bottom+240>window.innerHeight){dd.style.top='auto';dd.style.bottom=(window.innerHeight-rect.top+4)+'px';}
 else{dd.style.bottom='auto';dd.style.top=(rect.bottom+4)+'px';}
 dd.innerHTML='<div class="mu" style="padding:8px 10px;font-size:12px;">Searching HSR &amp; NS...</div>';
 dd.classList.add('open');
 const [nsMatches,hsrRes]=await Promise.all([
  searchNsDatabase(q).catch(()=>[]),
  sbClient?Promise.resolve(sbClient.rpc('search_hsr_public_v2',{p_query:q,p_chapters:null,p_sources:null,p_page:1})).then(r=>r.data||[]).catch(()=>[]):Promise.resolve([])
 ]);
 const items=[];
 (hsrRes||[]).slice(0,12).forEach(x=>{
  const rates=extractHsrRates(x), tmp={code:x.item_no,rates,isNs:false};
  const rt=pickDefaultRateType(tmp), br=rates[rt]??getHsrRate(x), fac=parseHsrNum(x.factor_instr)||1, prm=parseHsrNum(x.premium_pct)||0;
  items.push({code:x.item_no,source:x.source||'HSR 2021',isNs:false,desc:x.description,unit:x.unit,rates,rateType:rt,baseRate:br,factor:fac,premPct:prm,rate:calcFinalRate({baseRate:br,factor:fac,premPct:prm})});
 });
 (nsMatches||[]).slice(0,6).forEach(x=>{
  items.push({code:x.item_no||'NS',source:x.source||'NS Rate',isNs:true,desc:x.description,unit:x.unit,rates:{'NS Rate':+x.rate||0},rateType:'NS Rate',baseRate:+x.rate||0,factor:1,premPct:0,rate:+x.rate||0,date:x.date||''});
 });
 qaResults=items;
 if(!items.length){dd.innerHTML='<div class="mu" style="padding:10px;font-size:12px;">No matching HSR / NS items found.</div>';return;}
 dd.innerHTML=items.map((x,idx)=>`<button type="button" class="qa-opt" data-qaidx="${idx}">
  <div style="min-width:0;flex:1;"><div><span class="pill ${x.isNs?'pill-amber':'pill-blue'}" style="font-size:10px;padding:1px 6px;">${esc(x.code)}</span> <span class="mu" style="font-size:10px;">${esc(x.source)}</span></div><div style="margin-top:3px;color:var(--text);line-height:1.3;">${esc(x.desc.slice(0,110))}${x.desc.length>110?'...':''}</div></div>
  <div class="mono" style="text-align:right;font-weight:700;color:var(--primary);white-space:nowrap;">₹${f2(x.rate)}<div class="mu" style="font-weight:400;font-size:10.5px;">/${esc(x.unit)}</div></div>
 </button>`).join('');
 dd.querySelectorAll('[data-qaidx]').forEach(btn=>{
  btn.onclick=()=>{
   const picked=qaResults[+btn.dataset.qaidx]; if(!picked||!qaTargetCoord)return;
   const [mi,si]=qaTargetCoord.split(',').map(Number), p=curProj();
   const sub=p?.estimate?.components?.[mi]?.subs?.[si]; if(!sub)return;
   const newIt={id:'it_'+Date.now()+'_'+Math.random(),...picked,unitSys:PREFS.deUnit||'metric',meas:[]};
   sub.items.push(newIt);
   if(!newIt.isNs) fetchItemBreakup(newIt);
   closeQaDropdown();
   renderAll(); toast(`Added ${newIt.code}`);
  };
 });
}
$('estTree').addEventListener('click',e=>{
 const btn=e.target.closest('[data-qsearch-btn]');
 if(btn){
  const wrap=btn.closest('.qa-search-wrap'), inp=wrap?.querySelector('[data-qsearch-inp]');
  if(wrap&&inp){
   const wasOpen=wrap.classList.contains('open');
   document.querySelectorAll('.qa-search-wrap.open').forEach(w=>{if(w!==wrap)w.classList.remove('open');});
   if(wasOpen&&!inp.value.trim()){wrap.classList.remove('open');closeQaDropdown();}
   else{wrap.classList.add('open');qaTargetCoord=btn.dataset.qsearchBtn;setTimeout(()=>inp.focus(),20);}
  }
 }
});
$('estTree').addEventListener('input',e=>{
 const inp=e.target.closest('[data-qsearch-inp]'); if(!inp)return;
 qaTargetCoord=inp.dataset.qsearchInp;
 clearTimeout(qaTimer);
 qaTimer=setTimeout(()=>runInlineQaSearch(inp),220);
});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.classList.contains('est-sub-ck')){
  const tbl=t.closest('table'); if(tbl) tbl.querySelectorAll('.est-item-ck').forEach(c=>c.checked=t.checked);
  syncEstBulkBar();
 } else if(t.classList.contains('est-item-ck')){ syncEstBulkBar(); }
});
$('estBulkClr').onclick=()=>{document.querySelectorAll('.est-item-ck,.est-sub-ck').forEach(c=>c.checked=false);syncEstBulkBar();};
$('estBulkApplyRt').onclick=()=>{
 const p=curProj(), rt=$('estBulkRt').value, cks=[...document.querySelectorAll('.est-item-ck:checked')];
 if(!p||!cks.length)return;
 cks.forEach(c=>{
  const[mi,si,ii]=c.dataset.ick.split(',').map(Number), it=p.estimate.components[mi]?.subs[si]?.items[ii];
  if(!it||it.isNs)return;
  it.rateType=rt;
  if(it.rates&&it.rates[rt]>0){it.baseRate=it.rates[rt];it.rate=calcFinalRate(it);}
  else fetchItemBreakup(it);
 });
 renderAll(); toast(`Updated Rate Type to ${rt}`);
};
$('estBulkDel').onclick=()=>{
 const p=curProj(), cks=[...document.querySelectorAll('.est-item-ck:checked')];
 if(!p||!cks.length)return;
 const coords=cks.map(c=>c.dataset.ick.split(',').map(Number)).sort((a,b)=>b[0]-a[0]||b[1]-a[1]||b[2]-a[2]);
 coords.forEach(([mi,si,ii])=>p.estimate.components[mi]?.subs[si]?.items.splice(ii,1));
 renderAll(); toast(`Deleted ${coords.length} item(s)`);
};
window.loadLetterView=function loadLetterView(){
 const fr=$('letterHostFrame'); if(!fr)return;
 if(!fr.getAttribute('src')) fr.setAttribute('src',fr.dataset.src||'letter.html?embed=1');
};
function collectLetterProjPayload(){
 const p=typeof curProj==='function'?curProj():null;
 if(!p) return null;
 const res=typeof calcEst==='function'?calcEst(p):null;
 const comps=Array.isArray(res?.components)?res.components.map(c=>({name:c.name||'Component',amount:Number(c.total||c.subTotal||0)})):[];
 return {
  work:p.meta?.work||'',
  dept:p.meta?.dept||PREFS?.dept||'',
  division:p.meta?.division||PREFS?.office||'',
  district:p.meta?.district||PREFS?.district||'',
  amount:res?.gt||0,
  components:comps
 };
}
function postToLetterFrame(msg, toastText){
 const fr=$('letterHostFrame'); if(!fr)return;
 const send=()=>{
  try{
   fr.contentWindow?.postMessage(msg,'*');
   if(toastText) toast(toastText);
  }catch(_){}
 };
 if(!fr.getAttribute('src')){fr.addEventListener('load',send,{once:true});window.loadLetterView();}
 else send();
}
$('btnLetterPrefillProj')?.addEventListener('click',()=>{
 const payload=collectLetterProjPayload();
 if(!payload){toast('Open a Project Folder first to prefill its details');return;}
 postToLetterFrame({type:'CM_LETTER_PREFILL',...payload},'Prefilled Letter Subject & From from active project!');
});
$('letterSampleBar')?.addEventListener('click',e=>{
 const btn=e.target.closest('[data-lsample]'); if(!btn)return;
 const sample=btn.dataset.lsample;
 const payload=collectLetterProjPayload();
 postToLetterFrame({type:'CM_LETTER_SAMPLE',sample,project:payload},`Loaded sample: ${btn.textContent.trim()}`);
});
window.flashSection=id=>{const el=document.getElementById(id);if(!el)return;setTimeout(()=>{el.classList.add('item-flash');setTimeout(()=>el.classList.remove('item-flash'),1400);},80);};
window._nsDbCache=[]; window._nsDbLoadedAt=0; window._nsEditingExisting=false;
async function fetchCloudNsDb(force=false){
 if(!sbClient) return window._nsDbCache;
 if(!force && window._nsDbCache.length && (Date.now()-window._nsDbLoadedAt<60000)) return window._nsDbCache;
 try{
  const {data,error}=await sbClient.from('NS_DB').select('*').limit(1000);
  if(!error && Array.isArray(data)){
   window._nsDbCache=data.filter(r=>r&&r.Item_Description).map(r=>({
    item_no:String(r.Unique_ID||r.item_no||'').trim()||'NS',
    category:String(r.Category||'Uncategorized').trim(),
    description:String(r.Item_Description||'').trim(),
    unit:String(r.Unit||'Unit').trim(),
    rate:+(r.Rate||0),
    source:String(r.Source||'NS_DB').trim(),
    dept:String(r.Department||'').trim(),
    district:String(r.District||'').trim(),
    block:String(r.Block_Tehsil||r.block_tehsil||r.block||'').trim(),
    brand:String(r.Brand_Make||r.brand_make||r.brand||'').trim(),
    createdBy:String(r.Created_By||r.created_by||'').trim(),
    date:String(r.Date_Item||'').trim(),
    analysis:r.analysis&&typeof r.analysis==='object'?r.analysis:null,
    scope:'shared',
    isNs:true,
    fromCloud:true
   }));
   window._nsDbLoadedAt=Date.now();
  }
 }catch(_){}
 return window._nsDbCache;
}
function nsLibKey(){return sbSession?.user?.id?uKey('cm_ns_library',sbSession.user.id):'cm_ns_library';}
function getLocalNsLib(){
 const map=new Map();
 const add=x=>{
  if(!x||!x.description)return;
  const k=String(x.item_no||'').trim().toUpperCase()||('NS|'+x.description.slice(0,40));
  if(!map.has(k)) map.set(k,x);
 };
 try{
  const raw=JSON.parse(localStorage.getItem(nsLibKey())||'[]');
  if(Array.isArray(raw)) raw.forEach(add);
 }catch(_){}
 if(Array.isArray(PREFS.userNsItems)) PREFS.userNsItems.forEach(add);
 return [...map.values()];
}
window.getAllNsItems=function(){
 const map=new Map();
 const put=x=>{
  if(!x||!(x.description||x.Item_Description))return;
  const k=String(x.item_no||x.Unique_ID||'').trim().toUpperCase()||('NS|'+String(x.description||'').slice(0,40));
  if(!map.has(k)) map.set(k,x);
 };
 getLocalNsLib().forEach(put);
 (Array.isArray(window._nsDbCache)?window._nsDbCache:[]).forEach(put);
 return [...map.values()];
};
function saveLocalNsLib(item){
 const kUp=String(item.item_no||'').trim().toUpperCase();
 let existing=[];
 try{existing=JSON.parse(localStorage.getItem(nsLibKey())||'[]');}catch(_){existing=[];}
 if(!Array.isArray(existing)) existing=[];
 const next=[item,...existing.filter(x=>String(x.item_no||'').trim().toUpperCase()!==kUp)];
 try{localStorage.setItem(nsLibKey(),JSON.stringify(next));}catch(_){}
 if(item.scope==='personal'||!item.fromCloud){
  const pArr=Array.isArray(PREFS.userNsItems)?PREFS.userNsItems:[];
  PREFS={...PREFS,userNsItems:[item,...pArr.filter(x=>String(x.item_no||'').trim().toUpperCase()!==kUp)]};
  if(sbClient&&sbSession?.user) Promise.resolve(sbClient.rpc('save_rce_preferences',{p_prefs:PREFS})).catch(()=>{});
 }
}
window.deleteLocalNsLib=code=>{
 const kUp=String(code||'').trim().toUpperCase();
 [nsLibKey(),'cm_ns_library'].forEach(k=>{
  try{
   const arr=JSON.parse(localStorage.getItem(k)||'[]');
   if(Array.isArray(arr)) localStorage.setItem(k,JSON.stringify(arr.filter(x=>String(x?.item_no||'').trim().toUpperCase()!==kUp)));
  }catch(_){}
 });
 if(Array.isArray(PREFS.userNsItems)){
  PREFS={...PREFS,userNsItems:PREFS.userNsItems.filter(x=>String(x?.item_no||'').trim().toUpperCase()!==kUp)};
  if(sbClient&&sbSession?.user) Promise.resolve(sbClient.rpc('save_rce_preferences',{p_prefs:PREFS})).catch(()=>{});
 }
};
function getNextNsCode(scope='shared'){
 if(scope==='personal'){
  const pNums=[];
  const scanP=c=>{const m=String(c||'').match(/^PNS[-_]?(\d+)$/i);if(m)pNums.push(parseInt(m[1],10));};
  getLocalNsLib().forEach(x=>scanP(x.item_no));
  (PROJECTS||[]).forEach(pr=>{
   (pr.estimate?.components||[]).forEach(mc=>(mc.subs||[]).forEach(sc=>(sc.items||[]).forEach(x=>{if(x.isNs)scanP(x.code);})));
   (pr.bill?.items||[]).forEach(bi=>{if(bi.isNs)scanP(bi.code);});
  });
  const usedP=new Set(pNums);
  let pn=pNums.length?Math.max(...pNums)+1:1;
  while(usedP.has(pn)) pn++;
  return 'PNS-'+pn;
 }
 const cloudNums=[];
 (window._nsDbCache||[]).forEach(x=>{
  const m=String(x.item_no||'').match(/^NS[-_]?(\d+)$/i);
  if(m) cloudNums.push(parseInt(m[1],10));
 });
 const used=new Set(cloudNums);
 let n=cloudNums.length?Math.max(...cloudNums)+1:1;
 while(used.has(n)) n++;
 return 'NS-'+n;
}
async function syncNextNsCodeToInput(){
 await fetchCloudNsDb(true);
 if(!window._nsEditingExisting && $('nsCreateModal')?.classList.contains('open') && $('nsCode')){
  $('nsCode').value=getNextNsCode($('nsScope')?.value||'shared');
 }
}
async function searchNsDatabase(q, terms=[], filters={}){
 await fetchCloudNsDb(false);
 const localAnalysisMap=new Map();
 getLocalNsLib().forEach(x=>{if(x?.item_no&&x.analysis)localAnalysisMap.set(String(x.item_no).trim().toUpperCase(),x.analysis);});
 const map=new Map(), p=curProj();
 const push=x=>{
  if(!x||!x.description)return;
  const codeUp=String(x.item_no||'NS').trim().toUpperCase();
  const k=(codeUp&&codeUp!=='NS')?codeUp:('NS|'+x.description.slice(0,50));
  if(!map.has(k)){
   map.set(k,{...x,analysis:x.analysis||localAnalysisMap.get(codeUp)||null});
  } else {
   const cur=map.get(k);
   if(!cur.analysis&&x.analysis) cur.analysis=x.analysis;
   ['dept','district','block','brand','createdBy'].forEach(f=>{if(!cur[f]&&x[f])cur[f]=x[f];});
  }
 };
 (window._nsDbCache||[]).forEach(push);
 getLocalNsLib().forEach(push);
 if(p)p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{if(x.isNs)push({item_no:x.code||'NS',category:x.category||'',source:x.source||'Project NS',dept:x.dept||p.meta?.dept||'',district:x.district||p.meta?.district||'',block:x.block||p.meta?.tehsil||'',brand:x.brand||'',scope:x.scope||'personal',description:x.desc,unit:x.unit,rate:x.rate,date:x.date||'',isNs:true,analysis:x.analysis||null});})));
 const all=[...map.values()].sort((a,b)=>compareItemNo(a.item_no,b.item_no));
 const myEmail=(sbSession?.user?.email||'').toLowerCase();
 return all.filter(x=>{
  if(filters.scope==='mine'){
   if(!(x.scope==='personal'||!x.fromCloud||(myEmail&&(x.createdBy||'').toLowerCase()===myEmail))) return false;
  }
  if(filters.dept && (x.dept||'').toLowerCase()!==filters.dept.toLowerCase()) return false;
  if(filters.district && (x.district||'').toLowerCase()!==filters.district.toLowerCase()) return false;
  if(filters.block && (x.block||'').toLowerCase()!==filters.block.toLowerCase()) return false;
  if(filters.brand && (x.brand||'').toLowerCase()!==filters.brand.toLowerCase()) return false;
  if(!q) return true;
  const ts=terms.length?terms:[q];
  const hay=((x.item_no||'')+' '+(x.category||'')+' '+(x.source||'')+' '+(x.dept||'')+' '+(x.district||'')+' '+(x.block||'')+' '+(x.brand||'')+' '+(x.createdBy||'')+' '+x.description).toLowerCase();
  return ts.every(t=>hay.includes(t.toLowerCase()));
 });
}
async function fetchItemBreakup(it, silent=true){
 if(!it||it.isNs||it._breakupLoaded||!sbClient||!sbSession?.user) return false;
 try{
  const {data,error}=await sbClient.rpc('get_hsr_item_breakup',{p_item_no:it.code,p_source:it.source||'HSR 2021'});
  if(error||!Array.isArray(data)||!data[0]) return false;
  const row=data[0]; it.rates=it.rates||{};
  if(+row.labour>0)it.rates['Labour Rate']=+row.labour;
  if(+row.material>0)it.rates['Material Rate']=+row.material;
  if(+row.machinery>0)it.rates['Machinery Rate']=+row.machinery;
  it._breakupLoaded=true;
  if(it.rates[it.rateType]>0){it.baseRate=it.rates[it.rateType];it.rate=calcFinalRate(it);}
  renderEstimate(); return true;
 }catch(_){if(!silent)toast('Could not load breakup rates');return false;}
}
async function quickLookupItem(codeRaw){
 const code=codeRaw.trim(); if(!code)return null;
 if(/^ns$/i.test(code)) return 'OPEN_NS_PICKER';
 if(/^p?ns[-_\s]?\d+/i.test(code)){
  const nsMatches=await searchNsDatabase(code);
  const exact=nsMatches.find(x=>String(x.item_no).toLowerCase()===code.toLowerCase())||nsMatches[0];
  if(exact) return {id:'it_'+Date.now()+'_'+Math.random(),code:exact.item_no,source:exact.source||'NS Rate',isNs:true,desc:exact.description,unit:exact.unit,rates:{'NS Rate':exact.rate},rateType:'NS Rate',baseRate:exact.rate,factor:1,premPct:0,rate:exact.rate,date:exact.date||'',unitSys:PREFS.deUnit||'metric',meas:[]};
  return null;
 }
 let found=null;
 const chapMatch=code.match(/^(\d+)\./), chapArr=chapMatch?[chapMatch[1]]:null;
 if(sbClient){try{const{data}=await sbClient.rpc('search_hsr_public_v2',{p_query:code,p_chapters:chapArr,p_sources:null,p_page:1});if(Array.isArray(data)&&data.length){const exact=data.filter(x=>String(x.item_no).toLowerCase()===code.toLowerCase());const pool=exact.length?exact:data;pool.sort((a,b)=>getSourcePriority(b.source)-getSourcePriority(a.source));found=pool[0];}}catch(_){}}
 if(!found)return null;
 const rates=extractHsrRates(found), tmp={code:found.item_no,rates,isNs:false};
 const rtType=pickDefaultRateType(tmp), rt=rates[rtType]??getHsrRate(found);
 const fac=+(found.factor_instr??1)||1, prm=+(found.premium_pct??0)||0;
 const fRate=calcFinalRate({baseRate:rt,factor:fac,premPct:prm});
 const itObj={id:'it_'+Date.now()+'_'+Math.random(),code:found.item_no,source:found.source||'HSR 2021',isNs:false,desc:found.description,unit:found.unit,rates,rateType:rtType,baseRate:rt,factor:fac,premPct:prm,rate:fRate,unitSys:PREFS.deUnit||'metric',meas:[]};
 fetchItemBreakup(itObj);
 return itObj;
}
// Searchable Dropdown Helper (Site-Wide Consistent, Keyboard-Friendly)
let ssDocClickBound=false;
function closeAllSsMenus(except=null){
 document.querySelectorAll('.ss-menu.open').forEach(m=>{
  if(m!==except){m.classList.remove('open');m.closest('.ss-wrap')?.classList.remove('open');}
 });
}
function upgradeSearchableSelect(sel){
 if(!sel||sel.dataset.native==='1')return;
 let wrap=sel._ssWrap;
 if(!wrap){
  wrap=document.createElement('div'); wrap.className='ss-wrap';
  const origDisplay=sel.style.display;
  wrap.style.cssText=sel.style.cssText;
  if(origDisplay==='none') wrap.style.display='none';
  sel.parentNode.insertBefore(wrap,sel);
  sel.style.display='none';
  wrap.appendChild(sel);
  const btn=document.createElement('button'); btn.type='button'; btn.className='ss-btn';
  const menu=document.createElement('div'); menu.className='ss-menu';
  menu.innerHTML='<input class="ss-search" placeholder="Type to search..."><div class="ss-list"></div>';
  wrap.appendChild(btn); wrap.appendChild(menu);
  sel._ssWrap=wrap; sel._ssBtn=btn; sel._ssMenu=menu;
  const searchInp=menu.querySelector('.ss-search'); let hiIdx=-1;
  const openMenu=(initChar='')=>{
   closeAllSsMenus(menu);
   const r=btn.getBoundingClientRect(), spaceBelow=window.innerHeight-r.bottom;
   menu.style.left=Math.max(8,Math.min(r.left,window.innerWidth-260))+'px';
   menu.style.minWidth=Math.max(r.width,210)+'px';
   if(spaceBelow<250&&r.top>250){menu.style.top='auto';menu.style.bottom=(window.innerHeight-r.top+4)+'px';}
   else{menu.style.bottom='auto';menu.style.top=(r.bottom+4)+'px';}
   menu.classList.add('open'); wrap.classList.add('open');
   searchInp.value=initChar; hiIdx=-1; renderSsOpts(initChar);
   setTimeout(()=>searchInp.focus(),10);
  };
  btn.onclick=e=>{e.stopPropagation(); if(sel.disabled)return; if(menu.classList.contains('open'))closeAllSsMenus(); else openMenu('');};
  btn.onkeydown=e=>{
   if(sel.disabled)return;
   if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Enter'||e.key===' '){e.preventDefault();openMenu('');}
   else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();openMenu(e.key);}
  };
  searchInp.oninput=e=>{hiIdx=-1;renderSsOpts(e.target.value);};
  searchInp.onkeydown=e=>{
   const opts=[...menu.querySelectorAll('.ss-opt')];
   if(e.key==='ArrowDown'){e.preventDefault();hiIdx=Math.min(hiIdx+1,opts.length-1);opts.forEach((o,i)=>o.classList.toggle('hi',i===hiIdx));if(opts[hiIdx])opts[hiIdx].scrollIntoView({block:'nearest'});}
   else if(e.key==='ArrowUp'){e.preventDefault();hiIdx=Math.max(hiIdx-1,0);opts.forEach((o,i)=>o.classList.toggle('hi',i===hiIdx));if(opts[hiIdx])opts[hiIdx].scrollIntoView({block:'nearest'});}
   else if(e.key==='Enter'){e.preventDefault();const target=opts[hiIdx>=0?hiIdx:0];if(target)target.click();}
   else if(e.key==='Escape'||e.key==='Tab'){closeAllSsMenus();if(e.key==='Escape'){e.preventDefault();btn.focus();}}
  };
  menu.onclick=e=>e.stopPropagation();
  if(!ssDocClickBound){ssDocClickBound=true;document.addEventListener('click',()=>closeAllSsMenus());}
 }
 function renderSsOpts(q){
  const ql=(q||'').toLowerCase().trim(), list=sel._ssMenu.querySelector('.ss-list');
  const html=[];
  [...sel.children].forEach(ch=>{
   if(ch.tagName==='OPTGROUP'){
    const opts=[...ch.children].filter(o=>!ql||o.textContent.toLowerCase().includes(ql)||ch.label.toLowerCase().includes(ql));
    if(opts.length){
     html.push(`<div class="ss-grp">${esc(ch.label)}</div>`);
     opts.forEach(o=>html.push(`<div class="ss-opt ${o.value===sel.value?'sel':''}" data-ssval="${esc(o.value)}">${esc(o.textContent)}</div>`));
    }
   } else if(ch.tagName==='OPTION'){
    if(!ql||ch.textContent.toLowerCase().includes(ql)) html.push(`<div class="ss-opt ${ch.value===sel.value?'sel':''}" data-ssval="${esc(ch.value)}">${esc(ch.textContent)}</div>`);
   }
  });
  list.innerHTML=html.join('')||'<div class="mu" style="padding:8px;">No matching option</div>';
  list.querySelectorAll('.ss-opt').forEach(d=>d.onclick=()=>{
   sel.value=d.dataset.ssval; sel.dispatchEvent(new Event('change',{bubbles:true}));
   sel.dispatchEvent(new Event('input',{bubbles:true}));
   const txt=sel.options[sel.selectedIndex]?.textContent||'Select...';
   sel._ssBtn.textContent=txt; sel._ssBtn.title=txt;
   closeAllSsMenus(); sel._ssBtn.focus();
  });
 }
 const txt=sel.options[sel.selectedIndex]?.textContent||'Select...';
 sel._ssBtn.textContent=txt; sel._ssBtn.title=sel.disabled?(sel.title||txt):txt;
 sel._ssBtn.disabled=!!sel.disabled;
 sel._ssBtn.style.opacity=sel.disabled?'0.65':'1';
 sel._ssBtn.style.cursor=sel.disabled?'not-allowed':'pointer';
}
function syncSearchableSelect(sel){
 if(!sel||sel.dataset.native==='1')return;
 if(!sel._ssWrap) upgradeSearchableSelect(sel);
 if(sel._ssBtn){
  const txt=sel.options[sel.selectedIndex]?.textContent||'Select...';
  sel._ssBtn.textContent=txt; sel._ssBtn.title=sel.disabled?(sel.title||txt):txt;
  sel._ssBtn.disabled=!!sel.disabled;
  sel._ssBtn.style.opacity=sel.disabled?'0.65':'1';
  sel._ssBtn.style.cursor=sel.disabled?'not-allowed':'pointer';
 }
 if(sel._ssMenu){
  sel._ssMenu.querySelectorAll('.ss-opt').forEach(o=>o.classList.toggle('sel',o.dataset.ssval===sel.value));
 }
}
function upgradeAllSelects(root=document){
 root.querySelectorAll('select:not([data-native="1"])').forEach(upgradeSearchableSelect);
}

// Reports: DOQ, AOC, Resources Analysis & Abstract, and HEWP Export
$('btnOpenDeCharges').onclick=()=>$('deChargesModal').classList.add('open');
let rptRenderFn=null;
function showReportModal(title, html, showHideZero=false){
 $('rptTitle').textContent=title; $('rptBody').innerHTML=html;
 $('rptHideZeroWrap').style.display=showHideZero?'inline-flex':'none';
 $('reportModal').classList.add('open');
}
$('rptHideZero').onchange=()=>{if(rptRenderFn)rptRenderFn();};
$('btnRptCsv').onclick=()=>{
 const rTab=$('resRptTabs')?.querySelector('button.on')?.dataset.rtab;
 const root=rTab==='analysis'?$('rtab-analysis'):(rTab==='abstract'?$('rtab-abstract'):(rTab==='justification'?$('rtab-justification'):$('rptBody')));
 const tbls=[...root.querySelectorAll('table')].filter(t=>t.offsetParent!==null);
 if(!tbls.length){toast('No visible table to export');return;}
 const lines=[];
 tbls.forEach((tbl,ti)=>{
  if(ti>0)lines.push('');
  [...tbl.querySelectorAll('tr')].forEach(tr=>{
   if(tr.style.display==='none')return;
   const cells=[...tr.children].map(td=>{
    const inp=td.querySelector('input');
    const txt=(inp?inp.value:td.innerText).replace(/\s+/g,' ').trim();
    return '"'+txt.replace(/"/g,'""')+'"';
   });
   lines.push(cells.join(','));
  });
 });
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}));
 a.download=($('rptTitle').textContent||'Report').replace(/[^a-z0-9]+/gi,'_')+'.csv';
 a.click(); toast('Downloaded CSV for Excel!');
};
function printReportHelper(){
 let title=$('rptTitle').textContent, bodyHtml=$('rptBody').innerHTML;
 const rTab=$('resRptTabs')?.querySelector('button.on')?.dataset.rtab;
 if(rTab==='analysis'){title='Resource Analysis';bodyHtml=$('rtab-analysis')?.innerHTML||bodyHtml;}
 else if(rTab==='abstract'){title='Resource Abstract';bodyHtml=$('rtab-abstract')?.innerHTML||bodyHtml;}
 else if(rTab==='justification'){title='Market Rate Justification Statement';bodyHtml=$('rtab-justification')?.innerHTML||bodyHtml;}
 printDocument(title, bodyHtml);
}
$('btnRptPrint').onclick=printReportHelper;
 let ACTIVE_REP_TAB='overview', ACTIVE_REP_SCOPE='estimate', REP_BILL_RES_MODE='present';
function getReportScopes(p){
 const out=[
  {key:'estimate',label:'Detailed Estimate',kind:'estimate'},
  {key:'rce',label:'Rough Cost (PAR)',kind:'rce'}
 ];
 if(!p)return out;
 if((p.dnit?.items||[]).length) out.push({key:'dnit',label:'DNIT Abstract',kind:'dnit'});
 (p.variations||[]).forEach((vr,vi)=>{
  if(vr) out.push({key:`var_${vi}`,label:vr.title||`Variation ${vi+1}`,kind:'variation',varIdx:vi,varObj:vr});
 });
 const bills=typeof ensureBills==='function'?(ensureBills(p),p.bills):(Array.isArray(p.bills)?p.bills:[]);
 bills.forEach((bl,bi)=>{
  if(!bl)return;
  if(!bl.id) bl.id='b_'+(bi+1);
  out.push({key:`bill_${bl.id}`,label:bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`),kind:'bill',billIdx:bi,billObj:bl});
 });
 return out;
}
function getActiveReportScope(p){
 const scopes=getReportScopes(p);
 return scopes.find(s=>s.key===ACTIVE_REP_SCOPE)||scopes[0];
}
window.openReportsView=(tab='overview', scopeKey=null)=>{
 if(scopeKey) ACTIVE_REP_SCOPE=scopeKey;
 ACTIVE_REP_TAB=tab;
 switchView('reports');
};
function buildDoqHtml(p, hideZ=false, incEi=true, incBbs=true){
 const e=calcEst(p), rows=[]; let sr=1;
 p.estimate.components.forEach(mc=>{
  const mcRows=[];
  mc.subs.forEach(sc=>{
   const scRows=[];
   sc.items.forEach(it=>{
    const q=itemQty(it,e.qMap), rt=getItemRateType(it);
    if(hideZ && Math.abs(q)<1e-9){sr++;return;}
    scRows.push(`<tr style="background:#eef4ff;font-weight:600;"><td class="c">${sr++}</td><td>${esc(it.code)}</td><td>${esc(rt)}</td><td colspan="6">${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit)}</td></tr>`);
    (it.meas||[]).forEach(m=>{
     const mDesc=m.linkId?(`${m.desc||'Linked Qty'}${m.note?' — '+m.note:''}`):(m.desc||'—');
     const mL=m.linkId?((e.qMap[m.linkId]!=null)?e.qMap[m.linkId]:m.l):m.l;
     const mNo=m.linkId?fmtM3((m.linkPct??100)/100):fmtM3(m.no);
     scRows.push(`<tr><td></td><td></td><td></td><td>↳ ${esc(mDesc)}</td><td class="r mono">${mNo}</td><td class="r mono">${fmtM3(mL)}</td><td class="r mono">${fmtM3(m.b)}</td><td class="r mono">${fmtM3(m.h)}</td><td class="r mono">${fmtM3(m.direct)}</td><td class="r mono">${f3(rowMeasQty(m,it.unitSys||'metric',e.qMap))}</td><td></td></tr>`);
    });
   });
   if(scRows.length) mcRows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="11">Sub-Component: ${esc(sc.name)}</td></tr>`,...scRows);
  });
  if(mcRows.length) rows.push(`<tr class="tot"><td colspan="11">MAIN COMPONENT: ${esc(mc.name.toUpperCase())}</td></tr>`,...mcRows);
 });
 const eiSec=(incEi&&hasEiAnnexureData(p))?`<div style="page-break-before:always; margin-top:22px;"><h3 style="margin:0 0 8px; color:var(--primary); font-size:14px;">Annexure: Electrical Installation (EI) Fixture Schedule</h3>${buildEiAnnexureHtml(p)}</div>`:'';
 const bbsSec=(incBbs&&typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p))?`<div style="page-break-before:always; margin-top:22px;"><h3 style="margin:0 0 8px; color:var(--primary); font-size:14px;">Annexure: IS 2502 Bar Bending Schedule (Steel BBS)</h3>${buildBbsAnnexureHtml(p)}</div>`:'';
 return `<table class="std"><thead><tr><th style="width:40px;">S.No</th><th style="width:64px;">Item No</th><th style="width:76px;">Rate Type</th><th style="min-width:260px;">Description</th><th class="r" style="width:54px;">No.</th><th class="r" style="width:58px;">L</th><th class="r" style="width:54px;">B</th><th class="r" style="width:54px;">H</th><th class="r" style="width:72px;">Direct Qty</th><th class="r" style="width:76px;">Total Qty</th><th style="width:46px;">Unit</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="11" class="c mu">No items</td></tr>'}</tbody></table>${eiSec}${bbsSec}`;
}
function buildAocData(p, hideZ=false){
 const e=calcEst(p), rows=[]; let sr=1;
 p.estimate.components.forEach(mc=>{
  const mcRows=[];
  mc.subs.forEach(sc=>{
   const scRows=[];
   sc.items.forEach(it=>{
    const q=itemQty(it,e.qMap), rt=getItemRateType(it), br=getItemBaseRate(it), fac=+(it.factor??1), prem=Math.round(+(it.premPct??0)), fr=calcFinalRate(it), amt=Math.round(r2(q*fr));
    if(hideZ && Math.abs(q)<1e-9){sr++;return;}
    const rateBreak=it.isNs?'':`<div class="mu mono" style="font-size:10px;white-space:nowrap;">₹${f2(br)} × ${fac.toFixed(3)} + ${prem}%</div>`;
    scRows.push(`<tr><td class="c">${sr++}</td><td><b>${esc(it.code)}</b></td><td class="mu" style="font-size:11px;">${esc(it.source||'HSR')}</td><td style="line-height:1.38;">${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit)}</td><td style="font-size:11.5px;">${esc(rt)}</td><td class="r mono"><b>₹${f2(fr)}</b>${rateBreak}</td><td class="r mono"><b>₹${f2(amt)}</b></td></tr>`);
   });
   if(scRows.length) mcRows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="9">Sub-Component: ${esc(sc.name)}</td></tr>`,...scRows);
  });
  if(mcRows.length) rows.push(`<tr class="tot"><td colspan="9">MAIN COMPONENT: ${esc(mc.name.toUpperCase())}</td></tr>`,...mcRows);
 });
 const absHtml=`<table class="std" style="margin-top:14px;"><tbody>${e.T.map(t=>`<tr class="${t[2]||''}"><td>${esc(t[0])}</td><td class="r mono">₹ ${f2(t[1])}</td></tr>`).join('')}</tbody></table>`;
 const tableHtml=`<table class="std"><thead><tr><th style="width:40px;">S.No</th><th style="width:64px;">Item No.</th><th style="width:70px;">Source</th><th style="min-width:300px;">Description</th><th class="r" style="width:68px;">Qty</th><th style="width:46px;">Unit</th><th style="width:84px;">Rate Type</th><th class="r" style="width:108px;">Final Rate</th><th class="r" style="width:92px;">Amount</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="9" class="c mu">No items</td></tr>'}</tbody></table>${absHtml}`;
 const compBreakup=p.estimate.components.map(mc=>{
  let amt=0; mc.subs.forEach(sc=>sc.items.forEach(it=>{amt=r2(amt+r2(itemQty(it,e.qMap)*calcFinalRate(it)));}));
  return {name:mc.name,amt:Math.round(amt)};
 }).filter(x=>x.amt>0);
 const maxComp=Math.max(0,...compBreakup.map(x=>x.amt)), minComp=Math.min(...compBreakup.map(x=>x.amt));
 const allItems=[]; let aSr=1, measuredCnt=0, totalCnt=0;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{
  totalCnt++;
  const q=itemQty(it,e.qMap), amt=Math.round(r2(q*calcFinalRate(it)));
  if(Math.abs(q)>1e-9) measuredCnt++;
  if(amt>0) allItems.push({sr:aSr,code:it.code||'NS',desc:it.desc,qty:q,unit:it.unit,amt});
  aSr++;
 })));
 allItems.sort((a,b)=>b.amt-a.amt);
 const top10=allItems.slice(0,10), totSub=e.sub||1;
 const ovHtml=`<div class="grid" style="grid-template-columns:1fr 1fr;gap:14px;align-items:start;">
  <div class="card" style="margin:0;"><h2>Component-wise Cost Breakup</h2><table class="std"><thead><tr><th>Component</th><th class="r">Amount</th><th style="width:120px;">Share</th></tr></thead><tbody>${compBreakup.map(c=>{const pct=((c.amt/totSub)*100).toFixed(1);const badge=compBreakup.length>1?(c.amt===maxComp?' <span class="pill pill-blue" style="font-size:9.5px;">MAX</span>':(c.amt===minComp?' <span class="pill pill-gray" style="font-size:9.5px;">MIN</span>':'')):'';return `<tr><td><b>${esc(c.name)}</b>${badge}</td><td class="r mono">₹${f2(c.amt)}</td><td><div style="display:flex;align-items:center;gap:6px;"><div style="flex:1;height:7px;background:#e2e8f0;border-radius:4px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:var(--primary);"></div></div><span class="mono" style="font-size:11px;">${pct}%</span></div></td></tr>`;}).join('')||'<tr><td colspan="3" class="c mu">No measured items</td></tr>'}</tbody></table></div>
  <div class="card" style="margin:0;"><h2>Top Cost-Driving Items</h2><table class="std"><thead><tr><th>#</th><th>Code &amp; Description</th><th class="r">Amount</th><th class="r">%</th></tr></thead><tbody>${top10.map((x,idx)=>`<tr><td>${idx+1}</td><td><b>${esc(x.code)}</b> — ${esc(x.desc.slice(0,48))}${x.desc.length>48?'...':''}</td><td class="r mono">₹${f2(x.amt)}</td><td class="r mono">${((x.amt/totSub)*100).toFixed(1)}%</td></tr>`).join('')||'<tr><td colspan="4" class="c mu">No measured items</td></tr>'}</tbody></table></div>
 </div>`;
 return {e, tableHtml, ovHtml, measuredCnt, totalCnt};
}
function buildOverviewHtml(p){
 const rce=calcRce(p), bill=calcBill(p), aoc=buildAocData(p,false);
 const pctMeas=aoc.totalCnt?Math.round((aoc.measuredCnt/aoc.totalCnt)*100):0;
 const bento=`<div class="rep-bento">
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Rough Cost (RCE)</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--text);margin-top:4px;" title="₹${f2(rce.grand)}">${fmtCompactRs(rce.grand)}</div><div class="mu" style="font-size:11px;margin-top:2px;">${p.rce.items.length} item(s) • Say ₹${f2(rce.grand/1e5)} L</div></div>
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Detailed Estimate</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--primary);margin-top:4px;" title="₹${f2(aoc.e.grand)}">${fmtCompactRs(aoc.e.grand)}</div><div class="mu" style="font-size:11px;margin-top:2px;">Sub-total ₹${f2(aoc.e.sub)} + charges</div></div>
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Billed Net Payable</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--success);margin-top:4px;" title="₹${f2(bill.net)}">${fmtCompactRs(bill.net)}</div><div class="mu" style="font-size:11px;margin-top:2px;">${(p.bill?.items||[]).length} bill item(s)</div></div>
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Measurement Progress</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--text);margin-top:4px;">${aoc.measuredCnt} / ${aoc.totalCnt} <span style="font-size:12px;color:var(--subtext);">(${pctMeas}%)</span></div><div style="height:6px;background:#e2e8f0;border-radius:4px;margin-top:6px;overflow:hidden;"><div style="width:${pctMeas}%;height:100%;background:var(--primary);"></div></div></div>
 </div>`;
 return bento + aoc.ovHtml;
}
function buildRcePreviewHtml(p){
 const m=p.meta||{};
 return `<div class="bar" style="justify-content:space-between;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border);">
   <div><strong style="font-size:14.5px;color:var(--text);">ROUGH COST ESTIMATE (PLINTH AREA RATES)</strong><div class="mu" style="font-size:12px;">Work: <b>${esc(m.work||'—')}</b> • ${esc(m.dept||'Haryana PWD (B&R)')} • ${esc(m.area||'Rural')} • ${esc(fmtDMY(m.date||''))}</div></div>
   <button type="button" class="btn btn-soft btn-sm" onclick="$('btnRceCsv').click()"><span class="material-icons" style="font-size:14px;">download</span> Download Complete RCE CSV</button>
  </div>
  ${buildRceDocumentHtml(p,{incAbs:true,incCond:true,incDoq:true,incRules:false,notes:p.rce.printNotes||'',notesMode:rcePrtNotesMode})}
  <div class="mu" style="margin-top:22px;padding-top:12px;border-top:1px dashed var(--border);display:flex;justify-content:space-between;font-size:11.5px;"><span>Prepared by: ${esc(PREFS.sig1d||'Junior Engineer')}</span><span>Checked by: ${esc(PREFS.sig2d||'Sub-Divisional Engineer')}</span><span>Approved by: ${esc(PREFS.sig3d||'Executive Engineer')}</span></div>`;
}
function calcBillObject(p, bl){
 const savedBill=p.bill, savedIdx=p.activeBillIdx, savedTab=p.activeBillTab;
 p.bill=bl; p.activeBillTab='bill';
 const res=calcBill(p);
 p.bill=savedBill; p.activeBillIdx=savedIdx; p.activeBillTab=savedTab;
 return res;
}
function buildBillOverviewHtml(p, sc){
 const bl=sc.billObj, bc=calcBillObject(p,bl), dc=calcDnit(p), isFin=bl.billType==='final';
 const items=bl.items||[], fbComp=resolveBillFallbackComp(p);
 const execCnt=items.filter(it=>Math.abs(itemQty(it,null))>1e-9).length;
 const pctDnit=dc.total>0?Math.min(999,Math.round((bc.totAmt/dc.total)*100)):0;
 const compMap=new Map(), itemAmts=[];
 items.forEach((it,idx)=>{
  const q=itemQty(it,null), payPct=(it.pctPayable??100)/100, amt=Math.floor(r2(q*(+it.rate||0)*payPct));
  const mc=it.component||fbComp||'General Items';
  compMap.set(mc,(compMap.get(mc)||0)+amt);
  if(amt>0) itemAmts.push({sr:idx+1,code:it.isNs?(it.code||'NS'):it.code,desc:it.desc,amt});
 });
 itemAmts.sort((a,b)=>b.amt-a.amt);
 const totBase=bc.hsr+bc.ns||1;
 const bento=`<div class="rep-bento">
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">${esc(sc.label)} Gross</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--primary);margin-top:4px;" title="₹${f2(bc.gross)}">${fmtCompactRs(bc.gross)}</div><div class="mu" style="font-size:11px;margin-top:2px;">Work Done ₹${f2(bc.totAmt)}${dc.total>0?` (${pctDnit}% of DNIT)`:''}</div></div>
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Taxes &amp; Recoveries</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--danger);margin-top:4px;" title="₹${f2(bc.taxDed+bc.otherDed)}">- ${fmtCompactRs(bc.taxDed+bc.otherDed)}</div><div class="mu" style="font-size:11px;margin-top:2px;">Tax ₹${f2(bc.taxDed)} • Other ₹${f2(bc.otherDed)}</div></div>
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Net Payable (${isFin?'FINAL':'R.A.'})</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--success);margin-top:4px;" title="₹${f2(bc.net)}">${fmtCompactRs(bc.net)}</div><div class="mu" style="font-size:11px;margin-top:2px;">Tender @ ${bl.tenderPct||0}% on HSR</div></div>
  <div class="rep-bento-card"><div class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Measured Bill Items</div><div class="mono" style="font-size:19px;font-weight:700;color:var(--text);margin-top:4px;">${execCnt} / ${items.length}</div><div class="mu" style="font-size:11px;margin-top:2px;">${bl.date?fmtDMY(bl.date):'Active Bill'}</div></div>
 </div>`;
 const compRows=[...compMap.entries()].filter(([,v])=>v>0).map(([k,v])=>{
  const pct=((v/totBase)*100).toFixed(1);
  return `<tr><td><b>${esc(k)}</b></td><td class="r mono">₹${f2(v)}</td><td><div style="display:flex;align-items:center;gap:6px;"><div style="flex:1;height:7px;background:#e2e8f0;border-radius:4px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:var(--primary);"></div></div><span class="mono" style="font-size:11px;">${pct}%</span></div></td></tr>`;
 }).join('')||'<tr><td colspan="3" class="c mu">No measured items in this bill yet.</td></tr>';
 const topRows=itemAmts.slice(0,10).map((x,i)=>`<tr><td>${i+1}</td><td><b>${esc(x.code)}</b> — ${esc(x.desc.slice(0,48))}${x.desc.length>48?'...':''}</td><td class="r mono">₹${f2(x.amt)}</td><td class="r mono">${((x.amt/totBase)*100).toFixed(1)}%</td></tr>`).join('')||'<tr><td colspan="4" class="c mu">No measured items yet.</td></tr>';
 return `${bento}<div class="grid" style="grid-template-columns:1fr 1fr;gap:14px;align-items:start;">
  <div class="card" style="margin:0;"><h2>Executed Cost by Component</h2><table class="std"><thead><tr><th>Component</th><th class="r">Amount</th><th style="width:120px;">Share</th></tr></thead><tbody>${compRows}</tbody></table></div>
  <div class="card" style="margin:0;"><h2>Top Executed Bill Items</h2><table class="std"><thead><tr><th>#</th><th>Code &amp; Description</th><th class="r">Amount</th><th class="r">%</th></tr></thead><tbody>${topRows}</tbody></table></div>
 </div>`;
}
function buildBillScopeDoqHtml(p, sc, hideZ=false, incBbs=true){
 const items=sc.kind==='dnit'?(p.dnit?.items||[]):(sc.kind==='variation'?(sc.varObj?.items||[]):(sc.billObj?.items||[]));
 const fbComp=resolveBillFallbackComp(p), groups=groupBillEntries(items.map((it,i)=>({it,i})),fbComp);
 const rows=[];
 groups.forEach(mcGrp=>{
  const mcRows=[];
  mcGrp.subs.forEach(scGrp=>{
   const scRows=[];
   scGrp.entries.forEach(({it,i})=>{
    const q=sc.kind==='dnit'?dnitRowQty(it):(sc.kind==='variation'?varRowPropQty(it):itemQty(it,null));
    if(hideZ && Math.abs(q)<1e-9) return;
    scRows.push(`<tr style="background:#eef4ff;font-weight:600;"><td class="c">${i+1}</td><td>${esc(it.isNs?(it.code||'NS'):it.code)}</td><td>${esc(it.isNs?'NS Rate':(it.rateType||'Through Rate'))}</td><td colspan="6">${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit||'Unit')}</td></tr>`);
    (it.meas||[]).forEach(m=>{
     scRows.push(`<tr><td></td><td></td><td></td><td>↳ ${esc(m.desc||'—')}</td><td class="r mono">${fmtM3(m.no)}</td><td class="r mono">${fmtM3(m.l)}</td><td class="r mono">${fmtM3(m.b)}</td><td class="r mono">${fmtM3(m.h)}</td><td class="r mono">${fmtM3(m.direct)}</td><td class="r mono">${f3(rowMeasQty(m,it.unitSys||'metric',null))}</td><td></td></tr>`);
    });
   });
   if(scRows.length) mcRows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="11">Sub-Component: ${esc(scGrp.sc)}</td></tr>`,...scRows);
  });
  if(mcRows.length) rows.push(`<tr class="tot"><td colspan="11">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`,...mcRows);
 });
 const bbsSec=(sc.kind==='bill'&&incBbs&&typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p,sc.key))
  ?`<div style="page-break-before:always; margin-top:22px;"><h3 style="margin:0 0 8px; color:var(--primary); font-size:14px;">Annexure: Steel Bar Bending Schedule (${esc(sc.label)})</h3>${buildBbsAnnexureHtml(p,sc.key)}</div>`:'';
 return `<table class="std"><thead><tr><th style="width:40px;">S.No</th><th style="width:68px;">Item No</th><th style="width:80px;">Rate Type</th><th style="min-width:240px;">Description</th><th class="r" style="width:52px;">No.</th><th class="r" style="width:56px;">L</th><th class="r" style="width:52px;">B</th><th class="r" style="width:52px;">H</th><th class="r" style="width:72px;">Direct Qty</th><th class="r" style="width:76px;">Total Qty</th><th style="width:46px;">Unit</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="11" class="c mu">No items in this scope.</td></tr>'}</tbody></table>${bbsSec}`;
}
function buildBillScopeAocHtml(p, sc, hideZ=false){
 const fbComp=resolveBillFallbackComp(p);
 if(sc.kind==='dnit'){
  const dc=calcDnit(p), groups=groupBillEntries((p.dnit?.items||[]).map((it,i)=>({it,i})),fbComp), rows=[];
  groups.forEach(mcGrp=>{
   rows.push(`<tr class="tot"><td colspan="8">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`);
   mcGrp.subs.forEach(scGrp=>{
    rows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="8">Sub-Component: ${esc(scGrp.sc)}</td></tr>`);
    scGrp.entries.forEach(({it,i})=>{
     const q=dnitRowQty(it), amt=Math.floor(r2(q*(+it.rate||0)));
     if(hideZ && Math.abs(q)<1e-9) return;
     rows.push(`<tr><td class="c">${i+1}</td><td><b>${esc(it.isNs?(it.code||'NS'):it.code)}</b></td><td>${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit||'Unit')}</td><td>${esc(it.isNs?'NS Rate':(it.rateType||'Through Rate'))}</td><td class="r mono">₹${f2(it.rate)}</td><td class="r mono"><b>₹${f2(amt)}</b></td></tr>`);
    });
   });
  });
  return `<table class="std"><thead><tr><th>#</th><th>Item No.</th><th>Description</th><th class="r">DNIT Qty</th><th>Unit</th><th>Rate Type</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="8" class="c mu">No DNIT items.</td></tr>'}</tbody></table>
  <table class="std" style="margin-top:12px;"><tbody><tr><td>HSR DNIT Total</td><td class="r mono">₹ ${f2(dc.hsr)}</td></tr><tr><td>@ ${p.dnit?.tenderPct||0}% Tender on HSR</td><td class="r mono">₹ ${f2(dc.tend)}</td></tr><tr><td>NS DNIT Total</td><td class="r mono">₹ ${f2(dc.ns)}</td></tr><tr class="gt"><td>Total Sanctioned DNIT Cost</td><td class="r mono">₹ ${f2(dc.total)}</td></tr></tbody></table>`;
 }
 if(sc.kind==='variation'){
  const vr=sc.varObj, vc=calcVariation(vr), groups=groupBillEntries((vr.items||[]).map((it,i)=>({it,i})),fbComp), rows=[];
  groups.forEach(mcGrp=>{
   rows.push(`<tr class="tot"><td colspan="10">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`);
   mcGrp.subs.forEach(scGrp=>{
    rows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="10">Sub-Component: ${esc(scGrp.sc)}</td></tr>`);
    scGrp.entries.forEach(({it,i})=>{
     const pv=+it.prevQty||0, pr=varRowPropQty(it), dq=r3(pr-pv), rt=+it.rate||0, da=r2(dq*rt);
     if(hideZ && Math.abs(pv)<1e-9 && Math.abs(pr)<1e-9) return;
     rows.push(`<tr><td class="c">${i+1}</td><td><b>${esc(it.isNs?(it.code||'NS'):it.code)}</b></td><td>${esc(it.desc)}</td><td>${esc(it.unit||'Unit')}</td><td class="r mono">${f3(pv)}</td><td class="r mono">${f3(pr)}</td><td class="r mono" style="font-weight:700;color:${dq>=0?'var(--success)':'var(--danger)'};">${dq>=0?'+':''}${f3(dq)}</td><td class="r mono">₹${f2(rt)}</td><td class="r mono" style="font-weight:700;">${da>=0?'+':''}₹${f2(da)}</td><td>${esc(it.remarks||'—')}</td></tr>`);
    });
   });
  });
  return `<table class="std"><thead><tr><th>#</th><th>Item</th><th>Description</th><th>Unit</th><th class="r">Prev Qty</th><th class="r">Prop. Qty</th><th class="r">Diff Qty</th><th class="r">Rate</th><th class="r">Diff Amt</th><th>Remarks</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="10" class="c mu">No variation items.</td></tr>'}</tbody></table>
  <table class="std" style="margin-top:12px;"><tbody><tr><td>Previous Approval Total</td><td class="r mono">₹ ${f2(vc.prevTotal)}</td></tr><tr><td>Proposed Variation Total</td><td class="r mono">₹ ${f2(vc.propTotal)}</td></tr><tr class="gt"><td>Net Variation Difference</td><td class="r mono">${vc.diffAmt>=0?'+':'-'}₹ ${f2(Math.abs(vc.diffAmt))}</td></tr></tbody></table>`;
 }
 const bl=sc.billObj, bc=calcBillObject(p,bl), groups=groupBillEntries((bl.items||[]).map((it,i)=>({it,i})),fbComp), rows=[];
 groups.forEach(mcGrp=>{
  rows.push(`<tr class="tot"><td colspan="11">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`);
  mcGrp.subs.forEach(scGrp=>{
   rows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="11">Sub-Component: ${esc(scGrp.sc)}</td></tr>`);
   scGrp.entries.forEach(({it,i})=>{
    const q=itemQty(it,null), pv=+it.prevQty||0, up=bl.billMode==='cumulative'?q:r3(pv+q), pay=it.pctPayable??100, amt=Math.floor(r2(q*(+it.rate||0)*(pay/100)));
    if(hideZ && Math.abs(q)<1e-9 && Math.abs(pv)<1e-9) return;
    rows.push(`<tr><td class="c">${i+1}</td><td><b>${esc(it.isNs?(it.code||'NS'):it.code)}</b></td><td>${esc(it.desc)}</td><td>${esc(it.unit||'Unit')}</td><td class="r mono">${f3(+it.dnitQty||0)}</td><td class="r mono">${f3(pv)}</td><td class="r mono"><b>${f3(q)}</b></td><td class="r mono">${f3(up)}</td><td class="r mono">₹${f2(it.rate)}</td><td class="r mono">${pay}%</td><td class="r mono"><b>₹${f2(amt)}</b></td></tr>`);
   });
  });
 });
 return `<table class="std"><thead><tr><th>#</th><th>Item</th><th>Description</th><th>Unit</th><th class="r">DNIT Qty</th><th class="r">Prev Qty</th><th class="r">Present Qty</th><th class="r">Uptodate</th><th class="r">Rate</th><th class="r">% Pay</th><th class="r">Amount</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="11" class="c mu">No bill items.</td></tr>'}</tbody></table>
 <table class="std" style="margin-top:12px;"><tbody>
  <tr><td>HSR Work Done (${esc(sc.label)})</td><td class="r mono">₹ ${f2(bc.hsr)}</td></tr>
  <tr><td>@ ${bl.tenderPct||0}% Tender on HSR</td><td class="r mono">₹ ${f2(bc.tend)}</td></tr>
  <tr><td>NS Work Done</td><td class="r mono">₹ ${f2(bc.ns)}</td></tr>
  <tr class="tot"><td>Total Work Done</td><td class="r mono">₹ ${f2(bc.totAmt)}</td></tr>
  <tr><td>Total Gross (incl. Escalation / Secure Adv.)</td><td class="r mono">₹ ${f2(bc.gross)}</td></tr>
  <tr><td>Total Tax Deductions (SD/IT/Cess/TDS/Co-op)</td><td class="r mono" style="color:var(--danger);">- ₹ ${f2(bc.taxDed)}</td></tr>
  <tr><td>Other Recoveries / Already Paid / LD</td><td class="r mono">- ₹ ${f2(bc.otherDed)}</td></tr>
  <tr class="gt"><td>Net Payable Amount</td><td class="r mono">₹ ${f2(bc.net)}</td></tr>
 </tbody></table>`;
}
function buildBillAnnexuresHtml(p, sc){
 const hasBbs=typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p,sc.key);
 const bbsPart=hasBbs
  ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;">
   <h3 style="margin:0;color:var(--primary);font-size:14px;">Steel Bar Bending Schedule — ${esc(sc.label)}</h3>
   <button type="button" class="btn btn-soft btn-sm" onclick="openBbsForScope('${esc(sc.key)}')"><span class="material-icons" style="font-size:14px;">grid_on</span> Edit Steel &amp; BBS for ${esc(sc.label)}</button>
  </div>${buildBbsAnnexureHtml(p,sc.key)}`
  : renderEmptyState({icon:'grid_on',title:`No Steel BBS Recorded for ${sc.label}`,subtitle:`Steel reinforcement quantities vary by R.A. / Final Bill. Open Steel & BBS specifically for ${sc.label} to compute Lumpsum, Basic or IS 2502 BBS.`,ctaLabel:`Open Steel & BBS for ${sc.label}`,ctaOnclick:`openBbsForScope('${esc(sc.key)}')`});
 const studioPart=typeof buildRegisteredStudioAnnexuresHtml==='function'?buildRegisteredStudioAnnexuresHtml(p,sc):'';
 return bbsPart + (studioPart||'');
}
function buildAnnexuresHtml(p, sc){
 if(sc&&sc.kind==='bill') return buildBillAnnexuresHtml(p,sc);
 const hasEi=hasEiAnnexureData(p), hasBbs=typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p,'estimate');
 const studioPart=typeof buildRegisteredStudioAnnexuresHtml==='function'?buildRegisteredStudioAnnexuresHtml(p,sc||{key:'estimate',label:'Detailed Estimate',kind:'estimate'}):'';
 const eiPart=hasEi
  ? `<div style="margin-bottom:20px;"><h3 style="margin:0 0 8px;color:var(--primary);font-size:14px;">Electrical Installation (EI) Fixture Schedule Annexure</h3>${buildEiAnnexureHtml(p)}</div>`
  : (studioPart ? '' : renderEmptyState({icon:'electrical_services',title:'No EI Annexure Data Yet',subtitle:'Open the EI Annexure Matrix inside Detailed Estimate to map room-wise electrical fixtures.',ctaLabel:'Open EI Matrix',ctaOnclick:"switchView('estimate');setTimeout(()=>$('btnToolEi').click(),60);"}));
 const bbsPart=hasBbs?`<div><h3 style="margin:0 0 8px;color:var(--primary);font-size:14px;">IS 2502 Bar Bending Schedule (Detailed Estimate Steel BBS)</h3>${buildBbsAnnexureHtml(p,'estimate')}</div>`:renderEmptyState({icon:'grid_on',title:'No Steel BBS Rows Yet for Detailed Estimate',subtitle:'Open Steel BBS Studio for Detailed Estimate to calculate IS 2502 bar bending weights.',ctaLabel:'Open Estimate BBS Studio',ctaOnclick:"openBbsForScope('estimate');"});
 return (studioPart ? (studioPart + (eiPart||bbsPart?'<hr style="border:none;border-top:1px solid var(--border);margin:18px 0;">':'')) : '') + (eiPart ? eiPart + '<hr style="border:none;border-top:1px solid var(--border);margin:18px 0;">' : '') + bbsPart;
}
function getResOverrideLibs(){
 const uid=sbSession?.user?.id;
 const k=uid?uKey('cm_res_rate_libs',uid):'cm_res_rate_libs';
 try{
  const cur=JSON.parse(localStorage.getItem(k)||'{}');
  if(cur&&typeof cur==='object'&&Object.keys(cur).length) return cur;
  const legacy=JSON.parse(localStorage.getItem('cm_rate_libraries')||'{}');
  const clean={};
  Object.entries(legacy||{}).forEach(([nm,val])=>{if(val&&!Array.isArray(val)&&typeof val==='object')clean[nm]=val;});
  return clean;
 }catch(_){return {};}
}
function saveResOverrideLibs(libs){
 const uid=sbSession?.user?.id;
 const k=uid?uKey('cm_res_rate_libs',uid):'cm_res_rate_libs';
 try{localStorage.setItem(k,JSON.stringify(libs||{}));}catch(_){}
}
async function mountResourcesIntoContainer(targetEl, p, scopeOpt=null){
 const sc=scopeOpt||{key:'estimate',label:'Detailed Estimate',kind:'estimate'};
 const e=calcEst(p), items=[];
 if(sc.kind==='bill' && sc.billObj){
  (sc.billObj.items||[]).forEach(it=>{
   const q=REP_BILL_RES_MODE==='cum'?(sc.billObj.billMode==='cumulative'?itemQty(it,null):r3((+it.prevQty||0)+itemQty(it,null))):itemQty(it,null);
   items.push({it,q});
  });
 } else if(sc.kind==='dnit'){
  (p.dnit?.items||[]).forEach(it=>items.push({it,q:dnitRowQty(it)}));
 } else if(sc.kind==='variation' && sc.varObj){
  (sc.varObj.items||[]).forEach(it=>items.push({it,q:varRowPropQty(it)}));
 } else {
  p.estimate.components.forEach(mc=>mc.subs.forEach(sc2=>sc2.items.forEach(it=>items.push({it,q:itemQty(it,e.qMap)}))));
 }
 let resData=null, aorSheetsMap=new Map();
 try{ if(typeof window.loadAorHsrDb==='function') aorSheetsMap=await window.loadAorHsrDb(); }catch(_){}
 if(sbClient&&sbSession){
  try{
   const fetchTbl=async (t,lim)=>{
    try{
     return typeof fetchAllSupabaseTableRows==='function'
      ? await fetchAllSupabaseTableRows(t,1000,lim)
      : ((await sbClient.from(t).select('*').limit(lim*1000)).data||[]);
    }catch(_){return [];}
   };
   const fetchCh12=async ()=>{
    const out=[];
    for(let pg=0;pg<8;pg++){
     const {data,error}=await sbClient.from('HSR_DB').select('*').in('Chapter',[1,2,'1','2']).range(pg*1000,pg*1000+999);
     if(error||!Array.isArray(data)||!data.length)break;
     out.push(...data); if(data.length<1000)break;
    }
    return out;
   };
   const [mcd,lcd,hsrCh12,mfd,lfd]=await Promise.all([
    fetchTbl('mcd',10),fetchTbl('lcd',5),fetchCh12(),
    fetchTbl('mfd',20),fetchTbl('lfd',20)
   ]);
   resData={mcd,lcd,hsrCh12,mfd,lfd};
  }catch(_){}
 }
 const classifyRes=(id,defType)=>{
  const u=String(id||'').trim().toUpperCase();
  if(/^PM\d*/i.test(u)) return 'Machinery';
  if(/^(LB|JB)\d*/i.test(u)) return 'Labour';
  return defType==='Machinery'?'Machinery':(defType==='Labour'||defType==='Labour/Mach.'?'Labour':'Material');
 };
 const resourceMap=new Map(), recipeMap=new Map(), convMap=new Map();
 if(resData){
  const putRes=(arr,defType,bonus=0)=>{
   (arr||[]).forEach(row=>{
    const id=String(row.Item_No||row.item_no||row.id||'').trim().toUpperCase();
    if(!id)return;
    const ch=String(row.Chapter??row.chapter??'').trim();
    if(ch&&ch!=='1'&&ch!=='2')return;
    const src=String(row.Source||row.source||'HSR 2021').trim();
    const pri=(typeof getSourcePriority==='function'?getSourcePriority(src):20210000)+bonus;
    const prev=resourceMap.get(id);
    if(prev&&prev._pri>pri)return;
    const rv=row.Through??row.Rate??row.rate;
    const rate=rv!==undefined&&rv!==null&&rv!==''?(+rv||0):(prev?.rate||0);
    const chDef=ch==='2'?'Material':(ch==='1'?'Labour':defType);
    resourceMap.set(id,{id,name:row.Item_Description||row.description||row.name||prev?.name||id,unit:row.Unit||row.unit||prev?.unit||'Unit',rate,type:classifyRes(id,chDef),source:src,_pri:pri});
   });
  };
  putRes(resData.mcd,'Material',0); putRes(resData.lcd,'Labour',0); putRes(resData.hsrCh12,'Material',1);
  // Keep legacy MFD/LFD strictly as fallback for items not yet in AOR_HSR_DB (hsr_aor_sheets)
  const procRec=row=>{const hc=String(row.hsr_item_code||row.hsr_code||'').trim().toLowerCase(), rid=String(row.material_id||row.machinery_id||row.labour_id||row.res_id||row.Item_No||'').trim().toUpperCase(), fac=+(row.factor||0);if(hc&&rid){if(!recipeMap.has(hc))recipeMap.set(hc,[]);recipeMap.get(hc).push({resId:rid,factor:fac});}};
  (resData.mfd||[]).forEach(procRec); (resData.lfd||[]).forEach(procRec);
  (resData.unit_conversions||[]).forEach(row=>{const id=String(row.item_no||row.hsr_res_id||'').trim().toUpperCase();if(id)convMap.set(id,{localUnit:row.local_unit||'',factor:+(row.conv_factor||0)||''});});
 }
 p.estimate.customResRecipes=p.estimate.customResRecipes||{};
 const getResItemKey=it=>String(it?.isNs?('NS|'+(it.code||'NS')+'|'+(it.desc||'').slice(0,48)):(it?.code||'')).toLowerCase();
 const anRows=[], unRows=[], summaryMap=new Map(), customItemMetaMap=new Map(); let sr=1, uSr=1;
 items.forEach(({it,q})=>{
  if(!q)return;
  const rKey=getResItemKey(it);
  customItemMetaMap.set(rKey,it);
  const codeUp=String(it.code||'').trim().toUpperCase();
  let recs=null, isCustom=false;
  // Priority 1: AOR_HSR_DB (hsr_aor_sheets + static HSR AOR) recursive resolver
  if(!it.isNs && typeof window.resolveAorFactorsTree==='function' && aorSheetsMap instanceof Map && aorSheetsMap.has(codeUp)){
   recs=window.resolveAorFactorsTree(codeUp,aorSheetsMap);
   (recs||[]).forEach(rr=>{
    if(!resourceMap.has(rr.resId)) resourceMap.set(rr.resId,{id:rr.resId,name:rr.name||rr.resId,unit:rr.unit||'Unit',rate:+rr.rate||0,type:classifyRes(rr.resId,rr.kind)});
   });
  }
  // Priority 2: Legacy MFD/LFD fallback for items not yet imported into AOR_HSR_DB
  if(!recs||!recs.length) recs=recipeMap.get(String(it.code||'').toLowerCase());
  if((!recs||!recs.length)&&Array.isArray(p.estimate.customResRecipes[rKey])&&p.estimate.customResRecipes[rKey].length){
   recs=p.estimate.customResRecipes[rKey].map((cr,idx)=>{
    const cid=cr.resId||`cust_${rKey}_${idx}`;
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:cr.name,unit:cr.unit||it.unit||'Unit',rate:+cr.rate||0,type:classifyRes(cid,cr.type)});
    return {resId:cid,factor:+cr.factor||0};
   });
   isCustom=true;
  } else if((!recs||!recs.length)&&it.analysis&&Array.isArray(it.analysis.rows)&&it.analysis.rows.length){
   recs=it.analysis.rows.filter(ar=>String(ar.kind||'').toLowerCase()!=='note').map((ar,idx)=>{
    const cid=ar.code||`dar_${rKey}_${idx}`;
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:ar.name||ar.desc||'Resource',unit:ar.unit||'Unit',rate:+ar.rate||0,type:classifyRes(cid,ar.kind||ar.cat||ar.type||'')});
    return {resId:cid,factor:(+ar.qty||+ar.factor||0)/(+it.analysis.baseQty||1)};
   });
   isCustom=true;
  }
  if(recs&&recs.length){
   const custAct=isCustom?`<span class="pill pill-blue" style="font-size:10px;padding:1px 6px;margin-right:4px;">Custom Factors</span><button type="button" class="btn btn-soft btn-sm" style="padding:1px 7px;font-size:10.5px;" data-creskey="${esc(rKey)}">Edit Factors</button>`:'';
   anRows.push(`<tr style="background:#eef4ff;font-weight:600;"><td class="c">${sr++}</td><td>${esc(it.code)}</td><td>${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit)}</td><td colspan="3" class="r">${custAct}</td></tr>`);
   recs.forEach(rec=>{
    const res=resourceMap.get(rec.resId); if(!res)return;
    const req=q*rec.factor;
    anRows.push(`<tr><td></td><td></td><td>↳ [${esc(res.type)}] ${esc(res.name)}</td><td></td><td></td><td>${esc(res.unit)}</td><td class="r mono">${f3(rec.factor)}</td><td class="r mono"><b>${f3(req)}</b></td></tr>`);
    if(!summaryMap.has(rec.resId))summaryMap.set(rec.resId,{...res,totalQty:0,items:[]});
    const entry=summaryMap.get(rec.resId); entry.totalQty+=req;
    entry.items.push({code:it.code,desc:it.desc,itemQty:q,factor:rec.factor,reqQty:req,unit:it.unit});
   });
  } else {
   const itRt=+calcFinalRate(it)||+it.rate||0;
   unRows.push(`<tr><td class="c">${uSr++}</td><td><b>${esc(it.code||'NS')}</b><div class="mu mono" style="font-size:10px;">₹${f2(itRt)}/${esc(it.unit||'Unit')}</div></td><td>${esc(it.desc)}</td><td>${esc(it.unit)}</td><td class="r mono">${f3(q)}</td><td>${it.isNs?'Non-Scheduled (NS) Item':(sbSession?'No MCD/LCD/MFD/LFD recipe found':'Sign in to load Cloud MCD/LCD/MFD/LFD')}</td><td style="white-space:nowrap;"><div class="bar" style="gap:4px;"><button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;font-size:11px;" data-creskey="${esc(rKey)}" title="Add factored Material / Labour / Machinery breakdown for Abstract &amp; Justification">+ Add Factors</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" data-cresdirect="${esc(rKey)}" title="Add 1.000 Direct Item factor so this item enters Resource Abstract &amp; Market Justification">1-Click Direct</button></div></td></tr>`);
  }
 });
 const mats=[], labs=[], machs=[]; summaryMap.forEach(v=>{(v.type==='Machinery'?machs:(v.type==='Labour'?labs:mats)).push(v);});
 p.estimate.resOverrides=p.estimate.resOverrides||{};
 const renderAbsTable=()=>{
  let totMatHsr=0, totMatFin=0, totLabHsr=0, totLabFin=0, totMachHsr=0, totMachFin=0;
  const buildAbs=(arr,lbl,bucket)=>{
   let subHsr=0, subFin=0;
   const r=arr.map((v,i)=>{
    const ov=p.estimate.resOverrides[v.id]||{};
    const c=convMap.get(v.id)||{localUnit:'',factor:''};
    const lUnit=ov.localUnit!==undefined?ov.localUnit:(c.localUnit||'');
    const cFac=ov.factor!==undefined?ov.factor:(c.factor||'');
    const locRate=ov.localRate!==undefined?ov.localRate:'';
    const hsrAmt=Math.round(v.totalQty*v.rate); subHsr+=hsrAmt;
    const convQty=cFac?v.totalQty*(+cFac):v.totalQty;
    const hsrLocRate=cFac?(v.rate/(+cFac)):v.rate;
    const hasLoc=locRate!==''&&!isNaN(+locRate);
    const lowRate=hasLoc?Math.min(hsrLocRate,+locRate):hsrLocRate;
    const finAmt=Math.round(convQty*lowRate); subFin+=finAmt;
    const saved=hsrAmt-finAmt;
    const bifRows=v.items.map(b=>`<tr><td><b>${esc(b.code)}</b></td><td>${esc(b.desc.slice(0,60))}</td><td class="r mono">${f3(b.itemQty)} ${esc(b.unit)}</td><td class="r mono">× ${f3(b.factor)}</td><td class="r mono"><b>${f3(b.reqQty)} ${esc(v.unit)}</b></td><td class="r mono">${v.totalQty?((b.reqQty/v.totalQty)*100).toFixed(1):'0.0'}%</td></tr>`).join('');
    const zeroDot=v.rate<=0?'<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#dc2626;margin-right:4px;" title="Zero HSR rate"></span>':'';
    const pctDiff=(hasLoc&&hsrLocRate>0)?(((+locRate-hsrLocRate)/hsrLocRate)*100):0;
    const diffBadge=(hasLoc&&Math.abs(pctDiff)>=0.1)?`<div style="font-size:10px;font-weight:700;color:${pctDiff>0?'#c5221f':'#137333'};">${pctDiff>0?'↑':'↓'} ${Math.abs(pctDiff).toFixed(1)}%</div>`:'';
    return `<tr><td class="c">${i+1}</td><td><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 4px;font-weight:600;text-align:left;color:var(--primary);" onclick="const tr=this.closest('tr').nextElementSibling;tr.style.display=tr.style.display==='none'?'table-row':'none'" title="Click to expand item-wise bifurcation">${zeroDot}${esc(v.name)} <span class="pill pill-gray" style="font-size:10px;padding:0 5px;">${v.items.length} items ▾</span></button></td><td>${esc(v.unit)}</td><td class="r mono">${f3(v.totalQty)}</td><td class="r mono">₹${f2(v.rate)}</td><td class="r mono">₹${f2(hsrAmt)}</td><td><input data-resid="${esc(v.id)}" data-resf="localUnit" value="${esc(lUnit)}" placeholder="Unit" style="width:58px;padding:2px 5px;font-size:11.5px;"></td><td><input type="number" step="0.001" data-resid="${esc(v.id)}" data-resf="factor" value="${esc(cFac)}" placeholder="1.000" style="width:62px;text-align:right;padding:2px 5px;font-size:11.5px;"></td><td class="r mono">${f3(convQty)}</td><td><input type="number" step="0.01" data-resid="${esc(v.id)}" data-resf="localRate" value="${esc(locRate)}" placeholder="${f2(hsrLocRate)}" style="width:88px;text-align:right;padding:2px 5px;font-size:11.5px;">${diffBadge}</td><td class="r mono"><b>₹${f2(finAmt)}</b>${saved>0?`<div style="font-size:10px;color:#137333;">-₹${f2(saved)}</div>`:''}</td></tr>
    <tr style="display:none;background:#f8fafc;"><td></td><td colspan="10" style="padding:6px 10px;"><table class="std" style="font-size:11px;background:#fff;"><thead><tr><th style="width:68px;">Item</th><th>Description</th><th class="r" style="width:95px;">Item Qty</th><th class="r" style="width:74px;">Factor</th><th class="r" style="width:105px;">Resource Qty</th><th class="r" style="width:58px;">Share</th></tr></thead><tbody>${bifRows}</tbody></table></td></tr>`;
   }).join('');
   if(bucket==='mat'){totMatHsr=subHsr;totMatFin=subFin;} else if(bucket==='mach'){totMachHsr=subHsr;totMachFin=subFin;} else {totLabHsr=subHsr;totLabFin=subFin;}
   return r?`<tr class="tot"><td colspan="11">${lbl}</td></tr>${r}<tr class="tot"><td colspan="5">Sub-total (${lbl})</td><td class="r mono">₹${f2(subHsr)}</td><td colspan="4"></td><td class="r mono">₹${f2(subFin)}</td></tr>`:'';
  };
  const bodyHtml=summaryMap.size?`${buildAbs(mats,'Materials (Ch. 2 / MFD)','mat')}${buildAbs(labs,'Labour (LB/JB / LFD)','lab')}${buildAbs(machs,'Plants & Machinery (PM / PMFD)','mach')}`:'<tr><td colspan="11" class="mu c">No resource abstract rows yet (requires MCD/LCD/PMD &amp; MFD/LFD/PMFD recipes).</td></tr>';
  const totHsr=totMatHsr+totLabHsr+totMachHsr, totFin=totMatFin+totLabFin+totMachFin, diff=totHsr-totFin, pctVar=totHsr>0?(((totFin-totHsr)/totHsr)*100):0;
  const libs=getResOverrideLibs();
  const libOpts=Object.keys(libs).map(k=>`<option value="${esc(k)}">${esc(k)}</option>`).join('');
  const kpiStrip=`<div class="bar" style="gap:8px;margin-bottom:10px;flex-wrap:wrap;justify-content:space-between;">
   <div class="bar" style="gap:6px;flex-wrap:wrap;">
    <span class="pill pill-blue">Materials: ₹${f2(totMatFin)} (HSR: ₹${f2(totMatHsr)})</span>
    <span class="pill pill-green">Labour: ₹${f2(totLabFin)} (HSR: ₹${f2(totLabHsr)})</span>
    <span class="pill pill-amber">Machinery: ₹${f2(totMachFin)} (HSR: ₹${f2(totMachHsr)})</span>
    <span class="pill ${diff>=0?'pill-green':'pill-gray'}">Grand Total: ₹${f2(totFin)}${diff>0?` (Saved ₹${f2(diff)} / ${Math.abs(pctVar).toFixed(1)}% Below HSR)`:''}</span>
    ${unRows.length?`<span class="pill pill-gray" title="See Resource Analysis tab for un-analyzed items">${unRows.length} item(s) without recipe</span>`:''}
   </div>
   <div class="bar">
    <select id="resLibSel" style="width:auto;padding:3px 6px;font-size:11.5px;"><option value="">Apply Rate Library...</option>${libOpts}</select>
    <button type="button" class="btn btn-soft btn-sm" id="btnSaveRateLib"><span class="material-icons" style="font-size:14px;">bookmark_add</span> Save Library</button>
   </div>
  </div>`;
  return `${kpiStrip}<table class="std"><thead><tr><th style="width:42px;">S.No</th><th>Resource Name (click to expand bifurcation)</th><th style="width:52px;">Unit</th><th class="r" style="width:76px;">Total Qty</th><th class="r" style="width:76px;">HSR Rate</th><th class="r" style="width:86px;">HSR Amt</th><th style="width:66px;">Loc. Unit</th><th class="r" style="width:70px;">Conv. Fac</th><th class="r" style="width:76px;">Conv. Qty</th><th class="r" style="width:96px;">Loc. Rate</th><th class="r" style="width:92px;">Final Amt</th></tr></thead><tbody>${bodyHtml}</tbody></table>`;
 };
 const renderJustTable=()=>{
  let jTotHsr=0, jTotMkt=0;
  const buildJust=(arr,lbl)=>{
   let sH=0, sM=0;
   const rows=arr.map((v,i)=>{
    const ov=p.estimate.resOverrides[v.id]||{};
    const c=convMap.get(v.id)||{localUnit:'',factor:''};
    const lUnit=ov.localUnit!==undefined?ov.localUnit:(c.localUnit||v.unit);
    const cFac=ov.factor!==undefined?ov.factor:(c.factor||'');
    const locRate=ov.localRate!==undefined?ov.localRate:'';
    const hsrAmt=Math.round(v.totalQty*v.rate); sH+=hsrAmt;
    const convQty=cFac?v.totalQty*(+cFac):v.totalQty;
    const hsrLocRate=cFac?(v.rate/(+cFac)):v.rate;
    const hasLoc=locRate!==''&&!isNaN(+locRate);
    const mktRate=hasLoc?+locRate:hsrLocRate;
    const mktAmt=Math.round(convQty*mktRate); sM+=mktAmt;
    const pct=hsrAmt>0?(((mktAmt-hsrAmt)/hsrAmt)*100):0;
    const cls=pct>0.1?'color:#c5221f;':(pct<-0.1?'color:#137333;':'');
    return `<tr><td class="c">${i+1}</td><td><b>${esc(v.name)}</b></td><td>${esc(lbl)}</td><td class="r mono">${f3(v.totalQty)} ${esc(v.unit)}</td><td class="r mono">₹${f2(v.rate)}</td><td class="r mono">₹${f2(hsrAmt)}</td><td class="r mono">${f3(convQty)} ${esc(lUnit)}</td><td class="r mono">₹${f2(mktRate)}</td><td class="r mono"><b>₹${f2(mktAmt)}</b></td><td class="r mono" style="font-weight:700;${cls}">${pct>=0?'+':''}${pct.toFixed(2)}%</td></tr>`;
   }).join('');
   jTotHsr+=sH; jTotMkt+=sM;
   return rows?`${rows}<tr class="tot"><td colspan="5">Sub-total (${lbl})</td><td class="r mono">₹${f2(sH)}</td><td colspan="2"></td><td class="r mono">₹${f2(sM)}</td><td class="r mono">${sH>0?(((sM-sH)/sH)*100).toFixed(2):'0.00'}%</td></tr>`:'';
  };
  const body=summaryMap.size?`${buildJust(mats,'Material')}${buildJust(labs,'Labour')}${buildJust(machs,'Machinery')}`:'<tr><td colspan="10" class="c mu">No resource rows available for justification.</td></tr>';
  const netDiff=jTotMkt-jTotHsr, netPct=jTotHsr>0?((netDiff/jTotHsr)*100):0;
  const dirTxt=Math.abs(netPct)<0.01?'AT PAR WITH HSR':(netPct>0?`${netPct.toFixed(2)}% ABOVE HSR`:`${Math.abs(netPct).toFixed(2)}% BELOW HSR`);
  const badgeCls=netPct>0.01?'pill-amber':'pill-green';
  return `<div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;margin-bottom:10px;background:var(--surface-2);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
   <div><strong style="font-size:13px;color:var(--primary);">MARKET RATE JUSTIFICATION STATEMENT</strong><div class="mu" style="font-size:11.5px;">Work: <b>${esc(p.meta?.work||'Project')}</b> • Date: ${esc(p.meta?.date||'—')}</div></div>
   <div class="bar" style="gap:8px;"><span class="pill pill-blue">HSR Cost: ₹${f2(jTotHsr)}</span><span class="pill pill-gray">Market Cost: ₹${f2(jTotMkt)}</span><span class="pill ${badgeCls}" style="font-weight:700;">${dirTxt}</span></div>
  </div>
  <table class="std"><thead><tr><th style="width:40px;">S.No</th><th>Resource Description</th><th style="width:82px;">Category</th><th class="r" style="width:94px;">HSR Qty</th><th class="r" style="width:76px;">HSR Rate</th><th class="r" style="width:88px;">HSR Amt</th><th class="r" style="width:96px;">Local Qty</th><th class="r" style="width:82px;">Mkt Rate</th><th class="r" style="width:92px;">Mkt Amt</th><th class="r" style="width:72px;">Var %</th></tr></thead><tbody>${body}<tr class="gt"><td colspan="5">GRAND TOTAL (HSR vs MARKET)</td><td class="r mono">₹${f2(jTotHsr)}</td><td colspan="2"></td><td class="r mono">₹${f2(jTotMkt)}</td><td class="r mono">${dirTxt}</td></tr></tbody></table>
  <div class="mu" style="margin-top:12px;font-size:11px;display:flex;justify-content:space-between;padding-top:18px;"><span>Prepared &amp; Verified by: Junior Engineer</span><span>Checked by: Sub-Divisional Engineer</span><span>Approved by: Executive Engineer</span></div>`;
 };
 const loginBar=!sbSession?`<div class="bar" style="margin-bottom:10px;padding:8px 12px;background:var(--warning-bg);border-radius:8px;justify-content:space-between;"><span class="mu" style="color:var(--warning);">Sign in to fetch live Cloud MCD, LCD, MFD &amp; LFD resource recipes.</span><button type="button" class="btn btn-primary btn-sm" onclick="setAuthGateView('login')">Sign In</button></div>`:'';
 const billScopeToggle=sc.kind==='bill'
  ?`<div class="seg-toggle" id="repBillResModeToggle" style="margin-left:8px;"><button type="button" class="${REP_BILL_RES_MODE==='present'?'on':''}" data-brm="present">Present Bill Qty</button><button type="button" class="${REP_BILL_RES_MODE==='cum'?'on':''}" data-brm="cum">Cumulative (Uptodate)</button></div>`:'';
 const tabBar=`<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;"><div class="seg-toggle" id="resRptTabs"><button type="button" class="on" data-rtab="analysis">Resource Analysis</button><button type="button" data-rtab="abstract">Resource Abstract</button><button type="button" data-rtab="justification">Justification Statement</button></div>${billScopeToggle}</div>`;
 const analysisPane=`<div id="rtab-analysis"><table class="std"><thead><tr><th>S.No.</th><th>Item Code</th><th>Description / Resource</th><th class="r">Item Qty</th><th>Unit</th><th>Res Unit</th><th class="r">Factor</th><th class="r">Total Req.</th></tr></thead><tbody>${anRows.join('')||'<tr><td colspan="8" class="mu c">No analyzed recipes loaded.</td></tr>'}</tbody></table>${unRows.length?`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:14px 0 6px;"><h4 style="margin:0;color:var(--danger);">UN-ANALYZED / NON-SCHEDULED ITEMS (${unRows.length})</h4><span class="mu" style="font-size:11.5px;">Add factored resource recipes so NS / un-analyzed items flow into Resource Abstract &amp; Market Justification.</span></div><table class="std"><thead><tr><th>S.No.</th><th>Item Code</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th>Status</th><th>Add Resource Analysis</th></tr></thead><tbody>${unRows.join('')}</tbody></table>`:''}</div>`;
 const abstractPane=`<div id="rtab-abstract" style="display:none;">${renderAbsTable()}</div>`;
 const justPane=`<div id="rtab-justification" style="display:none;">${renderJustTable()}</div>`;
 targetEl.innerHTML=`${loginBar}${tabBar}${analysisPane}${abstractPane}${justPane}`;
 targetEl.querySelectorAll('[data-cresdirect]').forEach(btn=>{
  btn.onclick=()=>{
   const rKey=btn.dataset.cresdirect, it=customItemMetaMap.get(rKey); if(!it)return;
   const rtVal=+calcFinalRate(it)||+it.rate||0;
   p.estimate.customResRecipes=p.estimate.customResRecipes||{};
   p.estimate.customResRecipes[rKey]=[{resId:`cust_${rKey}_0`,name:`${it.desc||it.code||'NS Item'} (Direct Resource)`,type:'Material',unit:it.unit||'Unit',rate:rtVal,factor:1}];
   saveProjectsLocal(); toast(`Added 1.000 Direct Resource factor for ${it.code||'NS'}!`);
   mountResourcesIntoContainer(targetEl,p,sc);
  };
 });
 targetEl.querySelectorAll('[data-creskey]').forEach(btn=>{
  btn.onclick=()=>{
   const rKey=btn.dataset.creskey, it=customItemMetaMap.get(rKey);
   if(it) openCustomResModal(rKey,it,resourceMap,()=>mountResourcesIntoContainer(targetEl,p,sc));
  };
 });
 $('resRptTabs').onclick=ev=>{const b=ev.target.closest('[data-rtab]');if(!b)return;$('resRptTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));$('rtab-analysis').style.display=b.dataset.rtab==='analysis'?'block':'none';$('rtab-abstract').style.display=b.dataset.rtab==='abstract'?'block':'none';$('rtab-justification').style.display=b.dataset.rtab==='justification'?'block':'none';};
 $('repBillResModeToggle')?.addEventListener('click',ev=>{const b=ev.target.closest('[data-brm]');if(!b)return;REP_BILL_RES_MODE=b.dataset.brm;mountResourcesIntoContainer(targetEl,p,sc);});
 $('rtab-abstract').onchange=ev=>{
  const el=ev.target;
  if(el.id==='resLibSel'&&el.value){
   const libs=getResOverrideLibs(), lib=libs[el.value];
   if(lib){Object.entries(lib).forEach(([rid,ov])=>{p.estimate.resOverrides[rid]={...(p.estimate.resOverrides[rid]||{}),...ov};});$('rtab-abstract').innerHTML=renderAbsTable();$('rtab-justification').innerHTML=renderJustTable();saveProjectsLocal();toast(`Applied Rate Library "${el.value}"`);}
   return;
  }
  if(!el.dataset.resid)return;
  p.estimate.resOverrides[el.dataset.resid]=p.estimate.resOverrides[el.dataset.resid]||{};
  p.estimate.resOverrides[el.dataset.resid][el.dataset.resf]=el.type==='number'&&el.value!==''?+el.value:el.value;
  saveProjectsLocal();
  $('rtab-abstract').innerHTML=renderAbsTable();
  $('rtab-justification').innerHTML=renderJustTable();
 };
 $('rtab-abstract').onclick=ev=>{
  if(ev.target.closest('#btnSaveRateLib')){
   const nm=prompt('Name this Local Rate Library (e.g. Karnal 2026 Market Rates):','District Market Rates');
   if(!nm||!nm.trim())return;
   const cleanNm=nm.trim(), ovCopy=JSON.parse(JSON.stringify(p.estimate.resOverrides||{}));
   const libs=getResOverrideLibs();
   libs[cleanNm]=ovCopy;
   saveResOverrideLibs(libs);
   if(typeof getRateLibrariesV2==='function'&&typeof saveRateLibrariesV2==='function'){
    const v2=getRateLibrariesV2(), hit=v2.find(x=>x.name===cleanNm);
    if(hit){ hit.mcdLcdRates=ovCopy; hit.updatedAt=new Date().toISOString(); }
    else { v2.unshift({id:'rl_'+Date.now(),name:cleanNm,district:p.meta?.district||PREFS.district||'',block:p.meta?.tehsil||'',areaType:p.meta?.area||PREFS.area||'rural',dept:p.meta?.dept||PREFS.dept||'Haryana PWD (B&R)',gstMode:'excl',effectiveDate:new Date().toISOString().slice(0,10),remarks:'',mcdLcdRates:ovCopy,nsItems:[],updatedAt:new Date().toISOString()}); }
    saveRateLibrariesV2(v2);
   }
   $('rtab-abstract').innerHTML=renderAbsTable(); toast(`Saved Rate Library "${cleanNm}"!`);
  }
 };
}
async function renderReportsView(){
 const p=curProj(), body=$('repCanvasBody'); if(!p||!body)return;
 const scopes=getReportScopes(p), sc=getActiveReportScope(p);
 ACTIVE_REP_SCOPE=sc.key;
 if($('repScopeSel')){
  $('repScopeSel').innerHTML=scopes.map(s=>`<option value="${esc(s.key)}">${esc(s.label)}</option>`).join('');
  $('repScopeSel').value=sc.key;
 }
 const tabsByKind={
  estimate:[['overview','Overview & Charts'],['doq','DOQ'],['aoc','Abstract (AOC)'],['resources','Resources & Justification'],['annexures','Annexures & Studios']],
  bill:[['overview','Bill Overview'],['doq','DOQ / M.B.'],['aoc','Bill Abstract'],['resources','Resources & Justification'],['annexures','Annexures & Studios']],
  dnit:[['aoc','DNIT Abstract'],['doq','DNIT DOQ'],['resources','Resources & Justification']],
  variation:[['aoc','Variation Statement'],['doq','Variation DOQ'],['resources','Resources & Justification']],
  rce:[['rce','RCE Abstract & Preview']]
 };
 const availTabs=tabsByKind[sc.kind]||tabsByKind.estimate;
 if(!availTabs.some(t=>t[0]===ACTIVE_REP_TAB)) ACTIVE_REP_TAB=availTabs[0][0];
 if($('repTabs')){
  $('repTabs').innerHTML=availTabs.map(([k,lbl])=>`<button type="button" class="${ACTIVE_REP_TAB===k?'on':''}" data-reptab="${k}">${esc(lbl)}</button>`).join('');
 }
 if($('repBackLbl')) $('repBackLbl').textContent=sc.label;
 if($('topStageLbl') && ACTIVE_VIEW==='reports') $('topStageLbl').textContent=`${sc.label} › Reports`;

 const showZero=(ACTIVE_REP_TAB==='doq'||ACTIVE_REP_TAB==='aoc');
 const showAnx=(ACTIVE_REP_TAB==='doq'&&(sc.kind==='estimate'||sc.kind==='bill'));
 if($('repHideZeroWrap')) $('repHideZeroWrap').style.display=showZero?'inline-flex':'none';
 if($('repIncEiWrap')) $('repIncEiWrap').style.display=(showAnx&&sc.kind==='estimate'&&hasEiAnnexureData(p))?'inline-flex':'none';
 if($('repIncBbsWrap')) $('repIncBbsWrap').style.display=(showAnx&&typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p,sc.key))?'inline-flex':'none';
 const hideZ=$('repHideZero')?$('repHideZero').checked:false;
 const incEi=$('repIncEi')?$('repIncEi').checked:true;
 const incBbs=$('repIncBbs')?$('repIncBbs').checked:true;

 if(ACTIVE_REP_TAB==='overview'){
  body.innerHTML=sc.kind==='bill'?buildBillOverviewHtml(p,sc):buildOverviewHtml(p);
 } else if(ACTIVE_REP_TAB==='doq'){
  body.innerHTML=sc.kind==='estimate'?buildDoqHtml(p,hideZ,incEi,incBbs):buildBillScopeDoqHtml(p,sc,hideZ,incBbs);
 } else if(ACTIVE_REP_TAB==='aoc'){
  body.innerHTML=sc.kind==='estimate'?buildAocData(p,hideZ).tableHtml:buildBillScopeAocHtml(p,sc,hideZ);
 } else if(ACTIVE_REP_TAB==='resources'){
  body.innerHTML=renderSkeletonRows(4,'list');
  await mountResourcesIntoContainer(body,p,sc);
 } else if(ACTIVE_REP_TAB==='rce'){
  body.innerHTML=buildRcePreviewHtml(p);
 } else if(ACTIVE_REP_TAB==='annexures'){
  body.innerHTML=buildAnnexuresHtml(p,sc);
 }
}
$('repScopeSel')?.addEventListener('change',e=>{
 ACTIVE_REP_SCOPE=e.target.value||'estimate';
 renderReportsView();
 syncSidebarContext('reports');
});
$('btnRepBack')?.addEventListener('click',()=>{
 const p=curProj(); if(!p){switchView('projects');return;}
 const sc=getActiveReportScope(p);
 if(sc.kind==='rce') switchView('rce');
 else if(sc.kind==='dnit'){p.activeBillTab='dnit';switchView('bill');}
 else if(sc.kind==='variation'){p.activeBillTab='variation';p.activeVarIdx=sc.varIdx||0;switchView('bill');}
 else if(sc.kind==='bill'){p.activeBillTab='bill';p.activeBillIdx=sc.billIdx||0;p.bill=p.bills[p.activeBillIdx];switchView('bill');}
 else switchView('estimate');
});
$('repTabs')?.addEventListener('click',e=>{const b=e.target.closest('[data-reptab]');if(!b)return;ACTIVE_REP_TAB=b.dataset.reptab;renderReportsView();});
['repHideZero','repIncEi','repIncBbs'].forEach(id=>$(id)?.addEventListener('change',()=>renderReportsView()));
$('btnRceReports')?.addEventListener('click',()=>openReportsView('rce','rce'));
$('btnEstReports')?.addEventListener('click',()=>openReportsView('overview','estimate'));
$('btnRepCsv')?.addEventListener('click',()=>{
 if(ACTIVE_REP_TAB==='rce'){$('btnRceCsv')?.click();return;}
 const rTab=$('resRptTabs')?.querySelector('button.on')?.dataset.rtab;
 const root=ACTIVE_REP_TAB==='resources'?(rTab==='analysis'?$('rtab-analysis'):(rTab==='abstract'?$('rtab-abstract'):$('rtab-justification'))):$('repCanvasBody');
 const tbls=root?[...root.querySelectorAll('table')].filter(t=>t.offsetParent!==null):[];
 if(!tbls.length){toast('No visible table to export');return;}
 const lines=[];
 tbls.forEach((tbl,ti)=>{
  if(ti>0)lines.push('');
  [...tbl.querySelectorAll('tr')].forEach(tr=>{
   if(tr.style.display==='none')return;
   const cells=[...tr.children].map(td=>{
    const inp=td.querySelector('input');
    const txt=(inp?inp.value:td.innerText).replace(/\s+/g,' ').trim();
    return '"'+txt.replace(/"/g,'""')+'"';
   });
   lines.push(cells.join(','));
  });
 });
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}));
 const sc=getActiveReportScope(curProj());
 a.download=`CivilMate_${sc.label.replace(/[^a-z0-9_-]/gi,'_')}_${ACTIVE_REP_TAB}.csv`;
 a.click(); toast('Downloaded CSV for Excel!');
});
$('btnRepPrint')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const sc=getActiveReportScope(p);
 const titleMap={overview:`${sc.label} — Overview`,doq:`${sc.label} — Details of Quantity (DOQ)`,aoc:`${sc.label} — Abstract of Cost`,resources:`${sc.label} — Resources & Market Justification`,rce:'Rough Cost Estimate (RCE)',annexures:`${sc.label} — Annexures`};
 let title=titleMap[ACTIVE_REP_TAB]||`${sc.label} Report`, html=$('repCanvasBody').innerHTML;
 if(ACTIVE_REP_TAB==='resources'){
  const rTab=$('resRptTabs')?.querySelector('button.on')?.dataset.rtab;
  if(rTab==='analysis'){title=`${sc.label} — Resource Analysis`;html=$('rtab-analysis')?.innerHTML||html;}
  else if(rTab==='abstract'){title=`${sc.label} — Resource Abstract`;html=$('rtab-abstract')?.innerHTML||html;}
  else if(rTab==='justification'){title=`${sc.label} — Market Rate Justification`;html=$('rtab-justification')?.innerHTML||html;}
 }
 printDocument(title, html);
});
$('btnRptDoq')?.addEventListener('click',()=>openReportsView('doq','estimate'));
$('rptIncEi')?.addEventListener('change',()=>{if(rptRenderFn)rptRenderFn();});
$('rptIncBbs')?.addEventListener('change',()=>{if(rptRenderFn)rptRenderFn();});
$('btnRptAoc')?.addEventListener('click',()=>openReportsView('aoc','estimate'));
$('btnRptRes')?.addEventListener('click',()=>openReportsView('resources','estimate'));

// Custom Factored Resource Analysis Modal (#customResModal) for NS / Un-analyzed Items
let cresDraft=[], cresCurKey='', cresOnSaved=null, cresResLookup=new Map();
function renderCresRows(){
 const body=$('cresBody'); if(!body)return;
 let tot=0;
 body.innerHTML=cresDraft.map((r,i)=>{
  const amt=(+r.factor||0)*(+r.rate||0); tot+=amt;
  return `<tr>
   <td><select onchange="cresDraft[${i}].type=this.value"><option value="Material" ${r.type!=='Labour/Mach.'?'selected':''}>Material</option><option value="Labour/Mach." ${r.type==='Labour/Mach.'?'selected':''}>Labour/Mach.</option></select></td>
   <td><input list="cresCatalogList" value="${esc(r.name)}" placeholder="Select Cloud MCD/LCD or enter name..." oninput="onCresNameInput(${i},this.value)"></td>
   <td><input value="${esc(r.unit)}" placeholder="Unit" oninput="cresDraft[${i}].unit=this.value"></td>
   <td><input type="number" step="0.0001" class="mm-num" value="${r.factor}" oninput="cresDraft[${i}].factor=+this.value||0;updateCresSum()"></td>
   <td><input type="number" step="0.01" class="mm-num" value="${r.rate}" oninput="cresDraft[${i}].rate=+this.value||0;updateCresSum()"></td>
   <td class="r mono" id="cresRowAmt_${i}" style="padding:4px 7px;font-weight:600;">₹${f2(amt)}</td>
   <td class="c"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="cresDraft.splice(${i},1);renderCresRows()">×</button></td>
  </tr>`;
 }).join('')||'<tr><td colspan="7" class="c mu" style="padding:12px;">Click "+ Add Resource Row" or "1.000 × Direct Item" to build factored resource analysis.</td></tr>';
 if($('cresSumPill')) $('cresSumPill').textContent=`Analysed Cost / Unit: ₹ ${f2(tot)}`;
}
window.updateCresSum=()=>{
 let tot=0;
 cresDraft.forEach((r,i)=>{
  const amt=(+r.factor||0)*(+r.rate||0); tot+=amt;
  const c=$(`cresRowAmt_${i}`); if(c) c.textContent='₹'+f2(amt);
 });
 if($('cresSumPill')) $('cresSumPill').textContent=`Analysed Cost / Unit: ₹ ${f2(tot)}`;
};
window.onCresNameInput=(i,val)=>{
 cresDraft[i].name=val;
 const hit=cresResLookup.get(String(val||'').trim().toLowerCase());
 if(hit){
  cresDraft[i].resId=hit.id;
  cresDraft[i].type=hit.type;
  cresDraft[i].unit=hit.unit||cresDraft[i].unit;
  cresDraft[i].rate=+hit.rate||0;
  renderCresRows();
 }
};
function openCustomResModal(rKey, it, resMap, onSaved){
 const p=curProj(); if(!p||!it)return;
 cresCurKey=rKey; cresOnSaved=onSaved; cresResLookup=new Map();
 const dl=$('cresCatalogList');
 if(dl&&resMap){
  const opts=[];
  resMap.forEach(v=>{
   if(!v||!v.name||String(v.id||'').startsWith('cust_')||String(v.id||'').startsWith('dar_')) return;
   const lbl=`${v.name} [${v.id}]`;
   cresResLookup.set(lbl.toLowerCase(),v);
   cresResLookup.set(String(v.name).trim().toLowerCase(),v);
   opts.push(`<option value="${esc(lbl)}">${esc(v.type)} • ₹${f2(v.rate)}/${esc(v.unit||'')}</option>`);
  });
  dl.innerHTML=opts.join('');
 }
 const itRate=+calcFinalRate(it)||+it.rate||0;
 if($('cresItemInfo')) $('cresItemInfo').innerHTML=`<b>${esc(it.code||'NS')}</b> (${esc(it.unit||'Unit')} • Rate ₹${f2(itRate)}) — ${esc(it.desc||'')}`;
 const existing=p.estimate?.customResRecipes?.[rKey];
 if(Array.isArray(existing)&&existing.length){
  cresDraft=JSON.parse(JSON.stringify(existing));
 } else if(it.analysis&&Array.isArray(it.analysis.rows)&&it.analysis.rows.length){
  cresDraft=it.analysis.rows.map((ar,idx)=>({resId:`cust_${rKey}_${idx}`,name:ar.name||ar.desc||'Resource',type:/lab|mach|car|hire|t&p/i.test(ar.cat||ar.type||'')?'Labour/Mach.':'Material',unit:ar.unit||'Unit',rate:+ar.rate||0,factor:+ar.qty||+ar.factor||0}));
 } else {
  cresDraft=[{resId:`cust_${rKey}_0`,name:`${it.desc||it.code||'NS Item'}`,type:'Material',unit:it.unit||'Unit',rate:itRate,factor:1}];
 }
 cresDraft._itemMeta={desc:it.desc||'',code:it.code||'NS',unit:it.unit||'Unit',rate:itRate};
 renderCresRows();
 $('customResModal')?.classList.add('open');
}
$('btnCresAddRow')?.addEventListener('click',()=>{
 cresDraft.push({resId:'',name:'',type:'Material',unit:'Unit',rate:0,factor:1});
 renderCresRows();
});
$('btnCresUseDirect')?.addEventListener('click',()=>{
 const m=cresDraft._itemMeta||{desc:'Direct Item',unit:'Unit',rate:0};
 cresDraft=[{resId:`cust_${cresCurKey}_0`,name:m.desc||m.code||'Direct Resource',type:'Material',unit:m.unit||'Unit',rate:+m.rate||0,factor:1}];
 renderCresRows();
});
$('btnCresClear')?.addEventListener('click',()=>{
 const p=curProj(); if(!p||!cresCurKey)return;
 if(p.estimate?.customResRecipes) delete p.estimate.customResRecipes[cresCurKey];
 saveProjectsLocal(); $('customResModal')?.classList.remove('open');
 toast('Removed custom resource analysis');
 if(typeof cresOnSaved==='function') cresOnSaved();
});
$('btnCresSave')?.addEventListener('click',()=>{
 const p=curProj(); if(!p||!cresCurKey)return;
 const clean=cresDraft.filter(r=>String(r.name||'').trim()&&(+r.factor>0)).map((r,idx)=>({resId:r.resId||`cust_${cresCurKey}_${idx}`,name:String(r.name).trim(),type:r.type==='Labour/Mach.'?'Labour/Mach.':'Material',unit:r.unit||'Unit',rate:+r.rate||0,factor:+r.factor||0}));
 p.estimate.customResRecipes=p.estimate.customResRecipes||{};
 if(clean.length) p.estimate.customResRecipes[cresCurKey]=clean;
 else delete p.estimate.customResRecipes[cresCurKey];
 saveProjectsLocal(); $('customResModal')?.classList.remove('open');
 toast(`Saved ${clean.length} resource factor(s)!`);
 if(typeof cresOnSaved==='function') cresOnSaved();
});
function buildHewpChildRows(meas,unitSys='metric',qMap=null){
 return (meas||[]).map(m=>{
  const mDesc=m.linkId?(`${m.desc||'Linked Qty'}${m.note?' — '+m.note:''}`):(m.desc||'.');
  const isImp=(unitSys||'metric')==='imperial'&&!m.linkId;
  let rawNo=m.linkId?((m.linkPct??100)/100):(evalMeasNum(m.no)||1);
  const cv=v=>(v!==''&&v!==0&&!isNaN(v))?(isImp?v*FT:v):'';
  const rawL=m.linkId?((qMap&&qMap[m.linkId]!=null)?qMap[m.linkId]:(evalMeasNum(m.l)||1)):cv(evalMeasNum(m.l));
  const rawB=cv(evalMeasNum(m.b)), rawH=cv(evalMeasNum(m.h)), rawD=evalMeasNum(m.direct);
  const isDirectOnly=(rawL===''&&rawB===''&&rawH===''&&rawD!==''&&!isNaN(rawD));
  const isNeg=!!(m.deduct||isDeductDesc(mDesc)||(+rawNo||0)<0||(rawD!==''&&+rawD<0));
  const lVal=isDirectOnly?r3(Math.abs(rawD)):(rawL!==''?r3(Math.abs(rawL)):1);
  const bVal=isDirectOnly?1:(rawB!==''?r3(Math.abs(rawB)):1);
  const dVal=isDirectOnly?1:(rawH!==''?r3(Math.abs(rawH)):1);
  const qtyVal=(rawD!==''&&!isNaN(rawD))?r3(Math.abs(rawD)):1;
  const noVal=isNeg?-Math.abs(r3(rawNo)||1):Math.abs(r3(rawNo)||1);
  return {desc:mDesc||'.',no:noVal,l:lVal,b:bVal,d:dVal,qty:qtyVal,is_negative:isNeg};
 });
}
async function stageHewpExportPackage({docType,workName,payload,itemCount,btn,emptyMsg}){
 if(!itemCount){toast(emptyMsg||'Add items before exporting for HEWP');return;}
 if(navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(payload,null,2)).catch(()=>{});
 if(!sbClient||!sbSession?.user){
  setAuthGateView('login');
  toast('Sign in to send Export HEWP to Cloud Upload Queue (JSON copied to clipboard)');
  return;
 }
 const oldTxt=btn?btn.innerHTML:'';
 if(btn){btn.disabled=true;btn.innerHTML='<span class="material-icons" style="font-size:15px;">sync</span> Staging...';}
 try{
  const row={user_email:sbSession.user.email.toLowerCase().trim(),work_name:workName||'Untitled Work',doc_type:docType||'Estimate',payload,status:'Ready'};
  let {error}=await sbClient.from('staged_exports').insert([row]);
  if(error&&(error.code==='42703'||error.code==='PGRST204')){
   delete row.status;
   ({error}=await sbClient.from('staged_exports').insert([row]));
  }
  if(error) throw error;
  if(typeof refreshHewpBadge==='function') refreshHewpBadge();
  toast(`Staged ${itemCount} ${docType} item(s) to Cloud Upload Queue for HEWP Extension!`);
 }catch(err){
  toast('Staged Export failed: '+(err.message||'Check Supabase permissions'));
 }finally{
  if(btn){btn.disabled=false;btn.innerHTML=oldTxt;}
 }
}
$('btnExportHewp').onclick=async()=>{
 const p=curProj(); if(!p)return;
 const e=calcEst(p), hewpData=[]; let itemCount=0;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>{
  const items=[];
  sc.items.forEach(it=>{
   const child_rows=buildHewpChildRows(it.meas,it.unitSys,e.qMap);
   if(child_rows.length){items.push({type:it.isNs?'NS':'HSR',hsr_no:it.code||'NS',desc:it.desc,rate_type:getItemRateType(it),child_rows});itemCount++;}
  });
  if(items.length) hewpData.push({main_comp:mc.name,sub_comp:sc.name,items});
 }));
 await stageHewpExportPackage({docType:'Estimate',workName:p.meta.work||'Untitled Estimate',payload:hewpData,itemCount,btn:$('btnExportHewp'),emptyMsg:'Add measurements to at least one item before exporting for HEWP'});
};
$('btnAddMainComp').onclick=()=>{const p=curProj();p.estimate.components.push({id:'mc_'+Date.now(),name:`${p.estimate.components.length+1}.0 Main Component`,subs:[{id:'sc_'+Date.now(),name:'Sub-Component',items:[]}]});renderEstimate();};
$('btnDeAddHsrCharge').onclick=()=>openTaxModal('de_hsr',-1);
$('btnDeAddNsCharge').onclick=()=>openTaxModal('de_ns',-1);
$('btnDeSaveDefault').onclick=async()=>{
 const p=curProj(); if(!p)return;
 PREFS.defHsrCharges=JSON.parse(JSON.stringify(p.estimate.hsrCharges||[]));
 PREFS.defNsCharges=JSON.parse(JSON.stringify(p.estimate.nsCharges||[]));
 localStorage.setItem('cm_de_default_charges',JSON.stringify({hsr:PREFS.defHsrCharges,ns:PREFS.defNsCharges}));
 if(sbClient&&sbSession?.user?.email){try{await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});}catch(_){}}
 toast('Saved HSR & NS charges as default for all new Detailed Estimates!');
};

// DNIT Abstract + Variations + Running / Final Bill (Detailed Estimate-style Single-Row UI + Reorder + Bulk Select)
function dnitRowQty(it){
 const ms=it?.meas||[];
 if(ms.length) return itemQty(it,null);
 return +it?.dnitQty||0;
}
function varRowPropQty(it){
 const ms=it?.meas||[];
 if(ms.length) return itemQty(it,null);
 return +it?.propQty||0;
}
function calcDnit(p){
 const d=p?.dnit; if(!d)return{hsr:0,ns:0,tend:0,exactTotal:0,total:0,count:0};
 let hsr=0,ns=0;
 (d.items||[]).forEach(it=>{
  const a=r2(dnitRowQty(it)*(+it.rate||0));
  if(it.isNs)ns=r2(ns+a); else hsr=r2(hsr+a);
 });
 const tend=r2(hsr*(+d.tenderPct||0)/100);
 const exactTotal=r2(hsr+tend+ns), total=Math.round(exactTotal);
 return{hsr,ns,tend,exactTotal,total,count:(d.items||[]).length};
}
function calcVariation(v){
 if(!v) return {prevHsr:0,prevNs:0,propHsr:0,propNs:0,prevTend:0,propTend:0,prevTotal:0,propTotal:0,diffAmt:0,diffPct:0,incCount:0,decCount:0,omitCount:0,newCount:0,unchangedCount:0,count:0};
 let prevHsr=0, prevNs=0, propHsr=0, propNs=0, incCount=0, decCount=0, omitCount=0, newCount=0, unchangedCount=0;
 const tp=+v.tenderPct||0;
 (v.items||[]).forEach(it=>{
  const pv=+it.prevQty||0, pr=varRowPropQty(it), rt=+it.rate||0;
  const pa=r3(pv*rt), ra=r3(pr*rt), dq=r3(pr-pv);
  if(it.isNs){prevNs=r3(prevNs+pa);propNs=r3(propNs+ra);} else {prevHsr=r3(prevHsr+pa);propHsr=r3(propHsr+ra);}
  if(pv<=1e-9 && pr>1e-9) newCount++;
  else if(pv>1e-9 && pr<=1e-9) omitCount++;
  else if(dq>1e-6) incCount++;
  else if(dq<-1e-6) decCount++;
  else unchangedCount++;
 });
 const prevTend=r3(prevHsr*tp/100), propTend=r3(propHsr*tp/100);
 const prevTotal=r3(prevHsr+prevTend+prevNs), propTotal=r3(propHsr+propTend+propNs);
 const diffAmt=r3(propTotal-prevTotal), diffPct=prevTotal>0?(diffAmt/prevTotal*100):0;
 return {prevHsr,prevNs,propHsr,propNs,prevTend,propTend,prevTotal,propTotal,diffAmt,diffPct,incCount,decCount,omitCount,newCount,unchangedCount,count:(v.items||[]).length};
}
function getBillTabArray(p){
 if(!p) return [];
 if(p.activeBillTab==='dnit') return p.dnit?.items||[];
 if(p.activeBillTab==='variation'){
  const v=(p.variations||[])[p.activeVarIdx||0];
  return v?.items||[];
 }
 return p.bill?.items||[];
}
function billRateTypeSelectHtml(it,i){
 const cur=it.isNs?'NS Rate':(it.rateType||'Through Rate');
 const baseOpts=HSR_RATE_KEYS.map(x=>x[0]);
 const opts=it.isNs?['NS Rate']:[...new Set([cur,...baseOpts])];
 return `<select data-native="1" onchange="editBillRateType(${i},this.value)" title="Rate Type" style="width:auto;max-width:96px;padding:1px 4px;font-size:10px;border-radius:5px;background:#f8fafc;color:#475569;font-weight:600;margin-top:2px;">${opts.map(o=>`<option value="${esc(o)}" ${o===cur?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
}
window.editBillRateType=(i,val)=>{
 const p=curProj(), arr=getBillTabArray(p);
 if(!arr||!arr[i])return;
 arr[i].rateType=val||'Through Rate';
 saveProjectsLocal(); renderBill();
};
function billRowAmounts(it){
 const q=itemQty(it,null);
 const pctPay=(it.pctPayable===undefined||it.pctPayable==='')?100:(+it.pctPayable||0);
 const rawAmt=Math.floor(q*(+it.rate||0)+1e-9);
 const netAmt=Math.floor((rawAmt*pctPay/100)+1e-9);
 return {q,pctPay,rawAmt,netAmt};
}
function calcBill(p){
 if(!p)return{hsr:0,ns:0,tend:0,totAmt:0,gross:0,taxBase:0,sd:0,it:0,lc:0,tds:0,coop:0,taxDed:0,otherDed:0,net:0};
 const b=p.bill; let hsr=0,ns=0;
 (b.items||[]).forEach(it=>{
  const {netAmt}=billRowAmounts(it);
  if(it.isNs)ns+=netAmt;else hsr+=netAmt;
 });
 const tend=Math.floor((hsr*(+b.tenderPct||0)/100)+1e-9), totAmt=hsr+tend+ns;
 const gross=Math.round(totAmt+(+b.escAmt||0)+(+b.prevSecAdv||0)+(+b.newSecAdv||0));
 const hasPrevTax=b.billMode==='cumulative'&&((+b.prevSd||0)>0||(+b.prevIt||0)>0||(+b.prevLc||0)>0||(+b.prevTds||0)>0||(+b.prevCoop||0)>0);
 const taxBase=Math.max(0,gross-(+b.alreadyPaid||0));
 const calcTax=(pct,prevVal)=>{
  const pc=+pct||0; if(pc<=0)return 0;
  return hasPrevTax?Math.max(0,Math.ceil((gross*pc/100)-1e-9)-Math.round(+prevVal||0)):Math.ceil((taxBase*pc/100)-1e-9);
 };
 const sd=calcTax(b.sdPct,b.prevSd), it=calcTax(b.itPct,b.prevIt), lc=calcTax(b.lcPct,b.prevLc), tds=calcTax(b.tdsGstPct,b.prevTds), coop=calcTax(b.coopPct,b.prevCoop);
 const taxDed=sd+it+lc+tds+coop;
 const otherDed=Math.round((+b.alreadyPaid||0)+(+b.secAdvRec||0)+(+b.recAmt||0)+(+b.ldAmt||0));
 return{hsr,ns,tend,totAmt,gross,taxBase,sd,it,lc,tds,coop,taxDed,otherDed,net:gross-taxDed-otherDed};
}
window.editBillRate=i=>{
 const p=curProj(), arr=getBillTabArray(p);
 if(!arr||!arr[i])return;
 const it=arr[i];
 const raw=prompt(`Finalised Rate (₹) for "${it.isNs?'NS':it.code}" (PDF / Agreement rate — never overwritten by live HSR/NS):`,it.rate??0);
 if(raw===null)return;
 const num=parseFloat(raw);
 if(isNaN(num)||num<0){toast('Enter a valid non-negative rate');return;}
 it.rate=num; it.rateLocked=true; it.rateSource=it.rateSource||'Manual Finalised Rate';
 saveProjectsLocal(); renderBill(); toast('Updated rate');
};
window.dupBillItem=i=>{
 const p=curProj(), arr=getBillTabArray(p);
 if(!arr||!arr[i])return;
 const cp=JSON.parse(JSON.stringify(arr[i]));
 cp.id=(p.activeBillTab==='dnit'?'di_':(p.activeBillTab==='variation'?'vi_':'bi_'))+Date.now()+'_'+Math.random();
 arr.splice(i+1,0,cp);
 saveProjectsLocal(); renderAll(); toast('Item duplicated!');
};
window.delBillRow=i=>{
 const p=curProj(), arr=getBillTabArray(p);
 if(!arr)return;
 arr.splice(i,1); saveProjectsLocal(); renderAll();
};
window.syncDnitToActiveBill=(replace=false)=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const dItems=p.dnit?.items||[];
 if(!dItems.length){toast('DNIT Abstract has no items yet');return;}
 const normK=x=>`${String(x.code||'').trim().toUpperCase()}|${String(x.desc||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,48)}`;
 const toBill=dIt=>({
  id:'bi_'+Date.now()+'_'+Math.random(),
  code:dIt.code||'NS',
  isNs:!!dIt.isNs,
  desc:dIt.desc||'',
  unit:dIt.unit||'Unit',
  dnitQty:dnitRowQty(dIt),
  prevQty:0,
  rate:+dIt.rate||0,
  rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),
  rateLocked:!!dIt.rateLocked,
  rateSource:dIt.rateSource||'DNIT Abstract',
  pctPayable:100,
  component:dIt.component||'',
  subWork:dIt.subWork||'',
  meas:[]
 });
 if(replace||!p.bill.items.length){
  p.bill.items=dItems.map(toBill);
 } else {
  dItems.forEach(dIt=>{
   const k=normK(dIt), cUp=String(dIt.code||'').trim().toUpperCase(), dq=dnitRowQty(dIt);
   const ex=p.bill.items.find(bi=>normK(bi)===k||(!dIt.isNs&&cUp&&cUp!=='NS'&&String(bi.code||'').toUpperCase()===cUp));
   if(ex){ex.dnitQty=dq;ex.rate=+dIt.rate||0;ex.rateType=dIt.isNs?'NS Rate':(dIt.rateType||ex.rateType||'Through Rate');ex.rateLocked=!!dIt.rateLocked;ex.rateSource=dIt.rateSource||'DNIT Abstract';if(dIt.component&&!ex.component)ex.component=dIt.component;if(dIt.subWork&&!ex.subWork)ex.subWork=dIt.subWork;}
   else p.bill.items.push(toBill(dIt));
  });
 }
 if(!p.bill.tenderPct&&p.dnit.tenderPct) p.bill.tenderPct=+p.dnit.tenderPct||0;
 p.activeBillTab='bill';
 saveProjectsLocal(); renderAll();
 toast(`Synced ${dItems.length} DNIT item(s) to ${p.bill.title||'R.A. Bill'}!`);
};
window.applyVariationToDnit=()=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const v=p.variations?.[p.activeVarIdx||0];
 if(!v||!(v.items||[]).length){toast('This Variation has no items yet');return;}
 const normK=x=>`${String(x.code||'').trim().toUpperCase()}|${String(x.desc||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,48)}`;
 let upd=0, add=0;
 v.items.forEach(vIt=>{
  const pq=varRowPropQty(vIt), k=normK(vIt), cUp=String(vIt.code||'').trim().toUpperCase();
  const rtType=vIt.isNs?'NS Rate':(vIt.rateType||'Through Rate');
  const exD=p.dnit.items.find(di=>normK(di)===k||(!vIt.isNs&&cUp&&cUp!=='NS'&&String(di.code||'').toUpperCase()===cUp));
  if(exD){
   exD.dnitQty=pq; exD.meas=[];
   exD.rate=+vIt.rate||0; exD.rateType=rtType; exD.rateLocked=!!vIt.rateLocked; exD.rateSource=v.title||'Approved Variation';
   if(vIt.component&&!exD.component) exD.component=vIt.component;
   if(vIt.subWork&&!exD.subWork) exD.subWork=vIt.subWork;
   upd++;
  } else if(pq>0){
   p.dnit.items.push({id:'di_'+Date.now()+'_'+Math.random(),code:vIt.code||'NS',isNs:!!vIt.isNs,desc:vIt.desc||'',unit:vIt.unit||'Unit',dnitQty:pq,rate:+vIt.rate||0,rateType:rtType,rateLocked:!!vIt.rateLocked,rateSource:v.title||'Variation Extra Item',component:vIt.component||'',subWork:vIt.subWork||'',meas:[]});
   add++;
  }
  const exB=p.bill.items.find(bi=>normK(bi)===k||(!vIt.isNs&&cUp&&cUp!=='NS'&&String(bi.code||'').toUpperCase()===cUp));
  if(exB){
   exB.dnitQty=pq;
   if(!exB.rateLocked && +vIt.rate>0){exB.rate=+vIt.rate;exB.rateType=rtType;}
  } else if(pq>0){
   p.bill.items.push({id:'bi_'+Date.now()+'_'+Math.random(),code:vIt.code||'NS',isNs:!!vIt.isNs,desc:vIt.desc||'',unit:vIt.unit||'Unit',dnitQty:pq,prevQty:0,rate:+vIt.rate||0,rateType:rtType,rateLocked:!!vIt.rateLocked,rateSource:v.title||'Variation Extra Item',pctPayable:100,component:vIt.component||'',subWork:vIt.subWork||'',meas:[]});
  }
 });
 v.appliedToDnit=true;
 p.activeBillTab='dnit';
 saveProjectsLocal(); renderAll();
 toast(`Applied ${v.title} to DNIT Abstract & ${p.bill.title||'Bill'} (${upd} revised, ${add} extra added)!`);
};
let billFilter='all', billClipLines=true, billSelectMode=false, billDragSrcIdx=null, pendingBillNewItemFocus=false;
let billTargetComp={mc:'',sc:''};
function resolveBillFallbackComp(p){
 const w=(p?.meta?.work||'').trim();
 return w||'CIVIL WORKS';
}
function getBillDefaultTarget(p, arr){
 const fbMc=resolveBillFallbackComp(p);
 if(billTargetComp.mc) return {mc:billTargetComp.mc,sc:billTargetComp.sc||billTargetComp.mc};
 const last=(arr||[])[(arr||[]).length-1];
 if(last && (last.component||last.subWork)) return {mc:last.component||fbMc,sc:last.subWork||last.component||fbMc};
 return {mc:fbMc,sc:fbMc};
}
function groupBillEntries(visEntries, fallbackMc='CIVIL WORKS'){
 const mcList=[], mcMap=new Map();
 (visEntries||[]).forEach(entry=>{
  const mcName=String(entry.it?.component||'').trim()||fallbackMc;
  const scName=String(entry.it?.subWork||'').trim()||mcName;
  if(!mcMap.has(mcName)){const g={mc:mcName,subs:[],scMap:new Map()};mcMap.set(mcName,g);mcList.push(g);}
  const mcGrp=mcMap.get(mcName);
  if(!mcGrp.scMap.has(scName)){const sg={sc:scName,entries:[]};mcGrp.scMap.set(scName,sg);mcGrp.subs.push(sg);}
  mcGrp.scMap.get(scName).entries.push(entry);
 });
 return mcList;
}
window.renameBillComp=(oldMc, newMc)=>{
 const p=curProj(), arr=getBillTabArray(p), nw=String(newMc||'').trim();
 if(!arr||!nw||nw===oldMc)return;
 const fb=resolveBillFallbackComp(p);
 arr.forEach(it=>{
  const cur=String(it.component||'').trim()||fb;
  if(cur===oldMc){
   if(!it.subWork||it.subWork===oldMc) it.subWork=nw;
   it.component=nw;
  }
 });
 if(billTargetComp.mc===oldMc) billTargetComp.mc=nw;
 saveProjectsLocal(); renderAll(); toast(`Renamed Main Component to "${nw}"`);
};
window.renameBillSubComp=(mcName, oldSc, newSc)=>{
 const p=curProj(), arr=getBillTabArray(p), nw=String(newSc||'').trim();
 if(!arr||!nw||nw===oldSc)return;
 const fb=resolveBillFallbackComp(p);
 arr.forEach(it=>{
  const cMc=String(it.component||'').trim()||fb, cSc=String(it.subWork||'').trim()||cMc;
  if(cMc===mcName && cSc===oldSc) it.subWork=nw;
 });
 if(billTargetComp.mc===mcName && billTargetComp.sc===oldSc) billTargetComp.sc=nw;
 saveProjectsLocal(); renderAll(); toast(`Renamed Sub-Component to "${nw}"`);
};
window.addBillTargetItem=(mcName, scName)=>{
 billTargetComp={mc:mcName||'',sc:scName||mcName||''};
 openHsrPicker(-1,-1);
};
window.promptBillNewComponent=()=>{
 const p=curProj(); if(!p)return;
 const fb=resolveBillFallbackComp(p);
 const mc=prompt('Enter Main Component name (e.g. CIVIL WORKS / PH WORKS):', billTargetComp.mc||fb);
 if(mc===null)return;
 const mcClean=mc.trim()||fb;
 const sc=prompt('Enter Sub-Component name (e.g. BOUNDARY WALL / DRAIN 1):', mcClean);
 if(sc===null)return;
 const scClean=sc.trim()||mcClean;
 billTargetComp={mc:mcClean,sc:scClean};
 renderBill();
 toast(`Next item will be added under "${mcClean} › ${scClean}" — pick or type item code`);
 openHsrPicker(-1,-1);
};
function ensureBills(p){
 if(!p)return null;
 if(!p.dnit||typeof p.dnit!=='object') p.dnit=defDnitState();
 else p.dnit={...defDnitState(),...p.dnit,items:Array.isArray(p.dnit.items)?p.dnit.items:[]};
 if(!Array.isArray(p.variations)) p.variations=[];
 p.variations=p.variations.map((v,vi)=>({...defVariationState(vi+1),...v,items:Array.isArray(v?.items)?v.items:[]}));
 p.activeVarIdx=Math.max(0,Math.min(p.activeVarIdx||0,Math.max(0,p.variations.length-1)));
 if(!Array.isArray(p.bills)||!p.bills.length){
  p.bills=[p.bill||defBillState(false)];
  p.activeBillIdx=0;
 }
 const idx=Math.max(0,Math.min(p.activeBillIdx||0,p.bills.length-1));
 p.activeBillIdx=idx;
 p.bill=p.bills[idx];
 if(p.activeBillTab!=='dnit'&&p.activeBillTab!=='variation'&&p.activeBillTab!=='bill'){
  p.activeBillTab=(p.dnit.items.length||!(p.bill.items||[]).length)?'dnit':'bill';
 }
 if(p.activeBillTab==='variation'&&!p.variations.length) p.activeBillTab='dnit';
 return p.bill;
}
function syncBillToolbarState(){
 const w=$('billListWrap');
 if(w) w.classList.toggle('est-clip',billClipLines);
 const bt=$('btnBillToggleDescLines');
 if(bt){
  bt.className=billClipLines?'btn btn-soft btn-sm':'btn btn-ghost btn-sm';
  bt.title=billClipLines?'Showing Single-Line Descriptions (Click for Multi-Line)':'Showing Multi-Line Descriptions (Click for Single-Line)';
  const ic=bt.querySelector('.material-icons');
  if(ic) ic.textContent=billClipLines?'short_text':'wrap_text';
 }
 const bs=$('btnBillSelectToggle');
 if(bs) bs.className=billSelectMode?'btn btn-primary btn-sm':'btn btn-ghost btn-sm';
}
function syncBillBulkBar(){
 const p=curProj(), tab=p?.activeBillTab;
 const cks=[...document.querySelectorAll('.bill-item-ck:checked')];
 if($('billBulkBar')) $('billBulkBar').style.display=cks.length?'flex':'none';
 if($('billBulkCount')) $('billBulkCount').textContent=`${cks.length} selected`;
 if($('billBulkPctWrap')) $('billBulkPctWrap').style.display=tab==='bill'?'inline-flex':'none';
 if($('varBulkActionsWrap')) $('varBulkActionsWrap').style.display=tab==='variation'?'inline-flex':'none';
}
function renderBillAttn(p){
 const w=$('billAttnWrap'); if(!w||!p)return;
 const iss=getProjectIssues(p);
 if(!iss.billItemCount){w.innerHTML='';return;}
 if(!iss.billTotalCount){
  w.innerHTML='<span class="attn-pill ok" title="All bill items measured within DNIT quantity"><span class="material-icons" style="font-size:14px;">check_circle</span> Bill Ready</span>';
  return;
 }
 if(iss.billOverDnit){
  w.innerHTML=`<button type="button" class="attn-pill danger" onclick="if(curProj())curProj().activeBillTab='bill';billFilter='over';renderBill();"><span class="material-icons" style="font-size:14px;">error_outline</span> ${iss.billOverDnit} over-DNIT</button>`;
  return;
 }
 w.innerHTML=`<button type="button" class="attn-pill warn" onclick="if(curProj())curProj().activeBillTab='bill';billFilter='zero';renderBill();"><span class="material-icons" style="font-size:14px;">warning_amber</span> ${iss.billZeroQty} zero-qty</button>`;
}
function renderBill(){
 const p=curProj();if(!p)return;
 const b=ensureBills(p), d=p.dnit, v=(p.variations||[])[p.activeVarIdx||0]||null;
 const tab=p.activeBillTab, isDnit=(tab==='dnit'), isVar=(tab==='variation'&&!!v);
 const c=calcBill(p), dc=calcDnit(p), vc=isVar?calcVariation(v):null;
 if(isDnit){
  if($('billKpiLbl1')) $('billKpiLbl1').textContent='HSR DNIT Cost';
  if($('billKpiLbl2')) $('billKpiLbl2').textContent='NS DNIT Cost';
  if($('billKpiLbl3')) $('billKpiLbl3').textContent='Total DNIT / Agreement Cost';
  if($('billKpiDed')) $('billKpiDed').className='kpi-val';
  setKpiAmt('billKpiGross',dc.hsr);
  setKpiAmt('billKpiDed',dc.ns);
  setKpiAmt('billKpiNet',dc.total);
 } else if(isVar){
  if($('billKpiLbl1')) $('billKpiLbl1').textContent='As Per Previous Approval';
  if($('billKpiLbl2')) $('billKpiLbl2').textContent='Proposed Site Variation';
  if($('billKpiLbl3')) $('billKpiLbl3').textContent='Net Variation Difference';
  if($('billKpiDed')) $('billKpiDed').className='kpi-val';
  setKpiAmt('billKpiGross',vc.prevTotal);
  setKpiAmt('billKpiDed',vc.propTotal);
  if($('billKpiNet')){
   $('billKpiNet').className='kpi-val '+(vc.diffAmt>=0?'is-success':'is-danger');
   setKpiAmt('billKpiNet',Math.abs(vc.diffAmt),vc.diffAmt>=0?'+ ':'- ');
  }
 } else {
  if($('billKpiLbl1')) $('billKpiLbl1').textContent='Total Gross Amount';
  if($('billKpiLbl2')) $('billKpiLbl2').textContent='Total Deductions';
  if($('billKpiLbl3')) $('billKpiLbl3').textContent='Net Payable Amount';
  if($('billKpiDed')) $('billKpiDed').className='kpi-val is-danger';
  if($('billKpiNet')) $('billKpiNet').className='kpi-val is-success';
  setKpiAmt('billKpiGross',c.gross);
  setKpiAmt('billKpiDed',c.taxDed+c.otherDed,'- ');
  setKpiAmt('billKpiNet',c.net);
 }
 renderBillAttn(p);
 if($('btnDnitSyncToBill')) $('btnDnitSyncToBill').style.display=(isDnit&&d.items.length)?'inline-flex':'none';
 if($('btnVarApplyDnit')) $('btnVarApplyDnit').style.display=(isVar&&v.items.length)?'inline-flex':'none';
 if($('btnBillStudiosWrap')){
  $('btnBillStudiosWrap').style.display=(!isDnit&&!isVar)?'inline-flex':'none';
  if($('btnBillStudios')) $('btnBillStudios').title=`Open Steel BBS or Electrical Studio for ${b.title||(b.billType==='final'?'Final Bill':'this Bill')}`;
 }
 if($('btnBillBbs')){
  $('btnBillBbs').style.display='none';
  $('btnBillBbs').title=`Open Steel & BBS for ${b.title||(b.billType==='final'?'Final Bill':'this Bill')}`;
 }
 if($('btnBillExportHewp')){
  $('btnBillExportHewp').style.display=(isDnit)?'none':'inline-flex';
  if($('btnBillExportHewpLbl')) $('btnBillExportHewpLbl').textContent=isVar?'Export Variation HEWP':'Export Bill HEWP';
 }
 if($('dnitMetaFields')) $('dnitMetaFields').style.display=isDnit?'grid':'none';
 if($('varMetaFields')) $('varMetaFields').style.display=isVar?'grid':'none';
 if($('billMetaFields')) $('billMetaFields').style.display=(!isDnit&&!isVar)?'grid':'none';
 if($('billRegTitle')) $('billRegTitle').textContent=isDnit?'DNIT Abstract — Sanctioned Agreement BOQ':(isVar?`${v.title||'Variation'} — Previous Approval vs Site Conditions`:'Bill Measurement & Variation Register');
 if($('billSummaryTitle')) $('billSummaryTitle').textContent=isDnit?'DNIT Abstract Cost Summary':(isVar?'Variation Summary Abstract (Previous vs Proposed)':'Bill Calculations (Add-On Standard Bill)');
 if($('billTabsBar')){
  const dTab=`<button type="button" class="${isDnit?'on':''}" data-btab="dnit" title="Sanctioned Agreement / DNIT Schedule"><span class="material-icons" style="font-size:13px;">assignment</span><span class="tab-lbl">DNIT Abstract</span>${d.items.length?'<span class="tab-x" data-cleardnit="1" title="Clear all DNIT Abstract items">×</span>':''}</button>`;
  const vTabs=(p.variations||[]).map((vr,vi)=>`<button type="button" class="${(isVar&&vi===p.activeVarIdx)?'on':''}" data-vidx="${vi}" title="Site Variation"><span class="material-icons" style="font-size:13px;">compare_arrows</span><span class="tab-lbl">${esc(vr.title||`Variation ${vi+1}`)}${vr.appliedToDnit?' ✓':''}</span><span class="tab-x" data-delvar="${vi}" title="Delete ${esc(vr.title||`Variation ${vi+1}`)}">×</span></button>`).join('');
  const rTabs=p.bills.map((bl,bi)=>{
   const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
   const canDel=p.bills.length>1||(bl.items&&bl.items.length>0);
   return `<button type="button" class="${(!isDnit&&!isVar&&bi===p.activeBillIdx)?'on':''}" data-bidx="${bi}"><span class="tab-lbl">${esc(lbl)}</span>${canDel?`<span class="tab-x" data-delbill="${bi}" title="${p.bills.length>1?'Delete this Bill':'Clear items in this Bill'}">×</span>`:''}</button>`;
  }).join('');
  $('billTabsBar').innerHTML=dTab+vTabs+rTabs;
 }
 if($('btnAddFinalBill')) $('btnAddFinalBill').style.display=p.bills.some(x=>x.billType==='final')?'none':'inline-flex';
 $('billTypeToggle').querySelectorAll('button').forEach(btn=>btn.classList.toggle('on',btn.dataset.btype===b.billType));
 if($('dnitTenderId')) $('dnitTenderId').value=d.tenderId||'';
 if($('dnitAgency')) $('dnitAgency').value=d.agency||'';
 if($('dnitTenderPct')) $('dnitTenderPct').value=d.tenderPct??0;
 if($('dnitDateInput')) $('dnitDateInput').value=d.date||'';
 if(isVar){
  if($('varTitleInput')) $('varTitleInput').value=v.title||'';
  if($('varAllotmentInput')) $('varAllotmentInput').value=v.allotmentNo||'';
  if($('varTenderPct')) $('varTenderPct').value=v.tenderPct??0;
  if($('varDateInput')) $('varDateInput').value=v.date||'';
 }
 $('billTitleInput').value=b.title||''; $('billTenderPct').value=b.tenderPct??0; $('billDateInput').value=b.date||'';

 if($('billFilterToggle')){
  const fOpts=isDnit?[['all','All'],['hsr','HSR'],['ns','NS']]:(isVar?[['all','All'],['changed','Changed'],['inc','Increase (+)'],['dec','Decrease/Omit (−)'],['new','New Items']]:[['all','All'],['pos','Measured'],['zero','Zero'],['over','Over-DNIT']]);
  if(!fOpts.some(x=>x[0]===billFilter)) billFilter='all';
  $('billFilterToggle').innerHTML=fOpts.map(([k,lbl])=>`<button type="button" class="${billFilter===k?'on':''}" data-bfilt="${k}">${lbl}</button>`).join('');
 }
 syncBillToolbarState();

 const bq=($('billSearchInput')?.value||'').trim().toLowerCase();
 const fbComp=resolveBillFallbackComp(p);
 const activeTarget=getBillDefaultTarget(p, isDnit?d.items:(isVar?v.items:b.items));
 if(isDnit){
  const visDnit=d.items.map((it,i)=>({it,i})).filter(({it})=>{
   if(bq && !(String(it.code||'')+' '+String(it.desc||'')+' '+String(it.component||'')+' '+String(it.subWork||'')+' '+String(it.rateType||'')).toLowerCase().includes(bq)) return false;
   if(billFilter==='hsr' && it.isNs) return false;
   if(billFilter==='ns' && !it.isNs) return false;
   return true;
  });
  const dnitGroups=groupBillEntries(visDnit,fbComp);
  const renderDnitRow=({it,i})=>{
   const dq=dnitRowQty(it), amt=r2(dq*(+it.rate||0)), mLen=(it.meas||[]).length;
   const lockPill=it.rateLocked?`<span class="pill pill-green" style="font-size:9px;padding:0 5px;" title="${esc(it.rateSource||'Finalised Rate from PDF')}"><span class="material-icons" style="font-size:10px;">lock</span> Finalised</span>`:'';
   return `<tr class="est-single-row" data-bdragidx="${i}">
    ${billSelectMode?`<td class="c"><input type="checkbox" class="bill-item-ck" data-bck="${i}"></td>`:''}
    <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder">drag_indicator</span><span class="sr-badge">#${i+1}</span></td>
    <td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}">${esc(it.isNs?(it.code||'NS'):it.code)}</span></td>
    <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${esc(it.desc)}</span></td>
    <td><b>${esc(it.unit||'Unit')}</b></td>
    <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;"><button type="button" class="btn-icon ${mLen?'meas-on':''}" style="width:26px;height:26px;" onclick="openMeasModal('dnit',0,0,${i})" title="Enter / Edit Measurements"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${mLen}</span></button><input type="number" step="0.001" data-di="${i}" value="${dq||''}" placeholder="0.000" ${mLen?'readonly title="Controlled by Measurement Sheet"':''} style="width:82px;text-align:right;font-weight:700;"></div></td>
    <td class="r mono"><div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:3px;"><span>₹${f2(it.rate)}</span><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;border:none;" onclick="editBillRate(${i})" title="Edit Rate"><span class="material-icons" style="font-size:13px;">edit</span></button></div><div style="display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:wrap;">${billRateTypeSelectHtml(it,i)}${lockPill}</div></td>
    <td class="r mono" style="color:var(--primary);font-weight:700;">₹${f2(amt)}</td>
    <td class="r" style="white-space:nowrap;">
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupBillItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="delBillRow(${i})" title="Delete">×</button>
    </td>
   </tr>`;
  };
  const dGrpColSpan=billSelectMode?7:6, dFullSpan=billSelectMode?9:8;
  const dnitBody=dnitGroups.map(mcGrp=>{
   let mcSum=0;
   const scHtml=mcGrp.subs.map(scGrp=>{
    const scSum=r2(scGrp.entries.reduce((s,{it})=>s+r2(dnitRowQty(it)*(+it.rate||0)),0));
    mcSum=r2(mcSum+scSum);
    return `<tr class="bill-sc-row"><td colspan="${dGrpColSpan}"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;color:var(--subtext);">subdirectory_arrow_right</span>Sub-Component: <input class="bill-comp-inp" value="${esc(scGrp.sc)}" data-scmc="${esc(mcGrp.mc)}" data-scold="${esc(scGrp.sc)}" onchange="renameBillSubComp(this.dataset.scmc,this.dataset.scold,this.value)" title="Click to rename Sub-Component"> <span class="pill pill-gray" style="font-size:10px;margin-left:4px;">${scGrp.entries.length}</span></td><td class="r mono" style="font-size:11.5px;">₹${f2(scSum)}</td><td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10.5px;" data-addmc="${esc(mcGrp.mc)}" data-addsc="${esc(scGrp.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)" title="Add HSR/NS item to this Sub-Component">+ Item</button></td></tr>`+scGrp.entries.map(renderDnitRow).join('');
   }).join('');
   return `<tr class="bill-mc-row"><td colspan="${dGrpColSpan}"><span class="material-icons" style="font-size:15px;vertical-align:-3px;margin-right:5px;color:var(--primary);">layers</span>Main Component: <input class="bill-comp-inp" value="${esc(mcGrp.mc)}" data-mcold="${esc(mcGrp.mc)}" onchange="renameBillComp(this.dataset.mcold,this.value)" title="Click to rename Main Component"></td><td class="r mono" style="font-size:12px;">₹${f2(mcSum)}</td><td class="r"><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" onclick="promptBillNewComponent()" title="Add new Main / Sub-Component">+ Group</button></td></tr>`+scHtml;
  }).join('');
  $('billListWrap').innerHTML=`<div style="overflow-x:auto;"><table class="std est-tbl">
   <thead><tr>
    ${billSelectMode?`<th class="c" style="width:36px;"><input type="checkbox" class="bill-all-ck" title="Select all rows"></th>`:''}
    <th style="width:52px;">S.No</th>
    <th style="width:92px;">Item No.</th>
    <th style="min-width:210px;">Description</th>
    <th style="width:62px;">Unit</th>
    <th class="r" style="width:136px;">DNIT Qty</th>
    <th class="r" style="width:126px;">Final Rate &amp; Type</th>
    <th class="r" style="width:105px;">Amount</th>
    <th style="width:54px;"></th>
   </tr></thead>
   <tbody>${dnitBody}
   ${!d.items.length?`<tr><td colspan="${dFullSpan}" style="padding:14px;">${renderEmptyState({icon:'assignment',title:'No Items in DNIT Abstract Yet',subtitle:'Pull items from your Detailed Estimate, import a DNIT / Detailed Estimate PDF from HEWP, or quick-type an HSR Item No. below.',ctaLabel:'Pull from Estimate',ctaOnclick:"$('btnBillImportEst').click()",secondaryLabel:'Import HEWP PDF',secondaryOnclick:"$('btnBillImportPdf').click()"})}</td></tr>`:(!visDnit.length?`<tr><td colspan="${dFullSpan}" class="c mu" style="padding:14px;">No DNIT items match the active search or filter.</td></tr>`:'')}
   <tr class="est-single-row">${billSelectMode?'<td></td>':''}<td class="mu c">+</td><td><input placeholder="Item No. / NS" data-billnewitem="dnit" title="Type HSR Item No. (e.g. 6.1.8) or NS and press Enter"></td><td colspan="6" class="mu" style="font-size:11.5px;">Type an HSR Item No. (e.g. 6.1.8) or "NS" and press Enter to add under <b>${esc(activeTarget.sc)}</b>...</td></tr>
   </tbody></table></div>`;
  $('billCalcRows').innerHTML=`<table class="std"><tbody>
   <tr class="tot"><td colspan="2">DNIT / AGREEMENT COST ABSTRACT</td></tr>
   <tr><td>HSR Items Total</td><td class="r mono">₹ ${f2(dc.hsr)}</td></tr>
   <tr><td>@ ${d.tenderPct||0}% Tender Premium / Rebate on HSR</td><td class="r mono">₹ ${f2(dc.tend)}</td></tr>
   <tr><td>NS Items Total</td><td class="r mono">₹ ${f2(dc.ns)}</td></tr>
   ${Math.abs(dc.exactTotal-dc.total)>0.001?`<tr><td class="mu">Exact Sub-Total (Before Rounding)</td><td class="r mono mu">₹ ${f2(dc.exactTotal)}</td></tr>`:''}
   <tr class="gt"><td>TOTAL SANCTIONED DNIT / AGREEMENT COST (${dc.count} items • HEWP Rounded)</td><td class="r mono">₹ ${f2(dc.total)}</td></tr>
  </tbody></table>`;
  syncBillBulkBar();
  if(pendingBillNewItemFocus){const ni=document.querySelector('[data-billnewitem]');if(ni){ni.focus();ni.scrollIntoView({block:'nearest'});}pendingBillNewItemFocus=false;}
  return;
 }

 if(isVar){
  const visVar=v.items.map((it,i)=>({it,i})).filter(({it})=>{
   const pv=+it.prevQty||0, pr=varRowPropQty(it), dq=r3(pr-pv);
   if(bq && !(String(it.code||'')+' '+String(it.desc||'')+' '+String(it.component||'')+' '+String(it.subWork||'')+' '+String(it.rateType||'')+' '+String(it.remarks||'')).toLowerCase().includes(bq)) return false;
   if(billFilter==='changed' && Math.abs(dq)<1e-6) return false;
   if(billFilter==='inc' && dq<=1e-6) return false;
   if(billFilter==='dec' && dq>=-1e-6) return false;
   if(billFilter==='new' && !(pv<=1e-9 && pr>0)) return false;
   return true;
  });
  const varGroups=groupBillEntries(visVar,fbComp);
  const renderVarRow=({it,i})=>{
   const pv=+it.prevQty||0, pr=varRowPropQty(it), rt=+it.rate||0;
   const pa=r3(pv*rt), ra=r3(pr*rt), dq=r3(pr-pv), da=r3(ra-pa);
   const mLen=(it.meas||[]).length;
   const canDirect=mLen===0||(mLen===1&&!it.meas[0].linkId&&(+it.meas[0].no||1)===1&&it.meas[0].l===''&&it.meas[0].b===''&&it.meas[0].h==='');
   const rowSt=dq>1e-6?'background:#f0fdf4;':(dq<-1e-6?'background:#fef2f2;':'');
   const diffCol=da>0.0005?'color:var(--success);':(da<-0.0005?'color:var(--danger);':'color:var(--subtext);');
   const tagBadge=(pv<=1e-9&&pr>1e-9)?'<span class="pill pill-green" style="font-size:9px;padding:0 5px;margin-right:4px;">NEW</span>':((pv>1e-9&&pr<=1e-9)?'<span class="pill pill-gray" style="font-size:9px;padding:0 5px;background:var(--danger-bg);color:var(--danger);margin-right:4px;">OMIT</span>':'');
   const propCell=canDirect
    ?`<input type="number" step="0.001" data-vari="${i}" data-varf="propQty" value="${pr||''}" placeholder="0.000" style="width:74px;text-align:right;font-weight:700;">`
    :`<b style="${diffCol}">${f3(pr)}</b>`;
   return `<tr class="est-single-row" data-bdragidx="${i}" style="${rowSt}">
    ${billSelectMode?`<td class="c"><input type="checkbox" class="bill-item-ck" data-bck="${i}"></td>`:''}
    <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder">drag_indicator</span><span class="sr-badge">#${i+1}</span></td>
    <td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}">${esc(it.isNs?(it.code||'NS'):it.code)}</span></td>
    <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${tagBadge}${esc(it.desc)}</span></td>
    <td><b>${esc(it.unit||'Unit')}</b></td>
    <td class="r mono"><div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:2px;"><span>₹${f2(rt)}</span><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 3px;border:none;" onclick="editBillRate(${i})" title="Edit Rate"><span class="material-icons" style="font-size:13px;">edit</span></button></div><div>${billRateTypeSelectHtml(it,i)}</div></td>
    <td class="r"><input type="number" step="0.001" data-vari="${i}" data-varf="prevQty" value="${pv}" style="width:74px;text-align:right;"></td>
    <td class="r mono">₹${f2(pa)}</td>
    <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;">${propCell}<button type="button" class="btn-icon ${mLen?'meas-on':''}" style="width:24px;height:24px;" onclick="openMeasModal('var',0,0,${i})" title="Site Variation Measurements"><span class="material-icons" style="font-size:14px;">straighten</span><span class="cnt-dot">${mLen}</span></button></div></td>
    <td class="r mono" style="font-weight:700;color:var(--primary);">₹${f2(ra)}</td>
    <td class="r mono" style="font-weight:700;${diffCol}">${da>=0?'+':''}₹${f2(da)}<div class="mu" style="font-size:9.5px;font-weight:600;">${dq>=0?'+':''}${f3(dq)} ${esc(it.unit||'')}</div></td>
    <td><input data-vari="${i}" data-varf="remarks" value="${esc(it.remarks||'')}" placeholder="Site reason..." style="padding:3px 6px;font-size:11.5px;"></td>
    <td class="r" style="white-space:nowrap;">
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupBillItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="delBillRow(${i})" title="Delete">×</button>
    </td>
   </tr>`;
  };
  const vGrpSpan=billSelectMode?7:6, vFullSpan=billSelectMode?13:12;
  const varBody=varGroups.map(mcGrp=>{
   let mcPrev=0, mcProp=0;
   const scHtml=mcGrp.subs.map(scGrp=>{
    let scPrev=0, scProp=0;
    scGrp.entries.forEach(({it})=>{
     const rt=+it.rate||0;
     scPrev=r3(scPrev+r3((+it.prevQty||0)*rt));
     scProp=r3(scProp+r3(varRowPropQty(it)*rt));
    });
    const scDiff=r3(scProp-scPrev);
    mcPrev=r3(mcPrev+scPrev); mcProp=r3(mcProp+scProp);
    return `<tr class="bill-sc-row"><td colspan="${vGrpSpan}"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;color:var(--subtext);">subdirectory_arrow_right</span>Sub-Component: <input class="bill-comp-inp" value="${esc(scGrp.sc)}" data-scmc="${esc(mcGrp.mc)}" data-scold="${esc(scGrp.sc)}" onchange="renameBillSubComp(this.dataset.scmc,this.dataset.scold,this.value)" title="Click to rename Sub-Component"> <span class="pill pill-gray" style="font-size:10px;margin-left:4px;">${scGrp.entries.length}</span></td><td class="r mono" style="font-size:11px;">₹${f2(scPrev)}</td><td></td><td class="r mono" style="font-size:11px;">₹${f2(scProp)}</td><td class="r mono" style="font-size:11px;color:${scDiff>=0?'var(--success)':'var(--danger)'};">${scDiff>=0?'+':''}₹${f2(scDiff)}</td><td></td><td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10.5px;" data-addmc="${esc(mcGrp.mc)}" data-addsc="${esc(scGrp.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)" title="Add extra item to this Sub-Component">+ Item</button></td></tr>`+scGrp.entries.map(renderVarRow).join('');
   }).join('');
   const mcDiff=r3(mcProp-mcPrev);
   return `<tr class="bill-mc-row"><td colspan="${vGrpSpan}"><span class="material-icons" style="font-size:15px;vertical-align:-3px;margin-right:5px;color:var(--primary);">layers</span>Main Component: <input class="bill-comp-inp" value="${esc(mcGrp.mc)}" data-mcold="${esc(mcGrp.mc)}" onchange="renameBillComp(this.dataset.mcold,this.value)" title="Click to rename Main Component"></td><td class="r mono" style="font-size:11.5px;">₹${f2(mcPrev)}</td><td></td><td class="r mono" style="font-size:11.5px;">₹${f2(mcProp)}</td><td class="r mono" style="font-size:11.5px;color:${mcDiff>=0?'var(--success)':'var(--danger)'};">${mcDiff>=0?'+':''}₹${f2(mcDiff)}</td><td></td><td class="r"><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" onclick="promptBillNewComponent()" title="Add new Main / Sub-Component">+ Group</button></td></tr>`+scHtml;
  }).join('');
  $('billListWrap').innerHTML=`<div style="overflow-x:auto;"><table class="std est-tbl">
   <thead><tr>
    ${billSelectMode?`<th class="c" style="width:36px;"><input type="checkbox" class="bill-all-ck" title="Select all rows"></th>`:''}
    <th style="width:48px;">Sr.</th>
    <th style="width:86px;">Item No.</th>
    <th style="min-width:190px;">Description</th>
    <th style="width:56px;">Unit</th>
    <th class="r" style="width:120px;">Rate &amp; Type</th>
    <th class="r" style="width:86px;">Prev Qty</th>
    <th class="r" style="width:94px;">Prev Amt</th>
    <th class="r" style="width:126px;">Proposed Qty</th>
    <th class="r" style="width:96px;">Prop. Amt</th>
    <th class="r" style="width:100px;">Diff (Rs.)</th>
    <th style="width:120px;">Remarks</th>
    <th style="width:54px;"></th>
   </tr></thead>
   <tbody>${varBody}
   ${!v.items.length?`<tr><td colspan="${vFullSpan}" style="padding:14px;">${renderEmptyState({icon:'compare_arrows',title:'No Items in This Variation Yet',subtitle:'Import an Approved Variation PDF from HEWP, pull from DNIT Abstract / Estimate, or quick-add extra HSR/NS items below.',ctaLabel:'Import HEWP PDF',ctaOnclick:"$('btnBillImportPdf').click()",secondaryLabel:'Pull from Estimate',secondaryOnclick:"$('btnBillImportEst').click()"})}</td></tr>`:(!visVar.length?`<tr><td colspan="${vFullSpan}" class="c mu" style="padding:14px;">No variation items match the active search or filter.</td></tr>`:'')}
   <tr class="est-single-row">${billSelectMode?'<td></td>':''}<td class="mu c">+</td><td><input placeholder="Extra HSR / NS" data-billnewitem="variation" title="Type extra HSR Item No. (e.g. 6.1.8) or NS and press Enter (Prev Qty = 0)"></td><td colspan="10" class="mu" style="font-size:11.5px;">Type an extra HSR Item No. or "NS" and press Enter under <b>${esc(activeTarget.sc)}</b> (Prev Qty = 0)...</td></tr>
   </tbody></table></div>`;
  $('billCalcRows').innerHTML=`<div class="bar" style="gap:8px;margin-bottom:10px;flex-wrap:wrap;">
   <span class="pill pill-green">+${vc.incCount} Increased</span>
   <span class="pill pill-amber" style="background:var(--danger-bg);color:var(--danger);">−${vc.decCount} Decreased</span>
   <span class="pill pill-gray" style="${vc.omitCount?'color:var(--danger);':''}">${vc.omitCount} Omitted (0)</span>
   <span class="pill pill-blue">${vc.newCount} Extra / New</span>
   <span class="pill pill-gray">${vc.unchangedCount} Unchanged</span>
   ${v.appliedToDnit?'<span class="pill pill-green"><span class="material-icons" style="font-size:13px;">check_circle</span> Applied to DNIT</span>':''}
  </div>
  <table class="std">
   <thead><tr><th>Category</th><th class="r">As Per Previous Approval</th><th class="r">Proposed Variation (Site)</th><th class="r">Difference (₹)</th></tr></thead>
   <tbody>
    <tr><td>HSR Items Total</td><td class="r mono">₹ ${f2(vc.prevHsr)}</td><td class="r mono">₹ ${f2(vc.propHsr)}</td><td class="r mono" style="${vc.propHsr-vc.prevHsr>=0?'color:var(--success);':'color:var(--danger);'}font-weight:700;">${vc.propHsr-vc.prevHsr>=0?'+':''}₹ ${f2(vc.propHsr-vc.prevHsr)}</td></tr>
    <tr><td>@ ${v.tenderPct||0}% Tender Premium / Rebate on HSR</td><td class="r mono">₹ ${f2(vc.prevTend)}</td><td class="r mono">₹ ${f2(vc.propTend)}</td><td class="r mono">${vc.propTend-vc.prevTend>=0?'+':''}₹ ${f2(vc.propTend-vc.prevTend)}</td></tr>
    <tr><td>NS Items Total</td><td class="r mono">₹ ${f2(vc.prevNs)}</td><td class="r mono">₹ ${f2(vc.propNs)}</td><td class="r mono" style="${vc.propNs-vc.prevNs>=0?'color:var(--success);':'color:var(--danger);'}font-weight:700;">${vc.propNs-vc.prevNs>=0?'+':''}₹ ${f2(vc.propNs-vc.prevNs)}</td></tr>
    <tr class="gt"><td>GRAND TOTAL (${vc.count} items • ${vc.diffPct>=0?'+':''}${vc.diffPct.toFixed(2)}%)</td><td class="r mono">₹ ${f2(vc.prevTotal)}</td><td class="r mono">₹ ${f2(vc.propTotal)}</td><td class="r mono" style="color:${vc.diffAmt>=0?'var(--success)':'var(--danger)'};">${vc.diffAmt>=0?'+':''}₹ ${f2(vc.diffAmt)}</td></tr>
   </tbody>
  </table>`;
  syncBillBulkBar();
  if(pendingBillNewItemFocus){const ni=document.querySelector('[data-billnewitem]');if(ni){ni.focus();ni.scrollIntoView({block:'nearest'});}pendingBillNewItemFocus=false;}
  return;
 }

 const visItems=b.items.map((it,i)=>({it,i})).filter(({it})=>{
  const pq=itemQty(it,null), vari=(+it.dnitQty||0)-(+it.prevQty||0)-pq;
  if(bq && !(String(it.code||'')+' '+String(it.desc||'')+' '+String(it.component||'')+' '+String(it.subWork||'')+' '+String(it.rateType||'')).toLowerCase().includes(bq)) return false;
  if(billFilter==='pos' && pq<=0) return false;
  if(billFilter==='zero' && Math.abs(pq)>1e-9) return false;
  if(billFilter==='over' && vari>=0) return false;
  return true;
 });
 const billGroups=groupBillEntries(visItems,fbComp);
 const renderBillRow=({it,i})=>{
  const {q:pq,pctPay,netAmt:amt}=billRowAmounts(it);
  const vari=(+it.dnitQty||0)-(+it.prevQty||0)-pq;
  const mLen=(it.meas||[]).length;
  const canDirect=mLen===0||(mLen===1&&!it.meas[0].linkId&&(+it.meas[0].no||1)===1&&it.meas[0].l===''&&it.meas[0].b===''&&it.meas[0].h==='');
  const rowSt=(pq<0||vari<0)?'background:#fef2f2;color:#b91c1c;':(Math.abs(pq)<1e-9?'opacity:0.72;':'');
  const qtyCell=canDirect
   ?`<input type="number" step="0.001" value="${pq||''}" placeholder="0.000" data-bdirect="${i}" style="width:70px;text-align:right;padding:2px 4px;font-weight:700;">`
   :`<b style="${pq<0?'color:#b91c1c;':''}">${f3(pq)}</b>`;
  const lockPill=it.rateLocked?`<span class="pill pill-green" style="font-size:9px;padding:0 4px;" title="${esc(it.rateSource||'Finalised Rate from PDF')}"><span class="material-icons" style="font-size:10px;">lock</span> Finalised</span>`:'';
  return `<tr class="est-single-row" data-bdragidx="${i}" style="${rowSt}">
   ${billSelectMode?`<td class="c"><input type="checkbox" class="bill-item-ck" data-bck="${i}"></td>`:''}
   <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder">drag_indicator</span><span class="sr-badge">#${i+1}</span></td>
   <td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}">${esc(it.isNs?'NS':it.code)}</span></td>
   <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${esc(it.desc)}</span></td>
   <td><b>${esc(it.unit)}</b></td>
   <td class="r mono">${f3(it.dnitQty)}</td>
   <td class="r"><input type="number" step="0.001" data-bi="${i}" data-bf="prevQty" value="${it.prevQty}" style="width:74px;text-align:right;"></td>
   <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;">${qtyCell}<button type="button" class="btn-icon ${mLen?'meas-on':''}" style="width:24px;height:24px;" onclick="openMeasModal('bill',0,0,${i})" title="Present Qty Measurements"><span class="material-icons" style="font-size:14px;">straighten</span><span class="cnt-dot">${mLen}</span></button></div></td>
   <td class="r mono"><div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:2px;"><span>₹${f2(it.rate)}</span><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 3px;border:none;" onclick="editBillRate(${i})" title="Edit Finalised Rate"><span class="material-icons" style="font-size:13px;">edit</span></button></div><div style="display:flex;align-items:center;justify-content:flex-end;gap:3px;flex-wrap:wrap;">${billRateTypeSelectHtml(it,i)}${lockPill}</div></td>
   <td class="r"><input type="number" step="0.01" min="0" max="100" data-bi="${i}" data-bf="pctPayable" value="${pctPay}" style="width:54px;text-align:right;" title="% Payable"></td>
   <td class="r mono" style="color:${pq<0?'#b91c1c':'var(--primary)'};font-weight:700;">₹${f2(amt)}</td>
   <td class="r"><span class="pill ${vari>=0?'pill-green':'pill-amber'}" style="${vari<0?'background:var(--danger-bg);color:var(--danger);':''}">${f3(vari)}</span></td>
   <td class="r" style="white-space:nowrap;">
    <button type="button" class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupBillItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
    <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="delBillRow(${i})" title="Delete">×</button>
   </td>
  </tr>`;
 };
 const bGrpSpan=billSelectMode?10:9, bFullSpan=billSelectMode?13:12;
 const billBody=billGroups.map(mcGrp=>{
  let mcSum=0;
  const scHtml=mcGrp.subs.map(scGrp=>{
   const scSum=scGrp.entries.reduce((s,{it})=>s+billRowAmounts(it).netAmt,0);
   mcSum+=scSum;
   return `<tr class="bill-sc-row"><td colspan="${bGrpSpan}"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;color:var(--subtext);">subdirectory_arrow_right</span>Sub-Component: <input class="bill-comp-inp" value="${esc(scGrp.sc)}" data-scmc="${esc(mcGrp.mc)}" data-scold="${esc(scGrp.sc)}" onchange="renameBillSubComp(this.dataset.scmc,this.dataset.scold,this.value)" title="Click to rename Sub-Component"> <span class="pill pill-gray" style="font-size:10px;margin-left:4px;">${scGrp.entries.length}</span></td><td class="r mono" style="font-size:11.5px;">₹${f2(scSum)}</td><td></td><td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10.5px;" data-addmc="${esc(mcGrp.mc)}" data-addsc="${esc(scGrp.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)" title="Add item to this Sub-Component">+ Item</button></td></tr>`+scGrp.entries.map(renderBillRow).join('');
  }).join('');
  return `<tr class="bill-mc-row"><td colspan="${bGrpSpan}"><span class="material-icons" style="font-size:15px;vertical-align:-3px;margin-right:5px;color:var(--primary);">layers</span>Main Component: <input class="bill-comp-inp" value="${esc(mcGrp.mc)}" data-mcold="${esc(mcGrp.mc)}" onchange="renameBillComp(this.dataset.mcold,this.value)" title="Click to rename Main Component"></td><td class="r mono" style="font-size:12px;">₹${f2(mcSum)}</td><td></td><td class="r"><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" onclick="promptBillNewComponent()" title="Add new Main / Sub-Component">+ Group</button></td></tr>`+scHtml;
 }).join('');

 $('billListWrap').innerHTML=`<div style="overflow-x:auto;"><table class="std est-tbl">
  <thead><tr>
   ${billSelectMode?`<th class="c" style="width:36px;"><input type="checkbox" class="bill-all-ck" title="Select all rows"></th>`:''}
   <th style="width:50px;">Sr.</th>
   <th style="width:84px;">Item No.</th>
   <th style="min-width:190px;">Description</th>
   <th style="width:54px;">Unit</th>
   <th class="r" style="width:82px;">DNIT Qty</th>
   <th class="r" style="width:84px;">Prev Qty</th>
   <th class="r" style="width:124px;">Present Qty</th>
   <th class="r" style="width:118px;">Rate &amp; Type</th>
   <th class="r" style="width:62px;">% Pay</th>
   <th class="r" style="width:98px;">Amount</th>
   <th class="r" style="width:82px;">Var.</th>
   <th style="width:54px;"></th>
  </tr></thead>
  <tbody>${billBody}
  ${!b.items.length?`<tr><td colspan="${bFullSpan}" style="padding:14px;">${d.items.length?renderEmptyState({icon:'sync_alt',title:'No Items in This Bill Tab Yet',subtitle:`Your DNIT Abstract has ${d.items.length} sanctioned item(s) ready to load with finalised rates.`,ctaLabel:'Load from DNIT Abstract',ctaOnclick:'syncDnitToActiveBill()',secondaryLabel:'Import HEWP PDF',secondaryOnclick:"$('btnBillImportPdf').click()"}):renderEmptyState({icon:'receipt_long',title:'No Running / Final Bill Items Yet',subtitle:'Start with DNIT Abstract, pull items from your Detailed Estimate, import a HEWP PDF, or type an HSR code below.',ctaLabel:'Open DNIT Abstract',ctaOnclick:"curProj().activeBillTab='dnit';renderBill();",secondaryLabel:'Import HEWP PDF',secondaryOnclick:"$('btnBillImportPdf').click()"})}</td></tr>`:(!visItems.length?`<tr><td colspan="${bFullSpan}" class="c mu" style="padding:14px;">No bill items match this filter.</td></tr>`:'')}
  <tr class="est-single-row">${billSelectMode?'<td></td>':''}<td class="mu c">+</td><td><input placeholder="Item No. / NS" data-billnewitem="bill" title="Type HSR Item No. (e.g. 6.1.8) or NS and press Enter"></td><td colspan="10" class="mu" style="font-size:11.5px;">Type an HSR Item No. (e.g. 6.1.8) or "NS" and press Enter under <b>${esc(activeTarget.sc)}</b>...</td></tr>
  </tbody></table></div>`;

 const inp=(k,v)=>`<input type="number" step="0.01" data-billf="${k}" value="${v}" style="width:110px; text-align:right; padding:4px 8px;">`;
 $('billCalcRows').innerHTML=`<table class="std"><tbody>
  <tr class="tot"><td colspan="2">DETAILS</td></tr>
  <tr><td>HSR Amount</td><td class="r mono">₹ ${f2(c.hsr)}</td></tr>
  <tr><td>@ ${b.tenderPct}% on HSR</td><td class="r mono">₹ ${f2(c.tend)}</td></tr>
  <tr><td>NS Amount</td><td class="r mono">₹ ${f2(c.ns)}</td></tr>
  <tr class="tot"><td>Total Amount</td><td class="r mono">₹ ${f2(c.totAmt)}</td></tr>
  <tr><td>Escalation Amount (₹)</td><td class="r">${inp('escAmt',b.escAmt)}</td></tr>
  <tr><td>Previous Secure Advance (₹)</td><td class="r">${inp('prevSecAdv',b.prevSecAdv)}</td></tr>
  <tr><td>New Secure Advance (₹)</td><td class="r">${inp('newSecAdv',b.newSecAdv)}</td></tr>
  <tr class="tot"><td>Total Gross Amount</td><td class="r mono">₹ ${f2(c.gross)}</td></tr>
  <tr class="tot"><td colspan="2">DEDUCTIONS</td></tr>
  <tr><td>Deduct Security (%) ${inp('sdPct',b.sdPct)}${b.prevSd?` <span class="mu" style="font-size:10.5px;">(Prev Tax: ₹${f2(b.prevSd)})</span>`:''}</td><td class="r mono">- ₹ ${f2(c.sd)}</td></tr>
  <tr><td>Deduct Income Tax (%) ${inp('itPct',b.itPct)}${b.prevIt?` <span class="mu" style="font-size:10.5px;">(Prev Tax: ₹${f2(b.prevIt)})</span>`:''}</td><td class="r mono">- ₹ ${f2(c.it)}</td></tr>
  <tr><td>Deduct Labour Cess (%) ${inp('lcPct',b.lcPct)}${b.prevLc?` <span class="mu" style="font-size:10.5px;">(Prev Tax: ₹${f2(b.prevLc)})</span>`:''}</td><td class="r mono">- ₹ ${f2(c.lc)}</td></tr>
  <tr><td>Deduct TDS on GST (%) ${inp('tdsGstPct',b.tdsGstPct)}${b.prevTds?` <span class="mu" style="font-size:10.5px;">(Prev Tax: ₹${f2(b.prevTds)})</span>`:''}</td><td class="r mono">- ₹ ${f2(c.tds)}</td></tr>
  <tr><td>Deduct Co-Op Society Tax (%) ${inp('coopPct',b.coopPct)}${b.prevCoop?` <span class="mu" style="font-size:10.5px;">(Prev Tax: ₹${f2(b.prevCoop)})</span>`:''}</td><td class="r mono">- ₹ ${f2(c.coop)}</td></tr>
  <tr class="tot"><td>Total Tax Deductions</td><td class="r mono" style="color:var(--danger);">- ₹ ${f2(c.taxDed)}</td></tr>
  <tr><td>Already Paid Amount (₹)</td><td class="r">${inp('alreadyPaid',b.alreadyPaid)}</td></tr>
  <tr><td>Secure Advance Recover in this Bill (₹)</td><td class="r">${inp('secAdvRec',b.secAdvRec)}</td></tr>
  <tr><td>Recovery Amount (₹)</td><td class="r">${inp('recAmt',b.recAmt)}</td></tr>
  <tr><td>Liquidated Damages (LD) Amount (₹)</td><td class="r">${inp('ldAmt',b.ldAmt)}</td></tr>
  <tr class="gt"><td>Net Payable Amount (${b.billType==='final'?'FINAL SETTLEMENT':'R.A. BILL'})</td><td class="r mono">₹ ${f2(c.net)}</td></tr>
 </tbody></table><div class="mu" style="font-size:11px;margin-top:6px;">HEWP Rounding Applied: Item amounts &amp; Tender % floored to ₹1; Statutory taxes rounded up (ceil) to ₹1.</div>`;
 syncBillBulkBar();
 if(pendingBillNewItemFocus){const ni=document.querySelector('[data-billnewitem]');if(ni){ni.focus();ni.scrollIntoView({block:'nearest'});}pendingBillNewItemFocus=false;}
}
$('billTabsBar').onclick=e=>{
 const p=curProj(); if(!p)return;
 const clrDnit=e.target.closest('[data-cleardnit]');
 if(clrDnit){
  e.stopPropagation();
  if(!confirm(`Clear all ${p.dnit?.items?.length||0} item(s) from DNIT Abstract?`)) return;
  p.dnit.items=[];
  saveProjectsLocal(); renderAll(); toast('Cleared DNIT Abstract');
  return;
 }
 const delVar=e.target.closest('[data-delvar]');
 if(delVar){
  e.stopPropagation();
  const vi=+delVar.dataset.delvar, vr=p.variations?.[vi];
  if(!vr||!confirm(`Delete "${vr.title||`Variation ${vi+1}`}"?`)) return;
  p.variations.splice(vi,1);
  if(p.activeBillTab==='variation'){
   if(p.variations.length){p.activeVarIdx=Math.min(vi,p.variations.length-1);}
   else{p.activeBillTab='dnit'; p.activeVarIdx=0;}
  } else if(p.activeVarIdx>=p.variations.length){p.activeVarIdx=Math.max(0,p.variations.length-1);}
  saveProjectsLocal(); renderAll(); toast('Variation deleted');
  return;
 }
 const delBill=e.target.closest('[data-delbill]');
 if(delBill){
  e.stopPropagation();
  const bi=+delBill.dataset.delbill, bl=p.bills?.[bi]; if(!bl)return;
  const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
  if(p.bills.length>1){
   if(!confirm(`Delete "${lbl}"?`)) return;
   p.bills.splice(bi,1);
   if(p.activeBillIdx>=p.bills.length) p.activeBillIdx=p.bills.length-1;
   else if(bi<p.activeBillIdx) p.activeBillIdx=Math.max(0,p.activeBillIdx-1);
   p.bill=p.bills[p.activeBillIdx];
   saveProjectsLocal(); renderAll(); toast(`Deleted ${lbl}`);
  } else {
   if(!confirm(`Clear all ${bl.items?.length||0} item(s) from "${lbl}"?`)) return;
   bl.items=[];
   saveProjectsLocal(); renderAll(); toast(`Cleared ${lbl}`);
  }
  return;
 }
 const dbtn=e.target.closest('[data-btab="dnit"]');
 if(dbtn){p.activeBillTab='dnit';billFilter='all';renderBill();return;}
 const vbtn=e.target.closest('[data-vidx]');
 if(vbtn){p.activeBillTab='variation';p.activeVarIdx=+vbtn.dataset.vidx;billFilter='all';renderBill();return;}
 const btn=e.target.closest('[data-bidx]');
 if(!btn)return;
 p.activeBillTab='bill'; p.activeBillIdx=+btn.dataset.bidx; p.bill=p.bills[p.activeBillIdx]; billFilter='all';
 renderBill();
};
$('btnDnitSyncToBill')?.addEventListener('click',()=>syncDnitToActiveBill(false));
$('btnVarApplyDnit')?.addEventListener('click',()=>applyVariationToDnit());
function addProjectVariation(){
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const nextNo=p.variations.length+1;
 const nv=defVariationState(nextNo);
 const prevVar=p.variations.length?p.variations[p.variations.length-1]:null;
 if(prevVar&&(prevVar.items||[]).length){
  nv.tenderPct=+prevVar.tenderPct||0;
  nv.items=prevVar.items.map(it=>{
   const q=varRowPropQty(it);
   return {id:'vi_'+Date.now()+'_'+Math.random(),code:it.code||'NS',isNs:!!it.isNs,desc:it.desc||'',unit:it.unit||'Unit',rate:+it.rate||0,rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),rateLocked:!!it.rateLocked,rateSource:it.rateSource||prevVar.title,prevQty:q,propQty:q,component:it.component||'',subWork:it.subWork||'',remarks:'',meas:[]};
  });
 } else if((p.dnit?.items||[]).length){
  nv.tenderPct=+p.dnit.tenderPct||0;
  nv.items=p.dnit.items.map(dIt=>{
   const q=dnitRowQty(dIt);
   return {id:'vi_'+Date.now()+'_'+Math.random(),code:dIt.code||'NS',isNs:!!dIt.isNs,desc:dIt.desc||'',unit:dIt.unit||'Unit',rate:+dIt.rate||0,rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),rateLocked:!!dIt.rateLocked,rateSource:dIt.rateSource||'DNIT Abstract',prevQty:q,propQty:q,component:dIt.component||'',subWork:dIt.subWork||'',remarks:'',meas:[]};
  });
 } else {
  const fromEst=[];
  p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{
   const q=itemQty(it,null);
   fromEst.push({id:'vi_'+Date.now()+'_'+Math.random(),code:it.code||'NS',isNs:!!it.isNs,desc:it.desc||'',unit:it.unit||'Unit',rate:calcFinalRate(it),rateType:getItemRateType(it),rateLocked:!!it.rateLocked,rateSource:it.rateSource||'Detailed Estimate',prevQty:q,propQty:q,component:mc.name||'',subWork:sc.name||'',remarks:'',meas:[]});
  })));
  nv.items=fromEst;
 }
 p.variations.push(nv); p.activeVarIdx=p.variations.length-1; p.activeBillTab='variation';
 saveProjectsLocal(); renderAll(); toast(`Created ${nv.title}!`);
}
$('btnAddVariation')?.addEventListener('click',addProjectVariation);
$('btnBillBbs')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const b=ensureBills(p);
 const key='bill_'+(b.id||('b_'+(p.activeBillIdx+1)));
 if(typeof openBbsForScope==='function') openBbsForScope(key);
});
$('btnBillReports')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const b=ensureBills(p);
 const tab=p.activeBillTab;
 const sk=tab==='dnit'?'dnit':(tab==='variation'?`var_${p.activeVarIdx||0}`:`bill_${b.id||('b_'+(p.activeBillIdx+1))}`);
 openReportsView('overview',sk);
});
$('btnBillExportHewp')?.addEventListener('click',async()=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const {mc,sc}=getBillDefaultTarget(p,p.activeBillTab==='variation'?p.variations?.[p.activeVarIdx||0]?.items:(p.activeBillTab==='dnit'?p.dnit?.items:p.bill?.items));
 if(p.activeBillTab==='variation'){
  const v=p.variations[p.activeVarIdx||0]; if(!v)return;
  const grpMap=new Map(); let itemCount=0;
  v.items.forEach(it=>{
   const itMc=it.component||mc, itSc=it.subWork||itMc;
   const gk=itMc+'||'+itSc;
   if(!grpMap.has(gk)) grpMap.set(gk,{main_comp:itMc,sub_comp:itSc,variation_no:v.varNo,variation_title:v.title,tender_pct:+v.tenderPct||0,items:[]});
   const pv=+it.prevQty||0, pr=varRowPropQty(it), rt=+it.rate||0, dq=r3(pr-pv), pa=r3(pv*rt), ra=r3(pr*rt), da=r3(ra-pa);
   const action=(pv<=1e-9&&pr>1e-9)?'NEW':((pv>1e-9&&pr<=1e-9)?'OMIT':(dq>1e-6?'INCREASE':(dq<-1e-6?'DECREASE':'UNCHANGED')));
   const child_rows=buildHewpChildRows(it.meas,it.unitSys||'metric',null);
   grpMap.get(gk).items.push({type:it.isNs?'NS':'HSR',hsr_no:it.isNs?'NS':(it.code||'NS'),desc:it.desc||'',rate_type:it.isNs?'NS Rate':(it.rateType||'Through Rate'),unit:it.unit||'Unit',rate:rt,prev_qty:r3(pv),proposed_qty:r3(pr),diff_qty:dq,prev_amount:pa,proposed_amount:ra,diff_amount:da,action,remarks:it.remarks||'',child_rows});
   itemCount++;
  });
  const payload=Array.from(grpMap.values());
  await stageHewpExportPackage({docType:'Variation',workName:`${p.meta?.work||'Untitled Work'} — ${v.title||'Variation'}`,payload,itemCount,btn:$('btnBillExportHewp'),emptyMsg:'Add items to this Variation before exporting for HEWP'});
  return;
 }
 const b=p.bill, grpMap=new Map(); let itemCount=0;
 b.items.forEach(it=>{
  const pq=itemQty(it,null), hasMeas=(it.meas||[]).length>0;
  if(!hasMeas && Math.abs(pq)<1e-9) return;
  const mc=it.component||'', sc=it.subWork||'';
  const gk=mc+'||'+sc;
  if(!grpMap.has(gk)) grpMap.set(gk,{main_comp:mc,sub_comp:sc,items:[]});
  const child_rows=hasMeas
   ? buildHewpChildRows(it.meas,it.unitSys||'metric',null)
   : [{desc:b.title||'Bill Qty',no:pq<0?-1:1,l:r3(Math.abs(pq)),b:1,d:1,qty:r3(Math.abs(pq)),is_negative:pq<0}];
  grpMap.get(gk).items.push({type:it.isNs?'NS':'HSR',hsr_no:it.isNs?'NS':(it.code||'NS'),desc:it.desc||'',rate_type:it.isNs?'NS Rate':(it.rateType||'Through Rate'),total_qty:r3(pq),child_rows});
  itemCount++;
 });
 const payload=Array.from(grpMap.values());
 const docType=(b.billType==='final')?'Final Bill':'Running Bill';
 await stageHewpExportPackage({docType,workName:`${p.meta?.work||'Untitled Work'} — ${b.title||docType}`,payload,itemCount,btn:$('btnBillExportHewp'),emptyMsg:'Enter Present Qty or Measurements on at least one bill item before exporting for HEWP'});
});
function addProjectBill(isFinal){
 const p=curProj(); if(!p)return;
 const prev=ensureBills(p), raCount=p.bills.filter(x=>x.billType!=='final').length;
 const ord=n=>n===1?'1st':(n===2?'2nd':(n===3?'3rd':n+'th'));
 const nb=defBillState(false);
 nb.billType=isFinal?'final':'running';
 nb.title=isFinal?'Final Bill':`${ord(raCount+1)} R.A. Bill`;
 const isCumPrev=prev.billMode==='cumulative';
 if((prev.items||[]).length){
  nb.tenderPct=prev.tenderPct||0;
  nb.sdPct=prev.sdPct??5; nb.itPct=prev.itPct??2; nb.lcPct=prev.lcPct??1; nb.tdsGstPct=prev.tdsGstPct??2; nb.coopPct=prev.coopPct??1;
  nb.items=prev.items.map(it=>({id:'bi_'+Date.now()+'_'+Math.random(),code:it.code,isNs:it.isNs,desc:it.desc,unit:it.unit,dnitQty:+it.dnitQty||0,prevQty:isCumPrev?itemQty(it,null):((+it.prevQty||0)+itemQty(it,null)),rate:+it.rate||0,rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),rateLocked:!!it.rateLocked,rateSource:it.rateSource||'',pctPayable:it.pctPayable??100,component:it.component||'',subWork:it.subWork||'',meas:[]}));
 } else if((p.dnit?.items||[]).length){
  nb.tenderPct=+p.dnit.tenderPct||0;
  nb.items=p.dnit.items.map(dIt=>({id:'bi_'+Date.now()+'_'+Math.random(),code:dIt.code,isNs:!!dIt.isNs,desc:dIt.desc,unit:dIt.unit,dnitQty:dnitRowQty(dIt),prevQty:0,rate:+dIt.rate||0,rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),rateLocked:!!dIt.rateLocked,rateSource:dIt.rateSource||'DNIT Abstract',pctPayable:100,component:dIt.component||'',subWork:dIt.subWork||'',meas:[]}));
 }
 nb.alreadyPaid=0; nb.billMode='incremental';
 p.bills.push(nb); p.activeBillIdx=p.bills.length-1; p.bill=nb; p.activeBillTab='bill';
 saveProjectsLocal(); renderAll(); toast(`Created ${nb.title}!`);
}
$('btnAddRaBill').onclick=()=>addProjectBill(false);
$('btnAddFinalBill').onclick=()=>addProjectBill(true);
$('billTypeToggle').onclick=e=>{const btn=e.target.closest('[data-btype]');if(!btn)return;const b=curProj().bill;b.billType=btn.dataset.btype;if(b.billType==='final'&&/r\.a\./i.test(b.title))b.title='Final Bill';renderBill();};
$('btnBillImportEst').onclick=()=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const fromEst=[];
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>fromEst.push({code:it.code,isNs:it.isNs,desc:it.desc,unit:it.unit,dnitQty:itemQty(it,null),rate:calcFinalRate(it),rateType:getItemRateType(it),rateLocked:!!it.rateLocked,rateSource:it.rateSource||'Detailed Estimate',component:mc.name||'',subWork:sc.name||''}))));
 if(!fromEst.length){toast('No items in Detailed Estimate yet');return;}
 if(p.activeBillTab==='dnit'){
  p.dnit.items=fromEst.map(x=>({id:'di_'+Date.now()+'_'+Math.random(),...x,meas:[]}));
  saveProjectsLocal(); renderBill(); toast(`Loaded ${fromEst.length} items from Detailed Estimate into DNIT Abstract`);
 } else if(p.activeBillTab==='variation'){
  const v=p.variations[p.activeVarIdx||0]; if(!v)return;
  v.items=fromEst.map(x=>({id:'vi_'+Date.now()+'_'+Math.random(),code:x.code,isNs:x.isNs,desc:x.desc,unit:x.unit,rate:x.rate,rateType:x.rateType,rateLocked:x.rateLocked,rateSource:x.rateSource,prevQty:x.dnitQty,propQty:x.dnitQty,component:x.component,subWork:x.subWork,remarks:'',meas:[]}));
  saveProjectsLocal(); renderBill(); toast(`Loaded ${fromEst.length} items from Detailed Estimate into ${v.title}`);
 } else {
  p.bill.items=fromEst.map(x=>({id:'bi_'+Date.now()+'_'+Math.random(),...x,prevQty:0,pctPayable:100,meas:[]}));
  if(!p.dnit.items.length) p.dnit.items=fromEst.map(x=>({id:'di_'+Date.now()+'_'+Math.random(),...x,meas:[]}));
  saveProjectsLocal(); renderBill(); toast(`Pulled ${fromEst.length} items from Detailed Estimate`);
 }
};
$('btnBillAddHsr').onclick=()=>openHsrPicker(-1,-1);
$('billSearchInput').oninput=renderBill;
$('btnBillSearchToggle')?.addEventListener('click',()=>{
 const inp=$('billSearchInput'); if(!inp)return;
 const open=inp.style.width==='210px';
 if(open&&!inp.value){inp.style.width='0';inp.style.opacity='0';inp.style.padding='0';}
 else{inp.style.width='210px';inp.style.opacity='1';inp.style.padding='3px 6px';inp.focus();}
});
$('billSearchInput')?.addEventListener('blur',()=>{
 const inp=$('billSearchInput');
 if(inp&&!inp.value){inp.style.width='0';inp.style.opacity='0';inp.style.padding='0';}
});
$('btnBillFilterToggle')?.addEventListener('click',()=>{
 const w=$('billFilterWrap'); if(!w)return;
 w.style.display=w.style.display==='none'?'inline-flex':'none';
});
$('btnBillToggleDescLines')?.addEventListener('click',()=>{billClipLines=!billClipLines;syncBillToolbarState();});
$('btnBillSelectToggle')?.addEventListener('click',()=>{billSelectMode=!billSelectMode;renderBill();});
$('billFilterToggle').onclick=e=>{const b=e.target.closest('[data-bfilt]');if(!b)return;billFilter=b.dataset.bfilt;renderBill();};
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.classList.contains('bill-all-ck')){
  document.querySelectorAll('.bill-item-ck').forEach(c=>c.checked=t.checked);
  syncBillBulkBar();
 } else if(t.classList.contains('bill-item-ck')){syncBillBulkBar();}
});
$('billBulkClr')?.addEventListener('click',()=>{document.querySelectorAll('.bill-item-ck,.bill-all-ck').forEach(c=>c.checked=false);syncBillBulkBar();});
$('billBulkApplyPct')?.addEventListener('click',()=>{
 const p=curProj(), val=Math.max(0,Math.min(100,+$('billBulkPct')?.value||0));
 const cks=[...document.querySelectorAll('.bill-item-ck:checked')];
 if(!p||!cks.length)return;
 cks.forEach(c=>{const it=p.bill.items[+c.dataset.bck];if(it)it.pctPayable=val;});
 saveProjectsLocal(); renderAll(); toast(`Updated % Pay to ${val}% on ${cks.length} item(s)`);
});
$('billBulkZeroQty')?.addEventListener('click',()=>{
 const p=curProj(), cks=[...document.querySelectorAll('.bill-item-ck:checked')];
 if(!p||!cks.length)return;
 cks.forEach(c=>{const it=p.bill.items[+c.dataset.bck];if(it)it.meas=[];});
 saveProjectsLocal(); renderAll(); toast(`Cleared present qty on ${cks.length} item(s)`);
});
$('varBulkOmit')?.addEventListener('click',()=>{
 const p=curProj(), cks=[...document.querySelectorAll('.bill-item-ck:checked')], arr=getBillTabArray(p);
 if(!p||p.activeBillTab!=='variation'||!cks.length)return;
 cks.forEach(c=>{const it=arr[+c.dataset.bck];if(it){it.propQty=0;it.meas=[];}});
 saveProjectsLocal(); renderAll(); toast(`Omitted ${cks.length} item(s) (Proposed Qty = 0)`);
});
$('varBulkReset')?.addEventListener('click',()=>{
 const p=curProj(), cks=[...document.querySelectorAll('.bill-item-ck:checked')], arr=getBillTabArray(p);
 if(!p||p.activeBillTab!=='variation'||!cks.length)return;
 cks.forEach(c=>{const it=arr[+c.dataset.bck];if(it){it.propQty=+it.prevQty||0;it.meas=[];}});
 saveProjectsLocal(); renderAll(); toast(`Reset Proposed Qty to Previous Approval on ${cks.length} item(s)`);
});
$('billBulkDel')?.addEventListener('click',()=>{
 const p=curProj(), cks=[...document.querySelectorAll('.bill-item-ck:checked')];
 if(!p||!cks.length)return;
 const arr=getBillTabArray(p);
 cks.map(c=>+c.dataset.bck).sort((a,b)=>b-a).forEach(idx=>arr.splice(idx,1));
 saveProjectsLocal(); renderAll(); toast(`Deleted ${cks.length} item(s)`);
});
enableSmartRowReorder($('billListWrap'),'data-bdragidx',(srcKey,dstKey)=>{
 const srcIdx=+srcKey, dstIdx=+dstKey, p=curProj();
 const arr=getBillTabArray(p);
 if(arr&&srcIdx!==dstIdx){
  const dstItem=arr[dstIdx];
  const [mv]=arr.splice(srcIdx,1);
  if(dstItem){
   if(dstItem.component) mv.component=dstItem.component;
   if(dstItem.subWork) mv.subWork=dstItem.subWork;
  }
  arr.splice(dstIdx,0,mv);
  saveProjectsLocal(); renderAll();
 }
});
$('billListWrap').onchange=e=>{
 const t=e.target, p=curProj(); if(!p)return;
 if(t.dataset.bdirect!==undefined){
  const it=p.bill.items[+t.dataset.bdirect]; if(!it)return;
  const val=t.value.trim();
  it.meas=val===''?[]:[{desc:'',no:1,l:'',b:'',h:'',direct:+val}];
  saveProjectsLocal(); renderAll();
 } else if(t.dataset.di!==undefined){
  const it=p.dnit.items[+t.dataset.di]; if(!it)return;
  const val=+t.value||0;
  it.dnitQty=val; it.meas=[];
  saveProjectsLocal(); renderAll();
 } else if(t.dataset.vari!==undefined){
  const v=p.variations?.[p.activeVarIdx||0], it=v?.items?.[+t.dataset.vari]; if(!it)return;
  const f=t.dataset.varf;
  if(f==='propQty'){it.propQty=+t.value||0;it.meas=[];}
  else if(f==='prevQty'){it.prevQty=+t.value||0;}
  else if(f==='remarks'){it.remarks=t.value;}
  saveProjectsLocal(); renderAll();
 }
};
$('btnBillCsv').onclick=()=>{
 const p=curProj(); if(!p)return;
 const tab=p.activeBillTab;
 if(tab==='dnit'){
  const d=p.dnit, dc=calcDnit(p), fb=resolveBillFallbackComp(p);
  const lines=['"Sr.","Main Component","Sub-Component","Item No.","Rate Type","Description","Unit","DNIT Qty","Final Rate","Amount"'];
  (d.items||[]).forEach((it,i)=>{const dq=dnitRowQty(it), amt=r2(dq*(+it.rate||0));lines.push([i+1,it.component||fb,it.subWork||it.component||fb,it.isNs?(it.code||'NS'):it.code,it.isNs?'NS Rate':(it.rateType||'Through Rate'),it.desc,it.unit,f3(dq),f2(it.rate),f2(amt)].map(v=>'"'+String(v||'').replace(/"/g,'""')+'"').join(','));});
  lines.push(''); lines.push(`"Total DNIT / Agreement Cost (HEWP Rounded)","${f2(dc.total)}"`);
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}));
  a.download=('DNIT_Abstract_'+(p.meta?.work||'Project')).replace(/[^a-z0-9]+/gi,'_')+'.csv'; a.click(); toast('Exported DNIT Abstract CSV!');
  return;
 }
 if(tab==='variation'){
  const v=p.variations?.[p.activeVarIdx||0]; if(!v)return;
  const vc=calcVariation(v), fb=resolveBillFallbackComp(p);
  const lines=['"Sr.","Item No.","Rate Type","Main Component","Sub-Component","Description","Unit","Rate","Prev Qty","Prev Amount","Proposed Qty","Proposed Amount","Diff Qty","Diff Amount","Remarks"'];
  v.items.forEach((it,i)=>{
   const pv=+it.prevQty||0, pr=varRowPropQty(it), rt=+it.rate||0, pa=r3(pv*rt), ra=r3(pr*rt), dq=r3(pr-pv), da=r3(ra-pa);
   lines.push([i+1,it.isNs?(it.code||'NS'):it.code,it.isNs?'NS Rate':(it.rateType||'Through Rate'),it.component||fb,it.subWork||it.component||fb,it.desc,it.unit,f2(rt),f3(pv),f3(pa),f3(pr),f3(ra),f3(dq),f3(da),it.remarks||''].map(val=>'"'+String(val||'').replace(/"/g,'""')+'"').join(','));
  });
  lines.push(''); lines.push(`"Previous Approval Total","${f3(vc.prevTotal)}"`); lines.push(`"Proposed Variation Total","${f3(vc.propTotal)}"`); lines.push(`"Net Difference","${f3(vc.diffAmt)}"`);
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}));
  a.download=((v.title||'Variation')+'_'+(p.meta?.work||'Project')).replace(/[^a-z0-9]+/gi,'_')+'.csv'; a.click(); toast('Exported Variation CSV!');
  return;
 }
 const b=p.bill, c=calcBill(p), fb=resolveBillFallbackComp(p);
 const lines=['"Sr.","Main Component","Sub-Component","Item No.","Rate Type","Description","Unit","DNIT Qty","Prev Qty","Present Qty","Rate","% Pay","Amount","Variation"'];
 b.items.forEach((it,i)=>{
  const {q:pq,pctPay,netAmt:amt}=billRowAmounts(it), vari=(+it.dnitQty||0)-(+it.prevQty||0)-pq;
  lines.push([i+1,it.component||fb,it.subWork||it.component||fb,it.isNs?'NS':it.code,it.isNs?'NS Rate':(it.rateType||'Through Rate'),it.desc,it.unit,f3(it.dnitQty),f3(it.prevQty),f3(pq),f2(it.rate),f2(pctPay),f2(amt),f3(vari)].map(v=>'"'+String(v||'').replace(/"/g,'""')+'"').join(','));
 });
 lines.push('');
 lines.push(`"Total Gross Amount","${f2(c.gross)}"`);
 lines.push(`"Total Deductions","${f2(c.taxDed+c.otherDed)}"`);
 lines.push(`"Net Payable Amount","${f2(c.net)}"`);
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}));
 a.download=((b.title||'Bill')+'_'+(p.meta?.work||'Project')).replace(/[^a-z0-9]+/gi,'_')+'.csv';
 a.click(); toast('Exported Bill CSV for Excel!');
};
$('btnBillPrint').onclick=()=>{
 const p=curProj(); if(!p)return;
 const tab=p.activeBillTab, b=p.bill;
 if(tab==='variation'){
  const v=p.variations?.[p.activeVarIdx||0]; if(!v)return;
  const vc=calcVariation(v);
  const hdr=`<div style="font-size:11.5px;margin-bottom:8px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;"><b>Work:</b> ${esc(p.meta?.work||'Project')} &nbsp;|&nbsp; <b>Variation:</b> ${esc(v.title||'Variation 1')} &nbsp;|&nbsp; <b>Date:</b> ${esc(v.date||'—')}${v.allotmentNo?` &nbsp;|&nbsp; <b>Allotment:</b> ${esc(v.allotmentNo)}`:''}${p.dnit?.tenderId?` &nbsp;|&nbsp; <b>Tender ID:</b> ${esc(p.dnit.tenderId)}`:''}${p.dnit?.agency?` &nbsp;|&nbsp; <b>Agency:</b> ${esc(p.dnit.agency)}`:''}</div>`;
  const rows=groupBillEntries(v.items.map((it,i)=>({it,i})),resolveBillFallbackComp(p)).map(mcGrp=>{
   let mcPrev=0, mcProp=0;
   const scHtml=mcGrp.subs.map(scGrp=>{
    let scPrev=0, scProp=0;
    const itemRows=scGrp.entries.map(({it,i})=>{
     const pv=+it.prevQty||0, pr=varRowPropQty(it), rt=+it.rate||0, pa=r3(pv*rt), ra=r3(pr*rt), dq=r3(pr-pv), da=r3(ra-pa);
     scPrev=r3(scPrev+pa); scProp=r3(scProp+ra);
     const st=dq>1e-6?'color:#15803d;':(dq<-1e-6?'color:#b91c1c;':'');
     return `<tr style="${st}"><td>${i+1}</td><td>[${esc(it.isNs?(it.code||'NS'):it.code)}] ${esc(it.desc)}</td><td>${esc(it.unit||'')}</td><td class="r">${f2(rt)}<div style="font-size:9px;color:#64748b;">${esc(it.isNs?'NS Rate':(it.rateType||'Through Rate'))}</div></td><td class="r">${f3(pv)}</td><td class="r">${f3(pa)}</td><td class="r">${f2(rt)}</td><td class="r">${f3(pr)}</td><td class="r">${f3(ra)}</td><td class="r"><b>${da>=0?'+':''}${f3(da)}</b></td><td>${esc(it.remarks||'')}</td></tr>`;
    }).join('');
    mcPrev=r3(mcPrev+scPrev); mcProp=r3(mcProp+scProp);
    return `<tr class="tot"><td colspan="5">Sub-Component: ${esc(scGrp.sc)}</td><td class="r">${f3(scPrev)}</td><td colspan="2"></td><td class="r">${f3(scProp)}</td><td class="r">${scProp-scPrev>=0?'+':''}${f3(scProp-scPrev)}</td><td></td></tr>`+itemRows;
   }).join('');
   return `<tr class="tot" style="background:#e8f0fe;"><td colspan="5">Main Component: ${esc(mcGrp.mc)}</td><td class="r">${f3(mcPrev)}</td><td colspan="2"></td><td class="r">${f3(mcProp)}</td><td class="r">${mcProp-mcPrev>=0?'+':''}${f3(mcProp-mcPrev)}</td><td></td></tr>`+scHtml;
  }).join('');
  const tbl=`<table class="std" style="font-size:10.5px;"><thead><tr><th rowspan="2" style="width:28px;">Sr.</th><th rowspan="2">Component / Item Description</th><th rowspan="2" style="width:48px;">Unit</th><th colspan="3" class="c">As Per Previous Approval</th><th colspan="3" class="c">Proposed Variation as per Site Conditions</th><th rowspan="2" class="r" style="width:82px;">Difference Amount (Rs.)</th><th rowspan="2" style="width:90px;">Remarks</th></tr><tr><th class="r">Rate</th><th class="r">Quantity</th><th class="r">Amount (Rs)</th><th class="r">Rate</th><th class="r">Quantity</th><th class="r">Amount (Rs)</th></tr></thead><tbody>${rows}<tr class="gt"><td colspan="5">GRAND TOTAL</td><td class="r">${f3(vc.prevTotal)}</td><td colspan="2"></td><td class="r">${f3(vc.propTotal)}</td><td class="r">${vc.diffAmt>=0?'+':''}${f3(vc.diffAmt)}</td><td></td></tr></tbody></table>`;
  const sig=`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:26px;font-size:11px;text-align:center;"><div><b>Checked by JE</b><br><br>_________________</div><div><b>Checked by SDO/SDE</b><br><br>_________________</div><div><b>Checked by XEN</b><br><br>_________________</div><div><b>Approved By</b><br><br>_________________</div></div>`;
  printDocument(`${v.title||'Approved Variation'} — ${p.meta?.work||'Project'}`, hdr+tbl+sig, {landscape:true});
  return;
 }
 const isDnit=(tab==='dnit');
 const ttl=isDnit?`DNIT Abstract — ${p.meta?.work||'Project'}`:`${b.title||'Running / Final Bill'} — ${p.meta?.work||'Project'}`;
 printDocument(ttl, ($('billListWrap').innerHTML||'')+`<h3 style="margin-top:14px;">${isDnit?'DNIT Abstract Cost Summary':'Bill Summary'}</h3>`+($('billCalcRows').innerHTML||''));
};

// Measurement Ruler Modal (Always-ready blank row, Metric/Imperial, Direct Qty, Link/Copy)
let mmTarget=null, mmRows=[], mmUnitSys='metric';
window.openMeasModal=(kind,mi,si,ii)=>{
 mmTarget={kind,mi,si,ii}; const p=curProj();
 let it=null, lbl='';
 if(kind==='rce_ei'){
  const rceIt=p.rce.items[mi];
  rceIt.el=rceIt.el||{};
  rceIt.el[ii]=rceIt.el[ii]||{on:true,q:'',r:''};
  it=rceIt.el[ii];
  const pkg=PAR_EI_PKGS[rceIt.pk];
  const line=[...(pkg?.lines||[]),...PAR_EI_CM].find(x=>x.c===ii);
  lbl=`E.I. Area — ${line?.l||ii} (Sqm.)`;
 } else {
  it=kind==='est'?p.estimate.components[mi].subs[si].items[ii]:(kind==='rce'?p.rce.items[ii]:(kind==='dnit'?p.dnit.items[ii]:(kind==='var'?p.variations[p.activeVarIdx||0].items[ii]:p.bill.items[ii])));
  lbl=kind==='rce'?(it.d||(PAR_CIVIL.find(x=>x.id===it.cat)?.n)||'RCE Item'):`${it.code||'NS'} (${it.unit})`;
 }
 mmUnitSys=it.unitSys||'metric';
 mmRows=JSON.parse(JSON.stringify(it.meas||[])).filter(r=>r.linkId||r.tsMeta||r.eiSync||r.eiLinked||r.bbsLinked||r.elcLinked||r.studioId||r.desc||r.l!==''||r.b!==''||r.h!==''||r.direct!=='');
 mmRows.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
 $('mmTitle').textContent=`Measurements — ${lbl}`;
 const isRceLike=(kind==='rce'||kind==='rce_ei');
 if($('btnMmTools')) $('btnMmTools').style.display=isRceLike?'none':'';
 if($('btnToggleMmLink')) $('btnToggleMmLink').style.display=isRceLike?'none':'';
 let refSr=1; const grpHtml=[];
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>{
  const opts=[];
  sc.items.forEach(x=>{
   const curSr=refSr++;
   if(x.id!==it.id){
    const q=itemQty(x,null);
    opts.push(`<option value="${x.id}">${esc(`#${curSr} | ${x.isNs?'NS':x.code} — ${x.desc.slice(0,38)} (${f3(q)} ${x.unit})`)}</option>`);
   }
  });
  if(opts.length) grpHtml.push(`<optgroup label="${esc(`${mc.name} › ${sc.name}`)}">${opts.join('')}</optgroup>`);
 }));
 $('mmRefSelect').innerHTML=grpHtml.length?grpHtml.join(''):'<option value="">No other items</option>';
 $('mmLinkCopyBar').style.display='none';
 $('mmCopyPanel').style.display='none';
 upgradeSearchableSelect($('mmRefSelect'));
 syncMmUnitUI(); renderMeasRows(); $('measModal').classList.add('open');
};
$('btnToggleMmLink').onclick=()=>{const b=$('mmLinkCopyBar');b.style.display=b.style.display==='none'?'flex':'none';};
let mmQMap={};
function getMmTargetItem(){
 const p=curProj(); if(!p||!mmTarget)return null;
 if(mmTarget.kind==='rce_ei'){
  const rceIt=p.rce.items[mmTarget.mi]; if(!rceIt)return null;
  rceIt.el=rceIt.el||{}; rceIt.el[mmTarget.ii]=rceIt.el[mmTarget.ii]||{on:true,q:'',r:''};
  return rceIt.el[mmTarget.ii];
 }
 return mmTarget.kind==='est'?p.estimate.components[mmTarget.mi].subs[mmTarget.si].items[mmTarget.ii]:(mmTarget.kind==='rce'?p.rce.items[mmTarget.ii]:(mmTarget.kind==='dnit'?p.dnit.items[mmTarget.ii]:(mmTarget.kind==='var'?p.variations[p.activeVarIdx||0].items[mmTarget.ii]:p.bill.items[mmTarget.ii])));
}
function syncRceMeasQty(it, kind='rce'){
 if(!it)return;
 const rawQ=itemQty(it,null);
 it.q=Math.round(rawQ*100)/100;
 if(kind==='rce_ei'){if(it.q>0) it.on=true; return;}
 if((it.meas||[]).length){
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  if(c.k==='b'||c.k==='a') it.u='sqm';
  else if(c.k==='l') it.u='rmt';
 }
}
function autoSaveMeas(){
 const it=getMmTargetItem(); if(!it)return;
 it.linkId=''; it.unitSys=mmUnitSys;
 it.meas=mmRows.filter(m=>m.linkId||m.tsMeta||m.eiSync||m.eiLinked||m.bbsLinked||m.elcLinked||m.studioId||m.desc||m.l!==''||m.b!==''||m.h!==''||m.direct!=='');
 if(mmTarget.kind==='rce'||mmTarget.kind==='rce_ei'){syncRceMeasQty(it,mmTarget.kind);renderRce();saveProjectsLocal();}
 else if(mmTarget.kind==='dnit'){if(it.meas.length)it.dnitQty=itemQty(it,null);renderBill();saveProjectsLocal();}
 else if(mmTarget.kind==='var'){if(it.meas.length)it.propQty=itemQty(it,null);renderBill();saveProjectsLocal();}
 else if(mmTarget.kind==='est') renderEstimate();
 else renderBill();
}
function syncMmUnitUI(){$('mmUnitToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.munit===mmUnitSys));}
$('mmUnitToggle').onclick=e=>{const b=e.target.closest('[data-munit]');if(!b)return;mmUnitSys=b.dataset.munit;syncMmUnitUI();renderMeasRows();autoSaveMeas();};
function formatLinkPrefix(pct, code){
 return pct===100?`Qty. Same as Item No. ${code||''}`:`Qty. taken @ ${pct}% of Item No. ${code||''}`;
}
function getMmRefOptions(curId, selId){
 const p=curProj(); if(!p)return '';
 let refSr=1; const opts=[];
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{
  const sr=refSr++;
  if(x.id!==curId) opts.push(`<option value="${x.id}" ${x.id===selId?'selected':''}>${esc(`#${sr} ${x.isNs?'NS':x.code}`)}</option>`);
 })));
 return opts.join('');
}
function renderMeasRows(){
 const p=curProj(); mmQMap=p?calcEst(p).qMap:{};
 const curIt=getMmTargetItem();
 const isImp=mmUnitSys==='imperial';
 if($('mmHead')){
  $('mmHead').innerHTML=`<tr><th style="width:24px;"></th><th>Description</th><th style="width:58px;">No.</th><th style="width:68px;">${isImp?'L (ft)':'L'}</th><th style="width:68px;">${isImp?'B (ft)':'B'}</th><th style="width:68px;">${isImp?'H (ft)':'H'}</th><th style="width:84px;">Direct Qty</th>${isImp?'<th style="width:84px;" class="r" title="Raw Imperial product before metric conversion">Raw Imp.</th>':''}<th style="width:86px;" class="r">${isImp?'Qty (Metric)':'Qty'}</th><th style="width:56px;"></th></tr>`;
 }
 const linkedRows=[]; const manualRows=[];
 mmRows.forEach((m,i)=>{if(m.tsMeta||m.eiSync||m.eiLinked||m.bbsLinked||m.elcLinked||m.studioId)linkedRows.push({m,i});else manualRows.push({m,i});});
 if($('mmLinkedBox')){
  if(linkedRows.length){
   const hasEi=linkedRows.some(({m})=>m.eiSync||m.eiLinked);
   const hasBbs=linkedRows.some(({m})=>m.bbsLinked);
   const hasElc=linkedRows.some(({m})=>m.elcLinked||m.studioId==='electrical');
   const hasTool=linkedRows.some(({m})=>m.tsMeta);
   const firstToolIdx=linkedRows.find(({m})=>m.tsMeta)?.i;
   const srcParts=[]; if(hasEi)srcParts.push('EI ANNEXURE'); if(hasElc)srcParts.push('ELECTRICAL STUDIO'); if(hasBbs)srcParts.push('BBS STUDIO'); if(hasTool)srcParts.push('ENGINEERING TOOL');
   const srcTitle=srcParts.join(' & ')||'LINKED';
   const activeSk=(mmTarget?.kind==='bill' && p?.bill?.id)?('bill_'+p.bill.id):'estimate';
   $('mmLinkedBox').style.display='block';
   $('mmLinkedBox').innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
    <strong style="font-size:11.5px;color:var(--primary);display:inline-flex;align-items:center;gap:5px;"><span class="material-icons" style="font-size:15px;">lock</span> LINKED ${srcTitle} MEASUREMENTS (${linkedRows.length})</strong>
    <div class="bar" style="gap:6px;">
     ${hasEi?`<button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="$('measModal').classList.remove('open');$('btnToolEi').click();"><span class="material-icons" style="font-size:13px;">electrical_services</span> Edit in EI Matrix</button>`:''}
     ${hasElc?`<button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="$('measModal').classList.remove('open');openStudio('electrical','${esc(activeSk)}');"><span class="material-icons" style="font-size:13px;">bolt</span> Edit in Electrical Studio</button>`:''}
     ${hasBbs?`<button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="$('measModal').classList.remove('open');openBbsForScope('${esc(activeSk)}');"><span class="material-icons" style="font-size:13px;">grid_on</span> Edit in BBS Studio</button>`:''}
     ${hasTool&&firstToolIdx!=null?`<button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="openToolsSuite(true);setTimeout(()=>loadTsMetaToForm(mmRows[${firstToolIdx}].tsMeta),60);"><span class="material-icons" style="font-size:13px;">construction</span> Edit in Eng. Tools</button>`:''}
    </div>
   </div>
   <table class="meas-table" style="font-size:11.5px;background:#fff;">
    <thead><tr><th>Description</th><th class="r" style="width:58px;">No.</th><th class="r" style="width:58px;">L</th><th class="r" style="width:58px;">B</th><th class="r" style="width:58px;">H</th><th class="r" style="width:74px;">Direct Qty</th><th class="r" style="width:78px;">Qty</th><th style="width:32px;"></th></tr></thead>
    <tbody>${linkedRows.map(({m,i})=>{
     const q=rowMeasQty(m,mmUnitSys,mmQMap);
     return `<tr style="background:#f8faff;">
      <td style="padding:4px 7px;">${esc(m.desc)}</td>
      <td class="r mono" style="padding:4px 6px;">${fmtM3(m.no)}</td>
      <td class="r mono" style="padding:4px 6px;">${fmtM3(m.l)}</td>
      <td class="r mono" style="padding:4px 6px;">${fmtM3(m.b)}</td>
      <td class="r mono" style="padding:4px 6px;">${fmtM3(m.h)}</td>
      <td class="r mono" style="padding:4px 6px;">${fmtM3(m.direct)}</td>
      <td class="r mono" style="padding:4px 6px;"><b>${f3(q)}</b></td>
      <td class="c" style="padding:3px 4px;"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 5px;" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();" title="Remove linked row">×</button></td>
     </tr>`;
    }).join('')}</tbody>
   </table>`;
  } else {
   $('mmLinkedBox').style.display='none';
   $('mmLinkedBox').innerHTML='';
  }
 }
 $('mmBody').innerHTML=manualRows.map(({m,i})=>{
  const q=rowMeasQty(m,mmUnitSys,mmQMap), impQ=isImp?rawImpQty(m,mmQMap):0;
  const isDed=!!m.deduct||q<0||isDeductDesc(m.note||m.desc);
  const cls=isDed?'meas-deduct':'';
  const dedBtn=`<button type="button" class="btn ${m.deduct?'btn-danger':'btn-ghost'} btn-sm" style="padding:2px 6px;font-weight:700;" onclick="toggleMeasDeduct(${i})" title="Toggle Deduction (-)">−</button>`;
  if(m.linkId){
   const srcQ=mmQMap[m.linkId]!=null?mmQMap[m.linkId]:(evalMeasNum(m.l)||0);
   const pct=m.linkPct!==undefined?+m.linkPct:100;
   const prefix=formatLinkPrefix(pct, m.linkCode||'');
   m.desc=prefix;
   return `<tr class="${cls}" draggable="true" data-mmi="${i}">
    <td class="mm-drag" title="Drag to reorder">⋮⋮</td>
    <td><div style="display:flex;align-items:center;gap:6px;padding:3px 6px;">
     <div style="display:inline-flex;align-items:center;gap:3px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:5px;padding:2px 6px;white-space:nowrap;">
      <span style="font-size:11px;font-weight:700;color:#1d4ed8;">Qty. @</span>
      <input type="text" data-mi="${i}" data-mf="linkPct" value="${pct}%" title="Link %" style="width:42px;text-align:right;font-weight:700;color:#1d4ed8;background:rgba(255,255,255,0.9);border-radius:3px;padding:1px 3px;font-size:11.5px;">
      <span style="font-size:11px;font-weight:600;color:#1d4ed8;">of</span>
      <select data-mi="${i}" data-mf="linkId" title="Switch linked item" style="width:auto;max-width:115px;font-size:11.5px;font-weight:700;color:#1d4ed8;background:transparent;padding:1px 2px;">${getMmRefOptions(curIt?.id, m.linkId)}</select>
     </div>
     <input data-mi="${i}" data-mf="note" value="${esc(m.note||'')}" placeholder="Add note..." style="flex:1;min-width:85px;padding:4px 5px;font-size:12px;">
    </div></td>
    <td><input type="text" class="mm-num" data-mi="${i}" data-mf="linkFactor" value="${fmtM3(pct/100)}" title="Factor (e.g. 0.600 = 60%)"></td>
    <td><input type="text" class="mm-num" readonly value="${f3(srcQ)}" title="Linked Qty (Frozen)" style="background:#f8fafc;color:var(--primary);font-weight:700;"></td>
    <td><input type="text" class="mm-num" data-mi="${i}" data-mf="b" value="${fmtM3(m.b)}"></td>
    <td><input type="text" class="mm-num" data-mi="${i}" data-mf="h" value="${fmtM3(m.h)}"></td>
    <td><input type="text" class="mm-num" data-mi="${i}" data-mf="direct" value="${fmtM3(m.direct)}" placeholder="Direct"></td>
    ${isImp?`<td class="r mono mu mm-imp">${f2(impQ)}</td>`:''}
    <td class="r mono"><b class="mm-qty">${f3(q)}</b></td>
    <td style="white-space:nowrap;">${dedBtn} <button class="btn btn-danger btn-sm" title="Unlink row" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();">×</button></td>
   </tr>`;
  }
  return `<tr class="${cls}" ${i<mmRows.length-1?`draggable="true" data-mmi="${i}"`:''}>
   <td class="${i<mmRows.length-1?'mm-drag':''}" title="${i<mmRows.length-1?'Drag to reorder':''}">${i<mmRows.length-1?'⋮⋮':''}</td>
   <td><input data-mi="${i}" data-mf="desc" value="${esc(m.desc)}" placeholder="Location / Deduct..."></td>
   <td><input type="text" class="mm-num" data-mi="${i}" data-mf="no" value="${fmtM3(m.no)}"></td>
   <td><input type="text" class="mm-num" data-mi="${i}" data-mf="l" value="${fmtM3(m.l)}"></td>
   <td><input type="text" class="mm-num" data-mi="${i}" data-mf="b" value="${fmtM3(m.b)}"></td>
   <td><input type="text" class="mm-num" data-mi="${i}" data-mf="h" value="${fmtM3(m.h)}"></td>
   <td><input type="text" class="mm-num" data-mi="${i}" data-mf="direct" value="${fmtM3(m.direct)}" placeholder="Direct"></td>
   ${isImp?`<td class="r mono mu mm-imp">${f2(impQ)}</td>`:''}
   <td class="r mono"><b class="mm-qty">${f3(q)}</b></td>
   <td style="white-space:nowrap;">${dedBtn}${i<mmRows.length-1?` <button class="btn btn-danger btn-sm" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();">×</button>`:''}</td>
  </tr>`;
 }).join('');
 updateMeasTotal();
}
window.toggleMeasDeduct=i=>{
 if(!mmRows[i])return;
 mmRows[i].deduct=!mmRows[i].deduct;
 renderMeasRows(); autoSaveMeas();
};
$('mmAddRowBtn')?.addEventListener('click',()=>{
 mmRows.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
 renderMeasRows();
 const ni=mmRows.length-1;
 const inp=$('mmBody').querySelector(`[data-mi="${ni}"][data-mf="desc"]`);
 if(inp){inp.focus();inp.scrollIntoView({block:'nearest'});}
});
function updateMeasTotal(){
 const tot=mmRows.reduce((s,m)=>s+rowMeasQty(m,mmUnitSys,mmQMap),0);
 if(mmUnitSys==='imperial'){
  const impTot=mmRows.reduce((s,m)=>s+rawImpQty(m,mmQMap),0);
  $('mmTotal').textContent=`Total Qty: ${f3(tot)} (${f2(impTot)} imp.)`;
 } else {
  $('mmTotal').textContent=`Total Qty: ${f3(tot)}`;
 }
}
let mmDragIdx=null;
$('mmBody').addEventListener('dragstart',e=>{
 const tr=e.target.closest('tr[data-mmi]'); if(!tr){e.preventDefault();return;}
 mmDragIdx=+tr.dataset.mmi; e.dataTransfer.effectAllowed='move';
});
$('mmBody').addEventListener('dragover',e=>{
 if(mmDragIdx===null)return;
 const tr=e.target.closest('tr[data-mmi]'); if(!tr)return;
 e.preventDefault();
 $('mmBody').querySelectorAll('tr.mm-over').forEach(r=>r.classList.remove('mm-over'));
 tr.classList.add('mm-over');
});
$('mmBody').addEventListener('dragleave',e=>{const tr=e.target.closest('tr');if(tr)tr.classList.remove('mm-over');});
$('mmBody').addEventListener('drop',e=>{
 if(mmDragIdx===null)return;
 const tr=e.target.closest('tr[data-mmi]');
 $('mmBody').querySelectorAll('tr.mm-over').forEach(r=>r.classList.remove('mm-over'));
 if(!tr){mmDragIdx=null;return;}
 e.preventDefault();
 const toIdx=+tr.dataset.mmi;
 if(toIdx!==mmDragIdx && toIdx<mmRows.length-1){
  const [moved]=mmRows.splice(mmDragIdx,1);
  mmRows.splice(toIdx,0,moved);
  renderMeasRows(); autoSaveMeas();
 }
 mmDragIdx=null;
});
$('mmBody').addEventListener('focusin',e=>{
 const t=e.target;
 if(t.dataset.mf==='linkPct'){
  t.value=String(mmRows[+t.dataset.mi]?.linkPct??100);
  setTimeout(()=>{try{t.select();}catch(_){}},0);
 } else if(t.classList.contains('mm-num')&&!t.readOnly){
  setTimeout(()=>{try{t.select();}catch(_){}},0);
 }
});
$('mmBody').addEventListener('focusout',e=>{
 const t=e.target; if(t.dataset.mi===undefined)return;
 const i=+t.dataset.mi, f=t.dataset.mf;
 if(f==='linkPct'){
  const pct=mmRows[i]?.linkPct??100;
  t.value=pct+'%';
 } else if(f==='linkFactor'){
  const pct=mmRows[i]?.linkPct??100;
  t.value=fmtM3(pct/100);
 } else if(t.classList.contains('mm-num')&&!t.readOnly){
  const ev=evalMeasNum(t.value);
  mmRows[i][f]=ev;
  t.value=fmtM3(ev);
  const tr=t.closest('tr');
  if(tr){const qc=tr.querySelector('.mm-qty');if(qc)qc.textContent=f3(rowMeasQty(mmRows[i],mmUnitSys,mmQMap));}
  updateMeasTotal(); autoSaveMeas();
 }
});
$('mmBody').onchange=e=>{
 const t=e.target; if(t.dataset.mi===undefined||t.dataset.mf!=='linkId')return;
 const i=+t.dataset.mi, rid=t.value, p=curProj(); let ref=null;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{if(x.id===rid)ref=x;})));
 if(!ref)return;
 const srcQ=mmQMap[rid]??itemQty(ref,mmQMap), code=ref.isNs?'NS':ref.code, pct=mmRows[i].linkPct??100;
 mmRows[i].linkId=rid; mmRows[i].linkCode=code; mmRows[i].l=srcQ; mmRows[i].desc=formatLinkPrefix(pct,code);
 renderMeasRows(); autoSaveMeas();
};
$('mmBody').oninput=e=>{
 const t=e.target;if(t.dataset.mi===undefined||t.dataset.mf==='linkId')return;
 const i=+t.dataset.mi, f=t.dataset.mf;
 if(f==='linkPct'){
  const raw=t.value.trim().replace('%','');
  const num=evalMeasNum(raw);
  const pct=(num!=='')?num:100;
  mmRows[i].linkPct=pct;
  mmRows[i].desc=formatLinkPrefix(pct,mmRows[i].linkCode||'');
  const facEl=t.closest('tr')?.querySelector('[data-mf="linkFactor"]'); if(facEl) facEl.value=fmtM3(pct/100);
 } else if(f==='linkFactor'){
  const fac=evalMeasNum(t.value);
  const pct=(fac!=='')?+(fac*100).toFixed(3):100;
  mmRows[i].linkPct=pct;
  mmRows[i].desc=formatLinkPrefix(pct,mmRows[i].linkCode||'');
  const pctEl=t.closest('tr')?.querySelector('[data-mf="linkPct"]'); if(pctEl) pctEl.value=pct+'%';
 } else if(f==='desc'||f==='note'){
  mmRows[i][f]=t.value;
 } else {
  const ev=evalMeasNum(t.value);
  mmRows[i][f]=(t.value.trim()==='')?'':(ev!==''?ev:t.value);
 }
 if(i===mmRows.length-1 && !mmRows[i].linkId && (mmRows[i].desc||mmRows[i].l!==''||mmRows[i].b!==''||mmRows[i].h!==''||mmRows[i].direct!=='')){
  const ni=mmRows.length, isImp=mmUnitSys==='imperial';
  mmRows.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
  const delCell=t.closest('tr')?.querySelector('td:last-child');
  if(delCell) delCell.innerHTML=`<button type="button" class="btn ${mmRows[i].deduct?'btn-danger':'btn-ghost'} btn-sm" style="padding:2px 6px;font-weight:700;" onclick="toggleMeasDeduct(${i})" title="Toggle Deduction (-)">−</button> <button class="btn btn-danger btn-sm" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();">×</button>`;
  const dragCell=t.closest('tr')?.querySelector('td:first-child');
  if(dragCell){dragCell.className='mm-drag';dragCell.textContent='⋮⋮';const rEl=t.closest('tr');rEl.draggable=true;rEl.dataset.mmi=i;}
  $('mmBody').insertAdjacentHTML('beforeend',`<tr class="">
   <td></td>
   <td><input data-mi="${ni}" data-mf="desc" value="" placeholder="Location / Deduct..."></td>
   <td><input type="text" class="mm-num" data-mi="${ni}" data-mf="no" value="1.000"></td>
   <td><input type="text" class="mm-num" data-mi="${ni}" data-mf="l" value=""></td>
   <td><input type="text" class="mm-num" data-mi="${ni}" data-mf="b" value=""></td>
   <td><input type="text" class="mm-num" data-mi="${ni}" data-mf="h" value=""></td>
   <td><input type="text" class="mm-num" data-mi="${ni}" data-mf="direct" value="" placeholder="Direct"></td>
   ${isImp?'<td class="r mono mu mm-imp">0.00</td>':''}
   <td class="r mono"><b class="mm-qty">0.000</b></td>
   <td style="white-space:nowrap;"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;font-weight:700;" onclick="toggleMeasDeduct(${ni})" title="Toggle Deduction (-)">−</button></td>
  </tr>`);
 }
 const tr=t.closest('tr');
 if(tr){
  const q=rowMeasQty(mmRows[i],mmUnitSys,mmQMap);
  tr.classList.toggle('meas-deduct', !!mmRows[i].deduct||q<0||isDeductDesc(mmRows[i].note||mmRows[i].desc));
  const ic=tr.querySelector('.mm-imp'); if(ic) ic.textContent=f2(rawImpQty(mmRows[i],mmQMap));
  const qc=tr.querySelector('.mm-qty'); if(qc) qc.textContent=f3(q);
 }
 updateMeasTotal(); autoSaveMeas();
};
$('mmBody').addEventListener('paste',e=>{
 const t=e.target; if(t.dataset.mi===undefined)return;
 const txt=e.clipboardData?.getData('text')||'';
 if(!txt.includes('\t')&&!txt.includes('\n'))return;
 e.preventDefault();
 const fields=['desc','no','l','b','h','direct'];
 const startR=+t.dataset.mi, startC=Math.max(0,fields.indexOf(t.dataset.mf));
 const lines=txt.replace(/\r/g,'').split('\n').filter(l=>l.length>0);
 lines.forEach((line,ri)=>{
  const rIdx=startR+ri;
  while(rIdx>=mmRows.length-1) mmRows.splice(mmRows.length-1,0,{desc:'',no:1,l:'',b:'',h:'',direct:''});
  if(mmRows[rIdx].linkId)return;
  const cols=line.split('\t');
  cols.forEach((val,ci)=>{
   const f=fields[startC+ci]; if(!f)return;
   const v=val.trim();
   mmRows[rIdx][f]=f==='desc'?v:(v===''?'':evalMeasNum(v));
  });
 });
 if(mmRows[mmRows.length-1].desc||mmRows[mmRows.length-1].l!==''||mmRows[mmRows.length-1].direct!=='') mmRows.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
 renderMeasRows(); autoSaveMeas(); toast(`Pasted ${lines.length} row(s)`);
});
$('mmLinkBtn').onclick=()=>{
 const rid=$('mmRefSelect').value; if(!rid)return;
 const p=curProj(); let ref=null;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{if(x.id===rid)ref=x;})));
 if(!ref)return;
 const pct=+$('mmLinkPct').value||100, qMap=calcEst(p).qMap, srcQ=qMap[rid]??itemQty(ref,qMap);
 const code=ref.isNs?'NS':ref.code, desc=formatLinkPrefix(pct,code);
 const linkRow={linkId:rid,linkCode:code,linkPct:pct,note:'',desc,no:1,l:srcQ,b:'',h:'',direct:''};
 const existing=mmRows.slice(0,-1).filter(r=>r.linkId!==rid);
 mmRows=[...existing,linkRow,{desc:'',no:1,l:'',b:'',h:'',direct:''}];
 $('mmLinkCopyBar').style.display='none';
 renderMeasRows(); autoSaveMeas(); toast(`Linked ${pct}% of ${code}!`);
};
let copyRefRows=[], copyRefUnit='metric', lastCopyIdx=null;
$('mmCopyBtn').onclick=()=>{
 const rid=$('mmRefSelect').value; if(!rid)return;
 const p=curProj(); let ref=null;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{if(x.id===rid)ref=x;})));
 if(!ref || !(ref.meas||[]).length){toast('Selected item has no measurement rows');return;}
 copyRefRows=JSON.parse(JSON.stringify(ref.meas||[]));
 copyRefUnit=ref.unitSys||'metric'; lastCopyIdx=null;
 $('mmCopyRowsList').innerHTML=`<table class="std est-tbl"><thead><tr><th class="c" style="width:32px;"><input type="checkbox" id="mmCopyCheckAll" title="Select / Deselect All"></th><th>Description</th><th class="r">No.</th><th class="r">L</th><th class="r">B</th><th class="r">H</th><th class="r">Direct</th><th class="r">Qty</th></tr></thead><tbody>`+
  copyRefRows.map((m,i)=>`<tr><td class="c"><input type="checkbox" class="mm-copy-ck" data-ci="${i}"></td><td>${esc(m.desc||'—')}</td><td class="r mono">${m.no??''}</td><td class="r mono">${m.l??''}</td><td class="r mono">${m.b??''}</td><td class="r mono">${m.h??''}</td><td class="r mono">${m.direct??''}</td><td class="r mono"><b>${f3(rowMeasQty(m,copyRefUnit))}</b></td></tr>`).join('')+'</tbody></table>';
 $('mmCopyPanel').style.display='block';
};
$('mmCopyRowsList').onclick=e=>{
 if(e.target.id==='mmCopyCheckAll'){
  const chk=e.target.checked;
  $('mmCopyRowsList').querySelectorAll('.mm-copy-ck').forEach(c=>c.checked=chk);
  return;
 }
 const ck=e.target.closest('.mm-copy-ck'); if(!ck)return;
 const idx=+ck.dataset.ci, all=[...$('mmCopyRowsList').querySelectorAll('.mm-copy-ck')];
 if(e.shiftKey && lastCopyIdx!==null){
  const [lo,hi]=idx>lastCopyIdx?[lastCopyIdx,idx]:[idx,lastCopyIdx];
  for(let k=lo;k<=hi;k++) if(all[k]) all[k].checked=ck.checked;
 }
 lastCopyIdx=idx;
 const hdrCk=$('mmCopyCheckAll'); if(hdrCk) hdrCk.checked=all.length>0 && all.every(c=>c.checked);
};
$('mmCopyApplyBtn').onclick=()=>{
 const sel=[]; $('mmCopyRowsList').querySelectorAll('.mm-copy-ck:checked').forEach(c=>sel.push(JSON.parse(JSON.stringify(copyRefRows[+c.dataset.ci]))));
 if(!sel.length){toast('Select at least one row to copy');return;}
 const existing=mmRows.slice(0,-1);
 mmRows=[...existing,...sel,{desc:'',no:1,l:'',b:'',h:'',direct:''}];
 $('mmCopyPanel').style.display='none'; renderMeasRows(); autoSaveMeas(); toast(`Copied ${sel.length} measurement row(s)!`);
};
$('mmBody').addEventListener('keydown',e=>{
 const t=e.target; if(t.dataset.mi===undefined)return;
 const fields=['desc','no','l','b','h','direct'], fi=fields.indexOf(t.dataset.mf), ri=+t.dataset.mi;
 if(e.key==='ArrowUp'||e.key==='ArrowDown'){
  e.preventDefault();
  const nr=ri+(e.key==='ArrowDown'?1:-1);
  const nxt=$('mmBody').querySelector(`[data-mi="${nr}"][data-mf="${t.dataset.mf}"]`);
  if(nxt){nxt.focus(); if(nxt.select)try{nxt.select();}catch(_){}}
 } else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  if(t.type!=='number' && ((e.key==='ArrowLeft'&&t.selectionStart>0)||(e.key==='ArrowRight'&&t.selectionEnd<t.value.length))) return;
  const nf=fi+(e.key==='ArrowRight'?1:-1);
  if(nf>=0&&nf<fields.length){
   e.preventDefault();
   const nxt=$('mmBody').querySelector(`[data-mi="${ri}"][data-mf="${fields[nf]}"]`);
   if(nxt){nxt.focus(); if(nxt.select)try{nxt.select();}catch(_){}}
  }
 }
});
$('measModal').addEventListener('keydown',e=>{
 if(e.key==='Enter' && $('measModal').classList.contains('open') && e.target.tagName!=='SELECT' && e.target.tagName!=='BUTTON'){
  e.preventDefault(); $('mmDoneBtn').click();
 }
});
$('mmDoneBtn').onclick=()=>{
 const it=getMmTargetItem(); if(!it)return;
 it.linkId=''; it.unitSys=mmUnitSys;
 it.meas=mmRows.filter(m=>m.linkId||m.tsMeta||m.eiSync||m.eiLinked||m.bbsLinked||m.elcLinked||m.studioId||m.desc||m.l!==''||m.b!==''||m.h!==''||m.direct!=='');
 if(mmTarget.kind==='rce'||mmTarget.kind==='rce_ei') syncRceMeasQty(it,mmTarget.kind);
 $('measModal').classList.remove('open'); renderAll(); toast('Measurements updated!');
};

// Haryana PWD HSR Browser Modal: Chapter Names + Icons, Tray, Hierarchical Clubbing & Latest Source Priority
let hsrCtx={mi:0,si:0}, hsrDbMode='hsr', hsrList=[], hsrTray=[];
const HSR_CHAP_FALLBACK={
 1:{name:'Wages and Working Charges of Machinery',icon:'engineering'},
 2:{name:'Basic Rate of Materials',icon:'inventory_2'},
 3:{name:'Loading, Unloading and Carriage of Materials',icon:'local_shipping'},
 4:{name:'Earth Work and Rock Cutting',icon:'landscape'},
 5:{name:'Dismantling and Demolition',icon:'delete_sweep'},
 6:{name:'Concrete and RCC Work',icon:'foundation'},
 7:{name:'Brick Work and Stone Masonry',icon:'grid_view'},
 8:{name:'Cladding Work',icon:'layers'},
 9:{name:'Hoisting and Roofing',icon:'roofing'},
 10:{name:'Flooring and Dados',icon:'texture'},
 11:{name:'Finishing Works',icon:'format_paint'},
 12:{name:'Wood Work, PVC and Aluminium Door and Windows',icon:'carpenter'},
 13:{name:'Steel and Iron Work',icon:'construction'},
 14:{name:'Lining and Outlets',icon:'waves'},
 15:{name:'Deep Foundations',icon:'vertical_align_bottom'},
 16:{name:'River and Canal Protection Works',icon:'water'},
 17:{name:'Road Works',icon:'add_road'},
 18:{name:'Miscellaneous (Buildings)',icon:'apartment'},
 19:{name:'Quantity of Materials',icon:'calculate'},
 20:{name:'Water Supply',icon:'water_drop'},
 21:{name:'Sewerage and Drainage',icon:'plumbing'},
 22:{name:'Sanitary Installations',icon:'bathtub'},
 23:{name:'Electrical Installations, Fire Fighting Detection and Alarm System',icon:'bolt'},
 24:{name:'Cable Laying and Street Lighting',icon:'lightbulb'},
 25:{name:'HVAC',icon:'ac_unit'},
 26:{name:'Horticulture and Landscaping',icon:'park'},
 27:{name:'Bearings of Bridges & Expansion Joints',icon:'account_balance'},
 28:{name:'Water Proofing and Heat Insulation of Buildings',icon:'shield'},
 29:{name:'Structural Glazing & Aluminium Glazing',icon:'window'},
 30:{name:'Repairs and Maintenance of Buildings',icon:'build'},
 31:{name:'Strengthening and Retrofitting of Buildings',icon:'architecture'},
 32:{name:'Innovating Technologies, New Materials and Solar Panels',icon:'solar_power'},
 33:{name:'Rain Water Harvesting & Tube Wells',icon:'oil_barrel'},
 34:{name:'Road Furniture',icon:'signpost'},
 35:{name:'Miscellaneous (Roads)',icon:'edit_road'},
 36:{name:'Wet Riser & Sprinkler System',icon:'local_fire_department'},
 37:{name:'Lifts',icon:'elevator'},
 38:{name:'Low Voltage System',icon:'security'},
 39:{name:'Building Management System',icon:'settings_remote'}
};
let HSR_CHAP_META={};
Object.keys(HSR_CHAP_FALLBACK).forEach(k=>{ HSR_CHAP_META[k]={...HSR_CHAP_FALLBACK[k],count:0}; });
window.getHsrChapterMeta=ch=>{
 const k=String(ch||'').trim(), m=HSR_CHAP_META[k];
 if(m) return m;
 return {name:k?`Chapter ${k}`:'Other',icon:'menu_book',count:0};
};
let hsrRawResults=[], hsrLastRpcKey=null;
function refreshHsrChapSelectOptions(sourceList=null){
 const sel=$('hsrChapFilter'); if(!sel) return;
 const prev=sel.value;
 const opts=[];
 if(Array.isArray(sourceList)){
  const counts=new Map(), seenItem=new Set();
  let totalUniq=0;
  sourceList.forEach(r=>{
   const idKey=String(r.item_no||''); if(!idKey || seenItem.has(idKey)) return;
   seenItem.add(idKey); totalUniq++;
   const ch=(idKey.match(/^(\d+)\./)?.[1])||(r.chapter?String(r.chapter):'');
   if(ch) counts.set(ch,(counts.get(ch)||0)+1);
  });
  opts.push(`<option value="">All Chapters (${totalUniq})</option>`);
  const chKeys=[...counts.keys()].sort((a,b)=>(+a||999)-(+b||999));
  if(prev && !counts.has(prev)) chKeys.unshift(prev);
  chKeys.forEach(ch=>{
   const m=window.getHsrChapterMeta(ch);
   opts.push(`<option value="${esc(ch)}">Ch. ${esc(ch)} — ${esc(m.name)} (${counts.get(ch)||0})</option>`);
  });
 }else{
  let tot=0;
  Object.values(HSR_CHAP_META).forEach(v=>{ tot+=v.count||0; });
  opts.push(`<option value="">All Chapters${tot?` (${tot})`:''}</option>`);
  for(let ch=1;ch<=40;ch++){
   const m=HSR_CHAP_META[String(ch)];
   if(m){
    const cntTxt=m.count>0?` (${m.count})`:'';
    opts.push(`<option value="${ch}">Ch. ${ch} — ${esc(m.name)}${cntTxt}</option>`);
   }
  }
 }
 sel.innerHTML=opts.join('');
 sel.value=prev;
 if(sel._ssSync) sel._ssSync();
}
let _hsrChapLoaded=false;
window.loadHsrChapterMeta=async function loadHsrChapterMeta(force=false){
 if(_hsrChapLoaded&&!force) return HSR_CHAP_META;
 _hsrChapLoaded=true;
 if(!sbClient) return HSR_CHAP_META;
 try{
  let res=await sbClient.from('v_hsr_chapter_counts').select('*');
  if(res.error) res=await sbClient.from('HSR_Chapter_Name').select('*');
  if(!res.error&&Array.isArray(res.data)&&res.data.length){
   res.data.forEach(r=>{
    const k=String(r.chapter_no||'').trim(); if(!k) return;
    const fb=HSR_CHAP_FALLBACK[k]||{};
    HSR_CHAP_META[k]={
     name:String(r.chapter_name||fb.name||`Chapter ${k}`).trim(),
     icon:fb.icon||'menu_book',
     count:+r.item_count||0
    };
   });
   if(!hsrRawResults.length) refreshHsrChapSelectOptions(null);
  }
 }catch(_){}
 return HSR_CHAP_META;
};
refreshHsrChapSelectOptions(null);
upgradeSearchableSelect($('hsrChapFilter'));
$('hsrChapFilter').addEventListener('change',()=>{
 const ch=$('hsrChapFilter').value;
 if(hsrDbMode==='hsr' && hsrRawResults.length){
  const terms=parseSearchTerms($('hsrQuery').value.trim());
  const base=terms.length>1?hsrRawResults.filter(x=>terms.every(t=>(x.item_no+' '+x.description).toLowerCase().includes(t.toLowerCase()))):hsrRawResults;
  hsrList=ch?base.filter(r=>((String(r.item_no||'').match(/^(\d+)\./)?.[1])||String(r.chapter||''))===ch):base;
  renderHsrResults();
  return;
 }
 $('btnHsrSearch').click();
});
let nsMode='direct', nsCompRows=[], nsIsLocked=false;
function findProjectsUsingNsCode(code){
 const c=String(code||'').trim().toLowerCase(); if(!c) return [];
 const used=[];
 (PROJECTS||[]).forEach(pr=>{
  let hit=false;
  (pr.estimate?.components||[]).forEach(mc=>(mc.subs||[]).forEach(sc=>(sc.items||[]).forEach(it=>{
   if(it.isNs && String(it.code||'').trim().toLowerCase()===c) hit=true;
  })));
  (pr.bill?.items||[]).forEach(bi=>{
   if(bi.isNs && String(bi.code||'').trim().toLowerCase()===c) hit=true;
  });
  if(hit) used.push(pr.meta?.work||'Untitled Project');
 });
 return used;
}
function setNsModalLocked(locked, usedProjects=[]){
 nsIsLocked=!!locked;
 if($('nsLockBanner')){
  $('nsLockBanner').style.display=usedProjects.length?'flex':'none';
  if(usedProjects.length){
   const names=usedProjects.slice(0,2).map(n=>esc(n)).join(', ')+(usedProjects.length>2?` +${usedProjects.length-2} more`:'');
   $('nsLockMsg').innerHTML=nsIsLocked
    ?`<b>Locked — Referenced in ${usedProjects.length} project(s)</b> (${names}). Unlock carefully before modifying.`
    :`<b>Unlocked for Editing</b> — Changes will save to NS Library (referenced in ${usedProjects.length} project(s)).`;
   if($('btnNsUnlock')) $('btnNsUnlock').textContent=nsIsLocked?'Unlock Editing':'Re-Lock';
  }
 }
 ['nsCat','nsSource','nsDesc','nsUnit','nsDate','nsDept','nsDistrict','nsBlock','nsBrand','nsWaterPct','nsOhPct','nsCessPct','nsGstPct','nsExcludeNested','nsHsrCodeInp'].forEach(id=>{
  if($(id)) $(id).disabled=nsIsLocked;
 });
 $('nsScopeToggle')?.querySelectorAll('button').forEach(b=>b.disabled=nsIsLocked);
 if($('nsRate')) $('nsRate').disabled=nsIsLocked;
 ['btnNsAddRes','btnNsAddHsr','btnAddNsItem'].forEach(id=>{if($(id))$(id).disabled=nsIsLocked;});
 $('nsBuilderBody')?.querySelectorAll('input,select,button').forEach(el=>el.disabled=nsIsLocked);
}
$('btnNsUnlock')?.addEventListener('click',()=>{setNsModalLocked(!nsIsLocked, findProjectsUsingNsCode($('nsCode')?.value));});
let nsFormulaMode='cpwd';
function calcNsAnalysis(){
 let resAmt=0, hsrAmt=0;
 nsCompRows.forEach(r=>{const amt=(+r.qty||0)*(+r.rate||0); if(r.kind==='HSR')hsrAmt+=amt; else resAmt+=amt;});
 const W=resAmt+hsrAmt, A=hsrAmt;
 const excl=$('nsExcludeNested')?$('nsExcludeNested').checked:true;
 const waterPct=+$('nsWaterPct')?.value||0, ohPct=+$('nsOhPct')?.value||0, cessPct=+$('nsCessPct')?.value||0, gstPct=+$('nsGstPct')?.value||0;
 const baseW=excl?Math.max(0,W-A):W;
 const waterAmt=baseW*(waterPct/100), X=W+waterAmt;
 const baseX=excl?Math.max(0,X-A):X;
 let Y=X, Z=X, ohAmt=0, cessAmt=0, gstAmt=0, finalRate=X;
 if(nsFormulaMode==='hsr2021'){
  const effGst=Math.abs(gstPct-13.7)<1e-6?(13.5/0.985):gstPct;
  gstAmt=baseX*(effGst/100); Y=X+gstAmt;
  const baseY=excl?Math.max(0,Y-A):Y;
  ohAmt=baseY*(ohPct/100); Z=Y+ohAmt;
  const baseZ=excl?Math.max(0,Z-A):Z;
  cessAmt=baseZ*(cessPct/100);
  finalRate=Math.round(Z+cessAmt);
 } else {
  ohAmt=baseX*(ohPct/100); Y=X+ohAmt;
  const baseY=excl?Math.max(0,Y-A):Y;
  cessAmt=baseY*(cessPct/100); Z=Y+cessAmt;
  const baseZ=excl?Math.max(0,Z-A):Z;
  gstAmt=baseZ*(gstPct/100);
  finalRate=Math.round((Z+gstAmt)*100)/100;
 }
 if($('nsBuilderSummary')){
  const tag=excl&&A>0?' <span class="pill pill-gray" style="font-size:9.5px;padding:0 5px;">on (· - A)</span>':'';
  $('nsBuilderSummary').innerHTML=`<div style="display:grid;grid-template-columns:1fr auto;gap:2px 10px;line-height:1.45;">
   <span>Direct Cost <b>(W)</b> <span class="mu">(Res ₹${f2(resAmt)} + HSR A: ₹${f2(A)})</span></span><span class="r"><b>₹${f2(W)}</b></span>
   <span>+ Water Charges (${waterPct}%)${tag} → <b>(X)</b></span><span class="r">₹${f2(waterAmt)} → <b>₹${f2(X)}</b></span>
   ${nsFormulaMode==='hsr2021'
    ?`<span>+ GST Factor (${gstPct}%)${tag} → <b>(Y)</b></span><span class="r">₹${f2(gstAmt)} → <b>₹${f2(Y)}</b></span>
      <span>+ CP&amp;OH (${ohPct}%)${tag} → <b>(Z)</b></span><span class="r">₹${f2(ohAmt)} → <b>₹${f2(Z)}</b></span>
      <span>+ Labour Cess (${cessPct}%)${tag}</span><span class="r">₹${f2(cessAmt)}</span>`
    :`<span>+ CPOH (${ohPct}%)${tag} → <b>(Y)</b></span><span class="r">₹${f2(ohAmt)} → <b>₹${f2(Y)}</b></span>
      <span>+ Labour Cess (${cessPct}%)${tag} → <b>(Z)</b></span><span class="r">₹${f2(cessAmt)} → <b>₹${f2(Z)}</b></span>
      ${gstPct?`<span>+ GST (${gstPct}%)${tag}</span><span class="r">₹${f2(gstAmt)}</span>`:''}`}
   <span style="border-top:1px solid var(--border);padding-top:3px;color:var(--primary);font-weight:700;">Final Analyzed Rate</span><span class="r" style="border-top:1px solid var(--border);padding-top:3px;color:var(--primary);font-weight:700;font-size:12.5px;">₹${f2(finalRate)}</span>
  </div>`;
 }
 if(nsMode==='builder') $('nsRate').value=finalRate.toFixed(2);
 return {mode:nsFormulaMode,resAmt,hsrAmt:A,W,waterPct,waterAmt,X,ohPct,ohAmt,Y,cessPct,cessAmt,Z,gstPct,gstAmt,excl,finalRate};
}
function renderNsBuilder(){
 $('nsBuilderBody').innerHTML=nsCompRows.map((r,i)=>`<tr>
  <td><select data-nsi="${i}" data-nsf="kind" style="padding:2px 4px;font-size:11px;" ${nsIsLocked?'disabled':''}><option ${r.kind==='Material'?'selected':''}>Material</option><option ${r.kind==='Labour'?'selected':''}>Labour</option><option ${r.kind==='Machinery'?'selected':''}>Machinery</option><option ${r.kind==='HSR'?'selected':''}>HSR</option></select></td>
  <td><input data-nsi="${i}" data-nsf="name" value="${esc(r.name)}" placeholder="Resource / Item name" style="padding:2px 5px;font-size:11.5px;" ${nsIsLocked?'disabled':''}></td>
  <td><input data-nsi="${i}" data-nsf="unit" value="${esc(r.unit)}" placeholder="Unit" style="padding:2px 5px;font-size:11.5px;" ${nsIsLocked?'disabled':''}></td>
  <td class="r"><input type="number" step="0.001" data-nsi="${i}" data-nsf="qty" value="${r.qty}" style="text-align:right;padding:2px 5px;font-size:11.5px;" ${nsIsLocked?'disabled':''}></td>
  <td class="r"><input type="number" step="0.01" data-nsi="${i}" data-nsf="rate" value="${r.rate}" style="text-align:right;padding:2px 5px;font-size:11.5px;" ${nsIsLocked?'disabled':''}></td>
  <td class="r mono"><b>₹${f2((+r.qty||0)*(+r.rate||0))}</b></td>
  <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" ${nsIsLocked?'disabled':''} onclick="nsCompRows.splice(${i},1);renderNsBuilder();">×</button></td>
 </tr>`).join('')||'<tr><td colspan="7" class="c mu">Add Material/Labour/Machinery resources or Nested HSR items to build DAR.</td></tr>';
 calcNsAnalysis();
}
function setNsMode(m){
 nsMode=m;
 $('nsModeToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.nsmode===m));
 $('nsBuilderBox').style.display=m==='builder'?'block':'none';
 if($('btnNsPrintDar')) $('btnNsPrintDar').style.display=m==='builder'?'inline-flex':'none';
 $('nsRate').readOnly=(m==='builder');
 $('nsRate').style.background=(m==='builder')?'var(--surface-2)':'';
 if(m==='builder') renderNsBuilder();
}
$('nsModeToggle').onclick=e=>{if(nsIsLocked)return;const b=e.target.closest('[data-nsmode]');if(b)setNsMode(b.dataset.nsmode);};
$('nsFormulaToggle')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-nsfmode]'); if(!b||nsIsLocked)return;
 nsFormulaMode=b.dataset.nsfmode;
 $('nsFormulaToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 if(nsFormulaMode==='hsr2021'){
  $('nsWaterPct').value=0.5; $('nsGstPct').value=13.7; $('nsOhPct').value=12.5; $('nsCessPct').value=1.0;
 } else {
  $('nsWaterPct').value=1; $('nsOhPct').value=15; $('nsCessPct').value=1; $('nsGstPct').value=0;
 }
 calcNsAnalysis();
});
$('btnNsOpenArStudio')?.addEventListener('click',()=>{
 const rows=nsCompRows.map(r=>({kind:r.kind||'Material',code:r.hsrCode||'',name:r.name||'',unit:r.unit||'Unit',qty:+r.qty||0,rate:+r.rate||0}));
 $('nsCreateModal')?.classList.remove('open');
 if(typeof openArStudioWithSheet==='function'){
  const numV=(id,d)=>{const raw=$(id)?.value; return (raw!==undefined&&raw!==''&&!Number.isNaN(+raw))?+raw:d;};
  openArStudioWithSheet({code:$('nsCode')?.value||'',desc:$('nsDesc')?.value||'',unit:$('nsUnit')?.value||'Cum',baseQty:1,mode:nsFormulaMode,waterPct:numV('nsWaterPct',0.5),gstPct:numV('nsGstPct',13.7),cpohPct:numV('nsOhPct',12.5),cessPct:numV('nsCessPct',1),district:$('nsDistrict')?.value||'',block:$('nsBlock')?.value||'',brand:$('nsBrand')?.value||'',rows});
 }
 switchView('ar-studio');
});
$('nsBuilderBody').oninput=e=>{const t=e.target;if(t.dataset.nsi===undefined)return;const r=nsCompRows[+t.dataset.nsi];r[t.dataset.nsf]=t.type==='number'?(+t.value||0):t.value;if(t.dataset.nsf==='qty'||t.dataset.nsf==='rate'){t.closest('tr').children[5].innerHTML='<b>₹'+f2((+r.qty||0)*(+r.rate||0))+'</b>';calcNsAnalysis();}};
$('nsBuilderBody').onchange=e=>{const t=e.target;if(t.dataset.nsi!==undefined&&t.dataset.nsf==='kind'){nsCompRows[+t.dataset.nsi].kind=t.value;calcNsAnalysis();}};
['nsWaterPct','nsOhPct','nsCessPct','nsGstPct','nsExcludeNested'].forEach(id=>{if($(id))$(id).oninput=calcNsAnalysis;});
$('btnNsPrintDar')?.addEventListener('click',()=>{
 const a=calcNsAnalysis(), code=$('nsCode').value||'NS', desc=$('nsDesc').value||'Non-Schedule Item', unit=$('nsUnit').value||'Unit';
 const compRows=nsCompRows.map((r,i)=>`<tr><td class="c">${i+1}</td><td>${esc(r.kind)}</td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${f3(r.qty)}</td><td class="r mono">₹${f2(r.rate)}</td><td class="r mono"><b>₹${f2((+r.qty||0)*(+r.rate||0))}</b></td></tr>`).join('')||'<tr><td colspan="7" class="c mu">No resources added</td></tr>';
 const darHtml=`<div style="margin-bottom:10px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;"><b>Item Code:</b> ${esc(code)} &nbsp;|&nbsp; <b>Unit:</b> ${esc(unit)} &nbsp;|&nbsp; <b>Source:</b> ${esc($('nsSource').value||'Local Market')}<div style="margin-top:4px;"><b>Description:</b> ${esc(desc)}</div></div>
 <table class="std"><thead><tr><th style="width:40px;">S.No</th><th style="width:80px;">Kind</th><th>Resource / HSR Component</th><th style="width:60px;">Unit</th><th class="r" style="width:74px;">Qty/Fac</th><th class="r" style="width:82px;">Rate (₹)</th><th class="r" style="width:90px;">Amount (₹)</th></tr></thead><tbody>${compRows}</tbody></table>
 <table class="std" style="max-width:520px;margin-left:auto;">
  <tbody>
   <tr><td>Material / Labour / Machinery Total</td><td class="r mono">₹ ${f2(a.resAmt)}</td></tr>
   <tr><td>Nested HSR Item(s) Total (A)</td><td class="r mono">₹ ${f2(a.hsrAmt)}</td></tr>
   <tr class="tot"><td>Direct Cost Total (W)</td><td class="r mono">₹ ${f2(a.W)}</td></tr>
   <tr><td>Add Water Charges @ ${a.waterPct}% ${a.excl?'on (W - A)':'on W'}</td><td class="r mono">₹ ${f2(a.waterAmt)}</td></tr>
   <tr class="tot"><td>Sub-Total (X)</td><td class="r mono">₹ ${f2(a.X)}</td></tr>
   <tr><td>Add CPOH @ ${a.ohPct}% ${a.excl?'on (X - A)':'on X'}</td><td class="r mono">₹ ${f2(a.ohAmt)}</td></tr>
   <tr class="tot"><td>Sub-Total (Y)</td><td class="r mono">₹ ${f2(a.Y)}</td></tr>
   <tr><td>Add Labour Cess @ ${a.cessPct}% ${a.excl?'on (Y - A)':'on Y'}</td><td class="r mono">₹ ${f2(a.cessAmt)}</td></tr>
   <tr class="tot"><td>Sub-Total (Z)</td><td class="r mono">₹ ${f2(a.Z)}</td></tr>
   ${a.gstPct?`<tr><td>Add GST @ ${a.gstPct}% ${a.excl?'on (Z - A)':'on Z'}</td><td class="r mono">₹ ${f2(a.gstAmt)}</td></tr>`:''}
   <tr class="gt"><td>Final Analyzed Rate per ${esc(unit)}</td><td class="r mono">₹ ${f2(a.finalRate)}</td></tr>
  </tbody>
 </table>`;
 printDocument(`DAR Analysis — ${code}`, darHtml);
});
$('btnNsAddRes').onclick=async()=>{
 let added=false;
 if(sbClient&&sbSession?.user){
  const q=prompt('Search Cloud MCD/LCD resource (leave blank for custom row):','Cement');
  if(q===null)return;
  if(q.trim()){
   try{
    const qSafe=q.trim();
    const [m,l,pmRes]=await Promise.all([
     sbClient.from('mcd').select('*').ilike('Item_Description','%'+qSafe+'%').limit(5),
     sbClient.from('lcd').select('*').ilike('Item_Description','%'+qSafe+'%').limit(5),
     sbClient.from('pmd').select('*').ilike('Item_Description','%'+qSafe+'%').limit(5).then(r=>r).catch(()=>({data:[]}))
    ]);
    const row=(m.data&&m.data[0])||(pmRes.data&&pmRes.data[0])||(l.data&&l.data[0]);
    if(row){
     const code=String(row.Item_No||row.item_no||'').toUpperCase();
     const kind=(m.data&&m.data[0])?'Material':(/^PM/i.test(code)||(pmRes.data&&pmRes.data[0])?'Machinery':'Labour');
     nsCompRows.push({kind,code,name:row.Item_Description||row.description||q,unit:row.Unit||row.unit||'Unit',qty:1,rate:+(row.Rate||row.rate||0)});
     added=true;
    }
   }catch(_){}
  }
 }
 if(!added) nsCompRows.push({kind:'Material',name:'Material / Labour Resource',unit:'Unit',qty:1,rate:0});
 renderNsBuilder();
};
$('btnNsAddHsr').onclick=async()=>{
 const code=$('nsHsrCodeInp').value.trim(); if(!code){toast('Enter an HSR code first');return;}
 const hit=await quickLookupItem(code);
 if(hit&&hit!=='OPEN_NS_PICKER'){
  const r=hit.rate!==undefined?+hit.rate:getHsrRate(hit);
  const hCode=hit.code||hit.item_no||code, hDesc=hit.desc||hit.description||'';
  nsCompRows.push({kind:'HSR',name:`${hCode} — ${String(hDesc).slice(0,70)}`,unit:hit.unit||'Unit',qty:1,rate:r,hsrCode:hCode});
  $('nsHsrCodeInp').value=''; renderNsBuilder();
 } else toast(`HSR "${code}" not found`);
};
function setNsScope(sc){
 const v=sc==='personal'?'personal':'shared';
 if($('nsScope')) $('nsScope').value=v;
 $('nsScopeToggle')?.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.nsscope===v));
 if($('nsScopeHint')) $('nsScopeHint').textContent=v==='personal'
  ?'Private to your account — synced to your profile, never published to shared NS_DB.'
  :'Shared with office / community NS_DB (with your District, Block & Brand metadata).';
 if(!window._nsEditingExisting && $('nsCode')) $('nsCode').value=getNextNsCode(v);
}
$('nsScopeToggle')?.addEventListener('click',e=>{
 if(nsIsLocked)return;
 const b=e.target.closest('[data-nsscope]');
 if(b) setNsScope(b.dataset.nsscope);
});
window.openNsCreateModal=(mi,si,existing=null,onSaveCb=null)=>{
 if(mi!==undefined) hsrCtx={mi,si};
 else if(!$('hsrModal')?.classList.contains('open')) hsrCtx=null;
 window._nsEditingExisting=!!existing;
 window._nsOnSaveCallback=typeof onSaveCb==='function'?onSaveCb:null;
 const initScope=existing?(existing.scope||(existing.fromCloud?'shared':'personal')):'shared';
 setNsScope(initScope);
 const code=existing?.item_no||getNextNsCode(initScope);
 $('nsDate').value=existing?.date||new Date().toISOString().slice(0,10);
 $('nsCode').value=code;
 if(!existing) syncNextNsCodeToInput();
 const pm=curProj()?.meta||{};
 $('nsCat').value=existing?.category||'';
 $('nsDesc').value=existing?.description||'';
 $('nsUnit').value=existing?.unit||'Sqm';
 $('nsRate').value=existing?.rate??0;
 $('nsSource').value=existing?.source||'Local Market';
 if($('nsDept')) $('nsDept').value=existing?.dept||(existing?'':(pm.dept||PREFS.dept||''));
 if($('nsDistrict')) $('nsDistrict').value=existing?.district||(existing?'':(pm.district||PREFS.district||''));
 if($('nsBlock')) $('nsBlock').value=existing?.block||(existing?'':(pm.tehsil||pm.loc||''));
 if($('nsBrand')) $('nsBrand').value=existing?.brand||'';
 nsCompRows=existing?.analysis?.rows?JSON.parse(JSON.stringify(existing.analysis.rows)):[];
 const usedIn=existing?.item_no?findProjectsUsingNsCode(existing.item_no):[];
 setNsModalLocked(usedIn.length>0, usedIn);
 if(existing?.analysis){
  nsFormulaMode=existing.analysis.mode==='hsr2021'?'hsr2021':'cpwd';
  $('nsFormulaToggle')?.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.nsfmode===nsFormulaMode));
  if($('nsWaterPct')) $('nsWaterPct').value=existing.analysis.waterPct??(nsFormulaMode==='hsr2021'?0.5:1);
  if($('nsOhPct')) $('nsOhPct').value=existing.analysis.ohPct??(nsFormulaMode==='hsr2021'?12.5:15);
  if($('nsCessPct')) $('nsCessPct').value=existing.analysis.cessPct??1;
  if($('nsGstPct')) $('nsGstPct').value=existing.analysis.gstPct??(nsFormulaMode==='hsr2021'?13.7:0);
  if($('nsExcludeNested')) $('nsExcludeNested').checked=existing.analysis.excl!==false;
  setNsMode('builder');
 } else {
  nsFormulaMode='cpwd';
  $('nsFormulaToggle')?.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.nsfmode==='cpwd'));
  if($('nsWaterPct')) $('nsWaterPct').value=1;
  if($('nsOhPct')) $('nsOhPct').value=15;
  if($('nsCessPct')) $('nsCessPct').value=1;
  if($('nsGstPct')) $('nsGstPct').value=0;
  if($('nsExcludeNested')) $('nsExcludeNested').checked=true;
  setNsMode('direct');
 }
 $('nsCreateModal').classList.add('open');
 if(!usedIn.length) setTimeout(()=>$('nsDesc').focus(),60);
};
$('btnOpenNsCreate').onclick=()=>openNsCreateModal();
let hsrNsScope='all', hsrNsDept='', hsrNsDist='', hsrNsBlock='', hsrNsBrand='', _hsrNsLastFocusId='';
function renderHsrNsFiltersBar(allNs){
 const el=$('hsrNsFilters'); if(!el)return;
 if(hsrDbMode!=='ns'){el.style.display='none';el.innerHTML='';return;}
 el.style.display='flex';
 const myEmail=(sbSession?.user?.email||'').toLowerCase();
 const cntAll=allNs.length;
 const cntMine=allNs.filter(x=>x.scope==='personal'||!x.fromCloud||(myEmail&&(x.createdBy||'').toLowerCase()===myEmail)).length;
 const uniq=arr=>[...new Set(arr.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const depts=uniq(allNs.map(x=>x.dept));
 const dists=uniq(allNs.filter(x=>!hsrNsDept||(x.dept||'').toLowerCase()===hsrNsDept.toLowerCase()).map(x=>x.district));
 const blocks=uniq(allNs.filter(x=>(!hsrNsDept||(x.dept||'').toLowerCase()===hsrNsDept.toLowerCase())&&(!hsrNsDist||(x.district||'').toLowerCase()===hsrNsDist.toLowerCase())).map(x=>x.block));
 const brands=uniq(allNs.map(x=>x.brand));
 const chip=(k,l,c)=>`<button type="button" class="f-chip ${hsrNsScope===k?'on':''}" data-hnscope="${k}">${l} (${c})</button>`;
 const opts=(arr,cur,allLbl)=>`<option value="">${allLbl}</option>`+arr.map(v=>`<option value="${esc(v)}" ${v.toLowerCase()===cur.toLowerCase()?'selected':''}>${esc(v)}</option>`).join('');
 const hasActive=hsrNsScope!=='all'||hsrNsDept||hsrNsDist||hsrNsBlock||hsrNsBrand;
 el.innerHTML=chip('all','All',cntAll)+chip('mine','My Items',cntMine)+
  `<select id="hsrNsDeptSel">${opts(depts,hsrNsDept,'All Departments')}</select>`+
  `<select id="hsrNsDistSel">${opts(dists,hsrNsDist,'All Districts')}</select>`+
  `<select id="hsrNsBlockSel">${opts(blocks,hsrNsBlock,'All Blocks/Tehsils')}</select>`+
  `<select id="hsrNsBrandSel">${opts(brands,hsrNsBrand,'All Brands')}</select>`+
  (hasActive?`<button type="button" class="btn btn-ghost btn-sm" id="btnHsrNsReset" style="padding:4px 9px;font-size:11px;">Reset</button>`:'');
 upgradeAllSelects(el);
 if(_hsrNsLastFocusId){
  const targetSel=$(_hsrNsLastFocusId);
  _hsrNsLastFocusId='';
  targetSel?._ssBtn?.focus();
 }
}
$('hsrNsFilters')?.addEventListener('click',e=>{
 const sc=e.target.closest('[data-hnscope]');
 if(sc){hsrNsScope=sc.dataset.hnscope;$('btnHsrSearch').click();return;}
 if(e.target.closest('#btnHsrNsReset')){hsrNsScope='all';hsrNsDept='';hsrNsDist='';hsrNsBlock='';hsrNsBrand='';$('btnHsrSearch').click();}
});
$('hsrNsFilters')?.addEventListener('change',e=>{
 const id=e.target.id;
 if(id==='hsrNsDeptSel'){hsrNsDept=e.target.value;hsrNsDist='';hsrNsBlock='';}
 else if(id==='hsrNsDistSel'){hsrNsDist=e.target.value;hsrNsBlock='';}
 else if(id==='hsrNsBlockSel'){hsrNsBlock=e.target.value;}
 else if(id==='hsrNsBrandSel'){hsrNsBrand=e.target.value;}
 else return;
 _hsrNsLastFocusId=id;
 $('btnHsrSearch').click();
});
window.openHsrPicker=(mi,si,mode='hsr')=>{
 hsrCtx={mi,si};hsrDbMode=mode;hsrTray=[];hsrRawResults=[];hsrLastRpcKey=null;hsrNsScope='all';hsrNsDept='';hsrNsDist='';hsrNsBlock='';hsrNsBrand='';syncHsrDbUI();
 if(mode==='hsr'){ loadHsrChapterMeta(); refreshHsrChapSelectOptions(null); }
 if(mode==='ns') $('btnHsrSearch').click(); else renderHsrResults();
 renderTray();$('hsrModal').classList.add('open');
};
$('hsrQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('btnHsrSearch').click();}});
function syncHsrDbUI(){
 $('hsrDbToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.db===hsrDbMode));
 if($('hsrChapFilter')._ssWrap)$('hsrChapFilter')._ssWrap.style.display=hsrDbMode==='hsr'?'':'none';
 else $('hsrChapFilter').style.display=hsrDbMode==='hsr'?'':'none';
 if($('hsrNsFilters')) $('hsrNsFilters').style.display=hsrDbMode==='ns'?'flex':'none';
 $('hsrQuery').placeholder=hsrDbMode==='hsr'?'Search code or phrase (use ; to combine, e.g. concrete ; M25)...':'Search NS items, district, block, brand (use ; for multiple)...';
}
$('hsrDbToggle').onclick=e=>{const b=e.target.closest('[data-db]');if(!b)return;hsrDbMode=b.dataset.db;syncHsrDbUI();$('btnHsrSearch').click();};
const getHsrRate=r=>parseHsrNum(r.through_rate)||parseHsrNum(r.rate)||parseHsrNum(r.labour)||parseHsrNum(r.labour_rate)||parseHsrNum(r.material)||parseHsrNum(r.material_rate)||parseHsrNum(r.machinery)||parseHsrNum(r.machinery_rate)||parseHsrNum(r.km_1)||parseHsrNum(r.carriage_cost)||0;
function parseSearchTerms(q){
 const s=String(q||'').trim();
 if(!s) return [];
 return [...new Set(s.split(/\s*;\s*/).map(t=>t.trim()).filter(Boolean))];
}
function hlText(txt, terms){
 let s=esc(txt||'');
 terms.forEach(t=>{
  const safe=t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  if(safe) s=s.replace(new RegExp(`(${safe})`,'gi'),'<mark class="hl">$1</mark>');
 });
 return s;
}
const HSR_SHORT_RATE_LBL={
 'Through Rate':'Through',
 'Labour Rate':'Lab',
 'Material Rate':'Mat',
 'Machinery Rate':'Mach',
 'Beyond 5km up to 10km per KM':'5–10km',
 'Beyond 10km up to 20km per KM':'10–20km',
 'Beyond 20km per adl. KM':'>20km',
 'Cost of carriage including loading, unloading & stacking for first 50 metres':'1st 50m',
 'Every additional lead of 50m or part thereof beyond1st 50 m up to 9 such additional lead':'+50m'
};
function buildModalRateChips(r){
 const rates=extractHsrRates(r);
 const chips=Object.entries(rates).map(([k,v])=>{
  const short=HSR_SHORT_RATE_LBL[k]||k;
  const cls=(k==='Through Rate'||k==='Rate')?'pill-blue':(k==='Labour Rate'?'pill-green':(k==='Machinery Rate'?'pill-amber':'pill-gray'));
  return `<span class="pill ${cls}" title="${esc(k)}" style="font-size:10.5px;padding:2px 6px;margin:1px;"><b>${esc(short)}:</b> ₹${f2(v)}</span>`;
 });
 const facVal=parseHsrNum(r.factor_instr);
 if(r.factor_instr!=null&&String(r.factor_instr).trim()!==''&&facVal>0&&Math.abs(facVal-1)>1e-6){
  chips.push(`<span class="pill pill-amber" style="font-size:10.5px;padding:2px 6px;margin:1px;"><b>Factor:</b> ${esc(r.factor_instr)}</span>`);
 }
 const premVal=parseHsrNum(r.premium_pct);
 if(r.premium_pct!=null&&String(r.premium_pct).trim()!==''&&Math.abs(premVal)>1e-6){
  chips.push(`<span class="pill pill-amber" style="font-size:10.5px;padding:2px 6px;margin:1px;"><b>Prem %:</b> ${esc(r.premium_pct)}</span>`);
 }
 return chips.join('')||'—';
}
function sortHsrList(list, q){
 const qLow=(q||'').trim().toLowerCase();
 return [...list].sort((a,b)=>{
  if(qLow){
   const ap=String(a.item_no||'').toLowerCase().startsWith(qLow)?0:1;
   const bp=String(b.item_no||'').toLowerCase().startsWith(qLow)?0:1;
   if(ap!==bp)return ap-bp;
  }
  const c=compareItemNo(a.item_no,b.item_no);
  return c!==0?c:(getSourcePriority(b.source)-getSourcePriority(a.source));
 });
}
function wordLcs(a, b){
 const m=a.length, n=b.length;
 const dp=Array.from({length:m+1},()=>new Uint16Array(n+1));
 for(let i=m-1;i>=0;i--){
  for(let j=n-1;j>=0;j--){
   dp[i][j]=a[i]===b[j]?(1+dp[i+1][j+1]):Math.max(dp[i+1][j],dp[i][j+1]);
  }
 }
 const res=[], matchedA=new Set();
 let i=0, j=0;
 while(i<m&&j<n){
  if(a[i]===b[j]){res.push(a[i]);matchedA.add(i);i++;j++;}
  else if(dp[i+1][j]>=dp[i][j+1]) i++;
  else j++;
 }
 return {words:res, matchedA};
}
function formatDescWithDiff(desc, siblingDescs, terms){
 const d=String(desc||'').trim();
 if(!Array.isArray(siblingDescs)||siblingDescs.length<2) return hlText(d,terms);
 const clean=siblingDescs.map(x=>String(x||'').trim()).filter(Boolean);
 if(clean.length<2) return hlText(d,terms);
 const toWords=s=>s.split(/\s+/).filter(Boolean).map(w=>w.toLowerCase());
 let common=toWords(clean[0]);
 for(let k=1;k<clean.length;k++){
  common=wordLcs(common, toWords(clean[k])).words;
  if(common.length<4) return hlText(d,terms);
 }
 const tokens=d.split(/(\s+)/);
 const myWords=[];
 tokens.forEach((tok,ti)=>{if(tok && !/^\s+$/.test(tok)) myWords.push({ti,low:tok.toLowerCase()});});
 if(!myWords.length || common.length/myWords.length < 0.35) return hlText(d,terms);
 const {matchedA}=wordLcs(myWords.map(x=>x.low), common);
 const isTokCommon=new Set();
 myWords.forEach((w,wi)=>{if(matchedA.has(wi)) isTokCommon.add(w.ti);});
 if(matchedA.size===myWords.length) return hlText(d,terms);
 let out='', diffBuf='';
 const flushDiff=()=>{
  if(diffBuf){
   out+=`<b style="color:#0f172a;text-decoration:underline;text-underline-offset:2px;">${hlText(diffBuf,terms)}</b>`;
   diffBuf='';
  }
 };
 tokens.forEach((tok,ti)=>{
  if(!tok) return;
  if(/^\s+$/.test(tok)){
   // Bridge spaces between two non-common words so differing phrases stay cleanly underlined together
   const prevWordDiff=(ti-1>=0 && !isTokCommon.has(ti-1));
   const nextWordDiff=(ti+1<tokens.length && !/^\s+$/.test(tokens[ti+1]) && !isTokCommon.has(ti+1));
   if(prevWordDiff && nextWordDiff && diffBuf){ diffBuf+=tok; }
   else { flushDiff(); out+=hlText(tok,terms); }
  }else if(isTokCommon.has(ti)){
   flushDiff();
   out+=hlText(tok,terms);
  }else{
   diffBuf+=tok;
  }
 });
 flushDiff();
 return out;
}
window.formatHsrDescWithDiff=formatDescWithDiff;
window.extractHsrRates=extractHsrRates;
function isInTray(r){return hsrTray.some(x=>x.item_no===r.item_no&&x.source===r.source);}
let hsrVersionsMap={};
function renderHsrCodeCell(it, terms){
 const vers=hsrVersionsMap[it.item_no]||[it];
 const verBadge=vers.length>1?` <span class="pill pill-blue" style="font-size:9.5px;padding:0 5px;">${vers.length} ver</span>`:'';
 const codeBtn=vers.length>1
  ? `<button type="button" style="background:none;border:none;padding:0;cursor:pointer;font-weight:700;color:var(--primary);text-decoration:underline;" onclick="event.stopPropagation();openHsrVersions('${esc(it.item_no)}')" title="Compare HSR 2021 & Amendments">${hlText(it.item_no,terms)}</button>${verBadge}`
  : `<b>${hlText(it.item_no,terms)}</b>`;
 const srcBadge=it.isNs
  ?((it.scope==='personal'||!it.fromCloud?'<span class="pill pill-green" style="font-size:9.5px;padding:1px 6px;">Personal</span>':'')
   +(it.brand?`<span class="pill pill-amber" style="font-size:9px;padding:1px 5px;">${esc(it.brand)}</span>`:''))
  :`<span class="pill ${getSourcePriority(it.source)>20210000?'pill-green':'pill-gray'}" style="font-size:9.5px;padding:1px 6px;">${esc(it.source||'HSR 2021')}</span>`;
 return `<td><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${codeBtn}</div>${srcBadge?`<div style="margin-top:2px;display:flex;gap:3px;flex-wrap:wrap;align-items:center;">${srcBadge}</div>`:''}</td>`;
}
window.previewHsrBreakup=async(code,source)=>{
 const item=(hsrVersionsMap[code]||[]).find(x=>(x.source||'HSR 2021')===source)||hsrList.find(x=>x.item_no===code);
 if(!item)return;
 $('hvTitle').textContent=`Rate Breakup — ${code} (${source})`;
 const rates=extractHsrRates(item);
 let extra='<div class="mu" style="margin-top:8px;">Sign in to load Labour / Material / Machinery breakup &amp; MCD/LCD recipes.</div>';
 if(sbClient&&sbSession?.user){
  extra='<div class="mu" style="margin-top:8px;">Loading Cloud breakup &amp; recipes...</div>';
  $('hvBody').innerHTML=`<p style="font-size:12.5px;">${esc(item.description)}</p><div class="bar">${buildModalRateChips(item)}</div>${extra}`;
  $('hsrVersionsModal').classList.add('open');
  try{
   const aorDb=typeof window.loadAorHsrDb==='function'?await window.loadAorHsrDb():new Map();
   const codeUp=String(code||'').trim().toUpperCase();
   const [bk,mf,lf]=await Promise.all([
    sbClient.rpc('get_hsr_item_breakup',{p_item_no:code,p_source:source}),
    (!aorDb.has(codeUp)?sbClient.from('mfd').select('*').ilike('hsr_item_code',code).limit(30):Promise.resolve({data:[]})),
    (!aorDb.has(codeUp)?sbClient.from('lfd').select('*').ilike('hsr_item_code',code).limit(30):Promise.resolve({data:[]}))
   ]);
   const row=bk.data&&bk.data[0];
   const bkHtml=row?`<div class="bar" style="margin:8px 0;">${row.labour>0?`<span class="pill pill-blue">Labour: ₹${f2(+row.labour)}</span>`:''}${row.material>0?`<span class="pill pill-green">Material: ₹${f2(+row.material)}</span>`:''}${row.machinery>0?`<span class="pill pill-amber">Machinery: ₹${f2(+row.machinery)}</span>`:''}</div>`:'';
   let recs=[], srcLbl='';
   if(aorDb.has(codeUp)&&typeof window.resolveAorFactorsTree==='function'){
    recs=window.resolveAorFactorsTree(codeUp,aorDb).map(r=>({t:r.kind,id:r.resId,f:r.factor}));
    srcLbl=' (Derived from AOR_HSR_DB)';
   } else {
    recs=[
     ...(mf.data||[]).map(r=>({t:'Material',id:r.material_id||r.res_id,f:r.factor})),
     ...(lf.data||[]).map(r=>{const rid=r.labour_id||r.res_id||'';return {t:/^PM/i.test(rid)?'Machinery':'Labour',id:rid,f:r.factor};})
    ];
    if(recs.length) srcLbl=' (Legacy MFD/LFD Fallback)';
   }
   const recHtml=recs.length?`<div class="mu" style="margin-top:8px;font-size:11px;">Resource Factors${srcLbl}</div><table class="std est-tbl" style="margin-top:4px;"><thead><tr><th>Category</th><th>Resource ID</th><th class="r">Factor</th></tr></thead><tbody>${recs.map(r=>`<tr><td>${esc(r.t)}</td><td class="mono">${esc(r.id)}</td><td class="r mono">${f3(+r.f||0)}</td></tr>`).join('')}</tbody></table>`:'<div class="mu" style="margin-top:6px;">No AOR or legacy MFD/LFD recipe rows for this code.</div>';
   $('hvBody').innerHTML=`<p style="font-size:12.5px;">${esc(item.description)}</p><div class="bar">${buildModalRateChips(item)}</div>${bkHtml}${recHtml}`;
  }catch(_){}
  return;
 }
 $('hvBody').innerHTML=`<p style="font-size:12.5px;">${esc(item.description)}</p><div class="bar">${buildModalRateChips(item)}</div>${extra}`;
 $('hsrVersionsModal').classList.add('open');
};
window.openHsrVersions=code=>{
 const vers=hsrVersionsMap[code]||[]; if(!vers.length)return;
 $('hvTitle').textContent=`Item ${code} — Version History (${vers.length})`;
 $('hvBody').innerHTML=`<table class="std est-tbl"><thead><tr><th style="width:150px;">Source</th><th style="width:65px;">Unit</th><th style="width:210px;">Rates</th><th>Description</th></tr></thead><tbody>`+
  vers.map((v,vi)=>`<tr><td><span class="pill ${getSourcePriority(v.source)>20210000?'pill-green':'pill-gray'}">${esc(v.source||'HSR 2021')}</span>${vi===0?' <span class="pill pill-blue" style="font-size:9.5px;">Latest</span>':''}</td><td>${esc(v.unit)}</td><td>${buildModalRateChips(v)}</td><td style="font-size:11.5px;line-height:1.38;">${esc(v.description)}</td></tr>`).join('')+`</tbody></table>`;
 $('hsrVersionsModal').classList.add('open');
};
function renderHsrResults(){
 const q=$('hsrQuery').value.trim(), terms=parseSearchTerms(q);
 const rawSorted=hsrDbMode==='hsr'?sortHsrList(hsrList, terms[0]||q):hsrList;
 hsrVersionsMap={};
 let sorted=[];
 if(hsrDbMode==='hsr'){
  rawSorted.forEach(r=>{
   const k=String(r.item_no||'');
   if(!hsrVersionsMap[k]){hsrVersionsMap[k]=[r]; sorted.push(r);}
   else hsrVersionsMap[k].push(r);
  });
 } else {
  sorted=rawSorted;
  sorted.forEach(r=>{hsrVersionsMap[r.item_no]=[r];});
 }
 hsrList=sorted;

 // Group sibling descriptions by parent code prefix solely to underline the non-common differences inline
 const sibMap=new Map();
 if(hsrDbMode==='hsr'){
  sorted.forEach(it=>{
   const segs=String(it.item_no||'').split('.');
   if(segs.length>=3){
    const pk=segs.slice(0,-1).join('.');
    if(!sibMap.has(pk)) sibMap.set(pk,[]);
    sibMap.get(pk).push(it.description||'');
   }
  });
 }

 const isNsMode=hsrDbMode==='ns';
 const rowsHtml=sorted.map((it, idx)=>{
  const sel=isInTray(it);
  const segs=String(it.item_no||'').split('.');
  const pk=segs.length>=3?segs.slice(0,-1).join('.'):'';
  const sibDescs=pk?(sibMap.get(pk)||[]):[];
  if(isNsMode){
   const nsRate=+(it.rate||getHsrRate(it)||0);
   return `<tr class="hsr-pick-row${sel?' is-selected':''}" data-hi="${idx}" title="Click row to select / deselect">
    ${renderHsrCodeCell(it,terms)}
    <td style="font-size:12px;line-height:1.45;color:var(--text);">${hlText(it.description,terms)}</td>
    <td style="font-size:11.5px;">${esc(it.dept||'—')}</td>
    <td style="font-size:11.5px;">${esc(it.district||'—')}</td>
    <td style="font-size:11.5px;">${esc(it.block||'—')}</td>
    <td>${esc(it.unit)}</td>
    <td class="r"><b style="color:var(--primary);white-space:nowrap;">₹${f2(nsRate)}</b></td>
   </tr>`;
  }
  return `<tr class="hsr-pick-row${sel?' is-selected':''}" data-hi="${idx}" title="Click row to select / deselect">
   ${renderHsrCodeCell(it,terms)}
   <td style="font-size:12px;line-height:1.45;color:var(--text);">${formatDescWithDiff(it.description,sibDescs,terms)}</td>
   <td>${esc(it.unit)}</td>
   <td>${buildModalRateChips(it)}</td>
  </tr>`;
 });

 $('hsrResults').innerHTML=isNsMode
  ?`<table class="std est-tbl"><thead><tr><th style="width:95px;">Code</th><th>Description</th><th style="width:110px;">Department</th><th style="width:105px;">District</th><th style="width:115px;">Block / Tehsil</th><th style="width:60px;">Unit</th><th class="r" style="width:95px;">Rate</th></tr></thead><tbody>`+
   (rowsHtml.join('')||'<tr><td colspan="7" class="mu c" style="padding:18px;">No Non-Schedule items match the selected filters.</td></tr>')+'</tbody></table>'
  :`<table class="std est-tbl"><thead><tr><th style="width:155px;">Code &amp; Source</th><th>Description</th><th style="width:64px;">Unit</th><th style="width:205px;">Rates</th></tr></thead><tbody>`+
   (rowsHtml.join('')||'<tr><td colspan="4" class="mu c" style="padding:18px;">Pick a Chapter or search an HSR code / keyword.</td></tr>')+'</tbody></table>';
}
$('hsrResults').onclick=e=>{
 if(e.target.closest('button')) return;
 const tr=e.target.closest('.hsr-pick-row'); if(!tr) return;
 const idx=+tr.dataset.hi, r=hsrList[idx]; if(!r) return;
 if(isInTray(r)){
  hsrTray=hsrTray.filter(x=>!(x.item_no===r.item_no&&x.source===r.source));
  tr.classList.remove('is-selected');
 }else{
  hsrTray.push(r);
  tr.classList.add('is-selected');
 }
 renderTray();
};
window.addToTray=i=>{const r=hsrList[i];if(!r)return;if(!hsrTray.some(x=>x.item_no===r.item_no&&x.source===r.source))hsrTray.push(r);renderTray();};
let trayOpenIdx=null;
window.toggleTrayDesc=i=>{trayOpenIdx=(trayOpenIdx===i?null:i);renderTray();};
function renderTray(){
 $('trayCount').textContent=hsrTray.length;
 $('hsrTray').innerHTML=hsrTray.map((r,i)=>`<div style="display:inline-flex; align-items:center; gap:5px; padding:3px 9px; background:#fff; border:1px solid var(--border); border-radius:99px; font-size:11.5px;" title="${esc(r.description)}">
  <b>${esc(r.item_no)}</b>
  <button type="button" class="btn btn-danger btn-sm" style="padding:0 5px; border-radius:99px; line-height:1.3;" onclick="hsrTray.splice(${i},1);renderTray();renderHsrResults();">×</button>
 </div>`).join('')||'<span class="mu" style="font-size:11.5px;">Click any row below to select items into your tray.</span>';
}
async function hydrateHsrSearchRates(rows){
 if(!sbClient||!sbSession?.user||!Array.isArray(rows)||!rows.length) return;
 const codes=[...new Set(rows.map(r=>String(r.item_no||'').trim()).filter(Boolean))].slice(0,120);
 if(!codes.length) return;
 let hydrated=false;
 try{
  const {data,error}=await sbClient.from('HSR_DB').select('*').in('Item_No',codes);
  if(!error&&Array.isArray(data)&&data.length){
   const byKey=new Map();
   data.forEach(d=>{
    const c=String(d.Item_No||d.item_no||'').trim(), s=String(d.Source||d.source||'HSR 2021').trim();
    byKey.set(c+'|'+s, d);
    if(!byKey.has(c)) byKey.set(c, d);
   });
   rows.forEach(r=>{
    const c=String(r.item_no||'').trim(), s=String(r.source||'HSR 2021').trim();
    const full=byKey.get(c+'|'+s)||byKey.get(c);
    if(!full) return;
    hydrated=true;
    Object.keys(full).forEach(k=>{
     if(full[k]!==undefined && full[k]!==null && String(full[k]).trim()!=='' && (r[k]===undefined || r[k]===null || String(r[k]).trim()==='')) r[k]=full[k];
    });
   });
  }
 }catch(_){}
 // Fallback: populate Labour / Material / Machinery via get_hsr_item_breakup for rows still missing component rates
 const needBk=rows.filter(r=>!hydrated || (!parseHsrNum(r.labour??r.Labour) && !parseHsrNum(r.material??r.Material) && !parseHsrNum(r.machinery??r.Machinery))).slice(0,30);
 if(needBk.length){
  await Promise.all(needBk.map(async r=>{
   try{
    const {data}=await sbClient.rpc('get_hsr_item_breakup',{p_item_no:r.item_no,p_source:r.source||'HSR 2021'});
    const b=data&&data[0];
    if(b){
     if(+b.labour>0 && !parseHsrNum(r.labour)) r.labour=+b.labour;
     if(+b.material>0 && !parseHsrNum(r.material)) r.material=+b.material;
     if(+b.machinery>0 && !parseHsrNum(r.machinery)) r.machinery=+b.machinery;
    }
   }catch(_){}
  }));
 }
}
$('btnHsrSearch').onclick=async()=>{
 const q=$('hsrQuery').value.trim(), ch=$('hsrChapFilter').value, terms=parseSearchTerms(q);
 if(hsrDbMode==='ns'){
  const allNs=await searchNsDatabase(q,terms);
  renderHsrNsFiltersBar(allNs);
  hsrList=await searchNsDatabase(q,terms,{scope:hsrNsScope,dept:hsrNsDept,district:hsrNsDist,block:hsrNsBlock,brand:hsrNsBrand});
  renderHsrResults(); return;
 }
 const rpcQ=terms[0]||q, codeChap=(!ch&&/^(\d+)\./.test(rpcQ))?rpcQ.match(/^(\d+)\./)[1]:ch;
 if(sbClient){
  try{
   const pages=rpcQ?[1,2,3]:(codeChap?[1,2,3]:[1]);
   const fetchChap=rpcQ?null:(codeChap?[codeChap]:null);
   const resps=await Promise.all(pages.map(pg=>sbClient.rpc('search_hsr_public_v2',{p_query:rpcQ,p_chapters:fetchChap,p_sources:null,p_page:pg})));
   const merged=[]; const seen=new Set();
   resps.forEach(({data,error})=>{if(!error&&Array.isArray(data))data.forEach(r=>{const k=r.item_no+'|'+(r.source||'');if(!seen.has(k)){seen.add(k);merged.push(r);}});});
   const termFiltered=terms.length>1?merged.filter(x=>terms.every(t=>(x.item_no+' '+x.description).toLowerCase().includes(t.toLowerCase()))):merged;
   hsrRawResults=termFiltered;
   refreshHsrChapSelectOptions(hsrRawResults);
   hsrList=ch?termFiltered.filter(r=>((String(r.item_no||'').match(/^(\d+)\./)?.[1])||String(r.chapter||''))===ch):termFiltered;
   renderHsrResults();
   await hydrateHsrSearchRates(hsrList);
   renderHsrResults();
   return;
  }catch(_){}
 }
 hsrRawResults=[]; hsrList=[]; refreshHsrChapSelectOptions(null); renderHsrResults();
};
$('btnAddTrayToEst').onclick=()=>{
 const p=curProj(); if(!hsrTray.length)return;
 hsrTray.forEach(r=>{
  const isNs=!!r.isNs, rates=extractHsrRates(r), tmp={code:r.item_no,rates,isNs};
  const rtType=pickDefaultRateType(tmp), rt=rates[rtType]??getHsrRate(r);
  const fac=isNs?1:(parseHsrNum(r.factor_instr)||1), prm=isNs?0:(parseHsrNum(r.premium_pct)||0);
  const fRate=isNs?rt:calcFinalRate({baseRate:rt,factor:fac,premPct:prm});
  if(hsrCtx.mi<0){
   const tab=p.activeBillTab;
   const arr=tab==='dnit'?p.dnit.items:(tab==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
   const tgt=getBillDefaultTarget(p,arr);
   const targetObj={id:(tab==='dnit'?'di_':(tab==='variation'?'vi_':'bi_'))+Date.now()+'_'+Math.random(),code:r.item_no||'NS',isNs,desc:r.description,unit:r.unit,dnitQty:0,prevQty:0,propQty:0,rate:fRate,rateType:rtType,rateLocked:false,rateSource:isNs?(r.source||'NS'):(r.source||'HSR 2021'),pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[]};
   if(tab==='dnit') p.dnit.items.push(targetObj);
   else if(tab==='variation'&&p.variations?.[p.activeVarIdx||0]) p.variations[p.activeVarIdx||0].items.push(targetObj);
   else p.bill.items.push(targetObj);
  }
  else{
   const newIt={id:'it_'+Date.now()+'_'+Math.random(),code:r.item_no||'NS',source:isNs?(r.source||'NS Rate'):(r.source||'HSR 2021'),isNs,desc:r.description,unit:r.unit,rates,rateType:rtType,baseRate:rt,factor:fac,premPct:prm,rate:fRate,date:r.date||'',unitSys:PREFS.deUnit||'metric',meas:[]};
   p.estimate.components[hsrCtx.mi].subs[hsrCtx.si].items.push(newIt);
   fetchItemBreakup(newIt);
  }
 });
 $('hsrModal').classList.remove('open'); renderAll(); toast(`Added ${hsrTray.length} item(s)!`);
};
$('btnAddNsItem').onclick=async()=>{
 const p=curProj(), code=$('nsCode').value.trim()||getNextNsCode($('nsScope')?.value||'shared'), cat=$('nsCat').value.trim()||'Uncategorized', desc=$('nsDesc').value.trim(), unit=$('nsUnit').value.trim()||'Sqm', date=$('nsDate').value||new Date().toISOString().slice(0,10), source=$('nsSource').value.trim()||'Local Market';
 const scope=$('nsScope')?.value||'shared';
 const dept=$('nsDept')?.value.trim()||'', district=$('nsDistrict')?.value.trim()||'', block=$('nsBlock')?.value.trim()||'', brand=$('nsBrand')?.value.trim()||'';
 const createdBy=(sbSession?.user?.email||'').toLowerCase();
 const analysis=nsMode==='builder'?{...calcNsAnalysis(),rows:JSON.parse(JSON.stringify(nsCompRows))}:null;
 const rate=analysis?analysis.finalRate:(+$('nsRate').value||0);
 if(!desc){toast('Enter NS Item description');return;}
 const nsObj={item_no:code,category:cat,description:desc,unit,rate,date,source,dept,district,block,brand,scope,createdBy,isNs:true,fromCloud:scope==='shared',analysis};
 saveLocalNsLib(nsObj);
 if(scope==='shared' && sbClient){
  try{
   const corePayload={Unique_ID:code,Category:cat,Item_Description:desc,Unit:unit,Rate:rate,Source:source,Department:dept,District:district,Date_Item:date};
   const fullPayload={...corePayload,Block_Tehsil:block,Brand_Make:brand,Created_By:createdBy};
   let {error}=await sbClient.from('NS_DB').upsert(fullPayload,{onConflict:'Unique_ID'});
   if(error && (error.code==='PGRST204'||/column|schema cache|does not exist/i.test(error.message||''))){
    const fb=await sbClient.from('NS_DB').upsert(corePayload,{onConflict:'Unique_ID'});
    error=fb.error;
    if(error && /constraint|conflict/i.test(error.message||'')){
     const ins=await sbClient.from('NS_DB').insert(corePayload);
     error=ins.error;
    }
   } else if(error && /constraint|conflict/i.test(error.message||'')){
    const ins=await sbClient.from('NS_DB').insert(fullPayload);
    error=ins.error;
   }
   if(!error){window._nsDbLoadedAt=0;fetchCloudNsDb(true).catch(()=>{});}
  }catch(_){}
 }
 if(hsrCtx && hsrCtx.mi!=null && p){
  const addedNs={id:'it_'+Date.now(),code,source,dept,district,block,brand,scope,isNs:true,desc,unit,rates:{'NS Rate':rate},rateType:'NS Rate',baseRate:rate,factor:1,premPct:0,rate,date,unitSys:PREFS.deUnit||'metric',meas:[],analysis};
  if(hsrCtx.mi<0){
   const tab=p.activeBillTab;
   const arr=tab==='dnit'?p.dnit.items:(tab==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
   const tgt=getBillDefaultTarget(p,arr);
   const nsTarget={id:(tab==='dnit'?'di_':(tab==='variation'?'vi_':'bi_'))+Date.now(),code,isNs:true,desc,unit,dnitQty:0,prevQty:0,propQty:0,rate,rateType:'NS Rate',rateLocked:false,rateSource:source||'NS',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[],analysis};
   if(tab==='dnit') p.dnit.items.push(nsTarget);
   else if(tab==='variation'&&p.variations?.[p.activeVarIdx||0]) p.variations[p.activeVarIdx||0].items.push(nsTarget);
   else p.bill.items.push(nsTarget);
  }
  else if(p.estimate.components[hsrCtx.mi]?.subs?.[hsrCtx.si]) p.estimate.components[hsrCtx.mi].subs[hsrCtx.si].items.push(addedNs);
  toast(`Saved & added ${code}!`);
 } else {
  toast(scope==='personal'?`Saved ${code} to your Personal NS Library!`:`Saved ${code} to Cloud NS_DB!`);
 }
 $('nsDesc').value=''; $('nsCode').value=''; nsCompRows=[]; $('nsCreateModal').classList.remove('open');
 if(hsrCtx && hsrCtx.mi!=null && p) $('hsrModal').classList.remove('open');
 if(typeof window._nsOnSaveCallback==='function'){
  const cb=window._nsOnSaveCallback; window._nsOnSaveCallback=null;
  try{cb(nsObj);}catch(_){}
 }
 renderAll();
 if(ACTIVE_VIEW==='hsr' && typeof renderLibView==='function') renderLibView();
 if($('hsrModal')?.classList.contains('open') && hsrDbMode==='ns') $('btnHsrSearch').click();
};

// Formula Modal (Shared for RCE & DE Charges)
let tmScope='rce', tmIdx=-1, tmOp='+', tmMode='pct', tmAutoRun=false;
function getTmContext(){
 const p=curProj(), list=getScopeList(p,tmScope);
 if(tmScope==='rce'){const c=calcRce(p);return{list,taxInfo:c.taxInfo,vals:c.vals,baseKey:'A'};}
 const c=calcEst(p);
 return tmScope==='de_ns'?{list,taxInfo:c.nsTaxInfo,vals:c.nsVals,baseKey:'A2'}:{list,taxInfo:c.hsrTaxInfo,vals:c.hsrVals,baseKey:'A1'};
}
window.openTaxModal=(scope,idx)=>{
 tmScope=scope; tmIdx=idx; const ctx=getTmContext(), list=ctx.list;
 const isNew=idx<0, ch=isNew?{name:'New Charge',op:'+',mode:'pct',pct:1,autoRunning:true,expr:''}:list[idx];
 $('tmTitle').textContent=isNew?`Add ${scope==='de_ns'?'NS ':scope==='de_hsr'?'HSR ':''}Charge / Tax`:`Edit ${scope==='de_ns'?'NS ':scope==='de_hsr'?'HSR ':''}Charge / Tax`;
 $('tmName').value=ch.name; tmOp=ch.op||'+'; tmMode=ch.mode||'pct'; tmAutoRun=!!ch.autoRunning; $('tmVal').value=ch.pct??'';
 const showSlab=scope==='rce'&&(ch.autoSlab||ch.id==='cont'||/conting/i.test(ch.name||''));
 if($('tmSlabWrap')){
  $('tmSlabWrap').style.display=showSlab?'flex':'none';
  $('tmAutoSlabChk').checked=!!ch.autoSlab;
  $('tmSlabFloorChk').checked=ch.useSlabFloor!==false;
  $('tmSlabFloorWrap').style.display=$('tmAutoSlabChk').checked?'inline-flex':'none';
 }
 const prev=[ctx.baseKey];
 if(scope==='rce') prev.push('BLDG');
 for(let j=0;j<(isNew?list.length:idx);j++) if(list[j].on&&ctx.taxInfo[j]?.letter) prev.push(ctx.taxInfo[j].letter);
 $('tmExpr').value=tmAutoRun?prev.filter(x=>x!=='BLDG').join(' + '):(ch.expr||ctx.baseKey);
 $('tmVarBtns').innerHTML=prev.map(l=>`<button type="button" class="f-chip" data-tmins="${l}">${l==='A1'?'A1 (HSR)':l==='A2'?'A2 (NS)':l==='A'?'A (Sub-total)':l==='BLDG'?'BLDG (Building Cost)':l}</button>`).join('');
 syncTmUI(); $('taxModal').classList.add('open');
};
function syncTmUI(){
 $('tmOpToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.tmop===tmOp));
 $('tmModeToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.tmmode===tmMode));
 $('tmFormulaWrap').style.display=tmMode==='pct'?'block':'none'; $('tmAllPrevBtn').classList.toggle('on',tmAutoRun);
 const useAutoSlab=$('tmSlabWrap')?.style.display!=='none'&&$('tmAutoSlabChk')?.checked&&tmMode==='pct'&&$('tmVal').value==='';
 if($('tmSlabFloorWrap')) $('tmSlabFloorWrap').style.display=($('tmAutoSlabChk')?.checked&&tmMode==='pct')?'inline-flex':'none';
 const ctx=getTmContext(), val=+$('tmVal').value||0;
 if(tmMode==='ls') $('tmPreview').textContent=`Result: ${tmOp==='-'?'-':''}₹${f2(val)} (Lump Sum)`;
 else{
  const ex=$('tmExpr').value.trim()||ctx.baseKey, ba=evalExpr(ex,ctx.vals);
  if(useAutoSlab){
   const [pc,mn]=ba<=1e7?[1,0]:ba<=5e7?[.75,1e5]:ba<=2e8?[.5,3.75e5]:[.25,1e6];
   const pctAmt=ba*pc/100, useFl=$('tmSlabFloorChk')?.checked!==false, flHit=useFl&&mn>0&&pctAmt<mn, fin=flHit?mn:pctAmt;
   $('tmPreview').textContent=`Base (${ex}) = ₹${f2(ba)} → Slab ${pc}% = ₹${f2(pctAmt)}${flHit?` (PWD Min Floor ₹${f2(mn)})`:''} → ${tmOp==='-'?'-':''}₹${f2(fin)}`;
  } else {
   $('tmPreview').textContent=`Base (${ex}) = ₹${f2(ba)} → ${val}% = ${tmOp==='-'?'-':''}₹${f2(ba*val/100)}`;
  }
 }
}
$('tmAutoSlabChk')?.addEventListener('change',syncTmUI);
$('tmSlabFloorChk')?.addEventListener('change',syncTmUI);
$('tmOpToggle').onclick=e=>{const b=e.target.closest('[data-tmop]');if(b){tmOp=b.dataset.tmop;syncTmUI();}};
$('tmModeToggle').onclick=e=>{const b=e.target.closest('[data-tmmode]');if(b){tmMode=b.dataset.tmmode;syncTmUI();}};
$('tmVal').oninput=syncTmUI; $('tmExpr').oninput=()=>{tmAutoRun=false;syncTmUI();};
$('taxModal').addEventListener('click',e=>{const b=e.target.closest('[data-tmins]');if(!b)return;tmAutoRun=false;const i=$('tmExpr'),t=b.dataset.tmins;i.value=(i.value&&!/[\s(]$/.test(i.value)&&!/^[+\-*/)\s]/.test(t))?(i.value+' + '+t):(i.value+t);syncTmUI();});
$('tmBackBtn').onclick=()=>{tmAutoRun=false;$('tmExpr').value=$('tmExpr').value.slice(0,-1);syncTmUI();};
$('tmClearBtn').onclick=()=>{tmAutoRun=false;$('tmExpr').value='';syncTmUI();};
$('tmAllPrevBtn').onclick=()=>{tmAutoRun=true;const ctx=getTmContext(),prev=[ctx.baseKey];for(let j=0;j<(tmIdx<0?ctx.list.length:tmIdx);j++)if(ctx.list[j].on&&ctx.taxInfo[j]?.letter)prev.push(ctx.taxInfo[j].letter);$('tmExpr').value=prev.join(' + ');syncTmUI();};
$('tmSaveBtn').onclick=()=>{
 const ctx=getTmContext(), list=ctx.list;
 const useAuto=tmScope==='rce'&&($('tmSlabWrap')?.style.display!=='none'?!!$('tmAutoSlabChk')?.checked:(tmIdx>=0?!!list[tmIdx].autoSlab:false));
 const obj={id:tmIdx>=0?list[tmIdx].id:('c_'+Date.now()),on:true,name:$('tmName').value.trim()||'Charge',op:tmOp,mode:tmMode,pct:$('tmVal').value===''?'':+$('tmVal').value,expr:$('tmExpr').value.trim()||ctx.baseKey,autoRunning:tmAutoRun,autoSlab:useAuto,useSlabFloor:$('tmSlabFloorChk')?$('tmSlabFloorChk').checked:true};
 if(tmIdx>=0)list[tmIdx]=obj; else list.push(obj);
 $('taxModal').classList.remove('open'); renderAll();
};

// Categorized Preferences Tabs
$('prefTabBar').onclick=e=>{
 const b=e.target.closest('[data-ptab]'); if(!b)return;
 $('prefTabBar').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
 document.querySelectorAll('.ptab-pane').forEach(p=>p.style.display=p.id==='ptab-'+b.dataset.ptab?'grid':'none');
};
function renderProfile(){
 const nsCnt=getLocalNsLib().length;
 let libCnt=0; try{libCnt=Object.keys(JSON.parse(localStorage.getItem('cm_rate_libraries')||'{}')).length;}catch(_){}
 const user=sbSession?.user, meta=user?.user_metadata||{}, email=user?.email;
 const fullName=(PREFS.firstName||PREFS.lastName)?`${PREFS.firstName||''} ${PREFS.lastName||''}`.trim():(meta.full_name||meta.name||(email?email.split('@')[0]:'Guest Engineer'));
 const parts=fullName.split(' ');
 if(!PREFS.firstName&&parts[0]) PREFS.firstName=parts[0];
 if(!PREFS.lastName&&parts.length>1) PREFS.lastName=parts.slice(1).join(' ');
 const avatar=meta.avatar_url||meta.picture||'';
 const initials=fullName.split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase()||'CE';
 const phone=PREFS.phone||user?.phone||'Not set';
 const subStatus=email?'Active (Beta)':'Guest Mode';
 if($('profIdentityWrap')){
  $('profIdentityWrap').innerHTML=`
   ${avatar?`<img src="${esc(avatar)}" alt="Avatar" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--primary-border);">`:`<div style="width:52px;height:52px;border-radius:50%;background:var(--primary-soft);color:var(--primary);font-weight:700;font-size:18px;display:flex;align-items:center;justify-content:center;border:2px solid var(--primary-border);flex-shrink:0;">${esc(initials)}</div>`}
   <div style="min-width:0; flex:1;">
    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><strong style="font-size:14px;">${esc(fullName)}</strong><span class="pill ${email?'pill-green':'pill-gray'}" style="font-size:10.5px;">${subStatus}</span></div>
    <div class="mu" style="font-size:12px;">${esc(email||'Local Workspace (Sign in via Portal for Cloud Sync)')}</div>
    <div class="mu" style="font-size:11.5px; margin-top:2px;">Phone: <b>${esc(phone)}</b></div>
   </div>`;
 }
 if($('pfFirstName')) $('pfFirstName').value=PREFS.firstName||'';
 if($('pfLastName')) $('pfLastName').value=PREFS.lastName||'';
 if($('pfPhone')) $('pfPhone').value=PREFS.phone||'';
 if($('profPlanWrap')){
  const started=user?.created_at?fmtDMY(user.created_at.slice(0,10)):'—';
  const planNm=email?'CivilMate Pro (Beta Access)':'Free Local Workspace';
  $('profPlanWrap').innerHTML=`
   <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
    <div><span class="mu">Plan:</span> <b>${planNm}</b></div>
    <div><span class="mu">Status:</span> <span class="pill ${email?'pill-green':'pill-amber'}" style="font-size:10.5px;">${email?'Active':'Local Only'}</span></div>
    <div><span class="mu">Started:</span> <b>${started}</b></div>
    <div><span class="mu">Trial / Cycle:</span> <b>${email?'Open Beta (Unlimited)':'N/A'}</b></div>
   </div>`;
 }
 if($('profUsagePills')){
  const rceCnt=PROJECTS.filter(x=>x.rce&&x.rce.items&&x.rce.items.length).length;
  const deCnt=PROJECTS.filter(x=>x.estimate&&x.estimate.components&&x.estimate.components.some(mc=>mc.subs.some(sc=>sc.items.length))).length;
  const billCnt=PROJECTS.filter(x=>x.bill&&x.bill.items&&x.bill.items.length).length;
  const box=(lbl,val,cls)=>`<div style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2);"><div class="mu" style="font-size:10.5px;">${lbl}</div><div style="font-size:16px;font-weight:700;color:${cls};">${val}</div></div>`;
  $('profUsagePills').innerHTML=box('Projects',PROJECTS.length,'var(--primary)')+box('Rough Cost Est.',rceCnt,'#0f766e')+box('Detailed Est.',deCnt,'#1d4ed8')+box('Bills',billCnt,'#7c3aed')+box('NS Items',nsCnt,'#b45309')+box('Rate Libraries',libCnt,'var(--text)');
 }
 if($('pfOrgType')) $('pfOrgType').value=PREFS.orgType||'Government';
 if($('pfDesignation')) $('pfDesignation').value=PREFS.designation||'';
 $('pfDept').value=PREFS.dept||'';$('pfCircle').value=PREFS.circle||'';$('pfDivision').value=PREFS.division||'';$('pfSubdiv').value=PREFS.subdiv||'';$('pfOffice').value=PREFS.office||'';$('pfArea').value=PREFS.area||'rural';
 $('pfRceGst').value=PREFS.rceGst??5.35;$('pfPsz').value=PREFS.psz||'A4';$('pfSig1d').value=PREFS.sig1d||'';$('pfSig2d').value=PREFS.sig2d||'';$('pfSig3d').value=PREFS.sig3d||'';
 $('pfDeUnit').value=PREFS.deUnit||'metric';$('pfDeCont').value=PREFS.deCont??1;$('pfDeDept').value=PREFS.deDept??1;$('pfDeGst').value=PREFS.deGst??18;
 $('pfBillTend').value=PREFS.billTend??0;$('pfBillSd').value=PREFS.billSd??5;$('pfBillIt').value=PREFS.billIt??2;$('pfBillLc').value=PREFS.billLc??1;$('pfBillTds').value=PREFS.billTds??2;$('pfBillCoop').value=PREFS.billCoop??1;
}
$('btnEditProfileInfo').onclick=()=>{$('profEditWrap').style.display=$('profEditWrap').style.display==='none'?'block':'none';};
$('btnCancelProfileInfo').onclick=()=>{$('profEditWrap').style.display='none';};
$('btnSaveProfileInfo').onclick=async()=>{
 PREFS.firstName=$('pfFirstName').value.trim();
 PREFS.lastName=$('pfLastName').value.trim();
 PREFS.phone=$('pfPhone').value.trim();
 localStorage.setItem('cm_prefs',JSON.stringify(PREFS));
 if(sbClient&&sbSession?.user?.email){
  try{await sbClient.auth.updateUser({data:{full_name:(PREFS.firstName+' '+PREFS.lastName).trim(),phone:PREFS.phone}});}catch(_){}
  try{await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});}catch(_){}
 }
 $('profEditWrap').style.display='none'; renderProfile(); toast('Profile details saved!');
};

// Live Input Delegation
document.addEventListener('input',e=>{
 const t=e.target, p=curProj(); if(!p)return;
 if(t.dataset.rcei!==undefined){
  const it=p.rce.items[+t.dataset.rcei], f=t.dataset.rcef;
  it[f]=t.type==='checkbox'?!!t.checked:(t.type==='number'&&t.value!==''?+t.value:t.value);
  if(f==='cat'){
   const c=PAR_CIVIL.find(x=>x.id===t.value);
   if(c){
    it.pk=c.ei||'';
    delete it.applyAll; delete it.applyGf;
    if(c.k==='ls'){it.n=1;it.q=1;it.u='ls';}
    else if(c.k==='l'){if(it.u!=='rmt'&&it.u!=='rft')it.u='rmt';}
    else if(c.k==='b'||c.k==='a'){if(it.u!=='sqm'&&it.u!=='sft')it.u='sqm';}
    else it.u='unit';
    if(it.pk) it.el={ei:{on:true,q:'',r:''},...(it.el||{})}; else it.el=it.el||{};
   }
   renderRce(); saveProjectsLocal(); renderProjects();
  }
  else if(f==='pk'){
   it.el=t.value?{ei:{on:true,q:'',r:''},...(it.el||{})}:(it.el||{});
   it.eiOpen=!!t.value;
   renderRce(); saveProjectsLocal(); renderProjects();
  }
  else if(f==='u'){renderRce(); saveProjectsLocal(); renderProjects();}
  else {updateRceComputedOnly();}
 }
 else if(t.dataset.cscope!==undefined){
  const sc=t.dataset.cscope, cidx=+t.dataset.cidx, cf=t.dataset.cf;
  const l=getScopeList(p,sc), ch=l[cidx];
  ch[cf]=cf==='on'?t.checked:(t.value===''?'':+t.value);
  renderAll();
  if(cf==='pct'){const el=document.querySelector(`[data-cscope="${sc}"][data-cidx="${cidx}"][data-cf="pct"]`);if(el)el.focus();}
 }
 else if(t.dataset.mci!==undefined&&t.dataset.sci!==undefined) p.estimate.components[+t.dataset.mci].subs[+t.dataset.sci].name=t.value;
 else if(t.dataset.mci!==undefined) p.estimate.components[+t.dataset.mci].name=t.value;
 else if(t.dataset.est!==undefined){
  const estKey=t.dataset.est, ef=t.dataset.ef, [mi,si,ii]=estKey.split(',').map(Number), it=p.estimate.components[mi].subs[si].items[ii];
  if(ef==='rateType'){
   it.rateType=t.value;
   it.baseRate=(it.rates&&it.rates[t.value]!=null)?it.rates[t.value]:0;
   if(!it.isNs && ['Labour Rate','Material Rate','Machinery Rate'].includes(t.value) && !(it.rates&&it.rates[t.value]>0)){
    if(sbClient && sbSession?.user){ fetchItemBreakup(it,false); }
    else { toast('Sign in to fetch Labour/Material/Machinery breakup rates'); setAuthGateView('login'); }
   }
  } else it[ef]=t.value===''?'':+t.value;
  it.rate=calcFinalRate(it); renderEstimate();
  if(t.tagName!=='SELECT'){const el=document.querySelector(`[data-est="${estKey}"][data-ef="${ef}"]`);if(el)el.focus();}
 }
 else if(t.dataset.bi!==undefined){
  const bi=t.dataset.bi, bf=t.dataset.bf;
  let val=+t.value||0;
  if(bf==='pctPayable') val=Math.max(0,Math.min(100,val));
  p.bill.items[+bi][bf]=val;
  renderBill(); saveProjectsLocal();
  const nx=document.querySelector(`[data-bi="${bi}"][data-bf="${bf}"]`);
  if(nx){nx.focus();try{const len=String(nx.value).length;nx.setSelectionRange(len,len);}catch(_){}}
 }
 else if(t.dataset.billf!==undefined){
  const bf=t.dataset.billf;
  p.bill[bf]=+t.value||0;
  renderBill(); saveProjectsLocal();
  const nx=document.querySelector(`[data-billf="${bf}"]`);
  if(nx){nx.focus();try{const len=String(nx.value).length;nx.setSelectionRange(len,len);}catch(_){}}
 }
});
document.addEventListener('change',e=>{
 const t=e.target, p=curProj(); if(!p)return;
 if(t.dataset.quickqty!==undefined){
  const [mi,si,ii]=t.dataset.quickqty.split(',').map(Number), it=p.estimate.components[mi].subs[si].items[ii];
  const ms=it.meas||[], canQuickQty=ms.length===0||(ms.length===1&&!ms[0].linkId&&!ms[0].desc&&(+ms[0].no===1)&&ms[0].l===''&&ms[0].b===''&&ms[0].h===''&&ms[0].direct!=='');
  if(!canQuickQty){renderEstimate();return;}
  const val=+t.value||0;
  it.linkId=''; it.meas=[{desc:'',no:1,l:'',b:'',h:'',direct:val}];
  renderAll();
 }
});
document.addEventListener('keydown',async e=>{
 if(e.key!=='Enter')return;
 const t=e.target, p=curProj(); if(!p)return;
 if(t.dataset.quickqty!==undefined){e.preventDefault();t.blur();return;}
 if(t.dataset.newitem!==undefined){
  e.preventDefault(); const [mi,si]=t.dataset.newitem.split(',').map(Number);
  const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6'; t.placeholder='Searching HSR...';
  let item=null;
  try{item=await quickLookupItem(t.value);}finally{t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
  if(item==='OPEN_NS_PICKER'){openNsCreateModal(mi,si);return;}
  if(!item){toast('Item not found. Try + Add HSR / NS');t.focus();return;}
  p.estimate.components[mi].subs[si].items.push(item);
  pendingNewItemFocus={mi,si};
  renderAll(); toast(`Added ${item.code}`);
  setTimeout(()=>{const nxt=document.querySelector(`[data-newitem="${mi},${si}"]`);if(nxt){nxt.focus();nxt.scrollIntoView({block:'nearest'});}pendingNewItemFocus=null;},80);
 } else if(t.dataset.itemcode!==undefined){
  e.preventDefault(); const [mi,si,ii]=t.dataset.itemcode.split(',').map(Number);
  const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6';
  let item=null;
  try{item=await quickLookupItem(t.value);}finally{t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
  if(item==='OPEN_NS_PICKER'){openNsCreateModal(mi,si);return;}
  if(!item){toast('Item not found');t.focus();return;}
  const old=p.estimate.components[mi].subs[si].items[ii];
  item.meas=old.meas||[]; item.unitSys=old.unitSys||'metric';
  p.estimate.components[mi].subs[si].items[ii]=item; renderAll(); toast(`Updated to ${item.code}`);
 } else if(t.dataset.billnewitem!==undefined){
  e.preventDefault();
  const mode=t.dataset.billnewitem;
  const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6'; t.placeholder='Searching HSR...';
  let item=null;
  try{item=await quickLookupItem(t.value);}finally{t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
  if(item==='OPEN_NS_PICKER'){openNsCreateModal(-1,-1);return;}
  if(!item){toast('Item not found. Try + Add Item');t.focus();return;}
  const arr=mode==='dnit'?p.dnit.items:(mode==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
  const tgt=getBillDefaultTarget(p,arr);
  const newRow={id:(mode==='dnit'?'di_':(mode==='variation'?'vi_':'bi_'))+Date.now()+'_'+Math.random(),code:item.code||'NS',isNs:!!item.isNs,desc:item.desc,unit:item.unit,dnitQty:0,prevQty:0,propQty:0,rate:item.rate||0,rateType:item.isNs?'NS Rate':(item.rateType||'Through Rate'),rateLocked:false,rateSource:item.source||'HSR 2021',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[]};
  if(mode==='dnit') p.dnit.items.push(newRow);
  else if(mode==='variation'&&p.variations?.[p.activeVarIdx||0]) p.variations[p.activeVarIdx||0].items.push(newRow);
  else p.bill.items.push(newRow);
  pendingBillNewItemFocus=true;
  saveProjectsLocal(); renderAll(); toast(`Added ${newRow.code}`);
 }
});
['rceStoreys','rceFire','rceHeight','rceDepth','rceSbc','rcePhBase','rceRaft','rcePile','rceSulph','rceHeavy'].forEach(id=>{if($(id))$(id).oninput=()=>{const e=curProj().rce.ext;e.storeys=+$('rceStoreys').value||1;e.fire=$('rceFire').value;e.height=+$('rceHeight').value||3.6;e.depth=+$('rceDepth').value||1.2;e.sbc=+$('rceSbc').value||0;if($('rcePhBase'))e.phBase=$('rcePhBase').value||'base';e.raft=$('rceRaft').checked;e.pile=$('rcePile').checked;e.sulph=$('rceSulph').checked;e.heavy=$('rceHeavy').checked;if(id==='rceFire')syncSearchableSelect($('rceFire'));updateRceComputedOnly();};});
$('billTitleInput').oninput=()=>{const p=curProj();p.bill.title=$('billTitleInput').value;const ab=$('billTabsBar')?.querySelector('button.on[data-bidx] .tab-lbl');if(ab)ab.textContent=p.bill.title||'Bill';};
$('billTenderPct').oninput=()=>{curProj().bill.tenderPct=+$('billTenderPct').value||0;renderBill();saveProjectsLocal();};
$('billDateInput').oninput=()=>{curProj().bill.date=$('billDateInput').value;saveProjectsLocal();};
$('dnitTenderId')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.tenderId=$('dnitTenderId').value;saveProjectsLocal();}});
$('dnitAgency')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.agency=$('dnitAgency').value;saveProjectsLocal();}});
$('dnitTenderPct')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.tenderPct=+$('dnitTenderPct').value||0;renderBill();saveProjectsLocal();}});
$('dnitDateInput')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.date=$('dnitDateInput').value;saveProjectsLocal();}});
$('varTitleInput')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.title=$('varTitleInput').value;const ab=$('billTabsBar')?.querySelector('button.on[data-vidx] .tab-lbl');if(ab)ab.textContent=(v.title||'Variation')+(v.appliedToDnit?' ✓':'');saveProjectsLocal();}});
$('varAllotmentInput')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.allotmentNo=$('varAllotmentInput').value;saveProjectsLocal();}});
$('varTenderPct')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.tenderPct=+$('varTenderPct').value||0;renderBill();saveProjectsLocal();}});
$('varDateInput')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.date=$('varDateInput').value;saveProjectsLocal();}});

// Cloud & Unified Auth Gate Init
let sbClient=null, sbSession=null, sbUserProfile=null;
const ADMIN_EMAILS=['civilmateindia@gmail.com'];
function setAuthGateView(mode){
 const ov=$('authGateOverlay'); if(!ov)return;
 if(!mode){
  if(!ov.classList.contains('open')) return;
  ov.classList.add('exiting');
  setTimeout(()=>{ov.classList.remove('open','exiting');},320);
  return;
 }
 ov.classList.remove('exiting');
 ov.classList.add('open');
 if($('authGateLoading')) $('authGateLoading').style.display=mode==='loading'?'block':'none';
 $('authGateLogin').style.display=mode==='login'?'block':'none';
 $('authGateOnboarding').style.display=mode==='onboarding'?'block':'none';
 $('authGateBlocked').style.display=mode==='blocked'?'block':'none';
 if(mode==='onboarding') setObStep(1);
}
function showGateAlert(type,title,body,markInputs=false){
 const box=$('gateAuthMsg'); if(!box)return;
 box.className='auth-alert show is-'+type;
 $('gateAuthMsgIcon').textContent=type==='success'?'mark_email_read':(type==='info'?'info':'error_outline');
 $('gateAuthMsgTitle').textContent=title||'';
 $('gateAuthMsgTitle').style.display=title?'block':'none';
 $('gateAuthMsgBody').innerHTML=body||'';
 if(markInputs){
  $('gateEmail')?.classList.add('input-error');
  $('gatePass')?.classList.add('input-error');
  const card=$('authGateLogin');
  if(card){card.classList.remove('auth-shake'); void card.offsetWidth; card.classList.add('auth-shake');}
 }
}
function clearGateAlert(){
 const box=$('gateAuthMsg');
 if(box) box.className='auth-alert';
 $('gateEmail')?.classList.remove('input-error');
 $('gatePass')?.classList.remove('input-error');
}
function setObStep(step){
 const s1=$('obStep1'), s2=$('obStep2'), s3=$('obStep3');
 const p1=$('obPill1'), p2=$('obPill2'), p3=$('obPill3'), fill=$('obStepFill');
 if(!s1||!s2||!s3)return;
 s1.style.display=step===1?'block':'none';
 s2.style.display=step===2?'block':'none';
 s3.style.display=step===3?'block':'none';
 p1.className='ob-step-pill '+(step===1?'active':'done');
 p2.className='ob-step-pill '+(step===2?'active':(step>2?'done':''));
 p3.className='ob-step-pill '+(step===3?'active':'');
 if(fill) fill.style.width=step===1?'33%':(step===2?'68%':'100%');
}
window.openOnboardingTour=()=>{
 const u=sbSession?.user, fn=(PREFS.firstName||(u?.user_metadata?.full_name||'').split(' ')[0]||'');
 const ln=(PREFS.lastName||(u?.user_metadata?.full_name||'').split(' ').slice(1).join(' ')||'');
 if($('obFirstName')) $('obFirstName').value=fn;
 if($('obLastName')) $('obLastName').value=ln;
 if($('obPhone')) $('obPhone').value=PREFS.phone||'';
 if($('obDesig')) $('obDesig').value=PREFS.designation||'';
 if($('obDept')) $('obDept').value=PREFS.dept||'';
 if($('obOffice')) $('obOffice').value=PREFS.office||'';
 if($('obDefUnit')) $('obDefUnit').value=PREFS.deUnit||'metric';
 if($('obDefArea')) $('obDefArea').value=PREFS.area||'rural';
 if($('obReqSheets')) $('obReqSheets').checked=false;
 const org=PREFS.orgType||'Government';
 if($('obOrgType')) $('obOrgType').value=org;
 $('obOrgChips')?.querySelectorAll('.ob-chip').forEach(c=>c.classList.toggle('on',c.dataset.org===org));
 setAuthGateView('onboarding');
};
function syncTopProfileUI(){
 const u=sbSession?.user, meta=u?.user_metadata||{}, email=(u?.email||'').toLowerCase().trim();
 const isAdmin=ADMIN_EMAILS.includes(email);
 const name=(PREFS.firstName||PREFS.lastName)?`${PREFS.firstName||''} ${PREFS.lastName||''}`.trim():(meta.full_name||meta.name||(email?email.split('@')[0]:'Guest Engineer'));
 const avatar=meta.avatar_url||meta.picture||'';
 const init=name.split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase()||'CE';
 if($('topProfileBtn')) $('topProfileBtn').innerHTML=avatar?`<img src="${esc(avatar)}" alt="Profile">`:esc(init);
 if($('ddProfName')) $('ddProfName').textContent=name;
 if($('ddProfEmail')) $('ddProfEmail').textContent=email||'Local Workspace';
 if($('ddProfRole')){
  const roleTxt=isAdmin?'Admin':(PREFS.designation||PREFS.dept||'');
  $('ddProfRole').textContent=roleTxt;
  $('ddProfRole').style.display=roleTxt?'inline-flex':'none';
 }
 if($('ddSignOutLbl')) $('ddSignOutLbl').textContent=email?'Sign Out':'Sign In';
 if($('ddAdminSection')) $('ddAdminSection').style.display=isAdmin?'block':'none';
 if($('ddAdminBtn')) $('ddAdminBtn').style.display=isAdmin?'flex':'none';
}
async function ensureUserProfile(user){
 if(!sbClient||!user)return null;
 const email=(user.email||'').toLowerCase().trim();
 try{
  const {data:existing}=await sbClient.from('user_profiles').select('*').or(email?`id.eq.${user.id},email.ilike.${email}`:`id.eq.${user.id}`).maybeSingle();
  if(existing) return existing;
  const displayName=user.user_metadata?.full_name||user.user_metadata?.name||(email?email.split('@')[0]:'Engineer');
  const {data:inserted}=await sbClient.from('user_profiles').insert([{id:user.id,email,full_name:displayName,status:ADMIN_EMAILS.includes(email)?'approved':'waitlisted',subscription_tier:'free'}]).select().maybeSingle();
  return inserted||null;
 }catch(_){return null;}
}
async function refreshAuthSession(){
 if(!sbClient)return;
 try{
  const sessRes=await Promise.race([sbClient.auth.getSession(),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),6000))]);
  sbSession=sessRes?.data?.session||null;
  if(sbSession?.user?.email){
   const u=sbSession.user;
   const isVerified=!!(u.email_confirmed_at||u.confirmed_at||u.app_metadata?.provider==='google');
   if(!isVerified){
    await sbClient.auth.signOut(); sbSession=null; sbUserProfile=null;
    setAuthGateView('login');
    showGateAlert('error','Email Verification Required','Please click the verification link sent to your inbox before signing in.',false);
    syncTopProfileUI(); return;
   }
   sbUserProfile=await ensureUserProfile(sbSession.user);
   const st=String(sbUserProfile?.status||'').toLowerCase(), acctSt=String(sbUserProfile?.account_status||'').toLowerCase();
   if(!ADMIN_EMAILS.includes(sbSession.user.email.toLowerCase()) && (st==='blocked'||acctSt==='blocked')){
    $('gateBlockedReason').innerHTML=`<strong>Account:</strong> ${esc(sbSession.user.email)}<br><strong>Reason:</strong> ${esc(sbUserProfile?.block_reason||'Suspended by administrator')}`;
    setAuthGateView('blocked'); syncTopProfileUI(); return;
   }
   if(LOADED_USER_ID!==u.id){
    await loadUserCloudData(u);
   }
   const onObActive=$('authGateOverlay')?.classList.contains('open') && $('authGateOnboarding')?.style.display==='block';
   const isNew=!sbUserProfile?.phone && !sbUserProfile?.department && !PREFS.phone && !PREFS.dept && !localStorage.getItem('cm_onboarded_'+sbSession.user.id);
   if(onObActive){
    // Keep active onboarding flow open until user finishes and clicks Launch My Dashboard
   } else if(isNew && !ADMIN_EMAILS.includes(sbSession.user.email.toLowerCase())){
    openOnboardingTour();
   } else {
    setAuthGateView(null);
   }
   const cp=curProj(); if(cp) cp.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>fetchItemBreakup(it))));
   if(typeof refreshHewpBadge==='function') refreshHewpBadge();
  } else {
   if(LOADED_USER_ID!==null){resetUserWorkspaceState();renderAll();}
   sbUserProfile=null;
   setAuthGateView('login');
  }
  syncTopProfileUI();
 }catch(_){if(!sbSession?.user)setAuthGateView('login');}
}
let authFocusTimer=null;
window.addEventListener('focus',()=>{clearTimeout(authFocusTimer);authFocusTimer=setTimeout(refreshAuthSession,300);});
let gateAuthMode='login';
function setGateAuthMode(m){
 gateAuthMode=m;
 $('gateAuthTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.gauth===m));
 $('btnGateEmailSubmit').textContent=m==='signup'?'Register & Continue':'Sign In';
 if($('gatePass')) $('gatePass').autocomplete=m==='signup'?'new-password':'current-password';
 clearGateAlert();
}
$('gateAuthTabs').onclick=e=>{const b=e.target.closest('[data-gauth]');if(b)setGateAuthMode(b.dataset.gauth);};
if(new URLSearchParams(location.search).get('mode')==='signup'||location.hash==='#signup') setGateAuthMode('signup');
['gateEmail','gatePass'].forEach(id=>$(id)?.addEventListener('input',clearGateAlert));
$('btnToggleGatePass').onclick=()=>{
 const inp=$('gatePass'), ic=$('btnToggleGatePass').querySelector('.material-icons');
 if(!inp)return;
 const show=inp.type==='password';
 inp.type=show?'text':'password';
 if(ic) ic.textContent=show?'visibility':'visibility_off';
 inp.focus();
};
$('btnGateGoogle').onclick=async()=>{
 if(!sbClient){toast('Supabase client unavailable');return;}
 const {error}=await sbClient.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.href.split('#')[0]}});
 if(error) showGateAlert('error','Google Sign-In Failed',esc(error.message),false);
};
async function handleGateEmailSubmit(e){
 if(e) e.preventDefault();
 if(!sbClient){toast('Supabase client unavailable');return;}
 const email=$('gateEmail').value.trim(), password=$('gatePass').value, btn=$('btnGateEmailSubmit');
 clearGateAlert();
 if(!email||!password){
  showGateAlert('error','Missing Credentials','Please enter both your email address and password to continue.',true);
  if(!email) $('gateEmail').focus(); else $('gatePass').focus();
  return;
 }
 if(gateAuthMode==='signup' && password.length<6){
  showGateAlert('error','Password Too Short','Please choose a password with at least 6 characters.',true);
  $('gatePass').focus();
  return;
 }
 const origLbl=btn.textContent;
 btn.disabled=true;
 btn.innerHTML=`<span style="width:14px;height:14px;border:2px solid rgba(255,255,255,0.4);border-top-color:#fff;border-radius:50%;display:inline-block;animation:cmSpin 0.7s linear infinite;"></span> ${gateAuthMode==='signup'?'Creating account...':'Signing in...'}`;
 try{
  if(gateAuthMode==='signup'){
   const {data,error}=await sbClient.auth.signUp({email,password,options:{emailRedirectTo:window.location.href.split('#')[0]}});
   if(error){showGateAlert('error','Registration Failed',esc(error.message),true);return;}
   if(!data?.user?.email_confirmed_at && !data?.user?.confirmed_at){
    if(data?.session) await sbClient.auth.signOut();
    showGateAlert('success','Verify Your Email Address',`We sent a confirmation link to <strong>${esc(email)}</strong>. Open your inbox, click the link, and return here to complete your quick setup.`,false);
    return;
   }
  } else {
   const {data,error}=await sbClient.auth.signInWithPassword({email,password});
   if(error){
    const friendly=/invalid login credentials/i.test(error.message)?'Incorrect email or password. Please double-check your details and try again.':esc(error.message);
    showGateAlert('error','Incorrect Login Credentials',friendly,true);
    return;
   }
   if(data?.user && !data.user.email_confirmed_at && !data.user.confirmed_at){
    await sbClient.auth.signOut();
    showGateAlert('error','Email Not Verified','Please click the verification link sent to your inbox before signing in.',false);
    return;
   }
  }
  await refreshAuthSession();
  if(sbSession?.user && !$('authGateOverlay').classList.contains('open')){switchView('projects');toast('Welcome back to CivilMate India!');}
 }finally{
  btn.disabled=false;
  btn.textContent=origLbl;
 }
}
$('gateEmailForm').onsubmit=handleGateEmailSubmit;

['obFirstName','obPhone'].forEach(id=>$(id)?.addEventListener('input',()=>{
 $(id).classList.remove('input-error');
 const er=$('obStep1Err'); if(er) er.className='auth-alert is-error';
}));
$('obOrgChips')?.addEventListener('click',e=>{
 const c=e.target.closest('.ob-chip'); if(!c)return;
 $('obOrgChips').querySelectorAll('.ob-chip').forEach(x=>x.classList.toggle('on',x===c));
 $('obOrgType').value=c.dataset.org||'Government';
});
$('obStep1').onsubmit=e=>{
 e.preventDefault();
 const fn=$('obFirstName').value.trim(), ph=$('obPhone').value.trim();
 const errBox=$('obStep1Err'), errBody=$('obStep1ErrBody');
 if(!fn||!ph){
  if(!fn) $('obFirstName').classList.add('input-error');
  if(!ph) $('obPhone').classList.add('input-error');
  if(errBox&&errBody){errBody.textContent='Please enter your First Name and Phone Number to personalize your workspace.';errBox.className='auth-alert show is-error';}
  if(!fn) $('obFirstName').focus(); else $('obPhone').focus();
  return;
 }
 setObStep(2);
};
$('btnObBack2')?.addEventListener('click',()=>setObStep(1));
$('btnObSave').onclick=async()=>{
 const fn=$('obFirstName').value.trim(), ln=$('obLastName').value.trim(), ph=$('obPhone').value.trim();
 const org=$('obOrgType').value||'Government', dept=$('obDept').value.trim(), desig=$('obDesig').value.trim(), off=$('obOffice').value.trim();
 const deUnit=$('obDefUnit')?.value||'metric', area=$('obDefArea')?.value||'rural', req=$('obReqSheets')?.checked;
 const btn=$('btnObSave');
 btn.disabled=true;
 btn.innerHTML='<span style="width:14px;height:14px;border:2px solid rgba(255,255,255,0.4);border-top-color:#fff;border-radius:50%;display:inline-block;animation:cmSpin 0.7s linear infinite;"></span> Personalizing...';
 PREFS={...PREFS,firstName:fn,lastName:ln,phone:ph,orgType:org,dept:dept||PREFS.dept,designation:desig,office:off,deUnit,area};
 if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_prefs',sbSession.user.id),JSON.stringify(PREFS));}catch(_){}
 if(sbClient&&sbSession?.user){
  localStorage.setItem('cm_onboarded_'+sbSession.user.id,'1');
  try{await sbClient.from('user_profiles').update({full_name:(fn+' '+ln).trim(),status:req?'waitlisted':'none'}).or(`id.eq.${sbSession.user.id},email.ilike.${sbSession.user.email}`);}catch(_){}
  try{await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});}catch(_){}
 }
 syncTopProfileUI();
 $('obWelcomeName').textContent=`Welcome aboard, ${fn||'Engineer'}!`;
 const metaParts=[desig,dept||org,off].filter(Boolean);
 $('obWelcomeMeta').textContent=metaParts.length?`${metaParts.join(' • ')} — Your workspace is configured and ready.`:'Your Haryana Estimation & Billing Workspace is personalized and ready.';
 btn.disabled=false;
 btn.innerHTML='Finish Setup <span class="material-icons" style="font-size:17px;">check_circle</span>';
 setObStep(3);
};
$('btnObEnterWorkspace').onclick=()=>{
 const fn=PREFS.firstName||'Engineer', dept=PREFS.dept||'CivilMate India';
 setAuthGateView(null);
 switchView('projects');
 const wb=$('dashWelcomeBanner');
 if(wb){
  if($('dashWelcomeTitle')) $('dashWelcomeTitle').textContent=`Welcome to your Dashboard, ${fn}!`;
  if($('dashWelcomeSub')) $('dashWelcomeSub').textContent=`Configured for ${dept} (${PREFS.deUnit==='imperial'?'Imperial':'Metric'} • ${PREFS.area==='urban'?'Urban':'Rural'}). Create a project or explore your workspace.`;
  wb.classList.add('show');
 }
};
$('btnGateBlockedSignOut').onclick=async()=>{resetUserWorkspaceState();if(sbClient)await sbClient.auth.signOut();sessionStorage.removeItem('cm_guest_mode');await refreshAuthSession();renderAll();};
$('topProfileBtn').onclick=e=>{e.stopPropagation();$('topProfileMenu').classList.toggle('open');};
window.closeProfMenu=()=>{$('topProfileMenu')?.classList.remove('open');};
document.addEventListener('click',e=>{if(!e.target.closest('.prof-menu-wrap'))closeProfMenu();});
$('ddSignOutBtn').onclick=async()=>{
 closeProfMenu();
 if(sbSession?.user){resetUserWorkspaceState();if(sbClient)await sbClient.auth.signOut();sessionStorage.removeItem('cm_guest_mode');await refreshAuthSession();renderAll();toast('Signed out');}
 else{sessionStorage.removeItem('cm_guest_mode');setAuthGateView('login');}
};
// (authPill removed from topbar — account status & sign out live in top-right profile menu)
$('btnLoginSubmit').onclick=async()=>{
 if(!sbClient){toast('Supabase client unavailable');return;}
 const email=$('loginEmail').value.trim(), password=$('loginPass').value;
 if(!email||!password){toast('Enter email and password');return;}
 const {error}=await sbClient.auth.signInWithPassword({email,password});
 if(error){toast(error.message);return;}
 await refreshAuthSession();
 $('loginModal').classList.remove('open');
 toast('Signed in successfully!');
};
$('btnSignOut').onclick=async()=>{
 if(!sbClient)return;
 resetUserWorkspaceState();
 await sbClient.auth.signOut();
 await refreshAuthSession();
 renderAll();
 $('loginModal').classList.remove('open');
 toast('Signed out');
};
let cloudSyncTimer=null, LAST_CLOUD_SYNC_TS=0;
window.setGlobalSyncStatus=function(state,detail){
 const pill=$('globalSyncPill'), ic=$('globalSyncIcon'), lbl=$('globalSyncLbl'), tm=$('globalSyncTime');
 if(!pill||!ic||!lbl||!tm) return;
 pill.classList.remove('is-synced','is-pending','is-syncing','is-offline','is-error');
 const cfg={
  synced:{cls:'is-synced',icon:'cloud_done',text:'Synced'},
  pending:{cls:'is-pending',icon:'schedule',text:'Saving…'},
  syncing:{cls:'is-syncing',icon:'sync',text:'Syncing…'},
  offline:{cls:'is-offline',icon:'cloud_off',text:'Offline'},
  error:{cls:'is-error',icon:'sync_problem',text:'Sync Error'}
 }[state]||{cls:'is-synced',icon:'cloud_done',text:'Synced'};
 pill.classList.add(cfg.cls);
 ic.textContent=cfg.icon;
 lbl.textContent=cfg.text;
 if(state==='synced'&&LAST_CLOUD_SYNC_TS){
  const tStr=new Date(LAST_CLOUD_SYNC_TS).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
  tm.textContent='• '+tStr;
 } else {
  tm.textContent='';
 }
 pill.title=(detail||cfg.text)+' — Click to sync now';
};
window.addEventListener('offline',()=>setGlobalSyncStatus('offline','Offline — changes saved locally'));
window.addEventListener('online',()=>{if(sbSession?.user?.email) syncProjectsToCloud(false); else setGlobalSyncStatus('offline','Sign in to sync');});

function saveProjectsLocal(){
 const uid=sbSession?.user?.id;
 if(!uid) return;
 try{
  localStorage.setItem(uKey('cm_projects_v1',uid),JSON.stringify(PROJECTS));
  localStorage.setItem(uKey('cm_projects_ts',uid),String(Date.now()));
 }catch(_){}
 if(sbClient&&sbSession?.user?.email&&navigator.onLine){
  setGlobalSyncStatus('pending','Unsaved edits queued for cloud sync...');
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer=setTimeout(()=>syncProjectsToCloud(false),1500);
 } else {
  setGlobalSyncStatus('offline',!navigator.onLine?'Offline — changes saved locally':'Sign in to sync to Cloud');
 }
}
async function deleteProjectFromCloud(projId){
 if(!sbClient||!sbSession?.user?.id)return;
 const uid=sbSession.user.id;
 setGlobalSyncStatus('syncing','Deleting project from Cloud...');
 try{
  await Promise.allSettled([
   sbClient.from('project_rce').delete().eq('user_id',uid).eq('project_id',projId),
   sbClient.from('project_estimates').delete().eq('user_id',uid).eq('project_id',projId),
   sbClient.from('project_bills').delete().eq('user_id',uid).eq('project_id',projId),
   sbClient.from('user_projects').delete().eq('user_id',uid).eq('id',projId)
  ]);
  LAST_CLOUD_SYNC_TS=Date.now();
  setGlobalSyncStatus('synced','All Projects synced to Cloud');
 }catch(e){
  setGlobalSyncStatus('error',e?.message||'Delete sync failed');
 }
}
async function syncProjectsToCloud(manual=false){
 if(!sbClient||!sbSession?.user?.email){
  setGlobalSyncStatus('offline','Sign in to sync to Cloud');
  if(manual){setAuthGateView('login');toast('Sign in to sync Project Folders to Cloud');}
  return;
 }
 if(!navigator.onLine){
  setGlobalSyncStatus('offline','Offline — changes saved locally');
  if(manual) toast('Offline — changes saved locally and will sync when back online');
  return;
 }
 setGlobalSyncStatus('syncing','Syncing all Projects, Estimates, Bills & Studios to Cloud...');
 try{
  const uid=sbSession.user.id, ts=Date.now(), nowIso=new Date(ts).toISOString();
  let usedTable=false, usedNormalized=false;
  if(uid && PROJECTS.length){
   // 1. Upsert project headers (meta) in user_projects (keeps full data only if child tables aren't created yet)
   const rceRows=PROJECTS.map(p=>({project_id:p.id,user_id:uid,data:p.rce||{},grand_total:+(calcRce(p).grand||0),updated_at:nowIso}));
   const estRows=PROJECTS.map(p=>({project_id:p.id,user_id:uid,data:p.estimate||{},grand_total:+(calcEst(p).grand||0),updated_at:nowIso}));
   const billRows=PROJECTS.map(p=>({project_id:p.id,user_id:uid,data:{bill:p.bill||{},bills:p.bills||null,activeBillIdx:p.activeBillIdx||0,dnit:p.dnit||null,variations:p.variations||[],activeVarIdx:p.activeVarIdx||0,activeBillTab:p.activeBillTab||'dnit'},net_total:+(calcBill(p).net||0),updated_at:nowIso}));
   // Ensure parent rows exist first for FK integrity
   const metaOnlyRows=PROJECTS.map(p=>({id:p.id,user_id:uid,user_email:sbSession.user.email,work_name:p.meta?.work||'Untitled Work',data:{id:p.id,meta:p.meta},updated_at:nowIso}));
   const {error:tblErr}=await sbClient.from('user_projects').upsert(metaOnlyRows,{onConflict:'user_id,id'});
   if(!tblErr){
    usedTable=true;
    const [rRes,eRes,bRes]=await Promise.all([
     sbClient.from('project_rce').upsert(rceRows,{onConflict:'user_id,project_id'}),
     sbClient.from('project_estimates').upsert(estRows,{onConflict:'user_id,project_id'}),
     sbClient.from('project_bills').upsert(billRows,{onConflict:'user_id,project_id'})
    ]);
    if(!rRes.error && !eRes.error && !bRes.error){
     usedNormalized=true;
    } else {
     // Fallback: child tables not created yet — store full project JSON in user_projects.data
     const fullRows=PROJECTS.map(p=>({id:p.id,user_id:uid,user_email:sbSession.user.email,work_name:p.meta?.work||'Untitled Work',data:p,updated_at:nowIso}));
     await sbClient.from('user_projects').upsert(fullRows,{onConflict:'user_id,id'});
    }
   }
  } else if(uid && !PROJECTS.length){
   const {error:tblErr}=await sbClient.from('user_projects').select('id').eq('user_id',uid).limit(1);
   if(!tblErr) usedTable=true;
  }
  let libs={}; try{libs=JSON.parse(localStorage.getItem(uKey('cm_rate_libraries',uid))||'{}');}catch(_){}
  PREFS={...PREFS,rateLibraries:libs,cloudProjects:usedTable?undefined:PROJECTS,cloudProjectsTs:ts};
  const {error}=await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});
  if(error && !usedTable) throw error;
  localStorage.setItem(uKey('cm_projects_ts',uid),String(ts));
  LAST_CLOUD_SYNC_TS=ts;
  setGlobalSyncStatus('synced',usedNormalized?'All Projects, RCE, Estimates & Bills synced to Cloud':'All Projects synced to Cloud');
  if(manual) toast(usedNormalized?'Synced to normalized Supabase tables (Projects, RCE, Estimates & Bills)!':(usedTable?'All Project Folders synced to Supabase!':'All Project Folders synced to Cloud!'));
 }catch(e){
  setGlobalSyncStatus('error',e?.message||'Cloud Sync failed');
  if(manual) toast('Cloud Sync failed: '+(e.message||'Try again'));
 }
}
$('btnCloudSyncProj').onclick=()=>syncProjectsToCloud(true);
if($('globalSyncPill')) $('globalSyncPill').onclick=()=>syncProjectsToCloud(true);
async function loadUserCloudData(user){
 if(!sbClient||!user?.id) return;
 setGlobalSyncStatus('syncing','Loading Projects & Rates from Cloud...');
 const uid=user.id;
 // Strictly reset in-memory state before loading this user's own data
 PROJECTS=[]; ACTIVE_ID=''; LAST_OPENED=null; PREFS={...DEFAULT_PREFS};
 // Clear any legacy unscoped keys so Account A can never bleed into Account B
 ['cm_projects_v1','cm_projects_ts','cm_prefs','cm_active_proj'].forEach(k=>{try{localStorage.removeItem(k);}catch(_){}});
 // Load this user's scoped local cache first
 try{
  const sp=JSON.parse(localStorage.getItem(uKey('cm_projects_v1',uid))||'null');
  if(Array.isArray(sp)) PROJECTS=sp.filter(x=>x&&x.id!=='proj_demo_1');
  const spr=JSON.parse(localStorage.getItem(uKey('cm_prefs',uid))||'null');
  if(spr&&typeof spr==='object') PREFS={...DEFAULT_PREFS,...spr};
  ACTIVE_ID=localStorage.getItem(uKey('cm_active_proj',uid))||'';
  LAST_OPENED=JSON.parse(localStorage.getItem(uKey('cm_last_opened',uid))||'null');
 }catch(_){}
 if(!PROJECTS.length && $('projectList')) $('projectList').innerHTML=renderSkeletonRows(3,'tiles');
 let loadedFromTable=false;
 try{
  const [pRes,rRes,eRes,bRes]=await Promise.all([
   sbClient.from('user_projects').select('id,work_name,data,updated_at').eq('user_id',uid).order('updated_at',{ascending:false}),
   sbClient.from('project_rce').select('project_id,data').eq('user_id',uid),
   sbClient.from('project_estimates').select('project_id,data').eq('user_id',uid),
   sbClient.from('project_bills').select('project_id,data').eq('user_id',uid)
  ]);
  if(!pRes.error && Array.isArray(pRes.data)){
   loadedFromTable=true;
   const rceMap=Object.fromEntries((!rRes.error&&Array.isArray(rRes.data)?rRes.data:[]).map(x=>[x.project_id,x.data]));
   const estMap=Object.fromEntries((!eRes.error&&Array.isArray(eRes.data)?eRes.data:[]).map(x=>[x.project_id,x.data]));
   const billMap=Object.fromEntries((!bRes.error&&Array.isArray(bRes.data)?bRes.data:[]).map(x=>[x.project_id,x.data]));
   PROJECTS=pRes.data.map(r=>{
    const base=r.data&&typeof r.data==='object'?{...r.data}:{id:r.id,meta:{work:r.work_name||'Untitled Work'}};
    base.id=base.id||r.id;
    if(rceMap[r.id]) base.rce=rceMap[r.id];
    if(estMap[r.id]) base.estimate=estMap[r.id];
    if(billMap[r.id]){
     const bd=billMap[r.id];
     if(bd.bill) base.bill=bd.bill;
     if(bd.bills) base.bills=bd.bills;
     if(bd.activeBillIdx!=null) base.activeBillIdx=bd.activeBillIdx;
     if(bd.dnit) base.dnit=bd.dnit;
     if(Array.isArray(bd.variations)) base.variations=bd.variations;
     if(bd.activeVarIdx!=null) base.activeVarIdx=bd.activeVarIdx;
     if(bd.activeBillTab) base.activeBillTab=bd.activeBillTab;
    }
    base.rce=base.rce||{ext:{storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'},items:[],charges:[]};
    if(!base.rce.ext) base.rce.ext={storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'};
    if(!base.rce.ext.phBase) base.rce.ext.phBase='base';
    base.estimate=base.estimate||{components:[],hsrCharges:defDeHsrCharges(),nsCharges:defDeNsCharges()};
    base.bill=base.bill||defBillState(false);
    return base;
   }).filter(x=>x&&x.id!=='proj_demo_1');
   localStorage.setItem(uKey('cm_projects_v1',uid),JSON.stringify(PROJECTS));
   localStorage.setItem(uKey('cm_projects_ts',uid),String(Date.now()));
  }
 }catch(_){}
 try{
  const {data:rp}=await sbClient.rpc('get_rce_preferences');
  if(rp&&typeof rp==='object'){
   PREFS={...DEFAULT_PREFS,...PREFS,...rp};
   localStorage.setItem(uKey('cm_prefs',uid),JSON.stringify(PREFS));
   if(rp.rateLibraries&&typeof rp.rateLibraries==='object'){
    let localLibs={}; try{localLibs=JSON.parse(localStorage.getItem(uKey('cm_rate_libraries',uid))||'{}');}catch(_){}
    localStorage.setItem(uKey('cm_rate_libraries',uid),JSON.stringify({...rp.rateLibraries,...localLibs}));
   }
   if(!loadedFromTable){
    const localTs=+(localStorage.getItem(uKey('cm_projects_ts',uid))||0), cloudTs=+(rp.cloudProjectsTs||0);
    if(Array.isArray(rp.cloudProjects) && (cloudTs>=localTs || !PROJECTS.length)){
     PROJECTS=rp.cloudProjects.filter(x=>x&&x.id!=='proj_demo_1');
     localStorage.setItem(uKey('cm_projects_v1',uid),JSON.stringify(PROJECTS));
     localStorage.setItem(uKey('cm_projects_ts',uid),String(cloudTs||Date.now()));
    }
   }
   renderProfile();
  }
 }catch(_){}
 if(!PROJECTS.find(x=>x.id===ACTIVE_ID)) ACTIVE_ID=PROJECTS[0]?.id||'';
 LOADED_USER_ID=uid;
 // Record device heartbeat & lastActive for single-user monitoring (7-day rolling window)
 try{
  let devId=localStorage.getItem('cm_device_id');
  if(!devId){devId='dev_'+Math.random().toString(36).slice(2,10)+Date.now().toString(36);localStorage.setItem('cm_device_id',devId);}
  const nowIso=new Date().toISOString(), cutoff=Date.now()-7*86400000;
  const devs=(Array.isArray(PREFS._devices)?PREFS._devices:[]).filter(d=>d&&d.id!==devId&&new Date(d.lastSeen||0).getTime()>cutoff);
  devs.unshift({id:devId,lastSeen:nowIso});
  PREFS={...PREFS,_lastActive:nowIso,_devices:devs.slice(0,10)};
  localStorage.setItem(uKey('cm_prefs',uid),JSON.stringify(PREFS));
  sbClient.rpc('save_rce_preferences',{p_prefs:PREFS}).catch(()=>{});
 }catch(_){}
 LAST_CLOUD_SYNC_TS=+(localStorage.getItem(uKey('cm_projects_ts',uid))||Date.now());
 setGlobalSyncStatus(navigator.onLine?'synced':'offline',navigator.onLine?'All Projects & Office Settings synced with Cloud':'Offline — viewing locally cached Projects');
 renderAll();
}
async function initCloud(){
 try{
  sbClient=typeof getCivilMateClient==='function'?getCivilMateClient():null;
  if(!sbClient){setAuthGateView('login');return;}
  await refreshAuthSession();
  if(ACTIVE_VIEW==='docs'&&typeof loadDocsHub==='function') loadDocsHub();
  else if(ACTIVE_VIEW==='hewp'&&typeof loadHewpQueue==='function') loadHewpQueue();
  else if(ACTIVE_VIEW==='marketplace'&&typeof loadMarketplaceView==='function') loadMarketplaceView();
  else if(ACTIVE_VIEW==='admin'&&typeof loadAdminConsole==='function') loadAdminConsole();
  fetchCloudNsDb(true).catch(()=>{});
  const {data:catData}=await sbClient.rpc('get_par_catalog');
  if(catData?.civil_rates?.length){
   const sp=[
    {id:'ls',g:'Other items',n:'Lump sum (L.S.)',r:0,u:'L.S.',k:'ls',ph:0,er:0,eu:0,ei:'',noGf:true,noAll:true},
    {id:'ca',g:'Other items',n:'Area item - own rate (per sqm)',r:0,u:'sqm',k:'a',ph:0,er:0,eu:0,ei:'',noGf:true,noAll:true},
    {id:'cl',g:'Other items',n:'Linear item - own rate (per m)',r:0,u:'rmt',k:'l',ph:0,er:0,eu:0,ei:'',noGf:true,noAll:true},
    {id:'m',g:'Other items',n:'Manual: N x L x B x H x rate',r:0,u:'unit',k:'m',ph:0,er:0,eu:0,ei:'',noGf:true,noAll:true}
   ];
   const mapped=catData.civil_rates.map(r=>({id:r.id,g:r.group_name,n:r.description,r:+r.rate,u:r.unit,k:r.calc_kind,ph:+r.ph_internal||0,er:+r.ph_estate_rural||0,eu:+r.ph_estate_urban||0,ei:r.default_ei_pkg||'',noGf:!!r.no_gf_extras||RCE_NO_GF.has(r.id),noAll:RCE_NO_ALL.has(r.id)}));
   const ids=new Set(mapped.map(x=>x.id));
   PAR_CIVIL=[...mapped,...sp.filter(x=>!ids.has(x.id))];
   if(catData.ei_packages&&catData.ei_services){
    PAR_EI_PKGS={}; PAR_EI_CM=[];
    catData.ei_packages.forEach(pk=>{if(!pk.is_common)PAR_EI_PKGS[pk.id]={id:pk.id,g:pk.group_name,n:pk.package_name,lines:[]};});
    catData.ei_services.forEach(s=>{const row={c:s.service_code,l:s.label,r:+s.rate,b:s.basis};if(s.package_id==='common')PAR_EI_CM.push(row);else if(PAR_EI_PKGS[s.package_id])PAR_EI_PKGS[s.package_id].lines.push(row);});
   }
   if(Array.isArray(catData.conditions)&&catData.conditions.length){
    const civ=catData.conditions.filter(x=>x.section==='civil'&&x.title).map(x=>x.title);
    const ei=catData.conditions.filter(x=>x.section==='ei'&&x.title).map(x=>x.title);
    if(civ.length) PAR_CONDS=civ;
    if(ei.length) PAR_EI_NOTES=ei;
   }
  }
 }catch(_){}
 renderAll();
}
$('btnSaveProfile').onclick=async()=>{
 PREFS={...PREFS,orgType:$('pfOrgType')?.value||'Government',designation:$('pfDesignation')?.value||'',dept:$('pfDept').value,circle:$('pfCircle').value,division:$('pfDivision').value,subdiv:$('pfSubdiv').value,office:$('pfOffice').value,area:$('pfArea').value,rceGst:+$('pfRceGst').value||5.35,psz:$('pfPsz').value,sig1d:$('pfSig1d').value,sig2d:$('pfSig2d').value,sig3d:$('pfSig3d').value,deUnit:$('pfDeUnit').value,deCont:+$('pfDeCont').value||0,deDept:+$('pfDeDept').value||0,deGst:+$('pfDeGst').value||0,billTend:+$('pfBillTend').value||0,billSd:+$('pfBillSd').value||0,billIt:+$('pfBillIt').value||0,billLc:+$('pfBillLc').value||0,billTds:+$('pfBillTds').value||0,billCoop:+$('pfBillCoop').value||0};
 if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_prefs',sbSession.user.id),JSON.stringify(PREFS));}catch(_){}
 if(!sbSession?.user?.email){setGlobalSyncStatus('offline','Sign in to sync');toast('Saved locally (Sign in to sync to Cloud)');return;}
 setGlobalSyncStatus('syncing','Saving profile & defaults...');
 const {error}=await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});
 if(error){setGlobalSyncStatus('error',error.message||'Profile sync failed');toast('Sync failed: '+error.message);return;}
 LAST_CLOUD_SYNC_TS=Date.now();
 setGlobalSyncStatus('synced','Profile & defaults synced to Cloud');
 toast('All preferences saved to Cloud!');
};
