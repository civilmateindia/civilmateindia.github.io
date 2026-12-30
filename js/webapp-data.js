const SQFT=0.09290304, FT=0.3048;
const $=id=>document.getElementById(id);
const f2=n=>(+n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const f3=n=>(+n||0).toFixed(3);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const escJsAttr=s=>esc(String(s??'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"').replace(/\r/g,'\\r').replace(/\n/g,'\\n').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029'));
const safeHttpUrl=u=>{const s=String(u??'').trim();return /^https?:\/\/[^\s"'<>]+$/i.test(s)?s:'';};
const deepSanitizeJson=v=>JSON.parse(JSON.stringify(v,(k,val)=>(k==='__proto__'||k==='constructor'||k==='prototype')?undefined:val));
const csvCell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
const fmtDMY=iso=>{if(!iso)return '';const p=iso.split('-');return p.length===3?`${p[2]}.${p[1]}.${p[0]}`:iso;};
let _cmToastTimer=null;
function toast(m,opts=null){
 const t=$('toast'); if(!t) return;
 clearTimeout(_cmToastTimer);
 if(opts&&opts.actionLabel&&typeof opts.onAction==='function'){
  t.innerHTML='';
  const sp=document.createElement('span'); sp.textContent=m; t.appendChild(sp);
  const bt=document.createElement('button');
  bt.type='button';
  bt.textContent=opts.actionLabel;
  bt.style.cssText='margin-left:10px;border:1px solid rgba(255,255,255,.45);background:rgba(255,255,255,.14);color:#fff;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;';
  bt.onclick=()=>{t.style.display='none';try{opts.onAction();}catch(_){}};
  t.appendChild(bt);
 } else {
  t.textContent=m;
 }
 t.style.display='block';
 _cmToastTimer=setTimeout(()=>{t.style.display='none';},(opts&&opts.actionLabel)?5200:2800);
}
let modalMouseDownBg=null;
document.addEventListener('mousedown',e=>{modalMouseDownBg=e.target.classList.contains('modal-bg')?e.target:null;});
document.addEventListener('click',e=>{const c=e.target.closest('[data-close]');if(c)$(c.dataset.close).classList.remove('open');if(e.target.classList.contains('modal-bg')&&modalMouseDownBg===e.target)e.target.classList.remove('open');});

const RCE_NO_GF=new Set(['bs1','bs2','bs3','edu_cy','edu_cp','stilt']);
const RCE_NO_ALL=new Set(['bs1','bs2','bs3','edu_cy','edu_cp','stilt']);
let PAR_CIVIL=[
 ['med_h','1. Medical buildings (RCC)','Hospitals',20000,'sqm','b',12],
 ['med_c','1. Medical buildings (RCC)','Community Health Centres',15000,'sqm','b',12,10,7,'med_chc'],
 ['med_p','1. Medical buildings (RCC)','Primary Health Centres, Sub-Health Centres (Rural), Family Welfare Centres & ESI Dispensaries',14500,'sqm','b',12,10,7,'med_phc'],
 ['edu_c','2. Educational buildings (RCC)','Colleges',15000,'sqm','b',7,10,7,'edu_col'],
 ['edu_su','2. Educational buildings (RCC)','Schools (Urban)',15000,'sqm','b',7,10,7,'edu_sch'],
 ['edu_sr','2. Educational buildings (RCC)','Schools (Rural)',15000,'sqm','b',7,10,7,'edu_sch'],
 ['edu_l','2. Educational buildings (RCC)','Library buildings',15000,'sqm','b',7,10,7,'edu_sch'],
 ['edu_h','2. Educational buildings (RCC)','Hostels',16000,'sqm','b',18],
 ['edu_cy','2. Educational buildings (RCC)','Cycle stands',11000,'sqm','b',0,0,0],
 ['edu_cp','2. Educational buildings (RCC)','Connecting passages',10000,'sqm','b',0,0,0],
 ['te_e','3. Technical education (RCC)','Engineering colleges, Polytechnics',15000,'sqm','b',10,10,7,'tech'],
 ['te_i','3. Technical education (RCC)','I.T.I.s',14500,'sqm','b',10,10,7,'tech'],
 ['te_s','3. Technical education (RCC)','Science blocks',16000,'sqm','b',12],
 ['te_c','3. Technical education (RCC)','Canteens',14500,'sqm','b',12],
 ['te_m','3. Technical education (RCC)','Mess / Dining blocks',14500,'sqm','b',12],
 ['res_a','4. Residential (RCC)','Up to 1200 sft area',15000,'sqm','b',15,10,7,'res_all'],
 ['res_b','4. Residential (RCC)','Above 1200 sft area',17000,'sqm','b',15,10,7,'res_all'],
 ['off','5. Offices (RCC)','Offices (RCC framed structure)',18000,'sqm','b',5,10,7,'off_gen'],
 ['bus_a','6. Bus stand (RCC)','All categories (all types of bays)',18000,'sqm','b',12,10,7,'bus'],
 ['bus_w','6. Bus stand (RCC)','Workshop with standard designs',17000,'sqm','b',12,10,7,'bus'],
 ['aud','7. Auditorium / Seminar hall / Museum / Multipurpose hall (RCC)','Excl. false ceiling, wall panelling, sound proofing, sound & lighting systems - provide extra',18000,'sqm','b',9,10,7,'hall'],
 ['rest','8. Rest / Circuit houses (RCC)','Excl. furnishing; furniture / E.I. appliances extra',18000,'sqm','b',20,8,5,'rest_sub'],
 ['bs1','9. Basement (RCC, height up to 3.35 m, kota stone / HDPE membrane i/c integral crystalline waterproofing)','1st basement',22000,'sqm','b',0,0,0],
 ['bs2','9. Basement (RCC, height up to 3.35 m, kota stone / HDPE membrane i/c integral crystalline waterproofing)','2nd basement',24000,'sqm','b',0,0,0],
 ['bs3','9. Basement (RCC, height up to 3.35 m, kota stone / HDPE membrane i/c integral crystalline waterproofing)','3rd basement',30000,'sqm','b',0,0,0],
 ['oth','10-12. Other buildings','All other buildings not in above categories (RCC)',16000,'sqm','b',12,10,7,'oth'],
 ['lb','10-12. Other buildings','All load-bearing structures up to 3 storeys',13000,'sqm','b',0,0,0,'oth'],
 ['stilt','10-12. Other buildings','Stilt portion of multi-storey RCC (up to 3.60 m height)',9000,'sqm','b',0,0,0,'oth'],
 ['ei_pkg','Electrical (E.I.) Standalone (No Civil / P.H.)','Electrical (E.I.) Building Package — Haryana PWD Memo 97580-97594',0,'sqm','ei',0,0,0,'res_all'],
 ['bw','13-15. Boundary walls & roads','Boundary wall 5\'-11.5" high, 9" thick, CM 1:4 - brick work (per m)',8000,'rmt','l',0,0,0],
 ['bwc','13-15. Boundary walls & roads','Boundary wall - beam and column (per m)',10000,'rmt','l',0,0,0],
 ['hsw','13-15. Boundary walls & roads','High security boundary wall 8\'6" high, 25 mm MS bars (per m)',13000,'rmt','l',0,0,0],
 ['rd_f','13-15. Boundary walls & roads','Approach road / internal roads / parking - flexible (black top)',1500,'sqm','a',0,0,0],
 ['rd_r','13-15. Boundary walls & roads','Approach road / internal roads / parking - rigid (cement concrete)',2650,'sqm','a',0,0,0],
 ['rd_p','13-15. Boundary walls & roads','Approach road / internal roads / parking - paver block',1700,'sqm','a',0,0,0],
 ['ls','Other items','Lump sum (L.S.)',0,'L.S.','ls',0,0,0],
 ['ca','Other items','Area item - own rate (per sqm)',0,'sqm','a',0,0,0],
 ['cl','Other items','Linear item - own rate (per m)',0,'rmt','l',0,0,0],
 ['m','Other items','Manual: N x L x B x H x rate',0,'unit','m',0,0,0]
].map(a=>({id:a[0],g:a[1],n:a[2],r:a[3],u:a[4],k:a[5],ph:a[6]||0,er:a[7]??(a[6]?10:0),eu:a[8]??(a[6]?7:0),ei:a[9]||'',noGf:RCE_NO_GF.has(a[0]),noAll:RCE_NO_ALL.has(a[0])}));
const PAR_EI_RAW=`#med_phc|Medical|Primary Health Centre
ei|Internal E.I. incl. fan & fittings|700|S
est|Estate services (plot area)|70|A
fa|Fire alarm|350|S
ic|Intercom / EPABX|100|S
acd|ACD|1.25L|N
wc|Water cooler, RO and AC etc.|6L|N
dg|Generator set with AMF (15 kVA)|5L|N
sp|Solar power plant|1L|N
#med_chc|Medical|Community Health Centre
ei|Internal E.I. incl. fan & fittings|700|S
est|Estate services (plot area)|70|A
fa|Fire alarm|350|S
ic|Intercom / EPABX|125|S
acd|ACD|7.5L|N
wc|Water cooler, RO and AC etc.|12L|N
dg|Generator set with AMF (62.5 kVA)|8.5L|N
swh|Solar water heating (1000 LPD)|3L|N
cctv|CCTV|5L|N
sp|Solar power|2.5L|N
bed|Bed elevator (each, up to 3 floors)|24L|N
#med_h50|Medical|50-bedded Hospital
ei|Internal E.I. incl. fan & fittings|800|S
est|Estate E.I. - security / street light (campus area)|70|A
fa|Fire alarm|350|S
ic|Intercom / EPABX|125|S
sub|Substation|500|S
dg|Generator set with AMF (100 kVA)|12L|N
lan|LAN charges|125|S
acd|ACD / service connection|18L|N
wc|Water cooler, RO and AC etc.|15L|N
lift|Lift 13/16 passenger (each, up to 3 floors)|16L|N
bed|Bed lift (each, up to 3 floors)|24L|N
gas|Medical gas pipe line|65000|B
ot|Modular OT (one OT only, each)|75L|N
sp|Solar power|12L|N
swh|Solar water heating (2000 LPD)|4L|N
cctv|CCTV|15L|N
#med_h100|Medical|100-bedded Hospital
ei|Internal E.I. incl. fan & fittings|800|S
est|Estate E.I. - security / street light (campus area)|70|A
fa|Fire alarm|350|S
ic|Intercom / EPABX|125|S
sub|Substation|500|S
dg|Generator set with AMF (200 kVA)|20L|N
info|Information display and public address system|100|S
lan|LAN charges|125|S
acd|ACD / service connection|40L|N
wc|Water cooler, RO and AC etc.|20L|N
lift|Lift 13/16 passenger (each, up to 3 floors)|16L|N
bed|Bed lift (each, up to 3 floors)|24L|N
gas|Medical gas pipe line|65000|B
ot|Modular OTs (3 OTs std., ₹75 L/OT)|75L|N
sp|Solar power|15L|N
swh|Solar water heating (4000 LPD)|8L|N
cctv|CCTV|20L|N
nc|Nursing call system|25L|N
rm|Rising main|20L|N
#med_h200|Medical|200-bedded Hospital
ei|Internal E.I. incl. fan & fittings|850|S
est|Estate E.I. - security / street light (campus area)|90|A
fa|Fire alarm|350|S
ic|Intercom / EPABX|125|S
info|Information display and public address|100|S
sub|Substation|550|S
dg|Generator set with AMF (500 kVA 27L + 200 kVA 13.5L)|40L|N
lan|LAN charges|125|S
acd|ACD / service connection|75L|N
wc|Water cooler, RO, AC etc.|30L|N
lift|Lift 13/16 passenger (each, up to 3 floors)|16L|N
bed|Bed lift (each, up to 3 floors)|24L|N
gas|Medical gas pipe line|65000|B
ot|Modular OTs (each)|75L|N
swh|Solar water heater (8000 LPD)|16L|N
sp|Solar power|45L|N
nc|Nursing call system|40L|N
cctv|CCTV|40L|N
rm|Rising main|30L|N
lmo|LMO tank, compressor, non-vacuum pump|35L|N
#med_h500|Medical|200 above - 500-bedded Hospital
ei|Internal E.I. incl. fan & fittings|850|S
est|Estate E.I. - security / street light (campus area)|90|A
info|Information display and public address|100|S
fa|Fire alarm|350|S
ic|Intercom / EPABX|125|S
sub|Substation|700|S
dg|Generator set with AMF|100L|N
lan|LAN charges|125|S
wc|Appliances i.e. water cooler, RO, AC etc.|80L|N
lift|Lift 13/16 passenger (each, up to 3 floors)|16L|N
bed|Bed lift (each, up to 3 floors)|24L|N
gas|Medical gas pipe line|65000|B
ot|Modular OTs (each)|75L|N
bms|BMS along with HVAC|100L|N
cctv|CCTV|100L|N
park|Parking management and boom barriers|150L|N
acd|ACD / service connection|135L|N
spw|Solar power & solar water heating|150L|N
nc|Nursing call system|75L|N
rm|Rising main|35L|N
lmo|LMO tank, compressor, non-vacuum pump|35L|N
#edu_col|Educational|College building
ei|Internal E.I. incl. fan & fittings|650|S
est|Estate E.I. - security / street light (campus area)|70|A
mfa|Manual fire alarm (above 15 m)|3L|N
sub|Substation|300|S
dg|Generator set|200|S
lan|LAN charges|5L|N
ic|Intercom / EPABX|5L|N
cctv|CCTV|5L|N
acd|ACD / service connection|15L|N
ac|Air conditioning|10L|N
sp|Solar power plant|10L|N
ap|Appliances i.e. water cooler, RO, stabilizer etc.|10L|N
aud|Air conditioning & sound system for auditorium (district level only)|80L|N
#edu_sch|Educational|School building
ei|Internal E.I. incl. fan & fittings|650|S
est|Estate E.I. - security / street light (campus area)|70|A
acd|ACD / service connection|5L|N
sp|Solar power plant|5L|N
#tech|Technical education|Engineering college / Polytechnic / ITI
ei|Internal E.I. incl. fan & fittings|750|S
est|Estate E.I. - security / street light (campus area)|70|A
mot|Motor / power wiring in workshop (workshop area)|700|A
fa|Fire alarm for workshop & substation only (that area)|350|A
sub|Substation|350|S
dg|Generator set|225|S
lan|LAN charges|10L|N
ic|Intercom / EPABX|5L|N
cctv|CCTV|10L|N
acd|ACD / service connection|15L|N
ac|Air conditioning|15L|N
sp|Solar power plant|10L|N
wc|Water cooler, RO etc.|10L|N
#res_all|Residential|All categories of residences
ei|Internal E.I. incl. fans|750|S
est|Estate E.I. - security / street light (campus area)|70|A
#res_multi|Residential|Multi-storey houses / flats
ei|Internal E.I. incl. fans (circular typo Rs.8000 -> verify site)|800|S
est|Estate E.I. - security / street light (campus area)|70|A
mtr|Metering panel / pedestal, cabling, earthing, energy meters etc.|10L|N
lift|Lifts 8/10 passengers (each, up to 3 storeys)|14L|N
fa|Fire alarm above 15 m height|200|S
ep|EPBAX|20|S
sub|Sub station|350|S
#off_gen|Offices|General office buildings
ei|Internal E.I. incl. fan & fittings|750|S
est|Estate E.I. - security / street light (campus area)|70|A
ic|Intercom / EPABX|125|S
lan|LAN charges|125|S
cctv|CCTV indoor & outdoor|5L|N
ac|Air conditioning, water cooler, RO etc.|7L|N
acd|ACD|3000|K
sp|Solar power plant|3L|N
dg|Generator set|5L|N
#off_mini|Offices|Mini Secretariat & Judicial Complex (multi-storey)
ei|Internal E.I. incl. fan & fittings|850|S
est|Estate E.I. - security / street light (campus area)|100|A
ic|Intercom / EPABX|200|S
lan|LAN charges|200|S
sub|Substation|500|S
dg|Generator set|300|S
lift|Lift 8/10 passenger (each, up to 3 storeys)|14L|N
lift2|Lift 13/16 passenger (each)|16L|N
pa|Public address system|3L|N
car|Car call hailer|100000|N
acd|ACD / service connection|3000|K
cctv1|CCTV indoor & outdoor - Mini Secretariat|40L|N
cctv2|CCTV indoor & outdoor - Judicial Complex, district level|80L|N
cctv3|CCTV indoor & outdoor - Judicial Complex, sub-divisional level|20L|N
sp|Solar power plant|10L|N
fa|Fire alarm|350|S
acc|Access control system (each set)|12.5L|N
#off_head|Offices|Head office of departments (Chandigarh & Panchkula)
ei|Internal E.I. incl. fan & fittings|1000|S
est|Estate E.I. - security / street light (campus area)|100|A
fa|Fire alarm|350|S
ic|Intercom / EPABX|200|S
lan|LAN charges|200|S
sub|Substation|400|S
dg|Generator set|250|S
lift|Lift 8/10 passenger (each, up to 3 storeys)|14L|N
lift2|Lift 13/16 passenger (each)|16L|N
pa|Public address system|2L|N
car|Car call hailer|100000|N
acd|ACD / service connection|3000|K
cctv|CCTV indoor & outdoor|30L|N
sp|Solar power plant|20L|N
acc|Access control system (each set)|12.5L|N
#bus|Transport|All bus stands & workshop buildings
ei|Internal E.I. incl. fan & fittings|750|S
est|Estate E.I. - security / street light (campus area)|70|A
mast|2 Nos. high mast light|8L|N
mot|Motor / power wiring in workshop (workshop area)|700|A
acd|ACD / service connection|3000|K
sp|Solar power plant|10L|N
cctv|CCTV indoor & outdoor|10L|N
sub|Substation|350|S
#rest_sub|Rest houses|Up to sub-divisional level
ei|Internal E.I. incl. fan & fittings|1000|S
est|Estate E.I. - security, street light, decorative poles (campus area)|125|A
ap|Electrical appliances (TV, set-top box, microwave, refrigerator, water cooler, geysers)|15L|N
ic|Intercom / EPABX|100|S
cctv|CCTV|5L|N
dg|Generator set|5L|N
inv|Inverter|50000|N
acd|ACD / service connection|3000|K
sp|Solar power plant|3L|N
ac|Air conditioners|5L|N
fa|Fire alarm|350|S
#rest_dist|Rest houses|Up to district level
ei|Internal E.I. incl. fan & fittings|1000|S
est|Estate E.I. - security, street light, decorative poles, facade lights (campus area)|125|A
ap|Electrical appliances (TV, set-top box, microwave, refrigerator, water cooler, geysers)|25L|N
ic|Intercom / EPABX|125|S
lan|LAN charges|250|S
cctv|CCTV|10L|N
dg|Generator set|200|S
inv|Inverter|100000|N
acd|ACD / service connection|3000|K
sp|Solar power plant|10L|N
ac|Air conditioners|15L|N
lift|Lift 10/13 passenger (each, up to 3 floors)|16L|N
sub|Sub station|400|S
av|Audio / video conference system|10L|N
fa|Fire alarm|350|S
#rest_state|Rest houses|State Guest Houses
ei|Internal E.I. incl. fan & fittings|1100|S
est|Estate E.I. - security / street light with decorative pole (campus area)|150|A
ap|Electrical appliances (TV, set-top box, microwave, refrigerator, water cooler, geysers)|30L|N
ic|Intercom / EPABX|200|S
lan|LAN charges|250|S
cctv|CCTV|20L|N
pa|Public address system|2L|N
sub|Substation|500|S
dg|Generator set|350|S
fa|Fire alarm|400|S
lift|Lift 8/10 passenger (each, up to 3 storeys)|14L|N
car|Car call hailer|1L|N
acd|ACD / service connection|3000|K
sp|Solar power plant|20L|N
av|Audio / video conference system|15L|N
ac|Air conditioners|50L|N
#hall|Auditorium|Multipurpose / Auditorium / Conference Hall
ei|Internal E.I. incl. fan & fittings|1250|S
est|Estate E.I. - security / street light (campus area)|125|A
cctv|CCTV indoor & outdoor|5L|N
snd|Sound / audio / video system|30L|N
stg|Stage lighting and motorized curtain|30L|N
sp|Solar power plant|6.5L|N
#oth|Other|Other buildings not covered under above categories
ei|Internal E.I. incl. fan & fittings|750|S
est|Estate E.I. - security / street light (campus area)|70|A
acd|ACD / service connection|3000|K
#* |common
x_lfa|Lift / bed lift - each additional floor beyond 3 (per lift)|90000|N
x_pmv|Pressurised mechanical ventilation (basement area only)|800|A
x_cac|Central AC plant - energy efficient, incl. low side work|80000|T
x_chl|Extra for stand-by chilling units, high side|38000|T
x_vrv|VRV / VRF AC system incl. units, piping, wiring, fresh air|55000|H`;
let PAR_EI_PKGS={}, PAR_EI_CM=[];
(()=>{let cur=null;PAR_EI_RAW.trim().split('\n').forEach(s=>{s=s.trim();if(!s)return;if(s[0]==='#'){const[idRaw,g,n]=s.slice(1).split('|');const id=idRaw.trim();if(id==='*')cur=PAR_EI_CM;else{PAR_EI_PKGS[id]={id,g,n,lines:[]};cur=PAR_EI_PKGS[id].lines;}}else{const[c,l,r,b]=s.split('|');if(cur)cur.push({c,l,r:/L$/.test(r)?parseFloat(r)*1e5:+r,b});}});})();
const RCE_EI_U={S:'Sqm.',A:'Sqm.',N:'Nos.',K:'KW',T:'TR',H:'HP',B:'Bed'};
const RCE_QUICK=[['Provision of ramp',20000],['Provision of recharge pit for rain water harvesting system',20000],['Earth filling in campus (as per site)',0],['External P.H. estate services (as per site)',0],['Furniture (not in plinth rate)',0],['Special electrical / false ceiling / sound system',0]];
const RCE_QUICK_EI=[
 {cat:'ca',d:'Provision for Estate Ele. Security / Street Light',u:'sqm',rate:70,split:'balance'},
 {cat:'ls',d:'Provision for Solar Light / Solar Power Plant',u:'ls',rate:0,split:'balance'},
 {cat:'ls',d:'Provision for A.C.D. / Service Connection Charges',u:'ls',rate:0,split:'balance'},
 {cat:'ls',d:'Provision for Metering Panel, Cabling, Earthing etc.',u:'ls',rate:0,split:'civil'},
 {cat:'ls',d:'Provision for Modular Accessories',u:'ls',rate:0,split:'civil'},
 {cat:'ls',d:'Provision for Independent Feeder / HT Substation',u:'ls',rate:0,split:'balance'}
];
const RCE_CAMPUS_CIVIL_QUICK=[
 {cat:'bw',lbl:'Boundary Wall (Brick 5\'-11.5")',d:'Boundary wall 5\'-11.5" high, 9" thick, CM 1:4 - brick work',u:'rmt',rate:8000,split:'civil'},
 {cat:'bwc',lbl:'Boundary Wall (Beam & Col.)',d:'Boundary wall - beam and column',u:'rmt',rate:10000,split:'civil'},
 {cat:'hsw',lbl:'High Security Wall (8\'-6")',d:'High security boundary wall 8\'6" high, 25 mm MS bars',u:'rmt',rate:13000,split:'civil'},
 {cat:'rd_f',lbl:'Road / Parking (Flexible BT)',d:'Approach road / internal roads / parking - flexible (black top)',u:'sqm',rate:1500,split:'civil'},
 {cat:'rd_r',lbl:'Road / Parking (Rigid CC)',d:'Approach road / internal roads / parking - rigid (cement concrete)',u:'sqm',rate:2650,split:'civil'},
 {cat:'rd_p',lbl:'Paver Block / Parking',d:'Approach road / internal roads / parking - paver block',u:'sqm',rate:1700,split:'civil'},
 {cat:'ls',lbl:'Rain Water Harvesting',d:'Provision of recharge pit for rain water harvesting system',u:'ls',rate:20000,split:'civil'},
 {cat:'ls',lbl:'Provision of Ramp',d:'Provision of ramp',u:'ls',rate:20000,split:'civil'},
 {cat:'ls',lbl:'Main Gate / Entry Gate',d:'Provision for Main Gate / Entry Gate',u:'ls',rate:25000,split:'civil'},
 {cat:'m',lbl:'Earth Filling in Campus (cum)',d:'Earth filling in campus (as per site)',u:'cum',rate:133,split:'civil'},
 {cat:'ls',lbl:'External P.H. Estate Services',d:'External P.H. estate services (as per site)',u:'ls',rate:0,split:'civil'},
 {cat:'ls',lbl:'Furniture (excl. from PAR)',d:'Furniture (not in plinth rate)',u:'ls',rate:0,split:'civil'}
];
const RCE_CAMPUS_EI_QUICK=[
 {cat:'ca',lbl:'Estate E.I. / Street Light (₹70/sqm)',d:'Provision for Estate Ele. Security / Street Light',u:'sqm',rate:70,split:'balance'},
 {cat:'ls',lbl:'Solar Light / Solar Plant',d:'Provision for Solar Light / Solar Power Plant',u:'ls',rate:0,split:'balance'},
 {cat:'ls',lbl:'A.C.D. / Service Connection',d:'Provision for A.C.D. / Service Connection Charges',u:'ls',rate:0,split:'balance'},
 {cat:'ls',lbl:'Metering Panel, Cabling & Earthing',d:'Provision for Metering Panel, Cabling, Earthing etc.',u:'ls',rate:0,split:'civil'},
 {cat:'ls',lbl:'Modular Accessories',d:'Provision for Modular Accessories',u:'ls',rate:0,split:'civil'},
 {cat:'ls',lbl:'DG Set / Generator w/ AMF',d:'Provision for DG Set / Generator with AMF',u:'ls',rate:500000,split:'balance'},
 {cat:'ls',lbl:'Substation / Transformer',d:'Provision for Substation / Transformer',u:'ls',rate:0,split:'balance'},
 {cat:'ls',lbl:'2 Nos. High Mast Light',d:'Provision for 2 Nos. High Mast Light',u:'ls',rate:800000,split:'balance'},
 {cat:'ls',lbl:'Independent Feeder / 33 kV SS',d:'Provision for Independent Feeder / 33 kV Substation',u:'ls',rate:0,split:'balance'}
];
let PAR_CONDS=[
 '(i) Rates are applicable for normal site conditions up to three storeys.',
 '(ii) More than 3 storeys: extra rate for foundation @ Rs.800/sqm of Ground Floor area per additional storey. Mumty shall not be considered as an additional storey.',
 '(iii) Raft foundation: extra rate of Rs.4,200/sqm of Ground Floor area.',
 '(iv) Pile foundation: extra rate of Rs.13,000/sqm of Ground Floor area.',
 '(v) Fire fighting system: Rs.500/sqm (wet riser not required), Rs.1,000/sqm (wet riser system), Rs.1,500/sqm (wet riser + sprinkler system where mandatory per local by-laws).',
 '(vi) Economy committee specifications as approved by the Govt. shall be applicable.',
 '(vii) Buildings shall be designed and constructed complying with latest IS code for earthquake-resistant structures.',
 '(viii) Sulphates and chlorides prone areas: extra rate @ Rs.300/sqm of Ground Floor area.',
 '(ix) Assumed safe bearing capacity (SBC) of soil is 10 tons/sqm; if SBC is less than 10 tons/sqm, extra cost shall be added on Ground Floor area.',
 '(x) Above rates do not include furniture of any type.',
 '(xi) External P.H. Estate Services shall be provided as per site requirement if existing sewerage disposal system is not available in the area.',
 '(xii) Floor height: rates are for floor height of 3.6 m; for every 0.3 m additional height, Rs.300/sqm shall be added.',
 '(xiii) Deeper foundations: for every 0.30 m above normal depth of 1.2 m, Rs.125/sqm of Ground Floor area only shall be added.',
 '(xiv) Rates do not include earth filling in the campus area (make separate provision per site condition).',
 '(xv) Provision of rain water harvesting system shall be made as per site condition.',
 '(xvi) Heavy load (>700 kg/sqm up to 1200 kg/sqm): add Rs.1,800/sqm for stronger structural members.',
 'Sr. 16 & 17: Landscaping @ 1% of building cost and Consultancy services @ 1% of building cost (available in Financials & Taxes on BLDG).',
 'P.H. Internal % and P.H. Estate % (10% Rural / 7% Urban; Rest Houses 8% Rural / 5% Urban) are added per Haryana PWD B&R Memo No. 85806-85818/WI dt. 26.05.2021.'
];
let PAR_EI_NOTES=[
 'Note 1: In all modular OTs, provision of OT lighting is not included.',
 'Note 2: Rough Cost Estimate of Independent Feeder will be submitted separately, if required.',
 'Note 3: In case of 500-Bedded Hospital, separate Rough Cost Estimate for 33 kV Sub-Station will be submitted, if required.',
 'Note 4: Items / services not included in the above list may be considered as per CPWD rates for rough cost estimation purpose.',
 'Note 5: Provision for lifts are to be made only in such building where lift well is provided in Architect Drawing (+Rs.90,000 per additional floor beyond 3 floors).',
 'Note 6: Guidelines of NBC are to be strictly followed while taking provision in rough cost estimates for Fire Alarm works.',
 'Note 7: Pressurised mechanical ventilation system in basement with supply duct & exhaust blowers @ Rs.800/sqm as per actual basement area.',
 'Note 8: Special AC rates — Central AC Plant @ Rs.80,000/TR (stand-by chilling units high side extra @ Rs.38,000/TR); VRV/VRF AC System @ Rs.55,000/HP.',
 'Estate E.I. (security / street light) is charged on campus area (plot area for PHC/CHC) — enter that area as quantity.'
];
const PAR_DISCLAIMER='Above plinth area rates are only for the preparation of rough cost estimates / preliminary project reports and are not to be used for assessment costs or fixing rents of building or for any other purpose.';
const DEFAULT_PREFS={dept:'',circle:'',division:'',subdiv:'',office:'',area:'rural',rceGst:5.35,psz:'A4',sig1d:'',sig2d:'',sig3d:'',deUnit:'metric',deCont:1,deDept:1,deGst:18,billTend:0,billSd:5,billIt:2,billLc:1,billTds:2,billCoop:1};
let PREFS={...DEFAULT_PREFS};
try{const savedDef=JSON.parse(localStorage.getItem('cm_de_default_charges')||'null');if(savedDef){PREFS.defHsrCharges=savedDef.hsr;PREFS.defNsCharges=savedDef.ns;}}catch(_){}
const defRceCharges=()=>PREFS.defRceCharges?JSON.parse(JSON.stringify(PREFS.defRceCharges)):[
 {id:'land',on:false,name:'Landscaping',op:'+',mode:'pct',pct:2,autoRunning:false,expr:'CIVIL'},
 {id:'cons',on:false,name:'Consultancy Services',op:'+',mode:'pct',pct:1,autoRunning:false,expr:'CIVIL'},
 {id:'gst',on:true,name:'GST Differential (12% → 18%)',op:'+',mode:'pct',pct:PREFS.rceGst||5.35,autoRunning:false,expr:'A'},
 {id:'cont',on:true,name:'Contingency',op:'+',mode:'pct',pct:'',autoRunning:false,expr:'A',autoSlab:true,useSlabFloor:true}
];
const defDeHsrCharges=()=>PREFS.defHsrCharges?JSON.parse(JSON.stringify(PREFS.defHsrCharges)):[
 {id:'dc1',on:true,name:'Contingency Charges',op:'+',mode:'pct',pct:PREFS.deCont,autoRunning:false,expr:'A1'},
 {id:'dc2',on:true,name:'Departmental Charges',op:'+',mode:'pct',pct:PREFS.deDept,autoRunning:false,expr:'A1'},
 {id:'dc3',on:true,name:'GST Charges',op:'+',mode:'pct',pct:PREFS.deGst,autoRunning:true,expr:'A1'}
];
const defDeNsCharges=()=>PREFS.defNsCharges?JSON.parse(JSON.stringify(PREFS.defNsCharges)):[
 {id:'ns_gst',on:true,name:'GST Charges',op:'+',mode:'pct',pct:PREFS.deGst,autoRunning:false,expr:'A2'}
];
const defDeCharges=()=>defDeHsrCharges();
const defBillState=()=>({
 id:'bill_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),
 billType:'running',billMode:'incremental',title:'1st R.A. Bill',date:new Date().toISOString().slice(0,10),tenderPct:PREFS.billTend||0,
 escAmt:0,prevSecAdv:0,newSecAdv:0,sdPct:PREFS.billSd??5,itPct:PREFS.billIt??2,lcPct:PREFS.billLc??1,tdsGstPct:PREFS.billTds??2,coopPct:PREFS.billCoop??1,
 prevSd:0,prevIt:0,prevLc:0,prevTds:0,prevCoop:0,
 alreadyPaid:0,secAdvRec:0,recAmt:0,ldAmt:0,
 items:[]
});
const defDnitState=()=>({
 tenderId:'',agency:'',agreementNo:'',tenderPct:PREFS.billTend||0,
 date:new Date().toISOString().slice(0,10),
 items:[]
});
const defVariationState=(num=1)=>({
 id:'var_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),
 varNo:num,title:`Variation ${num}`,date:new Date().toISOString().slice(0,10),
 tenderPct:PREFS.billTend||0,allotmentNo:'',remarks:'',appliedToDnit:false,
 items:[]
});

// Unit-aware Haryana PWD starter factor templates (standard Ch. 1/2 resource IDs; hydrated live from catalog)
window.CM_PWD_FACTOR_TEMPLATES=[
 {id:'pcc_148',label:'PCC 1:4:8',unitMatch:/cum|cu\.?m|m3/i,baseQty:1,rows:[
  {code:'B0029',kind:'Material',qty:0.17,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0036',kind:'Material',qty:0.47,name:'Coarse sand (zone III)',unit:'cum'},
  {code:'B0017',kind:'Material',qty:0.94,name:'Stone Aggregate 40 mm',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.10,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.63,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.70,name:'Bhisti',unit:'Per day'}
 ]},
 {id:'pcc_124',label:'PCC 1:2:4',unitMatch:/cum|cu\.?m|m3/i,baseQty:1,rows:[
  {code:'B0029',kind:'Material',qty:0.32,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0036',kind:'Material',qty:0.45,name:'Coarse sand (zone III)',unit:'cum'},
  {code:'B0019',kind:'Material',qty:0.89,name:'Stone Aggregate 20 mm',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.10,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.63,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.70,name:'Bhisti',unit:'Per day'},
  {code:'PM001',kind:'Machinery',qty:0.07,name:'Concrete Mixer 0.25–0.40 cum',unit:'Per day'},
  {code:'PM009',kind:'Machinery',qty:0.07,name:'Needle Vibrator 40 mm',unit:'Per day'}
 ]},
 {id:'rcc_m20_m25',label:'RCC M20/M25',unitMatch:/cum|cu\.?m|m3/i,baseQty:1,rows:[
  {code:'B0029',kind:'Material',qty:0.40,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0036',kind:'Material',qty:0.43,name:'Coarse sand (zone III)',unit:'cum'},
  {code:'B0019',kind:'Material',qty:0.86,name:'Stone Aggregate 20 mm',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.17,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.63,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.90,name:'Bhisti',unit:'Per day'},
  {code:'PM001',kind:'Machinery',qty:0.07,name:'Concrete Mixer 0.25–0.40 cum',unit:'Per day'},
  {code:'PM009',kind:'Machinery',qty:0.07,name:'Needle Vibrator 40 mm',unit:'Per day'}
 ]},
 {id:'brick_16',label:'Brickwork 1:6',unitMatch:/cum|cu\.?m|m3/i,baseQty:1,rows:[
  {code:'B0154',kind:'Material',qty:0.494,name:'Bricks class 7.5',unit:'1000 Nos.'},
  {code:'B0029',kind:'Material',qty:0.0625,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0037',kind:'Material',qty:0.26,name:'Fine sand (zone IV)',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.70,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.40,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.20,name:'Bhisti',unit:'Per day'}
 ]},
 {id:'earth_exc',label:'Earthwork Excav.',unitMatch:/cum|cu\.?m|m3/i,baseQty:10,rows:[
  {code:'LB008',kind:'Labour',qty:3.33,name:'Beldar',unit:'Per day'},
  {code:'LB009',kind:'Labour',qty:1.67,name:'Coolie',unit:'Per day'},
  {code:'LB020',kind:'Labour',qty:0.50,name:'Mate',unit:'Per day'}
 ]},
 {id:'plaster_12_14',label:'12mm Plaster 1:4',unitMatch:/sqm|sq\.?m|m2/i,baseQty:10,rows:[
  {code:'B0029',kind:'Material',qty:0.054,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0037',kind:'Material',qty:0.15,name:'Fine sand (zone IV)',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.67,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:0.86,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.67,name:'Bhisti',unit:'Per day'}
 ]},
 {id:'plaster_12_16',label:'12mm Plaster 1:6',unitMatch:/sqm|sq\.?m|m2/i,baseQty:10,rows:[
  {code:'B0029',kind:'Material',qty:0.036,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0037',kind:'Material',qty:0.15,name:'Fine sand (zone IV)',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.67,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:0.86,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.67,name:'Bhisti',unit:'Per day'}
 ]},
 {id:'tile_floor',label:'Tile Flooring',unitMatch:/sqm|sq\.?m|m2/i,baseQty:10,rows:[
  {code:'B0029',kind:'Material',qty:0.11,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0036',kind:'Material',qty:0.22,name:'Coarse sand (zone III)',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:1.20,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.50,name:'Beldar',unit:'Per day'},
  {code:'LB002',kind:'Labour',qty:0.40,name:'Bhisti',unit:'Per day'}
 ]},
 {id:'paint_2c',label:'2-Coat Paint',unitMatch:/sqm|sq\.?m|m2/i,baseQty:10,rows:[
  {code:'LB035',kind:'Labour',qty:0.54,name:'Painter',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:0.54,name:'Beldar',unit:'Per day'}
 ]},
 {id:'tmt_steel',label:'TMT Reinforcement',unitMatch:/quintal|qtl|kg|mt|tonne/i,baseQty:1,rows:[
  {code:'B0041',kind:'Material',qty:1.05,name:'TMT bars Fe-500D',unit:'Quintal'},
  {code:'LB011',kind:'Labour',qty:1.00,name:'Blacksmith / Bar Bender',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.00,name:'Beldar',unit:'Per day'}
 ]},
 {id:'pipe_kerb',label:'Pipe / Kerb Laying',unitMatch:/rmt|metre|meter|rm\b/i,baseQty:10,rows:[
  {code:'B0029',kind:'Material',qty:0.025,name:'Portland Cement (OPC-43 Grade)',unit:'Tonne'},
  {code:'B0036',kind:'Material',qty:0.07,name:'Coarse sand (zone III)',unit:'cum'},
  {code:'LB032',kind:'Labour',qty:0.50,name:'Mason (average)',unit:'Per day'},
  {code:'LB008',kind:'Labour',qty:1.20,name:'Beldar',unit:'Per day'}
 ]}
];
