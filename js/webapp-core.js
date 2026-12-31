// Strict Per-User State Isolation (never share PROJECTS across accounts on the same browser)
let LOADED_USER_ID=null;
let PROJECTS=[];
let ACTIVE_ID='';
let ACTIVE_VIEW=localStorage.getItem('cm_active_view')||'projects';
let LAST_OPENED=null;
let PROJ_VIEW_MODE=localStorage.getItem('cm_proj_view_mode')||'tiles';
let PROJ_SEARCH_Q='';
let PROJ_SORT_MODE='recent';
let PROJ_STAGE_FILTER='all';
const uKey=(base,uid)=>`${base}_${uid||'anon'}`;
const curProj=()=>PROJECTS.find(p=>p.id===ACTIVE_ID)||PROJECTS[0]||null;
window.curProj=curProj;
function resetUserWorkspaceState(){
 LOADED_USER_ID=null;
 PROJECTS=[];
 ACTIVE_ID='';
 LAST_OPENED=null;
 PREFS={...DEFAULT_PREFS};
 // Clear any legacy unscoped keys so they can never leak to another account
 ['cm_projects_v1','cm_projects_ts','cm_prefs','cm_active_proj'].forEach(k=>{try{localStorage.removeItem(k);}catch(_){}});
 if(typeof clearProjectSyncAndHistory==='function') clearProjectSyncAndHistory();
 if(typeof window.resetLocalRatesState==='function') window.resetLocalRatesState();
 if(typeof window.invalidateResourceCatalogCache==='function') window.invalidateResourceCatalogCache();
 if(typeof window.resetUserFactorsState==='function') window.resetUserFactorsState();
 if(typeof setGlobalSyncStatus==='function') setGlobalSyncStatus('offline','Sign in to sync');
}

// Navigation & Scroll-Shrink KPI
let LAST_PROJ_STAGE=localStorage.getItem('cm_proj_stage')||'rce';
const isProjectStageView=v=>(v==='projinfo'||v==='rce'||v==='estimate'||v==='bill'||v==='bbs'||v==='studio'||v==='reports');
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
 if($('sideActiveProjGroup')) $('sideActiveProjGroup').style.display=cp?'flex':'none';
 if($('mobNavGlobal')) $('mobNavGlobal').style.display=isProj?'none':'grid';
 if($('mobNavProject')) $('mobNavProject').style.display=isProj?'grid':'none';
 if($('sideCtxProjName')) $('sideCtxProjName').textContent=cp?(cp.meta?.work||'Active Project'):'Active Project';
 if($('sideCtxProjCard')){
  $('sideCtxProjCard').title=cp?`${cp.meta?.work||'Project'} — View / Edit Project Details`:'';
  $('sideCtxProjCard').classList.toggle('is-active',v==='projinfo'&&!!cp);
 }
 document.querySelectorAll('.nav-item, .nav-sub-item, .mob-nav-btn[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===hlView));
 document.querySelectorAll('#topProfileMenu [data-profview]').forEach(b=>b.classList.toggle('active',b.dataset.profview===v));
}
let CM_NAV_BOOTED=false, CM_IN_POPSTATE=false, CM_IN_SWITCH_VIEW=false;
window.setIframeSrcNoHistory=function(frame,url,preferClone=false){
 if(!frame||!url) return;
 if(!preferClone){
  try{
   if(frame.contentWindow&&frame.contentWindow.location){
    frame.contentWindow.location.replace(url);
    return;
   }
  }catch(_){}
 }
 if(frame.parentNode){
  const clone=frame.cloneNode(false);
  clone.setAttribute('src',url);
  frame.parentNode.replaceChild(clone,frame);
 } else {
  frame.setAttribute('src',url);
 }
};
function isAuthGateBlocking(){
 const ov=$('authGateOverlay');
 return !!ov&&ov.classList.contains('open')&&!ov.classList.contains('exiting');
}
function buildNavSnapshot(view){
 const v=view||ACTIVE_VIEW||'projects';
 const p=curProj();
 const snap={cmNav:true,v,p:p?p.id:''};
 if(v==='bill'&&p){
  snap.bt=p.activeBillTab||'dnit';
  snap.bi=p.activeBillIdx||0;
  snap.vi=p.activeVarIdx||0;
 } else if(v==='reports'){
  snap.rt=typeof ACTIVE_REP_TAB==='string'?ACTIVE_REP_TAB:'overview';
  snap.rs=typeof ACTIVE_REP_SCOPE==='string'?ACTIVE_REP_SCOPE:'estimate';
 } else if(v==='bbs'&&p&&typeof getBbsStore==='function'){
  snap.bm=getBbsStore(p).steelMode||'basic';
  snap.bs=p.estimate?.activeBbsScope||'estimate';
 } else if(v==='studio'){
  snap.sid=typeof window.getActiveStudioId==='function'?window.getActiveStudioId():'electrical';
  snap.ss=typeof window.getActiveStudioScopeKey==='function'?window.getActiveStudioScopeKey():'estimate';
  snap.sp=typeof window.getActiveStudioPage==='function'?window.getActiveStudioPage():'boq';
  } else if(v==='admin'){
   snap.at=$('admTabBar')?.querySelector('button.on')?.dataset?.atab||'users';
  } else if(v==='hsr'){
   snap.lm=typeof window.getLibMode==='function'?window.getLibMode():'hsr';
  } else if(v==='marketplace'){
   snap.mv=typeof window.getMpSubView==='function'?window.getMpSubView():'explore';
  }
  return snap;
}
function buildNavHash(snap){
 if(!snap||!snap.v) return '#v=projects';
 const qs=new URLSearchParams();
 qs.set('v',snap.v);
 if(isProjectStageView(snap.v)&&snap.p) qs.set('p',snap.p);
 if(snap.v==='bill'){
  if(snap.bt) qs.set('bt',snap.bt);
  if(snap.bt==='bill'&&snap.bi!=null) qs.set('bi',String(snap.bi));
  if(snap.bt==='variation'&&snap.vi!=null) qs.set('vi',String(snap.vi));
 } else if(snap.v==='reports'){
  if(snap.rt) qs.set('rt',snap.rt);
  if(snap.rs) qs.set('rs',snap.rs);
 } else if(snap.v==='bbs'){
  if(snap.bm) qs.set('bm',snap.bm);
  if(snap.bs) qs.set('bs',snap.bs);
 } else if(snap.v==='studio'){
  if(snap.sid) qs.set('sid',snap.sid);
  if(snap.ss) qs.set('ss',snap.ss);
  if(snap.sp) qs.set('sp',snap.sp);
 } else if(snap.v==='admin'&&snap.at){
  qs.set('at',snap.at);
 } else if(snap.v==='hsr'&&snap.lm&&snap.lm!=='hsr'){
  qs.set('lm',snap.lm);
 } else if(snap.v==='marketplace'&&snap.mv&&snap.mv!=='explore'){
  qs.set('mv',snap.mv);
 }
 return '#'+qs.toString();
}
function parseNavHash(){
 const h=String(window.location.hash||'');
 if(!h.startsWith('#v=')) return null;
 const qs=new URLSearchParams(h.slice(1));
 let v=qs.get('v'), mv=qs.get('mv')||'';
 if(v==='docs'){ v='marketplace'; mv='docs'; }
 if(!v||!document.getElementById('view-'+v)) return null;
 return {
  cmNav:true,
  v,
  p:qs.get('p')||'',
  bt:qs.get('bt')||'',
  bi:qs.has('bi')?+qs.get('bi'):undefined,
  vi:qs.has('vi')?+qs.get('vi'):undefined,
  rt:qs.get('rt')||'',
  rs:qs.get('rs')||'',
  bm:qs.get('bm')||'',
  bs:qs.get('bs')||'',
  sid:qs.get('sid')||'',
  ss:qs.get('ss')||'',
  sp:qs.get('sp')||'',
  at:qs.get('at')||'',
  lm:qs.get('lm')||'',
  mv
 };
}
function pushNavHistory(){
 if(!CM_NAV_BOOTED||CM_IN_POPSTATE||CM_IN_SWITCH_VIEW||isAuthGateBlocking()) return;
 const snap=buildNavSnapshot();
 const cur=window.history.state;
 const curProjKey=(cur&&isProjectStageView(cur.v))?(cur.p||''):'';
 const nextProjKey=isProjectStageView(snap.v)?(snap.p||''):'';
 try{
  if(cur&&cur.cmNav&&cur.v===snap.v&&curProjKey===nextProjKey){
   window.history.replaceState(snap,'',buildNavHash(snap));
  } else {
   window.history.pushState(snap,'',buildNavHash(snap));
  }
 }catch(_){}
}
function replaceNavHistory(){
 if(!CM_NAV_BOOTED||CM_IN_POPSTATE||CM_IN_SWITCH_VIEW||isAuthGateBlocking()) return;
 const snap=buildNavSnapshot();
 try{window.history.replaceState(snap,'',buildNavHash(snap));}catch(_){}
}
window.replaceNavHistory=replaceNavHistory;
function applyNavSnapshot(snap){
 if(!snap||!snap.v) return;
 document.querySelectorAll('.ss-menu.open, .studio-menu.open, .attn-menu.open, .qa-dropdown.open, #topProfileMenu.open, #topNotifMenu.open, #topThemeMenu.open').forEach(el=>el.classList.remove('open'));
 $('topNotifBtn')?.classList.remove('is-open');
 $('topNotifBtn')?.setAttribute('aria-expanded','false');
 $('topThemeBtn')?.classList.remove('is-open');
 $('topThemeBtn')?.setAttribute('aria-expanded','false');
 [...document.querySelectorAll('.modal-bg.open')].filter(m=>m.id!=='authGateOverlay').forEach(m=>m.classList.remove('open'));
 if(snap.p&&PROJECTS.some(x=>x.id===snap.p)){
  ACTIVE_ID=snap.p;
  if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_active_proj',sbSession.user.id),ACTIVE_ID);}catch(_){}
 }
 const p=curProj();
 if(snap.v==='bill'&&p){
  if(typeof ensureBills==='function') ensureBills(p);
  if(snap.bt) p.activeBillTab=snap.bt;
  if(snap.bi!=null&&p.bills?.[snap.bi]){p.activeBillIdx=snap.bi;p.bill=p.bills[snap.bi];}
  if(snap.vi!=null&&p.variations?.[snap.vi]) p.activeVarIdx=snap.vi;
 } else if(snap.v==='reports'){
  if(snap.rt) ACTIVE_REP_TAB=snap.rt;
  if(snap.rs) ACTIVE_REP_SCOPE=snap.rs;
 } else if(snap.v==='bbs'&&p){
  if(snap.bs&&p.estimate) p.estimate.activeBbsScope=snap.bs;
  if(snap.bm&&typeof getBbsStore==='function') getBbsStore(p).steelMode=snap.bm;
 } else if(snap.v==='studio'&&typeof window.applyStudioNavState==='function'){
  window.applyStudioNavState(snap);
 } else if(snap.v==='admin'&&snap.at&&$('admTabBar')){
  const btn=$('admTabBar').querySelector(`[data-atab="${snap.at}"]`);
  if(btn){
   $('admTabBar').querySelectorAll('button').forEach(x=>{const on=x===btn;x.classList.toggle('on',on);x.setAttribute('aria-selected',on?'true':'false');});
   ['overview','users','docs','feedback','marketplace','factors'].forEach(t=>{const pane=$('adm-pane-'+t);if(pane)pane.style.display=snap.at===t?'block':'none';});
   if($('admStatsGrid')) $('admStatsGrid').style.display=snap.at==='factors'?'none':'grid';
  }
 } else if(snap.v==='hsr'&&typeof window.setLibMode==='function'){
  window.setLibMode(snap.lm||'hsr');
 } else if(snap.v==='marketplace'&&typeof window.setMpSubView==='function'){
  window.setMpSubView(snap.mv||'explore',true);
 }
 switchView(snap.v,{historyMode:'none'});
}
function initAppHistory(){
 if(CM_NAV_BOOTED||isAuthGateBlocking()) return;
 CM_NAV_BOOTED=true;
 const st=window.history.state;
 const fromHash=parseNavHash();
 const basePath=window.location.pathname;
 const validSt=!!(st&&st.cmNav&&st.v&&document.getElementById('view-'+st.v));
 try{
  if(validSt){
   CM_IN_POPSTATE=true;
   try{applyNavSnapshot(st);}finally{CM_IN_POPSTATE=false;}
   const finalSnap=buildNavSnapshot();
   window.history.replaceState(finalSnap,'',basePath+buildNavHash(finalSnap));
  } else if(fromHash){
   CM_IN_POPSTATE=true;
   try{applyNavSnapshot(fromHash);}finally{CM_IN_POPSTATE=false;}
   const finalSnap=buildNavSnapshot();
   if(finalSnap.v!=='projects'){
    const baseSnap={cmNav:true,v:'projects',p:ACTIVE_ID||''};
    window.history.replaceState(baseSnap,'',basePath+'#v=projects');
    window.history.pushState(finalSnap,'',basePath+buildNavHash(finalSnap));
   } else {
    window.history.replaceState(finalSnap,'',basePath+'#v=projects');
   }
  } else if(ACTIVE_VIEW&&ACTIVE_VIEW!=='projects'&&document.getElementById('view-'+ACTIVE_VIEW)){
   CM_IN_POPSTATE=true;
   try{switchView(ACTIVE_VIEW,{historyMode:'none'});}finally{CM_IN_POPSTATE=false;}
   const finalSnap=buildNavSnapshot();
   if(finalSnap.v!=='projects'){
    const baseSnap={cmNav:true,v:'projects',p:ACTIVE_ID||''};
    window.history.replaceState(baseSnap,'',basePath+'#v=projects');
    window.history.pushState(finalSnap,'',basePath+buildNavHash(finalSnap));
   } else {
    window.history.replaceState(finalSnap,'',basePath+'#v=projects');
   }
  } else {
   CM_IN_POPSTATE=true;
   try{switchView('projects',{historyMode:'none'});}finally{CM_IN_POPSTATE=false;}
   const snap=buildNavSnapshot('projects');
   window.history.replaceState(snap,'',basePath+buildNavHash(snap));
  }
 }catch(_){}
}
window.addEventListener('popstate',e=>{
 if(!CM_NAV_BOOTED||isAuthGateBlocking()) return;
 let snap=(e.state&&e.state.cmNav)?e.state:parseNavHash();
 if(!snap&&(!window.location.hash||window.location.hash==='#')){
  snap={cmNav:true,v:'projects',p:ACTIVE_ID||''};
 }
 if(!snap) return;
 CM_IN_POPSTATE=true;
 try{applyNavSnapshot(snap);}finally{CM_IN_POPSTATE=false;}
});
function switchView(v,opts){
 let routeToDocsTab=false;
 if(v==='docs'){ v='marketplace'; routeToDocsTab=true; }
 if(v==='project'){
  if(!curProj()){toast('Create or select a Project Folder first');v='projects';}
  else v=LAST_PROJ_STAGE||'rce';
 }
 if(isProjectStageView(v)&&!curProj()){
  toast('Create or select a Project Folder first');v='projects';
 }
 if(v==='admin'&&!(typeof window.isCurrentUserAdmin==='function'&&window.isCurrentUserAdmin())){
  toast('Admin access required');v='projects';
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
 if(typeof closeAllBrkPops==='function') closeAllBrkPops();
 if(typeof closeCompSheet==='function') closeCompSheet();
 document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+v));
 syncSidebarContext(v);
 closeSidebarDrawer();
 const showStageBar=(v==='projinfo'||v==='rce'||v==='estimate'||v==='bill')&&!!curProj();
 if($('projStageBar')) $('projStageBar').style.display=showStageBar?'flex':'none';
 if($('projUndoBar')) $('projUndoBar').style.display=showStageBar?'inline-flex':'none';
 if($('workspaceScroll')) $('workspaceScroll').classList.toggle('has-stage-tabs',showStageBar);
 if($('projStageTabs')) $('projStageTabs').querySelectorAll('button').forEach(b=>{const on=b.dataset.stage===v;b.classList.toggle('on',on);b.setAttribute('aria-selected',on?'true':'false');});
window.isSheetsAddonApproved=()=>String(sbUserProfile?.status||'').toLowerCase()==='approved';
const titles={
  projects:['dashboard','Dashboard & Projects'],
  projinfo:['folder_open','Project Workspace — Project Details'],
  rce:['account_tree','Project Workspace — Rough Cost (PAR)'],
  estimate:['account_tree','Project Workspace — Detailed Estimate'],
  bbs:['account_tree','Project Workspace — Steel BBS Studio'],
  studio:['bolt','Project Workspace — Engineering Studio'],
  bill:['account_tree','Project Workspace — Running / Final Bill'],
  reports:['assessment','Project Workspace — Reports & Analytics'],
  extractor:['document_scanner','PDF BoQ Extractor'],
  hewp:['cloud_upload','HEWP Sync Queue'],
  integrations:['extension',window.isSheetsAddonApproved()?'Sheets Add-On & Extensions':'CivilMate Extensions for HEWP'],
  hsr:['menu_book','Rates & HSR Library'],
  marketplace:['storefront','Community Marketplace'],
  docs:['folder_shared','PWD Documents Hub'],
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
 if($('topStageLbl')) $('topStageLbl').textContent=v==='projinfo'?'Project Details':(v==='rce'?'Rough Cost (PAR)':(v==='bill'?'Running / Final Bill':(v==='bbs'?'Steel BBS Studio':(v==='studio'?(stMeta?.shortName||'Studio'):(v==='reports'?'Reports & Analytics':'Detailed Estimate')))));
 $('workspaceScroll').scrollTop=0;
 document.querySelectorAll('.kpi-bar').forEach(k=>k.classList.remove('scrolled'));
 CM_IN_SWITCH_VIEW=true;
 try{
  if(v==='projinfo'&&typeof renderProjInfoView==='function') renderProjInfoView();
  else if(v==='bbs'){if(typeof renderBbsWorkspace==='function')renderBbsWorkspace(); else if(typeof pushProjectToBbsFrame==='function')pushProjectToBbsFrame();}
  else if(v==='studio'&&typeof renderStudioHostView==='function') renderStudioHostView();
  else if(v==='reports'&&typeof renderReportsView==='function') renderReportsView();
  else if(v==='extractor'&&typeof loadStagedImports==='function') loadStagedImports();
  else if(v==='hewp'&&typeof loadHewpQueue==='function') loadHewpQueue();
  else if(v==='integrations'&&typeof renderIntegrations==='function') renderIntegrations();
  else if(v==='hsr'&&typeof renderLibView==='function') renderLibView();
  else if(v==='marketplace'){
   if(routeToDocsTab&&typeof window.setMpSubView==='function') window.setMpSubView('docs',true);
   if(typeof loadMarketplaceView==='function') loadMarketplaceView();
  }
  else if(v==='support'&&typeof loadUserFeedback==='function') loadUserFeedback();
  else if(v==='admin'&&typeof loadAdminConsole==='function') loadAdminConsole();
  renderAll({save:false});
  if(typeof syncUndoRedoUI==='function') syncUndoRedoUI();
 }finally{
  CM_IN_SWITCH_VIEW=false;
 }
 const hm=opts?.historyMode||'push';
 if(hm==='push') pushNavHistory();
 else if(hm==='replace') replaceNavHistory();
}
$('workspaceScroll').addEventListener('scroll',()=>{
 const sc=$('workspaceScroll').scrollTop>24;
 document.querySelectorAll('.kpi-bar').forEach(k=>k.classList.toggle('scrolled',sc));
 if(typeof closeAllSsMenus==='function') closeAllSsMenus();
 if(ACTIVE_VIEW==='estimate' && typeof syncEstStickyOffsets==='function') syncEstStickyOffsets();
});
document.querySelectorAll('.nav-item[data-view], .nav-sub-item[data-view]').forEach(b=>b.onclick=()=>{
 switchView(b.dataset.view);
});
$('projStageTabs')?.addEventListener('click',e=>{
 const b=e.target.closest('button[data-stage]'); if(!b) return;
 switchView(b.dataset.stage);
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
 if(cp) switchView('projinfo');
 else switchView('projects');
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
 if(e.altKey && (e.key==='f'||e.key==='F') && (ACTIVE_VIEW==='estimate'||ACTIVE_VIEW==='bill') && !$('authGateOverlay')?.classList.contains('open')){
  e.preventDefault();
  if(typeof toggleEstFlashMode==='function') toggleEstFlashMode(undefined, ACTIVE_VIEW==='bill'?(curProj()?.activeBillTab||'bill'):'est');
  return;
 }
 if(e.altKey && (e.key==='c'||e.key==='C') && (ACTIVE_VIEW==='estimate'||ACTIVE_VIEW==='bill') && !$('authGateOverlay')?.classList.contains('open')){
  e.preventDefault();
  if(ACTIVE_VIEW==='estimate') $('deChargesModal')?.classList.toggle('open');
  else if(typeof openBillAbstractModal==='function'){
   const bm=$('billAbstractModal');
   if(bm?.classList.contains('open')) bm.classList.remove('open');
   else openBillAbstractModal();
  }
  return;
 }
 if(e.altKey && (e.key==='n'||e.key==='N') && (ACTIVE_VIEW==='estimate'||ACTIVE_VIEW==='bill') && !$('authGateOverlay')?.classList.contains('open')){
  e.preventDefault();
  const sel=ACTIVE_VIEW==='estimate'?'#view-estimate [data-newitem]':'#view-bill [data-billnewitem]';
  const el=document.querySelector(sel);
  if(el){ el.focus(); el.scrollIntoView({block:'nearest',behavior:'smooth'}); }
  return;
 }
 if(e.altKey && (e.key==='r'||e.key==='R') && ACTIVE_VIEW==='estimate' && !$('authGateOverlay')?.classList.contains('open')){
  e.preventDefault();
  $('btnEstReorderToggle')?.click();
  return;
 }
 if(e.key==='/' && !e.ctrlKey && !e.metaKey && !e.altKey && !$('authGateOverlay')?.classList.contains('open')){
  const ae0=document.activeElement;
  if(!(ae0&&(ae0.tagName==='INPUT'||ae0.tagName==='TEXTAREA'||ae0.tagName==='SELECT'||ae0.isContentEditable))){
   const gs=$('dashGlobalSearch');
   if(gs){
    e.preventDefault();
    if(window.innerWidth<=960) setMobTopSearchOpen(true);
    gs.focus(); gs.select();
    return;
   }
  }
 }
 if(e.key!=='Escape'||e.defaultPrevented) return;
 if($('authGateOverlay')?.classList.contains('open')) return;
 if($('topGlobalSearchWrap')?.classList.contains('mob-open')){
  setMobTopSearchOpen(false);
  $('dashGlobalSearch')?.blur();
  e.preventDefault();
  return;
 }
 if($('admUserDrawerBg')?.style.display==='flex'){
  window.closeAdmUserInspector?.();
  e.preventDefault();
  return;
 }
 if($('compSheetModal')?.classList.contains('open')){
  closeCompSheet();
  e.preventDefault();
  return;
 }
 if(document.querySelector('.est-toc.open')){
  document.querySelectorAll('.est-toc.open').forEach(t=>t.classList.remove('open'));
  e.preventDefault();
  return;
 }
 if(document.querySelector('.cm-brk-wrap.open')){
  closeAllBrkPops();
  e.preventDefault();
  return;
 }
 const openPopovers=document.querySelectorAll('.ss-menu.open, .studio-menu.open, .attn-menu.open, .qa-dropdown.open, #topProfileMenu.open, #topNotifMenu.open');
 if(openPopovers.length){
  openPopovers.forEach(el=>el.classList.remove('open'));
  $('topNotifBtn')?.classList.remove('is-open');
  $('topNotifBtn')?.setAttribute('aria-expanded','false');
  window.closeThemeMenu?.();
  e.preventDefault();
  return;
 }
 const openModals=[...document.querySelectorAll('.modal-bg.open')].filter(m=>m.id!=='authGateOverlay');
 if($('hsrCompareModal')?.classList.contains('open')){
  window.closeHsrCompare?.();
  e.preventDefault();
  return;
 }
 if($('hsrInspectBg')?.classList.contains('open')){
  window.closeHsrInspect?.();
  e.preventDefault();
  return;
 }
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
 if(document.querySelector('#cmCodeAcDrop.open')){
  window.closeCodeAcDrop?.();
  e.preventDefault();
  return;
 }
 if(typeof estFlashMode!=='undefined' && estFlashMode){e.preventDefault();toggleEstFlashMode(false);return;}
 const ae=document.activeElement;
 if(ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'||ae.isContentEditable)){
  ae.blur();
  e.preventDefault();
  return;
 }
 if(ACTIVE_VIEW==='estimate' && typeof estReorderMode!=='undefined' && estReorderMode){e.preventDefault();estReorderMode=false;renderEstimate();return;}
 if(ACTIVE_VIEW==='reports'){e.preventDefault();$('btnRepBack')?.click();return;}
 if(ACTIVE_VIEW==='studio'){e.preventDefault();$('btnStudioBack')?.click();return;}
 if(ACTIVE_VIEW==='bbs'){e.preventDefault();$('btnBbsWsBack')?.click();return;}
 if(ACTIVE_VIEW&&ACTIVE_VIEW!=='projects'){e.preventDefault();switchView('projects');}
});
function setMobTopSearchOpen(on){
 const wrap=$('topGlobalSearchWrap'), bd=$('topSearchBackdrop');
 if(wrap) wrap.classList.toggle('mob-open',!!on);
 if(bd) bd.classList.toggle('open',!!on);
 if(!on && typeof window.closeTopGlobalSearch==='function') window.closeTopGlobalSearch();
}
window.setMobTopSearchOpen=setMobTopSearchOpen;
$('btnTopSearchToggle')?.addEventListener('click',()=>{
 const wrap=$('topGlobalSearchWrap'), inp=$('dashGlobalSearch');
 if(!inp||!wrap) return;
 if(window.innerWidth<=960){
  const open=!wrap.classList.contains('mob-open');
  setMobTopSearchOpen(open);
  if(open) setTimeout(()=>inp.focus(),20);
  return;
 }
 if(inp.value.trim()){
  if(typeof window.runGlobalLibrarySearch==='function') window.runGlobalLibrarySearch();
  else inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
 } else {
  inp.focus();
 }
});
$('btnTopSearchClear')?.addEventListener('click',()=>{
 const inp=$('dashGlobalSearch'), wrap=$('topGlobalSearchWrap');
 if(inp && inp.value){
  inp.value='';
  wrap?.classList.remove('has-val');
  if(typeof window.closeTopGlobalSearch==='function') window.closeTopGlobalSearch();
  inp.focus();
  return;
 }
 setMobTopSearchOpen(false);
 inp?.blur();
});
$('topSearchBackdrop')?.addEventListener('click',()=>{ setMobTopSearchOpen(false); $('dashGlobalSearch')?.blur(); });
document.addEventListener('click',e=>{
 const wrap=$('topGlobalSearchWrap');
 if(wrap?.classList.contains('mob-open') && !wrap.contains(e.target) && !e.target.closest('#topGlobalSearchDrop')) setMobTopSearchOpen(false);
});
$('activeProjBadge').onclick=()=>{const cp=curProj();if(cp)switchView('projinfo');else switchView('projects');};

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
 rceItems.forEach(it=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  const rate=it.rate!==''&&it.rate!=null?+it.rate:c.r;
  const isB=isBuildingRceItem(it,c);
  if(isB){
   const disc=getRceBldgDisciplines(it,c);
   const bExt=getBuildingExt(p,it);
   const q=(+it.q||0);
   if(disc.civil){
    if(q<=0 || rate<=0) rceZeroItems++;
    if(it.cat==='lb' && bExt.storeys>3) rceLbOver3++;
   }
   if(disc.ei){
    const pkg=PAR_EI_PKGS[it.pk];
    const custActive=(it.customEl||[]).filter(ce=>ce&&ce.on);
    if(!pkg && !custActive.length && !c.noAll && it.cat!=='lb') rceNoEiPkg++;
    let anyActive=false;
    if(pkg && it.el){
     [...pkg.lines,...PAR_EI_CM].forEach(l=>{
      const e=it.el[l.c];
      if(!e||!e.on) return;
      anyActive=true;
      if(['A','B','K','T','H'].includes(l.b) && (!e.q || +e.q<=0)) rceMissingEiQty++;
      if(l.b==='S' && q<=0 && !disc.civil) rceZeroItems++;
     });
    }
    if(custActive.some(ce=>(+ce.q||0)>0 && (+ce.r||0)>0)) anyActive=true;
    else if(custActive.length && !anyActive && !disc.civil) rceZeroItems++;
    if(!disc.civil && !anyActive) rceZeroItems++;
   }
   if(!disc.civil && !disc.ph && !disc.ei) rceZeroItems++;
   return;
  }
  const q=c.k==='ls'?((it.n!==''&&it.n!=null)?(+it.n||0):1):(+it.q||0);
  if(it.zeroScope && rate===0) return;
  if(q<=0 || rate<=0) rceZeroItems++;
 });
 const bill=p?(Array.isArray(p.bills)&&p.bills.length?(p.bills[p.activeBillIdx||0]||p.bills[0]):p.bill):null;
 const billItems=bill?.items||[];
 const estQMap=(p&&typeof calcEst==='function')?calcEst(p).qMap:null;
 let billZeroQty=0, billOverDnit=0, billExtraItems=0;
 billItems.forEach(it=>{
  const pq=itemQty(it,estQMap);
  const up=(bill?.billMode==='cumulative')?pq:r3((+it.prevQty||0)+pq);
  const dq=+it.dnitQty||0;
  if(Math.abs(pq)<1e-9) billZeroQty++;
  if(up>1e-6){
   if(dq<=1e-9) billExtraItems++;
   else if(up>dq+1e-6) billOverDnit++;
  }
 });
 const estTotalCount=estZeroQty.length+estZeroRate.length+eiUnlinked.length;
 const rceTotalCount=rceZeroItems+rceMissingEiQty+rceNoEiPkg+rceLbOver3;
 const billTotalCount=billZeroQty+billOverDnit+billExtraItems;
 return {
  estItemCount, estZeroQty, estZeroRate, eiUnlinked, estTotalCount,
  rceItemCount:rceItems.length, rceZeroItems, rceMissingEiQty, rceZeroAcd:rceMissingEiQty, rceNoEiPkg, rceLbOver3, rceTotalCount,
  billItemCount:billItems.length, billZeroQty, billOverDnit, billExtraItems, billTotalCount,
  totalCount:estTotalCount+rceTotalCount+billTotalCount
 };
}
document.addEventListener('click',e=>{
 const tocHdr=e.target.closest('.est-toc-hdr');
 if(tocHdr){
  const toc=tocHdr.closest('.est-toc');
  if(toc){
   const wasOpen=toc.classList.contains('open');
   document.querySelectorAll('.est-toc.open').forEach(t=>t.classList.remove('open'));
   if(!wasOpen) toc.classList.add('open');
  }
  return;
 }
 if(e.target.closest('.est-toc-body a')){
  document.querySelectorAll('.est-toc.open').forEach(t=>t.classList.remove('open'));
  return;
 }
 if(!e.target.closest('.est-toc')) document.querySelectorAll('.est-toc.open').forEach(t=>t.classList.remove('open'));
 if(!e.target.closest('.attn-wrap'))document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));
});
function resetRceUiState(){
 rceStep=1; rceCondTarget='common'; rceSiteQuickTab='civil';
}
let _cmUndoTimer=null;
window.showUndoToast=(msg, undoFn)=>{
 document.querySelectorAll('.cm-undo-toast').forEach(el=>el.remove());
 clearTimeout(_cmUndoTimer);
 const box=document.createElement('div');
 box.className='cm-undo-toast';
 box.innerHTML=`<span>${esc(msg)}</span><button type="button" class="cm-undo-btn">Undo</button>`;
 box.querySelector('.cm-undo-btn').onclick=()=>{
  clearTimeout(_cmUndoTimer); box.remove();
  try{undoFn();}catch(_){}
 };
 document.body.appendChild(box);
 _cmUndoTimer=setTimeout(()=>box.remove(),6000);
};
window.duplicateProject=id=>{
 const src=PROJECTS.find(x=>x.id===id); if(!src)return;
 const cp=JSON.parse(JSON.stringify(src));
 cp.id='proj_'+Date.now();
 cp.meta={...(cp.meta||{}),work:(cp.meta?.work||'Untitled Work')+' (Copy)',date:new Date().toISOString().slice(0,10)};
 PROJECTS.unshift(cp);
 ACTIVE_ID=cp.id;
 LAST_OPENED={id:cp.id,stage:ACTIVE_VIEW==='projects'?'rce':(LAST_OPENED?.stage||'rce')};
 saveProjectsLocal(); renderAll();
 toast(`Duplicated "${cp.meta.work}"`);
};
function openProjectStage(id,stage){
 if(id!==ACTIVE_ID){
  resetRceUiState();
  if(typeof estFlashMode!=='undefined' && estFlashMode){ estFlashMode=false; estFlashItemId=null; syncEstFlashShell(); }
  if(typeof estReorderMode!=='undefined' && estReorderMode){ estReorderMode=false; }
 }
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
  if(badge){ badge.style.cursor='default'; }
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
  const tips={morning:'Morning Workspace',afternoon:'Afternoon Workspace',evening:'Evening Workspace',night:'Night Shift Workspace'};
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

function inferProjCreatedAt(p){
 if(p?.createdAt) return p.createdAt;
 if(p?.meta?.createdAt) return p.meta.createdAt;
 const m=String(p?.id||'').match(/^proj_(\d{13})/);
 if(m){ const d=new Date(+m[1]); if(!Number.isNaN(d.getTime())) return d.toISOString(); }
 return p?.meta?.date||'';
}
function fmtShortProjTs(raw){
 if(!raw) return '—';
 const s=String(raw);
 const d=/^\d{4}-\d{2}-\d{2}$/.test(s)?new Date(s+'T00:00:00'):new Date(s);
 if(Number.isNaN(d.getTime())) return fmtDMY(s)||'—';
 const hasTime=s.includes('T')||s.includes(':');
 return hasTime
  ? d.toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})
  : d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
}
function fmtFullProjTs(raw){
 if(!raw) return '—';
 const s=String(raw);
 const d=/^\d{4}-\d{2}-\d{2}$/.test(s)?new Date(s+'T00:00:00'):new Date(s);
 if(Number.isNaN(d.getTime())) return fmtDMY(s)||'—';
 return (s.includes('T')||s.includes(':'))
  ? d.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
  : d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
}
window.closeProjRowMenu=()=>{document.getElementById('cmProjRowMenu')?.remove();};
window.openProjRowMenu=(btn,pid)=>{
 window.closeProjRowMenu();
 if(!btn||!pid) return;
 const menu=document.createElement('div');
 menu.id='cmProjRowMenu';
 menu.className='proj-row-menu';
 menu.innerHTML=`
  <button type="button" data-pa="edit"><span class="material-icons">edit</span>Edit Details</button>
  <button type="button" data-pa="dup"><span class="material-icons">content_copy</span>Duplicate</button>
  <button type="button" data-pa="bak"><span class="material-icons">download</span>Download Backup</button>
  <button type="button" data-pa="del" class="is-del"><span class="material-icons">delete_outline</span>Delete Project</button>`;
 menu.addEventListener('click',e=>{
  const act=e.target.closest('[data-pa]')?.dataset?.pa;
  window.closeProjRowMenu();
  if(act==='edit') openProjModal(pid);
  else if(act==='dup') duplicateProject(pid);
  else if(act==='bak') backupProject(pid);
  else if(act==='del' && confirm('Delete folder?')){deleteProjectFromCloud(pid);PROJECTS=PROJECTS.filter(x=>x.id!==pid);ACTIVE_ID=PROJECTS[0]?.id||'';renderAll();}
 });
 document.body.appendChild(menu);
 const r=btn.getBoundingClientRect();
 const left=Math.min(window.innerWidth-170,Math.max(8,r.right-160));
 const top=(window.innerHeight-r.bottom<155&&r.top>160)?Math.max(8,r.top-148):r.bottom+4;
 menu.style.left=`${Math.round(left)}px`;
 menu.style.top=`${Math.round(top)}px`;
};
document.addEventListener('click',e=>{if(!e.target.closest('.proj-more-btn')&&!e.target.closest('#cmProjRowMenu'))window.closeProjRowMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')window.closeProjRowMenu();});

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

 // 2.5 Update Topbar Notification Center (moved from inline Dashboard card)
 if(typeof window.renderTopNotifications==='function') window.renderTopNotifications();

 // 3. Pick Up Where You Left Off Card
 const resEl=$('dashResumeCard'), topRow=$('dashTopRow');
 if(resEl){
  const targetP=(LAST_OPENED&&PROJECTS.find(x=>x.id===LAST_OPENED.id))||cp;
  if(targetP){
   const info=enriched.find(x=>x.p.id===targetP.id)||{rceAmt:0,estAmt:0,billAmt:0};
   const stg=(LAST_OPENED&&LAST_OPENED.id===targetP.id&&LAST_OPENED.stage)||LAST_PROJ_STAGE||'estimate';
   const stgMeta={
    projinfo:{lbl:'Project Details',amt:0,ic:'folder_open'},
    rce:{lbl:'Rough Cost (PAR)',amt:info.rceAmt,ic:'domain'},
    estimate:{lbl:'Detailed Estimate',amt:info.estAmt,ic:'calculate'},
    bill:{lbl:'Running / Final Bill',amt:info.billAmt,ic:'receipt_long'}
   };
   const curMeta=stgMeta[stg]||stgMeta.estimate;
   const stageChipTxt=curMeta.amt>0?`${curMeta.lbl} • ${fmtCompactRs(curMeta.amt)}`:curMeta.lbl;
   const metaSub=[targetP.meta?.dept,targetP.meta?.district].filter(Boolean).join(' • ');
   const jumpBtns=`<button type="button" class="dash-res-jump is-meta ${stg==='projinfo'?'is-cur':''}" onclick="openProjectStage('${targetP.id}','projinfo')"><span class="material-icons" style="font-size:11.5px;">tune</span>Details</button><span class="dash-res-sep" aria-hidden="true"></span>`+[
    ['rce','RCE'],
    ['estimate','Estimate'],
    ['bill','Bills']
   ].map(([k,lbl])=>`<button type="button" class="dash-res-jump ${stg===k?'is-cur':''}" onclick="openProjectStage('${targetP.id}','${k}')">${lbl}</button>`).join('');
   resEl.style.display='flex';
   if(topRow) topRow.style.gridTemplateColumns='';
   resEl.innerHTML=`<div class="dash-res-body">
    <div class="dash-res-top">
     <span class="dash-res-kicker"><span class="dash-res-dot" aria-hidden="true"></span>Continue working</span>
     <span class="dash-res-stage-pill mono"><span class="material-icons" style="font-size:12px;">${curMeta.ic}</span>${esc(stageChipTxt)}</span>
    </div>
    <div class="dash-res-title" title="${esc(targetP.meta.work)}">${esc(targetP.meta.work)}</div>
    <div class="dash-res-foot">
     <div class="dash-res-stages">${jumpBtns}</div>
     ${metaSub?`<span class="dash-res-meta" title="${esc(metaSub)}">${esc(metaSub)}</span>`:''}
    </div>
   </div>
   <button type="button" class="btn btn-primary btn-sm dash-res-btn" onclick="openProjectStage('${targetP.id}','${stg}')">Resume <span class="material-icons" style="font-size:15px;">arrow_forward</span></button>`;
  } else {
   resEl.style.display='none';
   if(topRow) topRow.style.gridTemplateColumns='1fr';
  }
 }

 // 4. Filter & Sort Projects
 const cntAll=enriched.length;
 const cntRce=enriched.filter(x=>x.rceAmt>0).length;
 const cntEst=enriched.filter(x=>x.estAmt>0).length;
 const cntBill=enriched.filter(x=>x.billAmt>0).length;
 if($('pfcAll')) $('pfcAll').textContent=cntAll;
 if($('pfcRce')) $('pfcRce').textContent=cntRce;
 if($('pfcEst')) $('pfcEst').textContent=cntEst;
 if($('pfcBill')) $('pfcBill').textContent=cntBill;
 if($('projStageChips')) $('projStageChips').querySelectorAll('[data-pstage]').forEach(b=>b.classList.toggle('on',b.dataset.pstage===PROJ_STAGE_FILTER));
 const q=(PROJ_SEARCH_Q||'').trim().toLowerCase();
 let list=enriched.filter(({p,rceAmt,estAmt,billAmt})=>{
  if(PROJ_STAGE_FILTER==='rce'&&!(rceAmt>0)) return false;
  if(PROJ_STAGE_FILTER==='estimate'&&!(estAmt>0)) return false;
  if(PROJ_STAGE_FILTER==='bill'&&!(billAmt>0)) return false;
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
   subtitle:'Try a different search keyword or reset the active stage filter.',
   secondaryLabel:'Clear Filters',
   secondaryOnclick:"PROJ_SEARCH_Q='';PROJ_STAGE_FILTER='all';if($('projSearchInput'))$('projSearchInput').value='';renderProjects();"
  });
  return;
 }

 if(PROJ_VIEW_MODE==='table'){
  $('projectList').innerHTML=`<div style="overflow-x:auto;"><table class="std">
   <thead><tr><th>Name of Work</th><th style="width:148px;">Area / Updated</th><th class="r" style="width:112px;">RCE (PAR)</th><th class="r" style="width:118px;">Estimate</th><th class="r" style="width:112px;">Bill</th><th class="r" style="width:42px;"></th></tr></thead>
   <tbody>${list.map(({p,rceAmt,estAmt,billAmt})=>{
    const cTs=inferProjCreatedAt(p), uTs=p.updatedAt||cTs;
    const tsTip=`Created: ${fmtFullProjTs(cTs)}\nLast Edited: ${fmtFullProjTs(uTs)}`;
    return `<tr style="${p.id===ACTIVE_ID?'background:var(--primary-soft);':''}">
    <td>
     <div style="font-weight:600; color:var(--text); cursor:pointer; line-height:1.35;" onclick="openProjectStage('${p.id}','project')">${esc(p.meta.work)}</div>
     <div class="mu" style="font-size:11.5px; margin-top:2px;">${esc([p.meta.dept,p.meta.district,p.meta.loc].filter(Boolean).join(' • '))}</div>
    </td>
    <td class="proj-ts-cell" title="${esc(tsTip)}">
     <div>${p.meta.area==='urban'?'Urban':'Rural'} • ${fmtDMY(p.meta.date)}</div>
     <div class="mu" style="font-size:10px;">Ed. ${esc(fmtShortProjTs(uTs))}</div>
    </td>
    <td class="r"><button type="button" class="btn btn-ghost btn-sm mono ${rceAmt?'':'proj-amt-zero'}" style="padding:3px 7px; border-color:transparent; background:transparent; color:${rceAmt?'var(--text)':'var(--subtext)'}; font-weight:${rceAmt?'700':'400'};" onclick="openProjectStage('${p.id}','rce')" title="${rceAmt?`Exact: ₹${f2(rceAmt)}`:'Start Rough Cost (PAR)'}">${rceAmt?fmtCompactRs(rceAmt):'—'}</button></td>
    <td class="r"><button type="button" class="btn btn-ghost btn-sm mono ${estAmt?'':'proj-amt-zero'}" style="padding:3px 7px; border-color:transparent; background:transparent; color:${estAmt?'var(--primary)':'var(--subtext)'}; font-weight:${estAmt?'700':'400'};" onclick="openProjectStage('${p.id}','estimate')" title="${estAmt?`Exact: ₹${f2(estAmt)}`:'Start Detailed Estimate'}">${estAmt?fmtCompactRs(estAmt):'—'}</button></td>
    <td class="r"><button type="button" class="btn btn-ghost btn-sm mono ${billAmt?'':'proj-amt-zero'}" style="padding:3px 7px; border-color:transparent; background:transparent; color:${billAmt?'var(--success)':'var(--subtext)'}; font-weight:${billAmt?'700':'400'};" onclick="openProjectStage('${p.id}','bill')" title="${billAmt?`Exact: ₹${f2(billAmt)}`:'Open Running / Final Bills'}">${billAmt?fmtCompactRs(billAmt):'—'}</button></td>
    <td class="proj-act-cell">
     <button type="button" class="proj-more-btn" onclick="openProjRowMenu(this,'${p.id}')" title="Project actions" aria-label="Project actions"><span class="material-icons" style="font-size:18px;">more_vert</span></button>
    </td>
   </tr>`;}).join('')}</tbody>
  </table></div>`;
 } else {
  $('projectList').innerHTML=`<div class="proj-tiles-grid">${list.map(({p,rceAmt,estAmt,billAmt})=>{
   const cTs=inferProjCreatedAt(p), uTs=p.updatedAt||cTs;
   const tsTip=`Created: ${fmtFullProjTs(cTs)}\nLast Edited: ${fmtFullProjTs(uTs)}`;
   return `<div class="proj-tile ${p.id===ACTIVE_ID?'active-folder':''}">
   <div>
    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
     <div style="font-size:14px; font-weight:600; color:var(--text); cursor:pointer; line-height:1.35; flex:1;" onclick="openProjectStage('${p.id}','project')">${esc(p.meta.work)}</div>
     <button type="button" class="proj-more-btn" onclick="openProjRowMenu(this,'${p.id}')" title="Project actions" aria-label="Project actions"><span class="material-icons" style="font-size:18px;">more_vert</span></button>
    </div>
    <div class="mu" style="margin-top:4px; font-size:11.5px;">${esc([p.meta.dept,p.meta.district,p.meta.area==='urban'?'Urban':'Rural'].filter(Boolean).join(' • '))}</div>
    <div class="mu" style="margin-top:2px; font-size:10.5px;" title="${esc(tsTip)}">Created ${esc(fmtShortProjTs(cTs))} • Edited ${esc(fmtShortProjTs(uTs))}</div>
   </div>
   <div class="proj-stage-strip">
    <button type="button" class="proj-stage-pill" title="${rceAmt?`Exact: ₹${f2(rceAmt)}`:'Start Rough Cost (PAR)'}" onclick="openProjectStage('${p.id}','rce')"><span class="ps-lbl">RCE (PAR)</span><span class="ps-val ${rceAmt?'':'is-zero'}">${rceAmt?fmtCompactRs(rceAmt):'—'}</span></button>
    <button type="button" class="proj-stage-pill" title="${estAmt?`Exact: ₹${f2(estAmt)}`:'Start Detailed Estimate'}" onclick="openProjectStage('${p.id}','estimate')"><span class="ps-lbl">Estimate</span><span class="ps-val ${estAmt?'':'is-zero'}">${estAmt?fmtCompactRs(estAmt):'—'}</span></button>
    <button type="button" class="proj-stage-pill" title="${billAmt?`Exact: ₹${f2(billAmt)}`:'Open Running / Final Bills'}" onclick="openProjectStage('${p.id}','bill')"><span class="ps-lbl">${p.bill.billType==='final'?'Final Bill':'R.A. Bill'}</span><span class="ps-val ${billAmt?'':'is-zero'}">${billAmt?fmtCompactRs(billAmt):'—'}</span></button>
   </div>
  </div>`;}).join('')}</div>`;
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
$('projStageChips')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-pstage]'); if(!b)return;
 PROJ_STAGE_FILTER=b.dataset.pstage||'all';
 renderProjects();
});

// Dashboard Quick Actions: Create NS Item, Rate Library, Marketplace
$('btnDashCreateNs')?.addEventListener('click',()=>openNsCreateModal(null,null));

// Custom Rate Library Storage (kept for Marketplace compatibility)
window.savePrefsLocal=()=>{
 try{
  const uid=sbSession?.user?.id;
  if(uid) localStorage.setItem(uKey('cm_prefs',uid),JSON.stringify(PREFS));
  else localStorage.setItem('cm_prefs',JSON.stringify(PREFS));
 }catch(_){}
};
window.persistPrefsLocalAndCloud=(debounceMs=600)=>{
 window.savePrefsLocal();
 if(sbClient&&sbSession?.user){
  const run=()=>Promise.resolve(sbClient.rpc('save_rce_preferences',{p_prefs:PREFS})).catch(()=>{});
  if(typeof scheduleCloudTask==='function'&&debounceMs>0) scheduleCloudTask('cm_prefs_sync',run,debounceMs);
  else run();
 }
};
function getRateLibraries(){
 const k=sbSession?.user?.id?uKey('cm_rate_libraries',sbSession.user.id):'cm_rate_libraries';
 try{return JSON.parse(localStorage.getItem(k)||'{}');}catch(_){return {};}
}
function saveRateLibraries(libs){
 const k=sbSession?.user?.id?uKey('cm_rate_libraries',sbSession.user.id):'cm_rate_libraries';
 try{localStorage.setItem(k,JSON.stringify(libs));}catch(_){}
 PREFS={...PREFS,rateLibraries:libs};
 window.persistPrefsLocalAndCloud();
}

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
 if(!crypto?.subtle) throw new Error('This browser does not support encrypted backups. Try Chrome or Edge.');
 const acct=String(accountEmail||'').trim().toLowerCase();
 if(accountLock && !acct) throw new Error('Sign in required to lock a vault to your account.');
 const flags=(passphrase?1:0)|(accountLock?2:0);
 const cleanProj=sanitizeVaultData(project);
 const canonicalJson=JSON.stringify(cleanProj);
 const checksum=await sha256Hex(new TextEncoder().encode(canonicalJson));
 const envelope={v:CMVT_VER,app:'CivilMate-India',exportedAt:new Date().toISOString(),exportedBy:accountLock?acct:'',checksum,project:cleanProj};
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
 return (typeof window.normalizeProjectToolLinks==='function'?window.normalizeProjectToolLinks(np):np);
}
async function decryptProjectVault(arrayBuffer,{passphrase='',accountEmail=''}={}){
 if(!crypto?.subtle) throw new Error('This browser does not support encrypted backups. Try Chrome or Edge.');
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
 const veBadge=$('veSecBadge');
 if(veBadge){veBadge.className='pill pill-amber';veBadge.innerHTML='<span class="material-icons" style="font-size:12px;">info</span> Portable Backup &bull; Integrity-Checked (Enable Passphrase for Confidentiality)';}
 $('vePass1').value=''; $('vePass2').value=''; $('veShowPass').checked=false;
 $('vePass1').type='password'; $('vePass2').type='password';
 $('veErr').style.display='none';
 $('vaultExportModal').classList.add('open');
};
$('veUsePass')?.addEventListener('change',e=>{
 $('vePassWrap').style.display=e.target.checked?'grid':'none';
 const veBadge=$('veSecBadge');
 if(veBadge){
  if(e.target.checked){veBadge.className='pill pill-green';veBadge.innerHTML='<span class="material-icons" style="font-size:12px;">verified_user</span> Password-Protected Backup &bull; End-to-End Encrypted';}
  else{veBadge.className='pill pill-amber';veBadge.innerHTML='<span class="material-icons" style="font-size:12px;">info</span> Portable Backup &bull; Integrity-Checked (Enable Passphrase for Confidentiality)';}
 }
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
  if(pw.length<8){errEl.textContent='Passphrase must be at least 8 characters (12+ recommended).';errEl.style.display='block';$('vePass1').focus();return;}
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
 editProjId=id||null; const proj=id?PROJECTS.find(x=>x.id===id):null; const m=(proj&&proj.meta)?proj.meta:{...PREFS,work:'',loc:'',tehsil:PREFS.block||'',district:PREFS.district||'',date:new Date().toISOString().slice(0,10)};
 const normM={...m,area:(m.area||PREFS.area||'rural')};
 ['work','area','date','loc','tehsil','district','dept','circle','division','subdiv','office'].forEach(k=>{
  const el=$('pm'+k[0].toUpperCase()+k.slice(1));
  if(el){ el.value=normM[k]||''; if(el.tagName==='SELECT') syncSearchableSelect(el); }
 });
 $('pmOptDetails').open=false;
 $('projModal').classList.add('open');
 setTimeout(()=>{try{$('pmWork').focus();$('pmWork').select();}catch(_){}},30);
};
function saveProjModal(targetView){
 const meta={};['work','area','date','loc','tehsil','district','dept','circle','division','subdiv','office'].forEach(k=>meta[k]=$('pm'+k[0].toUpperCase()+k.slice(1)).value.trim());
 meta.work=meta.work||'Untitled Work';
 meta.area=meta.area||'rural';
 const nowIso=new Date().toISOString();
 if(editProjId){
  const existing=PROJECTS.find(x=>x.id===editProjId);
  if(existing){existing.meta=existing.meta||{};Object.assign(existing.meta,meta);existing.updatedAt=nowIso;if(!existing.createdAt)existing.createdAt=inferProjCreatedAt(existing)||nowIso;}
 }
 else{
  resetRceUiState();
  const np={id:'proj_'+Date.now(),meta,createdAt:nowIso,updatedAt:nowIso,rce:{ext:{storeys:1,fire:'0',height:3.6,depth:1.2,sbc:0,raft:false,pile:false,sulph:false,heavy:false,phBase:'base'},items:[],charges:defRceCharges()},estimate:{hsrCharges:defDeHsrCharges(),nsCharges:defDeNsCharges(),components:[]},dnit:defDnitState(),variations:[],activeVarIdx:0,bill:defBillState(),activeBillTab:'dnit'};
  PROJECTS.unshift(np); ACTIVE_ID=np.id;
  LAST_OPENED={id:np.id,stage:targetView||'rce'};
  if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_last_opened',sbSession.user.id),JSON.stringify(LAST_OPENED));}catch(_){}
 }
 $('projModal').classList.remove('open');
 if(targetView==='rce'){switchView('rce');toast('Project saved — ready for Rough Cost (PAR)!');}
 else if(targetView==='estimate'){switchView('estimate');toast('Project saved — ready to add items!');}
 else if(targetView==='bill'){switchView('bill');toast('Project saved — ready for DNIT & Bills!');}
 else{renderAll();toast('Project folder saved!');}
}
$('btnNewProjectModal').onclick=()=>openProjModal(null);
$('pmSaveBtn').onclick=()=>saveProjModal(null);
$('pmSaveRceBtn').onclick=()=>saveProjModal('rce');
$('pmSaveOpenBtn').onclick=()=>saveProjModal('estimate');
if($('pmSaveBillBtn')) $('pmSaveBillBtn').onclick=()=>saveProjModal('bill');
$('btnPmDatePick')?.addEventListener('click',()=>{
 const inp=$('pmDate'); if(!inp) return;
 if(typeof inp.showPicker==='function'){ try{inp.showPicker();return;}catch(_){} }
 inp.focus();
});
$('pmWork')?.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); saveProjModal(null); }
});

// Shared Safe Formula Evaluator
function evalExpr(expr,vals){
 const clean=String(expr||'A').replace(/[^0-9A-Za-z+\-*/().\s]/g,'').trim()||'A';
 const rep=clean.replace(/\b(CIVIL|BLDG|SITE|A1|A2|[A-Z])\b/gi,m=>vals[m.toUpperCase()]!==undefined?`(${+vals[m.toUpperCase()]||0})`:'0');
 if(/[^0-9+\-*/().\s]/.test(rep))return 0;
 try{const v=Function('"use strict";return ('+rep+')')();return Number.isFinite(v)?v:0;}catch(_){return 0;}
}

// Reusable Floating Info-Icon Tooltip Controller
(function initInfoTipController(){
 let pop=null, pinnedBtn=null;
 const ensurePop=()=>{
  if(pop) return pop;
  pop=document.createElement('div');
  pop.id='cmInfoTipPop';
  pop.setAttribute('role','tooltip');
  document.body.appendChild(pop);
  return pop;
 };
 const hideTip=()=>{if(pop){pop.classList.remove('show');}pinnedBtn=null;};
 const showTip=btn=>{
  const msg=btn?.getAttribute('data-tip'); if(!msg) return;
  const el=ensurePop();
  el.textContent=msg;
  el.style.left='-9999px'; el.style.top='-9999px';
  el.classList.add('show');
  const br=btn.getBoundingClientRect(), pr=el.getBoundingClientRect();
  let top=br.top-pr.height-8;
  if(top<10) top=br.bottom+8;
  let left=br.left+br.width/2-pr.width/2;
  left=Math.max(10,Math.min(left,window.innerWidth-pr.width-10));
  el.style.top=`${Math.round(top)}px`;
  el.style.left=`${Math.round(left)}px`;
 };
 document.addEventListener('mouseover',e=>{const b=e.target.closest('.info-tip-btn[data-tip]');if(b&&!pinnedBtn)showTip(b);});
 document.addEventListener('mouseout',e=>{const b=e.target.closest('.info-tip-btn[data-tip]');if(b&&!pinnedBtn)hideTip();});
 document.addEventListener('focusin',e=>{const b=e.target.closest('.info-tip-btn[data-tip]');if(b)showTip(b);});
 document.addEventListener('focusout',e=>{const b=e.target.closest('.info-tip-btn[data-tip]');if(b&&pinnedBtn!==b)hideTip();});
 document.addEventListener('click',e=>{
  const b=e.target.closest('.info-tip-btn[data-tip]');
  if(b){
   e.preventDefault(); e.stopPropagation();
   if(pinnedBtn===b){hideTip();}else{pinnedBtn=b;showTip(b);}
   return;
  }
  if(pinnedBtn) hideTip();
 },true);
 document.addEventListener('click',e=>{
  const pill=e.target.closest?.('.res-info-wrap > .res-src-pill');
  if(pill){
   const wrap=pill.closest('.res-info-wrap');
   const wasOpen=wrap.classList.contains('is-open');
   document.querySelectorAll('.res-info-wrap.is-open').forEach(el=>el.classList.remove('is-open'));
   if(!wasOpen) wrap.classList.add('is-open');
   return;
  }
  if(!e.target.closest?.('.res-info-pop')){
   document.querySelectorAll('.res-info-wrap.is-open').forEach(el=>el.classList.remove('is-open'));
  }
 });
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
   if(pop?.classList.contains('show')) hideTip();
   document.querySelectorAll('.res-info-wrap.is-open').forEach(el=>el.classList.remove('is-open'));
  }
 });
 window.addEventListener('scroll',hideTip,true);
})();

// RCE Engine (Full Haryana PWD B&R PAR + Building/Foundation Sub-Rows + E.I. + A/B/C Charges)
const upStep=x=>Math.ceil(+Number(x||0).toFixed(6));
function rceExtras(e){
 const gf=[],all=[];
 const storeys=+(e?.storeys||1), height=+(e?.height||3.6), depth=+(e?.depth||1.2), sbc=+(e?.sbc||0), sbcVal=+(e?.sbcVal||0), fire=+(e?.fire||0);
 const storeyExtra=storeys>3?(storeys-3)*800:0;
 if(storeyExtra>0)gf.push([`Extra for multi-storey foundation (>3 storeys: ${storeys-3} addl. storey${storeys-3>1?'s':''} @ ₹800/sqm on GF area, PWD Cond. ii)`,storeyExtra,'storey']);
 if(e?.raft)gf.push(['Extra for Raft foundation on Ground Floor area (PWD Cond. iii)',4200,'raft']);
 if(e?.pile)gf.push(['Extra for Pile foundation on Ground Floor area (PWD Cond. iv)',13000,'pile']);
 if(e?.sulph)gf.push(['Extra for Sulphate / chloride prone soil protection on GF area (PWD Cond. viii)',300,'sulph']);
 if(sbc>0){
  const sbcLbl=(sbcVal>0&&sbcVal<10)
   ?`Extra for Low Safe Bearing Capacity (Site SBC ${sbcVal} T/sqm < 10 T/sqm) on GF area (PWD Cond. ix)`
   :'Extra for Low Safe Bearing Capacity (<10 T/sqm) on GF area (PWD Cond. ix)';
  gf.push([sbcLbl,sbc,'sbc']);
 }
 if(depth>1.2){const st=upStep((depth-1.2)/0.3);gf.push([`Extra for deeper foundation (${depth}m: ${st}×0.3m above 1.2m @ ₹125/sqm on GF area, PWD Cond. xiii)`,st*125,'depth']);}
 if(fire>0){
  const fireDesc=fire===500?'Wet riser not required':(fire===1000?'Wet riser system':(fire===1500?'Wet riser + sprinkler system':'As selected'));
  all.push([`Fire fighting system — ${fireDesc} (PWD Cond. v)`,fire,'fire']);
 }
 if(height>3.6){const st=upStep((height-3.6)/0.3);all.push([`Extra floor height (${height}m: ${st}×0.3m above 3.6m @ ₹300/sqm, PWD Cond. xii)`,st*300,'height']);}
 if(e?.heavy)all.push(['Extra for heavy load (>700 to 1200 kg/sqm) structural members (PWD Cond. xvi)',1800,'heavy']);
 return{gf,all,storeyExtra,gfAdd:gf.reduce((s,x)=>s+x[1],0),allAdd:all.reduce((s,x)=>s+x[1],0)};
}
function isBuildingRceItem(it,c){
 const cat=c||(PAR_CIVIL.find(x=>x.id===it?.cat)||PAR_CIVIL[0]);
 return cat.k==='b'||cat.k==='ei';
}
function getRceBldgDisciplines(it,c){
 const cat=c||(PAR_CIVIL.find(x=>x.id===it?.cat)||PAR_CIVIL[0]);
 if(cat.k==='ei') return {civil:false,ph:false,ei:true};
 if(cat.k!=='b') return {civil:false,ph:false,ei:false};
 const defPh=cat.ph>0||cat.er>0||cat.eu>0||+it.phI>0||+it.phE>0;
 const defEi=!!(it.pk||(it.customEl||[]).some(ce=>ce&&ce.on));
 return {
  civil:it.incCivil!==undefined?!!it.incCivil:true,
  ph:it.incPh!==undefined?!!it.incPh:defPh,
  ei:it.incEi!==undefined?!!it.incEi:defEi
 };
}
function getBuildingExt(p,it){
 const base=p?.rce?.ext||{};
 const useCustom=!!(it&&it.condCustom&&it.cond);
 const src=useCustom?{...base,...it.cond}:{...base};
 if(useCustom&&!it.cond.soilCustom){
  src.sulph=!!base.sulph;
  src.sbc=+(base.sbc||0);
  src.sbcVal=+(base.sbcVal||0);
  src.sbcOn=!!base.sbcOn;
 }
 src.storeys=+((it&&it.storeys!==undefined&&it.storeys!==''&&it.storeys!=null)?it.storeys:(useCustom&&it.cond.storeys!=null?it.cond.storeys:(base.storeys||1)))||1;
 src.fire=String(src.fire??'0');
 src.height=+(src.height||3.6)||3.6;
 src.depth=+(src.depth||1.2)||1.2;
 src.sbc=+(src.sbc||0)||0;
 src.sbcVal=+(src.sbcVal||0)||0;
 src.raft=!!src.raft;
 src.pile=!!src.pile;
 src.sulph=!!src.sulph;
 src.heavy=!!src.heavy;
 src.phBase=base.phBase==='civil'?'civil':'base';
 return src;
}
function getRceBldgIndices(p){
 const out=[];
 (p?.rce?.items||[]).forEach((it,i)=>{if(isBuildingRceItem(it))out.push(i);});
 return out;
}
function getCivilBuildingIndices(p){
 const out=[];
 (p?.rce?.items||[]).forEach((it,i)=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  if(isBuildingRceItem(it,c)&&getRceBldgDisciplines(it,c).civil) out.push(i);
 });
 return out;
}
function getRceSiteIndices(p){
 const out=[];
 (p?.rce?.items||[]).forEach((it,i)=>{if(!isBuildingRceItem(it))out.push(i);});
 return out;
}
function calcRce(p){
 if(!p)return{R:[],T:[],sub:0,subCivil:0,subBal:0,civilBase:0,civilBaseCiv:0,civilBaseBal:0,bldgCost:0,bldgCiv:0,bldgBal:0,siteCost:0,siteCiv:0,siteBal:0,totalCivil:0,totalPh:0,eiTotal:0,bldgCnt:0,civBldgCnt:0,siteCnt:0,onlyEi:false,grand:0,grandCiv:0,grandBal:0,taxInfo:[],vals:{A:0,BLDG:0,CIVIL:0,SITE:0},ex:{gfAdd:0,allAdd:0,storeyExtra:0,gf:[],all:[]},perBldgEx:[],itemStats:[]};
 const baseEx=rceExtras(p.rce.ext), R=[], itemStats=[], perBldgEx=[];
 let sub=0, subCivil=0, subBal=0, civilBase=0, civilBaseCiv=0, civilBaseBal=0, bldgCost=0, bldgCiv=0, bldgBal=0, siteCost=0, siteCiv=0, siteBal=0;
 let totalCivil=0, totalPh=0, eiTotal=0, bldgCnt=0, civBldgCnt=0, siteCnt=0, itemSr=0;
 const phBaseMode=p.rce.ext?.phBase==='civil'?'civil':'base';
 const pushRow=(row,splitBucket,isBldg)=>{
  const isBal=splitBucket==='balance';
  const amt=+row.a||0, aCivil=isBal?0:amt, aBal=isBal?amt:0;
  sub+=amt; subCivil+=aCivil; subBal+=aBal;
  if(isBldg){bldgCost+=amt; bldgCiv+=aCivil; bldgBal+=aBal;}
  else {siteCost+=amt; siteCiv+=aCivil; siteBal+=aBal;}
  R.push({...row,aCivil,aBal,part:isBldg?'bldg':'site'});
 };
 (p.rce.items||[]).forEach((it,i)=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  const rate=it.rate!==''&&it.rate!=null?+it.rate:c.r;
  const nm=it.d||c.n;
  const itemSplit=it.split==='balance'?'balance':'civil';
  if(isBuildingRceItem(it,c)){
   bldgCnt++;
   itemSr++;
   const disc=getRceBldgDisciplines(it,c);
   const q=it.u==='sft'?(+it.q||0)*SQFT:(+it.q||0);
   const bExt=getBuildingExt(p,it);
   const bEx=rceExtras(bExt);
   perBldgEx[i]=bEx;
   if(disc.civil) civBldgCnt++;
   let civ=0, pha=0, phaInt=0, phaExt=0, pi=0, pe=0, itemEi=0, eiActiveCount=0;
   const applyAll=disc.civil&&(it.applyAll!==undefined?!!it.applyAll:!c.noAll);
   const applyGf=disc.civil&&(it.applyGf!==undefined?!!it.applyGf:!c.noGf);
   const itemAllExtras=applyAll?bEx.all:[];
   const itemGfExtras=applyGf?bEx.gf.filter(x=>!(it.cat==='lb'&&x[2]==='storey')):[];
   const itemAllAdd=itemAllExtras.reduce((s,x)=>s+x[1],0);
   const itemGfRate=itemGfExtras.reduce((s,x)=>s+x[1],0);
   const baseCiv=disc.civil?q*rate:0;
   let allA=0, gfQ=0, gfA=0;
   if(disc.civil){
    allA=q*itemAllAdd;
    if(itemGfRate>0){
     if(it.gf!==''&&it.gf!=null&&+it.gf>=0) gfQ=it.u==='sft'?(+it.gf*SQFT):+it.gf;
     else if(applyGf) gfQ=bExt.storeys>1?q/bExt.storeys:q;
    }
    gfA=gfQ*itemGfRate;
    civ=baseCiv+allA+gfA;
    totalCivil+=civ;
    civilBase+=baseCiv;
    if(itemSplit==='balance') civilBaseBal+=baseCiv; else civilBaseCiv+=baseCiv;
    pushRow({sr:itemSr,d:nm+(it.u==='sft'?` [${it.q} sft]`:''),q,u:'Sqm.',r:rate,a:baseCiv},itemSplit,true);
    itemAllExtras.forEach(([lbl,rt])=>{pushRow({sr:'',isSub:true,d:'Add: '+lbl,q,u:'Sqm.',r:rt,a:q*rt},itemSplit,true);});
    if(gfQ>0) itemGfExtras.forEach(([lbl,rt])=>{pushRow({sr:'',isSub:true,d:'Add: '+lbl,q:gfQ,u:'Sqm.',r:rt,a:gfQ*rt},itemSplit,true);});
   }
   const eiLines=[];
   if(disc.ei){
    const pkg=PAR_EI_PKGS[it.pk];
    if(pkg&&it.el)[...pkg.lines,...PAR_EI_CM].forEach(l=>{
     const e=it.el[l.c];if(!e||!e.on)return;
     const er=e.r!==''&&e.r!=null?+e.r:l.r;
     const eq=l.b==='S'?q:(e.q===''||e.q==null?(l.b==='N'?1:0):+e.q);
     const ea=eq*er;
     const ls=e.split||(l.c==='est'?'balance':(disc.civil?'civil':itemSplit));
     eiLines.push({lbl:l.l,q:eq,u:RCE_EI_U[l.b]||l.b,r:er,a:ea,split:ls,isPlinth:l.b==='S'});
    });
    (it.customEl||[]).forEach(ce=>{
     if(!ce||!ce.on)return;
     const eq=+ce.q||0,er=+ce.r||0,ea=eq*er;
     const ls=ce.split||(disc.civil?'civil':itemSplit);
     eiLines.push({lbl:ce.l||'Custom E.I.',q:eq,u:ce.u||'Nos.',r:er,a:ea,split:ls,isPlinth:false});
    });
    eiActiveCount=eiLines.length;
    if(!disc.civil){
     if(!eiLines.length){
      pushRow({sr:itemSr,d:nm+(it.u==='sft'?` [${it.q} sft]`:''),q,u:'Sqm.',r:0,a:0},itemSplit,true);
     } else {
      eiLines.forEach((ln,li)=>{
       itemEi+=ln.a; eiTotal+=ln.a;
       const descTxt=it.d?(eiLines.length===1?`${it.d}${it.u==='sft'&&ln.isPlinth?` [${it.q} sft]`:''}`:(li===0?`${it.d} — ${ln.lbl}`:ln.lbl)):ln.lbl;
       pushRow({sr:li===0?itemSr:'',isSub:li>0,d:descTxt,q:ln.q,u:ln.u,r:ln.r,a:ln.a},ln.split,true);
      });
     }
    } else {
     eiLines.forEach(ln=>{
      itemEi+=ln.a; eiTotal+=ln.a;
      pushRow({sr:'',isSub:true,d:'Add E.I.: '+ln.lbl,q:ln.q,u:ln.u,r:ln.r,a:ln.a},ln.split,true);
     });
    }
   }
   if(disc.ph){
    pi=it.phI!==''&&it.phI!=null?+it.phI:(c.k==='b'?c.ph:0);
    const phEMode=it.phEMode==='ls'?'ls':'pct';
    pe=phEMode==='pct'?(it.phE!==''&&it.phE!=null?+it.phE:(c.k==='b'?(p.meta.area==='rural'?c.er:c.eu):0)):0;
    const phRefAmt=disc.civil?(phBaseMode==='civil'?civ:baseCiv):(q*(c.r||0));
    const refLbl=disc.civil?(phBaseMode==='civil'?'civil cost':'base plinth'):'ref. civil plinth';
    let phEmitted=0;
    if(pi>0){
     phaInt=phRefAmt*pi/100; pha+=phaInt; totalPh+=phaInt;
     const firstStandalone=!disc.civil&&!eiLines.length&&phEmitted===0;
     pushRow({sr:firstStandalone?itemSr:'',isSub:!firstStandalone,d:`Add Internal Public Health (Water Supply & Sanitary) @ ${pi}% on ${refLbl}`,q:'',u:'',r:'',a:phaInt},itemSplit,true);
     phEmitted++;
    }
    if(phEMode==='ls'){
     const lsAmt=+(it.phELs||0)||0;
     if(lsAmt>0){
      phaExt=lsAmt; pha+=phaExt; totalPh+=phaExt;
      const firstStandalone=!disc.civil&&!eiLines.length&&phEmitted===0;
      pushRow({sr:firstStandalone?itemSr:'',isSub:!firstStandalone,d:'Add External Public Health (L.S.)',q:1,u:'L.S.',r:lsAmt,a:phaExt},itemSplit,true);
      phEmitted++;
     }
    } else if(pe>0){
     phaExt=phRefAmt*pe/100; pha+=phaExt; totalPh+=phaExt;
     const firstStandalone=!disc.civil&&!eiLines.length&&phEmitted===0;
     const areaLbl=p.meta.area==='rural'?'Rural':'Urban';
     pushRow({sr:firstStandalone?itemSr:'',isSub:!firstStandalone,d:`Add External Public Health (Water Supply & Sewerage — ${areaLbl}) @ ${pe}% on ${refLbl}`,q:'',u:'',r:'',a:phaExt},itemSplit,true);
     phEmitted++;
    }
   }
   if(!disc.civil && !disc.ei && !disc.ph){
    pushRow({sr:itemSr,d:nm+' (no discipline enabled)',q,u:'Sqm.',r:0,a:0},itemSplit,true);
   }
   itemStats[i]={isBldg:true,isEiOnly:!disc.civil&&!disc.ph&&disc.ei,disc,baseRate:rate,itemAllAdd,itemGfRate,effAllRate:rate+itemAllAdd,effGfRate:rate+itemAllAdd+itemGfRate,itemAllExtras,itemGfExtras,q,gfQ,baseCiv,allA,gfA,civ,itemEi,pha,phaInt,phaExt,pi,pe,total:civ+itemEi+pha,eiActiveCount,storeys:bExt.storeys,condCustom:!!it.condCustom};
  } else {
   siteCnt++;
   itemSr++;
   let row=null, total=0;
   if(c.k==='a'){
    const raw=(it.n!=null&&it.l!=null&&it.l!=='')?(+it.n||1)*(+it.l||0)*(+it.b||1):(+it.q||0);
    const isCustomArea=(it.cat==='ca');
    if(it.u==='sft' && isCustomArea){
     total=raw*rate;
     row={sr:itemSr,d:nm,q:raw,u:'Sft.',r:rate,a:total};
    } else {
     const s=it.u==='sft'?raw*SQFT:raw; total=s*rate;
     row={sr:itemSr,d:nm+(it.u==='sft'?` [${f2(raw)} sft]`:''),q:s,u:'Sqm.',r:rate,a:total};
    }
   } else if(c.k==='l'){
    const raw=(it.n!=null&&it.l!=null&&it.l!=='')?((+it.n||1)*(+it.l||0)-(+it.ded||0)):(+it.q||0);
    const isCustomLin=(it.cat==='cl');
    if(it.u==='rft' && isCustomLin){
     total=raw*rate;
     row={sr:itemSr,d:nm,q:raw,u:'Rft.',r:rate,a:total};
    } else {
     const m=it.u==='rft'?raw*FT:raw; total=m*rate;
     row={sr:itemSr,d:nm+(it.u==='rft'?` [${f2(raw)} rft]`:''),q:m,u:'Rmt.',r:rate,a:total};
    }
   } else if(c.k==='ls'){
    const n=(it.n!==''&&it.n!=null)?(+it.n||0):1; total=n*rate;
    row={sr:itemSr,d:nm,q:n,u:'L.S.',r:rate,a:total};
   } else {
    const hasDim=[it.n,it.l,it.b,it.h].some(v=>v!==''&&v!=null);
    const q=(it.q!==''&&it.q!=null)?(+it.q||0):(hasDim?(+it.n||1)*(+it.l||1)*(+it.b||1)*(+it.h||1):0); total=q*rate;
    row={sr:itemSr,d:nm,q,u:it.u||'unit',r:rate,a:total};
   }
   pushRow(row,itemSplit,false);
   itemStats[i]={isBldg:false,total};
  }
 });
 const T=[]; let run=sub, runCiv=subCivil, runBal=subBal;
 T.push(['Sub-total (A)',sub,'',subCivil,subBal]);
 const vals={A:sub,BLDG:bldgCost,CIVIL:civilBase,SITE:siteCost}, valsCiv={A:subCivil,BLDG:bldgCiv,CIVIL:civilBaseCiv,SITE:siteCiv}, valsBal={A:subBal,BLDG:bldgBal,CIVIL:civilBaseBal,SITE:siteBal};
 let code=66; const letters=['A'], taxInfo=[];
 (p.rce.charges||[]).forEach((ch,idx)=>{
  if(!ch.on){taxInfo[idx]={letter:'',amt:0,expr:''};return;}
  const letter=String.fromCharCode(code++), sign=ch.op==='-'?-1:1, verb=ch.op==='-'?'Less':'Add';
  if(ch.mode==='ls'){
   const amt=(+ch.pct||0)*sign;
   let amtCiv=amt, amtBal=0;
   if(ch.split==='balance'){amtCiv=0;amtBal=amt;}
   else if(ch.split==='civil'){amtCiv=amt;amtBal=0;}
   else if(sub>0){amtCiv=amt*(subCivil/sub);amtBal=amt*(subBal/sub);}
   run+=amt; runCiv+=amtCiv; runBal+=amtBal;
   vals[letter]=amt; valsCiv[letter]=amtCiv; valsBal[letter]=amtBal;
   T.push([`${letter}. ${verb} ${ch.name} (Lump Sum)`,amt,'',amtCiv,amtBal]);letters.push(letter);taxInfo[idx]={letter,amt,expr:'Lump Sum'};return;
  }
  const rawExpr=ch.autoRunning?letters.join(' + '):(ch.expr||'A');
  const baseAmt=evalExpr(rawExpr,vals), baseCiv=evalExpr(rawExpr,valsCiv), baseBal=evalExpr(rawExpr,valsBal);
  const exprTxt=/[+\-*/]/.test(rawExpr)?`(${rawExpr})`:rawExpr;
  let pc=+ch.pct||0,mn=0,amt=0,amtCiv=0,amtBal=0;
  if(ch.autoSlab&&(ch.pct===''||ch.pct==null)){
   [pc,mn]=baseAmt<=1e7?[1,0]:baseAmt<=5e7?[.75,1e5]:baseAmt<=2e8?[.5,3.75e5]:[.25,1e6];
   const useFl=ch.useSlabFloor!==false, pctAmt=baseAmt*pc/100, flHit=useFl&&mn>0&&pctAmt<mn;
   amt=(flHit?mn:pctAmt)*sign;
   if(flHit && baseAmt>0){amtCiv=amt*(baseCiv/baseAmt);amtBal=amt*(baseBal/baseAmt);}
   else{amtCiv=(baseCiv*pc/100)*sign;amtBal=(baseBal*pc/100)*sign;}
   const flTxt=flHit?` (PWD min floor ₹${f2(mn)})`:'';
   run+=amt; runCiv+=amtCiv; runBal+=amtBal;
   vals[letter]=amt; valsCiv[letter]=amtCiv; valsBal[letter]=amtBal;
   letters.push(letter);
   T.push([`${letter}. ${verb} ${ch.name} @ ${pc}% on ${exprTxt}${flTxt}`,amt,'',amtCiv,amtBal]);
   taxInfo[idx]={letter,amt,expr:`${pc}% of ${exprTxt}${flHit?` → Min ₹${f2(mn)}`:''}`,pc,mn,floorHit:flHit};
   return;
  }
  amt=(baseAmt*pc/100)*sign; amtCiv=(baseCiv*pc/100)*sign; amtBal=(baseBal*pc/100)*sign;
  run+=amt; runCiv+=amtCiv; runBal+=amtBal;
  vals[letter]=amt; valsCiv[letter]=amtCiv; valsBal[letter]=amtBal;
  letters.push(letter);
  const nameHasPct=new RegExp(`\\b${String(pc).replace('.','\\.')}\\s*%`).test(ch.name||'');
  const pctPart=nameHasPct?`on ${exprTxt}`:`@ ${pc}% on ${exprTxt}`;
  T.push([`${letter}. ${verb} ${ch.name} ${pctPart}`,amt,'',amtCiv,amtBal]);
  taxInfo[idx]={letter,amt,expr:`${pc}% of ${exprTxt}`};
 });
 T.push([`Grand Total (${letters.join(' + ')})`,run,'gt',runCiv,runBal]);
 T.push(['Say Rs.',f2(run/1e5)+' Lakh','gt',f2(runCiv/1e5)+' Lakh',f2(runBal/1e5)+' Lakh']);
 const onlyEi=bldgCnt>0 && civBldgCnt===0 && totalPh===0;
 return{R,T,sub,subCivil,subBal,civilBase,civilBaseCiv,civilBaseBal,bldgCost,bldgCiv,bldgBal,siteCost,siteCiv,siteBal,totalCivil,totalPh,eiTotal,bldgCnt,civBldgCnt,siteCnt,onlyEi,grand:run,grandCiv:runCiv,grandBal:runBal,taxInfo,vals,ex:baseEx,perBldgEx,itemStats};
}
function renderRceAbstractTableHtml(p,r){
 const split=!!p?.rce?.splitEiCivil;
 const groupPart=p?.rce?.groupByPart!==false;
 const cols=split?8:6;
 const rowDesc=x=>x.isSub?`<span class="rce-sub-arrow">↳</span>${esc(x.d)}`:esc(x.d);
 const rowTr=x=>split
  ?`<tr class="${x.isSub?'rce-sub-row':''}"><td class="c">${x.sr}</td><td>${rowDesc(x)}</td><td class="c">${x.u}</td><td class="r mono">${x.q===''?'':f2(x.q)}</td><td class="r mono">${x.r===''?'':f2(x.r)}</td><td class="r mono">${f2(x.a)}</td><td class="r mono">${f2(x.aCivil)}</td><td class="r mono">${f2(x.aBal)}</td></tr>`
  :`<tr class="${x.isSub?'rce-sub-row':''}"><td class="c">${x.sr}</td><td>${rowDesc(x)}</td><td class="c">${x.u}</td><td class="r mono">${x.q===''?'':f2(x.q)}</td><td class="r mono">${x.r===''?'':f2(x.r)}</td><td class="r mono">${f2(x.a)}</td></tr>`;
 const partHdr=lbl=>`<tr class="rce-part-hdr"><td colspan="${cols}">${esc(lbl)}</td></tr>`;
 const partSub=(lbl,tot,civ,bal)=>split
  ?`<tr class="rce-part-sub"><td></td><td colspan="4">${esc(lbl)}</td><td class="r mono">${f2(tot)}</td><td class="r mono">${f2(civ)}</td><td class="r mono">${f2(bal)}</td></tr>`
  :`<tr class="rce-part-sub"><td></td><td colspan="4">${esc(lbl)}</td><td class="r mono">${f2(tot)}</td></tr>`;
 let bodyRows='';
 if(groupPart && (r.bldgCnt>0 || r.siteCnt>0)){
  const bRows=r.R.filter(x=>x.part==='bldg');
  const sRows=r.R.filter(x=>x.part==='site');
  if(bRows.length){
   const bHdr=r.onlyEi?'PART I — BUILDING ELECTRICAL (E.I.) WORKS':'PART I — BUILDING WORKS (Civil • P.H. • E.I.)';
   const bSubLbl=r.onlyEi?'Sub-total (Part I — Building E.I. Works)':'Sub-total (Part I — Building Works)';
   bodyRows+=partHdr(bHdr)+bRows.map(rowTr).join('')+(sRows.length?partSub(bSubLbl,r.bldgCost,r.bldgCiv,r.bldgBal):'');
  }
  if(sRows.length){
   const sPartNum=bRows.length?'PART II':'PART I';
   bodyRows+=partHdr(`${sPartNum} — CAMPUS, SITE & EXTERNAL WORKS`)+sRows.map(rowTr).join('')+(bRows.length?partSub(`Sub-total (${sPartNum} — Campus & External Works)`,r.siteCost,r.siteCiv,r.siteBal):'');
  }
 } else {
  bodyRows=r.R.map(rowTr).join('');
 }
 const totRows=r.T.map(t=>split
  ?`<tr class="tot ${t[2]||''}"><td></td><td colspan="4">${esc(t[0])}</td><td class="r mono">${typeof t[1]==='number'?f2(t[1]):t[1]}</td><td class="r mono">${typeof t[3]==='number'?f2(t[3]):(t[3]||'')}</td><td class="r mono">${typeof t[4]==='number'?f2(t[4]):(t[4]||'')}</td></tr>`
  :`<tr class="tot ${t[2]||''}"><td></td><td colspan="4">${esc(t[0])}</td><td class="r mono">${typeof t[1]==='number'?f2(t[1]):t[1]}</td></tr>`).join('');
 const thead=split
  ?`<thead><tr><th>S.No.</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th class="r">Rate</th><th class="r" style="white-space:nowrap;">Amount (₹)</th><th class="r" style="white-space:nowrap;">With Civil Work (₹)</th><th class="r" style="white-space:nowrap;min-width:128px;">Separate E.I. Work (₹)</th></tr></thead>`
  :`<thead><tr><th>S.No.</th><th>Description</th><th>Unit</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount (₹)</th></tr></thead>`;
 return `<table class="std">${thead}<tbody>${bodyRows}${totRows}</tbody></table>`;
}
const RCE_EI_PRESETS=[
 {l:'Passenger Lift (8/10 Pass., up to 3 floors)',q:1,u:'Nos.',r:1400000,split:'civil'},
 {l:'Fire Alarm System (Manual >15m)',q:1,u:'Nos.',r:300000,split:'civil'},
 {l:'DG Set / Generator (15 kVA / General Office)',q:1,u:'Nos.',r:500000,split:'balance'},
 {l:'Provision for Solar Light / Plant',q:1,u:'L.S.',r:0,split:'balance'},
 {l:'Provision for A.C.D. Charges',q:1,u:'L.S.',r:0,split:'balance'},
 {l:'Provision for Metering Panel, Cabling, Earthing etc.',q:1,u:'L.S.',r:0,split:'civil'},
 {l:'Provision for Modular Accessories',q:1,u:'L.S.',r:0,split:'civil'}
];
function getRceLiftExtraNeed(p, it){
 const storeys=getBuildingExt(p,it).storeys;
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
 const map={
  land:{id:'land',on:true,name:'Landscaping',op:'+',mode:'pct',pct:2,autoRunning:false,expr:'CIVIL'},
  cons:{id:'cons',on:true,name:'Consultancy Services',op:'+',mode:'pct',pct:1,autoRunning:false,expr:'CIVIL'},
  furn:{id:'furn',on:true,name:'Furniture & Office Equipment',op:'+',mode:'pct',pct:5,autoRunning:false,expr:'CIVIL'},
  cons_a:{id:'cons_a',on:true,name:'Consultancy Charges',op:'+',mode:'pct',pct:0.75,autoRunning:false,expr:'A'},
  esc:{id:'esc',on:true,name:'Escalation Charges',op:'+',mode:'pct',pct:15,autoRunning:false,expr:'A'}
 };
 const spec=map[kind]||map.cons;
 const hit=p.rce.charges.find(ch=>ch.id===spec.id||new RegExp(spec.name,'i').test(ch.name||''));
 if(hit){
  if(!hit.on && hit.expr==='BLDG' && spec.expr==='CIVIL'){hit.expr=spec.expr;hit.pct=spec.pct;}
  hit.on=true;
 }
 else {
  const gstIdx=p.rce.charges.findIndex(ch=>ch.id==='gst'||/\bgst\b/i.test(ch.name||''));
  const contIdx=p.rce.charges.findIndex(ch=>ch.id==='cont'||/conting/i.test(ch.name||''));
  if(kind==='esc'){
   const ins=gstIdx>=0?gstIdx+1:(contIdx>=0?contIdx:p.rce.charges.length);
   p.rce.charges.splice(ins,0,spec);
  } else {
   const ins=contIdx>=0?contIdx:(gstIdx>=0?gstIdx:p.rce.charges.length);
   p.rce.charges.splice(ins,0,spec);
  }
 }
 renderAll(); toast(`Added ${spec.name} (${spec.pct}% of ${spec.expr})`);
};
window.toggleRcePhEMode=idx=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 it.phEMode=it.phEMode==='ls'?'pct':'ls';
 if(it.phEMode==='ls'&&it.phELs==null) it.phELs=0;
 renderRce(); saveProjectsLocal(); renderProjects();
};
window.toggleRceEl=(idx,c,field,val)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; it.el=it.el||{}; it.el[c]=it.el[c]||{};
 it.el[c][field]=val;
 if(field==='on'||field==='split'){
  it.eiOpen=true;
  const scEl=document.querySelector(`[data-rceeiscroll="${idx}"]`);
  const prevTop=scEl?scEl.scrollTop:0;
  renderRce(); saveProjectsLocal(); renderProjects();
  const nxtSc=document.querySelector(`[data-rceeiscroll="${idx}"]`);
  if(nxtSc) nxtSc.scrollTop=prevTop;
 } else {
  updateRceComputedOnly();
 }
};
window.addRceCustomEl=(idx,presetIdx)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 it.customEl=it.customEl||[];
 const pr=presetIdx!=null?RCE_EI_PRESETS[presetIdx]:{l:'Custom E.I. Service',q:1,u:'Nos.',r:0,split:it.split||'civil'};
 it.customEl.push({id:'cel_'+Date.now()+'_'+Math.random(),on:true,l:pr.l,q:pr.q,u:pr.u,r:pr.r,split:pr.split||'civil'});
 it.eiOpen=true;
 renderRce(); saveProjectsLocal(); renderProjects();
};
window.editRceCustomEl=(idx,ci,field,val)=>{
 const p=curProj(); if(!p)return;
 const ce=p.rce.items[idx]?.customEl?.[ci]; if(!ce)return;
 ce[field]=field==='on'?!!val:(field==='q'||field==='r'?(val===''?'':+val):val);
 if(field==='split'){renderRce(); saveProjectsLocal(); renderProjects();}
 else {updateRceComputedOnly();}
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
 w.innerHTML=`<button type="button" class="attn-pill warn" onclick="setRceStep(1);toast('${escJsAttr(msgs.join(' • '))}');"><span class="material-icons" style="font-size:14px;">warning_amber</span> ${iss.rceTotalCount} alert${iss.rceTotalCount>1?'s':''}</button>`;
}
let rceStep=1, rceCondTarget='common', rceSiteQuickTab='civil';
function getActiveCondObj(p){
 const base=p?.rce?.ext||{};
 if(rceCondTarget!=='common'){
  const idx=+rceCondTarget, it=p?.rce?.items?.[idx];
  if(it && isBuildingRceItem(it) && getRceBldgDisciplines(it).civil){
   return {idx,it,isCommon:false,isCustom:!!it.condCustom,ext:getBuildingExt(p,it),base};
  }
  rceCondTarget='common';
 }
 const civIdxs=getCivilBuildingIndices(p);
 const effStoreys=(civIdxs.length===1 && !p.rce.items[civIdxs[0]]?.condCustom)?getBuildingExt(p,p.rce.items[civIdxs[0]]).storeys:+(base.storeys||1);
 return {idx:-1,it:null,isCommon:true,isCustom:true,ext:{...base,storeys:effStoreys,fire:String(base.fire??'0'),height:+(base.height||3.6),depth:+(base.depth||1.2),sbc:+(base.sbc||0),sbcVal:+(base.sbcVal||0),sbcOn:!!(base.sbcOn||(+base.sbc||0)>0),raft:!!base.raft,pile:!!base.pile,sulph:!!base.sulph,heavy:!!base.heavy,phBase:base.phBase==='civil'?'civil':'base'},base};
}
function formatRceRateEqHtml(st){
 const fmtInt=v=>f2(v).replace(/\.00$/,'');
 const shortTag={storey:'Extra storeys',raft:'Raft',pile:'Pile',sulph:'Sulphate soil',sbc:'Low SBC',depth:'Deeper foundation',fire:'Fire fighting',height:'Floor height',heavy:'Heavy load'};
 if(!st||!st.disc?.civil) return '';
 const baseR=fmtInt(st.baseRate||0);
 const allAdd=st.itemAllAdd||0, gfAdd=st.itemGfRate||0;
 if(!allAdd && !gfAdd){
  return `<span class="rce-rate-eq">Effective Rate: <strong>₹${baseR}/sqm</strong> <span class="mu">(no extra additions)</span></span>`;
 }
 const allTags=(st.itemAllExtras||[]).map(x=>shortTag[x[2]]||x[0]).join(', ');
 const gfTags=(st.itemGfExtras||[]).map(x=>shortTag[x[2]]||x[0]).join(', ');
 let html=`<span class="rce-rate-eq">₹${baseR}`;
 if(allAdd>0) html+=` + ₹${fmtInt(allAdd)} <span class="rce-tag">${esc(allTags)}</span> = <strong>₹${fmtInt(st.effAllRate)}/sqm</strong>`;
 else html+=` <strong>/sqm</strong>`;
 if(gfAdd>0) html+=` <span class="mu">•</span> <span class="rce-tag is-gf">GF only: +₹${fmtInt(gfAdd)}/sqm (${esc(gfTags)})${st.gfQ>0?` on ${f2(st.gfQ).replace(/\.00$/,'')} sqm = +${fmtCompactRs(st.gfA||0)}`:''}</span>`;
 html+='</span>';
 return html;
}
function syncRceGlobalMetaUI(p, r){
 const tgt=getActiveCondObj(p);
 const e=tgt.ext;
 const actEx=tgt.isCommon?r.ex:(r.perBldgEx?.[tgt.idx]||rceExtras(e));
 const exEl=$('rceExSum');
 if(exEl){
  const fmtInt=v=>f2(v).replace(/\.00$/,'');
  const shortTag={storey:'Extra Storeys',raft:'Raft Found.',pile:'Pile Found.',sulph:'Sulphate Soil',sbc:'Low SBC',depth:'Deeper Found.',fire:'Fire Fighting',height:'Floor Height',heavy:'Heavy Load'};
  const civIdxs=tgt.isCommon?getCivilBuildingIndices(p):[tgt.idx];
  const cards=civIdxs.map(idx=>{
   const it=p.rce.items[idx], st=r.itemStats?.[idx], c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
   if(!it||!st||!st.disc?.civil) return '';
   const bx=getBuildingExt(p,it);
   const lbl=it.d||c.n;
   const delta=(st.allA||0)+(st.gfA||0);
   const isClean=delta<=0 && !st.itemAllAdd && !st.itemGfRate;
   const areaTxt=st.q>0?`${f2(st.q).replace(/\.00$/,'')} sqm`:'0 sqm';
   const gfTxt=st.gfQ>0?`${f2(st.gfQ).replace(/\.00$/,'')} sqm GF`:'0 sqm GF';
   const allRows=(st.itemAllExtras||[]).map(x=>`<div class="rce-bk-row"><span>${esc(shortTag[x[2]]||x[0])}</span><strong>+₹${fmtInt(x[1])}/sqm</strong></div>`).join('');
   const gfRows=(st.itemGfExtras||[]).map(x=>{
    const extraLbl=x[2]==='sbc'&&bx.sbcVal>0?`Low SBC (${bx.sbcVal} T/sqm)`:(shortTag[x[2]]||x[0]);
    return `<div class="rce-bk-row"><span>${esc(extraLbl)}</span><strong>+₹${fmtInt(x[1])}/sqm</strong></div>`;
   }).join('');
   return `<div class="rce-breakup-card ${isClean?'is-clean':''}">
    <div class="rce-breakup-hdr">
     <div class="rce-breakup-title"><span class="material-icons" style="font-size:16px;color:${isClean?'#16a34a':'var(--primary)'};margin-top:1px;">${isClean?'verified':'receipt_long'}</span><span>${esc(lbl)}</span></div>
     <div class="rce-breakup-meta">${areaTxt} • ${bx.storeys} storey${bx.storeys>1?'s':''} • ${gfTxt}</div>
    </div>
    <div class="rce-breakup-body">
     <div class="rce-bk-row"><span>Base Plinth Rate</span><strong>₹${fmtInt(st.baseRate||0)}/sqm</strong></div>
     ${allRows?`<div class="rce-bk-sec-lbl">All-Floor Additions</div>${allRows}<div class="rce-bk-sub"><span>Effective Rate</span><span>₹${fmtInt(st.effAllRate)}/sqm (+${fmtCompactRs(st.allA||0)})</span></div>`:''}
     ${gfRows?`<div class="rce-bk-sec-lbl is-gf">Ground Floor Only</div>${gfRows}<div class="rce-bk-sub is-gf"><span>GF Impact</span><span>+₹${fmtInt(st.itemGfRate)}/sqm (+${fmtCompactRs(st.gfA||0)})</span></div>`:''}
     ${isClean?'<div class="mu" style="font-size:11px;padding-top:2px;">Standard PWD site conditions active — no extra additions applied.</div>':''}
    </div>
    <div class="rce-breakup-foot">
     <div class="rce-breakup-foot-lbl"><strong>${delta>0?'Total Additions':'No Extra Cost'}</strong>${delta>0?`Base ${fmtCompactRs(st.baseCiv)} → ${fmtCompactRs(st.civ)}`:'Standard PWD rate'}</div>
     <div class="rce-breakup-foot-val">${delta>0?'+ '+fmtCompactRs(delta):'₹0'}</div>
    </div>
   </div>`;
  }).filter(Boolean);
  exEl.innerHTML=cards.length?cards.join(''):'<div class="rce-breakup-card is-clean"><div class="rce-breakup-body"><div class="mu" style="font-size:11.5px;">No Civil buildings active for rate breakup.</div></div></div>';
 }
 if($('rceCondBadges')){
  const b=[];
  if(!tgt.isCommon){
   b.push(`<span class="pill ${tgt.isCustom?'pill-amber':'pill-blue'}" style="font-size:10.5px;">${tgt.isCustom?'Custom Override':'Using Common'}</span>`);
  }
  const st=+(e.storeys||1);
  if(st>1) b.push(`<span class="pill ${st>3?'pill-amber':'pill-blue'}" style="font-size:10.5px;">${st} Storeys${st>3?` (+₹${actEx.storeyExtra} GF)`:''}</span>`);
  if(+e.fire) b.push(`<span class="pill pill-blue" style="font-size:10.5px;">Fire +₹${e.fire}</span>`);
  if((+e.height||3.6)>3.6) b.push(`<span class="pill pill-blue" style="font-size:10.5px;">Ht ${e.height}m</span>`);
  if((+e.depth||1.2)>1.2) b.push(`<span class="pill pill-blue" style="font-size:10.5px;">Depth ${e.depth}m</span>`);
  if(e.raft) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Raft +₹4200 GF</span>');
  if(e.pile) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Pile +₹13000 GF</span>');
  if(e.sulph) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Sulphate +₹300 GF</span>');
  if(+e.sbc>0) b.push(`<span class="pill pill-amber" style="font-size:10.5px;">Low SBC${+e.sbcVal>0?` ${e.sbcVal} T/sqm`:''} +₹${e.sbc} GF</span>`);
  if(e.heavy) b.push('<span class="pill pill-amber" style="font-size:10.5px;">Heavy Load +₹1800</span>');
  if(r.civBldgCnt===0) $('rceCondBadges').innerHTML='<span class="pill pill-gray" style="font-size:10.5px;">Auto-Skipped (No Civil Bldg)</span>';
  else $('rceCondBadges').innerHTML=b.length?b.join(''):'<span class="pill pill-gray" style="font-size:10.5px;">Normal Site (≤3 Storeys)</span>';
 }
 const warns=[];
 const civIdxs=getCivilBuildingIndices(p);
 civIdxs.forEach(idx=>{
  const it=p.rce.items[idx], bx=getBuildingExt(p,it), c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0], lbl=it.d||c.n;
  if(it.cat==='lb' && bx.storeys>3) warns.push(`${lbl}: Load-bearing rate (Sr. 11) is valid up to 3 storeys only — switch to an RCC framed category.`);
  if(bx.raft&&bx.pile) warns.push(`${lbl}: Both Raft and Pile foundations are selected — normally only one foundation extra applies.`);
  if(bx.storeys>3 && !(+bx.fire||0)) warns.push(`${lbl}: Exceeds 3 storeys (${bx.storeys}) — verify if Fire Fighting provision is required.`);
  if(bx.depth>1.2 && (bx.raft||bx.pile)) warns.push(`${lbl}: Deeper foundation extra is active alongside Raft/Pile foundation.`);
  if(getRceBldgDisciplines(it,c).ei){
   const le=getRceLiftExtraNeed(p,it);
   if(le.needed>le.current) warns.push(`${lbl}: ${bx.storeys} storeys with ${le.liftQty} lift(s) — add ${le.needed} extra floor-stop(s) @ ₹90,000 in E.I. drawer.`);
  }
 });
 if($('rceWarn')){
  $('rceWarn').style.display=warns.length?'block':'none';
  $('rceWarn').innerHTML=warns.map(w=>`<div>⚠ ${esc(w)}</div>`).join('');
 }
}
function renderRceChargeQuickBar(p){
 const qb=$('rceChargeQuickBar'); if(!qb||!p)return;
 const bldgCnt=getRceBldgIndices(p).length, civCnt=getCivilBuildingIndices(p).length;
 const onlyEi=(bldgCnt>0 && civCnt===0);
 const charges=p.rce.charges||[];
 const hasLand=charges.some(c=>c.id==='land'||/landscap/i.test(c.name||''));
 const hasCons=charges.some(c=>c.id==='cons'||c.id==='cons_a'||/consult/i.test(c.name||''));
 const hasFurn=charges.some(c=>c.id==='furn'||/furnitur/i.test(c.name||''));
 const hasEsc=charges.some(c=>c.id==='esc'||/escalat/i.test(c.name||''));
 const btns=[];
 if(onlyEi){
  if(!hasEsc) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('esc')">+ Escalation (15% on A)</button>`);
  if(!hasCons) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('cons_a')">+ Consultancy (0.75% on A)</button>`);
 } else {
  if(!hasLand) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('land')">+ Landscaping (2% CIVIL)</button>`);
  if(!hasCons) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('cons')">+ Consultancy (1% CIVIL)</button>`);
  if(!hasFurn) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('furn')">+ Furniture (5% CIVIL)</button>`);
  if(!hasEsc) btns.push(`<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 9px;font-size:11.5px;" onclick="quickAddRceStdCharge('esc')">+ Escalation (15% on A)</button>`);
 }
 qb.style.display=btns.length?'flex':'none';
 qb.innerHTML=btns.length?`<span class="mu" style="font-size:11.5px;">${onlyEi?'Electrical Wing Std. Charges:':'PWD Std. Extras (Sr. 16–17):'}</span>${btns.join('')}`:'';
}
function renderRceStepper(p,r){
 const bar=$('rceStepperBar'); if(!bar||!p)return;
 bar.querySelectorAll('.rce-step-btn').forEach(b=>{
  const sn=+b.dataset.rcestep;
  b.classList.toggle('active',sn===rceStep);
  b.classList.toggle('is-skipped',sn===2 && r.civBldgCnt===0);
 });
 if($('rceStepSub1')) $('rceStepSub1').textContent=r.bldgCnt?`${r.bldgCnt} bldg • ${fmtCompactRs(r.bldgCost)}`:'Add buildings or skip';
 if($('rceStepSub2')){
  if(r.civBldgCnt===0) $('rceStepSub2').textContent='Auto-skipped (no Civil)';
  else {
   const customCnt=getCivilBuildingIndices(p).filter(idx=>p.rce.items[idx]?.condCustom).length;
   const hasExtra=r.ex.allAdd>0||r.ex.gfAdd>0||customCnt>0;
   $('rceStepSub2').textContent=customCnt?`${customCnt} custom override${customCnt>1?'s':''}`:(hasExtra?'Extra rules active':'Normal site defaults');
  }
 }
 if($('rceStepSub3')) $('rceStepSub3').textContent=r.siteCnt?`${r.siteCnt} item${r.siteCnt>1?'s':''} • ${fmtCompactRs(r.siteCost)}`:'Walls • Roads • Street Light';
 if($('rceStepSub4')) $('rceStepSub4').textContent=`Grand ${fmtCompactRs(r.grand)}`;
 for(let s=1;s<=4;s++){
  const pane=$('rcePane'+s);
  if(pane) pane.classList.toggle('active',s===rceStep);
 }
 const s1Next=$('btnRceStep1Next');
 if(s1Next){
  if(r.civBldgCnt===0){
   s1Next.setAttribute('onclick','setRceStep(3)');
   s1Next.innerHTML='Next: Campus &amp; External Works <span class="material-icons" style="font-size:15px;">arrow_forward</span>';
  } else {
   s1Next.setAttribute('onclick','setRceStep(2)');
   s1Next.innerHTML='Next: Site &amp; Structural Rules <span class="material-icons" style="font-size:15px;">arrow_forward</span>';
  }
 }
}
function renderRceCostShare(r){
 const wrap=$('rceCostShareWrap'); if(!wrap)return;
 if(!r||r.sub<=0){wrap.innerHTML='';return;}
 const segs=[
  {lbl:'Civil Buildings',val:r.totalCivil,col:'#0b57d0'},
  {lbl:'Public Health (P.H.)',val:r.totalPh,col:'#0891b2'},
  {lbl:'Electrical (E.I.)',val:r.eiTotal,col:'#d97706'},
  {lbl:'Campus & External',val:r.siteCost,col:'#16a34a'}
 ].filter(s=>s.val>0);
 if(!segs.length){wrap.innerHTML='';return;}
 wrap.innerHTML=`<div class="rce-share-box"><div class="rce-share-hdr"><span>Cost Distribution (Sub-total A: ₹${f2(r.sub)})</span>${r.bldgCnt>0&&r.siteCnt>0?`<span>Part I: <b>${fmtCompactRs(r.bldgCost)}</b> • Part II: <b>${fmtCompactRs(r.siteCost)}</b></span>`:''}</div><div class="rce-share-bar">${segs.map(s=>`<span style="width:${(s.val/r.sub*100).toFixed(2)}%;background:${s.col};" title="${esc(s.lbl)}: ₹${f2(s.val)} (${(s.val/r.sub*100).toFixed(1)}%)"></span>`).join('')}</div><div class="rce-share-legend">${segs.map(s=>`<span><i style="background:${s.col};"></i>${esc(s.lbl)}: <b>${fmtCompactRs(s.val)}</b> (${(s.val/r.sub*100).toFixed(1)}%)</span>`).join('')}</div></div>`;
}
window.setRceStep=step=>{
 const n=Math.max(1,Math.min(4,+step||1));
 rceStep=n;
 const p=curProj(); if(!p)return;
 renderRce();
 const sc=$('workspaceScroll'); if(sc) sc.scrollTo({top:0,behavior:'smooth'});
};
window.moveRceItemScoped=(idx,dir,kind)=>{
 const p=curProj(); if(!p)return;
 const idxs=kind==='bldg'?getRceBldgIndices(p):getRceSiteIndices(p);
 const pos=idxs.indexOf(idx); if(pos<0)return;
 const tgtPos=pos+dir; if(tgtPos<0||tgtPos>=idxs.length)return;
 const ti=idxs[tgtPos];
 [p.rce.items[idx],p.rce.items[ti]]=[p.rce.items[ti],p.rce.items[idx]];
 renderAll();
};
window.toggleRceBldgDisc=(idx,key,val)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
 if(c.k==='ei' && key!=='ei'){
  it.cat='res_b';
  it.incCivil=(key==='civil'?!!val:false);
  it.incPh=(key==='ph'?!!val:false);
  it.incEi=true;
 } else {
  const cur=getRceBldgDisciplines(it,c);
  if(key==='civil'){it.incCivil=!!val; it.incPh=cur.ph; it.incEi=cur.ei;}
  else if(key==='ph'){it.incCivil=cur.civil; it.incPh=!!val; it.incEi=cur.ei;}
  else if(key==='ei'){it.incCivil=cur.civil; it.incPh=cur.ph; it.incEi=!!val;}
 }
 if(key==='ei'&&val){
  const cc=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  if(!it.pk&&cc.ei) it.pk=cc.ei;
  if(it.pk&&!(it.el&&Object.values(it.el).some(v=>v&&v.on))) it.el={ei:{on:true,q:'',r:''},...(it.el||{})};
  it.eiOpen=true;
 }
 if(key==='civil'&&!val && rceCondTarget===String(idx)) rceCondTarget='common';
 renderRce(); saveProjectsLocal(); renderProjects();
};
window.applyRceBasementVent=idx=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 it.incEi=true; it.eiOpen=true; it.el=it.el||{};
 it.pk=it.pk||'oth';
 const qVal=(+it.q||0)>0?(it.u==='sft'?+(+it.q*SQFT).toFixed(2):+it.q):'';
 it.el.x_pmv={...(it.el.x_pmv||{}),on:true,q:qVal,r:800};
 renderRce(); saveProjectsLocal(); renderProjects();
 toast('Enabled Pressurised Mechanical Ventilation @ ₹800/sqm!');
};
window.setRceCondTarget=tgt=>{
 rceCondTarget=String(tgt||'common');
 renderRce();
};
window.toggleRceCondCustom=(idx,on)=>{
 const p=curProj(); if(!p)return;
 const it=p.rce.items[idx]; if(!it)return;
 if(on){
  const base=p.rce.ext||{};
  it.condCustom=true;
  it.cond=it.cond||{storeys:+(it.storeys||base.storeys||1),fire:String(base.fire??'0'),height:+(base.height||3.6),depth:+(base.depth||1.2),raft:!!base.raft,pile:!!base.pile,heavy:!!base.heavy,soilCustom:false,sulph:!!base.sulph,sbc:+(base.sbc||0),sbcVal:+(base.sbcVal||0),sbcOn:!!(base.sbcOn||(+base.sbc||0)>0)};
 } else {
  it.condCustom=false;
 }
 renderRce(); saveProjectsLocal(); renderProjects();
};
window.setRceCondField=(field,val)=>{
 const p=curProj(); if(!p)return;
 const tgt=getActiveCondObj(p);
 let obj=p.rce.ext;
 if(!tgt.isCommon){
  if(!tgt.it.condCustom) toggleRceCondCustom(tgt.idx,true);
  obj=tgt.it.cond;
 }
 if(field==='foundType'){
  obj.raft=(val==='raft');
  obj.pile=(val==='pile');
 } else if(field==='sbcToggle'){
  obj.sbcOn=!!val;
  if(val){ obj.sbc=+(obj.sbc||0)>0?+obj.sbc:500; }
  else { obj.sbc=0; }
 } else if(field==='heavy'||field==='sulph'||field==='soilCustom'){
  obj[field]=!!val;
  if(field==='soilCustom'&&val){obj.sulph=!!p.rce.ext.sulph;obj.sbc=+(p.rce.ext.sbc||0);obj.sbcVal=+(p.rce.ext.sbcVal||0);obj.sbcOn=!!(obj.sbc>0||p.rce.ext.sbcOn);}
 } else if(field==='height'||field==='depth'||field==='sbc'||field==='sbcVal'||field==='storeys'){
  obj[field]=val===''?0:+val;
  if((field==='sbc'||field==='sbcVal')&&+val>0) obj.sbcOn=true;
  if(field==='storeys'){
   if(!tgt.isCommon) tgt.it.storeys=+(val||1);
   else {
    const civIdxs=getCivilBuildingIndices(p);
    if(civIdxs.length===1) p.rce.items[civIdxs[0]].storeys=+(val||1);
   }
  }
  const exNow=rceExtras(obj);
  if(field==='height'&&$('rceHtHint')){
   const hv=+(obj.height||3.6);
   $('rceHtHint').textContent=hv>3.6?`+₹${upStep((hv-3.6)/0.3)*300}/sqm extra active`:'Standard: 3.6 m (₹0 extra)';
   $('rceHtHint').className='rce-metric-hint'+(hv>3.6?' is-warn':'');
  }
  if(field==='storeys'&&$('rceStHint')){
   const sv=+(obj.storeys||1);
   $('rceStHint').textContent=sv>3?`+₹${exNow.storeyExtra}/sqm GF active`:'≤3 storeys = ₹0 extra';
   $('rceStHint').className='rce-metric-hint'+(sv>3?' is-warn':'');
   if($('rceStUnit')) $('rceStUnit').textContent=sv===1?'storey':'storeys';
  }
  if(field==='depth'&&$('rceDepHint')){
   const dv=+(obj.depth||1.2);
   $('rceDepHint').textContent=dv>1.2?`+₹${upStep((dv-1.2)/0.3)*125}/sqm GF active`:'Standard: 1.2 m (₹0 extra)';
   $('rceDepHint').className='rce-metric-hint'+(dv>1.2?' is-warn':'');
  }
  if(field==='sbcVal'&&$('rceSbcHint')){
   const sv=+(obj.sbcVal||0);
   $('rceSbcHint').textContent=sv>=10?'≥10 T/sqm covered by standard rate':(sv>0?'Below 10 T/sqm standard':'Enter soil report value');
   $('rceSbcHint').className='rce-metric-hint'+(sv>=10?' is-warn':(sv>0?' is-ok':''));
  }
 } else {
  obj[field]=val;
 }
 if(field==='phBase') p.rce.ext.phBase=val==='civil'?'civil':'base';
 const structuralFields=['fire','foundType','heavy','sulph','sbcToggle','soilCustom','phBase'];
 if(structuralFields.includes(field)) renderRce();
 else updateRceComputedOnly();
 saveProjectsLocal();
};
window.rceAddStarter=preset=>{
 const p=curProj(); if(!p)return;
 const defCat=PAR_CIVIL.find(x=>x.id==='off')||PAR_CIVIL[0];
 if(preset==='skip_site'){
  rceSiteQuickTab='civil';
  rceStep=3;
  renderRce();
  return;
 }
 const bldg={
  cat:preset==='ei_only'?'res_b':defCat.id,
  d:'',q:0,gf:'',n:1,u:'sqm',rate:'',phI:'',phE:'',storeys:1,
  incCivil:preset!=='ei_only',
  incPh:preset==='composite'||preset==='civil_ph',
  incEi:preset==='composite'||preset==='ei_only',
  pk:preset==='ei_only'?'res_all':(defCat.ei||''),
  eiOpen:preset==='ei_only',
  split:'civil',
  el:preset==='ei_only'?{ei:{on:true,q:'',r:'',split:'civil'}}:{ei:{on:true,q:'',r:''}},
  customEl:[]
 };
 p.rce.items.push(bldg);
 rceStep=1;
 saveProjectsLocal(); renderAll();
 toast(preset==='ei_only'?'Added Electrical (E.I.) Only Building!':'Added Building Block — enter Plinth Area & Category.');
};
function updateRceComputedOnly(skipTaxRebuild=false){
 const p=curProj(); if(!p)return;
 const r=calcRce(p);
 setKpiAmt('rceKpiSub',r.sub);
 setKpiAmt('rceKpiGrand',r.grand);
 renderRceAttn(p);
 renderRceStepper(p,r);
 renderRceCostShare(r);
 $('rceTaxRef').textContent=r.onlyEi?`(A: ₹${f2(r.sub)} • E.I.: ₹${f2(r.eiTotal)})`:`(A: ₹${f2(r.sub)} • Bldg: ₹${f2(r.bldgCost)} • Campus: ₹${f2(r.siteCost)})`;
 syncRceGlobalMetaUI(p, r);
 (p.rce.items||[]).forEach((it,i)=>{
  const st=r.itemStats?.[i]; if(!st)return;
  const ce=document.querySelector(`[data-rcecost="${i}"]`);
  if(ce){
   ce.textContent=fmtCompactRs(st.total);
   ce.title=`Exact Item Total: ₹${f2(st.total)}`;
  }
  const civT=document.querySelector(`[data-rcecivtot="${i}"]`);
  if(civT) civT.textContent=fmtCompactRs(st.civ||0);
  const effR=document.querySelector(`[data-rceeffrate="${i}"]`);
  if(effR) effR.innerHTML=formatRceRateEqHtml(st)+`<button type="button" class="rce-rate-link" onclick="rceCondTarget='${getCivilBuildingIndices(p).length>=2?i:'common'}';setRceStep(2);">Edit rules →</button>`;
  const phT=document.querySelector(`[data-rcephtot="${i}"]`);
  if(phT) phT.textContent=fmtCompactRs(st.pha||0);
  const phIEl=document.querySelector(`[data-rcephint="${i}"]`);
  if(phIEl) phIEl.textContent=`→ ${fmtCompactRs(st.phaInt||0)}`;
  const phEEl=document.querySelector(`[data-rcephext="${i}"]`);
  if(phEEl) phEEl.textContent=`→ ${fmtCompactRs(st.phaExt||0)}`;
  const se=document.querySelector(`[data-rceeisum="${i}"]`);
  if(se) se.textContent=st.eiActiveCount?`${st.eiActiveCount} active • ₹${f2(st.itemEi)}`:'None selected';
 });
 const txRows=$('rceTaxRows');
 if((skipTaxRebuild||document.activeElement?.closest('#rceTaxRows'))&&txRows&&txRows.querySelectorAll('[data-ccard]').length===(p.rce.charges||[]).length){
  updateChargeCardDisplays('rce',p.rce.charges,r.taxInfo);
 } else if(txRows){
  txRows.innerHTML=renderChargeCards(p.rce.charges,r.taxInfo,'rce');
 }
 renderRceChargeQuickBar(p);
 $('rceAbstractOut').innerHTML=renderRceAbstractTableHtml(p,r);
 saveProjectsLocal();
 renderProjects();
}
function rceSplitSelHtml(val, extraAttrs=''){
 const isSep=(val==='balance');
 return `<select ${extraAttrs} class="rce-split-sel ${isSep?'is-sep':'is-civ'}" style="width:auto;" title="Choose whether this Electrical item is executed along with Civil work or tendered separately"><option value="civil" ${!isSep?'selected':''}>With Civil</option><option value="balance" ${isSep?'selected':''}>Separate E.I.</option></select>`;
}
function renderRceStep1(p,r){
 const wrap=$('rceBldgList'); if(!wrap)return;
 const bldgIdxs=getRceBldgIndices(p);
 const civCnt=r.civBldgCnt;
 if(!bldgIdxs.length){
  wrap.innerHTML=`<div style="margin-bottom:8px;font-size:12.5px;color:var(--text-sec);">Choose how this Rough Cost Estimate starts — mix Civil, P.H., and Electrical freely per building, or go straight to Campus &amp; External Works.</div>
  <div class="rce-starter-grid">
   <button type="button" class="rce-starter-card" onclick="rceAddStarter('composite')">
    <span class="rce-st-icon" style="background:#eff6ff;color:#0b57d0;"><span class="material-icons">domain</span></span>
    <strong>Civil + P.H. + E.I.</strong>
    <span>Complete building with Plinth Area, Public Health &amp; Electrical package.</span>
   </button>
   <button type="button" class="rce-starter-card" onclick="rceAddStarter('civil_ph')">
    <span class="rce-st-icon" style="background:#ecfeff;color:#0e7490;"><span class="material-icons">apartment</span></span>
    <strong>Civil + P.H. Only</strong>
    <span>Building structure, finishes &amp; plumbing without Electrical services.</span>
   </button>
   <button type="button" class="rce-starter-card" onclick="rceAddStarter('ei_only')">
    <span class="rce-st-icon" style="background:#fffbeb;color:#b45309;"><span class="material-icons">bolt</span></span>
    <strong>Electrical (E.I.) Only</strong>
    <span>Standalone PWD Electrical Wing RCE (Memo 97580-97594) with split table.</span>
   </button>
   <button type="button" class="rce-starter-card" onclick="rceAddStarter('skip_site')">
    <span class="rce-st-icon" style="background:#f0fdf4;color:#15803d;"><span class="material-icons">route</span></span>
    <strong>Campus / Site Works →</strong>
    <span>Boundary wall, roads, parking, street lighting, solar or RWH only.</span>
   </button>
  </div>`;
  return;
 }
 const bldgCats=PAR_CIVIL.filter(x=>x.k==='b'||x.k==='ei');
 const civGrpMap=new Map(); bldgCats.forEach(x=>{if(!civGrpMap.has(x.g))civGrpMap.set(x.g,[]);civGrpMap.get(x.g).push(x);});
 const eiGrpMap=new Map(); Object.values(PAR_EI_PKGS).forEach(pk=>{if(!eiGrpMap.has(pk.g))eiGrpMap.set(pk.g,[]);eiGrpMap.get(pk.g).push(pk);});
 const splitOn=!!p.rce.splitEiCivil;
 const splitSelHtml=(val,onchangeAttr,dataAttrs)=>rceSplitSelHtml(val,`${dataAttrs||''} ${onchangeAttr||''}`);
 wrap.innerHTML=bldgIdxs.map((i,pos)=>{
  const it=p.rce.items[i], c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  const disc=getRceBldgDisciplines(it,c);
  const bExt=getBuildingExt(p,it);
  const st=r.itemStats?.[i]||{total:0,civ:0,pha:0,itemEi:0,eiActiveCount:0};
  const itemSplit=it.split==='balance'?'balance':'civil';
  const catOpts=[...civGrpMap.entries()].map(([g,arr])=>`<optgroup label="${esc(g)}">${arr.map(x=>`<option value="${x.id}" ${x.id===it.cat?'selected':''}>${esc(x.n)}${x.r>0?` (₹${x.r}/${x.u})`:''}</option>`).join('')}</optgroup>`).join('');
  const eiOpts=[...eiGrpMap.entries()].map(([g,arr])=>`<optgroup label="${esc(g)}">${arr.map(pk=>`<option value="${pk.id}" ${pk.id===it.pk?'selected':''}>${esc(pk.n)}</option>`).join('')}</optgroup>`).join('');
  const pkg=PAR_EI_PKGS[it.pk], custEls=it.customEl||[];
  const liftExtra=disc.ei?getRceLiftExtraNeed(p,it):{needed:0,current:0,liftQty:0};
  const customEiRows=custEls.map((ce,ci)=>`<tr><td class="c"><input type="checkbox" ${ce.on?'checked':''} onchange="editRceCustomEl(${i},${ci},'on',this.checked)"></td><td><textarea rows="1" class="rce-ei-desc-ta" oninput="editRceCustomEl(${i},${ci},'l',this.value)">${esc(ce.l||'')}</textarea></td><td><input type="number" step="any" value="${esc(ce.q??1)}" oninput="editRceCustomEl(${i},${ci},'q',this.value)" style="padding:2px 5px;font-size:11px;"></td><td><input value="${esc(ce.u||'Nos.')}" oninput="editRceCustomEl(${i},${ci},'u',this.value)" style="padding:2px 5px;font-size:11px;"></td><td><div style="display:flex;gap:3px;align-items:center;"><input type="number" step="any" value="${esc(ce.r??0)}" oninput="editRceCustomEl(${i},${ci},'r',this.value)" style="padding:2px 5px;font-size:11px;text-align:right;"><button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px;font-size:10.5px;" onclick="delRceCustomEl(${i},${ci})" title="Remove line">×</button></div></td>${splitOn?`<td>${splitSelHtml(ce.split||itemSplit,`onchange="editRceCustomEl(${i},${ci},'split',this.value)"`)}</td>`:''}</tr>`).join('');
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
   const rowSplit=elv.split||(l.c==='est'?'balance':(disc.civil?'civil':itemSplit));
   return `<tr><td class="c"><input type="checkbox" ${elv.on?'checked':''} onchange="toggleRceEl(${i},'${l.c}','on',this.checked)"></td><td>${esc(l.l)}${needQty?` <span style="color:var(--warning);font-size:10px;font-weight:700;">(enter ${hintMap[l.b]||'qty'})</span>`:''}</td><td>${qtyHtml}</td><td>${RCE_EI_U[l.b]||l.b}</td><td><input type="number" step="any" value="${esc(elv.r??'')}" placeholder="${l.r}" oninput="toggleRceEl(${i},'${l.c}','r',this.value)" style="padding:2px 5px;font-size:11px;text-align:right;"></td>${splitOn?`<td>${splitSelHtml(rowSplit,`onchange="toggleRceEl(${i},'${l.c}','split',this.value)"`)}</td>`:''}</tr>`;
  }).join(''):'';
  const bmtBanner=['bs1','bs2','bs3'].includes(it.cat)&&disc.ei&&!(it.el&&it.el.x_pmv&&it.el.x_pmv.on)?`<div style="margin-top:6px;padding:6px 10px;border-radius:6px;background:#eff6ff;border:1px solid #bfdbfe;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:#1e40af;"><span><b>Basement Tip:</b> Add Pressurised Mechanical Ventilation @ ₹800/sqm (Electrical Memo Note 7)?</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="applyRceBasementVent(${i})">+ Add Vent. (₹800/sqm)</button></div>`:'';
  const liftWarnBanner=liftExtra.needed>liftExtra.current?`<div class="cm-panel-warn" style="margin-top:6px;padding:6px 10px;border-radius:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;"><span><b>Lift &gt;3 Floors:</b> ${bExt.storeys} storeys × ${liftExtra.liftQty} lift(s) = <b>${liftExtra.needed}</b> additional floor-stop(s) @ ₹90,000/stop.</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="applyRceLiftExtra(${i},${liftExtra.needed})">Apply +${liftExtra.needed} Stops</button></div>`:'';
  const eiOpenAttr=(!disc.civil?(it.eiOpen!==false):(!!it.eiOpen))?'open':'';
  const elQuickBtns=`<span class="mu" style="font-size:11px;">Add E.I.:</span><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},0)">+ Lift</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},1)">+ Fire Alarm</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},2)">+ DG Set</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},3)">+ Solar</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},4)">+ ACD</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},5)">+ Metering</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},6)">+ Modular</button><button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;font-size:11px;" onclick="addRceCustomEl(${i},null)">+ Custom E.I.</button>`;
  const elBlockHtml=disc.ei?`<div class="rce-sub-panel is-ei"><details ${eiOpenAttr} ontoggle="if(curProj()?.rce?.items[${i}])curProj().rce.items[${i}].eiOpen=this.open;"><summary style="cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:8px; list-style:none;"><span class="rce-sub-panel-title"><span class="material-icons">bolt</span>Electrical (E.I.) Services <span class="mu" style="font-weight:500;">${pkg?`(${esc(pkg.n)})`:'(Custom / None)'}</span></span><span class="rce-sub-panel-amt" data-rceeisum="${i}">${st.eiActiveCount?`${st.eiActiveCount} active • ₹${f2(st.itemEi)}`:'None selected'}</span></summary><div style="margin-top:10px;"><div class="grid" style="grid-template-columns:1fr auto auto; align-items:end; gap:8px;"><label class="fld">E.I. Package<select data-rcei="${i}" data-rcef="pk"><option value="">None</option>${eiOpts}</select></label>${pkg?`<button type="button" class="btn btn-soft btn-sm" onclick="rceElBulk(${i},'std')">Tick all per-sqm</button><button type="button" class="btn btn-ghost btn-sm" onclick="rceElBulk(${i},'none')">Clear all</button>`:''}</div>${bmtBanner}${liftWarnBanner}${(pkg||custEls.length)?`<div data-rceeiscroll="${i}" style="max-height:240px; overflow-y:auto; margin-top:8px; border:1px solid var(--border); border-radius:8px; background:#fff;"><table class="std" style="font-size:11.5px;"><thead><tr><th style="width:28px;"></th><th>Service</th><th style="width:118px;">Qty</th><th style="width:58px;">Unit</th><th style="width:108px;">Rate (₹)</th>${splitOn?'<th style="width:96px;">Split</th>':''}</tr></thead><tbody>${eiRowsHtml}${customEiRows}</tbody></table></div>`:''}<div class="bar" style="margin-top:8px;gap:5px;flex-wrap:wrap;">${elQuickBtns}</div></div></details></div>`:'';
  const mLen=(it.meas||[]).length, hasMeas=mLen>0;
  const unitOptsHtml=`<option value="sqm" ${it.u==='sqm'?'selected':''}>sqm</option><option value="sft" ${it.u==='sft'?'selected':''}>sft</option>`;
  const rceQtyHtml=`<label class="fld"><span>${disc.civil?'Plinth Area':'Plinth Area (for E.I.)'}${hasMeas?'<span class="rce-sheet-tag">Sheet</span>':''}</span><div class="rce-area-combo"><button type="button" class="btn-icon ${hasMeas?'meas-on':''}" onclick="openMeasModal('rce',0,0,${i})" title="Measure Plinth Area"><span class="material-icons" style="font-size:16px;">straighten</span><span class="cnt-dot">${mLen}</span></button><input type="number" step="any" data-rcei="${i}" data-rcef="q" value="${esc(it.q)}" ${hasMeas?'readonly style="background:#eff6ff;color:var(--primary);font-weight:700;"':''}><select class="rce-unit-sel" data-rcei="${i}" data-rcef="u" ${hasMeas?'disabled title="Unit locked to metric from Measurement Sheet"':''}>${unitOptsHtml}</select></div></label>`;
  const applyAll=it.applyAll!==undefined?!!it.applyAll:!c.noAll;
  const applyGf=it.applyGf!==undefined?!!it.applyGf:!c.noGf;
  const gfPh=!applyGf?'0 (excl.)':(bExt.storeys>1?`auto (÷${bExt.storeys})`:'auto (= Area)');
  const hdrSplitHtml=(splitOn&&disc.civil)?splitSelHtml(itemSplit,'',`data-rcei="${i}" data-rcef="split"`):'';
  const condChip=disc.civil&&civCnt>=2?`<button type="button" class="pill ${it.condCustom?'pill-amber':'pill-gray'}" style="font-size:10.5px;cursor:pointer;border:none;" onclick="rceCondTarget='${i}';setRceStep(2);" title="Edit site &amp; structural conditions for this building">${it.condCustom?'Custom Rules':'Uses Common'}</button>`:'';
  const phBaseLbl=p.rce.ext?.phBase==='civil'?'Civil Cost (incl. extras)':'Base Plinth Cost';
  const areaTag=p.meta.area==='rural'?'Rural':'Urban';
  const civPanelHtml=disc.civil?`<div class="rce-sub-panel is-civ">
   <div class="rce-sub-panel-hdr">
    <span class="rce-sub-panel-title"><span class="material-icons">domain</span>Civil Work</span>
    <span class="rce-sub-panel-amt" data-rcecivtot="${i}">${fmtCompactRs(st.civ||0)}</span>
   </div>
   <div class="rce-civ-row">
    <label class="fld" style="margin:0;">Base Plinth Rate (₹/sqm)<input type="number" step="any" data-rcei="${i}" data-rcef="rate" value="${esc(it.rate??'')}" placeholder="${c.r}"></label>
    <div class="rce-rate-pill-bar" data-rceeffrate="${i}">${formatRceRateEqHtml(st)}<button type="button" class="rce-rate-link" onclick="rceCondTarget='${civCnt>=2?i:'common'}';setRceStep(2);">Edit rules →</button></div>
   </div>
   <div class="bar" style="margin-top:9px;gap:10px;flex-wrap:wrap;justify-content:space-between;">
    <div class="bar" style="gap:10px;flex-wrap:wrap;">
     <label class="ck" style="padding:3px 8px;font-size:11.5px;background:#fff;" title="Include Fire fighting, Floor height &amp; Heavy load additions on Total Plinth Area"><input type="checkbox" data-rcei="${i}" data-rcef="applyAll" ${applyAll?'checked':''}>Apply Building Extras</label>
     <label class="ck" style="padding:3px 8px;font-size:11.5px;background:#fff;" title="Include &gt;3 Storeys, Raft, Pile, Sulphate, Low SBC &amp; Deeper Foundation additions on Ground Floor Area"><input type="checkbox" data-rcei="${i}" data-rcef="applyGf" ${applyGf?'checked':''}>Apply Foundation Extras (GF)</label>
    </div>
    ${it.cat==='lb'?'<span class="mu" style="font-size:11px;color:#b45309;">Load-bearing (Sr. 11, ≤3 storeys only): verify P.H. Int/Ext %.</span>':''}
   </div>
  </div>`:'';
  const phPanelHtml=disc.ph?`<div class="rce-sub-panel is-ph">
   <div class="rce-sub-panel-hdr">
    <span class="rce-sub-panel-title"><span class="material-icons">water_drop</span>Public Health (P.H.)</span>
    <span class="rce-sub-panel-amt" data-rcephtot="${i}">${fmtCompactRs(st.pha||0)}</span>
   </div>
   <div class="rce-ph-grid">
    <div class="rce-ph-field">
     <div class="rce-ph-field-top"><span>Internal P.H. (%) — Water Supply &amp; Sanitary</span><span class="rce-ph-amt" data-rcephint="${i}">→ ${fmtCompactRs(st.phaInt||0)}</span></div>
     <input type="number" step="0.1" data-rcei="${i}" data-rcef="phI" value="${esc(it.phI??'')}" placeholder="${c.ph}">
    </div>
    <div class="rce-ph-field">
     <div class="rce-ph-field-top">
      <span style="display:inline-flex;align-items:center;gap:5px;">External P.H. — ${areaTag} <button type="button" class="tax-pill" style="padding:1px 6px;font-size:10px;" onclick="toggleRcePhEMode(${i})" title="Switch between % of plinth cost and Lump Sum (₹)">${it.phEMode==='ls'?'₹ L.S.':'%'}</button></span>
      <span class="rce-ph-amt" data-rcephext="${i}">→ ${fmtCompactRs(st.phaExt||0)}</span>
     </div>
     ${it.phEMode==='ls'
      ?`<input type="number" step="any" data-rcei="${i}" data-rcef="phELs" value="${esc(it.phELs??'')}" placeholder="Lump Sum ₹ (e.g. Septic tank)">`
      :`<input type="number" step="0.1" data-rcei="${i}" data-rcef="phE" value="${esc(it.phE??'')}" placeholder="${p.meta.area==='rural'?c.er:c.eu}">`}
    </div>
   </div>
   <div class="rce-ph-note"><span class="material-icons" style="font-size:13px;">receipt_long</span>Shown as separate Internal &amp; External P.H. rows in Abstract &amp; Print PDF • Base: <b>${phBaseLbl}</b></div>
  </div>`:'';
  return `<div class="rce-bldg-card">
   <div class="rce-bldg-hdr">
    <div class="rce-bldg-hdr-left">
     <span class="sr-badge">B${pos+1}</span>
     <span class="rce-bldg-title" title="${esc(it.d||c.n)}">${esc(it.d||c.n)}</span>
     ${condChip}
     ${hdrSplitHtml}
    </div>
    <div class="rce-bldg-hdr-right">
     <span class="rce-bldg-total" data-rcecost="${i}" title="Exact Building Total: ₹${f2(st.total)}">${fmtCompactRs(st.total)}</span>
     <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px;" onclick="moveRceItemScoped(${i},-1,'bldg')" title="Move Up" ${pos===0?'disabled':''}><span class="material-icons" style="font-size:15px;">arrow_upward</span></button>
     <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px;" onclick="moveRceItemScoped(${i},1,'bldg')" title="Move Down" ${pos===bldgIdxs.length-1?'disabled':''}><span class="material-icons" style="font-size:15px;">arrow_downward</span></button>
     <button type="button" class="btn btn-soft btn-sm" style="padding:3px 7px;" onclick="dupRceItem(${i})" title="Duplicate Building"><span class="material-icons" style="font-size:15px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:3px 8px;" onclick="const pr=curProj();const del=pr.rce.items[${i}];pr.rce.items.splice(${i},1);renderAll();showUndoToast('Building deleted',()=>{pr.rce.items.splice(${i},0,del);renderAll();});" title="Delete Building">Delete</button>
    </div>
   </div>
   <div class="rce-bldg-sec">
    <div class="rce-bldg-sec-lbl">Building Identity &amp; Footprint</div>
    <div class="rce-bldg-id-grid">
     <label class="fld">Building Category<select data-rcei="${i}" data-rcef="cat">${catOpts}</select></label>
     <label class="fld">Custom Building Name (optional)<input data-rcei="${i}" data-rcef="d" value="${esc(it.d||'')}" placeholder="${esc(c.n)}"></label>
    </div>
    <div class="rce-bldg-fp-grid">
     ${rceQtyHtml}
     ${disc.civil?`<label class="fld"><span style="display:inline-flex;align-items:center;gap:3px;">Storeys <button type="button" class="info-tip-btn" data-tip="Exclude Mumty (staircase headroom). Buildings up to 3 storeys have ₹0 foundation extra; above 3 storeys adds ₹800/sqm per extra storey on Ground Floor area (PWD Cond. ii)." aria-label="About storeys"><span class="material-icons">info_outline</span></button></span><input type="number" min="1" step="1" data-rcei="${i}" data-rcef="storeys" value="${esc(bExt.storeys)}" style="height:34px;"></label>`:''}
     ${disc.civil?`<label class="fld">Ground Floor Area (opt.)<input type="number" step="any" data-rcei="${i}" data-rcef="gf" value="${esc(it.gf??'')}" placeholder="${gfPh}" style="height:34px;"></label>`:''}
    </div>
   </div>
   <div class="rce-disc-bar">
    <span class="rce-disc-lbl">Included Disciplines:</span>
    <button type="button" class="rce-disc-pill ${disc.civil?'on-civ':''}" onclick="toggleRceBldgDisc(${i},'civil',${!disc.civil})"><span class="material-icons">${disc.civil?'check_box':'check_box_outline_blank'}</span>Civil Work</button>
    <button type="button" class="rce-disc-pill ${disc.ph?'on-ph':''}" onclick="toggleRceBldgDisc(${i},'ph',${!disc.ph})"><span class="material-icons">${disc.ph?'check_box':'check_box_outline_blank'}</span>Public Health (P.H.)</button>
    <button type="button" class="rce-disc-pill ${disc.ei?'on-ei':''}" onclick="toggleRceBldgDisc(${i},'ei',${!disc.ei})"><span class="material-icons">${disc.ei?'check_box':'check_box_outline_blank'}</span>Electrical (E.I.)</button>
   </div>
   ${civPanelHtml}
   ${phPanelHtml}
   ${elBlockHtml}
  </div>`;
 }).join('');
}
function renderRceStep2(p,r){
 const scopeBar=$('rceCondScopeBar'), body=$('rceCondCardsBody');
 if(!body)return;
 const civIdxs=getCivilBuildingIndices(p);
 if(!civIdxs.length){
  if(scopeBar) scopeBar.style.display='none';
  body.innerHTML=`<div style="padding:20px;border:1px dashed var(--border);border-radius:10px;background:var(--surface-2);text-align:center;">
   <span class="material-icons" style="font-size:32px;color:var(--primary);opacity:.7;">verified</span>
   <div style="font-weight:700;font-size:14px;margin-top:6px;">No Structural / Site Rate Conditions Needed</div>
   <div class="mu" style="font-size:12.5px;margin-top:4px;max-width:480px;margin-inline:auto;">Fire Fighting, Floor Height, Heavy Load, Foundation &amp; Soil additions apply only to Civil Plinth Area buildings. Because no building currently has <b>Civil Work</b> enabled, Step 2 is automatically skipped.</div>
   <div class="bar" style="justify-content:center;gap:8px;margin-top:12px;">
    <button type="button" class="btn btn-ghost btn-sm" onclick="setRceStep(1)">Back to Step 1</button>
    <button type="button" class="btn btn-primary btn-sm" onclick="setRceStep(3)">Continue to Campus Works →</button>
   </div>
  </div>`;
  syncRceGlobalMetaUI(p,r);
  return;
 }
 if(scopeBar){
  if(civIdxs.length>=2){
   scopeBar.style.display='flex';
   const tabs=[`<button type="button" class="rce-scope-tab ${rceCondTarget==='common'?'active':''}" onclick="setRceCondTarget('common')"><span class="material-icons" style="font-size:14px;">public</span>Common Campus Defaults</button>`];
   civIdxs.forEach((idx,pos)=>{
    const it=p.rce.items[idx], c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
    const lbl=(it.d||c.n).slice(0,22);
    tabs.push(`<button type="button" class="rce-scope-tab ${rceCondTarget===String(idx)?'active':''}" onclick="setRceCondTarget('${idx}')">B${pos+1}: ${esc(lbl)}${it.condCustom?' <span class="rce-custom-dot" title="Custom Override">●</span>':''}</button>`);
   });
   scopeBar.innerHTML=`<div class="rce-cond-scope-bar"><span class="mu" style="font-size:11px;font-weight:700;text-transform:uppercase;">Configure:</span>${tabs.join('')}</div>`;
  } else {
   rceCondTarget='common';
   scopeBar.style.display='none';
  }
 }
 const tgt=getActiveCondObj(p);
 const e=tgt.ext;
 const foundType=e.pile?'pile':(e.raft?'raft':'normal');
 const overrideBanner=!tgt.isCommon?`<div style="margin-bottom:10px;padding:8px 12px;border-radius:8px;background:${tgt.isCustom?'#fffbeb':'#eff6ff'};border:1px solid ${tgt.isCustom?'#fde68a':'#bfdbfe'};display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;"><span><b>${esc(tgt.it.d||(PAR_CIVIL.find(x=>x.id===tgt.it.cat)||PAR_CIVIL[0]).n)}</b> is currently <b>${tgt.isCustom?'using Custom Override rules':'inheriting Common Campus Defaults'}</b>.</span><label class="ck" style="margin:0;font-weight:600;"><input type="checkbox" ${tgt.isCustom?'checked':''} onchange="toggleRceCondCustom(${tgt.idx},this.checked)"> Custom Override for this Building</label></div>`:'';
 const disAttr=!tgt.isCommon&&!tgt.isCustom?'disabled':'';
 const soilInherits=!tgt.isCommon&&tgt.isCustom&&!tgt.it.cond?.soilCustom;
 const soilDisAttr=(!tgt.isCommon&&!tgt.isCustom)||soilInherits?'disabled':'';
 const sbcActive=!!(e.sbcOn||(+e.sbc||0)>0||(+e.sbcVal||0)>0);
 const sbcValNum=+(e.sbcVal||0);
 const sbcHintTxt=sbcValNum>=10?'≥10 T/sqm covered by standard rate':(sbcValNum>0?'Below 10 T/sqm standard':'Enter soil report value');
 const sbcHintCls=sbcValNum>=10?' is-warn':(sbcValNum>0?' is-ok':'');
 const htNum=+(e.height||3.6), depNum=+(e.depth||1.2), stNum=+(e.storeys||1);
 const htExtra=htNum>3.6?upStep((htNum-3.6)/0.3)*300:0;
 const depExtra=depNum>1.2?upStep((depNum-1.2)/0.3)*125:0;
 const stExtra=stNum>3?(stNum-3)*800:0;
 body.innerHTML=`${overrideBanner}<div class="rce-cond-stack" ${disAttr?'style="opacity:.72;"':''}>
  <!-- SECTION A: SUPERSTRUCTURE & ALL-FLOOR ADDITIONS -->
  <div class="rce-cond-card is-all">
   <div class="rce-cond-card-hdr">
    <div class="rce-cond-card-hdr-l"><span class="material-icons" style="color:#2563eb;">domain</span><div><strong>A. Superstructure &amp; All-Floor Additions</strong><span>PWD Cond. v, xii &amp; xvi — multiplied across Total Plinth Area</span></div></div>
    <span class="rce-scope-pill is-all">Total Plinth Area</span>
   </div>
   <div class="rce-cond-sub-lbl">Fire Fighting System (PWD Cond. v)</div>
   <div class="rce-choice-grid cols-4" style="margin-bottom:12px;">
    ${[['0','Not Required','₹0/sqm'],['500','No Wet Riser','+₹500/sqm'],['1000','Wet Riser System','+₹1,000/sqm'],['1500','Wet Riser + Sprinkler','+₹1,500/sqm']].map(([v,t,s])=>`<button type="button" class="rce-choice-card ${String(e.fire)===v?'active':''}" role="radio" aria-checked="${String(e.fire)===v}" ${disAttr} onclick="setRceCondField('fire','${v}')"><span class="rce-radio-dot" aria-hidden="true"></span><strong>${t}</strong><span>${s}</span></button>`).join('')}
   </div>
   <div class="rce-sec-split">
    <label class="rce-metric-box"><span>Floor-to-Floor Height <button type="button" class="info-tip-btn" data-tip="Standard floor-to-floor height is 3.6m. Each 0.3m (or part thereof) above 3.6m adds +₹300/sqm on Total Plinth Area (PWD Cond. xii)." aria-label="Floor height info"><span class="material-icons">info_outline</span></button></span><div class="rce-metric-inp"><input type="number" step="0.1" ${disAttr} value="${esc(e.height)}" oninput="setRceCondField('height',this.value)"><span class="rce-metric-unit">metres</span></div><span id="rceHtHint" class="rce-metric-hint${htExtra>0?' is-warn':''}">${htExtra>0?`+₹${htExtra}/sqm extra active`:'Standard: 3.6 m (₹0 extra)'}</span></label>
    <div class="rce-toggle-card ${e.heavy?'active':''}" style="display:flex;align-items:center;">
     <button type="button" class="rce-toggle-row" role="switch" aria-checked="${!!e.heavy}" ${disAttr} onclick="setRceCondField('heavy',${!e.heavy})">
      <span class="rce-toggle-copy"><strong>Heavy Structural Load</strong><span>${e.heavy?'Active: +₹1,800/sqm (>700–1200 kg/sqm)':'>700–1200 kg/sqm: +₹1,800/sqm (Cond. xvi)'}</span></span>
      <span class="rce-pill-switch" aria-hidden="true"></span>
     </button>
    </div>
   </div>
  </div>

  <!-- SECTION B: FOUNDATION & SITE SOIL ADDITIONS (GF ONLY) -->
  <div class="rce-cond-card is-gf">
   <div class="rce-cond-card-hdr">
    <div class="rce-cond-card-hdr-l"><span class="material-icons" style="color:#d97706;">foundation</span><div><strong>B. Foundation, Storeys &amp; Site Soil Additions</strong><span>PWD Cond. ii, iii, iv, viii, ix &amp; xiii — Ground Floor Area only</span></div></div>
    <span class="rce-scope-pill is-gf">Ground Floor Only</span>
   </div>
   <div class="rce-cond-sub-lbl">Foundation System (PWD Cond. iii &amp; iv)</div>
   <div class="rce-choice-grid cols-3" style="margin-bottom:12px;">
    <button type="button" class="rce-choice-card ${foundType==='normal'?'active':''}" role="radio" aria-checked="${foundType==='normal'}" ${disAttr} onclick="setRceCondField('foundType','normal')"><span class="rce-radio-dot" aria-hidden="true"></span><strong>Normal Footing</strong><span>₹0/sqm GF</span></button>
    <button type="button" class="rce-choice-card ${foundType==='raft'?'active':''}" role="radio" aria-checked="${foundType==='raft'}" ${disAttr} onclick="setRceCondField('foundType','raft')"><span class="rce-radio-dot" aria-hidden="true"></span><strong>Raft Foundation</strong><span>+₹4,200/sqm GF</span></button>
    <button type="button" class="rce-choice-card ${foundType==='pile'?'active':''}" role="radio" aria-checked="${foundType==='pile'}" ${disAttr} onclick="setRceCondField('foundType','pile')"><span class="rce-radio-dot" aria-hidden="true"></span><strong>Pile Foundation</strong><span>+₹13,000/sqm GF</span></button>
   </div>
   <div class="rce-sec-split" style="margin-bottom:12px;">
    ${tgt.isCommon&&civIdxs.length===1?`<label class="rce-metric-box"><span>Building Storeys (excl. Mumty) <button type="button" class="info-tip-btn" data-tip="Up to 3 storeys = ₹0 foundation extra. Each additional storey above 3 adds +₹800/sqm on Ground Floor area (PWD Cond. ii)." aria-label="Storeys info"><span class="material-icons">info_outline</span></button></span><div class="rce-metric-inp"><input type="number" min="1" step="1" value="${esc(e.storeys)}" oninput="setRceCondField('storeys',this.value)"><span id="rceStUnit" class="rce-metric-unit">${stNum===1?'storey':'storeys'}</span></div><span id="rceStHint" class="rce-metric-hint${stExtra>0?' is-warn':''}">${stExtra>0?`+₹${stExtra}/sqm GF active`:'≤3 storeys = ₹0 extra'}</span></label>`:'<div class="rce-metric-box" style="justify-content:center;color:#64748b;font-size:11.5px;line-height:1.35;">Storeys for multi-building projects are set per building in Step 1.</div>'}
    <label class="rce-metric-box"><span>Foundation Depth <button type="button" class="info-tip-btn" data-tip="Standard depth is 1.2m below GL. Every 0.3m (or part) beyond 1.2m adds +₹125/sqm on Ground Floor area (PWD Cond. xiii)." aria-label="Foundation depth info"><span class="material-icons">info_outline</span></button></span><div class="rce-metric-inp"><input type="number" step="0.1" ${disAttr} value="${esc(e.depth)}" oninput="setRceCondField('depth',this.value)"><span class="rce-metric-unit">metres below GL</span></div><span id="rceDepHint" class="rce-metric-hint${depExtra>0?' is-warn':''}">${depExtra>0?`+₹${depExtra}/sqm GF active`:'Standard: 1.2 m (₹0 extra)'}</span></label>
   </div>
   <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:7px;">
    <span class="rce-cond-sub-lbl" style="margin-bottom:0;">Site Soil Conditions (PWD Cond. viii &amp; ix)</span>
    ${!tgt.isCommon&&tgt.isCustom?`<label class="ck" style="margin:0;padding:2px 8px;font-size:11px;"><input type="checkbox" ${!soilInherits?'checked':''} onchange="setRceCondField('soilCustom',this.checked)"> Override campus soil</label>`:''}
   </div>
   <div class="rce-toggle-stack">
    <div class="rce-toggle-card ${e.sulph?'active':''}">
     <button type="button" class="rce-toggle-row" role="switch" aria-checked="${!!e.sulph}" ${soilDisAttr} onclick="setRceCondField('sulph',${!e.sulph})">
      <span class="rce-toggle-copy"><strong>Sulphate / Chloride Prone Soil</strong><span>${e.sulph?'Active: +₹300/sqm on Ground Floor Area':'Add +₹300/sqm GF for sulphate protection (PWD Cond. viii)'}</span></span>
      <span class="rce-pill-switch" aria-hidden="true"></span>
     </button>
    </div>
    <div class="rce-toggle-card is-expandable ${sbcActive?'active':''}">
     <button type="button" class="rce-toggle-row" role="switch" aria-checked="${sbcActive}" ${soilDisAttr} onclick="setRceCondField('sbcToggle',${!sbcActive})">
      <span class="rce-toggle-copy"><strong>Low Safe Bearing Capacity (&lt;10 T/sqm)</strong><span>${sbcActive?`Active: +₹${f2(+e.sbc||0).replace(/\.00$/,'')}/sqm GF${sbcValNum>0?` (Site SBC ${sbcValNum} T/sqm)`:''}`:'Standard soil assumption is 10 T/sqm (PWD Cond. ix)'}</span></span>
      <span class="rce-pill-switch" aria-hidden="true"></span>
     </button>
     ${sbcActive?`<div class="rce-sbc-drawer"><div class="rce-sbc-subgrid">
      <label class="rce-metric-box" style="background:#fff;"><span>Site Soil SBC</span><div class="rce-metric-inp"><input type="number" step="0.5" min="0" ${soilDisAttr} value="${esc(e.sbcVal||'')}" placeholder="e.g. 7.5" oninput="setRceCondField('sbcVal',this.value)"><span class="rce-metric-unit">T/sqm</span></div><span id="rceSbcHint" class="rce-metric-hint${sbcHintCls}">${sbcHintTxt}</span></label>
      <label class="rce-metric-box" style="background:#fff;"><span>Extra Cost Rate</span><div class="rce-metric-inp"><input type="number" step="any" min="0" ${soilDisAttr} value="${esc(e.sbc??0)}" oninput="setRceCondField('sbc',this.value)"><span class="rce-metric-unit">₹/sqm GF</span></div><span class="rce-metric-hint">As per soil report / design</span></label>
     </div></div>`:''}
    </div>
   </div>
  </div>

  <!-- SECTION C: PUBLIC HEALTH (P.H.) CALCULATION RULE -->
  <div class="rce-cond-card is-ph">
   <div class="rce-cond-card-hdr" style="margin-bottom:9px;">
    <div class="rce-cond-card-hdr-l"><span class="material-icons" style="color:#0891b2;">water_drop</span><div><strong>C. Public Health (P.H.) % Calculation Rule <button type="button" class="info-tip-btn" data-tip="Choose whether Internal &amp; External Public Health percentages are computed on the pure Base Plinth Area cost, or on total Civil cost including rate additions." aria-label="PH Base info"><span class="material-icons">info_outline</span></button></strong><span>Applies to Internal &amp; External P.H. percentage rows across all buildings</span></div></div>
    <span class="rce-scope-pill is-ph">Campus Rule</span>
   </div>
   ${tgt.isCommon?`<div class="rce-choice-grid cols-2">
    <button type="button" class="rce-choice-card ${e.phBase!=='civil'?'active':''}" role="radio" aria-checked="${e.phBase!=='civil'}" onclick="setRceCondField('phBase','base')"><span class="rce-radio-dot" aria-hidden="true"></span><strong>Base Plinth Cost</strong><span>Standard PWD method (excl. extras)</span></button>
    <button type="button" class="rce-choice-card ${e.phBase==='civil'?'active':''}" role="radio" aria-checked="${e.phBase==='civil'}" onclick="setRceCondField('phBase','civil')"><span class="rce-radio-dot" aria-hidden="true"></span><strong>Civil Cost (incl. Extras)</strong><span>Includes Fire / Foundation extras</span></button>
   </div>`:'<div class="mu" style="font-size:11.5px;padding:7px 10px;border-radius:7px;background:#f8fafc;border:1px dashed var(--border);">P.H. % calculation base is controlled from Common Campus Defaults.</div>'}
  </div>
 </div>`;
 syncRceGlobalMetaUI(p,r);
}
function renderRceStep3QuickBar(){
 if($('rceSiteQuickTabs')) $('rceSiteQuickTabs').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.rsqtab===rceSiteQuickTab));
 const qArr=rceSiteQuickTab==='ei'?RCE_CAMPUS_EI_QUICK:RCE_CAMPUS_CIVIL_QUICK;
 const qb=$('rceQuickBar'); if(!qb)return;
 const p=curProj(), step1EiTexts=[];
 (p?.rce?.items||[]).forEach(it=>{
  if(!isBuildingRceItem(it)) return;
  const pkg=PAR_EI_PKGS[it.pk];
  if(pkg&&it.el) [...pkg.lines,...PAR_EI_CM].forEach(l=>{if(it.el[l.c]?.on) step1EiTexts.push((l.l||'').toLowerCase());});
  (it.customEl||[]).forEach(ce=>{if(ce&&ce.on) step1EiTexts.push((ce.l||'').toLowerCase());});
 });
 const dupMatch=d=>{
  if(rceSiteQuickTab!=='ei'||!step1EiTexts.length) return false;
  const keys=[['solar',/solar/],['dg',/generator|dg\s*set/],['acd',/a\.?c\.?d/],['meter',/meter/],['modular',/modular/],['est',/estate|street\s*light/]];
  const dl=(d||'').toLowerCase();
  return keys.some(([,re])=>re.test(dl)&&step1EiTexts.some(t=>re.test(t)));
 };
 qb.innerHTML=qArr.map((q,qi)=>{
  const rtTxt=q.rate>0?`₹${f2(q.rate).replace(/\.00$/,'')}/${q.u==='ls'?'L.S.':q.u}`:'own rate';
  const inS1=dupMatch(q.d);
  const badge=inS1?'<span class="rce-dup-badge" title="A similar Electrical item is already ticked in Step 1 — avoid double counting">In Step 1</span>':'';
  return `<button type="button" class="rce-preset-chip" onclick="const arr=rceSiteQuickTab==='ei'?RCE_CAMPUS_EI_QUICK:RCE_CAMPUS_CIVIL_QUICK;const q=arr[${qi}];curProj().rce.items.push({cat:q.cat,d:q.d,n:1,q:q.cat==='ls'?1:0,u:q.u,rate:q.rate,phI:'',phE:'',pk:'',eiOpen:false,split:q.split||'civil',el:{},customEl:[]});renderAll();toast('Added preset: '+q.d);">+ ${esc(q.lbl||q.d)} <span class="rce-preset-rate">${esc(rtTxt)}</span>${badge}</button>`;
 }).join('');
}
function renderRceStep3(p,r){
 const hintsEl=$('rceSmartHints');
 if(hintsEl){
  const hints=[];
  const items=p.rce.items||[];
  const hasRwh=items.some(x=>/rain\s*water|rwh|recharge/i.test(x.d||''));
  const hasAud=items.some(x=>x.cat==='aud');
  const hasRh=items.some(x=>x.cat==='rest');
  if(r.civBldgCnt>0 && !hasRwh) hints.push('PWD Cond. (xv): Consider adding a Rain Water Harvesting recharge pit (₹20,000 L.S.) for building campuses.');
  if(hasAud) hints.push('Auditorium (Sr. 7): Rate excludes HVAC, acoustic wall/ceiling & stage sound system — add separately below if required.');
  if(hasRh) hints.push('Rest House (Sr. 8): Check if perimeter boundary wall, approach road & furniture provisions are needed.');
  if(r.onlyEi) hints.push('Electrical Wing Tip: For campus-wide estimates, add Estate Street Lighting (₹70–150/sqm), Solar Plant, A.C.D. & Metering Panel.');
  hintsEl.style.display=hints.length?'flex':'none';
  hintsEl.innerHTML=hints.map(h=>`<div><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;">lightbulb</span>${esc(h)}</div>`).join('');
 }
 renderRceStep3QuickBar();
 const siteIdxs=getRceSiteIndices(p);
 const siteCats=PAR_CIVIL.filter(x=>x.k!=='b'&&x.k!=='ei');
 const grpMap=new Map(); siteCats.forEach(x=>{if(!grpMap.has(x.g))grpMap.set(x.g,[]);grpMap.get(x.g).push(x);});
 const splitOn=!!p.rce.splitEiCivil;
 const splitSelHtml=(val,dataAttrs)=>rceSplitSelHtml(val,dataAttrs);
 $('rceSiteList').innerHTML=siteIdxs.map((i,pos)=>{
  const it=p.rce.items[i], c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL.find(x=>x.k==='ls')||PAR_CIVIL[0];
  const st=r.itemStats?.[i]||{total:0};
  const itemSplit=it.split==='balance'?'balance':'civil';
  const catOpts=[...grpMap.entries()].map(([g,arr])=>`<optgroup label="${esc(g)}">${arr.map(x=>`<option value="${x.id}" ${x.id===it.cat?'selected':''}>${esc(x.n)}${x.r>0?` (₹${x.r}/${x.u})`:''}</option>`).join('')}</optgroup>`).join('');
  const mLen=(it.meas||[]).length, hasMeas=mLen>0;
  const rceQtyHtml=`<label class="fld">Qty / Length<div style="display:flex;align-items:center;gap:4px;"><button type="button" class="btn-icon ${hasMeas?'meas-on':''}" style="width:28px;height:28px;flex-shrink:0;" onclick="openMeasModal('rce',0,0,${i})" title="Measure"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${mLen}</span></button><input type="number" step="any" data-rcei="${i}" data-rcef="q" value="${esc(it.q)}" ${hasMeas?'readonly style="background:#eff6ff;color:var(--primary);font-weight:700;"':''}></div></label>`;
  const unitOptsHtml=c.k==='a'
   ?`<option value="sqm" ${it.u==='sqm'?'selected':''}>sqm</option><option value="sft" ${it.u==='sft'?'selected':''}>sft</option>`
   :(c.k==='l'
     ?`<option value="rmt" ${it.u==='rmt'?'selected':''}>rmt</option><option value="rft" ${it.u==='rft'?'selected':''}>rft</option>`
     :`<option value="unit" ${it.u==='unit'?'selected':''}>unit</option><option value="cum" ${it.u==='cum'?'selected':''}>cum</option><option value="sqm" ${it.u==='sqm'?'selected':''}>sqm</option><option value="rmt" ${it.u==='rmt'?'selected':''}>rmt</option>`);
  const dimFields=c.k==='ls'
   ?`<label class="fld">Nos.<input type="number" step="any" data-rcei="${i}" data-rcef="n" value="${esc(it.n??1)}"></label><label class="fld">Lump Sum Rate (₹)<input type="number" step="any" data-rcei="${i}" data-rcef="rate" value="${esc(it.rate??'')}" placeholder="0"></label>`
   :`${rceQtyHtml}<label class="fld">Unit${hasMeas?' <span style="font-size:10px;color:var(--primary);">(sheet)</span>':''}<select data-rcei="${i}" data-rcef="u" ${hasMeas?'disabled':''}>${unitOptsHtml}</select></label>`;
  const hdrSplitHtml=splitOn?splitSelHtml(itemSplit,`data-rcei="${i}" data-rcef="split"`):'';
  const isCustomLin=(it.cat==='cl'), isCustomArea=(it.cat==='ca');
  const rateUnitLbl=c.k==='a'?((it.u==='sft'&&isCustomArea)?'sft':'sqm'):(c.k==='l'?((it.u==='rft'&&isCustomLin)?'rft':'rmt'):(it.u||'unit'));
  const convHint=(c.k==='l'&&!isCustomLin&&it.u==='rft'&&(+it.q||0)>0)?`<div class="mu" style="font-size:10.5px;margin-top:2px;">= ${f2((+it.q||0)*FT)} rmt × ₹${f2(it.rate!==''&&it.rate!=null?+it.rate:c.r)}/rmt</div>`:((c.k==='a'&&!isCustomArea&&it.u==='sft'&&(+it.q||0)>0)?`<div class="mu" style="font-size:10.5px;margin-top:2px;">= ${f2((+it.q||0)*SQFT)} sqm × ₹${f2(it.rate!==''&&it.rate!=null?+it.rate:c.r)}/sqm</div>`:'');
  const curRateVal=it.rate!==''&&it.rate!=null?+it.rate:c.r;
  const zeroScopeHtml=(curRateVal===0)?`<label class="ck" style="margin-top:6px;padding:3px 8px;font-size:11px;display:inline-flex;"><input type="checkbox" data-rcei="${i}" data-rcef="zeroScope" ${it.zeroScope?'checked':''}> ₹0 / Excluded Scope (e.g. MGNREGA — hides warning alert)</label>`:'';
  return `<div class="card" style="padding:10px 12px; background:var(--surface-2); margin-bottom:8px;">
   <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
    <div style="display:flex;align-items:center;gap:7px;">
     <span class="sr-badge" style="background:#dcfce7;color:#15803d;">S${pos+1}</span>
     <span class="pill pill-green" style="font-size:11px;" data-rcecost="${i}" title="Exact Item Total: ₹${f2(st.total)}">${fmtCompactRs(st.total)}</span>
     ${hdrSplitHtml}
    </div>
    <div class="bar" style="gap:4px;">
     <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;" onclick="moveRceItemScoped(${i},-1,'site')" title="Move Up" ${pos===0?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_upward</span></button>
     <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;" onclick="moveRceItemScoped(${i},1,'site')" title="Move Down" ${pos===siteIdxs.length-1?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_downward</span></button>
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;" onclick="dupRceItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:14px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 8px;" onclick="const pr=curProj();const del=pr.rce.items[${i}];pr.rce.items.splice(${i},1);renderAll();showUndoToast('Site item deleted',()=>{pr.rce.items.splice(${i},0,del);renderAll();});">Delete</button>
    </div>
   </div>
   <div class="grid" style="grid-template-columns:${c.k!=='ls'?'1.5fr 2fr 130px':'1.2fr 2fr'}; gap:8px; margin-bottom:8px;">
    <label class="fld">Category<select data-rcei="${i}" data-rcef="cat">${catOpts}</select></label>
    <label class="fld">Description<input data-rcei="${i}" data-rcef="d" value="${esc(it.d||'')}" placeholder="${esc(c.n)}"></label>
    ${c.k!=='ls'?`<label class="fld">Rate (₹/${esc(rateUnitLbl)})<input type="number" step="any" data-rcei="${i}" data-rcef="rate" value="${esc(it.rate??'')}" placeholder="${c.r}"></label>`:''}
   </div>
   <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:8px;">${dimFields}</div>
   ${convHint}${zeroScopeHtml}
  </div>`;
 }).join('')||renderEmptyState({icon:'route',title:'No Campus or External Works Added',subtitle:'Use the Quick-Add Presets above, or add a custom item.'});
 upgradeAllSelects($('rceSiteList'));
}
function renderRce(){
 const p=curProj();if(!p)return;
 const r=calcRce(p);
 setKpiAmt('rceKpiSub',r.sub); setKpiAmt('rceKpiGrand',r.grand); renderRceAttn(p);
 renderRceStepper(p,r);
 renderRceStep1(p,r);
 renderRceStep2(p,r);
 renderRceStep3(p,r);
 if($('rceGroupPartToggle')) $('rceGroupPartToggle').checked=(p.rce.groupByPart!==false);
 if($('rceSplitToggle')) $('rceSplitToggle').checked=!!p.rce.splitEiCivil;
 const hasAnyEi=(r.eiTotal>0)||(p.rce.items||[]).some(it=>(isBuildingRceItem(it)&&getRceBldgDisciplines(it).ei)||it.split==='balance'||/street\s*light|solar|a\.?c\.?d|meter|dg\s*set|generator|substation|modular|electric/i.test(it.d||''));
 if($('rceSplitWrap')) $('rceSplitWrap').style.display=(hasAnyEi||p.rce.splitEiCivil)?'inline-flex':'none';
 $('rceTaxRef').textContent=r.onlyEi?`(A: ₹${f2(r.sub)} • E.I.: ₹${f2(r.eiTotal)})`:`(A: ₹${f2(r.sub)} • Bldg: ₹${f2(r.bldgCost)} • Campus: ₹${f2(r.siteCost)})`;
 $('rceTaxRows').innerHTML=renderChargeCards(p.rce.charges,r.taxInfo,'rce');
 renderRceChargeQuickBar(p);
 renderRceCostShare(r);
 $('rceAbstractOut').innerHTML=renderRceAbstractTableHtml(p,r);
 upgradeAllSelects($('view-rce'));
}
$('rceStepperBar')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-rcestep]'); if(!b)return;
 setRceStep(+b.dataset.rcestep);
});
$('rceSiteQuickTabs')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-rsqtab]'); if(!b)return;
 rceSiteQuickTab=b.dataset.rsqtab;
 renderRceStep3QuickBar();
});
$('btnRceAddBldg')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const defCat=PAR_CIVIL[0];
 p.rce.items.push({cat:defCat.id,d:'',q:0,gf:'',n:1,u:'sqm',rate:'',phI:'',phE:'',storeys:1,incCivil:true,incPh:true,incEi:true,pk:defCat.ei||'',eiOpen:false,split:'civil',el:{ei:{on:true,q:'',r:''}},customEl:[]});
 rceStep=1;
 saveProjectsLocal(); renderAll();
});
$('btnRceAddSite')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 p.rce.items.push({cat:'ls',d:'',n:1,q:1,u:'ls',rate:0,phI:'',phE:'',pk:'',eiOpen:false,split:'civil',el:{},customEl:[]});
 rceStep=3;
 saveProjectsLocal(); renderAll();
});
$('rceGroupPartToggle')?.addEventListener('change',e=>{
 const p=curProj(); if(!p)return;
 p.rce.groupByPart=!!e.target.checked;
 saveProjectsLocal(); renderRce();
});
$('rceSplitToggle')?.addEventListener('change',e=>{
 const p=curProj(); if(!p)return;
 p.rce.splitEiCivil=!!e.target.checked;
 saveProjectsLocal(); renderRce(); renderProjects();
});
$('btnRceAddTax').onclick=()=>openTaxModal('rce',-1);
$('btnRceRatesRef').onclick=()=>{renderRatesModal();$('ratesModal').classList.add('open');};
function getProjectSigDesignations(p, title=''){
 const isEiRce=!!(p&&p.rce&&calcRce(p).onlyEi&&/rough cost/i.test(title||''));
 const defs=[PREFS.sig1d||(isEiRce?'Junior Engineer (Electrical)':'Junior Engineer (Civil)'),PREFS.sig2d||'Sub-Divisional Engineer',PREFS.sig3d||'Executive Engineer'];
 const custom=Array.isArray(p?.meta?.sigs)?p.meta.sigs:null;
 return [0,1,2].map(i=>(custom&&custom[i]!==undefined)?String(custom[i]):defs[i]);
}
function isProjectSigReversed(p){
 return p?.meta?.sigRev!==undefined?!!p.meta.sigRev:!!PREFS.sigRev;
}
function getOrderedProjectSigs(p, title=''){
 const arr=getProjectSigDesignations(p,title).map((label,idx)=>({idx,label}));
 return isProjectSigReversed(p)?arr.reverse():arr;
}
function syncRcePrtSigRevUI(p){
 const rev=isProjectSigReversed(p);
 $('rcePrtSigGrid')?.classList.toggle('is-rev',rev);
 $('piSigGrid')?.classList.toggle('is-rev',rev);
 const btn=$('btnRcePrtSigRev');
 if(btn){
  btn.classList.toggle('btn-soft',rev);
  btn.classList.toggle('btn-ghost',!rev);
  btn.innerHTML=`<span class="material-icons" style="font-size:13px;">swap_horiz</span> ${rev?'Order: EE → JE':'Reverse Order'}`;
 }
 const piBtn=$('btnPiSigRev');
 if(piBtn){
  piBtn.classList.toggle('btn-soft',rev);
  piBtn.classList.toggle('btn-ghost',!rev);
  piBtn.innerHTML=`<span class="material-icons" style="font-size:13px;">swap_horiz</span> ${rev?'Order: EE → JE':'Reverse Order'}`;
 }
}
let _piSaveTimer=null;
function formatPiMetaHtml(m){
 const areaLbl=m.area==='urban'?'Urban':'Rural';
 const parts=[];
 if(m.dept) parts.push(`<span>${esc(m.dept)}</span>`);
 if(m.district) parts.push(`<span>${esc(m.district)}</span>`);
 parts.push(`<span class="pi-area-chip">${areaLbl}</span>`);
 if(m.date) parts.push(`<span class="mono">${esc(fmtDMY(m.date))}</span>`);
 return parts.join('<span class="pi-meta-sep" aria-hidden="true">•</span>');
}
function flashPiSaved(){
 const el=$('piSaveStatus'); if(!el) return;
 el.innerHTML='<span class="pi-save-dot"></span> Saved';
 el.classList.add('is-flash');
 clearTimeout(_piSaveTimer);
 _piSaveTimer=setTimeout(()=>{
  if($('piSaveStatus')){
   $('piSaveStatus').innerHTML='<span class="pi-save-dot"></span> Auto-saved';
   $('piSaveStatus').classList.remove('is-flash');
  }
 },1400);
}
function renderProjInfoView(){
 const p=curProj(); if(!p) return;
 p.meta=p.meta||{};
 const m=p.meta;
 if($('piHeroTitle')) $('piHeroTitle').textContent=(m.work||'').trim()||'Untitled Work';
 if($('piHeroSub')) $('piHeroSub').innerHTML=formatPiMetaHtml(m);
 // Stage summaries (match Dashboard calculations)
 const rceRes=calcRce(p);
 const estRes=calcEst(p);
 const billRes=calcBill(p);
 if($('piSumRce')) $('piSumRce').textContent=`₹ ${f2(rceRes.grand||0)}`;
 if($('piSumEst')) $('piSumEst').textContent=`₹ ${f2(estRes.grand||0)}`;
 if($('piSumBill')) $('piSumBill').textContent=`₹ ${f2(billRes.net||0)}`;
 // Live-editable metadata fields (never clobber focused input)
 const normM={...m,area:(m.area||PREFS.area||'rural')};
 ['work','area','date','loc','tehsil','district','dept','circle','division','subdiv','office'].forEach(k=>{
  const el=$('pi'+k[0].toUpperCase()+k.slice(1));
  if(el&&document.activeElement!==el){
   el.value=normM[k]||'';
   if(el.tagName==='SELECT'&&typeof syncSearchableSelect==='function') syncSearchableSelect(el);
  }
 });
 // Signatories
 const sigs=getProjectSigDesignations(p,'');
 [0,1,2].forEach(i=>{
  const el=$('piSig'+(i+1));
  if(el&&document.activeElement!==el) el.value=sigs[i]||'';
 });
 syncRcePrtSigRevUI(p);
}
window.renderProjInfoView=renderProjInfoView;
$('btnPiBackup')?.addEventListener('click',()=>{const p=curProj();if(p&&typeof backupProject==='function')backupProject(p.id);});
$('btnPiDatePick')?.addEventListener('click',()=>{
 const inp=$('piDate'); if(!inp) return;
 if(typeof inp.showPicker==='function'){ try{inp.showPicker();return;}catch(_){} }
 inp.focus();
});
document.querySelectorAll('#view-projinfo [data-pimeta]').forEach(el=>{
 const evt=el.tagName==='SELECT'||el.type==='date'?'change':'input';
 el.addEventListener(evt,()=>{
  const p=curProj(); if(!p) return;
  p.meta=p.meta||{};
  const key=el.dataset.pimeta;
  const val=key==='area'?(el.value||'rural'):el.value;
  p.meta[key]=val;
  saveProjectsLocal();
  if($('piHeroTitle')) $('piHeroTitle').textContent=(p.meta.work||'').trim()||'Untitled Work';
  if($('piHeroSub')) $('piHeroSub').innerHTML=formatPiMetaHtml(p.meta);
  if($('activeProjBadge')){
   $('activeProjBadge').textContent=(p.meta.work||'').trim()||'Untitled Work';
   $('activeProjBadge').title=`${p.meta.work||'Untitled Work'} (${fmtDMY(p.meta.date)}) — View / Edit Project Details`;
  }
  if($('sideCtxProjName')) $('sideCtxProjName').textContent=(p.meta.work||'').trim()||'Active Project';
  flashPiSaved();
 });
});
[0,1,2].forEach(i=>{
 $('piSig'+(i+1))?.addEventListener('input',e=>{
  updateProjectSig(i,e.target.value);
  flashPiSaved();
 });
});
window.toggleProjectSigReverse=()=>{
 const p=curProj(); if(!p) return;
 p.meta=p.meta||{};
 p.meta.sigRev=!isProjectSigReversed(p);
 saveProjectsLocal();
 syncRcePrtSigRevUI(p);
 if(ACTIVE_VIEW==='reports') renderReportsView();
};
window.updateProjectSig=(idx, val)=>{
 const p=curProj(); if(!p) return;
 p.meta=p.meta||{};
 if(!Array.isArray(p.meta.sigs)) p.meta.sigs=getProjectSigDesignations(p,'Rough Cost Estimate (RCE)');
 p.meta.sigs[idx]=String(val??'');
 if($(`rcePrtSig${idx+1}`) && document.activeElement!==$(`rcePrtSig${idx+1}`)) $(`rcePrtSig${idx+1}`).value=p.meta.sigs[idx];
 saveProjectsLocal();
};
window.saveProjectSigsAsDefault=()=>{
 const p=curProj(); if(!p) return;
 const s=$('rcePrintModal')?.classList.contains('open')
  ?[($('rcePrtSig1')?.value??''),($('rcePrtSig2')?.value??''),($('rcePrtSig3')?.value??'')]
  :getProjectSigDesignations(p,'Rough Cost Estimate (RCE)');
 PREFS.sig1d=s[0]; PREFS.sig2d=s[1]; PREFS.sig3d=s[2];
 PREFS.sigRev=isProjectSigReversed(p);
 savePrefsLocal?.();
 if(sbClient&&sbSession?.user) sbClient.rpc('save_rce_preferences',{p_prefs:PREFS}).catch(()=>{});
 toast('Saved signature designations & order as default!');
};
function buildOfficialPrintHeaderHtml(p, title, opts={}){
 const m=p?.meta||{};
 const deptTxt=opts.dept!==undefined?opts.dept:(m.dept||'Haryana PWD (B&R)');
 const officeLine=[
  m.office?`Office: ${m.office}`:'',
  m.subdiv?`Sub-Division: ${m.subdiv}`:'',
  m.division?`Division: ${m.division}`:'',
  m.circle?`Circle: ${m.circle}`:''
 ].filter(Boolean).join(' • ');
 const siteLine=[
  m.loc?`Location: ${m.loc}`:'',
  m.tehsil?`Tehsil/Block: ${m.tehsil}`:'',
  m.district?`District: ${m.district}`:'',
  m.area?`Area: ${m.area==='urban'?'Urban':'Rural'}`:'',
  m.date?`Date: ${fmtDMY(m.date)}`:''
 ].filter(Boolean).join(' • ');
 const workName=opts.work!==undefined?opts.work:(m.work||'');
 const metaLines=opts.sub!==undefined
  ?(opts.sub?`<div class="ps-office">${esc(opts.sub)}</div>`:'')
  :`${officeLine?`<div class="ps-office">${esc(officeLine)}</div>`:''}${siteLine?`<div class="ps-office">${esc(siteLine)}</div>`:''}`;
 const workHtml=(opts.sub===undefined&&workName)?`<div class="ps-work-name">Name of Work: ${esc(workName)}</div>`:'';
 return `<div class="hdr ps-hdr"><h2 class="ps-dept">${esc(deptTxt)}</h2>${metaLines}<div class="ps-doc-title">${esc(title)}</div>${workHtml}</div>`;
}
function printDocument(title, bodyHtml, orient='portrait', opts={}){
 const p=curProj();
 const psz=opts.paperSize||PREFS.psz||'A4';
 const hdr=buildOfficialPrintHeaderHtml(p,title,opts);
 const sigArr=getOrderedProjectSigs(p,title).map(x=>x.label.trim()).filter(Boolean);
 const sigs=(opts.hideSigs||!sigArr.length)?'':`<div class="sigs">${sigArr.map(s=>`<div>${esc(s)}</div>`).join('')}</div>`;
 const w=window.open('','_blank');
 if(w){
  w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title><style>
   @page{size:${psz} ${orient||'portrait'};margin:10mm;}
   @page cm-portrait{size:${psz} portrait;margin:10mm;}
   @page cm-landscape{size:${psz} landscape;margin:10mm;}
   .cm-page-portrait{page:cm-portrait;}
   .cm-page-landscape{page:cm-landscape;}
   .cm-page-break{break-before:page;page-break-before:always;}
   body{font:9.5pt/1.38 "Roboto",Arial,sans-serif;color:#111;margin:0;padding:12px;}
   .hdr{text-align:center;border-bottom:2px solid #0b57d0;padding-bottom:9px;margin-bottom:12px;}
   .hdr h2,.ps-dept{margin:0;font-size:13.5pt;font-weight:800;text-transform:uppercase;letter-spacing:.35px;color:#0f172a;}
   .ps-office{font-size:8.6pt;color:#334155;margin-top:2px;line-height:1.4;}
   .ps-doc-title{margin-top:7px;font-size:9.8pt;font-weight:700;text-transform:uppercase;letter-spacing:.35px;color:#0b57d0;}
   .ps-work-name{margin-top:3px;font-size:11.2pt;font-weight:700;color:#0f172a;line-height:1.32;}
   table{width:100%;border-collapse:collapse;font-size:8.6pt;margin-bottom:10px;}
   thead{display:table-header-group;} tr{page-break-inside:avoid;}
   th,td{border:1px solid #475569;padding:4px 6px;vertical-align:top;}
   th{background:#f1f5f9;font-weight:700;text-transform:uppercase;font-size:7.8pt;}
   .r{text-align:right}.c{text-align:center}.mono{font-family:"Roboto",Arial,sans-serif;font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1,"zero" 0;}
   .tot td{font-weight:700;background:#f1f5f9}.gt td{font-weight:700;background:#e8f0fe;color:#0b57d0;}
   .sub-tot td{font-weight:700;background:#f8fafc;color:#1e293b;}
   tr.doq-item-row td{background:#eef4ff;font-weight:600;}
   tr.doq-sc-row td{background:#f8fafc;font-weight:600;}
   .doq-annex-ref{display:inline-block;margin-left:4px;padding:0 4px;border-radius:3px;font-size:7.3pt;font-weight:700;background:#e8f0fe;color:#0b57d0;border:1px solid #bfd2ee;white-space:nowrap;}
   .anx-print-banner{display:flex;align-items:center;gap:8px;border-bottom:1.5px solid #0b57d0;padding-bottom:4px;margin:0 0 8px;}
   .anx-print-banner span{background:#0b57d0;color:#fff;font-weight:800;font-size:8pt;padding:2px 6px;border-radius:3px;}
   .anx-print-banner h3{margin:0;font-size:11pt;color:#0f172a;}
   .anx-recon-strip{border:1px solid #cbd5e1;border-radius:4px;padding:5px 8px;margin:0 0 8px;font-size:8.2pt;background:#f8fafc;}
   .anx-recon-strip.is-match{border-color:#86efac;background:#f0fdf4;}
   .anx-recon-strip.is-drift{border-color:#fcd34d;background:#fffbeb;}
   .anx-recon-badge{font-weight:700;margin-right:8px;}
   .bbs-shape-svg{display:inline-flex;align-items:center;justify-content:center;color:#0b57d0;}
   .anx-svg-legend{display:flex;gap:10px;margin:0 0 8px;flex-wrap:wrap;}
   .anx-svg-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid #cbd5e1;border-radius:4px;padding:2px 7px;font-size:7.6pt;color:#334155;}
   .anx-sub-h{margin:10px 0 5px;font-size:9.2pt;color:#0f172a;}
   tr.rce-sub-row td{background:#fafcff;}
   tr.rce-sub-row td:nth-child(2){padding-left:20px;color:#334155;font-size:8.2pt;}
   .rce-sub-arrow{color:#94a3b8;margin-right:4px;font-weight:700;}
   tr.rce-part-hdr td{background:#e8f0fe;color:#0b57d0;font-weight:700;font-size:8.3pt;text-transform:uppercase;letter-spacing:.35px;padding:5px 7px;}
   tr.rce-part-sub td{background:#f1f5f9;font-weight:700;font-size:8.4pt;color:#0f172a;}
   .pill{display:inline-block;padding:1px 5px;border-radius:4px;font-size:8pt;border:1px solid #cbd5e1;}
   .keep-together{page-break-inside:avoid;break-inside:avoid;}
   .sigs{display:flex;justify-content:space-between;gap:18px;margin-top:34px;font-size:9pt;font-weight:600;page-break-inside:avoid;}
   .sigs div{flex:1;text-align:center;min-width:140px;border-top:1px solid #334155;padding-top:4px;}
   .anx-hub-bar,.anx-card-actions,.anx-pkg-ck,.anx-empty-grid,.anx-recon-act,.res-just-controls,.res-just-readiness,.res-just-sig-footer,.res-gate-strip,.res-an-toolbar,.res-an-chev,.res-an-acts,.res-stepper-bar,.res-save-bar,.res-abs-bar .bar,.res-pop-card,.res-pop-backdrop{display:none!important;}
   .res-an-child-row.is-collapsed,.res-an-subgrp-row.is-collapsed{display:table-row!important;}
   .res-an-desc-1l{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;}
   .res-split-wrap{margin-top:8px;}
   .res-split-bar{display:flex;height:6px;border-radius:99px;overflow:hidden;border:1px solid #cbd5e1;margin-bottom:4px;}
   .res-split-seg.is-mat{background:#2563eb;}.res-split-seg.is-lab{background:#16a34a;}.res-split-seg.is-mach{background:#d97706;}
   .res-split-leg{display:flex;gap:12px;flex-wrap:wrap;font-size:8pt;color:#334155;}
   .res-just-hero{border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;margin-bottom:10px;background:#f8fafc;}
   .res-just-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;}
   .res-just-verdict{font-weight:800;font-size:9.2pt;padding:3px 8px;border:1px solid #94a3b8;border-radius:4px;display:inline-block;}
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
 if(!opts.hideMetaBox && (offParts.length||siteParts.length)){
  parts.push(`<div style="margin-bottom:8px;padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;font-size:8.5pt;line-height:1.45;">${offParts.length?`<div>${offParts.join(' • ')}</div>`:''}${siteParts.length?`<div>${siteParts.join(' • ')}</div>`:''}</div>`);
 }
 const onlyEi=!!r.onlyEi;
 if(incCond&&!onlyEi&&r.civBldgCnt>0){
  const condList=[...r.ex.all.map(x=>`${x[0]} (+₹${x[1]}/sqm on Total Plinth Area)`),...r.ex.gf.map(x=>`${x[0]} (+₹${x[1]}/sqm on Ground Floor Area)`)];
  const custBldgs=getCivilBuildingIndices(p).filter(idx=>p.rce.items[idx]?.condCustom).map(idx=>{
   const it=p.rce.items[idx], bx=getBuildingExt(p,it), be=r.perBldgEx?.[idx]||rceExtras(bx);
   const cl=[...be.all.map(x=>`${x[0]} (+₹${x[1]}/sqm)`),...be.gf.map(x=>`${x[0]} (+₹${x[1]}/sqm GF)`)];
   return `<div><b>Override — ${esc(it.d||(PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0]).n)} (${bx.storeys} Storey${bx.storeys>1?'s':''}, Ht ${bx.height}m, Depth ${bx.depth}m):</b> ${cl.length?cl.map(esc).join(' • '):'Normal site'}</div>`;
  });
  parts.push(`<div style="margin:6px 0 10px;padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:8.5pt;"><div><b>Common Conditions Applied (Floor Ht ${e.height||3.6}m, Depth ${e.depth||1.2}m, P.H. on ${e.phBase==='civil'?'Civil Cost':'Base Plinth'}):</b> ${condList.length?condList.map(esc).join(' • '):'Normal site conditions up to 3 storeys (no extra conditions applied).'}</div>${custBldgs.join('')}</div>`);
 }
 if(incAbs){
  parts.push(renderRceAbstractTableHtml(p,r));
 }
 if(incDoq){
  const mRows=[];
  const anyImp=(p.rce.items||[]).some(it=>(it.meas||[]).length&&it.unitSys==='imperial');
  const colSpan=anyImp?8:7;
  const pushDoqBlock=(titleTxt, bgCol, measArr, unitSys, uCode)=>{
   const isImp=unitSys==='imperial';
   const sysLbl=isImp?'Imperial (ft)':'Metric (m)';
   mRows.push(`<tr style="background:${bgCol};font-weight:600;"><td colspan="${colSpan}">${esc(titleTxt)} <span style="font-weight:400;font-size:8pt;color:#475569;">(${sysLbl})</span></td></tr>`);
   let blockTot=0, blockImpTot=0;
   measArr.forEach(rw=>{
    const mQty=rowMeasQty(rw,unitSys,null,uCode);
    const iQty=isImp?rawImpQty(rw,null):0;
    blockTot+=r3(mQty); blockImpTot+=iQty;
    const isDed=!!rw.deduct||mQty<0||isDeductDesc(rw.desc);
    const dLbl=esc(rw.desc||'—')+(isDed?' <span style="color:#b91c1c;font-weight:700;font-size:7.6pt;">(Deduct)</span>':'');
    const noStr=fmtM3(rw.no)?(isDed&&(+evalMeasNum(rw.no))>0?'-'+fmtM3(rw.no):fmtM3(rw.no)):'';
    mRows.push(`<tr${isDed?' style="background:#fef2f2;"':''}><td>${dLbl}</td><td class="r mono">${noStr}</td><td class="r mono">${fmtM3(rw.l)}</td><td class="r mono">${fmtM3(rw.b)}</td><td class="r mono">${fmtM3(rw.h)}</td><td class="r mono">${fmtM3(rw.direct)}</td>${anyImp?`<td class="r mono">${isImp?f2(iQty):''}</td>`:''}<td class="r mono"><b>${f3(mQty)}</b></td></tr>`);
   });
   mRows.push(`<tr class="sub-tot"><td colspan="6" class="r">Total (${esc(uCode||'sqm')})</td>${anyImp?`<td class="r mono">${isImp?f2(blockImpTot):''}</td>`:''}<td class="r mono"><b>${f3(blockTot)}</b></td></tr>`);
  };
  (p.rce.items||[]).forEach((it,idx)=>{
   const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
   const uCode=getMeasItemUnit(it,'rce');
   if((it.meas||[]).length){
    pushDoqBlock(`#${idx+1} ${it.d||c.n}`,'#eef4ff',it.meas,it.unitSys||'metric',uCode);
   }
   const pkg=PAR_EI_PKGS[it.pk];
   if(pkg&&it.el){
    [...pkg.lines,...PAR_EI_CM].forEach(l=>{
     const ev=it.el[l.c];
     if(ev&&ev.on&&(ev.meas||[]).length){
      pushDoqBlock(`#${idx+1} E.I.: ${l.l}`,'#f0fdf4',ev.meas,ev.unitSys||'metric','sqm');
     }
    });
   }
  });
  if(mRows.length){
   parts.push(`<h3 style="margin:12px 0 6px;font-size:10.5pt;color:#0b57d0;">RCE Detail of Measurements (DOQ)</h3><table class="std"><thead><tr><th>Description</th><th class="r">No.</th><th class="r">L</th><th class="r">B</th><th class="r">H</th><th class="r">Direct Qty</th>${anyImp?'<th class="r">Qty (Imperial)</th>':''}<th class="r">Qty (Metric)</th></tr></thead><tbody>${mRows.join('')}</tbody></table>`);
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
  parts.push(`<div style="margin:10px 0;">${onlyEi?'':`<b style="font-size:9pt;">Governing Civil Conditions (Memo No. 85806-85818/WI dt. 26.05.2021):</b><ol style="margin:4px 0 8px;padding-left:18px;font-size:8pt;line-height:1.45;">${PAR_CONDS.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`}<b style="font-size:9pt;">Electrical (E.I.) Notes (Memo No. 97580-97594 dt. 11.06.2021):</b><ol style="margin:4px 0;padding-left:18px;font-size:8pt;line-height:1.45;">${PAR_EI_NOTES.map(x=>`<li>${esc(x)}</li>`).join('')}</ol></div>`);
 }
 const refTxt=onlyEi
  ?'Haryana PWD (B&amp;R) Electrical Wing EIC (E,M&amp;H) Plinth Area Rates Memo No. 97580-97594 dt. 11.06.2021.'
  :'Haryana PWD (B&amp;R) Plinth Area Rates Memo No. 85806-85818/WI dt. 26.05.2021 (circulated vide 86808/WI dt. 27.05.2021) &amp; EIC (E,M&amp;H) Memo No. 97580-97594 dt. 11.06.2021.';
 parts.push(`<div style="margin-top:8px;padding:6px 9px;border-top:1px dashed #cbd5e1;font-size:8pt;color:#475569;"><div><b>Reference:</b> ${refTxt}</div><div style="margin-top:3px;"><b>Disclaimer:</b> ${esc(PAR_DISCLAIMER)}</div></div>`);
 return parts.join('');
}
let rcePrtNotesMode='list';
$('rcePrtNotesMode')?.addEventListener('click',e=>{
 const b=e.target.closest('[data-nmode]'); if(!b)return;
 rcePrtNotesMode=b.dataset.nmode;
 $('rcePrtNotesMode').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
});
$('btnRcePreview')?.addEventListener('click',()=>openReportsView('rce','rce'));
$('btnRcePrint').onclick=()=>{
 const p=curProj(); if(!p)return;
 if($('rcePrtPaper')) $('rcePrtPaper').value=PREFS.psz||'A4';
 if($('rcePrtNotes')) $('rcePrtNotes').value=p.rce.printNotes||'';
 const sArr=getProjectSigDesignations(p,'Rough Cost Estimate (RCE)');
 if($('rcePrtSig1')) $('rcePrtSig1').value=sArr[0];
 if($('rcePrtSig2')) $('rcePrtSig2').value=sArr[1];
 if($('rcePrtSig3')) $('rcePrtSig3').value=sArr[2];
 syncRcePrtSigRevUI(p);
 if($('rcePrintModal')){
  upgradeAllSelects($('rcePrintModal'));
  if($('rcePrtPaper')) syncSearchableSelect($('rcePrtPaper'));
  if($('rcePrtOrient')) syncSearchableSelect($('rcePrtOrient'));
  $('rcePrintModal').classList.add('open');
 } else {
  printDocument('Rough Cost Estimate (RCE)', buildRceDocumentHtml(p,{incRules:false,hideMetaBox:true}));
 }
};
$('btnRcePrintRun')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 const notes=$('rcePrtNotes')?.value||'';
 p.rce.printNotes=notes;
 p.meta=p.meta||{};
 p.meta.sigs=[($('rcePrtSig1')?.value??''),($('rcePrtSig2')?.value??''),($('rcePrtSig3')?.value??'')];
 saveProjectsLocal();
 const body=buildRceDocumentHtml(p,{
  incAbs:$('rcePrtAbs')?$('rcePrtAbs').checked:true,
  incCond:$('rcePrtCond')?$('rcePrtCond').checked:true,
  incDoq:$('rcePrtDoq')?$('rcePrtDoq').checked:true,
  incRules:$('rcePrtRules')?$('rcePrtRules').checked:false,
  notes,
  notesMode:rcePrtNotesMode,
  hideMetaBox:true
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
 const split=!!p.rce.splitEiCivil;
 const groupPart=p.rce.groupByPart!==false;
 const lines=[
  ['PROJECT METADATA'],
  ['Name of Work',m.work||''],
  ['Department / Division',`${m.dept||'Haryana PWD (B&R)'}${m.division?' - '+m.division:''}`],
  ['Location',`${m.loc||''}${m.district?', '+m.district:''}`,'Area Type',m.area||'rural','Date',fmtDMY(m.date||'')],
  ...(r.onlyEi?[['RCE Scope','Electrical (E.I.) Only']]:[['Common Floor Height (m)',p.rce.ext?.height||3.6,'Common Foundation Depth (m)',p.rce.ext?.depth||1.2]]),
  [],
  ['RCE ABSTRACT'],
  split?['S.No.','Description','Unit','Qty','Rate (Rs.)','Amount (Rs.)','With Civil Work (Rs.)','Separate E.I. Work (Rs.)']:['S.No.','Description','Unit','Qty','Rate (Rs.)','Amount (Rs.)']
 ];
 const pushCsvRow=x=>lines.push(split?[x.sr,x.d,x.u,x.q===''?'':f2(x.q),x.r===''?'':f2(x.r),f2(x.a),f2(x.aCivil),f2(x.aBal)]:[x.sr,x.d,x.u,x.q===''?'':f2(x.q),x.r===''?'':f2(x.r),f2(x.a)]);
 if(groupPart&&(r.bldgCnt>0||r.siteCnt>0)){
  const bRows=r.R.filter(x=>x.part==='bldg'), sRows=r.R.filter(x=>x.part==='site');
  if(bRows.length){
   lines.push([r.onlyEi?'PART I - BUILDING ELECTRICAL (E.I.) WORKS':'PART I - BUILDING WORKS']);
   bRows.forEach(pushCsvRow);
   lines.push(split?['','Sub-total (Part I)','','','',f2(r.bldgCost),f2(r.bldgCiv),f2(r.bldgBal)]:['','Sub-total (Part I)','','','',f2(r.bldgCost)]);
  }
  if(sRows.length){
   const pn=bRows.length?'PART II':'PART I';
   lines.push([`${pn} - CAMPUS, SITE & EXTERNAL WORKS`]);
   sRows.forEach(pushCsvRow);
   lines.push(split?['',`Sub-total (${pn})`,'','','',f2(r.siteCost),f2(r.siteCiv),f2(r.siteBal)]:['',`Sub-total (${pn})`,'','','',f2(r.siteCost)]);
  }
 } else {
  r.R.forEach(pushCsvRow);
 }
 r.T.forEach(t=>lines.push(split?['',t[0],'','','',typeof t[1]==='number'?f2(t[1]):t[1],typeof t[3]==='number'?f2(t[3]):(t[3]||''),typeof t[4]==='number'?f2(t[4]):(t[4]||'')]:['',t[0],'','','',typeof t[1]==='number'?f2(t[1]):t[1]]));
 const doqRows=[];
 (p.rce.items||[]).forEach((it,idx)=>{
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0], nm=it.d||c.n, uCode=getMeasItemUnit(it,'rce');
  (it.meas||[]).forEach(rw=>doqRows.push([`#${idx+1} ${nm}`,rw.desc||'',it.unitSys||'metric',rw.no??'',rw.l??'',rw.b??'',rw.h??'',rw.direct??'',f3(rowMeasQty(rw,it.unitSys||'metric',null,uCode))]));
  const pkg=PAR_EI_PKGS[it.pk];
  if(pkg&&it.el){
   [...pkg.lines,...PAR_EI_CM].forEach(l=>{
    const ev=it.el[l.c];
    if(ev&&ev.on&&(ev.meas||[]).length) ev.meas.forEach(rw=>doqRows.push([`#${idx+1} E.I.: ${l.l}`,rw.desc||'',ev.unitSys||'metric',rw.no??'',rw.l??'',rw.b??'',rw.h??'',rw.direct??'',f3(rowMeasQty(rw,ev.unitSys||'metric',null,'sqm'))]));
   });
  }
 });
 if(doqRows.length){
  lines.push([],['DETAIL OF MEASUREMENTS (DOQ)'],['Item','Description','Unit System','No.','L','B','H','Direct Qty','Net Metric Qty'],...doqRows);
 }
 const csv=lines.map(row=>row.map(csvCell).join(',')).join('\r\n');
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
  const discBox=`<div class="cm-panel-warn" style="margin-top:12px;padding:9px 12px;border-radius:8px;font-size:12px;"><b>Official Disclaimer:</b> ${esc(PAR_DISCLAIMER)}</div>`;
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
  const gstTip=(ch.id==='gst'||/gst\s*diff/i.test(ch.name||''))?' <button type="button" class="info-tip-btn" data-tip="PAR 2021 rates already include 12% GST. To convert to 18% GST: (1.18 ÷ 1.12) − 1 = 5.357% ≈ 5.35%." aria-label="About GST Differential"><span class="material-icons">info_outline</span></button>':'';
  return `<div class="tax-card ${ch.on?'':'off'}" data-ccard="${scope}_${idx}"><div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
   <div style="display:flex; align-items:center; gap:8px;"><input type="checkbox" data-cscope="${scope}" data-cidx="${idx}" data-cf="on" ${ch.on?'checked':''}><span class="tax-letter" data-cltr="${scope}_${idx}">${info.letter||'Off'}</span><strong style="display:inline-flex;align-items:center;gap:2px;">${esc(ch.name)}${gstTip}</strong><span class="mu" data-cexpr="${scope}_${idx}">(${ch.op==='-'?'Less':'Add'} • ${esc(info.expr||'Disabled')})</span></div>
   <div style="display:flex; align-items:center; gap:5px;"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;" onclick="moveCharge('${scope}',${idx},-1)" title="Move Up" ${idx===0?'disabled':''}>↑</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;" onclick="moveCharge('${scope}',${idx},1)" title="Move Down" ${idx===list.length-1?'disabled':''}>↓</button><button class="tax-pill" onclick="toggleChargeMode('${scope}',${idx})">${isLs?'₹ L.S.':'%'}</button><input type="number" step="0.01" data-cscope="${scope}" data-cidx="${idx}" data-cf="pct" value="${esc(ch.pct)}" placeholder="${isLs?'₹':'Auto/%'}" style="width:82px;"><strong data-camt="${scope}_${idx}" style="color:var(--primary); min-width:86px; text-align:right;">₹${f2(info.amt)}</strong><button class="btn btn-soft btn-sm" onclick="openTaxModal('${scope}',${idx})">Edit</button><button class="btn btn-danger btn-sm" onclick="delCharge('${scope}',${idx})">×</button></div>
  </div></div>`;
 }).join('')||'<div class="mu" style="padding:4px 0;">No charges added in this section.</div>';
}
function updateChargeCardDisplays(scope,list,taxInfo){
 (list||[]).forEach((ch,idx)=>{
  const card=document.querySelector(`[data-ccard="${scope}_${idx}"]`); if(!card)return;
  const info=(taxInfo&&taxInfo[idx])||{letter:'',amt:0,expr:''};
  card.classList.toggle('off',!ch.on);
  const ltr=card.querySelector(`[data-cltr="${scope}_${idx}"]`); if(ltr) ltr.textContent=info.letter||'Off';
  const ex=card.querySelector(`[data-cexpr="${scope}_${idx}"]`); if(ex) ex.textContent=`(${ch.op==='-'?'Less':'Add'} • ${info.expr||'Disabled'})`;
  const am=card.querySelector(`[data-camt="${scope}_${idx}"]`); if(am) am.textContent=`₹${f2(info.amt)}`;
 });
}
function updateDeChargesComputedOnly(){
 const p=curProj(); if(!p)return;
 const e=calcEst(p);
 setKpiAmt('estKpiHsr',e.hsr); setKpiAmt('estKpiNs',e.ns); setKpiAmt('estKpiGrand',e.grand);
 if($('deHsrBasePill')) $('deHsrBasePill').textContent='A1: ₹'+f2(e.hsr);
 if($('deNsBasePill')) $('deNsBasePill').textContent='A2: ₹'+f2(e.ns);
 updateChargeCardDisplays('de_hsr',p.estimate.hsrCharges,e.hsrTaxInfo);
 updateChargeCardDisplays('de_ns',p.estimate.nsCharges,e.nsTaxInfo);
 if($('estAbstractOut')) $('estAbstractOut').innerHTML=`<table class="std"><tbody>${e.T.map(t=>`<tr class="${t[2]||''}"><td>${esc(t[0])}</td><td class="r mono">₹ ${f2(t[1])}</td></tr>`).join('')}</tbody></table>`;
 if(typeof updateEstBrkPopInPlace==='function') updateEstBrkPopInPlace(p,e);
 renderEstUnitDivisor(p,e);
 saveProjectsLocal(); renderProjects();
}
window.moveCharge=(sc,i,d)=>{const l=getScopeList(curProj(),sc), ni=i+d;if(!l||ni<0||ni>=l.length)return;[l[i],l[ni]]=[l[ni],l[i]];renderAll();};
window.toggleChargeMode=(sc,i)=>{
 const p=curProj(), l=getScopeList(p,sc), ch=l?.[i]; if(!ch)return;
 if(ch.mode!=='ls'){
  const ti=sc==='rce'?calcRce(p).taxInfo:(sc==='de_ns'?calcEst(p).nsTaxInfo:calcEst(p).hsrTaxInfo);
  const curAmt=Math.abs(+(ti?.[i]?.amt||0));
  ch.mode='ls'; ch.pct=curAmt>0?r2(curAmt):''; ch.autoSlab=false;
 } else {
  ch.mode='pct'; ch.pct='';
 }
 renderAll();
};
window.delCharge=(sc,i)=>{
 const p=curProj(), l=getScopeList(p,sc); if(!l||!l[i])return;
 const removed=l[i]; l.splice(i,1); renderAll();
 if(typeof showUndoToast==='function') showUndoToast(`Deleted "${removed.name||'Charge'}"`,()=>{l.splice(i,0,removed);renderAll();});
};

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
function normalizeHewpRateType(raw,isNs=false,code=''){
 if(isNs) return 'NS Rate';
 const s=String(raw||'').trim();
 if(s){
  const sl=s.toLowerCase();
  for(const keys of HSR_RATE_KEYS){
   if(keys.some(k=>String(k).toLowerCase()===sl)) return keys[0];
  }
 }
 const c=String(code||'').trim();
 if(c.startsWith('3.1')) return '1km';
 if(c.startsWith('3.2')) return 'Cost of carriage including loading, unloading & stacking for first 50 metres';
 return 'Through Rate';
}
window.normalizeHewpRateType=normalizeHewpRateType;
function getItemRateType(it){
 if(!it) return 'Through Rate';
 if(it.isNs) return 'NS Rate';
 return it.rateType?normalizeHewpRateType(it.rateType,false,it.code):pickDefaultRateType(it);
}
function getItemBaseRate(it){
 if(it.baseRate!==undefined&&it.baseRate!==''&&it.baseRate!=null)return +it.baseRate||0;
 const rt=getItemRateType(it);
 return +((it.rates&&it.rates[rt])??it.rate??0);
}
function calcFinalRate(it){const f=(it.factor===''||it.factor==null)?1:+it.factor;return Math.round(getItemBaseRate(it)*(Number.isFinite(f)?f:1)*(1+(+(it.premPct??0))/100));}

const isDeductDesc=d=>/\b(deduct|deduction)\b/i.test(d||'');
// Canonical parser covering all 163 unique units in Haryana HSR_DB (16,848 items)
function parseHsrUnit(u){
 const raw=String(u||'').trim();
 const s=raw.toLowerCase().replace(/\s+/g,' ');
 if(!s) return {raw,kind:'scalar',dims:0,div:1,isAlreadyImperial:false,isCompound:false,impDirectLabel:'Direct Qty'};
 // 1. Already-Imperial units (never double-convert)
 if(/(?:^|\b)(?:sq\.?\s*ft|sft|cu\.?\s*ft|cft|r\.?\s*ft|rft|ft)(?:\b|$)/i.test(s)){
  return {raw,kind:'already_imp',dims:0,div:1,isAlreadyImperial:true,isCompound:false,impDirectLabel:`Direct (${raw})`};
 }
 // 2. Compound / hybrid / sub-metre / km / scalar units (checked BEFORE cum/sqm/metre)
 // Strip parenthetical thickness notes like "(20 mm)" so "sqm (20 mm)" still parses as area_m
 const sNoParen=s.replace(/\(\s*\d+(?:\.\d+)?\s*(?:mm|cm)\b[^)]*\)/gi,' ').replace(/\s+/g,' ').trim();
 const isHybrid=/(?:cum\s+per\s+met|kg\s+per\s+met|sqm\s+per\s+met|per\s+sqm\s+per\s+year|per\s+0\.30\s+met|per\s+cm\s+depth|per\s+met(?:re|er)\s+per\s+cm|per\s+letter|cm\s+height|cm\s+per\s+met|tonne\/km|km\/cum|sq\.?\s*cm|100sqcm|cudm|cubic\s+centimet|\bkm\b|\bcm\b|\bmm\b)/i.test(sNoParen);
 const isScalar=/(?:^|\b)(?:deleted|na|each|nos?\.?|pairs?|sets?|jobs?|cuts?|joints?|trays?|pots?|holes?|chutes?|flowers?|outlets?|branch(?:es)?|connections?|foundations?|columns?|tests?|trips?|one\s+unit|kgs?\.?|quintals?|tonnes?|m\.t\.?|m\.ton|m\/s|m\/c|litres?|klitres?|kilolitres?|days?|hours?|months?|tr|hp|kwp|mld|bags?)(?:\b|$)/i.test(sNoParen)||/^\d+$/.test(sNoParen);
 if(isHybrid||isScalar){
  return {raw,kind:isHybrid?'compound':'scalar',dims:0,div:1,isAlreadyImperial:false,isCompound:isHybrid,impDirectLabel:`Direct (${raw})`};
 }
 // 3. Hectare (area -> 10,000 sqm)
 if(/^(?:per\s+)?(?:hectare|ha)\.?$/i.test(sNoParen)){
  return {raw,kind:'area_ha',dims:2,div:10000,isAlreadyImperial:false,isCompound:false,impDirectLabel:'Direct (sft → ha)'};
 }
 // 4. Metric Volume (cum, Cum, Per Cum, C um, 10 cum)
 const vm=sNoParen.match(/^(?:per\s+)?(?:(\d+(?:\.\d+)?)\s*)?(?:c\s*um|cu\.?\s*m\.?|cbm|m3)\b/i);
 if(vm){
  const div=(vm[1]&&parseFloat(vm[1])>1)?parseFloat(vm[1]):1;
  return {raw,kind:'vol_m',dims:3,div,isAlreadyImperial:false,isCompound:false,impDirectLabel:div>1?`Direct (cft → ${div} cum)`:'Direct (cft)'};
 }
 // 5. Metric Area (sqm, Sq.m, Sqm., SqM, Sq.Mtr, Sq. Meter, 10 sqm, 100 sq m., sqm (20 mm))
 const am=sNoParen.match(/^(?:per\s+)?(?:(\d+(?:\.\d+)?)\s*)?(?:sq\.?\s*(?:m(?:et(?:re|er)s?|tr)?\.?)|m2)\b/i);
 if(am){
  const div=(am[1]&&parseFloat(am[1])>1)?parseFloat(am[1]):1;
  return {raw,kind:'area_m',dims:2,div,isAlreadyImperial:false,isCompound:false,impDirectLabel:div>1?`Direct (sft → ${div} sqm)`:'Direct (sft)'};
 }
 // 6. Metric Length (metre, Meter, Mtr., Rmt., 10 metres, 100 Metres, Metre/Mtr./mtr, mete, m)
 const lm=sNoParen.match(/^(?:per\s+)?(?:(\d+(?:\.\d+)?)\s*)?(?:running\s+|linear\s+)?(?:metres?|meters?|mtr\.?|rmt\.?|lm|mete|m(?:\b|\/|$))/i);
 if(lm){
  const div=(lm[1]&&parseFloat(lm[1])>1)?parseFloat(lm[1]):1;
  return {raw,kind:'len_m',dims:1,div,isAlreadyImperial:false,isCompound:false,impDirectLabel:div>1?`Direct (ft → ${div} m)`:'Direct (ft)'};
 }
 return {raw,kind:'scalar',dims:0,div:1,isAlreadyImperial:false,isCompound:false,impDirectLabel:`Direct (${raw})`};
}
window.parseHsrUnit=parseHsrUnit;
function getItemUnitDims(u){ return parseHsrUnit(u).dims; }
function getItemUnitDivisor(u){ return parseHsrUnit(u).div; }
function getMeasItemUnit(it, kind){
 if(!it) return '';
 if(kind==='rce_ei') return 'sqm';
 if(kind==='rce'){
  const c=PAR_CIVIL.find(x=>x.id===it.cat)||PAR_CIVIL[0];
  if(c.k==='b'||c.k==='a'||c.k==='ei') return 'sqm';
  if(c.k==='l') return it.cat==='cl'&&it.u==='rft'?'rft':'rmt';
  return it.u||'';
 }
 return it.unit||it.u||'';
}
function evalMeasNum(v){
 if(v===''||v==null) return '';
 if(typeof v==='number') return isFinite(v)?Math.round(v*1e6)/1e6:'';
 const s=String(v).trim().replace(/^=/,'');
 if(!s) return '';
 if(!/^[0-9+\-*/().\s]+$/.test(s)) return '';
 try{
  const res=Function('"use strict";return ('+s+')')();
  return (typeof res==='number'&&isFinite(res))?Math.round(res*1e6)/1e6:'';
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
 if((m.deduct||isDeductDesc(m.note||m.desc))&&q>0) q=-q;
 return q;
}
function rowMeasQty(m, unitSys, qMap, itemUnit=''){
 const uInfo=parseHsrUnit(itemUnit);
 const isImpConv=(unitSys==='imperial'&&!uInfo.isAlreadyImperial);
 if(m.linkId){
  const srcQ=(qMap&&qMap[m.linkId]!=null)?qMap[m.linkId]:(evalMeasNum(m.l)||0);
  const pct=(m.linkPct!==undefined&&m.linkPct!=='')?+m.linkPct:100;
  const bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
  let q=srcQ*(pct/100)*(bv!==''?bv:1)*(hv!==''?hv:1)*(dv!==''?dv:1);
  if(isImpConv){
   const dims=[bv!=='',hv!==''].filter(Boolean).length;
   if(dims>0) q = q * Math.pow(FT, dims);
  }
  if((m.deduct||isDeductDesc(m.note||m.desc)) && q>0) q=-q;
  return q;
 }
 const nv=evalMeasNum(m.no), lv=evalMeasNum(m.l), bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
 const hasDirect=dv!=='', hasAnyDim=(lv!=='')||(bv!=='')||(hv!=='');
 if(!hasDirect && !hasAnyDim) return 0;
 let q = (nv!==''?nv:0) * (lv!==''?lv:1) * (bv!==''?bv:1) * (hv!==''?hv:1) * (hasDirect?dv:1);
 if(isImpConv){
  if(hasAnyDim && (uInfo.dims>0 || !uInfo.raw)){
   const dims=[lv!=='',bv!=='',hv!==''].filter(Boolean).length;
   if(dims>0) q = q * Math.pow(FT, dims);
  } else if(hasDirect && uInfo.dims>0){
   q = q * Math.pow(FT, uInfo.dims);
   if(uInfo.div>1) q = q / uInfo.div;
  }
 }
 if(hasAnyDim && uInfo.div>1) q = q / uInfo.div;
 if((m.deduct||isDeductDesc(m.note||m.desc)) && q>0) q=-q;
 return q;
}
function itemQty(it, estItemsMap, unitHint=''){
 if(it.linkId && estItemsMap && estItemsMap[it.linkId]!=null) return r3(estItemsMap[it.linkId]);
 const u=unitHint||it.unit||((it.cat&&typeof PAR_CIVIL!=='undefined')?getMeasItemUnit(it,'rce'):'');
 return r3((it.meas||[]).reduce((s,m)=>s+r3(rowMeasQty(m,it.unitSys||'metric',estItemsMap,u)),0));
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
 const qMap={}, allEstItems=[];
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{ allEstItems.push(it); if(!it.linkId && !(it.meas||[]).some(m=>m.linkId)) qMap[it.id]=itemQty(it,null); })));
 const linkedEstItems=allEstItems.filter(it=>qMap[it.id]==null);
 const maxPasses=Math.min(linkedEstItems.length+1,12);
 for(let pass=0;pass<maxPasses;pass++){
  let maxDelta=0;
  linkedEstItems.forEach(it=>{
   const next=itemQty(it,qMap), prev=qMap[it.id];
   const delta=(prev===undefined)?Infinity:Math.abs(next-prev);
   if(delta>maxDelta) maxDelta=delta;
   qMap[it.id]=next;
  });
  if(maxDelta<=1e-9) break;
 }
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
let estDescLines='2', estZeroOnly=false, pendingNewItemFocus=null;
function syncEstToolbarState(){
 const tr=$('estTree');
 if(tr){
  tr.classList.toggle('est-clip-2',estDescLines==='2');
  tr.classList.toggle('est-clip',estDescLines==='1');
 }
 const btn=$('btnToggleDescLines');
 if(btn){
  const cfg={
   '2':{cls:'btn-soft',ic:'subject',lbl:'2-Line',tip:'2-line descriptions (click for full text)'},
   'all':{cls:'btn-primary',ic:'wrap_text',lbl:'Full',tip:'Full descriptions (click for 1-line compact)'},
   '1':{cls:'btn-ghost',ic:'short_text',lbl:'1-Line',tip:'1-line compact descriptions (click for 2-line)'}
  }[estDescLines]||{cls:'btn-soft',ic:'subject',lbl:'2-Line',tip:'Toggle description lines'};
  btn.classList.remove('btn-primary','btn-soft','btn-ghost');
  btn.classList.add(cfg.cls);
  btn.innerHTML=`<span class="material-icons" style="font-size:15px;">${cfg.ic}</span><span style="font-size:11px;font-weight:700;">${cfg.lbl}</span>`;
  btn.title=cfg.tip;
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
  w.innerHTML='<span class="attn-icon-btn ok" title="Estimate Ready — all items measured, rated &amp; EI fixtures linked" aria-label="Estimate Ready"><span class="material-icons">check_circle</span></span>';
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
 w.innerHTML=`<button type="button" class="attn-icon-btn warn is-blink" title="${iss.estTotalCount} item${iss.estTotalCount>1?'s':''} need attention — click for details" aria-label="${iss.estTotalCount} issues need attention" onclick="const m=this.nextElementSibling;const wOpen=!m.classList.contains('open');document.querySelectorAll('.studio-menu.open,.attn-menu.open').forEach(x=>x.classList.remove('open'));if(wOpen){m.classList.add('open');if(typeof positionDropInViewport==='function')positionDropInViewport(m,this);else if(window.positionFloatingMenu)window.positionFloatingMenu(m,this);}"><span class="material-icons">warning_amber</span><span class="attn-cnt-pip">${iss.estTotalCount}</span></button><div class="attn-menu">${rows.join('')}</div>`;
}
window.deleteEstMainComp=mi=>{
 const p=curProj(), mc=p?.estimate?.components?.[mi]; if(!mc)return;
 p.estimate.components.splice(mi,1); renderAll();
 showUndoToast(`Main Component "${(mc.name||'Component').slice(0,28)}" deleted`,()=>{
  const cp=curProj(); if(!cp)return;
  cp.estimate.components.splice(Math.min(mi,cp.estimate.components.length),0,mc); renderAll();
 });
};
window.deleteEstSubComp=(mi,si)=>{
 const p=curProj(), mc=p?.estimate?.components?.[mi], sc=mc?.subs?.[si]; if(!sc)return;
 mc.subs.splice(si,1); renderAll();
 showUndoToast(`Sub-Component "${(sc.name||'Sub-Component').slice(0,28)}" deleted`,()=>{
  const cp=curProj(), tmc=cp?.estimate?.components?.[mi]; if(!tmc)return;
  tmc.subs.splice(Math.min(si,tmc.subs.length),0,sc); renderAll();
 });
};
function snapshotLinkedRefsBeforeDelete(p, deletedId){
 if(!p||!deletedId) return 0;
 const qMap=calcEst(p).qMap;
 const snapVal=qMap[deletedId];
 let count=0;
 if(snapVal!=null){
  const touchArr=arr=>(arr||[]).forEach(x=>{
   if(x.linkId===deletedId){x.linkId='';if(!(x.meas||[]).length)x.meas=[{desc:'Unlinked snapshot',no:1,l:'',b:'',h:'',direct:snapVal}];count++;}
   (x.meas||[]).forEach(m=>{if(m.linkId===deletedId){m.l=snapVal;m.note=((m.note?m.note+' ':'')+'[ref deleted — snapshot]').trim();m.linkId='';count++;}});
  });
  p.estimate?.components?.forEach(mc=>mc.subs?.forEach(sc=>touchArr(sc.items)));
  touchArr(p.dnit?.items);
  (p.variations||[]).forEach(v=>touchArr(v.items));
  (p.bills||[p.bill]).forEach(bl=>touchArr(bl?.items));
 }
 if(typeof window.cleanupDanglingToolRefs==='function') count+=window.cleanupDanglingToolRefs(p,[deletedId]);
 return count;
}
window.deleteEstItem=(mi,si,ii)=>{
 const p=curProj(), sc=p?.estimate?.components?.[mi]?.subs?.[si], it=sc?.items?.[ii]; if(!it)return;
 const snapped=snapshotLinkedRefsBeforeDelete(p,it.id);
 sc.items.splice(ii,1); renderAll();
 if(snapped) toast(`Detached & froze ${snapped} linked row(s) referencing "${it.code||'NS'}"`);
 showUndoToast(`Item "${(it.code||'NS').slice(0,18)}" deleted`,()=>{
  const cp=curProj(), tsc=cp?.estimate?.components?.[mi]?.subs?.[si]; if(!tsc)return;
  tsc.items.splice(Math.min(ii,tsc.items.length),0,it); renderAll();
 });
};
// Hybrid Adaptive Split-Pane State & Unified Breakdown Popover / Setup Helpers
let estNavSel={mode:'all',mi:-1,si:-1};
let billNavSel={mode:'all',mc:'',sc:''};
let estRailCollapsed=(()=>{try{return localStorage.getItem('cm_est_rail_col')==='1';}catch(_){return false;}})();
let billRailCollapsed=(()=>{try{return localStorage.getItem('cm_bill_rail_col')==='1';}catch(_){return false;}})();
const estMcExpanded=new Map(), billMcExpanded=new Map();
let _lastNavProjId='', _compSheetKind='est';

function syncNavProjReset(p){
 const pid=p?.id||'';
 if(pid!==_lastNavProjId){
  _lastNavProjId=pid;
  estNavSel={mode:'all',mi:-1,si:-1};
  billNavSel={mode:'all',mc:'',sc:''};
 }
}
function syncBrkBackdrop(){
 const anyOpen=$('estKpiGrandCell')?.classList.contains('open')||$('billKpiNetCell')?.classList.contains('open');
 $('cmBrkBackdrop')?.classList.toggle('open',!!anyOpen);
}
function pulseBrkCue(cueId){
 const el=$(cueId); if(!el) return;
 el.classList.remove('is-absorbed');
 void el.offsetWidth;
 el.classList.add('is-absorbed');
 clearTimeout(el._absT);
 el._absT=setTimeout(()=>el.classList.remove('is-absorbed'),560);
}
function animClosePop(cellId, popId, cueId, instant=false){
 const cell=$(cellId), pop=$(popId);
 if(!cell) return;
 const wasOpen=cell.classList.contains('open');
 cell.classList.remove('open');
 if(cellId==='estKpiGrandCell'||cellId==='billKpiNetCell') cell.setAttribute('aria-expanded','false');
 if(!wasOpen||!pop||instant) return;
 pop.classList.remove('is-closing');
 void pop.offsetWidth;
 pop.classList.add('is-closing');
 clearTimeout(pop._clsT);
 pop._clsT=setTimeout(()=>{
  pop.classList.remove('is-closing');
  pulseBrkCue(cueId);
 },195);
}
function closeAllBrkPops(opts){
 const instant=!!(opts&&opts.instant);
 animClosePop('estKpiGrandCell','estBrkPop','estBrkCue',instant);
 animClosePop('billKpiNetCell','billDedPop','billDedCue',instant);
 $('billKpiDedCell')?.classList.remove('open');
 syncBrkBackdrop();
}
function fmtShortRs(n){
 const v=Math.abs(+n||0);
 if(v>=1e7) return `₹${(v/1e7).toFixed(2)}Cr`;
 if(v>=1e5) return `₹${(v/1e5).toFixed(2)}L`;
 if(v>=1e3) return `₹${(v/1e3).toFixed(1)}k`;
 return `₹${Math.round(v)}`;
}
function buildEstCompTreeHtml(p,e){
 const comps=p?.estimate?.components||[];
 const totalItems=comps.reduce((s,mc)=>s+mc.subs.reduce((ss,sc)=>ss+sc.items.length,0),0);
 const allActive=estNavSel.mode==='all';
 let html=`<button type="button" class="cm-ct-all ${allActive?'active':''}" data-enav="all">
  <span class="cm-ct-name">All Components</span>
  <span class="cm-ct-meta"><span class="cm-ct-cnt">${totalItems}</span><span class="cm-ct-amt">${fmtShortRs(e.sub)}</span></span>
 </button>`;
 if(!comps.length) return html+'<div class="cm-ct-empty">No components yet.<br>Click <b>+</b> above to add your first Main Component.</div>';
 comps.forEach((mc,mi)=>{
  const exp=estMcExpanded.has(mc.id)?estMcExpanded.get(mc.id):true;
  const mcSum=r2(mc.subs.reduce((ms,sc)=>ms+sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0),0));
  const mcAct=estNavSel.mode==='mc'&&estNavSel.mi===mi;
  html+=`<div class="cm-ct-mc-wrap">
   <div class="cm-ct-mc ${mcAct?'active':''}" data-enav="mc" data-emi="${mi}">
    <button type="button" class="cm-ct-caret ${exp?'':'is-shut'}" data-etog="${esc(mc.id)}" title="${exp?'Collapse':'Expand'} sub-components" aria-label="Toggle sub-components"><span class="material-icons">expand_more</span></button>
    <span class="cm-ct-name" title="${esc(mc.name)}">${esc(mc.name)}</span>
    <span class="cm-ct-meta"><span class="cm-ct-amt">${fmtShortRs(mcSum)}</span><button type="button" class="cm-ct-add-sub" data-eaddsub="${mi}" title="Add Sub-Component"><span class="material-icons">add</span></button></span>
   </div>`;
  if(exp){
   html+=`<div class="cm-ct-subs">`+mc.subs.map((sc,si)=>{
    const scSum=r2(sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
    const scAct=estNavSel.mode==='sc'&&estNavSel.mi===mi&&estNavSel.si===si;
    return `<button type="button" class="cm-ct-sc ${scAct?'active':''}" data-enav="sc" data-emi="${mi}" data-esi="${si}" title="${esc(sc.name)}">
     <span class="cm-ct-name">${esc(sc.name)}</span>
     <span class="cm-ct-meta"><span class="cm-ct-cnt">${sc.items.length}</span><span class="cm-ct-amt">${fmtShortRs(scSum)}</span></span>
    </button>`;
   }).join('')+`</div>`;
  }
  html+=`</div>`;
 });
 return html;
}
function renderEstCompRail(p,e){
 const comps=p?.estimate?.components||[];
 if(estNavSel.mode==='mc'&&!comps[estNavSel.mi]) estNavSel={mode:'all',mi:-1,si:-1};
 if(estNavSel.mode==='sc'&&!comps[estNavSel.mi]?.subs?.[estNavSel.si]) estNavSel={mode:'all',mi:-1,si:-1};
 const shell=$('estSplitShell'), body=$('estCompRailBody'), cnt=$('estRailCnt');
 if(cnt) cnt.textContent=comps.length;
 if(shell){
  shell.classList.toggle('is-collapsed',estRailCollapsed);
  shell.classList.toggle('is-rail-empty',!comps.length);
 }
 if(body) body.innerHTML=buildEstCompTreeHtml(p,e);
 if($('compSheetModal')?.classList.contains('open')&&_compSheetKind==='est'){
  $('compSheetBody').innerHTML=buildEstCompTreeHtml(p,e);
 }
}
function renderEstSplitCtxBar(p,e,isSearchFiltered){
 const bar=$('estSplitCtxBar'); if(!bar) return;
 const comps=p?.estimate?.components||[];
 if(!comps.length){bar.style.display='none';return;}
 let lbl='All Components', amt=e.sub, itemCnt=comps.reduce((s,mc)=>s+mc.subs.reduce((ss,sc)=>ss+sc.items.length,0),0);
 if(estNavSel.mode==='mc'&&comps[estNavSel.mi]){
  const mc=comps[estNavSel.mi];
  lbl=mc.name;
  amt=r2(mc.subs.reduce((ms,sc)=>ms+sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0),0));
  itemCnt=mc.subs.reduce((s,sc)=>s+sc.items.length,0);
 } else if(estNavSel.mode==='sc'&&comps[estNavSel.mi]?.subs?.[estNavSel.si]){
  const mc=comps[estNavSel.mi], sc=mc.subs[estNavSel.si];
  lbl=`${mc.name} › ${sc.name}`;
  amt=r2(sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
  itemCnt=sc.items.length;
 }
 bar.style.display=(estNavSel.mode!=='all')?'flex':'none';
 bar.innerHTML=`
  <button type="button" class="cm-ctx-switcher cm-ctx-desk-btn" id="btnEstRailExpand" title="Active component filter">
   <span class="material-icons">account_tree</span>
   <span class="cm-ctx-lbl">${esc(lbl)}</span>
  </button>
  <button type="button" class="cm-ctx-switcher cm-ctx-mob-btn" id="btnEstMobSwitch" title="Switch Component">
   <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1;"><span class="material-icons">account_tree</span><span class="cm-ctx-lbl">${esc(lbl)}</span></span>
   <span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;"><span class="mono mu" style="font-size:11px;">${fmtShortRs(amt)}</span><span class="material-icons">expand_more</span></span>
  </button>
  <div class="cm-ctx-right">
   <span class="pill pill-gray" style="font-size:10.5px;">${itemCnt} item${itemCnt===1?'':'s'}</span>
   <span class="mono" style="font-weight:700;color:var(--primary);">₹${f2(amt)}</span>
   ${isSearchFiltered&&estNavSel.mode!=='all'?'<span class="cm-ctx-note">Matches across all components</span>':''}
   ${estNavSel.mode!=='all'?'<button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" id="btnEstShowAllComps">Show All</button>':''}
  </div>`;
 $('btnEstRailExpand')?.addEventListener('click',()=>openCompSheet('est'));
 $('btnEstMobSwitch')?.addEventListener('click',()=>openCompSheet('est'));
 $('btnEstShowAllComps')?.addEventListener('click',()=>{estNavSel={mode:'all',mi:-1,si:-1};if($('estCompFilter'))$('estCompFilter').value='';renderEstimate();});
}
function renderEstBrkPop(p,e){
 const pop=$('estBrkPop'); if(!pop||!p||!e) return;
 const rowHtml=(list,infoArr)=>(list||[]).map((ch,idx)=>{
  if(!ch.on) return '';
  const ti=(infoArr&&infoArr[idx])||{amt:0};
  const tag=ch.mode==='ls'?' (L.S.)':` @ ${ch.pct||0}%`;
  const amtStr=`${ti.amt<0?'- ':''}₹${f2(Math.abs(ti.amt||0))}`;
  return `<div class="cm-brk-row"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc((ch.name||'Charge')+tag)}">${esc(ch.name||'Charge')}<span class="mu" style="font-size:10.5px;">${tag}</span></span><span class="mono" style="white-space:nowrap;color:${ch.op==='-'?'var(--danger)':'var(--text)'};">${amtStr}</span></div>`;
 }).join('');
 const hRows=rowHtml(p.estimate.hsrCharges,e.hsrTaxInfo);
 const nRows=rowHtml(p.estimate.nsCharges,e.nsTaxInfo);
 const hasNs=e.ns>0||(nRows!=='');
 pop.innerHTML=`
  <div class="cm-brk-hdr"><strong><span class="material-icons" style="font-size:15px;color:var(--primary);">receipt_long</span> Estimate Breakdown</strong><button type="button" class="cm-brk-x" onclick="closeAllBrkPops()" aria-label="Close">×</button></div>
  <div class="cm-brk-sec" style="margin-top:2px;">HSR Items (A1)</div>
  <div class="cm-brk-row"><span>HSR Sub-Total</span><span class="mono" style="font-weight:700;">₹${f2(e.hsr)}</span></div>
  ${hRows||'<div class="cm-brk-note">No active HSR charges.</div>'}
  <div class="cm-brk-row" style="font-weight:700;"><span>HSR Total</span><span class="mono">₹${f2(e.hsrTotal)}</span></div>
  ${hasNs?`<div class="cm-brk-sec">Non-Schedule Items (A2)</div>
  <div class="cm-brk-row"><span>NS Sub-Total</span><span class="mono" style="font-weight:700;">₹${f2(e.ns)}</span></div>
  ${nRows}
  <div class="cm-brk-row" style="font-weight:700;"><span>NS Total</span><span class="mono">₹${f2(e.nsTotal)}</span></div>`:''}
  <div class="cm-brk-tot is-primary"><span>Grand Total</span><span class="mono">₹${f2(e.grand)}</span></div>
  <div class="cm-brk-foot">
   <button type="button" class="btn btn-primary btn-sm" id="btnEbrkFull"><span class="material-icons" style="font-size:14px;">edit</span> Edit Charges</button>
  </div>`;
}
function updateEstBrkPopInPlace(p,e){
 renderEstBrkPop(p,e);
}
function renderEstSetupBanner(p){
 const box=$('estSetupCard'); if(!box||!p) return;
 const shell=$('estSplitShell'), toc=$('estToc');
 const totalItems=(p.estimate?.components||[]).reduce((s,mc)=>s+mc.subs.reduce((ss,sc)=>ss+sc.items.length,0),0);
 if(totalItems>0||p.estimate._setupConfirmed){
  box.style.display='none';
  if(shell){shell.classList.remove('cm-setup-locked');shell.inert=false;}
  return;
 }
 if(shell){shell.classList.add('cm-setup-locked');shell.inert=true;}
 if(toc) toc.style.display='none';
 const hc=p.estimate.hsrCharges||[];
 const findPct=(rx,fb)=>{const ch=hc.find(x=>rx.test(x.name||''));return ch?(ch.on?(+ch.pct||0):0):fb;};
 const cont=findPct(/conting/i,PREFS.deCont??1);
 const dept=findPct(/dept|department/i,PREFS.deDept??1);
 const gst=findPct(/gst/i,PREFS.deGst??18);
 const unitSys=p.estimate.defaultUnitSys||PREFS.deUnit||'metric';
 box.style.display='flex';
 box.innerHTML=`
  <div class="cm-setup-hdr">
   <div>
    <div class="cm-setup-title"><span class="material-icons" style="font-size:17px;">bolt</span> Confirm Estimate Defaults Before Starting</div>
    <div class="cm-setup-sub">Prefilled from your saved preferences so Grand Total stays accurate right from Item #1.</div>
   </div>
   <button type="button" class="btn btn-ghost btn-sm" id="btnEstSetupFull" style="font-size:11.5px;"><span class="material-icons" style="font-size:14px;">tune</span> Full Charges</button>
  </div>
  <div class="cm-setup-fields">
   <label class="fld">Contingency %<input type="number" step="0.01" id="esbCont" class="mono" value="${cont}"></label>
   <label class="fld">Dept. Charges %<input type="number" step="0.01" id="esbDept" class="mono" value="${dept}"></label>
   <label class="fld">GST % (HSR &amp; NS)<input type="number" step="0.01" id="esbGst" class="mono" value="${gst}"></label>
   <label class="fld">Default Unit<select id="esbUnit" data-native="1"><option value="metric" ${unitSys==='metric'?'selected':''}>Metric (m)</option><option value="imperial" ${unitSys==='imperial'?'selected':''}>Imperial (ft)</option></select></label>
  </div>
  <div class="cm-setup-foot">
   <label class="ck" style="font-size:11.5px;"><input type="checkbox" id="esbSaveDef"> Save as my default for new estimates</label>
   <div class="bar" style="gap:6px;">
    <button type="button" class="btn btn-ghost btn-sm" id="btnEstSetupSkip" title="Skip for now &amp; open workspace">Skip</button>
    <button type="button" class="btn btn-primary btn-sm" id="btnEstSetupConfirm"><span class="material-icons" style="font-size:15px;">check</span> Confirm &amp; Start</button>
   </div>
  </div>`;
 $('btnEstSetupFull')?.addEventListener('click',()=>$('deChargesModal')?.classList.add('open'));
 $('btnEstSetupSkip')?.addEventListener('click',()=>{
  p.estimate._setupConfirmed=true;
  saveProjectsLocal(); renderEstimate();
 });
 $('btnEstSetupConfirm')?.addEventListener('click',async()=>{
  const cVal=parseFloat($('esbCont')?.value); const dVal=parseFloat($('esbDept')?.value); const gVal=parseFloat($('esbGst')?.value);
  const uVal=$('esbUnit')?.value||'metric';
  const applyCh=(list,rx,v)=>{
   const ch=(list||[]).find(x=>rx.test(x.name||''));
   if(ch){ch.on=Number.isFinite(v)&&v>0;ch.pct=Number.isFinite(v)?v:0;}
  };
  applyCh(p.estimate.hsrCharges,/conting/i,cVal);
  applyCh(p.estimate.hsrCharges,/dept|department/i,dVal);
  applyCh(p.estimate.hsrCharges,/gst/i,gVal);
  applyCh(p.estimate.nsCharges,/gst/i,gVal);
  p.estimate.defaultUnitSys=uVal;
  estFlashUnitSys=uVal;
  p.estimate._setupConfirmed=true;
  if($('esbSaveDef')?.checked){
   if(Number.isFinite(cVal)) PREFS.deCont=cVal;
   if(Number.isFinite(dVal)) PREFS.deDept=dVal;
   if(Number.isFinite(gVal)) PREFS.deGst=gVal;
   PREFS.deUnit=uVal;
   PREFS.defHsrCharges=JSON.parse(JSON.stringify(p.estimate.hsrCharges||[]));
   PREFS.defNsCharges=JSON.parse(JSON.stringify(p.estimate.nsCharges||[]));
   try{localStorage.setItem('cm_de_default_charges',JSON.stringify({hsr:PREFS.defHsrCharges,ns:PREFS.defNsCharges}));}catch(_){}
   savePrefsLocal?.();
   if(sbClient&&sbSession?.user) sbClient.rpc('save_rce_preferences',{p_prefs:PREFS}).catch(()=>{});
  }
  saveProjectsLocal(); renderEstimate(); toast('Estimate defaults confirmed — ready to add items!');
 });
}
function openCompSheet(kind){
 const p=curProj(); if(!p) return;
 _compSheetKind=kind;
 const m=$('compSheetModal'), title=$('compSheetTitle'), body=$('compSheetBody');
 if(!m||!body) return;
 if(title) title.innerHTML=`<span class="material-icons">account_tree</span> ${kind==='bill'?'Switch Bill Component':'Switch Estimate Component'}`;
 if(kind==='est'){
  body.innerHTML=buildEstCompTreeHtml(p,calcEst(p));
 } else {
  const b=ensureBills(p), d=p.dnit, v=(p.variations||[])[p.activeVarIdx||0]||null;
  const tab=p.activeBillTab, isDnit=(tab==='dnit'), isVar=(tab==='variation'&&!!v);
  const arr=isDnit?d.items:(isVar?v.items:b.items);
  const fbComp=resolveBillFallbackComp(p);
  const allGroups=groupBillEntries(arr.map((it,i)=>({it,i})),fbComp);
  body.innerHTML=buildBillCompTreeHtml(tab,allGroups,arr.length,calcBillTabAmtSum(tab,arr));
 }
 m.classList.add('open'); m.setAttribute('aria-hidden','false');
}
function closeCompSheet(){
 const m=$('compSheetModal'); if(!m) return;
 m.classList.remove('open'); m.setAttribute('aria-hidden','true');
}
function renderEstimate(){
 const prevActiveNewKey=document.activeElement?.dataset?.newitem;
 const prevActiveNewVal=prevActiveNewKey!==undefined?document.activeElement.value:null;
 const p=curProj();if(!p)return;
 syncNavProjReset(p);
 const e=calcEst(p);
 setKpiAmt('estKpiHsr',e.hsr); setKpiAmt('estKpiNs',e.ns); setKpiAmt('estKpiGrand',e.grand);
 renderEstAttn(p);
 renderEstSetupBanner(p);
 renderEstCompRail(p,e);
 renderEstBrkPop(p,e);

 if($('estToc')) $('estToc').style.display=((p.estimate.components||[]).length&&!$('estSplitShell')?.classList.contains('cm-setup-locked'))?'block':'none';
 let tocSr=1;
 $('estTocBody').innerHTML=p.estimate.components.map((mc,mi)=>{
  const mcSum=r2(mc.subs.reduce((ms,sc)=>ms+sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0),0));
  return `<a href="#mc_${mi}" class="toc-mc" onclick="flashSection('mc_${mi}');return false;"><span class="toc-lbl" title="${esc(mc.name)}">${esc(mc.name)}</span><span class="toc-meta"><span class="toc-amt">${fmtShortRs(mcSum)}</span></span></a>`+mc.subs.map((sc,si)=>{
   const scSum=r2(sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
   return `<a href="#sc_${mi}_${si}" class="toc-sc" onclick="flashSection('sc_${mi}_${si}');return false;"><span class="toc-lbl" title="${esc(sc.name)}">${esc(sc.name)}</span><span class="toc-meta"><span class="toc-cnt">${sc.items.length}</span><span class="toc-amt">${fmtShortRs(scSum)}</span></span></a>`+sc.items.map(it=>`<a href="#sc_${mi}_${si}" class="toc-it" onclick="jumpToItem('${esc(it.id)}');return false;"><span class="toc-sr">#${tocSr++}</span><span class="toc-code">${esc(it.isNs?'NS':it.code)}</span></a>`).join('');
  }).join('');
 }).join('');

 let srNo=1;
 const itemMetaMap={}; let mSr=1;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{itemMetaMap[x.id]={sr:mSr++,code:x.isNs?'NS':x.code};})));
 const qFilter=($('estSearch')?.value||'').trim().toLowerCase(), compFilter=$('estCompFilter')?.value||'';
 if($('estCompFilter')){
  const prevC=estNavSel.mode==='mc'?String(estNavSel.mi):compFilter;
  $('estCompFilter').innerHTML='<option value="">All Components</option>'+p.estimate.components.map((mc,mi)=>`<option value="${mi}">${esc(mc.name)}</option>`).join('');
  $('estCompFilter').value=estNavSel.mode==='mc'?String(estNavSel.mi):(estNavSel.mode==='all'?prevC:'');
 }
 const isSearchActive=!!(qFilter||estZeroOnly);
 renderEstSplitCtxBar(p,e,isSearchActive);
 syncEstToolbarState();
 $('estTree').innerHTML=p.estimate.components.map((mc,mi)=>{
  const skipByMc=!isSearchActive&&((compFilter!==''&&String(mi)!==compFilter)||(estNavSel.mode==='mc'&&mi!==estNavSel.mi)||(estNavSel.mode==='sc'&&mi!==estNavSel.mi));
  if(skipByMc){
   mc.subs.forEach(sc=>sc.items.forEach(()=>{srNo++;}));
   return '';
  }
  const mcSum=r2(mc.subs.reduce((ms,sc2)=>ms+sc2.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0),0));
  return `
  <div class="comp-card" id="mc_${mi}">
   <div class="comp-hdr">
    <div class="comp-name-wrap"><span class="material-icons" style="color:var(--primary);font-size:17px;flex-shrink:0;">layers</span><input class="comp-name-inp" value="${esc(mc.name)}" data-mci="${mi}" placeholder="Main Component name"></div>
    <div class="comp-right-bar">
     <div class="comp-hdr-utils">
      <button class="btn btn-ghost btn-sm comp-btn-move" style="padding:2px 5px;" onclick="moveComp(${mi},-1)" title="Move Up" ${mi===0?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_upward</span></button>
      <button class="btn btn-ghost btn-sm comp-btn-move" style="padding:2px 5px;" onclick="moveComp(${mi},1)" title="Move Down" ${mi===p.estimate.components.length-1?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_downward</span></button>
      <button class="btn btn-soft btn-sm comp-btn-addsub" style="padding:2px 7px;font-size:11px;" onclick="curProj().estimate.components[${mi}].subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});renderEstimate();" title="Add Sub-Component" aria-label="Add Sub-Component">+<span class="comp-btn-add-txt"> Sub</span></button>
     </div>
     <span class="comp-tot-pill mono" title="Component Total">₹${f2(mcSum)}</span>
     <span class="hdr-del-slot"><button class="btn btn-danger btn-sm" style="padding:2px 7px;" onclick="deleteEstMainComp(${mi})" title="Delete Main Component" aria-label="Delete Main Component">×</button></span>
    </div>
   </div>
   ${mc.subs.map((sc,si)=>{
    if(!isSearchActive&&estNavSel.mode==='sc'&&mi===estNavSel.mi&&si!==estNavSel.si){
     sc.items.forEach(()=>{srNo++;});
     return '';
    }
    const scSum=r2(sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
    const scSelHead=estSelectMode?`<th class="c" style="width:36px;"><input type="checkbox" class="est-sub-ck" data-subck="${mi},${si}" title="Select all in sub-component"></th>`:'';
    return `<div class="subcomp-card" id="sc_${mi}_${si}">
    <div class="subcomp-hdr">
     <div class="comp-name-wrap"><span class="material-icons" style="font-size:15px;flex-shrink:0;color:var(--subtext);">subdirectory_arrow_right</span><input class="comp-name-inp is-sub" value="${esc(sc.name)}" data-mci="${mi}" data-sci="${si}" placeholder="Sub-Component name"><span class="pill pill-gray" style="font-size:10px;padding:1px 6px;flex-shrink:0;">${sc.items.length}</span></div>
     <div class="comp-right-bar">
      <div class="comp-hdr-utils">
       <button class="btn btn-ghost btn-sm comp-btn-move" style="padding:2px 5px;" onclick="moveSub(${mi},${si},-1)" title="Move Up" ${si===0?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_upward</span></button>
       <button class="btn btn-ghost btn-sm comp-btn-move" style="padding:2px 5px;" onclick="moveSub(${mi},${si},1)" title="Move Down" ${si===mc.subs.length-1?'disabled':''}><span class="material-icons" style="font-size:14px;">arrow_downward</span></button>
       <button class="btn btn-soft btn-sm subcomp-btn-dup" style="padding:2px 6px;" onclick="dupSub(${mi},${si})" title="Duplicate Sub-Component"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
       <button class="btn btn-soft btn-sm comp-btn-additem" onclick="openHsrPicker(${mi},${si})" title="Add HSR / NS Item" aria-label="Add HSR or NS Item">+</button>
      </div>
      <span class="subcomp-tot-pill mono" title="Sub-Component Total">₹${f2(scSum)}</span>
      <span class="hdr-del-slot"><button class="btn btn-danger btn-sm" style="padding:2px 7px;" onclick="deleteEstSubComp(${mi},${si})" title="Delete Sub-Component" aria-label="Delete Sub-Component">×</button></span>
     </div>
    </div>
     <div class="est-tbl-wrap"><table class="std est-tbl">
     <thead><tr>${scSelHead}<th style="width:52px;">S.No</th><th style="width:92px;">Item No.</th><th style="min-width:190px;">Description</th><th class="r" style="width:118px;">Total Qty.</th><th style="width:46px;">Unit</th><th class="r" style="width:136px;">Final Rate</th><th class="r" style="width:90px;">Amount</th><th style="width:54px;"></th></tr></thead>
     <tbody>${sc.items.map((it,ii)=>{
      const mySr=srNo++;
      const qty=itemQty(it,e.qMap);
      if(qFilter && !((it.code||'')+' '+(it.desc||'')).toLowerCase().includes(qFilter)) return '';
      if(estZeroOnly && Math.abs(qty)>=1e-9) return '';
      const rtType=getItemRateType(it), fRate=calcFinalRate(it), amt2=r2(qty*fRate), amt=Math.round(amt2);
      const availRtNames=HSR_RATE_KEYS.map(x=>x[0]).filter(k=>(it.rates&&+it.rates[k]>0)||k===rtType||(!it.isNs&&!it._breakupLoaded&&(it.rates&&+it.rates['Through Rate']>0)&&['Labour Rate','Material Rate','Machinery Rate'].includes(k)));
      const ms=it.meas||[], canQuickQty=ms.length===0||(ms.length===1&&!ms[0].linkId&&!_isLinkedToolRow(ms[0])&&!ms[0].desc&&(+ms[0].no===1)&&ms[0].l===''&&ms[0].b===''&&ms[0].h===''&&ms[0].direct!=='');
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
      const rawSrc=String(it.source||'').trim();
      const legacyPdfMatch=/^Finalised\s*\(([^)]+)\)/i.exec(rawSrc);
      const isLegacyPdfSrc=/^(?:Finalised\s*\(|HSR\s*\(PDF\))/i.test(rawSrc);
      const pdfOrigin=it.importedFrom||(legacyPdfMatch?legacyPdfMatch[1]:(/^HSR\s*\(PDF\)/i.test(rawSrc)?'Estimate PDF':''));
      const displaySrc=it.isNs?((!rawSrc||isLegacyPdfSrc)?'NS Rate':rawSrc):((!rawSrc||isLegacyPdfSrc)?'HSR 2021':rawSrc);
      const selCell=estSelectMode?`<td class="c"><input type="checkbox" class="est-item-ck" data-ick="${mi},${si},${ii}"></td>`:'';
      const toolBadges=typeof window.renderItemToolBadgesHtml==='function'?window.renderItemToolBadgesHtml(it,p,'estimate',{kind:'est',mi,si,ii}):'';
      return `<tr class="est-single-row ${pdfOrigin?'is-pdf-imp':''}${isZero?' is-est-zero':''}" data-itemid="${esc(it.id)}" data-dragloc="${mi},${si},${ii}">
       ${selCell}
       <td class="sno-cell" ${pdfOrigin?`title="Imported from ${esc(pdfOrigin)}"`:''}><span class="material-icons drag-handle" title="Drag up/down to reorder row">drag_indicator</span><span class="sr-badge">#${mySr}</span>${zeroDot}</td>
       <td><form class="cm-code-form" data-codeform="itemcode" novalidate><input value="${esc(it.code||'NS')}" enterkeyhint="go" autocapitalize="off" autocomplete="off" spellcheck="false" title="Edit Item No. & press Enter to lookup" data-itemcode="${mi},${si},${ii}" style="font-weight:700; color:${it.isNs?'var(--warning)':'var(--primary)'}; background:${it.isNs?'var(--warning-bg)':'var(--primary-soft)'}; border-color:${it.isNs?'#fde68a':'var(--primary-border)'}; text-align:center; padding:2px 4px;"><button type="submit" style="display:none;" tabindex="-1" aria-hidden="true"></button></form><div class="mu" style="font-size:9.5px; text-align:center; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:90px;" title="${esc(pdfOrigin?`${displaySrc} • Imported from ${pdfOrigin}`:displaySrc)}">${esc(displaySrc)}</div></td>
       <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${esc(it.desc)}</span>${toolBadges}</td>
       <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;"><button class="btn-icon ${rulerCls}" style="width:26px;height:26px;" onclick="openMeasModal('est',${mi},${si},${ii})" title="Enter / Edit Measurements"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${ms.length}</span></button><input type="number" step="0.001" class="${qtyCls}" data-quickqty="${mi},${si},${ii}" value="${qty.toFixed(3)}" ${canQuickQty?'':'readonly'} title="${canQuickQty?'Type Qty directly or click Ruler for detailed measurements':'Controlled by Measurement Sheet — click Ruler to edit'}" style="width:76px; text-align:right; font-weight:700;"></div></td>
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
       <td class="r mono" style="color:${isZero?'var(--subtext)':'var(--primary)'};font-weight:${isZero?'500':'700'};" title="${isZero?'Unmeasured item (0.000 qty)':'Exact: ₹'+f2(amt2)}">${isZero?'₹0.00<div><span class="est-zero-badge" title="Unmeasured item (0.000 qty)">0-qty</span></div>':`₹${f2(amt2)}`}</td>
       <td class="r" style="white-space:nowrap;">
        <button class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupItem(${mi},${si},${ii})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
        <button class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="deleteEstItem(${mi},${si},${ii})" title="Delete Item">×</button>
       </td>
      </tr>`;
     }).join('')}
     <tr class="est-single-row est-qa-row"><td colspan="${estSelectMode?9:8}" class="qa-unified-td"><div class="qa-unified-bar"><div class="qa-code-group"><span class="qa-plus-badge" aria-hidden="true">+</span><form class="cm-code-form qa-code-form" data-codeform="newitem" novalidate><input placeholder="Item No. (e.g. 6.1.8) or NS..." enterkeyhint="go" autocapitalize="off" autocomplete="off" spellcheck="false" data-newitem="${mi},${si}" title="Type HSR Item No. (e.g. 6.1.8) or NS and press Enter"><button type="submit" class="cm-code-go" title="Add Item (Enter)" aria-label="Add Item"><span class="material-icons" style="font-size:16px;">keyboard_return</span></button></form></div><span class="qa-bill-target-hint mu">Use top search (<kbd style="font-size:10px;padding:0 4px;border:1px solid var(--border);border-radius:4px;">/</kbd>) for live HSR / NS keyword lookup</span><button type="button" class="btn btn-primary btn-sm qa-browse-btn" onclick="openHsrPicker(${mi},${si})">+ Add HSR / NS</button></div></td></tr>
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
  syncEstReorderShell(p, e);
  syncEstFlashShell();
  if(estFlashMode) renderEstFlashMode();
  requestAnimationFrame(syncEstStickyOffsets);
}
// Branched Tree Reorder Mode (PC Drag-and-Drop + Mobile/PC ↑ ↓ buttons)
let estReorderMode=false;
const estReorderExpanded=new Set();
let estReorderInitForProj='';
function syncEstReorderShell(p, e){
 const btn=$('btnEstReorderToggle'), tree=$('estTree'), wrap=$('estReorderWrap');
 const locked=$('estSplitShell')?.classList.contains('cm-setup-locked');
 if(locked && estReorderMode) estReorderMode=false;
 if(btn){
  btn.classList.toggle('btn-primary',estReorderMode);
  btn.classList.toggle('btn-ghost',!estReorderMode);
  btn.setAttribute('aria-pressed',estReorderMode?'true':'false');
  btn.title=estReorderMode?'Exit Reorder Tree Mode (Esc)':'Toggle Branched Tree Reorder Mode (drag or move Components, Sub-Components & Items)';
 }
 const view=$('view-estimate');
 if(view) view.classList.toggle('is-reordering',!!(estReorderMode&&!estFlashMode));
 if(!wrap||!tree) return;
 if(estReorderMode && !estFlashMode){
  tree.style.display='none';
  wrap.style.display='flex';
  renderEstReorderTree(p, e);
 } else {
  tree.style.display='';
  wrap.style.display='none';
 }
}
function renderEstReorderTree(p, e){
 const wrap=$('estReorderWrap'); if(!wrap||!p) return;
 const comps=p.estimate?.components||[];
 const totalItems=comps.reduce((s,mc)=>s+mc.subs.reduce((ss,sc)=>ss+sc.items.length,0),0);
 if(estReorderInitForProj!==p.id){
  estReorderExpanded.clear();
  if(totalItems<=25){
   comps.forEach((mc,mi)=>mc.subs.forEach((sc,si)=>{ if(sc.items.length) estReorderExpanded.add(`${mi},${si}`); }));
  }
  estReorderInitForProj=p.id;
 }
 const anyExpanded=comps.some((mc,mi)=>mc.subs.some((sc,si)=>sc.items.length&&estReorderExpanded.has(`${mi},${si}`)));
 let sr=1;
 const bodyHtml=comps.map((mc,mi)=>{
  const mcItems=mc.subs.reduce((s,sc)=>s+sc.items.length,0);
  const mcSum=r2(mc.subs.reduce((ms,sc)=>ms+sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0),0));
  const subsHtml=mc.subs.map((sc,si)=>{
   const key=`${mi},${si}`, exp=sc.items.length>0&&estReorderExpanded.has(key);
   const scSum=r2(sc.items.reduce((ss,x)=>ss+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
   const itemsHtml=exp?`<div class="rt-branch rt-items">${sc.items.map((it,ii)=>{
    const mySr=sr++;
    const canUp=!(mi===0&&si===0&&ii===0);
    const isLastSub=(mi===comps.length-1&&si===mc.subs.length-1);
    const canDn=!(isLastSub&&ii===sc.items.length-1);
    return `<div class="rt-node rt-it" draggable="true" data-rt-kind="it" data-mi="${mi}" data-si="${si}" data-ii="${ii}">
     <div class="rt-left">
      <span class="material-icons rt-grip" aria-hidden="true">drag_indicator</span>
      <span class="sr-badge" style="flex-shrink:0;">#${mySr}</span>
      <span class="pill ${it.isNs?'pill-amber':'pill-blue'}" style="font-size:10px;padding:1px 5px;flex-shrink:0;">${esc(it.isNs?'NS':it.code)}</span>
      <span class="rt-name" title="${esc(it.desc||'')}">${esc(it.desc||'')}</span>
     </div>
     <div class="rt-move-btns">
      <button type="button" class="rt-mv-btn" onclick="moveEstItem(${mi},${si},${ii},-1)" title="Move Item Up" ${canUp?'':'disabled'}><span class="material-icons">arrow_upward</span></button>
      <button type="button" class="rt-mv-btn" onclick="moveEstItem(${mi},${si},${ii},1)" title="Move Item Down" ${canDn?'':'disabled'}><span class="material-icons">arrow_downward</span></button>
     </div>
    </div>`;
   }).join('')}</div>`:(()=>{sc.items.forEach(()=>{sr++;});return '';})();
   return `<div class="rt-sc-group">
    <div class="rt-node rt-sc" draggable="true" data-rt-kind="sc" data-mi="${mi}" data-si="${si}">
     <div class="rt-left">
      <button type="button" class="rt-tog" data-rt-tog="${key}" title="${exp?'Collapse items':'Expand items'}" ${sc.items.length?'':'style="visibility:hidden;"'}><span class="material-icons" style="font-size:16px;">${exp?'expand_more':'chevron_right'}</span></button>
      <span class="material-icons rt-grip" aria-hidden="true">drag_indicator</span>
      <span class="material-icons" style="font-size:15px;color:var(--subtext);flex-shrink:0;">subdirectory_arrow_right</span>
      <span class="rt-name" title="${esc(sc.name)}">${esc(sc.name||'Sub-Component')}</span>
      <span class="rt-meta">${sc.items.length} item${sc.items.length===1?'':'s'}<span class="rt-meta-amt"> · ₹${f2(scSum)}</span></span>
     </div>
     <div class="rt-move-btns">
      <button type="button" class="rt-mv-btn" onclick="moveSub(${mi},${si},-1)" title="Move Sub-Component Up" ${si===0?'disabled':''}><span class="material-icons">arrow_upward</span></button>
      <button type="button" class="rt-mv-btn" onclick="moveSub(${mi},${si},1)" title="Move Sub-Component Down" ${si===mc.subs.length-1?'disabled':''}><span class="material-icons">arrow_downward</span></button>
     </div>
    </div>
    ${itemsHtml}
   </div>`;
  }).join('');
  return `<div class="rt-mc-group">
   <div class="rt-node rt-mc" draggable="true" data-rt-kind="mc" data-mi="${mi}">
    <div class="rt-left">
     <span class="material-icons rt-grip" aria-hidden="true">drag_indicator</span>
     <span class="material-icons" style="font-size:17px;color:var(--primary);flex-shrink:0;">layers</span>
     <span class="rt-name" title="${esc(mc.name)}">${esc(mc.name||'Main Component')}</span>
     <span class="rt-meta">${mc.subs.length} sub · ${mcItems} item${mcItems===1?'':'s'}<span class="rt-meta-amt"> · ₹${f2(mcSum)}</span></span>
    </div>
    <div class="rt-move-btns">
     <button type="button" class="rt-mv-btn" onclick="moveComp(${mi},-1)" title="Move Component Up" ${mi===0?'disabled':''}><span class="material-icons">arrow_upward</span></button>
     <button type="button" class="rt-mv-btn" onclick="moveComp(${mi},1)" title="Move Component Down" ${mi===comps.length-1?'disabled':''}><span class="material-icons">arrow_downward</span></button>
    </div>
   </div>
   <div class="rt-branch">${subsHtml}</div>
  </div>`;
 }).join('');
 wrap.innerHTML=`
  <div class="rt-hdr">
   <div>
    <div class="rt-hdr-title"><span class="material-icons" style="font-size:18px;">swap_vert</span> Reorder Tree Mode</div>
    <div class="rt-hdr-sub">Drag rows on PC or tap ↑ ↓ on Mobile &amp; PC to reorder Components, Sub-Components &amp; Items.</div>
   </div>
   <div class="bar" style="gap:6px;flex-wrap:wrap;">
    <button type="button" class="btn btn-soft btn-sm" id="btnRtExpandAll">${anyExpanded?'Collapse Items':'Expand Items'}</button>
    <button type="button" class="btn btn-primary btn-sm" id="btnRtDone"><span class="material-icons" style="font-size:15px;">check</span> Done</button>
   </div>
  </div>
  <div class="rt-tree">${bodyHtml||renderEmptyState({icon:'playlist_add',title:'No Components to Reorder',subtitle:'Add a Main Component first.'})}</div>`;
}
window.moveEstItem=(mi,si,ii,dir)=>{
 const p=curProj(); const comps=p?.estimate?.components; if(!comps) return;
 const sc=comps[mi]?.subs?.[si]; if(!sc) return;
 const ni=ii+dir;
 if(ni>=0&&ni<sc.items.length){
  [sc.items[ii],sc.items[ni]]=[sc.items[ni],sc.items[ii]];
 } else {
  // Cross-sub-component move when pressing ↑ at top or ↓ at bottom
  const flat=[];
  comps.forEach((m,mIdx)=>m.subs.forEach((s,sIdx)=>flat.push({mIdx,sIdx,sub:s})));
  const pos=flat.findIndex(x=>x.mIdx===mi&&x.sIdx===si);
  const tgt=flat[pos+dir]; if(!tgt) return;
  const [moved]=sc.items.splice(ii,1);
  if(dir<0) tgt.sub.items.push(moved);
  else tgt.sub.items.unshift(moved);
  estReorderExpanded.add(`${tgt.mIdx},${tgt.sIdx}`);
 }
 saveProjectsLocal(); renderEstimate();
};
$('btnEstReorderToggle')?.addEventListener('click',()=>{
 const p=curProj(); if(!p) return;
 if(estFlashMode) toggleEstFlashMode(false);
 estReorderMode=!estReorderMode;
 renderEstimate();
});
(function bindEstReorderEvents(){
 const wrap=$('estReorderWrap'); if(!wrap) return;
 let dragMeta=null;
 wrap.addEventListener('click',e=>{
  if(e.target.closest('#btnRtDone')){estReorderMode=false;renderEstimate();return;}
  if(e.target.closest('#btnRtExpandAll')){
   const p=curProj(); const comps=p?.estimate?.components||[];
   const anyExp=comps.some((mc,mi)=>mc.subs.some((sc,si)=>sc.items.length&&estReorderExpanded.has(`${mi},${si}`)));
   estReorderExpanded.clear();
   if(!anyExp) comps.forEach((mc,mi)=>mc.subs.forEach((sc,si)=>{if(sc.items.length)estReorderExpanded.add(`${mi},${si}`);}));
   renderEstimate();
   return;
  }
  const tog=e.target.closest('[data-rt-tog]');
  if(tog){
   const k=tog.dataset.rtTog;
   if(estReorderExpanded.has(k)) estReorderExpanded.delete(k);
   else estReorderExpanded.add(k);
   renderEstimate();
  }
 });
 wrap.addEventListener('dragstart',e=>{
  const node=e.target.closest('.rt-node[draggable="true"]');
  if(!node||e.target.closest('button')) {e.preventDefault();return;}
  dragMeta={kind:node.dataset.rtKind,mi:+node.dataset.mi,si:node.dataset.si!==undefined?+node.dataset.si:-1,ii:node.dataset.ii!==undefined?+node.dataset.ii:-1};
  node.classList.add('is-dragging');
  try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',JSON.stringify(dragMeta));}catch(_){}
 });
 wrap.addEventListener('dragover',e=>{
  if(!dragMeta) return;
  const node=e.target.closest('.rt-node');
  if(!node) return;
  const tk=node.dataset.rtKind;
  const valid=(dragMeta.kind==='mc'&&tk==='mc')||(dragMeta.kind==='sc'&&(tk==='sc'||tk==='mc'))||(dragMeta.kind==='it'&&(tk==='it'||tk==='sc'));
  if(!valid) return;
  e.preventDefault();
  try{e.dataTransfer.dropEffect='move';}catch(_){}
  wrap.querySelectorAll('.rt-node.is-drag-over').forEach(x=>x.classList.remove('is-drag-over'));
  node.classList.add('is-drag-over');
 });
 wrap.addEventListener('dragleave',e=>{
  const node=e.target.closest('.rt-node');
  if(node&&!node.contains(e.relatedTarget)) node.classList.remove('is-drag-over');
 });
 wrap.addEventListener('dragend',()=>{
  dragMeta=null;
  wrap.querySelectorAll('.rt-node.is-dragging, .rt-node.is-drag-over').forEach(x=>x.classList.remove('is-dragging','is-drag-over'));
 });
 wrap.addEventListener('drop',e=>{
  if(!dragMeta) return;
  const node=e.target.closest('.rt-node');
  wrap.querySelectorAll('.rt-node.is-dragging, .rt-node.is-drag-over').forEach(x=>x.classList.remove('is-dragging','is-drag-over'));
  if(!node){dragMeta=null;return;}
  e.preventDefault();
  const p=curProj(), comps=p?.estimate?.components; if(!comps){dragMeta=null;return;}
  const tk=node.dataset.rtKind, tmi=+node.dataset.mi, tsi=node.dataset.si!==undefined?+node.dataset.si:-1, tii=node.dataset.ii!==undefined?+node.dataset.ii:-1;
  const s=dragMeta; dragMeta=null;
  if(s.kind==='mc'&&tk==='mc'&&s.mi!==tmi){
   const [moved]=comps.splice(s.mi,1);
   comps.splice(tmi,0,moved);
   estReorderInitForProj='';
   saveProjectsLocal(); renderEstimate(); toast('Main Component moved');
  } else if(s.kind==='sc'&&(tk==='sc'||tk==='mc')){
   const srcMc=comps[s.mi], dstMc=comps[tmi]; if(!srcMc||!dstMc) return;
   if(s.mi===tmi&&tk==='sc'&&s.si===tsi) return;
   if(s.mi!==tmi&&srcMc.subs.length<=1){toast('Keep at least 1 Sub-Component in each Main Component');return;}
   const [moved]=srcMc.subs.splice(s.si,1);
   if(tk==='mc') dstMc.subs.push(moved);
   else dstMc.subs.splice(s.mi===tmi&&s.si<tsi?tsi:tsi,0,moved);
   estReorderInitForProj='';
   saveProjectsLocal(); renderEstimate(); toast('Sub-Component moved');
  } else if(s.kind==='it'&&(tk==='it'||tk==='sc')){
   const srcSc=comps[s.mi]?.subs?.[s.si], dstSc=comps[tmi]?.subs?.[tsi]; if(!srcSc||!dstSc) return;
   if(s.mi===tmi&&s.si===tsi&&tk==='it'&&s.ii===tii) return;
   const [moved]=srcSc.items.splice(s.ii,1);
   if(tk==='sc') dstSc.items.push(moved);
   else dstSc.items.splice(tii,0,moved);
   estReorderExpanded.add(`${tmi},${tsi}`);
   saveProjectsLocal(); renderEstimate(); toast('Item moved');
  }
 });
})();
// 3. Sticky Component, Sub-Component & Table Header Offset Sync
function syncEstStickyOffsets(){
 const view=$('view-estimate'); if(!view||!view.classList.contains('active')) return;
 const kpi=view.querySelector('.kpi-bar');
 const mc=view.querySelector('.comp-hdr');
 const sc=view.querySelector('.subcomp-hdr');
 const kh=kpi?Math.max(0,Math.floor(kpi.getBoundingClientRect().height)-1):0;
 const mh=mc?Math.max(0,Math.floor(mc.getBoundingClientRect().height)-1):0;
 const sh=sc?Math.max(0,Math.floor(sc.getBoundingClientRect().height)-1):0;
 view.style.setProperty('--est-kpi-h',kh+'px');
 view.style.setProperty('--est-mc-h',mh+'px');
 view.style.setProperty('--est-sc-h','0px');
}
window.syncEstStickyOffsets=syncEstStickyOffsets;
if(typeof ResizeObserver!=='undefined'){
 const _estKpiEl=document.querySelector('#view-estimate .kpi-bar');
 if(_estKpiEl) new ResizeObserver(()=>syncEstStickyOffsets()).observe(_estKpiEl);
}
window.addEventListener('resize',syncEstStickyOffsets,{passive:true});

// 4. Unified Flash Entry Focus Studio — Detailed Estimate, DNIT, Variations & Running/Final Bills
let estFlashMode=false, estFlashCtx='est', estFlashTarget={mi:0,si:0}, estFlashBillGroup='all', estFlashItemId=null, estFlashUnitSys=null, estFlashListCollapsed=false, estFlashListQuery='', estFlashListFilter='all';
let _flashSaveTimer=null, _flashOpenerEl=null;
function flashScheduleSave(){
 clearTimeout(_flashSaveTimer);
 _flashSaveTimer=setTimeout(()=>{ _flashSaveTimer=null; saveProjectsLocal(); },280);
}
function flashFlushSave(){
 if(_flashSaveTimer){ clearTimeout(_flashSaveTimer); _flashSaveTimer=null; }
 saveProjectsLocal();
}
function flashCleanupMenus(){
 const oldSel=$('flashSubSel');
 if(oldSel?._ssMenu) try{oldSel._ssMenu.remove();}catch(_){}
}
function syncEstFlashShell(){
 ['btnEstFlashMode','btnBillFlashMode'].forEach(id=>{
  const btn=$(id); if(!btn) return;
  const active=estFlashMode && ((id==='btnEstFlashMode'&&estFlashCtx==='est')||(id==='btnBillFlashMode'&&estFlashCtx!=='est'));
  btn.classList.toggle('is-active',active);
  btn.innerHTML=active
   ?'<span class="material-icons" style="font-size:15px;">close</span> Exit Flash'
   :'<span class="material-icons" style="font-size:15px;">bolt</span> Flash Entry';
 });
 const wrap=$('estFlashWrap');
 if(wrap){
  if(estFlashMode){
   wrap.style.display='flex';
   requestAnimationFrame(()=>wrap.classList.add('open'));
  } else {
   wrap.classList.remove('open');
   wrap.style.display='none';
   flashCleanupMenus();
  }
 }
}
function ensureEstFlashTarget(p){
 if(!p) return null;
 p.estimate=p.estimate||{hsrCharges:[],nsCharges:[],components:[]};
 if(!p.estimate.components.length){
  p.estimate.components.push({id:'mc_'+Date.now(),name:'1.0 Main Component',subs:[{id:'sc_'+(Date.now()+1),name:'Sub-Component',items:[]}]});
 }
 let mi=Math.min(Math.max(0,+estFlashTarget.mi||0),p.estimate.components.length-1);
 const mc=p.estimate.components[mi];
 if(!mc.subs.length){
  mc.subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});
 }
 let si=Math.min(Math.max(0,+estFlashTarget.si||0),mc.subs.length-1);
 estFlashTarget={mi,si};
 return {mi,si,mc,sc:mc.subs[si]};
}
function _isLinkedToolRow(m){
 return typeof window.isToolRow==='function'?window.isToolRow(m):!!((m?.toolLink?.tool)||m?.tsMeta||m?.eiSync||m?.eiLinked||m?.bbsLinked||m?.elcLinked||m?.studioId);
}
function flashIsBlankRow(m){
 if(!m) return true;
 if(m.linkId||_isLinkedToolRow(m)) return false;
 const noStr=String(m.no??'').trim();
 const noBlank=(noStr===''||noStr==='1');
 return noBlank && !String(m.desc||'').trim() && String(m.l??'').trim()==='' && String(m.b??'').trim()==='' && String(m.h??'').trim()==='' && String(m.direct??'').trim()==='';
}
function flashPruneTrailingBlank(it){
 if(!it||!Array.isArray(it.meas)) return;
 while(it.meas.length>0 && flashIsBlankRow(it.meas[it.meas.length-1])) it.meas.pop();
}
function flashSyncBillItemQtyFromMeas(ctx, it, qMap){
 if(!it) return;
 if(ctx==='dnit' && (it.meas||[]).length) it.dnitQty=itemQty(it,qMap);
 else if(ctx==='variation' && (it.meas||[]).length) it.propQty=itemQty(it,qMap);
}
function getFlashCtxData(p){
 const ctx=estFlashCtx||'est';
 const e=calcEst(p), qMap=e.qMap;
 if(ctx==='est'){
  const tgt=ensureEstFlashTarget(p); if(!tgt) return null;
  const {mi,si,mc,sc}=tgt;
  let srStart=1;
  for(let ci=0;ci<=mi;ci++){
   const cmc=p.estimate.components[ci];
   for(let sIdx=0;sIdx<cmc.subs.length;sIdx++){
    if(ci===mi&&sIdx===si) break;
    srStart+=cmc.subs[sIdx].items.length;
   }
  }
  const subOpts=[];
  p.estimate.components.forEach((c,ci)=>c.subs.forEach((s,sIdx)=>{
   subOpts.push(`<option value="${ci},${sIdx}" ${ci===mi&&sIdx===si?'selected':''}>${esc(c.name)} › ${esc(s.name)} (${s.items.length})</option>`);
  }));
  const scSum=r2(sc.items.reduce((s,x)=>s+r2(itemQty(x,qMap)*calcFinalRate(x)),0));
  const activeItem=sc.items.find(x=>x.id===estFlashItemId)||null;
  return {ctx,mi,si,mc,sc,items:sc.items,allItems:sc.items,activeItem,srStart,qMap,e,subOpts,title:'Flash Entry Studio — Estimate',subtitle:p.meta?.work||'Detailed Estimate',queueTitle:`${mc.name} › ${sc.name}`,subTotalTxt:`₹${f2(scSum)}`,grandLabel:'Est:',grandTxt:`₹${f2(e.grand)}`,billObj:null};
 }
 ensureBills(p);
 const d=p.dnit, v=p.variations?.[p.activeVarIdx||0]||null, b=p.bill;
 const rawArr=ctx==='dnit'?d.items:(ctx==='variation'?(v?.items||[]):b.items);
 const fbComp=resolveBillFallbackComp(p);
 const groups=groupBillEntries(rawArr.map((it,i)=>({it,i})),fbComp);
 const subOpts=[`<option value="all" ${estFlashBillGroup==='all'?'selected':''}>All Groups (${rawArr.length})</option>`];
 groups.forEach(g=>g.subs.forEach(sg=>{
  const key=`${g.mc}||${sg.sc}`;
  subOpts.push(`<option value="${esc(key)}" ${estFlashBillGroup===key?'selected':''}>${esc(g.mc)} › ${esc(sg.sc)} (${sg.entries.length})</option>`);
 }));
 const items=estFlashBillGroup==='all'?rawArr:rawArr.filter(it=>{
  const mc2=String(it.component||'').trim()||fbComp;
  const sc2=String(it.subWork||'').trim()||mc2;
  return `${mc2}||${sc2}`===estFlashBillGroup;
 });
 const activeItem=items.find(x=>x.id===estFlashItemId)||rawArr.find(x=>x.id===estFlashItemId)||null;
 let title='Flash Entry Studio — Bill', subTotalTxt='₹0.00', grandLabel='Net:', grandTxt='₹0.00';
 if(ctx==='dnit'){
  const dc=calcDnit(p);
  title='Flash Entry — DNIT Abstract';
  subTotalTxt=`HSR ₹${f2(dc.hsr)}`;
  grandLabel='DNIT:'; grandTxt=`₹${f2(dc.total)}`;
 } else if(ctx==='variation'){
  const vc=calcVariation(v,p);
  title=`Flash Entry — ${v?.title||'Variation'}`;
  subTotalTxt=`Prop ₹${f2(vc.propTotal)}`;
  grandLabel='Diff:'; grandTxt=`${vc.diffAmt>=0?'+':'-'}₹${f2(Math.abs(vc.diffAmt))}`;
 } else {
  const bc=calcBill(p);
  title=`Flash Entry — ${b?.title||'R.A. Bill'}`;
  subTotalTxt=`Gross ₹${f2(bc.gross)}`;
  grandLabel='Net:'; grandTxt=`₹${f2(bc.net)}`;
 }
 return {ctx,mi:-1,si:-1,mc:null,sc:null,items,allItems:rawArr,activeItem,srStart:1,qMap,e,subOpts,title,subtitle:p.meta?.work||'Project',queueTitle:ctx==='dnit'?'DNIT Items':(ctx==='variation'?(v?.title||'Variation Items'):(b?.title||'Bill Items')),subTotalTxt,grandLabel,grandTxt,billObj:ctx==='bill'?b:null,varObj:ctx==='variation'?v:null};
}
function flashGetItemQty(ctx, it, qMap){
 if(!it) return 0;
 if(ctx==='dnit') return dnitRowQty(it,qMap);
 if(ctx==='variation') return varRowPropQty(it,qMap);
 return itemQty(it,qMap);
}
function flashGetItemRate(ctx, it){
 if(!it) return 0;
 return ctx==='est'?calcFinalRate(it):(+it.rate||0);
}
function flashGetItemAmt(ctx, it, qMap){
 if(!it) return 0;
 if(ctx==='bill') return billRowAmounts(it,qMap).netAmt;
 return r2(flashGetItemQty(ctx,it,qMap)*flashGetItemRate(ctx,it));
}
function openFlashStudio(ctxOverride=null){
 const p=curProj(); if(!p) return;
 estFlashCtx=ctxOverride||(ACTIVE_VIEW==='bill'?(ensureBills(p),p.activeBillTab||'bill'):'est');
 if(estFlashCtx!=='est') estFlashBillGroup='all';
 if(!estFlashUnitSys) estFlashUnitSys=PREFS.deUnit||'metric';
 estFlashListQuery=''; estFlashListFilter='all';
 _flashOpenerEl=document.activeElement;
 estFlashMode=true;
 const data=getFlashCtxData(p);
 if(data && (!estFlashItemId || !data.items.some(x=>x.id===estFlashItemId))){
  estFlashItemId=data.items.length?(estFlashCtx==='est'?data.items[data.items.length-1].id:data.items[0].id):null;
 }
 syncEstFlashShell();
 renderEstFlashMode(data?.items?.length?'row0':'code');
 if(!data?.items?.length) setTimeout(()=>$('flashCodeInput')?.focus(),50);
}
window.openFlashStudio=openFlashStudio;
window.toggleEstFlashMode=(force, ctxOverride=null)=>{
 const p=curProj(); if(!p) return;
 const next=typeof force==='boolean'?force:!estFlashMode;
 if(next){
  openFlashStudio(ctxOverride);
 } else {
  const data=getFlashCtxData(p);
  if(data?.activeItem){
   flashPruneTrailingBlank(data.activeItem);
   flashSyncBillItemQtyFromMeas(estFlashCtx,data.activeItem,data.qMap);
  }
  flashFlushSave();
  estFlashMode=false;
  syncEstFlashShell();
  if(estFlashCtx==='est') renderEstimate();
  else renderBill();
  if(_flashOpenerEl && typeof _flashOpenerEl.focus==='function' && document.body.contains(_flashOpenerEl)){
   try{_flashOpenerEl.focus();}catch(_){}
  }
  _flashOpenerEl=null;
 }
};
$('btnEstFlashMode')?.addEventListener('click',()=>toggleEstFlashMode(undefined,'est'));
$('btnBillFlashMode')?.addEventListener('click',()=>{
 const p=curProj(); if(!p) return;
 ensureBills(p);
 toggleEstFlashMode(undefined,p.activeBillTab||'bill');
});
function flashDirectLabel(unit, unitSys){
 if(unitSys==='imperial') return parseHsrUnit(unit).impDirectLabel;
 return `Direct (${unit||'unit'})`;
}
function flashFocusCell(ri, field){
 const el=document.querySelector(`[data-fm="${ri},${field}"]`);
 if(el && !el.readOnly){ el.focus(); if(typeof el.select==='function') el.select(); }
}
function flashApplyListFilter(){
 const q=(estFlashListQuery||'').trim().toLowerCase();
 const f=estFlashListFilter||'all';
 document.querySelectorAll('#estFlashWrap .flash-item-row').forEach(row=>{
  const txt=(row.dataset.fsearch||'').toLowerCase();
  const isZero=row.dataset.fzero==='1';
  const isDev=row.dataset.fdev==='1';
  let ok=!q||txt.includes(q);
  if(ok && f==='unmeasured') ok=isZero;
  if(ok && f==='dev') ok=isDev;
  row.style.display=ok?'':'none';
 });
}
function flashUpdateLiveTotals(p, it){
 const data=getFlashCtxData(p); if(!data||!it) return;
 const {ctx,qMap,billObj,varObj}=data;
 flashSyncBillItemQtyFromMeas(ctx,it,qMap);
 const totQ=flashGetItemQty(ctx,it,qMap), fRate=flashGetItemRate(ctx,it), amt=flashGetItemAmt(ctx,it,qMap);
 if(ctx==='est'){
  const e=calcEst(p);
  setKpiAmt('estKpiHsr',e.hsr); setKpiAmt('estKpiNs',e.ns); setKpiAmt('estKpiGrand',e.grand);
  if($('flashEstGrand')) $('flashEstGrand').textContent='₹'+f2(e.grand);
  const scSum=r2(data.items.reduce((s,x)=>s+r2(itemQty(x,e.qMap)*calcFinalRate(x)),0));
  if($('flashSubTot')) $('flashSubTot').textContent='₹'+f2(scSum);
 } else if(ctx==='dnit'){
  const dc=calcDnit(p);
  if($('flashSubTot')) $('flashSubTot').textContent='HSR ₹'+f2(dc.hsr);
  if($('flashEstGrand')) $('flashEstGrand').textContent='₹'+f2(dc.total);
  setKpiAmt('billKpiGross',dc.hsr); setKpiAmt('billKpiDed',dc.ns); setKpiAmt('billKpiNet',dc.total);
 } else if(ctx==='variation'){
  const vc=calcVariation(varObj,p);
  if($('flashSubTot')) $('flashSubTot').textContent='Prop ₹'+f2(vc.propTotal);
  if($('flashEstGrand')) $('flashEstGrand').textContent=`${vc.diffAmt>=0?'+':'-'}₹${f2(Math.abs(vc.diffAmt))}`;
  const dq=r3(totQ-(+it.prevQty||0)), da=r2(dq*fRate);
  if($('flashVarDiff')){
   $('flashVarDiff').textContent=`${dq>=0?'+':''}${f3(dq)} (${da>=0?'+':''}₹${f2(da)})`;
   $('flashVarDiff').style.color=da>0?'var(--success)':(da<0?'var(--danger)':'var(--subtext)');
  }
 } else {
  const bc=calcBill(p);
  if($('flashSubTot')) $('flashSubTot').textContent='Gross ₹'+f2(bc.gross);
  if($('flashEstGrand')) $('flashEstGrand').textContent='₹'+f2(bc.net);
  setKpiAmt('billKpiGross',bc.gross); setKpiAmt('billKpiDed',bc.taxDed+bc.otherDed,'- '); setKpiAmt('billKpiNet',bc.net);
  const up=billRowUptodateQty(it,billObj,qMap), dq=+it.dnitQty||0, vari=r3(dq-up);
  const isExtra=(dq<=1e-9&&up>1e-6), isOver=(dq>1e-9&&vari<-1e-6);
  const vb=$('flashBillVarBadge');
  if(vb){
   if(isExtra){vb.className='bill-extra-badge';vb.textContent=`EXTRA +${f3(up)}`;}
   else if(isOver){vb.className='bill-over-badge';vb.textContent=`+${f3(Math.abs(vari))} OVER`;}
   else{vb.className='pill pill-green';vb.textContent=`Bal ${f3(vari)}`;}
  }
  maybeAutoSyncDraftVariation(p,billObj);
  renderBillDevBanner(p);
 }
 if($('flashActQty')) $('flashActQty').textContent=totQ.toFixed(3)+' '+(it.unit||'');
 const amtEl=$('flashActAmt');
 if(amtEl){
  amtEl.textContent='₹'+f2(amt);
  amtEl.classList.remove('is-bump'); void amtEl.offsetWidth; amtEl.classList.add('is-bump');
 }
 const stripRow=document.querySelector(`.flash-item-row[data-fitem="${CSS.escape?CSS.escape(it.id):it.id}"]`);
 if(stripRow){
  const qEl=stripRow.querySelector('.fi-qty'), aEl=stripRow.querySelector('.fi-amt'), mEl=stripRow.querySelector('.fi-meas');
  if(qEl) qEl.textContent=totQ.toFixed(3);
  if(aEl) aEl.textContent='₹'+f2(amt);
  const mCnt=(it.meas||[]).filter(m=>!flashIsBlankRow(m)).length;
  if(mEl) mEl.textContent=`${mCnt} row${mCnt===1?'':'s'}`;
  stripRow.dataset.fzero=Math.abs(totQ)<1e-9?'1':'0';
  if(ctx==='bill'&&billObj){
   const up=billRowUptodateQty(it,billObj,qMap), dq=+it.dnitQty||0;
   stripRow.dataset.fdev=((dq<=1e-9&&up>1e-6)||(dq>1e-9&&up>dq+1e-6))?'1':'0';
  }
 }
 (it.meas||[]).forEach((m,ri)=>{
  const qCell=document.querySelector(`[data-fmqty="${ri}"]`);
  if(qCell){
   const rq=r3(rowMeasQty(m,it.unitSys||'metric',qMap,it.unit));
   qCell.textContent=rq.toFixed(3);
   qCell.classList.toggle('is-ded',rq<0||!!m.deduct);
  }
 });
 flashScheduleSave();
}
function flashStepItem(dir, zeroOnly=false){
 const p=curProj(); if(!p) return;
 const data=getFlashCtxData(p); if(!data) return;
 if(data.activeItem){
  flashPruneTrailingBlank(data.activeItem);
  flashSyncBillItemQtyFromMeas(data.ctx,data.activeItem,data.qMap);
 }
 flashFlushSave();
 const list=data.items||[];
 if(!list.length){ renderEstFlashMode('code'); return; }
 const curIdx=list.findIndex(x=>x.id===estFlashItemId);
 if(zeroOnly){
  for(let step=1;step<=list.length;step++){
   const ni=(curIdx+step+list.length)%list.length;
   if(Math.abs(flashGetItemQty(data.ctx,list[ni],data.qMap))<1e-9){
    estFlashItemId=list[ni].id;
    renderEstFlashMode('row0');
    return;
   }
  }
  toast('All items have non-zero quantities!');
  return;
 }
 const nextIdx=curIdx+dir;
 if(nextIdx<0){ toast('Already at first item'); return; }
 if(nextIdx>=list.length){
  if(data.ctx==='est') renderEstFlashMode('code');
  else toast('Reached last item');
  return;
 }
 estFlashItemId=list[nextIdx].id;
 renderEstFlashMode('row0');
}
async function flashRunCodeLookup(){
 const t=$('flashCodeInput'), p=curProj(); if(!t||!p) return;
 if(t.dataset.cmBusy==='1'||(Date.now()-(+t.dataset.cmLastSub||0)<250)) return;
 const data=getFlashCtxData(p); if(!data) return;
 const {ctx,mi,si,sc}=data;
 const code=t.value.trim(); if(!code){ t.focus(); return; }
 t.dataset.cmBusy='1'; t.dataset.cmLastSub=String(Date.now());
 const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6'; t.placeholder='Looking up item...';
 let item=null;
 try{item=await quickLookupItem(code);}finally{t.dataset.cmBusy='0';t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
 if(item==='OPEN_NS_PICKER'){
  openNsCreateModal(ctx==='est'?mi:-1,ctx==='est'?si:-1,null,(_nsObj,createdItem)=>{
   if(!estFlashMode) return;
   const added=createdItem||(ctx==='est'?(sc.items[sc.items.length-1]):(data.allItems[data.allItems.length-1]));
   if(added){
    added.unitSys=estFlashUnitSys||PREFS.deUnit||'metric';
    if(!added.meas||!added.meas.length) added.meas=[{desc:'',no:1,l:'',b:'',h:'',direct:''}];
    estFlashItemId=added.id;
    setTimeout(()=>renderEstFlashMode('row0'),20);
   }
  });
  return;
 }
 if(!item){ toast('Item not found. Try Browse / Search'); t.focus(); t.select(); return; }
 item.unitSys=estFlashUnitSys||PREFS.deUnit||'metric';
 item.meas=[{desc:'',no:1,l:'',b:'',h:'',direct:''}];
 if(ctx==='est'){
  sc.items.push(item);
  estFlashItemId=item.id;
  flashFlushSave();
  const ev=calcEst(p); setKpiAmt('estKpiHsr',ev.hsr); setKpiAmt('estKpiNs',ev.ns); setKpiAmt('estKpiGrand',ev.grand);
 } else {
  const tgt=getBillDefaultTarget(p,data.allItems);
  const newRow={
   id:makeBillItemId(ctx==='dnit'?'di_':(ctx==='variation'?'vi_':'bi_')),
   dnitId:ctx==='bill'?null:undefined,code:item.code||'NS',isNs:!!item.isNs,desc:item.desc,unit:item.unit,
   unitSys:item.unitSys,rates:item.rates?JSON.parse(JSON.stringify(item.rates)):undefined,
   dnitQty:0,prevQty:0,propQty:0,rate:item.rate||0,rateType:item.isNs?'NS Rate':(item.rateType||'Through Rate'),
   rateLocked:false,rateSource:item.source||'HSR 2021',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:item.meas
  };
  data.allItems.push(newRow);
  estFlashItemId=newRow.id;
  if(ctx==='bill') maybeAutoSyncDraftVariation(p,p.bill);
  flashFlushSave();
 }
 renderEstFlashMode('row0');
 toast(`Added ${item.code} — enter measurements`);
}
function renderEstFlashMode(focusMode){
 const wrap=$('estFlashWrap'), p=curProj();
 if(!wrap||!p) return;
 const prevStageScroll=wrap.querySelector('.flash-stage-body')?.scrollTop||0;
 const prevStripScroll=wrap.querySelector('.flash-strip-body')?.scrollTop||0;
 flashCleanupMenus();
 const data=getFlashCtxData(p); if(!data) return;
 const {ctx,mi,si,items,allItems,activeItem:it,srStart,qMap,subOpts,title,subtitle,queueTitle,subTotalTxt,grandLabel,grandTxt,billObj,varObj}=data;
 const defU=estFlashUnitSys||PREFS.deUnit||'metric';
 const unmeasCnt=items.filter(x=>Math.abs(flashGetItemQty(ctx,x,qMap))<1e-9).length;
 let devCnt=0;
 if(ctx==='bill'&&billObj){
  devCnt=items.filter(x=>{const up=billRowUptodateQty(x,billObj,qMap),dq=+x.dnitQty||0;return (dq<=1e-9&&up>1e-6)||(dq>1e-9&&up>dq+1e-6);}).length;
 }
 let activeCardHtml='';
 if(it){
  if(!Array.isArray(it.meas)) it.meas=[];
  if(!it.meas.length){
   const seedDirect=(ctx==='dnit'&&+it.dnitQty>0)?it.dnitQty:((ctx==='variation'&&+it.propQty>0)?it.propQty:'');
   it.meas.push({desc:'',no:1,l:'',b:'',h:'',direct:seedDirect});
  }
  const itIdx=items.indexOf(it), allIdx=allItems.indexOf(it), mySr=ctx==='est'?(srStart+itIdx):(allIdx+1);
  const itU=it.unitSys||'metric', totQ=flashGetItemQty(ctx,it,qMap), fRate=flashGetItemRate(ctx,it), amt=flashGetItemAmt(ctx,it,qMap);
  const directHdr=flashDirectLabel(it.unit,itU);
  const rowsHtml=it.meas.map((m,ri)=>{
   const rq=r3(rowMeasQty(m,itU,qMap,it.unit));
   const isLink=!!m.linkId;
   const isDed=!!m.deduct||rq<0||isDeductDesc(m.note||m.desc);
   const srcQ=isLink?(qMap[m.linkId]!=null?f3(qMap[m.linkId]):esc(m.l??'')):esc(m.l??'');
   const descHtml=isLink
    ?`<div style="display:flex;align-items:center;gap:4px;"><span class="flash-link-badge"><span class="material-icons" style="font-size:11px;">link</span>Link</span><input data-fm="${ri},note" value="${esc(m.note||'')}" placeholder="${esc(formatLinkPrefix(m.linkPct??100,m.linkCode||''))}"></div>`
    :`<input data-fm="${ri},desc" value="${esc(m.desc||'')}" placeholder="e.g. Wall / Deduct opening">`;
   return `<tr class="${isLink?'is-linked-row':(isDed?'is-ded-row':'')}">
    <td class="fm-td-sr mu c" style="width:32px;font-size:11px;">${ri+1}</td>
    <td class="fm-td-desc">${descHtml}</td>
    <td class="fm-td-no" data-lbl="No." style="width:68px;"><input inputmode="decimal" data-fm="${ri},no" class="fm-num" value="${esc(isLink?((m.linkPct??100)/100):(m.no??''))}" ${isLink?'readonly title="Controlled by link %"':''} placeholder="1"></td>
    <td class="fm-td-l" data-lbl="L" style="width:86px;"><input inputmode="decimal" data-fm="${ri},l" class="fm-num" value="${srcQ}" ${isLink?'readonly title="Linked to Estimate item — edit in full Measurement Sheet"':''} placeholder="${itU==='imperial'?'ft':'m'}"></td>
    <td class="fm-td-b" data-lbl="B" style="width:86px;"><input inputmode="decimal" data-fm="${ri},b" class="fm-num" value="${esc(m.b??'')}" placeholder="${itU==='imperial'?'ft':'m'}"></td>
    <td class="fm-td-h" data-lbl="H" style="width:86px;"><input inputmode="decimal" data-fm="${ri},h" class="fm-num" value="${esc(m.h??'')}" placeholder="${itU==='imperial'?'ft':'m'}"></td>
    <td class="fm-td-direct" data-lbl="${esc(directHdr.replace('Direct ',''))}" style="width:104px;"><input inputmode="decimal" data-fm="${ri},direct" class="fm-num" value="${esc(m.direct??'')}" placeholder="opt."></td>
    <td class="fm-td-qty flash-row-qty ${isDed?'is-ded':''}" style="width:92px;" data-fmqty="${ri}">${rq.toFixed(3)}</td>
    <td class="fm-td-act c" style="width:64px;"><div class="flash-act-btns"><button type="button" class="btn btn-ghost btn-sm flash-ded-btn ${m.deduct?'on':''}" data-fmded="${ri}" title="Toggle Deduction (−)">−</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;color:var(--danger);" data-fmdel="${ri}" title="Remove row">×</button></div></td>
   </tr>`;
  }).join('');
  let ctxStripHtml='';
  if(ctx==='bill'&&billObj){
   const pctPay=(it.pctPayable===undefined||it.pctPayable===''||it.pctPayable===null)?100:(+it.pctPayable||0);
   const up=billRowUptodateQty(it,billObj,qMap), dq=+it.dnitQty||0, vari=r3(dq-up);
   const isExtra=(dq<=1e-9&&up>1e-6), isOver=(dq>1e-9&&vari<-1e-6);
   const varPill=isExtra?`<span class="bill-extra-badge" id="flashBillVarBadge">EXTRA +${f3(up)}</span>`:(isOver?`<span class="bill-over-badge" id="flashBillVarBadge">+${f3(Math.abs(vari))} OVER</span>`:`<span class="pill pill-green" id="flashBillVarBadge">Bal ${f3(vari)}</span>`);
   ctxStripHtml=`<div class="flash-bill-ctx">
    <span class="pill pill-gray mono" style="font-size:11px;">DNIT: <b>${f3(dq)}</b></span>
    <label class="flash-ctx-field"><span>Prev</span><input type="text" inputmode="decimal" class="flash-ctx-inp mono" data-fbill="prevQty" value="${esc(it.prevQty??0)}"></label>
    <label class="flash-ctx-field"><span>% Pay</span><input type="text" inputmode="decimal" class="flash-ctx-inp mono" style="width:58px;" data-fbill="pctPayable" value="${pctPay}"></label>
    <div class="flash-pct-chips">${[100,90,85,75,50].map(pv=>`<button type="button" class="flash-pct-chip ${Math.abs(pctPay-pv)<0.01?'on':''}" data-fpct="${pv}">${pv}%</button>`).join('')}</div>
    ${varPill}
   </div>`;
  } else if(ctx==='variation'&&varObj){
   const dq=r3(totQ-(+it.prevQty||0)), da=r2(dq*fRate);
   ctxStripHtml=`<div class="flash-bill-ctx">
    <label class="flash-ctx-field"><span>Prev Qty</span><input type="text" inputmode="decimal" class="flash-ctx-inp mono" data-fvar="prevQty" value="${esc(it.prevQty??0)}"></label>
    <span class="pill pill-gray mono" style="font-size:11px;">Diff: <b id="flashVarDiff" style="color:${da>0?'var(--success)':(da<0?'var(--danger)':'var(--subtext)')};">${dq>=0?'+':''}${f3(dq)} (${da>=0?'+':''}₹${f2(da)})</b></span>
    <label class="flash-ctx-field" style="flex:1;min-width:160px;"><span>Remarks</span><input type="text" class="flash-ctx-inp is-wide" data-fvar="remarks" value="${esc(it.remarks||'')}" placeholder="Site reason..."></label>
   </div>`;
  }
  const mmKind=ctx==='est'?'est':(ctx==='variation'?'var':ctx);
  activeCardHtml=`
   <div class="flash-active-card">
    <div class="flash-active-hdr">
     <div style="display:flex;align-items:flex-start;gap:8px;min-width:0;flex:1;">
      <span class="sr-badge" style="margin-top:1px;">#${mySr}</span>
      <span class="pill ${it.isNs?'pill-amber':'pill-blue'}" style="font-size:11px;font-weight:700;flex-shrink:0;margin-top:1px;">${esc(it.isNs?'NS':it.code)}</span>
      <div class="flash-active-desc" title="${esc(it.desc)}">${esc(it.desc)}</div>
     </div>
     <div class="flash-active-kpis">
      <div class="seg-toggle" title="Measurement units for this item">
       <button type="button" class="${itU==='metric'?'on':''}" data-funit="metric">m</button>
       <button type="button" class="${itU==='imperial'?'on':''}" data-funit="imperial">ft</button>
      </div>
      <span class="flash-kpi-pill" title="Rate">₹${f2(fRate)} / ${esc(it.unit)}</span>
      <span class="flash-kpi-pill" id="flashActQty">${totQ.toFixed(3)} ${esc(it.unit)}</span>
      <span class="flash-kpi-pill is-amt" id="flashActAmt">₹${f2(amt)}</span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="openMeasModal('${mmKind}',${ctx==='est'?mi:0},${ctx==='est'?si:0},${ctx==='est'?itIdx:allIdx})" title="Open Full Measurement Sheet (Links, BBS &amp; EI Tools)"><span class="material-icons" style="font-size:15px;">open_in_new</span></button>
      <button type="button" class="btn btn-ghost btn-sm" id="btnFlashPrevItem" ${itIdx<=0?'disabled style="opacity:0.45;"':''} title="Previous Item"><span class="material-icons" style="font-size:15px;">arrow_back</span></button>
      ${unmeasCnt>0?`<button type="button" class="btn btn-soft btn-sm" id="btnFlashNextZero" style="font-size:11px;padding:4px 8px;" title="Jump to next unmeasured item">Next 0</button>`:''}
      <button type="button" class="btn btn-primary btn-sm" id="btnFlashNextItem" title="Save &amp; move to next item (Ctrl+Enter)">Next Item <span class="material-icons" style="font-size:14px;">arrow_forward</span></button>
     </div>
    </div>
    ${ctxStripHtml}
    <div style="overflow-x:auto;">
     <table class="flash-meas-tbl">
      <thead><tr><th class="c">#</th><th>Description</th><th class="r">No.</th><th class="r">L</th><th class="r">B</th><th class="r">H</th><th class="r">${esc(directHdr)}</th><th class="r">Row Qty</th><th></th></tr></thead>
      <tbody>${rowsHtml}</tbody>
     </table>
    </div>
    <div class="flash-kbd-bar">
     <div><kbd>Enter</kbd> next cell / new row • <kbd>Shift</kbd>+<kbd>Enter</kbd> back • <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate • <kbd>Ctrl</kbd>+<kbd>Enter</kbd> next item • <kbd>Esc</kbd> exit</div>
     <button type="button" class="btn btn-soft btn-sm" id="btnFlashAddRow" style="padding:3px 9px;font-size:11.5px;">+ Add Row</button>
    </div>
   </div>`;
 } else {
  activeCardHtml=`<div class="flash-active-card flash-empty-hero">
   <span class="material-icons" style="font-size:38px;color:#f59e0b;">bolt</span>
   <div style="font-weight:700;font-size:15px;color:#0f172a;margin-top:6px;">Ready for Flash Entry</div>
   <div class="mu flash-hint-kbd" style="font-size:12.5px;margin-top:4px;">Type an HSR Item No. (e.g. <strong>6.1.8</strong>) or <strong>NS</strong> above and press <kbd>Enter</kbd>, or pick an item from the queue below.</div>
  </div>`;
 }
 const stripHtml=items.length
  ?items.map((x,xi)=>{
    const allIdx=allItems.indexOf(x), xSr=ctx==='est'?(srStart+xi):(allIdx+1);
    const xq=flashGetItemQty(ctx,x,qMap), xa=flashGetItemAmt(ctx,x,qMap);
    const isZero=Math.abs(xq)<1e-9;
    let isDev=false;
    if(ctx==='bill'&&billObj){
     const up=billRowUptodateQty(x,billObj,qMap), dq=+x.dnitQty||0;
     isDev=(dq<=1e-9&&up>1e-6)||(dq>1e-9&&up>dq+1e-6);
    }
    const mCnt=(x.meas||[]).filter(m=>!flashIsBlankRow(m)).length;
    const srch=`#${xSr} ${x.isNs?'NS':x.code} ${x.desc||''}`;
    return `<div class="flash-item-row ${x.id===estFlashItemId?'active':''}" data-fitem="${esc(x.id)}" data-fsearch="${esc(srch)}" data-fzero="${isZero?'1':'0'}" data-fdev="${isDev?'1':'0'}">
     <span class="sr-badge" style="text-align:center;">#${xSr}</span>
     <span style="font-weight:700;color:${x.isNs?'var(--warning)':(isDev?'var(--danger)':'var(--primary)')};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(x.isNs?'NS':x.code)}</span>
     <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(x.desc)}">${esc(x.desc)}</span>
     <span class="fi-meas mu r" style="font-size:11px;">${mCnt} row${mCnt===1?'':'s'}</span>
     <span class="fi-qty r" style="font-weight:700;font-variant-numeric:tabular-nums;">${xq.toFixed(3)}</span>
     <span class="fi-unit mu" style="font-size:11px;">${esc(x.unit)}</span>
     <span class="fi-amt r" style="font-weight:700;color:var(--primary);font-variant-numeric:tabular-nums;">₹${f2(xa)}</span>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" data-fitemdel="${ctx==='est'?xi:allIdx}" title="Delete item">×</button>
    </div>`;
   }).join('')
  :`<div class="mu" style="padding:16px;text-align:center;font-size:12px;">No items in <strong>${esc(queueTitle)}</strong> yet.</div>`;

 wrap.innerHTML=`
  <div class="flash-stage" role="dialog" aria-modal="true" aria-label="${esc(title)}">
   <div class="flash-studio-hdr">
    <div class="flash-studio-id">
     <span class="flash-bolt-orb"><span class="material-icons">bolt</span></span>
     <div style="min-width:0;">
      <div class="flash-studio-title">${esc(title)}</div>
      <div class="flash-studio-sub" title="${esc(subtitle)}">${esc(subtitle)}</div>
     </div>
    </div>
    <div class="flash-hdr-right">
     <div class="seg-toggle" title="Default units for newly added items in Flash Studio">
      <button type="button" class="${defU==='metric'?'on':''}" data-fdefu="metric">Metric (m)</button>
      <button type="button" class="${defU==='imperial'?'on':''}" data-fdefu="imperial">Imperial (ft)</button>
     </div>
     <span class="flash-hdr-pill">${items.length} item${items.length===1?'':'s'} • <strong id="flashSubTot">${subTotalTxt}</strong></span>
     <span class="flash-hdr-pill is-grand">${grandLabel} <strong id="flashEstGrand">${grandTxt}</strong></span>
     <button type="button" class="btn btn-primary btn-sm" onclick="toggleEstFlashMode(false)" title="Exit Flash Entry (Esc)">Done</button>
    </div>
   </div>
   <div class="flash-focus-deck">
    <div class="flash-target-row">
     <div class="flash-target-left">
      <div class="flash-sub-dd"><select id="flashSubSel">${subOpts.join('')}</select></div>
      ${ctx==='est'?'<button type="button" class="btn btn-soft btn-sm" id="btnFlashNewSub" style="padding:5px 10px;">+ New Sub</button>':''}
     </div>
     <button type="button" class="btn btn-ghost btn-sm" id="btnFlashListToggle" title="Show or hide item queue below">
      <span class="material-icons" style="font-size:15px;">${estFlashListCollapsed?'unfold_more':'unfold_less'}</span>
      Items (${items.length})
     </button>
    </div>
    <form class="flash-cmd-spotlight" id="flashCodeForm" novalidate>
     <span class="material-icons" style="font-size:19px;color:var(--primary);flex-shrink:0;">bolt</span>
     <input id="flashCodeInput" class="flash-code-inp" enterkeyhint="go" autocapitalize="off" spellcheck="false" placeholder="Type HSR Item No. (e.g. 6.1.8) or NS &amp; press Enter..." autocomplete="off">
     <button type="submit" class="btn btn-primary btn-sm" id="btnFlashLookupGo" style="padding:5px 12px;">Add</button>
     <button type="button" class="btn btn-soft btn-sm" onclick="openHsrPicker(${ctx==='est'?mi:-1},${ctx==='est'?si:-1})"><span class="material-icons" style="font-size:16px;">search</span> Browse</button>
    </form>
   </div>
   <div class="flash-stage-body">
    ${activeCardHtml}
    <div class="flash-strip-card ${estFlashListCollapsed?'collapsed':''}" id="flashStripCard">
     <div class="flash-strip-hdr" id="flashStripHdr">
      <span style="display:inline-flex;align-items:center;gap:6px;">
       <span class="material-icons" style="font-size:16px;color:var(--primary);">${estFlashListCollapsed?'chevron_right':'expand_more'}</span>
       ${esc(queueTitle)} (${items.length})
      </span>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;" onclick="event.stopPropagation();">
       <div class="flash-queue-chips">
        <button type="button" class="flash-q-chip ${estFlashListFilter==='all'?'on':''}" data-fqf="all">All</button>
        <button type="button" class="flash-q-chip ${estFlashListFilter==='unmeasured'?'on':''}" data-fqf="unmeasured">0-Qty (${unmeasCnt})</button>
        ${ctx==='bill'?`<button type="button" class="flash-q-chip ${estFlashListFilter==='dev'?'on':''}" data-fqf="dev">Excess/Extra (${devCnt})</button>`:''}
       </div>
       ${items.length>=5?`<input id="flashListSearch" class="flash-list-search" value="${esc(estFlashListQuery)}" placeholder="Filter items..." autocomplete="off">`:''}
      </div>
     </div>
     <div class="flash-strip-body">${stripHtml}</div>
    </div>
   </div>
  </div>`;

 if($('flashSubSel')) upgradeSearchableSelect($('flashSubSel'));
 flashApplyListFilter();
 const sb=$('estFlashWrap').querySelector('.flash-stage-body'); if(sb && prevStageScroll) sb.scrollTop=prevStageScroll;
 const stb=$('estFlashWrap').querySelector('.flash-strip-body'); if(stb && prevStripScroll) stb.scrollTop=prevStripScroll;
 if(focusMode==='code') setTimeout(()=>$('flashCodeInput')?.focus(),20);
 else if(focusMode==='row0') setTimeout(()=>flashFocusCell(0,'desc'),20);
 else if(typeof focusMode==='object'&&focusMode&&focusMode.row!==undefined) setTimeout(()=>flashFocusCell(focusMode.row,focusMode.field||'desc'),20);
}
// Unified Flash Entry Studio Event Delegation
$('estFlashWrap')?.addEventListener('change',e=>{
 const t=e.target, p=curProj(); if(!p) return;
 if(t.id==='flashSubSel'){
  if(estFlashCtx==='est'){
   const [nmi,nsi]=t.value.split(',').map(Number);
   estFlashTarget={mi:nmi,si:nsi};
   estFlashListQuery='';
   const sc=p.estimate.components[nmi]?.subs?.[nsi];
   estFlashItemId=sc?.items?.length?sc.items[sc.items.length-1].id:null;
  } else {
   estFlashBillGroup=t.value||'all';
   estFlashListQuery='';
   const d2=getFlashCtxData(p);
   estFlashItemId=d2?.items?.length?d2.items[0].id:null;
  }
  renderEstFlashMode('code');
 }
});
$('estFlashWrap')?.addEventListener('submit',async e=>{
 if(e.target?.id==='flashCodeForm'){
  e.preventDefault();
  await flashRunCodeLookup();
 }
});
$('estFlashWrap')?.addEventListener('click',e=>{
 if(e.target===$('estFlashWrap')){ toggleEstFlashMode(false); return; }
 const p=curProj(); if(!p) return;
 const data=getFlashCtxData(p); if(!data) return;
 const {ctx,mi,mc,items,allItems,activeItem:it}=data;
 const qfBtn=e.target.closest('[data-fqf]');
 if(qfBtn){
  estFlashListFilter=qfBtn.dataset.fqf||'all';
  document.querySelectorAll('#estFlashWrap [data-fqf]').forEach(b=>b.classList.toggle('on',b===qfBtn));
  flashApplyListFilter(); return;
 }
 if(e.target.closest('#btnFlashListToggle') || e.target.closest('#flashStripHdr')){
  estFlashListCollapsed=!estFlashListCollapsed;
  const card=$('flashStripCard'); if(card) card.classList.toggle('collapsed',estFlashListCollapsed);
  const tBtn=$('btnFlashListToggle'); if(tBtn) tBtn.innerHTML=`<span class="material-icons" style="font-size:15px;">${estFlashListCollapsed?'unfold_more':'unfold_less'}</span> Items (${items.length})`;
  const hIc=$('flashStripHdr')?.querySelector('.material-icons'); if(hIc) hIc.textContent=estFlashListCollapsed?'chevron_right':'expand_more';
  return;
 }
 if(e.target.closest('#btnFlashNewSub') && ctx==='est' && mc){
  const name=`Sub-Component ${mc.subs.length+1}`;
  mc.subs.push({id:'sc_'+Date.now(),name,items:[]});
  estFlashTarget={mi,si:mc.subs.length-1}; estFlashItemId=null; estFlashListQuery='';
  flashFlushSave(); renderEstFlashMode('code'); toast(`Added ${name}`); return;
 }
 const defUBtn=e.target.closest('[data-fdefu]');
 if(defUBtn){ estFlashUnitSys=defUBtn.dataset.fdefu; renderEstFlashMode(); return; }
 const itUBtn=e.target.closest('[data-funit]');
 if(itUBtn && it){ it.unitSys=itUBtn.dataset.funit; flashFlushSave(); renderEstFlashMode(); return; }
 const pctChip=e.target.closest('[data-fpct]');
 if(pctChip && it && ctx==='bill'){
  const pv=+pctChip.dataset.fpct;
  it.pctPayable=pv;
  document.querySelectorAll('#estFlashWrap [data-fpct]').forEach(b=>b.classList.toggle('on',b===pctChip));
  const pi=document.querySelector('#estFlashWrap [data-fbill="pctPayable"]'); if(pi) pi.value=pv;
  flashUpdateLiveTotals(p,it); return;
 }
 if(e.target.closest('#btnFlashAddRow') && it){
  it.meas=it.meas||[];
  it.meas.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
  flashFlushSave(); renderEstFlashMode({row:it.meas.length-1,field:'desc'}); return;
 }
 if(e.target.closest('#btnFlashPrevItem')){ flashStepItem(-1); return; }
 if(e.target.closest('#btnFlashNextZero')){ flashStepItem(1,true); return; }
 if(e.target.closest('#btnFlashNextItem')){ flashStepItem(1); return; }
 const dedBtn=e.target.closest('[data-fmded]');
 if(dedBtn && it){
  const ri=+dedBtn.dataset.fmded; if(!it.meas[ri]) return;
  it.meas[ri].deduct=!it.meas[ri].deduct;
  dedBtn.classList.toggle('on',!!it.meas[ri].deduct);
  dedBtn.closest('tr')?.classList.toggle('is-ded-row',!!it.meas[ri].deduct);
  flashUpdateLiveTotals(p,it); return;
 }
 const delRowBtn=e.target.closest('[data-fmdel]');
 if(delRowBtn && it){
  const ri=+delRowBtn.dataset.fmdel;
  it.meas.splice(ri,1);
  if(!it.meas.length) it.meas.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
  flashSyncBillItemQtyFromMeas(ctx,it,data.qMap);
  flashFlushSave(); renderEstFlashMode({row:Math.min(ri,it.meas.length-1),field:'desc'}); return;
 }
 const delItBtn=e.target.closest('[data-fitemdel]');
 if(delItBtn){
  e.stopPropagation();
  const xi=+delItBtn.dataset.fitemdel, rem=allItems[xi];
  allItems.splice(xi,1);
  if(rem&&rem.id===estFlashItemId){
   const dAfter=getFlashCtxData(p);
   estFlashItemId=dAfter?.items?.length?dAfter.items[Math.min(xi,dAfter.items.length-1)].id:null;
  }
  flashFlushSave();
  renderEstFlashMode('code'); return;
 }
 const fRow=e.target.closest('.flash-item-row[data-fitem]');
 if(fRow){
  if(it) flashPruneTrailingBlank(it);
  estFlashItemId=fRow.dataset.fitem;
  renderEstFlashMode('row0');
 }
});
$('estFlashWrap')?.addEventListener('input',e=>{
 const t=e.target;
 if(t.id==='flashListSearch'){
  estFlashListQuery=t.value||'';
  flashApplyListFilter(); return;
 }
 const p=curProj(); if(!p) return;
 const data=getFlashCtxData(p); if(!data||!data.activeItem) return;
 const it=data.activeItem;
 if(t.dataset?.fbill){
  const k=t.dataset.fbill, raw=t.value.trim();
  if(k==='pctPayable'){
   if(raw==='') return; // don't flicker ₹0 while clearing to retype
   const ev=evalMeasNum(raw);
   if(ev!==''){
    const cl=Math.max(0,Math.min(100,+ev));
    it.pctPayable=cl;
    document.querySelectorAll('#estFlashWrap [data-fpct]').forEach(b=>b.classList.toggle('on',Math.abs(+b.dataset.fpct-cl)<0.01));
    flashUpdateLiveTotals(p,it);
   }
  } else if(k==='prevQty'){
   const ev=evalMeasNum(raw);
   it.prevQty=ev===''?0:(+ev||0);
   flashUpdateLiveTotals(p,it);
  }
  return;
 }
 if(t.dataset?.fvar){
  const k=t.dataset.fvar;
  if(k==='remarks') it.remarks=t.value;
  else if(k==='prevQty'){ const ev=evalMeasNum(t.value); it.prevQty=ev===''?0:(+ev||0); }
  flashUpdateLiveTotals(p,it);
  return;
 }
 const fm=t.dataset?.fm; if(!fm) return;
 const [riStr,field]=fm.split(','), ri=+riStr;
 if(!it.meas[ri]) return;
 it.meas[ri][field]=t.value;
 flashUpdateLiveTotals(p,it);
});
$('estFlashWrap')?.addEventListener('keydown',e=>{
 const t=e.target, p=curProj(); if(!p) return;
 // Tab Focus Trap inside Flash Studio dialog
 if(e.key==='Tab'){
  const stage=$('estFlashWrap').querySelector('.flash-stage');
  if(stage){
   const focusables=[...stage.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([readonly]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);
   if(focusables.length){
    const first=focusables[0], last=focusables[focusables.length-1];
    if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); return; }
    if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); return; }
   }
  }
 }
 const fm=t.dataset?.fm; if(!fm) return;
 const data=getFlashCtxData(p); if(!data||!data.activeItem) return;
 const it=data.activeItem;
 const [riStr,field]=fm.split(','), ri=+riStr;
 // Ctrl+D / Alt+D duplicate current measurement row
 if((e.ctrlKey||e.altKey) && (e.key==='d'||e.key==='D')){
  e.preventDefault();
  if(!it.meas[ri]) return;
  const cp=JSON.parse(JSON.stringify(it.meas[ri]));
  it.meas.splice(ri+1,0,cp);
  flashFlushSave(); renderEstFlashMode({row:ri+1,field:'desc'}); toast('Row duplicated'); return;
 }
 if(e.key==='Enter' && (e.ctrlKey||e.metaKey)){
  e.preventDefault();
  flashStepItem(1); return;
 }
 if(e.key==='Enter'){
  e.preventDefault();
  const order=['desc','no','l','b','h','direct'];
  const fi=order.indexOf(field);
  if(e.shiftKey){
   if(fi>0) flashFocusCell(ri,order[fi-1]);
   else if(ri>0) flashFocusCell(ri-1,'direct');
   return;
  }
  if(ri===it.meas.length-1 && flashIsBlankRow(it.meas[ri]) && (field==='desc'||field==='direct')){
   flashStepItem(1); return;
  }
  if(field==='direct'){
   it.meas.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
   flashFlushSave(); renderEstFlashMode({row:it.meas.length-1,field:'desc'}); return;
  }
  if(fi>=0 && fi<order.length-1) flashFocusCell(ri,order[fi+1]);
 }
});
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
 const open=inp.style.width==='175px';
 if(open&&!inp.value){inp.style.width='0';inp.style.opacity='0';inp.style.padding='0';}
 else{inp.style.width='175px';inp.style.opacity='1';inp.style.padding='3px 6px';inp.focus();}
};
$('estSearch').onblur=()=>{if(!$('estSearch').value){$('estSearch').style.width='0';$('estSearch').style.opacity='0';$('estSearch').style.padding='0';}};
$('btnEstFilterToggle').onclick=()=>{
 const sel=$('estCompFilter'), show=sel.style.display==='none';
 sel.style.display=show?'inline-block':'none';
 if(show) sel.focus();
};
$('estCompFilter').onchange=()=>{
 const v=$('estCompFilter').value;
 estNavSel=v===''?{mode:'all',mi:-1,si:-1}:{mode:'mc',mi:parseInt(v,10),si:-1};
 renderEstimate();
};
$('btnToggleDescLines').onclick=()=>{estDescLines=estDescLines==='2'?'all':(estDescLines==='all'?'1':'2');syncEstToolbarState();};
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
   if(wrap.classList.contains('qa-always-open')){
    qaTargetCoord=btn.dataset.qsearchBtn;
    setTimeout(()=>inp.focus(),10);
   } else {
    const wasOpen=wrap.classList.contains('open');
    document.querySelectorAll('.qa-search-wrap.open').forEach(w=>{if(w!==wrap)w.classList.remove('open');});
    if(wasOpen&&!inp.value.trim()){wrap.classList.remove('open');closeQaDropdown();}
    else{wrap.classList.add('open');qaTargetCoord=btn.dataset.qsearchBtn;setTimeout(()=>inp.focus(),20);}
   }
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
 let skipped=0, updated=0;
 cks.forEach(c=>{
  const[mi,si,ii]=c.dataset.ick.split(',').map(Number), it=p.estimate.components[mi]?.subs[si]?.items[ii];
  if(!it||it.isNs)return;
  if(it.rateLocked){skipped++;return;}
  it.rateType=rt;
  if(it.rates&&it.rates[rt]>0){it.baseRate=it.rates[rt];it.rate=calcFinalRate(it);}
  else fetchItemBreakup(it);
  updated++;
 });
 renderAll(); toast(skipped?`Updated ${updated} item(s); skipped ${skipped} locked rate(s)`:`Updated Rate Type to ${rt}`);
};
$('estBulkDel').onclick=()=>{
 const p=curProj(), cks=[...document.querySelectorAll('.est-item-ck:checked')];
 if(!p||!cks.length)return;
 const coords=cks.map(c=>c.dataset.ick.split(',').map(Number)).sort((a,b)=>b[0]-a[0]||b[1]-a[1]||b[2]-a[2]);
 coords.forEach(([mi,si,ii])=>p.estimate.components[mi]?.subs[si]?.items.splice(ii,1));
 renderAll(); toast(`Deleted ${coords.length} item(s)`);
};
window.flashSection=id=>{const el=document.getElementById(id);if(!el)return;el.scrollIntoView({behavior:'smooth',block:'start'});setTimeout(()=>{el.classList.add('item-flash');setTimeout(()=>el.classList.remove('item-flash'),1400);},80);};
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
    source:String(r.Source||'NS Library').trim(),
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
function getNextNsCode(){
 const nums=[];
 const scan=c=>{const m=String(c||'').match(/^NS[-_]?(\d+)$/i);if(m)nums.push(parseInt(m[1],10));};
 (window._nsDbCache||[]).forEach(x=>scan(x.item_no));
 getLocalNsLib().forEach(x=>scan(x.item_no));
 (PROJECTS||[]).forEach(pr=>{
  (pr.estimate?.components||[]).forEach(mc=>(mc.subs||[]).forEach(sc=>(sc.items||[]).forEach(x=>{if(x.isNs)scan(x.code);})));
  (pr.bill?.items||[]).forEach(bi=>{if(bi.isNs)scan(bi.code);});
  (pr.dnit?.items||[]).forEach(di=>{if(di.isNs)scan(di.code);});
 });
 const used=new Set(nums);
 let n=nums.length?Math.max(...nums)+1:1;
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
  if(window.CM_SEARCH){
   const an=window.CM_SEARCH.analyzeQuery(q);
   const hay=(x.item_no||'')+' '+(x.category||'')+' '+(x.source||'')+' '+(x.dept||'')+' '+(x.district||'')+' '+(x.block||'')+' '+(x.brand||'')+' '+(x.createdBy||'')+' '+x.description;
   return window.CM_SEARCH.matchesTokenGroups(hay,an.tokenGroups);
  }
  const ts=terms.length?terms:[q];
  const hay=((x.item_no||'')+' '+(x.category||'')+' '+(x.source||'')+' '+(x.dept||'')+' '+(x.district||'')+' '+(x.block||'')+' '+(x.brand||'')+' '+(x.createdBy||'')+' '+x.description).toLowerCase();
  return ts.every(t=>hay.includes(t.toLowerCase()));
 });
}
async function fetchItemBreakup(it, silent=true){
 if(!it||it.isNs||it._breakupLoaded||it._breakupAttempted||it._breakupInFlight||!sbClient||!sbSession?.user) return false;
 it._breakupInFlight=true;
 try{
  const {data,error}=await sbClient.rpc('get_hsr_item_breakup',{p_item_no:it.code,p_source:it.source||'HSR 2021'});
  if(error) return false;
  if(!Array.isArray(data)||!data[0]){it._breakupAttempted=true;return false;}
  const row=data[0]; it.rates=it.rates||{};
  if(+row.labour>0)it.rates['Labour Rate']=+row.labour;
  if(+row.material>0)it.rates['Material Rate']=+row.material;
  if(+row.machinery>0)it.rates['Machinery Rate']=+row.machinery;
  it._breakupLoaded=true;
  if(!it.rateLocked && it.rates[it.rateType]>0){it.baseRate=it.rates[it.rateType];it.rate=calcFinalRate(it);}
  renderEstimate(); return true;
 }catch(_){if(!silent)toast('Could not load breakup rates');return false;}
 finally{it._breakupInFlight=false;}
}
async function quickLookupItem(codeRaw){
 const code=codeRaw.trim(); if(!code)return null;
 if(/^ns$/i.test(code)) return 'OPEN_NS_PICKER';
 if(/^p?ns[-_\s]?\d+/i.test(code)){
  const nsMatches=await searchNsDatabase(code);
  const exact=nsMatches.find(x=>String(x.item_no).toLowerCase()===code.toLowerCase())||nsMatches[0];
  if(exact) return {id:'it_'+Date.now()+'_'+Math.random(),code:exact.item_no,source:exact.source||'NS Rate',isNs:true,desc:exact.description,unit:exact.unit,rates:{'NS Rate':exact.rate},rateType:'NS Rate',baseRate:exact.rate,factor:1,premPct:0,rate:exact.rate,date:exact.date||'',unitSys:curProj()?.estimate?.defaultUnitSys||PREFS.deUnit||'metric',meas:[]};
  return null;
 }
 let found=null;
 if(sbClient){
  try{
   let pool=[];
   if(window.CM_SEARCH){
    const res=await window.CM_SEARCH.searchHsrSmart(sbClient,{query:code,maxPages:1});
    pool=Array.isArray(res?.rows)?res.rows:[];
   }else{
    const chapMatch=code.match(/^(\d+)\./), chapArr=chapMatch?[chapMatch[1]]:null;
    const{data}=await sbClient.rpc('search_hsr_public_v2',{p_query:code,p_chapters:chapArr,p_sources:null,p_page:1});
    pool=Array.isArray(data)?data:[];
   }
   if(pool.length){
    const exact=pool.filter(x=>String(x.item_no||'').trim().toLowerCase()===code.toLowerCase());
    const usePool=exact.length?exact:pool;
    usePool.sort((a,b)=>{
     if(!exact.length && window.CM_SEARCH) return window.CM_SEARCH.compareHsrSmart(a,b,code);
     return getSourcePriority(b.source)-getSourcePriority(a.source);
    });
    found=usePool[0];
   }
  }catch(_){}
 }
 if(!found)return null;
 const rates=extractHsrRates(found), tmp={code:found.item_no,rates,isNs:false};
 const rtType=pickDefaultRateType(tmp), rt=rates[rtType]??getHsrRate(found);
 const fac=+(found.factor_instr??1)||1, prm=+(found.premium_pct??0)||0;
 const fRate=calcFinalRate({baseRate:rt,factor:fac,premPct:prm});
 const itObj={id:'it_'+Date.now()+'_'+Math.random(),code:found.item_no,source:found.source||'HSR 2021',isNs:false,desc:found.description,unit:found.unit,rates,rateType:rtType,baseRate:rt,factor:fac,premPct:prm,rate:fRate,unitSys:curProj()?.estimate?.defaultUnitSys||PREFS.deUnit||'metric',meas:[]};
 fetchItemBreakup(itObj);
 return itObj;
}
// Searchable Dropdown Helper (Site-Wide Consistent, Keyboard-Friendly)
let ssDocClickBound=false;
function closeAllSsMenus(except=null){
 document.querySelectorAll('.ss-menu').forEach(m=>{
  if(m._ownerSel && !m._ownerSel.isConnected){ m.remove(); return; }
  if(m!==except && m.classList.contains('open')){
   m.classList.remove('open');
   m._ownerWrap?.classList.remove('open');
  }
 });
}
function syncSsSplitClass(sel, wrap){
 if(!wrap) return;
 if(sel.classList.contains('rce-split-sel')){
  wrap.classList.add('rce-split-wrap');
  wrap.classList.toggle('is-sep',sel.value==='balance');
  wrap.classList.toggle('is-civ',sel.value!=='balance');
 }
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
  const menu=document.createElement('div'); menu.className='ss-menu'; menu.tabIndex=-1;
  menu.innerHTML='<input class="ss-search" placeholder="Type to search..."><div class="ss-list"></div>';
  wrap.appendChild(btn);
  document.body.appendChild(menu);
  menu._ownerSel=sel; menu._ownerWrap=wrap;
  sel._ssWrap=wrap; sel._ssBtn=btn; sel._ssMenu=menu;
  const searchInp=menu.querySelector('.ss-search'); let hiIdx=-1;
  const openMenu=(initChar='')=>{
   closeAllSsMenus(menu);
   const optCnt=sel.options.length;
   const isCompact=optCnt<=5;
   searchInp.style.display=isCompact?'none':'block';
   const maxCap=Math.min(480,window.innerWidth-16);
   const r=btn.getBoundingClientRect(), spaceBelow=window.innerHeight-r.bottom;
   const mw=Math.min(Math.max(r.width,isCompact?128:240),maxCap);
   menu.style.minWidth=mw+'px';
   menu.style.maxWidth=maxCap+'px';
   menu.style.left=Math.max(8,Math.min(r.left,window.innerWidth-mw-8))+'px';
   const estH=isCompact?Math.min(optCnt*36+12,240):260;
   if(spaceBelow<estH&&r.top>estH){menu.style.top='auto';menu.style.bottom=(window.innerHeight-r.top+4)+'px';}
   else{menu.style.bottom='auto';menu.style.top=(r.bottom+4)+'px';}
   menu.classList.add('open'); wrap.classList.add('open');
   searchInp.value=isCompact?'':initChar; hiIdx=-1; renderSsOpts(isCompact?'':initChar);
   setTimeout(()=>{if(isCompact) menu.focus(); else searchInp.focus();},10);
  };
  const handleMenuNav=e=>{
   const opts=[...menu.querySelectorAll('.ss-opt')];
   if(e.key==='ArrowDown'){e.preventDefault();hiIdx=Math.min(hiIdx+1,opts.length-1);opts.forEach((o,i)=>o.classList.toggle('hi',i===hiIdx));if(opts[hiIdx])opts[hiIdx].scrollIntoView({block:'nearest'});}
   else if(e.key==='ArrowUp'){e.preventDefault();hiIdx=Math.max(hiIdx-1,0);opts.forEach((o,i)=>o.classList.toggle('hi',i===hiIdx));if(opts[hiIdx])opts[hiIdx].scrollIntoView({block:'nearest'});}
   else if(e.key==='Enter'){e.preventDefault();const target=opts[hiIdx>=0?hiIdx:0];if(target)target.click();}
   else if(e.key==='Escape'||e.key==='Tab'){closeAllSsMenus();if(e.key==='Escape'){e.preventDefault();btn.focus();}}
  };
  btn.onclick=e=>{e.preventDefault();e.stopPropagation(); if(sel.disabled)return; if(menu.classList.contains('open'))closeAllSsMenus(); else openMenu('');};
  btn.onkeydown=e=>{
   if(sel.disabled)return;
   if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Enter'||e.key===' '){e.preventDefault();openMenu('');}
   else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&sel.options.length>5){e.preventDefault();openMenu(e.key);}
  };
  searchInp.oninput=e=>{hiIdx=-1;renderSsOpts(e.target.value);};
  searchInp.onkeydown=handleMenuNav;
  menu.onkeydown=e=>{if(e.target!==searchInp) handleMenuNav(e);};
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
  list.querySelectorAll('.ss-opt').forEach(d=>d.onclick=e=>{
   e.preventDefault(); e.stopPropagation();
   sel.value=d.dataset.ssval; sel.dispatchEvent(new Event('change',{bubbles:true}));
   sel.dispatchEvent(new Event('input',{bubbles:true}));
   const txt=sel.options[sel.selectedIndex]?.textContent||'Select...';
   sel._ssBtn.textContent=txt; sel._ssBtn.title=txt;
   syncSsSplitClass(sel, sel._ssWrap);
   closeAllSsMenus(); sel._ssBtn.focus();
  });
 }
 syncSsSplitClass(sel, wrap);
 const txt=sel.options[sel.selectedIndex]?.textContent||'Select...';
 sel._ssBtn.textContent=txt; sel._ssBtn.title=sel.disabled?(sel.title||txt):txt;
 sel._ssBtn.disabled=!!sel.disabled;
 sel._ssBtn.style.opacity=sel.disabled?'0.65':'1';
 sel._ssBtn.style.cursor=sel.disabled?'not-allowed':'pointer';
}
function syncSearchableSelect(sel){
 if(!sel||sel.dataset.native==='1')return;
 if(!sel._ssWrap) upgradeSearchableSelect(sel);
 syncSsSplitClass(sel, sel._ssWrap);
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
$('btnOpenDeCharges')?.addEventListener('click',()=>$('deChargesModal')?.classList.add('open'));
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
    return csvCell(txt);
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
 let title=$('rptTitle').textContent, bodyHtml=$('rptBody').innerHTML, opts={};
 const rTab=$('resRptTabs')?.querySelector('button.on')?.dataset.rtab;
 if(rTab==='analysis'){title='Resource Analysis';bodyHtml=$('rtab-analysis')?.innerHTML||bodyHtml;}
 else if(rTab==='abstract'){title='Resource Abstract';bodyHtml=$('rtab-abstract')?.innerHTML||bodyHtml;}
 else if(rTab==='justification'){title='Market Rate Justification Statement';bodyHtml=$('rtab-justification')?.innerHTML||bodyHtml;opts={hideSigs:!_resJustOpts.incSigs};}
 printDocument(title, bodyHtml, 'portrait', opts);
}
$('btnRptPrint').onclick=printReportHelper;
 let ACTIVE_REP_TAB='overview', ACTIVE_REP_SCOPE='estimate', REP_BILL_RES_MODE='present';
function getReportScopes(p){
 const out=[
  {key:'rce',label:'Rough Cost (PAR)',kind:'rce'},
  {key:'estimate',label:'Detailed Estimate',kind:'estimate'}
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
 if(tab==='rce' && !scopeKey) scopeKey='rce';
 if(scopeKey) ACTIVE_REP_SCOPE=scopeKey;
 ACTIVE_REP_TAB=tab;
 switchView('reports');
};
function buildDoqHtml(p, hideZ=false, incEi=true, incBbs=true, incCalc=true){
 const e=calcEst(p), rows=[]; let sr=1;
 const _axCode=m=>{if(!_isLinkedToolRow(m)||typeof window.getAnnexureCodeForTool!=='function')return '';const t=typeof window.mapLegacyToolId==='function'?window.mapLegacyToolId(m):'';return window.getAnnexureCodeForTool(t)||'';};
 p.estimate.components.forEach(mc=>{
  const mcRows=[];
  mc.subs.forEach(sc=>{
   const scRows=[];
   sc.items.forEach(it=>{
    const q=itemQty(it,e.qMap), rt=getItemRateType(it);
    if(hideZ && Math.abs(q)<1e-9){sr++;return;}
    const itRefs=[...new Set((it.meas||[]).map(_axCode).filter(Boolean))];
    const itRefBadges=itRefs.map(c=>` <span class="doq-annex-ref">[Ref: ${esc(c)}]</span>`).join('');
    scRows.push(`<tr class="doq-item-row"><td class="c">${sr++}</td><td>${esc(it.code)}</td><td>${esc(rt)}</td><td colspan="6">${esc(it.desc)}${itRefBadges}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit)}</td></tr>`);
    (it.meas||[]).forEach(m=>{
     const mDesc=m.linkId?(`${m.desc||'Linked Qty'}${m.note?' — '+m.note:''}`):(m.desc||'—');
     const mL=m.linkId?((e.qMap[m.linkId]!=null)?e.qMap[m.linkId]:m.l):m.l;
     const mNo=m.linkId?fmtM3((m.linkPct??100)/100):fmtM3(m.no);
     const ax=_axCode(m);
     const axTag=ax?` <span class="doq-annex-ref">[Ref: ${esc(ax)}]</span>`:'';
     scRows.push(`<tr><td></td><td></td><td></td><td>↳ ${esc(mDesc)}${axTag}</td><td class="r mono">${mNo}</td><td class="r mono">${fmtM3(mL)}</td><td class="r mono">${fmtM3(m.b)}</td><td class="r mono">${fmtM3(m.h)}</td><td class="r mono">${fmtM3(m.direct)}</td><td class="r mono">${f3(rowMeasQty(m,it.unitSys||'metric',e.qMap,it.unit||''))}</td><td></td></tr>`);
    });
   });
   if(scRows.length) mcRows.push(`<tr class="doq-sc-row"><td colspan="11">Sub-Component: ${esc(sc.name)}</td></tr>`,...scRows);
  });
  if(mcRows.length) rows.push(`<tr class="tot"><td colspan="11">MAIN COMPONENT: ${esc(mc.name.toUpperCase())}</td></tr>`,...mcRows);
 });
 const eiSec=(incEi&&hasEiAnnexureData(p))?`<section class="cm-page-landscape cm-page-break"><h3 style="margin:0 0 8px; color:var(--primary); font-size:14px;">Annex-B: Electrical Installation (EI) Fixture Schedule</h3>${buildEiAnnexureHtml(p)}</section>`:'';
 const bbsSec=(incBbs&&typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p))?`<section class="cm-page-landscape cm-page-break"><h3 style="margin:0 0 8px; color:var(--primary); font-size:14px;">Annex-A: IS 2502 Bar Bending Schedule (Steel BBS)</h3>${buildBbsAnnexureHtml(p)}</section>`:'';
 const calcSec=(incCalc&&typeof window.buildActiveCalcAnnexuresForDoq==='function')?window.buildActiveCalcAnnexuresForDoq(p,{key:'estimate',label:'Detailed Estimate',kind:'estimate'}):'';
 return `<table class="std"><thead><tr><th style="width:40px;">S.No</th><th style="width:64px;">Item No</th><th style="width:76px;">Rate Type</th><th style="min-width:260px;">Description</th><th class="r" style="width:54px;">No.</th><th class="r" style="width:58px;">L</th><th class="r" style="width:54px;">B</th><th class="r" style="width:54px;">H</th><th class="r" style="width:72px;">Direct Qty</th><th class="r" style="width:76px;">Total Qty</th><th style="width:46px;">Unit</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="11" class="c mu">No items</td></tr>'}</tbody></table>${eiSec}${bbsSec}${calcSec}`;
}
function buildAocData(p, hideZ=false){
 const e=calcEst(p), rows=[]; let sr=1;
 p.estimate.components.forEach(mc=>{
  const mcRows=[];
  mc.subs.forEach(sc=>{
   const scRows=[];
   sc.items.forEach(it=>{
    const q=itemQty(it,e.qMap), rt=getItemRateType(it), br=getItemBaseRate(it), fac=+(it.factor??1), prem=Math.round(+(it.premPct??0)), fr=calcFinalRate(it), amt=r2(q*fr);
    if(hideZ && Math.abs(q)<1e-9){sr++;return;}
    const rateBreak=it.isNs?'':`<div class="mu mono" style="font-size:10px;white-space:nowrap;">₹${f2(br)} × ${fac.toFixed(3)} + ${prem}%</div>`;
    scRows.push(`<tr><td class="c">${sr++}</td><td><b>${esc(it.code)}</b></td><td class="mu" style="font-size:11px;">${esc(it.source||'HSR')}</td><td style="line-height:1.38;">${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit)}</td><td style="font-size:11.5px;">${esc(rt)}</td><td class="r mono"><b>₹${f2(fr)}</b>${rateBreak}</td><td class="r mono"><b>₹${f2(amt)}</b></td></tr>`);
   });
   if(scRows.length) mcRows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="9">Sub-Component: ${esc(sc.name)}</td></tr>`,...scRows);
  });
  if(mcRows.length) rows.push(`<tr class="tot"><td colspan="9">MAIN COMPONENT: ${esc(mc.name.toUpperCase())}</td></tr>`,...mcRows);
 });
 const absHtml=`<table class="std" style="margin-top:14px;"><tbody>${e.T.map(t=>`<tr class="${t[2]||''}"><td>${esc(t[0])}</td><td class="r mono">₹${f2(t[1])}</td></tr>`).join('')}</tbody></table>`;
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
let rcePrevOpts={incCond:true,incDoq:true,incRules:false};
window.toggleRcePrevOpt=(k,val)=>{rcePrevOpts[k]=!!val;renderReportsView();};
function buildRcePreviewHtml(p){
 const title='Rough Cost Estimate (Plinth Area Rates)';
 const hdrHtml=buildOfficialPrintHeaderHtml(p,title);
 const rev=isProjectSigReversed(p);
 const sigs=getOrderedProjectSigs(p,title);
 const bodyHtml=buildRceDocumentHtml(p,{incAbs:true,incCond:rcePrevOpts.incCond,incDoq:rcePrevOpts.incDoq,incRules:rcePrevOpts.incRules,notes:p.rce.printNotes||'',notesMode:rcePrtNotesMode,hideMetaBox:true});
 const sigInputs=sigs.map(s=>`<div class="ps-sig-slot"><input type="text" class="ps-sig-inp" value="${esc(s.label)}" oninput="updateProjectSig(${s.idx},this.value)" placeholder="Designation (blank to hide)" title="Click to edit signature designation"></div>`).join('');
 return `<div class="rce-preview-desk">
  <div class="rce-preview-bar">
   <div class="bar" style="gap:8px;flex-wrap:wrap;">
    <span class="pill pill-blue" style="font-weight:700;font-size:11px;"><span class="material-icons" style="font-size:13px;vertical-align:-2px;margin-right:3px;">description</span>A4 Print Layout Preview</span>
    <span class="mu" style="font-size:11px;"><span class="material-icons" style="font-size:13px;vertical-align:-2px;margin-right:2px;">edit</span>Click designations below to edit</span>
   </div>
   <div class="bar" style="gap:8px;flex-wrap:wrap;">
    <label class="ck" style="padding:2px 7px;font-size:11.5px;background:#f8fafc;"><input type="checkbox" ${rcePrevOpts.incCond?'checked':''} onchange="toggleRcePrevOpt('incCond',this.checked)"> Conditions</label>
    <label class="ck" style="padding:2px 7px;font-size:11.5px;background:#f8fafc;"><input type="checkbox" ${rcePrevOpts.incDoq?'checked':''} onchange="toggleRcePrevOpt('incDoq',this.checked)"> Measurement Sheet (DOQ)</label>
    <label class="ck" style="padding:2px 7px;font-size:11.5px;background:#f8fafc;"><input type="checkbox" ${rcePrevOpts.incRules?'checked':''} onchange="toggleRcePrevOpt('incRules',this.checked)"> Governing Rules</label>
    <button type="button" id="btnPrevSigRev" class="btn ${rev?'btn-soft':'btn-ghost'} btn-sm" style="padding:2px 8px;font-size:11px;" onclick="toggleProjectSigReverse()" title="Swap left-to-right signature order (JE → EE vs EE → JE)"><span class="material-icons" style="font-size:13px;">swap_horiz</span> ${rev?'Order: EE → JE':'Reverse Sigs'}</button>
    <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 8px;font-size:11px;" onclick="saveProjectSigsAsDefault()" title="Save edited signature designations &amp; order as default">Save Sigs Default</button>
   </div>
  </div>
  <div class="rce-print-sheet">
   ${hdrHtml}
   ${bodyHtml}
   <div class="ps-sigs">${sigInputs}</div>
  </div>
 </div>`;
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
 const items=bl.items||[], fbComp=resolveBillFallbackComp(p), estQMap=calcEst(p).qMap;
 const execCnt=items.filter(it=>Math.abs(itemQty(it,estQMap))>1e-9).length;
 const pctDnit=dc.total>0?Math.min(999,Math.round((bc.totAmt/dc.total)*100)):0;
 const compMap=new Map(), itemAmts=[];
 items.forEach((it,idx)=>{
  const {netAmt:amt}=billRowAmounts(it,estQMap);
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
function buildBillScopeDoqHtml(p, sc, hideZ=false, incBbs=true, incCalc=true){
 const items=sc.kind==='dnit'?(p.dnit?.items||[]):(sc.kind==='variation'?(sc.varObj?.items||[]):(sc.billObj?.items||[]));
 const fbComp=resolveBillFallbackComp(p), groups=groupBillEntries(items.map((it,i)=>({it,i})),fbComp);
 const estQMap=calcEst(p).qMap;
 const _axCode=m=>{if(!_isLinkedToolRow(m)||typeof window.getAnnexureCodeForTool!=='function')return '';const t=typeof window.mapLegacyToolId==='function'?window.mapLegacyToolId(m):'';return window.getAnnexureCodeForTool(t)||'';};
 const rows=[];
 groups.forEach(mcGrp=>{
  const mcRows=[];
  mcGrp.subs.forEach(scGrp=>{
   const scRows=[];
   scGrp.entries.forEach(({it,i})=>{
    const q=sc.kind==='dnit'?dnitRowQty(it,estQMap):(sc.kind==='variation'?varRowPropQty(it,estQMap):itemQty(it,estQMap));
    if(hideZ && Math.abs(q)<1e-9) return;
    const itRefs=[...new Set((it.meas||[]).map(_axCode).filter(Boolean))];
    const itRefBadges=itRefs.map(c=>` <span class="doq-annex-ref">[Ref: ${esc(c)}]</span>`).join('');
    scRows.push(`<tr class="doq-item-row"><td class="c">${i+1}</td><td>${esc(it.isNs?(it.code||'NS'):it.code)}</td><td>${esc(it.isNs?'NS Rate':(it.rateType||'Through Rate'))}</td><td colspan="6">${esc(it.desc)}${itRefBadges}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit||'Unit')}</td></tr>`);
    (it.meas||[]).forEach(m=>{
     const mDesc=m.linkId?(`${m.desc||'Linked Qty'}${m.note?' — '+m.note:''}`):(m.desc||'—');
     const mL=m.linkId?((estQMap[m.linkId]!=null)?estQMap[m.linkId]:m.l):m.l;
     const mNo=m.linkId?fmtM3((m.linkPct??100)/100):fmtM3(m.no);
     const ax=_axCode(m);
     const axTag=ax?` <span class="doq-annex-ref">[Ref: ${esc(ax)}]</span>`:'';
     scRows.push(`<tr><td></td><td></td><td></td><td>↳ ${esc(mDesc)}${axTag}</td><td class="r mono">${mNo}</td><td class="r mono">${fmtM3(mL)}</td><td class="r mono">${fmtM3(m.b)}</td><td class="r mono">${fmtM3(m.h)}</td><td class="r mono">${fmtM3(m.direct)}</td><td class="r mono">${f3(rowMeasQty(m,it.unitSys||'metric',estQMap,it.unit||''))}</td><td></td></tr>`);
    });
   });
   if(scRows.length) mcRows.push(`<tr class="doq-sc-row"><td colspan="11">Sub-Component: ${esc(scGrp.sc)}</td></tr>`,...scRows);
  });
  if(mcRows.length) rows.push(`<tr class="tot"><td colspan="11">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`,...mcRows);
 });
 const bbsSec=(sc.kind==='bill'&&incBbs&&typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p,sc.key))
  ?`<section class="cm-page-landscape cm-page-break"><h3 style="margin:0 0 8px; color:var(--primary); font-size:14px;">Annex-A: Steel Bar Bending Schedule (${esc(sc.label)})</h3>${buildBbsAnnexureHtml(p,sc.key)}</section>`:'';
 const calcSec=(incCalc&&typeof window.buildActiveCalcAnnexuresForDoq==='function')?window.buildActiveCalcAnnexuresForDoq(p,sc):'';
 return `<table class="std"><thead><tr><th style="width:40px;">S.No</th><th style="width:68px;">Item No</th><th style="width:80px;">Rate Type</th><th style="min-width:240px;">Description</th><th class="r" style="width:52px;">No.</th><th class="r" style="width:56px;">L</th><th class="r" style="width:52px;">B</th><th class="r" style="width:52px;">H</th><th class="r" style="width:72px;">Direct Qty</th><th class="r" style="width:76px;">Total Qty</th><th style="width:46px;">Unit</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="11" class="c mu">No items in this scope.</td></tr>'}</tbody></table>${bbsSec}${calcSec}`;
}
function buildBillScopeAocHtml(p, sc, hideZ=false){
 const fbComp=resolveBillFallbackComp(p), estQMap=calcEst(p).qMap;
 if(sc.kind==='dnit'){
  const dc=calcDnit(p), groups=groupBillEntries((p.dnit?.items||[]).map((it,i)=>({it,i})),fbComp), rows=[];
  groups.forEach(mcGrp=>{
   rows.push(`<tr class="tot"><td colspan="8">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`);
   mcGrp.subs.forEach(scGrp=>{
    rows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="8">Sub-Component: ${esc(scGrp.sc)}</td></tr>`);
    scGrp.entries.forEach(({it,i})=>{
     const q=dnitRowQty(it,estQMap), amt=r2(q*(+it.rate||0));
     if(hideZ && Math.abs(q)<1e-9) return;
     rows.push(`<tr><td class="c">${i+1}</td><td><b>${esc(it.isNs?(it.code||'NS'):it.code)}</b></td><td>${esc(it.desc)}</td><td class="r mono">${f3(q)}</td><td>${esc(it.unit||'Unit')}</td><td>${esc(it.isNs?'NS Rate':(it.rateType||'Through Rate'))}</td><td class="r mono">₹${f2(it.rate)}</td><td class="r mono"><b>₹${f2(amt)}</b></td></tr>`);
    });
   });
  });
  return `<table class="std"><thead><tr><th>#</th><th>Item No.</th><th>Description</th><th class="r">DNIT Qty</th><th>Unit</th><th>Rate Type</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="8" class="c mu">No DNIT items.</td></tr>'}</tbody></table>
  <table class="std" style="margin-top:12px;"><tbody><tr><td>HSR DNIT Total</td><td class="r mono">₹ ${f2(dc.hsr)}</td></tr><tr><td>@ ${p.dnit?.tenderPct||0}% Tender on HSR</td><td class="r mono">₹ ${f2(dc.tend)}</td></tr><tr><td>NS DNIT Total</td><td class="r mono">₹ ${f2(dc.ns)}</td></tr><tr class="gt"><td>Total Sanctioned DNIT Cost</td><td class="r mono">₹ ${f2(dc.total)}</td></tr></tbody></table>`;
 }
 if(sc.kind==='variation'){
  const vr=sc.varObj, vc=calcVariation(vr,p), groups=groupBillEntries((vr.items||[]).map((it,i)=>({it,i})),fbComp), rows=[];
  groups.forEach(mcGrp=>{
   rows.push(`<tr class="tot"><td colspan="10">MAIN COMPONENT: ${esc(mcGrp.mc.toUpperCase())}</td></tr>`);
   mcGrp.subs.forEach(scGrp=>{
    rows.push(`<tr style="background:#f8fafc;font-weight:600;"><td colspan="10">Sub-Component: ${esc(scGrp.sc)}</td></tr>`);
    scGrp.entries.forEach(({it,i})=>{
     const pv=+it.prevQty||0, pr=varRowPropQty(it,estQMap), dq=r3(pr-pv), rt=+it.rate||0, da=r2(dq*rt);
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
    const {q,pctPay:pay,netAmt:amt}=billRowAmounts(it,estQMap), pv=+it.prevQty||0, up=billRowUptodateQty(it,bl,estQMap);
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
   <button type="button" class="btn btn-soft btn-sm" onclick="openBbsForScope('${escJsAttr(sc.key)}')"><span class="material-icons" style="font-size:14px;">grid_on</span> Edit Steel &amp; BBS for ${esc(sc.label)}</button>
  </div>${buildBbsAnnexureHtml(p,sc.key)}`
  : renderEmptyState({icon:'grid_on',title:`No Steel BBS Recorded for ${sc.label}`,subtitle:`Steel reinforcement quantities vary by R.A. / Final Bill. Open Steel & BBS specifically for ${sc.label} to compute Lumpsum, Basic or IS 2502 BBS.`,ctaLabel:`Open Steel & BBS for ${sc.label}`,ctaOnclick:`openBbsForScope('${escJsAttr(sc.key)}')`});
 const studioPart=typeof buildRegisteredStudioAnnexuresHtml==='function'?buildRegisteredStudioAnnexuresHtml(p,sc):'';
 return bbsPart + (studioPart||'');
}
function buildAnnexuresHtml(p, sc){
 if(typeof window.buildUnifiedAnnexuresHubHtml==='function') return window.buildUnifiedAnnexuresHubHtml(p, sc||{key:'estimate',label:'Detailed Estimate',kind:'estimate'});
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
const DEFAULT_RATE_CAP={enabled:false,mode:'warn',maxPctOverHsr:15,minPctUnderHsr:-30,pwdLowerOfTwo:false};
window.getEffectiveRateCapConfig=(proj=null)=>{
 const p=proj||(typeof curProj==='function'?curProj():null);
 const src=(p?.estimate?.rateCap&&typeof p.estimate.rateCap==='object')?p.estimate.rateCap:(PREFS?.rateCap&&typeof PREFS.rateCap==='object'?PREFS.rateCap:null);
 if(!src) return {...DEFAULT_RATE_CAP};
 return {
  enabled:!!src.enabled,
  mode:src.mode==='cap'?'cap':'warn',
  maxPctOverHsr:Number.isFinite(+src.maxPctOverHsr)?+src.maxPctOverHsr:15,
  minPctUnderHsr:Number.isFinite(+src.minPctUnderHsr)?+src.minPctUnderHsr:-30,
  pwdLowerOfTwo:!!src.pwdLowerOfTwo
 };
};
window.evaluateRateRule=(hsrLocRate,locRate,cfg=null)=>{
 const c=cfg||DEFAULT_RATE_CAP;
 const lr=+locRate||0, hr=+hsrLocRate||0;
 if(!c||!c.enabled||hr<=0) return {effRate:lr,isCapped:false,isWarnHigh:false,isWarnLow:false,capLimitRate:hr,badgeText:'',ruleLabel:''};
 const pct=((lr-hr)/hr)*100;
 if(c.mode==='cap'){
  const capPct=c.pwdLowerOfTwo?0:(+c.maxPctOverHsr||0);
  const capLimit=hr*(1+capPct/100);
  const isCapped=lr>capLimit+0.005;
  const ruleLabel=c.pwdLowerOfTwo?'PWD Lower-of-Two (0%)':`Cap HSR +${capPct}%`;
  return {effRate:isCapped?capLimit:lr,isCapped,isWarnHigh:false,isWarnLow:false,capLimitRate:capLimit,badgeText:isCapped?`Capped (entered ₹${f2(lr)})`:'',ruleLabel};
 }
 const hi=Number.isFinite(+c.maxPctOverHsr)?+c.maxPctOverHsr:15;
 const lo=Number.isFinite(+c.minPctUnderHsr)?+c.minPctUnderHsr:-30;
 const isWarnHigh=pct>hi+0.05;
 const isWarnLow=pct<lo-0.05;
 return {
  effRate:lr,isCapped:false,isWarnHigh,isWarnLow,capLimitRate:hr*(1+hi/100),
  badgeText:isWarnHigh?`Above +${hi}% limit`:(isWarnLow?`Below ${lo}% sanity`:''),
  ruleLabel:`Warn > +${hi}% / < ${lo}%`
 };
};
let _rcOnApplied=null, _rcScope='project', _rcMode='warn';
window.openRateRulesModal=(opts={})=>{
 _rcOnApplied=opts.onApplied||null;
 const p=typeof curProj==='function'?curProj():null;
 const hasProj=!!p?.estimate;
 _rcScope=(hasProj&&p.estimate.rateCap)?'project':(hasProj?'project':'global');
 const syncFields=()=>{
  const src=_rcScope==='project'&&hasProj?(p.estimate.rateCap||PREFS?.rateCap||DEFAULT_RATE_CAP):(PREFS?.rateCap||DEFAULT_RATE_CAP);
  const en=!!src.enabled;
  _rcMode=src.mode==='cap'?'cap':'warn';
  if($('rcEnabled')) $('rcEnabled').checked=en;
  if($('rcPwdLower')) $('rcPwdLower').checked=!!src.pwdLowerOfTwo;
  if($('rcMaxPct')) $('rcMaxPct').value=Number.isFinite(+src.maxPctOverHsr)?+src.maxPctOverHsr:15;
  if($('rcMinPct')) $('rcMinPct').value=Number.isFinite(+src.minPctUnderHsr)?+src.minPctUnderHsr:-30;
  if($('rcScopeRow')) $('rcScopeRow').style.display=hasProj?'flex':'none';
  $('rcScopeToggle')?.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.rcscope===_rcScope));
  $('rcModeToggle')?.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.rcmode===_rcMode));
  if($('rcOptBody')) $('rcOptBody').style.display=en?'grid':'none';
  if($('rcPwdPresetWrap')) $('rcPwdPresetWrap').style.display=_rcMode==='cap'?'flex':'none';
  if($('rcMinWrap')) $('rcMinWrap').style.display=_rcMode==='warn'?'flex':'none';
  if($('rcMaxPct')) $('rcMaxPct').disabled=(_rcMode==='cap'&&!!$('rcPwdLower')?.checked);
 };
 if(!window._rcModalBound){
  window._rcModalBound=true;
  const updUi=()=>{
   const en=!!$('rcEnabled')?.checked;
   if($('rcOptBody')) $('rcOptBody').style.display=en?'grid':'none';
   if($('rcPwdPresetWrap')) $('rcPwdPresetWrap').style.display=_rcMode==='cap'?'flex':'none';
   if($('rcMinWrap')) $('rcMinWrap').style.display=_rcMode==='warn'?'flex':'none';
   if($('rcMaxPct')) $('rcMaxPct').disabled=(_rcMode==='cap'&&!!$('rcPwdLower')?.checked);
  };
  $('rcScopeToggle')?.addEventListener('click',e=>{const b=e.target.closest('[data-rcscope]');if(!b)return;_rcScope=b.dataset.rcscope;syncFields();});
  $('rcModeToggle')?.addEventListener('click',e=>{const b=e.target.closest('[data-rcmode]');if(!b)return;_rcMode=b.dataset.rcmode;$('rcModeToggle').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));updUi();});
  $('rcEnabled')?.addEventListener('change',updUi);
  $('rcPwdLower')?.addEventListener('change',updUi);
  const saveCfg=cfg=>{
   const curP=typeof curProj==='function'?curProj():null;
   if(_rcScope==='project'&&curP?.estimate){
    if(cfg.enabled) curP.estimate.rateCap={...cfg};
    else delete curP.estimate.rateCap;
    if(typeof saveProjectsLocal==='function') saveProjectsLocal();
   } else {
    PREFS=PREFS||{};
    PREFS.rateCap={...cfg};
    if(curP?.estimate?.rateCap&&!cfg.enabled) delete curP.estimate.rateCap;
    if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();
   }
   const eff=window.getEffectiveRateCapConfig(curP);
   if($('lrRuleDot')) $('lrRuleDot').style.display=eff.enabled?'inline-block':'none';
   if($('absRuleDot')) $('absRuleDot').style.display=eff.enabled?'inline-block':'none';
   $('rateCapModal')?.classList.remove('open');
   toast(cfg.enabled?`Rate rule enabled (${cfg.mode==='cap'?(cfg.pwdLowerOfTwo?'PWD Lower-of-Two':`Cap +${cfg.maxPctOverHsr}%`):'Warn Only'})`:'Rate rules turned off');
   if(typeof _rcOnApplied==='function') _rcOnApplied();
  };
  $('btnRcResetOff')?.addEventListener('click',()=>saveCfg({...DEFAULT_RATE_CAP}));
  $('btnRcApply')?.addEventListener('click',()=>{
   saveCfg({
    enabled:!!$('rcEnabled')?.checked,
    mode:_rcMode==='cap'?'cap':'warn',
    maxPctOverHsr:Math.max(0,parseFloat($('rcMaxPct')?.value)||0),
    minPctUnderHsr:Math.min(0,parseFloat($('rcMinPct')?.value)||-30),
    pwdLowerOfTwo:_rcMode==='cap'&&!!$('rcPwdLower')?.checked
   });
  });
 }
 syncFields();
 $('rateCapModal')?.classList.add('open');
};
let _cmResDataCache=null, _cmResDataUid=null;
window.invalidateResourceCatalogCache=()=>{_cmResDataCache=null;_cmResDataUid=null;};
let _resActiveStep='analysis', _resExpandedKeys=new Set(), _resPendingOpen=true, _resStage1Filter='all', _resStage1Search='';
let _resJustOpts={incSigs:true,showSourceDate:false,showHsrCols:true};
const fmtFactor=v=>{const n=+v;return Number.isFinite(n)?n.toFixed(4):'0.0000';};
window._cmFmtFactor=fmtFactor;
const aggregateItemRecs=(recs,resMap)=>{
 const order={Material:0,Labour:1,Machinery:2};
 const map=new Map();
 let seq=0;
 (recs||[]).forEach(rec=>{
  const fac=+(rec?.factor||0);
  if(!(fac>0)) return;
  const rawId=String(rec?.resId||'').trim();
  const nid=rawId.replace(/^HSR[\s:-]*/i,'').trim().toUpperCase()||rawId;
  if(!nid) return;
  const res=(resMap&&typeof resMap.get==='function')?(resMap.get(rawId)||resMap.get(nid)):null;
  const rType=res?.type||'Material';
  if(map.has(nid)){
   map.get(nid).factor+=fac;
  } else {
   map.set(nid,{resId:res?.id||rawId||nid,nid,type:rType,factor:fac,_seq:seq++});
  }
 });
 return [...map.values()].sort((a,b)=>(order[a.type]??3)-(order[b.type]??3)||a._seq-b._seq).map(({_seq,...rest})=>rest);
};
window._cmAggregateItemRecs=aggregateItemRecs;
const RES_UNIT_PRESETS=[
 {label:'Bag 50kg ×20',unit:'Bag 50kg',fac:20,match:/tonne|mt/i},
 {label:'Kg ×1000',unit:'Kg',fac:1000,match:/tonne|mt/i},
 {label:'Kg ×100',unit:'Kg',fac:100,match:/quintal|qtl/i},
 {label:'Cft ×35.315',unit:'Cft',fac:35.315,match:/cum/i},
 {label:'Brass ×0.353',unit:'Brass',fac:0.3531,match:/cum/i},
 {label:'Sqft ×10.764',unit:'Sqft',fac:10.764,match:/sqm/i},
 {label:'Rft ×3.281',unit:'Rft',fac:3.281,match:/rmt|metre|meter/i},
 {label:'1 No. ×1000',unit:'No.',fac:1000,match:/1000/i},
 {label:'1 No. ×100',unit:'No.',fac:100,match:/100\s*no/i}
];
function ensureResPopBackdrop(){
 let bd=document.getElementById('cmResPopBackdrop');
 if(!bd){
  bd=document.createElement('div');
  bd.id='cmResPopBackdrop';
  bd.className='res-pop-backdrop';
  bd.addEventListener('click',()=>closeAllResPopovers());
  document.body.appendChild(bd);
 }
 return bd;
}
function closeAllResPopovers(){
 ['cmResUnitPop','cmResConfirmPop','cmResFlagPop','cmResPrintPop'].forEach(id=>{
  const el=document.getElementById(id);
  if(el) el.remove();
 });
 const bd=document.getElementById('cmResPopBackdrop');
 if(bd) bd.classList.remove('open');
}
function positionResPopover(popEl, anchorEl, width=320){
 const bd=ensureResPopBackdrop();
 if(window.innerWidth<=640){
  popEl.style.width='';
  popEl.style.left='';
  popEl.style.top='';
  popEl.style.bottom='';
  bd.classList.add('open');
  return;
 }
 bd.classList.remove('open');
 popEl.style.width=`${width}px`;
 popEl.style.left='-9999px';
 popEl.style.top='-9999px';
 const r=anchorEl?anchorEl.getBoundingClientRect():{left:window.innerWidth/2-width/2,bottom:120,top:100};
 const pr=popEl.getBoundingClientRect();
 const left=Math.max(10,Math.min(window.innerWidth-width-10,Math.round(r.left)));
 let top=Math.round(r.bottom+6);
 if(top+pr.height>window.innerHeight-10 && r.top-pr.height-6>10){
  top=Math.round(r.top-pr.height-6);
 } else if(top+pr.height>window.innerHeight-10){
  top=Math.max(10,window.innerHeight-pr.height-10);
 }
 popEl.style.left=`${left}px`;
 popEl.style.top=`${top}px`;
 popEl.style.bottom='auto';
}
if(!window._cmResPopBound){
 window._cmResPopBound=true;
 document.addEventListener('click',e=>{
  const activePop=document.querySelector('#cmResUnitPop, #cmResConfirmPop, #cmResFlagPop, #cmResPrintPop');
  if(!activePop) return;
  if(activePop.contains(e.target)) return;
  if(e.target.closest?.('#lrUnitComboDrop')) return;
  if(e.target.closest?.('[data-resunitpop], [data-cresflag], [data-justpop], #btnJustPrintOpts, #btnFillCommRates, #btnApplyLocalRates, #btnCresIncludeAllNs')) return;
  closeAllResPopovers();
 });
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.querySelector('#cmResUnitPop, #cmResConfirmPop, #cmResFlagPop, #cmResPrintPop')){
   closeAllResPopovers();
  }
 });
}
function openResUnitPopover(anchorEl, v, rr, onApply){
 closeAllResPopovers();
 const hsrU=String(v.unit||'Unit');
 const curUnit=String(rr.lUnit||hsrU);
 const curFac=+rr.cFac>0?+rr.cFac:1;
 const presets=RES_UNIT_PRESETS.filter(pr=>pr.match.test(hsrU));
 const pop=document.createElement('div');
 pop.id='cmResUnitPop';
 pop.className='res-pop-card';
 pop.setAttribute('role','dialog');
 pop.setAttribute('aria-label','Purchase Unit and Conversion');
 pop.innerHTML=`<div class="res-pop-hdr">
  <div style="min-width:0;">
   <div style="font-size:12.5px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(v.name)}</div>
   <div class="mu mono" style="font-size:10.5px;">${esc(rr.nid)} · HSR ₹${f2(v.rate)} / ${esc(hsrU)}</div>
  </div>
  <button type="button" class="btn btn-ghost btn-sm" id="rupClose" style="padding:2px 6px;" aria-label="Close">×</button>
 </div>
 <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:9px;">
  <button type="button" class="rl2-conv-chip" data-rupp="${esc(hsrU)}|1">1:1 (${esc(hsrU)})</button>
  ${presets.map(pr=>`<button type="button" class="rl2-conv-chip" data-rupp="${esc(pr.unit)}|${pr.fac}">${esc(pr.label)}</button>`).join('')}
 </div>
 <div style="display:grid;grid-template-columns:1.35fr 0.9fr;gap:8px;margin-bottom:9px;">
  <label class="fld" style="margin:0;">Purchase Unit
   <div class="lr-unit-wrap">
    <input id="rupUnit" data-unit-combo="1" data-hsr-unit="${esc(hsrU)}" data-rescode="${esc(rr.nid)}" data-fac-id="rupFac" autocomplete="off" value="${esc(curUnit)}" placeholder="${esc(hsrU)}">
    <span class="material-icons lr-unit-chev" style="font-size:15px !important;" aria-hidden="true">expand_more</span>
   </div>
  </label>
  <label class="fld" style="margin:0;">Conv. Factor ×
   <input type="number" step="any" inputmode="decimal" class="mono no-spin" id="rupFac" value="${esc(curFac)}" style="text-align:right;">
  </label>
 </div>
 <div class="res-pop-metrics" id="rupPreview"></div>
 <div class="res-pop-foot">
  <button type="button" class="btn btn-ghost btn-sm" id="rupReset">Reset 1:1</button>
  <div style="display:flex;gap:6px;margin-left:auto;">
   <button type="button" class="btn btn-ghost btn-sm" id="rupCancel">Cancel</button>
   <button type="button" class="btn btn-primary btn-sm" id="rupApply">Apply Unit</button>
  </div>
 </div>`;
 document.body.appendChild(pop);
 const updatePrev=()=>{
  const u=String($('rupUnit')?.value||hsrU).trim()||hsrU;
  const f=Math.max(1e-6,parseFloat($('rupFac')?.value)||1);
  const el=$('rupPreview'); if(!el) return;
  el.innerHTML=`<div><span class="mu">Converted Qty</span><b class="mono">${f3(v.totalQty*f)} ${esc(u)}</b></div><div><span class="mu">HSR Equiv.</span><b class="mono">₹${f2(v.rate/f)} / ${esc(u)}</b></div>`;
 };
 updatePrev();
 positionResPopover(pop,anchorEl,332);
 pop.querySelectorAll('[data-rupp]').forEach(b=>b.addEventListener('click',()=>{
  const [u,f]=b.dataset.rupp.split('|');
  if($('rupUnit')) $('rupUnit').value=u;
  if($('rupFac')) $('rupFac').value=f;
  updatePrev();
 }));
 $('rupUnit')?.addEventListener('input',updatePrev);
 $('rupUnit')?.addEventListener('change',updatePrev);
 $('rupFac')?.addEventListener('input',updatePrev);
 $('rupClose')?.addEventListener('click',closeAllResPopovers);
 $('rupCancel')?.addEventListener('click',closeAllResPopovers);
 $('rupReset')?.addEventListener('click',()=>{
  if($('rupUnit')) $('rupUnit').value=hsrU;
  if($('rupFac')) $('rupFac').value='1';
  updatePrev();
 });
 $('rupApply')?.addEventListener('click',()=>{
  const u=String($('rupUnit')?.value||hsrU).trim()||hsrU;
  const f=Math.max(1e-6,parseFloat($('rupFac')?.value)||1);
  closeAllResPopovers();
  onApply?.(u,f);
 });
}
function openResConfirmPopover(anchorEl, opts={}){
 closeAllResPopovers();
 const pop=document.createElement('div');
 pop.id='cmResConfirmPop';
 pop.className='res-pop-card';
 pop.setAttribute('role','dialog');
 pop.setAttribute('aria-label',opts.title||'Confirm Action');
 const metricsHtml=(opts.metrics||[]).length
  ?`<div class="res-pop-metrics">${opts.metrics.map(m=>`<div><span class="mu">${esc(m.label)}</span><b class="mono" style="color:${m.tone==='warn'?'var(--warning)':(m.tone==='ok'?'var(--success)':'var(--text)')};">${esc(m.value)}</b></div>`).join('')}</div>`
  :'';
 pop.innerHTML=`<div class="res-pop-hdr">
  <strong style="font-size:13px;color:var(--text);">${esc(opts.title||'Confirm Action')}</strong>
  <button type="button" class="btn btn-ghost btn-sm" id="rcpClose" style="padding:2px 6px;" aria-label="Close">×</button>
 </div>
 ${opts.subtitle?`<div style="font-size:12px;color:var(--subtext);line-height:1.4;margin-bottom:8px;">${esc(opts.subtitle)}</div>`:''}
 ${metricsHtml}
 ${opts.note?`<div class="res-pop-note">${esc(opts.note)}</div>`:''}
 <div class="res-pop-foot">
  <button type="button" class="btn btn-ghost btn-sm" id="rcpCancel">Cancel</button>
  <button type="button" class="btn ${opts.danger?'btn-danger':'btn-primary'} btn-sm" id="rcpConfirm" style="margin-left:auto;">${esc(opts.confirmLabel||'Confirm')}</button>
 </div>`;
 document.body.appendChild(pop);
 positionResPopover(pop,anchorEl,326);
 $('rcpClose')?.addEventListener('click',closeAllResPopovers);
 $('rcpCancel')?.addEventListener('click',closeAllResPopovers);
 $('rcpConfirm')?.addEventListener('click',async()=>{
  closeAllResPopovers();
  await opts.onConfirm?.();
 });
}
function openResFlagPopover(anchorEl, code, onSubmitted){
 closeAllResPopovers();
 const reasons=[
  'Incorrect material quantity or factor',
  'Incorrect labour or machinery factor',
  'Missing or wrong resource item'
 ];
 const pop=document.createElement('div');
 pop.id='cmResFlagPop';
 pop.className='res-pop-card';
 pop.setAttribute('role','dialog');
 pop.setAttribute('aria-label',`Flag ${code}`);
 pop.innerHTML=`<div class="res-pop-hdr">
  <div style="display:flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:17px;color:var(--danger);">flag</span><strong style="font-size:12.5px;color:var(--text);">Flag Estimate — ${esc(code)}</strong></div>
  <button type="button" class="btn btn-ghost btn-sm" id="rfpClose" style="padding:2px 6px;" aria-label="Close">×</button>
 </div>
 <div style="display:grid;gap:6px;margin-bottom:8px;">
  ${reasons.map((r,i)=>`<label class="res-flag-opt"><input type="radio" name="rfpReason" value="${esc(r)}" ${i===0?'checked':''}><span>${esc(r)}</span></label>`).join('')}
 </div>
 <input type="text" id="rfpNote" placeholder="Optional note (e.g. cement should be 0.40 T)..." style="width:100%;margin-bottom:9px;font-size:12px;">
 <div class="res-pop-foot">
  <button type="button" class="btn btn-ghost btn-sm" id="rfpCancel">Cancel</button>
  <button type="button" class="btn btn-danger btn-sm" id="rfpSubmit" style="margin-left:auto;">Submit Flag</button>
 </div>`;
 document.body.appendChild(pop);
 positionResPopover(pop,anchorEl,326);
 $('rfpClose')?.addEventListener('click',closeAllResPopovers);
 $('rfpCancel')?.addEventListener('click',closeAllResPopovers);
 $('rfpSubmit')?.addEventListener('click',async()=>{
  const picked=pop.querySelector('input[name="rfpReason"]:checked')?.value||reasons[0];
  const note=String($('rfpNote')?.value||'').trim();
  const fullReason=note?`${picked} — ${note}`:picked;
  closeAllResPopovers();
  if(typeof window.flagCommunityHsrFactor==='function'){
   await window.flagCommunityHsrFactor(code,fullReason);
   onSubmitted?.();
  }
 });
}
function openJustPrintOptsPopover(anchorEl, p, onChanged){
 closeAllResPopovers();
 const isRev=isProjectSigReversed(p);
 const pop=document.createElement('div');
 pop.id='cmResPrintPop';
 pop.className='res-pop-card';
 pop.setAttribute('role','dialog');
 pop.setAttribute('aria-label','Print and Sign-Off Settings');
 pop.innerHTML=`<div class="res-pop-hdr">
  <div style="display:flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:17px;color:var(--primary);">tune</span><strong style="font-size:12.5px;color:var(--text);">Print &amp; Sign-Off Settings</strong></div>
  <button type="button" class="btn btn-ghost btn-sm" id="rppClose" style="padding:2px 6px;" aria-label="Close">×</button>
 </div>
 <div style="display:grid;gap:6px;margin-bottom:9px;">
  <label class="res-opt-row"><input type="checkbox" id="rppIncSigs" ${_resJustOpts.incSigs?'checked':''}><span>Include Signatories from Project Details</span></label>
  <label class="res-opt-row"><input type="checkbox" id="rppRevSigs" ${isRev?'checked':''}><span>Reverse Signatory Order (EE → SDE → JE)</span></label>
  <label class="res-opt-row"><input type="checkbox" id="rppSrcDate" ${_resJustOpts.showSourceDate?'checked':''}><span>Show Quote Source &amp; Date Column</span></label>
  <label class="res-opt-row"><input type="checkbox" id="rppHsrCols" ${_resJustOpts.showHsrCols?'checked':''}><span>Show HSR Base Columns (Qty / Rate / Amt)</span></label>
 </div>
 <div class="res-pop-foot">
  <button type="button" class="btn btn-ghost btn-sm" id="rppDone">Done</button>
  <button type="button" class="btn btn-primary btn-sm" id="rppPrint" style="margin-left:auto;"><span class="material-icons" style="font-size:14px;">print</span> Print Official PDF</button>
 </div>`;
 document.body.appendChild(pop);
 positionResPopover(pop,anchorEl,326);
 $('rppClose')?.addEventListener('click',closeAllResPopovers);
 $('rppDone')?.addEventListener('click',closeAllResPopovers);
 $('rppIncSigs')?.addEventListener('change',e=>{ _resJustOpts.incSigs=!!e.target.checked; onChanged?.(); });
 $('rppRevSigs')?.addEventListener('change',e=>{
  if(p){ p.meta=p.meta||{}; p.meta.sigRev=!!e.target.checked; saveProjectsLocal(); syncRcePrtSigRevUI(p); }
  onChanged?.();
 });
 $('rppSrcDate')?.addEventListener('change',e=>{ _resJustOpts.showSourceDate=!!e.target.checked; onChanged?.(); });
 $('rppHsrCols')?.addEventListener('change',e=>{ _resJustOpts.showHsrCols=!!e.target.checked; onChanged?.(); });
 $('rppPrint')?.addEventListener('click',()=>{ closeAllResPopovers(); $('btnRepPrint')?.click(); });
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
 let resData=null, aorSheetsMap=new Map(), commSummaryMap=new Map(), commFactorsMap=new Map();
 const normResId=id=>String(id||'').replace(/^HSR[\s:-]*/i,'').trim().toUpperCase();
 const hsrCodesInScope=[...new Set(items.filter(x=>x?.it&&!x.it.isNs&&x.it.code).map(x=>normResId(x.it.code)).filter(Boolean))];
 const preloadTasks=[
  (async()=>{try{if(typeof window.loadAorHsrDb==='function')aorSheetsMap=await window.loadAorHsrDb();}catch(_){}})(),
  (async()=>{try{if(typeof window.ensureLocalRatesLoaded==='function')await window.ensureLocalRatesLoaded(false);}catch(_){}})(),
  (async()=>{try{if(typeof window.ensureUserFactorsLoaded==='function')await window.ensureUserFactorsLoaded(false);}catch(_){}})(),
  (async()=>{try{if(typeof window.fetchCommunityHsrFactors==='function'&&hsrCodesInScope.length)commFactorsMap=await window.fetchCommunityHsrFactors(hsrCodesInScope);}catch(_){}})(),
  (async()=>{try{if(typeof window.fetchCommunityDistrictSummary==='function')commSummaryMap=await window.fetchCommunityDistrictSummary(p.meta?.district||'',p.meta?.area||PREFS.area||'',p.meta?.dept||PREFS.dept||'');}catch(_){}})()
 ];
 if(sbClient&&sbSession){
  const curUid=sbSession.user?.id||'auth';
  if(_cmResDataCache&&_cmResDataUid===curUid){
   resData=_cmResDataCache;
  } else {
   preloadTasks.push((async()=>{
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
     _cmResDataCache=resData; _cmResDataUid=curUid;
    }catch(_){}
   })());
  }
 }
 await Promise.all(preloadTasks);
 const classifyRes=(id,defType)=>{
  const u=String(id||'').trim().toUpperCase();
  if(/^PM\d*/i.test(u)) return 'Machinery';
  if(/^(LB|JB)\d*/i.test(u)) return 'Labour';
  const dt=String(defType||'').trim();
  if(/machin|plant/i.test(dt)) return 'Machinery';
  if(/labou?r/i.test(dt)) return 'Labour';
  return 'Material';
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
 const userFactorPrefs=(PREFS&&PREFS.userResFactors&&typeof PREFS.userResFactors==='object')?PREFS.userResFactors:{};
 const getResItemKey=it=>String(it?.isNs?('NS|'+(it.code||'NS')+'|'+(it.desc||'').slice(0,48)):(it?.code||'')).toLowerCase();
 const anRows=[], unRows=[], unNsKeys=[], summaryMap=new Map(), customItemMetaMap=new Map(), officialRecsMap=new Map(), itemQtyMetaMap=new Map(); let sr=1, uSr=1;
 let analyzedBaseAmt=0, customDirectAmt=0, pendingUnAmt=0;
 const analyzedMetaList=[];
 const srcCounts={official:0,personal:0,project:0,community:0};
 items.forEach(({it,q})=>{
  if(!q)return;
  const rKey=getResItemKey(it);
  customItemMetaMap.set(rKey,it);
  itemQtyMetaMap.set(rKey,q);
  const codeUp=String(it.code||'').trim().toUpperCase();
  const profKey=it.isNs?rKey.toUpperCase():codeUp;
  const itRt=+calcFinalRate(it)||+it.rate||0;
  const itemBaseAmt=r2(q*itRt);
  let recs=null, isCustom=false, factorSrc='';
  const projCust=p.estimate.customResRecipes[rKey];
  const ufSaved=(typeof window.getUserSavedFactor==='function')?window.getUserSavedFactor(profKey):null;
  const profCust=userFactorPrefs[profKey];
  const hasOfficial=!it.isNs&&typeof window.resolveAorFactorsTree==='function'&&aorSheetsMap instanceof Map&&aorSheetsMap.has(codeUp);
  const commEntry=!it.isNs&&commFactorsMap instanceof Map?(commFactorsMap.get(codeUp)||null):null;
  const commAutoOk=!!(commEntry&&typeof window.isCommunityConsensusAutoEligible==='function'&&window.isCommunityConsensusAutoEligible(commEntry));
  // Capture official breakdown for 1-click "Edit Factors" pre-fill
  if(hasOfficial){
   const offArr=window.resolveAorFactorsTree(codeUp,aorSheetsMap);
   if(Array.isArray(offArr)&&offArr.length){
    offArr.forEach(rr=>{if(!resourceMap.has(rr.resId)) resourceMap.set(rr.resId,{id:rr.resId,name:rr.name||rr.resId,unit:rr.unit||'Unit',rate:+rr.rate||0,type:classifyRes(rr.resId,rr.kind)});});
    officialRecsMap.set(rKey,offArr.map(rr=>{const mr=resourceMap.get(rr.resId);return {resId:rr.resId,name:mr?.name||rr.name||rr.resId,type:mr?.type||rr.kind||'Material',unit:mr?.unit||rr.unit||'Unit',rate:+(mr?.rate??rr.rate??0),factor:+rr.factor||0};}));
   }
  } else if(!it.isNs){
   const legArr=recipeMap.get(String(it.code||'').toLowerCase());
   if(Array.isArray(legArr)&&legArr.length){
    officialRecsMap.set(rKey,legArr.map(rr=>{const mr=resourceMap.get(rr.resId);return {resId:rr.resId,name:mr?.name||rr.resId,type:mr?.type||'Material',unit:mr?.unit||'Unit',rate:+(mr?.rate||0),factor:+rr.factor||0};}));
   }
  }
  // 4-Tier Priority: Tier 0 Project Override > Tier 1 My Factors > Tier 2 Verified Official > Tier 3 Community Estimate (>=2, <2 flags) > DAR
  if(Array.isArray(projCust)&&projCust.length){
   recs=projCust.map((cr,idx)=>{
    const cid=cr.resId||`cust_${rKey}_${idx}`;
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:cr.name,unit:cr.unit||it.unit||'Unit',rate:+cr.rate||0,type:classifyRes(cid,cr.type)});
    return {resId:cid,factor:+cr.factor||0};
   });
   isCustom=true; factorSrc='project';
  } else if(ufSaved?.rows?.length){
   const base=Math.max(1e-6,+ufSaved.base_qty||1);
   recs=ufSaved.rows.filter(r=>!/^hsr/i.test(String(r.kind||''))).map((cr,idx)=>{
    const cid=cr.code||cr.resId||`cust_${rKey}_${idx}`;
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:cr.name||cid,unit:cr.unit||it.unit||'Unit',rate:+cr.rate||0,type:classifyRes(cid,cr.kind||cr.type)});
    return {resId:cid,factor:(+cr.qty||+cr.factor||0)/base};
   });
   isCustom=true; factorSrc='personal';
  } else if(Array.isArray(profCust)&&profCust.length){
   recs=profCust.map((cr,idx)=>{
    const cid=cr.resId||`cust_${rKey}_${idx}`;
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:cr.name,unit:cr.unit||it.unit||'Unit',rate:+cr.rate||0,type:classifyRes(cid,cr.type)});
    return {resId:cid,factor:+cr.factor||0};
   });
   isCustom=true; factorSrc='personal';
  } else if(hasOfficial){
   recs=window.resolveAorFactorsTree(codeUp,aorSheetsMap);
   (recs||[]).forEach(rr=>{
    if(!resourceMap.has(rr.resId)) resourceMap.set(rr.resId,{id:rr.resId,name:rr.name||rr.resId,unit:rr.unit||'Unit',rate:+rr.rate||0,type:classifyRes(rr.resId,rr.kind)});
   });
   factorSrc='official';
  } else if(!it.isNs){
   recs=recipeMap.get(String(it.code||'').toLowerCase());
   if(recs&&recs.length) factorSrc='official';
  }
  if((!recs||!recs.length)&&commAutoOk){
   recs=commEntry.consensus_rows.map((cr,idx)=>{
    const cid=String(cr.code||cr.resId||`comm_${rKey}_${idx}`).toUpperCase();
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:cr.name||cid,unit:cr.unit||it.unit||'Unit',rate:+cr.rate||0,type:classifyRes(cid,cr.kind||cr.type)});
    return {resId:cid,factor:+cr.factor||0};
   });
   factorSrc='community';
  }
  if((!recs||!recs.length)&&it.analysis&&Array.isArray(it.analysis.rows)&&it.analysis.rows.length){
   recs=it.analysis.rows.filter(ar=>String(ar.kind||'').toLowerCase()!=='note').map((ar,idx)=>{
    const cid=ar.code||`dar_${rKey}_${idx}`;
    if(!resourceMap.has(cid)) resourceMap.set(cid,{id:cid,name:ar.name||ar.desc||'Resource',unit:ar.unit||'Unit',rate:+ar.rate||0,type:classifyRes(cid,ar.kind||ar.cat||ar.type||'')});
    return {resId:cid,factor:(+ar.qty||+ar.factor||0)/(+it.analysis.baseQty||1)};
   });
   isCustom=true; factorSrc='dar';
  }
  if(recs&&recs.length){
   const aggRecs=aggregateItemRecs(recs,resourceMap);
   if(aggRecs.length){
    if(isCustom) customDirectAmt+=itemBaseAmt; else analyzedBaseAmt+=itemBaseAmt;
    const filterKey=(factorSrc==='personal'||factorSrc==='project'||factorSrc==='community')?factorSrc:'official';
    srcCounts[filterKey]=(srcCounts[filterKey]||0)+1;
    let mCnt=0,lCnt=0,pCnt=0;
    const grouped={Material:[],Labour:[],Machinery:[]};
    aggRecs.forEach(rec=>{
     const res=resourceMap.get(rec.resId)||resourceMap.get(rec.nid); if(!res)return;
     const req=q*rec.factor;
     const grpKey=res.type==='Machinery'?'Machinery':(res.type==='Labour'?'Labour':'Material');
     if(grpKey==='Machinery') pCnt++; else if(grpKey==='Labour') lCnt++; else mCnt++;
     grouped[grpKey].push({res,rec,req});
     if(!summaryMap.has(res.id))summaryMap.set(res.id,{...res,totalQty:0,items:[]});
     const entry=summaryMap.get(res.id); entry.totalQty+=req;
     entry.items.push({code:it.code,desc:it.desc,itemQty:q,factor:rec.factor,reqQty:req,unit:it.unit});
    });
    const compParts=[];
    if(mCnt) compParts.push(`M:${mCnt}`);
    if(lCnt) compParts.push(`L:${lCnt}`);
    if(pCnt) compParts.push(`P:${pCnt}`);
    const compPill=`<span class="res-comp-pill mono">${compParts.join(' · ')||'0 res'}</span>`;
    const isExp=_resExpandedKeys.has(rKey);
    const srcPill=factorSrc==='personal'
     ?'<span class="pill pill-green" style="font-size:10px;padding:1px 6px;" title="Loaded from My Factors">My Factors</span>'
     :(factorSrc==='project'
      ?'<span class="pill pill-blue" style="font-size:10px;padding:1px 6px;" title="Override for this project only">Project</span>'
      :(factorSrc==='community'
       ?`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;" title="Anonymized consensus from ${commEntry?.contributor_count||2} engineers">Community (${commEntry?.contributor_count||2})</span>`
       :(isCustom
        ?'<span class="pill pill-blue" style="font-size:10px;padding:1px 6px;">Custom</span>'
        :'<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;" title="Verified Official Haryana PWD factors">Verified</span>')));
    const swOff=(isCustom&&(hasOfficial||officialRecsMap.has(rKey)))?`<button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" data-cressofficial="${esc(rKey)}" title="Reset to Verified Official factors">Official</button>`:'';
    const flagBtn=factorSrc==='community'?`<button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;color:var(--danger);" data-cresflag="${esc(codeUp)}" title="Flag inaccurate community estimate">Flag</button>`:'';
    const editLbl=factorSrc==='community'?'Accept & Tweak':'Edit Factors';
    const custAct=`<div class="res-an-acts">${srcPill}${swOff}${flagBtn}<button type="button" class="btn ${isCustom||factorSrc==='community'?'btn-soft':'btn-ghost'} btn-sm" style="padding:1px 7px;font-size:10.5px;" data-creskey="${esc(rKey)}" title="${esc(editLbl)}">${editLbl}</button></div>`;
    const searchTxt=`${it.code||''} ${it.desc||''}`.toLowerCase();
    analyzedMetaList.push({rKey,filterKey,searchTxt});
    anRows.push(`<tr class="res-an-hdr${isExp?' is-open':''}" data-anitem="${esc(rKey)}" data-ansrc="${filterKey}" data-anq="${esc(searchTxt)}"><td class="c mono" data-lbl="S.No">${sr++}</td><td data-lbl="Code"><b class="mono" style="font-size:11.5px;">${esc(it.code)}</b></td><td class="res-an-desc-cell" data-lbl="Item"><div class="res-an-desc-row"><span class="material-icons res-an-chev" aria-hidden="true">chevron_right</span><span class="res-an-desc-1l" title="${esc(it.desc)}">${esc(it.desc)}</span></div></td><td class="r mono" data-lbl="Qty" style="white-space:nowrap;">${f3(q)} <span class="mu" style="font-size:10.5px;">${esc(it.unit)}</span></td><td class="c" data-lbl="Composition">${compPill}</td><td class="r" data-lbl="Source">${custAct}</td></tr>`);
    [['Material','Materials','is-mat'],['Labour','Labour (Skilled & Unskilled)','is-lab'],['Machinery','Plant & Machinery','is-mach']].forEach(([gk,gLbl,gCls])=>{
     const rows=grouped[gk];
     if(!rows.length) return;
     anRows.push(`<tr class="res-an-subgrp-row ${gCls}${isExp?'':' is-collapsed'}" data-parentkey="${esc(rKey)}"><td colspan="6">${gLbl} (${rows.length})</td></tr>`);
     rows.forEach(({res,rec,req})=>{
      anRows.push(`<tr class="res-an-child-row${isExp?'':' is-collapsed'}" data-parentkey="${esc(rKey)}"><td></td><td class="mu mono" style="font-size:10.5px;">${esc(/^cust_|^dar_|^comm_/i.test(res.id)?'':res.id)}</td><td><span class="fe-sub-branch">↳</span>${esc(res.name)}</td><td class="c mu" style="font-size:11px;">${esc(res.unit)}</td><td class="r mono" style="font-size:11.5px;">${fmtFactor(rec.factor)}</td><td class="r mono" style="font-size:11.5px;"><b>${f3(req)}</b></td></tr>`);
     });
    });
    return;
   }
  }
  {
   pendingUnAmt+=itemBaseAmt;
   if(it.isNs) unNsKeys.push(rKey);
   const draftHint=(commEntry&&+commEntry.contributor_count===1)?' · 1 draft':'';
   unRows.push(`<tr><td class="c" data-lbl="S.No">${uSr++}</td><td data-lbl="Item Code"><b>${esc(it.code||'NS')}</b><div class="mu mono" style="font-size:10px;">₹${f2(itRt)}/${esc(it.unit||'Unit')}</div></td><td data-lbl="Description"><div class="res-un-desc-2l" title="${esc(it.desc)}">${esc(it.desc)}</div></td><td data-lbl="Unit">${esc(it.unit)}</td><td class="r mono" data-lbl="Qty">${f3(q)}</td><td data-lbl="Status">${it.isNs?'Non-Scheduled (NS) Item':(sbSession?`Breakdown pending${draftHint}`:'Sign in to load')}</td><td data-lbl="Action" style="white-space:nowrap;"><div class="bar" style="gap:4px;"><button type="button" class="btn btn-soft btn-sm" style="padding:2px 7px;font-size:11px;" data-creskey="${esc(rKey)}" title="Add Material, Labour &amp; Plant &amp; Machinery breakdown">+ Add Factors</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:11px;" data-cresdirect="${esc(rKey)}" title="Include at item's own rate as 1 unit">Treat as Direct</button></div></td></tr>`);
  }
 });
 const mats=[], labs=[], machs=[]; summaryMap.forEach(v=>{(v.type==='Machinery'?machs:(v.type==='Labour'?labs:mats)).push(v);});
 p.estimate.resOverrides=p.estimate.resOverrides||{};
 const getResOv=id=>{const nid=normResId(id);return p.estimate.resOverrides[nid]||p.estimate.resOverrides[id]||null;};
 const resolveResRowRate=v=>{
  const nid=normResId(v.id);
  const ov=getResOv(v.id)||{};
  const c=convMap.get(nid)||convMap.get(v.id)||{localUnit:'',factor:''};
  const libMatch=(typeof window.findBestLocalRate==='function')?window.findBestLocalRate(nid,p.meta):null;
  const commRec=(commSummaryMap instanceof Map)?(commSummaryMap.get(nid)||null):null;
  const hasExplicit=ov&&!ov.cleared&&ov.localRate!==''&&ov.localRate!==null&&ov.localRate!==undefined&&!isNaN(+ov.localRate);
  if(hasExplicit){
   const lUnit=ov.localUnit!==undefined?ov.localUnit:(c.localUnit||'');
   const cFac=ov.factor!==undefined?ov.factor:(c.factor||'');
   const locRate=+ov.localRate;
   const effFac=(+cFac>0)?+cFac:1;
   const hasLibUpdate=!!(libMatch?.rec&&Math.abs(((+libMatch.rec.local_rate||0)*(+libMatch.rec.conv_factor||1))-(locRate*effFac))>=0.01&&String(libMatch.rec.rate_date||'')>=String(ov.rateDate||''));
   const src=ov.source||'manual';
   return {nid,lUnit,cFac,locRate,hasLoc:true,rateDate:ov.rateDate||'',district:ov.district||'',block:ov.block||'',area:ov.area||'',dept:ov.dept||'',brand:ov.brand||'',syncedToLib:!!ov.syncedToLib,source:src,matchTier:src==='auto_lib'?(libMatch?.matchTier||''):'',hasLibUpdate,libMatch,commRec};
  }
  if(!ov.cleared&&libMatch?.rec){
   const r=libMatch.rec;
   return {nid,lUnit:r.local_unit||v.unit||'',cFac:+r.conv_factor>0?+r.conv_factor:1,locRate:+r.local_rate||0,hasLoc:true,rateDate:String(r.rate_date||'').slice(0,10),district:r.district||'',block:r.block_tehsil||'',area:r.area_type||'',dept:r.dept||'',brand:r.brand_source||'',syncedToLib:true,source:'auto_lib',matchTier:libMatch.matchTier,hasLibUpdate:false,libMatch,commRec};
  }
  return {nid,lUnit:ov.localUnit!==undefined?ov.localUnit:(c.localUnit||''),cFac:ov.factor!==undefined?ov.factor:(c.factor||''),locRate:'',hasLoc:false,rateDate:'',district:'',block:'',area:'',dept:'',brand:'',syncedToLib:false,source:'none',matchTier:'',hasLibUpdate:false,libMatch,commRec};
 };
 const buildResInfoPop=(title,rows)=>`<div class="res-info-pop" role="tooltip"><div style="margin-bottom:4px;"><b>${esc(title)}</b></div>${rows.filter(x=>x[1]).map(([k,val])=>`<div class="rip-row"><span class="rip-lbl">${esc(k)}</span><span class="rip-val">${esc(val)}</span></div>`).join('')}</div>`;
 let resSaveBarDismissed=false, resSaveDrawerOpen=false, justDirty=false;
 const rateCapCfg=window.getEffectiveRateCapConfig(p);
 const computeAbsRowMetrics=v=>{
  const rr=resolveResRowRate(v);
  const {nid,lUnit,cFac,locRate,hasLoc,rateDate,district,block,area,dept,brand,syncedToLib,source,matchTier,hasLibUpdate,libMatch,commRec}=rr;
  const isStdCode=!(nid.startsWith('CUST_')||nid.startsWith('DAR_'));
  const hsrAmt=Math.round(v.totalQty*v.rate);
  const convQty=cFac?v.totalQty*(+cFac):v.totalQty;
  const hsrLocRate=cFac?(v.rate/(+cFac)):v.rate;
  const ruleRes=hasLoc?window.evaluateRateRule(hsrLocRate,+locRate,rateCapCfg):{effRate:hsrLocRate,isCapped:false,isWarnHigh:false,isWarnLow:false,badgeText:'',ruleLabel:''};
  const isCapped=!!ruleRes.isCapped;
  const effRate=hasLoc?ruleRes.effRate:hsrLocRate;
  const finAmt=Math.round(convQty*effRate);
  const saved=hsrAmt-finAmt;
  const pctDiff=(hasLoc&&hsrLocRate>0)?(((+locRate-hsrLocRate)/hsrLocRate)*100):0;
  const diffBadge=(hasLoc&&Math.abs(pctDiff)>=0.1)?`<div style="font-size:10px;font-weight:700;color:${pctDiff>0?'var(--danger)':'var(--success)'};">${pctDiff>0?'↑':'↓'} ${Math.abs(pctDiff).toFixed(1)}%</div>`:'';
  const warnTag=(ruleRes.isWarnHigh||ruleRes.isWarnLow)?`<div style="font-size:9.5px;font-weight:700;color:var(--warning);margin-top:1px;">${esc(ruleRes.badgeText)}</div>`:'';
  const fi=(rateDate&&typeof window.getRateFreshnessInfo==='function')?window.getRateFreshnessInfo(rateDate):null;
  const freshBadge=(fi&&fi.tier!=='fresh')?`<div style="margin-top:2px;"><span class="pill ${fi.pillCls}" style="font-size:9px;padding:0 5px;" title="Quoted ${esc(rateDate)}">${esc(fi.label)}</span></div>`:'';
  const popRows=[
   ['Location',[district,block].filter(Boolean).join(' · ')||'—'],
   ['Area',area?(area==='urban'?'Urban':'Rural'):''],
   ['Department',dept||''],
   ['Brand / Source',brand||''],
   ['Quoted Date',rateDate?`${rateDate} (${fi?.label||'—'})`:'']
  ];
  const mapIconBtn=isStdCode?`<button type="button" class="res-map-btn" data-resmap="${esc(nid)}" title="Compare ${esc(nid)} across Haryana districts"><span class="material-icons" style="font-size:13px;">map</span></button>`:'';
  let srcBadges='';
  if(source==='auto_lib'){
   const cls=matchTier==='other_district'?'is-auto-other':'is-auto';
   const tLbl=matchTier==='exact_block'?'My Saved Rate (Exact Match)':(matchTier==='exact_area_dept'?'My Saved Rate (District · Area · Dept)':(matchTier==='exact_district'?'My Saved Rate (Same District)':'Saved Rate (Nearest District)'));
   srcBadges=`<div class="res-src-row"><span class="res-info-wrap"><span class="res-src-pill ${cls}" tabindex="0">Auto · ${esc(district||'Lib')}</span>${buildResInfoPop(tLbl,popRows)}</span><button type="button" class="res-clr-btn" data-resclear="${esc(nid)}" title="Ignore library rate for this project (revert to HSR)">×</button></div>`;
  } else if(source==='local_lib'){
   srcBadges=`<div class="res-src-row"><span class="res-info-wrap"><span class="res-src-pill is-lib" tabindex="0">Lib · ${esc(district||'Saved')}</span>${buildResInfoPop('Saved in Local Rates Library',popRows)}</span><button type="button" class="res-clr-btn" data-resclear="${esc(nid)}" title="Clear override (revert to HSR)">×</button></div>`;
  } else if(source==='community'){
   srcBadges=`<div class="res-src-row"><span class="res-info-wrap"><span class="res-src-pill is-comm" tabindex="0">Comm · ${esc(district||'Avg')}</span>${buildResInfoPop('Anonymized Community Average',popRows)}</span>${mapIconBtn}<button type="button" class="res-clr-btn" data-resclear="${esc(nid)}" title="Clear community rate">×</button></div>`;
  } else if(source==='manual'&&!syncedToLib&&isStdCode&&+locRate>0){
   srcBadges=`<div class="res-src-row"><button type="button" class="res-comm-chip is-upd" data-ressaveone="${esc(nid)}" title="Save this rate to your Local Library without leaving this page">Save to Lib</button><button type="button" class="res-clr-btn" data-resclear="${esc(nid)}" title="Revert to HSR">×</button></div>`;
  } else if(source==='none'){
   const expPill=libMatch?.hasExpiredOnly?`<span class="res-src-pill is-exp" title="Saved rate in Local Rates Library is expired (>1 yr)">Expired &gt;1y</span>`:'';
   const commBtn=commRec?`<button type="button" class="res-comm-chip" data-rescomm="${esc(nid)}" title="${esc(commRec.matchDetail||commRec.scopeLabel)} (${commRec.sample_count} sample${commRec.sample_count===1?'':'s'})">${esc(commRec.scopeLabel)} ₹${f2(+commRec.avg_rate)} (${commRec.sample_count})</button>${mapIconBtn}`:'';
   if(expPill||commBtn) srcBadges=`<div class="res-src-row">${expPill}${commBtn}</div>`;
  }
  const updBtn=(hasLibUpdate&&libMatch?.rec)?`<div class="res-src-row"><button type="button" class="res-comm-chip is-upd" data-resupdate="${esc(nid)}" title="Newer/updated rate in Local Rates Library (${esc(libMatch.rec.district||'Lib')} · ${esc(libMatch.rec.rate_date||'')})">Update ₹${f2(+libMatch.rec.local_rate)}</button></div>`:'';
  const finSubHtml=isCapped
   ?`<div class="mu" style="font-size:9.5px;font-weight:600;color:var(--warning);" title="${esc(ruleRes.ruleLabel)} — full entered rate preserved in Library &amp; Justification.">${esc(ruleRes.badgeText)}</div>`
   :(saved>0
    ?`<div style="font-size:10px;color:var(--success);">-₹${f2(saved)}</div>`
    :(saved<0
     ?`<div style="font-size:10px;color:var(--danger);">+₹${f2(Math.abs(saved))}</div>`
     :''));
  return {rr,nid,isStdCode,hsrAmt,convQty,hsrLocRate,isCapped,isWarn:!!(ruleRes.isWarnHigh||ruleRes.isWarnLow),finAmt,saved,metaHtml:`${diffBadge}${warnTag}${freshBadge}${srcBadges}${updBtn}`,finHtml:`<b>₹${f2(finAmt)}</b>${finSubHtml}`};
 };
 const buildSaveBarInner=unsavedManual=>{
  if(!unsavedManual.length||resSaveBarDismissed) return '';
  const defDist=String(p.meta?.district||PREFS.district||'').trim();
  const defBlk=String(p.meta?.tehsil||PREFS.block||'').trim();
  const defArea=(p.meta?.area||PREFS.area||'rural')==='urban'?'urban':'rural';
  const defDept=String(p.meta?.dept||PREFS.dept||'Haryana PWD (B&R)').trim();
  const distList=(window.HARYANA_25_REGIONS||['Ambala','Bhiwani','Chandigarh','Charkhi Dadri','Delhi','Faridabad','Fatehabad','Gurugram','Hansi','Hisar','Jhajjar','Jind','Kaithal','Karnal','Kurukshetra','Mahendragarh','Nuh','Palwal','Panchkula','Panipat','Rewari','Rohtak','Sirsa','Sonipat','Yamunanagar']);
  const locIncomplete=!defDist||!defBlk;
  return `<div class="res-save-bar" id="resInlineSaveBar">
   <div class="res-save-bar-top">
    <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:12px;">
     <span class="material-icons" style="font-size:17px;color:var(--primary);">storefront</span>
     <strong>${unsavedManual.length} unsaved market rate${unsavedManual.length===1?'':'s'}</strong>
     <span class="mu" style="font-size:11px;">${locIncomplete?'· District / Block needed':`· ${esc(defDist)} · ${esc(defBlk)} · ${defArea==='urban'?'Urban':'Rural'} · ${esc(defDept)}`}</span>
    </div>
    <div class="bar" style="gap:6px;">
     <button type="button" class="btn btn-ghost btn-sm" id="btnResQuickDetails">${resSaveDrawerOpen?'Hide Details':'Edit Details ▾'}</button>
     <button type="button" class="btn btn-primary btn-sm" id="btnResQuickSaveAll"><span class="material-icons" style="font-size:14px;">save</span> Save to Library</button>
     <button type="button" class="btn btn-ghost btn-sm" id="btnResQuickDismiss" style="padding:2px 6px;" title="Dismiss for now">×</button>
    </div>
   </div>
   <div class="res-save-drawer" id="resQuickSaveDrawer" style="display:${resSaveDrawerOpen?'grid':'none'};">
    <label class="fld">District / UT<select id="rqDist" data-native="1"><option value="">Select...</option>${distList.map(d=>`<option value="${esc(d)}" ${d.toLowerCase()===defDist.toLowerCase()?'selected':''}>${esc(d)}</option>`).join('')}</select></label>
    <label class="fld">Block / Tehsil<input id="rqBlock" value="${esc(defBlk)}" placeholder="e.g. Hansi / Site"></label>
    <label class="fld">Area<select id="rqArea" data-native="1"><option value="rural" ${defArea==='rural'?'selected':''}>Rural</option><option value="urban" ${defArea==='urban'?'selected':''}>Urban</option></select></label>
    <label class="fld">Department<input id="rqDept" value="${esc(defDept)}" placeholder="Haryana PWD (B&R)"></label>
    <label class="fld">GST<select id="rqGst" data-native="1"><option value="excl">Excl. GST</option><option value="incl">Incl. GST</option></select></label>
    <label class="fld">Brand / Source<input id="rqBrand" placeholder="Optional dealer/brand"></label>
    <button type="button" class="btn btn-primary btn-sm" id="btnResQuickDrawerSave" style="height:34px;">Save &amp; Keep Working</button>
   </div>
  </div>`;
 };
 const computeAbsTotals=()=>{
  let totMatHsr=0, totMatFin=0, totLabHsr=0, totLabFin=0, totMachHsr=0, totMachFin=0, covCnt=0, autoCnt=0, commAvailCnt=0;
  const unsavedManual=[];
  const sumBucket=(arr,b)=>{
   let sH=0,sF=0;
   arr.forEach(v=>{
    const m=computeAbsRowMetrics(v);
    if(m.rr.hasLoc){covCnt++; if(m.rr.source==='auto_lib') autoCnt++; if(m.rr.source==='manual'&&!m.rr.syncedToLib&&m.isStdCode&&+m.rr.locRate>0) unsavedManual.push({v,rr:m.rr});}
    else if(m.rr.commRec) commAvailCnt++;
    sH+=m.hsrAmt; sF+=m.finAmt;
   });
   if(b==='mat'){totMatHsr=sH;totMatFin=sF;} else if(b==='mach'){totMachHsr=sH;totMachFin=sF;} else {totLabHsr=sH;totLabFin=sF;}
  };
  sumBucket(mats,'mat'); sumBucket(labs,'lab'); sumBucket(machs,'mach');
  return {totMatHsr,totMatFin,totLabHsr,totLabFin,totMachHsr,totMachFin,covCnt,autoCnt,commAvailCnt,unsavedManual};
 };
 const buildUnitChipHtml=(v,nid,lUnit,cFac,convQty)=>{
  const hsrU=String(v.unit||'Unit');
  const dispU=String(lUnit||hsrU);
  const effFac=+cFac>0?+cFac:1;
  const isConv=(dispU.toLowerCase()!==hsrU.toLowerCase())||Math.abs(effFac-1)>1e-4;
  return `<button type="button" class="res-unit-chip${isConv?' is-conv':''}" data-resunitpop="${esc(nid)}" title="Click to change purchase unit or conversion factor"><span>${esc(dispU)}${isConv?` <span class="mono">×${+effFac.toFixed(3)}</span>`:''}</span><span class="material-icons" style="font-size:14px;">expand_more</span></button>${isConv?`<div class="mu mono" style="font-size:10px;margin-top:2px;">= ${f3(convQty)} ${esc(dispU)}</div>`:''}`;
 };
 const patchAbsRowAndTotals=(rid, inputEl)=>{
  const v=summaryMap.get(rid)||[...summaryMap.values()].find(x=>normResId(x.id)===rid);
  const tr=$('rtab-abstract')?.querySelector(`tr[data-absrow="${CSS.escape(rid)}"]`);
  if(!v||!tr){ rerenderAbsKeepScroll(); return; }
  const m=computeAbsRowMetrics(v);
  tr.classList.toggle('lr-row-warn',!!m.isWarn);
  const ucEl=tr.querySelector('[data-abscell="unitChip"]'); if(ucEl) ucEl.innerHTML=buildUnitChipHtml(v,m.nid,m.rr.lUnit,m.rr.cFac,m.convQty);
  const lrInp=tr.querySelector('input[data-resf="localRate"]'); if(lrInp) lrInp.placeholder=f2(m.hsrLocRate);
  const mtEl=tr.querySelector('[data-abscell="meta"]'); if(mtEl) mtEl.innerHTML=m.metaHtml;
  const faEl=tr.querySelector('[data-abscell="finAmt"]'); if(faEl) faEl.innerHTML=m.finHtml;
  const t=computeAbsTotals();
  if($('absSubFin_mat')) $('absSubFin_mat').textContent=`₹${f2(t.totMatFin)}`;
  if($('absSubFin_lab')) $('absSubFin_lab').textContent=`₹${f2(t.totLabFin)}`;
  if($('absSubFin_mach')) $('absSubFin_mach').textContent=`₹${f2(t.totMachFin)}`;
  const totHsr=t.totMatHsr+t.totLabHsr+t.totMachHsr, totFin=t.totMatFin+t.totLabFin+t.totMachFin, diff=totHsr-totFin, pctVar=totHsr>0?(((totFin-totHsr)/totHsr)*100):0;
  const totalResCnt=summaryMap.size;
  const covCls=totalResCnt>0&&t.covCnt===totalResCnt?'pill-green':(t.covCnt>0?'pill-blue':'pill-amber');
  const dClr=diff>0?'var(--success)':(diff<0?'var(--danger)':'var(--subtext)');
  const dLbl=Math.abs(diff)<1?'At Par':`${diff<0?'+':'-'}${Math.abs(pctVar).toFixed(1)}%`;
  if($('absKpiSum')) $('absKpiSum').innerHTML=`<span class="mu">HSR</span> <b>₹${f2(totHsr)}</b><span class="res-abs-sep">·</span><span class="mu">Market</span> <b>₹${f2(totFin)}</b><span class="res-abs-sep">·</span><b style="color:${dClr};">Δ ${dLbl}</b>`;
  if($('absKpiCov')){ $('absKpiCov').className=`pill ${covCls}`; $('absKpiCov').textContent=`${t.covCnt}/${totalResCnt} linked`; }
  if($('resStep2Sub')){
   $('resStep2Sub').textContent=`${t.covCnt}/${totalResCnt} priced`;
   $('resStep2Sub').className=`res-step-sub${totalResCnt>0&&t.covCnt===totalResCnt?' is-ok':(t.covCnt>0?' is-info':'')}`;
  }
  if($('resStep3Sub')){
   $('resStep3Sub').textContent=dLbl==='At Par'?'At Par':`${dLbl} vs HSR`;
   $('resStep3Sub').className=`res-step-sub${Math.abs(diff)<1?'':(diff<0?' is-warn':' is-ok')}`;
  }
  if($('resSaveBarSlot')) $('resSaveBarSlot').innerHTML=buildSaveBarInner(t.unsavedManual);
  justDirty=true;
  if(inputEl){ inputEl.classList.remove('cm-cell-saved'); void inputEl.offsetWidth; inputEl.classList.add('cm-cell-saved'); }
 };
 const renderAbsTable=()=>{
  let totMatHsr=0, totMatFin=0, totLabHsr=0, totLabFin=0, totMachHsr=0, totMachFin=0;
  let covCnt=0, autoCnt=0, commAvailCnt=0;
  const unsavedManual=[];
  const totalResCnt=summaryMap.size;
  const buildAbs=(arr,lbl,bucket)=>{
   let subHsr=0, subFin=0;
   const r=arr.map((v,i)=>{
    const m=computeAbsRowMetrics(v);
    const {rr,nid,isStdCode,hsrAmt,convQty,hsrLocRate,finAmt,metaHtml,finHtml,isWarn}=m;
    const {lUnit,cFac,locRate,hasLoc,source,commRec}=rr;
    if(hasLoc){covCnt++; if(source==='auto_lib') autoCnt++; if(source==='manual'&&!rr.syncedToLib&&isStdCode&&+locRate>0) unsavedManual.push({v,rr});}
    else if(commRec) commAvailCnt++;
    subHsr+=hsrAmt; subFin+=finAmt;
    const bifRows=v.items.map(b=>`<tr><td><b>${esc(b.code)}</b></td><td>${esc(b.desc.slice(0,60))}</td><td class="r mono">${f3(b.itemQty)} ${esc(b.unit)}</td><td class="r mono">× ${fmtFactor(b.factor)}</td><td class="r mono"><b>${f3(b.reqQty)} ${esc(v.unit)}</b></td><td class="r mono">${v.totalQty?((b.reqQty/v.totalQty)*100).toFixed(1):'0.0'}%</td></tr>`).join('');
    const zeroDot=v.rate<=0?'<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#dc2626;margin-right:4px;" title="Zero HSR rate"></span>':'';
    const codeTag=isStdCode?`<span class="res-code-tag mono">${esc(nid)}</span>`:'';
    return `<tr class="${isWarn?'lr-row-warn':''}" data-absrow="${esc(nid)}" data-absbucket="${bucket}"><td class="c" data-lbl="S.No">${i+1}</td><td class="res-desc-cell" data-lbl="Resource"><button type="button" class="res-bif-btn" onclick="const tr=this.closest('tr').nextElementSibling;tr.style.display=tr.style.display==='none'?'table-row':'none'" title="Click to expand item-wise bifurcation"><span class="res-bif-name">${zeroDot}${codeTag}${esc(v.name)}</span><span class="pill pill-gray res-bif-cnt">${v.items.length} item${v.items.length===1?'':'s'} ▾</span></button></td><td class="r mono" data-lbl="HSR Qty" style="white-space:nowrap;">${f3(v.totalQty)} <span class="mu" style="font-size:10.5px;">${esc(v.unit)}</span></td><td class="r mono" data-lbl="HSR Rate" style="white-space:nowrap;">₹${f2(v.rate)}<div class="mu" style="font-size:10px;">₹${f2(hsrAmt)}</div></td><td data-lbl="Purchase Unit" data-abscell="unitChip">${buildUnitChipHtml(v,nid,lUnit,cFac,convQty)}</td><td class="r" data-lbl="Market Rate (₹)"><input type="number" step="0.01" inputmode="decimal" class="mono no-spin" data-resid="${esc(nid)}" data-resf="localRate" value="${esc(locRate)}" placeholder="${f2(hsrLocRate)}" style="width:104px;text-align:right;padding:3px 6px;font-size:12px;"><div data-abscell="meta">${metaHtml}</div></td><td class="r mono" data-lbl="Final Amt" data-abscell="finAmt">${finHtml}</td></tr>
    <tr class="res-bif-row" style="display:none;"><td></td><td colspan="6" style="padding:6px 10px;"><table class="std res-bif-tbl"><thead><tr><th style="width:68px;">Item</th><th>Description</th><th class="r" style="width:95px;">Item Qty</th><th class="r" style="width:74px;">Factor</th><th class="r" style="width:105px;">Resource Qty</th><th class="r" style="width:58px;">Share</th></tr></thead><tbody>${bifRows}</tbody></table></td></tr>`;
   }).join('');
   if(bucket==='mat'){totMatHsr=subHsr;totMatFin=subFin;} else if(bucket==='mach'){totMachHsr=subHsr;totMachFin=subFin;} else {totLabHsr=subHsr;totLabFin=subFin;}
   return r?`<tr class="tot"><td colspan="7">${lbl}</td></tr>${r}<tr class="tot"><td colspan="3">Sub-total (${lbl})</td><td class="r mono">₹${f2(subHsr)}</td><td colspan="2"></td><td class="r mono" id="absSubFin_${bucket}">₹${f2(subFin)}</td></tr>`:'';
  };
  const bodyHtml=summaryMap.size?`${buildAbs(mats,'Materials','mat')}${buildAbs(labs,'Labour (Skilled & Unskilled)','lab')}${buildAbs(machs,'Plant & Machinery','mach')}`:'<tr><td colspan="7" class="mu c">No resources yet. Add item breakdowns in Resource Analysis.</td></tr>';
  const totHsr=totMatHsr+totLabHsr+totMachHsr, totFin=totMatFin+totLabFin+totMachFin, diff=totHsr-totFin, pctVar=totHsr>0?(((totFin-totHsr)/totHsr)*100):0;
  const covCls=totalResCnt>0&&covCnt===totalResCnt?'pill-green':(covCnt>0?'pill-blue':'pill-amber');
  const dClr=diff>0?'var(--success)':(diff<0?'var(--danger)':'var(--subtext)');
  const dLbl=Math.abs(diff)<1?'At Par':`${diff<0?'+':'-'}${Math.abs(pctVar).toFixed(1)}%`;
  const activeRulePill=rateCapCfg.enabled?`<span class="pill pill-amber" id="absRuleBadge" style="font-size:10.5px;">${rateCapCfg.mode==='cap'?(rateCapCfg.pwdLowerOfTwo?'Cap: PWD Lower-of-Two':`Cap: +${rateCapCfg.maxPctOverHsr}%`):`Warn: +${rateCapCfg.maxPctOverHsr}%`}</span>`:'';
  const kpiStrip=`<div class="res-abs-bar">
   <div class="res-abs-sum">
    <span id="absKpiSum"><span class="mu">HSR</span> <b>₹${f2(totHsr)}</b><span class="res-abs-sep">·</span><span class="mu">Market</span> <b>₹${f2(totFin)}</b><span class="res-abs-sep">·</span><b style="color:${dClr};">Δ ${dLbl}</b></span>
    ${totalResCnt?`<span class="pill ${covCls}" id="absKpiCov" style="font-size:10.5px;" title="${autoCnt} auto-linked from Local Rates Library, ${totalResCnt-covCnt} at HSR baseline">${covCnt}/${totalResCnt} linked</span>`:''}
    ${unRows.length?`<span class="pill pill-gray" style="font-size:10.5px;" title="See Resource Analysis tab for items needing breakdown">${unRows.length} need breakdown</span>`:''}
    ${activeRulePill}
   </div>
   <div class="bar" style="gap:6px;flex-wrap:wrap;">
    <button type="button" class="btn btn-soft btn-sm" id="btnApplyLocalRates" title="Apply fresh rates from your Local Rates Library into this project"><span class="material-icons" style="font-size:14px;">storefront</span> Apply Library Rates</button>
    ${commAvailCnt?`<button type="button" class="btn btn-soft btn-sm" id="btnFillCommRates" title="Fill ${commAvailCnt} uncovered resource(s) with anonymized district/Haryana averages"><span class="material-icons" style="font-size:14px;">public</span> Fill Community Avg (${commAvailCnt})</button>`:''}
    <button type="button" class="btn btn-ghost btn-sm" id="btnAbsRateRules" title="Optional rate variance guardrail or capping (Off by default)"><span class="material-icons" style="font-size:14px;">tune</span> Rate Rules<span class="lr-rule-dot" id="absRuleDot" style="display:${rateCapCfg.enabled?'inline-block':'none'};"></span></button>
    <div class="bill-menu-wrap">
     <button type="button" class="btn btn-ghost btn-sm" id="btnAbsMoreMenu" aria-label="More Abstract actions" style="padding:4px 7px;"><span class="material-icons" style="font-size:17px;">more_horiz</span></button>
     <div class="bill-actions-drop" id="absMoreDrop" style="display:none;min-width:210px;">
      <button type="button" class="bill-dd-item" id="btnSyncLocalRates"><span class="material-icons">cloud_upload</span> Sync to Local Library</button>
      <button type="button" class="bill-dd-item" id="btnOpenLocalRatesTab"><span class="material-icons">open_in_new</span> Manage Local Rates</button>
      <button type="button" class="bill-dd-item" id="btnAbsOpenMap"><span class="material-icons">map</span> Open District Map</button>
     </div>
    </div>
   </div>
  </div>`;
  return `${kpiStrip}<div style="overflow-x:auto;"><table class="std res-abs-tbl"><thead><tr><th style="width:38px;">S.No</th><th class="res-desc-cell">Resource</th><th class="r" style="width:96px;">HSR Qty</th><th class="r" style="width:118px;">HSR Rate &amp; Amt</th><th style="width:130px;">Purchase Unit</th><th class="r" style="width:148px;">Market Rate (₹)</th><th class="r" style="width:108px;">Final Amt</th></tr></thead><tbody>${bodyHtml}</tbody></table></div><div id="resSaveBarSlot">${buildSaveBarInner(unsavedManual)}</div>`;
 };
 const renderJustTable=()=>{
  const showHsr=!!_resJustOpts.showHsrCols;
  const showSrc=!!_resJustOpts.showSourceDate;
  const totalCols=2+(showHsr?3:0)+4+(showSrc?1:0);
  const labelCols=4;
  let jTotHsr=0, jTotMkt=0, jPricedCnt=0;
  const bucketTotals={mat:{h:0,m:0},lab:{h:0,m:0},mach:{h:0,m:0}};
  const buildJust=(arr,lbl,groupTitle,bk)=>{
   let sH=0, sM=0;
   const rows=arr.map((v,i)=>{
    const rr=resolveResRowRate(v);
    if(rr.hasLoc) jPricedCnt++;
    const lUnit=rr.lUnit||v.unit, cFac=rr.cFac, hasLoc=rr.hasLoc, locRate=rr.locRate;
    const hsrAmt=Math.round(v.totalQty*v.rate); sH+=hsrAmt;
    const convQty=cFac?v.totalQty*(+cFac):v.totalQty;
    const hsrLocRate=cFac?(v.rate/(+cFac)):v.rate;
    const mktRate=hasLoc?+locRate:hsrLocRate;
    const mktAmt=Math.round(convQty*mktRate); sM+=mktAmt;
    const pct=hsrAmt>0?(((mktAmt-hsrAmt)/hsrAmt)*100):0;
    const cls=pct>0.1?'color:var(--danger);':(pct<-0.1?'color:var(--success);':'');
    const srcTag=rr.source==='auto_lib'?` <span class="res-src-pill ${rr.matchTier==='other_district'?'is-auto-other':'is-auto'}">Auto</span>`:(rr.source==='community'?' <span class="res-src-pill is-comm">Comm</span>':'');
    const srcDateTxt=hasLoc
     ? ([rr.source==='auto_lib'?'Auto':(rr.source==='community'?'Community':(rr.source==='local_lib'?'Library':'Entered')), rr.district||'', rr.rateDate||''].filter(Boolean).join(' · '))
     : 'HSR Base';
    const hsrTds=showHsr
     ? `<td class="r mono" data-lbl="HSR Qty">${f3(v.totalQty)} ${esc(v.unit)}</td><td class="r mono" data-lbl="HSR Rate">₹${f2(v.rate)}</td><td class="r mono" data-lbl="HSR Amt">₹${f2(hsrAmt)}</td>`
     : '';
    const srcTd=showSrc?`<td class="mu" data-lbl="Source / Date" style="font-size:10.5px;white-space:nowrap;">${esc(srcDateTxt)}</td>`:'';
    return `<tr><td class="c" data-lbl="S.No">${i+1}</td><td class="res-desc-cell" data-lbl="Resource"><b>${esc(v.name)}</b>${srcTag}</td>${hsrTds}<td class="r mono" data-lbl="Local Qty">${f3(convQty)} ${esc(lUnit)}</td><td class="r mono" data-lbl="Mkt Rate">₹${f2(mktRate)}</td><td class="r mono" data-lbl="Mkt Amt"><b>₹${f2(mktAmt)}</b></td><td class="r mono" data-lbl="Var %" style="font-weight:700;${cls}">${pct>=0?'+':''}${pct.toFixed(2)}%</td>${srcTd}</tr>`;
   }).join('');
   jTotHsr+=sH; jTotMkt+=sM;
   bucketTotals[bk]={h:sH,m:sM};
   const subPct=sH>0?(((sM-sH)/sH)*100).toFixed(2):'0.00';
   const subTail=showHsr
    ? `<td class="r mono">₹${f2(sH)}</td><td colspan="2"></td><td class="r mono">₹${f2(sM)}</td><td class="r mono">${subPct}%</td>${showSrc?'<td></td>':''}`
    : `<td class="r mono">₹${f2(sM)}</td><td class="r mono">${subPct}%</td>${showSrc?'<td></td>':''}`;
   return rows?`<tr class="tot just-cat-hdr"><td colspan="${totalCols}">${esc(groupTitle)} (${arr.length})</td></tr>${rows}<tr class="tot"><td colspan="${labelCols}">Sub-total (${lbl})</td>${subTail}</tr>`:'';
  };
  const body=summaryMap.size?`${buildJust(mats,'Material','Materials','mat')}${buildJust(labs,'Labour','Labour (Skilled & Unskilled)','lab')}${buildJust(machs,'Machinery','Plant & Machinery','mach')}`:`<tr><td colspan="${totalCols}" class="c mu">No resource rows available for justification.</td></tr>`;
  const netDiff=jTotMkt-jTotHsr, netPct=jTotHsr>0?((netDiff/jTotHsr)*100):0;
  const dirTxt=Math.abs(netPct)<0.01?'AT PAR WITH HSR':(netPct>0?`${netPct.toFixed(2)}% ABOVE HSR`:`${Math.abs(netPct).toFixed(2)}% BELOW HSR`);
  const verdictCls=Math.abs(netPct)<0.01?'is-par':(netPct>0?'is-above':'is-below');
  const matShare=jTotMkt>0?((bucketTotals.mat.m/jTotMkt)*100):0;
  const labShare=jTotMkt>0?((bucketTotals.lab.m/jTotMkt)*100):0;
  const machShare=jTotMkt>0?((bucketTotals.mach.m/jTotMkt)*100):0;
  const postingMeta=[p.meta?.district,p.meta?.area?(p.meta.area==='urban'?'Urban':'Rural'):'',p.meta?.date?`Date: ${p.meta.date}`:''].filter(Boolean).join(' · ');
  const splitBarHtml=jTotMkt>0?`<div class="res-split-wrap">
   <div class="res-split-bar" role="img" aria-label="Cost split between Materials, Labour, and Plant and Machinery">
    ${matShare>0?`<span class="res-split-seg is-mat" style="width:${matShare.toFixed(2)}%;"></span>`:''}
    ${labShare>0?`<span class="res-split-seg is-lab" style="width:${labShare.toFixed(2)}%;"></span>`:''}
    ${machShare>0?`<span class="res-split-seg is-mach" style="width:${machShare.toFixed(2)}%;"></span>`:''}
   </div>
   <div class="res-split-leg">
    <span><i class="is-mat"></i>Materials <b>${matShare.toFixed(1)}%</b> <span class="mono mu">(₹${f2(bucketTotals.mat.m)})</span></span>
    <span><i class="is-lab"></i>Labour <b>${labShare.toFixed(1)}%</b> <span class="mono mu">(₹${f2(bucketTotals.lab.m)})</span></span>
    ${bucketTotals.mach.m>0?`<span><i class="is-mach"></i>Plant &amp; Machinery <b>${machShare.toFixed(1)}%</b> <span class="mono mu">(₹${f2(bucketTotals.mach.m)})</span></span>`:''}
   </div>
  </div>`:'';
  const bkChip=unRows.length
   ? `<button type="button" class="res-ready-chip is-warn" data-resjump-pend="1" title="Jump to Step 1 to add missing breakdowns"><span class="material-icons" style="font-size:13px;">warning_amber</span>${unRows.length} Pending Breakdown${unRows.length===1?'':'s'} →</button>`
   : `<span class="res-ready-chip is-ok"><span class="material-icons" style="font-size:13px;">check_circle</span>All Breakdowns Verified</span>`;
  const prChip=(summaryMap.size>0&&jPricedCnt===summaryMap.size)
   ? `<span class="res-ready-chip is-ok"><span class="material-icons" style="font-size:13px;">check_circle</span>${jPricedCnt}/${summaryMap.size} Market-Priced</span>`
   : `<button type="button" class="res-ready-chip is-info" data-resjump-step="abstract" title="Jump to Step 2 to price remaining resources">${jPricedCnt}/${summaryMap.size} Market-Priced →</button>`;
  const capChip=`<span class="res-ready-chip">${rateCapCfg.enabled?(rateCapCfg.mode==='cap'?(rateCapCfg.pwdLowerOfTwo?'Rate Cap: PWD Lower-of-Two':`Rate Cap: +${rateCapCfg.maxPctOverHsr}%`):`Rate Warn: +${rateCapCfg.maxPctOverHsr}%`):'Rate Cap: Off'}</span>`;
  const capFoot=(rateCapCfg.enabled&&rateCapCfg.mode==='cap')?`<div class="mu" style="margin-top:8px;font-size:11px;font-style:italic;">Note: Active Rate Cap applied in Resource Abstract (${rateCapCfg.pwdLowerOfTwo?'PWD Lower-of-Two (0%)':`HSR +${rateCapCfg.maxPctOverHsr}%`}). Justification Statement reflects full entered market rates.</div>`:'';
  const isRev=isProjectSigReversed(p);
  const sigList=getOrderedProjectSigs(p,'Market Rate Justification').map(x=>x.label.trim()).filter(Boolean);
  const sigFooterHtml=(_resJustOpts.incSigs&&sigList.length)?`<div class="res-just-sig-footer">
   <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:16px;">
    <span class="mu" style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.35px;">Official Sign-Off Preview</span>
    <button type="button" class="btn btn-ghost btn-sm" id="btnJustSigRev" style="padding:2px 8px;font-size:11px;"><span class="material-icons" style="font-size:14px;">swap_horiz</span> ${isRev?'Order: EE → JE':'Reverse Order'}</button>
   </div>
   <div class="res-just-sig-grid">${sigList.map(s=>`<div>${esc(s)}</div>`).join('')}</div>
  </div>`:'';
  const hsrThs=showHsr?`<th class="r" style="width:92px;">HSR Qty</th><th class="r" style="width:76px;">HSR Rate</th><th class="r" style="width:88px;">HSR Amt</th>`:'';
  const srcTh=showSrc?`<th style="width:140px;">Source / Date</th>`:'';
  const gtTail=showHsr
   ? `<td class="r mono">₹${f2(jTotHsr)}</td><td colspan="2"></td><td class="r mono">₹${f2(jTotMkt)}</td><td class="r mono">${dirTxt}</td>${showSrc?'<td></td>':''}`
   : `<td class="r mono">₹${f2(jTotMkt)}</td><td class="r mono">${dirTxt}</td>${showSrc?'<td></td>':''}`;
  const summaryText=`Market Rate Justification — ${p.meta?.work||'Project'} (${sc.label})\nHSR Cost: ₹${f2(jTotHsr)}\nMarket Cost: ₹${f2(jTotMkt)}\nNet Variance: ${netDiff>=0?'+':'-'}₹${f2(Math.abs(netDiff))} (${dirTxt})\nMaterials: ${matShare.toFixed(1)}% · Labour: ${labShare.toFixed(1)}% · Plant & Machinery: ${machShare.toFixed(1)}%`;
  window._cmLastJustSummary=summaryText;
  return `<div class="res-just-hero">
   <div class="res-just-top">
    <div style="min-width:0;flex:1;">
     <div style="font-size:10.5px;font-weight:800;letter-spacing:0.45px;text-transform:uppercase;color:var(--primary);">Market Rate Justification Statement</div>
     <div style="font-size:15px;font-weight:700;color:var(--text);margin-top:2px;line-height:1.3;">${esc(p.meta?.work||'Project')} <span class="mu" style="font-weight:500;font-size:12px;">· ${esc(sc.label)}</span></div>
     ${postingMeta?`<div class="mu" style="font-size:11.5px;margin-top:2px;">${esc(postingMeta)}</div>`:''}
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;">
     <span class="res-just-verdict ${verdictCls} mono">${dirTxt}</span>
     <div class="mono" style="font-size:11.5px;color:var(--subtext);">HSR <b>₹${f2(jTotHsr)}</b> → Market <b style="color:var(--text);">₹${f2(jTotMkt)}</b> (<b style="color:${netDiff>0?'var(--danger)':(netDiff<0?'var(--success)':'var(--subtext)')};">${netDiff>=0?'+':'-'}₹${f2(Math.abs(netDiff))}</b>)</div>
    </div>
   </div>
   ${splitBarHtml}
   <div class="res-just-controls">
    <div class="res-just-readiness">${bkChip}${prChip}${capChip}</div>
    <div class="bar" style="gap:6px;flex-wrap:wrap;">
     <button type="button" class="btn btn-ghost btn-sm" id="btnJustPrintOpts"><span class="material-icons" style="font-size:14px;">tune</span> Print Options</button>
     <button type="button" class="btn btn-ghost btn-sm" id="btnJustCopySummary"><span class="material-icons" style="font-size:14px;">content_copy</span> Copy Summary</button>
     <button type="button" class="btn btn-soft btn-sm" id="btnJustCsv"><span class="material-icons" style="font-size:14px;">download</span> CSV</button>
     <button type="button" class="btn btn-primary btn-sm" id="btnJustPrint"><span class="material-icons" style="font-size:14px;">print</span> Print Official PDF</button>
    </div>
   </div>
  </div>
  <div style="overflow-x:auto;"><table class="std res-just-tbl"><thead><tr><th style="width:40px;">S.No</th><th class="res-desc-cell">Resource Description</th>${hsrThs}<th class="r" style="width:94px;">Local Qty</th><th class="r" style="width:82px;">Mkt Rate</th><th class="r" style="width:92px;">Mkt Amt</th><th class="r" style="width:76px;">Var %</th>${srcTh}</tr></thead><tbody>${body}<tr class="gt"><td colspan="${labelCols}">GRAND TOTAL (HSR vs MARKET)</td>${gtTail}</tr></tbody></table></div>${capFoot}${sigFooterHtml}`;
 };
 const initTot=computeAbsTotals();
 const initHsr=initTot.totMatHsr+initTot.totLabHsr+initTot.totMachHsr;
 const initFin=initTot.totMatFin+initTot.totLabFin+initTot.totMachFin;
 const initDiff=initHsr-initFin;
 const initVarPct=initHsr>0?(((initFin-initHsr)/initHsr)*100):0;
 const initVarLbl=Math.abs(initDiff)<1?'At Par':`${initVarPct>=0?'+':''}${initVarPct.toFixed(1)}% vs HSR`;
 const totalResCntAll=summaryMap.size;
 const step1SubCls=unRows.length?'is-warn':'is-ok';
 const step1SubTxt=unRows.length?`${unRows.length} pending`:'All verified';
 const step2SubCls=(totalResCntAll>0&&initTot.covCnt===totalResCntAll)?'is-ok':(initTot.covCnt>0?'is-info':'');
 const step3SubCls=Math.abs(initDiff)<1?'':(initDiff<0?'is-warn':'is-ok');
 const nextBtnLabel=rt=>rt==='analysis'?'Continue to Market Rates →':(rt==='abstract'?'Review Justification →':'Print Statement');
 const loginBar=!sbSession?`<div class="bar" style="margin-bottom:10px;padding:8px 12px;background:var(--warning-bg);border-radius:8px;justify-content:space-between;"><span class="mu" style="color:var(--warning);">Sign in to load official Material, Labour &amp; Machinery breakdowns.</span><button type="button" class="btn btn-primary btn-sm" onclick="setAuthGateView('login')">Sign In</button></div>`:'';
 const billScopeToggle=sc.kind==='bill'
  ?`<div class="seg-toggle" id="repBillResModeToggle"><button type="button" class="${REP_BILL_RES_MODE==='present'?'on':''}" data-brm="present">Present Bill Qty</button><button type="button" class="${REP_BILL_RES_MODE==='cum'?'on':''}" data-brm="cum">Cumulative (Uptodate)</button></div>`:'';
 const tabBar=`<div class="res-stepper-bar">
  <div class="res-stepper" id="resRptTabs" role="tablist" aria-label="Resources &amp; Justification Steps">
   <button type="button" role="tab" class="res-step-btn${_resActiveStep==='analysis'?' on':''}" data-rtab="analysis" aria-selected="${_resActiveStep==='analysis'}">
    <span class="res-step-num${unRows.length?' is-warn':' is-done'}">${unRows.length?'1':'✓'}</span>
    <span class="res-step-meta"><span class="res-step-title">Breakdowns</span><span class="res-step-sub ${step1SubCls}" id="resStep1Sub">${step1SubTxt}</span></span>
   </button>
   <span class="material-icons res-step-arrow" aria-hidden="true">chevron_right</span>
   <button type="button" role="tab" class="res-step-btn${_resActiveStep==='abstract'?' on':''}" data-rtab="abstract" aria-selected="${_resActiveStep==='abstract'}">
    <span class="res-step-num${totalResCntAll>0&&initTot.covCnt===totalResCntAll?' is-done':''}">2</span>
    <span class="res-step-meta"><span class="res-step-title">Market Rates</span><span class="res-step-sub ${step2SubCls}" id="resStep2Sub">${initTot.covCnt}/${totalResCntAll} priced</span></span>
   </button>
   <span class="material-icons res-step-arrow" aria-hidden="true">chevron_right</span>
   <button type="button" role="tab" class="res-step-btn${_resActiveStep==='justification'?' on':''}" data-rtab="justification" aria-selected="${_resActiveStep==='justification'}">
    <span class="res-step-num">3</span>
    <span class="res-step-meta"><span class="res-step-title">Justification</span><span class="res-step-sub ${step3SubCls}" id="resStep3Sub">${initVarLbl}</span></span>
   </button>
  </div>
  <div class="res-stepper-right">${billScopeToggle}<button type="button" class="btn btn-primary btn-sm res-step-next-btn" id="btnResStepNext">${nextBtnLabel(_resActiveStep)}</button></div>
 </div>`;
 const totalScopeBaseAmt=analyzedBaseAmt+customDirectAmt+pendingUnAmt;
 const reconStrip=`<div class="res-recon-strip">
  <strong style="color:var(--text);">Estimate Base Reconciliation:</strong>
  <span class="pill pill-blue mono">Analyzed: ₹${f2(analyzedBaseAmt)}</span>
  ${customDirectAmt>0?`<span class="pill pill-green mono">Custom / Direct: ₹${f2(customDirectAmt)}</span>`:''}
  ${pendingUnAmt>0?`<span class="pill pill-amber mono">Pending: ₹${f2(pendingUnAmt)}</span>`:'<span class="pill pill-green">100% Covered</span>'}
  <span class="mu mono" style="margin-left:auto;">Scope Total: <b>₹${f2(totalScopeBaseAmt)}</b></span>
 </div>`;
 const gateStripHtml=unRows.length
  ?`<div class="res-gate-strip"><span class="material-icons" style="font-size:17px;color:var(--warning);flex-shrink:0;">warning_amber</span><span><b>${unRows.length} item${unRows.length===1?'':'s'}</b> worth <b>₹${f2(pendingUnAmt)}</b> are missing breakdowns in Step 1 and excluded from these totals.</span><button type="button" class="btn btn-soft btn-sm" data-resjump-pend="1" style="margin-left:auto;white-space:nowrap;">Fix Pending Items →</button></div>`
  :'';
 const pendingBanner=unRows.length
  ?`<div class="res-pend-banner" id="resPendingBanner">
    <div class="res-pend-hdr">
     <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;">
      <span class="material-icons" style="font-size:18px;color:var(--warning);flex-shrink:0;">warning_amber</span>
      <strong style="font-size:12.5px;">${unRows.length} Item${unRows.length===1?'':'s'} Need Resource Breakdown</strong>
      <span class="mu" style="font-size:11.5px;">₹${f2(pendingUnAmt)} excluded from Resource Abstract &amp; Justification</span>
     </div>
     <div class="bar" style="gap:6px;flex-wrap:wrap;">
      ${unNsKeys.length?`<button type="button" class="btn btn-soft btn-sm" id="btnCresIncludeAllNs" title="Include all ${unNsKeys.length} NS item(s) needing breakdown as 1.000 Direct resources"><span class="material-icons" style="font-size:14px;">playlist_add_check</span> Include All NS as Direct (${unNsKeys.length})</button>`:''}
      <button type="button" class="btn btn-ghost btn-sm" id="btnResPendToggle" style="padding:2px 8px;font-size:11px;">${_resPendingOpen?'Hide ▴':'Show ▾'}</button>
     </div>
    </div>
    <div class="res-pend-body" id="resPendBody" style="display:${_resPendingOpen?'block':'none'};">
     <div style="overflow-x:auto;"><table class="std res-un-tbl"><thead><tr><th style="width:42px;">S.No</th><th style="width:94px;">Item Code</th><th>Description</th><th style="width:58px;">Unit</th><th class="r" style="width:78px;">Qty</th><th style="width:138px;">Status</th><th style="width:206px;">Action</th></tr></thead><tbody>${unRows.join('')}</tbody></table></div>
    </div>
   </div>`
  :'';
 const allExpNow=analyzedMetaList.length>0&&analyzedMetaList.every(x=>_resExpandedKeys.has(x.rKey));
 const anFilterChips=[
  ['all',`All (${analyzedMetaList.length})`],
  ['official',`Verified (${srcCounts.official})`],
  ['personal',`My Factors (${srcCounts.personal})`],
  ['project',`Project (${srcCounts.project})`],
  ['community',`Community (${srcCounts.community})`]
 ].filter(([k],idx)=>idx===0||srcCounts[k]>0||_resStage1Filter===k).map(([k,lbl])=>
  `<button type="button" class="res-fchip${_resStage1Filter===k?' on':''}" data-anf="${k}">${lbl}</button>`
 ).join('');
 const anToolbar=analyzedMetaList.length?`<div class="res-an-toolbar">
  <input type="search" id="resAnSearch" class="res-an-search" value="${esc(_resStage1Search)}" placeholder="Filter items by code or description...">
  <div class="res-an-filters" id="resAnFilters">${anFilterChips}</div>
  <button type="button" class="btn btn-ghost btn-sm" id="btnResAnExpandAll" style="margin-left:auto;white-space:nowrap;">${allExpNow?'Collapse All':'Expand All'}</button>
 </div>`:'';
 const analysisPane=`<div id="rtab-analysis" style="display:${_resActiveStep==='analysis'?'block':'none'};">${reconStrip}${pendingBanner}${anToolbar}<div style="overflow-x:auto;"><table class="std res-an-tbl"><thead><tr><th style="width:42px;">S.No</th><th style="width:86px;">Code</th><th>Item Description <span class="mu" style="font-weight:400;font-size:10.5px;">(click row to expand)</span></th><th class="r" style="width:96px;">Qty / Unit</th><th class="c" style="width:116px;">Comp. / Factor</th><th class="r" style="width:205px;">Source · Total Req.</th></tr></thead><tbody id="resAnTbody">${anRows.join('')||'<tr><td colspan="6" class="mu c">No analyzed recipes loaded.</td></tr>'}</tbody></table></div></div>`;
 const abstractPane=`<div id="rtab-abstract" style="display:${_resActiveStep==='abstract'?'block':'none'};">${gateStripHtml}${renderAbsTable()}</div>`;
 const justPane=`<div id="rtab-justification" style="display:${_resActiveStep==='justification'?'block':'none'};">${gateStripHtml}${renderJustTable()}</div>`;
 targetEl.innerHTML=`${loginBar}${tabBar}${analysisPane}${abstractPane}${justPane}`;
 const applyStage1Filters=()=>{
  const q=_resStage1Search.trim().toLowerCase();
  const tbody=$('resAnTbody'); if(!tbody) return;
  let shown=0;
  tbody.querySelectorAll('tr.res-an-hdr').forEach(tr=>{
   const src=tr.dataset.ansrc||'official';
   const hay=tr.dataset.anq||'';
   const okSrc=_resStage1Filter==='all'||src===_resStage1Filter;
   const okQ=!q||hay.includes(q);
   const vis=okSrc&&okQ;
   tr.classList.toggle('is-filtered-out',!vis);
   if(vis) shown++;
   const pk=tr.dataset.anitem||'';
   tbody.querySelectorAll(`tr[data-parentkey="${CSS.escape(pk)}"]`).forEach(ch=>ch.classList.toggle('is-filtered-out',!vis));
  });
  let emptyEl=tbody.querySelector('tr.res-an-empty-filter');
  if(!shown&&analyzedMetaList.length){
   if(!emptyEl){
    emptyEl=document.createElement('tr');
    emptyEl.className='res-an-empty-filter';
    emptyEl.innerHTML='<td colspan="6" class="mu c" style="padding:18px;">No items match the current search or source filter.</td>';
    tbody.appendChild(emptyEl);
   }
  } else if(emptyEl) emptyEl.remove();
 };
 applyStage1Filters();
 $('btnResPendToggle')?.addEventListener('click',()=>{
  _resPendingOpen=!_resPendingOpen;
  if($('resPendBody')) $('resPendBody').style.display=_resPendingOpen?'block':'none';
  if($('btnResPendToggle')) $('btnResPendToggle').textContent=_resPendingOpen?'Hide ▴':'Show ▾';
 });
 $('resAnSearch')?.addEventListener('input',e=>{ _resStage1Search=e.target.value||''; applyStage1Filters(); });
 $('resAnFilters')?.addEventListener('click',e=>{
  const b=e.target.closest('[data-anf]'); if(!b) return;
  _resStage1Filter=b.dataset.anf||'all';
  $('resAnFilters').querySelectorAll('.res-fchip').forEach(x=>x.classList.toggle('on',x===b));
  applyStage1Filters();
 });
 $('btnResAnExpandAll')?.addEventListener('click',()=>{
  const allOpen=analyzedMetaList.length>0&&analyzedMetaList.every(x=>_resExpandedKeys.has(x.rKey));
  if(allOpen) _resExpandedKeys.clear();
  else analyzedMetaList.forEach(x=>_resExpandedKeys.add(x.rKey));
  const tbody=$('resAnTbody');
  if(tbody){
   tbody.querySelectorAll('tr.res-an-hdr').forEach(tr=>tr.classList.toggle('is-open',!allOpen));
   tbody.querySelectorAll('tr.res-an-child-row, tr.res-an-subgrp-row').forEach(tr=>tr.classList.toggle('is-collapsed',allOpen));
  }
  if($('btnResAnExpandAll')) $('btnResAnExpandAll').textContent=allOpen?'Expand All':'Collapse All';
 });
 $('resAnTbody')?.addEventListener('click',e=>{
  if(e.target.closest('button, a, input, select')) return;
  const hdr=e.target.closest('tr.res-an-hdr'); if(!hdr) return;
  const rKey=hdr.dataset.anitem||''; if(!rKey) return;
  const openNow=!_resExpandedKeys.has(rKey);
  if(openNow) _resExpandedKeys.add(rKey); else _resExpandedKeys.delete(rKey);
  hdr.classList.toggle('is-open',openNow);
  $('resAnTbody').querySelectorAll(`tr[data-parentkey="${CSS.escape(rKey)}"]`).forEach(tr=>tr.classList.toggle('is-collapsed',!openNow));
  if($('btnResAnExpandAll')){
   const allOpenNow=analyzedMetaList.length>0&&analyzedMetaList.every(x=>_resExpandedKeys.has(x.rKey));
   $('btnResAnExpandAll').textContent=allOpenNow?'Collapse All':'Expand All';
  }
 });
 $('btnCresIncludeAllNs')?.addEventListener('click',e=>{
  const nsAmt=unNsKeys.reduce((s,rk)=>{
   const it=customItemMetaMap.get(rk); if(!it) return s;
   return s+(+itemQtyMetaMap.get(rk)||0)*(+calcFinalRate(it)||+it.rate||0);
  },0);
  openResConfirmPopover(e.currentTarget,{
   title:'Include All NS Items as Direct?',
   subtitle:`Adds ${unNsKeys.length} Non-Scheduled item(s) at 1.000 direct factor so they flow into Abstract & Justification.`,
   metrics:[{label:'NS Items',value:String(unNsKeys.length)},{label:'Total Base Value',value:`₹${f2(nsAmt)}`}],
   note:'You can replace any item with a detailed Material/Labour breakdown anytime.',
   confirmLabel:`Include ${unNsKeys.length} NS Item${unNsKeys.length===1?'':'s'}`,
   onConfirm:()=>{
    p.estimate.customResRecipes=p.estimate.customResRecipes||{};
    const prevCust=JSON.parse(JSON.stringify(p.estimate.customResRecipes));
    let added=0;
    unNsKeys.forEach(rKey=>{
     const it=customItemMetaMap.get(rKey); if(!it)return;
     const rtVal=+calcFinalRate(it)||+it.rate||0;
     p.estimate.customResRecipes[rKey]=[{resId:`cust_${rKey}_0`,name:`${it.desc||it.code||'NS Item'} (Direct Resource)`,type:'Material',unit:it.unit||'Unit',rate:rtVal,factor:1}];
     added++;
    });
    saveProjectsLocal();
    toast(`Included ${added} NS item(s) as Direct Resources`,{
     actionLabel:'Undo',
     onAction:()=>{ p.estimate.customResRecipes=prevCust; saveProjectsLocal(); mountResourcesIntoContainer(targetEl,p,sc); }
    });
    mountResourcesIntoContainer(targetEl,p,sc);
   }
  });
 });
 targetEl.querySelectorAll('[data-cressofficial]').forEach(btn=>{
  btn.onclick=()=>{
   const rKey=btn.dataset.cressofficial;
   const prevProj=p.estimate.customResRecipes?.[rKey]?JSON.parse(JSON.stringify(p.estimate.customResRecipes[rKey])):null;
   const it=customItemMetaMap.get(rKey);
   const pk=String(it?.isNs?rKey.toUpperCase():(it?.code||'')).trim().toUpperCase();
   const prevUser=(pk&&PREFS?.userResFactors?.[pk])?JSON.parse(JSON.stringify(PREFS.userResFactors[pk])):null;
   if(p.estimate.customResRecipes) delete p.estimate.customResRecipes[rKey];
   if(PREFS?.userResFactors&&pk){
    delete PREFS.userResFactors[pk];
    if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();
   }
   saveProjectsLocal();
   toast('Switched back to Verified Official factors',{
    actionLabel:'Undo',
    onAction:()=>{
     if(prevProj){p.estimate.customResRecipes=p.estimate.customResRecipes||{};p.estimate.customResRecipes[rKey]=prevProj;}
     if(prevUser&&pk){PREFS.userResFactors=PREFS.userResFactors||{};PREFS.userResFactors[pk]=prevUser;if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();}
     saveProjectsLocal();
     mountResourcesIntoContainer(targetEl,p,sc);
    }
   });
   mountResourcesIntoContainer(targetEl,p,sc);
  };
 });
 targetEl.querySelectorAll('[data-cresdirect]').forEach(btn=>{
  btn.onclick=()=>{
   const rKey=btn.dataset.cresdirect, it=customItemMetaMap.get(rKey); if(!it)return;
   const rtVal=+calcFinalRate(it)||+it.rate||0;
   p.estimate.customResRecipes=p.estimate.customResRecipes||{};
   const prevRec=p.estimate.customResRecipes[rKey]?JSON.parse(JSON.stringify(p.estimate.customResRecipes[rKey])):null;
   p.estimate.customResRecipes[rKey]=[{resId:`cust_${rKey}_0`,name:`${it.desc||it.code||'NS Item'} (Direct Resource)`,type:'Material',unit:it.unit||'Unit',rate:rtVal,factor:1}];
   saveProjectsLocal();
   toast(`Added 1.000 Direct Resource for ${it.code||'NS'}`,{
    actionLabel:'Undo',
    onAction:()=>{
     if(prevRec) p.estimate.customResRecipes[rKey]=prevRec;
     else delete p.estimate.customResRecipes[rKey];
     saveProjectsLocal();
     mountResourcesIntoContainer(targetEl,p,sc);
    }
   });
   mountResourcesIntoContainer(targetEl,p,sc);
  };
 });
 targetEl.querySelectorAll('[data-cresflag]').forEach(btn=>{
  btn.onclick=()=>{
   const code=btn.dataset.cresflag;
   openResFlagPopover(btn,code,()=>mountResourcesIntoContainer(targetEl,p,sc));
  };
 });
 targetEl.querySelectorAll('[data-creskey]').forEach(btn=>{
  btn.onclick=()=>{
   const rKey=btn.dataset.creskey, it=customItemMetaMap.get(rKey);
   if(!it) return;
   const codeUp=String(it.code||'').trim().toUpperCase();
   const commEntry=!it.isNs&&commFactorsMap instanceof Map?(commFactorsMap.get(codeUp)||null):null;
   const onSaved=()=>mountResourcesIntoContainer(targetEl,p,sc);
   if(typeof window.openQuickFactorBuilder==='function'){
    window.openQuickFactorBuilder({
     rKey,it,resMap:resourceMap,onSaved,
     officialSeed:officialRecsMap.get(rKey)||null,
     itemQtyVal:itemQtyMetaMap.get(rKey)||0,
     communityEntry:commEntry,aorSheetsMap,recipeMap
    });
   } else {
    openCustomResModal(rKey,it,resourceMap,onSaved,officialRecsMap.get(rKey)||null);
   }
  };
 });
 const switchResStep=rt=>{
  _resActiveStep=rt||'analysis';
  $('resRptTabs')?.querySelectorAll('[data-rtab]').forEach(x=>{
   const on=x.dataset.rtab===_resActiveStep;
   x.classList.toggle('on',on);
   x.setAttribute('aria-selected',String(on));
  });
  if($('rtab-analysis')) $('rtab-analysis').style.display=_resActiveStep==='analysis'?'block':'none';
  if($('rtab-abstract')) $('rtab-abstract').style.display=_resActiveStep==='abstract'?'block':'none';
  if($('rtab-justification')) $('rtab-justification').style.display=_resActiveStep==='justification'?'block':'none';
  if($('btnResStepNext')) $('btnResStepNext').textContent=nextBtnLabel(_resActiveStep);
  if(_resActiveStep==='justification'&&justDirty){
   const jw=$('rtab-justification');
   if(jw) jw.innerHTML=gateStripHtml+renderJustTable();
   justDirty=false;
  }
 };
 $('resRptTabs').onclick=ev=>{const b=ev.target.closest('[data-rtab]');if(!b)return;switchResStep(b.dataset.rtab);};
 $('btnResStepNext')?.addEventListener('click',()=>{
  if(_resActiveStep==='analysis') switchResStep('abstract');
  else if(_resActiveStep==='abstract') switchResStep('justification');
  else $('btnRepPrint')?.click();
 });
 targetEl.querySelectorAll('[data-resjump-pend]').forEach(btn=>{
  btn.addEventListener('click',()=>{
   _resPendingOpen=true;
   switchResStep('analysis');
   if($('resPendBody')) $('resPendBody').style.display='block';
   if($('btnResPendToggle')) $('btnResPendToggle').textContent='Hide ▴';
   $('resPendingBanner')?.scrollIntoView({behavior:'smooth',block:'nearest'});
  });
 });
 $('repBillResModeToggle')?.addEventListener('click',ev=>{const b=ev.target.closest('[data-brm]');if(!b)return;REP_BILL_RES_MODE=b.dataset.brm;mountResourcesIntoContainer(targetEl,p,sc);});
 const rerenderAbsKeepScroll=()=>{
  const scEl=$('workspaceScroll'), st=scEl?scEl.scrollTop:0;
  $('rtab-abstract').innerHTML=gateStripHtml+renderAbsTable();
  $('rtab-justification').innerHTML=gateStripHtml+renderJustTable();
  const rt=computeAbsTotals();
  const rH=rt.totMatHsr+rt.totLabHsr+rt.totMachHsr, rF=rt.totMatFin+rt.totLabFin+rt.totMachFin, rD=rH-rF;
  const rPct=rH>0?(((rF-rH)/rH)*100):0, rLbl=Math.abs(rD)<1?'At Par':`${rPct>=0?'+':''}${rPct.toFixed(1)}% vs HSR`;
  if($('resStep2Sub')){
   $('resStep2Sub').textContent=`${rt.covCnt}/${totalResCntAll} priced`;
   $('resStep2Sub').className=`res-step-sub${totalResCntAll>0&&rt.covCnt===totalResCntAll?' is-ok':(rt.covCnt>0?' is-info':'')}`;
  }
  if($('resStep3Sub')){
   $('resStep3Sub').textContent=rLbl;
   $('resStep3Sub').className=`res-step-sub${Math.abs(rD)<1?'':(rD<0?' is-warn':' is-ok')}`;
  }
  justDirty=false;
  if(scEl) scEl.scrollTop=st;
 };
 const saveManualRowsToLib=async (targetIds=null, overrideLoc=null)=>{
  if(typeof window.saveSingleLocalRateFromAbstract!=='function'){toast('Local Rates library unavailable');return;}
  const dist=String(overrideLoc?.district??p.meta?.district??PREFS.district??'').trim();
  const blk=String(overrideLoc?.block??p.meta?.tehsil??PREFS.block??'').trim();
  const area=(overrideLoc?.area??p.meta?.area??PREFS.area??'rural')==='urban'?'urban':'rural';
  const dept=String(overrideLoc?.dept??p.meta?.dept??PREFS.dept??'Haryana PWD (B&R)').trim()||'Haryana PWD (B&R)';
  const gst=overrideLoc?.gst==='incl'?'incl':'excl';
  const brand=String(overrideLoc?.brand??'').trim();
  if(!dist||!blk){
   resSaveBarDismissed=false; resSaveDrawerOpen=true;
   rerenderAbsKeepScroll();
   toast('Enter District & Block / Tehsil in the bar below to save');
   return;
  }
  let saved=0;
  const entries=[...summaryMap.values()].filter(v=>{
   const nid=normResId(v.id);
   if(nid.startsWith('CUST_')||nid.startsWith('DAR_')) return false;
   if(targetIds&&!targetIds.includes(nid)) return false;
   const rr=resolveResRowRate(v);
   return rr.hasLoc&&rr.source==='manual'&&!rr.syncedToLib&&+rr.locRate>0;
  });
  for(const v of entries){
   const rr=resolveResRowRate(v);
   await window.saveSingleLocalRateFromAbstract({
    resource_code:rr.nid, resource_name:v.name, category:v.type,
    hsr_unit:v.unit, hsr_rate:+v.rate||0,
    local_unit:rr.lUnit||v.unit, conv_factor:+rr.cFac>0?+rr.cFac:1,
    local_rate:+rr.locRate, gst_mode:gst,
    district:dist, block_tehsil:blk, dept, area_type:area, brand_source:brand,
    rate_date:rr.rateDate||new Date().toISOString().slice(0,10)
   });
   p.estimate.resOverrides[rr.nid]={
    ...(p.estimate.resOverrides[rr.nid]||{}),
    localUnit:rr.lUnit||v.unit, factor:+rr.cFac>0?+rr.cFac:1, localRate:+rr.locRate,
    district:dist, block:blk, area, dept, brand, source:'local_lib', syncedToLib:true, cleared:false
   };
   saved++;
  }
  if(saved){
   resSaveDrawerOpen=false;
   saveProjectsLocal();
   rerenderAbsKeepScroll();
   toast(`Saved ${saved} rate${saved===1?'':'s'} to Local Library (${dist} · ${blk})!`);
  }
 };
 const rerenderJustOnly=()=>{
  const jw=$('rtab-justification');
  if(jw) jw.innerHTML=gateStripHtml+renderJustTable();
  justDirty=false;
 };
 $('rtab-justification').onclick=async ev=>{
  const jumpPend=ev.target.closest('[data-resjump-pend]');
  if(jumpPend){
   _resPendingOpen=true;
   switchResStep('analysis');
   if($('resPendBody')) $('resPendBody').style.display='block';
   if($('btnResPendToggle')) $('btnResPendToggle').textContent='Hide ▴';
   $('resPendingBanner')?.scrollIntoView({behavior:'smooth',block:'nearest'});
   return;
  }
  const jumpStep=ev.target.closest('[data-resjump-step]');
  if(jumpStep){ switchResStep(jumpStep.dataset.resjumpStep); return; }
  const optsBtn=ev.target.closest('#btnJustPrintOpts');
  if(optsBtn){ openJustPrintOptsPopover(optsBtn,p,rerenderJustOnly); return; }
  const revBtn=ev.target.closest('#btnJustSigRev');
  if(revBtn){
   p.meta=p.meta||{};
   p.meta.sigRev=!isProjectSigReversed(p);
   saveProjectsLocal();
   syncRcePrtSigRevUI(p);
   rerenderJustOnly();
   toast(`Signatory order: ${p.meta.sigRev?'EE → SDE → JE':'JE → SDE → EE'}`);
   return;
  }
  if(ev.target.closest('#btnJustCopySummary')){
   try{
    await navigator.clipboard.writeText(window._cmLastJustSummary||'');
    toast('Copied Justification summary!');
   }catch(_){ toast('Clipboard copy unavailable'); }
   return;
  }
  if(ev.target.closest('#btnJustCsv')){ $('btnRepCsv')?.click(); return; }
  if(ev.target.closest('#btnJustPrint')){ $('btnRepPrint')?.click(); return; }
 };
 $('rtab-abstract').onchange=ev=>{
  const el=ev.target;
  if(!el.dataset.resid)return;
  const rid=normResId(el.dataset.resid);
  const v=summaryMap.get(rid)||[...summaryMap.values()].find(x=>normResId(x.id)===rid);
  const prevRr=v?resolveResRowRate(v):null;
  const cur={...(p.estimate.resOverrides[rid]||{})};
  if(el.dataset.resf==='localUnit'){
   cur.localUnit=el.value;
   const facEl=$(`abs_fac_${rid}`);
   if(facEl&&facEl.value!==''&&!isNaN(+facEl.value)) cur.factor=+facEl.value;
   if(prevRr?.hasLoc&&prevRr.source==='auto_lib'){
    cur.localRate=prevRr.locRate; cur.rateDate=prevRr.rateDate; cur.district=prevRr.district; cur.block=prevRr.block; cur.area=prevRr.area; cur.dept=prevRr.dept; cur.source='local_lib'; cur.syncedToLib=true; cur.cleared=false;
   }
  } else if(el.dataset.resf==='factor'){
   cur.factor=el.value!==''?+el.value:'';
   if(prevRr?.hasLoc&&prevRr.source==='auto_lib'){
    cur.localUnit=prevRr.lUnit; cur.localRate=prevRr.locRate; cur.rateDate=prevRr.rateDate; cur.district=prevRr.district; cur.block=prevRr.block; cur.area=prevRr.area; cur.dept=prevRr.dept; cur.source='local_lib'; cur.syncedToLib=true; cur.cleared=false;
   }
  } else if(el.dataset.resf==='localRate'){
   if(el.value===''){
    cur.localRate=''; cur.cleared=true; cur.source='cleared'; cur.syncedToLib=false;
   } else {
    cur.localRate=+el.value; cur.cleared=false; cur.source='manual'; cur.syncedToLib=false; cur.rateDate=new Date().toISOString().slice(0,10);
    if(prevRr&&cur.localUnit===undefined&&prevRr.lUnit) cur.localUnit=prevRr.lUnit;
    if(prevRr&&cur.factor===undefined&&prevRr.cFac) cur.factor=prevRr.cFac;
    resSaveBarDismissed=false;
   }
  } else {
   cur[el.dataset.resf]=el.type==='number'&&el.value!==''?+el.value:el.value;
  }
  p.estimate.resOverrides[rid]=cur;
  saveProjectsLocal();
  patchAbsRowAndTotals(rid,el);
 };
 $('rtab-abstract').onkeydown=ev=>{
  if(ev.key!=='Enter') return;
  const el=ev.target;
  if(el?.matches?.('input[data-resf="localRate"], input[data-resf="factor"]')){
   ev.preventDefault();
   const all=[...$('rtab-abstract').querySelectorAll('input[data-resf="localRate"]')];
   const curRow=el.closest('tr');
   const curRateInp=curRow?.querySelector('input[data-resf="localRate"]');
   const ci=all.indexOf(curRateInp);
   el.dispatchEvent(new Event('change',{bubbles:true}));
   const next=all[ev.shiftKey?ci-1:ci+1];
   if(next){next.focus();next.select?.();}
   return;
  }
  if(el?.matches?.('input[data-resf="localUnit"]')){
   const dd=$('lrUnitComboDrop');
   if(dd&&dd.style.display!=='none') return;
   ev.preventDefault();
   const facEl=el.dataset.facId?$(el.dataset.facId):null;
   if(facEl){facEl.focus();facEl.select?.();}
   else{
    const lrEl=el.closest('tr')?.querySelector('input[data-resf="localRate"]');
    if(lrEl){lrEl.focus();lrEl.select?.();}
   }
  }
 };
 $('rtab-abstract').onclick=async ev=>{
  const mapBtn=ev.target.closest('[data-resmap]');
  if(mapBtn){ window.openDistrictRateMapDrawer?.({resCode:normResId(mapBtn.dataset.resmap),source:'abstract'}); return; }
  if(ev.target.closest('#btnAbsRateRules')){ window.openRateRulesModal?.({onApplied:()=>mountResourcesIntoContainer(targetEl,p,sc)}); return; }
  if(ev.target.closest('#btnAbsMoreMenu')){
   ev.stopPropagation();
   const d=$('absMoreDrop'); if(!d) return;
   d.style.display=d.style.display==='block'?'none':'block';
   return;
  }
  if(ev.target.closest('#btnAbsOpenMap')){ if($('absMoreDrop')) $('absMoreDrop').style.display='none'; window.openDistrictRateMapDrawer?.({source:'abstract'}); return; }
 if($('absMoreDrop')&&$('absMoreDrop').style.display==='block'&&!ev.target.closest('#absMoreDrop')&&!ev.target.closest('#btnAbsMoreMenu')) $('absMoreDrop').style.display='none';
  const saveOneBtn=ev.target.closest('[data-ressaveone]');
  if(saveOneBtn){ await saveManualRowsToLib([normResId(saveOneBtn.dataset.ressaveone)]); return; }
  if(ev.target.closest('#btnResQuickDetails')){ resSaveDrawerOpen=!resSaveDrawerOpen; rerenderAbsKeepScroll(); return; }
  if(ev.target.closest('#btnResQuickDismiss')){ resSaveBarDismissed=true; rerenderAbsKeepScroll(); return; }
  if(ev.target.closest('#btnResQuickSaveAll')){ await saveManualRowsToLib(null); return; }
  if(ev.target.closest('#btnResQuickDrawerSave')){
   await saveManualRowsToLib(null,{
    district:$('rqDist')?.value||'', block:$('rqBlock')?.value||'',
    area:$('rqArea')?.value||'rural', dept:$('rqDept')?.value||'Haryana PWD (B&R)',
    gst:$('rqGst')?.value||'excl', brand:$('rqBrand')?.value||''
   });
   return;
  }
  const unitBtn=ev.target.closest('[data-resunitpop]');
  if(unitBtn){
   const rid=normResId(unitBtn.dataset.resunitpop);
   const v=summaryMap.get(rid)||[...summaryMap.values()].find(x=>normResId(x.id)===rid);
   if(!v) return;
   const rr=resolveResRowRate(v);
   openResUnitPopover(unitBtn,v,rr,(newUnit,newFac)=>{
    const cur={...(p.estimate.resOverrides[rid]||{})};
    cur.localUnit=newUnit;
    cur.factor=newFac;
    if(rr.hasLoc&&rr.source==='auto_lib'){
     cur.localRate=rr.locRate; cur.rateDate=rr.rateDate; cur.district=rr.district; cur.block=rr.block; cur.area=rr.area; cur.dept=rr.dept; cur.source='local_lib'; cur.syncedToLib=true; cur.cleared=false;
    }
    p.estimate.resOverrides[rid]=cur;
    if(typeof PREFS==='object'&&PREFS&&newUnit.toLowerCase()!==String(v.unit||'').toLowerCase()){
     PREFS.customUnitConvMap=PREFS.customUnitConvMap||{};
     PREFS.customUnitConvMap[`${rid}|${newUnit.toLowerCase()}`]=newFac;
     if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();
    }
    saveProjectsLocal();
    patchAbsRowAndTotals(rid,unitBtn);
   });
   return;
  }
  const clrBtn=ev.target.closest('[data-resclear]');
  if(clrBtn){
   const rid=normResId(clrBtn.dataset.resclear);
   const prevOv=p.estimate.resOverrides[rid]?JSON.parse(JSON.stringify(p.estimate.resOverrides[rid])):null;
   p.estimate.resOverrides[rid]={localRate:'',cleared:true,source:'cleared',syncedToLib:false};
   saveProjectsLocal();
   rerenderAbsKeepScroll();
   toast(`Cleared local rate for ${rid} (reverted to HSR)`,{
    actionLabel:'Undo',
    onAction:()=>{
     if(prevOv) p.estimate.resOverrides[rid]=prevOv;
     else delete p.estimate.resOverrides[rid];
     saveProjectsLocal();
     rerenderAbsKeepScroll();
    }
   });
   return;
  }
  const commBtn=ev.target.closest('[data-rescomm]');
  if(commBtn){
   const rid=normResId(commBtn.dataset.rescomm);
   const cm=commSummaryMap.get(rid); if(!cm) return;
   p.estimate.resOverrides[rid]={
    ...(p.estimate.resOverrides[rid]||{}),
    localUnit:cm.hsr_unit||'',factor:1,localRate:+cm.avg_rate||0,
    rateDate:String(cm.latest_rate_date||new Date().toISOString().slice(0,10)).slice(0,10),
    district:cm.scopeLabel||'Haryana',dept:cm.matchDetail||'',source:'community',cleared:false,syncedToLib:false
   };
   saveProjectsLocal();
   rerenderAbsKeepScroll();
   toast(`Applied ${cm.scopeLabel} Avg ₹${f2(+cm.avg_rate)} for ${rid}`);
   return;
  }
  const updBtn=ev.target.closest('[data-resupdate]');
  if(updBtn){
   const rid=normResId(updBtn.dataset.resupdate);
   const m=typeof window.findBestLocalRate==='function'?window.findBestLocalRate(rid,p.meta):null;
   if(!m?.rec) return;
   const r=m.rec;
   p.estimate.resOverrides[rid]={
    ...(p.estimate.resOverrides[rid]||{}),
    localUnit:r.local_unit||r.hsr_unit||'',factor:+r.conv_factor>0?+r.conv_factor:1,localRate:+r.local_rate||0,
    rateDate:String(r.rate_date||new Date().toISOString().slice(0,10)).slice(0,10),
    gstMode:r.gst_mode||'excl',district:r.district||'',block:r.block_tehsil||'',area:r.area_type||'',dept:r.dept||'',brand:r.brand_source||'',source:'local_lib',syncedToLib:true,cleared:false
   };
   saveProjectsLocal();
   rerenderAbsKeepScroll();
   toast(`Updated ${rid} from Local Rates (${r.district||'Lib'})`);
   return;
  }
  const applyBtn=ev.target.closest('#btnApplyLocalRates');
  if(applyBtn){
   if(typeof window.applyLocalRatesToProject!=='function'){toast('Local Rates library unavailable');return;}
   let willApply=0, otherDist=0, expiredCnt=0, curFinTot=0, projFinTot=0;
   summaryMap.forEach(v=>{
    const m=computeAbsRowMetrics(v);
    curFinTot+=m.finAmt;
    const lm=typeof window.findBestLocalRate==='function'?window.findBestLocalRate(m.nid,p.meta):null;
    if(lm?.rec){
     willApply++;
     if(lm.matchTier==='other_district') otherDist++;
     const fac=+lm.rec.conv_factor>0?+lm.rec.conv_factor:1;
     const ruleRes=window.evaluateRateRule(v.rate/fac,+lm.rec.local_rate||0,rateCapCfg);
     projFinTot+=Math.round(v.totalQty*fac*ruleRes.effRate);
    } else {
     if(lm?.hasExpiredOnly) expiredCnt++;
     projFinTot+=m.finAmt;
    }
   });
   if(!willApply){
    toast(expiredCnt?`No fresh library rates (${expiredCnt} expired >1y skipped)`:'No matching Local Library rates found');
    return;
   }
   const delta=projFinTot-curFinTot;
   const dPct=curFinTot>0?((delta/curFinTot)*100):0;
   const notes=[];
   if(otherDist) notes.push(`${otherDist} from nearest district`);
   if(expiredCnt) notes.push(`${expiredCnt} expired >1y skipped`);
   openResConfirmPopover(applyBtn,{
    title:'Apply Fresh Library Rates?',
    subtitle:`Locks ${willApply} saved rate(s) from your Local Rates Library into this project.`,
    metrics:[
     {label:'Rates to Lock',value:String(willApply)},
     {label:'Estimated Impact',value:`${delta>=0?'+':'-'}₹${f2(Math.abs(delta))} (${dPct>=0?'+':''}${dPct.toFixed(1)}%)`,tone:delta>0?'warn':(delta<0?'ok':'')}
    ],
    note:notes.length?notes.join(' · '):'Manual entries for uncovered resources stay intact.',
    confirmLabel:`Apply ${willApply} Rate${willApply===1?'':'s'}`,
    onConfirm:async()=>{
     const prevOverrides=JSON.parse(JSON.stringify(p.estimate.resOverrides||{}));
     const allowedCodes=[...summaryMap.keys()].map(normResId);
     const {appliedCount}=await window.applyLocalRatesToProject(p,{allowedCodes});
     saveProjectsLocal();
     rerenderAbsKeepScroll();
     toast(`Locked ${appliedCount} local rate(s)`,{
      actionLabel:'Undo',
      onAction:()=>{ p.estimate.resOverrides=prevOverrides; saveProjectsLocal(); rerenderAbsKeepScroll(); }
     });
    }
   });
   return;
  }
  const fillCommBtn=ev.target.closest('#btnFillCommRates');
  if(fillCommBtn){
   let cnt=0, curFinTot=0, projFinTot=0;
   summaryMap.forEach(v=>{
    const m=computeAbsRowMetrics(v);
    curFinTot+=m.finAmt;
    if(!m.rr.hasLoc&&m.rr.commRec){
     cnt++;
     const ruleRes=window.evaluateRateRule(v.rate,+m.rr.commRec.avg_rate||0,rateCapCfg);
     projFinTot+=Math.round(v.totalQty*ruleRes.effRate);
    } else {
     projFinTot+=m.finAmt;
    }
   });
   if(!cnt){ toast('All uncovered rows already filled'); return; }
   const delta=projFinTot-curFinTot;
   const dPct=curFinTot>0?((delta/curFinTot)*100):0;
   openResConfirmPopover(fillCommBtn,{
    title:'Fill Community Market Averages?',
    subtitle:`Fills ${cnt} uncovered resource(s) using anonymized district/Haryana averages.`,
    metrics:[
     {label:'Resources to Fill',value:String(cnt)},
     {label:'Estimated Impact',value:`${delta>=0?'+':'-'}₹${f2(Math.abs(delta))} (${dPct>=0?'+':''}${dPct.toFixed(1)}%)`,tone:delta>0?'warn':(delta<0?'ok':'')}
    ],
    note:'Existing entered and saved library rates stay untouched.',
    confirmLabel:`Apply ${cnt} Rate${cnt===1?'':'s'}`,
    onConfirm:()=>{
     const prevOverrides=JSON.parse(JSON.stringify(p.estimate.resOverrides||{}));
     let filled=0;
     summaryMap.forEach(v=>{
      const rr=resolveResRowRate(v);
      if(!rr.hasLoc&&rr.commRec){
       p.estimate.resOverrides[rr.nid]={
        ...(p.estimate.resOverrides[rr.nid]||{}),
        localUnit:rr.commRec.hsr_unit||v.unit||'',factor:1,localRate:+rr.commRec.avg_rate||0,
        rateDate:String(rr.commRec.latest_rate_date||new Date().toISOString().slice(0,10)).slice(0,10),
        district:rr.commRec.scopeLabel||'Haryana',dept:rr.commRec.matchDetail||'',source:'community',cleared:false,syncedToLib:false
       };
       filled++;
      }
     });
     saveProjectsLocal();
     rerenderAbsKeepScroll();
     toast(`Filled ${filled} resource(s) with community averages`,{
      actionLabel:'Undo',
      onAction:()=>{ p.estimate.resOverrides=prevOverrides; saveProjectsLocal(); rerenderAbsKeepScroll(); }
     });
    }
   });
   return;
  }
  if(ev.target.closest('#btnOpenLocalRatesTab')){
   if(typeof window.openLocalRatesPendingTab==='function') window.openLocalRatesPendingTab('proj_pending');
   else switchView('hsr');
   return;
  }
  if(ev.target.closest('#btnSyncLocalRates')){
   if(typeof window.syncProjectOverridesToLocalRates!=='function'){toast('Local Rates library unavailable');return;}
   const res=await window.syncProjectOverridesToLocalRates(p);
   if(res.missingLocation){toast('Set District / UT in Project Details or Profile before syncing to Local Library');return;}
   const extra=res.skippedCustom?` (${res.skippedCustom} custom/NS skipped)`:'';
   toast(res.syncedCount?`Synced ${res.syncedCount} rate(s) to Local / Market Rates Library!${extra}`:`Enter at least one local market rate above first${extra}`);
   return;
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
  upgradeSearchableSelect($('repScopeSel'));
  syncSearchableSelect($('repScopeSel'));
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
 const showAnx=(ACTIVE_REP_TAB==='doq'&&(sc.kind==='estimate'||sc.kind==='bill'||sc.kind==='dnit'||sc.kind==='variation'));
 if($('repHideZeroWrap')) $('repHideZeroWrap').style.display=showZero?'inline-flex':'none';
 if($('repIncEiWrap')) $('repIncEiWrap').style.display=(showAnx&&sc.kind==='estimate'&&hasEiAnnexureData(p))?'inline-flex':'none';
 if($('repIncBbsWrap')) $('repIncBbsWrap').style.display=(showAnx&&typeof hasBbsAnnexureData==='function'&&hasBbsAnnexureData(p,sc.key))?'inline-flex':'none';
 if($('repIncCalcWrap')) $('repIncCalcWrap').style.display=(showAnx&&typeof window.hasAnyCalcAnnexureData==='function'&&window.hasAnyCalcAnnexureData(p,sc))?'inline-flex':'none';
 const hideZ=$('repHideZero')?$('repHideZero').checked:false;
 const incEi=$('repIncEi')?$('repIncEi').checked:true;
 const incBbs=$('repIncBbs')?$('repIncBbs').checked:true;
 const incCalc=$('repIncCalc')?$('repIncCalc').checked:true;

 if(ACTIVE_REP_TAB==='overview'){
  body.innerHTML=sc.kind==='bill'?buildBillOverviewHtml(p,sc):buildOverviewHtml(p);
 } else if(ACTIVE_REP_TAB==='doq'){
  body.innerHTML=sc.kind==='estimate'?buildDoqHtml(p,hideZ,incEi,incBbs,incCalc):buildBillScopeDoqHtml(p,sc,hideZ,incBbs,incCalc);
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
 replaceNavHistory();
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
$('repTabs')?.addEventListener('click',e=>{const b=e.target.closest('[data-reptab]');if(!b)return;ACTIVE_REP_TAB=b.dataset.reptab;renderReportsView();replaceNavHistory();});
['repHideZero','repIncEi','repIncBbs','repIncCalc'].forEach(id=>$(id)?.addEventListener('change',()=>renderReportsView()));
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
    return csvCell(txt);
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
 if(ACTIVE_REP_TAB==='annexures'&&typeof window.printAnnexuresPackage==='function'){
  window.printAnnexuresPackage(sc.key);
  return;
 }
 const titleMap={overview:`${sc.label} — Overview`,doq:`${sc.label} — Details of Quantity (DOQ)`,aoc:`${sc.label} — Abstract of Cost`,resources:`${sc.label} — Resources & Market Justification`,rce:'Rough Cost Estimate (RCE)',annexures:`${sc.label} — Annexures`};
 let title=titleMap[ACTIVE_REP_TAB]||`${sc.label} Report`, html=$('repCanvasBody').innerHTML, printOpts={};
 if(ACTIVE_REP_TAB==='rce'){
  title='Rough Cost Estimate (Plinth Area Rates)';
  html=buildRceDocumentHtml(p,{incAbs:true,incCond:rcePrevOpts.incCond,incDoq:rcePrevOpts.incDoq,incRules:rcePrevOpts.incRules,notes:p.rce.printNotes||'',notesMode:rcePrtNotesMode,hideMetaBox:true});
 } else if(ACTIVE_REP_TAB==='resources'){
  const rTab=$('resRptTabs')?.querySelector('button.on')?.dataset.rtab;
  if(rTab==='analysis'){title=`${sc.label} — Resource Analysis`;html=$('rtab-analysis')?.innerHTML||html;}
  else if(rTab==='abstract'){title=`${sc.label} — Resource Abstract`;html=$('rtab-abstract')?.innerHTML||html;}
  else if(rTab==='justification'){title=`${sc.label} — Market Rate Justification`;html=$('rtab-justification')?.innerHTML||html;printOpts={hideSigs:!_resJustOpts.incSigs};}
 }
 printDocument(title, html, 'portrait', printOpts);
});
$('btnRptDoq')?.addEventListener('click',()=>openReportsView('doq','estimate'));
$('rptIncEi')?.addEventListener('change',()=>{if(rptRenderFn)rptRenderFn();});
$('rptIncBbs')?.addEventListener('change',()=>{if(rptRenderFn)rptRenderFn();});
$('btnRptAoc')?.addEventListener('click',()=>openReportsView('aoc','estimate'));
$('btnRptRes')?.addEventListener('click',()=>openReportsView('resources','estimate'));

// Custom Factored Resource Analysis Modal (#customResModal) for NS / Un-analyzed Items
let cresDraft=[], cresCurKey='', cresCurProfileKey='', cresOnSaved=null, cresResPool=[];
let cresDropRowIdx=-1, cresDropInp=null, cresDropOpts=[], cresDropKbIdx=-1;
const normCresCat=t=>{
 const s=String(t||'').trim();
 if(/machin|plant/i.test(s)) return 'Plant & Machinery';
 if(/labou?r/i.test(s)) return 'Labour';
 return 'Material';
};
function getCustomResCatalog(){
 const seen=new Set(), out=[];
 const push=x=>{
  if(!x||!(x.name||x.desc)) return;
  const nm=String(x.name||x.desc).trim();
  const cat=normCresCat(x.type||x.kind);
  const k=`${String(x.id||x.code||'').toUpperCase()}|${nm.toLowerCase()}|${cat}`;
  if(seen.has(k)) return;
  seen.add(k);
  out.push({id:x.id||x.code||'',name:nm,type:cat,kind:cat,unit:x.unit||'Unit',rate:+x.rate||0,custom:true});
 };
 if(PREFS&&Array.isArray(PREFS.customResCatalog)) PREFS.customResCatalog.forEach(push);
 if(PREFS&&Array.isArray(PREFS.customResources)) PREFS.customResources.forEach(push);
 try{const ls=JSON.parse(localStorage.getItem('cm_custom_res_v1')||'[]');if(Array.isArray(ls))ls.forEach(push);}catch(_){}
 return out;
}
function saveCustomResToCatalog(obj){
 PREFS=PREFS||{};
 const merged=getCustomResCatalog();
 const nm=String(obj.name||'').trim(), cat=normCresCat(obj.type||obj.kind);
 const hit=merged.find(x=>String(x.name||'').trim().toLowerCase()===nm.toLowerCase()&&normCresCat(x.type)===cat);
 let entry;
 if(hit){
  hit.unit=obj.unit||hit.unit; hit.rate=+obj.rate||hit.rate;
  entry=hit;
 } else {
  entry={id:obj.id||`CUST_${cat.slice(0,3).toUpperCase()}_${Date.now().toString(36).toUpperCase()}`,name:nm,type:cat,kind:cat,unit:obj.unit||'Unit',rate:+obj.rate||0,custom:true};
  merged.unshift(entry);
 }
 PREFS.customResCatalog=merged;
 PREFS.customResources=merged;
 try{localStorage.setItem('cm_custom_res_v1',JSON.stringify(merged));}catch(_){}
 if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();
 return entry;
}
function getCresPoolForCat(cat){
 const target=normCresCat(cat), seen=new Set(), out=[];
 const push=x=>{
  if(!x||!x.name) return;
  if(normCresCat(x.type||x.kind)!==target) return;
  const k=`${String(x.id||'').toUpperCase()}|${String(x.name).trim().toLowerCase()}`;
  if(seen.has(k)) return;
  seen.add(k);
  out.push({id:x.id||'',name:String(x.name).trim(),type:target,unit:x.unit||'Unit',rate:+x.rate||0,custom:!!x.custom});
 };
 getCustomResCatalog().forEach(push);
 cresResPool.forEach(push);
 return out;
}
function getCresDrop(){
 let el=$('cresResDrop');
 if(!el){
  el=document.createElement('div');
  el.id='cresResDrop';
  el.className='cres-drop';
  el.style.display='none';
  el.setAttribute('role','listbox');
  document.body.appendChild(el);
  el.addEventListener('mousedown',e=>{
   const b=e.target.closest('[data-cropt]'); if(!b||cresDropRowIdx<0) return;
   e.preventDefault();
   applyCresDropChoice(+b.dataset.cropt);
  });
 }
 return el;
}
function hideCresDrop(){
 const el=$('cresResDrop'); if(el) el.style.display='none';
 cresDropRowIdx=-1; cresDropInp=null; cresDropOpts=[]; cresDropKbIdx=-1;
}
function posCresDrop(inp,drop){
 const r=inp.getBoundingClientRect();
 const w=Math.max(260,Math.round(r.width));
 const left=Math.min(window.innerWidth-w-8,Math.max(8,Math.round(r.left)));
 const below=window.innerHeight-r.bottom-10;
 drop.style.width=`${w}px`;
 drop.style.left=`${left}px`;
 if(below<160&&r.top>below){
  drop.style.top='auto'; drop.style.bottom=`${Math.round(window.innerHeight-r.top+4)}px`; drop.style.maxHeight=`${Math.max(120,Math.min(250,r.top-14))}px`;
 } else {
  drop.style.bottom='auto'; drop.style.top=`${Math.round(r.bottom+4)}px`; drop.style.maxHeight=`${Math.max(120,Math.min(250,below))}px`;
 }
}
function renderCresDropForRow(i,inp){
 const row=cresDraft[i]; if(!row||!inp) return;
 const cat=normCresCat(row.type);
 const raw=String(inp.value||'').trim(), q=raw.toLowerCase();
 const pool=getCresPoolForCat(cat);
 const matched=(q?pool.filter(x=>`${x.id} ${x.name} ${x.unit}`.toLowerCase().includes(q)):pool).slice(0,40);
 const exact=raw&&pool.some(x=>x.name.toLowerCase()===q);
 const opts=[];
 if(raw&&!exact) opts.push({create:true,name:raw,type:cat,unit:row.unit||'Unit',rate:+row.rate||0});
 matched.forEach(m=>opts.push({create:false,...m}));
 cresDropRowIdx=i; cresDropInp=inp; cresDropOpts=opts; cresDropKbIdx=opts.length?0:-1;
 const drop=getCresDrop();
 drop.innerHTML=opts.length
  ? opts.map((o,idx)=>o.create
    ? `<button type="button" class="cres-opt is-create${idx===cresDropKbIdx?' is-active':''}" data-cropt="${idx}"><span>+ Add New ${esc(cat)}: "${esc(o.name)}"</span><span class="pill pill-green" style="font-size:9px;padding:0 5px;">NEW</span></button>`
    : `<button type="button" class="cres-opt${idx===cresDropKbIdx?' is-active':''}" data-cropt="${idx}"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${o.custom?'<span class="pill pill-amber" style="font-size:8.5px;padding:0 4px;margin-right:4px;">MY</span>':(o.id?`<span class="mono" style="font-size:10px;color:var(--primary);margin-right:5px;">${esc(o.id)}</span>`:'')}${esc(o.name)}</span><span class="mu mono" style="font-size:10.5px;white-space:nowrap;">₹${f2(o.rate)}/${esc(o.unit)}</span></button>`
   ).join('')
  : `<div class="mu" style="padding:8px 10px;font-size:11.5px;">No ${esc(cat)} items yet — type a name to create one.</div>`;
 posCresDrop(inp,drop);
 drop.style.display='block';
}
function applyCresDropChoice(optIdx){
 const opt=cresDropOpts[optIdx];
 const row=cresDraft[cresDropRowIdx];
 if(!opt||!row){hideCresDrop();return;}
 if(opt.create){
  const saved=saveCustomResToCatalog({name:opt.name,type:opt.type,unit:row.unit||'Unit',rate:+row.rate||0});
  row.resId=saved.id; row.name=saved.name; row.type=saved.type;
  toast(`Added "${saved.name}" under ${saved.type}`);
 } else {
  row.resId=opt.id||row.resId; row.name=opt.name; row.type=normCresCat(opt.type);
  row.unit=opt.unit||row.unit; row.rate=+opt.rate||0;
 }
 hideCresDrop();
 renderCresRows();
}
function renderCresRows(){
 const body=$('cresBody'); if(!body)return;
 let tot=0;
 body.innerHTML=cresDraft.map((r,i)=>{
  const cat=normCresCat(r.type); r.type=cat;
  const amt=(+r.factor||0)*(+r.rate||0); tot+=amt;
  return `<tr>
   <td><select onchange="onCresCatChange(${i},this.value)">
    <option value="Material" ${cat==='Material'?'selected':''}>Material</option>
    <option value="Labour" ${cat==='Labour'?'selected':''}>Labour</option>
    <option value="Plant & Machinery" ${cat==='Plant & Machinery'?'selected':''}>Plant &amp; Machinery</option>
   </select></td>
   <td><div class="cres-pick-wrap"><input value="${esc(r.name)}" data-crespick="${i}" placeholder="Search or add ${esc(cat)}..." autocomplete="off"><span class="material-icons cres-pick-chev" aria-hidden="true">expand_more</span></div></td>
   <td><input value="${esc(r.unit)}" placeholder="Unit" oninput="cresDraft[${i}].unit=this.value"></td>
   <td><input type="number" step="0.0001" class="mm-num" value="${r.factor}" oninput="cresDraft[${i}].factor=+this.value||0;updateCresSum()"></td>
   <td><input type="number" step="0.01" class="mm-num" value="${r.rate}" oninput="cresDraft[${i}].rate=+this.value||0;updateCresSum()"></td>
   <td class="r mono" id="cresRowAmt_${i}" style="padding:4px 7px;font-weight:600;">₹${f2(amt)}</td>
   <td class="c"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="hideCresDrop();cresDraft.splice(${i},1);renderCresRows()">×</button></td>
  </tr>`;
 }).join('')||'<tr><td colspan="7" class="c mu" style="padding:12px;">Click "+ Add Row", "1.000 × Direct", or a Quick Split preset above.</td></tr>';
 if($('cresSumPill')) $('cresSumPill').textContent=`Analysed Cost / Unit: ₹ ${f2(tot)}`;
}
window.hideCresDrop=hideCresDrop;
window.onCresCatChange=(i,val)=>{
 cresDraft[i].type=normCresCat(val);
 cresDraft[i].resId='';
 hideCresDrop();
 renderCresRows();
};
window.updateCresSum=()=>{
 let tot=0;
 cresDraft.forEach((r,i)=>{
  const amt=(+r.factor||0)*(+r.rate||0); tot+=amt;
  const c=$(`cresRowAmt_${i}`); if(c) c.textContent='₹'+f2(amt);
 });
 if($('cresSumPill')) $('cresSumPill').textContent=`Analysed Cost / Unit: ₹ ${f2(tot)}`;
};
if(!window._cresDropBound){
 window._cresDropBound=true;
 document.addEventListener('focusin',e=>{const inp=e.target.closest?.('input[data-crespick]');if(inp)renderCresDropForRow(+inp.dataset.crespick,inp);});
 document.addEventListener('input',e=>{const inp=e.target.closest?.('input[data-crespick]');if(inp){const idx=+inp.dataset.crespick;if(cresDraft[idx])cresDraft[idx].name=inp.value;renderCresDropForRow(idx,inp);}});
 document.addEventListener('click',e=>{
  const inp=e.target.closest?.('input[data-crespick]');
  if(inp){renderCresDropForRow(+inp.dataset.crespick,inp);return;}
  const drop=$('cresResDrop'); if(drop&&drop.style.display!=='none'&&!drop.contains(e.target)) hideCresDrop();
 });
 document.addEventListener('keydown',e=>{
  if(!cresDropInp||e.target!==cresDropInp) return;
  const drop=$('cresResDrop'); if(!drop||drop.style.display==='none') return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   if(!cresDropOpts.length) return;
   e.preventDefault();
   cresDropKbIdx=e.key==='ArrowDown'?(cresDropKbIdx+1)%cresDropOpts.length:(cresDropKbIdx<=0?cresDropOpts.length-1:cresDropKbIdx-1);
   drop.querySelectorAll('[data-cropt]').forEach((b,idx)=>{b.classList.toggle('is-active',idx===cresDropKbIdx);if(idx===cresDropKbIdx)b.scrollIntoView({block:'nearest'});});
  } else if(e.key==='Enter'){
   if(cresDropKbIdx>=0&&cresDropOpts[cresDropKbIdx]){e.preventDefault();applyCresDropChoice(cresDropKbIdx);}
  } else if(e.key==='Escape'){hideCresDrop();}
 });
}
function openCustomResModal(rKey, it, resMap, onSaved, officialSeed=null){
 const p=curProj(); if(!p||!it)return;
 cresCurKey=rKey;
 cresCurProfileKey=String(it.isNs?rKey.toUpperCase():(it.code||'')).trim().toUpperCase();
 cresOnSaved=onSaved;
 cresResPool=[];
 const addPool=v=>{
  if(!v||!v.name||String(v.id||'').startsWith('cust_')||String(v.id||'').startsWith('dar_')) return;
  cresResPool.push({id:v.id||v.code||'',name:v.name,type:normCresCat(v.type||v.kind),unit:v.unit||'Unit',rate:+v.rate||0});
 };
 if(resMap) resMap.forEach(addPool);
 if(window.RES_CATALOG_MAP instanceof Map) window.RES_CATALOG_MAP.forEach(addPool);
 const itRate=+calcFinalRate(it)||+it.rate||0;
 if($('cresItemInfo')) $('cresItemInfo').innerHTML=`<b>${esc(it.code||'NS')}</b> (${esc(it.unit||'Unit')} • Rate ₹${f2(itRate)}) — ${esc(it.desc||'')}`;
 const existing=p.estimate?.customResRecipes?.[rKey]||PREFS?.userResFactors?.[cresCurProfileKey];
 if(Array.isArray(existing)&&existing.length){
  cresDraft=JSON.parse(JSON.stringify(existing)).map(x=>({...x,type:normCresCat(x.type)}));
 } else if(Array.isArray(officialSeed)&&officialSeed.length){
  cresDraft=JSON.parse(JSON.stringify(officialSeed)).map(x=>({...x,type:normCresCat(x.type)}));
 } else if(it.analysis&&Array.isArray(it.analysis.rows)&&it.analysis.rows.length){
  cresDraft=it.analysis.rows.map((ar,idx)=>({resId:`cust_${rKey}_${idx}`,name:ar.name||ar.desc||'Resource',type:normCresCat(ar.cat||ar.type||''),unit:ar.unit||'Unit',rate:+ar.rate||0,factor:+ar.qty||+ar.factor||0}));
 } else {
  cresDraft=[{resId:`cust_${rKey}_0`,name:`${it.desc||it.code||'NS Item'}`,type:'Material',unit:it.unit||'Unit',rate:itRate,factor:1}];
 }
 cresDraft._itemMeta={desc:it.desc||'',code:it.code||'NS',unit:it.unit||'Unit',rate:itRate};
 if($('cresSaveToProfile')) $('cresSaveToProfile').checked=true;
 renderCresRows();
 $('customResModal')?.classList.add('open');
}
document.querySelectorAll('[data-crespreset]').forEach(btn=>{
 btn.addEventListener('click',()=>{
  const m=cresDraft._itemMeta||{desc:'Item',code:'NS',unit:'Unit',rate:0};
  const base=String(m.desc||m.code||'Item').slice(0,48);
  const rt=+m.rate||0, u=m.unit||'Unit', mode=btn.dataset.crespreset;
  if(mode==='100m') cresDraft=[{resId:`cust_${cresCurKey}_m`,name:`${base} (Material Supply)`,type:'Material',unit:u,rate:r2(rt),factor:1}];
  else if(mode==='70_30') cresDraft=[
   {resId:`cust_${cresCurKey}_m`,name:`${base} (Material Component)`,type:'Material',unit:u,rate:r2(rt*0.7),factor:1},
   {resId:`cust_${cresCurKey}_l`,name:`${base} (Labour & Fixing)`,type:'Labour',unit:u,rate:r2(rt*0.3),factor:1}
  ];
  else if(mode==='60_40') cresDraft=[
   {resId:`cust_${cresCurKey}_m`,name:`${base} (Material Component)`,type:'Material',unit:u,rate:r2(rt*0.6),factor:1},
   {resId:`cust_${cresCurKey}_l`,name:`${base} (Labour & Fixing)`,type:'Labour',unit:u,rate:r2(rt*0.4),factor:1}
  ];
  else if(mode==='100l') cresDraft=[{resId:`cust_${cresCurKey}_l`,name:`${base} (Labour Work)`,type:'Labour',unit:u,rate:r2(rt),factor:1}];
  cresDraft._itemMeta=m;
  hideCresDrop();
  renderCresRows();
 });
});
$('btnCresAddRow')?.addEventListener('click',()=>{
 cresDraft.push({resId:'',name:'',type:'Material',unit:'Unit',rate:0,factor:1});
 renderCresRows();
});
$('btnCresUseDirect')?.addEventListener('click',()=>{
 const m=cresDraft._itemMeta||{desc:'Direct Item',unit:'Unit',rate:0};
 cresDraft=[{resId:`cust_${cresCurKey}_0`,name:m.desc||m.code||'Direct Resource',type:'Material',unit:m.unit||'Unit',rate:+m.rate||0,factor:1}];
 cresDraft._itemMeta=m;
 renderCresRows();
});
$('btnCresClear')?.addEventListener('click',()=>{
 const p=curProj(); if(!p||!cresCurKey)return;
 if(p.estimate?.customResRecipes) delete p.estimate.customResRecipes[cresCurKey];
 if(PREFS?.userResFactors&&cresCurProfileKey){
  delete PREFS.userResFactors[cresCurProfileKey];
  if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();
 }
 hideCresDrop();
 saveProjectsLocal(); $('customResModal')?.classList.remove('open');
 toast('Removed custom resource analysis');
 if(typeof cresOnSaved==='function') cresOnSaved();
});
$('btnCresSave')?.addEventListener('click',()=>{
 const p=curProj(); if(!p||!cresCurKey)return;
 const clean=cresDraft.filter(r=>String(r.name||'').trim()&&(+r.factor>0)).map((r,idx)=>({resId:r.resId||`cust_${cresCurKey}_${idx}`,name:String(r.name).trim(),type:normCresCat(r.type),unit:r.unit||'Unit',rate:+r.rate||0,factor:+r.factor||0}));
 p.estimate.customResRecipes=p.estimate.customResRecipes||{};
 if(clean.length) p.estimate.customResRecipes[cresCurKey]=clean;
 else delete p.estimate.customResRecipes[cresCurKey];
 if($('cresSaveToProfile')?.checked&&cresCurProfileKey){
  PREFS=PREFS||{};
  PREFS.userResFactors=PREFS.userResFactors||{};
  if(clean.length) PREFS.userResFactors[cresCurProfileKey]=JSON.parse(JSON.stringify(clean));
  else delete PREFS.userResFactors[cresCurProfileKey];
  if(typeof window.persistPrefsLocalAndCloud==='function') window.persistPrefsLocalAndCloud();
 }
 hideCresDrop();
 saveProjectsLocal(); $('customResModal')?.classList.remove('open');
 toast(`Saved ${clean.length} resource factor(s)${$('cresSaveToProfile')?.checked?' to Project & My Factors':''}!`);
 if(typeof cresOnSaved==='function') cresOnSaved();
});
function buildHewpChildRows(meas,unitSys='metric',qMap=null,itemUnit='',opts={}){
 const uInfo=parseHsrUnit(itemUnit);
 const uDiv=uInfo.div>1?uInfo.div:1;
 const mode=opts?.imperialMode||'dims';
 const isImpConvert=(unitSys||'metric')==='imperial'&&!uInfo.isAlreadyImperial&&uInfo.dims>0;
 const fmtFtTag=n=>{const v=Math.abs(n);return Number.isInteger(v)?String(v):String(r3(v));};
 return (meas||[]).map(m=>{
  let mDesc=m.linkId?(`${m.desc||'Linked Qty'}${m.note?' — '+m.note:''}`):(m.desc||'.');
  const parsedNo=evalMeasNum(m.no);
  const rawNo=m.linkId?((m.linkPct??100)/100):(parsedNo===''?1:parsedNo);
  const rawL0=m.linkId?((qMap&&qMap[m.linkId]!=null)?qMap[m.linkId]:(evalMeasNum(m.l)||'')):evalMeasNum(m.l);
  const rawB0=evalMeasNum(m.b), rawH0=evalMeasNum(m.h), rawD0=evalMeasNum(m.direct);
  const hasAnyDim=(rawL0!=='')||(rawB0!=='')||(rawH0!=='');
  const hasDirect=(rawD0!==''&&!isNaN(rawD0));
  const isDirectOnly=(!hasAnyDim&&hasDirect);
  const exactQ=rowMeasQty(m,unitSys||'metric',qMap,itemUnit);
  const isNeg=!!(m.deduct||isDeductDesc(mDesc)||(+rawNo||0)<0||(hasDirect&&+rawD0<0)||exactQ<0);
  // Append audit-friendly original feet reading when converting Imperial -> Metric
  if(isImpConvert&&!/\[[^\]]*(?:'|sft|cft|ft)\]/i.test(mDesc)){
   if(m.linkId){
    const parts=[]; if(rawB0!=='') parts.push(`${fmtFtTag(rawB0)}'`); if(rawH0!=='') parts.push(`${fmtFtTag(rawH0)}'`);
    if(parts.length) mDesc+=` [${parts.join('×')}]`;
   } else if(hasAnyDim){
    const parts=[rawL0,rawB0,rawH0].filter(v=>v!=='').map(v=>`${fmtFtTag(v)}'`);
    if(parts.length) mDesc+=` [${parts.join('×')}]`;
   } else if(hasDirect){
    const suf=uInfo.dims===3?'cft':(uInfo.dims===2?'sft':'ft');
    mDesc+=` [${fmtFtTag(rawD0)} ${suf}]`;
   }
  }
  // Never inflate explicit zero No. or zero dimensions to 1
  if(rawNo===0||(!isDirectOnly&&(rawL0===0||rawB0===0||rawH0===0))||(isDirectOnly&&rawD0===0)){
   return {desc:mDesc||'.',no:0,l:0,b:1,d:1,qty:0,is_negative:false};
  }
  // Mode 2: Zero-Drift Exact Metric Qty per Row
  if(mode==='qty'&&isImpConvert){
   const mag=r3(Math.abs(exactQ)*uDiv);
   return {desc:mDesc||'.',no:isNeg?-1:1,l:mag,b:1,d:1,qty:mag,is_negative:isNeg};
  }
  // Mode 1 (Default): Auto-Convert Dimensions to Metric (m) — HEWP auto-divides by uDiv on L×B
  if(isDirectOnly){
   const noAbs=Math.max(1e-9,Math.abs(rawNo||1));
   const hewpL=r3((Math.abs(exactQ)*uDiv)/noAbs);
   return {desc:mDesc||'.',no:isNeg?-Math.abs(r3(rawNo)||1):Math.abs(r3(rawNo)||1),l:hewpL,b:1,d:1,qty:hewpL,is_negative:isNeg};
  }
  const cv=v=>(v!==''&&!isNaN(v))?(isImpConvert?v*FT:v):'';
  // For linked rows, multiply resolved metric srcQ by uDiv so HEWP auto-division yields exact qty
  const cL=m.linkId?((rawL0!==''?rawL0:1)*uDiv):cv(rawL0);
  const cB=cv(rawB0);
  const cH=cv(rawH0);
  const multNo=hasDirect?(rawNo*rawD0):rawNo;
  const noVal=isNeg?-Math.abs(r3(multNo)||1):Math.abs(r3(multNo)||1);
  const lVal=cL!==''?r3(Math.abs(cL)):1;
  const bVal=cB!==''?r3(Math.abs(cB)):1;
  const dVal=cH!==''?r3(Math.abs(cH)):1;
  return {desc:mDesc||'.',no:noVal,l:lVal,b:bVal,d:dVal,qty:hasDirect?r3(Math.abs(rawD0)):1,is_negative:isNeg};
 });
}
let _hugPending=null;
function calcHewpPreviewQty(childRows,uDiv){
 const div=uDiv>1?uDiv:1;
 return r3((childRows||[]).reduce((s,cr)=>s+((+cr.no||0)*(+cr.l||1)*(+cr.b||1)*(+cr.d||1))/div,0));
}
function renderHewpUnitGuardPreview(mode){
 if(!_hugPending) return;
 const {impItems,metricCount}=_hugPending;
 if($('hugSummary')) $('hugSummary').innerHTML=`<b>${impItems.length} item${impItems.length===1?'':'s'}</b> entered in <b>Imperial (ft)</b> • ${metricCount} item${metricCount===1?'':'s'} in Metric (m). Choose how to convert before staging for HEWP upload (extension stays untouched).`;
 if($('hugColHdr')) $('hugColHdr').textContent=mode==='qty'?'HEWP Exact Qty':'HEWP Metric (Dims)';
 $('hugCardDims')?.classList.toggle('on',mode==='dims');
 $('hugCardQty')?.classList.toggle('on',mode==='qty');
 if($('hugPreviewBody')){
  $('hugPreviewBody').innerHTML=impItems.map(x=>{
   const rows=buildHewpChildRows(x.it.meas,'imperial',x.qMap,x.it.unit,{imperialMode:mode});
   const uDiv=parseHsrUnit(x.it.unit).div;
   const hQty=calcHewpPreviewQty(rows,uDiv);
   const drift=r3(hQty-x.cmQty);
   const driftClr=Math.abs(drift)<=0.002?'var(--success)':'var(--warning)';
   return `<tr><td><b>${esc(x.it.isNs?'NS':(x.it.code||'—'))}</b></td><td>${esc(x.it.unit||'—')}</td><td class="r mono">${f3(x.cmQty)}</td><td class="r mono"><b>${f3(hQty)}</b></td><td class="r mono" style="color:${driftClr};">${drift>=0?'+':''}${f3(drift)}</td></tr>`;
  }).join('');
 }
}
function openHewpUnitGuard(impItems,metricCount,onConfirm){
 _hugPending={impItems,metricCount,onConfirm};
 const rDims=document.querySelector('input[name="hugMode"][value="dims"]');
 if(rDims) rDims.checked=true;
 renderHewpUnitGuardPreview('dims');
 $('hewpUnitGuardModal')?.classList.add('open');
}
document.querySelectorAll('input[name="hugMode"]').forEach(r=>r.addEventListener('change',e=>renderHewpUnitGuardPreview(e.target.value)));
$('btnHugConfirm')?.addEventListener('click',async()=>{
 const cb=_hugPending?.onConfirm;
 const mode=document.querySelector('input[name="hugMode"]:checked')?.value||'dims';
 $('hewpUnitGuardModal')?.classList.remove('open');
 _hugPending=null;
 if(typeof cb==='function') await cb(mode);
});
async function stageHewpExportPackage({docType,workName,payload,itemCount,btn,emptyMsg}){
 if(!itemCount){toast(emptyMsg||'Add items before exporting for HEWP');return;}
 if(navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(payload,null,2)).catch(()=>{});
 if(!sbClient||!sbSession?.user){
  setAuthGateView('login');
  toast('Sign in to send Export HEWP to Cloud Upload Queue (copied to clipboard)');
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
  toast('Staged Export failed: '+(err.message||'Permission denied — please sign in again.'));
 }finally{
  if(btn){btn.disabled=false;btn.innerHTML=oldTxt;}
 }
}
$('btnExportHewp').onclick=async()=>{
 const p=curProj(); if(!p)return;
 const e=calcEst(p);
 const impItems=[]; let metricCount=0;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{
  if(!(it.meas||[]).length) return;
  if((it.unitSys||'metric')==='imperial'&&parseHsrUnit(it.unit).dims>0){
   impItems.push({it,qMap:e.qMap,cmQty:itemQty(it,e.qMap)});
  } else metricCount++;
 })));
 const runExport=async(imperialMode='dims')=>{
  const hewpData=[]; let itemCount=0;
  p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>{
   const items=[];
   sc.items.forEach(it=>{
    const child_rows=buildHewpChildRows(it.meas,it.unitSys,e.qMap,it.unit,{imperialMode});
    if(child_rows.length){items.push({type:it.isNs?'NS':'HSR',hsr_no:it.code||'NS',desc:it.desc,rate_type:getItemRateType(it),child_rows});itemCount++;}
   });
   if(items.length) hewpData.push({main_comp:mc.name,sub_comp:sc.name,items});
  }));
  await stageHewpExportPackage({docType:'Estimate',workName:p.meta.work||'Untitled Estimate',payload:hewpData,itemCount,btn:$('btnExportHewp'),emptyMsg:'Add measurements to at least one item before exporting for HEWP'});
 };
 if(impItems.length) openHewpUnitGuard(impItems,metricCount,runExport);
 else await runExport('dims');
};
$('btnAddMainComp').onclick=()=>{
 const p=curProj(); if(!p)return;
 const mcId='mc_'+Date.now();
 p.estimate.components.push({id:mcId,name:`${p.estimate.components.length+1}.0 Main Component`,subs:[{id:'sc_'+Date.now(),name:'Sub-Component',items:[]}]});
 estMcExpanded.set(mcId,true);
 estNavSel={mode:'mc',mi:p.estimate.components.length-1,si:-1};
 renderEstimate();
};
$('btnDeAddHsrCharge').onclick=()=>openTaxModal('de_hsr',-1);
$('btnDeAddNsCharge').onclick=()=>openTaxModal('de_ns',-1);
$('btnDeGstOnly')?.addEventListener('click',()=>{
 const p=curProj(); if(!p)return;
 (p.estimate.hsrCharges||[]).forEach(ch=>{
  if(/gst/i.test(ch.name||'')) ch.on=true;
  else if(/conting|dept|department/i.test(ch.name||'')) ch.on=false;
 });
 (p.estimate.nsCharges||[]).forEach(ch=>{
  if(/gst/i.test(ch.name||'')) ch.on=true;
  else if(/conting|dept|department/i.test(ch.name||'')) ch.on=false;
 });
 renderAll(); toast('Switched to GST-only mode (Unit Rate Analysis).');
});
$('btnDeSaveDefault').onclick=async()=>{
 const p=curProj(); if(!p)return;
 PREFS.defHsrCharges=JSON.parse(JSON.stringify(p.estimate.hsrCharges||[]));
 PREFS.defNsCharges=JSON.parse(JSON.stringify(p.estimate.nsCharges||[]));
 localStorage.setItem('cm_de_default_charges',JSON.stringify({hsr:PREFS.defHsrCharges,ns:PREFS.defNsCharges}));
 if(sbClient&&sbSession?.user?.email){try{await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});}catch(_){}}
 toast('Saved HSR & NS charges as default for all new Detailed Estimates!');
};

// DNIT Abstract + Variations + Running / Final Bill (Detailed Estimate-style Single-Row UI + Reorder + Bulk Select)
// Shared HEWP rounding, stable IDs & composite matching helpers (exposed on window for webapp-portal.js)
function hewpFloor(n){
 const v=+n||0;
 return v>=0?Math.floor(v+1e-9):Math.ceil(v-1e-9);
}
function makeBillItemId(prefix='bi_'){
 return prefix+Date.now()+'_'+Math.random().toString(36).slice(2,7);
}
function normCompStr(s){
 return String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
}
function normItemDesc(s){
 return String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,48);
}
function billItemCompositeKey(it){
 const c=String(it?.code||it?.itemNo||'').trim().toUpperCase();
 const rt=String(it?.isNs?'NS Rate':(it?.rateType||'Through Rate')).trim().toLowerCase();
 return `${normCompStr(it?.component)}|${normCompStr(it?.subWork||it?.subComponent)}|${c}|${rt}|${normItemDesc(it?.desc||it?.description)}`;
}
function buildCodeCountMap(arr){
 const m={};
 (arr||[]).forEach(x=>{
  if(!x||x.isNs) return;
  const c=String(x.code||x.itemNo||'').trim().toUpperCase();
  if(!c||c==='NS') return;
  m[c]=(m[c]||0)+1;
 });
 return m;
}
function findMatchingItem(arr, src, opts={}){
 if(!Array.isArray(arr)||!arr.length||!src) return null;
 // 1. Stable dnitId link
 if(opts.srcIsDnit && src.id){
  const m=arr.find(x=>x && x.dnitId===src.id);
  if(m) return m;
 } else if(src.dnitId){
  const m=arr.find(x=>x && (x.id===src.dnitId || x.dnitId===src.dnitId));
  if(m) return m;
 }
 // 2. Stable billItemId link (for extra items pushed from Bill -> Variation)
 if(src.billItemId){
  const m=arr.find(x=>x && (x.id===src.billItemId || x.billItemId===src.billItemId));
  if(m) return m;
 } else if(opts.srcIsBill && src.id){
  const m=arr.find(x=>x && x.billItemId===src.id);
  if(m) return m;
 }
 // 3. Exact composite key (component, subWork, code, rateType, normDesc)
 const fullK=billItemCompositeKey(src);
 const exact=arr.find(x=>x && billItemCompositeKey(x)===fullK);
 if(exact) return exact;
 // 4. Component-agnostic key (code, rateType, normDesc) if unique in target array
 const cUp=String(src.code||src.itemNo||'').trim().toUpperCase();
 const rtLow=String(src.isNs?'NS Rate':(src.rateType||'Through Rate')).trim().toLowerCase();
 const dNorm=normItemDesc(src.desc||src.description);
 const noCompMatches=arr.filter(x=>{
  if(!x) return false;
  const xc=String(x.code||x.itemNo||'').trim().toUpperCase();
  const xrt=String(x.isNs?'NS Rate':(x.rateType||'Through Rate')).trim().toLowerCase();
  return xc===cUp && xrt===rtLow && normItemDesc(x.desc||x.description)===dNorm;
 });
 if(noCompMatches.length===1) return noCompMatches[0];
 // 5. Non-NS unique (code, rateType) fallback — NEVER collide when duplicates exist
 if(!src.isNs && cUp && cUp!=='NS' && (opts.srcCodeCounts?.[cUp]||1)===1){
  const codeMatches=arr.filter(x=>{
   if(!x||x.isNs) return false;
   const xc=String(x.code||x.itemNo||'').trim().toUpperCase();
   const xrt=String(x.rateType||'Through Rate').trim().toLowerCase();
   return xc===cUp && xrt===rtLow;
  });
  if(codeMatches.length===1) return codeMatches[0];
 }
 return null;
}
window.hewpFloor=hewpFloor;
window.makeBillItemId=makeBillItemId;
window.billItemCompositeKey=billItemCompositeKey;
window.buildCodeCountMap=buildCodeCountMap;
window.findMatchingItem=findMatchingItem;
function getLatestBill(p){
 if(!p) return null;
 ensureBills(p);
 return p.bills[p.bills.length-1]||p.bill;
}
function resolveSafeEstQMap(it, qMap){
 if(qMap) return qMap;
 if(it && (it.linkId || (it.meas||[]).some(m=>m&&m.linkId))){
  const p=(typeof curProj==='function')?curProj():null;
  if(p && typeof calcEst==='function') return calcEst(p).qMap;
 }
 return null;
}
function dnitRowQty(it, qMap=null){
 const ms=it?.meas||[];
 if(ms.length) return itemQty(it,resolveSafeEstQMap(it,qMap));
 return +it?.dnitQty||0;
}
function varRowPropQty(it, qMap=null){
 const ms=it?.meas||[];
 if(ms.length) return itemQty(it,resolveSafeEstQMap(it,qMap));
 return +it?.propQty||0;
}
function calcDnit(p){
 const d=p?.dnit; if(!d)return{hsr:0,ns:0,tend:0,exactTotal:0,total:0,count:0};
 const qMap=(typeof calcEst==='function')?calcEst(p).qMap:null;
 let hsr=0,ns=0;
 (d.items||[]).forEach(it=>{
  const a=r2(dnitRowQty(it,qMap)*(+it.rate||0));
  if(it.isNs)ns=r2(ns+a); else hsr=r2(hsr+a);
 });
 const tend=r2(hsr*(+d.tenderPct||0)/100);
 const exactTotal=r2(hsr+tend+ns), total=Math.round(exactTotal);
 return{hsr,ns,tend,exactTotal,total,count:(d.items||[]).length};
}
function calcVariation(v, p=null){
 if(!v) return {prevHsr:0,prevNs:0,propHsr:0,propNs:0,prevTend:0,propTend:0,prevTotal:0,propTotal:0,diffAmt:0,diffPct:0,incCount:0,decCount:0,omitCount:0,newCount:0,unchangedCount:0,count:0};
 const qMap=(p && typeof calcEst==='function')?calcEst(p).qMap:null;
 let prevHsr=0, prevNs=0, propHsr=0, propNs=0, incCount=0, decCount=0, omitCount=0, newCount=0, unchangedCount=0;
 const tp=+v.tenderPct||0;
 (v.items||[]).forEach(it=>{
  const pv=+it.prevQty||0, pr=varRowPropQty(it,qMap), rt=+it.rate||0;
  const pa=r2(pv*rt), ra=r2(pr*rt), dq=r3(pr-pv);
  if(it.isNs){prevNs=r2(prevNs+pa);propNs=r2(propNs+ra);} else {prevHsr=r2(prevHsr+pa);propHsr=r2(propHsr+ra);}
  if(pv<=1e-9 && pr>1e-9) newCount++;
  else if(pv>1e-9 && pr<=1e-9) omitCount++;
  else if(dq>1e-6) incCount++;
  else if(dq<-1e-6) decCount++;
  else unchangedCount++;
 });
 const prevTend=r2(prevHsr*tp/100), propTend=r2(propHsr*tp/100);
 const prevTotal=r2(prevHsr+prevTend+prevNs), propTotal=r2(propHsr+propTend+propNs);
 const diffAmt=r2(propTotal-prevTotal), diffPct=prevTotal>0?(diffAmt/prevTotal*100):0;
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
 const locked=!!it.rateLocked;
 const disAttr=locked?'disabled':'';
 const ttl=locked?'Rate is locked (Finalised) — click rate to edit/unlock':'Rate Type';
 return `<select data-native="1" class="bill-rt-sel" ${disAttr} onchange="editBillRateType(${i},this.value)" title="${ttl}">${opts.map(o=>`<option value="${esc(o)}" ${o===cur?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
}
window.editBillRateType=(i,val)=>{
 const p=curProj(), arr=getBillTabArray(p);
 if(!arr||!arr[i])return;
 const it=arr[i];
 if(it.rateLocked){
  toast('Rate is locked (Finalised). Click the rate amount to edit or unlock.');
  renderBill(); return;
 }
 const nextRt=val||'Through Rate';
 it.rateType=nextRt;
 if(!it.isNs){
  if(it.rates && +it.rates[nextRt]>0){
   it.rate=+it.rates[nextRt];
   it.rateSource=it.rateSource||'HSR 2021';
  } else if(typeof sbClient!=='undefined'&&sbClient&&typeof sbSession!=='undefined'&&sbSession?.user){
   fetchItemBreakup(it,false).then(ok=>{
    if(ok && it.rates && +it.rates[nextRt]>0){
     it.rate=+it.rates[nextRt];
     saveProjectsLocal(); renderBill();
    } else {
     toast(`No ${nextRt} found — click the rate to enter it manually`);
    }
   });
  } else {
   toast(`Switched to ${nextRt} — click the rate to confirm amount`);
  }
 }
 saveProjectsLocal(); renderBill();
};
function billRowAmounts(it, qMap=null){
 const q=itemQty(it,resolveSafeEstQMap(it,qMap));
 const pctPay=(it.pctPayable===undefined||it.pctPayable===''||it.pctPayable===null)?100:(+it.pctPayable||0);
 const rawAmt=hewpFloor(r2(q*(+it.rate||0)));
 const netAmt=hewpFloor(r2(q*(+it.rate||0)*(pctPay/100)));
 return {q,pctPay,rawAmt,netAmt};
}
function billRowUptodateQty(it, billObj, qMap=null){
 const pq=itemQty(it,resolveSafeEstQMap(it,qMap));
 return (billObj?.billMode==='cumulative')?pq:r3((+it.prevQty||0)+pq);
}
function billRowBalanceQty(it, billObj, qMap=null){
 return r3((+it.dnitQty||0)-billRowUptodateQty(it,billObj,qMap));
}
function calcBill(p){
 if(!p)return{hsr:0,ns:0,tend:0,totAmt:0,workGross:0,gross:0,taxBase:0,sd:0,it:0,lc:0,tds:0,coop:0,taxDed:0,otherDed:0,net:0};
 const b=p.bill;
 const qMap=(typeof calcEst==='function')?calcEst(p).qMap:null;
 let hsr=0,ns=0;
 (b.items||[]).forEach(it=>{
  const {netAmt}=billRowAmounts(it,qMap);
  if(it.isNs)ns+=netAmt;else hsr+=netAmt;
 });
 const tend=hewpFloor(hsr*(+b.tenderPct||0)/100), totAmt=hsr+tend+ns;
 const workGross=Math.round(totAmt+(+b.escAmt||0));
 const gross=Math.round(workGross+(+b.prevSecAdv||0)+(+b.newSecAdv||0));
 const isCum=(b.billMode==='cumulative');
 // Refundable Secure Advance is excluded from statutory taxBase; alreadyPaid only nets taxBase on cumulative bills
 const taxBase=isCum?Math.max(0,workGross-(+b.alreadyPaid||0)):Math.max(0,workGross);
 const calcTax=(pct,prevVal)=>{
  const pc=+pct||0; if(pc<=0)return 0;
  const pv=Math.round(+prevVal||0);
  if(isCum && pv>0) return Math.max(0,Math.ceil((workGross*pc/100)-1e-9)-pv);
  return Math.ceil((taxBase*pc/100)-1e-9);
 };
 const sd=calcTax(b.sdPct,b.prevSd), it=calcTax(b.itPct,b.prevIt), lc=calcTax(b.lcPct,b.prevLc), tds=calcTax(b.tdsGstPct,b.prevTds), coop=calcTax(b.coopPct,b.prevCoop);
 const taxDed=sd+it+lc+tds+coop;
 const otherDed=Math.round((+b.alreadyPaid||0)+(+b.secAdvRec||0)+(+b.recAmt||0)+(+b.ldAmt||0));
 return{hsr,ns,tend,totAmt,workGross,gross,taxBase,sd,it,lc,tds,coop,taxDed,otherDed,net:gross-taxDed-otherDed};
}
let _breIdx = -1;
function syncBrePreview(){
 const p=curProj(), arr=getBillTabArray(p), it=arr?.[_breIdx];
 const el=$('brePreview'); if(!el||!it) return;
 const rate=parseFloat($('breRate')?.value)||0;
 const tab=p.activeBillTab;
 const qty=tab==='dnit'?dnitRowQty(it):(tab==='variation'?varRowPropQty(it):billRowAmounts(it).q);
 const pctPay=(tab==='bill')?((it.pctPayable===undefined||it.pctPayable==='')?100:(+it.pctPayable||0)):100;
 const amt=tab==='bill'?Math.floor(Math.floor(qty*rate+1e-9)*pctPay/100+1e-9):r2(qty*rate);
 el.innerHTML=`<span>Qty <b>${f3(qty)}</b> ${esc(it.unit||'')} × ₹${f2(rate)}${pctPay!==100?` × ${pctPay}%`:''}</span><strong class="mono" style="color:var(--primary);">₹${f2(amt)}</strong>`;
}
window.editBillRate=i=>{
 const p=curProj(), arr=getBillTabArray(p);
 if(!arr||!arr[i])return;
 const it=arr[i], m=$('billRateEditModal');
 if(!m) return;
 _breIdx=i;
 if($('breCodePill')){
  $('breCodePill').textContent=it.isNs?(it.code||'NS'):(it.code||'HSR');
  $('breCodePill').className='pill '+(it.isNs?'pill-amber':'pill-blue');
 }
 if($('breUnitPill')) $('breUnitPill').textContent=it.unit||'Unit';
 const tab=p.activeBillTab;
 const qty=tab==='dnit'?dnitRowQty(it):(tab==='variation'?varRowPropQty(it):billRowAmounts(it).q);
 if($('breQtyLbl')) $('breQtyLbl').textContent=`Qty: ${f3(qty)}`;
 if($('breItemLabel')) $('breItemLabel').textContent=it.desc||'';
 if($('breRate')) $('breRate').value=(+it.rate||0).toFixed(2);
 if($('breRateType')){
  const rtSel=$('breRateType');
  const cur=it.isNs?'NS Rate':(it.rateType||'Through Rate');
  rtSel.disabled=!!it.isNs;
  rtSel.value=cur;
  if(rtSel.value!==cur){ const opt=document.createElement('option'); opt.value=cur; opt.textContent=cur; rtSel.appendChild(opt); rtSel.value=cur; }
 }
 if($('breSource')) $('breSource').value=it.rateSource||'';
 if($('breLocked')) $('breLocked').checked=it.rateLocked!==false;
 syncBrePreview();
 m.classList.add('open');
 setTimeout(()=>{ $('breRate')?.focus(); $('breRate')?.select(); },50);
};
$('breRate')?.addEventListener('input',syncBrePreview);
$('breRate')?.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); $('breSaveBtn')?.click(); } });
$('breSaveBtn')?.addEventListener('click',()=>{
 const p=curProj(), arr=getBillTabArray(p), it=arr?.[_breIdx];
 if(!it) return;
 const num=parseFloat($('breRate')?.value);
 if(isNaN(num)||num<0){ toast('Enter a valid non-negative rate'); $('breRate')?.focus(); return; }
 it.rate=num;
 if(!it.isNs && $('breRateType')?.value) it.rateType=$('breRateType').value;
 it.rateSource=($('breSource')?.value||'').trim()||'Manual Finalised Rate';
 it.rateLocked=!!$('breLocked')?.checked;
 $('billRateEditModal')?.classList.remove('open');
 saveProjectsLocal(); renderBill(); toast('Updated rate');
});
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
 if(!arr||!arr[i])return;
 const removed=arr[i];
 arr.splice(i,1); saveProjectsLocal(); renderAll();
 showUndoToast(`Item "${String(removed.code||'NS').slice(0,18)}" deleted`,()=>{
  arr.splice(Math.min(i,arr.length),0,removed);
  saveProjectsLocal(); renderAll();
 });
};
window.syncDnitToActiveBill=(replace=false)=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const dItems=p.dnit?.items||[];
 if(!dItems.length){toast('DNIT Abstract has no items yet');return;}
 const qMap=calcEst(p).qMap;
 const dCounts=buildCodeCountMap(dItems);
 const toBill=dIt=>({
  id:makeBillItemId('bi_'),
  dnitId:dIt.id,
  code:dIt.code||'NS',
  isNs:!!dIt.isNs,
  desc:dIt.desc||'',
  unit:dIt.unit||'Unit',
  unitSys:dIt.unitSys||'metric',
  rates:dIt.rates?JSON.parse(JSON.stringify(dIt.rates)):undefined,
  dnitQty:dnitRowQty(dIt,qMap),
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
  p.bill.tenderPct=+p.dnit.tenderPct||0;
 } else {
  const matchedBillIds=new Set();
  dItems.forEach(dIt=>{
   const dq=dnitRowQty(dIt,qMap);
   const ex=findMatchingItem(p.bill.items,dIt,{srcIsDnit:true,srcCodeCounts:dCounts});
   if(ex){
    matchedBillIds.add(ex.id);
    ex.dnitId=dIt.id;
    ex.dnitQty=dq;
    if(!ex.rateLocked){
     ex.rate=+dIt.rate||0;
     ex.rateType=dIt.isNs?'NS Rate':(dIt.rateType||ex.rateType||'Through Rate');
     ex.rateLocked=!!dIt.rateLocked;
     ex.rateSource=dIt.rateSource||'DNIT Abstract';
    }
    if(dIt.rates && !ex.rates) ex.rates=JSON.parse(JSON.stringify(dIt.rates));
    if(dIt.component) ex.component=dIt.component;
    if(dIt.subWork) ex.subWork=dIt.subWork;
   } else p.bill.items.push(toBill(dIt));
  });
  // Orphan cleanup: if a bill item previously linked to a deleted DNIT row, mark it non-DNIT (Extra)
  p.bill.items.forEach(bi=>{
   if(bi.dnitId && !matchedBillIds.has(bi.id) && !dItems.some(d=>d.id===bi.dnitId)){
    bi.dnitQty=0; bi.dnitId=null;
   }
  });
  if((+p.bill.tenderPct||0)===0 && +p.dnit.tenderPct!==0) p.bill.tenderPct=+p.dnit.tenderPct||0;
 }
 p.activeBillTab='bill';
 saveProjectsLocal(); renderAll();
 toast(`Synced ${dItems.length} DNIT item(s) to ${p.bill.title||'R.A. Bill'}!`);
};
window.applyVariationToDnit=()=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const v=p.variations?.[p.activeVarIdx||0];
 if(!v||!(v.items||[]).length){toast('This Variation has no items yet');return;}
 if(v.appliedToDnit && typeof confirm==='function'){
  if(!confirm(`"${v.title||'Variation'}" was already applied to DNIT. Re-apply changes to DNIT & latest Bill?`)) return;
 }
 const qMap=calcEst(p).qMap;
 const vCounts=buildCodeCountMap(v.items);
 const targetBill=getLatestBill(p);
 let upd=0, add=0;
 v.items.forEach(vIt=>{
  const pq=varRowPropQty(vIt,qMap);
  const rtType=vIt.isNs?'NS Rate':(vIt.rateType||'Through Rate');
  const measClone=(vIt.meas||[]).length?JSON.parse(JSON.stringify(vIt.meas)):[];
  let exD=findMatchingItem(p.dnit.items,vIt,{srcCodeCounts:vCounts});
  let dnitId=exD?.id||'';
  if(exD){
   exD.dnitQty=pq;
   exD.meas=measClone;
   if(+vIt.rate>0){exD.rate=+vIt.rate; exD.rateType=rtType;}
   exD.rateLocked=!!vIt.rateLocked;
   exD.rateSource=v.title||'Approved Variation';
   if(vIt.unitSys) exD.unitSys=vIt.unitSys;
   if(vIt.rates && !exD.rates) exD.rates=JSON.parse(JSON.stringify(vIt.rates));
   if(vIt.component) exD.component=vIt.component;
   if(vIt.subWork) exD.subWork=vIt.subWork;
   upd++;
  } else if(pq>0){
   dnitId=makeBillItemId('di_');
   p.dnit.items.push({
    id:dnitId,code:vIt.code||'NS',isNs:!!vIt.isNs,desc:vIt.desc||'',unit:vIt.unit||'Unit',
    unitSys:vIt.unitSys||'metric',rates:vIt.rates?JSON.parse(JSON.stringify(vIt.rates)):undefined,
    dnitQty:pq,rate:+vIt.rate||0,rateType:rtType,rateLocked:!!vIt.rateLocked,
    rateSource:v.title||'Variation Extra Item',component:vIt.component||'',subWork:vIt.subWork||'',meas:measClone
   });
   add++;
  }
  if(dnitId) vIt.dnitId=dnitId;
  // Reconcile latest chronological Bill (never an older finalized R.A. tab that happened to be last selected)
  if(targetBill){
   const exB=findMatchingItem(targetBill.items,vIt,{srcCodeCounts:vCounts});
   if(exB){
    if(dnitId) exB.dnitId=dnitId;
    exB.dnitQty=pq;
    if(+vIt.rate>0){exB.rate=+vIt.rate;exB.rateType=rtType;exB.rateSource=v.title||'Approved Variation';}
   } else if(pq>0){
    targetBill.items.push({
     id:makeBillItemId('bi_'),dnitId:dnitId||null,code:vIt.code||'NS',isNs:!!vIt.isNs,desc:vIt.desc||'',
     unit:vIt.unit||'Unit',unitSys:vIt.unitSys||'metric',rates:vIt.rates?JSON.parse(JSON.stringify(vIt.rates)):undefined,
     dnitQty:pq,prevQty:0,rate:+vIt.rate||0,rateType:rtType,rateLocked:!!vIt.rateLocked,
     rateSource:v.title||'Variation Extra Item',pctPayable:100,component:vIt.component||'',subWork:vIt.subWork||'',meas:[]
    });
   }
  }
 });
 if(v.tenderPct!==undefined && v.tenderPct!=='') p.dnit.tenderPct=+v.tenderPct||0;
 v.appliedToDnit=true;
 v.appliedAt=new Date().toISOString();
 v.autoSyncBillId='';
 p.activeBillTab='dnit';
 saveProjectsLocal(); renderAll();
 toast(`Applied ${v.title} to DNIT Abstract & ${targetBill?.title||'latest Bill'} (${upd} revised, ${add} extra added)!`);
};
// Live Bill -> Variation Deviation Engine (detects Excess over-DNIT & Extra non-DNIT items)
function computeBillDeviations(p, billObj=null){
 if(!p) return {bill:null,draftVar:null,excess:[],extra:[],all:[],uncovered:[],uncoveredExcess:[],uncoveredExtra:[]};
 const qMap=(typeof calcEst==='function')?calcEst(p).qMap:null;
 const bill=billObj||ensureBills(p);
 const dItems=p.dnit?.items||[];
 const bItems=bill?.items||[];
 const dCounts=buildCodeCountMap(dItems);
 const bCounts=buildCodeCountMap(bItems);
 const draftVar=[...(p.variations||[])].reverse().find(v=>v && !v.appliedToDnit)||null;
 const vItems=draftVar?.items||[];
 const excess=[], extra=[], all=[];
 bItems.forEach((it,idx)=>{
  const uptodate=billRowUptodateQty(it,bill,qMap);
  if(uptodate<=1e-6) return;
  const dMatch=findMatchingItem(dItems,it,{srcCodeCounts:bCounts});
  const authDnit=dMatch?dnitRowQty(dMatch,qMap):(+it.dnitQty||0);
  let kind='WITHIN';
  if((!dMatch && authDnit<=1e-9) || authDnit<=1e-9) kind='EXTRA';
  else if(uptodate>authDnit+1e-6) kind='EXCESS';
  if(kind==='WITHIN') return;
  const excessQty=kind==='EXTRA'?uptodate:r3(uptodate-authDnit);
  let covered=false;
  if(draftVar && vItems.length){
   const vMatch=findMatchingItem(vItems,it,{srcIsBill:true,srcCodeCounts:bCounts});
   if(vMatch && varRowPropQty(vMatch,qMap)>=uptodate-1e-6) covered=true;
  }
  const entry={idx,it,kind,authDnit,uptodate,excessQty,covered,dMatch};
  all.push(entry);
  if(kind==='EXTRA') extra.push(entry); else excess.push(entry);
 });
 const uncovered=all.filter(x=>!x.covered);
 return {
  bill,draftVar,excess,extra,all,
  uncovered,
  uncoveredExcess:uncovered.filter(x=>x.kind==='EXCESS'),
  uncoveredExtra:uncovered.filter(x=>x.kind==='EXTRA'),
  dCounts
 };
}
let _inAutoSyncVar=false;
window.syncBillDeviationsToVariation=(pArg=null, opts={})=>{
 const p=pArg||curProj(); if(!p) return null;
 ensureBills(p);
 const bill=(opts.billIdx!=null && p.bills[opts.billIdx])?p.bills[opts.billIdx]:getLatestBill(p);
 const dev=computeBillDeviations(p,bill);
 if(!dev.all.length){
  if(!opts.silent) toast('No Excess or Extra items to sync to Variation');
  return null;
 }
 const qMap=(typeof calcEst==='function')?calcEst(p).qMap:null;
 let targetVar=null;
 if(opts.targetVarIdx!=null && p.variations[opts.targetVarIdx] && !p.variations[opts.targetVarIdx].appliedToDnit){
  targetVar=p.variations[opts.targetVarIdx];
 } else if(dev.draftVar && !dev.draftVar.appliedToDnit){
  targetVar=dev.draftVar;
 } else {
  const nextNo=p.variations.length+1;
  targetVar=defVariationState(nextNo);
  targetVar.tenderPct=+((p.dnit?.tenderPct??bill?.tenderPct)||0);
  targetVar.items=(p.dnit?.items||[]).map(dIt=>{
   const q=dnitRowQty(dIt,qMap);
   return {
    id:makeBillItemId('vi_'),dnitId:dIt.id,code:dIt.code||'NS',isNs:!!dIt.isNs,desc:dIt.desc||'',
    unit:dIt.unit||'Unit',unitSys:dIt.unitSys||'metric',rates:dIt.rates?JSON.parse(JSON.stringify(dIt.rates)):undefined,
    rate:+dIt.rate||0,rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),rateLocked:!!dIt.rateLocked,
    rateSource:dIt.rateSource||'DNIT Abstract',prevQty:q,propQty:q,component:dIt.component||'',subWork:dIt.subWork||'',remarks:'',meas:[]
   };
  });
  p.variations.push(targetVar);
 }
 const bCounts=buildCodeCountMap(bill.items||[]);
 const buildVarMeasFromBill=(bIt)=>{
  const ms=(bIt.meas||[]).length?JSON.parse(JSON.stringify(bIt.meas)):[];
  if(!ms.length) return [];
  const pv=+bIt.prevQty||0;
  if(bill.billMode!=='cumulative' && pv>1e-9){
   return [{desc:'Up to previous bill',no:1,l:'',b:'',h:'',direct:pv},...ms];
  }
  return ms;
 };
 let excessUpd=0, extraUpd=0;
 dev.excess.forEach(entry=>{
  const {it,authDnit,uptodate}=entry;
  const vMatch=findMatchingItem(targetVar.items,it,{srcIsBill:true,srcCodeCounts:bCounts});
  if(vMatch){
   const curProp=varRowPropQty(vMatch,qMap);
   vMatch.prevQty=authDnit;
   if(uptodate>curProp+1e-6){
    vMatch.propQty=uptodate;
    if(!(vMatch.meas||[]).length && (it.meas||[]).length) vMatch.meas=buildVarMeasFromBill(it);
    else if((vMatch.meas||[]).length && uptodate>curProp+1e-6) vMatch.meas=[];
   }
   vMatch.autoOrigin={billId:bill.id,kind:'excess'};
   if(!vMatch.remarks) vMatch.remarks=`Excess over DNIT in ${bill.title||'Bill'}`;
   if(entry.dMatch?.id && !vMatch.dnitId) vMatch.dnitId=entry.dMatch.id;
   excessUpd++;
  } else {
   targetVar.items.push({
    id:makeBillItemId('vi_'),dnitId:entry.dMatch?.id||it.dnitId||null,billItemId:it.id,
    code:it.code||'NS',isNs:!!it.isNs,desc:it.desc||'',unit:it.unit||'Unit',unitSys:it.unitSys||'metric',
    rates:it.rates?JSON.parse(JSON.stringify(it.rates)):undefined,
    rate:+it.rate||0,rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),rateLocked:!!it.rateLocked,
    rateSource:it.rateSource||bill.title||'Bill',prevQty:authDnit,propQty:uptodate,
    component:it.component||'',subWork:it.subWork||'',remarks:`Excess over DNIT in ${bill.title||'Bill'}`,
    autoOrigin:{billId:bill.id,kind:'excess'},
    meas:buildVarMeasFromBill(it)
   });
   excessUpd++;
  }
 });
 dev.extra.forEach(entry=>{
  const {it,uptodate}=entry;
  const vMatch=findMatchingItem(targetVar.items,it,{srcIsBill:true,srcCodeCounts:bCounts});
  if(vMatch){
   const curProp=varRowPropQty(vMatch,qMap);
   vMatch.billItemId=it.id;
   if(uptodate>curProp+1e-6){
    vMatch.propQty=uptodate;
    if(!(vMatch.meas||[]).length && (it.meas||[]).length) vMatch.meas=buildVarMeasFromBill(it);
    else if((vMatch.meas||[]).length) vMatch.meas=[];
   }
   vMatch.autoOrigin={billId:bill.id,kind:'extra'};
   if(!vMatch.remarks) vMatch.remarks=`Extra (Non-DNIT) item executed in ${bill.title||'Bill'}`;
   extraUpd++;
  } else {
   targetVar.items.push({
    id:makeBillItemId('vi_'),dnitId:null,billItemId:it.id,
    code:it.code||'NS',isNs:!!it.isNs,desc:it.desc||'',unit:it.unit||'Unit',unitSys:it.unitSys||'metric',
    rates:it.rates?JSON.parse(JSON.stringify(it.rates)):undefined,
    rate:+it.rate||0,rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),rateLocked:!!it.rateLocked,
    rateSource:it.rateSource||bill.title||'Bill',prevQty:0,propQty:uptodate,
    component:it.component||'',subWork:it.subWork||'',remarks:`Extra (Non-DNIT) item executed in ${bill.title||'Bill'}`,
    autoOrigin:{billId:bill.id,kind:'extra'},
    meas:buildVarMeasFromBill(it)
   });
   extraUpd++;
  }
 });
 if(opts.enableAutoSync===true) targetVar.autoSyncBillId=bill.id;
 else if(opts.enableAutoSync===false) targetVar.autoSyncBillId='';
 const vIdx=p.variations.indexOf(targetVar);
 if(opts.switchToVar!==false){p.activeVarIdx=vIdx>=0?vIdx:0; p.activeBillTab='variation';}
 saveProjectsLocal();
 if(!opts.silent){
  renderAll();
  toast(`Synced ${excessUpd} Excess + ${extraUpd} Extra item(s) to ${targetVar.title}`);
 }
 return targetVar;
};
function maybeAutoSyncDraftVariation(p, billObj=null){
 if(_inAutoSyncVar||!p) return;
 const bill=billObj||p.bill; if(!bill||!bill.id) return;
 const autoVar=(p.variations||[]).find(v=>v && !v.appliedToDnit && v.autoSyncBillId===bill.id);
 if(!autoVar) return;
 _inAutoSyncVar=true;
 try{
  const vi=p.variations.indexOf(autoVar);
  window.syncBillDeviationsToVariation(p,{billIdx:p.bills.indexOf(bill),targetVarIdx:vi,silent:true,switchToVar:false});
 }finally{_inAutoSyncVar=false;}
}
window.computeBillDeviations=computeBillDeviations;
window.toggleDraftVarAutoSync=(checked)=>{
 const p=curProj(); if(!p) return;
 const bill=ensureBills(p);
 const draft=[...(p.variations||[])].reverse().find(v=>v && !v.appliedToDnit)||null;
 if(checked){
  window.syncBillDeviationsToVariation(p,{billIdx:p.activeBillIdx,targetVarIdx:draft?p.variations.indexOf(draft):null,enableAutoSync:true,switchToVar:false,silent:true});
  saveProjectsLocal(); renderBill();
  toast(`Live Auto-Sync enabled for ${bill.title||'Bill'} → Draft Variation`);
 } else {
  if(draft && draft.autoSyncBillId===bill.id) draft.autoSyncBillId='';
  saveProjectsLocal(); renderBill();
  toast('Live Auto-Sync paused');
 }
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
 p.dnit.items.forEach(dIt=>{if(dIt&&!dIt.id)dIt.id=makeBillItemId('di_');});
 if(!Array.isArray(p.variations)) p.variations=[];
 p.variations=p.variations.map((v,vi)=>({...defVariationState(vi+1),...v,items:Array.isArray(v?.items)?v.items:[]}));
 p.variations.forEach(v=>(v.items||[]).forEach(vi=>{if(vi&&!vi.id)vi.id=makeBillItemId('vi_');}));
 p.activeVarIdx=Math.max(0,Math.min(p.activeVarIdx||0,Math.max(0,p.variations.length-1)));
 if(!Array.isArray(p.bills)||!p.bills.length){
  p.bills=[p.bill||defBillState(false)];
  p.activeBillIdx=0;
 }
 const dCounts=buildCodeCountMap(p.dnit.items);
 p.bills.forEach((bl,bi)=>{
  if(!bl) return;
  if(!bl.id) bl.id=makeBillItemId('bill_');
  if(bl.billMode!=='cumulative' && bl.billMode!=='incremental') bl.billMode='incremental';
  if(!Array.isArray(bl.items)) bl.items=[];
  bl.items.forEach(it=>{
   if(!it) return;
   if(!it.id) it.id=makeBillItemId('bi_');
   if(it.dnitId===undefined){
    const dm=findMatchingItem(p.dnit.items,it,{srcCodeCounts:dCounts});
    it.dnitId=dm?dm.id:null;
   }
  });
 });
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
  w.innerHTML='<span class="attn-icon-btn ok" title="Bill Ready — all items measured within DNIT quantity" aria-label="Bill Ready"><span class="material-icons">check_circle</span></span>';
  return;
 }
 const rows=[];
 if(iss.billOverDnit){
  rows.push(`<div class="attn-row"><span style="color:var(--danger);"><b>${iss.billOverDnit}</b> over-DNIT item${iss.billOverDnit>1?'s':''}</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="if(curProj())curProj().activeBillTab='bill';billFilter='over';document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));renderBill();">Filter</button></div>`);
 }
 if(iss.billExtraItems){
  rows.push(`<div class="attn-row"><span style="color:#b45309;"><b>${iss.billExtraItems}</b> extra (non-DNIT) item${iss.billExtraItems>1?'s':''}</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="if(curProj())curProj().activeBillTab='bill';billFilter='extra';document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));renderBill();">Filter</button></div>`);
 }
 if(iss.billOverDnit||iss.billExtraItems){
  rows.push(`<div class="attn-row"><span class="mu">Send deviations to Variation</span><button type="button" class="btn btn-primary btn-sm" style="padding:2px 8px;font-size:11px;" onclick="document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));syncBillDeviationsToVariation(curProj(),{billIdx:curProj()?.activeBillIdx});">Sync → Var</button></div>`);
 }
 if(iss.billZeroQty){
  rows.push(`<div class="attn-row"><span><b>${iss.billZeroQty}</b> zero-qty item${iss.billZeroQty>1?'s':''}</span><button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" onclick="if(curProj())curProj().activeBillTab='bill';billFilter='zero';document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));renderBill();">Filter</button></div>`);
 }
 if(billFilter!=='all'){
  rows.push(`<div class="attn-row"><span class="mu">Active filter: <b>${esc(billFilter)}</b></span><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 8px;font-size:11px;" onclick="billFilter='all';document.querySelectorAll('.attn-menu.open').forEach(m=>m.classList.remove('open'));renderBill();">Show All</button></div>`);
 }
 const isDanger=!!iss.billOverDnit;
 const totalCnt=(iss.billOverDnit||0)+(iss.billExtraItems||0)+(iss.billZeroQty||0)||iss.billTotalCount;
 const summary=[iss.billOverDnit?`${iss.billOverDnit} over-DNIT`:'',iss.billExtraItems?`${iss.billExtraItems} extra`:'',iss.billZeroQty?`${iss.billZeroQty} zero-qty`:''].filter(Boolean).join(', ');
 w.innerHTML=`<button type="button" class="attn-icon-btn ${isDanger?'danger':'warn'} is-blink" title="${summary} — click for details" aria-label="${summary}" onclick="const m=this.nextElementSibling;const wOpen=!m.classList.contains('open');document.querySelectorAll('.studio-menu.open,.attn-menu.open').forEach(x=>x.classList.remove('open'));if(wOpen){m.classList.add('open');if(typeof positionDropInViewport==='function')positionDropInViewport(m,this);else if(window.positionFloatingMenu)window.positionFloatingMenu(m,this);}"><span class="material-icons">${isDanger?'error_outline':'warning_amber'}</span><span class="attn-cnt-pip">${totalCnt}</span></button><div class="attn-menu">${rows.join('')}</div>`;
}
let billMetaOpenOverride=null;
function calcBillTabAmtSum(tab, arr){
 if(tab==='dnit') return r2((arr||[]).reduce((s,it)=>s+r2(dnitRowQty(it)*(+it.rate||0)),0));
 if(tab==='variation') return r2((arr||[]).reduce((s,it)=>s+r2(varRowPropQty(it)*(+it.rate||0)),0));
 return r2((arr||[]).reduce((s,it)=>s+billRowAmounts(it).netAmt,0));
}
function buildBillCompTreeHtml(tab, allGroups, totalCount, totalAmt){
 const allActive=billNavSel.mode==='all';
 let html=`<button type="button" class="cm-ct-all ${allActive?'active':''}" data-bnav="all">
  <span class="cm-ct-name">All Components</span>
  <span class="cm-ct-meta"><span class="cm-ct-cnt">${totalCount}</span><span class="cm-ct-amt">${fmtShortRs(totalAmt)}</span></span>
 </button>`;
 if(!allGroups.length) return html+'<div class="cm-ct-empty">No components yet in this tab.</div>';
 allGroups.forEach(mcGrp=>{
  const exp=billMcExpanded.has(mcGrp.mc)?billMcExpanded.get(mcGrp.mc):true;
  const mcItems=mcGrp.subs.reduce((s,sg)=>s+sg.entries.length,0);
  const mcAmt=r2(mcGrp.subs.reduce((s,sg)=>s+sg.entries.reduce((ss,{it})=>ss+(tab==='dnit'?r2(dnitRowQty(it)*(+it.rate||0)):(tab==='variation'?r2(varRowPropQty(it)*(+it.rate||0)):billRowAmounts(it).netAmt)),0),0));
  const mcAct=billNavSel.mode==='mc'&&billNavSel.mc===mcGrp.mc;
  html+=`<div class="cm-ct-mc-wrap">
   <div class="cm-ct-mc ${mcAct?'active':''}" data-bnav="mc" data-bmc="${esc(mcGrp.mc)}">
    <button type="button" class="cm-ct-caret ${exp?'':'is-shut'}" data-btog="${esc(mcGrp.mc)}" title="${exp?'Collapse':'Expand'} sub-components" aria-label="Toggle sub-components"><span class="material-icons">expand_more</span></button>
    <span class="cm-ct-name" title="${esc(mcGrp.mc)}">${esc(mcGrp.mc)}</span>
    <span class="cm-ct-meta"><span class="cm-ct-cnt">${mcItems}</span><span class="cm-ct-amt">${fmtShortRs(mcAmt)}</span></span>
   </div>`;
  if(exp){
   html+=`<div class="cm-ct-subs">`+mcGrp.subs.map(sg=>{
    const scAmt=r2(sg.entries.reduce((ss,{it})=>ss+(tab==='dnit'?r2(dnitRowQty(it)*(+it.rate||0)):(tab==='variation'?r2(varRowPropQty(it)*(+it.rate||0)):billRowAmounts(it).netAmt)),0));
    const scAct=billNavSel.mode==='sc'&&billNavSel.mc===mcGrp.mc&&billNavSel.sc===sg.sc;
    return `<button type="button" class="cm-ct-sc ${scAct?'active':''}" data-bnav="sc" data-bmc="${esc(mcGrp.mc)}" data-bsc="${esc(sg.sc)}" title="${esc(sg.sc)}">
     <span class="cm-ct-name">${esc(sg.sc)}</span>
     <span class="cm-ct-meta"><span class="cm-ct-cnt">${sg.entries.length}</span><span class="cm-ct-amt">${fmtShortRs(scAmt)}</span></span>
    </button>`;
   }).join('')+`</div>`;
  }
  html+=`</div>`;
 });
 return html;
}
function renderBillCompRail(p, tab, allGroups, totalCount, totalAmt){
 if(billNavSel.mode==='mc'&&!allGroups.some(g=>g.mc===billNavSel.mc)) billNavSel={mode:'all',mc:'',sc:''};
 if(billNavSel.mode==='sc'&&!allGroups.some(g=>g.mc===billNavSel.mc&&g.subs.some(s=>s.sc===billNavSel.sc))) billNavSel={mode:'all',mc:'',sc:''};
 const shell=$('billSplitShell'), body=$('billCompRailBody'), cnt=$('billRailCnt');
 if(cnt) cnt.textContent=allGroups.length;
 if(shell){
  shell.classList.toggle('is-collapsed',billRailCollapsed);
  shell.classList.toggle('is-rail-empty',!totalCount);
 }
 if(body) body.innerHTML=buildBillCompTreeHtml(tab,allGroups,totalCount,totalAmt);
 if($('compSheetModal')?.classList.contains('open')&&_compSheetKind==='bill'){
  $('compSheetBody').innerHTML=buildBillCompTreeHtml(tab,allGroups,totalCount,totalAmt);
 }
}
function renderBillToc(tab, allGroups){
 const toc=$('billToc'), body=$('billTocBody');
 if(!toc||!body) return;
 if(!allGroups||!allGroups.length){toc.style.display='none';body.innerHTML='';return;}
 toc.style.display='block';
 body.innerHTML=allGroups.map((mcGrp,mi)=>{
  const mcSum=r2(mcGrp.subs.reduce((s,sg)=>s+sg.entries.reduce((ss,{it})=>ss+(tab==='dnit'?r2(dnitRowQty(it)*(+it.rate||0)):(tab==='variation'?r2(varRowPropQty(it)*(+it.rate||0)):billRowAmounts(it).netAmt)),0),0));
  return `<a href="#bmc_${mi}" class="toc-mc" onclick="flashSection('bmc_${mi}');return false;"><span class="toc-lbl" title="${esc(mcGrp.mc)}">${esc(mcGrp.mc)}</span><span class="toc-meta"><span class="toc-amt">${fmtShortRs(mcSum)}</span></span></a>`+mcGrp.subs.map((sg,si)=>{
   const scSum=r2(sg.entries.reduce((ss,{it})=>ss+(tab==='dnit'?r2(dnitRowQty(it)*(+it.rate||0)):(tab==='variation'?r2(varRowPropQty(it)*(+it.rate||0)):billRowAmounts(it).netAmt)),0));
   return `<a href="#bsc_${mi}_${si}" class="toc-sc" onclick="flashSection('bsc_${mi}_${si}');return false;"><span class="toc-lbl" title="${esc(sg.sc)}">${esc(sg.sc)}</span><span class="toc-meta"><span class="toc-cnt">${sg.entries.length}</span><span class="toc-amt">${fmtShortRs(scSum)}</span></span></a>`+sg.entries.map(({it,i})=>`<a href="#brow_${i}" class="toc-it" onclick="flashSection('brow_${i}');return false;"><span class="toc-sr">#${i+1}</span><span class="toc-code">${esc(it.isNs?'NS':it.code)}</span></a>`).join('');
  }).join('');
 }).join('');
}
function renderBillSplitCtxBar(p, tab, allGroups, totalCount, totalAmt, isSearchFiltered){
 const bar=$('billSplitCtxBar'); if(!bar) return;
 if(!totalCount){bar.style.display='none';return;}
 let lbl='All Components', amt=totalAmt, itemCnt=totalCount;
 if(billNavSel.mode==='mc'){
  const g=allGroups.find(x=>x.mc===billNavSel.mc);
  if(g){
   lbl=g.mc;
   itemCnt=g.subs.reduce((s,sg)=>s+sg.entries.length,0);
   amt=r2(g.subs.reduce((s,sg)=>s+sg.entries.reduce((ss,{it})=>ss+(tab==='dnit'?r2(dnitRowQty(it)*(+it.rate||0)):(tab==='variation'?r2(varRowPropQty(it)*(+it.rate||0)):billRowAmounts(it).netAmt)),0),0));
  }
 } else if(billNavSel.mode==='sc'){
  const g=allGroups.find(x=>x.mc===billNavSel.mc), sg=g?.subs.find(x=>x.sc===billNavSel.sc);
  if(g&&sg){
   lbl=`${g.mc} › ${sg.sc}`;
   itemCnt=sg.entries.length;
   amt=r2(sg.entries.reduce((ss,{it})=>ss+(tab==='dnit'?r2(dnitRowQty(it)*(+it.rate||0)):(tab==='variation'?r2(varRowPropQty(it)*(+it.rate||0)):billRowAmounts(it).netAmt)),0));
  }
 }
 bar.style.display=(billNavSel.mode!=='all')?'flex':'none';
 bar.innerHTML=`
  <button type="button" class="cm-ctx-switcher cm-ctx-desk-btn" id="btnBillRailExpand" title="Active component filter">
   <span class="material-icons">account_tree</span>
   <span class="cm-ctx-lbl">${esc(lbl)}</span>
  </button>
  <button type="button" class="cm-ctx-switcher cm-ctx-mob-btn" id="btnBillMobSwitch" title="Switch Component">
   <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1;"><span class="material-icons">account_tree</span><span class="cm-ctx-lbl">${esc(lbl)}</span></span>
   <span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;"><span class="mono mu" style="font-size:11px;">${fmtShortRs(amt)}</span><span class="material-icons">expand_more</span></span>
  </button>
  <div class="cm-ctx-right">
   <span class="pill pill-gray" style="font-size:10.5px;">${itemCnt} item${itemCnt===1?'':'s'}</span>
   <span class="mono" style="font-weight:700;color:var(--primary);">₹${f2(amt)}</span>
   ${isSearchFiltered&&billNavSel.mode!=='all'?'<span class="cm-ctx-note">Matches across all components</span>':''}
   ${billNavSel.mode!=='all'?'<button type="button" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;" id="btnBillShowAllComps">Show All</button>':''}
  </div>`;
 $('btnBillRailExpand')?.addEventListener('click',()=>openCompSheet('bill'));
 $('btnBillMobSwitch')?.addEventListener('click',()=>openCompSheet('bill'));
 $('btnBillShowAllComps')?.addEventListener('click',()=>{billNavSel={mode:'all',mc:'',sc:''};renderBill();});
}
function saveBillDefaultsToPrefs(src){
 if(!src) return;
 PREFS.billTend=+(src.tenderPct??0)||0;
 PREFS.billSd=+(src.sdPct??5);
 PREFS.billIt=+(src.itPct??2);
 PREFS.billLc=+(src.lcPct??1);
 PREFS.billTds=+(src.tdsGstPct??2);
 PREFS.billCoop=+(src.coopPct??1);
 savePrefsLocal?.();
 if(sbClient&&sbSession?.user) sbClient.rpc('save_rce_preferences',{p_prefs:PREFS}).catch(()=>{});
 toast('Saved bill tender % & statutory deductions as default!');
}
function renderBillSetupBanner(p, b, tab){
 const box=$('billSetupCard'); if(!box||!p||!b) return;
 const regCard=document.querySelector('#view-bill .bill-reg-card'), toc=$('billToc');
 if(tab!=='bill'||(b.items||[]).length>0||b._setupConfirmed){
  box.style.display='none';
  if(regCard){regCard.classList.remove('cm-setup-locked');regCard.inert=false;}
  return;
 }
 if(regCard){regCard.classList.add('cm-setup-locked');regCard.inert=true;}
 if(toc) toc.style.display='none';
 const tend=b.tenderPct??p.dnit?.tenderPct??PREFS.billTend??0;
 box.style.display='flex';
 box.innerHTML=`
  <div class="cm-setup-hdr">
   <div>
    <div class="cm-setup-title"><span class="material-icons" style="font-size:17px;">bolt</span> Confirm ${esc(b.title||'Bill')} Defaults Before Starting</div>
    <div class="cm-setup-sub">Prefilled from your saved preferences &amp; DNIT so Net Payable updates accurately from Item #1.</div>
   </div>
  </div>
  <div class="cm-setup-fields">
   <label class="fld">Tender % (HSR)<input type="number" step="0.01" id="bsbTend" class="mono" value="${tend}"></label>
   <label class="fld">Security Dep. %<input type="number" step="0.01" id="bsbSd" class="mono" value="${b.sdPct??5}"></label>
   <label class="fld">Income Tax %<input type="number" step="0.01" id="bsbIt" class="mono" value="${b.itPct??2}"></label>
   <label class="fld">Labour Cess %<input type="number" step="0.01" id="bsbLc" class="mono" value="${b.lcPct??1}"></label>
   <label class="fld">TDS on GST %<input type="number" step="0.01" id="bsbTds" class="mono" value="${b.tdsGstPct??2}"></label>
   <label class="fld">Co-Op Tax %<input type="number" step="0.01" id="bsbCoop" class="mono" value="${b.coopPct??1}"></label>
  </div>
  <div class="cm-setup-foot">
   <label class="ck" style="font-size:11.5px;"><input type="checkbox" id="bsbSaveDef"> Save as my default for future bills</label>
   <div class="bar" style="gap:6px;">
    <button type="button" class="btn btn-ghost btn-sm" id="btnBsbSkip" title="Skip for now &amp; load from DNIT or PDF">Skip</button>
    <button type="button" class="btn btn-primary btn-sm" id="btnBsbConfirm"><span class="material-icons" style="font-size:15px;">check</span> Confirm &amp; Start</button>
   </div>
  </div>`;
 $('btnBsbSkip')?.addEventListener('click',()=>{
  b._setupConfirmed=true;
  saveProjectsLocal(); renderBill();
 });
 $('btnBsbConfirm')?.addEventListener('click',()=>{
  b.tenderPct=parseFloat($('bsbTend')?.value)||0;
  b.sdPct=parseFloat($('bsbSd')?.value)||0;
  b.itPct=parseFloat($('bsbIt')?.value)||0;
  b.lcPct=parseFloat($('bsbLc')?.value)||0;
  b.tdsGstPct=parseFloat($('bsbTds')?.value)||0;
  b.coopPct=parseFloat($('bsbCoop')?.value)||0;
  b._setupConfirmed=true;
  if($('bsbSaveDef')?.checked) saveBillDefaultsToPrefs(b);
  saveProjectsLocal(); renderBill(); toast(`${b.title||'Bill'} defaults confirmed!`);
 });
}
window.openBillAbstractModal=()=>{
 const p=curProj(); if(!p) return;
 if($('btnBillSaveDefModal')) $('btnBillSaveDefModal').style.display=(p.activeBillTab==='bill')?'inline-flex':'none';
 $('billAbstractModal')?.classList.add('open');
};
function syncBillCueVis(show){
 const cue=$('billDedCue'); if(!cue) return;
 cue.style.display=show?'inline-flex':'none';
}
function renderDnitBrkPop(dc, d){
 const cell=$('billKpiDedCell'), netCell=$('billKpiNetCell'), pop=$('billDedPop');
 if(!cell||!pop) return;
 if(!dc||!d){cell.classList.remove('has-pop','open');netCell?.classList.remove('has-pop','open');syncBillCueVis(false);pop.style.display='none';return;}
 cell.classList.add('has-pop'); netCell?.classList.add('has-pop');
 syncBillCueVis(true);
 pop.innerHTML=`
  <div class="cm-brk-hdr"><strong><span class="material-icons" style="font-size:15px;color:var(--primary);">assignment</span> DNIT Cost Breakdown</strong><button type="button" class="cm-brk-x" onclick="closeAllBrkPops()" aria-label="Close">×</button></div>
  <div class="cm-brk-row"><span>HSR DNIT Cost</span><span class="mono">₹${f2(dc.hsr)}</span></div>
  <div class="cm-brk-row"><span>@ ${d.tenderPct||0}% Tender on HSR</span><span class="mono">${dc.tend<0?'- ':''}₹${f2(Math.abs(dc.tend||0))}</span></div>
  <div class="cm-brk-row"><span>NS DNIT Cost</span><span class="mono">₹${f2(dc.ns)}</span></div>
  <div class="cm-brk-tot is-primary"><span>Sanctioned DNIT Cost</span><span class="mono">₹${f2(dc.total)}</span></div>
  <div class="cm-brk-foot">
   <button type="button" class="btn btn-primary btn-sm" id="btnBbrkOpenModal"><span class="material-icons" style="font-size:14px;">edit</span> View / Edit DNIT Abstract</button>
  </div>`;
}
function renderVarBrkPop(vc, v){
 const cell=$('billKpiDedCell'), netCell=$('billKpiNetCell'), pop=$('billDedPop');
 if(!cell||!pop) return;
 if(!vc||!v){cell.classList.remove('has-pop','open');netCell?.classList.remove('has-pop','open');syncBillCueVis(false);pop.style.display='none';return;}
 cell.classList.add('has-pop'); netCell?.classList.add('has-pop');
 syncBillCueVis(true);
 pop.innerHTML=`
  <div class="cm-brk-hdr"><strong><span class="material-icons" style="font-size:15px;color:var(--primary);">compare_arrows</span> ${esc(v.title||'Variation')} Summary</strong><button type="button" class="cm-brk-x" onclick="closeAllBrkPops()" aria-label="Close">×</button></div>
  <div class="bar" style="gap:5px;flex-wrap:wrap;margin-bottom:7px;">
   <span class="pill pill-green" style="font-size:10px;padding:1px 6px;">+${vc.incCount} Inc</span>
   <span class="pill pill-amber" style="font-size:10px;padding:1px 6px;background:var(--danger-bg);color:var(--danger);">−${vc.decCount} Dec</span>
   <span class="pill pill-gray" style="font-size:10px;padding:1px 6px;">${vc.omitCount} Omit</span>
   <span class="pill pill-blue" style="font-size:10px;padding:1px 6px;">${vc.newCount} New</span>
  </div>
  <div class="cm-brk-row"><span>As Per Previous Approval</span><span class="mono">₹${f2(vc.prevTotal)}</span></div>
  <div class="cm-brk-row"><span>Proposed Site Variation</span><span class="mono">₹${f2(vc.propTotal)}</span></div>
  <div class="cm-brk-tot ${vc.diffAmt>=0?'is-success':'is-danger'}"><span>Net Difference (${vc.diffPct>=0?'+':''}${vc.diffPct.toFixed(2)}%)</span><span class="mono">${vc.diffAmt>=0?'+ ':''}₹${f2(Math.abs(vc.diffAmt))}</span></div>
  <div class="cm-brk-foot">
   <button type="button" class="btn btn-primary btn-sm" id="btnBbrkOpenModal"><span class="material-icons" style="font-size:14px;">assessment</span> View Variation Summary</button>
  </div>`;
}
function updateBillBrkPopInPlace(c, b){
 renderBillDedPop(c,b);
}
function renderBillDedPop(c,b){
 const cell=$('billKpiDedCell'), netCell=$('billKpiNetCell'), pop=$('billDedPop');
 if(!cell||!pop) return;
 if(!c||!b){
  cell.classList.remove('has-pop','open'); netCell?.classList.remove('has-pop','open');
  syncBillCueVis(false);
  pop.style.display='none';
  return;
 }
 cell.classList.add('has-pop'); netCell?.classList.add('has-pop');
 syncBillCueVis(true);
 const tot=(c.taxDed||0)+(c.otherDed||0);
 const grossExtras=[
  ['Escalation Amount',+b.escAmt||0],
  ['Previous Secure Advance',+b.prevSecAdv||0],
  ['New Secure Advance',+b.newSecAdv||0]
 ].filter(([,v])=>Math.abs(v)>0.005);
 const dedLines=[
  ['Security Deposit'+(b.sdPct?` (${b.sdPct}%)`:''),c.sd],
  ['Income Tax'+(b.itPct?` (${b.itPct}%)`:''),c.it],
  ['Labour Cess'+(b.lcPct?` (${b.lcPct}%)`:''),c.lc],
  ['TDS on GST'+(b.tdsGstPct?` (${b.tdsGstPct}%)`:''),c.tds],
  ['Co-Op Society Tax'+(b.coopPct?` (${b.coopPct}%)`:''),c.coop],
  ['Already Paid',+b.alreadyPaid||0],
  ['Sec. Adv. Recovery',+b.secAdvRec||0],
  ['Recovery Amount',+b.recAmt||0],
  ['Liquidated Damages',+b.ldAmt||0]
 ].filter(([,v])=>Math.abs(+v||0)>0.005);
 pop.innerHTML=`
  <div class="cm-brk-hdr"><strong><span class="material-icons" style="font-size:15px;color:var(--primary);">receipt_long</span> ${esc(b.title||'Bill')} Breakdown</strong><button type="button" class="cm-brk-x" onclick="closeAllBrkPops()" aria-label="Close">×</button></div>
  <div class="cm-brk-sec" style="margin-top:2px;">Work Done &amp; Gross</div>
  <div class="cm-brk-row"><span>HSR Amount</span><span class="mono">₹${f2(c.hsr)}</span></div>
  <div class="cm-brk-row"><span>@ ${b.tenderPct||0}% Tender on HSR</span><span class="mono">${c.tend<0?'- ':''}₹${f2(Math.abs(c.tend||0))}</span></div>
  <div class="cm-brk-row"><span>NS Amount</span><span class="mono">₹${f2(c.ns)}</span></div>
  ${grossExtras.map(([l,v])=>`<div class="cm-brk-row"><span>${esc(l)}</span><span class="mono">₹${f2(v)}</span></div>`).join('')}
  <div class="cm-brk-row" style="font-weight:700;"><span>Total Gross</span><span class="mono">₹${f2(c.gross)}</span></div>
  <div class="cm-brk-sec">Deductions &amp; Recoveries</div>
  ${dedLines.length?dedLines.map(([l,v])=>`<div class="cm-brk-row"><span>${esc(l)}</span><span class="mono" style="color:var(--danger);">- ₹${f2(v)}</span></div>`).join(''):'<div class="cm-brk-note">No deductions entered yet.</div>'}
  <div class="cm-brk-tot is-danger"><span>Total Deductions</span><span class="mono">- ₹${f2(tot)}</span></div>
  <div class="cm-brk-tot is-success" style="border-top-style:dashed;margin-top:2px;padding-top:4px;"><span>Net Payable</span><span class="mono">₹${f2(c.net)}</span></div>
  <div class="cm-brk-foot">
   <button type="button" class="btn btn-primary btn-sm" id="btnBbrkOpenModal"><span class="material-icons" style="font-size:14px;">edit</span> Edit Abstract &amp; Deductions</button>
  </div>`;
}
function syncBillMetaSummary(p){
 const el=$('billMetaSummaryTxt'), col=$('billMetaCollapse'), chev=$('billMetaChev'), btn=$('btnBillMetaToggle');
 if(!p||!el) return;
 const tab=p.activeBillTab, d=p.dnit, v=(p.variations||[])[p.activeVarIdx||0]||null, b=ensureBills(p);
 let txt='', hasItems=false;
 if(tab==='dnit'){
  txt=[d.tenderId||'DNIT Abstract',`${d.tenderPct||0}% Tender`,d.date?fmtDMY(d.date):''].filter(Boolean).join(' • ');
  hasItems=(d.items||[]).length>0;
 } else if(tab==='variation'&&v){
  txt=[v.title||'Variation',`${v.tenderPct||0}% Tender`,v.date?fmtDMY(v.date):''].filter(Boolean).join(' • ');
  hasItems=(v.items||[]).length>0;
 } else {
  txt=[b.title||(b.billType==='final'?'Final Bill':'R.A. Bill'),`${b.tenderPct||0}% Tender`,b.date?fmtDMY(b.date):''].filter(Boolean).join(' • ');
  hasItems=(b.items||[]).length>0;
 }
 el.textContent=txt||'Details';
 const setupOpen=(tab==='bill'&&!(b.items||[]).length&&!b._setupConfirmed);
 const shouldOpen=billMetaOpenOverride!==null?billMetaOpenOverride:(!hasItems&&!setupOpen);
 if(col) col.style.display=shouldOpen?'block':'none';
 if(chev) chev.textContent=shouldOpen?'expand_less':'expand_more';
 if(btn) btn.setAttribute('aria-expanded',shouldOpen?'true':'false');
}
function renderBillDevBanner(p){
 const el=$('billDevBanner'); if(!el||!p) return;
 const tab=p.activeBillTab;
 if(tab==='dnit'){el.style.display='none';el.innerHTML='';return;}
 if(tab==='variation'){
  const v=p.variations?.[p.activeVarIdx||0];
  if(!v||v.appliedToDnit){el.style.display='none';el.innerHTML='';return;}
  const latestBill=getLatestBill(p);
  if(!latestBill||!(latestBill.items||[]).length){el.style.display='none';el.innerHTML='';return;}
  const dev=computeBillDeviations(p,latestBill);
  if(!dev.uncovered.length){
   if(v.autoSyncBillId===latestBill.id && dev.all.length){
    el.className='bill-dev-banner is-synced';
    el.style.display='flex';
    el.innerHTML=`<div class="bill-dev-left"><span class="material-icons" style="font-size:16px;">sync</span><span>Live Auto-Sync ON — all <b>${dev.all.length}</b> deviation(s) from <b>${esc(latestBill.title||'Bill')}</b> are synced.</span></div><div class="bill-dev-right"><label class="bill-dev-auto"><input type="checkbox" checked onchange="toggleDraftVarAutoSync(this.checked)"> Live Auto-Sync</label></div>`;
    return;
   }
   el.style.display='none';el.innerHTML='';return;
  }
  const parts=[];
  if(dev.uncoveredExcess.length) parts.push(`<b>${dev.uncoveredExcess.length}</b> Excess`);
  if(dev.uncoveredExtra.length) parts.push(`<b>${dev.uncoveredExtra.length}</b> Extra (Non-DNIT)`);
  el.className='bill-dev-banner'+(dev.uncoveredExcess.length?' is-crit':'');
  el.style.display='flex';
  el.innerHTML=`<div class="bill-dev-left"><span class="material-icons" style="font-size:16px;">warning_amber</span><span>${parts.join(' + ')} item(s) in <b>${esc(latestBill.title||'Bill')}</b> are not yet in this Variation.</span></div><div class="bill-dev-right"><button type="button" class="btn btn-primary btn-sm" style="padding:3px 9px;font-size:11px;" onclick="syncBillDeviationsToVariation(curProj(),{billIdx:curProj().bills.length-1,targetVarIdx:curProj().activeVarIdx||0})"><span class="material-icons" style="font-size:14px;">sync</span> Pull from ${esc(latestBill.title||'Bill')}</button></div>`;
  return;
 }
 // Active Bill tab
 const b=ensureBills(p);
 if(!b||!(b.items||[]).length){el.style.display='none';el.innerHTML='';return;}
 const dev=computeBillDeviations(p,b);
 if(!dev.all.length){el.style.display='none';el.innerHTML='';return;}
 const parts=[];
 if(dev.excess.length) parts.push(`<b>${dev.excess.length}</b> Excess (over-DNIT)`);
 if(dev.extra.length) parts.push(`<b>${dev.extra.length}</b> Extra (non-DNIT)`);
 const draftAuto=!!(dev.draftVar && dev.draftVar.autoSyncBillId===b.id);
 if(!dev.uncovered.length && dev.draftVar){
  const vIdx=p.variations.indexOf(dev.draftVar);
  el.className='bill-dev-banner is-synced';
  el.style.display='flex';
  el.innerHTML=`<div class="bill-dev-left"><span class="material-icons" style="font-size:16px;">check_circle</span><span>${parts.join(' + ')} synced in Draft <b>${esc(dev.draftVar.title)}</b>.</span></div><div class="bill-dev-right"><label class="bill-dev-auto" title="Keep draft Variation automatically updated when Bill items/quantities change"><input type="checkbox" ${draftAuto?'checked':''} onchange="toggleDraftVarAutoSync(this.checked)"> Live Auto-Sync</label><button type="button" class="btn btn-soft btn-sm" style="padding:3px 9px;font-size:11px;" onclick="const p=curProj();if(p){p.activeVarIdx=${vIdx>=0?vIdx:0};p.activeBillTab='variation';renderBill();}">Open Variation →</button></div>`;
  return;
 }
 el.className='bill-dev-banner'+(dev.uncoveredExcess.length?' is-crit':'');
 el.style.display='flex';
 el.innerHTML=`<div class="bill-dev-left"><span class="material-icons" style="font-size:16px;">warning_amber</span><span>${parts.join(' + ')} item(s) exceed sanctioned DNIT (${dev.uncovered.length} unsynced).</span></div><div class="bill-dev-right"><label class="bill-dev-auto" title="Auto-sync Excess &amp; Extra Bill deviations into the active Draft Variation"><input type="checkbox" ${draftAuto?'checked':''} onchange="toggleDraftVarAutoSync(this.checked)"> Live Auto-Sync</label><button type="button" class="btn btn-primary btn-sm" style="padding:3px 10px;font-size:11px;" onclick="syncBillDeviationsToVariation(curProj(),{billIdx:curProj()?.activeBillIdx})"><span class="material-icons" style="font-size:14px;">compare_arrows</span> Sync to Draft Variation</button></div>`;
}
function billVarPctText(dnitQty,prevQty,pq,billObj=null){
 const dq=+dnitQty||0;
 const up=(billObj?.billMode==='cumulative')?pq:r3((+prevQty||0)+pq);
 const excess=r3(up-dq);
 if(excess<=1e-6) return '';
 if(dq>0) return `+${((excess/dq)*100).toFixed(1)}%`;
 return 'Non-DNIT';
}
function syncBillActiveFilterChip(){
 const el=$('billActiveFilterChip'); if(!el) return;
 if(billFilter==='over'){
  el.style.display='inline-flex';
  el.innerHTML=`<button type="button" class="bill-over-badge" style="cursor:pointer;" onclick="billFilter='all';renderBill();" title="Click to show all rows">Over-DNIT only ×</button>`;
 } else if(billFilter==='extra'){
  el.style.display='inline-flex';
  el.innerHTML=`<button type="button" class="bill-extra-badge" style="cursor:pointer;" onclick="billFilter='all';renderBill();" title="Click to show all rows">Extra (Non-DNIT) only ×</button>`;
 } else if(billFilter==='zero'){
  el.style.display='inline-flex';
  el.innerHTML=`<button type="button" class="pill pill-amber" style="cursor:pointer;font-size:10px;padding:2px 7px;" onclick="billFilter='all';renderBill();">Zero-qty only ×</button>`;
 } else {
  el.style.display='none';
  el.innerHTML='';
 }
}
function renderBill(){
 const p=curProj();if(!p)return;
 syncNavProjReset(p);
 const b=ensureBills(p), d=p.dnit, v=(p.variations||[])[p.activeVarIdx||0]||null;
 const tab=p.activeBillTab, isDnit=(tab==='dnit'), isVar=(tab==='variation'&&!!v);
 const c=calcBill(p), dc=calcDnit(p), vc=isVar?calcVariation(v):null;
 if(isDnit){
  if($('billKpiLbl1')) $('billKpiLbl1').textContent='HSR DNIT Cost';
  if($('billKpiLbl2')) $('billKpiLbl2').textContent='NS DNIT Cost';
  if($('billKpiLbl3')) $('billKpiLbl3').innerHTML='Total DNIT / Agreement Cost <span class="cm-brk-cue" id="billDedCue" aria-hidden="true"><span class="material-icons">tune</span></span>';
  if($('billKpiDed')) $('billKpiDed').className='kpi-val';
  setKpiAmt('billKpiGross',dc.hsr);
  setKpiAmt('billKpiDed',dc.ns);
  setKpiAmt('billKpiNet',dc.total);
  renderDnitBrkPop(dc,d);
 } else if(isVar){
  if($('billKpiLbl1')) $('billKpiLbl1').textContent='As Per Previous Approval';
  if($('billKpiLbl2')) $('billKpiLbl2').textContent='Proposed Site Variation';
  if($('billKpiLbl3')) $('billKpiLbl3').innerHTML='Net Variation Difference <span class="cm-brk-cue" id="billDedCue" aria-hidden="true"><span class="material-icons">tune</span></span>';
  if($('billKpiDed')) $('billKpiDed').className='kpi-val';
  setKpiAmt('billKpiGross',vc.prevTotal);
  setKpiAmt('billKpiDed',vc.propTotal);
  if($('billKpiNet')){
   $('billKpiNet').className='kpi-val '+(vc.diffAmt>=0?'is-success':'is-danger');
   setKpiAmt('billKpiNet',Math.abs(vc.diffAmt),vc.diffAmt>=0?'+ ':'- ');
  }
  renderVarBrkPop(vc,v);
 } else {
  if($('billKpiLbl1')) $('billKpiLbl1').textContent='Total Gross Amount';
  if($('billKpiLbl2')) $('billKpiLbl2').textContent='Total Deductions';
  if($('billKpiLbl3')) $('billKpiLbl3').innerHTML='Net Payable Amount <span class="cm-brk-cue" id="billDedCue" aria-hidden="true"><span class="material-icons">tune</span></span>';
  if($('billKpiDed')) $('billKpiDed').className='kpi-val is-danger';
  if($('billKpiNet')) $('billKpiNet').className='kpi-val is-success';
  setKpiAmt('billKpiGross',c.gross);
  setKpiAmt('billKpiDed',c.taxDed+c.otherDed,'- ');
  setKpiAmt('billKpiNet',c.net);
  renderBillDedPop(c,b);
 }
 if($('btnBillSaveDefModal')) $('btnBillSaveDefModal').style.display=(tab==='bill')?'inline-flex':'none';
 renderBillSetupBanner(p,b,tab);
 syncBillMetaSummary(p);
 syncBillActiveFilterChip();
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
 if($('billSummaryTitle')) $('billSummaryTitle').textContent=isDnit?'DNIT Abstract Cost Summary':(isVar?'Variation Summary Abstract (Previous vs Proposed)':'Bill Abstract & Statutory Deductions');
 if($('billTabsBar')){
  const dTab=`<button type="button" class="${isDnit?'on':''}" data-btab="dnit" title="Sanctioned Agreement / DNIT Schedule"><span class="material-icons" style="font-size:13px;">assignment</span><span class="tab-lbl">DNIT Abstract</span></button>`;
  const vTabs=(p.variations||[]).map((vr,vi)=>`<button type="button" class="${(isVar&&vi===p.activeVarIdx)?'on':''}" data-vidx="${vi}" title="Site Variation"><span class="material-icons" style="font-size:13px;">compare_arrows</span><span class="tab-lbl">${esc(vr.title||`Variation ${vi+1}`)}${vr.appliedToDnit?' ✓':''}</span></button>`).join('');
  const rTabs=p.bills.map((bl,bi)=>{
   const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
   return `<button type="button" class="${(!isDnit&&!isVar&&bi===p.activeBillIdx)?'on':''}" data-bidx="${bi}"><span class="tab-lbl">${esc(lbl)}</span></button>`;
  }).join('');
  const sep='<span class="bill-tabs-sep" aria-hidden="true"></span>';
  $('billTabsBar').innerHTML=[dTab,vTabs,rTabs].filter(Boolean).join(sep);
 }
 if($('btnAddFinalBill')) $('btnAddFinalBill').style.display=p.bills.some(x=>x.billType==='final')?'none':'inline-flex';
 $('billTypeToggle').querySelectorAll('button').forEach(btn=>btn.classList.toggle('on',btn.dataset.btype===b.billType));
 const setValSafe=(id,val)=>{const el=$(id);if(el&&document.activeElement!==el)el.value=val;};
 setValSafe('dnitTenderId',d.tenderId||'');
 setValSafe('dnitAgency',d.agency||'');
 setValSafe('dnitTenderPct',d.tenderPct??0);
 setValSafe('dnitDateInput',d.date||'');
 if(isVar){
  setValSafe('varTitleInput',v.title||'');
  setValSafe('varAllotmentInput',v.allotmentNo||'');
  setValSafe('varTenderPct',v.tenderPct??0);
  setValSafe('varDateInput',v.date||'');
 }
 setValSafe('billTitleInput',b.title||''); setValSafe('billTenderPct',b.tenderPct??0); setValSafe('billDateInput',b.date||'');
 setValSafe('billModeSelect',b.billMode==='cumulative'?'cumulative':'incremental');

 if($('billFilterToggle')){
  const fOpts=isDnit?[['all','All'],['hsr','HSR'],['ns','NS']]:(isVar?[['all','All'],['changed','Changed'],['inc','Increase (+)'],['dec','Decrease/Omit (−)'],['new','New Items']]:[['all','All'],['pos','Measured'],['zero','Zero'],['over','Over-DNIT'],['extra','Extra']]);
  if(!fOpts.some(x=>x[0]===billFilter)) billFilter='all';
  $('billFilterToggle').innerHTML=fOpts.map(([k,lbl])=>`<button type="button" class="${billFilter===k?'on':''}" data-bfilt="${k}">${lbl}</button>`).join('');
 }
 syncBillToolbarState();
 renderBillDevBanner(p);
 const estQMap=calcEst(p).qMap;

 const bq=($('billSearchInput')?.value||'').trim().toLowerCase();
 const fbComp=resolveBillFallbackComp(p);
 const tabArr=isDnit?d.items:(isVar?v.items:b.items);
 const allBillGroups=groupBillEntries(tabArr.map((it,i)=>({it,i})),fbComp);
 const tabAmtSum=calcBillTabAmtSum(tab,tabArr);
 renderBillCompRail(p,tab,allBillGroups,tabArr.length,tabAmtSum);
 renderBillToc(tab,allBillGroups);
 const isBillSearchFilt=!!(bq||billFilter!=='all');
 renderBillSplitCtxBar(p,tab,allBillGroups,tabArr.length,tabAmtSum,isBillSearchFilt);
 if(!isBillSearchFilt&&billNavSel.mode!=='all'){
  const grpMatch=allBillGroups.find(g=>g.mc===billNavSel.mc);
  if(grpMatch) billTargetComp={mc:grpMatch.mc,sc:billNavSel.mode==='sc'?billNavSel.sc:(grpMatch.subs[0]?.sc||grpMatch.mc)};
 }
 const matchBillNav=it=>{
  if(isBillSearchFilt||billNavSel.mode==='all') return true;
  const cMc=String(it.component||'').trim()||fbComp;
  const cSc=String(it.subWork||'').trim()||cMc;
  if(billNavSel.mode==='mc') return cMc===billNavSel.mc;
  if(billNavSel.mode==='sc') return cMc===billNavSel.mc&&cSc===billNavSel.sc;
  return true;
 };
 const activeTarget=getBillDefaultTarget(p, tabArr);
 if(isDnit){
  const visDnit=d.items.map((it,i)=>({it,i})).filter(({it})=>{
   if(!matchBillNav(it)) return false;
   if(bq && !(String(it.code||'')+' '+String(it.desc||'')+' '+String(it.component||'')+' '+String(it.subWork||'')+' '+String(it.rateType||'')).toLowerCase().includes(bq)) return false;
   if(billFilter==='hsr' && it.isNs) return false;
   if(billFilter==='ns' && !it.isNs) return false;
   return true;
  });
  const dnitGroups=groupBillEntries(visDnit,fbComp);
  const renderDnitRow=({it,i})=>{
   const dq=dnitRowQty(it), amt=r2(dq*(+it.rate||0)), mLen=(it.meas||[]).length;
   const lockPill=it.rateLocked?`<span class="pill pill-green" style="font-size:9px;padding:0 5px;" title="${esc(it.rateSource||'Finalised Rate from PDF')}"><span class="material-icons" style="font-size:10px;">lock</span> Finalised</span>`:'';
   const toolBadges=typeof window.renderItemToolBadgesHtml==='function'?window.renderItemToolBadgesHtml(it,p,'dnit',{kind:'dnit',mi:0,si:0,ii:i}):'';
   return `<tr class="est-single-row" id="brow_${i}" data-bdragidx="${i}">
    ${billSelectMode?`<td class="c"><input type="checkbox" class="bill-item-ck" data-bck="${i}"></td>`:''}
    <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder">drag_indicator</span><span class="sr-badge">#${i+1}</span></td>
    <td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}">${esc(it.isNs?(it.code||'NS'):it.code)}</span></td>
    <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${esc(it.desc)}</span>${toolBadges}</td>
    <td><b>${esc(it.unit||'Unit')}</b></td>
    <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;"><button type="button" class="btn-icon bill-meas-btn ${mLen?'meas-on':''}" onclick="openMeasModal('dnit',0,0,${i})" title="Enter / Edit Measurements"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${mLen}</span></button><input type="text" inputmode="decimal" data-di="${i}" class="bill-inline-qty mono" value="${dq||''}" placeholder="0.000" ${mLen?'readonly title="Controlled by Measurement Sheet"':''} style="width:82px;"></div></td>
    <td class="r mono"><button type="button" class="rate-amt-btn" onclick="editBillRate(${i})" title="Edit finalised agreement rate"><span>₹${f2(it.rate)}</span><span class="material-icons rate-amt-edit-ic">edit</span></button><div style="display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:wrap;">${billRateTypeSelectHtml(it,i)}${lockPill}</div></td>
    <td class="r mono" data-damt="${i}" style="color:var(--primary);font-weight:700;">₹${f2(amt)}</td>
    <td class="r" style="white-space:nowrap;">
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupBillItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="delBillRow(${i})" title="Delete">×</button>
    </td>
   </tr>`;
  };
  const dGrpColSpan=billSelectMode?7:6, dFullSpan=billSelectMode?9:8;
  const dnitBody=dnitGroups.map((mcGrp,mi)=>{
   let mcSum=0;
   const scHtml=mcGrp.subs.map((scGrp,si)=>{
    const scSum=r2(scGrp.entries.reduce((s,{it})=>s+r2(dnitRowQty(it)*(+it.rate||0)),0));
    mcSum=r2(mcSum+scSum);
    return `<tr class="bill-sc-row" id="bsc_${mi}_${si}"><td colspan="${dGrpColSpan}"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;color:var(--subtext);">subdirectory_arrow_right</span>Sub-Component: <input class="bill-comp-inp" value="${esc(scGrp.sc)}" data-scmc="${esc(mcGrp.mc)}" data-scold="${esc(scGrp.sc)}" onchange="renameBillSubComp(this.dataset.scmc,this.dataset.scold,this.value)" title="Click to rename Sub-Component"> <span class="pill pill-gray" style="font-size:10px;margin-left:4px;">${scGrp.entries.length}</span></td><td class="r mono" style="font-size:11.5px;">₹${f2(scSum)}</td><td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10.5px;" data-addmc="${esc(mcGrp.mc)}" data-addsc="${esc(scGrp.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)" title="Add HSR/NS item to this Sub-Component">+ Item</button></td></tr>`+scGrp.entries.map(renderDnitRow).join('');
   }).join('');
   return `<tr class="bill-mc-row" id="bmc_${mi}"><td colspan="${dGrpColSpan}"><span class="material-icons" style="font-size:15px;vertical-align:-3px;margin-right:5px;color:var(--primary);">layers</span>Main Component: <input class="bill-comp-inp" value="${esc(mcGrp.mc)}" data-mcold="${esc(mcGrp.mc)}" onchange="renameBillComp(this.dataset.mcold,this.value)" title="Click to rename Main Component"></td><td class="r mono" style="font-size:12px;">₹${f2(mcSum)}</td><td class="r"><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" onclick="promptBillNewComponent()" title="Add new Main / Sub-Component">+ Group</button></td></tr>`+scHtml;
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
   <tr class="est-single-row est-qa-row"><td colspan="${dFullSpan}" class="qa-unified-td"><div class="qa-unified-bar"><div class="qa-code-group"><span class="qa-plus-badge" aria-hidden="true">+</span><form class="cm-code-form qa-code-form" data-codeform="billnewitem" novalidate><input placeholder="Item No. (e.g. 6.1.8) or NS..." enterkeyhint="go" autocapitalize="off" autocomplete="off" spellcheck="false" data-billnewitem="dnit" title="Type HSR Item No. (e.g. 6.1.8) or NS and press Enter"><button type="submit" class="cm-code-go" title="Add Item (Enter)" aria-label="Add Item"><span class="material-icons" style="font-size:16px;">keyboard_return</span></button></form></div><span class="qa-bill-target-hint mu">Adds under <b>${esc(activeTarget.sc)}</b></span><button type="button" class="btn btn-primary btn-sm qa-browse-btn" data-addmc="${esc(activeTarget.mc)}" data-addsc="${esc(activeTarget.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)">+ Add HSR / NS</button></div></td></tr>
   </tbody></table></div>`;
  $('billCalcRows').innerHTML=`<table class="std"><tbody>
   <tr class="tot"><td colspan="2">DNIT / AGREEMENT COST ABSTRACT</td></tr>
   <tr><td>HSR Items Total</td><td class="r mono" data-dcalc="hsr">₹ ${f2(dc.hsr)}</td></tr>
   <tr><td>Agreement Tender % on HSR <input type="number" step="0.01" data-dnitf="tenderPct" value="${d.tenderPct??0}" style="width:92px;text-align:right;padding:3px 7px;margin-left:6px;"></td><td class="r mono" data-dcalc="tend">₹ ${f2(dc.tend)}</td></tr>
   <tr><td>NS Items Total</td><td class="r mono" data-dcalc="ns">₹ ${f2(dc.ns)}</td></tr>
   ${Math.abs(dc.exactTotal-dc.total)>0.001?`<tr><td class="mu">Exact Sub-Total (Before Rounding)</td><td class="r mono mu" data-dcalc="exact">₹ ${f2(dc.exactTotal)}</td></tr>`:''}
   <tr class="gt"><td>TOTAL SANCTIONED DNIT / AGREEMENT COST (${dc.count} items • HEWP Rounded)</td><td class="r mono" data-dcalc="total">₹ ${f2(dc.total)}</td></tr>
  </tbody></table>`;
  syncBillBulkBar();
  if(pendingBillNewItemFocus){const ni=document.querySelector('[data-billnewitem]');if(ni){ni.focus();ni.scrollIntoView({block:'nearest'});}pendingBillNewItemFocus=false;}
  return;
 }

 if(isVar){
  const visVar=v.items.map((it,i)=>({it,i})).filter(({it})=>{
   if(!matchBillNav(it)) return false;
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
   const canDirect=mLen===0||(mLen===1&&!it.meas[0].linkId&&!_isLinkedToolRow(it.meas[0])&&(+it.meas[0].no||1)===1&&it.meas[0].l===''&&it.meas[0].b===''&&it.meas[0].h==='');
   const rowSt=dq>1e-6?'background:#f0fdf4;':(dq<-1e-6?'background:#fef2f2;':'');
   const diffCol=da>0.0005?'color:var(--success);':(da<-0.0005?'color:var(--danger);':'color:var(--subtext);');
   const tagBadge=(pv<=1e-9&&pr>1e-9)?'<span class="pill pill-green" style="font-size:9px;padding:0 5px;margin-right:4px;">NEW</span>':((pv>1e-9&&pr<=1e-9)?'<span class="pill pill-gray" style="font-size:9px;padding:0 5px;background:var(--danger-bg);color:var(--danger);margin-right:4px;">OMIT</span>':'');
   const propCell=canDirect
    ?`<input type="text" inputmode="decimal" data-vari="${i}" data-varf="propQty" class="bill-inline-qty mono" value="${pr||''}" placeholder="0.000" style="width:74px;">`
    :`<b style="${diffCol}">${f3(pr)}</b>`;
   const varSk='var_'+(v?.id||((p.activeVarIdx||0)+1));
   const toolBadges=typeof window.renderItemToolBadgesHtml==='function'?window.renderItemToolBadgesHtml(it,p,varSk,{kind:'var',mi:0,si:0,ii:i}):'';
   return `<tr class="est-single-row" id="brow_${i}" data-bdragidx="${i}" style="${rowSt}">
    ${billSelectMode?`<td class="c"><input type="checkbox" class="bill-item-ck" data-bck="${i}"></td>`:''}
    <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder">drag_indicator</span><span class="sr-badge">#${i+1}</span></td>
    <td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}">${esc(it.isNs?(it.code||'NS'):it.code)}</span></td>
    <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${tagBadge}${esc(it.desc)}</span>${toolBadges}</td>
    <td><b>${esc(it.unit||'Unit')}</b></td>
    <td class="r mono"><button type="button" class="rate-amt-btn" onclick="editBillRate(${i})" title="Edit variation rate"><span>₹${f2(rt)}</span><span class="material-icons rate-amt-edit-ic">edit</span></button><div>${billRateTypeSelectHtml(it,i)}</div></td>
    <td class="r"><input type="text" inputmode="decimal" data-vari="${i}" data-varf="prevQty" class="bill-inline-qty mono" value="${pv}" style="width:74px;font-weight:500;"></td>
    <td class="r mono" data-vpa="${i}">₹${f2(pa)}</td>
    <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;">${propCell}<button type="button" class="btn-icon bill-meas-btn ${mLen?'meas-on':''}" onclick="openMeasModal('var',0,0,${i})" title="Site Variation Measurements"><span class="material-icons" style="font-size:15px;">straighten</span><span class="cnt-dot">${mLen}</span></button></div></td>
    <td class="r mono" data-vra="${i}" style="font-weight:700;color:var(--primary);">₹${f2(ra)}</td>
    <td class="r mono" data-vda="${i}" style="font-weight:700;${diffCol}">${da>=0?'+':''}₹${f2(da)}<div class="mu" style="font-size:9.5px;font-weight:600;">${dq>=0?'+':''}${f3(dq)} ${esc(it.unit||'')}</div></td>
    <td><input data-vari="${i}" data-varf="remarks" value="${esc(it.remarks||'')}" placeholder="Site reason..." style="padding:3px 6px;font-size:11.5px;min-width:140px;width:100%;"></td>
    <td class="r" style="white-space:nowrap;">
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 4px;" onclick="dupBillItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="delBillRow(${i})" title="Delete">×</button>
    </td>
   </tr>`;
  };
  const vGrpSpan=billSelectMode?7:6, vFullSpan=billSelectMode?13:12;
  const varBody=varGroups.map((mcGrp,mi)=>{
   let mcPrev=0, mcProp=0;
   const scHtml=mcGrp.subs.map((scGrp,si)=>{
    let scPrev=0, scProp=0;
    scGrp.entries.forEach(({it})=>{
     const rt=+it.rate||0;
     scPrev=r3(scPrev+r3((+it.prevQty||0)*rt));
     scProp=r3(scProp+r3(varRowPropQty(it)*rt));
    });
    const scDiff=r3(scProp-scPrev);
    mcPrev=r3(mcPrev+scPrev); mcProp=r3(mcProp+scProp);
    return `<tr class="bill-sc-row" id="bsc_${mi}_${si}"><td colspan="${vGrpSpan}"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;color:var(--subtext);">subdirectory_arrow_right</span>Sub-Component: <input class="bill-comp-inp" value="${esc(scGrp.sc)}" data-scmc="${esc(mcGrp.mc)}" data-scold="${esc(scGrp.sc)}" onchange="renameBillSubComp(this.dataset.scmc,this.dataset.scold,this.value)" title="Click to rename Sub-Component"> <span class="pill pill-gray" style="font-size:10px;margin-left:4px;">${scGrp.entries.length}</span></td><td class="r mono" style="font-size:11px;">₹${f2(scPrev)}</td><td></td><td class="r mono" style="font-size:11px;">₹${f2(scProp)}</td><td class="r mono" style="font-size:11px;color:${scDiff>=0?'var(--success)':'var(--danger)'};">${scDiff>=0?'+':''}₹${f2(scDiff)}</td><td></td><td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10.5px;" data-addmc="${esc(mcGrp.mc)}" data-addsc="${esc(scGrp.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)" title="Add extra item to this Sub-Component">+ Item</button></td></tr>`+scGrp.entries.map(renderVarRow).join('');
   }).join('');
   const mcDiff=r3(mcProp-mcPrev);
   return `<tr class="bill-mc-row" id="bmc_${mi}"><td colspan="${vGrpSpan}"><span class="material-icons" style="font-size:15px;vertical-align:-3px;margin-right:5px;color:var(--primary);">layers</span>Main Component: <input class="bill-comp-inp" value="${esc(mcGrp.mc)}" data-mcold="${esc(mcGrp.mc)}" onchange="renameBillComp(this.dataset.mcold,this.value)" title="Click to rename Main Component"></td><td class="r mono" style="font-size:11.5px;">₹${f2(mcPrev)}</td><td></td><td class="r mono" style="font-size:11.5px;">₹${f2(mcProp)}</td><td class="r mono" style="font-size:11.5px;color:${mcDiff>=0?'var(--success)':'var(--danger)'};">${mcDiff>=0?'+':''}₹${f2(mcDiff)}</td><td></td><td class="r"><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" onclick="promptBillNewComponent()" title="Add new Main / Sub-Component">+ Group</button></td></tr>`+scHtml;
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
   <tr class="est-single-row est-qa-row"><td colspan="${vFullSpan}" class="qa-unified-td"><div class="qa-unified-bar"><div class="qa-code-group"><span class="qa-plus-badge" aria-hidden="true">+</span><form class="cm-code-form qa-code-form" data-codeform="billnewitem" novalidate><input placeholder="Extra HSR Item No. or NS..." enterkeyhint="go" autocapitalize="off" autocomplete="off" spellcheck="false" data-billnewitem="variation" title="Type extra HSR Item No. (e.g. 6.1.8) or NS and press Enter (Prev Qty = 0)"><button type="submit" class="cm-code-go" title="Add Extra Item (Enter)" aria-label="Add Extra Item"><span class="material-icons" style="font-size:16px;">keyboard_return</span></button></form></div><span class="qa-bill-target-hint mu">Adds under <b>${esc(activeTarget.sc)}</b> (Prev Qty = 0)</span><button type="button" class="btn btn-primary btn-sm qa-browse-btn" data-addmc="${esc(activeTarget.mc)}" data-addsc="${esc(activeTarget.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)">+ Add HSR / NS</button></div></td></tr>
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
  if(!matchBillNav(it)) return false;
  const pq=itemQty(it,estQMap), up=billRowUptodateQty(it,b,estQMap), dq=+it.dnitQty||0, vari=r3(dq-up);
  const isExtra=(dq<=1e-9 && up>1e-6);
  const isOver=(dq>1e-9 && vari<-1e-6);
  if(bq && !(String(it.code||'')+' '+String(it.desc||'')+' '+String(it.component||'')+' '+String(it.subWork||'')+' '+String(it.rateType||'')).toLowerCase().includes(bq)) return false;
  if(billFilter==='pos' && pq<=0) return false;
  if(billFilter==='zero' && Math.abs(pq)>1e-9) return false;
  if(billFilter==='over' && !isOver) return false;
  if(billFilter==='extra' && !isExtra) return false;
  return true;
 });
 const billGroups=groupBillEntries(visItems,fbComp);
 const renderBillRow=({it,i})=>{
  const {q:pq,pctPay,netAmt:amt}=billRowAmounts(it,estQMap);
  const up=billRowUptodateQty(it,b,estQMap), dq=+it.dnitQty||0, vari=r3(dq-up);
  const isExtra=(dq<=1e-9 && up>1e-6);
  const isOver=(dq>1e-9 && vari<-1e-6)||pq<0;
  const isZero=(Math.abs(pq)<1e-9);
  const pctStr=(isOver||isExtra)?billVarPctText(it.dnitQty,it.prevQty,pq,b):'';
  const mLen=(it.meas||[]).length;
  const canDirect=mLen===0||(mLen===1&&!it.meas[0].linkId&&!_isLinkedToolRow(it.meas[0])&&(+it.meas[0].no||1)===1&&it.meas[0].l===''&&it.meas[0].b===''&&it.meas[0].h==='');
  const rowCls=`est-single-row${isExtra?' is-extra-item':(isOver?' is-over-dnit':(isZero?' is-zero-qty':''))}`;
  const qtyCell=canDirect
   ?`<input type="text" inputmode="decimal" value="${pq||''}" placeholder="0.000" data-bdirect="${i}" class="bill-inline-qty mono">`
   :`<b style="${isExtra?'color:#b45309;':(isOver?'color:var(--danger);':'')}">${f3(pq)}</b>`;
  const lockPill=it.rateLocked?`<span class="pill pill-green" style="font-size:9px;padding:0 4px;" title="${esc(it.rateSource||'Finalised Rate from PDF')}"><span class="material-icons" style="font-size:10px;">lock</span> Final</span>`:'';
  const varBadge=isExtra
   ?`<span class="bill-extra-badge" data-bvar="${i}" title="Extra item not in DNIT — sync to Variation!">EXTRA</span><span class="bill-var-pct is-extra" data-bvarpct="${i}">+${f3(up)}</span>`
   :(isOver
    ?`<span class="bill-over-badge" data-bvar="${i}" title="Exceeds DNIT quantity!">${vari<-1e-6?`+${f3(Math.abs(vari))}`:f3(vari)}</span><span class="bill-var-pct" data-bvarpct="${i}">${pctStr}</span>`
    :`<span class="pill pill-green" data-bvar="${i}" style="font-size:10.5px;padding:2px 6px;">${f3(vari)}</span><span class="bill-var-pct" data-bvarpct="${i}" style="display:none;"></span>`);
  const billSk='bill_'+(b?.id||((p.activeBillIdx||0)+1));
  const toolBadges=typeof window.renderItemToolBadgesHtml==='function'?window.renderItemToolBadgesHtml(it,p,billSk,{kind:'bill',mi:0,si:0,ii:i}):'';
  return `<tr class="${rowCls}" id="brow_${i}" data-bdragidx="${i}" data-brow="${i}">
   ${billSelectMode?`<td class="c"><input type="checkbox" class="bill-item-ck" data-bck="${i}"></td>`:''}
   <td class="sno-cell"><span class="material-icons drag-handle" title="Drag up/down to reorder">drag_indicator</span><span class="sr-badge">#${i+1}</span></td>
   <td><span class="pill ${it.isNs?'pill-amber':'pill-blue'}" style="font-size:10.5px;padding:2px 6px;">${esc(it.isNs?'NS':it.code)}</span></td>
   <td style="font-weight:500;"><span class="item-desc-text" title="${esc(it.desc)}">${esc(it.desc)}</span>${toolBadges}</td>
   <td><b>${esc(it.unit)}</b></td>
   <td class="r mono">${f3(it.dnitQty)}</td>
   <td class="r"><input type="text" inputmode="decimal" data-bi="${i}" data-bf="prevQty" value="${it.prevQty}" class="bill-inline-qty mono" style="width:60px;font-weight:500;"></td>
   <td class="r mono"><div style="display:inline-flex;align-items:center;gap:4px;">${qtyCell}<button type="button" class="btn-icon bill-meas-btn ${mLen?'meas-on':''}" onclick="openMeasModal('bill',0,0,${i})" title="Present Qty Measurements"><span class="material-icons" style="font-size:14px;">straighten</span><span class="cnt-dot">${mLen}</span></button></div></td>
   <td class="r mono"><button type="button" class="rate-amt-btn" onclick="editBillRate(${i})" title="Edit finalised bill rate"><span>₹${f2(it.rate)}</span><span class="material-icons rate-amt-edit-ic">edit</span></button><div style="display:flex;align-items:center;justify-content:flex-end;gap:2px;flex-wrap:wrap;">${billRateTypeSelectHtml(it,i)}${lockPill}</div></td>
   <td class="r"><input type="text" inputmode="decimal" data-bi="${i}" data-bf="pctPayable" value="${pctPay}" class="bill-inline-qty mono" style="width:54px;" title="% Payable (e.g. 100, 90, 85, 75)"></td>
   <td class="r mono bill-amt-col" data-bamt="${i}" style="color:${isExtra?'#b45309':(isOver?'var(--danger)':'var(--primary)')};font-weight:700;">₹${f2(amt)}</td>
   <td class="r">${varBadge}</td>
   <td class="r" style="white-space:nowrap;">
    <button type="button" class="btn btn-soft btn-sm" style="padding:2px 3px;" onclick="dupBillItem(${i})" title="Duplicate Item"><span class="material-icons" style="font-size:13px;">content_copy</span></button>
    <button type="button" class="btn btn-danger btn-sm" style="padding:2px 5px;" onclick="delBillRow(${i})" title="Delete">×</button>
   </td>
  </tr>`;
 };
 const bGrpSpan=billSelectMode?10:9, bFullSpan=billSelectMode?13:12;
 const billBody=billGroups.map((mcGrp,mi)=>{
  let mcSum=0;
  const scHtml=mcGrp.subs.map((scGrp,si)=>{
   const scSum=scGrp.entries.reduce((s,{it})=>s+billRowAmounts(it).netAmt,0);
   mcSum+=scSum;
   return `<tr class="bill-sc-row" id="bsc_${mi}_${si}"><td colspan="${bGrpSpan}"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;color:var(--subtext);">subdirectory_arrow_right</span>Sub: <input class="bill-comp-inp" value="${esc(scGrp.sc)}" data-scmc="${esc(mcGrp.mc)}" data-scold="${esc(scGrp.sc)}" onchange="renameBillSubComp(this.dataset.scmc,this.dataset.scold,this.value)" title="${esc(scGrp.sc)} — Click to rename"> <span class="pill pill-gray" style="font-size:10px;margin-left:4px;">${scGrp.entries.length}</span></td><td class="r mono bill-amt-col" style="font-size:11.5px;">₹${f2(scSum)}</td><td></td><td class="r"><button type="button" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10.5px;" data-addmc="${esc(mcGrp.mc)}" data-addsc="${esc(scGrp.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)" title="Add item to this Sub-Component">+ Item</button></td></tr>`+scGrp.entries.map(renderBillRow).join('');
  }).join('');
  return `<tr class="bill-mc-row" id="bmc_${mi}"><td colspan="${bGrpSpan}"><span class="material-icons" style="font-size:15px;vertical-align:-3px;margin-right:5px;color:var(--primary);">layers</span>Main: <input class="bill-comp-inp" value="${esc(mcGrp.mc)}" data-mcold="${esc(mcGrp.mc)}" onchange="renameBillComp(this.dataset.mcold,this.value)" title="${esc(mcGrp.mc)} — Click to rename"></td><td class="r mono bill-amt-col" style="font-size:12px;">₹${f2(mcSum)}</td><td></td><td class="r"><button type="button" class="btn btn-ghost btn-sm" style="padding:1px 6px;font-size:10.5px;" onclick="promptBillNewComponent()" title="Add new Main / Sub-Component">+ Group</button></td></tr>`+scHtml;
 }).join('');

 $('billListWrap').innerHTML=`<div style="overflow-x:auto;"><table class="std est-tbl bill-reg-tbl">
  <thead><tr>
   ${billSelectMode?`<th class="c" style="width:32px;"><input type="checkbox" class="bill-all-ck" title="Select all rows"></th>`:''}
   <th style="width:42px;">Sr.</th>
   <th style="width:74px;">Item No.</th>
   <th style="min-width:145px;">Description</th>
   <th style="width:46px;">Unit</th>
   <th class="r" style="width:68px;">DNIT</th>
   <th class="r" style="width:64px;">Prev</th>
   <th class="r" style="width:98px;">Present</th>
   <th class="r" style="width:106px;">Rate &amp; Type</th>
   <th class="r" style="width:52px;">% Pay</th>
   <th class="r bill-amt-col" style="width:88px;">Amount</th>
   <th class="r" style="width:90px;" title="Remaining DNIT Balance (positive) or Excess / Extra (red/amber)">Bal. / Excess</th>
   <th style="width:44px;"></th>
  </tr></thead>
  <tbody>${billBody}
  ${!b.items.length?`<tr><td colspan="${bFullSpan}" style="padding:14px;">${d.items.length?renderEmptyState({icon:'sync_alt',title:'No Items in This Bill Tab Yet',subtitle:`Your DNIT Abstract has ${d.items.length} sanctioned item(s) ready to load with finalised rates.`,ctaLabel:'Load from DNIT Abstract',ctaOnclick:'syncDnitToActiveBill()',secondaryLabel:'Import HEWP PDF',secondaryOnclick:"$('btnBillImportPdf').click()"}):renderEmptyState({icon:'receipt_long',title:'No Running / Final Bill Items Yet',subtitle:'Start with DNIT Abstract, pull items from your Detailed Estimate, import a HEWP PDF, or type an HSR code below.',ctaLabel:'Open DNIT Abstract',ctaOnclick:"curProj().activeBillTab='dnit';renderBill();",secondaryLabel:'Import HEWP PDF',secondaryOnclick:"$('btnBillImportPdf').click()"})}</td></tr>`:(!visItems.length?`<tr><td colspan="${bFullSpan}" class="c mu" style="padding:14px;">No bill items match this filter.</td></tr>`:'')}
  <tr class="est-single-row est-qa-row"><td colspan="${bFullSpan}" class="qa-unified-td"><div class="qa-unified-bar"><div class="qa-code-group"><span class="qa-plus-badge" aria-hidden="true">+</span><form class="cm-code-form qa-code-form" data-codeform="billnewitem" novalidate><input placeholder="Item No. (e.g. 6.1.8) or NS..." enterkeyhint="go" autocapitalize="off" autocomplete="off" spellcheck="false" data-billnewitem="bill" title="Type HSR Item No. (e.g. 6.1.8) or NS and press Enter"><button type="submit" class="cm-code-go" title="Add Item (Enter)" aria-label="Add Item"><span class="material-icons" style="font-size:16px;">keyboard_return</span></button></form></div><span class="qa-bill-target-hint mu">Adds under <b>${esc(activeTarget.sc)}</b></span><button type="button" class="btn btn-primary btn-sm qa-browse-btn" data-addmc="${esc(activeTarget.mc)}" data-addsc="${esc(activeTarget.sc)}" onclick="addBillTargetItem(this.dataset.addmc,this.dataset.addsc)">+ Add HSR / NS</button></div></td></tr>
  </tbody></table></div>`;

 const inp=(k,v)=>`<input type="number" step="0.01" data-billf="${k}" value="${v}" style="width:110px; text-align:right; padding:4px 8px;">`;
 const isCumBill=b.billMode==='cumulative';
 const prevTaxInp=(k,v)=>isCumBill?` <label class="mu" style="font-size:10.5px;white-space:nowrap;">Prev ₹<input type="number" step="1" data-billf="${k}" value="${+v||0}" class="bill-prev-tax-inp"></label>`:'';
 const modeBar=`<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;padding:7px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);font-size:12px;">
  <span style="font-weight:600;">Quantity Mode: <span class="pill ${isCumBill?'pill-amber':'pill-blue'}" style="font-size:10.5px;margin-left:4px;">${isCumBill?'Cumulative (Up-to-Date)':'Incremental (Since Last Bill)'}</span></span>
  <select data-native="1" data-billmode="1" style="width:auto;padding:3px 8px;font-size:11.5px;">
   <option value="incremental" ${!isCumBill?'selected':''}>Incremental (Since Last Bill)</option>
   <option value="cumulative" ${isCumBill?'selected':''}>Cumulative (Up-to-Date)</option>
  </select>
 </div>`;
 const alreadyPaidWarn=(!isCumBill && (+b.alreadyPaid||0)>0)?`<div class="bill-mode-warn"><b>Note:</b> This bill is in <b>Incremental</b> mode — <b>Already Paid (₹${f2(b.alreadyPaid)})</b> is subtracted from Net Payable without reducing taxBase. If this bill represents cumulative up-to-date work done, switch Quantity Mode above to <b>Cumulative</b>.</div>`:'';
 $('billCalcRows').innerHTML=modeBar+`<table class="std"><tbody>
  <tr class="tot"><td colspan="2">DETAILS</td></tr>
  <tr><td>HSR Amount</td><td class="r mono" data-bcalc="hsr">₹ ${f2(c.hsr)}</td></tr>
  <tr><td>Tender % Above/Below HSR ${inp('tenderPct',b.tenderPct)}</td><td class="r mono" data-bcalc="tend">₹ ${f2(c.tend)}</td></tr>
  <tr><td>NS Amount</td><td class="r mono" data-bcalc="ns">₹ ${f2(c.ns)}</td></tr>
  <tr class="tot"><td>Total Amount</td><td class="r mono" data-bcalc="totAmt">₹ ${f2(c.totAmt)}</td></tr>
  <tr><td>Escalation Amount (₹)</td><td class="r">${inp('escAmt',b.escAmt)}</td></tr>
  <tr><td>Previous Secure Advance (₹) <span class="mu" style="font-size:10px;">(excl. from tax)</span></td><td class="r">${inp('prevSecAdv',b.prevSecAdv)}</td></tr>
  <tr><td>New Secure Advance (₹) <span class="mu" style="font-size:10px;">(excl. from tax)</span></td><td class="r">${inp('newSecAdv',b.newSecAdv)}</td></tr>
  <tr class="tot"><td>Total Gross Amount</td><td class="r mono" data-bcalc="gross">₹ ${f2(c.gross)}</td></tr>
  <tr class="tot"><td colspan="2">DEDUCTIONS <span class="mu" style="font-weight:500;font-size:10.5px;">(Tax base: ₹${f2(c.taxBase)} excl. Secure Advance)</span></td></tr>
  <tr><td>Deduct Security (%) ${inp('sdPct',b.sdPct)}${prevTaxInp('prevSd',b.prevSd)}</td><td class="r mono" data-bcalc="sd">- ₹ ${f2(c.sd)}</td></tr>
  <tr><td>Deduct Income Tax (%) ${inp('itPct',b.itPct)}${prevTaxInp('prevIt',b.prevIt)}</td><td class="r mono" data-bcalc="it">- ₹ ${f2(c.it)}</td></tr>
  <tr><td>Deduct Labour Cess (%) ${inp('lcPct',b.lcPct)}${prevTaxInp('prevLc',b.prevLc)}</td><td class="r mono" data-bcalc="lc">- ₹ ${f2(c.lc)}</td></tr>
  <tr><td>Deduct TDS on GST (%) ${inp('tdsGstPct',b.tdsGstPct)}${prevTaxInp('prevTds',b.prevTds)}</td><td class="r mono" data-bcalc="tds">- ₹ ${f2(c.tds)}</td></tr>
  <tr><td>Deduct Co-Op Society Tax (%) ${inp('coopPct',b.coopPct)}${prevTaxInp('prevCoop',b.prevCoop)}</td><td class="r mono" data-bcalc="coop">- ₹ ${f2(c.coop)}</td></tr>
  <tr class="tot"><td>Total Tax Deductions</td><td class="r mono" data-bcalc="taxDed" style="color:var(--danger);">- ₹ ${f2(c.taxDed)}</td></tr>
  <tr><td>Already Paid Amount (₹)${alreadyPaidWarn}</td><td class="r">${inp('alreadyPaid',b.alreadyPaid)}</td></tr>
  <tr><td>Secure Advance Recover in this Bill (₹)</td><td class="r">${inp('secAdvRec',b.secAdvRec)}</td></tr>
  <tr><td>Recovery Amount (₹)</td><td class="r">${inp('recAmt',b.recAmt)}</td></tr>
  <tr><td>Liquidated Damages (LD) Amount (₹)</td><td class="r">${inp('ldAmt',b.ldAmt)}</td></tr>
  <tr class="gt"><td>Net Payable Amount (${b.billType==='final'?'FINAL SETTLEMENT':'R.A. BILL'})</td><td class="r mono" data-bcalc="net">₹ ${f2(c.net)}</td></tr>
 </tbody></table><div class="mu" style="font-size:11px;margin-top:6px;">HEWP Rounding Applied: Item amounts &amp; Tender % truncated toward zero to ₹1; Statutory taxes rounded up (ceil) to ₹1 on Work Done + Escalation.</div>`;
 syncBillBulkBar();
 if(pendingBillNewItemFocus){const ni=document.querySelector('[data-billnewitem]');if(ni){ni.focus();ni.scrollIntoView({block:'nearest'});}pendingBillNewItemFocus=false;}
}
function updateBillComputedOnly(){
 const p=curProj(); if(!p)return;
 const b=ensureBills(p);
 const estQMap=calcEst(p).qMap;
 if(p.activeBillTab==='dnit'){
  const dc=calcDnit(p);
  setKpiAmt('billKpiGross',dc.hsr); setKpiAmt('billKpiDed',dc.ns); setKpiAmt('billKpiNet',dc.total);
  renderDnitBrkPop(dc,p.dnit);
  (p.dnit?.items||[]).forEach((it,i)=>{
   const ae=document.querySelector(`[data-damt="${i}"]`);
   if(ae) ae.textContent=`₹${f2(r2(dnitRowQty(it,estQMap)*(+it.rate||0)))}`;
  });
  const s=(k,v)=>{const el=document.querySelector(`[data-dcalc="${k}"]`);if(el)el.textContent=v;};
  s('hsr',`₹ ${f2(dc.hsr)}`); s('tend',`₹ ${f2(dc.tend)}`); s('ns',`₹ ${f2(dc.ns)}`); s('exact',`₹ ${f2(dc.exactTotal)}`); s('total',`₹ ${f2(dc.total)}`);
  flashScheduleSave(); return;
 }
 if(p.activeBillTab==='variation'){
  const v=p.variations?.[p.activeVarIdx||0]; if(!v) return;
  const vc=calcVariation(v,p);
  setKpiAmt('billKpiGross',vc.prevTotal); setKpiAmt('billKpiDed',vc.propTotal);
  if($('billKpiNet')){
   $('billKpiNet').className='kpi-val '+(vc.diffAmt>=0?'is-success':'is-danger');
   setKpiAmt('billKpiNet',Math.abs(vc.diffAmt),vc.diffAmt>=0?'+ ':'- ');
  }
  renderVarBrkPop(vc,v);
  (v.items||[]).forEach((it,i)=>{
   const pv=+it.prevQty||0, pr=varRowPropQty(it,estQMap), rt=+it.rate||0;
   const pa=r2(pv*rt), ra=r2(pr*rt), dq=r3(pr-pv), da=r2(ra-pa);
   const paEl=document.querySelector(`[data-vpa="${i}"]`); if(paEl) paEl.textContent=`₹${f2(pa)}`;
   const raEl=document.querySelector(`[data-vra="${i}"]`); if(raEl) raEl.textContent=`₹${f2(ra)}`;
   const daEl=document.querySelector(`[data-vda="${i}"]`);
   if(daEl){
    daEl.style.color=da>0.005?'var(--success)':(da<-0.005?'var(--danger)':'var(--subtext)');
    daEl.innerHTML=`${da>=0?'+':''}₹${f2(da)}<div class="mu" style="font-size:9.5px;font-weight:600;">${dq>=0?'+':''}${f3(dq)} ${esc(it.unit||'')}</div>`;
   }
  });
  flashScheduleSave(); return;
 }
 const c=calcBill(p);
 setKpiAmt('billKpiGross',c.gross);
 setKpiAmt('billKpiDed',c.taxDed+c.otherDed,'- ');
 setKpiAmt('billKpiNet',c.net);
 renderBillDedPop(c,b);
 renderBillAttn(p);
 renderBillDevBanner(p);
 (b.items||[]).forEach((it,i)=>{
  const {q:pq,netAmt:amt}=billRowAmounts(it,estQMap);
  const up=billRowUptodateQty(it,b,estQMap), dq=+it.dnitQty||0, vari=r3(dq-up);
  const isExtra=(dq<=1e-9 && up>1e-6);
  const isOver=(dq>1e-9 && vari<-1e-6)||pq<0, isZero=(Math.abs(pq)<1e-9);
  const tr=document.querySelector(`tr[data-brow="${i}"]`);
  if(tr){
   tr.classList.toggle('is-extra-item',isExtra);
   tr.classList.toggle('is-over-dnit',!isExtra&&isOver);
   tr.classList.toggle('is-zero-qty',!isExtra&&!isOver&&isZero);
  }
  const ae=document.querySelector(`[data-bamt="${i}"]`);
  if(ae){ae.textContent=`₹${f2(amt)}`;ae.style.color=isExtra?'#b45309':(isOver?'var(--danger)':'var(--primary)');}
  const ve=document.querySelector(`[data-bvar="${i}"]`);
  if(ve){
   if(isExtra){
    ve.textContent='EXTRA';
    ve.className='bill-extra-badge';
    ve.removeAttribute('style');
   } else if(isOver){
    ve.textContent=vari<-1e-6?`+${f3(Math.abs(vari))}`:f3(vari);
    ve.className='bill-over-badge';
    ve.removeAttribute('style');
   } else {
    ve.textContent=f3(vari);
    ve.className='pill pill-green';
    ve.style.fontSize='10.5px';
    ve.style.padding='2px 6px';
   }
  }
  const vp=document.querySelector(`[data-bvarpct="${i}"]`);
  if(vp){
   if(isExtra){
    vp.textContent=`+${f3(up)}`;
    vp.className='bill-var-pct is-extra';
    vp.style.display='block';
   } else {
    const pt=isOver?billVarPctText(it.dnitQty,it.prevQty,pq,b):'';
    vp.textContent=pt;
    vp.className='bill-var-pct';
    vp.style.display=pt?'block':'none';
   }
  }
 });
 const setC=(k,txt)=>{const el=document.querySelector(`[data-bcalc="${k}"]`);if(el)el.textContent=txt;};
 setC('hsr',`₹ ${f2(c.hsr)}`);
 setC('tendLbl',`@ ${b.tenderPct}% on HSR`);
 setC('tend',`₹ ${f2(c.tend)}`);
 setC('ns',`₹ ${f2(c.ns)}`);
 setC('totAmt',`₹ ${f2(c.totAmt)}`);
 setC('gross',`₹ ${f2(c.gross)}`);
 setC('sd',`- ₹ ${f2(c.sd)}`);
 setC('it',`- ₹ ${f2(c.it)}`);
 setC('lc',`- ₹ ${f2(c.lc)}`);
 setC('tds',`- ₹ ${f2(c.tds)}`);
 setC('coop',`- ₹ ${f2(c.coop)}`);
 setC('taxDed',`- ₹ ${f2(c.taxDed)}`);
 setC('net',`₹ ${f2(c.net)}`);
 saveProjectsLocal();
 renderProjects();
}
function positionDropInViewport(drop, btn){
 if(!drop||!btn) return;
 drop.style.position='fixed';
 drop.style.visibility='hidden';
 drop.style.display='flex';
 drop.style.right='auto';
 drop.style.bottom='auto';
 drop.style.zIndex='270';
 const br=btn.getBoundingClientRect();
 const dw=drop.offsetWidth||204;
 const dh=drop.offsetHeight||180;
 const vw=window.innerWidth, vh=window.innerHeight;
 const left=Math.max(8,Math.min(br.right-dw,vw-dw-8));
 const top=(br.bottom+6+dh<=vh-8)?(br.bottom+6):Math.max(8,br.top-dh-6);
 drop.style.left=left+'px';
 drop.style.top=top+'px';
 drop.style.visibility='visible';
}
function closeFixedActionDrops(){
 [['estActionsDrop','btnEstActionsMenu'],['billActionsDrop','btnBillActionsMenu'],['billTabMenuDrop','btnBillTabMenu']].forEach(([did,bid])=>{
  const d=$(did); if(d) d.style.display='none';
  $(bid)?.setAttribute('aria-expanded','false');
 });
}
window.addEventListener('resize',closeFixedActionDrops);
$('workspaceScroll')?.addEventListener('scroll',closeFixedActionDrops,{passive:true});
$('btnEstActionsMenu')?.addEventListener('click',e=>{
 e.stopPropagation();
 const d=$('estActionsDrop'), b=$('btnEstActionsMenu'); if(!d||!b) return;
 const open=d.style.display==='none'||!d.style.display;
 closeFixedActionDrops();
 if(open){ positionDropInViewport(d,b); b.setAttribute('aria-expanded','true'); }
});
$('estActionsDrop')?.addEventListener('click',e=>{
 if(e.target.closest('button')){
  $('estActionsDrop').style.display='none';
  $('btnEstActionsMenu')?.setAttribute('aria-expanded','false');
 }
});
$('btnBillActionsMenu')?.addEventListener('click',e=>{
 e.stopPropagation();
 const d=$('billActionsDrop'), b=$('btnBillActionsMenu'); if(!d||!b) return;
 const open=d.style.display==='none'||!d.style.display;
 closeFixedActionDrops();
 if(open){ positionDropInViewport(d,b); b.setAttribute('aria-expanded','true'); }
});
$('billActionsDrop')?.addEventListener('click',e=>{
 if(e.target.closest('button')){
  $('billActionsDrop').style.display='none';
  $('btnBillActionsMenu')?.setAttribute('aria-expanded','false');
 }
});
$('btnBillMetaToggle')?.addEventListener('click',()=>{
 const col=$('billMetaCollapse');
 billMetaOpenOverride=col?.style.display==='none';
 syncBillMetaSummary(curProj());
});
$('btnOpenBillAbstract')?.addEventListener('click',()=>window.openBillAbstractModal());
$('btnBillSaveDefModal')?.addEventListener('click',()=>{const p=curProj();if(p)saveBillDefaultsToPrefs(ensureBills(p));});
function toggleBillBrkPop(e){
 if(e.target.closest('#billDedPop')) return;
 const netCell=$('billKpiNetCell');
 if(!netCell?.classList.contains('has-pop')) return;
 $('estKpiGrandCell')?.classList.remove('open');
 const on=netCell.classList.toggle('open');
 netCell.setAttribute('aria-expanded',on?'true':'false');
 syncBrkBackdrop();
}
$('billKpiDedCell')?.addEventListener('click',toggleBillBrkPop);
$('billKpiNetCell')?.addEventListener('click',toggleBillBrkPop);
$('billKpiNetCell')?.addEventListener('keydown',e=>{
 if((e.key==='Enter'||e.key===' ')&&e.target===$('billKpiNetCell')){e.preventDefault();toggleBillBrkPop(e);}
});
$('estKpiGrandCell')?.addEventListener('click',e=>{
 if(e.target.closest('#estBrkPop')) return;
 $('billKpiDedCell')?.classList.remove('open');
 const on=$('estKpiGrandCell').classList.toggle('open');
 $('estKpiGrandCell').setAttribute('aria-expanded',on?'true':'false');
 if(on){const p=curProj();if(p)renderEstBrkPop(p,calcEst(p));}
 syncBrkBackdrop();
});
$('estKpiGrandCell')?.addEventListener('keydown',e=>{
 if((e.key==='Enter'||e.key===' ')&&e.target===$('estKpiGrandCell')){e.preventDefault();$('estKpiGrandCell').click();}
});
$('cmBrkBackdrop')?.addEventListener('click',closeAllBrkPops);
$('estBrkPop')?.addEventListener('click',e=>{
 if(e.target.closest('#btnEbrkFull')){closeAllBrkPops({instant:true});$('deChargesModal')?.classList.add('open');}
});
$('billDedPop')?.addEventListener('click',e=>{
 if(e.target.closest('#btnBbrkOpenModal')){closeAllBrkPops({instant:true});window.openBillAbstractModal();}
});
// Pulse the golden breakdown cue whenever Charges or Bill Abstract modal closes
(function observeBrkModalClose(){
 if(typeof MutationObserver==='undefined') return;
 [['deChargesModal','estBrkCue'],['billAbstractModal','billDedCue']].forEach(([mid,cueId])=>{
  const el=$(mid); if(!el) return;
  let wasOpen=el.classList.contains('open');
  new MutationObserver(()=>{
   const isOpen=el.classList.contains('open');
   if(wasOpen&&!isOpen) pulseBrkCue(cueId);
   wasOpen=isOpen;
  }).observe(el,{attributes:true,attributeFilter:['class']});
 });
})();
// Split-pane Component Tree click handlers (Desktop Rails & Shared Mobile Sheet)
function handleEstTreeClick(e){
 const tog=e.target.closest('[data-etog]');
 if(tog){e.stopPropagation();const id=tog.dataset.etog;estMcExpanded.set(id,!(estMcExpanded.has(id)?estMcExpanded.get(id):true));renderEstimate();return;}
 const addSub=e.target.closest('[data-eaddsub]');
 if(addSub){
  e.stopPropagation();
  const p=curProj(), mi=+addSub.dataset.eaddsub, mc=p?.estimate?.components?.[mi]; if(!mc)return;
  mc.subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});
  estMcExpanded.set(mc.id,true);
  estNavSel={mode:'sc',mi,si:mc.subs.length-1};
  closeCompSheet(); renderEstimate(); return;
 }
 const btn=e.target.closest('[data-enav]'); if(!btn) return;
 const mode=btn.dataset.enav;
 if(mode==='all') estNavSel={mode:'all',mi:-1,si:-1};
 else if(mode==='mc') estNavSel={mode:'mc',mi:+btn.dataset.emi,si:-1};
 else if(mode==='sc') estNavSel={mode:'sc',mi:+btn.dataset.emi,si:+btn.dataset.esi};
 if($('estCompFilter')) $('estCompFilter').value=estNavSel.mode==='mc'?String(estNavSel.mi):'';
 closeCompSheet(); renderEstimate();
}
function handleBillTreeClick(e){
 const tog=e.target.closest('[data-btog]');
 if(tog){e.stopPropagation();const mc=tog.dataset.btog;billMcExpanded.set(mc,!(billMcExpanded.has(mc)?billMcExpanded.get(mc):true));renderBill();return;}
 const btn=e.target.closest('[data-bnav]'); if(!btn) return;
 const mode=btn.dataset.bnav;
 if(mode==='all') billNavSel={mode:'all',mc:'',sc:''};
 else if(mode==='mc') billNavSel={mode:'mc',mc:btn.dataset.bmc||'',sc:''};
 else if(mode==='sc') billNavSel={mode:'sc',mc:btn.dataset.bmc||'',sc:btn.dataset.bsc||''};
 closeCompSheet(); renderBill();
}
$('estCompRailBody')?.addEventListener('click',handleEstTreeClick);
$('billCompRailBody')?.addEventListener('click',handleBillTreeClick);
$('compSheetBody')?.addEventListener('click',e=>{
 if(_compSheetKind==='est') handleEstTreeClick(e);
 else handleBillTreeClick(e);
});
$('btnEstRailCollapse')?.addEventListener('click',()=>{estRailCollapsed=true;try{localStorage.setItem('cm_est_rail_col','1');}catch(_){}renderEstimate();});
$('btnBillRailCollapse')?.addEventListener('click',()=>{billRailCollapsed=true;try{localStorage.setItem('cm_bill_rail_col','1');}catch(_){}renderBill();});
$('btnEstRailAddMc')?.addEventListener('click',()=>$('btnAddMainComp')?.click());
$('btnBillRailAddGrp')?.addEventListener('click',()=>promptBillNewComponent());
$('btnCompSheetClose')?.addEventListener('click',closeCompSheet);
$('btnCompSheetAdd')?.addEventListener('click',()=>{closeCompSheet();if(_compSheetKind==='est')$('btnAddMainComp')?.click();else promptBillNewComponent();});
$('compSheetModal')?.addEventListener('click',e=>{if(e.target===$('compSheetModal'))closeCompSheet();});
$('btnBillTabMenu')?.addEventListener('click',e=>{
 e.stopPropagation();
 const p=curProj(), drop=$('billTabMenuDrop'); if(!p||!drop) return;
 $('billActionsDrop')&&($('billActionsDrop').style.display='none');
 if(drop.style.display==='flex'){drop.style.display='none';return;}
 const tab=p.activeBillTab, isDnit=(tab==='dnit'), isVar=(tab==='variation');
 const d=p.dnit, vi=p.activeVarIdx||0, vr=p.variations?.[vi], bi=p.activeBillIdx||0, bl=p.bills?.[bi];
 let html='';
 if(isDnit){
  html=`<button type="button" class="bill-dd-item is-del" id="btmClearDnit" ${d?.items?.length?'':'disabled style="opacity:0.45;"'}><span class="material-icons">delete_sweep</span> Clear DNIT Abstract (${d?.items?.length||0})</button>`;
 } else if(isVar&&vr){
  html=`<button type="button" class="bill-dd-item is-del" id="btmDelVar"><span class="material-icons">delete_outline</span> Delete ${esc(vr.title||`Variation ${vi+1}`)}</button>`;
 } else if(bl){
  const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
  html=p.bills.length>1
   ?`<button type="button" class="bill-dd-item is-del" id="btmDelBill"><span class="material-icons">delete_outline</span> Delete ${esc(lbl)}</button>`
   :`<button type="button" class="bill-dd-item is-del" id="btmClearBill" ${bl.items?.length?'':'disabled style="opacity:0.45;"'}><span class="material-icons">delete_sweep</span> Clear items in ${esc(lbl)}</button>`;
 }
 html+=`<div class="bill-dd-sep"></div><button type="button" class="bill-dd-item" id="btmToggleMeta"><span class="material-icons">tune</span> Edit Tab Details / Tender %</button>`;
 drop.innerHTML=html;
 positionDropInViewport(drop,$('btnBillTabMenu'));
 $('btmClearDnit')?.addEventListener('click',()=>{
  drop.style.display='none';
  if(!confirm(`Clear all ${p.dnit?.items?.length||0} item(s) from DNIT Abstract?`)) return;
  p.dnit.items=[]; saveProjectsLocal(); renderAll(); toast('Cleared DNIT Abstract');
 });
 $('btmDelVar')?.addEventListener('click',()=>{
  drop.style.display='none';
  if(!vr||!confirm(`Delete "${vr.title||`Variation ${vi+1}`}"?`)) return;
  p.variations.splice(vi,1);
  if(p.variations.length) p.activeVarIdx=Math.min(vi,p.variations.length-1);
  else{p.activeBillTab='dnit'; p.activeVarIdx=0;}
  saveProjectsLocal(); renderAll(); toast('Variation deleted');
 });
 $('btmDelBill')?.addEventListener('click',()=>{
  drop.style.display='none';
  const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
  if(!confirm(`Delete "${lbl}"?`)) return;
  p.bills.splice(bi,1);
  if(p.activeBillIdx>=p.bills.length) p.activeBillIdx=p.bills.length-1;
  else if(bi<p.activeBillIdx) p.activeBillIdx=Math.max(0,p.activeBillIdx-1);
  p.bill=p.bills[p.activeBillIdx];
  saveProjectsLocal(); renderAll(); toast(`Deleted ${lbl}`);
 });
 $('btmClearBill')?.addEventListener('click',()=>{
  drop.style.display='none';
  const lbl=bl.title||(bl.billType==='final'?'Final Bill':`R.A. Bill ${bi+1}`);
  if(!confirm(`Clear all ${bl.items?.length||0} item(s) from "${lbl}"?`)) return;
  bl.items=[]; saveProjectsLocal(); renderAll(); toast(`Cleared ${lbl}`);
 });
 $('btmToggleMeta')?.addEventListener('click',()=>{
  drop.style.display='none';
  billMetaOpenOverride=true; syncBillMetaSummary(p);
 });
});
document.addEventListener('click',e=>{
 if(!e.target.closest('.bill-menu-wrap')){
  if($('estActionsDrop')) $('estActionsDrop').style.display='none';
  if($('btnEstActionsMenu')) $('btnEstActionsMenu').setAttribute('aria-expanded','false');
  if($('billActionsDrop')) $('billActionsDrop').style.display='none';
  if($('btnBillActionsMenu')) $('btnBillActionsMenu').setAttribute('aria-expanded','false');
  if($('billTabMenuDrop')) $('billTabMenuDrop').style.display='none';
 }
 if(!e.target.closest('#billKpiDedCell')&&!e.target.closest('#billKpiNetCell')&&!e.target.closest('#estKpiGrandCell')&&!e.target.closest('#cmBrkBackdrop')) closeAllBrkPops();
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  if($('estActionsDrop')) $('estActionsDrop').style.display='none';
  if($('billActionsDrop')) $('billActionsDrop').style.display='none';
  if($('billTabMenuDrop')) $('billTabMenuDrop').style.display='none';
  closeAllBrkPops();
  closeCompSheet();
 }
});
$('billTabsBar').onclick=e=>{
 const p=curProj(); if(!p)return;
 const dbtn=e.target.closest('[data-btab="dnit"]');
 if(dbtn){p.activeBillTab='dnit';billFilter='all';billNavSel={mode:'all',mc:'',sc:''};billMetaOpenOverride=null;closeAllBrkPops();renderBill();replaceNavHistory();return;}
 const vbtn=e.target.closest('[data-vidx]');
 if(vbtn){p.activeBillTab='variation';p.activeVarIdx=+vbtn.dataset.vidx;billFilter='all';billNavSel={mode:'all',mc:'',sc:''};billMetaOpenOverride=null;closeAllBrkPops();renderBill();replaceNavHistory();return;}
 const btn=e.target.closest('[data-bidx]');
 if(!btn)return;
 p.activeBillTab='bill'; p.activeBillIdx=+btn.dataset.bidx; p.bill=p.bills[p.activeBillIdx]; billFilter='all';billNavSel={mode:'all',mc:'',sc:''};billMetaOpenOverride=null;closeAllBrkPops();
 renderBill();
 replaceNavHistory();
};
$('btnDnitSyncToBill')?.addEventListener('click',()=>syncDnitToActiveBill(false));
$('btnVarApplyDnit')?.addEventListener('click',()=>applyVariationToDnit());
function addProjectVariation(){
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const nextNo=p.variations.length+1;
 const nv=defVariationState(nextNo);
 const qMap=calcEst(p).qMap;
 // Prefer authoritative DNIT Abstract first so post-Variation-1 DNIT edits are never lost
 if((p.dnit?.items||[]).length){
  nv.tenderPct=+p.dnit.tenderPct||0;
  nv.items=p.dnit.items.map(dIt=>{
   const q=dnitRowQty(dIt,qMap);
   return {id:makeBillItemId('vi_'),dnitId:dIt.id,code:dIt.code||'NS',isNs:!!dIt.isNs,desc:dIt.desc||'',unit:dIt.unit||'Unit',unitSys:dIt.unitSys||'metric',rates:dIt.rates?JSON.parse(JSON.stringify(dIt.rates)):undefined,rate:+dIt.rate||0,rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),rateLocked:!!dIt.rateLocked,rateSource:dIt.rateSource||'DNIT Abstract',prevQty:q,propQty:q,component:dIt.component||'',subWork:dIt.subWork||'',remarks:'',meas:[]};
  });
 } else {
  const prevVar=p.variations.length?p.variations[p.variations.length-1]:null;
  if(prevVar&&(prevVar.items||[]).length){
   nv.tenderPct=+prevVar.tenderPct||0;
   nv.items=prevVar.items.map(it=>{
    const q=varRowPropQty(it,qMap);
    return {id:makeBillItemId('vi_'),dnitId:it.dnitId||null,code:it.code||'NS',isNs:!!it.isNs,desc:it.desc||'',unit:it.unit||'Unit',unitSys:it.unitSys||'metric',rates:it.rates?JSON.parse(JSON.stringify(it.rates)):undefined,rate:+it.rate||0,rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),rateLocked:!!it.rateLocked,rateSource:it.rateSource||prevVar.title,prevQty:q,propQty:q,component:it.component||'',subWork:it.subWork||'',remarks:'',meas:[]};
   });
  } else {
   const fromEst=[];
   p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>{
    const q=itemQty(it,qMap);
    fromEst.push({id:makeBillItemId('vi_'),dnitId:null,code:it.code||'NS',isNs:!!it.isNs,desc:it.desc||'',unit:it.unit||'Unit',unitSys:it.unitSys||'metric',rates:it.rates?JSON.parse(JSON.stringify(it.rates)):undefined,rate:calcFinalRate(it),rateType:getItemRateType(it),rateLocked:!!it.rateLocked,rateSource:it.source||it.importedFrom||'Detailed Estimate',prevQty:q,propQty:q,component:mc.name||'',subWork:sc.name||'',remarks:'',meas:[]});
   })));
   nv.items=fromEst;
  }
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
 const estQMap=calcEst(p).qMap;
 const {mc,sc}=getBillDefaultTarget(p,p.activeBillTab==='variation'?p.variations?.[p.activeVarIdx||0]?.items:(p.activeBillTab==='dnit'?p.dnit?.items:p.bill?.items));
 if(p.activeBillTab==='variation'){
  const v=p.variations[p.activeVarIdx||0]; if(!v)return;
  const impItems=[]; let metricCount=0;
  v.items.forEach(it=>{
   if((it.meas||[]).length&&(it.unitSys||'metric')==='imperial'&&parseHsrUnit(it.unit).dims>0) impItems.push({it,qMap:estQMap,cmQty:varRowPropQty(it,estQMap)});
   else if((it.meas||[]).length) metricCount++;
  });
  const runVar=async(imperialMode='dims')=>{
   const grpMap=new Map(); let itemCount=0;
   v.items.forEach(it=>{
    const itMc=it.component||mc, itSc=it.subWork||itMc;
    const gk=itMc+'||'+itSc;
    if(!grpMap.has(gk)) grpMap.set(gk,{main_comp:itMc,sub_comp:itSc,variation_no:v.varNo,variation_title:v.title,tender_pct:+v.tenderPct||0,items:[]});
    const pv=+it.prevQty||0, pr=varRowPropQty(it,estQMap), rt=+it.rate||0, dq=r3(pr-pv), pa=r2(pv*rt), ra=r2(pr*rt), da=r2(ra-pa);
    const action=(pv<=1e-9&&pr>1e-9)?'NEW':((pv>1e-9&&pr<=1e-9)?'OMIT':(dq>1e-6?'INCREASE':(dq<-1e-6?'DECREASE':'UNCHANGED')));
    const uDiv=Math.max(1,parseHsrUnit(it.unit).div||1);
    const hasMeas=(it.meas||[]).length>0;
    const child_rows=hasMeas
     ? buildHewpChildRows(it.meas,it.unitSys||'metric',estQMap,it.unit,{imperialMode})
     : (Math.abs(pr)>1e-9?[{desc:v.title||'Variation Qty',no:pr<0?-1:1,l:r3(Math.abs(pr)*uDiv),b:1,d:1,qty:r3(Math.abs(pr)*uDiv),is_negative:pr<0}]:[]);
    grpMap.get(gk).items.push({type:it.isNs?'NS':'HSR',hsr_no:it.isNs?'NS':(it.code||'NS'),desc:it.desc||'',rate_type:it.isNs?'NS Rate':(it.rateType||'Through Rate'),unit:it.unit||'Unit',rate:rt,prev_qty:r3(pv),proposed_qty:r3(pr),diff_qty:dq,prev_amount:pa,proposed_amount:ra,diff_amount:da,action,remarks:it.remarks||'',child_rows});
    itemCount++;
   });
   const payload=Array.from(grpMap.values());
   await stageHewpExportPackage({docType:'Variation',workName:`${p.meta?.work||'Untitled Work'} — ${v.title||'Variation'}`,payload,itemCount,btn:$('btnBillExportHewp'),emptyMsg:'Add items to this Variation before exporting for HEWP'});
  };
  if(impItems.length) openHewpUnitGuard(impItems,metricCount,runVar);
  else await runVar('dims');
  return;
 }
 const b=p.bill;
 const impItems=[]; let metricCount=0;
 b.items.forEach(it=>{
  if((it.meas||[]).length&&(it.unitSys||'metric')==='imperial'&&parseHsrUnit(it.unit).dims>0) impItems.push({it,qMap:estQMap,cmQty:itemQty(it,estQMap)});
  else if((it.meas||[]).length) metricCount++;
 });
 const runBill=async(imperialMode='dims')=>{
  const grpMap=new Map(); let itemCount=0;
  b.items.forEach(it=>{
   const pq=itemQty(it,estQMap), hasMeas=(it.meas||[]).length>0;
   if(!hasMeas && Math.abs(pq)<1e-9) return;
   const mc2=it.component||'', sc2=it.subWork||'';
   const gk=mc2+'||'+sc2;
   if(!grpMap.has(gk)) grpMap.set(gk,{main_comp:mc2,sub_comp:sc2,items:[]});
   const uDiv=Math.max(1,parseHsrUnit(it.unit).div||1);
   const child_rows=hasMeas
    ? buildHewpChildRows(it.meas,it.unitSys||'metric',estQMap,it.unit,{imperialMode})
    : [{desc:b.title||'Bill Qty',no:pq<0?-1:1,l:r3(Math.abs(pq)*uDiv),b:1,d:1,qty:r3(Math.abs(pq)*uDiv),is_negative:pq<0}];
   grpMap.get(gk).items.push({type:it.isNs?'NS':'HSR',hsr_no:it.isNs?'NS':(it.code||'NS'),desc:it.desc||'',rate_type:it.isNs?'NS Rate':(it.rateType||'Through Rate'),total_qty:r3(pq),child_rows});
   itemCount++;
  });
  const payload=Array.from(grpMap.values());
  const docType=(b.billType==='final')?'Final Bill':'Running Bill';
  await stageHewpExportPackage({docType,workName:`${p.meta?.work||'Untitled Work'} — ${b.title||docType}`,payload,itemCount,btn:$('btnBillExportHewp'),emptyMsg:'Enter Present Qty or Measurements on at least one bill item before exporting for HEWP'});
 };
 if(impItems.length) openHewpUnitGuard(impItems,metricCount,runBill);
 else await runBill('dims');
});
let _bsPendingIsFinal=false;
function syncBsModeUi(){
 const mode=$('bsBillMode')?.value||'incremental';
 const p=curProj(), prev=p?getLatestBill(p):null;
 const note=$('bsModeNote');
 if(mode==='cumulative'){
  if(prev&&(prev.items||[]).length){
   const pc=calcBillObject(p,prev);
   const cumPaid=prev.billMode==='cumulative'?pc.gross:Math.round((+prev.alreadyPaid||0)+pc.gross);
   if($('bsAlreadyPaid')) $('bsAlreadyPaid').value=cumPaid;
  }
  if(note) note.innerHTML='In <b>Cumulative</b> mode, Present Qty is total up-to-date work executed. Previous Gross &amp; taxes are carried forward automatically.';
 } else {
  if($('bsAlreadyPaid')) $('bsAlreadyPaid').value=0;
  if(note) note.innerHTML='In <b>Incremental</b> mode, Present Qty is only work done since the previous bill. Leave <b>Already Paid</b> at <b>0</b> so Net Payable is not double-deducted.';
 }
}
$('bsBillMode')?.addEventListener('change',syncBsModeUi);
function openNewBillSetupModal(isFinal){
 const p=curProj(); if(!p) return;
 // Always carry forward from the LATEST chronological bill, never whichever tab was last viewed
 const prev=getLatestBill(p), raCount=p.bills.filter(x=>x.billType!=='final').length;
 const ord=n=>n===1?'1st':(n===2?'2nd':(n===3?'3rd':n+'th'));
 _bsPendingIsFinal=!!isFinal;
 if($('bsModalTitle')) $('bsModalTitle').textContent=isFinal?'Confirm Final Bill Setup':'Confirm New R.A. Bill Setup';
 if($('bsTitle')) $('bsTitle').value=isFinal?'Final Bill':`${ord(raCount+1)} R.A. Bill`;
 if($('bsDate')) $('bsDate').value=new Date().toISOString().slice(0,10);
 if($('bsBillMode')) $('bsBillMode').value='incremental';
 const tend=(prev?.items?.length?prev.tenderPct:p.dnit?.tenderPct)??PREFS.billTend??0;
 if($('bsTenderPct')) $('bsTenderPct').value=tend;
 if($('bsSdPct')) $('bsSdPct').value=prev?.sdPct??PREFS.billSd??5;
 if($('bsItPct')) $('bsItPct').value=prev?.itPct??PREFS.billIt??2;
 if($('bsLcPct')) $('bsLcPct').value=prev?.lcPct??PREFS.billLc??1;
 if($('bsTdsPct')) $('bsTdsPct').value=prev?.tdsGstPct??PREFS.billTds??2;
 if($('bsCoopPct')) $('bsCoopPct').value=prev?.coopPct??PREFS.billCoop??1;
 if($('bsAlreadyPaid')) $('bsAlreadyPaid').value=0;
 if($('bsSaveDefault')) $('bsSaveDefault').checked=false;
 syncBsModeUi();
 const hint=$('bsPrevHint');
 if(hint){
  if((prev?.items||[]).length){
   const pc=calcBillObject(p,prev);
   const partCnt=prev.items.filter(x=>x.pctPayable!==undefined&&x.pctPayable!==''&&+x.pctPayable<100).length;
   const unrecSec=Math.max(0,Math.round((+prev.prevSecAdv||0)+(+prev.newSecAdv||0)-(+prev.secAdvRec||0)));
   const extras=[];
   if(unrecSec>0) extras.push(`Unrecovered Sec. Adv.: <b>₹${f2(unrecSec)}</b>`);
   if(isFinal&&partCnt>0) extras.push(`${partCnt} part-rate item(s) reset to 100% payable`);
   hint.style.display='block';
   hint.innerHTML=`Items &amp; previous quantities will carry forward from <b>${esc(prev.title||'latest bill')}</b> (Prev Gross: <span class="mono">₹${f2(pc.gross)}</span>, Net: <span class="mono">₹${f2(pc.net)}</span>).${extras.length?`<div style="margin-top:4px;">${extras.join(' • ')}</div>`:''}`;
  } else if((p.dnit?.items||[]).length){
   hint.style.display='block';
   hint.innerHTML=`<b>${p.dnit.items.length}</b> item(s) &amp; agreement tender % will carry forward from <b>DNIT Abstract</b>.`;
  } else {
   hint.style.display='none';
  }
 }
 $('billSetupModal')?.classList.add('open');
}
function addProjectBill(isFinal, opts=null){
 const p=curProj(); if(!p)return;
 // Always carry forward from the LATEST chronological bill
 const prev=getLatestBill(p), raCount=p.bills.filter(x=>x.billType!=='final').length;
 const ord=n=>n===1?'1st':(n===2?'2nd':(n===3?'3rd':n+'th'));
 const estQMap=calcEst(p).qMap;
 const nb=defBillState(false);
 nb.id=makeBillItemId('bill_');
 nb.billType=isFinal?'final':'running';
 nb.billMode=(opts?.billMode==='cumulative')?'cumulative':'incremental';
 nb.title=(opts?.title||'').trim()||(isFinal?'Final Bill':`${ord(raCount+1)} R.A. Bill`);
 if(opts?.date) nb.date=opts.date;
 const isCumPrev=(prev.billMode==='cumulative');
 const dItems=p.dnit?.items||[];
 const dCounts=buildCodeCountMap(dItems);
 const prevCalc=(prev.items||[]).length?calcBillObject(p,prev):null;
 if((prev.items||[]).length){
  nb.tenderPct=prev.tenderPct||0;
  nb.sdPct=prev.sdPct??PREFS.billSd??5; nb.itPct=prev.itPct??PREFS.billIt??2; nb.lcPct=prev.lcPct??PREFS.billLc??1; nb.tdsGstPct=prev.tdsGstPct??PREFS.billTds??2; nb.coopPct=prev.coopPct??PREFS.billCoop??1;
  const unrecSec=Math.max(0,Math.round((+prev.prevSecAdv||0)+(+prev.newSecAdv||0)-(+prev.secAdvRec||0)));
  nb.prevSecAdv=unrecSec;
  if(isFinal) nb.secAdvRec=unrecSec;
  if(nb.billMode==='cumulative'&&prevCalc){
   nb.prevSd=Math.round((+prev.prevSd||0)+prevCalc.sd);
   nb.prevIt=Math.round((+prev.prevIt||0)+prevCalc.it);
   nb.prevLc=Math.round((+prev.prevLc||0)+prevCalc.lc);
   nb.prevTds=Math.round((+prev.prevTds||0)+prevCalc.tds);
   nb.prevCoop=Math.round((+prev.prevCoop||0)+prevCalc.coop);
  }
  const seenDnitIds=new Set();
  const prevCounts=buildCodeCountMap(prev.items);
  nb.items=prev.items.map(it=>{
   const prevExec=isCumPrev?itemQty(it,estQMap):r3((+it.prevQty||0)+itemQty(it,estQMap));
   const dMatch=findMatchingItem(dItems,it,{srcCodeCounts:prevCounts});
   const dnitId=dMatch?dMatch.id:(it.dnitId??null);
   const dnitQty=dMatch?dnitRowQty(dMatch,estQMap):(+it.dnitQty||0);
   if(dMatch) seenDnitIds.add(dMatch.id);
   return {
    id:makeBillItemId('bi_'),dnitId,code:it.code,isNs:!!it.isNs,desc:it.desc,unit:it.unit,
    unitSys:it.unitSys||'metric',rates:it.rates?JSON.parse(JSON.stringify(it.rates)):undefined,
    dnitQty,prevQty:prevExec,rate:+it.rate||0,rateType:it.isNs?'NS Rate':(it.rateType||'Through Rate'),
    rateLocked:!!it.rateLocked,rateSource:it.rateSource||'',pctPayable:isFinal?100:(it.pctPayable??100),
    component:it.component||'',subWork:it.subWork||'',meas:[]
   };
  });
  // Append any newly sanctioned DNIT items added after the previous bill
  dItems.forEach(dIt=>{
   if(seenDnitIds.has(dIt.id)) return;
   if(findMatchingItem(nb.items,dIt,{srcIsDnit:true,srcCodeCounts:dCounts})) return;
   nb.items.push({
    id:makeBillItemId('bi_'),dnitId:dIt.id,code:dIt.code,isNs:!!dIt.isNs,desc:dIt.desc,unit:dIt.unit,
    unitSys:dIt.unitSys||'metric',rates:dIt.rates?JSON.parse(JSON.stringify(dIt.rates)):undefined,
    dnitQty:dnitRowQty(dIt,estQMap),prevQty:0,rate:+dIt.rate||0,rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),
    rateLocked:!!dIt.rateLocked,rateSource:dIt.rateSource||'DNIT Abstract',pctPayable:100,
    component:dIt.component||'',subWork:dIt.subWork||'',meas:[]
   });
  });
 } else if(dItems.length){
  nb.tenderPct=+p.dnit.tenderPct||0;
  nb.items=dItems.map(dIt=>({
   id:makeBillItemId('bi_'),dnitId:dIt.id,code:dIt.code,isNs:!!dIt.isNs,desc:dIt.desc,unit:dIt.unit,
   unitSys:dIt.unitSys||'metric',rates:dIt.rates?JSON.parse(JSON.stringify(dIt.rates)):undefined,
   dnitQty:dnitRowQty(dIt,estQMap),prevQty:0,rate:+dIt.rate||0,rateType:dIt.isNs?'NS Rate':(dIt.rateType||'Through Rate'),
   rateLocked:!!dIt.rateLocked,rateSource:dIt.rateSource||'DNIT Abstract',pctPayable:100,
   component:dIt.component||'',subWork:dIt.subWork||'',meas:[]
  }));
 }
 if(opts){
  if(Number.isFinite(opts.tenderPct)) nb.tenderPct=opts.tenderPct;
  if(Number.isFinite(opts.sdPct)) nb.sdPct=opts.sdPct;
  if(Number.isFinite(opts.itPct)) nb.itPct=opts.itPct;
  if(Number.isFinite(opts.lcPct)) nb.lcPct=opts.lcPct;
  if(Number.isFinite(opts.tdsGstPct)) nb.tdsGstPct=opts.tdsGstPct;
  if(Number.isFinite(opts.coopPct)) nb.coopPct=opts.coopPct;
  if(Number.isFinite(opts.alreadyPaid)) nb.alreadyPaid=opts.alreadyPaid;
  nb._setupConfirmed=true;
 } else {
  nb.alreadyPaid=(nb.billMode==='cumulative'&&prevCalc)?(prev.billMode==='cumulative'?prevCalc.gross:Math.round((+prev.alreadyPaid||0)+prevCalc.gross)):0;
 }
 p.bills.push(nb); p.activeBillIdx=p.bills.length-1; p.bill=nb; p.activeBillTab='bill';
 billNavSel={mode:'all',mc:'',sc:''};
 saveProjectsLocal(); renderAll(); toast(`Created ${nb.title} (${nb.billMode})!`);
}
$('btnBsDatePick')?.addEventListener('click',()=>{
 const inp=$('bsDate'); if(!inp) return;
 if(typeof inp.showPicker==='function'){try{inp.showPicker();return;}catch(_){}}
 inp.focus();
});
$('btnBsConfirm')?.addEventListener('click',()=>{
 const opts={
  title:$('bsTitle')?.value||'',
  date:$('bsDate')?.value||'',
  billMode:$('bsBillMode')?.value||'incremental',
  tenderPct:parseFloat($('bsTenderPct')?.value),
  sdPct:parseFloat($('bsSdPct')?.value),
  itPct:parseFloat($('bsItPct')?.value),
  lcPct:parseFloat($('bsLcPct')?.value),
  tdsGstPct:parseFloat($('bsTdsPct')?.value),
  coopPct:parseFloat($('bsCoopPct')?.value),
  alreadyPaid:parseFloat($('bsAlreadyPaid')?.value)
 };
 if($('bsSaveDefault')?.checked){
  saveBillDefaultsToPrefs({
   tenderPct:Number.isFinite(opts.tenderPct)?opts.tenderPct:0,
   sdPct:Number.isFinite(opts.sdPct)?opts.sdPct:5,
   itPct:Number.isFinite(opts.itPct)?opts.itPct:2,
   lcPct:Number.isFinite(opts.lcPct)?opts.lcPct:1,
   tdsGstPct:Number.isFinite(opts.tdsGstPct)?opts.tdsGstPct:2,
   coopPct:Number.isFinite(opts.coopPct)?opts.coopPct:1
  });
 }
 $('billSetupModal')?.classList.remove('open');
 addProjectBill(_bsPendingIsFinal,opts);
});
$('btnAddRaBill').onclick=()=>openNewBillSetupModal(false);
$('btnAddFinalBill').onclick=()=>openNewBillSetupModal(true);
$('billTypeToggle').onclick=e=>{const btn=e.target.closest('[data-btype]');if(!btn)return;const b=curProj().bill;b.billType=btn.dataset.btype;if(b.billType==='final'&&/r\.a\./i.test(b.title))b.title='Final Bill';renderBill();};
let _pendingPullEst=null;
function executePullFromEstimate(mode){
 const p=curProj(); if(!p||!_pendingPullEst) return;
 const {fromEst,tab}=_pendingPullEst;
 _pendingPullEst=null;
 $('pullEstConfirmModal')?.classList.remove('open');
 const srcCounts=buildCodeCountMap(fromEst);
 if(tab==='dnit'){
  if(mode==='merge'&&(p.dnit.items||[]).length){
   let upd=0, add=0;
   fromEst.forEach(x=>{
    const ex=findMatchingItem(p.dnit.items,x,{srcCodeCounts:srcCounts});
    if(ex){
     ex.dnitQty=x.dnitQty;
     if(!ex.rateLocked){ex.rate=x.rate;ex.rateType=x.rateType;ex.rateSource=x.rateSource;}
     if(x.rates&&!ex.rates) ex.rates=x.rates;
     if(x.unitSys) ex.unitSys=x.unitSys;
     if(x.component) ex.component=x.component;
     if(x.subWork) ex.subWork=x.subWork;
     upd++;
    } else {p.dnit.items.push({id:makeBillItemId('di_'),...x,meas:[]});add++;}
   });
   saveProjectsLocal(); renderBill(); toast(`Merged into DNIT Abstract (${upd} updated, ${add} added)`);
  } else {
   p.dnit.items=fromEst.map(x=>({id:makeBillItemId('di_'),...x,meas:[]}));
   saveProjectsLocal(); renderBill(); toast(`Loaded ${fromEst.length} items from Detailed Estimate into DNIT Abstract`);
  }
 } else if(tab==='variation'){
  const v=p.variations[p.activeVarIdx||0]; if(!v)return;
  if(mode==='merge'&&(v.items||[]).length){
   let upd=0, add=0;
   fromEst.forEach(x=>{
    const ex=findMatchingItem(v.items,x,{srcCodeCounts:srcCounts});
    if(ex){
     ex.prevQty=x.dnitQty;
     if(!ex.rateLocked){ex.rate=x.rate;ex.rateType=x.rateType;}
     if(x.rates&&!ex.rates) ex.rates=x.rates;
     upd++;
    } else {v.items.push({id:makeBillItemId('vi_'),dnitId:null,code:x.code,isNs:x.isNs,desc:x.desc,unit:x.unit,unitSys:x.unitSys,rates:x.rates,rate:x.rate,rateType:x.rateType,rateLocked:x.rateLocked,rateSource:x.rateSource,prevQty:x.dnitQty,propQty:x.dnitQty,component:x.component,subWork:x.subWork,remarks:'',meas:[]});add++;}
   });
   saveProjectsLocal(); renderBill(); toast(`Merged into ${v.title} (${upd} updated, ${add} added)`);
  } else {
   v.items=fromEst.map(x=>({id:makeBillItemId('vi_'),dnitId:null,code:x.code,isNs:x.isNs,desc:x.desc,unit:x.unit,unitSys:x.unitSys,rates:x.rates,rate:x.rate,rateType:x.rateType,rateLocked:x.rateLocked,rateSource:x.rateSource,prevQty:x.dnitQty,propQty:x.dnitQty,component:x.component,subWork:x.subWork,remarks:'',meas:[]}));
   saveProjectsLocal(); renderBill(); toast(`Loaded ${fromEst.length} items from Detailed Estimate into ${v.title}`);
  }
 } else {
  if(mode==='merge'&&(p.bill.items||[]).length){
   let upd=0, add=0;
   fromEst.forEach(x=>{
    const ex=findMatchingItem(p.bill.items,x,{srcCodeCounts:srcCounts});
    if(ex){
     ex.dnitQty=x.dnitQty;
     if(!ex.rateLocked){ex.rate=x.rate;ex.rateType=x.rateType;ex.rateSource=x.rateSource;}
     if(x.rates&&!ex.rates) ex.rates=x.rates;
     upd++;
    } else {p.bill.items.push({id:makeBillItemId('bi_'),dnitId:null,...x,prevQty:0,pctPayable:100,meas:[]});add++;}
   });
   saveProjectsLocal(); renderBill(); toast(`Merged into ${p.bill.title||'Bill'} (${upd} updated, ${add} added)`);
  } else {
   p.bill.items=fromEst.map(x=>({id:makeBillItemId('bi_'),dnitId:null,...x,prevQty:0,pctPayable:100,meas:[]}));
   if(!p.dnit.items.length) p.dnit.items=fromEst.map(x=>({id:makeBillItemId('di_'),...x,meas:[]}));
   saveProjectsLocal(); renderBill(); toast(`Pulled ${fromEst.length} items from Detailed Estimate`);
  }
 }
}
$('btnPullEstMerge')?.addEventListener('click',()=>executePullFromEstimate('merge'));
$('btnPullEstReplace')?.addEventListener('click',()=>executePullFromEstimate('replace'));
$('btnBillImportEst').onclick=()=>{
 const p=curProj(); if(!p)return;
 ensureBills(p);
 const qMap=calcEst(p).qMap;
 const fromEst=[];
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>fromEst.push({
  code:it.code,isNs:!!it.isNs,desc:it.desc,unit:it.unit,unitSys:it.unitSys||'metric',
  rates:it.rates?JSON.parse(JSON.stringify(it.rates)):undefined,
  dnitQty:itemQty(it,qMap),rate:calcFinalRate(it),rateType:getItemRateType(it),
  rateLocked:!!it.rateLocked,rateSource:it.source||it.importedFrom||'Detailed Estimate',
  component:mc.name||'',subWork:sc.name||''
 }))));
 if(!fromEst.length){toast('No items in Detailed Estimate yet');return;}
 const tab=p.activeBillTab;
 const targetArr=tab==='dnit'?p.dnit.items:(tab==='variation'?(p.variations[p.activeVarIdx||0]?.items||[]):p.bill.items);
 _pendingPullEst={fromEst,tab};
 if((targetArr||[]).length>0 && $('pullEstConfirmModal')){
  const lbl=tab==='dnit'?'DNIT Abstract':(tab==='variation'?(p.variations[p.activeVarIdx||0]?.title||'Variation'):(p.bill.title||'Active Bill'));
  if($('pullEstConfirmBody')) $('pullEstConfirmBody').innerHTML=`<b>${esc(lbl)}</b> already has <b>${targetArr.length} item(s)</b>. Choose whether to safely <b>Merge</b> (${fromEst.length} estimate item(s), preserving existing MB measurements &amp; locked rates) or <b>Replace All</b>.`;
  $('pullEstConfirmModal').classList.add('open');
 } else {
  executePullFromEstimate('replace');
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
// Live in-place Bill / DNIT / Variation inline qty & formula editing (zero focus loss)
$('billListWrap').addEventListener('input',e=>{
 const t=e.target, p=curProj(); if(!p)return;
 if(t.dataset.bdirect!==undefined){
  const it=p.bill.items[+t.dataset.bdirect]; if(!it)return;
  const raw=t.value.trim();
  if(raw===''){ it.meas=[]; }
  else {
   const ev=evalMeasNum(raw);
   if(ev==='') return;
   const prev0=(it.meas&&it.meas.length===1&&!it.meas[0].linkId)?it.meas[0]:{};
   it.meas=[{desc:prev0.desc||'',no:1,l:'',b:'',h:'',direct:+ev,deduct:!!prev0.deduct}];
  }
  maybeAutoSyncDraftVariation(p,p.bill);
  updateBillComputedOnly();
 } else if(t.dataset.di!==undefined){
  const it=p.dnit.items[+t.dataset.di]; if(!it)return;
  const raw=t.value.trim();
  if(raw===''){ it.dnitQty=0; it.meas=[]; updateBillComputedOnly(); return; }
  const ev=evalMeasNum(raw); if(ev==='') return;
  it.dnitQty=+ev; it.meas=[];
  updateBillComputedOnly();
 } else if(t.dataset.vari!==undefined){
  const v=p.variations?.[p.activeVarIdx||0], it=v?.items?.[+t.dataset.vari]; if(!it)return;
  const f=t.dataset.varf;
  if(f==='remarks'){ it.remarks=t.value; flashScheduleSave(); return; }
  const raw=t.value.trim();
  const ev=raw===''?0:evalMeasNum(raw); if(ev==='') return;
  if(f==='propQty'){ it.propQty=+ev; it.meas=[]; }
  else if(f==='prevQty'){ it.prevQty=+ev; }
  updateBillComputedOnly();
 }
});
$('billListWrap').addEventListener('focusout',e=>{
 const t=e.target;
 if(t.dataset.bdirect!==undefined||t.dataset.di!==undefined||t.dataset.varf==='propQty'||t.dataset.varf==='prevQty'){
  const raw=t.value.trim();
  if(raw!==''){
   const ev=evalMeasNum(raw);
   if(ev!=='') t.value=String(ev);
  }
  flashFlushSave();
 } else if(t.dataset.bf==='pctPayable'&&t.value.trim()===''){
  const p=curProj(), it=p?.bill?.items?.[+t.dataset.bi];
  if(it){ t.value=String(it.pctPayable??100); }
 }
});
$('billListWrap').addEventListener('keydown',e=>{
 if(e.key!=='Enter') return;
 const t=e.target;
 const attr=t.dataset.bdirect!==undefined?'data-bdirect':(t.dataset.di!==undefined?'data-di':(t.dataset.vari!==undefined?`data-varf="${t.dataset.varf}"`:''));
 if(!attr) return;
 e.preventDefault();
 let tr=t.closest('tr')?.nextElementSibling;
 while(tr){
  const sel=attr.includes('=')?`input[${attr}]`:`input[${attr}]`;
  const nxt=tr.querySelector(sel);
  if(nxt && !nxt.readOnly){ nxt.focus(); if(nxt.select) nxt.select(); return; }
  tr=tr.nextElementSibling;
 }
});
$('btnBillCsv').onclick=()=>{
 const p=curProj(); if(!p)return;
 const tab=p.activeBillTab;
 if(tab==='dnit'){
  const d=p.dnit, dc=calcDnit(p), fb=resolveBillFallbackComp(p);
  const lines=['"Sr.","Main Component","Sub-Component","Item No.","Rate Type","Description","Unit","DNIT Qty","Final Rate","Amount"'];
  (d.items||[]).forEach((it,i)=>{const dq=dnitRowQty(it), amt=r2(dq*(+it.rate||0));lines.push([i+1,it.component||fb,it.subWork||it.component||fb,it.isNs?(it.code||'NS'):it.code,it.isNs?'NS Rate':(it.rateType||'Through Rate'),it.desc,it.unit,f3(dq),f2(it.rate),f2(amt)].map(csvCell).join(','));});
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
   lines.push([i+1,it.isNs?(it.code||'NS'):it.code,it.isNs?'NS Rate':(it.rateType||'Through Rate'),it.component||fb,it.subWork||it.component||fb,it.desc,it.unit,f2(rt),f3(pv),f3(pa),f3(pr),f3(ra),f3(dq),f3(da),it.remarks||''].map(csvCell).join(','));
  });
  lines.push(''); lines.push(`"Previous Approval Total","${f3(vc.prevTotal)}"`); lines.push(`"Proposed Variation Total","${f3(vc.propTotal)}"`); lines.push(`"Net Difference","${f3(vc.diffAmt)}"`);
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'}));
  a.download=((v.title||'Variation')+'_'+(p.meta?.work||'Project')).replace(/[^a-z0-9]+/gi,'_')+'.csv'; a.click(); toast('Exported Variation CSV!');
  return;
 }
 const b=p.bill, c=calcBill(p), fb=resolveBillFallbackComp(p), estQMap=calcEst(p).qMap;
 const lines=['"Sr.","Main Component","Sub-Component","Item No.","Rate Type","Description","Unit","DNIT Qty","Prev Qty","Present Qty","Uptodate Qty","Rate","% Pay","Amount","Balance / Excess"'];
 b.items.forEach((it,i)=>{
  const {q:pq,pctPay,netAmt:amt}=billRowAmounts(it,estQMap), up=billRowUptodateQty(it,b,estQMap), vari=billRowBalanceQty(it,b,estQMap);
  lines.push([i+1,it.component||fb,it.subWork||it.component||fb,it.isNs?'NS':it.code,it.isNs?'NS Rate':(it.rateType||'Through Rate'),it.desc,it.unit,f3(it.dnitQty),f3(it.prevQty),f3(pq),f3(up),f2(it.rate),f2(pctPay),f2(amt),f3(vari)].map(csvCell).join(','));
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
 mmRows=JSON.parse(JSON.stringify(it.meas||[])).filter(r=>r.linkId||_isLinkedToolRow(r)||r.desc||r.l!==''||r.b!==''||r.h!==''||r.direct!=='');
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
function getMmFlatList(p, kind){
 const out=[]; if(!p) return out;
 if(kind==='est'){
  (p.estimate?.components||[]).forEach((mc,mi)=>(mc.subs||[]).forEach((sc,si)=>(sc.items||[]).forEach((_it,ii)=>out.push({kind:'est',mi,si,ii}))));
 } else if(kind==='dnit'){
  (p.dnit?.items||[]).forEach((_it,ii)=>out.push({kind:'dnit',mi:0,si:0,ii}));
 } else if(kind==='var'){
  (p.variations?.[p.activeVarIdx||0]?.items||[]).forEach((_it,ii)=>out.push({kind:'var',mi:0,si:0,ii}));
 } else if(kind==='bill'){
  (p.bill?.items||[]).forEach((_it,ii)=>out.push({kind:'bill',mi:0,si:0,ii}));
 }
 return out;
}
window.getMmFlatList=getMmFlatList;
function syncMmNavUi(){
 const wrap=$('mmNavWrap'), posEl=$('mmItemPos'), prevBtn=$('btnMmPrevItem'), nextBtn=$('btnMmNextItem');
 const p=curProj();
 if(!wrap||!p||!mmTarget) return;
 const list=getMmFlatList(p,mmTarget.kind);
 if(list.length<=1){ wrap.style.display='none'; return; }
 const idx=list.findIndex(x=>x.mi===mmTarget.mi&&x.si===mmTarget.si&&x.ii===mmTarget.ii);
 if(idx<0){ wrap.style.display='none'; return; }
 wrap.style.display='inline-flex';
 if(posEl) posEl.textContent=`${idx+1} / ${list.length}`;
 if(prevBtn) prevBtn.disabled=(idx<=0);
 if(nextBtn) nextBtn.disabled=(idx>=list.length-1);
}
function stepMeasModalItem(dir){
 const p=curProj(); if(!p||!mmTarget) return;
 const list=getMmFlatList(p,mmTarget.kind);
 const idx=list.findIndex(x=>x.mi===mmTarget.mi&&x.si===mmTarget.si&&x.ii===mmTarget.ii);
 const target=list[idx+dir]; if(!target) return;
 autoSaveMeas();
 openMeasModal(target.kind,target.mi,target.si,target.ii);
}
$('btnMmPrevItem')?.addEventListener('click',()=>stepMeasModalItem(-1));
$('btnMmNextItem')?.addEventListener('click',()=>stepMeasModalItem(1));
document.addEventListener('keydown',e=>{
 if(!e.altKey||!$('measModal')?.classList.contains('open')) return;
 if(e.key==='ArrowLeft'){ e.preventDefault(); stepMeasModalItem(-1); }
 else if(e.key==='ArrowRight'){ e.preventDefault(); stepMeasModalItem(1); }
});
 $('mmRefSelect').innerHTML=grpHtml.length?grpHtml.join(''):'<option value="">No other items</option>';
 $('mmLinkCopyBar').style.display='none';
 $('mmCopyPanel').style.display='none';
 upgradeSearchableSelect($('mmRefSelect'));
 syncMmUnitUI(); syncMmNavUi(); renderMeasRows(); $('measModal').classList.add('open');
};
window.unlinkMeasToolGroup=function(toolId){
 if(!toolId||!Array.isArray(mmRows)) return;
 const reg=(window.CM_TOOL_REGISTRY&&window.CM_TOOL_REGISTRY[toolId])||{shortLabel:'Tool'};
 const removed=[];
 mmRows.forEach((m,i)=>{
  if(_isLinkedToolRow(m)&&typeof window.mapLegacyToolId==='function'&&window.mapLegacyToolId(m)===toolId){
   removed.push({i,row:JSON.parse(JSON.stringify(m))});
  }
 });
 if(!removed.length) return;
 mmRows=mmRows.filter(m=>!(_isLinkedToolRow(m)&&typeof window.mapLegacyToolId==='function'&&window.mapLegacyToolId(m)===toolId));
 renderMeasRows(); autoSaveMeas();
 showUndoToast(`Unlinked ${removed.length} ${reg.shortLabel} row(s)`,()=>{
  removed.sort((a,b)=>a.i-b.i).forEach(x=>{
   mmRows.splice(Math.min(x.i,Math.max(0,mmRows.length-1)),0,x.row);
  });
  renderMeasRows(); autoSaveMeas();
 });
};
window.editMeasToolRow=function(rowIdx){
 if(typeof window.openToolsSuiteForRow==='function') window.openToolsSuiteForRow(rowIdx);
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
 it.meas=mmRows.filter(m=>m.linkId||_isLinkedToolRow(m)||m.desc||m.l!==''||m.b!==''||m.h!==''||m.direct!=='');
 if(mmTarget.kind==='rce'||mmTarget.kind==='rce_ei'){syncRceMeasQty(it,mmTarget.kind);renderRce();saveProjectsLocal();}
 else if(mmTarget.kind==='dnit'){if(it.meas.length)it.dnitQty=itemQty(it,mmQMap);renderBill();saveProjectsLocal();}
 else if(mmTarget.kind==='var'){if(it.meas.length)it.propQty=itemQty(it,mmQMap);renderBill();saveProjectsLocal();}
 else if(mmTarget.kind==='est'){renderEstimate();saveProjectsLocal();}
 else{maybeAutoSyncDraftVariation(curProj(),curProj()?.bill);renderBill();saveProjectsLocal();}
}
function syncMmUnitUI(){
 $('mmUnitToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.munit===mmUnitSys));
 const hint=$('mmUnitHint'), cvBtn=$('btnMmConvertMetric');
 const curIt=getMmTargetItem();
 const curUnit=getMeasItemUnit(curIt,mmTarget?.kind||'est');
 const uInfo=parseHsrUnit(curUnit);
 if(mmUnitSys==='imperial'){
  if(cvBtn) cvBtn.style.display=uInfo.dims>0?'inline-flex':'none';
  if(hint){
   hint.style.display='flex';
   if(uInfo.isAlreadyImperial){
    hint.className='mm-unit-hint';
    hint.innerHTML=`<span class="material-icons" style="font-size:15px;">info</span><span>Unit <b>${esc(curUnit)}</b> is already Imperial — no scaling applied.</span>`;
   } else if(uInfo.dims>0){
    hint.className='mm-unit-hint is-warn';
    const divTxt=uInfo.div>1?` • HEWP auto-divides by <b>${uInfo.div}</b> on L×B`:'';
    hint.innerHTML=`<span class="material-icons" style="font-size:15px;">swap_horiz</span><span><b>Imperial (ft) mode:</b> Auto-converts ft → Metric (m) &amp; appends <code>[L'×B'×H']</code> on HEWP export${divTxt}.</span>`;
   } else {
    hint.className='mm-unit-hint';
    hint.innerHTML=`<span class="material-icons" style="font-size:15px;">info</span><span>Unit <b>${esc(curUnit||'—')}</b> is non-dimensional — Direct Qty stays exact (no ft→m conversion).</span>`;
   }
  }
 } else {
  if(cvBtn) cvBtn.style.display='none';
  if(hint) hint.style.display='none';
 }
}
$('btnMmConvertMetric')?.addEventListener('click',()=>{
 if(mmUnitSys!=='imperial') return;
 const curIt=getMmTargetItem();
 const curUnit=getMeasItemUnit(curIt,mmTarget?.kind||'est');
 const uInfo=parseHsrUnit(curUnit);
 if(!(uInfo.dims>0)){ toast('This unit does not require ft → m conversion'); return; }
 mmRows.forEach(m=>{
  if(_isLinkedToolRow(m)) return;
  const lv=evalMeasNum(m.l), bv=evalMeasNum(m.b), hv=evalMeasNum(m.h), dv=evalMeasNum(m.direct);
  const hasAnyDim=(lv!=='')||(bv!=='')||(hv!=='');
  if(m.linkId){
   if(bv!=='') m.b=r3(bv*FT);
   if(hv!=='') m.h=r3(hv*FT);
  } else if(hasAnyDim){
   if(lv!=='') m.l=r3(lv*FT);
   if(bv!=='') m.b=r3(bv*FT);
   if(hv!=='') m.h=r3(hv*FT);
  } else if(dv!==''){
   m.direct=r3(dv*Math.pow(FT,uInfo.dims)/(uInfo.div>1?uInfo.div:1));
  }
 });
 mmUnitSys='metric';
 syncMmUnitUI(); renderMeasRows(); autoSaveMeas();
 toast('Converted all non-linked rows to Metric (m)!');
});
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
 const curUnit=getMeasItemUnit(curIt,mmTarget?.kind||'est');
 const uInfo=parseHsrUnit(curUnit);
 const isImp=mmUnitSys==='imperial';
 const directHdr=isImp?uInfo.impDirectLabel:'Direct Qty';
 if($('mmHead')){
  $('mmHead').innerHTML=`<tr><th style="width:24px;"></th><th>Description</th><th style="width:58px;">No.</th><th style="width:68px;">${isImp?'L (ft)':'L'}</th><th style="width:68px;">${isImp?'B (ft)':'B'}</th><th style="width:68px;">${isImp?'H (ft)':'H'}</th><th style="width:88px;">${directHdr}</th>${isImp?'<th style="width:96px;" class="r" title="Imperial quantity before metric conversion">Qty (Imperial)</th>':''}<th style="width:86px;" class="r">${isImp?'Qty (Metric)':'Qty'}</th><th style="width:56px;"></th></tr>`;
 }
 const linkedRows=[]; const manualRows=[];
 mmRows.forEach((m,i)=>{if(_isLinkedToolRow(m))linkedRows.push({m,i});else manualRows.push({m,i});});
 if($('mmLinkedBox')){
  if(linkedRows.length){
   const k=mmTarget?.kind||'est';
   const activeSk=k==='dnit'?'dnit':(k==='var'?('var_'+(p?.variations?.[p?.activeVarIdx||0]?.id||((p?.activeVarIdx||0)+1))):(k==='bill'?('bill_'+(p?.bill?.id||((p?.activeBillIdx||0)+1))):'estimate'));
   const sumList=typeof window.getItemToolSummary==='function'?window.getItemToolSummary({...(curIt||{}),meas:mmRows},p,activeSk):[];
   const sumByTool=new Map(sumList.map(s=>[s.tool,s]));
   const groups=new Map();
   linkedRows.forEach(entry=>{
    const tId=typeof window.mapLegacyToolId==='function'?window.mapLegacyToolId(entry.m):'';
    const key=tId||(entry.m.tsMeta?.tool||'earth');
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(entry);
   });
   const INLINE_CALC=new Set(['earth','footing','pipe','struct','road']);
   $('mmLinkedBox').style.display='flex';
   $('mmLinkedBox').className='mm-tool-cards-wrap';
   $('mmLinkedBox').innerHTML=[...groups.entries()].map(([tool,rows])=>{
    const reg=(window.CM_TOOL_REGISTRY&&window.CM_TOOL_REGISTRY[tool])||{id:tool,label:'Engineering Tool',shortLabel:'Tool',icon:'construction'};
    const sum=sumByTool.get(tool);
    const oos=!!(sum&&sum.outOfSync);
    const statusTxt=oos?(sum.syncReason||'Out of sync'):(INLINE_CALC.has(tool)?'Calculated':'Synced');
    const grpQty=rows.reduce((s,{m})=>s+rowMeasQty(m,mmUnitSys,mmQMap,curUnit),0);
    const isCalc=INLINE_CALC.has(tool);
    const openBtn=isCalc
     ?`<button type="button" class="btn btn-soft btn-sm mm-tc-btn" onclick="openToolsSuite(true,null,'${escJsAttr(tool)}')"><span class="material-icons" style="font-size:13px;">add_circle_outline</span> Add / Edit in ${esc(reg.shortLabel)}</button>`
     :`<button type="button" class="btn btn-soft btn-sm mm-tc-btn" onclick="window.jumpToToolLink({tool:'${escJsAttr(tool)}',scopeKey:'${escJsAttr(activeSk)}'})"><span class="material-icons" style="font-size:13px;">open_in_new</span> Open ${esc(reg.shortLabel)}</button>`;
    return `<div class="mm-tool-card" data-tool="${esc(tool)}">
     <div class="mm-tc-hdr">
      <div class="mm-tc-title">
       <span class="mm-tc-ic"><span class="material-icons" style="font-size:15px;">${esc(reg.icon)}</span></span>
       <strong>${esc(reg.label)}</strong>
       <span class="pill pill-gray" style="font-size:10px;padding:1px 6px;">${rows.length} row${rows.length===1?'':'s'}</span>
       <span class="mm-tc-status${oos?' is-oos':''}" title="${esc(statusTxt)}">${oos?'↻ Out of sync':('✓ '+statusTxt)}</span>
       <span class="mm-tc-sub mono">${f3(grpQty)} ${esc(curUnit||'')}</span>
      </div>
      <div class="mm-tc-actions">
       ${openBtn}
       <button type="button" class="btn btn-ghost btn-sm mm-tc-btn mm-tc-unlink" onclick="unlinkMeasToolGroup('${escJsAttr(tool)}')" title="Unlink all ${esc(reg.shortLabel)} rows from this item"><span class="material-icons" style="font-size:13px;">link_off</span> Unlink</button>
      </div>
     </div>
     <div class="mm-tc-scroll">
      <table class="meas-table mm-tc-tbl">
       <thead><tr><th>Description</th><th class="r" style="width:54px;">No.</th><th class="r" style="width:54px;">L</th><th class="r" style="width:54px;">B</th><th class="r" style="width:54px;">H</th><th class="r" style="width:72px;">Direct Qty</th><th class="r" style="width:78px;">Qty</th><th style="width:${isCalc?'58px':'34px'};"></th></tr></thead>
       <tbody>${rows.map(({m,i})=>{
        const q=rowMeasQty(m,mmUnitSys,mmQMap,curUnit);
        const canEditRow=!!(m.tsMeta||(m.toolLink&&m.toolLink.params));
        return `<tr>
         <td style="padding:4px 7px;">${esc(m.desc)}</td>
         <td class="r mono" style="padding:4px 6px;">${fmtM3(m.no)}</td>
         <td class="r mono" style="padding:4px 6px;">${fmtM3(m.l)}</td>
         <td class="r mono" style="padding:4px 6px;">${fmtM3(m.b)}</td>
         <td class="r mono" style="padding:4px 6px;">${fmtM3(m.h)}</td>
         <td class="r mono" style="padding:4px 6px;">${fmtM3(m.direct)}</td>
         <td class="r mono" style="padding:4px 6px;"><b>${f3(q)}</b></td>
         <td class="c" style="padding:3px 4px;white-space:nowrap;">${canEditRow?`<button type="button" class="btn btn-soft btn-sm" style="padding:2px 4px;margin-right:2px;" onclick="editMeasToolRow(${i})" title="Edit this calculation in ${esc(reg.shortLabel)}"><span class="material-icons" style="font-size:13px;">edit</span></button>`:''}<button type="button" class="btn btn-danger btn-sm" style="padding:2px 5px;" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();" title="Remove linked row">×</button></td>
        </tr>`;
       }).join('')}</tbody>
      </table>
     </div>
    </div>`;
   }).join('');
  } else {
   $('mmLinkedBox').style.display='none';
   $('mmLinkedBox').innerHTML='';
  }
 }
 $('mmBody').innerHTML=manualRows.map(({m,i})=>{
  const q=rowMeasQty(m,mmUnitSys,mmQMap,curUnit), impQ=isImp?rawImpQty(m,mmQMap):0;
  const isDed=!!m.deduct||q<0||isDeductDesc(m.note||m.desc);
  const cls=isDed?'meas-deduct':'';
  const dedBtn=`<button type="button" class="btn ${m.deduct?'btn-danger':'btn-ghost'} btn-sm" style="padding:2px 6px;font-weight:700;" onclick="toggleMeasDeduct(${i})" title="Toggle Deduction (-)">−</button>`;
  if(m.linkId){
   const srcQ=mmQMap[m.linkId]!=null?mmQMap[m.linkId]:(evalMeasNum(m.l)||0);
   const pct=m.linkPct!==undefined?+m.linkPct:100;
   const prefix=formatLinkPrefix(pct, m.linkCode||'');
   m.desc=prefix;
   return `<tr class="${cls}" draggable="true" data-mmi="${i}">
    <td class="mm-td-drag mm-drag" title="Drag to reorder">⋮⋮</td>
    <td class="mm-td-desc"><div style="display:flex;align-items:center;gap:6px;padding:3px 6px;flex-wrap:wrap;">
     <div style="display:inline-flex;align-items:center;gap:3px;background:var(--primary-soft);border:1px solid var(--primary-border);border-radius:5px;padding:2px 6px;white-space:nowrap;">
      <span style="font-size:11px;font-weight:700;color:var(--primary);">Qty. @</span>
      <input type="text" data-mi="${i}" data-mf="linkPct" value="${pct}%" title="Link %" style="width:42px;text-align:right;font-weight:700;color:var(--primary);background:var(--surface);border-radius:3px;padding:1px 3px;font-size:11.5px;">
      <span style="font-size:11px;font-weight:600;color:var(--primary);">of</span>
      <select data-mi="${i}" data-mf="linkId" title="Switch linked item" style="width:auto;max-width:115px;font-size:11.5px;font-weight:700;color:var(--primary);background:transparent;padding:1px 2px;">${getMmRefOptions(curIt?.id, m.linkId)}</select>
     </div>
     <input data-mi="${i}" data-mf="note" value="${esc(m.note||'')}" placeholder="Add note..." style="flex:1;min-width:85px;padding:4px 5px;font-size:12px;">
    </div></td>
    <td class="mm-td-no" data-lbl="Factor"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="linkFactor" value="${fmtM3(pct/100)}" title="Factor (e.g. 0.600 = 60%)"></td>
    <td class="mm-td-l" data-lbl="Ref Qty"><input type="text" class="mm-num" readonly value="${f3(srcQ)}" title="Linked Qty (Frozen)" style="background:var(--surface-2);color:var(--primary);font-weight:700;"></td>
    <td class="mm-td-b" data-lbl="B"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="b" value="${fmtM3(m.b)}"></td>
    <td class="mm-td-h" data-lbl="H"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="h" value="${fmtM3(m.h)}"></td>
    <td class="mm-td-direct" data-lbl="Direct"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="direct" value="${fmtM3(m.direct)}" placeholder="Direct"></td>
    ${isImp?`<td class="mm-td-imp r mono mu mm-imp">${f2(impQ)}</td>`:''}
    <td class="mm-td-qty r mono"><b class="mm-qty">${f3(q)}</b></td>
    <td class="mm-td-act" style="white-space:nowrap;">${dedBtn} <button class="btn btn-danger btn-sm" title="Unlink row" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();">×</button></td>
   </tr>`;
  }
  return `<tr class="${cls}" ${i<mmRows.length-1?`draggable="true" data-mmi="${i}"`:''}>
   <td class="mm-td-drag ${i<mmRows.length-1?'mm-drag':''}" title="${i<mmRows.length-1?'Drag to reorder':''}">${i<mmRows.length-1?'⋮⋮':''}</td>
   <td class="mm-td-desc"><input data-mi="${i}" data-mf="desc" value="${esc(m.desc)}" placeholder="Location / Deduct..."></td>
   <td class="mm-td-no" data-lbl="No."><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="no" value="${fmtM3(m.no)}"></td>
   <td class="mm-td-l" data-lbl="L"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="l" value="${fmtM3(m.l)}"></td>
   <td class="mm-td-b" data-lbl="B"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="b" value="${fmtM3(m.b)}"></td>
   <td class="mm-td-h" data-lbl="H"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="h" value="${fmtM3(m.h)}"></td>
   <td class="mm-td-direct" data-lbl="Direct"><input type="text" inputmode="decimal" class="mm-num" data-mi="${i}" data-mf="direct" value="${fmtM3(m.direct)}" placeholder="Direct"></td>
   ${isImp?`<td class="mm-td-imp r mono mu mm-imp">${f2(impQ)}</td>`:''}
   <td class="mm-td-qty r mono"><b class="mm-qty">${f3(q)}</b></td>
   <td class="mm-td-act" style="white-space:nowrap;">${dedBtn}${i<mmRows.length-1?` <button class="btn btn-danger btn-sm" onclick="mmRows.splice(${i},1);renderMeasRows();autoSaveMeas();">×</button>`:''}</td>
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
 const curUnit=getMeasItemUnit(getMmTargetItem(),mmTarget?.kind||'est');
 const tot=r3(mmRows.reduce((s,m)=>s+r3(rowMeasQty(m,mmUnitSys,mmQMap,curUnit)),0));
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
  const curUnit=getMeasItemUnit(getMmTargetItem(),mmTarget?.kind||'est');
  if(tr){const qc=tr.querySelector('.mm-qty');if(qc)qc.textContent=f3(rowMeasQty(mmRows[i],mmUnitSys,mmQMap,curUnit));}
  updateMeasTotal(); autoSaveMeas();
 }
});
function wouldCreateMeasCycle(p, targetId, refId){
 if(!p||!targetId||!refId) return false;
 if(targetId===refId) return true;
 const adj=new Map();
 p.estimate?.components?.forEach(mc=>mc.subs?.forEach(sc=>sc.items?.forEach(x=>{
  const deps=[];
  if(x.linkId) deps.push(x.linkId);
  (x.meas||[]).forEach(m=>{if(m&&m.linkId) deps.push(m.linkId);});
  adj.set(x.id,deps);
 })));
 const seen=new Set([refId]);
 const stack=[refId];
 while(stack.length){
  const cur=stack.pop();
  const nexts=adj.get(cur)||[];
  for(const nx of nexts){
   if(nx===targetId) return true;
   if(!seen.has(nx)){seen.add(nx);stack.push(nx);}
  }
 }
 return false;
}
$('mmBody').onchange=e=>{
 const t=e.target; if(t.dataset.mi===undefined||t.dataset.mf!=='linkId')return;
 const i=+t.dataset.mi, rid=t.value, p=curProj(); let ref=null;
 p.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(x=>{if(x.id===rid)ref=x;})));
 if(!ref)return;
 const curIt=getMmTargetItem();
 if(mmTarget?.kind==='est' && curIt?.id && wouldCreateMeasCycle(p,curIt.id,rid)){
  toast('Cannot link: circular reference detected!');
  renderMeasRows(); return;
 }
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
   <td class="mm-td-drag"></td>
   <td class="mm-td-desc"><input data-mi="${ni}" data-mf="desc" value="" placeholder="Location / Deduct..."></td>
   <td class="mm-td-no" data-lbl="No."><input type="text" inputmode="decimal" class="mm-num" data-mi="${ni}" data-mf="no" value="1.000"></td>
   <td class="mm-td-l" data-lbl="L"><input type="text" inputmode="decimal" class="mm-num" data-mi="${ni}" data-mf="l" value=""></td>
   <td class="mm-td-b" data-lbl="B"><input type="text" inputmode="decimal" class="mm-num" data-mi="${ni}" data-mf="b" value=""></td>
   <td class="mm-td-h" data-lbl="H"><input type="text" inputmode="decimal" class="mm-num" data-mi="${ni}" data-mf="h" value=""></td>
   <td class="mm-td-direct" data-lbl="Direct"><input type="text" inputmode="decimal" class="mm-num" data-mi="${ni}" data-mf="direct" value="" placeholder="Direct"></td>
   ${isImp?'<td class="mm-td-imp r mono mu mm-imp">0.00</td>':''}
   <td class="mm-td-qty r mono"><b class="mm-qty">0.000</b></td>
   <td class="mm-td-act" style="white-space:nowrap;"><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;font-weight:700;" onclick="toggleMeasDeduct(${ni})" title="Toggle Deduction (-)">−</button></td>
  </tr>`);
 }
 const tr=t.closest('tr');
 if(tr){
  const curUnit=getMeasItemUnit(getMmTargetItem(),mmTarget?.kind||'est');
  const q=rowMeasQty(mmRows[i],mmUnitSys,mmQMap,curUnit);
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
 const curIt=getMmTargetItem();
 if(mmTarget?.kind==='est' && curIt?.id && wouldCreateMeasCycle(p,curIt.id,rid)){
  toast('Cannot link: circular reference detected!'); return;
 }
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
 const refQMap=calcEst(p).qMap;
 $('mmCopyRowsList').innerHTML=`<table class="std est-tbl"><thead><tr><th class="c" style="width:32px;"><input type="checkbox" id="mmCopyCheckAll" title="Select / Deselect All"></th><th>Description</th><th class="r">No.</th><th class="r">L</th><th class="r">B</th><th class="r">H</th><th class="r">Direct</th><th class="r">Qty</th></tr></thead><tbody>`+
  copyRefRows.map((m,i)=>`<tr><td class="c"><input type="checkbox" class="mm-copy-ck" data-ci="${i}"></td><td>${esc(m.desc||'—')}</td><td class="r mono">${m.no??''}</td><td class="r mono">${m.l??''}</td><td class="r mono">${m.b??''}</td><td class="r mono">${m.h??''}</td><td class="r mono">${m.direct??''}</td><td class="r mono"><b>${f3(rowMeasQty(m,copyRefUnit,refQMap,ref.unit||''))}</b></td></tr>`).join('')+'</tbody></table>';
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
 if(e.key!=='Enter' || !$('measModal').classList.contains('open')) return;
 if(e.ctrlKey||e.metaKey){ e.preventDefault(); $('mmDoneBtn').click(); return; }
 if(e.target.tagName==='SELECT'||e.target.tagName==='BUTTON') return;
 const t=e.target;
 if(t.dataset.mi!==undefined && t.closest('#mmBody')){
  e.preventDefault();
  const fields=['desc','no','l','b','h','direct'];
  const fi=fields.indexOf(t.dataset.mf), ri=+t.dataset.mi;
  const dir=e.shiftKey?-1:1;
  const focusCell=(r,f)=>{const el=$('mmBody').querySelector(`[data-mi="${r}"][data-mf="${f}"]`);if(el){el.focus();if(el.select)try{el.select();}catch(_){}return true;}return false;};
  if(fi>=0){
   for(let k=fi+dir;k>=0&&k<fields.length;k+=dir){
    if(focusCell(ri,fields[k])) return;
   }
  }
  const nr=ri+dir;
  if(dir>0){
   if(!focusCell(nr,'desc')){
    mmRows.push({desc:'',no:1,l:'',b:'',h:'',direct:''});
    renderMeasRows();
    focusCell(nr,'desc');
   }
  } else if(nr>=0){
   for(let k=fields.length-1;k>=0;k--){ if(focusCell(nr,fields[k])) return; }
  }
 }
});
$('mmDoneBtn').onclick=()=>{
 const it=getMmTargetItem(); if(!it)return;
 it.linkId=''; it.unitSys=mmUnitSys;
 it.meas=mmRows.filter(m=>m.linkId||_isLinkedToolRow(m)||m.desc||m.l!==''||m.b!==''||m.h!==''||m.direct!=='');
 if(mmTarget.kind==='rce'||mmTarget.kind==='rce_ei') syncRceMeasQty(it,mmTarget.kind);
 else if(mmTarget.kind==='dnit'&&it.meas.length) it.dnitQty=itemQty(it,mmQMap);
 else if(mmTarget.kind==='var'&&it.meas.length) it.propQty=itemQty(it,mmQMap);
 else if(mmTarget.kind==='bill') maybeAutoSyncDraftVariation(curProj(),curProj()?.bill);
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
function refreshHsrChapSelectOptions(sourceList=null, sel=$('hsrChapFilter')){
 if(!sel) return;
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
window.refreshHsrChapSelectOptions=refreshHsrChapSelectOptions;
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
   if(!hsrRawResults.length) refreshHsrChapSelectOptions(null,$('hsrChapFilter'));
   if(!window._libRawResults?.length) refreshHsrChapSelectOptions(null,$('libChapFilter'));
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
let nsIsLocked=false;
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
 ['nsCat','nsSource','nsDesc','nsUnit','nsDate','nsDept','nsDistrict','nsBlock','nsBrand'].forEach(id=>{
  if($(id)) $(id).disabled=nsIsLocked;
 });
 if($('nsShareToggle')) $('nsShareToggle').disabled=nsIsLocked;
 if($('nsRate')) $('nsRate').disabled=nsIsLocked;
 if($('btnAddNsItem')) $('btnAddNsItem').disabled=nsIsLocked;
}
$('btnNsUnlock')?.addEventListener('click',()=>{setNsModalLocked(!nsIsLocked, findProjectsUsingNsCode($('nsCode')?.value));});
function setNsScope(sc){
 const v=sc==='personal'?'personal':'shared';
 if($('nsScope')) $('nsScope').value=v;
 if($('nsShareToggle')) $('nsShareToggle').checked=(v==='shared');
 if($('nsScopeHint')) $('nsScopeHint').textContent=v==='personal'
  ?'Private to your account — not shared to Community Marketplace.'
  :'Shared to Community Marketplace (with District, Block & Brand metadata).';
 if(!window._nsEditingExisting && $('nsCode') && !$('nsCode').value.trim()) $('nsCode').value=getNextNsCode();
}
$('nsShareToggle')?.addEventListener('change',e=>{
 if(nsIsLocked){e.target.checked=($('nsScope')?.value||'shared')==='shared';return;}
 setNsScope(e.target.checked?'shared':'personal');
});
window.openNsCreateModal=(mi,si,existing=null,onSaveCb=null)=>{
 if(mi!==undefined) hsrCtx={mi,si};
 else if(!$('hsrModal')?.classList.contains('open')) hsrCtx=null;
 window._nsEditingExisting=!!existing;
 window._nsOnSaveCallback=typeof onSaveCb==='function'?onSaveCb:null;
 const initScope=existing?(existing.scope||(existing.fromCloud?'shared':'personal')):'personal';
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
 if($('nsDistrict')){
  const targetDist=String(existing?.district||(existing?'':(pm.district||PREFS.district||''))).trim();
  const sel=$('nsDistrict');
  if(sel.tagName==='SELECT' && targetDist && ![...sel.options].some(o=>o.value.toLowerCase()===targetDist.toLowerCase())){
   const opt=document.createElement('option'); opt.value=targetDist; opt.textContent=targetDist; sel.appendChild(opt);
  }
  const match=sel.tagName==='SELECT'?[...sel.options].find(o=>o.value.toLowerCase()===targetDist.toLowerCase()):null;
  sel.value=match?match.value:targetDist;
 }
 if($('nsBlock')) $('nsBlock').value=existing?.block||(existing?'':(pm.tehsil||pm.loc||''));
 if($('nsBrand')) $('nsBrand').value=existing?.brand||'';
 window._nsExistingAnalysis=existing?.analysis?JSON.parse(JSON.stringify(existing.analysis)):null;
 const usedIn=existing?.item_no?findProjectsUsingNsCode(existing.item_no):[];
 setNsModalLocked(usedIn.length>0, usedIn);
 $('nsCreateModal').classList.add('open');
 if(!usedIn.length) setTimeout(()=>$('nsDesc').focus(),60);
};
$('btnOpenNsCreate').onclick=()=>openNsCreateModal();
let hsrNsScope='all', hsrNsDept='', hsrNsDist='', hsrNsBlock='', hsrNsBrand='', _hsrNsLastFocusId='';
function buildNsFiltersBar(el, allNs, state, opts={}){
 if(!el)return;
 el.style.display='flex';
 const myEmail=(sbSession?.user?.email||'').toLowerCase();
 const cntAll=allNs.length;
 const cntMine=allNs.filter(x=>x.scope==='personal'||!x.fromCloud||(myEmail&&(x.createdBy||'').toLowerCase()===myEmail)).length;
 const uniq=arr=>[...new Set(arr.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const depts=uniq(allNs.map(x=>x.dept));
 const dists=uniq(allNs.filter(x=>!state.dept||(x.dept||'').toLowerCase()===state.dept.toLowerCase()).map(x=>x.district));
 const blocks=uniq(allNs.filter(x=>(!state.dept||(x.dept||'').toLowerCase()===state.dept.toLowerCase())&&(!state.district||(x.district||'').toLowerCase()===state.district.toLowerCase())).map(x=>x.block));
 const brands=uniq(allNs.map(x=>x.brand));
 const scopeAttr=opts.scopeAttr||'data-hnscope';
 const ids=opts.ids||{dept:'hsrNsDeptSel',dist:'hsrNsDistSel',block:'hsrNsBlockSel',brand:'hsrNsBrandSel',reset:'btnHsrNsReset'};
 const chip=(k,l,c)=>`<button type="button" class="f-chip ${state.scope===k?'on':''}" ${scopeAttr}="${k}">${l} (${c})</button>`;
 const selOpts=(arr,cur,allLbl)=>`<option value="">${allLbl}</option>`+arr.map(v=>`<option value="${esc(v)}" ${(v||'').toLowerCase()===(cur||'').toLowerCase()?'selected':''}>${esc(v)}</option>`).join('');
 const hasActive=state.scope!=='all'||state.dept||state.district||state.block||state.brand;
 el.innerHTML=`<div class="bar" style="gap:6px;flex-wrap:wrap;flex:1;">`+
  chip('all','All',cntAll)+chip('mine','My Items',cntMine)+
  `<select id="${ids.dept}">${selOpts(depts,state.dept,'All Departments')}</select>`+
  `<select id="${ids.dist}">${selOpts(dists,state.district,'All Districts')}</select>`+
  `<select id="${ids.block}">${selOpts(blocks,state.block,'All Blocks/Tehsils')}</select>`+
  `<select id="${ids.brand}">${selOpts(brands,state.brand,'All Brands')}</select>`+
  (hasActive?`<button type="button" class="btn btn-ghost btn-sm" id="${ids.reset}" style="padding:4px 9px;font-size:11px;">Reset</button>`:'')+
  `</div>`+(opts.extraHtml||'');
 upgradeAllSelects(el);
 if(opts.focusId){
  const targetSel=$(opts.focusId);
  targetSel?._ssBtn?.focus();
 }
}
window.buildNsFiltersBar=buildNsFiltersBar;
function renderHsrNsFiltersBar(allNs){
 const el=$('hsrNsFilters'); if(!el)return;
 if(hsrDbMode!=='ns'){el.style.display='none';el.innerHTML='';return;}
 const focusId=_hsrNsLastFocusId; _hsrNsLastFocusId='';
 buildNsFiltersBar(el,allNs,{scope:hsrNsScope,dept:hsrNsDept,district:hsrNsDist,block:hsrNsBlock,brand:hsrNsBrand},{focusId});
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
let _lastHsrPickerProjId='';
window.openHsrPicker=(mi,si,mode='hsr')=>{
 hsrCtx={mi,si};hsrDbMode=mode;hsrTray=[];hsrRawResults=[];hsrLastRpcKey=null;hsrNsScope='all';hsrNsDept='';hsrNsDist='';hsrNsBlock='';hsrNsBrand='';
 if(_lastHsrPickerProjId!==ACTIVE_ID){_lastHsrPickerProjId=ACTIVE_ID;if($('hsrQuery'))$('hsrQuery').value='';}
 syncHsrDbUI();
 if(mode==='hsr'){ loadHsrChapterMeta(); refreshHsrChapSelectOptions(null); }
 if(mode==='ns') $('btnHsrSearch').click(); else renderHsrResults();
 renderTray();$('hsrModal').classList.add('open');
 setTimeout(()=>{try{$('hsrQuery')?.focus();$('hsrQuery')?.select();}catch(_){}},40);
};
$('hsrQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('btnHsrSearch').click();}});
function syncHsrDbUI(){
 $('hsrDbToggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.db===hsrDbMode));
 if($('hsrChapFilter')._ssWrap)$('hsrChapFilter')._ssWrap.style.display=hsrDbMode==='hsr'?'':'none';
 else $('hsrChapFilter').style.display=hsrDbMode==='hsr'?'':'none';
 if($('hsrNsFilters')) $('hsrNsFilters').style.display=hsrDbMode==='ns'?'flex':'none';
 $('hsrQuery').placeholder=hsrDbMode==='hsr'?'Search code (e.g. 4.14.1) or specs (e.g. 12mm plaster 1:4, M25 concrete)...':'Search NS items, district, block, brand (space-separated keywords)...';
}
$('hsrDbToggle').onclick=e=>{const b=e.target.closest('[data-db]');if(!b)return;hsrDbMode=b.dataset.db;syncHsrDbUI();$('btnHsrSearch').click();};
const getHsrRate=r=>parseHsrNum(r.through_rate)||parseHsrNum(r.rate)||parseHsrNum(r.labour)||parseHsrNum(r.labour_rate)||parseHsrNum(r.material)||parseHsrNum(r.material_rate)||parseHsrNum(r.machinery)||parseHsrNum(r.machinery_rate)||parseHsrNum(r.km_1)||parseHsrNum(r.carriage_cost)||0;
function parseSearchTerms(q){
 const s=String(q||'').trim();
 if(!s) return [];
 if(window.CM_SEARCH) return window.CM_SEARCH.analyzeQuery(s).allHighlightTerms;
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
 if(window.CM_SEARCH){
  const analysis=window.CM_SEARCH.analyzeQuery(q||'');
  return [...list].sort((a,b)=>window.CM_SEARCH.compareHsrSmart(a,b,analysis));
 }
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
   out+=`<b class="hsr-diff-spec">${hlText(diffBuf,terms)}</b>`;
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
function renderHsrCodeCell(it, terms, verMap=hsrVersionsMap, mapScope='modal'){
 const vers=verMap[it.item_no]||[it];
 const verBadge=vers.length>1?` <span class="pill pill-blue" style="font-size:9.5px;padding:0 5px;">${vers.length} ver</span>`:'';
 const codeBtn=vers.length>1
  ? `<button type="button" style="background:none;border:none;padding:0;cursor:pointer;font-weight:700;color:var(--primary);text-decoration:underline;" onclick="event.stopPropagation();openHsrVersions('${escJsAttr(it.item_no)}','${escJsAttr(mapScope)}')" title="Compare HSR 2021 & Amendments">${hlText(it.item_no,terms)}</button>${verBadge}`
  : `<b>${hlText(it.item_no,terms)}</b>`;
 const srcBadge=it.isNs
  ?((it.scope==='personal'||!it.fromCloud?'<span class="pill pill-green" style="font-size:9.5px;padding:1px 6px;">Personal</span>':'')
   +(it.brand?`<span class="pill pill-amber" style="font-size:9px;padding:1px 5px;">${esc(it.brand)}</span>`:''))
  :`<span class="pill ${getSourcePriority(it.source)>20210000?'pill-green':'pill-gray'}" style="font-size:9.5px;padding:1px 6px;">${esc(it.source||'HSR 2021')}</span>`;
 return `<td><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${codeBtn}</div>${srcBadge?`<div style="margin-top:2px;display:flex;gap:3px;flex-wrap:wrap;align-items:center;">${srcBadge}</div>`:''}</td>`;
}
window.previewHsrBreakup=async(code,source)=>{
 const item=(hsrVersionsMap[code]||[]).find(x=>(x.source||'HSR 2021')===source)||(window._libVersionsMap?.[code]||[]).find(x=>(x.source||'HSR 2021')===source)||hsrList.find(x=>x.item_no===code)||(window._libList||[]).find(x=>x.item_no===code);
 if(!item)return;
 $('hvTitle').textContent=`Rate Breakup — ${code} (${source})`;
 const rates=extractHsrRates(item);
 let extra='<div class="mu" style="margin-top:8px;">Sign in to load Labour / Material / Machinery breakup &amp; resource factors.</div>';
 if(sbClient&&sbSession?.user){
  extra='<div class="mu" style="margin-top:8px;">Loading breakup &amp; resource factors...</div>';
  $('hvBody').innerHTML=`<p style="font-size:12.5px;">${esc(item.description)}</p><div class="bar">${buildModalRateChips(item)}</div>${extra}`;
  $('hsrVersionsModal').classList.add('open');
  try{
   if(typeof window.ensureResCatalogLoaded==='function') await window.ensureResCatalogLoaded().catch(()=>{});
   const aorDb=typeof window.loadAorHsrDb==='function'?await window.loadAorHsrDb():new Map();
   const codeUp=String(code||'').trim().toUpperCase();
   const [bk,mf,lf]=await Promise.all([
    sbClient.rpc('get_hsr_item_breakup',{p_item_no:code,p_source:source}),
    (!aorDb.has(codeUp)?sbClient.from('mfd').select('*').ilike('hsr_item_code',code).limit(30):Promise.resolve({data:[]})),
    (!aorDb.has(codeUp)?sbClient.from('lfd').select('*').ilike('hsr_item_code',code).limit(30):Promise.resolve({data:[]}))
   ]);
   const row=bk.data&&bk.data[0];
   const bkHtml=row?`<div class="bar" style="margin:8px 0;">${row.labour>0?`<span class="pill pill-blue">Labour: ₹${f2(+row.labour)}</span>`:''}${row.material>0?`<span class="pill pill-green">Material: ₹${f2(+row.material)}</span>`:''}${row.machinery>0?`<span class="pill pill-amber">Machinery: ₹${f2(+row.machinery)}</span>`:''}</div>`:'';
   const catMap=window.RES_CATALOG_MAP instanceof Map?window.RES_CATALOG_MAP:new Map();
   let recs=[], srcLbl='';
   if(aorDb.has(codeUp)&&typeof window.resolveAorFactorsTree==='function'){
    recs=window.resolveAorFactorsTree(codeUp,aorDb).map(r=>{const c=catMap.get(String(r.resId||'').toUpperCase());return {t:r.kind,id:r.resId,nm:c?.name||r.name||r.resId,u:c?.unit||r.unit||'—',f:r.factor};});
    srcLbl=' (Verified Official)';
   } else {
    recs=[
     ...(mf.data||[]).map(r=>{const rid=String(r.material_id||r.res_id||'').toUpperCase(),c=catMap.get(rid);return {t:'Material',id:rid,nm:c?.name||rid,u:c?.unit||'—',f:r.factor};}),
     ...(lf.data||[]).map(r=>{const rid=String(r.labour_id||r.res_id||'').toUpperCase(),c=catMap.get(rid);return {t:/^PM/i.test(rid)?'Machinery':'Labour',id:rid,nm:c?.name||rid,u:c?.unit||'—',f:r.factor};})
    ];
    if(recs.length) srcLbl=' (Standard Factor Table)';
   }
   const recHtml=recs.length?`<div class="mu" style="margin-top:8px;font-size:11px;">Resource Factors${srcLbl}</div><table class="std est-tbl" style="margin-top:4px;"><thead><tr><th>Category</th><th>Resource</th><th style="width:60px;">Unit</th><th class="r">Factor</th></tr></thead><tbody>${recs.map(r=>`<tr><td>${esc(r.t)}</td><td>${esc(r.nm)}${r.nm!==r.id?` <span class="mu mono" style="font-size:10px;">${esc(r.id)}</span>`:''}</td><td>${esc(r.u)}</td><td class="r mono">${f3(+r.f||0)}</td></tr>`).join('')}</tbody></table>`:'<div class="mu" style="margin-top:6px;">No resource breakdown stored for this item yet.</div>';
   $('hvBody').innerHTML=`<p style="font-size:12.5px;">${esc(item.description)}</p><div class="bar">${buildModalRateChips(item)}</div>${bkHtml}${recHtml}`;
  }catch(_){}
  return;
 }
 $('hvBody').innerHTML=`<p style="font-size:12.5px;">${esc(item.description)}</p><div class="bar">${buildModalRateChips(item)}</div>${extra}`;
 $('hsrVersionsModal').classList.add('open');
};
window.openHsrVersions=(code, mapScope='modal')=>{
 const map=(mapScope==='lib'?window._libVersionsMap:hsrVersionsMap)||{};
 const vers=map[code]||[]; if(!vers.length)return;
 $('hvTitle').textContent=`Item ${code} — Version History (${vers.length})`;
 $('hvBody').innerHTML=`<table class="std est-tbl"><thead><tr><th style="width:150px;">Source</th><th style="width:65px;">Unit</th><th style="width:210px;">Rates</th><th>Description</th></tr></thead><tbody>`+
  vers.map((v,vi)=>`<tr><td><span class="pill ${getSourcePriority(v.source)>20210000?'pill-green':'pill-gray'}">${esc(v.source||'HSR 2021')}</span>${vi===0?' <span class="pill pill-blue" style="font-size:9.5px;">Latest</span>':''}</td><td>${esc(v.unit)}</td><td>${buildModalRateChips(v)}</td><td style="font-size:11.5px;line-height:1.38;">${esc(v.description)}</td></tr>`).join('')+`</tbody></table>`;
 $('hsrVersionsModal').classList.add('open');
};
let _hsrViewMode=(()=>{try{return localStorage.getItem('cm_hsr_view_mode')==='full'?'full':'scan';}catch(_){return 'scan';}})();
window._hsrCollapsedGroups=new Set();
let _hsrPage=1, _hsrPageMeta=null, _hsrQueryTimer=null, _hsrInspectReqId=0, _hsrInspectItem=null, _hsrInspectScope='lib', _hsrInspectIdx=-1;
window.getHsrViewMode=()=>_hsrViewMode;
window.syncHsrDensityUI=()=>{
 document.querySelectorAll('#libDensityToggle button, #hsrDensityToggle button').forEach(b=>{
  b.classList.toggle('on',b.dataset.hvm===_hsrViewMode);
 });
};
window.setHsrViewMode=mode=>{
 _hsrViewMode=(mode==='full'?'full':'scan');
 try{localStorage.setItem('cm_hsr_view_mode',_hsrViewMode);}catch(_){}
 window.syncHsrDensityUI();
 if($('hsrModal')?.classList.contains('open')) renderHsrResults();
 if(ACTIVE_VIEW==='hsr'&&typeof window.renderLibView==='function') window.renderLibView({skipFetch:true});
};
document.addEventListener('click',e=>{
 const dv=e.target.closest('#libDensityToggle button, #hsrDensityToggle button');
 if(dv&&dv.dataset.hvm){ window.setHsrViewMode(dv.dataset.hvm); return; }
 const grp=e.target.closest('.hsr-grp-row');
 if(grp&&!e.target.closest('button')){
  const gpk=grp.dataset.gpk; if(!gpk) return;
  const host=grp.closest('tbody');
  const col=window._hsrCollapsedGroups.has(gpk);
  if(col) window._hsrCollapsedGroups.delete(gpk);
  else window._hsrCollapsedGroups.add(gpk);
  grp.classList.toggle('is-collapsed',!col);
  if(host){
   host.querySelectorAll(`tr.hsr-pick-row[data-gpk="${CSS.escape(gpk)}"]`).forEach(r=>{
    r.style.display=col?'':'none';
   });
  }
  return;
 }
 const moreBtn=e.target.closest('.hsr-more-btn');
 if(moreBtn){
  e.stopPropagation();
  const wrap=moreBtn.closest('.hsr-desc-wrap');
  if(wrap){
   const open=wrap.classList.toggle('is-row-open');
   moreBtn.textContent=open?'Less':'Show full';
  }
  return;
 }
});
window.syncHsrDensityUI();

function getHsrParentKey(itemNo){
 const segs=String(itemNo||'').trim().split('.');
 if(segs.length>=3) return segs.slice(0,-1).join('.');
 return '';
}
function buildHsrDisplayGroups(rawSorted, isHsrMode){
 const versionsMap={};
 let sorted=[];
 if(isHsrMode){
  rawSorted.forEach(r=>{
   const k=String(r.item_no||'');
   if(!versionsMap[k]){versionsMap[k]=[r]; sorted.push(r);}
   else versionsMap[k].push(r);
  });
 }else{
  sorted=[...rawSorted];
  sorted.forEach(r=>{versionsMap[r.item_no]=[r];});
 }
 // Group sibling descriptions by parent code prefix to underline inline diffs & build collapsible parent headers
 const sibMap=new Map();
 const parentPrefixes=new Map();
 if(isHsrMode){
  sorted.forEach(it=>{
   const pk=getHsrParentKey(it.item_no);
   if(pk){
    if(!sibMap.has(pk)) sibMap.set(pk,[]);
    sibMap.get(pk).push(it.description||'');
   }
  });
  if(window.CM_SEARCH?.extractCommonParentPrefix){
   sibMap.forEach((descs,pk)=>{
    if(descs.length>=2){
     const info=window.CM_SEARCH.extractCommonParentPrefix(descs);
     if(info?.commonPrefix) parentPrefixes.set(pk,info.commonPrefix);
    }
   });
  }
 }
 return {sorted,versionsMap,sibMap,parentPrefixes};
}
function buildHsrRowActionsHtml(it, idx, mapScope, extraInner=''){
 return `<div class="hsr-row-acts">
  <button type="button" class="hsr-act-ic" onclick="event.stopPropagation();openHsrInspect(${idx},'${escJsAttr(mapScope)}')" title="Quick Inspect: Full spec, rates &amp; breakup" aria-label="Quick Inspect ${esc(it.item_no||'item')}"><span class="material-icons">visibility</span><span class="hsr-act-lbl">Inspect</span></button>
  <button type="button" class="hsr-act-ic is-add" onclick="event.stopPropagation();instantAddCatalogItem(${idx},'${escJsAttr(mapScope)}',this)" title="1-Click Add to active project" aria-label="Add ${esc(it.item_no||'item')}"><span class="material-icons">add</span><span class="hsr-act-lbl">Add</span></button>
  ${extraInner}
 </div>`;
}
function renderHsrNsTableHtml(opts){
 const {sorted,isNsMode,terms,versionsMap,sibMap,parentPrefixes=new Map(),mapScope='modal',rowClass='',isSelectedFn=null,extraTh='',extraTdFn=null,emptyHtml=''}=opts;
 const isFull=_hsrViewMode==='full';
 const totalCols=isNsMode?6:5;
 const rowsHtml=[];
 let i=0;
 while(i<sorted.length){
  const it=sorted[i];
  const pk=!isNsMode?getHsrParentKey(it.item_no):'';
  const grpPrefix=(!isFull&&pk&&parentPrefixes.has(pk))?parentPrefixes.get(pk):'';
  // Detect run of >=2 consecutive siblings sharing this parent prefix in Scan mode
  let runEnd=i;
  if(grpPrefix){
   while(runEnd+1<sorted.length && getHsrParentKey(sorted[runEnd+1].item_no)===pk) runEnd++;
  }
  const hasGroup=grpPrefix && (runEnd-i+1)>=2;
  if(hasGroup){
   const cnt=runEnd-i+1;
   const gpk=`${mapScope}:${pk}:${i}`;
   const isCol=window._hsrCollapsedGroups.has(gpk);
   rowsHtml.push(`<tr class="hsr-grp-row${isCol?' is-collapsed':''}" data-gpk="${esc(gpk)}" title="Click to collapse / expand ${esc(pk)}.* items">
    <td colspan="${totalCols}">
     <div class="hsr-grp-hdr">
      <span class="material-icons hsr-grp-chev">expand_more</span>
      <span class="hsr-grp-code mono">${esc(pk)}</span>
      <span class="hsr-grp-desc">${hlText(grpPrefix,terms)}</span>
      <span class="hsr-grp-cnt">${cnt} items</span>
     </div>
    </td>
   </tr>`);
   for(let j=i;j<=runEnd;j++){
    rowsHtml.push(buildSingleHsrRow(sorted[j],j,pk,grpPrefix,gpk,isCol));
   }
   i=runEnd+1;
   continue;
  }
  rowsHtml.push(buildSingleHsrRow(it,i,pk,'','',false));
  i++;
 }
 function buildSingleHsrRow(it, idx, pk, grpPrefix, gpk, isCol){
  const sel=isSelectedFn?isSelectedFn(it):false;
  const cls=[rowClass,sel?'is-selected':'',gpk?'is-grp-child':''].filter(Boolean).join(' ');
  const gAttr=gpk?` data-gpk="${esc(gpk)}"${isCol?' style="display:none;"':''}`:'';
  const trAttrs=`${cls?` class="${cls}"`:''} data-hi="${idx}"${gAttr}${rowClass?' title="Click row to select / deselect for bulk add or compare"':''}`;
  const extraInner=extraTdFn?extraTdFn(it,idx):'';
  const rawCodeHtml=renderHsrCodeCell(it,terms,versionsMap,mapScope).replace(/^<td>|<\/td>$/g,'');
  const codeCell=`<td class="hsr-td-code"><div style="display:flex;align-items:flex-start;gap:6px;"><span class="hsr-sel-dot" aria-hidden="true"><span class="material-icons" style="font-size:11px;">check</span></span><div style="min-width:0;">${rawCodeHtml}</div></div></td>`;
  if(isNsMode){
   const nsRate=+(it.rate||getHsrRate(it)||0);
   const metaParts=[it.dept,it.district,it.block].filter(Boolean).map(esc).join(' · ');
   const descHtml=isFull
    ?`<div class="hsr-desc-wrap is-full">${hlText(it.description,terms)}</div>`
    :`<div class="hsr-desc-wrap is-scan"><div class="hsr-leaf-spec">${hlText((it.description||'').slice(0,220)+(it.description&&it.description.length>220?'…':''),terms)}</div>${metaParts?`<div class="hsr-parent-ctx">${metaParts}</div>`:''}</div>`;
   return `<tr${trAttrs}>
    ${codeCell}
    <td class="hsr-td-desc">${descHtml}</td>
    <td class="hsr-td-meta" style="font-size:11.5px;color:var(--subtext);">${metaParts||'—'}</td>
    <td class="hsr-td-unit">${esc(it.unit)}</td>
    <td class="hsr-td-rate r"><div class="hsr-mob-rate-top"><b>₹${f2(nsRate)}</b><span>/${esc(it.unit||'unit')}</span></div><div class="hsr-rate-chips-wrap"><b style="color:var(--primary);white-space:nowrap;">₹${f2(nsRate)}</b></div></td>
    <td class="hsr-td-act r" style="white-space:nowrap;">${buildHsrRowActionsHtml(it,idx,mapScope,extraInner)}</td>
   </tr>`;
  }
  const sibDescs=pk?(sibMap.get(pk)||[]):[];
  const primRate=getHsrRate(it);
  let descHtml='';
  if(isFull){
   descHtml=`<div class="hsr-desc-wrap is-full">${formatDescWithDiff(it.description,sibDescs,terms)}</div>`;
  } else if(grpPrefix && window.CM_SEARCH?.splitDescriptionLayers){
   const layers=window.CM_SEARCH.splitDescriptionLayers(it.description,grpPrefix);
   descHtml=`<div class="hsr-desc-wrap is-scan"><div class="hsr-leaf-spec">${hlText(layers.leafSpec||it.description,terms)}</div></div>`;
  } else if(window.CM_SEARCH?.splitDescriptionLayers){
   const layers=window.CM_SEARCH.splitDescriptionLayers(it.description,'');
   const needMore=String(it.description||'').length>170 && layers.parentCtx.length>90;
   descHtml=`<div class="hsr-desc-wrap is-scan"><div class="hsr-leaf-spec">${hlText(layers.leafSpec,terms)}</div>${layers.parentCtx?`<div class="hsr-parent-ctx">${hlText(layers.parentCtx,terms)}</div>`:''}${needMore?`<button type="button" class="hsr-more-btn">Show full</button>`:''}</div>`;
  } else {
   descHtml=`<div class="hsr-desc-wrap is-full">${formatDescWithDiff(it.description,sibDescs,terms)}</div>`;
  }
  return `<tr${trAttrs}>
   ${codeCell}
   <td class="hsr-td-desc">${descHtml}</td>
   <td class="hsr-td-unit">${esc(it.unit)}</td>
   <td class="hsr-td-rate"><div class="hsr-mob-rate-top"><b>₹${f2(primRate)}</b><span>/${esc(it.unit||'unit')}</span></div><div class="hsr-rate-chips-wrap">${buildModalRateChips(it)}</div></td>
   <td class="hsr-td-act r" style="white-space:nowrap;">${buildHsrRowActionsHtml(it,idx,mapScope,extraInner)}</td>
  </tr>`;
 }
 const tblCls=`std est-tbl hsr-res-tbl ${isFull?'is-full':'is-scan'}`;
 if(isNsMode){
  return `<table class="${tblCls}"><thead><tr><th style="width:115px;">Code</th><th>Description</th><th style="width:165px;">Dept · District · Block</th><th style="width:60px;">Unit</th><th class="r" style="width:95px;">Rate</th><th class="r" style="width:128px;">Actions</th></tr></thead><tbody>`+
   (rowsHtml.join('')||emptyHtml||`<tr class="hsr-empty-row"><td colspan="6" class="mu c" style="padding:18px;">No Non-Schedule items match the selected filters.</td></tr>`)+'</tbody></table>';
 }
 return `<table class="${tblCls}"><thead><tr><th style="width:155px;">Code &amp; Source</th><th>Description</th><th style="width:64px;">Unit</th><th style="width:205px;">Rates</th><th class="r" style="width:74px;">Actions</th></tr></thead><tbody>`+
  (rowsHtml.join('')||emptyHtml||`<tr class="hsr-empty-row"><td colspan="5" class="mu c" style="padding:18px;">Pick a Chapter or search an HSR code / keyword.</td></tr>`)+'</tbody></table>';
}
window.parseHsrSearchTerms=parseSearchTerms;
window.sortHsrList=sortHsrList;
window.getHsrRate=getHsrRate;
window.hydrateHsrSearchRates=hydrateHsrSearchRates;
window.buildHsrDisplayGroups=buildHsrDisplayGroups;
window.renderHsrNsTableHtml=renderHsrNsTableHtml;
window.updateHsrPagBar=(elId, meta, shownCnt, onLoadMoreFnName)=>{
 const bar=$(elId); if(!bar) return;
 if(!meta||(!meta.hasMore && !shownCnt)){ bar.style.display='none'; bar.innerHTML=''; return; }
 const total=Math.max(shownCnt,+meta.totalGroups||shownCnt);
 const canLoadMore=!!meta.hasMore && shownCnt<total;
 bar.style.display='flex';
 bar.innerHTML=`<span>Showing <b>${shownCnt}</b> of <b>${total}</b> matching item${total===1?'':'s'}</span>`+
  (canLoadMore?`<button type="button" class="btn btn-soft btn-sm" onclick="${onLoadMoreFnName}()"><span class="material-icons" style="font-size:15px;">expand_more</span> Load More (+${meta.pageSize||35})</button>`:`<span class="mu" style="font-size:11px;">All results loaded</span>`);
};
window.instantAddCatalogItem=(idx, mapScope='modal', btnEl=null)=>{
 const list=mapScope==='lib'?(window._libList||[]):hsrList;
 const r=list[idx]; if(!r) return;
 const p=curProj();
 if(!p){ toast('Open or create a Project first to add items.'); return; }
 let ok=false;
 if(mapScope==='modal'){
  if(hsrCtx && hsrCtx.mi<0){
   const tab=p.activeBillTab;
   ok=appendCatalogItemToProject(r,tab==='dnit'?'dnit':(tab==='variation'?'variation':'bill'),p,{varIdx:p.activeVarIdx||0});
  } else {
   ok=appendCatalogItemToProject(r,'estimate',p,{mi:hsrCtx?.mi||0,si:hsrCtx?.si||0});
  }
 } else {
  const tgt=$('libAddTarget')?.value||'estimate';
  const [miStr,siStr]=($('libEstSubTarget')?.value||'0:0').split(':');
  ok=appendCatalogItemToProject(r,tgt,p,{mi:parseInt(miStr,10)||0,si:parseInt(siStr,10)||0});
 }
 if(!ok) return;
 saveProjectsLocal(); renderAll();
 if(btnEl){
  const ic=btnEl.querySelector('.material-icons');
  const old=ic?.textContent||'add';
  btnEl.classList.add('is-added');
  if(ic) ic.textContent='check';
  setTimeout(()=>{btnEl.classList.remove('is-added');if(ic)ic.textContent=old;},1100);
 }
 toast(`Added ${r.item_no||'NS'} to project!`);
};
window.closeHsrInspect=()=>{
 const bg=$('hsrInspectBg'); if(!bg) return;
 bg.classList.remove('open');
 bg.setAttribute('aria-hidden','true');
 _hsrInspectItem=null;
};
$('btnHiClose')?.addEventListener('click',()=>window.closeHsrInspect());
$('hsrInspectBg')?.addEventListener('click',e=>{ if(e.target===$('hsrInspectBg')) window.closeHsrInspect(); });
window.openHsrInspect=async(idx, mapScope='lib', itemObj=null)=>{
 const bg=$('hsrInspectBg'); if(!bg) return;
 const list=mapScope==='modal'?hsrList:(window._libList||[]);
 const it=itemObj||list[idx]; if(!it) return;
 _hsrInspectItem=it; _hsrInspectScope=mapScope; _hsrInspectIdx=idx;
 const reqId=++_hsrInspectReqId;
 const code=String(it.item_no||'NS').trim();
 const isNs=!!it.isNs;
 const verMap=(mapScope==='modal'?hsrVersionsMap:window._libVersionsMap)||{};
 const vers=verMap[code]||[it];
 const chNo=(code.match(/^(\d+)\./)?.[1])||String(it.chapter||'').trim();
 const chMeta=(!isNs&&chNo&&typeof getHsrChapterMeta==='function')?getHsrChapterMeta(chNo):null;
 const pk=!isNs?getHsrParentKey(code):'';
 if($('hiCode')) $('hiCode').textContent=code;
 if($('hiBadges')) $('hiBadges').innerHTML=(isNs?'<span class="pill pill-amber">NS Item</span>':`<span class="pill ${getSourcePriority(it.source)>20210000?'pill-green':'pill-blue'}">${esc(it.source||'HSR 2021')}</span>`)+(vers.length>1?`<span class="pill pill-gray">${vers.length} versions</span>`:'');
 if($('hiSubMeta')) $('hiSubMeta').textContent=isNs?[it.category,it.dept,it.district,it.block].filter(Boolean).join(' · '):`${chMeta?.name?`Ch. ${chNo} — ${chMeta.name}`:(chNo?`Chapter ${chNo}`:'HSR Schedule')} · Unit: ${it.unit||'—'}`;

 const renderBody=(bkRow=null, recs=[], recSrc='')=>{
  const rawDesc=String(it.description||'').replace(/\s+/g,' ').trim();
  const clauses=window.CM_SEARCH?.splitHsrClauses?window.CM_SEARCH.splitHsrClauses(rawDesc):[rawDesc];
  const specHtml=clauses.length>1
   ?clauses.map((cl,ci)=>`<div class="${ci===clauses.length-1?'hi-clause-leaf':''}">${esc(cl)}</div>`).join('')
   :`<div>${esc(rawDesc)}</div>`;
  const rates=extractHsrRates(it);
  const rateEntries=Object.entries(rates);
  const rateCards=rateEntries.length
   ?rateEntries.map(([k,v],ri)=>`<div class="hi-rate-card${ri===0?' is-primary':''}"><div class="hi-rate-lbl">${esc(HSR_SHORT_RATE_LBL[k]||k)}</div><div class="hi-rate-val mono">₹${f2(v)}</div></div>`).join('')
   :`<div class="hi-rate-card is-primary"><div class="hi-rate-lbl">Rate</div><div class="hi-rate-val mono">₹${f2(getHsrRate(it)||+it.rate||0)}</div></div>`;
  const facNote=(parseHsrNum(it.factor_instr)>0&&Math.abs(parseHsrNum(it.factor_instr)-1)>1e-6)?`<span class="pill pill-amber">Factor: ${esc(it.factor_instr)}</span>`:'';
  const premNote=(parseHsrNum(it.premium_pct)!==0)?`<span class="pill pill-amber">Premium: ${esc(it.premium_pct)}</span>`:'';
  const bkHtml=bkRow
   ?`<div class="hi-rate-grid" style="margin-top:6px;">${+bkRow.labour>0?`<div class="hi-rate-card"><div class="hi-rate-lbl">Labour Breakup</div><div class="hi-rate-val mono">₹${f2(+bkRow.labour)}</div></div>`:''}${+bkRow.material>0?`<div class="hi-rate-card"><div class="hi-rate-lbl">Material Breakup</div><div class="hi-rate-val mono">₹${f2(+bkRow.material)}</div></div>`:''}${+bkRow.machinery>0?`<div class="hi-rate-card"><div class="hi-rate-lbl">Machinery Breakup</div><div class="hi-rate-val mono">₹${f2(+bkRow.machinery)}</div></div>`:''}</div>`
   :(!isNs?`<div class="mu" style="font-size:11.5px;margin-top:4px;">${sbClient&&sbSession?.user?'No component breakup stored for this source.':'Sign in to view Labour / Material / Machinery breakup.'}</div>`:'');
  const baseVer=vers.length>1?vers[vers.length-1]:null;
  const baseVerRate=baseVer?getHsrRate(baseVer):0;
  const verHtml=vers.length>1?`<div><div class="hi-sec-lbl">Version History (${vers.length})</div><div style="display:flex;flex-direction:column;gap:6px;">${vers.map((v,vi)=>{
   const vr=getHsrRate(v);
   const diffPct=(vi<vers.length-1&&baseVerRate>0&&vr>0)?((vr-baseVerRate)/baseVerRate*100):0;
   const dBadge=Math.abs(diffPct)>=0.1?`<span class="hi-ver-delta ${diffPct>0?'up':'dn'}">${diffPct>0?'+':''}${diffPct.toFixed(1)}% vs ${esc(baseVer.source||'HSR 2021')}</span>`:'';
   return `<div class="hi-ver-row"><div class="bar" style="justify-content:space-between;gap:6px;"><span class="pill ${vi===0?'pill-green':'pill-gray'}" style="font-size:10px;">${vi===0?'★ Latest · ':''}${esc(v.source||'HSR 2021')}</span><span class="mono" style="font-weight:800;">₹${f2(vr)}</span></div>${dBadge?`<div>${dBadge}</div>`:''}</div>`;
  }).join('')}</div></div>`:'';
  const grpOrder=['Material','Labour','Machinery'];
  const grpLbl={Material:'Materials',Labour:'Labour',Machinery:'Plant & Machinery'};
  const recRowsHtml=grpOrder.map(g=>{
   const sub=recs.filter(r=>(/^machin|plant/i.test(r.t)?'Machinery':(/^lab/i.test(r.t)?'Labour':'Material'))===g);
   if(!sub.length) return '';
   return `<tr class="fe-grp-hdr is-${g==='Material'?'mat':(g==='Labour'?'lab':'mach')}"><td colspan="3">${grpLbl[g]} (${sub.length})</td></tr>`+sub.map(r=>`<tr><td>${esc(r.nm||r.id)}${r.nm&&r.nm!==r.id?` <span class="mu mono" style="font-size:10px;">${esc(r.id)}</span>`:''}</td><td>${esc(r.u||'—')}</td><td class="r mono">${f3(+r.f||0)}</td></tr>`).join('');
  }).join('');
  const recHtml=recs.length?`<div><div class="hi-sec-lbl">Resource Factors ${recSrc}</div><table class="std est-tbl"><thead><tr><th>Resource</th><th style="width:62px;">Unit</th><th class="r" style="width:72px;">Factor</th></tr></thead><tbody>${recRowsHtml}</tbody></table></div>`:'';
  if($('hiBody')) $('hiBody').innerHTML=`
   <div><div class="hi-sec-lbl">Full Specification</div><div class="hi-spec-box">${specHtml}</div></div>
   <div><div class="hi-sec-lbl">Rates (per ${esc(it.unit||'unit')})</div><div class="hi-rate-grid">${rateCards}</div>${(facNote||premNote)?`<div class="bar" style="margin-top:7px;gap:6px;">${facNote}${premNote}</div>`:''}${bkHtml}</div>
   ${verHtml}${recHtml}`;
 };
 const isSel=mapScope==='modal'?isInTray(it):(typeof window.isInLibTray==='function'?window.isInLibTray(it):false);
 const hasProj=!!curProj();
 if($('hiFoot')) $('hiFoot').innerHTML=`
  <div class="bar" style="gap:6px;flex-wrap:wrap;">
   <button type="button" class="btn btn-soft btn-sm" id="btnHiCopy"><span class="material-icons" style="font-size:15px;">content_copy</span> Copy Spec</button>
   <button type="button" class="btn btn-soft btn-sm" id="btnHiEditFac"><span class="material-icons" style="font-size:15px;">inventory_2</span> Factors</button>
   ${pk?`<button type="button" class="btn btn-ghost btn-sm" id="btnHiSibs"><span class="material-icons" style="font-size:15px;">account_tree</span> View ${esc(pk)}.*</button>`:''}
  </div>
  <div class="bar" style="gap:6px;">
   <button type="button" class="btn btn-ghost btn-sm" id="btnHiToggleSel">${isSel?'Deselect':'Select'}</button>
   ${hasProj?`<button type="button" class="btn btn-primary btn-sm" id="btnHiInstantAdd"><span class="material-icons" style="font-size:15px;">add</span> Add to Project</button>`:''}
  </div>`;
 $('btnHiEditFac')?.addEventListener('click',()=>{
  if(typeof window.openQuickFactorBuilder!=='function') return;
  const seed=(window._lastHiRecs||[]).map(r=>({resId:r.id,name:r.nm||r.id,type:r.t,unit:r.u||'Unit',rate:+(window.RES_CATALOG_MAP?.get(String(r.id||'').toUpperCase())?.rate||0),factor:+r.f||0}));
  window.openQuickFactorBuilder({
   it:{...it,code,desc:it.description||''},
   officialSeed:seed.length?seed:null,
   canSaveProject:false,
   onSaved:()=>window.openHsrInspect(idx,mapScope,it)
  });
 });
 $('btnHiCopy')?.addEventListener('click',()=>{
  const rawSpec=`${code}: ${it.description||''} (${it.unit||''} — ₹${f2(getHsrRate(it)||+it.rate||0)})`;
  if(window.CM_GUARD?.safeCopySpec){
   window.CM_GUARD.safeCopySpec(rawSpec,{email:sbSession?.user?.email||'',id:sbSession?.user?.id||'',isAdmin:window.isCurrentUserAdmin?.()});
  } else {
   navigator.clipboard?.writeText(rawSpec).then(()=>toast('Copied specification')).catch(()=>toast('Copy unavailable'));
  }
 });
 $('btnHiSibs')?.addEventListener('click',()=>{
  window.closeHsrInspect();
  if(mapScope==='modal'&&$('hsrQuery')){ $('hsrQuery').value=pk+'.'; $('btnHsrSearch').click(); }
  else if($('libQuery')){ $('libQuery').value=pk+'.'; libSubFilter='all'; window.renderLibView?.(); }
 });
 $('btnHiToggleSel')?.addEventListener('click',()=>{
  if(mapScope==='modal'){
   if(isInTray(it)) hsrTray=hsrTray.filter(x=>!(x.item_no===it.item_no&&x.source===it.source));
   else hsrTray.push(it);
   renderTray(); renderHsrResults();
  } else if(typeof window.toggleLibTrayItem==='function'){
   window.toggleLibTrayItem(it);
  }
  const nowSel=mapScope==='modal'?isInTray(it):(typeof window.isInLibTray==='function'?window.isInLibTray(it):false);
  if($('btnHiToggleSel')) $('btnHiToggleSel').textContent=nowSel?'Deselect':'Select';
 });
 $('btnHiInstantAdd')?.addEventListener('click',e=>{
  window.instantAddCatalogItem(idx,mapScope,e.currentTarget);
 });

 renderBody(null,[],'');
 bg.classList.add('open');
 bg.setAttribute('aria-hidden','false');

 if(!isNs&&sbClient&&sbSession?.user){
  try{
   if(typeof window.ensureResCatalogLoaded==='function') await window.ensureResCatalogLoaded().catch(()=>{});
   if(typeof window.ensureUserFactorsLoaded==='function') await window.ensureUserFactorsLoaded(false).catch(()=>{});
   const catMap=window.RES_CATALOG_MAP instanceof Map?window.RES_CATALOG_MAP:new Map();
   const aorDb=typeof window.loadAorHsrDb==='function'?await window.loadAorHsrDb():new Map();
   const codeUp=code.toUpperCase();
   const ufSaved=typeof window.getUserSavedFactor==='function'?window.getUserSavedFactor(codeUp):null;
   const myFac=PREFS?.userResFactors?.[codeUp];
   const hasUf=!!(ufSaved?.rows?.length);
   const hasMyFac=hasUf||(Array.isArray(myFac)&&myFac.length>0);
   const [bk,mf,lf,commMap]=await Promise.all([
    sbClient.rpc('get_hsr_item_breakup',{p_item_no:code,p_source:it.source||'HSR 2021'}),
    (!hasMyFac&&!aorDb.has(codeUp)?sbClient.from('mfd').select('*').ilike('hsr_item_code',code).limit(30):Promise.resolve({data:[]})),
    (!hasMyFac&&!aorDb.has(codeUp)?sbClient.from('lfd').select('*').ilike('hsr_item_code',code).limit(30):Promise.resolve({data:[]})),
    (!hasMyFac&&!aorDb.has(codeUp)&&typeof window.fetchCommunityHsrFactors==='function'?window.fetchCommunityHsrFactors([codeUp]):Promise.resolve(new Map()))
   ]);
   if(reqId!==_hsrInspectReqId) return;
   let recs=[], recSrc='';
   if(hasUf){
    const base=Math.max(1e-6,+ufSaved.base_qty||1);
    recs=ufSaved.rows.filter(r=>!/^hsr/i.test(String(r.kind||''))).map(r=>{const rid=String(r.code||r.resId||'').toUpperCase(),c=catMap.get(rid);return {t:r.kind||r.type||'Material',id:rid||r.name,nm:r.name||c?.name||rid,u:r.unit||c?.unit||'—',f:(+r.qty||+r.factor||0)/base};});
    recSrc='<span class="pill pill-green" style="font-size:10px;padding:1px 6px;margin-left:4px;">My Factors</span>';
   } else if(hasMyFac){
    recs=myFac.map(r=>{const rid=String(r.resId||'').toUpperCase(),c=catMap.get(rid);return {t:r.type||'Material',id:rid||r.name,nm:r.name||c?.name||rid,u:r.unit||c?.unit||'—',f:r.factor};});
    recSrc='<span class="pill pill-green" style="font-size:10px;padding:1px 6px;margin-left:4px;">My Factors</span>';
   } else if(aorDb.has(codeUp)&&typeof window.resolveAorFactorsTree==='function'){
    recs=window.resolveAorFactorsTree(codeUp,aorDb).map(r=>{const rid=String(r.resId||'').toUpperCase(),c=catMap.get(rid);return {t:r.kind,id:rid,nm:c?.name||r.name||rid,u:c?.unit||r.unit||'—',f:r.factor};});
    recSrc='<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;margin-left:4px;">Verified Official</span>';
   } else {
    recs=[
     ...(mf.data||[]).map(r=>{const rid=String(r.material_id||r.res_id||'').toUpperCase(),c=catMap.get(rid);return {t:'Material',id:rid,nm:c?.name||rid,u:c?.unit||'—',f:r.factor};}),
     ...(lf.data||[]).map(r=>{const rid=String(r.labour_id||r.res_id||'').toUpperCase(),c=catMap.get(rid);return {t:/^PM/i.test(rid)?'Machinery':'Labour',id:rid,nm:c?.name||rid,u:c?.unit||'—',f:r.factor};})
    ];
    if(recs.length) recSrc='<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;margin-left:4px;">Standard Factor Table</span>';
    else {
     const ce=commMap instanceof Map?commMap.get(codeUp):null;
     if(ce&&typeof window.isCommunityConsensusAutoEligible==='function'&&window.isCommunityConsensusAutoEligible(ce)){
      recs=ce.consensus_rows.map(r=>{const rid=String(r.code||r.resId||'').toUpperCase(),c=catMap.get(rid);return {t:r.kind||r.type||'Material',id:rid,nm:r.name||c?.name||rid,u:r.unit||c?.unit||'—',f:+r.factor||0};});
      recSrc=`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;margin-left:4px;">Community (${ce.contributor_count})</span>`;
     }
    }
   }
   window._lastHiRecs=recs;
   renderBody(bk.data&&bk.data[0]||null,recs,recSrc);
  }catch(_){}
 }
};
window.closeHsrCompare=()=>{ $('hsrCompareModal')?.classList.remove('open'); };
window.openHsrCompare=async(items, mapScope='lib')=>{
 const list=Array.isArray(items)?items.slice(0,4):[];
 if(list.length<2){ toast('Select 2 to 4 items to compare side-by-side'); return; }
 const body=$('hsrCmpBody'), modal=$('hsrCompareModal'); if(!body||!modal) return;
 const cmp=window.CM_SEARCH?.computeCompareDiff?window.CM_SEARCH.computeCompareDiff(list,x=>getHsrRate(x)||+x.rate||0):{minRate:0,entries:list.map(x=>({item:x,rate:getHsrRate(x)||+x.rate||0,delta:0,pct:0,isLowest:false}))};
 const allDescs=list.map(x=>x.description||'');
 const hasProj=!!curProj();
 const paintCards=(bkMap=new Map())=>{
  body.innerHTML=`<div class="hsr-cmp-grid">`+cmp.entries.map((e,ci)=>{
   const it=e.item, code=String(it.item_no||'NS'), rates=extractHsrRates(it), bk=bkMap.get(code+'|'+(it.source||'HSR 2021'));
   const diffDesc=formatDescWithDiff(it.description||'',allDescs,[]);
   const spreadHtml=e.isLowest?'<span class="hsr-cmp-best">Lowest Rate</span>':(e.delta>0?`<span class="hsr-cmp-spread">+₹${f2(e.delta)} (+${e.pct.toFixed(1)}%)</span>`:'');
   const rateLines=[
    ['Primary',`₹${f2(e.rate)}`],
    ...(bk&&+bk.labour>0?[['Labour',`₹${f2(+bk.labour)}`]]:[]),
    ...(bk&&+bk.material>0?[['Material',`₹${f2(+bk.material)}`]]:[]),
    ...(bk&&+bk.machinery>0?[['Machinery',`₹${f2(+bk.machinery)}`]]:[]),
    ...Object.entries(rates).slice(0,4).map(([k,v])=>[HSR_SHORT_RATE_LBL[k]||k,`₹${f2(v)}`])
   ];
   const seenLbl=new Set();
   const dedupLines=rateLines.filter(([l])=>{if(seenLbl.has(l))return false;seenLbl.add(l);return true;});
   return `<div class="hsr-cmp-card${e.isLowest?' is-lowest':''}">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
     <div><div class="mono" style="font-size:14.5px;font-weight:800;color:var(--primary);">${esc(code)}</div><div class="mu" style="font-size:10.5px;">${esc(it.isNs?'NS Rate':(it.source||'HSR 2021'))} · ${esc(it.unit||'Unit')}</div></div>
     ${spreadHtml}
    </div>
    <div class="hsr-cmp-spec">${diffDesc}</div>
    <div class="hsr-cmp-rates">${dedupLines.map(([l,v])=>`<div class="hsr-cmp-rline"><span class="mu">${esc(l)}</span><b class="mono">${esc(v)}</b></div>`).join('')}</div>
    ${hasProj?`<button type="button" class="btn btn-primary btn-sm" onclick="window.addCmpItem(${ci},'${escJsAttr(mapScope)}')"><span class="material-icons" style="font-size:14px;">add</span> Add ${esc(code)}</button>`:''}
   </div>`;
  }).join('')+`</div>`;
 };
 window._hsrCmpList=list;
 window.addCmpItem=(ci,sc)=>{
  const it=window._hsrCmpList?.[ci], p=curProj(); if(!it||!p) return;
  if(sc==='modal'&&hsrCtx?.mi<0){ const tab=p.activeBillTab; appendCatalogItemToProject(it,tab==='dnit'?'dnit':(tab==='variation'?'variation':'bill'),p,{varIdx:p.activeVarIdx||0}); }
  else if(sc==='modal'){ appendCatalogItemToProject(it,'estimate',p,{mi:hsrCtx?.mi||0,si:hsrCtx?.si||0}); }
  else { const tgt=$('libAddTarget')?.value||'estimate'; const [miStr,siStr]=($('libEstSubTarget')?.value||'0:0').split(':'); appendCatalogItemToProject(it,tgt,p,{mi:parseInt(miStr,10)||0,si:parseInt(siStr,10)||0}); }
  saveProjectsLocal(); renderAll(); toast(`Added ${it.item_no||'NS'} to project!`);
 };
 paintCards();
 modal.classList.add('open');
 if(sbClient&&sbSession?.user){
  const bkMap=new Map();
  await Promise.all(list.filter(x=>!x.isNs).map(async it=>{
   try{
    const {data}=await sbClient.rpc('get_hsr_item_breakup',{p_item_no:it.item_no,p_source:it.source||'HSR 2021'});
    if(data&&data[0]) bkMap.set(it.item_no+'|'+(it.source||'HSR 2021'),data[0]);
   }catch(_){}
  }));
  if(bkMap.size && modal.classList.contains('open')) paintCards(bkMap);
 }
};
function renderHsrResults(){
 const q=$('hsrQuery').value.trim(), terms=parseSearchTerms(q);
 const isNsMode=hsrDbMode==='ns';
 const rawSorted=!isNsMode?sortHsrList(hsrList, terms[0]||q):hsrList;
 const {sorted,versionsMap,sibMap,parentPrefixes}=buildHsrDisplayGroups(rawSorted, !isNsMode);
 hsrVersionsMap=versionsMap;
 hsrList=sorted;
 $('hsrResults').innerHTML=renderHsrNsTableHtml({
  sorted,isNsMode,terms,versionsMap,sibMap,parentPrefixes,mapScope:'modal',
  rowClass:'hsr-pick-row',isSelectedFn:isInTray
 });
 window.updateHsrPagBar('hsrPagBar', isNsMode?null:_hsrPageMeta, sorted.length, 'window.loadMoreHsrModal');
}
$('hsrQuery')?.addEventListener('input',()=>{
 clearTimeout(_hsrQueryTimer);
 _hsrQueryTimer=setTimeout(()=>{ if($('hsrModal')?.classList.contains('open')) $('btnHsrSearch').click(); },320);
});
$('btnHsrCompare')?.addEventListener('click',()=>window.openHsrCompare(hsrTray,'modal'));
$('hsrResults').onclick=e=>{
 if(e.target.closest('button')||e.target.closest('.hsr-grp-row')) return;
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
 const cmpBtn=$('btnHsrCompare'), cmpCnt=$('hsrCmpCnt');
 if(cmpBtn){ cmpBtn.style.display=(hsrTray.length>=2&&hsrTray.length<=4)?'inline-flex':'none'; }
 if(cmpCnt){ cmpCnt.textContent=hsrTray.length; }
 $('hsrTray').innerHTML=hsrTray.map((r,i)=>`<div class="hsr-tray-pill" title="${esc(r.description)}">
  <b>${esc(r.item_no)}</b>
  <button type="button" class="btn btn-danger btn-sm" style="padding:0 5px; border-radius:99px; line-height:1.3;" onclick="hsrTray.splice(${i},1);renderTray();renderHsrResults();">×</button>
 </div>`).join('')||'<span class="mu" style="font-size:11.5px;">Click any row to select for bulk add or side-by-side compare (2–4 items).</span>';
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
async function fetchHsrSearchRows(q, ch, terms=parseSearchTerms(q), pageOpts={}){
 if(!sbClient) return [];
 if(window.CM_SEARCH){
  const page=Math.max(1,parseInt(pageOpts.page,10)||1);
  const pageSize=Math.min(50,Math.max(10,parseInt(pageOpts.pageSize,10)||35));
  const res=await window.CM_SEARCH.searchHsrSmart(sbClient,{query:q,chapters:ch?[ch]:null,page,pageSize,maxPages:pageOpts.maxPages||3});
  const rows=Array.isArray(res?.rows)?res.rows:[];
  const uniqCnt=new Set(rows.map(r=>String(r.item_no||''))).size;
  const totalGroups=+res?.totalGroups||uniqCnt;
  rows._meta={
   page, pageSize, totalGroups,
   hasMore:!!res?.usedV3 && (page*pageSize<totalGroups),
   usedV3:!!res?.usedV3
  };
  return rows;
 }
 const rpcQ=terms[0]||q, codeChap=(!ch&&/^(\d+)\./.test(rpcQ))?rpcQ.match(/^(\d+)\./)[1]:ch;
 const pages=rpcQ?[1,2,3]:(codeChap?[1,2,3]:[1]);
 const fetchChap=rpcQ?null:(codeChap?[codeChap]:null);
 const resps=await Promise.all(pages.map(pg=>sbClient.rpc('search_hsr_public_v2',{p_query:rpcQ,p_chapters:fetchChap,p_sources:null,p_page:pg})));
 const merged=[], seen=new Set();
 resps.forEach(({data,error})=>{if(!error&&Array.isArray(data))data.forEach(r=>{const k=r.item_no+'|'+(r.source||'');if(!seen.has(k)){seen.add(k);merged.push(r);}});});
 const out=terms.length>1?merged.filter(x=>terms.every(t=>(x.item_no+' '+x.description).toLowerCase().includes(t.toLowerCase()))):merged;
 out._meta={page:1,pageSize:35,totalGroups:out.length,hasMore:false,usedV3:false};
 return out;
}
window.fetchHsrSearchRows=fetchHsrSearchRows;
window.loadMoreHsrModal=async()=>{
 if(!_hsrPageMeta?.hasMore||!sbClient) return;
 const q=$('hsrQuery').value.trim(), ch=$('hsrChapFilter').value, terms=parseSearchTerms(q);
 const nextPage=_hsrPage+1;
 const moreRows=await fetchHsrSearchRows(q,ch,terms,{page:nextPage,pageSize:35});
 _hsrPage=nextPage;
 _hsrPageMeta=moreRows._meta||null;
 const seen=new Set(hsrRawResults.map(r=>r.item_no+'|'+(r.source||'')));
 const added=[];
 moreRows.forEach(r=>{const k=r.item_no+'|'+(r.source||'');if(!seen.has(k)){seen.add(k);hsrRawResults.push(r);added.push(r);}});
 hsrList=ch?hsrRawResults.filter(r=>((String(r.item_no||'').match(/^(\d+)\./)?.[1])||String(r.chapter||''))===ch):hsrRawResults;
 renderHsrResults();
 if(added.length){ await hydrateHsrSearchRates(added); renderHsrResults(); }
};
$('btnHsrSearch').onclick=async()=>{
 const q=$('hsrQuery').value.trim(), ch=$('hsrChapFilter').value, terms=parseSearchTerms(q);
 _hsrPage=1; _hsrPageMeta=null;
 if(hsrDbMode==='ns'){
  const allNs=await searchNsDatabase(q,terms);
  renderHsrNsFiltersBar(allNs);
  hsrList=await searchNsDatabase(q,terms,{scope:hsrNsScope,dept:hsrNsDept,district:hsrNsDist,block:hsrNsBlock,brand:hsrNsBrand});
  renderHsrResults(); return;
 }
 if(sbClient){
  try{
   const termFiltered=await fetchHsrSearchRows(q,ch,terms,{page:1,pageSize:35});
   _hsrPageMeta=termFiltered._meta||null;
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
function appendCatalogItemToProject(r, targetType, p, opts={}){
 if(!p||!r) return false;
 const isNs=!!r.isNs, rates=extractHsrRates(r), tmp={code:r.item_no,rates,isNs};
 const rtType=pickDefaultRateType(tmp), rt=rates[rtType]??getHsrRate(r);
 const fac=isNs?1:(parseHsrNum(r.factor_instr)||1), prm=isNs?0:(parseHsrNum(r.premium_pct)||0);
 const fRate=isNs?rt:calcFinalRate({baseRate:rt,factor:fac,premPct:prm});
 if(targetType==='dnit'||targetType==='bill'||targetType==='variation'){
  if(!p.dnit) p.dnit={items:[]};
  if(!p.bill) p.bill={items:[]};
  const arr=targetType==='dnit'?p.dnit.items:(targetType==='variation'?p.variations?.[opts.varIdx||0]?.items:p.bill.items);
  const tgt=getBillDefaultTarget(p,arr);
  const targetObj={id:(targetType==='dnit'?'di_':(targetType==='variation'?'vi_':'bi_'))+Date.now()+'_'+Math.random(),code:r.item_no||'NS',isNs,desc:r.description,unit:r.unit,dnitQty:0,prevQty:0,propQty:0,rate:fRate,rateType:rtType,rateLocked:false,rateSource:isNs?(r.source||'NS'):(r.source||'HSR 2021'),pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[]};
  if(targetType==='dnit') p.dnit.items.push(targetObj);
  else if(targetType==='variation'&&p.variations?.[opts.varIdx||0]) p.variations[opts.varIdx||0].items.push(targetObj);
  else p.bill.items.push(targetObj);
  return true;
 }
 if(!p.estimate) p.estimate={components:[]};
 if(!p.estimate.components.length) p.estimate.components.push({id:'mc_'+Date.now(),name:'Main Component',subs:[{id:'sc_'+Date.now(),name:'Sub-Component',items:[]}]});
 const mi=Math.min(Math.max(0,opts.mi||0),p.estimate.components.length-1);
 if(!p.estimate.components[mi].subs.length) p.estimate.components[mi].subs.push({id:'sc_'+Date.now(),name:'Sub-Component',items:[]});
 const si=Math.min(Math.max(0,opts.si||0),p.estimate.components[mi].subs.length-1);
 const newIt={id:'it_'+Date.now()+'_'+Math.random(),code:r.item_no||'NS',source:isNs?(r.source||'NS Rate'):(r.source||'HSR 2021'),isNs,desc:r.description,unit:r.unit,rates,rateType:rtType,baseRate:rt,factor:fac,premPct:prm,rate:fRate,date:r.date||'',unitSys:PREFS.deUnit||'metric',meas:[]};
 p.estimate.components[mi].subs[si].items.push(newIt);
 fetchItemBreakup(newIt);
 return true;
}
window.appendCatalogItemToProject=appendCatalogItemToProject;
$('btnAddTrayToEst').onclick=()=>{
 const p=curProj(); if(!hsrTray.length)return;
 hsrTray.forEach(r=>{
  if(hsrCtx.mi<0){
   const tab=p.activeBillTab;
   appendCatalogItemToProject(r, tab==='dnit'?'dnit':(tab==='variation'?'variation':'bill'), p, {varIdx:p.activeVarIdx||0});
  }else{
   appendCatalogItemToProject(r, 'estimate', p, {mi:hsrCtx.mi, si:hsrCtx.si});
  }
 });
 $('hsrModal').classList.remove('open'); renderAll(); toast(`Added ${hsrTray.length} item(s)!`);
};
$('btnAddNsItem').onclick=async()=>{
 const p=curProj(), code=$('nsCode').value.trim()||getNextNsCode($('nsScope')?.value||'shared'), cat=$('nsCat').value.trim()||'Uncategorized', desc=$('nsDesc').value.trim(), unit=$('nsUnit').value.trim()||'Sqm', date=$('nsDate').value||new Date().toISOString().slice(0,10), source=$('nsSource').value.trim()||'Local Market';
 const scope=$('nsScope')?.value||'shared';
 const dept=$('nsDept')?.value.trim()||'', district=$('nsDistrict')?.value.trim()||'', block=$('nsBlock')?.value.trim()||'', brand=$('nsBrand')?.value.trim()||'';
 const createdBy=(sbSession?.user?.email||'').toLowerCase();
 const analysis=window._nsExistingAnalysis||null;
 const rate=+$('nsRate').value||0;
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
 let createdProjItem=null;
 if(hsrCtx && hsrCtx.mi!=null && p){
  const addedNs={id:'it_'+Date.now(),code,source,dept,district,block,brand,scope,isNs:true,desc,unit,rates:{'NS Rate':rate},rateType:'NS Rate',baseRate:rate,factor:1,premPct:0,rate,date,unitSys:PREFS.deUnit||'metric',meas:[],analysis};
  if(hsrCtx.mi<0){
   const tab=p.activeBillTab;
   const arr=tab==='dnit'?p.dnit.items:(tab==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
   const tgt=getBillDefaultTarget(p,arr);
   const nsTarget={id:makeBillItemId(tab==='dnit'?'di_':(tab==='variation'?'vi_':'bi_')),dnitId:tab==='bill'?null:undefined,code,isNs:true,desc,unit,dnitQty:0,prevQty:0,propQty:0,rate,rateType:'NS Rate',rateLocked:false,rateSource:source||'NS',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[],analysis};
   if(tab==='dnit') p.dnit.items.push(nsTarget);
   else if(tab==='variation'&&p.variations?.[p.activeVarIdx||0]) p.variations[p.activeVarIdx||0].items.push(nsTarget);
   else p.bill.items.push(nsTarget);
   createdProjItem=nsTarget;
  }
  else if(p.estimate.components[hsrCtx.mi]?.subs?.[hsrCtx.si]){
   p.estimate.components[hsrCtx.mi].subs[hsrCtx.si].items.push(addedNs);
   createdProjItem=addedNs;
  }
  toast(`Saved & added ${code}!`);
 } else {
  toast(scope==='personal'?`Saved ${code} to your Personal NS Library!`:`Saved ${code} & shared to Community Marketplace!`);
 }
 $('nsDesc').value=''; $('nsCode').value=''; window._nsExistingAnalysis=null; $('nsCreateModal').classList.remove('open');
 if(hsrCtx && hsrCtx.mi!=null && p) $('hsrModal').classList.remove('open');
 if(typeof window._nsOnSaveCallback==='function'){
  const cb=window._nsOnSaveCallback; window._nsOnSaveCallback=null;
  try{cb(nsObj,createdProjItem);}catch(_){}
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
 if(scope==='rce') prev.push('CIVIL','BLDG');
 for(let j=0;j<(isNew?list.length:idx);j++) if(list[j].on&&ctx.taxInfo[j]?.letter) prev.push(ctx.taxInfo[j].letter);
 $('tmExpr').value=tmAutoRun?prev.filter(x=>x!=='BLDG'&&x!=='CIVIL').join(' + '):(ch.expr||ctx.baseKey);
 $('tmVarBtns').innerHTML=prev.map(l=>`<button type="button" class="f-chip" data-tmins="${l}">${l==='A1'?'A1 (HSR)':l==='A2'?'A2 (NS)':l==='A'?'A (Sub-total)':l==='CIVIL'?'CIVIL (Base Civil Cost)':l==='BLDG'?'BLDG (Building Cost)':l}</button>`).join('');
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
   ${safeHttpUrl(avatar)?`<img src="${esc(safeHttpUrl(avatar))}" alt="Avatar" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--primary-border);">`:`<div style="width:52px;height:52px;border-radius:50%;background:var(--primary-soft);color:var(--primary);font-weight:700;font-size:18px;display:flex;align-items:center;justify-content:center;border:2px solid var(--primary-border);flex-shrink:0;">${esc(initials)}</div>`}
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
  $('profUsagePills').innerHTML=box('Projects',PROJECTS.length,'var(--primary)')+box('Rough Cost Est.',rceCnt,'#0f766e')+box('Detailed Est.',deCnt,'#1d4ed8')+box('Bills',billCnt,'#7c3aed')+box('NS Items',nsCnt,'#b45309');
 }
 if($('pfOrgType')) $('pfOrgType').value=PREFS.orgType||'Government';
 if($('pfDesignation')) $('pfDesignation').value=PREFS.designation||'';
 if($('pfDistrict')) $('pfDistrict').value=PREFS.district||'';
 if($('pfBlock')) $('pfBlock').value=PREFS.block||'';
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
    else if(c.k==='b'||c.k==='a'||c.k==='ei'){if(it.u!=='sqm'&&it.u!=='sft')it.u='sqm';}
    else it.u='unit';
    if(c.k==='ei'){it.incCivil=false;it.incPh=false;it.incEi=true;it.eiOpen=true;}
    if(it.pk) it.el={ei:{on:true,q:'',r:''},...(it.el||{})}; else it.el=it.el||{};
   }
   renderRce(); saveProjectsLocal(); renderProjects();
  }
  else if(f==='storeys'){
   it.storeys=Math.max(1,+(t.value||1)||1);
   if(it.condCustom && it.cond) it.cond.storeys=it.storeys;
   else if(getCivilBuildingIndices(p).length===1) p.rce.ext.storeys=it.storeys;
   updateRceComputedOnly();
  }
  else if(f==='pk'){
   it.el=t.value?{ei:{on:true,q:'',r:''},...(it.el||{})}:(it.el||{});
   it.eiOpen=!!t.value;
   renderRce(); saveProjectsLocal(); renderProjects();
  }
  else if(f==='u'||f==='split'){renderRce(); saveProjectsLocal(); renderProjects();}
  else {updateRceComputedOnly();}
 }
 else if(t.dataset.cscope!==undefined){
  const sc=t.dataset.cscope, cidx=+t.dataset.cidx, cf=t.dataset.cf;
  const l=getScopeList(p,sc), ch=l[cidx]; if(!ch)return;
  if(cf==='on') ch.on=t.checked;
  else if(cf==='pct'){
   const raw=t.value;
   ch.pct=raw===''?'':(Number.isFinite(+raw)?+raw:ch.pct);
   if(sc==='rce' && (ch.id==='cont'||/conting/i.test(ch.name||''))){
    ch.autoSlab=(raw==='');
   }
  }
  else ch[cf]=t.value;
  if(sc==='rce') updateRceComputedOnly(true);
  else updateDeChargesComputedOnly();
 }
 else if(t.dataset.mci!==undefined&&t.dataset.sci!==undefined) p.estimate.components[+t.dataset.mci].subs[+t.dataset.sci].name=t.value;
 else if(t.dataset.mci!==undefined) p.estimate.components[+t.dataset.mci].name=t.value;
 else if(t.dataset.est!==undefined){
  const estKey=t.dataset.est, ef=t.dataset.ef, [mi,si,ii]=estKey.split(',').map(Number), it=p.estimate.components[mi].subs[si].items[ii];
  if(ef==='rateType'){
   if(it.rateLocked){
    toast('Rate is locked (Finalised). Unlock in Rate Editor to switch Rate Type.');
    renderEstimate(); return;
   }
   it.rateType=t.value;
   if(it.rates && +it.rates[t.value]>0){
    it.baseRate=+it.rates[t.value];
   } else if(!it.isNs && ['Labour Rate','Material Rate','Machinery Rate'].includes(t.value)){
    if(sbClient && sbSession?.user){ fetchItemBreakup(it,false); }
    else { toast('Sign in to fetch Labour/Material/Machinery breakup rates (kept existing rate)'); }
   }
  } else it[ef]=t.value===''?'':+t.value;
  it.rate=calcFinalRate(it); renderEstimate();
  if(t.tagName!=='SELECT'){const el=document.querySelector(`[data-est="${estKey}"][data-ef="${ef}"]`);if(el)el.focus();}
 }
 else if(t.dataset.bi!==undefined){
  const bi=t.dataset.bi, bf=t.dataset.bf;
  const raw=t.value.trim();
  if(bf==='pctPayable'){
   if(raw==='') return; // prevent ₹0 flicker while clearing to retype
   const ev=evalMeasNum(raw); if(ev==='') return;
   p.bill.items[+bi][bf]=Math.max(0,Math.min(100,+ev));
  } else {
   const ev=raw===''?0:evalMeasNum(raw); if(ev==='') return;
   p.bill.items[+bi][bf]=+ev;
   if(bf==='prevQty') maybeAutoSyncDraftVariation(p,p.bill);
  }
  updateBillComputedOnly();
 }
 else if(t.dataset.dnitf!==undefined&&p.dnit){
  const df=t.dataset.dnitf, raw=t.value;
  p.dnit[df]=(raw===''||raw==='-')?0:(Number.isFinite(+raw)?+raw:0);
  if(df==='tenderPct'&&$('dnitTenderPct')&&document.activeElement!==$('dnitTenderPct')) $('dnitTenderPct').value=p.dnit.tenderPct;
  const dc=calcDnit(p);
  setKpiAmt('billKpiGross',dc.hsr); setKpiAmt('billKpiDed',dc.ns); setKpiAmt('billKpiNet',dc.total);
  renderDnitBrkPop(dc,p.dnit);
  const s=(k,v)=>{const el=document.querySelector(`[data-dcalc="${k}"]`);if(el)el.textContent=v;};
  s('hsr',`₹ ${f2(dc.hsr)}`); s('tend',`₹ ${f2(dc.tend)}`); s('ns',`₹ ${f2(dc.ns)}`); s('exact',`₹ ${f2(dc.exactTotal)}`); s('total',`₹ ${f2(dc.total)}`);
  saveProjectsLocal(); renderProjects();
 }
 else if(t.dataset.billmode!==undefined){
  p.bill.billMode=(t.value==='cumulative')?'cumulative':'incremental';
  saveProjectsLocal(); renderBill();
 }
 else if(t.dataset.billf!==undefined){
  const bf=t.dataset.billf;
  const raw=t.value;
  p.bill[bf]=(raw===''||raw==='-')?0:(Number.isFinite(+raw)?+raw:0);
  if(bf==='tenderPct'&&$('billTenderPct')&&document.activeElement!==$('billTenderPct')) $('billTenderPct').value=p.bill.tenderPct;
  updateBillComputedOnly();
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
function isEnterEvent(e){
 return e&&(e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter'||e.keyCode===13||e.which===13);
}
async function handleEstNewItemSubmit(t){
 const p=curProj(); if(!p||!t) return;
 if(t.dataset.cmBusy==='1'||(Date.now()-(+t.dataset.cmLastSub||0)<250)) return;
 const [mi,si]=t.dataset.newitem.split(',').map(Number);
 t.dataset.cmBusy='1'; t.dataset.cmLastSub=String(Date.now());
 const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6'; t.placeholder='Searching HSR...';
 let item=null;
 try{item=await quickLookupItem(t.value);}finally{t.dataset.cmBusy='0';t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
 if(item==='OPEN_NS_PICKER'){openNsCreateModal(mi,si);return;}
 if(!item){toast('Item not found. Try + Add HSR / NS');t.focus();return;}
 p.estimate.components[mi].subs[si].items.push(item);
 pendingNewItemFocus={mi,si};
 renderAll(); toast(`Added ${item.code}`);
 setTimeout(()=>{const nxt=document.querySelector(`[data-newitem="${mi},${si}"]`);if(nxt){nxt.focus();nxt.scrollIntoView({block:'nearest'});}pendingNewItemFocus=null;},80);
}
async function handleEstItemCodeSubmit(t){
 const p=curProj(); if(!p||!t) return;
 if(t.dataset.cmBusy==='1'||(Date.now()-(+t.dataset.cmLastSub||0)<250)) return;
 const [mi,si,ii]=t.dataset.itemcode.split(',').map(Number);
 t.dataset.cmBusy='1'; t.dataset.cmLastSub=String(Date.now());
 const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6';
 let item=null;
 try{item=await quickLookupItem(t.value);}finally{t.dataset.cmBusy='0';t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
 if(item==='OPEN_NS_PICKER'){openNsCreateModal(mi,si);return;}
 if(!item){toast('Item not found');t.focus();return;}
 const old=p.estimate.components[mi].subs[si].items[ii];
 item.meas=old.meas||[]; item.unitSys=old.unitSys||'metric';
 p.estimate.components[mi].subs[si].items[ii]=item; renderAll(); toast(`Updated to ${item.code}`);
}
async function handleBillNewItemSubmit(t){
 const p=curProj(); if(!p||!t) return;
 if(t.dataset.cmBusy==='1'||(Date.now()-(+t.dataset.cmLastSub||0)<250)) return;
 const mode=t.dataset.billnewitem;
 t.dataset.cmBusy='1'; t.dataset.cmLastSub=String(Date.now());
 const origPh=t.placeholder; t.disabled=true; t.style.opacity='0.6'; t.placeholder='Searching HSR...';
 let item=null;
 try{item=await quickLookupItem(t.value);}finally{t.dataset.cmBusy='0';t.disabled=false;t.style.opacity='1';t.placeholder=origPh;}
 if(item==='OPEN_NS_PICKER'){
  openNsCreateModal(-1,-1,null,(_ns,created)=>{
   if(created && billFilter!=='all'){ billFilter='all'; toast(`Added ${created.code} (filter cleared to show new 0-qty item)`); }
   pendingBillNewItemFocus=true;
  });
  return;
 }
 if(!item){toast('Item not found. Try + Add Item');t.focus();return;}
 const arr=mode==='dnit'?p.dnit.items:(mode==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
 const tgt=getBillDefaultTarget(p,arr);
 const newRow={id:makeBillItemId(mode==='dnit'?'di_':(mode==='variation'?'vi_':'bi_')),dnitId:mode==='bill'?null:undefined,code:item.code||'NS',isNs:!!item.isNs,desc:item.desc,unit:item.unit,unitSys:item.unitSys||'metric',rates:item.rates?JSON.parse(JSON.stringify(item.rates)):undefined,dnitQty:0,prevQty:0,propQty:0,rate:item.rate||0,rateType:item.isNs?'NS Rate':(item.rateType||'Through Rate'),rateLocked:false,rateSource:item.source||'HSR 2021',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[]};
 if(mode==='dnit') p.dnit.items.push(newRow);
 else if(mode==='variation'&&p.variations?.[p.activeVarIdx||0]) p.variations[p.activeVarIdx||0].items.push(newRow);
 else {p.bill.items.push(newRow); maybeAutoSyncDraftVariation(p,p.bill);}
 const hiddenByFilt=(billFilter==='pos'||billFilter==='over'||billFilter==='extra'||billFilter==='changed'||billFilter==='inc'||billFilter==='dec'||billFilter==='new');
 if(hiddenByFilt) billFilter='all';
 pendingBillNewItemFocus=true;
 saveProjectsLocal(); renderAll(); toast(hiddenByFilt?`Added ${newRow.code} (cleared active filter to show it)`:`Added ${newRow.code}`);
}
document.addEventListener('submit',async e=>{
 const f=e.target; if(!f||f.tagName!=='FORM') return;
 const cf=f.dataset?.codeform;
 if(cf==='newitem'){e.preventDefault();const inp=f.querySelector('[data-newitem]');if(inp)await handleEstNewItemSubmit(inp);}
 else if(cf==='itemcode'){e.preventDefault();const inp=f.querySelector('[data-itemcode]');if(inp)await handleEstItemCodeSubmit(inp);}
 else if(cf==='billnewitem'){e.preventDefault();const inp=f.querySelector('[data-billnewitem]');if(inp)await handleBillNewItemSubmit(inp);}
});
document.addEventListener('beforeinput',async e=>{
 if(e.inputType!=='insertLineBreak') return;
 const t=e.target; if(!t) return;
 if(t.dataset?.newitem!==undefined){e.preventDefault();await handleEstNewItemSubmit(t);}
 else if(t.dataset?.itemcode!==undefined){e.preventDefault();await handleEstItemCodeSubmit(t);}
 else if(t.dataset?.billnewitem!==undefined){e.preventDefault();await handleBillNewItemSubmit(t);}
 else if(t.id==='flashCodeInput'){e.preventDefault();await flashRunCodeLookup();}
 else if(t.id==='dashGlobalSearch'){e.preventDefault();window.runGlobalLibrarySearch?.();}
});
// Unified Live Sibling-Code & Keyword Autocomplete Popover for [data-newitem], [data-billnewitem], and #flashCodeInput
let _cmAcDrop=null, _cmAcInput=null, _cmAcTimer=null, _cmAcItems=[], _cmAcKbIdx=-1, _cmAcLastQ='', _cmAcLastWinW=window.innerWidth;
function isCodeAcTarget(el){
 return !!(el && el.tagName==='INPUT' && (el.id==='flashCodeInput' || el.dataset?.newitem!==undefined || el.dataset?.billnewitem!==undefined));
}
function closeCodeAcDrop(){
 if(_cmAcDrop){ _cmAcDrop.classList.remove('open'); _cmAcDrop.style.display='none'; }
 _cmAcKbIdx=-1; _cmAcItems=[]; _cmAcInput=null;
}
window.closeCodeAcDrop=closeCodeAcDrop;
function ensureCodeAcDrop(){
 if(_cmAcDrop) return _cmAcDrop;
 _cmAcDrop=document.createElement('div');
 _cmAcDrop.id='cmCodeAcDrop';
 _cmAcDrop.className='cm-code-ac cm-protected';
 _cmAcDrop.setAttribute('role','listbox');
 _cmAcDrop.setAttribute('aria-label','Code Suggestions');
 document.body.appendChild(_cmAcDrop);
 _cmAcDrop.addEventListener('mousedown',e=>{ e.preventDefault(); }); // keep input focused while clicking rows/peek
 _cmAcDrop.addEventListener('click',e=>{
  const peek=e.target.closest('[data-acpeek]');
  if(peek){
   e.stopPropagation();
   const it=_cmAcItems[+peek.dataset.acpeek];
   if(it){
    const raw=it.raw||{item_no:it.code,chapter:it.chapter,source:it.source,description:it.desc,unit:it.unit,rate:it.rate,isNs:it.isNs,through_rate:it.baseRate};
    window.openHsrInspect?.(-1,'lib',raw);
   }
   return;
  }
  const row=e.target.closest('[data-acidx]');
  if(!row) return;
  const it=_cmAcItems[+row.dataset.acidx];
  if(it && _cmAcInput) pickCodeAcItem(_cmAcInput, it);
 });
 document.addEventListener('click',e=>{
  if(!_cmAcDrop?.classList.contains('open')) return;
  if(e.target.closest('#cmCodeAcDrop') || isCodeAcTarget(e.target)) return;
  closeCodeAcDrop();
 });
 $('workspaceScroll')?.addEventListener('scroll',closeCodeAcDrop,{passive:true});
 const onAcResize=()=>{
  const curW=window.innerWidth;
  if(Math.abs(curW-_cmAcLastWinW)>=20){ _cmAcLastWinW=curW; closeCodeAcDrop(); return; }
  if(_cmAcDrop?.classList.contains('open') && _cmAcInput?.isConnected) posCodeAcDrop(_cmAcInput);
 };
 window.addEventListener('resize',onAcResize);
 window.visualViewport?.addEventListener('resize',onAcResize);
 return _cmAcDrop;
}
function posCodeAcDrop(inp){
 const dd=ensureCodeAcDrop();
 const r=inp.getBoundingClientRect();
 const vw=window.innerWidth, vh=(window.visualViewport&&window.visualViewport.height)||window.innerHeight;
 const w=Math.min(500,vw-16);
 const left=Math.max(8,Math.min(r.left,vw-w-8));
 const spaceBelow=vh-r.bottom-10;
 const spaceAbove=r.top-10;
 dd.style.width=w+'px';
 dd.style.left=left+'px';
 if(spaceBelow<200 && spaceAbove>spaceBelow){
  dd.style.top='auto';
  dd.style.bottom=(vh-r.top+6)+'px';
  dd.style.maxHeight=Math.max(150,Math.min(spaceAbove-6,320))+'px';
 } else {
  dd.style.bottom='auto';
  dd.style.top=(r.bottom+6)+'px';
  dd.style.maxHeight=Math.max(150,Math.min(spaceBelow,340))+'px';
 }
 dd.style.display='flex';
 dd.classList.add('open');
}
function syncCodeAcHighlight(){
 if(!_cmAcDrop) return;
 _cmAcDrop.querySelectorAll('.tgs-row').forEach(el=>{
  const on=+el.dataset.acidx===_cmAcKbIdx;
  el.classList.toggle('is-kb',on);
  el.setAttribute('aria-selected',on?'true':'false');
  if(on) el.scrollIntoView({block:'nearest'});
 });
}
function buildAcItemObj(picked){
 return {
  id:'it_'+Date.now()+'_'+Math.random(),
  code:picked.code,
  source:picked.source||'HSR 2021',
  isNs:!!picked.isNs,
  desc:picked.desc||'',
  unit:picked.unit||'Unit',
  rates:picked.rates?JSON.parse(JSON.stringify(picked.rates)):{'NS Rate':+picked.rate||0},
  rateType:picked.rateType||(picked.isNs?'NS Rate':'Through Rate'),
  baseRate:+(picked.baseRate??picked.rate??0),
  factor:+(picked.factor??1),
  premPct:+(picked.premPct??0),
  rate:+(picked.rate||0),
  date:picked.date||'',
  unitSys:curProj()?.estimate?.defaultUnitSys||PREFS.deUnit||'metric',
  meas:[]
 };
}
function pickCodeAcItem(inp, picked){
 const p=curProj(); if(!p||!inp||!picked) return;
 closeCodeAcDrop();
 const item=buildAcItemObj(picked);
 if(!item.isNs && typeof fetchItemBreakup==='function') fetchItemBreakup(item);
 if(inp.id==='flashCodeInput'){
  const data=typeof getFlashCtxData==='function'?getFlashCtxData(p):null;
  if(!data) return;
  item.unitSys=estFlashUnitSys||PREFS.deUnit||'metric';
  item.meas=[{desc:'',no:1,l:'',b:'',h:'',direct:''}];
  if(data.ctx==='est'){
   data.sc.items.push(item);
   estFlashItemId=item.id;
   flashFlushSave();
   const ev=calcEst(p); setKpiAmt('estKpiHsr',ev.hsr); setKpiAmt('estKpiNs',ev.ns); setKpiAmt('estKpiGrand',ev.grand);
  } else {
   const tgt=getBillDefaultTarget(p,data.allItems);
   const newRow={
    id:makeBillItemId(data.ctx==='dnit'?'di_':(data.ctx==='variation'?'vi_':'bi_')),
    dnitId:data.ctx==='bill'?null:undefined,code:item.code||'NS',isNs:!!item.isNs,desc:item.desc,unit:item.unit,
    unitSys:item.unitSys,rates:item.rates?JSON.parse(JSON.stringify(item.rates)):undefined,
    dnitQty:0,prevQty:0,propQty:0,rate:item.rate||0,rateType:item.isNs?'NS Rate':(item.rateType||'Through Rate'),
    rateLocked:false,rateSource:item.source||'HSR 2021',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:item.meas
   };
   data.allItems.push(newRow);
   estFlashItemId=newRow.id;
   if(data.ctx==='bill') maybeAutoSyncDraftVariation(p,p.bill);
   flashFlushSave();
  }
  inp.value='';
  renderEstFlashMode('row0');
  toast(`Added ${item.code} — enter measurements`);
  return;
 }
 if(inp.dataset?.newitem!==undefined){
  const [mi,si]=inp.dataset.newitem.split(',').map(Number);
  if(!p.estimate.components[mi]?.subs?.[si]) return;
  p.estimate.components[mi].subs[si].items.push(item);
  inp.value='';
  pendingNewItemFocus={mi,si};
  renderAll(); toast(`Added ${item.code}`);
  setTimeout(()=>{const nxt=document.querySelector(`[data-newitem="${mi},${si}"]`);if(nxt){nxt.focus();nxt.scrollIntoView({block:'nearest'});}pendingNewItemFocus=null;},80);
  return;
 }
 if(inp.dataset?.billnewitem!==undefined){
  const mode=inp.dataset.billnewitem;
  const arr=mode==='dnit'?p.dnit.items:(mode==='variation'?p.variations?.[p.activeVarIdx||0]?.items:p.bill.items);
  const tgt=getBillDefaultTarget(p,arr);
  const newRow={id:makeBillItemId(mode==='dnit'?'di_':(mode==='variation'?'vi_':'bi_')),dnitId:mode==='bill'?null:undefined,code:item.code||'NS',isNs:!!item.isNs,desc:item.desc,unit:item.unit,unitSys:item.unitSys||'metric',rates:item.rates?JSON.parse(JSON.stringify(item.rates)):undefined,dnitQty:0,prevQty:0,propQty:0,rate:item.rate||0,rateType:item.isNs?'NS Rate':(item.rateType||'Through Rate'),rateLocked:false,rateSource:item.source||'HSR 2021',pctPayable:100,component:tgt.mc,subWork:tgt.sc,remarks:'',meas:[]};
  if(mode==='dnit') p.dnit.items.push(newRow);
  else if(mode==='variation'&&p.variations?.[p.activeVarIdx||0]) p.variations[p.activeVarIdx||0].items.push(newRow);
  else { p.bill.items.push(newRow); maybeAutoSyncDraftVariation(p,p.bill); }
  const hiddenByFilt=(billFilter==='pos'||billFilter==='over'||billFilter==='extra'||billFilter==='changed'||billFilter==='inc'||billFilter==='dec'||billFilter==='new');
  if(hiddenByFilt) billFilter='all';
  inp.value='';
  pendingBillNewItemFocus=true;
  saveProjectsLocal(); renderAll(); toast(hiddenByFilt?`Added ${newRow.code} (cleared active filter to show it)`:`Added ${newRow.code}`);
 }
}
async function runCodeAcSearch(inp){
 const q=String(inp.value||'').trim();
 const isPartialCode=/^\d{1,2}\./.test(q)||/^\d{1,2}\.\d/.test(q);
 const isNsPref=/^p?ns/i.test(q);
 if(!q || (!isPartialCode && !isNsPref && q.length<3)){ closeCodeAcDrop(); return; }
 _cmAcInput=inp; _cmAcLastQ=q;
 const dd=ensureCodeAcDrop();
 posCodeAcDrop(inp);
 dd.innerHTML='<div class="tgs-state" style="padding:12px;"><span class="material-icons tgs-spin">progress_activity</span> Looking up matches...</div>';
 const analysis=window.CM_SEARCH?window.CM_SEARCH.analyzeQuery(q):null;
 const [hsrPayload,nsRows]=await Promise.all([
  (!isNsPref && window.CM_SEARCH && sbClient)?window.CM_SEARCH.searchHsrSmart(sbClient,{query:q,page:1,pageSize:12,maxPages:1}).catch(()=>({rows:[]})):Promise.resolve({rows:[]}),
  (isNsPref || !isPartialCode)?(typeof searchNsDatabase==='function'?searchNsDatabase(q).catch(()=>[]):Promise.resolve([])):Promise.resolve([])
 ]);
 if(_cmAcLastQ!==q || _cmAcInput!==inp) return;
 const seen=new Set();
 const hsrItems=(hsrPayload?.rows||[]).filter(x=>{const k=String(x.item_no||'');if(!k||seen.has(k))return false;seen.add(k);return true;}).slice(0,7).map(x=>{
  const rates=extractHsrRates(x), tmp={code:x.item_no,rates,isNs:false};
  const rt=pickDefaultRateType(tmp), br=rates[rt]??getHsrRate(x), fac=parseHsrNum(x.factor_instr)||1, prm=parseHsrNum(x.premium_pct)||0;
  return {kind:'hsr',code:x.item_no,chapter:x.chapter,source:x.source||'HSR 2021',isNs:false,desc:x.description||'',unit:x.unit||'Unit',rates,rateType:rt,baseRate:br,factor:fac,premPct:prm,rate:calcFinalRate({baseRate:br,factor:fac,premPct:prm}),raw:x};
 });
 const nsItems=(nsRows||[]).slice(0,isNsPref?6:2).map(x=>({
  kind:'ns',code:x.item_no||'NS',source:x.source||'NS Rate',isNs:true,desc:x.description||'',unit:x.unit||'Unit',rates:{'NS Rate':+x.rate||0},rateType:'NS Rate',baseRate:+x.rate||0,factor:1,premPct:0,rate:+x.rate||0,date:x.date||'',raw:x
 }));
 _cmAcItems=[...hsrItems,...nsItems];
 _cmAcKbIdx=_cmAcItems.length?0:-1;
 if(!_cmAcItems.length){
  dd.innerHTML=`<div class="tgs-state" style="padding:12px;">No matches for "<b>${esc(q)}</b>"</div>`;
  return;
 }
 const hlTerms=analysis?.allHighlightTerms||[];
 dd.innerHTML=`<div class="tgs-scroll">`+_cmAcItems.map((it,i)=>{
  const snip=window.CM_SEARCH?window.CM_SEARCH.formatSmartSnippet(it.desc,analysis,132):(it.desc||'').slice(0,130);
  const badge=it.isNs?'pill-amber':'pill-blue';
  return `<div role="option" tabindex="-1" aria-selected="${i===_cmAcKbIdx?'true':'false'}" class="tgs-row ${i===_cmAcKbIdx?'is-kb':''}" data-acidx="${i}">
   <div class="tgs-row-main">
    <div class="tgs-row-top"><span class="pill ${badge}" style="font-size:10px;padding:1px 6px;">${hlText(it.code,hlTerms)}</span><span class="mu" style="font-size:10px;">${esc(it.source)}</span></div>
    <div class="tgs-row-desc">${hlText(snip,hlTerms)}</div>
   </div>
   <div class="tgs-row-right">
    <div class="mono tgs-rate">₹${f2(it.rate)}</div>
    <div class="mu" style="font-size:10px;">/${esc(it.unit||'unit')}</div>
    <div class="tgs-act-row">
     <button type="button" class="tgs-peek-btn" data-acpeek="${i}" title="Quick Inspect: Full spec &amp; breakup" aria-label="Inspect ${esc(it.code)}"><span class="material-icons">visibility</span></button>
     <span class="tgs-add-btn">Add</span>
    </div>
   </div>
  </div>`;
 }).join('')+`</div><div class="tgs-foot"><span class="tgs-foot-hint">↑↓ pick · Enter add · Esc close</span></div>`;
 posCodeAcDrop(inp);
}
document.addEventListener('input',e=>{
 if(!isCodeAcTarget(e.target)) return;
 const inp=e.target;
 clearTimeout(_cmAcTimer);
 _cmAcTimer=setTimeout(()=>runCodeAcSearch(inp),180);
});
document.addEventListener('blur',e=>{
 if(isCodeAcTarget(e.target)) setTimeout(()=>{ if(_cmAcInput===e.target) closeCodeAcDrop(); },160);
},true);
document.addEventListener('keydown',async e=>{
 if(isCodeAcTarget(e.target) && _cmAcDrop?.classList.contains('open') && _cmAcItems.length){
  if(e.key==='ArrowDown'){ e.preventDefault(); e.stopPropagation(); _cmAcKbIdx=(_cmAcKbIdx+1)%_cmAcItems.length; syncCodeAcHighlight(); return; }
  if(e.key==='ArrowUp'){ e.preventDefault(); e.stopPropagation(); _cmAcKbIdx=(_cmAcKbIdx-1+_cmAcItems.length)%_cmAcItems.length; syncCodeAcHighlight(); return; }
  if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); closeCodeAcDrop(); return; }
  if(isEnterEvent(e) && _cmAcKbIdx>=0 && _cmAcItems[_cmAcKbIdx]){
   e.preventDefault(); e.stopPropagation();
   pickCodeAcItem(e.target, _cmAcItems[_cmAcKbIdx]);
   return;
  }
 }
 if(!isEnterEvent(e))return;
 const t=e.target, p=curProj(); if(!p)return;
 if(t.dataset.quickqty!==undefined){e.preventDefault();t.blur();return;}
 if(t.dataset.newitem!==undefined){e.preventDefault();closeCodeAcDrop();await handleEstNewItemSubmit(t);}
 else if(t.dataset.itemcode!==undefined){e.preventDefault();await handleEstItemCodeSubmit(t);}
 else if(t.dataset.billnewitem!==undefined){e.preventDefault();closeCodeAcDrop();await handleBillNewItemSubmit(t);}
});
$('billTitleInput').oninput=()=>{const p=curProj();p.bill.title=$('billTitleInput').value;const ab=$('billTabsBar')?.querySelector('button.on[data-bidx] .tab-lbl');if(ab)ab.textContent=p.bill.title||'Bill';};
$('billTenderPct').oninput=()=>{const raw=$('billTenderPct').value;curProj().bill.tenderPct=(raw===''||raw==='-')?0:(Number.isFinite(+raw)?+raw:0);updateBillComputedOnly();};
$('billDateInput').oninput=()=>{curProj().bill.date=$('billDateInput').value;saveProjectsLocal();};
$('billModeSelect')?.addEventListener('change',()=>{const p=curProj();if(!p)return;p.bill.billMode=($('billModeSelect').value==='cumulative')?'cumulative':'incremental';saveProjectsLocal();renderBill();toast(`Bill mode switched to ${p.bill.billMode}`);});
$('dnitTenderId')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.tenderId=$('dnitTenderId').value;saveProjectsLocal();}});
$('dnitAgency')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.agency=$('dnitAgency').value;saveProjectsLocal();}});
$('dnitTenderPct')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){const raw=$('dnitTenderPct').value;p.dnit.tenderPct=(raw===''||raw==='-')?0:(Number.isFinite(+raw)?+raw:0);updateBillComputedOnly();}});
$('dnitDateInput')?.addEventListener('input',()=>{const p=curProj();if(p?.dnit){p.dnit.date=$('dnitDateInput').value;saveProjectsLocal();}});
$('varTitleInput')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.title=$('varTitleInput').value;const ab=$('billTabsBar')?.querySelector('button.on[data-vidx] .tab-lbl');if(ab)ab.textContent=(v.title||'Variation')+(v.appliedToDnit?' ✓':'');saveProjectsLocal();}});
$('varAllotmentInput')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.allotmentNo=$('varAllotmentInput').value;saveProjectsLocal();}});
$('varTenderPct')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){const raw=$('varTenderPct').value;v.tenderPct=(raw===''||raw==='-')?0:(Number.isFinite(+raw)?+raw:0);updateBillComputedOnly();}});
$('varDateInput')?.addEventListener('input',()=>{const p=curProj(),v=p?.variations?.[p.activeVarIdx||0];if(v){v.date=$('varDateInput').value;saveProjectsLocal();}});

// Cloud & Unified Auth Gate Init
let sbClient=null, sbSession=null, sbUserProfile=null;
const ADMIN_EMAILS=['civilmateindia@gmail.com'];
window.cmTargetOrigin=()=>((window.location.origin&&window.location.origin!=='null')?window.location.origin:'*');
window.isCurrentUserAdmin=()=>!!(sbSession?.user?.email&&ADMIN_EMAILS.includes(String(sbSession.user.email).toLowerCase().trim()));
function setAuthGateView(mode){
 const ov=$('authGateOverlay'); if(!ov)return;
 if(!mode){
  if(ov.classList.contains('open')){
   ov.classList.add('exiting');
   setTimeout(()=>{ov.classList.remove('open','exiting');},320);
  }
  initAppHistory();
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
window.applyProfileRankRing=()=>{
 const btn=$('topProfileBtn'), ddBadge=$('ddProfRankBadge');
 const info=window.USER_LEADERBOARD_RANK;
 if(!btn) return;
 btn.classList.remove('has-lb-rank','is-rank-1','is-rank-2','is-rank-3');
 btn.querySelectorAll('.prof-rank-pip,.prof-rank-spark').forEach(x=>x.remove());
 if(ddBadge) ddBadge.style.display='none';
 if(!info||!info.rank||info.rank>3){
  btn.title='Account, Settings & Admin';
  return;
 }
 btn.classList.add('has-lb-rank',`is-rank-${info.rank}`);
 const tierLbl=info.tier.charAt(0).toUpperCase()+info.tier.slice(1);
 btn.title=`Leaderboard #${info.rank} (${tierLbl}${info.score?` · Score ${info.score}`:''}) — Account, Settings & Admin`;
 const pip=document.createElement('span');
 pip.className='prof-rank-pip';
 pip.textContent=`#${info.rank}`;
 btn.appendChild(pip);
 const spark=document.createElement('span');
 spark.className='prof-rank-spark';
 spark.setAttribute('aria-hidden','true');
 spark.textContent='✦';
 btn.appendChild(spark);
 if(ddBadge){
  ddBadge.className=`prof-dd-rank is-rank-${info.rank}`;
  ddBadge.textContent=`#${info.rank} ${tierLbl}`;
  ddBadge.style.display='inline-flex';
 }
};
function syncTopProfileUI(){
 const u=sbSession?.user, meta=u?.user_metadata||{}, email=(u?.email||'').toLowerCase().trim();
 const isAdmin=ADMIN_EMAILS.includes(email);
 const name=(PREFS.firstName||PREFS.lastName)?`${PREFS.firstName||''} ${PREFS.lastName||''}`.trim():(meta.full_name||meta.name||(email?email.split('@')[0]:'Guest Engineer'));
 const avatar=meta.avatar_url||meta.picture||'';
 const init=name.split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase()||'CE';
 if($('topProfileBtn')) $('topProfileBtn').innerHTML=safeHttpUrl(avatar)?`<img src="${esc(safeHttpUrl(avatar))}" alt="Profile">`:esc(init);
 window.applyProfileRankRing();
 if(sbSession?.user&&typeof window.refreshMyLeaderboardRank==='function') window.refreshMyLeaderboardRank(false);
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
 const intApproved=typeof window.isSheetsAddonApproved==='function'?window.isSheetsAddonApproved():false;
 if($('ddIntegrationsLbl')) $('ddIntegrationsLbl').textContent=intApproved?'Extensions & Sheets Add-On':'CivilMate Extensions for HEWP';
 if(ACTIVE_VIEW==='integrations'){
  if($('topTitle')) $('topTitle').textContent=intApproved?'Sheets Add-On & Extensions':'CivilMate Extensions for HEWP';
  if(typeof window.renderIntegrations==='function') window.renderIntegrations();
 }
}
async function ensureUserProfile(user){
 if(!sbClient||!user)return null;
 const email=(user.email||'').toLowerCase().trim();
 try{
  const {data:existing}=await sbClient.from('user_profiles').select('*').eq('id',user.id).maybeSingle();
  if(existing) return existing;
  const displayName=user.user_metadata?.full_name||user.user_metadata?.name||(email?email.split('@')[0]:'Engineer');
  const {data:inserted}=await sbClient.from('user_profiles').insert([{id:user.id,email,full_name:displayName,status:ADMIN_EMAILS.includes(email)?'approved':'waitlisted',subscription_tier:'free'}]).select().maybeSingle();
  return inserted||null;
 }catch(_){return null;}
}
let _authRefreshPromise=null, LOADING_USER_ID=null;
function refreshAuthSession(){
 if(!sbClient) return Promise.resolve();
 if(_authRefreshPromise) return _authRefreshPromise;
 _authRefreshPromise=(async()=>{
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
   if(!ADMIN_EMAILS.includes(sbSession.user.email.toLowerCase()) && (st==='blocked'||st==='blacklisted'||acctSt==='blocked'||acctSt==='blacklisted')){
    $('gateBlockedReason').innerHTML=`<strong>Account:</strong> ${esc(sbSession.user.email)}<br><strong>Reason:</strong> ${esc(sbUserProfile?.block_reason||'Suspended by administrator')}`;
    setAuthGateView('blocked'); syncTopProfileUI(); return;
   }
   if(LOADED_USER_ID!==u.id && LOADING_USER_ID!==u.id){
    await loadUserCloudData(u);
   }
   const onObActive=$('authGateOverlay')?.classList.contains('open') && $('authGateOnboarding')?.style.display==='block';
   const isNew=!!sbUserProfile && !sbUserProfile.phone && !sbUserProfile.department && !PREFS.phone && !PREFS.dept && !localStorage.getItem('cm_onboarded_'+sbSession.user.id);
   if(onObActive){
    // Keep active onboarding flow open until user finishes and clicks Launch My Dashboard
   } else if(isNew && !ADMIN_EMAILS.includes(sbSession.user.email.toLowerCase())){
    openOnboardingTour();
   } else {
    setAuthGateView(null);
   }
   const cp=curProj(); if(cp) cp.estimate.components.forEach(mc=>mc.subs.forEach(sc=>sc.items.forEach(it=>fetchItemBreakup(it))));
   if(typeof refreshHewpBadge==='function') refreshHewpBadge();
   window.CM_GUARD?.syncVisualWatermark?.({email:u.email||'',id:u.id||'',isAdmin:ADMIN_EMAILS.includes(String(u.email||'').toLowerCase())});
   window.CM_GUARD?.initCatalogShield?.();
  } else {
   if(LOADED_USER_ID!==null){resetUserWorkspaceState();renderAll();}
   sbUserProfile=null;
   window.CM_GUARD?.syncVisualWatermark?.({email:'',id:'',isAdmin:false});
   window.CM_GUARD?.initCatalogShield?.();
   setAuthGateView('login');
  }
  syncTopProfileUI();
 }catch(_){if(!sbSession?.user)setAuthGateView('login');}
 finally{_authRefreshPromise=null;}
 })();
 return _authRefreshPromise;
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
 if(!sbClient){toast('Unable to connect. Please check your internet and refresh.');return;}
 const {error}=await sbClient.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.href.split('#')[0]}});
 if(error) showGateAlert('error','Google Sign-In Failed',esc(error.message),false);
};
async function handleGateEmailSubmit(e){
 if(e) e.preventDefault();
 if(!sbClient){toast('Unable to connect. Please check your internet and refresh.');return;}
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
  if(!isAuthGateBlocking()&&!CM_NAV_BOOTED) initAppHistory();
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
  try{await sbClient.from('user_profiles').update({full_name:(fn+' '+ln).trim(),status:req?'waitlisted':'none'}).eq('id',sbSession.user.id);}catch(_){}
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
let notifFilter='all', _lastNotifCount=0;
window.closeNotifMenu=()=>{
 $('topNotifMenu')?.classList.remove('open');
 $('topNotifBtn')?.classList.remove('is-open');
 $('topNotifBtn')?.setAttribute('aria-expanded','false');
};
window.renderTopNotifications=()=>{
 const btn=$('topNotifBtn'), badge=$('topNotifBadge'), ic=$('topNotifIcon'), body=$('topNotifBody'), cntPill=$('topNotifCountPill'), updEl=$('topNotifUpdated');
 if(!btn||!badge||!body) return;
 const items=[];
 // 1. Project Alerts
 (PROJECTS||[]).forEach(p=>{
  const iss=getProjectIssues(p);
  if(!iss||!iss.totalCount) return;
  const badges=[];
  if(iss.estZeroQty.length) badges.push(`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">${iss.estZeroQty.length} unmeasured</span>`);
  if(iss.estZeroRate.length) badges.push(`<span class="pill pill-red" style="font-size:10px;padding:1px 6px;">${iss.estZeroRate.length} ₹0 rate</span>`);
  if(iss.eiUnlinked.length) badges.push(`<span class="pill pill-blue" style="font-size:10px;padding:1px 6px;">${iss.eiUnlinked.length} unlinked EI</span>`);
  if(iss.rceTotalCount) badges.push(`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">${iss.rceTotalCount} RCE alert${iss.rceTotalCount>1?'s':''}</span>`);
  if(iss.billOverDnit) badges.push(`<span class="pill pill-red" style="font-size:10px;padding:1px 6px;">${iss.billOverDnit} over-DNIT</span>`);
  if(iss.billExtraItems) badges.push(`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">${iss.billExtraItems} extra (non-DNIT)</span>`);
  if(!iss.billOverDnit&&!iss.billExtraItems&&iss.billZeroQty) badges.push(`<span class="pill pill-amber" style="font-size:10px;padding:1px 6px;">${iss.billZeroQty} bill 0-qty</span>`);
  const crit=!!(iss.billOverDnit||iss.estZeroRate.length);
  const fixStage=iss.estTotalCount?'estimate':(iss.rceTotalCount?'rce':'bill');
  items.push({
   cat:'projects', sev:crit?'critical':'warn',
   icon:crit?'error_outline':'warning_amber',
   icBg:crit?'#fee2e2':'#fef3c7', icCol:crit?'#b91c1c':'#b45309',
   title:p.meta?.work||'Untitled Project',
   sub:`${iss.totalCount} issue${iss.totalCount>1?'s':''} detected in ${fixStage==='rce'?'Rough Cost (PAR)':(fixStage==='bill'?'Bills':'Detailed Estimate')}`,
   badges:badges.join(''),
   cta:'Review & Fix →',
   onclick:`window.closeNotifMenu();if('${fixStage}'==='estimate'&&${iss.estZeroQty.length>0}){estZeroOnly=true;}openProjectStage('${esc(p.id)}','${fixStage}')`
  });
 });
 // 2. Sync / Offline Alert
 const syncPill=$('globalSyncPill');
 if(!navigator.onLine||syncPill?.classList.contains('is-offline')){
  items.push({cat:'system',sev:'warn',icon:'cloud_off',icBg:'#fef3c7',icCol:'#92400e',title:'Offline Mode Active',sub:'Changes are saved locally and will sync when you reconnect.',badges:'',cta:'',onclick:''});
 } else if(syncPill?.classList.contains('is-error')){
  items.push({cat:'system',sev:'critical',icon:'sync_problem',icBg:'#fee2e2',icCol:'#b91c1c',title:'Cloud Sync Attention Needed',sub:'Last sync encountered an error. Tap to retry now.',badges:'',cta:'Sync Now',onclick:`window.closeNotifMenu();$('globalSyncPill')?.click();`});
 }
 // 3. HEWP Queue Expiring Notice
 const hCnt=+(window._hewpQueueCount||0);
 if(hCnt>0){
  items.push({cat:'system',sev:'info',icon:'cloud_upload',icBg:'#eff6ff',icCol:'#1d4ed8',title:`${hCnt} Export${hCnt>1?'s':''} Ready for HEWP`,sub:'Queued Estimates/Bills auto-delete after 3 days from generation.',badges:'',cta:'Open Queue →',onclick:`window.closeNotifMenu();switchView('hewp');`});
 }
 // 4. Admin Alerts (Waitlist / Open Feedback)
 if($('ddAdminSection')?.style.display!=='none'){
  const wlCnt=Array.isArray(window._admUsersCache)?window._admUsersCache.filter(u=>u.status==='waitlisted').length:0;
  const openFbCnt=Array.isArray(window._admFbsCache)?window._admFbsCache.filter(f=>(f.status||'open')==='open').length:0;
  if(wlCnt>0||openFbCnt>0){
   const parts=[];
   if(wlCnt>0) parts.push(`${wlCnt} waitlisted user${wlCnt>1?'s':''}`);
   if(openFbCnt>0) parts.push(`${openFbCnt} open feedback`);
   items.push({cat:'system',sev:'info',icon:'admin_panel_settings',icBg:'#eef2ff',icCol:'#4338ca',title:'Admin Action Pending',sub:parts.join(' • '),badges:'',cta:'Open Admin →',onclick:`window.closeNotifMenu();switchView('admin');`});
  }
 }
 const total=items.length, hasCrit=items.some(x=>x.sev==='critical');
 btn.classList.toggle('has-alerts',total>0&&!hasCrit);
 btn.classList.toggle('has-critical',hasCrit);
 if(ic) ic.textContent=total>0?'notifications_active':'notifications_none';
 if(cntPill) cntPill.textContent=total;
 if(total>0){
  badge.style.display='inline-block';
  badge.textContent=total>99?'99+':String(total);
  badge.classList.toggle('is-critical',hasCrit);
  if(total>_lastNotifCount){
   btn.classList.remove('is-ringing'); void btn.offsetWidth; btn.classList.add('is-ringing');
  }
 } else {
  badge.style.display='none';
  badge.classList.remove('is-critical');
 }
 _lastNotifCount=total;
 const vis=notifFilter==='all'?items:items.filter(x=>x.cat===notifFilter);
 if(!vis.length){
  body.innerHTML=`<div style="text-align:center;padding:24px 14px;color:var(--subtext);">
   <span class="material-icons" style="font-size:32px;color:var(--success);margin-bottom:6px;display:block;">check_circle</span>
   <div style="font-weight:700;font-size:13px;color:var(--text);">You're all caught up!</div>
   <div style="font-size:11.5px;margin-top:3px;">${notifFilter==='all'?'No project alerts, sync errors, or pending items right now.':`No ${notifFilter} notifications right now.`}</div>
  </div>`;
 } else {
  body.innerHTML=vis.map(it=>`<div class="notif-item ${it.sev==='critical'?'is-critical':(it.sev==='warn'?'is-warn':'')}">
   <div class="notif-item-ic" style="background:${it.icBg};color:${it.icCol};"><span class="material-icons">${it.icon}</span></div>
   <div class="notif-item-main">
    <div class="notif-item-title" title="${esc(it.title)}">${esc(it.title)}</div>
    <div class="notif-item-sub">${esc(it.sub)}</div>
    ${it.badges?`<div class="notif-item-badges">${it.badges}</div>`:''}
   </div>
   ${it.cta?`<button type="button" class="btn btn-soft btn-sm" style="padding:4px 8px;font-size:11px;align-self:center;flex-shrink:0;" onclick="${it.onclick}">${it.cta}</button>`:''}
  </div>`).join('');
 }
 if(updEl) updEl.textContent=new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
};
$('topNotifBtn')?.addEventListener('click',e=>{
 e.stopPropagation();
 closeProfMenu();
 window.closeThemeMenu?.();
 const m=$('topNotifMenu'), b=$('topNotifBtn'); if(!m||!b) return;
 const open=m.classList.toggle('open');
 b.classList.toggle('is-open',open);
 b.setAttribute('aria-expanded',open?'true':'false');
 if(open) window.renderTopNotifications();
});
$('topNotifFilters')?.addEventListener('click',e=>{
 const ch=e.target.closest('[data-nf]'); if(!ch) return;
 notifFilter=ch.dataset.nf;
 $('topNotifFilters').querySelectorAll('.notif-chip').forEach(x=>x.classList.toggle('on',x===ch));
 window.renderTopNotifications();
});
$('topProfileBtn').onclick=e=>{e.stopPropagation();closeNotifMenu();window.closeThemeMenu?.();$('topProfileMenu').classList.toggle('open');};
window.closeProfMenu=()=>{$('topProfileMenu')?.classList.remove('open');};
document.addEventListener('click',e=>{
 if(!e.target.closest('.prof-menu-wrap')) closeProfMenu();
 if(!e.target.closest('#topNotifWrap')) closeNotifMenu();
 if(!e.target.closest('#topThemeWrap')) window.closeThemeMenu?.();
});
$('ddSignOutBtn').onclick=async()=>{
 closeProfMenu();
 if(sbSession?.user){resetUserWorkspaceState();if(sbClient)await sbClient.auth.signOut();sessionStorage.removeItem('cm_guest_mode');await refreshAuthSession();renderAll();toast('Signed out');}
 else{sessionStorage.removeItem('cm_guest_mode');setAuthGateView('login');}
};
// (authPill removed from topbar — account status & sign out live in top-right profile menu)
$('btnLoginSubmit').onclick=async()=>{
 if(!sbClient){toast('Unable to connect. Please check your internet and refresh.');return;}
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
// Per-Project Dirty-Diff Tracking & Undo/Redo History Engine (max 50 steps/project, 750ms typing coalescing)
const MAX_UNDO_STEPS=50, UNDO_COALESCE_MS=750;
let LAST_LOCAL_SNAPS=new Map(), LAST_SYNCED_SNAPS=new Map(), DIRTY_PROJ_IDS=new Set(), LAST_SYNCED_PREFS_SNAP='';
let PROJ_UNDO_MAP=new Map(), PROJ_REDO_MAP=new Map(), LAST_LOCAL_ID_LIST='';
function getPrefsSyncSnap(){
 const uid=sbSession?.user?.id;
 let libs='{}'; try{libs=localStorage.getItem(uKey('cm_rate_libraries',uid))||'{}';}catch(_){}
 return JSON.stringify({p:PREFS,l:libs});
}
function clearProjectSyncAndHistory(){
 clearTimeout(cloudSyncTimer); cloudSyncTimer=null;
 LAST_LOCAL_SNAPS=new Map(); LAST_SYNCED_SNAPS=new Map(); DIRTY_PROJ_IDS=new Set(); LAST_SYNCED_PREFS_SNAP=''; LAST_LOCAL_ID_LIST='';
 PROJ_UNDO_MAP=new Map(); PROJ_REDO_MAP=new Map();
 if(typeof syncUndoRedoUI==='function') syncUndoRedoUI();
}
function seedProjectSyncBaselines(opts={}){
 clearTimeout(cloudSyncTimer); cloudSyncTimer=null;
 LAST_LOCAL_SNAPS=new Map(); LAST_SYNCED_SNAPS=new Map(); DIRTY_PROJ_IDS=new Set();
 PROJECTS.forEach(p=>{
  if(!p||!p.id) return;
  const s=JSON.stringify(p);
  LAST_LOCAL_SNAPS.set(p.id,s);
  LAST_SYNCED_SNAPS.set(p.id,s);
 });
 LAST_LOCAL_ID_LIST=PROJECTS.map(p=>p.id).join('|');
 LAST_SYNCED_PREFS_SNAP=getPrefsSyncSnap();
 if(opts.resetHistory){PROJ_UNDO_MAP=new Map();PROJ_REDO_MAP=new Map();}
 if(typeof syncUndoRedoUI==='function') syncUndoRedoUI();
}
function recordProjectUndo(projId, prevSnap){
 if(!projId||!prevSnap) return;
 let uStack=PROJ_UNDO_MAP.get(projId);
 if(!uStack){uStack=[];PROJ_UNDO_MAP.set(projId,uStack);}
 const now=Date.now();
 const mmOpen=!!$('measModal')?.classList.contains('open');
 const ctxKey=`${ACTIVE_VIEW}|${mmOpen?'mm':''}`;
 const top=uStack[uStack.length-1];
 if(top && top.ctx===ctxKey && (now-top.ts)<UNDO_COALESCE_MS){
  top.ts=now;
 } else {
  uStack.push({snap:prevSnap,ts:now,ctx:ctxKey});
  if(uStack.length>MAX_UNDO_STEPS) uStack.shift();
 }
 PROJ_REDO_MAP.set(projId,[]);
 syncUndoRedoUI();
}
function syncUndoRedoUI(){
 const cp=curProj();
 const uLen=cp?(PROJ_UNDO_MAP.get(cp.id)?.length||0):0;
 const rLen=cp?(PROJ_REDO_MAP.get(cp.id)?.length||0):0;
 const uTitle=uLen?`Undo (${uLen} step${uLen===1?'':'s'}) — Ctrl+Z`:'Nothing to undo (Ctrl+Z)';
 const rTitle=rLen?`Redo (${rLen} step${rLen===1?'':'s'}) — Ctrl+Y`:'Nothing to redo (Ctrl+Y)';
 ['btnProjUndo','btnMmUndo'].forEach(id=>{const b=$(id);if(b){b.disabled=!uLen;b.title=uTitle;}});
 ['btnProjRedo','btnMmRedo'].forEach(id=>{const b=$(id);if(b){b.disabled=!rLen;b.title=rTitle;}});
}
window.syncUndoRedoUI=syncUndoRedoUI;
function applyProjectSnapshot(projId, targetSnap, label){
 const idx=PROJECTS.findIndex(x=>x.id===projId); if(idx<0) return false;
 let parsed=null; try{parsed=JSON.parse(targetSnap);}catch(_){return false;}
 PROJECTS[idx]=parsed;
 if(ACTIVE_ID!==projId) ACTIVE_ID=projId;
 saveProjectsLocal({skipHistory:true});
 const mmWasOpen=!!$('measModal')?.classList.contains('open') && !!mmTarget;
 const savedMm=mmWasOpen?{...mmTarget}:null;
 renderAll({save:false});
 if(savedMm){
  try{
   const p=PROJECTS[idx];
   const ok=savedMm.kind==='rce_ei'
    ?!!p.rce?.items?.[savedMm.mi]
    :(savedMm.kind==='est'?!!p.estimate?.components?.[savedMm.mi]?.subs?.[savedMm.si]?.items?.[savedMm.ii]
    :(savedMm.kind==='rce'?!!p.rce?.items?.[savedMm.ii]
    :(savedMm.kind==='dnit'?!!p.dnit?.items?.[savedMm.ii]
    :(savedMm.kind==='var'?!!p.variations?.[p.activeVarIdx||0]?.items?.[savedMm.ii]
    :!!p.bill?.items?.[savedMm.ii]))));
   if(ok) openMeasModal(savedMm.kind,savedMm.mi,savedMm.si,savedMm.ii);
   else $('measModal')?.classList.remove('open');
  }catch(_){$('measModal')?.classList.remove('open');}
 }
 syncUndoRedoUI();
 toast(label);
 return true;
}
window.undoProject=()=>{
 const cp=curProj(); if(!cp) return;
 const uStack=PROJ_UNDO_MAP.get(cp.id); if(!uStack||!uStack.length) return;
 const entry=uStack.pop();
 const curSnap=JSON.stringify(cp);
 let rStack=PROJ_REDO_MAP.get(cp.id); if(!rStack){rStack=[];PROJ_REDO_MAP.set(cp.id,rStack);}
 rStack.push({snap:curSnap,ts:Date.now(),ctx:entry.ctx});
 if(rStack.length>MAX_UNDO_STEPS) rStack.shift();
 applyProjectSnapshot(cp.id,entry.snap,`Undone${uStack.length?` (${uStack.length} left)`:''}`);
};
window.redoProject=()=>{
 const cp=curProj(); if(!cp) return;
 const rStack=PROJ_REDO_MAP.get(cp.id); if(!rStack||!rStack.length) return;
 const entry=rStack.pop();
 const curSnap=JSON.stringify(cp);
 let uStack=PROJ_UNDO_MAP.get(cp.id); if(!uStack){uStack=[];PROJ_UNDO_MAP.set(cp.id,uStack);}
 uStack.push({snap:curSnap,ts:Date.now(),ctx:entry.ctx});
 if(uStack.length>MAX_UNDO_STEPS) uStack.shift();
 applyProjectSnapshot(cp.id,entry.snap,`Redone${rStack.length?` (${rStack.length} left)`:''}`);
};
document.addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey) return;
 const k=(e.key||'').toLowerCase();
 const isUndo=(k==='z'&&!e.shiftKey);
 const isRedo=(k==='y'||(k==='z'&&e.shiftKey));
 if(!isUndo&&!isRedo) return;
 const ae=document.activeElement;
 if(ae && ae.closest('#authGateOverlay')) return;
 if(ae && (ae.tagName==='TEXTAREA'||ae.isContentEditable||(ae.tagName==='INPUT'&&!/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(ae.type||'text')))) return;
 if(ae && ae.matches('#dashGlobalSearch,#estSearch,#projSearchInput,#docsSearch,#libQuery,#mpSearchInput,.ss-search,.flash-list-search')) return;
 const mmOpen=!!$('measModal')?.classList.contains('open');
 const reOpen=!!$('rateEditModal')?.classList.contains('open');
 if(!isProjectStageView(ACTIVE_VIEW)&&!mmOpen&&!reOpen) return;
 const cp=curProj(); if(!cp) return;
 const uLen=PROJ_UNDO_MAP.get(cp.id)?.length||0;
 const rLen=PROJ_REDO_MAP.get(cp.id)?.length||0;
 if(isUndo&&uLen>0){e.preventDefault();window.undoProject();}
 else if(isRedo&&rLen>0){e.preventDefault();window.redoProject();}
});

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
 let tHover='';
 if(state==='synced'&&LAST_CLOUD_SYNC_TS){
  const tStr=new Date(LAST_CLOUD_SYNC_TS).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
  tm.textContent='';
  tHover=` · ${tStr}`;
 } else {
  tm.textContent='';
 }
 pill.title=(detail||cfg.text)+tHover+' — Click to sync now';
 if(typeof window.renderTopNotifications==='function'&&(state==='offline'||state==='error'||state==='synced')) window.renderTopNotifications();
};
window.addEventListener('offline',()=>setGlobalSyncStatus('offline','Offline — changes saved locally'));
window.addEventListener('online',()=>{if(sbSession?.user?.email) syncProjectsToCloud(false); else setGlobalSyncStatus('offline','Sign in to sync');});

function saveProjectsLocal(opts={}){
 const uid=sbSession?.user?.id;
 if(!uid) return;
 // Compute per-project JSON snapshots & detect real edits vs no-op renders
 const curIds=PROJECTS.map(p=>p.id).join('|');
 const idsChanged=(curIds!==LAST_LOCAL_ID_LIST);
 const changedIds=[], newSnaps=new Map();
 PROJECTS.forEach(p=>{
  if(!p||!p.id) return;
  const s=JSON.stringify(p);
  newSnaps.set(p.id,s);
  const prev=LAST_LOCAL_SNAPS.get(p.id);
  if(prev===undefined || prev!==s){
   changedIds.push({id:p.id,prev,next:s});
  }
 });
 if(!opts.force && !idsChanged && changedIds.length===0){
  return; // Zero actual edits — never trigger fake Saving… / Cloud Sync!
 }
 if(!opts.skipHistory){
  const editTs=new Date().toISOString();
  changedIds.forEach(ch=>{
   if(ch.prev!==undefined){
    recordProjectUndo(ch.id,ch.prev);
    const pObj=PROJECTS.find(x=>x.id===ch.id);
    if(pObj){ pObj.updatedAt=editTs; if(!pObj.createdAt) pObj.createdAt=inferProjCreatedAt(pObj)||editTs; newSnaps.set(ch.id,JSON.stringify(pObj)); }
   }
  });
 }
 LAST_LOCAL_SNAPS=newSnaps;
 LAST_LOCAL_ID_LIST=curIds;
 // Maintain DIRTY_PROJ_IDS accurately (if user undoes back to synced state, clear dirty flag!)
 changedIds.forEach(ch=>{
  if(LAST_SYNCED_SNAPS.get(ch.id)===ch.next) DIRTY_PROJ_IDS.delete(ch.id);
  else DIRTY_PROJ_IDS.add(ch.id);
 });
 [...DIRTY_PROJ_IDS].forEach(id=>{if(!newSnaps.has(id))DIRTY_PROJ_IDS.delete(id);});
 try{
  localStorage.setItem(uKey('cm_projects_v1',uid),JSON.stringify(PROJECTS));
  localStorage.setItem(uKey('cm_projects_ts',uid),String(Date.now()));
 }catch(_){}
 const hasStructDelta=(LAST_SYNCED_SNAPS.size!==newSnaps.size)||[...newSnaps.keys()].some(id=>!LAST_SYNCED_SNAPS.has(id));
 const hasCloudDelta=DIRTY_PROJ_IDS.size>0||hasStructDelta;
 if(!hasCloudDelta && !opts.force){
  clearTimeout(cloudSyncTimer); cloudSyncTimer=null;
  setGlobalSyncStatus(navigator.onLine?'synced':'offline','All Projects synced to Cloud');
  return;
 }
 if(sbClient&&sbSession?.user?.email&&navigator.onLine){
  setGlobalSyncStatus('pending','Unsaved edits queued for cloud sync...');
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer=setTimeout(()=>syncProjectsToCloud(false),1500);
 } else {
  setGlobalSyncStatus('offline',!navigator.onLine?'Offline — changes saved locally':'Sign in to sync to Cloud');
 }
}
async function deleteProjectFromCloud(projId){
 LAST_LOCAL_SNAPS.delete(projId); LAST_SYNCED_SNAPS.delete(projId); DIRTY_PROJ_IDS.delete(projId);
 PROJ_UNDO_MAP.delete(projId); PROJ_REDO_MAP.delete(projId); syncUndoRedoUI();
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
let SYNC_IN_FLIGHT=false, SYNC_REQUEUE=false;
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
 if(SYNC_IN_FLIGHT){ SYNC_REQUEUE=true; return; }
 SYNC_IN_FLIGHT=true;
 try{
 const curSnaps=new Map();
 const dirtyProjects=[];
 PROJECTS.forEach(p=>{
  if(!p||!p.id) return;
  const s=JSON.stringify(p);
  curSnaps.set(p.id,s);
  if(DIRTY_PROJ_IDS.has(p.id) || LAST_SYNCED_SNAPS.get(p.id)!==s) dirtyProjects.push(p);
 });
 const curPrefsSnap=getPrefsSyncSnap();
 const prefsChanged=(curPrefsSnap!==LAST_SYNCED_PREFS_SNAP);
 if(!manual && dirtyProjects.length===0 && !prefsChanged){
  setGlobalSyncStatus('synced','All Projects synced to Cloud');
  return;
 }
 const targetProjects=(manual && dirtyProjects.length===0)?PROJECTS:dirtyProjects;
 setGlobalSyncStatus('syncing',targetProjects.length===1?`Syncing "${targetProjects[0].meta?.work||'Project'}" to Cloud...`:`Syncing ${targetProjects.length||'all'} project(s) to Cloud...`);
  const uid=sbSession.user.id, ts=Date.now(), nowIso=new Date(ts).toISOString();
  let usedTable=false, usedNormalized=false;
  if(uid && targetProjects.length){
   const rceRows=targetProjects.map(p=>({project_id:p.id,user_id:uid,data:p.rce||{},grand_total:+(calcRce(p).grand||0),updated_at:nowIso}));
   const estRows=targetProjects.map(p=>({project_id:p.id,user_id:uid,data:p.estimate||{},grand_total:+(calcEst(p).grand||0),updated_at:nowIso}));
   const billRows=targetProjects.map(p=>({project_id:p.id,user_id:uid,data:{bill:p.bill||{},bills:p.bills||null,activeBillIdx:p.activeBillIdx||0,dnit:p.dnit||null,variations:p.variations||[],activeVarIdx:p.activeVarIdx||0,activeBillTab:p.activeBillTab||'dnit'},net_total:+(calcBill(p).net||0),updated_at:nowIso}));
   const metaOnlyRows=targetProjects.map(p=>({id:p.id,user_id:uid,user_email:sbSession.user.email,work_name:p.meta?.work||'Untitled Work',data:{id:p.id,meta:p.meta},updated_at:nowIso}));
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
     const fullRows=targetProjects.map(p=>({id:p.id,user_id:uid,user_email:sbSession.user.email,work_name:p.meta?.work||'Untitled Work',data:p,updated_at:nowIso}));
     const {error:fbErr}=await sbClient.from('user_projects').upsert(fullRows,{onConflict:'user_id,id'});
     if(fbErr) throw fbErr;
    }
   }
  } else if(uid && !PROJECTS.length){
   const {error:tblErr}=await sbClient.from('user_projects').select('id').eq('user_id',uid).limit(1);
   if(!tblErr) usedTable=true;
  }
  if(prefsChanged || manual || !usedTable){
   let libs={}; try{libs=JSON.parse(localStorage.getItem(uKey('cm_rate_libraries',uid))||'{}');}catch(_){}
   PREFS={...PREFS,rateLibraries:libs,cloudProjects:usedTable?undefined:PROJECTS,cloudProjectsTs:ts};
   const {error}=await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});
   if(error) throw error;
   LAST_SYNCED_PREFS_SNAP=getPrefsSyncSnap();
  }
  targetProjects.forEach(p=>{
   const s=curSnaps.get(p.id);
   if(s!==undefined && JSON.stringify(p)===s){LAST_SYNCED_SNAPS.set(p.id,s);DIRTY_PROJ_IDS.delete(p.id);}
  });
  try{localStorage.setItem(uKey('cm_projects_ts',uid),String(ts));}catch(_){}
  LAST_CLOUD_SYNC_TS=ts;
  setGlobalSyncStatus('synced',usedNormalized?'Synced changed project(s) to Cloud':'All Projects synced to Cloud');
  if(manual) toast(usedNormalized?`Synced ${targetProjects.length} project(s) to Cloud!`:'All Project Folders synced to Cloud!');
 }catch(e){
  setGlobalSyncStatus('error',e?.message||'Cloud Sync failed');
  if(manual) toast('Cloud Sync failed: '+(e.message||'Try again'));
 }finally{
  SYNC_IN_FLIGHT=false;
  if(SYNC_REQUEUE){SYNC_REQUEUE=false;setTimeout(()=>syncProjectsToCloud(false),300);}
 }
}
if($('btnCloudSyncProj')) $('btnCloudSyncProj').onclick=()=>syncProjectsToCloud(true);
if($('globalSyncPill')) $('globalSyncPill').onclick=()=>syncProjectsToCloud(true);
async function loadUserCloudData(user){
 if(!sbClient||!user?.id) return;
 const uid=user.id;
 if(LOADING_USER_ID===uid) return;
 LOADING_USER_ID=uid;
 try{
 setGlobalSyncStatus('syncing','Loading Projects & Rates from Cloud...');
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
 let loadedFromTable=false, cloudLoadErr=null, prefsLoadedOk=false;
 try{
  const [pRes,rRes,eRes,bRes]=await Promise.all([
   sbClient.from('user_projects').select('id,work_name,data,updated_at').eq('user_id',uid).order('updated_at',{ascending:false}),
   sbClient.from('project_rce').select('project_id,data').eq('user_id',uid),
   sbClient.from('project_estimates').select('project_id,data').eq('user_id',uid),
   sbClient.from('project_bills').select('project_id,data').eq('user_id',uid)
  ]);
  if(pRes.error||rRes.error||eRes.error||bRes.error){
   cloudLoadErr=pRes.error||rRes.error||eRes.error||bRes.error;
  } else if(Array.isArray(pRes.data)){
   loadedFromTable=true;
   const rceMap=Object.fromEntries((Array.isArray(rRes.data)?rRes.data:[]).map(x=>[x.project_id,x.data]));
   const estMap=Object.fromEntries((Array.isArray(eRes.data)?eRes.data:[]).map(x=>[x.project_id,x.data]));
   const billMap=Object.fromEntries((Array.isArray(bRes.data)?bRes.data:[]).map(x=>[x.project_id,x.data]));
   PROJECTS=pRes.data.map(r=>{
    const base=r.data&&typeof r.data==='object'?{...r.data}:{id:r.id,meta:{work:r.work_name||'Untitled Work'}};
    base.id=base.id||r.id;
    base.updatedAt=r.updated_at||base.updatedAt||base.meta?.date||'';
    base.createdAt=inferProjCreatedAt(base)||r.updated_at||'';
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
   try{
    localStorage.setItem(uKey('cm_projects_v1',uid),JSON.stringify(PROJECTS));
    localStorage.setItem(uKey('cm_projects_ts',uid),String(Date.now()));
   }catch(_){}
  }
 }catch(e){cloudLoadErr=e;}
 try{
  const {data:rp,error:rpErr}=await sbClient.rpc('get_rce_preferences');
  if(!rpErr){
   prefsLoadedOk=true;
   if(rp&&typeof rp==='object'){
    PREFS={...DEFAULT_PREFS,...PREFS,...rp};
    try{localStorage.setItem(uKey('cm_prefs',uid),JSON.stringify(PREFS));}catch(_){}
    if(rp.rateLibraries&&typeof rp.rateLibraries==='object'){
     let localLibs={}; try{localLibs=JSON.parse(localStorage.getItem(uKey('cm_rate_libraries',uid))||'{}');}catch(_){}
     try{localStorage.setItem(uKey('cm_rate_libraries',uid),JSON.stringify({...rp.rateLibraries,...localLibs}));}catch(_){}
    }
    if(!loadedFromTable && !cloudLoadErr){
     const localTs=+(localStorage.getItem(uKey('cm_projects_ts',uid))||0), cloudTs=+(rp.cloudProjectsTs||0);
     if(Array.isArray(rp.cloudProjects) && (cloudTs>=localTs || !PROJECTS.length)){
      PROJECTS=rp.cloudProjects.filter(x=>x&&x.id!=='proj_demo_1');
      try{
       localStorage.setItem(uKey('cm_projects_v1',uid),JSON.stringify(PROJECTS));
       localStorage.setItem(uKey('cm_projects_ts',uid),String(cloudTs||Date.now()));
      }catch(_){}
     }
    }
    renderProfile();
   }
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
  try{localStorage.setItem(uKey('cm_prefs',uid),JSON.stringify(PREFS));}catch(_){}
  if(prefsLoadedOk) sbClient.rpc('save_rce_preferences',{p_prefs:PREFS}).catch(()=>{});
 }catch(_){}
 LAST_CLOUD_SYNC_TS=+(localStorage.getItem(uKey('cm_projects_ts',uid))||Date.now());
 seedProjectSyncBaselines({resetHistory:true});
 if(cloudLoadErr){
  setGlobalSyncStatus('error','Cloud load partial — showing saved device copy');
 } else {
  setGlobalSyncStatus(navigator.onLine?'synced':'offline',navigator.onLine?'All Projects & Office Settings synced with Cloud':'Offline — viewing locally cached Projects');
 }
 renderAll({save:false});
 }finally{
  if(LOADING_USER_ID===uid) LOADING_USER_ID=null;
 }
}
async function initCloud(){
 try{
  sbClient=typeof getCivilMateClient==='function'?getCivilMateClient():null;
  if(!sbClient){setAuthGateView('login');return;}
  await refreshAuthSession();
  if(!isAuthGateBlocking()&&!CM_NAV_BOOTED) initAppHistory();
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
 renderAll({save:false});
}
$('btnSaveProfile').onclick=async()=>{
 PREFS={...PREFS,orgType:$('pfOrgType')?.value||'Government',designation:$('pfDesignation')?.value||'',district:$('pfDistrict')?.value||'',block:$('pfBlock')?.value?.trim()||'',dept:$('pfDept').value,circle:$('pfCircle').value,division:$('pfDivision').value,subdiv:$('pfSubdiv').value,office:$('pfOffice').value,area:$('pfArea').value,rceGst:+$('pfRceGst').value||5.35,psz:$('pfPsz').value,sig1d:$('pfSig1d').value,sig2d:$('pfSig2d').value,sig3d:$('pfSig3d').value,deUnit:$('pfDeUnit').value,deCont:+$('pfDeCont').value||0,deDept:+$('pfDeDept').value||0,deGst:+$('pfDeGst').value||0,billTend:+$('pfBillTend').value||0,billSd:+$('pfBillSd').value||0,billIt:+$('pfBillIt').value||0,billLc:+$('pfBillLc').value||0,billTds:+$('pfBillTds').value||0,billCoop:+$('pfBillCoop').value||0};
 if(sbSession?.user?.id) try{localStorage.setItem(uKey('cm_prefs',sbSession.user.id),JSON.stringify(PREFS));}catch(_){}
 if(!sbSession?.user?.email){setGlobalSyncStatus('offline','Sign in to sync');toast('Saved locally (Sign in to sync to Cloud)');return;}
 setGlobalSyncStatus('syncing','Saving profile & defaults...');
 const {error}=await sbClient.rpc('save_rce_preferences',{p_prefs:PREFS});
 if(error){setGlobalSyncStatus('error',error.message||'Profile sync failed');toast('Sync failed: '+error.message);return;}
 LAST_CLOUD_SYNC_TS=Date.now();
 setGlobalSyncStatus('synced','Profile & defaults synced to Cloud');
 toast('All preferences saved to Cloud!');
};

// Eye-Healthy Appearance System (Light | Warm Paper | Anti-Halation Dark | System Auto) + 20-20-20 Reminder
(function initThemeSystem(){
 const VALID=new Set(['light','warm','dark','auto']);
 const META={
  light:{icon:'light_mode',lbl:'Light'},
  warm:{icon:'auto_stories',lbl:'Warm'},
  dark:{icon:'dark_mode',lbl:'Dark'},
  auto:{icon:'brightness_auto',lbl:'Auto'}
 };
 const resolve=pref=>{
  if(pref==='auto') return (window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';
  return (pref==='warm'||pref==='dark')?pref:'light';
 };
 const syncUI=pref=>{
  const eff=resolve(pref);
  document.documentElement.dataset.theme=eff;
  document.documentElement.dataset.themePref=pref;
  document.querySelectorAll('iframe.studio-host-frame').forEach(fr=>{
   try{fr.contentWindow?.postMessage({type:'CM_THEME',theme:eff},window.cmTargetOrigin());}catch(_){}
  });
  const ic=$('topThemeIcon'), badge=$('themeCurBadge'), btn=$('topThemeBtn');
  if(ic) ic.textContent=META[pref]?.icon||META[eff].icon;
  if(badge) badge.textContent=pref==='auto'?`Auto (${eff==='dark'?'Dark':'Light'})`:META[pref].lbl;
  if(btn){
   btn.classList.add('is-switching');
   setTimeout(()=>btn.classList.remove('is-switching'),260);
  }
  document.querySelectorAll('#topThemeMenu [data-settheme]').forEach(el=>{
   const on=el.dataset.settheme===pref;
   el.classList.toggle('on',on);
   el.setAttribute('aria-checked',on?'true':'false');
  });
 };
 window.closeThemeMenu=()=>{
  $('topThemeMenu')?.classList.remove('open');
  $('topThemeBtn')?.classList.remove('is-open');
  $('topThemeBtn')?.setAttribute('aria-expanded','false');
 };
 window.setAppTheme=(pref,opts={})=>{
  const p=VALID.has(pref)?pref:'light';
  try{localStorage.setItem('cm_theme',p);}catch(_){}
  syncUI(p);
  if(!opts.silent){
   const lbl=p==='auto'?`System Auto (${resolve(p)==='dark'?'Dark':'Light'})`:(p==='warm'?'Warm Paper':p==='dark'?'Dark (Anti-Halation)':'Light');
   toast(`Appearance: ${lbl}`);
  }
 };
 let eyeBreakTimer=null, eyeBreakSnoozeTimer=null, eyeBreakTickTimer=null, eyeBreakAutoClose=null, eyeBreakPausedSession=false;
 const EB_TIPS=[
  'Look gently at something <b>20+ feet away</b> to relax your focus muscles.',
  '<b>Blink slowly</b> 5–6 times to refresh your tear film and ease dryness.',
  'Drop your shoulders, unclench your jaw, and take one calm deep breath.',
  'Almost refreshed — enjoy the quiet moment before diving back into numbers.'
 ];
 const EB_RING_C=2*Math.PI*56; // 351.86

 // Zero-dependency Web Audio cues (eyes-free, NO continuous droning ambient noise):
 // 0s Start chime (warm G4->C5) -> 10s Halfway tap (soft C5) -> 20s Singing Bowl Bell (pure warm 432Hz harmonics)
 const ebAudio=(()=>{
  let ctx=null, soundOn=true;
  try{ const saved=localStorage.getItem('cm_eye_break_sound'); if(saved==='0') soundOn=false; }catch(_){}
  const ensureCtx=()=>{
   try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return null;
    if(!ctx) ctx=new AC();
    if(ctx.state==='suspended') ctx.resume().catch(()=>{});
    return ctx;
   }catch(_){ return null; }
  };
  const syncBtn=()=>{
   const b=$('btnEbSound'); if(!b) return;
   b.classList.toggle('is-muted',!soundOn);
   const ic=b.querySelector('.material-icons');
   if(ic) ic.textContent=soundOn?'volume_up':'volume_off';
   b.title=soundOn?'Mute Eye Break cues':'Unmute Eye Break cues';
   const note=$('ebCueNote');
   if(note){
    note.textContent=soundOn
     ?'Tap Start, then look away — gentle audio cues guide you without watching the screen.'
     :'Audio cues are muted. Unmute (top-left) to hear Start, Halfway, and Finish bell cues.';
   }
  };
  const playStartChime=()=>{
   if(!soundOn) return;
   const ac=ensureCtx(); if(!ac) return;
   try{
    const now=ac.currentTime;
    [[392.0,0,0.08,1.0],[523.25,0.14,0.075,1.15]].forEach(([freq,delay,pk,dur])=>{
     const o=ac.createOscillator(), g=ac.createGain();
     o.type='sine'; o.frequency.setValueAtTime(freq,now+delay);
     g.gain.setValueAtTime(0.0001,now+delay);
     g.gain.exponentialRampToValueAtTime(pk,now+delay+0.03);
     g.gain.exponentialRampToValueAtTime(0.0001,now+delay+dur);
     o.connect(g); g.connect(ac.destination);
     o.start(now+delay); o.stop(now+delay+dur+0.06);
    });
   }catch(_){}
  };
  const playHalfwayCue=()=>{
   if(!soundOn) return;
   const ac=ensureCtx(); if(!ac) return;
   try{
    const now=ac.currentTime;
    [[523.25,0.065,0.72],[1046.5,0.022,0.48]].forEach(([freq,pk,dur])=>{
     const o=ac.createOscillator(), g=ac.createGain();
     o.type='sine'; o.frequency.setValueAtTime(freq,now);
     g.gain.setValueAtTime(0.0001,now);
     g.gain.exponentialRampToValueAtTime(pk,now+0.02);
     g.gain.exponentialRampToValueAtTime(0.0001,now+dur);
     o.connect(g); g.connect(ac.destination);
     o.start(now); o.stop(now+dur+0.05);
    });
   }catch(_){}
  };
  const playTempleBell=()=>{
   const ac=ensureCtx(); if(!ac) return;
   try{
    const now=ac.currentTime;
    // Warm, non-metallic harmonic singing bowl (no harsh high overtones)
    const partials=[
     [432.0, 0.13, 3.2],
     [433.4, 0.09, 3.0],
     [864.0, 0.045, 2.2],
     [1296.0, 0.02, 1.4]
    ];
    partials.forEach(([freq,pk,dur])=>{
     const o=ac.createOscillator(), g=ac.createGain();
     o.type='sine'; o.frequency.setValueAtTime(freq,now);
     g.gain.setValueAtTime(0.0001,now);
     g.gain.exponentialRampToValueAtTime(pk,now+0.014);
     g.gain.exponentialRampToValueAtTime(0.0001,now+dur);
     o.connect(g); g.connect(ac.destination);
     o.start(now); o.stop(now+dur+0.08);
    });
    const ringWrap=document.querySelector('#eyeBreakModal .eb-ring-wrap');
    if(ringWrap){
     ringWrap.classList.remove('is-bell');
     void ringWrap.offsetWidth;
     ringWrap.classList.add('is-bell');
    }
   }catch(_){}
  };
  const setSoundOn=on=>{
   soundOn=!!on;
   try{ localStorage.setItem('cm_eye_break_sound',soundOn?'1':'0'); }catch(_){}
   syncBtn();
  };
  return {isSoundOn:()=>soundOn,setSoundOn,syncBtn,playStartChime,playHalfwayCue,playTempleBell};
 })();
 window.testEyeBreakBell=()=>ebAudio.playTempleBell();
 ebAudio.syncBtn();

 const setEbCueStep=phase=>{
  const strip=$('ebCueStrip'); if(!strip) return;
  const order=['start','mid','done'];
  const idx=order.indexOf(phase);
  strip.querySelectorAll('.eb-cue-step').forEach(el=>{
   const sIdx=order.indexOf(el.dataset.ebstep);
   el.classList.toggle('is-active',phase===el.dataset.ebstep&&phase!=='done');
   el.classList.toggle('is-done',idx>=0&&(phase==='done'?true:sIdx<idx));
  });
 };
 const setEbStage=stage=>{
  const card=$('ebCard');
  if(card){
   card.classList.toggle('is-running',stage==='run');
   card.classList.toggle('is-done',stage==='done');
  }
  if($('ebActionsPrompt')) $('ebActionsPrompt').style.display=stage==='prompt'?'flex':'none';
  if($('ebActionsRun')) $('ebActionsRun').style.display=stage==='run'?'flex':'none';
  if($('ebActionsDone')) $('ebActionsDone').style.display=stage==='done'?'flex':'none';
 };
 const stopEbCountdown=()=>{
  if(eyeBreakTickTimer){clearInterval(eyeBreakTickTimer);eyeBreakTickTimer=null;}
  if(eyeBreakAutoClose){clearTimeout(eyeBreakAutoClose);eyeBreakAutoClose=null;}
 };
 window.closeEyeBreakReminder=(reason='')=>{
  stopEbCountdown();
  setEbStage('prompt');
  document.querySelector('#eyeBreakModal .eb-ring-wrap')?.classList.remove('is-bell');
  const m=$('eyeBreakModal');
  if(m) m.style.display='none';
  if(reason==='snooze'){
   if(eyeBreakSnoozeTimer) clearTimeout(eyeBreakSnoozeTimer);
   eyeBreakSnoozeTimer=setTimeout(()=>{
    if(!document.hidden && !eyeBreakPausedSession) window.openEyeBreakReminder();
   },5*60*1000);
   toast('Eye break snoozed for 5 minutes');
  } else if(reason==='pause'){
   eyeBreakPausedSession=true;
   if(eyeBreakSnoozeTimer){clearTimeout(eyeBreakSnoozeTimer);eyeBreakSnoozeTimer=null;}
   toast('Eye breaks paused for this session (preference stays enabled)');
  }
 };
 window.startEyeBreakCountdown=()=>{
  stopEbCountdown();
  let left=20;
  const ring=$('ebRingProg'), num=$('ebCountNum'), lbl=$('ebCountLbl'), ttl=$('ebTitle'), tip=$('ebTip');
  document.querySelector('#eyeBreakModal .eb-ring-wrap')?.classList.remove('is-bell');
  if(ring){ ring.classList.remove('is-done'); ring.style.strokeDashoffset='0'; }
  if(num) num.textContent='20';
  if(lbl) lbl.textContent='seconds left';
  if(ttl) ttl.textContent='Look 20+ Feet Away';
  if(tip) tip.innerHTML='Relax your eyes on a distant window or wall — listen for the <b>halfway tap</b> and <b>soft finish bell</b>.';
  setEbStage('run');
  setEbCueStep('start');
  ebAudio.playStartChime();
  eyeBreakTickTimer=setInterval(()=>{
   left--;
   if(left<=0){
    stopEbCountdown();
    setEbStage('done');
    setEbCueStep('done');
    if(ebAudio.isSoundOn()) ebAudio.playTempleBell();
    else document.querySelector('#eyeBreakModal .eb-ring-wrap')?.classList.add('is-bell');
    if(num) num.textContent='✓';
    if(lbl) lbl.textContent='done';
    if(ring){ ring.style.strokeDashoffset=String(EB_RING_C); ring.classList.add('is-done'); }
    if(ttl) ttl.textContent='Eyes Refreshed!';
    if(tip) tip.innerHTML='Nice reset. Returning to your workspace in a moment…';
    eyeBreakAutoClose=setTimeout(()=>window.closeEyeBreakReminder('done'),3500);
    return;
   }
   if(left===10){
    ebAudio.playHalfwayCue();
    setEbCueStep('mid');
    if(tip) tip.innerHTML='Halfway there — <b>10 seconds left</b>. Blink slowly and keep looking away.';
   } else if(left===5){
    if(tip) tip.innerHTML='Almost done — drop your shoulders and take one calm breath.';
   }
   if(num) num.textContent=String(left);
   if(ring) ring.style.strokeDashoffset=String(EB_RING_C*(1-left/20));
  },1000);
 };
 // Ask-First opening: sits paused at 20 until user taps "Start 20s Break"
 window.openEyeBreakReminder=()=>{
  const m=$('eyeBreakModal'); if(!m) return;
  stopEbCountdown();
  if(eyeBreakSnoozeTimer){clearTimeout(eyeBreakSnoozeTimer);eyeBreakSnoozeTimer=null;}
  window.closeThemeMenu?.();
  ebAudio.syncBtn();
  const ring=$('ebRingProg'), num=$('ebCountNum'), lbl=$('ebCountLbl'), ttl=$('ebTitle'), tip=$('ebTip');
  document.querySelector('#eyeBreakModal .eb-ring-wrap')?.classList.remove('is-bell');
  if(ring){ ring.classList.remove('is-done'); ring.style.strokeDashoffset='0'; }
  if(num) num.textContent='20';
  if(lbl) lbl.textContent='sec ready';
  if(ttl) ttl.textContent='Time for a 20-20-20 Eye Break';
  if(tip) tip.innerHTML='Look at something <b>20+ feet away</b> for <b>20 seconds</b> to relax your eye focus muscles.';
  setEbStage('prompt');
  setEbCueStep('');
  m.style.display='flex';
 };
 $('btnEbStart')?.addEventListener('click',()=>window.startEyeBreakCountdown());
 $('btnEbRestart')?.addEventListener('click',()=>window.startEyeBreakCountdown());
 $('btnEbStopEarly')?.addEventListener('click',()=>window.closeEyeBreakReminder('skip'));
 $('btnEbDoneClose')?.addEventListener('click',()=>window.closeEyeBreakReminder('done'));
 $('btnEbSound')?.addEventListener('click',e=>{
  e.stopPropagation();
  const next=!ebAudio.isSoundOn();
  ebAudio.setSoundOn(next);
  toast(next?'Eye Break audio cues unmuted':'Eye Break audio cues muted');
 });
 $('btnEbTestBell')?.addEventListener('click',e=>{
  e.stopPropagation();
  ebAudio.playTempleBell();
  toast('Singing bowl bell preview played');
 });
 $('btnEyeBreakPreview')?.addEventListener('click',e=>{e.stopPropagation();window.openEyeBreakReminder();});
 $('btnEbDismiss')?.addEventListener('click',()=>window.closeEyeBreakReminder('skip'));
 $('btnEbX')?.addEventListener('click',()=>window.closeEyeBreakReminder('skip'));
 $('btnEbSnooze')?.addEventListener('click',()=>window.closeEyeBreakReminder('snooze'));
 $('btnEbPauseToday')?.addEventListener('click',()=>window.closeEyeBreakReminder('pause'));
 $('eyeBreakModal')?.addEventListener('click',e=>{if(e.target===$('eyeBreakModal'))window.closeEyeBreakReminder('skip');});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('eyeBreakModal')?.style.display==='flex') window.closeEyeBreakReminder('skip');
 });
 const applyEyeBreak=on=>{
  if(eyeBreakTimer){clearInterval(eyeBreakTimer);eyeBreakTimer=null;}
  if(eyeBreakSnoozeTimer){clearTimeout(eyeBreakSnoozeTimer);eyeBreakSnoozeTimer=null;}
  eyeBreakPausedSession=false;
  if(on){
   eyeBreakTimer=setInterval(()=>{
    if(!document.hidden && !eyeBreakPausedSession && $('eyeBreakModal')?.style.display!=='flex'){
     window.openEyeBreakReminder();
    }
   },20*60*1000);
  }
 };
 // Initial boot sync
 let saved='light';
 try{const s=localStorage.getItem('cm_theme');if(VALID.has(s))saved=s;}catch(_){}
 syncUI(saved);
 try{
  const ebOn=localStorage.getItem('cm_eye_break_2020')==='1';
  if($('chkEyeBreak2020')) $('chkEyeBreak2020').checked=ebOn;
  applyEyeBreak(ebOn);
 }catch(_){}
 // Popover & radio option wiring
 $('topThemeBtn')?.addEventListener('click',e=>{
  e.stopPropagation();
  closeProfMenu?.();
  closeNotifMenu?.();
  const m=$('topThemeMenu'), b=$('topThemeBtn'); if(!m||!b) return;
  const open=m.classList.toggle('open');
  b.classList.toggle('is-open',open);
  b.setAttribute('aria-expanded',open?'true':'false');
 });
 $('topThemeMenu')?.addEventListener('click',e=>{
  const btn=e.target.closest('[data-settheme]'); if(!btn) return;
  window.setAppTheme(btn.dataset.settheme);
 });
 $('chkEyeBreak2020')?.addEventListener('change',e=>{
  const on=!!e.target.checked;
  try{localStorage.setItem('cm_eye_break_2020',on?'1':'0');}catch(_){}
  applyEyeBreak(on);
  toast(on?'20-20-20 Eye Break reminder enabled (every 20 min)':'Eye Break reminder turned off');
 });
 // Live OS color-scheme listener when System Auto is selected
 try{
  const mq=window.matchMedia?.('(prefers-color-scheme: dark)');
  if(mq){
   const onMq=()=>{if((localStorage.getItem('cm_theme')||'light')==='auto')syncUI('auto');};
   if(mq.addEventListener) mq.addEventListener('change',onMq);
   else if(mq.addListener) mq.addListener(onMq);
  }
 }catch(_){}
 // Global Alt+T quick cycle: light -> warm -> dark -> light
 document.addEventListener('keydown',e=>{
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&(e.key==='t'||e.key==='T')){
   e.preventDefault();
   const cur=document.documentElement.dataset.themePref||'light';
   const order=['light','warm','dark'];
   const next=order[(order.indexOf(cur)+1)%order.length];
   window.setAppTheme(next);
  } else if(e.key==='?'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const ae=document.activeElement;
   if(ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'||ae.isContentEditable)) return;
   if($('authGateOverlay')?.classList.contains('open')) return;
   e.preventDefault();
   $('kbdHelpModal')?.classList.toggle('open');
  } else if(e.key==='Escape'){
   window.closeThemeMenu?.();
  }
 });
 $('ddKbdHelpBtn')?.addEventListener('click',()=>{
  if(typeof closeProfMenu==='function') closeProfMenu();
  $('kbdHelpModal')?.classList.add('open');
 });
 $('ddMobThemeBtn')?.addEventListener('click',e=>{
  e.stopPropagation();
  if(typeof closeProfMenu==='function') closeProfMenu();
  window.closeNotifMenu?.();
  const m=$('topThemeMenu'), b=$('topThemeBtn');
  if(!m) return;
  const open=m.classList.toggle('open');
  b?.classList.toggle('is-open',open);
  b?.setAttribute('aria-expanded',open?'true':'false');
 });
})();
