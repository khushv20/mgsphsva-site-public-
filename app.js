(function App() {
	'use strict';

	// Utilities (no globals)
	const utils = (function () {
		const storage = {
			get(key, fallback) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : (fallback ?? null); } catch(e){ console.warn('localStorage get failed', e); return fallback ?? null; } },
			set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch(e){ console.warn('localStorage set failed', e); } }
		};
		function nextUnionId(){ const year=new Date().getFullYear(); const key=`unionCounter_${year}`; const current=Number(localStorage.getItem(key)||'0')+1; localStorage.setItem(key,String(current)); const num=String(current).padStart(4,'0'); return `${year}/MGSPHSVA/${num}`; }
		function generateId(prefix){ return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`; }
		function formatCurrency(num){ const n=Number(num)||0; return `₹${n.toLocaleString('en-IN')}`; }
		function download(filename, text){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'})); a.download=filename; document.body.appendChild(a); a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); document.body.removeChild(a); }
		function formPersist(form, key){ const saved=storage.get(key,{}); Array.from(form.elements).forEach(el=>{ if(!el.name&&!el.id) return; const k=el.name||el.id; if(saved[k]!=null) el.value=saved[k]; }); form.addEventListener('input',()=>{ const data={}; Array.from(form.elements).forEach(el=>{ if(!el.name&&!el.id) return; const k=el.name||el.id; data[k]=el.value; }); storage.set(key,data); }); form.addEventListener('reset',()=>storage.set(key,{})); form.addEventListener('submit',()=>storage.set(key,{})); }
		function tableComponent(container, columns, rows){ const table=document.createElement('table'); table.className='table'; const thead=document.createElement('thead'); thead.innerHTML=`<tr>${columns.map(c=>`<th>${c.label}</th>`).join('')}</tr>`; table.appendChild(thead); const tbody=document.createElement('tbody'); rows.forEach(r=>{ const tr=document.createElement('tr'); columns.forEach(c=>{ const td=document.createElement('td'); td.innerHTML=c.render?c.render(r):(r[c.key]??''); tr.appendChild(td); }); tbody.appendChild(tr); }); table.appendChild(tbody); container.innerHTML=''; container.appendChild(table); }
		function svgBarChart(container, dataPairs){ const width=520, height=220, padding=32; const max=Math.max(1,...dataPairs.map(d=>d[1])); const barW=(width-padding*2)/Math.max(1,dataPairs.length); const NS='http://www.w3.org/2000/svg'; const svg=document.createElementNS(NS,'svg'); svg.setAttribute('viewBox',`0 0 ${width} ${height}`); const bg=document.createElementNS(NS,'rect'); bg.setAttribute('x','0'); bg.setAttribute('y','0'); bg.setAttribute('width',width); bg.setAttribute('height',height); bg.setAttribute('rx','12'); bg.setAttribute('fill','rgba(255,255,255,0.03)'); svg.appendChild(bg); dataPairs.forEach((pair,idx)=>{ const [label,val]=pair; const h=(val/max)*(height-padding*2); const rect=document.createElementNS(NS,'rect'); rect.setAttribute('x',(padding+idx*barW+6).toFixed(1)); rect.setAttribute('y',(height-padding-h).toFixed(1)); rect.setAttribute('width',Math.max(8,barW-12).toFixed(1)); rect.setAttribute('height',Math.max(2,h).toFixed(1)); rect.setAttribute('fill','#1e6091'); svg.appendChild(rect); const text=document.createElementNS(NS,'text'); text.setAttribute('x',(padding+idx*barW+barW/2).toFixed(1)); text.setAttribute('y',(height-padding+14).toFixed(1)); text.setAttribute('fill','#b3c7e6'); text.setAttribute('font-size','10'); text.setAttribute('text-anchor','middle'); text.textContent=String(label).slice(0,12); svg.appendChild(text); }); container.innerHTML=''; container.appendChild(svg); }
		function svgLineChart(container, points, options) {
			const width = options?.width || 520;
			const height = options?.height || 220;
			const padding = 32;
			const maxY = Math.max(1, ...points.map(p => p[1]));
			const maxX = Math.max(1, ...points.map(p => p[0]));
			const svgNS = 'http://www.w3.org/2000/svg';
			const svg = document.createElementNS(svgNS, 'svg');
			svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
			const poly = document.createElementNS(svgNS, 'polyline');
			poly.setAttribute('fill', 'none');
			poly.setAttribute('stroke', '#b3c7e6');
			poly.setAttribute('stroke-width', '2');
			const pts = points.map(([x, y]) => {
				const px = 32 + (x / maxX) * (width - padding * 2);
				const py = height - padding - (y / maxY) * (height - padding * 2);
				return `${px},${py}`;
			}).join(' ');
			poly.setAttribute('points', pts);
			svg.appendChild(poly);
			container.innerHTML = '';
			container.appendChild(svg);
		}
		function getSettings(){ return storage.get('appSettings',{ dataSaver:false, admin:false, diaryDate: new Date().toISOString().slice(0,10), memberPhone:null }); }
		function setSettings(next){ storage.set('appSettings',{ ...(getSettings()||{}), ...next }); }
		function dataSaverOn(){ return !!getSettings().dataSaver; }
		function compressDataUrl(dataUrl, maxSize=640, quality=0.6){ return new Promise(resolve=>{ const img=new Image(); img.onload=()=>{ const scale=Math.min(1,maxSize/Math.max(img.width,img.height)); const w=Math.max(1,Math.round(img.width*scale)); const h=Math.max(1,Math.round(img.height*scale)); const c=document.createElement('canvas'); c.width=w; c.height=h; const ctx=c.getContext('2d'); ctx.drawImage(img,0,0,w,h); try{ resolve(c.toDataURL('image/jpeg',quality)); } catch(e){ resolve(dataUrl); } }; img.onerror=()=>resolve(dataUrl); img.src=dataUrl; }); }
		return { storage, nextUnionId, generateId, formatCurrency, download, formPersist, tableComponent, svgBarChart, getSettings, setSettings, dataSaverOn, compressDataUrl };
	})();

	const KEYS = { VENDORS:'vendorsDB', TXNS:'transactionsDB', ACTIVITIES:'activitiesDB', COMMUNICATIONS:'communicationsDB' };

	// Auth Module - OTP based for both Admin and Member
	const authModule=(function(){ 
		let otpCode=null, lastFocused=null, currentLoginType=null; 
		
		function open(loginType='member'){ 
			currentLoginType = loginType;
			const m=document.getElementById('authModal'); 
			lastFocused=document.activeElement; 
			m.setAttribute('aria-hidden','false'); 
			document.getElementById('authTitle').textContent = loginType === 'admin' ? 'Admin Login - OTP' : 'Member Login - OTP';
			setTimeout(()=>document.getElementById('phone').focus(),0);
		} 
		
		function close(){ 
			const m=document.getElementById('authModal'); 
			if(lastFocused&&lastFocused.focus) lastFocused.focus(); 
			setTimeout(()=>m.setAttribute('aria-hidden','true'),0);
			currentLoginType = null;
		} 
		
		function sendOTP(p){ 
			otpCode=String(Math.floor(1000+Math.random()*9000)); 
			console.log('Simulated OTP for',p,'=>',otpCode); 
			alert('OTP sent (simulated). Check console.'); 
		} 
		
		function verify(i){ 
			const ok=i===otpCode; 
			if(ok){ 
				close(); 
				if(currentLoginType === 'admin') {
					utils.setSettings({admin:true, adminPhone: document.getElementById('phone').value});
					adminModule.enable(true);
					alert('Admin verified! Welcome.');
				} else {
					utils.setSettings({memberPhone: document.getElementById('phone').value});
					alert('Member verified! Welcome.');
				}
				gateByRole();
			} 
			return ok; 
		} 
		
		function init(){ 
			document.querySelectorAll('[data-open-auth]').forEach(b=>b.addEventListener('click',()=>open('member'))); 
			document.getElementById('adminLoginBtn').addEventListener('click',()=>open('admin'));
			document.getElementById('memberLoginBtn').addEventListener('click',()=>open('member'));
			document.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',close)); 
			const f=document.getElementById('authForm'); 
			utils.formPersist(f,'form_auth'); 
			document.getElementById('sendOtp').addEventListener('click',()=>{ 
				const ph=document.getElementById('phone'); 
				if(!/^\d{10}$/.test(ph.value)){ 
					const el=document.querySelector('[data-error-for="phone"]'); 
					if(el) el.textContent='Enter 10-digit number'; 
					return;
				} 
				const el=document.querySelector('[data-error-for="phone"]'); 
				if(el) el.textContent=''; 
				sendOTP(ph.value); 
			}); 
			f.addEventListener('submit',e=>{ 
				e.preventDefault(); 
				const otp=document.getElementById('otp').value.trim(); 
				if(!/^\d{4}$/.test(otp)){ 
					alert('Enter 4-digit OTP'); 
					return;
				} 
				if(!verify(otp)) alert('Invalid OTP'); 
			}); 
		} 
		return { init }; 
	})();
	
	const adminModule=(function(){ 
		function enable(on){ 
			['verifySelected','acceptSelected','pauseSelected','removeSelected','exportMembers'].forEach(id=>{ 
				const el=document.getElementById(id); 
				if(el) el.disabled=!on; 
			}); 
			const s=document.getElementById('adminStatus'); 
			if(s) s.textContent = on ? 'Admin mode enabled' : 'Admin mode locked'; 
		} 
		function init(){ 
			enable(!!utils.getSettings().admin); 
		} 
		return { init, enable }; 
	})();

	function gateByRole(){
		const settings=utils.getSettings();
		const isAdmin=!!settings.admin;
		const memberPhone=settings.memberPhone;
		const isLoggedIn = isAdmin || memberPhone;
		
		// Show/hide navigation based on login status
		document.querySelectorAll('.nav-link[data-nav]').forEach(el=>{
			const navTarget = el.getAttribute('data-nav');
			if(navTarget === 'public') {
				el.style.display = 'inline-block'; // Always show public
			} else if(navTarget === 'home') {
				el.style.display = isLoggedIn ? 'none' : 'inline-block'; // Hide home when logged in
			} else {
				el.style.display = isLoggedIn ? 'inline-block' : 'none'; // Show other navs only when logged in
			}
		});
		
		// Show/hide sections based on role
		document.querySelectorAll('[data-role="admin"], #finance, #activities, #comms').forEach(el=>{
			if(el.tagName==='BUTTON') el.style.display=isAdmin?'inline-block':'none'; 
			else el.style.display=isAdmin?'block':'none';
		});
		
		document.querySelectorAll('[data-role="member"], #my, #register, #communications').forEach(el=>{
			if(el.tagName==='BUTTON') el.style.display=memberPhone?'inline-block':'none'; 
			else el.style.display=memberPhone?'block':'none';
		});
		
		// Show/hide login buttons
		document.getElementById('adminLoginBtn').style.display = isAdmin ? 'none' : 'inline-block';
		document.getElementById('memberLoginBtn').style.display = memberPhone ? 'none' : 'inline-block';
		
		// Set default active section
		if(!isLoggedIn) {
			navigate('public');
		} else if(isAdmin) {
			navigate('hr');
		} else {
			navigate('my');
		}
	}

	// Navigation function
	function navigate(id){
		document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
		const target = document.getElementById(id);
		if(target) target.classList.add('active');
		window.scrollTo({top:0,behavior:'smooth'});
	}

	// Certificate Generation
	function generateCertificate(member){ const dateStr=new Date().toLocaleDateString('en-IN'); const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Evidence of Vending — ${member.memberName}</title><style> body{font-family: Arial, sans-serif; color:#111; padding:24px;} .wrap{max-width:820px;margin:0 auto;border:2px solid #9aa; padding:24px;} .head{display:flex;align-items:center;gap:16px;border-bottom:2px solid #9aa;padding-bottom:12px;margin-bottom:16px;} .head img{height:64px;width:auto} h1{font-size:22px;margin:0} .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px} .photo{width:140px;height:140px;border:1px solid #999;object-fit:cover} .signs{display:flex;justify-content:space-between;margin-top:40px} .sign{border-top:1px solid #333;padding-top:4px;min-width:180px;text-align:center} .muted{color:#555} .badge{background:#b11818;color:#fff;display:inline-block;padding:4px 10px;border-radius:999px;font-weight:700} </style></head><body><div class="wrap"><div class="head"><img src="${location.origin}/logo.svg" alt="MGSPHSVA"><div><div class="badge">MGSPHSVA</div><h1>Evidence of Vending Certificate</h1><div class="muted">Issued on ${dateStr}</div></div></div><div class="grid"><div><p><strong>Vendor Name:</strong> ${member.memberName}</p><p><strong>Unique ID:</strong> ${member.memberId}</p><p><strong>Market:</strong> ${member.memberMarket}</p><p><strong>Trade:</strong> ${member.memberTrade}</p><p><strong>Vending Since:</strong> ${member.vendingSince || '-'}</p><p><strong>Membership Date:</strong> ${member.membershipDate || '-'}</p></div><div><img class="photo" src="${member.photo || (location.origin+'/favicon.svg')}" alt="Photo"></div></div><div class="signs"><div class="sign">President, MGSPHSVA</div><div class="sign">General Secretary, MGSPHSVA</div></div></div><script>window.print()</script></body></html>`; const w=window.open('','_blank'); w.document.open(); w.document.write(html); w.document.close(); }

	// HR Module
	const hrModule=(function(){ 
		let mediaStream; 
		function init(){ 
			document.querySelectorAll('.nav-link').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.nav))); 
			document.querySelectorAll('[data-scroll-to]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.scrollTo))); 
			const f=document.getElementById('memberForm'); 
			utils.formPersist(f,'form_member'); 
			const idField=document.getElementById('memberId'); 
			idField.value=utils.nextUnionId(); 
			f.addEventListener('reset',()=>{ idField.value=utils.nextUnionId(); hidePreview(); stopCamera(); }); 
			f.addEventListener('submit', onSubmit); 
			document.getElementById('startCamera').addEventListener('click', startCamera); 
			document.getElementById('capturePhoto').addEventListener('click', capturePhoto); 
			document.getElementById('photoUpload').addEventListener('change', onUploadPhoto); 
			document.getElementById('verifySelected').addEventListener('click', verifySelected); 
			document.getElementById('acceptSelected').addEventListener('click', acceptSelected); 
			document.getElementById('pauseSelected').addEventListener('click', pauseSelected); 
			document.getElementById('removeSelected').addEventListener('click', removeSelected); 
			document.getElementById('exportMembers').addEventListener('click', exportMembers); 
			document.getElementById('uploadMembers').addEventListener('change', uploadMembers); 
			renderMembers(); 
		} 
		function onSubmit(e){ 
			e.preventDefault(); 
			const fields=['memberId','memberName','memberMarket','memberTrade','vendingSince','membershipDate','religion','caste']; 
			const data={}; 
			let valid=true; 
			fields.forEach(f=>{ 
				const el=document.getElementById(f); 
				const val=(el.value||'').trim(); 
				data[f]=val; 
				if(el.hasAttribute('required') && !val){ 
					const err=document.querySelector(`[data-error-for="${f}"]`); 
					if(err) err.textContent='Required'; 
					valid=false; 
				} else { 
					const err=document.querySelector(`[data-error-for="${f}"]`); 
					if(err) err.textContent=''; 
				} 
			}); 
			const photo=document.getElementById('photoPreview'); 
			if(photo && photo.src) data.photo=photo.src; 
			if(!valid) return; 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			db.push({ ...data, verified:false, lifecycle:[{ t:Date.now(), event:'Registered' }] }); 
			utils.storage.set(KEYS.VENDORS, db); 
			alert('Member added'); 
			(/** @type {HTMLFormElement} */(e.target)).reset(); 
			renderMembers(); 
			stopCamera(); 
			hidePreview(); 
			document.getElementById('memberId').value=utils.nextUnionId(); 
		} 
		function renderMembers(){ 
			const container=document.getElementById('membersTable'); 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			utils.tableComponent(container,[ 
				{key:'memberId',label:'ID'}, 
				{key:'memberName',label:'Name'}, 
				{key:'memberMarket',label:'Market'}, 
				{key:'memberTrade',label:'Trade'}, 
				{key:'membershipDate',label:'Member Since'}, 
				{key:'status',label:'Status', render:r=>r.status || 'pending'}, 
				{key:'cert',label:'Certificate', render:r=>`<button class=\"btn small\" data-cert-id=\"${r.memberId}\">Generate</button>` }, 
				{key:'edit',label:'Edit', render:r=>`<button class=\"btn small\" data-edit-id=\"${r.memberId}\" data-role=\"admin\">Edit</button>` }, 
				{key:'del',label:'Delete', render:r=>`<button class=\"btn small outline\" data-del-id=\"${r.memberId}\" data-role=\"admin\">Delete</button>` }, 
				{key:'actions',label:'Actions', render:r=>`<label><input type=\"checkbox\" data-select-id=\"${r.memberId}\"> Select</label>` } 
			], db); 
			container.querySelectorAll('[data-cert-id]').forEach(b=>b.addEventListener('click',()=>{ 
				const id=b.getAttribute('data-cert-id'); 
				const m=db.find(x=>x.memberId===id); 
				if(m) generateCertificate(m); 
			})); 
			renderTimeline(); 
		} 
		function renderTimeline(){ 
			const list=document.getElementById('memberTimeline'); 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			list.innerHTML = db.slice(-6).map(m=>`<li><strong>${m.memberName}</strong> — ${m.lifecycle[m.lifecycle.length-1]?.event || 'Updated'} <small>(${new Date(m.lifecycle[m.lifecycle.length-1]?.t || Date.now()).toLocaleString()})</small></li>`).join(''); 
		} 
		async function startCamera(){ 
			try{ 
				mediaStream=await navigator.mediaDevices.getUserMedia({ video:{ facingMode:'user' } }); 
				const vid=document.getElementById('cameraPreview'); 
				vid.srcObject=mediaStream; 
				document.getElementById('photoPreview').style.display='none'; 
			} catch(e){ 
				alert('Camera not available. Use upload.'); 
			} 
		} 
		function stopCamera(){ 
			if(!mediaStream) return; 
			mediaStream.getTracks().forEach(t=>t.stop()); 
			mediaStream=null; 
		} 
		async function capturePhoto(){ 
			const video=document.getElementById('cameraPreview'); 
			if(!video||!mediaStream) return; 
			const canvas=document.getElementById('photoCanvas'); 
			canvas.width=video.videoWidth; 
			canvas.height=video.videoHeight; 
			const ctx=canvas.getContext('2d'); 
			ctx.drawImage(video,0,0); 
			let dataUrl=canvas.toDataURL('image/png'); 
			dataUrl=await utils.compressDataUrl(dataUrl,640,0.6); 
			document.getElementById('photoPreview').src=dataUrl; 
			document.getElementById('photoPreview').style.display='block'; 
		} 
		function onUploadPhoto(e){ 
			const file=e.target.files[0]; 
			if(!file) return; 
			const reader=new FileReader(); 
			reader.onload=()=>{ 
				(async()=>{ 
					let dataUrl=reader.result; 
					if(typeof dataUrl==='string'){ 
						dataUrl=await utils.compressDataUrl(dataUrl,640,0.6); 
					} 
					document.getElementById('photoPreview').src=dataUrl; 
					document.getElementById('photoPreview').style.display='block'; 
				})(); 
			}; 
			reader.readAsDataURL(file); 
		} 
		function hidePreview(){ 
			const img=document.getElementById('photoPreview'); 
			img.src=''; 
			img.style.display='none'; 
		} 
		function verifySelected(){ 
			const ids=Array.from(document.querySelectorAll('[data-select-id]:checked')).map(i=>i.getAttribute('data-select-id')); 
			if(!ids.length){ 
				alert('Select at least one.'); 
				return; 
			} 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			const updated=db.map(m=>ids.includes(m.memberId)?{ ...m, verified:true, lifecycle:[...(m.lifecycle||[]), { t:Date.now(), event:'Verified' }] }:m); 
			utils.storage.set(KEYS.VENDORS, updated); 
			renderMembers(); 
		} 
		function acceptSelected(){ 
			const ids=Array.from(document.querySelectorAll('[data-select-id]:checked')).map(i=>i.getAttribute('data-select-id')); 
			if(!ids.length){ alert('Select at least one.'); return; } 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			const updated=db.map(m=>ids.includes(m.memberId)?{ ...m, status:'active', lifecycle:[...(m.lifecycle||[]), { t:Date.now(), event:'Accepted' }] }:m); 
			utils.storage.set(KEYS.VENDORS, updated); 
			renderMembers(); 
		} 
		function pauseSelected(){ 
			const ids=Array.from(document.querySelectorAll('[data-select-id]:checked')).map(i=>i.getAttribute('data-select-id')); 
			if(!ids.length){ alert('Select at least one.'); return; } 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			const updated=db.map(m=>ids.includes(m.memberId)?{ ...m, status:'paused', lifecycle:[...(m.lifecycle||[]), { t:Date.now(), event:'Paused' }] }:m); 
			utils.storage.set(KEYS.VENDORS, updated); 
			renderMembers(); 
		} 
		function removeSelected(){ 
			const ids=Array.from(document.querySelectorAll('[data-select-id]:checked')).map(i=>i.getAttribute('data-select-id')); 
			if(!ids.length){ alert('Select at least one.'); return; } 
			if(!confirm('Are you sure you want to remove selected members?')) return; 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			const updated=db.filter(m=>!ids.includes(m.memberId)); 
			utils.storage.set(KEYS.VENDORS, updated); 
			renderMembers(); 
		} 
		function uploadMembers(e){ 
			const file=e.target.files[0]; 
			if(!file) return; 
			const reader=new FileReader(); 
			reader.onload=()=>{ 
				const csv=reader.result; 
				const lines=csv.split('\n'); 
				const headers=lines[0].split(',').map(h=>h.trim().replace(/"/g,'')); 
				const db=utils.storage.get(KEYS.VENDORS, []); 
				for(let i=1;i<lines.length;i++){ 
					const values=lines[i].split(',').map(v=>v.trim().replace(/"/g,'')); 
					if(values.length>=headers.length){ 
						const member={}; 
						headers.forEach((h,idx)=>{ 
							if(values[idx]) member[h]=values[idx]; 
						}); 
						if(member.memberName){ 
							member.memberId=member.memberId || utils.nextUnionId(); 
							member.status=member.status || 'pending'; 
							member.lifecycle=[{ t:Date.now(), event:'Uploaded' }]; 
							db.push(member); 
						} 
					} 
				} 
				utils.storage.set(KEYS.VENDORS, db); 
				renderMembers(); 
				alert('Members uploaded successfully'); 
			}; 
			reader.readAsText(file); 
		} 
		function exportMembers(){ 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			const cols=['memberId','memberName','memberMarket','memberTrade','vendingSince','membershipDate','religion','caste','status']; 
			const csv=[cols.join(',')].concat(db.map(m=>cols.map(c=>JSON.stringify(m[c] ?? '')).join(','))).join('\n'); 
			utils.download('members.csv', csv); 
		} 
		return { init }; 
	})();

	// Finance Module
	const financeModule=(function(){ 
		function init(){ 
			utils.formPersist(document.getElementById('ledgerForm'),'form_ledger'); 
			document.getElementById('ledgerForm').addEventListener('submit', addTxn); 
			utils.formPersist(document.getElementById('feesForm'),'form_fees'); 
			document.getElementById('feesForm').addEventListener('submit', recordFee); 
			document.getElementById('publicFees').addEventListener('change', toggleTransparency); 
			render(); 
		} 
		function addTxn(e){ 
			e.preventDefault(); 
			const type=document.getElementById('txnType').value; 
			const amount=Number(document.getElementById('txnAmount').value); 
			const note=document.getElementById('txnNote').value.trim(); 
			if(!type||!amount||!note){ setError('ledger','Fill all fields'); return;} 
			setError('ledger',''); 
			const db=utils.storage.get(KEYS.TXNS, []); 
			db.push({ id:utils.generateId('TXN'), type, amount, note, t:Date.now() }); 
			utils.storage.set(KEYS.TXNS, db); 
			(/** @type {HTMLFormElement} */(e.target)).reset(); 
			render(); 
		} 
		function recordFee(e){ 
			e.preventDefault(); 
			const id=document.getElementById('feeMemberId').value.trim(); 
			const amount=Number(document.getElementById('feeAmount').value); 
			if(!id||!amount) return; 
			const db=utils.storage.get(KEYS.TXNS, []); 
			db.push({ id:utils.generateId('FEE'), type:'fee', memberId:id, amount, t:Date.now() }); 
			utils.storage.set(KEYS.TXNS, db); 
			render(); 
		} 
		function toggleTransparency(e){ 
			const settings=utils.getSettings(); 
			settings.publicFees=!!e.target.checked; 
			utils.setSettings(settings); 
			render(); 
		} 
		function render(){ 
			const tx=utils.storage.get(KEYS.TXNS, []); 
			const ledgerEl=document.getElementById('ledgerTable'); 
			utils.tableComponent(ledgerEl,[{key:'id',label:'ID'},{key:'type',label:'Type'},{key:'amount',label:'Amount',render:r=>utils.formatCurrency(r.amount)},{key:'note',label:'Note'},{key:'t',label:'Date',render:r=>new Date(r.t).toLocaleString()}], tx.filter(t=>t.type!=='fee')); 
			const feesEl=document.getElementById('feesTable'); 
			const settings=utils.getSettings(); 
			const publicOn=!!settings.publicFees; 
			const fees=tx.filter(t=>t.type==='fee'); 
			utils.tableComponent(feesEl,[{key:'memberId',label:'Member'},{key:'amount',label:'Amount',render:r=>utils.formatCurrency(r.amount)},{key:'t',label:'Date',render:r=>new Date(r.t).toLocaleDateString()},{key:'public',label:'Public',render:()=>publicOn?'Yes':'No'}], fees); 
			const receipts=tx.filter(t=>t.type==='receipt').reduce((a,b)=>a+b.amount,0); 
			const exp=tx.filter(t=>t.type==='expenditure').reduce((a,b)=>a+b.amount,0); 
			utils.svgBarChart(document.getElementById('financeChart'),[['Receipts',receipts],['Expenditures',exp]]); 
		} 
		function setError(key,msg){ const el=document.querySelector(`[data-error-for=\"${key}\"]`); if(el) el.textContent=msg; } 
		return { init }; 
	})();



	const commsModule=(function(){ 
		function init(){ 
			document.getElementById('waForm').addEventListener('submit', openWhatsApp); 
			renderBroadcast(); 
			document.getElementById('shareBtn').addEventListener('click', shareSite); 
		} 
		function openWhatsApp(e){ 
			e.preventDefault(); 
			const message = document.getElementById('waText').value.trim();
			const group = document.getElementById('waGroup').value.trim();
			if(!message || !group) {
				alert('Please fill in both message and group fields');
				return;
			}
			
			// Save communication to database
			const communications = utils.storage.get(KEYS.COMMUNICATIONS, []);
			communications.push({
				id: utils.generateId('COMM'),
				title: `Message to ${group}`,
				message: message,
				group: group,
				date: new Date().toISOString().slice(0,10),
				t: Date.now()
			});
			utils.storage.set(KEYS.COMMUNICATIONS, communications);
			
			const msg=encodeURIComponent(message+' #'+group); 
			const url=`https://wa.me/?text=${msg}`; 
			window.open(url,'_blank'); 
			
			// Clear form
			document.getElementById('waText').value = '';
			document.getElementById('waGroup').value = '';
		} 
		function renderBroadcast(){ 
			const list=document.getElementById('broadcastList'); 
			const vendors=utils.storage.get(KEYS.VENDORS, []); 
			const groups=vendors.reduce((acc,v)=>{ const k=v.memberMarket||'Unknown'; (acc[k]=acc[k]||[]).push(v); return acc; },{}); 
			list.innerHTML = Object.entries(groups).map(([g,vs])=>`<div><strong>${g}</strong> — ${vs.length} members</div>`).join(''); 
		} 
		function shareSite(){ 
			if(navigator.share){ 
				navigator.share({ title:'MGSPHSVA', text:'Support Meghalaya Street Vendors', url:location.href }).catch(()=>{}); 
			} else { 
				alert('Copy this link and share: '+location.href); 
			} 
		} 
		return { init }; 
	})();

	// Activities Module
	const activitiesModule=(function(){ 
		function init(){ 
			utils.formPersist(document.getElementById('activityForm'),'form_activity'); 
			document.getElementById('activityForm').addEventListener('submit', addActivity); 
			document.getElementById('generateReport').addEventListener('click', generateAnnualReport); 
			render(); 
		} 
		function addActivity(e){ 
			e.preventDefault(); 
			const title=document.getElementById('activityTitle').value.trim(); 
			const type=document.getElementById('activityType').value; 
			const date=document.getElementById('activityDate').value; 
			const description=document.getElementById('activityDescription').value.trim(); 
			const participants=Number(document.getElementById('activityParticipants').value); 
			if(!title||!type||!date||!description||isNaN(participants)){ 
				alert('Fill all fields'); 
				return;
			} 
			const db=utils.storage.get(KEYS.ACTIVITIES, []); 
			db.push({ id:utils.generateId('ACT'), title, type, date, description, participants, t:Date.now() }); 
			utils.storage.set(KEYS.ACTIVITIES, db); 
			(/** @type {HTMLFormElement} */(e.target)).reset(); 
			render(); 
		} 
		function render(){ 
			const activities=utils.storage.get(KEYS.ACTIVITIES, []); 
			utils.tableComponent(document.getElementById('activitiesTable'),[
				{key:'title',label:'Title'},
				{key:'type',label:'Type'},
				{key:'date',label:'Date'},
				{key:'participants',label:'Participants'},
				{key:'t',label:'Recorded',render:r=>new Date(r.t).toLocaleDateString()}
			], activities.slice().reverse()); 
		} 
		function generateAnnualReport(){ 
			const year=document.getElementById('reportYear').value; 
			const activities=utils.storage.get(KEYS.ACTIVITIES, []).filter(a=>a.date.startsWith(year)); 
			const vendors=utils.storage.get(KEYS.VENDORS, []); 
			const transactions=utils.storage.get(KEYS.TXNS, []).filter(t=>new Date(t.t).getFullYear()==year); 
			const receipts=transactions.filter(t=>t.type==='receipt').reduce((a,b)=>a+b.amount,0); 
			const expenditures=transactions.filter(t=>t.type==='expenditure').reduce((a,b)=>a+b.amount,0); 
			const totalParticipants=activities.reduce((a,b)=>a+b.participants,0); 
			const report=`MGSPHSVA Annual Report ${year}\n\n`+
				`MEMBERSHIP:\n`+
				`Total Members: ${vendors.length}\n`+
				`New Members: ${vendors.filter(v=>v.membershipDate?.startsWith(year)).length}\n\n`+
				`ACTIVITIES:\n`+
				`Total Activities: ${activities.length}\n`+
				`Total Participants: ${totalParticipants}\n`+
				`Meetings: ${activities.filter(a=>a.type==='meeting').length}\n`+
				`Trainings: ${activities.filter(a=>a.type==='training').length}\n`+
				`Events: ${activities.filter(a=>a.type==='event').length}\n\n`+
				`FINANCES:\n`+
				`Total Receipts: ${utils.formatCurrency(receipts)}\n`+
				`Total Expenditures: ${utils.formatCurrency(expenditures)}\n`+
				`Net Balance: ${utils.formatCurrency(receipts-expenditures)}\n\n`+
				`ACTIVITY DETAILS:\n`+
				activities.map(a=>`${a.date}: ${a.title} (${a.type}) - ${a.participants} participants`).join('\n'); 
			utils.download(`MGSPHSVA_Annual_Report_${year}.txt`, report); 
		} 
		return { init }; 
	})();

	// Member Registration Module
	const memberRegistrationModule=(function(){ 
		function init(){ 
			utils.formPersist(document.getElementById('memberRegistrationForm'),'form_member_registration'); 
			document.getElementById('memberRegistrationForm').addEventListener('submit', submitRegistration); 
			renderRegistrationStatus(); 
		} 
		function submitRegistration(e){ 
			e.preventDefault(); 
			const fields=['regMemberName','regMemberPhone','regMemberMarket','regMemberTrade','regVendingSince','regMembershipDate','regReligion','regCaste']; 
			const data={}; 
			let valid=true; 
			fields.forEach(f=>{ 
				const el=document.getElementById(f); 
				const val=(el.value||'').trim(); 
				const fieldName = f.replace('reg', '').replace(/([A-Z])/g, ' $1').toLowerCase();
				data[f.replace('reg', '')] = val; 
				if(el.hasAttribute('required') && !val){ 
					const err=document.querySelector(`[data-error-for="${f}"]`); 
					if(err) err.textContent=`${fieldName} is required`; 
					valid=false; 
				} else { 
					const err=document.querySelector(`[data-error-for="${f}"]`); 
					if(err) err.textContent=''; 
				} 
			}); 
			if(!valid) return; 
			const db=utils.storage.get(KEYS.VENDORS, []); 
			// Check if phone already exists
			if(db.find(m => m.memberPhone === data.memberPhone)) {
				alert('Phone number already registered');
				return;
			}
			data.memberId = utils.nextUnionId();
			data.status = 'pending';
			data.lifecycle = [{ t:Date.now(), event:'Registration Submitted' }]; 
			db.push(data); 
			utils.storage.set(KEYS.VENDORS, db); 
			alert('Registration submitted successfully! Your application is pending admin approval.'); 
			(/** @type {HTMLFormElement} */(e.target)).reset(); 
			renderRegistrationStatus(); 
		} 
		function renderRegistrationStatus(){ 
			const settings = utils.getSettings();
			const memberPhone = settings.memberPhone;
			if(!memberPhone) {
				document.getElementById('registrationStatus').innerHTML = '<p>Please login to view registration status.</p>';
				return;
			}
			const vendors = utils.storage.get(KEYS.VENDORS, []); 
			const member = vendors.find(v => v.memberPhone === memberPhone); 
			if(member) {
				const status = member.status || 'pending';
				const statusColor = status === 'active' ? 'green' : status === 'paused' ? 'orange' : 'gray';
				document.getElementById('registrationStatus').innerHTML = `
					<p><strong>Status:</strong> <span style="color: ${statusColor}">${status.toUpperCase()}</span></p>
					<p><strong>Member ID:</strong> ${member.memberId}</p>
					<p><strong>Registration Date:</strong> ${new Date(member.lifecycle[0]?.t || Date.now()).toLocaleDateString()}</p>
				`;
			} else {
				document.getElementById('registrationStatus').innerHTML = '<p>No registration found for this phone number.</p>';
			}
		} 
		return { init }; 
	})();

	// Member Communications Module
	const memberCommunicationsModule=(function(){ 
		function init(){ 
			document.getElementById('downloadMyCertificate').addEventListener('click', downloadMyCertificate); 
			renderCommunications(); 
		} 
		function renderCommunications(){ 
			const communications = utils.storage.get(KEYS.COMMUNICATIONS, []); 
			const container = document.getElementById('communicationsList'); 
			if(communications.length === 0) {
				container.innerHTML = '<p>No communications available.</p>';
				return;
			}
			utils.tableComponent(container, [
				{key: 'title', label: 'Title'},
				{key: 'message', label: 'Message'},
				{key: 'date', label: 'Date'},
				{key: 't', label: 'Sent', render: r => new Date(r.t).toLocaleDateString()}
			], communications.slice().reverse()); 
		} 
		function downloadMyCertificate(){ 
			const settings = utils.getSettings();
			const memberPhone = settings.memberPhone;
			if(!memberPhone) {
				alert('Please login to download certificate');
				return;
			}
			const vendors = utils.storage.get(KEYS.VENDORS, []); 
			const member = vendors.find(v => v.memberPhone === memberPhone); 
			if(member) {
				generateCertificate(member);
			} else {
				alert('Member not found');
			}
		} 
		return { init }; 
	})();

	// Public filters initialization
	function publicFiltersInit(){
		document.getElementById('publicFilterBtn').addEventListener('click', () => {
			const market = document.getElementById('publicMarket').value;
			const search = document.getElementById('publicSearch').value.toLowerCase();
			const vendors = utils.storage.get(KEYS.VENDORS, []);
			
			let filtered = vendors.filter(v => {
				const marketMatch = !market || v.memberMarket === market;
				const searchMatch = !search || v.memberName.toLowerCase().includes(search);
				return marketMatch && searchMatch;
			});
			
			const container = document.getElementById('publicList');
			utils.tableComponent(container, [
				{key: 'memberName', label: 'Name'},
				{key: 'memberMarket', label: 'Market'},
				{key: 'memberTrade', label: 'Trade'},
				{key: 'membershipDate', label: 'Member Since'}
			], filtered);
		});
	}

	// My Data initialization
	function myDataInit(){
		function renderMyData(){
			const settings = utils.getSettings();
			const memberPhone = settings.memberPhone;
			if(!memberPhone) return;
			
			const vendors = utils.storage.get(KEYS.VENDORS, []);
			const member = vendors.find(v => v.memberPhone === memberPhone);
			
			if(member) {
				document.getElementById('myProfile').innerHTML = `
					<p><strong>Name:</strong> ${member.memberName}</p>
					<p><strong>ID:</strong> ${member.memberId}</p>
					<p><strong>Market:</strong> ${member.memberMarket}</p>
					<p><strong>Trade:</strong> ${member.memberTrade}</p>
					<p><strong>Member Since:</strong> ${member.membershipDate}</p>
					<p><strong>Status:</strong> ${member.status || 'pending'}</p>
				`;
				
				// Render update form
				document.getElementById('updateForm').innerHTML = `
					<form id="memberUpdateForm">
						<div class="field-row">
							<label>Market</label>
							<select id="updateMarket">
								<option value="Governer House / Assembly" ${member.memberMarket === 'Governer House / Assembly' ? 'selected' : ''}>Governer House / Assembly</option>
								<option value="GS Road" ${member.memberMarket === 'GS Road' ? 'selected' : ''}>GS Road</option>
								<option value="Civil / Barik" ${member.memberMarket === 'Civil / Barik' ? 'selected' : ''}>Civil / Barik</option>
								<option value="Dhankheti / Lachumiere" ${member.memberMarket === 'Dhankheti / Lachumiere' ? 'selected' : ''}>Dhankheti / Lachumiere</option>
								<option value="Laitumkhrah / Fire Brigade" ${member.memberMarket === 'Laitumkhrah / Fire Brigade' ? 'selected' : ''}>Laitumkhrah / Fire Brigade</option>
								<option value="Iew Mawlong" ${member.memberMarket === 'Iew Mawlong' ? 'selected' : ''}>Iew Mawlong</option>
								<option value="PB / Khyndai Lad / Quinton Road" ${member.memberMarket === 'PB / Khyndai Lad / Quinton Road' ? 'selected' : ''}>PB / Khyndai Lad / Quinton Road</option>
								<option value="Jail Road" ${member.memberMarket === 'Jail Road' ? 'selected' : ''}>Jail Road</option>
								<option value="Laban" ${member.memberMarket === 'Laban' ? 'selected' : ''}>Laban</option>
								<option value="Lachumiere & Laitumkhrah" ${member.memberMarket === 'Lachumiere & Laitumkhrah' ? 'selected' : ''}>Lachumiere & Laitumkhrah</option>
								<option value="Lumshatsgni" ${member.memberMarket === 'Lumshatsgni' ? 'selected' : ''}>Lumshatsgni</option>
								<option value="Malki" ${member.memberMarket === 'Malki' ? 'selected' : ''}>Malki</option>
								<option value="Motphran" ${member.memberMarket === 'Motphran' ? 'selected' : ''}>Motphran</option>
								<option value="Polo" ${member.memberMarket === 'Polo' ? 'selected' : ''}>Polo</option>
								<option value="Wards Lake" ${member.memberMarket === 'Wards Lake' ? 'selected' : ''}>Wards Lake</option>
							</select>
						</div>
						<div class="field-row">
							<label>Trade Type</label>
							<input type="text" id="updateTrade" value="${member.memberTrade || ''}" placeholder="Fruits, Vegetables, Clothes...">
						</div>
						<div class="field-row">
							<label>Religion</label>
							<input type="text" id="updateReligion" value="${member.religion || ''}">
						</div>
						<div class="field-row">
							<label>Caste</label>
							<input type="text" id="updateCaste" value="${member.caste || ''}">
						</div>
						<div class="actions">
							<button class="btn primary" type="submit">Update Details</button>
						</div>
					</form>
				`;
				
				// Add event listener for update form
				document.getElementById('memberUpdateForm').addEventListener('submit', (e) => {
					e.preventDefault();
					const vendors = utils.storage.get(KEYS.VENDORS, []);
					const memberIndex = vendors.findIndex(v => v.memberPhone === memberPhone);
					if(memberIndex !== -1) {
						vendors[memberIndex] = {
							...vendors[memberIndex],
							memberMarket: document.getElementById('updateMarket').value,
							memberTrade: document.getElementById('updateTrade').value,
							religion: document.getElementById('updateReligion').value,
							caste: document.getElementById('updateCaste').value,
							lifecycle: [...(vendors[memberIndex].lifecycle || []), { t: Date.now(), event: 'Details Updated' }]
						};
						utils.storage.set(KEYS.VENDORS, vendors);
						alert('Details updated successfully');
						renderMyData(); // Re-render to show updated data
					}
				});
			}
			
			// Render member's fees
			const transactions = utils.storage.get(KEYS.TXNS, []);
			const memberFees = transactions.filter(t => t.type === 'fee' && t.memberId === member?.memberId);
			utils.tableComponent(document.getElementById('myFees'), [
				{key: 'amount', label: 'Amount', render: r => utils.formatCurrency(r.amount)},
				{key: 't', label: 'Date', render: r => new Date(r.t).toLocaleDateString()}
			], memberFees);
			
			// Render member's ledger
			utils.tableComponent(document.getElementById('myLedger'), [
				{key: 'type', label: 'Type'},
				{key: 'amount', label: 'Amount', render: r => utils.formatCurrency(r.amount)},
				{key: 'note', label: 'Note'},
				{key: 't', label: 'Date', render: r => new Date(r.t).toLocaleDateString()}
			], transactions.filter(t => t.memberId === member?.memberId));
		}
		
		// Re-render when settings change
		const originalSetSettings = utils.setSettings;
		utils.setSettings = function(settings) {
			originalSetSettings.call(this, settings);
			renderMyData();
		};
		
		renderMyData();
	}

	function navInit(){ document.querySelectorAll('.nav-link').forEach(btn=>{ btn.addEventListener('click',()=>{ document.querySelectorAll('.nav-link').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); }); }); const ds=document.getElementById('dataSaverToggle'); if(ds){ const initial=utils.getSettings().dataSaver || (navigator.connection && navigator.connection.saveData) || false; ds.checked=!!initial; utils.setSettings({ dataSaver: !!ds.checked }); ds.addEventListener('change',()=>utils.setSettings({ dataSaver: !!ds.checked })); } let deferredPrompt=null; window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); deferredPrompt=e; document.getElementById('installBtn').style.display='inline-block'; }); document.getElementById('installBtn').addEventListener('click', async()=>{ if(!deferredPrompt){ alert('Add to Home Screen from your browser menu.'); return;} deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; }); }
	function setupOnlineBanner(){ const b=document.getElementById('offlineBanner'); if(!b) return; function update(){ b.hidden = navigator.onLine; } window.addEventListener('online', update); window.addEventListener('offline', update); update(); }

	document.addEventListener('DOMContentLoaded', ()=>{ navInit(); setupOnlineBanner(); authModule.init(); adminModule.init(); hrModule.init(); financeModule.init(); activitiesModule.init(); commsModule.init(); memberRegistrationModule.init(); memberCommunicationsModule.init(); publicFiltersInit(); myDataInit(); gateByRole(); });
})();
